/**
 * Éditeur de canevas pour custom desks
 * Intègre le système complet de drag/drop, resize, snap, alignement
 */

import { debug } from './debug.js';

class CanvasEditor {
  constructor(store, customDeskId, onClose) {
    this.store = store;
    this.customDeskId = customDeskId;
    this.onClose = onClose;
    
    // Récupérer le desk
    this.desk = this.store.customDesks?.find(d => d.id === customDeskId);
    if (!this.desk) {
      console.error('Custom desk not found:', customDeskId);
      return;
    }
    
    // État de l'éditeur
    this.gridSize = this.desk.gridSize || 10;
    this.containerWidth = this.desk.width || 1920;
    this.containerHeight = this.desk.height || 1080;
    this.selectedElements = [];
    this.snapEnabled = true;
    this.snapThreshold = 40;
    this.isEditMode = true; // true = ÉDITION, false = LIVE (prévisualisation)
    // Hauteur de base des faders pour l'auto-layout (pas de 12px)
    this.autoLayoutFaderHeight = this.desk.autoLayoutFaderHeight || 180; // Valeur par défaut : 180px (60px * 3)
    
    // Variables pour le drag
    this.draggedElement = null;
    this.draggedDomElement = null;
    this.dragOffset = { x: 0, y: 0 };
    this.isDragging = false;
    this.lastGridX = null;
    this.lastGridY = null;
    this.draggedSelectedElements = [];
    
    // Variables pour le resize
    this.resizeElement = null;
    this.resizeDomElement = null;
    this.resizeHandle = null;
    this.resizeStartPos = { x: 0, y: 0 };
    this.resizeStartSize = { x: 0, y: 0, width: 0, height: 0 };
    
    // Timeout pour la sauvegarde automatique
    this.saveTimeout = null;
    
    // Créer l'overlay
    this.createOverlay();
    // Valider tous les éléments avant de les rendre
    this.validateAllElements();
    this.renderElements();
  }
  
  createOverlay() {
    // Créer l'overlay
    this.overlay = document.createElement('div');
    this.overlay.className = 'canvas-editor-overlay';
    // Initialiser en mode édition
    this.overlay.classList.add('edit-mode');
    
    // Toolbar compact - une seule ligne avec titre et bouton fermer
    const toolbar = document.createElement('div');
    toolbar.className = 'canvas-editor-toolbar';
    toolbar.style.display = 'flex';
    toolbar.style.alignItems = 'center';
    toolbar.style.gap = '8px';
    toolbar.style.padding = '8px 12px';
    toolbar.style.flexWrap = 'wrap';
    
    // Titre à gauche
    const title = document.createElement('div');
    title.className = 'canvas-editor-title';
    title.textContent = this.desk.name || 'Custom Desk';
    title.style.fontSize = '14px';
    title.style.fontWeight = '600';
    title.style.color = '#667eea';
    title.style.marginRight = 'auto';
    
    // Bouton fermer à droite
    const closeBtn = document.createElement('button');
    closeBtn.className = 'canvas-editor-close-btn';
    closeBtn.innerHTML = '×';
    closeBtn.style.width = '32px';
    closeBtn.style.height = '32px';
    closeBtn.style.padding = '0';
    closeBtn.style.fontSize = '24px';
    closeBtn.style.lineHeight = '1';
    closeBtn.style.marginLeft = 'auto';
    closeBtn.onclick = () => this.close();
    
    // Groupe pour le mode ÉDITION / LIVE
    const modeBtn = document.createElement('button');
    modeBtn.className = 'canvas-editor-btn';
    modeBtn.innerHTML = 'ÉDITION';
    modeBtn.id = 'canvas-mode-btn';
    modeBtn.style.background = '#667eea';
    modeBtn.style.color = 'white';
    modeBtn.style.padding = '6px 12px';
    modeBtn.style.fontSize = '12px';
    modeBtn.onclick = () => this.toggleMode();
    
    // Groupe pour le snap
    const snapBtn = document.createElement('button');
    snapBtn.className = 'canvas-editor-btn active';
    snapBtn.innerHTML = '🧲 ON';
    snapBtn.id = 'canvas-snap-btn';
    snapBtn.style.padding = '6px 12px';
    snapBtn.style.fontSize = '12px';
    snapBtn.onclick = () => this.toggleSnap();
    
    // Dimensions compactes
    const dimensionsInfo = document.createElement('div');
    dimensionsInfo.className = 'canvas-editor-dimensions-info';
    dimensionsInfo.id = 'canvas-dimensions-label';
    dimensionsInfo.textContent = `${this.containerWidth}×${this.containerHeight}`;
    dimensionsInfo.style.color = '#667eea';
    dimensionsInfo.style.fontSize = '12px';
    dimensionsInfo.style.fontWeight = '500';
    dimensionsInfo.style.padding = '0 4px';
    
    // Toolbar d'alignement (caché par défaut)
    const alignmentToolbar = document.createElement('div');
    alignmentToolbar.id = 'canvas-alignment-toolbar';
    alignmentToolbar.className = 'canvas-editor-alignment-toolbar hidden';
    alignmentToolbar.innerHTML = `
      <button class="canvas-editor-alignment-btn" title="Aligner à gauche">⬅</button>
      <button class="canvas-editor-alignment-btn" title="Aligner à droite">➡</button>
      <button class="canvas-editor-alignment-btn" title="Aligner en haut">⬆</button>
      <button class="canvas-editor-alignment-btn" title="Aligner en bas">⬇</button>
      <button class="canvas-editor-alignment-btn" title="Appliquer la largeur du premier">↔</button>
      <button class="canvas-editor-alignment-btn" title="Appliquer la hauteur du premier">↕</button>
      <button class="canvas-editor-alignment-btn" title="Distribuer horizontalement">⇄</button>
      <button class="canvas-editor-alignment-btn" title="Distribuer verticalement">⇅</button>
      <button class="canvas-editor-alignment-btn" title="Créer une ligne">Ligne</button>
      <button class="canvas-editor-alignment-btn" title="Créer une colonne">Colonne</button>
      <span class="canvas-editor-selection-count" id="canvas-selection-count">0 sélectionné(s)</span>
    `;
    
    // Event listeners pour les boutons d'alignement
    const alignBtns = alignmentToolbar.querySelectorAll('.canvas-editor-alignment-btn');
    alignBtns[0].onclick = () => this.alignSelected('left');
    alignBtns[1].onclick = () => this.alignSelected('right');
    alignBtns[2].onclick = () => this.alignSelected('top');
    alignBtns[3].onclick = () => this.alignSelected('bottom');
    alignBtns[4].onclick = () => this.applyWidthToSelected();
    alignBtns[5].onclick = () => this.applyHeightToSelected();
    alignBtns[6].onclick = () => this.distributeSelected('horizontal');
    alignBtns[7].onclick = () => this.distributeSelected('vertical');
    alignBtns[8].onclick = () => this.arrangeLineFromSelection();
    alignBtns[9].onclick = () => this.arrangeColumnFromSelection();
    
    // Sélecteur de presets de taille de canevas
    const presetGroup = document.createElement('div');
    presetGroup.className = 'canvas-editor-toolbar-group';
    const presetLabel = document.createElement('span');
    presetLabel.textContent = 'Taille :';
    presetLabel.style.marginRight = '6px';
    
    const presetSelect = document.createElement('select');
    presetSelect.className = 'canvas-editor-size-select';
    
    const presets = [
      { label: 'Libre (actuel)', width: this.containerWidth, height: this.containerHeight },
      
      { label: 'iPhone 13 Portrait (390x844)', width: 390, height: 844 },
      { label: 'iPhone 13 Paysage (750x384)', width: 750, height: 384 },
      { label: 'iPhone 14 Pro Max Portrait (430x932)', width: 430, height: 932 },
      { label: 'iPhone 14 Pro Max Paysage (932x430)', width: 932, height: 430 },
      { label: 'Android phone Portrait (360x800)', width: 360, height: 800 },
      { label: 'Android phone Paysage (800x360)', width: 800, height: 360 },
      { label: 'iPad 7 Portrait (810x1050)', width: 810, height: 1050 },
      { label: 'iPad 7 Paysage (1080x790)', width: 1080, height: 790 },
      { label: 'iPad 10 Portrait (820x1140)', width: 820, height: 1140 },
      { label: 'iPad 10 Paysage (1180x784)', width: 1180, height: 784 },
      { label: 'iPad Pro 11\" Portrait (834x1194)', width: 834, height: 1194 },
      { label: 'iPad Pro 11\" Paysage (1194x834)', width: 1194, height: 834 },
      { label: 'iPad Pro 12.9\" Portrait (1024x1366)', width: 1024, height: 1366 },
      { label: 'iPad Pro 12.9\" Paysage (1366x1024)', width: 1366, height: 1024 },
      { label: 'Laptop 1366x768', width: 1366, height: 768 },
      { label: 'Desktop 1920x1080', width: 1920, height: 1080 },
    ];
    
    presets.forEach((p, index) => {
      const opt = document.createElement('option');
      opt.value = String(index);
      opt.textContent = p.label;
      if (p.width === this.containerWidth && p.height === this.containerHeight) {
        opt.selected = true;
      }
      presetSelect.appendChild(opt);
    });
    
    presetSelect.onchange = () => {
      const idx = Number(presetSelect.value);
      if (Number.isNaN(idx) || !presets[idx]) return;
      const { width, height } = presets[idx];
      this.applyCanvasSize(width, height);
    };
    
    presetGroup.appendChild(presetLabel);
    presetGroup.appendChild(presetSelect);
    
    // Groupe Auto layout avec icônes de loupe
    const minusBtn = document.createElement('button');
    minusBtn.className = 'canvas-editor-btn';
    minusBtn.innerHTML = '🔍−';
    minusBtn.title = 'Réduire la taille des faders (12px)';
    minusBtn.style.padding = '6px 10px';
    minusBtn.style.fontSize = '12px';
    minusBtn.onclick = () => {
      this.autoLayoutFaderHeight = Math.max(36, this.autoLayoutFaderHeight - 12);
      this.saveAutoLayoutFaderHeight();
    };
    
    const plusBtn = document.createElement('button');
    plusBtn.className = 'canvas-editor-btn';
    plusBtn.innerHTML = '🔍+';
    plusBtn.title = 'Agrandir la taille des faders (12px)';
    plusBtn.style.padding = '6px 10px';
    plusBtn.style.fontSize = '12px';
    plusBtn.onclick = () => {
      this.autoLayoutFaderHeight = Math.min(600, this.autoLayoutFaderHeight + 12);
      this.saveAutoLayoutFaderHeight();
    };
    
    const autoLayoutBtn = document.createElement('button');
    autoLayoutBtn.className = 'canvas-editor-btn';
    autoLayoutBtn.title = 'Auto layout des éléments sélectionnés';
    autoLayoutBtn.textContent = 'Auto layout';
    autoLayoutBtn.style.padding = '6px 12px';
    autoLayoutBtn.style.fontSize = '12px';
    autoLayoutBtn.onclick = () => this.autoLayoutSelected();
    
    // Ajouter tous les éléments au toolbar dans l'ordre (titre en premier, puis les boutons, puis fermer)
    toolbar.appendChild(title);
    toolbar.appendChild(modeBtn);
    toolbar.appendChild(snapBtn);
    toolbar.appendChild(dimensionsInfo);
    toolbar.appendChild(presetGroup);
    toolbar.appendChild(minusBtn);
    toolbar.appendChild(plusBtn);
    toolbar.appendChild(autoLayoutBtn);
    toolbar.appendChild(closeBtn);
    toolbar.appendChild(alignmentToolbar);
    
    // Content
    const content = document.createElement('div');
    content.className = 'canvas-editor-content';
    
    const canvasWrapper = document.createElement('div');
    canvasWrapper.className = 'canvas-editor-canvas-wrapper';
    
    this.canvas = document.createElement('div');
    this.canvas.className = 'canvas-editor-canvas';
    this.canvas.style.width = this.containerWidth + 'px';
    this.canvas.style.height = this.containerHeight + 'px';
    this.canvas.style.backgroundSize = `${this.gridSize}px ${this.gridSize}px`;
    this.canvas.id = 'canvas-editor-canvas';
    
    // Clic sur le canevas vide pour désélectionner
    this.canvas.onclick = (e) => {
      if (e.target === this.canvas) {
        this.clearSelection();
      }
    };
    
    canvasWrapper.appendChild(this.canvas);
    content.appendChild(canvasWrapper);
    
    // Assembler l'overlay (plus de header séparé, tout est dans toolbar)
    this.overlay.appendChild(toolbar);
    this.overlay.appendChild(content);
    
    // Ajouter au DOM
    document.body.appendChild(this.overlay);
    
    // Empêcher l'échat de la touche Escape
    document.addEventListener('keydown', this.handleEscapeKey = (e) => {
      if (e.key === 'Escape') {
        this.close();
      }
    });
  }
  
  close() {
    if (this.overlay && this.overlay.parentElement) {
      this.overlay.parentElement.removeChild(this.overlay);
    }
    document.removeEventListener('keydown', this.handleEscapeKey);
    if (this.onClose) {
      this.onClose();
    }
  }
  
  toggleSnap() {
    this.snapEnabled = !this.snapEnabled;
    const snapBtn = document.getElementById('canvas-snap-btn');
    if (snapBtn) {
      if (this.snapEnabled) {
        snapBtn.classList.add('active');
        snapBtn.innerHTML = '🧲 ON';
      } else {
        snapBtn.classList.remove('active');
        snapBtn.innerHTML = '🧲 OFF';
      }
    }
  }

  toggleMode() {
    this.isEditMode = !this.isEditMode;
    const modeBtn = document.getElementById('canvas-mode-btn');
    if (modeBtn) {
      if (this.isEditMode) {
        modeBtn.textContent = 'ÉDITION';
        modeBtn.style.background = '#667eea';
      } else {
        modeBtn.textContent = 'LIVE';
        modeBtn.style.background = '#4caf50';
      }
    }
    // Ajouter/retirer les classes de mode sur l'overlay
    if (this.overlay) {
      this.overlay.classList.remove('edit-mode', 'live-mode');
      if (this.isEditMode) {
        this.overlay.classList.add('edit-mode');
      } else {
        this.overlay.classList.add('live-mode');
      }
    }
    this.updateElementsState();
    this.clearSelection();
  }

  updateElementsState() {
    const allElements = this.canvas.querySelectorAll('.fixture-group, .scene-button, .sequence-button, .set-button, .monitor2d-placeholder');
    allElements.forEach(el => {
      if (this.isEditMode) {
        el.classList.remove('unlocked');
        // Ajouter les handles si pas déjà présents
        const elementId = el.dataset.elementId;
        if (elementId) {
          const element = this.desk.elements.find(e => e.id === elementId);
          if (element && !el.querySelector('.resize-handle')) {
            this.addResizeHandles(el, element);
          }
        }
      } else {
        el.classList.add('unlocked');
        // Retirer les handles
        el.querySelectorAll('.resize-handle').forEach(handle => handle.remove());
      }
    });
  }
  
  // Utilitaires pour la sauvegarde automatique
  autoSave() {
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
    }
    this.saveTimeout = setTimeout(async () => {
      debug.info('💾 Sauvegarde automatique du canevas...');
      if (window.dmxApp && window.dmxApp.api && window.dmxApp.api.saveCustomDesks) {
        await window.dmxApp.api.saveCustomDesks();
      }
    }, 500);
  }
  
  // Utilitaires pour la grille et les positions
  snapToGrid(value) {
    return Math.round(value / this.gridSize) * this.gridSize;
  }
  
  getElementMargin(element) {
    return 0; // Pas de marge pour permettre les boutons collés côte à côte
  }
  
  getElementLimits(element) {
    const margin = this.getElementMargin(element);
    const minX = margin;
    const minY = margin;
    const maxX = this.containerWidth - element.width - margin;
    const maxY = this.containerHeight - element.height - margin;
    return { minX, minY, maxX, maxY };
  }

  // Valider et corriger la position d'un élément pour qu'il soit dans le canvas
  validateElementPosition(element) {
    const limits = this.getElementLimits(element);
    let changed = false;

    // Corriger X
    if (element.x < limits.minX) {
      element.x = limits.minX;
      changed = true;
    } else if (element.x > limits.maxX) {
      element.x = limits.maxX;
      changed = true;
    }

    // Corriger Y
    if (element.y < limits.minY) {
      element.y = limits.minY;
      changed = true;
    } else if (element.y > limits.maxY) {
      element.y = limits.maxY;
      changed = true;
    }

    // Vérifier aussi que width/height ne dépassent pas
    if (element.width > this.containerWidth) {
      element.width = this.containerWidth - 2 * this.getElementMargin(element);
      changed = true;
    }
    if (element.height > this.containerHeight) {
      element.height = this.containerHeight - 2 * this.getElementMargin(element);
      changed = true;
    }

    return changed;
  }

  // Valider tous les éléments du desk
  validateAllElements() {
    if (!this.desk || !this.desk.elements) return false;
    
    let anyChanged = false;
    this.desk.elements.forEach(element => {
      if (this.validateElementPosition(element)) {
        anyChanged = true;
      }
    });

    if (anyChanged) {
      this.renderElements();
      this.autoSave();
    }

    return anyChanged;
  }

  // Sauvegarder la hauteur des faders pour l'auto-layout
  saveAutoLayoutFaderHeight() {
    if (this.desk) {
      this.desk.autoLayoutFaderHeight = this.autoLayoutFaderHeight;
      this.autoSave();
    }
  }
  
  // Rendu des éléments
  renderElements() {
    this.canvas.innerHTML = '';
    
    // Valider que tous les éléments sont dans le canvas avant de les rendre
    if (this.desk.elements && this.desk.elements.length > 0) {
      this.desk.elements.forEach(element => {
        this.validateElementPosition(element);
      });
    }
    
    if (!this.desk.elements || this.desk.elements.length === 0) {
      // Afficher un message si aucun élément
      const emptyMessage = document.createElement('div');
      emptyMessage.style.position = 'absolute';
      emptyMessage.style.top = '50%';
      emptyMessage.style.left = '50%';
      emptyMessage.style.transform = 'translate(-50%, -50%)';
      emptyMessage.style.color = '#667eea';
      emptyMessage.style.fontSize = '18px';
      emptyMessage.style.fontWeight = '600';
      emptyMessage.textContent = 'Aucun élément configuré. Ajoutez des fixtures/scènes/séquences/sets dans l\'onglet SCENES.';
      this.canvas.appendChild(emptyMessage);
      return;
    }
    
    this.desk.elements.forEach(element => {
      let domElement = null;
      
      if (element.type === 'fixture') {
        domElement = this.createFixtureElement(element);
      } else if (element.type === 'scene') {
        domElement = this.createSceneButton(element);
      } else if (element.type === 'sequence') {
        domElement = this.createSequenceButton(element);
      } else if (element.type === 'set') {
        domElement = this.createSetButton(element);
      } else if (element.type === 'monitor2d') {
        domElement = this.createMonitor2DElement(element);
      }
      
      if (domElement) {
        this.canvas.appendChild(domElement);
        // Ajouter les handles de resize seulement en mode édition
        if (this.isEditMode) {
          this.addResizeHandles(domElement, element);
        }
      }
    });
    
    // Mettre à jour l'état des éléments après le rendu
    this.updateElementsState();
  }
  
  createFixtureElement(element) {
    // Trouver la fixture dans le store (fallback si absente)
    let fixture = this.store.setup?.fixtures?.find(f => f.id === element.targetId);
    if (!fixture) {
      fixture = {
        id: element.targetId,
        name: element.name || 'Fixture',
        type: (element.data && element.data.type) || 'dimmer'
      };
      // Ne pas bloquer l'affichage si la fixture n'est pas dans le store
      // console.warn('Fixture not found in store, using element fallback:', element.targetId);
    }
    
    const fixtureDiv = document.createElement('div');
    fixtureDiv.className = 'fixture-group';
    fixtureDiv.dataset.elementId = element.id;
    fixtureDiv.style.left = element.x + 'px';
    fixtureDiv.style.top = element.y + 'px';
    fixtureDiv.style.width = element.width + 'px';
    fixtureDiv.style.height = element.height + 'px';
    
    // Header avec nom
    const header = document.createElement('div');
    header.className = 'fixture-header';
    
    const info = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'fixture-name';
    name.textContent = fixture.name || element.name;
    
    info.appendChild(name);
    header.appendChild(info);
    fixtureDiv.appendChild(header);
    
    // Faders (simulés en mode EDIT - non fonctionnels)
    const fadersRow = document.createElement('div');
    fadersRow.className = 'faders-row';
    
    if (fixture.type === 'dimmer' || fixture.type === 'Dimmer' || fixture.type === 'DIMMER') {
      const fader = this.createStaticFader(fixture, 'dimmer');
      fadersRow.appendChild(fader);
    } else if (fixture.type === 'rgb' || fixture.type === 'rgbw' || fixture.type === 'RGB' || fixture.type === 'RGBW') {
      // Mode compact RGB
      const rgbCompact = document.createElement('div');
      rgbCompact.className = 'rgb-compact-container';
      
      const synthFader = this.createStaticFader(fixture, 'synth');
      rgbCompact.appendChild(synthFader);
      
      const colorPickerContainer = document.createElement('div');
      colorPickerContainer.className = 'colorpicker-container';
      const colorPicker = document.createElement('input');
      colorPicker.type = 'color';
      colorPicker.className = 'colorpicker-input';
      colorPicker.value = '#ff0000';
      colorPickerContainer.appendChild(colorPicker);
      rgbCompact.appendChild(colorPickerContainer);
      
      fadersRow.appendChild(rgbCompact);
    } else {
      // Fallback générique: afficher un fader type dimmer
      const fader = this.createStaticFader(fixture, 'dimmer');
      fadersRow.appendChild(fader);
    }
    
    fixtureDiv.appendChild(fadersRow);
    
    // Ajuster la police du label
    setTimeout(() => {
      this.adjustFontSizeToFit(name, info, 8, 12);
    }, 0);
    
    // Événements
    fixtureDiv.onmousedown = (e) => this.onElementMouseDown(e, element, fixtureDiv);
    
    return fixtureDiv;
  }
  
  createStaticFader(fixture, type) {
    const fader = document.createElement('div');
    fader.className = 'fader';
    if (type === 'synth') {
      fader.className += ' color-cyan';
    }
    
    const value = document.createElement('div');
    value.className = 'fader-value';
    value.textContent = '128';
    fader.appendChild(value);
    
    const trackContainer = document.createElement('div');
    trackContainer.className = 'fader-track-container';
    
    const track = document.createElement('div');
    track.className = 'fader-track';
    
    const fill = document.createElement('div');
    fill.className = 'fader-fill';
    fill.style.height = '50%';
    
    const thumb = document.createElement('div');
    thumb.className = 'fader-thumb';
    thumb.style.bottom = '50%';
    
    track.appendChild(fill);
    track.appendChild(thumb);
    trackContainer.appendChild(track);
    fader.appendChild(trackContainer);
    
    return fader;
  }
  
  createSceneButton(element) {
    // Trouver la scène dans le store (fallback si absente)
    // Les scènes sont stockées dans store.scenes (pas dans store.setup)
    let scene = (this.store && Array.isArray(this.store.scenes))
      ? this.store.scenes.find(s => String(s.id) === String(element.targetId))
      : null;
    if (!scene) {
      scene = {
        id: element.targetId,
        name: element.name || 'Scene',
        color: (element.data && element.data.color) || '#666666'
      };
      // console.warn('Scene not found in store, using element fallback:', element.targetId);
    }
    
    const btn = document.createElement('div');
    btn.className = 'scene-button';
    btn.dataset.elementId = element.id;
    btn.style.left = element.x + 'px';
    btn.style.top = element.y + 'px';
    btn.style.width = element.width + 'px';
    btn.style.height = element.height + 'px';
    
    // Appliquer la couleur de la scène
    if (scene.color) {
      btn.style.background = scene.color;
      btn.style.backgroundImage = `linear-gradient(135deg, ${scene.color} 0%, ${this.adjustColor(scene.color, -20)} 100%)`;
    }
    
    const nameSpan = document.createElement('div');
    nameSpan.className = 'scene-name';
    nameSpan.textContent = scene.name || element.name;
    btn.appendChild(nameSpan);
    
    // Ajuster la police en fonction de la hauteur
    this.updateButtonFontSize(btn, nameSpan);
    const resizeObserver = new ResizeObserver(() => this.updateButtonFontSize(btn, nameSpan));
    resizeObserver.observe(btn);
    
    // Événements
    btn.onmousedown = (e) => this.onElementMouseDown(e, element, btn);
    
    return btn;
  }
  
  createSequenceButton(element) {
    // Trouver la séquence dans le store (fallback si absente)
    // Les séquences sont stockées dans store.sequences
    let sequence = (this.store && Array.isArray(this.store.sequences))
      ? this.store.sequences.find(s => String(s.id) === String(element.targetId))
      : null;
    if (!sequence) {
      sequence = {
        id: element.targetId,
        name: element.name || 'Sequence'
      };
      // console.warn('Sequence not found in store, using element fallback:', element.targetId);
    }
    
    const btn = document.createElement('div');
    btn.className = 'sequence-button';
    btn.dataset.elementId = element.id;
    btn.style.left = element.x + 'px';
    btn.style.top = element.y + 'px';
    btn.style.width = element.width + 'px';
    btn.style.height = element.height + 'px';
    
    // Appliquer la couleur de la séquence
    const sequenceColor = sequence.color || '#764ba2';
    btn.style.background = sequenceColor;
    btn.style.backgroundImage = `linear-gradient(135deg, ${sequenceColor} 0%, ${sequenceColor}dd 100%)`;

    const nameSpan = document.createElement('div');
    nameSpan.className = 'sequence-name';
    nameSpan.textContent = sequence.name || element.name;
    btn.appendChild(nameSpan);
    
    // Ajuster la police en fonction de la hauteur
    this.updateButtonFontSize(btn, nameSpan);
    const resizeObserver = new ResizeObserver(() => this.updateButtonFontSize(btn, nameSpan));
    resizeObserver.observe(btn);
    
    // Événements
    btn.onmousedown = (e) => this.onElementMouseDown(e, element, btn);
    
    return btn;
  }
  
  createMonitor2DElement(element) {
    // Créer un placeholder pour le Monitor 2D dans l'éditeur
    const placeholder = document.createElement('div');
    placeholder.className = 'monitor2d-placeholder';
    placeholder.dataset.elementId = element.id;
    placeholder.style.position = 'absolute';
    placeholder.style.left = element.x + 'px';
    placeholder.style.top = element.y + 'px';
    placeholder.style.width = element.width + 'px';
    placeholder.style.height = element.height + 'px';
    placeholder.style.background = '#0a0a0a';
    placeholder.style.border = '2px solid #667eea';
    placeholder.style.borderRadius = '8px';
    placeholder.style.display = 'flex';
    placeholder.style.flexDirection = 'column';
    placeholder.style.alignItems = 'center';
    placeholder.style.justifyContent = 'center';
    placeholder.style.color = '#667eea';
    placeholder.style.fontSize = '14px';
    placeholder.style.fontWeight = 'bold';
    placeholder.style.textAlign = 'center';
    placeholder.style.padding = '20px';
    placeholder.style.boxSizing = 'border-box';
    placeholder.style.cursor = 'move';
    
    const icon = document.createElement('div');
    icon.textContent = '🖥️';
    icon.style.fontSize = '48px';
    icon.style.marginBottom = '10px';
    placeholder.appendChild(icon);
    
    const label = document.createElement('div');
    label.textContent = 'Monitor 2D';
    placeholder.appendChild(label);
    
    const dimensions = document.createElement('div');
    dimensions.textContent = `${element.width} × ${element.height}`;
    dimensions.style.fontSize = '11px';
    dimensions.style.opacity = '0.7';
    dimensions.style.marginTop = '5px';
    placeholder.appendChild(dimensions);
    
    // Événements de drag
    placeholder.addEventListener('mousedown', (e) => {
      this.onElementMouseDown(e, element, placeholder);
    });
    
    return placeholder;
  }

  createSetButton(element) {
    // Trouver le set dans le store (fallback si absent)
    // Les sets sont stockés dans store.sets
    let set = (this.store && Array.isArray(this.store.sets))
      ? this.store.sets.find(s => String(s.id) === String(element.targetId))
      : null;
    if (!set) {
      set = {
        id: element.targetId,
        name: element.name || 'Set'
      };
      // console.warn('Set not found in store, using element fallback:', element.targetId);
    }
    
    const btn = document.createElement('div');
    btn.className = 'set-button';
    btn.dataset.elementId = element.id;
    btn.style.left = element.x + 'px';
    btn.style.top = element.y + 'px';
    btn.style.width = element.width + 'px';
    btn.style.height = element.height + 'px';
    
    // Appliquer la couleur du set (ou couleur par défaut)
    const setColor = set.color || '#667eea';
    btn.style.background = setColor;
    btn.style.backgroundImage = `linear-gradient(135deg, ${setColor} 0%, ${setColor}dd 100%)`;

    const nameSpan = document.createElement('div');
    nameSpan.className = 'set-name';
    nameSpan.textContent = set.name || element.name;
    btn.appendChild(nameSpan);
    
    // Ajuster la police en fonction de la hauteur
    this.updateButtonFontSize(btn, nameSpan);
    const resizeObserver = new ResizeObserver(() => this.updateButtonFontSize(btn, nameSpan));
    resizeObserver.observe(btn);
    
    // Événements
    btn.onmousedown = (e) => this.onElementMouseDown(e, element, btn);
    
    return btn;
  }
  
  updateButtonFontSize(btn, nameSpan) {
    const height = btn.offsetHeight;
    if (height < 50) {
      nameSpan.style.fontSize = '10px';
    } else if (height < 70) {
      nameSpan.style.fontSize = '11px';
    } else {
      nameSpan.style.fontSize = '12px';
    }
  }
  
  adjustColor(color, amount) {
    // Fonction pour ajuster la luminosité d'une couleur
    const num = parseInt(color.replace('#', ''), 16);
    const r = Math.max(0, Math.min(255, (num >> 16) + amount));
    const g = Math.max(0, Math.min(255, ((num >> 8) & 0x00FF) + amount));
    const b = Math.max(0, Math.min(255, (num & 0x0000FF) + amount));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }
  
  adjustFontSizeToFit(element, container, minFontSize = 8, maxFontSize = 12) {
    if (!element || !container) return;
    
    const containerWidth = container.offsetWidth;
    let fontSize = maxFontSize;
    element.style.fontSize = fontSize + 'px';
    
    const measureElement = document.createElement('span');
    measureElement.style.position = 'absolute';
    measureElement.style.visibility = 'hidden';
    measureElement.style.whiteSpace = 'nowrap';
    measureElement.style.fontSize = fontSize + 'px';
    measureElement.style.fontWeight = element.style.fontWeight || '600';
    measureElement.textContent = element.textContent;
    document.body.appendChild(measureElement);
    
    let textWidth = measureElement.offsetWidth;
    
    while (textWidth > containerWidth && fontSize > minFontSize) {
      fontSize -= 0.5;
      measureElement.style.fontSize = fontSize + 'px';
      textWidth = measureElement.offsetWidth;
    }
    
    document.body.removeChild(measureElement);
    element.style.fontSize = fontSize + 'px';
  }
  
  // Drag & Drop
  onElementMouseDown(e, element, domElement) {
    // En mode LIVE, ne pas permettre le drag
    if (!this.isEditMode) {
      return;
    }
    
    // Empêcher la propagation vers le canvas
    e.stopPropagation();
    
    // Si Ctrl est pressé, ajouter à la sélection
    if (e.ctrlKey) {
      this.toggleElementSelection(element.id, domElement);
      return;
    }
    
    // Début du drag
    const rect = domElement.getBoundingClientRect();
    const canvasRect = this.canvas.getBoundingClientRect();
    
    this.dragOffset.x = e.clientX - rect.left;
    this.dragOffset.y = e.clientY - rect.top;
    
    // Si l'élément fait partie de la sélection, drag tous les éléments sélectionnés
    if (this.selectedElements.includes(element.id)) {
      this.draggedSelectedElements = this.selectedElements.map(id => {
        const el = this.desk.elements.find(e => e.id === id);
        const domEl = this.canvas.querySelector(`[data-element-id="${id}"]`);
        return { element: el, domElement: domEl, startX: el.x, startY: el.y };
      });
    } else {
      // Sinon, désélectionner et drag uniquement cet élément
      this.clearSelection();
      this.draggedElement = element;
      this.draggedDomElement = domElement;
    }
    
    this.isDragging = false; // Sera true au premier mouvement
    this.lastGridX = this.snapToGrid(element.x);
    this.lastGridY = this.snapToGrid(element.y);
    
    domElement.classList.add('dragging');
    
    // Event listeners
    document.addEventListener('mousemove', this.onDocumentMouseMove);
    document.addEventListener('mouseup', this.onDocumentMouseUp);
  }
  
  onDocumentMouseMove = (e) => {
    if (this.resizeElement) {
      // Mode resize
      this.onResizeMove(e);
      return;
    }
    
    if (!this.draggedElement && this.draggedSelectedElements.length === 0) return;
    
    this.isDragging = true;
    
    const canvasRect = this.canvas.getBoundingClientRect();
    const x = e.clientX - canvasRect.left - this.dragOffset.x;
    const y = e.clientY - canvasRect.top - this.dragOffset.y;
    
    // Snap sur grille
    const gridX = this.snapToGrid(x);
    const gridY = this.snapToGrid(y);
    
    // Déplacer uniquement si on change de case de grille
    if (gridX === this.lastGridX && gridY === this.lastGridY) {
      return;
    }
    
    this.lastGridX = gridX;
    this.lastGridY = gridY;
    
    if (this.draggedSelectedElements.length > 0) {
      // Drag multi-sélection
      const firstElement = this.draggedSelectedElements[0];
      const deltaX = gridX - firstElement.startX;
      const deltaY = gridY - firstElement.startY;
      
      this.draggedSelectedElements.forEach(({ element, domElement, startX, startY }) => {
        const newX = startX + deltaX;
        const newY = startY + deltaY;
        
        // Snap et limites
        const limits = this.getElementLimits(element);
        const finalX = Math.max(limits.minX, Math.min(limits.maxX, newX));
        const finalY = Math.max(limits.minY, Math.min(limits.maxY, newY));
        
        // Appliquer snap magnétique si activé
        let snapPosition = null;
        if (this.snapEnabled) {
          const excludeIds = this.draggedSelectedElements.map(d => d.element.id);
          snapPosition = this.findSnapPosition({ ...element, x: finalX, y: finalY }, excludeIds);
        }
        
        element.x = snapPosition ? (snapPosition.x !== null ? snapPosition.x : finalX) : finalX;
        element.y = snapPosition ? (snapPosition.y !== null ? snapPosition.y : finalY) : finalY;
        
        domElement.style.left = element.x + 'px';
        domElement.style.top = element.y + 'px';
      });
    } else if (this.draggedElement) {
      // Drag simple
      const limits = this.getElementLimits(this.draggedElement);
      const finalX = Math.max(limits.minX, Math.min(limits.maxX, gridX));
      const finalY = Math.max(limits.minY, Math.min(limits.maxY, gridY));
      
      // Appliquer snap magnétique si activé
      let snapPosition = null;
      if (this.snapEnabled) {
        snapPosition = this.findSnapPosition({ ...this.draggedElement, x: finalX, y: finalY }, []);
      }
      
      this.draggedElement.x = snapPosition ? (snapPosition.x !== null ? snapPosition.x : finalX) : finalX;
      this.draggedElement.y = snapPosition ? (snapPosition.y !== null ? snapPosition.y : finalY) : finalY;
      
      this.draggedDomElement.style.left = this.draggedElement.x + 'px';
      this.draggedDomElement.style.top = this.draggedElement.y + 'px';
    }
  }
  
  onDocumentMouseUp = (e) => {
    if (this.resizeElement) {
      this.onResizeEnd(e);
      return;
    }
    
    if (this.draggedDomElement) {
      this.draggedDomElement.classList.remove('dragging');
    }
    
    if (this.draggedSelectedElements.length > 0) {
      this.draggedSelectedElements.forEach(({ domElement }) => {
        domElement.classList.remove('dragging');
      });
    }
    
    if (this.isDragging) {
      this.autoSave();
    }
    
    this.draggedElement = null;
    this.draggedDomElement = null;
    this.draggedSelectedElements = [];
    this.isDragging = false;
    this.lastGridX = null;
    this.lastGridY = null;
    
    document.removeEventListener('mousemove', this.onDocumentMouseMove);
    document.removeEventListener('mouseup', this.onDocumentMouseUp);
  }
  
  // Snap magnétique
  findSnapPosition(element, excludeIds = []) {
    let snapX = null;
    let snapY = null;
    let minDistanceX = this.snapThreshold;
    let minDistanceY = this.snapThreshold;
    
    const elementMargin = this.getElementMargin(element);
    const left = element.x;
    const right = element.x + element.width;
    const top = element.y;
    const bottom = element.y + element.height;
    const centerX = left + element.width / 2;
    const centerY = top + element.height / 2;
    
    this.desk.elements.forEach(other => {
      if (other.id === element.id) return;
      if (excludeIds.includes(other.id)) return;
      
      const otherMargin = this.getElementMargin(other);
      const totalMargin = elementMargin + otherMargin;
      
      const otherLeft = other.x;
      const otherRight = other.x + other.width;
      const otherTop = other.y;
      const otherBottom = other.y + other.height;
      const otherCenterX = otherLeft + other.width / 2;
      const otherCenterY = otherTop + other.height / 2;
      
      // Snap horizontal
      if (Math.abs(left - otherRight - totalMargin) < minDistanceX) {
        snapX = otherRight + totalMargin;
        minDistanceX = Math.abs(left - otherRight - totalMargin);
      }
      if (Math.abs(right - otherLeft + totalMargin) < minDistanceX) {
        snapX = otherLeft - element.width - totalMargin;
        minDistanceX = Math.abs(right - otherLeft + totalMargin);
      }
      if (Math.abs(left - otherLeft) < minDistanceX) {
        snapX = otherLeft;
        minDistanceX = Math.abs(left - otherLeft);
      }
      if (Math.abs(right - otherRight) < minDistanceX) {
        snapX = otherRight - element.width;
        minDistanceX = Math.abs(right - otherRight);
      }
      if (Math.abs(centerX - otherCenterX) < minDistanceX) {
        snapX = otherCenterX - element.width / 2;
        minDistanceX = Math.abs(centerX - otherCenterX);
      }
      
      // Snap vertical
      if (Math.abs(top - otherBottom - totalMargin) < minDistanceY) {
        snapY = otherBottom + totalMargin;
        minDistanceY = Math.abs(top - otherBottom - totalMargin);
      }
      if (Math.abs(bottom - otherTop + totalMargin) < minDistanceY) {
        snapY = otherTop - element.height - totalMargin;
        minDistanceY = Math.abs(bottom - otherTop + totalMargin);
      }
      if (Math.abs(top - otherTop) < minDistanceY) {
        snapY = otherTop;
        minDistanceY = Math.abs(top - otherTop);
      }
      if (Math.abs(bottom - otherBottom) < minDistanceY) {
        snapY = otherBottom - element.height;
        minDistanceY = Math.abs(bottom - otherBottom);
      }
      if (Math.abs(centerY - otherCenterY) < minDistanceY) {
        snapY = otherCenterY - element.height / 2;
        minDistanceY = Math.abs(centerY - otherCenterY);
      }
    });
    
    return { x: snapX, y: snapY };
  }
  
  // Resize
  addResizeHandles(domElement, element) {
    const handles = ['nw', 'ne', 'sw', 'se'];
    handles.forEach(position => {
      const handle = document.createElement('div');
      handle.className = `resize-handle ${position}`;
      handle.dataset.position = position;
      handle.onmousedown = (e) => this.onResizeStart(e, element, domElement, position);
      domElement.appendChild(handle);
    });
  }
  
  onResizeStart(e, element, domElement, position) {
    e.stopPropagation();
    e.preventDefault();
    
    this.resizeElement = element;
    this.resizeDomElement = domElement;
    this.resizeHandle = position;
    this.resizeStartPos = { x: e.clientX, y: e.clientY };
    this.resizeStartSize = {
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height
    };
    
    document.addEventListener('mousemove', this.onDocumentMouseMove);
    document.addEventListener('mouseup', this.onDocumentMouseUp);
  }
  
  onResizeMove(e) {
    if (!this.resizeElement) return;
    
    const deltaX = e.clientX - this.resizeStartPos.x;
    const deltaY = e.clientY - this.resizeStartPos.y;
    
    let newX = this.resizeStartSize.x;
    let newY = this.resizeStartSize.y;
    let newWidth = this.resizeStartSize.width;
    let newHeight = this.resizeStartSize.height;
    
    // Appliquer le delta selon la poignée
    if (this.resizeHandle.includes('n')) {
      newY = this.resizeStartSize.y + deltaY;
      newHeight = this.resizeStartSize.height - deltaY;
    }
    if (this.resizeHandle.includes('s')) {
      newHeight = this.resizeStartSize.height + deltaY;
    }
    if (this.resizeHandle.includes('w')) {
      newX = this.resizeStartSize.x + deltaX;
      newWidth = this.resizeStartSize.width - deltaX;
    }
    if (this.resizeHandle.includes('e')) {
      newWidth = this.resizeStartSize.width + deltaX;
    }
    
    // Snap sur grille
    newX = this.snapToGrid(newX);
    newY = this.snapToGrid(newY);
    newWidth = this.snapToGrid(newWidth);
    newHeight = this.snapToGrid(newHeight);
    
    // Tailles minimales
    const minSize = 40;
    if (newWidth < minSize) newWidth = minSize;
    if (newHeight < minSize) newHeight = minSize;
    
    // Limites du conteneur avec marges
    const limits = this.getElementLimits({ ...this.resizeElement, width: newWidth, height: newHeight });
    newX = Math.max(limits.minX, Math.min(newX, limits.maxX));
    newY = Math.max(limits.minY, Math.min(newY, limits.maxY));
    
    // S'assurer que width/height ne dépassent pas le canvas
    const margin = this.getElementMargin(this.resizeElement);
    const maxWidth = this.containerWidth - newX - margin;
    const maxHeight = this.containerHeight - newY - margin;
    if (newWidth > maxWidth) newWidth = maxWidth;
    if (newHeight > maxHeight) newHeight = maxHeight;
    
    // Appliquer
    this.resizeElement.x = newX;
    this.resizeElement.y = newY;
    this.resizeElement.width = newWidth;
    this.resizeElement.height = newHeight;
    
    this.resizeDomElement.style.left = newX + 'px';
    this.resizeDomElement.style.top = newY + 'px';
    this.resizeDomElement.style.width = newWidth + 'px';
    this.resizeDomElement.style.height = newHeight + 'px';
  }
  
  onResizeEnd(e) {
    this.autoSave();
    
    this.resizeElement = null;
    this.resizeDomElement = null;
    this.resizeHandle = null;
    
    document.removeEventListener('mousemove', this.onDocumentMouseMove);
    document.removeEventListener('mouseup', this.onDocumentMouseUp);
  }
  
  // Multi-sélection
  toggleElementSelection(elementId, domElement) {
    const index = this.selectedElements.indexOf(elementId);
    
    if (index > -1) {
      // Désélectionner
      this.selectedElements.splice(index, 1);
      domElement.classList.remove('selected');
    } else {
      // Sélectionner
      this.selectedElements.push(elementId);
      domElement.classList.add('selected');
    }
    
    this.updateAlignmentToolbar();
  }
  
  clearSelection() {
    this.selectedElements.forEach(id => {
      const domElement = this.canvas.querySelector(`[data-element-id="${id}"]`);
      if (domElement) {
        domElement.classList.remove('selected');
      }
    });
    this.selectedElements = [];
    this.updateAlignmentToolbar();
  }
  
  updateAlignmentToolbar() {
    const toolbar = document.getElementById('canvas-alignment-toolbar');
    const count = document.getElementById('canvas-selection-count');
    
    if (this.selectedElements.length > 1) {
      toolbar.classList.remove('hidden');
      count.textContent = `${this.selectedElements.length} sélectionné(s)`;
    } else {
      toolbar.classList.add('hidden');
    }
  }
  
  // Alignement et distribution
  alignSelected(direction) {
    if (this.selectedElements.length < 2) return;
    
    const selectedElems = this.selectedElements.map(id => {
      const element = this.desk.elements.find(e => e.id === id);
      const domElement = this.canvas.querySelector(`[data-element-id="${id}"]`);
      return { element, domElement };
    });
    
    if (direction === 'left') {
      const minX = Math.min(...selectedElems.map(({ element }) => element.x));
      selectedElems.forEach(({ element, domElement }) => {
        element.x = minX;
        domElement.style.left = minX + 'px';
      });
    } else if (direction === 'right') {
      const maxX = Math.max(...selectedElems.map(({ element }) => element.x + element.width));
      selectedElems.forEach(({ element, domElement }) => {
        element.x = maxX - element.width;
        domElement.style.left = element.x + 'px';
      });
    } else if (direction === 'top') {
      const minY = Math.min(...selectedElems.map(({ element }) => element.y));
      selectedElems.forEach(({ element, domElement }) => {
        element.y = minY;
        domElement.style.top = minY + 'px';
      });
    } else if (direction === 'bottom') {
      const maxY = Math.max(...selectedElems.map(({ element }) => element.y + element.height));
      selectedElems.forEach(({ element, domElement }) => {
        element.y = maxY - element.height;
        domElement.style.top = element.y + 'px';
      });
    }
    
    this.autoSave();
  }
  
  /**
   * Appliquer une nouvelle taille de canevas depuis un preset
   */
  applyCanvasSize(width, height) {
    const w = Math.max(200, this.snapToGrid(width));
    const h = Math.max(200, this.snapToGrid(height));
    
    this.containerWidth = w;
    this.containerHeight = h;
    
    // Mettre à jour le desk pour la persistance
    if (this.desk) {
      this.desk.width = w;
      this.desk.height = h;
    }
    
    // Mettre à jour le canevas
    if (this.canvas) {
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.canvas.style.backgroundSize = `${this.gridSize}px ${this.gridSize}px`;
    }
    
    // Mettre à jour le label des dimensions
    const dimensionsLabel = document.getElementById('canvas-dimensions-label');
    if (dimensionsLabel) {
      dimensionsLabel.textContent = `${w}×${h}`;
    }
    
    // Valider tous les éléments après le redimensionnement
    this.validateAllElements();
    
    this.autoSave();
  }
  
  applyWidthToSelected() {
    if (this.selectedElements.length < 2) return;
    
    const firstElement = this.desk.elements.find(e => e.id === this.selectedElements[0]);
    const targetWidth = firstElement.width;
    
    this.selectedElements.slice(1).forEach(id => {
      const element = this.desk.elements.find(e => e.id === id);
      const domElement = this.canvas.querySelector(`[data-element-id="${id}"]`);
      
      element.width = targetWidth;
      domElement.style.width = targetWidth + 'px';
    });
    
    this.autoSave();
  }
  
  applyHeightToSelected() {
    if (this.selectedElements.length < 2) return;
    
    const firstElement = this.desk.elements.find(e => e.id === this.selectedElements[0]);
    const targetHeight = firstElement.height;
    
    this.selectedElements.slice(1).forEach(id => {
      const element = this.desk.elements.find(e => e.id === id);
      const domElement = this.canvas.querySelector(`[data-element-id="${id}"]`);
      
      element.height = targetHeight;
      domElement.style.height = targetHeight + 'px';
    });
    
    this.autoSave();
  }
  
  distributeSelected(direction) {
    if (this.selectedElements.length < 3) return;
    
    const selectedElems = this.selectedElements.map(id => {
      const element = this.desk.elements.find(e => e.id === id);
      const domElement = this.canvas.querySelector(`[data-element-id="${id}"]`);
      return { element, domElement };
    });
    
    if (direction === 'horizontal') {
      selectedElems.sort((a, b) => a.element.x - b.element.x);
      const first = selectedElems[0].element;
      const last = selectedElems[selectedElems.length - 1].element;
      const totalSpace = (last.x - (first.x + first.width));
      const spacing = totalSpace / (selectedElems.length - 1);
      
      let currentX = first.x + first.width + spacing;
      for (let i = 1; i < selectedElems.length - 1; i++) {
        const { element, domElement } = selectedElems[i];
        element.x = currentX;
        domElement.style.left = element.x + 'px';
        currentX += element.width + spacing;
      }
    } else if (direction === 'vertical') {
      selectedElems.sort((a, b) => a.element.y - b.element.y);
      const first = selectedElems[0].element;
      const last = selectedElems[selectedElems.length - 1].element;
      const totalSpace = (last.y - (first.y + first.height));
      const spacing = totalSpace / (selectedElems.length - 1);
      
      let currentY = first.y + first.height + spacing;
      for (let i = 1; i < selectedElems.length - 1; i++) {
        const { element, domElement } = selectedElems[i];
        element.y = currentY;
        domElement.style.top = element.y + 'px';
        currentY += element.height + spacing;
      }
    }
    
    this.autoSave();
  }
  
  /**
   * Créer une ligne à partir de la sélection.
   * - Le premier élément sélectionné sert de référence (position + dimensions).
   * - Les autres éléments sont alignés de gauche à droite, bords supérieurs alignés,
   *   et se touchent (pas d'espace entre les cadres).
   */
  arrangeLineFromSelection() {
    if (!this.selectedElements || this.selectedElements.length < 2) return;
    
    const ids = this.selectedElements.slice(); // ordre de sélection
    const refId = ids[0];
    const ref = this.desk.elements.find(e => e.id === refId);
    if (!ref) return;
    
    const baseX = this.snapToGrid(ref.x);
    const baseY = this.snapToGrid(ref.y);
    const width = this.snapToGrid(ref.width);
    const height = this.snapToGrid(ref.height);
    
    let currentX = baseX;
    ids.forEach((id, index) => {
      const el = this.desk.elements.find(e => e.id === id);
      if (!el) return;
      const domElement = this.canvas.querySelector(`[data-element-id="${id}"]`);
      el.width = width;
      el.height = height;
      el.x = this.snapToGrid(currentX);
      el.y = baseY;
      if (domElement) {
        domElement.style.left = el.x + 'px';
        domElement.style.top = el.y + 'px';
        domElement.style.width = el.width + 'px';
        domElement.style.height = el.height + 'px';
      }
      currentX += width; // se touchent, pas de gap
    });
    
    this.autoSave();
  }
  
  /**
   * Créer une colonne à partir de la sélection.
   * - Le premier élément sélectionné sert de référence (position + dimensions).
   * - Les autres éléments sont alignés de haut en bas, bords gauches alignés,
   *   et se touchent verticalement.
   */
  arrangeColumnFromSelection() {
    if (!this.selectedElements || this.selectedElements.length < 2) return;
    
    const ids = this.selectedElements.slice(); // ordre de sélection
    const refId = ids[0];
    const ref = this.desk.elements.find(e => e.id === refId);
    if (!ref) return;
    
    const baseX = this.snapToGrid(ref.x);
    const baseY = this.snapToGrid(ref.y);
    const width = this.snapToGrid(ref.width);
    const height = this.snapToGrid(ref.height);
    
    let currentY = baseY;
    ids.forEach((id) => {
      const el = this.desk.elements.find(e => e.id === id);
      if (!el) return;
      const domElement = this.canvas.querySelector(`[data-element-id="${id}"]`);
      el.width = width;
      el.height = height;
      el.x = baseX;
      el.y = this.snapToGrid(currentY);
      if (domElement) {
        domElement.style.left = el.x + 'px';
        domElement.style.top = el.y + 'px';
        domElement.style.width = el.width + 'px';
        domElement.style.height = el.height + 'px';
      }
      currentY += height; // se touchent, pas de gap
    });
    
    this.autoSave();
  }
  
  /**
   * Auto layout: organise les éléments selon les règles précises :
   * - Faders : ratio 1:3 (largeur = hauteur / 3)
   * - Boutons : 150% de la largeur d'un fader, 25% de sa hauteur
   * - Un bloc de 3 faders = un bloc de 2 colonnes de 4 boutons
   * - 4 boutons = hauteur d'un fader
   * - Afficher tous les faders, puis tous les boutons
   * - Terminer la dernière ligne de faders par des boutons s'il y a la place
   */
  autoLayoutSelected() {
    const ids = (this.selectedElements && this.selectedElements.length > 0)
      ? this.selectedElements.slice()
      : (this.desk.elements || []).map(el => el.id);
    if (!ids || ids.length === 0) return;
    
    // Séparer faders et boutons
    const selected = ids
      .map(id => this.desk.elements.find(e => e.id === id))
      .filter(Boolean);
    const faders = selected.filter(e => e.type === 'fixture');
    const buttons = selected.filter(e => e.type === 'scene' || e.type === 'sequence' || e.type === 'set');
    
    const totalElements = faders.length + buttons.length;
    if (totalElements === 0) return;
    
    // Marges minimales
    const margin = 4;
    const availableWidth = this.containerWidth - 2 * margin;
    const availableHeight = this.containerHeight - 2 * margin;
    
    // Calculer les dimensions selon les règles précises
    // faderH est défini par autoLayoutFaderHeight (pas de 12px)
    const faderH = this.autoLayoutFaderHeight;
    const faderW = Math.floor(faderH / 3); // Ratio 1:3
    const buttonW = Math.floor(faderW * 1.5); // 150% de la largeur d'un fader
    
    // IMPORTANT : Calculer buttonH et gap pour que 4 boutons + 3 gaps = faderH exactement
    // On veut : 4 * buttonH + 3 * gap = faderH
    // Si on fixe gap = 4px (espacement standard), alors :
    // buttonH = (faderH - 3 * gap) / 4
    const gap = 4; // Espacement fixe entre éléments
    const buttonH = Math.floor((faderH - 3 * gap) / 4); // Calculé pour que 4 boutons + 3 gaps = faderH
    
    // Vérifier que les dimensions sont valides
    if (faderW < 12 || faderH < 36 || buttonW < 12 || buttonH < 9) {
      console.warn('Dimensions trop petites pour l\'auto-layout');
      return;
    }
    
    // Vérifier que l'alignement est correct (4 boutons + 3 gaps doivent faire faderH)
    const totalButtonHeight = 4 * buttonH + 3 * gap;
    if (Math.abs(totalButtonHeight - faderH) > 1) {
      console.warn(`Alignement imparfait : 4 boutons + 3 gaps = ${totalButtonHeight}, faderH = ${faderH}`);
    }
    
    // Calculer combien d'éléments tiennent par ligne
    const fadersPerRow = Math.floor((availableWidth + gap) / (faderW + gap));
    const buttonsPerRow = Math.floor((availableWidth + gap) / (buttonW + gap));
    
    if (fadersPerRow < 1 && faders.length > 0) {
      console.warn('Pas assez de place pour les faders');
      return;
    }
    if (buttonsPerRow < 1 && buttons.length > 0) {
      console.warn('Pas assez de place pour les boutons');
      return;
    }
    
    // Calculer le nombre de lignes nécessaires pour les faders
    const faderRows = faders.length > 0 ? Math.ceil(faders.length / fadersPerRow) : 0;
    
    // Placer les faders d'abord
    let currentY = margin;
    let faderIndex = 0;
    let lastFaderRowEndX = margin; // Position X où se termine la dernière ligne de faders
    
    for (let row = 0; row < faderRows; row++) {
      let currentX = margin;
      let itemsInRow = 0;
      
      while (faderIndex < faders.length && itemsInRow < fadersPerRow) {
        const fader = faders[faderIndex];
        fader.x = currentX;
        fader.y = currentY;
        fader.width = faderW;
        fader.height = faderH;
        
        // Vérifier que l'élément est dans le canvas
        if (fader.x + fader.width > this.containerWidth - margin) {
          fader.x = this.containerWidth - fader.width - margin;
        }
        if (fader.y + fader.height > this.containerHeight - margin) {
          fader.y = this.containerHeight - fader.height - margin;
        }
        
        currentX += faderW + gap;
        itemsInRow++;
        faderIndex++;
      }
      
      // Mémoriser où se termine cette ligne (pour la dernière ligne seulement)
      if (row === faderRows - 1) {
        lastFaderRowEndX = currentX - gap; // Retirer le dernier gap
      }
      
      currentY += faderH + gap;
    }
    
    // Calculer combien de colonnes de 4 boutons peuvent tenir dans l'espace restant
    // de la dernière ligne de faders
    const remainingWidth = availableWidth - (lastFaderRowEndX - margin);
    const buttonColumnsInLastRow = Math.floor(remainingWidth / (buttonW + gap));
    
    // Calculer combien de boutons peuvent être placés dans la dernière ligne de faders
    let buttonsInLastFaderRow = 0;
    if (faderRows > 0 && buttonColumnsInLastRow > 0 && buttons.length > 0) {
      // On peut placer jusqu'à buttonColumnsInLastRow colonnes de 4 boutons
      // Chaque colonne contient 4 boutons empilés verticalement
      const maxButtonsInLastRow = buttonColumnsInLastRow * 4;
      buttonsInLastFaderRow = Math.min(maxButtonsInLastRow, buttons.length);
    }
    
    // Placer les boutons dans la dernière ligne de faders si possible
    let buttonIndex = 0;
    let lastFaderRowY = faderRows > 0 ? currentY - faderH - gap : margin; // Y de la dernière ligne de faders
    
    if (buttonsInLastFaderRow > 0) {
      let currentX = lastFaderRowEndX + gap; // Commencer après la fin des faders
      let columnsPlaced = 0;
      
      while (buttonIndex < buttons.length && columnsPlaced < buttonColumnsInLastRow && buttonIndex < buttonsInLastFaderRow) {
        // Placer une colonne de 4 boutons
        for (let i = 0; i < 4 && buttonIndex < buttons.length && buttonIndex < buttonsInLastFaderRow; i++) {
          const button = buttons[buttonIndex];
          button.x = currentX;
          button.y = lastFaderRowY + (i * (buttonH + gap));
          button.width = buttonW;
          button.height = buttonH;
          
          // Vérifier que l'élément est dans le canvas
          if (button.x + button.width > this.containerWidth - margin) {
            button.x = this.containerWidth - button.width - margin;
          }
          if (button.y + button.height > this.containerHeight - margin) {
            button.y = this.containerHeight - button.height - margin;
          }
          
          buttonIndex++;
        }
        
        currentX += buttonW + gap;
        columnsPlaced++;
      }
    }
    
    // Placer les boutons restants dans de nouvelles lignes
    if (buttonIndex < buttons.length) {
      // Calculer combien de lignes de boutons sont nécessaires
      // Chaque ligne contient buttonsPerRow boutons
      const remainingButtons = buttons.length - buttonIndex;
      const buttonRows = Math.ceil(remainingButtons / buttonsPerRow);
      
      // Si on a placé des boutons dans la dernière ligne de faders, continuer sur la ligne suivante
      // Sinon, commencer à currentY (qui est après les faders, ou margin si pas de faders)
      let buttonStartY = currentY;
      if (buttonsInLastFaderRow > 0) {
        // On a déjà utilisé la dernière ligne de faders, donc on continue sur la ligne suivante
        buttonStartY = currentY;
      } else if (faderRows === 0) {
        // Pas de faders, commencer au début
        buttonStartY = margin;
      }
      
      // Vérifier que tout tient en hauteur
      const totalHeight = faderRows * (faderH + gap) + buttonRows * (buttonH + gap) - gap;
      if (totalHeight > availableHeight) {
        console.warn('Pas assez de place en hauteur pour tous les éléments');
        // On continue quand même, mais on s'arrête si on dépasse
      }
      
      currentY = buttonStartY;
      for (let row = 0; row < buttonRows && buttonIndex < buttons.length; row++) {
        let currentX = margin;
        let itemsInRow = 0;
        
        while (buttonIndex < buttons.length && itemsInRow < buttonsPerRow) {
          const button = buttons[buttonIndex];
          button.x = currentX;
          button.y = currentY;
          button.width = buttonW;
          button.height = buttonH;
          
          // Vérifier que l'élément est dans le canvas
          if (button.x + button.width > this.containerWidth - margin) {
            button.x = this.containerWidth - button.width - margin;
          }
          if (button.y + button.height > this.containerHeight - margin) {
            button.y = this.containerHeight - button.height - margin;
            // Si on dépasse, arrêter
            if (button.y < currentY) break;
          }
          
          currentX += buttonW + gap;
          itemsInRow++;
          buttonIndex++;
        }
        
        currentY += buttonH + gap;
      }
    }
    
    // Appliquer au DOM
    const applyIds = new Set(ids);
    (this.desk.elements || []).forEach(el => {
      if (!applyIds.has(el.id)) return;
      const dom = this.canvas.querySelector(`[data-element-id="${el.id}"]`);
      if (!dom) return;
      dom.style.left = el.x + 'px';
      dom.style.top = el.y + 'px';
      dom.style.width = el.width + 'px';
      dom.style.height = el.height + 'px';
    });
    
    this.renderElements();
    this.autoSave();
  }
}

// Export global et module
if (typeof window !== 'undefined') {
  window.CanvasEditor = CanvasEditor;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CanvasEditor };
}
// Export ES6
export { CanvasEditor };

