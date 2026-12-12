// Descarga los datos de cajas de CS2 desde ByMykel/CSGO-API y genera data/cases.json
// Uso: npm run update-data
const fs = require('fs');
const path = require('path');

const BASE = 'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en';
const OUT = path.join(__dirname, '..', 'data', 'cases.json');

// Las "Terminal" de 2025 vienen sin tipo en la API, pero se abren como una caja.
const isOpenableCase = (c) =>
  c.type === 'Case' || (c.type === null && /Terminal$/.test(c.name) && c.contains.length > 0);

const RARITY = {
  rarity_common_weapon: 'consumer',
  rarity_uncommon_weapon: 'industrial',
  rarity_rare_weapon: 'milspec',
  rarity_mythical_weapon: 'restricted',
  rarity_legendary_weapon: 'classified',
  rarity_ancient_weapon: 'covert',
};

async function getJSON(url) {
  console.log('Descargando', url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  return res.json();
}

function parseDate(s) {
  if (!s) return null;
  const [y, m, d] = s.split(/[-/]/).map(Number);
  return `${y}-${String(m).padStart(2, '0')}-${String(d || 1).padStart(2, '0')}`;
}

async function main() {
  const [crates, skins] = await Promise.all([
    getJSON(`${BASE}/crates.json`),
    getJSON(`${BASE}/skins_not_grouped.json`),
  ]);

  // skin_id -> rango de float y si existe en StatTrak
  const skinInfo = new Map();
  for (const s of skins) {
    const cur = skinInfo.get(s.skin_id) || { min: s.min_float, max: s.max_float, stattrak: false };
    if (s.stattrak) cur.stattrak = true;
    skinInfo.set(s.skin_id, cur);
  }

  let missing = 0;
  const slimItem = (it, rare) => {
    const info = skinInfo.get(it.id);
    if (!info && it.paint_index != null) missing++;
    const vanilla = it.paint_index == null; // cuchillo sin pintura
    return {
      id: it.id,
      name: it.name,
      rarity: rare ? 'gold' : RARITY[it.rarity.id] || 'milspec',
      color: rare ? '#e4ae39' : it.rarity.color,
      phase: it.phase || null,
      image: it.image,
      minFloat: vanilla ? null : (info?.min ?? 0),
      maxFloat: vanilla ? null : (info?.max ?? 1),
      stattrak: info ? info.stattrak : !/glove|wraps/i.test(it.name),
    };
  };

  const cases = crates
    .filter(isOpenableCase)
    .map((c) => ({
      id: c.id,
      name: c.name,
      date: parseDate(c.first_sale_date),
      image: c.image,
      rareImage: c.loot_list?.image || null,
      rareLabel: c.contains_rare.length ? (/glove/i.test(c.contains_rare[0].name) ? 'gloves' : 'knife') : null,
      items: c.contains.map((i) => slimItem(i, false)),
      rare: c.contains_rare.map((i) => slimItem(i, true)),
    }))
    .sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999'));

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(cases));
  if (missing) console.warn(`Aviso: ${missing} skins sin datos de float`);
  console.log(`OK: ${cases.length} cajas guardadas en ${OUT}`);
}

main().catch((e) => {
  console.error('Error actualizando datos:', e.message);
  process.exit(1);
});
