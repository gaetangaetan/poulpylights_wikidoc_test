<?php
// Script de test simple pour diagnostiquer l'erreur
error_reporting(E_ALL);
ini_set('display_errors', 1);

echo "PHP version: " . phpversion() . "\n";
echo "Current directory: " . __DIR__ . "\n";

// Test des fonctions principales
$TOKEN = 'PoulpyOTA_2024_SecureKey_123456';
$VERSIONS_DIR = __DIR__ . '/versions/';

echo "Versions directory: " . $VERSIONS_DIR . "\n";
echo "Directory exists: " . (is_dir($VERSIONS_DIR) ? 'YES' : 'NO') . "\n";

// Test création
if (!is_dir($VERSIONS_DIR)) {
    echo "Creating directory...\n";
    if (mkdir($VERSIONS_DIR, 0755, true)) {
        echo "Directory created successfully\n";
    } else {
        echo "FAILED to create directory\n";
    }
}

// Test permissions
echo "Directory writable: " . (is_writable($VERSIONS_DIR) ? 'YES' : 'NO') . "\n";

// Test token
$providedToken = $_GET['token'] ?? 'NOT_PROVIDED';
echo "Token provided: " . $providedToken . "\n";
echo "Token matches: " . (hash_equals($TOKEN, $providedToken) ? 'YES' : 'NO') . "\n";

echo "\nAll tests completed\n";

