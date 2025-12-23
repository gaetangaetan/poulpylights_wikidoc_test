// API pour communication avec ESP32 (REST + WebSocket)
import { store } from './store.js';
import { debug } from './debug.js';

export class API {
  constructor(deltaManager) {
    this.deltaManager = deltaManager;
    this.ws = null;
    this.reconnectInterval = null;
    this.fpsInterval = null;
    this.packetCount = 0;
  }
  
  // Helper pour construire l'URL API (support dev mode)
  getApiUrl(path) {
    if (window.DMX_API_BASE_URL) {
      return `${window.DMX_API_BASE_URL}${path}`;
    }
    return path;
  }
  
  // Helper pour construire l'URL WebSocket (support dev mode)
  getWebSocketUrl() {
    if (window.DMX_WS_URL) {
      return window.DMX_WS_URL;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const hostname = window.location.hostname;
    return `${protocol}//${hostname}:81/ws`;
  }
  
  // Fetch avec retry automatique (gère les problèmes de connexion initiaux)
  async fetchWithRetry(url, options = {}, maxRetries = 3, baseDelay = 1000, timeoutMs = 3000) {
    let lastError;
    let hasFailedBefore = false; // Suivre si on a eu des échecs
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        // Ajouter un timeout aux requêtes (3s par défaut pour le chargement initial, plus rapide)
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        
        const response = await fetch(url, {
          ...options,
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        
        // Si la requête réussit, retourner la réponse
        if (response.ok || response.status === 404) {
          // Afficher un message de succès si on a eu des échecs avant
          if (hasFailedBefore) {
            console.info(`✓ Succès après retry pour ${url}`);
          }
          return response;
        }
        
        // Si erreur HTTP (pas 404), on peut retry
        lastError = new Error(`HTTP ${response.status}`);
        hasFailedBefore = true;
        
      } catch (err) {
        lastError = err;
        hasFailedBefore = true; // Marquer qu'on a eu un échec
        
        // Améliorer le message d'erreur pour les AbortError
        if (err.name === 'AbortError' || err.message?.includes('aborted')) {
          lastError = new Error(`Timeout après ${timeoutMs}ms pour ${url}`);
        }
        
        // Si c'est la dernière tentative, on lance l'erreur
        if (attempt === maxRetries) {
          throw lastError;
        }
        
        // Calculer le délai avec backoff exponentiel
        const delay = baseDelay * Math.pow(2, attempt);
        console.warn(`Tentative ${attempt + 1}/${maxRetries + 1} échouée pour ${url}, retry dans ${delay}ms...`);
        
        // Attendre avant de réessayer
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError;
  }
  
  initWebSocket() {
    const wsUrl = this.getWebSocketUrl();
    
    debug.verbose('Connecting to WebSocket:', wsUrl);
    this.ws = new WebSocket(wsUrl);
    
    this.ws.onopen = () => {
      debug.info('WebSocket connected');
      store.connected = true;
      this.requestSync();
      
      // Réactiver le streaming moniteur 2D si nécessaire
      if (window.dmxApp && window.dmxApp.monitor2dManager && store.monitor2d.mode !== 'off') {
        window.dmxApp.monitor2dManager.setStreamEnabled(true);
      }
      
      // Démarrer le compteur FPS
      this.startFPSCounter();
      
      // Arrêter tentatives de reconnexion
      if (this.reconnectInterval) {
        clearInterval(this.reconnectInterval);
        this.reconnectInterval = null;
      }
    };
    
    this.ws.onmessage = (e) => {
      try {
        // Gestion des messages binaires
        if (e.data instanceof Blob) {
          e.data.arrayBuffer().then(buf => {
            const view = new Uint8Array(buf);
            const type = view[0];
            
            if (type === 0x01) {  // Full State Binary (ancien format, gardé pour compatibilité)
              debug.log('📡 🔄 Binary full state received (513 bytes)');
              for (let i = 0; i < 512; i++) {
                const finalValue = view[i + 1];
                store.dmx[i] = finalValue;
              }
              debug.log(`  📡 Canaux 2,3,4: ${store.dmx[1]}, ${store.dmx[2]}, ${store.dmx[3]}`);
              
              // Mettre à jour les faders de l'onglet CHANNELS si actif
              if (window.dmxApp && window.dmxApp.updateChannelsFaders) {
                window.dmxApp.updateChannelsFaders();
              }
              
              // Mettre à jour tous les aperçus de couleur des fixtures RGB
              if (window.dmxApp && window.dmxApp.colorPicker && window.dmxApp.colorPicker.updateAllColorPreviews) {
                window.dmxApp.colorPicker.updateAllColorPreviews();
              }
            }
            else if (type === 0x02) {  // Monitor2D Full Frame
              debug.verbose('📡 Monitor2D: Full frame received (513 bytes)');
              for (let i = 0; i < 512; i++) {
                store.dmx[i] = view[i + 1];
              }
              // Réinitialiser les canaux mémorisés (nouvelle trame complète)
              if (window.dmxApp && window.dmxApp.monitor2dManager) {
                window.dmxApp.monitor2dManager.lastReducedChannels = [];
                window.dmxApp.monitor2dManager.renderGrid();
              }
            }
            else if (type === 0x03) {  // Monitor2D Reduced Frame
              const channelCount = view[1];
              let idx = 2;
              debug.verbose(`📡 Monitor2D: Reduced frame received (${channelCount} channels)`);
              
              // Stocker les canaux pour les trames de rafraîchissement
              const channels = [];
              
              for (let i = 0; i < channelCount; i++) {
                const ch = view[idx] | (view[idx + 1] << 8);  // LSB + MSB
                const value = view[idx + 2];
                idx += 3;
                
                if (ch < 512) {
                  store.dmx[ch] = value;
                  channels.push(ch);
                }
              }
              
              // Mémoriser les canaux pour les trames de rafraîchissement
              if (window.dmxApp && window.dmxApp.monitor2dManager) {
                window.dmxApp.monitor2dManager.lastReducedChannels = channels;
                window.dmxApp.monitor2dManager.renderGrid();
              }
            }
            else if (type === 0x04) {  // Monitor2D Refresh Frame
              // Utiliser les canaux de la dernière trame réduite stockés dans monitor2dManager
              if (window.dmxApp && window.dmxApp.monitor2dManager) {
                const lastChannels = window.dmxApp.monitor2dManager.lastReducedChannels || [];
                
                // Si on n'a pas de canaux mémorisés, ignorer la trame (erreur de synchronisation)
                if (lastChannels.length === 0) {
                  debug.warn('📡 Monitor2D: Refresh frame received but no channels memorized, ignoring');
                  return;
                }
                
                debug.verbose(`📡 Monitor2D: Refresh frame received (${lastChannels.length} channels)`);
                
                for (let i = 0; i < lastChannels.length && i < view.length - 1; i++) {
                  const ch = lastChannels[i];
                  const value = view[i + 1];
                  if (ch < 512) {
                    store.dmx[ch] = value;
                  }
                }
                
                // Mettre à jour l'affichage du moniteur 2D
                window.dmxApp.monitor2dManager.renderGrid();
              }
              
              // CORRECTION BUG VIRTUAL DIMMERS :
              // Ne plus synchroniser automatiquement fixture.params avec store.dmx
              // car store.dmx contient les valeurs FINALES (avec VD) du firmware
              // alors que fixture.params doit contenir les valeurs LOGIQUES (sans VD)
              // La synchronisation se fait maintenant uniquement lors du rappel de scène
              // (dans recallScene()) où on connaît les vraies valeurs logiques
            } else {
              console.warn('Unknown binary message type:', type);
            }
            this.packetCount++;
          });
          return;
        }
        
        // Gestion des messages JSON (pour les autres messages)
        const msg = JSON.parse(e.data);
        debug.verbose('📡 JSON received:', msg.type);
        
        this.handleMessage(msg);
        this.packetCount++;
      } catch (err) {
        console.error('❌ WebSocket error:', err);
      }
    };
    
    this.ws.onerror = (err) => {
      console.error('WebSocket error:', err);
      store.connected = false;
    };
    
    this.ws.onclose = () => {
      debug.info('WebSocket closed');
      store.connected = false;
      store.fps = 0;
      
      // Arrêter compteur FPS
      if (this.fpsInterval) {
        clearInterval(this.fpsInterval);
        this.fpsInterval = null;
      }
      
      // Tentative de reconnexion
      if (!this.reconnectInterval) {
        this.reconnectInterval = setInterval(() => {
          debug.info('Attempting reconnect...');
          this.initWebSocket();
        }, 3000);
      }
    };
  }
  
  startFPSCounter() {
    this.packetCount = 0;
    this.fpsInterval = setInterval(() => {
      store.fps = this.packetCount;
      this.packetCount = 0;
    }, 1000);
  }
  
  handleMessage(msg) {
    // Note: Les messages 'state' sont maintenant gérés en binaire dans onmessage
    // Cette fonction ne traite que les messages JSON (ack, fade_complete, etc.)
    
    if (msg.type === 'ack') {
      // Confirmation reçue
      // console.log('Ack received for ch', msg.ch);
    }
    else if (msg.type === 'fade_complete') {
      debug.verbose('Fade complete');
      // Mettre à jour les targetColor avec les valeurs finales de la scène active
      if (window.dmxApp && store.lastActiveSceneId) {
        const scene = store.scenes.find(s => s.id === store.lastActiveSceneId);
        if (scene && window.dmxApp.updateTargetColorsFromScene) {
          window.dmxApp.updateTargetColorsFromScene(scene);
        }
      }
    }
    else if (msg.type === 'fade_progress') {
      // console.log('Fade progress:', msg.progress);
    }
    else if (msg.type === 'recall_scene') {
      // CORRECTION BUG : Quand une scène est rappelée depuis un autre client,
      // arrêter toute séquence en cours sur ce client
      if (window.dmxApp && window.dmxApp.sequenceEngine) {
        const wasPlaying = store.activeSequence !== null;
        if (wasPlaying) {
          debug.info('🛑 Séquence arrêtée car une scène a été lancée depuis un autre appareil');
          window.dmxApp.sequenceEngine.stop();
        }
      }
    }
    else if (msg.type === 'start_sequence') {
      // CORRECTION BUG : Quand une séquence est lancée depuis un autre client,
      // arrêter toute séquence en cours sur ce client
      if (window.dmxApp && window.dmxApp.sequenceEngine) {
        const wasPlaying = store.activeSequence !== null;
        if (wasPlaying && store.activeSequence.id !== msg.sequenceId) {
          debug.info('🛑 Séquence arrêtée car une autre séquence a été lancée depuis un autre appareil');
          window.dmxApp.sequenceEngine.stop();
        }
      }
    }
  }
  
  // REST API
  async loadSetup() {
    try {
      // OPTIMISATION : Timeout réduit à 3s pour le chargement initial
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/setup'), {}, 2, 500, 3000);
      if (res.ok) {
        const data = await res.json();
        
        // Mesurer la taille et notifier le tracker de progression
        
        store.setup = data;
        
        // Migration : ajouter d1/d2 aux fixtures qui ne les ont pas
        if (store.setup.fixtures) {
          store.setup.fixtures.forEach(fixture => {
            if (fixture.d1 === undefined) fixture.d1 = true;
            if (fixture.d2 === undefined) fixture.d2 = false;
          });
        }
        
        // Charger les locked channels (format sparse)
        if (data.lockedChannels) {
          // Réinitialiser tous les canaux à -1
          store.lockedChannels.fill(-1);
          // Appliquer les valeurs locked
          for (const [channel, value] of Object.entries(data.lockedChannels)) {
            const ch = parseInt(channel, 10);
            if (ch >= 0 && ch < 512) {
              store.lockedChannels[ch] = value;
            }
          }
        }
        
        // Charger les channel locks / manual override (format sparse)
        if (data.channelLocks) {
          // Réinitialiser tous les locks à false
          store.channelLocks.fill(false);
          // Appliquer les locks
          for (const [channel, locked] of Object.entries(data.channelLocks)) {
            const ch = parseInt(channel, 10);
            if (ch >= 0 && ch < 512 && locked) {
              store.channelLocks[ch] = true;
            }
          }
        }
        
        // Charger les valeurs des channel locks (format sparse)
        if (data.channelLockedValues) {
          // Réinitialiser toutes les valeurs à -1
          store.channelLockedValues.fill(-1);
          // Appliquer les valeurs locked
          for (const [channel, value] of Object.entries(data.channelLockedValues)) {
            const ch = parseInt(channel, 10);
            if (ch >= 0 && ch < 512 && value >= 0 && value <= 255) {
              store.channelLockedValues[ch] = value;
            }
          }
        }
        
        debug.verbose('Setup loaded:', store.setup);
      }
    } catch (err) {
      console.error('Failed to load setup:', err);
    }
  }
  
  async saveSetup() {
    try {
      // Créer payload avec setup + locked channels (format sparse)
      const payload = {
        ...store.setup,
        lockedChannels: {},
        channelLocks: {},
        channelLockedValues: {}
      };
      
      // Ajouter seulement les canaux locked (économie d'espace)
      for (let i = 0; i < 512; i++) {
        if (store.lockedChannels[i] !== -1) {
          payload.lockedChannels[i] = store.lockedChannels[i];
        }
        // Ajouter les channel locks (manual override)
        if (store.channelLocks[i]) {
          payload.channelLocks[i] = true;
        }
        // Ajouter les valeurs des channel locks
        if (store.channelLockedValues[i] !== -1) {
          payload.channelLockedValues[i] = store.channelLockedValues[i];
        }
      }
      
      const res = await fetch(this.getApiUrl('/api/dmx/setup'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        debug.info('Setup saved');
      }
    } catch (err) {
      console.error('Failed to save setup:', err);
    }
  }
  
  async loadScenes() {
    try {
      // OPTIMISATION : Timeout réduit à 3s pour le chargement initial
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/scenes'), {}, 2, 500, 3000);
      if (res.ok) {
        const data = await res.json();
        
        // Mesurer la taille et notifier le tracker de progression
        
        store.scenes = data.scenes || [];
        
        // Charger les dossiers de scènes (si présents)
        if (data.sceneFolders) {
          store.sceneFolders = {
            folders: data.sceneFolders.folders || [],
            order: data.sceneFolders.order || []
          };
          debug.verbose('📁 Scene folders loaded:', store.sceneFolders.folders.length, 'folders');
        } else {
          // Initialiser si absent
          store.sceneFolders = { folders: [], order: [] };
        }
        
        // Migration : ajouter locked: true par défaut aux scènes qui ne l'ont pas
        store.scenes.forEach(scene => {
          if (scene.locked === undefined) {
            scene.locked = true; // Locked par défaut
          }
        });
        
        // Migration : ajouter d1/d2 aux scènes qui ne les ont pas
        store.scenes.forEach(scene => {
          if (scene.d1 === undefined) scene.d1 = true;
          if (scene.d2 === undefined) scene.d2 = false;
        });
        
        debug.info('Scenes loaded:', store.scenes.length);
      }
    } catch (err) {
      console.error('Failed to load scenes:', err);
      // Initialiser un tableau vide si le chargement échoue
      store.scenes = [];
    }
  }
  
  async saveScenes() {
    debug.info('🔄 Début sauvegarde scènes...');
    const payload = JSON.stringify({
      version: '1.0', 
      scenes: store.scenes,
      sceneFolders: store.sceneFolders || { folders: [], order: [] }
    });
    debug.verbose(`📊 Taille payload: ${payload.length} bytes, ${store.scenes.length} scènes, ${(store.sceneFolders?.folders || []).length} dossiers`);
    
    try {
      debug.verbose('📡 Tentative sauvegarde directe...');
      const res = await fetch(this.getApiUrl('/api/dmx/scenes'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: payload
      });
      if (res.ok) {
        debug.info('✅ Scènes sauvegardées (méthode directe)');
        return;
      }
      console.warn(`⚠️ Sauvegarde directe échouée (status ${res.status}), fallback chunked...`);
    } catch (err) {
      console.warn('⚠️ Sauvegarde directe échouée (erreur réseau), fallback chunked:', err);
    }
    await this.saveScenesChunked(payload);
  }

  async saveScenesChunked(payload) {
    debug.info('📦 Début sauvegarde chunked...');
    const chunkSize = 12000;
    const totalLength = payload.length;
    const totalChunks = Math.ceil(totalLength / chunkSize);
    debug.verbose(`📊 ${totalChunks} chunks à envoyer (taille chunk: ${chunkSize} bytes)`);
    
    let offset = 0;
    let chunkIndex = 0;

    while (offset < totalLength) {
      const chunk = payload.slice(offset, offset + chunkSize);
      const mode = chunkIndex === 0 ? 'start' : 'append';
      debug.verbose(`📤 Envoi chunk ${chunkIndex + 1}/${totalChunks} (mode: ${mode}, taille: ${chunk.length} bytes)`);
      
      const res = await fetch(this.getApiUrl(`/api/dmx/scenes/chunk?mode=${mode}&index=${chunkIndex}&total=${totalChunks}`), {
        method: 'POST',
        headers: {'Content-Type': 'text/plain'},
        body: chunk
      });
      if (!res.ok) {
        console.error(`❌ Chunk ${chunkIndex} échoué (status ${res.status})`);
        throw new Error(`Chunk ${chunkIndex} failed with status ${res.status}`);
      }
      debug.verbose(`✅ Chunk ${chunkIndex + 1}/${totalChunks} envoyé`);
      offset += chunk.length;
      chunkIndex++;
    }

    debug.verbose('📤 Envoi message finish...');
    const finishRes = await fetch(this.getApiUrl('/api/dmx/scenes/chunk?mode=finish'), { method: 'POST' });
    if (!finishRes.ok) {
      console.error(`❌ Finish échoué (status ${finishRes.status})`);
      throw new Error(`Scenes finish chunk failed with status ${finishRes.status}`);
    }
    debug.info('✅ Scènes sauvegardées (méthode chunked)');
  }
  
  async loadSequences() {
    try {
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/sequences'));
      if (res.ok) {
        const data = await res.json();
        
        // Mesurer la taille et notifier le tracker de progression
        
        store.sequences = data.sequences || [];
        
        // Migration automatique: convertir anciennes steps (sceneId) en steps embarquées
        let migrationNeeded = false;
        store.sequences.forEach(seq => {
          if (!seq.steps) seq.steps = [];
          seq.steps.forEach(step => {
            // Migration: si step contient sceneId, convertir en step embarquée
            if (step.sceneId) {
              migrationNeeded = true;
              const scene = store.scenes.find(s => s.id === step.sceneId);
              if (scene) {
                step.fixtureStates = JSON.parse(JSON.stringify(scene.fixtureStates || {}));
                step.activeParams = JSON.parse(JSON.stringify(scene.activeParams || {}));
                step.fadeTime = step.fadeIn || scene.fadeTime || 0;
                step.hold = Math.max(100, step.hold || 1000);
                debug.verbose(`📦 Migration step: ${seq.name} - convertie depuis scène ${scene.name}`);
              } else {
                // Scène introuvable: créer step vide
                step.fixtureStates = {};
                step.activeParams = {};
                step.fadeTime = step.fadeIn || 0;
                step.hold = Math.max(100, step.hold || 1000);
                console.warn(`⚠️ Migration step: scène ${step.sceneId} introuvable, step vide créée`);
              }
              delete step.sceneId;
              delete step.fadeIn;
            }
            // Normaliser fadeIn -> fadeTime
            if (step.fadeIn !== undefined) {
              step.fadeTime = step.fadeIn;
              delete step.fadeIn;
              migrationNeeded = true;
            }
            // S'assurer que hold existe et respecte le minimum
            if (step.hold === undefined) {
              step.hold = 1000;
            } else {
              step.hold = Math.max(100, step.hold);
            }
            // S'assurer que fixtureStates et activeParams existent
            if (!step.fixtureStates) step.fixtureStates = {};
            if (!step.activeParams) step.activeParams = {};
          });
        });
        
        // Sauvegarder si migration effectuée
        if (migrationNeeded) {
          debug.info('💾 Migration des séquences effectuée, sauvegarde...');
          await this.saveSequences();
        }
        
        debug.info('Sequences loaded:', store.sequences.length);
      }
    } catch (err) {
      console.error('Failed to load sequences:', err);
      // Initialiser un tableau vide si le chargement échoue
      store.sequences = [];
    }
  }
  
  async saveSequences() {
    const payload = JSON.stringify({version: '1.0', sequences: store.sequences});
    const size = payload.length;
    
    // Utiliser chunked pour fichiers > 8KB (comme pour les scènes)
    if (size >= 8192) {
      debug.info(`📦 Sequences volumineuses (${size} bytes), utilisation mode chunked...`);
      await this._saveSequencesChunkedInternal(payload);
    } else {
      const res = await fetch(this.getApiUrl('/api/dmx/sequences'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: payload
      });
      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Failed to save sequences: ${res.status} ${res.statusText} - ${errorText}`);
      }
      debug.info('Sequences saved');
    }
  }
  
  async _saveSequencesChunkedInternal(payload) {
    debug.info('📦 Début sauvegarde sequences chunked...');
    const chunkSize = 12000;
    const totalLength = payload.length;
    const totalChunks = Math.ceil(totalLength / chunkSize);
    debug.verbose(`📊 ${totalChunks} chunks à envoyer (taille chunk: ${chunkSize} bytes)`);
    
    let offset = 0;
    let chunkIndex = 0;

    while (offset < totalLength) {
      const chunk = payload.slice(offset, offset + chunkSize);
      const mode = chunkIndex === 0 ? 'start' : 'append';
      debug.verbose(`📤 Envoi chunk ${chunkIndex + 1}/${totalChunks} (mode: ${mode}, taille: ${chunk.length} bytes)`);
      
      const res = await fetch(this.getApiUrl(`/api/dmx/sequences/chunk?mode=${mode}&index=${chunkIndex}&total=${totalChunks}`), {
        method: 'POST',
        headers: {'Content-Type': 'text/plain'},
        body: chunk
      });
      if (!res.ok) {
        console.error(`❌ Chunk ${chunkIndex} échoué (status ${res.status})`);
        throw new Error(`Chunk ${chunkIndex} failed with status ${res.status}`);
      }
      debug.verbose(`✅ Chunk ${chunkIndex + 1}/${totalChunks} envoyé`);
      offset += chunk.length;
      chunkIndex++;
    }

    debug.verbose('📤 Envoi message finish...');
    const finishRes = await fetch(this.getApiUrl('/api/dmx/sequences/chunk?mode=finish'), { method: 'POST' });
    if (!finishRes.ok) {
      console.error(`❌ Finish échoué (status ${finishRes.status})`);
      throw new Error(`Sequences finish chunk failed with status ${finishRes.status}`);
    }
    debug.info('✅ Sequences sauvegardées (méthode chunked)');
  }

  async loadSets() {
    try {
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/sets'));
      if (res.ok) {
        const data = await res.json();
        
        // Mesurer la taille et notifier le tracker de progression
        
        store.sets = data.sets || [];
        debug.info('Sets loaded:', store.sets.length);
      } else if (res.status === 404) {
        store.sets = [];
        debug.verbose('No sets file, starting empty');
      }
    } catch (err) {
      console.error('Failed to load sets:', err);
      store.sets = [];
    }
  }

  async saveSets() {
    const res = await fetch(this.getApiUrl('/api/dmx/sets'), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({version: '1.0', sets: store.sets})
    });
    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(`Failed to save sets: ${res.status} ${res.statusText} - ${errorText}`);
    }
    debug.info('Sets saved');
  }
  
  async loadCustomDesks() {
    try {
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/custom-desks'));
      if (res.ok) {
        const data = await res.json();
        
        // Mesurer la taille et notifier le tracker de progression
        
        if (data && data.customDesks && Array.isArray(data.customDesks)) {
          store.customDesks = data.customDesks;
          debug.info('✅ Custom Desks chargés:', store.customDesks.length);
        }
      } else {
        console.warn('⚠️ Fichier custom-desks.json non trouvé, utilisation des valeurs par défaut');
      }
    } catch (err) {
      console.error('❌ Erreur chargement custom-desks:', err);
    }
  }
  
  async saveCustomDesks() {
    try {
      const payload = JSON.stringify({
        customDesks: store.customDesks || []
      }, null, 2);
      debug.verbose(`💾 Sauvegarde custom desks (${payload.length} bytes)`);
      
      const res = await fetch(this.getApiUrl('/api/dmx/custom-desks'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: payload
      });
      
      if (res.ok) {
        debug.info('✅ Custom Desks sauvegardés');
      } else {
        console.error('❌ Erreur sauvegarde Custom Desks:', res.statusText);
      }
    } catch (err) {
      console.error('❌ Erreur API saveCustomDesks:', err);
    }
  }
  
  async loadLinks() {
    try {
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/links'));
      if (res.ok) {
        store.links = await res.json();
        debug.verbose('Links loaded:', store.links.length);
      } else if (res.status === 404) {
        store.links = [];
        debug.verbose('No links file, starting empty');
      }
    } catch (err) {
      console.error('Failed to load links:', err);
      store.links = [];
    }
  }
  
  async saveLinks() {
    try {
      const res = await fetch(this.getApiUrl('/api/dmx/links'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(store.links)
      });
      if (res.ok) {
        debug.info('Links saved');
      }
    } catch (err) {
      console.error('Failed to save links:', err);
    }
  }
  
  async loadVirtualDimmers() {
    try {
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/virtualdimmers'));
      if (res.ok) {
        const data = await res.json();
        
        // Mesurer la taille et notifier le tracker de progression
        
        store.virtualDimmers = data;
        debug.info('Virtual Dimmers loaded:', store.virtualDimmers.length);
      } else if (res.status === 404) {
        store.virtualDimmers = [];
        debug.verbose('No VDs file, starting empty');
      }
    } catch (err) {
      console.error('Failed to load virtual dimmers:', err);
      store.virtualDimmers = [];
    }
  }
  
  async saveVirtualDimmers() {
    try {
      const res = await fetch(this.getApiUrl('/api/dmx/virtualdimmers'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(store.virtualDimmers)
      });
      if (res.ok) {
        debug.info('Virtual Dimmers saved');
      }
    } catch (err) {
      console.error('Failed to save virtual dimmers:', err);
    }
  }
  
  async loadMidiMappings() {
    try {
      // OPTIMISATION : Timeout réduit à 3s pour le chargement initial
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/midi'), {}, 2, 500, 3000);
      if (res.ok) {
        const data = await res.json();
        
        // Mesurer la taille et notifier le tracker de progression
        
        if (data && data.midiMappings) {
          store.midiMappings = data.midiMappings;
          debug.info('✅ Mappings MIDI chargés:', Object.keys(store.midiMappings.faders || {}).length, 'faders,', Object.keys(store.midiMappings.scenes || {}).length, 'scènes');
          
          // Rafraîchir les LEDs des pads après le chargement (si MIDI est déjà initialisé)
          if (window.dmxApp && window.dmxApp.midiManager && window.dmxApp.midiManager.midiAccess) {
            setTimeout(() => {
              window.dmxApp.midiManager.refreshAllPadLEDs();
            }, 500);
          }
        }
      } else if (res.status === 404) {
        // Fichier non trouvé : initialiser avec des valeurs vides
        store.midiMappings = { faders: {}, scenes: {} };
        debug.verbose('Aucun fichier MIDI, initialisation avec valeurs vides');
      }
    } catch (err) {
      console.error('Failed to load MIDI mappings:', err);
      // En cas d'erreur, initialiser avec des valeurs vides
      store.midiMappings = { faders: {}, scenes: {} };
    }
  }
  
  async saveMidiMappings() {
    try {
      const res = await fetch(this.getApiUrl('/api/dmx/midi'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ version: '1.0', midiMappings: store.midiMappings })
      });
      if (res.ok) {
        debug.info('✅ Mappings MIDI sauvegardés');
      } else {
        console.error('❌ Erreur sauvegarde mappings MIDI:', res.statusText);
      }
    } catch (err) {
      console.error('❌ Erreur API saveMidiMappings:', err);
    }
  }
  
  async loadFixtureTypes() {
    try {
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/fixtures'), {}, 2, 500, 3000);
      if (res.ok) {
        const data = await res.json();
        const fixtureNames = data.fixtures || [];
        
        // CORRECTION : Charger les définitions par batch pour éviter de saturer l'ESP32
        // Limiter à 2 requêtes parallèles max avec un délai entre les batches
        store.fixtureTypes = [];
        const batchSize = 1; // Réduire à 1 pour éviter de surcharger l'ESP32
        const delayBetweenBatches = 200; // 200ms entre chaque requête pour laisser le temps à l'ESP32
        
        for (let i = 0; i < fixtureNames.length; i += batchSize) {
          const batch = fixtureNames.slice(i, i + batchSize);
          const definitions = await Promise.all(
            batch.map(name => this.loadFixtureDefinition(name))
          );
          
          // Ajouter les définitions valides
          definitions.forEach((def, index) => {
            if (def !== null) {
              // Ajouter le nom du fichier (en minuscules) comme identifiant de type
              // Cela garantit la cohérence avec les noms de fichiers
              def.typeId = batch[index].toLowerCase();
              store.fixtureTypes.push(def);
            }
          });
          
          // Délai entre les batches (sauf pour le dernier)
          if (i + batchSize < fixtureNames.length) {
            await new Promise(resolve => setTimeout(resolve, delayBetweenBatches));
          }
        }
        
        debug.info('Fixture types loaded:', store.fixtureTypes.length);
      }
    } catch (err) {
      console.error('Failed to load fixture types:', err);
      store.fixtureTypes = [];
    }
  }
  
  async loadFixtureDefinition(name) {
    // Charger depuis ESP32
    try {
      // Augmenter retries à 3 et timeout à 5s pour plus de robustesse au démarrage
      const res = await this.fetchWithRetry(this.getApiUrl(`/api/dmx/fixtures/${name}`), {}, 3, 300, 5000);
      if (res.ok) {
        const data = await res.json();
        
        return data;
      }
    } catch (err) {
      // Ne pas logger les erreurs de timeout comme des erreurs critiques (c'est normal au démarrage)
      if (err.message?.includes('Timeout')) {
        debug.verbose(`⏱️ Timeout lors du chargement de la définition ${name}, utilisation de la définition par défaut si disponible`);
      } else {
        console.error('Failed to load fixture definition:', name, err);
      }
    }
    return null;
  }
  
  async loadDMXState() {
    try {
      // OPTIMISATION : Timeout réduit à 3s pour le chargement initial
      const res = await this.fetchWithRetry(this.getApiUrl('/api/dmx/state'), {}, 2, 500, 3000);
      if (res.ok) {
        const data = await res.json();
        
        // Mesurer la taille et notifier le tracker de progression
        
        if (data.dmx && Array.isArray(data.dmx)) {
          // Copier les valeurs DMX dans le store
          for (let i = 0; i < 512; i++) {
            store.dmx[i] = data.dmx[i] || 0;
          }
          debug.verbose('DMX State loaded from ESP32');
        }
      }
    } catch (err) {
      console.error('Failed to load DMX state:', err);
    }
  }
  
  // WebSocket
  requestSync() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({type: 'sync_request'}));
    }
  }
  
  recallScene(sceneId, ignoreFade = false, fromSequence = false) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    
    // SOLUTION BLACKOUT : Dans l'onglet SCENES de l'éditeur en mode SCENE ISOLATION,
    // rappeler une scène BLACKOUT d'abord pour garantir l'isolation
    const scenesPage = window.dmxApp && window.dmxApp.scenesPage;
    const isInScenesEditor = (store.activeTab === 'scenes-matrix' && scenesPage && scenesPage.currentTab === 'scenes') && !fromSequence;
    const isSceneIsolationMode = store.scenePreviewMode === 'sceneIsolation';
    
    if (isInScenesEditor && isSceneIsolationMode) {
      // En mode Scene Isolation : rappeler d'abord une scène BLACKOUT complète
      debug.log(`🖤 Mode Scene Isolation: rappel BLACKOUT complet avant scène "${scene.name}"`);
      
      // Créer une scène BLACKOUT temporaire avec TOUTES les fixtures à zéro
      const blackoutSceneId = this.createBlackoutScene();
      
      // Rappeler la scène BLACKOUT (fade rapide de 10ms)
      this._recallSceneInternal(blackoutSceneId, false, false, 10); // fadeTime forcé à 10ms
      
      // Attendre 200ms puis rappeler la vraie scène
      setTimeout(() => {
        this._recallSceneInternal(sceneId, ignoreFade, fromSequence);
      }, 200);
      return;
    }
    
    // Mode normal (LIVE, DESKS, SEQUENCES, ou Live Context) : rappel direct sans blackout
    this._recallSceneInternal(sceneId, ignoreFade, fromSequence);
  }
  
  createBlackoutScene() {
    // Chercher si la scène BLACKOUT existe déjà
    const existingBlackout = store.scenes.find(s => s.id === '__INTERNAL_BLACKOUT__');
    if (existingBlackout) {
      return '__INTERNAL_BLACKOUT__';
    }
    
    // Créer une scène BLACKOUT avec toutes les fixtures à zéro
    const blackoutScene = {
      id: '__INTERNAL_BLACKOUT__',
      name: '[BLACKOUT INTERNE]',
      color: '#000000',
      fixtureStates: {},
      activeParams: {},
      fadeTime: 10,
      locked: true,
      d1: false,
      d2: false
    };
    
    // Ajouter toutes les fixtures avec tous leurs canaux à 0
    store.setup.fixtures.forEach(fixture => {
      const fixtureType = store.fixtureTypes.find(ft => {
        const ftType = ft.typeId || ft.name;
        return ftType.toLowerCase() === fixture.type.toLowerCase();
      });
      
      if (fixtureType && Array.isArray(fixtureType.channels)) {
        blackoutScene.fixtureStates[fixture.id] = {};
        fixtureType.channels.forEach(channel => {
          blackoutScene.fixtureStates[fixture.id][channel.name] = 0;
        });
        // Activer tous les paramètres pour cette fixture
        fixtureType.channels.forEach(channel => {
          const paramKey = `${fixture.id}.${channel.name}`;
          blackoutScene.activeParams[paramKey] = true;
        });
      }
    });
    
    // Ajouter la scène au store (sans sauvegarder sur l'ESP32)
    store.scenes.push(blackoutScene);
    
    return '__INTERNAL_BLACKOUT__';
  }
  
  _recallSceneInternal(sceneId, ignoreFade = false, fromSequence = false, forcedFadeTime = null) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    
    debug.log(`🎬 recallScene(${sceneId}) - "${scene.name}"`);
    debug.log(`  📋 fixtureStates keys: ${scene.fixtureStates ? Object.keys(scene.fixtureStates).join(', ') : 'NONE'}`);
    
    // DEBUG: Afficher les NOMS des fixtures dans la scène
    if (scene.fixtureStates) {
      debug.log(`  📋 Fixtures dans la scène :`);
      Object.keys(scene.fixtureStates).forEach(fxId => {
        const fx = store.setup.fixtures.find(f => f.id === fxId);
        if (fx) {
          const channels = Object.keys(scene.fixtureStates[fxId]).join(', ');
          debug.log(`    - ${fx.name} (${fxId}): ${channels}`);
        } else {
          debug.log(`    - ⚠️ Fixture ${fxId} introuvable dans setup`);
        }
      });
    }
    
    // DEBUG: Afficher les valeurs actuelles des fixtures LARGE avant le rappel
    const largeVD = store.setup.fixtures.find(f => f.name === 'LARGE');
    if (largeVD && largeVD.vdTargets) {
      debug.log(`  🔍 AVANT rappel - Fixtures LARGE:`);
      largeVD.vdTargets.forEach(t => {
        const fx = store.setup.fixtures.find(f => f.id === t.fixtureId);
        if (fx) {
          const paramVal = fx.params?.[t.param];
          const dmxCh = fx.startAddress; // Simplified - assumes first channel
          const dmxVal = store.dmx[dmxCh - 1];
          debug.log(`    ${fx.name}.${t.param}: params=${paramVal}, store.dmx[${dmxCh-1}]=${dmxVal}`);
        }
      });
    }
    
    // ⚠️ CRUCIAL: Sauvegarder lastRecalledSceneId AVANT de le mettre à jour
    const previousSceneId = store.lastRecalledSceneId;
    
    // Si on est en mode LINKS et qu'on change de scène : sauvegarder les links de la scène précédente
    if (store.editMode === 'links' && previousSceneId && previousSceneId !== sceneId) {
      const previousScene = store.scenes.find(s => s.id === previousSceneId);
      if (previousScene) {
        previousScene.links = JSON.parse(JSON.stringify(store.links || []));
        debug.verbose(`💾 Links sauvegardés dans scène précédente ${previousSceneId}:`, previousScene.links.length);
      }
    }
    
    // Tracker la scène actuellement active (mise à jour APRÈS la sauvegarde)
    store.lastRecalledSceneId = sceneId;
    
    // 1. Restaurer les Links de la scène (si présents)
    if (scene.links) {
      store.links = JSON.parse(JSON.stringify(scene.links));
      debug.verbose('🔗 Links restaurés depuis la scène:', store.links.length);
      
      // CORRECTION : Mettre à jour les visuels des links si le mode LINKS est actif
      if (store.editMode === 'links' && window.dmxApp && window.dmxApp.updateLinkVisuals) {
        setTimeout(() => {
          window.dmxApp.updateLinkVisuals();
        }, 50);
      }
    }
    
    // 2. Mettre à jour les valeurs logiques locales (fixtures.params)
    // CORRECTION PROBLÈME 2 : ne PAS écraser store.dmx avant le fade pour éviter le flash noir
    // On met seulement à jour targetColor et on rafraîchit les visuels; le WebSocket fera évoluer store.dmx
    if (scene.fixtureStates) {
      // Mettre à jour les fixtures.params et targetColor pour les RGB
      Object.entries(scene.fixtureStates).forEach(([fixtureId, channels]) => {
        const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
        if (!fixture) return;

        if (!fixture.params) fixture.params = {};

        const fixtureType = store.fixtureTypes.find(ft => {
          const ftType = ft.typeId || ft.name;
          return ftType.toLowerCase() === fixture.type.toLowerCase();
        });
        if (!fixtureType || !Array.isArray(fixtureType.channels)) return;

        // Parcourir les canaux et vérifier si des canaux RGB sont actifs
        const isRgbFixture = fixtureType.hasColorPicker;
        let rgbActive = false;
        let r = 0, g = 0, b = 0;
        
        Object.entries(channels || {}).forEach(([channelName, sceneValue]) => {
          const paramKey = `${fixtureId}.${channelName}`;
          const isActive = !scene.activeParams || Object.keys(scene.activeParams).length === 0 || scene.activeParams[paramKey] === true;
          if (!isActive) return;

          // CORRECTION CHANNEL LOCKS : Vérifier si le canal DMX est locké
          // Trouver l'index du canal dans le type de fixture
          const channelDef = fixtureType.channels.find(ch => ch.name === channelName);
          if (channelDef) {
            const dmxChannel = fixture.startAddress + (channelDef.index - 1);
            const dmxIdx = dmxChannel - 1;
            
            // Si le canal est locké, ne pas mettre à jour fixture.params
            if (store.channelLocks[dmxIdx]) {
              debug.verbose(`🔒 Canal ${dmxChannel} (${fixture.name}.${channelName}) locké, valeur non mise à jour`);
              return; // Ignorer cette mise à jour
            }
          }

          // Mettre à jour la valeur logique de la fixture (peut être 0)
          // Plus de filtrage sur scene.channels : si le paramètre est dans fixtureStates, on l'applique
          fixture.params[channelName] = sceneValue;
          
          // Si c'est une fixture RGB, collecter les valeurs RGB pour targetColor
          if (isRgbFixture) {
            const rCh = fixtureType.channels.find(ch => ch.color === 'red');
            const gCh = fixtureType.channels.find(ch => ch.color === 'green');
            const bCh = fixtureType.channels.find(ch => ch.color === 'blue');
            
            if (channelName === rCh?.name && sceneValue > 0) {
              r = sceneValue;
              rgbActive = true;
            } else if (channelName === gCh?.name && sceneValue > 0) {
              g = sceneValue;
              rgbActive = true;
            } else if (channelName === bCh?.name && sceneValue > 0) {
              b = sceneValue;
              rgbActive = true;
            }
          }
        });
        
        // Mettre à jour targetColor SEULEMENT si des canaux RGB sont actifs dans la scène
        if (isRgbFixture && rgbActive) {
          fixture.params.targetColor = { r, g, b };
        }
      });
      
      // Mettre à jour immédiatement les color pickers et faders (sans toucher store.dmx)
      if (window.dmxApp && window.dmxApp.colorPicker && window.dmxApp.colorPicker.updateAllColorPreviews) {
        window.dmxApp.colorPicker.updateAllColorPreviews();
      }
      
      // Mettre à jour tous les faders RGB (mode compact et mode complet)
      // Calculer fadeTime une seule fois pour toutes les fixtures
      const fadeTime = forcedFadeTime !== null ? forcedFadeTime : (ignoreFade ? 0 : (scene.fadeTime || 1000));
      
      store.setup.fixtures.forEach(fx => {
        const fxType = store.fixtureTypes.find(ft => {
          const ftType = ft.typeId || ft.name;
          return ftType.toLowerCase() === fx.type.toLowerCase();
        });
        if (fxType && fxType.hasColorPicker && store.mode === 'LIVE') {
          const sceneFixtureState = scene.fixtureStates[fx.id];
          
          if (store.rgbDisplayMode === 'compact') {
            // Mode compact : mettre à jour le fader d'intensité
            if (window.dmxApp.updateIntensityFaderColor) {
              // Calculer targetColor et targetIntensity depuis les valeurs de la scène
              let targetColor = fx.params?.targetColor;
              let targetIntensity = 0;
              
              if (sceneFixtureState) {
                const rCh = fxType.channels.find(ch => ch.color?.toLowerCase() === 'red');
                const gCh = fxType.channels.find(ch => ch.color?.toLowerCase() === 'green');
                const bCh = fxType.channels.find(ch => ch.color?.toLowerCase() === 'blue');
                
                if (rCh && gCh && bCh) {
                  // Lire directement depuis fixtureStates (peut être 0)
                  const r = sceneFixtureState[rCh.name] || 0;
                  const g = sceneFixtureState[gCh.name] || 0;
                  const b = sceneFixtureState[bCh.name] || 0;
                  targetIntensity = Math.max(r, g, b);
                  
                  // Calculer targetColor depuis les valeurs de la scène
                  // Si l'intensité est > 0, normaliser pour obtenir la couleur de base
                  if (targetIntensity > 0) {
                    const factor = 255 / targetIntensity;
                    targetColor = {
                      r: Math.min(255, Math.round(r * factor)),
                      g: Math.min(255, Math.round(g * factor)),
                      b: Math.min(255, Math.round(b * factor))
                    };
                  } else {
                    // Si l'intensité est 0, utiliser la couleur précédente ou blanc par défaut
                    targetColor = targetColor || { r: 255, g: 255, b: 255 };
                  }
                  
                  // Mettre à jour fixture.params.targetColor pour la cohérence
                  if (!fx.params) fx.params = {};
                  fx.params.targetColor = targetColor;
                }
              }
              
              window.dmxApp.updateIntensityFaderColor(fx.id, {
                intensity: targetIntensity > 0 ? targetIntensity : undefined, // Passer l'intensité cible pour éviter le saut
                colors: targetColor ? { r: targetColor.r, g: targetColor.g, b: targetColor.b } : undefined,
                force: true,
                fadeDuration: fadeTime // AJOUT : passer la durée du fade pour animer le fader
              });
            }
          } else if (store.rgbDisplayMode === 'full') {
            // Mode complet : mettre à jour les faders RGB individuels
            if (window.dmxApp.updateFullModeRgbFaders && sceneFixtureState) {
              window.dmxApp.updateFullModeRgbFaders(fx.id, sceneFixtureState, fadeTime);
            }
          }
        }
      });
    }

    // 3. Envoyer les valeurs DMX au serveur (avec Virtual Dimmers appliqués)
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      // Nouvelle structure: convertir fixtureStates en values DMX
      let logicalValues = {};
      
      if (scene.fixtureStates) {
        // Nouvelle structure: convertir les états de fixtures en valeurs DMX
        logicalValues = window.dmxApp.scenesManager.fixtureStatesToDmxValues(scene.fixtureStates, scene.activeParams);
        debug.log(`  📤 fixtureStatesToDmxValues returned ${Object.keys(logicalValues).length} channels`);
        // DEBUG: Afficher TOUS les canaux DMX envoyés
        const channels = Object.keys(logicalValues).map(ch => `${ch}=${logicalValues[ch]}`).join(', ');
        debug.log(`  📤 Canaux DMX: ${channels}`);
      } else if (scene.values) {
        // Ancienne structure: utiliser directement les valeurs DMX (rétrocompatibilité)
        logicalValues = scene.values;
        debug.verbose('Scene recalled (legacy DMX-based):', scene.name);
      } else {
        console.error('Scene has neither fixtureStates nor values:', scene.name);
        return;
      }
      
      // Les valeurs retournées par fixtureStatesToDmxValues sont des valeurs LOGIQUES (sans virtual dimmers)
      // Les virtual dimmers seront appliqués côté serveur (ESP32)
      
      // Mode Live Context : envoyer seulement les canaux définis dans la scène (pas de blackout)
      // Les canaux lockés ne sont pas envoyés (gérés par le serveur)
      const finalValues = {};
      for (const [chStr, val] of Object.entries(logicalValues)) {
        const ch = parseInt(chStr, 10);
        if (!store.channelLocks[ch - 1]) {
          finalValues[chStr] = val;
        }
      }
      
      const finalFadeTime = forcedFadeTime !== null ? forcedFadeTime : (ignoreFade ? 0 : (scene.fadeTime || 1000));
      debug.log(`  🚀 Envoi recall_scene avec ${Object.keys(finalValues).length} valeurs, fadeTime=${finalFadeTime}`);
      
      this.ws.send(JSON.stringify({
        type: 'recall_scene',
        id: sceneId,
        values: finalValues,
        fadeTime: finalFadeTime,
        fromSequence: fromSequence  // CORRECTION: Flag pour ne pas broadcaster si c'est une séquence
      }));
      
      // DEBUG: Afficher les valeurs APRÈS le rappel
      setTimeout(() => {
        if (largeVD && largeVD.vdTargets) {
          debug.log(`  🔍 APRÈS rappel (100ms) - Fixtures LARGE:`);
          largeVD.vdTargets.forEach(t => {
            const fx = store.setup.fixtures.find(f => f.id === t.fixtureId);
            if (fx) {
              const paramVal = fx.params?.[t.param];
              const dmxCh = fx.startAddress;
              const dmxVal = store.dmx[dmxCh - 1];
              debug.log(`    ${fx.name}.${t.param}: params=${paramVal}, store.dmx[${dmxCh-1}]=${dmxVal}`);
            }
          });
        }
      }, 100);
    }
    
    // CORRECTION : Mettre à jour les visuels des Virtual Dimmers si le mode VIRTUAL DIMMERS est actif
    // (les virtual dimmers sont dans store.setup.fixtures, pas dans scene.links, donc on les met à jour après)
    if (store.editMode === 'virtualDimmers' && window.dmxApp && window.dmxApp.updateVdVisuals) {
      setTimeout(() => {
        window.dmxApp.updateVdVisuals();
      }, 50);
    }
  }
  
  // Envoyer un message pour verrouiller/déverrouiller un canal
  sendChannelLock(channel, value) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    
    this.ws.send(JSON.stringify({
      type: 'set_channel_lock',
      channel: channel,
      value: value  // -1 = unlock, 0-255 = lock value
    }));
  }
  
  // Envoyer un message pour déverrouiller tous les canaux
  sendClearAllChannelLocks() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    
    this.ws.send(JSON.stringify({
      type: 'clear_all_channel_locks'
    }));
  }
  
  // Sauvegarder l'état actuel comme une scène avant d'entrer en mode Scene Isolation
  saveDmxStateBeforeIsolation() {
    debug.info('💾 Sauvegarde de l\'état actuel avant mode Scene Isolation...');
    
    // Créer une scène temporaire avec l'état actuel de TOUTES les fixtures
    const snapshotScene = {
      id: '__STATE_BEFORE_ISOLATION__',
      name: '[État avant isolation]',
      color: '#888888',
      fixtureStates: {},
      activeParams: {},
      fadeTime: 500,
      locked: true,
      d1: false,
      d2: false
    };
    
    // Capturer l'état actuel de chaque fixture
    store.setup.fixtures.forEach(fixture => {
      const fixtureType = store.fixtureTypes.find(ft => {
        const ftType = ft.typeId || ft.name;
        return ftType.toLowerCase() === fixture.type.toLowerCase();
      });
      
      if (fixtureType && Array.isArray(fixtureType.channels) && fixture.params) {
        snapshotScene.fixtureStates[fixture.id] = {};
        
        // Copier les valeurs actuelles de fixture.params
        fixtureType.channels.forEach(channel => {
          const currentValue = fixture.params[channel.name];
          if (currentValue !== undefined) {
            snapshotScene.fixtureStates[fixture.id][channel.name] = currentValue;
          }
          // Activer tous les paramètres
          const paramKey = `${fixture.id}.${channel.name}`;
          snapshotScene.activeParams[paramKey] = true;
        });
      }
    });
    
    // Sauvegarder cette scène dans store (sans l'ajouter à la liste visible)
    store.stateBeforeIsolation = snapshotScene;
    debug.info(`💾 État sauvegardé : ${Object.keys(snapshotScene.fixtureStates).length} fixtures capturées`);
  }
  
  // Restaurer l'état précédent après avoir quitté le mode Scene Isolation
  restoreDmxStateBeforeIsolation() {
    if (!store.stateBeforeIsolation) {
      debug.warn('⚠️ Pas d\'état sauvegardé à restaurer');
      return;
    }
    
    debug.info('🔄 Restauration de l\'état avant Scene Isolation...');
    
    // Ajouter temporairement la scène au store
    const restoreSceneId = store.stateBeforeIsolation.id;
    const existingIndex = store.scenes.findIndex(s => s.id === restoreSceneId);
    if (existingIndex === -1) {
      store.scenes.push(store.stateBeforeIsolation);
    }
    
    // Rappeler cette scène normalement (avec fade de 500ms)
    this._recallSceneInternal(restoreSceneId, false, false, 500);
    
    // Nettoyer après la restauration (setTimeout pour laisser le rappel se faire)
    setTimeout(() => {
      const idx = store.scenes.findIndex(s => s.id === restoreSceneId);
      if (idx !== -1) {
        store.scenes.splice(idx, 1);
      }
      store.stateBeforeIsolation = null;
    }, 600);
  }
}

