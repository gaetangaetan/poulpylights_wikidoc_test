# Scripts OTA pour PoulpyLights

Ce dossier contient les scripts nécessaires pour le système de mise à jour OTA (Over-The-Air) de PoulpyLights.

## Fichiers

- `ota_api.php` : Script PHP à uploader sur votre serveur web pour exposer les endpoints OTA
- `upload_ota.py` : Script Python local pour compiler et uploader les fichiers firmware/LittleFS
- `env_example.txt` : Exemple de configuration (à copier en `.env`)

## Installation

### 1. Configuration PHP sur le serveur

1. Uploader `ota_api.php` sur votre serveur dans `poulpylights.gaetanstreel.com/ota/`
2. Modifier la ligne 6 du fichier pour définir votre token secret :
   ```php
   $TOKEN = 'votre_token_secret_ici';
   ```
3. Créer le dossier `versions/` dans le même répertoire : `poulpylights.gaetanstreel.com/ota/versions/`

### 2. Configuration Python locale

1. Installer les dépendances Python :
   ```bash
   pip install python-dotenv
   ```

2. Créer le fichier `.env` depuis `env_example.txt` :
   ```bash
   cp env_example.txt .env
   ```

3. Éditer `.env` avec vos identifiants FTP :
   ```
   FTP_HOST=ftp.gaetanstreel.com
   FTP_USER=votre_username
   FTP_PASS=votre_password
   FTP_PATH=/customers/3/3/2/gaetanstreel.com/httpd.www/poulpylights/ota/versions/
   OTA_TOKEN=votre_token_secret  # Doit être identique au token PHP !
   ```

### 3. Configuration firmware ESP32

Modifier `src/config.h` lignes 85-86 :
```cpp
#define OTA_BASE_URL "http://poulpylights.gaetanstreel.com/ota/ota_api.php"
#define OTA_TOKEN "votre_token_secret"  // Identique au token PHP et Python !
```

## Utilisation

### Compilation et upload automatique (RECOMMANDÉ)

Après chaque modification du firmware **OU** des fichiers web (LittleFS) :

```bash
# Compiler tout + upload automatique sur le serveur OTA
python scripts/build_and_upload.py
```

Ce script :
1. Met à jour `data/version.txt` avec le timestamp actuel
2. Compile LittleFS (système de fichiers web)
3. Compile le firmware
4. Upload automatiquement firmware + LittleFS sur le serveur FTP
5. Met à jour `versions.json` avec les métadonnées

**Note**: Si vous modifiez uniquement le firmware (pas les fichiers web), vous pouvez utiliser `pio run` qui uploade automatiquement le firmware (mais pas LittleFS).

### Compilation manuelle (ancienne méthode)

Si vous voulez compiler sans uploader :

```bash
# Compiler LittleFS seulement
pio run -t buildfs

# Compiler firmware seulement
pio run

# Uploader manuellement sur le serveur
python scripts/upload_ota.py
```

### Mise à jour depuis l'ESP32

1. Allumer l'ESP32 et se connecter au WiFi
2. Appuyer sur le bouton MENU sur la carte
3. Naviguer jusqu'à "WiFi Config"
4. Appuyer sur MENU à nouveau pour aller à "OTA Update"
5. Appuyer sur ENTER pour sélectionner une version
6. Utiliser les boutons UP/DOWN pour naviguer dans les versions
7. Appuyer sur ENTER pour lancer l'OTA

Le firmware et LittleFS seront téléchargés et installés automatiquement.

## Sécurité

⚠️ **Important** : Le token est votre seule sécurité. Gardez-le secret et ne le commitez pas dans git !

Le script Python gère les uploads vers FTP. Le script PHP vérifie le token avant chaque téléchargement.

## Troubleshooting

- **Erreur "No versions available"** : Vérifier que `versions.json` existe sur le serveur et contient des entrées
- **Erreur FTP** : Vérifier les identifiants dans `.env` et que le chemin FTP est correct
- **OTA échoue** : Vérifier que le WiFi est connecté et que le token est identique partout
- **LittleFS ne se met pas à jour** : Le système le fait automatiquement après un redémarrage si le flag EEPROM est actif

## Fichiers temporaires

Le dossier `.gitignore` contient déjà :
- `scripts/.env` - Ne jamais committer !
- `scripts/temp_*.json` - Fichiers temporaires

## Structure des versions

Les fichiers sont stockés dans `versions/` avec cette structure :
```
versions/
├── firmware_2024-01-15_143000.bin
├── littlefs_2024-01-15_143000.bin
└── versions.json
```

Le fichier `versions.json` est généré automatiquement et contient :
```json
{
  "firmware": [
    {
      "filename": "firmware_2024-01-15_143000.bin",
      "size": 1234567,
      "modified": 1705325400,
      "md5": "abc123..."
    }
  ],
  "littlefs": [...],
  "last_updated": 1705325400
}
```

