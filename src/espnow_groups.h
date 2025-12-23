#ifndef ESPNOW_GROUPS_H
#define ESPNOW_GROUPS_H

#include <Arduino.h>
#include <esp_now.h>

// Codes de commande ESP-NOW
#define REQUEST_MAC_CMD 0xFB      // Demander adresse MAC
#define RESPONSE_MAC_CMD 0xFC     // Réponse avec MAC
#define ENTER_REMOTE_SETUP_CMD 0xFD  // Entrer setup (clignoter)
#define EXIT_REMOTE_SETUP_CMD 0xFE   // Sortir setup
#define SET_GROUP_NUMBER_CMD 0xFF    // Définir numéro de groupe
#define PANIC_RESTART_CMD 0xF9       // Redémarrer tous

// Nombre maximum de groupes
#define NBGROUPS 10

// Nombre maximum de récepteurs découverts
#define MAX_RECEIVERS 64

// Structure pour stocker les informations d'un récepteur découvert
struct DiscoveredReceiver {
  uint8_t macAddress[6];  // Adresse MAC du récepteur
  bool isValid;           // true si cette entrée contient une MAC valide
  uint32_t lastSeen;      // Timestamp de dernière détection (millis())
  uint8_t groupNumber;    // Numéro de groupe actuel du récepteur
  uint8_t channel;        // Canal WiFi (0 = non défini)
  uint16_t ledCount;      // Nombre de LEDs (0 = non défini)
  uint8_t brightness;     // Luminosité max (0 = non défini)
  bool statsSerialEnabled; // Stats sur serial activées
};

// Structure pour stocker les infos détaillées d'un récepteur
struct ReceiverInfo {
  uint8_t macAddress[6];  // Adresse MAC
  uint8_t groupNumber;    // Numéro de groupe
  uint8_t version;        // Version firmware (legacy)
  uint8_t channel;        // Canal WiFi
  uint16_t ledCount;      // Nombre de LEDs
  uint8_t brightness;     // Luminosité max
  int8_t rssi;            // RSSI (force du signal)
  uint32_t uptime;        // Uptime en secondes
  uint32_t freeHeap;      // Mémoire libre
  uint8_t mode;           // Mode actuel (0=RUNNING, 1=SETUP, 2=SCAN, 3=IDENTIFY)
  bool statsActive;       // Envoi stats périodiques actif
  bool valid;             // Données valides
  uint32_t timestamp;     // Timestamp de réception
  char firmwareTimestamp[25];  // Timestamp du firmware (ex: "Nov 27 2025 14:32:15")
};

// Structure pour stocker les résultats d'un scan de canaux
struct ScanResults {
  uint8_t macAddress[6];  // MAC du récepteur
  uint8_t bestChannel;    // Meilleur canal trouvé
  uint8_t packetsPerChannel[14]; // Paquets par canal (index 1-13)
  bool valid;             // Données valides
  uint32_t timestamp;     // Timestamp de réception
};

// Structure pour stocker les stats périodiques
struct ReceiverStats {
  uint8_t macAddress[6];  // MAC du récepteur
  uint32_t packetCount;   // Paquets DMX reçus depuis dernier rapport
  int8_t rssi;            // RSSI actuel
  uint8_t channel;        // Canal WiFi
  uint32_t uptime;        // Uptime en secondes
  uint8_t groupNumber;    // Groupe actuel
  uint32_t timestamp;     // Timestamp de réception
};

// Variables globales
extern DiscoveredReceiver discoveredReceivers[MAX_RECEIVERS];
extern int receiverCount;
extern bool discoveryActive;
extern bool discoveryComplete;
extern unsigned long discoveryStartTime;


// Variables pour stocker les réponses des récepteurs
extern ReceiverInfo lastReceiverInfo;
extern ScanResults lastScanResults;
extern ReceiverStats lastReceiverStats;
extern bool newInfoReceived;
extern bool newScanReceived;
extern bool newStatsReceived;

// Tableau pour stocker les stats par MAC (un par receiver découvert)
extern ReceiverStats receiverStatsArray[MAX_RECEIVERS];
extern uint8_t lastAckCmd;
extern uint8_t lastAckStatus;
extern bool newAckReceived;

// Fonctions de découverte
void initDiscoveredReceivers();
bool addDiscoveredReceiver(const uint8_t* macAddress, uint8_t groupNumber);
void startReceiversDiscovery();
void sendMACRequest();
void processReceiversDiscovery();
String getMACString(const uint8_t* macAddress);

// Fonctions de configuration des récepteurs
void sendEnterRemoteSetup(const uint8_t* targetMac);
void sendExitRemoteSetup(const uint8_t* targetMac);
void sendSetGroupNumber(const uint8_t* targetMac, uint8_t groupNumber);
void sendPanicRestart();
void sendOTAUpdateCommand(const uint8_t* targetMac, const char* ssid, const char* password);

// Nouvelles fonctions de commande (v68+)
void sendGetInfo(const uint8_t* targetMac);
void sendGetChannel(const uint8_t* targetMac);
void sendStartScan(const uint8_t* targetMac);
void sendSetChannel(const uint8_t* targetMac, uint8_t channel);
void broadcastChannelOnAllChannels(uint8_t targetChannel);
void sendSetLedCount(const uint8_t* targetMac, uint16_t ledCount);
void sendStartStats(const uint8_t* targetMac);
void sendStopStats(const uint8_t* targetMac);
void sendSetBrightness(const uint8_t* targetMac, uint8_t brightness);
void sendRestartSingle(const uint8_t* targetMac);
void sendSaveConfig(const uint8_t* targetMac);
void sendIdentify(const uint8_t* targetMac);
void sendPing(const uint8_t* targetMac);
void sendSetStatsSerial(const uint8_t* targetMac, bool enabled);

// Fonction de traitement des réponses
void processReceiverResponse(const uint8_t* mac, const uint8_t* data, int len);

// Fonction pour récupérer les stats d'un receiver spécifique
bool getReceiverStats(const uint8_t* targetMac, ReceiverStats* stats);

#endif // ESPNOW_GROUPS_H

