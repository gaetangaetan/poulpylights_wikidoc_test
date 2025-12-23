# Analyse Complète : Sauvegarde, Chargement et Import QLC

## Date : 2025-01-XX
## Objectif : Vérifier la cohérence et complétude des mécanismes de sauvegarde/chargement

---

## 1. ÉTAT COMPLET DU STORE

### 1.1 Données de Configuration (DOIVENT être sauvegardées)
- ✅ `setup` (fixtures, universeSize, version)
- ✅ `scenes`
- ✅ `sceneFolders` (folders, order)
- ✅ `sequences`
- ✅ `sets`
- ✅ `links`
- ✅ `virtualDimmers` (dans setup.fixtures)
- ✅ `midiMappings` (faders, scenes)
- ✅ `monitor2d` (mode, gridWidth, gridHeight, zoom, fixturePositions, dimmerColors, floatPosition, floatSize)
- ✅ `customDesks` (array de 3 desks avec id, name, width, height, gridSize, elements)
- ✅ `currentCustomDesk` (1, 2 ou 3)

### 1.2 États Runtime (NE DOIVENT PAS être sauvegardées)
- ❌ `dmx` (512 canaux) - État actuel, sauvegardé optionnellement comme `currentDmxValues`
- ❌ `mode` (EDIT/LIVE) - État temporaire
- ❌ `activeSequence` - État runtime
- ❌ `lastActiveSceneId` - État runtime
- ❌ `lastActiveSequenceId` - État runtime
- ❌ `activeFlashStates` - État runtime
- ❌ `editMode` - État temporaire
- ❌ `midiLearnMode` - État temporaire
- ❌ `lastMidiCC` - État temporaire
- ❌ `isCustomDeskActive` - État temporaire
- ❌ `activeCustomDeskId` - État temporaire

### 1.3 Préférences UI (Stockées dans localStorage, PAS dans snapshots)
- ⚠️ `rgbDisplayMode` (full/compact) - localStorage
- ⚠️ `apcMiniMk2ColorFeedback` - localStorage
- ⚠️ `activeTab` - État temporaire
- ⚠️ `activeScenesTab` - localStorage
- ⚠️ `channelsPageStart` - État temporaire
- ⚠️ `currentDesk` - localStorage

### 1.4 Définitions Système (NE DOIVENT PAS être sauvegardées)
- ❌ `fixtureTypes` - Définitions système chargées depuis fichiers JSON
- ❌ `debug` - Configuration debug

---

## 2. ANALYSE DE LA SAUVEGARDE (createSnapshot)

### 2.1 Ce qui EST sauvegardé ✅
```javascript
{
  version: "1.0",
  timestamp: Date.now(),
  name: "...",
  setup: { fixtures, universeSize },
  scenes: [...],
  sceneFolders: { folders: [], order: [] },
  sequences: [...],
  sets: [...],
  currentDmxValues: [...],
  links: [...],
  virtualDimmers: [...],
  midiMappings: { faders: {}, scenes: {} },
  monitor2d: { mode, gridWidth, gridHeight, zoom, fixturePositions, dimmerColors, floatPosition, floatSize },
  customDesks: [...],
  currentCustomDesk: 1
}
```

### 2.2 Vérification de Complétude ✅
**TOUS les champs de configuration sont sauvegardés.** ✅

---

## 3. ANALYSE DU CHARGEMENT (restoreSnapshot)

### 3.1 Ce qui EST restauré ✅
- ✅ `setup.fixtures` et `setup.universeSize`
- ✅ `scenes`
- ✅ `sceneFolders` (avec fallback si absent)
- ✅ `sequences` (avec vérification si présent)
- ✅ `sets` (avec vérification si présent)
- ✅ `links` (avec vérification si présent)
- ✅ `virtualDimmers` (intégrés dans setup.fixtures)
- ✅ `midiMappings` (avec fallback si absent)
- ✅ `monitor2d` (tous les champs avec valeurs par défaut)
- ✅ `customDesks` (avec vérification si présent)
- ✅ `currentCustomDesk` (avec vérification si présent)
- ✅ `currentDmxValues` (avec envoi au serveur si WebSocket ouvert)

### 3.2 Problèmes Identifiés ⚠️

#### PROBLÈME 1 : Monitor2D - Valeurs non réinitialisées si absent
**Ligne 341-350** : Si `snapshot.monitor2d` n'existe pas, les valeurs par défaut sont utilisées MAIS les valeurs existantes dans `store.monitor2d` ne sont PAS réinitialisées.

**Impact** : Si un ancien snapshot sans monitor2d est chargé, les anciennes valeurs de monitor2d persistent.

**Solution recommandée** : Réinitialiser `store.monitor2d` avant de restaurer.

#### PROBLÈME 2 : Custom Desks - Pas de réinitialisation si absent
**Ligne 353-358** : Si `snapshot.customDesks` n'existe pas, les custom desks existants ne sont PAS réinitialisés.

**Impact** : Si un ancien snapshot sans customDesks est chargé, les anciens custom desks persistent.

**Solution recommandée** : Réinitialiser `store.customDesks` avant de restaurer.

---

## 4. ANALYSE DE L'IMPORT QLC (loadIntoConsole)

### 4.1 Ce qui EST importé ✅
- ✅ `fixtures` (via `saveSetup()`)
- ✅ `scenes` (via `saveScenesChunked()`)
- ✅ `sequences` (via `saveSequences()`)
- ✅ `sets` (via `saveSets()`)

### 4.2 Ce qui N'EST PAS importé ❌
- ❌ `sceneFolders` - **MANQUANT**
- ❌ `links` - **MANQUANT**
- ❌ `virtualDimmers` - **MANQUANT** (pas dans QLC+)
- ❌ `midiMappings` - **MANQUANT** (pas dans QLC+)
- ❌ `monitor2d` - **MANQUANT** (pas dans QLC+)
- ❌ `customDesks` - **MANQUANT** (pas dans QLC+)

### 4.3 Problèmes Identifiés ⚠️

#### PROBLÈME 3 : Import QLC ne génère pas une configuration complète
**Impact** : Après un import QLC, les composants suivants ne sont pas initialisés :
- Les dossiers de scènes (`sceneFolders`) restent vides ou conservent les anciennes valeurs
- Les links restent vides ou conservent les anciennes valeurs
- Les virtual dimmers ne sont pas créés
- Les mappings MIDI ne sont pas créés
- La configuration monitor2d n'est pas initialisée
- Les custom desks ne sont pas initialisés

**Solution recommandée** : Réinitialiser explicitement ces composants après l'import QLC.

#### PROBLÈME 4 : Import QLC ne vide pas les données existantes
**Ligne 46-48** : `newDocument()` est appelé, ce qui devrait vider tout, mais il faut vérifier que cela inclut bien tous les composants.

**Vérification nécessaire** : S'assurer que `newDocument()` vide bien :
- `sceneFolders`
- `links`
- `virtualDimmers`
- `midiMappings`
- `monitor2d` (positions, couleurs)
- `customDesks`

---

## 5. RISQUES D'ÉCRASEMENT ET DE PERTE DE DONNÉES

### 5.1 Risques Identifiés ⚠️

#### RISQUE 1 : Écrasement partiel lors du chargement
**Scénario** : Charger un snapshot ancien qui ne contient pas certains champs (ex: monitor2d, customDesks).

**Comportement actuel** : Les valeurs existantes persistent au lieu d'être réinitialisées.

**Impact** : État incohérent où certaines données viennent du snapshot et d'autres de l'état précédent.

#### RISQUE 2 : Import QLC ne vide pas tout
**Scénario** : Importer un fichier QLC alors qu'une configuration existe déjà.

**Comportement actuel** : `newDocument()` est appelé, mais il faut vérifier qu'il vide bien TOUT.

**Impact** : Données résiduelles après import.

#### RISQUE 3 : Virtual Dimmers dupliqués
**Ligne 315** : Les VDs sont filtrés avant d'ajouter ceux du snapshot, mais si un snapshot contient des VDs ET que des VDs existent déjà dans `setup.fixtures`, il pourrait y avoir duplication.

**Vérification** : Le code filtre correctement, mais il faut s'assurer que `newDocument()` vide bien les VDs.

---

## 6. RECOMMANDATIONS

### 6.1 Corrections Immédiates

#### CORRECTION 1 : Réinitialiser monitor2d si absent dans snapshot
```javascript
// Dans restoreSnapshot(), avant la ligne 341
if (!snapshot.monitor2d) {
  store.monitor2d = {
    mode: 'off',
    floatPosition: { x: 100, y: 100 },
    floatSize: { width: 800, height: 600 },
    gridWidth: 12,
    gridHeight: 8,
    zoom: 1,
    fixturePositions: {},
    dimmerColors: {}
  };
}
```

#### CORRECTION 2 : Réinitialiser customDesks si absent dans snapshot
```javascript
// Dans restoreSnapshot(), avant la ligne 353
if (!snapshot.customDesks) {
  store.customDesks = [
    { id: 'custom1', name: 'Custom 1', width: 1920, height: 1080, gridSize: 10, elements: [] },
    { id: 'custom2', name: 'Custom 2', width: 1536, height: 2048, gridSize: 10, elements: [] },
    { id: 'custom3', name: 'Custom 3', width: 1125, height: 2436, gridSize: 10, elements: [] }
  ];
  store.currentCustomDesk = 1;
}
```

#### CORRECTION 3 : Réinitialiser explicitement après import QLC
```javascript
// Dans loadIntoConsole(), après ligne 732
// Réinitialiser les composants non importés depuis QLC
store.sceneFolders = { folders: [], order: [] };
store.links = [];
// Les VDs sont déjà dans fixtures, donc pas besoin de les réinitialiser séparément
store.midiMappings = { faders: {}, scenes: {} };
store.monitor2d = {
  mode: 'off',
  floatPosition: { x: 100, y: 100 },
  floatSize: { width: 800, height: 600 },
  gridWidth: 12,
  gridHeight: 8,
  zoom: 1,
  fixturePositions: {},
  dimmerColors: {}
};
store.customDesks = [
  { id: 'custom1', name: 'Custom 1', width: 1920, height: 1080, gridSize: 10, elements: [] },
  { id: 'custom2', name: 'Custom 2', width: 1536, height: 2048, gridSize: 10, elements: [] },
  { id: 'custom3', name: 'Custom 3', width: 1125, height: 2436, gridSize: 10, elements: [] }
];
store.currentCustomDesk = 1;

// Sauvegarder les réinitialisations
await this.api.saveLinks();
await this.api.saveMidiMappings();
if (window.dmxApp && window.dmxApp.monitor2dManager) {
  await window.dmxApp.monitor2dManager.save();
}
```

### 6.2 Vérifications Nécessaires

#### VÉRIFICATION 1 : newDocument() vide bien tout
Vérifier que `newDocument()` dans `app.js` vide bien :
- `sceneFolders`
- `links`
- `virtualDimmers` (dans setup.fixtures)
- `midiMappings`
- `monitor2d`
- `customDesks`

#### VÉRIFICATION 2 : Compatibilité avec anciens snapshots
S'assurer que les snapshots créés avant l'ajout de certains champs (monitor2d, customDesks) sont toujours compatibles.

---

## 7. RÉSUMÉ DES PROBLÈMES

| Problème | Sévérité | Impact | Solution |
|----------|----------|--------|----------|
| Monitor2D non réinitialisé si absent | Moyenne | État incohérent | Réinitialiser explicitement |
| Custom Desks non réinitialisés si absent | Moyenne | État incohérent | Réinitialiser explicitement |
| Import QLC ne réinitialise pas les composants non-QLC | Haute | Données résiduelles | Réinitialiser explicitement après import |
| Vérification newDocument() nécessaire | Moyenne | Risque de données résiduelles | Vérifier et corriger si nécessaire |

---

## 8. CONCLUSION

### Points Positifs ✅
- La sauvegarde (`createSnapshot`) est **complète** et sauvegarde tous les champs de configuration nécessaires.
- La restauration (`restoreSnapshot`) restaure **presque tout** correctement.
- Les états runtime ne sont pas sauvegardés (comportement correct).

### Points à Améliorer ⚠️
- **Import QLC** : Ne réinitialise pas les composants non-QLC (sceneFolders, links, midiMappings, monitor2d, customDesks).
- **Restauration** : Ne réinitialise pas monitor2d et customDesks si absents du snapshot (valeurs existantes persistent).
- **Vérification nécessaire** : S'assurer que `newDocument()` vide bien tous les composants.

### Actions Recommandées
1. ✅ Appliquer les corrections 1, 2 et 3
2. ✅ Vérifier que `newDocument()` vide bien tout
3. ✅ Tester avec des snapshots anciens (sans monitor2d, customDesks)
4. ✅ Tester l'import QLC et vérifier qu'aucune donnée résiduelle ne persiste

