// Niveles: al jugar se gana experiencia y cada nivel da saldo. La experiencia
// nunca baja, así que sirve de colchón cuando se pierde todo lo demás.
const { getDb } = require('./db');
const { UserError } = require('./errors');
const { boxes } = require('./catalog');
const { MAX_PRIZE } = require('./levelcases');

const MAX_LEVEL = 1000000;
// A partir de este nivel se sigue subiendo, pero ya no se gana nada más: ni saldo, ni cajas de
// regalo, ni más paga diaria
const LAST_REWARD = 150;
// Saldo por subir de nivel: parte de lo jugado para llegar a él. Sumado al retorno
// de cualquier juego (95 % como mucho) debe quedar por debajo del 100 %.
const LEVEL_RETURN = 0.03;
const DAILY_PER_LEVEL = 50; // céntimos
const DAILY_EVERY = 24 * 60 * 60 * 1000;
const CASE_EVERY = 24 * 60 * 60 * 1000; // espera de cada caja de nivel
// Cajas de regalo: una cada tantos niveles
const GIFTS = [
  { every: 5, id: 'crate-4904' }, // Kilowatt Case
  { every: 10, id: 'crate-4818' }, // Dreams & Nightmares Case
  { every: 50, id: 'crate-4010' }, // CS:GO Weapon Case 3
  { every: 100, id: 'crate-4003' }, // Operation Bravo Case
];

// Prestigio: al llegar al último nivel con recompensas se puede volver al 0. Las recompensas de
// nivel se ganan otra vez (son parte de lo que se juega), pero las cajas de regalo no.
const PRESTIGE_BONUS = 0.1; // de más en la paga diaria y en los trabajos
const MAX_BONUS = 5; // prestigios que suman
const prestigeBonus = (prestige = 0) => 1 + PRESTIGE_BONUS * Math.min(prestige, MAX_BONUS);

const xpFor = (level) => 100 * level ** 2; // experiencia total para alcanzarlo
const levelOf = (xp) => Math.min(MAX_LEVEL, Math.floor(Math.sqrt((xp || 0) / 100)));

function levelState(user) {
  const xp = user.xp || 0;
  const level = levelOf(xp);
  const next = level < MAX_LEVEL ? level + 1 : null;
  const rewarded = Math.min(level, LAST_REWARD);
  // Puede haber quien cobrara niveles por encima del tope antes de que existiera
  const reward = (from, to) => Math.max(0, Math.round((xpFor(to) - xpFor(from)) * LEVEL_RETURN));
  return {
    level,
    xp,
    from: xpFor(level),
    to: next && xpFor(next),
    lastReward: LAST_REWARD,
    pending: reward(user.levelClaimed || 0, rewarded) / 100,
    nextReward: level < LAST_REWARD ? reward(level, next) / 100 : null,
    daily: {
      amount: Math.round(rewarded * DAILY_PER_LEVEL * prestigeBonus(user.prestige)) / 100,
      perLevel: DAILY_PER_LEVEL / 100,
      nextIn: Math.max(0, (user.dailyAt || 0) + DAILY_EVERY - Date.now()),
    },
    prestige: user.prestige || 0,
    prestigeBonus: PRESTIGE_BONUS,
    prestigeMax: MAX_BONUS,
    cases: Object.entries(MAX_PRIZE).map(([key, maxPrize]) => ({
      id: `nivel-${key}`,
      level: Number(key),
      name: `Caja de nivel ${key}`,
      image: boxes.get('starter').image,
      maxPrize,
      nextIn: Math.max(0, (user.levelCases?.[key] || 0) + CASE_EVERY - Date.now()),
    })),
    // El nivel solo baja con el prestigio, y entonces ya se han ganado todas: basta con apuntar
    // las que se han abierto. giftsExtra: las que da la racha de días.
    gifts: GIFTS.map(({ every, id }) => {
      const earned = Math.floor((user.prestige ? LAST_REWARD : rewarded) / every);
      const { name, image } = boxes.get(id);
      const nextAt = (earned + 1) * every;
      return { id, name, image, every, available: Math.max(0, earned + (user.giftsExtra?.[id] || 0) - (user.giftsUsed?.[id] || 0)), nextAt: nextAt <= LAST_REWARD ? nextAt : null };
    }),
  };
}

// Solo se llama cuando lo jugado ya no se puede devolver: si no, se podría subir
// de nivel gratis creando y cancelando batallas.
async function addXp(userId, xp) {
  const { users } = await getDb();
  await users.updateOne({ _id: userId }, { $inc: { xp } });
}

// Las dos se llaman con la cuenta bloqueada (ver action.js)
async function claimLevels(userId) {
  const { users } = await getDb();
  const { level, pending } = levelState(await users.findOne({ _id: userId }));
  if (!pending) throw new UserError('No tienes recompensas de nivel pendientes');
  await users.updateOne({ _id: userId }, { $set: { levelClaimed: level }, $inc: { balance: Math.round(pending * 100) } });
  return { amount: pending };
}
async function claimDaily(userId) {
  const { users } = await getDb();
  const { level, daily } = levelState(await users.findOne({ _id: userId }));
  if (!level) throw new UserError('Llega al nivel 1 para recibir la paga diaria');
  if (daily.nextIn) throw new UserError('Ya has cobrado la paga diaria. Vuelve más tarde.');
  await users.updateOne({ _id: userId }, { $set: { dailyAt: Date.now() }, $inc: { balance: Math.round(daily.amount * 100) } });
  return { amount: daily.amount };
}
// Vuelve al nivel 0. Lo que quedara por cobrar se cobra a la vez.
async function prestige(userId) {
  const { users } = await getDb();
  const user = await users.findOne({ _id: userId });
  const { level, pending } = levelState(user);
  if (level < LAST_REWARD) throw new UserError(`Necesitas el nivel ${LAST_REWARD} para hacer prestigio`);
  await users.updateOne({ _id: userId }, { $set: { xp: 0, levelClaimed: 0 }, $inc: { prestige: 1, balance: Math.round(pending * 100) } });
  return { count: (user.prestige || 0) + 1 };
}


/* ---------- Cajas gratis ---------- */
// Gasta las cajas de esos niveles; si alguna no se puede usar, no gasta ninguna
async function useLevelCases(userId, list) {
  if (!list.length) return;
  const { users } = await getDb();
  const state = levelState(await users.findOne({ _id: userId }));
  for (const level of list) {
    if (state.level < level) throw new UserError(`Necesitas el nivel ${level} para abrir la caja de nivel ${level}`);
    if (state.cases.find((c) => c.level === level).nextIn) throw new UserError(`Aún no puedes volver a abrir la caja de nivel ${level}`);
  }
  const now = Date.now();
  await users.updateOne({ _id: userId }, { $set: Object.fromEntries(list.map((l) => [`levelCases.${l}`, now])) });
}
// Las devuelve listas para abrir (batallas que no se llegan a jugar)
async function restoreLevelCases(userId, list) {
  if (!list.length) return;
  const { users } = await getDb();
  await users.updateOne({ _id: userId }, { $unset: Object.fromEntries(list.map((l) => [`levelCases.${l}`, ''])) });
}
async function readyLevelCases(userId) {
  const { users } = await getDb();
  const { level, cases } = levelState(await users.findOne({ _id: userId }));
  return cases.filter((c) => c.level <= level && !c.nextIn).map((c) => c.level);
}
// Caja inicial: como mucho STARTER_MAX aperturas cada 24 horas, para que no sea saldo infinito.
// La ventana empieza con la primera apertura y user.starter es { since, count }.
const STARTER_MAX = 1500;
const STARTER_EVERY = 24 * 60 * 60 * 1000;
function starterState(user, now = Date.now()) {
  const s = user?.starter;
  const active = !!s && now - s.since < STARTER_EVERY;
  const used = active ? s.count : 0;
  return { max: STARTER_MAX, used, left: STARTER_MAX - used, resetIn: active ? s.since + STARTER_EVERY - now : 0 };
}
const waitText = (ms) => {
  const min = Math.ceil(ms / 60000);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
};
async function starterLeft(userId) {
  const { users } = await getDb();
  return starterState(await users.findOne({ _id: userId })).left;
}
async function useStarter(userId, count) {
  const { users } = await getDb();
  const now = Date.now();
  const state = starterState(await users.findOne({ _id: userId }), now);
  if (!state.left) throw new UserError(`Ya has abierto ${STARTER_MAX} cajas iniciales en 24 horas. Vuelve en ${waitText(state.resetIn)}.`);
  if (count > state.left) throw new UserError(`Solo te quedan ${state.left} cajas iniciales hasta dentro de ${waitText(state.resetIn)}.`);
  await users.updateOne({ _id: userId }, state.used
    ? { $inc: { 'starter.count': count } }
    : { $set: { starter: { since: now, count } } });
}
async function useGifts(userId, boxId, count) {
  const { users } = await getDb();
  const gift = levelState(await users.findOne({ _id: userId })).gifts.find((g) => g.id === boxId);
  if (!gift || gift.available < count) throw new UserError('No te quedan aperturas gratis de esta caja');
  await users.updateOne({ _id: userId }, { $inc: { [`giftsUsed.${boxId}`]: count } });
}

module.exports = {
  useLevelCases, restoreLevelCases, readyLevelCases, useGifts, starterState, starterLeft, useStarter,
  levelOf, levelState, addXp, claimLevels, claimDaily, prestige, prestigeBonus,
};
