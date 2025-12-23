# Guide de dépannage - PoulpyLights v3.0

## Problèmes courants et solutions

### 🔄 Redémarrage en boucle

#### Symptôme
L'ESP32 redémarre continuellement, affiche "PoulpyLights v43 - Démarrage" puis reboot.

#### Causes possibles

**1. Mode 6 non reconnu (CORRIGÉ)**
```
Erreur typique:
Mode 6 non implémenté, utilisation du mode 0
Changement de mode détecté: 0 -> 6
Redémarrage dans 2 secondes...
```

**Solution** : ✅ **CORRIGÉ**
- La limite `mode > 5` a été corrigée vers `mode > 6`
- Le mode 6 (ArtNet → DMX + ESP-NOW) est maintenant reconnu
- Fichier : `src/modes.cpp` ligne 58

**2. Crash lors initialisation DMX**
```
Erreur typique:
Guru Meditation Error: Core 1 panic'ed (LoadProhibited)
```

**Solution** :
- Vérifier que la bibliothèque ESP32-DMX-RX utilise le bon pin (18, pas 16)
- Fichier : `.pio/libdeps/esp32-s3-devkitc-1/ESP32-DMX-RX/src/dmx.cpp`
- Ligne 7 doit contenir : `#define DMX_SERIAL_INPUT_PIN 18`
- Après modification : recompiler avec `pio run`

**2. Conflit UART DMX Input/Output**
```
Erreur:
assert failed: xQueueSemaphoreTake queue.c:1545
```

**Solution** :
- Ne jamais activer DMX Input ET Output simultanément
- Modes 1-5 utilisent uniquement DMX Output
- Mode 0 utilise uniquement DMX Input
- Vérifier configuration ModeConfig dans modes.cpp

**3. Mode 0 - ESP-NOW ne fonctionne pas (CORRIGÉ)**
```
Erreur typique:
Mode 0 initialisé mais ESP-NOW ne transmet pas
```

**Solution** : ✅ **CORRIGÉ**
- ESP-NOW nécessite une initialisation WiFi même en mode minimal
- Ajout de WiFi STA minimal avec canal forcé dans modes.cpp
- Ligne 110-123 : Configuration WiFi STA pour ESP-NOW uniquement

**4. updateDisplay() appelle myDMXRead() trop tôt**

**Solution** : Déjà corrigé dans v43
- Protection `dmxInputInitialized` dans dmx_manager.cpp
- Protection dans display_manager.cpp ligne 85

---

### 📡 Pas de connexion WiFi (modes 1, 2, 5)

#### Symptôme
"Échec connexion WiFi - passage en mode AP" dans les logs.

#### Diagnostic
```
Logs typiques:
*wm:AutoConnect
*wm:Connecting to SAVED AP: [SSID]
*wm:AutoConnect: TIMEOUT
```

#### Solutions

**1. Effacer configuration WiFi précédente**
```cpp
// Temporairement dans setup() :
wifiManager.resetSettings();
```
Puis recompiler, uploader, rebooter.

**2. Vérifier signal WiFi**
- ESP32 doit être à portée du routeur
- WiFi 2.4GHz uniquement (pas 5GHz)
- SSID visible et sans caractères spéciaux

**3. Timeout trop court**
Dans modes.cpp, augmenter timeout :
```cpp
wifiManager.setConfigPortalTimeout(120); // 2 minutes
wifiManager.setConnectTimeout(30);
```

**4. Configuration manuelle**
- Se connecter au réseau "PoulpyLights-Setup"
- Naviguer vers 192.168.4.1
- Sélectionner réseau et entrer mot de passe
- Sauvegarder

---

### 🌐 poulpylights.local ne fonctionne pas

#### Symptôme
L'URL http://poulpylights.local ne se résout pas dans le navigateur.

#### Causes et solutions

**1. mDNS pas supporté par l'OS/navigateur**

| OS | Support mDNS | Solution |
|----|--------------|----------|
| Windows 10+ | Natif | Aucune action |
| Windows 7/8 | Non | Installer Bonjour Print Services |
| macOS | Natif | Aucune action |
| Linux | Via Avahi | `sudo apt install avahi-daemon` |
| iOS/Android | Natif | Aucune action |

**2. Conflit nom mDNS**
- Plusieurs appareils avec même nom sur réseau
- Solution : Changer nom dans modes.cpp :
```cpp
MDNS.begin("poulpylights2"); // au lieu de "poulpylights"
```

**3. Utiliser l'IP directement**
- Vérifier IP dans logs Serial : `IP: 192.168.0.110`
- Utiliser http://192.168.0.110 directement

**4. Firewall bloque mDNS**
- Port UDP 5353 doit être ouvert
- Désactiver temporairement firewall pour test

---

### 💡 DMX ne fonctionne pas

#### Mode 0 : Réception DMX

**Symptôme** : Aucune valeur DMX reçue, canaux restent à 0.

**Checklist** :
- [ ] Source DMX connectée et allumée
- [ ] Câble DMX correct (pin 2 = Data-, pin 3 = Data+)
- [ ] Polarité A/B correcte sur MAX485
- [ ] GPIO21 en mode LOW (réception)
- [ ] Bibliothèque modifiée (pin 18)
- [ ] Terminaison 120Ω sur dernier appareil

**Test avec multimètre** :
- Mesurer entre A et B : devrait osciller entre -2V et +2V
- Si tension constante : pas de signal DMX

**Test logiciel** :
```cpp
// Ajouter dans handleMode0_DMXtoESPNOW() :
Serial.printf("DMX CH1: %d\n", DMX::Read(1));
```

#### Modes 1-5 : Émission DMX

**Symptôme** : Projecteurs DMX ne réagissent pas.

**Checklist** :
- [ ] GPIO21 en mode HIGH (émission)
- [ ] Serial2 initialisé (250000 baud, 8N2)
- [ ] Projecteurs DMX adressés correctement
- [ ] Câble DMX correct et non inversé
- [ ] Contrôle web activé (modes 1-4)

**Test émission** :
```cpp
// Forcer une valeur :
myDMX[1] = 255;
sendWebDataAsDMX();
```

**Vérifier avec oscilloscope** :
- Signal doit montrer BREAK + MAB + données
- BREAK : ~100µs à LOW
- Données : 250kbaud

---

### 📶 ESP-NOW ne fonctionne pas (modes 0, 2, 4, 6)

#### Symptôme 1 : Émission fonctionne, réception ne fonctionne pas
**OnDataSent** est appelé, mais **OnDataRecv** ne l'est jamais.

**Cause** : ✅ **RÉSOLU dans v43**
- En mode `WIFI_AP_STA`, ESP32 a deux interfaces WiFi (STA + AP)
- Par défaut, ESP-NOW utilise l'interface STA
- Si les paquets arrivent sur l'interface AP, `OnDataRecv` n'est pas appelé

**Solution appliquée** :
```cpp
// Dans modes.cpp, ligne 149
peerInfo.ifidx = WIFI_IF_AP;  // Interface AP pour recevoir
```

**Diagnostic** :
```
Logs typiques du problème:
Mode WiFi: 3, Canal: 1  // Mode 3 = WIFI_AP_STA
Requête MAC envoyée avec succès
[...aucune réponse reçue...]

Logs après correction:
Mode WiFi: 3, Canal: 1
ESP-NOW RX: len=229 bytes de 48:3F:DA:07:5A:F2
  -> RESPONSE_MAC_CMD détecté!
Récepteur découvert: 48:3F:DA:07:5A:F2 (Groupe 3)
```

#### Symptôme 2 : Récepteurs ESP-NOW ne reçoivent pas de données

#### Diagnostic

**1. Vérifier initialisation**
```
Logs attendus:
  - Init ESP-NOW
  - Passage en WIFI_AP_STA pour ESP-NOW RX  ← CRITIQUE
  - AP créé pour ESP-NOW, canal: 1
  - ESP-NOW initialisé
  - Configuration peer sur canal: 1
  - Peer broadcast ajouté sur canal 1
```

**2. Vérifier canal WiFi**
- ESP-NOW et WiFi doivent être sur même canal
- Mode 0 : Canal 1 forcé
- Modes 2, 4, 6 : AP créé sur canal 1 pour ESP-NOW
- **Important** : Le peer doit spécifier `ifidx = WIFI_IF_AP`

**3. Tester envoi**
Ajouter dans sendDMXvalues() :
```cpp
Serial.printf("Envoi ESP-NOW, result: 0x%X\n", result);
// ESP_OK = 0x00 = succès
```

**4. Problèmes côté récepteur**
- Vérifier MAC address récepteur
- Vérifier même canal WiFi (canal 1)
- Vérifier callback OnDataRecv()
- Récepteur doit être en mode STA sur canal 1

**5. Configuration critique pour ESP32 (vs ESP8266)**
ESP32 en mode `WIFI_AP_STA` nécessite :
- Un AP actif pour recevoir des paquets ESP-NOW
- `peerInfo.ifidx = WIFI_IF_AP` pour écouter sur la bonne interface
- Canal fixé à 1 pour tous les devices ESP-NOW

---

### 🖥️ Interface web ne charge pas

#### Symptôme
Page blanche ou erreur 404.

#### Cause 1 : LittleFS non uploadé

**Solution** :
```bash
pio run --target uploadfs
```

**Vérifier** :
```
Logs setup() :
LittleFS initialisé  // Doit être présent
```

#### Cause 2 : Fichiers manquants

**Vérifier présence dans data/** :
- index.html
- console.html
- script.js
- console.js
- style.css

#### Cause 3 : Erreur JavaScript

**Debug navigateur** :
- F12 → Console
- Vérifier erreurs JavaScript
- Network tab : vérifier chargement fichiers

---

### 🔋 Problèmes d'alimentation

#### Symptôme
Redémarrages aléatoires, comportement erratique.

#### Diagnostic

**1. Mesurer tension**
- 5V USB doit rester entre 4.75V et 5.25V
- Oscilloscope : vérifier pas de chutes lors transmissions

**2. Courant insuffisant**
- Minimum 500mA requis
- Recommandé 1A pour marge
- Éviter ports USB PC (limités à 500mA)

**3. Solution**
- Alimentation 5V 2A dédiée
- Condensateur 100-470µF sur Vin
- Câble USB court et de qualité

---

### 🎛️ Switches ne fonctionnent pas

#### Symptôme
Changement de switch ne change pas le mode.

#### Diagnostic

**Test lecture** :
```cpp
// Ajouter dans setup() :
Serial.printf("SW1:%d SW2:%d SW3:%d SW4:%d\n",
  digitalRead(SWITCH_1_PIN),
  digitalRead(SWITCH_2_PIN),
  digitalRead(SWITCH_3_PIN),
  digitalRead(SWITCH_4_PIN)
);
```

**Valeurs attendues** :
- Switch OFF : 1 (HIGH, pull-up)
- Switch ON : 0 (LOW, masse)

**Solutions** :
- Vérifier soudures switches
- Tester continuité avec multimètre
- Vérifier pas de court-circuit entre pins

---

### 📱 Affichage OLED problématique

#### Symptôme
Écran blanc, noir, ou texte corrompu.

#### Diagnostic I2C

**Scanner I2C** :
```cpp
// Code test à ajouter temporairement :
Wire.begin(OLED_SDA_PIN, OLED_SCL_PIN);
for (byte i = 0; i < 127; i++) {
  Wire.beginTransmission(i);
  if (Wire.endTransmission() == 0) {
    Serial.printf("I2C device found at 0x%02X\n", i);
  }
}
```

**Doit afficher** : `I2C device found at 0x3C`

#### Solutions

**1. Mauvaise adresse**
- Certains OLED sont à 0x3D
- Modifier dans display_manager.cpp :
```cpp
display.begin(SSD1306_SWITCHCAPVCC, 0x3D);
```

**2. Connexions I2C**
- Vérifier SDA/SCL non inversés
- Vérifier pull-ups 4.7kΩ
- Tester avec câbles courts (<30cm)

**3. Alimentation OLED**
- Vérifier 3.3V stable sur VCC
- Tester autre OLED si disponible

---

### 📊 Performances dégradées

#### Symptôme
Latence élevée, freezes, réponse lente.

#### Diagnostic

**1. Mémoire saturée**
```cpp
Serial.printf("Free heap: %d bytes\n", ESP.getFreeHeap());
```
- Si < 50KB : problème mémoire
- Reboot périodique si fuite mémoire

**2. CPU surchargé**
- Trop d'appels updateDisplay() ?
- Trop de logs Serial ?

**Solutions** :
- Réduire fréquence updateDisplay()
- Désactiver Serial en production
- Optimiser boucles critiques

---

## Procédure de dépannage systématique

### 1. Vérifier les bases
```
[ ] Alimentation 5V stable
[ ] Firmware récent uploadé
[ ] Switches en position connue
[ ] OLED affiche au boot
[ ] Logs Serial accessibles
```

### 2. Isoler le problème
```
[ ] Tester mode le plus simple (mode 1)
[ ] Désactiver périphériques un par un
[ ] Tester firmware minimal
[ ] Vérifier hardware avec multimètre
```

### 3. Collecter informations
```
[ ] Capturer logs Serial complets
[ ] Noter mode et configuration switches
[ ] Photographier câblage
[ ] Lister modifications code récentes
```

### 4. Tests ciblés
```
[ ] Mode 1 fonctionnel ? → Hardware OK
[ ] WiFi se connecte ? → Réseau OK
[ ] OLED affiche ? → I2C OK
[ ] DMX mesurable ? → RS485 OK
```

---

### 🎚️ Console DMX Avancée - Problèmes spécifiques

#### Symptôme : WebSocket ne se connecte pas

**Diagnostic** :
- Indicateur rouge dans le coin supérieur droit
- Logs console navigateur : `WebSocket connection failed`

**Solutions** :
1. **Vérifier URL** : `ws://poulpylights.local/ws` ou `ws://192.168.4.1/ws`
2. **Firewall** : Autoriser WebSocket (port 80)
3. **Recharger page** : Ctrl+F5 (cache)
4. **Vérifier ESP32** : Serial monitor pour logs WebSocket serveur

#### Symptôme : Fixtures ne répondent pas

**Causes possibles** :
1. **Mode édition actif** : Sortir du mode Links/Virtual Dimmers
2. **WebSocket déconnecté** : Vérifier indicateur vert
3. **Adresses DMX en collision** : Vérifier onglet Patch
4. **Fixtures pas sauvegardées** : Recharger page et vérifier persistance

**Test rapide** :
- Mode Full Universe (onglet Full)
- Tester canaux DMX bruts (1-512)
- Si fonctionne → Problème dans setup fixtures

#### Symptôme : Scènes ne rappellent pas correctement

**Diagnostic** :
```
Console navigateur (F12):
- "Scene recalled (fixture-based)" = OK
- "Scene has neither fixtureStates nor values" = Problème
```

**Solutions** :
1. **Re-capturer scène** : Update depuis état actuel
2. **Vérifier structure** : Scène doit avoir `fixtureStates` (pas `values`)
3. **Fixtures supprimées** : Re-créer fixtures avant rappel
4. **Transposition impossible** : Vérifier que fixtures existent toujours

#### Symptôme : Virtual Dimmers sans effet

**Checklist** :
- [ ] VD a des cibles assignées (nombre > 0)
- [ ] Valeur VD > 0 (255 = 100%)
- [ ] Fixtures cibles ont valeurs > 0
- [ ] Pas en mode édition VD (fond bleu ciel)
- [ ] WebSocket connecté

**Test cascade** :
```javascript
// Console navigateur
window.dmxApp.virtualDimmersManager.calculateFinalValue(255, 'fixture_1', 'red')
// Doit retourner la valeur finale (< 255 si VD < 100%)
```

#### Symptôme : Links ne synchronisent pas

**Diagnostic** :
```javascript
// Console navigateur
console.log(window.dmxApp.store.links)
// Doit afficher les links avec paramMapping
```

**Solutions** :
1. **Vérifier link existe** : Mode LINKS, cliquer SEL sur fixture
2. **Paramètres mappés** : Vérifier `paramMapping` dans link
3. **Récursion infinie** : Recharger page (bug rare)
4. **Re-créer link** : Supprimer et recréer

#### Symptôme : Patch refuse de valider

**Erreur typique** :
```
Collision détectée: Impossible d'appliquer le patch
```

**Solutions** :
1. **Chercher segments rouges** : Adresses en conflit
2. **Déplacer fixtures** : Drag & drop vers adresses libres
3. **Réduire taille fixtures** : Ou utiliser types plus petits
4. **Univers plein** : Supprimer fixtures inutiles

#### Symptôme : Page charge lentement (iPad/tablette)

**Optimisations** :
1. **Animation de chargement** : Présente depuis index.html
2. **Prefetching** : Ressources préchargées automatiquement
3. **Cache navigateur** : Recharger avec Ctrl+Shift+R
4. **Connexion WiFi** : Vérifier force du signal

**Si toujours lent** :
- Réduire nombre de fixtures (< 20 recommandé)
- Désactiver animations CSS (modifs custom)
- Utiliser navigateur récent (Chrome, Safari)

#### Symptôme : Faders visuels décalés des valeurs DMX

**Cause** : Virtual Dimmers actifs modifient sortie DMX sans changer visuels

**C'est normal** : Les VDs sont des **master dimmers**
- Faders affichent valeurs **logiques** (programmées)
- DMX reçoit valeurs **finales** (avec VDs appliqués)

**Exemple** :
```
RGB Red programmé à 200 (fader affiche 200)
VD Master à 50% (128/255)
DMX reçoit : 200 × 0.5 = 100

→ Le fader reste à 200 (valeur programmée préservée)
→ Le projecteur reçoit 100 (intensité réduite)
```

#### Symptôme : Snapshots embarqués ne chargent pas

**Solutions** :
1. **Vérifier espace LittleFS** : Serial monitor → `Free space`
2. **Fichier corrompu** : Re-sauvegarder dans slot
3. **Format invalide** : Utiliser Save File (JSON valide)
4. **Upload filesystem** : `pio run -t uploadfs` si fichiers manquants

#### Symptôme : Séquences trop rapides causent des problèmes sur iPad

**Symptômes** :
- Les séquences tournent très rapidement (hold time nul ou très court)
- L'iPad "décroche" : les actions fonctionnent mais les faders ne se mettent plus à jour
- Les couleurs RGB sont mises à jour mais pas les valeurs des faders d'intensité

**Cause** :
- Les séquences importées depuis QLC+ peuvent avoir des temps de hold nuls (0ms)
- Les séquences avec hold < 100ms sont trop rapides pour l'iPad et causent des problèmes de performance

**Solution** : ✅ **CORRIGÉ v3.0.18**
- Un **minimum de 100ms** est maintenant imposé pour tous les temps de hold
- Correction automatique lors de :
  - Création/modification de steps
  - Importation QLC+ (chasers et séquences)
  - Chargement de sauvegardes JSON
- Validation côté interface : l'input refuse les valeurs < 100ms
- Les séquences existantes avec hold < 100ms sont automatiquement corrigées au chargement

**Vérification** :
- Ouvrir une séquence dans l'éditeur (page SCENES → onglet SEQUENCES)
- Vérifier que tous les steps ont un hold ≥ 100ms
- Si un step a hold < 100ms, il sera automatiquement corrigé à 100ms

---

### 🔑 Mots de passe WiFi

#### Access Points créés par PoulpyLights
- **Mode 3** : `PoulpyLights-DMX` → mot de passe : `12345678`
- **Mode 4** : `PoulpyLights-ESPNOW` → mot de passe : `12345678`

#### Configuration WiFiManager
- **AP de configuration** : `PoulpyLights-Setup` → mot de passe : `12345678`
- Utilisé lors de la première connexion ou réinitialisation WiFi

---

## Logs de débogage

### Activer logs détaillés

Dans platformio.ini :
```ini
build_flags =
  -DCORE_DEBUG_LEVEL=5  ; Tous les logs
```

### Logs importants à surveiller

```
✓ PoulpyLights v43 - Démarrage
✓ LittleFS initialisé
✓ Display OLED initialisé
✓ Mode sélectionné: X (NOM)
✓ Initialisation mode X: NOM
✓ Initialisation terminée
✓ === Système prêt ===
```

### Logs d'erreur typiques

```
✗ Erreur init OLED               → Problème I2C
✗ Erreur initialisation ESP-NOW  → Conflit WiFi
✗ Erreur lors du démarrage mDNS  → Nom en conflit
✗ Guru Meditation Error          → Crash système
```

---

## Problèmes OTA (Over-The-Air Updates)

### "Aucune version disponible" dans le menu OLED

**Symptômes** :
- Message "aucune version disponible" dans le menu OTA
- Liste vide après avoir appuyé sur ENTER

**Causes possibles** :
1. **WiFi non connecté** : Le système ne peut pas contacter le serveur OTA
2. **Serveur OTA inaccessible** : Problème réseau ou serveur down
3. **Erreur parsing JSON** : Buffer trop petit ou réponse serveur invalide

**Solutions** :
1. Vérifier que WiFi est connecté (menu WiFi Config)
2. Vérifier les logs série pour erreurs HTTP
3. Tester l'accès manuel : `curl http://poulpylights.gaetanstreel.com/ota/ota_api.php?action=list&token=...`

**Logs à vérifier** :
- "WiFi non connecté" : Vérifier connexion WiFi
- "Erreur HTTP: XXX" : Problème communication serveur
- "Erreur parsing JSON: NoMemory" : Buffer trop petit (corrigé avec buffer dynamique)

---

### Erreur "NoMemory" lors du chargement de la liste OTA

**Symptômes** :
- Message d'erreur "NoMemory" dans console web (bouton ABOUT)
- Liste des versions ne se charge pas

**Cause** :
- Buffer JSON trop petit (`StaticJsonDocument<2048>`) pour parser les listes importantes

**Solution** :
- ✅ **Corrigé** : Utilisation de `DynamicJsonDocument` avec taille adaptative (4KB-16KB)
- Buffer calculé dynamiquement : `payload.length() * 1.2`
- Minimum 4KB, maximum 16KB

**Vérification** :
- Regarder les logs série : "Taille buffer JSON: XXXX bytes"
- Si toujours erreur, augmenter limite max dans `handleOTAListAPI()`

---

### Versions firmware et LittleFS différentes

**Symptômes** :
- Version firmware : `2025-11-03_020204`
- Version LittleFS : `2025-11-02_123456` (différente)

**Causes possibles** :
1. **LittleFS non recompilé** : `data/version.txt` mis à jour mais LittleFS pas recompilé
2. **LittleFS non uploadé** : LittleFS recompilé mais pas uploadé sur ESP32
3. **Timestamp non synchronisé** : `build_version.h` et `version.txt` générés à des moments différents

**Solutions** :
1. Utiliser `build_and_upload.py` qui synchronise automatiquement
2. Si compilation manuelle :
   - Mettre à jour `data/version.txt` AVANT `pio run -t buildfs`
   - Vérifier que `src/build_version.h` a le même timestamp
3. Upload LittleFS sur ESP32 : `pio run -t uploadfs`

**Vérification** :
- Menu OLED ou bouton ABOUT dans console web
- Les deux versions doivent être identiques après upload

---

### OTA update échoue

**Symptômes** :
- Message d'erreur lors de la mise à jour OTA
- ESP32 redémarre sans mise à jour

**Causes possibles** :
1. **WiFi déconnecté pendant téléchargement** : Perte de connexion
2. **Serveur OTA inaccessible** : Fichiers introuvables
3. **Espace flash insuffisant** : Firmware ou LittleFS trop gros
4. **Hash MD5 invalide** : Fichier corrompu

**Solutions** :
1. Vérifier connexion WiFi stable avant mise à jour
2. Vérifier que les fichiers existent sur le serveur
3. Vérifier logs série pour erreurs spécifiques :
   - "Erreur HTTP: XXX" : Problème téléchargement
   - "Erreur Update.begin" : Problème espace flash
   - "Erreur Update.end" : Problème application mise à jour

**Précautions** :
- Ne pas interrompre la connexion WiFi pendant mise à jour
- S'assurer d'avoir assez d'espace flash libre
- Tester sur une version de test avant version critique

---

### Le bouton ABOUT ne charge pas les versions

**Symptômes** :
- Bouton ABOUT affiche "Erreur" ou "Chargement..."
- Menu déroulant reste vide

**Causes possibles** :
1. **API `/api/version` inaccessible** : Problème serveur web ESP32
2. **API `/api/ota/list` échoue** : Problème communication serveur OTA
3. **JavaScript erreur** : Erreur dans `app.js` lors du chargement

**Solutions** :
1. Vérifier console JavaScript navigateur (F12) pour erreurs
2. Tester API manuellement : `curl http://poulpylights.local/api/version`
3. Vérifier logs série ESP32 pour erreurs HTTP

**Debug** :
- Console JavaScript : Regarder messages "Erreur chargement versions"
- Logs série : Vérifier "API VERSION" et "API OTA LIST"
- Network tab navigateur : Vérifier codes HTTP (200, 500, etc.)

---

## Ressources et support

### Documentation
- [Architecture](03-ARCHITECTURE.md)
- [Modes détaillés](05-MODES.md)
- [Configuration hardware](06-HARDWARE.md)

### Outils utiles
- **PlatformIO** : Compilateur et uploadeur
- **Serial Monitor** : `pio device monitor`
- **I2C Scanner** : Détecter adresses I2C
- **Multimètre** : Vérifier alimentations et signaux
- **Oscilloscope** : Analyser DMX et I2C (optionnel)

### En cas de problème non résolu
1. Vérifier GitHub Issues
2. Consulter logs complets
3. Tester avec firmware v42 (dernière version stable)
4. Factory reset EEPROM
5. Test avec hardware minimal (sans périphériques)

