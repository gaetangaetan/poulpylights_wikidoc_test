#include "mode_handlers.h"
#include "config.h"
#include "dmx_manager.h"
#include "web_interface.h"
#include "espnow_groups.h"
#include "dmx_console.h"
#include <esp_now.h>
#include <ArtnetWifi.h>
#include <AsyncWebSocket.h>

// Déclarations externes
extern uint8_t broadcastAddress[];
extern ArtnetWifi artnet;
extern uint8_t artnetvalues[512];
extern bool newArtNetDataReceived;
extern AsyncWebSocket* ws;

// Définition du paquet ESP-NOW
struct_dmx_packet outgoingDMXPacket;

// Mode 0: DMX IN -> ESP-NOW
void handleMode0_DMXtoESPNOW() {
  static unsigned long lastSendTime = 0;
  unsigned long currentTime = millis();
  
  // Vérifier changements DMX
  bool dataChanged = checkDMXDataChanged();
  
  // Envoyer selon la fréquence appropriée
  unsigned long sendInterval = dataChanged ? FAST_SEND_INTERVAL : SLOW_SEND_INTERVAL;
  
  if (currentTime - lastSendTime >= sendInterval) {
    sendDMXvalues();
    lastSendTime = currentTime;
  }
}

// Mode 1: Web WiFi -> DMX
void handleMode1_WebWiFitoDMX() {
  static unsigned long lastSendTime = 0;
  unsigned long currentTime = millis();
  
  // Gérer requêtes web
  webServer.handleClient();
  
  // Cleanup WebSocket
  if (ws) ws->cleanupClients();
  
  // Update fade DMX Console (seulement si DMX Console active)
  if (activeWebSource == SOURCE_DMX_CONSOLE) {
    updateFade();
  }
  
  // Envoyer les données selon la source active
  if (currentTime - lastSendTime >= 25) {
    if (activeWebSource == SOURCE_LED_TUBES) {
      // LED Tubes: Copier myDMX vers dmxUniverse
      for (int i = 1; i <= DMX_CHANNELS; i++) {
        dmxUniverse[i - 1] = myDMX[i];
      }
      // Envoyer dmxUniverse vers sortie DMX
      sendDMXFrame(dmxUniverse, DMX_CHANNELS);
    } else {
      // DMX Console: Pipeline complet
      // 1. updateFade() a déjà été appelé (écrit dans dmxLogical)
      // 2. Appliquer les virtual dimmers (dmxLogical → dmxOutputBuffer)
      applyVirtualDimmers();
      // 3. Appliquer les overlays flash (ajoute sur dmxOutputBuffer)
      updateFlashOverlays(dmxOutputBuffer);
      // 4. Appliquer les channel locks (override final, priorité absolue)
      applyChannelLocks();
      // 5. Envoyer
      sendDMXFrame(dmxOutputBuffer, DMX_CHANNELS);
      
      // Mettre à jour le streaming moniteur 2D (si activé)
      updateMonitor2DStream();
      
      // Broadcaster l'état via WebSocket seulement si nécessaire :
      // - Pendant un fade actif
      // - Pendant un flash actif
      // - Sinon, pas de broadcast continu (évite le spam)
      // MAIS : Ne pas envoyer si le streaming moniteur 2D est actif (évite les conflits et le flash)
      bool shouldBroadcast = (fadeState.active || !activeFlashes.empty()) && !monitor2dStream.enabled;
      
      if (shouldBroadcast && ws) {
        static unsigned long lastWsBroadcast = 0;
        if (currentTime - lastWsBroadcast >= 100) { // Throttle à 10Hz
          sendFullDMXState(ws, dmxOutputBuffer);
          lastWsBroadcast = currentTime;
        }
      }
    }
    lastSendTime = currentTime;
  }
}

// Mode 2: Web WiFi -> DMX + ESP-NOW
void handleMode2_WebWiFitoDMXESPNOW() {
  static unsigned long lastSendTime = 0;
  unsigned long currentTime = millis();
  
  // Gérer requêtes web
  webServer.handleClient();
  
  // Cleanup WebSocket
  if (ws) ws->cleanupClients();
  
  // Update fade DMX Console (seulement si DMX Console active)
  if (activeWebSource == SOURCE_DMX_CONSOLE) {
    updateFade();
  }
  
  // Traiter découverte récepteurs (seulement si LED Tubes active)
  if (activeWebSource == SOURCE_LED_TUBES) {
    processReceiversDiscovery();
  }
  
  // Envoyer les données selon la source active
  if (currentTime - lastSendTime >= 25) {
    if (activeWebSource == SOURCE_LED_TUBES) {
      // LED Tubes: Copier myDMX vers dmxUniverse puis envoyer
      for (int i = 1; i <= DMX_CHANNELS; i++) {
        dmxUniverse[i - 1] = myDMX[i];
      }
      sendDMXFrame(dmxUniverse, DMX_CHANNELS);
      sendDMXUniverseViaESPNOW(dmxUniverse, false);
    } else {
      // DMX Console: Pipeline complet
      // 1. updateFade() a déjà été appelé (écrit dans dmxLogical)
      // 2. Appliquer les virtual dimmers (dmxLogical → dmxOutputBuffer)
      applyVirtualDimmers();
      // 3. Appliquer les overlays flash (ajoute sur dmxOutputBuffer)
      updateFlashOverlays(dmxOutputBuffer);
      // 4. Appliquer les channel locks (override final, priorité absolue)
      applyChannelLocks();
      // 5. Envoyer
      sendDMXFrame(dmxOutputBuffer, DMX_CHANNELS);
      sendDMXUniverseViaESPNOW(dmxOutputBuffer); // Utiliser dmxOutputBuffer avec flash overlays
      
      // Mettre à jour le streaming moniteur 2D (si activé)
      updateMonitor2DStream();
      
      // Broadcaster l'état via WebSocket seulement si nécessaire :
      // - Pendant un fade actif
      // - Pendant un flash actif
      // - Sinon, pas de broadcast continu (évite le spam)
      bool shouldBroadcast = fadeState.active || !activeFlashes.empty();
      
      if (shouldBroadcast && ws) {
        static unsigned long lastWsBroadcast = 0;
        if (currentTime - lastWsBroadcast >= 100) { // Throttle à 10Hz
          sendFullDMXState(ws, dmxOutputBuffer);
          lastWsBroadcast = currentTime;
        }
      }
    }
    lastSendTime = currentTime;
  }
}

// Mode 3: Web AP -> DMX
void handleMode3_WebAPtoDMX() {
  // Identique au mode 1 (changement uniquement dans la config WiFi)
  handleMode1_WebWiFitoDMX();
}

// Mode 4: Web AP -> DMX + ESP-NOW
void handleMode4_WebAPtoDMXESPNOW() {
  // Identique au mode 2 (changement uniquement dans la config WiFi)
  handleMode2_WebWiFitoDMXESPNOW();
}

// Mode 5: ArtNet -> DMX
void handleMode5_ArtNettoDMX() {
  static unsigned long lastSendTime = 0;
  unsigned long currentTime = millis();
  
  // Lire paquets ArtNet
  artnet.read();
  
  // Envoyer vers DMX si nouvelles données
  if (newArtNetDataReceived && currentTime - lastSendTime >= 20) {
    sendDMXFrame(artnetvalues, DMX_CHANNELS);
    newArtNetDataReceived = false;
    lastSendTime = currentTime;
  }
}

// Mode 6: ArtNet -> DMX + ESP-NOW
void handleMode6_ArtNettoDMXESPNOW() {
  static unsigned long lastSendTime = 0;
  static unsigned long lastESPNOWTime = 0;
  unsigned long currentTime = millis();
  
  // Lire paquets ArtNet
  artnet.read();
  
  // Envoyer vers DMX si nouvelles données
  if (newArtNetDataReceived && currentTime - lastSendTime >= 20) {
    sendDMXFrame(artnetvalues, DMX_CHANNELS);
    newArtNetDataReceived = false;
    lastSendTime = currentTime;
  }
  
  // Envoyer via ESP-NOW à fréquence différente (moins fréquent)
  if (currentTime - lastESPNOWTime >= 50) { // 20Hz
    sendArtNetValuesViaESPNOW();
    lastESPNOWTime = currentTime;
  }
}

// Fonction commune: Envoi dmxUniverse via ESP-NOW
// Utilise TOUJOURS dmxUniverse (source unique de vérité)
void sendDMXUniverseViaESPNOW() {
  sendDMXUniverseViaESPNOW(dmxUniverse, true);
}

// Surcharge avec buffer personnalisé (pour flash overlays)
void sendDMXUniverseViaESPNOW(uint8_t* buffer, bool applyOffset) {
  const int currentOffset = getDMXOffset();
  for (int packetNumber = 0; packetNumber < 4; packetNumber++) {
    outgoingDMXPacket.blockNumber = packetNumber;
    
    // Remplir le paquet avec le buffer fourni (base 0)
    for (int i = 0; i < 128; i++) {
      int channel = (packetNumber * 128) + i; // Base 0: 0-511
      int offsetIndex = applyOffset ? currentOffset : 0;
      int dmxIndex = channel + offsetIndex;
      if (dmxIndex < DMX_CHANNELS) {
        outgoingDMXPacket.dmxvalues[i] = buffer[dmxIndex];
      } else {
        outgoingDMXPacket.dmxvalues[i] = 0;
      }
    }
    
    // Ajouter signatures
    outgoingDMXPacket.data[0] = SIGNATURE_A;
    outgoingDMXPacket.data[1] = SIGNATURE_B;
    outgoingDMXPacket.data[2] = SIGNATURE_C;
    
    // Envoyer via ESP-NOW
    esp_err_t result = esp_now_send(broadcastAddress, (uint8_t *)&outgoingDMXPacket, sizeof(outgoingDMXPacket));
    
    if (result != ESP_OK) {
      static unsigned long lastError = 0;
      if (millis() - lastError > 5000) {
        Serial.printf("Erreur ESP-NOW: 0x%X\n", result);
        lastError = millis();
      }
    }
    
    yield();
  }
}

// Ancienne fonction pour compatibilité LED Tubes (copie vers dmxUniverse puis envoie)
void sendDMXvalues() {
  // Copier myDMX vers dmxUniverse pour unification
  for (int i = 1; i <= DMX_CHANNELS; i++) {
    dmxUniverse[i - 1] = myDMXRead(i);
  }
  
  // Envoyer via ESP-NOW
  sendDMXUniverseViaESPNOW();
}

// Fonction spécifique pour envoyer données ArtNet via ESP-NOW
void sendArtNetValuesViaESPNOW() {
  // Appliquer l'offset (comme pour DMX)
  const int currentOffset = getDMXOffset();
  
  // Envoyer 4 paquets de 128 bytes chacun
  for (int packetNumber = 0; packetNumber < 4; packetNumber++) {
    outgoingDMXPacket.blockNumber = packetNumber;
    
    // Remplir le paquet avec les valeurs ArtNet (artnetvalues[]) avec offset
    for (int i = 0; i < 128; i++) {
      int channel = (packetNumber * 128) + i; // Canal de destination ESP-NOW (base 0)
      int artnetIndex = channel + currentOffset; // Appliquer l'offset pour lire depuis ArtNet
      if (artnetIndex < DMX_CHANNELS && artnetIndex >= 0) {
        outgoingDMXPacket.dmxvalues[i] = artnetvalues[artnetIndex];
      } else {
        outgoingDMXPacket.dmxvalues[i] = 0;
      }
    }
    
    // Ajouter signatures
    outgoingDMXPacket.data[0] = SIGNATURE_A;
    outgoingDMXPacket.data[1] = SIGNATURE_B;
    outgoingDMXPacket.data[2] = SIGNATURE_C;
    
    // Envoyer via ESP-NOW
    esp_err_t result = esp_now_send(broadcastAddress, (uint8_t *)&outgoingDMXPacket, sizeof(outgoingDMXPacket));
    
    if (result != ESP_OK) {
      static unsigned long lastError = 0;
      if (millis() - lastError > 5000) {
        Serial.printf("Erreur ESP-NOW ArtNet: 0x%X\n", result);
        lastError = millis();
      }
    }
    
    yield();
  }
}

