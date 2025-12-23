// Gestionnaire des Custom Desks personnalisables
import { store } from './store.js';
import { Fader } from './fader.js';
import { debug } from './debug.js';

export class CustomDesksManager {
  constructor(api) {
    this.api = api;
    this.selectedElement = null;
    this.draggedElement = null;
    this.dragOffset = { x: 0, y: 0 };
    this.resizeHandle = null;
    this.resizeStartPos = null;
    this.resizeStartSize = null;
    this.isDraggingFromPalette = false;
    this.paletteItemType = null;
    this.paletteItemId = null;
    this.saveTimeout = null; // Pour le debounce de la sauvegarde automatique
    this.faderInstances = new Map(); // Map: "fixtureId:channelIndex" -> Fader instance
  }

  // Initialiser l'éditeur
  init() {
    debug.info('CustomDesksManager initialized');
  }

  // Obtenir le custom desk actuel
  getCurrentDesk() {
    const index = store.currentCustomDesk - 1;
    return store.customDesks[index];
  }

  // Snap sur grille
  snapToGrid(value, gridSize) {
    return Math.round(value / gridSize) * gridSize;
  }

  // Sauvegarder dans le store avec debounce
  saveToStore() {
    // Annuler le timeout précédent
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
    }

    // Sauvegarder après 500ms d'inactivité
    this.saveTimeout = setTimeout(() => {
      debug.info('💾 Sauvegarde automatique des custom desks...');
      // Le store contient déjà les références aux objets, pas besoin de copie
      // Les modifications sont déjà dans store.customDesks
      
      // Optionnel : sauvegarder dans le snapshot si on veut persister
      if (window.dmxApp && window.dmxApp.snapshotsManager) {
        // La sauvegarde dans les snapshots se fera lors du prochain save manuel
        debug.verbose('Custom desks mis à jour dans le store');
      }
    }, 500);
  }

  // Générer un ID unique pour un élément
  generateElementId() {
    return 'elem_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  // Ajouter un élément au desk
  addElement(type, targetId, x, y, width, height) {
    const desk = this.getCurrentDesk();
    
    // Pour Monitor 2D, vérifier qu'il n'y en a pas déjà un
    if (type === 'monitor2d') {
      const existingMonitor2D = desk.elements.find(el => el.type === 'monitor2d');
      if (existingMonitor2D) {
        console.warn('[CustomDesk] Un Monitor 2D existe déjà dans ce desk');
        return null;
      }
    }
    
    const element = {
      id: this.generateElementId(),
      type: type,
      targetId: targetId, // null pour monitor2d
      x: this.snapToGrid(x, desk.gridSize),
      y: this.snapToGrid(y, desk.gridSize),
      width: this.snapToGrid(width, desk.gridSize),
      height: this.snapToGrid(height, desk.gridSize)
    };
    desk.elements.push(element);
    this.renderEditor();
    return element;
  }

  // Supprimer un élément
  removeElement(elementId) {
    const desk = this.getCurrentDesk();
    desk.elements = desk.elements.filter(el => el.id !== elementId);
    if (this.selectedElement?.id === elementId) {
      this.selectedElement = null;
    }
    this.renderEditor();
  }

  // Mettre à jour un élément
  updateElement(elementId, updates) {
    const desk = this.getCurrentDesk();
    const element = desk.elements.find(el => el.id === elementId);
    if (element) {
      Object.assign(element, updates);
      // Snap sur grille
      if (updates.x !== undefined) element.x = this.snapToGrid(element.x, desk.gridSize);
      if (updates.y !== undefined) element.y = this.snapToGrid(element.y, desk.gridSize);
      if (updates.width !== undefined) element.width = this.snapToGrid(element.width, desk.gridSize);
      if (updates.height !== undefined) element.height = this.snapToGrid(element.height, desk.gridSize);
      this.renderEditor();
    }
  }

  // Sélectionner un élément
  selectElement(elementId) {
    const desk = this.getCurrentDesk();
    this.selectedElement = desk.elements.find(el => el.id === elementId);
    this.renderEditor();
    this.updatePropertiesPanel();
  }

  // Désélectionner
  deselectElement() {
    this.selectedElement = null;
    this.renderEditor();
    this.updatePropertiesPanel();
  }

  // Render de l'éditeur
  renderEditor() {
    const container = document.getElementById('custom-editor-workspace');
    if (!container) return;

    const desk = this.getCurrentDesk();
    
    // Définir la taille du workspace
    container.style.width = desk.width + 'px';
    container.style.height = desk.height + 'px';
    
    // Définir la grille
    const gridSize = desk.gridSize;
    container.style.backgroundSize = `${gridSize}px ${gridSize}px`;

    // Nettoyer
    container.innerHTML = '';

    // Rendre chaque élément
    desk.elements.forEach(element => {
      const elementDiv = this.renderElement(element);
      container.appendChild(elementDiv);
    });
  }

  // Render d'un élément individuel
  renderElement(element) {
    const div = document.createElement('div');
    div.className = 'custom-element';
    div.dataset.elementId = element.id;
    div.style.left = element.x + 'px';
    div.style.top = element.y + 'px';
    div.style.width = element.width + 'px';
    div.style.height = element.height + 'px';

    if (this.selectedElement?.id === element.id) {
      div.classList.add('selected');
    }

    // Contenu selon le type
    const content = this.renderElementContent(element);
    div.appendChild(content);

    // Poignées de redimensionnement (uniquement si sélectionné)
    if (this.selectedElement?.id === element.id) {
      this.addResizeHandles(div);
    }

    // Events
    div.addEventListener('mousedown', (e) => this.onElementMouseDown(e, element));
    div.addEventListener('click', (e) => {
      e.stopPropagation();
      this.selectElement(element.id);
    });

    // Bouton de suppression
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'custom-element-delete';
    deleteBtn.innerHTML = '×';
    deleteBtn.title = 'Supprimer';
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('Supprimer cet élément ?')) {
        this.removeElement(element.id);
      }
    });
    div.appendChild(deleteBtn);

    return div;
  }

  // Render du contenu d'un élément
  renderElementContent(element) {
    const content = document.createElement('div');
    content.className = 'custom-element-content';

    if (element.type === 'fixture') {
      return this.renderFixtureContent(element);
    } else if (element.type === 'scene') {
      return this.renderSceneContent(element);
    } else if (element.type === 'sequence') {
      return this.renderSequenceContent(element);
    } else if (element.type === 'set') {
      return this.renderSetContent(element);
    } else if (element.type === 'monitor2d') {
      return this.createMonitor2DPlaceholder(element);
    }

    return content;
  }

  // Render d'une fixture
  renderFixtureContent(element) {
    const fixture = store.setup.fixtures.find(f => f.id === element.targetId);
    if (!fixture) {
      const div = document.createElement('div');
      div.textContent = '⚠️ Fixture non trouvée';
      div.style.color = '#ff4444';
      return div;
    }

    const container = document.createElement('div');
    container.className = 'custom-fixture-container';
    container.style.border = '2px solid #00ffff';
    container.style.padding = '8px';
    container.style.height = '100%';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';

    // Label
    const label = document.createElement('div');
    label.className = 'custom-fixture-label';
    label.textContent = fixture.name;
    label.style.color = '#00ffff';
    label.style.fontWeight = 'bold';
    label.style.marginBottom = '8px';
    label.style.textAlign = 'center';
    container.appendChild(label);

    // Indication du type
    const typeInfo = document.createElement('div');
    typeInfo.textContent = `Type: ${fixture.type}`;
    typeInfo.style.fontSize = '11px';
    typeInfo.style.color = '#888';
    typeInfo.style.textAlign = 'center';
    typeInfo.style.marginBottom = '8px';
    container.appendChild(typeInfo);

    return container;
  }

  // Render d'une scène
  renderSceneContent(element) {
    const scene = store.scenes.find(s => s.id === element.targetId);
    if (!scene) {
      const div = document.createElement('div');
      div.textContent = '⚠️ Scène non trouvée';
      div.style.color = '#ff4444';
      return div;
    }

    const button = document.createElement('div');
    button.className = 'custom-scene-button';
    button.style.backgroundColor = scene.color;
    button.style.width = '100%';
    button.style.height = '100%';
    button.style.display = 'flex';
    button.style.flexDirection = 'column';
    button.style.alignItems = 'center';
    button.style.justifyContent = 'center';
    button.style.color = '#fff';
    button.style.fontWeight = 'bold';
    button.style.borderRadius = '4px';

    const name = document.createElement('div');
    name.textContent = scene.name;
    name.style.fontSize = '14px';
    button.appendChild(name);

    const fade = document.createElement('div');
    fade.textContent = `${(scene.fadeTime / 1000).toFixed(1)}s`;
    fade.style.fontSize = '11px';
    fade.style.marginTop = '4px';
    fade.style.opacity = '0.8';
    button.appendChild(fade);

    return button;
  }

  // Render d'une séquence
  renderSequenceContent(element) {
    const sequence = store.sequences.find(s => s.id === element.targetId);
    if (!sequence) {
      const div = document.createElement('div');
      div.textContent = '⚠️ Séquence non trouvée';
      div.style.color = '#ff4444';
      return div;
    }

    const button = document.createElement('div');
    button.className = 'custom-sequence-button';
    button.style.backgroundColor = sequence.color || '#764ba2';
    button.style.width = '100%';
    button.style.height = '100%';
    button.style.display = 'flex';
    button.style.flexDirection = 'column';
    button.style.alignItems = 'center';
    button.style.justifyContent = 'center';
    button.style.color = '#fff';
    button.style.fontWeight = 'bold';
    button.style.borderRadius = '4px';

    const name = document.createElement('div');
    name.textContent = sequence.name;
    name.style.fontSize = '14px';
    button.appendChild(name);

    const steps = document.createElement('div');
    steps.textContent = `${sequence.steps?.length || 0} steps`;
    steps.style.fontSize = '11px';
    steps.style.marginTop = '4px';
    steps.style.opacity = '0.8';
    button.appendChild(steps);

    return button;
  }

  // Render d'un set
  renderSetContent(element) {
    const set = store.sets.find(s => s.id === element.targetId);
    if (!set) {
      const div = document.createElement('div');
      div.textContent = '⚠️ Set non trouvé';
      div.style.color = '#ff4444';
      return div;
    }

    const button = document.createElement('div');
    button.className = 'custom-set-button';
    button.style.backgroundColor = set.color || '#444';
    button.style.width = '100%';
    button.style.height = '100%';
    button.style.display = 'flex';
    button.style.flexDirection = 'column';
    button.style.alignItems = 'center';
    button.style.justifyContent = 'center';
    button.style.color = '#fff';
    button.style.fontWeight = 'bold';
    button.style.borderRadius = '4px';

    const name = document.createElement('div');
    name.textContent = set.name;
    name.style.fontSize = '14px';
    button.appendChild(name);

    const items = document.createElement('div');
    items.textContent = `${set.items?.length || 0} éléments`;
    items.style.fontSize = '11px';
    items.style.marginTop = '4px';
    items.style.opacity = '0.8';
    button.appendChild(items);

    return button;
  }

  // Ajouter les poignées de redimensionnement
  addResizeHandles(div) {
    const positions = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    positions.forEach(pos => {
      const handle = document.createElement('div');
      handle.className = `resize-handle resize-${pos}`;
      handle.dataset.position = pos;
      handle.addEventListener('mousedown', (e) => this.onResizeHandleMouseDown(e, pos));
      div.appendChild(handle);
    });
  }

  // Event: mousedown sur un élément (pour déplacement)
  onElementMouseDown(e, element) {
    if (e.target.classList.contains('resize-handle')) return;
    if (e.target.classList.contains('custom-element-delete')) return;
    
    e.stopPropagation();
    this.draggedElement = element;
    const elementDiv = e.currentTarget;
    const rect = elementDiv.getBoundingClientRect();
    const containerRect = document.getElementById('custom-editor-workspace').getBoundingClientRect();
    this.dragOffset = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };

    document.addEventListener('mousemove', this.onDocumentMouseMove);
    document.addEventListener('mouseup', this.onDocumentMouseUp);
  }

  // Event: mousedown sur une poignée de redimensionnement
  onResizeHandleMouseDown(e, position) {
    e.stopPropagation();
    this.resizeHandle = position;
    this.resizeStartPos = { x: e.clientX, y: e.clientY };
    this.resizeStartSize = {
      x: this.selectedElement.x,
      y: this.selectedElement.y,
      width: this.selectedElement.width,
      height: this.selectedElement.height
    };

    document.addEventListener('mousemove', this.onDocumentMouseMove);
    document.addEventListener('mouseup', this.onDocumentMouseUp);
  }

  // Event: mousemove sur le document
  onDocumentMouseMove = (e) => {
    if (this.draggedElement && !this.resizeHandle) {
      // Déplacement
      const containerRect = document.getElementById('custom-editor-workspace').getBoundingClientRect();
      const newX = e.clientX - containerRect.left - this.dragOffset.x;
      const newY = e.clientY - containerRect.top - this.dragOffset.y;
      
      this.updateElement(this.draggedElement.id, { x: newX, y: newY });
      this.updatePropertiesPanel();
    } else if (this.resizeHandle && this.selectedElement) {
      // Redimensionnement
      const dx = e.clientX - this.resizeStartPos.x;
      const dy = e.clientY - this.resizeStartPos.y;
      const desk = this.getCurrentDesk();

      let newX = this.resizeStartSize.x;
      let newY = this.resizeStartSize.y;
      let newWidth = this.resizeStartSize.width;
      let newHeight = this.resizeStartSize.height;

      // Calculer selon la position de la poignée
      if (this.resizeHandle.includes('n')) {
        newY = this.resizeStartSize.y + dy;
        newHeight = this.resizeStartSize.height - dy;
      }
      if (this.resizeHandle.includes('s')) {
        newHeight = this.resizeStartSize.height + dy;
      }
      if (this.resizeHandle.includes('w')) {
        newX = this.resizeStartSize.x + dx;
        newWidth = this.resizeStartSize.width - dx;
      }
      if (this.resizeHandle.includes('e')) {
        newWidth = this.resizeStartSize.width + dx;
      }

      // Limites minimales
      if (newWidth < desk.gridSize * 5) newWidth = desk.gridSize * 5;
      if (newHeight < desk.gridSize * 5) newHeight = desk.gridSize * 5;

      this.updateElement(this.selectedElement.id, {
        x: newX,
        y: newY,
        width: newWidth,
        height: newHeight
      });
      this.updatePropertiesPanel();
    } else if (this.isDraggingFromPalette) {
      // Visual feedback pour le drag depuis la palette
      const ghostElement = document.getElementById('palette-drag-ghost');
      if (ghostElement) {
        ghostElement.style.left = (e.clientX + 10) + 'px';
        ghostElement.style.top = (e.clientY + 10) + 'px';
      }
    }
  }

  // Event: mouseup sur le document
  onDocumentMouseUp = (e) => {
    if (this.isDraggingFromPalette) {
      // Drop depuis la palette
      const containerRect = document.getElementById('custom-editor-workspace').getBoundingClientRect();
      if (e.clientX >= containerRect.left && e.clientX <= containerRect.right &&
          e.clientY >= containerRect.top && e.clientY <= containerRect.bottom) {
        
        const x = e.clientX - containerRect.left;
        const y = e.clientY - containerRect.top;
        
        // Dimensions par défaut selon le type
        let width = 120;
        let height = 400;
        if (this.paletteItemType === 'monitor2d') {
          width = 400;
          height = 300;
        } else if (this.paletteItemType !== 'fixture') {
          width = 120;
          height = 80;
        }
        
        this.addElement(this.paletteItemType, this.paletteItemId, x, y, width, height);
      }
      
      // Nettoyer le ghost element
      const ghostElement = document.getElementById('palette-drag-ghost');
      if (ghostElement) {
        ghostElement.remove();
      }
      
      this.isDraggingFromPalette = false;
      this.paletteItemType = null;
      this.paletteItemId = null;
    }

    // Sauvegarder automatiquement après chaque modification
    if (this.draggedElement || this.resizeHandle) {
      this.saveToStore();
    }

    this.draggedElement = null;
    this.resizeHandle = null;
    this.resizeStartPos = null;
    this.resizeStartSize = null;
    document.removeEventListener('mousemove', this.onDocumentMouseMove);
    document.removeEventListener('mouseup', this.onDocumentMouseUp);
  }

  // Render de la palette
  renderPalette() {
    const container = document.getElementById('custom-palette-content');
    if (!container) return;

    container.innerHTML = '';

    // Section Monitor 2D (un seul élément)
    this.addMonitor2DPaletteItem(container);

    // Section Fixtures
    this.addPaletteSection(container, 'Fixtures', store.setup.fixtures, 'fixture');

    // Section Scènes
    this.addPaletteSection(container, 'Scènes', store.scenes, 'scene');

    // Section Séquences
    this.addPaletteSection(container, 'Séquences', store.sequences, 'sequence');

    // Section Sets
    this.addPaletteSection(container, 'Sets', store.sets, 'set');
  }

  // Ajouter l'item Monitor 2D à la palette
  addMonitor2DPaletteItem(container) {
    const section = document.createElement('div');
    section.className = 'palette-section';

    const header = document.createElement('div');
    header.className = 'palette-section-header';
    header.textContent = 'Monitor 2D';
    section.appendChild(header);

    const itemDiv = document.createElement('div');
    itemDiv.className = 'palette-item';
    itemDiv.textContent = 'Monitor 2D';
    itemDiv.draggable = false;
    
    itemDiv.addEventListener('mousedown', (e) => {
      this.isDraggingFromPalette = true;
      this.paletteItemType = 'monitor2d';
      this.paletteItemId = null; // Pas de targetId pour Monitor 2D
      
      // Créer un ghost element
      const ghost = document.createElement('div');
      ghost.id = 'palette-drag-ghost';
      ghost.className = 'palette-drag-ghost';
      ghost.textContent = 'Monitor 2D';
      ghost.style.position = 'fixed';
      ghost.style.left = (e.clientX + 10) + 'px';
      ghost.style.top = (e.clientY + 10) + 'px';
      ghost.style.pointerEvents = 'none';
      ghost.style.padding = '8px 12px';
      ghost.style.background = 'rgba(102, 126, 234, 0.9)';
      ghost.style.color = '#fff';
      ghost.style.borderRadius = '4px';
      ghost.style.zIndex = '10000';
      ghost.style.fontSize = '12px';
      document.body.appendChild(ghost);

      document.addEventListener('mousemove', this.onDocumentMouseMove);
      document.addEventListener('mouseup', this.onDocumentMouseUp);
    });

    section.appendChild(itemDiv);
    container.appendChild(section);
  }

  // Ajouter une section à la palette
  addPaletteSection(container, title, items, type) {
    const section = document.createElement('div');
    section.className = 'palette-section';

    const header = document.createElement('div');
    header.className = 'palette-section-header';
    header.textContent = title;
    section.appendChild(header);

    items.forEach(item => {
      const itemDiv = document.createElement('div');
      itemDiv.className = 'palette-item';
      itemDiv.textContent = item.name;
      itemDiv.draggable = false; // On gère le drag manuellement
      
      itemDiv.addEventListener('mousedown', (e) => {
        this.isDraggingFromPalette = true;
        this.paletteItemType = type;
        this.paletteItemId = item.id;
        
        // Créer un ghost element
        const ghost = document.createElement('div');
        ghost.id = 'palette-drag-ghost';
        ghost.className = 'palette-drag-ghost';
        ghost.textContent = item.name;
        ghost.style.position = 'fixed';
        ghost.style.left = (e.clientX + 10) + 'px';
        ghost.style.top = (e.clientY + 10) + 'px';
        ghost.style.pointerEvents = 'none';
        ghost.style.padding = '8px 12px';
        ghost.style.background = 'rgba(102, 126, 234, 0.9)';
        ghost.style.color = '#fff';
        ghost.style.borderRadius = '4px';
        ghost.style.zIndex = '10000';
        ghost.style.fontSize = '12px';
        document.body.appendChild(ghost);

        document.addEventListener('mousemove', this.onDocumentMouseMove);
        document.addEventListener('mouseup', this.onDocumentMouseUp);
      });

      section.appendChild(itemDiv);
    });

    container.appendChild(section);
  }

  // Mettre à jour le panneau de propriétés
  updatePropertiesPanel() {
    const panel = document.getElementById('custom-properties-panel');
    if (!panel) return;

    if (!this.selectedElement) {
      panel.innerHTML = '<div class="properties-empty">Aucun élément sélectionné</div>';
      return;
    }

    panel.innerHTML = `
      <div class="properties-title">Propriétés</div>
      <div class="properties-row">
        <label>X:</label>
        <input type="number" id="prop-x" value="${this.selectedElement.x}" step="${this.getCurrentDesk().gridSize}">
      </div>
      <div class="properties-row">
        <label>Y:</label>
        <input type="number" id="prop-y" value="${this.selectedElement.y}" step="${this.getCurrentDesk().gridSize}">
      </div>
      <div class="properties-row">
        <label>Largeur:</label>
        <input type="number" id="prop-width" value="${this.selectedElement.width}" step="${this.getCurrentDesk().gridSize}">
      </div>
      <div class="properties-row">
        <label>Hauteur:</label>
        <input type="number" id="prop-height" value="${this.selectedElement.height}" step="${this.getCurrentDesk().gridSize}">
      </div>
    `;

    // Events sur les inputs
    document.getElementById('prop-x').addEventListener('change', (e) => {
      this.updateElement(this.selectedElement.id, { x: parseInt(e.target.value) });
    });
    document.getElementById('prop-y').addEventListener('change', (e) => {
      this.updateElement(this.selectedElement.id, { y: parseInt(e.target.value) });
    });
    document.getElementById('prop-width').addEventListener('change', (e) => {
      this.updateElement(this.selectedElement.id, { width: parseInt(e.target.value) });
    });
    document.getElementById('prop-height').addEventListener('change', (e) => {
      this.updateElement(this.selectedElement.id, { height: parseInt(e.target.value) });
    });
  }

  // Changer de custom desk
  switchCustomDesk(deskNumber) {
    store.currentCustomDesk = deskNumber;
    this.deselectElement();
    this.renderEditor();
    this.updateToolbar();
  }

  // Mettre à jour la toolbar
  updateToolbar() {
    const select = document.getElementById('custom-desk-selector');
    if (select) {
      select.value = store.currentCustomDesk;
    }
    
    const deskName = document.getElementById('custom-desk-name');
    if (deskName) {
      deskName.textContent = this.getCurrentDesk().name;
    }
  }

  // Ouvrir la config du desk
  openDeskConfig() {
    const desk = this.getCurrentDesk();
    if (!desk) return;

    // Créer un modal simple
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal-content" style="max-width: 500px;">
        <div class="modal-header">
          <h3>Configuration - ${desk.name}</h3>
          <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
        </div>
        <div class="modal-body">
          <div class="form-group">
            <label>Nom du desk:</label>
            <input type="text" id="config-desk-name" value="${desk.name}" class="form-control">
          </div>
          
          <div class="form-group">
            <label>Preset de taille:</label>
            <select id="config-preset" class="form-control">
              <option value="">-- Choisir un preset --</option>
              <option value="1920x1080">Desktop Full HD (1920×1080)</option>
              <option value="1280x720">Desktop HD (1280×720)</option>
              <option value="750x384">iPhone 13 Paysage (750×384)</option>
              <option value="390x844">iPhone 13 Portrait (390×844)</option>
              <option value="1080x790">iPad 7 Paysage (1080×790)</option>
              <option value="810x1050">iPad 7 Portrait (810×1050)</option>
              <option value="1180x784">iPad 10 Paysage (1180×784)</option>
              <option value="820x1140">iPad 10 Portrait (820×1140)</option>
            </select>
          </div>
          
          <div class="form-row">
            <div class="form-group" style="flex: 1;">
              <label>Largeur (px):</label>
              <input type="number" id="config-width" value="${desk.width}" min="320" max="3840" class="form-control">
            </div>
            <div class="form-group" style="flex: 1;">
              <label>Hauteur (px):</label>
              <input type="number" id="config-height" value="${desk.height}" min="240" max="2160" class="form-control">
            </div>
          </div>
          
          <div class="form-group">
            <label>Taille de la grille (px):</label>
            <input type="number" id="config-grid" value="${desk.gridSize}" min="1" max="50" class="form-control">
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove()">Annuler</button>
          <button class="btn btn-primary" id="config-save-btn">Enregistrer</button>
        </div>
      </div>
    `;
    
    document.body.appendChild(modal);
    
    // Gérer le preset
    const presetSelect = modal.querySelector('#config-preset');
    const widthInput = modal.querySelector('#config-width');
    const heightInput = modal.querySelector('#config-height');
    
    presetSelect.addEventListener('change', (e) => {
      if (e.target.value) {
        const [width, height] = e.target.value.split('x').map(Number);
        widthInput.value = width;
        heightInput.value = height;
      }
    });
    
    // Sauvegarder
    modal.querySelector('#config-save-btn').addEventListener('click', () => {
      desk.name = modal.querySelector('#config-desk-name').value;
      desk.width = parseInt(widthInput.value);
      desk.height = parseInt(heightInput.value);
      desk.gridSize = parseInt(modal.querySelector('#config-grid').value);
      
      this.saveToStore();
      this.updateToolbar();
      this.renderEditor();
      modal.remove();
    });
  }

  // Initialiser tous les événements
  initEvents() {
    // Clic sur le workspace pour désélectionner
    const workspace = document.getElementById('custom-editor-workspace');
    if (workspace) {
      workspace.addEventListener('click', (e) => {
        if (e.target === workspace) {
          this.deselectElement();
        }
      });
    }

    // Sélecteur de desk
    const selector = document.getElementById('custom-desk-selector');
    if (selector) {
      selector.addEventListener('change', (e) => {
        this.switchCustomDesk(parseInt(e.target.value));
      });
    }

    // Bouton config
    const configBtn = document.getElementById('btn-custom-desk-config');
    if (configBtn) {
      configBtn.addEventListener('click', () => this.openDeskConfig());
    }
  }

  // Render complet de l'éditeur
  renderComplete() {
    this.renderPalette();
    this.renderEditor();
    this.updateToolbar();
    this.updatePropertiesPanel();
    this.initEvents();
  }

  // Créer un élément custom pour le mode LIVE
  async createCustomElement(element) {
    const wrapper = document.createElement('div');
    wrapper.className = 'custom-element-wrapper';
    wrapper.style.position = 'absolute';
    wrapper.style.left = element.x + 'px';
    wrapper.style.top = element.y + 'px';
    wrapper.style.width = element.width + 'px';
    wrapper.style.height = element.height + 'px';
    wrapper.dataset.elementId = element.id;
    wrapper.dataset.elementType = element.type;

    let content;
    if (element.type === 'fixture') {
      content = await this.createFixtureElement(element);
    } else if (element.type === 'scene') {
      content = this.createSceneElement(element);
      // Pour les scènes, s'assurer que les clics passent à travers le wrapper
      wrapper.style.pointerEvents = 'none';
      if (content) {
        content.style.pointerEvents = 'auto';
      }
    } else if (element.type === 'sequence') {
      content = this.createSequenceElement(element);
      // Pour les séquences, s'assurer que les clics passent à travers le wrapper
      wrapper.style.pointerEvents = 'none';
      if (content) {
        content.style.pointerEvents = 'auto';
      }
    } else if (element.type === 'set') {
      content = this.createSetElement(element);
      // Pour les sets aussi
      wrapper.style.pointerEvents = 'none';
      if (content) {
        content.style.pointerEvents = 'auto';
      }
    } else if (element.type === 'monitor2d') {
      // Pour Monitor 2D, créer un placeholder dans l'éditeur
      content = this.createMonitor2DPlaceholder(element);
    }

    if (content) {
      wrapper.appendChild(content);
    }

    return wrapper;
  }

  // Créer un placeholder pour le Monitor 2D dans l'éditeur
  createMonitor2DPlaceholder(element) {
    const placeholder = document.createElement('div');
    placeholder.className = 'monitor2d-placeholder';
    placeholder.style.width = '100%';
    placeholder.style.height = '100%';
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
    
    return placeholder;
  }

  // Helper: Vérifier si une fixture a un color picker
  hasColorPicker(fixtureType) {
    if (!fixtureType) return false;
    const targetName = typeof fixtureType === 'string'
      ? fixtureType.toLowerCase()
      : String(fixtureType?.name || '').toLowerCase();
    const type = store.fixtureTypes.find(ft => String(ft.name || '').toLowerCase() === targetName);
    return !!type?.hasColorPicker;
  }

  // Helper: Appliquer un master dimmer à une fixture RGB
  async applyMasterDimmer(fixtureId, intensityValue) {
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fixture) return;

    const channels = await window.dmxApp.getFixtureChannels(fixtureId);
    const colorChannels = channels.filter(ch => ch.color && ch.color !== 'white');
    if (colorChannels.length === 0) return;

    // Obtenir la couleur cible actuelle
    const targetColor = fixture.params?.targetColor;
    if (!targetColor) return;

    // Calculer les nouvelles valeurs RGB avec l'intensité
    const r = Math.round((targetColor.r * intensityValue) / 255);
    const g = Math.round((targetColor.g * intensityValue) / 255);
    const b = Math.round((targetColor.b * intensityValue) / 255);

    // Appliquer aux canaux RGB
    const channelUpdates = {}; // Pour mettre à jour la scène editable
    for (const ch of colorChannels) {
      let value = 0;
      if (ch.color === 'red') value = r;
      else if (ch.color === 'green') value = g;
      else if (ch.color === 'blue') value = b;
      
      // Utiliser window.dmxApp.setChannel() comme le Fader normal
      if (window.dmxApp && window.dmxApp.setChannel) {
        window.dmxApp.setChannel(ch.dmxChannel, value);
      }
      
      // Stocker pour la mise à jour de scène editable (index 1-based)
      channelUpdates[ch.index] = value;
    }
    
    // Mettre à jour la scène active si elle est editable
    if (window.dmxApp.updateActiveSceneIfEditable) {
      window.dmxApp.updateActiveSceneIfEditable(fixtureId, channelUpdates);
    }
    
    // IMPORTANT : Copier targetColor vers les fixtures linkées aussi (comme le color picker)
    if (window.dmxApp && window.dmxApp.linksManager) {
      const link = window.dmxApp.linksManager.getLinkForFixture(fixtureId);
      if (link) {
        link.fixtures.forEach(fixtureInLink => {
          if (fixtureInLink.fixtureId !== fixtureId) {
            const linkedFixture = store.setup.fixtures.find(f => f.id === fixtureInLink.fixtureId);
            if (linkedFixture) {
              // Copier targetColor de la fixture source vers la fixture linkée
              if (!linkedFixture.params) linkedFixture.params = {};
              linkedFixture.params.targetColor = { 
                r: targetColor.r, 
                g: targetColor.g, 
                b: targetColor.b 
              };
            }
          }
        });
      }
    }
  }

  // Créer un élément Virtual Dimmer (même style que les autres faders, couleur violette distinctive)
  createVirtualDimmerElement(element, fixture) {
    const container = document.createElement('div');
    container.className = 'custom-fixture fixture-group single-channel virtual-dimmer-element';
    container.dataset.fixtureId = fixture.id;
    container.style.width = 'calc(100% - 4px)';
    container.style.height = 'calc(100% - 4px)';
    container.style.position = 'absolute';
    container.style.left = '2px';
    container.style.top = '2px';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.border = 'none';
    container.style.borderRadius = '8px';
    container.style.padding = '8px';
    container.style.boxSizing = 'border-box';
    container.style.background = 'rgba(102, 126, 234, 0.1)';

    // Titre (même style que les autres fixtures)
    const title = document.createElement('div');
    title.className = 'fixture-name';
    title.textContent = fixture.name;
    title.style.color = '#fff';
    title.style.fontWeight = 'bold';
    title.style.fontSize = '12px';
    title.style.marginBottom = '8px';
    title.style.textAlign = 'center';
    container.appendChild(title);

    // Valeur actuelle
    const currentValue = fixture.params?.dimmer ?? 255;

    // Container des faders (même structure que createFixtureElement)
    const fadersRow = document.createElement('div');
    fadersRow.className = 'faders-row';
    fadersRow.style.display = 'flex';
    fadersRow.style.flexDirection = 'column';
    fadersRow.style.alignItems = 'center';
    fadersRow.style.flex = '1';
    fadersRow.style.gap = '4px';
    fadersRow.style.width = '100%';

    // Fader div (même structure exacte que les autres)
    const faderDiv = document.createElement('div');
    faderDiv.className = 'fader';
    faderDiv.dataset.vdId = fixture.id;
    faderDiv.innerHTML = `
      <div class="fader-value" id="val-vd-${fixture.id}">${currentValue}</div>
      <div class="fader-track-container" data-vd-id="${fixture.id}">
        <div class="fader-track" style="border-color: #9c27b0;">
          <div class="fader-fill" style="background: linear-gradient(to top, #9c27b0, #ce93d8);"></div>
          <div class="fader-thumb" style="background: linear-gradient(to bottom, #e1bee7, #9c27b0);"></div>
        </div>
      </div>
      <div class="fader-label" style="color: #ce93d8;">VD</div>
    `;

    fadersRow.appendChild(faderDiv);
    container.appendChild(fadersRow);

    // Initialiser le fader avec la classe Fader et callback personnalisé
    const trackContainer = faderDiv.querySelector('.fader-track-container');
    if (trackContainer) {
      const fader = new Fader(trackContainer, null, async (value) => {
        // Mettre à jour l'affichage
        const valueDisplay = faderDiv.querySelector('.fader-value');
        if (valueDisplay) valueDisplay.textContent = value;
        
        // Mettre à jour la valeur du VD via le manager
        if (window.dmxApp?.virtualDimmersManager) {
          await window.dmxApp.virtualDimmersManager.setVirtualDimmerValue(fixture.id, value);
        }
        
        // Mettre à jour params.dimmer directement aussi
        if (!fixture.params) fixture.params = {};
        fixture.params.dimmer = value;
      });
      fader.setValue(currentValue);
    }

    return container;
  }

  // Créer un élément fixture
  async createFixtureElement(element) {
    const fixture = store.setup.fixtures.find(f => f.id === element.targetId);
    if (!fixture) {
      const errorDiv = document.createElement('div');
      errorDiv.textContent = '⚠️ Fixture non trouvée';
      errorDiv.style.color = '#ff4444';
      return errorDiv;
    }

    // === GESTION SPECIALE DES VIRTUAL DIMMERS ===
    if (fixture.type === 'virtualDimmer') {
      return this.createVirtualDimmerElement(element, fixture);
    }

    const container = document.createElement('div');
    container.className = 'custom-fixture fixture-group';
    container.dataset.fixtureId = fixture.id;
    container.style.width = 'calc(100% - 4px)';
    container.style.height = 'calc(100% - 4px)';
    container.style.position = 'absolute';
    container.style.left = '2px';
    container.style.top = '2px';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.border = 'none';
    container.style.borderRadius = '8px';
    container.style.padding = '8px';
    container.style.boxSizing = 'border-box';
    container.style.background = 'rgba(102, 126, 234, 0.1)';

    // Titre
    const title = document.createElement('div');
    title.className = 'fixture-name';
    title.textContent = fixture.name;
    title.style.color = '#fff';
    title.style.fontWeight = 'bold';
    title.style.fontSize = '12px';
    title.style.marginBottom = '8px';
    title.style.textAlign = 'center';
    container.appendChild(title);

    // Obtenir les canaux de la fixture
    const channels = await window.dmxApp.getFixtureChannels(fixture.id);
    if (!channels || channels.length === 0) {
      const errorDiv = document.createElement('div');
      errorDiv.textContent = '⚠️ Aucun canal trouvé';
      errorDiv.style.color = '#ff8888';
      container.appendChild(errorDiv);
      return container;
    }

    // Vérifier si on doit utiliser le mode compact pour les fixtures RGB
    const isRgbFixture = this.hasColorPicker(fixture.type);
    const isLiveMode = store.mode === 'LIVE';
    const isCompactMode = store.rgbDisplayMode === 'compact';
    const shouldUseCompactMode = isRgbFixture && isLiveMode && isCompactMode;

    // Ajouter la classe compact-rgb si nécessaire
    if (shouldUseCompactMode) {
      container.classList.add('compact-rgb');
    }

    // Faders selon le type
    const faderContainer = document.createElement('div');
    faderContainer.className = 'faders-row';
    faderContainer.style.flex = '1';
    faderContainer.style.display = 'flex';
    faderContainer.style.flexDirection = 'column';
    faderContainer.style.gap = '4px';
    faderContainer.style.overflowY = 'auto';
    
    if (shouldUseCompactMode) {
      // Mode COMPACT : un seul fader d'intensité pour RGB
      const colorChannels = channels.filter(ch => ch.color && ch.color !== 'white');
      let maxValue = 0;
      for (const ch of colorChannels) {
        const val = store.dmx[ch.dmxChannel - 1] || 0;
        if (val > maxValue) maxValue = val;
      }

      // Calculer la couleur du fader (couleur actuelle du fixture)
      let faderColor = '#888888';
      if (colorChannels.length >= 3) {
        const r = store.dmx[colorChannels[0].dmxChannel - 1] || 0;
        const g = store.dmx[colorChannels[1].dmxChannel - 1] || 0;
        const b = store.dmx[colorChannels[2].dmxChannel - 1] || 0;
        faderColor = `rgb(${r}, ${g}, ${b})`;
      }

      const faderDiv = document.createElement('div');
      faderDiv.className = 'fader master-intensity-fader';
      faderDiv.dataset.fixtureId = fixture.id;
      faderDiv.innerHTML = `
        <div class="fader-value" id="val-intensity-${fixture.id}">${maxValue}</div>
        <div class="fader-track-container" data-fixture-id="${fixture.id}">
          <div class="fader-track">
            <div class="fader-fill" style="background: ${faderColor};"></div>
            <div class="fader-thumb"></div>
          </div>
        </div>
        <div class="fader-label">Intensity</div>
      `;

      faderContainer.appendChild(faderDiv);
      
      // Initialiser le fader avec callback personnalisé pour master dimmer
      const trackContainer = faderDiv.querySelector('.fader-track-container');
      if (trackContainer) {
        const fader = new Fader(trackContainer, null, async (value) => {
          await this.applyMasterDimmer(fixture.id, value);
          faderDiv.querySelector('.fader-value').textContent = value;
          
          // Mettre à jour la couleur du fader en utilisant targetColor
          const currentFixture = store.setup.fixtures.find(f => f.id === fixture.id);
          const targetColor = currentFixture?.params?.targetColor;
          
          if (targetColor) {
            const faderFill = faderDiv.querySelector('.fader-fill');
            if (faderFill) {
              faderFill.style.background = `rgb(${targetColor.r}, ${targetColor.g}, ${targetColor.b})`;
            }
          }
          
          // NOUVEAU : Propager aux fixtures linkées
          if (window.dmxApp && window.dmxApp.linksManager) {
            const link = window.dmxApp.linksManager.getLinkForFixture(fixture.id);
            if (link) {
              link.fixtures.forEach(fixtureInLink => {
                if (fixtureInLink.fixtureId !== fixture.id) {
                  // Mettre à jour directement le fader avec la même valeur (sans recalculer depuis DMX)
                  this.updateFixtureFaderDirectly(fixtureInLink.fixtureId, value, targetColor);
                  
                  // Mettre à jour aussi le preview de couleur
                  if (window.dmxApp.colorPicker) {
                    window.dmxApp.colorPicker.updateFixtureColorPreview(fixtureInLink.fixtureId);
                  }
                }
              });
            }
          }
        });
        fader.setValue(maxValue);
        
        // Stocker la référence au fader master intensity pour pouvoir le mettre à jour plus tard
        const faderKey = `${fixture.id}:intensity`;
        this.faderInstances.set(faderKey, fader);
      }
    } else {
      // Mode FULL : tous les faders
      channels.forEach((ch, channelIndex) => {
        const currentValue = store.dmx[ch.dmxChannel - 1] || 0;
        const colorClass = ch.color ? `color-${ch.color}` : '';
        
        const faderDiv = document.createElement('div');
        faderDiv.className = `fader ${colorClass}`;
        faderDiv.dataset.fixtureId = fixture.id;
        faderDiv.dataset.channelIndex = channelIndex; // Utiliser l'index du tableau, pas le calcul DMX
        
        faderDiv.innerHTML = `
          <div class="fader-value" id="val-${ch.dmxChannel}">${currentValue}</div>
          <div class="fader-track-container" data-channel="${ch.dmxChannel}">
            <div class="fader-track">
              <div class="fader-fill"></div>
              <div class="fader-thumb"></div>
            </div>
          </div>
          <div class="fader-label">${ch.name || `CH${ch.dmxChannel}`}</div>
        `;
        
        faderContainer.appendChild(faderDiv);
        
        // Initialiser le fader interactif
        const trackContainer = faderDiv.querySelector('.fader-track-container');
        if (trackContainer && window.dmxApp && window.dmxApp.api) {
          const fader = new Fader(trackContainer, ch.dmxChannel, window.dmxApp.api);
          fader.setValue(currentValue);
          
          // Stocker la référence au fader pour pouvoir le mettre à jour plus tard
          const faderKey = `${fixture.id}:${channelIndex}`;
          this.faderInstances.set(faderKey, fader);
        }
      });
    }
    
    container.appendChild(faderContainer);

    // Ajouter le color picker si la fixture est RGB/RGBW/RGBAW
    if (isRgbFixture && window.dmxApp && window.dmxApp.colorPicker) {
      const colorPickerBtn = document.createElement('button');
      colorPickerBtn.className = 'color-picker-btn';
      colorPickerBtn.id = `preview-${fixture.id}`;
      colorPickerBtn.onclick = () => window.dmxApp.colorPicker.open(fixture.id);
      container.appendChild(colorPickerBtn);
      
      // Mettre à jour l'aperçu de couleur
      setTimeout(() => {
        if (window.dmxApp.colorPicker) {
          window.dmxApp.colorPicker.updateFixtureColorPreview(fixture.id);
        }
      }, 50);
    }

    return container;
  }

  // Mettre à jour directement un fader avec une valeur spécifique (pour synchronisation des fixtures linkées)
  updateFixtureFaderDirectly(fixtureId, value, targetColor = null) {
    if (!store.isCustomDeskActive) return;
    
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fixture) return;
    
    // Vérifier si on doit utiliser le mode compact
    const isRgbFixture = this.hasColorPicker(fixture.type);
    const isLiveMode = store.mode === 'LIVE';
    const isCompactMode = store.rgbDisplayMode === 'compact';
    const shouldUseCompactMode = isRgbFixture && isLiveMode && isCompactMode;
    
    if (shouldUseCompactMode) {
      // Mode COMPACT : mettre à jour le fader master intensity directement
      const faderKey = `${fixtureId}:intensity`;
      const fader = this.faderInstances.get(faderKey);
      if (fader && !fader.isDragging) {
        fader.setValue(value);
        
        // Mettre à jour l'affichage du texte et la couleur du fill
        const faderDiv = document.querySelector(`.fader.master-intensity-fader[data-fixture-id="${fixtureId}"]`);
        if (faderDiv) {
          const valueDisplay = faderDiv.querySelector('.fader-value');
          if (valueDisplay) {
            valueDisplay.textContent = value;
          }
          
          // Mettre à jour la couleur du fill
          const colorToUse = targetColor || fixture.params?.targetColor;
          if (colorToUse) {
            const faderFill = faderDiv.querySelector('.fader-fill');
            if (faderFill) {
              faderFill.style.background = `rgb(${colorToUse.r}, ${colorToUse.g}, ${colorToUse.b})`;
            }
          }
        }
      }
    }
  }

  // Mettre à jour les faders d'une fixture après un changement DMX (utilisé par les groupes de links)
  updateFixtureFaders(fixtureId) {
    if (!store.isCustomDeskActive) return; // Seulement en mode custom desk LIVE
    
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fixture) return;
    
    // Obtenir les canaux de la fixture
    (async () => {
      const channels = await window.dmxApp.getFixtureChannels(fixtureId);
      if (!channels || channels.length === 0) return;
      
      // Vérifier si on doit utiliser le mode compact pour les fixtures RGB
      const isRgbFixture = this.hasColorPicker(fixture.type);
      const isLiveMode = store.mode === 'LIVE';
      const isCompactMode = store.rgbDisplayMode === 'compact';
      const shouldUseCompactMode = isRgbFixture && isLiveMode && isCompactMode;
      
      if (shouldUseCompactMode) {
        // Mode COMPACT : mettre à jour le fader master intensity
        const colorChannels = channels.filter(ch => ch.color && ch.color !== 'white');
        let maxValue = 0;
        for (const ch of colorChannels) {
          const val = store.dmx[ch.dmxChannel - 1] || 0;
          if (val > maxValue) maxValue = val;
        }
        
        const faderKey = `${fixtureId}:intensity`;
        const fader = this.faderInstances.get(faderKey);
        if (fader && !fader.isDragging) {
          fader.setValue(maxValue);
          // Mettre à jour aussi l'affichage du texte et la couleur du fill
          const faderDiv = document.querySelector(`.fader.master-intensity-fader[data-fixture-id="${fixtureId}"]`);
          if (faderDiv) {
            const valueDisplay = faderDiv.querySelector('.fader-value');
            if (valueDisplay) {
              valueDisplay.textContent = maxValue;
            }
            
            // IMPORTANT : Mettre à jour la couleur du fill avec targetColor
            const currentFixture = store.setup.fixtures.find(f => f.id === fixtureId);
            const targetColor = currentFixture?.params?.targetColor;
            if (targetColor) {
              const faderFill = faderDiv.querySelector('.fader-fill');
              if (faderFill) {
                faderFill.style.background = `rgb(${targetColor.r}, ${targetColor.g}, ${targetColor.b})`;
              }
            }
          }
        }
      } else {
        // Mode FULL : mettre à jour tous les faders
        channels.forEach((ch, channelIndex) => {
          const currentValue = store.dmx[ch.dmxChannel - 1] || 0;
          const faderKey = `${fixtureId}:${channelIndex}`;
          const fader = this.faderInstances.get(faderKey);
          if (fader && !fader.isDragging) {
            fader.setValue(currentValue);
            // Mettre à jour aussi l'affichage du texte
            const faderDiv = document.querySelector(`.fader[data-fixture-id="${fixtureId}"][data-channel-index="${channelIndex}"]`);
            if (faderDiv) {
              const valueDisplay = faderDiv.querySelector('.fader-value');
              if (valueDisplay) {
                valueDisplay.textContent = currentValue;
              }
            }
          }
        });
      }
    })();
  }

  // Créer un élément scène
  createSceneElement(element) {
    const scene = store.scenes.find(s => s.id === element.targetId);
    if (!scene) {
      const errorDiv = document.createElement('div');
      errorDiv.textContent = '⚠️ Scène non trouvée';
      errorDiv.style.color = '#ff4444';
      return errorDiv;
    }

    const button = document.createElement('button');
    button.className = 'custom-scene-button scene-button';
    button.dataset.sceneId = scene.id;
    button.style.width = '100%';
    button.style.height = '100%';
    button.style.left = '0';
    button.style.top = '0';
    // Utiliser la couleur de la scène pour le fond et la bordure
    const sceneColor = scene.color || '#3a3a3a';
    button.style.background = sceneColor;
    // Bordure semi-transparente en mode LIVE
    const rgb = this.hexToRgb(sceneColor);
    if (rgb) {
      button.style.borderColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.8)`;
    } else {
      button.style.borderColor = sceneColor;
    }

    const name = document.createElement('div');
    name.className = 'scene-name';
    name.textContent = scene.name;
    button.appendChild(name);

    // NOTE: fadeTime supprimé en mode LIVE pour éviter le chevauchement des petits boutons

    // Ajouter le badge triangle pour les scènes editables
    if (scene.locked === false) {
      const badge = document.createElement('div');
      badge.className = 'scene-editable-badge';
      button.appendChild(badge);
    }

    // Gérer les événements selon le mode (flash ou normal)
    if (scene.flashMode) {
      // Mode FLASH : utiliser mousedown/mouseup et touchstart/touchend
      let flashActive = false;
      
      const handleFlashStart = (e) => {
        e.preventDefault();
        if (flashActive) return;
        flashActive = true;
        
        const api = window.dmxApp?.api;
        if (!api?.ws || api.ws.readyState !== WebSocket.OPEN) return;
        
        // Calculer les valeurs DMX de la scène flash
        let logicalValues = {};
        if (scene.fixtureStates && window.dmxApp?.scenesManager) {
          logicalValues = window.dmxApp.scenesManager.fixtureStatesToDmxValues(
            scene.fixtureStates, 
            scene.activeParams
          );
        }
        
        // Appliquer Virtual Dimmers si nécessaire
        const finalValues = {};
        for (const [dmxChannel, logicalValue] of Object.entries(logicalValues)) {
          const channel = parseInt(dmxChannel);
          let finalValue = logicalValue;
          
          if (window.dmxApp?.deltaManager && window.dmxApp?.virtualDimmersManager) {
            const result = window.dmxApp.deltaManager.findFixtureAndParam(channel);
            if (result) {
              const { fixture, param } = result;
              finalValue = window.dmxApp.virtualDimmersManager.calculateFinalValue(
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
      };

      const handleFlashEnd = (e) => {
        e.preventDefault();
        if (!flashActive) return;
        flashActive = false;
        
        const api = window.dmxApp?.api;
        if (api?.ws && api.ws.readyState === WebSocket.OPEN) {
          api.ws.send(JSON.stringify({
            type: 'flash_end',
            sceneId: scene.id
          }));
        }
      };
      
      // Touch events
      button.addEventListener('touchstart', handleFlashStart);
      button.addEventListener('touchend', handleFlashEnd);
      button.addEventListener('touchcancel', handleFlashEnd);
      
      // Mouse events
      let mouseUpListener = null;
      button.addEventListener('mousedown', (e) => {
        handleFlashStart(e);
        if (!mouseUpListener) {
          mouseUpListener = (event) => {
            handleFlashEnd(event);
            document.removeEventListener('mouseup', mouseUpListener);
            mouseUpListener = null;
          };
          document.addEventListener('mouseup', mouseUpListener);
        }
      });
    } else {
      // Mode NORMAL : utiliser click
      button.addEventListener('click', () => {
        if (window.dmxApp && window.dmxApp.recallScene) {
          window.dmxApp.recallScene(scene.id);
        }
      });
    }

    return button;
  }

  // Créer un élément séquence
  createSequenceElement(element) {
    const sequence = store.sequences.find(s => s.id === element.targetId);
    if (!sequence) {
      const errorDiv = document.createElement('div');
      errorDiv.textContent = '⚠️ Séquence non trouvée';
      errorDiv.style.color = '#ff4444';
      return errorDiv;
    }

    const button = document.createElement('button');
    button.className = 'custom-sequence-button sequence-button';
    button.dataset.sequenceId = sequence.id;
    button.style.width = '100%';
    button.style.height = '100%';
    button.style.left = '0';
    button.style.top = '0';
    // Utiliser la couleur de la séquence pour le fond et la bordure
    const sequenceColor = sequence.color || '#764ba2';
    button.style.background = sequenceColor;
    // Bordure semi-transparente en mode LIVE
    const rgb = this.hexToRgb(sequenceColor);
    if (rgb) {
      button.style.borderColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.8)`;
    } else {
      button.style.borderColor = sequenceColor;
    }

    const name = document.createElement('div');
    name.className = 'sequence-name';
    name.textContent = sequence.name;
    button.appendChild(name);

    // Événement de clic pour activer/désactiver la séquence
    button.addEventListener('click', () => {
      if (window.dmxApp && window.dmxApp.sequenceEngine) {
        // Toggle : si la séquence est déjà active, l'arrêter, sinon la démarrer
        if (store.activeSequence && store.activeSequence.id === sequence.id) {
          window.dmxApp.sequenceEngine.stop();
        } else {
          window.dmxApp.sequenceEngine.start(sequence.id);
        }
      }
    });

    return button;
  }

  // Créer un élément set
  createSetElement(element) {
    const set = store.sets.find(s => s.id === element.targetId);
    if (!set) {
      const errorDiv = document.createElement('div');
      errorDiv.textContent = '⚠️ Set non trouvé';
      errorDiv.style.color = '#ff4444';
      return errorDiv;
    }

    const button = document.createElement('button');
    button.className = 'custom-set-button set-button';
    button.dataset.setId = set.id;
    button.style.width = '100%';
    button.style.height = '100%';
    button.style.left = '0';
    button.style.top = '0';
    // Utiliser la couleur du set pour le fond et la bordure
    const setColor = set.color || '#667eea';
    button.style.background = setColor;
    // Bordure semi-transparente en mode LIVE
    const rgb = this.hexToRgb(setColor);
    if (rgb) {
      button.style.borderColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.8)`;
    } else {
      button.style.borderColor = setColor;
    }

    const name = document.createElement('div');
    name.className = 'set-name';
    name.textContent = set.name;
    button.appendChild(name);

    // Événement de clic pour activer le set
    button.addEventListener('click', () => {
      if (window.dmxApp && window.dmxApp.setsManager) {
        window.dmxApp.setsManager.openSet(set.id);
      }
    });

    return button;
  }

  // Render en mode LIVE - Crée une UI propre et indépendante
  renderLiveDesk(customDeskId) {
    const desk = store.customDesks.find(d => d.id === customDeskId);
    if (!desk) return;

    // Marquer que nous sommes en mode custom desk
    store.isCustomDeskActive = true;
    store.activeCustomDeskId = customDeskId;

    debug.render('[CustomDesk] Rendering custom desk in LIVE mode:', desk.id, desk.name);
    
    const container = document.getElementById('fixtures-container');
    if (!container) {
      console.error('[CustomDesk] Container fixtures-container non trouvé!');
      return;
    }

    // Ajouter la classe au conteneur parent pour supprimer le padding
    const contentContainer = document.querySelector('.content');
    if (contentContainer) {
      contentContainer.classList.add('custom-desk-active');
    }

    // Vider complètement le container
    container.innerHTML = '';
    
    // Nettoyer les références aux faders précédents
    this.faderInstances.clear();
    
    // Configurer le container comme canvas custom (sans grille de fond en mode LIVE)
    container.style.display = 'block';
    container.style.position = 'relative';
    container.style.width = desk.width + 'px';
    container.style.height = desk.height + 'px';
    container.style.overflow = 'hidden';
    container.style.touchAction = 'none';
    container.style.userSelect = 'none';
    container.style.background = desk.backgroundColor || '#0a0a0a'; // Fond avec couleur personnalisée si définie
    // Ajouter un contour selon les paramètres (couleur et affichage)
    const showBorder = desk.showBorder !== false; // Par défaut true
    const borderColor = desk.borderColor || '#ffffff';
    if (showBorder) {
      container.style.border = `2px solid ${borderColor}`;
    } else {
      container.style.border = 'none';
    }
    container.style.boxSizing = 'border-box';
    container.classList.add('custom-live-canvas');

    // Traiter d'abord le Monitor 2D s'il existe
    const monitor2DElement = desk.elements.find(el => el.type === 'monitor2d');
    if (monitor2DElement) {
      this.setupMonitor2DInCustomDesk(monitor2DElement, container);
    }

    // Créer les éléments custom directement (async)
    (async () => {
      // Filtrer les éléments Monitor 2D (déjà traités)
      const otherElements = desk.elements.filter(el => el.type !== 'monitor2d');
      const elements = await Promise.all(
        otherElements.map(element => this.createCustomElement(element))
      );
      elements.forEach(domElement => {
        if (domElement) {
          container.appendChild(domElement);
        }
      });
      
      // Mettre à jour les visuels des groupes de links après le rendu
      if (window.dmxApp && window.dmxApp.updateLiveFaderLinkVisuals) {
        await window.dmxApp.updateLiveFaderLinkVisuals(store.lastActiveSceneId);
      }
    })();
  }

  // Configurer le Monitor 2D dans le custom desk (mode LIVE)
  setupMonitor2DInCustomDesk(element, container) {
    // Sauvegarder le mode Monitor 2D actuel si pas déjà fait
    if (!store.monitor2d._savedMode) {
      store.monitor2d._savedMode = store.monitor2d.mode;
    }
    
    // Forcer le mode 'split' pour le custom desk (nécessaire pour que renderGrid fonctionne)
    store.monitor2d.mode = 'split';
    
    // Ajouter la classe au body pour le layout CSS
    document.body.classList.add('monitor2d-split');
    
    // Mettre à jour le label du bouton MONITOR dans la barre principale
    if (window.dmxApp && window.dmxApp.updateMonitor2DModeLabel) {
      window.dmxApp.updateMonitor2DModeLabel();
    }
    
    // NOTE: Ne PAS appeler updateDisplay() ici car on va afficher le conteneur manuellement

    // Trouver le conteneur Monitor 2D existant
    const monitorContainer = document.getElementById('monitor2d-split');
    if (!monitorContainer) {
      console.warn('[CustomDesk] Conteneur monitor2d-split non trouvé');
      return;
    }

    // Sauvegarder la référence au parent d'origine (pour le remettre plus tard)
    if (!monitorContainer._originalParent) {
      monitorContainer._originalParent = monitorContainer.parentNode;
      monitorContainer._originalNextSibling = monitorContainer.nextSibling;
    }

    // Créer un wrapper avec position absolue
    const wrapper = document.createElement('div');
    wrapper.className = 'custom-element-wrapper';
    wrapper.style.position = 'absolute';
    wrapper.style.left = element.x + 'px';
    wrapper.style.top = element.y + 'px';
    wrapper.style.width = element.width + 'px';
    wrapper.style.height = element.height + 'px';
    wrapper.dataset.elementId = element.id;
    wrapper.dataset.elementType = 'monitor2d';

    // Déplacer le conteneur dans le wrapper
    wrapper.appendChild(monitorContainer);

    // Adapter les styles du conteneur pour qu'il remplisse le wrapper
    monitorContainer.style.position = 'relative';
    monitorContainer.style.width = '100%';
    monitorContainer.style.height = '100%';
    monitorContainer.style.display = 'flex';
    monitorContainer.style.flexDirection = 'column';
    monitorContainer.style.margin = '0';
    monitorContainer.style.border = 'none';
    monitorContainer.style.borderRadius = '0';
    monitorContainer.style.padding = '0'; // Supprimer tout padding

    // Masquer le header du Monitor 2D (on veut seulement la grille)
    const header = monitorContainer.querySelector('.monitor2d-header');
    if (header) {
      header.style.display = 'none';
    }

    // S'assurer que la grille prend tout l'espace disponible
    const gridElement = monitorContainer.querySelector('.monitor2d-grid');
    if (gridElement) {
      // Chercher le monitor2d-content (parent de la grille en mode float) ou utiliser directement le parent
      const gridContainer = gridElement.parentElement;
      if (gridContainer) {
        // Si c'est un monitor2d-content, supprimer son padding
        if (gridContainer.classList && gridContainer.classList.contains('monitor2d-content')) {
          gridContainer.style.padding = '0';
        }
        gridContainer.style.flex = '1';
        gridContainer.style.minHeight = '0';
        gridContainer.style.overflow = 'auto';
        gridContainer.style.margin = '0'; // Supprimer les marges
      }
      // Supprimer aussi les paddings/marges de la grille elle-même
      gridElement.style.padding = '0';
      gridElement.style.margin = '0';
    }

    // Ajouter le wrapper au container du custom desk
    container.appendChild(wrapper);

    // S'assurer que le Monitor 2D est rendu
    if (window.dmxApp && window.dmxApp.monitor2dManager) {
      // Forcer le mode 'split' si nécessaire (pour que renderGrid fonctionne)
      if (store.monitor2d.mode === 'off') {
        store.monitor2d.mode = 'split';
      }
      // Rendre la grille
      setTimeout(() => {
        window.dmxApp.monitor2dManager.renderGrid();
      }, 100);
    }
  }

  // Restaurer le conteneur Monitor 2D à sa place d'origine
  restoreMonitor2DContainer() {
    const monitorContainer = document.getElementById('monitor2d-split');
    if (!monitorContainer || !monitorContainer._originalParent) return;

    // Remettre le conteneur à sa place d'origine
    if (monitorContainer._originalNextSibling) {
      monitorContainer._originalParent.insertBefore(
        monitorContainer,
        monitorContainer._originalNextSibling
      );
    } else {
      monitorContainer._originalParent.appendChild(monitorContainer);
    }

    // Réinitialiser les styles
    monitorContainer.style.position = '';
    monitorContainer.style.width = '';
    monitorContainer.style.height = '';
    monitorContainer.style.margin = '';
    monitorContainer.style.border = '';
    monitorContainer.style.borderRadius = '';
    monitorContainer.style.flexDirection = '';

    // Réafficher le header
    const header = monitorContainer.querySelector('.monitor2d-header');
    if (header) {
      header.style.display = '';
    }

    // Réinitialiser le gridContainer
    const gridElement = monitorContainer.querySelector('.monitor2d-grid');
    if (gridElement) {
      const gridContainer = gridElement.parentElement;
      if (gridContainer) {
        gridContainer.style.flex = '';
        gridContainer.style.minHeight = '';
        gridContainer.style.overflow = '';
      }
    }

    // Nettoyer les références
    delete monitorContainer._originalParent;
    delete monitorContainer._originalNextSibling;

    // Restaurer le mode Monitor 2D précédent
    if (store.monitor2d._savedMode) {
      const savedMode = store.monitor2d._savedMode;
      delete store.monitor2d._savedMode;
      if (savedMode !== store.monitor2d.mode) {
        store.monitor2d.mode = savedMode;
      }
    }

    // Réafficher selon le mode normal
    if (window.dmxApp && window.dmxApp.monitor2dManager) {
      window.dmxApp.monitor2dManager.updateDisplay();
    }
  }

  // Adapter un élément généré par renderFixtures() au style de l'éditeur
  adaptElementToEditorStyle(domElement, elementType) {
    if (!domElement) return;

    if (elementType === 'fixture') {
      // Simplifier la structure du header
      const header = domElement.querySelector('.fixture-header');
      if (header) {
        const fixtureInfo = header.querySelector('.fixture-info');
        if (fixtureInfo) {
          const fixtureName = fixtureInfo.querySelector('.fixture-name');
          const fixtureDetails = fixtureInfo.querySelector('.fixture-details');
          
          // Créer une nouvelle structure simplifiée
          const newInfo = document.createElement('div');
          if (fixtureName) {
            const clonedName = fixtureName.cloneNode(true);
            newInfo.appendChild(clonedName);
            
            // Appliquer les styles au nom cloné
            clonedName.style.fontSize = '12px';
            clonedName.style.fontWeight = '600';
            clonedName.style.color = '#667eea';
            clonedName.style.whiteSpace = 'nowrap';
            clonedName.style.overflow = 'hidden';
            clonedName.style.textOverflow = 'clip';
            clonedName.style.maxWidth = '100%';
            clonedName.style.transition = 'font-size 0.1s ease';
          }
          
          // Remplacer le contenu du header
          header.innerHTML = '';
          header.appendChild(newInfo);
          
          // Appliquer les styles du header
          header.style.display = 'flex';
          header.style.justifyContent = 'space-between';
          header.style.alignItems = 'flex-start';
          header.style.marginBottom = '2px';
          header.style.paddingBottom = '2px';
          header.style.borderBottom = '1px solid #333';
          header.style.flexShrink = '0';
          
          // Styles pour le conteneur du nom
          newInfo.style.width = '100%';
          newInfo.style.overflow = 'hidden';
        }
        
        // Masquer le bouton de suppression
        const deleteBtn = header.querySelector('.fixture-delete-btn');
        if (deleteBtn) {
          deleteBtn.style.display = 'none';
        }
      }
      
      // Masquer les contrôles d'édition
      const editControls = domElement.querySelector('.fixture-edit-controls');
      if (editControls) {
        editControls.style.display = 'none';
      }
      
      // Masquer le bouton SEL
      const selButton = domElement.querySelector('.btn-sel');
      if (selButton) {
        selButton.style.display = 'none';
      }
      
      // Masquer le color picker (il sera géré différemment en mode compact)
      const colorPickerBtn = domElement.querySelector('.color-picker-btn');
      if (colorPickerBtn) {
        colorPickerBtn.style.display = 'none';
      }
      
      // Appliquer les styles de base du fixture-group
      domElement.style.background = '#222';
      domElement.style.border = '1px solid #333';
      domElement.style.borderRadius = '8px';
      domElement.style.padding = '4px';
      domElement.style.display = 'flex';
      domElement.style.flexDirection = 'column';
      domElement.style.boxSizing = 'border-box';
      domElement.style.overflow = 'hidden';
      domElement.style.borderColor = '#667eea';
      
      // Adapter les faders
      const fadersRow = domElement.querySelector('.faders-row');
      if (fadersRow) {
        fadersRow.style.display = 'flex';
        fadersRow.style.gap = '3px';
        fadersRow.style.justifyContent = 'center';
        fadersRow.style.flex = '1';
        fadersRow.style.minHeight = '0';
        fadersRow.style.alignItems = 'stretch';
        fadersRow.style.overflow = 'hidden';
      }
      
      // Adapter chaque fader
      const faders = domElement.querySelectorAll('.fader');
      faders.forEach(fader => {
        fader.style.display = 'flex';
        fader.style.flexDirection = 'column';
        fader.style.alignItems = 'center';
        fader.style.flex = '1';
        fader.style.minWidth = '0';
        fader.style.width = '100%';
        fader.style.minHeight = '0';
        fader.style.overflow = 'hidden';
        fader.style.boxSizing = 'border-box';
        
        // Adapter le fader-value
        const faderValue = fader.querySelector('.fader-value');
        if (faderValue) {
          faderValue.style.fontSize = '14px';
          faderValue.style.fontWeight = '700';
          faderValue.style.marginBottom = '2px';
          faderValue.style.fontVariantNumeric = 'tabular-nums';
          faderValue.style.textAlign = 'center';
          faderValue.style.color = '#ffa726';
          faderValue.style.minWidth = '40px';
          faderValue.style.flexShrink = '0';
          
          // Couleur selon le type de fader
          if (fader.classList.contains('color-red')) {
            faderValue.style.color = '#ff5252';
          } else if (fader.classList.contains('color-green')) {
            faderValue.style.color = '#4caf50';
          } else if (fader.classList.contains('color-blue')) {
            faderValue.style.color = '#2196f3';
          } else if (fader.classList.contains('color-cyan')) {
            faderValue.style.color = '#00bcd4';
          }
        }
        
        // Adapter le fader-track-container
        const trackContainer = fader.querySelector('.fader-track-container');
        if (trackContainer) {
          trackContainer.style.position = 'relative';
          trackContainer.style.width = '100%';
          trackContainer.style.flex = '1';
          trackContainer.style.minHeight = '30px';
          trackContainer.style.display = 'flex';
          trackContainer.style.justifyContent = 'center';
          trackContainer.style.alignItems = 'stretch';
          trackContainer.style.margin = '1px 0';
          trackContainer.style.padding = '0 2px';
          trackContainer.style.boxSizing = 'border-box';
        }
        
        // Adapter le fader-track
        const track = fader.querySelector('.fader-track');
        if (track) {
          track.style.position = 'relative';
          track.style.width = '100%';
          track.style.height = '100%';
          track.style.background = '#1a1a1a';
          track.style.borderRadius = '4px';
          track.style.overflow = 'hidden';
          track.style.border = '1px solid #2a2a2a';
          track.style.boxSizing = 'border-box';
        }
        
        // Adapter le fader-label
        const faderLabel = fader.querySelector('.fader-label');
        if (faderLabel) {
          faderLabel.style.display = 'none'; // Masquer le label en mode LIVE compact
        }
      });
      
    } else if (elementType === 'scene' || elementType === 'sequence' || elementType === 'set') {
      // Les styles sont maintenant gérés par le CSS
      // Vérifier si le bouton est actif et ajouter le glow
      const isActive = domElement.classList.contains('active') || 
                      (elementType === 'scene' && store.lastActiveSceneId === element.targetId) ||
                      (elementType === 'sequence' && store.activeSequence && store.activeSequence.id === element.targetId);
      
      if (isActive) {
        domElement.classList.add('active');
        // Récupérer la couleur depuis l'élément source
        let itemColor = null;
        if (elementType === 'scene') {
          const scene = store.scenes.find(s => s.id === element.targetId);
          itemColor = scene?.color;
        } else if (elementType === 'sequence') {
          const sequence = store.sequences.find(s => s.id === element.targetId);
          itemColor = sequence?.color;
        } else if (elementType === 'set') {
          const set = store.sets.find(s => s.id === element.targetId);
          itemColor = set?.color;
        }
        
        // Ajouter le glow coloré selon la couleur de l'élément
        if (itemColor) {
          const rgb = this.hexToRgb(itemColor);
          if (rgb) {
            domElement.style.boxShadow = `0 0 0 4px #0a0a0a, 0 0 20px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.6)`;
          }
        }
      }
      
      // Adapter le nom (les styles de base sont dans le CSS)
      const nameElement = domElement.querySelector('.scene-name, .sequence-name, .set-name');
      if (nameElement) {
        // Les styles sont maintenant dans le CSS, on ne garde que pointer-events
        nameElement.style.pointerEvents = 'none';
      }
    }
  }

  // Convertir une couleur hex en RGB
  hexToRgb(hex) {
    if (!hex) return null;
    // Retirer le # si présent
    hex = hex.replace('#', '');
    // Gérer les couleurs courtes (3 caractères)
    if (hex.length === 3) {
      hex = hex.split('').map(char => char + char).join('');
    }
    const result = /^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
      r: parseInt(result[1], 16),
      g: parseInt(result[2], 16),
      b: parseInt(result[3], 16)
    } : null;
  }

  // Appliquer le layout personnalisé aux éléments rendus
  applyCustomLayout(desk) {
    debug.render('[CustomDesk] applyCustomLayout appelé pour desk:', desk.id, desk.name);
    const container = document.getElementById('fixtures-container');
    if (!container) {
      console.warn('[CustomDesk] Container fixtures-container non trouvé!');
      return;
    }
    debug.render('[CustomDesk] Container trouvé, éléments du desk:', desk.elements.length);

    // CRUCIAL : Désactiver flex/grid pour permettre le positionnement absolu
    container.style.display = 'block';
    container.style.position = 'relative';
    container.style.width = desk.width + 'px';
    container.style.height = desk.height + 'px';
    container.style.overflow = 'hidden';
    container.style.touchAction = 'none'; // Désactiver le zoom tactile
    container.style.userSelect = 'none'; // Désactiver la sélection de texte

    // Marquer le conteneur comme canvas custom LIVE pour appliquer des overrides CSS ciblés
    container.classList.add('custom-live-canvas');
    
    // Désactiver le zoom de la page
    const viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) {
      viewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
    }
    container.style.background = `repeating-linear-gradient(
      0deg,
      transparent,
      transparent ${desk.gridSize - 1}px,
      rgba(255, 255, 255, 0.05) ${desk.gridSize - 1}px,
      rgba(255, 255, 255, 0.05) ${desk.gridSize}px
    ),
    repeating-linear-gradient(
      90deg,
      transparent,
      transparent ${desk.gridSize - 1}px,
      rgba(255, 255, 255, 0.05) ${desk.gridSize - 1}px,
      rgba(255, 255, 255, 0.05) ${desk.gridSize}px
    )`;
    container.style.backgroundSize = `${desk.gridSize}px ${desk.gridSize}px`;

    // ÉTAPE 1 : Masquer les colonnes et slots, mais PAS les boutons individuellement
    // (on les masquera après les avoir trouvés et positionnés)
    const allColumns = container.querySelectorAll('.scene-column');
    const allSlots = container.querySelectorAll('.scene-slot');
    
    // Masquer les colonnes et slots (mais les boutons restent accessibles dans le DOM)
    allColumns.forEach(col => {
      col.style.display = 'none';
      col.style.visibility = 'hidden';
    });
    allSlots.forEach(slot => {
      slot.style.display = 'none';
      slot.style.visibility = 'hidden';
    });
    
    // Masquer TOUS les fixtures d'abord
    const allFixtures = container.querySelectorAll('.fixture-group');
    allFixtures.forEach(fx => {
      fx.style.display = 'none';
      fx.style.visibility = 'hidden';
    });

    // Créer un Set des IDs des éléments du custom desk pour vérification rapide
    const customDeskElementIds = new Set(desk.elements.map(el => {
      if (el.type === 'fixture') {
        return `fixture-${el.targetId}`;
      } else if (el.type === 'scene') {
        return `scene-${el.targetId}`;
      } else if (el.type === 'sequence') {
        return `sequence-${el.targetId}`;
      } else if (el.type === 'set') {
        return `set-${el.targetId}`;
      }
      return null;
    }).filter(Boolean));

    // ÉTAPE 2 : Pour chaque élément du desk, trouver, adapter et positionner
    desk.elements.forEach(element => {
      let domElement = null;

      if (element.type === 'fixture') {
        domElement = container.querySelector(`.fixture-group[data-fixture-id="${element.targetId}"]`);
        if (!domElement) {
          console.warn('Fixture non trouvée:', element.targetId, 'dans', container.querySelectorAll('.fixture-group').length, 'fixtures');
        }
      } else if (element.type === 'scene') {
        // Les boutons utilisent dataset.sceneId (camelCase), pas data-scene-id
        // Chercher d'abord dans tout le container (même si masqués)
        const allSceneButtons = container.querySelectorAll('.scene-button:not(.add-scene-button)');
        debug.render(`[CustomDesk] Recherche scène ${element.targetId}, ${allSceneButtons.length} boutons trouvés`);
        
        allSceneButtons.forEach(btn => {
          const sceneId = btn.dataset.sceneId;
          debug.render(`[CustomDesk] Bouton scène trouvé: id=${sceneId}, type=${typeof sceneId}, targetId=${element.targetId}, type=${typeof element.targetId}`);
          if (sceneId == element.targetId || String(sceneId) === String(element.targetId)) {
            domElement = btn;
            debug.render(`[CustomDesk] ✅ Scène trouvée!`);
          }
        });
        
        // Si toujours pas trouvé, essayer avec les sélecteurs CSS
        if (!domElement) {
          domElement = container.querySelector(`.scene-button[data-scene-id="${element.targetId}"], .scene-button[data-sceneId="${element.targetId}"]`);
        }
      } else if (element.type === 'sequence') {
        // Les boutons utilisent dataset.sequenceId (camelCase)
        const allSequenceButtons = container.querySelectorAll('.sequence-button');
        debug.render(`[CustomDesk] Recherche séquence ${element.targetId}, ${allSequenceButtons.length} boutons trouvés`);
        
        allSequenceButtons.forEach(btn => {
          const sequenceId = btn.dataset.sequenceId;
          if (sequenceId == element.targetId || String(sequenceId) === String(element.targetId)) {
            domElement = btn;
            debug.render(`[CustomDesk] ✅ Séquence trouvée!`);
          }
        });
        
        // Si toujours pas trouvé, essayer avec les sélecteurs CSS
        if (!domElement) {
          domElement = container.querySelector(`.sequence-button[data-sequence-id="${element.targetId}"], .sequence-button[data-sequenceId="${element.targetId}"]`);
        }
      } else if (element.type === 'set') {
        // Les boutons utilisent dataset.setId (camelCase)
        const allSetButtons = container.querySelectorAll('.set-button');
        debug.render(`[CustomDesk] Recherche set ${element.targetId}, ${allSetButtons.length} boutons trouvés`);
        
        allSetButtons.forEach(btn => {
          const setId = btn.dataset.setId;
          if (setId == element.targetId || String(setId) === String(element.targetId)) {
            domElement = btn;
            debug.render(`[CustomDesk] ✅ Set trouvé!`);
          }
        });
        
        // Si toujours pas trouvé, essayer avec les sélecteurs CSS
        if (!domElement) {
          domElement = container.querySelector(`.set-button[data-set-id="${element.targetId}"], .set-button[data-setId="${element.targetId}"]`);
        }
      }

      if (domElement) {
        // Adapter le style de l'élément pour correspondre à l'éditeur
        this.adaptElementToEditorStyle(domElement, element.type);
        
        // Stocker l'ID de l'élément custom pour le retrouver plus tard
        domElement.dataset.customElementId = element.id;
        
        if (element.type === 'fixture') {
          // Pour les fixtures: positionner le fixture-group directement
          domElement.style.display = 'flex';
          domElement.style.visibility = 'visible';
          domElement.style.position = 'absolute';
          domElement.style.left = element.x + 'px';
          domElement.style.top = element.y + 'px';
          domElement.style.width = element.width + 'px';
          domElement.style.height = element.height + 'px';
          domElement.style.zIndex = '10';
          
        } else if (element.type === 'scene' || element.type === 'sequence' || element.type === 'set') {
          // Pour les boutons: positionner le SLOT parent et forcer les enfants à remplir
          const slot = domElement.closest('.scene-slot');
          const wrapper = domElement.closest('.scene-button-wrapper');
          
          if (slot) {
            // Positionner le SLOT
            slot.style.position = 'absolute';
            slot.style.left = element.x + 'px';
            slot.style.top = element.y + 'px';
            slot.style.width = element.width + 'px';
            slot.style.height = element.height + 'px';
            slot.style.display = 'block';
            slot.style.visibility = 'visible';
            slot.style.zIndex = '10';
            
            // Wrapper remplit le slot (RELATIVE, pas absolute)
            if (wrapper) {
              wrapper.style.position = 'relative';
              wrapper.style.left = '0';
              wrapper.style.top = '0';
              wrapper.style.width = '100%';
              wrapper.style.height = '100%';
              wrapper.style.display = 'block';
              wrapper.style.visibility = 'visible';
            }
            
            // Bouton remplit le wrapper (RELATIVE, pas absolute)
            domElement.style.position = 'relative';
            domElement.style.left = '0';
            domElement.style.top = '0';
            domElement.style.width = '100%';
            domElement.style.height = '100%';
            domElement.style.display = 'flex';
            domElement.style.visibility = 'visible';
            domElement.style.zIndex = '11';
          }
        }
      } else {
        console.warn(`[CustomDesk] ❌ Élément non trouvé dans le DOM: type=${element.type}, targetId=${element.targetId}`);
        // Debug supplémentaire pour les scènes
        if (element.type === 'scene') {
          const allButtons = container.querySelectorAll('.scene-button');
          debug.render(`[CustomDesk] Debug: ${allButtons.length} boutons .scene-button au total dans le container`);
          allButtons.forEach((btn, idx) => {
            debug.render(`[CustomDesk]   Bouton ${idx}: sceneId=${btn.dataset.sceneId}, classes=${btn.className}`);
          });
        }
      }
    });

    // ÉTAPE 3 : S'assurer que TOUS les autres éléments sont bien masqués
    // (au cas où certains auraient été créés après le masquage initial)
    setTimeout(() => {
      const allRemainingFixtures = container.querySelectorAll('.fixture-group');
      const allRemainingScenes = container.querySelectorAll('.scene-button:not(.add-scene-button)');
      const allRemainingSequences = container.querySelectorAll('.sequence-button');
      const allRemainingSets = container.querySelectorAll('.set-button');
      
      allRemainingFixtures.forEach(fx => {
        if (!fx.dataset.customElementId) {
          fx.style.display = 'none';
          fx.style.visibility = 'hidden';
        }
      });
      
      allRemainingScenes.forEach(btn => {
        if (!btn.dataset.customElementId) {
          btn.style.display = 'none';
          btn.style.visibility = 'hidden';
        }
      });
      
      allRemainingSequences.forEach(btn => {
        if (!btn.dataset.customElementId) {
          btn.style.display = 'none';
          btn.style.visibility = 'hidden';
        }
      });
      
      allRemainingSets.forEach(btn => {
        if (!btn.dataset.customElementId) {
          btn.style.display = 'none';
          btn.style.visibility = 'hidden';
        }
      });
    }, 100);
  }
}

