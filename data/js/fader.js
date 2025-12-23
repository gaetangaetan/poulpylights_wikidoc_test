// Fader custom (div-based) pour pleine largeur

export class Fader {
  constructor(containerElement, channelOrInitialValue, apiOrCallback) {
    this.container = containerElement;
    
    // Déterminer le mode : DMX channel ou callback personnalisé
    if (typeof apiOrCallback === 'function') {
      // Mode callback (pour Virtual Dimmers)
      this.channel = null;
      this.api = null;
      this.customCallback = apiOrCallback;
      this.currentValue = channelOrInitialValue || 0;
    } else {
      // Mode DMX channel (pour fixtures normales)
      this.channel = channelOrInitialValue;
      this.api = apiOrCallback;
      this.customCallback = null;
      this.currentValue = 0;
    }
    
    this.isDragging = false;
    this.isLocked = false;
    
    this.thumb = this.container.querySelector('.fader-thumb');
    this.fill = this.container.querySelector('.fader-fill');
    const faderElement = this.container.closest('.fader');
    this.valueDisplay = faderElement ? faderElement.querySelector('.fader-value') : null;
    
    this.init();
  }
  
  init() {
    // Mouse events
    this.container.addEventListener('mousedown', (e) => this.startDrag(e));
    document.addEventListener('mousemove', (e) => this.moveDrag(e));
    document.addEventListener('mouseup', () => this.endDrag());
    
    // Touch events
    this.container.addEventListener('touchstart', (e) => this.startDrag(e), { passive: false });
    document.addEventListener('touchmove', (e) => this.moveDrag(e), { passive: false });
    document.addEventListener('touchend', () => this.endDrag());
  }
  
  startDrag(e) {
    this.isDragging = true;
    this.container.classList.add('dragging');
    this.handleMove(e.touches ? e.touches[0].clientY : e.clientY);
    e.preventDefault();
  }
  
  moveDrag(e) {
    if (!this.isDragging) return;
    this.handleMove(e.touches ? e.touches[0].clientY : e.clientY);
    e.preventDefault();
  }
  
  endDrag() {
    this.isDragging = false;
    this.container.classList.remove('dragging');
  }
  
  handleMove(clientY) {
    const rect = this.container.getBoundingClientRect();
    const y = clientY - rect.top;
    const percent = Math.max(0, Math.min(1, 1 - (y / rect.height)));
    const value = Math.round(percent * 255);
    
    if (value !== this.currentValue) {
      this.currentValue = value;
      this.updateVisuals(value);
      this.onValueChange(value);
    }
  }
  
  updateVisuals(value) {
    const percent = (value / 255) * 100;
    this.fill.style.height = percent + '%';
    this.thumb.style.bottom = percent + '%';
    if (this.valueDisplay) {
      this.valueDisplay.textContent = value;
    }
  }
  
  onValueChange(value) {
    // Si callback personnalisé (Virtual Dimmer), l'utiliser
    if (this.customCallback) {
      this.customCallback(value);
      return;
    }
    
    // Si le fader est déjà locké, mettre à jour la valeur lockée
    if (this.isLocked && this.channel && window.dmxApp) {
      const idx = this.channel - 1;
      // CORRECTION: Utiliser la nouvelle valeur du fader (value) au lieu de store.dmx[idx]
      // Cela permet à l'utilisateur de modifier la valeur lockée en manipulant le fader
      window.dmxApp.store.channelLockedValues[idx] = value;
      if (window.dmxApp.api && window.dmxApp.api.sendChannelLock) {
        window.dmxApp.api.sendChannelLock(this.channel, value);
      }
      return;
    }
    
    // Sinon, mode DMX channel normal
    if (this.channel && window.dmxApp) {
      window.dmxApp.setChannel(this.channel, value, true); // Passer true pour indiquer que c'est une manipulation utilisateur
      
      // CORRECTION : Si on est dans l'onglet CHANNELS, activer automatiquement le lock après modification
      if (window.dmxApp.store && window.dmxApp.store.activeTab === 'full') {
        // Attendre un peu pour que la valeur soit propagée dans store.dmx
        setTimeout(() => {
          if (window.dmxApp && window.dmxApp.lockChannel) {
            window.dmxApp.lockChannel(this.channel, value);
          }
        }, 50);
      }
    }
    
    // Mettre à jour l'aperçu de couleur si c'est un canal RGB
    const fixture = this.container.closest('[data-fixture-id]');
    if (fixture && window.dmxApp && window.dmxApp.colorPicker) {
      const fixtureId = fixture.dataset.fixtureId;
      const store = window.dmxApp.store;
      const fixtureObj = store.setup.fixtures.find(f => String(f.id) === String(fixtureId));
      if (fixtureObj) {
        const fixtureType = store.fixtureTypes.find(ft => {
          const ftType = ft.typeId || ft.name;
          return ftType.toLowerCase() === fixtureObj.type.toLowerCase();
        });
        // Ne mettre à jour que si la fixture a un color picker (fixtures RGB)
        if (fixtureType && fixtureType.hasColorPicker) {
          window.dmxApp.colorPicker.updateFixtureColorPreview(fixtureId);
        }
      }
    }
    
    // Mettre à jour la scène active si editable
    if (fixture && this.channel && window.dmxApp && window.dmxApp.updateActiveSceneIfEditable) {
      const fixtureId = fixture.dataset.fixtureId;
      
      // Trouver la fixture pour déterminer l'index du canal
      const fixtureObj = window.dmxApp.store.setup.fixtures.find(f => String(f.id) === String(fixtureId));
      if (fixtureObj) {
        const dmxChannel = this.channel;
        const channelIndex = dmxChannel - fixtureObj.startAddress + 1; // Index 1-based
        
        if (channelIndex > 0 && channelIndex <= fixtureObj.channelCount) {
          const channelUpdates = {};
          channelUpdates[channelIndex] = value;
          window.dmxApp.updateActiveSceneIfEditable(fixtureId, channelUpdates);
        }
      }
    }
  }
  
  setValue(value) {
    this.currentValue = value;
    this.updateVisuals(value);
  }
  
  setLocked(locked, value) {
    this.isLocked = locked;
    const faderElement = this.container.closest('.fader');
    if (faderElement) {
      if (locked) {
        faderElement.classList.add('fader-locked');
        if (value !== undefined) {
          this.setValue(value);
        }
      } else {
        faderElement.classList.remove('fader-locked');
      }
    }
  }
  
  setValueAnimated(targetValue, duration, refreshRate = 10, onComplete) {
    // Annuler toute animation en cours pour ce fader
    if (this.animationInterval) {
      clearInterval(this.animationInterval);
      this.animationInterval = null;
    }
    
    const startValue = this.currentValue;
    const startTime = Date.now();
    const valueDiff = targetValue - startValue;
    
    // Si la durée est 0 ou très courte, appliquer directement
    if (duration <= 0 || duration < 50) {
      this.setValue(targetValue);
      if (onComplete) onComplete();
      return;
    }
    
    // Calculer l'intervalle de rafraîchissement en ms
    const interval = 1000 / refreshRate;
    
    // Fonction d'animation
      const animate = () => {
      // Si l'utilisateur est en train de drag ce fader, annuler l'animation
      if (this.isDragging) {
        if (this.animationInterval) {
          clearInterval(this.animationInterval);
          this.animationInterval = null;
        }
        return;
      }
      
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      // Easing function (ease-in-out)
      const eased = progress < 0.5
        ? 2 * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      
      const currentValue = Math.round(startValue + valueDiff * eased);
      this.setValue(currentValue);
      
      if (progress < 1) {
        // Continuer l'animation
        return;
      } else {
        // S'assurer qu'on arrive exactement à la valeur cible
        this.setValue(targetValue);
        if (this.animationInterval) {
          clearInterval(this.animationInterval);
          this.animationInterval = null;
        }
        if (onComplete) onComplete();
      }
    };
    
    // Démarrer l'animation avec setInterval
    this.animationInterval = setInterval(animate, interval);
    // Première frame immédiate
    animate();
  }
  
  destroy() {
    // Annuler les animations en cours
    if (this.animationInterval) {
      clearInterval(this.animationInterval);
      this.animationInterval = null;
    }
    
    // Nettoyer les event listeners si nécessaire
    this.container.removeEventListener('mousedown', this.startDrag);
    this.container.removeEventListener('touchstart', this.startDrag);
  }
}

