// Saldo e inventario de los usuarios. El saldo se guarda en céntimos enteros.
const { getDb } = require('./db');
const { UserError } = require('./errors');
const { priceOf } = require('./prices');
const { levelState, starterState } = require('./levels');
const { farmState } = require('./farm');
const { missionState } = require('./missions');
const { streakState } = require('./streak');
const { jobState } = require('./jobs');
const { lifeState } = require('./life');
const { prefsOf } = require('./mail');

const MAX_INVENTORY = 1500; // objetos por cuenta

/* ---------- Bloqueos ---------- */
// Encadena las operaciones sobre una misma clave para que no se pisen (p. ej.
// vender dos veces la misma skin). Vale porque solo hay un proceso de Node.
const queues = new Map();
function withLock(key, fn) {
  const run = (queues.get(key) || Promise.resolve()).then(fn);
  const tail = run.catch(() => {});
  queues.set(key, tail);
  tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
  return run;
}

/* ---------- Saldo ---------- */
const euros = (cents) => cents / 100;
function parseAmount(value, { min = 1, max = 1e9 } = {}) {
  const cents = typeof value === 'number' ? Math.round(value * 100) : NaN;
  if (!Number.isSafeInteger(cents) || cents < min || cents > max) throw new UserError('La cantidad no es válida');
  return cents;
}

async function charge(userId, cents, { opened = 0, spent = false } = {}) {
  if (!cents && !opened) return;
  const { users } = await getDb();
  const { matchedCount } = await users.updateOne(
    { _id: userId, balance: { $gte: cents } },
    { $inc: { balance: -cents, 'stats.opened': opened, 'stats.spent': spent ? cents / 100 : 0 } },
  );
  if (!matchedCount) throw new UserError('No tienes saldo suficiente');
}
async function credit(userId, cents) {
  if (!cents) return;
  const { users } = await getDb();
  await users.updateOne({ _id: userId }, { $inc: { balance: cents } });
}
// Ingresa el dinero cuando termina la animación. Queda anotado: si el servidor se reinicia
// antes, se entrega al arrancar (ver db.js).
async function creditLater(userId, cents, delay) {
  const { holds } = await getDb();
  const { insertedId } = await holds.insertOne({ userId, cents });
  setTimeout(async () => {
    try {
      if ((await holds.deleteOne({ _id: insertedId })).deletedCount) await credit(userId, cents);
    } catch (err) { console.error('Error ingresando un premio:', err); }
  }, delay);
}
// Deshace un cobro de cajas que no se llegaron a abrir. Las estadísticas no bajan
// de 0, por si el usuario las reinició entre el cobro y la devolución.
async function refund(userId, cents, opened) {
  const { users } = await getDb();
  await users.updateOne({ _id: userId }, [{
    $set: {
      balance: { $add: ['$balance', cents] },
      'stats.opened': { $max: [0, { $subtract: ['$stats.opened', opened] }] },
      'stats.spent': { $max: [0, { $subtract: ['$stats.spent', cents / 100] }] },
    },
  }]);
}

/* ---------- Estadísticas ---------- */
const emptyStats = () => ({ opened: 0, spent: 0 });
async function resetStats(userId) {
  const { users } = await getDb();
  await users.updateOne({ _id: userId }, { $set: { stats: emptyStats() } });
}

/* ---------- Inventario ---------- */
// No se pueden usar los objetos con "hold" (apostados en un juego en curso) ni los
// "saved" (guardados en la colección personal)
const usable = (userId) => ({ userId, hold: null, saved: null });
const centsOf = (it) => Math.round((priceOf(it).price ?? 0) * 100);
const sumCents = (items) => items.reduce((s, it) => s + centsOf(it), 0);

async function listItems(userId) {
  const { items } = await getDb();
  return items.find(usable(userId)).sort({ openedAt: -1, _id: -1 }).toArray();
}
async function countItems(userId) {
  const { items } = await getDb();
  return items.countDocuments(usable(userId));
}
async function ensureRoom(userId, count) {
  if (await countItems(userId) + count > MAX_INVENTORY) {
    throw new UserError(`Tu inventario está lleno (máximo ${MAX_INVENTORY}). Vende algo para seguir.`);
  }
}
async function addItems(userId, list) {
  if (!list.length) return; // todo vendido al abrir
  const { items } = await getDb();
  await items.insertMany(list.map((it) => ({ userId, ...it })));
}
// Comprueba que los objetos son del usuario y están disponibles
async function pickItems(userId, uids, { max = 50 } = {}) {
  if (!Array.isArray(uids) || !uids.every((u) => typeof u === 'string')) throw new UserError('Selección no válida');
  const unique = [...new Set(uids)];
  if (!unique.length) throw new UserError('Elige al menos una skin');
  if (unique.length > max) throw new UserError(`Puedes elegir como máximo ${max} skins`);
  const { items } = await getDb();
  const found = await items.find({ ...usable(userId), uid: { $in: unique } }).toArray();
  if (found.length !== unique.length) throw new UserError('Alguna de las skins ya no está en tu inventario');
  return found;
}
// Para apostar o vender hace falta que todas tengan precio
async function pickPriced(userId, uids, opts) {
  const found = await pickItems(userId, uids, opts);
  if (found.some((it) => !centsOf(it))) throw new UserError('Alguna de las skins no tiene precio de mercado ahora mismo');
  return found;
}
async function removeItems(list) {
  const { items } = await getDb();
  await items.deleteMany({ _id: { $in: list.map((it) => it._id) } });
}

/* ---------- Estado de la cuenta que ve el navegador ---------- */
async function accountState(userId) {
  const { users, items } = await getDb();
  const user = await users.findOne({ _id: userId });
  return {
    id: String(user._id),
    username: user.username,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
    emailPrefs: prefsOf(user),
    role: user.role,
    avatar: user.avatar || null,
    createdAt: user.createdAt,
    balance: euros(user.balance || 0),
    stats: { opened: user.stats.opened, spent: Math.round(user.stats.spent * 100) / 100 },
    inventoryCount: await items.countDocuments(usable(userId)),
    level: levelState(user),
    starter: starterState(user),
    farm: farmState(user),
    missions: missionState(user),
    streak: streakState(user),
    job: jobState(user),
    life: lifeState(user),
  };
}

module.exports = {
  withLock, euros, parseAmount, charge, credit, creditLater, refund, emptyStats, resetStats,
  MAX_INVENTORY, centsOf, sumCents, listItems, countItems, ensureRoom, addItems, pickItems, pickPriced, removeItems, accountState,
};
