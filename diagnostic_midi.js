// Script de diagnostic MIDI - À exécuter dans la console Chrome (F12)
// Copiez-collez tout ce code dans la console

console.log('🔍 DIAGNOSTIC MIDI - PoulpyLights');
console.log('=====================================\n');

// 1. Vérifier que les corrections sont présentes
const midiManagerCode = window.dmxApp?.midiManager?.handleMIDIMessage?.toString() || '';
const hasCorrection1 = midiManagerCode.includes('même en mode Learn pour feedback immédiat');
const hasCorrection2 = typeof window.removeMidiMapping === 'function';
const stopLearnCode = window.dmxApp?.midiManager?.stopLearn?.toString() || '';
const hasCorrection3 = stopLearnCode.includes('Nettoyage de') && stopLearnCode.includes('scène(s) flash active(s)');

console.log('✅ Vérification des corrections:');
console.log('  1. Contrôle immédiat en Learn:', hasCorrection1 ? '✅ PRÉSENT' : '❌ MANQUANT');
console.log('  2. Fonction removeMidiMapping:', hasCorrection2 ? '✅ PRÉSENT' : '❌ MANQUANT');
console.log('  3. Nettoyage scènes flash:', hasCorrection3 ? '✅ PRÉSENT' : '❌ MANQUANT');
console.log('');

// 2. Vérifier l'état actuel
console.log('📊 État actuel:');
console.log('  Mode:', window.store?.mode);
console.log('  Tab:', window.store?.currentTab);
console.log('  MIDI Learn actif:', window.dmxApp?.midiManager?.isLearning);
console.log('  MIDI Access:', window.dmxApp?.midiManager?.midiAccess ? '✅ Connecté' : '❌ Non connecté');
console.log('  Mappings faders:', Object.keys(window.store?.midiMappings?.faders || {}).length);
console.log('  Mappings scènes:', Object.keys(window.store?.midiMappings?.scenes || {}).length);
console.log('');

// 3. Tester la fonction removeMidiMapping
console.log('🧪 Test de removeMidiMapping:');
if (hasCorrection2) {
  console.log('  Fonction trouvée:', window.removeMidiMapping.toString().substring(0, 100) + '...');
  
  // Vérifier si elle a le setTimeout
  const removeCode = window.removeMidiMapping.toString();
  const hasSetTimeout = removeCode.includes('setTimeout');
  console.log('  Contient setTimeout:', hasSetTimeout ? '✅ OUI' : '❌ NON');
} else {
  console.log('  ❌ Fonction non trouvée !');
}
console.log('');

// 4. Vérifier les badges MIDI dans le DOM
console.log('🏷️ Badges MIDI dans le DOM:');
const badges = document.querySelectorAll('.midi-badge');
console.log('  Nombre de badges trouvés:', badges.length);
if (badges.length > 0) {
  const firstBadge = badges[0];
  console.log('  Premier badge:');
  console.log('    - onclick:', firstBadge.getAttribute('onclick'));
  console.log('    - Contient removeMidiMapping:', firstBadge.getAttribute('onclick')?.includes('removeMidiMapping') ? '✅ OUI' : '❌ NON');
  console.log('    - Contient stopPropagation:', firstBadge.getAttribute('onclick')?.includes('stopPropagation') ? '✅ OUI' : '❌ NON');
  
  // Tester le clic programmatique
  console.log('\n  🧪 Test de clic programmatique sur le premier badge...');
  const originalOnClick = firstBadge.getAttribute('onclick');
  if (originalOnClick) {
    try {
      // Simuler un clic
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      firstBadge.dispatchEvent(event);
      console.log('    ✅ Événement clic envoyé');
    } catch (e) {
      console.log('    ❌ Erreur lors du clic:', e.message);
    }
  }
}
console.log('');

// 5. Vérifier le code de handleMIDIMessage
console.log('🎹 Code handleMIDIMessage (extrait):');
if (window.dmxApp?.midiManager?.handleMIDIMessage) {
  const code = window.dmxApp.midiManager.handleMIDIMessage.toString();
  const lines = code.split('\n');
  const relevantLines = lines.filter((l, i) => 
    l.includes('isLearning') || 
    l.includes('applyMIDIValue') ||
    (i >= 80 && i <= 115)
  );
  console.log('  Lignes pertinentes:');
  relevantLines.forEach((line, i) => {
    if (line.trim()) {
      console.log(`    ${i + 1}. ${line.trim().substring(0, 80)}`);
    }
  });
}
console.log('');

// 6. Résumé et recommandations
console.log('📋 RÉSUMÉ:');
if (hasCorrection1 && hasCorrection2 && hasCorrection3) {
  console.log('  ✅ Toutes les corrections sont présentes dans le code');
  console.log('  ⚠️  Si les problèmes persistent, vérifiez:');
  console.log('     - Que MIDI est bien initialisé (bouton MIDI LEARN doit être cliquable)');
  console.log('     - Que vous êtes en mode EDIT (pas LIVE)');
  console.log('     - La console pour des erreurs JavaScript');
} else {
  console.log('  ❌ Certaines corrections sont manquantes !');
  console.log('     Rechargez la page avec Ctrl+F5 pour vider le cache');
}
console.log('');

// Retourner un objet pour inspection
return {
  corrections: { hasCorrection1, hasCorrection2, hasCorrection3 },
  state: {
    mode: window.store?.mode,
    isLearning: window.dmxApp?.midiManager?.isLearning,
    midiAccess: !!window.dmxApp?.midiManager?.midiAccess,
    mappingsCount: {
      faders: Object.keys(window.store?.midiMappings?.faders || {}).length,
      scenes: Object.keys(window.store?.midiMappings?.scenes || {}).length
    }
  },
  badges: {
    count: badges.length,
    firstBadgeOnClick: badges[0]?.getAttribute('onclick')
  }
};



