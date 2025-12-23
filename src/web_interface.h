#ifndef WEB_INTERFACE_H
#define WEB_INTERFACE_H

#include <WebServer.h>

// Serveur web
extern WebServer webServer;

// Timing boot (pour stabilisation réseau)
extern unsigned long bootTime;

// Fonctions de gestion du serveur web
void setupWebRoutes();
void handleHome();
void handleLEDTubes();
void handleRoot();
void handleDMXConsole(); // Console DMX avancée
void handleConfig(); // Page de configuration indépendante
void handleSetSourceAPI(); // API pour définir la source active
void handleDMXAPI();
void handleConfigAPI();
void handleGetConfigAPI();
void handleStatusAPI();
void handleWebControlStatusAPI(); // API statut contrôle web
void handleGroupsAPI(); // API gestion ESP-NOW groups
void handleBroadcastChannel(); // API diffusion du canal WiFi
void handleDebugListFiles(); // API DEBUG: Lister fichiers LittleFS
void handleQLCImportAPI(); // API QLC+ Import - Charger fichier depuis LittleFS
void handleQLCImportDirectAPI(); // API QLC+ Import Direct - Accepter XML en POST
void handleRebootAPI(); // API redémarrage ESP32
void handleOTAUpdateAPI(); // API mise à jour OTA
void handleOTAUpdateLatestAPI(); // API mise à jour OTA vers dernière version (rapide)
void handleOTADeleteAPI(); // API suppression version OTA
void handleVersionAPI(); // API récupération versions firmware et LittleFS
void handleOTAListAPI(); // API récupération liste des versions OTA disponibles
void handleGetSerialDebugAPI(); // API récupération état Serial debug
void handleSetSerialDebugAPI(); // API modification état Serial debug

// API DMX Console
void handleGetDMXSetup();
void handleSaveDMXSetup();
void handleGetDMXScenes();
void handleSaveDMXScenes();
void handleSaveDMXScenesChunk();
void handleGetDMXCustomDesks();
void handleSaveDMXCustomDesks();
void handleGetDMXSequences();
void handleSaveDMXSequences();
void handleSaveDMXSequencesChunk();
void handleGetDMXSets();
void handleSaveDMXSets();
void handleGetDMXFixtures();
void handleSaveFixtureType();
void handleGetDMXState();

// API Snapshots
void handleGetSnapshot1();
void handleSaveSnapshot1();
void handleSaveSnapshot1Chunk();
void handleGetSnapshot2();
void handleSaveSnapshot2();
void handleSaveSnapshot2Chunk();
void handleGetSnapshot3();
void handleSaveSnapshot3();
void handleSaveSnapshot3Chunk();
void handleSaveSnapshotChunk(const char* filepath);

// API Links et Virtual Dimmers
void handleGetDMXLinks();
void handleSaveDMXLinks();
void handleGetVirtualDimmers();
void handleSaveVirtualDimmers();

// API Monitor 2D
void handleGetDMXMonitor2D();
void handleSaveDMXMonitor2D();

// API MIDI Mappings
void handleGetMIDIMappings();
void handleSaveMIDIMappings();

void handleNotFound();

// Fonctions OTA
void performOTAUpdate(const char* firmwareURL, const char* littlefsURL);
bool performLittleFSUpdate(const char* littlefsURL, bool skipRestart = false);
void displayOTAProgress(int percentage, const char* message);
bool repairWiFiConnection(); // Réparation automatique de la connexion WiFi

#endif

