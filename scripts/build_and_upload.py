#!/usr/bin/env python3
"""
Script de build et upload automatique pour PoulpyLights
Compile émetteur (firmware + LittleFS) ET récepteur puis upload sur le serveur FTP
"""

import os
import sys
import subprocess
import datetime
from pathlib import Path

# Chemins des projets
EMITTER_DIR = Path(__file__).parent.parent  # poulpylights_v3.0
RECEIVER_DIR = EMITTER_DIR.parent / 'mrLEDTUBE-receiver'

def update_version_file():
    """Met à jour data/version.txt et src/build_version.h avec le timestamp actuel"""
    import subprocess
    # Utiliser le script update_version.py centralisé
    result = subprocess.run(
        ["python", "scripts/update_version.py"],
        cwd=EMITTER_DIR,
        capture_output=True,
        text=True
    )
    if result.returncode != 0:
        print(f"Erreur lors de la mise à jour des versions: {result.stderr}")
        sys.exit(1)
    
    # Lire le timestamp depuis version.txt
    version_file = EMITTER_DIR / 'data' / 'version.txt'
    with open(version_file, 'r') as f:
        timestamp = f.read().strip()
    
    return timestamp

def run_command(cmd, description, cwd=None):
    """Exécute une commande et affiche le résultat"""
    print(f"\n{'='*60}")
    print(f"  {description}")
    if cwd:
        print(f"  Dossier: {cwd}")
    print('='*60)
    
    try:
        result = subprocess.run(
            cmd,
            check=True,
            capture_output=False,
            shell=True,
            cwd=cwd
        )
        print(f"[OK] {description}")
        return True
    except subprocess.CalledProcessError as e:
        print(f"[ERREUR] {description} (code {e.returncode})")
        return False

def main():
    print("\n" + "="*60)
    print("  BUILD AND UPLOAD - PoulpyLights (Émetteur + Récepteur)")
    print("="*60)
    
    # Vérifier que le dossier récepteur existe
    if not RECEIVER_DIR.exists():
        print(f"ERREUR: Dossier récepteur introuvable: {RECEIVER_DIR}")
        sys.exit(1)
    
    # 1. Mettre à jour version.txt (émetteur)
    timestamp = update_version_file()
    
    # ==========================================
    # ÉMETTEUR (ESP32)
    # ==========================================
    print("\n" + "#"*60)
    print("  ÉMETTEUR (ESP32-S3)")
    print("#"*60)
    
    # 2. Compiler LittleFS émetteur
    if not run_command("pio run -t buildfs", "Compilation LittleFS émetteur", cwd=EMITTER_DIR):
        sys.exit(1)
    
    # 2.5. Générer le dossier PoulpyLights pour fichiers locaux
    if not run_command("python scripts/generate_local_files.py", "Génération dossier PoulpyLights", cwd=EMITTER_DIR):
        print("⚠️  Avertissement: Échec génération dossier PoulpyLights (non bloquant)")
    
    # 3. Compiler firmware émetteur
    if not run_command("pio run", "Compilation firmware émetteur", cwd=EMITTER_DIR):
        sys.exit(1)
    
    # ==========================================
    # RÉCEPTEUR (ESP8266)
    # ==========================================
    print("\n" + "#"*60)
    print("  RÉCEPTEUR (ESP8266 D1 Mini)")
    print("#"*60)
    
    # 4. Compiler firmware récepteur
    if not run_command("pio run", "Compilation firmware récepteur", cwd=RECEIVER_DIR):
        sys.exit(1)
    
    # ==========================================
    # UPLOAD
    # ==========================================
    print("\n" + "#"*60)
    print("  UPLOAD VERS SERVEUR OTA")
    print("#"*60)
    
    # 5. Upload vers le serveur OTA
    if not run_command("python scripts/upload_ota.py", "Upload OTA vers serveur", cwd=EMITTER_DIR):
        sys.exit(1)
    
    print("\n" + "="*60)
    print("  BUILD AND UPLOAD - TERMINÉ")
    print(f"  Version: {timestamp}")
    print("="*60 + "\n")
    
    print("Les fichiers sont maintenant disponibles sur le serveur OTA:")
    print("  - Émetteur: http://poulpylights.gaetanstreel.com/ota/last_firmware.bin")
    print("  - LittleFS: http://poulpylights.gaetanstreel.com/ota/last_littlefs.bin")
    print("  - Récepteur: http://poulpylights.gaetanstreel.com/receiver/firmware.bin")

if __name__ == '__main__':
    main()

