// Gestion du contrôle MIDI via Web MIDI API
import { store } from './store.js';
import { updateFaderVisual, applyMasterDimmer } from './fixtures-renderer.js';
import { debug } from './debug.js';

export class MIDIManager {
  constructor(app) {
    this.app = app;
    this.midiAccess = null;
    this.lastMidiCC = null;
    this.lastMidiNote = null;
    this.lastMidiType = null; // 'cc' ou 'note'
    this.lastMidiValue = 0;
    this.isLearning = false;
    this.activeFlashScenes = new Map(); // Pour tracker les scènes flash actives par MIDI
    this.pendingSave = false; // Flag pour indiquer qu'il y a des changements non sauvegardés
    this.recentlyAssignedFlashScenes = new Map(); // Pour ignorer temporairement les messages MIDI après assignation
    this.ignoreMidiUntil = 0; // Timestamp jusqu'auquel ignorer les messages MIDI (pour éviter les échos après refreshAllPadLEDs)
  }
  
  // Initialiser Web MIDI API
  async init() {
    if (!navigator.requestMIDIAccess) {
      console.warn('⚠️ Web MIDI API non supportée par ce navigateur');
      return false;
    }
    
    try {
      this.midiAccess = await navigator.requestMIDIAccess();
      debug.info('✅ MIDI Access granted');
      
      // Écouter les connexions/déconnexions de périphériques MIDI
      this.midiAccess.onstatechange = (e) => {
        debug.verbose('MIDI device state changed:', e.port.name, e.port.state);
        // Réattacher les listeners si un périphérique se connecte
        if (e.port.state === 'connected' && e.port.type === 'input') {
          debug.info('🎹 Nouveau périphérique MIDI connecté, réattachement des listeners...');
          e.port.onmidimessage = (event) => this.handleMIDIMessage(event);
        }
      };
      
      // Attacher les listeners aux inputs MIDI
      this.attachMIDIInputs();
      
      // Vérifier les outputs disponibles
      const outputs = Array.from(this.midiAccess.outputs.values());
      const inputs = Array.from(this.midiAccess.inputs.values());
      debug.info(`🎹 MIDI initialisé: ${inputs.length} input(s), ${outputs.length} output(s)`);
      if (outputs.length > 0) {
        outputs.forEach((output, index) => {
          debug.info(`  Output ${index}: ${output.name} (${output.state})`);
        });
      } else {
        debug.warn('⚠️ Aucun output MIDI détecté - le feedback visuel ne fonctionnera pas');
      }
      
      // OPTIMISATION : Réduire le délai de 500ms à 100ms pour l'animation MIDI
      // Si le color feedback est activé, jouer l'animation de démarrage
      // Sinon, juste rafraîchir les LEDs
      setTimeout(() => {
        if (store.apcMiniMk2ColorFeedback) {
          debug.info('🎬 Démarrage animation APC Mini MK2...');
          this.playStartupAnimation();
        } else {
          debug.verbose('🔄 Rafraîchissement LEDs (feedback désactivé, appel direct)');
          this.refreshAllPadLEDs();
        }
      }, 100); // OPTIMISATION : Réduit de 500ms à 100ms
      
      return true;
    } catch (error) {
      console.error('❌ Erreur accès MIDI:', error);
      return false;
    }
  }
  
  // Attacher les listeners aux inputs MIDI
  attachMIDIInputs() {
    if (!this.midiAccess) return;
    
    for (const input of this.midiAccess.inputs.values()) {
      debug.info('🎹 MIDI Input detected:', input.name);
      input.onmidimessage = (event) => this.handleMIDIMessage(event);
    }
  }
  
  // Traiter les messages MIDI entrants
  handleMIDIMessage(event) {
    // CORRECTION BUG CRITIQUE : Ignorer les messages MIDI pendant un court délai
    // après la sortie du mode Learn pour éviter que refreshAllPadLEDs() déclenche
    // des scènes via les échos du contrôleur MIDI
    if (Date.now() < this.ignoreMidiUntil) {
      debug.midi(`Message MIDI ignoré (période d'ignorance active jusqu'à ${new Date(this.ignoreMidiUntil).toLocaleTimeString()})`);
      return;
    }
    
    const [status, data1, data2] = event.data;
    
    const messageType = status & 0xF0;
    
    // Control Change (0xB0-0xBF)
    if (messageType === 0xB0) {
      const cc = data1; // Numéro de CC (0-127)
      const value = data2; // Valeur (0-127)
      
      debug.midi(`MIDI CC ${cc} = ${value}`);
      
      // Stocker le dernier CC reçu (pour le Learn mode)
      this.lastMidiCC = cc;
      this.lastMidiNote = null;
      this.lastMidiType = 'cc';
      this.lastMidiValue = value;
      store.lastMidiCC = cc;
      
      // Appliquer la valeur aux contrôles mappés (même en mode Learn pour feedback immédiat)
      // Appeler de manière asynchrone sans bloquer
      this.applyMIDIValue('cc', cc, value).catch(err => {
        console.error('Erreur lors de l\'application de la valeur MIDI CC:', err);
      });
    }
    // Note On (0x90-0x9F) ou Note Off (0x80-0x8F)
    else if (messageType === 0x90 || messageType === 0x80) {
      const note = data1; // Numéro de note (0-127)
      const velocity = data2; // Vélocité (0-127)
      
      // Note Off = vélocité 0 ou message 0x80
      const isNoteOn = messageType === 0x90 && velocity > 0;
      
      debug.midi(`MIDI Note ${note} ${isNoteOn ? 'ON' : 'OFF'} (velocity: ${velocity})`);
      
      // Stocker la dernière note reçue (pour le Learn mode)
      this.lastMidiNote = note;
      this.lastMidiCC = null;
      this.lastMidiType = 'note';
      this.lastMidiValue = isNoteOn ? velocity : 0;
      
      // Appliquer la valeur aux contrôles mappés (même en mode Learn pour feedback immédiat)
      // Appeler de manière asynchrone sans bloquer
      this.applyMIDIValue('note', note, isNoteOn ? velocity : 0).catch(err => {
        console.error('Erreur lors de l\'application de la valeur MIDI Note:', err);
      });
    }
  }
  
  // Activer le mode MIDI Learn
  startLearn() {
    this.isLearning = true;
    store.midiLearnMode = true;
    debug.info('🎓 MIDI Learn mode activé');
    
    // Ajouter une classe CSS au body pour le style
    document.body.classList.add('midi-learn-active');
    
    // Mettre à jour le bouton MIDI Learn (si en mode LIVE)
    const midiLearnBtn = document.getElementById('btn-midi-learn');
    if (midiLearnBtn) {
      midiLearnBtn.classList.add('active');
    }
    
    // Rafraîchir l'affichage pour montrer les badges
    if (this.app.renderFixtures) {
      this.app.renderFixtures();
    }
  }
  
  // Désactiver le mode MIDI Learn
  stopLearn() {
    debug.info('🎓 MIDI Learn mode - début désactivation');
    
    // CORRECTION BUG CRITIQUE : Nettoyer AVANT de désactiver isLearning
    // pour éviter qu'un message MIDI ne démarre une scène flash entre-temps
    
    // 1. D'abord, nettoyer toutes les scènes flash actives
    if (this.activeFlashScenes.size > 0) {
      debug.warn(`⚠️ Nettoyage de ${this.activeFlashScenes.size} scène(s) flash active(s) à la sortie du Learn mode`);
      const api = this.app?.api;
      if (api?.ws && api.ws.readyState === WebSocket.OPEN) {
        // Envoyer flash_end pour chaque scène active
        this.activeFlashScenes.forEach((sceneId, mappingKey) => {
          api.ws.send(JSON.stringify({
            type: 'flash_end',
            sceneId: sceneId
          }));
          debug.verbose(`🧹 Flash END automatique pour scene ${sceneId}`);
        });
      }
      // Vider la Map
      this.activeFlashScenes.clear();
    }
    
    // 2. PUIS nettoyer TOUTES les scènes flash qui ont été assignées pendant le Learn
    // SÉCURITÉ MAXIMALE : Utiliser le nouveau message clear_all_flashes pour nettoyer complètement
    // le vecteur activeFlashes côté firmware (plus sûr que flash_end individuels)
    debug.info('🧹 SÉCURITÉ : Nettoyage complet de TOUS les flashs côté firmware');
    const api = this.app?.api;
    if (api?.ws && api.ws.readyState === WebSocket.OPEN) {
      api.ws.send(JSON.stringify({
        type: 'clear_all_flashes'
      }));
      debug.midi('🧹 Message clear_all_flashes envoyé au firmware');
    }
    
    // 3. ENFIN, désactiver le mode Learn (après tous les nettoyages)
    this.isLearning = false;
    store.midiLearnMode = false;
    debug.midi('🎓 MIDI Learn mode désactivé');
    
    // Retirer la classe CSS
    document.body.classList.remove('midi-learn-active');
    
    // Mettre à jour le bouton MIDI Learn (si en mode LIVE)
    const midiLearnBtn = document.getElementById('btn-midi-learn');
    if (midiLearnBtn) {
      midiLearnBtn.classList.remove('active');
    }
    
    // CORRECTION BUG CRITIQUE : Activer une période d'ignorance des messages MIDI
    // pour éviter que refreshAllPadLEDs() déclenche des scènes via les échos du contrôleur
    // On ignore les messages MIDI pendant 1000ms après le rafraîchissement des LEDs
    // (délai augmenté pour être sûr que tous les échos soient ignorés)
    this.ignoreMidiUntil = Date.now() + 1000;
    debug.verbose(`⏸️ Période d'ignorance MIDI activée jusqu'à ${new Date(this.ignoreMidiUntil).toLocaleTimeString()}`);
    
    // Rafraîchir les LEDs des pads (important après avoir fait des assignations)
    this.refreshAllPadLEDs();
    
    // Rafraîchir l'affichage
    if (this.app.renderFixtures) {
      this.app.renderFixtures();
    }
    
    // CORRECTION : Sauvegarder automatiquement les mappings MIDI à la sortie du mode Learn
    // (pour éviter de perdre les assignations si on rafraîchit la page sans passer en LIVE)
    if (this.pendingSave) {
      debug.info('💾 Sauvegarde automatique des mappings MIDI à la sortie du mode Learn...');
      this.saveAllMidiMappings().catch(err => {
        console.error('❌ Erreur sauvegarde mappings MIDI:', err);
      });
    }
  }
  
  // Assigner le dernier message MIDI reçu à un contrôle
  assignCC(controlType, targetId, channelIndex = null) {
    if (!this.lastMidiType) {
      console.warn('⚠️ Aucun message MIDI reçu');
      return false;
    }
    
    const mapping = {
      type: this.lastMidiType,
      number: this.lastMidiType === 'cc' ? this.lastMidiCC : this.lastMidiNote
    };
    
    if (controlType === 'fader') {
      // Pour un fader, on utilise fixtureId:channelIndex comme clé
      const key = channelIndex !== null ? `${targetId}:${channelIndex}` : String(targetId);
      store.midiMappings.faders[key] = mapping;
      
      // Vérifier que la fixture existe
      const fixture = store.setup.fixtures.find(f => String(f.id) === String(targetId));
      debug.midi(`✅ ${mapping.type.toUpperCase()} ${mapping.number} assigné au fader ${key} (fixture: ${fixture?.name || 'NON TROUVÉE'}, type: ${fixture?.type || '?'})`);
      if (!fixture) {
        debug.warn(`⚠️ ATTENTION: fixture ${targetId} non trouvée lors de l'assignation !`);
      }
    } else if (controlType === 'scene') {
      store.midiMappings.scenes[targetId] = mapping;
      debug.midi(`✅ ${mapping.type.toUpperCase()} ${mapping.number} assigné à la scène ${targetId}`);
      
      // CORRECTION BUG : Si c'est une scène flash, nettoyer toutes les scènes flash actives
      // pour éviter qu'elles restent "collées" après l'assignation
      const scene = store.scenes.find(s => s.id === targetId);
      if (scene && scene.flashMode) {
        debug.verbose('🧹 Nettoyage des scènes flash actives après assignation');
        
        // Nettoyer toutes les scènes flash actives
        if (this.activeFlashScenes.size > 0) {
          const api = this.app?.api;
          if (api?.ws && api.ws.readyState === WebSocket.OPEN) {
            this.activeFlashScenes.forEach((activeSceneId, mappingKey) => {
              api.ws.send(JSON.stringify({
                type: 'flash_end',
                sceneId: activeSceneId
              }));
              debug.verbose(`🧹 Flash END automatique pour scene ${activeSceneId} après assignation`);
            });
          }
          this.activeFlashScenes.clear();
        }
        
        // CORRECTION BUG : Si c'est une Note, forcer un Note OFF virtuel pour cette scène
        // pour éviter qu'elle se déclenche immédiatement si le pad est toujours enfoncé
        if (mapping.type === 'note') {
          const mappingKey = `${mapping.type}:${mapping.number}`;
          // Forcer l'arrêt de cette scène flash spécifiquement (au cas où elle aurait démarré)
          const api = this.app?.api;
          if (api?.ws && api.ws.readyState === WebSocket.OPEN) {
            api.ws.send(JSON.stringify({
              type: 'flash_end',
              sceneId: targetId
            }));
            debug.verbose(`🧹 Flash END forcé pour la scène ${targetId} juste assignée`);
          }
          // Retirer de la liste des scènes flash actives si elle y était
          this.activeFlashScenes.delete(mappingKey);
        }
      }
      
      // Si c'est une Note (pad), envoyer le feedback LED avec la couleur de la scène
      if (mapping.type === 'note') {
        debug.midi(`🎨 Assignation Note ${mapping.number} à scène ${targetId} - scene trouvée: ${!!scene}, couleur: ${scene?.color || 'undefined'}`);
        if (scene) {
          debug.midi(`🎨 Appel sendPadLED(${mapping.number}, ${scene.color})`);
          this.sendPadLED(mapping.number, scene.color);
        } else {
          debug.warn(`⚠️ Scène ${targetId} non trouvée dans store.scenes (${store.scenes.length} scènes)`);
        }
      }
    }
    
    // Marquer pour sauvegarde différée (comme pour les scènes)
    this.pendingSave = true;
    debug.verbose('✅ Mapping MIDI marqué pour sauvegarde différée (pendingSave = true)');
    
    // Rafraîchir l'affichage pour montrer le badge
    if (this.app.renderFixtures) {
      this.app.renderFixtures();
    }
    
    return true;
  }
  
  // Supprimer un mapping
  removeMapping(controlType, targetId, channelIndex = null) {
    if (controlType === 'fader') {
      const key = channelIndex !== null ? `${targetId}:${channelIndex}` : targetId;
      delete store.midiMappings.faders[key];
      debug.midi(`🗑️ Mapping supprimé pour ${key}`);
    } else if (controlType === 'scene') {
      const mapping = store.midiMappings.scenes[targetId];
      
      // Si c'était un pad (Note), éteindre la LED avant de supprimer
      if (mapping && mapping.type === 'note') {
        this.sendPadLED(mapping.number, null); // null = éteindre
      }
      
      delete store.midiMappings.scenes[targetId];
      debug.midi(`🗑️ Mapping supprimé pour scène ${targetId}`);
    }
    
    // Marquer pour sauvegarde différée
    this.pendingSave = true;
    debug.verbose('✅ Mapping MIDI marqué pour sauvegarde différée (pendingSave = true)');
    
    // Rafraîchir l'affichage
    if (this.app.renderFixtures) {
      this.app.renderFixtures();
    }
  }
  
  // Sauvegarder tous les mappings MIDI (appelé automatiquement)
  async saveAllMidiMappings() {
    if (!this.pendingSave) {
      debug.verbose('Aucune modification de mapping MIDI à sauvegarder');
      return;
    }
    
    debug.info('💾 Sauvegarde automatique des mappings MIDI...');
    const api = this.app?.api;
    if (api && typeof api.saveMidiMappings === 'function') {
      await api.saveMidiMappings();
      this.pendingSave = false;
      debug.info('✅ Mappings MIDI sauvegardés avec succès');
    } else {
      console.warn('⚠️ API saveMidiMappings non disponible');
    }
  }
  
  // Appliquer une valeur MIDI à tous les contrôles mappés
  async applyMIDIValue(type, number, midiValue) {
    // Convertir la valeur MIDI (0-127) en DMX (0-255)
    const dmxValue = Math.round((midiValue / 127) * 255);
    
    debug.midi(`🎹 applyMIDIValue: ${type.toUpperCase()} ${number} = ${midiValue} (DMX: ${dmxValue}), ${Object.keys(store.midiMappings.faders).length} fader(s) mappé(s)`);
    
    // Collecter les fixtures RGB affectées pour mettre à jour leurs rectangles de prévisualisation
    const affectedRGBFixtures = new Set();
    
    // Chercher dans les faders
    for (const [key, mapping] of Object.entries(store.midiMappings.faders)) {
      if (mapping.type === type && mapping.number === number) {
        // key peut être "fixtureId" ou "fixtureId:channelIndex" ou "fixtureId:intensity"
        const parts = key.split(':');
        const fixtureId = parts[0];
        const channelIndexStr = parts.length > 1 ? parts[1] : null;
        const channelIndex = channelIndexStr !== null ? (isNaN(parseInt(channelIndexStr)) ? channelIndexStr : parseInt(channelIndexStr)) : null;
        
        debug.midi(`🎛️ MIDI ${type.toUpperCase()} ${number} → fader ${key} (fixtureId: ${fixtureId}, channelIndex: ${channelIndex})`);
        
        // Trouver la fixture - CORRECTION : comparer en string pour éviter les problèmes de type
        const fixture = store.setup.fixtures.find(f => String(f.id) === String(fixtureId));
        if (!fixture) {
          // Log des IDs disponibles pour debug
          const availableIds = store.setup.fixtures.map(f => f.id).slice(0, 10);
          debug.warn(`⚠️ Fixture "${fixtureId}" non trouvée. IDs disponibles: ${availableIds.join(', ')}${store.setup.fixtures.length > 10 ? '...' : ''}`);
          continue;
        }
        
        if (fixture.type === 'virtualDimmer') {
          debug.verbose(`✨ Virtual Dimmer ${fixture.id} (mapping: ${fixtureId}) : mise à jour à ${dmxValue}`);
          // Virtual Dimmer : mettre à jour sa valeur
          if (!fixture.params) fixture.params = {};
          fixture.params.dimmer = dmxValue;
          
          // Mettre à jour le fader visuel IMMÉDIATEMENT (pour la fluidité)
          // CORRECTION : utiliser fixture.id (ID réel) et non fixtureId (ID du mapping qui peut être différent)
          updateFaderVisual(fixture.id, dmxValue);
          
          // Appliquer aux cibles EN ARRIÈRE-PLAN (non bloquant pour la fluidité)
          if (this.app.virtualDimmersManager) {
            // CORRECTION : utiliser fixture.id (ID réel) et non fixtureId (ID du mapping)
            this.app.virtualDimmersManager.setVirtualDimmerValue(fixture.id, dmxValue).catch(err => {
              console.error(`Erreur Virtual Dimmer ${fixture.id}:`, err);
            });
          }
        } else if (channelIndex === 'intensity') {
          // Fader d'intensité en mode compact pour fixtures RGB
          // Utiliser applyMasterDimmer pour appliquer l'intensité
          await applyMasterDimmer(fixtureId, dmxValue);
          
          // Ajouter à la liste pour mise à jour du rectangle
          if (fixture.type && fixture.type.toLowerCase().includes('rgb')) {
            affectedRGBFixtures.add(fixtureId);
          }
        } else if (typeof channelIndex === 'number') {
          // Fixture normale : mettre à jour le canal DMX
          const dmxChannel = fixture.startAddress + channelIndex;
          if (dmxChannel >= 1 && dmxChannel <= 512) {
            this.app.setChannel(dmxChannel, dmxValue);
            
            // Si c'est une fixture RGB, l'ajouter à la liste pour mise à jour du rectangle
            if (fixture.type && fixture.type.toLowerCase().includes('rgb')) {
              affectedRGBFixtures.add(fixtureId);
            }
          }
        }
      }
    }
    
    // Mettre à jour les rectangles de prévisualisation des fixtures RGB affectées
    if (affectedRGBFixtures.size > 0 && this.app.colorPicker) {
      affectedRGBFixtures.forEach(fixtureId => {
        this.app.colorPicker.updateFixtureColorPreview(fixtureId);
      });
    }
    
    // CORRECTION BUG : Ne pas déclencher les scènes pendant le mode Learn
    // (pour éviter qu'elles restent "collées" après l'assignation, surtout les scènes flash)
    if (this.isLearning) {
      debug.midi(`Scènes ignorées pendant le mode Learn (type: ${type}, number: ${number})`);
      return;
    }
    
    // Chercher dans les scènes
    // Pour les CC : trigger si valeur > 63, release si valeur <= 63
    // Pour les Notes : trigger uniquement sur Note ON (midiValue > 0), release sur Note OFF
    const shouldTrigger = type === 'cc' ? midiValue > 63 : midiValue > 0;
    
    for (const [sceneId, mapping] of Object.entries(store.midiMappings.scenes)) {
      if (mapping.type === type && mapping.number === number) {
        const scene = store.scenes.find(s => s.id === sceneId);
        if (!scene) continue;
        
        const mappingKey = `${type}:${number}`;
        
        if (scene.flashMode) {
          // Mode FLASH : gérer Note ON/OFF ou CC haut/bas
          if (shouldTrigger) {
            // Démarrer le flash
            debug.midi(`⚡ Flash START scene ${sceneId} via MIDI ${type.toUpperCase()} ${number}`);
            this.startFlashScene(sceneId, mappingKey);
            this.animateSceneButton(sceneId);
          } else {
            // Arrêter le flash
            debug.midi(`⚡ Flash END scene ${sceneId} via MIDI ${type.toUpperCase()} ${number}`);
            this.stopFlashScene(mappingKey);
          }
        } else {
          // Mode NORMAL : trigger uniquement sur ON/haut
          if (shouldTrigger) {
            debug.midi(`🎬 Triggering scene ${sceneId} via MIDI ${type.toUpperCase()} ${number}`);
            this.app.recallScene(sceneId);
            this.animateSceneButton(sceneId);
          }
        }
      }
    }
  }
  
  
  // Démarrer une scène flash via MIDI
  startFlashScene(sceneId, mappingKey) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    
    // Marquer cette scène flash comme active pour ce contrôle MIDI
    this.activeFlashScenes.set(mappingKey, sceneId);
    
    // Envoyer le message flash_start via WebSocket
    const api = this.app?.api;
    if (!api?.ws || api.ws.readyState !== WebSocket.OPEN) return;
    
    // Calculer les valeurs DMX de la scène flash
    let logicalValues = {};
    if (scene.fixtureStates && this.app?.scenesManager) {
      logicalValues = this.app.scenesManager.fixtureStatesToDmxValues(
        scene.fixtureStates, 
        scene.activeParams
      );
    }
    
    // Appliquer Virtual Dimmers si nécessaire
    const finalValues = {};
    for (const [dmxChannel, logicalValue] of Object.entries(logicalValues)) {
      const channel = parseInt(dmxChannel);
      let finalValue = logicalValue;
      
      if (this.app?.deltaManager && this.app?.virtualDimmersManager) {
        const result = this.app.deltaManager.findFixtureAndParam(channel);
        if (result) {
          const { fixture, param } = result;
          finalValue = this.app.virtualDimmersManager.calculateFinalValue(
            logicalValue,
            fixture.id,
            param
          );
        }
      }
      
      finalValues[channel] = finalValue;
    }
    
    // Envoyer message flash_start
    api.ws.send(JSON.stringify({
      type: 'flash_start',
      sceneId: scene.id,
      values: finalValues,
      fadeOutTime: scene.fadeOutTime || scene.fadeTime || 1000
    }));
  }
  
  // Arrêter une scène flash via MIDI
  stopFlashScene(mappingKey) {
    const sceneId = this.activeFlashScenes.get(mappingKey);
    if (!sceneId) return;
    
    // Retirer de la liste des scènes flash actives
    this.activeFlashScenes.delete(mappingKey);
    
    // Envoyer le message flash_end via WebSocket
    const api = this.app?.api;
    if (api?.ws && api.ws.readyState === WebSocket.OPEN) {
      api.ws.send(JSON.stringify({
        type: 'flash_end',
        sceneId: sceneId
      }));
    }
  }
  
  // Animer le bouton de scène quand déclenché via MIDI
  animateSceneButton(sceneId) {
    const btn = document.querySelector(`.scene-button[data-scene-id="${sceneId}"]`);
    if (!btn) return;
    
    // Ajouter la classe d'animation
    btn.classList.add('scene-midi-triggered');
    
    // Retirer après 300ms
    setTimeout(() => {
      btn.classList.remove('scene-midi-triggered');
    }, 300);
  }
  
  // Obtenir le mapping pour un contrôle
  getMapping(controlType, targetId, channelIndex = null) {
    if (controlType === 'fader') {
      const key = channelIndex !== null ? `${targetId}:${channelIndex}` : targetId;
      return store.midiMappings.faders[key] || null;
    } else if (controlType === 'scene') {
      return store.midiMappings.scenes[targetId] || null;
    }
    return null;
  }
  
  // Palette de couleurs complète APC Mini MK2 (128 couleurs)
  static APC_MINI_MK2_COLOR_PALETTE = [
    "#000000", "#1E1E1E", "#7F7F7F", "#FFFFFF", "#FF4C4C", "#FF0000", "#590000", "#190000",
    "#FFBD6C", "#FF5400", "#591D00", "#271B00", "#FFFF4C", "#FFFF00", "#595900", "#191900",
    "#88FF4C", "#54FF00", "#1D5900", "#142B00", "#4CFF4C", "#00FF00", "#005900", "#001900",
    "#4CFF5E", "#00FF19", "#00590D", "#001902", "#4CFF88", "#00FF55", "#00591D", "#001F12",
    "#4CFFB7", "#00FF99", "#005935", "#001912", "#4CC3FF", "#00A9FF", "#004152", "#001019",
    "#4C88FF", "#0055FF", "#001D59", "#000819", "#4C4CFF", "#0000FF", "#000059", "#000019",
    "#874CFF", "#5400FF", "#190064", "#0F0030", "#FF4CFF", "#FF00FF", "#590059", "#190019",
    "#FF4C87", "#FF0054", "#59001D", "#220013", "#FF1500", "#993500", "#795100", "#436400",
    "#033900", "#005735", "#00547F", "#0000FF", "#00454F", "#2500CC", "#7F7F7F", "#202020",
    "#FF0000", "#BDFF2D", "#AFED06", "#64FF09", "#108B00", "#00FF87", "#00A9FF", "#002AFF",
    "#3F00FF", "#7A00FF", "#B21A7D", "#402100", "#FF4A00", "#88E106", "#72FF15", "#00FF00",
    "#3BFF26", "#59FF71", "#38FFCC", "#5B8AFF", "#3151C6", "#877FE9", "#D31DFF", "#FF005D",
    "#FF7F00", "#B9B000", "#90FF00", "#835D07", "#392B00", "#144C10", "#0D5038", "#15152A",
    "#16205A", "#693C1C", "#A8000A", "#DE513D", "#D86A1C", "#FFE126", "#9EE12F", "#67B50F",
    "#1E1E30", "#DCFF6B", "#80FFBD", "#9A99FF", "#8E66FF", "#404040", "#757575", "#E0FFFF",
    "#A00000", "#350000", "#1AD000", "#074200", "#B9B000", "#3F3100", "#B35F00", "#4B1502"
  ];

  // Convertir une couleur HEX en RGB
  hexToRgb(hex) {
    if (!hex) return { r: 0, g: 0, b: 0 };
    
    hex = hex.replace('#', '');
    // Gérer les couleurs courtes (#RGB → #RRGGBB)
    if (hex.length === 3) {
      hex = hex.split('').map(c => c + c).join('');
    }
    
    const num = parseInt(hex, 16);
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  }

  // Convertir une couleur hex en vélocité MIDI pour APC mini MK2
  // Utilise la distance euclidienne pour trouver la couleur la plus proche dans la palette
  hexToApcVelocity(hexColor) {
    if (!hexColor || hexColor === null || hexColor === '#000000') {
      return 0; // LED éteinte
    }
    
    const palette = MIDIManager.APC_MINI_MK2_COLOR_PALETTE;
    const target = this.hexToRgb(hexColor);
    let minDist = Infinity;
    let bestVelocity = 0;
    
    // Parcourir la palette complète
    palette.forEach((hex, index) => {
      const current = this.hexToRgb(hex);
      // Distance euclidienne dans l'espace RGB
      const dist = Math.sqrt(
        Math.pow(target.r - current.r, 2) +
        Math.pow(target.g - current.g, 2) +
        Math.pow(target.b - current.b, 2)
      );
      
      if (dist < minDist) {
        minDist = dist;
        bestVelocity = index;
      }
    });
    
    return bestVelocity;
  }
  
  // Convertir une couleur hex en RGB 7-bit (pour MIDI SysEx)
  hexToMidiRGB(hexColor) {
    if (!hexColor) return { r: 0, g: 0, b: 0 };
    
    // Retirer le # si présent
    const hex = hexColor.replace('#', '');
    
    // Extraire RGB (0-255)
    const r8 = parseInt(hex.substr(0, 2), 16);
    const g8 = parseInt(hex.substr(2, 2), 16);
    const b8 = parseInt(hex.substr(4, 2), 16);
    
    // Convertir en 7-bit (0-127) pour MIDI
    const r7 = Math.round((r8 / 255) * 127);
    const g7 = Math.round((g8 / 255) * 127);
    const b7 = Math.round((b8 / 255) * 127);
    
    return { r: r7, g: g7, b: b7 };
  }
  
  // Envoyer un message MIDI pour contrôler la LED d'un pad (Note On temporaire)
  // Ne fonctionne que si apcMiniMk2ColorFeedback est activé
  sendPadLED(noteNumber, hexColor) {
    debug.midi(`🎨 sendPadLED(${noteNumber}, ${hexColor}) - apcMiniMk2ColorFeedback: ${store.apcMiniMk2ColorFeedback}`);
    
    // Vérifier si le color feedback est activé
    if (!store.apcMiniMk2ColorFeedback) {
      debug.warn(`🎨 LED Pad ${noteNumber}: feedback désactivé (apcMiniMk2ColorFeedback = false) - activer dans CONFIG`);
      return;
    }
    
    if (!this.midiAccess) {
      debug.warn(`🎨 LED Pad ${noteNumber}: midiAccess non disponible`);
      return;
    }
    
    const velocity = this.hexToApcVelocity(hexColor);
    debug.verbose(`🎨 LED Pad ${noteNumber}: velocity ${velocity} (${hexColor || 'off'})`);
    
    const outputs = Array.from(this.midiAccess.outputs.values());
    if (outputs.length === 0) {
      debug.warn(`🎨 LED Pad ${noteNumber}: aucun output MIDI disponible`);
      return;
    }
    
    // Filtrer uniquement les outputs connectés
    const connectedOutputs = outputs.filter(output => output.state === 'connected');
    if (connectedOutputs.length === 0) {
      debug.warn(`🎨 LED Pad ${noteNumber}: aucun output MIDI connecté (${outputs.length} output(s) détecté(s) mais tous déconnectés)`);
      outputs.forEach((output, index) => {
        debug.verbose(`  Output ${index}: ${output.name} (état: ${output.state})`);
      });
      return;
    }
    
    debug.verbose(`🎨 Envoi vers ${connectedOutputs.length} output(s) MIDI connecté(s) sur ${outputs.length} détecté(s)`);
    connectedOutputs.forEach((output, index) => {
      try {
        // Note On sur canal 7 (0x96) = luminosité 100% fixe
        output.send([0x96, noteNumber, velocity]);
        debug.verbose(`🎨 Output ${index} (${output.name}): Note On 0x96, note ${noteNumber}, velocity ${velocity}`);
      } catch (error) {
        console.warn(`🎨 Erreur envoi LED MIDI vers ${output.name}:`, error);
      }
    });
  }
  
  // Animation de démarrage : parcourir tous les pads puis initialiser selon les assignations
  async playStartupAnimation() {
    if (!store.apcMiniMk2ColorFeedback || !this.midiAccess) {
      return;
    }
    
    debug.info('🎬 Démarrage animation APC Mini MK2...');
    
    // CORRECTION BUG : Ignorer les messages MIDI pendant toute l'animation
    // pour éviter que les échos du contrôleur déclenchent des scènes
    const totalPads = 64; // 8x8
    const animationDuration = 2500; // 2.5 secondes
    const delayPerPad = animationDuration / totalPads;
    
    // Ignorer MIDI pendant animation + 500ms de marge de sécurité
    this.ignoreMidiUntil = Date.now() + animationDuration + 500;
    debug.info(`🔇 Messages MIDI ignorés pendant ${animationDuration + 500}ms (animation + marge)`);
    
    // Collecter les pads assignés pour ne pas les éteindre à la fin
    const assignedPads = new Set();
    Object.entries(store.midiMappings.scenes).forEach(([sceneId, mapping]) => {
      if (mapping.type === 'note') {
        assignedPads.add(mapping.number);
      }
    });
    
    // Récupérer les outputs connectés une seule fois
    const allOutputs = Array.from(this.midiAccess.outputs.values());
    const connectedOutputs = allOutputs.filter(output => output.state === 'connected');
    
    if (connectedOutputs.length === 0) {
      debug.warn('🎬 Animation: aucun output MIDI connecté');
      return;
    }
    
    // Parcourir tous les pads avec une couleur temporaire (blanc)
    for (let note = 0; note < totalPads; note++) {
      setTimeout(() => {
        const velocity = this.hexToApcVelocity('#FFFFFF');
        connectedOutputs.forEach(output => {
          try {
            output.send([0x96, note, velocity]);
          } catch (error) {
            // Ignorer les erreurs silencieusement pendant l'animation
          }
        });
      }, note * delayPerPad);
    }
    
    // Après l'animation, initialiser les pads assignés puis éteindre les autres
    setTimeout(() => {
      // D'abord initialiser les pads assignés
      this.refreshAllPadLEDs();
      
      // Ensuite éteindre tous les pads non assignés
      for (let note = 0; note < totalPads; note++) {
        if (!assignedPads.has(note)) {
          connectedOutputs.forEach(output => {
            try {
              output.send([0x96, note, 0]); // velocity 0 = éteint
            } catch (error) {
              // Ignorer les erreurs
            }
          });
        }
      }
      
      debug.info(`✅ Animation terminée, ${assignedPads.size} pad(s) initialisé(s), ${totalPads - assignedPads.size} pad(s) éteint(s)`);
    }, animationDuration);
  }
  
  // Rafraîchir toutes les LEDs des pads assignés aux scènes
  refreshAllPadLEDs() {
    if (!store.apcMiniMk2ColorFeedback) {
      debug.verbose('🔄 Rafraîchissement LEDs: feedback désactivé');
      return;
    }
    
    if (!this.midiAccess) {
      debug.warn('🔄 Rafraîchissement LEDs: midiAccess non disponible');
      return;
    }
    
    const outputs = Array.from(this.midiAccess.outputs.values());
    if (outputs.length === 0) {
      debug.warn('🔄 Rafraîchissement LEDs: aucun output MIDI disponible');
      return;
    }
    
    // Filtrer uniquement les outputs connectés
    const connectedOutputs = outputs.filter(output => output.state === 'connected');
    if (connectedOutputs.length === 0) {
      debug.warn(`🔄 Rafraîchissement LEDs: aucun output MIDI connecté (${outputs.length} output(s) détecté(s) mais tous déconnectés)`);
      outputs.forEach((output, index) => {
        debug.verbose(`  Output ${index}: ${output.name} (état: ${output.state})`);
      });
      return;
    }
    
    debug.verbose(`🔄 Rafraîchissement des LEDs des pads (${connectedOutputs.length} output(s) MIDI connecté(s) sur ${outputs.length} détecté(s), ${Object.keys(store.midiMappings.scenes).length} scène(s) mappée(s))...`);
    
    // CORRECTION BUG : Ignorer brièvement les messages MIDI pour éviter les échos
    // lors du rafraîchissement des LEDs (qui peut être appelé indépendamment de l'animation)
    this.ignoreMidiUntil = Date.now() + 300; // 300ms devrait suffire
    debug.verbose('🔇 Messages MIDI ignorés pendant 300ms (refresh LEDs)');
    
    // Parcourir tous les mappings de scènes
    let padCount = 0;
    Object.entries(store.midiMappings.scenes).forEach(([sceneId, mapping]) => {
      if (mapping.type === 'note') {
        const scene = store.scenes.find(s => s.id === sceneId);
        if (scene) {
          this.sendPadLED(mapping.number, scene.color);
          padCount++;
        } else {
          debug.warn(`🔄 Scène ${sceneId} non trouvée pour le mapping MIDI`);
        }
      }
    });
    
    debug.verbose(`✅ ${padCount} pad(s) rafraîchi(s)`);
    
    // Parcourir aussi les séquences assignées
    // (si les séquences ont des mappings MIDI dans le futur)
  }
}

