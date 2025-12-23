# Architecture DMX - Document de Référence pour Refactoring

Ce document décrit l'architecture actuelle du système DMX de PoulpyLights pour faciliter la réflexion sur un refactoring.

## Table des matières

1. [Stockage des Scènes](#stockage-des-scènes)
2. [Stockage des Virtual Dimmers](#stockage-des-virtual-dimmers)
3. [Stockage des Links](#stockage-des-links)
4. [Représentation des Données DMX](#représentation-des-données-dmx)
5. [Calcul des Fades](#calcul-des-fades)
6. [Données pour le Monitor 2D](#données-pour-le-monitor-2d)
7. [Flux de Données](#flux-de-données)
8. [Problèmes Actuels Identifiés](#problèmes-actuels-identifiés)

---

## Stockage des Scènes

### Structure de Données

Les scènes sont stockées dans `store.scenes` (array) et sauvegardées dans `/dmx/scenes.json` sur LittleFS.

### Format d'une Scène

```javascript
{
  id: "scene_1234567890",           // Identifiant unique
  name: "Warm Red",                  // Nom de la scène
  color: "#667eea",                  // Couleur d'affichage
  fadeTime: 1000,                    // Durée du fade-in (ms)
  fadeOutTime: 1000,                 // Durée du fade-out (ms, pour flash)
  flashMode: false,                  // Mode flash (additif)
  
  // NOUVELLE STRUCTURE : États des fixtures par paramètre
  fixtureStates: {
    "fixtureId1": {
      "dimmer": 255,
      "red": 255,
      "green": 0,
      "blue": 0
    },
    "fixtureId2": {
      "dimmer": 128,
      "red": 0,
      "green": 255,
      "blue": 0
    }
  },
  
  // Paramètres actifs (pour sélection partielle)
  activeParams: {
    "fixtureId1.dimmer": true,
    "fixtureId1.red": true,
    "fixtureId1.green": false,  // Paramètre désactivé
    "fixtureId2.dimmer": true
  },
  
  // Links associés à cette scène (stockés dans la scène)
  links: [
    {
      id: "link_123",
      fixtures: [
        {
          fixtureId: "fixtureId1",
          paramMapping: {
            "dimmer": "dimmer",  // Base fixture
            "red": "red"
          }
        },
        {
          fixtureId: "fixtureId2",
          paramMapping: {
            "dimmer": "dimmer",  // Lié à fixtureId1.dimmer
            "red": "green"        // Lié à fixtureId1.red mais mappé sur green
          }
        }
      ],
      activeBaseParams: ["dimmer", "red"],
      color: "#FF6B6B"
    }
  ],
  
  // Visibilité sur les desks
  d1: true,   // Visible sur DESK 1
  d2: false,  // Visible sur DESK 2
  
  // Dossier (organisation)
  folder: "Reste"  // ou nom de dossier personnalisé
}
```

### Points Importants

- **fixtureStates** : Contient les valeurs logiques (sans virtual dimmers) par fixture et par paramètre
- **activeParams** : Permet de désactiver certains paramètres lors du rappel (ne pas modifier certaines valeurs)
- **links** : Stockés dans chaque scène (pas globalement), restaurés lors du rappel
- Les valeurs sont stockées en **valeurs logiques** (0-255), les virtual dimmers sont appliqués au moment du rappel

---

## Stockage des Virtual Dimmers

### Structure de Données

Les virtual dimmers sont stockés de deux façons :

1. **Dans `store.setup.fixtures`** : Comme des fixtures spéciales de type `'virtualDimmer'`
2. **Dans `store.virtualDimmers`** : Liste séparée (ancienne structure, peut-être obsolète)

### Format d'un Virtual Dimmer (dans setup.fixtures)

```javascript
{
  id: "vd_1234567890",
  name: "LARGE",
  type: "virtualDimmer",
  startAddress: 0,  // Pas utilisé (pas de canal DMX physique)
  channelCount: 0,
  
  // Valeur actuelle du virtual dimmer (0-255)
  params: {
    dimmer: 200  // 200/255 ≈ 78% d'intensité
  },
  
  // Cibles affectées par ce virtual dimmer
  vdTargets: [
    {
      type: "fixture",           // Cible : paramètre de fixture
      fixtureId: "fixtureId1",
      param: "dimmer"
    },
    {
      type: "fixture",
      fixtureId: "fixtureId2",
      param: "red"
    },
    {
      type: "virtualDimmer",     // Cascade : VD qui affecte un autre VD
      virtualDimmerId: "vd_other"
    }
  ]
}
```

### Calcul de l'Application

Les virtual dimmers sont appliqués en **cascade** (multiplication) :

```javascript
// Exemple : VD1 = 200/255, VD2 = 128/255
// Multiplier appliqué = (200/255) * (128/255) ≈ 0.39
// Valeur finale = valeur_logique * 0.39
```

### Application Actuelle

- **Lors du rappel de scène** : Les virtual dimmers sont appliqués dans `fixtureStatesToDmxValues()` avant l'envoi au serveur
- **Lors de changements manuels** : `resendAffectedFixtures()` recalcule et renvoie les valeurs affectées
- **Côté serveur** : Les virtual dimmers ne sont PAS appliqués (le serveur reçoit déjà les valeurs finales)

---

## Stockage des Links

### Structure de Données

Les links sont stockés **dans chaque scène** (pas globalement) et restaurés lors du rappel.

### Format d'un Link

```javascript
{
  id: "link_1234567890",
  color: "#FF6B6B",  // Couleur d'affichage
  
  // Fixtures liées
  fixtures: [
    {
      fixtureId: "fixtureId1",  // Fixture de base (première)
      paramMapping: {
        "dimmer": "dimmer",     // dimmer contrôle dimmer
        "red": "red"            // red contrôle red
      }
    },
    {
      fixtureId: "fixtureId2",  // Fixture liée
      paramMapping: {
        "dimmer": "dimmer",     // Lié à fixtureId1.dimmer
        "red": "green"          // Lié à fixtureId1.red mais mappé sur green
      }
    }
  ],
  
  // Paramètres de base actifs (ceux qui sont utilisés)
  activeBaseParams: ["dimmer", "red"]
}
```

### Fonctionnement

- **Fixture de base** : La première fixture du tableau (`fixtures[0]`)
- **Fixtures liées** : Les autres fixtures suivent les changements de la base
- **Mapping** : `paramMapping` définit quel paramètre de la base contrôle quel paramètre de la fixture liée
- **Application** : Lors d'un changement sur la base, `linksManager.applyLinkChange()` propage aux fixtures liées

### Stockage

- **Mode édition** : Modifications stockées dans `store.links` (temporaire)
- **Sauvegarde** : Lors du changement de scène ou fermeture du mode édition, les links sont sauvegardés dans `scene.links`
- **Rappel** : Lors du rappel d'une scène, `scene.links` est restauré dans `store.links`

---

## Représentation des Données DMX

### Côté ESP32 (Serveur)

#### Buffers Principaux

```cpp
// Dans dmx_console.cpp
uint8_t dmxUniverse[512] = {0};        // État de base (fades, scènes normales)
uint8_t dmxOutputBuffer[512] = {0};    // Buffer de sortie (base + flashs additifs)
```

#### Structure de Fade

```cpp
struct FadeState {
  bool active;                    // Fade en cours ?
  uint32_t startTime;             // Timestamp de début
  uint32_t duration;              // Durée totale (ms)
  uint32_t lastBroadcastTime;     // Dernier envoi WebSocket
  uint8_t startValues[512];       // Valeurs de départ
  uint8_t targetValues[512];      // Valeurs cibles
};
```

#### Structure de Flash (Overlay Additif)

```cpp
struct FlashOverlay {
  String sceneId;                 // ID de la scène flash
  uint8_t channels[512];          // Valeurs de la scène flash
  bool fadeOutStarted;            // false = HOLD, true = fade-out
  uint32_t fadeOutDuration;      // Durée du fade-out (ms)
  uint32_t fadeOutStartTime;      // Timestamp début fade-out
  uint32_t holdStartTime;         // Timestamp début HOLD (timeout sécurité)
};
```

#### Flux de Calcul

1. **dmxUniverse** : Contient l'état de base (fades normaux, scènes)
2. **updateFade()** : Interpole linéairement entre `startValues` et `targetValues`
3. **updateFlashOverlays()** : Ajoute les flashs (additifs) sur `dmxOutputBuffer`
4. **dmxOutputBuffer** : Buffer final envoyé à la sortie DMX physique

### Côté Client Web

#### Store Principal

```javascript
// Dans store.js
store.dmx = new Array(512).fill(0);  // Valeurs finales (avec VD appliqués)
```

#### Fixtures (Valeurs Logiques)

```javascript
// Dans store.setup.fixtures
{
  id: "fixtureId1",
  name: "Fixture 1",
  type: "rgb",
  startAddress: 1,
  channelCount: 4,
  
  // Valeurs logiques (sans virtual dimmers)
  params: {
    dimmer: 255,
    red: 255,
    green: 0,
    blue: 0
  },
  
  // Pour fixtures RGB : couleur cible (pour fade visuel)
  targetColor: {
    r: 255,
    g: 0,
    b: 0
  }
}
```

#### Distinction Importante

- **`fixture.params`** : Valeurs logiques (sans virtual dimmers) - source de vérité pour l'utilisateur
- **`store.dmx`** : Valeurs finales (avec virtual dimmers appliqués) - reçues du serveur via WebSocket

### Synchronisation

- **WebSocket binaire** : Le serveur envoie `dmxOutputBuffer` toutes les ~100ms (10 Hz)
- **Format** : `[0x01][512 bytes DMX]` (513 bytes total)
- **Client** : Met à jour `store.dmx` directement avec les valeurs reçues
- **Pas de synchronisation inverse** : `fixture.params` n'est PAS synchronisé avec `store.dmx` automatiquement

---

## Calcul des Fades

### Côté Serveur (ESP32)

#### Démarrage d'un Fade

```cpp
void startFade(uint32_t duration) {
  fadeState.active = true;
  fadeState.startTime = millis();
  fadeState.duration = duration;
  
  // Copier état actuel comme valeurs de départ
  memcpy(fadeState.startValues, dmxUniverse, 512);
  
  // targetValues sera défini par recall_scene
}
```

#### Interpolation

```cpp
void updateFade() {
  if (!fadeState.active) return;
  
  uint32_t elapsed = millis() - fadeState.startTime;
  float progress = min(1.0f, (float)elapsed / fadeState.duration);
  
  if (progress >= 1.0) {
    // Fade terminé : valeurs finales exactes
    for (int i = 0; i < 512; i++) {
      if (fadeState.startValues[i] != fadeState.targetValues[i]) {
        dmxUniverse[i] = fadeState.targetValues[i];
      }
    }
    fadeState.active = false;
    return;
  }
  
  // Interpolation linéaire
  for (int i = 0; i < 512; i++) {
    if (fadeState.startValues[i] != fadeState.targetValues[i]) {
      dmxUniverse[i] = fadeState.startValues[i] + 
        (fadeState.targetValues[i] - fadeState.startValues[i]) * progress;
    }
  }
}
```

#### Points Importants

- **Interpolation linéaire** : Simple multiplication
- **Canaux non affectés** : Restent inchangés (peuvent être modifiés par faders manuels)
- **Fréquence** : `updateFade()` appelé dans la loop principale (~10 Hz)
- **Broadcast** : `dmxOutputBuffer` envoyé via WebSocket toutes les ~100ms

### Côté Client

#### Rappel de Scène

1. **Calcul des valeurs logiques** : `fixtureStatesToDmxValues()` convertit `fixtureStates` en canaux DMX
2. **Application des virtual dimmers** : `calculateFinalValue()` applique les VD en cascade
3. **Envoi au serveur** : Message `recall_scene` avec `values` (canaux DMX) et `fadeTime`
4. **Mise à jour locale** : `fixture.params` mis à jour avec les valeurs logiques de la scène

#### Problème Actuel

- Les virtual dimmers sont appliqués **avant** l'envoi au serveur
- Si le virtual dimmer change pendant le fade, les nouvelles valeurs ne sont pas prises en compte
- Le serveur continue d'interpoler vers les `targetValues` originales

---

## Données pour le Monitor 2D

### Source de Données

Le Monitor 2D utilise **`store.dmx`** directement (valeurs finales avec VD déjà appliqués).

### Calcul des Couleurs

```javascript
// Dans monitor2d-manager.js
getFixtureColor(fixtureId) {
  const fixture = store.setup.fixtures.find(f => f.id == fixtureId);
  
  // Pour dimmers (1 canal)
  if (typeDef.channels.length === 1) {
    const finalValue = this.getDMXValue(fixture, 'dimmer');
    // getDMXValue lit depuis store.dmx[dmxChannel - 1]
    const baseColor = store.monitor2d.dimmerColors[fixtureId] || '#ffffff';
    return this.applyBrightness(baseColor, finalValue / 255);
  }
  
  // Pour RGB
  const r = this.getDMXValue(fixture, 'red');
  const g = this.getDMXValue(fixture, 'green');
  const b = this.getDMXValue(fixture, 'blue');
  return `rgb(${r}, ${g}, ${b})`;
}
```

### Points Importants

- **`store.dmx`** : Contient les valeurs finales (avec VD) reçues du serveur
- **Pas de virtual dimmers appliqués** : Déjà dans `store.dmx`
- **Mise à jour temps réel** : `updateFixtureColors()` appelé toutes les 50ms (20 FPS)
- **Synchronisation** : Le Monitor 2D suit l'évolution réelle de la sortie DMX

---

## Flux de Données

### Rappel de Scène (Mode LIVE)

```
1. Utilisateur clique sur scène
   ↓
2. recallScene(sceneId)
   ↓
3. Mise à jour fixture.params avec valeurs logiques de la scène
   ↓
4. fixtureStatesToDmxValues()
   - Convertit fixtureStates → canaux DMX
   - Applique virtual dimmers (calculateFinalValue)
   ↓
5. Envoi WebSocket : recall_scene
   {
     type: "recall_scene",
     id: sceneId,
     values: { 1: 200, 2: 150, ... },  // Canaux DMX avec VD appliqués
     fadeTime: 1000
   }
   ↓
6. Serveur ESP32
   - Copie dmxUniverse → fadeState.startValues
   - Applique values → fadeState.targetValues
   - Démarre fade (startFade)
   ↓
7. Loop serveur (10 Hz)
   - updateFade() : interpolation linéaire
   - updateFlashOverlays() : ajoute flashs
   - sendFullDMXState() : envoie dmxOutputBuffer
   ↓
8. Client WebSocket
   - Reçoit dmxOutputBuffer (513 bytes)
   - Met à jour store.dmx
   - Monitor 2D se met à jour automatiquement
```

### Changement de Virtual Dimmer

```
1. Utilisateur bouge virtual dimmer
   ↓
2. setVirtualDimmerValue(vdId, value)
   - Met à jour vd.params.dimmer
   ↓
3. resendAffectedFixtures(vdId)
   - Pour chaque fixture affectée
   - Lit fixture.params (valeur logique)
   - Applique calculateFinalValue (avec nouveau VD)
   - Envoie via deltaManager
   ↓
4. Serveur ESP32
   - Reçoit batch de deltas
   - Met à jour dmxUniverse directement (sans fade)
   ↓
5. Client WebSocket
   - Reçoit dmxOutputBuffer mis à jour
   - Met à jour store.dmx
```

### Problème Identifié

Si un virtual dimmer change **pendant un fade** :
- Les nouvelles valeurs sont envoyées au serveur
- Mais le serveur continue d'interpoler vers les `targetValues` originales
- Les nouvelles valeurs sont écrasées par l'interpolation

---

## Problèmes Actuels Identifiés

### 1. Virtual Dimmers et Fades

**Problème** : Les virtual dimmers sont appliqués côté client avant l'envoi, mais si le VD change pendant le fade, les nouvelles valeurs ne sont pas prises en compte.

**Impact** : Mouvements de virtual dimmer ignorés pendant le chargement de scène.

**Solution possible** : Appliquer les virtual dimmers côté serveur, ou mettre à jour les `targetValues` en cours de fade.

### 2. Double Application des Virtual Dimmers (Résolu)

**Problème** : Le Monitor 2D appliquait les VD deux fois (une fois dans `store.dmx`, une fois dans `getFixtureColor`).

**Solution** : Utiliser `store.dmx` directement sans réappliquer les VD.

### 3. Saturation de l'ESP32 au Chargement

**Problème** : Toutes les définitions de fixtures chargées en parallèle avec `Promise.all()`.

**Solution** : Chargement par batch de 2 avec délai entre batches.

### 4. Synchronisation fixture.params vs store.dmx

**Problème** : `fixture.params` (logique) et `store.dmx` (finale) peuvent être désynchronisés.

**Impact** : Confusion sur la source de vérité, problèmes lors de la capture de scène.

### 5. Links Stockés dans les Scènes

**Problème** : Les links sont stockés dans chaque scène, ce qui peut créer de la duplication.

**Impact** : Gestion complexe, risque d'incohérence.

### 6. Virtual Dimmers Appliqués Avant Fade

**Problème** : Les VD sont appliqués avant l'envoi au serveur, donc les valeurs cibles du fade incluent déjà les VD.

**Impact** : Si le VD change, le fade continue vers les anciennes valeurs cibles.

---

## Points de Réflexion pour le Refactoring

### Architecture Proposée (À Discuter)

1. **Séparation claire** :
   - Valeurs logiques (côté client) : `fixture.params`
   - Valeurs finales (côté serveur) : `dmxUniverse` avec VD appliqués côté serveur

2. **Application des Virtual Dimmers côté serveur** :
   - Le serveur reçoit les valeurs logiques
   - Le serveur applique les virtual dimmers avant le fade
   - Les `targetValues` du fade incluent les VD
   - Si le VD change, mettre à jour les `targetValues` en cours de fade

3. **Gestion des Links côté serveur** :
   - Les links pourraient être appliqués côté serveur
   - Simplifie la logique côté client

4. **Structure de données unifiée** :
   - Une seule source de vérité pour chaque type de donnée
   - Éviter la duplication (links dans scènes vs global)

5. **Communication WebSocket améliorée** :
   - Messages pour mettre à jour les virtual dimmers
   - Messages pour mettre à jour les links
   - Synchronisation bidirectionnelle

---

## Fichiers Clés à Examiner

### Client (JavaScript)

- `data/js/store.js` : Structure de données globale
- `data/js/scenes-manager.js` : Gestion des scènes
- `data/js/virtual-dimmers-manager.js` : Gestion des virtual dimmers
- `data/js/links-manager.js` : Gestion des links
- `data/js/api.js` : Communication WebSocket et rappel de scènes
- `data/js/monitor2d-manager.js` : Affichage Monitor 2D

### Serveur (C++)

- `src/dmx_console.cpp` : Gestion DMX, fades, flashs
- `src/dmx_console.h` : Structures de données
- `src/web_interface.cpp` : Handlers HTTP et WebSocket

---

## Conclusion

Ce document décrit l'architecture actuelle du système DMX. Les principaux points à considérer pour le refactoring sont :

1. **Où appliquer les virtual dimmers** : Client vs Serveur
2. **Gestion des fades avec virtual dimmers dynamiques**
3. **Structure de stockage des links** : Global vs Par scène
4. **Synchronisation des valeurs logiques et finales**
5. **Communication WebSocket** : Messages pour VD et links

Le refactoring devrait viser à simplifier la logique et à rendre le système plus robuste face aux changements dynamiques (virtual dimmers, links) pendant les fades.

