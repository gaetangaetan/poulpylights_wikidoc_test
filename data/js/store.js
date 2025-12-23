// Store global réactif pour l'état DMX
// Note: Petite-Vue doit être chargé avant ce fichier

// Configuration du serveur de fichiers statiques
export const STATIC_SERVER_URL = 'https://poulpylights.gaetanstreel.com/data';

// Flag pour forcer l'utilisation de l'ESP32 (utile pour versions anciennes)
export const USE_LOCAL_FILES = localStorage.getItem('useLocalFiles') === 'true' || false;

// Restaurer le dernier mode utilisé depuis localStorage (défaut: 'EDIT')
const savedMode = localStorage.getItem('dmxConsoleMode');
const initialMode = (savedMode === 'LIVE' || savedMode === 'EDIT') ? savedMode : 'EDIT';

// Restaurer le dernier sous-onglet Scenes sélectionné (défaut: 'desks')
const scenesTabStorageKey = 'scenesPageActiveTab';
const savedScenesTab = localStorage.getItem(scenesTabStorageKey);
const validScenesTabs = ['desks', 'scenes', 'sequences'];
const initialScenesTab = validScenesTabs.includes(savedScenesTab) ? savedScenesTab : 'desks';

export const store = {
  // État DMX (512 canaux)
  dmx: new Array(512).fill(0),
  
  // Mode actuel - restauré depuis localStorage
  mode: initialMode, // 'EDIT' ou 'LIVE'
  
  // Mode d'affichage des fixtures RGB (complet ou réduit) - restauré depuis localStorage
  rgbDisplayMode: localStorage.getItem('rgbDisplayMode') || 'full', // 'full' ou 'compact'
  
  // Fréquence de rafraîchissement des faders animés (Hz) - restauré depuis localStorage
  faderAnimationRate: parseInt(localStorage.getItem('faderAnimationRate')) || 10, // 1-25 Hz
  
  // Desk actuel (1 ou 2, ou 'custom1', 'custom2', 'custom3')
  currentDesk: 1,
  
  // Custom desk actuel (1, 2 ou 3) pour l'éditeur
  currentCustomDesk: 1,
  
  // Flags pour mode custom desk
  isCustomDeskActive: false,
  activeCustomDeskId: null,
  
  // Custom desks personnalisables
  customDesks: [
    {
      id: 'custom1',
      name: 'Custom 1',
      width: 1920,
      height: 1080,
      gridSize: 10,
      elements: []
    },
    {
      id: 'custom2',
      name: 'Custom 2',
      width: 1536,
      height: 2048,
      gridSize: 10,
      elements: []
    },
    {
      id: 'custom3',
      name: 'Custom 3',
      width: 1125,
      height: 2436,
      gridSize: 10,
      elements: []
    }
  ],
  
  // Setup
  setup: { version: '1.0', fixtures: [], universeSize: 512 },
  
  // Locked Channels (512 canaux, -1 = non locked, 0-255 = valeur locked)
  lockedChannels: new Array(512).fill(-1),
  
  // Channel Locks / Manual Override (512 canaux)
  channelLocks: new Array(512).fill(false), // Tableau booléen indiquant si un canal est verrouillé manuellement
  channelLockedValues: new Array(512).fill(-1), // Valeurs verrouillées (-1 = non verrouillé, 0-255 = valeur)
  channelsViewMode: localStorage.getItem('channelsViewMode') || 'all', // Mode d'affichage : 'all', 'onlyLocked' ou 'onlyPatched'
  
  // Scènes
  scenes: [],
  
  // Dossiers de scènes (liste des dossiers explicitement créés et leur ordre)
  sceneFolders: {
    folders: [],      // Liste des noms de dossiers créés explicitement
    order: []         // Ordre d'affichage des dossiers
  },
  
  // Séquences (chasers)
  sequences: [],
  
  // Sets (groupes de scènes/séquences)
  sets: [],
  activeSequence: null, // { id, currentStepIndex, startTime, status: 'playing'|'stopped' }
  
  // Dernière scène/séquence lancée (pour highlight visuel)
  lastActiveSceneId: null,
  lastActiveSequenceId: null,
  activeFlashStates: {},  // Snapshots par scène flash active
  
  // Links (groupes de fixtures liées)
  links: [],
  
  // Virtual Dimmers
  virtualDimmers: [],
  
  // Mode d'édition ('links' | 'virtualDimmers' | null)
  editMode: null,
  
  // Mode de prévisualisation dans l'éditeur de scènes
  scenePreviewMode: localStorage.getItem('scenePreviewMode') || 'sceneIsolation', // 'sceneIsolation' ou 'liveContext'
  
  // Mode arrangement pour réorganiser les éléments en LIVE (DESK1/DESK2)
  arrangeMode: false,
  
  // Fixtures disponibles
  fixtureTypes: [],
  
  // WebSocket status
  connected: false,
  fps: 0,
  
  // Onglet actif
  activeTab: 'fixtures', // 'fixtures', 'full', 'scenes'
  previousTabBeforeLive: null, // Onglet actif avant le passage en mode LIVE (pour restauration)
  activeScenesTab: initialScenesTab, // Sous-onglet actif dans la page Scenes
  previousScenesSubTabBeforeLive: null, // Sous-onglet Scenes actif avant passage en LIVE
  previousScenesSelectionBeforeLive: null, // État de sélection dans scenes-matrix avant passage en LIVE
  
  // Pagination Channels (Full Universe) - fenêtre glissante configurable
  channelsPageStart: 1, // Le premier canal affiché (1-based)
  channelsRowCount: 2,  // Nombre de lignes de faders (2, 3 ou 4)
  channelsPerRow: 12,   // Nombre de canaux par ligne (12, 16 ou 24)
  
  // MIDI mappings
  midiMappings: {
    faders: {}, // { 'fixtureId:channelIndex': { cc: 12 } }
    scenes: {}  // { 'sceneId': { cc: 24 } }
  },
  midiLearnMode: false,
  lastMidiCC: null,
  
  // Moniteur 2D
  monitor2d: {
    mode: 'off',  // 'off', 'split', 'float'
    floatPosition: { x: 100, y: 100 },  // Position de la fenêtre flottante
    floatSize: { width: 800, height: 600 },  // Taille de la fenêtre flottante
    gridWidth: 12,
    gridHeight: 8,
    zoom: 1,
    fixturePositions: {},  // { fixtureId: { x, y } }
    dimmerColors: {},  // { fixtureId: '#hexcolor' }
    visibleFixtures: {}  // { fixtureId: true/false } - true par défaut si absent
  },
  
  // Paramètre global pour l'affichage des fixtures dans les éditeurs
  showOnlySelectedFixtures: localStorage.getItem('showOnlySelectedFixtures') === 'true' || false,  // Si true, n'afficher que les fixtures avec au moins un canal sélectionné

  // Système de debug avec niveaux
  debug: {
    enabled: false,  // Master switch pour activer/désactiver tous les logs
    levels: {
      // Niveau 0 : Logs critiques (erreurs, warnings) - toujours actifs si debug.enabled
      error: true,
      warn: true,
      // Niveau 1 : Logs d'information générale (initialisation, sauvegarde, etc.)
      info: false,
      // Niveau 2 : Logs de debug fréquents (MIDI, DMX updates, etc.)
      midi: false,
      dmx: false,
      render: false,
      // Niveau 3 : Logs très verbeux (détails internes, traces)
      verbose: false
    }
  },
  
  // Color feedback pour APC Mini MK2
  apcMiniMk2ColorFeedback: localStorage.getItem('apcMiniMk2ColorFeedback') === 'true' || false,
};

