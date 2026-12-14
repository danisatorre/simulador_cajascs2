// Descarga cajas, colecciones y cápsulas de CS2 desde ByMykel/CSGO-API y genera data/cases.json
// Uso: npm run update-data
const fs = require('fs');
const path = require('path');

const BASE = 'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en';
const OUT = path.join(__dirname, '..', 'data', 'cases.json');
// Todas las imágenes empiezan igual: se guarda solo el final para reducir el archivo
const IMG = 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocG';

// Las "Terminal" de 2025 vienen sin tipo en la API, pero se abren como una caja.
const isCase = (c) => c.type === 'Case' || (c.type === null && /Terminal$/.test(c.name) && c.contains.length > 0);
const isSouvenir = (c) => c.type === 'Souvenir';
const isCapsule = (c) => /^(Sticker|Autograph) Capsule$/.test(c.type) && c.contains.length > 0;
// Se descartan las "colecciones" de una sola skin y los objetos sueltos
const isCollection = (c) =>
  c.contains.length > 1 && c.name !== 'Limited Edition Item' && c.contains.every((i) => /_weapon$/.test(i.rarity.id));

const RARITY = {
  rarity_common: 'consumer',
  rarity_uncommon: 'industrial',
  rarity_rare: 'milspec',
  rarity_mythical: 'restricted',
  rarity_legendary: 'classified',
  rarity_ancient: 'covert',
};
const rarityOf = (it) => RARITY[it.rarity.id.replace(/_(weapon|character)$/, '')] || 'milspec';

async function getJSON(name) {
  console.log('Descargando', name);
  const res = await fetch(`${BASE}/${name}.json`);
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${name}.json`);
  return res.json();
}

function parseDate(s) {
  if (!s) return null;
  const [y, m, d] = s.split(/[-/]/).map(Number);
  return `${y}-${String(m).padStart(2, '0')}-${String(d || 1).padStart(2, '0')}`;
}
const shortImage = (url) => (url?.startsWith(IMG) ? `~${url.slice(IMG.length)}` : url || null);

async function main() {
  const [crates, collections, skins, stickers, agents] = await Promise.all(
    ['crates', 'collections', 'skins', 'stickers', 'agents'].map(getJSON),
  );
  const skinInfo = new Map(skins.map((s) => [s.id, s]));
  const stickerInfo = new Map(stickers.map((s) => [s.id, s]));
  const items = {};
  // Números de arma y de acabado dentro del juego, para verlos en 3D y en CS2 (lib/inspect.js)
  const game = {};
  const skinNumbers = (info) => [info.weapon.weapon_id, ...(info.paint_index == null ? [] : [Number(info.paint_index)])];

  const addSkin = (it, rare) => {
    const info = skinInfo.get(it.id);
    const vanilla = it.paint_index == null; // cuchillo sin pintura
    if (info) game[it.id] = skinNumbers(info);
    items[it.id] = {
      name: it.name,
      rarity: rare ? 'gold' : rarityOf(it),
      image: shortImage(it.image),
      ...(it.phase && { phase: it.phase }),
      ...(!vanilla && { minFloat: info?.min_float ?? 0, maxFloat: info?.max_float ?? 1 }),
      ...((info ? info.stattrak : !/glove|wraps/i.test(it.name)) && { stattrak: true }),
    };
    return it.id;
  };
  const addSticker = (it) => {
    items[it.id] = {
      type: 'sticker',
      name: stickerInfo.get(it.id)?.market_hash_name || `Sticker | ${it.name}`,
      rarity: rarityOf(it),
      image: shortImage(it.image),
    };
    return it.id;
  };

  const addSouvenir = (it) => {
    const info = skinInfo.get(it.id);
    const id = `souvenir-${it.id}`;
    if (info) game[id] = skinNumbers(info);
    items[id] = {
      name: it.name,
      rarity: rarityOf(it),
      image: shortImage(it.image),
      minFloat: info?.min_float ?? 0,
      maxFloat: info?.max_float ?? 1,
      souvenir: true,
    };
    return id;
  };
  const addAgent = (it) => {
    game[it.id] = [Number(it.def_index)];
    items[it.id] = { type: 'agent', name: it.name, rarity: rarityOf(it), image: shortImage(it.image) };
    return it.id;
  };
  // No existen en el juego: los agentes se conseguían con misiones, y los souvenir salen de
  // un paquete por cada mapa y torneo. Aquí van todos juntos.
  const packages = crates.filter(isSouvenir);
  const specials = [
    {
      id: 'agents', kind: 'special', name: 'Caja de agentes', date: null,
      image: shortImage(agents.find((a) => rarityOf(a) === 'covert').image),
      items: agents.map(addAgent),
    },
    {
      id: 'souvenir', kind: 'special', name: 'Caja souvenir', date: null,
      image: shortImage(packages.at(-1).image),
      items: [...new Set(packages.flatMap((c) => c.contains.map(addSouvenir)))],
    },
  ];

  const boxes = [
    ...specials,
    ...crates.filter(isCase).map((c) => ({
      id: c.id,
      kind: 'case',
      name: c.name,
      date: parseDate(c.first_sale_date),
      image: shortImage(c.image),
      rareImage: shortImage(c.loot_list?.image),
      rareLabel: c.contains_rare.length ? (/glove/i.test(c.contains_rare[0].name) ? 'gloves' : 'knife') : null,
      items: c.contains.map((i) => addSkin(i, false)),
      rare: c.contains_rare.map((i) => addSkin(i, true)),
    })),
    ...collections.filter(isCollection).map((c) => ({
      id: c.id,
      kind: 'collection',
      name: c.name,
      date: parseDate(c.release_date),
      image: shortImage(c.image),
      items: c.contains.map((i) => addSkin(i, false)),
    })),
    ...crates.filter(isCapsule).map((c) => ({
      id: c.id,
      kind: 'capsule',
      name: c.name,
      date: parseDate(c.first_sale_date),
      image: shortImage(c.image),
      items: c.contains.map(addSticker),
    })),
  ].sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999'));

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ imageBase: IMG, items, game, boxes }));
  const count = (kind) => boxes.filter((b) => b.kind === kind).length;
  console.log(`OK: ${count('case')} cajas, ${count('collection')} colecciones, ${count('capsule')} cápsulas, ${count('special')} especiales, ${Object.keys(items).length} objetos → ${OUT}`);
}

main().catch((e) => {
  console.error('Error actualizando datos:', e.message);
  process.exit(1);
});
