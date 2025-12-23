// Gestion des TYPES de fixtures (définitions réutilisables)
import { store } from './store.js';

export class FixtureTypesManager {
  constructor(api) {
    this.api = api;
  }
  
  // Afficher modal de création de type de fixture
  showCreateTypeModal() {
    const modal = document.getElementById('create-fixture-type-modal');
    if (!modal) {
      this.createTypeModal();
    }
    
    // Reset form
    document.getElementById('fixture-type-name').value = '';
    document.getElementById('fixture-type-channels').value = '1';
    
    document.getElementById('create-fixture-type-modal').classList.add('active');
  }
  
  // Créer le modal de création de type
  createTypeModal() {
    const modal = document.createElement('div');
    modal.id = 'create-fixture-type-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <h2>Créer un Type de Fixture</h2>
          <button class="modal-close" onclick="dmxApp.fixtureTypesManager.closeModal('create-fixture-type-modal')">×</button>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label>Nom du Type</label>
            <input type="text" id="fixture-type-name" placeholder="Ex: PAR RGB 3CH">
          </div>
          
          <div class="form-row">
            <label>Nombre de Canaux</label>
            <input type="number" id="fixture-type-channels" min="1" max="512" value="1">
          </div>
          
          <div id="create-type-error" class="error-message" style="display:none"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="dmxApp.fixtureTypesManager.closeModal('create-fixture-type-modal')">Annuler</button>
          <button class="btn btn-primary" onclick="dmxApp.fixtureTypesManager.saveType()">Créer</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    
    // Fermer au clic sur overlay
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.closeModal('create-fixture-type-modal');
      }
    });
  }
  
  // Sauvegarder le type de fixture
  async saveType() {
    const errorDiv = document.getElementById('create-type-error');
    errorDiv.style.display = 'none';
    
    // Validation
    const name = document.getElementById('fixture-type-name').value.trim();
    if (!name) {
      errorDiv.textContent = 'Veuillez entrer un nom pour le type de fixture';
      errorDiv.style.display = 'block';
      return;
    }
    
    const channelCount = parseInt(document.getElementById('fixture-type-channels').value);
    if (channelCount < 1 || channelCount > 512) {
      errorDiv.textContent = 'Nombre de canaux invalide (1-512)';
      errorDiv.style.display = 'block';
      return;
    }
    
    // Créer le fichier JSON de définition
    const typeName = name.toLowerCase().replace(/\s+/g, '_');
    
    // Vérifier si existe déjà
    if (store.fixtureTypes.includes(typeName)) {
      errorDiv.textContent = 'Ce type existe déjà';
      errorDiv.style.display = 'block';
      return;
    }
    
    // Créer la définition
    const definition = {
      name: name,
      manufacturer: "Custom",
      channels: [],
      channelCount: channelCount
    };
    
    // Générer les canaux génériques
    for (let i = 1; i <= channelCount; i++) {
      definition.channels.push({
        index: i,
        name: `Channel ${i}`,
        type: "generic",
        default: 0
      });
    }
    
    // Sauvegarder via API
    try {
      const response = await fetch(`/api/dmx/fixtures/${typeName}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(definition)
      });
      
      if (response.ok) {
        // Recharger complètement les fixture types depuis le serveur
        await this.api.loadFixtureTypes();
        
        // Fermer modal de création
        this.closeModal('create-fixture-type-modal');
        
        // Rafraîchir le modal Add Fixture s'il est ouvert
        const addFixtureModal = document.getElementById('add-fixture-modal');
        if (addFixtureModal && addFixtureModal.classList.contains('active')) {
          // Re-render la grille des types dans le modal Add Fixture
          if (window.dmxApp && window.dmxApp.fixturesManager) {
            window.dmxApp.fixturesManager.renderFixtureTypes();
          }
        }
        
        alert(`Type de fixture "${name}" créé avec succès!`);
      } else {
        errorDiv.textContent = 'Erreur lors de la sauvegarde';
        errorDiv.style.display = 'block';
      }
    } catch (err) {
      errorDiv.textContent = 'Erreur réseau: ' + err.message;
      errorDiv.style.display = 'block';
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

