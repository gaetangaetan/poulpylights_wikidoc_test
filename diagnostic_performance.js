// Script de diagnostic des performances au démarrage
// À exécuter dans la console du navigateur après le chargement complet

console.log('\n=== 🔍 ANALYSE DES PERFORMANCES ===\n');

// 1. Navigation Timing
const navTiming = performance.getEntriesByType('navigation')[0];
if (navTiming) {
  console.log('📊 TIMING DE NAVIGATION:');
  console.log(`  - DNS: ${(navTiming.domainLookupEnd - navTiming.domainLookupStart).toFixed(0)}ms`);
  console.log(`  - Connexion: ${(navTiming.connectEnd - navTiming.connectStart).toFixed(0)}ms`);
  console.log(`  - Requête: ${(navTiming.responseStart - navTiming.requestStart).toFixed(0)}ms`);
  console.log(`  - Réponse: ${(navTiming.responseEnd - navTiming.responseStart).toFixed(0)}ms`);
  console.log(`  - DOM Content Loaded: ${(navTiming.domContentLoadedEventEnd - navTiming.domContentLoadedEventStart).toFixed(0)}ms`);
  console.log(`  - Load Event: ${(navTiming.loadEventEnd - navTiming.loadEventStart).toFixed(0)}ms`);
  console.log(`  - ⏱️ TOTAL: ${(navTiming.loadEventEnd - navTiming.fetchStart).toFixed(0)}ms\n`);
}

// 2. Ressources chargées
const resources = performance.getEntriesByType('resource');
console.log(`📦 RESSOURCES CHARGÉES: ${resources.length} fichiers\n`);

// 3. Appels API
const apiCalls = resources.filter(r => r.name.includes('/api/'));
console.log(`🌐 APPELS API: ${apiCalls.length} requêtes\n`);

if (apiCalls.length > 0) {
  console.log('Détail des appels API:');
  const apiDetails = apiCalls.map(r => ({
    endpoint: r.name.split('/api/')[1] || r.name.split('/').pop(),
    duration: (r.responseEnd - r.requestStart).toFixed(0),
    wait: (r.responseStart - r.requestStart).toFixed(0),
    download: (r.responseEnd - r.responseStart).toFixed(0),
    size: r.transferSize || 0
  })).sort((a, b) => parseFloat(b.duration) - parseFloat(a.duration));
  
  apiDetails.forEach(api => {
    console.log(`  - ${api.endpoint}: ${api.duration}ms (wait: ${api.wait}ms, download: ${api.download}ms, size: ${(api.size/1024).toFixed(1)}KB)`);
  });
  
  const totalApiTime = apiCalls.reduce((sum, r) => sum + (r.responseEnd - r.requestStart), 0);
  const avgApiTime = totalApiTime / apiCalls.length;
  console.log(`\n  ⏱️ Temps total API: ${totalApiTime.toFixed(0)}ms`);
  console.log(`  📊 Temps moyen par API: ${avgApiTime.toFixed(0)}ms\n`);
}

// 4. Fichiers JavaScript
const jsFiles = resources.filter(r => r.name.endsWith('.js'));
console.log(`📜 FICHIERS JAVASCRIPT: ${jsFiles.length} fichiers\n`);

if (jsFiles.length > 0) {
  const jsDetails = jsFiles.map(r => ({
    name: r.name.split('/').pop(),
    duration: (r.responseEnd - r.requestStart).toFixed(0),
    size: r.transferSize || 0
  })).sort((a, b) => parseFloat(b.duration) - parseFloat(a.duration));
  
  console.log('Top 5 fichiers JS les plus lents:');
  jsDetails.slice(0, 5).forEach(js => {
    console.log(`  - ${js.name}: ${js.duration}ms (${(js.size/1024).toFixed(1)}KB)`);
  });
  console.log('');
}

// 5. Fichiers CSS
const cssFiles = resources.filter(r => r.name.endsWith('.css'));
console.log(`🎨 FICHIERS CSS: ${cssFiles.length} fichiers\n`);

// 6. Mesures personnalisées (si disponibles)
const measures = performance.getEntriesByType('measure');
if (measures.length > 0) {
  console.log(`📏 MESURES PERSONNALISÉES: ${measures.length} mesures\n`);
  measures.forEach(m => {
    console.log(`  - ${m.name}: ${m.duration.toFixed(0)}ms`);
  });
  console.log('');
}

// 7. Long Tasks (tâches > 50ms qui bloquent le thread)
const longTasks = performance.getEntriesByType('longtask');
if (longTasks.length > 0) {
  console.log(`⚠️ LONG TASKS (>50ms): ${longTasks.length} tâches détectées\n`);
  longTasks.forEach(lt => {
    console.log(`  - ${lt.duration.toFixed(0)}ms à ${new Date(lt.startTime).toLocaleTimeString()}`);
  });
  console.log('');
} else {
  console.log('✅ Aucun long task détecté\n');
}

// 8. Résumé
console.log('=== 📋 RÉSUMÉ ===');
console.log(`Temps total de chargement: ${navTiming ? (navTiming.loadEventEnd - navTiming.fetchStart).toFixed(0) : 'N/A'}ms`);
console.log(`Temps total des API: ${apiCalls.length > 0 ? apiCalls.reduce((sum, r) => sum + (r.responseEnd - r.requestStart), 0).toFixed(0) : 0}ms`);
console.log(`Nombre de requêtes: ${resources.length}`);
console.log(`Taille totale transférée: ${(resources.reduce((sum, r) => sum + (r.transferSize || 0), 0) / 1024).toFixed(1)}KB\n`);

