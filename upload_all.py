#!/usr/bin/env python3
"""
Upload complet: Firmware + LittleFS vers ESP32
Force un rechargement complet pour vider tous les caches
"""

import subprocess
import sys

def run_cmd(cmd, desc):
    print(f"\n{'='*60}")
    print(f"  {desc}")
    print('='*60)
    result = subprocess.run(cmd, shell=True)
    if result.returncode != 0:
        print(f"\n❌ ERREUR: {desc} a échoué")
        sys.exit(result.returncode)
    print(f"\n✅ OK: {desc} terminé")
    return True

print("""
╔════════════════════════════════════════════════════════════╗
║          UPLOAD COMPLET - PoulpyLights v3.0                ║
║      Firmware + LittleFS + Redémarrage ESP32               ║
╚════════════════════════════════════════════════════════════╝
""")

# 1. Upload Firmware
run_cmd("pio run -t upload", "Upload Firmware")

# 2. Upload LittleFS
run_cmd("pio run -t uploadfs", "Upload LittleFS")

print("""
╔════════════════════════════════════════════════════════════╗
║                  ✅ UPLOAD TERMINÉ                          ║
║                                                            ║
║  L'ESP32 va redémarrer et charger les nouveaux fichiers   ║
║  Attendez 10 secondes puis rechargez la page (Ctrl+F5)    ║
╚════════════════════════════════════════════════════════════╝
""")

