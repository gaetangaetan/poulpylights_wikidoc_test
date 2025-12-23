#ifndef DMX_MANAGER_H
#define DMX_MANAGER_H

#include <Arduino.h>

// Variables DMX
extern uint8_t myDMX[513];          // Buffer DMX (1-indexé) - LED Tubes
extern uint8_t lastDMXValues[512];  // Dernières valeurs pour détection changement
extern bool webDMXControlEnabled;   // Contrôle via interface web activé (obsolète, gardé pour compat)
extern bool dmxInputInitialized;    // Flag indiquant si DMX Input est initialisé

// Enum pour déterminer quelle page web contrôle actuellement
enum WebControlSource {
  SOURCE_NONE = 0,      // Aucune source web active
  SOURCE_LED_TUBES = 1, // Page LED Tubes active
  SOURCE_DMX_CONSOLE = 2 // Page DMX Console active
};

extern WebControlSource activeWebSource;

// Fonctions de gestion DMX
void initDMXInput();
void initDMXOutput();
void initLockedChannels();
bool checkDMXDataChanged();
void applyLockedChannels(uint8_t* buffer, int length);
void sendDMXFrame(uint8_t* data, int length);
void sendWebDataAsDMX();
uint8_t myDMXRead(uint16_t channel);

#endif

