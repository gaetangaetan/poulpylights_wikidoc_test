Spécifications Techniques : Contrôle LED Akai APC Mini MK2

Ce document est une référence complète pour l'implémentation du feedback visuel (LEDs RGB) sur le contrôleur Akai APC Mini MK2.

1. Protocole MIDI (Note On)

Pour allumer un pad, l'application doit envoyer un message Note On à 3 octets :

[Status Byte, Note Number, Velocity]

A. Status Byte (Contrôle Luminosité & Comportement)

Détermine le canal MIDI (0x90 à 0x9F), qui contrôle la luminosité ou le clignotement.

Canal MIDI (Décimal)

Hex Code

Luminosité / Comportement

1 (0)

0x90

10% (Très sombre - Pour état INACTIF)

2 (1)

0x91

25%

3 (2)

0x92

50% (Moyen)

4 (3)

0x93

65%

5 (4)

` 0x94**

75%

7 (6)

0x96

100% (MAX - Pour état ACTIF)

8 - 16 (7-15)

0x97 - 0x9F

Modes Clignotement / Pulsation (À utiliser pour les alertes)

B. Note Number (Cible du Pad)

Cible

Note (Déc.)

Note (Hex)

Pad en bas à gauche

0

0x00

Pad en bas à droite

7

0x07

Pad en haut à gauche

56

0x38

Pad en haut à droite

63

0x3F

C. Velocity (Couleur)

La valeur (0-127) est l'index de la couleur à utiliser dans la palette interne. Référez-vous au bloc JSON en section 4 pour la palette complète.

2. Logique d'Implémentation (Smart Matching)

Pour l'implémentation du feedback visuel (synchroniser la couleur UI #RRGGBB avec le pad physique) :

Fonction Cible : L'AI doit implémenter une fonction getVelocityForColor(targetHex) qui prend une couleur HEX en entrée.

Processus de Correspondance :

Convertir la targetHex en RGB.

Parcourir la palette complète (Section 4).

Pour chaque couleur de la palette, calculer la Distance Euclidienne avec la couleur cible.

Retourner l'index de vélocité (0-127) qui minimise cette distance.

Envoi MIDI :

Si l'état est ON/ACTIF : MIDI_OUT.send([0x96, PAD_ID, Velocity])

Si l'état est OFF/INACTIF : MIDI_OUT.send([0x90, PAD_ID, Velocity])

3. Exemple JavaScript (Algorithme de base)

function hexToRgb(hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    const num = parseInt(hex, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function getVelocityForColor(targetHex) {
    const palette = APC_MINI_MK2_COLOR_PALETTE; // Référence à la Section 4
    const target = hexToRgb(targetHex);
    let minDist = Infinity;
    let bestVelocity = 0;

    palette.forEach((hex, index) => {
        const current = hexToRgb(hex);
        const dist = Math.sqrt(
            Math.pow(target.r - current.r, 2) +
            Math.pow(target.g - current.g, 2) +
            Math.pow(target.b - current.b, 2)
        );
        
        if (dist < minDist) {
            minDist = dist;
            bestVelocity = index;
        }
    });
    
    return bestVelocity;
}


4. Palette de Couleurs Complète (JSON)

Nom de la variable à utiliser : APC_MINI_MK2_COLOR_PALETTE

[
  "#000000", "#1E1E1E", "#7F7F7F", "#FFFFFF", "#FF4C4C", "#FF0000", "#590000", "#190000",
  "#FFBD6C", "#FF5400", "#591D00", "#271B00", "#FFFF4C", "#FFFF00", "#595900", "#191900",
  "#88FF4C", "#54FF00", "#1D5900", "#142B00", "#4CFF4C", "#00FF00", "#005900", "#001900",
  "#4CFF5E", "#00FF19", "#00590D", "#001902", "#4CFF88", "#00FF55", "#00591D", "#001F12",
  "#4CFFB7", "#00FF99", "#005935", "#001912", "#4CC3FF", "#00A9FF", "#004152", "#001019",
  "#4C88FF", "#0055FF", "#001D59", "#000819", "#4C4CFF", "#0000FF", "#000059", "#000019",
  "#874CFF", "#5400FF", "#190064", "#0F0030", "#FF4CFF", "#FF00FF", "#590059", "#190019",
  "#FF4C87", "#FF0054", "#59001D", "#220013", "#FF1500", "#993500", "#795100", "#436400",
  "#033900", "#005735", "#00547F", "#0000FF", "#00454F", "#2500CC", "#7F7F7F", "#202020",
  "#FF0000", "#BDFF2D", "#AFED06", "#64FF09", "#108B00", "#00FF87", "#00A9FF", "#002AFF",
  "#3F00FF", "#7A00FF", "#B21A7D", "#402100", "#FF4A00", "#88E106", "#72FF15", "#00FF00",
  "#3BFF26", "#59FF71", "#38FFCC", "#5B8AFF", "#3151C6", "#877FE9", "#D31DFF", "#FF005D",
  "#FF7F00", "#B9B000", "#90FF00", "#835D07", "#392B00", "#144C10", "#0D5038", "#15152A",
  "#16205A", "#693C1C", "#A8000A", "#DE513D", "#D86A1C", "#FFE126", "#9EE12F", "#67B50F",
  "#1E1E30", "#DCFF6B", "#80FFBD", "#9A99FF", "#8E66FF", "#404040", "#757575", "#E0FFFF",
  "#A00000", "#350000", "#1AD000", "#074200", "#B9B000", "#3F3100", "#B35F00", "#4B1502"
]
