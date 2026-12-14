// Copia los últimos precios descargados (data/prices-cache.json) a los precios de
// partida del repositorio, solo de los objetos que salen en la web.
// Uso: npm run update-seed
const fs = require('fs');
const path = require('path');

const file = (name) => path.join(__dirname, '..', 'data', name);
const read = (name) => JSON.parse(fs.readFileSync(file(name), 'utf8'));

const names = new Set(Object.values(read('cases.json').items).map((it) => (it.souvenir ? `Souvenir ${it.name}` : it.name)));
const { updatedAt, prices } = read('prices-cache.json');
// "★ StatTrak™ Karambit | Doppler (Factory New)#Ruby" → "★ Karambit | Doppler"
const baseName = (key) => key.replace(/#.*$/, '').replace('StatTrak™ ', '')
  .replace(/ \((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/, '');

const kept = prices.filter(([key]) => names.has(baseName(key)));
fs.writeFileSync(file('prices-seed.json'), JSON.stringify({ updatedAt, prices: kept }));
console.log(`OK: ${kept.length} precios del ${new Date(updatedAt).toLocaleString('es-ES')}`);
