// Gestion des fixtures (ajout, suppression, édition)
import { store } from './store.js';
import { debug } from './debug.js';

export class FixturesManager {
  constructor(api) {
    this.api = api;
    this.selectedFixtureType = null;
    this.deleteMode = false; // Mode suppression de type
  }
  
  // Afficher modal d'ajout de fixture
  showAddFixtureModal() {
    const modal = document.getElementById('add-fixture-modal');
    if (!modal) {
      this.createAddFixtureModal();
    }
    
    this.renderFixtureTypes();
    this.resetAddFixtureForm();
    document.getElementById('add-fixture-modal').classList.add('active');
    
    // Initialiser le drag vertical à chaque ouverture
    setTimeout(() => this.initDragVertical(), 0);
  }
  
  // Créer le modal d'ajout de fixture
  createAddFixtureModal() {
    const modal = document.createElement('div');
    modal.id = 'add-fixture-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <h2>Ajouter une Fixture</h2>
          <button class="modal-close" onclick="dmxApp.fixturesManager.closeModal('add-fixture-modal')">×</button>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label>Type de Fixture</label>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
              <span style="font-size: 13px; color: #888;" id="fixture-type-help-text">Sélectionnez un type existant ou créez-en un nouveau</span>
              <div style="display: flex; gap: 8px;">
                <button class="btn btn-secondary" style="padding: 6px 12px; font-size: 13px;" onclick="dmxApp.fixtureTypesManager.showCreateTypeModal()">+ Nouveau Type</button>
                <button id="delete-type-mode-btn" class="btn btn-secondary" style="padding: 6px 12px; font-size: 13px;" onclick="dmxApp.fixturesManager.toggleDeleteMode()">🗑️ Supprimer Type</button>
              </div>
            </div>
            <div id="fixture-types-grid" class="fixture-select-grid"></div>
          </div>
          
          <div class="form-row-inline compact">
            <div class="form-field">
              <label>Nom de Base (optionnel)</label>
              <input type="text" id="fixture-name" placeholder="Nom auto">
            </div>
            <div class="form-field narrow">
              <label>Adresse</label>
              <input type="number" class="drag-vertical" id="fixture-start-address" min="1" max="512" value="1">
            </div>
            <div class="form-field narrow">
              <label>Nombre</label>
              <input type="number" class="drag-vertical" id="fixture-instance-count" min="1" max="50" value="1">
            </div>
          </div>
          
          <div id="add-fixture-error" class="error-message" style="display:none"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="dmxApp.fixturesManager.closeModal('add-fixture-modal')">Terminer</button>
          <button class="btn btn-primary" onclick="dmxApp.fixturesManager.addFixture()">Ajouter</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    
    // Fermer au clic sur overlay (mais pas si on vient d'un drag)
    let dragStartedInside = false;
    const inputs = modal.querySelectorAll('input.drag-vertical, input[type="text"]');
    inputs.forEach(input => {
      input.addEventListener('mousedown', () => {
        dragStartedInside = true;
      });
      input.addEventListener('touchstart', () => {
        dragStartedInside = true;
      });
    });
    
    modal.addEventListener('click', (e) => {
      if (e.target === modal && !dragStartedInside) {
        this.closeModal('add-fixture-modal');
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
  
  // Rendre la grille de types de fixtures
  renderFixtureTypes() {
    const container = document.getElementById('fixture-types-grid');
    if (!container) return;
    
    container.innerHTML = '';
    
    // Ajouter d'abord Virtual Dimmer en premier
    const vdCard = document.createElement('div');
    vdCard.className = 'fixture-type-card virtual-dimmer-card';
    
    // Mode suppression : désactiver pour types built-in
    if (this.deleteMode) {
      vdCard.style.opacity = '0.5';
      vdCard.style.cursor = 'not-allowed';
      vdCard.onclick = () => {
        alert('Impossible de supprimer un type de fixture intégré');
      };
    } else {
      vdCard.onclick = () => this.selectFixtureType('virtualDimmer', vdCard);
    }
    
    vdCard.innerHTML = `
      <div class="fixture-type-name" style="color: #ffa500;">Virtual Dimmer</div>
      <div class="fixture-type-channels">1 canal</div>
    `;
    vdCard.dataset.channelCount = 1;
    container.appendChild(vdCard);
    
    // Puis les fixtures normales
    for (const fixtureType of store.fixtureTypes) {
      const card = document.createElement('div');
      card.className = 'fixture-type-card';
      
      // Mode suppression : onclick différent
      if (this.deleteMode) {
        // Vérifier si type built-in
        const builtInTypes = ['dimmer', 'rgb', 'rgbw', 'rgbaw'];
        const isBuiltIn = builtInTypes.includes(fixtureType.name.toLowerCase());
        
        if (isBuiltIn) {
          card.style.opacity = '0.5';
          card.style.cursor = 'not-allowed';
          card.onclick = () => {
            alert('Impossible de supprimer un type de fixture intégré');
          };
        } else {
          card.style.cursor = 'pointer';
          card.style.border = '2px solid #ff5252';
          card.onclick = () => this.deleteFixtureType(fixtureType.name);
        }
      } else {
        card.onclick = () => this.selectFixtureType(fixtureType.name, card);
      }
      
      // Les définitions sont déjà chargées dans store.fixtureTypes
      card.innerHTML = `
        <div class="fixture-type-name">${fixtureType.name}</div>
        <div class="fixture-type-channels">${fixtureType.channelCount} canaux</div>
      `;
      card.dataset.channelCount = fixtureType.channelCount;
      
      container.appendChild(card);
    }
  }
  
  // Sélectionner un type de fixture
  selectFixtureType(typeName, cardElement) {
    // Désélectionner tous
    document.querySelectorAll('.fixture-type-card').forEach(c => c.classList.remove('selected'));
    
    // Sélectionner celui-ci
    cardElement.classList.add('selected');
    this.selectedFixtureType = typeName;
    
    // Le nombre de canaux est maintenant stocké dans data-channel-count de la carte
    // Pas besoin de mettre à jour un champ séparé puisqu'il n'existe plus
  }
  
  // Réinitialiser le formulaire d'ajout de fixture
  resetAddFixtureForm() {
    // Désélectionner tous les types
    document.querySelectorAll('.fixture-type-card').forEach(c => c.classList.remove('selected'));
    this.selectedFixtureType = null;
    
    // Vider les champs
    const nameInput = document.getElementById('fixture-name');
    const instanceInput = document.getElementById('fixture-instance-count');
    const addressInput = document.getElementById('fixture-start-address');
    const errorDiv = document.getElementById('add-fixture-error');
    
    if (nameInput) nameInput.value = '';
    if (instanceInput) instanceInput.value = '1';
    
    // Calculer la prochaine adresse disponible
    const nextAddress = this.getNextAvailableAddress();
    if (addressInput) addressInput.value = nextAddress;
    
    // Cacher le message d'erreur
    if (errorDiv) errorDiv.style.display = 'none';
  }
  
  // Calculer la prochaine adresse DMX disponible
  getNextAvailableAddress() {
    if (store.setup.fixtures.length === 0) return 1;
    
    // Trouver la fixture avec la plus haute adresse de fin
    let maxEndAddress = 0;
    for (const fx of store.setup.fixtures) {
      const endAddress = fx.startAddress + fx.channelCount - 1;
      if (endAddress > maxEndAddress) {
        maxEndAddress = endAddress;
      }
    }
    
    return Math.min(maxEndAddress + 1, 512);
  }
  
  // Ajouter la fixture au setup
  async addFixture() {
    const errorDiv = document.getElementById('add-fixture-error');
    errorDiv.style.display = 'none';
    
    // Validation
    if (!this.selectedFixtureType) {
      errorDiv.textContent = 'Veuillez sélectionner un type de fixture';
      errorDiv.style.display = 'block';
      return;
    }
    
    let baseName = document.getElementById('fixture-name').value.trim();
    
    // Si aucun nom n'est spécifié, utiliser le type de fixture
    if (!baseName) {
      baseName = this.selectedFixtureType === 'virtualDimmer' ? 'VD' : this.selectedFixtureType;
    }
    
    // Cas spécial : Virtual Dimmer
    if (this.selectedFixtureType === 'virtualDimmer') {
      const instanceCount = parseInt(document.getElementById('fixture-instance-count').value);
      
      if (instanceCount < 1 || instanceCount > 50) {
        errorDiv.textContent = 'Nombre d\'instances invalide (1-50)';
        errorDiv.style.display = 'block';
        return;
      }
      
      const timestamp = Date.now();
      const isAutoName = document.getElementById('fixture-name').value.trim() === '';
      
      for (let i = 0; i < instanceCount; i++) {
        let instanceName;
        if (instanceCount > 1) {
          instanceName = isAutoName ? `${baseName} #${i + 1}` : `${baseName} ${i + 1}`;
        } else {
          instanceName = isAutoName ? `${baseName} #1` : baseName;
        }
        
        const newVD = {
          id: `vd_${timestamp}_${i}`,
          type: 'virtualDimmer',
          name: instanceName,
          startAddress: 0,  // Pas d'adresse DMX
          channelCount: 1,
          params: { dimmer: 255 },  // Valeur par défaut
          vdTargets: [],  // Cibles du virtual dimmer
          d1: true,  // Visible sur DESK 1 par défaut
          d2: false  // Pas visible sur DESK 2 par défaut
        };
        
        store.setup.fixtures.push(newVD);
      }
      
      await this.api.saveSetup();
      this.resetAddFixtureForm();
      window.dmxApp.renderFixtures();
      
      debug.info(`✅ ${instanceCount} Virtual Dimmer(s) ajouté(s)`);
      return;
    }
    
    // Validation pour fixtures normales
    const startAddress = parseInt(document.getElementById('fixture-start-address').value);
    const instanceCount = parseInt(document.getElementById('fixture-instance-count').value);
    
    // Récupérer le nombre de canaux depuis le type sélectionné
    const selectedCard = document.querySelector('.fixture-type-card.selected');
    const channelCount = selectedCard ? parseInt(selectedCard.dataset.channelCount) : 0;
    
    if (startAddress < 1 || startAddress > 512) {
      errorDiv.textContent = 'Adresse de départ invalide (1-512)';
      errorDiv.style.display = 'block';
      return;
    }
    
    if (instanceCount < 1 || instanceCount > 50) {
      errorDiv.textContent = 'Nombre d\'instances invalide (1-50)';
      errorDiv.style.display = 'block';
      return;
    }
    
    // Vérifier que toutes les instances tiennent dans l'univers DMX
    const totalChannels = instanceCount * channelCount;
    const endAddress = startAddress + totalChannels - 1;
    
    if (endAddress > 512) {
      errorDiv.textContent = `Les ${instanceCount} fixtures dépassent le canal 512 (fin: ${endAddress})`;
      errorDiv.style.display = 'block';
      return;
    }
    
    // Créer les fixtures (une par instance)
    const timestamp = Date.now();
    const isAutoName = document.getElementById('fixture-name').value.trim() === '';
    
    for (let i = 0; i < instanceCount; i++) {
      // Format: "RGB #1", "RGB #2" pour les noms auto, ou "MyName 1", "MyName 2" pour les noms personnalisés
      let instanceName;
      if (instanceCount > 1) {
        instanceName = isAutoName ? `${baseName} #${i + 1}` : `${baseName} ${i + 1}`;
      } else {
        instanceName = isAutoName ? `${baseName} #1` : baseName;
      }
      const instanceAddress = startAddress + (i * channelCount);
      
      const newFixture = {
        id: `fx_${timestamp}_${i}`,
        type: this.selectedFixtureType,
        name: instanceName,
        startAddress: instanceAddress,
        channelCount: channelCount,
        d1: true,  // Visible sur DESK 1 par défaut
        d2: false  // Pas visible sur DESK 2 par défaut
      };
      
      // Ajouter au store
      store.setup.fixtures.push(newFixture);
    }
    
    // Sauvegarder
    await this.api.saveSetup();
    
    // Rafraîchir la vue
    window.renderFixtures();
    
    // Réinitialiser le formulaire pour permettre l'ajout d'une autre fixture
    this.resetAddFixtureForm();
  }
  
  // Supprimer une fixture
  async removeFixture(fixtureId) {
    // Retirer du store
    store.setup.fixtures = store.setup.fixtures.filter(f => f.id !== fixtureId);
    
    // Sauvegarder
    await this.api.saveSetup();
    
    // Rafraîchir la vue
    window.renderFixtures();
  }
  
  // Déplacer une fixture (réorganiser)
  async moveFixture(fixtureId, direction) {
    const fixtures = store.setup.fixtures;
    const currentIndex = fixtures.findIndex(f => f.id === fixtureId);
    
    if (currentIndex === -1) return;
    
    const newIndex = currentIndex + direction;
    
    // Vérifier les bornes
    if (newIndex < 0 || newIndex >= fixtures.length) return;
    
    // Échanger les fixtures
    const temp = fixtures[currentIndex];
    fixtures[currentIndex] = fixtures[newIndex];
    fixtures[newIndex] = temp;
    
    // Sauvegarder
    await this.api.saveSetup();
    
    // Rafraîchir la vue
    window.renderFixtures();
  }
  
  // Éditer le nom d'une fixture (inline)
  startEditFixtureName(fixtureId) {
    const nameElement = document.querySelector(`.fixture-name[data-fixture-id="${fixtureId}"]`);
    if (!nameElement) return;
    
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fixture) return;
    
    const originalName = fixture.name;
    
    // Créer l'input
    const input = document.createElement('input');
    input.type = 'text';
    input.value = originalName;
    input.style.width = '100%';
    
    // Remplacer le contenu
    nameElement.textContent = '';
    nameElement.appendChild(input);
    input.focus();
    input.select();
    
    // Fonction de validation
    const validate = async () => {
      const newName = input.value.trim();
      if (newName && newName !== originalName) {
        fixture.name = newName;
        await this.api.saveSetup();
      }
      window.renderFixtures();
    };
    
    // Fonction d'annulation
    const cancel = () => {
      window.renderFixtures();
    };
    
    // Écouter les événements
    input.addEventListener('blur', validate);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        validate();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      }
    });
  }
  
  // Fermer modal
  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('active');
    }
  }
  
  // Initialiser le drag vertical sur les inputs numériques
  initDragVertical() {
    try {
      const modal = document.getElementById('add-fixture-modal');
      if (!modal) return;
      
      const inputs = modal.querySelectorAll('.drag-vertical');
      if (!inputs || inputs.length === 0) return;
      
      inputs.forEach(input => {
        if (!input || !input.tagName || input.tagName !== 'INPUT') return;
        
        let isDragging = false;
        let hasMoved = false;
        let startY = 0;
        let startValue = 0;
        const sensitivity = 3; // Plus le nombre est grand, moins c'est sensible
        const dragThreshold = 5; // Pixels minimum pour déclencher le drag
        
        try {
          input.style.cursor = 'ns-resize';
        } catch (e) {
          return;
        }
        
        const onMouseDown = (e) => {
          // Ne capturer que si ce n'est pas déjà en mode édition
          if (document.activeElement === input) return;
          
          isDragging = true;
          hasMoved = false;
          startY = e.clientY;
          startValue = parseInt(input.value) || 0;
          // Ne pas empêcher le comportement par défaut immédiatement
        };
        
        const onMouseMove = (e) => {
          if (!isDragging) return;
          
          const deltaY = Math.abs(startY - e.clientY);
          
          // Vérifier si le mouvement dépasse le seuil
          if (!hasMoved && deltaY < dragThreshold) return;
          
          // Premier mouvement significatif : activer le drag mode
          if (!hasMoved) {
            hasMoved = true;
            document.body.style.userSelect = 'none';
            input.blur(); // Retirer le focus pour éviter la sélection du texte
            e.preventDefault();
          }
          
          if (hasMoved) {
            const signedDeltaY = startY - e.clientY; // Inversé: glisser vers le haut = augmenter
            const steps = Math.floor(signedDeltaY / sensitivity);
            let newValue = startValue + steps;
            
            // Respecter min/max
            const min = parseInt(input.min) || 0;
            const max = parseInt(input.max) || 9999;
            newValue = Math.max(min, Math.min(max, newValue));
            
            try {
              if (input && input.value !== undefined) {
                input.value = newValue;
                input.dispatchEvent(new Event('input'));
              }
            } catch (e) {
              // Ignorer les erreurs
            }
          }
        };
        
        const onMouseUp = () => {
          if (isDragging) {
            isDragging = false;
            if (hasMoved) {
              document.body.style.userSelect = '';
            }
            hasMoved = false;
          }
        };
        
        input.addEventListener('mousedown', onMouseDown);
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      });
    } catch (error) {
      console.warn('Erreur dans initDragVertical:', error);
    }
  }
  
  // Toggle mode suppression de type
  toggleDeleteMode() {
    this.deleteMode = !this.deleteMode;
    const btn = document.getElementById('delete-type-mode-btn');
    const helpText = document.getElementById('fixture-type-help-text');
    
    if (this.deleteMode) {
      btn.style.backgroundColor = '#ff5252';
      btn.style.borderColor = '#ff5252';
      btn.style.color = '#fff';
      helpText.textContent = '⚠️ MODE SUPPRESSION: Cliquez sur un type pour le supprimer';
      helpText.style.color = '#ff5252';
    } else {
      btn.style.backgroundColor = '';
      btn.style.borderColor = '';
      btn.style.color = '';
      helpText.textContent = 'Sélectionnez un type existant ou créez-en un nouveau';
      helpText.style.color = '#888';
    }
    
    // Re-rendre la grille pour mettre à jour les event listeners
    this.renderFixtureTypes();
  }
  
  // Supprimer un type de fixture
  async deleteFixtureType(typeName) {
    // Vérifier si c'est un type built-in
    const builtInTypes = ['dimmer', 'rgb', 'rgbw', 'rgbaw', 'virtualDimmer'];
    if (builtInTypes.includes(typeName.toLowerCase())) {
      alert('Impossible de supprimer un type de fixture intégré');
      return;
    }
    
    // Vérifier si des fixtures utilisent ce type
    const fixturesUsingType = store.setup.fixtures.filter(f => 
      f.type.toLowerCase() === typeName.toLowerCase()
    );
    
    if (fixturesUsingType.length > 0) {
      alert(`Impossible de supprimer ce type:\n${fixturesUsingType.length} fixture(s) l'utilisent actuellement.\n\nSupprimez d'abord ces fixtures.`);
      return;
    }
    
    // Confirmation
    if (!confirm(`Voulez-vous vraiment supprimer le type "${typeName}" ?\n\nCette action est irréversible.`)) {
      return;
    }
    
    try {
      // Normaliser le nom du type (même transformation que lors de la création)
      const normalizedName = typeName.toLowerCase().replace(/\s+/g, '_');
      
      // Supprimer du serveur
      const response = await fetch(`/api/dmx/fixtures/${normalizedName}`, {
        method: 'DELETE'
      });
      
      if (response.ok) {
        debug.info('✅ Type supprimé du serveur:', typeName);
        
        // Recharger la liste complète depuis le serveur
        await this.api.loadFixtureTypes();
        
        // Rafraîchir l'affichage
        this.renderFixtureTypes();
        
        alert(`Type "${typeName}" supprimé avec succès`);
      } else {
        const errorData = await response.json().catch(() => ({error: 'Unknown error'}));
        console.error('❌ Erreur serveur:', errorData);
        alert(`Erreur lors de la suppression: ${errorData.error || 'Unknown error'}`);
      }
      
    } catch (error) {
      console.error('❌ Erreur suppression type:', error);
      alert(`Erreur réseau lors de la suppression: ${error.message}`);
    }
  }
}

