# Modes de fonctionnement - PoulpyLights v3.0

## Vue d'ensemble

PoulpyLights v3.0 propose 6 modes de fonctionnement configurables via 4 switches hardware. Chaque mode est optimisé pour un cas d'usage spécifique et initialise uniquement les composants nécessaires.

## Table des modes

| Mode | Binaire | Switches (1234) | Nom | WiFi | DMX IN | DMX OUT | ESP-NOW | Web |
|------|---------|-----------------|-----|------|--------|---------|---------|-----|
| 0 | 0000 | OFF,OFF,OFF,OFF | DMX→ESPNOW | - | ✓ | - | ✓ | - |
| 1 | 0001 | OFF,OFF,OFF,ON | Web(WiFi)→DMX | STA | - | ✓ | - | ✓ |
| 2 | 0010 | OFF,OFF,ON,OFF | Web(WiFi)→DMX+ESPNOW | STA | - | ✓ | ✓ | ✓ |
| 3 | 0011 | OFF,OFF,ON,ON | Web(AP)→DMX | AP | - | ✓ | - | ✓ |
| 4 | 0100 | OFF,ON,OFF,OFF | Web(AP)→DMX+ESPNOW | AP | - | ✓ | ✓ | ✓ |
| 5 | 0101 | OFF,ON,OFF,ON | ArtNet→DMX | STA | - | ✓ | - | - |
| 6 | 0110 | OFF,ON,ON,OFF | ArtNet→DMX+ESPNOW | STA | - | ✓ | ✓ | - |

**Légende** :
- **WiFi STA** : Connexion à un réseau WiFi existant
- **WiFi AP** : Création d'un Access Point
- **DMX IN** : Réception DMX via UART2
- **DMX OUT** : Émission DMX via Serial2
- **ESP-NOW** : Communication sans-fil ESP32
- **Web** : Interface web disponible

---

## Mode 0 : DMX → ESP-NOW
**Configuration switches** : OFF, OFF, OFF, OFF (0000)

### Description
Réception d'un signal DMX512 filaire et diffusion sans-fil vers multiples récepteurs ESP-NOW.

### Cas d'usage
- Éviter de tirer des câbles DMX longue distance
- Contrôler plusieurs zones d'éclairage depuis une seule source DMX
- Installation temporaire sans infrastructure câblée

### Configuration
- **DMX Input** : Pin 18 (RX UART2)
- **Direction RS485** : Pin 21 (LOW = réception)
- **ESP-NOW** : Canal 1, broadcast FF:FF:FF:FF:FF:FF
- **WiFi** : Mode STA minimal, canal 1 forcé (requis pour ESP-NOW)

### Flux de données
```
Source DMX → Pin 18 → UART2 → DMX::Read()
  → checkDMXDataChanged()
  → sendDMXvalues() (4 paquets de 128 bytes)
  → Broadcast ESP-NOW
  → Récepteurs sans-fil
```

### Fréquence d'envoi
- **Données changeantes** : 50 Hz (20ms)
- **Données stables** : 5 Hz (200ms)

### Affichage OLED
```
Mode 0: DMX->ESPNOW
WiFi: OFF
ESP-NOW: ON

CH1: 255 CH2: 128
CH3:   0 CH4:  64
```

### Limitations
- ⚠️ Portée ESP-NOW : ~100m en ligne de vue
- ⚠️ Maximum 20 récepteurs recommandés pour performance optimale

### Test
1. Connecter source DMX (console, logiciel) au pin 18
2. Vérifier LED activité sur récepteurs ESP-NOW
3. Observer valeurs DMX sur écran OLED

**État** : ✅ **CORRIGÉ** - WiFi STA minimal ajouté pour ESP-NOW

---

## Mode 1 : Web (WiFi) → DMX
**Configuration switches** : OFF, OFF, OFF, ON (0001)

### Description
Interface web accessible sur réseau WiFi local pour contrôler jusqu'à 16 canaux DMX via navigateur.

### Cas d'usage
- Mini-console DMX portable
- Contrôle rapide de quelques projecteurs
- Tests et réglages d'éclairage
- Setup simple sans besoin de logiciel dédié

### Configuration
- **WiFi** : Connexion au réseau local (WiFiManager)
- **mDNS** : http://poulpylights.local
- **DMX Output** : Pin 17 (TX Serial2)
- **Direction RS485** : Pin 21 (HIGH = émission)
- **Web Server** : Port 80

### Accès
1. **Premier démarrage** : Se connecter à "PoulpyLights-Setup", configurer WiFi
2. **Ensuite** : Naviguer vers http://poulpylights.local
3. **Interfaces disponibles** :
   - `/` : Page d'accueil avec logo
   - `/home` : Interface legacy (rubans LED)
   - `/dmx-console` : **Console DMX avancée professionnelle**
     - Fixtures (Dimmer, RGB, RGBW, RGBAW, Custom)
     - Scènes avec capture/rappel
     - Links (synchronisation fixtures)
     - Virtual Dimmers (master dimmers)
     - Patch visuel drag & drop
     - Mode LIVE optimisé
     - Communication WebSocket temps réel

### Flux de données
```
Navigateur → POST /api/dmx
  → handleDMXAPI()
  → myDMX[1-16]
  → sendWebDataAsDMX()
  → Serial2 Pin 17
  → Projecteurs DMX
```

### Utilisation console DMX
1. Ouvrir http://poulpylights.local/dmx-console
2. Mode EDIT : Ajouter fixtures, créer scènes, configurer links/VDs
3. Mode LIVE : Performances avec interface épurée
4. Voir **[DMX-CONSOLE.md](09-DMX-CONSOLE.md)** pour guide complet

### Affichage OLED
```
Mode 1: Web(WiFi)->DMX
WiFi: 192.168.0.110
Web: ACTIVE

CH1: 255 CH2: 128
CH3:   0 CH4:  64
```

### Limitations
- 📱 512 canaux DMX (univers complet)
- 🌐 Requiert réseau WiFi existant
- ⏱️ Latence ~10-20ms via WebSocket (temps réel)

### Test
1. ✅ **TESTÉ ET FONCTIONNEL**
2. Se connecter au WiFi local
3. Ouvrir http://poulpylights.local/console
4. Vérifier réaction projecteurs DMX

**État** : ✅ **FONCTIONNEL** - Mode 1 entièrement testé

---

## Mode 2 : Web (WiFi) → DMX + ESP-NOW
**Configuration switches** : OFF, OFF, ON, OFF (0010)

### Description
Combine mode 1 avec diffusion ESP-NOW simultanée. Permet de contrôler à la fois des projecteurs DMX filaires et des récepteurs ESP-NOW sans-fil via la console DMX avancée.

### Cas d'usage
- Setup hybride (câblé + sans-fil)
- Contrôle simultané de différents types d'équipement
- Maximum de flexibilité avec une seule interface professionnelle
- Installation multi-zones avec fixtures DMX et récepteurs ESP-NOW

### Configuration
- **WiFi** : Connexion au réseau local
- **mDNS** : http://poulpylights.local
- **DMX Output** : Pin 17
- **ESP-NOW** : Broadcast actif
- **Web Server** : Port 80
- **Console DMX** : `/dmx-console` avec toutes fonctionnalités avancées

### Flux de données
```
Navigateur → POST /api/dmx
  → handleDMXAPI()
  → myDMX[1-512]
  ├→ sendWebDataAsDMX() → Projecteurs DMX
  └→ sendDMXvalues() → Récepteurs ESP-NOW
```

### Affichage OLED
```
Mode 2: Web(WiFi)->DMX+ESPNOW
WiFi: 192.168.0.110
Web: ACTIVE ESP-NOW: ON
CH1: 255 CH2: 128
```

### Test
1. Configurer projecteurs DMX ET récepteurs ESP-NOW
2. Accéder console web
3. Vérifier réaction des deux types d'équipement

**État** : ✅ **IMPLÉMENTÉ** - Mode 2 prêt pour tests

---

## Mode 3 : Web (AP) → DMX
**Configuration switches** : OFF, OFF, ON, ON (0011)

### Description
Identique au mode 1 mais crée son propre Access Point WiFi. Utile quand pas de réseau WiFi disponible. Console DMX avancée complète accessible.

### Cas d'usage
- Installation isolée sans WiFi
- Événement outdoor
- Setup autonome
- Contrôle depuis tablette/smartphone sans infrastructure réseau

### Configuration
- **WiFi AP** : SSID "PoulpyLights-DMX", password "12345678"
- **IP** : 192.168.4.1 (fixe)
- **DMX Output** : Pin 17
- **Web Server** : Port 80
- **Console DMX** : `http://192.168.4.1/dmx-console`

### Accès
1. Se connecter au WiFi "PoulpyLights-DMX"
2. Mot de passe : 12345678
3. Naviguer vers http://192.168.4.1
4. Cliquer sur le logo ou accéder à `/dmx-console`

### Affichage OLED
```
Mode 3: Web(AP)->DMX
AP: 192.168.4.1
Web: STANDBY

DMX: Standby
```

### Test
1. Rechercher WiFi "PoulpyLights-DMX"
2. Se connecter (mdp: 12345678)
3. Ouvrir http://192.168.4.1/console

**État** : ✅ **IMPLÉMENTÉ** - Mode 3 prêt pour tests

---

## Mode 4 : Web (AP) → DMX + ESP-NOW
**Configuration switches** : OFF, ON, OFF, OFF (0100)

### Description
Combine mode 3 avec ESP-NOW. Access Point autonome contrôlant DMX et ESP-NOW via console DMX avancée. Solution tout-en-un pour installations isolées multi-zones.

### Cas d'usage
- Installation complètement autonome (pas de WiFi externe)
- Contrôle hybride DMX filaire + ESP-NOW sans-fil
- Événements outdoor avec tablette de contrôle
- Setup professionnel portable

### Configuration
- **WiFi AP** : SSID "PoulpyLights-ESPNOW", password "12345678"
- **IP** : 192.168.4.1
- **DMX Output** : Pin 17
- **ESP-NOW** : Broadcast actif
- **Console DMX** : `http://192.168.4.1/dmx-console` avec toutes fonctionnalités

### Accès
- SSID : PoulpyLights-ESPNOW
- Mot de passe : 12345678
- IP : http://192.168.4.1
- Console : http://192.168.4.1/dmx-console

### Affichage OLED
```
Mode 4: Web(AP)->DMX+ESPNOW
AP: 192.168.4.1
Web: ACTIVE ESP-NOW: ON
CH1: 255 CH2: 128
```

**État** : ✅ **IMPLÉMENTÉ** - Mode 4 prêt pour tests

---

## Mode 5 : ArtNet → DMX
**Configuration switches** : OFF, ON, OFF, ON (0101)

### Description
Pont entre protocole ArtNet (réseau Ethernet/WiFi) et DMX512 filaire. Permet d'utiliser des logiciels comme QLC+, LightJockey, MadMapper, etc.

### Cas d'usage
- Interface entre PC et projecteurs DMX
- Contrôle depuis logiciel pro
- Integration avec setup vidéo (MadMapper, Resolume)

### Configuration
- **WiFi** : Connexion au réseau local
- **ArtNet** : Universe 0 par défaut
- **DMX Output** : Pin 17
- **Pas de web** : Contrôle uniquement via ArtNet

### Logiciels compatibles
- QLC+ (gratuit, open-source)
- LightJockey
- MadMapper
- Resolume Arena
- TouchDesigner
- Processing (librairie ArtNet)

### Configuration logiciel (exemple QLC+)
1. Output → Add → ArtNet
2. IP : 192.168.0.110 (IP du PoulpyLights)
3. Universe : 0
4. Canaux : 1-512

### Flux de données
```
Logiciel (QLC+) → Réseau WiFi → ArtNet packet
  → artnet.read()
  → onDmxFrame()
  → artnetvalues[512]
  → sendDMXFrame()
  → Serial2 Pin 17
  → Projecteurs DMX
```

### Affichage OLED
```
Mode 5: ArtNet->DMX
WiFi: 192.168.0.110
ArtNet: Universe 0

CH1: 255 CH2: 128
```

### Performance
- Latence typique : 10-30ms
- Fréquence max : ~40 Hz (selon source)
- 512 canaux supportés

### Test
1. Installer QLC+ sur PC
2. Connecter PC et PoulpyLights au même réseau
3. Configurer output ArtNet vers IP du PoulpyLights
4. Créer scène simple, vérifier projecteurs

**État** : ✅ **IMPLÉMENTÉ** - Mode 5 prêt pour tests

---

## Mode 6 : ArtNet → DMX + ESP-NOW
**Configuration switches** : OFF, ON, ON, OFF (0110)

### Description
Mode hybride combinant les avantages du mode 5 (ArtNet) avec la diffusion ESP-NOW. Idéal pour les installations professionnelles nécessitant à la fois une sortie DMX câblée et une diffusion sans-fil vers plusieurs zones.

### Fonctionnement
- **Entrée** : ArtNet via WiFi local
- **Sortie** : DMX (câblé) + ESP-NOW (wireless)
- **Réseau** : Connexion WiFi STA (poulpylights.local)

### Cas d'usage
- Installation pro avec console ArtNet + diffusion multi-zones
- Contrôle centralisé avec récepteurs ESP-NOW distants
- Backup DMX + diffusion wireless simultanés
- Installation mixte : projecteurs DMX + rubans ESP-NOW

### Configuration
- **ArtNet Input** : Port 6454, Universe 0
- **DMX Output** : Pin 17 (TX UART2)
- **Direction RS485** : Pin 21 (HIGH = émission)
- **ESP-NOW** : Canal 1, broadcast FF:FF:FF:FF:FF:FF
- **WiFi** : Mode STA, connexion au réseau local

### Flux de données
```
Logiciel ArtNet → WiFi → ArtNet::read()
  → artnetvalues[]
    ├── sendDMXFrame() → DMX Output (50Hz)
    └── sendDMXvalues() → ESP-NOW (20Hz)
```

### Fréquences
- **DMX Output** : 50Hz (20ms) - Temps réel
- **ESP-NOW** : 20Hz (50ms) - Optimisé pour wireless

### Avantages
- ✅ **Temps réel** : DMX câblé pour projecteurs critiques
- ✅ **Flexibilité** : ESP-NOW pour zones distantes
- ✅ **Standard pro** : ArtNet reconnu par tous les logiciels
- ✅ **Réseau local** : Accès via poulpylights.local

### Limitations
- ⚠️ **Latence ESP-NOW** : ~50ms vs DMX ~20ms
- ⚠️ **Portée** : ESP-NOW limité à ~100m
- ⚠️ **WiFi requis** : Nécessite réseau local stable

### Test
1. Connecter PC avec logiciel ArtNet au réseau local
2. Configurer ArtNet output vers IP du PoulpyLights
3. Vérifier réception sur projecteurs DMX câblés
4. Vérifier diffusion sur récepteurs ESP-NOW

**État** : ✅ **NOUVEAU** - Mode 6 implémenté

---

## Changement de mode

### Procédure
1. Modifier position des switches
2. **Le système redémarre automatiquement**
3. Nouvelle configuration chargée
4. Affichage OLED montre nouveau mode

### Délai de détection
- Vérification toutes les ~10ms dans loop()
- Redémarrage en ~2 secondes

### Important
⚠️ **Tous les états en mémoire sont perdus** lors du changement (valeurs DMX, connexions, etc.)
✅ **Configuration EEPROM est préservée** (offsets, numéros de groupe, etc.)

---

## Comparaison des modes

### Par protocole d'entrée
- **DMX Input** : Mode 0 uniquement
- **Interface Web** : Modes 1, 2, 3, 4
- **ArtNet** : Modes 5, 6

### Par protocole de sortie
- **DMX Output** : Modes 1, 2, 3, 4, 5, 6
- **ESP-NOW** : Modes 0, 2, 4, 6

### Par type de réseau
- **WiFi Local (STA)** : Modes 1, 2, 5, 6
- **Access Point** : Modes 3, 4
- **Pas de WiFi** : Mode 0 (STA minimal)

---

## Recommandations d'utilisation

### Pour débutants
👉 **Mode 1** : Interface web simple, réseau familier

### Pour setup sans WiFi
👉 **Mode 3** : Créer son propre réseau

### Pour installation permanente
👉 **Mode 5** : Intégration avec logiciel pro

### Pour maximum de flexibilité
👉 **Mode 2, 4 ou 6** : DMX + ESP-NOW simultanés

### Pour wireless simple
👉 **Mode 0** : DMX to WiFi, sans configuration web

### Pour diffusion ArtNet multi-zones
👉 **Mode 6** : ArtNet → DMX + ESP-NOW (diffusion simultanée)

