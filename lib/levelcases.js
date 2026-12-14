// Cajas gratis: la inicial, sin espera, y las de nivel, con un tiempo de espera y
// mejores cuanto más nivel. Su contenido se elige con los precios del momento para
// respetar el premio máximo.
const { boxes, items, wearsOf, STATTRAK_CHANCE } = require('./catalog');
const { priceOf } = require('./prices');
const { expectedValue, priceRange, gemPrize, perPrices } = require('./shop');

// Nivel → valor máximo (€) de lo que puede salir
const MAX_PRIZE = {
  5: 15, 10: 20, 20: 30, 30: 40, 40: 55, 50: 75, 60: 100, 70: 150,
  80: 200, 90: 300, 100: 400, 110: 550, 120: 750, 130: 1000, 140: 1500, 150: 2000,
};
// Cada grado: probabilidad, parte del premio máximo a la que llega y cuántas skins.
// De media, una caja da en torno al 4-5 % de su premio máximo.
const TIERS = [
  { chance: 50, part: 0.02, size: 5 },
  { chance: 28, part: 0.06, size: 5 },
  { chance: 14, part: 0.15, size: 4 },
  { chance: 6.5, part: 0.4, size: 4 },
  { chance: 1.5, part: 1, size: 3 },
];
// Caja inicial: se puede abrir sin parar, así que casi siempre da unos céntimos.
// maxPrice: lo máximo (€) que puede valer una skin de ese grado, con cualquier desgaste.
// En los grados con usual: true se eligen las que más veces salen a un precio de USUAL.
const STARTER_MAX = 5;
const USUAL = [0.03, 0.05];
const STARTER_TIERS = [
  { rarity: 'consumer', chance: 7, maxPrice: 0.3, size: 5, usual: true },
  { rarity: 'industrial', chance: 63, maxPrice: 0.3, size: 12, usual: true },
  { rarity: 'milspec', chance: 28.8, maxPrice: 0.5, size: 10, usual: true },
  { rarity: 'restricted', chance: 1, maxPrice: STARTER_MAX, size: 4 },
  { rarity: 'classified', chance: 0.2, maxPrice: STARTER_MAX, size: 2 },
];
// Probabilidad de que una skin salga a un precio de USUAL
function usualChance(item) {
  const [min, max] = USUAL;
  return (item.stattrak ? [[true, STATTRAK_CHANCE], [false, 1 - STATTRAK_CHANCE]] : [[false, 1]])
    .flatMap(([stattrak, p]) => wearsOf(item).map(({ wear, chance }) => {
      const { price } = priceOf({ ...item, stattrak, wearShort: wear?.short });
      return price >= min && price <= max ? p * chance : 0;
    }))
    .reduce((s, p) => s + p, 0);
}
const LOW = ['consumer', 'industrial', 'milspec', 'restricted', 'classified'];
const HIGH = ['milspec', 'restricted', 'classified', 'covert', 'gold'];
const HIGH_FROM = 200; // € de premio máximo: por debajo no hay encubiertas tan baratas

const freeBoxes = perPrices(() => {
  const byRarity = {};
  for (const item of items.values()) {
    const range = item.type === 'skin' && !item.souvenir && priceRange(item);
    if (range) (byRarity[item.rarity] ||= []).push({ item, max: gemPrize(item)?.max ?? range[1], value: expectedValue(item).value });
  }
  // Las de más valor medio que caben en el tope: así cada caja mejora a la anterior
  for (const list of Object.values(byRarity)) list.sort((a, b) => b.value - a.value);

  const fill = (wanted) => {
    const found = wanted.map(({ rarity, chance, maxPrice, size, usual }) => {
      let list = (byRarity[rarity] || []).filter((o) => o.max <= maxPrice);
      if (usual) list = list.map((o) => ({ ...o, usual: usualChance(o.item) })).sort((a, b) => b.usual - a.usual);
      return { rarity, chance, items: list.slice(0, size).map((o) => o.item) };
    }).filter((t) => t.items.length);
    const total = found.reduce((s, t) => s + t.chance, 0);
    const tiers = found.map((t) => ({ ...t, chance: t.chance / total }));
    return {
      tiers,
      items: tiers.filter((t) => t.rarity !== 'gold').flatMap((t) => t.items),
      rare: tiers.filter((t) => t.rarity === 'gold').flatMap((t) => t.items),
    };
  };

  const starter = boxes.get('starter');
  const { image } = starter;
  const levelBoxes = Object.entries(MAX_PRIZE).map(([key, maxPrize]) => {
    const level = Number(key);
    const rarities = maxPrize < HIGH_FROM ? LOW : HIGH;
    return {
      id: `nivel-${level}`, kind: 'level', level, maxPrize, name: `Caja de nivel ${level}`,
      date: null, rareLabel: null, image, rareImage: image,
      ...fill(TIERS.map(({ chance, part, size }, i) => ({ rarity: rarities[i], chance, maxPrice: maxPrize * part, size }))),
    };
  });
  return new Map([{ ...starter, maxPrize: STARTER_MAX, ...fill(STARTER_TIERS) }, ...levelBoxes].map((b) => [b.id, b]));
});

const getBox = (id) => freeBoxes().get(id) || boxes.get(id);

module.exports = { MAX_PRIZE, getBox };
