# Contexte : Corrections des Channel Locks et Modes de Prévisualisation

**Date** : 10 décembre 2025  
**Projet** : PoulpyLights v3.0  
**Branche** : version-78-améliorations-simple-desk

---

## 🎯 Travail effectué dans cette session

### 1. Correction des Channel Locks pendant les séquences

**Problème initial** :
- Les canaux lockés étaient modifiés pendant l'exécution des séquences
- Les valeurs lockées étaient écrasées par les valeurs de la séquence
- Après la séquence, les canaux gardaient les mauvaises valeurs

**Solutions implémentées** :

**Côté serveur** (`src/dmx_console.cpp`) :
- Filtrage des canaux lockés lors de la réception de `recall_scene`
- Les canaux lockés ne sont plus écrasés dans `fadeState.targetValues`

**Côté client** (`data/js/api.js`) :
- Vérification des locks avant mise à jour de `fixture.params`
- Les faders n'affichent plus les valeurs de la séquence pour les canaux lockés

**Correction d'encodage** :
- Changement de `int8_t` à `int16_t` pour `channelLocks[]` (support valeurs > 127)
- Fichiers modifiés : `src/dmx_console.h`, `src/dmx_console.cpp`, `src/web_interface.cpp`

### 2. Correction du bug de modification des faders lockés

**Problème** :
- Impossible de modifier les valeurs des canaux lockés
- Les faders se réinitialisaient constamment

**Solution** (`data/js/fader.js`) :
- Utilisation de `value` (nouvelle valeur du fader) au lieu de `store.dmx[idx]`
- Suppression du lock automatique lors de la manipulation des faders
- Le lock ne peut être activé QUE manuellement dans l'onglet CHANNELS

### 3. Modes de prévisualisation des scènes

**Fonctionnalité ajoutée** :
- Deux modes de prévisualisation dans l'éditeur de scènes :
  - **Scene Isolation** (par défaut) : blackout complet + valeurs de la scène
  - **Live Context** : valeurs live + valeurs de la scène

**Implémentation** :

**Store** (`data/js/store.js`) :
```javascript
scenePreviewMode: localStorage.getItem('scenePreviewMode') || 'sceneIsolation'
```

**Interface** (`data/js/scenes-page.js`) :
- Toggle avec deux boutons dans l'éditeur de scènes
- Méthode `setScenePreviewMode()` qui change le mode et rappelle la scène
- Indicateur : "🔒 Locked channels override scene preview"

**Logique DMX** (`data/js/api.js`) :
- Le mode Scene Isolation s'applique UNIQUEMENT dans l'éditeur (onglet SCENES)
- En dehors de l'éditeur (LIVE, desks, séquences), toujours comportement Live Context
- Les channel locks ont priorité absolue dans tous les cas

**Styles** (`data/css/dmx-scenes.css`) :
- Styles modernes pour le toggle avec bouton actif en bleu

---

## 📁 Fichiers modifiés

### C++ (Firmware)
- `src/dmx_console.h` - Déclarations channel locks (int16_t)
- `src/dmx_console.cpp` - Logique de filtrage des locks + correction encodage
- `src/mode_handlers.cpp` - Pipeline DMX (déjà correct)
- `src/web_interface.cpp` - Gestion des locks dans le chargement de projet

### JavaScript (LittleFS)
- `data/js/store.js` - Ajout `scenePreviewMode`
- `data/js/api.js` - Logique de prévisualisation + filtrage locks
- `data/js/fader.js` - Correction modification faders lockés + suppression lock auto
- `data/js/scenes-page.js` - Interface toggle + méthode `setScenePreviewMode()`

### CSS
- `data/css/dmx-scenes.css` - Styles pour le toggle de prévisualisation

---

## ✅ État actuel

**Tout fonctionne correctement** :
- ✅ Les channel locks sont respectés pendant les séquences
- ✅ Les valeurs lockées peuvent être modifiées dans l'onglet CHANNELS
- ✅ Le lock ne s'active plus automatiquement lors de la manipulation des faders
- ✅ Les deux modes de prévisualisation fonctionnent dans l'éditeur de scènes
- ✅ Le mode Scene Isolation ne s'applique que dans l'éditeur (pas en LIVE/desks)

**Upload effectué** :
- Firmware et LittleFS uploadés sur COM21
- Version : 2025-12-10_112822

---

## 🔍 Points d'attention pour la suite

1. **Channel locks** : Le système fonctionne correctement, mais il faudrait peut-être ajouter une indication visuelle plus claire dans l'interface quand un canal est locké

2. **Modes de prévisualisation** : Le comportement est correct, mais on pourrait ajouter un raccourci clavier pour changer rapidement de mode

3. **Tests à effectuer** :
   - Tester les locks avec plusieurs séquences en parallèle
   - Vérifier la persistance des locks après redémarrage
   - Tester les modes de prévisualisation avec des scènes complexes

---

## 📝 Notes techniques

**Priorité DMX** :
```
Channel Locks > Scene Values > Live Values (ou 0 en Scene Isolation)
```

**Architecture** :
- Les locks sont stockés dans `store.channelLocks[]` (booléen) et `store.channelLockedValues[]` (0-255)
- Côté serveur : `channelLocks[512]` (int16_t, -1 = unlocked, 0-255 = locked value)
- Les locks sont appliqués en dernier dans le pipeline DMX (`applyChannelLocks()`)

**Mode Scene Isolation** :
- Ne s'applique QUE si `store.activeTab === 'scenes' && !fromSequence`
- Envoie 0 pour tous les canaux non définis dans la scène
- Les canaux lockés ne sont pas envoyés (gérés par le serveur)

---

## 🚀 Pour continuer

Si tu veux continuer le travail, voici les pistes possibles :
- Améliorer l'interface des channel locks (indicateurs visuels)
- Ajouter des raccourcis clavier pour les locks
- Optimiser les performances avec beaucoup de locks
- Ajouter une fonctionnalité de "lock group" (locker plusieurs canaux d'un coup)




