#include "modes.h"
#include "config.h"
#include "dmx_manager.h"
#include "web_interface.h"
#include "espnow_groups.h"
#include "dmx_console.h"
#include <WiFi.h>
#include <WiFiManager.h>
#include <ESPmDNS.h>
#include <esp_now.h>
#include <ArtnetWifi.h>
#include <AsyncTCP.h>
#include <ESPAsyncWebServer.h>

// Déclaration externe des callbacks ESP-NOW
extern void OnDataSent(const uint8_t *mac_addr, esp_now_send_status_t status);
extern void OnDataRecv(const uint8_t *mac, const uint8_t *incomingData, int len);
extern void onDmxFrame(uint16_t universe, uint16_t length, uint8_t sequence, uint8_t *data);
extern uint8_t broadcastAddress[];
extern ArtnetWifi artnet;
extern WiFiManager wifiManager;

// Serveur async et WebSocket global pour DMX Console
AsyncWebServer* asyncServer = nullptr;
AsyncWebSocket* dmxWebSocket = nullptr;

// Variable du mode actuel
uint8_t currentMode = 0;

// Configuration de chaque mode
const ModeConfig MODES[] = {
  {"DMX->ESPNOW", true, true, false, false, false, false, false, ""},
  {"Web(WiFi)->DMX", false, false, true, true, true, false, false, ""},
  {"Web(WiFi)->DMX+ESPNOW", true, false, true, true, true, false, false, ""},
  {"Web(AP)->DMX", false, false, true, true, false, true, false, "PoulpyLights-DMX"},
  {"Web(AP)->DMX+ESPNOW", true, false, true, true, false, true, false, "PoulpyLights-ESPNOW"},
  {"ArtNet->DMX", false, false, true, false, true, false, true, ""},
  {"ArtNet->DMX+ESPNOW", true, false, true, false, true, false, true, ""}
};

// Lecture du mode depuis les switches (lecture binaire)
uint8_t readModeFromSwitches() {
  // Lecture inversée car pull-up (LOW = activé)
  uint8_t sw1 = !digitalRead(SWITCH_1_PIN);
  uint8_t sw2 = !digitalRead(SWITCH_2_PIN);
  uint8_t sw3 = !digitalRead(SWITCH_3_PIN);
  uint8_t sw4 = !digitalRead(SWITCH_4_PIN);
  
  // Conversion binaire: SW1=MSB, SW4=LSB
  return (sw1 << 3) | (sw2 << 2) | (sw3 << 1) | sw4;
}

// Détection de changement de mode avec redémarrage
void checkModeChange() {
  uint8_t newMode = readModeFromSwitches();
  if (newMode != currentMode) {
    Serial.printf("Changement de mode détecté: %d -> %d\n", currentMode, newMode);
    Serial.println("Redémarrage dans 2 secondes...");
    delay(2000);
    ESP.restart();
  }
}

// Initialisation selon le mode
void initializeMode(uint8_t mode) {
  if (mode > 6) {
    Serial.printf("Mode %d non implémenté, utilisation du mode 0\n", mode);
    mode = 0;
    currentMode = 0;
  }
  
  const ModeConfig& cfg = MODES[mode];
  Serial.printf("Initialisation mode %d: %s\n", mode, cfg.name);
  
  // En mode 0, on diffère l'init DMX après la diffusion du canal
  // car la tâche DMX (priorité 12) interfère avec les opérations WiFi
  bool deferDMXInit = (mode == MODE_DMX_TO_ESPNOW);
  
  // 1. Configuration DMX Input (sauf en mode 0 où c'est différé)
  if (cfg.needsDMXInput && !deferDMXInit) {
    Serial.println("  - Init DMX Input");
    initDMXInput();
  }
  
  // 2. Configuration DMX Output
  if (cfg.needsDMXOutput) {
    Serial.println("  - Init DMX Output");
    initDMXOutput();
  }
  
  // 3. Configuration WiFi ET ESP-NOW (dans l'ordre de l'ancien code)
  
  // ÉTAPE 3A : Configuration WiFi initiale en mode STA
  if (cfg.needsWiFiLocal) {
    Serial.println("  - Init WiFi Local (mode STA)");
    WiFi.mode(WIFI_STA);  // Commencer en STA, comme l'ancien code
    WiFi.disconnect();
    delay(100);
    
    wifiManager.setConfigPortalTimeout(60);
    wifiManager.setConnectTimeout(20);
    
    if (wifiManager.autoConnect("PoulpyLights-Setup")) {
      Serial.print("  - Connecté au WiFi: ");
      Serial.println(WiFi.SSID());
      Serial.print("  - IP: ");
      Serial.println(WiFi.localIP());
      
      // Configuration mDNS
      if (MDNS.begin("poulpylights")) {
        Serial.println("  - mDNS: http://poulpylights.local");
        MDNS.addService("http", "tcp", 80);
      }
    } else {
      Serial.println("  - Échec connexion WiFi - WiFiManager a créé un AP");
    }
  } else if (cfg.needsESPNOW && !cfg.needsAP) {
    // Mode 0 : WiFi STA minimal pour ESP-NOW uniquement
    Serial.println("  - Init WiFi STA minimal pour ESP-NOW");
    WiFi.mode(WIFI_STA);
    WiFi.disconnect();
    delay(100);
    
    // Forcer le canal 1 pour ESP-NOW
    esp_wifi_set_channel(1, WIFI_SECOND_CHAN_NONE);
    delay(500);
    
    Serial.print("  - Canal WiFi: ");
    Serial.println(WiFi.channel());
  }
  
  // ÉTAPE 3B : Si besoin d'un AP ET d'ESP-NOW (mode 4), créer l'AP AVANT ESP-NOW
  // Pour les modes qui ont besoin à la fois d'ESP-NOW et d'un AP, l'AP doit être créé avant ESP-NOW
  if (cfg.needsAP && cfg.needsESPNOW) {
    Serial.println("  - Init Access Point (AVANT ESP-NOW pour mode AP+ESPNOW)");
    
    // Mode AP_STA pour permettre ESP-NOW + AP
    WiFi.mode(WIFI_AP_STA);
    WiFi.softAP(cfg.apName, "12345678");
    delay(500);
    Serial.print("  - AP: ");
    Serial.println(cfg.apName);
    Serial.print("  - IP: ");
    Serial.println(WiFi.softAPIP());
    Serial.printf("  - Canal: %d\n", WiFi.channel());
  }
  
  // ÉTAPE 3C : Initialiser ESP-NOW
  if (cfg.needsESPNOW) {
    Serial.println("  - Init ESP-NOW");
    
    // Déterminer le canal WiFi à utiliser AVANT de changer de mode
    // Si connecté au WiFi local, utiliser le canal du routeur, sinon canal 1
    uint8_t espnowChannel = WiFi.channel();  // Récupérer le canal actuel
    
    if (espnowChannel == 0 || espnowChannel > 13) {
      espnowChannel = 1;  // Fallback sur canal 1 si invalide
      Serial.println("  - Canal invalide, utilisation du canal 1 par défaut");
    } else {
      Serial.printf("  - Canal WiFi détecté: %d\n", espnowChannel);
    }
    
    // CRITIQUE : Pour recevoir des paquets ESP-NOW, il FAUT un AP actif
    // Créer un AP temporaire si on est en mode STA uniquement (et qu'on n'a pas déjà créé l'AP)
    if (WiFi.getMode() == WIFI_STA && !cfg.needsAP) {
      Serial.println("  - Passage en WIFI_AP_STA pour ESP-NOW RX");
      WiFi.mode(WIFI_AP_STA);
      // Créer l'AP sur le même canal que le WiFi
      WiFi.softAP("PoulpyLights-NOT4USE", "", espnowChannel);
      delay(500);
      Serial.printf("  - AP créé pour ESP-NOW, canal: %d\n", WiFi.channel());
    }
    
    delay(2000);  // Comme l'ancien code (ligne 2820)
    
    if (esp_now_init() == ESP_OK) {
      Serial.println("  - ESP-NOW initialisé");
      esp_now_register_send_cb(OnDataSent);
      esp_now_register_recv_cb(OnDataRecv);
      
      // Ajout du peer broadcast sur les deux interfaces pour envoyer ET recevoir
      esp_now_peer_info_t peerInfo = {};
      memcpy(peerInfo.peer_addr, broadcastAddress, 6);
      peerInfo.channel = espnowChannel;
      peerInfo.encrypt = false;
      
      Serial.printf("  - Configuration peer sur canal: %d\n", peerInfo.channel);
      
      // Sur ESP32, pour recevoir des messages ESP-NOW, il faut utiliser l'interface AP
      // On ajoute le peer broadcast sur AP pour la réception (priorité)
      if (WiFi.getMode() == WIFI_AP_STA) {
        peerInfo.ifidx = WIFI_IF_AP;
        esp_err_t apResult = esp_now_add_peer(&peerInfo);
        if (apResult == ESP_OK) {
          Serial.printf("  - Peer broadcast ajouté sur AP (canal %d) pour RÉCEPTION\n", espnowChannel);
        } else {
          Serial.printf("  - ERREUR ajout peer broadcast sur AP: code %d\n", apResult);
          // Si l'ajout sur AP échoue, essayer sur STA
          peerInfo.ifidx = WIFI_IF_STA;
          esp_err_t staResult = esp_now_add_peer(&peerInfo);
          if (staResult == ESP_OK) {
            Serial.printf("  - Fallback: Peer broadcast ajouté sur STA (canal %d)\n", espnowChannel);
          } else {
            Serial.printf("  - ERREUR CRITIQUE: Impossible d'ajouter peer broadcast (STA: %d)\n", staResult);
          }
        }
      } else {
        // Mode STA uniquement, ajouter sur STA
        peerInfo.ifidx = WIFI_IF_STA;
        esp_err_t staResult = esp_now_add_peer(&peerInfo);
        if (staResult == ESP_OK) {
          Serial.printf("  - Peer broadcast ajouté sur STA (canal %d)\n", espnowChannel);
        } else {
          Serial.printf("  - ERREUR ajout peer broadcast sur STA: code %d\n", staResult);
        }
      }
      
      // Initialiser la liste des récepteurs découverts
      initDiscoveredReceivers();
      
      // En mode 0, diffuser le canal 1 automatiquement après initialisation
      if (mode == MODE_DMX_TO_ESPNOW) {
        Serial.println("  - Diffusion automatique du canal 1 en mode 0...");
        extern void broadcastChannelOnAllChannels(uint8_t channel);
        broadcastChannelOnAllChannels(1);
        Serial.println("  - Canal 1 diffusé");
        
        // Maintenant on peut initialiser le DMX Input (après la diffusion)
        Serial.println("  - Init DMX Input (après diffusion)");
        initDMXInput();
      }
    } else {
      Serial.println("  - Erreur init ESP-NOW");
    }
  }
  
  // ÉTAPE 3D : Si besoin d'un AP (sans ESP-NOW ou si AP n'a pas été créé avant), créer l'AP maintenant
  if (cfg.needsAP && !cfg.needsESPNOW) {
    Serial.println("  - Init Access Point (mode AP pur)");
    
    // Mode AP pur pour mode 3
    WiFi.mode(WIFI_AP);
    WiFi.softAP(cfg.apName, "12345678");
    Serial.print("  - AP: ");
    Serial.println(cfg.apName);
    Serial.print("  - IP: ");
    Serial.println(WiFi.softAPIP());
  } else if (cfg.needsWiFiLocal && cfg.needsESPNOW && WiFi.getMode() == WIFI_STA) {
    // Si WiFi échoué et WiFiManager a créé un AP, on est déjà en AP_STA
    // Sinon, vérifier si on doit passer en AP_STA pour l'interface web
    if (WiFi.status() != WL_CONNECTED) {
      Serial.println("  - Passage en mode AP_STA (WiFiManager AP)");
      // WiFiManager a déjà créé l'AP, juste confirmer le mode
    }
  }
  
  // 5. Configuration ArtNet
  if (cfg.needsArtNet) {
    Serial.println("  - Init ArtNet");
    artnet.begin();
    artnet.setArtDmxCallback(onDmxFrame);
  }
  
  // 6. Configuration serveur web
  if (cfg.needsWebInterface) {
    Serial.println("  - Init serveur web");
    setupWebRoutes();
    
    // Initialiser serveur async et WebSocket pour DMX Console
    if (asyncServer == nullptr) {
      asyncServer = new AsyncWebServer(81); // Port 81 pour WebSocket
      dmxWebSocket = new AsyncWebSocket("/ws");
      dmxWebSocket->onEvent(onWsEvent);
      asyncServer->addHandler(dmxWebSocket);
      asyncServer->begin();
      
      // Assigner le pointeur global dans dmx_console.cpp
      extern AsyncWebSocket* ws;
      ws = dmxWebSocket;
      
      Serial.println("  - Serveur Async sur port 81");
      Serial.println("  - WebSocket DMX initialisé sur ws://host:81/ws");
    }
    
    // Initialiser DMX Console
    initDMXConsole();
    
    // Construire la table channelVD depuis la configuration
    buildChannelVDTable();
    
    webServer.begin();
    Serial.println("  - Serveur web démarré (port 80)");
  }
  
  Serial.println("Initialisation terminée");
}

