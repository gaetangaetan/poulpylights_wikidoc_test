// Delta Manager pour batching des changements DMX
import { store } from './store.js';

export class DeltaManager {
  constructor(api) {
    this.api = api;
    this.pendingDeltas = new Map(); // ch → val
    this.batchInterval = 25; // 25ms = 40 Hz max
    this.batchTimer = null;
    
    // Flag pour ignorer les envois DMX pendant l'initialisation
    // Évite les perturbations DMX lors du rechargement de page
    this.initializing = true;
    setTimeout(() => {
      this.initializing = false;
      console.log('✅ DeltaManager: période d\'initialisation terminée, envois DMX actifs');
    }, 1000); // 1 seconde de protection au démarrage
    
    this.startBatching();
  }
  
  // Retrouver la fixture et le paramètre d'un canal DMX
  findFixtureAndParam(channel) {
    for (const fixture of store.setup.fixtures) {
      const startAddr = fixture.startAddress;
      const endAddr = startAddr + fixture.channelCount - 1;
      
      if (channel >= startAddr && channel <= endAddr) {
        const offset = channel - startAddr;
        
        // Trouver le paramètre correspondant
        const fixtureType = store.fixtureTypes.find(ft => 
          ft.name.toLowerCase() === fixture.type.toLowerCase()
        );
        
        if (fixtureType && fixtureType.channels && fixtureType.channels[offset]) {
          const param = fixtureType.channels[offset].name;
          return { fixture, param };
        }
      }
    }
    
    return null;
  }
  
  setChannel(ch, val, skipLinkPropagation = false, isUserAction = false) {
    // Si le canal est verrouillé et que ce n'est pas une action utilisateur, ignorer
    if (store.channelLocks[ch - 1] && !isUserAction) {
      return;
    }
    
    // Appliquer les links si applicable (sauf si on vient déjà d'un link)
    if (!skipLinkPropagation) {
      const result = this.findFixtureAndParam(ch);
      if (result && window.dmxApp && window.dmxApp.linksManager) {
        const { fixture, param } = result;
        
        // Mettre à jour le paramètre dans la fixture (valeur LOGIQUE)
        if (!fixture.params) fixture.params = {};
        fixture.params[param] = val;
        
        // Mettre à jour store.dmx avec la valeur logique aussi
        // MAIS : Ne pas mettre à jour si le streaming moniteur 2D est actif (évite le flash)
        // Le streaming mettra à jour store.dmx avec les valeurs finales
        if (!store.monitor2d || store.monitor2d.mode === 'off') {
        store.dmx[ch - 1] = val;
        }
        
        // Appliquer aux autres fixtures du link
        window.dmxApp.linksManager.applyLinkChange(fixture.id, param, val);
        
        // NOUVELLE ARCHITECTURE: Envoyer la valeur LOGIQUE (sans virtual dimmers)
        // Les virtual dimmers seront appliqués côté serveur (ESP32)
          this.pendingDeltas.set(ch, val);
      } else {
        // Canal DMX sans fixture associée, envoyer directement
        // MAIS : Ne pas mettre à jour si le streaming moniteur 2D est actif (évite le flash)
        if (!store.monitor2d || store.monitor2d.mode === 'off') {
        store.dmx[ch - 1] = val;
        }
        this.pendingDeltas.set(ch, val);
      }
    } else {
      // Mode skip (vient d'un link)
      // MAIS : Ne pas mettre à jour si le streaming moniteur 2D est actif (évite le flash)
      if (!store.monitor2d || store.monitor2d.mode === 'off') {
      store.dmx[ch - 1] = val;
      }
      
      // NOUVELLE ARCHITECTURE: Envoyer la valeur LOGIQUE (sans virtual dimmers)
      // Les virtual dimmers seront appliqués côté serveur (ESP32)
      const result = this.findFixtureAndParam(ch);
      if (result) {
        const { fixture, param } = result;
        const finalValue = val;  // Valeur logique, pas de VD appliqué
        this.pendingDeltas.set(ch, finalValue);
      } else {
        this.pendingDeltas.set(ch, val);
      }
    }
  }
  
  startBatching() {
    this.batchTimer = setInterval(() => {
      if (this.pendingDeltas.size === 0) return;
      
      // Ignorer les envois pendant la période d'initialisation
      // pour éviter les perturbations DMX au rechargement de page
      if (this.initializing) {
        this.pendingDeltas.clear();
        return;
      }
      
      // Envoyer le batch (toujours, peu importe le mode)
      if (this.api.ws && this.api.ws.readyState === WebSocket.OPEN) {
        const deltas = Array.from(this.pendingDeltas, ([ch, val]) => ({ch, val}));
        
        this.api.ws.send(JSON.stringify({
          type: 'batch',
          deltas: deltas
        }));
        
        // console.log('Batch sent:', deltas.length, 'channels');
      }
      
      this.pendingDeltas.clear();
    }, this.batchInterval);
  }
  
  stop() {
    if (this.batchTimer) {
      clearInterval(this.batchTimer);
      this.batchTimer = null;
    }
  }
}

