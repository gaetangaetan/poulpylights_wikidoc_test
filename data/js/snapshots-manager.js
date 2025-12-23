// Gestion des snapshots de configuration (embarqués et fichiers locaux)
import { store } from './store.js';
import { debug } from './debug.js';

export class SnapshotsManager {
  constructor(api) {
    this.api = api;
    // Initialiser le validator de manière asynchrone si disponible
    this.validator = null;
    this.validatorPromise = this._initValidator();
    this.lastImportReport = null; // Dernier rapport d'import
  }
  
  async _initValidator() {
    // Essayer un import dynamique au runtime (peut échouer si le fichier n'existe pas)
    try {
      const validatorModule = await import('./config-validator.js');
      if (validatorModule && validatorModule.ConfigValidator) {
        this.validator = new validatorModule.ConfigValidator();
        debug.info('ConfigValidator initialisé avec succès');
        return this.validator;
      }
    } catch (e) {
      debug.warn('ConfigValidator non disponible, validation désactivée:', e.message);
      return null;
    }
    return null;
  }
  
  // Créer un snapshot de la configuration actuelle
  createSnapshot() {
    return {
      version: "1.0",
      timestamp: Date.now(),
      name: `Snapshot ${new Date().toLocaleString('fr-FR')}`,
      setup: {
        fixtures: JSON.parse(JSON.stringify(store.setup.fixtures)),
        universeSize: store.setup.universeSize || 512
      },
      // Locked Channels (format sparse pour économie)
      lockedChannels: (() => {
        const locked = {};
        for (let i = 0; i < 512; i++) {
          if (store.lockedChannels[i] !== -1) {
            locked[i] = store.lockedChannels[i];
          }
        }
        return locked;
      })(),
      scenes: JSON.parse(JSON.stringify(store.scenes)),
      sceneFolders: JSON.parse(JSON.stringify(store.sceneFolders || { folders: [], order: [] })),
      sequences: JSON.parse(JSON.stringify(store.sequences)),
      sets: JSON.parse(JSON.stringify(store.sets || [])),
      currentDmxValues: [...store.dmx],
      links: JSON.parse(JSON.stringify(store.links)),
      // Les VDs sont maintenant dans store.setup.fixtures
      virtualDimmers: store.setup.fixtures
        .filter(f => (f.type || '').toLowerCase() === 'virtualdimmer')
        .map(vd => ({
          id: vd.id,
          name: vd.name,
          value: vd.params?.dimmer || 255,
          vdTargets: [...(vd.vdTargets || [])],
          d1: vd.d1 !== undefined ? vd.d1 : true,
          d2: vd.d2 !== undefined ? vd.d2 : false
        })),
      // MIDI mappings
      midiMappings: JSON.parse(JSON.stringify(store.midiMappings)),
      // Monitor 2D
      monitor2d: {
        mode: store.monitor2d.mode,
        gridWidth: store.monitor2d.gridWidth,
        gridHeight: store.monitor2d.gridHeight,
        zoom: store.monitor2d.zoom,
        fixturePositions: JSON.parse(JSON.stringify(store.monitor2d.fixturePositions)),
        dimmerColors: JSON.parse(JSON.stringify(store.monitor2d.dimmerColors)),
        floatPosition: store.monitor2d.floatPosition ? JSON.parse(JSON.stringify(store.monitor2d.floatPosition)) : null,
        floatSize: store.monitor2d.floatSize ? JSON.parse(JSON.stringify(store.monitor2d.floatSize)) : null
      },
      // Custom Desks
      customDesks: JSON.parse(JSON.stringify(store.customDesks || [])),
      currentCustomDesk: store.currentCustomDesk || 1
    };
  }
  
  // Sauvegarder un snapshot embarqué (slot 1, 2 ou 3)
  async saveEmbeddedSnapshot(slot) {
    if (slot < 1 || slot > 3) {
      console.error('Slot invalide:', slot);
      return;
    }
    
    const confirmMsg = `Sauvegarder la configuration actuelle dans le slot ${slot} ?\n\nCela écrasera la sauvegarde existante.`;
    if (!confirm(confirmMsg)) {
      return;
    }
    
    const snapshot = this.createSnapshot();
    const payload = JSON.stringify(snapshot);
    
    // Utiliser directement le mode chunked pour éviter ERR_CONNECTION_RESET
    await this.saveEmbeddedSnapshotChunked(slot, payload);
  }
  
  // Sauvegarder un snapshot en mode chunked (pour les gros fichiers)
  async saveEmbeddedSnapshotChunked(slot, payload) {
    try {
      const chunkSize = 12000;
      const totalLength = payload.length;
      const totalChunks = Math.ceil(totalLength / chunkSize);
      let offset = 0;
      let chunkIndex = 0;

      while (offset < totalLength) {
        const chunk = payload.slice(offset, offset + chunkSize);
        const mode = chunkIndex === 0 ? 'start' : 'append';
        const res = await fetch(`/api/dmx/snapshot/${slot}/chunk?mode=${mode}&index=${chunkIndex}&total=${totalChunks}`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: chunk
        });
        if (!res.ok) {
          throw new Error(`Chunk ${chunkIndex} failed`);
        }
        offset += chunkSize;
        chunkIndex++;
      }
      debug.info(`✅ Snapshot ${slot} sauvegardé (chunked)`);
      alert(`✅ Snapshot ${slot} sauvegardé avec succès`);
    } catch (error) {
      console.error('Erreur sauvegarde snapshot (chunked):', error);
      alert('Erreur lors de la sauvegarde du snapshot');
    }
  }
  
  // Charger un snapshot embarqué (slot 1, 2 ou 3)
  async loadEmbeddedSnapshot(slot) {
    if (slot < 1 || slot > 3) {
      console.error('Slot invalide:', slot);
      return;
    }
    
    const confirmMsg = `Charger la configuration du slot ${slot} ?\n\n⚠️ ATTENTION : Cela supprimera la configuration actuelle (fixtures et scènes).`;
    if (!confirm(confirmMsg)) {
      return;
    }
    
    try {
      const response = await fetch(`/api/dmx/snapshot/${slot}`);
      
      if (!response.ok) {
        if (response.status === 404) {
          alert(`Aucune sauvegarde trouvée dans le slot ${slot}`);
        } else {
          throw new Error('Erreur serveur');
        }
        return;
      }
      
      const snapshot = await response.json();
      await this.restoreSnapshot(snapshot);
      
      debug.info(`✅ Snapshot ${slot} chargé`);
    } catch (error) {
      console.error('Erreur chargement snapshot:', error);
      alert('Erreur lors du chargement');
    }
  }
  
  // Sauvegarder vers un fichier local (téléchargement)
  saveToFile() {
    // Créer un nom de fichier par défaut avec timestamp au format "2025-11-24_13h30"
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const timestamp = `${year}-${month}-${day}_${hours}h${minutes}`;
    const defaultFilename = `${timestamp}`;
    
    // Créer un modal pour la saisie du nom
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.7); z-index: 10000; display: flex; align-items: center; justify-content: center;';
    
    const modalContent = document.createElement('div');
    modalContent.style.cssText = 'background: #1a1a1a; padding: 24px; border-radius: 8px; min-width: 400px; max-width: 90%;';
    
    const title = document.createElement('h2');
    title.textContent = 'Télécharger la configuration';
    title.style.cssText = 'margin: 0 0 16px 0; color: #fff; font-size: 18px;';
    
    const label = document.createElement('label');
    label.textContent = 'Nom du fichier (sans extension) :';
    label.style.cssText = 'display: block; color: #ccc; font-size: 14px; margin-bottom: 8px;';
    
    const input = document.createElement('input');
    input.type = 'text';
    input.value = defaultFilename;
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
    
    const downloadBtn = document.createElement('button');
    downloadBtn.textContent = 'Télécharger';
    downloadBtn.style.cssText = 'padding: 8px 16px; background: #667eea; color: #fff; border: none; border-radius: 4px; cursor: pointer;';
    
    const handleDownload = () => {
      let filename = input.value.trim() || defaultFilename;
      
      // Ajouter l'extension .json si elle n'est pas présente
      if (!filename.toLowerCase().endsWith('.json')) {
        filename += '.json';
      }
      
      const snapshot = this.createSnapshot();
      const jsonStr = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      
      // Télécharger le fichier (le navigateur ouvrira la boîte de dialogue système)
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      debug.info(`✅ Configuration téléchargée: ${filename}`);
      
      // Fermer le modal
      document.body.removeChild(modal);
    };
    
    downloadBtn.onclick = handleDownload;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') {
        handleDownload();
      } else if (e.key === 'Escape') {
        document.body.removeChild(modal);
      }
    };
    
    buttonContainer.appendChild(cancelBtn);
    buttonContainer.appendChild(downloadBtn);
    
    modalContent.appendChild(title);
    modalContent.appendChild(label);
    modalContent.appendChild(input);
    modalContent.appendChild(buttonContainer);
    
    modal.appendChild(modalContent);
    document.body.appendChild(modal);
    
    // Focus sur l'input après un court délai
    setTimeout(() => input.focus(), 100);
  }
  
  // Charger depuis un fichier local (upload)
  loadFromFile() {
    const confirmMsg = `Charger une configuration depuis un fichier ?\n\n⚠️ ATTENTION : Cela supprimera la configuration actuelle (fixtures et scènes).`;
    if (!confirm(confirmMsg)) {
      return;
    }
    
    // Créer un input file temporaire
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      
      try {
        const text = await file.text();
        const snapshot = JSON.parse(text);
        
        // Valider la structure
        if (!snapshot.version || !snapshot.setup || !snapshot.scenes) {
          throw new Error('Format de fichier invalide');
        }
        
        await this.restoreSnapshot(snapshot);
        
        debug.info(`✅ Configuration chargée depuis: ${file.name}`);
      } catch (error) {
        console.error('Erreur lecture fichier:', error);
        alert(`Erreur: ${error.message}`);
      }
    };
    
    input.click();
  }
  
  // Restaurer un snapshot (commun aux deux types)
  async restoreSnapshot(snapshot) {
    debug.info('🔄 Restauration du snapshot...');
    
    // VALIDATION ET MIGRATION (si validator disponible)
    let cleanConfig = snapshot;
    let report = { 
      success: true, 
      warnings: [], 
      errors: [], 
      migrations: [],
      stats: {
        fixturesProcessed: snapshot?.setup?.fixtures?.length || 0,
        scenesProcessed: snapshot?.scenes?.length || 0,
        sequencesProcessed: snapshot?.sequences?.length || 0
      }
    };
    
    // Attendre que le validator soit initialisé si nécessaire
    if (!this.validator) {
      await this.validatorPromise;
    }
    
    if (this.validator) {
      try {
        const validationResult = await this.validator.validateAndMigrate(snapshot);
        cleanConfig = validationResult.cleanConfig;
        report = validationResult.report;
        
        if (!report.success || !cleanConfig) {
          alert('❌ Erreur critique lors de la validation de la configuration');
          this.showImportReport(report);
          return;
        }
      } catch (e) {
        debug.warn('Erreur lors de la validation, utilisation du snapshot original', e);
        // Continuer avec le snapshot original en cas d'erreur de validation
      }
    } else {
      debug.info('Validation désactivée (ConfigValidator non disponible), utilisation directe du snapshot');
    }
    
    // Sauvegarder le rapport pour affichage ultérieur
    this.lastImportReport = report;
    
    // Utiliser la configuration validée et migrée
    snapshot = cleanConfig;
    
    // 1. Supprimer tout
    store.setup.fixtures = [];
    store.scenes = [];
    store.sequences = [];
    store.sets = [];
    store.dmx = new Array(512).fill(0);
    store.links = [];
    
    // 2. Restaurer le setup (les VDs sont déjà dans fixtures après validation)
    store.setup.fixtures = JSON.parse(JSON.stringify(snapshot.setup.fixtures));
    store.setup.universeSize = snapshot.setup.universeSize || 512;
    
    // 2bis. Restaurer les locked channels
    store.lockedChannels.fill(-1); // Réinitialiser à -1
    if (snapshot.lockedChannels) {
      for (const [channel, value] of Object.entries(snapshot.lockedChannels)) {
        const ch = parseInt(channel, 10);
        if (ch >= 0 && ch < 512) {
          store.lockedChannels[ch] = value;
        }
      }
    }
    
    // 3. Restaurer les scènes
    store.scenes = JSON.parse(JSON.stringify(snapshot.scenes));
    
    // 3bis. Restaurer les dossiers de scènes
    if (snapshot.sceneFolders) {
      store.sceneFolders = JSON.parse(JSON.stringify(snapshot.sceneFolders));
      debug.verbose('📁 Dossiers de scènes restaurés:', store.sceneFolders.folders.length, 'dossiers');
    } else {
      store.sceneFolders = { folders: [], order: [] };
    }
    
    // 3ter. Restaurer les séquences
    if (snapshot.sequences) {
      store.sequences = JSON.parse(JSON.stringify(snapshot.sequences));
    }
    
    // 3ter. Restaurer les sets
    if (snapshot.sets) {
      store.sets = JSON.parse(JSON.stringify(snapshot.sets));
    }
    
    // 3quater. Restaurer les links
    if (snapshot.links) {
      store.links = JSON.parse(JSON.stringify(snapshot.links));
    }
    
    // 3quater. Restaurer les virtualDimmers (s'ils sont stockés séparément dans le snapshot)
    // NOTE: Après validation, les VDs devraient déjà être dans setup.fixtures, mais on vérifie quand même
    if (snapshot.virtualDimmers && Array.isArray(snapshot.virtualDimmers)) {
      // Supprimer d'abord les VDs existants (au cas où) - utiliser comparaison insensible à la casse
      store.setup.fixtures = store.setup.fixtures.filter(f => (f.type || '').toLowerCase() !== 'virtualdimmer');
      
      // Ajouter les VDs du snapshot avec type normalisé en minuscules
      snapshot.virtualDimmers.forEach((vd, index) => {
        const vdFixture = {
          id: vd.id,
          type: 'virtualdimmer', // CORRECTION: utiliser minuscules pour cohérence
          name: vd.name,
          startAddress: 0,
          channelCount: 0, // CORRECTION: utiliser 0 au lieu de 1
          params: { dimmer: vd.value || 255 },
          vdTargets: vd.vdTargets || vd.targets || [],
          d1: vd.d1 !== undefined ? vd.d1 : true,
          d2: vd.d2 !== undefined ? vd.d2 : false
        };
        
        store.setup.fixtures.push(vdFixture);
      });
    }
    
    // 3quinquies. Restaurer les mappings MIDI
    if (snapshot.midiMappings) {
      store.midiMappings = JSON.parse(JSON.stringify(snapshot.midiMappings));
    } else {
      // Réinitialiser si pas présent
      store.midiMappings = { faders: {}, scenes: {} };
    }
    
    // 3sexies. Restaurer le monitor 2D
    if (snapshot.monitor2d) {
      store.monitor2d.mode = snapshot.monitor2d.mode || 'off';
      store.monitor2d.gridWidth = snapshot.monitor2d.gridWidth || 12;
      store.monitor2d.gridHeight = snapshot.monitor2d.gridHeight || 8;
      store.monitor2d.zoom = snapshot.monitor2d.zoom || 1;
      store.monitor2d.fixturePositions = JSON.parse(JSON.stringify(snapshot.monitor2d.fixturePositions || {}));
      store.monitor2d.dimmerColors = JSON.parse(JSON.stringify(snapshot.monitor2d.dimmerColors || {}));
      store.monitor2d.floatPosition = snapshot.monitor2d.floatPosition ? JSON.parse(JSON.stringify(snapshot.monitor2d.floatPosition)) : null;
      store.monitor2d.floatSize = snapshot.monitor2d.floatSize ? JSON.parse(JSON.stringify(snapshot.monitor2d.floatSize)) : null;
    } else {
      // CORRECTION : Réinitialiser monitor2d si absent du snapshot (éviter persistance de valeurs anciennes)
      store.monitor2d = {
        mode: 'off',
        floatPosition: { x: 100, y: 100 },
        floatSize: { width: 800, height: 600 },
        gridWidth: 12,
        gridHeight: 8,
        zoom: 1,
        fixturePositions: {},
        dimmerColors: {}
      };
    }
    
    // 3sexto. Restaurer les custom desks
    if (snapshot.customDesks && Array.isArray(snapshot.customDesks)) {
      store.customDesks = JSON.parse(JSON.stringify(snapshot.customDesks));
    } else {
      // CORRECTION : Réinitialiser customDesks si absent du snapshot (éviter persistance de valeurs anciennes)
      store.customDesks = [
        { id: 'custom1', name: 'Custom 1', width: 1920, height: 1080, gridSize: 10, elements: [] },
        { id: 'custom2', name: 'Custom 2', width: 1536, height: 2048, gridSize: 10, elements: [] },
        { id: 'custom3', name: 'Custom 3', width: 1125, height: 2436, gridSize: 10, elements: [] }
      ];
    }
    if (snapshot.currentCustomDesk) {
      store.currentCustomDesk = snapshot.currentCustomDesk;
    } else {
      // CORRECTION : Réinitialiser currentCustomDesk si absent du snapshot
      store.currentCustomDesk = 1;
    }
    
    // 4. Restaurer les valeurs DMX si présentes
    if (snapshot.currentDmxValues && Array.isArray(snapshot.currentDmxValues)) {
      for (let i = 0; i < 512; i++) {
        store.dmx[i] = snapshot.currentDmxValues[i] || 0;
      }
      
      // Envoyer les valeurs au serveur
      if (this.api.ws && this.api.ws.readyState === WebSocket.OPEN) {
        // Envoyer en batch
        const deltas = [];
        for (let i = 0; i < 512; i++) {
          if (store.dmx[i] > 0) {
            deltas.push({ ch: i + 1, val: store.dmx[i] });
          }
        }
        
        if (deltas.length > 0) {
          this.api.ws.send(JSON.stringify({
            type: 'batch',
            deltas: deltas
          }));
        }
      }
    }
    
    // 5. Sauvegarder sur l'ESP32
    await this.api.saveSetup();
    
    // Utiliser directement le mode chunked pour les scènes (éviter ERR_CONNECTION_RESET)
    const scenesPayload = JSON.stringify({version: '1.0', scenes: store.scenes});
    await this.api.saveScenesChunked(scenesPayload);
    
    await this.api.saveSequences();
    await this.api.saveSets();
    await this.api.saveLinks();
    await this.api.saveVirtualDimmers();
    await this.api.saveMidiMappings();
    
    // Sauvegarder la config monitor 2D
    if (window.dmxApp && window.dmxApp.monitor2dManager) {
      await window.dmxApp.monitor2dManager.save();
    }
    
    // 6. Rafraîchir l'interface
    if (window.dmxApp && window.dmxApp.renderFixtures) {
      window.dmxApp.renderFixtures();
    }
    
    if (window.dmxApp && window.dmxApp.renderVirtualDimmers) {
      window.dmxApp.renderVirtualDimmers();
    }
    
    if (window.renderScenes) {
      window.renderScenes();
    }
    
    debug.info('✅ Snapshot restauré');
    
    // Afficher le rapport d'import si des migrations/warnings ont été détectés
    if (this.lastImportReport && (this.lastImportReport.migrations.length > 0 || 
        this.lastImportReport.warnings.length > 0 || 
        this.lastImportReport.errors.length > 0)) {
      setTimeout(() => this.showImportReport(this.lastImportReport), 500);
    }
  }
  
  // Afficher le modal de rapport d'import
  showImportReport(report) {
    const modal = document.getElementById('import-report-modal');
    if (!modal) return;
    
    // Statut global
    const statusDiv = document.getElementById('import-report-status');
    if (report.success) {
      const totalChanges = report.migrations.length + report.warnings.length;
      if (totalChanges === 0) {
        statusDiv.className = 'import-report-status-success';
        statusDiv.textContent = '✅ Configuration chargée sans modification';
      } else {
        statusDiv.className = 'import-report-status-warning';
        statusDiv.textContent = `⚠️ Configuration chargée avec ${totalChanges} correction(s)`;
      }
    } else {
      statusDiv.className = 'import-report-status-error';
      statusDiv.textContent = '❌ Erreur lors du chargement';
    }
    
    // Statistiques
    const statsDiv = document.getElementById('import-report-stats');
    statsDiv.innerHTML = '';
    // Protection défensive : s'assurer que stats existe
    const reportStats = report.stats || { fixturesProcessed: 0, scenesProcessed: 0, sequencesProcessed: 0 };
    const reportMigrations = report.migrations || [];
    const stats = [
      { value: reportStats.fixturesProcessed, label: 'Fixtures' },
      { value: reportStats.scenesProcessed, label: 'Scènes' },
      { value: reportStats.sequencesProcessed, label: 'Séquences' },
      { value: reportMigrations.length, label: 'Migrations' }
    ];
    stats.forEach(stat => {
      const card = document.createElement('div');
      card.className = 'import-stat-card';
      card.innerHTML = `
        <div class="import-stat-value">${stat.value}</div>
        <div class="import-stat-label">${stat.label}</div>
      `;
      statsDiv.appendChild(card);
    });
    
    // Migrations
    this.renderReportSection('import-report-migrations', 'Migrations & Corrections', report.migrations, (item) => {
      const div = document.createElement('div');
      div.className = `import-report-item import-report-item-${item.type}`;
      div.innerHTML = `
        <div class="import-report-item-path">${item.path}</div>
        <div class="import-report-item-details">${item.details}</div>
      `;
      return div;
    });
    
    // Warnings
    this.renderReportSection('import-report-warnings', 'Avertissements', report.warnings, (warning) => {
      const div = document.createElement('div');
      div.className = 'import-report-item import-report-item-warning';
      div.innerHTML = `<div class="import-report-item-details">${warning}</div>`;
      return div;
    });
    
    // Erreurs
    this.renderReportSection('import-report-errors', 'Erreurs', report.errors, (error) => {
      const div = document.createElement('div');
      div.className = 'import-report-item import-report-item-error';
      div.innerHTML = `<div class="import-report-item-details">${error}</div>`;
      return div;
    });
    
    // Afficher le modal
    modal.style.display = 'flex';
  }
  
  // Rendre une section du rapport
  renderReportSection(containerId, title, items, renderer) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    container.innerHTML = '';
    
    if (!items || items.length === 0) return;
    
    const section = document.createElement('div');
    section.className = 'import-report-section';
    
    const header = document.createElement('div');
    header.className = 'import-report-section-header';
    header.innerHTML = `
      <div class="import-report-section-title">
        ${title}
        <span class="import-report-section-count">${items.length}</span>
      </div>
      <span class="import-report-section-arrow">▶</span>
    `;
    
    const content = document.createElement('div');
    content.className = 'import-report-section-content';
    
    items.forEach(item => {
      const itemEl = renderer(item);
      if (itemEl) {
        content.appendChild(itemEl);
      }
    });
    
    // Toggle collapsible
    header.onclick = () => {
      const arrow = header.querySelector('.import-report-section-arrow');
      if (content.classList.contains('expanded')) {
        content.classList.remove('expanded');
        header.classList.remove('active');
        arrow.classList.remove('expanded');
      } else {
        content.classList.add('expanded');
        header.classList.add('active');
        arrow.classList.add('expanded');
      }
    };
    
    section.appendChild(header);
    section.appendChild(content);
    container.appendChild(section);
  }
  
  // Fermer le modal de rapport
  closeImportReport() {
    const modal = document.getElementById('import-report-modal');
    if (modal) {
      modal.style.display = 'none';
    }
  }
  
  // Télécharger le rapport au format JSON
  downloadImportReport() {
    if (!this.lastImportReport) return;
    
    const blob = new Blob([JSON.stringify(this.lastImportReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import-report-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
}

