#!/usr/bin/env python3
"""
Script pour générer le dossier PoulpyLights avec les fichiers statiques
à copier sur l'ordinateur pour accélérer le chargement
"""

import os
import shutil
from pathlib import Path

# Chemins
PROJECT_DIR = Path(__file__).parent.parent
DATA_DIR = PROJECT_DIR / 'data'
OUTPUT_DIR = PROJECT_DIR / 'PoulpyLights'

# Fichiers statiques à copier (non édités par l'utilisateur)
STATIC_FILES = {
    # JavaScript
    'js/': [
        'app.js', 'api.js', 'store.js', 'debug.js',
        'delta-manager.js', 'dmx-mapper.js', 'fader.js',
        'fixture-types-manager.js', 'fixtures-manager.js',
        'fixtures-renderer.js', 'keyboard-shortcuts.js',
        'links-manager.js', 'local-files-manager.js', 'midi-manager.js', 'monitor2d-manager.js',
        'patch-manager.js', 'qlc-importer.js', 'scenes-manager.js',
        'scenes-page.js', 'sequences-manager.js', 'snapshots-manager.js',
        'virtual-dimmers-manager.js', 'color-picker.js',
        'custom-desks-manager.js', 'canvas-editor.js'
    ],
    # CSS
    'css/': [
        'dmx-app.css', 'dmx-canvas-editor.css', 'dmx-colorpicker.css',
        'dmx-custom-desks.css', 'dmx-faders.css', 'dmx-links.css',
        'dmx-modals.css', 'dmx-monitor2d.css', 'dmx-patch.css',
        'dmx-scenes-matrix.css', 'dmx-scenes.css', 'dmx-scenes2.css'
    ],
    # Définitions de fixtures
    'dmx/fixtures/': [
        'dimmer.json', 'rgb.json', 'rgbw.json', 'rgbaw.json'
    ],
    # Autres fichiers statiques
    '': [
        'logo.webp', 'manifest.webmanifest', 'style.css'
    ]
}

def generate_local_files():
    """Génère le dossier PoulpyLights avec les fichiers statiques"""
    print("\n" + "="*60)
    print("  GÉNÉRATION DOSSIER POULPYLIGHTS")
    print("="*60)
    
    # Supprimer l'ancien dossier s'il existe
    if OUTPUT_DIR.exists():
        print(f"Suppression de l'ancien dossier: {OUTPUT_DIR}")
        shutil.rmtree(OUTPUT_DIR)
    
    # Créer le dossier de base
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Création du dossier: {OUTPUT_DIR}")
    
    # Copier les fichiers
    total_files = 0
    for subdir, files in STATIC_FILES.items():
        # Créer le sous-dossier si nécessaire
        if subdir:
            target_dir = OUTPUT_DIR / subdir.rstrip('/')
            target_dir.mkdir(parents=True, exist_ok=True)
        else:
            target_dir = OUTPUT_DIR
        
        # Copier chaque fichier
        for filename in files:
            source_file = DATA_DIR / subdir.rstrip('/') / filename if subdir else DATA_DIR / filename
            target_file = target_dir / filename
            
            if source_file.exists():
                shutil.copy2(source_file, target_file)
                print(f"  ✅ {subdir}{filename}")
                total_files += 1
            else:
                print(f"  ⚠️  Fichier non trouvé: {source_file}")
    
    # Créer un fichier README
    readme_content = """# PoulpyLights - Fichiers Locaux

Ce dossier contient les fichiers statiques de PoulpyLights pour accélérer le chargement.

## Utilisation

1. Placez ce dossier où vous voulez sur votre ordinateur
2. Dans l'application web, allez dans Config > Fichiers Locaux
3. Cliquez sur "Sélectionner le dossier local" et choisissez ce dossier
4. Les fichiers seront chargés depuis ce dossier au lieu de l'ESP32

## Mise à jour

Après chaque compilation de LittleFS, exécutez le script `generate_local_files.py` 
pour mettre à jour ce dossier avec les dernières versions des fichiers.

## Structure

- js/ : Fichiers JavaScript
- css/ : Fichiers CSS
- dmx/fixtures/ : Définitions de fixtures
- logo.webp, manifest.webmanifest, style.css : Autres fichiers statiques

Les fichiers de configuration (scenes.json, setup.json, etc.) restent sur l'ESP32.
"""
    
    readme_file = OUTPUT_DIR / 'README.md'
    with open(readme_file, 'w', encoding='utf-8') as f:
        f.write(readme_content)
    print(f"  ✅ README.md")
    
    print(f"\n✅ {total_files} fichiers copiés dans {OUTPUT_DIR}")
    print(f"\nVous pouvez maintenant copier ce dossier sur votre ordinateur.")
    print(f"Chemin recommandé: Documents/PoulpyLights")

if __name__ == '__main__':
    generate_local_files()

