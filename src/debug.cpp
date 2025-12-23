#include "debug.h"
#include "config.h"
#include <EEPROM.h>

// Flag global pour Serial debug
bool g_serialDebugEnabled = false;

void loadSerialDebugFromEEPROM() {
  // Lire l'état depuis EEPROM
  uint8_t savedState = EEPROM.read(EEPROM_DEBUG_SERIAL);
  g_serialDebugEnabled = (savedState == 1);
  
  // Si jamais initialisé, valeur par défaut = false
  if (savedState > 1) {
    g_serialDebugEnabled = false;
    saveSerialDebugToEEPROM(false);
  }
  
  Serial.printf("🔧 Serial Debug: %s (chargé depuis EEPROM)\n", 
                 g_serialDebugEnabled ? "activé" : "désactivé");
}

void saveSerialDebugToEEPROM(bool enabled) {
  g_serialDebugEnabled = enabled;
  EEPROM.write(EEPROM_DEBUG_SERIAL, enabled ? 1 : 0);
  EEPROM.commit();
  Serial.printf("🔧 Serial Debug: %s (sauvegardé en EEPROM)\n", 
                 enabled ? "activé" : "désactivé");
}

