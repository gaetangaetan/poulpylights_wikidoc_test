// Script pour importer automatiquement un fichier QLC+ dans PoulpyLights
// Usage: node scripts/import_qlc.js <chemin_vers_fichier.qxw>

const fs = require('fs');
const path = require('path');
const http = require('http');

const QLC_FILE = process.argv[2] || path.join(__dirname, '../exemples/test_import_small.qxw');
const ESP_HOST = 'poulpylights.local'; // ou '192.168.0.69'

if (!fs.existsSync(QLC_FILE)) {
  console.error(`❌ Fichier non trouvé: ${QLC_FILE}`);
  process.exit(1);
}

console.log(`📂 Lecture du fichier: ${QLC_FILE}`);
const qlcContent = fs.readFileSync(QLC_FILE, 'utf8');
console.log(`   Taille: ${qlcContent.length} bytes`);

// Pour l'instant, on ne peut pas directement uploader via API
// L'import se fait côté client via FileReader
// Ce script ouvre juste l'interface web et affiche les instructions

console.log(`\n🌐 Pour importer le fichier:`);
console.log(`   1. Ouvre http://${ESP_HOST}/dmx-console`);
console.log(`   2. Clique sur le bouton d'import QLC+`);
console.log(`   3. Sélectionne le fichier: ${QLC_FILE}`);
console.log(`\n💡 Note: L'import doit être fait manuellement via l'interface web`);
console.log(`   car il utilise FileReader côté client pour lire le fichier.`);

