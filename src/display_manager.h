#ifndef DISPLAY_MANAGER_H
#define DISPLAY_MANAGER_H

#include <Adafruit_SSD1306.h>

// Display OLED
extern Adafruit_SSD1306 display;

// Fonctions d'affichage
void initDisplay();
void updateDisplay();
void displayModeInfo();

// Fonctions de gestion des versions
String readLittleFSVersion();
String getFirmwareVersion();
String formatVersionForDisplay(const String& version);

#endif

