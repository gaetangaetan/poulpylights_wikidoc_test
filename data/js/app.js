// Application principale - Bootstrap
import { store } from './store.js';
import { API } from './api.js';
import { DeltaManager } from './delta-manager.js';
import { DMXMapper } from './dmx-mapper.js';
import { FixturesManager } from './fixtures-manager.js';
import { FixtureTypesManager } from './fixture-types-manager.js';
import { ScenesManager } from './scenes-manager.js';
import { SequencesManager } from './sequences-manager.js';
import { ColorPicker } from './color-picker.js';
import { PatchManager } from './patch-manager.js';
import { SnapshotsManager } from './snapshots-manager.js';
import { LinksManager } from './links-manager.js';
import { VirtualDimmersManager } from './virtual-dimmers-manager.js';
import { MIDIManager } from './midi-manager.js';
import { Monitor2DManager } from './monitor2d-manager.js';
import { QLCImporter } from './qlc-importer.js';
import { CustomDesksManager } from './custom-desks-manager.js';
import { KeyboardShortcutsManager } from './keyboard-shortcuts.js';
import { renderFixtures, updateIntensityFaderColor, updateFullModeRgbFaders } from './fixtures-renderer.js';
import { Fader } from './fader.js';
import { debug } from './debug.js';

// ========== SetsManager ==========
class SetsManager {
  constructor(api) {
    this.api = api;
    this.currentEditSetId = null;
    this.BASE_SET_ID = 'set_base_deck';
    this.DEFAULT_BASE_SET_NAME = 'Deck principal';
  }

  getBaseSet() {
    const base = store.sets.find(s => s.id === this.BASE_SET_ID || s.isBase);
    if (base) {
      base.id = this.BASE_SET_ID;
      base.isBase = true;
      return base;
    }
    return null;
  }

  ensureBaseSet() {
    let changed = false;
    let baseSet = this.getBaseSet();

    if (!baseSet) {
      baseSet = {
        id: this.BASE_SET_ID,
        name: this.DEFAULT_BASE_SET_NAME,
        color: '#2f3d7a',
        isBase: true,
        initialized: false,
        items: []
      };
      store.sets.unshift(baseSet);
      changed = true;
    }

    if (!baseSet.name) {
      baseSet.name = this.DEFAULT_BASE_SET_NAME;
      changed = true;
    }

    if (!baseSet.color) {
      baseSet.color = '#2f3d7a';
      changed = true;
    }

    if (!Array.isArray(baseSet.items)) {
      baseSet.items = [];
      changed = true;
    }

    if (!baseSet.initialized) {
      const existingKeys = new Set(
        baseSet.items.map(item => `${item.type}:${item.id}`)
      );
      store.scenes.forEach(scene => {
        const key = `scene:${scene.id}`;
        if (!existingKeys.has(key)) {
          baseSet.items.push({ type: 'scene', id: scene.id });
          existingKeys.add(key);
        }
      });
      baseSet.initialized = true;
      changed = true;
    }

    return changed;
  }

  isSceneInBaseSet(sceneId) {
    const baseSet = this.getBaseSet();
    if (!baseSet) return false;
    return baseSet.items?.some(item => item.type === 'scene' && item.id === sceneId) || false;
  }

  isSequenceInBaseSet(sequenceId) {
    const baseSet = this.getBaseSet();
    if (!baseSet) return false;
    return baseSet.items?.some(item => item.type === 'sequence' && item.id === sequenceId) || false;
  }

  async setSceneInBaseSet(sceneId, shouldInclude) {
    return this.setItemInBaseSet('scene', sceneId, shouldInclude);
  }

  async setSequenceInBaseSet(sequenceId, shouldInclude) {
    return this.setItemInBaseSet('sequence', sequenceId, shouldInclude);
  }

  async setItemInBaseSet(type, id, shouldInclude) {
    const baseSet = this.getBaseSet();
    if (!baseSet) return false;

    baseSet.items = baseSet.items || [];
    const existed = baseSet.items.some(item => item.type === type && item.id === id);
    const before = baseSet.items.length;
    baseSet.items = baseSet.items.filter(item => !(item.type === type && item.id === id));

    if (shouldInclude) {
      baseSet.items.push({ type, id });
    }

    const changed = before !== baseSet.items.length || (!!shouldInclude && !existed) || (!shouldInclude && existed);
    if (changed) {
      await this.api.saveSets();
      if (window.renderScenes) {
        window.renderScenes();
      }
      if (window.dmxApp && window.dmxApp.renderScenesMatrix) {
        window.dmxApp.renderScenesMatrix();
      }
      if (window.dmxApp && window.dmxApp.renderFixtures) {
        window.dmxApp.renderFixtures();
      }
    }
    return changed;
  }

  ensureEditModal() {
    if (document.getElementById('set-edit-modal')) return;

    const modal = document.createElement('div');
    modal.id = 'set-edit-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal set-edit-modal">
        <div class="modal-header">
          <h2 id="set-modal-title">Créer un Set</h2>
          <button class="modal-close" onclick="dmxApp.setsManager.closeEditModal()">×</button>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label>Nom du Set</label>
            <input type="text" id="set-name" placeholder="Ex: FX Beam">
          </div>
          <div class="form-row inline">
            <div>
              <label>Couleur</label>
              <input type="color" id="set-color" value="#5a5a5a">
            </div>
          </div>
          <div class="form-row">
            <label>Contenu</label>
            <div id="set-items-selection" class="set-items-selection"></div>
          </div>
          <div id="set-modal-error" class="error-message" style="display:none"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="dmxApp.setsManager.closeEditModal()">Annuler</button>
          <button class="btn btn-primary" onclick="dmxApp.setsManager.saveSet()">Sauvegarder</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.closeEditModal();
      }
    });
  }

  ensureViewModal() {
    if (document.getElementById('set-view-modal')) return;

    const modal = document.createElement('div');
    modal.id = 'set-view-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal set-view-modal">
        <div class="modal-header">
          <h2 id="set-view-title">Set</h2>
          <button class="modal-close" onclick="dmxApp.setsManager.closeSetViewModal()">×</button>
        </div>
        <div class="modal-body">
          <div id="set-view-items" class="set-view-items"></div>
          <div id="set-view-empty" class="set-view-empty" style="display:none;">
            Aucun élément disponible dans ce set.
          </div>
        </div>
        <div class="modal-footer" id="set-view-footer"></div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.closeSetViewModal();
      }
    });
  }

  showCreateModal() {
    this.ensureEditModal();
    this.currentEditSetId = null;

    document.getElementById('set-modal-title').textContent = 'Créer un Set';
    document.getElementById('set-name').value = `Set ${store.sets.length + 1}`;
    document.getElementById('set-color').value = this.generateColor();
    document.getElementById('set-modal-error').style.display = 'none';

    this.populateSelection(new Set());
    document.getElementById('set-edit-modal').classList.add('active');
  }

  editSet(setId) {
    const set = store.sets.find(s => s.id === setId);
    if (!set) return;

    this.ensureEditModal();
    this.currentEditSetId = setId;

    document.getElementById('set-modal-title').textContent = 'Modifier le Set';
    document.getElementById('set-name').value = set.name;
    document.getElementById('set-color').value = set.color || '#5a5a5a';
    document.getElementById('set-modal-error').style.display = 'none';

    const selectedKeys = new Set(
      (set.items || []).map(item => `${item.type}:${item.id}`)
    );
    this.populateSelection(selectedKeys);

    document.getElementById('set-edit-modal').classList.add('active');
  }

  populateSelection(selectedKeys) {
    const container = document.getElementById('set-items-selection');
    if (!container) return;

    container.innerHTML = '';

    const sections = [
      { title: 'Scènes', type: 'scene', items: store.scenes },
      { title: 'Séquences', type: 'sequence', items: store.sequences }
    ];

    sections.forEach(section => {
      const sectionDiv = document.createElement('div');
      sectionDiv.className = 'set-selection-section';

      const header = document.createElement('h4');
      header.textContent = section.title;
      sectionDiv.appendChild(header);

      if (!section.items || section.items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'set-selection-empty';
        empty.textContent = `Aucune ${section.title.toLowerCase()} disponible`;
        sectionDiv.appendChild(empty);
      } else {
        section.items.forEach(item => {
          const key = `${section.type}:${item.id}`;
          const label = document.createElement('label');
          label.className = 'set-selection-item';
          label.innerHTML = `
            <input type="checkbox" class="set-item-checkbox" data-type="${section.type}" value="${item.id}" ${selectedKeys.has(key) ? 'checked' : ''}>
            <span class="set-item-color" style="background:${item.color || '#555'}"></span>
            <span class="set-item-name">${item.name}</span>
            <span class="set-item-extra">${section.type === 'scene' ? `${Math.round((item.fadeTime || 0) / 100) / 10}s` : `${item.steps?.length || 0} steps`}</span>
          `;
          sectionDiv.appendChild(label);
        });
      }

      container.appendChild(sectionDiv);
    });
  }

  async saveSet() {
    this.ensureEditModal();

    const nameInput = document.getElementById('set-name');
    const colorInput = document.getElementById('set-color');
    const errorDiv = document.getElementById('set-modal-error');

    if (!nameInput || !colorInput || !errorDiv) return;

    const name = nameInput.value.trim();
    const color = colorInput.value || '#5a5a5a';

    if (!name) {
      errorDiv.textContent = 'Veuillez entrer un nom pour le set';
      errorDiv.style.display = 'block';
      return;
    }

    const selectedItems = Array.from(document.querySelectorAll('.set-item-checkbox:checked'))
      .map(input => ({
        type: input.dataset.type,
        id: input.value
      }));

    if (selectedItems.length === 0) {
      errorDiv.textContent = 'Sélectionnez au moins une scène ou une séquence';
      errorDiv.style.display = 'block';
      return;
    }

    if (this.currentEditSetId) {
      const set = store.sets.find(s => s.id === this.currentEditSetId);
      if (set) {
        set.name = name;
        set.color = color;
        set.items = selectedItems;
      }
    } else {
      const newSet = {
        id: `set_${Date.now()}`,
        name,
        color,
        items: selectedItems
      };
      store.sets.push(newSet);
    }

    await this.api.saveSets();
    this.closeEditModal();
    if (window.renderScenes) {
      window.renderScenes();
    }
    if (window.dmxApp && window.dmxApp.renderScenesMatrix) {
      window.dmxApp.renderScenesMatrix();
    }
    // Rafraîchir la liste des sets dans l'onglet Scenes
    if (window.dmxApp && window.dmxApp.scenesPage && window.dmxApp.scenesPage.renderSelector) {
      window.dmxApp.scenesPage.renderSelector();
    }
  }

  async deleteSet(setId) {
    const set = store.sets.find(s => s.id === setId);
    if (!set) return;
    if (set.id === this.BASE_SET_ID || set.isBase) {
      alert('Le set principal ne peut pas être supprimé.');
      return;
    }
    if (!confirm(`Supprimer le set "${set.name}" ?`)) return;

    store.sets = store.sets.filter(s => s.id !== setId);
    await this.api.saveSets();
    if (window.renderScenes) {
      window.renderScenes();
    }
    if (window.dmxApp && window.dmxApp.renderScenesMatrix) {
      window.dmxApp.renderScenesMatrix();
    }
  }

  closeEditModal() {
    const modal = document.getElementById('set-edit-modal');
    if (modal) {
      modal.classList.remove('active');
    }
  }

  openSet(setId) {
    const set = store.sets.find(s => s.id === setId);
    if (!set) return;

    this.ensureViewModal();

    const modal = document.getElementById('set-view-modal');
    const title = document.getElementById('set-view-title');
    const itemsContainer = document.getElementById('set-view-items');
    const emptyState = document.getElementById('set-view-empty');
    const footer = document.getElementById('set-view-footer');

    if (!modal || !title || !itemsContainer || !emptyState || !footer) return;

    title.textContent = set.name;

    const resolvedItems = this.resolveSetItems(set);
    itemsContainer.innerHTML = '';

    if (resolvedItems.length === 0) {
      emptyState.style.display = 'block';
    } else {
      emptyState.style.display = 'none';
      resolvedItems.forEach(item => {
        const btn = document.createElement('div');
        btn.className = `set-item-button ${item.type}`;
        const background = item.color || set.color || '#555';
        const textColor = this.getReadableTextColor(background);
        btn.style.background = background;
        btn.style.color = textColor;
        const sceneMeta = ((item.fadeTime || 0) / 1000).toFixed(1);
        btn.innerHTML = `
          <div class="set-item-label">
            <span class="set-item-type">${item.type === 'scene' ? 'Scène' : 'Séquence'}</span>
            <span class="set-item-name">${item.name}</span>
          </div>
          ${item.type === 'scene'
            ? `<span class="set-item-meta">${sceneMeta}s</span>`
            : `<span class="set-item-meta">${item.stepsCount || 0} steps</span>`}
        `;
        btn.onclick = () => this.triggerSetItem(item, setId);
        itemsContainer.appendChild(btn);
      });
    }

    footer.innerHTML = '';
    if (store.mode === 'EDIT') {
      const manageBtn = document.createElement('button');
      manageBtn.className = 'btn btn-secondary';
      manageBtn.textContent = 'Modifier ce set';
      manageBtn.onclick = () => {
        this.closeSetViewModal();
        this.editSet(setId);
      };
      footer.appendChild(manageBtn);
    }

    modal.classList.add('active');
  }

  triggerSetItem(item, setId) {
    if (item.type === 'scene') {
      window.dmxApp.recallScene(item.id);
    } else if (item.type === 'sequence') {
      window.dmxApp.sequenceEngine.start(item.id);
    }

    // Fermer le modal automatiquement en mode LIVE si autoClose est activé
    if (store.mode === 'LIVE') {
      const set = store.sets.find(s => s.id === setId);
      const shouldAutoClose = set?.autoClose !== false; // Par défaut true
      if (shouldAutoClose) {
        setTimeout(() => this.closeSetViewModal(), 50);
      }
    }
  }

  closeSetViewModal() {
    const modal = document.getElementById('set-view-modal');
    if (modal) {
      modal.classList.remove('active');
    }
  }

  resolveSetItems(set) {
    const items = [];
    const seen = new Set();

    (set.items || []).forEach(item => {
      const key = `${item.type}:${item.id}`;
      if (seen.has(key)) return;
      seen.add(key);

      if (item.type === 'scene') {
        const scene = store.scenes.find(s => s.id === item.id);
        if (scene) {
          items.push({
            type: 'scene',
            id: scene.id,
            name: scene.name,
            color: scene.color,
            fadeTime: scene.fadeTime
          });
        }
      } else if (item.type === 'sequence') {
        const sequence = store.sequences.find(s => s.id === item.id);
        if (sequence) {
          items.push({
            type: 'sequence',
            id: sequence.id,
            name: sequence.name,
            color: sequence.color,
            stepsCount: sequence.steps?.length || 0
          });
        }
      }
    });

    return items;
  }

  cleanupInvalidItems() {
    let changed = false;

    store.sets.forEach(set => {
      const originalLength = set.items?.length || 0;
      if (set.id === this.BASE_SET_ID || set.isBase) {
        set.id = this.BASE_SET_ID;
        set.isBase = true;
      }
      if (!set.items) {
        set.items = [];
        return;
      }

      set.items = set.items.filter(item => {
        if (item.type === 'scene') {
          return store.scenes.some(scene => scene.id === item.id);
        }
        if (item.type === 'sequence') {
          return store.sequences.some(sequence => sequence.id === item.id);
        }
        return false;
      });

      if (set.items.length !== originalLength) {
        changed = true;
      }
    });

    // Supprimer les sets vides automatiquement
    const before = store.sets.length;
    store.sets = store.sets.filter(set => {
      if (set.id === this.BASE_SET_ID || set.isBase) {
        return true;
      }
      return set.items && set.items.length > 0;
    });
    if (store.sets.length !== before) {
      changed = true;
    }

    return changed;
  }

  generateColor() {
    const palette = ['#ff6b6b', '#4ecdc4', '#5ac8fa', '#f4d35e', '#c77dff', '#ffa94d'];
    return palette[Math.floor(Math.random() * palette.length)];
  }

  getReadableTextColor(hexColor) {
    const hex = (hexColor || '#000000').replace('#', '');
    if (hex.length !== 6) return '#fff';
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.5 ? '#000' : '#fff';
  }
}
// ========== Fin SetsManager ==========

// Init services
let api, deltaManager, mapper, fixturesManager, fixtureTypesManager, scenesManager, sequencesManager, setsManager, colorPicker, patchManager, snapshotsManager, linksManager, virtualDimmersManager, midiManager, monitor2dManager, qlcImporter, customDesksManager;

// Maps pour les couleurs aléatoires des links et VDs
const linkColors = new Map(); // linkId -> color
const vdColors = new Map(); // vdId -> color

// Tracker les timeouts de mise à jour des couleurs pour pouvoir les annuler
let colorUpdateTimeouts = [];

// Fonction pour générer une couleur aléatoire lisible
function generateRandomColor() {
  const hue = Math.floor(Math.random() * 360);
  const sat = 65 + Math.floor(Math.random() * 15); // 65-80%
  const light = 55 + Math.floor(Math.random() * 15); // 55-70%
  return `hsl(${hue}, ${sat}%, ${light}%)`;
}

// Fonction pour obtenir l'URL d'un fichier statique avec fallback
function getStaticFileUrl(path) {
  // Si flag USE_LOCAL_FILES activé, toujours utiliser l'ESP32
  if (USE_LOCAL_FILES) {
    return path; // URL relative vers l'ESP32
  }
  // Sinon, utiliser le serveur externe
  return `${STATIC_SERVER_URL}${path}`;
}

// Fonction pour activer/désactiver le mode local
function toggleLocalFiles(enabled) {
  localStorage.setItem('useLocalFiles', enabled ? 'true' : 'false');
  location.reload(); // Recharger pour appliquer
}

async function initApp() {
  debug.info('Initializing DMX Console...');
  
  // Détecter le mode standalone (PWA plein écran)
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
                     || window.navigator.standalone === true;
  
  if (isStandalone) {
    document.body.classList.add('standalone');
    debug.info('📱 Mode standalone détecté (PWA plein écran)');
  }
  
  // Afficher la progression de chargement
  const loadingScreen = document.getElementById('loading-screen');
  const app = document.getElementById('app');
  
  // Le tracker de progression est déjà créé et démarré par le script inline dans le HTML
  // On récupère la référence globale
  const loadingTracker = window.loadingTracker;
  
  // Créer services
  api = new API(null); // deltaManager sera injecté après
  deltaManager = new DeltaManager(api);
  api.deltaManager = deltaManager;
  mapper = new DMXMapper(api);
  api.mapper = mapper; // Attacher le mapper à l'API pour y accéder via window.dmxApp.api.mapper
  fixturesManager = new FixturesManager(api);
  fixtureTypesManager = new FixtureTypesManager(api);
  scenesManager = new ScenesManager(api);
  sequencesManager = new SequencesManager(api);
  setsManager = new SetsManager(api);
  colorPicker = new ColorPicker(api);
  patchManager = new PatchManager(api);
  snapshotsManager = new SnapshotsManager(api);
  linksManager = new LinksManager(api);
  virtualDimmersManager = new VirtualDimmersManager(api);
  monitor2dManager = new Monitor2DManager(api);
  qlcImporter = new QLCImporter(api);
  customDesksManager = new CustomDesksManager(api);
  
  // Charger les CSS
  if (window.loadLocalCSS) {
    await window.loadLocalCSS();
  }
  
  // ============================================
  // PHASE 1 : Données critiques depuis ESP32
  // ============================================
  // NOTE: loadFixtureTypes() doit être en phase 1 car nécessaire pour le rendu des scènes/fixtures
  const phase1Promise = Promise.all([
    api.loadSetup(),
    api.loadScenes(),
    api.loadMidiMappings(),
    // Charger les paramètres debug depuis localStorage
    Promise.resolve(window.dmxApp.loadDebugSettings()),
    api.loadDMXState(), // État DMX actuel
    api.loadFixtureTypes() // CRITIQUE : Nécessaire pour le rendu des scènes/fixtures
  ]);
  
  // ============================================
  // PHASE 2 : Données secondaires (arrière-plan)
  // ============================================
  const phase2Promise = Promise.all([
    api.loadSequences(),
    api.loadSets(),
    api.loadVirtualDimmers(),
    api.loadCustomDesks(),
    monitor2dManager.load()
  ]).catch(err => {
    console.error('Erreur chargement données secondaires:', err);
  });
  
  // Attendre la phase 1 pour continuer l'initialisation
  await phase1Promise;

  // Générer les types de fixtures génériques manquants
  if (store.setup && store.setup.fixtures) {
    const genericTypes = new Set();
    store.setup.fixtures.forEach(fx => {
      if (fx.type && fx.type.startsWith('generic-')) {
        genericTypes.add(fx.type);
      }
    });
    
    for (const typeName of genericTypes) {
      const exists = store.fixtureTypes.some(ft => ft.name.toLowerCase() === typeName.toLowerCase());
      if (!exists) {
        const channelCount = parseInt(typeName.split('-')[1], 10);
        if (!isNaN(channelCount) && channelCount > 0) {
          const channels = [];
          for (let i = 1; i <= channelCount; i++) {
            channels.push({
              index: i,
              name: `ch${i}`,
              type: 'intensity'
            });
          }
          store.fixtureTypes.push({
            name: typeName,
            channels: channels,
            hasColorPicker: false
          });
          debug.info(`✅ Type de fixture générique créé au démarrage: ${typeName} (${channelCount} canaux)`);
        }
      }
    }
  }

  if (setsManager) {
    let setsChanged = false;
    if (setsManager.ensureBaseSet()) {
      setsChanged = true;
    }
    if (setsManager.cleanupInvalidItems()) {
      setsChanged = true;
    }
    if (setsChanged) {
      await api.saveSets();
    }
  }
  
  // Init WebSocket
  api.initWebSocket();
  
  debug.info('DMX Console initialized');
  
  // Initialiser les raccourcis clavier
  if (window.keyboardShortcutsManager) {
    window.keyboardShortcutsManager.init();
  }
  
  // Restaurer le desk depuis localStorage si disponible
  const savedDesk = localStorage.getItem('dmxConsoleDesk');
  if (savedDesk) {
    try {
      const desk = JSON.parse(savedDesk);
      store.currentDesk = desk;
      debug.verbose('📍 Desk restauré depuis localStorage:', desk);
    } catch (e) {
      console.warn('Erreur restauration desk depuis localStorage:', e);
      store.currentDesk = 1; // Fallback desk 1 par défaut
    }
  }
  
  // Initialiser la classe CSS du mode
  document.body.className = store.mode === 'LIVE' ? 'mode-live' : 'mode-edit';
  
  // Initialiser le moniteur 2D
  monitor2dManager.updateDisplay();
  monitor2dManager.makeFloatDraggable();
  if (window.dmxApp && window.dmxApp.updateMonitor2DModeLabel) {
    window.dmxApp.updateMonitor2DModeLabel();
  }
  // Activer le mode par défaut (float)
  if (store.monitor2d.mode !== 'off') {
    monitor2dManager.setMode(store.monitor2d.mode);
  }
  
  // Restaurer l'état des panneaux réductibles depuis localStorage
  const patchSidebarCollapsed = localStorage.getItem('patchSidebarCollapsed') === 'true';
  const patchInfoPanelCollapsed = localStorage.getItem('patchInfoPanelCollapsed') === 'true';
  const scenesLeftPanelCollapsed = localStorage.getItem('scenesLeftPanelCollapsed') === 'true';
  
  if (patchSidebarCollapsed) {
    const sidebar = document.getElementById('patch-sidebar');
    if (sidebar) sidebar.classList.add('collapsed');
  }
  if (patchInfoPanelCollapsed) {
    const panel = document.getElementById('patch-info-panel');
    if (panel) panel.classList.add('collapsed');
  }
  if (scenesLeftPanelCollapsed) {
    const panel = document.getElementById('scenes-left-panel');
    if (panel) panel.classList.add('collapsed');
  }
  
  // Initialiser MIDI automatiquement si des mappings existent OU si le color feedback est activé
  if (midiManager && (Object.keys(store.midiMappings.faders).length > 0 || 
                      Object.keys(store.midiMappings.scenes).length > 0 ||
                      store.apcMiniMk2ColorFeedback)) {
    debug.info('🎹 Mappings MIDI détectés ou color feedback activé, initialisation automatique...');
    midiManager.init().then(success => {
      if (success) {
        debug.info('✅ MIDI initialisé automatiquement au chargement');
      } else {
        console.warn('⚠️ Impossible d\'initialiser MIDI automatiquement');
      }
    });
  }
  
  // OPTIMISATION : Afficher l'UI immédiatement après le chargement des données critiques
  // Rendre les fixtures (VDs inclus) une fois que les données critiques sont chargées
  // En mode LIVE, utiliser switchDesk pour afficher le desk restauré correctement
  if (store.activeTab === 'fixtures') {
    // OPTIMISATION : Réduire le délai de 100ms à 0ms (rendu immédiat)
    if (store.mode === 'LIVE' && store.currentDesk) {
      // En LIVE : utiliser switchDesk pour rendre le desk correctement
      window.dmxApp.switchDesk(store.currentDesk);
    } else {
      // En EDIT : simple render
      renderFixtures();
    }
  }
  
  // Attendre que le chargement réel ET l'animation soient terminés
  const allDataLoaded = Promise.all([phase1Promise, phase2Promise]);
  
  // Attendre que l'animation soit terminée (ou au moins à 100%)
  const waitForAnimation = new Promise((resolve) => {
    if (!loadingTracker) {
      // Si le tracker n'existe pas encore, attendre un peu
      setTimeout(resolve, 100);
      return;
    }
    
    // Si l'animation est déjà terminée, résoudre immédiatement
    if (loadingTracker.completed || loadingTracker.progress >= 100) {
      resolve();
      return;
    }
    
    // Sinon, attendre que l'animation se termine
    const checkAnimation = () => {
      if (loadingTracker.completed || loadingTracker.progress >= 100) {
        resolve();
      } else {
        setTimeout(checkAnimation, 100);
      }
    };
    checkAnimation();
  });
  
  // Attendre les deux (le plus long des deux)
  await Promise.all([allDataLoaded, waitForAnimation]);
  
  debug.info('✅ Données chargées et animation terminée');
  
  // Masquer l'écran de chargement et afficher l'app
  if (loadingScreen) {
    loadingScreen.style.opacity = '0';
    loadingScreen.style.transition = 'opacity 0.2s';
    setTimeout(() => {
      loadingScreen.style.display = 'none';
      if (app) app.style.display = 'block';
      
      // ANALYSE DES PERFORMANCES (temporaire pour diagnostic)
      setTimeout(() => {
        console.log('\n=== 🔍 ANALYSE DES PERFORMANCES ===\n');
        
        // Navigation Timing
        const navTiming = performance.getEntriesByType('navigation')[0];
        if (navTiming) {
          console.log('📊 TIMING DE NAVIGATION:');
          console.log(`  - DNS: ${(navTiming.domainLookupEnd - navTiming.domainLookupStart).toFixed(0)}ms`);
          console.log(`  - Connexion: ${(navTiming.connectEnd - navTiming.connectStart).toFixed(0)}ms`);
          console.log(`  - Requête: ${(navTiming.responseStart - navTiming.requestStart).toFixed(0)}ms`);
          console.log(`  - Réponse: ${(navTiming.responseEnd - navTiming.responseStart).toFixed(0)}ms`);
          console.log(`  - DOM Content Loaded: ${(navTiming.domContentLoadedEventEnd - navTiming.domContentLoadedEventStart).toFixed(0)}ms`);
          console.log(`  - Load Event: ${(navTiming.loadEventEnd - navTiming.loadEventStart).toFixed(0)}ms`);
          console.log(`  - ⏱️ TOTAL: ${(navTiming.loadEventEnd - navTiming.fetchStart).toFixed(0)}ms\n`);
        }
        
        // Appels API
        const resources = performance.getEntriesByType('resource');
        const apiCalls = resources.filter(r => r.name.includes('/api/'));
        console.log(`🌐 APPELS API: ${apiCalls.length} requêtes\n`);
        
        if (apiCalls.length > 0) {
          console.log('Détail des appels API (triés par durée):');
          const apiDetails = apiCalls.map(r => ({
            endpoint: r.name.split('/api/')[1] || r.name.split('/').pop(),
            duration: (r.responseEnd - r.requestStart).toFixed(0),
            wait: (r.responseStart - r.requestStart).toFixed(0),
            download: (r.responseEnd - r.responseStart).toFixed(0),
            size: r.transferSize || 0
          })).sort((a, b) => parseFloat(b.duration) - parseFloat(a.duration));
          
          apiDetails.forEach(api => {
            console.log(`  - ${api.endpoint}: ${api.duration}ms (wait: ${api.wait}ms, download: ${api.download}ms, size: ${(api.size/1024).toFixed(1)}KB)`);
          });
          
          const totalApiTime = apiCalls.reduce((sum, r) => sum + (r.responseEnd - r.requestStart), 0);
          const avgApiTime = totalApiTime / apiCalls.length;
          console.log(`\n  ⏱️ Temps total API: ${totalApiTime.toFixed(0)}ms`);
          console.log(`  📊 Temps moyen par API: ${avgApiTime.toFixed(0)}ms\n`);
        }
        
        // Fichiers JavaScript
        const jsFiles = resources.filter(r => r.name.endsWith('.js'));
        console.log(`📜 FICHIERS JAVASCRIPT: ${jsFiles.length} fichiers`);
        const jsDetails = jsFiles.map(r => ({
          name: r.name.split('/').pop(),
          duration: (r.responseEnd - r.requestStart).toFixed(0),
          size: r.transferSize || 0
        })).sort((a, b) => parseFloat(b.duration) - parseFloat(a.duration));
        console.log('Top 5 fichiers JS les plus lents:');
        jsDetails.slice(0, 5).forEach(js => {
          console.log(`  - ${js.name}: ${js.duration}ms (${(js.size/1024).toFixed(1)}KB)`);
        });
        console.log('');
        
        // Résumé
        console.log('=== 📋 RÉSUMÉ ===');
        console.log(`Temps total de chargement: ${navTiming ? (navTiming.loadEventEnd - navTiming.fetchStart).toFixed(0) : 'N/A'}ms`);
        console.log(`Temps total des API: ${apiCalls.length > 0 ? apiCalls.reduce((sum, r) => sum + (r.responseEnd - r.requestStart), 0).toFixed(0) : 0}ms`);
        console.log(`Nombre de requêtes: ${resources.length}`);
        console.log(`Taille totale transférée: ${(resources.reduce((sum, r) => sum + (r.transferSize || 0), 0) / 1024).toFixed(1)}KB\n`);
      }, 500); // Attendre 500ms pour que toutes les mesures soient disponibles
    }, 200); // OPTIMISATION : Réduire de 300ms à 200ms
  } else if (app) {
    app.style.display = 'block';
  }
  
  // OPTIMISATION : Ajuster la hauteur immédiatement au lieu d'attendre 100ms
  if (store.mode === 'LIVE') {
    const fixtureGroup = document.querySelector('.fixture-group');
    const sceneColumns = document.querySelectorAll('.scene-column');
    if (fixtureGroup && sceneColumns.length > 0) {
      const fixtureHeight = fixtureGroup.getBoundingClientRect().height;
      sceneColumns.forEach(col => {
        col.style.height = `${fixtureHeight}px`;
        col.style.minHeight = `${fixtureHeight}px`;
        col.style.maxHeight = `${fixtureHeight}px`;
      });
    }
  }
  
  // OPTIMISATION : Vérifier MIDI immédiatement au lieu d'attendre 100ms
  // Vérifier la disponibilité MIDI et afficher le bandeau si nécessaire
  (async () => {
    try {
      // Vérifier que window.dmxApp est disponible
      if (!window.dmxApp || !window.dmxApp.checkMIDIAvailability) {
        debug.warn('[MIDI] window.dmxApp.checkMIDIAvailability non disponible');
        return;
      }
      
      const midiStatus = await window.dmxApp.checkMIDIAvailability();
      
      // Vérifier que midiStatus est défini
      if (!midiStatus) {
        debug.warn('[MIDI] checkMIDIAvailability a retourné undefined');
        return;
      }
      
      const dismissed = localStorage.getItem('midiDismissed');
      
      // Afficher le bandeau si on est sur mDNS (sauf si l'utilisateur a cliqué "Plus tard")
      if (!midiStatus.available && midiStatus.needsConfig && !dismissed) {
        window.dmxApp.showMIDISetupBanner();
      }
    } catch (error) {
      debug.error('[MIDI] Erreur lors de la vérification de disponibilité MIDI:', error);
    }
  }, 1000);
}

// Initialiser la page SCENES
// ScenesPageManager est chargé via script tag (pas module ES6), donc accessible globalement
let scenesPage = null;
if (typeof ScenesPageManager !== 'undefined') {
  try {
    scenesPage = new ScenesPageManager({ store, api: api });
  } catch (error) {
    console.error('Failed to initialize ScenesPageManager:', error);
  }
}

// App globale (accessible dans le HTML)
window.dmxApp = {
  store,
  debug, // Exposer le système de debug
  
  get api() { return api; },
  get deltaManager() { return deltaManager; },
  get mapper() { return mapper; },
  get fixturesManager() { return fixturesManager; },
  get fixtureTypesManager() { return fixtureTypesManager; },
  get scenesManager() { return scenesManager; },
  get sequencesManager() { return sequencesManager; },
  get setsManager() { return setsManager; },
  get colorPicker() { return colorPicker; },
  get patchManager() { return patchManager; },
  get snapshotsManager() { return snapshotsManager; },
  get linksManager() { return linksManager; },
  get virtualDimmersManager() { return virtualDimmersManager; },
  get midiManager() { return midiManager; },
  get monitor2dManager() { return monitor2dManager; },
  get qlcImporter() { return qlcImporter; },
  get customDesksManager() { return customDesksManager; },
  get scenesPage() { return scenesPage; },
  
  // Méthode directe pour importer QLC+ depuis LittleFS (pour usage autonome)
  async importQLCFromLittleFS(filename = 'test_import_small.qxw') {
    if (!qlcImporter) {
      console.error('❌ qlcImporter non disponible');
      return;
    }
    await qlcImporter.importQLCFileFromLittleFS(filename);
  },
  
  // Méthode directe pour importer QLC+ depuis XML string (pour usage autonome)
  async importQLCFromXML(xmlContent) {
    if (!qlcImporter) {
      console.error('❌ qlcImporter non disponible');
      return;
    }
    await qlcImporter.importFromXML(xmlContent);
  },
  
  async removeSceneFromSets(sceneId) {
    if (!sceneId || !setsManager) return;
    let changed = false;
    store.sets.forEach(set => {
      if (!Array.isArray(set.items)) return;
      const before = set.items.length;
      set.items = set.items.filter(item => !(item.type === 'scene' && item.id === sceneId));
      if (set.items.length !== before) {
        changed = true;
      }
    });
    if (changed) {
      const cleanupChanged = setsManager.cleanupInvalidItems();
      if (cleanupChanged) {
        changed = true;
      }
      await api.saveSets();
      if (window.renderScenes) {
        window.renderScenes();
      }
      if (window.dmxApp && window.dmxApp.renderScenesMatrix) {
        window.dmxApp.renderScenesMatrix();
      }
    }
  },
  
  async removeSequenceFromSets(sequenceId) {
    if (!sequenceId || !setsManager) return;
    let changed = false;
    store.sets.forEach(set => {
      if (!Array.isArray(set.items)) return;
      const before = set.items.length;
      set.items = set.items.filter(item => !(item.type === 'sequence' && item.id === sequenceId));
      if (set.items.length !== before) {
        changed = true;
      }
    });
    if (changed) {
      const cleanupChanged = setsManager.cleanupInvalidItems();
      if (cleanupChanged) {
        changed = true;
      }
      await api.saveSets();
      if (window.renderScenes) {
        window.renderScenes();
      }
      if (window.dmxApp && window.dmxApp.renderScenesMatrix) {
        window.dmxApp.renderScenesMatrix();
      }
    }
  },
  
  // Pousser la configuration actuelle du navigateur vers l'ESP32
  async pushToESP32() {
    const confirmMsg = '📤 Pousser la configuration actuelle vers l\'ESP32 ?\n\nCela écrasera la configuration sur l\'ESP32 avec celle du navigateur.';
    if (!confirm(confirmMsg)) {
      return;
    }
    
    try {
      debug.info('📤 PUSH: Envoi de la configuration vers ESP32...');
      
      // Sauvegarder toutes les données
      await api.saveSetup();
      debug.info('  ✅ Setup sauvegardé');
      
      const scenesPayload = JSON.stringify({
        version: '1.0', 
        scenes: store.scenes,
        sceneFolders: store.sceneFolders || { folders: [], order: [] }
      });
      await api.saveScenesChunked(scenesPayload);
      debug.info('  ✅ Scènes et dossiers sauvegardés');
      
      await api.saveSequences();
      debug.info('  ✅ Séquences sauvegardées');
      
      await api.saveSets();
      debug.info('  ✅ Sets sauvegardés');
      
      // Les links sont maintenant sauvegardés dans les scènes, pas globalement
      
      await api.saveVirtualDimmers();
      debug.info('  ✅ Virtual Dimmers sauvegardés');
      
      if (monitor2dManager) {
        await monitor2dManager.save();
        debug.info('  ✅ Monitor 2D sauvegardé');
      }
      
      await api.saveCustomDesks();
      debug.info('  ✅ Custom Desks sauvegardés');
      
      debug.info('✅ PUSH terminé avec succès');
      alert('✅ Configuration poussée vers l\'ESP32 avec succès');
    } catch (error) {
      console.error('❌ Erreur lors du PUSH:', error);
      alert('❌ Erreur lors du PUSH: ' + error.message);
    }
  },
  
  // Synchroniser la configuration du navigateur depuis l'ESP32
  async syncFromESP32() {
    const confirmMsg = '🔄 Synchroniser depuis l\'ESP32 ?\n\n⚠️ ATTENTION : Cela écrasera la configuration actuelle du navigateur avec celle de l\'ESP32.';
    if (!confirm(confirmMsg)) {
      return;
    }
    
    try {
      debug.info('🔄 SYNC: Chargement de la configuration depuis ESP32...');
      
      // Charger toutes les données
      await api.loadSetup();
      debug.info('  ✅ Setup chargé');
      
      await api.loadScenes();
      debug.info('  ✅ Scènes chargées');
      
      await api.loadSequences();
      debug.info('  ✅ Séquences chargées');
      
      await api.loadSets();
      debug.info('  ✅ Sets chargés');
      
      // Les links sont maintenant chargés depuis les scènes, pas globalement
      
      await api.loadVirtualDimmers();
      debug.info('  ✅ Virtual Dimmers chargés');
      
      if (monitor2dManager) {
        await monitor2dManager.load();
        debug.info('  ✅ Monitor 2D chargé');
      }
      
      await api.loadCustomDesks();
      debug.info('  ✅ Custom Desks chargés');
      
      await api.loadDMXState();
      debug.info('  ✅ État DMX chargé');
      
      // Rafraîchir l'interface
      if (window.dmxApp && window.dmxApp.renderFixtures) {
        window.dmxApp.renderFixtures();
      }
      
      if (window.dmxApp && window.dmxApp.renderVirtualDimmers) {
        window.dmxApp.renderVirtualDimmers();
      }
      
      if (window.renderScenes) {
        window.renderScenes();
      }
      
      if (scenesPage && scenesPage.renderSelector) {
        scenesPage.renderSelector();
      }
      
      debug.info('✅ SYNC terminé avec succès');
      alert('✅ Configuration synchronisée depuis l\'ESP32 avec succès');
    } catch (error) {
      console.error('❌ Erreur lors du SYNC:', error);
      alert('❌ Erreur lors du SYNC: ' + error.message);
    }
  },
  
  openSet(setId) {
    if (!setsManager) return;
    setsManager.openSet(setId);
  },
  
  renderFixtures,
  updateIntensityFaderColor,
  updateFullModeRgbFaders,
  toggleLocalFiles,
  
  // Utilitaire : calculer une couleur de texte lisible (noir ou blanc) basée sur la couleur de fond
  getReadableTextColor(hexColor) {
    // Supprimer le '#' si présent
    const hex = hexColor.replace('#', '');
    
    // Convertir en RGB
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    
    // Calculer la luminosité relative (formule W3C)
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    
    // Retourner noir si lumineux, blanc si sombre
    return luminance > 0.5 ? '#000' : '#fff';
  },
  
  // Actions
  async newDocument(skipConfirm = false) {
    if (!skipConfirm && !confirm('⚠️ ATTENTION : Cette action va supprimer TOUTES les fixtures, virtual dimmers, links, scènes, séquences, mappings MIDI et configuration du moniteur 2D.\n\nVoulez-vous vraiment créer un nouveau document vide ?')) {
      return;
    }
    
    try {
      // Réinitialiser le store
      store.setup.fixtures = [];
      store.scenes = [];
      store.sceneFolders = { folders: [], order: [] }; // CORRECTION : Réinitialiser les dossiers de scènes
      store.sequences = []; // CORRECTION : Réinitialiser les séquences
      store.sets = [];
      store.links = [];
      store.dmx = Array(512).fill(0);
      store.lockedChannels.fill(-1); // Réinitialiser les locked channels
      // Réinitialiser les custom desks (vider canevas et valeurs)
      if (Array.isArray(store.customDesks)) {
        store.customDesks.forEach(desk => {
          if (!desk) return;
          desk.elements = [];
          // garder nom/id; remettre dimensions par défaut si non définies
          if (typeof desk.width !== 'number') desk.width = 1200;
          if (typeof desk.height !== 'number') desk.height = 800;
          if (typeof desk.gridSize !== 'number') desk.gridSize = 10;
        });
      }
      
      // Réinitialiser les mappings MIDI
      store.midiMappings = { faders: {}, scenes: {} };
      
      // Réinitialiser le moniteur 2D aux valeurs par défaut
      store.monitor2d = {
        mode: 'off',
        gridWidth: 12,
        gridHeight: 8,
        fixturePositions: {},
        dimmerColors: {}
      };
      
      // Arrêter toute séquence en cours
      if (store.activeSequence) {
        store.activeSequence = null;
      }
      
      // Sauvegarder l'état vide
      await api.saveSetup();
      await api.saveScenes();
      await api.saveSequences(); // CORRECTION : Sauvegarder les séquences vides
      await api.saveSets();
      // Les links sont maintenant sauvegardés dans les scènes, pas globalement
      await api.saveVirtualDimmers();
      
      // Sauvegarder la configuration du moniteur 2D
      if (monitor2dManager) {
        await monitor2dManager.save();
        monitor2dManager.updateDisplay();
        if (window.dmxApp && window.dmxApp.updateMonitor2DModeLabel) {
          window.dmxApp.updateMonitor2DModeLabel();
        }
      }
      
      // Fermer/vider l'éditeur de canevas custom s'il est ouvert
      try {
        if (window.CanvasEditor && window.CanvasEditor.currentInstance && typeof window.CanvasEditor.currentInstance.close === 'function') {
          window.CanvasEditor.currentInstance.close();
        }
      } catch (e) {
        console.warn('CanvasEditor close warning:', e);
      }
      try {
        const overlay = document.querySelector('.canvas-editor-overlay');
        if (overlay && overlay.parentNode) {
          overlay.parentNode.removeChild(overlay);
        }
      } catch (e) {
        console.warn('CanvasEditor overlay cleanup warning:', e);
      }
      
      // Rafraîchir l'affichage
      renderFixtures();
      
      // Rafraîchir les scènes (si l'onglet est actif)
      if (window.renderScenes) {
        window.renderScenes();
      }
      
      // Revenir en mode EDIT sur le DESK 1 et désactiver le custom desk
      store.mode = 'EDIT';
      store.currentDesk = 1;
      store.isCustomDeskActive = false;
      store.activeCustomDeskId = null;
      
      // Retirer la classe custom-desk-active du conteneur parent
      const contentContainer = document.querySelector('.content');
      if (contentContainer) {
        contentContainer.classList.remove('custom-desk-active');
      }
      
      if (typeof window.dmxApp?.switchTab === 'function') {
        await window.dmxApp.switchTab('fixtures');
      }
      if (window.dmxApp && window.dmxApp.renderFixtures) {
        window.dmxApp.renderFixtures();
      }
      
      debug.info('✅ Nouveau document créé');
    } catch (error) {
      console.error('❌ Erreur lors de la réinitialisation:', error);
      alert('Erreur lors de la réinitialisation du document');
    }
  },
  
  async switchMode(mode) {
    // Si on passe de LIVE vers EDIT, restaurer le Monitor 2D si nécessaire
    if (mode === 'EDIT' && store.mode === 'LIVE') {
      this.saveEditableSceneIfModified();
      // Restaurer le Monitor 2D si on était sur un custom desk
      if (store.isCustomDeskActive && customDesksManager && customDesksManager.restoreMonitor2DContainer) {
        customDesksManager.restoreMonitor2DContainer();
      }
    }
    
    // Si on passe en LIVE, sauvegarder les scènes et mappings MIDI avant
    if (mode === 'LIVE' && store.mode === 'EDIT') {
      // Sortir automatiquement du mode MIDI LEARN si actif
      if (midiManager && midiManager.isLearning) {
        midiManager.stopLearn();
        store.editMode = null; // CORRECTION : Réinitialiser editMode
        document.getElementById('btn-midi-learn')?.classList.remove('active');
      }
      
      if (scenesManager) {
        await scenesManager.saveAllScenes();
      }
      if (midiManager) {
        await midiManager.saveAllMidiMappings();
      }
      
      // Sauvegarder l'onglet actif avant de passer en LIVE
      store.previousTabBeforeLive = store.activeTab;

      if (store.activeTab === 'scenes-matrix' && scenesPage) {
        const subTab = scenesPage.currentTab || store.activeScenesTab || 'desks';
        store.previousScenesSubTabBeforeLive = subTab;
        
        // Mémoriser l'état de sélection dans l'onglet scenes-matrix
        store.previousScenesSelectionBeforeLive = {
          selectedItem: scenesPage.selectedItem ? { ...scenesPage.selectedItem } : null,
          selectedScene: scenesPage.selectedScene,
          selectedSequenceId: scenesPage.selectedSequenceId,
          selectedStepIndex: scenesPage.selectedStepIndex,
          linksMode: scenesPage.linksMode,
          linksModeSceneId: scenesPage.linksModeSceneId,
          multiSelectedScenes: scenesPage.multiSelectedScenes ? Array.from(scenesPage.multiSelectedScenes) : [],
          multiSelectionMode: scenesPage.multiSelectionMode,
          primarySceneId: scenesPage.primarySceneId
        };
      } else {
        store.previousScenesSubTabBeforeLive = null;
        store.previousScenesSelectionBeforeLive = null;
      }
      
      // Changer automatiquement vers l'onglet DESK (fixtures)
      if (store.activeTab !== 'fixtures') {
        await this.switchTab('fixtures');
      }
    }
    
    // Si on revient en EDIT depuis LIVE, restaurer l'onglet précédent et la sélection
    if (mode === 'EDIT' && store.mode === 'LIVE' && store.previousTabBeforeLive) {
      const tabToRestore = store.previousTabBeforeLive;
      store.previousTabBeforeLive = null; // Réinitialiser après restauration
      const subTabToRestore = store.previousScenesSubTabBeforeLive;
      store.previousScenesSubTabBeforeLive = null;
      const selectionToRestore = store.previousScenesSelectionBeforeLive;
      store.previousScenesSelectionBeforeLive = null;

      // Restaurer l'onglet précédent s'il est différent de l'onglet actuel
      if (tabToRestore !== store.activeTab) {
        await this.switchTab(tabToRestore);
      }
      
      // Restaurer l'état de sélection dans l'onglet scenes-matrix
      if (tabToRestore === 'scenes-matrix' && scenesPage) {
        if (subTabToRestore) {
          scenesPage.setPreferredTab(subTabToRestore);
        }
        
        // Attendre que l'onglet soit rendu avant de restaurer la sélection
        setTimeout(() => {
          if (selectionToRestore) {
            // Restaurer l'état de sélection
            scenesPage.selectedItem = selectionToRestore.selectedItem;
            scenesPage.selectedScene = selectionToRestore.selectedScene;
            scenesPage.selectedSequenceId = selectionToRestore.selectedSequenceId;
            scenesPage.selectedStepIndex = selectionToRestore.selectedStepIndex;
            scenesPage.multiSelectedScenes = new Set(selectionToRestore.multiSelectedScenes || []);
            scenesPage.multiSelectionMode = selectionToRestore.multiSelectionMode || false;
            scenesPage.primarySceneId = selectionToRestore.primarySceneId;
            
            // Restaurer l'affichage (liste de gauche + surlignage + éditeur)
            scenesPage.renderSelector();
            scenesPage.updateSelectorHighlight();
            scenesPage.renderEditor();
            
            // Si on était en mode LINKS, réactiver le mode LINKS APRÈS avoir restauré la sélection
            if (selectionToRestore.linksMode && selectionToRestore.linksModeSceneId) {
              const scene = scenesPage.findSceneById(selectionToRestore.linksModeSceneId);
              if (scene) {
                scenesPage.enableSceneLinksMode(scene);
                // Ré-render l'éditeur pour afficher le mode LINKS
                scenesPage.renderEditor();
              }
            }
          }
        }, 250); // Délai pour laisser le rendu se terminer
      }
    }
    
    // Forcer le contexte DESK 1 à l'entrée en EDIT et sortir du custom desk
    if (mode === 'EDIT') {
      store.currentDesk = 1;
      store.isCustomDeskActive = false;
      store.activeCustomDeskId = null;
      
      // Retirer la classe custom-desk-active du conteneur parent
      const contentContainer = document.querySelector('.content');
      if (contentContainer) {
        contentContainer.classList.remove('custom-desk-active');
      }
      
      // Nettoyer tout style/canvas custom restant pour retrouver l'affichage standard
      const container = document.getElementById('fixtures-container');
      if (container) {
        container.classList.remove('custom-live-canvas');
        container.style.display = '';
        container.style.position = '';
        container.style.width = '';
        container.style.height = '';
        container.style.minHeight = '';
        container.style.minWidth = '';
        container.style.overflow = '';
        container.style.touchAction = '';
        container.style.userSelect = '';
        container.style.background = '';
        container.style.backgroundSize = '';
      }
      
      // Ré-afficher d'éventuels éléments masqués par le mode custom LIVE
      try {
        document.querySelectorAll('.fixture-group, .scene-button, .sequence-button, .set-button, .scene-column, .scene-slot, .scene-button-wrapper').forEach(el => {
          el.style.display = '';
          el.style.visibility = '';
          el.style.position = '';
          el.style.left = '';
          el.style.top = '';
          el.style.width = '';
          el.style.height = '';
          el.style.zIndex = '';
        });
      } catch (e) {
        console.warn('Cleanup EDIT visibility warning:', e);
      }
    }
    
    store.mode = mode;
    debug.verbose('Mode switched to:', mode);
    
    // Sauvegarder le mode dans localStorage pour le restaurer au prochain chargement
    localStorage.setItem('dmxConsoleMode', mode);
    
    // Appliquer la classe CSS au body
    document.body.className = mode === 'LIVE' ? 'mode-live' : 'mode-edit';
    
    // Afficher/masquer le bouton de switch desk
    this.updateSwitchDeskButton();
    
    // Afficher/masquer le bouton DESK
    this.updateBackToDeskButton();
    
    // Re-rendre les fixtures pour appliquer le filtrage DESK
    if (window.renderFixtures) {
      window.renderFixtures();
    }
    if (window.renderScenes) {
      window.renderScenes();
    }
    
    // Rafraîchir le Monitor 2D pour mettre à jour la liste des fixtures (EDIT only)
    if (monitor2dManager && store.monitor2d.mode !== 'off') {
      monitor2dManager.renderGrid();
    }
  },
  
  // Moniteur 2D
  cycleMonitor2DMode() {
    const modes = ['off', 'split', 'float'];
    const currentIndex = modes.indexOf(store.monitor2d.mode);
    const nextMode = modes[(currentIndex + 1) % modes.length];
    monitor2dManager.setMode(nextMode);
  },
  
  updateMonitor2DModeLabel() {
    const label = document.getElementById('monitor2d-mode-label');
    if (label) {
      label.textContent = store.monitor2d.mode.toUpperCase();
    }
    
    // Mettre à jour aussi le bouton rond en mode LIVE
    const monitor2dBtn = document.getElementById('btn-monitor2d-toggle');
    if (monitor2dBtn) {
      monitor2dBtn.classList.toggle('active', store.monitor2d.mode !== 'off');
    }
  },
  
  updateSwitchDeskButton() {
    const btn = document.getElementById('btn-switch-desk');
    if (!btn) return;
    
    if (store.mode === 'LIVE') {
      // Afficher le nom du desk COURANT
      const currentDesk = store.currentDesk;
      
      if (typeof currentDesk === 'number') {
        btn.textContent = `DESK ${currentDesk}`;
      } else if (typeof currentDesk === 'string' && currentDesk.startsWith('custom')) {
        const customNum = currentDesk.replace('custom', '');
        btn.textContent = `CUSTOM ${customNum}`;
      } else {
        btn.textContent = 'DESK 1';
      }
      btn.style.display = 'block';
    } else {
      // Masquer en mode EDIT
      btn.style.display = 'none';
    }
  },
  
  switchToOtherDesk() {
    // Cycle : desk1 → desk2 → custom1 → custom2 → custom3 → desk1
    const deskSequence = [1, 2, 'custom1', 'custom2', 'custom3'];
    const currentIndex = deskSequence.indexOf(store.currentDesk);
    const nextIndex = (currentIndex + 1) % deskSequence.length;
    const nextDesk = deskSequence[nextIndex];
    this.switchDesk(nextDesk);
  },
  
  cycleCustomDesk() {
    // Cycle entre custom1, custom2, custom3
    const customDesks = ['custom1', 'custom2', 'custom3'];
    const currentDesk = store.currentDesk;
    
    // Si on est déjà sur un custom desk, passer au suivant
    if (typeof currentDesk === 'string' && currentDesk.startsWith('custom')) {
      const currentIndex = customDesks.indexOf(currentDesk);
      const nextIndex = (currentIndex + 1) % customDesks.length;
      this.switchDesk(customDesks[nextIndex]);
    } else {
      // Sinon, aller sur custom1
      this.switchDesk('custom1');
    }
  },
  
  // Gestion des contrôles LIVE (bouton rond + panel)
  showLiveControls() {
    if (typeof window.showLiveControls === 'function') {
      window.showLiveControls();
    }
  },
  
  resetLiveControlsTimer() {
    if (typeof window.resetLiveControlsTimer === 'function') {
      window.resetLiveControlsTimer();
    }
  },
  
  // Toggle MIDI Learn depuis le mode LIVE
  toggleMidiLearn() {
    // Vérifier que MIDI est initialisé
    if (!midiManager || !midiManager.midiAccess) {
      alert('⚠️ MIDI non initialisé. Veuillez d\'abord initialiser MIDI depuis les paramètres.');
      return;
    }
    
    // Toggle le mode MIDI Learn
    if (store.midiLearnMode) {
      midiManager.stopLearn();
    } else {
      midiManager.startLearn();
    }
    
    // Mettre à jour le bouton
    const midiLearnBtn = document.getElementById('btn-midi-learn');
    if (midiLearnBtn) {
      midiLearnBtn.classList.toggle('active', store.midiLearnMode);
    }
    
    debug.info(`MIDI Learn ${store.midiLearnMode ? 'activé' : 'désactivé'} depuis le mode LIVE`);
  },
  
  // Toggle 2D Monitor depuis le mode LIVE
  toggleMonitor2D() {
    if (!monitor2dManager) {
      return;
    }
    
    // Toggle entre 'off' et 'float'
    const newMode = store.monitor2d.mode === 'off' ? 'float' : 'off';
    monitor2dManager.setMode(newMode);
    
    // Mettre à jour le bouton
    const monitor2dBtn = document.getElementById('btn-monitor2d-toggle');
    if (monitor2dBtn) {
      monitor2dBtn.classList.toggle('active', newMode !== 'off');
    }
    
    debug.info(`Monitor 2D ${newMode === 'off' ? 'désactivé' : 'activé (float)'} depuis le mode LIVE`);
  },
  
  // Mode Arrange pour réorganiser les éléments en LIVE (DESK1/DESK2)
  toggleArrangeMode() {
    // Ne fonctionne qu'en mode LIVE sur DESK1 ou DESK2 (pas custom)
    if (store.mode !== 'LIVE' || typeof store.currentDesk === 'string') {
      return;
    }
    
    store.arrangeMode = !store.arrangeMode;
    
    // Mettre à jour le bouton
    const arrangeBtn = document.getElementById('btn-arrange-mode');
    if (arrangeBtn) {
      arrangeBtn.classList.toggle('active', store.arrangeMode);
    }
    
    // Mettre à jour la classe sur le body
    document.body.classList.toggle('arrange-mode-active', store.arrangeMode);
    
    // Re-render pour appliquer les changements
    if (this.renderFixtures) {
      this.renderFixtures();
    }
    
    debug.info(`Mode Arrange ${store.arrangeMode ? 'activé' : 'désactivé'} pour DESK ${store.currentDesk}`);
  },
  
  // Toggle PATCH sidebar (left panel)
  togglePatchSidebar() {
    const sidebar = document.getElementById('patch-sidebar');
    if (sidebar) {
      sidebar.classList.toggle('collapsed');
      // Sauvegarder l'état dans localStorage
      localStorage.setItem('patchSidebarCollapsed', sidebar.classList.contains('collapsed'));
    }
  },
  
  // Toggle PATCH info panel (right panel)
  togglePatchInfoPanel() {
    const panel = document.getElementById('patch-info-panel');
    if (panel) {
      panel.classList.toggle('collapsed');
      // Sauvegarder l'état dans localStorage
      localStorage.setItem('patchInfoPanelCollapsed', panel.classList.contains('collapsed'));
    }
  },
  
  // Toggle EDITORS left panel (scenes selector)
  toggleScenesLeftPanel() {
    const panel = document.getElementById('scenes-left-panel');
    if (panel) {
      panel.classList.toggle('collapsed');
      // Sauvegarder l'état dans localStorage
      localStorage.setItem('scenesLeftPanelCollapsed', panel.classList.contains('collapsed'));
    }
  },
  
  async switchTab(tab) {
    const previousTab = store.activeTab;
    
    // Vérifier si on quitte le patch avec des changements non enregistrés
    if (previousTab === 'patch' && patchManager.isDirty && tab !== 'patch') {
      if (!confirm('Vous avez des modifications non enregistrées dans le Patch. Voulez-vous vraiment quitter ?')) {
        return; // Annuler le changement d'onglet
      }
      // OK cliqué : annuler les modifications (sans confirmation car déjà demandée)
      patchManager.cancel(true);
    }
    
    // SCENE ISOLATION : Restaurer l'état DMX si on quitte le mode Scene Isolation
    if (previousTab === 'scenes-matrix' && tab !== 'scenes-matrix') {
      if (scenesPage && scenesPage.currentTab === 'scenes' && store.scenePreviewMode === 'sceneIsolation') {
        api.restoreDmxStateBeforeIsolation();
      }
    }
    
    // Sauvegarder les scènes et mappings MIDI si on quitte l'onglet SCENES (DESK EDIT)
    if (previousTab === 'scenes-matrix' && tab !== 'scenes-matrix') {
      // Sortir automatiquement du mode MIDI LEARN si actif
      if (midiManager && midiManager.isLearning) {
        midiManager.stopLearn();
        store.editMode = null; // CORRECTION : Réinitialiser editMode
        document.getElementById('btn-midi-learn')?.classList.remove('active');
      }
      
      if (scenesManager) {
        await scenesManager.saveAllScenes();
      }
      if (midiManager) {
        await midiManager.saveAllMidiMappings();
      }
      if (window.dmxApp?.scenesPage?.linksMode) {
        window.dmxApp.scenesPage.disableSceneLinksMode();
      }
    }
    
    // SCENE ISOLATION : Sauvegarder l'état DMX si on entre en mode Scene Isolation
    if (tab === 'scenes-matrix' && previousTab !== 'scenes-matrix') {
      // Attendre que scenesPage soit initialisé
      setTimeout(() => {
        if (scenesPage && scenesPage.currentTab === 'scenes' && store.scenePreviewMode === 'sceneIsolation') {
          api.saveDmxStateBeforeIsolation();
        }
      }, 150);
    }
    
    store.activeTab = tab;
    debug.verbose('Tab switched to:', tab);
    
    // Gérer l'affichage des vues
    document.querySelectorAll('.fixtures-view, .full-universe-view, .scenes-view, .patch-view, .scenes-matrix-view').forEach(view => {
      view.classList.remove('active');
    });
    
    if (tab === 'fixtures') {
      document.getElementById('fixtures-view')?.classList.add('active');
      setTimeout(() => {
        if (window.renderFixtures) window.renderFixtures();
      }, 100);
    } else if (tab === 'full') {
      document.getElementById('full-view')?.classList.add('active');
      setTimeout(() => this.renderChannelsView(), 100);
    } else if (tab === 'patch') {
      document.getElementById('patch-view')?.classList.add('active');
      setTimeout(() => patchManager.init(), 100);
    } else if (tab === 'scenes-matrix') {
      document.getElementById('scenes-matrix-view')?.classList.add('active');
      setTimeout(() => {
        if (scenesPage) {
          scenesPage.init();
        }
      }, 100);
    }
    
    // Mettre à jour les onglets actifs (seulement pour CHANNELS et PATCH, pas pour fixtures)
    document.querySelectorAll('.tabs-inline button').forEach(btn => {
      btn.classList.remove('active');
    });
    const tabBtn = document.getElementById(`tab-${tab}`);
    if (tabBtn) {
      tabBtn.classList.add('active');
    }
    
    // Afficher/masquer les contrôles selon l'onglet
    const controlsInline = document.querySelector('.controls-inline');
    const channelsNavInline = document.querySelector('.channels-navigation-inline');
    
    if (tab === 'full') {
      // En mode CHANNELS : masquer les contrôles, afficher la navigation
      if (controlsInline) controlsInline.style.display = 'none';
      if (channelsNavInline) channelsNavInline.style.display = 'flex';
    } else {
      // Autres onglets : afficher les contrôles, masquer la navigation
      if (controlsInline) controlsInline.style.display = 'flex';
      if (channelsNavInline) channelsNavInline.style.display = 'none';
    }
    
    // Gérer l'affichage du bouton "DESK"
    this.updateBackToDeskButton();
  },
  
  async handleTubesClick(event) {
    // Vérifier le mode actuel
    try {
      const response = await fetch('/api/status');
      if (response.ok) {
        const data = await response.json();
        if (data.mode === 1) {
          // Mode 1 : afficher un message d'avertissement
          event.preventDefault();
          alert('⚠️ Mode 1 (Web(WiFi) → DMX)\n\nCe mode ne permet pas de piloter des TUBES via ESP-NOW.\nSeule la sortie DMX filaire est disponible.');
          return false;
        }
      }
    } catch (error) {
      debug.error('Erreur vérification mode:', error);
      // En cas d'erreur, laisser le comportement par défaut
    }
    // Pour les autres modes, comportement normal (redirection)
    return true;
  },

  backToDesk() {
    // Retourner à la vue DESK (fixtures)
    store.activeTab = 'fixtures';
    
    // Masquer toutes les vues
    document.querySelectorAll('.fixtures-view, .full-universe-view, .scenes-view, .patch-view, .scenes-matrix-view').forEach(view => {
      view.classList.remove('active');
    });
    
    // Afficher la vue fixtures
    document.getElementById('fixtures-view')?.classList.add('active');
    
    // Retirer l'état actif de tous les onglets
    document.querySelectorAll('.tabs-inline button').forEach(btn => {
      btn.classList.remove('active');
    });
    
    // Activer le bouton DESK correspondant
    const currentDesk = store.currentDesk || 1;
    const deskBtn = document.getElementById(`desk-${currentDesk}`);
    if (deskBtn) {
      deskBtn.classList.add('active');
    }
    
    // Rafraîchir les fixtures
    setTimeout(() => {
      if (window.renderFixtures) window.renderFixtures();
    }, 100);
    
    // Mettre à jour l'affichage des contrôles
    const controlsInline = document.querySelector('.controls-inline');
    const channelsNavInline = document.querySelector('.channels-navigation-inline');
    if (controlsInline) controlsInline.style.display = 'flex';
    if (channelsNavInline) channelsNavInline.style.display = 'none';
    
    // Mettre à jour le bouton DESK
    this.updateBackToDeskButton();
  },
  
  updateBackToDeskButton() {
    const backToDeskBtn = document.getElementById('btn-back-to-desk');
    if (!backToDeskBtn) return;
    
    // Afficher le bouton DESK uniquement en mode EDIT et si on n'est pas déjà sur la vue fixtures
    const isEditMode = store.mode === 'EDIT';
    const isNotOnDesk = store.activeTab !== 'fixtures';
    
    backToDeskBtn.style.display = (isEditMode && isNotOnDesk) ? 'inline-block' : 'none';
  },
  
  switchDesk(desk) {
    store.currentDesk = desk;
    debug.verbose('Desk switched to:', desk);
    
    // Sauvegarder le desk dans localStorage pour le restaurer au prochain chargement
    localStorage.setItem('dmxConsoleDesk', JSON.stringify(desk));
    
    // Restaurer le Monitor 2D avant de changer de desk (si on était sur un custom desk)
    if (store.isCustomDeskActive && customDesksManager && customDesksManager.restoreMonitor2DContainer) {
      customDesksManager.restoreMonitor2DContainer();
    }

    // Si c'est un custom desk
    if (typeof desk === 'string' && desk.startsWith('custom')) {
      // En mode LIVE, afficher le custom desk
      if (store.mode === 'LIVE') {
        store.activeTab = 'fixtures';
        document.querySelectorAll('.fixtures-view, .full-universe-view, .scenes-view, .patch-view, .scenes-matrix-view').forEach(view => {
          view.classList.remove('active');
        });
        document.getElementById('fixtures-view')?.classList.add('active');
        
        // Afficher le bouton lock/unlock et les dimensions
        const lockBtn = document.getElementById('btn-custom-desk-lock-toggle');
        const dimensionsDiv = document.getElementById('custom-desk-dimensions');
        if (lockBtn) {
          lockBtn.style.display = 'block';
          // Réinitialiser à locked par défaut
          store.customDeskUnlocked = false;
          this.updateLockToggleButton();
        }
        if (dimensionsDiv) {
          dimensionsDiv.style.display = 'flex';
        }
        
        setTimeout(() => {
          if (customDesksManager) {
            customDesksManager.renderLiveDesk(desk);
          }
        }, 50);
      } else {
        // En mode EDIT, les custom desks sont configurés via la page Sets
        // Pas d'action nécessaire ici
      }
    } else {
      // Desk 1 ou 2 normal
      store.activeTab = 'fixtures';
      
      // Désactiver le mode custom desk
      store.isCustomDeskActive = false;
      store.activeCustomDeskId = null;
      
      // Retirer la classe custom-desk-active du conteneur parent
      const contentContainer = document.querySelector('.content');
      if (contentContainer) {
        contentContainer.classList.remove('custom-desk-active');
      }
      
      // Nettoyer la classe canvas custom si présente
      const container = document.getElementById('fixtures-container');
      if (container) {
        container.classList.remove('custom-live-canvas');
      }
      
      // Mettre à jour les boutons actifs
      document.querySelectorAll('.tabs-inline button').forEach(btn => {
        btn.classList.remove('active');
      });
      document.getElementById(`desk-${desk}`)?.classList.add('active');
      
      // Afficher la vue fixtures
      document.querySelectorAll('.fixtures-view, .full-universe-view, .scenes-view, .patch-view, .scenes-matrix-view').forEach(view => {
        view.classList.remove('active');
      });
      document.getElementById('fixtures-view')?.classList.add('active');
      
      // Rafraîchir l'affichage avec le filtre en mode normal
      setTimeout(() => {
        const container = document.getElementById('fixtures-container');
        if (container) {
          // Réinitialiser TOUS les styles du container (retour au CSS par défaut flex/grid)
          container.style.display = '';
          container.style.position = '';
          container.style.width = '';
          container.style.height = '';
          container.style.minHeight = '';
          container.style.minWidth = '';
          container.style.overflow = '';
          container.style.touchAction = '';
          container.style.userSelect = '';
          container.style.background = '';
          container.style.backgroundSize = '';
        }
        
        // Restaurer le viewport
        const viewport = document.querySelector('meta[name="viewport"]');
        if (viewport) {
          viewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
        }
        
        if (window.renderFixtures) window.renderFixtures();
      }, 50);
    }
    
    // Afficher les contrôles
    const controlsInline = document.querySelector('.controls-inline');
    const channelsNavInline = document.querySelector('.channels-navigation-inline');
    if (controlsInline) controlsInline.style.display = 'flex';
    if (channelsNavInline) channelsNavInline.style.display = 'none';
    
    // Mettre à jour le bouton de switch
    this.updateSwitchDeskButton();
  },
  
  toggleFixtureDeskVisibility(fixtureId, desk) {
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (fixture) {
      fixture[`d${desk}`] = !fixture[`d${desk}`];
      fixturesManager.api.saveSetup();
      // Pas besoin de re-rendre, juste mettre à jour le bouton visuellement sera fait par le CSS
      this.renderFixtures();
    }
  },
  
  toggleSceneDeskVisibility(sceneId, desk) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (scene) {
      scene[`d${desk}`] = !scene[`d${desk}`];
      scenesManager.api.saveScenes();
      this.renderFixtures();
    }
  },
  
  // Basculer le mode d'affichage RGB (complet/réduit)
  toggleRgbDisplayMode() {
    const newMode = store.rgbDisplayMode === 'full' ? 'compact' : 'full';
    this.setRgbDisplayMode(newMode);
  },
  
  // Définir le mode d'affichage RGB
  setRgbDisplayMode(mode) {
    if (mode !== 'full' && mode !== 'compact') {
      console.error('Invalid RGB display mode:', mode);
      return;
    }
    
    store.rgbDisplayMode = mode;
    localStorage.setItem('rgbDisplayMode', mode);
    
    // Rafraîchir l'affichage des fixtures
    this.renderFixtures();
  },
  
  // Définir la fréquence d'animation des faders
  setFaderAnimationRate(rate) {
    const clampedRate = Math.max(1, Math.min(25, rate));
    store.faderAnimationRate = clampedRate;
    localStorage.setItem('faderAnimationRate', clampedRate.toString());
    debug.info(`Fréquence d'animation des faders définie à ${clampedRate} Hz`);
  },
  
  openSceneEditModal(sceneId) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    const isInBaseSet = window.dmxApp?.setsManager?.isSceneInBaseSet(sceneId) ?? false;
    
    // Créer l'overlay
    const overlay = document.createElement('div');
    overlay.className = 'scene-edit-modal-overlay';
    overlay.id = 'scene-edit-modal-overlay';
    
    // Créer le modal
    const modal = document.createElement('div');
    modal.className = 'scene-edit-modal';
    
    // Header
    const header = document.createElement('div');
    header.className = 'scene-edit-modal-header';
    header.innerHTML = `
      <div class="scene-edit-modal-title">
        <input type="color" 
               class="scene-edit-modal-color-input" 
               value="${scene.color}" 
               onchange="window.dmxApp.sceneModalUpdateColor('${sceneId}', this.value)"
               title="Couleur de la scène">
        <input type="text" 
               class="scene-edit-modal-name-input" 
               value="${scene.name}"
               onchange="window.dmxApp.sceneModalUpdateName('${sceneId}', this.value)"
               onkeydown="if(event.key === 'Enter') this.blur()"
               placeholder="Nom de la scène">
      </div>
      <button class="scene-edit-modal-close" onclick="window.dmxApp.closeSceneEditModal()">×</button>
    `;
    
    // Body
    const body = document.createElement('div');
    body.className = 'scene-edit-modal-body';
    
    // Section Propriétés
    const propsSection = document.createElement('div');
    propsSection.className = 'scene-edit-modal-section';
    propsSection.innerHTML = `
      <div class="scene-edit-modal-section-title">Propriétés</div>
      <div class="scene-edit-modal-props">
        <div class="scene-edit-modal-prop">
          <label>
            <input type="checkbox" 
                   ${scene.flashMode ? 'checked' : ''}
                   onchange="window.dmxApp.sceneModalToggleFlash('${sceneId}', this.checked)">
            Mode Flash
          </label>
        </div>
        <div class="scene-edit-modal-prop">
          <label>Fade-in (ms)</label>
          <input type="number" 
                 min="0" 
                 step="100" 
                 value="${scene.fadeTime || 1000}"
                 onchange="window.dmxApp.sceneModalUpdateFade('${sceneId}', parseInt(this.value))">
        </div>
        <div class="scene-edit-modal-prop ${scene.flashMode ? '' : 'disabled'}" id="fadeout-prop-${sceneId}">
          <label>Fade-out (ms)</label>
          <input type="number" 
                 min="0" 
                 step="100" 
                 value="${scene.fadeOutTime || scene.fadeTime || 1000}"
                 ${scene.flashMode ? '' : 'disabled'}
                 onchange="window.dmxApp.sceneModalUpdateFadeOut('${sceneId}', parseInt(this.value))">
        </div>
        <div class="scene-edit-modal-prop">
          <label>
            <input type="checkbox"
                   ${isInBaseSet ? 'checked' : ''}
                   onchange="window.dmxApp.sceneModalToggleBaseSet('${sceneId}', this.checked)">
            Deck principal
          </label>
        </div>
      </div>
    `;
    
    // Section Actions
    const actionsSection = document.createElement('div');
    actionsSection.className = 'scene-edit-modal-section';
    actionsSection.innerHTML = `
      <div class="scene-edit-modal-section-title">Actions</div>
      <div class="scene-edit-modal-actions">
        <button class="scene-edit-modal-btn" onclick="window.dmxApp.sceneModalDuplicateScene('${sceneId}')">
          📋 Duplicate
        </button>
        <button class="scene-edit-modal-btn danger" onclick="window.dmxApp.sceneModalDeleteScene('${sceneId}')">
          🗑️ Delete
        </button>
      </div>
    `;
    
    // Section Desks
    const desksSection = document.createElement('div');
    desksSection.className = 'scene-edit-modal-section';
    desksSection.innerHTML = `
      <div class="scene-edit-modal-section-title">Visibilité</div>
      <div class="scene-edit-modal-desk-toggles">
        <button class="scene-edit-modal-desk-toggle ${scene.d1 ? 'active' : ''}" 
                onclick="window.dmxApp.sceneModalToggleDesk('${sceneId}', 1)">
          Desk 1
        </button>
        <button class="scene-edit-modal-desk-toggle ${scene.d2 ? 'active' : ''}" 
                onclick="window.dmxApp.sceneModalToggleDesk('${sceneId}', 2)">
          Desk 2
        </button>
      </div>
    `;
    
    body.appendChild(propsSection);
    body.appendChild(actionsSection);
    body.appendChild(desksSection);
    
    modal.appendChild(header);
    modal.appendChild(body);
    overlay.appendChild(modal);
    
    // Fermer au clic sur l'overlay
    overlay.onclick = (e) => {
      if (e.target === overlay) {
        this.closeSceneEditModal();
      }
    };
    
    // Empêcher la propagation du clic sur le modal
    modal.onclick = (e) => {
      e.stopPropagation();
    };
    
    document.body.appendChild(overlay);
  },
  
  closeSceneEditModal() {
    const overlay = document.getElementById('scene-edit-modal-overlay');
    if (overlay) {
      overlay.remove();
    }
  },
  
  sceneModalUpdateScene(sceneId) {
    this.closeSceneEditModal();
    scenesManager.updateScene(sceneId);
  },
  
  sceneModalEditScene(sceneId) {
    this.closeSceneEditModal();
    scenesManager.editScene(sceneId);
  },
  
  sceneModalTriggerScene(sceneId) {
    scenesManager.triggerScene(sceneId);
  },
  
  async sceneModalDuplicateScene(sceneId) {
    if (!scenesManager?.duplicateScene) {
      console.warn('duplicateScene indisponible');
      return;
    }
    
    const newScene = await scenesManager.duplicateScene(sceneId);
    if (!newScene) {
      return;
    }
    
    // Fermer le modal et re-rendre
    this.closeSceneEditModal();
    
    if (typeof window.renderScenes === 'function') {
      window.renderScenes();
    }
    if (this.renderFixtures) {
      this.renderFixtures();
    }
    
    debug.info('✅ Scène dupliquée en mémoire via modal:', newScene.name);
  },
  
  sceneModalToggleFlash(sceneId, enabled) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (scene) {
      scene.flashMode = enabled;
      if (!scene.fadeOutTime) {
        scene.fadeOutTime = scene.fadeTime || 1000;
      }
      scenesManager.api.saveScenes();
      
      // Activer/désactiver le champ fade-out
      const fadeoutProp = document.getElementById(`fadeout-prop-${sceneId}`);
      const fadeoutInput = fadeoutProp?.querySelector('input');
      if (fadeoutProp && fadeoutInput) {
        if (enabled) {
          fadeoutProp.classList.remove('disabled');
          fadeoutInput.disabled = false;
        } else {
          fadeoutProp.classList.add('disabled');
          fadeoutInput.disabled = true;
        }
      }
    }
  },
  
  async sceneModalToggleBaseSet(sceneId, enabled) {
    if (this.setsManager) {
      await this.setsManager.setSceneInBaseSet(sceneId, enabled);
    }
  },

  sceneModalUpdateFadeOut(sceneId, value) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (scene) {
      scene.fadeOutTime = value;
      scenesManager.api.saveScenes();
    }
  },
  
  sceneModalDeleteScene(sceneId) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (scene && confirm(`Supprimer la scène "${scene.name}" ?`)) {
      this.closeSceneEditModal();
      scenesManager.removeScene(sceneId);
    }
  },
  
  sceneModalToggleDesk(sceneId, desk) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (scene) {
      scene[`d${desk}`] = !scene[`d${desk}`];
      scenesManager.api.saveScenes();
      
      // Mettre à jour visuellement le bouton
      const btn = document.querySelector(`.scene-edit-modal-desk-toggle[onclick*="'${sceneId}', ${desk}"]`);
      if (btn) {
        btn.classList.toggle('active');
      }
    }
  },
  
  sceneModalUpdateName(sceneId, newName) {
    const scene = store.scenes.find(s => s.id === sceneId);
    const trimmed = typeof newName === 'string' ? newName.trim() : '';
    if (!scene || !trimmed) {
      return;
    }

    if (scene.name === trimmed) {
      return;
    }

    scene.name = trimmed;

    if (scenesManager) {
      scenesManager.pendingSave = true;
    }

    if (this.renderFixtures) {
      this.renderFixtures();
    }

    if (this.scenesPage) {
      this.scenesPage.renderSelector();
      this.scenesPage.updateSelectorHighlight();
      this.scenesPage.renderEditor();
    }

    if (typeof window.renderScenes === 'function') {
      window.renderScenes();
    }

    debug.info(`✏️ Scène renommée (en mémoire): "${scene.name}"`);
  },
  
  sceneModalUpdateColor(sceneId, newColor) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (scene) {
      scene.color = newColor;
      scenesManager.api.saveScenes();
      
      // Mettre à jour le pad MIDI si une assignation existe
      if (midiManager) {
        const mapping = store.midiMappings.scenes[sceneId];
        if (mapping && mapping.type === 'note') {
          midiManager.sendPadLED(mapping.number, newColor);
        }
      }
      
      // Rafraîchir l'affichage des boutons de scènes
      if (this.renderFixtures) {
        this.renderFixtures();
      }
      
      debug.info(`🎨 Couleur de scène mise à jour: ${scene.name} -> ${newColor}`);
    }
  },
  
  sceneModalUpdateFade(sceneId, newFadeTime) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (scene && newFadeTime >= 0) {
      scene.fadeTime = newFadeTime;
      scenesManager.api.saveScenes();
      
      debug.info(`⏱️ Fade-in mis à jour: ${scene.name} -> ${newFadeTime}ms`);
    }
  },
  
  renderScenesMatrix() {
    const container = document.getElementById('scenes-matrix-container');
    if (!container) return;
    
    // S'il n'y a pas de scènes
    if (!store.scenes || store.scenes.length === 0) {
      container.innerHTML = `
        <div class="scenes-matrix-empty">
          <div class="scenes-matrix-empty-content">
            <h3>Aucune scène créée</h3>
            <p>Créez des scènes depuis DESK 1 ou DESK 2 pour les éditer ici</p>
          </div>
        </div>
      `;
      return;
    }
    
    // Initialiser la scène sélectionnée si pas déjà fait
    if (!this.selectedSceneId && store.scenes.length > 0) {
      this.selectedSceneId = store.scenes[0].id;
    }
    
    // Structure : liste à gauche + grille à droite
    const isEditMode = store.mode !== 'LIVE';

    let html = `
      <div class="scenes-list">
        <div class="scenes-list-header">Scènes</div>
        <div class="scenes-list-items">
    `;
    
    // Générer la liste des scènes
    store.scenes.forEach(scene => {
      const isActive = scene.id === this.selectedSceneId;
      const isLastActive = scene.id === store.lastActiveSceneId;
      html += `
        <div class="scene-list-item ${isActive ? 'active' : ''}" data-scene-id="${scene.id}">
          <div class="scene-list-item-color ${isLastActive ? 'active' : ''}" style="background: ${scene.color}" title="Cliquer sur la ligne pour lancer"></div>
          <span class="scene-list-item-name">${scene.name}</span>
          <button class="scene-list-edit-btn" onclick="event.stopPropagation(); dmxApp.openSceneEditModal('${scene.id}')" title="Éditer la scène">✏️</button>
        </div>
      `;
    });
    
    html += `
        </div>
        
        <div class="sets-list-header">
          Sets
          ${isEditMode ? '<button class="add-set-btn" id="add-set-btn" title="Nouveau set">+</button>' : ''}
        </div>
        <div class="sets-list-items">
    `;

    if (!store.sets || store.sets.length === 0) {
      html += `
          <div class="sets-empty">Aucun set disponible</div>
      `;
    } else {
      store.sets.forEach(set => {
        const count = set.items?.length || 0;
        const color = set.color || '#555';
        html += `
          <div class="set-list-item" data-set-id="${set.id}">
            <div class="set-list-item-color" style="background: ${color};"></div>
            <span class="set-list-item-name">${set.name || 'Set sans nom'}</span>
            <span class="set-list-item-info">${count} élément${count > 1 ? 's' : ''}</span>
            ${isEditMode ? `<button class="set-list-edit-btn" data-set-id="${set.id}" title="Éditer le set">✏️</button>` : ''}
            ${isEditMode ? `<button class="set-list-delete-btn" data-set-id="${set.id}" title="Supprimer le set">×</button>` : ''}
          </div>
        `;
      });
    }

    html += `
        </div>
        
        <div class="sequences-list-header">
          Séquences
          <button class="add-sequence-btn" onclick="dmxApp.sequencesManager.showCreateModal();" title="Nouvelle séquence">+</button>
        </div>
        <div class="sequences-list-items">
    `;
    
    // Générer la liste des séquences
    store.sequences.forEach(seq => {
      const isLastActive = seq.id === store.lastActiveSequenceId;
      html += `
        <div class="sequence-list-item" data-sequence-id="${seq.id}">
          <div class="sequence-list-item-color ${isLastActive ? 'active' : ''}" style="background: ${seq.color}; border: 2px solid #00ffaa;" title="Cliquer sur la ligne pour lancer"></div>
          <span class="sequence-list-item-name">${seq.name}</span>
          <span class="sequence-list-item-info">${seq.steps.length} steps · ${seq.loop ? 'Loop' : 'One-shot'}</span>
          <button class="sequence-list-edit-btn" onclick="event.stopPropagation(); dmxApp.sequencesManager.editSequence('${seq.id}');" title="Éditer la séquence">✏️</button>
          <button class="sequence-list-delete-btn" onclick="event.stopPropagation(); dmxApp.sequencesManager.deleteSequence('${seq.id}')" title="Supprimer">×</button>
        </div>
      `;
    });
    
    html += `
        </div>
      </div>
      <div class="scenes-channels-grid" id="scenes-channels-grid"></div>
    `;
    
    container.innerHTML = html;
    
    // Event listeners pour la liste des scènes
    document.querySelectorAll('.scene-list-item').forEach(item => {
      item.addEventListener('click', () => {
        this.selectScene(item.dataset.sceneId);
      });
    });

    // Gestion des sets
    document.querySelectorAll('.set-list-item').forEach(item => {
      item.addEventListener('click', () => {
        const setId = item.dataset.setId;
        if (setId) {
          this.openSet(setId);
        }
      });
    });

    if (isEditMode) {
      const addSetBtn = document.getElementById('add-set-btn');
      if (addSetBtn) {
        addSetBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.setsManager.showCreateModal();
        });
      }

      document.querySelectorAll('.set-list-edit-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const setId = btn.dataset.setId;
          if (setId) {
            this.setsManager.editSet(setId);
          }
        });
      });

      document.querySelectorAll('.set-list-delete-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const setId = btn.dataset.setId;
          if (setId) {
            await this.setsManager.deleteSet(setId);
          }
        });
      });
    }
    
    // Event listeners pour la liste des séquences
    document.querySelectorAll('.sequence-list-item').forEach(item => {
      item.addEventListener('click', () => {
        this.sequenceEngine.start(item.dataset.sequenceId);
      });
    });
    
    // Rendre la grille de canaux pour la scène sélectionnée
    this.renderSceneChannelsGrid();
  },
  
  selectScene(sceneId) {
    this.selectedSceneId = sceneId;
    
    // Mettre à jour visuellement la liste
    document.querySelectorAll('.scene-list-item').forEach(item => {
      item.classList.toggle('active', item.dataset.sceneId === sceneId);
    });
    
    // Lancer la scène (en mode EDIT, sans fade pour rapidité)
    this.recallScene(sceneId, store.mode === 'EDIT');
    
    // Re-rendre la grille
    this.renderSceneChannelsGrid();
  },
  
  renderSceneChannelsGrid() {
    const gridContainer = document.getElementById('scenes-channels-grid');
    if (!gridContainer) return;
    
    const scene = store.scenes.find(s => s.id === this.selectedSceneId);
    if (!scene) return;
    
    // Initialiser activeParams si absent
    if (!scene.activeParams) {
      scene.activeParams = this.getDefaultActiveParams(scene);
    }
    
    let html = `
      <div class="scenes-channels-toolbar">
        <button class="btn-select-all" onclick="dmxApp.selectAllSceneParams()">SELECT ALL</button>
        <button class="btn-select-none" onclick="dmxApp.selectNoneSceneParams()">SELECT NONE</button>
      </div>
    `;
    
    // Parcourir toutes les fixtures (sauf virtual dimmers)
    store.setup.fixtures.forEach(fixture => {
      if (fixture.type === 'virtualDimmer') return;
      
      // Utiliser comparaison insensible à la casse pour compatibilité avec import QLC+
      const fixtureType = store.fixtureTypes.find(ft => 
        ft.name.toLowerCase() === fixture.type.toLowerCase()
      );
      if (!fixtureType) return;
      
      // Section fixture
      html += `
        <div class="scene-fixture-section">
          <div class="scene-fixture-header">
            <div class="scene-fixture-color" style="background: ${this.getFixtureColor(fixture)}"></div>
            <span class="scene-fixture-name">${fixture.name}</span>
            <span class="scene-fixture-info">${fixture.type} · Ch ${fixture.startAddress}-${fixture.startAddress + fixture.channelCount - 1}</span>
          </div>
          <div class="scenes-channels-container">
      `;
      
      // Canaux de la fixture
      fixtureType.channels.forEach((channel, index) => {
        const dmxChannel = fixture.startAddress + index;
        const paramKey = `${fixture.id}.${channel.name}`;
        const isActive = scene.activeParams[paramKey] === true;
        
        html += `
          <div class="scene-channel-cell ${isActive ? 'active' : ''}" 
               data-scene-id="${scene.id}" 
               data-param-key="${paramKey}"
               data-dmx-channel="${dmxChannel}">
            <div class="scene-channel-number">${dmxChannel}</div>
            <div class="scene-channel-name">${this.getShortParamName(channel.name)}</div>
          </div>
        `;
      });
      
      html += `
          </div>
        </div>
      `;
    });
    
    gridContainer.innerHTML = html;
    
    // Ajouter les event listeners pour le drag
    this.initSceneChannelsDrag();
  },
  
  getFixtureColor(fixture) {
    // Essayer de générer une couleur basée sur le type
    const colors = {
      'RGB': '#ff0066',
      'RGBW': '#00ccff',
      'RGBAW': '#ffcc00',
      'Dimmer': '#888888'
    };
    return colors[fixture.type] || '#667eea';
  },
  
  initSceneChannelsDrag() {
    const cells = document.querySelectorAll('.scene-channel-cell');
    let isDragging = false;
    let hasDragged = false; // Tracker si un vrai drag a eu lieu
    let dragValue = null; // true pour activer, false pour désactiver
    let mouseDownCell = null;
    
    cells.forEach(cell => {
      const sceneId = cell.dataset.sceneId;
      const paramKey = cell.dataset.paramKey;
      
      // Début de drag
      cell.addEventListener('mousedown', (e) => {
        e.preventDefault();
        isDragging = true;
        hasDragged = false;
        mouseDownCell = cell;
        dragValue = !cell.classList.contains('active'); // Inverser l'état actuel
        this.toggleSceneChannel(sceneId, paramKey, dragValue);
        cell.classList.add('dragging');
      });
      
      // Drag sur la cellule
      cell.addEventListener('mouseenter', () => {
        if (isDragging && mouseDownCell !== cell) {
          hasDragged = true; // Un vrai drag a eu lieu (changement de cellule)
          this.toggleSceneChannel(sceneId, paramKey, dragValue);
          cell.classList.add('dragging');
        }
      });
      
      // Fin de drag
      cell.addEventListener('mouseleave', () => {
        cell.classList.remove('dragging');
      });
    });
    
    // Fin de drag global
    document.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        hasDragged = false;
        dragValue = null;
        mouseDownCell = null;
        cells.forEach(cell => cell.classList.remove('dragging'));
      }
    });
  },
  
  toggleSceneChannel(sceneId, paramKey, forceValue = null) {
    const scene = store.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    
    if (!scene.activeParams) {
      scene.activeParams = {};
    }
    
    // Toggle ou forcer la valeur
    if (forceValue !== null) {
      scene.activeParams[paramKey] = forceValue;
    } else {
      scene.activeParams[paramKey] = !scene.activeParams[paramKey];
    }
    
    // Mettre à jour visuellement
    const cell = document.querySelector(`.scene-channel-cell[data-scene-id="${sceneId}"][data-param-key="${paramKey}"]`);
    if (cell) {
      cell.classList.toggle('active', scene.activeParams[paramKey]);
    }
    
    // Sauvegarder
    scenesManager.api.saveScenes();
  },
  
  selectAllSceneParams() {
    const scene = store.scenes.find(s => s.id === this.selectedSceneId);
    if (!scene) return;
    
    if (!scene.activeParams) {
      scene.activeParams = {};
    }
    
    // Activer tous les paramètres
    Object.keys(scene.activeParams).forEach(paramKey => {
      scene.activeParams[paramKey] = true;
    });
    
    // Mettre à jour visuellement toutes les cellules
    document.querySelectorAll('.scene-channel-cell').forEach(cell => {
      cell.classList.add('active');
    });
    
    // Sauvegarder
    scenesManager.api.saveScenes();
  },
  
  selectNoneSceneParams() {
    const scene = store.scenes.find(s => s.id === this.selectedSceneId);
    if (!scene) return;
    
    if (!scene.activeParams) {
      scene.activeParams = {};
    }
    
    // Désactiver tous les paramètres
    Object.keys(scene.activeParams).forEach(paramKey => {
      scene.activeParams[paramKey] = false;
    });
    
    // Mettre à jour visuellement toutes les cellules
    document.querySelectorAll('.scene-channel-cell').forEach(cell => {
      cell.classList.remove('active');
    });
    
    // Sauvegarder
    scenesManager.api.saveScenes();
  },
  
  
  getShortParamName(paramName) {
    const abbrevs = {
      'Red': 'R',
      'Green': 'G',
      'Blue': 'B',
      'White': 'W',
      'Amber': 'A',
      'Dimmer': 'D'
    };
    
    return abbrevs[paramName] || paramName;
  },
  
  getDefaultActiveParams(scene) {
    const activeParams = {};
    
    // Parcourir toutes les fixtures de la scène
    Object.keys(scene.fixtureStates || {}).forEach(fixtureId => {
      const fixtureState = scene.fixtureStates[fixtureId];
      if (!fixtureState || !fixtureState.params) return;
      
      // Pour chaque paramètre de cette fixture
      Object.keys(fixtureState.params).forEach(paramName => {
        const paramKey = `${fixtureId}.${paramName}`;
        const value = fixtureState.params[paramName];
        
        // Activer par défaut si la valeur est non-nulle
        activeParams[paramKey] = value > 0;
      });
    });
    
    return activeParams;
  },
  
  async getFixtureChannels(fixtureId) {
    return await mapper.getFixtureChannels(fixtureId);
  },
  
  setChannel(ch, val, isUserAction = false) {
    // Si le canal est verrouillé et que ce n'est pas une action utilisateur, ignorer
    if (store.channelLocks[ch - 1] && !isUserAction) {
      return;
    }
    
    // Si c'est une action utilisateur et que le canal est verrouillé, mettre à jour la valeur du lock
    if (store.channelLocks[ch - 1] && isUserAction) {
      store.channelLockedValues[ch - 1] = val;
    }
    
    deltaManager.setChannel(ch, val, false, isUserAction);
  },
  
  // Gestion des Channel Locks / Manual Override
  lockChannel(channel, value) {
    if (channel < 1 || channel > 512) return;
    
    const idx = channel - 1;
    
    // IMPORTANT : Utiliser la valeur FINALE du DMX (après VD et tout le pipeline)
    // Cette valeur correspond à ce qui est réellement sorti et affiché dans le 2D monitor
    const finalValue = store.dmx[idx];
    
    store.channelLocks[idx] = true;
    store.channelLockedValues[idx] = finalValue;
    
    // Envoyer le lock au serveur avec la valeur FINALE
    // Cela garantit que le serveur verrouillera avec la même valeur que celle affichée
    if (api && api.sendChannelLock) {
      api.sendChannelLock(channel, finalValue);
    }
    
    // NE PAS envoyer via deltaManager.setChannel() car on veut verrouiller la valeur FINALE,
    // pas une valeur logique qui serait transformée par les VD
    
    // Re-rendre la vue si on est sur la page CHANNELS
    if (store.activeTab === 'full') {
      this.renderChannelsView();
    }
  },
  
  unlockChannel(channel) {
    if (channel < 1 || channel > 512) return;
    
    const idx = channel - 1;
    store.channelLocks[idx] = false;
    store.channelLockedValues[idx] = -1;
    
    // Envoyer le unlock au serveur
    if (api && api.sendChannelLock) {
      api.sendChannelLock(channel, -1);
    }
    
    // Re-rendre la vue si on est sur la page CHANNELS
    if (store.activeTab === 'full') {
      this.renderChannelsView();
    }
  },
  
  clearAllLocks() {
    let hasLocks = false;
    for (let i = 0; i < 512; i++) {
      if (store.channelLocks[i]) {
        store.channelLocks[i] = false;
        store.channelLockedValues[i] = -1;
        hasLocks = true;
      }
    }
    
    // Envoyer le clear all au serveur
    if (api && api.sendClearAllChannelLocks) {
      api.sendClearAllChannelLocks();
    }
    
    // Re-rendre la vue si on est sur la page CHANNELS
    if (hasLocks && store.activeTab === 'full') {
      this.renderChannelsView();
    }
  },
  
  toggleChannelsViewMode() {
    // Cycle entre les 3 modes : 'all' → 'onlyLocked' → 'onlyPatched' → 'all'
    if (store.channelsViewMode === 'all') {
      store.channelsViewMode = 'onlyLocked';
    } else if (store.channelsViewMode === 'onlyLocked') {
      store.channelsViewMode = 'onlyPatched';
    } else {
      store.channelsViewMode = 'all';
    }
    localStorage.setItem('channelsViewMode', store.channelsViewMode);
    
    // Mettre à jour le label
    const label = document.getElementById('channels-view-mode-label');
    if (label) {
      if (store.channelsViewMode === 'all') {
        label.textContent = 'All';
      } else if (store.channelsViewMode === 'onlyLocked') {
        label.textContent = 'Only Locked';
      } else {
        label.textContent = 'Only Patched';
      }
    }
    
    // Re-rendre la vue
    if (store.activeTab === 'full') {
      this.renderChannelsView();
    }
  },
  
  // Mettre à jour visuellement le bouton de scène actif sans refaire tout le rendu
  updateActiveSceneButton(sceneId) {
    // Retirer la classe 'active' de tous les boutons de scène
    document.querySelectorAll('.scene-button.active').forEach(btn => {
      btn.classList.remove('active');
    });
    
    // Ajouter la classe 'active' au bouton correspondant à sceneId
    const activeButton = document.querySelector(`.scene-button[data-scene-id="${sceneId}"]`);
    if (activeButton) {
      activeButton.classList.add('active');
    }
  },
  
  // Flag pour tracker si la scène editable a été modifiée
  editableSceneModified: false,
  
  /**
   * Mettre à jour la scène active si elle est en mode editable (non locked)
   * @param {string} fixtureId - ID de la fixture modifiée
   * @param {Object} channelUpdates - Objet avec les index de canaux (1-based) et leurs valeurs
   */
  updateActiveSceneIfEditable(fixtureId, channelUpdates) {
    // Seulement en mode LIVE avec une scène active
    if (store.mode !== 'LIVE' || !store.lastActiveSceneId) {
      return;
    }
    
    const scene = store.scenes.find(s => s.id === store.lastActiveSceneId);
    if (!scene) {
      return;
    }
    
    // Si la scène est locked (ou locked n'est pas défini = défaut locked), ne pas modifier
    if (scene.locked !== false) {
      return;
    }
    
    // Trouver la fixture et son type pour convertir les index en noms de canaux
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fixture) {
      console.warn(`Fixture ${fixtureId} non trouvée`);
      return;
    }
    
    const fixtureType = store.fixtureTypes.find(ft => ft.name.toLowerCase() === fixture.type.toLowerCase());
    if (!fixtureType) {
      console.warn(`Type de fixture ${fixture.type} non trouvé`);
      return;
    }
    
    // Mettre à jour fixtureStates pour cette fixture
    if (!scene.fixtureStates) {
      scene.fixtureStates = {};
    }
    if (!scene.fixtureStates[fixtureId]) {
      scene.fixtureStates[fixtureId] = {};
    }
    
    // Convertir les index (1-based) en noms de canaux
    const channelUpdatesByName = {};
    for (const [index, value] of Object.entries(channelUpdates)) {
      const channelIndex = parseInt(index) - 1; // Convertir en 0-based
      if (channelIndex >= 0 && channelIndex < fixtureType.channels.length) {
        const channelDef = fixtureType.channels[channelIndex];
        channelUpdatesByName[channelDef.name] = value;
      }
    }
    
    // Appliquer les modifications de canaux (en mémoire seulement)
    Object.assign(scene.fixtureStates[fixtureId], channelUpdatesByName);
    
    // Marquer qu'il y a des modifications en attente
    this.editableSceneModified = true;
    
    debug.verbose(`✏️ Scène "${scene.name}" modifiée (editable) - Fixture ${fixtureId}:`, channelUpdatesByName);
  },
  
  /**
   * Sauvegarder la scène editable si elle a été modifiée
   */
  saveEditableSceneIfModified() {
    if (this.editableSceneModified) {
      const scene = store.scenes.find(s => s.id === store.lastActiveSceneId);
      if (scene && scene.locked === false) {
        api.saveScenes();
        debug.info(`💾 Scène "${scene.name}" sauvegardée (editable)`);
      }
      this.editableSceneModified = false;
    }
  },
  
  recallScene(sceneId, ignoreFade = false) {
    debug.verbose(`🎬 recallScene(${sceneId}) - Mode: ${store.mode}`);
    debug.verbose('  📍 TRACE: Début recallScene');
    
    // Sauvegarder les modifications de la scène editable précédente avant de changer de scène
    this.saveEditableSceneIfModified();
    
    // Arrêter toute séquence en cours
    this.sequenceEngine.stop();
    
    // Mémoriser seulement si ce n'est PAS une scène flash
    const scene = store.scenes.find(s => s.id === sceneId);
    debug.verbose('  📍 TRACE: Scène trouvée?', !!scene);
    if (scene) {
      debug.verbose('  📍 TRACE: Scène links?', Array.isArray(scene.links) ? scene.links.length : 'non-array', scene.links);
    }
    
    // ⚠️ CRUCIAL: Si on est en mode édition des links, sauvegarder AVANT de changer lastRecalledSceneId
    // pour éviter que les links de l'ancienne scène écrasent ceux de la nouvelle
    if (store.editMode === 'links') {
      // Sauvegarder les links dans la scène précédente avant de changer
      // IMPORTANT: Utiliser lastRecalledSceneId AVANT de le mettre à jour
      const previousSceneId = store.lastRecalledSceneId;
      if (previousSceneId && previousSceneId !== sceneId) {
        const previousScene = store.scenes.find(s => s.id === previousSceneId);
        if (previousScene) {
          previousScene.links = JSON.parse(JSON.stringify(store.links || []));
          debug.verbose(`💾 Links sauvegardés dans scène précédente ${previousSceneId}:`, previousScene.links.length);
        }
      }
      // Fermer le mode édition des links
      store.editMode = null;
      if (linksManager) {
        linksManager.currentEditingLinkId = null;
      }
      document.getElementById('btn-links')?.classList.remove('active');
      debug.verbose('🔗 Mode édition links fermé lors du changement de scène');
      
      // Rafraîchir l'affichage pour masquer les contrôles d'édition des links
      if (this.renderFixtures) {
        this.renderFixtures();
      }
    }
    
    // Mettre à jour lastRecalledSceneId APRÈS avoir sauvegardé les links
    if (scene && !scene.flashMode) {
      store.lastActiveSceneId = sceneId;
      store.lastRecalledSceneId = sceneId; // Mettre à jour ici, après la sauvegarde
    }
    store.lastActiveSequenceId = null;
    
    // ⚠️ CRUCIAL: Charger les links de la scène dans store.links
    // Sinon, les links d'une ancienne scène/séquence persistent et sont appliqués à tort !
    if (scene && Array.isArray(scene.links)) {
      store.links = JSON.parse(JSON.stringify(scene.links));
      debug.verbose(`🔗 Links chargés depuis scène ${sceneId}:`, store.links.length);
    } else {
      store.links = [];
      debug.verbose(`🔗 Aucun link pour scène ${sceneId}, links vidé`);
    }
    
    // En mode EDIT, ignorer le fade par défaut pour une sélection rapide
    const shouldIgnoreFade = ignoreFade || (store.mode === 'EDIT' && !store.activeSequence);
    
    api.recallScene(sceneId, shouldIgnoreFade);
    
    // IMPORTANT : Annuler tous les timeouts de mise à jour de couleurs précédents
    // pour éviter qu'ils mettent à jour les couleurs avec les valeurs d'une scène précédente
    colorUpdateTimeouts.forEach(timeout => clearTimeout(timeout));
    colorUpdateTimeouts = [];
    
    // IMPORTANT : Mettre à jour targetColor immédiatement avec les valeurs de la nouvelle scène
    // Cela évite que les couleurs fassent un fondu vers une ancienne destination
    if (scene) {
      // Mettre à jour immédiatement les targetColor avec les valeurs de la nouvelle scène
      this.updateTargetColorsFromScene(scene);
      
      // Si un fade est en cours, programmer une mise à jour après le fade pour confirmer les valeurs finales
      // Mais seulement si le fade n'est pas ignoré
      if (!shouldIgnoreFade && scene.fadeTime) {
        const fadeTime = scene.fadeTime || 0;
        const timeout = setTimeout(() => {
          // Vérifier que c'est toujours la même scène qui est active
          if (store.lastActiveSceneId === sceneId) {
            this.updateTargetColorsFromScene(scene);
          }
          // Retirer ce timeout de la liste
          const index = colorUpdateTimeouts.indexOf(timeout);
          if (index > -1) colorUpdateTimeouts.splice(index, 1);
        }, fadeTime + 100); // Attendre la fin du fade + un petit délai
        colorUpdateTimeouts.push(timeout);
      }
    }
    
    // En mode LIVE : mise à jour légère (juste changer la classe .active) + contours colorés
    // En mode EDIT : re-render complet (pour le cadre fuschia sur les fixtures)
    if (store.mode === 'LIVE') {
      debug.verbose('  📍 TRACE: Mode LIVE détecté');
      debug.verbose('  → Mise à jour légère (updateActiveSceneButton)');
      this.updateActiveSceneButton(sceneId);
      // Appliquer les contours colorés selon les links de la scène
      // Attendre un peu pour laisser le DOM se mettre à jour si nécessaire
      setTimeout(async () => {
        debug.verbose('  📍 TRACE: Appel updateLiveFaderLinkVisuals...');
        await this.updateLiveFaderLinkVisuals(sceneId);
      }, 100);
    } else if (this.renderFixtures) {
      debug.verbose('  → Re-render complet (renderFixtures)');
      this.renderFixtures();
    }
  },
  
  // Mettre à jour targetColor pour toutes les fixtures RGB avec les valeurs finales de la scène
  updateTargetColorsFromScene(scene) {
    if (!scene || !scene.fixtureStates) return;
    
    const scenesManager = this.scenesManager;
    if (!scenesManager || !scenesManager.fixtureStatesToDmxValues) return;
    
    // Obtenir les valeurs DMX finales de la scène
    const dmxValues = scenesManager.fixtureStatesToDmxValues(scene.fixtureStates, scene.activeParams);
    
    // Parcourir toutes les fixtures RGB et mettre à jour targetColor
    store.setup.fixtures.forEach(fixture => {
      const fixtureType = store.fixtureTypes.find(ft => ft.name === fixture.type);
      if (!fixtureType || !fixtureType.hasColorPicker) return;
      
      // Trouver les canaux RGB
      const rCh = fixtureType.channels.find(ch => ch.color === 'red');
      const gCh = fixtureType.channels.find(ch => ch.color === 'green');
      const bCh = fixtureType.channels.find(ch => ch.color === 'blue');
      if (!rCh || !gCh || !bCh) return;
      
      // Obtenir les valeurs finales depuis la scène
      const rChannel = fixture.startAddress + rCh.index - 1;
      const gChannel = fixture.startAddress + gCh.index - 1;
      const bChannel = fixture.startAddress + bCh.index - 1;
      
      // IMPORTANT : N'utiliser QUE les valeurs de la scène, pas store.dmx
      // car store.dmx peut contenir des valeurs intermédiaires pendant un fade
      const r = dmxValues[rChannel] || 0;
      const g = dmxValues[gChannel] || 0;
      const b = dmxValues[bChannel] || 0;
      
      // Mettre à jour targetColor (sans l'intensité, juste la couleur de base)
      // On utilise les valeurs DMX réelles, mais on les normalise pour obtenir la couleur de base
      const maxValue = Math.max(r, g, b);
      if (maxValue > 0) {
        if (!fixture.params) fixture.params = {};
        const newTargetColor = {
          r: Math.round((r / maxValue) * 255),
          g: Math.round((g / maxValue) * 255),
          b: Math.round((b / maxValue) * 255)
        };
        fixture.params.targetColor = newTargetColor;
        
        // IMPORTANT : Propager targetColor aux fixtures linkées aussi
        if (window.dmxApp && window.dmxApp.linksManager) {
          const link = window.dmxApp.linksManager.getLinkForFixture(fixture.id);
          if (link) {
            link.fixtures.forEach(fixtureInLink => {
              if (fixtureInLink.fixtureId !== fixture.id) {
                const linkedFixture = store.setup.fixtures.find(f => f.id === fixtureInLink.fixtureId);
                if (linkedFixture) {
                  if (!linkedFixture.params) linkedFixture.params = {};
                  linkedFixture.params.targetColor = { 
                    r: newTargetColor.r, 
                    g: newTargetColor.g, 
                    b: newTargetColor.b 
                  };
                }
              }
            });
          }
        }
      }
      // Si toutes les valeurs sont à 0, on ne modifie pas targetColor (garder la valeur existante)
    });
  },
  
  // Moteur de séquences (chasers)
  sequenceEngine: {
    intervalId: null,
    
    start(sequenceId) {
      this.stop(); // Arrêter toute séquence en cours
      
      // Sauvegarder les modifications de la scène editable avant de démarrer la séquence
      if (window.dmxApp && window.dmxApp.saveEditableSceneIfModified) {
        window.dmxApp.saveEditableSceneIfModified();
      }
      
      const seq = store.sequences.find(s => s.id === sequenceId);
      if (!seq || !seq.steps.length) return;
      
      // Marquer cette séquence comme active
      store.lastActiveSequenceId = sequenceId;
      store.lastActiveSceneId = null;
      
      store.activeSequence = {
        id: sequenceId,
        currentStepIndex: 0,
        startTime: Date.now(),
        status: 'playing'
      };

      if (window.dmxApp?.scenesPage?.onSequencePlaybackStart) {
        window.dmxApp.scenesPage.onSequencePlaybackStart(sequenceId, 0);
      }
      
      debug.info(`▶️ Démarrage séquence "${seq.name}" (${seq.steps.length} steps, ${seq.loop ? 'loop' : 'one-shot'})`);
      
      // Notifier les autres clients que cette séquence démarre
      if (window.dmxApp && window.dmxApp.api && window.dmxApp.api.ws && window.dmxApp.api.ws.readyState === WebSocket.OPEN) {
        window.dmxApp.api.ws.send(JSON.stringify({
          type: 'start_sequence',
          sequenceId: sequenceId
        }));
      }
      
      // La classe active a déjà été mise à jour directement dans le gestionnaire de clic du bouton
      // Pas besoin de re-render quoi que ce soit ici
      
      this.executeStep();
    },
    
    executeStep() {
      const active = store.activeSequence;
      if (!active) return;
      
      const seq = store.sequences.find(s => s.id === active.id);
      if (!seq) {
        this.stop();
        return;
      }
      
      const step = seq.steps[active.currentStepIndex];
      if (!step) {
        this.stop();
        return;
      }

      if (window.dmxApp?.scenesPage?.onSequencePlaybackStep) {
        window.dmxApp.scenesPage.onSequencePlaybackStep(active.id, active.currentStepIndex);
      }
      
      // Rappeler les valeurs directement depuis la step embarquée
      debug.verbose(`  🎬 Step ${active.currentStepIndex + 1}/${seq.steps.length} (fade: ${step.fadeTime}ms, hold: ${step.hold}ms)`);
      
      // Utiliser la même logique que recallScene() pour garantir la cohérence
      // Une step est une "scène sans bouton"
      
      // 1. Restaurer les Links de la step (si présents)
      if (step.links) {
        store.links = JSON.parse(JSON.stringify(step.links));
        debug.verbose('🔗 Links restaurés depuis la step:', store.links.length);
      }
      
      // 2. Mettre à jour les valeurs logiques locales (fixtures.params)
      if (step.fixtureStates) {
        Object.entries(step.fixtureStates).forEach(([fixtureId, channels]) => {
          const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
          if (!fixture) return;

          if (!fixture.params) fixture.params = {};

          const fixtureType = store.fixtureTypes.find(
            ft => ft.name?.toLowerCase() === fixture.type?.toLowerCase()
          );
          if (!fixtureType || !Array.isArray(fixtureType.channels)) return;

          // Parcourir les canaux et mettre à jour les params
          const isRgbFixture = fixtureType.hasColorPicker;
          let rgbActive = false;
          let r = 0, g = 0, b = 0;
          
          Object.entries(channels || {}).forEach(([channelName, stepValue]) => {
            const paramKey = `${fixtureId}.${channelName}`;
            const isActive = !step.activeParams || Object.keys(step.activeParams).length === 0 || step.activeParams[paramKey] === true;
            if (!isActive) return;

            // Mettre à jour la valeur logique de la fixture
            fixture.params[channelName] = stepValue;
            
            // Si c'est une fixture RGB, collecter les valeurs RGB pour targetColor
            if (isRgbFixture) {
              const rCh = fixtureType.channels.find(ch => ch.color === 'red');
              const gCh = fixtureType.channels.find(ch => ch.color === 'green');
              const bCh = fixtureType.channels.find(ch => ch.color === 'blue');
              
              if (channelName === rCh?.name && stepValue > 0) {
                r = stepValue;
                rgbActive = true;
              } else if (channelName === gCh?.name && stepValue > 0) {
                g = stepValue;
                rgbActive = true;
              } else if (channelName === bCh?.name && stepValue > 0) {
                b = stepValue;
                rgbActive = true;
              }
            }
          });
          
          // Mettre à jour targetColor SEULEMENT si des canaux RGB sont actifs dans la step
          if (isRgbFixture && rgbActive) {
            fixture.params.targetColor = { r, g, b };
          }
        });
      }
      
      // 3. Envoyer les valeurs DMX au serveur (même logique que recallScene)
      if (api.ws && api.ws.readyState === WebSocket.OPEN) {
        let logicalValues = {};
        
        if (step.fixtureStates) {
          // Convertir les états de fixtures en valeurs DMX
          logicalValues = window.dmxApp.scenesManager.fixtureStatesToDmxValues(step.fixtureStates, step.activeParams);
          debug.verbose('  → Step fixtureStates convertis en', Object.keys(logicalValues).length, 'valeurs DMX');
        } else {
          console.error('  ⚠️ Step sans fixtureStates');
          return;
        }
        
        // CORRECTION BUG VIRTUAL DIMMERS :
        // Les steps de séquences contiennent des valeurs ABSOLUES (comme les scènes)
        // qui ne doivent PAS être affectées par les VD
        // Les Virtual Dimmers ne s'appliquent que lors des contrôles manuels (faders, MIDI, etc.)
        const finalValues = logicalValues;
        
        // Envoyer UN SEUL message avec toutes les valeurs (comme recallScene)
        api.ws.send(JSON.stringify({
          type: 'recall_scene',
          id: `${active.id}_step_${active.currentStepIndex}`, // ID unique pour logging
          values: finalValues,
          fadeTime: step.fadeTime || 0,
          fromSequence: true
        }));
      }
      
      // Programmer la prochaine step après fadeTime + hold
      const totalTime = step.fadeTime + step.hold;
      this.intervalId = setTimeout(() => {
        this.nextStep();
      }, totalTime);
    },
    
    nextStep() {
      const active = store.activeSequence;
      if (!active) return;
      
      const seq = store.sequences.find(s => s.id === active.id);
      if (!seq) {
        this.stop();
        return;
      }
      
      active.currentStepIndex++;
      
      if (active.currentStepIndex >= seq.steps.length) {
        if (seq.loop) {
          active.currentStepIndex = 0;
          debug.verbose(`  🔄 Loop - Redémarrage séquence`);
          this.executeStep();
        } else {
          // One-shot terminé
          debug.info(`  ✅ Séquence terminée (one-shot)`);
          const finishedId = store.activeSequence?.id;
          store.activeSequence = null;
          if (finishedId && window.dmxApp?.scenesPage?.onSequencePlaybackStop) {
            window.dmxApp.scenesPage.onSequencePlaybackStop(finishedId);
          }
        }
      } else {
        this.executeStep();
      }
    },
    
    stop() {
      if (this.intervalId) {
        clearTimeout(this.intervalId);
        this.intervalId = null;
      }
      
      if (store.activeSequence) {
        debug.info(`  ⏹️ Arrêt séquence`);
        const stoppedId = store.activeSequence.id;
        store.activeSequence = null;
        if (stoppedId && window.dmxApp?.scenesPage?.onSequencePlaybackStop) {
          window.dmxApp.scenesPage.onSequencePlaybackStop(stoppedId);
        }
      } else {
        store.activeSequence = null;
      }
    }
  },
  
  // Fonctions Links et Virtual Dimmers
  toggleLinksEditMode() {
    if (store.editMode === 'links') {
      // Sortir du mode édition links : sauvegarder les links dans la scène active
      if (store.lastRecalledSceneId) {
        const activeScene = store.scenes.find(s => s.id === store.lastRecalledSceneId);
        if (activeScene) {
          activeScene.links = JSON.parse(JSON.stringify(store.links || []));
          debug.verbose(`💾 Links sauvegardés dans scène ${activeScene.id}:`, activeScene.links.length);
        }
      }
      store.editMode = null;
      linksManager.currentEditingLinkId = null;
      document.getElementById('btn-links')?.classList.remove('active');
    } else {
      // Entrer en mode édition links : charger les links de la scène active
      if (store.lastRecalledSceneId) {
        const activeScene = store.scenes.find(s => s.id === store.lastRecalledSceneId);
        if (activeScene) {
          if (!Array.isArray(activeScene.links)) {
            activeScene.links = [];
          }
          store.links = JSON.parse(JSON.stringify(activeScene.links));
          debug.verbose(`📂 Links chargés depuis scène ${activeScene.id}:`, store.links.length);
          
          // Sélectionner un link par défaut si disponible
          if (store.links.length > 0) {
            linksManager.currentEditingLinkId = store.links[0].id;
          }
        }
      } else {
        // Pas de scène active : initialiser avec un tableau vide
        store.links = [];
        console.warn('⚠️ Aucune scène active, links vide');
      }
      
      store.editMode = 'links';
      // Sortir du mode VD si actif
      if (document.getElementById('btn-virtual-dimmers')?.classList.contains('active')) {
        document.getElementById('btn-virtual-dimmers').classList.remove('active');
      }
      document.getElementById('btn-links')?.classList.add('active');
    }
    
    // Rafraîchir l'affichage PUIS mettre à jour les visuels
    renderFixtures();
    
    // Attendre que le DOM soit mis à jour
    setTimeout(() => this.updateLinkVisuals(), 50);
  },
  
  toggleVirtualDimmersEditMode() {
    if (store.editMode === 'virtualDimmers') {
      // Sortir du mode édition VD
      store.editMode = null;
      virtualDimmersManager.currentEditingVdId = null;
      document.getElementById('btn-virtual-dimmers')?.classList.remove('active');
    } else {
      // Entrer en mode édition VD
      store.editMode = 'virtualDimmers';
      // Sortir du mode links si actif
      if (document.getElementById('btn-links')?.classList.contains('active')) {
        document.getElementById('btn-links').classList.remove('active');
      }
      document.getElementById('btn-virtual-dimmers')?.classList.add('active');
    }
    
    // Rafraîchir l'affichage PUIS mettre à jour les visuels
    renderFixtures();
    
    // Attendre que le DOM soit mis à jour
    setTimeout(() => this.updateVdVisuals(), 50);
  },
  
  toggleMidiLearnMode() {
    if (store.midiLearnMode) {
      // Sortir du mode MIDI Learn
      midiManager.stopLearn();
      store.editMode = null; // CORRECTION : Réinitialiser editMode pour que le style actif disparaisse
      document.getElementById('btn-midi-learn')?.classList.remove('active');
      // Note: renderFixtures() est déjà appelé dans stopLearn(), pas besoin de le rappeler ici
    } else {
      // Entrer en mode MIDI Learn
      store.editMode = 'midiLearn'; // CORRECTION : Mettre à jour editMode pour que le style actif reste
      
      // Initialiser Web MIDI API si pas déjà fait
      if (!midiManager.midiAccess) {
        midiManager.init().then(success => {
          if (success) {
            midiManager.startLearn();
            document.getElementById('btn-midi-learn')?.classList.add('active');
            // Note: renderFixtures() est déjà appelé dans startLearn(), pas besoin de le rappeler ici
          } else {
            // Afficher le modal d'aide à la configuration
            this.startMIDISetup();
            store.editMode = null; // Annuler si l'initialisation échoue
          }
        });
      } else {
        midiManager.startLearn();
        document.getElementById('btn-midi-learn')?.classList.add('active');
        // Note: renderFixtures() est déjà appelé dans startLearn(), pas besoin de le rappeler ici
      }
    }
  },
  
  async showAboutModal() {
    debug.verbose('[ABOUT] showAboutModal() appelé');
    // Afficher le modal
    const modal = document.getElementById('about-modal');
    if (modal) {
      debug.verbose('[ABOUT] Modal trouvé, affichage...');
      modal.classList.add('visible');
      modal.style.visibility = 'hidden';
      modal.classList.remove('above-anchor');

      const anchorButton = document.getElementById('btn-about');
      const margin = 12;
      const modalWidth = modal.offsetWidth;
      const modalHeight = modal.offsetHeight;
      let left = margin;
      let top = margin;
      let placeAbove = false;

      if (anchorButton) {
        const rect = anchorButton.getBoundingClientRect();
        left = rect.right - modalWidth;
        if (left < margin) {
          left = margin;
        }

        top = rect.bottom + margin;
        if (top + modalHeight > window.innerHeight - margin) {
          const candidateTop = rect.top - modalHeight - margin;
          if (candidateTop >= margin) {
            top = candidateTop;
            placeAbove = true;
          } else {
            top = Math.max(margin, window.innerHeight - modalHeight - margin);
          }
        }

        if (left + modalWidth > window.innerWidth - margin) {
          left = window.innerWidth - modalWidth - margin;
        }

        const anchorCenter = rect.left + rect.width / 2;
        const constrainedCenter = Math.min(
          Math.max(anchorCenter, left + 18),
          left + modalWidth - 18
        );
        const arrowOffset = modalWidth - (constrainedCenter - left) - 7;
        modal.style.setProperty('--arrow-offset', `${arrowOffset}px`);
        modal.classList.add('has-anchor');
        modal.classList.toggle('above-anchor', placeAbove);
      } else {
        left = Math.max(margin, window.innerWidth - modalWidth - 24);
        top = 80;
        modal.classList.remove('has-anchor');
        modal.classList.remove('above-anchor');
        modal.style.removeProperty('--arrow-offset');
      }

      modal.style.left = `${left}px`;
      modal.style.top = `${top}px`;
      modal.style.visibility = 'visible';
      
      // Cacher la section de sélection de version par défaut
      const versionSection = document.getElementById('version-selector-section');
      if (versionSection) {
        versionSection.style.display = 'none';
      }
      
      // Réinitialiser le menu déroulant
      const select = document.getElementById('ota-version-select');
      select.innerHTML = '<option value="">Chargement des versions...</option>';
      
      // Charger les versions installées
      try {
        debug.verbose('[ABOUT] Chargement des versions via /api/version...');
        const response = await fetch('/api/version');
        debug.verbose('[ABOUT] Réponse /api/version:', response.status, response.statusText);
        if (response.ok) {
          const data = await response.json();
          debug.verbose('[ABOUT] Versions reçues:', data);
          document.getElementById('about-fw-version').textContent = data.firmware || 'N/A';
          document.getElementById('about-fs-version').textContent = data.littlefs || 'N/A';
          debug.verbose('[ABOUT] Versions affichées - FW:', data.firmware, 'FS:', data.littlefs);
        } else {
          debug.error('[ABOUT] Erreur HTTP lors du chargement des versions:', response.status);
          document.getElementById('about-fw-version').textContent = 'Erreur';
          document.getElementById('about-fs-version').textContent = 'Erreur';
        }
      } catch (error) {
        debug.error('[ABOUT] Erreur chargement versions:', error);
        document.getElementById('about-fw-version').textContent = 'Erreur';
        document.getElementById('about-fs-version').textContent = 'Erreur';
      }
      
      // NE PLUS charger automatiquement la liste des versions OTA
      // Elle sera chargée uniquement quand l'utilisateur clique sur "Choose version"
    }
  },
  
  async showVersionSelector(modalType = 'about') {
    debug.info('[OTA] showVersionSelector() appelé, modalType:', modalType);
    // Déterminer les IDs selon le type de modal
    const versionSectionId = modalType === 'config' ? 'version-selector-section-config' : 'version-selector-section';
    const selectId = modalType === 'config' ? 'ota-version-select-config' : 'ota-version-select';
    
    // Afficher la section de sélection de version
    const versionSection = document.getElementById(versionSectionId);
    if (versionSection) {
      debug.info('[OTA] Affichage de la section de sélection de version');
      versionSection.style.display = 'block';
    }
    
    // Charger la liste des versions OTA disponibles
    const select = document.getElementById(selectId);
    if (!select) {
      debug.error('[OTA] Select de version non trouvé pour modalType:', modalType);
      return;
    }
    
    select.innerHTML = '<option value="">Chargement des versions...</option>';
    
    try {
      debug.info('[OTA] Appel API /api/ota/list...');
      const listResponse = await fetch('/api/ota/list');
      debug.info('[OTA] Réponse /api/ota/list:', listResponse.status, listResponse.statusText);
      if (listResponse.ok) {
        const listData = await listResponse.json();
        debug.info('[OTA] Données reçues:', listData);
        if (listData.status === 'ok' && listData.versions && listData.versions.length > 0) {
          select.innerHTML = '';
          listData.versions.forEach(version => {
            const option = document.createElement('option');
            option.value = version;
            // Formater pour l'affichage (YYYY-MM-DD_HHMMSS -> YYYYMMDD_HHMM)
            const formatted = version.replace(/-/g, '').substring(0, 15);
            option.textContent = formatted;
            select.appendChild(option);
          });
        } else {
          const errorMsg = listData.message || 'Aucune version disponible';
          debug.warn('[OTA] Aucune version disponible:', errorMsg);
          select.innerHTML = `<option value="">${errorMsg}</option>`;
        }
      } else {
        const errorData = await listResponse.json().catch(() => ({}));
        const errorMsg = errorData.message || `Erreur HTTP ${listResponse.status}`;
        debug.error('[OTA] Erreur HTTP lors du chargement de la liste:', listResponse.status, errorData);
        select.innerHTML = `<option value="">Erreur: ${errorMsg}</option>`;
      }
    } catch (error) {
      debug.error('[OTA] Erreur exception lors du chargement de la liste:', error);
      select.innerHTML = `<option value="">Erreur: ${error.message}</option>`;
    }
  },
  
  async updateToLatest() {
    debug.info('[OTA] updateToLatest() appelé');
    // Demander confirmation
    if (!confirm('⚠️ ATTENTION : Cette action va redémarrer l\'ESP32 et mettre à jour le firmware ET LittleFS vers la dernière version.\n\nVoulez-vous continuer ?')) {
      debug.info('[OTA] Mise à jour annulée par l\'utilisateur');
      return;
    }
    
    debug.info('[OTA] Confirmation OK, démarrage de la mise à jour...');
    
    // Fermer les modals
    this.closeAboutModal();
    this.closeConfigModal();
    
    // Afficher l'overlay de mise à jour
    this.showOTAOverlay();
    this.setOTAStatus('download');
    debug.verbose('[OTA] Overlay affiché, statut: download');
    
    try {
      // Appeler l'API de mise à jour vers dernière version
      debug.info('[OTA] Appel API /api/ota/update-latest...');
      const response = await fetch('/api/ota/update-latest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      
      debug.info('[OTA] Réponse /api/ota/update-latest:', response.status, response.statusText);
      
      if (response.ok) {
        const responseData = await response.json().catch(() => ({}));
        debug.info('[OTA] Réponse OK:', responseData);
        debug.info('✅ Mise à jour vers dernière version démarrée');
        
        // Passer aux étapes suivantes
        debug.verbose('[OTA] Planification des étapes: install dans 2s, reboot dans 5s, reconnect dans 8s');
        setTimeout(() => {
          debug.verbose('[OTA] Passage au statut: install');
          this.setOTAStatus('install');
        }, 2000);
        setTimeout(() => {
          debug.verbose('[OTA] Passage au statut: reboot');
          this.setOTAStatus('reboot');
        }, 5000);
        
        // Attendre le redémarrage et la reconnexion
        setTimeout(() => {
          debug.verbose('[OTA] Passage au statut: reconnect, démarrage waitForReboot()');
          this.setOTAStatus('reconnect');
          this.waitForReboot();
        }, 8000);
      } else {
        const error = await response.json().catch(() => ({ message: 'Erreur inconnue' }));
        console.error('🔍 [OTA] Erreur HTTP:', response.status, error);
        this.showOTAError('Erreur lors de la mise à jour: ' + (error.message || 'Erreur inconnue'));
      }
    } catch (error) {
      console.error('🔍 [OTA] Erreur exception lors de la mise à jour:', error);
      this.showOTAError('Erreur lors de la mise à jour: ' + error.message);
    }
  },
  
  showOTAOverlay() {
    const overlay = document.getElementById('ota-update-overlay');
    if (overlay) {
      overlay.style.display = 'flex';
    }
  },
  
  hideOTAOverlay() {
    const overlay = document.getElementById('ota-update-overlay');
    if (overlay) {
      overlay.style.display = 'none';
    }
  },
  
  setOTAStatus(status) {
    // Réinitialiser tous les statuts
    const statuses = ['download', 'install', 'reboot', 'reconnect'];
    statuses.forEach(s => {
      const elem = document.getElementById(`ota-status-${s}`);
      if (elem) {
        elem.classList.remove('active');
      }
    });
    
    // Activer le statut actuel
    const currentElem = document.getElementById(`ota-status-${status}`);
    if (currentElem) {
      currentElem.classList.add('active');
    }
  },
  
  showOTAError(message) {
    const errorDiv = document.getElementById('ota-error-message');
    const errorText = document.getElementById('ota-error-text');
    
    if (errorDiv && errorText) {
      errorText.textContent = message;
      errorDiv.style.display = 'block';
    }
  },
  
  async waitForReboot() {
    const maxAttempts = 60; // 60 tentatives × 3 secondes = 3 minutes
    let attempts = 0;
    
    const checkConnection = async () => {
      attempts++;
      
      try {
        const response = await fetch('/api/version', {
          method: 'GET',
          cache: 'no-cache'
        });
        
        if (response.ok) {
          // L'ESP32 a répondu !
          debug.info('✅ ESP32 reconnecté après', attempts, 'tentatives');
          
          // Attendre 2 secondes pour stabilisation
          setTimeout(() => {
            debug.info('🔄 Rechargement de la page...');
            window.location.href = '/dmx-console';
          }, 2000);
          
          return true; // Succès
        }
      } catch (error) {
        // Erreur de connexion normale pendant le redémarrage
        debug.verbose(`Tentative ${attempts}/${maxAttempts} - ESP32 pas encore prêt`);
      }
      
      // Vérifier si timeout atteint
      if (attempts >= maxAttempts) {
        console.error('❌ Timeout: ESP32 ne répond pas après 3 minutes');
        this.showOTAError('Timeout: L\'ESP32 ne répond pas après 3 minutes. Veuillez vérifier manuellement.');
        return false;
      }
      
      // Réessayer dans 3 secondes
      setTimeout(checkConnection, 3000);
    };
    
    // Démarrer le polling
    checkConnection();
  },
  
  closeAboutModal() {
    debug.verbose('[ABOUT] closeAboutModal() appelé');
    const modal = document.getElementById('about-modal');
    if (modal) {
      debug.verbose('[ABOUT] Fermeture du modal');
      modal.classList.remove('visible', 'has-anchor', 'above-anchor');
      modal.style.visibility = '';
      modal.style.left = '';
      modal.style.top = '';
      modal.style.removeProperty('--arrow-offset');
    }
  },
  
  // Modal de configuration
  async showConfigModal() {
    debug.info('Affichage du modal de configuration');
    const modal = document.getElementById('config-modal');
    if (!modal) return;
    
    modal.style.display = 'flex';
    
    // Mettre à jour les valeurs des contrôles selon l'état actuel
    this.updateConfigModalValues();
    
    // Charger les versions
    try {
      const response = await fetch('/api/version');
      if (response.ok) {
        const data = await response.json();
        const fwVersionEl = document.getElementById('config-fw-version');
        const fsVersionEl = document.getElementById('config-fs-version');
        if (fwVersionEl) fwVersionEl.textContent = data.firmware || 'N/A';
        if (fsVersionEl) fsVersionEl.textContent = data.littlefs || 'N/A';
        this.updateVersionDates(data.firmware, data.littlefs);
      }
    } catch (error) {
      debug.error('Erreur chargement versions:', error);
    }
  },
  
  closeConfigModal() {
    debug.info('Fermeture du modal de configuration');
    const modal = document.getElementById('config-modal');
    if (modal) {
      modal.style.display = 'none';
    }
  },

  // Modal HELP
  async showHelpModal() {
    debug.info('Affichage du modal HELP');
    const modal = document.getElementById('help-modal');
    if (!modal) return;
    
    modal.style.display = 'flex';
    
    // Récupérer le mode actuel depuis l'API
    try {
      const response = await fetch('/api/status');
      if (response.ok) {
        const data = await response.json();
        const modeEl = document.getElementById('help-current-mode');
        if (modeEl && data.mode !== undefined && data.modeName) {
          modeEl.textContent = `Mode ${data.mode}: ${data.modeName}`;
        } else if (modeEl) {
          modeEl.textContent = 'Mode inconnu';
        }
      }
    } catch (error) {
      debug.error('Erreur chargement mode:', error);
      const modeEl = document.getElementById('help-current-mode');
      if (modeEl) modeEl.textContent = 'Erreur de chargement';
    }
  },

  closeHelpModal() {
    const modal = document.getElementById('help-modal');
    if (modal) {
      modal.style.display = 'none';
    }
  },
  
  async updateConfigModalValues() {
    // Mettre à jour le mode d'affichage RGB
    const fullRadio = document.getElementById('rgb-mode-full');
    const compactRadio = document.getElementById('rgb-mode-compact');
    if (fullRadio && compactRadio) {
      fullRadio.checked = store.rgbDisplayMode === 'full';
      compactRadio.checked = store.rgbDisplayMode === 'compact';
    }
    
    // Mettre à jour la fréquence d'animation des faders
    const faderRateSlider = document.getElementById('fader-animation-rate');
    const faderRateValue = document.getElementById('fader-animation-rate-value');
    if (faderRateSlider && faderRateValue) {
      const rate = store.faderAnimationRate || 10;
      faderRateSlider.value = rate;
      faderRateValue.textContent = rate;
    }
    
    // Mettre à jour les contrôles de debug
    const debugEnabled = document.getElementById('debug-enabled');
    const debugLevels = document.getElementById('debug-levels');
    if (debugEnabled) {
      debugEnabled.checked = store.debug.enabled;
      if (debugLevels) {
        debugLevels.style.display = store.debug.enabled ? 'block' : 'none';
      }
    }
    
    // Mettre à jour les niveaux de debug individuels
    const levels = ['info', 'midi', 'dmx', 'render', 'verbose'];
    levels.forEach(level => {
      const checkbox = document.getElementById(`debug-level-${level}`);
      if (checkbox) {
        checkbox.checked = store.debug.levels[level] || false;
      }
    });
    
    // Charger et afficher l'état Serial debug
    const serialDebugEnabled = document.getElementById('serial-debug-enabled');
    if (serialDebugEnabled) {
      try {
        const state = await this.getSerialDebugState();
        serialDebugEnabled.checked = state;
      } catch (error) {
        debug.error('Erreur chargement état Serial debug:', error);
      }
    }
    
    // Mettre à jour l'état du color feedback APC Mini MK2
    const apcColorFeedback = document.getElementById('apc-mini-mk2-color-feedback');
    if (apcColorFeedback) {
      apcColorFeedback.checked = store.apcMiniMk2ColorFeedback;
    }
    
    // Mettre à jour le toggle des fichiers locaux
    const useLocalFiles = document.getElementById('use-local-files');
    if (useLocalFiles) {
      useLocalFiles.checked = localStorage.getItem('useLocalFiles') === 'true';
    }
    

    const savedOffset = await this.fetchDMXOffset();
    this.updateDMXOffsetUI(savedOffset);
    
    // Charger et afficher le canal WiFi
    await this.loadWiFiChannel();
  },
  
  async loadWiFiChannel() {
    try {
      const response = await fetch('/api/config');
      if (response.ok) {
        const data = await response.json();
        const channelDisplay = document.getElementById('wifi-channel-display');
        if (channelDisplay && data.wifiChannel) {
          channelDisplay.textContent = `Canal ${data.wifiChannel}`;
        }
      }
    } catch (error) {
      // Ne pas afficher d'erreur si c'est juste une déconnexion temporaire (ex: diffusion du canal)
      // Le message d'erreur serait confus pour l'utilisateur
      debug.verbose('Erreur chargement canal WiFi (peut être temporaire):', error);
      const channelDisplay = document.getElementById('wifi-channel-display');
      if (channelDisplay) {
        // Ne pas changer l'affichage en cas d'erreur, garder la dernière valeur connue
      }
    }
  },

  formatVersionDate(version) {
    if (!version || typeof version !== 'string') {
      return 'Date inconnue';
    }

    const match = version.match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/);
    if (!match) {
      return version;
    }

    const year = match[1];
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = match[4];
    const minute = match[5];

    const months = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
    const monthName = months[month - 1] || '';

    return `${day} ${monthName} ${year} à ${hour}h${minute}`;
  },

  async fetchDMXOffset() {
    try {
      const response = await fetch('/api/config');
      if (response.ok) {
        const data = await response.json();
        if (typeof data.dmxOffset === 'number') {
          return data.dmxOffset;
        }
      }
    } catch (error) {
      debug.error('Erreur lecture offset DMX:', error);
    }
    return 0;
  },

  syncDMXAddressInputs(value, preview = true) {
    const normalizedAddress = Math.max(1, Math.min(512, Number(value) || 1));
    const slider = document.getElementById('dmx-offset-slider');
    const numberInput = document.getElementById('dmx-offset-input');
    if (slider) slider.value = normalizedAddress;
    if (numberInput) numberInput.value = normalizedAddress;
    if (preview) {
      const status = document.getElementById('dmx-offset-status');
      if (status) {
        status.textContent = `Adresse DMX sélectionnée : ${normalizedAddress}`;
      }
    }
    return {
      address: normalizedAddress,
      offset: normalizedAddress - 1
    };
  },

  updateDMXOffsetUI(value) {
    const { address } = this.syncDMXAddressInputs(value + 1, false);
    const status = document.getElementById('dmx-offset-status');
    if (status) {
      status.textContent = `Adresse DMX actuelle : ${address}`;
    }
  },

  async saveDMXOffset() {
    const input = document.getElementById('dmx-offset-input');
    const inputValue = input ? input.value : '1';
    const { address, offset } = this.syncDMXAddressInputs(inputValue, false);

    try {
      const response = await fetch('/api/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ dmxOffset: offset })
      });

      if (response.ok) {
        const data = await response.json();
        const appliedOffset = typeof data.dmxOffset === 'number' ? data.dmxOffset : offset;
        const appliedAddress = appliedOffset + 1;
        this.updateDMXOffsetUI(appliedOffset);
        const status = document.getElementById('dmx-offset-status');
        if (status) {
          status.textContent = `Adresse DMX appliquée : ${appliedAddress}`;
        }
        return true;
      }
    } catch (error) {
      debug.error('Erreur sauvegarde offset DMX:', error);
    }

    const status = document.getElementById('dmx-offset-status');
    if (status) {
      status.textContent = 'Erreur lors de l\'enregistrement';
    }
    return false;
  },

  async broadcastChannel() {
    const status = document.getElementById('wifi-channel-status');
    if (status) {
      status.textContent = 'Diffusion du canal en cours...';
      status.style.color = '#888';
    }

    try {
      const response = await fetch('/api/ledtubes/broadcast-channel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      
      if (status) {
        status.textContent = `Canal ${data.channel} diffusé avec succès`;
        status.style.color = '#44ff44';
      }
      
      // Mettre à jour l'affichage du canal
      const channelDisplay = document.getElementById('wifi-channel-display');
      if (channelDisplay) {
        channelDisplay.textContent = `Canal ${data.channel}`;
      }

      // Afficher un toast de confirmation
      if (window.showToast) {
        window.showToast(`📡 Canal ${data.channel} diffusé sur tous les canaux WiFi`, 'success');
      } else {
        console.log(`Canal ${data.channel} diffusé avec succès`);
      }
      
      // Recharger le canal WiFi après un court délai (pour laisser le temps à la reconnexion)
      setTimeout(() => {
        this.loadWiFiChannel();
      }, 2000);
    } catch (error) {
      console.error('Erreur lors de la diffusion du canal:', error);
      if (status) {
        status.textContent = `Erreur: ${error.message}`;
        status.style.color = '#ff4444';
      }
      if (window.showToast) {
        window.showToast('Erreur lors de la diffusion du canal', 'error');
      }
    }
  },

  updateVersionDates(version, littlefs) {
    const fwDate = document.getElementById('config-fw-date');
    const fsDate = document.getElementById('config-fs-date');

    if (fwDate) {
      fwDate.textContent = this.formatVersionDate(version);
    }
    if (fsDate) {
      fsDate.textContent = this.formatVersionDate(littlefs);
    }
  },
  
  setRgbDisplayMode(mode) {
    store.rgbDisplayMode = mode;
    localStorage.setItem('rgbDisplayMode', mode);
    if (this.renderFixtures) {
      this.renderFixtures();
    }
    debug.info(`Mode d'affichage RGB changé: ${mode}`);
  },
  
  loadDebugSettings() {
    try {
      const saved = localStorage.getItem('dmxConsoleDebugSettings');
      if (saved) {
        const settings = JSON.parse(saved);
        if (settings.enabled !== undefined) {
          store.debug.enabled = settings.enabled;
        }
        if (settings.levels) {
          Object.keys(settings.levels).forEach(level => {
            if (store.debug.levels.hasOwnProperty(level)) {
              store.debug.levels[level] = settings.levels[level];
            }
          });
        }
        debug.verbose('Paramètres debug chargés depuis localStorage');
      }
    } catch (error) {
      debug.error('Erreur chargement paramètres debug:', error);
    }
  },
  
  saveDebugSettings() {
    try {
      const settings = {
        enabled: store.debug.enabled,
        levels: { ...store.debug.levels }
      };
      localStorage.setItem('dmxConsoleDebugSettings', JSON.stringify(settings));
      debug.verbose('Paramètres debug sauvegardés dans localStorage');
    } catch (error) {
      debug.error('Erreur sauvegarde paramètres debug:', error);
    }
  },
  
  toggleDebugEnabled(enabled) {
    debug.setEnabled(enabled);
    this.saveDebugSettings();
    
    // Mettre à jour la checkbox pour que le switch visuel se mette à jour
    const debugEnabled = document.getElementById('debug-enabled');
    if (debugEnabled) {
      debugEnabled.checked = enabled;
    }
    
    const debugLevels = document.getElementById('debug-levels');
    if (debugLevels) {
      debugLevels.style.display = enabled ? 'block' : 'none';
    }
  },
  
  setDebugLevel(level, enabled) {
    debug.setLevel(level, enabled);
    this.saveDebugSettings();
  },
  
  setAllDebugLevels(enabled) {
    debug.setAllLevels(enabled);
    this.saveDebugSettings();
    // Mettre à jour les checkboxes
    const levels = ['info', 'midi', 'dmx', 'render', 'verbose'];
    levels.forEach(level => {
      const checkbox = document.getElementById(`debug-level-${level}`);
      if (checkbox) {
        checkbox.checked = enabled;
      }
    });
  },
  
  async getSerialDebugState() {
    try {
      const response = await fetch('/api/debug/serial');
      if (response.ok) {
        const data = await response.json();
        return data.enabled || false;
      }
      return false;
    } catch (error) {
      debug.error('Erreur récupération état Serial debug:', error);
      return false;
    }
  },
  
  async setSerialDebugState(enabled) {
    try {
      const response = await fetch('/api/debug/serial', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ enabled })
      });
      if (response.ok) {
        const data = await response.json();
        debug.info(`Serial Debug ${data.enabled ? 'activé' : 'désactivé'}`);
        
        // Mettre à jour la checkbox pour que le switch visuel se mette à jour
        const serialDebugEnabled = document.getElementById('serial-debug-enabled');
        if (serialDebugEnabled) {
          serialDebugEnabled.checked = data.enabled;
        }
        
        return true;
      } else {
        debug.error('Erreur modification Serial debug:', response.status);
        return false;
      }
    } catch (error) {
      debug.error('Erreur modification Serial debug:', error);
      return false;
    }
  },
  
  setApcMiniMk2ColorFeedback(enabled) {
    store.apcMiniMk2ColorFeedback = enabled;
    localStorage.setItem('apcMiniMk2ColorFeedback', enabled ? 'true' : 'false');
    debug.info(`Color Feedback APC Mini MK2 ${enabled ? 'activé' : 'désactivé'}`);
    
    // Mettre à jour la checkbox pour que le switch visuel se mette à jour
    const apcColorFeedback = document.getElementById('apc-mini-mk2-color-feedback');
    if (apcColorFeedback) {
      apcColorFeedback.checked = enabled;
    }
    
    // Si activé, initialiser MIDI si nécessaire puis jouer l'animation
    // Si désactivé, éteindre tous les pads
    if (enabled) {
      // Si MIDI n'est pas encore initialisé, l'initialiser
      if (!midiManager || !midiManager.midiAccess) {
        debug.info('🎹 MIDI non initialisé, initialisation...');
        midiManager.init().then(success => {
          if (success) {
            // Attendre un peu puis jouer l'animation
            setTimeout(() => {
              if (midiManager && midiManager.playStartupAnimation) {
                midiManager.playStartupAnimation();
              }
            }, 500);
          }
        });
      } else {
        // MIDI déjà initialisé, jouer l'animation directement
        if (midiManager.playStartupAnimation) {
          midiManager.playStartupAnimation();
        }
      }
    } else {
      // Désactivé : éteindre tous les pads si MIDI est disponible
      if (midiManager && midiManager.midiAccess) {
        for (let note = 0; note < 64; note++) {
          const outputs = Array.from(midiManager.midiAccess.outputs.values());
          outputs.forEach(output => {
            try {
              output.send([0x96, note, 0]); // velocity 0 = éteint
            } catch (error) {
              // Ignorer les erreurs
            }
          });
        }
      }
    }
  },
  
  async startOTAUpdate() {
    debug.info('[OTA] startOTAUpdate() appelé');
    // Récupérer la version sélectionnée (chercher dans les deux modals)
    const select = document.getElementById('ota-version-select') || 
                   document.getElementById('ota-version-select-config');
    if (!select) {
      debug.error('[OTA] Select de version non trouvé');
      return;
    }
    const version = select.value;
    
    debug.info('[OTA] Version sélectionnée:', version);
    
    if (!version) {
      debug.warn('[OTA] Aucune version sélectionnée, annulation');
      alert('⚠️ Veuillez sélectionner une version à installer.');
      return;
    }
    
    // Demander confirmation
    if (!confirm(`⚠️ ATTENTION : Cette action va redémarrer l'ESP32 et mettre à jour le firmware ET LittleFS.\n\nVersion sélectionnée: ${version}\n\nVoulez-vous continuer ?`)) {
      debug.info('[OTA] Mise à jour annulée par l\'utilisateur');
      return;
    }
    
    debug.info('[OTA] Confirmation OK, démarrage de la mise à jour vers version:', version);
    
    // Construire la requête OTA
    try {
      const requestBody = {
        token: 'PoulpyOTA_2024_SecureKey_123456', // TODO: Récupérer depuis config
        version: version
      };
      debug.info('[OTA] Corps de la requête:', requestBody);
      debug.info('[OTA] Appel API /api/ota/update...');
      
      const response = await fetch('/api/ota/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      });
      
      debug.info('[OTA] Réponse /api/ota/update:', response.status, response.statusText);
      
      if (response.ok) {
        const data = await response.json().catch(() => ({}));
        debug.info('[OTA] Réponse OK:', data);
        alert('✅ Mise à jour OTA démarrée !\n\nL\'ESP32 va redémarrer dans quelques secondes...');
        this.closeAboutModal();
      } else {
        const error = await response.json().catch(() => ({ message: 'Erreur inconnue' }));
        console.error('🔍 [OTA] Erreur HTTP:', response.status, error);
        alert('❌ Erreur lors de la mise à jour OTA:\n' + (error.message || 'Erreur inconnue'));
      }
    } catch (error) {
      console.error('🔍 [OTA] Erreur exception lors de la mise à jour:', error);
      alert('❌ Erreur lors de la mise à jour OTA:\n' + error.message);
    }
  },
  
  handleSelClick(fixtureId) {
    if (store.editMode === 'links') {
      this.handleLinkSelection(fixtureId);
    } else if (store.editMode === 'virtualDimmers') {
      this.handleVdSelection(fixtureId);
    }
  },
  
  handleVdSelClick(vdId) {
    if (store.editMode === 'virtualDimmers') {
      // Sélectionner ce VD comme principal
      virtualDimmersManager.currentEditingVdId = vdId;
      this.updateVdVisuals();
    }
  },
  
  handleLinkSelection(fixtureId) {
    if (!linksManager.currentEditingLinkId) {
      // Première fixture sélectionnée : créer ou charger le link
      const existingLink = linksManager.getLinkForFixture(fixtureId);
      
      if (existingLink) {
        // Charger le link existant
        linksManager.currentEditingLinkId = existingLink.id;
      } else {
        // Créer un nouveau link
        const linkId = linksManager.createLink(fixtureId);
        linksManager.currentEditingLinkId = linkId;
        // Les links seront sauvegardés dans la scène lors de toggleLinksEditMode() ou recallScene()
      }
    } else {
      // Ajouter/retirer fixture du link actuel
      const link = store.links.find(l => l.id === linksManager.currentEditingLinkId);
      if (!link) {
        console.error('Link non trouvé:', linksManager.currentEditingLinkId);
        return;
      }
      
      const isInLink = link.fixtures.some(f => f.fixtureId === fixtureId);
      
      if (isInLink) {
        // Retirer du link
        linksManager.removeFixtureFromLink(link.id, fixtureId);
      } else {
        // Ajouter au link
        const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
        if (!fixture) {
          console.error('Fixture non trouvée:', fixtureId);
          return;
        }
        
        // Vérifier si même type que le type de base
        if (fixture.type === link.baseType) {
          // Mapping automatique
          const baseParams = linksManager.getFixtureParams(fixture);
          const paramMapping = {};
          baseParams.forEach(param => {
            paramMapping[param] = param;
          });
          linksManager.addFixtureToLink(link.id, fixtureId, paramMapping);
        } else {
          // Afficher le modal de mapping
          linksManager.showParamMappingModal(link.id, fixtureId);
          return; // Ne pas rafraîchir tout de suite
        }
      }
    }
    
    this.updateLinkVisuals();
  },
  
  async handleVdSelection(fixtureId) {
    if (!virtualDimmersManager.currentEditingVdId) {
      alert('Sélectionnez d\'abord un Virtual Dimmer principal');
      return;
    }
    
    const vd = store.setup.fixtures.find(f => 
      f.id === virtualDimmersManager.currentEditingVdId && 
      f.type === 'virtualDimmer'
    );
    if (!vd) return;
    
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fixture) return;
    
    // Ouvrir le modal de sélection de paramètres
    this.showVdParamSelectionModal(vd.id, fixtureId);
  },
  
  showVdParamSelectionModal(vdId, fixtureId) {
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fixture) return;
    
    const vd = store.setup.fixtures.find(f => f.id === vdId && f.type === 'virtualDimmer');
    if (!vd) return;
    
    // Stocker les infos pour la sauvegarde
    this.pendingVdAssignment = { vdId, fixtureId };
    
    // Obtenir les paramètres de la fixture
    const params = linksManager.getFixtureParams(fixture);
    
    // Créer la liste de checkboxes
    const modalContent = document.getElementById('vd-param-selection-list');
    modalContent.innerHTML = '';
    
    params.forEach(param => {
      const row = document.createElement('div');
      row.className = 'param-selection-row';
      row.style.marginBottom = '10px';
      
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.id = `vd-param-${param}`;
      checkbox.value = param;
      checkbox.style.marginRight = '10px';
      
      // Vérifier si ce paramètre est déjà assigné au VD
      if (vd.vdTargets) {
        const isAssigned = vd.vdTargets.some(t => 
          t.type === 'fixture' && 
          t.fixtureId === fixtureId && 
          t.param === param
        );
        checkbox.checked = isAssigned;
      }
      
      const label = document.createElement('label');
      label.htmlFor = `vd-param-${param}`;
      label.textContent = param;
      label.style.cursor = 'pointer';
      label.style.color = '#e0e0e0';
      
      row.appendChild(checkbox);
      row.appendChild(label);
      modalContent.appendChild(row);
    });
    
    // Afficher le modal
    const modal = document.getElementById('vd-param-selection-modal');
    modal.classList.add('active');
    
    // Gérer clic sur overlay pour fermer
    modal.onclick = (e) => {
      if (e.target === modal) {
        this.cancelVdParamSelection();
      }
    };
  },
  
  async saveVdParamSelection() {
    if (!this.pendingVdAssignment) return;
    
    const { vdId, fixtureId } = this.pendingVdAssignment;
    const vd = store.setup.fixtures.find(f => f.id === vdId && f.type === 'virtualDimmer');
    if (!vd) return;
    
    // Récupérer les paramètres cochés
    const checkboxes = document.querySelectorAll('#vd-param-selection-list input[type="checkbox"]');
    const selectedParams = Array.from(checkboxes)
      .filter(cb => cb.checked)
      .map(cb => cb.value);
    
    // Retirer tous les paramètres existants de cette fixture
    if (!vd.vdTargets) vd.vdTargets = [];
    vd.vdTargets = vd.vdTargets.filter(t => 
      !(t.type === 'fixture' && t.fixtureId === fixtureId)
    );
    
    // Ajouter les nouveaux paramètres sélectionnés
    for (const param of selectedParams) {
      const target = {
        type: 'fixture',
        fixtureId: fixtureId,
        param: param
      };
      await virtualDimmersManager.addTarget(vd.id, target);
    }
    
    // Fermer le modal
    this.cancelVdParamSelection();
    
    // Mettre à jour les visuels
    this.updateVdVisuals();
  },
  
  cancelVdParamSelection() {
    const modal = document.getElementById('vd-param-selection-modal');
    modal.classList.remove('active');
    modal.onclick = null;
    this.pendingVdAssignment = null;
  },
  
  updateLinkVisuals() {
    // Retirer toutes les classes d'édition et réinitialiser les couleurs
    document.querySelectorAll('.fixture-group').forEach(el => {
      el.classList.remove('link-editing');
      el.style.backgroundColor = '';
    });
    
    // Masquer tous les boutons SEL
    document.querySelectorAll('.fixture-group .btn-sel').forEach(btn => {
      btn.style.display = 'none';
    });
    
    if (store.editMode !== 'links') return;
    
    // Afficher les boutons SEL
    document.querySelectorAll('.fixture-group .btn-sel').forEach(btn => {
      btn.style.display = 'block';
    });
    
    // Générer couleurs pour chaque link (si pas encore fait)
    store.links.forEach(link => {
      if (!linkColors.has(link.id)) {
        linkColors.set(link.id, generateRandomColor());
      }
    });
    
    // Si aucun link n'est en cours d'édition, afficher tous les links avec leurs couleurs
    if (!linksManager.currentEditingLinkId) {
      store.links.forEach(link => {
        const color = linkColors.get(link.id);
        link.fixtures.forEach(fixtureInLink => {
          const fixtureElement = document.querySelector(`.fixture-group[data-fixture-id="${fixtureInLink.fixtureId}"]`);
          if (fixtureElement) {
            fixtureElement.style.backgroundColor = color;
          }
        });
      });
    } else {
      // Un link est en cours d'édition : afficher seulement celui-ci en fuschia
      const link = store.links.find(l => l.id === linksManager.currentEditingLinkId);
      if (link) {
        link.fixtures.forEach(fixtureInLink => {
          const fixtureElement = document.querySelector(`.fixture-group[data-fixture-id="${fixtureInLink.fixtureId}"]`);
          if (fixtureElement) {
            fixtureElement.classList.add('link-editing');
          }
        });
      }
    }
  },
  
  async updateLiveFaderLinkVisuals(sceneId) {
    debug.verbose('  📍 TRACE updateLiveFaderLinkVisuals: Début, sceneId=', sceneId);
    
    // Retirer tous les contours colorés des faders
    document.querySelectorAll('.fader').forEach(fader => {
      fader.classList.remove('link-member', 'link-active');
      fader.style.removeProperty('--link-color');
      fader.style.removeProperty('--link-color-rgb');
    });
    
    // Si pas de scène ou pas en mode LIVE, on arrête
    if (!sceneId || store.mode !== 'LIVE') {
      debug.verbose('  📍 TRACE: Arrêt - pas de sceneId ou pas en mode LIVE');
      return;
    }
    
    const scene = store.scenes.find(s => s.id === sceneId);
    debug.verbose('  📍 TRACE: Scène trouvée?', !!scene);
    
    if (!scene || !Array.isArray(scene.links) || scene.links.length === 0) {
      debug.verbose('  📍 TRACE: Pas de links dans la scène', scene?.links);
      return;
    }
    
    debug.verbose('  📍 TRACE: Nombre de links dans la scène:', scene.links.length);
    
    const linksManager = window.dmxApp?.linksManager;
    if (!linksManager) {
      debug.verbose('  📍 TRACE: Pas de linksManager');
      return;
    }
    
    // Construire une map : fixtureId:channelName -> linkId
    const paramToLink = new Map();
    
    scene.links.forEach(link => {
      if (!link || !Array.isArray(link.fixtures)) return;
      
      const linkColor = link.color || '#ff6b6b';
      // Convertir hex en rgb pour rgba
      const rgbMatch = linkColor.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
      const linkColorRgb = rgbMatch 
        ? `${parseInt(rgbMatch[1], 16)}, ${parseInt(rgbMatch[2], 16)}, ${parseInt(rgbMatch[3], 16)}`
        : '255, 107, 107';
      
      link.fixtures.forEach(fixtureInLink => {
        if (!fixtureInLink || !fixtureInLink.paramMapping) return;
        
        const fixtureId = String(fixtureInLink.fixtureId);
        Object.entries(fixtureInLink.paramMapping).forEach(([baseParam, targetParam]) => {
          if (targetParam) {
            const key = `${fixtureId}:${targetParam}`;
            paramToLink.set(key, {
              linkId: link.id,
              color: linkColor,
              colorRgb: linkColorRgb
            });
            debug.verbose('  📍 TRACE: Ajouté à paramToLink:', key, '→ color:', linkColor);
          }
        });
      });
    });
    
    debug.verbose('  📍 TRACE: paramToLink map size:', paramToLink.size);
    
    // Appliquer les contours colorés aux faders concernés
    // IMPORTANT : Utiliser getFixtureChannels() car fixture.channels n'existe pas directement
    for (const fixture of (store.setup?.fixtures || [])) {
      if (!fixture) continue;
      
      const fixtureIdStr = String(fixture.id);
      
      // Obtenir les canaux de la fixture via getFixtureChannels() (async)
      const channels = await this.getFixtureChannels(fixture.id);
      debug.verbose(`  📍 TRACE: Fixture ${fixtureIdStr}, canaux:`, channels.length, channels.map(c => c.name));
      
      // Pour chaque canal de la fixture, vérifier s'il est dans un link
      channels.forEach((ch, channelIndex) => {
        // Utiliser le nom du paramètre (par ex. "Dim", "R", "G", "B")
        const paramName = ch.name || '';
        const key = `${fixtureIdStr}:${paramName}`;
        const linkInfo = paramToLink.get(key);
        
        if (linkInfo) {
          debug.verbose(`  📍 TRACE: Trouvé link pour ${key}, color:`, linkInfo.color);
          
          // Trouver le fader correspondant dans le DOM
          // Mode FULL : fader avec data-channel-index
          const dmxChannel = fixture.startAddress + channelIndex;
          let fader = document.querySelector(
            `.fader[data-fixture-id="${fixtureIdStr}"][data-channel-index="${channelIndex}"]`
          );
          
          // Si pas trouvé, chercher par canal DMX
          if (!fader) {
            const faderContainer = document.querySelector(
              `.fader-track-container[data-channel="${dmxChannel}"]`
            );
            if (faderContainer) {
              fader = faderContainer.closest('.fader');
            }
          }
          
          // Si mode compact, chercher le master-intensity-fader
          if (!fader) {
            fader = document.querySelector(
              `.fader.master-intensity-fader[data-fixture-id="${fixtureIdStr}"]`
            );
          }
          
          if (fader) {
            debug.verbose(`  📍 TRACE: Fader trouvé pour ${key}, application du style`);
            fader.classList.add('link-member');
            fader.style.setProperty('--link-color', linkInfo.color);
            fader.style.setProperty('--link-color-rgb', linkInfo.colorRgb);
          } else {
            debug.verbose(`  📍 TRACE: Fader NON trouvé pour ${key} (fixtureId=${fixtureIdStr}, channelIndex=${channelIndex}, dmxChannel=${dmxChannel})`);
          }
        }
      });
    }
    
    debug.verbose('  📍 TRACE updateLiveFaderLinkVisuals: Fin');
  },
  
  updateVdVisuals() {
    // Retirer toutes les classes d'édition et réinitialiser les couleurs
    document.querySelectorAll('.fixture-group').forEach(el => {
      el.classList.remove('vd-main-editing', 'vd-target-editing');
      el.style.backgroundColor = '';
    });
    
    // Masquer tous les boutons SEL
    document.querySelectorAll('.fixture-group .btn-sel').forEach(btn => {
      btn.style.display = 'none';
    });
    
    if (store.editMode !== 'virtualDimmers') return;
    
    // Afficher les boutons SEL
    document.querySelectorAll('.fixture-group .btn-sel').forEach(btn => {
      btn.style.display = 'block';
    });
    
    // Récupérer tous les VDs
    const allVDs = store.setup.fixtures.filter(f => f.type === 'virtualDimmer');
    
    // Générer couleurs pour chaque VD (si pas encore fait)
    allVDs.forEach(vd => {
      if (!vdColors.has(vd.id)) {
        vdColors.set(vd.id, generateRandomColor());
      }
    });
    
    // Si aucun VD n'est en cours d'édition, afficher toutes les assignations avec leurs couleurs
    if (!virtualDimmersManager.currentEditingVdId) {
      // Map pour stocker fixtureId -> premier VD qui la contrôle
      const fixtureToFirstVd = new Map();
      
      // Pour chaque VD, enregistrer ses fixtures cibles
      allVDs.forEach(vd => {
        if (vd.vdTargets) {
          vd.vdTargets.forEach(target => {
            if (target.type === 'fixture' && !fixtureToFirstVd.has(target.fixtureId)) {
              fixtureToFirstVd.set(target.fixtureId, vd.id);
            } else if (target.type === 'virtualDimmer' && !fixtureToFirstVd.has(target.virtualDimmerId)) {
              fixtureToFirstVd.set(target.virtualDimmerId, vd.id);
            }
          });
        }
      });
      
      // Appliquer les couleurs
      fixtureToFirstVd.forEach((vdId, fixtureId) => {
        const fixtureElement = document.querySelector(`.fixture-group[data-fixture-id="${fixtureId}"]`);
        if (fixtureElement) {
          fixtureElement.style.backgroundColor = vdColors.get(vdId);
        }
      });
      
      // Colorer aussi les VDs eux-mêmes avec leur propre couleur
      allVDs.forEach(vd => {
        const vdElement = document.querySelector(`.fixture-group[data-fixture-id="${vd.id}"]`);
        if (vdElement) {
          vdElement.style.backgroundColor = vdColors.get(vd.id);
        }
      });
    } else {
      // Un VD est en cours d'édition : afficher seulement celui-ci
      const vd = store.setup.fixtures.find(f => 
        f.id === virtualDimmersManager.currentEditingVdId && 
        f.type === 'virtualDimmer'
      );
      
      if (vd) {
        // Colorer le VD principal en orange
        const vdElement = document.querySelector(`.fixture-group[data-fixture-id="${vd.id}"]`);
        if (vdElement) {
          vdElement.classList.add('vd-main-editing');
        }
        
        // Colorer les cibles en bleu ciel
        if (vd.vdTargets) {
          vd.vdTargets.forEach(target => {
            if (target.type === 'fixture') {
              const fixtureElement = document.querySelector(`.fixture-group[data-fixture-id="${target.fixtureId}"]`);
              if (fixtureElement) {
                fixtureElement.classList.add('vd-target-editing');
              }
            } else if (target.type === 'virtualDimmer') {
              const targetVdElement = document.querySelector(`.fixture-group[data-fixture-id="${target.virtualDimmerId}"]`);
              if (targetVdElement) {
                targetVdElement.classList.add('vd-target-editing');
              }
            }
          });
        }
      }
    }
  },
  
  // Helper: vérifier si un canal est "patched" (a une fixture assignée)
  isChannelPatched(channel) {
    for (const fx of store.setup.fixtures) {
      const fxStart = fx.startAddress;
      const fxEnd = fx.startAddress + fx.channelCount - 1;
      if (channel >= fxStart && channel <= fxEnd) {
        return true;
      }
    }
    return false;
  },
  
  // Navigation Channels (fenêtre glissante configurable)
  renderChannelsView() {
    // Détruire les anciens faders
    if (this.channelFaders) {
      this.channelFaders.forEach(f => f.destroy && f.destroy());
      this.channelFaders = [];
    }
    
    // Filtrer les canaux selon le mode d'affichage
    let channelsToRender = [];
    const isFilteredMode = store.channelsViewMode === 'onlyLocked' || store.channelsViewMode === 'onlyPatched';
    
    if (store.channelsViewMode === 'onlyLocked') {
      // Ne rendre que les canaux verrouillés
      for (let ch = 1; ch <= 512; ch++) {
        if (store.channelLocks[ch - 1]) {
          channelsToRender.push(ch);
        }
      }
    } else if (store.channelsViewMode === 'onlyPatched') {
      // Ne rendre que les canaux avec une fixture assignée
      for (let ch = 1; ch <= 512; ch++) {
        if (this.isChannelPatched(ch)) {
          channelsToRender.push(ch);
        }
      }
    } else {
      // Mode 'all' : utiliser la pagination normale
      const start = store.channelsPageStart;
      const rowCount = store.channelsRowCount || 2;
      const perRow = store.channelsPerRow || 12;
      const totalChannels = rowCount * perRow;
      
      for (let ch = start; ch < start + totalChannels && ch <= 512; ch++) {
        channelsToRender.push(ch);
      }
    }
    
    // Si mode filtré et aucun canal, afficher un message
    if (isFilteredMode && channelsToRender.length === 0) {
      for (let i = 1; i <= 4; i++) {
        const row = document.getElementById(`channels-row-${i}`);
        if (row) {
          const message = store.channelsViewMode === 'onlyLocked' 
            ? 'Aucun canal verrouillé' 
            : 'Aucun canal patched';
          row.innerHTML = `<div style="text-align: center; color: #666; padding: 20px; width: 100%;">${message}</div>`;
          row.style.display = i === 1 ? 'flex' : 'none';
          row.classList.remove('channels-filtered-mode');
        }
      }
      return;
    }
    
    if (isFilteredMode) {
      // Mode filtré : layout propre avec faders de largeur fixe (max 80px)
      // Vider complètement les containers
      for (let i = 1; i <= 4; i++) {
        const row = document.getElementById(`channels-row-${i}`);
        if (row) {
          row.innerHTML = '';
          row.classList.add('channels-filtered-mode');
        }
      }
      
      // Calculer le nombre de faders par ligne en fonction de la largeur disponible
      // Obtenir la largeur réelle du container parent
      const firstRow = document.getElementById('channels-row-1');
      const containerWidth = firstRow ? firstRow.parentElement?.clientWidth || 1800 : 1800;
      const faderMaxWidth = 80; // Largeur max d'un fader
      const gap = 8; // Espace entre faders
      const fadersPerRow = Math.max(1, Math.floor((containerWidth + gap) / (faderMaxWidth + gap)));
      
      // Répartir les canaux sur les lignes
      const rowCount = Math.ceil(channelsToRender.length / fadersPerRow);
      let channelIndex = 0;
      
      for (let i = 1; i <= 4 && channelIndex < channelsToRender.length; i++) {
        const row = document.getElementById(`channels-row-${i}`);
        if (!row) continue;
        
        row.style.display = i <= rowCount ? 'flex' : 'none';
        
        if (i <= rowCount) {
          const rowChannels = [];
          for (let j = 0; j < fadersPerRow && channelIndex < channelsToRender.length; j++) {
            rowChannels.push(channelsToRender[channelIndex++]);
          }
          
          if (rowChannels.length > 0) {
            this.renderChannelRowFiltered(`channels-row-${i}`, rowChannels, faderMaxWidth);
          }
        }
      }
      
      // Mettre à jour l'info de navigation
      const infoSpan = document.getElementById('channels-info-inline');
      if (infoSpan) {
        if (store.channelsViewMode === 'onlyLocked') {
          const lockedCount = store.channelLocks.filter(l => l).length;
          infoSpan.textContent = `${lockedCount} canal${lockedCount > 1 ? 'aux' : ''} verrouillé${lockedCount > 1 ? 's' : ''}`;
        } else {
          infoSpan.textContent = `${channelsToRender.length} canal${channelsToRender.length > 1 ? 'aux' : ''} patched`;
        }
      }
    } else {
      // Mode normal avec pagination
      const rowCount = store.channelsRowCount || 2;
      const perRow = store.channelsPerRow || 12;
      
      // Retirer la classe filtered-mode si présente
      for (let i = 1; i <= 4; i++) {
        const row = document.getElementById(`channels-row-${i}`);
        if (row) {
          row.classList.remove('channels-filtered-mode');
        }
      }
      
      // Afficher/masquer les lignes selon le nombre configuré
      for (let i = 1; i <= 4; i++) {
        const row = document.getElementById(`channels-row-${i}`);
        if (row) {
          row.style.display = i <= rowCount ? 'flex' : 'none';
        }
      }
      
      // Calculer les plages pour chaque ligne
      let endChannel = 0;
      const startChannel = store.channelsPageStart;
      
      for (let i = 1; i <= rowCount; i++) {
        const rowStart = startChannel + (i - 1) * perRow;
        const rowEnd = Math.min(rowStart + perRow - 1, 512);
        this.renderChannelRow(`channels-row-${i}`, rowStart, rowEnd);
        endChannel = rowEnd;
      }
      
      // Mettre à jour l'info de navigation
      const infoSpan = document.getElementById('channels-info-inline');
      if (infoSpan) {
        infoSpan.textContent = `Canaux ${startChannel}-${endChannel} / 512`;
      }
    }
    
    // Mettre à jour les labels des boutons de configuration
    this.updateChannelsConfigLabels();
  },
  
  // Rendre une ligne de canaux en mode filtré (largeur fixe)
  renderChannelRowFiltered(containerId, channels, faderWidth) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    // Stocker les instances de Fader pour pouvoir les détruire plus tard
    if (!this.channelFaders) this.channelFaders = [];
    
    // Rendre chaque canal avec largeur fixe
    for (const ch of channels) {
      const currentValue = store.dmx[ch - 1] || 0;
      
      // Trouver quelle fixture utilise ce canal
      let fixtureName = '';
      let paramName = '';
      let colorClass = '';
      
      for (const fx of store.setup.fixtures) {
        const fxStart = fx.startAddress;
        const fxEnd = fx.startAddress + fx.channelCount - 1;
        
        if (ch >= fxStart && ch <= fxEnd) {
          // Ce canal appartient à cette fixture
          fixtureName = fx.name;
          
          // Récupérer le type de fixture pour connaître les canaux
          const fixtureType = store.fixtureTypes.find(ft => 
            ft.name.toLowerCase() === fx.type.toLowerCase()
          );
          
          if (fixtureType && fixtureType.channels) {
            const channelIndex = ch - fxStart;
            const channelDef = fixtureType.channels[channelIndex];
            
            if (channelDef) {
              paramName = channelDef.name;
              
              // Ajouter la classe de couleur
              if (channelDef.color) {
                colorClass = `color-${channelDef.color}`;
              } else if (channelDef.type === 'dimmer') {
                colorClass = 'color-dimmer';
              }
            }
          }
          break;
        }
      }
      
      // Construire le label vertical (nom fixture + param)
      let verticalLabel = '';
      if (fixtureName) {
        verticalLabel = paramName ? `${fixtureName} · ${paramName}` : fixtureName;
      }
      
      // Ajouter indicateur si canal locked (ancien système)
      const isLocked = store.lockedChannels[ch - 1] !== -1;
      const lockedIndicator = isLocked ? '<span class="locked-channel-indicator">🔒</span>' : '';
      
      // Vérifier si le canal est verrouillé manuellement (nouveau système)
      const isManuallyLocked = store.channelLocks[ch - 1];
      const lockIndicator = isManuallyLocked ? `<span class="fader-lock-indicator" onclick="dmxApp.unlockChannel(${ch})" title="Déverrouiller">✕</span>` : '';
      
      // Créer le fader avec largeur fixe
      const faderDiv = document.createElement('div');
      faderDiv.className = `fader ${colorClass}${isManuallyLocked ? ' fader-locked' : ''}`;
      faderDiv.dataset.channel = ch;
      faderDiv.style.width = `${faderWidth}px`;
      faderDiv.style.flexShrink = '0';
      faderDiv.style.flexGrow = '0';
      faderDiv.innerHTML = `
        <div class="fader-value">${currentValue}${lockedIndicator}</div>
        ${lockIndicator}
        <div class="fader-track-container">
          <div class="fader-track">
            <div class="fader-fill"></div>
            <div class="fader-thumb"></div>
          </div>
          ${verticalLabel ? `<div class="fader-vertical-name">${verticalLabel}</div>` : ''}
        </div>
        <div class="fader-label">${ch}</div>
      `;
      
      container.appendChild(faderDiv);
      
      // Initialiser le fader avec la classe Fader
      const trackContainer = faderDiv.querySelector('.fader-track-container');
      const faderInstance = new Fader(trackContainer, ch, null);
      faderInstance.setValue(currentValue);
      
      // Mettre à jour l'état de lock du fader
      if (isManuallyLocked) {
        faderInstance.setLocked(true, store.channelLockedValues[ch - 1] >= 0 ? store.channelLockedValues[ch - 1] : currentValue);
      }
      
      // Stocker l'instance
      this.channelFaders.push(faderInstance);
    }
  },
  
  // Mettre à jour les labels des boutons de configuration channels
  updateChannelsConfigLabels() {
    const rowsLabel = document.getElementById('channels-rows-label');
    const perRowLabel = document.getElementById('channels-per-row-label');
    const viewModeLabel = document.getElementById('channels-view-mode-label');
    if (rowsLabel) rowsLabel.textContent = `${store.channelsRowCount || 2}L`;
    if (perRowLabel) perRowLabel.textContent = `${store.channelsPerRow || 12}`;
    if (viewModeLabel) {
      if (store.channelsViewMode === 'all') {
        viewModeLabel.textContent = 'All';
      } else if (store.channelsViewMode === 'onlyLocked') {
        viewModeLabel.textContent = 'Only Locked';
      } else {
        viewModeLabel.textContent = 'Only Patched';
      }
    }
  },
  
  // Cycle entre 2, 3 et 4 lignes
  cycleChannelsRowCount() {
    const options = [2, 3, 4];
    const currentIndex = options.indexOf(store.channelsRowCount || 2);
    store.channelsRowCount = options[(currentIndex + 1) % options.length];
    // Recalculer la page pour s'assurer qu'on ne dépasse pas
    this.adjustChannelsPageStart();
    this.renderChannelsView();
  },
  
  // Cycle entre 12, 16, 24 et 48 canaux par ligne
  cycleChannelsPerRow() {
    const options = [12, 16, 24, 48];
    const currentIndex = options.indexOf(store.channelsPerRow || 12);
    store.channelsPerRow = options[(currentIndex + 1) % options.length];
    // Recalculer la page pour s'assurer qu'on ne dépasse pas
    this.adjustChannelsPageStart();
    this.renderChannelsView();
  },
  
  // Ajuster la page de départ pour éviter de dépasser 512
  adjustChannelsPageStart() {
    const totalChannels = (store.channelsRowCount || 2) * (store.channelsPerRow || 12);
    const maxStart = Math.max(1, 512 - totalChannels + 1);
    if (store.channelsPageStart > maxStart) {
      store.channelsPageStart = maxStart;
    }
  },
  
  renderChannelRow(containerId, startCh, endCh, specificChannels = null) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    container.innerHTML = '';
    
    // Stocker les instances de Fader pour pouvoir les détruire plus tard
    if (!this.channelFaders) this.channelFaders = [];
    
    // Déterminer la liste de canaux à rendre
    const channelsToRender = specificChannels || [];
    const useSpecificList = specificChannels !== null;
    
    // Si pas de liste spécifique, créer la plage
    if (!useSpecificList) {
      for (let ch = startCh; ch <= endCh; ch++) {
        channelsToRender.push(ch);
      }
    }
    
    // Rendre chaque canal
    for (const ch of channelsToRender) {
      const currentValue = store.dmx[ch - 1] || 0;
      
      // Trouver quelle fixture utilise ce canal
      let fixtureName = '';
      let paramName = '';
      let colorClass = '';
      
      for (const fx of store.setup.fixtures) {
        const fxStart = fx.startAddress;
        const fxEnd = fx.startAddress + fx.channelCount - 1;
        
        if (ch >= fxStart && ch <= fxEnd) {
          // Ce canal appartient à cette fixture
          fixtureName = fx.name;
          
          // Récupérer le type de fixture pour connaître les canaux
          const fixtureType = store.fixtureTypes.find(ft => 
            ft.name.toLowerCase() === fx.type.toLowerCase()
          );
          
          if (fixtureType && fixtureType.channels) {
            const channelIndex = ch - fxStart;
            const channelDef = fixtureType.channels[channelIndex];
            
            if (channelDef) {
              paramName = channelDef.name;
              
              // Ajouter la classe de couleur
              if (channelDef.color) {
                colorClass = `color-${channelDef.color}`;
              } else if (channelDef.type === 'dimmer') {
                colorClass = 'color-dimmer';
              }
            }
          }
          break;
        }
      }
      
      // Construire le label vertical (nom fixture + param)
      let verticalLabel = '';
      if (fixtureName) {
        verticalLabel = paramName ? `${fixtureName} · ${paramName}` : fixtureName;
      }
      
      // Ajouter indicateur si canal locked (ancien système)
      const isLocked = store.lockedChannels[ch - 1] !== -1;
      const lockedIndicator = isLocked ? '<span class="locked-channel-indicator">🔒</span>' : '';
      
      // Vérifier si le canal est verrouillé manuellement (nouveau système)
      const isManuallyLocked = store.channelLocks[ch - 1];
      const lockIndicator = isManuallyLocked ? `<span class="fader-lock-indicator" onclick="dmxApp.unlockChannel(${ch})" title="Déverrouiller">✕</span>` : '';
      
      // Créer le fader avec nom vertical dans le conteneur
      const faderDiv = document.createElement('div');
      faderDiv.className = `fader ${colorClass}${isManuallyLocked ? ' fader-locked' : ''}`;
      faderDiv.dataset.channel = ch;
      faderDiv.innerHTML = `
        <div class="fader-value">${currentValue}${lockedIndicator}</div>
        ${lockIndicator}
        <div class="fader-track-container">
          <div class="fader-track">
            <div class="fader-fill"></div>
            <div class="fader-thumb"></div>
          </div>
          ${verticalLabel ? `<div class="fader-vertical-name">${verticalLabel}</div>` : ''}
        </div>
        <div class="fader-label">${ch}</div>
      `;
      
      container.appendChild(faderDiv);
      
      // Initialiser le fader avec la classe Fader
      // On passe le channel et l'API n'est pas nécessaire car le fader utilise window.dmxApp.setChannel()
      // Le conteneur doit être .fader-track-container
      const trackContainer = faderDiv.querySelector('.fader-track-container');
      const faderInstance = new Fader(trackContainer, ch, null);
      faderInstance.setValue(currentValue);
      
      // Mettre à jour l'état de lock du fader
      if (isManuallyLocked) {
        faderInstance.setLocked(true, store.channelLockedValues[ch - 1] >= 0 ? store.channelLockedValues[ch - 1] : currentValue);
      }
      
      // Stocker l'instance
      this.channelFaders.push(faderInstance);
    }
  },
  
  updateChannelValueDisplay(ch, value) {
    // Trouver le fader correspondant
    const faderDiv = document.querySelector(`[data-channel="${ch}"]`);
    if (faderDiv) {
      const valueDisplay = faderDiv.querySelector('.fader-value');
      if (valueDisplay) {
        valueDisplay.textContent = value;
      }
      
      // Mettre à jour le fader instance si disponible
      if (this.channelFaders) {
        const faderInstance = this.channelFaders.find(f => {
          return f.container && f.container.dataset.channel == ch;
        });
        if (faderInstance && !faderInstance.isDragging) {
          faderInstance.setValue(value);
        }
      }
    }
  },
  
  // Mettre à jour tous les faders de channels si la vue est active
  updateChannelsFaders() {
    if (store.activeTab !== 'full') return;
    
    const start = store.channelsPageStart;
    const rowCount = store.channelsRowCount || 2;
    const perRow = store.channelsPerRow || 12;
    const totalChannels = rowCount * perRow;
    const end = Math.min(start + totalChannels - 1, 512);
    
    for (let ch = start; ch <= end; ch++) {
      const value = store.dmx[ch - 1] || 0;
      this.updateChannelValueDisplay(ch, value);
    }
  },
  
  prevChannelsPage() {
    // Reculer d'une "page" (nombre de canaux par ligne)
    const perRow = store.channelsPerRow || 12;
    store.channelsPageStart = Math.max(1, store.channelsPageStart - perRow);
    this.renderChannelsView();
  },
  
  nextChannelsPage() {
    // Avancer d'une "page" (nombre de canaux par ligne)
    const perRow = store.channelsPerRow || 12;
    const rowCount = store.channelsRowCount || 2;
    const totalChannels = rowCount * perRow;
    const maxStart = Math.max(1, 512 - totalChannels + 1);
    store.channelsPageStart = Math.min(maxStart, store.channelsPageStart + perRow);
    this.renderChannelsView();
  },
  
  // Helpers
  getChannelValue(ch) {
    return store.dmx[ch - 1] || 0;
  },
  
  getColorClass(color) {
    if (!color) return '';
    return `color-${color}`;
  },
  
  // === Système de configuration MIDI guidée ===
  
  async checkMIDIAvailability() {
    const isSecureContext = window.isSecureContext;
    const isLocalIP = /^http:\/\/192\.168\./.test(window.location.href) || 
                      /^http:\/\/\d+\.\d+\.\d+\.\d+/.test(window.location.href);
    const isMDNS = window.location.hostname.endsWith('.local');
    
    // Si on est déjà sur IP, considérer que c'est OK (même si MIDI n'est pas dispo, on ne montre pas le bandeau)
    if (isLocalIP) {
      return { available: true };
    }
    
    // Si on est sur mDNS, proposer toujours la configuration (que Web MIDI soit détecté ou non)
    // Car en contexte non sécurisé, l'API peut ne pas être exposée du tout
    if (isMDNS && !isSecureContext) {
      return { available: false, reason: 'insecure', needsConfig: true };
    }
    
    // Si on est en HTTPS, vérifier si MIDI est disponible
    if (isSecureContext && navigator.requestMIDIAccess) {
      return { available: true };
    }
    
    return { available: false, reason: 'unknown' };
  },
  
  showMIDISetupBanner() {
    const banner = document.createElement('div');
    banner.id = 'midi-setup-banner';
    banner.innerHTML = `
      <div style="background: #9b59b6; color: white; padding: 12px; text-align: center; position: fixed; top: 0; left: 0; right: 0; z-index: 10000; box-shadow: 0 2px 8px rgba(0,0,0,0.3);">
        <strong>🎹 Contrôle MIDI non disponible</strong>
        <button onclick="dmxApp.startMIDISetup()" style="margin-left: 16px; padding: 8px 16px; background: white; color: #9b59b6; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">
          Activer le contrôle MIDI
        </button>
        <button onclick="dmxApp.dismissMIDIBanner()" style="margin-left: 8px; padding: 8px 12px; background: transparent; color: white; border: 1px solid white; border-radius: 4px; cursor: pointer;">
          Plus tard
        </button>
      </div>
    `;
    document.body.insertBefore(banner, document.body.firstChild);
  },
  
  async startMIDISetup() {
    // Récupérer l'IP de l'ESP32
    const espIP = window.location.hostname === 'poulpylights.local' 
      ? await this.getESP32IP() 
      : window.location.hostname;
    
    // Afficher le modal d'instructions
    this.showMIDIInstructionsModal(espIP);
  },
  
  showMIDIInstructionsModal(ip) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay active';
    modal.innerHTML = `
      <div class="modal" style="max-width: 700px;">
        <h2>🎹 Configuration Chrome pour le contrôle MIDI</h2>
        <p style="color: #999; margin-bottom: 20px;">Configuration à effectuer <strong>une seule fois</strong></p>
        
        <div style="background: #ff6b6b20; border-left: 3px solid #ff6b6b; padding: 12px; margin-bottom: 20px; border-radius: 4px;">
          <strong>⚠️ Important :</strong> Utilisez votre <strong>navigateur Chrome normal</strong> (pas une fenêtre de développement). 
          Fermez cette fenêtre si vous êtes dans un outil de développement et ouvrez Chrome directement.
        </div>
        
        <div style="text-align: left; line-height: 2; margin: 24px 0;">
          <p><strong>📋 Étapes à suivre :</strong></p>
          <ol style="padding-left: 24px; line-height: 2;">
            <li>
              <strong>Dans votre navigateur Chrome normal</strong>, ouvrez un <strong>nouvel onglet</strong> et copiez cette adresse dans la barre d'URL :<br/>
              <div style="background: #1a1a1a; padding: 12px; margin: 8px 0; border-radius: 4px; font-family: monospace; font-size: 14px; color: #9b59b6; user-select: all;">
                chrome://flags/#unsafely-treat-insecure-origin-as-secure
              </div>
            </li>
            <li>
              <strong>Dans le champ texte</strong> de cette page, entrez l'adresse IP de PoulpyLights :<br/>
              <div style="background: #1a1a1a; padding: 12px; margin: 8px 0; border-radius: 4px; font-family: monospace; font-size: 16px; color: #45c976; user-select: all;">
                http://${ip}
              </div>
            </li>
            <li>
              <strong>Sélectionnez "Enabled"</strong> dans le menu déroulant
            </li>
            <li>
              <strong>Cliquez sur "Relaunch"</strong> (bouton bleu en bas de la page Chrome). 
              Chrome va se fermer et se rouvrir automatiquement.
            </li>
            <li>
              <strong>Après le redémarrage</strong>, revenez sur cette page (${window.location.href}) et cliquez sur le bouton vert ci-dessous
            </li>
          </ol>
        </div>
        
        <div id="midi-check-status" style="margin: 20px 0; padding: 12px; border-radius: 4px; display: none;">
          <!-- Le statut sera mis à jour dynamiquement -->
        </div>
        
        <div style="display: flex; gap: 12px; justify-content: center; margin-top: 32px;">
          <button onclick="dmxApp.checkAndCompleteMIDISetup('${ip}')" class="btn" style="background: #45c976; padding: 14px 28px; font-size: 15px;">
            ✅ Vérifier et continuer
          </button>
          <button onclick="dmxApp.closeMIDIModal()" class="btn" style="background: #666; padding: 14px 28px;">
            Plus tard
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    
    // Vérifier automatiquement si l'API MIDI est disponible
    this.checkMIDIAvailability();
  },
  
  checkMIDIAvailability() {
    const statusDiv = document.getElementById('midi-check-status');
    if (!statusDiv) return;
    
    if (navigator.requestMIDIAccess) {
      statusDiv.style.display = 'block';
      statusDiv.style.background = '#45c97620';
      statusDiv.style.borderLeft = '3px solid #45c976';
      statusDiv.innerHTML = '<strong>✅ Configuration détectée !</strong> L\'API Web MIDI est disponible. Vous pouvez continuer.';
    } else {
      statusDiv.style.display = 'block';
      statusDiv.style.background = '#ff6b6b20';
      statusDiv.style.borderLeft = '3px solid #ff6b6b';
      statusDiv.innerHTML = '<strong>⚠️ Configuration non détectée</strong> : L\'API Web MIDI n\'est pas disponible. Assurez-vous d\'avoir configuré le flag et redémarré Chrome.';
    }
  },
  
  checkAndCompleteMIDISetup(ip) {
    // Vérifier si l'API MIDI est disponible
    if (!navigator.requestMIDIAccess) {
      alert('⚠️ L\'API Web MIDI n\'est pas disponible.\n\nAssurez-vous d\'avoir :\n1. Configuré le flag chrome://flags/#unsafely-treat-insecure-origin-as-secure\n2. Ajouté http://' + ip + ' dans le champ\n3. Sélectionné "Enabled"\n4. Cliqué sur "Relaunch" et attendu le redémarrage de Chrome\n\nPuis rechargez cette page.');
      return;
    }
    
    // Si tout est OK, continuer
    this.completeMIDISetup(ip);
  },
  
  completeMIDISetup(ip) {
    // Marquer comme configuré dans localStorage
    localStorage.setItem('midiConfigured', 'true');
    
    // Rediriger vers l'IP
    window.location.href = `http://${ip}/dmx-console`;
  },
  
  dismissMIDIBanner() {
    document.getElementById('midi-setup-banner')?.remove();
    localStorage.setItem('midiDismissed', 'true');
  },
  
  closeMIDIModal() {
    document.querySelector('.modal-overlay')?.remove();
  },
  
  async getESP32IP() {
    try {
      const response = await fetch('/api/network-info');
      const data = await response.json();
      return data.ip || '192.168.0.110'; // Fallback
    } catch {
      return '192.168.0.110'; // Fallback
    }
  }
};

// Fonction helper globale pour supprimer un mapping MIDI (utilisée dans les onclick)
window.removeMidiMapping = function(controlType, targetId, channelIndex, event) {
  // Arrêter la propagation pour éviter que le clic ne déclenche d'autres actions
  if (event) {
    event.stopPropagation();
    event.preventDefault();
  }
  
  if (window.dmxApp && window.dmxApp.midiManager) {
    debug.info(`🗑️ Suppression mapping MIDI: ${controlType} ${targetId}${channelIndex !== undefined ? ':' + channelIndex : ''}`);
    window.dmxApp.midiManager.removeMapping(controlType, targetId, channelIndex);
    
    // Rafraîchir l'affichage avec un léger délai pour éviter les interférences avec le clic
    setTimeout(() => {
      if (controlType === 'scene') {
        if (window.renderScenes) window.renderScenes();
      } else {
        if (window.renderFixtures) window.renderFixtures();
      }
    }, 10);
  }
};

// Initialiser MIDI Manager après définition de dmxApp
midiManager = new MIDIManager(window.dmxApp);

// Initialiser Keyboard Shortcuts Manager (sera .init() après initApp)
window.keyboardShortcutsManager = new KeyboardShortcutsManager(window.dmxApp);

// Démarrer l'app au chargement
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

