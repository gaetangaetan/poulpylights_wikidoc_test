# Architecture technique PoulpyLights v3.0

## Vue d'ensemble

Le système est organisé en modules indépendants, chacun ayant une responsabilité unique et bien définie.

## Structure des fichiers

```
poulpylights_v3.0/
├── src/
│   ├── main.cpp              # Point d'entrée, setup() et loop() (10.32 KB, 334 lignes)
│   ├── config.h              # Constantes et définitions globales (3.00 KB, 98 lignes)
│   ├── modes.h               # Gestion des modes de fonctionnement (0.60 KB, 31 lignes)
│   ├── modes.cpp             # (7.78 KB, 228 lignes)
│   ├── mode_handlers.h       # Logique spécifique de chaque mode (0.65 KB, 22 lignes)
│   ├── mode_handlers.cpp     # (8.57 KB, 278 lignes)
│   ├── dmx_manager.h        # Gestion DMX (entrée/sortie) (0.86 KB, 29 lignes)
│   ├── dmx_manager.cpp       # (3.09 KB, 121 lignes)
│   ├── web_interface.h       # Serveur web et API REST (2.58 KB, 85 lignes)
│   ├── web_interface.cpp     # (92.99 KB, 2856 lignes)
│   ├── display_manager.h     # Affichage OLED (0.40 KB, 20 lignes)
│   ├── display_manager.cpp   # (8.77 KB, 257 lignes)
│   ├── menu_manager.h        # Système de menu OLED (0.85 KB, 34 lignes)
│   ├── menu_manager.cpp      # (14.79 KB, 470 lignes)
│   ├── debug.h               # Système de debug (0.68 KB, 31 lignes)
│   ├── debug.cpp             # (0.88 KB, 30 lignes)
│   ├── dmx_console.h         # Console DMX (1.56 KB, 52 lignes)
│   ├── dmx_console.cpp       # (14.59 KB, 431 lignes)
│   ├── espnow_groups.h       # Gestion groupes ESP-NOW (1.74 KB, 51 lignes)
│   ├── espnow_groups.cpp     # (9.28 KB, 269 lignes)
│   ├── presets_manager.h     # Gestion presets (0.38 KB, 16 lignes)
│   └── presets_manager.cpp   # (4.41 KB, 150 lignes)
├── data/
│   ├── index.html            # Page d'accueil avec logo (7.01 KB, 238 lignes)
│   ├── home.html             # Interface legacy (rubans LED) (4.43 KB, 185 lignes)
│   ├── dmx-console.html      # Console DMX avancée (61.02 KB, 1728 lignes)
│   ├── script.js             # Script interface legacy (39.70 KB, 1127 lignes)
│   ├── style.css             # Styles interface legacy (15.67 KB, 857 lignes)
│   ├── css/
│   │   ├── dmx-app.css           # Styles console DMX (layout global) (15.21 KB, 838 lignes)
│   │   ├── dmx-faders.css        # Styles faders customisés (10.75 KB, 542 lignes)
│   │   ├── dmx-scenes.css        # Styles boutons scènes (28.34 KB, 1528 lignes)
│   │   ├── dmx-scenes2.css       # Styles scènes (supplémentaire) (25.47 KB, 1348 lignes)
│   │   ├── dmx-scenes-matrix.css # Styles matrice scènes (4.58 KB, 271 lignes)
│   │   ├── dmx-modals.css        # Styles modaux (5.11 KB, 303 lignes)
│   │   ├── dmx-colorpicker.css   # Styles color picker HSV (3.37 KB, 190 lignes)
│   │   ├── dmx-patch.css         # Styles patch DMX (7.39 KB, 421 lignes)
│   │   ├── dmx-links.css         # Styles links et virtual dimmers (4.22 KB, 219 lignes)
│   │   ├── dmx-monitor2d.css     # Styles moniteur 2D (9.76 KB, 458 lignes)
│   │   ├── dmx-custom-desks.css  # Styles custom desks (14.85 KB, 714 lignes)
│   │   └── dmx-canvas-editor.css # Styles canvas editor (11.67 KB, 559 lignes)
│   ├── js/
│   │   ├── store.js                  # État global réactif (4.88 KB, 159 lignes)
│   │   ├── api.js                    # Communication WebSocket/REST (34.62 KB, 928 lignes)
│   │   ├── app.js                    # Bootstrap et orchestration (161.99 KB, 4566 lignes)
│   │   ├── delta-manager.js          # Batching optimisé envois DMX (3.88 KB, 120 lignes)
│   │   ├── dmx-mapper.js             # Mapping fixtures ↔ DMX (6.69 KB, 205 lignes)
│   │   ├── fader.js                  # Classe Fader customisée (3.51 KB, 113 lignes)
│   │   ├── fixtures-manager.js       # CRUD fixtures (20.93 KB, 598 lignes)
│   │   ├── fixtures-renderer.js       # Rendu fixtures et scènes (50.30 KB, 1320 lignes)
│   │   ├── fixture-types-manager.js   # Gestion types fixtures (5.03 KB, 154 lignes)
│   │   ├── scenes-manager.js         # CRUD scènes, capture/rappel (26.00 KB, 731 lignes)
│   │   ├── scenes-page.js            # Interface onglet SCENES (178.96 KB, 4972 lignes)
│   │   ├── color-picker.js           # Color picker HSV (16.08 KB, 492 lignes)
│   │   ├── patch-manager.js          # Patch visuel drag & drop (27.35 KB, 790 lignes)
│   │   ├── links-manager.js          # Système Links (synchronisation) (20.39 KB, 611 lignes)
│   │   ├── virtual-dimmers-manager.js# Système Virtual Dimmers (9.18 KB, 285 lignes)
│   │   ├── snapshots-manager.js      # Save/Load configurations (14.28 KB, 411 lignes)
│   │   ├── midi-manager.js           # Gestion MIDI (28.05 KB, 739 lignes)
│   │   ├── monitor2d-manager.js      # Gestion moniteur 2D (26.18 KB, 746 lignes)
│   │   ├── custom-desks-manager.js   # Gestion custom desks (72.40 KB, 1972 lignes)
│   │   ├── sequences-manager.js      # Gestion séquences (7.01 KB, 218 lignes)
│   │   ├── canvas-editor.js          # Éditeur canvas (59.48 KB, 1660 lignes)
│   │   ├── qlc-importer.js          # Import QLC+ (27.91 KB, 829 lignes)
│   │   └── debug.js                  # Système de debug frontend (3.29 KB, 128 lignes)
│   ├── dmx/
│   │   ├── setup.json            # Configuration fixtures
│   │   ├── scenes.json           # Scènes sauvegardées
│   │   ├── links.json            # Configuration links
│   │   ├── virtualdimmers.json   # Configuration virtual dimmers
│   │   ├── snapshot1.json        # Snapshot embarqué 1
│   │   ├── snapshot2.json        # Snapshot embarqué 2
│   │   ├── snapshot3.json        # Snapshot embarqué 3
│   │   └── fixtures/             # Définitions types fixtures
│   │       ├── dimmer.json
│   │       ├── rgb.json
│   │       ├── rgbw.json
│   │       ├── rgbaw.json
│   │       └── *.json            # Fixtures custom
│   ├── logo.jpg              # Logo page d'accueil
│   └── version.txt           # Timestamp version LittleFS (YYYY-MM-DD_HHMMSS)
├── src/
│   └── build_version.h       # Timestamp version firmware (généré automatiquement)
├── scripts/
│   ├── build_and_upload.py   # Script automatique build + upload OTA (2.60 KB, 85 lignes)
│   └── upload_ota.py         # Script upload vers serveur FTP OTA (10.78 KB, 298 lignes)
├── docs/                     # Documentation (ce dossier)
└── platformio.ini            # Configuration PlatformIO (1.22 KB, 35 lignes)
```

## Modules principaux

### 1. main.cpp
**Responsabilité** : Point d'entrée et boucle principale

**Fonctions clés** :
- `setup()` : Initialisation système
- `loop()` : Dispatch vers handler du mode actuel

**Variables globales** :
- `currentMode` : Mode actif (0-6)
- `broadcastAddress[]` : Adresse broadcast ESP-NOW
- `artnet` : Instance ArtnetWifi
- `wifiManager` : Instance WiFiManager

**Flux d'exécution** :
```
setup()
  → Init Serial, EEPROM, LittleFS
  → Init Display OLED
  → Config switches (INPUT_PULLUP)
  → readModeFromSwitches()
  → initializeMode(currentMode)
  → displayModeInfo()

loop()
  → checkModeChange() // Redémarre si changement
  → switch(currentMode)
      case 0: handleMode0_DMXtoESPNOW()
      case 1: handleMode1_WebWiFitoDMX()
      case 2: handleMode2_WebWiFitoDMXESPNOW()
      case 3: handleMode3_WebAPtoDMX()
      case 4: handleMode4_WebAPtoDMXESPNOW()
      case 5: handleMode5_ArtNettoDMX()
      case 6: handleMode6_ArtNettoDMXESPNOW()
      ...
  → updateDisplay() // Toutes les 100ms
```

### 2. config.h
**Responsabilité** : Centraliser toutes les constantes

**Contenu** :
- Pins hardware (switches, boutons, DMX, OLED)
- Définitions modes (MODE_DMX_TO_ESPNOW, etc.)
- Signatures ESP-NOW
- Constantes DMX (channels, threshold)
- Configuration EEPROM (adresses, taille)

### 3. modes.h/cpp
**Responsabilité** : Gestion lifecycle des modes

**Structure ModeConfig** :
```cpp
struct ModeConfig {
  const char* name;           // Nom descriptif
  bool needsESPNOW;          // Initialiser ESP-NOW ?
  bool needsDMXInput;        // Initialiser DMX Input ?
  bool needsDMXOutput;       // Initialiser DMX Output ?
  bool needsWebInterface;    // Démarrer serveur web ?
  bool needsWiFiLocal;       // Se connecter au WiFi local ?
  bool needsAP;              // Créer un Access Point ?
  bool needsArtNet;          // Initialiser ArtNet ?
  const char* apName;        // Nom de l'AP si nécessaire
};
```

**Fonctions** :
- `readModeFromSwitches()` : Lit les 4 switches, retourne 0-15
- `checkModeChange()` : Détecte changement, appelle ESP.restart()
- `initializeMode(uint8_t mode)` : Configure tout selon ModeConfig

**Logique d'initialisation** :
```
initializeMode(mode)
  Si needsDMXInput → initDMXInput()
  Si needsDMXOutput → initDMXOutput()
  Si needsWiFiLocal → WiFiManager, mDNS
  Si needsAP → WiFi.softAP()
  Si needsESPNOW → esp_now_init(), callbacks, peer
  Si needsArtNet → artnet.begin()
  Si needsWebInterface → setupWebRoutes(), webServer.begin()
```

### 4. mode_handlers.h/cpp
**Responsabilité** : Logique métier de chaque mode

**Fonctions handlers** :
- `handleMode0_DMXtoESPNOW()` : Lit DMX, envoie ESP-NOW
- `handleMode1_WebWiFitoDMX()` : Gère web, envoie DMX
- `handleMode2_WebWiFitoDMXESPNOW()` : Web + DMX + ESP-NOW
- `handleMode3_WebAPtoDMX()` : Web AP, envoie DMX
- `handleMode4_WebAPtoDMXESPNOW()` : Web AP + DMX + ESP-NOW
- `handleMode5_ArtNettoDMX()` : Lit ArtNet, envoie DMX
- `handleMode6_ArtNettoDMXESPNOW()` : Lit ArtNet, envoie DMX + ESP-NOW

**Fonction commune** :
- `sendDMXvalues()` : Envoie 4 paquets ESP-NOW de 128 bytes

**Exemple Mode 0** :
```cpp
void handleMode0_DMXtoESPNOW() {
  static unsigned long lastSendTime = 0;
  bool dataChanged = checkDMXDataChanged();
  unsigned long interval = dataChanged ? FAST : SLOW;
  
  if (millis() - lastSendTime >= interval) {
    sendDMXvalues(); // Envoie via ESP-NOW
    lastSendTime = millis();
  }
}
```

### 5. espnow_groups.h/cpp
**Responsabilité** : Gestion découverte et configuration récepteurs ESP-NOW

**Structures** :
```cpp
struct DiscoveredReceiver {
  uint8_t macAddress[6];
  bool isValid;
  uint32_t lastSeen;
  uint8_t groupNumber;
};
```

**Variables globales** :
- `discoveredReceivers[MAX_RECEIVERS]` : Liste récepteurs découverts (max 64)
- `receiverCount` : Nombre de récepteurs trouvés
- `discoveryActive` : Découverte en cours
- `discoveryComplete` : Découverte terminée

**Fonctions** :
- `initDiscoveredReceivers()` : Réinitialise la liste
- `startReceiversDiscovery()` : Lance le scan
- `processReceiversDiscovery()` : Envoie REQUEST_MAC_CMD toutes les 500ms
- `addDiscoveredReceiver(mac, group)` : Ajoute à la liste (évite doublons)
- `sendMACRequest()` : Broadcast REQUEST_MAC_CMD
- `sendEnterRemoteSetup(mac)` : Mode configuration récepteur
- `sendExitRemoteSetup(mac)` : Sortie configuration
- `sendSetGroupNumber(mac, group)` : Assigne groupe
- `sendPanicRestart()` : Redémarre tous les récepteurs

**Protocole ESP-NOW** :
```
Émetteur → REQUEST_MAC_CMD (broadcast)
Récepteur → RESPONSE_MAC_CMD (unicast vers émetteur)
  data[0-2] : Signatures (0x3C, 0x61, 0x05)
  data[3] : Commande (0xFB = request, 0xFC = response)
  data[4-9] : MAC address (dans response)
  data[10] : Group number (dans response)
```

### 6. dmx_manager.h/cpp
**Responsabilité** : Abstraction DMX (input/output)

**Variables** :
- `myDMX[513]` : Buffer DMX principal (1-indexé)
- `lastDMXValues[512]` : Pour détection changements
- `webDMXControlEnabled` : État contrôle web
- `dmxInputInitialized` : Protection accès DMX::Read()

**Fonctions** :
- `initDMXInput()` : Configure UART2 via DMX::Initialize()
- `initDMXOutput()` : Configure Serial2 pour émission
- `checkDMXDataChanged()` : Compare avec lastDMXValues[]
- `sendDMXFrame(data, length)` : BREAK + MAB + START + data
- `sendWebDataAsDMX()` : myDMX[] → sortie DMX
- `myDMXRead(channel)` : Abstraction lecture (web ou hardware)

**Trame DMX générée** :
```
BREAK (100µs) → MAB (12µs) → START CODE (0x00) → 512 canaux de données
```

### 6. web_interface.h/cpp
**Responsabilité** : Serveur web et API REST

**Routes** :
- `GET /` → index.html (interface rubans LED)
- `GET /console` → console.html (console DMX)
- `POST /api/dmx` → Commandes DMX
- `POST /api/config` → Configuration
- `GET /api/status` → État système
- `GET /style.css`, `/script.js`, `/console.js` → Statiques

**API DMX** :
```json
// Activer contrôle web
POST /api/dmx
{
  "command": "enable_web_control"
}

// Mettre à jour valeurs DMX
POST /api/dmx
{
  "command": "update_dmx_values",
  "data": "10" + "01FF" + "0280" + ... // count + ch/val pairs
}
```

**API Status** :
```json
GET /api/status
{
  "mode": 1,
  "modeName": "Web(WiFi)->DMX",
  "webControl": true,
  "memory": 245678,
  "wifi": "Connected",
  "ip": "192.168.0.110"
}
```

### 7. display_manager.h/cpp
**Responsabilité** : Affichage OLED temps réel

**Fonctions** :
- `initDisplay()` : Initialise I2C et OLED
- `displayModeInfo()` : Info démarrage (une fois)
- `updateDisplay()` : Rafraîchissement continu

**Contenu affiché** :
```
Mode 1: Web(WiFi)->DMX
WiFi: 192.168.0.110
Web: ACTIVE

CH1: 255 CH2:  128
CH3:   0 CH4:   64
```

---

## Console DMX Avancée - Architecture Frontend

### Vue d'ensemble

La console DMX est une **Single Page Application (SPA)** en JavaScript vanilla (ES6 modules), organisée en architecture modulaire avec state management centralisé.

### 8. store.js - État Global Réactif
**Responsabilité** : Centraliser tout l'état de l'application

**Structure** :
```javascript
export const store = {
  dmx: Array(512).fill(0),        // État DMX (512 canaux)
  mode: 'EDIT',                    // 'EDIT' ou 'LIVE'
  previousTabBeforeLive: null,     // Onglet avant passage en LIVE (v3.0.13)
  setup: {                         // Configuration
    version: '1.0',
    fixtures: [],                  // Fixtures instanciées
    universeSize: 512
  },
  scenes: [],                      // Scènes sauvegardées
  sceneFolders: {                  // Dossiers de scènes (v3.0.13)
    folders: [],                   // Liste des dossiers explicitement créés
    order: []                      // Ordre d'affichage des dossiers
  },
  sequences: [],                   // Séquences (chasers)
  sets: [],                        // Sets (DESK1, DESK2)
  links: [],                       // Configuration links
  virtualDimmers: [],              // (Obsolète, dans fixtures maintenant)
  editMode: null,                  // 'links' | 'virtualDimmers' | null
  fixtureTypes: [],                // Types disponibles
  connected: false,                // WebSocket status
  fps: 0,                          // Fréquence envoi
  activeTab: 'fixtures',           // Onglet actif
  universePage: 0,                 // Pagination full universe
  universePageSize: 16,
  monitor2d: {                     // Configuration moniteur 2D
    mode: 'OFF',                   // 'OFF' | 'SPLIT' | 'FLOAT'
    grid: { cols: 12, rows: 8 },
    fixtures: []                   // Positions des fixtures
  }
};
```

**Nouvelles propriétés v3.0.13** :
- `sceneFolders` : Organisation hiérarchique des scènes (synchronisée via PUSH/SYNC)
- `previousTabBeforeLive` : Mémorisation onglet actif avant passage mode LIVE
- `sets`, `sequences` : Ajoutés au store pour cohérence (déjà utilisés)
- `monitor2d` : Configuration moniteur 2D persistante

### 9. api.js - Communication ESP32
**Responsabilité** : HTTP REST + WebSocket

**REST Endpoints** :
- `GET /api/dmx/setup` → Charger configuration fixtures
- `POST /api/dmx/setup` → Sauvegarder configuration
- `GET /api/dmx/scenes` → Charger scènes
- `POST /api/dmx/scenes` → Sauvegarder scènes
- `GET /api/dmx/links` → Charger links
- `POST /api/dmx/links` → Sauvegarder links
- `GET /api/dmx/virtualdimmers` → Charger virtual dimmers
- `POST /api/dmx/virtualdimmers` → Sauvegarder virtual dimmers
- `GET /api/dmx/fixtureTypes` → Liste types disponibles
- `GET /api/dmx/fixtures/:type` → Définition d'un type

**WebSocket (`ws://poulpylights.local/ws`)** :
```javascript
// Client → Serveur
{
  type: 'dmx_update',
  channels: [{ch: 1, val: 255}, ...]
}

// Serveur → Client
{
  type: 'dmx_state',
  dmx: [0, 255, 128, ...]  // 512 valeurs
}
```

**Fonctions clés** :
- `loadSetup()`, `saveSetup()` : Setup fixtures
- `loadScenes()`, `saveScenes()` : Scènes
- `loadLinks()`, `saveLinks()` : Links
- `recallScene(sceneId)` : Rappel scène avec transposition
- `connectWebSocket()` : Connexion temps réel

### 10. delta-manager.js - Optimisation Envoi DMX
**Responsabilité** : Batching des changements, prévention boucles infinies

**Principe** :
- Accumule les changements dans `pendingDeltas` (Map)
- Envoie par batch toutes les 50ms via WebSocket
- Évite d'envoyer les mêmes valeurs répétées

**Anti-recursion** :
```javascript
setChannel(ch, val, skipLinkPropagation = false)
```
- Si `skipLinkPropagation = false` : Applique links puis VDs
- Si `skipLinkPropagation = true` : Vient d'un link, applique seulement VDs

**Application VD** :
- Calcule `finalValue = baseValue × VD1 × VD2 × ...` (cascade)
- Enqueue `finalValue` pour DMX, sans toucher `fixture.params` (valeur logique)

### 11. dmx-mapper.js - Mapping Fixtures ↔ DMX
**Responsabilité** : Conversion fixtures vers canaux DMX

**Cache** : Définitions des types chargées à la demande
```javascript
fixtureDefsCache: Map<typeKey, fixtureDef>
```

**Fonctions** :
- `getChannelsForFixture(fixtureId)` : Liste canaux d'une fixture
- `updateFixture(fixture)` : Met à jour tous ses canaux DMX (avec VDs)
- `applyVirtualDimmers(baseValue, fixtureId, param)` : Calcul final

### 12. fader.js - Classe Fader Customisée
**Responsabilité** : Fader vertical tactile + souris

**Modes** :
1. **DMX channel-based** : Pour fixtures normales
   ```javascript
   new Fader(containerElement, dmxChannel, api)
   ```
2. **Callback-based** : Pour Virtual Dimmers
   ```javascript
   new Fader(containerElement, initialValue, callbackFunction)
   ```

**Features** :
- Drag souris + touch
- Visualisation : thumb + fill
- Valeur affichée en temps réel
- Callback `onValueChange(value)`

### 13. fixtures-manager.js - CRUD Fixtures
**Responsabilité** : Ajout, suppression, réorganisation

**Fonctions** :
- `showAddFixtureModal()` : Ouvre modal ajout
- `renderFixtureTypes()` : Affiche grille types (dont Virtual Dimmer)
- `addFixture()` : Crée fixture(s) avec auto-naming
- `removeFixture(id)` : Supprime (confirmation)
- `moveFixture(id, direction)` : Réordonne (-1 gauche, +1 droite)
- `startEditFixtureName(id)` : Édition inline du nom
- `saveFixtureName(id)` : Valide le renommage

**Auto-naming** :
- Si `baseName` vide : Utilise type comme base
- Ajoute `#N` automatiquement : `RGB #1`, `RGB #2`...

### 14. fixtures-renderer.js - Rendu UI
**Responsabilité** : Génère HTML fixtures + scènes

**Rendu fixtures** :
- Itère `store.setup.fixtures`
- Cas spécial `type === 'virtualDimmer'` : Style orange, 1 fader
- Fixtures normales : Faders par paramètre, color preview si RGB
- Boutons d'édition (EDIT mode)
- Bouton SEL (modes Links/VD)

**Rendu scènes** :
- Intégration dans `fixtures-grid` (pas de séparation)
- Colonnes de 5 boutons carrés (70px)
- Boutons Update/Edit en EDIT mode
- Bouton "+" pour nouvelle scène

**Update loop** :
- Intervalle 100ms pour synchroniser valeurs depuis `store.dmx`
- Ne met à jour que si fader pas en cours de drag

### 15. scenes-manager.js - Gestion Scènes
**Responsabilité** : Création, édition, capture, rappel

**Capture scène** :
```javascript
captureFixtureStates()
  → Parcourt store.setup.fixtures
  → Sauve fixtureId → {param: value}
  → Structure : scenes[].fixtureStates
```

**Sauvegarde scène** :
```javascript
{
  id: 'scene_timestamp',
  name: 'Rouge',
  color: '#ff0000',
  fadeTime: 1000,
  fixtureStates: {
    'fixture_1': { red: 255, green: 0, blue: 0 }
  },
  links: [...],  // Snapshot des links
  virtualDimmers: [...] // Snapshot des VDs (associations + valeurs)
}
```

**Rappel scène** :
- Restaure `fixtureStates` → `fixture.params`
- Restaure `links` → `store.links`
- Restaure `virtualDimmers` → Associations + valeurs des VDs
- Envoie valeurs DMX finales (avec VDs appliqués)

**Transposition automatique** :
- Grâce à `fixtureStates`, les scènes survivent aux changements d'adresses DMX
- Pas besoin de re-mapper manuellement

**Nouvelles propriétés v3.0.13** :
- `folder` : Nom du dossier d'appartenance de la scène (optionnel)
- Scènes sans `folder` → Placées dans le dossier "Reste" (`__unsorted__`)

**Sauvegarde différée** :
- `pendingSave` flag pour éviter blocages watchdog ESP32
- Sauvegarde déclenchée lors du changement d'onglet ou passage mode LIVE

### 15b. scenes-page.js - Interface Onglet SCENES (v3.0.13)
**Responsabilité** : Gestion de l'onglet SCENES (matrice channels, dossiers, sets)

**Système de dossiers** :
```javascript
// Structure localStorage + store synchronisé
store.sceneFolders = {
  folders: ['Production', 'Tests'],  // Dossiers explicites
  order: ['Production', 'Tests', '__unsorted__']  // Ordre affiché
}
```

**Fonctions de gestion** :
- `createFolder()` : Création avec modal personnalisé (pas de `prompt()`)
- `deleteFolder()` : Suppression avec clic droit + confirmation
- `groupScenesByFolder()` : Regroupement des scènes par dossier
- `loadFolderOrder()` / `saveFolderOrder()` : Persistance ordre (store)
- `renderScenesSelector()` : Affichage accordion avec dossiers pliables

**Support tactile unifié** :
```javascript
// Détection automatique du type d'appareil
this.isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

// Fonctions utilitaires
getEventCoords(e) → {x, y}  // Extraction coordonnées touch/mouse
addPointerListeners(element, onStart, onMove, onEnd)  // Ajout écouteurs unifiés
removePointerListeners(onMove, onEnd)  // Retrait écouteurs
```

**Interactions adaptatives** :

| Action | Desktop (souris) | Tactile (touch) |
|--------|------------------|-----------------|
| Sélection channel | Clic gauche | Tap court |
| Modification valeur | Clic droit + drag | Drag vertical |
| Multi-sélection | Drag | ❌ Désactivé |
| Sélection fixture/scène (sets) | Tap + drag | Tap uniquement |

**Éditeur de channels** :
- `renderSceneEditor()` : Grille compacte fixtures → channels
- Adaptation automatique des événements selon `isTouchDevice`
- Sur tactile : Drag vertical = modification valeur (4px ≈ 1 DMX)
- Sur desktop : Comportement préservé (drag multi-sélection, clic droit valeur)

**Gestion DESK1/DESK2** :
- `buildFixturesSection()` : Section fixtures avec icônes (💡 dimmer, 🎨 RGB)
- `buildButtonsSection()` : Sections scènes/séquences/sets
- Interactions adaptées au type d'appareil (tap vs drag)

### 16. color-picker.js - Sélecteur Couleur
**Responsabilité** : UI picker HSV pour RGB/RGBW/RGBAW

**Modèle HSV** :
- **H** (Hue) : Teinte 0-360°
- **S** (Saturation) : 0-1
- **V** (Value/Luminosité) : 0-1

**Conversion** :
- HSV → RGB (algorithme standard)
- RGB → RGBW : W = luminosité adaptée
- RGB → RGBAW : A et W calculés pour rendu naturel

**UI** :
- Canvas HTML5 pour roue chromatique
- Fader intensité vertical
- Mise à jour temps réel (throttled pour perf)

### 17. patch-manager.js - Patch Visuel
**Responsabilité** : Représentation graphique univers DMX

**Grille** :
- 512 adresses en lignes de 24 colonnes
- Chaque fixture = segment de N cases
- Couleurs selon type de canal (rouge, vert, bleu, blanc, ambre)

**Drag & Drop** :
- API HTML5 Drag and Drop
- Détection collisions en temps réel
- Validation avant application

**Fonctions** :
- `showPatchModal()` : Ouvre modal patch
- `renderPatchGrid()` : Génère grille HTML
- `setupDragAndDrop()` : Gestion D&D
- `checkCollisions(fixture, newAddress)` : Validation
- `applyPatch()` : Sauvegarde nouveau patch

### 18. links-manager.js - Système Links
**Responsabilité** : Groupes de fixtures synchronisées

**Structure Link** :
```javascript
{
  id: 'link_timestamp',
  baseType: 'rgb',  // Type de la première fixture
  fixtures: [
    {
      fixtureId: 'fixture_1',
      paramMapping: {
        red: 'red',
        green: 'green',
        blue: 'blue'
      }
    },
    {
      fixtureId: 'fixture_2',  // Type RGBAW
      paramMapping: {
        red: 'red',
        green: 'green',
        blue: 'blue'
        // amber et white non mappés
      }
    }
  ]
}
```

**Fonctions** :
- `createLink(firstFixtureId)` : Nouveau link
- `addFixtureToLink(linkId, fixtureId)` : Ajout (modal mapping si type différent)
- `removeFixtureFromLink(linkId, fixtureId)` : Retrait
- `applyLinkChange(fixtureId, param, value)` : Propage changement
- `showParamMappingModal()` : UI mapping paramètres
- `saveParamMapping()` : Valide mapping

**Propagation** :
- Quand un paramètre change sur une fixture liée
- Trouve le link correspondant
- Trouve le paramètre de base mappé
- Met à jour toutes les autres fixtures du link
- Appelle `deltaManager.setChannel()` avec `skipLinkPropagation=true` pour éviter récursion

### 19. virtual-dimmers-manager.js - Virtual Dimmers
**Responsabilité** : Master dimmers multiplicateurs

**Structure VD** :
```javascript
{
  id: 'vd_timestamp',
  type: 'virtualDimmer',
  name: 'Master Intensité',
  params: { dimmer: 255 },  // Valeur actuelle
  vdTargets: [
    { type: 'fixture', fixtureId: 'fixture_1', param: 'red' },
    { type: 'fixture', fixtureId: 'fixture_2', param: 'dimmer' },
    { type: 'virtualDimmer', virtualDimmerId: 'vd_2' }  // Cascade
  ]
}
```

**Fonctions** :
- `setVirtualDimmerValue(vdId, value)` : Maj valeur VD
- `resendAffectedFixtures(vdId)` : Renvoie DMX des fixtures affectées
- `calculateFinalValue(baseValue, fixtureId, param)` : Calcul cascade
- `getVirtualDimmersForParam(fixtureId, param)` : Liste VDs affectant un paramètre
- `addTarget(vdId, target)` : Ajoute cible
- `removeTarget(vdId, target)` : Retire cible

**Cascade** :
```javascript
calculateFinalValue(baseValue, fixtureId, param)
  → Trouve tous les VDs affectant ce paramètre (récursif)
  → Multiplie : finalValue = baseValue × VD1 × VD2 × ...
  → Retourne finalValue (pour DMX)
  → NE MODIFIE PAS fixture.params (valeur logique préservée)
```

**Ordre de calcul global (contrôles manuels uniquement)** :
1. **Links** : Synchronisation entre fixtures
2. **Virtual Dimmers** : Multiplication des valeurs

**Note importante** : Les Virtual Dimmers ne s'appliquent **PAS** au rappel de scènes. Les scènes contiennent des valeurs absolues qui sont envoyées directement au firmware.

### 20. snapshots-manager.js - Save/Load Global
**Responsabilité** : Sauvegarde/restauration configuration complète

**Snapshot Content** :
```javascript
{
  version: "1.0",
  timestamp: 1234567890,
  name: "Snapshot 2025-01-17",
  setup: {
    fixtures: [...],  // Toutes fixtures (DMX + VD)
    universeSize: 512
  },
  scenes: [...],           // Toutes scènes
  sceneFolders: {          // Dossiers de scènes (v3.0.13)
    folders: [...],
    order: [...]
  },
  sequences: [...],        // Séquences (chasers)
  sets: [...],             // Sets (DESK1, DESK2)
  currentDmxValues: [...], // État DMX au moment de la capture
  links: [...],            // Configuration links
  virtualDimmers: [...],   // Configuration VDs (associations)
  monitor2d: {...}         // Configuration moniteur 2D
}
```

**Types de sauvegarde** :
1. **Embedded (LittleFS)** : 3 slots dans ESP32
   - `/dmx/snapshot1.json`, `snapshot2.json`, `snapshot3.json`
   - Boutons SAVE (rouges) et LOAD (verts)
   - Upload chunké si > 12KB (batching pour éviter timeout HTTP)
2. **Local File** : Download/Upload JSON (v3.0.13)
   - `saveToFile()` : **Modal personnalisé** pour nom de fichier (pas de `prompt()`)
   - Support navigateur intégré Cursor + tous navigateurs desktop/mobile
   - `loadFromFile()` : Upload JSON depuis PC/iPad
3. **PUSH/SYNC** : Synchronisation multi-device (v3.0.13)
   - `pushToESP32()` : Pousse config navigateur → ESP32
   - `syncFromESP32()` : Charge config ESP32 → navigateur
   - **Inclut sceneFolders** pour sync complète entre devices

**Restauration** :
- Efface tout (`setup.fixtures`, `scenes`, `sceneFolders`, `links`)
- Reconstruit depuis snapshot
- Rafraîchit UI (tous les managers)
- Envoie DMX pour appliquer immédiatement

## Flux de données

### DMX Input → ESP-NOW (Mode 0)
```
Source DMX → Pin 18 → UART2 (DMX::Read) 
  → checkDMXDataChanged()
  → myDMXRead() 
  → sendDMXvalues() 
  → 4x esp_now_send() 
  → Récepteurs ESP-NOW
```

### Web → DMX Output (Mode 1)
```
Navigateur → POST /api/dmx 
  → handleDMXAPI() 
  → myDMX[] 
  → sendWebDataAsDMX() 
  → sendDMXFrame() 
  → Serial2 (Pin 17) 
  → Projecteurs DMX
```

### ArtNet → DMX Output (Mode 5)
```
Logiciel (QLC+) → Réseau WiFi 
  → artnet.read() 
  → onDmxFrame() 
  → artnetvalues[] 
  → sendDMXFrame() 
  → Serial2 (Pin 17) 
  → Projecteurs DMX
```

## Configuration ESP-NOW critique (v43)

### Problème résolu : Réception impossible en mode WIFI_AP_STA

**Contexte** :
- ESP32 en mode `WIFI_AP_STA` a **deux interfaces WiFi distinctes** : STA et AP
- Par défaut, ESP-NOW utilise l'interface STA
- Les récepteurs envoient leurs réponses en unicast vers l'émetteur
- Si l'émetteur écoute sur la mauvaise interface, `OnDataRecv` n'est jamais appelé

**Solution dans modes.cpp (ligne 149)** :
```cpp
// Configuration du peer broadcast
esp_now_peer_info_t peerInfo = {};
memcpy(peerInfo.peer_addr, broadcastAddress, 6);
peerInfo.channel = 1;                    // Canal fixe
peerInfo.encrypt = false;
peerInfo.ifidx = WIFI_IF_AP;            // ← CRITIQUE : Écouter sur interface AP
```

**Conditions nécessaires pour ESP-NOW** :
1. **Mode WiFi** : `WIFI_AP_STA` (créé automatiquement si `needsESPNOW = true`)
2. **Interface** : `WIFI_IF_AP` spécifié dans peer config
3. **Canal** : Fixé à 1 pour tous les devices
4. **AP actif** : Un AP doit être créé (même temporaire) pour recevoir

**Ordre d'initialisation dans modes.cpp** :
```
1. Configuration WiFi (STA pour connexion locale)
2. Création AP temporaire si mode = WIFI_STA
3. ESP-NOW init + callbacks
4. Configuration peer avec ifidx = WIFI_IF_AP
5. Ajout peer broadcast
```

**Différence ESP8266 vs ESP32** :
| Aspect | ESP8266 | ESP32 en AP_STA |
|--------|---------|-----------------|
| Interfaces WiFi | 1 seule | 2 (STA + AP) |
| ESP-NOW ifidx | Non requis | **Obligatoire** |
| Configuration | Automatique | Explicite |

## Gestion mémoire

### Utilisation actuelle
- **RAM** : 52 KB / 327 KB (16.2%)
- **Flash** : 970 KB / 3342 KB (29.0%)

### Buffers principaux
- `myDMX[513]` : 513 bytes
- `lastDMXValues[512]` : 512 bytes
- `artnetvalues[512]` : 512 bytes
- ESP-NOW packet : ~228 bytes par paquet
- Discovered receivers : 64 x 14 bytes = 896 bytes

### Optimisations possibles
- Partage de buffers entre modes mutuellement exclusifs
- Réduction fréquence update display (actuellement 10 Hz)
- Désactivation Serial en production

## Timing et performance

### Fréquences d'envoi DMX (Mode 0)
- **Données changeantes** : 50 Hz (20ms) - FAST_SEND_INTERVAL
- **Données stables** : 5 Hz (200ms) - SLOW_SEND_INTERVAL

### Latence ESP-NOW
- Typiquement < 10ms du sender au receiver
- 4 paquets envoyés séquentiellement (~1-2ms total)

### Rafraîchissement OLED
- 10 Hz (100ms) pour éviter flickering
- updateDisplay() appelé dans loop()

## Sécurité et robustesse

### Protections implémentées
1. **Vérification initialisation DMX** : `dmxInputInitialized` flag
2. **Validation canaux** : Vérification 1-512 dans myDMXRead()
3. **Timeout WiFiManager** : 60s pour éviter blocage
4. **Watchdog implicite** : ESP32 watchdog hardware actif

### Gestion des erreurs
- Logs Serial pour debugging
- Fallback modes si initialisation échoue
- Redémarrage clean via ESP.restart()

### Points d'attention
⚠️ **Modification librairie DMX** : Pin 18 à remettre après `pio run --target clean`
⚠️ **UART2 partagé** : Jamais DMX Input ET Output simultanément
⚠️ **WiFi + ESP-NOW** : Fonctionnent ensemble, configuration critique en mode AP_STA
⚠️ **ESP-NOW interface** : DOIT spécifier `peerInfo.ifidx = WIFI_IF_AP` pour réception en mode AP_STA

---

## Gestion des versions et OTA (Over-The-Air)

### Synchronisation des versions

Les versions firmware et LittleFS sont **synchronisées** via un système de timestamp unique :

1. **Génération du timestamp** : Le script `build_and_upload.py` génère un timestamp au format `YYYY-MM-DD_HHMMSS`
2. **Mise à jour des fichiers** :
   - `data/version.txt` : Timestamp LittleFS (lu à l'exécution)
   - `src/build_version.h` : Timestamp firmware (inclus dans la compilation)
3. **Format d'affichage** : Conversion en `YYYYMMDD_HHMM` (suppression tirets et secondes)

### Fichiers de version

**`data/version.txt`** :
```
2025-11-03_020204
```
- Lu par `readLittleFSVersion()` dans `display_manager.cpp`
- Inclus dans l'image LittleFS lors de `pio run -t buildfs`

**`src/build_version.h`** :
```c
#define BUILD_VERSION_TIMESTAMP "2025-11-03_020204"
```
- Généré automatiquement par `build_and_upload.py`
- Inclus dans la compilation via `#include "build_version.h"`
- Lu par `getFirmwareVersion()` dans `display_manager.cpp`
- Fallback sur `__DATE__` et `__TIME__` si fichier absent

### Scripts de build et upload

**`scripts/build_and_upload.py`** :
1. Génère un timestamp unique
2. Met à jour `data/version.txt` et `src/build_version.h`
3. Compile LittleFS : `pio run -t buildfs`
4. Compile firmware : `pio run`
5. Lance upload OTA : `python scripts/upload_ota.py`

**`scripts/upload_ota.py`** :
1. Lit le timestamp depuis `data/version.txt` (synchronisé)
2. Upload `firmware.bin` et `littlefs.bin` vers serveur FTP
3. Met à jour `versions.json` sur le serveur
4. Format des fichiers : `firmware_YYYY-MM-DD_HHMMSS.bin`

### Système OTA

**Architecture** :
- **Serveur FTP** : Stockage des versions (firmware + LittleFS)
- **API PHP** : `ota_api.php` pour listing et téléchargement
- **Client ESP32** : Télécharge et installe via API web

**Processus de mise à jour** :
1. L'ESP32 télécharge la liste des versions via `/api/ota/list`
2. L'utilisateur sélectionne une version (menu OLED ou web)
3. L'ESP32 télécharge firmware depuis le serveur OTA
4. L'ESP32 télécharge LittleFS depuis le serveur OTA
5. Application séquentielle des mises à jour
6. Redémarrage automatique

**Fonctions clés** :
- `downloadOTAVersionsList()` : Télécharge la liste des versions (menu OLED)
- `performOTAUpdate()` : Exécute la mise à jour firmware + LittleFS
- `handleOTAUpdateAPI()` : Endpoint API web pour mise à jour
- `handleOTAListAPI()` : Endpoint API web pour liste des versions
- Buffer JSON dynamique (4KB-16KB) pour gérer les listes importantes

**Affichage des versions** :
- Menu OLED : Affichage formaté `YYYYMMDD_HHMM`
- Console web (bouton ABOUT) : Affichage formaté + dropdown
- Format interne : `YYYY-MM-DD_HHMMSS` (timestamp complet)

**Sécurité** :
- Token requis pour mise à jour (`OTA_TOKEN`)
- Impossible de supprimer la version actuellement installée
- Vérification WiFi connecté avant téléchargement

