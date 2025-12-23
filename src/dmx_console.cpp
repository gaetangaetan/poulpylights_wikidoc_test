#include "dmx_console.h"
#include "config.h"
#include "debug.h"
#include <ArduinoJson.h>
#include <LittleFS.h>

// Universe DMX global
uint8_t dmxLogical[512] = {0};         // Valeurs logiques (pré-virtual dimmers, pré-masters)
uint8_t* dmxUniverse = dmxLogical;     // Alias pour compatibilité (pointe vers dmxLogical)
uint8_t dmxOutputBuffer[512] = {0};    // Buffer de sortie final (après VD, flashs, etc.)

// État du fade
FadeState fadeState = {false, 0, 0, 0, {0}, {0}};

// Gestion des overlays flash additifs
std::vector<FlashOverlay> activeFlashes;

// Virtual dimmers
VirtualDimmer vdList[MAX_VD];
ChannelVD channelVD[512];
uint8_t vdCount = 0;

// Pointeur vers le WebSocket (sera initialisé par modes.cpp)
AsyncWebSocket* ws = nullptr;

// État du streaming moniteur 2D
Monitor2DStreamState monitor2dStream = {false, 10, {0}, 0, {0}, 0, 0, 0, {0}, 0};

// Channel Locks / Manual Override (-1 = unlocked, 0-255 = locked value)
int16_t channelLocks[512];

void initDMXConsole() {
  // Initialiser l'univers DMX à 0
  memset(dmxLogical, 0, 512);
  memset(dmxOutputBuffer, 0, 512);
  
  // Initialiser les virtual dimmers
  vdCount = 0;
  for (int i = 0; i < MAX_VD; i++) {
    vdList[i].id = "";
    vdList[i].value = 255;  // Valeur par défaut = 100%
  }
  
  // Initialiser channelVD (aucun VD par défaut)
  for (int i = 0; i < 512; i++) {
    for (int j = 0; j < MAX_VD_PER_CH; j++) {
      channelVD[i].vdIndices[j] = 0xFF;  // Sentinelle = aucun VD
    }
  }
  
  // Initialiser les channel locks (tous déverrouillés)
  for (int i = 0; i < 512; i++) {
    channelLocks[i] = -1;
  }
  
  DEBUG_SERIAL_LN("DMX Console initialized (512 channels)");
  
  // Initialiser le streaming moniteur 2D
  initMonitor2DStream();
}

void buildChannelVDTable() {
  // Réinitialiser channelVD
  for (int i = 0; i < 512; i++) {
    for (int j = 0; j < MAX_VD_PER_CH; j++) {
      channelVD[i].vdIndices[j] = 0xFF;
    }
  }
  vdCount = 0;
  
  // Charger setup.json
  File setupFile = LittleFS.open("/dmx/setup.json", "r");
  if (!setupFile) {
    DEBUG_SERIAL_LN("⚠️ Cannot open /dmx/setup.json for VD table building");
    return;
  }
  
  String jsonStr = setupFile.readString();
  setupFile.close();
  
  DynamicJsonDocument doc(32768);
  DeserializationError error = deserializeJson(doc, jsonStr);
  if (error) {
    Serial.printf("❌ JSON parse error in buildChannelVDTable: %s\n", error.c_str());
    return;
  }
  
  if (!doc.containsKey("fixtures")) {
    DEBUG_SERIAL_LN("⚠️ No fixtures array in setup.json");
    return;
  }
  
  JsonArray fixtures = doc["fixtures"];
  
  // Étape 1: Trouver tous les virtual dimmers et les ajouter à vdList
  for (JsonObject fixture : fixtures) {
    String type = fixture["type"] | "";
    if (type != "virtualDimmer") continue;
    
    if (vdCount >= MAX_VD) {
      Serial.println("⚠️ Too many virtual dimmers, max is " + String(MAX_VD));
      break;
    }
    
    String vdId = fixture["id"] | "";
    if (vdId.length() == 0) continue;
    
    // Récupérer la valeur du VD (par défaut 255 = 100%)
    uint8_t vdValue = 255;
    if (fixture.containsKey("params") && fixture["params"].containsKey("dimmer")) {
      vdValue = fixture["params"]["dimmer"] | 255;
    }
    
    vdList[vdCount].id = vdId;
    vdList[vdCount].value = vdValue;
    uint8_t vdIndex = vdCount;
    vdCount++;
    
    // Étape 2: Parcourir les vdTargets de ce VD
    if (!fixture.containsKey("vdTargets")) continue;
    JsonArray targets = fixture["vdTargets"];
    
    for (JsonObject target : targets) {
      String targetType = target["type"] | "";
      
      if (targetType == "fixture") {
        // Cible: paramètre d'une fixture
        String fixtureId = target["fixtureId"] | "";
        String param = target["param"] | "";
        
        if (fixtureId.length() == 0 || param.length() == 0) continue;
        
        // Trouver la fixture cible
        JsonObject targetFixture;
        bool found = false;
        for (JsonObject f : fixtures) {
          String fId = f["id"] | "";
          if (fId == fixtureId && f["type"] != "virtualDimmer") {
            targetFixture = f;
            found = true;
            break;
          }
        }
        
        if (!found) continue;
        
        // Trouver le canal DMX correspondant au paramètre
        // Il faut charger le fixtureType pour connaître le mapping param → canal
        String fixtureTypeName = targetFixture["type"] | "";
        if (fixtureTypeName.length() == 0) continue;
        
        int startAddress = targetFixture["startAddress"] | 0;
        if (startAddress < 1 || startAddress > 512) continue;
        
        // Charger le fixtureType depuis /dmx/fixtures/{typeName}.json
        // Convertir en minuscules pour correspondre aux noms de fichiers standardisés
        fixtureTypeName.toLowerCase();
        String fixtureTypePath = "/dmx/fixtures/" + fixtureTypeName + ".json";
        File fixtureTypeFile = LittleFS.open(fixtureTypePath, "r");
        if (!fixtureTypeFile) {
          // DEBUG_SERIAL_LN("⚠️ Cannot open fixture type: " + fixtureTypePath);
          continue;
        }
        
        String fixtureTypeJson = fixtureTypeFile.readString();
        fixtureTypeFile.close();
        
        DynamicJsonDocument fixtureTypeDoc(8192);
        DeserializationError fixtureTypeError = deserializeJson(fixtureTypeDoc, fixtureTypeJson);
        if (fixtureTypeError) {
          continue;
        }
        
        if (!fixtureTypeDoc.containsKey("channels")) continue;
        JsonArray channels = fixtureTypeDoc["channels"];
        
        // Trouver l'index du canal correspondant au paramètre
        int channelIndex = -1;
        int idx = 0;
        for (JsonObject ch : channels) {
          String chName = ch["name"] | "";
          if (chName == param) {
            channelIndex = idx;
            break;
          }
          idx++;
        }
        
        if (channelIndex < 0) continue;
        
        // Calculer le canal DMX (1-based)
        int dmxChannel = startAddress + channelIndex;
        if (dmxChannel < 1 || dmxChannel > 512) continue;
        
        // Ajouter ce VD à channelVD[dmxChannel - 1]
        int chIdx = dmxChannel - 1;
        for (int i = 0; i < MAX_VD_PER_CH; i++) {
          if (channelVD[chIdx].vdIndices[i] == 0xFF) {
            channelVD[chIdx].vdIndices[i] = vdIndex;
            break;
          }
          // Si on arrive ici et i == MAX_VD_PER_CH - 1, on a atteint la limite
          if (i == MAX_VD_PER_CH - 1) {
            Serial.printf("⚠️ Canal %d a trop de VD (max %d)\n", dmxChannel, MAX_VD_PER_CH);
          }
        }
      }
      // Note: Les cibles de type "virtualDimmer" (cascade) ne sont pas gérées ici
      // car elles nécessitent une résolution récursive plus complexe
    }
  }
  
  Serial.printf("✅ ChannelVD table built: %d virtual dimmers loaded\n", vdCount);
}

void updateFade() {
  if (!fadeState.active) return;
  
  uint32_t now = millis();
  uint32_t elapsed = now - fadeState.startTime;
  float progress = min(1.0f, (float)elapsed / fadeState.duration);
  
  // Fade terminé : forcer les valeurs finales exactes
  if (progress >= 1.0) {
    // Appliquer les valeurs finales exactes pour tous les canaux qui faisaient partie du fade
    for (int i = 0; i < 512; i++) {
      if (fadeState.startValues[i] != fadeState.targetValues[i]) {
        dmxLogical[i] = fadeState.targetValues[i];
      }
    }
    
    fadeState.active = false;
    DEBUG_SERIAL_LN("Fade complete - final values applied");
    
    // Envoyer le message fade_complete
    if (ws) {
      String msg = "{\"type\":\"fade_complete\"}";
      ws->textAll(msg);
    }
    return; // Sortir immédiatement après avoir appliqué les valeurs finales
  }
  
  // Interpolation linéaire UNIQUEMENT pour les canaux qui font partie de la scène
  // (ceux où startValues != targetValues)
  // Les autres canaux restent libres pour les faders manuels
  for (int i = 0; i < 512; i++) {
    // Ne modifier que si le canal fait partie de la scène (a changé)
    if (fadeState.startValues[i] != fadeState.targetValues[i]) {
      dmxLogical[i] = fadeState.startValues[i] + 
        (fadeState.targetValues[i] - fadeState.startValues[i]) * progress;
    }
    // Sinon, laisser dmxLogical[i] tel quel (peut être modifié par un fader)
  }
}

void startFade(uint32_t duration) {
  fadeState.active = true;
  fadeState.startTime = millis();
  fadeState.lastBroadcastTime = millis();  // Initialiser le timer d'envoi
  fadeState.duration = duration;
  
  // Copier état actuel comme valeurs de départ
  memcpy(fadeState.startValues, dmxLogical, 512);
  
  DEBUG_SERIAL("Fade started: %dms (realtime updates @10Hz)\n", duration);
}

void sendFullDMXState(AsyncWebSocket* websocket, uint8_t* dmxBuffer) {
  if (!websocket) {
    Serial.println("❌ ERROR: websocket is NULL!");
    return;
  }
  
  if (!dmxBuffer) {
    Serial.println("❌ ERROR: dmxBuffer is NULL!");
    return;
  }
  
  // Vérifier que le websocket a des clients connectés
  if (websocket->count() == 0) {
    return; // Pas de clients, pas d'envoi
  }
  
  // Format binaire: [0x01][512 bytes DMX]
  uint8_t buffer[513];
  buffer[0] = 0x01;  // Type: Full State
  memcpy(&buffer[1], dmxBuffer, 512);
  
  // Envoi avec gestion d'erreur simple - pas de check trop restrictif
  // AsyncWebSocket gère automatiquement le buffering
  try {
    websocket->binaryAll(buffer, 513);
    DEBUG_SERIAL_LN("Full DMX state sent (513 bytes binary)");
  } catch (...) {
    Serial.println("⚠️ WebSocket send error (exception caught)"); // Erreur critique, toujours afficher
  }
}

void handleWsMessage(const char* msg, AsyncWebSocket* websocket) {
  if (!websocket) return;
  
  DynamicJsonDocument doc(2048);
  DeserializationError error = deserializeJson(doc, msg);
  
  if (error) {
    Serial.print("JSON parse error: ");
    Serial.println(error.c_str());
    return;
  }
  
  String type = doc["type"];
  
  if (type == "delta") {
    // Delta simple
    int ch = doc["ch"];
    int val = doc["val"];
    
    if (ch >= 1 && ch <= 512) {
      dmxLogical[ch - 1] = val;
      
      // Ack
      String ack = "{\"type\":\"ack\",\"ch\":" + String(ch) + ",\"val\":" + String(val) + "}";
      websocket->textAll(ack);
    }
  }
  else if (type == "batch") {
    // Batch de deltas
    JsonArray deltas = doc["deltas"];
    int count = 0;
    
    for (JsonObject d : deltas) {
      int ch = d["ch"];
      int val = d["val"];
      
      if (ch >= 1 && ch <= 512) {
        dmxLogical[ch - 1] = val;
        count++;
      }
    }
    
    // Serial.printf("Batch applied: %d channels\n", count);
  }
  else if (type == "recall_scene") {
    // Rappel de scène
    String sceneId = doc["id"];
    uint32_t fadeTime = doc["fadeTime"] | 1000;
    JsonObject values = doc["values"];
    bool fromSequence = doc["fromSequence"] | false;  // CORRECTION: Récupérer le flag
    
    // CORRECTION CRITIQUE : Initialiser targetValues avec les valeurs ACTUELLES
    // (pas des zéros) pour que les canaux non envoyés conservent leur valeur
    memcpy(fadeState.targetValues, dmxLogical, 512);
    
    // Appliquer seulement les valeurs envoyées par la scène
    // CORRECTION CHANNEL LOCKS : Ne pas écraser les canaux lockés
    for (JsonPair kv : values) {
      int ch = atoi(kv.key().c_str());
      int val = kv.value();
      
      if (ch >= 1 && ch <= 512) {
        int idx = ch - 1;
        // VÉRIFIER SI LE CANAL EST LOCKÉ
        if (channelLocks[idx] >= 0) {
          // Canal locké : garder la valeur lockée dans fadeState.targetValues
          fadeState.targetValues[idx] = (uint8_t)channelLocks[idx];
          // Debug optionnel
          // Serial.printf("🔒 Channel %d locked, keeping value %d (scene wanted %d)\n", ch, channelLocks[idx], val);
        } else {
          // Canal non locké : appliquer la valeur de la scène
          fadeState.targetValues[idx] = val;
        }
      }
    }
    
    // Démarrer fade
    startFade(fadeTime);
    
    Serial.printf("Scene recalled: %s (fade %dms, fromSequence: %d)\n", sceneId.c_str(), fadeTime, fromSequence);
    
    // CORRECTION: Broadcaster ce message à tous les autres clients UNIQUEMENT si ce n'est PAS une séquence
    // (sinon, chaque step de la séquence arrêterait la séquence sur tous les clients)
    if (!fromSequence) {
      String broadcastMsg = "{\"type\":\"recall_scene\",\"sceneId\":\"" + sceneId + "\"}";
      websocket->textAll(broadcastMsg);
      Serial.println("Scene recall broadcasted to all clients");
    }
  }
  else if (type == "start_sequence") {
    // CORRECTION: Démarrage de séquence - broadcaster à tous les clients pour synchronisation
    String sequenceId = doc["sequenceId"];
    
    // Broadcaster ce message à tous les clients
    String broadcastMsg = "{\"type\":\"start_sequence\",\"sequenceId\":\"" + sequenceId + "\"}";
    websocket->textAll(broadcastMsg);
    
    Serial.printf("Sequence started: %s (broadcasted to all clients)\n", sequenceId.c_str());
  }
  else if (type == "set_channel_lock") {
    // Verrouiller/déverrouiller un canal
    uint16_t channel = doc["channel"] | 0;
    int16_t value = doc["value"] | -1;  // -1 = unlock, 0-255 = lock value
    setChannelLock(channel, value);
  }
  else if (type == "clear_all_channel_locks") {
    // Déverrouiller tous les canaux
    clearAllChannelLocks();
  }
  else if (type == "sync_request") {
    // Demande de synchronisation - envoyer l'état avec overlays flash
    updateFlashOverlays(dmxOutputBuffer);
    sendFullDMXState(websocket, dmxOutputBuffer);
  }
  else if (type == "flash_start") {
    // Démarrage d'un flash : recevoir les valeurs DMX directement depuis le client
    String sceneId = doc["sceneId"];
    uint32_t fadeOutDuration = doc["fadeOutTime"] | doc["fadeOutDuration"] | 1000;
    JsonObject values = doc["values"];
    
    Serial.printf("FLASH_START reçu pour scène: %s (fade-out: %d ms)\n", sceneId.c_str(), fadeOutDuration);
    
    // Créer le flash overlay directement depuis les valeurs DMX
    FlashOverlay flash;
    flash.sceneId = sceneId;
    flash.fadeOutStarted = false;
    flash.fadeOutDuration = fadeOutDuration;
    flash.holdStartTime = millis();  // Timestamp pour timeout de sécurité
    memset(flash.channels, 0, 512);
    
    int channelsMapped = 0;
    
    // Copier les valeurs DMX directement dans flash.channels
    for (JsonPair kv : values) {
      int ch = atoi(kv.key().c_str());
      int val = kv.value();
      
      if (ch >= 1 && ch <= 512) {
        flash.channels[ch - 1] = val;  // Tableau 0-based
        channelsMapped++;
        
        if (channelsMapped <= 5) {
          Serial.printf("  Flash canal %d = %d\n", ch, val);
        }
      }
    }
    
    // CORRECTION BUG CRITIQUE : Supprimer tous les flashs existants pour cette scène
    // avant d'en ajouter un nouveau (pour éviter les doublons qui restent bloqués)
    int removed = 0;
    for (auto it = activeFlashes.begin(); it != activeFlashes.end(); ) {
      if (it->sceneId == sceneId) {
        it = activeFlashes.erase(it);
        removed++;
      } else {
        ++it;
      }
    }
    if (removed > 0) {
      Serial.printf("  ⚠️ Supprimé %d flash(s) existant(s) pour scène %s\n", removed, sceneId.c_str());
    }
    
    activeFlashes.push_back(flash);
    Serial.printf("Flash started: %s (%d ms fade-out, %d canaux mappés)\n", 
      sceneId.c_str(), flash.fadeOutDuration, channelsMapped);
    
    if (channelsMapped == 0) {
      Serial.println("  ⚠️ ATTENTION: Aucun canal mappé ! Vérifier que la scène a des fixtureStates.");
    }
  }
  else if (type == "flash_end") {
    // Fin d'un flash : marquer le début du fade-out pour TOUS les flashs de cette scène
    String sceneId = doc["sceneId"];
    
    int fadeOutCount = 0;
    for (auto& flash : activeFlashes) {
      if (flash.sceneId == sceneId && !flash.fadeOutStarted) {
        flash.fadeOutStarted = true;
        flash.fadeOutStartTime = millis();
        fadeOutCount++;
      }
    }
    if (fadeOutCount > 0) {
      Serial.printf("Flash fade-out started: %s (%d instance(s))\n", sceneId.c_str(), fadeOutCount);
    } else {
      Serial.printf("Flash fade-out requested for %s mais aucune instance active trouvée\n", sceneId.c_str());
    }
  }
  else if (type == "clear_all_flashes") {
    // SÉCURITÉ : Arrêter et supprimer TOUS les flashs immédiatement
    // Utile à la sortie du MIDI Learn pour nettoyer complètement
    int count = activeFlashes.size();
    activeFlashes.clear();
    Serial.printf("🧹 CLEAR ALL FLASHES: %d flash(s) supprimé(s)\n", count);
  }
  else if (type == "set_channel_fade") {
    // Changement d'un canal avec fade (utilisé par les séquences)
    int channel = doc["channel"];
    int value = doc["value"];
    uint32_t fadeTime = doc["fadeTime"] | 0;
    
    if (channel >= 1 && channel <= 512) {
      if (fadeTime > 0) {
        // Initialiser targetValues avec les valeurs actuelles
        memcpy(fadeState.targetValues, dmxLogical, 512);
        // Définir la nouvelle valeur cible pour ce canal
        fadeState.targetValues[channel - 1] = value;
        // Démarrer le fade
        startFade(fadeTime);
      } else {
        // Application instantanée
        dmxLogical[channel - 1] = value;
      }
    }
  }
  else if (type == "update_virtual_dimmer") {
    // Mise à jour d'un virtual dimmer
    String vdId = doc["id"] | "";
    int value = doc["value"] | 255;
    
    if (vdId.length() == 0) {
      Serial.println("❌ update_virtual_dimmer: missing id");
      return;
    }
    
    // Trouver le VD dans vdList par ID
    bool found = false;
    for (uint8_t i = 0; i < vdCount; i++) {
      if (vdList[i].id == vdId) {
        vdList[i].value = constrain(value, 0, 255);
        found = true;
        Serial.printf("✅ Virtual dimmer updated: %s = %d\n", vdId.c_str(), vdList[i].value);
        break;
      }
    }
    
    if (!found) {
      Serial.printf("⚠️ update_virtual_dimmer: VD not found: %s\n", vdId.c_str());
    }
    // Pas besoin de recalcul immédiat - applyVirtualDimmers() le fera à la prochaine frame
  }
  else if (type == "monitor2d_stream") {
    // Activer/désactiver le streaming moniteur 2D
    bool enabled = doc["enabled"] | false;
    uint8_t frequency = doc["frequency"] | 10;
    setMonitor2DStreamEnabled(enabled, frequency);
  }
  else {
    Serial.printf("Unknown WS message type: %s\n", type.c_str());
  }
}

void applyVirtualDimmers() {
  // Applique les virtual dimmers sur dmxLogical → dmxOutputBuffer
  for (int ch = 0; ch < 512; ++ch) {
    uint8_t base = dmxLogical[ch];
    float factor = 1.0f;
    
    // Calculer le facteur de multiplication depuis tous les VD qui affectent ce canal
    for (int i = 0; i < MAX_VD_PER_CH; ++i) {
      uint8_t idx = channelVD[ch].vdIndices[i];
      if (idx == 0xFF) break;  // Sentinelle = fin de la liste
      if (idx < vdCount) {
        factor *= vdList[idx].value / 255.0f;
      }
    }
    
    // Appliquer le facteur et arrondir
    uint8_t afterVD = static_cast<uint8_t>(base * factor + 0.5f);
    dmxOutputBuffer[ch] = afterVD;
  }
}

void updateFlashOverlays(uint8_t* outputBuffer) {
  // Note: outputBuffer contient déjà les valeurs après virtual dimmers
  // (appliquées par applyVirtualDimmers())
  
  if (activeFlashes.empty()) return;
  
  uint32_t now = millis();
  static uint32_t lastDebugLog = 0;
  static uint32_t lastCountLog = 0;
  bool shouldLog = (now - lastDebugLog > 1000); // Log toutes les secondes max
  bool shouldCountLog = (now - lastCountLog > 5000); // Log du nombre de flashs toutes les 5 secondes
  
  if (shouldCountLog) {
    Serial.printf("DEBUG: %d flash(s) actif(s)\n", activeFlashes.size());
    lastCountLog = now;
  }
  
  // Parcourir tous les flashs actifs et appliquer leurs valeurs sur outputBuffer
  for (auto it = activeFlashes.begin(); it != activeFlashes.end(); ) {
    FlashOverlay& flash = *it;
    int channelsApplied = 0;
    
    if (!flash.fadeOutStarted) {
      // HOLD : flash maintenu à 100%, ajouter les valeurs (saturé à 255)
      
      // SÉCURITÉ : Timeout pour HOLD bloqué (60 secondes)
      if (now - flash.holdStartTime > 60000) {
        Serial.printf("⚠️ Flash HOLD timeout (60s dépassé): %s - suppression automatique\n", flash.sceneId.c_str());
        it = activeFlashes.erase(it);
        continue;
      }
      for (int i = 0; i < 512; i++) {
        if (flash.channels[i] > 0) {
          int baseValue = outputBuffer[i];
          int newValue = baseValue + flash.channels[i];
          outputBuffer[i] = min(255, newValue);
          channelsApplied++;
          
          if (shouldLog && channelsApplied <= 3) {
            Serial.printf("Flash HOLD: canal %d = %d + %d = %d\n", 
              i + 1, baseValue, flash.channels[i], outputBuffer[i]);
          }
        }
      }
      
      if (shouldLog && channelsApplied > 0) {
        Serial.printf("Flash HOLD actif: %s (%d canaux appliqués)\n", 
          flash.sceneId.c_str(), channelsApplied);
      }
      ++it;
    } else {
      // FADE-OUT en cours
      uint32_t elapsed = now - flash.fadeOutStartTime;
      float progress = min(1.0f, (float)elapsed / flash.fadeOutDuration);
      float ratio = 1.0f - progress;  // De 1.0 → 0.0
      
      if (progress >= 1.0f) {
        // Fade-out terminé, retirer ce flash
        Serial.printf("Flash fade-out complete: %s\n", flash.sceneId.c_str());
        it = activeFlashes.erase(it);
      } else {
        // Appliquer les valeurs avec ratio décroissant
        for (int i = 0; i < 512; i++) {
          if (flash.channels[i] > 0) {
            int baseValue = outputBuffer[i];
            int additiveValue = (int)(flash.channels[i] * ratio);
            int newValue = baseValue + additiveValue;
            outputBuffer[i] = min(255, newValue);
            channelsApplied++;
            
            if (shouldLog && channelsApplied <= 3) {
              Serial.printf("Flash FADE-OUT: canal %d = %d + %d*%.2f = %d (progress: %.1f%%)\n", 
                i + 1, baseValue, flash.channels[i], ratio, outputBuffer[i], progress * 100);
            }
          }
        }
        
        if (shouldLog && channelsApplied > 0) {
          Serial.printf("Flash FADE-OUT actif: %s (%d canaux, %.1f%%)\n", 
            flash.sceneId.c_str(), channelsApplied, progress * 100);
        }
        ++it;
      }
    }
  }
  
  if (shouldLog) {
    lastDebugLog = now;
  }
}

// Applique les channel locks sur dmxOutputBuffer (après VD et flash)
// Les channel locks ont la priorité absolue et écrasent toutes les autres valeurs
void applyChannelLocks() {
  for (int i = 0; i < 512; i++) {
    if (channelLocks[i] >= 0) {
      // Canal verrouillé : utiliser la valeur verrouillée
      dmxOutputBuffer[i] = (uint8_t)channelLocks[i];
    }
    // Sinon, laisser dmxOutputBuffer[i] tel quel (déjà traité par VD et flash)
  }
}

// Verrouiller/déverrouiller un canal
void setChannelLock(uint16_t channel, int16_t value) {
  if (channel >= 1 && channel <= 512) {
    channelLocks[channel - 1] = value;
    if (value >= 0) {
      Serial.printf("🔒 Channel %d locked to value %d\n", channel, value);
    } else {
      Serial.printf("🔓 Channel %d unlocked\n", channel);
    }
  }
}

// Déverrouiller tous les canaux
void clearAllChannelLocks() {
  for (int i = 0; i < 512; i++) {
    channelLocks[i] = -1;
  }
  Serial.println("🔓 All channels unlocked");
}

void onWsEvent(AsyncWebSocket *server, AsyncWebSocketClient *client, 
               AwsEventType type, void *arg, uint8_t *data, size_t len) {
  // Vérifications de sécurité
  if (!server || !client) {
    Serial.println("❌ ERROR: WebSocket server or client is NULL in onWsEvent!");
    return;
  }
  
  if (type == WS_EVT_CONNECT) {
    Serial.printf("WS client #%u connected (total: %d)\n", client->id(), server->count());
    
    // NOTE: On n'envoie plus l'état automatiquement à la connexion
    // Le client charge déjà l'état via /api/dmx/state et peut demander un sync_request si nécessaire
    // Cela évite les perturbations DMX lors du rechargement de page
    // (l'ancien code envoyait l'état ici, ce qui créait une race condition avec le REST API)
  }
  else if (type == WS_EVT_DISCONNECT) {
    Serial.printf("WS client #%u disconnected (remaining: %d)\n", client->id(), server->count());
    // Nettoyer si nécessaire
    yield(); // Laisser le temps au système de nettoyer
  }
  else if (type == WS_EVT_DATA) {
    AwsFrameInfo *info = (AwsFrameInfo*)arg;
    if (info->final && info->index == 0 && info->len == len) {
      // Message complet reçu
      data[len] = 0; // Null terminate
      handleWsMessage((char*)data, server);
    }
  }
}

// Initialiser le streaming moniteur 2D
void initMonitor2DStream() {
  monitor2dStream.enabled = false;
  monitor2dStream.frequency = 10;
  monitor2dStream.changedCount = 0;
  monitor2dStream.lastReducedCount = 0;
  monitor2dStream.lastFullFrameTime = 0;
  monitor2dStream.lastReducedFrameTime = 0;
  monitor2dStream.lastComparisonTime = 0;
  memset(monitor2dStream.lastValues, 0, 512);
  memset(monitor2dStream.changedChannels, 0, sizeof(monitor2dStream.changedChannels));
  memset(monitor2dStream.lastReducedChannels, 0, sizeof(monitor2dStream.lastReducedChannels));
}

// Activer/désactiver le streaming moniteur 2D
void setMonitor2DStreamEnabled(bool enabled, uint8_t frequency) {
  uint8_t oldFrequency = monitor2dStream.frequency;
  monitor2dStream.enabled = enabled;
  monitor2dStream.frequency = constrain(frequency, 1, 25);
  
  if (enabled) {
    // Réinitialiser l'état pour forcer l'envoi d'une trame complète
    monitor2dStream.lastFullFrameTime = 0;
    monitor2dStream.lastReducedFrameTime = 0;
    monitor2dStream.lastReducedCount = 0;
    monitor2dStream.changedCount = 0;
    
    // Si la fréquence a changé, réinitialiser le timer pour appliquer immédiatement
    if (oldFrequency != monitor2dStream.frequency) {
      // Forcer l'envoi immédiat en réinitialisant lastSendTime dans updateMonitor2DStream
      // On utilise une variable statique externe pour cela
    }
    
    Serial.printf("✅ Monitor 2D stream enabled at %d Hz\n", monitor2dStream.frequency);
  } else {
    Serial.println("⏸️ Monitor 2D stream disabled");
  }
}

// Envoyer une trame complète (type 0x02)
void sendMonitor2DFullFrame(AsyncWebSocket* websocket, uint8_t* dmxBuffer) {
  if (!websocket || websocket->count() == 0) return;
  
  uint8_t buffer[513];
  buffer[0] = 0x02;  // Type: Full Frame
  memcpy(&buffer[1], dmxBuffer, 512);
  
  try {
    websocket->binaryAll(buffer, 513);
    // Mémoriser les valeurs envoyées
    memcpy(monitor2dStream.lastValues, dmxBuffer, 512);
    monitor2dStream.lastFullFrameTime = millis();
    monitor2dStream.lastReducedCount = 0; // Réinitialiser la trame réduite
    DEBUG_SERIAL_LN("📡 Monitor2D: Full frame sent (513 bytes)");
  } catch (...) {
    Serial.println("⚠️ WebSocket send error (full frame)");
  }
}

// Envoyer une trame réduite (type 0x03: [0x03][n][ch1_lsb][ch1_msb][val1][ch2_lsb][ch2_msb][val2]...)
void sendMonitor2DReducedFrame(AsyncWebSocket* websocket, uint8_t* dmxBuffer) {
  if (!websocket || websocket->count() == 0 || monitor2dStream.changedCount == 0) return;
  
  // Taille: 1 byte type + 1 byte count + n * 3 bytes (2 bytes channel + 1 byte value)
  uint16_t bufferSize = 2 + monitor2dStream.changedCount * 3;
  uint8_t* buffer = new uint8_t[bufferSize];
  
  buffer[0] = 0x03;  // Type: Reduced Frame
  buffer[1] = monitor2dStream.changedCount;
  
  uint16_t idx = 2;
  for (uint8_t i = 0; i < monitor2dStream.changedCount; i++) {
    uint16_t ch = monitor2dStream.changedChannels[i];
    buffer[idx++] = ch & 0xFF;           // LSB du canal
    buffer[idx++] = (ch >> 8) & 0xFF;    // MSB du canal
    buffer[idx++] = dmxBuffer[ch];       // Valeur
  }
  
  try {
    websocket->binaryAll(buffer, bufferSize);
    // Mémoriser les canaux et valeurs envoyées
    memcpy(monitor2dStream.lastReducedChannels, monitor2dStream.changedChannels, monitor2dStream.changedCount * 2);
    monitor2dStream.lastReducedCount = monitor2dStream.changedCount;
    for (uint8_t i = 0; i < monitor2dStream.changedCount; i++) {
      uint16_t ch = monitor2dStream.changedChannels[i];
      monitor2dStream.lastValues[ch] = dmxBuffer[ch];
    }
    monitor2dStream.lastReducedFrameTime = millis();
    Serial.printf("📡 Monitor2D: Reduced frame sent (%d bytes, %d channels)\n", (int)bufferSize, (int)monitor2dStream.changedCount);
  } catch (...) {
    Serial.println("⚠️ WebSocket send error (reduced frame)");
  }
  
  delete[] buffer;
}

// Envoyer une trame de rafraîchissement (type 0x04: [0x04][val1][val2]...)
void sendMonitor2DRefreshFrame(AsyncWebSocket* websocket, uint8_t* dmxBuffer) {
  if (!websocket || websocket->count() == 0 || monitor2dStream.lastReducedCount == 0) return;
  
  // Taille: 1 byte type + n bytes (valeurs)
  uint16_t bufferSize = 1 + monitor2dStream.lastReducedCount;
  uint8_t* buffer = new uint8_t[bufferSize];
  
  buffer[0] = 0x04;  // Type: Refresh Frame
  
  for (uint8_t i = 0; i < monitor2dStream.lastReducedCount; i++) {
    uint16_t ch = monitor2dStream.lastReducedChannels[i];
    buffer[i + 1] = dmxBuffer[ch];
  }
  
  try {
    websocket->binaryAll(buffer, bufferSize);
    // Mettre à jour les valeurs mémorisées
    for (uint8_t i = 0; i < monitor2dStream.lastReducedCount; i++) {
      uint16_t ch = monitor2dStream.lastReducedChannels[i];
      monitor2dStream.lastValues[ch] = dmxBuffer[ch];
    }
    Serial.printf("📡 Monitor2D: Refresh frame sent (%d bytes, %d channels)\n", (int)bufferSize, (int)monitor2dStream.lastReducedCount);
  } catch (...) {
    Serial.println("⚠️ WebSocket send error (refresh frame)");
  }
  
  delete[] buffer;
}

// Mettre à jour le streaming moniteur 2D
void updateMonitor2DStream() {
  if (!monitor2dStream.enabled || !ws || ws->count() == 0) return;
  
  uint32_t currentTime = millis();
  uint32_t interval = 1000 / monitor2dStream.frequency; // Intervalle en ms
  
  // Vérifier si on doit envoyer une trame maintenant
  static uint32_t lastSendTime = 0;
  static uint8_t lastFrequency = 0;
  
  // Si la fréquence a changé, réinitialiser le timer pour appliquer immédiatement
  if (lastFrequency != monitor2dStream.frequency) {
    lastSendTime = 0; // Forcer l'envoi immédiat
    lastFrequency = monitor2dStream.frequency;
  }
  
  if (currentTime - lastSendTime < interval) return;
  lastSendTime = currentTime;
  
  // Détecter les canaux modifiés
  monitor2dStream.changedCount = 0;
  for (uint16_t i = 0; i < 512; i++) {
    if (dmxOutputBuffer[i] != monitor2dStream.lastValues[i]) {
      monitor2dStream.changedChannels[monitor2dStream.changedCount++] = i;
      // Limite de sécurité (ne devrait jamais arriver)
      if (monitor2dStream.changedCount >= 512) break;
    }
  }
  
  // Si c'est la première trame après activation, envoyer une trame complète
  if (monitor2dStream.lastFullFrameTime == 0) {
    sendMonitor2DFullFrame(ws, dmxOutputBuffer);
    return;
  }
  
  // Vérifier s'il y a des canaux modifiés qui ne sont pas dans la dernière trame réduite
  bool needsReducedFrame = false;
  for (uint8_t i = 0; i < monitor2dStream.changedCount; i++) {
    uint16_t ch = monitor2dStream.changedChannels[i];
    bool found = false;
    for (uint8_t j = 0; j < monitor2dStream.lastReducedCount; j++) {
      if (monitor2dStream.lastReducedChannels[j] == ch) {
        found = true;
        break;
      }
    }
    if (!found) {
      needsReducedFrame = true;
      break;
    }
  }
  
  if (needsReducedFrame) {
    sendMonitor2DReducedFrame(ws, dmxOutputBuffer);
    return;
  }
  
  // Comparaison périodique (toutes les secondes) pour nettoyer les canaux qui n'ont plus changé
  if (currentTime - monitor2dStream.lastComparisonTime >= 1000) {
    monitor2dStream.lastComparisonTime = currentTime;
    
    // Vérifier si des canaux de la dernière trame réduite n'ont plus changé
    uint8_t stillChangedCount = 0;
    uint16_t stillChangedChannels[512];
    
    for (uint8_t i = 0; i < monitor2dStream.lastReducedCount; i++) {
      uint16_t ch = monitor2dStream.lastReducedChannels[i];
      if (dmxOutputBuffer[ch] != monitor2dStream.lastValues[ch]) {
        stillChangedChannels[stillChangedCount++] = ch;
      }
    }
    
    // Si le nombre de canaux a changé, renvoyer une trame réduite
    if (stillChangedCount != monitor2dStream.lastReducedCount) {
      monitor2dStream.changedCount = stillChangedCount;
      memcpy(monitor2dStream.changedChannels, stillChangedChannels, stillChangedCount * 2);
      sendMonitor2DReducedFrame(ws, dmxOutputBuffer);
      return;
    }
  }
  
  // Sinon, envoyer une trame de rafraîchissement seulement s'il y a des canaux à rafraîchir
  // et si au moins un canal de la dernière trame réduite a changé
  if (monitor2dStream.lastReducedCount > 0) {
    // Vérifier si au moins un canal de la dernière trame réduite a changé
    bool hasChanged = false;
    for (uint8_t i = 0; i < monitor2dStream.lastReducedCount; i++) {
      uint16_t ch = monitor2dStream.lastReducedChannels[i];
      if (dmxOutputBuffer[ch] != monitor2dStream.lastValues[ch]) {
        hasChanged = true;
        break;
      }
    }
    
    if (hasChanged) {
      sendMonitor2DRefreshFrame(ws, dmxOutputBuffer);
    }
  }
}

