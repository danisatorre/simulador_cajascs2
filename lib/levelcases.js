// Cajas de nivel: gratis, con un tiempo de espera y mejores cuanto más nivel.
// Su contenido se elige con los precios del momento para respetar el premio máximo.
const { boxes, items } = require('./catalog');
const { expectedValue, priceRange, perPrices } = require('./shop');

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
const LOW = ['consumer', 'industrial', 'milspec', 'restricted', 'classified'];
const HIGH = ['milspec', 'restricted', 'classified', 'covert', 'gold'];
const HIGH_FROM = 200; // € de premio máximo: por debajo no hay encubiertas tan baratas

const levelBoxes = perPrices(() => {
  const byRarity = {};
  for (const item of items.values()) {
    const range = item.type === 'skin' && priceRange(item);
    if (range) (byRarity[item.rarity] ||= []).push({ item, max: range[1], value: expectedValue(item).value });
  }
  // Las de más valor medio que caben en el tope: así cada caja mejora a la anterior
  for (const list of Object.values(byRarity)) list.sort((a, b) => b.value - a.value);

  return new Map(Object.entries(MAX_PRIZE).map(([key, maxPrize]) => {
    const level = Number(key);
    const rarities = maxPrize < HIGH_FROM ? LOW : HIGH;
    const found = TIERS.map(({ chance, part, size }, i) => ({
      rarity: rarities[i],
      chance,
      items: (byRarity[rarities[i]] || []).filter((o) => o.max <= maxPrize * part).slice(0, size).map((o) => o.item),
    })).filter((t) => t.items.length);
    const total = found.reduce((s, t) => s + t.chance, 0);
    const tiers = found.map((t) => ({ ...t, chance: t.chance / total }));
    const { image } = boxes.get('starter');
    return [`nivel-${level}`, {
      id: `nivel-${level}`, kind: 'level', level, maxPrize, name: `Caja de nivel ${level}`,
      date: null, rareLabel: null, image, rareImage: image, tiers,
      items: tiers.filter((t) => t.rarity !== 'gold').flatMap((t) => t.items),
      rare: tiers.filter((t) => t.rarity === 'gold').flatMap((t) => t.items),
    }];
  }));
});

const getBox = (id) => boxes.get(id) || levelBoxes().get(id);

module.exports = { MAX_PRIZE, getBox };
