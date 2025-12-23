/**
 * Gestionnaire de la page SCENES
 * Architecture : 3 onglets (SETS, SCENES, SEQUENCES)
 * Layout : Liste gauche (sélection) + Zone d'édition droite (contextuelle)
 */

// Helper pour accéder au système de debug (exposé via window.dmxApp.debug)
const debug = {
  error: (...args) => window.dmxApp?.debug?.error(...args) || console.error(...args),
  warn: (...args) => window.dmxApp?.debug?.warn(...args) || console.warn(...args),
  info: (...args) => window.dmxApp?.debug?.info(...args) || console.log(...args),
  verbose: (...args) => window.dmxApp?.debug?.verbose(...args) || console.log(...args),
  midi: (...args) => window.dmxApp?.debug?.midi(...args) || console.log(...args),
  dmx: (...args) => window.dmxApp?.debug?.dmx(...args) || console.log(...args),
  render: (...args) => window.dmxApp?.debug?.render(...args) || console.log(...args)
};

class ScenesPageManager {
  constructor(app = {}) {
    this.app = app;
    this.store = app.store || (window && window.dmxApp && window.dmxApp.store) || (window && window.store) || {};
    this._api = app.api || null;
    this.SCENES_TAB_STORAGE_KEY = 'scenesPageActiveTab';
    this.ALLOWED_TABS = ['desks', 'scenes', 'sequences'];
    const storedTab = this.getStoredActiveTab();
    const initialTab = this.validateScenesTab(
      storedTab || (this.store && this.store.activeScenesTab)
    ) || 'desks';
    this.currentTab = initialTab; // 'desks', 'scenes', 'sequences'
    this.saveCustomDesksDebounce = null;
    if (this.store) {
      this.store.activeScenesTab = this.currentTab;
    }
    this.selectedItem = null; // { type, id }
    this.dragState = { isDragging: false, isSelecting: true, startCell: null };
    this.dragContext = null; // Gestion des drag & drop (scènes/dossiers)
    this.saveDebounceTimers = {}; // Timers pour debounce des sauvegardes
    this.selectedSequenceId = null;
    this.selectedStepIndex = null;
    this.lastManualStepSelection = null;
    this.isPlaybackHighlightActive = false;
    this.playbackSequenceId = null;
    this.playbackStepIndex = null;
    this.linksMode = false;
    this.linksModeSceneId = null;
    this.linksModePreviousLinks = null;

    const globalDefaultFolderLabel =
      (typeof window !== 'undefined' && window.DEFAULT_SCENE_FOLDER) || 'Reste';
    this.UNSORTED_FOLDER_KEY = '__unsorted__';
    this.UNSORTED_FOLDER_LABEL = globalDefaultFolderLabel;
    this.DEFAULT_FOLDER_NAME = this.UNSORTED_FOLDER_KEY;
    this.sceneOrder = [];
    this.multiSelectedScenes = new Set();
    this.multiSelectionMode = false;
    this.primarySceneId = null;
    this.lastSceneClickedId = null;
    
    // Détection de l'environnement (touch vs souris)
    this.isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }

  validateScenesTab(tabName) {
    if (!tabName) {
      return null;
    }
    const normalized = String(tabName).toLowerCase();
    return this.ALLOWED_TABS.includes(normalized) ? normalized : null;
  }

  getStoredActiveTab() {
    try {
      if (typeof localStorage === 'undefined') {
        return null;
      }
      const stored = localStorage.getItem(this.SCENES_TAB_STORAGE_KEY);
      return this.validateScenesTab(stored);
    } catch (err) {
      console.warn('Impossible de lire le sous-onglet Scenes depuis localStorage:', err);
      return null;
    }
  }

  saveActiveScenesTab(tabName) {
    const valid = this.validateScenesTab(tabName);
    if (!valid) {
      return;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.SCENES_TAB_STORAGE_KEY, valid);
      }
    } catch (err) {
      console.warn('Impossible d\'enregistrer le sous-onglet Scenes dans localStorage:', err);
    }
  }

  setPreferredTab(tabName) {
    const valid = this.validateScenesTab(tabName);
    if (!valid) {
      return;
    }
    this.currentTab = valid;
    if (this.store) {
      this.store.activeScenesTab = valid;
    }
    this.saveActiveScenesTab(valid);
  }
  
  /**
   * Extraire les coordonnées d'un événement (mouse ou touch)
   */
  getEventCoords(e) {
    if (e.touches && e.touches.length > 0) {
      return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
    return { x: e.clientX, y: e.clientY };
  }
  
  /**
   * Ajouter des écouteurs d'événements unifiés (mouse + touch)
   */
  addPointerListeners(element, onStart, onMove, onEnd) {
    if (this.isTouchDevice) {
      // Sur tactile : utiliser touch events
      if (onStart) element.addEventListener('touchstart', onStart, { passive: false });
      if (onMove) document.addEventListener('touchmove', onMove, { passive: false });
      if (onEnd) document.addEventListener('touchend', onEnd);
    } else {
      // Sur desktop : utiliser mouse events
      if (onStart) element.addEventListener('mousedown', onStart);
      if (onMove) document.addEventListener('mousemove', onMove);
      if (onEnd) document.addEventListener('mouseup', onEnd);
    }
  }
  
  /**
   * Retirer des écouteurs d'événements unifiés
   */
  removePointerListeners(onMove, onEnd) {
    if (this.isTouchDevice) {
      if (onMove) document.removeEventListener('touchmove', onMove);
      if (onEnd) document.removeEventListener('touchend', onEnd);
    } else {
      if (onMove) document.removeEventListener('mousemove', onMove);
      if (onEnd) document.removeEventListener('mouseup', onEnd);
    }
  }

  /**
   * Récupérer l'API (une fois initialisée par app.js)
   */
  getApi() {
    if (window && window.dmxApp && window.dmxApp.api) {
      return window.dmxApp.api;
    }
    if (this._api) {
      return this._api;
    }
    if (window && window.api) {
      return window.api;
    }
    return null;
  }
  
  debouncedSaveCustomDesks() {
    if (this.saveCustomDesksDebounce) {
      clearTimeout(this.saveCustomDesksDebounce);
    }
    this.saveCustomDesksDebounce = setTimeout(async () => {
      const api = this.getApi();
      if (api && api.saveCustomDesks) {
        debug.info('💾 Sauvegarde (debounced) des custom desks...');
        await api.saveCustomDesks();
      }
    }, 1000);
  }

  /**
   * Récupérer le ScenesManager
   */
  getScenesManager() {
    if (window && window.dmxApp && window.dmxApp.scenesManager) {
      return window.dmxApp.scenesManager;
    }
    if (this.app && this.app.scenesManager) {
      return this.app.scenesManager;
    }
    return null;
  }

  buildScenesPayload(includeFolders = true) {
    const payload = {
      version: '1.0',
      scenes: (this.store && Array.isArray(this.store.scenes)) ? this.store.scenes : []
    };
    if (includeFolders) {
      payload.sceneFolders = this.store?.sceneFolders || { folders: [], order: [] };
    }
    return JSON.stringify(payload);
  }

  async persistScenes({ includeFolders = true } = {}) {
    const scenesManager = this.getScenesManager();
    const payload = this.buildScenesPayload(includeFolders);
    try {
      if (scenesManager?.api?.saveScenesChunked) {
        await scenesManager.api.saveScenesChunked(payload);
      } else if (scenesManager?.api?.saveScenes) {
        await scenesManager.api.saveScenes();
      } else {
        const api = this.getApi();
        if (api?.saveScenesChunked) {
          await api.saveScenesChunked(payload);
        } else if (api?.saveScenes) {
          await api.saveScenes();
        }
      }
    } catch (err) {
      console.error('Erreur lors de la sauvegarde des scènes:', err);
    }
  }

  /**
   * Initialiser la page SCENES
   */
  init() {
    debug.info('📄 ScenesPageManager: Initialisation');
    const initialTab = this.validateScenesTab(this.currentTab) || 'desks';
    this.switchTab(initialTab);
  }

  /**
   * Changer d'onglet
   */
  switchTab(tabName) {
    const previousTab = this.currentTab;
    const targetTab = this.validateScenesTab(tabName) || 'desks';
    
    // SCENE ISOLATION : Gérer sauvegarde/restauration de l'état DMX
    const api = this.getApi();
    
    // Si on quitte l'onglet 'scenes' en mode Scene Isolation : restaurer l'état
    if (previousTab === 'scenes' && targetTab !== 'scenes' && this.store.scenePreviewMode === 'sceneIsolation') {
      if (api && api.restoreDmxStateBeforeIsolation) {
        api.restoreDmxStateBeforeIsolation();
      }
    }
    
    this.currentTab = targetTab;
    if (this.store) {
      this.store.activeScenesTab = targetTab;
    }
    this.saveActiveScenesTab(targetTab);
    this.selectedItem = null;
    this.multiSelectedScenes.clear();
    this.multiSelectionMode = false;
    this.primarySceneId = null;
    this.lastSceneClickedId = null;

    // Mettre à jour les boutons d'onglets
    document.querySelectorAll('.scenes-tab').forEach(btn => {
      btn.classList.remove('active');
    });
    const tabButton = document.getElementById(`scenes-tab-${targetTab}`);
    if (tabButton) {
      tabButton.classList.add('active');
    }
    
    // Mettre à jour le titre du selector
    const selectorTitle = document.getElementById('scenes-selector-title');
    if (selectorTitle) {
      const titles = {
        'desks': 'DESKS',
        'scenes': 'SCENES',
        'sequences': 'SEQUENCES'
      };
      selectorTitle.textContent = titles[targetTab] || targetTab.toUpperCase();
    }

    // Mettre à jour la liste de sélection
    this.renderSelector();

    // Vider la zone d'édition
    this.renderEditor();
    
    // SCENE ISOLATION : Si on entre dans l'onglet 'scenes' en mode Scene Isolation : sauvegarder l'état
    if (targetTab === 'scenes' && previousTab !== 'scenes' && this.store.scenePreviewMode === 'sceneIsolation') {
      if (api && api.saveDmxStateBeforeIsolation) {
        api.saveDmxStateBeforeIsolation();
      }
    }
  }

  /**
   * Rendre la liste de sélection (gauche)
   */
  renderSelector() {
    const container = document.getElementById('scenes-selector-content');
    if (!container) {
      return;
    }
    container.innerHTML = '';

    if (this.currentTab === 'desks') {
      this.renderDesksSelector(container);
    } else if (this.currentTab === 'scenes') {
      this.renderScenesSelector(container);
    } else if (this.currentTab === 'sequences') {
      this.renderSequencesSelector(container);
    }

    this.updateSelectorHighlight();
  }

  /**
   * Rendre la liste des desks & sets
   */
  renderDesksSelector(container) {
    const createDeskItem = (id, label, background) => {
      const item = document.createElement('div');
      item.className = 'scenes-selector-item';
      item.dataset.type = 'desk';
      item.dataset.id = String(id);
      item.innerHTML = `
        <div class="scenes-selector-item-color" style="background: ${background};"></div>
        <div class="scenes-selector-item-name">${label}</div>
      `;
      item.onclick = (e) => this.selectItem('desk', id, e.currentTarget);
      container.appendChild(item);
    };

    createDeskItem(1, 'DESK 1', 'linear-gradient(135deg, #667eea, #764ba2)');
    createDeskItem(2, 'DESK 2', 'linear-gradient(135deg, #fbbf24, #f59e0b)');

    // Custom Desks
    const createCustomDeskItem = (id, label, background) => {
      const item = document.createElement('div');
      item.className = 'scenes-selector-item';
      item.dataset.type = 'custom';
      item.dataset.id = id;
      const desk = this.store.customDesks.find(d => d.id === id);
      const elementsCount = desk ? (desk.elements?.length || 0) : 0;
      item.innerHTML = `
        <div class="scenes-selector-item-color" style="background: ${background};"></div>
        <div class="scenes-selector-item-name">${label}</div>
        <div class="scenes-selector-item-info">${elementsCount} élément(s)</div>
      `;
      item.onclick = (e) => this.selectItem('custom', id, e.currentTarget);
      container.appendChild(item);
    };

    createCustomDeskItem('custom1', 'CUSTOM 1', 'linear-gradient(135deg, #10b981, #059669)');
    createCustomDeskItem('custom2', 'CUSTOM 2', 'linear-gradient(135deg, #8b5cf6, #7c3aed)');
    createCustomDeskItem('custom3', 'CUSTOM 3', 'linear-gradient(135deg, #ec4899, #db2777)');

    // Desk Edit (base set)
    let baseSet = this.getBaseSet();
    if (!baseSet && this.app?.setsManager?.ensureBaseSet) {
      const created = this.app.setsManager.ensureBaseSet();
      if (created) {
        baseSet = this.getBaseSet();
      }
    }
    if (baseSet) {
      const editItem = document.createElement('div');
      editItem.className = 'scenes-selector-item';
      editItem.dataset.type = 'set';
      editItem.dataset.id = String(baseSet.id);
      const color = baseSet.color || '#2f3d7a';
      const itemsCount = Array.isArray(baseSet.items) ? baseSet.items.length : 0;
      editItem.innerHTML = `
        <div class="scenes-selector-item-color" style="background: ${color};"></div>
        <div class="scenes-selector-item-name">DESK EDIT</div>
        <div class="scenes-selector-item-info">${itemsCount} élément(s)</div>
      `;
      editItem.onclick = (e) => this.selectItem('set', baseSet.id, e.currentTarget);
      container.appendChild(editItem);
    }

    // Sets
    const sets = (this.store.sets || []).filter(set => {
      if (!set) return false;
      if (baseSet && String(set.id) === String(baseSet.id)) return false;
      return true;
    });

    sets.forEach(set => {
      const setItem = document.createElement('div');
      setItem.className = 'scenes-selector-item';
      setItem.dataset.type = 'set';
      setItem.dataset.id = String(set.id);
      const color = set.color || '#3a3a3a';
      const itemsCount = Array.isArray(set.items) ? set.items.length : 0;
      setItem.innerHTML = `
        <div class="scenes-selector-item-color" style="background: ${color};"></div>
        <div class="scenes-selector-item-name">${set.name || 'Set'}</div>
        <div class="scenes-selector-item-info">${itemsCount} élément(s)</div>
      `;
      setItem.onclick = (e) => this.selectItem('set', set.id, e.currentTarget);
      // Clic droit pour supprimer un set (uniquement SETs, pas DESK/Custom/Base)
      setItem.oncontextmenu = async (e) => {
        e.preventDefault();
        if (this.store.mode !== 'EDIT') return;
        const baseSet = this.getBaseSet();
        if (baseSet && String(set.id) === String(baseSet.id)) return;
        const ok = confirm(`Supprimer le set "${set.name}" ? Cette action retirera aussi ses références dans les autres sets et custom desks.`);
        if (!ok) return;
        await this.deleteSetById(String(set.id));
        this.renderSelector();
        if (typeof window.renderScenes === 'function') window.renderScenes();
        if (window.dmxApp?.customDesksManager?.renderLiveDesk) {
          window.dmxApp.customDesksManager.renderLiveDesk();
        }
      };
      container.appendChild(setItem);
    });

    // Bouton "+" pour créer un nouveau set (uniquement en mode EDIT)
    if (this.store.mode === 'EDIT') {
      const addSetBtn = document.createElement('div');
      addSetBtn.className = 'scenes-selector-item scenes-selector-item-add';
      addSetBtn.innerHTML = `
        <div class="scenes-selector-item-add-icon">+</div>
        <div class="scenes-selector-item-name">Nouveau Set</div>
      `;
      addSetBtn.onclick = (e) => {
        e.stopPropagation();
        if (window.dmxApp?.setsManager?.showCreateModal) {
          window.dmxApp.setsManager.showCreateModal();
        }
      };
      container.appendChild(addSetBtn);
    }
  }

  /**
   * Rendre la liste des scènes avec dossiers (accordéon)
   */
  renderScenesSelector(container) {
    // Vérifier que le store est disponible
    if (!this.store) {
      console.error('❌ ScenesPageManager: store non disponible');
      container.innerHTML = '<div class="scenes-editor-empty"><span>Erreur: Store non disponible</span></div>';
      return;
    }
    
    const scenes = this.store.scenes || [];
    
    if (scenes.length === 0 && this.store.mode !== 'EDIT') {
      container.innerHTML = '<div class="scenes-editor-empty"><span>Aucune scène disponible</span></div>';
      return;
    }

    // Grouper les scènes par dossier
    const { grouped, folderOrder } = this.groupScenesByFolder(scenes);

    this.sceneOrder = [];
    this.lastFolderOrder = folderOrder.slice();

    // Rendre les dossiers (dans l'ordre défini)
    folderOrder.forEach(folderName => {
      const folderScenes = grouped[folderName] || [];
      const isOpen = this.getFolderState(folderName);
      const displayName = this.getFolderDisplayName(folderName);

      // Ligne de dossier (header)
      const folderHeader = document.createElement('div');
      folderHeader.className = `scenes-folder-header ${isOpen ? 'open' : ''}`;
      folderHeader.dataset.folder = folderName;
      folderHeader.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleFolder(folderName);
      });
      folderHeader.addEventListener('dblclick', (e) => {
        this.handleFolderRenameDoubleClick(e, folderName);
      });
      folderHeader.addEventListener('contextmenu', (e) => this.handleFolderContextMenu(e, folderName));
      folderHeader.innerHTML = `
        <div class="scenes-folder-icon"></div>
        <div class="scenes-folder-name">${displayName}</div>
        <div class="scenes-folder-count">${folderScenes.length}</div>
      `;
      this.attachFolderDragHandlers(folderHeader, folderName);
      container.appendChild(folderHeader);

      // Contenu du dossier (scènes)
      const folderContent = document.createElement('div');
      folderContent.className = `scenes-folder-content ${isOpen ? 'open' : ''}`;
      folderContent.dataset.folder = folderName;
      this.attachFolderSceneDropHandlers(folderContent, folderName);
      
      folderScenes.forEach(scene => {
      const sceneItem = document.createElement('div');
        sceneItem.className = 'scenes-selector-item scenes-selector-item-in-folder';
      sceneItem.dataset.type = 'scene';
      sceneItem.dataset.id = String(scene.id);
        sceneItem.dataset.folder = folderName;
      
      // Badge pour les scènes editables (locked === false)
      const editableBadge = scene.locked === false ? '<div class="scene-editable-badge" title="Scène éditable (non verrouillée)"></div>' : '';
      
      sceneItem.innerHTML = `
        <div class="scenes-selector-item-color" style="background: ${scene.color};"></div>
        <div class="scenes-selector-item-name">${scene.name}</div>
        ${editableBadge}
      `;
        sceneItem.onclick = (e) => {
          e.stopPropagation();
          this.handleSceneClick(e, scene, sceneItem);
        };
        // Clic droit pour suppression (support multi-sélection)
        sceneItem.oncontextmenu = async (e) => {
          e.preventDefault();
          if (this.store.mode !== 'EDIT') return;
          const clickedId = String(scene.id);
          const ids = new Set();
          if (this.multiSelectedScenes && this.multiSelectedScenes.size > 0) {
            this.multiSelectedScenes.forEach(id => ids.add(String(id)));
          } else {
            ids.add(clickedId);
          }
          const count = ids.size;
          const ok = confirm(count > 1
            ? `Supprimer ${count} scène(s) sélectionnée(s) ? Elles seront aussi retirées des sets, séquences et custom desks.`
            : `Supprimer la scène "${scene.name}" ? Elle sera aussi retirée des sets, séquences et custom desks.`);
          if (!ok) return;
          await this.deleteScenesByIds(Array.from(ids));
          this.renderSelector();
          if (typeof window.renderScenes === 'function') window.renderScenes();
          if (window.dmxApp?.customDesksManager?.renderLiveDesk) {
            window.dmxApp.customDesksManager.renderLiveDesk();
          }
        };
        this.attachSceneDragHandlers(sceneItem, scene);
        folderContent.appendChild(sceneItem);
        this.sceneOrder.push({ id: String(scene.id), folder: folderName });
      });

      container.appendChild(folderContent);
    });

    // Bouton "+" pour créer un nouveau dossier (uniquement en mode EDIT)
    if (this.store.mode === 'EDIT') {
      const createFolderBtn = document.createElement('div');
      createFolderBtn.className = 'scenes-selector-item scenes-selector-item-add scenes-selector-item-add-folder';
      createFolderBtn.innerHTML = `
        <div class="scenes-selector-item-add-icon">+</div>
        <div class="scenes-selector-item-name">Nouveau dossier</div>
      `;
      createFolderBtn.onclick = (e) => {
        e.stopPropagation();
        this.createFolder();
      };
      container.appendChild(createFolderBtn);
    }

    // Bouton "+" pour créer une nouvelle scène (uniquement en mode EDIT)
    if (this.store.mode === 'EDIT') {
      const addSceneBtn = document.createElement('div');
      addSceneBtn.className = 'scenes-selector-item scenes-selector-item-add';
      addSceneBtn.innerHTML = `
        <div class="scenes-selector-item-add-icon">+</div>
        <div class="scenes-selector-item-name">Nouvelle Scène</div>
      `;
      addSceneBtn.onclick = (e) => {
        e.stopPropagation();
        if (window.dmxApp?.scenesManager?.showCreateSceneModal) {
          window.dmxApp.scenesManager.showCreateSceneModal();
        }
      };
      container.appendChild(addSceneBtn);
    }

    // Mettre à jour le highlight de sélection
    this.updateSelectorHighlight();
  }

  attachSceneDragHandlers(element, scene) {
    if (this.store.mode !== 'EDIT') {
      return;
    }
    element.draggable = true;
    element.addEventListener('dragstart', (e) => {
      const sceneId = String(scene.id);
      let sceneIds = [];
      if (this.multiSelectedScenes.size > 0) {
        if (this.multiSelectedScenes.has(sceneId)) {
          sceneIds = Array.from(this.multiSelectedScenes);
        } else {
          sceneIds = [sceneId];
        }
      } else {
        sceneIds = [sceneId];
      }
      this.dragContext = { type: 'scene', sceneIds };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('application/json', JSON.stringify({ type: 'scene', sceneIds }));
      element.classList.add('dragging');
    });
    element.addEventListener('dragend', () => {
      element.classList.remove('dragging');
      this.dragContext = null;
      this.clearDragHighlights();
    });
  }

  attachFolderSceneDropHandlers(container, folderName) {
    if (this.store.mode !== 'EDIT') {
      return;
    }
    container.addEventListener('dragover', (e) => {
      if (this.dragContext?.type === 'scene') {
        e.preventDefault();
        container.classList.add('drag-over');
        e.dataTransfer.dropEffect = 'move';
      }
    });
    container.addEventListener('dragleave', () => {
      container.classList.remove('drag-over');
    });
    container.addEventListener('drop', async (e) => {
      if (this.dragContext?.type === 'scene') {
        e.preventDefault();
        container.classList.remove('drag-over');
        const sceneIds = Array.isArray(this.dragContext.sceneIds)
          ? this.dragContext.sceneIds
          : (this.dragContext.sceneId ? [this.dragContext.sceneId] : []);
        if (sceneIds.length > 0) {
          await this.assignScenesToFolder(sceneIds, folderName);
        }
      }
      this.dragContext = null;
      this.clearDragHighlights();
    });
  }

  attachFolderDragHandlers(header, folderName) {
    if (this.store.mode !== 'EDIT') {
      return;
    }
    if (folderName !== this.DEFAULT_FOLDER_NAME) {
      header.draggable = true;
      header.addEventListener('dragstart', (e) => {
        this.dragContext = { type: 'folder', folderName };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('application/json', JSON.stringify({ type: 'folder', folderName }));
        header.classList.add('dragging');
      });
      header.addEventListener('dragend', () => {
        header.classList.remove('dragging');
        this.dragContext = null;
        this.clearDragHighlights();
      });
    } else {
      header.draggable = false;
    }
    header.addEventListener('dragover', (e) => {
      if (!this.dragContext) return;
      if (this.dragContext.type === 'scene' || (this.dragContext.type === 'folder' && this.dragContext.folderName !== folderName)) {
        e.preventDefault();
        header.classList.add('drag-over');
        e.dataTransfer.dropEffect = 'move';
      }
    });
    header.addEventListener('dragleave', () => {
      header.classList.remove('drag-over');
    });
    header.addEventListener('drop', async (e) => {
      if (!this.dragContext) return;
      e.preventDefault();
      header.classList.remove('drag-over');
      if (this.dragContext.type === 'scene') {
        const sceneIds = Array.isArray(this.dragContext.sceneIds)
          ? this.dragContext.sceneIds
          : (this.dragContext.sceneId ? [this.dragContext.sceneId] : []);
        if (sceneIds.length > 0) {
          await this.assignScenesToFolder(sceneIds, folderName);
        }
      } else if (
        this.dragContext.type === 'folder' &&
        this.dragContext.folderName !== folderName &&
        folderName !== this.DEFAULT_FOLDER_NAME
      ) {
        this.reorderFolders(this.dragContext.folderName, folderName);
      }
      this.dragContext = null;
      this.clearDragHighlights();
    });
  }

  clearDragHighlights() {
    document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
  }

  async assignScenesToFolder(sceneIds, folderName) {
    const ids = Array.isArray(sceneIds) ? sceneIds : [sceneIds];
    if (!ids.length) {
      return;
    }

    const normalizedFolder = this.normalizeFolderName(folderName);
    const scenes = (this.store && this.store.scenes) || (window && window.store && window.store.scenes) || [];
    let hasChanges = false;

    ids.forEach(id => {
      const scene = scenes.find(s => String(s.id) === String(id));
      if (!scene) {
        console.warn('Scene non trouvée pour déplacement:', id);
        return;
      }
      const currentFolder = this.normalizeFolderName(scene.folder);
      if (currentFolder === normalizedFolder) {
        return;
      }
      scene.folder = normalizedFolder;
      hasChanges = true;
    });

    if (!hasChanges) {
      return;
    }

    await this.persistScenes({ includeFolders: true });

    if (normalizedFolder !== this.DEFAULT_FOLDER_NAME) {
      const order = this.loadFolderOrder();
      if (!order.includes(normalizedFolder)) {
        order.push(normalizedFolder);
        this.saveFolderOrder(order);
      }
    }

    const scenesManager = this.getScenesManager();
    if (scenesManager?.updateFolderDatalist) {
      scenesManager.updateFolderDatalist();
    }
    if (scenesManager?.updateEditFolderDatalist) {
      scenesManager.updateEditFolderDatalist();
    }

    if (window.renderScenes) {
      window.renderScenes();
    }
    if (window.dmxApp?.renderFixtures) {
      window.dmxApp.renderFixtures();
    }

    this.multiSelectedScenes = new Set(ids.map(id => String(id)));
    if (this.primarySceneId) {
      this.multiSelectedScenes.add(this.primarySceneId);
    }
    this.multiSelectionMode = this.multiSelectedScenes.size > 1;

    this.renderSelector();
  }

  reorderFolders(sourceFolder, targetFolder) {
    if (!this.lastFolderOrder) {
      return;
    }
    const order = this.lastFolderOrder.slice();
    const sourceIndex = order.indexOf(sourceFolder);
    const targetIndex = order.indexOf(targetFolder);
    if (sourceIndex === -1 || targetIndex === -1) {
      return;
    }
    order.splice(sourceIndex, 1);
    const insertIndex = order.indexOf(targetFolder);
    order.splice(insertIndex, 0, sourceFolder);
    this.saveFolderOrder(order);
    this.renderSelector();
  }

  /**
   * Grouper les scènes par dossier
   */
  groupScenesByFolder(scenes) {
    const grouped = {};
    const defaultFolder = this.DEFAULT_FOLDER_NAME;

    scenes.forEach(scene => {
      const folderName = this.normalizeFolderName(scene.folder);
      if (!grouped[folderName]) {
        grouped[folderName] = [];
      }
      grouped[folderName].push(scene);
    });

    // Inclure les dossiers vides explicitement créés (synchronisés avec ESP32)
    if (this.store.sceneFolders && Array.isArray(this.store.sceneFolders.folders)) {
      this.store.sceneFolders.folders.forEach(folderName => {
        const normalized = this.normalizeFolderName(folderName);
        if (!grouped[normalized]) {
          grouped[normalized] = [];
        }
      });
    }

    if (!grouped[defaultFolder]) {
      grouped[defaultFolder] = [];
    }

    const folderNames = Object.keys(grouped);
    const savedOrder = this.loadFolderOrder();
    const folderOrder = [];

    // Ajouter les dossiers sauvegardés (hors dossier par défaut)
    savedOrder.forEach(name => {
      const normalized = this.normalizeFolderName(name);
      if (
        normalized !== defaultFolder &&
        folderNames.includes(normalized) &&
        !folderOrder.includes(normalized)
      ) {
        folderOrder.push(normalized);
      }
    });

    // Ajouter les dossiers restants (hors dossier par défaut) par ordre alphabétique
    folderNames
      .filter(name => name !== defaultFolder && !folderOrder.includes(name))
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
      .forEach(name => folderOrder.push(name));

    // Dossier par défaut à la fin
    if (folderNames.includes(defaultFolder)) {
      folderOrder.push(defaultFolder);
    }

    return { grouped, folderOrder };
  }

  normalizeFolderName(name) {
    if (name === null || name === undefined) {
      return this.DEFAULT_FOLDER_NAME;
    }
    const trimmed = String(name).trim();
    if (trimmed.length === 0) {
      return this.DEFAULT_FOLDER_NAME;
    }
    const lower = trimmed.toLowerCase();
    const aliases = [
      this.UNSORTED_FOLDER_LABEL.toLowerCase(),
      'sans dossier',
      'reste',
      'unsorted'
    ];
    if (aliases.includes(lower)) {
      return this.DEFAULT_FOLDER_NAME;
    }
    if (trimmed === this.DEFAULT_FOLDER_NAME) {
      return this.DEFAULT_FOLDER_NAME;
    }
    if (trimmed === '__unsorted__') {
      return this.DEFAULT_FOLDER_NAME;
    }
    return trimmed;
  }

  getFolderDisplayName(name) {
    return name === this.DEFAULT_FOLDER_NAME ? this.UNSORTED_FOLDER_LABEL : name;
  }

  handleFolderContextMenu(event, folderName) {
    if (this.store.mode !== 'EDIT') {
      return;
    }
    event.preventDefault();
    const normalized = this.normalizeFolderName(folderName);
    if (normalized === this.DEFAULT_FOLDER_NAME) {
      alert(`Le dossier "${this.UNSORTED_FOLDER_LABEL}" ne peut pas être supprimé.`);
      return;
    }

    const confirmDelete = confirm(
      `Supprimer le dossier "${this.getFolderDisplayName(folderName)}" ?\nToutes ses scènes seront déplacées dans "${this.UNSORTED_FOLDER_LABEL}".`
    );
    if (!confirmDelete) {
      return;
    }
    this.deleteFolder(normalized);
  }

  handleFolderRenameDoubleClick(event, folderName) {
    if (this.store?.mode !== 'EDIT') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.promptRenameFolder(folderName);
  }

  folderExists(normalizedName, exclude = null) {
    const target = this.normalizeFolderName(normalizedName);
    if (!target || target === exclude) {
      return false;
    }
    const targetLower = target.toLowerCase();
    const scenes = (this.store && this.store.scenes) || [];
    const { grouped } = this.groupScenesByFolder(scenes);
    return Object.keys(grouped).some(name => name.toLowerCase() === targetLower);
  }

  async promptRenameFolder(folderName) {
    const normalized = this.normalizeFolderName(folderName);
    if (normalized === this.DEFAULT_FOLDER_NAME) {
      alert(`Le dossier "${this.UNSORTED_FOLDER_LABEL}" ne peut pas être renommé.`);
      return;
    }

    const currentLabel = this.getFolderDisplayName(folderName);
    const userInput = prompt(`Renommer le dossier "${currentLabel}"`, currentLabel);
    if (userInput === null) {
      return;
    }

    const trimmed = userInput.trim();
    if (trimmed.length === 0) {
      return;
    }

    const normalizedNew = this.normalizeFolderName(trimmed);
    if (normalizedNew === this.DEFAULT_FOLDER_NAME) {
      alert(`Impossible d'utiliser "${this.UNSORTED_FOLDER_LABEL}" comme nom de dossier.`);
      return;
    }

    if (normalizedNew !== normalized && this.folderExists(normalizedNew)) {
      alert('Un dossier portant ce nom existe déjà.');
      return;
    }

    await this.performFolderRename(normalized, trimmed);
  }

  async performFolderRename(oldNormalizedName, newFolderLabel) {
    const newNormalized = this.normalizeFolderName(newFolderLabel);
    const oldNormalizedKey = oldNormalizedName.toLowerCase();
    const newNormalizedKey = newNormalized.toLowerCase();
    const scenes = (this.store && Array.isArray(this.store.scenes)) ? this.store.scenes : [];

    scenes.forEach(scene => {
      if (this.normalizeFolderName(scene.folder) === oldNormalizedName) {
        if (scene.folder !== newFolderLabel) {
          scene.folder = newFolderLabel;
        }
      }
    });

    if (!this.store.sceneFolders) {
      this.store.sceneFolders = { folders: [], order: [] };
    }

    const replaceInList = (list, normalizeOnly = false) => {
      if (!Array.isArray(list)) {
        return list;
      }
      const result = [];
      const seen = new Set();
      list.forEach(item => {
        const normalizedItem = this.normalizeFolderName(item);
        const normalizedKey = normalizedItem.toLowerCase();
        if (normalizedKey === oldNormalizedKey) {
          if (!seen.has(newNormalizedKey)) {
            result.push(normalizeOnly ? newNormalized : newFolderLabel);
            seen.add(newNormalizedKey);
          }
        } else if (!seen.has(normalizedKey)) {
          result.push(normalizeOnly ? normalizedItem : item);
          seen.add(normalizedKey);
        }
      });
      if (!seen.has(newNormalizedKey)) {
        result.push(normalizeOnly ? newNormalized : newFolderLabel);
      }
      return result;
    };

    this.store.sceneFolders.folders = replaceInList(this.store.sceneFolders.folders);
    const currentOrder = this.loadFolderOrder();
    const updatedOrder = replaceInList(currentOrder, true);
    this.saveFolderOrder(updatedOrder);

    try {
      if (typeof localStorage !== 'undefined') {
        const oldKey = `scenes_folder_${oldNormalizedName}`;
        const newKey = `scenes_folder_${newNormalized}`;
        const savedState = localStorage.getItem(oldKey);
        if (savedState !== null) {
          localStorage.setItem(newKey, savedState);
          localStorage.removeItem(oldKey);
        } else {
          localStorage.setItem(newKey, 'true');
        }
      }
    } catch (err) {
      console.warn('Impossible de mettre à jour l\'état du dossier renommé dans localStorage:', err);
    }

    const scenesManager = this.getScenesManager();
    if (scenesManager?.updateFolderDatalist) {
      scenesManager.updateFolderDatalist();
    }
    if (scenesManager?.updateEditFolderDatalist) {
      scenesManager.updateEditFolderDatalist();
    }

    // Sauvegarder les changements (scènes + métadonnées de dossiers)
    await this.persistScenes({ includeFolders: true });

    this.renderSelector();
  }

  async deleteFolder(folderName) {
    const normalized = this.normalizeFolderName(folderName);
    if (normalized === this.DEFAULT_FOLDER_NAME) {
      return;
    }

    const scenes = (this.store && this.store.scenes) || [];
    const scenesToMove = scenes
      .filter(scene => this.normalizeFolderName(scene.folder) === normalized)
      .map(scene => String(scene.id));

    // Supprimer le dossier de la liste des dossiers explicites (synchronisé avec ESP32)
    if (this.store.sceneFolders && Array.isArray(this.store.sceneFolders.folders)) {
      this.store.sceneFolders.folders = this.store.sceneFolders.folders.filter(
        f => this.normalizeFolderName(f) !== normalized
      );
    }

    // Nettoyer les états UI locaux
    localStorage.removeItem(`scenes_folder_${folderName}`);
    const currentOrder = this.loadFolderOrder().filter(name => this.normalizeFolderName(name) !== normalized);
    this.saveFolderOrder(currentOrder);
    
    debug.info('📁 Dossier supprimé:', normalized);

    if (scenesToMove.length > 0) {
      await this.assignScenesToFolder(scenesToMove, this.DEFAULT_FOLDER_NAME);
    } else {
      const scenesManager = this.getScenesManager();
      if (scenesManager?.updateFolderDatalist) {
        scenesManager.updateFolderDatalist();
      }
      if (scenesManager?.updateEditFolderDatalist) {
        scenesManager.updateEditFolderDatalist();
      }
      this.renderSelector();
    }
  }

  /**
   * Obtenir l'état ouvert/fermé d'un dossier (depuis localStorage)
   */
  getFolderState(folderName) {
    const key = `scenes_folder_${folderName}`;
    const saved = localStorage.getItem(key);
    // Par défaut, ouvrir les dossiers
    return saved !== null ? saved === 'true' : true;
  }

  /**
   * Toggle l'état d'un dossier
   */
  toggleFolder(folderName) {
    const key = `scenes_folder_${folderName}`;
    const currentState = this.getFolderState(folderName);
    localStorage.setItem(key, String(!currentState));
    this.renderSelector();
  }

  loadFolderOrder() {
    // Utiliser le store global (synchronisé avec ESP32)
    if (this.store && Array.isArray(this.store.sceneFolders?.order)) {
      return this.store.sceneFolders.order;
    }
    return [];
  }

  saveFolderOrder(order) {
    try {
      if (!this.store) return;
      
      const normalized = Array.isArray(order)
        ? order.map(name => this.normalizeFolderName(name)).filter(Boolean)
        : [];
      
      if (!this.store.sceneFolders) {
        this.store.sceneFolders = { folders: [], order: [] };
      }
      
      this.store.sceneFolders.order = normalized;
      debug.verbose('📁 Ordre des dossiers sauvegardé dans store:', normalized);
    } catch (err) {
      console.warn('Impossible d\'enregistrer l\'ordre des dossiers:', err);
    }
  }

  /**
   * Créer un nouveau dossier
   */
  createFolder() {
    // Créer un modal simple pour la saisie du nom
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.7); z-index: 10000; display: flex; align-items: center; justify-content: center;';
    
    const modalContent = document.createElement('div');
    modalContent.style.cssText = 'background: #1a1a1a; padding: 24px; border-radius: 8px; min-width: 300px; max-width: 90%;';
    
    const title = document.createElement('h2');
    title.textContent = 'Nouveau dossier';
    title.style.cssText = 'margin: 0 0 16px 0; color: #fff; font-size: 18px;';
    
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Nom du dossier';
    input.style.cssText = 'width: 100%; padding: 10px; background: #222; border: 1px solid #444; color: #fff; border-radius: 4px; font-size: 14px; box-sizing: border-box; margin-bottom: 16px;';
    input.autofocus = true;
    
    const buttonContainer = document.createElement('div');
    buttonContainer.style.cssText = 'display: flex; gap: 10px; justify-content: flex-end;';
    
    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = 'Annuler';
    cancelBtn.style.cssText = 'padding: 8px 16px; background: #333; color: #fff; border: 1px solid #555; border-radius: 4px; cursor: pointer;';
    cancelBtn.onclick = () => {
      document.body.removeChild(modal);
    };
    
    const createBtn = document.createElement('button');
    createBtn.textContent = 'Créer';
    createBtn.style.cssText = 'padding: 8px 16px; background: #667eea; color: #fff; border: none; border-radius: 4px; cursor: pointer;';
    
    const handleCreate = () => {
      const folderNameRaw = input.value.trim();
      if (!folderNameRaw) {
        return;
      }
      
      // Vérifier si le dossier existe déjà
      const normalized = this.normalizeFolderName(folderNameRaw);
      if (normalized === this.DEFAULT_FOLDER_NAME) {
        alert(`Le dossier "${this.UNSORTED_FOLDER_LABEL}" existe déjà.`);
        return;
      }
      const { grouped } = this.groupScenesByFolder(this.store.scenes || []);
      if (grouped[normalized]) {
        alert('Ce dossier existe déjà !');
        return;
      }
      
      // Ajouter le dossier à la liste des dossiers explicites (synchronisé avec ESP32)
      if (!this.store.sceneFolders) {
        this.store.sceneFolders = { folders: [], order: [] };
      }
      if (!this.store.sceneFolders.folders.includes(normalized)) {
        this.store.sceneFolders.folders.push(normalized);
      }
      
      // Ouvrir le nouveau dossier par défaut (état UI local)
      const key = `scenes_folder_${normalized}`;
      localStorage.setItem(key, 'true');
      
      // Ajouter à l'ordre si pas déjà présent
      const order = this.loadFolderOrder();
      if (!order.includes(normalized)) {
        order.push(normalized);
        this.saveFolderOrder(order);
      }
      
      debug.info('📁 Dossier créé:', normalized);
      
      // Déplacer automatiquement les scènes sélectionnées dans le nouveau dossier
      try {
        const selectedIds = new Set();
        if (this.multiSelectedScenes && this.multiSelectedScenes.size > 0) {
          this.multiSelectedScenes.forEach(id => selectedIds.add(String(id)));
        } else if (this.selectedScene && this.selectedScene.id) {
          selectedIds.add(String(this.selectedScene.id));
        }
        if (selectedIds.size > 0) {
          (this.store.scenes || []).forEach(sc => {
            if (selectedIds.has(String(sc.id))) {
              sc.folder = normalized;
            }
          });
          if (this.app?.api?.saveScenes) {
            this.app.api.saveScenes();
          }
        }
      } catch (e) {
        console.warn('Impossible de déplacer les scènes sélectionnées dans le nouveau dossier:', e);
      }
      
      // Fermer le modal
      document.body.removeChild(modal);

      const scenesManager = this.getScenesManager();
      if (scenesManager?.updateFolderDatalist) {
        scenesManager.updateFolderDatalist();
      }
      if (scenesManager?.updateEditFolderDatalist) {
        scenesManager.updateEditFolderDatalist();
      }
      
      // Rafraîchir l'affichage
      this.renderSelector();
    };
    
    createBtn.onclick = handleCreate;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') {
        handleCreate();
      } else if (e.key === 'Escape') {
        document.body.removeChild(modal);
      }
    };
    
    buttonContainer.appendChild(cancelBtn);
    buttonContainer.appendChild(createBtn);
    
    modalContent.appendChild(title);
    modalContent.appendChild(input);
    modalContent.appendChild(buttonContainer);
    modal.appendChild(modalContent);
    
    modal.onclick = (e) => {
      if (e.target === modal) {
        document.body.removeChild(modal);
      }
    };
    
    document.body.appendChild(modal);
    input.focus();
  }

  /**
   * Rendre l'éditeur de séquences (menu déroulant + liste steps + boutons)
   */
  renderSequencesSelector(container) {
    const sequences = this.store.sequences || [];
    container.innerHTML = '';
    
    // Menu déroulant pour sélectionner la séquence
    const selectContainer = document.createElement('div');
    selectContainer.className = 'sequence-selector-container';
    
    const select = document.createElement('select');
    select.className = 'sequence-selector';
    select.innerHTML = '<option value="">-- Sélectionner une séquence --</option>';
    
    sequences.forEach(seq => {
      const option = document.createElement('option');
      option.value = seq.id;
      option.textContent = seq.name;
      if (this.selectedSequenceId && this.selectedSequenceId === seq.id) {
        option.selected = true;
      }
      select.appendChild(option);
    });
    
    select.onchange = () => {
      const sequenceId = select.value;
      if (sequenceId) {
        this.selectSequence(sequenceId);
      } else {
        this.selectedSequenceId = null;
        this.selectedStepIndex = null;
        this.renderSelector();
        this.renderEditor();
      }
    };
    
    selectContainer.appendChild(select);
    container.appendChild(selectContainer);
    
    // Si une séquence est sélectionnée, afficher ses steps
    if (this.selectedSequenceId) {
      const sequence = sequences.find(s => s.id === this.selectedSequenceId);
      if (sequence) {
        this.renderStepsList(container, sequence);
      }
    }
    
    // Boutons d'action (uniquement en mode EDIT)
    if (this.store.mode === 'EDIT') {
      const actionsContainer = document.createElement('div');
      actionsContainer.className = 'sequence-actions-container';
      
      // Bouton nouvelle step vide
      const newStepBtn = document.createElement('button');
      newStepBtn.className = 'sequence-action-btn';
      newStepBtn.textContent = 'Nouvelle step vide';
      newStepBtn.disabled = !this.selectedSequenceId;
      newStepBtn.onclick = () => this.createEmptyStep();
      actionsContainer.appendChild(newStepBtn);
      
      // Bouton dupliquer step
      const duplicateStepBtn = document.createElement('button');
      duplicateStepBtn.className = 'sequence-action-btn';
      duplicateStepBtn.textContent = 'Dupliquer step';
      duplicateStepBtn.disabled = !this.selectedSequenceId || this.selectedStepIndex === null;
      duplicateStepBtn.dataset.action = 'duplicate-step';
      duplicateStepBtn.onclick = () => this.duplicateCurrentStep();
      actionsContainer.appendChild(duplicateStepBtn);
      
      // Bouton Start/Stop séquence pour tester
      const startStopBtn = document.createElement('button');
      startStopBtn.className = 'sequence-action-btn sequence-action-btn-test';
      const isRunning = this.store.activeSequence?.id === this.selectedSequenceId;
      startStopBtn.textContent = isRunning ? '⏹️ Stop' : '▶️ Start';
      startStopBtn.disabled = !this.selectedSequenceId;
      startStopBtn.onclick = () => {
        if (window.dmxApp && window.dmxApp.sequenceEngine) {
          if (this.store.activeSequence?.id === this.selectedSequenceId) {
            window.dmxApp.sequenceEngine.stop();
          } else {
            window.dmxApp.sequenceEngine.start(this.selectedSequenceId);
          }
          // Re-render pour mettre à jour le bouton
          this.renderSelector();
        }
      };
      actionsContainer.appendChild(startStopBtn);
      
      // Bouton nouvelle séquence
      const newSequenceBtn = document.createElement('button');
      newSequenceBtn.className = 'sequence-action-btn sequence-action-btn-primary';
      newSequenceBtn.textContent = 'Nouvelle séquence';
      newSequenceBtn.onclick = () => {
        if (window.dmxApp?.sequencesManager?.showCreateModal) {
          window.dmxApp.sequencesManager.showCreateModal();
        }
      };
      actionsContainer.appendChild(newSequenceBtn);
      
      // Bouton supprimer séquence
      const deleteSequenceBtn = document.createElement('button');
      deleteSequenceBtn.className = 'sequence-action-btn';
      deleteSequenceBtn.textContent = 'Supprimer séquence';
      deleteSequenceBtn.disabled = !this.selectedSequenceId;
      deleteSequenceBtn.onclick = async () => {
        if (!this.selectedSequenceId) return;
        const seq = sequences.find(s => s.id === this.selectedSequenceId);
        const ok = confirm(`Supprimer la séquence "${seq?.name || this.selectedSequenceId}" ? Elle sera aussi retirée des sets et custom desks.`);
        if (!ok) return;
        await this.deleteSequenceById(this.selectedSequenceId);
        this.selectedSequenceId = null;
        this.selectedStepIndex = null;
        this.renderSelector();
        this.renderEditor();
        if (typeof window.renderScenes === 'function') window.renderScenes();
        if (window.dmxApp?.customDesksManager?.renderLiveDesk) {
          window.dmxApp.customDesksManager.renderLiveDesk();
        }
      };
      actionsContainer.appendChild(deleteSequenceBtn);
      
      container.appendChild(actionsContainer);
    }
  }
  
  /**
   * Sélectionner une séquence
   */
  selectSequence(sequenceId) {
    this.selectedSequenceId = sequenceId;
    this.selectedStepIndex = null;
    // IMPORTANT : Définir selectedItem pour afficher le panneau de méta-données de la séquence
    this.selectedItem = { type: 'sequence', id: sequenceId };
    this.lastManualStepSelection = null;
    this.isPlaybackHighlightActive = false;
    this.playbackSequenceId = null;
    this.playbackStepIndex = null;
    this.renderSelector();
    this.renderEditor();
  }
  
  /**
   * Supprimer un set par id + nettoyage des références
   */
  async deleteSetById(setId) {
    try {
      const idStr = String(setId);
      // Supprimer le set lui-même
      this.store.sets = (this.store.sets || []).filter(s => s && String(s.id) !== idStr);
      // Nettoyer références dans autres sets
      (this.store.sets || []).forEach(s => {
        if (Array.isArray(s.items)) {
          s.items = s.items.filter(it => !(it && it.type === 'set' && String(it.id) === idStr));
        }
      });
      // Nettoyer références dans custom desks
      if (Array.isArray(this.store.customDesks)) {
        this.store.customDesks.forEach(desk => {
          if (!desk || !Array.isArray(desk.elements)) return;
          desk.elements = desk.elements.filter(el => !(el && el.type === 'set' && String(el.targetId) === idStr));
        });
      }
      if (this.app?.api?.saveSets) {
        await this.app.api.saveSets();
      }
    } catch (e) {
      console.error('Erreur suppression set:', e);
      alert('Erreur lors de la suppression du set');
    }
  }
  
  /**
   * Supprimer plusieurs scènes + nettoyage des références
   */
  async deleteScenesByIds(sceneIds) {
    try {
      const idSet = new Set(sceneIds.map(String));
      // Retirer des scènes
      this.store.scenes = (this.store.scenes || []).filter(sc => sc && !idSet.has(String(sc.id)));
      // Nettoyer steps des séquences
      (this.store.sequences || []).forEach(seq => {
        if (!seq || !Array.isArray(seq.steps)) return;
        seq.steps = seq.steps.filter(st => !idSet.has(String(st.sceneId)));
      });
      // Nettoyer items des sets
      (this.store.sets || []).forEach(s => {
        if (!s || !Array.isArray(s.items)) return;
        s.items = s.items.filter(it => !(it && it.type === 'scene' && idSet.has(String(it.id))));
      });
      // Nettoyer éléments des custom desks
      if (Array.isArray(this.store.customDesks)) {
        this.store.customDesks.forEach(desk => {
          if (!desk || !Array.isArray(desk.elements)) return;
          desk.elements = desk.elements.filter(el => !(el && el.type === 'scene' && idSet.has(String(el.targetId))));
        });
      }
      if (this.app?.api?.saveScenes) {
        await this.app.api.saveScenes();
      }
      if (this.app?.api?.saveSequences) {
        await this.app.api.saveSequences();
      }
      if (this.app?.api?.saveSets) {
        await this.app.api.saveSets();
      }
    } catch (e) {
      console.error('Erreur suppression scènes:', e);
      alert('Erreur lors de la suppression des scènes');
    }
  }
  
  /**
   * Supprimer une séquence + nettoyage des références
   */
  async deleteSequenceById(sequenceId) {
    try {
      const idStr = String(sequenceId);
      // Retirer de la liste des séquences
      this.store.sequences = (this.store.sequences || []).filter(seq => seq && String(seq.id) !== idStr);
      // Retirer des sets
      (this.store.sets || []).forEach(s => {
        if (!s || !Array.isArray(s.items)) return;
        s.items = s.items.filter(it => !(it && it.type === 'sequence' && String(it.id) === idStr));
      });
      // Retirer des custom desks
      if (Array.isArray(this.store.customDesks)) {
        this.store.customDesks.forEach(desk => {
          if (!desk || !Array.isArray(desk.elements)) return;
          desk.elements = desk.elements.filter(el => !(el && el.type === 'sequence' && String(el.targetId) === idStr));
        });
      }
      if (this.app?.api?.saveSequences) {
        await this.app.api.saveSequences();
      }
      if (this.app?.api?.saveSets) {
        await this.app.api.saveSets();
      }
    } catch (e) {
      console.error('Erreur suppression séquence:', e);
      alert('Erreur lors de la suppression de la séquence');
    }
  }
  
  /**
   * Afficher la liste des steps d'une séquence
   */
  renderStepsList(container, sequence) {
    const stepsContainer = document.createElement('div');
    stepsContainer.className = 'sequence-steps-list';
    
    if (!sequence.steps || sequence.steps.length === 0) {
      stepsContainer.innerHTML = '<div class="sequence-steps-empty">Aucune step. Ajoutez-en une ci-dessous.</div>';
      container.appendChild(stepsContainer);
      return;
    }
    
    sequence.steps.forEach((step, index) => {
      const stepItem = document.createElement('div');
      stepItem.className = 'sequence-step-item';
      if (this.selectedStepIndex === index) {
        stepItem.classList.add('active');
      }
      stepItem.dataset.stepIndex = index;
      stepItem.draggable = this.store.mode === 'EDIT';
      
      stepItem.innerHTML = `
        <div class="sequence-step-number">Step ${index + 1}</div>
        <div class="sequence-step-info">
          <span class="sequence-step-fade">Fade: ${step.fadeTime}ms</span>
          <span class="sequence-step-hold">Hold: ${step.hold}ms</span>
        </div>
      `;
      
      stepItem.onclick = () => this.selectStep(sequence.id, index);
      
      // Drag & drop handlers
      if (this.store.mode === 'EDIT') {
        this.attachStepDragHandlers(stepItem, sequence, index);
      }
      
      stepsContainer.appendChild(stepItem);
    });
    
    container.appendChild(stepsContainer);
  }
  
  /**
   * Attacher les handlers de drag & drop pour une step
   */
  attachStepDragHandlers(element, sequence, stepIndex) {
    element.addEventListener('dragstart', (e) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', stepIndex);
      element.classList.add('dragging');
      this.draggedStepIndex = stepIndex;
    });
    
    element.addEventListener('dragend', () => {
      element.classList.remove('dragging');
      this.draggedStepIndex = null;
    });
    
    element.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      element.classList.add('drag-over');
    });
    
    element.addEventListener('dragleave', () => {
      element.classList.remove('drag-over');
    });
    
    element.addEventListener('drop', async (e) => {
      e.preventDefault();
      element.classList.remove('drag-over');
      
      if (this.draggedStepIndex !== null && this.draggedStepIndex !== stepIndex) {
        // Réorganiser les steps
        const steps = sequence.steps;
        const [movedStep] = steps.splice(this.draggedStepIndex, 1);
        steps.splice(stepIndex, 0, movedStep);
        
        // Ajuster selectedStepIndex si nécessaire
        if (this.selectedStepIndex === this.draggedStepIndex) {
          this.selectedStepIndex = stepIndex;
        } else if (this.draggedStepIndex < this.selectedStepIndex && stepIndex >= this.selectedStepIndex) {
          this.selectedStepIndex--;
        } else if (this.draggedStepIndex > this.selectedStepIndex && stepIndex <= this.selectedStepIndex) {
          this.selectedStepIndex++;
        }
        
        // Sauvegarder et rafraîchir
        await this.saveSequences();
        this.renderSelector();
        this.renderEditor();
      }
    });
  }
  
  /**
   * Sélectionner une step pour édition
   */
  selectStep(sequenceId, stepIndex) {
    this.selectedSequenceId = sequenceId;
    this.selectedStepIndex = stepIndex;
    this.selectedItem = { type: 'step', sequenceId, stepIndex };
    this.lastManualStepSelection = stepIndex;
    
    // Appliquer les valeurs DMX de la step sélectionnée (comme pour les scènes)
    const sequence = this.store.sequences.find(s => s.id === sequenceId);
    if (sequence && sequence.steps && sequence.steps[stepIndex]) {
      const step = sequence.steps[stepIndex];
      this.applyStepValues(step);
    }
    
    this.renderSelector();
    this.renderEditor();
  }

  updateSequenceSelectionUI({ scrollIntoView = false } = {}) {
    const stepsContainer = document.querySelector('.sequence-steps-list');
    if (stepsContainer) {
      const items = stepsContainer.querySelectorAll('.sequence-step-item');
      items.forEach(item => {
        const idx = Number(item.dataset.stepIndex);
        const isActive = typeof this.selectedStepIndex === 'number' && idx === this.selectedStepIndex;
        item.classList.toggle('active', isActive);
        if (isActive && scrollIntoView) {
          try {
            item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          } catch (e) {
            item.scrollIntoView({ block: 'nearest' });
          }
        }
      });
    }

    const duplicateBtn = document.querySelector('.sequence-action-btn[data-action="duplicate-step"]');
    if (duplicateBtn) {
      duplicateBtn.disabled = !this.selectedSequenceId || typeof this.selectedStepIndex !== 'number';
    }
  }

  onSequencePlaybackStart(sequenceId, stepIndex = 0) {
    if (this.selectedSequenceId !== sequenceId) {
      return;
    }
    if (!this.isPlaybackHighlightActive) {
      this.lastManualStepSelection = this.selectedStepIndex;
    }
    this.isPlaybackHighlightActive = true;
    this.playbackSequenceId = sequenceId;
    this.playbackStepIndex = stepIndex;
    this.selectedStepIndex = stepIndex;
    this.updateSequenceSelectionUI({ scrollIntoView: true });
  }

  onSequencePlaybackStep(sequenceId, stepIndex) {
    if (!this.isPlaybackHighlightActive || this.playbackSequenceId !== sequenceId) {
      return;
    }
    this.playbackStepIndex = stepIndex;
    this.selectedStepIndex = stepIndex;
    this.updateSequenceSelectionUI({ scrollIntoView: true });
  }

  onSequencePlaybackStop(sequenceId) {
    if (this.playbackSequenceId !== sequenceId) {
      return;
    }
    this.isPlaybackHighlightActive = false;
    this.playbackSequenceId = null;
    this.playbackStepIndex = null;
    if (typeof this.lastManualStepSelection === 'number') {
      this.selectedStepIndex = this.lastManualStepSelection;
    } else {
      this.selectedStepIndex = null;
    }
    this.updateSequenceSelectionUI({ scrollIntoView: false });
  }
  
  /**
   * Appliquer les valeurs DMX d'une step (en mode édition, sans fade)
   */
  applyStepValues(step) {
    debug.verbose('🔧 applyStepValues appelée', step);
    const api = this.getApi();
    debug.verbose('🔧 API récupérée:', api ? 'OK' : 'NULL', 'mapper:', api?.mapper ? 'OK' : 'NULL');
    
    if (!api || !api.mapper) {
      console.warn('⚠️ API ou mapper non disponible');
      return;
    }
    
    // Appliquer les valeurs de fixtures de la step (sans fade en mode édition)
    if (step.fixtureStates && typeof step.fixtureStates === 'object') {
      debug.verbose('🔧 fixtureStates:', step.fixtureStates);
      debug.verbose('🔧 activeParams:', step.activeParams);
      
      Object.entries(step.fixtureStates).forEach(([fixtureId, params]) => {
        const fixture = this.store.setup?.fixtures?.find(f => String(f.id) === String(fixtureId));
        debug.verbose(`🔧 Fixture ${fixtureId}:`, fixture ? 'trouvée' : 'NON TROUVÉE');
        
        if (fixture && params && typeof params === 'object') {
          Object.entries(params).forEach(([paramName, value]) => {
            // Vérifier que le paramètre est actif dans activeParams
            const paramKey = `${fixtureId}.${paramName}`;
            const isActive = step.activeParams && step.activeParams[paramKey];
            debug.verbose(`🔧   ${paramName}: ${value} (active: ${isActive})`);
            
            if (isActive) {
              // Appliquer la valeur via le mapper sans fade (0ms) pour l'édition
              debug.verbose(`✅ Application: ${paramName}=${value}`);
              api.mapper.applyFixtureParam(fixture, paramName, value, 0);
            }
          });
        }
      });
    } else {
      console.warn('⚠️ Pas de fixtureStates dans la step');
    }
  }
  
  /**
   * Créer une step vide
   */
  async createEmptyStep() {
    if (!this.selectedSequenceId) return;
    
    const sequence = this.store.sequences.find(s => s.id === this.selectedSequenceId);
    if (!sequence) return;
    
    // Créer step vide
    const newStep = {
      fixtureStates: {},
      activeParams: {},
      fadeTime: 500,
      hold: Math.max(100, 1000)
    };
    
    if (!sequence.steps) sequence.steps = [];
    sequence.steps.push(newStep);
    
    // Sélectionner la nouvelle step
    this.selectedStepIndex = sequence.steps.length - 1;
    
    // Sauvegarder et rafraîchir
    await this.saveSequences();
    this.renderSelector();
    this.renderEditor();
  }
  
  /**
   * Dupliquer la step actuellement sélectionnée
   */
  async duplicateCurrentStep() {
    if (!this.selectedSequenceId || this.selectedStepIndex === null) return;
    
    const sequence = this.store.sequences.find(s => s.id === this.selectedSequenceId);
    if (!sequence || !sequence.steps || !sequence.steps[this.selectedStepIndex]) return;
    
    // Dupliquer la step
    const originalStep = sequence.steps[this.selectedStepIndex];
    const duplicatedStep = {
      fixtureStates: JSON.parse(JSON.stringify(originalStep.fixtureStates || {})),
      activeParams: JSON.parse(JSON.stringify(originalStep.activeParams || {})),
      fadeTime: originalStep.fadeTime || 500,
      hold: Math.max(100, originalStep.hold || 1000)
    };
    
    sequence.steps.splice(this.selectedStepIndex + 1, 0, duplicatedStep);
    
    // Sélectionner la nouvelle step
    this.selectedStepIndex++;
    
    // Sauvegarder et rafraîchir
    await this.saveSequences();
    this.renderSelector();
    this.renderEditor();
  }
  
  /**
   * Sauvegarder les séquences
   */
  async saveSequences() {
    const api = this.getApi();
    if (api && api.saveSequences) {
      try {
        await api.saveSequences();
        debug.info('✅ Séquences sauvegardées');
      } catch (err) {
        console.error('❌ Erreur sauvegarde séquences:', err);
      }
    }
  }

  /**
   * Sélectionner un élément
   */
  selectItem(type, id, _element = null) {
    if (type === 'scene') {
      this.setPrimaryScene(id, { recall: true });
      return;
    }

    this.selectedItem = { type, id };
    this.selectedScene = null;
    this.multiSelectedScenes.clear();
    this.multiSelectionMode = false;
    this.primarySceneId = null;
    this.lastSceneClickedId = null;

    this.renderEditor();
    this.updateSelectorHighlight();
  }

  setPrimaryScene(sceneId, { recall = true } = {}) {
    const idStr = String(sceneId);
    
    // ⚠️ CRUCIAL: Sauvegarder les links de la scène précédente AVANT d'appeler api.recallScene
    // car api.recallScene va écraser store.links avec les links de la nouvelle scène
    // Il faut donc sauvegarder AVANT que store.links ne soit écrasé
    if (this.linksMode && this.linksModeSceneId && this.linksModeSceneId !== idStr) {
      const previousScene = this.findSceneById(this.linksModeSceneId);
      if (previousScene) {
        // Sauvegarder une copie locale AVANT que api.recallScene n'écrase store.links
        const linksSnapshot = JSON.parse(JSON.stringify(this.store.links || []));
        previousScene.links = linksSnapshot;
        this.markScenesDirty();
        debug.verbose(`💾 Links sauvegardés pour scène ${previousScene.id} avant changement (setPrimaryScene):`, previousScene.links.length);
      }
    }
    // Si on n'est PAS en mode LINKS mais qu'on était en mode LINKS sur une autre scène
    else if (!this.linksMode && this.linksModeSceneId && this.linksModeSceneId !== idStr) {
      const previousScene = this.findSceneById(this.linksModeSceneId);
      if (previousScene) {
        // Sauvegarder les links de la scène précédente depuis store.links
        // (qui contient encore les links de la scène précédente car api.recallScene n'a pas encore été appelé)
        previousScene.links = JSON.parse(JSON.stringify(this.store.links || []));
        this.markScenesDirty();
        debug.verbose(`💾 Links sauvegardés pour scène ${previousScene.id} (changement sans mode LINKS, setPrimaryScene):`, previousScene.links.length);
      }
      // Réinitialiser linksModeSceneId car on n'est plus en mode LINKS
      this.linksModeSceneId = null;
    }
    
    this.selectedItem = { type: 'scene', id: sceneId };
    this.selectedScene = sceneId;
    this.primarySceneId = idStr;
    this.lastSceneClickedId = idStr;
    this.multiSelectedScenes.clear();
    this.multiSelectionMode = false;

    if (recall) {
      const api = this.getApi();
      if (api && api.recallScene) {
        api.recallScene(sceneId, true); // ignoreFade=true - ⚠️ Ceci va écraser store.links avec les links de sceneId
      }
    }

    this.renderEditor();
    this.updateSelectorHighlight();
  }

  setScenePreviewMode(mode) {
    if (mode !== 'sceneIsolation' && mode !== 'liveContext') return;
    
    const previousMode = this.store.scenePreviewMode;
    this.store.scenePreviewMode = mode;
    localStorage.setItem('scenePreviewMode', mode);
    
    const api = this.getApi();
    
    // Gérer la transition entre les modes
    if (previousMode === 'liveContext' && mode === 'sceneIsolation') {
      // Passage vers Scene Isolation : sauvegarder l'état actuel
      if (api && api.saveDmxStateBeforeIsolation) {
        api.saveDmxStateBeforeIsolation();
      }
    } else if (previousMode === 'sceneIsolation' && mode === 'liveContext') {
      // Passage vers Live Context : restaurer l'état précédent
      if (api && api.restoreDmxStateBeforeIsolation) {
        api.restoreDmxStateBeforeIsolation();
      }
    }
    
    // Rappeler la scène pour appliquer le nouveau mode
    if (this.selectedItem && this.selectedItem.type === 'scene') {
      if (api && api.recallScene) {
        api.recallScene(this.selectedItem.id, true);
      }
    }
    
    // Re-render pour mettre à jour le bouton actif
    this.renderEditor();
  }

  handleSceneClick(event, scene, _element = null) {
    const sceneId = String(scene.id);
    const isCtrl = event.ctrlKey || event.metaKey;
    const isShift = event.shiftKey;

    if (!isCtrl && !isShift) {
      this.setPrimaryScene(scene.id, { recall: true });
      return;
    }

    event.preventDefault();

    if (!this.primarySceneId) {
      this.setPrimaryScene(scene.id, { recall: false });
    }

    if (!this.selectedItem || this.selectedItem.type !== 'scene') {
      this.selectedItem = { type: 'scene', id: scene.id };
      this.selectedScene = scene.id;
    }

    if (!this.multiSelectionMode && this.multiSelectedScenes.size === 0) {
      if (this.primarySceneId) {
        this.multiSelectedScenes.add(this.primarySceneId);
      }
    }

    if (isShift) {
      const order = this.sceneOrder.map(item => item.id);
      if (order.length === 0) {
        this.multiSelectedScenes.add(sceneId);
      } else {
        const anchorId =
          (this.lastSceneClickedId && order.includes(this.lastSceneClickedId))
            ? this.lastSceneClickedId
            : (this.primarySceneId && order.includes(this.primarySceneId)
              ? this.primarySceneId
              : order[0]);
        const anchorIndex = order.indexOf(anchorId);
        const targetIndex = order.indexOf(sceneId);
        if (anchorIndex === -1 || targetIndex === -1) {
          this.multiSelectedScenes.add(sceneId);
        } else {
          const [start, end] = anchorIndex < targetIndex ? [anchorIndex, targetIndex] : [targetIndex, anchorIndex];
          for (let i = start; i <= end; i += 1) {
            this.multiSelectedScenes.add(order[i]);
          }
        }
      }
    } else if (isCtrl) {
      if (this.multiSelectedScenes.has(sceneId) && sceneId !== this.primarySceneId) {
        this.multiSelectedScenes.delete(sceneId);
      } else {
        this.multiSelectedScenes.add(sceneId);
      }
    }

    if (this.primarySceneId) {
      this.multiSelectedScenes.add(this.primarySceneId);
    } else {
      this.primarySceneId = sceneId;
      this.multiSelectedScenes.add(sceneId);
    }

    this.multiSelectionMode = this.multiSelectedScenes.size > 1;
    if (!this.multiSelectionMode) {
      const keepId = this.primarySceneId || sceneId;
      this.multiSelectedScenes.clear();
      this.multiSelectedScenes.add(keepId);
    }

    this.lastSceneClickedId = sceneId;
    this.updateSelectorHighlight();
  }

  /**
   * Mettre à jour le surlignage dans la liste de gauche
   */
  updateSelectorHighlight() {
    const { selectedItem } = this;
    const primaryId = this.primarySceneId;
    const multiSelection = this.multiSelectedScenes;
    const multiMode = this.multiSelectionMode;

    document.querySelectorAll('.scenes-selector-item').forEach(item => {
      const isActive =
        !!selectedItem &&
        item.dataset.type === selectedItem.type &&
        item.dataset.id === String(selectedItem.id);
      item.classList.toggle('active', isActive);

      if (item.dataset.type === 'scene') {
        const idStr = item.dataset.id;
        const isMulti = multiSelection.has(idStr);
        const highlight = multiMode && isMulti;
        item.classList.toggle('multi-selected', highlight);
        if (!highlight) {
          item.classList.remove('multi-selected');
        }
        if (primaryId && idStr === primaryId && multiMode) {
          item.classList.add('multi-selected');
        }
      } else {
        item.classList.remove('multi-selected');
      }
    });
  }

  /**
   * Rendre la zone d'édition (droite)
   */
  renderEditor() {
    const container = document.getElementById('scenes-editor-content');
    if (!container) {
      return;
    }

    if (!this.selectedItem) {
      container.innerHTML = '<div class="scenes-editor-empty"><span>Sélectionnez un élément pour l\'éditer</span></div>';
      return;
    }

    const { type, id, sequenceId, stepIndex } = this.selectedItem;

    if (type !== 'scene' && this.linksMode) {
      this.disableSceneLinksMode();
    }

    if (type === 'desk' || type === 'set' || type === 'custom') {
      this.renderButtonsMatrix(container, type, id);
    } else if (type === 'scene') {
      const scene = this.findSceneById(id);
      if (scene) {
        // ⚠️ CRUCIAL: Si on est en mode LINKS et qu'on change de scène
        // La sauvegarde a déjà été faite dans setPrimaryScene() AVANT l'appel à api.recallScene
        // Ne pas sauvegarder ici car store.links contient déjà les links de la nouvelle scène (écrasé par api.recallScene)
        if (this.linksMode && this.linksModeSceneId && this.linksModeSceneId !== String(id)) {
          // La sauvegarde a déjà été effectuée dans setPrimaryScene, juste charger les links de la nouvelle scène
          debug.verbose(`⏭️ Changement de scène en mode LINKS : sauvegarde déjà effectuée dans setPrimaryScene pour scène ${this.linksModeSceneId}`);
          // Charger les links de la nouvelle scène
          this.enableSceneLinksMode(scene);
        }
        // Si on n'est PAS en mode LINKS mais qu'on était en mode LINKS sur une autre scène
        // Il faut sauvegarder les links de la scène précédente avant de changer
        else if (!this.linksMode && this.linksModeSceneId && this.linksModeSceneId !== String(id)) {
          const previousScene = this.findSceneById(this.linksModeSceneId);
          if (previousScene) {
            // Sauvegarder les links de la scène précédente depuis store.links
            // (qui contient encore les links de la scène précédente car api.recallScene n'a pas encore été appelé ici)
            previousScene.links = JSON.parse(JSON.stringify(this.store.links || []));
            this.markScenesDirty();
            debug.verbose(`💾 Links sauvegardés pour scène ${previousScene.id} (changement sans mode LINKS, selectItem):`, previousScene.links.length);
          }
          // Réinitialiser linksModeSceneId car on n'est plus en mode LINKS
          this.linksModeSceneId = null;
        }
      }
      this.renderChannelsMatrix(container, id);
    } else if (type === 'step') {
      this.renderStepEditor(container, sequenceId, stepIndex);
    } else if (type === 'sequence') {
      this.renderSequenceEditor(container, id);
    }
  }

  /**
   * MODE: SETS - Matrice de boutons
   */
  renderButtonsMatrix(container, type, id) {
    const normalizeId = (value) => String(value);

    const getCurrentVisibility = (itemType, itemId) => {
      if (type === 'desk') {
        const deskProp = `d${id}`;
        if (itemType === 'fixture') {
          const fixture = (this.store.setup?.fixtures || []).find(f => String(f.id) === String(itemId));
          return fixture ? !!fixture[deskProp] : false;
        } else if (itemType === 'scene') {
          const scene = this.store.scenes.find(s => s.id === itemId);
          return scene ? !!scene[deskProp] : false;
        } else if (itemType === 'sequence') {
          const seq = this.store.sequences.find(s => s.id === itemId);
          return seq ? !!seq[deskProp] : false;
        } else if (itemType === 'set') {
          const set = this.store.sets.find(s => s.id === itemId);
          return set ? !!set[deskProp] : false;
        }
      } else if (type === 'custom') {
        // Pour custom desk, vérifier si l'élément est dans desk.elements
        const desk = this.store.customDesks.find(d => d.id === id);
        if (!desk || !desk.elements) return false;
        return desk.elements.some(el => el.type === itemType && normalizeId(el.targetId) === normalizeId(itemId));
      } else if (type === 'set') {
        const set = this.store.sets.find(s => s.id === id);
        if (!set) return false;

        if (Array.isArray(set.items) && set.items.length) {
          return set.items.some(item => item.type === itemType && normalizeId(item.id) === normalizeId(itemId));
        }

        const legacyMap = {
          scene: 'sceneIds',
          sequence: 'sequenceIds',
          set: 'setIds'
        };
        const key = legacyMap[itemType];
        if (!key) return false;

        const list = set[key];
        if (!Array.isArray(list)) return false;
        return list.some(entry => normalizeId(entry) === normalizeId(itemId));
      }
      return false;
    };

    const toggleVisibility = (itemType, itemId, forceValue = null) => {
      // Plus besoin de l'API : les modifications restent en mémoire
      // La sauvegarde se fait manuellement via les snapshots (slots 1, 2, 3)
      
      if (type === 'custom') {
        // Pour custom desk, ajouter/supprimer dans desk.elements
        const desk = this.store.customDesks.find(d => d.id === id);
        if (!desk) return;
        
        if (!desk.elements) desk.elements = [];
        
        const existingIndex = desk.elements.findIndex(el => 
          el.type === itemType && normalizeId(el.targetId) === normalizeId(itemId)
        );
        
        if (forceValue === true || (forceValue === null && existingIndex === -1)) {
          // Ajouter l'élément avec des dimensions par défaut
          if (existingIndex === -1) {
            let width = 100, height = 100;
            if (itemType === 'fixture') {
              const fixture = (this.store.setup?.fixtures || []).find(f => String(f.id) === String(itemId));
              if (fixture) {
                if (fixture.type === 'dimmer') {
                  width = 90;
                  height = 310;
                } else if (['rgb', 'rgbw', 'rgbaw'].includes(fixture.type)) {
                  width = 180;
                  height = 310;
                }
              }
            } else if (['scene', 'sequence', 'set'].includes(itemType)) {
              width = 120;
              height = 60;
            }
            
            desk.elements.push({
              id: `elem_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
              type: itemType,
              targetId: itemId,
              x: 0,
              y: 0,
              width,
              height
            });
            this.debouncedSaveCustomDesks();
          }
        } else if (forceValue === false || (forceValue === null && existingIndex !== -1)) {
          // Supprimer l'élément
          if (existingIndex !== -1) {
            desk.elements.splice(existingIndex, 1);
            this.debouncedSaveCustomDesks();
          }
        }
        return;
      }
      
      if (type === 'desk') {
        const deskProp = `d${id}`;
        if (itemType === 'fixture') {
          const fixture = (this.store.setup?.fixtures || []).find(f => String(f.id) === String(itemId));
          if (fixture) {
            fixture[deskProp] = forceValue !== null ? forceValue : !fixture[deskProp];
            // Sauvegarder le setup après modification
            if (this.getApi()) {
              this.getApi().saveSetup().catch(err => console.error('Erreur sauvegarde setup:', err));
            }
          }
        } else if (itemType === 'scene') {
          const scene = this.store.scenes.find(s => s.id === itemId);
          if (scene) {
            scene[deskProp] = forceValue !== null ? forceValue : !scene[deskProp];
          }
        } else if (itemType === 'sequence') {
          const seq = this.store.sequences.find(s => s.id === itemId);
          if (seq) {
            seq[deskProp] = forceValue !== null ? forceValue : !seq[deskProp];
          }
        } else if (itemType === 'set') {
          const set = this.store.sets.find(s => s.id === itemId);
          if (set) {
            set[deskProp] = forceValue !== null ? forceValue : !set[deskProp];
          }
        }
      } else if (type === 'set') {
        const set = this.store.sets.find(s => s.id === id);
        if (!set) return;

        if (Array.isArray(set.items)) {
          const existingIndex = set.items.findIndex(item => item.type === itemType && normalizeId(item.id) === normalizeId(itemId));
          if (forceValue === true || (forceValue === null && existingIndex === -1)) {
            if (existingIndex === -1) {
              set.items.push({ type: itemType, id: itemId });
            }
          } else if (forceValue === false || (forceValue === null && existingIndex !== -1)) {
            if (existingIndex !== -1) {
              set.items.splice(existingIndex, 1);
            }
          }
          return;
        }

        const legacyMap = {
          scene: 'sceneIds',
          sequence: 'sequenceIds',
          set: 'setIds'
        };
        const key = legacyMap[itemType];
        if (!key) return;

        if (!Array.isArray(set[key])) {
          set[key] = [];
        }

        const list = set[key];
        const existsIndex = list.findIndex(entry => normalizeId(entry) === normalizeId(itemId));

        if (forceValue === true || (forceValue === null && existsIndex === -1)) {
          if (existsIndex === -1) {
            list.push(itemId);
          }
        } else if (forceValue === false || (forceValue === null && existsIndex !== -1)) {
          if (existsIndex !== -1) {
            list.splice(existsIndex, 1);
          }
        }
      }
    };

    container.innerHTML = '';

    // Section d'édition du set (uniquement pour type === 'set')
    if (type === 'set') {
      const setEditSection = this.buildSetEditSection(id);
      if (setEditSection) container.appendChild(setEditSection);
    }
    
    // Section d'édition du custom desk (uniquement pour type === 'custom')
    if (type === 'custom') {
      const customDeskEditSection = this.buildCustomDeskEditSection(id);
      if (customDeskEditSection) container.appendChild(customDeskEditSection);
    }

    // Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'scenes-editor-toolbar';
    const selectAllBtn = document.createElement('button');
    selectAllBtn.textContent = 'Tout sélectionner';
    selectAllBtn.onclick = () => this.bulkToggleButtonsMatrix(matrix, getCurrentVisibility, toggleVisibility, true);
    const selectNoneBtn = document.createElement('button');
    selectNoneBtn.textContent = 'Tout désélectionner';
    selectNoneBtn.onclick = () => this.bulkToggleButtonsMatrix(matrix, getCurrentVisibility, toggleVisibility, false);
    toolbar.appendChild(selectAllBtn);
    toolbar.appendChild(selectNoneBtn);
    container.appendChild(toolbar);

    // Matrice
    const matrix = document.createElement('div');
    matrix.className = 'scenes-buttons-matrix';

    // Section FIXTURES (pour l'édition des desks et custom desks)
    if (type === 'desk' || type === 'custom') {
      const fixturesSection = this.buildFixturesSection(id, getCurrentVisibility, toggleVisibility);
      if (fixturesSection) matrix.appendChild(fixturesSection);
    }

    const scenes = this.store.scenes || [];
    const sequences = this.store.sequences || [];
    const sets = (this.store.sets || []).filter(set => type !== 'set' || String(set.id) !== String(id));

    // Section SCÈNES
    const scenesSection = this.buildButtonsSection('scenes', 'Scènes', scenes, getCurrentVisibility, toggleVisibility);
    if (scenesSection) matrix.appendChild(scenesSection);

    // Section SÉQUENCES
    const sequencesSection = this.buildButtonsSection('sequences', 'Séquences', sequences, getCurrentVisibility, toggleVisibility);
    if (sequencesSection) matrix.appendChild(sequencesSection);

    // Section SETS
    const setsSection = this.buildButtonsSection('sets', 'Sets', sets, getCurrentVisibility, toggleVisibility);
    if (setsSection) matrix.appendChild(setsSection);

    container.appendChild(matrix);
  }

  buildButtonsSection(typeName, label, items, getCurrentVisibility, toggleVisibility) {
    if (!items || items.length === 0) return null;

    const section = document.createElement('div');
    section.className = 'scenes-buttons-section';

    const header = document.createElement('div');
    header.className = `scenes-buttons-section-header ${typeName}-type`;
    header.textContent = label;
    section.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'scenes-buttons-grid';
    grid.dataset.itemType = typeName === 'scenes' ? 'scene' : typeName === 'sequences' ? 'sequence' : 'set';

    items.forEach(item => {
      const isActive = getCurrentVisibility(grid.dataset.itemType, item.id);
      
      const cell = document.createElement('div');
      cell.className = 'scenes-button-cell';
      if (isActive) cell.classList.add('active');
      cell.dataset.itemId = item.id;

      const colorDiv = document.createElement('div');
      colorDiv.className = 'scenes-button-cell-color';
      colorDiv.style.background = item.color || '#3a3a3a';
      
      // Ajouter color picker pour les scènes
      if (grid.dataset.itemType === 'scene') {
        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.className = 'scenes-button-cell-color-picker';
        colorInput.value = item.color || '#3a3a3a';
        colorInput.title = 'Changer la couleur';
        colorInput.onchange = (e) => {
          e.stopPropagation();
          const newColor = e.target.value;
          colorDiv.style.background = newColor;
          if (window.dmxApp && window.dmxApp.sceneModalUpdateColor) {
            window.dmxApp.sceneModalUpdateColor(item.id, newColor);
          }
        };
        colorDiv.appendChild(colorInput);
      }
      
      cell.appendChild(colorDiv);

      // Nom sur deux lignes pour les scènes
      const nameContainer = document.createElement('div');
      nameContainer.className = 'scenes-button-cell-name-container';

      const nameDiv = document.createElement('div');
      nameDiv.className = 'scenes-button-cell-name';
      nameDiv.textContent = item.name || 'Unnamed';
      nameContainer.appendChild(nameDiv);
      
      cell.appendChild(nameContainer);

      // Gestion unifiée click/touch
      let tapStartTime = 0;
      let tapStartPos = { x: 0, y: 0 };
      let isDragging = false;
      
      const onPointerStart = (e) => {
        const isTouchEvent = e.type.startsWith('touch');
        
        // Sur desktop : ignorer si pas clic gauche
        if (!isTouchEvent && e.button !== 0) return;
        
        // Sur touch : prévenir le comportement par défaut
        if (isTouchEvent) {
          e.preventDefault();
        }
        
        tapStartTime = Date.now();
        const coords = this.getEventCoords(e);
        tapStartPos = { x: coords.x, y: coords.y };
        isDragging = false;
        
        const handleMove = (moveEvent) => {
          if (isTouchEvent) moveEvent.preventDefault();
          
          const moveCoords = this.getEventCoords(moveEvent);
          const dx = Math.abs(moveCoords.x - tapStartPos.x);
          const dy = Math.abs(moveCoords.y - tapStartPos.y);
          
          if ((dx > 5 || dy > 5) && !isDragging) {
            isDragging = true;
            
            // Sur desktop : drag pour sélection multiple
            // Sur tactile : pas de drag (juste toggle au tap)
            if (!this.isTouchDevice) {
              this.handleDragStart(moveEvent, cell, grid, getCurrentVisibility, toggleVisibility);
            }
            
            this.removePointerListeners(handleMove, handleUp);
          }
        };
        
        const handleUp = () => {
          this.removePointerListeners(handleMove, handleUp);
          
          // Tap/clic court : toggle la visibilité
          if (!isDragging && Date.now() - tapStartTime < 300) {
        toggleVisibility(grid.dataset.itemType, item.id);
        cell.classList.toggle('active');
          }
          
          isDragging = false;
        };
        
        this.addPointerListeners(null, null, handleMove, handleUp);
      };
      
      // Ajouter les événements selon le type d'appareil
      if (this.isTouchDevice) {
        cell.addEventListener('touchstart', onPointerStart, { passive: false });
      } else {
        cell.addEventListener('mousedown', onPointerStart);
      }

      grid.appendChild(cell);
    });

    section.appendChild(grid);
    return section;
  }

  buildFixturesSection(deskId, getCurrentVisibility, toggleVisibility) {
    const fixtures = this.store.setup?.fixtures || [];
    if (!fixtures || fixtures.length === 0) return null;

    const section = document.createElement('div');
    section.className = 'scenes-buttons-section';

    const header = document.createElement('div');
    header.className = 'scenes-buttons-section-header fixtures-type';
    header.textContent = 'Fixtures';
    section.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'scenes-buttons-grid';
    grid.dataset.itemType = 'fixture';

    const fixtureTypes = this.store.fixtureTypes || [];

    fixtures.forEach(fixture => {
      const isActive = getCurrentVisibility('fixture', fixture.id);
      
      const cell = document.createElement('div');
      cell.className = 'scenes-button-cell';
      if (isActive) cell.classList.add('active');
      cell.dataset.itemId = fixture.id;

      // Trouver le type de fixture pour déterminer l'icône
      const fixtureType = fixtureTypes.find(ft => 
        ft.name?.toLowerCase() === fixture.type?.toLowerCase()
      );
      const isRGB = fixtureType?.hasColorPicker === true;

      // Icône selon le type
      const iconDiv = document.createElement('div');
      iconDiv.className = 'scenes-button-cell-icon';
      if (isRGB) {
        // Icône RGB : cercles colorés qui se chevauchent
        iconDiv.innerHTML = `
          <svg width="20" height="20" viewBox="0 0 20 20" style="overflow: visible;">
            <circle cx="7" cy="7" r="6" fill="rgba(255, 0, 0, 0.7)" />
            <circle cx="13" cy="7" r="6" fill="rgba(0, 0, 255, 0.7)" />
            <circle cx="10" cy="12" r="6" fill="rgba(0, 255, 0, 0.7)" />
          </svg>
        `;
        iconDiv.title = 'RGB';
      } else {
        iconDiv.innerHTML = '💡'; // Icône ampoule pour dimmer
        iconDiv.title = 'Dimmer';
      }
      cell.appendChild(iconDiv);

      // Nom sur deux lignes
      const nameContainer = document.createElement('div');
      nameContainer.className = 'scenes-button-cell-name-container';
      
      const nameDiv = document.createElement('div');
      nameDiv.className = 'scenes-button-cell-name';
      nameDiv.textContent = fixture.name || fixture.id || 'Unnamed';
      nameContainer.appendChild(nameDiv);
      
      cell.appendChild(nameContainer);

      // Gestion unifiée click/touch
      let tapStartTime = 0;
      let tapStartPos = { x: 0, y: 0 };
      let isDragging = false;
      
      const onPointerStart = (e) => {
        const isTouchEvent = e.type.startsWith('touch');
        
        // Sur desktop : ignorer si pas clic gauche
        if (!isTouchEvent && e.button !== 0) return;
        
        // Sur touch : prévenir le comportement par défaut
        if (isTouchEvent) {
          e.preventDefault();
        }
        
        tapStartTime = Date.now();
        const coords = this.getEventCoords(e);
        tapStartPos = { x: coords.x, y: coords.y };
        isDragging = false;
        
        const handleMove = (moveEvent) => {
          if (isTouchEvent) moveEvent.preventDefault();
          
          const moveCoords = this.getEventCoords(moveEvent);
          const dx = Math.abs(moveCoords.x - tapStartPos.x);
          const dy = Math.abs(moveCoords.y - tapStartPos.y);
          
          if ((dx > 5 || dy > 5) && !isDragging) {
            isDragging = true;
            
            // Sur desktop : drag pour sélection multiple
            // Sur tactile : pas de drag (juste toggle au tap)
            if (!this.isTouchDevice) {
              this.handleDragStart(moveEvent, cell, grid, getCurrentVisibility, toggleVisibility);
            }
            
            this.removePointerListeners(handleMove, handleUp);
          }
        };
        
        const handleUp = () => {
          this.removePointerListeners(handleMove, handleUp);
          
          // Tap/clic court : toggle la visibilité
          if (!isDragging && Date.now() - tapStartTime < 300) {
            toggleVisibility('fixture', fixture.id);
            cell.classList.toggle('active');
          }
          
          isDragging = false;
        };
        
        this.addPointerListeners(null, null, handleMove, handleUp);
      };
      
      // Ajouter les événements selon le type d'appareil
      if (this.isTouchDevice) {
        cell.addEventListener('touchstart', onPointerStart, { passive: false });
      } else {
        cell.addEventListener('mousedown', onPointerStart);
      }

      grid.appendChild(cell);
    });

    section.appendChild(grid);
    return section;
  }

  buildSetEditSection(setId) {
    const set = this.store.sets?.find(s => String(s.id) === String(setId));
    if (!set) return null;

    const section = document.createElement('div');
    section.className = 'scenes-set-edit-section';

    // Nom du set
    const nameRow = document.createElement('div');
    nameRow.className = 'scenes-set-edit-row';
    const nameLabel = document.createElement('label');
    nameLabel.textContent = 'Nom du set:';
    nameLabel.className = 'scenes-set-edit-label';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'scenes-set-edit-name-input';
    nameInput.value = set.name || '';
    nameInput.placeholder = 'Nom du set';
    nameInput.onchange = async () => {
      set.name = nameInput.value;
      if (this.app?.api?.saveSets) {
        await this.app.api.saveSets();
      }
      // Mettre à jour l'affichage dans le sélecteur
      const selectorItem = document.querySelector(`.scenes-selector-item[data-type="set"][data-id="${setId}"]`);
      if (selectorItem) {
        const nameDiv = selectorItem.querySelector('.scenes-selector-item-name');
        if (nameDiv) {
          nameDiv.textContent = set.name || 'Set';
        }
      }
    };
    nameInput.onkeydown = (e) => {
      if (e.key === 'Enter') nameInput.blur();
    };
    nameRow.appendChild(nameLabel);
    nameRow.appendChild(nameInput);
    section.appendChild(nameRow);

    // Couleur du set
    const colorRow = document.createElement('div');
    colorRow.className = 'scenes-set-edit-row';
    const colorLabel = document.createElement('label');
    colorLabel.textContent = 'Couleur:';
    colorLabel.className = 'scenes-set-edit-label';
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'scenes-set-edit-color-input';
    colorInput.value = set.color || '#3a3a3a';
    colorInput.onchange = async () => {
      set.color = colorInput.value;
      if (this.app?.api?.saveSets) {
        await this.app.api.saveSets();
      }
      // Mettre à jour l'affichage dans le sélecteur
      const selectorItem = document.querySelector(`.scenes-selector-item[data-type="set"][data-id="${setId}"]`);
      if (selectorItem) {
        const colorDiv = selectorItem.querySelector('.scenes-selector-item-color');
        if (colorDiv) {
          colorDiv.style.background = set.color;
        }
      }
    };
    colorRow.appendChild(colorLabel);
    colorRow.appendChild(colorInput);
    section.appendChild(colorRow);

    // Case à cocher pour le comportement du modal en mode LIVE
    const autoCloseRow = document.createElement('div');
    autoCloseRow.className = 'scenes-set-edit-row';
    const autoCloseLabel = document.createElement('label');
    autoCloseLabel.className = 'scenes-set-edit-checkbox-label';
    const autoCloseCheckbox = document.createElement('input');
    autoCloseCheckbox.type = 'checkbox';
    autoCloseCheckbox.className = 'scenes-set-edit-checkbox';
    autoCloseCheckbox.checked = set.autoClose !== false; // Par défaut true (se ferme automatiquement)
    autoCloseCheckbox.onchange = async () => {
      set.autoClose = autoCloseCheckbox.checked;
      if (this.app?.api?.saveSets) {
        await this.app.api.saveSets();
      }
    };
    const autoCloseText = document.createElement('span');
    autoCloseText.textContent = 'Fermer après chaque clic';
    autoCloseLabel.appendChild(autoCloseCheckbox);
    autoCloseLabel.appendChild(autoCloseText);
    autoCloseRow.appendChild(autoCloseLabel);
    section.appendChild(autoCloseRow);

    return section;
  }

  buildCustomDeskEditSection(customDeskId) {
    const desk = this.store.customDesks?.find(d => d.id === customDeskId);
    if (!desk) return null;

    const section = document.createElement('div');
    section.className = 'scenes-set-edit-section';

    // Nom du custom desk
    const nameRow = document.createElement('div');
    nameRow.className = 'scenes-set-edit-row';
    const nameLabel = document.createElement('label');
    nameLabel.textContent = 'Nom du desk:';
    nameLabel.className = 'scenes-set-edit-label';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'scenes-set-edit-name-input';
    nameInput.value = desk.name || '';
    nameInput.placeholder = 'Nom du custom desk';
    nameInput.onchange = () => {
      desk.name = nameInput.value;
      // Mettre à jour l'affichage dans le sélecteur
      const selectorItem = document.querySelector(`.scenes-selector-item[data-type="custom"][data-id="${customDeskId}"]`);
      if (selectorItem) {
        const nameDiv = selectorItem.querySelector('.scenes-selector-item-name');
        if (nameDiv) {
          nameDiv.textContent = desk.name || 'Custom';
        }
      }
      this.debouncedSaveCustomDesks();
    };
    nameInput.onkeydown = (e) => {
      if (e.key === 'Enter') nameInput.blur();
    };
    nameRow.appendChild(nameLabel);
    nameRow.appendChild(nameInput);
    section.appendChild(nameRow);

    // Dimensions du canevas
    const dimensionsRow = document.createElement('div');
    dimensionsRow.className = 'scenes-set-edit-row';
    dimensionsRow.style.display = 'flex';
    dimensionsRow.style.gap = '20px';
    
    // Largeur
    const widthGroup = document.createElement('div');
    widthGroup.style.flex = '1';
    const widthLabel = document.createElement('label');
    widthLabel.textContent = 'Largeur (px):';
    widthLabel.className = 'scenes-set-edit-label';
    const widthInput = document.createElement('input');
    widthInput.type = 'number';
    widthInput.className = 'scenes-set-edit-name-input';
    widthInput.value = desk.width || 1920;
    widthInput.min = 320;
    widthInput.max = 3840;
    widthInput.onchange = () => {
      desk.width = parseInt(widthInput.value) || 1920;
      this.debouncedSaveCustomDesks();
    };
    widthGroup.appendChild(widthLabel);
    widthGroup.appendChild(widthInput);
    dimensionsRow.appendChild(widthGroup);
    
    // Hauteur
    const heightGroup = document.createElement('div');
    heightGroup.style.flex = '1';
    const heightLabel = document.createElement('label');
    heightLabel.textContent = 'Hauteur (px):';
    heightLabel.className = 'scenes-set-edit-label';
    const heightInput = document.createElement('input');
    heightInput.type = 'number';
    heightInput.className = 'scenes-set-edit-name-input';
    heightInput.value = desk.height || 1080;
    heightInput.min = 240;
    heightInput.max = 2160;
    heightInput.onchange = () => {
      desk.height = parseInt(heightInput.value) || 1080;
      this.debouncedSaveCustomDesks();
    };
    heightGroup.appendChild(heightLabel);
    heightGroup.appendChild(heightInput);
    dimensionsRow.appendChild(heightGroup);
    
    // Taille de grille
    const gridGroup = document.createElement('div');
    gridGroup.style.flex = '1';
    const gridLabel = document.createElement('label');
    gridLabel.textContent = 'Grille (px):';
    gridLabel.className = 'scenes-set-edit-label';
    const gridInput = document.createElement('input');
    gridInput.type = 'number';
    gridInput.className = 'scenes-set-edit-name-input';
    gridInput.value = desk.gridSize || 10;
    gridInput.min = 1;
    gridInput.max = 50;
    gridInput.onchange = () => {
      desk.gridSize = parseInt(gridInput.value) || 10;
      this.debouncedSaveCustomDesks();
    };
    gridGroup.appendChild(gridLabel);
    gridGroup.appendChild(gridInput);
    dimensionsRow.appendChild(gridGroup);
    
    section.appendChild(dimensionsRow);
    
    // Checkbox pour Monitor 2D
    const monitorRow = document.createElement('div');
    monitorRow.className = 'scenes-set-edit-row';
    monitorRow.style.marginTop = '15px';
    monitorRow.style.display = 'flex';
    monitorRow.style.alignItems = 'center';
    monitorRow.style.gap = '10px';
    
    const monitorCheckbox = document.createElement('input');
    monitorCheckbox.type = 'checkbox';
    monitorCheckbox.className = 'scenes-set-edit-checkbox';
    monitorCheckbox.checked = this.hasMonitorElement(desk);
    monitorCheckbox.onchange = () => {
      if (monitorCheckbox.checked) {
        this.ensureMonitorElement(desk);
      } else {
        this.removeMonitorElement(desk);
      }
      this.debouncedSaveCustomDesks();
      // Rafraîchir l'éditeur si ouvert
      if (window.dmxApp && window.dmxApp.customDesksManager) {
        window.dmxApp.customDesksManager.renderLiveDesk();
      }
    };
    
    const monitorLabel = document.createElement('label');
    monitorLabel.textContent = 'Inclure le Monitor 2D dans ce desk';
    monitorLabel.style.cursor = 'pointer';
    monitorLabel.style.userSelect = 'none';
    monitorLabel.onclick = () => monitorCheckbox.click();
    
    monitorRow.appendChild(monitorCheckbox);
    monitorRow.appendChild(monitorLabel);
    section.appendChild(monitorRow);

    // Paramètres du cadre en mode LIVE
    const borderRow = document.createElement('div');
    borderRow.className = 'scenes-set-edit-row';
    borderRow.style.marginTop = '15px';
    borderRow.style.display = 'flex';
    borderRow.style.alignItems = 'center';
    borderRow.style.gap = '15px';
    
    // Checkbox pour afficher le cadre
    const borderCheckbox = document.createElement('input');
    borderCheckbox.type = 'checkbox';
    borderCheckbox.className = 'scenes-set-edit-checkbox';
    borderCheckbox.checked = desk.showBorder !== false; // Par défaut true
    borderCheckbox.onchange = () => {
      desk.showBorder = borderCheckbox.checked;
      this.debouncedSaveCustomDesks();
      // Rafraîchir l'affichage en mode LIVE si actif
      if (window.dmxApp && window.dmxApp.customDesksManager && store.mode === 'LIVE' && store.activeCustomDeskId === customDeskId) {
        window.dmxApp.customDesksManager.renderLiveDesk(customDeskId);
      }
    };
    
    const borderLabel = document.createElement('label');
    borderLabel.textContent = 'Afficher le cadre en mode LIVE';
    borderLabel.style.cursor = 'pointer';
    borderLabel.style.userSelect = 'none';
    borderLabel.onclick = () => borderCheckbox.click();
    
    // Color picker pour la couleur du cadre
    const borderColorLabel = document.createElement('label');
    borderColorLabel.textContent = 'Couleur du cadre:';
    borderColorLabel.className = 'scenes-set-edit-label';
    borderColorLabel.style.marginLeft = '20px';
    
    const borderColorInput = document.createElement('input');
    borderColorInput.type = 'color';
    borderColorInput.value = desk.borderColor || '#ffffff';
    borderColorInput.style.width = '50px';
    borderColorInput.style.height = '30px';
    borderColorInput.style.border = '1px solid #333';
    borderColorInput.style.borderRadius = '4px';
    borderColorInput.style.cursor = 'pointer';
    borderColorInput.onchange = () => {
      desk.borderColor = borderColorInput.value;
      this.debouncedSaveCustomDesks();
      // Rafraîchir l'affichage en mode LIVE si actif
      const store = this.store || (window.dmxApp && window.dmxApp.store);
      if (window.dmxApp && window.dmxApp.customDesksManager && store && store.mode === 'LIVE' && store.activeCustomDeskId === customDeskId) {
        window.dmxApp.customDesksManager.renderLiveDesk(customDeskId);
      }
    };
    
    borderRow.appendChild(borderCheckbox);
    borderRow.appendChild(borderLabel);
    borderRow.appendChild(borderColorLabel);
    borderRow.appendChild(borderColorInput);
    section.appendChild(borderRow);

    // Bouton pour ouvrir l'éditeur de canevas
    const openEditorBtn = document.createElement('button');
    openEditorBtn.className = 'scenes-editor-btn';
    openEditorBtn.innerHTML = '✏️ Ouvrir l\'éditeur de canevas';
    openEditorBtn.style.marginTop = '15px';
    openEditorBtn.style.padding = '12px 20px';
    openEditorBtn.style.width = '100%';
    openEditorBtn.onclick = () => this.openCanvasEditor(customDeskId);
    section.appendChild(openEditorBtn);

    return section;
  }

  hasMonitorElement(desk) {
    if (!desk || !Array.isArray(desk.elements)) return false;
    return desk.elements.some(el => el && el.type === 'monitor2d');
  }

  ensureMonitorElement(desk) {
    if (!desk) return null;
    if (!Array.isArray(desk.elements)) {
      desk.elements = [];
    }
    const existing = desk.elements.find(el => el && el.type === 'monitor2d');
    if (existing) return existing;

    const width = Math.max(280, Math.min(640, Math.round((desk.width || 1200) * 0.35)));
    const height = Math.max(200, Math.min(480, Math.round((desk.height || 800) * 0.4)));
    const element = {
      id: `monitor2d_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'monitor2d',
      targetId: null,
      x: Math.max(0, Math.round(((desk.width || 1200) - width) / 2)),
      y: Math.max(0, Math.round(((desk.height || 800) - height) / 2)),
      width,
      height
    };
    desk.elements.push(element);
    return element;
  }

  removeMonitorElement(desk) {
    if (!desk || !Array.isArray(desk.elements)) return;
    desk.elements = desk.elements.filter(el => el.type !== 'monitor2d');
  }

  handleDragStart(e, startCell, grid, getCurrentVisibility, toggleVisibility) {
    e.preventDefault();
    
    const itemType = grid.dataset.itemType;
    const itemId = startCell.dataset.itemId;
    const startValue = getCurrentVisibility(itemType, itemId);
    
    this.dragState = {
      isDragging: true,
      isSelecting: !startValue, // Si déjà actif, on désélectionne
      startCell: startCell,
      grid: grid,
      itemType: itemType,
      getCurrentVisibility: getCurrentVisibility,
      toggleVisibility: toggleVisibility
    };

    // Appliquer immédiatement sur la première cellule
    this.toggleCell(startCell);

    const handleMouseMove = (e) => this.handleDragMove(e);
    const handleMouseUp = () => this.handleDragEnd(handleMouseMove, handleMouseUp);

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  }

  handleDragMove(e) {
    if (!this.dragState.isDragging) return;

    const target = document.elementFromPoint(e.clientX, e.clientY);
    if (!target || !target.classList.contains('scenes-button-cell')) return;
    if (target.parentElement !== this.dragState.grid) return;

    this.toggleCell(target);
  }

  toggleCell(cell) {
    const itemId = cell.dataset.itemId;
    const { itemType, isSelecting, getCurrentVisibility, toggleVisibility } = this.dragState;
    
    const currentValue = getCurrentVisibility(itemType, itemId);
    
    if ((isSelecting && !currentValue) || (!isSelecting && currentValue)) {
      toggleVisibility(itemType, itemId, isSelecting);
      cell.classList.toggle('active', isSelecting);
    }
  }

  handleDragEnd(mouseMoveHandler, mouseUpHandler) {
    this.dragState.isDragging = false;
    document.removeEventListener('mousemove', mouseMoveHandler);
    document.removeEventListener('mouseup', mouseUpHandler);
  }

  bulkToggleButtonsMatrix(matrix, getCurrentVisibility, toggleVisibility, forceValue) {
    if (!matrix) return;

    const grids = matrix.querySelectorAll('.scenes-buttons-grid');
    grids.forEach(grid => {
      const itemType = grid.dataset.itemType;
      grid.querySelectorAll('.scenes-button-cell').forEach(cell => {
        const itemId = cell.dataset.itemId;
        const isActive = getCurrentVisibility(itemType, itemId);

        if (forceValue && !isActive) {
          toggleVisibility(itemType, itemId, true);
          cell.classList.add('active');
        } else if (!forceValue && isActive) {
          toggleVisibility(itemType, itemId, false);
          cell.classList.remove('active');
        }
      });
    });
  }

  isLinksModeActive(sceneId) {
    if (!this.linksMode) return false;
    if (sceneId === undefined || sceneId === null) return false;
    return String(this.linksModeSceneId) === String(sceneId);
  }

  markScenesDirty() {
    const scenesManager = window.dmxApp?.scenesManager;
    if (scenesManager) {
      scenesManager.pendingSave = true;
    }
  }

  enableSceneLinksMode(scene) {
    if (!scene) return;
    const dmxApp = window.dmxApp;
    const linksManager = dmxApp?.linksManager;
    if (!linksManager) return;

    // Première fois qu'on entre en mode LINKS : sauvegarder les links globaux
    if (!this.linksMode) {
      this.linksModePreviousLinks = JSON.parse(JSON.stringify(this.store.links || []));
      // Configurer le callback pour mettre à jour scene.links en temps réel
      linksManager.onLinksChanged = (linksSnapshot) => {
        const activeScene = this.findSceneById(this.linksModeSceneId);
        if (activeScene) {
          activeScene.links = JSON.parse(JSON.stringify(linksSnapshot || []));
          this.markScenesDirty();
        }
      };
    } else {
      // On change de scène en mode LINKS
      // ⚠️ CRUCIAL : NE PAS sauvegarder ici car store.links a déjà été écrasé par api.recallScene
      // La sauvegarde a déjà été faite dans setPrimaryScene() AVANT l'appel à api.recallScene
      // Si on sauvegarde ici depuis store.links, on écraserait sceneA.links avec sceneB.links !
      const previousScene = this.findSceneById(this.linksModeSceneId);
      if (previousScene && String(previousScene.id) !== String(scene.id)) {
        debug.verbose(`⏭️ Changement de scène en mode LINKS : sauvegarde déjà effectuée dans setPrimaryScene pour scène ${previousScene.id}`);
      }
    }

    this.linksMode = true;
    this.linksModeSceneId = String(scene.id);

    if (!Array.isArray(scene.links)) {
      scene.links = [];
    }

    // Charger les links de la nouvelle scène
    this.store.links = JSON.parse(JSON.stringify(scene.links));
    debug.verbose(`📂 Links chargés pour scène ${scene.id}:`, this.store.links.length);

    // S'assurer que chaque link a une structure complète (couleur, active params)
    this.store.links.forEach(link => linksManager.ensureLinkStructure(link));

    // Sélectionner un link par défaut
    if (this.store.links.length === 0) {
      const newLinkId = linksManager.createLink();
      linksManager.currentEditingLinkId = newLinkId;
      debug.info(`➕ Nouveau link créé pour scène ${scene.id}:`, newLinkId);
    } else {
      const existingLinks = this.store.links;
      const current = existingLinks.find(link => link.id === linksManager.currentEditingLinkId);
      linksManager.currentEditingLinkId = current ? current.id : existingLinks[0].id;
      debug.verbose(`🎯 Link sélectionné:`, linksManager.currentEditingLinkId);
    }

    this.syncSceneLinks(scene);
  }

  disableSceneLinksMode(restore = true) {
    if (!this.linksMode) return;

    // Sauvegarder les links de la scène active avant de sortir
    const activeScene = this.findSceneById(this.linksModeSceneId);
    if (activeScene) {
      activeScene.links = JSON.parse(JSON.stringify(this.store.links || []));
      debug.verbose(`💾 Links sauvegardés pour scène ${activeScene.id} à la sortie:`, activeScene.links.length);
    }

    const linksManager = window.dmxApp?.linksManager;
    if (linksManager) {
      linksManager.currentEditingLinkId = null;
      linksManager.onLinksChanged = null;
    }

    // Restaurer les links globaux
    if (restore && this.linksModePreviousLinks !== null) {
      this.store.links = JSON.parse(JSON.stringify(this.linksModePreviousLinks));
      debug.verbose(`🔄 Links globaux restaurés:`, this.store.links.length);
    }

    this.linksMode = false;
    this.linksModeSceneId = null;
    this.linksModePreviousLinks = null;
  }

  syncSceneLinks(scene) {
    if (!scene) return;
    scene.links = JSON.parse(JSON.stringify(this.store.links || []));
    this.markScenesDirty();
  }

  handleSceneLinkToggle(scene, fixtureId, paramName, { silent = false } = {}) {
    if (!scene) return;
    const dmxApp = window.dmxApp;
    const linksManager = dmxApp?.linksManager;
    if (!linksManager) return;

    if (!linksManager.currentEditingLinkId) {
      const newLinkId = linksManager.createLink();
      linksManager.currentEditingLinkId = newLinkId;
      // Synchroniser immédiatement pour que le nouveau link soit dans scene.links
      this.syncSceneLinks(scene);
    }

    const linkId = linksManager.currentEditingLinkId;
    if (!linkId) return;

    // Vérifier que le link existe toujours
    const linkStillExists = this.store.links.find(l => l && l.id === linkId);
    if (!linkStillExists) {
      console.warn('Le link actif a disparu, création d\'un nouveau link');
      const newLinkId = linksManager.createLink();
      linksManager.currentEditingLinkId = newLinkId;
      this.syncSceneLinks(scene);
    }

    const toggleResult = linksManager.toggleFixtureParamInLink(linksManager.currentEditingLinkId, fixtureId, paramName);
    if (toggleResult.changed) {
      this.syncSceneLinks(scene);
      if (!silent) {
        setTimeout(() => {
          if (this.isLinksModeActive(scene.id)) {
            this.renderEditor();
          }
        }, 0);
      }
    }
  }

  handleSceneLinkFixtureToggle(scene, fixture) {
    if (!scene || !fixture) return;
    const linksManager = window.dmxApp?.linksManager;
    if (!linksManager) return;
    
    if (!linksManager.currentEditingLinkId) {
      const newLinkId = linksManager.createLink();
      linksManager.currentEditingLinkId = newLinkId;
      this.syncSceneLinks(scene);
    }
    
    const linkId = linksManager.currentEditingLinkId;
    const link = this.store.links.find(l => l && l.id === linkId);
    if (!link) return;
    
    const paramNames = linksManager.getFixtureParams(fixture) || [];
    if (!paramNames.length) return;
    
    // Vérifier si la fixture est déjà dans le link
    const fixtureIdStr = String(fixture.id);
    const existingEntry = link.fixtures.find(f => String(f.fixtureId) === fixtureIdStr);
    const isRemoving = existingEntry && Object.values(existingEntry.paramMapping || {}).some(v => v);
    
    if (isRemoving) {
      // Retirer tous les paramètres de la fixture
      paramNames.forEach((paramName, index) => {
        const isLast = index === paramNames.length - 1;
        this.handleSceneLinkToggle(scene, fixture.id, paramName, { silent: !isLast });
      });
      return;
    }
    
    // Ajouter la fixture : vérifier si même type que la fixture de base
    const baseFixture = link.fixtures[0] ? 
      this.store.setup?.fixtures?.find(f => String(f.id) === String(link.fixtures[0].fixtureId)) : 
      null;
    
    if (!baseFixture || fixture.type === baseFixture.type || link.fixtures.length === 0) {
      // Même type ou première fixture : mapping automatique 1:1
      paramNames.forEach((paramName, index) => {
        const isLast = index === paramNames.length - 1;
        this.handleSceneLinkToggle(scene, fixture.id, paramName, { silent: !isLast });
      });
    } else {
      // Type différent : afficher le modal de mapping
      debug.verbose('🔗 Ouverture du modal de mapping pour fixture', fixture.id);
      if (typeof linksManager.showParamMappingModal === 'function') {
        linksManager.showParamMappingModal(linkId, fixture.id);
      } else {
        alert('Cette fixture a un nombre de canaux différent de la fixture de base. Mapping manuel nécessaire.');
      }
    }
  }

  propagateSceneLinkValue(scene, fixture, paramName, value) {
    if (!scene || !fixture || !paramName) return;
    
    debug.verbose(`🔗 propagateSceneLinkValue: fixture=${fixture.id}, param=${paramName}, value=${value}`);
    
    // Utiliser les links de la scène s'ils existent, sinon utiliser les links globaux
    const linksToUse = (Array.isArray(scene.links) && scene.links.length > 0) 
      ? scene.links 
      : (Array.isArray(this.store.links) ? this.store.links : []);
    
    debug.verbose(`🔗 Nombre de links disponibles: ${linksToUse.length}`);
    
    if (linksToUse.length === 0) return;

    // Fonction de normalisation pour comparaison case-insensitive
    const normalizeParamName = (name) => String(name).trim().toLowerCase();
    const normalizedParamName = normalizeParamName(paramName);

    // Trouver le link qui contient cette fixture
    const fixtureIdStr = String(fixture.id);
    let link = null;
    let sourceFixtureInLink = null;
    let baseParam = null;
    
    for (const l of linksToUse) {
      if (!l || !Array.isArray(l.fixtures)) continue;
      sourceFixtureInLink = l.fixtures.find(f => String(f.fixtureId) === fixtureIdStr);
      if (sourceFixtureInLink) {
        link = l;
        debug.verbose(`🔗 Link trouvé pour fixture ${fixtureIdStr}:`, link.id || 'no-id');
        // Trouver le baseParam correspondant au paramName dans le paramMapping
        // TOUTES les fixtures (y compris la première) ont un paramMapping
        // Comparaison case-insensitive pour gérer les variations de casse
        const mapping = sourceFixtureInLink.paramMapping || {};
        debug.verbose(`🔗 Mapping de la fixture:`, mapping);
        debug.verbose(`🔗 Recherche de paramName="${paramName}" (normalized="${normalizedParamName}")`);
        for (const [bp, tp] of Object.entries(mapping)) {
          debug.verbose(`🔗   Comparaison: "${tp}" (normalized="${normalizeParamName(tp)}") === "${normalizedParamName}" ?`);
          if (normalizeParamName(tp) === normalizedParamName) {
            baseParam = bp;
            debug.verbose(`🔗 ✅ BaseParam trouvé: ${baseParam}`);
            break;
          }
        }
        if (!baseParam) {
          debug.warn(`🔗 ❌ BaseParam NON trouvé pour paramName="${paramName}"`);
        }
        break;
      }
    }
    
    if (!link || !sourceFixtureInLink || !baseParam) {
      debug.warn(`🔗 ❌ Propagation annulée: link=${!!link}, sourceFixture=${!!sourceFixtureInLink}, baseParam=${baseParam}`);
      return;
    }
    
    debug.verbose(`🔗 ✅ Propagation démarrée avec baseParam="${baseParam}"`);
    debug.verbose(`🔗 Link.fixtures:`, link.fixtures);
    debug.verbose(`🔗 Nombre de fixtures dans le link: ${link.fixtures ? link.fixtures.length : 'undefined'}`);
    debug.verbose(`🔗 Type de link.fixtures:`, typeof link.fixtures, Array.isArray(link.fixtures));

    const ensureSceneFixtureState = (fixtureId) => {
      if (!scene.fixtureStates) scene.fixtureStates = {};
      if (!scene.fixtureStates[fixtureId]) scene.fixtureStates[fixtureId] = {};
      if (!scene.activeParams) scene.activeParams = {};
    };

    const updateFixtureParam = (targetFixtureId, targetParamFromMapping) => {
      if (!targetParamFromMapping) return;
      
      // Trouver la fixture cible pour obtenir son vrai nom de paramètre
      const targetFixture = this.store.setup.fixtures.find(f => String(f.id) === String(targetFixtureId));
      if (!targetFixture) {
        debug.warn(`🔗 ❌ Fixture ${targetFixtureId} non trouvée`);
        return;
      }
      
      // Trouver l'index du canal correspondant au targetParam dans la définition de la fixture
      const fixtureType = this.store.fixtureTypes.find(ft => 
        this.normalizeFixtureType(ft.name) === this.normalizeFixtureType(targetFixture.type)
      );
      
      let realParamName = targetParamFromMapping; // Par défaut, utiliser celui du mapping
      
      if (fixtureType && fixtureType.channels) {
        // Chercher le canal avec le nom correspondant (case-insensitive)
        const normalizeParam = (name) => String(name).trim().toLowerCase();
        const normalizedTarget = normalizeParam(targetParamFromMapping);
        
        const channelIndex = fixtureType.channels.findIndex(ch => 
          normalizeParam(ch.name) === normalizedTarget
        );
        
        if (channelIndex !== -1) {
          // Utiliser getChannelParamName pour obtenir le vrai nom du paramètre
          realParamName = this.getChannelParamName(targetFixture, channelIndex) || targetParamFromMapping;
          debug.verbose(`🔗 Canal trouvé à l'index ${channelIndex}, nom réel: "${realParamName}"`);
        } else {
          debug.warn(`🔗 ⚠️ Canal non trouvé pour "${targetParamFromMapping}", utilisation du nom du mapping`);
        }
      }
      
      ensureSceneFixtureState(targetFixtureId);
      // Stocker avec le vrai nom du paramètre
      scene.fixtureStates[targetFixtureId][realParamName] = value;
      scene.activeParams[`${targetFixtureId}.${realParamName}`] = true;
      
      debug.verbose(`🔗 ✅ Mise à jour fixture ${targetFixtureId}: ${realParamName}=${value}`);
      
      // Mettre à jour l'affichage avec le vrai nom
      this.updateSceneChannelButtonVisual(targetFixtureId, realParamName, value, scene);
    };

    debug.verbose(`🔗 AVANT BOUCLE: link.fixtures =`, link.fixtures);
    debug.verbose(`🔗 AVANT BOUCLE: Array.isArray(link.fixtures) =`, Array.isArray(link.fixtures));
    debug.verbose(`🔗 AVANT BOUCLE: typeof link.fixtures =`, typeof link.fixtures);
    debug.verbose(`🔗 AVANT BOUCLE: link.fixtures.length =`, link.fixtures ? link.fixtures.length : 'undefined');
    
    if (!Array.isArray(link.fixtures)) {
      debug.warn(`🔗 ❌ ERREUR: link.fixtures n'est pas un tableau !`);
      return;
    }
    
    debug.verbose(`🔗 ✅ Démarrage de la boucle forEach sur ${link.fixtures.length} fixtures`);

    link.fixtures.forEach((entry, index) => {
      debug.verbose(`🔗 🔄 ITÉRATION ${index}: entry =`, entry);
      const targetFixtureId = entry.fixtureId;
      
      // Ne pas propager vers la fixture source
      if (String(targetFixtureId) === fixtureIdStr) {
        debug.verbose(`🔗 ⏭️ Skip fixture source ${targetFixtureId} (index ${index})`);
        return;
      }
      
      const mapping = entry.paramMapping || {};
      // Toutes les fixtures utilisent leur paramMapping pour obtenir le targetParam
      const targetParam = mapping[baseParam] || null;
      
      debug.verbose(`🔗 Propagation vers fixture ${targetFixtureId} (index ${index}): baseParam="${baseParam}" → targetParam du mapping="${targetParam}"`);

      updateFixtureParam(targetFixtureId, targetParam);
    });
    
    debug.verbose(`🔗 Propagation terminée pour ${link.fixtures ? link.fixtures.length : 0} fixtures`);
  }

  updateSceneChannelButtonVisual(fixtureId, paramName, value, scene) {
    if (!paramName) return;
    
    // Recherche case-insensitive des boutons
    const normalizedParamName = String(paramName).trim().toLowerCase();
    const allButtons = document.querySelectorAll(`.scenes-channel-button[data-fixture-id="${fixtureId}"]`);
    const buttons = Array.from(allButtons).filter(button => {
      const btnParamName = button.dataset.paramName;
      return btnParamName && String(btnParamName).trim().toLowerCase() === normalizedParamName;
    });
    
    buttons.forEach(button => {
      button.dataset.channelValue = String(Math.round(value));
      const valueSpan = button.querySelector('.scenes-channel-value');
      if (valueSpan) {
        valueSpan.textContent = Math.round(value);
      }
      this.applyChannelButtonStylesFromDataset(button);
      this.updateFixtureLabelForButton(button, scene);
    });
  }

  getSceneLinkMembership(scene) {
    const membership = {
      fixtures: new Map(),
      params: new Map()
    };

    if (!scene || !Array.isArray(scene.links)) return membership;

    scene.links.forEach(link => {
      if (!link || !Array.isArray(link.fixtures)) return;
      const linkColor = link.color || '#ff6b6b';
      link.fixtures.forEach((fixtureInLink, index) => {
        if (!fixtureInLink) return;
        const fixtureIdStr = String(fixtureInLink.fixtureId);
        if (!membership.fixtures.has(fixtureIdStr)) {
          membership.fixtures.set(fixtureIdStr, new Set());
        }
        membership.fixtures.get(fixtureIdStr).add(link.id);

        const mapping = fixtureInLink.paramMapping || {};
        Object.entries(mapping).forEach(([baseParam, targetParam]) => {
          if (!targetParam) return;
          const key = `${fixtureIdStr}:${targetParam}`;
          membership.params.set(key, {
            linkId: link.id,
            color: linkColor,
            baseParam,
            isBase: index === 0 && targetParam === baseParam
          });
        });
      });
    });

    return membership;
  }

  /**
   * MODE: SCENES - Matrice compacte de canaux/fixtures
   */
  renderChannelsMatrix(container, sceneId) {
    const scene = this.findSceneById(sceneId);
    if (!scene) {
      container.innerHTML = '<div class="scenes-editor-empty"><span>Scène introuvable</span></div>';
      return;
    }

    container.innerHTML = '';

    // Panneau de métadonnées de la scène
    const metaPanel = this.buildSceneMetaPanel(scene);
    container.appendChild(metaPanel);

    // Preview Mode Toggle
    const previewModeToggle = document.createElement('div');
    previewModeToggle.className = 'scene-preview-mode-toggle';
    const mode = this.store.scenePreviewMode || 'sceneIsolation';
    previewModeToggle.innerHTML = `
      <label>Preview Mode:</label>
      <button class="preview-mode-btn ${mode === 'sceneIsolation' ? 'active' : ''}" 
              onclick="window.dmxApp.scenesPage.setScenePreviewMode('sceneIsolation')">
        Scene Isolation
      </button>
      <button class="preview-mode-btn ${mode === 'liveContext' ? 'active' : ''}"
              onclick="window.dmxApp.scenesPage.setScenePreviewMode('liveContext')">
        Live Context
      </button>
      <div class="preview-mode-info">
        🔒 Locked channels override scene preview
      </div>
    `;
    container.appendChild(previewModeToggle);

    // Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'scenes-editor-toolbar';
    const selectAllBtn = document.createElement('button');
    selectAllBtn.textContent = 'ALL';
    const selectNoneBtn = document.createElement('button');
    selectNoneBtn.textContent = 'NONE';
    toolbar.appendChild(selectAllBtn);
    toolbar.appendChild(selectNoneBtn);
    const linksBtn = document.createElement('button');
    linksBtn.textContent = 'LINKS';
    const linksManagerAvailable = !!window.dmxApp?.linksManager;
    const isLinksMode = this.isLinksModeActive(scene.id);
    if (isLinksMode) {
      linksBtn.classList.add('active');
    }
    linksBtn.disabled = !linksManagerAvailable;
    if (linksManagerAvailable) {
      linksBtn.onclick = () => {
        if (this.isLinksModeActive(scene.id)) {
          this.disableSceneLinksMode();
        } else {
          this.enableSceneLinksMode(scene);
        }
        this.renderEditor();
      };
    }
    toolbar.appendChild(linksBtn);
    selectAllBtn.disabled = isLinksMode;
    selectNoneBtn.disabled = isLinksMode;
    
    // Bouton SHOW ONLY SELECTED / SHOW ALL
    const showOnlySelectedBtn = document.createElement('button');
    showOnlySelectedBtn.textContent = this.store.showOnlySelectedFixtures ? 'SHOW ALL' : 'SHOW ONLY SELECTED';
    if (this.store.showOnlySelectedFixtures) {
      showOnlySelectedBtn.classList.add('active');
    }
    showOnlySelectedBtn.onclick = () => {
      this.store.showOnlySelectedFixtures = !this.store.showOnlySelectedFixtures;
      localStorage.setItem('showOnlySelectedFixtures', this.store.showOnlySelectedFixtures ? 'true' : 'false');
      this.renderEditor(); // Re-render pour appliquer le filtre
    };
    toolbar.appendChild(showOnlySelectedBtn);
    
    container.appendChild(toolbar);

    // Matrice compacte
    const matrix = document.createElement('div');
    matrix.className = 'scenes-fixtures-matrix';
    if (isLinksMode) {
      matrix.classList.add('links-mode');
    }

    const linksManager = window.dmxApp?.linksManager || null;
    const activeLinkId = isLinksMode ? (linksManager?.currentEditingLinkId || null) : null;
    const sceneLinks = Array.isArray(scene.links) ? scene.links : [];
    if (linksManager && Array.isArray(sceneLinks)) {
      sceneLinks.forEach(link => linksManager.ensureLinkStructure(link));
    }
    const linkMembership = isLinksMode ? this.getSceneLinkMembership(scene) : null;
    const fixtureMembership = linkMembership?.fixtures || null;
    const paramMembership = linkMembership?.params || null;
    const activeLink = isLinksMode && activeLinkId ? sceneLinks.find(link => link && link.id === activeLinkId) : null;
    const activeBaseFixtureId = activeLink?.fixtures?.[0] ? String(activeLink.fixtures[0].fixtureId) : null;

    if (isLinksMode) {
      const linksPaletteContainer = document.createElement('div');
      linksPaletteContainer.className = 'scenes-links-toolbar';

      sceneLinks.forEach((link, index) => {
        const button = document.createElement('button');
        button.className = 'scene-link-button';
        const displayIndex = index + 1;
        button.textContent = String(displayIndex); // Afficher juste le chiffre
        const color = link?.color || '#ff6b6b';
        button.style.setProperty('--link-color', color);
        if (activeLinkId && link.id === activeLinkId) {
          button.classList.add('active');
        }
        button.onclick = () => {
          if (linksManager) {
            linksManager.currentEditingLinkId = link.id;
            this.syncSceneLinks(scene);
            this.renderEditor();
          }
        };
        linksPaletteContainer.appendChild(button);
      });

      const addButton = document.createElement('button');
      addButton.className = 'scene-link-button add';
      addButton.textContent = '+';
      addButton.onclick = () => {
        if (!linksManager) return;
        const newLinkId = linksManager.createLink();
        linksManager.currentEditingLinkId = newLinkId;
        this.syncSceneLinks(scene);
        this.renderEditor();
      };
      linksPaletteContainer.appendChild(addButton);

      toolbar.appendChild(linksPaletteContainer);
    }

    // Grouper par fixture
    const fixtures = this.store.setup?.fixtures || [];
    fixtures.forEach(fx => {
      // En mode LINKS, ne montrer que les fixtures avec au moins un paramètre actif dans la scène
      if (isLinksMode) {
        const hasActiveParams = scene.fixtureStates?.[fx.id] && 
          Object.keys(scene.fixtureStates[fx.id]).length > 0;
        if (!hasActiveParams) {
          return; // Passer cette fixture
        }
      }
      
      // En mode SHOW ONLY SELECTED, ne montrer que les fixtures avec au moins un canal sélectionné
      if (this.store.showOnlySelectedFixtures && !isLinksMode) {
        if (!this.hasFixtureAnySelectedChannelForScene(scene, fx)) {
          return; // Passer cette fixture
        }
      }
      
      const fixtureGroup = document.createElement('div');
      fixtureGroup.className = 'scenes-fixture-group type-' + this.normalizeFixtureType(fx.type);
      const fixtureIdStr = String(fx.id);
      if (isLinksMode) {
        fixtureGroup.classList.add('links-mode-fixture');
        const fixtureLinks = fixtureMembership?.get(fixtureIdStr);
        const isMember = fixtureLinks && fixtureLinks.size > 0;
        if (isMember) {
          fixtureGroup.classList.add('link-member');
          if (fixtureLinks.has(activeLinkId)) {
            fixtureGroup.classList.add('link-active');
            if (activeBaseFixtureId && activeBaseFixtureId === fixtureIdStr) {
              fixtureGroup.classList.add('link-base');
            }
          }
        }
      }

      // Créer un conteneur pour le label divisé en deux parties
      const labelContainer = document.createElement('div');
      labelContainer.className = 'scenes-fixture-label-container';
      
      // Partie gauche : label cliquable pour la sélection
      const label = document.createElement('div');
      label.className = 'scenes-fixture-label clickable';
      label.textContent = fx.name;
      label.dataset.fixtureId = fx.id;
      if (isLinksMode) {
        label.classList.add('links-mode-label');
        // En mode LINKS, cliquer sur le label ajoute TOUS les canaux de la fixture
        label.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.handleSceneLinkFixtureToggle(scene, fx);
        };
      }
      labelContainer.appendChild(label);
      
      // Partie droite : colorpicker pour RGB/RGBW/RGBAW
      const isColorFixture = ['rgb', 'rgbw', 'rgbaw'].includes(this.normalizeFixtureType(fx.type));
      if (isColorFixture && !isLinksMode && window.dmxApp && window.dmxApp.colorPicker) {
        const colorPickerBtn = document.createElement('button');
        colorPickerBtn.className = 'scenes-fixture-colorpicker-btn';
        colorPickerBtn.title = 'Ouvrir le color picker';
        colorPickerBtn.innerHTML = '🎨';
        colorPickerBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          // Appeler le colorpicker avec un callback personnalisé pour mettre à jour la scène
          this.openColorPickerForScene(scene, fx);
        };
        labelContainer.appendChild(colorPickerBtn);
      }
      
      fixtureGroup.appendChild(labelContainer);

      const channelsContainer = document.createElement('div');
      channelsContainer.className = 'scenes-fixture-channels';

      for (let i = 0; i < fx.channelCount; i++) {
        const dmxCh = fx.startAddress + i;
        const channelName = this.getChannelDisplayName(fx, i);
        const channelColor = this.getChannelColor(channelName);
        const channelValue = this.getSceneChannelValue(scene, fx, i);
        const displayValue = Number.isFinite(channelValue) ? Math.round(channelValue) : 0;
        const isSelected = this.isChannelSelectedForScene(scene, dmxCh);

        const button = document.createElement('div');
        button.className = 'scenes-channel-button';
        if (isSelected) button.classList.add('selected');
        button.dataset.channel = String(dmxCh);
        button.dataset.fixtureId = fx.id;
        button.dataset.channelName = channelName;
        button.dataset.channelColor = channelColor || '';
        button.dataset.channelValue = String(displayValue);
        const paramName = this.getChannelParamName(fx, i);
        if (paramName) {
          button.dataset.paramName = paramName;
        }

        button.innerHTML = `
          <span class="scenes-channel-name">${channelName}</span>
          <span class="scenes-channel-value">${displayValue}</span>
        `;

        this.applyChannelButtonStylesFromDataset(button);

        if (isLinksMode) {
          // En mode LINKS : afficher TOUS les groupes de links en couleur simultanément
          const membershipInfo = paramName ? paramMembership?.get(`${fixtureIdStr}:${paramName}`) : null;
          
          if (membershipInfo) {
            // Paramètre appartient à un groupe : afficher avec sa couleur
            button.classList.add('link-member');
            button.style.setProperty('--link-color', membershipInfo.color || '#ff6b6b');
            
            // Si c'est le groupe actuellement sélectionné, ajouter un indicateur
            if (membershipInfo.linkId === activeLinkId) {
              button.classList.add('link-active');
            }
          } else {
            // Paramètre n'appartient à aucun groupe : gris neutre
            button.classList.add('link-available');
          }
          
          button.addEventListener('click', (e) => {
            e.preventDefault();
            if (!paramName) return;
            this.handleSceneLinkToggle(scene, fx.id, paramName);
          });
          button.addEventListener('contextmenu', (e) => e.preventDefault());
        } else {
          let dragStartTime = 0;
          let dragStartPos = { x: 0, y: 0 };
          let isDragging = false;
          let isValueDrag = false;

          const onPointerStart = (e) => {
            const isTouchEvent = e.type.startsWith('touch');
            
            // Sur desktop : clic droit pour éditer la valeur
            if (!isTouchEvent && e.button === 2) {
              e.preventDefault();
              e.stopPropagation();
              // Empêcher le menu contextuel immédiatement et pendant tout le drag
              const preventContext = (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
              };
              button.addEventListener('contextmenu', preventContext);
              document.addEventListener('contextmenu', preventContext);
              // Nettoyer les listeners à la fin du drag (dans handleChannelValueDragStart)
              this.handleChannelValueDragStart(e, button, scene, fx, i);
              return;
            }
            
            // Sur desktop : ignorer si pas clic gauche
            if (!isTouchEvent && e.button !== 0) return;
            
            // Sur touch : prévenir le comportement par défaut
            if (isTouchEvent) {
              e.preventDefault();
            }
            
            dragStartTime = Date.now();
            const coords = this.getEventCoords(e);
            dragStartPos = { x: coords.x, y: coords.y };
            isDragging = false;
            isValueDrag = false;
            
            const handleMove = (moveEvent) => {
              if (isTouchEvent) moveEvent.preventDefault();
              
              const moveCoords = this.getEventCoords(moveEvent);
              const dx = Math.abs(moveCoords.x - dragStartPos.x);
              const dy = Math.abs(moveCoords.y - dragStartPos.y);
              
              if ((dx > 5 || dy > 5) && !isDragging) {
                isDragging = true;
                
                // Sur tactile : le drag sert à modifier la valeur
                // Sur desktop : le drag sert à la sélection multiple
                if (this.isTouchDevice) {
                  isValueDrag = true;
                  this.handleChannelValueDragStart(moveEvent, button, scene, fx, i);
                } else {
                  this.handleChannelDragStart(moveEvent, button, channelsContainer, scene);
                }
                
                this.removePointerListeners(handleMove, handleUp);
              }
            };
            
            const handleUp = () => {
              this.removePointerListeners(handleMove, handleUp);
              
              const clickDuration = Date.now() - dragStartTime;
              
              if (clickDuration < 300 && !isDragging) {
                const result = this.toggleSceneChannel(scene, dmxCh);
                if (result.toggled) {
                  button.classList.toggle('selected');
                  // Mettre à jour le dataset avec la nouvelle valeur
                  if (result.added && typeof result.value === 'number') {
                    button.dataset.channelValue = String(result.value);
                    const valueSpan = button.querySelector('.scenes-channel-value');
                    if (valueSpan) valueSpan.textContent = result.value;
                  }
                  this.applyChannelButtonStylesFromDataset(button);
                  this.updateFixtureLabelForButton(button, scene);
                }
              }
              
              dragStartTime = 0;
              isDragging = false;
              isValueDrag = false;
            };
            
            this.addPointerListeners(null, null, handleMove, handleUp);
          };

          // Ajouter les événements selon le type d'appareil
          if (this.isTouchDevice) {
            button.addEventListener('touchstart', onPointerStart, { passive: false });
          } else {
            button.addEventListener('mousedown', onPointerStart);
            // Empêcher le menu contextuel sur desktop
            button.addEventListener('contextmenu', (e) => e.preventDefault());
          }
        }

        channelsContainer.appendChild(button);
      }
      
      if (isLinksMode) {
        label.onclick = () => this.handleSceneLinkFixtureToggle(scene, fx);
        label.onmousedown = null;
      } else {
        label.onclick = () => {
          const allButtons = Array.from(channelsContainer.querySelectorAll('.scenes-channel-button'));
          const anySelected = allButtons.some(btn => btn.classList.contains('selected'));
          
          // Si au moins un canal est sélectionné, on désélectionne tout
          // Sinon on sélectionne tout
          allButtons.forEach(btn => {
            const dmxCh = parseInt(btn.dataset.channel, 10);
            const isButtonSelected = btn.classList.contains('selected');
            
            if (anySelected) {
              // Désélectionner tous les canaux sélectionnés
              if (isButtonSelected) {
                const result = this.toggleSceneChannel(scene, dmxCh);
                if (result.toggled) {
                  btn.classList.remove('selected');
                  this.applyChannelButtonStylesFromDataset(btn);
                }
              }
            } else {
              // Sélectionner tous les canaux non sélectionnés
              if (!isButtonSelected) {
                const result = this.toggleSceneChannel(scene, dmxCh);
                if (result.toggled) {
                  btn.classList.add('selected');
                  if (result.added && typeof result.value === 'number') {
                    btn.dataset.channelValue = String(result.value);
                    const valueSpan = btn.querySelector('.scenes-channel-value');
                    if (valueSpan) valueSpan.textContent = result.value;
                  }
                  this.applyChannelButtonStylesFromDataset(btn);
                }
              }
            }
          });
          
          this.updateFixtureLabelVisual(label, channelsContainer, scene, fx);
        };

        label.onmousedown = (e) => {
          const allButtons = Array.from(channelsContainer.querySelectorAll('.scenes-channel-button'));
          const allSelected = allButtons.every(btn => btn.classList.contains('selected'));
          
          this.dragState = {
            isDragging: true,
            isSelecting: !allSelected,
            startCell: null,
            grid: channelsContainer,
            scene: scene
          };
          
          e.preventDefault();
        };
      }

      fixtureGroup.appendChild(channelsContainer);
      matrix.appendChild(fixtureGroup);

      this.updateFixtureLabelVisual(label, channelsContainer, scene, fx);
    });

    container.appendChild(matrix);

    selectAllBtn.onclick = () => {
      if (this.isLinksModeActive(scene.id)) return;
      this.bulkToggleSceneChannels(matrix, scene, true);
    };
    selectNoneBtn.onclick = () => {
      if (this.isLinksModeActive(scene.id)) return;
      this.bulkToggleSceneChannels(matrix, scene, false);
    };
  }

  getChannelDisplayName(fixture, channelIndex) {
    const type = this.normalizeFixtureType(fixture?.type);
    
    if (type === 'rgb') {
      const names = ['R', 'G', 'B'];
      return names[channelIndex] || `Ch${channelIndex + 1}`;
    } else if (type === 'rgbw') {
      const names = ['R', 'G', 'B', 'W'];
      return names[channelIndex] || `Ch${channelIndex + 1}`;
    } else if (type === 'rgbaw') {
      const names = ['R', 'G', 'B', 'A', 'W'];
      return names[channelIndex] || `Ch${channelIndex + 1}`;
    } else if (type === 'dimmer' || type === 'virtualdimmer') {
      return 'Dim';
    }

    const definition = this.getFixtureTypeDefinition(fixture);
    const channelDef = definition?.channels?.[channelIndex];
    if (channelDef?.shortName) return channelDef.shortName;
    if (channelDef?.name) return channelDef.name;

    return `Ch${channelIndex + 1}`;
  }

  getChannelColor(channelName) {
    const normalized = (channelName || '').toString().trim().toUpperCase();
    if (normalized === 'DIM') return 'dim';

    const colorMap = {
      'R': '#ff4444',
      'G': '#44ff44',
      'B': '#4444ff'
    };
    return colorMap[normalized] || null;
  }

  getChannelParamName(fixture, channelIndex) {
    const type = this.normalizeFixtureType(fixture?.type);

    if (type === 'rgb') {
      const names = ['Red', 'Green', 'Blue'];
      return names[channelIndex] || null;
    } else if (type === 'rgbw') {
      const names = ['Red', 'Green', 'Blue', 'White'];
      return names[channelIndex] || null;
    } else if (type === 'rgbaw') {
      const names = ['Red', 'Green', 'Blue', 'Amber', 'White'];
      return names[channelIndex] || null;
    } else if (type === 'dimmer' || type === 'virtualdimmer') {
      return 'Intensity';
    }

    const definition = this.getFixtureTypeDefinition(fixture);
    const channelDef = definition?.channels?.[channelIndex];
    if (channelDef?.name) return channelDef.name;

    return null;
  }
  
  getChannelIndexFromParam(fixture, paramName) {
    if (!fixture || !paramName) return -1;
    
    const type = this.normalizeFixtureType(fixture?.type);

    if (type === 'rgb') {
      const names = ['Red', 'Green', 'Blue'];
      return names.indexOf(paramName);
    } else if (type === 'rgbw') {
      const names = ['Red', 'Green', 'Blue', 'White'];
      return names.indexOf(paramName);
    } else if (type === 'rgbaw') {
      const names = ['Red', 'Green', 'Blue', 'Amber', 'White'];
      return names.indexOf(paramName);
    } else if (type === 'dimmer' || type === 'virtualdimmer') {
      return paramName === 'Intensity' ? 0 : -1;
    }

    const definition = this.getFixtureTypeDefinition(fixture);
    if (definition?.channels) {
      return definition.channels.findIndex(ch => ch.name === paramName);
    }

    return -1;
  }

  getFixtureTypeDefinition(fixture) {
    if (!fixture) return null;
    const typeName = this.normalizeFixtureType(fixture.type);
    const fixtureTypes = this.store.fixtureTypes || [];
    return fixtureTypes.find(ft => this.normalizeFixtureType(ft.name) === typeName) || null;
  }

  normalizeFixtureType(type) {
    if (type === undefined || type === null) return '';
    return String(type).toLowerCase();
  }

  findSceneById(sceneId) {
    const scenes = this.store.scenes || [];
    return scenes.find(scene => String(scene.id) === String(sceneId)) || null;
  }

  getFixtureById(fixtureId) {
    const fixtures = this.store.setup?.fixtures || [];
    return fixtures.find(fx => String(fx.id) === String(fixtureId)) || null;
  }

  getSceneChannelValue(scene, fixture, channelIndex) {
    if (!scene || !fixture) return 0;

    const dmxAddress = (fixture.startAddress || 1) + channelIndex;

    const fixtureStates = scene.fixtureStates || {};
    const fixtureState = fixtureStates[fixture.id];
    if (fixtureState) {
      const paramName = this.getChannelParamName(fixture, channelIndex);
      if (paramName) {
        const value = this.getCaseInsensitiveValue(fixtureState, paramName);
        if (typeof value === 'number') {
          return value;
        }
      }
    }

    if (Array.isArray(scene.values) && scene.values.length >= dmxAddress) {
      const value = scene.values[dmxAddress - 1];
      if (typeof value === 'number') {
        return value;
      }
    }

    return 0;
  }

  getCaseInsensitiveValue(object, key) {
    if (!object || !key) return undefined;
    if (Object.prototype.hasOwnProperty.call(object, key)) {
      return object[key];
    }
    const lowerKey = key.toLowerCase();
    for (const [entryKey, value] of Object.entries(object)) {
      if (entryKey.toLowerCase() === lowerKey) {
        return value;
      }
    }
    return undefined;
  }

  getFixtureChannelValues(scene, fixture) {
    const values = [];
    const count = fixture?.channelCount || 0;
    for (let i = 0; i < count; i++) {
      values.push(this.getSceneChannelValue(scene, fixture, i));
    }
    return values;
  }

  /**
   * Ouvrir le color picker pour une fixture RGB/RGBW dans l'éditeur de scènes
   */
  openColorPickerForScene(scene, fixture) {
    if (!window.dmxApp || !window.dmxApp.colorPicker) return;
    
    const colorPicker = window.dmxApp.colorPicker;
    
    // Sauvegarder l'ancienne méthode applyColorToFixture
    const originalApplyColor = colorPicker.applyColorToFixture.bind(colorPicker);
    
    // Throttle pour le recallScene (10Hz max, cohérent avec les autres paramètres)
    let lastRecallTime = 0;
    const RECALL_THROTTLE_MS = 100;
    
    // Intercepter applyColorToFixture pour mettre à jour la scène
    colorPicker.applyColorToFixture = (r, g, b) => {
      // Appeler la méthode originale pour mettre à jour les canaux DMX
      originalApplyColor(r, g, b);
      
      // Mettre à jour les canaux de couleur dans la scène
      const type = this.normalizeFixtureType(fixture.type);
      
      if (!scene.fixtureStates) {
        scene.fixtureStates = {};
      }
      if (!scene.fixtureStates[fixture.id]) {
        scene.fixtureStates[fixture.id] = {};
      }
      
      const fixtureState = scene.fixtureStates[fixture.id];
      
      // Mettre à jour selon le type
      if (type === 'rgb' || type === 'rgbw' || type === 'rgbaw') {
        fixtureState.Red = r;
        fixtureState.Green = g;
        fixtureState.Blue = b;
        
        // Propager chaque couleur aux autres paramètres liés par les links
        this.propagateSceneLinkValue(scene, fixture, 'Red', r);
        this.propagateSceneLinkValue(scene, fixture, 'Green', g);
        this.propagateSceneLinkValue(scene, fixture, 'Blue', b);
        
        // Pour RGBW, ne pas modifier le canal W
        // Pour RGBAW, ne pas modifier les canaux A et W
      }
      
      // Marquer comme modifié (sauvegarde à la fermeture du color picker)
      this.markScenesDirty();
      
      // Rappeler la scène avec throttle (10Hz max, cohérent avec les autres paramètres)
      const now = Date.now();
      if (now - lastRecallTime >= RECALL_THROTTLE_MS) {
        lastRecallTime = now;
        const api = this.getApi();
        if (api && api.recallScene) {
          api.recallScene(scene.id, true);
        }
      }
      
      // Rafraîchir l'affichage
      this.renderEditor();
    };
    
    // Ouvrir le colorpicker
    colorPicker.open(fixture.id);
    
    // Restaurer l'ancienne méthode quand le colorpicker se ferme
    const originalClose = colorPicker.close.bind(colorPicker);
    colorPicker.close = () => {
      colorPicker.applyColorToFixture = originalApplyColor;
      colorPicker.close = originalClose;
      
      // Envoyer un dernier recallScene pour appliquer la couleur finale
      const api = this.getApi();
      if (api && api.recallScene) {
        api.recallScene(scene.id, true);
      }
      
      // Sauvegarder uniquement à la fermeture du color picker
      this.debouncedPersistScenes();
      
      originalClose();
    };
  }

  computeFixtureColor(scene, fixture) {
    if (!scene || !fixture) return null;

    const type = this.normalizeFixtureType(fixture.type);
    const values = this.getFixtureChannelValues(scene, fixture);

    if (type === 'dimmer' || type === 'virtualdimmer') {
      const intensity = this.clamp(values[0] ?? 0, 0, 255);
      const background = `rgb(${intensity}, ${intensity}, ${intensity})`;
      const textColor = intensity > 160 ? '#000' : '#fff';
      return { background, textColor };
    }

    if (type === 'rgb' || type === 'rgbw' || type === 'rgbaw') {
      const r = this.clamp(values[0] ?? 0, 0, 255);
      const g = this.clamp(values[1] ?? 0, 0, 255);
      const b = this.clamp(values[2] ?? 0, 0, 255);
      const background = `rgb(${r}, ${g}, ${b})`;
      const textColor = this.getReadableTextColor(r, g, b);
      return { background, textColor };
    }

    return null;
  }

  getReadableTextColor(r, g, b) {
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return luminance > 160 ? '#000' : '#fff';
  }

  clamp(value, min, max) {
    const numeric = typeof value === 'number' ? value : parseFloat(value);
    if (Number.isNaN(numeric)) return min;
    return Math.min(Math.max(numeric, min), max);
  }

  hexToRgb(hex) {
    if (!hex) return null;
    let sanitized = hex.replace('#', '').trim();
    if (sanitized.length === 3) {
      sanitized = sanitized.split('').map(ch => ch + ch).join('');
    }
    if (sanitized.length !== 6) return null;

    const value = parseInt(sanitized, 16);
    if (Number.isNaN(value)) return null;

    return {
      r: (value >> 16) & 255,
      g: (value >> 8) & 255,
      b: value & 255
    };
  }

  mixColors(colorA, colorB, ratio) {
    const clampRatio = Math.min(Math.max(ratio, 0), 1);
    return {
      r: Math.round(colorA.r * (1 - clampRatio) + colorB.r * clampRatio),
      g: Math.round(colorA.g * (1 - clampRatio) + colorB.g * clampRatio),
      b: Math.round(colorA.b * (1 - clampRatio) + colorB.b * clampRatio)
    };
  }

  applyChannelButtonStylesFromDataset(button) {
    if (!button) return;

    const rawColor = button.dataset.channelColor || '';
    const channelName = (button.dataset.channelName || '').toLowerCase();
    const value = parseInt(button.dataset.channelValue || '0', 10) || 0;
    const isSelected = button.classList.contains('selected');

    if (rawColor && rawColor !== 'dim') {
      this.applyChannelButtonStyles(button, rawColor, value, isSelected);
    } else if (rawColor === 'dim' || channelName === 'dim') {
      this.applyDimChannelStyles(button, value, isSelected);
    } else {
      button.style.background = '';
      button.style.borderColor = '';
      button.style.color = '';
    }
  }

  applyChannelButtonStyles(button, channelColor, channelValue, isSelected) {
    const rgb = this.hexToRgb(channelColor);
    if (!rgb) {
      button.style.background = '';
      button.style.borderColor = '';
      button.style.color = '';
      return;
    }

    const normalized = this.clamp(channelValue, 0, 255) / 255;
    const base = { r: 28, g: 28, b: 28 };

    if (isSelected) {
      // Sélectionné : fond coloré
      const ratio = Math.max(0.6, normalized);
      const mixed = this.mixColors(base, rgb, ratio);
      const borderMix = this.mixColors(base, rgb, Math.min(1, ratio + 0.2));
      button.style.background = `rgb(${mixed.r}, ${mixed.g}, ${mixed.b})`;
      button.style.borderColor = `rgb(${borderMix.r}, ${borderMix.g}, ${borderMix.b})`;
      button.style.color = this.getReadableTextColor(mixed.r, mixed.g, mixed.b);
    } else {
      // Désélectionné : bordure colorée uniquement, fond neutre
      const borderRatio = Math.max(0.5, normalized);
      const borderMix = this.mixColors(base, rgb, borderRatio);
      button.style.background = '#333';
      button.style.borderColor = `rgb(${borderMix.r}, ${borderMix.g}, ${borderMix.b})`;
      button.style.borderWidth = '2px';
      button.style.color = '#ccc';
    }
  }

  applyDimChannelStyles(button, channelValue, isSelected) {
    const normalized = this.clamp(channelValue, 0, 255) / 255;
    const base = { r: 28, g: 28, b: 28 };
    const white = { r: 255, g: 255, b: 255 };

    if (isSelected) {
      // Sélectionné : fond blanc/gris
      const ratio = Math.max(0.6, normalized);
      const mixed = this.mixColors(base, white, ratio);
      const borderMix = this.mixColors(base, white, Math.min(1, ratio + 0.15));
      button.style.background = `rgb(${mixed.r}, ${mixed.g}, ${mixed.b})`;
      button.style.borderColor = `rgb(${borderMix.r}, ${borderMix.g}, ${borderMix.b})`;
      button.style.color = this.getReadableTextColor(mixed.r, mixed.g, mixed.b);
    } else {
      // Désélectionné : bordure blanche uniquement, fond neutre
      const borderRatio = Math.max(0.4, normalized * 0.8);
      const borderMix = this.mixColors(base, white, borderRatio);
      button.style.background = '#333';
      button.style.borderColor = `rgb(${borderMix.r}, ${borderMix.g}, ${borderMix.b})`;
      button.style.borderWidth = '2px';
      button.style.color = '#ccc';
    }
  }

  updateFixtureLabelForButton(button, scene) {
    const group = button?.closest('.scenes-fixture-group');
    if (!group) return;
    const label = group.querySelector('.scenes-fixture-label');
    const channelsContainer = group.querySelector('.scenes-fixture-channels');
    const fixtureId = label?.dataset.fixtureId;
    const fixture = this.getFixtureById(fixtureId);
    if (!label || !channelsContainer || !fixture) return;

    this.updateFixtureLabelVisual(label, channelsContainer, scene, fixture);
  }

  updateFixtureLabelVisual(label, channelsContainer, scene, fixture) {
    if (!label || !channelsContainer) return;

    const buttons = Array.from(channelsContainer.querySelectorAll('.scenes-channel-button'));
    if (buttons.length === 0) {
      label.classList.remove('active');
      label.style.background = '';
      label.style.color = '';
      return;
    }

    // Le label est actif dès qu'au moins un canal est sélectionné
    const anySelected = buttons.some(btn => btn.classList.contains('selected'));
    label.classList.toggle('active', anySelected);

    if (anySelected) {
      const colorInfo = this.computeFixtureColor(scene, fixture);
      if (colorInfo) {
        label.style.background = colorInfo.background;
        label.style.color = colorInfo.textColor;
      } else {
        label.style.background = '';
        label.style.color = '';
      }
    } else {
      label.style.background = '';
      label.style.color = '';
    }
  }

  updateAllFixtureLabels(matrix, scene) {
    if (!matrix) return;
    const groups = matrix.querySelectorAll('.scenes-fixture-group');
    groups.forEach(group => {
      const label = group.querySelector('.scenes-fixture-label');
      const channelsContainer = group.querySelector('.scenes-fixture-channels');
      const fixtureId = label?.dataset.fixtureId;
      const fixture = this.getFixtureById(fixtureId);
      if (label && channelsContainer && fixture) {
        this.updateFixtureLabelVisual(label, channelsContainer, scene, fixture);
      }
    });
  }

  bulkToggleSceneChannels(matrix, scene, forceValue) {
    if (!matrix || !scene) return;

    const buttons = matrix.querySelectorAll('.scenes-channel-button');
    buttons.forEach(button => {
      const dmxCh = parseInt(button.dataset.channel, 10);
      if (Number.isNaN(dmxCh)) return;
      const isSelected = button.classList.contains('selected');

      if (forceValue && !isSelected) {
        const result = this.toggleSceneChannel(scene, dmxCh);
        if (result.toggled) {
          button.classList.add('selected');
          if (result.added && typeof result.value === 'number') {
            button.dataset.channelValue = String(result.value);
            const valueSpan = button.querySelector('.scenes-channel-value');
            if (valueSpan) valueSpan.textContent = result.value;
          }
          this.applyChannelButtonStylesFromDataset(button);
        }
      } else if (!forceValue && isSelected) {
        const result = this.toggleSceneChannel(scene, dmxCh);
        if (result.toggled) {
          button.classList.remove('selected');
          this.applyChannelButtonStylesFromDataset(button);
        }
      }
    });

    this.updateAllFixtureLabels(matrix, scene);
  }

  getBaseSet() {
    if (this.app?.setsManager?.getBaseSet) {
      return this.app.setsManager.getBaseSet();
    }
    const sets = this.store.sets || [];
    return sets.find(set => set && (set.isBase || String(set.id) === 'set_base_deck')) || null;
  }

  removeParamFromSceneLinks(scene, fixtureId, paramName) {
    if (!scene || !Array.isArray(scene.links)) return;
    
    const linksManager = window.dmxApp?.linksManager;
    let hasChanges = false;
    
    scene.links.forEach(link => {
      if (!link || !Array.isArray(link.fixtures)) return;
      
      link.fixtures.forEach(entry => {
        if (String(entry.fixtureId) !== String(fixtureId)) return;
        if (!entry.paramMapping) return;
        
        // Retirer le paramètre du mapping
        Object.keys(entry.paramMapping).forEach(baseParam => {
          if (entry.paramMapping[baseParam] === paramName) {
            delete entry.paramMapping[baseParam];
            hasChanges = true;
          }
        });
      });
      
      // Nettoyer le link (retirer les fixtures vides)
      if (linksManager && hasChanges) {
        linksManager.cleanupLink(link);
      }
    });
    
    if (hasChanges) {
      this.markScenesDirty();
    }
  }

  toggleSceneChannel(scene, dmxChannel) {
    // Trouver la fixture et le paramètre correspondant à ce canal DMX
    const result = this.findFixtureAndParamByDmxChannel(dmxChannel);
    if (!result) return { toggled: false };
    
    const { fixture, channelName } = result;
    
    // Initialiser fixtureStates si nécessaire
    if (!scene.fixtureStates) scene.fixtureStates = {};
    if (!scene.fixtureStates[fixture.id]) scene.fixtureStates[fixture.id] = {};
    
    // Toggle : Ajouter ou retirer de fixtureStates
    if (scene.fixtureStates[fixture.id].hasOwnProperty(channelName)) {
      // Déjà présent : retirer
      delete scene.fixtureStates[fixture.id][channelName];
      
      // Retirer aussi de activeParams
      if (scene.activeParams) {
        const paramKey = `${fixture.id}.${channelName}`;
        delete scene.activeParams[paramKey];
      }
      
      // Retirer le paramètre de tous les links de la scène
      this.removeParamFromSceneLinks(scene, fixture.id, channelName);
      
      debug.verbose(`✅ Paramètre ${fixture.id}.${channelName} retiré de la scène`);
      return { toggled: true, added: false };
    } else {
      // Pas présent : ajouter avec valeur actuelle (peut être 0)
      let currentValue = 0;
      if (fixture.params && fixture.params.hasOwnProperty(channelName)) {
        currentValue = fixture.params[channelName] || 0;
      } else if (this.store && this.store.dmx) {
        currentValue = this.store.dmx[dmxChannel - 1] || 0;
      }
      scene.fixtureStates[fixture.id][channelName] = currentValue;
      
      // CRITIQUE : Mettre à jour activeParams (comme dans handleChannelValueDragStart)
      if (!scene.activeParams) scene.activeParams = {};
      const paramKey = `${fixture.id}.${channelName}`;
      scene.activeParams[paramKey] = true;
      
      // Propager la valeur aux autres paramètres liés par les links
      this.propagateSceneLinkValue(scene, fixture, channelName, currentValue);
      
      debug.verbose(`✅ Paramètre ${fixture.id}.${channelName} ajouté à la scène avec valeur ${currentValue}`);
      
      // Sauvegarder automatiquement la sélection (debounced)
      this.markScenesDirty();
      this.debouncedPersistScenes();
      
      return { toggled: true, added: true, value: currentValue };
    }
    
    // Sauvegarder aussi quand on retire un paramètre
    this.markScenesDirty();
    this.debouncedPersistScenes();
  }
  
  /**
   * Sauvegarder les scènes avec debounce pour éviter trop de sauvegardes
   */
  debouncedPersistScenes() {
    const key = 'scenes-selection';
    if (this.saveDebounceTimers[key]) {
      clearTimeout(this.saveDebounceTimers[key]);
    }
    this.saveDebounceTimers[key] = setTimeout(async () => {
      await this.persistScenes();
      delete this.saveDebounceTimers[key];
    }, 500); // 500ms de debounce
  }
  
  // Trouver la fixture et le paramètre correspondant à un canal DMX
  findFixtureAndParamByDmxChannel(dmxChannel) {
    if (!this.store || !this.store.setup || !this.store.setup.fixtures) return null;
    
    for (const fixture of this.store.setup.fixtures) {
      const fixtureType = this.store.fixtureTypes?.find(
        ft => ft.name?.toLowerCase() === fixture.type?.toLowerCase()
      );
      
      if (!fixtureType || !fixtureType.channels) continue;
      
      for (const channelDef of fixtureType.channels) {
        const channelAddress = fixture.startAddress + (channelDef.index - 1);
        if (channelAddress === dmxChannel) {
          return {
            fixture: fixture,
            param: channelDef,
            channelName: channelDef.name
          };
        }
      }
    }
    
    return null;
  }

  // Vérifier si un canal DMX est sélectionné pour une scène (présent dans fixtureStates)
  isChannelSelectedForScene(scene, dmxChannel) {
    const result = this.findFixtureAndParamByDmxChannel(dmxChannel);
    if (!result || !scene.fixtureStates) return false;
    
    const { fixture, channelName } = result;
    return scene.fixtureStates[fixture.id]?.hasOwnProperty(channelName) || false;
  }

  // Vérifier si une fixture a au moins un canal sélectionné dans une scène
  hasFixtureAnySelectedChannelForScene(scene, fixture) {
    if (!scene.fixtureStates || !scene.fixtureStates[fixture.id]) return false;
    return Object.keys(scene.fixtureStates[fixture.id]).length > 0;
  }

  // Vérifier si une fixture a au moins un canal sélectionné dans une step
  hasFixtureAnySelectedChannelForStep(step, fixture) {
    if (!step.activeParams) return false;
    const fixtureIdStr = String(fixture.id);
    // Vérifier si au moins un paramètre de cette fixture est sélectionné
    for (const key in step.activeParams) {
      if (key.startsWith(`${fixtureIdStr}.`) && step.activeParams[key] === true) {
        return true;
      }
    }
    return false;
  }

  handleChannelDragStart(e, startCell, grid, scene) {
    e.preventDefault();
    
    const dmxChannel = parseInt(startCell.dataset.channel, 10);
    const startValue = this.isChannelSelectedForScene(scene, dmxChannel);
    
    this.dragState = {
      isDragging: true,
      isSelecting: !startValue,
      startCell: startCell,
      grid: grid,
      scene: scene
    };

    this.toggleChannelCell(startCell);

    const handleMove = (e) => this.handleChannelDragMove(e);
    const handleUp = () => this.handleChannelDragEnd(handleMove, handleUp);

    this.addPointerListeners(null, null, handleMove, handleUp);
  }

  handleChannelDragMove(e) {
    if (!this.dragState.isDragging) return;

    const coords = this.getEventCoords(e);
    const target = document.elementFromPoint(coords.x, coords.y);
    if (!target || !target.classList.contains('scenes-channel-button')) return;

    this.toggleChannelCell(target);
  }

  toggleChannelCell(button) {
    const dmxChannel = parseInt(button.dataset.channel, 10);
    const { isSelecting, scene } = this.dragState;
    if (!scene || Number.isNaN(dmxChannel)) return;
    
    const currentValue = this.isChannelSelectedForScene(scene, dmxChannel);
    
    if ((isSelecting && !currentValue) || (!isSelecting && currentValue)) {
      const result = this.toggleSceneChannel(scene, dmxChannel);
      if (result.toggled) {
        button.classList.toggle('selected', isSelecting);
        // Mettre à jour le dataset avec la nouvelle valeur
        if (result.added && typeof result.value === 'number') {
          button.dataset.channelValue = String(result.value);
          const valueSpan = button.querySelector('.scenes-channel-value');
          if (valueSpan) valueSpan.textContent = result.value;
        }
        this.applyChannelButtonStylesFromDataset(button);
        this.updateFixtureLabelForButton(button, scene);
      }
    }
  }

  handleChannelDragEnd(moveHandler, upHandler) {
    this.dragState.isDragging = false;
    this.removePointerListeners(moveHandler, upHandler);
  }

  handleChannelValueDragStart(e, button, scene, fixture, channelIndex) {
    e.preventDefault();
    e.stopPropagation();
    
    const startCoords = this.getEventCoords(e);
    const startY = startCoords.y;
    const startValue = parseInt(button.dataset.channelValue || '0', 10);
    const paramName = this.getChannelParamName(fixture, channelIndex);
    
    if (!paramName) return;
    
    // Initialiser fixtureStates si nécessaire
    if (!scene.fixtureStates) scene.fixtureStates = {};
    if (!scene.fixtureStates[fixture.id]) scene.fixtureStates[fixture.id] = {};
    
    const preventContext = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    
    // Throttle pour limiter les rappels à ~10fps max pendant le drag (stabilité > fluidité)
    let lastRecallTime = 0;
    const RECALL_THROTTLE_MS = 100; // 10fps max - priorité à la stabilité
    
    const handleMove = (moveEvent) => {
      moveEvent.preventDefault();
      moveEvent.stopPropagation();
      const moveCoords = this.getEventCoords(moveEvent);
      const deltaY = startY - moveCoords.y; // Inversion: haut = positif
      const newValue = Math.max(0, Math.min(255, startValue + deltaY));
      const roundedValue = Math.round(newValue);
      
      // Mettre à jour fixtureStates
      scene.fixtureStates[fixture.id][paramName] = roundedValue;
      
      // Mettre à jour activeParams si nécessaire
      if (!scene.activeParams) scene.activeParams = {};
      const paramKey = `${fixture.id}.${paramName}`;
      scene.activeParams[paramKey] = true;
      
      // Mettre à jour UI
      button.dataset.channelValue = String(roundedValue);
      const valueSpan = button.querySelector('.scenes-channel-value');
      if (valueSpan) {
        valueSpan.textContent = roundedValue;
      }
      this.applyChannelButtonStylesFromDataset(button);
      
      // Mettre à jour le label de la fixture
      this.updateFixtureLabelForButton(button, scene);
      
      // Propager la valeur aux autres paramètres liés avant le rappel DMX
      this.propagateSceneLinkValue(scene, fixture, paramName, roundedValue);

      // Recall avec throttle pour éviter de saturer le WebSocket
      const now = Date.now();
      if (now - lastRecallTime >= RECALL_THROTTLE_MS) {
        lastRecallTime = now;
        const api = this.getApi();
        if (api && api.recallScene) {
          api.recallScene(scene.id, true);
        }
      }
    };
    
    const handleUp = (upEvent) => {
      upEvent.preventDefault();
      upEvent.stopPropagation();
      this.removePointerListeners(handleMove, handleUp);
      // Nettoyer tous les listeners contextmenu
      document.removeEventListener('contextmenu', preventContext);
      button.removeEventListener('contextmenu', preventContext);
      
      // Envoyer un dernier rappel pour s'assurer que la dernière valeur est appliquée
      const api = this.getApi();
      if (api && api.recallScene) {
        api.recallScene(scene.id, true);
      }
    };
    
    // Empêcher le menu contextuel sur le document et le bouton pendant tout le drag
    document.addEventListener('contextmenu', preventContext);
    button.addEventListener('contextmenu', preventContext);
    
    this.addPointerListeners(null, null, handleMove, handleUp);
  }

  /**
   * MODE: SEQUENCES - Aperçu de séquence (obsolète, gardé pour compatibilité)
   */
  renderSequenceEditor(container, sequenceId) {
    const sequence = this.store.sequences.find(s => s.id === sequenceId);
    if (!sequence) {
      container.innerHTML = '<div class="scenes-editor-empty"><span>Séquence introuvable</span></div>';
      return;
    }

    container.innerHTML = '';

    // Panneau de métadonnées de la séquence
    const metaPanel = document.createElement('div');
    metaPanel.className = 'scene-meta-panel';
    metaPanel.innerHTML = `
      <div class="scene-meta-field scene-meta-name-field">
        <label>Nom de la séquence</label>
        <input type="text" class="sequence-meta-name" value="${sequence.name || ''}">
      </div>
      <div class="scene-meta-field scene-meta-color-field">
        <label>Couleur de la séquence</label>
        <input type="color" class="sequence-meta-color" value="${sequence.color || '#764ba2'}">
      </div>
      <div class="scene-meta-field">
        <label>Nombre de steps</label>
        <input type="text" class="sequence-meta-steps-count" value="${sequence.steps?.length || 0}" readonly>
      </div>
    `;

    const nameInput = metaPanel.querySelector('.sequence-meta-name');
    const colorInput = metaPanel.querySelector('.sequence-meta-color');

    nameInput.addEventListener('change', () => {
      sequence.name = nameInput.value;
      this.markSequencesDirty();
      if (window.renderScenes) window.renderScenes();
      if (window.dmxApp?.customDesksManager?.renderLiveDesk) {
        window.dmxApp.customDesksManager.renderLiveDesk();
      }
    });
    nameInput.addEventListener('blur', () => {
      sequence.name = nameInput.value;
      this.markSequencesDirty();
      if (window.renderScenes) window.renderScenes();
      if (window.dmxApp?.customDesksManager?.renderLiveDesk) {
        window.dmxApp.customDesksManager.renderLiveDesk();
      }
    });

    colorInput.addEventListener('change', () => {
      sequence.color = colorInput.value;
      this.markSequencesDirty();
      
      // Mettre à jour le pad MIDI si une assignation existe
      if (window.dmxApp?.midiManager) {
        const mapping = window.dmxApp.store.midiMappings.scenes[sequence.id];
        if (mapping && mapping.type === 'note') {
          window.dmxApp.midiManager.sendPadLED(mapping.number, sequence.color);
        }
      }
      
      if (window.renderScenes) window.renderScenes();
      if (window.dmxApp?.customDesksManager?.renderLiveDesk) {
        window.dmxApp.customDesksManager.renderLiveDesk();
      }
    });

    container.appendChild(metaPanel);

    // Message pour utiliser l'onglet sequences pour éditer les steps
    const message = document.createElement('div');
    message.className = 'scenes-editor-empty';
    message.innerHTML = '<span>Utilisez l\'onglet SEQUENCES pour éditer les steps de cette séquence</span>';
    container.appendChild(message);
  }
  
  /**
   * MODE: STEP - Éditeur de step de séquence
   */
  renderStepEditor(container, sequenceId, stepIndex) {
    const sequence = this.store.sequences.find(s => s.id === sequenceId);
    if (!sequence || !sequence.steps || !sequence.steps[stepIndex]) {
      container.innerHTML = '<div class="scenes-editor-empty"><span>Step introuvable</span></div>';
      return;
    }
    
    const step = sequence.steps[stepIndex];
    container.innerHTML = '';
    
    // Panneau métadonnées de la step
    const metaPanel = this.buildStepMetaPanel(sequence, stepIndex);
    container.appendChild(metaPanel);
    
    // Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'scenes-editor-toolbar';
    const selectAllBtn = document.createElement('button');
    selectAllBtn.textContent = 'ALL';
    const selectNoneBtn = document.createElement('button');
    selectNoneBtn.textContent = 'NONE';
    toolbar.appendChild(selectAllBtn);
    toolbar.appendChild(selectNoneBtn);
    
    // Bouton SHOW ONLY SELECTED / SHOW ALL
    const showOnlySelectedBtn = document.createElement('button');
    showOnlySelectedBtn.textContent = this.store.showOnlySelectedFixtures ? 'SHOW ALL' : 'SHOW ONLY SELECTED';
    if (this.store.showOnlySelectedFixtures) {
      showOnlySelectedBtn.classList.add('active');
    }
    showOnlySelectedBtn.onclick = () => {
      this.store.showOnlySelectedFixtures = !this.store.showOnlySelectedFixtures;
      localStorage.setItem('showOnlySelectedFixtures', this.store.showOnlySelectedFixtures ? 'true' : 'false');
      this.renderEditor(); // Re-render pour appliquer le filtre
    };
    toolbar.appendChild(showOnlySelectedBtn);
    
    container.appendChild(toolbar);
    
    // Matrice compacte (réutiliser le code de renderChannelsMatrix)
    const matrix = document.createElement('div');
    matrix.className = 'scenes-fixtures-matrix';
    
    // Grouper par fixture
    const fixtures = this.store.setup?.fixtures || [];
    fixtures.forEach(fx => {
      // En mode SHOW ONLY SELECTED, ne montrer que les fixtures avec au moins un canal sélectionné
      if (this.store.showOnlySelectedFixtures) {
        if (!this.hasFixtureAnySelectedChannelForStep(step, fx)) {
          return; // Passer cette fixture
        }
      }
      
      const fixtureGroup = document.createElement('div');
      fixtureGroup.className = 'scenes-fixture-group type-' + this.normalizeFixtureType(fx.type);
      
      const label = document.createElement('div');
      label.className = 'scenes-fixture-label clickable';
      label.textContent = fx.name;
      label.dataset.fixtureId = fx.id;
      fixtureGroup.appendChild(label);
      
      const channelsContainer = document.createElement('div');
      channelsContainer.className = 'scenes-fixture-channels';
      
      for (let i = 0; i < fx.channelCount; i++) {
        const dmxCh = fx.startAddress + i;
        const channelName = this.getChannelDisplayName(fx, i);
        const channelColor = this.getChannelColor(channelName);
        const channelValue = this.getStepChannelValue(step, fx, i);
        const displayValue = Number.isFinite(channelValue) ? Math.round(channelValue) : 0;
        const isSelected = this.isChannelSelectedForStep(step, fx.id, this.getChannelParamName(fx, i));
        
        const button = document.createElement('div');
        button.className = 'scenes-channel-button';
        if (isSelected) button.classList.add('selected');
        button.dataset.channel = String(dmxCh);
        button.dataset.fixtureId = fx.id;
        button.dataset.channelName = channelName;
        button.dataset.channelColor = channelColor || '';
        button.dataset.channelValue = String(displayValue);
        
        button.innerHTML = `
          <span class="scenes-channel-name">${channelName}</span>
          <span class="scenes-channel-value">${displayValue}</span>
        `;
        
        this.applyChannelButtonStylesFromDataset(button);
        
        let dragStartTime = 0;
        let dragStartPos = { x: 0, y: 0 };
        let isDragging = false;
        
        const onPointerStart = (e) => {
          const isTouchEvent = e.type.startsWith('touch');
          
          // Sur desktop : clic droit pour éditer la valeur
          if (!isTouchEvent && e.button === 2) {
            e.preventDefault();
            e.stopPropagation();
            // Empêcher le menu contextuel immédiatement et pendant tout le drag
            const preventContext = (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
            };
            button.addEventListener('contextmenu', preventContext);
            document.addEventListener('contextmenu', preventContext);
            // Nettoyer les listeners à la fin du drag (dans handleStepChannelValueDragStart)
            this.handleStepChannelValueDragStart(e, button, sequence, stepIndex, fx, i);
            return;
          }
          
          // Sur desktop : ignorer si pas clic gauche
          if (!isTouchEvent && e.button !== 0) return;
          
          // Sur touch : prévenir le comportement par défaut
          if (isTouchEvent) {
            e.preventDefault();
          }
          
          dragStartTime = Date.now();
          const coords = this.getEventCoords(e);
          dragStartPos = { x: coords.x, y: coords.y };
          isDragging = false;
          
          const handleMove = (moveEvent) => {
            if (isTouchEvent) moveEvent.preventDefault();
            
            const moveCoords = this.getEventCoords(moveEvent);
            const dx = Math.abs(moveCoords.x - dragStartPos.x);
            const dy = Math.abs(moveCoords.y - dragStartPos.y);
            
            if ((dx > 5 || dy > 5) && !isDragging) {
              isDragging = true;
              
              // Sur tactile : le drag sert à modifier la valeur
              // Sur desktop : le drag sert à la sélection multiple
              if (this.isTouchDevice) {
                this.handleStepChannelValueDragStart(moveEvent, button, sequence, stepIndex, fx, i);
              } else {
                this.handleStepChannelDragStart(moveEvent, button, channelsContainer, sequence, stepIndex);
              }
              
              this.removePointerListeners(handleMove, handleUp);
            }
          };
          
          const handleUp = () => {
            this.removePointerListeners(handleMove, handleUp);
            
            const clickDuration = Date.now() - dragStartTime;
            
            if (clickDuration < 300 && !isDragging) {
              const result = this.toggleStepChannel(sequence, stepIndex, fx.id, this.getChannelParamName(fx, i));
              if (result.toggled) {
                button.classList.toggle('selected');
                // Mettre à jour le dataset avec la nouvelle valeur
                if (result.added && typeof result.value === 'number') {
                  button.dataset.channelValue = String(result.value);
                  const valueSpan = button.querySelector('.scenes-channel-value');
                  if (valueSpan) valueSpan.textContent = result.value;
                }
                this.applyChannelButtonStylesFromDataset(button);
                this.updateFixtureLabelForButton(button, step);
              }
            }
            
            dragStartTime = 0;
            isDragging = false;
          };
          
          this.addPointerListeners(null, null, handleMove, handleUp);
        };
        
        // Ajouter les événements selon le type d'appareil
        if (this.isTouchDevice) {
          button.addEventListener('touchstart', onPointerStart, { passive: false });
        } else {
          button.addEventListener('mousedown', onPointerStart);
          // Empêcher le menu contextuel sur desktop
          button.addEventListener('contextmenu', (e) => e.preventDefault());
        }
        
        channelsContainer.appendChild(button);
      }
      
      label.onclick = () => {
        const allButtons = Array.from(channelsContainer.querySelectorAll('.scenes-channel-button'));
        const anySelected = allButtons.some(btn => btn.classList.contains('selected'));
        
        // Si au moins un canal est sélectionné, on désélectionne tout
        // Sinon on sélectionne tout
        allButtons.forEach(btn => {
          const fixtureId = btn.dataset.fixtureId;
          const channelName = btn.dataset.channelName;
          const paramName = this.getChannelParamName(fx, Array.from(channelsContainer.children).indexOf(btn));
          const isButtonSelected = btn.classList.contains('selected');
          
          if (anySelected) {
            // Désélectionner tous les canaux sélectionnés
            if (isButtonSelected) {
              const result = this.toggleStepChannel(sequence, stepIndex, fixtureId, paramName);
              if (result.toggled) {
                btn.classList.remove('selected');
                this.applyChannelButtonStylesFromDataset(btn);
              }
            }
          } else {
            // Sélectionner tous les canaux non sélectionnés
            if (!isButtonSelected) {
              const result = this.toggleStepChannel(sequence, stepIndex, fixtureId, paramName);
              if (result.toggled) {
                btn.classList.add('selected');
                if (result.added && typeof result.value === 'number') {
                  btn.dataset.channelValue = String(result.value);
                  const valueSpan = btn.querySelector('.scenes-channel-value');
                  if (valueSpan) valueSpan.textContent = result.value;
                }
                this.applyChannelButtonStylesFromDataset(btn);
              }
            }
          }
        });
        
        this.updateFixtureLabelVisual(label, channelsContainer, step, fx);
      };
      
      fixtureGroup.appendChild(channelsContainer);
      matrix.appendChild(fixtureGroup);
      
      this.updateFixtureLabelVisual(label, channelsContainer, step, fx);
    });
    
    container.appendChild(matrix);
    
    selectAllBtn.onclick = () => this.bulkToggleStepChannels(matrix, sequence, stepIndex, true);
    selectNoneBtn.onclick = () => this.bulkToggleStepChannels(matrix, sequence, stepIndex, false);
  }

  buildSceneMetaPanel(scene) {
    const panel = document.createElement('div');
    panel.className = 'scene-meta-panel';

    panel.innerHTML = `
      <div class="scene-meta-field scene-meta-name-field">
        <label>Nom de la scène</label>
        <input type="text" class="scene-meta-name" value="${scene.name || ''}">
      </div>
      <div class="scene-meta-field scene-meta-color-field">
        <label>Couleur de la scène</label>
        <input type="color" class="scene-meta-color" value="${scene.color || '#3a3a3a'}">
      </div>
      <div class="scene-meta-field scene-meta-checkbox">
        <label><input type="checkbox" class="scene-meta-flash"${scene.flashMode ? ' checked' : ''}> Mode flash</label>
      </div>
      <div class="scene-meta-field scene-meta-checkbox">
        <label><input type="checkbox" class="scene-meta-locked"${scene.locked !== false ? ' checked' : ''}> Mode Locked (modifications non sauvegardées)</label>
      </div>
      <div class="scene-meta-field">
        <label>Fade-in (ms)</label>
        <input type="number" class="scene-meta-fade-in" min="0" step="10" value="${typeof scene.fadeTime === 'number' ? scene.fadeTime : 0}">
      </div>
      <div class="scene-meta-field scene-meta-fadeout-field">
        <label>Fade-out (ms)</label>
        <input type="number" class="scene-meta-fade-out" min="0" step="10" value="${typeof scene.fadeOutTime === 'number' ? scene.fadeOutTime : (scene.fadeTime || 0)}">
      </div>
      <div class="scene-meta-actions">
        <button type="button" class="scene-meta-duplicate">Dupliquer la scène</button>
      </div>
    `;

    const nameInput = panel.querySelector('.scene-meta-name');
    const colorInput = panel.querySelector('.scene-meta-color');
    const flashCheckbox = panel.querySelector('.scene-meta-flash');
    const lockedCheckbox = panel.querySelector('.scene-meta-locked');
    const fadeInInput = panel.querySelector('.scene-meta-fade-in');
    const fadeOutField = panel.querySelector('.scene-meta-fadeout-field');
    const fadeOutInput = panel.querySelector('.scene-meta-fade-out');
    const duplicateBtn = panel.querySelector('.scene-meta-duplicate');

    const syncFadeOutState = () => {
      const disabled = !flashCheckbox.checked;
      fadeOutInput.disabled = disabled;
      fadeOutField.classList.toggle('disabled', disabled);
    };
    syncFadeOutState();

    nameInput.addEventListener('change', () => this.handleSceneNameInput(scene, nameInput));
    nameInput.addEventListener('blur', () => this.handleSceneNameInput(scene, nameInput));

    colorInput.addEventListener('change', () => {
      scene.color = colorInput.value;
      this.markScenesDirty();
      
      // Mettre à jour le pad MIDI si une assignation existe
      if (window.dmxApp?.midiManager) {
        const mapping = window.dmxApp.store.midiMappings.scenes[scene.id];
        if (mapping && mapping.type === 'note') {
          window.dmxApp.midiManager.sendPadLED(mapping.number, scene.color);
        }
      }
      
      if (window.renderScenes) window.renderScenes();
      if (window.dmxApp?.customDesksManager?.renderLiveDesk) {
        window.dmxApp.customDesksManager.renderLiveDesk();
      }
    });

    flashCheckbox.addEventListener('change', () => {
      this.handleSceneFlashToggle(scene, flashCheckbox.checked);
      syncFadeOutState();
    });

    lockedCheckbox.addEventListener('change', () => {
      scene.locked = lockedCheckbox.checked;
      this.markScenesDirty();
    });

    fadeInInput.addEventListener('change', () => this.handleSceneFadeChange(scene, fadeInInput, 'fadeTime'));
    fadeOutInput.addEventListener('change', () => this.handleSceneFadeChange(scene, fadeOutInput, 'fadeOutTime'));

    if (duplicateBtn) {
      duplicateBtn.addEventListener('click', async () => {
        duplicateBtn.disabled = true;
        try {
          await this.handleDuplicateScene(scene);
        } finally {
          duplicateBtn.disabled = false;
        }
      });
    }

    return panel;
  }

  handleSceneNameInput(scene, inputEl) {
    const trimmed = (inputEl.value || '').trim();
    if (!trimmed) {
      inputEl.value = scene.name || '';
      return;
    }
    if (trimmed === scene.name) {
      return;
    }

    scene.name = trimmed;
    this.markScenesDirty();
    this.updateSceneListLabel(scene);

    if (typeof window.dmxApp?.renderFixtures === 'function') {
      window.dmxApp.renderFixtures();
    }
    if (typeof window.renderScenes === 'function') {
      window.renderScenes();
    }
  }

  handleSceneFlashToggle(scene, enabled) {
    if (scene.flashMode === enabled) {
      return;
    }
    scene.flashMode = enabled;
    this.markScenesDirty();
  }

  handleSceneFadeChange(scene, inputEl, prop) {
    const value = Number.parseInt(inputEl.value, 10);
    if (Number.isNaN(value) || value < 0) {
      inputEl.value = typeof scene[prop] === 'number' ? scene[prop] : 0;
      return;
    }
    if (scene[prop] === value) {
      return;
    }
    scene[prop] = value;
    this.markScenesDirty();
  }

  async handleDuplicateScene(scene) {
    const scenesManager = this.getScenesManager();
    if (!scenesManager?.duplicateScene) {
      console.warn('duplicateScene indisponible depuis ScenesPage');
      return null;
    }

    const newScene = await scenesManager.duplicateScene(scene.id);
    if (!newScene) {
      return null;
    }

    if (typeof window.renderScenes === 'function') {
      window.renderScenes();
    }
    if (typeof window.dmxApp?.renderFixtures === 'function') {
      window.dmxApp.renderFixtures();
    }

    this.renderSelector();
    this.selectItem('scene', newScene.id);
    return newScene;
  }

  markScenesDirty() {
    const scenesManager = this.getScenesManager();
    if (scenesManager) {
      scenesManager.pendingSave = true;
    }
  }

  markSequencesDirty() {
    const sequencesManager = window.dmxApp?.sequencesManager;
    if (sequencesManager) {
      sequencesManager.pendingSave = true;
    }
  }

  updateSceneListLabel(scene) {
    const selectorItem = document.querySelector(`.scenes-selector-item[data-type="scene"][data-id="${scene.id}"] .scenes-selector-item-name`);
    if (selectorItem) {
      selectorItem.textContent = scene.name;
    }
  }
  
  // ========== MÉTHODES POUR ÉDITION DE STEPS ==========
  
  /**
   * Construire le panneau de métadonnées pour une step
   */
  buildStepMetaPanel(sequence, stepIndex) {
    const step = sequence.steps[stepIndex];
    const panel = document.createElement('div');
    panel.className = 'step-meta-panel';
    
    panel.innerHTML = `
      <div class="step-meta-field">
        <label>Fade-in (ms)</label>
        <div class="step-meta-input-row">
          <input type="number" class="step-meta-fade-in" min="0" step="10" value="${step.fadeTime || 0}">
          <button type="button" class="step-meta-apply-all step-meta-apply-all-fade" title="Apply fade-in time to all steps">ALL</button>
        </div>
      </div>
      <div class="step-meta-field">
        <label>Hold (ms)</label>
        <div class="step-meta-input-row">
          <input type="number" class="step-meta-hold" min="100" step="10" value="${step.hold || 1000}">
          <button type="button" class="step-meta-apply-all step-meta-apply-all-hold" title="Apply hold time to all steps">ALL</button>
        </div>
      </div>
      <div class="step-meta-actions">
        <button type="button" class="step-meta-copy-from-scene">Copier depuis scène...</button>
        <button type="button" class="step-meta-duplicate">Dupliquer step</button>
        <button type="button" class="step-meta-delete">Supprimer step</button>
      </div>
    `;
    
    const fadeInInput = panel.querySelector('.step-meta-fade-in');
    const holdInput = panel.querySelector('.step-meta-hold');
    const applyAllFadeBtn = panel.querySelector('.step-meta-apply-all-fade');
    const applyAllHoldBtn = panel.querySelector('.step-meta-apply-all-hold');
    const copyBtn = panel.querySelector('.step-meta-copy-from-scene');
    const duplicateBtn = panel.querySelector('.step-meta-duplicate');
    const deleteBtn = panel.querySelector('.step-meta-delete');
    
    fadeInInput.addEventListener('change', async () => {
      step.fadeTime = parseInt(fadeInInput.value) || 0;
      await this.saveSequences();
      this.renderSelector();
    });
    
    holdInput.addEventListener('change', async () => {
      step.hold = Math.max(100, parseInt(holdInput.value) || 1000);
      holdInput.value = step.hold; // Mettre à jour l'input avec la valeur corrigée
      await this.saveSequences();
      this.renderSelector();
    });
    
    // Bouton ALL pour fade-in
    applyAllFadeBtn.addEventListener('click', async () => {
      const fadeValue = parseInt(fadeInInput.value) || 0;
      sequence.steps.forEach(s => { s.fadeTime = fadeValue; });
      await this.saveSequences();
      this.renderSelector();
      // Feedback visuel
      applyAllFadeBtn.textContent = '✓';
      setTimeout(() => { applyAllFadeBtn.textContent = 'ALL'; }, 800);
    });
    
    // Bouton ALL pour hold
    applyAllHoldBtn.addEventListener('click', async () => {
      const holdValue = Math.max(100, parseInt(holdInput.value) || 1000);
      sequence.steps.forEach(s => { s.hold = holdValue; });
      await this.saveSequences();
      this.renderSelector();
      // Feedback visuel
      applyAllHoldBtn.textContent = '✓';
      setTimeout(() => { applyAllHoldBtn.textContent = 'ALL'; }, 800);
    });
    
    copyBtn.addEventListener('click', () => {
      this.showCopyFromSceneModal(sequence, stepIndex);
    });
    
    duplicateBtn.addEventListener('click', async () => {
      await this.duplicateStep(sequence, stepIndex);
    });
    
    deleteBtn.addEventListener('click', async () => {
      await this.deleteStep(sequence, stepIndex);
    });
    
    return panel;
  }
  
  /**
   * Afficher modal de sélection de scène
   */
  showCopyFromSceneModal(sequence, stepIndex) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center; z-index: 10000;';
    
    const content = document.createElement('div');
    content.style.cssText = 'background: #1a1a1a; padding: 24px; border-radius: 8px; max-width: 400px; max-height: 70vh; overflow-y: auto;';
    
    const title = document.createElement('h2');
    title.textContent = 'Copier depuis une scène';
    title.style.cssText = 'margin: 0 0 16px 0; color: #fff;';
    content.appendChild(title);
    
    const scenesList = document.createElement('div');
    scenesList.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';
    
    (this.store.scenes || []).forEach(scene => {
      const sceneBtn = document.createElement('button');
      sceneBtn.textContent = scene.name;
      sceneBtn.style.cssText = `padding: 12px; background: #222; color: ${scene.color}; border: 1px solid #444; border-radius: 4px; cursor: pointer; text-align: left;`;
      sceneBtn.onmouseover = () => sceneBtn.style.background = '#333';
      sceneBtn.onmouseout = () => sceneBtn.style.background = '#222';
      sceneBtn.onclick = async () => {
        await this.copySceneToStep(scene.id, sequence, stepIndex);
        document.body.removeChild(modal);
      };
      scenesList.appendChild(sceneBtn);
    });
    
    content.appendChild(scenesList);
    
    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Annuler';
    closeBtn.style.cssText = 'margin-top: 16px; padding: 8px 16px; background: #333; color: #fff; border: 1px solid #555; border-radius: 4px; cursor: pointer; width: 100%;';
    closeBtn.onclick = () => document.body.removeChild(modal);
    content.appendChild(closeBtn);
    
    modal.appendChild(content);
    modal.onclick = (e) => {
      if (e.target === modal) document.body.removeChild(modal);
    };
    
    document.body.appendChild(modal);
  }
  
  /**
   * Copier une scène dans une step
   */
  async copySceneToStep(sceneId, sequence, stepIndex) {
    const scene = this.store.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    
    const step = sequence.steps[stepIndex];
    if (!step) return;
    
    // Copier les valeurs de fixtures et activeParams (pas le fadeTime)
    step.fixtureStates = JSON.parse(JSON.stringify(scene.fixtureStates || {}));
    step.activeParams = JSON.parse(JSON.stringify(scene.activeParams || {}));
    
    // Sauvegarder et rafraîchir
    await this.saveSequences();
    this.renderEditor();
    
    debug.info(`Copié scène "${scene.name}" dans step ${stepIndex + 1}`);
  }
  
  /**
   * Dupliquer une step
   */
  async duplicateStep(sequence, stepIndex) {
    const originalStep = sequence.steps[stepIndex];
    if (!originalStep) return;
    
    const duplicatedStep = {
      fixtureStates: JSON.parse(JSON.stringify(originalStep.fixtureStates || {})),
      activeParams: JSON.parse(JSON.stringify(originalStep.activeParams || {})),
      fadeTime: originalStep.fadeTime || 500,
      hold: Math.max(100, originalStep.hold || 1000)
    };
    
    sequence.steps.splice(stepIndex + 1, 0, duplicatedStep);
    this.selectedStepIndex = stepIndex + 1;
    
    await this.saveSequences();
    this.renderSelector();
    this.renderEditor();
  }
  
  /**
   * Supprimer une step
   */
  async deleteStep(sequence, stepIndex) {
    if (!confirm(`Supprimer la step ${stepIndex + 1} ?`)) return;
    
    sequence.steps.splice(stepIndex, 1);
    
    // Ajuster selectedStepIndex
    if (sequence.steps.length === 0) {
      this.selectedStepIndex = null;
    } else if (this.selectedStepIndex >= sequence.steps.length) {
      this.selectedStepIndex = sequence.steps.length - 1;
    }
    
    await this.saveSequences();
    this.renderSelector();
    this.renderEditor();
  }
  
  /**
   * Obtenir la valeur d'un canal pour une step
   */
  getStepChannelValue(step, fixture, channelIndex) {
    const paramName = this.getChannelParamName(fixture, channelIndex);
    return step.fixtureStates?.[fixture.id]?.[paramName] ?? 0;
  }
  
  /**
   * Vérifier si un canal est sélectionné pour une step
   */
  isChannelSelectedForStep(step, fixtureId, paramName) {
    const paramKey = `${fixtureId}.${paramName}`;
    return step.activeParams?.[paramKey] === true;
  }
  
  /**
   * Toggler un canal pour une step
   */
  toggleStepChannel(sequence, stepIndex, fixtureId, paramName) {
    const step = sequence.steps[stepIndex];
    if (!step) return { toggled: false };
    
    if (!step.activeParams) step.activeParams = {};
    if (!step.fixtureStates) step.fixtureStates = {};
    if (!step.fixtureStates[fixtureId]) step.fixtureStates[fixtureId] = {};
    
    const paramKey = `${fixtureId}.${paramName}`;
    const isSelected = step.activeParams[paramKey] === true;
    
    if (isSelected) {
      // Désélectionner
      delete step.activeParams[paramKey];
      delete step.fixtureStates[fixtureId][paramName];
      this.saveSequences();
      return { toggled: true, added: false };
    } else {
      // Sélectionner - obtenir la valeur actuelle du DMX
      const fixture = this.store.setup?.fixtures?.find(f => String(f.id) === String(fixtureId));
      if (fixture) {
        const channelIndex = this.getChannelIndexFromParam(fixture, paramName);
        if (channelIndex !== -1) {
          const dmxChannel = fixture.startAddress + channelIndex;
          const currentValue =
            this.store.dmxChannels?.[dmxChannel] ??
            this.store?.dmx?.[dmxChannel - 1] ??
            0;
          step.fixtureStates[fixtureId][paramName] = currentValue;
          step.activeParams[paramKey] = true;
          this.saveSequences();
          return { toggled: true, added: true, value: currentValue };
        }
      }
      return { toggled: false };
    }
  }
  
  /**
   * Handler pour éditer la valeur d'un canal de step (drag)
   */
  handleStepChannelValueDragStart(e, button, sequence, stepIndex, fixture, channelIndex) {
    e.preventDefault();
    e.stopPropagation();
    
    const step = sequence.steps[stepIndex];
    const paramName = this.getChannelParamName(fixture, channelIndex);
    
    if (!step.fixtureStates) step.fixtureStates = {};
    if (!step.fixtureStates[fixture.id]) step.fixtureStates[fixture.id] = {};
    if (!step.activeParams) step.activeParams = {};
    
    const paramKey = `${fixture.id}.${paramName}`;
    const startValue = step.fixtureStates[fixture.id][paramName] ?? 0;
    const startY = this.getEventCoords(e).y;
    
    const preventContext = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    
    let lastY = startY;
    
    const handleMove = (moveEvent) => {
      moveEvent.preventDefault();
      moveEvent.stopPropagation();
      const coords = this.getEventCoords(moveEvent);
      const deltaY = startY - coords.y;
      const newValue = Math.max(0, Math.min(255, startValue + deltaY));
      const roundedValue = Math.round(newValue);
      
      // Mettre à jour fixtureStates
      step.fixtureStates[fixture.id][paramName] = roundedValue;
      
      // Mettre à jour activeParams si nécessaire
      step.activeParams[paramKey] = true;
      
      // Mettre à jour l'affichage
      button.dataset.channelValue = String(roundedValue);
      const valueSpan = button.querySelector('.scenes-channel-value');
      if (valueSpan) valueSpan.textContent = roundedValue;
      this.applyChannelButtonStylesFromDataset(button);
      
      // Sélectionner le bouton s'il ne l'est pas déjà
      if (!button.classList.contains('selected')) {
        button.classList.add('selected');
      }
      
      // Appliquer la valeur au DMX en temps réel
      const dmxChannel = fixture.startAddress + channelIndex;
      if (!this.store.dmxChannels) {
        this.store.dmxChannels = {};
      }
      if (typeof this.store.dmxChannels[dmxChannel] !== 'number') {
        const fallbackValue = this.store?.dmx?.[dmxChannel - 1] ?? 0;
        this.store.dmxChannels[dmxChannel] = fallbackValue;
      }
      this.store.dmxChannels[dmxChannel] = roundedValue;
      const api = this.getApi();
      if (api && api.mapper) {
        api.mapper.applyFixtureParam(fixture, paramName, roundedValue, 0);
      }
      
      lastY = coords.y;
    };
    
    const handleUp = async () => {
      this.removePointerListeners(handleMove, handleUp);
      // Nettoyer tous les listeners contextmenu
      document.removeEventListener('contextmenu', preventContext);
      button.removeEventListener('contextmenu', preventContext);
      await this.saveSequences();
      this.updateFixtureLabelForButton(button, step);
    };
    
    // Empêcher le menu contextuel sur le document et le bouton pendant tout le drag
    document.addEventListener('contextmenu', preventContext);
    button.addEventListener('contextmenu', preventContext);
    
    this.addPointerListeners(null, null, handleMove, handleUp);
  }
  
  /**
   * Handler pour drag de sélection multiple sur steps
   */
  handleStepChannelDragStart(e, button, channelsContainer, sequence, stepIndex) {
    const step = sequence.steps[stepIndex];
    const startSelected = button.classList.contains('selected');
    const targetState = !startSelected;
    
    const allButtons = Array.from(channelsContainer.querySelectorAll('.scenes-channel-button'));
    const hoveredButtons = new Set();
    hoveredButtons.add(button);
    
    const handleMove = (moveEvent) => {
      const coords = this.getEventCoords(moveEvent);
      const target = document.elementFromPoint(coords.x, coords.y);
      
      if (target && target.classList.contains('scenes-channel-button') && channelsContainer.contains(target)) {
        if (!hoveredButtons.has(target)) {
          hoveredButtons.add(target);
          
          const fixtureId = target.dataset.fixtureId;
          const channelIndex = allButtons.indexOf(target);
          const fixture = this.store.setup?.fixtures?.find(f => String(f.id) === String(fixtureId));
          
          if (fixture) {
            const paramName = this.getChannelParamName(fixture, channelIndex);
            const isSelected = target.classList.contains('selected');
            
            if (isSelected !== targetState) {
              const result = this.toggleStepChannel(sequence, stepIndex, fixtureId, paramName);
              if (result.toggled) {
                target.classList.toggle('selected');
                if (result.added && typeof result.value === 'number') {
                  target.dataset.channelValue = String(result.value);
                  const valueSpan = target.querySelector('.scenes-channel-value');
                  if (valueSpan) valueSpan.textContent = result.value;
                }
                this.applyChannelButtonStylesFromDataset(target);
                this.updateFixtureLabelForButton(target, step);
              }
            }
          }
        }
      }
    };
    
    const handleUp = async () => {
      this.removePointerListeners(handleMove, handleUp);
      await this.saveSequences();
    };
    
    this.addPointerListeners(null, null, handleMove, handleUp);
  }
  
  /**
   * Toggle en masse pour steps (tout sélectionner / tout désélectionner)
   */
  async bulkToggleStepChannels(matrix, sequence, stepIndex, selectAll) {
    const step = sequence.steps[stepIndex];
    const allButtons = Array.from(matrix.querySelectorAll('.scenes-channel-button'));
    
    allButtons.forEach(btn => {
      const fixtureId = btn.dataset.fixtureId;
      const fixture = this.store.setup?.fixtures?.find(f => String(f.id) === String(fixtureId));
      if (!fixture) return;
      
      const channelIndex = Array.from(btn.parentElement.children).indexOf(btn);
      const paramName = this.getChannelParamName(fixture, channelIndex);
      const isSelected = btn.classList.contains('selected');
      
      if (selectAll && !isSelected) {
        const result = this.toggleStepChannel(sequence, stepIndex, fixtureId, paramName);
        if (result.toggled) {
          btn.classList.add('selected');
          if (result.added && typeof result.value === 'number') {
            btn.dataset.channelValue = String(result.value);
            const valueSpan = btn.querySelector('.scenes-channel-value');
            if (valueSpan) valueSpan.textContent = result.value;
          }
          this.applyChannelButtonStylesFromDataset(btn);
        }
      } else if (!selectAll && isSelected) {
        const result = this.toggleStepChannel(sequence, stepIndex, fixtureId, paramName);
        if (result.toggled) {
          btn.classList.remove('selected');
          this.applyChannelButtonStylesFromDataset(btn);
        }
      }
    });
    
    // Mettre à jour tous les labels de fixtures
    matrix.querySelectorAll('.scenes-fixture-label').forEach(label => {
      const fixtureId = label.dataset.fixtureId;
      const fixture = this.store.setup?.fixtures?.find(f => String(f.id) === String(fixtureId));
      if (fixture) {
        const channelsContainer = label.nextElementSibling;
        this.updateFixtureLabelVisual(label, channelsContainer, step, fixture);
      }
    });
    
    await this.saveSequences();
  }
  
  /**
   * Ouvrir l'éditeur de canevas pour un custom desk
   */
  openCanvasEditor(customDeskId) {
    // Importer et lancer l'éditeur
    import('./canvas-editor.js').then(module => {
      const CanvasEditor = module.CanvasEditor || window.CanvasEditor;
      new CanvasEditor(this.store, customDeskId, () => {
        // Callback appelé à la fermeture
        debug.verbose('Canvas editor closed');
      });
    }).catch(err => {
      console.error('Failed to load canvas editor:', err);
      alert('Impossible de charger l\'éditeur de canevas');
    });
  }
}

// Export global
if (typeof window !== 'undefined') {
  window.ScenesPageManager = ScenesPageManager;
}

