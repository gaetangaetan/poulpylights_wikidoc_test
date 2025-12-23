import { store } from './store.js';
import { debug } from './debug.js';

export class KeyboardShortcutsManager {
  constructor(dmxApp) {
    this.dmxApp = dmxApp;
    this.enabled = true;
    this.lastEditView = { tab: 'fixtures', subTab: null }; // Default to DESK EDIT
    this.lastLiveView = { deskNumber: 1, isCustom: false, customDeskIndex: -1 }; // Default to DESK 1
  }

  init() {
    document.addEventListener('keydown', this.handleKeyDown.bind(this));
    debug.log('⌨️ Keyboard shortcuts initialized');
  }

  isInInputField() {
    const activeElement = document.activeElement;
    if (!activeElement) return false;

    const tagName = activeElement.tagName.toLowerCase();
    const isContentEditable = activeElement.contentEditable === 'true';

    return (
      tagName === 'input' ||
      tagName === 'textarea' ||
      tagName === 'select' ||
      isContentEditable
    );
  }

  handleKeyDown(event) {
    if (this.isInInputField()) {
      return;
    }

    if (event.key === '²') { // Touche ² pour toggle EDIT ↔ LIVE
      event.preventDefault();
      this.toggleMode();
      return;
    }

    const key = event.key;
    if (['&', 'é', '"', "'", '(', '§'].includes(key)) {
      event.preventDefault();
      this.handleAzertyKey(key);
    }
  }

  toggleMode() {
    if (!this.dmxApp) return;

    const isCurrentlyLive = store.showLiveControls;

    if (isCurrentlyLive) {
      // Passage de LIVE à EDIT
      this.saveLiveView();
      store.mode = 'EDIT';
      store.showLiveControls = false; // Passe en mode EDIT
      store.activeTab = this.lastEditView.tab;
      store.activeSubTab = this.lastEditView.subTab;
    } else {
      // Passage de EDIT à LIVE
      this.saveEditView();
      store.mode = 'LIVE';
      store.showLiveControls = true; // Passe en mode LIVE
      store.showDeskNumber = this.lastLiveView.deskNumber;
      store.isCustomDeskActive = this.lastLiveView.isCustom;
      store.activeCustomDeskIndex = this.lastLiveView.customDeskIndex;
    }

    const mode = store.showLiveControls ? 'LIVE' : 'EDIT';
    debug.log(`⌨️ ² → Mode ${mode}`);

    // Sauvegarder le mode dans localStorage
    localStorage.setItem('dmxConsoleMode', store.mode);
    
    // Appliquer la classe CSS au body
    document.body.className = store.mode === 'LIVE' ? 'mode-live' : 'mode-edit';

    // Déclencher un re-render complet de l'application
    if (this.dmxApp.render) {
      this.dmxApp.render();
    }
    if (this.dmxApp.renderFixtures) {
      this.dmxApp.renderFixtures();
    }
  }

  saveEditView() {
    this.lastEditView = {
      tab: store.activeTab,
      subTab: store.activeSubTab
    };
    debug.verbose(`💾 Dernière vue EDIT sauvegardée: ${this.lastEditView.tab} / ${this.lastEditView.subTab}`);
  }

  saveLiveView() {
    this.lastLiveView = {
      deskNumber: store.showDeskNumber,
      isCustom: store.isCustomDeskActive,
      customDeskIndex: store.activeCustomDeskIndex
    };
    debug.verbose(`💾 Dernière vue LIVE sauvegardée: Desk ${this.lastLiveView.deskNumber}, Custom: ${this.lastLiveView.isCustom}, Index: ${this.lastLiveView.customDeskIndex}`);
  }

  handleAzertyKey(key) {
    const isLiveMode = store.showLiveControls;

    if (isLiveMode) {
      // Mode LIVE
      switch (key) {
        case '&':  // Touche 1 AZERTY
          this.navigateToDeskLive(1);
          break;
        case 'é':  // Touche 2 AZERTY
          this.navigateToDeskLive(2);
          break;
        case '"':  // Touche 3 AZERTY
          this.navigateToCustomDesk(1);
          break;
        case "'":  // Touche 4 AZERTY
          this.navigateToCustomDesk(2);
          break;
        case '(':  // Touche 5 AZERTY
          this.navigateToCustomDesk(3);
          break;
        case '§':  // Touche 6 AZERTY
          this.toggleMonitor2D();
          break;
      }
    } else {
      // Mode EDIT
      switch (key) {
        case '&':  // Touche 1 AZERTY
          this.navigateToTab('fixtures');
          break;
        case 'é':  // Touche 2 AZERTY
          this.navigateToTab('full');
          break;
        case '"':  // Touche 3 AZERTY
          this.navigateToTab('patch');
          break;
        case "'":  // Touche 4 AZERTY
          this.navigateToEditor('desks');
          break;
        case '(':  // Touche 5 AZERTY
          this.navigateToEditor('scenes');
          break;
        case '§':  // Touche 6 AZERTY
          this.navigateToEditor('sequences');
          break;
      }
    }
  }

  // Navigation LIVE mode
  navigateToDeskLive(deskNumber) {
    if (!this.dmxApp || !this.dmxApp.switchDesk) return;

    const keyMap = { 1: '&', 2: 'é' };
    debug.log(`⌨️ ${keyMap[deskNumber]} (LIVE) → DESK ${deskNumber}`);

    // Utiliser la méthode switchDesk de l'application
    this.dmxApp.switchDesk(deskNumber);
  }

  navigateToCustomDesk(customDeskIndex) {
    if (!this.dmxApp || !this.dmxApp.switchDesk) return;

    const customDesks = store.setup?.customDesks || [];
    const actualIndex = customDeskIndex - 1; // 1-based to 0-based

    if (!customDesks[actualIndex]) {
      const keyMap = { 1: '"', 2: "'", 3: '(' };
      debug.log(`⌨️ ${keyMap[customDeskIndex]} (LIVE) → CUSTOM DESK ${customDeskIndex} non existant`);
      return;
    }

    const keyMap = { 1: '"', 2: "'", 3: '(' };
    debug.log(`⌨️ ${keyMap[customDeskIndex]} (LIVE) → CUSTOM DESK ${customDeskIndex}`);

    // Utiliser la méthode switchDesk avec 'custom1', 'custom2', 'custom3'
    this.dmxApp.switchDesk(`custom${customDeskIndex}`);
  }

  toggleMonitor2D() {
    if (!this.dmxApp || !this.dmxApp.monitor2dManager) return;

    const currentState = store.monitor2d?.mode || 'off';
    let newState;

    if (currentState === 'off') {
      newState = 'float';
    } else {
      newState = 'off';
    }

    debug.log(`⌨️ § (LIVE) → Monitor 2D ${newState.toUpperCase()}`);

    // Utiliser la méthode setMode du monitor2dManager
    if (this.dmxApp.monitor2dManager.setMode) {
      this.dmxApp.monitor2dManager.setMode(newState);
    }
  }

  // Navigation EDIT mode
  navigateToTab(tabName) {
    if (!this.dmxApp) return;

    store.activeTab = tabName;
    store.activeSubTab = null; // Pas de sous-onglet pour ces vues

    const tabLabels = {
      'fixtures': 'DESK EDIT',
      'full': 'CHANNELS',
      'patch': 'PATCH'
    };
    const keyMap = { 'fixtures': '&', 'full': 'é', 'patch': '"' };

    debug.log(`⌨️ ${keyMap[tabName]} (EDIT) → ${tabLabels[tabName]}`);

    if (this.dmxApp.render) {
      this.dmxApp.render();
    }
  }

  navigateToEditor(editorName) {
    if (!this.dmxApp) return;

    store.activeTab = 'editors'; // Toujours aller à l'onglet principal 'editors'
    store.activeSubTab = editorName; // Puis au sous-onglet spécifique

    const editorLabels = {
      'desks': 'EDITORS → DESKS',
      'scenes': 'EDITORS → SCENES',
      'sequences': 'EDITORS → SEQUENCES'
    };
    const keyMap = { 'desks': "'", 'scenes': '(', 'sequences': '§' };

    debug.log(`⌨️ ${keyMap[editorName]} (EDIT) → ${editorLabels[editorName]}`);

    if (this.dmxApp.render) {
      this.dmxApp.render();
    }
  }

  enable() {
    this.enabled = true;
    debug.log('⌨️ Keyboard shortcuts enabled');
  }

  disable() {
    this.enabled = false;
    debug.log('⌨️ Keyboard shortcuts disabled');
  }
}
