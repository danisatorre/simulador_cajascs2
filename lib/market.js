// Mercado entre jugadores. La skin anunciada se queda retenida (hold: 'market') y la web se lleva
// una parte de la venta. El precio no puede alejarse mucho del real y hace falta un nivel mínimo:
// si no, serviría para juntar en una cuenta el saldo que se regala a otras.
const express = require('express');
const crypto = require('crypto');
const { getDb } = require('./db');
const { refreshPrices, withPrice } = require('./prices');
const { action } = require('./action');
const { currentUser } = require('./auth');
const { UserError } = require('./errors');
const { parseAmount, pickPriced, charge, credit, ensureRoom, centsOf, euros, withLock } = require('./economy');
const { levelOf } = require('./levels');
const { addPlays, asPlayer } = require('./feed');
const { notify, money } = require('./notices');
const { emit } = require('./events');

const FEE = 0.05;
// Límites, sobre el precio de mercado
const LOWEST = 0.8;
const HIGHEST = 1.3;
const MAX_LISTINGS = 30; // por jugador
const LEVEL = 10; // quien ya ha hecho prestigio no lo necesita
const PAGE = 60;

const KINDS = {
  skin: (it) => it.type === 'skin' && it.rarity !== 'gold' && !it.souvenir,
  gold: (it) => it.rarity === 'gold',
  gem: (it) => it.gem,
  souvenir: (it) => it.souvenir,
  agent: (it) => it.type === 'agent',
  sticker: (it) => it.type === 'sticker',
};
const SORTS = {
  new: (a, b) => b.at - a.at,
  cheap: (a, b) => a.cost - b.cost,
  expensive: (a, b) => b.cost - a.cost,
  deal: (a, b) => a.cost / (a.market || Infinity) - b.cost / (b.market || Infinity),
};
const limitsOf = (cents) => ({ min: Math.max(1, Math.ceil(cents * LOWEST)), max: Math.max(1, Math.floor(cents * HIGHEST)) });
function requireLevel(user) {
  if (levelOf(user.xp) < LEVEL && !user.prestige) throw new UserError(`Necesitas el nivel ${LEVEL} para usar el mercado`);
}

// Anuncio: { _id, sellerId, seller, uid, item, cents, at }
function view({ _id, sellerId, seller, item, cents, at }) {
  const { price: market, ...it } = withPrice(item);
  return { ...it, listing: _id, sellerId: String(sellerId), seller, cost: euros(cents), market, at };
}

const router = express.Router();

// Query: q, kind, sort (new, cheap, expensive o deal), from (cuántas saltar) y mine (1: las tuyas)
router.get('/', async (req, res, next) => {
  try {
    await refreshPrices();
    const { q, kind, sort, mine } = req.query;
    const user = mine ? await currentUser(req) : null;
    if (mine && !user) throw new UserError('Inicia sesión para continuar', 401);
    const from = Math.max(0, parseInt(req.query.from, 10) || 0);
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const { market } = await getDb();
    const rows = (await market.find(user ? { sellerId: user._id } : {}).toArray()).map(view)
      .filter((it) => !Object.hasOwn(KINDS, kind) || KINDS[kind](it))
      .filter((it) => {
        const text = `${it.stattrak ? 'stattrak ' : ''}${it.souvenir ? 'souvenir ' : ''}${it.name} ${it.wear || ''} ${it.phase || ''} ${it.seller}`.toLowerCase();
        return words.every((w) => text.includes(w));
      })
      .sort(SORTS[Object.hasOwn(SORTS, sort) ? sort : 'new']);
    res.json({ total: rows.length, items: rows.slice(from, from + PAGE), fee: FEE, lowest: LOWEST, highest: HIGHEST, level: LEVEL, max: MAX_LISTINGS });
  } catch (err) { next(err); }
});

// Body: { uid, price }
router.post('/sell', action(async (req) => {
  requireLevel(req.user);
  const cents = parseAmount(req.body?.price);
  const [item] = await pickPriced(req.user._id, [req.body.uid]);
  const { min, max } = limitsOf(centsOf(item));
  if (cents < min || cents > max) throw new UserError(`El precio debe estar entre ${money(min)} y ${money(max)}`);
  const { market, items } = await getDb();
  if (await market.countDocuments({ sellerId: req.user._id }) >= MAX_LISTINGS) throw new UserError(`Puedes tener como máximo ${MAX_LISTINGS} anuncios`);
  const { _id, userId, ...rest } = item;
  await items.updateOne({ _id }, { $set: { hold: 'market' } });
  await market.insertOne({ _id: crypto.randomBytes(8).toString('hex'), sellerId: userId, seller: req.user.username, uid: item.uid, item: rest, cents, at: Date.now() });
}));

const listingLock = (req, fn) => withLock(`market:${req.body?.id}`, fn);

// Body: { id, cost }, con el precio que se ha visto
router.post('/buy', action((req) => listingLock(req, async () => {
  requireLevel(req.user);
  const userId = req.user._id;
  const { market, items } = await getDb();
  const found = await market.findOne({ _id: String(req.body?.id) });
  if (!found) throw new UserError('Ese anuncio ya no está. Puede que alguien se te haya adelantado.');
  if (found.sellerId.equals(userId)) throw new UserError('No puedes comprar tu propia skin');
  if (found.cents !== Math.round(req.body.cost * 100)) throw new UserError('El precio ha cambiado. Recarga la página.');
  await ensureRoom(userId, 1);
  await charge(userId, found.cents);
  await market.deleteOne({ _id: found._id });
  // traded: no cuenta para los álbumes, o la misma colección daría premio en varias cuentas
  await items.updateOne({ userId: found.sellerId, uid: found.uid }, { $set: { userId, openedAt: Date.now(), traded: true }, $unset: { hold: '' } });
  const income = Math.floor(found.cents * (1 - FEE) + 1e-6);
  await credit(found.sellerId, income);
  await notify(found.sellerId, `🤝 ${req.user.username} ha comprado tu ${found.item.name}. Recibes ${money(income)}`, 0, {
    kind: 'market', text: `${req.user.username} ha comprado tu ${found.item.name} en el mercado. Recibes ${money(income)}.`,
  });
  const item = withPrice(found.item);
  addPlays(asPlayer(req.user), [{ game: 'Mercado', note: `de ${found.seller}`, item }]);
  await emit({ userId: found.sellerId, username: found.seller }, 'sale');
  return { item };
})));

// Body: { id }
router.post('/cancel', action((req) => listingLock(req, async () => {
  const { market, items } = await getDb();
  const mine = { _id: String(req.body?.id), sellerId: req.user._id };
  const found = await market.findOne(mine);
  if (!found) throw new UserError('Ese anuncio ya no está. Puede que se haya vendido.');
  await ensureRoom(req.user._id, 1);
  await market.deleteOne(mine);
  await items.updateOne({ userId: req.user._id, uid: found.uid }, { $unset: { hold: '' } });
}), { prices: false }));

module.exports = router;
