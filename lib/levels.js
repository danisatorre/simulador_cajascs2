// Niveles: al jugar se gana experiencia y cada nivel da saldo. La experiencia
// nunca baja, así que sirve de colchón cuando se pierde todo lo demás.
const { getDb } = require('./db');
const { UserError } = require('./errors');

const MAX_LEVEL = 100;
const FREE_XP = 10; // por cada apertura gratis; jugando se gana 1 por céntimo
// Saldo por subir de nivel: parte de lo jugado para llegar a él. Sumado al retorno
// de cualquier juego (95 % como mucho) debe quedar por debajo del 100 %.
const LEVEL_RETURN = 0.03;
const DAILY_PER_LEVEL = 50; // céntimos
const DAILY_EVERY = 24 * 60 * 60 * 1000;

const xpFor = (level) => 100 * level ** 2; // experiencia total para alcanzarlo
const levelOf = (xp) => Math.min(MAX_LEVEL, Math.floor(Math.sqrt((xp || 0) / 100)));

function levelState(user) {
  const xp = user.xp || 0;
  const level = levelOf(xp);
  const next = level < MAX_LEVEL ? level + 1 : null;
  const reward = (from, to) => Math.round((xpFor(to) - xpFor(from)) * LEVEL_RETURN);
  return {
    level,
    xp,
    from: xpFor(level),
    to: next && xpFor(next),
    pending: reward(user.levelClaimed || 0, level) / 100,
    nextReward: next && reward(level, next) / 100,
    daily: {
      amount: (level * DAILY_PER_LEVEL) / 100,
      perLevel: DAILY_PER_LEVEL / 100,
      nextIn: Math.max(0, (user.dailyAt || 0) + DAILY_EVERY - Date.now()),
    },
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

module.exports = { FREE_XP, levelOf, levelState, addXp, claimLevels, claimDaily };
