// Gestionnaire des Links (groupes de fixtures liées)
import { store } from './store.js';
import { debug } from './debug.js';

export class LinksManager {
  constructor(api) {
    this.api = api;
    this.currentEditingLinkId = null;
    this.tempParamMapping = {};
    this.pendingFixtureId = null;
    this.autoPersist = true;
    this.onLinksChanged = null;

    this.linkColorPalette = [
      '#FF6B6B',
      '#FF9F43',
      '#FDCB6E',
      '#55EFC4',
      '#00CEC9',
      '#74B9FF',
      '#A29BFE',
      '#FD79A8',
      '#636E72',
      '#D63031'
    ];
  }

  getAllLinks() {
    if (!Array.isArray(store.links)) {
      store.links = [];
    }
    return store.links;
  }

  ensureLinkStructure(link) {
    if (!link) return null;
    if (!Array.isArray(link.fixtures)) {
      link.fixtures = [];
    }
    if (!Array.isArray(link.activeBaseParams)) {
      link.activeBaseParams = [];
    }
    if (!link.color) {
      link.color = this.generateLinkColor();
    }
    return link;
  }

  generateLinkColor() {
    const palette = this.linkColorPalette;
    const links = this.getAllLinks();
    const usedColors = new Set(
      links
        .map(link => link?.color)
        .filter(color => typeof color === 'string' && color.trim() !== '')
    );

    const available = palette.find(color => !usedColors.has(color));
    if (available) return available;

    // Si toutes les couleurs sont utilisées, choisir en boucle en ajoutant de la variation
    const index = links.length % palette.length;
    const fallback = palette[index];
    if (!usedColors.has(fallback)) return fallback;

    // Ajouter une petite variation en darkening
    const base = fallback.replace('#', '');
    const r = parseInt(base.substring(0, 2), 16);
    const g = parseInt(base.substring(2, 4), 16);
    const b = parseInt(base.substring(4, 6), 16);
    const factor = 0.85;
    const toHex = (value) => {
      const v = Math.max(0, Math.min(255, Math.round(value)));
      return v.toString(16).padStart(2, '0');
    };
    return `#${toHex(r * factor)}${toHex(g * factor)}${toHex(b * factor)}`;
  }

  findLinkById(linkId) {
    return this.getAllLinks().find(link => link.id === linkId) || null;
  }

  ensureFixtureEntry(link, fixtureId) {
    if (!link) return null;
    this.ensureLinkStructure(link);
    const idStr = String(fixtureId);
    let entry = link.fixtures.find(item => String(item.fixtureId) === idStr);
    if (!entry) {
      entry = {
        fixtureId: fixtureId,
        paramMapping: {}
      };
      link.fixtures.push(entry);
    } else if (!entry.paramMapping || typeof entry.paramMapping !== 'object') {
      entry.paramMapping = {};
    }
    return entry;
  }

  removeFixtureEntryIfEmpty(link, fixtureId) {
    const idStr = String(fixtureId);
    link.fixtures = link.fixtures.filter(entry => {
      if (String(entry.fixtureId) !== idStr) {
        return true;
      }
      const mapping = entry.paramMapping || {};
      const hasParams = Object.values(mapping).some(value => value);
      return hasParams || String(link.fixtures[0]?.fixtureId) === idStr;
    });
  }

  cleanupLink(link) {
    if (!link) return;
    this.ensureLinkStructure(link);

    // Nettoyer les fixtures vides (sauf base)
    const baseFixtureId = link.fixtures[0] ? String(link.fixtures[0].fixtureId) : null;
    link.fixtures = link.fixtures.filter((entry, index) => {
      if (index === 0) {
        return true;
      }
      const mapping = entry.paramMapping || {};
      return Object.values(mapping).some(value => value);
    });

    // Nettoyer les paramètres de base inactifs
    if (Array.isArray(link.activeBaseParams)) {
      link.activeBaseParams = link.activeBaseParams.filter(baseParam => {
        return link.fixtures.some(entry => {
          if (String(entry.fixtureId) === baseFixtureId) {
            const mapping = entry.paramMapping || {};
            return mapping[baseParam];
          }
          const mapping = entry.paramMapping || {};
          return Object.entries(mapping).some(([, target]) => target === baseParam);
        });
      });
    }

    // Si plus aucun membre, supprimer le link
    const hasMembers = link.fixtures.some(entry => {
      const mapping = entry.paramMapping || {};
      return Object.values(mapping).some(value => value);
    });
    if (!hasMembers) {
      store.links = store.links.filter(existing => existing !== link);
    }
  }
  
  // Créer un nouveau link avec une fixture de base
  createLink(fixtureId = null) {
    const linkId = 'link_' + Date.now();
    const newLink = {
      id: linkId,
      baseType: null,
      color: this.generateLinkColor(),
      activeBaseParams: [],
      fixtures: []
    };

    store.links.push(newLink);

    if (fixtureId !== null && fixtureId !== undefined) {
      const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
      if (fixture) {
        newLink.baseType = fixture.type;
        const baseEntry = this.ensureFixtureEntry(newLink, fixture.id);
        const baseParams = this.getFixtureParams(fixture);
        baseParams.forEach(param => {
          baseEntry.paramMapping[param] = param;
          if (!newLink.activeBaseParams.includes(param)) {
            newLink.activeBaseParams.push(param);
          }
        });
      }
    }

    debug.info('✅ Link créé:', linkId);
    return linkId;
  }
  
  // Obtenir les paramètres d'une fixture d'après sa définition
  getFixtureParams(fixture) {
    const fixtureType = store.fixtureTypes.find(ft => ft.name.toLowerCase() === fixture.type.toLowerCase());
    if (!fixtureType || !fixtureType.channels) {
      return [];
    }
    return fixtureType.channels.map(ch => ch.name);
  }
  
  // Ajouter une fixture à un link existant
  async addFixtureToLink(linkId, fixtureId, paramMapping) {
    const link = this.findLinkById(linkId);
    if (!link) {
      console.error('Link not found:', linkId);
      return;
    }
    this.ensureLinkStructure(link);

    // Empêcher qu'un paramètre de cette fixture appartienne à un autre link
    if (paramMapping && typeof paramMapping === 'object') {
      Object.values(paramMapping).forEach(mappedParam => {
        if (mappedParam) {
          this.removeParamFromOtherLinks(link.id, fixtureId, mappedParam);
        }
      });
    }

    // Vérifier si la fixture n'est pas déjà dans ce link
    const existingIndex = link.fixtures.findIndex(f => String(f.fixtureId) === String(fixtureId));
    if (existingIndex >= 0) {
      // Fusionner le mapping existant
      const entry = link.fixtures[existingIndex];
      entry.paramMapping = {
        ...(entry.paramMapping || {}),
        ...(paramMapping || {})
      };
    } else {
      link.fixtures.push({
        fixtureId: fixtureId,
        paramMapping: paramMapping || {}
      });
    }

    this.cleanupLink(link);
    await this.saveLinks();
    debug.info('✅ Fixture ajoutée au link:', fixtureId);
  }
  
  // Retirer une fixture d'un link
  async removeFixtureFromLink(linkId, fixtureId) {
    const link = this.findLinkById(linkId);
    if (!link) {
      console.error('Link not found:', linkId);
      return;
    }
    
    const fixtureIdStr = String(fixtureId);
    link.fixtures = link.fixtures.filter(f => String(f.fixtureId) !== fixtureIdStr);
    if (link.fixtures.length > 0 && String(link.fixtures[0].fixtureId) !== fixtureIdStr) {
      // Nettoyer les activeBaseParams si la base change
      this.ensureLinkStructure(link);
    } else if (link.fixtures.length > 0) {
      // La base a été supprimée : réassigner la première fixture comme base
      const newBase = link.fixtures[0];
      const fixture = store.setup.fixtures.find(f => String(f.id) === String(newBase.fixtureId));
      link.baseType = fixture ? fixture.type : null;
      link.activeBaseParams = Object.keys(newBase.paramMapping || {}).filter(key => newBase.paramMapping[key]);
    }
    
    // Si le link est vide, le supprimer
    if (link.fixtures.length === 0) {
      store.links = store.links.filter(l => l.id !== linkId);
      debug.info('🗑️ Link supprimé (vide):', linkId);
    }
    
    await this.saveLinks();
    debug.info('✅ Fixture retirée du link:', fixtureId);
  }
  
  // Obtenir le link d'une fixture (si existe)
  getLinkForFixture(fixtureId) {
    const idStr = String(fixtureId);
    return this.getAllLinks().find(link => 
      Array.isArray(link.fixtures) && link.fixtures.some(f => String(f.fixtureId) === idStr)
    ) || null;
  }
  removeParamFromOtherLinks(currentLinkId, fixtureId, paramName) {
    if (!paramName) return;
    const fixtureIdStr = String(fixtureId);
    this.getAllLinks().forEach(link => {
      this.ensureLinkStructure(link);
      if (link.id === currentLinkId) return;

      let modified = false;
      link.fixtures.forEach(entry => {
        if (String(entry.fixtureId) !== fixtureIdStr) return;
        const mapping = entry.paramMapping || {};
        Object.entries(mapping).forEach(([baseParam, target]) => {
          if (target === paramName) {
            mapping[baseParam] = null;
            modified = true;
          }
        });
        entry.paramMapping = mapping;
      });

      if (modified) {
        // Nettoyer la base si nécessaire
        if (link.fixtures.length > 0) {
          const baseFixtureId = String(link.fixtures[0].fixtureId);
          if (baseFixtureId === fixtureIdStr) {
            link.activeBaseParams = (link.activeBaseParams || []).filter(param => param !== paramName);
          }
        }
        this.cleanupLink(link);
      }
    });
  }

  activateBaseParam(link, paramName) {
    this.ensureLinkStructure(link);
    if (!paramName) return;
    if (!link.activeBaseParams.includes(paramName)) {
      link.activeBaseParams.push(paramName);
    }
    const baseFixture = link.fixtures[0];
    if (baseFixture) {
      if (!baseFixture.paramMapping) baseFixture.paramMapping = {};
      baseFixture.paramMapping[paramName] = paramName;
    }
  }

  toggleFixtureParamInLink(linkId, fixtureId, paramName) {
    const link = this.findLinkById(linkId);
    if (!link) {
      console.warn('toggleFixtureParamInLink: link introuvable', linkId);
      return { changed: false };
    }
    this.ensureLinkStructure(link);
    const fixture = store.setup?.fixtures?.find(f => String(f.id) === String(fixtureId));
    if (!fixture) {
      console.warn('toggleFixtureParamInLink: fixture introuvable', fixtureId);
      return { changed: false };
    }
    const param = paramName;
    if (!param) {
      console.warn('toggleFixtureParamInLink: paramName manquant');
      return { changed: false };
    }

    // Initialiser la base si nécessaire
    if (!link.fixtures.length) {
      link.baseType = fixture.type;
      const entry = this.ensureFixtureEntry(link, fixtureId);
      entry.paramMapping[param] = param;
      this.activateBaseParam(link, param);
      this.cleanupLink(link);
      this.saveLinks();
      return { changed: true, action: 'added' };
    }

    const baseFixtureId = String(link.fixtures[0].fixtureId);
    if (link.baseType === null) {
      const baseFixture = store.setup?.fixtures?.find(f => String(f.id) === baseFixtureId);
      link.baseType = baseFixture ? baseFixture.type : fixture.type;
    }

    // Initialiser rgbGroups si nécessaire (utilisé pour éviter la propagation de valeurs RGB)
    if (!Array.isArray(link.rgbGroups)) {
      link.rgbGroups = [];
    }

    // Si c'est la fixture de base
    if (String(fixtureId) === baseFixtureId) {
      const isActive = link.activeBaseParams.includes(param);
      if (isActive) {
        link.activeBaseParams = link.activeBaseParams.filter(p => p !== param);
        const baseEntry = this.ensureFixtureEntry(link, fixtureId);
        if (baseEntry.paramMapping) {
          delete baseEntry.paramMapping[param];
        }
        // Retirer ce paramètre des autres fixtures
        link.fixtures.forEach(entry => {
          if (String(entry.fixtureId) === baseFixtureId) return;
          if (entry.paramMapping && entry.paramMapping[param]) {
            entry.paramMapping[param] = null;
          }
        });
        this.cleanupLink(link);
        this.saveLinks();
        return { changed: true, action: 'removed' };
      } else {
        this.removeParamFromOtherLinks(link.id, fixtureId, param);
        const baseEntry = this.ensureFixtureEntry(link, fixtureId);
        if (!baseEntry.paramMapping) baseEntry.paramMapping = {};
        baseEntry.paramMapping[param] = param;
        this.activateBaseParam(link, param);
        this.cleanupLink(link);
        this.saveLinks();
        return { changed: true, action: 'added' };
      }
    }

    // Fixtures secondaires
    const baseParam = param;
    this.activateBaseParam(link, baseParam);

    // S'assurer qu'un mapping existe pour la fixture
    const entry = this.ensureFixtureEntry(link, fixtureId);
    if (!entry.paramMapping) entry.paramMapping = {};
    const currentMapping = entry.paramMapping[baseParam];

    if (currentMapping === param) {
      entry.paramMapping[baseParam] = null;
      this.cleanupLink(link);
      this.saveLinks();
      return { changed: true, action: 'removed' };
    }

    // Empêcher l'appartenance multiple
    this.removeParamFromOtherLinks(link.id, fixtureId, param);

    entry.paramMapping[baseParam] = param;
    this.cleanupLink(link);
    this.saveLinks();
    return { changed: true, action: 'added' };
  }
  
  // Afficher le modal de mapping de paramètres
  showParamMappingModal(linkId, fixtureId) {
    const link = store.links.find(l => l.id === linkId);
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    
    if (!link || !fixture) {
      console.error('Link ou fixture introuvable');
      return;
    }
    
    this.pendingFixtureId = fixtureId;
    this.tempParamMapping = {};
    
    // Obtenir les paramètres du type de base
    const baseTypeFixture = store.setup.fixtures.find(f => 
      f.type === link.baseType && link.fixtures[0].fixtureId === f.id
    );
    const baseParams = this.getFixtureParams(baseTypeFixture);
    
    // Obtenir les paramètres de la nouvelle fixture
    const targetParams = this.getFixtureParams(fixture);
    
    // Créer le contenu du modal
    const modalContent = document.getElementById('param-mapping-list');
    modalContent.innerHTML = '';
    
    baseParams.forEach(baseParam => {
      const row = document.createElement('div');
      row.className = 'param-mapping-row';
      
      const label = document.createElement('label');
      label.textContent = baseParam + ' → ';
      
      const select = document.createElement('select');
      select.dataset.baseParam = baseParam;
      
      // Option "Néant"
      const noneOption = document.createElement('option');
      noneOption.value = '';
      noneOption.textContent = 'Néant';
      select.appendChild(noneOption);
      
      // Options des paramètres de la fixture cible
      targetParams.forEach(targetParam => {
        const option = document.createElement('option');
        option.value = targetParam;
        option.textContent = targetParam;
        // Auto-sélectionner si les noms correspondent
        if (targetParam.toLowerCase() === baseParam.toLowerCase()) {
          option.selected = true;
        }
        select.appendChild(option);
      });
      
      select.onchange = () => {
        this.tempParamMapping[baseParam] = select.value || null;
      };
      
      // Initialiser le mapping
      this.tempParamMapping[baseParam] = select.value || null;
      
      row.appendChild(label);
      row.appendChild(select);
      modalContent.appendChild(row);
    });
    
    // Afficher le modal
    document.getElementById('param-mapping-modal').style.display = 'flex';
  }
  
  // Sauvegarder le mapping de paramètres
  async saveParamMapping() {
    if (!this.pendingFixtureId || !this.currentEditingLinkId) {
      console.error('Pas de fixture en attente');
      return;
    }
    
    await this.addFixtureToLink(
      this.currentEditingLinkId,
      this.pendingFixtureId,
      this.tempParamMapping
    );
    
    this.closeParamMappingModal();
    
    // Rafraîchir l'affichage
    if (window.dmxApp && window.dmxApp.renderFixtures) {
      window.dmxApp.updateLinkVisuals();
    }
  }
  
  // Annuler le mapping
  cancelParamMapping() {
    this.closeParamMappingModal();
  }
  
  closeParamMappingModal() {
    document.getElementById('param-mapping-modal').style.display = 'none';
    this.tempParamMapping = {};
    this.pendingFixtureId = null;
  }
  
  // Appliquer un changement de paramètre à tous les membres du link
  applyLinkChange(fixtureId, param, value) {
    const link = this.getLinkForFixture(fixtureId);
    if (!link) {
      return; // Pas dans un link
    }
    
    this.ensureLinkStructure(link);
    // Trouver le mapping de la fixture source
    const sourceFixtureInLink = link.fixtures.find(f => f.fixtureId === fixtureId);
    if (!sourceFixtureInLink) {
      return;
    }
    
    // Trouver le paramètre de base correspondant
    let baseParam = null;
    for (const [base, mapped] of Object.entries(sourceFixtureInLink.paramMapping)) {
      if (mapped === param) {
        baseParam = base;
        break;
      }
    }
    
    if (!baseParam) {
      return; // Paramètre pas dans le mapping
    }
    
    if (Array.isArray(link.activeBaseParams) && link.activeBaseParams.length > 0) {
      if (!link.activeBaseParams.includes(baseParam)) {
        return;
      }
    }

    // Appliquer aux autres fixtures du link
    link.fixtures.forEach(fixtureInLink => {
      if (fixtureInLink.fixtureId === fixtureId) {
        return; // Skip la source
      }
      
      const targetParam = fixtureInLink.paramMapping[baseParam];
      if (!targetParam) {
        return; // Pas de mapping pour ce paramètre
      }
      
      // Trouver la fixture et mettre à jour sa valeur
      const targetFixture = store.setup.fixtures.find(f => f.id === fixtureInLink.fixtureId);
      if (!targetFixture) return;
      
      if (!targetFixture.params) targetFixture.params = {};
      targetFixture.params[targetParam] = value;
      
      // Trouver le canal DMX correspondant
      const fixtureType = store.fixtureTypes.find(ft => 
        ft.name.toLowerCase() === targetFixture.type.toLowerCase()
      );
      if (!fixtureType || !fixtureType.channels) return;
      
      const channelIndex = fixtureType.channels.findIndex(ch => ch.name === targetParam);
      if (channelIndex === -1) return;
      
      const dmxChannel = targetFixture.startAddress + channelIndex;
      
      // Mettre à jour le DMX et envoyer (avec skipLinkPropagation pour éviter la récursion)
      if (window.dmxApp && window.dmxApp.deltaManager) {
        window.dmxApp.deltaManager.setChannel(dmxChannel, value, true);
      }
      
      // Mettre à jour les faders des custom desks si on est en mode custom desk LIVE
      if (window.dmxApp && window.dmxApp.customDesksManager) {
        window.dmxApp.customDesksManager.updateFixtureFaders(fixtureInLink.fixtureId);
      }
    });
    
    // Mettre à jour les rectangles de prévisualisation pour toutes les fixtures RGB du link
    if (window.dmxApp && window.dmxApp.colorPicker) {
      link.fixtures.forEach(fixtureInLink => {
        const fixture = store.setup.fixtures.find(f => f.id === fixtureInLink.fixtureId);
        if (fixture && fixture.type && fixture.type.toLowerCase().includes('rgb')) {
          window.dmxApp.colorPicker.updateFixtureColorPreview(fixtureInLink.fixtureId);
        }
      });
    }
  }
  
  // Sauvegarder les links
  async saveLinks() {
    // Les links ne sont plus sauvegardés globalement via API
    // Ils sont sauvegardés dans les scènes via api.saveScenes()
    // Cette méthode ne sert plus que pour le callback onLinksChanged en mode éditeur de scènes
    try {
      if (typeof this.onLinksChanged === 'function') {
        const snapshot = JSON.parse(JSON.stringify(store.links || []));
        await this.onLinksChanged(snapshot);
      }
    } catch (error) {
      console.error('❌ Erreur lors du callback onLinksChanged:', error);
    }
  }
}

