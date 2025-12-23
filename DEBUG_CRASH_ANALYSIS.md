# Analyse du crash IntegerDivideByZero

## Problème
Crash `IntegerDivideByZero` dans `lfs_alloc` lors de la sauvegarde de fichiers JSON volumineux (séquences 25KB).

## Corrections appliquées
1. ✅ Supprimé les copies `String jsonData = webServer.arg("plain")` 
2. ✅ Utilisé `file.print(webServer.arg("plain"))` directement (comme version 60)
3. ✅ Retiré l'écriture par blocs de 512 bytes
4. ✅ Retiré les mutex et délais inutiles
5. ✅ Platform version: `espressif32` (6.10.0) comme version 60

## État actuel
- ✅ Scènes: fonctionne (14KB)
- ❌ Séquences: crash toujours (25KB)
- ✅ Virtual Dimmers: sauvegarde OK mais crash après
- ✅ Monitor 2D: sauvegarde OK mais crash après

## Hypothèses restantes

### 1. `webServer.arg("plain")` crée toujours une copie
Même en utilisant directement `file.print(webServer.arg("plain"))`, l'ESPAsyncWebServer peut créer une copie temporaire du body HTTP.

**Solution à tester**: Utiliser `webServer.streamFile()` ou accéder directement au buffer HTTP sans passer par `arg()`.

### 2. Fragmentation mémoire après plusieurs sauvegardes
Plusieurs sauvegardes successives (Virtual Dimmers → Monitor 2D → Sequences) fragmentent le heap.

**Solution à tester**: 
- Ajouter `yield()` entre les sauvegardes
- Forcer un `ESP.getFreeHeap()` et vérifier avant chaque écriture
- Utiliser `heap_caps_malloc()` pour allouer dans une région spécifique

### 3. Bug LittleFS avec fichiers > 20KB
LittleFS pourrait avoir un bug avec les fichiers volumineux sur ESP32-S3.

**Solution à tester**:
- Utiliser le mode chunked même pour les séquences
- Diviser l'écriture en plusieurs petits fichiers puis fusionner
- Utiliser SPIFFS temporairement pour tester

### 4. Conflit avec d'autres opérations
Le crash se produit **après** les sauvegardes, peut-être pendant le parsing JSON au chargement suivant.

**Solution à tester**:
- Ajouter des logs détaillés pour identifier l'opération exacte qui crashe
- Vérifier si le crash se produit pendant `file.close()` ou après

## Prochaines étapes

1. **Ajouter des logs très détaillés** dans toutes les fonctions de sauvegarde pour identifier l'opération exacte qui crashe
2. **Tester avec mode chunked** pour les séquences (même si < 32KB)
3. **Vérifier la fragmentation mémoire** avec `ESP.getFreeHeap()` avant/après chaque opération
4. **Comparer avec version 60** ligne par ligne pour trouver les différences subtiles

## Fichiers à modifier

- `src/web_interface.cpp`: `handleSaveDMXSequences()`, `handleSaveVirtualDimmers()`, `handleSaveDMXMonitor2D()`
- Ajouter logs détaillés et vérifications mémoire

