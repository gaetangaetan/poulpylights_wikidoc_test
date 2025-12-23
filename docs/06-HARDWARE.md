# Configuration Hardware - PoulpyLights v3.0

## Plateforme

### Microcontrôleur
- **Modèle** : ESP32-S3-DevKitC-1
- **Processeur** : ESP32-S3 (Dual Core Xtensa LX7)
- **Fréquence** : 240 MHz
- **RAM** : 320 KB SRAM
- **Flash** : 8 MB
- **WiFi** : 802.11 b/g/n 2.4 GHz
- **Bluetooth** : BLE 5.0 (non utilisé)

### Spécifications
- **Tension** : 3.3V logique
- **Alimentation** : 5V via USB-C ou Vin
- **Consommation typique** : 150-300mA selon mode
- **Température** : -40°C à +85°C

---

## Pinout complet

### Switches de sélection de mode
| Pin | Fonction | Type | Pull | Description |
|-----|----------|------|------|-------------|
| GPIO 1 | SWITCH_1 | Input | UP | Bit 3 (MSB) sélection mode |
| GPIO 2 | SWITCH_2 | Input | UP | Bit 2 sélection mode |
| GPIO 10 | SWITCH_3 | Input | UP | Bit 1 sélection mode |
| GPIO 11 | SWITCH_4 | Input | UP | Bit 0 (LSB) sélection mode |

**Configuration** :
- Switches à bascule ON/OFF
- Position OFF = Pull-up actif (HIGH)
- Position ON = Masse (LOW)
- Lecture inversée dans le code

### Boutons de contrôle
| Pin | Fonction | Type | Pull | Description |
|-----|----------|------|------|-------------|
| GPIO 4 | BUTTON_1 | Input | UP | Bouton 1 (usage futur) |
| GPIO 5 | BUTTON_2 | Input | UP | Bouton 2 (usage futur) |
| GPIO 6 | BUTTON_3 | Input | UP | Bouton 3 (usage futur) |
| GPIO 7 | BUTTON_4 | Input | UP | Bouton 4 (usage futur) |

**Note** : Boutons actuellement non utilisés, réservés pour fonctionnalités futures

### Communication DMX
| Pin | Fonction | Type | UART | Description |
|-----|----------|------|------|-------------|
| GPIO 18 | DMX_RX | Input | UART2_RX | Réception DMX (mode 0) |
| GPIO 17 | DMX_TX | Output | UART2_TX | Émission DMX (modes 1-5) |
| GPIO 21 | DMX_DIR | Output | - | Direction RS485 (LOW=RX, HIGH=TX) |

**Paramètres UART** :
- Baud rate : 250000
- Data bits : 8
- Stop bits : 2
- Parity : None
- Format : SERIAL_8N2

### Affichage OLED
| Pin | Fonction | Type | Protocol | Description |
|-----|----------|------|----------|-------------|
| GPIO 8 | OLED_SDA | I/O | I2C | Data I2C |
| GPIO 9 | OLED_SCL | Output | I2C | Clock I2C |

**Spécifications OLED** :
- Contrôleur : SSD1306
- Résolution : 128x64 pixels
- Adresse I2C : 0x3C
- Tension : 3.3V
- Interface : I2C

---

## Schéma de connexion

### Interface RS485 pour DMX

```
ESP32-S3           MAX485/SN75176
  GPIO21 ────────── DE/RE (Direction Enable)
  GPIO17 ────────── DI (Data Input pour TX)
  GPIO18 ────────── RO (Receiver Output pour RX)
  GND   ────────── GND
  3.3V  ────────── VCC

MAX485             XLR-3 ou XLR-5
  A     ────────── Pin 3 (Data+)
  B     ────────── Pin 2 (Data-)
  GND   ────────── Pin 1 (Ground)
```

**Résistance de terminaison** : 120Ω entre A et B sur dernier appareil de la chaîne

### Switches de mode

```
           ESP32-S3
            GPIO1 ────┬──── [Switch1] ──── GND
            GPIO2 ────┬──── [Switch2] ──── GND
            GPIO10 ───┬──── [Switch3] ──── GND
            GPIO11 ───┬──── [Switch4] ──── GND
                      │
                     10kΩ Pull-up (interne)
                      │
                     3.3V
```

### Écran OLED

```
ESP32-S3        SSD1306 OLED
  GPIO8 ─────── SDA
  GPIO9 ─────── SCL
  3.3V  ─────── VCC
  GND   ─────── GND
```

**Résistances pull-up I2C** : 4.7kΩ recommandé (souvent intégrées au module OLED)

---

## Configuration matérielle

### Modifications nécessaires

#### 1. Bibliothèque ESP32-DMX-RX
⚠️ **IMPORTANT** : Modifier le fichier de la bibliothèque après chaque `pio run --target clean`

**Fichier** : `.pio/libdeps/esp32-s3-devkitc-1/ESP32-DMX-RX/src/dmx.cpp`

**Ligne 7** : Changer
```cpp
#define DMX_SERIAL_INPUT_PIN    16
```
en
```cpp
#define DMX_SERIAL_INPUT_PIN    18
```

**Raison** : Hardware utilise GPIO18, bibliothèque par défaut utilise GPIO16

#### 2. Aucune autre modification
Le reste de la configuration est géré par le code (platformio.ini et config.h)

---

## Câblage recommandé

### Pour mode 0 (DMX → ESP-NOW)
1. Console DMX → XLR 5 mâle
2. XLR 5 mâle → MAX485 (A/B)
3. MAX485 → ESP32-S3 (GPIO18, GPIO21)
4. Alimentation 5V USB-C

### Pour modes 1-5 (→ DMX OUT)
1. ESP32-S3 (GPIO17, GPIO21) → MAX485
2. MAX485 (A/B) → XLR 5 femelle
3. XLR 5 femelle → Projecteurs DMX
4. Alimentation 5V USB-C
5. Connexion WiFi (selon mode)

### Alimentation
- **USB-C** : 5V, min 500mA (recommandé 1A)
- **Vin pin** : 5-12V, régulateur interne 3.3V
- **Consommation** :
  - Idle : ~150mA
  - WiFi actif : ~200mA
  - DMX + WiFi + ESP-NOW : ~300mA

---

## Liste des composants

### Essentiels
- [x] ESP32-S3-DevKitC-1
- [x] Module RS485 (MAX485 ou SN75176)
- [x] Écran OLED SSD1306 128x64 I2C
- [x] 4x Switches à bascule SPST
- [x] Connecteur XLR-3 ou XLR-5 (selon besoin)

### Optionnels
- [ ] 4x Boutons poussoirs (fonctionnalités futures)
- [ ] Résistance 120Ω (terminaison DMX)
- [ ] Boîtier protection
- [ ] Alimentation 5V externe si USB insuffisant

### Câbles
- Câble DMX 3 ou 5 pins (selon standard)
- Câble USB-C pour alimentation/programmation
- Jumper wires pour prototypage

---

## PCB et montage

### Version prototype (actuelle)
- Breadboard ou stripboard
- Connexions volantes
- Module MAX485 préassemblé

### Version finale (recommandée)
- PCB custom avec:
  - ESP32-S3 en surface mount ou socket
  - Circuit RS485 intégré
  - Connecteurs XLR montés
  - Switches et OLED positionnés
  - Protection circuit (diodes, condensateurs)
  
### Fichiers KiCad
📝 **À créer** : Schématique et PCB layout pour version finale

---

## Considérations mécaniques

### Boîtier
- **Dimensions minimales** : 100x70x30mm
- **Matériau** : Plastique ABS ou aluminium
- **Ouvertures** :
  - USB-C accessible
  - Switches accessibles (façade)
  - XLR montée (arrière)
  - OLED visible (façade)
  - Ventilation si boîtier fermé

### Montage
- Vis M3 pour fixation PCB
- Entretoises 10mm
- Supports adhésifs pour OLED
- Passe-câbles pour XLR

---

## Tests et validation hardware

### Checklist première mise en route
- [ ] Vérifier alimentation 5V stable
- [ ] Tester continuité GND
- [ ] Vérifier absence de court-circuits
- [ ] Tester switches (lecture HIGH/LOW)
- [ ] Vérifier I2C OLED (scan address 0x3C)
- [ ] Tester RS485 avec multimètre
- [ ] Vérifier direction DMX (GPIO21)

### Tests fonctionnels
- [ ] Upload firmware réussi
- [ ] OLED affiche au boot
- [ ] Switches changent le mode affiché
- [ ] Connexion WiFi fonctionnelle (modes 1, 2, 5)
- [ ] Réception DMX (mode 0)
- [ ] Émission DMX (modes 1-5)
- [ ] ESP-NOW communication (modes 0, 2, 4)

---

## Troubleshooting hardware

### OLED ne s'affiche pas
1. Vérifier connexions I2C (SDA/SCL)
2. Scanner bus I2C (devrait voir 0x3C)
3. Vérifier alimentation 3.3V
4. Tester autre adresse I2C si nécessaire

### DMX ne fonctionne pas
1. Vérifier polarité A/B du RS485
2. Mesurer voltage différentiel (devrait osciller)
3. Vérifier GPIO21 (direction) HIGH pour TX, LOW pour RX
4. Tester avec terminaison 120Ω
5. Vérifier modification bibliothèque (pin 18)

### Switches non détectés
1. Vérifier pull-up actifs (code: INPUT_PULLUP)
2. Mesurer voltage pins (3.3V si ouvert, 0V si fermé)
3. Tester continuité switches
4. Vérifier soudures

### Crash au boot
1. Vérifier alimentation stable (oscilloscope)
2. Ajouter condensateur 100µF sur Vin
3. Vérifier pas de court-circuit
4. Flasher firmware minimal test
5. Retirer périphériques un par un

---

## Évolutions hardware futures

### V3.1
- [ ] PCB custom professionnel
- [ ] Connecteur RJ45 pour DMX/RDM
- [ ] Port micro-SD pour logs/presets
- [ ] LED status multicolore

### V3.2
- [ ] Écran tactile TFT (remplace OLED + boutons)
- [ ] Port Ethernet pour ArtNet filaire
- [ ] Batterie LiPo intégrée
- [ ] Boîtier rack 19" 1U

