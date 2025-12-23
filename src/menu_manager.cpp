#include "menu_manager.h"
#include "config.h"
#include "web_interface.h"
#include <pgmspace.h>
#include <WiFi.h>
#include <WiFiManager.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <EEPROM.h>

// ========== DONNÉES DES MODES ==========

// Descriptions en PROGMEM pour économiser la RAM
const char DESC_MODE_0[] PROGMEM = "Reception DMX512\nfilaire. Diffusion\nsans-fil vers\nrecepteurs ESP-NOW.\nEvite cables longs.";
const char DESC_MODE_1[] PROGMEM = "Interface web sur\nWiFi local. Controle\njusqu'a 16 canaux\nDMX depuis navigateur.\nAcces: poulpylights\n.local/console";
const char DESC_MODE_2[] PROGMEM = "Interface web WiFi\navec sortie hybride:\nDMX filaire + ESP-NOW\nsans-fil simultanes.\nMaximum flexibilite.";
const char DESC_MODE_3[] PROGMEM = "Cree un Access Point\nautonome. Interface\nweb sans reseau WiFi\nexistant. IP fixe:\n192.168.4.1";
const char DESC_MODE_4[] PROGMEM = "Access Point avec\nsortie hybride DMX +\nESP-NOW. Installation\nisolee sans WiFi\nexterne requis.";
const char DESC_MODE_5[] PROGMEM = "Pont entre ArtNet\n(reseau) et DMX512\nfilaire. Compatible\nQLC+, MadMapper,\nResolume, etc.";
const char DESC_MODE_6[] PROGMEM = "ArtNet vers sortie\nhybride DMX + ESP-NOW.\nPro: controle\ncentralise avec\ndiffusion multi-zones.";

// Table des modes
const ModeHelp MODE_HELP[] PROGMEM = {
  {0, "0000", "DMX->ESPNOW", DESC_MODE_0},
  {1, "0001", "Web(WiFi)->DMX", DESC_MODE_1},
  {2, "0010", "Web->DMX+ESP", DESC_MODE_2},
  {3, "0011", "Web(AP)->DMX", DESC_MODE_3},
  {4, "0100", "Web(AP)->DMX+ESP", DESC_MODE_4},
  {5, "0101", "ArtNet->DMX", DESC_MODE_5},
  {6, "0110", "ArtNet->DMX+ESP", DESC_MODE_6}
};

const uint8_t NUM_MODES = 7;

// ========== VARIABLES D'ÉTAT ==========

MenuState currentMenuState = MENU_HIDDEN;
uint8_t selectedMode = 0;           // Mode sélectionné dans liste
uint8_t scrollOffset = 0;           // Offset scroll pour détails
uint8_t selectedChannel = 1;        // Canal WiFi sélectionné (1-13)
unsigned long lastButtonPress[4] = {0, 0, 0, 0}; // Timestamps anti-rebond

// Variables OTA supprimées (plus nécessaires avec la nouvelle approche simplifiée)

// ========== FONCTIONS UTILITAIRES ==========

// Lecture sécurisée de chaîne depuis PROGMEM
void readStringFromProgmem(const char* progmemStr, char* buffer, size_t maxLen) {
  strncpy_P(buffer, progmemStr, maxLen - 1);
  buffer[maxLen - 1] = '\0';
}

// Compte le nombre de lignes dans une chaîne
uint8_t countLines(const char* str) {
  uint8_t lines = 1;
  for (size_t i = 0; str[i] != '\0'; i++) {
    if (str[i] == '\n') lines++;
  }
  return lines;
}

// ========== GESTION DES BOUTONS ==========

// Énumération des boutons
enum Button {
  BTN_MENU = 0,   // GPIO 4
  BTN_UP = 1,     // GPIO 5
  BTN_DOWN = 2,   // GPIO 6
  BTN_ENTER = 3   // GPIO 7
};

// Pins des boutons
const uint8_t BUTTON_PINS[] = {BUTTON_1_PIN, BUTTON_2_PIN, BUTTON_3_PIN, BUTTON_4_PIN};

// Variables pour détection relâchement
bool lastButtonState[4] = {HIGH, HIGH, HIGH, HIGH};

// Variables pour détection maintien (hold) avec accélération
unsigned long buttonHoldStart[4] = {0, 0, 0, 0};  // Timestamp début maintien
unsigned long buttonLastRepeat[4] = {0, 0, 0, 0}; // Timestamp dernière répétition
bool buttonIsHeld[4] = {false, false, false, false}; // État maintien

// Constantes pour accélération
const unsigned long HOLD_INITIAL_DELAY = 500;  // Délai avant première répétition (ms)
const unsigned long HOLD_REPEAT_SLOW = 200;    // Vitesse lente (ms entre répétitions)
const unsigned long HOLD_REPEAT_MEDIUM = 50;   // Vitesse moyenne (après 2s)
const unsigned long HOLD_REPEAT_FAST = 20;     // Vitesse rapide (après 4s)
const unsigned long HOLD_ACCEL_THRESHOLD_1 = 2000; // Seuil accélération niveau 1 (ms)
const unsigned long HOLD_ACCEL_THRESHOLD_2 = 4000; // Seuil accélération niveau 2 (ms)

// Lecture bouton avec anti-rebond amélioré (détection front descendant)
bool isButtonPressed(Button btn) {
  unsigned long now = millis();
  
  // Vérifier délai anti-rebond
  if (now - lastButtonPress[btn] < BUTTON_DEBOUNCE_MS) {
    return false;
  }
  
  // Lire état actuel
  bool currentState = digitalRead(BUTTON_PINS[btn]);
  
  // Détection front descendant : transition HIGH->LOW
  if (lastButtonState[btn] == HIGH && currentState == LOW) {
    lastButtonState[btn] = LOW;
    lastButtonPress[btn] = now;
    buttonHoldStart[btn] = now;  // Démarrer le chrono de maintien
    buttonLastRepeat[btn] = now;
    buttonIsHeld[btn] = true;
    return true;
  }
  
  // Détection front montant : transition LOW->HIGH (relâchement)
  if (lastButtonState[btn] == LOW && currentState == HIGH) {
    lastButtonState[btn] = HIGH;
    buttonIsHeld[btn] = false;
    buttonHoldStart[btn] = 0;
    buttonLastRepeat[btn] = 0;
  } else {
  // Mémoriser état pour prochaine fois
  lastButtonState[btn] = currentState;
  }
  
  return false;
}

// Vérifie si un bouton est maintenu appuyé et retourne true si une répétition est nécessaire
// Retourne la vitesse de répétition (en ms) dans repeatDelay
bool isButtonHeld(Button btn, unsigned long& repeatDelay) {
  // Vérifier que le bouton est toujours physiquement appuyé
  bool currentState = digitalRead(BUTTON_PINS[btn]);
  if (currentState != LOW) {
    // Bouton relâché, réinitialiser l'état
    buttonIsHeld[btn] = false;
    buttonHoldStart[btn] = 0;
    buttonLastRepeat[btn] = 0;
    return false;
  }
  
  if (!buttonIsHeld[btn] || buttonHoldStart[btn] == 0) {
    return false;
  }
  
  unsigned long now = millis();
  unsigned long holdDuration = now - buttonHoldStart[btn];
  
  // Si on n'a pas encore atteint le délai initial, ne pas répéter
  if (holdDuration < HOLD_INITIAL_DELAY) {
    return false;
  }
  
  // Déterminer la vitesse de répétition selon la durée du maintien
  if (holdDuration >= HOLD_ACCEL_THRESHOLD_2) {
    repeatDelay = HOLD_REPEAT_FAST;  // Très rapide après 4s
  } else if (holdDuration >= HOLD_ACCEL_THRESHOLD_1) {
    repeatDelay = HOLD_REPEAT_MEDIUM; // Moyen après 2s
  } else {
    repeatDelay = HOLD_REPEAT_SLOW;   // Lent après délai initial
  }
  
  // Vérifier si assez de temps s'est écoulé depuis la dernière répétition
  if (now - buttonLastRepeat[btn] >= repeatDelay) {
    buttonLastRepeat[btn] = now;
    return true;
  }
  
  return false;
}

// ========== INITIALISATION ==========

void initMenuManager() {
  // Configurer les pins des boutons
  pinMode(BUTTON_1_PIN, INPUT_PULLUP);
  pinMode(BUTTON_2_PIN, INPUT_PULLUP);
  pinMode(BUTTON_3_PIN, INPUT_PULLUP);
  pinMode(BUTTON_4_PIN, INPUT_PULLUP);
  
  // État initial
  currentMenuState = MENU_HIDDEN;
  selectedMode = 0;
  scrollOffset = 0;
  
  Serial.println("Menu Manager initialisé");
}

// ========== MACHINE À ÉTATS ==========

void updateMenuManager() {
  switch (currentMenuState) {
    case MENU_HIDDEN:
      // Attendre appui MENU pour entrer dans le menu
      if (isButtonPressed(BTN_MENU)) {
        currentMenuState = MENU_LIST;
        // Présélectionner le mode actuel (extern depuis main.cpp)
        extern uint8_t currentMode;
        selectedMode = currentMode;
        scrollOffset = 0;
        Serial.println("Entrée dans menu LISTE");
      }
      break;
      
    case MENU_LIST:
      // Navigation dans la liste
      if (isButtonPressed(BTN_UP)) {
        if (selectedMode > 0) {
          selectedMode--;
        } else {
          selectedMode = NUM_MODES - 1; // Wrap 0 -> 6
        }
        Serial.printf("Mode sélectionné: %d\n", selectedMode);
      }
      else if (isButtonPressed(BTN_DOWN)) {
        if (selectedMode < NUM_MODES - 1) {
          selectedMode++;
        } else {
          selectedMode = 0; // Wrap 6 -> 0
        }
        Serial.printf("Mode sélectionné: %d\n", selectedMode);
      }
      else if (isButtonPressed(BTN_ENTER)) {
        currentMenuState = MENU_DETAILS;
        scrollOffset = 0;
        Serial.printf("Affichage détails mode %d\n", selectedMode);
      }
      else if (isButtonPressed(BTN_MENU)) {
        // Navigation cyclique : LIST → WIFI_CONFIG
        currentMenuState = MENU_WIFI_CONFIG;
        Serial.println("Entrée dans menu CONFIG WIFI");
      }
      break;
      
    case MENU_OFFSET_CONFIG:
      // Gérer appui initial et maintien pour UP
      if (isButtonPressed(BTN_UP)) {
        int offset = getDMXOffset();
        if (offset < DMX_CHANNELS - 1) {
          setDMXOffsetNoCommit(offset + 1); // Modification sans commit
        }
      } else {
        // Vérifier maintien UP avec accélération
        unsigned long repeatDelay;
        if (isButtonHeld(BTN_UP, repeatDelay)) {
          int offset = getDMXOffset();
          if (offset < DMX_CHANNELS - 1) {
            setDMXOffsetNoCommit(offset + 1); // Modification sans commit
          }
        }
      }
      
      // Gérer appui initial et maintien pour DOWN
      if (isButtonPressed(BTN_DOWN)) {
        int offset = getDMXOffset();
        if (offset > 0) {
          setDMXOffsetNoCommit(offset - 1); // Modification sans commit
        }
      } else {
        // Vérifier maintien DOWN avec accélération
        unsigned long repeatDelay;
        if (isButtonHeld(BTN_DOWN, repeatDelay)) {
          int offset = getDMXOffset();
          if (offset > 0) {
            setDMXOffsetNoCommit(offset - 1); // Modification sans commit
          }
        }
      }
      
      if (isButtonPressed(BTN_MENU)) {
        // Navigation cyclique : OFFSET_CONFIG → CHANNEL_CONFIG
        // Enregistrer l'offset avant de quitter
        EEPROM.commit();
        // Réinitialiser les états de maintien
        buttonIsHeld[BTN_UP] = false;
        buttonIsHeld[BTN_DOWN] = false;
        buttonHoldStart[BTN_UP] = 0;
        buttonHoldStart[BTN_DOWN] = 0;
        buttonLastRepeat[BTN_UP] = 0;
        buttonLastRepeat[BTN_DOWN] = 0;
        // Initialiser le canal sélectionné au canal actuel
        uint8_t currentChannel = WiFi.channel();
        selectedChannel = (currentChannel >= 1 && currentChannel <= 13) ? currentChannel : 1;
        currentMenuState = MENU_CHANNEL_CONFIG;
        Serial.println("Entrée dans menu CHANNEL CONFIG");
      }
      else if (isButtonPressed(BTN_ENTER)) {
        // Enregistrer l'offset et quitter le menu
        EEPROM.commit();
        // Réinitialiser les états de maintien
        buttonIsHeld[BTN_UP] = false;
        buttonIsHeld[BTN_DOWN] = false;
        buttonHoldStart[BTN_UP] = 0;
        buttonHoldStart[BTN_DOWN] = 0;
        buttonLastRepeat[BTN_UP] = 0;
        buttonLastRepeat[BTN_DOWN] = 0;
        currentMenuState = MENU_HIDDEN;
        Serial.println("Sortie menu OFFSET ESPNOW (offset enregistré)");
      }
      break;

    case MENU_CHANNEL_CONFIG:
      // Gérer appui initial et maintien pour UP
      if (isButtonPressed(BTN_UP)) {
        if (selectedChannel < 13) {
          selectedChannel++;
        }
      } else {
        unsigned long repeatDelay;
        if (isButtonHeld(BTN_UP, repeatDelay)) {
          if (selectedChannel < 13) {
            selectedChannel++;
          }
        }
      }
      
      // Gérer appui initial et maintien pour DOWN
      if (isButtonPressed(BTN_DOWN)) {
        if (selectedChannel > 1) {
          selectedChannel--;
        }
      } else {
        unsigned long repeatDelay;
        if (isButtonHeld(BTN_DOWN, repeatDelay)) {
          if (selectedChannel > 1) {
            selectedChannel--;
          }
        }
      }
      
      if (isButtonPressed(BTN_ENTER)) {
        // Diffuser le canal sélectionné
        extern void broadcastChannelOnAllChannels(uint8_t channel);
        broadcastChannelOnAllChannels(selectedChannel);
        Serial.printf("Canal %d diffusé depuis menu OLED\n", selectedChannel);
        // Optionnel : revenir au menu caché après diffusion
        // currentMenuState = MENU_HIDDEN;
      }
      else if (isButtonPressed(BTN_MENU)) {
        // Navigation cyclique : CHANNEL_CONFIG → OTA_UPDATE
        // Réinitialiser les états de maintien
        buttonIsHeld[BTN_UP] = false;
        buttonIsHeld[BTN_DOWN] = false;
        buttonHoldStart[BTN_UP] = 0;
        buttonHoldStart[BTN_DOWN] = 0;
        buttonLastRepeat[BTN_UP] = 0;
        buttonLastRepeat[BTN_DOWN] = 0;
        currentMenuState = MENU_OTA_UPDATE;
        Serial.println("Entrée dans menu OTA UPDATE depuis CHANNEL");
      }
      break;

    case MENU_DETAILS:
      // Scroll dans les détails
      if (isButtonPressed(BTN_UP)) {
        if (scrollOffset > 0) {
          scrollOffset--;
        }
      }
      else if (isButtonPressed(BTN_DOWN)) {
        // Calculer nombre total de lignes (titre + switches + séparateur + description)
        char descBuffer[256];
        readStringFromProgmem((const char*)pgm_read_ptr(&MODE_HELP[selectedMode].description), descBuffer, sizeof(descBuffer));
        uint8_t descLines = countLines(descBuffer);
        uint8_t totalLines = 3 + descLines; // 3 lignes fixes + description
        uint8_t visibleLines = 7;
        uint8_t maxScroll = (totalLines > visibleLines) ? (totalLines - visibleLines) : 0;
        
        if (scrollOffset < maxScroll) {
          scrollOffset++;
        }
      }
      else if (isButtonPressed(BTN_ENTER) || isButtonPressed(BTN_MENU)) {
        currentMenuState = MENU_LIST;
        scrollOffset = 0;
        Serial.println("Retour à la liste");
      }
      break;
      
    case MENU_WIFI_CONFIG:
      // Actions dans le menu WiFi
      if (isButtonPressed(BTN_ENTER)) {
        // Lancer WiFiManager
        Serial.println("Lancement WiFiManager...");
        extern WiFiManager wifiManager;
        wifiManager.resetSettings(); // Efface config actuelle
        wifiManager.setConfigPortalTimeout(180); // 3 minutes timeout
        if (wifiManager.startConfigPortal("PoulpyLights-Setup")) {
          Serial.println("WiFi reconfiguré avec succès");
          Serial.printf("Nouvelle IP: %s\n", WiFi.localIP().toString().c_str());
        } else {
          Serial.println("Échec reconfiguration WiFi");
        }
        // Rester dans le menu pour voir le résultat
      }
      else if (isButtonPressed(BTN_MENU)) {
        // Navigation cyclique : WIFI_CONFIG → OFFSET_CONFIG
        // Réinitialiser les états de maintien
        buttonIsHeld[BTN_UP] = false;
        buttonIsHeld[BTN_DOWN] = false;
        buttonHoldStart[BTN_UP] = 0;
        buttonHoldStart[BTN_DOWN] = 0;
        buttonLastRepeat[BTN_UP] = 0;
        buttonLastRepeat[BTN_DOWN] = 0;
        currentMenuState = MENU_OFFSET_CONFIG;
        Serial.println("Entrée dans menu OFFSET ESPNOW");
      }
      break;
      
    case MENU_OTA_UPDATE:
      // Menu OTA simplifié : uniquement "Mise à jour vers dernière version"
      if (isButtonPressed(BTN_ENTER)) {
        // Lancer mise à jour vers dernière version (même procédure que web interface)
        Serial.println("========== Lancement OTA UPDATE LATEST depuis menu OLED ==========");
        performOTAUpdateLatest();
      }
      else if (isButtonPressed(BTN_MENU)) {
        // Navigation cyclique : OTA_UPDATE → HIDDEN (fin du cycle)
        currentMenuState = MENU_HIDDEN;
        Serial.println("Retour à l'affichage normal");
      }
      break;
      
  }
}

// Fonction pour lancer la mise à jour OTA vers la dernière version
// Utilise exactement la même procédure que l'interface web (handleOTAUpdateLatestAPI)
void performOTAUpdateLatest() {
  Serial.println("========== OTA UPDATE LATEST depuis menu OLED ==========");
  
  // Vérifier WiFi connecté
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("ERREUR: WiFi non connecté");
    return;
  }
  
  // Réinitialiser l'état du menu
  currentMenuState = MENU_HIDDEN;
  
  // URLs statiques vers les derniers fichiers (exactement comme dans web_interface.cpp)
  String firmwareUrl = "http://poulpylights.gaetanstreel.com/ota/last_firmware.bin";
  String littlefsUrl = "http://poulpylights.gaetanstreel.com/ota/last_littlefs.bin";
  
  Serial.println("Démarrage OTA Update Latest (dernière version)");
  Serial.printf("Firmware URL: %s\n", firmwareUrl.c_str());
  Serial.printf("LittleFS URL: %s\n", littlefsUrl.c_str());
  
  // Appeler la fonction d'OTA dans web_interface.cpp (la même qui fonctionne pour le web)
  extern void performOTAUpdate(const char* firmwareURL, const char* littlefsURL);
  ::performOTAUpdate(firmwareUrl.c_str(), littlefsUrl.c_str());
  
  // Cette ligne ne sera jamais atteinte si la mise à jour réussit (redémarrage)
  Serial.println("========== FIN OTA UPDATE LATEST ==========");
}

// ========== AFFICHAGE ==========

void displayMenuList(Adafruit_SSD1306& display) {
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  
  // Titre
  display.println(F("=== AIDE MODES ==="));
  display.println();
  
  // Calculer la fenêtre visible (4 items maintenant, car pas de code switches)
  uint8_t visibleItems = 4;
  uint8_t firstVisible = 0;
  if (selectedMode >= visibleItems) {
    firstVisible = selectedMode - visibleItems + 1;
  }
  
  // Limiter si on est vers la fin
  if (firstVisible + visibleItems > NUM_MODES) {
    firstVisible = NUM_MODES - visibleItems;
  }
  
  // Afficher modes visibles
  for (uint8_t i = 0; i < visibleItems && (firstVisible + i) < NUM_MODES; i++) {
    uint8_t modeIdx = firstVisible + i;
    
    // Lire nom depuis PROGMEM
    char name[20];
    readStringFromProgmem((const char*)pgm_read_ptr(&MODE_HELP[modeIdx].name), name, sizeof(name));
    
    // Format simplifié : ">2 Nom" ou " 2 Nom"
    if (modeIdx == selectedMode) {
      display.printf(">%d %s\n", modeIdx, name);
    } else {
      display.printf(" %d %s\n", modeIdx, name);
    }
  }
  
  // Indicateur position en bas
  display.println();
  display.setCursor(40, 56);
  display.printf("%d/%d", selectedMode + 1, NUM_MODES);
  
  display.display();
}

void displayModeDetails(Adafruit_SSD1306& display) {
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  
  // Lire données depuis PROGMEM
  char code[5];
  char name[20];
  char descBuffer[256];
  
  readStringFromProgmem((const char*)pgm_read_ptr(&MODE_HELP[selectedMode].switchCode), code, sizeof(code));
  readStringFromProgmem((const char*)pgm_read_ptr(&MODE_HELP[selectedMode].name), name, sizeof(name));
  readStringFromProgmem((const char*)pgm_read_ptr(&MODE_HELP[selectedMode].description), descBuffer, sizeof(descBuffer));
  
  // Construire toutes les lignes dans un tableau
  char allLines[20][64]; // Max 20 lignes de 64 chars
  uint8_t totalLines = 0;
  
  // Ligne 1: Titre
  snprintf(allLines[totalLines++], 64, "Mode %d: %s", selectedMode, name);
  
  // Ligne 2: Switches
  snprintf(allLines[totalLines++], 64, "Switches: %s", code);
  
  // Ligne 3: Séparateur
  snprintf(allLines[totalLines++], 64, "---");
  
  // Lignes suivantes: Description
  char descBufferCopy[256];
  strcpy(descBufferCopy, descBuffer);
  char* line = strtok(descBufferCopy, "\n");
  while (line != NULL && totalLines < 20) {
    strncpy(allLines[totalLines++], line, 63);
    allLines[totalLines - 1][63] = '\0';
    line = strtok(NULL, "\n");
  }
  
  // Afficher 7 lignes visibles avec scroll
  uint8_t visibleLines = 7;
  for (uint8_t i = 0; i < visibleLines && (scrollOffset + i) < totalLines; i++) {
    display.println(allLines[scrollOffset + i]);
  }
  
  // Indicateur scroll en bas
  if (totalLines > visibleLines) {
    display.setCursor(100, 56);
    if (scrollOffset > 0) display.print(F("^"));
    if (scrollOffset < totalLines - visibleLines) display.print(F("v"));
  }
  
  display.display();
}

void displayWiFiConfig(Adafruit_SSD1306& display) {
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  
  // Titre
  display.println(F("=== CONFIG WIFI ==="));
  display.println();
  
  // Informations WiFi actuelles (compact pour tenir sur l'écran)
  wifi_mode_t mode = WiFi.getMode();
  
  if (mode == WIFI_MODE_STA || mode == WIFI_MODE_APSTA) {
    if (WiFi.status() == WL_CONNECTED) {
      // WiFi connecté : afficher SSID, IP, signal
      display.printf("WiFi: %s\n", WiFi.SSID().c_str());
      display.printf("IP: %s\n", WiFi.localIP().toString().c_str());
      display.printf("Signal: %d dBm\n", WiFi.RSSI());
    } else {
      // Mode STA mais pas connecté
      display.println(F("WiFi: Non connecte"));
      display.println(F("Mode: STA"));
    }
  } else if (mode == WIFI_MODE_AP) {
    // Mode AP uniquement
    display.println(F("Mode: AP seulement"));
    display.println(F("Pas de WiFi local"));
  } else {
    // WiFi désactivé
    display.println(F("WiFi: Desactive"));
    display.println(F("Mode incompatible"));
  }
  
  display.println();
  
  // Action disponible (compact)
  display.println(F(">ENTER: Changer"));
  
  display.display();
}

void displayOffsetConfig(Adafruit_SSD1306& display) {
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  display.println(F("=== OFFSET ESPNOW ==="));
  display.println();
  display.println(F("Adresse DMX 1er canal"));
  display.println();
  display.setTextSize(2);
  display.print(getDMXOffset() + 1);
  display.println();
  display.setTextSize(1);
  display.println(F("UP/DOWN: +/-"));
  display.println(F("ENTER/MENU: Quitter"));
  display.display();
}

void displayChannelConfig(Adafruit_SSD1306& display) {
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  display.println(F("=== CANAL WIFI ==="));
  display.println();
  display.println(F("Canal a diffuser"));
  display.println();
  display.setTextSize(2);
  display.print(selectedChannel);
  display.println();
  display.setTextSize(1);
  display.println(F("UP/DOWN: +/-"));
  display.println(F("ENTER: Diffuser"));
  display.println(F("MENU: Suivant"));
  display.display();
}

void displayOTAUpdate(Adafruit_SSD1306& display) {
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  
  display.println(F("=== OTA UPDATE ==="));
  display.println();
  
  // Vérifier WiFi connecté
  if (WiFi.status() != WL_CONNECTED) {
    display.println(F("WiFi: Non connecte"));
    display.println(F("Impossible"));
    display.println();
    display.println(F(">MENU: Retour"));
    display.display();
    return;
  }
  
  // Afficher IP
  display.printf("WiFi: OK\n");
  display.printf("IP: %s\n", WiFi.localIP().toString().c_str());
  display.println();
  
  // Options
  display.println(F(">ENTER: Latest"));
  display.println(F("        version"));
  
  display.display();
}

// Fonction displayOTASelectVersion supprimée (plus nécessaire)

void displayMenuScreen(Adafruit_SSD1306& display) {
  switch (currentMenuState) {
    case MENU_LIST:
      displayMenuList(display);
      break;
      
    case MENU_OFFSET_CONFIG:
      displayOffsetConfig(display);
      break;

    case MENU_CHANNEL_CONFIG:
      displayChannelConfig(display);
      break;

    case MENU_DETAILS:
      displayModeDetails(display);
      break;
      
    case MENU_WIFI_CONFIG:
      displayWiFiConfig(display);
      break;
      
    case MENU_OTA_UPDATE:
      displayOTAUpdate(display);
      break;
      
    default:
      // Ne devrait pas arriver
      break;
  }
}

// ========== ÉTAT ==========

bool isMenuActive() {
  return currentMenuState != MENU_HIDDEN;
}


