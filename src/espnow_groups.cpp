#include "espnow_groups.h"
#include "config.h"
#include "mode_handlers.h"
#include "display_manager.h"
#include <esp_wifi.h>
#include <WiFi.h>

// Adresse broadcast pour ESP-NOW (définie dans main.cpp)
extern uint8_t broadcastAddress[];

// Déclarations externes des callbacks ESP-NOW (définis dans main.cpp)
extern void OnDataSent(const uint8_t *mac_addr, esp_now_send_status_t status);
extern void OnDataRecv(const uint8_t *mac, const uint8_t *incomingData, int len);

// Variables globales pour la découverte des récepteurs
DiscoveredReceiver discoveredReceivers[MAX_RECEIVERS];
int receiverCount = 0;
bool discoveryActive = false;
bool discoveryComplete = false;
unsigned long discoveryStartTime = 0;
wifi_mode_t savedWiFiMode = WIFI_STA;  // Mode WiFi à restaurer après le scan


// Initialiser le tableau des récepteurs découverts
void initDiscoveredReceivers() {
  for (int i = 0; i < MAX_RECEIVERS; i++) {
    discoveredReceivers[i].isValid = false;
    discoveredReceivers[i].groupNumber = 0;
    discoveredReceivers[i].lastSeen = 0;
    discoveredReceivers[i].channel = 0;
    discoveredReceivers[i].ledCount = 0;
    discoveredReceivers[i].brightness = 0;
    discoveredReceivers[i].statsSerialEnabled = false;
    memset(discoveredReceivers[i].macAddress, 0, 6);
    
    // Initialiser aussi le tableau des stats
    memset(receiverStatsArray[i].macAddress, 0, 6);
    receiverStatsArray[i].packetCount = 0;
    receiverStatsArray[i].rssi = 0;
    receiverStatsArray[i].channel = 0;
    receiverStatsArray[i].uptime = 0;
    receiverStatsArray[i].groupNumber = 0;
    receiverStatsArray[i].timestamp = 0;
  }
  receiverCount = 0;
  Serial.println("Récepteurs découverts initialisés");
}

// Ajouter un récepteur découvert à la liste
bool addDiscoveredReceiver(const uint8_t* macAddress, uint8_t groupNumber) {
  // Vérifier si le récepteur existe déjà
  for (int i = 0; i < receiverCount; i++) {
    if (discoveredReceivers[i].isValid &&
        memcmp(discoveredReceivers[i].macAddress, macAddress, 6) == 0) {
      // Mettre à jour les informations
      discoveredReceivers[i].lastSeen = millis();
      discoveredReceivers[i].groupNumber = groupNumber;
      return false; // Receiver existant, pas nouveau
    }
  }
  
  // Ajouter un nouveau récepteur si de la place disponible
  if (receiverCount < MAX_RECEIVERS) {
    memcpy(discoveredReceivers[receiverCount].macAddress, macAddress, 6);
    discoveredReceivers[receiverCount].groupNumber = groupNumber;
    discoveredReceivers[receiverCount].isValid = true;
    discoveredReceivers[receiverCount].lastSeen = millis();
    receiverCount++;
    
    Serial.printf("Récepteur ajouté: %s (Groupe %d) - Total: %d\n", 
                  getMACString(macAddress).c_str(), groupNumber, receiverCount);
    return true; // Nouveau receiver
  }
  
  Serial.println("Erreur: Trop de récepteurs découverts");
  return false;
}

// Vérifier et mettre à jour le canal ESP-NOW si le canal WiFi a changé
void updateESPNowChannelIfNeeded() {
  uint8_t currentWiFiChannel = WiFi.channel();
  
  if (currentWiFiChannel == 0 || currentWiFiChannel > 13) {
    Serial.println("⚠️  Canal WiFi invalide, impossible de mettre à jour ESP-NOW");
    return;
  }
  
  // Vérifier le canal du peer broadcast actuel
  esp_now_peer_info_t peerInfo;
  if (esp_now_get_peer(broadcastAddress, &peerInfo) == ESP_OK) {
    if (peerInfo.channel != currentWiFiChannel) {
      Serial.printf("🔄 Canal WiFi a changé: %d -> %d, reconfiguration ESP-NOW...\n", 
                    peerInfo.channel, currentWiFiChannel);
      
      // Supprimer l'ancien peer
      esp_now_del_peer(broadcastAddress);
      
      // Recréer le peer avec le nouveau canal
      memset(&peerInfo, 0, sizeof(peerInfo));
      memcpy(peerInfo.peer_addr, broadcastAddress, 6);
      peerInfo.channel = currentWiFiChannel;
      peerInfo.encrypt = false;
      
      // Ajouter sur STA pour l'envoi
      peerInfo.ifidx = WIFI_IF_STA;
      if (esp_now_add_peer(&peerInfo) == ESP_OK) {
        Serial.printf("✅ Peer broadcast mis à jour sur STA (canal %d)\n", currentWiFiChannel);
      } else {
        Serial.println("❌ Erreur mise à jour peer broadcast sur STA");
      }
      
      // Ajouter sur AP pour la réception (si en mode AP_STA)
      if (WiFi.getMode() == WIFI_AP_STA) {
        peerInfo.ifidx = WIFI_IF_AP;
        if (esp_now_add_peer(&peerInfo) == ESP_OK) {
          Serial.printf("✅ Peer broadcast mis à jour sur AP (canal %d)\n", currentWiFiChannel);
        } else {
          Serial.println("❌ Erreur mise à jour peer broadcast sur AP");
        }
      }
    } else {
      Serial.printf("✓ Canal ESP-NOW déjà à jour (canal %d)\n", currentWiFiChannel);
    }
  } else {
    Serial.println("⚠️  Peer broadcast non trouvé, création...");
    
    // Créer le peer s'il n'existe pas
    memset(&peerInfo, 0, sizeof(peerInfo));
    memcpy(peerInfo.peer_addr, broadcastAddress, 6);
    peerInfo.channel = currentWiFiChannel;
    peerInfo.encrypt = false;
    
    peerInfo.ifidx = WIFI_IF_STA;
    esp_now_add_peer(&peerInfo);
    
    if (WiFi.getMode() == WIFI_AP_STA) {
      peerInfo.ifidx = WIFI_IF_AP;
      esp_now_add_peer(&peerInfo);
    }
  }
}

// Démarrer la découverte des récepteurs
void startReceiversDiscovery() {
  Serial.println("========== DÉCOUVERTE DES RÉCEPTEURS ==========");
  
  // Vérifier et mettre à jour le canal ESP-NOW si nécessaire
  updateESPNowChannelIfNeeded();
  
  Serial.printf("Mode WiFi: %d, Canal: %d\n", WiFi.getMode(), WiFi.channel());
  
  // Réinitialiser la liste
  initDiscoveredReceivers();
  
  // Activer la découverte
  discoveryActive = true;
  discoveryComplete = false;
  discoveryStartTime = millis();
  
  // Envoyer la requête de découverte
  sendMACRequest();
  
  Serial.println("Découverte démarrée - Attente des réponses...");
}

// Envoyer une requête MAC aux récepteurs
void sendMACRequest() {
  struct_dmx_packet packet;  // Création locale du paquet (comme l'ancien code)
  
  // Initialiser TOUT le paquet à zéro d'abord (IMPORTANT !)
  memset(&packet, 0, sizeof(packet));
  
  // Préparer le paquet avec signature et commande (exactement comme l'ancien code)
  packet.data[0] = SIGNATURE_A;
  packet.data[1] = SIGNATURE_B;
  packet.data[2] = SIGNATURE_C;
  packet.data[3] = REQUEST_MAC_CMD;
  
  // TEST: Log détaillé du paquet envoyé
  Serial.printf("========== ENVOI REQUÊTE MAC ==========\n");
  Serial.printf("  Taille: %d bytes\n", sizeof(packet));
  Serial.printf("  Signature: 0x%02X 0x%02X 0x%02X\n", packet.data[0], packet.data[1], packet.data[2]);
  Serial.printf("  Commande: 0x%02X (REQUEST_MAC_CMD)\n", packet.data[3]);
  Serial.printf("  Canal WiFi actuel: %d\n", WiFi.channel());
  Serial.printf("  Mode WiFi: %d\n", WiFi.getMode());
  
  // Vérifier si le peer broadcast existe
  esp_now_peer_info_t peerInfo;
  if (esp_now_get_peer(broadcastAddress, &peerInfo) == ESP_OK) {
    Serial.printf("  Peer broadcast trouvé - Canal: %d, Interface: %d\n", 
                  peerInfo.channel, peerInfo.ifidx);
  } else {
    Serial.println("  ⚠️  Peer broadcast NON trouvé !");
  }
  
  // Envoyer en broadcast
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t *)&packet, sizeof(packet));
  
  if (result == ESP_OK) {
    Serial.println("✅ Requête MAC envoyée avec succès");
  } else {
    Serial.printf("❌ Erreur envoi requête MAC: 0x%X\n", result);
  }
  Serial.println("======================================");
}

// Traiter les réponses de découverte (appelé périodiquement dans loop)
void processReceiversDiscovery() {
  if (!discoveryActive) return;
  
  unsigned long currentTime = millis();
  static unsigned long lastRequest = 0;
  
  // Envoyer une demande toutes les 500ms (comme l'ancien code)
  if (currentTime - lastRequest >= 500) {
    sendMACRequest();
    lastRequest = currentTime;
  }
  
  // Timeout après 5 secondes
  if (currentTime - discoveryStartTime > 5000) {
    discoveryActive = false;
    discoveryComplete = true;
    Serial.printf("Découverte terminée: %d récepteurs trouvés\n", receiverCount);
  }
}

// Convertir une adresse MAC en string
String getMACString(const uint8_t* macAddress) {
  char macStr[18];
  snprintf(macStr, sizeof(macStr), "%02X:%02X:%02X:%02X:%02X:%02X",
           macAddress[0], macAddress[1], macAddress[2],
           macAddress[3], macAddress[4], macAddress[5]);
  return String(macStr);
}

// Envoyer commande pour entrer en mode setup (clignoter)
void sendEnterRemoteSetup(const uint8_t* targetMac) {
  struct_dmx_packet packet;  // Création locale du paquet (comme l'ancien code)
  
  // Préparer le paquet avec signature et commande
  packet.data[0] = SIGNATURE_A;
  packet.data[1] = SIGNATURE_B;
  packet.data[2] = SIGNATURE_C;
  packet.data[3] = ENTER_REMOTE_SETUP_CMD;
  
  // Ajouter l'adresse MAC du destinataire
  memcpy(&packet.data[4], targetMac, 6);
  
  // Remplir le reste avec des zéros
  for (int i = 10; i < sizeof(packet.data); i++) {
    packet.data[i] = 0;
  }
  
  // Numéro de bloc = 255 pour indiquer que c'est un paquet de commande
  packet.blockNumber = 255;
  memset(packet.dmxvalues, 0, sizeof(packet.dmxvalues));
  
  // Envoyer en broadcast (mais avec adresse MAC ciblée dans les données)
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  
  if (result == ESP_OK) {
    Serial.printf("Commande ENTER_REMOTE_SETUP envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi ENTER_REMOTE_SETUP: %d\n", result);
  }
}

// Envoyer commande pour sortir du mode setup (arrêter clignotement)
void sendExitRemoteSetup(const uint8_t* targetMac) {
  struct_dmx_packet packet;  // Création locale du paquet (comme l'ancien code)
  
  // Préparer le paquet avec signature et commande
  packet.data[0] = SIGNATURE_A;
  packet.data[1] = SIGNATURE_B;
  packet.data[2] = SIGNATURE_C;
  packet.data[3] = EXIT_REMOTE_SETUP_CMD;
  
  // Ajouter l'adresse MAC du destinataire
  memcpy(&packet.data[4], targetMac, 6);
  
  // Remplir le reste avec des zéros
  for (int i = 10; i < sizeof(packet.data); i++) {
    packet.data[i] = 0;
  }
  
  // Numéro de bloc = 255 pour indiquer que c'est un paquet de commande
  packet.blockNumber = 255;
  memset(packet.dmxvalues, 0, sizeof(packet.dmxvalues));
  
  // Envoyer en broadcast (mais avec adresse MAC ciblée dans les données)
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  
  if (result == ESP_OK) {
    Serial.printf("Commande EXIT_REMOTE_SETUP envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi EXIT_REMOTE_SETUP: %d\n", result);
  }
}

// Envoyer commande pour définir le numéro de groupe
void sendSetGroupNumber(const uint8_t* targetMac, uint8_t groupNumber) {
  struct_dmx_packet packet;  // Création locale du paquet (comme l'ancien code)
  
  // Préparer le paquet avec signature et commande
  packet.data[0] = SIGNATURE_A;
  packet.data[1] = SIGNATURE_B;
  packet.data[2] = SIGNATURE_C;
  packet.data[3] = SET_GROUP_NUMBER_CMD;
  
  // Ajouter l'adresse MAC du destinataire
  memcpy(&packet.data[4], targetMac, 6);
  
  // Ajouter le numéro de groupe
  packet.data[10] = groupNumber;
  
  // Remplir le reste avec des zéros
  for (int i = 11; i < sizeof(packet.data); i++) {
    packet.data[i] = 0;
  }
  
  // Numéro de bloc = 255 pour indiquer que c'est un paquet de commande
  packet.blockNumber = 255;
  memset(packet.dmxvalues, 0, sizeof(packet.dmxvalues));
  
  // Envoyer en broadcast (mais avec adresse MAC ciblée dans les données)
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  
  if (result == ESP_OK) {
    Serial.printf("Commande SET_GROUP_NUMBER envoyée à %s (groupe %d)\n", getMACString(targetMac).c_str(), groupNumber);
  } else {
    Serial.printf("Erreur envoi SET_GROUP_NUMBER: %d\n", result);
  }
}

// Envoyer commande PANIC (redémarrer tous les récepteurs)
void sendPanicRestart() {
  struct_dmx_packet packet;  // Création locale du paquet (comme l'ancien code)
  
  // Préparer le paquet avec signature et commande
  packet.data[0] = SIGNATURE_A;
  packet.data[1] = SIGNATURE_B;
  packet.data[2] = SIGNATURE_C;
  packet.data[3] = PANIC_RESTART_CMD;
  
  // Remplir le reste avec des zéros
  for (int i = 4; i < sizeof(packet.data); i++) {
    packet.data[i] = 0;
  }
  
  // Numéro de bloc = 255 pour indiquer que c'est un paquet de commande
  packet.blockNumber = 255;
  memset(packet.dmxvalues, 0, sizeof(packet.dmxvalues));
  
  // Envoyer en broadcast
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  
  if (result == ESP_OK) {
    Serial.println("Commande PANIC RESTART envoyée");
  } else {
    Serial.printf("Erreur envoi PANIC RESTART: %d\n", result);
  }
}

// Envoyer commande OTA Update à un récepteur
void sendOTAUpdateCommand(const uint8_t* targetMac, const char* ssid, const char* password) {
  Serial.println("========== ENVOI COMMANDE OTA ==========");
  
  if (!ssid || strlen(ssid) == 0) {
    Serial.println("ERREUR: SSID WiFi requis pour OTA");
    return;
  }
  
  if (strlen(ssid) > 32) {
    Serial.println("ERREUR: SSID trop long (max 32 caractères)");
    return;
  }
  
  if (password && strlen(password) > 63) {
    Serial.println("ERREUR: Password trop long (max 63 caractères)");
    return;
  }
  
  // Préparation du paquet OTA
  struct_dmx_packet otaPacket;
  
  // Initialiser tout le paquet à zéro
  memset(&otaPacket, 0, sizeof(otaPacket));
  
  // Numéro de bloc = 255 pour indiquer que c'est un paquet de commande
  otaPacket.blockNumber = 255;
  memset(otaPacket.dmxvalues, 0, sizeof(otaPacket.dmxvalues));
  
  // Signature pour valider le paquet
  otaPacket.data[0] = SIGNATURE_A;
  otaPacket.data[1] = SIGNATURE_B;
  otaPacket.data[2] = SIGNATURE_C;
  
  // Code de commande OTA
  otaPacket.data[3] = OTA_UPDATE_CMD;
  
  // Insertion des informations WiFi
  uint8_t ssidLength = strlen(ssid);
  otaPacket.data[4] = ssidLength;
  
  // Copier le SSID
  memcpy(&otaPacket.data[5], ssid, ssidLength);
  
  // Insertion de la longueur du password
  uint8_t passwordLength = password ? strlen(password) : 0;
  otaPacket.data[5 + ssidLength] = passwordLength;
  
  // Copier le password (si disponible)
  if (passwordLength > 0) {
    memcpy(&otaPacket.data[6 + ssidLength], password, passwordLength);
  }
  
  // Si une MAC cible est spécifiée, l'inclure dans les données du paquet (après le password)
  // Position: après SSID + password = 6 + ssidLength + passwordLength
  if (targetMac != nullptr) {
    uint8_t macOffset = 6 + ssidLength + passwordLength;
    if (macOffset + 6 <= sizeof(otaPacket.data)) {
      memcpy(&otaPacket.data[macOffset], targetMac, 6);
      Serial.printf("Envoi OTA à MAC cible: %02X:%02X:%02X:%02X:%02X:%02X\n",
                    targetMac[0], targetMac[1], targetMac[2], targetMac[3], targetMac[4], targetMac[5]);
    }
  }
  
  // Affichage des informations pour debug
  Serial.printf("Envoi OTA - SSID: %s (%d chars), Password: %s (%d chars)\n", 
                ssid, ssidLength,
                passwordLength > 0 ? "***" : "(vide)", passwordLength);
  
  // Toujours envoyer en broadcast (comme les autres commandes)
  // Les récepteurs vérifieront la signature et traiteront la commande
  Serial.println("Envoi OTA en broadcast (tous les récepteurs)");
  
  // Envoi du paquet en broadcast
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&otaPacket, sizeof(otaPacket));
  
  if (result == ESP_OK) {
    Serial.println("Commande OTA envoyée avec succès");
  } else {
    Serial.printf("Erreur envoi OTA: %d\n", result);
  }
  
  Serial.println("========== FIN ENVOI COMMANDE OTA ==========");
}

// ========== VARIABLES POUR STOCKER LES RÉPONSES ==========
ReceiverInfo lastReceiverInfo;
ScanResults lastScanResults;
ReceiverStats lastReceiverStats;
bool newInfoReceived = false;
bool newScanReceived = false;
bool newStatsReceived = false;
uint8_t lastAckCmd = 0;
uint8_t lastAckStatus = 0;
bool newAckReceived = false;

// Tableau pour stocker les stats par MAC
ReceiverStats receiverStatsArray[MAX_RECEIVERS];

// ========== NOUVELLES FONCTIONS DE COMMANDE (v68+) ==========

// Fonction utilitaire pour préparer un paquet de commande
void prepareCommandPacket(struct_dmx_packet* packet, uint8_t cmd, const uint8_t* targetMac) {
  memset(packet, 0, sizeof(struct_dmx_packet));
  packet->blockNumber = 255;  // Paquet de commande
  packet->data[0] = SIGNATURE_A;
  packet->data[1] = SIGNATURE_B;
  packet->data[2] = SIGNATURE_C;
  packet->data[3] = cmd;
  
  // Ajouter l'adresse MAC cible (pour filtrage côté récepteur)
  if (targetMac != nullptr) {
    memcpy(&packet->data[4], targetMac, 6);
  }
}

// Envoyer commande GET_INFO
void sendGetInfo(const uint8_t* targetMac) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, GET_INFO_CMD, targetMac);
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande GET_INFO envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi GET_INFO: %d\n", result);
  }
}

// Envoyer commande GET_CHANNEL
void sendGetChannel(const uint8_t* targetMac) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, GET_CHANNEL_CMD, targetMac);
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande GET_CHANNEL envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi GET_CHANNEL: %d\n", result);
  }
}

// Envoyer commande START_SCAN
void sendStartScan(const uint8_t* targetMac) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, START_SCAN_CMD, targetMac);
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande START_SCAN envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi START_SCAN: %d\n", result);
  }
}

// Envoyer commande SET_CHANNEL
void sendSetChannel(const uint8_t* targetMac, uint8_t channel) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, SET_CHANNEL_CMD, targetMac);
  
  // Ajouter le canal en data[10]
  packet.data[10] = channel;
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande SET_CHANNEL (%d) envoyée à %s\n", channel, getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi SET_CHANNEL: %d\n", result);
  }
}

// Diffuser le canal sur tous les canaux WiFi (1-13)
void broadcastChannelOnAllChannels(uint8_t targetChannel) {
  Serial.println("========== DIFFUSION DU CANAL ==========");
  Serial.printf("Canal cible à diffuser: %d\n", targetChannel);
  
  // Sauvegarder l'état WiFi actuel
  wifi_mode_t originalMode = WiFi.getMode();
  bool wasConnected = (WiFi.status() == WL_CONNECTED);
  String savedSSID = "";
  String savedPassword = "";
  uint8_t originalChannel = WiFi.channel();
  
  if (wasConnected) {
    savedSSID = WiFi.SSID();
    savedPassword = WiFi.psk();
    Serial.printf("WiFi connecté à: %s (canal %d)\n", savedSSID.c_str(), originalChannel);
    Serial.println("⚠️  Déconnexion temporaire du WiFi pour la diffusion...");
  } else {
    Serial.println("WiFi non connecté, pas besoin de déconnecter");
  }
  
  // Déinitialiser ESP-NOW avant de modifier le WiFi
  esp_now_deinit();
  delay(100);
  
  // Déconnecter du WiFi STA si connecté
  if (wasConnected) {
    WiFi.disconnect(false); // Ne pas effacer les credentials
    delay(500);
  }
  
  // Préparer le paquet de commande SET_CHANNEL (broadcast, pas de MAC spécifique)
  struct_dmx_packet packet;
  memset(&packet, 0, sizeof(packet));
  packet.blockNumber = 255; // Indique un paquet de commande
  packet.data[0] = SIGNATURE_A;
  packet.data[1] = SIGNATURE_B;
  packet.data[2] = SIGNATURE_C;
  packet.data[3] = SET_CHANNEL_CMD;
  // MAC broadcast (0xFF pour tous les récepteurs)
  for (int i = 0; i < 6; i++) {
    packet.data[4 + i] = 0xFF;
  }
  packet.data[10] = targetChannel; // Canal à définir
  
  // Boucle sur tous les canaux 1-13
  for (uint8_t channel = 1; channel <= 13; channel++) {
    // Afficher progression sur OLED
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("Diffusion canal"));
    display.setTextSize(2);
    display.print(targetChannel);
    display.println();
    display.setTextSize(1);
    display.printf("Canal %d/13", channel);
    display.display();
    
    // Déinitialiser ESP-NOW avant de changer de canal
    esp_now_deinit();
    delay(100);
    
    // Supprimer l'AP précédent s'il existe
    WiFi.softAPdisconnect(false);
    delay(50);
    
    // Créer un AP temporaire sur le canal souhaité
    // Cela permet de définir le "home channel" pour ESP-NOW
    String apName = "PL-TMP-" + String(channel);
    bool apResult = WiFi.softAP(apName.c_str(), "", channel, false, 0);
    if (!apResult) {
      Serial.printf("ERREUR: Échec création AP sur canal %d\n", channel);
      continue;
    }
    delay(300); // Délai pour que l'AP soit complètement configuré
    
    // Vérifier que le canal est bien configuré
    uint8_t actualChannel = WiFi.channel();
    if (actualChannel != channel) {
      Serial.printf("⚠️  Canal AP: %d (attendu: %d)\n", actualChannel, channel);
    }
    
    // Réinitialiser ESP-NOW sur le nouveau canal
    if (esp_now_init() != ESP_OK) {
      Serial.printf("ERREUR: Échec init ESP-NOW sur canal %d\n", channel);
      WiFi.softAPdisconnect(false);
      continue;
    }
    
    // Réenregistrer seulement le callback d'envoi (pas OnDataRecv pendant la diffusion)
    esp_now_register_send_cb(OnDataSent);
    // OnDataRecv sera réenregistré à la fin de broadcastChannelOnAllChannels
    
    // Réajouter le peer broadcast sur le nouveau canal
    // Utiliser l'interface AP car c'est l'AP qui est sur le bon canal
    esp_now_peer_info_t peerInfo;
    memset(&peerInfo, 0, sizeof(peerInfo));
    memcpy(peerInfo.peer_addr, broadcastAddress, 6);
    peerInfo.channel = channel;
    peerInfo.ifidx = WIFI_IF_AP;  // Utiliser l'interface AP qui est sur le bon canal
    peerInfo.encrypt = false;
    
    esp_err_t peerResult = esp_now_add_peer(&peerInfo);
    if (peerResult != ESP_OK) {
      Serial.printf("ERREUR: Échec ajout peer broadcast sur canal %d (code: %d)\n", channel, peerResult);
      esp_now_deinit();
      WiFi.softAPdisconnect(false);
      continue;
    }
    
    delay(100); // Délai pour stabiliser le peer
    
    // Envoyer le paquet (pas de Serial.printf pour éviter crash queue)
    esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
    
    delay(100); // Délai entre chaque canal pour laisser le temps aux récepteurs
    
    // Déconnecter l'AP temporaire et déinitialiser ESP-NOW avant de passer au canal suivant
    WiFi.softAPdisconnect(false);
    esp_now_deinit();
    delay(50);
  }
  
  // Restaurer l'état WiFi original
  Serial.println("========== RESTAURATION WIFI ==========");
  
  // Déinitialiser ESP-NOW avant de restaurer le WiFi
  esp_now_deinit();
  delay(100);
  
  // Supprimer l'AP temporaire s'il existe encore
  WiFi.softAPdisconnect(false);
  delay(100);
  
  // Restaurer le mode WiFi original
  if (wasConnected) {
    Serial.printf("Reconnexion au WiFi: %s (mode original: %d)\n", savedSSID.c_str(), originalMode);
    
    // Restaurer le mode WiFi original (AP_STA si c'était le mode avant)
    WiFi.mode(originalMode);
    delay(200);
    
    // Si on était en mode AP_STA, recréer l'AP si nécessaire
    if (originalMode == WIFI_AP_STA) {
      // Recréer l'AP sur le canal original
      WiFi.softAP("PoulpyLights-NOT4USE", "", originalChannel);
      delay(300);
      Serial.printf("AP recréé sur canal %d\n", originalChannel);
    }
    
    // Reconnecter au WiFi STA
    WiFi.begin(savedSSID.c_str(), savedPassword.c_str());
    
    // Attendre la reconnexion (max 10 secondes)
    int reconnectAttempts = 0;
    while (WiFi.status() != WL_CONNECTED && reconnectAttempts < 20) {
      delay(500);
      Serial.print(".");
      reconnectAttempts++;
    }
    Serial.println();
    
    if (WiFi.status() == WL_CONNECTED) {
      Serial.printf("✅ WiFi reconnecté: %s (IP: %s, Canal: %d, Mode: %d)\n", 
                    WiFi.SSID().c_str(), 
                    WiFi.localIP().toString().c_str(),
                    WiFi.channel(),
                    WiFi.getMode());
    } else {
      Serial.println("❌ Échec reconnexion WiFi - Mode AP_STA conservé");
      if (originalMode != WIFI_AP_STA) {
        WiFi.mode(WIFI_AP_STA);
      }
    }
  } else {
    // Non connecté au WiFi (ex: mode 0) : configurer l'AP sur le canal CIBLE
    // C'est crucial car les récepteurs sont maintenant sur targetChannel
    Serial.printf("Configuration AP sur canal CIBLE: %d\n", targetChannel);
    WiFi.mode(WIFI_AP_STA);
    WiFi.softAP("PoulpyLights-NOT4USE", "", targetChannel);
    delay(300);
    Serial.printf("AP créé sur canal %d\n", targetChannel);
  }
  
  // Réinitialiser ESP-NOW sur le canal cible (celui qu'on vient de diffuser)
  // IMPORTANT: En mode non-connecté, on utilise targetChannel, pas l'ancien canal
  uint8_t restoredChannel = wasConnected ? WiFi.channel() : targetChannel;
  if (restoredChannel == 0 || restoredChannel > 13) {
    restoredChannel = targetChannel;
  }
  
  if (esp_now_init() == ESP_OK) {
    // Réenregistrer les callbacks
    esp_now_register_send_cb(OnDataSent);
    esp_now_register_recv_cb(OnDataRecv);
    
    // Supprimer l'ancien peer broadcast s'il existe (pour éviter les conflits)
    esp_now_del_peer(broadcastAddress);
    delay(50);
    
    // Réajouter le peer broadcast sur le canal restauré
    esp_now_peer_info_t peerInfo;
    memset(&peerInfo, 0, sizeof(peerInfo));
    memcpy(peerInfo.peer_addr, broadcastAddress, 6);
    peerInfo.channel = restoredChannel;
    peerInfo.encrypt = false;
    
    // Sur ESP32, pour recevoir des messages ESP-NOW, il faut utiliser l'interface AP
    // Prioriser l'AP pour la réception (comme dans modes.cpp)
    if (WiFi.getMode() == WIFI_AP_STA) {
      peerInfo.ifidx = WIFI_IF_AP;
      esp_err_t apResult = esp_now_add_peer(&peerInfo);
      if (apResult == ESP_OK) {
        Serial.printf("✅ Peer broadcast ajouté sur AP (canal %d) pour RÉCEPTION\n", restoredChannel);
      } else {
        Serial.printf("⚠️  Erreur ajout peer broadcast sur AP: code %d\n", apResult);
        // Fallback sur STA si AP échoue
        peerInfo.ifidx = WIFI_IF_STA;
        esp_err_t staResult = esp_now_add_peer(&peerInfo);
        if (staResult == ESP_OK) {
          Serial.printf("✅ Fallback: Peer broadcast ajouté sur STA (canal %d)\n", restoredChannel);
        } else {
          Serial.printf("❌ ERREUR CRITIQUE: Impossible d'ajouter peer broadcast (STA: %d)\n", staResult);
        }
      }
    } else {
      // Mode STA uniquement, ajouter sur STA
      peerInfo.ifidx = WIFI_IF_STA;
      esp_err_t staResult = esp_now_add_peer(&peerInfo);
      if (staResult == ESP_OK) {
        Serial.printf("✅ Peer broadcast ajouté sur STA (canal %d)\n", restoredChannel);
      } else {
        Serial.printf("❌ Erreur ajout peer broadcast sur STA: code %d\n", staResult);
      }
    }
    
    Serial.printf("ESP-NOW réinitialisé sur canal %d\n", restoredChannel);
  } else {
    Serial.println("ERREUR: Échec réinit ESP-NOW");
  }
  
  // Afficher "Terminé" sur OLED
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  display.println(F("Diffusion canal"));
  display.setTextSize(2);
  display.print(targetChannel);
  display.println();
  display.setTextSize(1);
  display.println(F("Termine"));
  display.display();
  delay(500);
  
  Serial.println("========== FIN DIFFUSION DU CANAL ==========");
}

// Envoyer commande SET_LED_COUNT
void sendSetLedCount(const uint8_t* targetMac, uint16_t ledCount) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, SET_LED_COUNT_CMD, targetMac);
  
  // Ajouter le nombre de LEDs en little-endian après la MAC
  packet.data[10] = ledCount & 0xFF;
  packet.data[11] = (ledCount >> 8) & 0xFF;
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande SET_LED_COUNT (%d) envoyée à %s\n", ledCount, getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi SET_LED_COUNT: %d\n", result);
  }
}

// Envoyer commande START_STATS
void sendStartStats(const uint8_t* targetMac) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, START_STATS_CMD, targetMac);
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande START_STATS envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi START_STATS: %d\n", result);
  }
}

// Envoyer commande STOP_STATS
void sendStopStats(const uint8_t* targetMac) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, STOP_STATS_CMD, targetMac);
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande STOP_STATS envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi STOP_STATS: %d\n", result);
  }
}

// Envoyer commande SET_BRIGHTNESS
void sendSetBrightness(const uint8_t* targetMac, uint8_t brightness) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, SET_BRIGHTNESS_CMD, targetMac);
  
  packet.data[10] = brightness;
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande SET_BRIGHTNESS (%d) envoyée à %s\n", brightness, getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi SET_BRIGHTNESS: %d\n", result);
  }
}

// Envoyer commande SET_STATS_SERIAL
void sendSetStatsSerial(const uint8_t* targetMac, bool enabled) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, SET_STATS_SERIAL_CMD, targetMac);
  
  packet.data[10] = enabled ? 1 : 0;
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande SET_STATS_SERIAL (%s) envoyée à %s\n", enabled ? "ON" : "OFF", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi SET_STATS_SERIAL: %d\n", result);
  }
}

// Envoyer commande RESTART_SINGLE
void sendRestartSingle(const uint8_t* targetMac) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, RESTART_SINGLE_CMD, targetMac);
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande RESTART_SINGLE envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi RESTART_SINGLE: %d\n", result);
  }
}

// Envoyer commande SAVE_CONFIG
void sendSaveConfig(const uint8_t* targetMac) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, SAVE_CONFIG_CMD, targetMac);
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande SAVE_CONFIG envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi SAVE_CONFIG: %d\n", result);
  }
}

// Envoyer commande IDENTIFY
void sendIdentify(const uint8_t* targetMac) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, IDENTIFY_CMD, targetMac);
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande IDENTIFY envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi IDENTIFY: %d\n", result);
  }
}

// Envoyer commande PING
void sendPing(const uint8_t* targetMac) {
  struct_dmx_packet packet;
  prepareCommandPacket(&packet, PING_CMD, targetMac);
  
  esp_err_t result = esp_now_send(broadcastAddress, (uint8_t*)&packet, sizeof(packet));
  if (result == ESP_OK) {
    Serial.printf("Commande PING envoyée à %s\n", getMACString(targetMac).c_str());
  } else {
    Serial.printf("Erreur envoi PING: %d\n", result);
  }
}

// ========== TRAITEMENT DES RÉPONSES ==========

void processReceiverResponse(const uint8_t* mac, const uint8_t* data, int len) {
  if (len < 10) return;  // Paquet trop court
  
  uint8_t cmdType = data[3];
  
  switch (cmdType) {
    case RESPONSE_INFO_CMD: {
      Serial.println("Réponse INFO reçue");
      memcpy(lastReceiverInfo.macAddress, &data[4], 6);
      lastReceiverInfo.groupNumber = data[10];
      lastReceiverInfo.version = data[11];
      lastReceiverInfo.channel = data[12];
      lastReceiverInfo.ledCount = data[13] | (data[14] << 8);
      lastReceiverInfo.brightness = data[15];
      lastReceiverInfo.rssi = (int8_t)data[16];
      lastReceiverInfo.uptime = data[17] | (data[18] << 8) | (data[19] << 16) | (data[20] << 24);
      lastReceiverInfo.freeHeap = data[21] | (data[22] << 8) | (data[23] << 16) | (data[24] << 24);
      lastReceiverInfo.mode = data[25];
      lastReceiverInfo.statsActive = data[26] == 1;
      
      // Stats serial enabled (nouveau champ en data[27])
      bool statsSerialEnabled = (len > 27) ? (data[27] == 1) : false;
      
      // Timestamp du firmware (si présent) - maintenant en data[28]
      memset(lastReceiverInfo.firmwareTimestamp, 0, sizeof(lastReceiverInfo.firmwareTimestamp));
      if (len > 29) {
        uint8_t timestampLen = data[28];
        if (timestampLen > 0 && timestampLen < 25) {
          memcpy(lastReceiverInfo.firmwareTimestamp, &data[29], timestampLen);
          lastReceiverInfo.firmwareTimestamp[timestampLen] = '\0';
        }
      }
      // Fallback si pas de timestamp
      if (lastReceiverInfo.firmwareTimestamp[0] == '\0') {
        snprintf(lastReceiverInfo.firmwareTimestamp, sizeof(lastReceiverInfo.firmwareTimestamp), "v%d", lastReceiverInfo.version);
      }
      
      lastReceiverInfo.valid = true;
      lastReceiverInfo.timestamp = millis();
      newInfoReceived = true;
      
      // Mettre à jour discoveredReceivers avec les infos reçues
      for (int i = 0; i < receiverCount; i++) {
        if (discoveredReceivers[i].isValid && 
            memcmp(discoveredReceivers[i].macAddress, lastReceiverInfo.macAddress, 6) == 0) {
          discoveredReceivers[i].channel = lastReceiverInfo.channel;
          discoveredReceivers[i].ledCount = lastReceiverInfo.ledCount;
          discoveredReceivers[i].brightness = lastReceiverInfo.brightness;
          discoveredReceivers[i].statsSerialEnabled = statsSerialEnabled;
          break;
        }
      }
      
      Serial.printf("  MAC: %s, Groupe: %d, FW: %s, Canal: %d\n",
                    getMACString(lastReceiverInfo.macAddress).c_str(),
                    lastReceiverInfo.groupNumber, lastReceiverInfo.firmwareTimestamp, lastReceiverInfo.channel);
      Serial.printf("  LEDs: %d, Brightness: %d, RSSI: %d dBm\n",
                    lastReceiverInfo.ledCount, lastReceiverInfo.brightness, lastReceiverInfo.rssi);
      Serial.printf("  Uptime: %lu s, FreeHeap: %lu bytes, Mode: %d, StatsSerial: %s\n",
                    lastReceiverInfo.uptime, lastReceiverInfo.freeHeap, lastReceiverInfo.mode,
                    statsSerialEnabled ? "ON" : "OFF");
      break;
    }
    
    case RESPONSE_CHANNEL_CMD: {
      Serial.println("Réponse CHANNEL reçue");
      memcpy(lastReceiverInfo.macAddress, &data[4], 6);
      lastReceiverInfo.channel = data[10];
      lastReceiverInfo.timestamp = millis();
      Serial.printf("  Canal: %d (réel: %d)\n", data[10], data[11]);
      break;
    }
    
    case RESPONSE_SCAN_CMD: {
      Serial.println("Réponse SCAN reçue");
      memcpy(lastScanResults.macAddress, &data[4], 6);
      lastScanResults.bestChannel = data[10];
      for (int i = 1; i <= 13; i++) {
        lastScanResults.packetsPerChannel[i] = data[11 + i];
      }
      lastScanResults.valid = true;
      lastScanResults.timestamp = millis();
      newScanReceived = true;
      
      Serial.printf("  Meilleur canal: %d\n", lastScanResults.bestChannel);
      Serial.print("  Paquets par canal: ");
      for (int i = 1; i <= 13; i++) {
        Serial.printf("%d:%d ", i, lastScanResults.packetsPerChannel[i]);
      }
      Serial.println();
      break;
    }
    
    case RESPONSE_STATS_CMD: {
      uint8_t senderMac[6];
      memcpy(senderMac, &data[4], 6);
      
      // Chercher l'index du receiver dans le tableau
      int receiverIndex = -1;
      for (int i = 0; i < receiverCount; i++) {
        if (discoveredReceivers[i].isValid && 
            memcmp(discoveredReceivers[i].macAddress, senderMac, 6) == 0) {
          receiverIndex = i;
          break;
        }
      }
      
      if (receiverIndex >= 0) {
        // Stocker dans le tableau par index
        memcpy(receiverStatsArray[receiverIndex].macAddress, senderMac, 6);
        receiverStatsArray[receiverIndex].packetCount = data[10] | (data[11] << 8) | (data[12] << 16) | (data[13] << 24);
        receiverStatsArray[receiverIndex].rssi = (int8_t)data[14];
        receiverStatsArray[receiverIndex].channel = data[15];
        receiverStatsArray[receiverIndex].uptime = data[16] | (data[17] << 8) | (data[18] << 16) | (data[19] << 24);
        receiverStatsArray[receiverIndex].groupNumber = data[20];
        receiverStatsArray[receiverIndex].timestamp = millis();
        
        // Garder aussi lastReceiverStats pour compatibilité
        memcpy(lastReceiverStats.macAddress, senderMac, 6);
        lastReceiverStats.packetCount = receiverStatsArray[receiverIndex].packetCount;
        lastReceiverStats.rssi = receiverStatsArray[receiverIndex].rssi;
        lastReceiverStats.channel = receiverStatsArray[receiverIndex].channel;
        lastReceiverStats.uptime = receiverStatsArray[receiverIndex].uptime;
        lastReceiverStats.groupNumber = receiverStatsArray[receiverIndex].groupNumber;
        lastReceiverStats.timestamp = receiverStatsArray[receiverIndex].timestamp;
        newStatsReceived = true;
        
        Serial.printf("Stats reçues de %s: %lu paquets/s, RSSI: %d, Canal: %d\n",
                      getMACString(senderMac).c_str(),
                      receiverStatsArray[receiverIndex].packetCount, 
                      receiverStatsArray[receiverIndex].rssi, 
                      receiverStatsArray[receiverIndex].channel);
      } else {
        Serial.printf("⚠️ Stats reçues d'un receiver non découvert: %s\n", getMACString(senderMac).c_str());
      }
      break;
    }
    
    case RESPONSE_ACK_CMD: {
      lastAckCmd = data[10];
      lastAckStatus = data[11];
      newAckReceived = true;
      Serial.printf("ACK reçu pour cmd 0x%02X, status: %d de %s\n", 
                    lastAckCmd, lastAckStatus, getMACString(mac).c_str());
      
      // Si l'ACK indique un succès, on peut mettre à jour discoveredReceivers
      // Note: Pour SET_LED_COUNT_CMD, le receiver redémarre, donc on ne peut pas
      // mettre à jour immédiatement. Il faudra redemander les infos après redémarrage.
      // Pour SET_BRIGHTNESS_CMD, la mise à jour a déjà été faite côté web_interface.cpp
      // mais on peut aussi la faire ici pour être sûr.
      if (lastAckStatus == 0) {
        // ACK de succès - les valeurs ont déjà été mises à jour dans web_interface.cpp
        // mais on peut redemander les infos pour être sûr (surtout pour SET_LED_COUNT qui redémarre)
        if (lastAckCmd == SET_LED_COUNT_CMD) {
          // Pour SET_LED_COUNT, le receiver redémarre, donc on redemandera les infos
          // après un délai (géré côté web si nécessaire)
          Serial.printf("SET_LED_COUNT réussi, receiver va redémarrer\n");
        } else if (lastAckCmd == SET_BRIGHTNESS_CMD) {
          // Pour SET_BRIGHTNESS, on peut redemander les infos pour confirmer
          // (mais la mise à jour a déjà été faite dans web_interface.cpp)
          Serial.printf("SET_BRIGHTNESS réussi\n");
        }
      }
      break;
    }
    
    case RESPONSE_PONG_CMD: {
      int8_t rssi = (int8_t)data[10];
      uint8_t channel = data[11];
      Serial.printf("PONG reçu de %s - RSSI: %d dBm, Canal: %d\n",
                    getMACString(mac).c_str(), rssi, channel);
      break;
    }
    
    default:
      Serial.printf("Réponse inconnue: 0x%02X\n", cmdType);
      break;
  }
}

// Fonction pour récupérer les stats d'un receiver spécifique
bool getReceiverStats(const uint8_t* targetMac, ReceiverStats* stats) {
  if (targetMac == nullptr || stats == nullptr) {
    return false;
  }
  
  // Chercher le receiver dans le tableau découvert
  for (int i = 0; i < receiverCount; i++) {
    if (discoveredReceivers[i].isValid && 
        memcmp(discoveredReceivers[i].macAddress, targetMac, 6) == 0) {
      // Vérifier si on a des stats récentes (moins de 5 secondes)
      if (receiverStatsArray[i].timestamp > 0 && 
          (millis() - receiverStatsArray[i].timestamp) < 5000) {
        memcpy(stats, &receiverStatsArray[i], sizeof(ReceiverStats));
        return true;
      }
      return false;
    }
  }
  
  return false;
}

