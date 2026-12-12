const express = require('express');
const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { getDb } = require('./lib/db');
const auth = require('./lib/auth');
const { withPrices, pricesUpdatedAt } = require('./lib/prices');

const PORT = process.env.PORT || 3000;
const cases = require('./data/cases.json');
const byId = new Map(cases.map((c) => [c.id, c]));

// Probabilidades oficiales publicadas por Valve (%)
const ODDS = {
  milspec: 79.92,
  restricted: 15.98,
  classified: 3.2,
  covert: 0.64,
  gold: 0.26,
};
const KEY_PRICE = 2.49; // € por llave
const MAX_INVENTORY = 1500; // objetos por cuenta; al superarlo se borran los más antiguos

const WEARS = [
  { max: 0.07, name: 'Recién fabricado', short: 'FN' },
  { max: 0.15, name: 'Casi nuevo', short: 'MW' },
  { max: 0.38, name: 'Algo desgastado', short: 'FT' },
  { max: 0.45, name: 'Bastante desgastado', short: 'WW' },
  { max: 1.01, name: 'Deplorable', short: 'BS' },
];

const rand = () => crypto.randomInt(0, 2 ** 32) / 2 ** 32; // [0, 1)
const pick = (arr) => arr[crypto.randomInt(0, arr.length)];

// Agrupa los objetos de una caja por rareza y normaliza las probabilidades
// (algunas cajas antiguas no tienen todos los grados).
function tiersFor(box) {
  const groups = {};
  for (const it of box.items) (groups[it.rarity] ||= []).push(it);
  if (box.rare.length) groups.gold = box.rare;
  const present = Object.keys(ODDS).filter((r) => groups[r]?.length);
  const total = present.reduce((s, r) => s + ODDS[r], 0);
  return present.map((r) => ({ rarity: r, chance: (ODDS[r] / total) * 100, items: groups[r] }));
}

function roll(box) {
  const tiers = tiersFor(box);
  let r = rand() * 100;
  let tier = tiers[tiers.length - 1];
  for (const t of tiers) {
    if (r < t.chance) { tier = t; break; }
    r -= t.chance;
  }
  const item = pick(tier.items);

  let float = null, wear = null;
  if (item.minFloat != null) {
    float = item.minFloat + rand() * (item.maxFloat - item.minFloat);
    wear = WEARS.find((w) => float < w.max);
  }
  return {
    uid: crypto.randomUUID(),
    caseId: box.id,
    caseName: box.name,
    ...item,
    stattrak: item.stattrak && rand() < 0.1,
    float: float != null ? Number(float.toFixed(9)) : null,
    wear: wear ? wear.name : null,
    wearShort: wear ? wear.short : null,
    pattern: crypto.randomInt(0, 1001),
    openedAt: Date.now(),
  };
}

const app = express();
// Respeta X-Forwarded-* solo si viene de un proxy en la misma máquina o red privada
app.set('trust proxy', 'loopback, uniquelocal');
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

app.use('/api/auth', auth.router);

app.get('/api/cases', (req, res) => {
  res.json(cases.map(({ id, name, date, image, items, rare, rareLabel }) => ({
    id, name, date, image, rareLabel,
    count: items.length,
    rareCount: rare.length,
  })));
});

app.get('/api/cases/:id', (req, res) => {
  const box = byId.get(req.params.id);
  if (!box) return res.status(404).json({ error: 'Caja no encontrada' });
  res.json({
    ...box,
    keyPrice: KEY_PRICE,
    odds: tiersFor(box).map(({ rarity, chance }) => ({ rarity, chance })),
  });
});

app.post('/api/cases/:id/open', auth.requireUser, async (req, res, next) => {
  try {
    const box = byId.get(req.params.id);
    if (!box) return res.status(404).json({ error: 'Caja no encontrada' });
    const count = Math.min(Math.max(parseInt(req.body?.count, 10) || 1, 1), 10);
    const results = Array.from({ length: count }, () => roll(box));
    const cost = count * KEY_PRICE;
    const userId = req.user._id;

    const { users, items } = await getDb();
    await items.insertMany(results.map((it) => ({ userId, ...it })));
    const user = await users.findOneAndUpdate(
      { _id: userId },
      { $inc: { 'stats.opened': count, 'stats.spent': cost } },
      { returnDocument: 'after' },
    );
    const [oldest] = await items.find({ userId }).sort({ _id: -1 }).skip(MAX_INVENTORY - 1).limit(1).toArray();
    if (oldest) await items.deleteMany({ userId, _id: { $lt: oldest._id } });

    res.json({
      results: await withPrices(results),
      cost,
      stats: user.stats,
      inventoryCount: await items.countDocuments({ userId }),
    });
  } catch (err) { next(err); }
});

app.get('/api/inventory', auth.requireUser, async (req, res, next) => {
  try {
    const { items } = await getDb();
    const rows = await items.find({ userId: req.user._id }, { projection: { _id: 0, userId: 0 } }).sort({ _id: -1 }).toArray();
    res.json({ items: await withPrices(rows), stats: req.user.stats, pricesUpdatedAt: pricesUpdatedAt() });
  } catch (err) { next(err); }
});

app.delete('/api/inventory', auth.requireUser, async (req, res, next) => {
  try {
    const { users, items } = await getDb();
    await items.deleteMany({ userId: req.user._id });
    await users.updateOne({ _id: req.user._id }, { $set: { stats: { opened: 0, spent: 0 } } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// SPA: cualquier otra ruta devuelve index.html
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Petición no válida' });
  console.error(err);
  if (err.dbUnavailable || err.name === 'MongoServerSelectionError' || err.name === 'MongoNetworkError') {
    return res.status(503).json({ error: 'La base de datos no está disponible. Inténtalo de nuevo en un momento.' });
  }
  res.status(500).json({ error: 'Error interno del servidor' });
});

app.listen(PORT, () => {
  console.log(`Simulador de cajas CS2 → http://localhost:${PORT}  (${cases.length} cajas cargadas)`);
});

getDb()
  .then(() => console.log('Conectado a MongoDB'))
  .catch((err) => console.error('MongoDB no disponible (¿has ejecutado "docker compose up -d"?):', err.message));
