// Gestion des séquences (chasers)
import { store } from './store.js';
import { debug } from './debug.js';

export class SequencesManager {
  constructor(api) {
    this.api = api;
    this.currentEditSteps = [];
  }
  
  
  // Afficher modal de création de séquence
  showCreateModal() {
    // Supprimer l'ancien modal s'il existe
    const existingModal = document.getElementById('create-sequence-modal');
    if (existingModal) {
      existingModal.remove();
    }
    
    // Créer un nouveau modal
    this.createModal();
    document.getElementById('create-sequence-modal').classList.add('active');
  }
  
  // Créer le modal de création de séquence (simplifié - édition des steps dans scenes-page)
  createModal() {
    const modal = document.createElement('div');
    modal.id = 'create-sequence-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal sequence-modal">
        <div class="modal-header">
          <h2 id="sequence-modal-title">Créer une Séquence</h2>
          <button class="modal-close" onclick="dmxApp.sequencesManager.closeModal()">×</button>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <label>Nom de la Séquence</label>
            <input type="text" id="sequence-name" placeholder="Ex: Rouge-Bleu Loop" value="Sequence ${store.sequences.length + 1}">
          </div>
          
          <div class="form-row-inline">
            <div class="form-row">
              <label>Couleur</label>
              <input type="color" id="sequence-color" value="#ff5500">
            </div>
            <div class="form-row" style="padding-top: 20px;">
              <label>
                <input type="checkbox" id="sequence-loop" checked>
                Mode Loop (sinon One-Shot)
              </label>
            </div>
          </div>
          
          <p style="margin-top: 16px; color: #aaa; font-size: 14px;">
            La séquence sera créée vide. Ajoutez des steps depuis l'onglet SCENES > SEQUENCES.
          </p>
          
          <input type="hidden" id="sequence-edit-id" value="">
          <div id="create-sequence-error" class="error-message" style="display:none"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="dmxApp.sequencesManager.closeModal()">Annuler</button>
          <button class="btn btn-primary" onclick="dmxApp.sequencesManager.saveSequence()">Créer</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    
    // Fermer au clic sur overlay
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.closeModal();
      }
    });
  }
  
  // Ouvrir l'édition de séquence (redirige vers scenes-page onglet sequences)
  editSequence(sequenceId) {
    const sequence = store.sequences.find(s => s.id === sequenceId);
    if (!sequence) return;
    
    // Basculer vers l'onglet scenes-matrix avec sous-onglet sequences
    if (window.dmxApp && window.dmxApp.switchTab) {
      window.dmxApp.switchTab('scenes-matrix');
    }
    
    // Attendre que la page soit chargée puis sélectionner la séquence
    setTimeout(() => {
      if (window.dmxApp && window.dmxApp.scenesPage) {
        window.dmxApp.scenesPage.switchTab('sequences');
        // Sélectionner la séquence après un court délai
        setTimeout(() => {
          if (window.dmxApp.scenesPage.selectSequence) {
            window.dmxApp.scenesPage.selectSequence(sequenceId);
          }
        }, 100);
      }
    }, 100);
  }
  
  
  // Sauvegarder la séquence (accepte séquences vides)
  async saveSequence() {
    const name = document.getElementById('sequence-name').value.trim();
    const color = document.getElementById('sequence-color').value;
    const loop = document.getElementById('sequence-loop').checked;
    const editId = document.getElementById('sequence-edit-id').value;
    
    if (!name) {
      alert('Veuillez entrer un nom pour la séquence');
      return;
    }
    
    let sequenceId;
    
    // Créer ou mettre à jour la séquence
    if (editId) {
      // Mode édition
      const sequence = store.sequences.find(s => s.id === editId);
      if (sequence) {
        sequence.name = name;
        sequence.color = color;
        sequence.loop = loop;
        // Ne pas écraser les steps existantes
        if (!sequence.steps) sequence.steps = [];
        sequenceId = sequence.id;
      }
    } else {
      // Mode création - créer séquence vide
      sequenceId = 'seq_' + Date.now();
      const sequence = {
        id: sequenceId,
        name: name,
        color: color,
        loop: loop,
        steps: []
      };
      store.sequences.push(sequence);
    }
    
    // Sauvegarder
    await this.api.saveSequences();
    
    // Fermer le modal
    this.closeModal();
    
    debug.info('Séquence sauvegardée:', name);
    
    // Rediriger vers l'édition des steps
    if (!editId) {
      // Nouvelle séquence: ouvrir l'éditeur
      setTimeout(() => {
        this.editSequence(sequenceId);
      }, 100);
    } else {
      // Rafraîchir l'affichage
      if (window.dmxApp && window.dmxApp.renderScenesMatrix) {
        window.dmxApp.renderScenesMatrix();
      }
      if (window.dmxApp && window.dmxApp.renderFixtures) {
        window.dmxApp.renderFixtures();
      }
    }
  }
  
  // Supprimer une séquence
  async deleteSequence(sequenceId) {
    const sequence = store.sequences.find(s => s.id === sequenceId);
    if (!sequence) return;
    
    if (!confirm(`Supprimer la séquence "${sequence.name}" ?`)) return;
    
    // Arrêter la séquence si elle est en cours
    if (store.activeSequence && store.activeSequence.id === sequenceId) {
      if (window.dmxApp && window.dmxApp.sequenceEngine) {
        window.dmxApp.sequenceEngine.stop();
      }
    }
    
    // Supprimer
    const index = store.sequences.findIndex(s => s.id === sequenceId);
    if (index !== -1) {
      store.sequences.splice(index, 1);
    }

    if (window.dmxApp && window.dmxApp.removeSequenceFromSets) {
      await window.dmxApp.removeSequenceFromSets(sequenceId);
    }
    
    // Sauvegarder
    await this.api.saveSequences();
    
    // Rafraîchir l'affichage
    if (window.dmxApp && window.dmxApp.renderScenesMatrix) {
      window.dmxApp.renderScenesMatrix();
    }
    if (window.dmxApp && window.dmxApp.renderFixtures) {
      window.dmxApp.renderFixtures();
    }
    
    debug.info('Séquence supprimée:', sequence.name);
  }
  
  // Fermer le modal
  closeModal() {
    const modal = document.getElementById('create-sequence-modal');
    if (modal) {
      modal.classList.remove('active');
    }
    
    // Réinitialiser
    this.currentEditSteps = [];
    document.getElementById('sequence-edit-id').value = '';
    document.getElementById('sequence-modal-title').textContent = 'Créer une Séquence';
  }
}

