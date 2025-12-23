# Fichiers Locaux - Documentation

## Vue d'ensemble

Cette fonctionnalité permet de charger les fichiers statiques (JS, CSS, définitions de fixtures) depuis un dossier local sur votre ordinateur au lieu de l'ESP32, ce qui accélère considérablement le chargement de l'application.

## Génération du dossier PoulpyLights

### Méthode 1 : Automatique (recommandé)

Le script `build_and_upload.py` génère automatiquement le dossier `PoulpyLights` après chaque compilation de LittleFS.

### Méthode 2 : Manuelle

Exécutez manuellement le script :

```bash
python scripts/generate_local_files.py
```

Le dossier `PoulpyLights` sera créé dans le répertoire du projet avec la structure suivante :

```
PoulpyLights/
├── js/
│   ├── app.js
│   ├── api.js
│   ├── store.js
│   └── ... (tous les fichiers JS)
├── css/
│   ├── dmx-app.css
│   ├── dmx-faders.css
│   └── ... (tous les fichiers CSS)
├── dmx/
│   └── fixtures/
│       ├── dimmer.json
│       ├── rgb.json
│       ├── rgbw.json
│       └── rgbaw.json
├── logo.webp
├── manifest.webmanifest
├── style.css
└── README.md
```

## Installation sur votre ordinateur

1. Copiez le dossier `PoulpyLights` généré sur votre ordinateur (par exemple dans `Documents/PoulpyLights`)
2. Ouvrez l'application web PoulpyLights
3. Allez dans **Config** (bouton CONFIG)
4. Dans la section **"Fichiers locaux (dossier utilisateur)"**, cliquez sur **"📁 Sélectionner le dossier local"**
5. Sélectionnez le dossier `PoulpyLights` que vous avez copié
6. L'application va vérifier que le dossier est valide et activer le chargement local

## Fonctionnement

### Persistance

- Le dossier sélectionné est sauvegardé dans IndexedDB (stockage du navigateur)
- Vous n'avez besoin de sélectionner le dossier **qu'une seule fois**
- Le dossier sera automatiquement restauré lors des prochains chargements

### Ordre de chargement

1. **Fichiers locaux** : Si un dossier local est configuré, les fichiers sont chargés depuis ce dossier
2. **Fallback ESP32** : Si un fichier n'est pas trouvé localement, il est chargé depuis l'ESP32

### Fichiers concernés

**Chargés depuis le dossier local** (si configuré) :
- Tous les fichiers JavaScript (`.js`)
- Tous les fichiers CSS (`.css`)
- Les définitions de fixtures (`dmx/fixtures/*.json`)
- Logo et autres fichiers statiques

**Toujours chargés depuis l'ESP32** :
- Scènes (`scenes.json`)
- Setup (`setup.json`)
- Séquences (`sequences.json`)
- Sets (`sets.json`)
- Links (`links.json`)
- Virtual Dimmers (`virtualdimmers.json`)
- MIDI mappings (`midi.json`)
- Monitor 2D config (`monitor2d.json`)
- Custom Desks (`custom-desks.json`)

## Mise à jour

Après chaque compilation de LittleFS, exécutez à nouveau `generate_local_files.py` pour mettre à jour le dossier `PoulpyLights` avec les dernières versions des fichiers.

## Compatibilité

- **Chrome/Edge** : ✅ Support complet (File System Access API)
- **Firefox/Safari** : ❌ Non supporté (pas d'API File System Access)

Si votre navigateur ne supporte pas cette fonctionnalité, les fichiers seront chargés depuis l'ESP32 comme d'habitude.

## Réinitialisation

Pour désactiver les fichiers locaux et revenir au chargement depuis l'ESP32 :

1. Allez dans **Config**
2. Dans la section **"Fichiers locaux"**, cliquez sur **"🔄 Réinitialiser"**

## Dépannage

### Le dossier n'est pas reconnu

Vérifiez que le dossier contient bien :
- Un sous-dossier `js/` avec des fichiers JavaScript
- Un sous-dossier `css/` avec des fichiers CSS
- Un sous-dossier `dmx/fixtures/` avec des fichiers JSON

### Les fichiers ne se chargent pas

1. Vérifiez que le dossier a bien été sélectionné (message de confirmation)
2. Vérifiez la console du navigateur pour les erreurs
3. Essayez de réinitialiser et re-sélectionner le dossier

### Le dossier n'est pas restauré au redémarrage

Cela peut arriver si :
- Les permissions du navigateur ont été révoquées
- Le dossier a été déplacé ou supprimé
- Les données IndexedDB ont été effacées

Dans ce cas, re-sélectionnez simplement le dossier.

