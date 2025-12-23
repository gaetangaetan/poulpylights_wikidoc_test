# Contexte du projet PoulpyLights

## Historique

### Versions antérieures (v1.0 - v2.x)
Le projet PoulpyLights a débuté comme un système de contrôle simple pour rubans LED adressables. Au fil du temps, de nombreuses fonctionnalités ont été ajoutées de manière incrémentale :
- Contrôle DMX
- Communication ESP-NOW
- Interface web
- Support ArtNet
- OTA updates

### Problématique v2.x
L'ajout progressif de fonctionnalités a créé une base de code complexe et difficile à maintenir :
- **Fichier main.cpp monolithique** : Plus de 4800 lignes
- **Logique entrelacée** : Les modes de fonctionnement étaient mal séparés
- **Gestion des modes complexe** : Tentative de "tout faire en même temps"
- **Bugs fréquents** : Chaque modification créait des effets de bord
- **Code des LEDs locales** : Fonctionnalité abandonnée mais code toujours présent

### Décision de refonte (v3.0)
En octobre 2025, décision de refonte complète avec les objectifs suivants :
- **Architecture modulaire** : Séparation claire des responsabilités
- **Modes indépendants** : Chaque mode initialise uniquement ce dont il a besoin
- **Redémarrage à chaud** : Changement de switch = redémarrage automatique
- **Code maintenable** : Fichiers de ~100-200 lignes maximum
- **Suppression du superflu** : Élimination du code des LEDs locales et OTA émetteur

## Philosophie de conception v3.0

### Principes directeurs

1. **Simplicité avant tout**
   - Un mode = une fonction claire
   - Pas de tentative de compatibilité entre modes incompatibles
   - Redémarrage plutôt que reconfiguration à chaud

2. **Modularité**
   - Chaque module a une responsabilité unique
   - Interfaces claires entre modules
   - Réutilisation du code via fonctions communes

3. **Maintenabilité**
   - Code auto-documenté
   - Commentaires explicatifs là où nécessaire
   - Structure de fichiers logique

4. **Robustesse**
   - Gestion des erreurs systématique
   - Protections contre les accès mémoire invalides
   - Initialisation vérifiée avant utilisation

### Cas d'usage principaux

#### 1. Émetteur DMX → ESP-NOW (Mode 0)
**Scénario** : Conversion DMX vers sans-fil
- Réception d'un signal DMX filaire standard
- Diffusion via ESP-NOW vers multiples récepteurs
- Utilisation typique : Éviter de tirer des câbles DMX

#### 2. Console web → DMX (Modes 1, 2, 3, 4)
**Scénario** : Mini-console d'éclairage
- Contrôle de 16 canaux DMX via navigateur web
- Génération DMX filaire
- Optionnel : Diffusion ESP-NOW simultanée
- Utilisation typique : Petit setup avec quelques projecteurs

#### 3. ArtNet → DMX (Mode 5)
**Scénario** : Pont réseau vers DMX
- Réception ArtNet depuis logiciel (QLC+, LightJockey, etc.)
- Conversion vers DMX filaire
- Utilisation typique : Interface entre PC et projecteurs DMX

## Défis techniques rencontrés

### 1. Conflit UART DMX Input/Output
**Problème** : La bibliothèque ESP32-DMX-RX et Serial2 utilisent tous deux UART2
**Solution** : Modes mutuellement exclusifs (jamais DMX IN et OUT simultanément)

### 2. Crash FreeRTOS queue
**Problème** : Appel de `DMX::Read()` avant initialisation complète
**Solution** : 
- Variable `dmxInputInitialized` 
- Protection dans `myDMXRead()`
- Protection dans `updateDisplay()`

### 3. Configuration pins DMX
**Problème** : La bibliothèque utilise pin 16 par défaut, hardware nécessite pin 18
**Solution** : Modification manuelle de `.pio/libdeps/.../dmx.cpp` (à refaire après clean)

### 4. WiFiManager vs ESP-NOW
**Problème** : Compatibilité WiFi STA + ESP-NOW
**Solution** : Les deux peuvent coexister, configuration appropriée des canaux WiFi

### 5. Mode 0 - ESP-NOW sans WiFi local
**Problème** : ESP-NOW nécessite initialisation WiFi même en mode minimal
**Solution** : Ajout de WiFi STA minimal avec canal forcé pour ESP-NOW uniquement

### 6. Mode 6 - Détection incorrecte (CORRIGÉ)
**Problème** : Limite `mode > 5` forçait le mode 6 vers mode 0
**Solution** : Correction de la limite vers `mode > 6` dans modes.cpp

### 7. ESP-NOW réception impossible (RÉSOLU v43) 🎉
**Problème majeur** : 
- `OnDataSent` fonctionnait (émission OK)
- `OnDataRecv` n'était JAMAIS appelé (réception impossible)
- Les récepteurs envoyaient leurs réponses mais l'émetteur ne les recevait pas
- Scan des récepteurs toujours à 0 résultat

**Causes identifiées** :
1. Mode `WIFI_AP_STA` : ESP32 a deux interfaces WiFi (STA + AP)
2. Par défaut, ESP-NOW utilise l'interface STA
3. Paquets des récepteurs arrivent sur l'interface AP
4. Sans spécifier `ifidx`, `OnDataRecv` n'est jamais appelé

**Solution finale** :
```cpp
// Dans modes.cpp
peerInfo.ifidx = WIFI_IF_AP;  // CRITIQUE : Interface AP pour recevoir
```

**Conditions nécessaires** :
1. Créer un AP (mode `WIFI_AP_STA`) pour permettre la réception ESP-NOW
2. Configurer le peer avec `ifidx = WIFI_IF_AP`
3. Canal fixé à 1 pour tous les devices ESP-NOW
4. Initialiser ESP-NOW AVANT le changement de mode WiFi

**Différence ESP8266 vs ESP32** :
- ESP8266 : Une seule interface WiFi → pas de confusion
- ESP32 : Deux interfaces en mode AP_STA → doit spécifier laquelle utiliser

## Leçons apprises

### Ce qui fonctionne bien
✅ Séparation en modules indépendants
✅ Lecture binaire des switches pour sélection de mode  
✅ Redémarrage automatique lors changement de mode
✅ Architecture ModeConfig pour configuration centralisée
✅ Mode `WIFI_AP_STA` avec interface explicite pour ESP-NOW
✅ Canal ESP-NOW fixe (1) pour stabilité
✅ Ordre d'initialisation : ESP-NOW → WiFi mode change

### Ce qui reste à améliorer
🔄 Interface web pour gestion groupes ESP-NOW (en cours)
🔄 Tests automatisés (actuellement tests manuels uniquement)
🔄 Documentation utilisateur finale
🔄 Optimisations de performance

## Contexte utilisateur

### Environnement typique d'utilisation
- **Événements artistiques** : Performances audiovisuelles
- **Installations** : Éclairage architectural
- **Prototypage** : Tests de setups d'éclairage
- **Formation** : Apprentissage DMX/protocoles d'éclairage

### Contraintes opérationnelles
- **Fiabilité requise** : Environnement live, pas de place pour les crashes
- **Facilité d'utilisation** : Changement rapide de mode via switches
- **Flexibilité** : S'adapter à différents scénarios sans recompilation

