const express = require('express');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { getDb } = require('./lib/db');
const auth = require('./lib/auth');
const live = require('./lib/live');
const { UserError } = require('./lib/errors');
const { boxes, roll } = require('./lib/catalog');
const { refreshPrices, withPrice, pricesUpdatedAt } = require('./lib/prices');
const { boxCost, priceRange, gemPrize } = require('./lib/shop');
const { getBox } = require('./lib/levelcases');
const { action } = require('./lib/action');
const economy = require('./lib/economy');
const { account, sendAvatar } = require('./lib/account');
const levels = require('./lib/levels');
const { players, collection } = require('./lib/players');
const contract = require('./lib/games/contract');
const { addPlays, asPlayer } = require('./lib/feed');
const { emit } = require('./lib/events');
const { webPage, battlePage, clanPage } = require('./lib/share');

const PORT = process.env.PORT || 3000;
// Lo que tarda en parar la ruleta de una caja, y cada una de las siguientes (public/app.js)
const OPENING = 5600;
const OPENING_STEP = 280;

const app = express();
// Respeta X-Forwarded-* solo si viene de un proxy en la misma máquina o red privada
app.set('trust proxy', 'loopback, uniquelocal');
app.use(express.json({ limit: '1mb' })); // en el upgrader se puede apostar el inventario entero
// maxAge 0: el navegador pregunta siempre si hay versión nueva (304 si no la hay)
// index: false porque a index.html hay que ponerle la tarjeta para compartir (lib/share.js)
app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0, index: false }));

app.use('/api/auth', auth.router);
app.get('/api/live/:topic', live.handler);
app.use('/api/account', account);
app.get('/api/avatars/:id', sendAvatar);
app.use('/api/case-images', require('./lib/caseart').router); // imágenes de cajas hechas por la IA
app.use('/api/players', players);
app.use('/api/chat', require('./lib/chat').router);
app.use('/api/ai', require('./lib/ai').router); // asistente con IA
app.use('/api/notices', require('./lib/notices').router);
app.use('/api/collection', collection);
app.use('/api/store', require('./lib/store'));
app.use('/api/market', require('./lib/market'));
app.use('/api/albums', require('./lib/albums'));
app.use('/api/hall', require('./lib/hall'));
app.use('/api/clans', require('./lib/clans').router);
app.use('/api/suggestions', require('./lib/suggestions').router);
app.use('/api/earn', require('./lib/earn')); // racha, misiones, trabajos y granja
require('./lib/world'); // jefe, skin buscada y torneo
app.use('/api/tournament', require('./lib/tournament').router);
app.use('/api/inspect', require('./lib/inspect').router);
app.use('/api/upgrader', require('./lib/games/upgrader'));
app.use('/api/contract', contract.router);
app.use('/api/roulette', require('./lib/games/roulette'));
app.use('/api/crash', require('./lib/games/crash'));
app.use('/api/jackpot', require('./lib/games/jackpot'));
app.use('/api/gallina', require('./lib/games/gallina'));
app.use('/api/plinko', require('./lib/games/plinko'));
app.use('/api/hilo', require('./lib/games/hilo'));
app.use('/api/quiz', require('./lib/games/quiz'));
app.use('/api/battles', require('./lib/games/battles').battles);
app.use('/api/admin', require('./lib/admin'));

// Precio en euros; null si no hay precios de mercado suficientes para calcularlo
function boxPrice(box) {
  const cents = box.kind === 'level' || box.kind === 'starter' ? 0 : boxCost(box);
  return cents == null ? null : economy.euros(cents);
}
function findBox(id) {
  const box = getBox(id);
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
    await refreshPrices();
    const box = findBox(req.params.id);
    const { tiers, odds, ...info } = box;
    const withRange = (it) => ({ ...it, range: priceRange(it), gemPrize: gemPrize(it) });
    res.json({
      ...info,
      items: box.items.map(withRange),
      rare: box.rare.map(withRange),
      price: boxPrice(box),
      odds: tiers.map(({ rarity, chance }) => ({ rarity, chance: chance * 100 })),
    });
  } catch (err) { next(err); }
});

// Body: { count } y, para gastar las de regalo por subir de nivel, { free: true }.
// quick: sin animación, así que sale en el panel de últimas jugadas al momento.
app.post('/api/cases/:id/open', action(async (req) => {
  const box = findBox(req.params.id);
  const count = box.kind === 'level' ? 1 : Math.min(Math.max(parseInt(req.body?.count, 10) || 1, 1), 10);
  const userId = req.user._id;
  await economy.ensureRoom(userId, count);
  let xp = 0;
  if (box.kind === 'starter') {
    // Sin límite y sin experiencia, para que no sirva para subir de nivel
    await economy.charge(userId, 0, { opened: count });
  } else if (box.kind === 'level' || req.body?.free === true) {
    if (box.kind === 'level') await levels.useLevelCases(userId, [box.level]);
    else await levels.useGifts(userId, box.id, count);
    await economy.charge(userId, 0, { opened: count });
  } else {
    const cents = boxCost(box);
    if (cents == null) throw new UserError('Esta caja no se puede abrir: faltan precios de mercado de su contenido');
    xp = cents * count;
    await economy.charge(userId, xp, { opened: count, spent: true });
  }
  const results = Array.from({ length: count }, () => roll(box));
  await economy.addItems(userId, results);
  if (xp) await levels.addXp(userId, xp);
  const won = results.map(withPrice);
  const delay = req.body?.quick === true ? 0 : OPENING + (count - 1) * OPENING_STEP;
  addPlays(asPlayer(req.user), won.map((item) => ({ game: box.name, item })), delay);
  await emit(req.user, 'open', { items: won, cents: xp, paid: xp > 0, delay });
  return { results: won, price: boxPrice(box) };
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
  if (chosen.length) await emit(req.user, 'sell', { count: chosen.length });
  return { sold: chosen.length, total: economy.euros(cents) };
}));

// Saldo que dan los niveles
app.post('/api/level/claim', action((req) => levels.claimLevels(req.user._id), { prices: false }));
app.post('/api/level/daily', action((req) => levels.claimDaily(req.user._id), { prices: false }));
app.post('/api/level/prestige', action(async (req) => {
  const result = await levels.prestige(req.user._id);
  await emit(req.user, 'prestige', result);
  return result;
}, { prices: false }));
// Abre todas las cajas de nivel que estén listas
app.post('/api/level/open-all', action(async (req) => {
  const userId = req.user._id;
  const ready = await levels.readyLevelCases(userId);
  if (!ready.length) throw new UserError('No tienes cajas de nivel listas para abrir');
  await economy.ensureRoom(userId, ready.length);
  await levels.useLevelCases(userId, ready);
  await economy.charge(userId, 0, { opened: ready.length });
  const results = ready.map((level) => roll(findBox(`nivel-${level}`)));
  await economy.addItems(userId, results);
  const won = results.map(withPrice);
  addPlays(asPlayer(req.user), won.map((item, i) => ({ game: `Caja de nivel ${ready[i]}`, item })));
  await emit(req.user, 'open', { items: won, cents: 0, paid: false });
  return { results: won };
}));

// Pone a cero las estadísticas; el saldo, las skins y el nivel no cambian
app.post('/api/stats/reset', action((req) => economy.resetStats(req.user._id), { prices: false }));

// Enlaces de invitación a una batalla y a un clan
app.get('/battle/:id', battlePage);
app.get('/clan/:code', clanPage);
// SPA: cualquier otra ruta devuelve index.html
app.get(/^\/(?!api\/).*/, webPage);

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
