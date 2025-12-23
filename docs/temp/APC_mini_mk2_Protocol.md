# AKAI Professional APC Mini Mk2 – Communication Protocol (v1.0)

## 🧠 Glossary
- **Outbound** → messages envoyés du PC vers le contrôleur  
- **Inbound** → messages envoyés du contrôleur vers le PC  

---

## 🎛️ LED Control via MIDI Messages
Les pads et boutons sont contrôlés par des **messages MIDI Note On** sur le **Port 0**.  
Chaque message de 3 octets (en hex) contrôle :
- **Byte 1 (status)** → canal MIDI = comportement (fixe, blink, pulse)  
- **Byte 2 (note)** → pad ou bouton  
- **Byte 3 (velocity)** → couleur  

**Exemple :**  
`96 00 05` → allume le pad 1 en rouge, fixe à 100 % de luminosité  

---

## 🎨 RGB LED Behavior (selon le canal MIDI)
| MIDI CH | Byte 1 | Mode | Détails |
|----------|---------|------|----------|
| 0 | 90 | On 10 % |
| 1 | 91 | On 25 % |
| 2 | 92 | On 50 % |
| 3 | 93 | On 65 % |
| 4 | 94 | On 75 % |
| 5 | 95 | On 90 % |
| 6 | 96 | On 100 % |
| 7 | 97 | Pulsing 1/16 |
| 8 | 98 | Pulsing 1/8 |
| 9 | 99 | Pulsing 1/4 |
| 10 | 9A | Pulsing 1/2 |
| 11 | 9B | Blinking 1/24 |
| 12 | 9C | Blinking 1/16 |
| 13 | 9D | Blinking 1/8 |
| 14 | 9E | Blinking 1/4 |
| 15 | 9F | Blinking 1/2 |

---

## 🎨 RGB LED Color Table
`Byte 3` (velocity) détermine la couleur.  
Exemples :
- `96 00 05` → rouge (#FF0000)
- `96 00 09` → orange (#FF5400)

Palette complète de 0–127 (voir tableau complet dans le PDF ; tu peux copier la table si nécessaire).

---

## 🔴 Single LED Buttons
Les boutons extérieurs (Track, Scene, etc.) utilisent un seul canal et une seule couleur (rouge ou vert).  

**Format :**
```
90 <button_value> <velocity>
```
- 0x00 → éteint  
- 0x01 / 0x03–0x7F → allumé  
- 0x02 → clignotant  

**Exemple :**  
`90 64 01` → bouton Volume allumé (rouge fixe)

---

## 📦 Bulk LED Update (mode "écriture rapide")
Pour envoyer plusieurs états à la fois :

**Pads RGB :**
```
9X 00 XX
9X 01 XX
...
9X 3F XX
```

**Boutons simples :**
```
90 64 XX
...
90 77 XX
```

---

## 🧩 SysEx Messages

### RGB LED Color Lighting (custom couleurs via SysEx)
```
F0 47 7F 4F 24 <MSB_length> <LSB_length> <start_pad> <end_pad>
<R_MSB> <R_LSB> <G_MSB> <G_LSB> <B_MSB> <B_LSB> ... F7
```

Permet de spécifier une couleur 24 bits par pad.

---

### Generic SysEx Messages
Format général :
```
F0 47 7F 4F <msg_id> <data_len_MSB> <data_len_LSB> <data...> F7
```

---

### Device Inquiry
Requête :
```
F0 7E 00 06 01 F7
```

Réponse :
```
F0 7E <chan> 06 02 47 4F 00 19 <ver1> <ver2> <ver3> <ver4> <deviceID> ...
F7
```

---

### Introduction Message
Envoyé avant toute communication spécifique :
```
F0 47 7F 4F 60 00 04 00 <ver_high> <ver_low> <bugfix> F7
```

Réponse :
```
F0 47 7F 4F 61 00 04 <fader1> ... <fader9> F7
```

---

## 🎚️ Control Mapping

### Pads & Buttons
| Bouton | Note # | Canal | LED | Port |
|--------|--------|--------|------|------|
| Track Btn 1–8 | 0x64–0x6B | 0 | Red | 0 |
| Scene Launch 1–8 | 0x70–0x77 | 0 | Green | 0 |
| Shift | 0x7A | 0 | — | 0 |
| Clip Launch (Pads) | 0x00–0x3F | 0–15 | RGB | 0 |

---

### Faders (CC)
| Fader | CC# | Channel | Port |
|--------|------|-----------|------|
| 1–8 | 0x30–0x37 | 0 | 0 |
| Master (9) | 0x38 | 0 | 0 |
