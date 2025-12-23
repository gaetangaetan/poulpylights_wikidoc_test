# Système de Menu - PoulpyLights v3.0

## Vue d'ensemble

Le système de menu permet de :
1. **Consulter l'aide des modes** : Liste des 7 modes disponibles avec descriptions détaillées
2. **Configurer le WiFi** : Voir les informations WiFi et changer de réseau

Tout se fait directement sur l'écran OLED, sans besoin de documentation externe.

## Contrôles

### Boutons physiques

| Bouton | GPIO | Fonction |
|--------|------|----------|
| BUTTON_1 | 4 | **MENU** - Entre/Sort du menu |
| BUTTON_2 | 5 | **UP** - Monte dans la liste |
| BUTTON_3 | 6 | **DOWN** - Descend dans la liste |
| BUTTON_4 | 7 | **ENTER** - Affiche détails du mode |

### Anti-rebond

Tous les boutons utilisent un système d'anti-rebond matériel avec :
- Pull-up interne activé (INPUT_PULLUP)
- Délai minimum de 50ms entre deux appuis
- Détection sur front descendant (appui = LOW)

## Navigation

### Entrée dans le menu

1. Appuyer sur **MENU** (BUTTON_1)
2. Le système affiche la liste des modes
3. Le mode actuel est présélectionné

### Liste des modes

```
=== AIDE MODES ===
[>] 0:0000 DMX->ESP
[ ] 1:0001 Web->DMX  
[ ] 2:0010 Web->2x
      v 3/7
```

**Actions disponibles :**
- **UP/DOWN** : Naviguer dans la liste (wrap autour : 6→0, 0→6)
- **ENTER** : Afficher les détails du mode sélectionné
- **MENU** : Sortir du menu et retourner à l'affichage normal

**Affichage :**
- 3 modes visibles simultanément
- Curseur `[>]` indique la sélection
- Indicateur de position en bas (ex: "v 3/7")
- Scroll automatique si sélection hors fenêtre

### Détails d'un mode

```
Mode 0: DMX->ESPNOW
Switches: 0000
---
Reception DMX512
filaire. Diffusion
sans-fil ESP-NOW.
^v Scroll
```

**Actions disponibles :**
- **UP/DOWN** : Scroll vertical si description > 3 lignes
- **ENTER** ou **MENU** : Retour à la liste

**Affichage :**
- Titre : "Mode X: Nom"
- Code switches : "0000" à "0110"
- Séparateur : "---"
- Description scrollable
- Indicateurs scroll : `^` (haut) / `v` (bas)

### Menu OTA Update

Depuis la liste des modes, appuyer sur **DOWN** plusieurs fois pour accéder au menu OTA Update.

```
=== OTA UPDATE ===

Appuyez ENTER
pour lister les
versions

>ENTER: Lister
```

**Actions disponibles :**
- **ENTER** : Télécharge la liste des versions disponibles sur le serveur OTA
- **MENU** : Retour à la liste des modes (navigation cyclique)
- **UP/DOWN** : Navigation dans la liste des versions (une fois chargée)

**Affichage :**
- Si WiFi non connecté : "WiFi: OFF"
- Pendant le chargement : "Verif. serveur..."
- Liste des versions : Affichage formaté (YYYYMMDD_HHMM)
- Sélection avec curseur `[>]`
- **ENTER** sur une version : Lance la mise à jour OTA

**Processus de mise à jour :**
1. Sélectionner une version dans la liste
2. Appuyer sur **ENTER**
3. Le système télécharge firmware + LittleFS
4. Application des mises à jour séquentiellement
5. Redémarrage automatique de l'ESP32

**Notes :**
- La liste des versions est téléchargée à chaque entrée dans le menu OTA
- Les versions sont triées par ordre chronologique (plus récente en premier)
- La mise à jour OTA met à jour **firmware ET LittleFS** simultanément
- L'ESP32 redémarre automatiquement après la mise à jour

### Menu WiFi Configuration

Depuis la liste des modes, appuyer sur **MENU** pour accéder à la configuration WiFi.

```
=== CONFIG WIFI ===

WiFi: mrVOOlpy
IP: 192.168.1.110
Signal: -45 dBm

>ENTER: Changer
```

**Actions disponibles :**
- **ENTER** : Lance le portail WiFiManager pour changer de réseau
- **MENU** : Sortir du menu (navigation cyclique → retour affichage normal)

**Informations affichées :**
- **Mode STA connecté** : SSID, IP locale, force du signal (dBm)
- **Mode STA déconnecté** : "WiFi: Non connecte" + "Mode: STA"
- **Mode AP** : "Mode: AP seulement" + "Pas de WiFi local"
- **WiFi désactivé** : "WiFi: Desactive" + "Mode incompatible"

**Changement de WiFi :**
1. Appuyer sur **ENTER** depuis le menu WiFi Config
2. Le système lance le portail captif "PoulpyLights-Setup"
3. Se connecter au réseau "PoulpyLights-Setup" avec un appareil mobile
4. Sélectionner le nouveau réseau WiFi
5. Entrer le mot de passe
6. Le système se reconnecte automatiquement
7. Les nouvelles informations s'affichent dans le menu

**Notes :**
- Le portail WiFiManager reste actif pendant **3 minutes**
- L'ancienne configuration est **effacée** lors du changement
- WiFiManager ne retient **qu'un seul réseau à la fois**
- Le menu reste affiché pour voir le résultat
- Compatible uniquement avec les modes utilisant WiFi STA (1, 2, 5, 6)

### Navigation cyclique

Le menu fonctionne en **boucle** avec le bouton MENU :

```
Affichage Normal
    ↓ [MENU]
Aide Modes (liste)
    ↓ [DOWN] (plusieurs fois)
Menu OTA Update
    ↓ [MENU]
Config WiFi
    ↓ [MENU]
Affichage Normal
    (boucle)
```

**Sortie rapide :**
- Depuis n'importe quelle page du menu, appuyer plusieurs fois sur **MENU** pour revenir à l'affichage normal

## États du système

### MENU_HIDDEN (Normal)

- Affichage standard : mode, WiFi, DMX
- Mise à jour temps réel des valeurs DMX
- Traitement des modes actif
- Attente appui MENU pour entrer dans l'aide

### MENU_LIST (Liste Aide)

- Affichage liste des 7 modes
- Navigation UP/DOWN active
- ENTER ouvre les détails
- MENU passe au menu WiFi Config
- **Traitement des modes suspendu**

### MENU_DETAILS (Détails Mode)

- Affichage description complète
- Scroll UP/DOWN si nécessaire
- MENU ou ENTER retourne à la liste
- **Traitement des modes suspendu**

### MENU_WIFI_CONFIG (Config WiFi)

- Affichage infos WiFi actuelles (compact)
- ENTER → Lance WiFiManager
- MENU → Navigation cyclique (retour affichage normal)
- **Traitement des modes suspendu**

## Informations des modes

### Mode 0 : DMX→ESPNOW
- **Switches** : 0000 (OFF, OFF, OFF, OFF)
- **Description** : Réception DMX512 filaire. Diffusion sans-fil vers récepteurs ESP-NOW. Évite câbles longs.

### Mode 1 : Web(WiFi)→DMX
- **Switches** : 0001 (OFF, OFF, OFF, ON)
- **Description** : Interface web sur WiFi local. Contrôle jusqu'à 16 canaux DMX depuis navigateur. Accès: poulpylights.local/console

### Mode 2 : Web(WiFi)→DMX+ESP
- **Switches** : 0010 (OFF, OFF, ON, OFF)
- **Description** : Interface web WiFi avec sortie hybride: DMX filaire + ESP-NOW sans-fil simultanés. Maximum flexibilité.

### Mode 3 : Web(AP)→DMX
- **Switches** : 0011 (OFF, OFF, ON, ON)
- **Description** : Crée un Access Point autonome. Interface web sans réseau WiFi existant. IP fixe: 192.168.4.1

### Mode 4 : Web(AP)→DMX+ESP
- **Switches** : 0100 (OFF, ON, OFF, OFF)
- **Description** : Access Point avec sortie hybride DMX + ESP-NOW. Installation isolée sans WiFi externe requis.

### Mode 5 : ArtNet→DMX
- **Switches** : 0101 (OFF, ON, OFF, ON)
- **Description** : Pont entre ArtNet (réseau) et DMX512 filaire. Compatible QLC+, MadMapper, Resolume, etc.

### Mode 6 : ArtNet→DMX+ESP
- **Switches** : 0110 (OFF, ON, ON, OFF)
- **Description** : ArtNet vers sortie hybride DMX + ESP-NOW. Pro: contrôle centralisé avec diffusion multi-zones.

## Architecture technique

### Fichiers

- **menu_manager.h** : Structures et déclarations
- **menu_manager.cpp** : Logique menu et affichage
- **display_manager.cpp** : Intégration affichage
- **main.cpp** : Appel updateMenuManager()

### Structures de données

```cpp
enum MenuState {
  MENU_HIDDEN,      // Affichage normal
  MENU_LIST,        // Liste des modes (aide)
  MENU_DETAILS,     // Détails d'un mode
  MENU_WIFI_CONFIG  // Configuration WiFi
};

struct ModeHelp {
  uint8_t modeNumber;
  const char* switchCode;
  const char* name;
  const char* description;
};
```

### Optimisation mémoire

- **PROGMEM** : Descriptions stockées en Flash (~1.5KB)
- **RAM utilisée** : ~50 bytes pour variables d'état
- **Pas d'allocation dynamique** : Utilise buffers statiques

### Sécurité

- Anti-rebond matériel (50ms)
- Protection contre réentrance
- Pas d'impact sur ESP-NOW/DMX en arrière-plan
- Retour automatique si timeout (optionnel)

## Intégration dans loop()

```cpp
void loop() {
  // 1. Traitement menu (priorité haute)
  updateMenuManager();
  
  // 2. Mode handlers (seulement si menu inactif)
  if (!isMenuActive()) {
    checkModeChange();
    switch(currentMode) { ... }
  }
  
  // 3. Mise à jour affichage (10Hz)
  if (millis() - lastDisplayUpdate > 100) {
    updateDisplay();  // Délègue au menu si actif
  }
}
```

## Performance

- **Temps réponse bouton** : < 50ms (anti-rebond)
- **Rafraîchissement OLED** : 10Hz (100ms)
- **Impact CPU** : Négligeable (~1% si menu inactif)
- **Latence ESP-NOW** : Non affectée (suspendu si menu actif)

## Limitations

- Maximum 7 modes documentés
- Descriptions limitées à ~250 caractères
- 3 lignes visibles simultanément
- Scroll manuel (pas automatique)

## Dépannage

### Menu ne s'ouvre pas

1. Vérifier connexion BUTTON_1 (GPIO 4)
2. Tester pull-up : devrait lire HIGH au repos
3. Vérifier Serial Monitor : "Entrée dans menu LISTE"

### Navigation ne fonctionne pas

1. Vérifier anti-rebond (attendre 50ms entre appuis)
2. Tester autres boutons (GPIO 5, 6, 7)
3. Vérifier Serial Monitor pour logs navigation

### Affichage corrompu

1. Vérifier connexions I2C (GPIO 8, 9)
2. Réinitialiser OLED (redémarrer ESP32)
3. Vérifier RAM disponible (Serial Monitor)

### Menu bloque le système

- **C'est normal** : Les modes handlers sont suspendus pendant navigation
- Pour reprendre : Sortir du menu avec MENU

## Évolutions futures

### Version 3.1
- [ ] Timeout automatique (30s inactivité)
- [ ] Sauvegarde dernière position
- [ ] Indicateur batterie (si ajoutée)

### Version 3.2
- [ ] Menus supplémentaires (Config, Stats, Debug)
- [ ] Navigation arborescente
- [ ] Raccourcis clavier (combinaisons)

### Version 4.0
- [ ] Écran tactile TFT
- [ ] Interface graphique complète
- [ ] Édition configuration in situ

