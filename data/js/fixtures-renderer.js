// Rendu des fixtures avec nouveaux faders

import { Fader } from './fader.js';
import { debug } from './debug.js';

let faders = {};
let fixturesUpdateInterval = null;
let resizeTimeout = null;
let adjustSceneColumnHeightsFn = null;

// Variables pour le drag & drop en mode Arrange
let draggedElement = null;
let draggedType = null; // 'fixture' ou 'scene'
let draggedId = null;

// Fonction utilitaire pour trier selon un ordre personnalisé
function sortByCustomOrder(items, order, idKey = 'id') {
  if (!order || order.length === 0) return items;
  
  const orderMap = new Map();
  order.forEach((id, index) => orderMap.set(String(id), index));
  
  return [...items].sort((a, b) => {
    const aId = String(a[idKey]);
    const bId = String(b[idKey]);
    const aOrder = orderMap.has(aId) ? orderMap.get(aId) : Infinity;
    const bOrder = orderMap.has(bId) ? orderMap.get(bId) : Infinity;
    return aOrder - bOrder;
  });
}

// Fonctions de drag & drop pour le mode Arrange
function handleArrangeDragStart(e, type, id) {
  if (!window.dmxApp?.store?.arrangeMode) return;
  
  draggedElement = e.target.closest('.fixture-group, .scene-button, .sequence-button, .set-button');
  draggedType = type;
  draggedId = id;
  
  if (draggedElement) {
    draggedElement.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', JSON.stringify({ type, id }));
  }
}

function handleArrangeDragOver(e) {
  if (!window.dmxApp?.store?.arrangeMode || !draggedElement) return;
  
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  
  const target = e.target.closest('.fixture-group, .scene-button, .sequence-button, .set-button');
  if (target && target !== draggedElement) {
    // Déterminer si c'est le même type d'élément
    const targetIsFixture = target.classList.contains('fixture-group');
    const draggedIsFixture = draggedType === 'fixture';
    
    if (targetIsFixture === draggedIsFixture) {
      // Retirer la classe des autres éléments
      document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
      target.classList.add('drag-over');
    }
  }
}

function handleArrangeDragLeave(e) {
  const target = e.target.closest('.fixture-group, .scene-button, .sequence-button, .set-button');
  if (target) {
    target.classList.remove('drag-over');
  }
}

function handleArrangeDrop(e, type, targetId) {
  if (!window.dmxApp?.store?.arrangeMode || !draggedElement) return;
  
  e.preventDefault();
  
  const target = e.target.closest('.fixture-group, .scene-button, .sequence-button, .set-button');
  if (target) {
    target.classList.remove('drag-over');
  }
  
  // Vérifier que le type correspond
  if (draggedType !== type) return;
  if (draggedId === targetId) return;
  
  // Effectuer l'échange
  swapElementsInOrder(type, draggedId, targetId);
  
  // Reset
  if (draggedElement) {
    draggedElement.classList.remove('dragging');
  }
  draggedElement = null;
  draggedType = null;
  draggedId = null;
}

function handleArrangeDragEnd(e) {
  if (draggedElement) {
    draggedElement.classList.remove('dragging');
  }
  document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
  draggedElement = null;
  draggedType = null;
  draggedId = null;
}

// Échanger deux éléments dans l'ordre personnalisé
function swapElementsInOrder(type, id1, id2) {
  const store = window.dmxApp?.store;
  if (!store) return;
  
  const currentDesk = store.currentDesk;
  if (typeof currentDesk !== 'number') return;
  
  const orderKey = type === 'fixture' 
    ? `desk${currentDesk}FixtureOrder` 
    : `desk${currentDesk}SceneOrder`;
  
  // Initialiser l'ordre si nécessaire
  if (!store.setup[orderKey] || !Array.isArray(store.setup[orderKey])) {
    // Créer l'ordre initial basé sur l'ordre actuel des éléments
    if (type === 'fixture') {
      store.setup[orderKey] = store.setup.fixtures
        .filter(fx => fx[`d${currentDesk}`] === true)
        .map(fx => String(fx.id));
    } else {
      // Pour les scènes, on prend l'ordre actuel
      const scenes = store.scenes.filter(s => s[`d${currentDesk}`] !== false);
      const sequences = store.sequences?.filter(s => s[`d${currentDesk}`] !== false) || [];
      const sets = store.sets?.filter(s => s[`d${currentDesk}`] !== false) || [];
      store.setup[orderKey] = [...scenes, ...sequences, ...sets].map(item => String(item.id));
    }
  }
  
  const order = store.setup[orderKey];
  const idx1 = order.indexOf(String(id1));
  const idx2 = order.indexOf(String(id2));
  
  if (idx1 === -1) order.push(String(id1));
  if (idx2 === -1) order.push(String(id2));
  
  const newIdx1 = order.indexOf(String(id1));
  const newIdx2 = order.indexOf(String(id2));
  
  // Échanger les positions
  [order[newIdx1], order[newIdx2]] = [order[newIdx2], order[newIdx1]];
  
  debug.info(`Échange ${type}: ${id1} <-> ${id2}`);
  
  // Sauvegarder et re-render
  saveArrangementOrder();
}

// Sauvegarder l'ordre personnalisé
async function saveArrangementOrder() {
  const api = window.dmxApp?.api;
  if (!api) return;
  
  try {
    await api.saveSetup();
    debug.info('Ordre des éléments sauvegardé');
  } catch (err) {
    console.error('Erreur sauvegarde ordre:', err);
  }
  
  // Re-render
  renderFixtures();
}

// Rendu de la barre de configuration en mode EDIT
function renderEditConfigBar() {
  const store = window.dmxApp.store;
  
  // Ne pas afficher en mode LIVE
  if (store.mode === 'LIVE') return '';
  
  const currentMode = store.rgbDisplayMode || 'full';
  const modeLabel = currentMode === 'full' ? 'Complet' : 'Réduit';
  
  // CORRECTION: Vérifier l'état actif des boutons selon store.editMode
  const linksActive = store.editMode === 'links' ? 'active' : '';
  const vdActive = store.editMode === 'virtualDimmers' ? 'active' : '';
  const midiActive = store.editMode === 'midiLearn' ? 'active' : '';
  
  return `
    <div class="edit-config-bar">
      <button 
        id="btn-config"
        class="btn-edit-mode"
        onclick="window.dmxApp.showConfigModal()"
      >CONFIG</button>
      <button 
        id="btn-links"
        class="btn-edit-mode ${linksActive}"
        onclick="window.dmxApp.toggleLinksEditMode()"
      >LINKS</button>
      <button 
        id="btn-virtual-dimmers"
        class="btn-edit-mode ${vdActive}"
        onclick="window.dmxApp.toggleVirtualDimmersEditMode()"
      >VIRTUAL FADERS</button>
      <button
        id="btn-midi-learn"
        class="btn-edit-mode ${midiActive}"
        onclick="window.dmxApp.toggleMidiLearnMode()"
      >MIDI LEARN</button>
      <button
        id="btn-help"
        class="btn-edit-mode"
        onclick="window.dmxApp.showHelpModal()"
      >HELP</button>
    </div>
  `;
}

// Fonction helper pour appliquer un master dimmer à une fixture RGB
export async function applyMasterDimmer(fixtureId, intensityValue, propagateToLinked = true) {
  const store = window.dmxApp.store;
  const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
  if (!fixture) return;

  const channels = await window.dmxApp.getFixtureChannels(fixtureId);

  // Ne garder que les canaux couleur (hors blanc)
  const colorChannels = channels.filter(ch => ch.color && ch.color !== 'white');
  if (colorChannels.length === 0) return;

  if (!fixture.params) {
    fixture.params = {};
  }

  // RÉSOLUTION PROBLÈME 1 : Garder la couleur de base (targetColor) séparément
  // targetColor stocke la couleur choisie par le color picker ou les faders RGB indépendants
  // Elle n'est jamais multipliée et sert de référence pour l'affichage du fader
  
  // Si targetColor n'existe pas, l'initialiser avec les valeurs DMX actuelles
  if (!fixture.params.targetColor) {
    const rCh = colorChannels.find(ch => ch.color === 'red');
    const gCh = colorChannels.find(ch => ch.color === 'green');
    const bCh = colorChannels.find(ch => ch.color === 'blue');
    
    if (rCh && gCh && bCh) {
      // CORRECTION BUG VIRTUAL DIMMERS : Lire UNIQUEMENT depuis fixture.params (valeurs logiques)
      // NE JAMAIS utiliser store.dmx car il contient les valeurs finales (avec VD)
      const r = fixture.params && fixture.params[rCh.name] !== undefined ? fixture.params[rCh.name] : 0;
      const g = fixture.params && fixture.params[gCh.name] !== undefined ? fixture.params[gCh.name] : 0;
      const b = fixture.params && fixture.params[bCh.name] !== undefined ? fixture.params[bCh.name] : 0;
      const currentMax = Math.max(r, g, b);
      
      if (currentMax > 0) {
        // Reconstituer la couleur de base en normalisant depuis les valeurs logiques
        fixture.params.targetColor = {
          r: Math.round(r * 255 / currentMax),
          g: Math.round(g * 255 / currentMax),
          b: Math.round(b * 255 / currentMax)
        };
      } else {
        // Si tout est à zéro, initialiser avec une couleur par défaut (blanc)
        fixture.params.targetColor = { r: 255, g: 255, b: 255 };
      }
    }
  }
  
  // Utiliser targetColor pour calculer les nouvelles valeurs multipliées par l'intensité
  const targetColor = fixture.params.targetColor || { r: 255, g: 255, b: 255 };
  const ratio = intensityValue / 255; // Ratio d'intensité (0-1)
  const updatedColors = { red: null, green: null, blue: null };
  const channelUpdates = {}; // Pour mettre à jour la scène editable

  for (const ch of colorChannels) {
    let newValue;
    
    if (ch.color === 'red') {
      newValue = Math.round(targetColor.r * ratio);
      updatedColors.red = newValue;
    } else if (ch.color === 'green') {
      newValue = Math.round(targetColor.g * ratio);
      updatedColors.green = newValue;
    } else if (ch.color === 'blue') {
      newValue = Math.round(targetColor.b * ratio);
      updatedColors.blue = newValue;
    } else {
      continue;
    }

    newValue = Math.min(255, Math.max(0, newValue));
    fixture.params[ch.name] = newValue;

    await window.dmxApp.setChannel(ch.dmxChannel, newValue);
    
    // Stocker pour la mise à jour de scène editable (index 1-based)
    channelUpdates[ch.index] = newValue;
  }
  
  // Mettre à jour la scène active si elle est editable
  if (window.dmxApp.updateActiveSceneIfEditable) {
    window.dmxApp.updateActiveSceneIfEditable(fixtureId, channelUpdates);
  }

  if (window.dmxApp.updateIntensityFaderColor) {
    // Utiliser targetColor pour l'affichage, même si l'intensité est à zéro
    window.dmxApp.updateIntensityFaderColor(fixtureId, {
      intensity: intensityValue,
      colors: {
        r: targetColor.r,  // Toujours afficher la couleur de base
        g: targetColor.g,
        b: targetColor.b
      },
      force: !propagateToLinked
    });
  }

  // Propager aux fixtures liées si nécessaire
  if (propagateToLinked && window.dmxApp && window.dmxApp.linksManager) {
    const link = window.dmxApp.linksManager.getLinkForFixture(fixtureId);
    if (link) {
      for (const fixtureInLink of link.fixtures) {
        if (fixtureInLink.fixtureId !== fixtureId) {
          // Propager targetColor à la fixture liée AVANT d'appliquer le dimmer
          const linkedFixture = store.setup.fixtures.find(f => f.id === fixtureInLink.fixtureId);
          if (linkedFixture && targetColor) {
            if (!linkedFixture.params) linkedFixture.params = {};
            linkedFixture.params.targetColor = targetColor; // Copier targetColor
          }
          
          await applyMasterDimmer(fixtureInLink.fixtureId, intensityValue, false);
          
          // IMPORTANT : Mettre à jour le fader visuel de la fixture liée immédiatement
          if (window.dmxApp.updateIntensityFaderColor) {
            // Attendre un peu pour que le DMX soit mis à jour
            setTimeout(() => {
              window.dmxApp.updateIntensityFaderColor(fixtureInLink.fixtureId, {
                intensity: intensityValue,
                colors: targetColor ? { r: targetColor.r, g: targetColor.g, b: targetColor.b } : undefined,
                force: true
              });
            }, 50);
          }
        }
      }
    }
  }
}

// Fonction utilitaire pour mettre à jour un fader visuel (utilisée par MIDI)
export function updateFaderVisual(fixtureId, value) {
  // Pour les Virtual Dimmers
  const vdFader = faders[`vd_${fixtureId}`];
  if (vdFader && !vdFader.isDragging) {
    vdFader.setValue(value);
    // Mettre à jour aussi l'affichage du texte
    const container = vdFader.container;
    const valueDisplay = container.querySelector('.fader-value');
    if (valueDisplay) {
      valueDisplay.textContent = value;
    }
    return true;
  }
  
  // Pour les fixtures normales (par canal)
  // On ne fait rien ici car les fixtures normales sont gérées canal par canal
  return false;
}

// Fonction pour mettre à jour la couleur du fader d'intensité en mode compact
export function updateIntensityFaderColor(fixtureId, options = {}) {
  const store = window.dmxApp?.store;
  if (!store) return;

  const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
  if (!fixture) return;

  const fixtureType = store.fixtureTypes.find(ft => {
    const ftType = ft.typeId || ft.name;
    return ftType.toLowerCase() === fixture.type.toLowerCase();
  });
  const isRgbFixture = fixtureType && fixtureType.hasColorPicker;
  const isCompactMode = store.rgbDisplayMode === 'compact';

  if (!isRgbFixture || !isCompactMode) return;

  const rCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'red');
  const gCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'green');
  const bCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'blue');
  if (!rCh || !gCh || !bCh) return;

  // PRIORITÉ : Utiliser targetColor pour l'affichage si disponible
  // Cela garantit que la couleur de base reste visible même quand le dimmer est à 0
  let r, g, b;
  const colorsOpt = options.colors || {};
  
  if (colorsOpt.r != null && colorsOpt.g != null && colorsOpt.b != null) {
    // Couleur fournie explicitement via options
    r = colorsOpt.r;
    g = colorsOpt.g;
    b = colorsOpt.b;
  } else if (fixture.params && fixture.params.targetColor) {
    // Utiliser targetColor comme référence (couleur de base non multipliée)
    r = fixture.params.targetColor.r;
    g = fixture.params.targetColor.g;
    b = fixture.params.targetColor.b;
  } else {
    // Fallback : lire depuis fixture.params (valeurs logiques)
    // NE JAMAIS lire depuis store.dmx car il contient les valeurs finales (avec VD)
    r = fixture.params && fixture.params[rCh.name] !== undefined ? fixture.params[rCh.name] : 0;
    g = fixture.params && fixture.params[gCh.name] !== undefined ? fixture.params[gCh.name] : 0;
    b = fixture.params && fixture.params[bCh.name] !== undefined ? fixture.params[bCh.name] : 0;
  }

  // Calculer l'intensité actuelle depuis fixture.params (valeurs logiques) ou depuis options
  // NE JAMAIS lire depuis store.dmx car il contient les valeurs finales (avec VD)
  let intensityValue;
  if (typeof options.intensity === 'number') {
    intensityValue = options.intensity;
  } else {
    // Lire depuis fixture.params (valeurs logiques)
    const r = fixture.params && fixture.params[rCh.name] !== undefined ? fixture.params[rCh.name] : 0;
    const g = fixture.params && fixture.params[gCh.name] !== undefined ? fixture.params[gCh.name] : 0;
    const b = fixture.params && fixture.params[bCh.name] !== undefined ? fixture.params[bCh.name] : 0;
    intensityValue = Math.max(r, g, b);
  }

  const fixtureElement = document.querySelector(`.fixture-group[data-fixture-id="${fixtureId}"]`);
  if (!fixtureElement) return;

  const faderFill = fixtureElement.querySelector('.master-intensity-fader .fader-fill');
  if (faderFill) {
    // Toujours afficher targetColor (couleur de base), pas les valeurs DMX multipliées
    faderFill.style.background = `rgb(${r}, ${g}, ${b})`;
  }

  const valueDisplay = fixtureElement.querySelector('.master-intensity-fader .fader-value');
  if (valueDisplay) {
    valueDisplay.textContent = intensityValue;
  }

  const intensityFader = faders[`intensity_${fixtureId}`];
  if (intensityFader) {
    if (options.force || !intensityFader.isDragging) {
      // Si une durée de fade est fournie, animer le fader
      if (options.fadeDuration && options.fadeDuration > 0) {
        const refreshRate = store.faderAnimationRate || 10;
        intensityFader.setValueAnimated(intensityValue, options.fadeDuration, refreshRate);
      } else {
      intensityFader.setValue(intensityValue);
      }
    }
  }
  
  // NOUVEAU : Mettre à jour aussi les custom desks si actifs
  if (store.isCustomDeskActive && window.dmxApp && window.dmxApp.customDesksManager) {
    window.dmxApp.customDesksManager.updateFixtureFaders(fixtureId);
  }
}

// Fonction pour mettre à jour les faders RGB individuels en mode complet
export function updateFullModeRgbFaders(fixtureId, fixtureState) {
  const store = window.dmxApp?.store;
  if (!store) return;

  const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
  if (!fixture) return;

  const fixtureType = store.fixtureTypes.find(ft => {
    const ftType = ft.typeId || ft.name;
    return ftType.toLowerCase() === fixture.type.toLowerCase();
  });
  if (!fixtureType || !fixtureType.hasColorPicker) return;

  const isFullMode = store.rgbDisplayMode === 'full';
  if (!isFullMode) return;

  // Trouver les canaux RGB
  const rCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'red');
  const gCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'green');
  const bCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'blue');
  if (!rCh || !gCh || !bCh) return;

  // Mettre à jour chaque fader RGB individuellement
  const channels = [rCh, gCh, bCh];
  const refreshRate = store.faderAnimationRate || 10;
  
  channels.forEach(ch => {
    const dmxChannel = fixture.startAddress + (ch.index - 1);
    const fader = faders[dmxChannel];
    if (fader && fixtureState && fixtureState[ch.name] !== undefined) {
      const value = fixtureState[ch.name];
      if (!fader.isDragging) {
        // Si une durée de fade est fournie, animer le fader
        if (fadeDuration && fadeDuration > 0) {
          fader.setValueAnimated(value, fadeDuration, refreshRate);
        } else {
          fader.setValue(value);
        }
      }
      // Mettre à jour aussi fixture.params pour la cohérence
      if (!fixture.params) fixture.params = {};
      fixture.params[ch.name] = value;
    }
  });
}

export async function renderFixtures() {
  if (!window.dmxApp) {
    setTimeout(renderFixtures, 100);
    return;
  }
  
  const container = document.getElementById('fixtures-container');
  
  // Si le container n'existe pas (par exemple sur la page config), ne rien faire
  if (!container) {
    return;
  }
  
  const store = window.dmxApp.store;
  
  // Utiliser le système de debug
  if (window.dmxApp?.debug) {
    window.dmxApp.debug.render('renderFixtures() appelé - Mode:', store.mode);
  }
  
  if (!store.setup || !store.setup.fixtures || store.setup.fixtures.length === 0) {
    container.innerHTML = renderEditConfigBar() + '<div class="empty-state"><h3>Aucune fixture configurée</h3><p>Cliquez sur "Add Fixture" pour commencer</p></div>';
    return;
  }
  
  // IMPORTANT : Ne pas réinitialiser l'interface si on est en mode custom desk
  if (store.isCustomDeskActive) {
    debug.render('  → Mode custom desk actif, skip renderFixtures');
    return;
  }
  
  // Filtrer les fixtures selon le desk en mode LIVE
  let fixturesToRender = store.setup.fixtures;
  if (store.mode === 'LIVE' && !store.isCustomDeskActive) {
    // En mode desk normal (1 ou 2), filtrer par propriété d1/d2
    const currentDesk = store.currentDesk || 1;
    fixturesToRender = store.setup.fixtures.filter(fx => {
      return fx[`d${currentDesk}`] === true;
    });
    
    // Appliquer l'ordre personnalisé si disponible
    const orderKey = `desk${currentDesk}FixtureOrder`;
    const customOrder = store.setup[orderKey];
    if (customOrder && Array.isArray(customOrder) && customOrder.length > 0) {
      fixturesToRender = sortByCustomOrder(fixturesToRender, customOrder, 'id');
    }
  }
  // En mode custom desk, on affiche tout et applyCustomLayout gérera le filtrage et le positionnement
  
  // Nettoyer les anciens faders
  Object.values(faders).forEach(f => f.destroy && f.destroy());
  // NE PAS réinitialiser l'objet car les callbacks y font référence
  // À la place, vider les propriétés existantes
  for (const key in faders) {
    delete faders[key];
  }
  
  container.innerHTML = renderEditConfigBar();
  
  // Ajouter les boutons de groupes de links si on est en mode LINKS
  if (store.editMode === 'links') {
    const editConfigBar = container.querySelector('.edit-config-bar');
    if (editConfigBar) {
      const linksManager = window.dmxApp?.linksManager;
      if (linksManager) {
        const linksPaletteContainer = document.createElement('div');
        linksPaletteContainer.className = 'desk-links-toolbar';
        
        const links = store.links || [];
        links.forEach((link, index) => {
          const button = document.createElement('button');
          button.className = 'desk-link-button';
          const displayIndex = index + 1;
          button.textContent = `LINK ${displayIndex}`;
          const color = link?.color || '#ff6b6b';
          button.style.setProperty('--link-color', color);
          if (linksManager.currentEditingLinkId && link.id === linksManager.currentEditingLinkId) {
            button.classList.add('active');
          }
          button.onclick = () => {
            linksManager.currentEditingLinkId = link.id;
            window.dmxApp.updateLinkVisuals();
            // Re-render pour mettre à jour les boutons actifs
            renderFixtures();
          };
          linksPaletteContainer.appendChild(button);
        });
        
        const addButton = document.createElement('button');
        addButton.className = 'desk-link-button add';
        addButton.textContent = '+';
        addButton.onclick = () => {
          const newLinkId = linksManager.createLink();
          linksManager.currentEditingLinkId = newLinkId;
          // Les links seront sauvegardés dans la scène lors de toggleLinksEditMode() ou recallScene()
          // Re-render pour afficher le nouveau bouton
          renderFixtures();
        };
        linksPaletteContainer.appendChild(addButton);
        
        editConfigBar.appendChild(linksPaletteContainer);
      }
    }
  }
  
  // Déterminer si une fixture a un color picker
  const hasColorPicker = (fixtureType) => {
    if (!fixtureType) return false;
    const targetName = typeof fixtureType === 'string'
      ? fixtureType.toLowerCase()
      : String(fixtureType?.name || '').toLowerCase();
    const type = store.fixtureTypes.find(ft => String(ft.name || '').toLowerCase() === targetName);
    return !!type?.hasColorPicker;
  };
  
  for (const fx of fixturesToRender) {
    // Cas spécial : Virtual Dimmer
    if (fx.type === 'virtualDimmer') {
      const fixtureDiv = document.createElement('div');
      fixtureDiv.className = 'fixture-group single-channel virtual-dimmer-fixture';
      fixtureDiv.dataset.fixtureId = fx.id;
      
      // Compter les cibles
      const targetCount = fx.vdTargets ? fx.vdTargets.length : 0;
      
      // Header avec nom en orange (sans bouton de suppression, qui sera en bas)
      const headerHTML = `
        <div class="fixture-header">
          <div class="fixture-info">
            <div class="fixture-name" data-fixture-id="${fx.id}" style="color: #ffa500;">${fx.name}</div>
            <div class="fixture-details">Virtual Dimmer • ${targetCount} cible(s)</div>
          </div>
        </div>
      `;
      
      fixtureDiv.innerHTML = headerHTML;
      
      // Un seul fader
      const fadersRow = document.createElement('div');
      fadersRow.className = 'faders-row';
      
      const currentValue = fx.params?.dimmer || 255;
      
      // Vérifier si ce VD a un mapping MIDI (visible uniquement en mode MIDI Learn)
      const midiMapping = window.dmxApp && window.dmxApp.midiManager ? 
        window.dmxApp.midiManager.getMapping('fader', fx.id) : null;
      const midiBadge = (midiMapping && store.midiLearnMode) ? 
        `<span class="midi-badge" data-fixture-id="${fx.id}" onclick="window.removeMidiMapping('fader', '${fx.id}', undefined, event);" title="Cliquer pour supprimer l'assignation MIDI">${midiMapping.type === 'note' ? 'Note' : 'CC'} ${midiMapping.number} ×</span>` : '';
      
      const faderDiv = document.createElement('div');
      faderDiv.className = 'fader color-dimmer virtual-dimmer-fader';
      faderDiv.dataset.vdId = fx.id;
      faderDiv.innerHTML = `
        <div class="fader-track-container">
          <div class="fader-track" style="border-color: #9c27b0;">
            <div class="fader-fill" style="background: linear-gradient(to top, #9c27b0, #ce93d8);"></div>
            <div class="fader-thumb" style="background: linear-gradient(to bottom, #e1bee7, #9c27b0);"></div>
          </div>
        </div>
        <div class="fader-value">${currentValue}</div>
        <div class="fader-label" style="color: #ce93d8;">VD</div>
        ${midiBadge}
      `;
      
      fadersRow.appendChild(faderDiv);
      fixtureDiv.appendChild(fadersRow);
      
      // Initialiser le fader avec callback personnalisé
      const fader = new Fader(faderDiv, currentValue, (value) => {
        if (!fx.params) fx.params = {};
        fx.params.dimmer = value;
        
        // Appliquer aux cibles
        if (window.dmxApp && window.dmxApp.virtualDimmersManager) {
          window.dmxApp.virtualDimmersManager.setVirtualDimmerValue(fx.id, value);
        }
        
        faderDiv.querySelector('.fader-value').textContent = value;
      });
      
      // Stocker le fader pour pouvoir le mettre à jour depuis MIDI
      faders[`vd_${fx.id}`] = fader;
      
      // Initialiser les visuels
      fader.updateVisuals(currentValue);
      
      // Gestionnaire de clic pour MIDI Learn
      if (store.midiLearnMode) {
        faderDiv.addEventListener('click', (e) => {
          // Ne pas assigner si on clique sur le badge (pour supprimer)
          if (e.target.closest('.midi-badge')) return;
          if (e.target.closest('.fader-track-container')) {
            if (window.dmxApp && window.dmxApp.midiManager) {
              window.dmxApp.midiManager.assignCC('fader', fx.id);
            }
          }
        });
      }
      
      // Boutons d'édition
      const editControlsDiv = document.createElement('div');
      editControlsDiv.className = 'fixture-edit-controls';
      editControlsDiv.innerHTML = `
        <div class="edit-controls-row">
          <button class="btn-icon" data-action="move-left" data-fixture-id="${fx.id}" title="Déplacer à gauche">◀</button>
          <button class="btn-icon" data-action="move-right" data-fixture-id="${fx.id}" title="Déplacer à droite">▶</button>
        </div>
        <div class="edit-controls-row edit-controls-bottom">
          <button class="btn-icon" data-action="edit-name" data-fixture-id="${fx.id}" title="Renommer">✏️</button>
          <button class="btn-icon delete fixture-delete-btn" data-action="delete" data-fixture-id="${fx.id}" title="Supprimer">🗑️</button>
        </div>
      `;
      
      // Attacher les événements
      editControlsDiv.querySelector('[data-action="move-left"]').addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.dmxApp && window.dmxApp.fixturesManager) {
          window.dmxApp.fixturesManager.moveFixture(fx.id, -1);
        }
      });
      editControlsDiv.querySelector('[data-action="move-right"]').addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.dmxApp && window.dmxApp.fixturesManager) {
          window.dmxApp.fixturesManager.moveFixture(fx.id, 1);
        }
      });
      editControlsDiv.querySelector('[data-action="edit-name"]').addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.dmxApp && window.dmxApp.fixturesManager) {
          window.dmxApp.fixturesManager.startEditFixtureName(fx.id);
        }
      });
      editControlsDiv.querySelector('[data-action="delete"]').addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.dmxApp && window.dmxApp.fixturesManager) {
          window.dmxApp.fixturesManager.removeFixture(fx.id);
        }
      });
      
      fixtureDiv.appendChild(editControlsDiv);
      
      // Bouton SEL
      const selButton = document.createElement('button');
      selButton.className = 'btn-sel';
      selButton.textContent = 'SEL';
      selButton.style.display = 'none';
      selButton.onclick = () => {
        if (window.dmxApp && window.dmxApp.handleVdSelClick) {
          window.dmxApp.handleVdSelClick(fx.id);
        }
      };
      fixtureDiv.appendChild(selButton);
      
      // Mode Arrange : ajouter les événements de drag & drop
      if (store.arrangeMode && store.mode === 'LIVE' && typeof store.currentDesk === 'number') {
        fixtureDiv.draggable = true;
        fixtureDiv.addEventListener('dragstart', (e) => handleArrangeDragStart(e, 'fixture', fx.id));
        fixtureDiv.addEventListener('dragover', handleArrangeDragOver);
        fixtureDiv.addEventListener('dragleave', handleArrangeDragLeave);
        fixtureDiv.addEventListener('drop', (e) => handleArrangeDrop(e, 'fixture', fx.id));
        fixtureDiv.addEventListener('dragend', handleArrangeDragEnd);
      }
      
      container.appendChild(fixtureDiv);
      continue; // Passer à la fixture suivante
    }
    
    // Fixture normale
    const channels = await window.dmxApp.getFixtureChannels(fx.id);
    
    const isMultiChannel = fx.channelCount > 1;
    const fixtureDiv = document.createElement('div');
    fixtureDiv.className = `fixture-group ${isMultiChannel ? 'multi-channel' : 'single-channel'}`;
    fixtureDiv.dataset.fixtureId = fx.id;
    
    // Affichage des canaux (sans "CH", simplifié si 1 seul canal)
    let channelDisplay;
    if (fx.channelCount === 1) {
      channelDisplay = `${fx.startAddress}`;
    } else {
      channelDisplay = `${fx.startAddress}-${fx.startAddress + fx.channelCount - 1}`;
    }
    
    // Header (sans bouton de suppression, qui sera en bas)
    const headerHTML = `
      <div class="fixture-header">
        <div class="fixture-info">
          <div class="fixture-name" data-fixture-id="${fx.id}">${fx.name}</div>
          <div class="fixture-details">${fx.type} · ${channelDisplay}</div>
        </div>
      </div>
    `;
    
    fixtureDiv.innerHTML = headerHTML;
    
    // Vérifier si on doit afficher en mode compact (un seul fader d'intensité)
    // Le mode compact s'applique maintenant aussi en EDIT pour faciliter le MIDI learn
    const isRgbFixture = hasColorPicker(fx.type);
    const isCompactMode = store.rgbDisplayMode === 'compact';
    const shouldUseCompactMode = isRgbFixture && isCompactMode;
    
    // Ajouter la classe compact-rgb si nécessaire
    if (shouldUseCompactMode) {
      fixtureDiv.classList.add('compact-rgb');
    }
    
    // Faders
    const fadersRow = document.createElement('div');
    fadersRow.className = 'faders-row';
    
    if (shouldUseCompactMode) {
      // Mode COMPACT : un seul fader d'intensité
      
      // Calculer la valeur d'intensité actuelle (max des canaux RGB + blanc si présent)
      const colorChannels = channels.filter(ch => ch.color && ch.color !== 'white');
      const whiteChannel = channels.find(ch => ch.color === 'white');
      let maxValue = 0;
      
      // CORRECTION BUG VIRTUAL DIMMERS : Lire UNIQUEMENT depuis fixture.params (valeurs logiques)
      // NE JAMAIS utiliser store.dmx comme fallback car il contient les valeurs finales (avec VD)
      for (const ch of colorChannels) {
        const val = fx.params && fx.params[ch.name] !== undefined
          ? fx.params[ch.name]
          : 0;  // Pas de fallback vers store.dmx (contient valeurs finales avec VD)
        if (val > maxValue) maxValue = val;
      }
      // Ajouter le blanc au calcul d'intensité
      if (whiteChannel) {
        const w = fx.params && fx.params[whiteChannel.name] !== undefined
          ? fx.params[whiteChannel.name]
          : 0;  // Pas de fallback vers store.dmx (contient valeurs finales avec VD)
        if (w > maxValue) maxValue = w;
      }
      
      // Calculer la couleur du fader (couleur actuelle du fixture, avec blanc réintégré)
      let faderColor = '#888888';
      if (colorChannels.length >= 3) {
        // CORRECTION BUG VIRTUAL DIMMERS : Lire UNIQUEMENT depuis fixture.params (valeurs logiques)
        // NE JAMAIS utiliser store.dmx comme fallback car il contient les valeurs finales (avec VD)
        let r = fx.params && fx.params[colorChannels[0].name] !== undefined
          ? fx.params[colorChannels[0].name]
          : 0;  // Pas de fallback vers store.dmx (contient valeurs finales avec VD)
        let g = fx.params && fx.params[colorChannels[1].name] !== undefined
          ? fx.params[colorChannels[1].name]
          : 0;  // Pas de fallback vers store.dmx (contient valeurs finales avec VD)
        let b = fx.params && fx.params[colorChannels[2].name] !== undefined
          ? fx.params[colorChannels[2].name]
          : 0;  // Pas de fallback vers store.dmx (contient valeurs finales avec VD)
        // Réintégrer le blanc dans RGB pour l'affichage
        if (whiteChannel) {
          const w = fx.params && fx.params[whiteChannel.name] !== undefined
            ? fx.params[whiteChannel.name]
            : 0;  // Pas de fallback vers store.dmx (contient valeurs finales avec VD)
          r = Math.min(255, r + w);
          g = Math.min(255, g + w);
          b = Math.min(255, b + w);
        }
        faderColor = `rgb(${r}, ${g}, ${b})`;
      }
      
      // Vérifier si ce fader a un mapping MIDI (visible uniquement en mode MIDI Learn)
      const midiMapping = window.dmxApp && window.dmxApp.midiManager ? 
        window.dmxApp.midiManager.getMapping('fader', fx.id, 'intensity') : null;
      const midiBadge = (midiMapping && store.midiLearnMode) ? 
        `<span class="midi-badge" data-fixture-id="${fx.id}" data-channel-index="intensity" onclick="window.removeMidiMapping('fader', '${fx.id}', 'intensity', event);" title="Cliquer pour supprimer l'assignation MIDI">${midiMapping.type === 'note' ? 'Note' : 'CC'} ${midiMapping.number} ×</span>` : '';
      
      const faderDiv = document.createElement('div');
      faderDiv.className = 'fader master-intensity-fader';
      faderDiv.dataset.fixtureId = fx.id;
      faderDiv.innerHTML = `
        <div class="fader-value" id="val-intensity-${fx.id}">${maxValue}</div>
        <div class="fader-track-container" data-fixture-id="${fx.id}">
          <div class="fader-track">
            <div class="fader-fill" style="background: ${faderColor};"></div>
            <div class="fader-thumb"></div>
          </div>
        </div>
        <div class="fader-label">Intensity</div>
        ${midiBadge}
      `;
      
      // Gestionnaire de clic pour MIDI Learn
      if (store.midiLearnMode) {
        faderDiv.addEventListener('click', (e) => {
          // Ne pas assigner si on clique sur le badge (pour supprimer)
          if (e.target.closest('.midi-badge')) return;
          if (e.target.closest('.fader-track-container')) {
            if (window.dmxApp && window.dmxApp.midiManager) {
              window.dmxApp.midiManager.assignCC('fader', fx.id, 'intensity');
            }
          }
        });
      }
      
      fadersRow.appendChild(faderDiv);
      fixtureDiv.appendChild(fadersRow);
      
      // Initialiser le fader avec callback personnalisé pour master dimmer
      const trackContainer = faderDiv.querySelector('.fader-track-container');
      if (trackContainer) {
        const fader = new Fader(trackContainer, null, async (value) => {
          await applyMasterDimmer(fx.id, value);
          faderDiv.querySelector('.fader-value').textContent = value;
          
          // Mettre à jour la couleur du fader en utilisant targetColor (pas store.dmx)
          const currentFixture = store.setup.fixtures.find(f => f.id === fx.id);
          const targetColor = currentFixture?.params?.targetColor;
          
          if (targetColor) {
            const faderFill = faderDiv.querySelector('.fader-fill');
            if (faderFill) {
              faderFill.style.background = `rgb(${targetColor.r}, ${targetColor.g}, ${targetColor.b})`;
            }
          }
          
          // IMPORTANT : Mettre à jour visuellement les faders liés
          if (window.dmxApp && window.dmxApp.linksManager) {
            const link = window.dmxApp.linksManager.getLinkForFixture(fx.id);
            
            if (link) {
              for (const fixtureInLink of link.fixtures) {
                if (fixtureInLink.fixtureId !== fx.id) {
                  const linkedFader = faders[`intensity_${fixtureInLink.fixtureId}`];
                  
                  if (linkedFader && !linkedFader.isDragging) {
                    linkedFader.setValue(value);
                    // Mettre à jour la couleur du fader lié en utilisant targetColor
                    if (window.dmxApp.updateIntensityFaderColor) {
                      const linkedFixture = window.dmxApp.store.setup.fixtures.find(f => f.id === fixtureInLink.fixtureId);
                      // Utiliser targetColor de la fixture liée, ou celui de la fixture principale si pas encore défini
                      const target = linkedFixture?.params?.targetColor || targetColor;
                      window.dmxApp.updateIntensityFaderColor(fixtureInLink.fixtureId, {
                        intensity: value,
                        colors: target ? { r: target.r, g: target.g, b: target.b } : undefined,
                        force: false
                      });
                    }
                  }
                }
              }
            }
          }
        });
        fader.setValue(maxValue);
        faders[`intensity_${fx.id}`] = fader;
      }
      
    } else {
      // Mode FULL : tous les faders
      
      for (const ch of channels) {
        const colorClass = ch.color ? `color-${ch.color}` : '';
        
        // CORRECTION BUG VIRTUAL DIMMERS : Lire UNIQUEMENT depuis fixture.params (valeurs logiques)
        // NE JAMAIS utiliser store.dmx comme fallback car il contient les valeurs finales (avec VD)
        const currentValue = fx.params && fx.params[ch.name] !== undefined
          ? fx.params[ch.name]
          : 0;  // Pas de fallback vers store.dmx (contient valeurs finales avec VD)
        
        // Vérifier si ce fader a un mapping MIDI (visible uniquement en mode MIDI Learn)
        const channelIndex = ch.dmxChannel - fx.startAddress;
        const midiMapping = window.dmxApp && window.dmxApp.midiManager ? 
          window.dmxApp.midiManager.getMapping('fader', fx.id, channelIndex) : null;
        const midiBadge = (midiMapping && store.midiLearnMode) ? 
          `<span class="midi-badge" data-fixture-id="${fx.id}" data-channel-index="${channelIndex}" onclick="window.removeMidiMapping('fader', '${fx.id}', ${channelIndex}, event);" title="Cliquer pour supprimer l'assignation MIDI">${midiMapping.type === 'note' ? 'Note' : 'CC'} ${midiMapping.number} ×</span>` : '';
        
        // Indicateur locked
        const isLocked = store.lockedChannels[ch.dmxChannel - 1] !== -1;
        const lockedIndicator = isLocked ? '<span class="locked-channel-indicator">🔒</span>' : '';
        
        const faderDiv = document.createElement('div');
        faderDiv.className = `fader ${colorClass}`;
        faderDiv.dataset.fixtureId = fx.id;
        faderDiv.dataset.channelIndex = channelIndex;
        faderDiv.innerHTML = `
          <div class="fader-value" id="val-${ch.dmxChannel}">${currentValue}${lockedIndicator}</div>
          <div class="fader-track-container" data-channel="${ch.dmxChannel}">
            <div class="fader-track">
              <div class="fader-fill"></div>
              <div class="fader-thumb"></div>
            </div>
          </div>
          <div class="fader-label">${isMultiChannel && ch.name.length > 5 ? ch.name.charAt(0) : ch.name}</div>
          ${midiBadge}
        `;
        
        // Gestionnaire de clic pour MIDI Learn
        if (store.midiLearnMode) {
          faderDiv.addEventListener('click', (e) => {
            // Ne pas assigner si on clique sur le badge (pour supprimer)
            if (e.target.closest('.midi-badge')) return;
            if (e.target.closest('.fader-track-container')) {
              if (window.dmxApp && window.dmxApp.midiManager) {
                window.dmxApp.midiManager.assignCC('fader', fx.id, channelIndex);
              }
            }
          });
        }
        
        fadersRow.appendChild(faderDiv);
      }
      
      fixtureDiv.appendChild(fadersRow);
    }
    
    // Bouton color picker si la fixture est RGB/RGBW/RGBAW
    if (hasColorPicker(fx.type)) {
      const colorPickerBtn = document.createElement('button');
      colorPickerBtn.className = 'color-picker-btn';
      colorPickerBtn.id = `preview-${fx.id}`;
      colorPickerBtn.onclick = () => window.dmxApp.colorPicker.open(fx.id);
      fixtureDiv.appendChild(colorPickerBtn);
    }
    
    // Contrôles d'édition (visibles uniquement en mode EDIT)
    const editControlsDiv = document.createElement('div');
    editControlsDiv.className = 'fixture-edit-controls';
    editControlsDiv.innerHTML = `
      <div class="edit-controls-row">
        <button class="btn-icon" data-action="move-left" data-fixture-id="${fx.id}" title="Déplacer à gauche">◀</button>
        <button class="btn-icon" data-action="move-right" data-fixture-id="${fx.id}" title="Déplacer à droite">▶</button>
      </div>
      <div class="edit-controls-row edit-controls-bottom">
        <button class="btn-icon" data-action="edit-name" data-fixture-id="${fx.id}" title="Renommer">✏️</button>
        <button class="btn-icon delete fixture-delete-btn" data-action="delete" data-fixture-id="${fx.id}" title="Supprimer">🗑️</button>
      </div>
    `;
    
    // Attacher les événements
    editControlsDiv.querySelector('[data-action="move-left"]').addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.dmxApp && window.dmxApp.fixturesManager) {
        window.dmxApp.fixturesManager.moveFixture(fx.id, -1);
      }
    });
    editControlsDiv.querySelector('[data-action="move-right"]').addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.dmxApp && window.dmxApp.fixturesManager) {
        window.dmxApp.fixturesManager.moveFixture(fx.id, 1);
      }
    });
    editControlsDiv.querySelector('[data-action="edit-name"]').addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.dmxApp && window.dmxApp.fixturesManager) {
        window.dmxApp.fixturesManager.startEditFixtureName(fx.id);
      }
    });
    editControlsDiv.querySelector('[data-action="delete"]').addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.dmxApp && window.dmxApp.fixturesManager) {
        window.dmxApp.fixturesManager.removeFixture(fx.id);
      }
    });
    
    fixtureDiv.appendChild(editControlsDiv);
    
    // Bouton SEL (visible uniquement en mode édition links/VD)
    const selButton = document.createElement('button');
    selButton.className = 'btn-sel';
    selButton.textContent = 'SEL';
    selButton.style.display = 'none'; // Masqué par défaut
    selButton.onclick = () => {
      if (window.dmxApp && window.dmxApp.handleSelClick) {
        window.dmxApp.handleSelClick(fx.id);
      }
    };
    fixtureDiv.appendChild(selButton);
    
    // Mode Arrange : ajouter les événements de drag & drop
    if (store.arrangeMode && store.mode === 'LIVE' && typeof store.currentDesk === 'number') {
      fixtureDiv.draggable = true;
      fixtureDiv.addEventListener('dragstart', (e) => handleArrangeDragStart(e, 'fixture', fx.id));
      fixtureDiv.addEventListener('dragover', handleArrangeDragOver);
      fixtureDiv.addEventListener('dragleave', handleArrangeDragLeave);
      fixtureDiv.addEventListener('drop', (e) => handleArrangeDrop(e, 'fixture', fx.id));
      fixtureDiv.addEventListener('dragend', handleArrangeDragEnd);
    }
    
    container.appendChild(fixtureDiv);
    
    // Initialiser les faders (sauf si déjà fait en mode compact)
    if (!fx.params) fx.params = {};
    
    if (!shouldUseCompactMode) {
      // Mode FULL : initialiser les faders normalement
      for (const ch of channels) {
        const trackContainer = fixtureDiv.querySelector(`[data-channel="${ch.dmxChannel}"]`);
        if (trackContainer) {
          const fader = new Fader(trackContainer, ch.dmxChannel, window.dmxApp.api);
          // CORRECTION BUG VIRTUAL DIMMERS : Lire UNIQUEMENT depuis fixture.params (valeurs logiques)
          // NE JAMAIS utiliser store.dmx comme fallback car il contient les valeurs finales (avec VD)
          // Si params n'est pas défini, utiliser 0 (pas de fallback vers store.dmx)
          const currentValue = fx.params && fx.params[ch.name] !== undefined
            ? fx.params[ch.name]
            : 0;  // Pas de fallback vers store.dmx (contient valeurs finales avec VD)
          fader.setValue(currentValue);
          faders[ch.dmxChannel] = fader;
          
          // Initialiser les params de la fixture avec la valeur logique
          if (!fx.params) fx.params = {};
          fx.params[ch.name] = currentValue;
        }
      }
    } else {
      // Mode COMPACT : initialiser les params avec les valeurs actuelles (valeurs logiques)
      // NE JAMAIS initialiser depuis store.dmx car il contient les valeurs finales (avec VD)
      // Si params n'est pas défini, initialiser à 0
      if (!fx.params) fx.params = {};
      for (const ch of channels) {
        // Si la valeur n'existe pas encore dans fixture.params, initialiser à 0
        // (pas de fallback vers store.dmx qui contient les valeurs finales avec VD)
        if (fx.params[ch.name] === undefined) {
          fx.params[ch.name] = 0;
        }
      }
    }
    
    // Mettre à jour l'aperçu de couleur si applicable
    if (hasColorPicker(fx.type) && window.dmxApp.colorPicker) {
      setTimeout(() => {
        window.dmxApp.colorPicker.updateFixtureColorPreview(fx.id);
      }, 50);
    }
  }
  
  // Ajouter les scènes à la fin des fixtures
  renderScenesInFixturesGrid(container);
  
  // En mode LIVE : appliquer les contours colorés selon les links de la scène active
  if (store.mode === 'LIVE' && store.lastActiveSceneId) {
    setTimeout(() => {
      if (window.dmxApp && window.dmxApp.updateLiveFaderLinkVisuals) {
        window.dmxApp.updateLiveFaderLinkVisuals(store.lastActiveSceneId);
      }
    }, 100); // Petite attente pour laisser le DOM se construire
  }
  
  // Ajuster la hauteur des colonnes de boutons pour correspondre aux conteneurs de faders en mode LIVE
  if (store.mode === 'LIVE') {
    // Nettoyer l'ancien listener de resize s'il existe
    if (adjustSceneColumnHeightsFn) {
      window.removeEventListener('resize', adjustSceneColumnHeightsFn);
      adjustSceneColumnHeightsFn = null;
    }
    
    // Fonction pour ajuster les hauteurs basée sur une hauteur de ligne fixe
    const adjustSceneColumnHeights = () => {
      const sceneColumns = container.querySelectorAll('.scene-column');
      const allFixtures = container.querySelectorAll('.fixture-group');
      
      if (sceneColumns.length === 0 || allFixtures.length === 0) return;
      
      // Attendre que le DOM soit complètement stable
      // En utilisant plusieurs frames d'animation pour garantir que tous les calculs CSS sont terminés
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          // Mesurer la hauteur réelle d'une fixture après que le layout soit stabilisé
          const firstFixture = allFixtures[0];
          const fixtureRect = firstFixture.getBoundingClientRect();
          const targetHeight = Math.floor(fixtureRect.height);
          
          // Si la hauteur est 0 ou invalide, réessayer plus tard
          if (targetHeight <= 0) {
            setTimeout(() => adjustSceneColumnHeights(), 100);
            return;
          }
          
          // Appliquer cette hauteur à toutes les colonnes de scènes
          sceneColumns.forEach(col => {
            const buttons = col.querySelectorAll('.scene-button');
            const slots = col.querySelectorAll('.scene-slot');
            const buttonsCount = buttons.length;
            
            if (buttonsCount === 0) return;
            
            // Lire les valeurs de padding et gap du CSS
            const colStyles = window.getComputedStyle(col);
            const paddingTop = parseFloat(colStyles.paddingTop) || 0;
            const paddingBottom = parseFloat(colStyles.paddingBottom) || 0;
            const gap = parseFloat(colStyles.gap) || 0;
            
            // Calculer la hauteur disponible pour les boutons
            const totalPadding = paddingTop + paddingBottom;
            const totalGaps = gap * (buttonsCount - 1);
            const availableHeight = targetHeight - totalPadding - totalGaps;
            const buttonHeight = Math.floor(availableHeight / buttonsCount);
            
            // Fixer la hauteur de la colonne
            col.style.height = `${targetHeight}px`;
            col.style.minHeight = `${targetHeight}px`;
            col.style.maxHeight = `${targetHeight}px`;
            
            // Appliquer la hauteur calculée aux boutons et slots
            buttons.forEach(btn => {
              btn.style.height = `${buttonHeight}px`;
              btn.style.minHeight = `${buttonHeight}px`;
              btn.style.maxHeight = `${buttonHeight}px`;
            });
            
            slots.forEach(slot => {
              slot.style.height = `${buttonHeight}px`;
              slot.style.minHeight = `${buttonHeight}px`;
              slot.style.maxHeight = `${buttonHeight}px`;
            });
          });
        });
      });
    };
    
    // Créer une fonction debounced pour le resize
    const handleResize = () => {
      if (resizeTimeout) {
        clearTimeout(resizeTimeout);
      }
      resizeTimeout = setTimeout(() => {
        adjustSceneColumnHeights();
      }, 150); // Debounce de 150ms
    };
    
    // Stocker la fonction pour pouvoir la nettoyer plus tard
    adjustSceneColumnHeightsFn = handleResize;
    
    // Ajouter le listener pour le redimensionnement
    window.addEventListener('resize', handleResize);
    
    // Appel initial - la fonction gère elle-même le timing
    adjustSceneColumnHeights();
  } else {
    // En mode EDIT, nettoyer le listener s'il existe
    if (adjustSceneColumnHeightsFn) {
      window.removeEventListener('resize', adjustSceneColumnHeightsFn);
      adjustSceneColumnHeightsFn = null;
    }
    if (resizeTimeout) {
      clearTimeout(resizeTimeout);
      resizeTimeout = null;
    }
  }
  
  // Nettoyer l'ancien interval avant d'en créer un nouveau
  if (fixturesUpdateInterval) {
    clearInterval(fixturesUpdateInterval);
  }
  
  // Update loop pour les valeurs (synchroniser avec fixture.params, pas store.dmx)
  fixturesUpdateInterval = setInterval(() => {
    if (store.activeTab !== 'fixtures') return;
    
    for (const fx of store.setup.fixtures) {
      // Trouver le type de fixture pour mapper les canaux
      const fixtureType = store.fixtureTypes.find(ft => 
        ft.name?.toLowerCase() === fx.type?.toLowerCase()
      );
      
      if (!fixtureType || !fixtureType.channels) continue;
      
      for (let i = 0; i < fx.channelCount && i < fixtureType.channels.length; i++) {
        const dmxCh = fx.startAddress + i;
        const channelDef = fixtureType.channels[i];
        const paramName = channelDef?.name;
        
        // CORRECTION BUG VIRTUAL DIMMERS : Lire UNIQUEMENT depuis fixture.params (valeurs logiques)
        // NE JAMAIS utiliser store.dmx comme fallback car il contient les valeurs finales (avec VD)
        // Si params n'est pas défini, utiliser 0 (pas de fallback vers store.dmx)
        const val = fx.params && paramName && fx.params[paramName] !== undefined
          ? fx.params[paramName]
          : 0;  // Pas de fallback vers store.dmx (contient valeurs finales avec VD)
        
        const fader = faders[dmxCh];
        
        // Ne mettre à jour que si la valeur a changé, qu'on ne drag pas, et qu'aucune animation n'est en cours
        if (fader && !fader.isDragging && !fader.animationInterval && fader.currentValue !== val) {
          fader.setValue(val);
        }
      }
    }
  }, 100);
}

// Rendre les scènes directement dans la grille des fixtures
function renderScenesInFixturesGrid(container) {
  if (!window.dmxApp || !window.dmxApp.store) return;
  
  const store = window.dmxApp.store;
  const scenesPerColumn = 4;
  const isLiveMode = store.mode === 'LIVE';
  const isEditMode = !isLiveMode;
  const currentDesk = store.currentDesk || 1;

  const setsManager = window.dmxApp.setsManager;
  const baseSet = setsManager?.getBaseSet?.();
  const baseSceneIds = new Set();
  const baseSequenceIds = new Set();

  if (baseSet?.items) {
    baseSet.items.forEach(item => {
      if (item.type === 'scene') {
        baseSceneIds.add(item.id);
      } else if (item.type === 'sequence') {
        baseSequenceIds.add(item.id);
      }
    });
  }

  // Extraire les IDs des éléments du custom desk actif
  // IMPORTANT: tout est normalisé en string pour éviter les problèmes 12 vs "12"
  let customDeskSceneIds = new Set();
  let customDeskSequenceIds = new Set();
  let customDeskSetIds = new Set();

  if (store.isCustomDeskActive && store.activeCustomDeskId) {
    const activeCustomDesk = store.customDesks?.find(d => d.id === store.activeCustomDeskId);
    debug.render('[renderScenesInFixturesGrid] Custom desk actif:', activeCustomDesk?.name, 'éléments:', activeCustomDesk?.elements?.length);
    if (activeCustomDesk && activeCustomDesk.elements) {
      activeCustomDesk.elements.forEach(el => {
        if (el.type === 'scene') {
          const idStr = String(el.targetId);
          customDeskSceneIds.add(idStr);
          debug.render('[renderScenesInFixturesGrid] Scene du custom desk:', idStr);
        }
        if (el.type === 'sequence') {
          customDeskSequenceIds.add(String(el.targetId));
        }
        if (el.type === 'set') {
          customDeskSetIds.add(String(el.targetId));
        }
      });
    }
  }

  const filterScene = (scene) => {
    // En mode custom desk LIVE, filtrer pour ne garder que les scènes du custom desk
    if (isLiveMode && store.isCustomDeskActive) {
      return customDeskSceneIds.has(String(scene.id));
    }
    // En mode desk normal, filtrer par d1/d2
    if (isLiveMode && !store.isCustomDeskActive && !scene[`d${currentDesk}`]) return false;
    if (baseSet) {
      if (baseSceneIds.size === 0) return true;
      return baseSceneIds.has(scene.id);
    }
    return true;
  };

  let scenesToRender = store.scenes.filter(filterScene);
  
  // Appliquer l'ordre personnalisé pour les scènes si disponible (en mode LIVE standard)
  if (isLiveMode && !store.isCustomDeskActive && typeof currentDesk === 'number') {
    const sceneOrderKey = `desk${currentDesk}SceneOrder`;
    const customSceneOrder = store.setup[sceneOrderKey];
    if (customSceneOrder && Array.isArray(customSceneOrder) && customSceneOrder.length > 0) {
      scenesToRender = sortByCustomOrder(scenesToRender, customSceneOrder, 'id');
    }
  }

  const filterSequence = (seq) => {
    // En mode custom desk LIVE, filtrer pour ne garder que les séquences du custom desk
    if (isLiveMode && store.isCustomDeskActive) {
      return customDeskSequenceIds.has(String(seq.id));
    }
    // En mode desk normal, filtrer par d1/d2
    if (isLiveMode && !store.isCustomDeskActive) {
      // Valeur par défaut: false si la propriété n'existe pas
      if (seq[`d${currentDesk}`] === undefined) return false;
      if (!seq[`d${currentDesk}`]) return false;
    }
    if (baseSet) {
      if (baseSequenceIds.size === 0) return true;
      return baseSequenceIds.has(seq.id);
    }
    return true;
  };

  const sequencesToRender = (store.sequences || []).filter(filterSequence);

  const filterSet = (set) => {
    // Filtrer les sets sans items
    if (!set.items || set.items.length === 0) return false;
    // Exclure le baseSet
    if (baseSet && set.id === baseSet.id) return false;
    // En mode custom desk LIVE, filtrer pour ne garder que les sets du custom desk
    if (isLiveMode && store.isCustomDeskActive) {
      return customDeskSetIds.has(String(set.id));
    }
    // En mode desk normal, filtrer par d1/d2
    if (isLiveMode && !store.isCustomDeskActive) {
      // Valeur par défaut: false si la propriété n'existe pas
      if (set[`d${currentDesk}`] === undefined) return false;
      if (!set[`d${currentDesk}`]) return false;
    }
    return true;
  };

  const setsToRender = (store.sets || []).filter(filterSet);

  const createColumn = (type, columnIndex) => {
    const column = document.createElement('div');
    column.className = `scene-column scene-column-${type}`;
    column.dataset.columnType = type;
    if (columnIndex === 0) {
      column.dataset.columnLabel = type === 'scenes' ? 'Scènes'
        : type === 'sequences' ? 'Séquences'
        : 'Sets';
    }
    container.appendChild(column);
    return column;
  };

  const appendGroup = (type, wrappers, options = {}) => {
    const { includeAddButton = false, addButtonBuilder = null } = options;
    if ((!wrappers || wrappers.length === 0) && !includeAddButton) {
      return;
    }

    let column = null;
    let count = 0;
    let columnIndex = 0;

    const ensureColumn = () => {
      if (!column || count >= scenesPerColumn) {
        column = createColumn(type, columnIndex++);
        count = 0;
      }
    };

    wrappers.forEach(wrapper => {
      ensureColumn();
      column.appendChild(wrapper);
      count++;
    });

    if (includeAddButton && typeof addButtonBuilder === 'function') {
      ensureColumn();
      column.appendChild(addButtonBuilder());
      count++;
    }
  };

  const buildWrapper = () => {
    const slot = document.createElement('div');
    slot.className = 'scene-slot';
    slot.style.position = 'relative';
    slot.style.width = '100%';
    if (isLiveMode) {
      slot.classList.add('scene-slot-live');
    } else {
      slot.classList.add('scene-slot-edit');
    }

    const buttonWrapper = document.createElement('div');
    buttonWrapper.className = 'scene-button-wrapper';
    slot.appendChild(buttonWrapper);

    return { slot, buttonWrapper };
  };

  const buildSceneWrapper = (scene) => {
    const { slot, buttonWrapper } = buildWrapper();

    const midiMapping = window.dmxApp && window.dmxApp.midiManager
      ? window.dmxApp.midiManager.getMapping('scene', scene.id)
      : null;
    const midiBadge = (midiMapping && store.midiLearnMode)
      ? `<span class="midi-badge" data-scene-id="${scene.id}" onclick="window.removeMidiMapping('scene', '${scene.id}', undefined, event);" title="Cliquer pour supprimer l'assignation MIDI">${midiMapping.type === 'note' ? 'Note' : 'CC'} ${midiMapping.number} ×</span>`
      : '';

    const btn = document.createElement('div');
    btn.className = 'scene-button';
    btn.style.backgroundColor = scene.color;
    btn.dataset.sceneId = scene.id;

    if (scene.id === store.lastActiveSceneId) {
      btn.classList.add('active');
    }

    const textColor = window.dmxApp.getReadableTextColor(scene.color);

    // Badge pour les scènes editables (locked === false)
    const editableBadge = scene.locked === false ? '<div class="scene-editable-badge" title="Scène éditable (non verrouillée)"></div>' : '';
    
    if (isEditMode && !store.midiLearnMode) {
      btn.innerHTML = `
        ${midiBadge}
        <div class="scene-name" style="color: ${textColor};">${scene.name}</div>
        ${editableBadge}
      `;

      // Rétablir la zone cliquable complète : onclick sur le bouton entier
      btn.onclick = (e) => {
        // Ne pas déclencher si on clique sur le badge MIDI (pour supprimer)
        if (e.target.closest('.midi-badge')) return;
        window.dmxApp.recallScene(scene.id);
      };
    } else {
      btn.innerHTML = `
        ${midiBadge}
        <div class="scene-name" style="color: ${textColor};">${scene.name}</div>
        ${editableBadge}
      `;

      if (store.midiLearnMode) {
        btn.addEventListener('click', (e) => {
          // Ne pas assigner si on clique sur le badge (pour supprimer)
          if (e.target.closest('.midi-badge')) return;
          e.stopPropagation();
          if (window.dmxApp && window.dmxApp.midiManager) {
            window.dmxApp.midiManager.assignCC('scene', scene.id);
          }
        });
      } else if (scene.flashMode) {
        // Flash simple : envoyer flash_start et flash_end au firmware
        let flashActive = false;
        
        const handleFlashStart = (e) => {
          e.preventDefault();
          if (flashActive) return;
          flashActive = true;
          
          // Calculer les valeurs DMX de la scène flash (comme recall_scene)
          const api = window.dmxApp?.api;
          if (!api?.ws || api.ws.readyState !== WebSocket.OPEN) return;
          
          // Convertir fixtureStates en valeurs DMX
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
          
          // Envoyer message flash_start avec les valeurs DMX déjà calculées
          api.ws.send(JSON.stringify({
            type: 'flash_start',
            sceneId: scene.id,
            values: finalValues,  // Valeurs DMX déjà calculées
            fadeOutTime: scene.fadeOutTime || scene.fadeTime || 1000
          }));
          
          debug.verbose('Flash started:', scene.name, 'DMX channels:', Object.keys(finalValues).length);
        };

        const handleFlashEnd = (e) => {
          e.preventDefault();
          if (!flashActive) return;
          flashActive = false;
          
          // Envoyer message flash_end au firmware
          const api = window.dmxApp?.api;
          if (api?.ws && api.ws.readyState === WebSocket.OPEN) {
            api.ws.send(JSON.stringify({
              type: 'flash_end',
              sceneId: scene.id
            }));
            debug.verbose('Flash ended:', scene.name);
          }
        };
        
        btn.addEventListener('touchstart', handleFlashStart);
        btn.addEventListener('touchend', handleFlashEnd);
        btn.addEventListener('touchcancel', handleFlashEnd);
        
        let mouseUpListener = null;
        btn.addEventListener('mousedown', (e) => {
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
        btn.onclick = () => window.dmxApp.recallScene(scene.id);
      }
    }

    btn.oncontextmenu = (e) => {
      e.preventDefault();
      showSceneContextMenu(scene, e);
    };

    // Mode Arrange : ajouter les événements de drag & drop pour les scènes
    if (store.arrangeMode && store.mode === 'LIVE' && typeof store.currentDesk === 'number') {
      btn.draggable = true;
      btn.addEventListener('dragstart', (e) => handleArrangeDragStart(e, 'scene', scene.id));
      btn.addEventListener('dragover', handleArrangeDragOver);
      btn.addEventListener('dragleave', handleArrangeDragLeave);
      btn.addEventListener('drop', (e) => handleArrangeDrop(e, 'scene', scene.id));
      btn.addEventListener('dragend', handleArrangeDragEnd);
    }

    buttonWrapper.appendChild(btn);
    return slot;
  };

  // Modal pour le menu contextuel des scènes en mode LIVE
  const showSceneContextMenu = (scene, event) => {
    // Créer le modal
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'scene-context-menu-modal';
    modal.style.display = 'flex';
    
    // La propriété locked est true par défaut (ou undefined = true)
    const isLocked = scene.locked !== false;
    
    modal.innerHTML = `
      <div class="modal" style="max-width: 400px;">
        <div class="modal-header">
          <h2>Scène: ${scene.name}</h2>
        </div>
        <div class="modal-body" style="display: flex; flex-direction: column; gap: 10px;">
          <button class="btn btn-danger" id="scene-context-delete-btn" style="width: 100%; padding: 12px;">
            🗑️ Supprimer
          </button>
          <div style="display: flex; flex-direction: column; gap: 6px;">
            <label style="color: #888; font-size: 12px;">Nom de la copie</label>
            <input type="text" id="scene-duplicate-name" value="${scene.name} (copy)" style="width: 100%; padding: 8px; background: #222; border: 1px solid #444; border-radius: 6px; color: #e0e0e0; font-size: 14px;">
            <button class="btn btn-primary" id="scene-context-duplicate-btn" style="width: 100%; padding: 12px;">
              📋 Dupliquer
            </button>
          </div>
          <button class="btn btn-secondary" id="scene-context-lock-btn" style="width: 100%; padding: 12px;">
            ${isLocked ? '🔓 Editable' : '🔒 Locked'}
          </button>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" id="scene-context-cancel-btn">Annuler</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const deleteBtn = document.getElementById('scene-context-delete-btn');
    const duplicateBtn = document.getElementById('scene-context-duplicate-btn');
    const duplicateNameInput = document.getElementById('scene-duplicate-name');
    const lockBtn = document.getElementById('scene-context-lock-btn');
    const cancelBtn = document.getElementById('scene-context-cancel-btn');

    const cleanup = () => {
      document.body.removeChild(modal);
    };

    // Focus et sélection du texte dans le champ de nom
    setTimeout(() => {
      duplicateNameInput.focus();
      duplicateNameInput.select();
    }, 50);

    // Supprimer la scène
    deleteBtn.onclick = () => {
      cleanup();
      window.dmxApp.scenesManager.removeScene(scene.id);
    };

    // Dupliquer la scène
    duplicateBtn.onclick = async () => {
      const newName = duplicateNameInput.value.trim() || `${scene.name} (copy)`;
      cleanup();
      await window.dmxApp.scenesManager.duplicateScene(scene.id, newName);
      // Rafraîchir l'affichage
      if (window.dmxApp && window.dmxApp.fixturesRenderer) {
        window.dmxApp.fixturesRenderer.render();
      }
    };

    // Entrée dans le champ de nom = dupliquer
    duplicateNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        duplicateBtn.click();
      }
    });

    // Toggle locked/editable
    lockBtn.onclick = () => {
      cleanup();
      window.dmxApp.scenesManager.toggleSceneLock(scene.id);
    };

    // Annuler
    cancelBtn.onclick = () => {
      cleanup();
    };

    // Clic en dehors du modal
    modal.onclick = (e) => {
      if (e.target === modal) {
        cleanup();
      }
    };

    // Touche Escape
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        cleanup();
        document.removeEventListener('keydown', handleEscape);
      }
    };
    document.addEventListener('keydown', handleEscape);
  };

  const buildAddSceneWrapper = () => {
    const { slot, buttonWrapper } = buildWrapper();
    const addBtn = document.createElement('div');
    addBtn.className = 'scene-button add-scene-button';
    addBtn.innerHTML = '<div class="scene-name">+</div>';
    addBtn.onclick = () => window.dmxApp.scenesManager.showCreateSceneModal();
    buttonWrapper.appendChild(addBtn);
    return slot;
  };

  const buildSequenceWrapper = (seq) => {
    const { slot, buttonWrapper } = buildWrapper();
    const btn = document.createElement('div');
    btn.className = 'scene-button sequence-button';
    btn.style.backgroundColor = seq.color;
    btn.dataset.sequenceId = seq.id;

    const isActive = seq.id === store.lastActiveSequenceId;
    if (isActive) {
      btn.classList.add('active');
    }

    const textColor = window.dmxApp.getReadableTextColor(seq.color);

    if (isEditMode) {
      btn.innerHTML = `
        <div class="scene-name" style="color:${textColor};">${seq.name}</div>
        <div class="scene-button-footer sequence-footer">
          <div class="sequence-meta" style="color:${textColor};">${seq.steps.length} steps</div>
        </div>
      `;

      // Rétablir la zone cliquable complète : onclick sur le bouton entier
      btn.onclick = () => {
        // Mettre à jour la classe active directement sur les boutons (pas de re-render)
        document.querySelectorAll('.sequence-button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        // Puis démarrer la séquence
        window.dmxApp.sequenceEngine.start(seq.id);
      };
    } else {
      btn.innerHTML = `
        <div class="scene-name" style="color:${textColor};">${seq.name}</div>
        <div class="sequence-meta" style="color:${textColor};">${seq.steps.length} steps</div>
      `;
      btn.onclick = () => {
        // Mettre à jour la classe active directement sur les boutons (pas de re-render)
        document.querySelectorAll('.sequence-button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        // Puis démarrer la séquence
        window.dmxApp.sequenceEngine.start(seq.id);
      };
    }

    btn.oncontextmenu = (e) => {
      e.preventDefault();
      if (confirm(`Supprimer la séquence "${seq.name}" ?`)) {
        window.dmxApp.sequencesManager.deleteSequence(seq.id);
      }
    };

    // Mode Arrange : ajouter les événements de drag & drop pour les séquences
    if (store.arrangeMode && store.mode === 'LIVE' && typeof store.currentDesk === 'number') {
      btn.draggable = true;
      btn.addEventListener('dragstart', (e) => handleArrangeDragStart(e, 'scene', seq.id));
      btn.addEventListener('dragover', handleArrangeDragOver);
      btn.addEventListener('dragleave', handleArrangeDragLeave);
      btn.addEventListener('drop', (e) => handleArrangeDrop(e, 'scene', seq.id));
      btn.addEventListener('dragend', handleArrangeDragEnd);
    }

    buttonWrapper.appendChild(btn);
    return slot;
  };

  const buildSetWrapper = (set) => {
    const { slot, buttonWrapper } = buildWrapper();
    const btn = document.createElement('div');
    btn.className = 'scene-button set-button';
    btn.style.backgroundColor = set.color || '#3a3a3a';
    btn.dataset.setId = set.id;

    const textColor = window.dmxApp.getReadableTextColor(set.color || '#3a3a3a');

    btn.innerHTML = `
      <div class="scene-name" style="color:${textColor};">${set.name || 'Set'}</div>
      <div class="set-meta" style="color:${textColor};">${set.items.length} élément${set.items.length > 1 ? 's' : ''}</div>
    `;

    btn.onclick = () => window.dmxApp.setsManager.openSet(set.id);

    // Mode Arrange : ajouter les événements de drag & drop pour les sets
    if (store.arrangeMode && store.mode === 'LIVE' && typeof store.currentDesk === 'number') {
      btn.draggable = true;
      btn.addEventListener('dragstart', (e) => handleArrangeDragStart(e, 'scene', set.id));
      btn.addEventListener('dragover', handleArrangeDragOver);
      btn.addEventListener('dragleave', handleArrangeDragLeave);
      btn.addEventListener('drop', (e) => handleArrangeDrop(e, 'scene', set.id));
      btn.addEventListener('dragend', handleArrangeDragEnd);
    }

    buttonWrapper.appendChild(btn);
    return slot;
  };

  const sceneWrappers = scenesToRender.map(buildSceneWrapper);
  const sequenceWrappers = sequencesToRender.map(buildSequenceWrapper);
  const setWrappers = setsToRender.map(buildSetWrapper);

  appendGroup('scenes', sceneWrappers, {
    includeAddButton: isEditMode,
    addButtonBuilder: buildAddSceneWrapper
  });
  appendGroup('sequences', sequenceWrappers);
  appendGroup('sets', setWrappers);
}

// Exposer globalement
window.renderFixtures = renderFixtures;

