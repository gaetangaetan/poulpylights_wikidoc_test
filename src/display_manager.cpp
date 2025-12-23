#include "display_manager.h"
#include "build_version.h"  // Pour BUILD_VERSION_TIMESTAMP
#include "config.h"
#include "modes.h"
#include "dmx_manager.h"
#include "menu_manager.h"
#include <Wire.h>
#include <WiFi.h>
#include <LittleFS.h>

// Instance display
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

// Initialisation du display
void initDisplay() {
  Wire.begin(OLED_SDA_PIN, OLED_SCL_PIN);
  
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("Erreur init OLED");
    return;
  }
  
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.printf("PoulpyLights v%d\n", VERSION);
  display.printf("%s %s", BUILD_DATE, BUILD_TIME);
  display.display();
  delay(1000);
  
  Serial.println("Display OLED initialisé");
}

// Affichage des informations du mode au démarrage
void displayModeInfo() {
  extern uint8_t currentMode;
  const ModeConfig& cfg = MODES[currentMode];
  
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  
  display.println(F("=== MODE ==="));
  display.printf("%d: %s\n", currentMode, cfg.name);
  display.println();
  
  if (cfg.needsESPNOW) display.println("ESP-NOW: ON");
  if (cfg.needsDMXInput) display.println("DMX IN: ON");
  if (cfg.needsDMXOutput) display.println("DMX OUT: ON");
  if (cfg.needsWebInterface) display.println("Web: ON");
  
  display.display();
}

// Noms courts pour affichage sur OLED (ligne 2, peut être sur plusieurs lignes)
const char* MODE_DISPLAY_NAME[] = {
  "DMX->ESP",           // Mode 0
  "WEB->DMX",           // Mode 1  
  "WEB>DMXE",  // Mode 2 (sur 2 lignes alignées)
  "AP->DMX",            // Mode 3
  "AP->DMX\n   ->ESPNW",   // Mode 4 (sur 2 lignes alignées)
  "ARTNET->DMX",        // Mode 5
  "ARTNET\n   ->2x"     // Mode 6 (sur 2 lignes alignées)
};

// Fonction pour lire la version LittleFS depuis le fichier version.txt
String readLittleFSVersion() {
  String version = "N/A";
  
  if (LittleFS.exists("/version.txt")) {
    File versionFile = LittleFS.open("/version.txt", "r");
    if (versionFile) {
      version = versionFile.readString();
      version.trim(); // Enlever les espaces et retours à la ligne
      versionFile.close();
      // DEBUG désactivé car cette fonction est appelée très souvent (toutes les 100ms)
      // Serial.printf("Version LittleFS lue: %s\n", version.c_str());
    } else {
      Serial.println("Erreur: impossible d'ouvrir /version.txt");
    }
  } else {
    Serial.println("Fichier /version.txt non trouvé dans LittleFS");
  }
  
  return version;
}

// Fonction pour obtenir la version firmware depuis build_version.h
String getFirmwareVersion() {
  // Utiliser le timestamp généré par build_and_upload.py
  // Si BUILD_VERSION_TIMESTAMP est défini, l'utiliser directement
  // Sinon, fallback sur __DATE__ et __TIME__ (pour compatibilité)
  
  #ifdef BUILD_VERSION_TIMESTAMP
    String version = String(BUILD_VERSION_TIMESTAMP);
    // DEBUG désactivé car cette fonction est appelée très souvent (toutes les 100ms)
    // Serial.printf("DEBUG getFirmwareVersion: version depuis build_version.h='%s'\n", version.c_str());
    return version;
  #else
    // Fallback: utiliser __DATE__ et __TIME__ si build_version.h n'existe pas
    // BUILD_DATE est au format "MMM DD YYYY" (ex: "Jan 15 2024" ou "Nov 20 2025")
    // BUILD_TIME est au format "HH:MM:SS"
    // On convertit en "YYYY-MM-DD_HHMMSS"
    
    String dateStr = String(__DATE__);
    String timeStr = String(__TIME__);
    
    Serial.printf("DEBUG getFirmwareVersion (fallback): BUILD_DATE='%s', BUILD_TIME='%s'\n", dateStr.c_str(), timeStr.c_str());
    
    // Extraire les composants de la date
    // Format: "MMM DD YYYY" -> "YYYY-MM-DD"
    // Note: Si le jour est sur 1 chiffre, il y a 2 espaces: "Nov  2 2025"
    int firstSpace = dateStr.indexOf(' ');
    int secondSpace = dateStr.lastIndexOf(' ');  // Trouver le dernier espace (avant l'année)
    
    if (firstSpace > 0 && secondSpace > firstSpace) {
      String monthStr = dateStr.substring(0, firstSpace);
      String dayStr = dateStr.substring(firstSpace + 1, secondSpace);
      String yearStr = dateStr.substring(secondSpace + 1);
      
      dayStr.trim(); // Enlever les espaces
      
      // Convertir le mois en nombre
      int month = 1;
      if (monthStr == "Jan") month = 1;
      else if (monthStr == "Feb") month = 2;
      else if (monthStr == "Mar") month = 3;
      else if (monthStr == "Apr") month = 4;
      else if (monthStr == "May") month = 5;
      else if (monthStr == "Jun") month = 6;
      else if (monthStr == "Jul") month = 7;
      else if (monthStr == "Aug") month = 8;
      else if (monthStr == "Sep") month = 9;
      else if (monthStr == "Oct") month = 10;
      else if (monthStr == "Nov") month = 11;
      else if (monthStr == "Dec") month = 12;
      
      // Extraire l'heure (format: "HH:MM:SS" -> "HHMMSS")
      // Vérifier que timeStr a au moins 8 caractères (HH:MM:SS)
      if (timeStr.length() < 8) {
        Serial.printf("ERREUR: BUILD_TIME trop court: '%s'\n", timeStr.c_str());
        return "N/A";
      }
      
      String hourStr = timeStr.substring(0, 2);
      String minStr = timeStr.substring(3, 5);
      String secStr = timeStr.substring(6, 8);
      
      // Construire le timestamp au format "YYYY-MM-DD_HHMMSS"
      String timestamp = yearStr + "-";
      if (month < 10) timestamp += "0";
      timestamp += String(month) + "-";
      if (dayStr.length() == 1) timestamp += "0";
      timestamp += dayStr + "_";
      timestamp += hourStr + minStr + secStr;
      
      Serial.printf("DEBUG getFirmwareVersion (fallback): timestamp genere='%s'\n", timestamp.c_str());
      return timestamp;
    }
    
    // Fallback si le parsing échoue
    Serial.printf("ERREUR: Parsing BUILD_DATE echoue: '%s'\n", dateStr.c_str());
    return "N/A";
  #endif
}

// Fonction pour formater la version pour l'affichage (supprime tirets et secondes)
String formatVersionForDisplay(const String& version) {
  if (version == "N/A" || version.length() == 0) {
    return "N/A";
  }
  
  // Vérifier si c'est un timestamp valide (format: "YYYY-MM-DD_HHMMSS")
  // Si ce n'est pas un timestamp valide (ex: "44"), retourner tel quel
  int underscorePos = version.indexOf('_');
  int firstDash = version.indexOf('-');
  
  // Si pas de underscore ou pas de tiret, ce n'est probablement pas un timestamp valide
  if (underscorePos < 0 || firstDash < 0) {
    Serial.printf("DEBUG formatVersionForDisplay: '%s' n'est pas un timestamp valide, retour tel quel\n", version.c_str());
    return version; // Retourner tel quel si ce n'est pas un timestamp
  }
  
  // Format d'entrée: "YYYY-MM-DD_HHMMSS"
  // Format de sortie: "YYYYMMDD_HHMM" (18 caractères: "FW:YYYYMMDD_HHMM")
  
  String formatted = version;
  
  // Supprimer les tirets de la date
  formatted.replace("-", "");
  
  // Supprimer les secondes (les 2 derniers caractères après le underscore)
  underscorePos = formatted.indexOf('_');
  if (underscorePos > 0 && formatted.length() >= underscorePos + 7) {
    // Garder seulement YYYYMMDD_HHMM (sans les 2 derniers chiffres de l'heure)
    formatted = formatted.substring(0, underscorePos + 6);
  }
  
  return formatted;
}

// Mise à jour de l'affichage
void updateDisplay() {
  // Si le menu est actif, déléguer l'affichage au menu manager
  if (isMenuActive()) {
    displayMenuScreen(display);
    return;
  }
  
  // Affichage normal
  extern uint8_t currentMode;
  
  display.clearDisplay();
  display.setCursor(0, 0);
  
  
  // Mode 0 : Affichage simplifié avec adresse DMX
  if (currentMode == MODE_DMX_TO_ESPNOW) {
    display.setTextSize(2);
    display.println(F("0 DMX->ESP"));
    display.println();
    
    // Afficher l'adresse DMX (offset + 1 car l'offset est 0-indexé)
    extern int getDMXOffset();
    extern int editingDMXOffset; // Variable temporaire pour l'édition (définie dans main.cpp)
    int addressToShow = (editingDMXOffset >= 0) ? (editingDMXOffset + 1) : (getDMXOffset() + 1);
    display.println(F("ADDRESS"));
    display.println(addressToShow);
    
    display.display();
    return;
  }
  
  // Autres modes : Affichage normal
  // Ligne 1: Mode en format compact "N WEB->DMX" (taille 2 - toute la ligne)
  display.setTextSize(2);
  // Extraire le nom du mode (première ligne de MODE_DISPLAY_NAME)
  const char* modeName = MODE_DISPLAY_NAME[currentMode];
  String modeLine = String(currentMode) + " ";
  int newlinePos = -1;
  for (int i = 0; modeName[i] != '\0'; i++) {
    if (modeName[i] == '\n') {
      newlinePos = i;
      break;
    }
  }
  if (newlinePos > 0) {
    modeLine += String(modeName).substring(0, newlinePos);
  } else {
    modeLine += String(modeName);
  }
  display.println(modeLine);
  
  // Lignes suivantes: IP, hostname et versions en PETIT (taille 1)
  display.setTextSize(1);
  if (WiFi.status() == WL_CONNECTED) {
    // Afficher IP et canal WiFi sur la même ligne
    uint8_t wifiChannel = WiFi.channel();
    if (wifiChannel == 0 || wifiChannel > 13) {
      wifiChannel = 1; // Valeur par défaut si invalide
    }
    display.printf("%s ch%d\n", WiFi.localIP().toString().c_str(), wifiChannel);
    display.println("poulpylights.local");
  } else if (WiFi.getMode() == WIFI_AP || WiFi.getMode() == WIFI_AP_STA) {
    uint8_t wifiChannel = WiFi.channel();
    if (wifiChannel == 0 || wifiChannel > 13) {
      wifiChannel = 1; // Valeur par défaut si invalide
    }
    display.printf("%s ch%d\n", WiFi.softAPIP().toString().c_str(), wifiChannel);
    display.println("(Mode AP)");
  } else {
    display.println("WiFi: OFF");
  }
  
  // Afficher les versions firmware et LittleFS
  String fwVersion = formatVersionForDisplay(getFirmwareVersion());
  String fsVersion = formatVersionForDisplay(readLittleFSVersion());
  
  display.printf("FW:%s\n", fwVersion.c_str());
  display.printf("FS:%s", fsVersion.c_str());
  
  display.display();
}

