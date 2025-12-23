#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>

// Offset DMX -> ESP-NOW (modulo 512 canaux)
extern int g_dmxEspnowOffset;
void loadDMXOffsetFromEEPROM();
void setDMXOffset(int offset);
void setDMXOffsetNoCommit(int offset); // Version sans commit pour le menu
int getDMXOffset();

// Locked Channels (512 canaux, -1 = non locked, 0-255 = valeur locked)
extern int16_t g_lockedChannels[512];

// Structure pour paquet ESP-NOW
typedef struct struct_dmx_packet {
  uint8_t blockNumber;
  uint8_t dmxvalues[128];
  uint8_t data[100];
} struct_dmx_packet;

// Déclaration externe du paquet
extern struct_dmx_packet outgoingDMXPacket;

// Version
#define VERSION 44
#define BUILD_DATE __DATE__
#define BUILD_TIME __TIME__

// Signatures ESP-NOW
#define SIGNATURE_A 0x3C // 0011 1100
#define SIGNATURE_B 0x61 // 0110 0001
#define SIGNATURE_C 0x05 // 0000 0101

// Codes de commande ESP-NOW (existants)
#define OTA_UPDATE_CMD 0xFA
#define REQUEST_MAC_CMD 0xFB
#define RESPONSE_MAC_CMD 0xFC
#define ENTER_REMOTE_SETUP_CMD 0xFD
#define EXIT_REMOTE_SETUP_CMD 0xFE
#define SET_GROUP_NUMBER_CMD 0xFF
#define PANIC_RESTART_CMD 0xF9

// Nouvelles commandes (v68+) - Requêtes (émetteur -> récepteur)
#define GET_INFO_CMD           0xE0  // Demande toutes les infos du récepteur
#define GET_CHANNEL_CMD        0xE1  // Demande le canal WiFi actuel
#define START_SCAN_CMD         0xE2  // Lancer un scan des canaux
#define SET_CHANNEL_CMD        0xE3  // Définir le canal WiFi actif
#define SET_LED_COUNT_CMD      0xE4  // Définir le nombre de LEDs
#define START_STATS_CMD        0xE5  // Démarrer envoi stats périodiques
#define STOP_STATS_CMD         0xE6  // Arrêter envoi stats périodiques
#define SET_BRIGHTNESS_CMD     0xE7  // Définir luminosité max
#define RESTART_SINGLE_CMD     0xE8  // Redémarrer ce récepteur spécifique
#define SAVE_CONFIG_CMD        0xE9  // Sauvegarder config en EEPROM
#define IDENTIFY_CMD           0xEA  // Faire clignoter pour identifier
#define PING_CMD               0xEB  // Test de connectivité
#define SET_STATS_SERIAL_CMD   0xEC  // Activer/désactiver stats sur serial

// Nouvelles commandes - Réponses (récepteur -> émetteur)
#define RESPONSE_INFO_CMD      0xD0  // Réponse avec toutes les infos
#define RESPONSE_CHANNEL_CMD   0xD1  // Réponse canal WiFi
#define RESPONSE_SCAN_CMD      0xD2  // Réponse résultats scan
#define RESPONSE_STATS_CMD     0xD3  // Stats périodiques
#define RESPONSE_ACK_CMD       0xD4  // Accusé de réception simple
#define RESPONSE_ERROR_CMD     0xD5  // Erreur
#define RESPONSE_PONG_CMD      0xD6  // Réponse au ping

// Pins Hardware
#define DMX_DIR_PIN 21
#define SWITCH_1_PIN 1
#define SWITCH_2_PIN 2
#define SWITCH_3_PIN 10
#define SWITCH_4_PIN 11
#define BUTTON_1_PIN 4
#define BUTTON_2_PIN 5
#define BUTTON_3_PIN 6
#define BUTTON_4_PIN 7
#define OLED_SDA_PIN 8
#define OLED_SCL_PIN 9
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1

// Modes de fonctionnement (basés sur switches binaires)
#define MODE_DMX_TO_ESPNOW           0  // 0000: DMX IN -> ESP-NOW
#define MODE_WEB_WIFI_TO_DMX         1  // 0001: Web WiFi -> DMX
#define MODE_WEB_WIFI_TO_DMX_ESPNOW  2  // 0010: Web WiFi -> DMX + ESP-NOW
#define MODE_WEB_AP_TO_DMX           3  // 0011: Web AP -> DMX
#define MODE_WEB_AP_TO_DMX_ESPNOW    4  // 0100: Web AP -> DMX + ESP-NOW
#define MODE_ARTNET_TO_DMX           5  // 0101: ArtNet -> DMX
#define MODE_ARTNET_TO_DMX_ESPNOW    6  // 0110: ArtNet -> DMX + ESP-NOW

// Configuration EEPROM
#define EEPROM_SIZE 2048
#define EEPROM_DMX_OFFSET 0
#define EEPROM_GROUP_NUMBER 4
#define EEPROM_INITIALIZED 8
#define EEPROM_DEBUG_SERIAL 200  // Adresse pour Serial debug (on/off)

// Presets ESP-NOW (10 groupes × 3 RGB = 30 bytes par preset)
#define MAX_PRESETS 10
#define PRESET_SIZE 30  // 10 groupes × 3 bytes RGB
#define EEPROM_PRESET_START 100  // Commence à l'adresse 100

// Constantes DMX
#define DMX_CHANNELS 512
#define CHANGE_THRESHOLD 1
#define FAST_SEND_INTERVAL 20   // 50Hz
#define SLOW_SEND_INTERVAL 200  // 5Hz

// Découverte récepteurs
#define MAX_RECEIVERS 64

// Menu system
#define BUTTON_DEBOUNCE_MS 250
#define MENU_SCROLL_VISIBLE_ITEMS 3

// Configuration OTA
#define OTA_BASE_URL "http://poulpylights.gaetanstreel.com/ota/ota_api.php"
#define OTA_TOKEN "PoulpyOTA_2024_SecureKey_123456"  // ⚠️ À CHANGER !
#define EEPROM_OTA_LITTLEFS_PENDING 200     // Flag pour update LittleFS après firmware
#define EEPROM_OTA_VERSION_SELECTED 201     // Version OTA sélectionnée (offset de 4 bytes)
#define EEPROM_OTA_VERSION_SELECTED_SIZE 32 // Taille max du timestamp

// Configuration OTA avec IP directe (pour éviter problèmes DNS)
#define OTA_SERVER_IP "46.30.213.138"
#define OTA_HOST_HEADER "poulpylights.gaetanstreel.com"
#define OTA_SERVER_PORT 80

#endif

