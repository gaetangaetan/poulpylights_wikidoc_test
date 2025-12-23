# Changelog Documentation - PoulpyLights v3.0

## 2025-12-02 - Correction Virtual Dimmers & Refactoring logique côté ESP32

### Corrections de bugs Virtual Dimmers

**Problème corrigé : Double multiplication des Virtual Dimmers**
- 🐛 **Bug** : Les valeurs DMX étaient multipliées deux fois par les VD (côté client puis côté firmware)
- ✅ **Fix** : `virtual-dimmers-manager.js` utilise maintenant `fixture.params` (valeur LOGIQUE) au lieu de `store.dmx` (valeur FINALE déjà multipliée par le firmware)
- ✅ La fonction `resendAffectedFixtures()` lit désormais les valeurs de base depuis `fixture.params`

**Problème corrigé : Inversion incorrecte des VD lors de la réception WebSocket**
- 🐛 **Bug** : Le client tentait d'inverser les VD lors de la réception des données binaires, causant des incohérences
- ✅ **Fix** : `api.js` stocke directement les valeurs reçues du firmware sans transformation
- ✅ La synchronisation `fixture.params` ↔ `store.dmx` se fait uniquement lors du rappel de scène

**Problème corrigé : Scènes affectées par les Virtual Dimmers**
- 🐛 **Bug** : Les valeurs des scènes étaient multipliées par les VD lors du rappel
- ✅ **Fix** : Les scènes contiennent des valeurs **ABSOLUES** qui ne sont PAS affectées par les VD
- ✅ Les Virtual Dimmers ne s'appliquent que lors des contrôles manuels (faders, MIDI, etc.)

**Corrections de structure : Virtual Dimmers ignorés dans les captures**
- ✅ `dmx-mapper.js` : `getFixtureChannels()` ignore les fixtures de type `virtualDimmer`
- ✅ `scenes-manager.js` : `captureFixtureStates()` et `fixtureStatesToDmxValues()` ignorent les Virtual Dimmers

### Points techniques clés

**Distinction valeurs logiques vs valeurs finales**
```
fixture.params[paramName] = Valeur LOGIQUE (programmée par l'utilisateur)
store.dmx[channel]        = Valeur FINALE (avec VD appliqués par le firmware)
```

**Nouveau comportement des scènes**
- Les scènes stockent et rappellent des **valeurs absolues**
- Les Virtual Dimmers n'affectent PAS le rappel de scène
- Seuls les contrôles manuels (faders, color picker, MIDI) passent par les VD

**Ordre de calcul DMX (inchangé)**
```
1. Valeur logique (fixture.params[paramName])
2. Application Links (synchronisation)
3. Application Virtual Dimmers (multiplication) - UNIQUEMENT pour contrôles manuels
4. Envoi valeur finale au DMX hardware
```

### Fichiers modifiés

**JavaScript (client)**
- `data/js/api.js` :
  - Suppression de l'inversion des VD lors de la réception binaire WebSocket
  - Les valeurs reçues sont stockées directement dans `store.dmx`
  - `recallScene()` envoie les valeurs absolues sans appliquer les VD
- `data/js/virtual-dimmers-manager.js` :
  - `resendAffectedFixtures()` lit depuis `fixture.params` (pas `store.dmx`)
  - Évite la double multiplication des VD
- `data/js/dmx-mapper.js` :
  - `getFixtureChannels()` ignore les Virtual Dimmers (pas de canaux DMX)
- `data/js/scenes-manager.js` :
  - `captureFixtureStates()` ignore les Virtual Dimmers
  - `fixtureStatesToDmxValues()` ignore les Virtual Dimmers

### Versions OTA

- **2025-12-02_XXXXXX** : Correction Virtual Dimmers - double multiplication et scènes absolues

---

## 2025-11-18 - Scènes editables & Optimisation séquences

### Nouveautés documentées

**Scènes editables avec indicateur visuel**
- ✅ Nouveau paramètre `locked` pour les scènes (défaut: `true`)
- ✅ Scènes "locked" : modifications live non sauvegardées (comportement classique)
- ✅ Scènes "editable" (`locked: false`) : modifications live sauvegardées automatiquement
- ✅ Badge triangle blanc dans le coin supérieur droit des scènes editables
- ✅ Badge visible dans la liste des scènes (page SCENES) et dans les custom desks
- ✅ Badge devient blanc quand la scène est active
- ✅ Sauvegarde différée des modifications (évite les saccades pendant les fades)
- ✅ Sauvegarde déclenchée lors du changement de scène, démarrage de séquence, ou passage EDIT

**Optimisation des séquences pour iPad**
- ✅ Minimum de 100ms imposé pour le temps de hold des steps de séquences
- ✅ Correction automatique lors de l'importation QLC+ (séquences avec hold nul)
- ✅ Correction automatique lors du chargement de sauvegardes JSON
- ✅ Validation à la création et modification de steps (input `min="100"`)
- ✅ Résout les problèmes de performance sur iPad avec séquences trop rapides
- ✅ Les séquences importées depuis QLC+ avec hold nul sont automatiquement corrigées

**Custom Desks - Améliorations visuelles**
- ✅ Badge triangle editable ajouté aux boutons de scènes dans les custom desks
- ✅ Indicateur visuel cohérent entre la liste des scènes et les custom desks

### Fichiers mis à jour

**JavaScript (client)**
- `data/js/app.js` : 
  - Ajout `editableSceneModified` flag et `saveEditableSceneIfModified()`
  - Modification `updateActiveSceneIfEditable()` pour conversion indices → noms de canaux
  - Sauvegarde différée des scènes editables
- `data/js/scenes-page.js` :
  - Checkbox "Mode Locked" dans le panneau de métadonnées de scène
  - Badge triangle editable dans la liste des scènes
  - Correction `selectSequence()` pour afficher le panneau de métadonnées
- `data/js/custom-desks-manager.js` :
  - Ajout du badge triangle editable pour les scènes editables dans les custom desks
- `data/js/color-picker.js` :
  - Passage des `channelUpdates` avec indices à `updateActiveSceneIfEditable()`
- `data/js/qlc-importer.js` :
  - Application du minimum 100ms lors de l'importation des chasers et séquences QLC+
- `data/js/api.js` :
  - Migration pour définir `locked: true` par défaut pour les scènes existantes
  - Application du minimum 100ms lors du chargement des séquences

**CSS**
- `data/css/dmx-scenes2.css` : Badge triangle editable en blanc (au lieu de vert)
- `data/css/dmx-scenes.css` : Badge triangle editable en blanc pour les boutons de scènes

### Points techniques clés

**Structure scène editable**
```javascript
scene = {
  id: "scene_123",
  name: "Ma scène",
  locked: false,  // false = editable, true = locked (défaut)
  fixtureStates: {...},
  // ...
}
```

**Sauvegarde différée des scènes editables**
- Modifications accumulées en mémoire (`editableSceneModified = true`)
- Sauvegarde déclenchée uniquement à des points précis :
  - Avant de rappeler une autre scène (sauf flash scenes)
  - Avant de démarrer une séquence
  - Lors du passage de LIVE à EDIT
- Évite les saccades pendant les fades

**Conversion indices → noms de canaux**
- Les `channelUpdates` arrivent avec des indices 1-based (ex: `{1: 255, 2: 128}`)
- Conversion vers noms de canaux (ex: `{"Red": 255, "Green": 128}`)
- Utilise `fixtureType.channels` pour la conversion

**Minimum 100ms pour hold**
- Validation côté client : `min="100"` sur l'input
- Validation côté code : `Math.max(100, holdValue)`
- Application automatique lors de :
  - Création de step
  - Modification de step
  - Duplication de step
  - Importation QLC+
  - Chargement JSON

### Versions OTA

- **2025-11-18_052449** : Scènes editables + minimum 100ms hold + badge triangle blanc

---

## 2025-11-13 - Multi-device sync & Support tactile iPad

### Nouveautés documentées

**Synchronisation multi-device (PUSH/SYNC)**
- ✅ Nouveau système de synchronisation des dossiers de scènes entre devices
- ✅ Migration de `localStorage` vers `store.sceneFolders` (synchronisé avec ESP32)
- ✅ Boutons **📤 PUSH** et **🔄 SYNC** dans la barre de contrôle
- ✅ Les dossiers de scènes sont maintenant inclus dans tous les snapshots et exports JSON
- ✅ Workflow multi-device : PUSH avant de quitter un device, SYNC en arrivant sur un autre

**Support tactile unifié (iPad/iPhone)**
- ✅ Détection automatique du type d'appareil (touch vs souris)
- ✅ Fonctions utilitaires : `getEventCoords()`, `addPointerListeners()`, `removePointerListeners()`
- ✅ Dans `scenes->sets` : tap sur fixture/scène = sélection/désélection
- ✅ Dans `scenes->scenes` : 
  - Tap court = sélection/désélection du channel
  - Drag vertical = modification de la valeur (haut = augmenter, bas = diminuer)
- ✅ Comportement desktop préservé (clic gauche, clic droit, sélection multiple)
- ⚠️ Pas de sélection multiple sur tactile (par design)

**Interface utilisateur**
- ✅ Remplacement du `prompt()` par un modal personnalisé pour l'export JSON
- ✅ Modal avec champ de texte, boutons Annuler/Télécharger, support Enter/Escape
- ✅ PWA : Meta tags et manifest pour mode plein écran sur iOS

**Corrections de bugs**
- 🐛 Fix : Crash ESP32 lors de la création de scène (watchdog timeout)
- 🐛 Fix : Sauvegarde différée au lieu de sauvegarde immédiate pour éviter les blocages
- 🐛 Fix : Écriture chunked avec `yield()` dans `handleSaveDMXScenes()`
- 🐛 Fix : Flash scenes maintenant calculées côté client (pas de parsing JSON sur ESP32)

### Fichiers mis à jour

**JavaScript (client)**
- `data/js/store.js` : Ajout de `sceneFolders: { folders: [], order: [] }`
- `data/js/app.js` : Ajout des fonctions `pushToESP32()` et `syncFromESP32()`
- `data/js/api.js` : Inclusion de `sceneFolders` dans `saveScenes()` et `loadScenes()`
- `data/js/scenes-page.js` : 
  - Ajout détection tactile et fonctions unifiées pointer events
  - Modification `loadFolderOrder()`, `saveFolderOrder()`, `createFolder()`, `deleteFolder()`
  - Support touch dans `buildButtonsSection()` et `buildFixturesSection()`
  - Support touch pour modification valeurs channels
- `data/js/snapshots-manager.js` : 
  - Inclusion de `sceneFolders` dans `createSnapshot()` et `restoreSnapshot()`
  - Modal personnalisé pour `saveToFile()`

**HTML/CSS**
- `data/dmx-console.html` : Ajout boutons PUSH/SYNC, meta tags PWA
- `data/css/dmx-app.css` : Styles pour `.sync-btn`, mode standalone PWA
- `data/manifest.webmanifest` : Nouveau fichier pour PWA

**Firmware (ESP32)**
- `src/web_interface.cpp` : 
  - Handler pour `/manifest.webmanifest`
  - Écriture chunked avec `yield()` dans `handleSaveDMXScenes()`
- Pas de changement dans `dmx_console.cpp` (flash scenes déjà gérés côté client)

### Points techniques clés

**Structure `sceneFolders` dans le store**
```javascript
store.sceneFolders = {
  folders: [],  // Liste des noms de dossiers explicitement créés
  order: []     // Ordre d'affichage des dossiers
}
```

**Détection du type d'appareil**
```javascript
this.isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
```

**Événements unifiés touch/mouse**
- Utilise `touchstart/touchmove/touchend` sur tactile
- Utilise `mousedown/mousemove/mouseup` sur desktop
- Fonction `getEventCoords(e)` pour extraire `{x, y}` de n'importe quel événement

**Sauvegarde différée des scènes**
- `saveScene()` : marque `pendingSave = true` au lieu de sauvegarder immédiatement
- Évite les appels `handleSaveDMXScenes()` qui peuvent bloquer le watchdog
- Sauvegarde déclenchée lors du changement d'onglet ou passage en mode LIVE

**Écriture chunked avec yield**
```cpp
// Écriture par blocs de 256 bytes avec yield() entre chaque
while (offset < jsonData.length()) {
  size_t toWrite = min(256, jsonData.length() - offset);
  file.write((const uint8_t*)(jsonData.c_str() + offset), toWrite);
  offset += toWrite;
  if (offset < jsonData.length()) {
    yield();  // Rafraîchir le watchdog
  }
}
```

### Versions OTA

- **2025-11-13_040232** : Corrections sauvegarde différée + logs debug
- **2025-11-13_042704** : Boutons PUSH/SYNC + sceneFolders synchronisés
- **2025-11-13_044654** : Support tactile channels (scenes->scenes)
- **2025-11-13_050435** : Support tactile fixtures/scènes (scenes->sets) + modal export JSON

---

## 2025-11-11 - Éditeur de scènes compact & snapshots fiables

### Nouveautés documentées

**Gestion manuelle des scènes / sets / séquences**
- ❌ Suppression des sauvegardes automatiques côté navigateur
- ✅ Les données restent en mémoire dans `store.*`
- ✅ Sauvegarde explicite via les 3 snapshots embarqués ou export JSON

**Snapshots embarqués robustes**
- ✅ Upload chunké (12 KB) lorsque le snapshot dépasse la limite HTTP
- ✅ Inclusion des `sets` lors de la sauvegarde/restauration
- ♻️ Fallback automatique vers le mode chunké si l’upload direct échoue

**Éditeur SCENES remanié**
- ✅ Matrice compacte : label de fixture + ligne de boutons par canal
- ✅ Noms abrégés DIM / R / G / B / W / A / UV
- ✅ Bordures colorées pour les canaux RGB
- ✅ Labels cliquables/drag pour sélectionner un groupe de canaux
- ✅ Drag multi-sélection prioritaire (clic préservé si drag rapide désactivé)

**Stabilité OTA**
- ⚠️ Les mises à jour OTA nécessitent encore un redémarrage manuel dans certains cas
- ⏱️ Ajout d’une fermeture explicite de la connexion HTTP + délai de 2 s avant OTA
- 🧪 Investigations en cours (section troubleshooting mise à jour)

### Fichiers mis à jour

- `00-CHANGELOG-DOC.md` (ce fichier)
- `01-README.md`
- `03-ARCHITECTURE.md`
- `04-API.md`
- `07-TROUBLESHOOTING.md`
- `09-DMX-CONSOLE.md`

### Points techniques clés

- `scenes-page.js` n’appelle plus `api.saveScenes/Sequences/Sets`
- Les endpoints chunkés `/api/dmx/snapshot{n}/chunk` acceptent des fragments base64
- `snapshots-manager.js` sérialise désormais `store.sets` et bascule en chunké si besoin
- Les labels de fixture réagissent au drag (sélection groupée) via `handleChannelDragStart`
- OTA : fermeture du client HTTP (`webServer.client().stop()`) avant `performOTAUpdate`

---

# 2025-11-11 - Refactor sauvegardes scènes & UI SCENES

### Changements documentés

**Gestion des sauvegardes**
- ❌ Suppression de toutes les sauvegardes automatiques (`saveScenes`, `saveSequences`, `saveSets`)
- 💾 Les modifications restent en mémoire navigateur et se sauvegardent uniquement via les **snapshots internes** (slots 1, 2, 3)
- ✅ Les snapshots incluent désormais `sets` et s'uploadent en **chunks de 12KB** pour contourner les limites HTTP

**Console DMX – onglet SCENES**
- 🔁 Matrice compacte : labels de fixtures ultra-fins + boutons de canaux alignés
- 🔤 Noms abrégés DIM / R / G / B / W / A / UV
- 🎨 Bordures colorées pour R/G/B et label de fixture actif quand tous les canaux sont sélectionnés
- 🖱️ Interaction revisitée : drag prioritaire (avec support clic simple optionnel), labels de fixture = select/deselect all
- 🧰 Boutons « Tout sélectionner / Tout désélectionner » remis fonctionnels avec la nouvelle structure HTML

**OTA**
- ⚠️ Le problème de mise à jour OTA qui nécessite un redémarrage manuel persiste malgré plusieurs tentatives (fermeture connexions HTTP, délais étendus, etc.)

### Fichiers mis à jour
- `00-CHANGELOG-DOC.md` (ce fichier)
- `01-README.md`
- `03-ARCHITECTURE.md`
- `04-API.md`
- `07-TROUBLESHOOTING.md`
- `09-DMX-CONSOLE.md`

---

## 2025-11-03 - Système OTA (Over-The-Air) et gestion des versions

### Nouveautés documentées

**Système OTA (Over-The-Air Updates)**
- ✅ Mise à jour firmware et LittleFS via WiFi
- ✅ Menu OTA dans interface OLED
- ✅ Bouton ABOUT dans console web avec liste des versions
- ✅ API REST complète pour gestion OTA
- ✅ Synchronisation automatique des versions firmware et LittleFS

**Gestion des versions**
- ✅ Système de timestamp unique (`YYYY-MM-DD_HHMMSS`)
- ✅ Génération automatique via `build_and_upload.py`
- ✅ Synchronisation via `build_version.h` (firmware) et `version.txt` (LittleFS)
- ✅ Format d'affichage : `YYYYMMDD_HHMM` (sans tirets ni secondes)

### Fichiers mis à jour

**01-README.md**
- ➕ Caractéristiques OTA ajoutées
- ➕ Section "Build et upload automatique OTA"
- ✏️ Mise à jour système de version (timestamp au lieu de numéro)

**03-ARCHITECTURE.md**
- ➕ **Nouvelle section** : Gestion des versions et OTA
- ➕ Documentation scripts `build_and_upload.py` et `upload_ota.py`
- ➕ Architecture système OTA (serveur FTP, API PHP, client ESP32)
- ➕ Processus de mise à jour détaillé
- ✏️ Structure des fichiers mise à jour (ajout `build_version.h`, scripts)

**04-API.md**
- ➕ **Nouvelle section** : API OTA (Over-The-Air Updates)
- ➕ Documentation 4 nouveaux endpoints :
  - `GET /api/version` : Récupération versions installées
  - `GET /api/ota/list` : Liste versions disponibles
  - `POST /api/ota/update` : Lancement mise à jour OTA
  - `POST /api/ota/delete` : Suppression version OTA
- ➕ Exemples curl pour chaque endpoint
- ➕ Format des réponses JSON documenté
- ✏️ Section "Évolutions futures" mise à jour (V3.2 implémenté)

**08-MENU-AIDE.md**
- ➕ **Nouvelle section** : Menu OTA Update
- ➕ Navigation dans le menu OTA
- ➕ Processus de mise à jour documenté
- ➕ Actions disponibles (ENTER, UP/DOWN, MENU)
- ➕ Affichage des états (WiFi OFF, chargement, liste versions)
- ✏️ Navigation cyclique mise à jour (ajout menu OTA)

**00-CHANGELOG-DOC.md**
- Ce fichier – ajout de l'entrée courante

### Concepts techniques clés

**Synchronisation des versions** :
- Un seul timestamp généré par `build_and_upload.py`
- Synchronisé entre `build_version.h` (firmware) et `version.txt` (LittleFS)
- Format d'affichage : `YYYYMMDD_HHMM` (optimisé pour OLED)

**Buffer JSON dynamique** :
- Taille adaptative selon payload (4KB-16KB)
- Résout l'erreur "NoMemory" pour les listes importantes
- Utilise `DynamicJsonDocument` au lieu de `StaticJsonDocument`

**Mise à jour OTA séquentielle** :
1. Téléchargement firmware
2. Application firmware
3. Téléchargement LittleFS
4. Application LittleFS
5. Redémarrage automatique

---

## 2025-10-29 - Moniteur 2D temps réel & édition rapide

### Fichiers mis à jour

**09-DMX-CONSOLE.md**
- ➕ Nouvelle section **Moniteur 2D** (modes OFF/SPLIT/FLOAT, drag & drop, sauvegarde LittleFS)
- 📡 Mention de la **visualisation temps réel** pendant les fades (WebSocket 10 Hz)
- ✏️ Mise à jour de la partie **Édition de scène** (champs inline : nom, couleur, fade)
- 🔁 Ajout d'une note sur la mise à jour en continu des faders & du moniteur

**00-CHANGELOG-DOC.md**
- Ce fichier – ajout de l'entrée courante

---

## 2025-01-18 - Documentation Console DMX Avancée

### Nouveaux fichiers

**09-DMX-CONSOLE.md** - Documentation complète de la console DMX avancée
- Vue d'ensemble et modes d'utilisation (EDIT/LIVE)
- Gestion des fixtures (types, ajout, édition)
- Color Picker HSV pour RGB/RGBW/RGBAW
- Système de scènes (capture, rappel, transposition automatique)
- **Système de Links** : Synchronisation automatique entre fixtures
- **Système de Virtual Dimmers** : Master dimmers multiplicateurs avec cascade
- Patch visuel avec drag & drop
- Snapshots (save/load configurations complètes)
- Architecture technique détaillée
- Workflow typique et best practices
- Troubleshooting spécifique

### Fichiers mis à jour

**01-README.md**
- ✅ Ajout des caractéristiques de la console DMX avancée
- ✅ Référence au nouveau fichier 09-DMX-CONSOLE.md dans la structure
- ✅ Description des fonctionnalités principales (Links, Virtual Dimmers, etc.)

**03-ARCHITECTURE.md**
- ✅ Structure des fichiers mise à jour (fichiers CSS, JS, JSON)
- ✅ **Nouvelle section** : Console DMX Avancée - Architecture Frontend
- ✅ Documentation des 13 nouveaux modules JavaScript :
  - store.js (état global réactif)
  - api.js (WebSocket + REST)
  - app.js (orchestration)
  - delta-manager.js (batching DMX)
  - dmx-mapper.js (mapping fixtures ↔ DMX)
  - fader.js (classe Fader customisée)
  - fixtures-manager.js (CRUD fixtures)
  - fixtures-renderer.js (rendu UI)
  - scenes-manager.js (gestion scènes)
  - color-picker.js (sélecteur HSV)
  - patch-manager.js (patch visuel)
  - links-manager.js (système Links)
  - virtual-dimmers-manager.js (système Virtual Dimmers)
  - snapshots-manager.js (save/load global)
- ✅ Explication détaillée de l'ordre de calcul DMX (Links → Virtual Dimmers)

**04-API.md**
- ✅ **Nouvelle section** : API Console DMX Avancée
- ✅ Documentation de 12 nouveaux endpoints :
  - `/dmx-console` : Interface console
  - `/api/dmx/setup` : Configuration fixtures (GET/POST)
  - `/api/dmx/scenes` : Scènes (GET/POST)
  - `/api/dmx/links` : Configuration links (GET/POST)
  - `/api/dmx/virtualdimmers` : Virtual dimmers (GET/POST)
  - `/api/dmx/fixtureTypes` : Liste types disponibles
  - `/api/dmx/fixtures/:type` : Définition d'un type
  - `/ws` : WebSocket temps réel (bidirectionnel)
- ✅ Exemples de requêtes/réponses JSON
- ✅ Documentation protocole WebSocket (messages client/serveur)

**05-MODES.md**
- ✅ Modes 1, 2, 3, 4 : Ajout description console DMX avancée
- ✅ Accès aux différentes interfaces (/, /home, /dmx-console)
- ✅ Fonctionnalités disponibles (fixtures, scènes, links, VDs, patch, mode LIVE)
- ✅ Mise à jour "Utilisation console DMX" avec lien vers doc complète
- ✅ Limitations actualisées (512 canaux, latence 10-20ms WebSocket)
- ✅ Cas d'usage enrichis pour chaque mode

**07-TROUBLESHOOTING.md**
- ✅ **Nouvelle section** : Console DMX Avancée - Problèmes spécifiques
- ✅ WebSocket ne se connecte pas
- ✅ Fixtures ne répondent pas
- ✅ Scènes ne rappellent pas correctement
- ✅ Virtual Dimmers sans effet
- ✅ Links ne synchronisent pas
- ✅ Patch refuse de valider
- ✅ Page charge lentement (iPad/tablette)
- ✅ Faders visuels décalés (explication master dimmer)
- ✅ Snapshots embarqués ne chargent pas

## Nouvelles fonctionnalités documentées

### Système de Links (Synchronisation Fixtures)
- Création de groupes de fixtures
- Synchronisation automatique des paramètres
- Mapping de paramètres entre types différents
- Propagation instantanée des changements
- Sauvegarde dans les scènes
- Interface visuelle avec boutons SEL et fonds fuschia

### Système de Virtual Dimmers (Master Dimmers)
- Faders multiplicateurs virtuels (0-255 → 0-100%)
- Multiplication en cascade (VD1 × VD2 × VD3...)
- **Master dimmer behavior** : Préservation valeurs logiques
- Application uniquement sur sortie DMX (pas sur UI)
- Assignation cibles fixture ou autres VDs
- Sauvegarde associations dans scènes
- Interface visuelle avec fonds orange/bleu ciel

### Autres améliorations documentées
- Page d'accueil avec logo et animation de chargement
- Prefetching des ressources pour navigation rapide
- Color Picker HSV professionnel
- Patch visuel drag & drop avec détection collisions
- Scènes avec structure fixture-based (transposition automatique)
- Snapshots embarqués (3 slots LittleFS) et fichiers locaux
- Mode LIVE optimisé pour performances
- Communication WebSocket temps réel

## Structure complète de la documentation

1. **00-CHANGELOG-DOC.md** - Historique modifications documentation (ce fichier)
2. **01-README.md** - Vue d'ensemble du projet
3. **02-CONTEXT.md** - Contexte et historique
4. **03-ARCHITECTURE.md** - Architecture technique (C++ backend + JS frontend)
5. **04-API.md** - Documentation API REST et WebSocket
6. **05-MODES.md** - Description des 6 modes de fonctionnement
7. **06-HARDWARE.md** - Configuration hardware et pinout
8. **07-TROUBLESHOOTING.md** - Guide de dépannage complet
9. **08-MENU-AIDE.md** - Système de menu OLED
10. **09-DMX-CONSOLE.md** - **Console DMX avancée (guide complet)**

## Notes pour les développeurs

### Concepts clés à retenir

**Ordre de calcul DMX** :
```
1. Valeur logique (fixture.params[paramName])
2. Application Links (synchronisation)
3. Application Virtual Dimmers (multiplication)
4. Envoi valeur finale au DMX hardware
```

**Master Dimmer Pattern (Virtual Dimmers)** :
- Les faders affichent les **valeurs logiques** (programmées)
- Le DMX hardware reçoit les **valeurs finales** (avec VDs appliqués)
- Les scènes stockent et rappellent des **valeurs absolues** (non affectées par les VD)
- Les VD ne s'appliquent qu'aux **contrôles manuels** (faders, color picker, MIDI)
- Permet de baisser l'intensité globale sans perdre les programmations

**Structure de scène (fixture-based)** :
```json
{
  "fixtureStates": {
    "fixture_123": { "red": 255, "green": 0, "blue": 0 }
  }
}
```
Au lieu de :
```json
{
  "values": { "1": 255, "2": 0, "3": 0 }
}
```
Permet la **transposition automatique** lors des changements d'adresses DMX.

### Fichiers critiques

**Backend (C++ / ESP32)** :
- `src/web_interface.cpp` : Routes API, WebSocket serveur
- `data/dmx/*.json` : Stockage configurations LittleFS

**Frontend (JavaScript ES6 modules)** :
- `data/js/app.js` : Point d'entrée, orchestration
- `data/js/store.js` : État global réactif
- `data/js/delta-manager.js` : Batching DMX, anti-récursion
- `data/js/links-manager.js` : Synchronisation fixtures
- `data/js/virtual-dimmers-manager.js` : Master dimmers

## Prochaines étapes

### Documentation future (v3.2)
- [ ] Guide vidéo tutoriel
- [ ] Exemples de configurations (presets)
- [ ] Guide d'extension (custom fixtures)
- [ ] API pour développeurs tiers

### Fonctionnalités à documenter (quand implémentées)
- [ ] Timeline automatique
- [ ] Effets dynamiques (chase, fade)
- [ ] Midi learn
- [ ] Multi-univers (>512 canaux)
- [ ] Support sACN (E1.31)

---

**Date de mise à jour** : 2025-12-02  
**Version** : PoulpyLights v3.0  
**Contributeurs** : mrpoulpy + Claude AI  

