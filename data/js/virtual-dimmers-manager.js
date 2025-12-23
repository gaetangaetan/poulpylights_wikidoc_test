// Gestionnaire des Virtual Dimmers
import { store } from './store.js';
import { debug } from './debug.js';

export class VirtualDimmersManager {
  constructor(api) {
    this.api = api;
    this.currentEditingVdId = null;
  }
  
  // Créer un nouveau virtual dimmer
  async createVirtualDimmer(name) {
    const vdId = 'vd_' + Date.now();
    const newVd = {
      id: vdId,
      name: name || `VD ${store.virtualDimmers.length + 1}`,
      value: 255,
      targets: []
    };
    
    store.virtualDimmers.push(newVd);
    await this.saveVirtualDimmers();
    
    debug.info('✅ Virtual Dimmer créé:', vdId);
    return vdId;
  }
  
  // Afficher le modal pour ajouter un VD
  showAddModal() {
    const name = prompt('Nom du Virtual Dimmer:', `VD ${store.virtualDimmers.length + 1}`);
    if (name !== null) {
      this.createVirtualDimmer(name).then(() => {
        if (window.dmxApp && window.dmxApp.renderVirtualDimmers) {
          window.dmxApp.renderVirtualDimmers();
        }
      });
    }
  }
  
  // Ajouter une cible (fixture param ou autre VD)
  async addTarget(vdId, target) {
    const vd = store.setup.fixtures.find(f => f.id === vdId && f.type === 'virtualDimmer');
    if (!vd) {
      console.error('Virtual Dimmer not found:', vdId);
      return;
    }
    
    if (!vd.vdTargets) vd.vdTargets = [];
    
    // Vérifier si la cible n'existe pas déjà
    const exists = vd.vdTargets.some(t => {
      if (t.type === 'fixture') {
        return t.fixtureId === target.fixtureId && t.param === target.param;
      } else {
        return t.virtualDimmerId === target.virtualDimmerId;
      }
    });
    
    if (exists) {
      debug.verbose('Cible déjà présente');
      return;
    }
    
    vd.vdTargets.push(target);
    await this.api.saveSetup();  // Sauvegarder le setup car les VDs sont dedans
    
    debug.info('✅ Cible ajoutée au VD:', target);
  }
  
  // Retirer une cible
  async removeTarget(vdId, target) {
    const vd = store.setup.fixtures.find(f => f.id === vdId && f.type === 'virtualDimmer');
    if (!vd || !vd.vdTargets) {
      console.error('Virtual Dimmer not found:', vdId);
      return;
    }
    
    vd.vdTargets = vd.vdTargets.filter(t => {
      if (t.type === 'fixture') {
        return !(t.fixtureId === target.fixtureId && t.param === target.param);
      } else {
        return t.virtualDimmerId !== target.virtualDimmerId;
      }
    });
    
    await this.api.saveSetup();
    debug.info('✅ Cible retirée du VD');
  }
  
  // Définir la valeur d'un VD
  async setVirtualDimmerValue(vdId, value) {
    const vd = store.setup.fixtures.find(f => f.id === vdId && f.type === 'virtualDimmer');
    if (!vd) {
      console.error('Virtual Dimmer not found:', vdId);
      return;
    }
    
    const oldValue = vd.params?.dimmer ?? 255;
    if (!vd.params) vd.params = {};
    vd.params.dimmer = Math.max(0, Math.min(255, value));
    
    debug.verbose(`🎚️ setVirtualDimmerValue(${vd.name}): ${oldValue} → ${vd.params.dimmer}`);
    
    // Forcer le recalcul et l'envoi des valeurs DMX de toutes les fixtures affectées
    // SANS modifier les valeurs logiques (fixture.params)
    await this.resendAffectedFixtures(vdId);
    
    // Pas besoin de sauvegarder à chaque changement (trop fréquent)
    // La sauvegarde se fera lors de la capture de scène
  }
  
  // Envoyer la mise à jour d'un virtual dimmer au serveur
  // Le serveur appliquera automatiquement les VD sur tous les canaux affectés
  sendVirtualDimmerUpdate(vdId, value) {
    if (!this.api || !this.api.ws || this.api.ws.readyState !== WebSocket.OPEN) {
      debug.verbose('⚠️ WebSocket not ready, cannot send virtual dimmer update');
      return;
    }
    
    this.api.ws.send(JSON.stringify({
      type: 'update_virtual_dimmer',
      id: vdId,
      value: value
    }));
    
    debug.verbose(`📤 Sent update_virtual_dimmer: ${vdId} = ${value}`);
  }
  
  // Renvoyer les valeurs DMX des fixtures affectées par un VD
  // NOUVELLE ARCHITECTURE: Envoyer simplement update_virtual_dimmer au serveur
  // Le serveur appliquera automatiquement les VD sur tous les canaux affectés
  async resendAffectedFixtures(vdId) {
    const vd = store.setup.fixtures.find(f => f.id === vdId && f.type === 'virtualDimmer');
    if (!vd) return;
    
    const vdValue = vd.params?.dimmer ?? 255;
    debug.verbose(`🔧 resendAffectedFixtures(${vd.name}) - Sending update_virtual_dimmer: ${vdValue}`);
    
    // Envoyer simplement la mise à jour du VD au serveur
    // Le serveur appliquera automatiquement les VD sur tous les canaux affectés
    this.sendVirtualDimmerUpdate(vdId, vdValue);
    
    // Gérer les cascades (VD qui affectent d'autres VD)
    if (vd.vdTargets) {
      vd.vdTargets.forEach(target => {
        if (target.type === 'virtualDimmer') {
          // Recalculer en cascade
          this.resendAffectedFixtures(target.virtualDimmerId);
        }
      });
    }
  }
  
  // Calculer la valeur finale d'un paramètre (avec cascade VD)
  calculateFinalValue(baseValue, fixtureId, param) {
    // Trouver tous les VDs qui affectent ce paramètre
    const affectingVds = this.getVirtualDimmersForParam(fixtureId, param);
    
    if (affectingVds.length === 0) {
      return baseValue;
    }
    
    // Appliquer la multiplication en cascade
    let finalValue = baseValue;
    affectingVds.forEach(vd => {
      const vdValue = vd.params?.dimmer ?? 255;
      finalValue = Math.round(finalValue * (vdValue / 255));
    });
    
    return Math.max(0, Math.min(255, finalValue));
  }
  
  // Obtenir le multiplier total appliqué à un paramètre (0.0 à 1.0)
  getMultiplier(fixtureId, param) {
    const affectingVds = this.getVirtualDimmersForParam(fixtureId, param);
    
    if (affectingVds.length === 0) {
      return 1.0; // Pas de VD = multiplier de 1
    }
    
    // Calculer le multiplier total (produit de tous les VDs)
    let multiplier = 1.0;
    affectingVds.forEach(vd => {
      const vdValue = vd.params?.dimmer ?? 255;
      multiplier *= (vdValue / 255);
    });
    
    return multiplier;
  }
  
  // Obtenir tous les VDs qui affectent un paramètre (avec cascade)
  getVirtualDimmersForParam(fixtureId, param, visited = new Set()) {
    const result = [];
    const allVDs = store.setup.fixtures.filter(f => f.type === 'virtualDimmer');
    
    allVDs.forEach(vd => {
      // Éviter les boucles infinies
      if (visited.has(vd.id)) {
        return;
      }
      
      if (!vd.vdTargets) return;
      
      // Vérifier si ce VD affecte directement le paramètre
      const affectsDirectly = vd.vdTargets.some(t => 
        t.type === 'fixture' && 
        t.fixtureId === fixtureId && 
        t.param === param
      );
      
      if (affectsDirectly) {
        result.push(vd);
      }
      
      // Vérifier les VDs en cascade
      vd.vdTargets.forEach(target => {
        if (target.type === 'virtualDimmer') {
          visited.add(vd.id);
          const cascadeVds = this.getVirtualDimmersForParam(
            fixtureId, 
            param, 
            visited
          );
          
          // Si un VD cascadé affecte le paramètre, alors ce VD l'affecte aussi
          if (cascadeVds.length > 0 && !result.includes(vd)) {
            result.push(vd);
          }
        }
      });
    });
    
    return result;
  }
  
  // Sauvegarder les VDs
  async saveVirtualDimmers() {
    try {
      const response = await fetch('/api/dmx/virtualdimmers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(store.virtualDimmers)
      });
      
      if (response.ok) {
        debug.info('✅ Virtual Dimmers sauvegardés');
      } else {
        console.error('❌ Erreur sauvegarde VDs');
      }
    } catch (error) {
      console.error('❌ Erreur sauvegarde VDs:', error);
    }
  }
  
  // Afficher le modal de sélection de cibles
  showTargetSelectionModal(vdId) {
    // Pour l'instant, on utilise le système de sélection visuelle avec les boutons SEL
    // Le modal n'est pas nécessaire car on sélectionne visuellement
    debug.verbose('Mode édition VD activé pour:', vdId);
  }
  
  // Supprimer un virtual dimmer
  async deleteVirtualDimmer(vdId) {
    if (!confirm('Supprimer ce Virtual Dimmer ?')) {
      return;
    }
    
    store.virtualDimmers = store.virtualDimmers.filter(vd => vd.id !== vdId);
    await this.saveVirtualDimmers();
    
    // Rafraîchir l'affichage
    if (window.dmxApp && window.dmxApp.renderVirtualDimmers) {
      window.dmxApp.renderVirtualDimmers();
    }
    
    debug.info('🗑️ Virtual Dimmer supprimé:', vdId);
  }
}

