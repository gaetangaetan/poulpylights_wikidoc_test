#ifndef MODES_H
#define MODES_H

#include <Arduino.h>

// Structure de configuration pour chaque mode
struct ModeConfig {
  const char* name;
  bool needsESPNOW;
  bool needsDMXInput;
  bool needsDMXOutput;
  bool needsWebInterface;
  bool needsWiFiLocal;
  bool needsAP;
  bool needsArtNet;
  const char* apName;
};

// Tableau de configuration des modes
extern const ModeConfig MODES[];

// Variable du mode actuel
extern uint8_t currentMode;

// Fonctions de gestion des modes
uint8_t readModeFromSwitches();
void checkModeChange();
void initializeMode(uint8_t mode);

#endif

