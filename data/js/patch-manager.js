// Gestionnaire du Patch DMX - Réorganisation visuelle des fixtures

import { store } from './store.js';

export class PatchManager {
  constructor(api) {
    this.api = api;
    this.tempFixtures = [];
    this.isDirty = false;
    this.draggedFixture = null;
    this.draggedElement = null;
    this.draggedFixtureType = null;
    this.currentView = 'matrix';
    this.listSelection = new Set();
    this.matrixSelection = new Set(); // Pour la sélection dans la vue Matrix
    this.listSort = { key: 'name', asc: true };
    this.listDragActive = false;
    this.listDragValue = null;
    this.boundOnListMouseUp = this.onListMouseUp.bind(this);
    this.listMouseUpBound = false;
  }
  
  // Initialiser la vue Patch
  init() {
    // Copier les fixtures actuelles
    this.tempFixtures = JSON.parse(JSON.stringify(store.setup.fixtures));
    this.isDirty = false;
    this.listSelection.clear();
    this.showFixtureInfo(null);
    this.updateApplyButtonState();
    this.setView(this.currentView || 'matrix', { force: true });
    this.renderAvailableFixtures();
  }

  setView(view, { force = false } = {}) {
    if (this.currentView === view && !force) return;
    this.currentView = view;
    
    const matrixBtn = document.getElementById('patch-tab-matrix');
    const listBtn = document.getElementById('patch-tab-list');
    const lockedBtn = document.getElementById('patch-tab-locked');
    matrixBtn?.classList.toggle('active', view === 'matrix');
    listBtn?.classList.toggle('active', view === 'list');
    lockedBtn?.classList.toggle('active', view === 'locked');

    const gridContainer = document.getElementById('patch-grid-container');
    const listContainer = document.getElementById('patch-list-container');
    const lockedContainer = document.getElementById('patch-locked-container');
    gridContainer?.classList.toggle('active', view === 'matrix');
    listContainer?.classList.toggle('active', view === 'list');
    lockedContainer?.classList.toggle('active', view === 'locked');
    
    // Set data attribute for CSS targeting
    const patchView = document.getElementById('patch-view');
    if (patchView) {
      patchView.setAttribute('data-patch-view', view);
    }

    if (view === 'matrix' && this.listMouseUpBound) {
      document.removeEventListener('mouseup', this.boundOnListMouseUp);
      this.listMouseUpBound = false;
    }

    if (view === 'matrix') {
      this.renderPatchGrid();
    } else if (view === 'list') {
      this.renderListView();
    } else if (view === 'locked') {
      this.renderLockedChannelsView();
    }
  }
  
  // Générer la grille de patch 24x22 (512 adresses)
  renderPatchGrid() {
    const container = document.getElementById('patch-grid-container');
    if (!container) return;
    
    container.innerHTML = '';
    
    // Créer la grille
    const grid = document.createElement('div');
    grid.className = 'patch-grid';
    
    // En-tête avec numéros de colonnes
    const header = document.createElement('div');
    header.className = 'patch-grid-header';
    for (let col = 1; col <= 24; col++) {
      const headerCell = document.createElement('div');
      headerCell.className = 'patch-header-cell';
      headerCell.textContent = col;
      header.appendChild(headerCell);
    }
    grid.appendChild(header);
    
    // Créer les 512 cellules
    for (let addr = 1; addr <= 512; addr++) {
      const cell = document.createElement('div');
      cell.className = 'patch-cell';
      cell.dataset.address = addr;
      cell.textContent = addr;
      
      // Gestion du drop
      cell.addEventListener('dragover', (e) => this.onDragOver(addr, e));
      cell.addEventListener('drop', (e) => this.onDrop(addr, e));
      cell.addEventListener('dragleave', (e) => this.onDragLeave(e));
      
      grid.appendChild(cell);
    }
    
    container.appendChild(grid);
    
    // Rendre les fixtures par-dessus
    this.renderFixtures();
  }

  renderAvailableFixtures() {
    const container = document.getElementById('patch-available-fixtures');
    if (!container) return;

    container.innerHTML = '';

    const addItem = (typeName, channelCount) => {
      const item = this.createFixtureTypeItem(typeName, channelCount);
      container.appendChild(item);
    };

    addItem('virtualDimmer', 1);

    for (const fixtureType of store.fixtureTypes) {
      // Utiliser typeId (nom du fichier en minuscules) si disponible, sinon name
      const typeName = fixtureType.typeId || fixtureType.name.toLowerCase();
      addItem(typeName, fixtureType.channelCount);
    }
  }

  createFixtureTypeItem(typeName, channelCount) {
    const item = document.createElement('div');
    item.className = 'patch-fixture-type-item';
    item.draggable = true;
    item.dataset.typeName = typeName;
    item.dataset.channelCount = channelCount;
    const displayName = typeName === 'virtualDimmer' ? 'Virtual Dimmer' : typeName;
    item.innerHTML = `
      <div class="patch-fixture-type-name">${displayName}</div>
      <div class="patch-fixture-type-channels">${channelCount} canal${channelCount > 1 ? 'x' : ''}</div>
    `;

    item.addEventListener('dragstart', (event) => this.startDragFromList(typeName, channelCount, event));
    item.addEventListener('dragend', () => this.endDragFromList());
    return item;
  }

  startDragFromList(typeName, channelCount, event) {
    this.draggedFixtureType = { typeName, channelCount };
    this.draggedElement = event.target.closest('.patch-fixture-type-item');
    this.currentDragAddress = null;
    
    if (this.draggedElement) {
      this.draggedElement.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'copy';
      event.dataTransfer.setData('text/plain', JSON.stringify({ typeName, channelCount }));
      
      // Créer l'indicateur de canal survolé
      this.createDragChannelIndicator();
    }
  }

  endDragFromList() {
    if (this.draggedElement) {
      this.draggedElement.classList.remove('dragging');
    }
    this.removeDragChannelIndicator();
    this.currentDragAddress = null;
    this.draggedFixtureType = null;
    this.draggedElement = null;
  }

  renderListView() {
    const container = document.getElementById('patch-list-container');
    if (!container) return;

    const fixtures = this.tempFixtures.filter(fx => this.shouldRenderFixture(fx));
    this.sortFixturesForList(fixtures);

    const collisions = this.checkCollisions();
    const conflictIds = new Set();
    collisions.forEach(col => {
      if (col.fixtureId) conflictIds.add(String(col.fixtureId));
      if (col.fixtureId1) conflictIds.add(String(col.fixtureId1));
      if (col.fixtureId2) conflictIds.add(String(col.fixtureId2));
    });

    const rows = fixtures.map(fx => {
      const idStr = String(fx.id);
      const isSelected = this.listSelection.has(idStr);
      // Les virtual dimmers n'ont pas d'adresse DMX (startAddress=0, channelCount=0) - c'est normal
      const isVirtualDimmer = fx.type === 'virtualDimmer';
      const isInvalid = !isVirtualDimmer && (isNaN(parseInt(fx.startAddress, 10)) || fx.startAddress < 1 || fx.startAddress > 512 || (fx.startAddress + fx.channelCount - 1) > 512);
      const hasConflict = isInvalid || conflictIds.has(idStr);
      const displayAddr = isVirtualDimmer ? '—' : (fx.startAddress > 0 ? fx.startAddress : '');
      return `
        <tr data-fixture-id="${fx.id}" class="${isSelected ? 'selected' : ''} ${hasConflict ? 'conflict' : ''}">
          <td class="patch-select-cell${isSelected ? ' selected' : ''}" data-fixture-id="${fx.id}"></td>
          <td>
            <input type="text" class="patch-name-input" value="${fx.name || ''}" data-fixture-id="${fx.id}" placeholder="(Sans nom)" style="width: 100%; padding: 4px 8px; border: 1px solid #2f2f2f; background: #0f0f0f; color: #f8fafc; border-radius: 4px;">
          </td>
          <td>${fx.type || ''}</td>
          <td>
            <div class="patch-address-controls">
              <input type="text" inputmode="numeric" min="1" max="512" value="${displayAddr}" data-fixture-id="${fx.id}" class="patch-address-input${isInvalid ? ' invalid' : ''}">
              <div class="patch-address-buttons">
                <button type="button" class="patch-address-btn patch-address-btn-up" data-fixture-id="${fx.id}" title="Incrémenter (maintenir pour accélérer)">▲</button>
                <button type="button" class="patch-address-btn patch-address-btn-down" data-fixture-id="${fx.id}" title="Décrémenter (maintenir pour accélérer)">▼</button>
              </div>
            </div>
          </td>
          <td>${fx.channelCount}</td>
        </tr>`;
    }).join('');

    container.innerHTML = `
      <table class="patch-list-table">
        <thead>
          <tr>
            <th style="width:44px;">
              <div class="patch-list-header-buttons">
                <button type="button" class="patch-list-icon-button" data-action="select-all" title="Tout sélectionner">✔</button>
                <button type="button" class="patch-list-icon-button" data-action="unselect-all" title="Tout désélectionner">✖</button>
              </div>
            </th>
            <th class="sortable" data-sort="name">Nom</th>
            <th class="sortable" data-sort="type">Type</th>
            <th class="sortable" data-sort="address">Adresse DMX</th>
            <th class="sortable" data-sort="channels">Canaux</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    `;

    container.querySelector('[data-action="select-all"]')?.addEventListener('click', () => {
      this.tempFixtures.forEach(fx => this.listSelection.add(String(fx.id)));
      this.renderListView();
    });
    container.querySelector('[data-action="unselect-all"]')?.addEventListener('click', () => {
      this.listSelection.clear();
      this.renderListView();
    });

    container.querySelectorAll('th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (this.listSort.key === key) {
          this.listSort.asc = !this.listSort.asc;
        } else {
          this.listSort = { key, asc: true };
        }
        this.renderListView();
      });
    });

    container.querySelectorAll('.patch-select-cell').forEach(cell => {
      const fixtureId = String(cell.dataset.fixtureId);
      cell.addEventListener('mousedown', (event) => this.onSelectCellMouseDown(event, fixtureId));
      cell.addEventListener('mouseenter', () => this.onSelectCellMouseEnter(fixtureId));
    });

    if (!this.listMouseUpBound) {
      document.addEventListener('mouseup', this.boundOnListMouseUp);
      this.listMouseUpBound = true;
    }

    container.querySelectorAll('.patch-address-input').forEach((input, index) => {
      const fixtureId = String(input.dataset.fixtureId);
      input.addEventListener('focus', () => input.select());
      input.addEventListener('input', (event) => this.onAddressInput(event, fixtureId));
      input.addEventListener('change', (event) => this.onAddressInput(event, fixtureId));
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Tab' && !event.shiftKey) {
          event.preventDefault();
          // Trouver le champ adresse de la ligne suivante
          const allAddressInputs = Array.from(container.querySelectorAll('.patch-address-input'));
          const nextIndex = index + 1;
          if (nextIndex < allAddressInputs.length) {
            allAddressInputs[nextIndex].focus();
            allAddressInputs[nextIndex].select();
          }
        }
      });
    });

    // Gérer les champs de nom éditable
    container.querySelectorAll('.patch-name-input').forEach((input, index) => {
      const fixtureId = String(input.dataset.fixtureId);
      input.addEventListener('focus', () => input.select());
      input.addEventListener('blur', (event) => {
        const newName = event.target.value.trim();
        const fixture = this.tempFixtures.find(f => String(f.id) === fixtureId);
        if (fixture && newName !== fixture.name) {
          fixture.name = newName || '';
          this.isDirty = true;
          this.updateApplyButtonState();
          // Mettre à jour aussi la vue matrix si elle est active
          if (this.currentView === 'matrix') {
            this.renderFixtures();
          }
        }
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.target.blur(); // Déclencher le blur pour sauvegarder
        } else if (event.key === 'Tab' && !event.shiftKey) {
          event.preventDefault();
          // Trouver le champ nom de la ligne suivante
          const allNameInputs = Array.from(container.querySelectorAll('.patch-name-input'));
          const nextIndex = index + 1;
          if (nextIndex < allNameInputs.length) {
            allNameInputs[nextIndex].focus();
            allNameInputs[nextIndex].select();
          }
        }
      });
    });

    // Gérer les boutons flèches avec accélération au maintien
    container.querySelectorAll('.patch-address-btn-up').forEach(btn => {
      const fixtureId = String(btn.dataset.fixtureId);
      this.setupAddressButton(btn, fixtureId, 1);
    });
    container.querySelectorAll('.patch-address-btn-down').forEach(btn => {
      const fixtureId = String(btn.dataset.fixtureId);
      this.setupAddressButton(btn, fixtureId, -1);
    });

    container.querySelectorAll('tbody tr').forEach(row => {
      const fixtureId = String(row.dataset.fixtureId);
      const fixture = this.tempFixtures.find(f => String(f.id) === fixtureId);
      row.addEventListener('click', (event) => {
        if (event.target.closest('.patch-select-cell') || 
            event.target.classList.contains('patch-address-input') ||
            event.target.classList.contains('patch-name-input')) return;
        if (fixture) this.showFixtureInfo(fixture);
      });
    });

    this.refreshListConflicts();
  }

  shouldRenderFixture(fixture) {
    if (!fixture) return false;
    const type = String(fixture.type || '').toLowerCase();
    if (type.includes('virtual') && type.includes('dimmer')) {
      return false;
    }
    return true;
  }

  sortFixturesForList(list) {
    const { key, asc } = this.listSort;
    list.sort((a, b) => {
      let va;
      let vb;
      switch (key) {
        case 'type':
          va = (a.type || '').toLowerCase();
          vb = (b.type || '').toLowerCase();
          break;
        case 'address':
          va = parseInt(a.startAddress, 10);
          vb = parseInt(b.startAddress, 10);
          break;
        case 'channels':
          va = parseInt(a.channelCount, 10);
          vb = parseInt(b.channelCount, 10);
          break;
        default:
          va = (a.name || '').toLowerCase();
          vb = (b.name || '').toLowerCase();
      }
      if (isNaN(va)) va = (key === 'name' || key === 'type') ? '' : 0;
      if (isNaN(vb)) vb = (key === 'name' || key === 'type') ? '' : 0;
      if (va < vb) return asc ? -1 : 1;
      if (va > vb) return asc ? 1 : -1;
      return 0;
    });
  }

  onSelectCellMouseDown(event, fixtureId) {
    if (event.button !== 0) return;
    event.preventDefault();
    const id = String(fixtureId);
    const shouldSelect = !this.listSelection.has(id);
    this.listDragActive = true;
    this.listDragValue = shouldSelect;
    this.updateListSelection(id, shouldSelect);
    this.renderListView();
  }

  onSelectCellMouseEnter(fixtureId) {
    if (!this.listDragActive) return;
    const id = String(fixtureId);
    this.updateListSelection(id, this.listDragValue);
    const row = document.querySelector(`.patch-list-table tr[data-fixture-id="${id}"]`);
    if (row) {
      row.classList.toggle('selected', this.listSelection.has(id));
      const selectCell = row.querySelector('.patch-select-cell');
      selectCell?.classList.toggle('selected', this.listSelection.has(id));
    }
  }

  onListMouseUp() {
    this.listDragActive = false;
    this.listDragValue = null;
  }

  updateListSelection(fixtureId, select) {
    const idStr = String(fixtureId);
    if (select) this.listSelection.add(idStr);
    else this.listSelection.delete(idStr);
  }

  onAddressInput(event, fixtureId) {
    const input = event.target;
    const value = parseInt(input.value, 10);
    const fixture = this.tempFixtures.find(f => String(f.id) === String(fixtureId));
    if (!fixture) return;

    if (isNaN(value)) {
      input.classList.add('invalid');
      return;
    }

    input.classList.remove('invalid');
    this.applyAddressUpdate(fixtureId, value);
  }

  applyAddressUpdate(baseFixtureId, newAddress) {
    const baseFixture = this.tempFixtures.find(f => String(f.id) === String(baseFixtureId));
    if (!baseFixture) return;

    const clamped = Math.max(1, Math.min(512, newAddress));
    const previous = baseFixture.startAddress || 0;
    const delta = clamped - previous;

    const affectedIds = this.listSelection.has(String(baseFixtureId))
      ? Array.from(this.listSelection)
      : [String(baseFixtureId)];

    affectedIds.forEach(id => {
      const target = this.tempFixtures.find(f => String(f.id) === String(id));
      if (!target) return;
      const current = target.startAddress || 0;
      const nextValue = String(id) === String(baseFixtureId) ? clamped : current + delta;
      const clampedValue = Math.max(1, Math.min(512, nextValue));
      target.startAddress = clampedValue;
      const targetInput = document.querySelector(`.patch-address-input[data-fixture-id="${id}"]`);
      if (targetInput && targetInput !== document.activeElement) {
        targetInput.value = clampedValue;
      }
    });

    this.isDirty = true;
    this.updateApplyButtonState();
    this.refreshListConflicts();
  }

  refreshListConflicts() {
    const collisions = this.checkCollisions();
    const conflictIds = new Set();
    collisions.forEach(col => {
      if (col.fixtureId) conflictIds.add(String(col.fixtureId));
      if (col.fixtureId1) conflictIds.add(String(col.fixtureId1));
      if (col.fixtureId2) conflictIds.add(String(col.fixtureId2));
    });

    document.querySelectorAll('.patch-address-input').forEach(input => {
      const fixtureId = String(input.dataset.fixtureId);
      const row = input.closest('tr');
      const fixture = this.tempFixtures.find(f => String(f.id) === fixtureId);
      const startAddr = fixture?.startAddress || 0;
      // Les virtual dimmers n'ont pas d'adresse DMX - jamais invalides
      const isVirtualDimmer = fixture?.type === 'virtualDimmer';
      const invalid = !isVirtualDimmer && (
        !fixture ||
        startAddr < 1 ||
        startAddr > 512 ||
        (fixture.channelCount && startAddr + fixture.channelCount - 1 > 512)
      );
      input.classList.toggle('invalid', invalid);
      if (row) {
        row.classList.toggle('conflict', invalid || conflictIds.has(fixtureId));
      }
    });
  }

  setupAddressButton(button, fixtureId, direction) {
    // Constantes pour accélération (même logique que menu OLED)
    const HOLD_INITIAL_DELAY = 500;  // Délai avant première répétition (ms)
    const HOLD_REPEAT_SLOW = 200;    // Vitesse lente (ms entre répétitions)
    const HOLD_REPEAT_MEDIUM = 50;   // Vitesse moyenne (après 2s)
    const HOLD_REPEAT_FAST = 20;     // Vitesse rapide (après 4s)
    const HOLD_ACCEL_THRESHOLD_1 = 2000; // Seuil accélération niveau 1 (ms)
    const HOLD_ACCEL_THRESHOLD_2 = 4000; // Seuil accélération niveau 2 (ms)

    let holdStart = 0;
    let lastRepeat = 0;
    let repeatInterval = null;
    let isHeld = false;

    const applyChange = () => {
      // Déterminer les fixtures affectées : si la fixture est sélectionnée, utiliser toutes les sélectionnées
      const affectedIds = this.listSelection.has(String(fixtureId))
        ? Array.from(this.listSelection).map(id => String(id))
        : [String(fixtureId)];

      affectedIds.forEach(id => {
        const fixture = this.tempFixtures.find(f => String(f.id) === id);
        if (fixture) {
          const current = fixture.startAddress || 0;
          const newValue = Math.max(1, Math.min(512, current + direction));
          fixture.startAddress = newValue;
          const targetInput = document.querySelector(`.patch-address-input[data-fixture-id="${id}"]`);
          if (targetInput) {
            targetInput.value = newValue;
            targetInput.classList.remove('invalid');
          }
        }
      });

      this.isDirty = true;
      this.updateApplyButtonState();
      this.refreshListConflicts();
    };

    const handleDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      isHeld = true;
      holdStart = Date.now();
      lastRepeat = Date.now();
      applyChange(); // Premier changement immédiat

      const checkRepeat = () => {
        if (!isHeld) {
          clearInterval(repeatInterval);
          return;
        }

        const now = Date.now();
        const holdDuration = now - holdStart;

        if (holdDuration < HOLD_INITIAL_DELAY) {
          return; // Attendre le délai initial
        }

        let repeatDelay;
        if (holdDuration >= HOLD_ACCEL_THRESHOLD_2) {
          repeatDelay = HOLD_REPEAT_FAST;
        } else if (holdDuration >= HOLD_ACCEL_THRESHOLD_1) {
          repeatDelay = HOLD_REPEAT_MEDIUM;
        } else {
          repeatDelay = HOLD_REPEAT_SLOW;
        }

        if (now - lastRepeat >= repeatDelay) {
          lastRepeat = now;
          applyChange();
        }
      };

      repeatInterval = setInterval(checkRepeat, 20); // Vérifier toutes les 20ms
    };

    const handleUp = (e) => {
      e.preventDefault();
      e.stopPropagation();
      isHeld = false;
      holdStart = 0;
      lastRepeat = 0;
      if (repeatInterval) {
        clearInterval(repeatInterval);
        repeatInterval = null;
      }
    };

    button.addEventListener('mousedown', handleDown);
    button.addEventListener('mouseup', handleUp);
    button.addEventListener('mouseleave', handleUp); // Arrêter si on sort du bouton
    button.addEventListener('touchstart', handleDown, { passive: false });
    button.addEventListener('touchend', handleUp);
    button.addEventListener('touchcancel', handleUp);
  }

  updateApplyButtonState() {
    const applyBtn = document.getElementById('patch-apply-button');
    if (applyBtn) {
      // Le bouton doit toujours être actif pour permettre de fermer la fenêtre
      applyBtn.disabled = false;
    }
  }
  
  // Rendre les fixtures sur la grille
  renderFixtures() {
    const grid = document.querySelector('.patch-grid');
    if (!grid) return;
    
    // Retirer les anciens segments de fixtures
    document.querySelectorAll('.patch-fixture-segment').forEach(el => el.remove());
    
    for (const fixture of this.tempFixtures) {
      if (!this.shouldRenderFixture(fixture)) continue;
      this.renderFixture(fixture);
    }
  }
  
  // Rendre une fixture individuelle
  async renderFixture(fixture) {
    const grid = document.querySelector('.patch-grid');
    if (!grid) return;
    
    const startAddr = fixture.startAddress;
    const channelCount = fixture.channelCount;
    
    // Créer le segment de fixture
    const segment = document.createElement('div');
    segment.className = 'patch-fixture-segment';
    segment.dataset.fixtureId = fixture.id;
    segment.draggable = true;
    
    // Ajouter la classe 'selected' si la fixture est sélectionnée
    if (this.matrixSelection.has(String(fixture.id))) {
      segment.classList.add('selected');
    }
    
    // Générer le tooltip avec toutes les informations
    const endAddr = startAddr + channelCount - 1;
    const channelRange = channelCount === 1 ? `${startAddr}` : `${startAddr}-${endAddr}`;
    const tooltipText = `${fixture.name}\n` +
                       `Type: ${fixture.type}\n` +
                       `Canaux: ${channelRange}\n` +
                       `Nombre de canaux: ${channelCount}`;
    segment.title = tooltipText;
    
    // Événements drag
    segment.addEventListener('dragstart', (e) => this.startDrag(fixture.id, e));
    segment.addEventListener('dragend', (e) => this.endDrag(e));
    segment.addEventListener('contextmenu', (e) => this.showContextMenu(fixture.id, e));
    
    // Événement click/touch pour afficher les détails ET gérer la sélection
    segment.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey) {
        // Ctrl+clic : ajouter/retirer de la sélection
        const fixtureIdStr = String(fixture.id);
        if (this.matrixSelection.has(fixtureIdStr)) {
          this.matrixSelection.delete(fixtureIdStr);
        } else {
          this.matrixSelection.add(fixtureIdStr);
        }
        this.renderFixtures(); // Re-render pour afficher la sélection
      } else {
        // Clic simple : afficher les infos (et désélectionner tout)
        this.matrixSelection.clear();
        this.showFixtureInfo(fixture);
        this.renderFixtures();
      }
    });
    
    // Label au-dessus
    const label = document.createElement('div');
    label.className = 'patch-fixture-label';
    
    // Vérifier si au moins un canal de la fixture est locked
    let hasLockedChannel = false;
    for (let i = 0; i < channelCount; i++) {
      if (store.lockedChannels[startAddr + i - 1] !== -1) {
        hasLockedChannel = true;
        break;
      }
    }
    
    label.textContent = fixture.name;
    if (hasLockedChannel) {
      const lockedIndicator = document.createElement('span');
      lockedIndicator.className = 'locked-channel-indicator';
      lockedIndicator.textContent = '🔒';
      label.appendChild(lockedIndicator);
    }
    segment.appendChild(label);
    
    // Récupérer les canaux pour les couleurs
    const fixtureType = store.fixtureTypes.find(ft => ft.name.toLowerCase() === fixture.type.toLowerCase());
    const channels = fixtureType ? fixtureType.channels : [];
    
    // Conteneur des cellules
    const cellsContainer = document.createElement('div');
    cellsContainer.className = 'patch-fixture-cells';
    
    for (let i = 0; i < channelCount; i++) {
      const channel = channels[i];
      const cell = document.createElement('div');
      cell.className = 'patch-fixture-cell';
      cell.dataset.address = startAddr + i;
      
      // Appliquer la couleur selon le type de canal
      if (channel) {
        if (channel.color === 'red') cell.classList.add('patch-channel-red');
        else if (channel.color === 'green') cell.classList.add('patch-channel-green');
        else if (channel.color === 'blue') cell.classList.add('patch-channel-blue');
        else if (channel.color === 'white') cell.classList.add('patch-channel-white');
        else if (channel.color === 'amber') cell.classList.add('patch-channel-amber');
        else if (channel.type === 'dimmer') {
          cell.classList.add('patch-channel-dimmer');
          cell.innerHTML = '💡';
        }
        else cell.classList.add('patch-channel-generic');
      } else {
        cell.classList.add('patch-channel-generic');
      }
      
      cell.textContent = cell.textContent || (startAddr + i);
      cellsContainer.appendChild(cell);
    }
    
    segment.appendChild(cellsContainer);
    
    // Positionner le segment
    this.positionFixtureSegment(segment, startAddr, channelCount);
    
    grid.appendChild(segment);
  }
  
  // Positionner un segment de fixture sur la grille
  positionFixtureSegment(segment, startAddr, channelCount) {
    const COLS = 24;
    const CELL_SIZE = 30;
    const HEADER_HEIGHT = 30;
    
    const startRow = Math.floor((startAddr - 1) / COLS);
    const startCol = (startAddr - 1) % COLS;
    
    const top = HEADER_HEIGHT + (startRow * CELL_SIZE);
    const left = startCol * CELL_SIZE;
    const width = channelCount * CELL_SIZE;
    
    segment.style.position = 'absolute';
    segment.style.top = `${top}px`;
    segment.style.left = `${left}px`;
    segment.style.width = `${width}px`;
    segment.style.height = `${CELL_SIZE}px`;
  }
  
  // Démarrer le drag
  startDrag(fixtureId, event) {
    this.draggedFixture = this.tempFixtures.find(f => f.id === fixtureId);
    this.draggedElement = event.target.closest('.patch-fixture-segment');
    this.currentDragAddress = null; // Adresse survolée actuellement
    
    if (this.draggedElement) {
      this.draggedElement.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', fixtureId);
      
      // Créer l'indicateur de canal survolé
      this.createDragChannelIndicator();
    }
  }
  
  // Gérer le survol pendant le drag
  onDragOver(address, event) {
    if (this.draggedFixtureType) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      const cell = event.target.closest('.patch-cell');
      if (!cell) return;

      const isValid = this.checkPlacementValidity(address, this.draggedFixtureType.channelCount, null);
      this.clearDropIndicators();
      for (let i = 0; i < this.draggedFixtureType.channelCount; i++) {
        const addr = address + i;
        if (addr > 512) break;
        const targetCell = document.querySelector(`.patch-cell[data-address="${addr}"]`);
        if (targetCell) {
          targetCell.classList.add(isValid ? 'drop-target' : 'drop-collision');
        }
      }
      
      // Mettre à jour l'indicateur de canal pour nouveau placement
      this.currentDragAddress = address;
      // Utiliser la cellule survolée pour positionner l'indicateur
      this.updateDragChannelIndicator(address, cell);
      return;
    }

    if (!this.draggedFixture || !this.draggedElement) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    
    const cell = event.target.closest('.patch-cell');
    if (!cell) return;
    
    const isValid = this.checkPlacementValidity(address, this.draggedFixture.channelCount, this.draggedFixture.id);
    
    this.clearDropIndicators();
    for (let i = 0; i < this.draggedFixture.channelCount; i++) {
      const addr = address + i;
      if (addr > 512) break;
      
      const targetCell = document.querySelector(`.patch-cell[data-address="${addr}"]`);
      if (targetCell) {
        targetCell.classList.add(isValid ? 'drop-target' : 'drop-collision');
      }
    }
    
    // Mettre à jour l'indicateur de canal
    this.currentDragAddress = address;
    this.updateDragChannelIndicator(address, this.draggedElement);
  }
  
  // Quitter le survol
  onDragLeave(event) {
    const cell = event.target.closest('.patch-cell');
    if (cell) {
      cell.classList.remove('drop-target', 'drop-collision');
    }
    // Note: On ne retire pas l'indicateur ici car onDragLeave peut être appelé
    // plusieurs fois pendant le drag (quand on passe d'une cellule à l'autre)
  }
  
  // Déposer la fixture
  onDrop(address, event) {
    event.preventDefault();
    this.clearDropIndicators();
    this.removeDragChannelIndicator();

    if (this.draggedFixtureType) {
      const { typeName, channelCount } = this.draggedFixtureType;
      // Les virtual dimmers n'ont pas besoin de vérification de collision (startAddress=0)
      const isVirtualDimmer = typeName === 'virtualDimmer';
      const isValid = isVirtualDimmer || this.checkPlacementValidity(address, channelCount, null);
      if (isValid) {
        this.createFixtureFromDrop(typeName, channelCount, address);
      }
      this.draggedFixtureType = null;
      this.draggedElement = null;
      this.currentDragAddress = null;
      return;
    }

    if (!this.draggedFixture) return;

    const isValid = this.checkPlacementValidity(address, this.draggedFixture.channelCount, this.draggedFixture.id);

    if (isValid) {
      this.draggedFixture.startAddress = address;
      this.isDirty = true;
      this.renderFixtures();
    }

    this.draggedFixture = null;
    this.draggedElement = null;
    this.currentDragAddress = null;
  }
  
  // Fin du drag
  endDrag(event) {
    if (this.draggedElement) {
      this.draggedElement.classList.remove('dragging');
    }
    this.clearDropIndicators();
    this.removeDragChannelIndicator();
    this.draggedFixture = null;
    this.draggedElement = null;
    this.currentDragAddress = null;
  }
  
  // Nettoyer les indicateurs de drop
  clearDropIndicators() {
    document.querySelectorAll('.drop-target, .drop-collision').forEach(el => {
      el.classList.remove('drop-target', 'drop-collision');
    });
  }
  
  // Créer l'indicateur de canal survolé pendant le drag
  createDragChannelIndicator() {
    // Retirer l'ancien indicateur s'il existe
    this.removeDragChannelIndicator();
    
    // Créer l'élément indicateur
    const indicator = document.createElement('div');
    indicator.className = 'patch-drag-channel-indicator';
    indicator.id = 'patch-drag-channel-indicator';
    indicator.style.display = 'none'; // Caché par défaut, affiché quand on survole
    document.body.appendChild(indicator);
  }
  
  // Mettre à jour l'affichage de l'indicateur de canal
  updateDragChannelIndicator(address, targetElement) {
    const indicator = document.getElementById('patch-drag-channel-indicator');
    if (!indicator) return;
    
    if (!address || !targetElement) {
      indicator.style.display = 'none';
      return;
    }
    
    // Mettre à jour le texte avec le numéro de canal
    indicator.textContent = address;
    
    // Afficher d'abord pour obtenir les dimensions
    indicator.style.display = 'block';
    indicator.style.visibility = 'hidden';
    
    // Positionner l'indicateur sur l'élément en train d'être déplacé
    const rect = targetElement.getBoundingClientRect();
    const indicatorRect = indicator.getBoundingClientRect();
    
    // Centrer l'indicateur sur l'élément
    indicator.style.left = `${rect.left + rect.width / 2 - indicatorRect.width / 2}px`;
    indicator.style.top = `${rect.top + rect.height / 2 - indicatorRect.height / 2}px`;
    indicator.style.visibility = 'visible';
  }
  
  // Retirer l'indicateur de canal
  removeDragChannelIndicator() {
    const indicator = document.getElementById('patch-drag-channel-indicator');
    if (indicator) {
      indicator.remove();
    }
  }
  
  // Vérifier la validité d'un placement
  checkPlacementValidity(startAddr, channelCount, excludeFixtureId) {
    // Vérifier qu'on ne dépasse pas 512
    if (startAddr + channelCount - 1 > 512) return false;
    
    // Vérifier les collisions avec d'autres fixtures
    for (const fixture of this.tempFixtures) {
      if (excludeFixtureId !== null && fixture.id === excludeFixtureId) continue;
      
      // Ignorer les fixtures à l'adresse 0 (virtual faders, etc.)
      if (fixture.startAddress === 0) continue;
      
      const fStart = fixture.startAddress;
      const fEnd = fixture.startAddress + fixture.channelCount - 1;
      const newStart = startAddr;
      const newEnd = startAddr + channelCount - 1;
      
      // Vérifier le chevauchement
      if (!(newEnd < fStart || newStart > fEnd)) {
        return false;
      }
    }
    
    return true;
  }
  
  // Vérifier toutes les collisions
  checkCollisions() {
    const collisions = [];
    
    for (let i = 0; i < this.tempFixtures.length; i++) {
      const fx1 = this.tempFixtures[i];
      if (!this.shouldRenderFixture(fx1)) continue;
      
      // Ignorer les fixtures à l'adresse 0 (virtual faders, etc.)
      if (fx1.startAddress === 0) continue;
      
      // Vérifier dépassement de 512
      if (fx1.startAddress + fx1.channelCount - 1 > 512) {
        collisions.push({
          type: 'overflow',
          fixture: fx1.name,
          fixtureId: String(fx1.id),
          message: `${fx1.name} dépasse l'adresse 512`
        });
      }
      
      // Vérifier collisions avec d'autres fixtures
      for (let j = i + 1; j < this.tempFixtures.length; j++) {
        const fx2 = this.tempFixtures[j];
        if (!this.shouldRenderFixture(fx2)) continue;
        
        // Ignorer les fixtures à l'adresse 0
        if (fx2.startAddress === 0) continue;
        
        const fx1End = fx1.startAddress + fx1.channelCount - 1;
        const fx2End = fx2.startAddress + fx2.channelCount - 1;
        
        if (!(fx1End < fx2.startAddress || fx1.startAddress > fx2End)) {
          collisions.push({
            type: 'overlap',
            fixture1: fx1.name,
            fixture2: fx2.name,
            fixtureId1: String(fx1.id),
            fixtureId2: String(fx2.id),
            message: `${fx1.name} et ${fx2.name} se chevauchent`
          });
        }
      }
    }
    
    return collisions;
  }

  createFixtureFromDrop(typeName, channelCount, startAddress) {
    // Générer un ID unique au format string (compatible avec tout le système)
    const timestamp = Date.now();
    const existingCount = this.tempFixtures.length;
    const newId = `fixture_${timestamp}_${existingCount}`;
    
    const baseName = typeName === 'virtualDimmer' ? 'Virtual Dimmer' : typeName;
    let fixtureName = baseName;
    let suffix = 1;
    while (this.tempFixtures.some(f => f.name === fixtureName)) {
      fixtureName = `${baseName} ${suffix}`;
      suffix++;
    }

    // Les virtual dimmers n'utilisent PAS d'adresse DMX (ils sont des multiplicateurs virtuels)
    const isVirtualDimmer = typeName === 'virtualDimmer';
    
    const newFixture = {
      id: newId,
      name: fixtureName,
      type: typeName,
      startAddress: isVirtualDimmer ? 0 : startAddress,
      channelCount: isVirtualDimmer ? 0 : channelCount
    };

    this.tempFixtures.push(newFixture);
    this.isDirty = true;
    this.updateApplyButtonState();
    this.renderFixtures();
    this.showFixtureInfo(newFixture);
    if (this.currentView === 'list') {
      this.renderListView();
    }
  }
  
  // Appliquer les modifications
  async applyAndClose() {
    const collisions = this.checkCollisions();
    
    if (collisions.length > 0) {
      let message = 'Impossible d\'appliquer le patch :\n\n';
      collisions.forEach(col => {
        message += '• ' + col.message + '\n';
      });
      alert(message);
      return;
    }
    
    // Appliquer les changements de patch
    store.setup.fixtures = JSON.parse(JSON.stringify(this.tempFixtures));
    await this.api.saveSetup();
    
    this.isDirty = false;
    this.updateApplyButtonState();
    window.dmxApp.switchTab('fixtures');
  }
  
  // Annuler et fermer
  cancel(skipConfirm = false) {
    if (!skipConfirm && this.isDirty && !confirm('Vous avez des modifications non enregistrées. Voulez-vous vraiment quitter ?')) {
      return;
    }
    
    // Réinitialiser les modifications temporaires
    this.tempFixtures = JSON.parse(JSON.stringify(store.setup.fixtures));
    this.isDirty = false;
    this.listSelection.clear();
    this.updateApplyButtonState();
    this.showFixtureInfo(null);
    
    // Ne pas changer d'onglet si on est appelé depuis switchTab
    if (!skipConfirm) {
      window.dmxApp.switchTab('fixtures');
    } else {
      if (this.currentView === 'list') {
        this.renderListView();
      } else {
        this.renderPatchGrid();
      }
    }
  }
  
  // Afficher les informations de la fixture dans la barre d'info
  showFixtureInfo(fixture) {
    const infoText = document.getElementById('patch-info-text');
    if (!infoText) return;
    
    if (!fixture) {
      infoText.innerHTML = 'Cliquez sur une fixture pour voir ses détails';
      return;
    }
    
    const startAddr = fixture.startAddress;
    const endAddr = startAddr + fixture.channelCount - 1;
    const addressText = startAddr > 0
      ? (fixture.channelCount > 1 ? `${startAddr} → ${endAddr}` : `${startAddr}`)
      : '—';
    
    infoText.innerHTML = `
      <span class="info-line"><strong>${fixture.name || '(Sans nom)'}</strong></span>
      <span class="info-line">Type&nbsp;: ${fixture.type}</span>
      <span class="info-line">Adresse&nbsp;: ${addressText}</span>
      <span class="info-line">Nombre de canaux&nbsp;: ${fixture.channelCount}</span>
    `;
  }
  
  // Menu contextuel (clic droit)
  showContextMenu(fixtureId, event) {
    event.preventDefault();
    
    const fixture = this.tempFixtures.find(f => f.id === fixtureId);
    if (!fixture) return;
    
    // Créer le modal
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'patch-context-menu-modal';
    modal.style.display = 'flex';
    modal.innerHTML = `
      <div class="modal" style="max-width: 500px;">
        <div class="modal-header">
          <h2>Fixture: ${fixture.name}</h2>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label>Nom</label>
            <input type="text" id="patch-context-name-input" value="${fixture.name}" style="width: 100%;">
          </div>
        </div>
        <div class="modal-footer" style="display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap;">
          <button class="btn btn-secondary" id="patch-context-split-btn" style="margin-right: auto;">Split Fixture</button>
          <button class="btn btn-danger" id="patch-context-delete-btn">Supprimer</button>
          <button class="btn btn-secondary" id="patch-context-cancel-btn">Annuler</button>
          <button class="btn btn-primary" id="patch-context-rename-btn">Renommer</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    
    const nameInput = document.getElementById('patch-context-name-input');
    const renameBtn = document.getElementById('patch-context-rename-btn');
    const deleteBtn = document.getElementById('patch-context-delete-btn');
    const cancelBtn = document.getElementById('patch-context-cancel-btn');
    const splitBtn = document.getElementById('patch-context-split-btn');
    
    // Sélectionner le texte et focus
    setTimeout(() => {
      nameInput.focus();
      nameInput.select();
    }, 50);
    
    // Fonction pour fermer le modal
    const handleKeyDown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        rename();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
    };
    
    const closeModal = () => {
      nameInput.removeEventListener('keydown', handleKeyDown);
      modal.remove();
    };
    
    // Fonction pour renommer
    const rename = () => {
      const newName = nameInput.value.trim();
      if (newName && newName !== fixture.name) {
        fixture.name = newName;
        this.isDirty = true;
        this.renderFixtures();
        if (this.currentView === 'list') {
          this.renderListView();
        }
        this.updateApplyButtonState();
      }
      closeModal();
    };
    
    // Fonction pour supprimer
    const deleteFixture = () => {
      this.tempFixtures = this.tempFixtures.filter(f => f.id !== fixtureId);
      this.isDirty = true;
      this.renderFixtures();
      this.listSelection.delete(String(fixtureId));
      if (this.currentView === 'list') {
        this.renderListView();
      }
      this.updateApplyButtonState();
      closeModal();
    };
    
    // Événements
    renameBtn.addEventListener('click', rename);
    deleteBtn.addEventListener('click', deleteFixture);
    cancelBtn.addEventListener('click', closeModal);
    splitBtn.addEventListener('click', () => {
      closeModal();
      this.showSplitFixtureModal(fixtureId);
    });
    
    // Fermer en cliquant en dehors
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        closeModal();
      }
    });
    
    // Gestion du clavier
    nameInput.addEventListener('keydown', handleKeyDown);
  }

  // Rendre la vue Locked Channels
  renderLockedChannelsView() {
    const container = document.getElementById('patch-locked-container');
    if (!container) return;

    container.innerHTML = '';

    // Créer un wrapper avec position relative pour les overlays
    const wrapper = document.createElement('div');
    wrapper.style.position = 'relative';
    wrapper.style.width = 'fit-content';

    // Créer la grille 32x16 (512 canaux)
    const grid = document.createElement('div');
    grid.className = 'patch-locked-grid';

    for (let ch = 0; ch < 512; ch++) {
      const cell = document.createElement('div');
      cell.className = 'locked-channel-cell';
      cell.dataset.channel = ch;
      cell.dataset.address = ch + 1; // Pour le positionnement des fixtures

      // Numéro de canal (1-based pour l'affichage)
      const num = document.createElement('div');
      num.className = 'locked-channel-number';
      num.textContent = ch + 1;
      cell.appendChild(num);

      // Valeur si locked
      if (store.lockedChannels[ch] !== -1) {
        cell.classList.add('locked');
        const value = document.createElement('div');
        value.className = 'locked-channel-value';
        value.textContent = store.lockedChannels[ch];
        cell.appendChild(value);

        // Icône cadenas
        const icon = document.createElement('div');
        icon.className = 'locked-channel-icon';
        icon.textContent = '🔒';
        cell.appendChild(icon);
      }

      // Événements click
      cell.addEventListener('click', (e) => this.onLockedChannelClick(ch, e));
      cell.addEventListener('dblclick', (e) => this.onLockedChannelDoubleClick(ch, e));
      cell.addEventListener('contextmenu', (e) => this.onLockedChannelRightClick(ch, e));
      cell.addEventListener('mousedown', (e) => this.onLockedChannelMouseDown(ch, e));

      grid.appendChild(cell);
    }

    wrapper.appendChild(grid);

    // Ajouter les overlays de fixtures (en lecture seule)
    this.renderLockedChannelsFixtureOverlays(wrapper);

    container.appendChild(wrapper);
  }

  // Rendre les fixtures en overlay sur la grille locked channels
  renderLockedChannelsFixtureOverlays(wrapper) {
    for (const fixture of this.tempFixtures) {
      if (!this.shouldRenderFixture(fixture)) continue;
      this.renderLockedChannelFixtureOverlay(wrapper, fixture);
    }
  }

  // Rendre une fixture individuelle en overlay (lecture seule)
  renderLockedChannelFixtureOverlay(wrapper, fixture) {
    const startAddr = fixture.startAddress;
    const channelCount = fixture.channelCount;

    // Créer le segment de fixture
    const segment = document.createElement('div');
    segment.className = 'patch-fixture-segment locked-fixture-overlay';
    segment.style.pointerEvents = 'none'; // Pas d'interaction
    
    // Calculer position dans la grille 32x16
    const col = ((startAddr - 1) % 32);
    const row = Math.floor((startAddr - 1) / 32);
    
    // Position absolue
    segment.style.position = 'absolute';
    segment.style.left = `${col * 42 + col * 4}px`; // 42px width + 4px gap
    segment.style.top = `${row * 42 + row * 4}px`; // 42px height + 4px gap
    segment.style.width = `${channelCount * 42 + (channelCount - 1) * 4}px`;
    segment.style.height = '42px';
    segment.style.zIndex = '1';

    // Tooltip
    const endAddr = startAddr + channelCount - 1;
    const channelRange = channelCount === 1 ? `${startAddr}` : `${startAddr}-${endAddr}`;
    const tooltipText = `${fixture.name}\n` +
                       `Type: ${fixture.type}\n` +
                       `Canaux: ${channelRange}`;
    segment.title = tooltipText;

    // Label
    const label = document.createElement('div');
    label.className = 'patch-fixture-label';
    label.style.pointerEvents = 'none';
    
    // Vérifier si au moins un canal de la fixture est locked
    let hasLockedChannel = false;
    for (let i = 0; i < channelCount; i++) {
      if (store.lockedChannels[startAddr + i - 1] !== -1) {
        hasLockedChannel = true;
        break;
      }
    }
    
    label.textContent = fixture.name;
    if (hasLockedChannel) {
      const lockedIndicator = document.createElement('span');
      lockedIndicator.className = 'locked-channel-indicator';
      lockedIndicator.textContent = '🔒';
      label.appendChild(lockedIndicator);
    }
    segment.appendChild(label);

    // Récupérer les canaux pour les couleurs
    const fixtureType = store.fixtureTypes.find(ft => ft.name.toLowerCase() === fixture.type.toLowerCase());
    const channels = fixtureType ? fixtureType.channels : [];

    // Conteneur des cellules
    const cellsContainer = document.createElement('div');
    cellsContainer.className = 'patch-fixture-cells';
    cellsContainer.style.pointerEvents = 'none';

    for (let i = 0; i < channelCount; i++) {
      const channel = channels[i];
      const cell = document.createElement('div');
      cell.className = 'patch-fixture-cell';
      cell.style.pointerEvents = 'none';
      
      // Appliquer la couleur selon le type de canal
      if (channel) {
        if (channel.color === 'red') cell.classList.add('patch-channel-red');
        else if (channel.color === 'green') cell.classList.add('patch-channel-green');
        else if (channel.color === 'blue') cell.classList.add('patch-channel-blue');
        else if (channel.color === 'white') cell.classList.add('patch-channel-white');
        else if (channel.color === 'amber') cell.classList.add('patch-channel-amber');
        else if (channel.type === 'dimmer') {
          cell.classList.add('patch-channel-dimmer');
          cell.innerHTML = '💡';
        }
      }
      
      cellsContainer.appendChild(cell);
    }
    
    segment.appendChild(cellsContainer);
    wrapper.appendChild(segment);
  }

  // Interactions Locked Channels
  onLockedChannelClick(channel, event) {
    if (event.button !== 0) return; // Seulement clic gauche
    event.preventDefault();
    
    // Si déjà locked, ne rien faire (modif par drag uniquement)
    // Si pas locked, activer à 0
    if (store.lockedChannels[channel] === -1) {
      store.lockedChannels[channel] = 0;
      this.isDirty = true;
      this.renderLockedChannelsView();
      this.updateApplyButtonState();
    }
  }

  onLockedChannelDoubleClick(channel, event) {
    event.preventDefault();
    store.lockedChannels[channel] = 255;
    this.isDirty = true;
    this.renderLockedChannelsView();
    this.updateApplyButtonState();
  }

  onLockedChannelRightClick(channel, event) {
    event.preventDefault();
    store.lockedChannels[channel] = -1;
    this.isDirty = true;
    this.renderLockedChannelsView();
    this.updateApplyButtonState();
  }

  onLockedChannelMouseDown(channel, event) {
    if (event.button !== 0) return; // Seulement clic gauche
    if (store.lockedChannels[channel] === -1) return; // Pas de drag si pas locked

    event.preventDefault();

    const startY = event.clientY;
    const startValue = store.lockedChannels[channel];
    const isCtrlPressed = event.ctrlKey;
    const increment = isCtrlPressed ? 0.1 : 1;

    const onMouseMove = (e) => {
      const deltaY = startY - e.clientY; // Inversé : haut = augmenter
      const change = Math.round(deltaY * increment);
      let newValue = startValue + change;

      // Limiter 0-255
      newValue = Math.max(0, Math.min(255, newValue));

      if (store.lockedChannels[channel] !== newValue) {
        store.lockedChannels[channel] = newValue;
        this.isDirty = true;
        this.updateApplyButtonState();
        
        // Mise à jour visuelle directe (sans re-render complet)
        const cell = document.querySelector(`.locked-channel-cell[data-channel="${channel}"]`);
        if (cell) {
          const valueEl = cell.querySelector('.locked-channel-value');
          if (valueEl) {
            valueEl.textContent = newValue;
          }
        }
      }
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  // ==================== SPLIT FIXTURE SYSTEM ====================

  showSplitFixtureModal(fixtureId) {
    // Récupérer les fixtures à splitter (soit la sélection, soit juste celle cliquée)
    let fixturesToSplit = [];
    
    if (this.matrixSelection.size > 0) {
      // Si des fixtures sont sélectionnées, utiliser la sélection
      fixturesToSplit = Array.from(this.matrixSelection).map(id => 
        this.tempFixtures.find(f => String(f.id) === id)
      ).filter(f => f); // Filtrer les undefined
      
      // Vérifier que toutes les fixtures ont le même nombre de canaux
      const channelCounts = fixturesToSplit.map(f => f.channelCount);
      const allSame = channelCounts.every(c => c === channelCounts[0]);
      
      if (!allSame) {
        alert('Toutes les fixtures sélectionnées doivent avoir le même nombre de canaux pour pouvoir être divisées ensemble.');
        return;
      }
    } else {
      // Sinon, utiliser juste la fixture cliquée
      const fixture = this.tempFixtures.find(f => f.id === fixtureId);
      if (!fixture) return;
      fixturesToSplit = [fixture];
    }

    const referenceFixture = fixturesToSplit[0];
    
    // Initialiser la configuration
    this.splitConfig = {
      fixtureIds: fixturesToSplit.map(f => f.id), // Tableau d'IDs
      originalFixtures: fixturesToSplit, // Tableau de fixtures
      referenceFixture: referenceFixture, // Pour afficher le nom et le nombre de canaux
      blocks: [],
      dimmerCount: 0,
      dimmerLockedCount: 0
    };

    // Afficher le modal
    const modal = document.getElementById('split-fixture-modal');
    const title = document.getElementById('split-fixture-title');
    
    if (fixturesToSplit.length > 1) {
      title.textContent = `Diviser ${fixturesToSplit.length} fixtures (${referenceFixture.channelCount} canaux chacune)`;
    } else {
      title.textContent = `Diviser ${referenceFixture.name} (${referenceFixture.channelCount} canaux)`;
    }
    
    document.getElementById('split-total-channels').textContent = referenceFixture.channelCount;
    document.getElementById('split-current-channels').textContent = '0';

    // Réinitialiser la liste des blocs
    this.renderSplitBlocksList();

    // Gérer la section Monitor 2D - On ne la montre plus pour le multi-split
    const monitor2dSection = document.getElementById('split-monitor2d-section');
    monitor2dSection.style.display = 'none';

    modal.style.display = 'flex';

    // Événements des boutons palette
    document.querySelectorAll('.split-palette-btn').forEach(btn => {
      btn.onclick = () => this.addSplitBlock(btn.dataset.type);
    });

    // Événement validation
    document.getElementById('split-validate-btn').onclick = () => this.executeSplitFixture();
  }

  addSplitBlock(type) {
    let channelCount, fixtureType, icon, label;
    let lockedValue = null;

    switch (type) {
      case 'dimmer':
        channelCount = 1;
        fixtureType = 'Dimmer'; // CORRECTION: Type avec majuscule
        icon = '💡';
        label = 'Dimmer';
        this.splitConfig.dimmerCount++;
        break;
      case 'dimmer-locked':
        // Demander la valeur locked via un petit modal
        this.showLockedValueModal((value) => {
          if (value === null) return; // Annulé
          
          channelCount = 1;
          fixtureType = 'Dimmer'; // CORRECTION: Type avec majuscule
          icon = '🔒';
          label = 'Dimmer Locked';
          lockedValue = value;
          this.splitConfig.dimmerLockedCount++;

          // Calculer le suffixe
          const suffix = `DimL${this.splitConfig.dimmerLockedCount}`;

          const block = {
            type: 'dimmer-locked',
            channelCount,
            fixtureType,
            icon,
            label,
            suffix,
            lockedValue
          };

          this.splitConfig.blocks.push(block);
          this.renderSplitBlocksList();
          this.validateSplitConfig();
        });
        return; // Sortir car traitement asynchrone
      case 'rgb':
        // Vérifier qu'il n'y a pas déjà un RGB ou RGBW
        if (this.splitConfig.blocks.some(b => b.type === 'rgb' || b.type === 'rgbw')) {
          alert('Vous ne pouvez avoir qu\'un seul bloc RGB ou RGBW');
          return;
        }
        channelCount = 3;
        fixtureType = 'RGB'; // CORRECTION: Type avec majuscule
        icon = '🎨';
        label = 'RGB';
        break;
      case 'rgbw':
        // Vérifier qu'il n'y a pas déjà un RGB ou RGBW
        if (this.splitConfig.blocks.some(b => b.type === 'rgb' || b.type === 'rgbw')) {
          alert('Vous ne pouvez avoir qu\'un seul bloc RGB ou RGBW');
          return;
        }
        channelCount = 4;
        fixtureType = 'RGBW'; // CORRECTION: Type avec majuscule
        icon = '✨';
        label = 'RGBW';
        break;
      default:
        return;
    }

    // Calculer le suffixe
    let suffix;
    if (type === 'dimmer') {
      suffix = `Dim${this.splitConfig.dimmerCount}`;
    } else if (type === 'rgb') {
      suffix = 'RGB';
    } else if (type === 'rgbw') {
      suffix = 'RGBW';
    }

    const block = {
      type,
      channelCount,
      fixtureType,
      icon,
      label,
      suffix,
      lockedValue
    };

    this.splitConfig.blocks.push(block);
    this.renderSplitBlocksList();
    this.validateSplitConfig();
  }

  showLockedValueModal(callback) {
    // Créer un mini modal pour saisir la valeur
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.style.display = 'flex';
    modal.innerHTML = `
      <div class="modal" style="width: 400px;">
        <div class="modal-header">
          <h2>Valeur Locked</h2>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label>Valeur DMX (0-255)</label>
            <input type="number" id="locked-value-input" min="0" max="255" value="255" style="width: 100%;">
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" id="locked-cancel-btn">Annuler</button>
          <button class="btn btn-primary" id="locked-ok-btn">OK</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const input = document.getElementById('locked-value-input');
    const okBtn = document.getElementById('locked-ok-btn');
    const cancelBtn = document.getElementById('locked-cancel-btn');

    const cleanup = () => {
      document.body.removeChild(modal);
    };

    okBtn.onclick = () => {
      const value = parseInt(input.value, 10);
      if (isNaN(value) || value < 0 || value > 255) {
        alert('Valeur invalide (doit être entre 0 et 255)');
        return;
      }
      cleanup();
      callback(value);
    };

    cancelBtn.onclick = () => {
      cleanup();
      callback(null);
    };

    modal.onclick = (e) => {
      if (e.target === modal) {
        cleanup();
        callback(null);
      }
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        okBtn.click();
      } else if (e.key === 'Escape') {
        cancelBtn.click();
      }
    });

    setTimeout(() => {
      input.focus();
      input.select();
    }, 50);
  }

  removeSplitBlock(index) {
    const block = this.splitConfig.blocks[index];
    
    // Ajuster les compteurs
    if (block.type === 'dimmer') {
      this.splitConfig.dimmerCount--;
      // Renommer les dimmers suivants
      for (let i = index + 1; i < this.splitConfig.blocks.length; i++) {
        if (this.splitConfig.blocks[i].type === 'dimmer') {
          const dimNum = parseInt(this.splitConfig.blocks[i].suffix.replace('Dim', ''), 10);
          this.splitConfig.blocks[i].suffix = `Dim${dimNum - 1}`;
        }
      }
    } else if (block.type === 'dimmer-locked') {
      this.splitConfig.dimmerLockedCount--;
      // Renommer les dimmers locked suivants
      for (let i = index + 1; i < this.splitConfig.blocks.length; i++) {
        if (this.splitConfig.blocks[i].type === 'dimmer-locked') {
          const dimNum = parseInt(this.splitConfig.blocks[i].suffix.replace('DimL', ''), 10);
          this.splitConfig.blocks[i].suffix = `DimL${dimNum - 1}`;
        }
      }
    }

    this.splitConfig.blocks.splice(index, 1);
    this.renderSplitBlocksList();
    this.validateSplitConfig();
  }

  renderSplitBlocksList() {
    const container = document.getElementById('split-blocks-list');
    
    if (this.splitConfig.blocks.length === 0) {
      container.innerHTML = '<div style="color: #666; text-align: center; padding: 20px;">Cliquez sur un bouton ci-dessus pour ajouter un bloc</div>';
      container.classList.add('empty');
      return;
    }

    container.classList.remove('empty');
    container.innerHTML = '';

    let currentChannel = 1;
    this.splitConfig.blocks.forEach((block, index) => {
      const startChannel = currentChannel;
      const endChannel = currentChannel + block.channelCount - 1;
      const channelRange = block.channelCount === 1 ? `Canal ${startChannel}` : `Canaux ${startChannel}-${endChannel}`;

      const blockEl = document.createElement('div');
      blockEl.className = 'split-block-item';
      blockEl.draggable = true;
      blockEl.dataset.index = index;

      blockEl.innerHTML = `
        <span class="split-block-icon">${block.icon}</span>
        <div class="split-block-info">
          <div class="split-block-name">
            ${this.splitConfig.referenceFixture.name}_<input type="text" class="split-suffix-input" value="${block.suffix}" data-index="${index}" />
            ${block.lockedValue !== null ? `<span class="split-block-locked-value">${block.lockedValue}</span>` : ''}
          </div>
          <div class="split-block-details">${block.label}</div>
        </div>
        <span class="split-block-channels">${channelRange}</span>
        <button class="split-block-remove" onclick="window.dmxApp.patchManager.removeSplitBlock(${index})">×</button>
      `;

      // Drag & drop pour réordonner
      blockEl.addEventListener('dragstart', (e) => {
        blockEl.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', index);
      });

      blockEl.addEventListener('dragend', () => {
        blockEl.classList.remove('dragging');
      });

      blockEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        const dragging = container.querySelector('.dragging');
        if (!dragging) return;

        const afterElement = this.getDragAfterElement(container, e.clientY);
        if (afterElement == null) {
          container.appendChild(dragging);
        } else {
          container.insertBefore(dragging, afterElement);
        }
      });

      blockEl.addEventListener('drop', (e) => {
        e.preventDefault();
        const fromIndex = parseInt(e.dataTransfer.getData('text/plain'), 10);
        const toIndex = parseInt(blockEl.dataset.index, 10);

        if (fromIndex !== toIndex) {
          const [movedBlock] = this.splitConfig.blocks.splice(fromIndex, 1);
          this.splitConfig.blocks.splice(toIndex, 0, movedBlock);
          this.renderSplitBlocksList();
          this.validateSplitConfig();
        }
      });

      container.appendChild(blockEl);
      currentChannel += block.channelCount;
    });

    // Event listeners pour les champs de suffixe
    container.querySelectorAll('.split-suffix-input').forEach(input => {
      input.addEventListener('input', (e) => {
        const index = parseInt(e.target.dataset.index, 10);
        this.splitConfig.blocks[index].suffix = e.target.value;
      });

      // Empêcher le drag pendant l'édition
      input.addEventListener('mousedown', (e) => {
        e.stopPropagation();
      });

      input.addEventListener('dragstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    });

    // Mettre à jour le dropdown Monitor 2D
    this.updateMonitor2DDropdown();
  }

  getDragAfterElement(container, y) {
    const draggableElements = [...container.querySelectorAll('.split-block-item:not(.dragging)')];

    return draggableElements.reduce((closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;

      if (offset < 0 && offset > closest.offset) {
        return { offset: offset, element: child };
      } else {
        return closest;
      }
    }, { offset: Number.NEGATIVE_INFINITY }).element;
  }

  updateMonitor2DDropdown() {
    const select = document.getElementById('split-monitor2d-select');
    if (!select) return;
    select.innerHTML = '';

    this.splitConfig.blocks.forEach((block, index) => {
      const option = document.createElement('option');
      option.value = index;
      option.textContent = `${this.splitConfig.referenceFixture.name}_${block.suffix}`;
      if (index === 0) option.selected = true;
      select.appendChild(option);
    });
  }

  validateSplitConfig() {
    const totalChannels = this.splitConfig.blocks.reduce((sum, b) => sum + b.channelCount, 0);
    const targetChannels = this.splitConfig.referenceFixture.channelCount;

    document.getElementById('split-current-channels').textContent = totalChannels;

    const counter = document.getElementById('split-channel-counter');
    const message = document.getElementById('split-validation-message');
    const validateBtn = document.getElementById('split-validate-btn');

    counter.classList.remove('valid', 'invalid');
    message.className = 'split-validation-message';

    if (this.splitConfig.blocks.length === 0) {
      message.className = 'split-validation-message error';
      message.textContent = 'Ajoutez au moins un bloc';
      validateBtn.disabled = true;
      return false;
    }

    if (totalChannels !== targetChannels) {
      counter.classList.add('invalid');
      message.className = 'split-validation-message error';
      message.textContent = `Le total des canaux ne correspond pas (${totalChannels}/${targetChannels})`;
      validateBtn.disabled = true;
      return false;
    }

    counter.classList.add('valid');
    message.className = 'split-validation-message success';
    message.textContent = 'Configuration valide ! Vous pouvez valider.';
    validateBtn.disabled = false;
    return true;
  }

  async executeSplitFixture() {
    if (!this.validateSplitConfig()) return;

    const originalFixtures = this.splitConfig.originalFixtures; // Array
    const allNewFixtures = [];

    // Boucler sur chaque fixture originale à splitter
    for (let originalFixture of originalFixtures) {
      const newFixturesForThis = [];
      let currentAddress = originalFixture.startAddress;

      // Créer les nouvelles fixtures pour cette fixture originale
      for (let block of this.splitConfig.blocks) {
        const newFixture = {
          id: `fx_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          name: `${originalFixture.name}_${block.suffix}`,
          type: block.fixtureType,
          startAddress: currentAddress,
          channelCount: block.channelCount,
          d1: originalFixture.d1 !== undefined ? originalFixture.d1 : true,
          d2: originalFixture.d2 !== undefined ? originalFixture.d2 : false
        };

        // Si dimmer locked, ajouter locked channels
        if (block.type === 'dimmer-locked') {
          store.lockedChannels[currentAddress - 1] = block.lockedValue;
        }

        newFixturesForThis.push(newFixture);
        currentAddress += block.channelCount;
        
        // Petit délai pour avoir des IDs uniques
        await new Promise(resolve => setTimeout(resolve, 1));
      }

      // Supprimer la fixture originale
      this.tempFixtures = this.tempFixtures.filter(f => f.id !== originalFixture.id);

      // Ajouter les nouvelles fixtures
      this.tempFixtures.push(...newFixturesForThis);

      // Migrer les scènes pour cette fixture
      await this.migrateScenesForSplitFixture(originalFixture.id, newFixturesForThis, originalFixture);

      // Gérer Monitor 2D (chaque fixture originale transfère sa position à la première nouvelle fixture)
      this.updateMonitor2DForSplit(originalFixture.id, newFixturesForThis, newFixturesForThis[0]?.id || null);

      allNewFixtures.push(...newFixturesForThis);
    }

    // Vider la sélection matrix
    this.matrixSelection.clear();

    this.isDirty = true;
    this.renderPatchGrid();
    
    // Fermer le modal
    document.getElementById('split-fixture-modal').style.display = 'none';

    if (originalFixtures.length > 1) {
      alert(`${originalFixtures.length} fixtures divisées en ${allNewFixtures.length} nouvelles fixtures !`);
    } else {
      alert(`Fixture divisée en ${allNewFixtures.length} nouvelles fixtures !`);
    }
  }

  async migrateScenesForSplitFixture(originalFixtureId, newFixtures, originalFixture) {
    for (let scene of store.scenes) {
      if (!scene.fixtureStates) continue;

      const originalState = scene.fixtureStates[originalFixtureId];
      if (!originalState) continue;

      // Supprimer l'entrée originale
      delete scene.fixtureStates[originalFixtureId];

      // Créer entrées pour chaque nouvelle fixture
      let channelOffset = 0;
      for (let newFixture of newFixtures) {
        const newState = {};

        // Copier les valeurs des canaux correspondants
        for (let i = 0; i < newFixture.channelCount; i++) {
          const originalChannelKey = `ch${channelOffset + i}`;
          if (originalState[originalChannelKey] !== undefined) {
            newState[`ch${i}`] = originalState[originalChannelKey];
          }
        }

        scene.fixtureStates[newFixture.id] = newState;
        channelOffset += newFixture.channelCount;
      }
    }

    // Sauvegarder les scènes
    await this.api.saveScenes();
  }

  updateMonitor2DForSplit(originalFixtureId, newFixtures, chosenFixtureId) {
    // Vérifier que les objets existent
    if (!store.monitor2d.fixturePositions) store.monitor2d.fixturePositions = {};
    if (!store.monitor2d.dimmerColors) store.monitor2d.dimmerColors = {};
    if (!store.monitor2d.visibleFixtures) store.monitor2d.visibleFixtures = {};

    const originalPosition = store.monitor2d.fixturePositions[originalFixtureId];
    const originalColor = store.monitor2d.dimmerColors[originalFixtureId];
    const originalVisibility = store.monitor2d.visibleFixtures[originalFixtureId];

    // Supprimer l'ancienne fixture du monitor
    delete store.monitor2d.fixturePositions[originalFixtureId];
    delete store.monitor2d.dimmerColors[originalFixtureId];
    delete store.monitor2d.visibleFixtures[originalFixtureId];

    // Appliquer à la fixture choisie
    if (originalPosition && chosenFixtureId) {
      store.monitor2d.fixturePositions[chosenFixtureId] = originalPosition;
    }

    if (originalColor && chosenFixtureId) {
      store.monitor2d.dimmerColors[chosenFixtureId] = originalColor;
    }

    // Toutes les nouvelles fixtures sont visibles par défaut
    newFixtures.forEach(f => {
      store.monitor2d.visibleFixtures[f.id] = originalVisibility !== false;
    });
  }
}

