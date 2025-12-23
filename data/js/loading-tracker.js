// Système d'animation de progression de chargement basé sur le temps (13 secondes)

// Planning des fichiers à afficher (timing en secondes)
const FILE_SCHEDULE = [
  { time: 0.5, name: 'Setup', group: 'fixtures' },
  { time: 1.5, name: 'Scènes', group: 'fixtures' },
  { time: 2.0, name: 'Fixture Types', group: 'fixtures' },
  { time: 2.5, name: 'Dimmer.json', group: 'fixtures' },
  { time: 3.0, name: 'RGB.json', group: 'fixtures' },
  { time: 3.5, name: 'RGBW.json', group: 'fixtures' },
  { time: 4.0, name: 'RGBAW.json', group: 'fixtures' },
  { time: 4.5, name: 'MIDI Mappings', group: 'midi' },
  { time: 5.5, name: 'DMX State', group: 'fixtures' },
  { time: 6.5, name: 'Séquences', group: 'desks' },
  { time: 7.5, name: 'Sets', group: 'desks' },
  { time: 8.5, name: 'Custom Desks', group: 'desks' },
  { time: 9.5, name: 'Virtual Dimmers', group: 'editors' },
  { time: 11.0, name: 'Monitor 2D', group: 'monitor' },
];

// Planning des groupes (timing en secondes)
const GROUP_SCHEDULE = [
  { time: 0, group: 'fixtures', action: 'start' },
  { time: 3, group: 'midi', action: 'start' },
  { time: 5, group: 'desks', action: 'start' },
  { time: 8, group: 'editors', action: 'start' },
  { time: 10, group: 'monitor', action: 'start' },
  { time: 4, group: 'fixtures', action: 'complete' },
  { time: 6, group: 'midi', action: 'complete' },
  { time: 9, group: 'desks', action: 'complete' },
  { time: 11, group: 'editors', action: 'complete' },
  { time: 13, group: 'monitor', action: 'complete' },
];

export class LoadingTracker {
  constructor(durationSeconds = 13) {
    this.durationMs = durationSeconds * 1000; // 13000ms par défaut
    this.startTime = null; // Timestamp de démarrage
    this.animationFrameId = null;
    this.isAnimating = false;
    this.isCompleted = false;
    
    // État de l'animation
    this.currentProgress = 0; // Pourcentage actuel (0-100)
    
    // Fichiers et groupes déjà affichés (pour éviter les doublons)
    this.shownFiles = new Set();
    this.shownGroupActions = new Set();
    
    // Callbacks
    this.onProgressUpdate = null; // (progressPercent) => {}
    this.onFileLoaded = null; // (fileName, group) => {}
    this.onGroupStart = null; // (group) => {}
    this.onGroupComplete = null; // (group) => {}
    this.onComplete = null; // () => {} appelé quand l'animation atteint 100%
  }
  
  /**
   * Démarrer l'animation
   */
  start() {
    if (this.isAnimating) return;
    
    this.startTime = performance.now();
    this.isAnimating = true;
    this.isCompleted = false;
    this.currentProgress = 0;
    this.shownFiles.clear();
    this.shownGroupActions.clear();
    
    // Démarrer la boucle d'animation
    this.animate();
  }
  
  /**
   * Boucle d'animation principale
   */
  animate() {
    if (!this.isAnimating) return;
    
    const now = performance.now();
    const elapsed = now - this.startTime;
    const elapsedSeconds = elapsed / 1000;
    
    // Calculer la progression (0-100%)
    this.currentProgress = Math.min(100, (elapsed / this.durationMs) * 100);
    
    // Mettre à jour la barre de progression
    if (this.onProgressUpdate) {
      this.onProgressUpdate(this.currentProgress);
    }
    
    // Vérifier les fichiers à afficher
    FILE_SCHEDULE.forEach(item => {
      const key = `${item.time}_${item.name}`;
      if (elapsedSeconds >= item.time && !this.shownFiles.has(key)) {
        this.shownFiles.add(key);
        if (this.onFileLoaded) {
          this.onFileLoaded(item.name, item.group);
        }
      }
    });
    
    // Vérifier les actions de groupes
    GROUP_SCHEDULE.forEach(item => {
      const key = `${item.time}_${item.group}_${item.action}`;
      if (elapsedSeconds >= item.time && !this.shownGroupActions.has(key)) {
        this.shownGroupActions.add(key);
        if (item.action === 'start' && this.onGroupStart) {
          this.onGroupStart(item.group);
        } else if (item.action === 'complete' && this.onGroupComplete) {
          this.onGroupComplete(item.group);
        }
      }
    });
    
    // Vérifier si l'animation est terminée
    if (elapsed >= this.durationMs && !this.isCompleted) {
      this.isCompleted = true;
      this.currentProgress = 100;
      if (this.onProgressUpdate) {
        this.onProgressUpdate(100);
      }
      if (this.onComplete) {
        this.onComplete();
      }
      this.isAnimating = false;
      return;
    }
    
    // Continuer l'animation
    this.animationFrameId = requestAnimationFrame(() => this.animate());
  }
  
  /**
   * Arrêter l'animation
   */
  stop() {
    this.isAnimating = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }
  
  /**
   * Réinitialiser l'animation
   */
  reset() {
    this.stop();
    this.startTime = null;
    this.currentProgress = 0;
    this.isCompleted = false;
    this.shownFiles.clear();
    this.shownGroupActions.clear();
  }
  
  /**
   * Vérifier si l'animation est terminée
   */
  get completed() {
    return this.isCompleted;
  }
  
  /**
   * Obtenir la progression actuelle (0-100)
   */
  get progress() {
    return this.currentProgress;
  }
}
