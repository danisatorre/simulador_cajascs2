// Tienda: skins concretas a precio de mercado más una comisión. Las compradas no sirven
// para contratos de mejora: como algunos dan beneficio, se podría ganar dinero sin límite.
const express = require('express');
const { refreshPrices, withPrice } = require('./prices');
const { searchVariants, findVariant, makeVariant } = require('./shop');
const { action } = require('./action');
const { UserError } = require('./errors');
const { charge, addItems, ensureRoom, centsOf, euros } = require('./economy');

const FEE = 0.05; // sin ella se ganaría dinero comprando las que han bajado de golpe
const PAGE = 60;

const KINDS = {
  skin: (v) => v.type === 'skin' && v.rarity !== 'gold' && !v.souvenir,
  gold: (v) => v.rarity === 'gold',
  souvenir: (v) => v.souvenir,
  agent: (v) => v.type === 'agent',
  sticker: (v) => v.type === 'sticker',
};
const costOf = (variant) => Math.ceil(centsOf(variant) * (1 + FEE));

const router = express.Router();

// Query: q, kind, sort (cheap o expensive), from (cuántas saltar)
router.get('/', async (req, res, next) => {
  try {
    await refreshPrices();
    const { q, kind, sort } = req.query;
    const from = Math.max(0, parseInt(req.query.from, 10) || 0);
    const fits = Object.hasOwn(KINDS, kind) ? KINDS[kind] : () => true;
    const rows = searchVariants(q).filter(fits);
    if (sort !== 'cheap') rows.reverse(); // vienen de más barata a más cara
    res.json({
      total: rows.length,
      fee: FEE,
      items: rows.slice(from, from + PAGE).map((v) => ({ ...v, cost: euros(costOf(v)) })),
    });
  } catch (err) { next(err); }
});

// Body: { id, stattrak, wearShort, cost }, con el precio que se ha visto
router.post('/buy', action(async (req) => {
  const goal = findVariant(req.body);
  if (!goal) throw new UserError('Esa skin ya no está a la venta');
  const cents = costOf(goal);
  if (cents !== Math.round(req.body.cost * 100)) throw new UserError('El precio ha cambiado. Vuelve a buscarla.');
  await ensureRoom(req.user._id, 1);
  const item = { ...makeVariant(goal, { name: 'Tienda' }), bought: true };
  await charge(req.user._id, cents);
  await addItems(req.user._id, [item]);
  return { item: withPrice(item) };
}));

module.exports = router;
