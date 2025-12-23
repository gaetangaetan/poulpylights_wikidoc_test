// Validateur et migrateur de configuration PoulpyLights
// Valide la structure des snapshots et effectue les migrations nécessaires

export class ConfigValidator {
  constructor() {
    this.migrationLog = [];
  }

  /**
   * Valide et migre une configuration
   * @param {Object} config - Configuration à valider
   * @returns {Promise<{cleanConfig: Object, report: Object}>}
   */
  async validateAndMigrate(config) {
    const report = {
      success: true,
      errors: [],
      warnings: [],
      migrations: [],
      stats: {
        fixturesProcessed: 0,
        scenesProcessed: 0,
        sequencesProcessed: 0
      }
    };

    try {
      // Vérifier que la configuration de base existe
      if (!config) {
        report.success = false;
        report.errors.push('Configuration vide ou invalide');
        return { cleanConfig: null, report };
      }

      // Vérifier la version
      if (!config.version) {
        report.warnings.push('Version non spécifiée, utilisation de la version par défaut');
        config.version = '1.0';
      }

      // Vérifier la structure de base
      if (!config.setup) {
        report.success = false;
        report.errors.push('Structure setup manquante');
        return { cleanConfig: null, report };
      }

      if (!config.setup.fixtures) {
        config.setup.fixtures = [];
        report.warnings.push('Liste de fixtures manquante, initialisée vide');
      }

      if (!config.scenes) {
        config.scenes = [];
        report.warnings.push('Liste de scènes manquante, initialisée vide');
      }

      // Migration : s'assurer que les Virtual Dimmers sont dans setup.fixtures
      if (config.virtualDimmers && Array.isArray(config.virtualDimmers) && config.virtualDimmers.length > 0) {
        // Vérifier si les VDs sont déjà dans setup.fixtures
        const existingVDs = config.setup.fixtures.filter(f => 
          (f.type || '').toLowerCase() === 'virtualdimmer'
        );

        // Si les VDs sont dans virtualDimmers mais pas dans setup.fixtures, les migrer
        if (existingVDs.length === 0) {
          const vdCount = config.virtualDimmers.length;
          config.virtualDimmers.forEach(vd => {
            const vdFixture = {
              id: vd.id,
              name: vd.name,
              type: 'virtualdimmer',
              params: {
                dimmer: vd.value || 255
              },
              vdTargets: vd.vdTargets || [],
              d1: vd.d1 !== undefined ? vd.d1 : true,
              d2: vd.d2 !== undefined ? vd.d2 : false
            };
            config.setup.fixtures.push(vdFixture);
          });
          report.migrations.push({
            type: 'migration',
            path: 'virtualDimmers → setup.fixtures',
            details: `Migré ${vdCount} Virtual Dimmers de l'ancien format vers setup.fixtures`
          });
        }
      }

      // Migration : s'assurer que lockedChannels existe
      if (!config.lockedChannels) {
        config.lockedChannels = {};
      }

      // Migration : s'assurer que links existe
      if (!config.links) {
        config.links = [];
      }

      // Migration : s'assurer que sequences existe
      if (!config.sequences) {
        config.sequences = [];
      }

      // Migration : s'assurer que sets existe
      if (!config.sets) {
        config.sets = [];
      }

      // Migration : s'assurer que sceneFolders existe
      if (!config.sceneFolders) {
        config.sceneFolders = { folders: [], order: [] };
      }

      // Calculer les statistiques
      report.stats.fixturesProcessed = config.setup.fixtures ? config.setup.fixtures.length : 0;
      report.stats.scenesProcessed = config.scenes ? config.scenes.length : 0;
      report.stats.sequencesProcessed = config.sequences ? config.sequences.length : 0;

      // Nettoyer la configuration (copie profonde pour éviter les mutations)
      const cleanConfig = JSON.parse(JSON.stringify(config));

      // Supprimer virtualDimmers de la config nettoyée (ils sont maintenant dans setup.fixtures)
      if (cleanConfig.virtualDimmers) {
        delete cleanConfig.virtualDimmers;
      }

      report.success = true;
      return { cleanConfig, report };

    } catch (error) {
      report.success = false;
      report.errors.push(`Erreur lors de la validation: ${error.message}`);
      console.error('Erreur validation config:', error);
      return { cleanConfig: null, report };
    }
  }
}

