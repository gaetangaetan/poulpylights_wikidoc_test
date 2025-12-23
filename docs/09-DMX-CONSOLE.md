# Console DMX Avancée - PoulpyLights v3.0

## Vue d'ensemble

La console DMX avancée est une interface web complète pour le contrôle professionnel d'éclairage DMX. Elle offre une gestion avancée des fixtures, des scènes, des liens entre fixtures, et des virtual dimmers multiplicateurs.

## Accès

**URL** : http://poulpylights.local/dmx-console (modes 1, 2, 5, 6)  
**URL AP** : http://192.168.4.1/dmx-console (modes 3, 4)

## Modes d'utilisation

### Mode EDIT
Mode de configuration complet avec tous les contrôles visibles :
- Ajout/suppression de fixtures
- Création et modification de scènes
- Gestion du patch DMX
- Configuration des links et virtual dimmers
- Sauvegarde/chargement de configurations

### Mode LIVE
Mode simplifié pour performances live :
- Interface épurée, maximisation de l'espace
- Faders et scènes uniquement
- Navigation masquée
- Bouton "EDIT" pour revenir en mode configuration

**Passage EDIT ↔ LIVE** : Bouton dans le coin supérieur droit

---

## Gestion des Fixtures

### Types de fixtures supportés

| Type | Canaux | Description |
|------|--------|-------------|
| **Dimmer** | 1 | Gradateur simple (intensité uniquement) |
| **RGB** | 3 | Rouge, Vert, Bleu |
| **RGBW** | 4 | Rouge, Vert, Bleu, Blanc |
| **RGBAW** | 5 | Rouge, Vert, Bleu, Ambre, Blanc |
| **Custom** | Variable | Fixtures personnalisées (SlimPar, SixPar, etc.) |
| **Virtual Dimmer** | 0 | Fader multiplicateur virtuel (pas d'adresse DMX) |

### Ajout de fixtures

1. **Mode EDIT** → Bouton "**+ Add Fixture**"
2. Sélectionner le **type** de fixture
3. Entrer un **nom** (optionnel, auto-généré si vide)
4. Définir l'**adresse DMX** de départ (1-512)
5. Choisir le **nombre d'instances** (1-99)
6. **Valider**

**Auto-naming** : Si aucun nom n'est spécifié, le système génère automatiquement :
- `RGB #1`, `RGB #2`, `RGB #3`...
- `Dimmer #1`, `Dimmer #2`...
- `VD #1`, `VD #2`... (Virtual Dimmers)

### Affichage des fixtures

**Fixtures multi-canaux (RGB, RGBW, etc.)** :
- Largeur : 140-180px
- Faders verticaux pour chaque paramètre
- Couleurs personnalisées par canal (rouge, vert, bleu, blanc, ambre)
- Aperçu couleur pour fixtures RGB/RGBW/RGBAW

**Dimmers (1 canal)** :
- Largeur : 70-90px (moitié des multi-canaux)
- Fader unique d'intensité

**Virtual Dimmers** :
- Largeur standard
- Nom en **orange** pour distinction
- Affichage du nombre de cibles assignées

### Contrôles par fixture (Mode EDIT)

**Boutons de déplacement** (ligne 1) :
- **◀** : Déplacer à gauche dans la grille
- **▶** : Déplacer à droite dans la grille

**Boutons d'édition** (ligne 2) :
- **✏️** : Renommer la fixture (édition inline)
- **🗑️** : Supprimer la fixture (confirmation requise)

**Bouton SEL** (mode Links/VD uniquement) :
- Sélectionner la fixture pour l'ajouter à un link ou comme cible VD
- Visible uniquement en mode édition Links ou Virtual Dimmers

---

## Color Picker (RGB/RGBW/RGBAW)

### Accès
Cliquer sur le **bouton pleine largeur** au-dessus des faders d'une fixture RGB/RGBW/RGBAW.

### Interface
- **Roue chromatique** : Sélection teinte et saturation
- **Fader Intensité** : Contrôle luminosité globale
- **Bouton Fermer** : Valide et ferme le picker

### Fonctionnement
- Modèle **HSV** (Hue, Saturation, Value)
- Conversion automatique vers RGB
- **RGBW** : Canal W ajusté selon luminosité
- **RGBAW** : Canaux A et W optimisés pour rendu naturel
- Les valeurs sont envoyées en temps réel au DMX

---

## Système de Scènes

### Matrice compacte (onglet SCENES → sous-onglet Scenes)
- **Deux lignes par fixture** :
  - Barre-label ultra-fine en haut (nom de la fixture, bouton cliquable)
  - Ligne de boutons canaux juste en dessous
- Les canaux affichent des **abréviations courtes** (DIM, R, G, B, W, A, UV…) automatiquement dérivées du type de fixture
- Les canaux **R/G/B** ont une bordure colorée (rouge, vert, bleu) tant qu'ils ne sont pas sélectionnés ; une fois actifs, la bordure disparaît et le fond passe en état sélectionné
- Le label de fixture prend la couleur d’accent lorsqu’**tous ses canaux sont sélectionnés**
- Un clic sur le label bascule l’état de **tous les canaux** de la fixture (sélection/désélection)
- Un **drag** (cliquer-glisser) sur les canaux ou le label sélectionne ou désélectionne en continu – c’est le mode d’interaction privilégié (le simple clic reste possible sur les canaux si besoin)
- Deux boutons dans la toolbar (`Tout sélectionner`, `Tout désélectionner`) appliquent l’action à l’ensemble de la grille actuelle

### Création / Mise à jour de scène
1. **Mode EDIT** → Cliquer sur `+` dans la liste de scènes (colonne de gauche)
2. Renseigner le **nom** et la **couleur**
3. Définir le **fade time** (ms)
4. Sauvegarder → La scène capture :
   - Les états de toutes les fixtures (valeurs logiques)
   - Les configurations **Links**
   - Les **Virtual Dimmers** (associations + valeurs)
   - Les **sets** courants (pour cohérence avec les snapshots)

### Rappel de scène
- Disponible en modes **LIVE** et **EDIT**
- Cliquer sur une scène déclenche le fade défini
- Pendant le fade, faders et Moniteur 2D suivent en temps réel (10 Hz via WebSocket)
- Liens, Virtual Dimmers, sets et valeurs DMX sont restaurés ensemble

### Édition / suppression
- En mode EDIT, chaque scène affiche ses boutons `Update` (capture instantanée) et `Edit` (propriétés détaillées)
- La suppression reste accessible via clic droit, avec confirmation

### Organisation des scènes : Dossiers

**Nouveauté v3.0.13** : Les scènes peuvent être organisées en **dossiers** pour une meilleure gestion.

**Interface Accordion** :
- Les dossiers apparaissent comme des **en-têtes cliquables** dans le sélecteur de scènes
- Cliquer sur un dossier le **déploie/referme** (état mémorisé par navigateur)
- Les scènes sont listées sous leur dossier d'appartenance
- **Dossier "Reste"** : Toutes les scènes sans dossier assigné y sont automatiquement placées

**Gestion des dossiers (Mode EDIT)** :
- **Créer** : Bouton "➕ Nouveau dossier" en bas de la liste
- **Renommer** : Via modal lors de la création
- **Supprimer** : Clic droit sur le dossier → Confirmation → Les scènes retournent dans "Reste"
- **Réordonner** : Drag & drop des dossiers (ordre mémorisé)

**Gestion des scènes dans les dossiers** :
- **Assigner** : Drag une ou plusieurs scènes vers un dossier
- **Multi-sélection** :
  - **Ctrl + Clic** : Ajouter/retirer une scène de la sélection
  - **Shift + Clic** : Sélectionner une plage de scènes
  - **Drag** : Déplacer toutes les scènes sélectionnées vers un dossier
- **Création de scène** : Nouvelle scène créée dans le dossier "Reste" par défaut
- **Duplication de scène** : Scène dupliquée placée dans le même dossier que l'originale

**Synchronisation multi-device** :
- Les dossiers sont inclus dans les **snapshots** (slots 1/2/3)
- Les dossiers sont inclus dans les **exports JSON**
- Les dossiers sont **synchronisés via PUSH/SYNC** entre devices
- ✅ Un dossier créé sur iPad sera visible sur laptop après un SYNC

**Notes** :
- ⚠️ Pas de dossiers imbriqués (un seul niveau)
- ⚠️ Sur tactile : pas de multi-sélection (une scène à la fois)

### Scènes editables (modifications live sauvegardées)

**Nouveauté v3.0.18** : Les scènes peuvent être marquées comme "editables" pour permettre la sauvegarde automatique des modifications effectuées en mode LIVE.

**Comportement par défaut (scènes "locked")** :
- Les modifications live (faders, color picker, etc.) ne sont **pas sauvegardées**
- Comportement classique : la scène reste identique à sa version capturée
- Indicateur : Aucun badge visible

**Scènes editables (`locked: false`)** :
- Les modifications live sont **sauvegardées automatiquement** dans la scène
- Permet d'ajuster une scène en direct pendant un spectacle
- Sauvegarde différée pour éviter les saccades pendant les fades
- Indicateur : **Badge triangle blanc** dans le coin supérieur droit

**Activation** :
1. Mode EDIT → Sélectionner une scène
2. Dans le panneau de métadonnées (droite) → Décocher "Mode Locked"
3. La scène devient editable (badge triangle visible)

**Sauvegarde automatique** :
- Les modifications sont accumulées en mémoire
- Sauvegarde déclenchée automatiquement lors de :
  - Rappel d'une autre scène (sauf flash scenes)
  - Démarrage d'une séquence
  - Passage de LIVE à EDIT
- Évite les saccades pendant les transitions

**Indicateur visuel** :
- Badge triangle blanc dans le coin supérieur droit
- Visible dans :
  - La liste des scènes (page SCENES)
  - Les boutons de scènes dans la console DMX
  - Les custom desks (boutons de scènes)
- Le badge devient blanc quand la scène est active

### Persistance
- Les scènes sont conservées en mémoire côté navigateur tant qu'une snapshot n'est pas sauvegardée
- **Aucune sauvegarde automatique** n'est effectuée pour les scènes "locked" : utiliser les snapshots embarqués (slots 1 à 3) ou l'export JSON pour pérenniser les modifications
- Les scènes "editables" sont sauvegardées automatiquement lors des points de sauvegarde définis

---

## Moniteur 2D (visualisation temps réel)

### Activation & modes

- Bouton **MONITOR** dans la barre supérieure (EDIT & LIVE)
- 3 modes cycliques : `OFF` → `SPLIT` (colonne à droite) → `FLOAT` (fenêtre flottante)
- Le dernier mode choisi est mémorisé (store + snapshots)

### Fonctionnalités clés

- Grille configurable (par défaut 12×8) avec cellules carrées
- Drag & drop des fixtures :
  - Glisser une fixture vers une cellule vide pour la déplacer
  - Déposer sur une cellule occupée = **swap** instantané
- Couleur calculée depuis la **sortie DMX réelle** (après Virtual Dimmers)
- Support des fixtures mono-canaux (dimmer) avec couleur personnalisable (palette dans les paramètres du Moniteur)
- Bouton ⚙️ pour ouvrir le panneau "Monitor 2D Settings" (dimensions, reset, autoplace)

### Temps réel

- Le backend envoie l'état DMX **pendant les fades** (10 Hz)
- Les cercles du moniteur reflètent les transitions en continu (scènes, séquences, MIDI)
- Les faders suivent la même interpolation (mêmes messages WebSocket)

### Persistance

- Configuration stockée dans `data/dmx/monitor2d.json`
- Incluse dans les **snapshots** (save/load) et dans `/api/dmx/monitor2d`
- Compatible LittleFS & export JSON

---

## Système de Links (Groupes de Fixtures)

### Concept
Les **Links** permettent de synchroniser automatiquement des paramètres entre plusieurs fixtures. Modifier un paramètre sur une fixture liée met à jour instantanément toutes les autres fixtures du même groupe.

### Activation du mode Links

1. **Mode EDIT** → Bouton "**LINKS**" (haut de l'interface)
2. Le bouton passe en **surbrillance**
3. Les boutons "**SEL**" apparaissent sur chaque fixture
4. Le mode Virtual Dimmers est désactivé

### Création d'un Link

1. **Activer mode Links**
2. Cliquer "**SEL**" sur la **première fixture**
   - Cette fixture définit le **type de base** du link
   - La fixture passe en **fond fuschia**
3. Cliquer "**SEL**" sur d'autres fixtures pour les ajouter
   - Fixtures de **même type** : Ajout direct, fond fuschia
   - Fixtures de **type différent** : Modal de **mapping de paramètres**

### Mapping de paramètres

Lorsqu'on ajoute une fixture d'un type différent au link, un modal s'affiche :

**Pour chaque paramètre du type de base** :
- Sélectionner le paramètre correspondant dans la nouvelle fixture
- Ou choisir "**none**" si pas de correspondance

**Exemple** : Link entre RGB et RGBW
```
Paramètre de base (RGB) → Fixture RGBAW
Red                     → Red
Green                   → Green
Blue                    → Blue
(aucun)                 → Amber
(aucun)                 → White
```

### Modification d'un Link existant

1. **Activer mode Links**
2. Cliquer "**SEL**" sur une fixture déjà dans un link
   - Toutes les fixtures du link s'affichent en **fuschia**
3. Cliquer "**SEL**" sur d'autres fixtures pour ajouter/retirer
   - **Toggling** : Ajouter si pas dans le link, retirer si déjà dedans

### Sortie du mode Links

1. Cliquer à nouveau sur "**LINKS**"
2. Les fonds fuschia disparaissent
3. Les boutons "SEL" sont masqués
4. Les links restent actifs en arrière-plan

### Fonctionnement en temps réel

Une fois un link créé :
- Modifier un fader d'une fixture liée
- **Toutes les fixtures du link** sont mises à jour instantanément
- Selon leur mapping de paramètres défini

**Ordre de calcul** :
1. **Links** appliqués en premier (synchronisation)
2. **Virtual Dimmers** appliqués ensuite (multiplication)

### Sauvegarde dans scènes

Les configurations de links sont **sauvegardées dans chaque scène**. Rappeler une scène restaure la configuration des links de cette scène.

---

## Système de Virtual Dimmers (Master Dimmers)

### Concept
Les **Virtual Dimmers** sont des faders virtuels qui **multiplient** les valeurs de leurs paramètres cibles sans modifier leurs valeurs logiques. Ils agissent comme des **master dimmers** programmables.

**Comportement** :
- Le VD à **100%** (255) → Cibles à leur valeur programmée
- Le VD à **50%** (128) → Cibles à 50% de leur valeur programmée
- Le VD à **0%** (0) → Cibles à 0%
- Les **valeurs logiques** des faders cibles restent **inchangées**
- Seules les **valeurs DMX de sortie** sont modifiées

### Création d'un Virtual Dimmer

1. **Mode EDIT** → Bouton "**+ Add Fixture**"
2. Sélectionner "**Virtual Dimmer**" (carte orange en haut de la liste)
3. Entrer un **nom** (optionnel, auto-généré : VD #1, VD #2...)
4. **Nombre d'instances** (1-99)
5. **Valider**

Le Virtual Dimmer apparaît dans la grille avec :
- Nom en **orange**
- **1 fader** (Master)
- Indication "**X cible(s)**"

### Assignation de cibles

1. **Mode EDIT** → Bouton "**VIRTUAL FADERS**" (haut de l'interface)
2. Le bouton passe en **surbrillance**
3. Les boutons "**SEL**" apparaissent
4. Cliquer "**SEL**" sur le **Virtual Dimmer** à configurer
   - Le VD passe en **fond orange**
5. Cliquer "**SEL**" sur les **fixtures cibles**
   - Chaque fixture cible passe en **fond bleu ciel**
6. Cliquer à nouveau "**SEL**" pour **retirer** une cible

**Types de cibles possibles** :
- **Paramètre de fixture** : Le VD contrôle un paramètre spécifique (ex: Red d'un RGB)
- **Autre Virtual Dimmer** : **Cascade** de multiplication

### Effet de cascade

Les Virtual Dimmers peuvent être **empilés** :

**Exemple** :
```
VD1 (100%) → VD2 (80%) → RGB1.Red (255)
Résultat DMX : 255 × 1.0 × 0.8 = 204

VD1 (50%) → VD2 (80%) → RGB1.Red (255)
Résultat DMX : 255 × 0.5 × 0.8 = 102
```

### Master Dimmer : Valeurs logiques vs DMX

**Important** : Les Virtual Dimmers modifient uniquement les **valeurs DMX de sortie**, pas les valeurs logiques affichées sur les faders.

**Distinction clé** :
- `fixture.params[paramName]` = **Valeur logique** (programmée par l'utilisateur)
- `store.dmx[channel]` = **Valeur finale** (avec VD appliqués par le firmware)

**Exemple** :
- **RGB1.Red** programmé à **200** (valeur logique)
- **VD1** assigné à RGB1.Red, réglé à **50%**
- **Fader RGB1.Red** affiche **200** (inchangé)
- **Sortie DMX** : `200 × 0.5 = 100` (effectif)

**Comportement avec les scènes** :
- Les scènes stockent des **valeurs absolues**
- Le rappel de scène n'est **PAS affecté** par les Virtual Dimmers
- Après le rappel, les VD peuvent être utilisés pour moduler l'intensité

Cela permet de :
- **Préserver les programmations** lors de variations d'intensité
- **Rappeler des scènes** de manière prévisible et cohérente
- **Modifier l'intensité globale** sans perdre les équilibres

### Sortie du mode Virtual Dimmers

1. Cliquer à nouveau sur "**VIRTUAL FADERS**"
2. Les fonds orange/bleu ciel disparaissent
3. Les boutons "SEL" sont masqués
4. Les associations VD restent actives

### Comportement avec les scènes

**Important** : Les scènes stockent des **valeurs absolues** qui ne sont **PAS affectées** par les Virtual Dimmers lors du rappel.

**Lors de la capture d'une scène** :
- Les valeurs **logiques** des fixtures sont capturées (avant application des VD)
- Les Virtual Dimmers eux-mêmes ne sont pas inclus dans la capture

**Lors du rappel d'une scène** :
- Les valeurs **absolues** de la scène sont appliquées directement
- Les Virtual Dimmers n'affectent **PAS** ces valeurs
- Cela garantit un rappel de scène prévisible et cohérent

**Quand les Virtual Dimmers s'appliquent** :
- Uniquement lors des **contrôles manuels** : faders, color picker, MIDI, etc.
- Permet de moduler l'intensité globale **après** le rappel d'une scène

---

## Patch Tab (Gestion des Adresses DMX)

### Accès
**Mode EDIT** → Onglet "**Patch**"

### Interface

**Grille DMX** :
- **512 adresses** DMX (1-512)
- **24 colonnes** par ligne
- Chaque fixture occupe un **segment** de canaux consécutifs

**Représentation visuelle** :
- **Dimmer** : Icône de fader gris
- **RGB** : 3 segments (rouge, vert, bleu)
- **RGBW** : 4 segments (rouge, vert, bleu, blanc)
- **RGBAW** : 5 segments (rouge, vert, bleu, ambre, blanc)
- **Custom** : Segments avec informations du type

**Informations fixture** :
- Nom affiché au début du segment
- Adresse de départ visible

### Déplacement de fixtures

**Drag & Drop** :
1. **Cliquer** et maintenir sur une fixture
2. **Glisser** vers la nouvelle position
3. **Relâcher** pour valider
4. Détection automatique des **collisions**

**Gestion des collisions** :
- **Adresses libres** : Déplacement autorisé (segments verts)
- **Adresses occupées** : Déplacement refusé, alerte rouge
- Vérification en temps réel pendant le glissement

### Édition des fixtures

**Clic droit** sur une fixture → Menu contextuel :
- **Renommer** : Édition du nom
- **Supprimer** : Confirmation requise

### Validation et fermeture

**Bouton "Apply and Close"** :
- Vérifie qu'il n'y a **aucune collision**
- Si OK : Applique les changements, ferme le patch
- Si collision : Affiche **erreur**, patch reste ouvert

**Bouton "Cancel" ou changement d'onglet** :
- Si modifications **non sauvegardées** → Confirmation requise
- Choix : **Annuler** les changements ou **continuer l'édition**

### Transposition automatique des scènes

Lors de l'application d'un nouveau patch, les scènes existantes sont **automatiquement transposées** :

**Ancien système** (DMX brut) :
- Problème : Changer une adresse cassait les scènes

**Nouveau système** (fixture-based) :
- Les scènes stockent les **valeurs par fixture + paramètre**
- Pas par canal DMX brut
- **Transposition immédiate** et automatique

**Exemple** :
```
Scène "Rouge" : RGB1.Red = 255

Patch initial : RGB1 @ adresse 10
  → DMX canal 10 = 255

Nouveau patch : RGB1 @ adresse 50
  → DMX canal 50 = 255 (transposé automatiquement)
```

---

## Système de Snapshots (Save/Load Global)

### Types de sauvegarde

#### 1. Snapshots Embarqués (LittleFS)

**3 emplacements** disponibles dans l'ESP32 :

**Boutons SAVE (rouges)** :
- **1**, **2**, **3** : Sauvegarder dans l'emplacement correspondant
- Confirmation requise
- Écriture dans `/dmx/snapshot1.json`, `/dmx/snapshot2.json`, `/dmx/snapshot3.json`

**Boutons LOAD (verts)** :
- **1**, **2**, **3** : Charger depuis l'emplacement correspondant
- Confirmation requise
- Remplacement complet de la configuration actuelle

**Visibilité** : Mode EDIT uniquement (coin supérieur droit)

#### 2. Synchronisation Multi-Device (PUSH/SYNC)

**Nouveauté v3.0.13** : Support du travail sur plusieurs appareils (laptop, iPad, iPhone)

**Bouton 📤 PUSH (blanc)** :
- **Fonction** : Pousse la configuration actuelle du navigateur vers l'ESP32
- **Usage** : Avant de quitter un appareil pour passer à un autre
- **Action** : Sauvegarde complète de toutes les données (setup, scènes, sets, links, VDs, dossiers de scènes, monitor 2D)

**Bouton 🔄 SYNC (blanc)** :
- **Fonction** : Synchronise le navigateur avec la configuration de l'ESP32
- **Usage** : En arrivant sur un nouvel appareil ou après qu'un autre ait fait un PUSH
- **Action** : Charge toutes les données depuis l'ESP32 et rafraîchit l'interface

**Workflow multi-device** :
1. Sur **Laptop** : Créer/modifier scènes → **📤 PUSH**
2. Sur **iPad** : Ouvrir l'interface → **🔄 SYNC**
3. ✅ L'iPad a maintenant la même configuration que le laptop

**Données synchronisées** :
- ✅ Setup (fixtures, adresses, types)
- ✅ Scènes (valeurs, fade times, couleurs)
- ✅ **Dossiers de scènes** (structure et ordre)
- ✅ Séquences (chasers)
- ✅ Sets (DESK1, DESK2)
- ✅ Links (groupes de fixtures)
- ✅ Virtual Dimmers (associations et valeurs)
- ✅ Monitor 2D (positions, grille, couleurs)

**Visibilité** : Mode EDIT uniquement (barre de contrôle supérieure)

#### 3. Fichiers Locaux (Client-side)

**Bouton "💾 Save File"** :
- Télécharge un fichier JSON sur l'ordinateur
- **Modal personnalisé** pour choisir le nom du fichier
- Nom suggéré par défaut : `poulpylights-config-YYYY-MM-DD_HHMM`
- Sauvegarde complète et portable
- Compatible avec **tous les navigateurs** (desktop et mobile)

**Bouton "📂 Load File"** :
- Sélectionner un fichier JSON local
- Upload et chargement dans le système
- Validation du format

### Contenu sauvegardé

Chaque snapshot inclut :
- **Toutes les fixtures** instanciées (noms, types, adresses, paramètres)
- **Toutes les scènes** (configurations, fade times, couleurs, états de fixtures)
- **Dossiers de scènes** (structure, ordre, noms)
- **Séquences** (chasers avec leurs steps)
- **Sets** (DESK1, DESK2 avec leurs items)
- **Valeurs DMX actuelles** (512 canaux)
- **Configuration des Links** (groupes et mappings)
- **Configuration des Virtual Dimmers** (associations et valeurs)
- **Mappings MIDI** (associations faders et scènes)
- **Monitor 2D** (grille, positions, couleurs des fixtures)
- **Métadonnées** : Version, timestamp, nom du snapshot

### Chargement (Load)

**Processus** :
1. **Confirmation** de l'utilisateur
2. **Suppression** de toutes fixtures et scènes actuelles
3. **Reconstruction** depuis le snapshot :
   - Fixtures recréées avec leurs adresses
   - Scènes restaurées
   - Links restaurés
   - Virtual Dimmers recréés avec associations
   - Valeurs DMX restaurées
4. **Rafraîchissement** de l'interface
5. **Envoi DMX** pour mise à jour immédiate

---

## Architecture Technique

### Modules JavaScript

| Module | Responsabilité |
|--------|---------------|
| **store.js** | État global réactif (DMX, fixtures, scènes, links, VDs) |
| **api.js** | Communication WebSocket et REST avec ESP32 |
| **app.js** | Bootstrap application, orchestration |
| **delta-manager.js** | Batching et envoi optimisé des changements DMX |
| **dmx-mapper.js** | Mapping fixtures ↔ canaux DMX |
| **fader.js** | Classe Fader customisée (drag, touch) |
| **fixtures-manager.js** | Gestion CRUD fixtures |
| **fixtures-renderer.js** | Rendu fixtures et scènes dans la grille |
| **scenes-manager.js** | Gestion CRUD scènes, capture/rappel |
| **color-picker.js** | Sélecteur couleur HSV pour RGB/RGBW/RGBAW |
| **patch-manager.js** | Gestion visuelle patch DMX |
| **links-manager.js** | Gestion links, mapping paramètres |
| **virtual-dimmers-manager.js** | Gestion VDs, calcul multiplicateurs |
| **snapshots-manager.js** | Save/Load configurations globales |

### Communication Temps Réel (WebSocket)

**Endpoint** : `ws://poulpylights.local/ws` (port 80)

**Messages client → serveur** :
```json
{
  "type": "dmx_update",
  "channels": [
    {"ch": 1, "val": 255},
    {"ch": 2, "val": 128}
  ]
}

{
  "type": "recall_scene",
  "id": "scene_123456",
  "values": {"1": 255, "2": 128, ...},
  "fadeTime": 1000
}
```

**Messages serveur → client** :
```json
{
  "type": "dmx_state",
  "dmx": [0, 255, 128, ...]
}

{
  "type": "status",
  "connected": true,
  "fps": 44
}
```

### Stockage LittleFS (ESP32)

**Fichiers** :
- `/dmx/setup.json` : Configuration fixtures
- `/dmx/scenes.json` : Scènes sauvegardées
- `/dmx/links.json` : Configuration links
- `/dmx/virtualdimmers.json` : Configuration VDs
- `/dmx/snapshot1.json`, `/dmx/snapshot2.json`, `/dmx/snapshot3.json` : Snapshots
- `/dmx/fixtures/*.json` : Définitions types de fixtures

### Ordre de calcul DMX

Pour chaque canal DMX, le calcul final est :

```
1. Lecture valeur logique fixture (fixture.params[paramName])
2. Application des LINKS (synchronisation entre fixtures liées)
3. Application des VIRTUAL DIMMERS (multiplication en cascade)
4. Envoi valeur finale au DMX hardware
```

**Exemple complet** :
```
RGB1.Red = 200 (programmé)
  → Link avec RGB2 : RGB2.Red = 200 (copié)
  → VD1 (50%) affecte RGB1.Red et RGB2.Red
    → RGB1.Red DMX = 200 × 0.5 = 100
    → RGB2.Red DMX = 200 × 0.5 = 100
  → Valeurs logiques RGB1.Red et RGB2.Red restent à 200
```

---

## Workflow Typique

### Setup Initial

1. **Mode EDIT** activé
2. **Ajouter fixtures** via "Add Fixture"
   - Définir types et adresses DMX
3. **Vérifier patch** (onglet Patch)
   - Ajuster positions si collisions
4. **Tester faders** individuellement
5. **Créer Virtual Dimmers** si besoin (master intensité, etc.)

### Programmation

1. **Configurer Links** si nécessaire
   - Grouper fixtures similaires
2. **Assigner Virtual Dimmers** aux paramètres cibles
3. **Créer scènes** :
   - Ajuster faders + VDs pour chaque scène
   - Capturer avec "+"
   - Définir nom, couleur, fade time
4. **Tester rappels** de scènes

### Performance Live

1. Basculer en **Mode LIVE**
2. Interface épurée : faders + scènes
3. **Rappel de scènes** rapide (clic)
4. **Ajustements en temps réel** :
   - Faders de fixtures
   - Virtual Dimmers (intensité globale)
5. Si modification nécessaire : Retour **Mode EDIT**

### Sauvegarde Finale

1. **Snapshot embarqué** (slot 1, 2 ou 3)
   - Accessible sans ordinateur
2. Ou **Save File** (backup externe)
   - Transférable entre appareils

---

## Support Tactile (iPad / iPhone / Tablettes)

**Nouveauté v3.0.13** : L'interface est maintenant **entièrement optimisée pour le tactile**.

### Progressive Web App (PWA)

**Installation sur iOS** :
1. Ouvrir l'interface dans **Safari**
2. Appuyer sur le bouton **Partager** (icône ⬆️)
3. Sélectionner **"Sur l'écran d'accueil"**
4. ✅ L'application s'ouvre en **plein écran** sans les barres Safari

**Avantages du mode PWA** :
- ✅ Plein écran (pas de barre d'adresse)
- ✅ Icône dédiée sur l'écran d'accueil
- ✅ Safe areas respectées (iPhone X+)
- ✅ Fonctionnement hors ligne possible (avec cache)

### Interactions Tactiles Adaptées

**Détection automatique** : Le système détecte si vous utilisez un appareil tactile ou une souris et adapte les interactions automatiquement.

#### Faders et Contrôles Principaux
- **Tap** : Sélectionner un fader ou un bouton
- **Drag vertical** : Ajuster la valeur d'un fader
- **Pinch** : Zoom sur moniteur 2D (si supporté)

#### Scènes (onglet SCENES → sous-onglet Scenes)

**Sélection de channels** :
- **Tap court** sur un bouton channel : **Sélectionner/désélectionner** le channel
- **Drag vertical** sur un bouton channel : **Modifier la valeur** (haut = augmenter, bas = diminuer)
- ⚠️ Pas de multi-sélection sur tactile (par design)

**Comportement adaptatif** :
- Sur **tactile** : Le drag modifie la valeur (1 valeur DMX ≈ 4 pixels)
- Sur **desktop** : Le drag sélectionne plusieurs channels (comportement préservé)
- Sur **desktop** : Clic droit pour modifier la valeur

#### Sets (onglet SCENES → sous-onglets DESK1/DESK2)

**Sélection de fixtures/scènes** :
- **Tap court** : **Sélectionner/désélectionner** une fixture ou scène pour le desk
- **Pas de drag** : La sélection multiple par drag n'est pas disponible sur tactile
- ✅ Fonctionne pour les **fixtures** et les **scènes/séquences/sets**

**Différence desktop/tactile** :
- Sur **desktop** : Drag pour sélectionner plusieurs items à la fois
- Sur **tactile** : Tap uniquement (item par item)

#### Dossiers de Scènes

**Navigation** :
- **Tap sur le nom du dossier** : Déployer/replier le dossier
- **Tap sur une scène** : Sélectionner la scène (pas de multi-sélection)
- **Long press** : Non utilisé (pas de menu contextuel sur tactile)

**Réorganisation** :
- ⚠️ Le **drag & drop** de scènes vers dossiers n'est **pas disponible sur tactile** actuellement
- Utiliser un **ordinateur** pour réorganiser les dossiers si nécessaire
- Alternative : Éditer la scène et changer son dossier dans le modal

### Workflow Multi-Device Recommandé

**Configuration (Ordinateur)** :
1. Créer les fixtures sur **laptop/desktop**
2. Organiser les scènes en dossiers
3. Configurer les Sets (DESK1, DESK2)
4. **📤 PUSH** vers l'ESP32

**Performance Live (iPad/iPhone)** :
1. **🔄 SYNC** sur l'iPad/iPhone au démarrage
2. Basculer en **Mode LIVE**
3. ✅ Interface optimisée plein écran
4. ✅ Rappel de scènes par tap
5. ✅ Ajustement des faders en temps réel
6. ✅ Virtual Dimmers pour contrôle d'intensité globale

**Modifications rapides (Tactile)** :
- ✅ Créer/éditer des scènes possibles
- ✅ Modifier les valeurs des channels (drag vertical)
- ✅ Rappeler des scènes
- ⚠️ Réorganisation des dossiers limitée (préférer ordinateur)

### Limitations Tactiles Connues

| Fonctionnalité | Desktop | Tactile |
|----------------|---------|---------|
| Sélection de channels (scenes->scenes) | ✅ Clic + Drag | ✅ Tap uniquement |
| Modification valeur channel | ✅ Clic droit + Drag | ✅ Drag vertical |
| Multi-sélection de scènes | ✅ Ctrl+Clic, Shift+Clic | ❌ Non disponible |
| Drag & drop scènes → dossiers | ✅ Drag complet | ⚠️ Limité |
| Sélection fixtures/scènes (sets) | ✅ Tap + Drag | ✅ Tap uniquement |
| Color picker RGB | ✅ Clic | ✅ Tap |
| Moniteur 2D - Placement | ✅ Drag | ✅ Drag |
| Zoom Moniteur 2D | ✅ Scroll | ⚠️ Limité (pinch) |

**Note** : Toutes les fonctionnalités de **contrôle live** (faders, scènes, VDs) sont **100% fonctionnelles sur tactile**. Les limitations concernent uniquement l'organisation avancée (dossiers, multi-sélection).

---

## Raccourcis et Astuces

### Mode EDIT
- **Édition inline** : Cliquer sur le nom d'une fixture
- **Clic droit scène** : Suppression rapide
- **Update scène** : Bouton au-dessus du bouton principal (mode EDIT)

### Mode LIVE
- **Scènes uniquement** : Pas de boutons d'édition
- **Faders toujours accessibles**
- **Virtual Dimmers** visibles et fonctionnels

### Performances
- **WebSocket** : Latence <20ms pour DMX
- **Batching automatique** : Optimisation envois multiples
- **Update scènes** : Évite re-création complète

### Organisation
- **Nommer fixtures** : Utiliser noms descriptifs ("Frontaux", "Latéraux")
- **Couleur scènes** : Code couleur par type (rouge = ambiances, bleu = techniques)
- **Virtual Dimmers** : Nommer par fonction ("Master Intensité", "Rouge Global")

---

## Limitations et Notes

### Limites Techniques
- **512 canaux DMX** maximum (standard DMX512)
- **WebSocket** : 1 connexion simultanée recommandée
- **Mémoire ESP32** : ~50-100 fixtures selon complexité
- **Navigateurs supportés** : Chrome, Firefox, Safari, Edge (modernes)

### Compatibilité
- **Tactile** : Interface optimisée pour tablettes/smartphones
- **Souris** : Support complet desktop
- **Responsive** : Adaptation écran mobile (faders plus petits)

### Recommandations
- **Backup régulier** : Sauvegarder snapshots régulièrement
- **Nommage cohérent** : Facilite navigation
- **Test avant live** : Valider toutes scènes avant événement
- **Mode LIVE** : Utiliser exclusivement pendant performances

---

## Support et Dépannage

### Problèmes Courants

**Scènes ne rappellent pas** :
- Vérifier WebSocket connecté (indicateur vert)
- Vérifier fixtures existent toujours
- Recharger page

**Virtual Dimmers sans effet** :
- Vérifier cibles assignées (nombre > 0)
- Vérifier valeur VD > 0
- Vérifier cibles ont valeurs > 0

**Faders ne répondent pas** :
- Vérifier pas en mode édition Links/VD
- Vérifier WebSocket connecté
- Recharger page et réactiver contrôle web

**Patch ne valide pas** :
- Chercher segments rouges (collisions)
- Déplacer fixtures pour libérer espace
- Vérifier toutes fixtures dans univers 1-512

### Logs et Debug

**Console navigateur** (F12) :
- WebSocket status
- Erreurs JavaScript
- Logs de communication API

**Serial Monitor ESP32** :
- État WebSocket serveur
- Logs DMX hardware
- Erreurs système

---

## API Reference (Console DMX)

Voir [04-API.md](04-API.md) pour la documentation complète des endpoints REST et WebSocket.

**Principaux endpoints** :
- `GET /api/dmx/setup` : Configuration fixtures
- `POST /api/dmx/setup` : Sauvegarder setup
- `GET /api/dmx/scenes` : Liste scènes
- `POST /api/dmx/scenes` : Sauvegarder scènes
- `GET /api/dmx/links` : Configuration links
- `POST /api/dmx/links` : Sauvegarder links
- `GET /api/dmx/virtualdimmers` : Configuration VDs
- `POST /api/dmx/virtualdimmers` : Sauvegarder VDs
- `WS /ws` : Communication temps réel

---

## Évolutions Futures (Roadmap)

### Version 3.0.13 (Novembre 2025) ✅
- [x] **Dossiers pour scènes** (organisation hiérarchique)
- [x] **Synchronisation multi-device** (PUSH/SYNC entre laptop/iPad/iPhone)
- [x] **Support tactile complet** (iPad/iPhone optimisé)
- [x] **Progressive Web App** (mode plein écran iOS)
- [x] **Modal personnalisé export JSON** (compatible navigateur intégré)

### Version 3.1
- [ ] Timeline pour séquences automatiques
- [ ] Effets dynamiques (chase, fade, etc.)
- [ ] Import/export scènes individuelles (JSON par scène)
- [ ] Duplication de fixtures avec offset d'adresse
- [ ] Drag & drop scènes sur tactile (amélioration UX mobile)

### Version 3.2
- [ ] Groupes de fixtures (folders/tags)
- [ ] Macro-commandes personnalisées (scripts)
- [ ] Midi learn pour contrôleurs externes
- [ ] ArtNet input direct dans console (Art-Net → DMX Console)
- [ ] Presets de color palettes (sauvegarde couleurs RGB favorites)

### Version 4.0
- [ ] Multi-univers (> 512 canaux DMX)
- [ ] Support sACN (E1.31) streaming
- [ ] Interface 3D de visualisation (Three.js)
- [ ] Multi-utilisateurs simultanés (contrôle collaboratif)
- [ ] Mode Busking avancé (triggers, crossfade, layers)


