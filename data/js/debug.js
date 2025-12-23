// Système de debug avec niveaux configurables
// Remplace console.log pour permettre un contrôle granulaire des logs

import { store } from './store.js';

/**
 * Niveaux de debug disponibles :
 * - error: Erreurs critiques (toujours actif si debug.enabled)
 * - warn: Avertissements (toujours actif si debug.enabled)
 * - info: Informations générales (initialisation, sauvegarde, etc.)
 * - midi: Messages MIDI (CC, Notes, etc.)
 * - dmx: Mises à jour DMX
 * - render: Rendu des fixtures/scènes
 * - verbose: Logs très verbeux (détails internes)
 */

export const debug = {
  /**
   * Log une erreur (toujours affiché si debug.enabled)
   */
  error(...args) {
    if (store.debug.enabled && store.debug.levels.error) {
      console.error('❌', ...args);
    }
  },
  
  /**
   * Log un avertissement (toujours affiché si debug.enabled)
   */
  warn(...args) {
    if (store.debug.enabled && store.debug.levels.warn) {
      console.warn('⚠️', ...args);
    }
  },
  
  /**
   * Log une information générale
   */
  info(...args) {
    if (store.debug.enabled && store.debug.levels.info) {
      console.log('ℹ️', ...args);
    }
  },
  
  /**
   * Log un message MIDI
   */
  midi(...args) {
    if (store.debug.enabled && store.debug.levels.midi) {
      console.log('🎹', ...args);
    }
  },
  
  /**
   * Log une mise à jour DMX
   */
  dmx(...args) {
    if (store.debug.enabled && store.debug.levels.dmx) {
      console.log('💡', ...args);
    }
  },
  
  /**
   * Log un rendu
   */
  render(...args) {
    if (store.debug.enabled && store.debug.levels.render) {
      console.log('🔄', ...args);
    }
  },
  
  /**
   * Log verbeux (détails internes)
   */
  verbose(...args) {
    if (store.debug.enabled && store.debug.levels.verbose) {
      console.log('🔍', ...args);
    }
  },
  
  /**
   * Log standard (utilisé pour les messages qui ne rentrent dans aucune catégorie)
   */
  log(...args) {
    if (store.debug.enabled) {
      console.log(...args);
    }
  },
  
  /**
   * Active/désactive le debug
   */
  setEnabled(enabled) {
    store.debug.enabled = enabled;
    // Toujours afficher ce message pour confirmer l'action
    if (enabled) {
      console.log(`🔧 Debug ${enabled ? 'activé' : 'désactivé'}`);
    } else {
      // Quand on désactive, on peut utiliser console.log car c'est un message de confirmation
      console.log(`🔧 Debug ${enabled ? 'activé' : 'désactivé'}`);
    }
  },
  
  /**
   * Active/désactive un niveau spécifique
   */
  setLevel(level, enabled) {
    if (store.debug.levels.hasOwnProperty(level)) {
      store.debug.levels[level] = enabled;
      // Toujours afficher ce message pour confirmer l'action
      console.log(`🔧 Debug niveau "${level}" ${enabled ? 'activé' : 'désactivé'}`);
    }
  },
  
  /**
   * Active/désactive tous les niveaux sauf error et warn
   */
  setAllLevels(enabled) {
    Object.keys(store.debug.levels).forEach(level => {
      if (level !== 'error' && level !== 'warn') {
        store.debug.levels[level] = enabled;
      }
    });
    // Toujours afficher ce message pour confirmer l'action
    console.log(`🔧 Tous les niveaux de debug ${enabled ? 'activés' : 'désactivés'}`);
  }
};

