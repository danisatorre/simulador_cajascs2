const express = require('express');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { getDb } = require('./lib/db');
const auth = require('./lib/auth');
const live = require('./lib/live');
const { UserError } = require('./lib/errors');
const { boxes, roll, RARITIES } = require('./lib/catalog');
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
app.use('/api/email', require('./lib/mail').router); // enlaces de los correos: confirmar el correo y darse de baja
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
app.use('/api/transfer', require('./lib/transfer').router); // enviar saldo a otro jugador
app.use('/api/portraits', require('./lib/portrait').router); // retrato del personaje hecho por la IA
app.use('/api/life', require('./lib/lifeapi')); // Mi vida: personaje, propiedades y criptomonedas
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

// Separa lo que se vende al momento (con precio y de un grado de sell) de lo que se queda
function splitSold(results, sell) {
  const sold = results.filter((it) => sell(it) && economy.centsOf(it) > 0);
  return { sold, kept: results.filter((it) => !sold.includes(it)) };
}
async function sellNow(req, sold) {
  const cents = economy.sumCents(sold);
  await economy.credit(req.user._id, cents);
  if (sold.length) await emit(req.user, 'sell', { count: sold.length });
  return cents;
}

// Body: { count } y, para gastar las de regalo por subir de nivel, { free: true }.
// quick: sin animación, así que sale en el panel de últimas jugadas al momento.
// autoSell: [grado], lo que salga de esos grados se vende al momento (no en la caja inicial).
app.post('/api/cases/:id/open', action(async (req) => {
  const box = findBox(req.params.id);
  const count = box.kind === 'level' ? 1 : Math.min(Math.max(parseInt(req.body?.count, 10) || 1, 1), 10);
  const userId = req.user._id;
  const autoSell = box.kind === 'starter' || !Array.isArray(req.body?.autoSell) ? [] : req.body.autoSell.filter((r) => RARITIES.includes(r));
  const results = Array.from({ length: count }, () => roll(box));
  const { sold, kept } = splitSold(results, (it) => autoSell.includes(it.rarity));
  await economy.ensureRoom(userId, kept.length);
  let xp = 0;
  if (box.kind === 'starter') {
    // Sin experiencia, para que no sirva para subir de nivel, y con un tope cada 24 horas
    await levels.useStarter(userId, count);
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
  await economy.addItems(userId, kept);
  const soldCents = await sellNow(req, sold);
  if (xp) await levels.addXp(userId, xp);
  const won = results.map((it) => ({ ...withPrice(it), ...(sold.includes(it) && { sold: true }) }));
  const delay = req.body?.quick === true ? 0 : OPENING + (count - 1) * OPENING_STEP;
  addPlays(asPlayer(req.user), won.map((item) => ({ game: box.name, item })), delay);
  await emit(req.user, 'open', { items: won, cents: xp, paid: xp > 0, delay });
  return { results: won, price: boxPrice(box), sold: sold.length ? { count: sold.length, total: economy.euros(soldCents) } : null };
}));

// Abre de golpe todas las cajas iniciales que caben en el inventario, sin pasar de las que
// quedan en las últimas 24 horas (1500 como mucho).
// Body: { sell }: si es true, abre todas las que quedan y lo vende todo al momento (lo que no tenga precio se queda).
const BULK_SHOWN = 12; // lo mejor que ha salido, para enseñarlo
app.post('/api/cases/starter/open-all', action(async (req) => {
  const box = findBox('starter');
  const userId = req.user._id;
  const sell = req.body?.sell === true;
  const left = await levels.starterLeft(userId);
  const room = economy.MAX_INVENTORY - await economy.countItems(userId);
  const count = Math.min(left, sell ? economy.MAX_INVENTORY : room);
  if (!left) await levels.useStarter(userId, 1); // da el error con lo que falta para volver a abrir
  if (count <= 0) throw new UserError(`Tu inventario está lleno (máximo ${economy.MAX_INVENTORY}). Vende algo o elige venderlo todo al abrir.`);
  const results = Array.from({ length: count }, () => roll(box));
  const { sold, kept } = splitSold(results, () => sell);
  await economy.ensureRoom(userId, kept.length);
  await levels.useStarter(userId, count);
  await economy.charge(userId, 0, { opened: count });
  await economy.addItems(userId, kept);
  const soldCents = await sellNow(req, sold);
  const won = results.map(withPrice);
  addPlays(asPlayer(req.user), won.map((item) => ({ game: box.name, item })));
  await emit(req.user, 'open', { items: won, cents: 0, paid: false, delay: 0 });
  const best = won.map((it, i) => ({ ...it, ...(sold.includes(results[i]) && { sold: true }) }))
    .sort((a, b) => (b.price ?? 0) - (a.price ?? 0)).slice(0, BULK_SHOWN);
  return {
    opened: count, kept: kept.length, sold: sold.length,
    soldTotal: economy.euros(soldCents), keptValue: economy.euros(economy.sumCents(kept)), best,
  };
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
// Avisos por correo a quien no está en la web y aviso de la granja llena
require('./lib/mail').startWorkers();
// Comprueba cada 10 minutos si toca la descarga diaria de precios, aunque no haya visitas
refreshPrices();
setInterval(refreshPrices, 10 * 60 * 1000);
