#!/usr/bin/env python3
"""
Script pour mettre à jour les versions avant chaque compilation
Peut être appelé depuis platformio.ini via un hook de build
"""

import datetime
import os
from pathlib import Path

# Déterminer le répertoire du projet (fonctionne dans les deux contextes)
try:
    # Si __file__ est disponible (exécution directe)
    PROJECT_DIR = Path(__file__).parent.parent
except NameError:
    # Sinon, utiliser le répertoire de travail actuel (hook PlatformIO)
    PROJECT_DIR = Path(os.getcwd())

timestamp = datetime.datetime.now().strftime('%Y-%m-%d_%H%M%S')

# Mettre à jour data/version.txt (pour LittleFS)
version_file = PROJECT_DIR / 'data' / 'version.txt'
with open(version_file, 'w') as f:
    f.write(timestamp)

# Mettre à jour src/build_version.h (pour firmware)
build_version_file = PROJECT_DIR / 'src' / 'build_version.h'
with open(build_version_file, 'w') as f:
    f.write("// Ce fichier est genere automatiquement par update_version.py\n")
    f.write("// Ne pas modifier manuellement !\n")
    f.write("#ifndef BUILD_VERSION_H\n")
    f.write("#define BUILD_VERSION_H\n\n")
    f.write(f'#define BUILD_VERSION_TIMESTAMP "{timestamp}"\n\n')
    f.write("#endif // BUILD_VERSION_H\n")

print(f"Version mise a jour: {timestamp}")

