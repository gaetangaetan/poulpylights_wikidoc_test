# Règles de développement PoulpyLights

## ⚠️ RÈGLE CRITIQUE : Nouveaux fichiers JavaScript

**CHAQUE FOIS qu'un nouveau fichier `.js` est créé dans `data/js/`, il DOIT avoir sa route enregistrée dans `src/web_interface.cpp`.**

### Pattern à suivre :

```cpp
webServer.on("/js/nom-fichier.js", []() {
  File file = LittleFS.open("/js/nom-fichier.js", "r");
  if (file) {
    webServer.streamFile(file, "application/javascript");
    file.close();
  } else {
    webServer.send(404, "text/plain", "nom-fichier.js not found");
  }
});
```

### Emplacement dans `web_interface.cpp` :

La route doit être ajoutée dans la section dédiée aux fichiers JS (vers la ligne 250-480), après les autres routes JS et avant les routes CSS.

### Checklist avant commit :

- [ ] Le fichier `.js` existe dans `data/js/`
- [ ] La route est ajoutée dans `src/web_interface.cpp`
- [ ] Le firmware est compilé et testé
- [ ] LittleFS est compilé et uploadé

---

## Autres règles importantes

### Fichiers statiques

Tous les fichiers statiques (JS, CSS, images) doivent être dans le dossier `data/` pour être inclus dans LittleFS lors de la compilation.

### Compilation LittleFS

Après modification de fichiers dans `data/`, il faut recompiler LittleFS avec :
```bash
pio run -t buildfs
pio run -t uploadfs
```

### Compilation firmware

Après modification de fichiers dans `src/`, il faut recompiler le firmware avec :
```bash
pio run
pio run -t upload
```

