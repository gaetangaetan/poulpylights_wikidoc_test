// Color Picker pour fixtures RGB - Version Compacte

export class ColorPicker {
  constructor(api) {
    this.api = api;
    this.currentFixtureId = null;
    this.currentHue = 0;
    this.currentSat = 100;
    this.currentVal = 100;
    this.wheelDragging = false;
    this.brightnessDragging = false;
    this.updateInterval = null;
    this.isUserInteracting = false;
    
    this.init();
  }
  
  init() {
    // Variables pour détecter les drags sur le backdrop
    let dragStartedInside = false;
    let hasMovedDuringDrag = false;
    let dragStartPos = { x: 0, y: 0 };
    
    // Color Wheel Canvas
    const colorWheel = document.getElementById('colorWheel');
    if (colorWheel) {
      this.drawColorWheel();
      colorWheel.addEventListener('mousedown', (e) => this.startWheelDrag(e));
      colorWheel.addEventListener('touchstart', (e) => this.startWheelDrag(e), { passive: false });
    }
    
    document.addEventListener('mousemove', (e) => {
      if (this.wheelDragging) this.updateWheelColor(e);
      if (this.brightnessDragging) this.updateBrightness(e);
      // Détecter si on a bougé pendant un drag sur le backdrop
      if (dragStartedInside) {
        const dx = Math.abs(e.clientX - dragStartPos.x);
        const dy = Math.abs(e.clientY - dragStartPos.y);
        if (dx > 5 || dy > 5) { // Seuil de 5px pour considérer qu'on a bougé
          hasMovedDuringDrag = true;
        }
      }
    });
    
    document.addEventListener('touchmove', (e) => {
      if (this.wheelDragging) this.updateWheelColor(e);
      if (this.brightnessDragging) this.updateBrightness(e);
      // Détecter si on a bougé pendant un drag sur le backdrop
      if (dragStartedInside && e.touches && e.touches.length > 0) {
        const dx = Math.abs(e.touches[0].clientX - dragStartPos.x);
        const dy = Math.abs(e.touches[0].clientY - dragStartPos.y);
        if (dx > 5 || dy > 5) { // Seuil de 5px pour considérer qu'on a bougé
          hasMovedDuringDrag = true;
        }
      }
    }, { passive: false });
    
    const modal = document.getElementById('colorPickerModal');
    if (modal) {
      modal.addEventListener('mousedown', (e) => {
        dragStartedInside = true;
        hasMovedDuringDrag = false;
        dragStartPos = { x: e.clientX, y: e.clientY };
      });
      modal.addEventListener('touchstart', (e) => {
        dragStartedInside = true;
        hasMovedDuringDrag = false;
        if (e.touches && e.touches.length > 0) {
          dragStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
      });
    }
    
    document.addEventListener('mouseup', (e) => {
      this.wheelDragging = false;
      this.brightnessDragging = false;
      setTimeout(() => { this.isUserInteracting = false; }, 100);
      // Réinitialiser les flags après un court délai
      setTimeout(() => { 
        dragStartedInside = false;
        hasMovedDuringDrag = false;
      }, 100);
    });
    
    document.addEventListener('touchend', (e) => {
      this.wheelDragging = false;
      this.brightnessDragging = false;
      setTimeout(() => { this.isUserInteracting = false; }, 100);
      // Réinitialiser les flags après un court délai
      setTimeout(() => { 
        dragStartedInside = false;
        hasMovedDuringDrag = false;
      }, 100);
    });
    
    // Brightness Slider
    const brightnessSlider = document.getElementById('brightnessSlider');
    if (brightnessSlider) {
      brightnessSlider.addEventListener('mousedown', (e) => this.startBrightnessDrag(e));
      brightnessSlider.addEventListener('touchstart', (e) => this.startBrightnessDrag(e), { passive: false });
    }
    
    // Fermer modal sur ESC
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });
    
    // Fermer modal en cliquant à l'extérieur (mais pas si on vient d'un drag)
    document.getElementById('colorPickerModal')?.addEventListener('click', (e) => {
      // Fermer seulement si :
      // 1. On clique sur le backdrop (modal lui-même)
      // 2. On n'a pas fait de drag qui a bougé (hasMovedDuringDrag = false)
      if (e.target.id === 'colorPickerModal' && !hasMovedDuringDrag) {
        this.close();
      }
    });
  }
  
  drawColorWheel() {
    const canvas = document.getElementById('colorWheel');
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const radius = canvas.width / 2;

    for (let angle = 0; angle < 360; angle++) {
      const startAngle = (angle - 1) * Math.PI / 180;
      const endAngle = angle * Math.PI / 180;

      for (let r = 0; r < radius; r++) {
        const sat = (r / radius) * 100;
        const hsl = `hsl(${angle}, ${sat}%, 50%)`;

        ctx.beginPath();
        ctx.arc(centerX, centerY, r, startAngle, endAngle);
        ctx.strokeStyle = hsl;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }
  
  open(fixtureId) {
    this.currentFixtureId = fixtureId;
    const modal = document.getElementById('colorPickerModal');
    const store = window.dmxApp.store;
    
    // Trouver la fixture
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fixture) return;
    
    // Mettre à jour le titre avec le nom de la fixture
    document.getElementById('modalTitle').textContent = fixture.name;
    
    // Lire les valeurs RGB actuelles
    const channels = this.getFixtureRGBChannels(fixture);
    if (!channels) return;
    
    let r = store.dmx[channels.r - 1] || 0;
    let g = store.dmx[channels.g - 1] || 0;
    let b = store.dmx[channels.b - 1] || 0;
    
    // Si la fixture a un canal blanc, le réintégrer dans RGB pour l'affichage
    // (inverse de l'extraction : RGB_final = RGB + W, pour avoir la couleur réelle)
    if (channels.hasWhite && channels.w) {
      const w = store.dmx[channels.w - 1] || 0;
      r = Math.min(255, r + w);
      g = Math.min(255, g + w);
      b = Math.min(255, b + w);
    }
    
    // Convertir RGB en HSV
    const hsv = this.rgbToHsv(r, g, b);
    this.currentHue = hsv.h;
    this.currentSat = hsv.s;
    this.currentVal = hsv.v;
    
    this.updatePickerDisplay();
    modal.classList.add('active');
    
    // Démarrer l'auto-update pour suivre les changements externes (MIDI, fixtures liées)
    this.startAutoUpdate();
  }
  
  close() {
    document.getElementById('colorPickerModal')?.classList.remove('active');
    this.stopAutoUpdate();
  }
  
  getFixtureRGBChannels(fixture) {
    // Trouver les canaux RGB(W) dans la fixture
    const startAddr = fixture.startAddress;
    // Utiliser typeId (nom du fichier) si disponible, sinon name, avec comparaison insensible à la casse
    const fixtureType = window.dmxApp.store.fixtureTypes.find(ft => {
      const ftType = ft.typeId || ft.name;
      return ftType.toLowerCase() === fixture.type.toLowerCase();
    });
    
    if (!fixtureType) {
      console.warn('ColorPicker: Fixture type not found:', fixture.type);
      return null;
    }
    
    // Recherche insensible à la casse pour les couleurs
    const rCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'red');
    const gCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'green');
    const bCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'blue');
    const wCh = fixtureType.channels.find(ch => ch.color?.toLowerCase() === 'white');
    
    if (!rCh || !gCh || !bCh) {
      console.warn('ColorPicker: RGB channels not found for fixture:', fixture.name, {
        rCh: !!rCh,
        gCh: !!gCh,
        bCh: !!bCh,
        channels: fixtureType.channels.map(ch => ({ name: ch.name, color: ch.color }))
      });
      return null;
    }
    
    const result = {
      r: startAddr + rCh.index - 1,
      g: startAddr + gCh.index - 1,
      b: startAddr + bCh.index - 1,
      rIndex: rCh.index,
      gIndex: gCh.index,
      bIndex: bCh.index,
      hasWhite: !!wCh
    };
    
    // Si la fixture a un canal blanc, l'ajouter
    if (wCh) {
      result.w = startAddr + wCh.index - 1;
      result.wIndex = wCh.index;
    }
    
    return result;
  }
  
  startWheelDrag(e) {
    this.isUserInteracting = true;
    this.wheelDragging = true;
    this.updateWheelColor(e);
    e.preventDefault();
  }
  
  updateWheelColor(e) {
    if (!this.wheelDragging) return;

    const canvas = document.getElementById('colorWheel');
    const rect = canvas.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;

    let clientX, clientY;
    if (e.touches && e.touches.length > 0) {
      clientX = e.touches[0].clientX - rect.left;
      clientY = e.touches[0].clientY - rect.top;
    } else {
      clientX = e.clientX - rect.left;
      clientY = e.clientY - rect.top;
    }

    const deltaX = clientX - centerX;
    const deltaY = clientY - centerY;
    const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
    const maxDistance = rect.width / 2;

    this.currentHue = (Math.atan2(deltaY, deltaX) * 180 / Math.PI + 360) % 360;
    this.currentSat = Math.min(100, (distance / maxDistance) * 100);

    this.updatePickerDisplay();
  }
  
  startBrightnessDrag(e) {
    this.isUserInteracting = true;
    this.brightnessDragging = true;
    this.updateBrightness(e);
    e.preventDefault();
  }
  
  updateBrightness(e) {
    if (!this.brightnessDragging) return;

    const slider = document.getElementById('brightnessSlider');
    const rect = slider.getBoundingClientRect();

    let clientX;
    if (e.touches && e.touches.length > 0) {
      clientX = e.touches[0].clientX;
    } else {
      clientX = e.clientX;
    }

    const x = clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
    this.currentVal = percentage;

    this.updatePickerDisplay();
  }
  
  updatePickerDisplay() {
    const rgb = this.hsvToRgb(this.currentHue, this.currentSat, this.currentVal);
    
    // Mettre à jour l'affichage visuel
    this.updatePickerVisuals(rgb);
    
    // Appliquer aux faders en temps réel
    this.applyColorToFixture(rgb.r, rgb.g, rgb.b);
  }
  
  // Mettre à jour uniquement les éléments visuels (sans appliquer aux faders)
  updatePickerVisuals(rgb) {
    // Valeurs RGB
    document.getElementById('rgbR').textContent = rgb.r;
    document.getElementById('rgbG').textContent = rgb.g;
    document.getElementById('rgbB').textContent = rgb.b;
    
    // Prévisualisation
    const color = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
    document.getElementById('colorPreview').style.background = color;
    
    // Brightness value
    document.getElementById('brightnessValue').textContent = Math.round(this.currentVal) + '%';
    
    // Position du curseur sur la roue
    const canvas = document.getElementById('colorWheel');
    const rect = canvas.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const radius = (this.currentSat / 100) * (rect.width / 2);
    const angle = this.currentHue * Math.PI / 180;
    const cursorX = centerX + radius * Math.cos(angle);
    const cursorY = centerY + radius * Math.sin(angle);

    const cursor = document.getElementById('wheelCursor');
    if (cursor) {
      cursor.style.left = cursorX + 'px';
      cursor.style.top = cursorY + 'px';
    }

    // Position du curseur brightness
    const brightnessCursor = document.getElementById('brightnessCursor');
    if (brightnessCursor) {
      brightnessCursor.style.left = this.currentVal + '%';
    }

    // Mettre à jour le gradient du brightness slider avec la couleur actuelle (sat=100, val=100)
    const fullRgb = this.hsvToRgb(this.currentHue, this.currentSat, 100);
    const fullColor = `rgb(${fullRgb.r}, ${fullRgb.g}, ${fullRgb.b})`;
    document.getElementById('brightnessSlider').style.background = 
      `linear-gradient(to right, #000, ${fullColor})`;
  }
  
  applyColorToFixture(r, g, b) {
    if (!this.currentFixtureId) return;
    
    const store = window.dmxApp.store;
    const fixture = store.setup.fixtures.find(f => f.id === this.currentFixtureId);
    if (!fixture) return;
    
    const channels = this.getFixtureRGBChannels(fixture);
    if (!channels) return;
    
    // IMPORTANT : Mettre à jour targetColor avec la nouvelle couleur choisie
    // Cette couleur servira de référence pour le master dimmer
    if (!fixture.params) fixture.params = {};
    fixture.params.targetColor = { r, g, b };
    
    // Si la fixture a un canal blanc, extraire le blanc de RGB
    let finalR = r, finalG = g, finalB = b, finalW = 0;
    
    if (channels.hasWhite) {
      // Algorithme d'extraction du blanc (RGBW)
      // Le blanc = minimum de R, G, B (composante commune)
      finalW = Math.min(r, g, b);
      // Les nouveaux RGB = RGB original - blanc
      finalR = r - finalW;
      finalG = g - finalW;
      finalB = b - finalW;
    }
    
    // Calculer l'intensité actuelle (max des valeurs RGB finales + blanc)
    const maxValue = Math.max(finalR, finalG, finalB, finalW);
    
    // Appliquer via deltaManager
    window.dmxApp.setChannel(channels.r, finalR);
    window.dmxApp.setChannel(channels.g, finalG);
    window.dmxApp.setChannel(channels.b, finalB);
    
    // Si la fixture a un canal blanc, l'appliquer aussi
    if (channels.hasWhite && channels.w) {
      window.dmxApp.setChannel(channels.w, finalW);
    }
    
    // Mettre à jour la scène active si elle est editable
    if (window.dmxApp.updateActiveSceneIfEditable) {
      const channelUpdates = {
        [channels.rIndex]: finalR,
        [channels.gIndex]: finalG,
        [channels.bIndex]: finalB
      };
      if (channels.hasWhite && channels.wIndex) {
        channelUpdates[channels.wIndex] = finalW;
      }
      window.dmxApp.updateActiveSceneIfEditable(this.currentFixtureId, channelUpdates);
    }
    
    // Mettre à jour l'aperçu du bouton
    this.updateFixtureColorPreview(this.currentFixtureId);
    
    // Mettre à jour le fader d'intensité en mode compact
    if (window.dmxApp.updateIntensityFaderColor) {
      window.dmxApp.updateIntensityFaderColor(this.currentFixtureId, {
        intensity: maxValue,
        colors: { r, g, b }
      });
    }
    
    // Mettre à jour aussi les fixtures linkées
    if (window.dmxApp && window.dmxApp.linksManager) {
      const link = window.dmxApp.linksManager.getLinkForFixture(this.currentFixtureId);
      if (link) {
        link.fixtures.forEach(fixtureInLink => {
          if (fixtureInLink.fixtureId !== this.currentFixtureId) {
            const linkedFixture = store.setup.fixtures.find(f => f.id === fixtureInLink.fixtureId);
            if (linkedFixture) {
              // Mettre à jour targetColor pour la fixture liée aussi
              if (!linkedFixture.params) linkedFixture.params = {};
              linkedFixture.params.targetColor = { r, g, b };
              
              // Appliquer la couleur à la fixture liée
              const linkedChannels = this.getFixtureRGBChannels(linkedFixture);
              if (linkedChannels) {
                // Extraire le blanc si la fixture liée en a un
                let linkedR = r, linkedG = g, linkedB = b, linkedW = 0;
                
                if (linkedChannels.hasWhite) {
                  linkedW = Math.min(r, g, b);
                  linkedR = r - linkedW;
                  linkedG = g - linkedW;
                  linkedB = b - linkedW;
                }
                
                window.dmxApp.setChannel(linkedChannels.r, linkedR);
                window.dmxApp.setChannel(linkedChannels.g, linkedG);
                window.dmxApp.setChannel(linkedChannels.b, linkedB);
                
                if (linkedChannels.hasWhite && linkedChannels.w) {
                  window.dmxApp.setChannel(linkedChannels.w, linkedW);
                }
                
                // Mettre à jour la scène active si elle est editable (pour la fixture liée aussi)
                if (window.dmxApp.updateActiveSceneIfEditable) {
                  const linkedChannelUpdates = {
                    [linkedChannels.rIndex]: linkedR,
                    [linkedChannels.gIndex]: linkedG,
                    [linkedChannels.bIndex]: linkedB
                  };
                  if (linkedChannels.hasWhite && linkedChannels.wIndex) {
                    linkedChannelUpdates[linkedChannels.wIndex] = linkedW;
                  }
                  window.dmxApp.updateActiveSceneIfEditable(fixtureInLink.fixtureId, linkedChannelUpdates);
                }
              }
            }
            this.updateFixtureColorPreview(fixtureInLink.fixtureId);
            // Mettre à jour le fader d'intensité des fixtures liées aussi
            if (window.dmxApp.updateIntensityFaderColor) {
              window.dmxApp.updateIntensityFaderColor(fixtureInLink.fixtureId, {
                intensity: maxValue,
                colors: { r, g, b }
              });
            }
          }
        });
      }
    }
  }
  
  updateFixtureColorPreview(fixtureId) {
    const store = window.dmxApp.store;
    const fixture = store.setup.fixtures.find(f => f.id === fixtureId);
    if (!fixture) return;
    
    const channels = this.getFixtureRGBChannels(fixture);
    if (!channels) return;
    
    // PRIORITÉ : Utiliser targetColor si disponible pour éviter le passage par le noir
    let r, g, b;
    if (fixture.params && fixture.params.targetColor) {
      r = fixture.params.targetColor.r;
      g = fixture.params.targetColor.g;
      b = fixture.params.targetColor.b;
    } else {
      // Fallback : lire depuis store.dmx et réintégrer le blanc si présent
      r = store.dmx[channels.r - 1] || 0;
      g = store.dmx[channels.g - 1] || 0;
      b = store.dmx[channels.b - 1] || 0;
      
      // Si la fixture a un canal blanc, le réintégrer dans RGB pour l'affichage
      if (channels.hasWhite && channels.w) {
        const w = store.dmx[channels.w - 1] || 0;
        r = Math.min(255, r + w);
        g = Math.min(255, g + w);
        b = Math.min(255, b + w);
      }
    }
    
    const preview = document.getElementById(`preview-${fixtureId}`);
    if (preview) {
      preview.style.background = `rgb(${r}, ${g}, ${b})`;
    }
  }
  
  // Mettre à jour tous les aperçus de couleur (appelé après recall de scène ou sync DMX)
  updateAllColorPreviews() {
    const store = window.dmxApp.store;
    if (!store || !store.setup || !store.setup.fixtures) return;
    
    // Parcourir toutes les fixtures RGB/RGBW/RGBAW
    store.setup.fixtures.forEach(fixture => {
      if (fixture.type && (
        fixture.type.toLowerCase().includes('rgb') ||
        fixture.type.toLowerCase() === 'rgb' ||
        fixture.type.toLowerCase() === 'rgbw' ||
        fixture.type.toLowerCase() === 'rgbaw'
      )) {
        this.updateFixtureColorPreview(fixture.id);
      }
    });
  }
  
  // Conversions couleur
  hsvToRgb(h, s, v) {
    s /= 100;
    v /= 100;
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    
    let r, g, b;
    if (h < 60) { r = c; g = x; b = 0; }
    else if (h < 120) { r = x; g = c; b = 0; }
    else if (h < 180) { r = 0; g = c; b = x; }
    else if (h < 240) { r = 0; g = x; b = c; }
    else if (h < 300) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }
    
    return {
      r: Math.round((r + m) * 255),
      g: Math.round((g + m) * 255),
      b: Math.round((b + m) * 255)
    };
  }
  
  rgbToHsv(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const diff = max - min;
    
    let h = 0;
    if (diff !== 0) {
      if (max === r) h = 60 * (((g - b) / diff) % 6);
      else if (max === g) h = 60 * (((b - r) / diff) + 2);
      else h = 60 * (((r - g) / diff) + 4);
    }
    if (h < 0) h += 360;
    
    const s = max === 0 ? 0 : (diff / max) * 100;
    const v = max * 100;
    
    return { h, s, v };
  }
  
  // Démarrer la mise à jour automatique du color picker
  startAutoUpdate() {
    // Arrêter l'interval précédent s'il existe
    this.stopAutoUpdate();
    
    // Mettre à jour toutes les 50ms (suffisamment rapide pour être fluide)
    this.updateInterval = setInterval(() => {
      // Ne pas mettre à jour si l'utilisateur est en train d'interagir
      if (this.isUserInteracting) return;
      if (!this.currentFixtureId) return;
      
      const store = window.dmxApp.store;
      const fixture = store.setup.fixtures.find(f => f.id === this.currentFixtureId);
      if (!fixture) return;
      
      const channels = this.getFixtureRGBChannels(fixture);
      if (!channels) return;
      
      let r = store.dmx[channels.r - 1] || 0;
      let g = store.dmx[channels.g - 1] || 0;
      let b = store.dmx[channels.b - 1] || 0;
      
      // Si la fixture a un canal blanc, le réintégrer dans RGB pour l'affichage
      if (channels.hasWhite && channels.w) {
        const w = store.dmx[channels.w - 1] || 0;
        r = Math.min(255, r + w);
        g = Math.min(255, g + w);
        b = Math.min(255, b + w);
      }
      
      // Vérifier si les valeurs ont changé
      const currentRgb = this.hsvToRgb(this.currentHue, this.currentSat, this.currentVal);
      if (Math.abs(currentRgb.r - r) > 1 || Math.abs(currentRgb.g - g) > 1 || Math.abs(currentRgb.b - b) > 1) {
        // Mettre à jour
        const hsv = this.rgbToHsv(r, g, b);
        this.currentHue = hsv.h;
        this.currentSat = hsv.s;
        this.currentVal = hsv.v;
        
        const rgb = this.hsvToRgb(hsv.h, hsv.s, hsv.v);
        this.updatePickerVisuals(rgb);
      }
    }, 50);
  }
  
  // Arrêter la mise à jour automatique
  stopAutoUpdate() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
  }
}
