#!/usr/bin/env python3
"""
Script d'upload OTA pour PoulpyLights
Upload firmware émetteur + LittleFS + firmware récepteur vers FTP
"""

import os
import sys
import datetime
import ftplib
import hashlib
import json
import shutil
from pathlib import Path
from dotenv import load_dotenv

# Charger les variables d'environnement
load_dotenv()

# Configuration depuis .env
FTP_HOST = os.getenv('FTP_HOST')
FTP_USER = os.getenv('FTP_USER')
FTP_PASS = os.getenv('FTP_PASS')
FTP_PATH = os.getenv('FTP_PATH', '/public_html/poulpylights/ota/versions/')
STATIC_FTP_PATH = os.getenv('STATIC_FTP_PATH', '/public_html/poulpylights.gaetanstreel.com/data/')
RECEIVER_FTP_PATH = os.getenv('RECEIVER_FTP_PATH', '/public_html/poulpylights.gaetanstreel.com/receiver/')
OTA_TOKEN = os.getenv('OTA_TOKEN')

# Vérifier que les variables sont définies
if not all([FTP_HOST, FTP_USER, FTP_PASS, OTA_TOKEN]):
    print("ERREUR: Variables d'environnement manquantes dans .env")
    print("   Requis: FTP_HOST, FTP_USER, FTP_PASS, OTA_TOKEN")
    sys.exit(1)

# Chemins des fichiers compilés - Émetteur (ESP32)
SCRIPT_DIR = Path(__file__).parent
PROJECT_DIR = SCRIPT_DIR.parent
BUILD_DIR = PROJECT_DIR / '.pio' / 'build' / 'esp32-s3-devkitc-1'
FIRMWARE_BIN = BUILD_DIR / 'firmware.bin'
LITTLEFS_BIN = BUILD_DIR / 'littlefs.bin'

# Chemins des fichiers compilés - Récepteur (ESP8266)
RECEIVER_DIR = PROJECT_DIR.parent / 'mrLEDTUBE-receiver'
RECEIVER_BUILD_DIR = RECEIVER_DIR / '.pio' / 'build' / 'd1_mini'
RECEIVER_FIRMWARE_BIN = RECEIVER_BUILD_DIR / 'firmware.bin'

# Chemins pour le webinstaller
WEBINSTALLER_DIR = PROJECT_DIR / 'webinstaller'
# Chemin FTP pour le webinstaller (créé manuellement sur le serveur)
WEBINSTALLER_FTP_PATH = os.getenv('WEBINSTALLER_FTP_PATH', '/customers/3/3/2/gaetanstreel.com/httpd.www/poulpylights/install')

# Fichiers du build pour webinstaller (ESP32-S3)
BOOTLOADER_BIN = BUILD_DIR / 'bootloader.bin'
PARTITIONS_BIN = BUILD_DIR / 'partitions.bin'
# boot_app0.bin : utiliser la copie locale dans webinstaller/ si elle existe
# Sinon, chercher dans le framework PlatformIO
BOOT_APP0_LOCAL = PROJECT_DIR / 'webinstaller' / 'boot_app0.bin'
PLATFORMIO_HOME = Path.home() / '.platformio'
BOOT_APP0_FRAMEWORK = PLATFORMIO_HOME / 'packages' / 'framework-arduinoespressif32' / 'tools' / 'partitions' / 'boot_app0.bin'
BOOT_APP0_BIN = BOOT_APP0_LOCAL if BOOT_APP0_LOCAL.exists() else BOOT_APP0_FRAMEWORK

def get_timestamp():
    """Lit le timestamp depuis data/version.txt ou le génère si le fichier n'existe pas"""
    version_file = Path('data') / 'version.txt'
    if version_file.exists():
        try:
            with open(version_file, 'r') as f:
                timestamp = f.read().strip()
            if timestamp:
                print(f"Timestamp lu depuis version.txt: {timestamp}")
                return timestamp
        except Exception as e:
            print(f"Attention: impossible de lire version.txt: {e}")
    
    # Fallback: générer un nouveau timestamp
    now = datetime.datetime.now()
    timestamp = now.strftime('%Y-%m-%d_%H%M%S')
    print(f"Timestamp genere: {timestamp}")
    return timestamp

def calculate_md5(filepath):
    """Calcule le MD5 d'un fichier"""
    md5_hash = hashlib.md5()
    with open(filepath, 'rb') as f:
        for chunk in iter(lambda: f.read(4096), b''):
            md5_hash.update(chunk)
    return md5_hash.hexdigest()

def upload_file(ftp, local_path, remote_name):
    """Upload un fichier vers FTP"""
    try:
        print(f">> Upload: {local_path.name} -> {remote_name}")
        with open(local_path, 'rb') as f:
            ftp.storbinary(f'STOR {remote_name}', f)
        print(f"OK: Upload reussi - {remote_name}")
        return True
    except Exception as e:
        print(f"ERREUR upload {remote_name}: {e}")
        return False

def update_versions_json(ftp, timestamp, firmware_md5, littlefs_md5):
    """Met à jour le fichier versions.json sur le FTP"""
    try:
        # Télécharger le JSON actuel s'il existe
        versions = {'firmware': [], 'littlefs': [], 'last_updated': int(datetime.datetime.now().timestamp())}
        
        try:
            temp_file = Path('temp_versions.json')
            with open(temp_file, 'wb') as f:
                ftp.retrbinary('RETR versions.json', f.write)
            
            with open(temp_file, 'r') as f:
                versions = json.load(f)
            temp_file.unlink()
        except:
            # Le fichier n'existe pas encore, on continue
            pass
        
        # Ajouter les nouvelles versions
        firmware_info = {
            'filename': f'firmware_{timestamp}.bin',
            'size': FIRMWARE_BIN.stat().st_size,
            'modified': int(datetime.datetime.now().timestamp()),
            'md5': firmware_md5
        }
        
        littlefs_info = {
            'filename': f'littlefs_{timestamp}.bin',
            'size': LITTLEFS_BIN.stat().st_size,
            'modified': int(datetime.datetime.now().timestamp()),
            'md5': littlefs_md5
        }
        
        # Ajouter en premier (plus récent)
        versions['firmware'].insert(0, firmware_info)
        versions['littlefs'].insert(0, littlefs_info)
        
        # Limiter à 10 versions
        versions['firmware'] = versions['firmware'][:10]
        versions['littlefs'] = versions['littlefs'][:10]
        
        # Upload le nouveau JSON
        temp_json = Path('temp_versions.json')
        with open(temp_json, 'w') as f:
            json.dump(versions, f, indent=2)
        
        with open(temp_json, 'rb') as f:
            ftp.storbinary('STOR versions.json', f)
        
        temp_json.unlink()
        print("OK: versions.json mis a jour")
        return True
        
    except Exception as e:
        print(f"ERREUR mise a jour versions.json: {e}")
        return False

def upload_data_folder(ftp):
    """Upload tout le dossier data/ vers le serveur web"""
    data_dir = Path('data')
    if not data_dir.exists():
        print(f"ERREUR: Repertoire data/ introuvable")
        return False
    
    try:
        # Aller dans le répertoire de destination
        print(f"\n>> Upload du dossier data/ vers {STATIC_FTP_PATH}")
        
        # Créer le répertoire si nécessaire
        try:
            ftp.cwd(STATIC_FTP_PATH)
        except:
            parts = STATIC_FTP_PATH.strip('/').split('/')
            ftp.cwd('/')
            for part in parts:
                if part:  # Ignorer les parties vides
                    try:
                        ftp.cwd(part)
                    except:
                        ftp.mkd(part)
                        ftp.cwd(part)
        
        uploaded_count = 0
        
        # Parcourir tous les fichiers du dossier data/
        for file_path in data_dir.rglob('*'):
            if file_path.is_file():
                # Construire le chemin relatif
                relative_path = file_path.relative_to(data_dir)
                remote_path = str(relative_path).replace('\\', '/')
                
                # Créer les sous-répertoires si nécessaire
                remote_dir = '/'.join(remote_path.split('/')[:-1])
                if remote_dir:
                    # Sauvegarder le répertoire courant
                    original_dir = ftp.pwd()
                    
                    # Créer et naviguer dans les sous-répertoires
                    parts = remote_dir.split('/')
                    for part in parts:
                        try:
                            ftp.cwd(part)
                        except:
                            try:
                                ftp.mkd(part)
                                ftp.cwd(part)
                            except Exception as e:
                                print(f"Erreur creation repertoire {part}: {e}")
                    
                    # Retourner au répertoire de base
                    ftp.cwd(original_dir)
                
                # Upload le fichier
                try:
                    # Naviguer vers le répertoire du fichier
                    if remote_dir:
                        ftp.cwd(STATIC_FTP_PATH)
                        for part in remote_dir.split('/'):
                            ftp.cwd(part)
                    else:
                        ftp.cwd(STATIC_FTP_PATH)
                    
                    # Upload
                    filename = remote_path.split('/')[-1]
                    if upload_file(ftp, file_path, filename):
                        uploaded_count += 1
                    
                    # Retourner à la base
                    ftp.cwd(STATIC_FTP_PATH)
                except Exception as e:
                    print(f"Erreur upload {remote_path}: {e}")
        
        print(f"\nOK: {uploaded_count} fichiers uploades dans data/")
        return True
        
    except Exception as e:
        print(f"ERREUR upload dossier data/: {e}")
        import traceback
        traceback.print_exc()
        return False

def upload_receiver_firmware(ftp):
    """Upload le firmware du récepteur vers /receiver/firmware.bin"""
    if not RECEIVER_FIRMWARE_BIN.exists():
        print(f"ATTENTION: Firmware récepteur introuvable: {RECEIVER_FIRMWARE_BIN}")
        print("   Le récepteur n'a peut-être pas été compilé.")
        return False
    
    print("\n" + "="*60)
    print("  UPLOAD FIRMWARE RÉCEPTEUR")
    print("="*60)
    
    try:
        # Calculer MD5 du firmware récepteur
        receiver_md5 = calculate_md5(RECEIVER_FIRMWARE_BIN)
        print(f"   Récepteur MD5: {receiver_md5}")
        print(f"   Taille: {RECEIVER_FIRMWARE_BIN.stat().st_size} bytes")
        
        # Aller dans le répertoire parent de data (poulpylights/)
        # STATIC_FTP_PATH est quelque chose comme /customers/.../poulpylights/data/
        # On veut /customers/.../poulpylights/receiver/
        base_path = STATIC_FTP_PATH.rstrip('/').rsplit('/', 1)[0]  # Enlever /data
        receiver_path = base_path + '/receiver'
        
        print(f"   Chemin cible: {receiver_path}")
        
        # Créer le répertoire /receiver/ si nécessaire
        try:
            ftp.cwd(receiver_path)
        except:
            # Le répertoire n'existe pas, on le crée
            try:
                ftp.cwd(base_path)
                try:
                    ftp.mkd('receiver')
                    print("   Répertoire 'receiver' créé")
                except:
                    pass  # Le répertoire existe peut-être déjà
                ftp.cwd('receiver')
            except Exception as e:
                print(f"ERREUR: Impossible de créer le répertoire receiver: {e}")
                return False
        
        # Upload firmware.bin
        if upload_file(ftp, RECEIVER_FIRMWARE_BIN, 'firmware.bin'):
            print("OK: Firmware récepteur uploadé vers /receiver/firmware.bin")
            return True
        else:
            return False
            
    except Exception as e:
        print(f"ERREUR upload firmware récepteur: {e}")
        import traceback
        traceback.print_exc()
        return False

def update_webinstaller(timestamp):
    """Copie les fichiers compilés vers webinstaller/ et met à jour les manifests"""
    print("\n" + "="*60)
    print("  MISE À JOUR WEBINSTALLER (copie locale)")
    print("="*60)
    
    if not WEBINSTALLER_DIR.exists():
        print(f"ATTENTION: Dossier webinstaller introuvable: {WEBINSTALLER_DIR}")
        print("   Création du dossier...")
        WEBINSTALLER_DIR.mkdir(parents=True)
    
    # Liste des fichiers à copier - Émetteur (ESP32-S3)
    files_to_copy = [
        (BOOTLOADER_BIN, 'bootloader.bin'),
        (PARTITIONS_BIN, 'partitions.bin'),
        (BOOT_APP0_BIN, 'boot_app0.bin'),
        (FIRMWARE_BIN, 'firmware.bin'),
        (LITTLEFS_BIN, 'littlefs.bin'),
    ]
    
    # Ajouter le firmware du récepteur (ESP8266)
    if RECEIVER_FIRMWARE_BIN.exists():
        files_to_copy.append((RECEIVER_FIRMWARE_BIN, 'receiver_firmware.bin'))
    else:
        print(f"   ATTENTION: Firmware récepteur introuvable: {RECEIVER_FIRMWARE_BIN}")
    
    copied_count = 0
    for src, dest_name in files_to_copy:
        dest = WEBINSTALLER_DIR / dest_name
        if src.exists():
            # Ne pas copier si source et destination sont identiques
            if src.resolve() == dest.resolve():
                print(f"   Déjà présent: webinstaller/{dest_name}")
                copied_count += 1
            else:
                shutil.copy2(src, dest)
                print(f"   Copié: {src.name} -> webinstaller/{dest_name}")
                copied_count += 1
        else:
            print(f"   ATTENTION: Fichier introuvable: {src}")
    
    # Mettre à jour manifest_emitter.json
    manifest_emitter_path = WEBINSTALLER_DIR / 'manifest_emitter.json'
    if manifest_emitter_path.exists():
        try:
            with open(manifest_emitter_path, 'r') as f:
                manifest = json.load(f)
            manifest['version'] = f"3.1.0-{timestamp}"
            with open(manifest_emitter_path, 'w') as f:
                json.dump(manifest, f, indent=2)
            print(f"   manifest_emitter.json mis à jour: version = {manifest['version']}")
        except Exception as e:
            print(f"   ERREUR mise à jour manifest_emitter.json: {e}")
    else:
        print(f"   ATTENTION: manifest_emitter.json introuvable dans webinstaller/")
    
    # Mettre à jour manifest_receiver.json
    manifest_receiver_path = WEBINSTALLER_DIR / 'manifest_receiver.json'
    if manifest_receiver_path.exists():
        try:
            with open(manifest_receiver_path, 'r') as f:
                manifest = json.load(f)
            manifest['version'] = f"3.1.0-{timestamp}"
            with open(manifest_receiver_path, 'w') as f:
                json.dump(manifest, f, indent=2)
            print(f"   manifest_receiver.json mis à jour: version = {manifest['version']}")
        except Exception as e:
            print(f"   ERREUR mise à jour manifest_receiver.json: {e}")
    else:
        print(f"   ATTENTION: manifest_receiver.json introuvable dans webinstaller/")
    
    print(f"\nOK: {copied_count} fichiers copiés vers webinstaller/")
    return copied_count > 0

def upload_webinstaller(ftp):
    """Upload tous les fichiers du dossier webinstaller/ vers /install/"""
    print("\n" + "="*60)
    print("  UPLOAD WEBINSTALLER")
    print("="*60)
    
    if not WEBINSTALLER_DIR.exists():
        print(f"ERREUR: Dossier webinstaller introuvable: {WEBINSTALLER_DIR}")
        return False
    
    try:
        # Aller dans le répertoire de destination
        print(f">> Upload vers {WEBINSTALLER_FTP_PATH}")
        
        # Créer le répertoire si nécessaire
        try:
            ftp.cwd(WEBINSTALLER_FTP_PATH)
        except:
            parts = WEBINSTALLER_FTP_PATH.strip('/').split('/')
            ftp.cwd('/')
            for part in parts:
                if part:
                    try:
                        ftp.cwd(part)
                    except:
                        ftp.mkd(part)
                        ftp.cwd(part)
        
        uploaded_count = 0
        
        # Parcourir tous les fichiers du dossier webinstaller/
        for file_path in WEBINSTALLER_DIR.iterdir():
            if file_path.is_file():
                if upload_file(ftp, file_path, file_path.name):
                    uploaded_count += 1
        
        print(f"\nOK: {uploaded_count} fichiers uploadés vers {WEBINSTALLER_FTP_PATH}")
        return True
        
    except Exception as e:
        print(f"ERREUR upload webinstaller: {e}")
        import traceback
        traceback.print_exc()
        return False

def main():
    # Vérifier que les fichiers existent - Émetteur
    if not FIRMWARE_BIN.exists():
        print(f"ERREUR: Firmware émetteur introuvable: {FIRMWARE_BIN}")
        sys.exit(1)
    
    if not LITTLEFS_BIN.exists():
        print(f"ERREUR: LittleFS introuvable: {LITTLEFS_BIN}")
        sys.exit(1)
    
    # Générer timestamp
    timestamp = get_timestamp()
    print(f"Timestamp: {timestamp}")
    
    # Calculer MD5
    print("Calcul des checksums MD5...")
    firmware_md5 = calculate_md5(FIRMWARE_BIN)
    littlefs_md5 = calculate_md5(LITTLEFS_BIN)
    print(f"   Firmware émetteur MD5: {firmware_md5}")
    print(f"   LittleFS MD5: {littlefs_md5}")
    
    # Connexion FTP
    print(f"Connexion FTP: {FTP_HOST}")
    try:
        ftp = ftplib.FTP(FTP_HOST, FTP_USER, FTP_PASS)
        ftp.encoding = 'utf-8'
        
        # ==========================================
        # ÉMETTEUR
        # ==========================================
        print("\n" + "#"*60)
        print("  UPLOAD ÉMETTEUR (ESP32)")
        print("#"*60)
        
        # Aller dans le répertoire des versions
        ftp.cwd(FTP_PATH)
        print(f"Repertoire: {FTP_PATH}")
        
        # Upload des fichiers
        firmware_remote = f'firmware_{timestamp}.bin'
        littlefs_remote = f'littlefs_{timestamp}.bin'
        
        if not upload_file(ftp, FIRMWARE_BIN, firmware_remote):
            sys.exit(1)
        
        if not upload_file(ftp, LITTLEFS_BIN, littlefs_remote):
            sys.exit(1)
        
        # Mettre à jour versions.json
        update_versions_json(ftp, timestamp, firmware_md5, littlefs_md5)
        
        # Upload des copies "last" pour mise à jour rapide
        print("\n>> Upload des fichiers 'last' pour mise a jour rapide...")
        
        # Aller dans le répertoire parent (ota/) pour les fichiers statiques
        ftp.cwd('..')  # Remonter de /versions/ à /ota/
        print(f"Repertoire: {ftp.pwd()}")
        
        # Upload last_firmware.bin
        if upload_file(ftp, FIRMWARE_BIN, 'last_firmware.bin'):
            print("OK: last_firmware.bin uploade avec succes")
        
        # Upload last_littlefs.bin
        if upload_file(ftp, LITTLEFS_BIN, 'last_littlefs.bin'):
            print("OK: last_littlefs.bin uploade avec succes")
        
        # Upload du dossier data/ complet
        print("\n" + "="*60)
        print("  UPLOAD DOSSIER DATA/")
        print("="*60)
        upload_data_folder(ftp)
        
        # ==========================================
        # RÉCEPTEUR
        # ==========================================
        print("\n" + "#"*60)
        print("  UPLOAD RÉCEPTEUR (ESP8266)")
        print("#"*60)
        
        upload_receiver_firmware(ftp)
        
        # ==========================================
        # WEBINSTALLER
        # ==========================================
        print("\n" + "#"*60)
        print("  WEBINSTALLER")
        print("#"*60)
        
        # Copie locale vers webinstaller/
        update_webinstaller(timestamp)
        
        # Upload vers FTP
        upload_webinstaller(ftp)
        
        # Fermer la connexion
        ftp.quit()
        
        print("\n" + "="*60)
        print("  UPLOAD OTA TERMINÉ AVEC SUCCÈS!")
        print("="*60)
        print(f"\nURL firmware émetteur: http://poulpylights.gaetanstreel.com/ota/ota_api.php?action=download&type=firmware&version={timestamp}&token={OTA_TOKEN}")
        print(f"URL LittleFS: http://poulpylights.gaetanstreel.com/ota/ota_api.php?action=download&type=littlefs&version={timestamp}&token={OTA_TOKEN}")
        print(f"\nURL mise à jour rapide:")
        print(f"  Émetteur:  http://poulpylights.gaetanstreel.com/ota/last_firmware.bin")
        print(f"  LittleFS:  http://poulpylights.gaetanstreel.com/ota/last_littlefs.bin")
        print(f"  Récepteur: http://poulpylights.gaetanstreel.com/receiver/firmware.bin")
        print(f"\nWebinstaller:")
        print(f"  http://poulpylights.gaetanstreel.com/install/")
        
    except Exception as e:
        print(f"ERREUR FTP: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == '__main__':
    main()

