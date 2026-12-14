// Salón de la fama: las skins más caras que han salido en la web, aunque ya se hayan vendido
const express = require('express');
const { getDb } = require('./db');
const { on } = require('./events');
const { refreshPrices, withPrice } = require('./prices');

const SIZE = 50;
const MIN = 10; // €

const KEEP = ['id', 'type', 'name', 'image', 'rarity', 'phase', 'stattrak', 'souvenir', 'float', 'wear', 'wearShort', 'pattern', 'price', 'priceEstimated', 'gem', 'caseName'];
const entry = ({ userId, username }, item, at) => ({
  userId, username, at, price: item.price, item: Object.fromEntries(KEEP.filter((k) => item[k] !== undefined).map((k) => [k, item[k]])),
});

// La primera vez se llena con lo que hay en los inventarios y salió de una caja
let filled;
async function fill() {
  const { hall, items, users } = await getDb();
  if (await hall.findOne()) return;
  await refreshPrices();
  let best = [];
  for await (const { _id, userId, hold, ...it } of items.find({ caseId: { $ne: null }, hold: { $not: /^battle:/ } })) {
    const item = withPrice(it);
    if (!(item.price >= MIN) || (best.length >= SIZE && item.price <= best.at(-1).item.price)) continue;
    best.push({ userId, item });
    best = best.sort((a, b) => b.item.price - a.item.price).slice(0, SIZE);
  }
  const owners = await users.find({ _id: { $in: best.map((b) => b.userId) } }).project({ username: 1 }).toArray();
  const names = new Map(owners.map((u) => [String(u._id), u.username]));
  const docs = best.filter((b) => names.has(String(b.userId)))
    .map((b) => entry({ userId: b.userId, username: names.get(String(b.userId)) }, b.item, b.item.openedAt));
  if (docs.length) await hall.insertMany(docs);
}
const ready = () => (filled ||= fill().catch((err) => { filled = null; throw err; }));

on(async (e) => {
  const won = (e.type === 'open' ? e.items : e.type === 'contract' ? [e.item] : []).filter((it) => it.price >= MIN);
  if (!won.length) return;
  await ready();
  const { hall } = await getDb();
  // delay: hasta que pare la ruleta no se enseña
  await hall.insertMany(won.map((it) => entry(e, it, Date.now() + e.delay)));
  const rest = await hall.find().sort({ price: -1, at: 1 }).skip(SIZE).project({ _id: 1 }).toArray();
  if (rest.length) await hall.deleteMany({ _id: { $in: rest.map((h) => h._id) } });
});

const router = express.Router();
router.get('/', async (req, res, next) => {
  try {
    await ready();
    const { hall } = await getDb();
    const rows = await hall.find({ at: { $lte: Date.now() } }).sort({ price: -1, at: 1 }).limit(SIZE).toArray();
    res.json(rows.map(({ userId, username, at, item }) => ({ userId: String(userId), username, at, item })));
  } catch (err) { next(err); }
});

module.exports = router;
