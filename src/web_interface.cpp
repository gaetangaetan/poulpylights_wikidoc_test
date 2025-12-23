#include "web_interface.h"
#include "config.h"
#include "modes.h"
#include "dmx_manager.h"
#include "espnow_groups.h"
#include "presets_manager.h"
#include "display_manager.h"
#include "debug.h"
#include "dmx_console.h"
#include <LittleFS.h>
#include <ArduinoJson.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClient.h>
#include <EEPROM.h>
#include <Update.h>
#include <ESPAsyncWebServer.h>
#include <AsyncWebSocket.h>

// Serveur web
WebServer webServer(80);

// Vérifier et libérer le mutex si timeout dépassé
// Fonction utilitaire pour parser une adresse MAC
bool parseMacAddress(const String& macStr, uint8_t* outMac) {
  int values[6];
  if (sscanf(macStr.c_str(), "%02X:%02X:%02X:%02X:%02X:%02X",
             &values[0], &values[1], &values[2], &values[3], &values[4], &values[5]) == 6) {
    for (int i = 0; i < 6; i++) {
      outMac[i] = (uint8_t)values[i];
    }
    return true;
  }
  return false;
}

// Configuration des routes
void setupWebRoutes() {
  // Page d'accueil
  webServer.on("/", handleHome);
  
  // Page interface rubans LED
  webServer.on("/ledtubes", handleLEDTubes);
  
  // Page console DMX avancée
  webServer.on("/dmx-console", handleDMXConsole);
  webServer.on("/dmx-console.html", handleDMXConsole); // Compatibilité avec l'extension .html
  
  // Page de configuration indépendante
  webServer.on("/config", handleConfig);
  webServer.on("/config.html", handleConfig); // Compatibilité avec l'extension .html
  
  // Routes API
  webServer.on("/api/dmx", HTTP_POST, handleDMXAPI);
  webServer.on("/api/set_source", HTTP_POST, handleSetSourceAPI);
  
  // Routes API DMX Console
  webServer.on("/api/dmx/setup", HTTP_GET, handleGetDMXSetup);
  webServer.on("/api/dmx/setup", HTTP_POST, handleSaveDMXSetup);
  webServer.on("/api/dmx/scenes", HTTP_GET, handleGetDMXScenes);
  webServer.on("/api/dmx/scenes", HTTP_POST, handleSaveDMXScenes);
  webServer.on("/api/dmx/scenes/chunk", HTTP_POST, handleSaveDMXScenesChunk);
  webServer.on("/api/dmx/sequences", HTTP_GET, handleGetDMXSequences);
  webServer.on("/api/dmx/sequences", HTTP_POST, handleSaveDMXSequences);
  webServer.on("/api/dmx/sequences/chunk", HTTP_POST, handleSaveDMXSequencesChunk);
  webServer.on("/api/dmx/sets", HTTP_GET, handleGetDMXSets);
  webServer.on("/api/dmx/sets", HTTP_POST, handleSaveDMXSets);
  webServer.on("/api/dmx/custom-desks", HTTP_GET, handleGetDMXCustomDesks);
  webServer.on("/api/dmx/custom-desks", HTTP_POST, handleSaveDMXCustomDesks);
  webServer.on("/api/dmx/fixtures", HTTP_GET, handleGetDMXFixtures);
  webServer.on("/api/dmx/state", HTTP_GET, handleGetDMXState);
  
  // Routes API Snapshots (slots 1, 2, 3)
  webServer.on("/api/dmx/snapshot/1", HTTP_GET, handleGetSnapshot1);
  webServer.on("/api/dmx/snapshot/1", HTTP_POST, handleSaveSnapshot1);
  webServer.on("/api/dmx/snapshot/1/chunk", HTTP_POST, handleSaveSnapshot1Chunk);
  webServer.on("/api/dmx/snapshot/2", HTTP_GET, handleGetSnapshot2);
  webServer.on("/api/dmx/snapshot/2", HTTP_POST, handleSaveSnapshot2);
  webServer.on("/api/dmx/snapshot/2/chunk", HTTP_POST, handleSaveSnapshot2Chunk);
  webServer.on("/api/dmx/snapshot/3", HTTP_GET, handleGetSnapshot3);
  webServer.on("/api/dmx/snapshot/3", HTTP_POST, handleSaveSnapshot3);
  webServer.on("/api/dmx/snapshot/3/chunk", HTTP_POST, handleSaveSnapshot3Chunk);
  
  // Routes API Links et Virtual Dimmers
  webServer.on("/api/dmx/links", HTTP_GET, handleGetDMXLinks);
  webServer.on("/api/dmx/links", HTTP_POST, handleSaveDMXLinks);
  webServer.on("/api/dmx/virtualdimmers", HTTP_GET, handleGetVirtualDimmers);
  webServer.on("/api/dmx/virtualdimmers", HTTP_POST, handleSaveVirtualDimmers);
  
  // Routes API Monitor 2D
  webServer.on("/api/dmx/monitor2d", HTTP_GET, handleGetDMXMonitor2D);
  webServer.on("/api/dmx/monitor2d", HTTP_POST, handleSaveDMXMonitor2D);
  
  // Routes API MIDI Mappings
  webServer.on("/api/dmx/midi", HTTP_GET, handleGetMIDIMappings);
  webServer.on("/api/dmx/midi", HTTP_POST, handleSaveMIDIMappings);
  
  // Route dynamique pour sauvegarder un type de fixture
  // Note: webServer.on() ne supporte pas les patterns, on utilisera onNotFound modifié
  // Pour l'instant, on ajoute via un handler custom
  webServer.on("/api/config", HTTP_POST, handleConfigAPI);
  webServer.on("/api/config", HTTP_GET, handleGetConfigAPI);
  webServer.on("/api/status", HTTP_GET, handleStatusAPI);
  webServer.on("/api/webcontrol", HTTP_GET, handleWebControlStatusAPI);
  webServer.on("/api/groups", handleGroupsAPI); // GET et POST
  webServer.on("/api/ledtubes/broadcast-channel", HTTP_POST, handleBroadcastChannel); // Diffusion du canal WiFi
  webServer.on("/api/debug/ls", HTTP_GET, handleDebugListFiles); // DEBUG: Lister fichiers LittleFS
  webServer.on("/api/qlc/import", HTTP_GET, handleQLCImportAPI); // Charger fichier QLC+ depuis LittleFS
  webServer.on("/api/qlc/import-direct", HTTP_POST, handleQLCImportDirectAPI); // Import QLC+ direct depuis XML POST
  
  // API Network Info (pour MIDI setup)
  webServer.on("/api/network-info", HTTP_GET, []() {
    String json = "{\"ip\":\"" + WiFi.localIP().toString() + "\"}";
    webServer.send(200, "application/json", json);
  });
  
  // API Reboot
  webServer.on("/api/reboot", HTTP_POST, handleRebootAPI);
  
  // API OTA Update
  webServer.on("/api/ota/update", HTTP_POST, handleOTAUpdateAPI);
  
  // API OTA Update Latest (mise à jour rapide vers dernière version)
  webServer.on("/api/ota/update-latest", HTTP_POST, handleOTAUpdateLatestAPI);
  
  // API OTA Delete
  webServer.on("/api/ota/delete", HTTP_POST, handleOTADeleteAPI);
  
  // API récupération versions firmware et LittleFS
  webServer.on("/api/version", HTTP_GET, handleVersionAPI);
  
  // API récupération liste des versions OTA disponibles
  webServer.on("/api/ota/list", HTTP_GET, handleOTAListAPI);
  
  // API Serial Debug
  webServer.on("/api/debug/serial", HTTP_GET, handleGetSerialDebugAPI);
  webServer.on("/api/debug/serial", HTTP_POST, handleSetSerialDebugAPI);
  
  // Gérer les requêtes courantes du navigateur silencieusement
  webServer.on("/favicon.ico", HTTP_GET, []() {
    webServer.send(204, "image/x-icon", ""); // 204 No Content
  });
  
  webServer.on("/robots.txt", HTTP_GET, []() {
    webServer.send(200, "text/plain", "User-agent: *\nDisallow: /\n");
  });
  
  webServer.on("/apple-touch-icon.png", HTTP_GET, []() {
    webServer.send(204, "image/png", "");
  });
  
  // Fichiers statiques
  webServer.on("/style.css", []() {
    File file = LittleFS.open("/style.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    } else {
      webServer.send(404, "text/plain", "CSS not found");
    }
  });
  
  webServer.on("/script.js", []() {
    File file = LittleFS.open("/script.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    } else {
      webServer.send(404, "text/plain", "JS not found");
    }
  });
  
  webServer.on("/logo.jpg", []() {
    File file = LittleFS.open("/logo.jpg", "r");
    if (file) {
      webServer.streamFile(file, "image/jpeg");
      file.close();
    } else {
      webServer.send(404, "text/plain", "Logo not found");
    }
  });
  
  webServer.on("/logo.webp", []() {
    File file = LittleFS.open("/logo.webp", "r");
    if (file) {
      webServer.streamFile(file, "image/webp");
      file.close();
    } else {
      webServer.send(404, "text/plain", "Logo not found");
    }
  });
  
  // Manifest PWA pour mode plein écran iOS/Android
  webServer.on("/manifest.webmanifest", []() {
    File file = LittleFS.open("/manifest.webmanifest", "r");
    if (file) {
      webServer.streamFile(file, "application/manifest+json");
      file.close();
    } else {
      webServer.send(404, "text/plain", "Manifest not found");
    }
  });
  
  // Fichiers DMX Console
  webServer.on("/css/dmx-app.css", []() {
    File file = LittleFS.open("/css/dmx-app.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });
  
  webServer.on("/css/dmx-faders.css", []() {
    File file = LittleFS.open("/css/dmx-faders.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });
  
  webServer.on("/css/dmx-scenes.css", []() {
    File file = LittleFS.open("/css/dmx-scenes.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });

  webServer.on("/css/dmx-scenes-matrix.css", []() {
    File file = LittleFS.open("/css/dmx-scenes-matrix.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });

  webServer.on("/css/dmx-scenes2.css", []() {
    File file = LittleFS.open("/css/dmx-scenes2.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });

  webServer.on("/css/dmx-monitor2d.css", []() {
    File file = LittleFS.open("/css/dmx-monitor2d.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });
  
  // ============================================
  // ⚠️⚠️⚠️ ROUTES JAVASCRIPT - RÈGLE CRITIQUE ⚠️⚠️⚠️
  // ============================================
  // CHAQUE NOUVEAU FICHIER .js créé dans data/js/ DOIT AVOIR SA ROUTE ICI !
  // SANS EXCEPTION ! OUBLIER CETTE ÉTAPE = ERREUR 404 GARANTIE !
  // 
  // Pattern OBLIGATOIRE :
  //   webServer.on("/js/nom-fichier.js", []() {
  //     File file = LittleFS.open("/js/nom-fichier.js", "r");
  //     if (file) {
  //       webServer.streamFile(file, "application/javascript");
  //       file.close();
  //     } else {
  //       webServer.send(404, "text/plain", "nom-fichier.js not found");
  //     }
  //   });
  // 
  // Voir docs/DEVELOPMENT_RULES.md pour plus de détails
  // ============================================
  
  webServer.on("/js/store.js", []() {
    File file = LittleFS.open("/js/store.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/api.js", []() {
    File file = LittleFS.open("/js/api.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/delta-manager.js", []() {
    File file = LittleFS.open("/js/delta-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/dmx-mapper.js", []() {
    File file = LittleFS.open("/js/dmx-mapper.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/app.js", []() {
    File file = LittleFS.open("/js/app.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/fixtures-manager.js", []() {
    File file = LittleFS.open("/js/fixtures-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/scenes-manager.js", []() {
    File file = LittleFS.open("/js/scenes-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/scenes-page.js", []() {
    File file = LittleFS.open("/js/scenes-page.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/sequences-manager.js", []() {
    File file = LittleFS.open("/js/sequences-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/fixture-types-manager.js", []() {
    File file = LittleFS.open("/js/fixture-types-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/css/dmx-modals.css", []() {
    File file = LittleFS.open("/css/dmx-modals.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });
  
  webServer.on("/css/dmx-colorpicker.css", []() {
    File file = LittleFS.open("/css/dmx-colorpicker.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });
  
  webServer.on("/js/fader.js", []() {
    File file = LittleFS.open("/js/fader.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/color-picker.js", []() {
    File file = LittleFS.open("/js/color-picker.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/fixtures-renderer.js", []() {
    File file = LittleFS.open("/js/fixtures-renderer.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/patch-manager.js", []() {
    File file = LittleFS.open("/js/patch-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/snapshots-manager.js", []() {
    File file = LittleFS.open("/js/snapshots-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/config-validator.js", []() {
    File file = LittleFS.open("/js/config-validator.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/links-manager.js", []() {
    File file = LittleFS.open("/js/links-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/loading-tracker.js", []() {
    File file = LittleFS.open("/js/loading-tracker.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    } else {
      webServer.send(404, "text/plain", "loading-tracker.js not found");
    }
  });
  
  webServer.on("/js/virtual-dimmers-manager.js", []() {
    File file = LittleFS.open("/js/virtual-dimmers-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });

  webServer.on("/js/monitor2d-manager.js", []() {
    File file = LittleFS.open("/js/monitor2d-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/virtual-dimmers-renderer.js", []() {
    File file = LittleFS.open("/js/virtual-dimmers-renderer.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/midi-manager.js", []() {
    File file = LittleFS.open("/js/midi-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  webServer.on("/js/qlc-importer.js", []() {
    File file = LittleFS.open("/js/qlc-importer.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    } else {
      webServer.send(404, "text/plain", "qlc-importer.js not found");
    }
  });
  
  webServer.on("/js/custom-desks-manager.js", []() {
    File file = LittleFS.open("/js/custom-desks-manager.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    }
  });
  
  // Nouveau: éditeur de canevas (JS) et CSS associé
  webServer.on("/js/canvas-editor.js", []() {
    File file = LittleFS.open("/js/canvas-editor.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    } else {
      webServer.send(404, "text/plain", "canvas-editor.js not found");
    }
  });

  // ⚠️ RAPPEL : Chaque nouveau fichier .js dans data/js/ doit avoir sa route ici !
  // Voir data/js/README_ROUTES.md pour le pattern à suivre
  webServer.on("/js/debug.js", []() {
    File file = LittleFS.open("/js/debug.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    } else {
      webServer.send(404, "text/plain", "debug.js not found");
    }
  });
  
  webServer.on("/js/keyboard-shortcuts.js", []() {
    File file = LittleFS.open("/js/keyboard-shortcuts.js", "r");
    if (file) {
      webServer.streamFile(file, "application/javascript");
      file.close();
    } else {
      webServer.send(404, "text/plain", "keyboard-shortcuts.js not found");
    }
  });
  
  
  webServer.on("/css/dmx-canvas-editor.css", []() {
    File file = LittleFS.open("/css/dmx-canvas-editor.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    } else {
      webServer.send(404, "text/plain", "dmx-canvas-editor.css not found");
    }
  });
  
  webServer.on("/css/dmx-patch.css", []() {
    File file = LittleFS.open("/css/dmx-patch.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });
  
  webServer.on("/css/dmx-links.css", []() {
    File file = LittleFS.open("/css/dmx-links.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });
  
  webServer.on("/css/dmx-custom-desks.css", []() {
    File file = LittleFS.open("/css/dmx-custom-desks.css", "r");
    if (file) {
      webServer.streamFile(file, "text/css");
      file.close();
    }
  });
  
  webServer.onNotFound(handleNotFound);
  
  DEBUG_SERIAL_LN("Routes web configurées");
}

// Gestionnaire page d'accueil
void handleHome() {
  File file = LittleFS.open("/index.html", "r");
  if (file) {
    webServer.streamFile(file, "text/html");
    file.close();
  } else {
    webServer.send(500, "text/html", 
      "<html><body>"
      "<h1>Erreur</h1>"
      "<p>Impossible de charger index.html</p>"
      "</body></html>");
  }
}

// Gestionnaire page LED Tubes
void handleLEDTubes() {
  File file = LittleFS.open("/ledtubes.html", "r");
  if (file) {
    webServer.streamFile(file, "text/html");
    file.close();
  } else {
    webServer.send(500, "text/html", 
      "<html><body>"
      "<h1>Erreur</h1>"
      "<p>Impossible de charger ledtubes.html</p>"
      "</body></html>");
  }
}

// Gestionnaire page principale (ancien, garde pour compatibilité)
void handleRoot() {
  handleHome();
}

// Gestionnaire page console DMX
// API pour définir la source de contrôle active
void handleSetSourceAPI() {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }
  
  DynamicJsonDocument doc(256);
  DeserializationError error = deserializeJson(doc, webServer.arg("plain"));
  
  if (error) {
    webServer.send(400, "application/json", "{\"error\":\"Invalid JSON\"}");
    return;
  }
  
  String source = doc["source"];
  
  if (source == "led_tubes") {
    activeWebSource = SOURCE_LED_TUBES;
    DEBUG_SERIAL_LN("Source active: LED Tubes");
  } else if (source == "dmx_console") {
    activeWebSource = SOURCE_DMX_CONSOLE;
    DEBUG_SERIAL_LN("Source active: DMX Console");
  } else {
    webServer.send(400, "application/json", "{\"error\":\"Invalid source\"}");
    return;
  }
  
  webServer.send(200, "application/json", "{\"status\":\"success\"}");
}

// API DMX
void handleDMXAPI() {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }
  
  String body = webServer.arg("plain");
  DynamicJsonDocument doc(1536);
  
  if (deserializeJson(doc, body) != DeserializationError::Ok) {
    webServer.send(400, "application/json", "{\"error\":\"Invalid JSON\"}");
    return;
  }
  
  // Traitement des commandes
  if (doc.containsKey("command")) {
    String command = doc["command"];
    
    if (command == "enable_web_control") {
      webDMXControlEnabled = true;
      DEBUG_SERIAL_LN("Contrôle web activé");
      webServer.send(200, "application/json", "{\"status\":\"success\"}");
      return;
    }
    else if (command == "disable_web_control") {
      webDMXControlEnabled = false;
      DEBUG_SERIAL_LN("Contrôle web désactivé");
      webServer.send(200, "application/json", "{\"status\":\"success\"}");
      return;
    }
    else if (command == "update_dmx_values") {
      // Mise à jour partielle des valeurs DMX
      if (doc.containsKey("data") && doc["data"].is<const char*>()) {
        String hexData = doc["data"];
        int dataLength = hexData.length();
        
        if (dataLength < 2) {
          webServer.send(400, "application/json", "{\"error\":\"Data too short\"}");
          return;
        }
        
        // Lire le nombre de canaux
        int count = strtol(hexData.substring(0, 2).c_str(), NULL, 16);
        
        // Parser les paires channel/value
        for (int i = 0; i < count; i++) {
          int pos = 2 + i * 4;
          
          if (pos + 4 > dataLength) break;
          
          String channelHex = hexData.substring(pos, pos + 2);
          String valueHex = hexData.substring(pos + 2, pos + 4);
          
          int channel = strtol(channelHex.c_str(), NULL, 16);
          int value = strtol(valueHex.c_str(), NULL, 16);
          
          if (channel >= 1 && channel <= DMX_CHANNELS) {
            myDMX[channel] = (uint8_t)value;
          }
        }
        
        webServer.send(200, "application/json", "{\"status\":\"success\"}");
        return;
      }
    }
    else if (command == "save_preset") {
      // Sauvegarder un preset
      if (doc.containsKey("preset_id")) {
        int presetId = doc["preset_id"];
        String presetName = doc["name"] | "";
        
        if (savePresetToLittleFS(presetId, presetName)) {
          webServer.send(200, "application/json", "{\"status\":\"success\"}");
        } else {
          webServer.send(500, "application/json", "{\"error\":\"Save failed\"}");
        }
        return;
      }
    }
    else if (command == "load_preset") {
      // Charger un preset
      if (doc.containsKey("preset_id")) {
        int presetId = doc["preset_id"];
        
        if (loadPresetFromLittleFS(presetId)) {
          webServer.send(200, "application/json", "{\"status\":\"success\"}");
        } else {
          webServer.send(404, "application/json", "{\"error\":\"Preset not found\"}");
        }
        return;
      }
    }
  }
  
  webServer.send(200, "application/json", "{\"status\":\"success\"}");
}

// API Configuration POST
void handleConfigAPI() {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }

  String body = webServer.arg("plain");
  DynamicJsonDocument doc(512);
  
  if (deserializeJson(doc, body) != DeserializationError::Ok) {
    webServer.send(400, "application/json", "{\"error\":\"Invalid JSON\"}");
    return;
  }

  if (doc.containsKey("dmxOffset")) {
    setDMXOffset(doc["dmxOffset"]);
  }

  DynamicJsonDocument response(256);
  response["status"] = "success";
  response["dmxOffset"] = getDMXOffset();

  String responseBody;
  serializeJson(response, responseBody);
  webServer.send(200, "application/json", responseBody);
}

// API Configuration GET (pour lire l'offset et le canal WiFi)
void handleGetConfigAPI() {
  DynamicJsonDocument response(256);
  response["status"] = "success";
  response["dmxOffset"] = getDMXOffset();
  
  // Ajouter le canal WiFi actuel
  uint8_t wifiChannel = WiFi.channel();
  if (wifiChannel == 0 || wifiChannel > 13) {
    wifiChannel = 1; // Valeur par défaut si invalide
  }
  response["wifiChannel"] = wifiChannel;

  String responseBody;
  serializeJson(response, responseBody);
  webServer.send(200, "application/json", responseBody);
}

// API Statut
void handleStatusAPI() {
  DynamicJsonDocument doc(1024);
  
  extern uint8_t currentMode;
  extern const ModeConfig MODES[];
  
  doc["mode"] = currentMode;
  doc["modeName"] = MODES[currentMode].name;
  doc["webControl"] = webDMXControlEnabled;
  doc["memory"] = ESP.getFreeHeap();
  
  if (WiFi.status() == WL_CONNECTED) {
    doc["wifi"] = "Connected";
    doc["ip"] = WiFi.localIP().toString();
  } else if (WiFi.getMode() == WIFI_AP || WiFi.getMode() == WIFI_AP_STA) {
    doc["wifi"] = "AP Mode";
    doc["ip"] = WiFi.softAPIP().toString();
  } else {
    doc["wifi"] = "Disconnected";
  }
  
  String response;
  serializeJson(doc, response);
  
  webServer.send(200, "application/json", response);
}

// API Web Control Status
void handleWebControlStatusAPI() {
  DynamicJsonDocument doc(256);
  
  doc["web_control_enabled"] = webDMXControlEnabled;
  
  String response;
  serializeJson(doc, response);
  
  webServer.send(200, "application/json", response);
}

// API Groups (Gestion ESP-NOW)
void handleGroupsAPI() {
  // Serial.println("=== handleGroupsAPI() appelée ==="); // Debug verbose
  
  if (webServer.method() == HTTP_GET) {
    // GET : Retourner la liste des récepteurs découverts
    DynamicJsonDocument response(2048);
    JsonArray receivers = response.createNestedArray("receivers");
    
    for (int i = 0; i < receiverCount; i++) {
      if (discoveredReceivers[i].isValid) {
        JsonObject receiver = receivers.createNestedObject();
        
        // Convertir la MAC en string
        String macStr = getMACString(discoveredReceivers[i].macAddress);
        receiver["mac"] = macStr;
        receiver["group"] = discoveredReceivers[i].groupNumber;
        receiver["lastSeen"] = discoveredReceivers[i].lastSeen;
        receiver["channel"] = discoveredReceivers[i].channel;
        receiver["ledCount"] = discoveredReceivers[i].ledCount;
        receiver["brightness"] = discoveredReceivers[i].brightness;
        receiver["statsSerial"] = discoveredReceivers[i].statsSerialEnabled;
      }
    }
    
    response["count"] = receiverCount;
    response["discoveryActive"] = discoveryActive;
    response["discoveryComplete"] = discoveryComplete;
    
    // Ajouter le canal WiFi actuel (tous les receivers répondent sur ce canal)
    uint8_t currentWifiChannel = WiFi.channel();
    if (currentWifiChannel == 0 || currentWifiChannel > 13) {
      currentWifiChannel = 1;
    }
    response["wifiChannel"] = currentWifiChannel;
    
    // Ajouter les valeurs DMX actuelles pour les groupes (canaux 1-31)
    JsonArray dmxValues = response.createNestedArray("dmxValues");
    for (int i = 1; i <= 31; i++) {  // Canaux 1-31 (mode + 3*10 groupes)
      dmxValues.add(myDMX[i]);
    }
    
    String responseStr;
    serializeJson(response, responseStr);
    
    webServer.send(200, "application/json", responseStr);
    // Serial.printf("Liste des récepteurs envoyée: %d récepteurs + valeurs DMX\n", receiverCount); // Debug verbose
    
  } else if (webServer.method() == HTTP_POST) {
    // POST : Commandes pour la gestion des groupes
    DynamicJsonDocument doc(512);
    DeserializationError error = deserializeJson(doc, webServer.arg("plain"));
    
    if (error) {
      Serial.println("Erreur parsing JSON pour groups API");
      webServer.send(400, "application/json", "{\"error\":\"Invalid JSON\"}");
      return;
    }
    
    String command = doc["command"];
    Serial.printf("Commande reçue: %s\n", command.c_str());
    
    if (command == "scan_receivers") {
      // Démarrer le scanning des récepteurs
      Serial.println("Démarrage du scan des récepteurs...");
      startReceiversDiscovery();
      webServer.send(200, "application/json", "{\"status\":\"scanning_started\"}");
      
    } else if (command == "select_receiver") {
      // Sélectionner un récepteur (le faire clignoter)
      String macStr = doc["mac"];
      
      // Trouver le récepteur par MAC
      for (int i = 0; i < receiverCount; i++) {
        if (discoveredReceivers[i].isValid) {
          String receiverMac = getMACString(discoveredReceivers[i].macAddress);
          if (receiverMac == macStr) {
            Serial.printf("Sélection du récepteur: %s\n", macStr.c_str());
            sendEnterRemoteSetup(discoveredReceivers[i].macAddress);
            webServer.send(200, "application/json", "{\"status\":\"receiver_selected\"}");
            return;
          }
        }
      }
      
      webServer.send(404, "application/json", "{\"error\":\"Receiver not found\"}");
      
    } else if (command == "set_group") {
      // Changer le groupe d'un récepteur
      String macStr = doc["mac"];
      int newGroup = doc["group"];
      
      if (newGroup < 0 || newGroup >= NBGROUPS) {
        webServer.send(400, "application/json", "{\"error\":\"Invalid group number\"}");
        return;
      }
      
      // Trouver le récepteur par MAC
      for (int i = 0; i < receiverCount; i++) {
        if (discoveredReceivers[i].isValid) {
          String receiverMac = getMACString(discoveredReceivers[i].macAddress);
          if (receiverMac == macStr) {
            Serial.printf("Changement de groupe pour %s: %d -> %d\n", 
                         macStr.c_str(), discoveredReceivers[i].groupNumber, newGroup);
            
            // Mettre à jour localement
            discoveredReceivers[i].groupNumber = newGroup;
            
            // Envoyer la commande au récepteur
            sendSetGroupNumber(discoveredReceivers[i].macAddress, newGroup);
            
            webServer.send(200, "application/json", "{\"status\":\"group_updated\"}");
            return;
          }
        }
      }
      
      webServer.send(404, "application/json", "{\"error\":\"Receiver not found\"}");
      
    } else if (command == "deselect_receiver") {
      // Désélectionner le récepteur (arrêter le clignotement)
      String macStr = doc["mac"];
      
      // Trouver le récepteur par MAC  
      for (int i = 0; i < receiverCount; i++) {
        if (discoveredReceivers[i].isValid) {
          String receiverMac = getMACString(discoveredReceivers[i].macAddress);
          if (receiverMac == macStr) {
            Serial.printf("Désélection du récepteur: %s\n", macStr.c_str());
            sendExitRemoteSetup(discoveredReceivers[i].macAddress);
            webServer.send(200, "application/json", "{\"status\":\"receiver_deselected\"}");
            return;
          }
        }
      }
      
      webServer.send(404, "application/json", "{\"error\":\"Receiver not found\"}");
      
    } else if (command == "panic_restart") {
      // PANIC - Redémarrer tous les récepteurs
      Serial.println("PANIC: Redémarrage de tous les récepteurs...");
      sendPanicRestart();
      webServer.send(200, "application/json", "{\"status\":\"panic_sent\"}");
      
    } else if (command == "update_firmware") {
      // Mettre à jour le firmware d'un récepteur spécifique
      String macStr = doc["mac"];
      String ssid = doc["ssid"];
      String password = doc.containsKey("password") ? doc["password"].as<String>() : "";
      
      if (ssid.length() == 0) {
        webServer.send(400, "application/json", "{\"error\":\"SSID required\"}");
        return;
      }
      
      if (macStr.length() == 0) {
        // Si pas de MAC, envoyer en broadcast
        Serial.println("OTA Update: Envoi en broadcast (tous les récepteurs)");
        sendOTAUpdateCommand(nullptr, ssid.c_str(), password.length() > 0 ? password.c_str() : nullptr);
        webServer.send(200, "application/json", "{\"status\":\"ota_sent\",\"target\":\"broadcast\"}");
        return;
      }
      
      // Parser la MAC string en uint8_t[6]
      uint8_t targetMac[6];
      int values[6];
      if (sscanf(macStr.c_str(), "%02X:%02X:%02X:%02X:%02X:%02X",
                 &values[0], &values[1], &values[2], &values[3], &values[4], &values[5]) == 6) {
        for (int i = 0; i < 6; i++) {
          targetMac[i] = (uint8_t)values[i];
        }
        
        // Trouver le récepteur par MAC
        bool found = false;
        for (int i = 0; i < receiverCount; i++) {
          if (discoveredReceivers[i].isValid &&
              memcmp(discoveredReceivers[i].macAddress, targetMac, 6) == 0) {
            Serial.printf("OTA Update: Envoi à %s\n", macStr.c_str());
            sendOTAUpdateCommand(targetMac, ssid.c_str(), password.length() > 0 ? password.c_str() : nullptr);
            webServer.send(200, "application/json", "{\"status\":\"ota_sent\",\"target\":\"" + macStr + "\"}");
            found = true;
            break;
          }
        }
        
        if (!found) {
          webServer.send(404, "application/json", "{\"error\":\"Receiver not found\"}");
        }
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address format\"}");
      }
      
    } else if (command == "update_firmware_all") {
      // Mettre à jour le firmware de tous les récepteurs découverts
      String ssid = doc["ssid"];
      String password = doc.containsKey("password") ? doc["password"].as<String>() : "";
      
      if (ssid.length() == 0) {
        webServer.send(400, "application/json", "{\"error\":\"SSID required\"}");
        return;
      }
      
      if (receiverCount == 0) {
        webServer.send(400, "application/json", "{\"error\":\"No receivers discovered\"}");
        return;
      }
      
      int sentCount = 0;
      for (int i = 0; i < receiverCount; i++) {
        if (discoveredReceivers[i].isValid) {
          String macStr = getMACString(discoveredReceivers[i].macAddress);
          Serial.printf("OTA Update: Envoi à %s\n", macStr.c_str());
          sendOTAUpdateCommand(discoveredReceivers[i].macAddress, 
                              ssid.c_str(), 
                              password.length() > 0 ? password.c_str() : nullptr);
          sentCount++;
          delay(50); // Petit délai entre les envois
        }
      }
      
      Serial.printf("OTA Update: %d récepteur(s) mis à jour\n", sentCount);
      webServer.send(200, "application/json", 
                    "{\"status\":\"ota_sent\",\"count\":" + String(sentCount) + "}");
      
    // ========== NOUVELLES COMMANDES (v68+) ==========
    
    } else if (command == "get_info") {
      // Demander les infos complètes d'un récepteur
      String macStr = doc["mac"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        newInfoReceived = false;
        sendGetInfo(targetMac);
        
        // Attendre la réponse (max 2 secondes)
        unsigned long startTime = millis();
        while (!newInfoReceived && millis() - startTime < 2000) {
          delay(10);
          yield();
        }
        
        if (newInfoReceived) {
          DynamicJsonDocument response(512);
          response["mac"] = getMACString(lastReceiverInfo.macAddress);
          response["group"] = lastReceiverInfo.groupNumber;
          response["firmware"] = lastReceiverInfo.firmwareTimestamp;  // Timestamp du firmware
          response["channel"] = lastReceiverInfo.channel;
          response["ledCount"] = lastReceiverInfo.ledCount;
          response["brightness"] = lastReceiverInfo.brightness;
          response["rssi"] = lastReceiverInfo.rssi;
          response["uptime"] = lastReceiverInfo.uptime;
          response["freeHeap"] = lastReceiverInfo.freeHeap;
          response["mode"] = lastReceiverInfo.mode;
          response["statsActive"] = lastReceiverInfo.statsActive;
          
          String responseStr;
          serializeJson(response, responseStr);
          webServer.send(200, "application/json", responseStr);
        } else {
          webServer.send(504, "application/json", "{\"error\":\"Timeout waiting for response\"}");
        }
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "get_channel") {
      // Demander le canal WiFi d'un récepteur
      String macStr = doc["mac"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        sendGetChannel(targetMac);
        webServer.send(200, "application/json", "{\"status\":\"channel_request_sent\"}");
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "start_scan") {
      // Demander à un récepteur de scanner les canaux
      String macStr = doc["mac"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        newScanReceived = false;
        sendStartScan(targetMac);
        
        // Attendre la réponse (scan peut prendre jusqu'à 10 secondes)
        unsigned long startTime = millis();
        while (!newScanReceived && millis() - startTime < 15000) {
          delay(100);
          yield();
        }
        
        if (newScanReceived) {
          DynamicJsonDocument response(512);
          response["mac"] = getMACString(lastScanResults.macAddress);
          response["bestChannel"] = lastScanResults.bestChannel;
          
          JsonArray channels = response.createNestedArray("packetsPerChannel");
          for (int i = 1; i <= 13; i++) {
            channels.add(lastScanResults.packetsPerChannel[i]);
          }
          
          String responseStr;
          serializeJson(response, responseStr);
          webServer.send(200, "application/json", responseStr);
        } else {
          webServer.send(504, "application/json", "{\"error\":\"Timeout waiting for scan results\"}");
        }
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "set_led_count") {
      // Définir le nombre de LEDs d'un récepteur
      String macStr = doc["mac"];
      int ledCount = doc["ledCount"];
      Serial.printf("SET_LED_COUNT: mac=%s, ledCount=%d\n", macStr.c_str(), ledCount);
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        Serial.printf("MAC parsée avec succès, envoi commande...\n");
        sendSetLedCount(targetMac, ledCount);
        
        // Mettre à jour discoveredReceivers immédiatement
        for (int i = 0; i < receiverCount; i++) {
          if (discoveredReceivers[i].isValid && 
              memcmp(discoveredReceivers[i].macAddress, targetMac, 6) == 0) {
            discoveredReceivers[i].ledCount = ledCount;
            break;
          }
        }
        
        webServer.send(200, "application/json", "{\"status\":\"led_count_sent\"}");
      } else {
        Serial.printf("ERREUR: MAC invalide: '%s'\n", macStr.c_str());
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "start_stats") {
      // Démarrer l'envoi périodique de stats par un récepteur
      String macStr = doc["mac"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        sendStartStats(targetMac);
        webServer.send(200, "application/json", "{\"status\":\"stats_started\"}");
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "stop_stats") {
      // Arrêter l'envoi périodique de stats par un récepteur
      String macStr = doc["mac"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        sendStopStats(targetMac);
        webServer.send(200, "application/json", "{\"status\":\"stats_stopped\"}");
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "get_stats") {
      // Récupérer les stats d'un receiver spécifique
      String macStr = doc.containsKey("mac") ? doc["mac"].as<String>() : "";
      
      if (macStr.length() == 0) {
        webServer.send(400, "application/json", "{\"error\":\"MAC address required\"}");
        return;
      }
      
      // Parser la MAC
      uint8_t targetMac[6];
      int values[6];
      if (sscanf(macStr.c_str(), "%02X:%02X:%02X:%02X:%02X:%02X",
                 &values[0], &values[1], &values[2], &values[3], &values[4], &values[5]) != 6) {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address format\"}");
        return;
      }
      
      for (int i = 0; i < 6; i++) {
        targetMac[i] = (uint8_t)values[i];
      }
      
      // Récupérer les stats du receiver
      ReceiverStats stats;
      if (getReceiverStats(targetMac, &stats)) {
        DynamicJsonDocument response(256);
        response["mac"] = macStr;
        response["packetCount"] = stats.packetCount;
        response["rssi"] = stats.rssi;
        response["channel"] = stats.channel;
        response["uptime"] = stats.uptime;
        response["group"] = stats.groupNumber;
        response["timestamp"] = stats.timestamp;
        
        String responseStr;
        serializeJson(response, responseStr);
        webServer.send(200, "application/json", responseStr);
      } else {
        webServer.send(200, "application/json", "{\"status\":\"no_new_stats\"}");
      }
      
    } else if (command == "set_brightness") {
      // Définir la luminosité max d'un récepteur
      String macStr = doc["mac"];
      int brightness = doc["brightness"];
      Serial.printf("SET_BRIGHTNESS: mac=%s, brightness=%d\n", macStr.c_str(), brightness);
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        if (brightness >= 0 && brightness <= 255) {
          Serial.printf("MAC parsée avec succès, envoi commande...\n");
          sendSetBrightness(targetMac, brightness);
          
          // Mettre à jour discoveredReceivers immédiatement
          for (int i = 0; i < receiverCount; i++) {
            if (discoveredReceivers[i].isValid && 
                memcmp(discoveredReceivers[i].macAddress, targetMac, 6) == 0) {
              discoveredReceivers[i].brightness = brightness;
              break;
            }
          }
          
          webServer.send(200, "application/json", "{\"status\":\"brightness_sent\"}");
        } else {
          Serial.printf("ERREUR: Brightness hors limites: %d\n", brightness);
          webServer.send(400, "application/json", "{\"error\":\"Brightness must be 0-255\"}");
        }
      } else {
        Serial.printf("ERREUR: MAC invalide: '%s'\n", macStr.c_str());
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "set_stats_serial") {
      // Activer/désactiver les stats sur le serial d'un récepteur
      String macStr = doc["mac"];
      bool enabled = doc["enabled"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        sendSetStatsSerial(targetMac, enabled);
        webServer.send(200, "application/json", "{\"status\":\"stats_serial_sent\"}");
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "restart_single") {
      // Redémarrer un seul récepteur
      String macStr = doc["mac"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        sendRestartSingle(targetMac);
        webServer.send(200, "application/json", "{\"status\":\"restart_sent\"}");
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "save_config") {
      // Sauvegarder la config d'un récepteur en EEPROM
      String macStr = doc["mac"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        sendSaveConfig(targetMac);
        webServer.send(200, "application/json", "{\"status\":\"save_config_sent\"}");
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "identify") {
      // Faire clignoter un récepteur pour l'identifier
      String macStr = doc["mac"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        sendIdentify(targetMac);
        webServer.send(200, "application/json", "{\"status\":\"identify_sent\"}");
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    } else if (command == "ping") {
      // Ping un récepteur
      String macStr = doc["mac"];
      uint8_t targetMac[6];
      if (parseMacAddress(macStr, targetMac)) {
        sendPing(targetMac);
        webServer.send(200, "application/json", "{\"status\":\"ping_sent\"}");
      } else {
        webServer.send(400, "application/json", "{\"error\":\"Invalid MAC address\"}");
      }
      
    // ========== FIN NOUVELLES COMMANDES ==========
      
    } else {
      webServer.send(400, "application/json", "{\"error\":\"Unknown command\"}");
    }
    
  } else {
    webServer.send(405, "application/json", "{\"error\":\"Method not allowed\"}");
  }
}

// Gestionnaire page console DMX avancée
void handleDMXConsole() {
  File file = LittleFS.open("/dmx-console.html", "r");
  if (file) {
    webServer.streamFile(file, "text/html");
    file.close();
  } else {
    webServer.send(500, "text/html",
      "<html><body>"
      "<h1>Erreur</h1>"
      "<p>Impossible de charger dmx-console.html</p>"
      "</body></html>");
  }
}

// Gestionnaire page de configuration indépendante
void handleConfig() {
  File file = LittleFS.open("/config.html", "r");
  if (file) {
    webServer.streamFile(file, "text/html");
    file.close();
  } else {
    webServer.send(500, "text/html",
      "<html><body>"
      "<h1>Erreur</h1>"
      "<p>Impossible de charger config.html</p>"
      "</body></html>");
  }
}

// API DMX Console - Get Setup
void handleGetDMXSetup() {
  File file = LittleFS.open("/dmx/setup.json", "r");
  if (file) {
    // Lire le JSON depuis le fichier
    String jsonStr = file.readString();
    file.close();
    
    // Parser le JSON
    DynamicJsonDocument doc(32768); // Augmenté pour inclure lockedChannels
    DeserializationError error = deserializeJson(doc, jsonStr);
    
    if (error) {
      // Si parsing échoue, renvoyer tel quel
      webServer.send(200, "application/json", jsonStr);
      return;
    }
    
    // Ajouter les locked channels au JSON (format sparse pour économie) - ancien système
    JsonObject lockedChannels = doc.createNestedObject("lockedChannels");
    for (int i = 0; i < 512; i++) {
      if (g_lockedChannels[i] != -1) {
        lockedChannels[String(i)] = g_lockedChannels[i];
      }
    }
    
    // Ajouter les channel locks (nouveau système) - format sparse
    extern int16_t channelLocks[512];
    JsonObject channelLocksObj = doc.createNestedObject("channelLocks");
    JsonObject channelLockedValuesObj = doc.createNestedObject("channelLockedValues");
    for (int i = 0; i < 512; i++) {
      if (channelLocks[i] >= 0) {
        channelLocksObj[String(i)] = true;
        channelLockedValuesObj[String(i)] = channelLocks[i];
      }
    }
    
    // Sérialiser et envoyer
    String output;
    serializeJson(doc, output);
    webServer.send(200, "application/json", output);
  } else {
    webServer.send(404, "application/json", "{\"error\":\"Setup not found\"}");
  }
}

// API DMX Console - Save Setup
void handleSaveDMXSetup() {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }
  
  String jsonStr = webServer.arg("plain");
  
  // Parser le JSON pour extraire les locked channels
  DynamicJsonDocument doc(32768);
  DeserializationError error = deserializeJson(doc, jsonStr);
  
  if (!error) {
    // Extraire et appliquer les locked channels
    if (doc.containsKey("lockedChannels")) {
      JsonObject lockedChannels = doc["lockedChannels"];
      
      // Réinitialiser tous les canaux à -1
      for (int i = 0; i < 512; i++) {
        g_lockedChannels[i] = -1;
      }
      
      // Appliquer les valeurs locked
      for (JsonPair kv : lockedChannels) {
        int channel = atoi(kv.key().c_str());
        if (channel >= 0 && channel < 512) {
          g_lockedChannels[channel] = kv.value().as<int>();
        }
      }
      
      // Supprimer lockedChannels du JSON avant sauvegarde
      // (on ne les sauvegarde pas dans le fichier, ils sont gérés par l'ESP32)
      doc.remove("lockedChannels");
    }
    
    // Extraire et appliquer les channel locks (nouveau système)
    extern int16_t channelLocks[512];
    if (doc.containsKey("channelLocks") && doc.containsKey("channelLockedValues")) {
      JsonObject channelLocksObj = doc["channelLocks"];
      JsonObject channelLockedValuesObj = doc["channelLockedValues"];
      
      // Réinitialiser tous les locks à -1
      for (int i = 0; i < 512; i++) {
        channelLocks[i] = -1;
      }
      
      // Appliquer les locks
      for (JsonPair kv : channelLocksObj) {
        int channel = atoi(kv.key().c_str());
        if (channel >= 0 && channel < 512 && kv.value().as<bool>()) {
          // Canal verrouillé : récupérer la valeur depuis channelLockedValues
          if (channelLockedValuesObj.containsKey(kv.key().c_str())) {
            int value = channelLockedValuesObj[kv.key().c_str()].as<int>();
            if (value >= 0 && value <= 255) {
              channelLocks[channel] = (int8_t)value;
            }
          }
        }
      }
      
      // Supprimer channelLocks et channelLockedValues du JSON avant sauvegarde
      doc.remove("channelLocks");
      doc.remove("channelLockedValues");
    }
  }
  
  // Sauvegarder le JSON (sans lockedChannels, channelLocks, channelLockedValues)
  File file = LittleFS.open("/dmx/setup.json", "w");
  if (!file) {
    webServer.send(500, "application/json", "{\"error\":\"Write failed\"}");
    return;
  }
  
  serializeJson(doc, file);
  file.close();
  
  // Reconstruire la table channelVD après modification du setup
  buildChannelVDTable();
  
  webServer.send(200, "application/json", "{\"status\":\"success\"}");
}

// API DMX Console - Get Scenes
void handleGetDMXScenes() {
  File file = LittleFS.open("/dmx/scenes.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    webServer.send(404, "application/json", "{\"version\":\"1.0\",\"scenes\":[]}");
  }
}

// API DMX Console - Save Scenes (méthode stateless comme version 60)
void handleSaveDMXScenes() {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }
  
  File file = LittleFS.open("/dmx/scenes.json", "w");
  if (!file) {
    webServer.send(500, "application/json", "{\"error\":\"Write failed\"}");
    return;
  }
  
  // IMPORTANT: Écriture directe SANS copie dans une variable String
  file.print(webServer.arg("plain"));
  file.close();
  
  webServer.send(200, "application/json", "{\"status\":\"success\"}");
}

// API DMX Console - Get Custom Desks
void handleGetDMXCustomDesks() {
  File file = LittleFS.open("/dmx/custom-desks.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    webServer.send(404, "application/json", "{\"customDesks\":[]}");
  }
}

// API DMX Console - Save Custom Desks
void handleSaveDMXCustomDesks() {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }
  
  String jsonData = webServer.arg("plain");
  Serial.printf("💾 Sauvegarde custom desks: %d bytes\n", jsonData.length());
  
  File file = LittleFS.open("/dmx/custom-desks.json", "w");
  if (!file) {
    Serial.println("❌ Impossible d'ouvrir custom-desks.json en écriture");
    webServer.send(500, "application/json", "{\"error\":\"Write failed\"}");
    return;
  }
  
  file.print(jsonData);
  file.close();
  Serial.println("✅ Custom desks sauvegardés");
  
  webServer.send(200, "application/json", "{\"status\":\"ok\"}");
}

// API DMX Console - Get Sequences
void handleGetDMXSequences() {
  File file = LittleFS.open("/dmx/sequences.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    webServer.send(404, "application/json", "{\"version\":\"1.0\",\"sequences\":[]}");
  }
}

// API DMX Console - Save Sequences (méthode stateless comme version 60)
void handleSaveDMXSequences() {
  Serial.println("═══════════════════════════════════════════════════");
  Serial.println("📦 handleSaveDMXSequences() - DÉBUT");
  Serial.printf("   HEAP avant: %d bytes\n", ESP.getFreeHeap());
  
  if (!webServer.hasArg("plain")) {
    Serial.println("❌ Pas de données");
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }
  
  Serial.println("   → webServer.arg(\"plain\") appelé...");
  size_t dataSize = webServer.arg("plain").length();
  Serial.printf("   Taille données: %d bytes\n", dataSize);
  Serial.printf("   HEAP après arg(): %d bytes\n", ESP.getFreeHeap());
  
  Serial.println("   → LittleFS.open()...");
  File file = LittleFS.open("/dmx/sequences.json", "w");
  if (!file) {
    Serial.println("❌ Impossible d'ouvrir le fichier");
    webServer.send(500, "application/json", "{\"error\":\"Write failed\"}");
    return;
  }
  Serial.println("   ✓ Fichier ouvert");
  Serial.printf("   HEAP après open(): %d bytes\n", ESP.getFreeHeap());
  
  Serial.println("   → file.print(webServer.arg(\"plain\"))...");
  file.print(webServer.arg("plain"));
  Serial.println("   ✓ file.print() terminé");
  Serial.printf("   HEAP après print(): %d bytes\n", ESP.getFreeHeap());
  
  Serial.println("   → file.close()...");
  file.close();
  Serial.println("   ✓ Fichier fermé");
  Serial.printf("   HEAP après close(): %d bytes\n", ESP.getFreeHeap());
  
  Serial.println("   → webServer.send()...");
  webServer.send(200, "application/json", "{\"status\":\"success\"}");
  Serial.println("   ✓ Réponse envoyée");
  Serial.printf("   HEAP final: %d bytes\n", ESP.getFreeHeap());
  Serial.println("📦 handleSaveDMXSequences() - FIN OK");
  Serial.println("═══════════════════════════════════════════════════");
}

// API DMX Console - Get Sets
void handleGetDMXSets() {
  const char* defaultJson = "{\"version\":\"1.0\",\"sets\":[]}";
  File file = LittleFS.open("/dmx/sets.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
    return;
  }

  // Créer un fichier vide avec la structure par défaut pour éviter le 404 récurrent
  File createFile = LittleFS.open("/dmx/sets.json", "w");
  if (createFile) {
    createFile.print(defaultJson);
    createFile.close();
  }

  webServer.send(200, "application/json", defaultJson);
}

// API DMX Console - Save Sets
void handleSaveDMXSets() {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }

  File file = LittleFS.open("/dmx/sets.json", "w");
  if (!file) {
    webServer.send(500, "application/json", "{\"error\":\"Write failed\"}");
    return;
  }

  file.print(webServer.arg("plain"));
  file.close();

  webServer.send(200, "application/json", "{\"status\":\"success\"}");
}

// API DMX Console - Save Sequences by chunk (pour éviter crash avec gros fichiers)
void handleSaveDMXSequencesChunk() {
  const String mode = webServer.arg("mode");
  if (mode.length() == 0) {
    webServer.send(400, "application/json", "{\"error\":\"Missing mode\"}");
    return;
  }

  const char* path = "/dmx/sequences.json";
  const char* openMode = nullptr;
  
  if (mode == "start") {
    openMode = "w";
  } else if (mode == "append") {
    openMode = "a";
  } else if (mode == "finish") {
    webServer.send(200, "application/json", "{\"status\":\"success\"}");
    return;
  } else {
    webServer.send(400, "application/json", "{\"error\":\"Invalid mode\"}");
    return;
  }

  File file = LittleFS.open(path, openMode);
  if (!file) {
    webServer.send(500, "application/json", "{\"error\":\"Write failed\"}");
    return;
  }

  // IMPORTANT: Écriture directe SANS copie dans une variable String
  if (webServer.hasArg("plain")) {
    file.print(webServer.arg("plain"));
  }
  file.close();

  webServer.send(200, "application/json", "{\"status\":\"success\"}");
}

// API DMX Console - Save Scenes by chunk (for large payloads)
// Chunked save - méthode stateless comme version 60
void handleSaveDMXScenesChunk() {
  const String mode = webServer.arg("mode");
  if (mode.length() == 0) {
    webServer.send(400, "application/json", "{\"error\":\"Missing mode\"}");
    return;
  }

  const char* path = "/dmx/scenes.json";
  const char* openMode = nullptr;
  
  if (mode == "start") {
    openMode = "w";
  } else if (mode == "append") {
    openMode = "a";
  } else if (mode == "finish") {
    webServer.send(200, "application/json", "{\"status\":\"success\"}");
    return;
  } else {
    webServer.send(400, "application/json", "{\"error\":\"Invalid mode\"}");
    return;
  }

  File file = LittleFS.open(path, openMode);
  if (!file) {
    webServer.send(500, "application/json", "{\"error\":\"Write failed\"}");
    return;
  }

  // IMPORTANT: Écriture directe SANS copie dans une variable String
  if (webServer.hasArg("plain")) {
    file.print(webServer.arg("plain"));
  }
  file.close();

  webServer.send(200, "application/json", "{\"status\":\"success\"}");
}

// API DMX Console - Get Fixture Types
void handleGetDMXFixtures() {
  // Lister les fichiers dans /dmx/fixtures/
  File root = LittleFS.open("/dmx/fixtures");
  if (!root || !root.isDirectory()) {
    webServer.send(500, "application/json", "{\"error\":\"Cannot open fixtures directory\"}");
    return;
  }
  
  DynamicJsonDocument doc(2048);
  JsonArray arr = doc.createNestedArray("fixtures");
  
  File file = root.openNextFile();
  while (file) {
    if (!file.isDirectory()) {
      String name = String(file.name());
      // Extraire nom du fichier (sans .json)
      int lastSlash = name.lastIndexOf('/');
      if (lastSlash >= 0) {
        name = name.substring(lastSlash + 1);
      }
      int dotPos = name.lastIndexOf('.');
      if (dotPos > 0) {
        name = name.substring(0, dotPos);
      }
      arr.add(name);
    }
    file = root.openNextFile();
  }
  root.close();
  
  String json;
  serializeJson(doc, json);
  webServer.send(200, "application/json", json);
}

// API DMX Console - Save Fixture Type Definition
void handleSaveFixtureType() {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }
  
  // Extraire le nom du type depuis l'URL
  String uri = webServer.uri();
  int lastSlash = uri.lastIndexOf('/');
  if (lastSlash < 0) {
    webServer.send(400, "application/json", "{\"error\":\"Invalid URL\"}");
    return;
  }
  
  String typeName = uri.substring(lastSlash + 1);
  typeName.toLowerCase(); // Standardiser sur minuscules
  String filename = "/dmx/fixtures/" + typeName + ".json";
  
  // Sauvegarder le fichier
  File file = LittleFS.open(filename, "w");
  if (!file) {
    webServer.send(500, "application/json", "{\"error\":\"Write failed\"}");
    return;
  }
  
  file.print(webServer.arg("plain"));
  file.close();
  
  Serial.printf("Nouveau type de fixture sauvegardé: %s\n", filename.c_str());
  webServer.send(200, "application/json", "{\"status\":\"success\"}");
}

// API DMX Console - Get DMX State
void handleGetDMXState() {
  // Retourner l'état actuel du DMX Universe
  // Note: dmxUniverse est défini dans dmx_console.cpp (via dmx_console.h)
  
  DynamicJsonDocument doc(4096);
  doc["type"] = "state";
  JsonArray dmx = doc.createNestedArray("dmx");
  for (int i = 0; i < 512; i++) {
    dmx.add(dmxUniverse[i]);
  }
  
  String json;
  serializeJson(doc, json);
  webServer.send(200, "application/json", json);
}

// Handlers pour Snapshots embarqués
void handleGetSnapshot1() {
  File file = LittleFS.open("/dmx/snapshot1.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    webServer.send(404, "application/json", "{\"error\":\"Snapshot 1 not found\"}");
  }
}

void handleSaveSnapshot1() {
  if (webServer.hasArg("plain")) {
    File file = LittleFS.open("/dmx/snapshot1.json", "w");
    if (file) {
      file.print(webServer.arg("plain"));
      file.close();
      webServer.send(200, "application/json", "{\"ok\":true}");
      Serial.println("Snapshot 1 saved");
    } else {
      webServer.send(500, "application/json", "{\"error\":\"Cannot write file\"}");
    }
  } else {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
  }
}

void handleGetSnapshot2() {
  File file = LittleFS.open("/dmx/snapshot2.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    webServer.send(404, "application/json", "{\"error\":\"Snapshot 2 not found\"}");
  }
}

void handleSaveSnapshot2() {
  if (webServer.hasArg("plain")) {
    File file = LittleFS.open("/dmx/snapshot2.json", "w");
    if (file) {
      file.print(webServer.arg("plain"));
      file.close();
      webServer.send(200, "application/json", "{\"ok\":true}");
      Serial.println("Snapshot 2 saved");
    } else {
      webServer.send(500, "application/json", "{\"error\":\"Cannot write file\"}");
    }
  } else {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
  }
}

void handleGetSnapshot3() {
  File file = LittleFS.open("/dmx/snapshot3.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    webServer.send(404, "application/json", "{\"error\":\"Snapshot 3 not found\"}");
  }
}

void handleSaveSnapshot3() {
  if (webServer.hasArg("plain")) {
    File file = LittleFS.open("/dmx/snapshot3.json", "w");
    if (file) {
      file.print(webServer.arg("plain"));
      file.close();
      webServer.send(200, "application/json", "{\"ok\":true}");
      Serial.println("Snapshot 3 saved");
    } else {
      webServer.send(500, "application/json", "{\"error\":\"Cannot write file\"}");
    }
  } else {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
  }
}

// Handlers pour sauvegarde chunked des snapshots
void handleSaveSnapshot1Chunk() {
  handleSaveSnapshotChunk("/dmx/snapshot1.json");
}

void handleSaveSnapshot2Chunk() {
  handleSaveSnapshotChunk("/dmx/snapshot2.json");
}

void handleSaveSnapshot3Chunk() {
  handleSaveSnapshotChunk("/dmx/snapshot3.json");
}

void handleSaveSnapshotChunk(const char* filepath) {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
    return;
  }

  String mode = webServer.arg("mode");
  String chunk = webServer.arg("plain");

  if (mode == "start") {
    File file = LittleFS.open(filepath, "w");
    if (file) {
      file.print(chunk);
      file.close();
      webServer.send(200, "application/json", "{\"ok\":true}");
    } else {
      webServer.send(500, "application/json", "{\"error\":\"Cannot write file\"}");
    }
  } else if (mode == "append") {
    File file = LittleFS.open(filepath, "a");
    if (file) {
      file.print(chunk);
      file.close();
      webServer.send(200, "application/json", "{\"ok\":true}");
    } else {
      webServer.send(500, "application/json", "{\"error\":\"Cannot append file\"}");
    }
  } else {
    webServer.send(400, "application/json", "{\"error\":\"Invalid mode\"}");
  }
}

// Handlers pour Links
void handleGetDMXLinks() {
  File file = LittleFS.open("/dmx/links.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    webServer.send(404, "application/json", "[]");
  }
}

void handleSaveDMXLinks() {
  if (webServer.hasArg("plain")) {
    File file = LittleFS.open("/dmx/links.json", "w");
    if (file) {
      file.print(webServer.arg("plain"));
      file.close();
      webServer.send(200, "application/json", "{\"ok\":true}");
      Serial.println("Links saved");
    } else {
      webServer.send(500, "application/json", "{\"error\":\"Cannot write file\"}");
    }
  } else {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
  }
}

// Handlers pour Virtual Dimmers
void handleGetVirtualDimmers() {
  File file = LittleFS.open("/dmx/virtualdimmers.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    webServer.send(404, "application/json", "[]");
  }
}

void handleSaveVirtualDimmers() {
  if (webServer.hasArg("plain")) {
    File file = LittleFS.open("/dmx/virtualdimmers.json", "w");
    if (file) {
      file.print(webServer.arg("plain"));
      file.close();
      webServer.send(200, "application/json", "{\"ok\":true}");
      Serial.println("Virtual Dimmers saved");
    } else {
      webServer.send(500, "application/json", "{\"error\":\"Cannot write file\"}");
    }
  } else {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
  }
}

// Handlers pour Monitor 2D
void handleGetDMXMonitor2D() {
  File file = LittleFS.open("/dmx/monitor2d.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    // Retourner une configuration par défaut si le fichier n'existe pas
    webServer.send(200, "application/json", "{\"version\":\"1.0\",\"gridWidth\":12,\"gridHeight\":8,\"fixturePositions\":{},\"dimmerColors\":{}}");
  }
}

void handleSaveDMXMonitor2D() {
  if (webServer.hasArg("plain")) {
    File file = LittleFS.open("/dmx/monitor2d.json", "w");
    if (file) {
      file.print(webServer.arg("plain"));
      file.close();
      webServer.send(200, "application/json", "{\"ok\":true}");
      Serial.println("Monitor 2D config saved");
    } else {
      webServer.send(500, "application/json", "{\"error\":\"Cannot write file\"}");
    }
  } else {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
  }
}

// Handlers pour MIDI Mappings
void handleGetMIDIMappings() {
  File file = LittleFS.open("/dmx/midi.json", "r");
  if (file) {
    webServer.streamFile(file, "application/json");
    file.close();
  } else {
    // Retourner une configuration par défaut si le fichier n'existe pas
    webServer.send(200, "application/json", "{\"version\":\"1.0\",\"midiMappings\":{\"faders\":{},\"scenes\":{}}}");
  }
}

void handleSaveMIDIMappings() {
  if (webServer.hasArg("plain")) {
    File file = LittleFS.open("/dmx/midi.json", "w");
    if (file) {
      file.print(webServer.arg("plain"));
      file.close();
      webServer.send(200, "application/json", "{\"ok\":true}");
      Serial.println("MIDI mappings saved");
    } else {
      webServer.send(500, "application/json", "{\"error\":\"Cannot write file\"}");
    }
  } else {
    webServer.send(400, "application/json", "{\"error\":\"No data\"}");
  }
}

// Gestionnaire 404
// API Reboot
void handleRebootAPI() {
  webServer.send(200, "application/json", "{\"status\":\"rebooting\"}");
  DEBUG_SERIAL_LN("Reboot demandé via API");
  delay(100);
  ESP.restart();
}

void handleOTAUpdateLatestAPI() {
  DEBUG_SERIAL_LN("========== API OTA UPDATE LATEST ==========");
  
  // Vérifier WiFi connecté
  if (WiFi.status() != WL_CONNECTED) {
    webServer.send(503, "application/json", "{\"status\":\"error\",\"message\":\"WiFi non connecté\"}");
    Serial.println("ERREUR: WiFi non connecté"); // Erreur critique, toujours afficher
    return;
  }
  
  // Vérifier que la méthode est POST
  if (webServer.method() != HTTP_POST) {
    webServer.send(405, "application/json", "{\"status\":\"error\",\"message\":\"Méthode non autorisée\"}");
    Serial.println("ERREUR: Méthode non autorisée"); // Erreur critique, toujours afficher
    return;
  }
  
  // URLs statiques vers les derniers fichiers
  String firmwareUrl = "http://poulpylights.gaetanstreel.com/ota/last_firmware.bin";
  String littlefsUrl = "http://poulpylights.gaetanstreel.com/ota/last_littlefs.bin";
  
  DEBUG_SERIAL_LN("Démarrage OTA Update Latest (dernière version)");
  DEBUG_SERIAL("Firmware URL: %s\n", firmwareUrl.c_str());
  DEBUG_SERIAL("LittleFS URL: %s\n", littlefsUrl.c_str());
  
  // Répondre immédiatement car la mise à jour va redémarrer l'ESP
  webServer.send(200, "application/json", "{\"status\":\"ok\",\"message\":\"Mise à jour vers dernière version démarrée\"}");
  
  // Forcer la fermeture de la connexion HTTP client
  webServer.client().stop();
  
  // Petit délai pour permettre l'envoi de la réponse et la fermeture
  delay(500);
  
  // Lancer la mise à jour OTA
  performOTAUpdate(firmwareUrl.c_str(), littlefsUrl.c_str());
  
  // Cette ligne ne sera jamais atteinte si la mise à jour réussit (redémarrage)
  DEBUG_SERIAL_LN("========== FIN API OTA UPDATE LATEST ==========");
}

void handleOTAUpdateAPI() {
  DEBUG_SERIAL_LN("========== API OTA UPDATE ==========");
  
  // Vérifier WiFi connecté
  if (WiFi.status() != WL_CONNECTED) {
    webServer.send(503, "application/json", "{\"status\":\"error\",\"message\":\"WiFi non connecté\"}");
    Serial.println("ERREUR: WiFi non connecté"); // Erreur critique, toujours afficher
    return;
  }
  
  // Vérifier que la méthode est POST
  if (webServer.method() != HTTP_POST) {
    webServer.send(405, "application/json", "{\"status\":\"error\",\"message\":\"Méthode non autorisée\"}");
    Serial.println("ERREUR: Méthode non autorisée"); // Erreur critique, toujours afficher
    return;
  }
  
  // Parser le JSON de la requête
  String body = webServer.arg("plain");
  if (body.length() == 0) {
    body = "{}"; // Body vide, utiliser JSON vide
  }
  
  StaticJsonDocument<512> doc;
  DeserializationError error = deserializeJson(doc, body);
  
  if (error) {
    webServer.send(400, "application/json", "{\"status\":\"error\",\"message\":\"JSON invalide\"}");
    Serial.printf("ERREUR parsing JSON: %s\n", error.c_str()); // Erreur critique, toujours afficher
    return;
  }
  
  // Vérifier le token
  String token = doc.containsKey("token") ? doc["token"].as<String>() : "";
  if (token != String(OTA_TOKEN)) {
    webServer.send(401, "application/json", "{\"status\":\"error\",\"message\":\"Token invalide\"}");
    Serial.println("ERREUR: Token invalide"); // Erreur critique, toujours afficher
    return;
  }
  
  // Lire la version (optionnelle, si absente = latest)
  String version = doc.containsKey("version") ? doc["version"].as<String>() : "";
  
  // Si version absente, utiliser "latest" ou la première version disponible
  if (version.length() == 0) {
    DEBUG_SERIAL_LN("Version non spécifiée, utilisation de la dernière version disponible");
    // Pour l'instant, on retourne une erreur car on ne peut pas récupérer la liste ici
    // On pourrait améliorer en téléchargeant la liste, mais c'est plus complexe
    webServer.send(400, "application/json", "{\"status\":\"error\",\"message\":\"Version requise. Utilisez le format YYYY-MM-DD_HHMMSS\"}");
    return;
  }
  
  // Construire les URLs
  String firmwareUrl = String(OTA_BASE_URL) + "?action=download&type=firmware&version=" + version + "&token=" + String(OTA_TOKEN);
  String littlefsUrl = String(OTA_BASE_URL) + "?action=download&type=littlefs&version=" + version + "&token=" + String(OTA_TOKEN);
  
  DEBUG_SERIAL("Démarrage OTA via API - Version: %s\n", version.c_str());
  DEBUG_SERIAL("Firmware URL: %s\n", firmwareUrl.c_str());
  DEBUG_SERIAL("LittleFS URL: %s\n", littlefsUrl.c_str());
  
  // Répondre immédiatement car la mise à jour va redémarrer l'ESP
  webServer.send(200, "application/json", "{\"status\":\"ok\",\"message\":\"Mise à jour OTA démarrée\",\"version\":\"" + version + "\"}");
  
  // Forcer la fermeture de la connexion HTTP client
  webServer.client().stop();
  
  // Petit délai pour permettre l'envoi de la réponse et la fermeture
  delay(500);
  
  // Lancer la mise à jour OTA
  performOTAUpdate(firmwareUrl.c_str(), littlefsUrl.c_str());
  
  // Cette ligne ne sera jamais atteinte si la mise à jour réussit (redémarrage)
  DEBUG_SERIAL_LN("========== FIN API OTA UPDATE ==========");
}

void handleOTADeleteAPI() {
  DEBUG_SERIAL_LN("========== API OTA DELETE ==========");
  
  // Vérifier WiFi connecté
  if (WiFi.status() != WL_CONNECTED) {
    webServer.send(503, "application/json", "{\"status\":\"error\",\"message\":\"WiFi non connecté\"}");
    Serial.println("ERREUR: WiFi non connecté"); // Erreur critique, toujours afficher
    return;
  }
  
  // Vérifier que la méthode est POST
  if (webServer.method() != HTTP_POST) {
    webServer.send(405, "application/json", "{\"status\":\"error\",\"message\":\"Méthode non autorisée\"}");
    Serial.println("ERREUR: Méthode non autorisée"); // Erreur critique, toujours afficher
    return;
  }
  
  // Parser le JSON de la requête
  String body = webServer.arg("plain");
  if (body.length() == 0) {
    body = "{}"; // Body vide, utiliser JSON vide
  }
  
  StaticJsonDocument<512> doc;
  DeserializationError error = deserializeJson(doc, body);
  
  if (error) {
    webServer.send(400, "application/json", "{\"status\":\"error\",\"message\":\"JSON invalide\"}");
    Serial.printf("ERREUR parsing JSON: %s\n", error.c_str()); // Erreur critique, toujours afficher
    return;
  }
  
  // Vérifier le token
  String token = doc.containsKey("token") ? doc["token"].as<String>() : "";
  if (token != String(OTA_TOKEN)) {
    webServer.send(401, "application/json", "{\"status\":\"error\",\"message\":\"Token invalide\"}");
    Serial.println("ERREUR: Token invalide"); // Erreur critique, toujours afficher
    return;
  }
  
  // Lire la version (requise)
  String version = doc.containsKey("version") ? doc["version"].as<String>() : "";
  
  if (version.length() == 0) {
    webServer.send(400, "application/json", "{\"status\":\"error\",\"message\":\"Version requise\"}");
    Serial.println("ERREUR: Version non spécifiée"); // Erreur critique, toujours afficher
    return;
  }
  
  // Obtenir la version actuelle du firmware pour éviter de supprimer la version en cours
  String currentVersion = formatVersionForDisplay(getFirmwareVersion());
  if (currentVersion != "N/A") {
    // Convertir la version en format comparable
    String versionDisplay = formatVersionForDisplay(version);
    if (versionDisplay == currentVersion) {
      webServer.send(400, "application/json", "{\"status\":\"error\",\"message\":\"Impossible de supprimer la version actuellement installée\"}");
      Serial.printf("ERREUR: Tentative de suppression de la version actuelle: %s\n", version.c_str()); // Erreur critique, toujours afficher
      return;
    }
  }
  
  // Construire l'URL pour appeler le serveur PHP
  String deleteUrl = String(OTA_BASE_URL) + "?action=delete&version=" + version + "&token=" + String(OTA_TOKEN);
  
  DEBUG_SERIAL("Suppression version OTA via API - Version: %s\n", version.c_str());
  DEBUG_SERIAL("URL: %s\n", deleteUrl.c_str());
  
  // Faire la requête HTTP au serveur
  HTTPClient http;
  http.begin(deleteUrl);
  http.setTimeout(10000); // 10 secondes timeout
  
  int httpCode = http.GET();
  String response = http.getString();
  http.end();
  
  if (httpCode == 200) {
    // Parser la réponse JSON
    StaticJsonDocument<512> responseDoc;
    DeserializationError responseError = deserializeJson(responseDoc, response);
    
    if (!responseError && responseDoc.containsKey("status")) {
      String status = responseDoc["status"].as<String>();
      String message = responseDoc.containsKey("message") ? responseDoc["message"].as<String>() : "";
      
      if (status == "ok") {
        DEBUG_SERIAL("Version supprimée avec succès: %s\n", version.c_str());
        webServer.send(200, "application/json", "{\"status\":\"ok\",\"message\":\"Version supprimée avec succès\",\"version\":\"" + version + "\"}");
        return;
      } else {
        Serial.printf("Erreur serveur: %s\n", message.c_str()); // Erreur critique, toujours afficher
        webServer.send(500, "application/json", "{\"status\":\"error\",\"message\":\"" + message + "\"}");
        return;
      }
    } else {
      Serial.printf("Erreur parsing réponse serveur: %s\n", responseError.c_str()); // Erreur critique, toujours afficher
      webServer.send(500, "application/json", "{\"status\":\"error\",\"message\":\"Erreur parsing réponse serveur\"}");
      return;
    }
  } else {
    Serial.printf("Erreur HTTP serveur: %d\n", httpCode); // Erreur critique, toujours afficher
    webServer.send(500, "application/json", "{\"status\":\"error\",\"message\":\"Erreur communication avec le serveur (HTTP " + String(httpCode) + ")\"}");
    return;
  }
  
  DEBUG_SERIAL_LN("========== FIN API OTA DELETE ==========");
}

void handleNotFound() {
  String uri = webServer.uri();
  
  // Gérer les routes dynamiques pour fixtures
  if (uri.startsWith("/api/dmx/fixtures/") && webServer.method() == HTTP_POST) {
    handleSaveFixtureType();
    return;
  }
  
  // Gérer GET pour définitions de fixtures
  if (uri.startsWith("/api/dmx/fixtures/") && webServer.method() == HTTP_GET) {
    String typeName = uri.substring(18); // Après "/api/dmx/fixtures/"
    typeName.toLowerCase(); // Standardiser sur minuscules
    String filename = "/dmx/fixtures/" + typeName + ".json";
    
    File file = LittleFS.open(filename, "r");
    if (file) {
      // Pour les petits fichiers JSON, utiliser send() au lieu de streamFile()
      // pour éviter les problèmes de connexion avec requêtes simultanées
      size_t fileSize = file.size();
      if (fileSize > 0 && fileSize < 4096) { // Fichiers < 4KB
        String content = file.readString();
        file.close();
        webServer.send(200, "application/json", content);
      } else {
        // Pour les gros fichiers, utiliser streamFile
        webServer.streamFile(file, "application/json");
        file.close();
      }
      return;
    } else {
      // Fichier non trouvé - renvoyer 404 explicite
      webServer.send(404, "application/json", "{\"error\":\"Fixture type not found\"}");
      return;
    }
  }
  
  // Gérer DELETE pour suppression de fixture types
  if (uri.startsWith("/api/dmx/fixtures/") && webServer.method() == HTTP_DELETE) {
    String typeName = uri.substring(18); // Après "/api/dmx/fixtures/"
    typeName.toLowerCase(); // Standardiser sur minuscules
    String filename = "/dmx/fixtures/" + typeName + ".json";
    
    // Vérifier que le fichier existe
    if (!LittleFS.exists(filename)) {
      webServer.send(404, "application/json", "{\"error\":\"Fixture type not found\"}");
      return;
    }
    
    // Supprimer le fichier
    if (LittleFS.remove(filename)) {
      Serial.printf("Fixture type deleted: %s\n", filename.c_str());
      webServer.send(200, "application/json", "{\"status\":\"success\"}");
    } else {
      Serial.printf("Failed to delete fixture type: %s\n", filename.c_str());
      webServer.send(500, "application/json", "{\"error\":\"Delete failed\"}");
    }
    return;
  }
  
  // Ignorer silencieusement les requêtes courantes du navigateur
  if (uri == "/favicon.ico" || uri == "/robots.txt" || uri == "/apple-touch-icon.png" || 
      uri.startsWith("/apple-touch-icon") || uri.startsWith("/favicon")) {
    webServer.send(204, "text/plain", ""); // 204 No Content
    return;
  }
  
  String message = "File Not Found\n\n";
  message += "URI: ";
  message += uri;
  message += "\nMethod: ";
  message += (webServer.method() == HTTP_GET) ? "GET" : "POST";
  message += "\nArguments: ";
  message += webServer.args();
  message += "\n";
  
  webServer.send(404, "text/plain", message);
}

// ===========================================
// FONCTIONS OTA
// ===========================================

// Fonction helper pour extraire le chemin (et query string) d'une URL complète
// Exemple: "http://poulpylights.gaetanstreel.com/ota/file.bin?version=123" -> "/ota/file.bin?version=123"
String extractPathFromURL(const String& url) {
  int protocolEnd = url.indexOf("://");
  if (protocolEnd < 0) return url; // Pas de protocole, retourner tel quel
  
  int pathStart = url.indexOf('/', protocolEnd + 3);
  if (pathStart < 0) return "/"; // Pas de chemin, retourner "/"
  
  return url.substring(pathStart);
}

void performOTAUpdate(const char* firmwareURL, const char* littlefsURL) {
  DEBUG_SERIAL_LN("========== DÉBUT MISE À JOUR OTA ==========");
  
  // ============================================
  // NETTOYAGE DES SERVEURS (GARDER LE WIFI)
  // ============================================
  Serial.println("🔧 Fermeture des serveurs...");
  
  // 1. Arrêter le WebSocket et AsyncServer (port 81)
  extern AsyncWebSocket* dmxWebSocket;
  extern AsyncWebServer* asyncServer;
  if (dmxWebSocket) {
    dmxWebSocket->closeAll();
    dmxWebSocket->enable(false);
    Serial.println("   ✓ WebSocket fermé");
  }
  if (asyncServer) {
    asyncServer->end();
    Serial.println("   ✓ AsyncServer arrêté");
  }
  
  // 2. Arrêter le serveur web (port 80) EN DERNIER
  //    (car on vient juste d'envoyer la réponse HTTP)
  webServer.close();
  Serial.println("   ✓ Serveur web arrêté");
  
  // 3. Attendre que toutes les connexions se ferment complètement
  Serial.println("⏳ Attente fermeture connexions...");
  delay(2000);
  
  // 4. Vérifier que le WiFi est toujours connecté (SANS déconnecter/reconnecter)
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("❌ ERREUR: WiFi perdu!");
    extern Adafruit_SSD1306 display;
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA FAILED!"));
    display.println();
    display.println(F("WiFi lost"));
    display.display();
    delay(5000);
    ESP.restart();
    return;
  }
  
  Serial.printf("✅ WiFi stable: %s (RSSI: %d dBm)\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
  
  // ============================================
  // SUITE DU PROCESSUS OTA
  // ============================================
  
  // Vérifier WiFi connecté (redondant mais sûr)
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("ERREUR: WiFi non connecté");
    return;
  }
  
  Serial.printf("Firmware URL: %s\n", firmwareURL);
  Serial.printf("LittleFS URL: %s\n", littlefsURL);
  
  // Vérifier les versions actuelles AVANT toute mise à jour
  String currentFwVersion = getFirmwareVersion();
  String currentFsVersion = readLittleFSVersion();
  Serial.printf("Version firmware actuelle: %s\n", currentFwVersion.c_str());
  Serial.printf("Version LittleFS actuelle: %s\n", currentFsVersion.c_str());
  
  // ============================================
  // ÉTAPE 1: Mise à jour LittleFS EN PREMIER
  // ============================================
  // Avantage : WiFi déjà bien établi, pas besoin de flag EEPROM
  bool littlefsUpdated = false;
  if (littlefsURL && strlen(littlefsURL) > 0) {
    Serial.println("\n📦 ÉTAPE 1/2: Mise à jour LittleFS...");
    littlefsUpdated = performLittleFSUpdate(littlefsURL, true); // true = skipRestart (on va faire firmware ensuite)
    
    if (littlefsUpdated) {
      Serial.println("✅ LittleFS mis à jour avec succès");
    } else {
      Serial.println("⚠️ LittleFS non mis à jour (erreur ou déjà à jour)");
      // On continue quand même avec le firmware même si LittleFS échoue
    }
  } else {
    Serial.println("⚠️ Pas d'URL LittleFS fournie - on passe directement au firmware");
  }
  
  // ============================================
  // ÉTAPE 2: Mise à jour Firmware
  // ============================================
  Serial.println("\n📦 ÉTAPE 2/2: Mise à jour Firmware...");
  
  // Vérifier que WiFi est toujours connecté après la mise à jour LittleFS
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("❌ ERREUR: WiFi déconnecté après mise à jour LittleFS!");
    Serial.println("   Tentative de reconnexion...");
    
    // Attendre reconnexion WiFi
    unsigned long wifiTimeout = millis() + 10000; // 10 secondes
    while (WiFi.status() != WL_CONNECTED && millis() < wifiTimeout) {
      delay(500);
      Serial.print(".");
      WiFi.reconnect();
    }
    
    if (WiFi.status() != WL_CONNECTED) {
      Serial.println("\n❌ ERREUR: Impossible de reconnecter WiFi après mise à jour LittleFS!");
      display.clearDisplay();
      display.setCursor(0, 0);
      display.setTextSize(1);
      display.println(F("OTA FAILED!"));
      display.println();
      display.println(F("WiFi lost"));
      display.display();
      delay(5000);
      return;
    }
    
    Serial.printf("\n✅ WiFi reconnecté: %s\n", WiFi.localIP().toString().c_str());
  }
  
  Serial.printf("WiFi status: %d\n", WiFi.status());
  Serial.printf("IP locale: %s\n", WiFi.localIP().toString().c_str());
  Serial.printf("RSSI: %d dBm\n", WiFi.RSSI());
  
  // Afficher message sur OLED pour firmware
  extern Adafruit_SSD1306 display;
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  display.println(F("OTA UPDATE"));
  display.println();
  display.println(F("FW Downloading..."));
  display.display();
  
  Serial.println("Téléchargement firmware...");
  Serial.printf("URL firmware: %s\n", firmwareURL);
  
  // Extraire le chemin de l'URL pour utiliser IP + Host header
  String path = extractPathFromURL(String(firmwareURL));
  Serial.printf("Chemin extrait: %s\n", path.c_str());
  Serial.printf("Utilisation IP: %s:%d%s\n", OTA_SERVER_IP, OTA_SERVER_PORT, path.c_str());
  
  // Test de connexion HTTP avant de lancer la mise à jour (même méthode que LittleFS)
  DEBUG_SERIAL_LN("🔍 Test de connexion HTTP...");
  WiFiClient testClient;
  testClient.setTimeout(10000);
  
  DEBUG_SERIAL("🔍 DEBUG: Test connexion à %s:%d\n", OTA_SERVER_IP, OTA_SERVER_PORT);
  DEBUG_SERIAL("🔍 DEBUG: Header Host: %s\n", OTA_HOST_HEADER);
  
  if (!testClient.connect(OTA_SERVER_IP, OTA_SERVER_PORT)) {
    Serial.println("❌ ERREUR: Impossible de se connecter au serveur de test");
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA FAILED!"));
    display.println(F("Connection error"));
    display.display();
    delay(5000);
    return;
  }
  
  DEBUG_SERIAL_LN("🔍 DEBUG: Connexion test établie, envoi requête HTTP...");
  // Construire la requête HTTP manuellement (HEAD pour tester)
  testClient.print(String("HEAD ") + path + " HTTP/1.1\r\n");
  testClient.print(String("Host: ") + OTA_HOST_HEADER + "\r\n");
  testClient.print("Connection: close\r\n");
  testClient.print("\r\n");
  
  // Attendre la réponse
  unsigned long timeout = millis();
  while (testClient.available() == 0) {
    if (millis() - timeout > 10000) {
      Serial.println("❌ ERREUR: Timeout en attendant la réponse de test");
      testClient.stop();
      return;
    }
  }
  
  // Lire la ligne de statut HTTP
  String statusLine = testClient.readStringUntil('\n');
  DEBUG_SERIAL("🔍 DEBUG: Réponse serveur test: %s", statusLine.c_str());
  
  // Extraire le code HTTP
  int testCode = 0;
  int statusStart = statusLine.indexOf(' ');
  if (statusStart >= 0) {
    int statusEnd = statusLine.indexOf(' ', statusStart + 1);
    if (statusEnd < 0) statusEnd = statusLine.length();
    testCode = statusLine.substring(statusStart + 1, statusEnd).toInt();
  }
  
  DEBUG_SERIAL("Code HTTP test: %d\n", testCode);
  
  // Lire les headers pour trouver Content-Length
  int contentLength = 0;
  while (testClient.available()) {
    String line = testClient.readStringUntil('\n');
    line.trim();
    if (line.length() == 0 || line == "\r") {
      break; // Fin des headers
    }
    if (line.startsWith("Content-Length:")) {
      contentLength = line.substring(15).toInt();
      Serial.printf("🔍 DEBUG: Content-Length trouvé: %d\n", contentLength);
    }
  }
  
  testClient.stop();
  
  if (testCode != HTTP_CODE_OK) {
    Serial.printf("❌ ERREUR: Test de connexion échoué (code: %d)\n", testCode);
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA FAILED!"));
    display.printf("HTTP: %d", testCode);
    display.display();
    delay(5000);
    return;
  }
  
  Serial.printf("✅ Test de connexion HTTP réussi (taille: %d bytes)\n", contentLength);
  
  // Vérifier que contentLength est valide (protection contre division par zéro)
  if (contentLength == 0) {
    Serial.println("⚠️ ATTENTION: Content-Length non trouvé ou égal à 0");
    Serial.println("   Utilisation taille max: 4MB");
    contentLength = 4 * 1024 * 1024; // 4MB max pour firmware ESP32
    Serial.printf("   Taille utilisée: %d bytes\n", contentLength);
  }
  
  // Début de la mise à jour firmware
  Serial.println("🔄 Début mise à jour firmware...");
  
  // Démarrer Update pour le firmware (U_FLASH)
  if (!Update.begin(contentLength, U_FLASH)) {
    Serial.printf("❌ Erreur Update.begin: %s\n", Update.errorString());
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA FAILED!"));
    display.println(Update.errorString());
    display.display();
    delay(5000);
    return;
  }
  
  // Télécharger le firmware via IP avec Host header (même méthode que LittleFS)
  WiFiClient updateClient;
  updateClient.setTimeout(30000);
  
  DEBUG_SERIAL("🔍 DEBUG: Connexion firmware à %s:%d\n", OTA_SERVER_IP, OTA_SERVER_PORT);
  if (!updateClient.connect(OTA_SERVER_IP, OTA_SERVER_PORT)) {
    Serial.println("❌ ERREUR: Impossible de se connecter au serveur");
    Update.abort();
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA FAILED!"));
    display.println(F("Connection error"));
    display.display();
    delay(5000);
    return;
  }
  
  DEBUG_SERIAL_LN("🔍 DEBUG: Connexion firmware établie, envoi requête HTTP...");
  // Construire la requête HTTP manuellement
  updateClient.print(String("GET ") + path + " HTTP/1.1\r\n");
  updateClient.print(String("Host: ") + OTA_HOST_HEADER + "\r\n");
  updateClient.print("Connection: close\r\n");
  updateClient.print("\r\n");
  
  // Attendre la réponse
  unsigned long downloadTimeout = millis();
  while (updateClient.available() == 0) {
    if (millis() - downloadTimeout > 10000) {
      Serial.println("❌ ERREUR: Timeout en attendant la réponse");
      Update.abort();
      updateClient.stop();
      return;
    }
  }
  
  // Lire la ligne de statut HTTP
  String downloadStatusLine = updateClient.readStringUntil('\n');
  DEBUG_SERIAL("🔍 DEBUG: Réponse serveur firmware: %s", downloadStatusLine.c_str());
  
  // Extraire le code HTTP
  int httpCode = 0;
  int downloadStatusStart = downloadStatusLine.indexOf(' ');
  if (downloadStatusStart >= 0) {
    int downloadStatusEnd = downloadStatusLine.indexOf(' ', downloadStatusStart + 1);
    if (downloadStatusEnd < 0) downloadStatusEnd = downloadStatusLine.length();
    httpCode = downloadStatusLine.substring(downloadStatusStart + 1, downloadStatusEnd).toInt();
  }
  
  DEBUG_SERIAL("🔍 DEBUG: Code HTTP extrait: %d\n", httpCode);
  
  // Ignorer les headers de la réponse
  while (updateClient.available()) {
    String line = updateClient.readStringUntil('\n');
    line.trim();
    if (line.length() == 0 || line == "\r") {
      break; // Fin des headers
    }
  }
  
  if (httpCode != HTTP_CODE_OK) {
    Serial.printf("❌ Erreur HTTP: %d\n", httpCode);
    Update.abort();
    updateClient.stop();
    
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA FAILED!"));
    display.printf("HTTP: %d", httpCode);
    display.display();
    delay(5000);
    return;
  }
  
  // Télécharger et écrire par chunks avec affichage de progression
  uint8_t buffer[1024];
  int totalBytes = 0;
  int lastPercentage = -1;
  unsigned long lastDataTime = millis();
  const unsigned long DATA_TIMEOUT = 10000; // 10 secondes sans données = timeout
  
  Serial.println("📥 Téléchargement firmware en cours...");
  
  while (totalBytes < contentLength) {
    size_t available = updateClient.available();
    if (available) {
      int bytesRead = updateClient.readBytes(buffer, min(available, sizeof(buffer)));
      size_t written = Update.write(buffer, bytesRead);
      
      if (written != bytesRead) {
        Serial.printf("❌ ERREUR: Écriture incomplète (%d/%d bytes)\n", written, bytesRead);
        Update.abort();
        updateClient.stop();
        display.clearDisplay();
        display.setCursor(0, 0);
        display.setTextSize(1);
        display.println(F("OTA FAILED!"));
        display.println(F("Write error"));
        display.display();
        delay(5000);
        return;
      }
      
      totalBytes += written;
      lastDataTime = millis(); // Réinitialiser le timeout
      
      // Afficher progression toutes les 10%
      int percentage = (totalBytes * 100) / contentLength;
      if (percentage != lastPercentage && percentage % 10 == 0) {
        Serial.printf("📥 Progression firmware: %d%% (%d / %d bytes)\n", percentage, totalBytes, contentLength);
        lastPercentage = percentage;
      }
      
      // Affichage OLED avec barre de progression
      extern Adafruit_SSD1306 display;
      display.clearDisplay();
      display.setCursor(0, 0);
      display.setTextSize(1);
      display.println(F("OTA UPDATE"));
      display.println(F("FW Downloading..."));
      
      // Barre de progression
      int barWidth = 120;
      int xStart = 4;
      int yStart = 24;
      int filled = (barWidth * percentage) / 100;
      display.drawRect(xStart, yStart, barWidth, 8, WHITE);
      display.fillRect(xStart, yStart, filled, 8, WHITE);
      display.setCursor(50, 40);
      display.printf("%d%%", percentage);
      display.display();
    } else {
      // Pas de données disponibles
      if (!updateClient.connected()) {
        // Connexion fermée et pas de données disponibles
        // Si on n'a pas tout reçu, c'est une erreur
        Serial.printf("⚠️ Connexion fermée - reçu %d/%d bytes\n", totalBytes, contentLength);
        break; // Sortir de la boucle
      }
      
      // Vérifier timeout si connexion toujours active
      if (millis() - lastDataTime > DATA_TIMEOUT) {
        Serial.printf("❌ ERREUR: Timeout - pas de données depuis %d ms (%d/%d bytes)\n", DATA_TIMEOUT, totalBytes, contentLength);
        Update.abort();
        updateClient.stop();
        display.clearDisplay();
        display.setCursor(0, 0);
        display.setTextSize(1);
        display.println(F("OTA FAILED!"));
        display.println(F("Timeout"));
        display.display();
        delay(5000);
        return;
      }
      delay(10); // Attendre un peu avant de revérifier
    }
  }
  
  updateClient.stop();
  
  // Finaliser la mise à jour
  if (Update.end()) {
    Serial.println("✅ HTTPUpdate.onEnd() - Mise à jour firmware terminée, redémarrage imminent...");
    
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA SUCCESS!"));
    display.println();
    display.println(F("Restarting..."));
    display.display();
    
    delay(2000);
    ESP.restart(); // Redémarrage automatique après succès
  } else {
    Serial.printf("❌ Mise à jour firmware échouée: %s\n", Update.errorString());
    Serial.printf("   Code erreur: %d\n", Update.getError());
    
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA FAILED!"));
    display.println(Update.errorString());
    display.display();
    delay(5000);
    return;
  }
  
  DEBUG_SERIAL_LN("========== FIN MISE À JOUR OTA ==========");
}

void displayOTAProgress(int percentage, const char* message) {
  extern Adafruit_SSD1306 display;
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  display.println(F("OTA UPDATE"));
  display.println(message);
  
  // Barre de progression
  int barWidth = 120;
  int xStart = 4;
  int yStart = 24;
  int filled = (barWidth * percentage) / 100;
  
  display.drawRect(xStart, yStart, barWidth, 8, WHITE);
  display.fillRect(xStart, yStart, filled, 8, WHITE);
  
  display.setCursor(50, 40);
  display.printf("%d%%", percentage);
  display.display();
}

// Version modifiée : retourne true si succès, false si échec ou déjà à jour
// skipRestart = true : ne pas redémarrer automatiquement (pour OTA séquentiel)
bool performLittleFSUpdate(const char* littlefsURL, bool skipRestart) {
  DEBUG_SERIAL_LN("========== DÉBUT MISE À JOUR LITTLEFS ==========");
  
  // Initialiser LittleFS AVANT de lire la version (si pas déjà monté)
  bool littlefsWasMounted = true;
  if (!LittleFS.begin(false)) {
    Serial.println("⚠️ LittleFS non monté - tentative de montage...");
    littlefsWasMounted = false;
    if (!LittleFS.begin(true)) {
      Serial.println("❌ ERREUR: Impossible de monter LittleFS!");
      return false; // Retourner false en cas d'erreur
    }
    Serial.println("✅ LittleFS monté avec succès");
  }
  
  // Vérifier la version actuelle AVANT la mise à jour
  String currentFsVersion = readLittleFSVersion();
  Serial.printf("Version LittleFS actuelle: %s\n", currentFsVersion.c_str());
  
  // Extraire la version demandée de l'URL
  String requestedVersion = "";
  String urlStr = String(littlefsURL);
  int versionIndex = urlStr.indexOf("version=");
  if (versionIndex >= 0) {
    int versionStart = versionIndex + 8;
    int versionEnd = urlStr.indexOf("&", versionStart);
    if (versionEnd < 0) versionEnd = urlStr.length();
    requestedVersion = urlStr.substring(versionStart, versionEnd);
  }
  
  Serial.printf("LittleFS URL: %s\n", littlefsURL);
  Serial.printf("Version demandée: %s\n", requestedVersion.c_str());
  
  // Vérifier si la version est déjà installée
  if (currentFsVersion == requestedVersion && requestedVersion.length() > 0) {
    Serial.println("✅ LittleFS déjà à jour - Pas de mise à jour nécessaire");
    return true; // Considéré comme succès (déjà à jour)
  }
  
  // Afficher message sur OLED
  extern Adafruit_SSD1306 display;
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  display.println(F("LITTLEFS UPDATE"));
  display.println();
  display.println(F("Downloading..."));
  display.display();
  
  // Extraire le chemin de l'URL pour utiliser IP + Host header
  String path = extractPathFromURL(String(littlefsURL));
  Serial.printf("Chemin extrait: %s\n", path.c_str());
  Serial.printf("Utilisation IP: %s:%d%s\n", OTA_SERVER_IP, OTA_SERVER_PORT, path.c_str());
  
  // Télécharger le fichier LittleFS via IP avec Host header
  // Utiliser WiFiClient directement pour construire la requête manuellement
  WiFiClient client;
  client.setTimeout(30000);
  
  DEBUG_SERIAL("🔍 DEBUG: Connexion à %s:%d\n", OTA_SERVER_IP, OTA_SERVER_PORT);
  if (!client.connect(OTA_SERVER_IP, OTA_SERVER_PORT)) {
    Serial.println("❌ ERREUR: Impossible de se connecter au serveur");
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("LITTLEFS FAILED!"));
    display.println(F("Connection error"));
    display.display();
    delay(3000);
    return false;
  }
  
  DEBUG_SERIAL_LN("🔍 DEBUG: Connexion établie, envoi requête HTTP...");
  // Construire la requête HTTP manuellement
  client.print(String("GET ") + path + " HTTP/1.1\r\n");
  client.print(String("Host: ") + OTA_HOST_HEADER + "\r\n");
  client.print("Connection: close\r\n");
  client.print("\r\n");
  
  // Attendre la réponse
  unsigned long timeout = millis();
  while (client.available() == 0) {
    if (millis() - timeout > 10000) {
      Serial.println("❌ ERREUR: Timeout en attendant la réponse");
      client.stop();
      return false;
    }
  }
  
  // Lire la ligne de statut HTTP
  String statusLine = client.readStringUntil('\n');
  DEBUG_SERIAL("🔍 DEBUG: Réponse serveur: %s", statusLine.c_str());
  
  // Extraire le code HTTP
  int httpCode = 0;
  int statusStart = statusLine.indexOf(' ');
  if (statusStart >= 0) {
    int statusEnd = statusLine.indexOf(' ', statusStart + 1);
    if (statusEnd < 0) statusEnd = statusLine.length();
    httpCode = statusLine.substring(statusStart + 1, statusEnd).toInt();
  }
  
  DEBUG_SERIAL("🔍 DEBUG: Code HTTP extrait: %d\n", httpCode);
  
  // Lire les headers pour trouver Content-Length
  int contentLength = 0;
  while (client.available()) {
    String line = client.readStringUntil('\n');
    line.trim();
    if (line.length() == 0 || line == "\r") {
      break; // Fin des headers
    }
    // Chercher Content-Length
    if (line.startsWith("Content-Length:")) {
      contentLength = line.substring(15).toInt();
      Serial.printf("🔍 DEBUG: Content-Length trouvé: %d\n", contentLength);
    }
  }
  
  if (httpCode != HTTP_CODE_OK) {
    Serial.printf("Erreur HTTP: %d\n", httpCode);
    
    // Lire le body de l'erreur pour debug
    String errorBody = "";
    while (client.available() && errorBody.length() < 200) {
      errorBody += (char)client.read();
    }
    DEBUG_SERIAL("🔍 DEBUG: Body erreur: %s\n", errorBody.c_str());
    
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("LITTLEFS FAILED!"));
    display.printf("HTTP: %d", httpCode);
    display.display();
    client.stop();
    delay(3000);
    return false; // Retourner false en cas d'erreur HTTP
  }
  
  if (contentLength == 0) {
    Serial.println("⚠️ ATTENTION: Content-Length non trouvé ou égal à 0");
    // Utiliser une taille maximale raisonnable
    contentLength = 2 * 1024 * 1024; // 2MB max
    Serial.printf("   Utilisation taille max: %d bytes\n", contentLength);
  }
  
  Serial.printf("Taille fichier LittleFS: %d bytes\n", contentLength);
  
  // Démarrer la mise à jour avec la partition LittleFS
  // Pour ESP32-S3, utiliser U_SPIFFS même si c'est LittleFS (compatibilité API)
  if (!Update.begin(contentLength, U_SPIFFS)) {
    Serial.printf("Erreur Update.begin: %s\n", Update.errorString());
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("LITTLEFS FAILED!"));
    display.println(Update.errorString());
    display.display();
    client.stop();
    delay(3000);
    return false; // Retourner false en cas d'erreur Update.begin
  }
  
  // Télécharger et écrire par chunks directement depuis le client
  uint8_t buffer[1024];
  int totalBytes = 0;
  unsigned long lastDataTime = millis();
  const unsigned long DATA_TIMEOUT = 10000; // 10 secondes sans données = timeout
  
  while (totalBytes < contentLength) {
    size_t available = client.available();
    if (available) {
      int bytesRead = client.readBytes(buffer, min(available, sizeof(buffer)));
      size_t written = Update.write(buffer, bytesRead);
      
      if (written != bytesRead) {
        Serial.printf("❌ ERREUR: Écriture incomplète (%d/%d bytes)\n", written, bytesRead);
        Update.abort();
        client.stop();
        display.clearDisplay();
        display.setCursor(0, 0);
        display.setTextSize(1);
        display.println(F("LITTLEFS FAILED!"));
        display.println(F("Write error"));
        display.display();
        delay(3000);
        return false;
      }
      
      totalBytes += written;
      lastDataTime = millis(); // Réinitialiser le timeout
      
      // Afficher progression
      int percentage = (totalBytes * 100) / contentLength;
      displayOTAProgress(percentage, "Downloading...");
    } else {
      // Pas de données disponibles
      if (!client.connected()) {
        // Connexion fermée et pas de données disponibles
        // Si on n'a pas tout reçu, c'est une erreur
        Serial.printf("⚠️ Connexion fermée - reçu %d/%d bytes\n", totalBytes, contentLength);
        break; // Sortir de la boucle
      }
      
      // Vérifier timeout si connexion toujours active
      if (millis() - lastDataTime > DATA_TIMEOUT) {
        Serial.printf("❌ ERREUR: Timeout - pas de données depuis %d ms (%d/%d bytes)\n", DATA_TIMEOUT, totalBytes, contentLength);
        Update.abort();
        client.stop();
        return false;
      }
      delay(10); // Attendre un peu avant de revérifier
    }
  }
  
  client.stop();
  
  // Finaliser la mise à jour
  if (Update.end()) {
    Serial.println("✅ LittleFS mis à jour avec succès !");
    
    // NE PAS vérifier la nouvelle version en mode séquentiel (skipRestart = true)
    // Car cela force le remontage de LittleFS et perturbe le WiFi/réseau
    // ce qui cause "connection refused" pour la mise à jour firmware qui suit
    if (!skipRestart) {
      // En mode standalone, on peut vérifier la version avant le redémarrage
      delay(1000); // Attendre un peu pour que le système de fichiers se synchronise
      String newFsVersion = readLittleFSVersion();
      Serial.printf("Version LittleFS après mise à jour: %s\n", newFsVersion.c_str());
      
      if (newFsVersion == currentFsVersion && currentFsVersion != "N/A") {
        Serial.println("⚠️ ATTENTION: La version n'a pas changé après la mise à jour!");
      } else {
        Serial.println("✅ Version mise à jour avec succès!");
      }
    } else {
      // En mode séquentiel, on skip la vérification pour ne pas perturber le réseau
      Serial.println("⏭️ Vérification version sautée (mode séquentiel - évite perturbation réseau)");
    }
    
    // Affichage succès
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("LITTLEFS OK!"));
    display.display();
    delay(1000);
    
    // Redémarrer seulement si skipRestart = false (mode standalone)
    if (!skipRestart) {
      Serial.println("Redémarrage dans 2 secondes...");
      display.println();
      display.println(F("Restarting..."));
      display.display();
      delay(2000);
      ESP.restart();
    }
    
    DEBUG_SERIAL_LN("========== FIN MISE À JOUR LITTLEFS ==========");
    return true; // Succès
  } else {
    Serial.printf("❌ Erreur Update.end: %s\n", Update.errorString());
    Serial.printf("   Code erreur: %d\n", Update.getError());
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("LITTLEFS FAILED!"));
    display.println(Update.errorString());
    display.display();
    delay(3000);
    
    DEBUG_SERIAL_LN("========== FIN MISE À JOUR LITTLEFS ==========");
    return false; // Échec
  }
}

// API DEBUG: Lister les fichiers dans LittleFS
// API QLC+ Import - Charger fichier depuis LittleFS
void handleQLCImportAPI() {
  String filename = webServer.arg("file");
  if (filename.length() == 0) {
    filename = "test_import_small.qxw"; // Par défaut
  }
  
  String filepath = "/" + filename;
  File file = LittleFS.open(filepath, "r");
  if (!file) {
    webServer.send(404, "application/json", "{\"error\":\"File not found: " + filename + "\"}");
    return;
  }
  
  // Streamer le fichier directement (plus efficace que readString)
  webServer.streamFile(file, "application/xml");
  file.close();
}

// API QLC+ Import Direct - Accepter XML en POST et retourner pour import côté client
void handleQLCImportDirectAPI() {
  if (!webServer.hasArg("plain")) {
    webServer.send(400, "application/json", "{\"error\":\"No XML data\"}");
    return;
  }
  
  // Retourner le XML pour que le client puisse l'importer
  // Le client appellera importQLCFile() avec ce contenu
  webServer.send(200, "application/xml", webServer.arg("plain"));
}

void handleDebugListFiles() {
  // Récupérer le paramètre path optionnel (défaut = racine)
  String path = webServer.arg("path");
  if (path.length() == 0) {
    path = "/";
  }
  
  String json = "{\"path\":\"" + path + "\",\"files\":[";
  bool first = true;
  
  // Ouvrir le dossier demandé
  File root = LittleFS.open(path);
  if (!root) {
    webServer.send(500, "application/json", "{\"error\":\"Cannot open path\"}");
    return;
  }
  
  if (!root.isDirectory()) {
    // Si c'est un fichier, retourner ses infos
    json = "{\"path\":\"" + path + "\",\"file\":{";
    json += "\"name\":\"" + String(root.name()) + "\"";
    json += ",\"size\":" + String(root.size());
    json += "}}";
    webServer.send(200, "application/json", json);
    return;
  }
  
  File file = root.openNextFile();
  while (file) {
    if (!first) json += ",";
    first = false;
    
    json += "{";
    json += "\"name\":\"" + String(file.name()) + "\"";
    json += ",\"size\":" + String(file.size());
    json += ",\"isDir\":" + String(file.isDirectory() ? "true" : "false");
    json += "}";
    
    file = root.openNextFile();
  }
  
  json += "]}";
  webServer.send(200, "application/json", json);
}

// API pour récupérer les versions firmware et LittleFS
void handleVersionAPI() {
  Serial.println("========== API VERSION ==========");
  
  // Obtenir les versions
  String fwVersion = formatVersionForDisplay(getFirmwareVersion());
  String fsVersion = formatVersionForDisplay(readLittleFSVersion());
  
  // Construire la réponse JSON
  String json = "{";
  json += "\"firmware\":\"" + fwVersion + "\",";
  json += "\"littlefs\":\"" + fsVersion + "\"";
  json += "}";
  
  Serial.printf("Versions - FW: %s, FS: %s\n", fwVersion.c_str(), fsVersion.c_str());
  
  webServer.send(200, "application/json", json);
  
  Serial.println("========== FIN API VERSION ==========");
}

void handleGetSerialDebugAPI() {
  DEBUG_SERIAL("========== API GET SERIAL DEBUG ==========\n");
  
  // Construire la réponse JSON
  String json = "{";
  json += "\"enabled\":" + String(g_serialDebugEnabled ? "true" : "false");
  json += "}";
  
  DEBUG_SERIAL("Serial Debug état: %s\n", g_serialDebugEnabled ? "activé" : "désactivé");
  
  webServer.send(200, "application/json", json);
  
  DEBUG_SERIAL("========== FIN API GET SERIAL DEBUG ==========\n");
}

void handleSetSerialDebugAPI() {
  DEBUG_SERIAL("========== API SET SERIAL DEBUG ==========\n");
  
  if (webServer.hasArg("plain")) {
    String body = webServer.arg("plain");
    
    // Parser le JSON
    DynamicJsonDocument doc(256);
    DeserializationError error = deserializeJson(doc, body);
    
    if (error) {
      webServer.send(400, "application/json", "{\"error\":\"Invalid JSON\"}");
      Serial.println("❌ Erreur parsing JSON pour Serial Debug");
      return;
    }
    
    if (doc.containsKey("enabled")) {
      bool enabled = doc["enabled"].as<bool>();
      saveSerialDebugToEEPROM(enabled);
      
      String json = "{";
      json += "\"ok\":true,";
      json += "\"enabled\":" + String(enabled ? "true" : "false");
      json += "}";
      
      webServer.send(200, "application/json", json);
      DEBUG_SERIAL("Serial Debug maintenant: %s\n", enabled ? "activé" : "désactivé");
    } else {
      webServer.send(400, "application/json", "{\"error\":\"Missing 'enabled' field\"}");
      Serial.println("❌ Champ 'enabled' manquant");
    }
  } else {
    webServer.send(400, "application/json", "{\"error\":\"No body\"}");
    Serial.println("❌ Pas de body dans la requête");
  }
  
  DEBUG_SERIAL("========== FIN API SET SERIAL DEBUG ==========\n");
}

// Fonction de réparation automatique de la connexion WiFi
bool repairWiFiConnection() {
  DEBUG_SERIAL_LN("\n========== RÉPARATION WiFi ==========");
  
  // Affichage OLED
  extern Adafruit_SSD1306 display;
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  display.println(F("OTA UPDATE"));
  display.println(F("Repair WiFi..."));
  display.display();
  
  Serial.println("🔧 Fermeture des connexions TCP...");
  WiFi.disconnect(false); // Déconnexion sans effacement des credentials
  delay(500);
  
  Serial.println("🔄 Reconnexion WiFi...");
  WiFi.reconnect(); // Utilise les credentials stockés par WiFiManager
  
  // Attendre connexion (max 10 secondes)
  unsigned long startTime = millis();
  const unsigned long timeout = 10000; // 10 secondes
  
  while (WiFi.status() != WL_CONNECTED && (millis() - startTime) < timeout) {
    delay(200);
    Serial.print(".");
    
    // Mise à jour affichage OLED
    if ((millis() - startTime) % 1000 < 200) {
      display.clearDisplay();
      display.setCursor(0, 0);
      display.setTextSize(1);
      display.println(F("OTA UPDATE"));
      display.printf("Repair WiFi... %lus\n", (millis() - startTime) / 1000);
      display.display();
    }
  }
  
  Serial.println();
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("✅ WiFi réparé! IP: %s\n", WiFi.localIP().toString().c_str());
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA UPDATE"));
    display.println(F("WiFi repaired!"));
    display.printf("IP: %s\n", WiFi.localIP().toString().c_str());
    display.display();
    delay(1000);
    DEBUG_SERIAL_LN("========== FIN RÉPARATION WiFi ==========\n");
    return true;
  } else {
    Serial.println("❌ Échec réparation WiFi");
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.println(F("OTA UPDATE"));
    display.println(F("WiFi repair failed!"));
    display.display();
    delay(2000);
    DEBUG_SERIAL_LN("========== FIN RÉPARATION WiFi ==========\n");
    return false;
  }
}

// API pour récupérer la liste des versions OTA disponibles
void handleOTAListAPI() {
  DEBUG_SERIAL_LN("========== API OTA LIST ==========");
  
  // Vérifier WiFi connecté
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("❌ WiFi non connecté");
    webServer.send(503, "application/json", "{\"status\":\"error\",\"message\":\"WiFi non connecté\"}");
    return;
  }
  
  // Affichage diagnostic WiFi
  Serial.printf("📡 WiFi status: %d\n", WiFi.status());
  Serial.printf("📍 IP locale: %s\n", WiFi.localIP().toString().c_str());
  
  // Construire l'URL
  String url = String(OTA_BASE_URL) + "?action=list&token=" + String(OTA_TOKEN);
  Serial.printf("🌐 URL: %s\n", url.c_str());
  
  // ===== PHASE 1: TEST DE CONNECTIVITÉ =====
  Serial.println("\n🔍 PHASE 1: Test de connectivité HTTP...");
  
  WiFiClient testClient;
  HTTPClient testHttp;
  
  testHttp.setTimeout(8000); // 8 secondes timeout
  testHttp.setConnectTimeout(5000); // 5 secondes timeout de connexion TCP
  testHttp.setReuse(false);
  
  bool connectivityOK = false;
  bool httpBeginSuccess = testHttp.begin(testClient, url);
  
  if (!httpBeginSuccess) {
    Serial.println("❌ Test échec: http.begin() impossible");
  } else {
    int testCode = testHttp.GET();
    Serial.printf("📊 Test résultat: HTTP %d\n", testCode);
    
    if (testCode == 200) {
      Serial.println("✅ Test réussi: Connectivité OK");
      connectivityOK = true;
    } else if (testCode == -1) {
      Serial.println("❌ Test échec: Erreur de connexion (HTTP -1)");
    } else {
      Serial.printf("⚠️ Test échec: HTTP %d\n", testCode);
    }
  }
  
  testHttp.end();
  testClient.stop();
  delay(100); // Stabilisation
  
  // ===== PHASE 2: RÉPARATION SI NÉCESSAIRE =====
  if (!connectivityOK) {
    Serial.println("\n🔧 PHASE 2: Réparation WiFi nécessaire...");
    
    bool repairSuccess = repairWiFiConnection();
    
    if (!repairSuccess) {
      Serial.println("❌ Réparation WiFi échouée");
      webServer.send(500, "application/json", 
        "{\"status\":\"error\",\"message\":\"Impossible de réparer la connexion WiFi. Redémarrage ESP32 recommandé.\",\"reboot\":true}");
      DEBUG_SERIAL_LN("========== FIN API OTA LIST ==========");
      return;
    }
    
    // WiFi réparé, refaire le test
    Serial.println("\n🔍 PHASE 2b: Re-test de connectivité après réparation...");
    
    WiFiClient retestClient;
    HTTPClient retestHttp;
    
    retestHttp.setTimeout(8000);
    retestHttp.setConnectTimeout(5000);
    retestHttp.setReuse(false);
    
    bool retestBeginSuccess = retestHttp.begin(retestClient, url);
    
    if (!retestBeginSuccess) {
      Serial.println("❌ Re-test échec: http.begin() impossible");
      connectivityOK = false;
    } else {
      int retestCode = retestHttp.GET();
      Serial.printf("📊 Re-test résultat: HTTP %d\n", retestCode);
      
      if (retestCode == 200) {
        Serial.println("✅ Re-test réussi: Connectivité rétablie");
        connectivityOK = true;
      } else {
        Serial.printf("❌ Re-test échec: HTTP %d\n", retestCode);
        connectivityOK = false;
      }
    }
    
    retestHttp.end();
    retestClient.stop();
    delay(100); // Stabilisation
    
    // Si toujours pas de connectivité, proposer redémarrage ESP32
    if (!connectivityOK) {
      Serial.println("❌ Connectivité impossible même après réparation WiFi");
      webServer.send(500, "application/json", 
        "{\"status\":\"error\",\"message\":\"Impossible de se connecter au serveur OTA même après réparation WiFi. Redémarrage ESP32 recommandé.\",\"reboot\":true}");
      DEBUG_SERIAL_LN("========== FIN API OTA LIST ==========");
      return;
    }
  }
  
  // ===== PHASE 3: CHARGEMENT LISTE OTA =====
  Serial.println("\n📥 PHASE 3: Chargement de la liste OTA...");
  
  WiFiClient client;
  HTTPClient http;
  
  http.setTimeout(15000); // 15 secondes timeout
  http.setConnectTimeout(5000); // 5 secondes timeout de connexion TCP
  http.setReuse(false);
  
  bool beginSuccess = http.begin(client, url);
  if (!beginSuccess) {
    Serial.println("❌ Échec http.begin() pour chargement liste");
    webServer.send(500, "application/json", 
      "{\"status\":\"error\",\"message\":\"Erreur technique lors du chargement de la liste.\",\"reboot\":true}");
    http.end();
    client.stop();
    Serial.println("========== FIN API OTA LIST ==========");
    return;
  }
  
  int httpCode = http.GET();
  Serial.printf("📊 Code HTTP: %d\n", httpCode);
  
  if (httpCode != 200) {
    String errorMsg = "Erreur HTTP " + String(httpCode);
    if (httpCode == -1) {
      errorMsg = "Erreur de connexion: " + http.errorToString(httpCode);
    }
    Serial.printf("❌ %s\n", errorMsg.c_str());
    http.end();
    client.stop();
    webServer.send(500, "application/json", 
      "{\"status\":\"error\",\"message\":\"" + errorMsg + "\"}");
    Serial.println("========== FIN API OTA LIST ==========");
    return;
  }
  
  // Succès HTTP 200
  String payload = http.getString();
  http.end();
  client.stop();
  delay(100); // Stabilisation socket TCP
  
  Serial.printf("✅ Payload reçu: %d bytes\n", payload.length());
  Serial.printf("📄 Début payload: %s\n", payload.substring(0, min(200, (int)payload.length())).c_str());
  
  // Parser le JSON
  size_t docSize = (size_t)(payload.length() * 1.2);
  if (docSize < 4096) docSize = 4096;
  if (docSize > 16384) docSize = 16384;
  
  DynamicJsonDocument doc(docSize);
  DeserializationError error = deserializeJson(doc, payload);
  
  if (error) {
    Serial.printf("❌ Erreur parsing JSON: %s\n", error.c_str());
    webServer.send(500, "application/json", 
      "{\"status\":\"error\",\"message\":\"Erreur parsing réponse serveur\"}");
    Serial.println("========== FIN API OTA LIST ==========");
    return;
  }
  
  // Construire la réponse avec les versions
  String json = "{\"status\":\"ok\",\"versions\":[";
  bool first = true;
  
  if (doc.containsKey("firmware") && doc["firmware"].is<JsonArray>()) {
    JsonArray fwArray = doc["firmware"];
    Serial.printf("📦 Nombre de versions: %d\n", fwArray.size());
    
    for (JsonVariant v : fwArray) {
      if (v.containsKey("filename")) {
        String filename = v["filename"].as<String>();
        // Extraire timestamp: firmware_YYYY-MM-DD_HHMMSS.bin
        int start = filename.indexOf('_') + 1;
        int end = filename.indexOf('.');
        
        if (start > 0 && end > start) {
          String timestamp = filename.substring(start, end);
          if (!first) json += ",";
          json += "\"" + timestamp + "\"";
          first = false;
          Serial.printf("  ✓ %s\n", timestamp.c_str());
        }
      }
    }
  } else {
    Serial.println("⚠️ Pas de clé 'firmware' dans la réponse");
  }
  
  json += "]}";
  
  Serial.printf("📤 Envoi réponse: %s\n", json.c_str());
  webServer.send(200, "application/json", json);
  
  Serial.println("✅ Liste OTA envoyée avec succès");
  Serial.println("========== FIN API OTA LIST ==========");
}

// Handler pour la diffusion du canal WiFi
void handleBroadcastChannel() {
  Serial.println("========== API BROADCAST CHANNEL ==========");
  
  // Récupérer le canal WiFi actuel
  uint8_t currentChannel = WiFi.channel();
  if (currentChannel == 0 || currentChannel > 13) {
    Serial.println("ERREUR: Canal WiFi invalide");
    webServer.send(500, "application/json", "{\"error\":\"Invalid WiFi channel\"}");
    return;
  }
  
  Serial.printf("Canal WiFi actuel: %d\n", currentChannel);
  
  // Lancer la diffusion sur tous les canaux
  broadcastChannelOnAllChannels(currentChannel);
  
  // Retourner la réponse
  DynamicJsonDocument response(256);
  response["status"] = "broadcast_complete";
  response["channel"] = currentChannel;
  
  String responseStr;
  serializeJson(response, responseStr);
  webServer.send(200, "application/json", responseStr);
  
  Serial.println("========== FIN API BROADCAST CHANNEL ==========");
}

