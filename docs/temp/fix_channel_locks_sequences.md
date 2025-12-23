# Correction: Channel Locks non respectés pendant les séquences

**Date**: 10 décembre 2025  
**Problème**: Les canaux lockés sont modifiés pendant l'exécution des séquences

---

## 📋 Description du problème

L'utilisateur a signalé le comportement suivant :

1. **Pendant la séquence** :
   - Les canaux d'une fixture sont lockés (fixés manuellement)
   - Ces canaux sont sélectionnés dans les steps d'une séquence
   - Lorsqu'on lance la séquence, elle modifie les canaux comme si la fixture n'était pas lockée
   - Les faders affichent les valeurs de la séquence au lieu de rester sur les valeurs lockées

2. **Après la séquence** :
   - Les canaux maintiennent les valeurs de la dernière step de la séquence
   - Ils ne sont plus affectés par la manipulation des faders ni par les chargements de scènes
   - Ils gardent leur comportement "locked" mais avec les mauvaises valeurs
   - Dans l'onglet "channels", on voit toujours les valeurs qu'on leur avait assignées au départ (en mémoire)

---

## 🔍 Analyse de la cause

### Architecture du système

Le système fonctionne en 3 étapes :

1. **Client (JavaScript)** :
   - Rappelle des scènes en boucle pendant les séquences
   - Envoie les valeurs DMX au serveur via WebSocket
   - Met à jour `fixture.params` pour l'affichage

2. **Serveur (ESP32)** :
   - Reçoit les valeurs de la scène
   - Applique les fades, virtual dimmers, flash overlays
   - **Applique les channel locks** en dernier
   - Envoie le résultat final au client

3. **Affichage** :
   - Le client reçoit les valeurs finales dans `store.dmx`
   - Mais les faders lisent `fixture.params` (valeurs locales)

### Problème identifié

**Problème #1 - Côté serveur** :
Dans `src/dmx_console.cpp`, lors de la réception de `recall_scene`, le serveur écrit directement dans `fadeState.targetValues` **SANS vérifier si les canaux sont lockés**.

```cpp
// ANCIEN CODE (BUGGÉ)
for (JsonPair kv : values) {
  int ch = atoi(kv.key().c_str());
  int val = kv.value();
  
  if (ch >= 1 && ch <= 512) {
    fadeState.targetValues[ch - 1] = val;  // ❌ Écrase TOUT, même les locks
  }
}
```

Résultat : Pendant le fade, les valeurs lockées dans `dmxLogical` sont écrasées. `applyChannelLocks()` les réapplique à chaque frame dans `dmxOutputBuffer`, mais `dmxLogical` (l'état interne) contient les mauvaises valeurs.

**Problème #2 - Côté client** :
Dans `data/js/api.js`, la fonction `recallScene()` met à jour `fixture.params` **SANS vérifier si les canaux DMX correspondants sont lockés**.

```javascript
// ANCIEN CODE (BUGGÉ)
Object.entries(channels || {}).forEach(([channelName, sceneValue]) => {
  fixture.params[channelName] = sceneValue;  // ❌ Écrase TOUT, même si locké
});
```

Résultat : Les faders affichent les valeurs de la séquence au lieu des valeurs lockées.

---

## ✅ Solution implémentée

### Correction #1 - Serveur (src/dmx_console.cpp)

Filtrer les canaux lockés lors de la réception de `recall_scene` :

```cpp
// NOUVEAU CODE (CORRIGÉ)
for (JsonPair kv : values) {
  int ch = atoi(kv.key().c_str());
  int val = kv.value();
  
  if (ch >= 1 && ch <= 512) {
    int idx = ch - 1;
    // VÉRIFIER SI LE CANAL EST LOCKÉ
    if (channelLocks[idx] >= 0) {
      // Canal locké : garder la valeur lockée
      fadeState.targetValues[idx] = (uint8_t)channelLocks[idx];
    } else {
      // Canal non locké : appliquer la valeur de la scène
      fadeState.targetValues[idx] = val;
    }
  }
}
```

**Bénéfice** : Les canaux lockés conservent leurs valeurs dans `fadeState.targetValues`, donc `dmxLogical` ne sera jamais écrasé avec les mauvaises valeurs.

### Correction #2 - Client (data/js/api.js)

Vérifier si le canal DMX est locké avant de mettre à jour `fixture.params` :

```javascript
// NOUVEAU CODE (CORRIGÉ)
Object.entries(channels || {}).forEach(([channelName, sceneValue]) => {
  // Trouver le canal DMX correspondant
  const channelDef = fixtureType.channels.find(ch => ch.name === channelName);
  if (channelDef) {
    const dmxChannel = fixture.startAddress + (channelDef.index - 1);
    const dmxIdx = dmxChannel - 1;
    
    // Si le canal est locké, ne pas mettre à jour fixture.params
    if (store.channelLocks[dmxIdx]) {
      debug.verbose(`🔒 Canal ${dmxChannel} locké, valeur non mise à jour`);
      return; // Ignorer cette mise à jour
    }
  }
  
  // Mettre à jour la valeur logique de la fixture
  fixture.params[channelName] = sceneValue;
});
```

**Bénéfice** : Les faders n'affichent plus les valeurs de la séquence quand les canaux sont lockés.

### Note importante

Le client filtrait déjà les canaux lockés avant l'envoi au serveur (lignes 1129-1137 de `api.js`), mais cette correction côté serveur est essentielle pour :
- **Défense en profondeur** : Garantir que même si un autre client envoie des valeurs, les locks sont respectés
- **Cohérence de l'état interne** : `dmxLogical` contient toujours les bonnes valeurs

---

## 🎯 Résultat attendu

Après cette correction :

1. **Pendant la séquence** :
   - Les canaux lockés gardent leurs valeurs lockées (physiquement sur DMX)
   - Les faders des canaux lockés ne bougent pas à l'écran
   - Les autres canaux de la séquence fonctionnent normalement

2. **Après la séquence** :
   - Les canaux lockés conservent leurs valeurs lockées d'origine
   - Ils restent manipulables via leurs faders (car non affectés par la séquence)
   - Les chargements de scènes ultérieurs n'affectent pas les canaux lockés

3. **Cohérence** :
   - L'onglet "channels" et les faders des fixtures affichent les mêmes valeurs
   - Les valeurs en mémoire correspondent aux valeurs physiques sur DMX

---

## 🧪 Test recommandé

1. Locker un canal d'une fixture (par exemple, Red d'une RGB)
2. Créer une séquence qui modifie ce canal dans plusieurs steps
3. Lancer la séquence
4. **Vérifier** : Le canal locké ne doit pas bouger (ni visuellement ni sur DMX)
5. Arrêter la séquence
6. **Vérifier** : Le canal locké garde sa valeur lockée d'origine
7. Manipuler le fader du canal locké
8. **Vérifier** : Le fader met à jour la valeur lockée correctement

---

## 📝 Fichiers modifiés

- `src/dmx_console.cpp` (lignes ~355-375)
- `data/js/api.js` (lignes ~985-1011)

---

## 🔗 Liens vers la documentation

- [Architecture du système](../03-ARCHITECTURE.md)
- [API WebSocket](../04-API.md)
- [Troubleshooting](../07-TROUBLESHOOTING.md)





