// Álbumes: un premio único por tener a la vez todas las skins de una colección del juego, en
// cualquier desgaste. Las compradas no cuentan: si no, bastaría con comprarlas,
// cobrar y venderlas.
const express = require('express');
const { getDb } = require('./db');
const { allBoxes } = require('./catalog');
const { priceRange, perPrices } = require('./shop');
const { refreshPrices } = require('./prices');
const { action } = require('./action');
const { requireUser } = require('./auth');
const { UserError } = require('./errors');
const { emit } = require('./events');

const PART = 0.1; // del valor de la colección en su desgaste más barato
const MIN = 500; // céntimos
const MAX = 50000;

const albums = allBoxes.filter((b) => b.kind === 'collection');
const rewards = perPrices(() => new Map(albums.map((a) => {
  const value = a.items.reduce((s, it) => s + (priceRange(it)?.[0] ?? 0), 0);
  return [a.id, Math.min(MAX, Math.max(MIN, Math.round(value * 100 * PART)))];
})));

// Las retenidas por una batalla que aún se está viendo no cuentan: delatarían quién gana
async function ownedBy(userId) {
  const { items } = await getDb();
  return new Set(await items.distinct('id', { userId, bought: null, traded: null, hold: { $not: /^battle:/ } }));
}
const brief = (album, owned, user) => ({
  id: album.id,
  name: album.name,
  image: album.image,
  total: album.items.length,
  have: album.items.filter((it) => owned.has(it.id)).length,
  reward: rewards().get(album.id) / 100,
  claimed: Boolean(user.albums?.includes(album.id)),
});
function find(id) {
  const album = albums.find((a) => a.id === id);
  if (!album) throw new UserError('Esa colección no existe', 404);
  return album;
}

const router = express.Router();

router.get('/', requireUser, async (req, res, next) => {
  try {
    await refreshPrices();
    const owned = await ownedBy(req.user._id);
    res.json(albums.map((a) => brief(a, owned, req.user)));
  } catch (err) { next(err); }
});
router.get('/:id', requireUser, async (req, res, next) => {
  try {
    await refreshPrices();
    const album = find(req.params.id);
    const owned = await ownedBy(req.user._id);
    res.json({ ...brief(album, owned, req.user), items: album.items.map((it) => ({ ...it, range: priceRange(it), have: owned.has(it.id) })) });
  } catch (err) { next(err); }
});
router.post('/:id/claim', action(async (req) => {
  const album = find(req.params.id);
  const { have, total, reward } = brief(album, await ownedBy(req.user._id), req.user);
  if (have < total) throw new UserError(`Te faltan ${total - have} skins de esta colección`);
  const { users } = await getDb();
  const { matchedCount } = await users.updateOne(
    { _id: req.user._id, albums: { $ne: album.id } },
    { $push: { albums: album.id }, $inc: { balance: Math.round(reward * 100) } },
  );
  if (!matchedCount) throw new UserError('Ya has cobrado el premio de esta colección');
  await emit(req.user, 'album');
  return { amount: reward };
}));

module.exports = router;
