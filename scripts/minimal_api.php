<?php
// Configuration
$TOKEN = 'PoulpyOTA_2024_SecureKey_123456';
$VERSIONS_DIR = __DIR__ . '/versions/';

// Test token
$providedToken = isset($_GET['token']) ? $_GET['token'] : '';
if (strcmp($TOKEN, $providedToken) !== 0) {
    http_response_code(403);
    echo json_encode(array('error' => 'Invalid token'));
    exit;
}

// Test action
$action = isset($_GET['action']) ? $_GET['action'] : '';

if ($action === 'list') {
    header('Content-Type: application/json');
    
    // Test simple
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
                    'modified' => filemtime($filePath)
                );
                if (strpos($file, 'firmware_') === 0) {
                    $versions['firmware'][] = $info;
                } elseif (strpos($file, 'littlefs_') === 0) {
                    $versions['littlefs'][] = $info;
                }
            }
        }
    }
    
    echo json_encode($versions);
} else {
    http_response_code(400);
    echo json_encode(array('error' => 'Invalid action'));
}

