#ifndef DEBUG_H
#define DEBUG_H

#include <Arduino.h>

// Flag global pour activer/désactiver Serial debug
extern bool g_serialDebugEnabled;

// Macro pour debug Serial conditionnel
// Utilisation : DEBUG_SERIAL("Message: %d", value);
#define DEBUG_SERIAL(...) \
  do { \
    if (g_serialDebugEnabled) { \
      Serial.printf(__VA_ARGS__); \
    } \
  } while(0)

// Macro pour debug Serial avec println
#define DEBUG_SERIAL_LN(...) \
  do { \
    if (g_serialDebugEnabled) { \
      Serial.println(__VA_ARGS__); \
    } \
  } while(0)

// Fonctions de gestion EEPROM
void loadSerialDebugFromEEPROM();
void saveSerialDebugToEEPROM(bool enabled);

#endif // DEBUG_H

