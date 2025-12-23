#ifndef DMX_CONSOLE_H
#define DMX_CONSOLE_H

#include <Arduino.h>
#include <AsyncWebSocket.h>
#include <vector>

// Universe DMX (512 canaux)
extern uint8_t dmxLogical[512];         // Valeurs logiques (pré-virtual dimmers, pré-masters)
extern uint8_t* dmxUniverse;            // Alias pour compatibilité (pointe vers dmxLogical)
extern uint8_t dmxOutputBuffer[512];   // Buffer de sortie final (après VD, flashs, etc.)

// Pointeur WebSocket global
extern AsyncWebSocket* ws;

// Structure pour gérer les fades
struct FadeState {
  bool active;
  uint32_t startTime;
  uint32_t duration;
  uint32_t lastBroadcastTime;  // Pour l'envoi temps réel
  uint8_t startValues[512];
  uint8_t targetValues[512];
};

extern FadeState fadeState;

// Structure pour gérer les overlays flash additifs
struct FlashOverlay {
  String sceneId;
  uint8_t channels[512];       // Valeurs de la scène flash
  bool fadeOutStarted;         // false = hold, true = fade-out
  uint32_t fadeOutDuration;    // Durée totale du fade-out (ms)
  uint32_t fadeOutStartTime;   // Timestamp du début du fade-out
  uint32_t holdStartTime;      // Timestamp du début du HOLD (pour timeout)
};

extern std::vector<FlashOverlay> activeFlashes;

// Structures pour les virtual dimmers
#define MAX_VD 32                      // Nombre maximum de virtual dimmers
#define MAX_VD_PER_CH 4                // Nombre maximum de VD par canal

struct VirtualDimmer {
  String id;                           // Identifiant logique (ex: "vd_1234567890")
  uint8_t value;                       // Valeur 0-255
};

struct ChannelVD {
  uint8_t vdIndices[MAX_VD_PER_CH];    // Indices dans vdList, 0xFF = sentinelle (aucun VD)
};

extern VirtualDimmer vdList[MAX_VD];
extern ChannelVD channelVD[512];
extern uint8_t vdCount;                // Nombre de VD actuellement chargés

// Channel Locks / Manual Override (-1 = unlocked, 0-255 = locked value)
extern int16_t channelLocks[512];

// Fonctions
void initDMXConsole();
void updateFade();
void startFade(uint32_t duration);
void sendFullDMXState(AsyncWebSocket* ws, uint8_t* buffer);
void updateFlashOverlays(uint8_t* outputBuffer);
void applyVirtualDimmers();            // Applique les virtual dimmers sur dmxLogical → dmxOutputBuffer
void buildChannelVDTable();            // Construit channelVD[] depuis la configuration
void applyChannelLocks();              // Applique les channel locks sur dmxOutputBuffer
void setChannelLock(uint16_t channel, int16_t value);  // Verrouiller/déverrouiller un canal
void clearAllChannelLocks();           // Déverrouiller tous les canaux

// Structures pour le streaming optimisé du moniteur 2D
struct Monitor2DStreamState {
  bool enabled;                        // Streaming activé
  uint8_t frequency;                   // Fréquence en Hz (1-25)
  uint16_t changedChannels[512];       // Liste des canaux modifiés (indices 0-511)
  uint8_t changedCount;                // Nombre de canaux modifiés
  uint8_t lastValues[512];             // Dernières valeurs envoyées
  uint32_t lastFullFrameTime;          // Timestamp de la dernière trame complète
  uint32_t lastReducedFrameTime;       // Timestamp de la dernière trame réduite
  uint32_t lastComparisonTime;         // Timestamp de la dernière comparaison
  uint16_t lastReducedChannels[512];  // Canaux de la dernière trame réduite
  uint8_t lastReducedCount;            // Nombre de canaux dans la dernière trame réduite
};

extern Monitor2DStreamState monitor2dStream;

// Fonctions pour le streaming moniteur 2D
void initMonitor2DStream();
void setMonitor2DStreamEnabled(bool enabled, uint8_t frequency = 10);
void updateMonitor2DStream();
void sendMonitor2DFullFrame(AsyncWebSocket* websocket, uint8_t* dmxBuffer);
void sendMonitor2DReducedFrame(AsyncWebSocket* websocket, uint8_t* dmxBuffer);
void sendMonitor2DRefreshFrame(AsyncWebSocket* websocket, uint8_t* dmxBuffer);

// WebSocket
void onWsEvent(AsyncWebSocket *server, AsyncWebSocketClient *client, 
               AwsEventType type, void *arg, uint8_t *data, size_t len);
void handleWsMessage(const char* msg, AsyncWebSocket* ws);

#endif // DMX_CONSOLE_H

