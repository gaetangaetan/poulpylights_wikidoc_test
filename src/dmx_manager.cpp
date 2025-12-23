#include "dmx_manager.h"
#include "config.h"
#include <dmx.h>

// Variables DMX
uint8_t myDMX[513] = {0};
uint8_t lastDMXValues[512] = {0};
bool webDMXControlEnabled = false; // Obsolète, gardé pour compat
bool dmxInputInitialized = false;
WebControlSource activeWebSource = SOURCE_NONE; // Source active par défaut

// Locked Channels (initialisé à -1 = non locked)
int16_t g_lockedChannels[512];

// Fonction pour initialiser les locked channels à -1
void initLockedChannels() {
  for (int i = 0; i < 512; i++) {
    g_lockedChannels[i] = -1;
  }
}

// Initialisation entrée DMX
void initDMXInput() {
  Serial.println("Initialisation DMX Input...");
  pinMode(DMX_DIR_PIN, OUTPUT);
  digitalWrite(DMX_DIR_PIN, LOW); // Mode réception
  delay(100); // Attendre stabilisation
  
  Serial.println("Appel DMX::Initialize()...");
  DMX::Initialize();
  delay(100); // Attendre initialisation
  
  dmxInputInitialized = true;
  Serial.println("DMX Input initialisé (pin 18)");
}

// Initialisation sortie DMX
void initDMXOutput() {
  pinMode(DMX_DIR_PIN, OUTPUT);
  digitalWrite(DMX_DIR_PIN, HIGH); // Mode émission
  
  // IMPORTANT: Ne pas initialiser Serial2 si DMX::Initialize() a déjà été appelé
  // car ils utilisent tous deux UART2
  // Pour l'instant, on utilise uniquement la méthode manuelle avec Serial2
  
  // Configuration Serial2 pour DMX
  // DMX: 250000 baud, 8N2 (8 bits, no parity, 2 stop bits)
  Serial2.begin(250000, SERIAL_8N2, -1, 17); // RX non utilisé, TX sur pin 17
  Serial.println("DMX Output initialisé (pin 17)");
}

// Vérification changement données DMX
bool checkDMXDataChanged() {
  bool hasChanged = false;
  
  for (int i = 1; i <= DMX_CHANNELS; i++) {
    uint8_t newValue = myDMXRead(i);
    if (abs(lastDMXValues[i-1] - newValue) > CHANGE_THRESHOLD) {
      hasChanged = true;
    }
    lastDMXValues[i-1] = newValue;
  }
  
  return hasChanged;
}

// Application des locked channels sur le buffer DMX
// Remplace les valeurs du buffer par les valeurs locked si définies
void applyLockedChannels(uint8_t* buffer, int length) {
  if (!buffer || length <= 0) {
    return;
  }
  
  int maxChannel = (length > 512) ? 512 : length;
  for (int i = 0; i < maxChannel; i++) {
    if (g_lockedChannels[i] != -1) {
      buffer[i] = (uint8_t)g_lockedChannels[i];
    }
  }
}

// Envoi d'une trame DMX complète
void sendDMXFrame(uint8_t* data, int length) {
  if (!data || length <= 0 || length > DMX_CHANNELS) {
    return;
  }
  
  // Appliquer les locked channels AVANT l'envoi
  applyLockedChannels(data, length);
  
  // Mettre direction en émission
  digitalWrite(DMX_DIR_PIN, HIGH);
  
  // 1. BREAK (88μs minimum)
  Serial2.end();
  pinMode(17, OUTPUT);
  digitalWrite(17, LOW);
  delayMicroseconds(100);
  
  // 2. MAB (Mark After Break, 8μs minimum)
  digitalWrite(17, HIGH);
  delayMicroseconds(12);
  
  // Réinitialiser Serial2
  Serial2.begin(250000, SERIAL_8N2, -1, 17);
  
  // 3. Start Code (0x00 pour DMX standard)
  Serial2.write(0x00);
  
  // 4. Données DMX (1 à 512 canaux)
  Serial2.write(data, length);
  Serial2.flush();
}

// Envoi des données web vers sortie DMX
void sendWebDataAsDMX() {
  if (!webDMXControlEnabled) {
    return;
  }
  
  // Créer buffer temporaire (base 0)
  uint8_t dmxBuffer[DMX_CHANNELS];
  
  // Copier myDMX[1-512] vers dmxBuffer[0-511]
  for (int i = 0; i < DMX_CHANNELS; i++) {
    dmxBuffer[i] = myDMX[i + 1];
  }
  
  sendDMXFrame(dmxBuffer, DMX_CHANNELS);
}

// Lecture abstraite DMX (web ou DMX::Read)
uint8_t myDMXRead(uint16_t channel) {
  if (channel < 1 || channel > DMX_CHANNELS) {
    return 0;
  }
  
  // En mode 0 (DMX->ESPNOW), TOUJOURS lire depuis le hardware DMX
  extern uint8_t currentMode;
  if (currentMode == MODE_DMX_TO_ESPNOW) {
    if (dmxInputInitialized) {
      return DMX::Read(channel);
    } else {
      return 0;
    }
  }
  
  // Pour les autres modes, utiliser la logique normale
  if (webDMXControlEnabled) {
    // Lire depuis buffer web
    return myDMX[channel];
  } else if (dmxInputInitialized) {
    // Lire depuis DMX hardware seulement si initialisé
    return DMX::Read(channel);
  } else {
    // DMX pas encore initialisé, retourner 0
    return 0;
  }
}

