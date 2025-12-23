# ⚠️ ROUTES WEB - RAPPEL IMPORTANT

## Chaque fois qu'un nouveau fichier .js est créé dans data/js/

**OBLIGATOIRE** : Ajouter la route correspondante dans `src/web_interface.cpp`

### Pattern à suivre :

```cpp
webServer.on("/js/nom-du-fichier.js", []() {
  File file = LittleFS.open("/js/nom-du-fichier.js", "r");
  if (file) {
    webServer.streamFile(file, "application/javascript");
    file.close();
  } else {
    webServer.send(404, "text/plain", "nom-du-fichier.js not found");
  }
});
```

### Emplacement dans web_interface.cpp

Ajouter la route dans la section des routes JavaScript, après les autres routes `/js/*.js` (vers la ligne 400-450).

### ⚠️ CETTE ÉTAPE EST CRITIQUE

Sans cette route, le fichier JavaScript ne sera **PAS accessible** par le navigateur et générera une erreur 404.

---

**Dernière route ajoutée** : `/js/debug.js` (2025-01-19)

