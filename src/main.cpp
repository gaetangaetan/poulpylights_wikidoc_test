/**
 * PoulpyLights v3.0 - Système modulaire avec modes multiples
 * Architecture simplifiée avec séparation claire des responsabilités
 */

#include <Arduino.h>
#include <EEPROM.h>
#include <WiFi.h>
#include <WiFiManager.h>
#include <esp_now.h>
#include <ArtnetWifi.h>
#include <LittleFS.h>

// Modules du projet
#include "config.h"
#include "modes.h"
#include "mode_handlers.h"
#include "dmx_manager.h"
#include "web_interface.h"
#include "display_manager.h"
#include "espnow_groups.h"
#include "menu_manager.h"
#include "debug.h"

// ========== VARIABLES GLOBALES ==========

// ESP-NOW
uint8_t broadcastAddress[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
esp_now_peer_info_t peerInfo;

// Flag pour détecter la réception de paquets
bool packetReceived = false;

// WiFi Manager
WiFiManager wifiManager;

// ArtNet
ArtnetWifi artnet;
uint8_t artnetvalues[DMX_CHANNELS] = {0};
bool newArtNetDataReceived = false;

// Timing
unsigned long lastDisplayUpdate = 0;
unsigned long bootTime = 0; // Timestamp du démarrage pour stabilisation réseau
int g_dmxEspnowOffset = 0; // Offset configurable DMX -> ESP-NOW
int editingDMXOffset = -1; // Offset en cours d'édition (-1 = pas d'édition active)

// Variables pour gestion des boutons avec répétition (mode 0)
unsigned long btnUpHoldStart = 0;
unsigned long btnDownHoldStart = 0;
unsigned long btnUpLastRepeat = 0;
unsigned long btnDownLastRepeat = 0;
bool btnUpWasPressed = false;
bool btnDownWasPressed = false;

// Constantes pour répétition des boutons
#define BTN_HOLD_INITIAL_DELAY 500   // Délai avant première répétition (ms)
#define BTN_REPEAT_SLOW 200          // Répétition lente (ms)
#define BTN_REPEAT_MEDIUM 100        // Répétition moyenne (ms)
#define BTN_REPEAT_FAST 30           // Répétition rapide (ms)
#define BTN_ACCEL_THRESHOLD_1 2000   // Seuil pour répétition moyenne (ms)
#define BTN_ACCEL_THRESHOLD_2 4000   // Seuil pour répétition rapide (ms)

void loadDMXOffsetFromEEPROM() {
  int storedOffset = EEPROM.readInt(EEPROM_DMX_OFFSET);
  if (storedOffset < 0 || storedOffset >= DMX_CHANNELS) {
    storedOffset = 0;
    EEPROM.writeInt(EEPROM_DMX_OFFSET, storedOffset);
    EEPROM.commit();
    Serial.println("Offset invalide détecté, réinitialisation à 0");
  }
  g_dmxEspnowOffset = storedOffset;
  Serial.printf("Offset DMX -> ESP-NOW chargé: %d\n", g_dmxEspnowOffset);
}

void setDMXOffset(int offset) {
  if (offset < 0) offset = 0;
  if (offset >= DMX_CHANNELS) offset = DMX_CHANNELS - 1;
  if (g_dmxEspnowOffset != offset) {
    g_dmxEspnowOffset = offset;
    EEPROM.writeInt(EEPROM_DMX_OFFSET, g_dmxEspnowOffset);
    EEPROM.commit();
    Serial.printf("Offset DMX -> ESP-NOW modifié: %d\n", g_dmxEspnowOffset);
  }
}

// Version sans commit pour le menu (commit fait à la sortie)
void setDMXOffsetNoCommit(int offset) {
  if (offset < 0) offset = 0;
  if (offset >= DMX_CHANNELS) offset = DMX_CHANNELS - 1;
  if (g_dmxEspnowOffset != offset) {
    g_dmxEspnowOffset = offset;
    EEPROM.writeInt(EEPROM_DMX_OFFSET, g_dmxEspnowOffset);
    Serial.printf("Offset DMX -> ESP-NOW modifié: %d\n", g_dmxEspnowOffset);
  }
}

int getDMXOffset() {
  return g_dmxEspnowOffset;
}

// ========== STATISTIQUES ESP-NOW ==========
unsigned long espnowPacketsSent = 0;         // Total paquets envoyés
unsigned long espnowPacketsFailed = 0;       // Total paquets échoués
unsigned long espnowPacketsPerSecond = 0;    // Paquets envoyés depuis dernière stat
unsigned long lastEspnowStatsTime = 0;       // Timestamp dernier affichage stats

// ========== CALLBACKS ESP-NOW ==========

void OnDataSent(const uint8_t *mac_addr, esp_now_send_status_t status) {
  if (!mac_addr) return;
  
  if (status == ESP_NOW_SEND_SUCCESS) {
    espnowPacketsSent++;
    espnowPacketsPerSecond++;
  } else {
    espnowPacketsFailed++;
  }
}

// Flag global pour détecter la réception (déclaré plus haut)

void OnDataRecv(const uint8_t *mac, const uint8_t *incomingData, int len) {
  // Marquer qu'on a reçu un paquet
  packetReceived = true;
  
  // Log de TOUS les paquets reçus (toujours actif pour diagnostiquer)
  Serial.printf("📥 ESP-NOW RX: len=%d de %02X:%02X:%02X:%02X:%02X:%02X\n", 
                len, mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
  
  if (len >= sizeof(struct_dmx_packet)) {
    struct_dmx_packet* packet = (struct_dmx_packet*)incomingData;
    
    // Log des premiers bytes
    Serial.printf("  data[0-3]: 0x%02X 0x%02X 0x%02X 0x%02X\n",
                  packet->data[0], packet->data[1], packet->data[2], packet->data[3]);
    
    // Vérifier si c'est un paquet avec signature PoulpyLights
    if (packet->data[0] == SIGNATURE_A && 
        packet->data[1] == SIGNATURE_B && 
        packet->data[2] == SIGNATURE_C) {
      
      uint8_t cmdType = packet->data[3];
      
      // Traiter les réponses MAC (pour la découverte)
      if (cmdType == RESPONSE_MAC_CMD) {
        Serial.printf("========== RESPONSE_MAC_CMD REÇU ==========\n");
        Serial.printf("  MAC: %02X:%02X:%02X:%02X:%02X:%02X\n", 
                      mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
        Serial.printf("  Canal WiFi: %d\n", WiFi.channel());
        Serial.printf("  Mode WiFi: %d\n", WiFi.getMode());
        Serial.printf("  discoveryActive: %s\n", discoveryActive ? "OUI" : "NON");
        
        // Le numéro de groupe est dans data[10]
        uint8_t groupNumber = packet->data[10];
        Serial.printf("  Groupe: %d\n", groupNumber);
        
        // Ajouter ce récepteur à la liste même si discoveryActive est false
        // (pour permettre la découverte même si le flag n'est pas activé)
        bool isNewReceiver = addDiscoveredReceiver(mac, groupNumber);
        Serial.printf("✅ Récepteur ajouté à la liste: %s (Groupe %d)\n", 
                     getMACString(mac).c_str(), groupNumber);
        
        // Si c'est un nouveau receiver, demander ses infos complètes
        if (isNewReceiver) {
          Serial.printf("📡 Demande des infos complètes pour %s...\n", getMACString(mac).c_str());
          sendGetInfo(mac);
        }
        
        if (!discoveryActive) {
          Serial.println("⚠️  Note: discoveryActive était false, mais récepteur ajouté quand même");
        }
        Serial.println("===========================================");
      }
      // Traiter les nouvelles réponses (plage 0xD0-0xDF)
      else if (cmdType >= 0xD0 && cmdType <= 0xDF) {
        DEBUG_SERIAL("  -> Nouvelle réponse détectée: 0x%02X\n", cmdType);
        processReceiverResponse(mac, packet->data, sizeof(packet->data));
      }
    }
  } else {
    DEBUG_SERIAL("  -> Taille trop petite (attendu: %d)\n", sizeof(struct_dmx_packet));
  }
}

// ========== CALLBACK ARTNET ==========

void onDmxFrame(uint16_t universe, uint16_t length, uint8_t sequence, uint8_t *data) {
  // Copier données ArtNet
  memcpy(artnetvalues, data, min(length, (uint16_t)DMX_CHANNELS));
  newArtNetDataReceived = true;
}

// ========== SETUP ==========

void setup() {
  Serial.begin(115200);
  delay(1000);
  
  // Enregistrer le timestamp de démarrage pour stabilisation réseau
  bootTime = millis();
  
  DEBUG_SERIAL_LN("\n\n=================================");
  DEBUG_SERIAL_LN("PoulpyLights v43 - Démarrage");
  Serial.println("=================================\n");
  
  // Initialisation EEPROM
  EEPROM.begin(EEPROM_SIZE);
  loadDMXOffsetFromEEPROM();
  
  // Initialisation des locked channels
  initLockedChannels();

  // Charger les préférences de debug Serial depuis EEPROM
  loadSerialDebugFromEEPROM();
  
  // Initialisation display OLED AVANT tout
  initDisplay();
  
  // Initialisation menu manager
  initMenuManager();
  
  // Configuration des switches en entrée avec pull-up
  pinMode(SWITCH_1_PIN, INPUT_PULLUP);
  pinMode(SWITCH_2_PIN, INPUT_PULLUP);
  pinMode(SWITCH_3_PIN, INPUT_PULLUP);
  pinMode(SWITCH_4_PIN, INPUT_PULLUP);
  
  // Lecture du mode depuis les switches
  currentMode = readModeFromSwitches();
  Serial.printf("\nMode sélectionné: %d (%s)\n\n", currentMode, MODES[currentMode].name);
  
  // Initialisation selon le mode (initialise WiFi si nécessaire)
  initializeMode(currentMode);
  
  // Vérification OTA LittleFS en attente (APRÈS initialisation WiFi)
  uint8_t littlefsPending = EEPROM.read(EEPROM_OTA_LITTLEFS_PENDING);
  Serial.printf("🔍 Vérification flag LittleFS OTA: %d\n", littlefsPending);
  
  // Nettoyer le flag si valeur invalide (corruption EEPROM)
  if (littlefsPending != 0 && littlefsPending != 1) {
    Serial.printf("⚠️ Flag LittleFS invalide (%d), nettoyage...\n", littlefsPending);
    EEPROM.write(EEPROM_OTA_LITTLEFS_PENDING, 0);
    EEPROM.commit();
    littlefsPending = 0;
  }
  
  if (littlefsPending == 1) {
    Serial.println("⚠️ LittleFS OTA en attente - Mise à jour nécessaire!");
    
    // Attendre que WiFi soit connecté si nécessaire
    if (WiFi.status() != WL_CONNECTED) {
      Serial.println("⏳ Attente connexion WiFi pour mise à jour LittleFS...");
      
      // Afficher sur OLED
      extern Adafruit_SSD1306 display;
      display.clearDisplay();
      display.setCursor(0, 0);
      display.setTextSize(1);
      display.println(F("LITTLEFS UPDATE"));
      display.println(F("Waiting WiFi..."));
      display.display();
      
      // Attendre jusqu'à 30 secondes pour connexion WiFi
      unsigned long wifiTimeout = millis() + 30000;
      while (WiFi.status() != WL_CONNECTED && millis() < wifiTimeout) {
        delay(500);
        Serial.print(".");
      }
      
      if (WiFi.status() != WL_CONNECTED) {
        Serial.println("\n❌ Timeout connexion WiFi - Impossible de mettre à jour LittleFS");
        display.clearDisplay();
        display.setCursor(0, 0);
        display.setTextSize(1);
        display.println(F("LITTLEFS UPDATE"));
        display.println(F("WiFi timeout!"));
        display.display();
        delay(5000);
        // Effacer le flag quand même pour éviter boucle infinie
        EEPROM.write(EEPROM_OTA_LITTLEFS_PENDING, 0);
        EEPROM.commit();
      }
    }
    
    // Si WiFi est connecté, lancer la mise à jour
    if (WiFi.status() == WL_CONNECTED) {
      // Afficher sur OLED
      extern Adafruit_SSD1306 display;
      display.clearDisplay();
      display.setCursor(0, 0);
      display.setTextSize(1);
      display.println(F("LITTLEFS UPDATE"));
      display.println(F("Pending..."));
      display.display();
      
      // Lire la VERSION depuis EEPROM (pas l'URL complète)
      String littlefsVersion;
      for (uint8_t i = 0; i < EEPROM_OTA_VERSION_SELECTED_SIZE; i++) {
        char c = EEPROM.read(EEPROM_OTA_VERSION_SELECTED + i);
        if (c == '\0') break;
        littlefsVersion += c;
      }
      
      if (littlefsVersion.length() > 0) {
        Serial.printf("Version LittleFS depuis EEPROM: %s\n", littlefsVersion.c_str());
        
        // Reconstruire l'URL depuis la version sauvegardée
        String littlefsUrl = String(OTA_BASE_URL) + "?action=download&type=littlefs&version=" + littlefsVersion + "&token=" + String(OTA_TOKEN);
        Serial.printf("URL LittleFS reconstruite: %s\n", littlefsUrl.c_str());
        Serial.printf("WiFi connecté: %s\n", WiFi.localIP().toString().c_str());
        
        // Lancer la mise à jour LittleFS
        // NOTE: performLittleFSUpdate() effacera le flag si succès, ou le conservera si échec
        performLittleFSUpdate(littlefsUrl.c_str());
        
        // Le flag sera effacé par performLittleFSUpdate() en cas de succès
        // Si on arrive ici, c'est que la mise à jour a échoué ou a redémarré
        // Si échec, le flag est conservé pour réessayer au prochain démarrage
      } else {
        Serial.println("❌ Version LittleFS vide dans EEPROM");
        // Effacer le flag si version vide
        EEPROM.write(EEPROM_OTA_LITTLEFS_PENDING, 0);
        EEPROM.commit();
      }
    }
  }
  
  // Initialisation LittleFS (après mise à jour si nécessaire)
  if (!LittleFS.begin(true)) {
    Serial.println("Erreur LittleFS");
  } else {
    Serial.println("LittleFS initialisé");
    
    // DEBUG: Lister les fichiers JS pour vérifier qlc-importer.js
    Serial.println("\n📁 Listing fichiers /js/:");
    File jsDir = LittleFS.open("/js");
    if (jsDir && jsDir.isDirectory()) {
      File file = jsDir.openNextFile();
      while (file) {
        if (!file.isDirectory()) {
          Serial.printf("  - %s (%d bytes)\n", file.name(), file.size());
        }
        file = jsDir.openNextFile();
      }
    } else {
      Serial.println("  ❌ Impossible d'ouvrir /js/");
    }
    Serial.println();
  }
  
  // Affichage des informations du mode
  displayModeInfo();
  
  Serial.println("\n=== Système prêt ===\n");
}

// ========== LOOP ==========

void loop() {
  // Traitement menu (priorité haute)
  updateMenuManager();
  
  // Mode handler (seulement si menu inactif)
  if (!isMenuActive()) {
    // Vérification changement de mode (redémarrage automatique)
    checkModeChange();
    
    // Gestion des boutons pour mode 0 (édition adresse DMX avec répétition)
    if (currentMode == MODE_DMX_TO_ESPNOW) {
      unsigned long now = millis();
      bool upPressed = digitalRead(BUTTON_2_PIN) == LOW;
      bool downPressed = digitalRead(BUTTON_3_PIN) == LOW;
      bool enterPressed = digitalRead(BUTTON_4_PIN) == LOW;
      
      // === Bouton UP ===
      if (upPressed) {
        bool shouldIncrement = false;
        
        if (!btnUpWasPressed) {
          // Premier appui : incrémenter immédiatement
          shouldIncrement = true;
          btnUpHoldStart = now;
          btnUpLastRepeat = now;
          btnUpWasPressed = true;
        } else {
          // Bouton maintenu : vérifier si on doit répéter
          unsigned long holdDuration = now - btnUpHoldStart;
          if (holdDuration >= BTN_HOLD_INITIAL_DELAY) {
            // Déterminer la vitesse de répétition
            unsigned long repeatDelay;
            if (holdDuration >= BTN_ACCEL_THRESHOLD_2) {
              repeatDelay = BTN_REPEAT_FAST;
            } else if (holdDuration >= BTN_ACCEL_THRESHOLD_1) {
              repeatDelay = BTN_REPEAT_MEDIUM;
            } else {
              repeatDelay = BTN_REPEAT_SLOW;
            }
            
            if (now - btnUpLastRepeat >= repeatDelay) {
              shouldIncrement = true;
              btnUpLastRepeat = now;
            }
          }
        }
        
        if (shouldIncrement) {
          if (editingDMXOffset < 0) {
            editingDMXOffset = getDMXOffset();
          }
          if (editingDMXOffset < DMX_CHANNELS - 1) {
            editingDMXOffset++;
          }
        }
      } else {
        // Bouton relâché
        btnUpWasPressed = false;
        btnUpHoldStart = 0;
      }
      
      // === Bouton DOWN ===
      if (downPressed) {
        bool shouldDecrement = false;
        
        if (!btnDownWasPressed) {
          // Premier appui : décrémenter immédiatement
          shouldDecrement = true;
          btnDownHoldStart = now;
          btnDownLastRepeat = now;
          btnDownWasPressed = true;
        } else {
          // Bouton maintenu : vérifier si on doit répéter
          unsigned long holdDuration = now - btnDownHoldStart;
          if (holdDuration >= BTN_HOLD_INITIAL_DELAY) {
            // Déterminer la vitesse de répétition
            unsigned long repeatDelay;
            if (holdDuration >= BTN_ACCEL_THRESHOLD_2) {
              repeatDelay = BTN_REPEAT_FAST;
            } else if (holdDuration >= BTN_ACCEL_THRESHOLD_1) {
              repeatDelay = BTN_REPEAT_MEDIUM;
            } else {
              repeatDelay = BTN_REPEAT_SLOW;
            }
            
            if (now - btnDownLastRepeat >= repeatDelay) {
              shouldDecrement = true;
              btnDownLastRepeat = now;
            }
          }
        }
        
        if (shouldDecrement) {
          if (editingDMXOffset < 0) {
            editingDMXOffset = getDMXOffset();
          }
          if (editingDMXOffset > 0) {
            editingDMXOffset--;
          }
        }
      } else {
        // Bouton relâché
        btnDownWasPressed = false;
        btnDownHoldStart = 0;
      }
      
      // === Bouton ENTER : Sauvegarder ===
      static bool enterWasPressed = false;
      if (enterPressed && !enterWasPressed && editingDMXOffset >= 0) {
        setDMXOffset(editingDMXOffset);
        editingDMXOffset = -1;
        Serial.printf("Adresse DMX sauvegardée: %d\n", getDMXOffset() + 1);
      }
      enterWasPressed = enterPressed;
      
    } else {
      // Réinitialiser l'édition si on change de mode
      editingDMXOffset = -1;
      btnUpWasPressed = false;
      btnDownWasPressed = false;
    }
    
    // Exécution du gestionnaire du mode actuel
    switch(currentMode) {
      case MODE_DMX_TO_ESPNOW:
        handleMode0_DMXtoESPNOW();
        break;
        
      case MODE_WEB_WIFI_TO_DMX:
        handleMode1_WebWiFitoDMX();
        break;
        
      case MODE_WEB_WIFI_TO_DMX_ESPNOW:
        handleMode2_WebWiFitoDMXESPNOW();
        break;
        
      case MODE_WEB_AP_TO_DMX:
        handleMode3_WebAPtoDMX();
        break;
        
      case MODE_WEB_AP_TO_DMX_ESPNOW:
        handleMode4_WebAPtoDMXESPNOW();
        break;
        
      case MODE_ARTNET_TO_DMX:
        handleMode5_ArtNettoDMX();
        break;
        
      case MODE_ARTNET_TO_DMX_ESPNOW:
        handleMode6_ArtNettoDMXESPNOW();
        break;
        
      default:
        Serial.printf("Mode %d non géré\n", currentMode);
        delay(1000);
        break;
    }
  }
  
  // Mise à jour de l'affichage OLED
  if (millis() - lastDisplayUpdate > 100) {
    updateDisplay();
    lastDisplayUpdate = millis();
  }
  
  // ========== STATISTIQUES ESP-NOW (toutes les secondes) ==========
  if (millis() - lastEspnowStatsTime >= 1000) {
    DEBUG_SERIAL("📡 ESP-NOW Stats | Canal WiFi: %d | Paquets/sec: %lu | Total: %lu | Échecs: %lu\n",
                  WiFi.channel(),
                  espnowPacketsPerSecond,
                  espnowPacketsSent,
                  espnowPacketsFailed);
    
    espnowPacketsPerSecond = 0;  // Reset compteur par seconde
    lastEspnowStatsTime = millis();
  }
  
  // Laisser du temps au système
  yield();
}
