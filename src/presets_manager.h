#ifndef PRESETS_MANAGER_H
#define PRESETS_MANAGER_H

#include <Arduino.h>

// Nombre de presets disponibles
#define MAX_PRESETS 10

// Fonctions de gestion des presets
bool savePresetToLittleFS(int presetId, const String& name = "");
bool loadPresetFromLittleFS(int presetId);
bool presetExists(int presetId);
String getPresetName(int presetId);

#endif // PRESETS_MANAGER_H

