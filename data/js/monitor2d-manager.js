// Manager pour le Moniteur 2D - visualisation des fixtures
import { store } from './store.js';
import { debug } from './debug.js';

export class Monitor2DManager {
  constructor(api) {
    this.api = api;
    this.updateInterval = null;
    this.lastReducedChannels = []; // Canaux de la dernière trame réduite reçue
    this.streamFrequency = 10; // Fréquence par défaut (Hz)
  }

  get gapSize() {
    return 4; // même valeur que dans le CSS
  }

  get gridPadding() {
    return 12; // padding défini dans le CSS
  }

  get containerBorder() {
    return 3; // border-width dans le CSS
  }

  calculateCellSize() {
    const maxWidth = 760;   // largeur maximale souhaitée pour la fenêtre flottante
    const maxHeight = 520;  // hauteur maximale (hors header)
    const widthSpace = maxWidth - Math.max(0, store.monitor2d.gridWidth - 1) * this.gapSize;
    const heightSpace = maxHeight - Math.max(0, store.monitor2d.gridHeight - 1) * this.gapSize;
    const sizeFromWidth = Math.floor(widthSpace / store.monitor2d.gridWidth);
    const sizeFromHeight = Math.floor(heightSpace / store.monitor2d.gridHeight);
    const candidate = Math.min(sizeFromWidth || 0, sizeFromHeight || 0);
    const base = Math.max(36, Math.min(80, candidate || 60));
    const zoom = typeof store.monitor2d.zoom === 'number' ? store.monitor2d.zoom : 1;
    return Math.round(base * Math.max(0.5, Math.min(2.0, zoom)));
  }

  zoomIn() {
    store.monitor2d.zoom = Math.min(2.0, (store.monitor2d.zoom || 1) * 1.1);
    this.renderGrid(); // CORRECTION: Re-rendre la grille avec le nouveau zoom
    this.save().catch(() => {});
    debug.verbose('🔍 Zoom in:', store.monitor2d.zoom.toFixed(2));
  }

  zoomOut() {
    store.monitor2d.zoom = Math.max(0.5, (store.monitor2d.zoom || 1) / 1.1);
    this.renderGrid(); // CORRECTION: Re-rendre la grille avec le nouveau zoom
    this.save().catch(() => {});
    debug.verbose('🔍 Zoom out:', store.monitor2d.zoom.toFixed(2));
  }

  // Charger la configuration depuis l'ESP32
  async load() {
    try {
      const res = await fetch('/api/dmx/monitor2d');
      if (res.ok) {
        const data = await res.json();
        
        
        store.monitor2d.gridWidth = data.gridWidth || 12;
        store.monitor2d.gridHeight = data.gridHeight || 8;
        store.monitor2d.zoom = typeof data.zoom === 'number' ? data.zoom : (store.monitor2d.zoom || 1);
        store.monitor2d.fixturePositions = data.fixturePositions || {};
        store.monitor2d.dimmerColors = data.dimmerColors || {};
        store.monitor2d.visibleFixtures = data.visibleFixtures || {};
        // Charger position et taille de la fenêtre flottante
        if (data.floatPosition) {
          store.monitor2d.floatPosition = data.floatPosition;
        }
        if (data.floatSize) {
          store.monitor2d.floatSize = data.floatSize;
        }
        
        // Repositionner les fixtures hors limites après le chargement
        const corrected = this.clampAllFixturePositions();
        if (corrected > 0) {
          // Sauvegarder les corrections
          this.save();
        }
        
        debug.info('✅ Monitor 2D config loaded');
      }
    } catch (err) {
      console.error('❌ Failed to load monitor2d config:', err);
    }
  }

  // Sauvegarder la configuration sur l'ESP32
  async save() {
    try {
      const data = {
        version: '1.0',
        gridWidth: store.monitor2d.gridWidth,
        gridHeight: store.monitor2d.gridHeight,
        zoom: store.monitor2d.zoom,
        fixturePositions: store.monitor2d.fixturePositions,
        dimmerColors: store.monitor2d.dimmerColors,
        visibleFixtures: store.monitor2d.visibleFixtures || {},
        floatPosition: store.monitor2d.floatPosition,
        floatSize: store.monitor2d.floatSize
      };
      
      const res = await fetch('/api/dmx/monitor2d', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      
      if (res.ok) {
        debug.info('✅ Monitor 2D config saved');
      }
    } catch (err) {
      console.error('❌ Failed to save monitor2d config:', err);
    }
  }

  // Changer le mode d'affichage (off, split, float)
  setMode(mode) {
    if (!['off', 'split', 'float'].includes(mode)) {
      console.error('Invalid monitor mode:', mode);
      return;
    }

    store.monitor2d.mode = mode;
    
    // Mettre à jour l'affichage
    this.updateDisplay();
    
    // Démarrer/arrêter les updates temps réel
    if (mode === 'off') {
      this.stopRealtimeUpdates();
      // Désactiver le streaming côté serveur
      this.setStreamEnabled(false);
    } else {
      this.renderGrid();
      // Pour le mode float, initialiser le drag/resize après le rendu
      if (mode === 'float') {
        // Petit délai pour s'assurer que le DOM est mis à jour
        setTimeout(() => {
          this.makeFloatDraggable();
        }, 50);
      }
      this.startRealtimeUpdates();
      // Activer le streaming côté serveur
      this.setStreamEnabled(true);
    }
    
    // Mettre à jour le label du bouton
    if (window.dmxApp && window.dmxApp.updateMonitor2DModeLabel) {
      window.dmxApp.updateMonitor2DModeLabel();
    }
    
    debug.info(`🖥️ Monitor 2D mode: ${mode.toUpperCase()}`);
  }

  // Mettre à jour l'affichage selon le mode
  updateDisplay() {
    const splitContainer = document.getElementById('monitor2d-split');
    const floatContainer = document.getElementById('monitor2d-float');
    const body = document.body;
    
    // Vérifier si un custom desk actif contient un Monitor 2D (uniquement en mode LIVE)
    const customDeskActive = store.mode === 'LIVE' && store.isCustomDeskActive && store.activeCustomDeskId;
    let hasMonitor2DInCustomDesk = false;
    
    if (customDeskActive) {
      const activeDesk = store.customDesks.find(d => d.id === store.activeCustomDeskId);
      hasMonitor2DInCustomDesk = activeDesk && activeDesk.elements && 
        activeDesk.elements.some(el => el.type === 'monitor2d');
    }
    
    // Reset tout
    if (splitContainer) splitContainer.style.display = 'none';
    if (floatContainer) floatContainer.style.display = 'none';
    body.classList.remove('monitor2d-split');
    
    // Si Monitor 2D dans custom desk (en mode LIVE uniquement) : ne rien afficher ici (il est dans le custom desk)
    if (hasMonitor2DInCustomDesk) {
      // Le conteneur sera affiché dans le custom desk, pas ici
      return;
    }
    
    // Sinon, afficher selon le mode normal
    if (store.monitor2d.mode === 'split') {
      if (splitContainer) splitContainer.style.display = 'flex';
      body.classList.add('monitor2d-split');
    } else if (store.monitor2d.mode === 'float') {
      if (floatContainer) floatContainer.style.display = 'flex';
    }
  }

  // Placer une fixture à une position
  setFixturePosition(fixtureId, x, y) {
    // Clamper les coordonnées aux limites de la grille
    const clampedX = Math.max(0, Math.min(x, store.monitor2d.gridWidth - 1));
    const clampedY = Math.max(0, Math.min(y, store.monitor2d.gridHeight - 1));
    
    if (x !== clampedX || y !== clampedY) {
      console.warn(`Position (${x}, ${y}) hors limites, clampée à (${clampedX}, ${clampedY})`);
    }
    
    // S'assurer que la fixture est visible (l'ajouter si elle ne l'est pas)
    if (!store.monitor2d.visibleFixtures) {
      store.monitor2d.visibleFixtures = {};
    }
    if (store.monitor2d.visibleFixtures[fixtureId] === false) {
      store.monitor2d.visibleFixtures[fixtureId] = true;
      console.log(`Fixture ${fixtureId} ajoutée aux fixtures visibles`);
    }
    
    store.monitor2d.fixturePositions[fixtureId] = { x: clampedX, y: clampedY };
    this.save();
  }
  
  // Supprimer une fixture de la grille (retirer sa position)
  removeFixturePosition(fixtureId) {
    if (store.monitor2d.fixturePositions[fixtureId]) {
      delete store.monitor2d.fixturePositions[fixtureId];
      console.log(`Fixture ${fixtureId} retirée de la grille`);
      this.save();
      this.renderGrid();
    }
  }

  // Trouver la fixture à une position
  getFixtureAtPosition(x, y) {
    for (const [fixtureId, pos] of Object.entries(store.monitor2d.fixturePositions)) {
      if (pos.x === x && pos.y === y) {
        return fixtureId;
      }
    }
    return null;
  }

  // Échanger deux fixtures
  swapFixtures(id1, id2) {
    const pos1 = store.monitor2d.fixturePositions[id1];
    const pos2 = store.monitor2d.fixturePositions[id2];
    
    if (pos1 && pos2) {
      store.monitor2d.fixturePositions[id1] = pos2;
      store.monitor2d.fixturePositions[id2] = pos1;
      debug.verbose(`🔄 Swapped ${id1} ↔ ${id2}`);
    }
  }

  // Définir la couleur d'un dimmer
  setDimmerColor(fixtureId, color) {
    store.monitor2d.dimmerColors[fixtureId] = color;
    this.save();
  }

  // Obtenir la valeur DMX d'un paramètre de fixture
  // CORRECTION : Utiliser store.dmx qui contient les valeurs FINALES (avec VD déjà appliqués par le serveur)
  // Le monitor 2D doit afficher l'état réel de la sortie DMX, donc utiliser store.dmx directement
  // et NE PAS appliquer les virtual dimmers une deuxième fois
  getDMXValue(fixture, paramName) {
    const typeDef = store.fixtureTypes.find(t => {
      const tType = t.typeId || t.name;
      return tType.toLowerCase() === fixture.type.toLowerCase();
    });
    if (!typeDef) return 0;

    const channelDef = typeDef.channels.find(ch => ch.name?.toLowerCase() === paramName.toLowerCase());
    if (!channelDef) return 0;

    // Utiliser channelDef.index (1-based) - 1 pour être cohérent avec le reste du code
    const dmxChannel = fixture.startAddress + (channelDef.index - 1);
    // store.dmx contient les valeurs finales avec virtual dimmers déjà appliqués par le serveur
    return store.dmx[dmxChannel - 1] || 0;
  }

  // Calculer la couleur actuelle d'une fixture (avec Virtual Dimmers)
  getFixtureColor(fixtureId) {
    // Utiliser == pour comparer car l'ID peut être number ou string
    const fixture = store.setup.fixtures.find(f => f.id == fixtureId);
    if (!fixture || fixture.type === 'virtualDimmer') return null;
    
    const typeDef = store.fixtureTypes.find(t => {
      const tType = t.typeId || t.name;
      return tType.toLowerCase() === fixture.type.toLowerCase();
    });
    if (!typeDef) return null;
    
    // Pour les dimmers (1 canal)
    if (typeDef.channels.length === 1) {
      const singleChannelName = typeDef.channels[0]?.name || 'Dimmer';
      // getDMXValue retourne déjà la valeur finale avec VD appliqués par le serveur
      const finalValue = this.getDMXValue(fixture, singleChannelName);
      const baseColor = store.monitor2d.dimmerColors[fixtureId] || '#ffffff';
      
      return this.applyBrightness(baseColor, finalValue / 255);
    }
    
    // Pour les fixtures RGB/RGBW/RGBAW
    let r = 0, g = 0, b = 0;
    
    // Chercher les canaux RGB
    ['red', 'green', 'blue'].forEach(colorName => {
      const channelDef = typeDef.channels.find(ch => ch.name?.toLowerCase() === colorName);
      if (channelDef) {
        // getDMXValue retourne déjà la valeur finale avec VD appliqués par le serveur
        const finalValue = this.getDMXValue(fixture, channelDef.name);
        
        if (colorName === 'red') r = finalValue;
        else if (colorName === 'green') g = finalValue;
        else if (colorName === 'blue') b = finalValue;
      }
    });
    
    return `rgb(${r}, ${g}, ${b})`;
  }

  // Appliquer une luminosité à une couleur hex
  applyBrightness(hexColor, brightness) {
    // Convertir hex en RGB
    const r = parseInt(hexColor.slice(1, 3), 16);
    const g = parseInt(hexColor.slice(3, 5), 16);
    const b = parseInt(hexColor.slice(5, 7), 16);
    
    // Appliquer la luminosité
    const finalR = Math.round(r * brightness);
    const finalG = Math.round(g * brightness);
    const finalB = Math.round(b * brightness);
    
    return `rgb(${finalR}, ${finalG}, ${finalB})`;
  }

  // Rendre la grille complète
  renderGrid() {
    if (store.monitor2d.mode === 'off') return;
    
    const gridId = store.monitor2d.mode === 'split' ? 'monitor2d-grid-split' : 'monitor2d-grid-float';
    const gridElement = document.getElementById(gridId);
    
    if (!gridElement) {
      console.warn('Grid element not found:', gridId);
      return;
    }
    
    const container = gridElement.closest('.monitor2d-container');
    const isFloatMode = container?.classList.contains('float');
    
    // Vérifier si le conteneur est dans un custom desk
    const wrapper = container?.closest('.custom-element-wrapper[data-element-type="monitor2d"]');
    const isInCustomDesk = !!wrapper;
    
    // CORRECTION: Calculer la taille des cellules avec le zoom pour SPLIT et FLOAT
    const cellSize = this.calculateCellSize();
    const contentWidth = (store.monitor2d.gridWidth * cellSize) + Math.max(0, store.monitor2d.gridWidth - 1) * this.gapSize;
    const contentHeight = (store.monitor2d.gridHeight * cellSize) + Math.max(0, store.monitor2d.gridHeight - 1) * this.gapSize;

    // Appliquer les tailles de cellules en pixels (pour que le zoom fonctionne)
    gridElement.style.gridTemplateColumns = `repeat(${store.monitor2d.gridWidth}, ${cellSize}px)`;
    gridElement.style.gridTemplateRows = `repeat(${store.monitor2d.gridHeight}, ${cellSize}px)`;

    // Si dans un custom desk, utiliser la même logique que float pour adapter aux dimensions
    if (isInCustomDesk || isFloatMode) {
      // Mode FLOAT ou Custom Desk : adapter la taille des cellules à la taille du conteneur
      const header = container.querySelector('.monitor2d-header');
      const headerHeight = (header && header.offsetHeight > 0 && header.style.display !== 'none') ? header.offsetHeight : 0;
      
      // Si dans un custom desk, utiliser les dimensions du wrapper
      let containerWidth, containerHeight;
      if (isInCustomDesk && wrapper) {
        containerWidth = wrapper.offsetWidth || container.offsetWidth;
        containerHeight = wrapper.offsetHeight || container.offsetHeight;
      } else {
        // Mode FLOAT normal : utiliser les dimensions du conteneur ou calculer
        containerWidth = container.offsetWidth || (contentWidth + this.gridPadding * 2 + this.containerBorder * 2);
        containerHeight = container.offsetHeight || (headerHeight + contentHeight + this.gridPadding * 2 + this.containerBorder * 2);
      }
      
      // Taille disponible pour la grille
      // Dans un custom desk, on ignore les paddings et bordures (déjà gérés par le wrapper)
      const padding = isInCustomDesk ? 0 : this.gridPadding;
      const border = isInCustomDesk ? 0 : this.containerBorder;
      const availableWidth = containerWidth - padding * 2 - border * 2;
      const availableHeight = containerHeight - headerHeight - padding * 2 - border * 2;
      
      // Calculer la taille de cellule qui tient dans l'espace disponible (en gardant le ratio)
      const maxCellSizeFromWidth = Math.floor((availableWidth - Math.max(0, store.monitor2d.gridWidth - 1) * this.gapSize) / store.monitor2d.gridWidth);
      const maxCellSizeFromHeight = Math.floor((availableHeight - Math.max(0, store.monitor2d.gridHeight - 1) * this.gapSize) / store.monitor2d.gridHeight);
      const finalCellSize = Math.max(20, Math.min(maxCellSizeFromWidth, maxCellSizeFromHeight));
      
      // Recalculer les dimensions avec la taille finale
      const finalContentWidth = (store.monitor2d.gridWidth * finalCellSize) + Math.max(0, store.monitor2d.gridWidth - 1) * this.gapSize;
      const finalContentHeight = (store.monitor2d.gridHeight * finalCellSize) + Math.max(0, store.monitor2d.gridHeight - 1) * this.gapSize;
      
      // Appliquer les tailles de cellules
      gridElement.style.gridTemplateColumns = `repeat(${store.monitor2d.gridWidth}, ${finalCellSize}px)`;
      gridElement.style.gridTemplateRows = `repeat(${store.monitor2d.gridHeight}, ${finalCellSize}px)`;
      gridElement.style.width = `${finalContentWidth}px`;
      gridElement.style.height = `${finalContentHeight}px`;
      gridElement.style.flex = '0 0 auto';
      gridElement.style.overflow = 'hidden';
      
      // Si le conteneur n'a pas encore de taille définie et qu'on n'est pas dans un custom desk, l'ajuster au contenu
      if (!isInCustomDesk && (!container.offsetWidth || container.offsetWidth === 0)) {
        const padding = this.gridPadding;
        const border = this.containerBorder;
        const totalWidth = finalContentWidth + padding * 2 + border * 2;
        const totalHeight = headerHeight + finalContentHeight + padding * 2 + border * 2;
        container.style.width = `${totalWidth}px`;
        container.style.height = `${totalHeight}px`;
      }
    } else {
      // Mode SPLIT : la grille peut scroller si elle dépasse la taille du conteneur
      gridElement.style.width = `${contentWidth}px`;
      gridElement.style.height = `${contentHeight}px`;
      gridElement.style.flex = '0 0 auto';
      gridElement.style.overflow = 'visible';
    }
    
    // Créer la grille vide
    let html = '';
    for (let y = 0; y < store.monitor2d.gridHeight; y++) {
      for (let x = 0; x < store.monitor2d.gridWidth; x++) {
        const fixtureId = this.getFixtureAtPosition(x, y);
        const cellId = `cell-${x}-${y}`;
        
        html += `<div class="monitor2d-cell" id="${cellId}" data-x="${x}" data-y="${y}">`;
        
        if (fixtureId) {
          // Vérifier si la fixture est visible
          const isVisible = !store.monitor2d.visibleFixtures || store.monitor2d.visibleFixtures[fixtureId] !== false;
          
          if (isVisible) {
            // Utiliser == pour comparer car l'ID peut être number ou string
            const fixture = store.setup.fixtures.find(f => f.id == fixtureId);
            const color = this.getFixtureColor(fixtureId) || '#444444'; // Couleur par défaut si type inconnu
            
            if (fixture) {
              html += `
                <div class="monitor2d-fixture" 
                     draggable="true" 
                     data-fixture-id="${fixtureId}"
                     style="background-color: ${color};"
                     title="${fixture.name}">
                </div>
              `;
            }
          }
        }
        
        html += '</div>';
      }
    }
    
    gridElement.innerHTML = html;
    
    // En mode EDIT, afficher la liste des fixtures à côté de la grille
    this.renderFixturesList();
    
    // Configurer le drag & drop
    this.setupDragAndDrop();
  }

  // Rendre la liste des fixtures (en mode EDIT uniquement)
  renderFixturesList() {
    debug.render('🔍 renderFixturesList() appelée, store.mode=', store.mode, 'monitor2d.mode=', store.monitor2d.mode);
    
    // Trouver ou créer le conteneur de liste
    const containerId = store.monitor2d.mode === 'split' ? 'monitor2d-split' : 'monitor2d-float';
    const container = document.getElementById(containerId);
    debug.render('🔍 containerId=', containerId, 'container found=', !!container);
    if (!container) return;
    
    // Supprimer l'ancienne liste si elle existe
    const existingList = container.querySelector('.monitor2d-fixtures-list');
    if (existingList) existingList.remove();
    
    // N'afficher la liste qu'en mode EDIT
    debug.render('🔍 store.mode check:', store.mode, '!== EDIT ?', store.mode !== 'EDIT');
    if (store.mode !== 'EDIT') return;
    
    // Vérifier qu'on n'est pas dans un custom desk
    const isInCustomDesk = !!container.closest('.custom-element-wrapper[data-element-type="monitor2d"]');
    if (isInCustomDesk) return;
    
    // Créer le conteneur de la liste
    const listContainer = document.createElement('div');
    listContainer.className = 'monitor2d-fixtures-list';
    
    // Titre
    const title = document.createElement('div');
    title.className = 'monitor2d-fixtures-list-title';
    title.textContent = 'Fixtures';
    listContainer.appendChild(title);
    
    // Liste scrollable
    const list = document.createElement('div');
    list.className = 'monitor2d-fixtures-list-items';
    
    // Toutes les fixtures (sauf virtual dimmers)
    const allFixtures = (store.setup?.fixtures || []).filter(f => f.type !== 'virtualDimmer');
    
    // Trier : fixtures non positionnées en premier, puis par nom
    const positionedIds = new Set(Object.keys(store.monitor2d.fixturePositions || {}));
    allFixtures.sort((a, b) => {
      const aPositioned = positionedIds.has(String(a.id));
      const bPositioned = positionedIds.has(String(b.id));
      if (aPositioned !== bPositioned) return aPositioned ? 1 : -1;
      return (a.name || '').localeCompare(b.name || '');
    });
    
    allFixtures.forEach(fixture => {
      const isPositioned = positionedIds.has(String(fixture.id));
      const item = document.createElement('div');
      item.className = `monitor2d-fixtures-list-item ${isPositioned ? 'positioned' : 'not-positioned'}`;
      item.draggable = true;
      item.dataset.fixtureId = fixture.id;
      
      // Couleur de la fixture
      const color = this.getFixtureColor(fixture.id) || '#666';
      
      item.innerHTML = `
        <div class="monitor2d-fixtures-list-item-color" style="background-color: ${color};"></div>
        <div class="monitor2d-fixtures-list-item-name">${fixture.name}</div>
        ${isPositioned ? '<span class="monitor2d-fixtures-list-item-check">✓</span>' : ''}
      `;
      
      list.appendChild(item);
    });
    
    listContainer.appendChild(list);
    
    // Insérer après le header (ou au début si pas de header)
    const header = container.querySelector('.monitor2d-header');
    if (header) {
      header.after(listContainer);
    } else {
      container.prepend(listContainer);
    }
  }

  // Configurer le drag & drop avec swap
  setupDragAndDrop() {
    // Fixtures sur la grille
    const fixtures = document.querySelectorAll('.monitor2d-fixture');
    const cells = document.querySelectorAll('.monitor2d-cell');
    
    // Fixtures dans la liste (mode EDIT)
    const listItems = document.querySelectorAll('.monitor2d-fixtures-list-item');
    
    // Sur les fixtures de la grille
    fixtures.forEach(fixture => {
      fixture.ondragstart = (e) => {
        e.dataTransfer.setData('fixtureId', fixture.dataset.fixtureId);
        e.dataTransfer.setData('fromGrid', 'true');
        fixture.classList.add('dragging');
      };
      
      fixture.ondragend = (e) => {
        fixture.classList.remove('dragging');
      };
    });
    
    // Sur les items de la liste (mode EDIT)
    listItems.forEach(item => {
      item.ondragstart = (e) => {
        e.dataTransfer.setData('fixtureId', item.dataset.fixtureId);
        e.dataTransfer.setData('fromList', 'true');
        item.classList.add('dragging');
      };
      
      item.ondragend = (e) => {
        item.classList.remove('dragging');
      };
    });
    
    // Sur les cases
    cells.forEach(cell => {
      cell.ondragover = (e) => {
        e.preventDefault();
        cell.classList.add('droppable');
      };
      
      cell.ondragleave = (e) => {
        cell.classList.remove('droppable');
      };
      
      cell.ondrop = (e) => {
        e.preventDefault();
        cell.classList.remove('droppable');
        
        const draggedId = e.dataTransfer.getData('fixtureId');
        const x = parseInt(cell.dataset.x);
        const y = parseInt(cell.dataset.y);
        const targetId = this.getFixtureAtPosition(x, y);
        
        if (targetId && targetId !== draggedId) {
          // Swap (ou remplacement si depuis la liste)
          this.swapFixtures(draggedId, targetId);
        } else if (!targetId) {
          // Déplacement simple ou ajout depuis la liste
          this.setFixturePosition(draggedId, x, y);
        }
        
        this.save();
        this.renderGrid();
      };
      
      // Clic droit pour supprimer une fixture de la grille (mode EDIT uniquement)
      cell.oncontextmenu = (e) => {
        if (store.mode !== 'EDIT') return true; // Laisser le menu par défaut en mode LIVE
        
        const fixtureId = this.getFixtureAtPosition(
          parseInt(cell.dataset.x),
          parseInt(cell.dataset.y)
        );
        
        if (fixtureId) {
          e.preventDefault(); // Bloquer le menu contextuel
          this.removeFixturePosition(fixtureId);
        }
      };
    });
  }

  // Mettre à jour uniquement les couleurs (optimisé pour temps réel)
  updateFixtureColors() {
    if (store.monitor2d.mode === 'off') return;
    
    // Sélectionner la grille active selon le mode
    const gridId = store.monitor2d.mode === 'split' ? 'monitor2d-grid-split' : 'monitor2d-grid-float';
    const gridElement = document.getElementById(gridId);
    
    if (!gridElement) {
      debug.verbose('⚠️ Grid element not found for updateFixtureColors:', gridId);
      return;
    }
    
    Object.keys(store.monitor2d.fixturePositions).forEach(fixtureId => {
      const color = this.getFixtureColor(fixtureId);
      // Chercher uniquement dans la grille active pour éviter les conflits
      const element = gridElement.querySelector(`.monitor2d-fixture[data-fixture-id="${fixtureId}"]`);
      
      if (element && color) {
        element.style.backgroundColor = color;
      } else if (!element) {
        debug.verbose(`⚠️ Fixture element not found for update: ${fixtureId} in grid ${gridId}`);
      }
    });
  }

  // Démarrer les mises à jour temps réel
  startRealtimeUpdates() {
    if (this.updateInterval) return;
    
    this.updateInterval = setInterval(() => {
      if (store.monitor2d.mode !== 'off') {
        this.updateFixtureColors();
      }
    }, 50); // 20 FPS
    
    debug.info('▶️ Monitor 2D realtime updates started');
  }

  // Arrêter les mises à jour temps réel
  stopRealtimeUpdates() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
      debug.info('⏸️ Monitor 2D realtime updates stopped');
    }
  }

  // Activer/désactiver le streaming côté serveur
  setStreamEnabled(enabled) {
    if (this.api.ws && this.api.ws.readyState === WebSocket.OPEN) {
      this.api.ws.send(JSON.stringify({
        type: 'monitor2d_stream',
        enabled: enabled,
        frequency: this.streamFrequency
      }));
      debug.info(`📡 Monitor 2D stream ${enabled ? 'enabled' : 'disabled'} at ${this.streamFrequency} Hz`);
    }
  }

  // Définir la fréquence du streaming
  setStreamFrequency(frequency) {
    this.streamFrequency = Math.max(1, Math.min(25, frequency));
    // Si le streaming est actif, mettre à jour la fréquence côté serveur
    if (store.monitor2d.mode !== 'off') {
      this.setStreamEnabled(true);
    }
    debug.info(`📡 Monitor 2D stream frequency set to ${this.streamFrequency} Hz`);
  }

  // Ouvrir le modal de configuration
  openSettings() {
    const modal = document.getElementById('monitor2d-settings-modal');
    if (modal) {
      modal.style.display = 'flex';
      
      // Pré-remplir les valeurs
      document.getElementById('monitor2d-grid-width').value = store.monitor2d.gridWidth;
      document.getElementById('monitor2d-grid-height').value = store.monitor2d.gridHeight;
      
      // Pré-remplir la fréquence
      const frequencyInput = document.getElementById('monitor2d-stream-frequency');
      const frequencyValue = document.getElementById('monitor2d-frequency-value');
      if (frequencyInput && frequencyValue) {
        frequencyInput.value = this.streamFrequency;
        frequencyValue.textContent = this.streamFrequency;
      }
      
      this.renderFixturesVisibilityList();
      this.renderDimmerColorSettings();
    }
  }
  
  // Rendre la liste des fixtures avec cases à cocher (pour la modal de configuration)
  renderFixturesVisibilityList() {
    const container = document.getElementById('monitor2d-fixtures-list');
    if (!container) return;
    
    // Initialiser visibleFixtures si nécessaire
    if (!store.monitor2d.visibleFixtures) {
      store.monitor2d.visibleFixtures = {};
    }
    
    // Filtrer les fixtures (exclure virtualDimmer)
    const fixtures = store.setup.fixtures.filter(f => f.type !== 'virtualDimmer');
    
    if (fixtures.length === 0) {
      container.innerHTML = '<p style="color: #888; text-align: center; padding: 10px;">Aucune fixture disponible</p>';
      return;
    }
    
    let html = '';
    fixtures.forEach(fixture => {
      // Par défaut, visible si non défini
      const isVisible = store.monitor2d.visibleFixtures[fixture.id] !== false;
      html += `
        <div class="monitor2d-fixture-item" style="display: flex; align-items: center; padding: 8px; border-bottom: 1px solid #222;">
          <input type="checkbox" 
                 id="monitor2d-fixture-${fixture.id}" 
                 ${isVisible ? 'checked' : ''}
                 onchange="dmxApp.monitor2dManager.toggleFixtureVisibility('${fixture.id}', this.checked)"
                 style="margin-right: 10px; cursor: pointer;">
          <label for="monitor2d-fixture-${fixture.id}" style="flex: 1; cursor: pointer; color: #e5e7eb;">
            <strong>${fixture.name}</strong> <span style="color: #888; font-size: 12px;">(${fixture.type})</span>
          </label>
        </div>
      `;
    });
    
    container.innerHTML = html;
  }
  
  // Toggle la visibilité d'une fixture
  toggleFixtureVisibility(fixtureId, visible) {
    if (!store.monitor2d.visibleFixtures) {
      store.monitor2d.visibleFixtures = {};
    }
    store.monitor2d.visibleFixtures[fixtureId] = visible;
    this.renderGrid(); // Mettre à jour l'affichage immédiatement
  }

  // Fermer le modal de configuration
  closeSettings() {
    const modal = document.getElementById('monitor2d-settings-modal');
    if (modal) {
      modal.style.display = 'none';
    }
  }

  // Repositionner toutes les fixtures hors limites à l'intérieur de la grille
  clampAllFixturePositions() {
    const maxX = store.monitor2d.gridWidth - 1;
    const maxY = store.monitor2d.gridHeight - 1;
    let corrected = 0;
    
    // Collecter les positions occupées pour éviter les collisions
    const occupiedPositions = new Set();
    const fixturesToReposition = [];
    
    // Premier passage : identifier les fixtures valides et celles à repositionner
    Object.entries(store.monitor2d.fixturePositions).forEach(([fixtureId, pos]) => {
      if (pos.x <= maxX && pos.y <= maxY) {
        // Position valide, marquer comme occupée
        occupiedPositions.add(`${pos.x},${pos.y}`);
      } else {
        // Position hors limites, à repositionner
        fixturesToReposition.push(fixtureId);
      }
    });
    
    // Deuxième passage : repositionner les fixtures hors limites
    fixturesToReposition.forEach(fixtureId => {
      const oldPos = store.monitor2d.fixturePositions[fixtureId];
      
      // Trouver une position libre dans la grille
      let newX = Math.min(oldPos.x, maxX);
      let newY = Math.min(oldPos.y, maxY);
      
      // Si la position est déjà occupée, chercher une autre position libre
      if (occupiedPositions.has(`${newX},${newY}`)) {
        let found = false;
        for (let y = 0; y <= maxY && !found; y++) {
          for (let x = 0; x <= maxX && !found; x++) {
            if (!occupiedPositions.has(`${x},${y}`)) {
              newX = x;
              newY = y;
              found = true;
            }
          }
        }
      }
      
      console.log(`Fixture ${fixtureId} repositionnée: (${oldPos.x}, ${oldPos.y}) → (${newX}, ${newY})`);
      store.monitor2d.fixturePositions[fixtureId] = { x: newX, y: newY };
      occupiedPositions.add(`${newX},${newY}`);
      corrected++;
    });
    
    if (corrected > 0) {
      console.log(`${corrected} fixture(s) repositionnée(s) dans les limites de la grille`);
    }
    
    return corrected;
  }

  // Appliquer les paramètres de configuration
  applySettings() {
    const width = parseInt(document.getElementById('monitor2d-grid-width').value);
    const height = parseInt(document.getElementById('monitor2d-grid-height').value);
    
    if (width >= 4 && width <= 32 && height >= 4 && height <= 32) {
      store.monitor2d.gridWidth = width;
      store.monitor2d.gridHeight = height;
      
      // Repositionner les fixtures hors limites après le redimensionnement
      this.clampAllFixturePositions();
      
      // Sauvegarder les visibilités des fixtures
      const checkboxes = document.querySelectorAll('#monitor2d-fixtures-list input[type="checkbox"]');
      checkboxes.forEach(checkbox => {
        const fixtureId = checkbox.id.replace('monitor2d-fixture-', '');
        if (!store.monitor2d.visibleFixtures) {
          store.monitor2d.visibleFixtures = {};
        }
        store.monitor2d.visibleFixtures[fixtureId] = checkbox.checked;
      });
      
      this.save();
      this.renderGrid();
      this.closeSettings();
      
      debug.info(`✅ Grid size updated: ${width}x${height}`);
    } else {
      alert('Dimensions invalides. Utilisez des valeurs entre 4 et 32.');
    }
  }

  // Rendre les paramètres de couleur des dimmers
  renderDimmerColorSettings() {
    const container = document.getElementById('dimmer-colors-list');
    if (!container) return;
    
    let html = '';
    
    // Trouver tous les dimmers
    const dimmers = store.setup.fixtures.filter(f => {
      const typeDef = store.fixtureTypes.find(t => t.name === f.type);
      return typeDef && typeDef.channels.length === 1 && f.type !== 'virtualDimmer';
    });
    
    if (dimmers.length === 0) {
      html = '<p style="color: #888; text-align: center; padding: 20px;">Aucun dimmer trouvé</p>';
    } else {
      dimmers.forEach(dimmer => {
        const currentColor = store.monitor2d.dimmerColors[dimmer.id] || '#ffffff';
        html += `
          <div class="dimmer-color-item">
            <span class="dimmer-name">${dimmer.name}</span>
            <input type="color" 
                   value="${currentColor}" 
                   onchange="dmxApp.monitor2dManager.setDimmerColor('${dimmer.id}', this.value)">
          </div>
        `;
      });
    }
    
    container.innerHTML = html;
  }

  // Réinitialiser toutes les positions
  resetPositions() {
    if (confirm('Réinitialiser toutes les positions des fixtures ?')) {
      store.monitor2d.fixturePositions = {};
      this.save();
      this.renderGrid();
      debug.info('🔄 Positions réinitialisées');
    }
  }

  // Placer automatiquement les fixtures non positionnées
  autoPlace() {
    const unplaced = store.setup.fixtures.filter(f => {
      return f.type !== 'virtualDimmer' && !store.monitor2d.fixturePositions[f.id];
    });
    
    if (unplaced.length === 0) {
      alert('Toutes les fixtures sont déjà placées !');
      return;
    }
    
    let placed = 0;
    
    // Parcourir la grille et placer les fixtures
    outerLoop:
    for (let y = 0; y < store.monitor2d.gridHeight; y++) {
      for (let x = 0; x < store.monitor2d.gridWidth; x++) {
        if (!this.getFixtureAtPosition(x, y) && placed < unplaced.length) {
          this.setFixturePosition(unplaced[placed].id, x, y);
          placed++;
          
          if (placed >= unplaced.length) {
            break outerLoop;
          }
        }
      }
    }
    
    this.save();
    this.renderGrid();
    
    debug.info(`✅ ${placed} fixtures placées automatiquement`);
    alert(`${placed} fixture(s) placée(s) automatiquement sur ${unplaced.length}`);
  }

  // S'assurer que la fenêtre float est visible dans les limites de l'écran
  ensureFloatVisible(container) {
    // Obtenir les dimensions actuelles
    const rect = container.getBoundingClientRect();
    const containerWidth = rect.width;
    const containerHeight = rect.height;
    
    // Obtenir les dimensions de la fenêtre
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    
    // Obtenir la position actuelle
    let currentX = parseInt(container.style.left) || 0;
    let currentY = parseInt(container.style.top) || 0;
    
    // Vérifier et corriger la position
    let newX = currentX;
    let newY = currentY;
    let corrected = false;
    
    // Minimum de 50px visibles pour pouvoir attraper la fenêtre
    const minVisibleWidth = Math.min(50, containerWidth / 2);
    const minVisibleHeight = Math.min(50, containerHeight / 2);
    
    // Corriger X (horizontal)
    if (currentX + containerWidth < minVisibleWidth) {
      // Trop à gauche, ramener à gauche avec marge minimale visible
      newX = minVisibleWidth - containerWidth;
      corrected = true;
    } else if (currentX > viewportWidth - minVisibleWidth) {
      // Trop à droite, ramener à droite avec marge minimale visible
      newX = viewportWidth - minVisibleWidth;
      corrected = true;
    }
    
    // Corriger Y (vertical)
    if (currentY + containerHeight < minVisibleHeight) {
      // Trop en haut, ramener en haut avec marge minimale visible
      newY = minVisibleHeight - containerHeight;
      corrected = true;
    } else if (currentY > viewportHeight - minVisibleHeight) {
      // Trop en bas, ramener en bas avec marge minimale visible
      newY = viewportHeight - minVisibleHeight;
      corrected = true;
    }
    
    // Appliquer les corrections si nécessaire
    if (corrected) {
      container.style.left = `${newX}px`;
      container.style.top = `${newY}px`;
      
      // Sauvegarder la nouvelle position
      store.monitor2d.floatPosition = { x: newX, y: newY };
      this.save().catch(() => {});
      
      debug.info(`📍 Position du monitor 2D float corrigée pour rester visible (${newX}, ${newY})`);
    }
  }

  // Rendre la fenêtre FLOAT draggable et redimensionnable
  makeFloatDraggable() {
    const container = document.getElementById('monitor2d-float');
    if (!container) {
      debug.verbose('⚠️ Container monitor2d-float not found');
      return;
    }
    
    const manager = this; // Référence à l'instance pour les callbacks
    
    // Restaurer la position et la taille sauvegardées
    if (store.monitor2d.floatPosition) {
      container.style.left = `${store.monitor2d.floatPosition.x}px`;
      container.style.top = `${store.monitor2d.floatPosition.y}px`;
      container.style.right = 'auto'; // Désactiver right si on utilise left
    } else {
      // Position par défaut si aucune position sauvegardée
      container.style.left = '100px';
      container.style.top = '100px';
      container.style.right = 'auto';
    }
    if (store.monitor2d.floatSize) {
      container.style.width = `${store.monitor2d.floatSize.width}px`;
      container.style.height = `${store.monitor2d.floatSize.height}px`;
    }
    
    // Vérifier que la fenêtre est bien visible dans les limites de l'écran
    this.ensureFloatVisible(container);
    
    const header = container.querySelector('.monitor2d-header.draggable');
    if (!header) {
      debug.verbose('⚠️ Header draggable not found in monitor2d-float');
      return;
    }
    
    // Système de drag pour le header (souris + tactile)
    let dragStartX = 0, dragStartY = 0, initialX = 0, initialY = 0;
    let isDragging = false;
    
    // Helper pour obtenir les coordonnées (souris ou tactile)
    function getEventCoords(e) {
      if (e.touches && e.touches.length > 0) {
        return { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
      return { x: e.clientX, y: e.clientY };
    }
    
    function startDrag(e) {
      // Ne pas drag si on clique sur un bouton
      if (e.target.tagName === 'BUTTON') return;
      
      e.preventDefault();
      const coords = getEventCoords(e);
      dragStartX = coords.x;
      dragStartY = coords.y;
      initialX = container.offsetLeft;
      initialY = container.offsetTop;
      isDragging = true;
      
      document.addEventListener('mouseup', closeDrag);
      document.addEventListener('mousemove', handleDrag);
      document.addEventListener('touchend', closeDrag);
      document.addEventListener('touchmove', handleDrag);
      header.style.cursor = 'grabbing';
      header.style.touchAction = 'none';
    }
    
    function handleDrag(e) {
      if (!isDragging) return;
      e.preventDefault();
      const coords = getEventCoords(e);
      const deltaX = coords.x - dragStartX;
      const deltaY = coords.y - dragStartY;
      
      let newX = initialX + deltaX;
      let newY = initialY + deltaY;
      
      // Limiter aux bords de l'écran
      const maxX = window.innerWidth - container.offsetWidth;
      const maxY = window.innerHeight - container.offsetHeight;
      newX = Math.max(0, Math.min(newX, maxX));
      newY = Math.max(0, Math.min(newY, maxY));
      
      container.style.left = `${newX}px`;
      container.style.top = `${newY}px`;
      container.style.right = 'auto'; // S'assurer que right est désactivé
    }
    
    function closeDrag() {
      if (!isDragging) return;
      isDragging = false;
      document.removeEventListener('mouseup', closeDrag);
      document.removeEventListener('mousemove', handleDrag);
      document.removeEventListener('touchend', closeDrag);
      document.removeEventListener('touchmove', handleDrag);
      if (header) {
        header.style.cursor = 'move';
        header.style.touchAction = '';
      }
      
      // Sauvegarder la position
      store.monitor2d.floatPosition = {
        x: container.offsetLeft,
        y: container.offsetTop
      };
      manager.save().catch(() => {});
    }
    
    // Ajouter les listeners pour souris et tactile
    header.addEventListener('mousedown', startDrag);
    header.addEventListener('touchstart', startDrag, { passive: false });
    
    // Créer le handle de déplacement (toujours visible, même en mode LIVE)
    let dragHandle = container.querySelector('.monitor2d-drag-handle');
    if (!dragHandle) {
      dragHandle = document.createElement('div');
      dragHandle.className = 'monitor2d-drag-handle';
      container.appendChild(dragHandle);
    }
    
    // Système de drag pour le handle (fonctionne même quand le header est masqué) - souris + tactile
    let dragHandleStartX = 0, dragHandleStartY = 0, dragHandleInitialX = 0, dragHandleInitialY = 0;
    let isDraggingHandle = false;
    
    function startDragHandle(e) {
      e.preventDefault();
      e.stopPropagation();
      const coords = getEventCoords(e);
      dragHandleStartX = coords.x;
      dragHandleStartY = coords.y;
      dragHandleInitialX = container.offsetLeft;
      dragHandleInitialY = container.offsetTop;
      isDraggingHandle = true;
      
      document.addEventListener('mouseup', closeDragHandle);
      document.addEventListener('mousemove', handleDragHandle);
      document.addEventListener('touchend', closeDragHandle);
      document.addEventListener('touchmove', handleDragHandle);
      dragHandle.style.cursor = 'grabbing';
      dragHandle.style.touchAction = 'none';
    }
    
    function handleDragHandle(e) {
      if (!isDraggingHandle) return;
      e.preventDefault();
      const coords = getEventCoords(e);
      const deltaX = coords.x - dragHandleStartX;
      const deltaY = coords.y - dragHandleStartY;
      
      let newX = dragHandleInitialX + deltaX;
      let newY = dragHandleInitialY + deltaY;
      
      // Limiter aux bords de l'écran
      const maxX = window.innerWidth - container.offsetWidth;
      const maxY = window.innerHeight - container.offsetHeight;
      newX = Math.max(0, Math.min(newX, maxX));
      newY = Math.max(0, Math.min(newY, maxY));
      
      container.style.left = `${newX}px`;
      container.style.top = `${newY}px`;
      container.style.right = 'auto';
    }
    
    function closeDragHandle() {
      if (!isDraggingHandle) return;
      isDraggingHandle = false;
      document.removeEventListener('mouseup', closeDragHandle);
      document.removeEventListener('mousemove', handleDragHandle);
      document.removeEventListener('touchend', closeDragHandle);
      document.removeEventListener('touchmove', handleDragHandle);
      if (dragHandle) {
        dragHandle.style.cursor = 'move';
        dragHandle.style.touchAction = '';
      }
      
      // Sauvegarder la position
      store.monitor2d.floatPosition = {
        x: container.offsetLeft,
        y: container.offsetTop
      };
      manager.save().catch(() => {});
    }
    
    // Ajouter les listeners pour souris et tactile
    dragHandle.addEventListener('mousedown', startDragHandle);
    dragHandle.addEventListener('touchstart', startDragHandle, { passive: false });
    
    // Créer le handle de redimensionnement si il n'existe pas
    let resizeHandle = container.querySelector('.monitor2d-resize-handle');
    if (!resizeHandle) {
      resizeHandle = document.createElement('div');
      resizeHandle.className = 'monitor2d-resize-handle';
      resizeHandle.innerHTML = '↘';
      container.appendChild(resizeHandle);
    }
    
    // Système de redimensionnement (souris + tactile)
    let resizeStartX = 0, resizeStartY = 0, initialWidth = 0, initialHeight = 0;
    let isResizing = false;
    
    function startResize(e) {
      e.preventDefault();
      e.stopPropagation();
      const coords = getEventCoords(e);
      resizeStartX = coords.x;
      resizeStartY = coords.y;
      initialWidth = container.offsetWidth;
      initialHeight = container.offsetHeight;
      isResizing = true;
      
      document.addEventListener('mouseup', closeResize);
      document.addEventListener('mousemove', handleResize);
      document.addEventListener('touchend', closeResize);
      document.addEventListener('touchmove', handleResize);
      resizeHandle.style.cursor = 'nwse-resize';
      resizeHandle.style.touchAction = 'none';
    }
    
    function handleResize(e) {
      if (!isResizing) return;
      e.preventDefault();
      const coords = getEventCoords(e);
      const deltaX = coords.x - resizeStartX;
      const deltaY = coords.y - resizeStartY;
      
      // Calculer le ratio de la GRILLE (pas de la fenêtre)
      // Le ratio doit correspondre aux proportions de la grille en nombre de cellules
      const header = container.querySelector('.monitor2d-header');
      const headerHeight = header && header.offsetHeight > 0 ? header.offsetHeight : 0;
      const gridRatio = store.monitor2d.gridWidth / store.monitor2d.gridHeight;
      
      // Calculer la nouvelle taille en gardant le ratio de la grille
      let newWidth = initialWidth + deltaX;
      let newHeight = initialHeight + deltaY;
      
      // Ajuster pour maintenir le ratio de la grille
      // La partie "contenu" (sans header, padding, bordures) doit avoir le ratio de la grille
      const contentHeightWithoutHeader = newHeight - headerHeight - (manager.gridPadding * 2) - (manager.containerBorder * 2);
      const contentWidth = newWidth - (manager.gridPadding * 2) - (manager.containerBorder * 2);
      
      // Utiliser le delta le plus grand pour déterminer l'échelle
      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        // On redimensionne basé sur la largeur
        const targetContentHeight = contentWidth / gridRatio;
        newHeight = targetContentHeight + headerHeight + (manager.gridPadding * 2) + (manager.containerBorder * 2);
      } else {
        // On redimensionne basé sur la hauteur
        const targetContentWidth = contentHeightWithoutHeader * gridRatio;
        newWidth = targetContentWidth + (manager.gridPadding * 2) + (manager.containerBorder * 2);
      }
      
      // Taille minimale
      const minWidth = 200;
      const minHeight = 150;
      if (newWidth < minWidth) {
        newWidth = minWidth;
        const targetContentHeight = (newWidth - (manager.gridPadding * 2) - (manager.containerBorder * 2)) / gridRatio;
        newHeight = targetContentHeight + headerHeight + (manager.gridPadding * 2) + (manager.containerBorder * 2);
      }
      if (newHeight < minHeight) {
        newHeight = minHeight;
        const contentH = newHeight - headerHeight - (manager.gridPadding * 2) - (manager.containerBorder * 2);
        const targetContentWidth = contentH * gridRatio;
        newWidth = targetContentWidth + (manager.gridPadding * 2) + (manager.containerBorder * 2);
      }
      
      // Limiter à la taille de l'écran
      const maxWidth = window.innerWidth - container.offsetLeft;
      const maxHeight = window.innerHeight - container.offsetTop;
      if (newWidth > maxWidth) {
        newWidth = maxWidth;
        const targetContentHeight = (newWidth - (manager.gridPadding * 2) - (manager.containerBorder * 2)) / gridRatio;
        newHeight = targetContentHeight + headerHeight + (manager.gridPadding * 2) + (manager.containerBorder * 2);
      }
      if (newHeight > maxHeight) {
        newHeight = maxHeight;
        const contentH = newHeight - headerHeight - (manager.gridPadding * 2) - (manager.containerBorder * 2);
        const targetContentWidth = contentH * gridRatio;
        newWidth = targetContentWidth + (manager.gridPadding * 2) + (manager.containerBorder * 2);
      }
      
      // Appliquer directement la nouvelle taille au conteneur
      container.style.width = `${newWidth}px`;
      container.style.height = `${newHeight}px`;
      
      // Re-rendre la grille qui adaptera les cellules à la nouvelle taille
      manager.renderGrid();
    }
    
    function closeResize() {
      if (!isResizing) return;
      isResizing = false;
      document.removeEventListener('mouseup', closeResize);
      document.removeEventListener('mousemove', handleResize);
      document.removeEventListener('touchend', closeResize);
      document.removeEventListener('touchmove', handleResize);
      if (resizeHandle) {
        resizeHandle.style.cursor = 'nwse-resize';
        resizeHandle.style.touchAction = '';
      }
      
      // Sauvegarder la taille de la fenêtre
      store.monitor2d.floatSize = {
        width: container.offsetWidth,
        height: container.offsetHeight
      };
      manager.save().catch(() => {});
    }
    
    // Ajouter les listeners pour souris et tactile
    resizeHandle.addEventListener('mousedown', startResize);
    resizeHandle.addEventListener('touchstart', startResize, { passive: false });
    
    // S'assurer que le header a le bon curseur au survol
    header.style.cursor = 'move';
    header.title = 'Déplacer la fenêtre';
    
    debug.verbose('✅ Float window drag/resize initialized');
  }
}

