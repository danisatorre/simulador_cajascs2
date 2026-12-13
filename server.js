const express = require('express');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { getDb } = require('./lib/db');
const auth = require('./lib/auth');
const live = require('./lib/live');
const { UserError } = require('./lib/errors');
const { boxes, roll } = require('./lib/catalog');
const { refreshPrices, withPrice, pricesUpdatedAt } = require('./lib/prices');
const { boxCost, priceRange } = require('./lib/shop');
const { action } = require('./lib/action');
const economy = require('./lib/economy');
const { account, sendAvatar } = require('./lib/account');
const levels = require('./lib/levels');
const { players, collection } = require('./lib/players');
const contract = require('./lib/games/contract');

const PORT = process.env.PORT || 3000;

const app = express();
// Respeta X-Forwarded-* solo si viene de un proxy en la misma máquina o red privada
app.set('trust proxy', 'loopback, uniquelocal');
app.use(express.json());
// maxAge 0: el navegador pregunta siempre si hay versión nueva (304 si no la hay)
app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0 }));

app.use('/api/auth', auth.router);
app.get('/api/live/:topic', live.handler);
app.use('/api/account', account);
app.get('/api/avatars/:id', sendAvatar);
app.use('/api/players', players);
app.use('/api/collection', collection);
app.use('/api/upgrader', require('./lib/games/upgrader'));
app.use('/api/contract', contract.router);
app.use('/api/roulette', require('./lib/games/roulette'));
app.use('/api/crash', require('./lib/games/crash'));
app.use('/api/jackpot', require('./lib/games/jackpot'));
app.use('/api/gallina', require('./lib/games/gallina'));
app.use('/api/hilo', require('./lib/games/hilo'));
app.use('/api/battles', require('./lib/games/battles'));

// Precio en euros; null si no hay precios de mercado suficientes para calcularlo
function boxPrice(box) {
  const cents = boxCost(box);
  return cents == null ? null : economy.euros(cents);
}
function findBox(id) {
  const box = boxes.get(id);
  if (!box) throw new UserError('Caja no encontrada', 404);
  return box;
}

app.get('/api/cases', async (req, res, next) => {
  try {
    await refreshPrices();
    res.json([...boxes.values()].map((box) => ({
      id: box.id,
      kind: box.kind,
      name: box.name,
      date: box.date,
      image: box.image,
      rareLabel: box.rareLabel,
      count: box.items.length,
      price: boxPrice(box),
    })));
  } catch (err) { next(err); }
});

app.get('/api/cases/:id', async (req, res, next) => {
  try {
    const box = findBox(req.params.id);
    await refreshPrices();
    const { tiers, odds, ...info } = box;
    const withRange = (it) => ({ ...it, range: priceRange(it) });
    res.json({
      ...info,
      items: box.items.map(withRange),
      rare: box.rare.map(withRange),
      price: boxPrice(box),
      odds: tiers.map(({ rarity, chance }) => ({ rarity, chance: chance * 100 })),
    });
  } catch (err) { next(err); }
});

app.post('/api/cases/:id/open', action(async (req) => {
  const box = findBox(req.params.id);
  const count = Math.min(Math.max(parseInt(req.body?.count, 10) || 1, 1), 10);
  const cents = boxCost(box);
  if (cents == null) throw new UserError('Esta caja no se puede abrir: faltan precios de mercado de su contenido');
  const userId = req.user._id;
  await economy.ensureRoom(userId, count);
  if (box.kind === 'starter') await economy.useFree(userId, count);
  else await economy.charge(userId, cents * count, { opened: count, spent: true });
  const results = Array.from({ length: count }, () => roll(box));
  await economy.addItems(userId, results);
  await levels.addXp(userId, box.kind === 'starter' ? levels.FREE_XP * count : cents * count);
  return { results: results.map(withPrice), price: economy.euros(cents) };
}));

app.get('/api/inventory', auth.requireUser, async (req, res, next) => {
  try {
    await refreshPrices();
    const items = await economy.listItems(req.user._id);
    res.json({
      items: items.map(({ _id, userId, ...it }) => ({ ...withPrice(it), contractSize: contract.contractSize(it) })),
      pricesUpdatedAt: pricesUpdatedAt(),
    });
  } catch (err) { next(err); }
});

// Vende skins a su precio actual. Body: { uids } o { all: true }
app.post('/api/inventory/sell', action(async (req) => {
  const userId = req.user._id;
  const chosen = req.body?.all === true
    ? (await economy.listItems(userId)).filter(economy.centsOf)
    : await economy.pickPriced(userId, req.body?.uids, { max: 1500 });
  const cents = economy.sumCents(chosen);
  await economy.removeItems(chosen);
  await economy.credit(userId, cents);
  return { sold: chosen.length, total: economy.euros(cents) };
}));

// Saldo que dan los niveles
app.post('/api/level/claim', action((req) => levels.claimLevels(req.user._id), { prices: false }));
app.post('/api/level/daily', action((req) => levels.claimDaily(req.user._id), { prices: false }));

// Pone a cero las estadísticas; el saldo, las skins y el nivel no cambian
app.post('/api/stats/reset', action((req) => economy.resetStats(req.user._id), { prices: false }));

// SPA: cualquier otra ruta devuelve index.html
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof UserError) return res.status(err.status).json({ error: err.message });
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Petición no válida' });
  console.error(err);
  if (err.dbUnavailable || err.name === 'MongoServerSelectionError' || err.name === 'MongoNetworkError') {
    return res.status(503).json({ error: 'La base de datos no está disponible. Inténtalo de nuevo en un momento.' });
  }
  res.status(500).json({ error: 'Error interno del servidor' });
});

app.listen(PORT, () => {
  console.log(`Simulador de cajas CS2 → http://localhost:${PORT}  (${boxes.size} cajas cargadas)`);
});

getDb()
  .then(() => console.log('Conectado a MongoDB'))
  .catch((err) => console.error('MongoDB no disponible (¿has ejecutado "docker compose up -d"?):', err.message));
// Comprueba cada 10 minutos si toca la descarga diaria de precios, aunque no haya visitas
refreshPrices();
setInterval(refreshPrices, 10 * 60 * 1000);
