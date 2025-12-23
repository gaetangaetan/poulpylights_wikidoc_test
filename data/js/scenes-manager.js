// Gestion des scènes (création, sauvegarde, édition)
import { store } from './store.js';
import { debug } from './debug.js';

export class ScenesManager {
  constructor(api) {
    this.api = api;
    this.pendingSave = false; // Flag pour indiquer qu'il y a des changements non sauvegardés
    const defaultFolderLabel =
      (typeof window !== 'undefined' && window.DEFAULT_SCENE_FOLDER) || 'Reste';
    this.DEFAULT_FOLDER_KEY = '__unsorted__';
    this.DEFAULT_FOLDER_LABEL = defaultFolderLabel;
    this.DEFAULT_FOLDER = this.DEFAULT_FOLDER_KEY;
    if (typeof window !== 'undefined') {
      window.DEFAULT_SCENE_FOLDER = defaultFolderLabel;
    }
  }
  
  getScenesPageManager() {
    if (typeof window === 'undefined') {
      return null;
    }
    return window.dmxApp?.scenesPage || null;
  }

  normalizeFolderValue(value) {
    const scenesPage = this.getScenesPageManager();
    if (scenesPage?.normalizeFolderName) {
      return scenesPage.normalizeFolderName(value);
    }
    if (value === null || value === undefined) {
      return this.DEFAULT_FOLDER_KEY;
    }
    const trimmed = String(value).trim();
    return trimmed.length === 0 ? this.DEFAULT_FOLDER_KEY : trimmed;
  }

  getFolderDisplayValue(key) {
    const scenesPage = this.getScenesPageManager();
    if (scenesPage?.getFolderDisplayName) {
      return scenesPage.getFolderDisplayName(key);
    }
    if (key === this.DEFAULT_FOLDER_KEY) {
      return this.DEFAULT_FOLDER_LABEL;
    }
    return key;
  }

  // Sauvegarder toutes les scènes (appelé automatiquement)
  async saveAllScenes() {
    if (!this.pendingSave) {
      debug.verbose('Aucune modification de scène à sauvegarder');
      return;
    }
    
    debug.info('💾 Sauvegarde automatique de toutes les scènes...');
    const payload = JSON.stringify({version: '1.0', scenes: store.scenes});
    await this.api.saveScenesChunked(payload);
    this.pendingSave = false;
    debug.info('✅ Scènes sauvegardées avec succès');
  }
  
  // Afficher modal de création de scène
  showCreateSceneModal() {
    const modal = document.getElementById('create-scene-modal');
    if (!modal) {
      this.createSceneModal();
    }
    
    // Capturer l'état actuel
    this.captureCurrentState();
    
    // Remplir le datalist avec les dossiers existants
    this.updateFolderDatalist();
    
    document.getElementById('create-scene-modal').classList.add('active');
  }

  // Mettre à jour le datalist des dossiers
  updateFolderDatalist() {
    const datalist = document.getElementById('scene-folders-list');
    if (!datalist) return;

    const folders = new Set();
    (store.scenes || []).forEach(scene => {
      const normalized = this.normalizeFolderValue(scene.folder);
      folders.add(normalized);
    });
    folders.add(this.DEFAULT_FOLDER_KEY);

    const entries = Array.from(folders).map(key => ({
      key,
      label: this.getFolderDisplayValue(key)
    }));

    entries.sort((a, b) => a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' }));

    datalist.innerHTML = '';
    entries.forEach(({ label }) => {
      const option = document.createElement('option');
      option.value = label;
      datalist.appendChild(option);
    });
  }

  // Mettre à jour le datalist des dossiers pour l'édition
  updateEditFolderDatalist() {
    const datalist = document.getElementById('edit-scene-folders-list');
    if (!datalist) return;

    const folders = new Set();
    (store.scenes || []).forEach(scene => {
      const normalized = this.normalizeFolderValue(scene.folder);
      folders.add(normalized);
    });
    folders.add(this.DEFAULT_FOLDER_KEY);

    const entries = Array.from(folders).map(key => ({
      key,
      label: this.getFolderDisplayValue(key)
    }));

    entries.sort((a, b) => a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' }));

    datalist.innerHTML = '';
    entries.forEach(({ label }) => {
      const option = document.createElement('option');
      option.value = label;
      datalist.appendChild(option);
    });
  }
  
  // Créer le modal de création de scène
  createSceneModal() {
    const modal = document.createElement('div');
    modal.id = 'create-scene-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <h2>Créer une Scène</h2>
          <button class="modal-close" onclick="dmxApp.scenesManager.closeModal('create-scene-modal')">×</button>
        </div>
        <div class="modal-body">
          <div class="scene-capture-info">
            <h4>État Capturé</h4>
            <div id="captured-channels" class="scene-capture-channels"></div>
          </div>
          
          <div class="form-row">
            <label>Nom de la Scène</label>
            <input type="text" id="scene-name" placeholder="Ex: Warm Red" value="Scene ${store.scenes.length + 1}">
          </div>
          
          <div class="form-row-inline">
            <div class="form-row">
              <label>Couleur</label>
              <input type="color" id="scene-color" value="#667eea">
            </div>
            <div class="form-row">
              <label>Fade Time (ms)</label>
              <input type="number" id="scene-fade-time" min="0" max="10000" step="100" value="1000">
            </div>
          </div>

          <div class="form-row">
            <label>Dossier</label>
            <input type="text" id="scene-folder" placeholder="Nom du dossier (optionnel)" list="scene-folders-list">
            <datalist id="scene-folders-list"></datalist>
          </div>

          <div class="form-row include-base-set-row">
            <label class="checkbox-inline">
              <input type="checkbox" id="scene-include-base-set" checked>
              Afficher dans le deck principal
            </label>
          </div>
          
          <div id="create-scene-error" class="error-message" style="display:none"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="dmxApp.scenesManager.closeModal('create-scene-modal')">Annuler</button>
          <button class="btn btn-primary" onclick="dmxApp.scenesManager.saveScene()">Sauvegarder</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    
    // Fermer au clic sur overlay (mais pas si on vient d'un drag)
    let dragStartedInside = false;
    const sceneNameInput = document.getElementById('scene-name');
    if (sceneNameInput) {
      sceneNameInput.addEventListener('mousedown', () => {
        dragStartedInside = true;
      });
      sceneNameInput.addEventListener('touchstart', () => {
        dragStartedInside = true;
      });
    }
    
    modal.addEventListener('click', (e) => {
      if (e.target === modal && !dragStartedInside) {
        this.closeModal('create-scene-modal');
      }
      dragStartedInside = false;
    });
    
    document.addEventListener('mouseup', () => {
      setTimeout(() => { dragStartedInside = false; }, 100);
    });
    document.addEventListener('touchend', () => {
      setTimeout(() => { dragStartedInside = false; }, 100);
    });
  }
  
  // Initialiser activeParams avec TOUS les paramètres actifs par défaut
  initializeActiveParams(fixtureStates) {
    const activeParams = {};
    
    for (const [fixtureId, channels] of Object.entries(fixtureStates)) {
      for (const [paramName, value] of Object.entries(channels)) {
        const paramKey = `${fixtureId}.${paramName}`;
        // Activer TOUS les paramètres par défaut
        activeParams[paramKey] = true;
      }
    }
    
    return activeParams;
  }
  
  // Capturer l'état actuel des fixtures
  captureCurrentState() {
    const container = document.getElementById('captured-channels');
    if (!container) return;
    
    container.innerHTML = '';
    
    // Parcourir toutes les fixtures et capturer leurs états
    const fixtureStates = this.captureFixtureStates();
    
    if (Object.keys(fixtureStates).length === 0) {
      container.innerHTML = '<div style="color: #888;">Aucune fixture configurée</div>';
      return;
    }
    
    // Afficher les fixtures avec des valeurs non nulles
    for (const [fixtureId, channels] of Object.entries(fixtureStates)) {
      const fixture = store.setup.fixtures.find(f => String(f.id) === String(fixtureId));
      if (!fixture) continue;
      
      const hasNonZeroValues = Object.values(channels).some(v => v > 0);
      if (!hasNonZeroValues) continue;
      
      const div = document.createElement('div');
      div.style.marginBottom = '8px';
      
      const title = document.createElement('strong');
      title.textContent = fixture.name + ': ';
      div.appendChild(title);
      
      const values = Object.entries(channels)
        .filter(([ch, val]) => val > 0)
        .map(([ch, val]) => `${ch}=${val}`)
        .join(', ');
      
      const span = document.createElement('span');
      span.textContent = values;
      span.style.color = '#888';
      div.appendChild(span);
      
      container.appendChild(div);
    }
    
    // Si aucune fixture n'a de valeurs
    if (container.children.length === 0) {
      container.innerHTML = '<div style="color: #888;">Toutes les fixtures sont à 0</div>';
    }
  }
  
  // Capturer les états de toutes les fixtures
  captureFixtureStates() {
    const fixtureStates = {};
    
    for (const fixture of store.setup.fixtures) {
      // CORRECTION BUG : Ignorer les Virtual Dimmers (pas de fixtures DMX physiques)
      if (fixture.type === 'virtualDimmer') {
        continue;
      }
      
      const channels = {};
      
      // Trouver le type de fixture
      const fixtureType = store.fixtureTypes.find(ft => ft.name.toLowerCase() === fixture.type.toLowerCase());
      
      if (!fixtureType) {
        console.warn(`Type de fixture ${fixture.type} non trouvé pour ${fixture.name}`);
        continue;
      }
      
      // Parcourir tous les canaux de la fixture
      fixtureType.channels.forEach((channelDef) => {
        const channelName = channelDef.name;
        
        // CORRECTION CRITIQUE : Utiliser fixture.params (source de vérité en mode EDIT)
        // au lieu de store.dmx (qui n'est pas mis à jour en mode EDIT)
        let channelValue = 0;
        
        if (fixture.params && fixture.params.hasOwnProperty(channelName)) {
          // Priorité aux params (mode EDIT)
          channelValue = fixture.params[channelName] || 0;
        } else {
          // Fallback : lire depuis store.dmx (mode LIVE via WebSocket)
          // IMPORTANT : Utiliser channelDef.index (1-based dans JSON) - 1 pour obtenir l'offset
          const dmxAddress = fixture.startAddress + (channelDef.index - 1);
          channelValue = store.dmx[dmxAddress - 1] || 0;
        }
        
        channels[channelName] = channelValue;
      });
      
      fixtureStates[fixture.id] = channels;
    }
    
    return fixtureStates;
  }
  
  // Sauvegarder la scène
  async saveScene() {
    const errorDiv = document.getElementById('create-scene-error');
    errorDiv.style.display = 'none';
    
    // Validation
    const name = document.getElementById('scene-name').value.trim();
    if (!name) {
      errorDiv.textContent = 'Veuillez entrer un nom pour la scène';
      errorDiv.style.display = 'block';
      return;
    }
    
    const color = document.getElementById('scene-color').value;
    const fadeTime = parseInt(document.getElementById('scene-fade-time').value);
    const folderInput = document.getElementById('scene-folder');
    const folderValue = folderInput ? folderInput.value.trim() : '';
    const folder = this.normalizeFolderValue(folderValue);
    
    // Capturer les états des fixtures
    const fixtureStates = this.captureFixtureStates();
    
    if (Object.keys(fixtureStates).length === 0) {
      errorDiv.textContent = 'Aucune fixture configurée - impossible de créer une scène';
      errorDiv.style.display = 'block';
      return;
    }
    
    // Vérifier qu'au moins une fixture a des valeurs non nulles
    // DÉSACTIVÉ : Permettre la création de scènes vides
    // const hasNonZeroValues = Object.values(fixtureStates).some(channels => 
    //   Object.values(channels).some(v => v > 0)
    // );
    // 
    // if (!hasNonZeroValues) {
    //   errorDiv.textContent = 'Toutes les fixtures sont à 0 - impossible de créer une scène vide';
    //   errorDiv.style.display = 'block';
    //   return;
    // }
    
    // Créer la scène
    const newScene = {
      id: 'scene_' + Date.now(),
      name: name,
      color: color,
      fadeTime: fadeTime,
      flashMode: false,        // Désactivé par défaut
      fadeOutTime: fadeTime,   // Même durée que fade-in par défaut
      fixtureStates: fixtureStates,  // Nouvelle structure !
      links: [],  // Nouvelle scène = pas de links par défaut
      d1: true,  // Visible sur DESK 1 par défaut
      d2: false,  // Pas visible sur DESK 2 par défaut
      activeParams: this.initializeActiveParams(fixtureStates),  // Initialiser les paramètres actifs
      folder
    };
    
    // Ajouter au store
    store.scenes.push(newScene);
      debug.info('📝 Nouvelle scène ajoutée au store:', newScene.id, 'folder:', newScene.folder);
    
    // Marquer pour sauvegarde différée (comme saveEditedScene)
    // NE PAS sauvegarder immédiatement pour éviter de bloquer l'ESP32
    this.pendingSave = true;
      debug.verbose('✅ Scène marquée pour sauvegarde différée (pendingSave = true)');

    const includeBaseSetInput = document.getElementById('scene-include-base-set');
    const includeInBaseSet = includeBaseSetInput ? includeBaseSetInput.checked : true;
    if (window.dmxApp && window.dmxApp.setsManager) {
      await window.dmxApp.setsManager.setSceneInBaseSet(newScene.id, includeInBaseSet);
    }
    
    // Fermer modal
    this.closeModal('create-scene-modal');
    
    // Mettre à jour le datalist des dossiers
    this.updateFolderDatalist();
    
    // Rafraîchir UNIQUEMENT la liste des scènes dans l'onglet Scenes (pas de renderScenes global)
    if (window.dmxApp && window.dmxApp.scenesPage && window.dmxApp.scenesPage.renderSelector) {
      window.dmxApp.scenesPage.renderSelector();
    }
    
    // Déclencher une mise à jour différée des fixtures pour éviter surcharge
    setTimeout(() => {
      if (window.renderScenes) {
        window.renderScenes();
      }
      if (window.dmxApp && window.dmxApp.renderFixtures) {
        window.dmxApp.renderFixtures();
      }
    }, 100);
  }
  
  // Convertir les états de fixtures en valeurs DMX (pour rappel de scène)
  // Envoie la valeur de la scène pour les paramètres actifs,
  // et la valeur ACTUELLE pour les paramètres désactivés (pour ne pas les modifier)
  // IMPORTANT : Parcourir TOUS les paramètres de TOUTES les fixtures utilisées dans la scène
  fixtureStatesToDmxValues(fixtureStates, activeParams = {}) {
    const values = {};
    
    // Parcourir toutes les fixtures utilisées dans la scène
    for (const fixtureId of Object.keys(fixtureStates)) {
      // Trouver la fixture dans le setup actuel
      const fixture = store.setup.fixtures.find(f => String(f.id) === String(fixtureId));
      if (!fixture) {
        console.warn(`Fixture ${fixtureId} non trouvée dans le setup actuel`);
        continue;
      }
      
      // CORRECTION BUG : Ignorer les Virtual Dimmers (pas de fixtures DMX physiques)
      if (fixture.type === 'virtualDimmer') {
        continue;
      }
      
      // Trouver la définition du type de fixture
      const fixtureType = store.fixtureTypes.find(ft => ft.name.toLowerCase() === fixture.type.toLowerCase());
      if (!fixtureType) {
        console.warn(`Type de fixture ${fixture.type} non trouvé`);
        continue;
      }
      
      // Parcourir TOUS les canaux de la fixture (pas seulement ceux dans la scène)
      fixtureType.channels.forEach((channel, channelIndex) => {
        const channelName = channel.name;
        const paramKey = `${fixtureId}.${channelName}`;
        const dmxAddress = fixture.startAddress + channelIndex;
        
        if (dmxAddress < 1 || dmxAddress > 512) return;
        
        // Vérifier si ce paramètre existe dans la scène
        const sceneChannels = fixtureStates[fixtureId];
        const hasSceneValue = sceneChannels && sceneChannels.hasOwnProperty(channelName);
        
        if (hasSceneValue) {
          // Paramètre présent dans la scène
          const sceneValue = sceneChannels[channelName];
          const isActive = !activeParams || Object.keys(activeParams).length === 0 || activeParams[paramKey] === true;
          
          if (isActive) {
            // Paramètre actif : envoyer la valeur logique de la scène (SANS virtual dimmers)
            // Les virtual dimmers seront appliqués côté serveur
            values[dmxAddress] = sceneValue;
          } else {
            // Paramètre désactivé : envoyer la valeur logique ACTUELLE (depuis fixture.params)
            // Note: On ne peut pas utiliser store.dmx car c'est la valeur finale (avec VD)
            // On doit utiliser la valeur logique de la fixture
            const currentFixture = store.setup.fixtures.find(f => String(f.id) === String(fixtureId));
            if (currentFixture && currentFixture.params && currentFixture.params[channelName] !== undefined) {
              values[dmxAddress] = currentFixture.params[channelName];
            } else {
              values[dmxAddress] = 0;
            }
          }
        }
        // CORRECTION BUG : Ne PAS envoyer les canaux absents de la scène
        // Sinon on envoie store.dmx pour TOUS les canaux de TOUTES les fixtures de la scène
        // ce qui peut affecter des fixtures non concernées
      });
    }
    
    return values;
  }
  
  // Mettre à jour une scène avec l'état actuel
  async updateScene(sceneId) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    
    // Mettre à jour SEULEMENT les paramètres déjà sélectionnés pour cette scène
    if (!scene.fixtureStates || Object.keys(scene.fixtureStates).length === 0) {
      alert('Aucun paramètre sélectionné pour cette scène - impossible de mettre à jour');
      return;
    }
    
    // Parcourir les paramètres existants et mettre à jour leurs valeurs
    for (const [fixtureId, params] of Object.entries(scene.fixtureStates)) {
      const fixture = store.setup.fixtures.find(f => String(f.id) === String(fixtureId));
      if (!fixture) continue;
      
      const fixtureType = store.fixtureTypes.find(ft => ft.name.toLowerCase() === fixture.type.toLowerCase());
      if (!fixtureType) continue;
      
      // Mettre à jour chaque paramètre déjà sélectionné
      for (const paramName of Object.keys(params)) {
        let currentValue = 0;
        
        if (fixture.params && fixture.params.hasOwnProperty(paramName)) {
          // Mode EDIT : lire depuis fixture.params
          currentValue = fixture.params[paramName] || 0;
        } else {
          // Mode LIVE : lire depuis store.dmx
          const channelDef = fixtureType.channels.find(ch => ch.name === paramName);
          if (channelDef) {
            const dmxAddress = fixture.startAddress + (channelDef.index - 1);
            currentValue = store.dmx[dmxAddress - 1] || 0;
          }
        }
        
        scene.fixtureStates[fixtureId][paramName] = currentValue;
      }
    }
    
    // Mettre à jour les links
    // Les links sont maintenant gérés par toggleLinksEditMode() et recallScene()
    // NE PLUS les copier ici depuis store.links
    
    // NE PLUS SAUVEGARDER ICI - seulement en mémoire pour la réactivité
    // La sauvegarde se fera automatiquement en quittant l'onglet SCENES ou en passant en LIVE
    this.pendingSave = true;
    
    debug.info(`✅ Scène "${scene.name}" mise à jour en mémoire`);
    
    // Rafraîchir la vue
    window.renderScenes();
  }
  
  
  // Éditer une scène existante
  async editScene(sceneId) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    
    // Créer le modal d'édition si nécessaire
    if (!document.getElementById('edit-scene-modal')) {
      this.createEditSceneModal();
    }
    
    // Pré-remplir les champs avec les valeurs actuelles
    document.getElementById('edit-scene-name').value = scene.name;
    document.getElementById('edit-scene-color').value = scene.color || '#667eea';
    document.getElementById('edit-scene-fade-time').value = scene.fadeTime || 1000;
    const folderDisplay = this.getFolderDisplayValue(this.normalizeFolderValue(scene.folder));
    document.getElementById('edit-scene-folder').value = folderDisplay;
    
    // Remplir le datalist avec les dossiers existants
    this.updateEditFolderDatalist();
    
    // Stocker l'ID de la scène en cours d'édition
    this.editingSceneId = sceneId;
    
    // Afficher le modal
    document.getElementById('edit-scene-modal').classList.add('active');
  }
  
  // Créer le modal d'édition de scène
  createEditSceneModal() {
    const modal = document.createElement('div');
    modal.id = 'edit-scene-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <h2>Éditer la Scène</h2>
          <button class="modal-close" onclick="dmxApp.scenesManager.closeModal('edit-scene-modal')">×</button>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label>Nom de la Scène</label>
            <input type="text" id="edit-scene-name" placeholder="Ex: Warm Red">
          </div>
          
          <div class="form-row-inline">
            <div class="form-row">
              <label>Couleur</label>
              <input type="color" id="edit-scene-color" value="#667eea">
            </div>
            <div class="form-row">
              <label>Fade Time (ms)</label>
              <input type="number" id="edit-scene-fade-time" min="0" max="10000" step="100" value="1000">
            </div>
          </div>

          <div class="form-row">
            <label>Dossier</label>
            <input type="text" id="edit-scene-folder" placeholder="Nom du dossier (optionnel)" list="edit-scene-folders-list">
            <datalist id="edit-scene-folders-list"></datalist>
          </div>
          
          <div id="edit-scene-error" class="error-message" style="display:none"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="dmxApp.scenesManager.closeModal('edit-scene-modal')">Annuler</button>
          <button class="btn btn-primary" onclick="dmxApp.scenesManager.saveEditedScene()">Enregistrer</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    
    // Fermer au clic sur overlay
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.closeModal('edit-scene-modal');
      }
    });
  }
  
  // Sauvegarder les modifications de la scène
  async saveEditedScene() {
    const errorDiv = document.getElementById('edit-scene-error');
    errorDiv.style.display = 'none';
    
    // Validation
    const name = document.getElementById('edit-scene-name').value.trim();
    if (!name) {
      errorDiv.textContent = 'Veuillez entrer un nom pour la scène';
      errorDiv.style.display = 'block';
      return;
    }
    
    const color = document.getElementById('edit-scene-color').value;
    const fadeTime = parseInt(document.getElementById('edit-scene-fade-time').value);
    const folderInput = document.getElementById('edit-scene-folder');
    const folderValue = folderInput ? folderInput.value.trim() : '';
    const folder = this.normalizeFolderValue(folderValue);
    
    // Trouver et mettre à jour la scène
    const scene = store.scenes.find(s => s.id === this.editingSceneId);
    if (!scene) {
      errorDiv.textContent = 'Scène introuvable';
      errorDiv.style.display = 'block';
      return;
    }
    
    // Mettre à jour les propriétés
    scene.name = name;
    scene.color = color;
    scene.fadeTime = fadeTime;
    scene.folder = folder;
    debug.info('📝 Scène éditée:', scene.id, 'folder:', scene.folder);
    
    // Marquer pour sauvegarde différée
    this.pendingSave = true;
      debug.verbose('✅ Scène marquée pour sauvegarde différée (pendingSave = true)');
    
    // Mettre à jour le datalist des dossiers
    this.updateFolderDatalist();
    this.updateEditFolderDatalist();
    
    // Fermer modal
    this.closeModal('edit-scene-modal');
    
    // Rafraîchir les LEDs des pads MIDI (si la couleur a changé)
    if (window.dmxApp && window.dmxApp.midiManager) {
      window.dmxApp.midiManager.refreshAllPadLEDs();
    }
    
    // Rafraîchir la liste des scènes dans l'onglet Scenes
    if (window.dmxApp && window.dmxApp.scenesPage && window.dmxApp.scenesPage.renderSelector) {
      window.dmxApp.scenesPage.renderSelector();
    }
    
    // Rafraîchir les vues (onglet Scenes + scènes dans Fixtures)
    window.renderScenes();
    if (window.dmxApp && window.dmxApp.renderFixtures) {
      window.dmxApp.renderFixtures();
    }
  }
  
  // Dupliquer une scène (en mémoire uniquement, sauvegarde différée)
  async duplicateScene(sceneId, customName = null) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (!scene) {
      console.warn(`Impossible de dupliquer la scène ${sceneId} (introuvable)`);
      return null;
    }
    
    const timestamp = Date.now();
    const newScene = {
      id: `scene_${timestamp}`,
      name: customName || `${scene.name} (copy)`,
      color: scene.color,
      fadeTime: scene.fadeTime || 1000,
      flashMode: scene.flashMode || false,
      fadeOutTime: scene.fadeOutTime || scene.fadeTime || 1000,
      fixtureStates: JSON.parse(JSON.stringify(scene.fixtureStates || {})),
      links: JSON.parse(JSON.stringify(scene.links || [])),
      d1: scene.d1 !== undefined ? scene.d1 : true,
      d2: scene.d2 !== undefined ? scene.d2 : false,
      activeParams: JSON.parse(JSON.stringify(scene.activeParams || {})),
      folder: this.normalizeFolderValue(scene.folder)
    };
    
    store.scenes.push(newScene);
    this.pendingSave = true;
    
    try {
      const setsManager = window.dmxApp && window.dmxApp.setsManager;
      if (setsManager && setsManager.isSceneInBaseSet && setsManager.isSceneInBaseSet(sceneId)) {
        await setsManager.setSceneInBaseSet(newScene.id, true);
      }
    } catch (err) {
      console.warn('Impossible d\'ajouter la scène dupliquée au deck principal :', err);
    }
    
    debug.info(`✅ Scène dupliquée en mémoire: "${newScene.name}" (${newScene.id})`);
    return newScene;
  }
  
  // Toggle le mode locked d'une scène
  toggleSceneLock(sceneId) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (!scene) {
      console.warn(`Impossible de toggle le lock de la scène ${sceneId} (introuvable)`);
      return;
    }
    
    // Toggle la propriété locked (par défaut true si undefined)
    scene.locked = scene.locked === false ? true : false;
    
    // Marquer pour sauvegarde différée
    this.pendingSave = true;
    debug.info(`🔒 Scène "${scene.name}" mode locked: ${scene.locked ? 'ON' : 'OFF'}`);
    
    // Rafraîchir l'affichage
    if (window.dmxApp && window.dmxApp.fixturesRenderer) {
      window.dmxApp.fixturesRenderer.render();
    }
  }
  
  // Supprimer une scène
  async removeScene(sceneId) {
    // Vérifier si la scène est utilisée dans une séquence
    const usedInSequences = store.sequences.filter(seq => 
      seq.steps.some(step => step.sceneId === sceneId)
    );
    
    if (usedInSequences.length > 0) {
      const seqNames = usedInSequences.map(s => s.name).join(', ');
      alert(`Impossible de supprimer cette scène car elle est utilisée dans les séquences : ${seqNames}\n\nSupprimez d'abord les séquences concernées ou retirez cette scène de leurs steps.`);
      return;
    }
    
    if (!confirm('Êtes-vous sûr de vouloir supprimer cette scène ?')) {
      return;
    }
    
    // Retirer du store
    store.scenes = store.scenes.filter(s => s.id !== sceneId);
    debug.info('🗑️ Scène supprimée:', sceneId);
    
    if (window.dmxApp && window.dmxApp.removeSceneFromSets) {
      await window.dmxApp.removeSceneFromSets(sceneId);
    }

    // Marquer pour sauvegarde différée
    this.pendingSave = true;
      debug.verbose('✅ Scène marquée pour sauvegarde différée (pendingSave = true)');
    
    // Rafraîchir les vues (onglet Scenes + scènes dans Fixtures)
    window.renderScenes();
    if (window.dmxApp && window.dmxApp.renderFixtures) {
      window.dmxApp.renderFixtures();
    }
  }
  
  // Fermer modal
  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('active');
    }
  }
}

