# Documentation Technique - PoulpyLights v3.0

**Version 29 - 19/09/2025 - Ajout mode Web-to-DMX**

## Vue d'ensemble

PoulpyLights v3.0 est un système de contrôle de LED DMX/ArtNet basé sur ESP32-S3. Il fonctionne comme un **émetteur** qui contrôle des **récepteurs LED** via ESP-NOW, avec une interface web moderne, un système de gestion des groupes, et un **mode Web-to-DMX** pour contrôler directement des appareils DMX depuis un téléphone.

## Architecture du système

### Hardware
- **MCU** : ESP32-S3 DevKitC-1
- **Interface utilisateur** : OLED 128x64 (SSD1306) + 4 boutons + 4 switches
- **Communication** : ESP-NOW (récepteurs), WiFi (interface web), RS485 (DMX)
- **Stockage** : EEPROM (configuration), LittleFS (fichiers web)

### Modes de fonctionnement
- **DMX Mode** : Réception DMX via RS485, transmission ESP-NOW
- **ArtNet Mode** : Réception ArtNet via WiFi, transmission ESP-NOW
- **Mode Émetteur/Récepteur** : Configurable via switch 3

## Structure du code

### Fichiers principaux
- `src/main.cpp` : Code principal (4645 lignes)
- `data/` : Fichiers web (HTML, CSS, JS)
- `platformio.ini` : Configuration PlatformIO

### Bibliothèques utilisées
```ini
adafruit/Adafruit SSD1306@^2.5.15
adafruit/Adafruit GFX Library@^1.11.5
luksal/ESP32-DMX-RX@^0.1.0
mathertel/OneButton@^2.0.3
rstephan/ArtnetWifi@^1.5.1
tzapu/WiFiManager@^2.0.17
adafruit/Adafruit NeoPixel@^1.15.1
bblanchon/ArduinoJson@^6.21.3
```

## Configuration des pins

```cpp
// Switches et boutons
#define SWITCH_1_PIN 1     // Sélection mode DMX/ArtNet
#define SWITCH_2_PIN 2     // Contrôle LEDs locales
#define SWITCH_3_PIN 10    // Mode TX/RX
#define SWITCH_4_PIN 11    // Interface web
#define BUTTON_1_PIN 4     // Navigation
#define BUTTON_2_PIN 5     // Navigation
#define BUTTON_3_PIN 6     // Navigation
#define BUTTON_4_PIN 7     // Navigation

// OLED
#define OLED_SDA_PIN 8
#define OLED_SCL_PIN 9

// DMX
#define DMX_DIR_PIN 21     // Contrôle direction RS485
```

## Configuration des Switches

### Description des Switches

| Switch | Pin | Fonction | Redémarrage |
|--------|-----|----------|-------------|
| **Switch 1** | GPIO 1 | Mode de Communication (DMX/ArtNet) | ✅ Oui |
| **Switch 2** | GPIO 2 | Contrôle LEDs locales | ❌ Non |
| **Switch 3** | GPIO 10 | Mode Émetteur/Récepteur | ✅ Oui |
| **Switch 4** | GPIO 11 | Interface Web | ❌ Non |

### Comportement des Switches

#### Switches avec Redémarrage Automatique
- **Switch 1** et **Switch 3** sont surveillés en continu
- Si leur état change pendant le fonctionnement, l'ESP32 redémarre automatiquement
- Permet de changer le mode de fonctionnement à chaud

#### Switches sans Redémarrage
- **Switch 2** et **Switch 4** peuvent être modifiés à chaud
- **Switch 2** : Active/désactive les LEDs locales instantanément
- **Switch 4** : Active/désactive l'interface web instantanément

### Combinaisons de Switches Possibles

| Switch 1 | Switch 3 | Switch 4 | Mode | Description |
|----------|----------|----------|------|-------------|
| OFF (DMX) | OFF (TX) | OFF | **Émetteur DMX** | Réception DMX via RS485, transmission ESP-NOW, interface web désactivée |
| OFF (DMX) | OFF (TX) | ON | **Émetteur DMX + Web** | Réception DMX via RS485, transmission ESP-NOW, interface web activée |
| ON (ArtNet) | OFF (TX) | OFF | **Émetteur ArtNet** | Réception ArtNet via WiFi, transmission ESP-NOW, interface web désactivée |
| ON (ArtNet) | OFF (TX) | ON | **Émetteur ArtNet + Web** | Réception ArtNet via WiFi, transmission ESP-NOW, interface web activée |
| OFF (DMX) | ON (RX) | OFF | **Récepteur DMX** | Réception ESP-NOW, transmission DMX via RS485, interface web désactivée |
| OFF (DMX) | ON (RX) | ON | **Récepteur DMX + Web** | Réception ESP-NOW, transmission DMX via RS485, interface web activée |
| ON (ArtNet) | ON (RX) | OFF | **Récepteur ArtNet** | Réception ESP-NOW, transmission ArtNet via WiFi, interface web désactivée |
| ON (ArtNet) | ON (RX) | ON | **Récepteur ArtNet + Web** | Réception ESP-NOW, transmission ArtNet via WiFi, interface web activée |

### Analyse Détaillée des Modes de Fonctionnement

#### 🔴 **Mode Émetteur DMX** (Switch 1=OFF, Switch 3=OFF)
- **Réception** : DMX via RS485 (pin 18)
- **Émission** : ESP-NOW vers récepteurs
- **Interface Web** : Point d'accès local `PoulpyLights-Setup` (si Switch 4=ON)
- **Contrôle Web** : Remplace les données DMX pour l'envoi ESP-NOW
- **Usage** : Console DMX → Contrôle récepteurs LED

#### 🔵 **Mode Émetteur ArtNet** (Switch 1=ON, Switch 3=OFF)
- **Réception** : ArtNet via WiFi (réseau existant)
- **Émission** : ESP-NOW vers récepteurs + DMX physique (si Switch 4=ON)
- **Interface Web** : Réseau WiFi existant (si Switch 4=ON)
- **Contrôle Web** : Remplace les données ArtNet pour l'envoi ESP-NOW + génère du DMX physique
- **Usage** : Logiciel lighting → Contrôle récepteurs LED + mode Web-to-DMX pour PAR LED

#### 🟡 **Mode Récepteur DMX** (Switch 1=OFF, Switch 3=ON)
- **Réception** : ESP-NOW depuis émetteur
- **Émission** : DMX via RS485 (pin 17)
- **Interface Web** : Point d'accès local `PoulpyLights-Setup` (si Switch 4=ON)
- **Contrôle Web** : LEDs locales uniquement (pas de modification DMX)
- **Usage** : Répéteur DMX pour étendre la portée

#### 🟢 **Mode Récepteur ArtNet** (Switch 1=ON, Switch 3=ON)
- **Réception** : ESP-NOW depuis émetteur + ArtNet via WiFi
- **Émission** : ArtNet via WiFi (retransmission)
- **Interface Web** : Réseau WiFi existant (si Switch 4=ON)
- **Contrôle Web** : LEDs locales uniquement (pas de modification ArtNet)
- **Usage** : Répéteur ArtNet pour étendre la portée réseau

### Flux de Données par Mode

#### Mode Émetteur (Switch 3 = OFF)
```
Source → ESP32 → ESP-NOW → Récepteurs
  ↓
DMX/ArtNet → myDMX[] → sendDMXvalues() → ESP-NOW
```

#### Mode Récepteur (Switch 3 = ON)
```
Émetteur → ESP-NOW → ESP32 → Sortie + LEDs locales
  ↓
ESP-NOW → receivedDMXData[] → DMX/ArtNet + LEDs
```

### Interface Web - Contrôle selon le Mode

#### Mode Émetteur
- **Contrôle** : Données envoyées en ESP-NOW
- **Fonction** : Remplace temporairement DMX/ArtNet
- **Usage** : Test et création d'effets sans console externe

#### Mode Récepteur
- **Contrôle** : LEDs locales uniquement
- **Fonction** : Test d'éclairage indépendant
- **Limitation** : Ne peut pas modifier les données retransmises

### Mode Web-to-DMX Spécial

Le **Mode Émetteur ArtNet + Web** (Switch 1=ON, Switch 3=OFF, Switch 4=ON) offre une fonctionnalité unique :

#### 🎯 **Web-to-DMX Direct**
- **Activation** : Activer le contrôle web dans l'interface
- **Fonction** : Génère du DMX physique depuis l'interface web
- **Usage** : Contrôle direct de PAR LED depuis un téléphone
- **Avantages** : 
  - Aucun ordinateur requis
  - Aucun accessoire réseau supplémentaire
  - Aucune application supplémentaire
  - Interface web responsive accessible depuis tout appareil

#### 🔌 **Connexion Matérielle**
- **Sortie DMX** : Pin 17 (RS485 TX)
- **Direction RS485** : Pin 21 (HIGH pour émission)
- **Configuration** : DMX standard 250kbps, 8N2
- **Compatibilité** : Tous appareils DMX standard (PAR LED, etc.)

### Variables de Contrôle

```cpp
// Variables pour le contrôle du switch 2 (LEDs locales)
bool localLedEnabled = true;      // État actuel du switch 2
bool prevLocalLedEnabled = true;  // État précédent pour détecter les changements

// Variables pour le contrôle du switch 1 (détection changement mode DMX/ArtNet)
bool initialSwitch1State = false;     // État initial du switch 1
bool lastSwitch1State = false;        // Dernier état lu du switch 1
unsigned long lastSwitch1Check = 0;   // Timestamp de la dernière vérification

// Variables pour le contrôle du switch 3 (mode émetteur/récepteur)
bool initialSwitch3State = false;     // État initial du switch 3
bool lastSwitch3State = false;        // Dernier état lu du switch 3
unsigned long lastSwitch3Check = 0;   // Timestamp de la dernière vérification
```

### Modes Recommandés

- **Usage Domestique** : DMX + TX + Web (Switch 1=OFF, Switch 3=OFF, Switch 4=ON)
  - Console DMX → Contrôle récepteurs LED avec interface web pour test
- **Événements Professionnels** : ArtNet + TX + Web (Switch 1=ON, Switch 3=OFF, Switch 4=ON)
  - Logiciel lighting → Contrôle récepteurs LED avec interface web
- **Chaîne de Récepteurs DMX** : DMX + RX + Web (Switch 1=OFF, Switch 3=ON, Switch 4=ON)
  - Répéteur DMX pour étendre la portée avec interface web locale
- **Répéteur ArtNet** : ArtNet + RX + Web (Switch 1=ON, Switch 3=ON, Switch 4=ON)
  - Répéteur ArtNet pour étendre la portée réseau avec interface web

## Système de communication ESP-NOW

### Structure des paquets
```cpp
typedef struct struct_dmx_packet {
  uint8_t blockNumber;      // 255 = commande, autre = données DMX
  uint8_t dmxvalues[128];   // Valeurs DMX (128 canaux max par paquet)
  uint8_t data[100];        // Données additionnelles (commandes, etc.)
} struct_dmx_packet;
```

### Codes de commande
```cpp
#define OTA_UPDATE_CMD 0xFA        // Mise à jour firmware
#define REQUEST_MAC_CMD 0xFB       // Demande adresse MAC
#define RESPONSE_MAC_CMD 0xFC      // Réponse adresse MAC
#define ENTER_REMOTE_SETUP_CMD 0xFD // Entrée en setup à distance
#define EXIT_REMOTE_SETUP_CMD 0xFE  // Sortie du setup à distance
#define SET_GROUP_NUMBER_CMD 0xFF   // Définition numéro de groupe
#define PANIC_RESTART_CMD 0xF9     // Redémarrage tous les récepteurs
```

### Signature de validation
```cpp
#define SIGNATURE_A 0x3C  // 0011 1100
#define SIGNATURE_B 0x61  // 0110 0001
#define SIGNATURE_C 0x05  // 0000 0101
```

## API Web

### Routes disponibles
- `GET /` : Interface web principale
- `POST /api/dmx` : Contrôle DMX et presets
- `GET /api/webcontrol` : Statut du contrôle web
- `POST /api/config` : Configuration système
- `GET /api/status` : Statut système
- `GET /api/groups` : Gestion des groupes
- `POST /api/groups` : Commandes groupes

### Commandes DMX API
```json
// Activation/désactivation contrôle web
{"command": "enable_web_control"}
{"command": "disable_web_control"}

// Mise à jour valeurs DMX (format hex)
{"command": "set_dmx_values", "data": "FF0000FF..."}

// Mise à jour partielle (format optimisé)
{"command": "update_dmx_values", "data": "040100FF0200FF..."}

// Presets
{"command": "save_preset", "preset_id": 0}
{"command": "load_preset", "preset_id": 0}
```

### Commandes Groupes API
```json
// Scan des récepteurs
{"command": "scan_receivers"}

// Sélection d'un récepteur
{"command": "select_receiver", "mac": "AA:BB:CC:DD:EE:FF"}

// Attribution d'un groupe
{"command": "set_group", "mac": "AA:BB:CC:DD:EE:FF", "group": 1}

// Désélection
{"command": "deselect_receiver", "mac": "AA:BB:CC:DD:EE:FF"}

// Panic restart
{"command": "panic_restart"}
```

## Système de découverte des récepteurs

### Structure DiscoveredReceiver
```cpp
struct DiscoveredReceiver {
  uint8_t macAddress[6];  // Adresse MAC
  bool isValid;           // Entrée valide
  uint32_t lastSeen;      // Timestamp dernière détection
  uint8_t groupNumber;    // Numéro de groupe actuel
};
```

### Processus de découverte
1. Envoi de `REQUEST_MAC_CMD` en broadcast
2. Réception de `RESPONSE_MAC_CMD` avec MAC + groupe
3. Stockage dans `discoveredReceivers[]` (max 64)
4. Auto-sélection du premier récepteur trouvé
5. Prévisualisation automatique

## Système de presets

### Configuration EEPROM
```cpp
#define MAX_PRESETS 10                    // 10 presets
#define PRESET_SIZE 100                   // 100 canaux par preset
#define EEPROM_PRESET_START 200           // Adresse de début
// Preset 0: EEPROM[200-299], Preset 1: EEPROM[300-399], etc.
```

### Fonctions principales
- `savePresetToEEPROM(int presetId)` : Sauvegarde différée
- `loadPresetFromEEPROM(int presetId)` : Chargement différé
- Variables `pendingSavePreset`, `pendingLoadPreset` pour éviter les plantages HTTP

## Modes de couleur DMX

### Mode 0 : Couleur unique
- Canal 1 : Mode (0)
- Canal 2 : Rouge
- Canal 3 : Vert
- Canal 4 : Bleu

### Mode 1 : Rainbow
- Canal 1 : Mode (1)
- Canal 2-4 : Vitesse (offset, densité, vitesse)

### Mode 2 : Rainbow + Intensity
- Canal 1 : Mode (2)
- Canal 2-4 : Vitesse
- Canal 5 : Intensité

### Mode 6 : Couleurs par groupe
- Canal 1 : Mode (6)
- Groupe 0 : Canaux 2,3,4 (R,G,B)
- Groupe 1 : Canaux 5,6,7 (R,G,B)
- Groupe N : Canaux (2+N*3) à (4+N*3)

### Mode 255 : Test groupe
- Canal 1 : Mode (255)

## Interface OLED

### États de menu
```cpp
enum MenuState {
  MENU_MAIN,              // Menu principal
  MENU_OFFSET,            // Configuration offset DMX
  MENU_WIFI_SETUP,        // Configuration WiFi
  MENU_LEDS_CONFIG,       // Configuration LEDs
  MENU_STATUS,            // Statut système
  MENU_REMOTE_RECV_SETUP, // Setup récepteurs à distance
  MENU_OTA_UPDATE,        // Mise à jour OTA
  MENU_GROUPS_SETUP,      // Configuration groupes
  MENU_RECEIVER_CONFIG,   // Configuration récepteur sélectionné
  MENU_RUNNING            // Mode fonctionnement normal
};
```

### Navigation
- **Boutons 1-2** : Navigation haut/bas
- **Bouton 3** : Sélection/Entrée
- **Bouton 4** : Retour/Menu
- **Appui long** : Incrémentation rapide des valeurs numériques

## Système OTA

### Types de mise à jour
- **Type 0** : Firmware seulement
- **Type 1** : Firmware + LittleFS

### Processus OTA émetteur
1. Configuration WiFi via WiFiManager
2. Sauvegarde credentials en EEPROM
3. Marquage `OTA_PENDING` en EEPROM
4. Téléchargement depuis `http://mrledtubefirmware.gaetanstreel.com/emitter/firmware.bin`
5. Redémarrage automatique

### Processus OTA récepteurs
1. Envoi `OTA_UPDATE_CMD` avec credentials WiFi
2. Récepteurs se connectent et téléchargent le firmware
3. Redémarrage automatique

## Gestion mémoire et performance

### Optimisations
- **Throttling** : 10 FPS max pour les mises à jour web
- **Mise à jour partielle** : Seuls les canaux modifiés sont envoyés
- **EEPROM différé** : Évite les plantages dans les callbacks HTTP
- **Gestion intelligente** : 50Hz si changements, 5Hz sinon

### Surveillance
- Vérification mémoire libre toutes les 30 secondes
- Diagnostic ESP-NOW en cas d'erreurs
- Reconnexion WiFi automatique en mode ArtNet

## Configuration et déploiement

### Compilation
```bash
pio run -e esp32-s3-devkitc-1
```

### Upload firmware
```bash
pio run -e esp32-s3-devkitc-1 -t upload
```

### Upload fichiers web
```bash
pio run -e esp32-s3-devkitc-1 -t uploadfs
```

### Configuration initiale
1. **Switch 1** : DMX (OFF) ou ArtNet (ON)
2. **Switch 2** : LEDs locales (OFF=désactivées, ON=activées)
3. **Switch 3** : Émetteur (OFF) ou Récepteur (ON)
4. **Switch 4** : Interface web (ON pour activer)

## Dépannage

### Problèmes courants
- **Pas de récepteurs découverts** : Vérifier alimentation et proximité
- **Interface web inaccessible** : Vérifier Switch 4 et WiFi
- **Erreurs ESP-NOW** : Redémarrer l'émetteur
- **Plantages EEPROM** : Utiliser les opérations différées

### Logs de diagnostic
- Serial Monitor à 115200 baud
- Messages de statut ESP-NOW
- Compteurs de trames ArtNet
- Surveillance mémoire

## Évolutions futures

### Améliorations possibles
- Support de plus de 64 récepteurs
- Interface web responsive améliorée
- Système de sauvegarde/restauration complet
- Support de protocoles supplémentaires
- Interface de configuration avancée

### Points d'attention
- Limitation mémoire ESP32-S3
- Gestion des conflits WiFi/ESP-NOW
- Optimisation des performances en temps réel
- Robustesse des communications sans fil
