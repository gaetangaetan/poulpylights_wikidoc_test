# API Documentation - PoulpyLights v3.0

## Vue d'ensemble

L'interface web de PoulpyLights expose une API REST JSON pour contrôler le système. Toutes les API sont accessibles via HTTP sur le port 80.

## Base URL

### Mode WiFi Local (modes 1, 2, 5)
```
http://poulpylights.local
ou
http://192.168.x.x (IP dynamique)
```

### Mode Access Point (modes 3, 4)
```
http://192.168.4.1 (IP par défaut AP)
```

## Endpoints

### 1. GET /
**Description** : Page principale - Interface rubans LED

**Réponse** : HTML
```html
<!DOCTYPE html>
<html>...interface classique...</html>
```

---

### 2. GET /console
**Description** : Console DMX avancée avec 16 faders

**Réponse** : HTML
```html
<!DOCTYPE html>
<html>...console DMX...</html>
```

---

### 3. POST /api/dmx
**Description** : Contrôle et configuration DMX

#### Activer le contrôle web
```json
POST /api/dmx
Content-Type: application/json

{
  "command": "enable_web_control"
}
```

**Réponse** :
```json
{
  "status": "success"
}
```

#### Désactiver le contrôle web
```json
POST /api/dmx
Content-Type: application/json

{
  "command": "disable_web_control"
}
```

**Réponse** :
```json
{
  "status": "success"
}
```

#### Mettre à jour les valeurs DMX
```json
POST /api/dmx
Content-Type: application/json

{
  "command": "update_dmx_values",
  "data": "10010102800364FF"
}
```

**Format du champ `data`** :
- Format hexadécimal (string)
- Premier byte : nombre de canaux (ex: "10" = 16 canaux)
- Ensuite : paires channel/value (4 hex chars par paire)
  - 2 premiers chars : numéro du canal (01-FF)
  - 2 derniers chars : valeur (00-FF)

**Exemple décodé** :
```
"10" = 16 canaux
"0101" = Canal 1, valeur 1
"0280" = Canal 2, valeur 128  
"0364" = Canal 3, valeur 100
"64FF" = Canal 100, valeur 255
```

**Réponse** :
```json
{
  "status": "success"
}
```

**Codes d'erreur** :
```json
{
  "error": "No data"          // Pas de body
}
{
  "error": "Invalid JSON"     // JSON malformé
}
{
  "error": "Data too short"   // data < 2 caractères
}
```

---

### 4. POST /api/config
**Description** : Configuration du système (en particulier l'offset DMX → ESP-NOW)

**Request** :
```json
POST /api/config
Content-Type: application/json

{
  "dmxOffset": 100  // (optionnel) Valeur entre 0 et 511
}
```

**Réponse** :
```json
{
  "status": "success",
  "dmxOffset": 100
}
```

> Le champ `dmxOffset` peut être omis pour ne pas modifier la configuration. La réponse contient toujours la valeur appliquée.

### 5. GET /api/config
**Description** : Retourne le décalage DMX → ESP-NOW actuellement actif.

**Request** :
```
GET /api/config
```

**Réponse** :
```json
{
  "status": "success",
  "dmxOffset": 100
}
```

---

### 6. GET /api/status
**Description** : État actuel du système

**Request** :
```
GET /api/status
```

**Réponse** :
```json
{
  "mode": 1,
  "modeName": "Web(WiFi)->DMX",
  "webControl": true,
  "memory": 245678,
  "wifi": "Connected",
  "ip": "192.168.0.110"
}
```

**Champs** :
- `mode` (number) : Numéro du mode actuel (0-5)
- `modeName` (string) : Nom descriptif du mode
- `webControl` (boolean) : État du contrôle web DMX
- `memory` (number) : Mémoire libre en bytes
- `wifi` (string) : État WiFi ("Connected", "AP Mode", "Disconnected")
- `ip` (string) : Adresse IP actuelle

---

### 7. GET /style.css
**Description** : Feuille de style CSS partagée

**Réponse** : CSS
```css
/* Styles pour les interfaces web */
```

---

### 8. GET /script.js
**Description** : Script JavaScript interface principale

**Réponse** : JavaScript
```javascript
// Code interface rubans LED
```

---

### 9. GET /console.js
**Description** : Script JavaScript console DMX (legacy)

**Réponse** : JavaScript
```javascript
// Code console DMX
```

---

## API Console DMX Avancée

### 10. GET /dmx-console
**Description** : Console DMX avancée (interface complète)

**Réponse** : HTML
```html
<!DOCTYPE html>
<html>...console DMX professionnelle...</html>
```

---

### 11. GET /api/dmx/setup
**Description** : Récupérer la configuration des fixtures

**Request** :
```
GET /api/dmx/setup
```

**Réponse** :
```json
{
  "version": "1.0",
  "fixtures": [
    {
      "id": "fixture_123456",
      "type": "rgb",
      "name": "RGB #1",
      "startAddress": 1,
      "channelCount": 3,
      "params": {
        "red": 255,
        "green": 128,
        "blue": 0
      }
    }
  ],
  "universeSize": 512
}
```

---

### 12. POST /api/dmx/setup
**Description** : Sauvegarder la configuration des fixtures

**Request** :
```json
POST /api/dmx/setup
Content-Type: application/json

{
  "version": "1.0",
  "fixtures": [...],
  "universeSize": 512
}
```

**Réponse** :
```json
{
  "ok": true
}
```

---

### 13. GET /api/dmx/scenes
**Description** : Récupérer toutes les scènes sauvegardées

**Request** :
```
GET /api/dmx/scenes
```

**Réponse** :
```json
{
  "version": "1.0",
  "scenes": [
    {
      "id": "scene_123456",
      "name": "Rouge Ambiance",
      "color": "#ff0000",
      "fadeTime": 1000,
      "fixtureStates": {
        "fixture_1": {
          "red": 255,
          "green": 0,
          "blue": 0
        }
      },
      "links": [...],
      "virtualDimmers": [...]
    }
  ]
}
```

---

### 14. POST /api/dmx/scenes
**Description** : Sauvegarder les scènes

**Request** :
```json
POST /api/dmx/scenes
Content-Type: application/json

{
  "version": "1.0",
  "scenes": [...]
}
```

**Réponse** :
```json
{
  "ok": true
}
```

---

### 15. GET /api/dmx/links
**Description** : Récupérer la configuration des links

**Request** :
```
GET /api/dmx/links
```

**Réponse** :
```json
[
  {
    "id": "link_123456",
    "baseType": "rgb",
    "fixtures": [
      {
        "fixtureId": "fixture_1",
        "paramMapping": {
          "red": "red",
          "green": "green",
          "blue": "blue"
        }
      }
    ]
  }
]
```

---

### 16. POST /api/dmx/links
**Description** : Sauvegarder la configuration des links

**Request** :
```json
POST /api/dmx/links
Content-Type: application/json

[...]
```

**Réponse** :
```json
{
  "ok": true
}
```

---

### 17. GET /api/dmx/virtualdimmers
**Description** : Récupérer la configuration des virtual dimmers

**Request** :
```
GET /api/dmx/virtualdimmers
```

**Réponse** :
```json
[
  {
    "id": "vd_123456",
    "name": "Master Intensité",
    "value": 255,
    "vdTargets": [
      {
        "type": "fixture",
        "fixtureId": "fixture_1",
        "param": "dimmer"
      }
    ]
  }
]
```

---

### 18. POST /api/dmx/virtualdimmers
**Description** : Sauvegarder la configuration des virtual dimmers

**Request** :
```json
POST /api/dmx/virtualdimmers
Content-Type: application/json

[...]
```

**Réponse** :
```json
{
  "ok": true
}
```

---

### 19. GET /api/dmx/fixtureTypes
**Description** : Liste des types de fixtures disponibles

**Request** :
```
GET /api/dmx/fixtureTypes
```

**Réponse** :
```json
[
  {
    "name": "Dimmer",
    "filename": "dimmer.json"
  },
  {
    "name": "RGB",
    "filename": "rgb.json"
  },
  {
    "name": "RGBW",
    "filename": "rgbw.json"
  }
]
```

---

### 20. GET /api/dmx/fixtures/:type
**Description** : Définition d'un type de fixture spécifique

**Request** :
```
GET /api/dmx/fixtures/rgb
```

**Réponse** :
```json
{
  "name": "RGB",
  "channelCount": 3,
  "channels": [
    {
      "name": "red",
      "index": 0,
      "default": 0,
      "colorClass": "color-red"
    },
    {
      "name": "green",
      "index": 1,
      "default": 0,
      "colorClass": "color-green"
    },
    {
      "name": "blue",
      "index": 2,
      "default": 0,
      "colorClass": "color-blue"
    }
  ]
}
```

---

### 21. WebSocket /ws
**Description** : Communication temps réel bidirectionnelle

**Connexion** :
```javascript
const ws = new WebSocket('ws://poulpylights.local/ws');
```

**Messages Client → Serveur** :

#### Update DMX
```json
{
  "type": "dmx_update",
  "channels": [
    {"ch": 1, "val": 255},
    {"ch": 2, "val": 128}
  ]
}
```

#### Rappel de scène
```json
{
  "type": "recall_scene",
  "id": "scene_123456",
  "values": {
    "1": 255,
    "2": 128,
    "3": 64
  },
  "fadeTime": 1000
}
```

**Messages Serveur → Client** :

#### État DMX complet
```json
{
  "type": "dmx_state",
  "dmx": [0, 255, 128, 64, ...]
}
```

#### Status connexion
```json
{
  "type": "status",
  "connected": true,
  "fps": 44
}
```

---

## Exemples d'utilisation

### JavaScript (Frontend)

#### Activer le contrôle DMX
```javascript
async function enableDMXControl() {
  const response = await fetch('/api/dmx', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      command: 'enable_web_control'
    })
  });
  
  const data = await response.json();
  console.log(data); // {status: "success"}
}
```

#### Envoyer valeurs DMX
```javascript
async function updateDMXChannels(channels) {
  // channels = [{ch: 1, val: 255}, {ch: 2, val: 128}, ...]
  
  let hexData = channels.length.toString(16).padStart(2, '0');
  
  for (const {ch, val} of channels) {
    hexData += ch.toString(16).padStart(2, '0');
    hexData += val.toString(16).padStart(2, '0');
  }
  
  const response = await fetch('/api/dmx', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      command: 'update_dmx_values',
      data: hexData
    })
  });
  
  return await response.json();
}

// Exemple d'utilisation
updateDMXChannels([
  {ch: 1, val: 255},
  {ch: 2, val: 128},
  {ch: 3, val: 64}
]);
```

#### Récupérer le statut
```javascript
async function getStatus() {
  const response = await fetch('/api/status');
  const status = await response.json();
  
  console.log(`Mode: ${status.modeName}`);
  console.log(`IP: ${status.ip}`);
  console.log(`Mémoire: ${status.memory} bytes`);
}
```

### Python (externe)

#### Contrôle depuis Python
```python
import requests
import json

BASE_URL = "http://poulpylights.local"

def enable_web_control():
    response = requests.post(
        f"{BASE_URL}/api/dmx",
        json={"command": "enable_web_control"}
    )
    return response.json()

def set_dmx_channel(channel, value):
    # Envoyer un seul canal
    hex_data = f"01{channel:02x}{value:02x}"
    response = requests.post(
        f"{BASE_URL}/api/dmx",
        json={
            "command": "update_dmx_values",
            "data": hex_data
        }
    )
    return response.json()

def get_status():
    response = requests.get(f"{BASE_URL}/api/status")
    return response.json()

# Utilisation
enable_web_control()
set_dmx_channel(1, 255)  # Canal 1 à 100%
status = get_status()
print(f"Mode actuel: {status['modeName']}")
```

### cURL (ligne de commande)

#### Activer contrôle web
```bash
curl -X POST http://poulpylights.local/api/dmx \
  -H "Content-Type: application/json" \
  -d '{"command":"enable_web_control"}'
```

#### Envoyer valeurs DMX
```bash
# Canaux 1=255, 2=128, 3=64
curl -X POST http://poulpylights.local/api/dmx \
  -H "Content-Type: application/json" \
  -d '{"command":"update_dmx_values","data":"0301FF028003 40"}'
```

#### Récupérer statut
```bash
curl http://poulpylights.local/api/status
```

---

## Limitations et notes

### Taux de rafraîchissement
- **Recommandé** : Max 50 requêtes/seconde pour update_dmx_values
- **Performance** : Le système peut gérer ~20ms entre updates

### Taille des données
- **Maximum canaux par requête** : 255 (limite hex byte count)
- **Recommandé** : 16-32 canaux par requête pour performance optimale

### Timeout
- **Connexion** : 5 secondes
- **Requête** : 10 secondes

### CORS
- **Non implémenté** : L'API n'est accessible que depuis la même origine
- **Solution** : Utiliser un proxy ou ajouter headers CORS si accès externe requis

### Sécurité
⚠️ **Pas d'authentification** : L'API est ouverte à tous sur le réseau
⚠️ **Pas de HTTPS** : Communications en clair
⚠️ **Production** : Implémenter auth + HTTPS si exposition internet

---

## API OTA (Over-The-Air Updates)

### `GET /api/version`
Récupère les versions firmware et LittleFS installées.

**Réponse** :
```json
{
  "firmware": "20251103_020204",
  "littlefs": "20251103_020204"
}
```

**Format de version** : `YYYYMMDD_HHMM` (timestamp sans tirets ni secondes)

**Exemple** :
```bash
curl http://poulpylights.local/api/version
```

---

### `GET /api/ota/list`
Récupère la liste des versions disponibles sur le serveur OTA.

**Réponse** :
```json
{
  "status": "ok",
  "versions": [
    "2025-11-03_020204",
    "2025-11-03_014653",
    "2025-11-03_014422"
  ]
}
```

**Format de version** : `YYYY-MM-DD_HHMMSS` (timestamp complet)

**Erreurs possibles** :
- `503` : WiFi non connecté
- `500` : Erreur communication serveur ou parsing JSON

**Exemple** :
```bash
curl http://poulpylights.local/api/ota/list
```

**Note** : Le buffer JSON est dynamique (4KB-16KB) pour gérer les listes importantes.

---

### `POST /api/ota/update`
Lance une mise à jour OTA (firmware + LittleFS).

**Corps de requête** :
```json
{
  "token": "PoulpyOTA_2024_SecureKey_123456",
  "version": "2025-11-03_020204"
}
```

**Réponse** :
```json
{
  "status": "ok",
  "message": "Mise à jour OTA démarrée",
  "version": "2025-11-03_020204"
}
```

**Comportement** :
1. Télécharge le firmware depuis le serveur OTA
2. Télécharge LittleFS depuis le serveur OTA
3. Applique les mises à jour séquentiellement
4. Redémarre automatiquement l'ESP32

**Erreurs possibles** :
- `503` : WiFi non connecté
- `401` : Token invalide
- `400` : Version non spécifiée ou JSON invalide

**Exemple** :
```bash
curl -X POST http://poulpylights.local/api/ota/update \
  -H "Content-Type: application/json" \
  -d '{"token":"PoulpyOTA_2024_SecureKey_123456","version":"2025-11-03_020204"}'
```

**Note** : L'ESP32 redémarre après la mise à jour, donc la connexion HTTP sera interrompue.

---

### `POST /api/ota/delete`
Supprime une version firmware du serveur OTA.

**Corps de requête** :
```json
{
  "token": "PoulpyOTA_2024_SecureKey_123456",
  "version": "2025-11-03_014422"
}
```

**Réponse** :
```json
{
  "status": "ok",
  "message": "Version supprimée avec succès"
}
```

**Erreurs possibles** :
- `503` : WiFi non connecté
- `401` : Token invalide
- `400` : Version non spécifiée ou version actuelle (impossible de supprimer)
- `500` : Erreur communication serveur

**Exemple** :
```bash
curl -X POST http://poulpylights.local/api/ota/delete \
  -H "Content-Type: application/json" \
  -d '{"token":"PoulpyOTA_2024_SecureKey_123456","version":"2025-11-03_014422"}'
```

**Sécurité** : Impossible de supprimer la version actuellement installée.

---

## Évolutions futures possibles

### V3.1 (planifié)
- [ ] API pour sauvegarder/charger presets DMX
- [ ] WebSocket pour push temps réel des valeurs
- [ ] API pour scan récepteurs ESP-NOW

### V3.2 (implémenté)
- ✅ **API OTA update** : Mise à jour firmware et LittleFS via WiFi
- ✅ **API version** : Récupération des versions installées
- ✅ **API OTA list** : Liste des versions disponibles sur le serveur
- ✅ **API OTA delete** : Suppression de versions obsolètes

### V3.3 (idées)
- [ ] Authentification basique (login/password)
- [ ] API pour configuration avancée EEPROM
- [ ] Support HTTPS/TLS

