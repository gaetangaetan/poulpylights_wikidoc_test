# DMX Architecture Refactoring – Server‑Centric Logic & Virtual Dimmers

## 1. Contexte et problème

Actuellement, une partie trop importante de la logique DMX est calculée côté client (web).  
Cela entraîne plusieurs problèmes :

- Mélange entre **valeurs logiques** (faders, boutons dans l’app) et **valeurs DMX finales** (avec virtual dimmers, masters, fades…).
- Difficulté à raisonner sur le pipeline DMX et à le faire évoluer.
- Risques de **feedbacks compliqués** entre ce qui est calculé côté client et ce qui est recalculé côté ESP32.
- Fluidité limitée lorsque les fades sont pilotés par le client (envoi périodique de valeurs), alors que l’ESP32 pourrait faire mieux en interne.

L’objectif de ce refactoring est de **clarifier la séparation des responsabilités** et de **stabiliser le pipeline DMX**, tout en préparant le terrain pour un feedback propre vers l’UI (faders, monitor 2D, etc.).

---

## 2. Principes de conception

### 2.1. Séparation des responsabilités

**Côté ESP32 (serveur DMX)**  
Responsable de :

- Maintenir un **buffer DMX logique** (raw, pré‑virtual dimmers, pré‑masters).
- Appliquer :
  - les **virtual dimmers / masters**,
  - les **fades**,
  - les **overlays de type flash / strobes**.
- Produire le **buffer DMX final** utilisé en sortie et pour le feedback (monitor 2D).
- Diffuser régulièrement les valeurs DMX finales vers le client (WebSocket binaire).

**Côté client (web)**  
Responsable de :

- Gérer l’**état logique** de l’interface (faders, boutons, scènes, séquences, links, etc.).
- Convertir une combinaison de fixtures / scènes en **valeurs DMX logiques** (raw, sans virtual dimmers).
- Envoyer au serveur des **intentions** plutôt que des valeurs DMX finales :
  - rappel de scènes avec durée de fade,
  - mise à jour de paramètres logiques,
  - mise à jour de virtual dimmers.
- Afficher les faders sur base de l’état logique **uniquement**, sans recalcul à partir du DMX.

---

## 3. Architecture côté ESP32

### 3.1. Buffers DMX

On distingue explicitement deux buffers :

```cpp
// Valeurs DMX "logiques", avant application des virtual dimmers et overlays
uint8_t dmxLogical[512];      // ex-dmxUniverse, mais clarifié

// Valeurs DMX finales réellement envoyées sur la ligne DMX
uint8_t dmxOutputBuffer[512];
```

- `dmxLogical` contient les valeurs issues :
  - des faders live,
  - des scènes rappelées,
  - des modifications liées aux links (voir plus loin),
  - mais **sans** virtual dimmers ni masters.
- `dmxOutputBuffer` est le résultat final après application de tous les traitements (virtual dimmers, flash, etc.).

### 3.2. Virtual dimmers / masters

On introduit une couche structurée pour les virtual dimmers.

#### Structures de données

```cpp
struct VirtualDimmer {
    uint16_t id;      // identifiant logique ou index
    uint8_t  value;   // 0–255
    // optionnel : un petit Fade interne propre au VD, si besoin
};

VirtualDimmer vdList[MAX_VD];
```

Mapping canaux ↔ virtual dimmers :

```cpp
#define MAX_VD_PER_CH 4 // par exemple

struct ChannelVD {
    uint8_t vdIndices[MAX_VD_PER_CH]; // indices dans vdList, 0xFF si aucun
};

ChannelVD channelVD[512];
```

- `channelVD[ch]` liste les virtual dimmers qui affectent le canal `ch`.
- Cette table est **pré‑compilée** à partir de la configuration du projet (fixtures, groups, masters, etc.) lors du chargement ou de la mise à jour de la config.

#### Application des virtual dimmers

À chaque tick DMX (ou juste avant de copier vers la sortie), on applique les virtual dimmers aux valeurs logiques :

```cpp
void applyVirtualDimmers() {
    for (int ch = 0; ch < 512; ++ch) {
        uint8_t base = dmxLogical[ch];
        float factor = 1.0f;

        for (int i = 0; i < MAX_VD_PER_CH; ++i) {
            uint8_t idx = channelVD[ch].vdIndices[i];
            if (idx == 0xFF) break;
            factor *= vdList[idx].value / 255.0f;
        }

        uint8_t afterVD = static_cast<uint8_t>(base * factor + 0.5f);
        dmxOutputBuffer[ch] = afterVD;
    }
}
```

Ce coût en CPU est négligeable pour 512 canaux sur ESP32.

### 3.3. Overlays type flash / strobe

La logique actuelle des overlays (flash, bump, etc.) est conservée, mais appliquée **après** les virtual dimmers :

```cpp
void applyFlashOverlays() {
    for (int ch = 0; ch < 512; ++ch) {
        uint8_t flashAdd = flashBuffer[ch]; // ou structure équivalente
        uint16_t val = dmxOutputBuffer[ch] + flashAdd;
        if (val > 255) val = 255;
        dmxOutputBuffer[ch] = static_cast<uint8_t>(val);
    }
}
```

### 3.4. Fades sur le layer logique

On conserve la structure `FadeState`, mais on en clarifie le rôle :  
**les fades interpolent les valeurs logiques** (`dmxLogical`), pas les valeurs déjà modifiées par les virtual dimmers.

```cpp
struct FadeState {
    bool     active;
    uint32_t startTime;
    uint32_t duration;

    uint8_t  startValues[512];   // snapshot de dmxLogical
    uint8_t  targetValues[512];  // cible logique, sans VD
};
```

Routine de mise à jour :

```cpp
void updateFade(uint32_t now) {
    if (!fadeState.active) return;

    uint32_t elapsed = now - fadeState.startTime;
    if (elapsed >= fadeState.duration) {
        // fin de fade
        memcpy(dmxLogical, fadeState.targetValues, 512);
        fadeState.active = false;
        return;
    }

    float t = static_cast<float>(elapsed) / fadeState.duration;

    for (int ch = 0; ch < 512; ++ch) {
        uint8_t s = fadeState.startValues[ch];
        uint8_t e = fadeState.targetValues[ch];
        dmxLogical[ch] = static_cast<uint8_t>(s + (e - s) * t + 0.5f);
    }
}
```

**Important** : les virtual dimmers sont appliqués **après** cette étape.  
Ainsi, si un virtual dimmer change pendant un fade :

- on *ne touche pas* à `FadeState`,
- on met simplement à jour `vdList[idx].value`,
- le fade continue à interpoler `dmxLogical`, et le résultat final dans `dmxOutputBuffer` tient automatiquement compte de la nouvelle valeur du VD.

### 3.5. Pipeline DMX complet

À chaque frame DMX / boucle principale :

```cpp
void loopDmx(uint32_t now) {
    // 1. Mise à jour du fade logique (si actif)
    updateFade(now);

    // 2. Recalcul des valeurs après virtual dimmers
    applyVirtualDimmers();

    // 3. Application des overlays flash / strobe
    applyFlashOverlays();

    // 4. Envoi sur la ligne DMX physique
    sendDmx(dmxOutputBuffer);

    // 5. (Optionnel) diffusion WebSocket binaire vers le client
    //    pour le monitor 2D
    broadcastDmxOutput(dmxOutputBuffer);
}
```

---

## 4. Architecture côté client

### 4.1. État logique UI

Le client garde un **état logique** par fixture / paramètre, par exemple :

```ts
interface FixtureParamState {
    value: number; // 0–255, valeur logique "pure"
}

interface FixtureState {
    id: string;
    params: Record<string, FixtureParamState>;
}

interface SceneState {
    id: string;
    name: string;
    fixtureStates: Record<string, FixtureState>;
}
```

- Cet état ne contient **pas** l’effet des virtual dimmers.
- Lors d’une action utilisateur (fader, bouton, rappel de scène dans l’UI), on modifie ce state et on en dérive des valeurs DMX logiques.

### 4.2. Conversion fixtures / scènes → DMX logique

On scinde clairement la conversion en deux étapes :

1. **Étape logique : fixtures → DMX raw (pré‑VD)**

   ```ts
   function fixtureStatesToRawDmxValues(
     fixtures: FixtureState[]
   ): Uint8Array {
     const dmx = new Uint8Array(512);

     for (const fixture of fixtures) {
       // mapping fixture.params -> canaux DMX
       // exemple : param "dim" -> canal 10, param "r" -> canal 11, etc.
       applyFixtureToDmxRaw(dmx, fixture);
     }

     return dmx;
   }
   ```

2. **Virtual dimmers côté client (optionnel / debug uniquement)**  
   - Si nécessaire pour des previews locales offline, on peut garder une fonction type `applyVirtualDimmersClient()`, mais **elle n’est plus utilisée pour le live**.
   - Le serveur est la source de vérité pour l’application des virtual dimmers.

### 4.3. Rappel de scène

Nouvelle forme du message envoyé au serveur :

```json
{
  "type": "recall_scene",
  "sceneId": "scene-123",
  "values": {
    "1": 200,
    "2": 150
    // ...
  },
  "fadeTime": 1000
}
```

- `values` contient des **valeurs DMX logiques (raw)**, sans virtual dimmers.
- Sur l’ESP32 :
  - copie de `dmxLogical` dans `fadeState.startValues`,
  - copie de `values` dans `fadeState.targetValues`,
  - `fadeState.duration = fadeTime`,
  - `fadeState.active = true`.

### 4.4. Mise à jour d’un virtual dimmer

Au lieu de recalculer tous les canaux côté client, on envoie simplement la nouvelle valeur au serveur.

Message côté client :

```json
{
  "type": "update_virtual_dimmer",
  "id": "vd-global",
  "value": 180
}
```

Côté ESP32 :

```cpp
void handleUpdateVirtualDimmer(const UpdateVDMessage& msg) {
    // trouver le VD dans vdList par id
    VirtualDimmer* vd = findVirtualDimmerById(msg.id);
    if (!vd) return;
    vd->value = msg.value;
    // aucun recalcul global nécessaire ici :
    // applyVirtualDimmers() le fera à la prochaine frame
}
```

**Conséquences** :

- Plus besoin de mélanger côté client les valeurs avec et sans virtual dimmers.
- Toute la logique d’application des VD est centralisée côté ESP32.

### 4.5. Gestion des links

Les links peuvent rester **côté client** dans un premier temps, car ils agissent sur les **valeurs logiques** :

- Le client applique les links en modifiant `fixture.params` sur plusieurs fixtures.
- Ensuite, il calcule `fixtureStatesToRawDmxValues()` sur la base de ces nouvelles valeurs, et envoie un message de type :

```json
{
  "type": "update_channels",
  "values": {
    "10": 120,
    "11": 80
    // ...
  }
}
```

L’ESP32 met alors à jour `dmxLogical` pour les canaux concernés.

---

## 5. Feedback : monitor 2D & faders

### 5.1. Monitor 2D

Le monitor 2D doit refléter **strictement ce qui sort en DMX**.  
Avec cette architecture :

- le serveur diffuse régulièrement `dmxOutputBuffer` au client (WebSocket binaire),
- chaque fixture connaît la liste de ses canaux DMX,
- le monitor 2D calcule pour chaque fixture la couleur / intensité à partir des **valeurs DMX finales**.

Aucune logique de virtual dimmer n’est appliquée côté client pour le monitor 2D.  
On affiche **simplement ce qui sort**.

### 5.2. Faders : règle d’or

> **Les faders représentent *uniquement* les valeurs logiques (`fixture.params`)**.

Concrètement :

- La valeur affichée par un fader est celle stockée dans l’état logique du client.
- On **ne recalcule jamais** la position d’un fader à partir des valeurs DMX (ni brutes, ni avec VD).
- Les virtual dimmers et masters ne modifient pas la valeur logique du fader.

Cela évite les boucles du type :

1. fader → envoi DMX → VD appliqué → DMX final,
2. DMX final → recalcule fader → re‑envoi DMX…

### 5.3. Représenter l’effet des virtual dimmers dans l’UI

Si on souhaite **montrer visuellement** l’impact des virtual dimmers sur chaque canal, on le fait **sans changer la valeur logique**.

Par exemple :

- Valeur logique du fader : 200/255,
- Virtual dimmer global : 50 %,
- Valeur effective DMX : ~100/255.

Options UI :

- Le thumb du fader reste à 200 (valeur logique),
- On trace un **deuxième niveau visuel** (barre de fond, overlay coloré) jusqu’à l’équivalent de 100 pour montrer la sortie effective.
- Ou on assombrit la couleur du fader en fonction du facteur global appliqué.

Dans tous les cas :

- la **source de vérité logique** reste `fixture.params`,
- tout calcul DMX / VD sert uniquement au rendu (monitor 2D, éventuel overlay de feedback).

### 5.4. Faders pendant un fade

Problème :  
Les fades sont calculés côté ESP32 sur `dmxLogical`, et on veut éventuellement que les faders “accompagnent” visuellement ces fades.

Solution proposée :

1. Au moment où le client envoie un `recall_scene` avec `fadeTime` :
   - il connaît les valeurs logiques **actuelles** (`fixture.params`),
   - il connaît les valeurs logiques **cibles** de la scène (`scene.fixtureStates`).

2. Le client peut lancer une **interpolation locale** des faders :
   - `from = valeur actuelle`,
   - `to = valeur cible`,
   - durées = `fadeTime`,
   - cette interpolation sert **uniquement** à animer l’UI.

3. Côté réseau :
   - le client n’envoie qu’un seul message de rappel de scène avec les **valeurs cibles** et `fadeTime`,
   - tous les pas intermédiaires sont calculés :
     - côté ESP32 pour le DMX (fade logique → application VD → sortie),
     - côté client pour l’animation des faders.

On évite ainsi totalement :

- le feedback DMX → faders,
- le besoin d’échantillonner en permanence les valeurs DMX pour mettre à jour l’UI.

Optionnellement, on peut rajouter un message de confirmation côté ESP32 :

```json
{
  "type": "fade_started",
  "sceneId": "scene-123",
  "startTime": 123456789,
  "duration": 1000
}
```

Le client peut alors caler plus précisément son animation sur l’instant réel de début du fade.

---

## 6. Intégration dans le code existant

### 6.1. Côté ESP32

- **Renommer / clarifier** :
  - considérer `dmxUniverse` comme `dmxLogical` (valeurs pré‑VD),
  - `dmxOutputBuffer` reste le buffer final.
- **Adapter `FadeState`** :
  - `startValues` et `targetValues` représentent des valeurs logiques,
  - `updateFade()` écrit dans `dmxLogical`.
- **Ajouter la couche virtual dimmers** :
  - implémenter `vdList[]` et `channelVD[]`,
  - ajouter `applyVirtualDimmers()` dans le pipeline.
- **Conserver la logique d’overlays** :
  - `applyFlashOverlays()` travaille sur `dmxOutputBuffer`.

### 6.2. Côté client

- **Scinder la conversion fixtures → DMX** :
  - `fixtureStatesToRawDmxValues()` (pré‑VD, utilisé pour le live),
  - éventuellement `applyVirtualDimmersClient()` pour des besoins non live.
- **Modifier `recallScene()`** :
  - envoyer des valeurs DMX **logiques** (raw) au serveur,
  - ne plus appliquer les virtual dimmers côté client avant envoi.
- **Modifier la gestion des virtual dimmers** :
  - remplacer la logique “je recalcule tous les canaux et je renvoie des DMX finals” par :
    - envoi d’un simple message `update_virtual_dimmer`.
- **Stabiliser l’UI des faders** :
  - les faders reflètent uniquement `fixture.params`,
  - l’animation des faders pendant un fade est calculée localement,
  - aucun recalcul de fader à partir des valeurs DMX.

### 6.3. Links

- À court terme, les links restent côté client :
  - ils modifient l’état logique (`fixture.params`) de plusieurs fixtures,
  - le client recalcule les valeurs DMX logiques et envoie un `update_channels` au serveur.
- À plus long terme, on pourra envisager un portage partiel des links côté ESP32, mais ce n’est pas nécessaire pour stabiliser la logique DMX / VD / fades.

---

## 7. Résumé opérationnel

1. **ESP32 = moteur DMX** :
   - stocke `dmxLogical[512]`,
   - applique `FadeState` sur ces valeurs,
   - applique `vdList[]` via `channelVD[]`,
   - applique les flash overlays,
   - sort dans `dmxOutputBuffer` → DMX + feedback WebSocket.

2. **Client = moteur logique / UI** :
   - stocke les valeurs logiques par fixture (`fixture.params`),
   - convertit les scènes / fixtures en DMX **raw** (pré‑VD),
   - envoie des messages de type :
     - `recall_scene` (valeurs logiques + fadeTime),
     - `update_virtual_dimmer`,
     - `update_channels` (pour des modifications directes),
   - anime les faders sur base de l’état logique local, jamais sur base du DMX.

3. **Monitor 2D** :
   - affiche uniquement les valeurs DMX finales (`dmxOutputBuffer`) reçues du serveur.

4. **Faders** :
   - ne reflètent que les valeurs logiques,
   - l’effet des virtual dimmers est au choix :
     - non représenté,
     - ou représenté via un overlay visuel calculé à partir de `store.dmx` (sans modifier la valeur logique).

Ce découplage clair doit :

- simplifier la maintenance,
- éviter les feedbacks complexes,
- améliorer la fluidité (fades calculés côté ESP32),
- rendre l’architecture plus extensible pour de futurs modes ou optimisations.