// Importateur QLC+ vers PoulpyLights
// Version 2.0 - Refonte complète avec gestion robuste des erreurs et rapport détaillé
import { store } from './store.js';
import { debug } from './debug.js';

class QLCImporter {
  constructor(api) {
    this.api = api;
    this.fileInput = null;
    
    // Statistiques d'importation
    this.importStats = {
      imported: { fixtures: 0, scenes: 0, sequences: 0, sets: 0 },
      ignored: { EFX: 0, RGBMatrix: 0, Audio: 0, Video: 0, Show: 0, Collection: 0, Script: 0, hiddenScenes: 0, otherUniverses: 0 },
      warnings: [],
      errors: []
    };
  }

  // Réinitialiser les statistiques
  resetStats() {
    this.importStats = {
      imported: { fixtures: 0, scenes: 0, sequences: 0, sets: 0 },
      ignored: { EFX: 0, RGBMatrix: 0, Audio: 0, Video: 0, Show: 0, Collection: 0, Script: 0, hiddenScenes: 0, otherUniverses: 0 },
      warnings: [],
      errors: []
    };
  }

  // Ajouter un warning
  addWarning(message) {
    this.importStats.warnings.push(message);
    console.warn(`[QLC Import] ${message}`);
  }

  // Ajouter une erreur
  addError(message) {
    this.importStats.errors.push(message);
    console.error(`[QLC Import] ${message}`);
  }

  // Afficher le dialog de sélection de fichier
  showImportDialog() {
    if (!this.fileInput) {
      this.fileInput = document.createElement('input');
      this.fileInput.type = 'file';
      this.fileInput.accept = '.qxw';
      this.fileInput.style.display = 'none';
      document.body.appendChild(this.fileInput);
      
      this.fileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file) {
          await this.importQLCFile(file);
        }
        // Réinitialiser pour permettre de sélectionner le même fichier
        this.fileInput.value = '';
      });
    }
    
    this.fileInput.click();
  }

  // Importer le fichier QLC+ (File object, chemin LittleFS, ou XML string)
  async importQLCFile(fileOrPathOrXML) {
    // Réinitialiser les statistiques
    this.resetStats();
    
    try {
      // DÉSACTIVER les sauvegardes automatiques pendant l'import
      // pour éviter les conflits d'écriture sur scenes.json
      this.disableAutoSaves();
      
      // Lire le fichier (File object, chemin LittleFS, ou XML string direct)
      let text;
      if (typeof fileOrPathOrXML === 'string') {
        // C'est soit un chemin LittleFS, soit du XML direct
        if (fileOrPathOrXML.trim().startsWith('<?xml') || fileOrPathOrXML.trim().startsWith('<!DOCTYPE')) {
          // C'est du XML direct
          text = fileOrPathOrXML;
          console.log('[QLC Import] 📄 XML direct détecté, taille:', text.length);
        } else {
          // C'est un chemin LittleFS, charger via API
          console.log('[QLC Import] 📂 Chargement fichier LittleFS:', fileOrPathOrXML);
          const res = await fetch(`/api/qlc/import?file=${encodeURIComponent(fileOrPathOrXML)}`);
          if (!res.ok) {
            throw new Error(`Impossible de charger le fichier: ${res.status} ${res.statusText}`);
          }
          text = await res.text();
          console.log('[QLC Import] ✅ Fichier chargé, taille:', text.length, 'bytes');
        }
      } else {
        // C'est un File object, utiliser FileReader
        text = await this.readFileAsText(fileOrPathOrXML);
        console.log('[QLC Import] 📄 Fichier lu, taille:', text.length, 'bytes');
      }
      
      // Parser le XML
      console.log('[QLC Import] 🔍 Parsing XML...');
      const qlcData = this.parseQLCXML(text);
      console.log('[QLC Import] ✅ XML parsé:', {
        fixtures: qlcData.fixtures?.length || 0,
        scenes: qlcData.scenes?.length || 0,
        chasers: qlcData.chasers?.length || 0,
        sequences: qlcData.sequences?.length || 0
      });
      
      // Vider la configuration actuelle (comme "nouveau document")
      console.log('[QLC Import] 🗑️ Vidage configuration actuelle...');
      if (window.dmxApp && window.dmxApp.newDocument) {
        await window.dmxApp.newDocument(true); // skipConfirm = true pour éviter la confirmation
      }
      console.log('[QLC Import] ✅ Configuration vidée');
      
      // Convertir et valider les fixtures
      console.log('[QLC Import] 🔧 Conversion fixtures...');
      const { fixtures, fixtureWarnings } = this.convertAndValidateFixtures(qlcData.fixtures);
      console.log('[QLC Import] ✅ Fixtures converties:', fixtures.length);
      fixtureWarnings.forEach(w => this.addWarning(w));
      
      // Créer le mapping QLC ID -> Poulpy ID
      const fixtureMap = new Map();
      fixtures.forEach((fx) => {
        if (fx.qlcId !== undefined) {
          fixtureMap.set(fx.qlcId, fx.id);
          // Supprimer qlcId car ce n'est pas un champ valide dans PoulpyLights
          delete fx.qlcId;
        }
      });
      
      // Convertir les scènes (exclure les scènes Hidden)
      console.log('[QLC Import] 🎬 Conversion scènes...');
      const { scenes, sceneBaseStates, sceneIdMap, sceneFolders } = this.convertScenes(
        qlcData.scenes, 
        fixtureMap, 
        fixtures,
        qlcData.hiddenSceneIds
      );
      console.log('[QLC Import] ✅ Scènes converties:', scenes.length);
      
      // Convertir les chasers en séquences
      console.log('[QLC Import] 🔄 Conversion chasers...');
      const chaserSequences = this.convertChasers(qlcData.chasers, sceneIdMap, scenes);
      console.log('[QLC Import] ✅ Chasers convertis:', chaserSequences.length);

      // Convertir les séquences QLC+ (Sequence)
      console.log('[QLC Import] 📋 Conversion séquences...');
      const { sequences, sets } = this.convertSequences(
        qlcData.sequences,
        sceneBaseStates,
        fixtureMap,
        fixtures
      );
      console.log('[QLC Import] ✅ Séquences converties:', sequences.length, 'sets:', sets.length);

      const allSequences = chaserSequences.concat(sequences);

      // Mettre à jour les statistiques
      this.importStats.imported.fixtures = fixtures.length;
      this.importStats.imported.scenes = scenes.length;
      this.importStats.imported.sequences = allSequences.length;
      this.importStats.imported.sets = sets.length;
      
      // Charger dans la console avec sauvegarde séquentielle
      console.log('[QLC Import] 💾 Sauvegarde dans la console...');
      await this.loadIntoConsoleWithRetry(fixtures, scenes, allSequences, sets, sceneFolders);
      console.log('[QLC Import] ✅ Sauvegarde terminée');
      
      // Afficher rapport de conversion détaillé
      this.showImportReport();
      
      // Rafraîchir l'affichage
      if (window.dmxApp && window.dmxApp.renderFixtures) {
        window.dmxApp.renderFixtures();
      }
      if (window.renderScenes) {
        window.renderScenes();
      }
      if (window.dmxApp && window.dmxApp.renderScenesMatrix) {
        window.dmxApp.renderScenesMatrix();
      }
      
    } catch (error) {
      console.error('Erreur import QLC+:', error);
      this.addError(error.message);
      
      // Supprimer le message de chargement en cas d'erreur
      const loadingToast = document.getElementById('qlc-import-toast');
      if (loadingToast) {
        loadingToast.remove();
      }
      
      // Ne pas afficher de message d'erreur visuel pour les imports automatiques (via console.error uniquement)
      console.error(`[QLC Import] ❌ Erreur lors de l'import: ${error.message}`);
    } finally {
      // RÉACTIVER les sauvegardes automatiques
      this.enableAutoSaves();
    }
  }

  // Désactiver les sauvegardes automatiques (debounces)
  disableAutoSaves() {
    console.log('[QLC Import] 🔒 Désactivation des sauvegardes automatiques');
    
    // Annuler tous les debounces en cours dans scenes-page
    if (window.dmxApp && window.dmxApp.scenesManager && window.dmxApp.scenesManager.saveDebounceTimers) {
      const timers = window.dmxApp.scenesManager.saveDebounceTimers;
      for (const key in timers) {
        if (timers[key]) {
          clearTimeout(timers[key]);
          delete timers[key];
        }
      }
    }
    
    // Marquer l'import comme en cours pour empêcher de nouvelles sauvegardes
    this._importInProgress = true;
    
    // Patcher temporairement les méthodes de sauvegarde si elles existent
    if (window.dmxApp && window.dmxApp.scenesManager) {
      const scenesManager = window.dmxApp.scenesManager;
      if (scenesManager.debouncedPersistScenes && !scenesManager._originalDebouncedPersistScenes) {
        scenesManager._originalDebouncedPersistScenes = scenesManager.debouncedPersistScenes;
        scenesManager.debouncedPersistScenes = () => {
          console.log('[QLC Import] ⏸️ Sauvegarde automatique ignorée (import en cours)');
        };
      }
    }
  }

  // Réactiver les sauvegardes automatiques
  enableAutoSaves() {
    console.log('[QLC Import] 🔓 Réactivation des sauvegardes automatiques');
    this._importInProgress = false;
    
    // Restaurer les méthodes originales
    if (window.dmxApp && window.dmxApp.scenesManager) {
      const scenesManager = window.dmxApp.scenesManager;
      if (scenesManager._originalDebouncedPersistScenes) {
        scenesManager.debouncedPersistScenes = scenesManager._originalDebouncedPersistScenes;
        delete scenesManager._originalDebouncedPersistScenes;
      }
    }
  }

  // Lire un fichier comme texte
  readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = (e) => reject(new Error('Impossible de lire le fichier'));
      reader.readAsText(file);
    });
  }

  // Parser le XML QLC+
  parseQLCXML(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    
    // Vérifier erreur de parsing
    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      throw new Error('Erreur de parsing XML: ' + parseError.textContent);
    }
    
    // Namespace QLC+
    const namespace = 'http://www.qlcplus.org/Workspace';
    
    // Helper pour obtenir les éléments avec ou sans namespace
    const getElements = (parent, tagName) => {
      const withNS = parent.getElementsByTagNameNS(namespace, tagName);
      if (withNS.length > 0) return withNS;
      return parent.getElementsByTagName(tagName);
    };
    
    const getTextContent = (parent, tagName) => {
      const elements = getElements(parent, tagName);
      if (elements.length > 0) {
        return elements[0].textContent;
      }
      return null;
    };
    
    // Types de fonctions non supportées à comptabiliser
    const unsupportedTypes = ['EFX', 'RGBMatrix', 'Audio', 'Video', 'Show', 'Collection', 'Script'];
    
    // Extraire les fixtures
    const fixtures = [];
    let fixtureNodes = doc.getElementsByTagNameNS(namespace, 'Fixture');
    if (fixtureNodes.length === 0) {
      fixtureNodes = doc.getElementsByTagName('Fixture');
    }
    
    const isEngineFixture = (node) => {
      const parent = node?.parentNode || null;
      if (!parent) return false;
      const name = (parent.localName || parent.tagName || '').toLowerCase();
      return name === 'engine';
    };

    for (let i = 0; i < fixtureNodes.length; i++) {
      const fx = fixtureNodes[i];

      if (!isEngineFixture(fx)) {
        continue;
      }
      
      const universe = parseInt(getTextContent(fx, 'Universe') || '0');
      
      // Filtrer uniquement Universe 0
      if (universe !== 0) {
        this.importStats.ignored.otherUniverses++;
        continue;
      }
      
      fixtures.push({
        id: parseInt(getTextContent(fx, 'ID') || '0'),
        name: getTextContent(fx, 'Name') || '',
        mode: getTextContent(fx, 'Mode') || '',
        model: getTextContent(fx, 'Model') || '',
        // QLC+ utilise des adresses 0-511, on ajoute +1 pour obtenir 1-512 (DMX standard)
        address: parseInt(getTextContent(fx, 'Address') || '0') + 1,
        channels: parseInt(getTextContent(fx, 'Channels') || '1'),
        universe: universe
      });
    }
    
    // Collecter les IDs des scènes cachées (Hidden="True")
    const hiddenSceneIds = new Set();
    
    // Extraire les scènes et détecter les types non supportés
    const scenes = [];
    const sequences = [];
    const chasers = [];
    const functionNodes = getElements(doc, 'Function');
    
    for (let i = 0; i < functionNodes.length; i++) {
      const func = functionNodes[i];
      const type = func.getAttribute('Type');
      const isHidden = func.getAttribute('Hidden') === 'True';
      
      // Comptabiliser les types non supportés
      if (unsupportedTypes.includes(type)) {
        this.importStats.ignored[type] = (this.importStats.ignored[type] || 0) + 1;
        continue;
      }
      
      if (type === 'Scene') {
        const sceneId = parseInt(func.getAttribute('ID') || '0');
        const sceneName = func.getAttribute('Name') || '';
        const scenePath = func.getAttribute('Path') || '';
        
        // Marquer les scènes cachées
        if (isHidden) {
          hiddenSceneIds.add(sceneId);
          this.importStats.ignored.hiddenScenes++;
        }
        
        // Extraire Speed (FadeIn)
        const speedNodes = getElements(func, 'Speed');
        let fadeIn = 0;
        if (speedNodes.length > 0) {
          fadeIn = parseInt(speedNodes[0].getAttribute('FadeIn') || '0');
        }
        
        // Extraire les valeurs de fixtures
        const fixtureVals = [];
        const fixtureValNodes = getElements(func, 'FixtureVal');
        for (let j = 0; j < fixtureValNodes.length; j++) {
          const fv = fixtureValNodes[j];
          const fixtureId = parseInt(fv.getAttribute('ID') || '0');
          const valuesText = fv.textContent || '';
          
          // Parser format: channel,value,channel,value,...
          const values = valuesText.split(',').map(v => parseInt(v.trim()) || 0);
          
          fixtureVals.push({
            fixtureId: fixtureId,
            values: values
          });
        }
        
        scenes.push({
          id: sceneId,
          name: sceneName,
          path: scenePath,
          fadeIn: fadeIn,
          fixtureVals: fixtureVals,
          hidden: isHidden
        });
        
      } else if (type === 'Chaser') {
        const chaserId = parseInt(func.getAttribute('ID') || '0');
        const chaserName = func.getAttribute('Name') || '';
        
        // Extraire Speed
        const speedNodes = getElements(func, 'Speed');
        let fadeIn = 0;
        if (speedNodes.length > 0) {
          fadeIn = parseInt(speedNodes[0].getAttribute('FadeIn') || '0');
        }
        
        // Extraire RunOrder
        const runOrderNodes = getElements(func, 'RunOrder');
        const runOrder = runOrderNodes.length > 0 ? runOrderNodes[0].textContent : 'Loop';
        
        // Extraire SpeedModes
        const speedModesNodes = getElements(func, 'SpeedModes');
        const speedModes = speedModesNodes.length > 0 ? {
          fadeIn: speedModesNodes[0].getAttribute('FadeIn') || 'Common',
          fadeOut: speedModesNodes[0].getAttribute('FadeOut') || 'Common',
          duration: speedModesNodes[0].getAttribute('Duration') || 'Common'
        } : { fadeIn: 'Common', fadeOut: 'Common', duration: 'Common' };
        
        // Extraire les steps
        const steps = [];
        const stepNodes = getElements(func, 'Step');
        for (let j = 0; j < stepNodes.length; j++) {
          const step = stepNodes[j];
          const functionId = parseInt(step.textContent || '0');
          const stepFadeIn = parseInt(step.getAttribute('FadeIn') || '0');
          const stepHold = parseInt(step.getAttribute('Hold') || '0');
          const stepFadeOut = parseInt(step.getAttribute('FadeOut') || '0');
          
          steps.push({
            functionId: functionId,
            fadeIn: speedModes.fadeIn === 'Common' ? fadeIn : stepFadeIn,
            hold: Math.max(100, stepHold),
            fadeOut: stepFadeOut
          });
        }
        
        chasers.push({
          id: chaserId,
          name: chaserName,
          runOrder: runOrder,
          steps: steps
        });
        
      } else if (type === 'Sequence') {
        const sequenceId = parseInt(func.getAttribute('ID') || '0');
        const sequenceName = func.getAttribute('Name') || '';
        const boundScene = parseInt(func.getAttribute('BoundScene') || '-1');
        const speedNodes = getElements(func, 'Speed');
        let fadeIn = 0;
        if (speedNodes.length > 0) {
          fadeIn = parseInt(speedNodes[0].getAttribute('FadeIn') || '0');
        }

        const runOrderNodes = getElements(func, 'RunOrder');
        const runOrder = runOrderNodes.length > 0 ? runOrderNodes[0].textContent : 'Loop';

        const stepNodes = getElements(func, 'Step');
        const steps = [];
        for (let j = 0; j < stepNodes.length; j++) {
          const step = stepNodes[j];
          const stepFadeIn = parseInt(step.getAttribute('FadeIn') || fadeIn || '0');
          const stepHold = parseInt(step.getAttribute('Hold') || '0');
          const overridesText = (step.textContent || '').trim();
          const valuesAttr = step.getAttribute('Values') || '';

          const overrideEntries = [];
          if (overridesText.length > 0) {
            const tokens = overridesText.split(':');
            for (let t = 0; t < tokens.length - 1; t += 2) {
              const fixtureId = parseInt(tokens[t] || '0');
              const valueString = tokens[t + 1] || '';
              const valueParts = valueString.split(',').map(v => parseInt(v.trim()) || 0);
              if (!Number.isNaN(fixtureId) && valueParts.length > 0) {
                overrideEntries.push({
                  fixtureId,
                  values: valueParts
                });
              }
            }
          }

          steps.push({
            fadeIn: stepFadeIn,
            hold: Math.max(100, stepHold),
            mode: valuesAttr,
            overrides: overrideEntries
          });
        }

        sequences.push({
          id: sequenceId,
          name: sequenceName,
          boundSceneId: boundScene,
          fadeIn,
          runOrder,
          steps
        });
      }
    }
    
    return { fixtures, scenes, chasers, sequences, hiddenSceneIds };
  }

  // Convertir et valider les fixtures QLC+ vers PoulpyLights
  convertAndValidateFixtures(qlcFixtures) {
    const timestamp = Date.now();
    const fixtures = [];
    const warnings = [];
    let fixtureIndex = 0;
    
    // Map pour détecter les chevauchements de canaux
    const channelUsage = new Map(); // channel -> fixture name
    
    qlcFixtures.forEach((qlcFx) => {
      // Validation de l'adresse
      if (qlcFx.address < 1 || qlcFx.address > 512) {
        warnings.push(`Fixture "${qlcFx.name}": adresse invalide ${qlcFx.address}, ignorée`);
        return;
      }
      
      const endAddress = qlcFx.address + qlcFx.channels - 1;
      if (endAddress > 512) {
        warnings.push(`Fixture "${qlcFx.name}": adresse + canaux (${endAddress}) dépasse 512, ignorée`);
        return;
      }
      
      // Vérifier les chevauchements de canaux
      let hasOverlap = false;
      for (let ch = qlcFx.address; ch <= endAddress; ch++) {
        if (channelUsage.has(ch)) {
          warnings.push(`Fixture "${qlcFx.name}": canal ${ch} déjà utilisé par "${channelUsage.get(ch)}"`);
          hasOverlap = true;
        }
      }
      
      // Marquer les canaux comme utilisés (même en cas de chevauchement, on importe quand même)
      for (let ch = qlcFx.address; ch <= endAddress; ch++) {
        channelUsage.set(ch, qlcFx.name);
      }
      
      // Déterminer le type
      let type = 'Dimmer';
      if (qlcFx.mode === 'RGB' && qlcFx.channels === 3) {
        type = 'RGB';
      } else if (qlcFx.channels === 1) {
        type = 'Dimmer';
      } else {
        // Pour tous les autres types, créer une fixture générique avec N canaux
        type = `generic-${qlcFx.channels}`;
      }
      
      // Générer ID unique
      const id = `fixture_${timestamp}_${fixtureIndex}`;
      
      // Initialiser params selon le type
      let params = {};
      if (type === 'Dimmer') {
        params = { Intensity: 0 };
      } else if (type === 'RGB') {
        params = { Red: 0, Green: 0, Blue: 0 };
      } else if (type.startsWith('generic-')) {
        params = {};
        for (let i = 1; i <= qlcFx.channels; i++) {
          params[`ch${i}`] = 0;
        }
      }
      
      const fixture = {
        id: id,
        type: type,
        name: qlcFx.name,
        startAddress: qlcFx.address,
        channelCount: qlcFx.channels,
        params: params,
        d1: true,
        d2: false,
        qlcId: qlcFx.id
      };
      fixtures.push(fixture);
      
      fixtureIndex++;
    });
    
    return { fixtures, fixtureWarnings: warnings };
  }

  // Convertir les scènes QLC+ vers PoulpyLights
  convertScenes(qlcScenes, fixtureMap, fixtures, hiddenSceneIds) {
    const timestamp = Date.now();
    const scenes = [];
    const sceneBaseStates = new Map();
    const sceneIdMap = new Map();
    
    // Extraire les dossiers de scènes depuis les paths
    const folderSet = new Set();
    
    // Créer un Map pour accès rapide aux fixtures par ID
    const fixtureById = new Map();
    fixtures.forEach(fx => fixtureById.set(fx.id, fx));
    
    qlcScenes.forEach((qlcScene) => {
      const sceneId = `scene_${timestamp}_${qlcScene.id}`;
      const fixtureStates = {};
      
      // Toujours créer le mapping et les baseStates pour les Sequences/Chasers
      sceneIdMap.set(qlcScene.id, sceneId);
      
      // Convertir chaque FixtureVal
      qlcScene.fixtureVals.forEach((fv) => {
        // Ignorer les fixtures vides
        if (!fv.values || fv.values.length === 0) {
          return;
        }
        
        const poulpyFixtureId = fixtureMap.get(fv.fixtureId);
        if (!poulpyFixtureId) {
          return;
        }
        
        const fixture = fixtureById.get(poulpyFixtureId);
        if (!fixture) {
          return;
        }
        
        const states = this.mapFixtureValuesForType(fixture, fv.values);
        if (Object.keys(states).length > 0) {
          fixtureStates[poulpyFixtureId] = states;
        }
      });
      
      // Stocker l'état de base pour les Sequences (même pour les scènes cachées)
      sceneBaseStates.set(qlcScene.id, this.cloneFixtureStates(fixtureStates));
      
      // Ne pas ajouter les scènes cachées à la liste des scènes visibles
      if (hiddenSceneIds.has(qlcScene.id)) {
        return;
      }
      
      // Extraire le dossier depuis le path
      if (qlcScene.path) {
        folderSet.add(qlcScene.path);
      }
      
      // Générer couleur automatique si RGB
      let color = this.generateSceneColor(qlcScene.id);
      const rgbStates = Object.values(fixtureStates).find(s => s.Red !== undefined || s.Green !== undefined || s.Blue !== undefined);
      if (rgbStates && rgbStates.Red !== undefined && rgbStates.Green !== undefined && rgbStates.Blue !== undefined) {
        if (rgbStates.Red > 0 || rgbStates.Green > 0 || rgbStates.Blue > 0) {
          const r = Math.min(255, Math.max(0, rgbStates.Red || 0));
          const g = Math.min(255, Math.max(0, rgbStates.Green || 0));
          const b = Math.min(255, Math.max(0, rgbStates.Blue || 0));
          color = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
        }
      }
      
      const activeParams = this.buildActiveParamsForFixtureStates(fixtureStates, fixtureById);
      
      scenes.push({
        id: sceneId,
        name: qlcScene.name,
        color: color,
        fadeTime: qlcScene.fadeIn,
        fixtureStates: fixtureStates,
        activeParams: activeParams,
        folder: qlcScene.path || '',
        d1: true,
        d2: false
      });
    });
    
    // Construire sceneFolders
    const folders = [...folderSet].sort();
    const sceneFolders = {
      folders: folders,
      order: folders
    };
    
    return { scenes, sceneBaseStates, sceneIdMap, sceneFolders };
  }

  // Convertir les chasers QLC+ en séquences PoulpyLights
  convertChasers(qlcChasers, sceneMap, scenes) {
    const timestamp = Date.now();
    const sequences = [];
    
    qlcChasers.forEach((qlcChaser) => {
      const sequenceId = `seq_${timestamp}_${qlcChaser.id}`;
      const steps = [];
      
      qlcChaser.steps.forEach((step) => {
        const sceneId = sceneMap.get(step.functionId);
        if (!sceneId) {
          this.addWarning(`Chaser "${qlcChaser.name}": scène ID ${step.functionId} non trouvée, step ignorée`);
          return;
        }
        
        // Trouver la scène correspondante
        const scene = scenes.find(s => s.id === sceneId);
        if (!scene) {
          // La scène peut être une scène cachée, essayer de récupérer depuis sceneBaseStates
          this.addWarning(`Chaser "${qlcChaser.name}": scène ${sceneId} non visible, step peut être incomplète`);
          return;
        }
        
        // Embarquer les données de la scène
        steps.push({
          fixtureStates: JSON.parse(JSON.stringify(scene.fixtureStates || {})),
          activeParams: JSON.parse(JSON.stringify(scene.activeParams || {})),
          fadeTime: step.fadeIn,
          hold: Math.max(100, step.hold)
        });
      });
      
      if (steps.length === 0) {
        this.addWarning(`Chaser "${qlcChaser.name}": aucune step valide, ignoré`);
        return;
      }
      
      sequences.push({
        id: sequenceId,
        name: qlcChaser.name,
        color: '#ff5500',
        loop: qlcChaser.runOrder === 'Loop',
        steps: steps
      });
    });
    
    return sequences;
  }

  // Convertir les séquences QLC+ en séquences PoulpyLights
  convertSequences(qlcSequences, sceneBaseStates, fixtureMap, fixtures) {
    if (!qlcSequences || qlcSequences.length === 0) {
      return { sequences: [], sets: [] };
    }

    const timestamp = Date.now();
    const sequences = [];
    const sets = [];
    const fixtureById = new Map();
    fixtures.forEach(fx => fixtureById.set(fx.id, fx));

    qlcSequences.forEach((qlcSeq) => {
      const baseSceneState = sceneBaseStates.get(qlcSeq.boundSceneId);
      if (!baseSceneState) {
        this.addWarning(`Séquence "${qlcSeq.name}": scène de base ${qlcSeq.boundSceneId} introuvable, ignorée`);
        return;
      }

      const steps = [];

      qlcSeq.steps.forEach((step, index) => {
        const combinedState = this.cloneFixtureStates(baseSceneState);

        step.overrides.forEach((override) => {
          const poulpyFixtureId = fixtureMap.get(override.fixtureId);
          if (!poulpyFixtureId) {
            return;
          }

          const fixture = fixtureById.get(poulpyFixtureId);
          if (!fixture) {
            return;
          }

          const overrideState = this.mapFixtureValuesForType(fixture, override.values);
          if (Object.keys(overrideState).length === 0) return;

          if (!combinedState[poulpyFixtureId]) {
            combinedState[poulpyFixtureId] = {};
          }
          Object.assign(combinedState[poulpyFixtureId], overrideState);
        });

        const activeParams = this.buildActiveParamsForFixtureStates(combinedState, fixtureById);

        steps.push({
          fixtureStates: combinedState,
          activeParams: activeParams,
          fadeTime: step.fadeIn,
          hold: Math.max(100, step.hold)
        });
      });

      if (steps.length === 0) {
        this.addWarning(`Séquence "${qlcSeq.name}": aucune étape valide, ignorée`);
        return;
      }

      const sequenceId = `seq_${timestamp}_${qlcSeq.id}`;
      sequences.push({
        id: sequenceId,
        name: qlcSeq.name,
        color: '#ff5500',
        loop: qlcSeq.runOrder === 'Loop',
        steps
      });

      // Créer un set pour la séquence
      sets.push({
        id: `set_${timestamp}_${qlcSeq.id}`,
        name: qlcSeq.name,
        color: '#ff5500',
        items: [{ type: 'sequence', id: sequenceId }]
      });
    });

    return { sequences, sets };
  }

  cloneFixtureStates(states) {
    return JSON.parse(JSON.stringify(states || {}));
  }

  generateSceneColor(id) {
    const colors = [
      '#667eea', '#764ba2', '#f093fb', '#4facfe',
      '#43e97b', '#fa709a', '#fee140', '#30cfd0',
      '#a8edea', '#fed6e3', '#c471f5', '#ff9a9e',
      '#fbc2eb', '#ffecd2', '#fcb69f', '#ffd89b'
    ];
    return colors[id % colors.length];
  }

  mapFixtureValuesForType(fixture, values) {
    const states = {};
    if (!fixture || !Array.isArray(values)) {
      return states;
    }

    // Initialiser tous les canaux à 0
    const fixtureType = store.fixtureTypes.find(
      ft => ft.name.toLowerCase() === fixture.type.toLowerCase()
    );
    
    if (fixtureType && fixtureType.channels) {
      fixtureType.channels.forEach(channel => {
        states[channel.name] = 0;
      });
    }

    // Appliquer les valeurs présentes
    if (fixture.type === 'Dimmer') {
      for (let i = 0; i < values.length; i += 2) {
        const channelIndex = values[i];
        const value = values[i + 1];
        if (channelIndex === 0) {
          states.Intensity = value;
        }
      }
    } else if (fixture.type === 'RGB') {
      for (let i = 0; i < values.length; i += 2) {
        const channelIndex = values[i];
        const value = values[i + 1];
        if (channelIndex === 0) states.Red = value;
        else if (channelIndex === 1) states.Green = value;
        else if (channelIndex === 2) states.Blue = value;
      }
    } else if (fixture.type.startsWith('generic-')) {
      for (let i = 0; i < values.length; i += 2) {
        const channelIndex = values[i];
        const value = values[i + 1];
        if (channelIndex >= 0 && channelIndex < fixture.channelCount) {
          states[`ch${channelIndex + 1}`] = value;
        }
      }
    }

    return states;
  }

  buildActiveParamsForFixtureStates(fixtureStates, fixtureById) {
    const activeParams = {};

    Object.entries(fixtureStates).forEach(([fixtureId, channels]) => {
      const fixture = fixtureById.get(fixtureId);
      if (!fixture) return;

      const fixtureType = store.fixtureTypes.find(
        ft => ft.name.toLowerCase() === fixture.type.toLowerCase()
      );

      if (fixtureType && fixtureType.channels) {
        fixtureType.channels.forEach(channel => {
          const paramKey = `${fixtureId}.${channel.name}`;
          activeParams[paramKey] = Object.prototype.hasOwnProperty.call(channels, channel.name);
        });
      } else {
        Object.keys(channels).forEach(paramName => {
          const paramKey = `${fixtureId}.${paramName}`;
          activeParams[paramKey] = true;
        });
      }
    });

    return activeParams;
  }

  // Initialiser les valeurs par défaut de PoulpyLights
  initializePoulpyLightsDefaults(sceneFolders) {
    return {
      links: [],
      virtualDimmers: [],
      sceneFolders: sceneFolders || { folders: [], order: [] },
      midiMappings: { faders: {}, scenes: {} },
      monitor2d: {
        mode: 'off',
        floatPosition: { x: 100, y: 100 },
        floatSize: { width: 800, height: 600 },
        gridWidth: 12,
        gridHeight: 8,
        zoom: 1,
        fixturePositions: {},
        dimmerColors: {},
        visibleFixtures: {}
      },
      customDesks: [
        { id: 'custom1', name: 'Custom 1', width: 1920, height: 1080, gridSize: 10, baseSet: null, elements: [] },
        { id: 'custom2', name: 'Custom 2', width: 1536, height: 2048, gridSize: 10, baseSet: null, elements: [] },
        { id: 'custom3', name: 'Custom 3', width: 1125, height: 2436, gridSize: 10, baseSet: null, elements: [] }
      ],
      lockedChannels: new Array(512).fill(-1)
    };
  }

  // Fonction de sauvegarde avec retry
  async saveWithRetry(saveFn, name, retries = 2, delayMs = 200) {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        await saveFn();
        // Pause entre les sauvegardes pour ne pas surcharger l'ESP32
        await new Promise(r => setTimeout(r, delayMs));
        return;
      } catch (e) {
        if (attempt === retries) {
          throw new Error(`Échec sauvegarde ${name} après ${retries + 1} tentatives: ${e.message}`);
        }
        console.warn(`[QLC Import] Tentative ${attempt + 1}/${retries + 1} échouée pour ${name}, retry...`);
        await new Promise(r => setTimeout(r, 500));
      }
    }
  }

  // Charger dans la console avec sauvegarde séquentielle et retry
  async loadIntoConsoleWithRetry(fixtures, scenes, sequences, sets, sceneFolders) {
    try {
      console.log('[QLC Import] 🔍 DEBUG: Début loadIntoConsoleWithRetry');
      console.log('[QLC Import] 🔍 DEBUG: fixtures:', fixtures.length, 'scenes:', scenes.length);
      
      // 1. Créer les types de fixtures génériques manquants
      console.log('[QLC Import] 🔍 DEBUG: Appel ensureGenericFixtureTypes...');
    await this.ensureGenericFixtureTypes(fixtures);
    
      // 2. Initialiser les valeurs par défaut
      console.log('[QLC Import] 🔍 DEBUG: Initialisation defaults...');
      const defaults = this.initializePoulpyLightsDefaults(sceneFolders);
      
      // 3. Configurer le store
      console.log('[QLC Import] 🔍 DEBUG: Configuration store...');
    if (!store.setup) {
      store.setup = { version: '1.0', fixtures: [], universeSize: 512 };
    }
    store.setup.fixtures = fixtures;
    store.setup.version = '1.0';
    store.setup.universeSize = 512;
      store.lockedChannels = defaults.lockedChannels;
      
      // 4. Sauvegarder le setup
      console.log('[QLC Import] 🔍 DEBUG: Sauvegarde setup...');
      this.updateLoadingMessage('Sauvegarde setup...');
      await this.saveWithRetry(() => this.api.saveSetup(), 'setup');
    
      // 5. Sauvegarder les scènes (chunked pour les gros fichiers)
      console.log('[QLC Import] 🔍 DEBUG: Préparation sauvegarde scènes...');
      this.updateLoadingMessage('Sauvegarde scènes...');
    store.scenes = scenes;
      const payload = JSON.stringify({ version: '1.0', scenes: store.scenes });
      console.log('[QLC Import] 🔍 DEBUG: Taille payload scènes:', payload.length, 'bytes');
      
      // Utiliser saveScenes() qui choisit automatiquement la meilleure méthode
      // (direct pour < 32KB, chunked pour > 32KB)
      console.log('[QLC Import] 🔍 DEBUG: Appel saveScenes (méthode auto)...');
      store.scenes = store.scenes; // S'assurer que le store est à jour
      await this.saveWithRetry(() => this.api.saveScenes(), 'scenes', 3, 500);
      
      console.log('[QLC Import] 🔍 DEBUG: Scènes sauvegardées, attente 1s...');
      // CRITIQUE: Attendre que l'ESP32 finalise complètement l'écriture du fichier
      await new Promise(r => setTimeout(r, 1000));
      
      console.log('[QLC Import] 🔍 DEBUG: Attente terminée, heap JS libre:', performance.memory ? performance.memory.usedJSHeapSize : 'N/A');
    
      // 6. Sauvegarder les séquences
      console.log('[QLC Import] 🔍 DEBUG: Sauvegarde séquences...');
      this.updateLoadingMessage('Sauvegarde séquences...');
    store.sequences = sequences;
      await this.saveWithRetry(() => this.api.saveSequences(), 'sequences');

      // 7. Sauvegarder les sets
      this.updateLoadingMessage('Sauvegarde sets...');
    store.sets = sets;
      await this.saveWithRetry(() => this.api.saveSets(), 'sets');
    
      // 8. Appliquer et sauvegarder les composants non-QLC+
      this.updateLoadingMessage('Initialisation composants...');
      
      store.sceneFolders = defaults.sceneFolders;
      store.links = defaults.links;
      store.virtualDimmers = defaults.virtualDimmers;
      store.midiMappings = defaults.midiMappings;
      store.monitor2d = defaults.monitor2d;
      store.customDesks = defaults.customDesks;
    store.currentCustomDesk = 1;
    
      // 9. Sauvegarder les réinitialisations
      await this.saveWithRetry(() => this.api.saveLinks(), 'links');
      await this.saveWithRetry(() => this.api.saveMidiMappings(), 'midi');
      await this.saveWithRetry(() => this.api.saveVirtualDimmers(), 'virtualDimmers');
      await this.saveWithRetry(() => this.api.saveCustomDesks(), 'customDesks');
      
    if (window.dmxApp && window.dmxApp.monitor2dManager) {
        await this.saveWithRetry(() => window.dmxApp.monitor2dManager.save(), 'monitor2d');
      }
      
    } catch (error) {
      throw new Error(`Erreur lors de la sauvegarde: ${error.message}`);
    }
  }

  // Créer les types de fixtures génériques manquants
  async ensureGenericFixtureTypes(fixtures) {
    const genericTypes = new Set();
    
    fixtures.forEach(fx => {
      if (fx.type.startsWith('generic-')) {
        genericTypes.add(fx.type);
      }
    });
    
    for (const typeName of genericTypes) {
      const exists = store.fixtureTypes.some(ft => ft.name.toLowerCase() === typeName.toLowerCase());
      if (!exists) {
        const channelCount = parseInt(typeName.split('-')[1], 10);
        if (isNaN(channelCount) || channelCount < 1) continue;
        
        const channels = [];
        for (let i = 1; i <= channelCount; i++) {
          channels.push({
            index: i,
            name: `ch${i}`,
            type: 'intensity'
          });
        }
        
        const newType = {
          name: typeName,
          channels: channels,
          hasColorPicker: false
        };
        
        store.fixtureTypes.push(newType);
        debug.info(`Type de fixture générique créé: ${typeName} (${channelCount} canaux)`);
      }
    }
  }

  // Générer et afficher le rapport d'importation
  showImportReport() {
    const stats = this.importStats;
    
    // Construire le message du rapport
    let message = `${stats.imported.fixtures} fixtures, ${stats.imported.scenes} scènes, ${stats.imported.sequences} séquences`;
    
    // Ajouter les éléments ignorés
    const ignoredItems = [];
    if (stats.ignored.EFX > 0) ignoredItems.push(`${stats.ignored.EFX} EFX`);
    if (stats.ignored.RGBMatrix > 0) ignoredItems.push(`${stats.ignored.RGBMatrix} RGBMatrix`);
    if (stats.ignored.hiddenScenes > 0) ignoredItems.push(`${stats.ignored.hiddenScenes} scènes cachées`);
    if (stats.ignored.otherUniverses > 0) ignoredItems.push(`${stats.ignored.otherUniverses} fixtures autres univers`);
    
    // Vérifier s'il y a des warnings ou erreurs
    const hasIssues = stats.warnings.length > 0 || stats.errors.length > 0;
    
    if (ignoredItems.length > 0 || hasIssues) {
      // Afficher un rapport plus détaillé dans la console
      console.group('[QLC Import] Rapport d\'importation');
      console.log('Importés:', stats.imported);
      console.log('Ignorés:', stats.ignored);
      if (stats.warnings.length > 0) {
        console.warn('Warnings:', stats.warnings);
      }
      if (stats.errors.length > 0) {
        console.error('Erreurs:', stats.errors);
      }
      console.groupEnd();
    }
    
    // Message de succès avec résumé
    if (ignoredItems.length > 0) {
      message += ` (ignorés: ${ignoredItems.join(', ')})`;
    }
    
    if (stats.warnings.length > 0) {
      message += ` - ${stats.warnings.length} warning(s)`;
    }
    
    this.showSuccessMessage(message);
  }

  // Afficher message de chargement
  showLoadingMessage(message) {
    const existing = document.getElementById('qlc-import-toast');
    if (existing) {
      existing.textContent = message;
      return;
    }
    
    const toast = document.createElement('div');
    toast.id = 'qlc-import-toast';
    toast.style.cssText = 'position: fixed; top: 20px; right: 20px; padding: 16px 24px; background: #667eea; color: white; border-radius: 8px; z-index: 10000; font-weight: 600; max-width: 400px;';
    toast.textContent = message;
    document.body.appendChild(toast);
  }

  // Mettre à jour le message de chargement
  updateLoadingMessage(message) {
    const toast = document.getElementById('qlc-import-toast');
    if (toast) {
      toast.textContent = message;
    }
  }

  // Afficher message de succès
  showSuccessMessage(message) {
    const toast = document.getElementById('qlc-import-toast');
    if (toast) {
      toast.style.background = '#10b981';
      toast.textContent = `✅ ${message}`;
      setTimeout(() => {
        toast.remove();
      }, 5000);
    } else {
      const newToast = document.createElement('div');
      newToast.style.cssText = 'position: fixed; top: 20px; right: 20px; padding: 16px 24px; background: #10b981; color: white; border-radius: 8px; z-index: 10000; font-weight: 600; max-width: 400px;';
      newToast.textContent = `✅ ${message}`;
      document.body.appendChild(newToast);
      setTimeout(() => {
        newToast.remove();
      }, 5000);
    }
  }

  // Afficher message d'erreur
  showErrorMessage(message) {
    const toast = document.getElementById('qlc-import-toast');
    if (toast) {
      toast.style.background = '#ef4444';
      toast.textContent = `❌ ${message}`;
      setTimeout(() => {
        toast.remove();
      }, 8000);
    } else {
      const newToast = document.createElement('div');
      newToast.style.cssText = 'position: fixed; top: 20px; right: 20px; padding: 16px 24px; background: #ef4444; color: white; border-radius: 8px; z-index: 10000; font-weight: 600; max-width: 400px;';
      newToast.textContent = `❌ ${message}`;
      document.body.appendChild(newToast);
      setTimeout(() => {
        newToast.remove();
      }, 8000);
    }
  }

  // Méthode publique pour importer depuis un fichier LittleFS
  async importQLCFileFromLittleFS(filename = 'test_import_small.qxw') {
    console.log(`[QLC Import] 📂 Import depuis LittleFS: ${filename}`);
    return await this.importQLCFile(filename);
  }
  
  // Méthode publique pour importer depuis XML envoyé via POST
  async importFromXML(xmlContent) {
    console.log(`[QLC Import] 📄 Import depuis XML (${xmlContent.length} bytes)`);
    return await this.importQLCFile(xmlContent);
  }
  
  // Méthode publique pour importer depuis un fichier local (pour scripts autonomes)
  async importFromFile(filePath) {
    // Pour usage depuis scripts Node.js ou navigateur avec File API
    // Si c'est un chemin de fichier local, on doit le lire d'abord
    console.log(`[QLC Import] 📁 Import depuis fichier: ${filePath}`);
    // Cette méthode nécessite que le fichier soit déjà chargé en mémoire
    // ou accessible via fetch (si c'est une URL)
    throw new Error('importFromFile nécessite un File object ou XML string. Utilisez importFromXML() avec le contenu du fichier.');
  }
}

export { QLCImporter };
