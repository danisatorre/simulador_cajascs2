const express = require('express');
const { items, WEARS, createItem, randomFloat, rand } = require('../catalog');
const { refreshPrices, withPrice } = require('../prices');
const { variants } = require('../shop');
const { action } = require('../action');
const { UserError } = require('../errors');
const { pickPriced, removeItems, addItems, sumCents, centsOf, euros } = require('../economy');
const { addXp } = require('../levels');
const { addPlays, asPlayer } = require('../feed');

const RETURN = 0.95; // valor medio devuelto
const MAX_CHANCE = 0.9;
const MIN_CHANCE = 0.001;
const PAGE = 60;
const SPIN = 5500; // giro de la flecha en el navegador

const router = express.Router();

// Objetivos posibles para un valor apostado, del más barato al más caro
router.get('/targets', async (req, res, next) => {
  try {
    await refreshPrices();
    const value = Number(req.query.value) || 0;
    const factor = Number(req.query.factor) || 0;
    const words = String(req.query.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const min = Math.max((value * RETURN) / MAX_CHANCE, value * factor);
    const max = value ? (value * RETURN) / MIN_CHANCE : Infinity;
    const rows = variants().filter((v) => {
      if (v.price < min || v.price > max) return false;
      const text = `${v.stattrak ? 'stattrak ' : ''}${v.name} ${v.wear || ''} ${v.phase || ''}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    res.json({ total: rows.length, items: rows.slice(0, PAGE), return: RETURN });
  } catch (err) { next(err); }
});

router.post('/', action(async (req) => {
  const { uids, target, offset } = req.body || {};
  const item = items.get(target?.id);
  const wear = WEARS.find((w) => w.short === target?.wearShort);
  const goal = item && variants().find((v) => v.id === item.id && v.stattrak === Boolean(target.stattrak) && v.wearShort === (wear?.short ?? null));
  if (!goal) throw new UserError('Esa skin ya no está disponible como objetivo. Elige otra.');
  if (typeof offset !== 'number' || !(offset >= 0 && offset < 1)) throw new UserError('Zona no válida');

  const staked = await pickPriced(req.user._id, uids, { max: Infinity });
  const chance = (sumCents(staked) / centsOf(goal)) * RETURN;
  // Margen mínimo por el redondeo a céntimos
  if (chance > MAX_CHANCE + 0.01) throw new UserError('Elige un objetivo más caro');
  if (chance < MIN_CHANCE) throw new UserError('El objetivo es demasiado caro para lo que apuestas');

  // La flecha cae en un punto al azar; mover la zona no cambia la probabilidad
  const landing = rand();
  const win = (landing - offset + 1) % 1 < chance;
  await removeItems(staked);
  await addXp(req.user._id, sumCents(staked));
  let prize = null;
  if (win) {
    prize = createItem(item, {
      stattrak: goal.stattrak,
      float: wear ? randomFloat(Math.max(wear.min, item.minFloat), Math.min(wear.max, item.maxFloat)) : null,
      source: { name: 'Upgrader' },
    });
    await addItems(req.user._id, [prize]);
  }
  const won = prize && withPrice(prize);
  addPlays(asPlayer(req.user), [win ? { game: 'Upgrader', item: won, win } : { game: 'Upgrader', amount: -euros(sumCents(staked)), win }], SPIN);
  return { win, landing, chance, prize: won };
}));

module.exports = router;
