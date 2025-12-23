# Restauration - Suppression du mode local

## ✅ Fichiers restaurés (modifications du mode local annulées)

### Fichiers JavaScript/HTML :
- ✅ `data/js/api.js` - Supprimé : détection mode local, `isLocalMode`, `detectESP32URL()`, modifications de `getApiUrl()` et `getWebSocketUrl()`
- ✅ `data/js/store.js` - Supprimé : ajout de `isLocalhost` dans `USE_LOCAL_FILES`
- ✅ `data/index.html` - Supprimé : ajout de `index_isLocalhost`
- ✅ `data/dmx-console.html` - Supprimé : ajout de `isLocalhost`

### Fichiers C++ (ESP32) :
- ✅ `src/web_interface.cpp` - Supprimé : toutes les modifications CORS (`addCORSHeaders()`, `handleCORSPreflight()`, appels dans ~25 handlers)
- ✅ `src/web_interface.h` - Supprimé : déclaration de `addCORSHeaders()`

### Scripts :
- ✅ `scripts/generate_local_files.py` - Restauré à la version précédente

## 🗑️ Fichiers/dossiers supprimés (créés pour le mode local)

- ✅ `scripts/server.py` - Supprimé
- ✅ `scripts/start.bat`, `scripts/start.sh`, `scripts/start.command` - Supprimés
- ✅ `scripts/add_cors_to_all_handlers.py` - Supprimé
- ✅ `scripts/add_cors_to_handlers.py` - Supprimé
- ⚠️ `local_app/` - Dossier verrouillé (peut-être par le serveur Python), supprimer manuellement après arrêt du serveur

## ✅ Corrections de scrolling conservées

Toutes les corrections de scrolling sont **intactes** dans les fichiers CSS :

### `data/css/dmx-app.css` :
- ✅ Ligne 14 : `overscroll-behavior: contain;`
- ✅ Ligne 15 : `touch-action: manipulation;` (évite certains scrolls accidentels)
- ✅ Ligne 265 : `min-height: 0;` (permet au flex child de scroller correctement)

### `data/css/dmx-faders.css` :
- ✅ Ligne 56 : `touch-action: none;` (pour les faders)

## 📁 Fichiers conservés (non liés au mode local)

Ces fichiers ont été créés pour d'autres fonctionnalités et sont conservés :
- ✅ `data/config.html` - Page de configuration standalone (demande initiale)
- ✅ `data/js/config-validator.js` - Validateur de configuration général

## ⚠️ Note importante

Le dossier `local_app/` est verrouillé par un processus (probablement le serveur Python).
Pour le supprimer complètement :
1. Arrêter le serveur Python s'il est encore en cours d'exécution
2. Exécuter : `Remove-Item -Recurse -Force local_app`

## ✅ État final

Le projet est maintenant revenu à l'état d'avant l'implémentation du mode local, **tout en conservant toutes les corrections de scrolling**.

Tous les fichiers liés au mode local ont été supprimés ou restaurés, sauf le dossier `local_app/` qui nécessite un arrêt manuel du serveur Python.

