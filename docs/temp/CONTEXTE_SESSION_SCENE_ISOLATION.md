# Contexte : Correction du Mode Scene Isolation

**Date** : 10 décembre 2025  
**Projet** : PoulpyLights v3.0  
**Branche** : version-78-améliorations-simple-desk

---

## 🎯 Problème initial

Le mode "Scene Isolation" dans l'éditeur de scènes ne fonctionnait plus :
- Aucun DMX n'était produit en mode isolation
- Les faders modifiés manuellement dans l'onglet CHANNELS ne passaient plus en mode "locked"

---

## 🔍 Analyse du problème

### Problème 1 : Faders ne passent plus en mode "locked"
**Cause** : Le lock automatique avait été supprimé lors d'une correction précédente.

**Solution appliquée** (`data/js/fader.js`) :
- Ajout d'un lock automatique après modification manuelle d'un fader dans l'onglet CHANNELS
- Le lock s'active avec un délai de 50ms pour laisser la valeur se propager dans `store.dmx`

### Problème 2 : Mode Scene Isolation ne produit aucun DMX
**Cause identifiée** : Le serveur ESP32 initialisait `targetValues` avec les valeurs DMX actuelles (`memcpy(fadeState.targetValues, dmxLogical, 512)`) avant d'appliquer les valeurs de la scène. Donc même si le client envoyait 512 valeurs avec 0 pour le blackout, le serveur gardait les valeurs actuelles.

**Tentatives infructueuses** :
- Modification côté serveur pour ne pas initialiser avec `dmxLogical` → **RISQUÉ** (effets de bord sur Live Context)
- Logique complexe côté client pour envoyer 512 valeurs → **NE FONCTIONNAIT PAS**

**Solution finale choisie** : Solution BLACKOUT simple et robuste
- En mode Scene Isolation, avant de rappeler une scène, envoyer d'abord un blackout rapide (fade 10ms)
- Attendre 200ms pour s'assurer que le blackout est effectif
- Puis rappeler la scène normalement
- **Tout se fait côté client uniquement**, aucun changement serveur complexe

---

## ✅ Modifications apportées

### 1. Correction du lock automatique des faders (`data/js/fader.js`)
```javascript
// Dans onValueChange(), après setChannel() :
if (window.dmxApp.store && window.dmxApp.store.activeTab === 'full') {
  setTimeout(() => {
    if (window.dmxApp && window.dmxApp.lockChannel) {
      window.dmxApp.lockChannel(this.channel, value);
    }
  }, 50);
}
```

### 2. Solution BLACKOUT pour Scene Isolation (`data/js/api.js`)

**Nouvelle fonction `sendBlackout()`** :
```javascript
sendBlackout(fadeTime = 10) {
  const blackoutValues = {};
  for (let ch = 1; ch <= 512; ch++) {
    if (!store.channelLocks[ch - 1]) {
      blackoutValues[ch] = 0;
    }
  }
  if (this.ws && this.ws.readyState === WebSocket.OPEN) {
    this.ws.send(JSON.stringify({
      type: 'recall_scene',
      id: '__BLACKOUT__',
      values: blackoutValues,
      fadeTime: fadeTime,
      fromSequence: false
    }));
  }
}
```

**Modification de `recallScene()`** :
- Détection du mode Scene Isolation (vérifie `scenesPage.currentTab === 'scenes'`)
- Si mode isolation : envoie blackout → attend 200ms → rappelle la scène
- Sinon : rappel direct normal

**Nouvelle fonction `_recallSceneInternal()`** :
- Contient toute la logique originale de `recallScene()`
- Appelée soit directement (mode normal), soit après le blackout (mode isolation)

### 3. Nettoyage du code
- Suppression de toute la logique complexe d'envoi de 512 valeurs qui ne fonctionnait pas
- Conservation de la détection correcte de l'éditeur (`scenesPage.currentTab`)

### 4. Revert modification serveur (`src/dmx_console.cpp`)
- **REVERT** : Remis le `memcpy(fadeState.targetValues, dmxLogical, 512)` pour éviter les effets de bord sur le mode Live Context
- Le serveur fonctionne normalement, la solution BLACKOUT se fait entièrement côté client

---

## 🐛 Bug corrigé en cours

**Erreur de syntaxe JavaScript** : `Unexpected token ','` à la ligne 897 de `api.js`
- **Cause** : Virgule manquante après `requestSync()`
- **Correction** : Ajout de la virgule après la fonction `requestSync()`
- **Status** : Corrigé dans le code source, mais erreur persiste après upload (peut-être cache navigateur)

---

## 📁 Fichiers modifiés

### JavaScript (LittleFS)
- `data/js/api.js` - Solution BLACKOUT + détection éditeur + fonction `_recallSceneInternal()`
- `data/js/fader.js` - Lock automatique des faders dans l'onglet CHANNELS

### C++ (Firmware)
- `src/dmx_console.cpp` - **REVERT** : Remis le `memcpy()` pour éviter effets de bord

---

## ⚠️ État actuel

**Problème en cours** :
- Erreur de syntaxe JavaScript persiste après upload LittleFS
- Le fichier source semble correct mais le navigateur charge toujours une version avec erreur
- Peut-être un problème de cache ou de synchronisation

**À faire** :
1. Vérifier que le fichier `api.js` uploadé sur l'ESP32 est correct
2. S'assurer que la virgule après `requestSync()` est bien présente
3. Tester le mode Scene Isolation une fois l'erreur corrigée

---

## 🔧 Versions

- **Firmware** : `2025-12-10_154500` (avec revert du memcpy)
- **LittleFS** : `2025-12-10_155200` (avec solution BLACKOUT, mais erreur syntaxe)

---

## 💡 Notes importantes

1. **Solution BLACKOUT** : Approche simple et robuste, aucun effet de bord sur le reste du système
2. **Lock automatique** : Fonctionne correctement, les faders se lockent automatiquement dans l'onglet CHANNELS
3. **Détection éditeur** : Utilise `scenesPage.currentTab === 'scenes'` au lieu de `store.activeScenesTab` pour plus de fiabilité
4. **Pas de modification serveur** : La solution BLACKOUT est entièrement côté client, ce qui évite tout risque d'effets de bord

---

## 🚀 Pour continuer

1. **Corriger l'erreur de syntaxe** : Vérifier que le fichier uploadé est correct
2. **Tester le mode Scene Isolation** : Vérifier que le blackout fonctionne avant le rappel de scène
3. **Valider les locked channels** : S'assurer que les corrections précédentes fonctionnent toujours




