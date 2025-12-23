# PoulpyLights – Modèle simple de types de fixtures

Objectif : définir un modèle **simple, stable et adapté à PoulpyLights** pour décrire les types de fixtures DMX, sans partir directement sur OFL/GDTF, mais en gardant la possibilité d’écrire plus tard des importeurs OFL → PoulpyLights.

---

## 1. Principes

- Rester **minimal** : uniquement ce qui est utile pour l’UI et le moteur DMX actuel.
- Séparer clairement :
  - la **définition générique** d’un type de fixture (`FixtureType`)
  - les **instances patchées** dans un projet (`FixtureInstance`).
- Permettre :
  - la détection automatique de groupes **RGB / RGBW / RGBA / RGBWA…** pour créer des color pickers et colorer les faders ;
  - la détection de groupes **Pan/Tilt** pour créer des pads XY ;
  - l’association de quelques **icônes / tags** pour l’UI.
- Stocker les types à 2 niveaux :
  - **builtin** (livrés avec l’appli),
  - **dans le projet** (copie intégrale, pour que le projet soit autonome).

---

## 2. Structures de données

Les interfaces ci-dessous sont en TypeScript pour la lisibilité, mais l’implémentation concrète peut être en JS classique.

### 2.1. Type de fixture vs instance

```ts
// Type de fixture (définition générique)
interface FixtureType {
  schemaVersion?: number;     // optionnel, ex: 1
  id: string;                 // identifiant interne, ex: "generic-rgb-3ch"
  name: string;               // ex: "Generic RGB PAR (3ch)"
  manufacturer?: string;      // ex: "Generic", "Chauvet"
  modeName?: string;          // ex: "3ch", "11ch", ...
  dmxFootprint: number;       // nombre de canaux

  channels: FixtureChannel[]; // définition canal par canal
  features: FixtureFeatures;  // infos dérivées pour l'UI (groupes RGB, Pan/Tilt, etc.)
}

// Instance dans le patch
interface FixtureInstance {
  id: string;         // ex: "fixture-1"
  typeId: string;     // ex: "generic-rgb-3ch"
  name: string;       // ex: "PAR Upstage Left"
  dmxAddress: number; // 1..512
}
```

### 2.2. Canaux

On introduit des rôles et des tags simples.

```ts
type ChannelRole =
  | "dimmer"
  | "strobe"
  | "color"
  | "pan"
  | "panFine"
  | "tilt"
  | "tiltFine"
  | "macro"
  | "gobo"
  | "speed"
  | "custom";

type ColorComponent = "r" | "g" | "b" | "w" | "a" | "uv";

interface FixtureChannel {
  offset: number;        // 1 = premier canal du type
  name: string;          // "Red", "Pan", ...
  role: ChannelRole;
  colorComponent?: ColorComponent; // utilisé si role === "color"
  groupKey?: string;     // pour lier des canaux (ex: "mainColor", "headPanTilt")
}
```

### 2.3. Features = groupes réutilisables pour l’UI

```ts
interface FixtureFeatures {
  colorGroups?: ColorGroup[];
  panTiltGroups?: PanTiltGroup[];
  icons?: string[];    // tags pour choisir une icône dans l'UI (optionnel)
}

interface ColorGroup {
  id: string;          // ex: "mainColor", "pixel1"
  mode: "rgb" | "rgbw" | "rgba" | "rgbaw" | "cmy";
  channels: {
    r?: number;
    g?: number;
    b?: number;
    w?: number;
    a?: number;
  };
}

interface PanTiltGroup {
  id: string;          // ex: "head", "mirror"
  pan: number;         // offset canal pan coarse (1-based)
  tilt: number;        // offset canal tilt coarse
  panFine?: number;    // optionnel
  tiltFine?: number;
  maxPanDeg?: number;  // optionnel: pour calibrer le pad XY plus tard
  maxTiltDeg?: number;
}
```

---

## 3. Exemples JSON

### 3.1. Dimmer simple 1 canal

```jsonc
{
  "id": "generic-dimmer-1ch",
  "name": "Generic Dimmer (1ch)",
  "dmxFootprint": 1,
  "channels": [
    { "offset": 1, "name": "Dimmer", "role": "dimmer" }
  ],
  "features": {}
}
```

### 3.2. PAR RGB 3 canaux

```jsonc
{
  "id": "generic-rgb-3ch",
  "name": "Generic RGB PAR (3ch)",
  "dmxFootprint": 3,
  "channels": [
    {
      "offset": 1,
      "name": "Red",
      "role": "color",
      "colorComponent": "r",
      "groupKey": "mainColor"
    },
    {
      "offset": 2,
      "name": "Green",
      "role": "color",
      "colorComponent": "g",
      "groupKey": "mainColor"
    },
    {
      "offset": 3,
      "name": "Blue",
      "role": "color",
      "colorComponent": "b",
      "groupKey": "mainColor"
    }
  ],
  "features": {
    "colorGroups": [
      {
        "id": "mainColor",
        "mode": "rgb",
        "channels": { "r": 1, "g": 2, "b": 3 }
      }
    ]
  }
}
```

---

## 4. Bibliothèque builtin + types dans le projet

### 4.1. Types builtin dans le code

Un module `src/fixtureTypes.js` (ou TS) contient quelques types de base :

```js
// --- Types intégrés de base (à compléter) ---
export const BUILTIN_FIXTURE_TYPES = {
  "generic-dimmer-1ch": {
    id: "generic-dimmer-1ch",
    name: "Generic Dimmer (1ch)",
    dmxFootprint: 1,
    channels: [
      { offset: 1, name: "Dimmer", role: "dimmer" }
    ],
    features: {}
  },

  "generic-rgb-3ch": {
    id: "generic-rgb-3ch",
    name: "Generic RGB PAR (3ch)",
    dmxFootprint: 3,
    channels: [
      { offset: 1, name: "Red",   role: "color", colorComponent: "r", groupKey: "mainColor" },
      { offset: 2, name: "Green", role: "color", colorComponent: "g", groupKey: "mainColor" },
      { offset: 3, name: "Blue",  role: "color", colorComponent: "b", groupKey: "mainColor" }
    ],
    features: {
      colorGroups: [
        {
          id: "mainColor",
          mode: "rgb",
          channels: { r: 1, g: 2, b: 3 }
        }
      ]
    }
  }

  // ... autres types de base à ajouter plus tard
};
```

### 4.2. Types dans le fichier de projet

Structure proposée pour un fichier de projet PoulpyLights (partie pertinente) :

```jsonc
{
  "projectName": "My Show",
  "fixtureTypes": {
    "my-special-rgb-par": { /* FixtureType complet */ },
    "venue-xyz-moving-head": { /* FixtureType complet */ }
  },
  "fixtures": [
    { "id": "fix-1", "typeId": "generic-rgb-3ch", "name": "PAR 1", "dmxAddress": 1 },
    { "id": "fix-2", "typeId": "my-special-rgb-par", "name": "PAR 2", "dmxAddress": 5 }
  ]
}
```

Au chargement du projet, on merge :

```js
import { BUILTIN_FIXTURE_TYPES } from "./fixtureTypes.js";

export function buildFixtureTypeRegistry(projectFixtureTypes = {}) {
  return {
    ...BUILTIN_FIXTURE_TYPES,
    ...projectFixtureTypes
  };
}

export function getFixtureType(registry, typeId) {
  const type = registry[typeId];
  if (!type) {
    console.warn("Unknown fixture type", typeId);
  }
  return type || null;
}
```

Ainsi :

- les types builtin sont toujours disponibles ;
- les types définis dans le projet ont priorité (ils peuvent “shadow” un builtin si nécessaire) ;
- le projet reste autonome : on peut le déplacer vers une autre machine sans dépendre de la bibliothèque intégrée.

---

## 5. Utilisation dans l’UI

### 5.1. Accès à l’éditeur de fixtures

Sur l’écran principal (où il y a déjà `CONFIG`, `LINKS`, `VIRTUAL FADERS`, `MIDI LEARN`), ajouter un bouton :

```html
<button class="main-menu-btn" id="btn-fixtures">FIXTURES</button>
```

JS :

```js
document.getElementById("btn-fixtures")
  .addEventListener("click", () => openScreen("fixtures")); // adapter au routeur existant
```

### 5.2. Écran "Fixtures"

L’écran "Fixtures" peut avoir deux onglets :

1. **Fixture Types**
   - Liste des types (registry = builtin + projet).
   - Actions : *New*, *Duplicate*, *Edit*, *Delete* (Delete seulement pour les types du projet).
   - Export/import de types (JSON).

2. **Patch / Fixtures**
   - Liste des fixtures patchées avec :
     - type,
     - nom,
     - adresse DMX.
   - Création/suppression/modification des instances.

### 5.3. Exploitation des `features` dans le rendu

- Pour chaque `FixtureType` :
  - si `features.colorGroups` est définie :
    - afficher un **color picker** correspondant à chaque groupe ;
    - colorer automatiquement les faders R/G/B/W/A correspondants.
  - si `features.panTiltGroups` est définie :
    - afficher un **pad XY** pour contrôler visuellement `pan` et `tilt`.
- Les `FixtureChannel.role` et `colorComponent` servent aussi à :
  - choisir des icônes,
  - organiser les faders dans l’UI,
  - appliquer des traitements spécifiques si nécessaire.

---

## 6. Extensions futures possibles (non obligatoires maintenant)

- Ajout d’un champ `capabilities` par canal pour décrire les plages de valeurs (macro, strobe, etc.).
- Import **OFL → PoulpyLights** :
  - lecture du JSON OFL,
  - extraction des infos utiles (canaux, couleurs, pan/tilt),
  - création d’un `FixtureType` interne.
- Export vers d’autres formats (OFL, QLC+, etc.) via des modules séparés.

---
