// Contratos de mejora con las reglas del juego:
// - 10 skins del mismo grado → 1 del grado superior, de una de sus colecciones.
// - 5 encubiertas → 1 cuchillo o guantes de una de sus cajas.
// - Todas StatTrak™ o ninguna; el resultado sale igual.
// No valen las compradas en la tienda (ver store.js).
const express = require('express');
const { RARITIES, WEARS, allBoxes, createItem, rand } = require('../catalog');
const { priceOf, withPrice } = require('../prices');
const { action } = require('../action');
const { UserError } = require('../errors');
const { pickItems, removeItems, addItems, sumCents, euros } = require('../economy');
const { addPlays, asPlayer } = require('../feed');
const { emit } = require('../events');

// Skin → objetos del grado superior que puede dar
const upgrades = new Map();
for (const box of allBoxes) {
  if (box.kind === 'collection') {
    for (const it of box.items) {
      if (it.rarity === 'covert') continue;
      const next = RARITIES[RARITIES.indexOf(it.rarity) + 1];
      upgrades.set(it.id, box.items.filter((o) => o.rarity === next));
    }
  }
  if (box.kind === 'case') {
    for (const it of box.items) if (it.rarity === 'covert') upgrades.set(it.id, box.rare);
  }
}
const outcomesFor = (it) => {
  const list = upgrades.get(it.id) || [];
  return it.stattrak ? list.filter((o) => o.stattrak) : list; // no hay guantes StatTrak™
};
// Objetos necesarios para un contrato con esta skin, o 0 si no se admite
const contractSize = (it) => (!it.bought && outcomesFor(it).length ? (it.rarity === 'covert' ? 5 : 10) : 0);

function evaluate(inputs) {
  const [first] = inputs;
  if (inputs.some((it) => !contractSize(it))) throw new UserError('Alguna de las skins no sirve para contratos');
  if (inputs.some((it) => it.rarity !== first.rarity)) throw new UserError('Todas las skins deben ser del mismo grado');
  if (inputs.some((it) => it.stattrak !== first.stattrak)) throw new UserError('No se pueden mezclar skins StatTrak™ y normales');

  // Cada skin aporta una papeleta por cada resultado posible de su colección
  const tickets = new Map();
  for (const it of inputs) for (const o of outcomesFor(it)) tickets.set(o, (tickets.get(o) || 0) + 1);
  const total = [...tickets.values()].reduce((s, n) => s + n, 0);

  // Desgaste medio, relativo al rango de cada skin, aplicado al rango del resultado
  const wearLevel = inputs.reduce((s, it) => s + (it.float - it.minFloat) / (it.maxFloat - it.minFloat), 0) / inputs.length;
  return [...tickets].map(([item, n]) => {
    const float = item.minFloat == null ? null : item.minFloat + wearLevel * (item.maxFloat - item.minFloat);
    const wear = float == null ? null : WEARS.find((w) => float < w.max);
    const result = { ...item, stattrak: first.stattrak, float, wear: wear?.name ?? null, wearShort: wear?.short ?? null };
    return { item, chance: n / total, result: { ...result, ...priceOf(result) } };
  });
}

async function read(req) {
  const inputs = await pickItems(req.user._id, req.body?.uids, { max: 10 });
  const outcomes = evaluate(inputs);
  const size = contractSize(inputs[0]);
  if (inputs.length > size) throw new UserError(`Este contrato lleva ${size} skins`);
  return { inputs, outcomes, size };
}

const router = express.Router();

router.post('/preview', action(async (req) => {
  const { inputs, outcomes } = await read(req);
  return {
    cost: euros(sumCents(inputs)),
    average: outcomes.reduce((s, o) => s + o.chance * (o.result.price ?? 0), 0),
    outcomes: outcomes.map((o) => ({ ...o.result, chance: o.chance })).sort((a, b) => (b.price ?? 0) - (a.price ?? 0)),
  };
}));

router.post('/', action(async (req) => {
  const { inputs, outcomes, size } = await read(req);
  if (inputs.length !== size) throw new UserError(`Este contrato necesita ${size} skins`);
  let r = rand();
  const won = outcomes.find((o) => (r -= o.chance) < 0) || outcomes[outcomes.length - 1];
  const prize = createItem(won.item, { stattrak: won.result.stattrak, float: won.result.float, source: { name: 'Contrato de mejora' } });
  await removeItems(inputs);
  await addItems(req.user._id, [prize]);
  const result = withPrice(prize);
  addPlays(asPlayer(req.user), [{ game: 'Contrato', item: result }]);
  await emit(req.user, 'contract', { item: result });
  return { prize: result };
}));

module.exports = { router, contractSize };
