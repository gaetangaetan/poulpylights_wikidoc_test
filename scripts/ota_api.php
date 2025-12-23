<?php
/**
 * API OTA pour PoulpyLights
 * Endpoints pour listing et téléchargement des versions firmware/LittleFS
 */

// Activer l'affichage des erreurs pour debug
error_reporting(E_ALL);
ini_set('display_errors', 1); // Afficher les erreurs pour debug
ini_set('log_errors', 1);

// Configuration
$TOKEN = 'PoulpyOTA_2024_SecureKey_123456'; // ⚠️ À CHANGER !
$VERSIONS_DIR = __DIR__ . '/versions/';
$VERSIONS_JSON = $VERSIONS_DIR . 'versions.json';

// Vérifier le token
function validateToken() {
    global $TOKEN;
    $providedToken = isset($_GET['token']) ? $_GET['token'] : '';
    // hash_equals n'existe que depuis PHP 5.6, utiliser strcmp pour compatibilité
    return strcmp($TOKEN, $providedToken) === 0;
}

// Lister les versions disponibles
function listVersions() {
    global $VERSIONS_DIR, $VERSIONS_JSON;
    
    // Charger le fichier JSON s'il existe
    if (file_exists($VERSIONS_JSON)) {
        $json = file_get_contents($VERSIONS_JSON);
        return $json;
    }
    
    // Sinon, scanner le répertoire et générer le JSON
    $versions = array(
        'firmware' => array(),
        'littlefs' => array(),
        'last_updated' => time()
    );
    
    if (is_dir($VERSIONS_DIR)) {
        $files = scandir($VERSIONS_DIR);
        foreach ($files as $file) {
            if ($file === '.' || $file === '..' || $file === 'versions.json') {
                continue;
            }
            
            $filePath = $VERSIONS_DIR . $file;
            if (is_file($filePath)) {
                $info = array(
                    'filename' => $file,
                    'size' => filesize($filePath),
                    'modified' => filemtime($filePath),
                    'md5' => md5_file($filePath)
                );
                
                if (strpos($file, 'firmware_') === 0) {
                    $versions['firmware'][] = $info;
                } elseif (strpos($file, 'littlefs_') === 0) {
                    $versions['littlefs'][] = $info;
                }
            }
        }
        
        // Trier par date de modification (plus récent en premier)
        usort($versions['firmware'], function($a, $b) {
            return $b['modified'] - $a['modified'];
        });
        usort($versions['littlefs'], function($a, $b) {
            return $b['modified'] - $a['modified'];
        });
        
        // Sauvegarder pour la prochaine fois
        if (defined('JSON_PRETTY_PRINT')) {
            file_put_contents($VERSIONS_JSON, json_encode($versions, JSON_PRETTY_PRINT));
        } else {
            file_put_contents($VERSIONS_JSON, json_encode($versions));
        }
    }
    
    return json_encode($versions);
}

// Télécharger un fichier
function downloadFile($type, $version) {
    global $VERSIONS_DIR;
    
    $filename = $type . '_' . $version . '.bin';
    $filePath = $VERSIONS_DIR . $filename;
    
    if (!file_exists($filePath)) {
        http_response_code(404);
        echo json_encode(array('error' => 'File not found'));
        return false;
    }
    
    // Envoyer le fichier
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    header('Content-Length: ' . filesize($filePath));
    header('Cache-Control: no-cache, must-revalidate');
    
    readfile($filePath);
    return true;
}

// === MAIN ===

// Vérifier le token pour toutes les actions
if (!validateToken()) {
    http_response_code(403);
    echo json_encode(array('error' => 'Invalid token'));
    exit;
}

// Router selon l'action
$action = isset($_GET['action']) ? $_GET['action'] : '';

switch ($action) {
    case 'list':
        header('Content-Type: application/json');
        echo listVersions();
        break;
        
    case 'download':
        $type = isset($_GET['type']) ? $_GET['type'] : '';
        $version = isset($_GET['version']) ? $_GET['version'] : '';
        
        if (empty($type) || empty($version)) {
            http_response_code(400);
            echo json_encode(array('error' => 'Missing type or version'));
            exit;
        }
        
        if (!in_array($type, array('firmware', 'littlefs'))) {
            http_response_code(400);
            echo json_encode(array('error' => 'Invalid type'));
            exit;
        }
        
        downloadFile($type, $version);
        break;
        
    default:
        http_response_code(400);
        echo json_encode(array('error' => 'Invalid action'));
        break;
}

