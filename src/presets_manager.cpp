#include "presets_manager.h"
#include "dmx_manager.h"
#include "config.h"
#include <LittleFS.h>
#include <ArduinoJson.h>

// Sauvegarder un preset dans LittleFS (format JSON)
bool savePresetToLittleFS(int presetId, const String& name) {
  if (presetId < 0 || presetId >= MAX_PRESETS) {
    Serial.printf("Erreur: Preset ID %d hors limites (0-%d)\n", presetId, MAX_PRESETS - 1);
    return false;
  }
  
  // Créer le dossier /presets s'il n'existe pas
  if (!LittleFS.exists("/presets")) {
    LittleFS.mkdir("/presets");
    Serial.println("Dossier /presets créé");
  }
  
  // Nom du fichier
  String filename = "/presets/preset_" + String(presetId) + ".json";
  
  Serial.printf("Sauvegarde preset %d dans %s...\n", presetId, filename.c_str());
  
  // Créer le document JSON
  DynamicJsonDocument doc(12288); // 12KB pour 512 canaux + overhead JSON
  
  // Métadonnées
  doc["id"] = presetId;
  doc["name"] = name.isEmpty() ? ("Preset " + String(presetId + 1)) : name;
  doc["timestamp"] = millis(); // Timestamp relatif (depuis démarrage)
  doc["version"] = VERSION;
  
  // Sauvegarder les 512 canaux DMX
  JsonArray channels = doc.createNestedArray("channels");
  for (int i = 1; i <= DMX_CHANNELS; i++) {
    channels.add(myDMX[i]);
  }
  
  // Ouvrir le fichier en écriture
  File file = LittleFS.open(filename, "w");
  if (!file) {
    Serial.printf("Erreur: Impossible d'ouvrir %s en écriture\n", filename.c_str());
    return false;
  }
  
  // Écrire le JSON dans le fichier
  size_t bytesWritten = serializeJson(doc, file);
  if (bytesWritten == 0) {
    Serial.println("Erreur: Échec de la sérialisation JSON");
    file.close();
    return false;
  }
  
  file.close();
  
  Serial.printf("Preset %d sauvegardé : %d bytes (JSON sur disque), %d bytes (RAM utilisée)\n", 
                presetId, bytesWritten, doc.memoryUsage());
  return true;
}

// Charger un preset depuis LittleFS
bool loadPresetFromLittleFS(int presetId) {
  if (presetId < 0 || presetId >= MAX_PRESETS) {
    Serial.printf("Erreur: Preset ID %d hors limites (0-%d)\n", presetId, MAX_PRESETS - 1);
    return false;
  }
  
  // Nom du fichier
  String filename = "/presets/preset_" + String(presetId) + ".json";
  
  Serial.printf("Chargement preset %d depuis %s...\n", presetId, filename.c_str());
  
  // Vérifier que le fichier existe
  if (!LittleFS.exists(filename)) {
    Serial.printf("Erreur: Le fichier %s n'existe pas\n", filename.c_str());
    return false;
  }
  
  // Ouvrir le fichier en lecture
  File file = LittleFS.open(filename, "r");
  if (!file) {
    Serial.printf("Erreur: Impossible d'ouvrir %s en lecture\n", filename.c_str());
    return false;
  }
  
  // Parser le JSON
  DynamicJsonDocument doc(12288); // 12KB pour parser 512 canaux + overhead
  DeserializationError error = deserializeJson(doc, file);
  file.close();
  
  if (error) {
    Serial.printf("Erreur: Échec du parsing JSON: %s\n", error.c_str());
    return false;
  }
  
  // Vérifier que les données sont valides
  if (!doc.containsKey("channels") || !doc["channels"].is<JsonArray>()) {
    Serial.println("Erreur: Format JSON invalide (pas de tableau 'channels')");
    return false;
  }
  
  JsonArray channels = doc["channels"];
  
  // Charger les canaux DMX
  int channelCount = min((int)channels.size(), DMX_CHANNELS);
  for (int i = 0; i < channelCount; i++) {
    myDMX[i + 1] = channels[i]; // myDMX est 1-indexé
  }
  
  // Afficher les métadonnées
  String presetName = doc["name"] | "Unknown";
  Serial.printf("Preset %d chargé: '%s' (%d canaux)\n", presetId, presetName.c_str(), channelCount);
  
  return true;
}

// Vérifier si un preset existe
bool presetExists(int presetId) {
  if (presetId < 0 || presetId >= MAX_PRESETS) {
    return false;
  }
  
  String filename = "/presets/preset_" + String(presetId) + ".json";
  return LittleFS.exists(filename);
}

// Obtenir le nom d'un preset
String getPresetName(int presetId) {
  if (!presetExists(presetId)) {
    return "";
  }
  
  String filename = "/presets/preset_" + String(presetId) + ".json";
  File file = LittleFS.open(filename, "r");
  if (!file) {
    return "";
  }
  
  DynamicJsonDocument doc(1024); // Juste pour lire les métadonnées
  DeserializationError error = deserializeJson(doc, file);
  file.close();
  
  if (error) {
    return "";
  }
  
  return doc["name"] | "";
}

