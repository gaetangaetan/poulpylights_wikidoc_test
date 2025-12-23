#ifndef MENU_MANAGER_H
#define MENU_MANAGER_H

#include <Arduino.h>
#include <Adafruit_SSD1306.h>

// États du menu
enum MenuState {
  MENU_HIDDEN,      // Affichage normal
  MENU_LIST,        // Liste des modes (aide)
  MENU_OFFSET_CONFIG, // Réglage rapide du décalage DMX -> ESP-NOW
  MENU_DETAILS,     // Détails d'un mode
  MENU_WIFI_CONFIG, // Configuration WiFi
  MENU_CHANNEL_CONFIG, // Configuration canal WiFi
  MENU_OTA_UPDATE   // OTA Update (mise à jour vers dernière version)
};

// Structure d'aide pour chaque mode
struct ModeHelp {
  uint8_t modeNumber;           // 0-6
  const char* switchCode;       // "0000", "0001", etc.
  const char* name;             // "DMX→ESPNOW"
  const char* description;      // Description détaillée multi-lignes
};

// Fonctions principales
void initMenuManager();
void updateMenuManager();
void displayMenuScreen(Adafruit_SSD1306& display);
bool isMenuActive();

// Fonctions OTA (internes)
void performOTAUpdateLatest();

#endif

