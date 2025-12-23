// Script d'import automatique QLC+
// À exécuter dans la console du navigateur sur http://poulpylights.local/dmx-console

(async function() {
  console.log('🚀 Démarrage import QLC+ automatique...');
  
  // Attendre que window.dmxApp soit disponible
  let retries = 0;
  while (!window.dmxApp && retries < 100) {
    await new Promise(r => setTimeout(r, 100));
    retries++;
  }
  
  if (!window.dmxApp) {
    console.error('❌ window.dmxApp non disponible après 10 secondes');
    return;
  }
  
  console.log('✅ window.dmxApp disponible, lancement import...');
  
  try {
    await window.dmxApp.importQLCFromLittleFS('test_import_small.qxw');
    console.log('✅ Import terminé avec succès!');
  } catch (error) {
    console.error('❌ Erreur lors de l\'import:', error);
    throw error;
  }
})();

