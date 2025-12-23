# PoulpyLights v3.0 - Documentation

## Vue d'ensemble

PoulpyLights v3.0 est un système de contrôle d'éclairage DMX/ESP-NOW modulaire pour ESP32-S3. Le système permet de contrôler des dispositifs d'éclairage via plusieurs protocoles (DMX, ArtNet, ESP-NOW) et peut être configuré via une interface web.

## Caractéristiques principales

- **6 modes de fonctionnement** configurables via switches hardware
- **Architecture modulaire** avec séparation claire des responsabilités
- **Double interface web** :
  - Interface classique pour rubans LED (compatibility avec ancien système)
  - **Console DMX avancée professionnelle** :
    - Gestion fixtures avec types prédéfinis (Dimmer, RGB, RGBW, RGBAW, Custom)
    - Color picker HSV pour fixtures RGB
    - Système de scènes avec capture/rappel et transitions
    - **Dossiers de scènes** (v3.0.13) : Organisation hiérarchique avec accordion
    - **Links** : Synchronisation automatique entre fixtures
    - **Virtual Dimmers** : Master dimmers multiplicateurs avec cascade
    - Patch visuel avec drag & drop
    - Snapshots (save/load configurations complètes)
    - **PUSH/SYNC** (v3.0.13) : Synchronisation multi-device (laptop/iPad/iPhone)
    - **Support tactile complet** (v3.0.13) : iPad/iPhone optimisé avec interactions adaptées
    - **Progressive Web App** (v3.0.13) : Mode plein écran sur iOS
    - **Sauvegardes manuelles uniquement** : modifications conservées en mémoire navigateur, sauvegarde via snapshots embarqués (slots 1-3) ou export JSON
    - Mode LIVE optimisé pour performances
    - Communication WebSocket temps réel
- **Protocoles supportés** : DMX512, ArtNet, ESP-NOW
- **Connectivité flexible** : WiFi local (STA) ou Access Point
- **Affichage OLED** temps réel des statuts et valeurs DMX
- **Redémarrage automatique** lors du changement de mode
- **Mise à jour OTA (Over-The-Air)** :
  - Mise à jour firmware et LittleFS via WiFi
  - Interface de mise à jour dans le menu OLED
  - Bouton ABOUT dans la console web avec liste des versions disponibles
  - Synchronisation automatique des versions firmware et LittleFS
- **Sauvegarde manuelle** :
  - Les scènes, séquences et sets restent en mémoire navigateur
  - Sauvegarde explicite via snapshots embarqués (slots 1, 2, 3) ou export JSON
  - Upload chunké automatique pour les snapshots volumineux

## Version actuelle

- **Version** : Système de timestamp automatique (YYYY-MM-DD_HHMMSS)
- **Format** : Timestamp synchronisé entre firmware et LittleFS
- **Plateforme** : ESP32-S3-DevKitC-1
- **Framework** : Arduino

## État du projet

### 🆕 Nouveautés v3.0.13 (Novembre 2025)
- ✅ **Dossiers de scènes** : Organisation hiérarchique avec interface accordion
- ✅ **Synchronisation multi-device** : Boutons PUSH/SYNC pour travailler sur plusieurs appareils (laptop, iPad, iPhone)
- ✅ **Support tactile complet** : Interactions optimisées pour iPad/iPhone (tap, drag adapté)
- ✅ **Progressive Web App** : Mode plein écran sur iOS (ajout à l'écran d'accueil)
- ✅ **Modal personnalisé export JSON** : Compatible navigateur intégré Cursor et tous browsers
- ✅ **Sauvegarde différée scènes** : Évite blocages watchdog ESP32
- ✅ **Architecture sceneFolders** : Structure synchronisée ESP32 ↔ navigateurs

### ✅ Implémenté et testé (v43)
- **Tous les 7 modes** (0-6) : **Implémentés et fonctionnels**
- Mode 0 (DMX → ESP-NOW) - ✅ **CORRIGÉ** (WiFi STA minimal ajouté)
- Mode 1 (Web WiFi → DMX) - ✅ **Fonctionnel**
- Mode 2 (Web WiFi → DMX + ESP-NOW) - ✅ **Fonctionnel** (réception ESP-NOW corrigée)
- Mode 3 (Web AP → DMX) - ✅ **Implémenté**
- Mode 4 (Web AP → DMX + ESP-NOW) - ✅ **Implémenté**
- Mode 5 (ArtNet → DMX) - ✅ **Implémenté**
- Mode 6 (ArtNet → DMX + ESP-NOW) - ✅ **Fonctionnel** (implémenté et corrigé)
- **Scan des récepteurs ESP-NOW** - ✅ **RÉSOLU** (ifidx = WIFI_IF_AP)
- Architecture modulaire complète
- Système de modes avec lecture binaire des switches
- Interface web de base
- Console DMX (frontend et backend fonctionnels)
- Système de presets LittleFS (JSON, 10 presets, 512 canaux)

### 🔧 Corrections majeures v43
1. **ESP-NOW réception** : Ajout de `peerInfo.ifidx = WIFI_IF_AP` pour recevoir sur la bonne interface
2. **Mode WIFI_AP_STA** : AP créé automatiquement pour permettre la réception ESP-NOW
3. **Canal fixe** : ESP-NOW configuré sur canal 1 pour tous les modes
4. **Ordre d'initialisation** : ESP-NOW initialisé avant changement de mode WiFi

### 📝 À implémenter
- Drag & drop scènes vers dossiers sur tactile (amélioration UX mobile)
- Timeline pour séquences automatiques
- Effets dynamiques (chase, fade avancé)
- Groupes de fixtures (folders/tags)
- Multi-univers (> 512 canaux DMX)

## Structure de la documentation

1. **[README.md](01-README.md)** - Ce fichier (vue d'ensemble)
2. **[CONTEXT.md](02-CONTEXT.md)** - Contexte et historique du projet
3. **[ARCHITECTURE.md](03-ARCHITECTURE.md)** - Architecture technique détaillée
4. **[API.md](04-API.md)** - Documentation des API web
5. **[MODES.md](05-MODES.md)** - Description détaillée de chaque mode
6. **[HARDWARE.md](06-HARDWARE.md)** - Configuration hardware et pinout
7. **[TROUBLESHOOTING.md](07-TROUBLESHOOTING.md)** - Guide de dépannage
8. **[MENU-AIDE.md](08-MENU-AIDE.md)** - Système de menu OLED et aide
9. **[DMX-CONSOLE.md](09-DMX-CONSOLE.md)** - **Console DMX avancée (guide complet)**

## Démarrage rapide

### Compilation
```bash
pio run
```

### Upload du firmware
```bash
pio run --target upload
```

### Upload du système de fichiers (LittleFS)
```bash
pio run --target uploadfs
```

### Build et upload automatique OTA
```bash
python scripts/build_and_upload.py
```
Ce script :
1. Génère un timestamp unique synchronisé
2. Met à jour `data/version.txt` (LittleFS) et `src/build_version.h` (firmware)
3. Compile LittleFS et firmware
4. Upload automatiquement vers le serveur OTA

### Configuration des modes
Configurer les 4 switches selon le mode désiré (voir [MODES.md](05-MODES.md))

### Sauvegarde de la console DMX
- La console ne lance **plus aucune sauvegarde automatique** des scènes, sets ou séquences
- Utiliser les **snapshots embarqués** (boutons SAVE 1/2/3 dans l’interface) pour écrire sur LittleFS
- Ou exporter/importer un **snapshot JSON** pour archiver la configuration complète

### Sauvegarde des données DMX
- Les scènes, séquences et sets **ne sont plus sauvegardés automatiquement**
- Utiliser les boutons **SNAPSHOT SAVE (1, 2, 3)** dans la console DMX pour persister l’état
- Les snapshots incluent fixtures, scenes, sequences, sets, links, monitor2d, midiMappings…
- Les snapshots volumineux sont envoyés en plusieurs morceaux (chunk de 12 KB) de manière transparente

## Équipe et contributions

- **Auteur principal** : mrpoulpy
- **Assistant IA** : Claude (Anthropic)
- **Date de création** : 2025
- **Licence** : À définir

## Liens utiles

- Repository principal : (À ajouter)
- Issues : (À ajouter)
- Wiki : (À ajouter)

