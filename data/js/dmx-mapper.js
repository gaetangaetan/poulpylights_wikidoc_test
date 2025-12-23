// DMX Mapper pour gérer le mapping fixtures -> canaux DMX
import { store } from './store.js';

export class DMXMapper {
  constructor(api) {
    this.api = api;
    this.fixtureDefsCache = new Map(); // name -> definition
  }
  
  // Génère une définition de fixture générique à N canaux
  generateGenericFixtureDefinition(channelCount) {
    const channels = [];
    for (let i = 1; i <= channelCount; i++) {
      channels.push({
        index: i,
        name: `ch${i}`,
        type: 'generic',
        color: 'gray',
        default: 0
      });
    }
    
    return {
      name: `Generic-${channelCount}`,
      manufacturer: 'Generic',
      channels: channels,
      channelCount: channelCount
    };
  }
  
  // Retourne les canaux utilisés par une fixture
  async getFixtureChannels(fixtureId) {
    const fx = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fx) return [];
    
    // CORRECTION BUG : Ignorer les Virtual Dimmers (pas de canaux DMX physiques)
    if (fx.type === 'virtualDimmer') {
      return [];
    }
    
    // Normaliser le nom du type en minuscules pour correspondre aux fichiers
    const typeKey = fx.type.toLowerCase();
    
    // Charger définition si pas en cache
    if (!this.fixtureDefsCache.has(typeKey)) {
      // Vérifier si c'est une fixture générique (pattern: generic-N)
      const genericMatch = typeKey.match(/^generic-(\d+)$/);
      if (genericMatch) {
        // Générer la définition dynamiquement
        const channelCount = parseInt(genericMatch[1]);
        const def = this.generateGenericFixtureDefinition(channelCount);
        this.fixtureDefsCache.set(typeKey, def);
      } else {
        // Charger depuis un fichier
        const def = await this.api.loadFixtureDefinition(typeKey);
        if (def) {
          this.fixtureDefsCache.set(typeKey, def);
        }
      }
    }
    
    const type = this.fixtureDefsCache.get(typeKey);
    if (!type) return [];
    
    // Mapper les canaux
    return type.channels.map((ch, idx) => ({
      ...ch,
      dmxChannel: fx.startAddress + idx,
      fixtureId: fx.id,
      fixtureName: fx.name
    }));
  }
  
  // Retourne tous les canaux assignés (pour vue Fixtures)
  async getAllAssignedChannels() {
    const channels = [];
    for (const fx of store.setup.fixtures) {
      const fxChannels = await this.getFixtureChannels(fx.id);
      channels.push(...fxChannels);
    }
    return channels.sort((a, b) => a.dmxChannel - b.dmxChannel);
  }
  
  // Retourne une fixture definition
  getFixtureDefinition(typeName) {
    return this.fixtureDefsCache.get(typeName);
  }
  
  // Met à jour les canaux DMX d'une fixture (avec application des VDs)
  async updateFixture(fixture) {
    if (!fixture || !fixture.params) return;
    
    // Charger la définition si nécessaire
    const typeKey = fixture.type.toLowerCase();
    if (!this.fixtureDefsCache.has(typeKey)) {
      // Vérifier si c'est une fixture générique (pattern: generic-N)
      const genericMatch = typeKey.match(/^generic-(\d+)$/);
      if (genericMatch) {
        // Générer la définition dynamiquement
        const channelCount = parseInt(genericMatch[1]);
        const def = this.generateGenericFixtureDefinition(channelCount);
        this.fixtureDefsCache.set(typeKey, def);
      } else {
        // Charger depuis un fichier
        const def = await this.api.loadFixtureDefinition(typeKey);
        if (def) {
          this.fixtureDefsCache.set(typeKey, def);
        }
      }
    }
    
    const typeDef = this.fixtureDefsCache.get(typeKey);
    if (!typeDef || !typeDef.channels) return;
    
    // Pour chaque paramètre, calculer la valeur finale et l'appliquer au DMX
    typeDef.channels.forEach((channelDef, idx) => {
      const paramName = channelDef.name;
      const baseValue = fixture.params[paramName] || 0;
      
      // NOUVELLE ARCHITECTURE: Envoyer la valeur LOGIQUE (sans virtual dimmers)
      // Les virtual dimmers seront appliqués côté serveur (ESP32)
      const dmxChannel = fixture.startAddress + idx;
      // Stocker la valeur LOGIQUE dans store.dmx (pour l'affichage des faders)
      // MAIS : Ne pas mettre à jour si le streaming moniteur 2D est actif (évite le flash)
      // Le streaming mettra à jour store.dmx avec les valeurs finales
      if (!store.monitor2d || store.monitor2d.mode === 'off') {
      store.dmx[dmxChannel - 1] = baseValue;
      }
      
      // Envoyer la valeur LOGIQUE (sans VD)
      if (window.dmxApp && window.dmxApp.deltaManager) {
        window.dmxApp.deltaManager.pendingDeltas.set(dmxChannel, baseValue);
      }
    });
  }
  
  /**
   * Applique un paramètre spécifique d'une fixture avec fade optionnel
   * @param {Object} fixture - L'objet fixture
   * @param {String} paramName - Nom du paramètre (ex: 'dimmer', 'red', 'ch1')
   * @param {Number} value - Valeur 0-255
   * @param {Number} fadeTime - Temps de fade en ms (0 = instantané)
   */
  async applyFixtureParam(fixture, paramName, value, fadeTime = 0) {
    if (!fixture) return;
    
    // Charger la définition si nécessaire
    const typeKey = fixture.type.toLowerCase();
    if (!this.fixtureDefsCache.has(typeKey)) {
      const genericMatch = typeKey.match(/^generic-(\d+)$/);
      if (genericMatch) {
        const channelCount = parseInt(genericMatch[1]);
        const def = this.generateGenericFixtureDefinition(channelCount);
        this.fixtureDefsCache.set(typeKey, def);
      } else {
        const def = await this.api.loadFixtureDefinition(typeKey);
        if (def) {
          this.fixtureDefsCache.set(typeKey, def);
        }
      }
    }
    
    const typeDef = this.fixtureDefsCache.get(typeKey);
    if (!typeDef || !typeDef.channels) return;
    
    // Trouver le canal correspondant au paramètre
    const channelIndex = typeDef.channels.findIndex(ch => ch.name === paramName);
    if (channelIndex === -1) return;
    
    // Mettre à jour le paramètre dans la fixture
    if (!fixture.params) fixture.params = {};
    fixture.params[paramName] = value;
    
    // NOUVELLE ARCHITECTURE: Envoyer la valeur LOGIQUE (sans virtual dimmers)
    // Les virtual dimmers seront appliqués côté serveur (ESP32)
    let finalValue = value;  // Valeur logique, pas de VD appliqué
    
    const dmxChannel = fixture.startAddress + channelIndex;
    
    // Vérifier si le canal est verrouillé manuellement - si oui, ignorer
    if (store.channelLocks[dmxChannel - 1]) {
      return; // Ne pas appliquer la valeur si le canal est verrouillé
    }
    
    // Stocker la valeur LOGIQUE
    // MAIS : Ne pas mettre à jour si le streaming moniteur 2D est actif (évite le flash)
    // Le streaming mettra à jour store.dmx avec les valeurs finales
    if (!store.monitor2d || store.monitor2d.mode === 'off') {
    store.dmx[dmxChannel - 1] = value;
    }
    
    // Envoyer avec fade si nécessaire
    if (fadeTime > 0 && this.api.ws && this.api.ws.readyState === WebSocket.OPEN) {
      // Envoyer avec fade via WebSocket
      this.api.ws.send(JSON.stringify({
        type: 'set_channel_fade',
        channel: dmxChannel,
        value: finalValue,
        fadeTime: fadeTime
      }));
    } else {
      // Application instantanée via deltaManager
      if (window.dmxApp && window.dmxApp.deltaManager) {
        window.dmxApp.deltaManager.pendingDeltas.set(dmxChannel, finalValue);
      }
    }
  }
}

