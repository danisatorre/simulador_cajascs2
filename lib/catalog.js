// Contenido de las cajas y sorteo de objetos
const crypto = require('crypto');
const data = require('../data/cases.json');
const starter = require('../data/starter-case.json');
const { PATTERNS, gemOf } = require('./bluegems');

const RARITIES = ['consumer', 'industrial', 'milspec', 'restricted', 'classified', 'covert', 'gold'];
// Probabilidades oficiales publicadas por Valve para las cajas (%)
const CASE_ODDS = { milspec: 79.92, restricted: 15.98, classified: 3.2, covert: 0.64, gold: 0.26 };
// En las demás cada grado es 5 veces más raro que el anterior
const FIFTHS = Object.fromEntries(RARITIES.map((r, i) => [r, 5 ** -i]));
const STATTRAK_CHANCE = 0.1;

const WEARS = [
  { min: 0, max: 0.07, name: 'Recién fabricado', short: 'FN' },
  { min: 0.07, max: 0.15, name: 'Casi nuevo', short: 'MW' },
  { min: 0.15, max: 0.38, name: 'Algo desgastado', short: 'FT' },
  { min: 0.38, max: 0.45, name: 'Bastante desgastado', short: 'WW' },
  { min: 0.45, max: 1.01, name: 'Deplorable', short: 'BS' },
];

const rand = () => crypto.randomInt(0, 2 ** 32) / 2 ** 32; // [0, 1)
const pick = (arr) => arr[crypto.randomInt(0, arr.length)];

const image = (s) => (s?.startsWith('~') ? data.imageBase + s.slice(1) : s || null);
const items = new Map(Object.entries(data.items).map(([id, it]) => [id, {
  id,
  type: 'skin',
  phase: null,
  minFloat: null,
  maxFloat: null,
  stattrak: false,
  souvenir: false,
  ...it,
  image: image(it.image),
}]));

// Agrupa los objetos por rareza y normaliza las probabilidades
// (no todas las cajas tienen todos los grados).
function buildTiers(box) {
  const odds = box.odds || (box.kind === 'case' ? CASE_ODDS : FIFTHS);
  const groups = {};
  for (const it of box.items) (groups[it.rarity] ||= []).push(it);
  if (box.rare.length) groups.gold = box.rare;
  const present = RARITIES.filter((r) => groups[r] && odds[r]);
  const total = present.reduce((s, r) => s + odds[r], 0);
  return present.map((r) => ({ rarity: r, chance: odds[r] / total, items: groups[r] }));
}

function buildBox(b) {
  const box = {
    date: null, rareLabel: null, ...b,
    image: image(b.image),
    rareImage: image(b.rareImage),
    items: b.items.map((id) => items.get(id)).filter(Boolean),
    rare: (b.rare || []).map((id) => items.get(id)),
  };
  box.tiers = buildTiers(box);
  return box;
}
const allBoxes = [{ ...starter, kind: 'starter' }, ...data.boxes].map(buildBox);
// Muchas colecciones son una caja sin cuchillos ni guantes. No se ofrecen, pero
// siguen en allBoxes porque los contratos de mejora salen de ellas.
const cases = allBoxes.filter((b) => b.kind === 'case');
const repeatsCase = (box) => box.kind === 'collection' && cases.some((c) => c.items.every((it) => box.items.includes(it)));
const boxes = new Map(allBoxes.filter((b) => !repeatsCase(b)).map((b) => [b.id, b]));

// Caja creada por un administrador, tal como está en la base de datos. No va en
// allBoxes, así que no cambia lo que dan los contratos.
function buildCustomBox({ _id, name, image: url, odds, items: ids, createdAt }) {
  const known = ids.filter((id) => items.has(id)); // update-data puede haber quitado alguna
  const isRare = (id) => items.get(id).rarity === 'gold';
  return buildBox({
    id: _id, kind: 'custom', name, image: url, odds,
    date: createdAt.toISOString().slice(0, 10),
    items: known.filter((id) => !isRare(id)),
    rare: known.filter(isRare),
  });
}
function addCustomBox(box) {
  if (box.items.length) boxes.set(box.id, box);
}
const removeCustomBox = (id) => boxes.delete(id);

// Desgastes posibles de una skin y probabilidad de cada uno
function wearsOf(item) {
  if (item.minFloat == null) return [{ wear: null, chance: 1 }];
  const range = item.maxFloat - item.minFloat;
  return WEARS
    .map((wear) => ({ wear, chance: (Math.min(wear.max, item.maxFloat) - Math.max(wear.min, item.minFloat)) / range }))
    .filter((w) => w.chance > 0);
}

// Patrón al azar; con plain, uno que no sea blue gem
function randomPattern(item, plain) {
  const pattern = crypto.randomInt(0, PATTERNS);
  return plain && gemOf({ ...item, pattern }) ? randomPattern(item, plain) : pattern;
}
// Crea un objeto de inventario concreto
function createItem(item, { float = null, stattrak = false, plain = false, source }) {
  const wear = float == null ? null : WEARS.find((w) => float < w.max);
  return {
    uid: crypto.randomUUID(),
    caseId: source.id || null,
    caseName: source.name,
    ...item,
    stattrak,
    float: float == null ? null : Number(float.toFixed(9)),
    wear: wear ? wear.name : null,
    wearShort: wear ? wear.short : null,
    pattern: item.type === 'skin' ? randomPattern(item, plain) : null,
    openedAt: Date.now(),
  };
}
const randomFloat = (min, max) => min + rand() * (max - min);

function roll(box) {
  let r = rand();
  let tier = box.tiers[box.tiers.length - 1];
  for (const t of box.tiers) {
    if (r < t.chance) { tier = t; break; }
    r -= t.chance;
  }
  const item = pick(tier.items);
  return createItem(item, {
    float: item.minFloat == null ? null : randomFloat(item.minFloat, item.maxFloat),
    stattrak: item.stattrak && rand() < STATTRAK_CHANCE,
    source: box,
  });
}

module.exports = { RARITIES, STATTRAK_CHANCE, WEARS, items, allBoxes, boxes, buildCustomBox, addCustomBox, removeCustomBox, wearsOf, createItem, randomFloat, roll, rand, pick };
