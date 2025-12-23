#ifndef MODE_HANDLERS_H
#define MODE_HANDLERS_H

#include <Arduino.h>

// Gestionnaires pour chaque mode
void handleMode0_DMXtoESPNOW();
void handleMode1_WebWiFitoDMX();
void handleMode2_WebWiFitoDMXESPNOW();
void handleMode3_WebAPtoDMX();
void handleMode4_WebAPtoDMXESPNOW();
void handleMode5_ArtNettoDMX();
void handleMode6_ArtNettoDMXESPNOW();

// Fonctions communes
void sendDMXvalues(); // Ancienne fonction (LED Tubes)
void sendDMXUniverseViaESPNOW(); // Envoi unifié dmxUniverse via ESP-NOW
void sendDMXUniverseViaESPNOW(uint8_t* buffer, bool applyOffset = true); // Envoi avec buffer personnalisé (pour flash overlays)
void sendArtNetValuesViaESPNOW();

#endif

