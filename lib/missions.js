// Misiones: tres al día, iguales para todos (una fácil, una media y una difícil), y tres a la
// semana. Cada una se cobra una sola vez.
const { getDb } = require('./db');
const { UserError } = require('./errors');
const { on, emit } = require('./events');
const { dayKey, weekKey, dayLeft, weekLeft, pickFor } = require('./calendar');

const PINK = ['classified', 'covert', 'gold'];
// count: cuánto suma cada cosa que hace el jugador. reward en céntimos.
const is = (type, test = () => true) => (e) => (e.type === type && test(e) ? 1 : 0);
const boxes = (e) => (e.type === 'open' && e.paid ? e.items.length : 0);
const bet = (game, test = () => true) => is('bet', (e) => e.game === game && e.win && test(e));

const EASY = [
  { id: 'open10', text: 'Abre 10 cajas', goal: 10, reward: 500, count: boxes },
  { id: 'sell15', text: 'Vende 15 skins', goal: 15, reward: 500, count: (e) => (e.type === 'sell' ? e.count : 0) },
  { id: 'plinko25', text: 'Suelta 25 bolas en el plinko', goal: 25, reward: 500, count: (e) => (e.type === 'bet' && e.game === 'plinko' ? e.balls : 0) },
  { id: 'gallina10', text: 'Supera 10 obstáculos en una partida de La gallina', goal: 1, reward: 500, count: is('gallina', (e) => e.score >= 10) },
  { id: 'hilo10', text: 'Acierta 10 veces en ¿Más cara o más barata?', goal: 10, reward: 500, count: is('hilo', (e) => e.streak) },
];
const MEDIUM = [
  { id: 'battle1', text: 'Gana una batalla', goal: 1, reward: 1000, count: is('battle', (e) => e.win) },
  { id: 'roulette3', text: 'Acierta 3 veces en la ruleta', goal: 3, reward: 1000, count: bet('roulette') },
  { id: 'crash2', text: 'Retírate 3 veces con ×2 o más en crash', goal: 3, reward: 1000, count: bet('crash', (e) => e.multiplier >= 2) },
  { id: 'upgrade1', text: 'Consigue una mejora en el upgrader', goal: 1, reward: 1000, count: bet('upgrader') },
  { id: 'quiz10', text: 'Acierta 10 preguntas del quiz', goal: 10, reward: 1000, count: is('quiz', (e) => e.streak) },
];
const HARD = [
  { id: 'pink', text: 'Saca una skin rosa o mejor de una caja', goal: 1, reward: 2000, count: (e) => (e.type === 'open' && e.paid ? e.items.filter((it) => PINK.includes(it.rarity)).length : 0) },
  { id: 'battle3', text: 'Gana 3 batallas', goal: 3, reward: 2500, count: is('battle', (e) => e.win) },
  { id: 'contract1', text: 'Completa un contrato de mejora', goal: 1, reward: 2000, count: is('contract') },
  { id: 'crash5', text: 'Retírate con ×5 o más en crash', goal: 1, reward: 2000, count: bet('crash', (e) => e.multiplier >= 5) },
  { id: 'open50', text: 'Abre 50 cajas', goal: 50, reward: 2000, count: boxes },
];
const WEEKLY = [
  { id: 'open200', text: 'Abre 200 cajas', goal: 200, reward: 5000, count: boxes },
  { id: 'battle10', text: 'Gana 10 batallas', goal: 10, reward: 7500, count: is('battle', (e) => e.win) },
  { id: 'daily12', text: 'Cobra 12 misiones diarias', goal: 12, reward: 10000, count: is('mission') },
];
const daily = (day = dayKey()) => [EASY, MEDIUM, HARD].map((list, i) => pickFor(`${day}:${i}`, list));
// user.missions: { day, daily: { id: progreso }, dailyClaimed: [id] } y lo mismo con week
const PERIODS = {
  daily: { field: 'day', key: dayKey, list: daily },
  weekly: { field: 'week', key: weekKey, list: () => WEEKLY },
};

function missionState({ missions = {} }) {
  const list = (name) => {
    const { field, key, list: all } = PERIODS[name];
    const fresh = missions[field] === key();
    return all().map(({ id, text, goal, reward }) => ({
      id, text, goal, reward: reward / 100,
      progress: fresh ? Math.min(goal, missions[name]?.[id] || 0) : 0,
      claimed: fresh && missions[`${name}Claimed`].includes(id),
    }));
  };
  return { daily: list('daily'), weekly: list('weekly'), dayLeft: dayLeft(), weekLeft: weekLeft() };
}

// Al cambiar de día o de semana se empieza de cero
async function renew(userId, name) {
  const { users } = await getDb();
  const { field, key } = PERIODS[name];
  await users.updateOne({ _id: userId, [`missions.${field}`]: { $ne: key() } }, { $set: { [`missions.${field}`]: key(), [`missions.${name}`]: {}, [`missions.${name}Claimed`]: [] } });
}
on(async (e) => {
  for (const name of Object.keys(PERIODS)) {
    const inc = {};
    for (const m of PERIODS[name].list()) {
      const n = m.count(e);
      if (n) inc[`missions.${name}.${m.id}`] = n;
    }
    if (!Object.keys(inc).length) continue;
    await renew(e.userId, name);
    const { users } = await getDb();
    await users.updateOne({ _id: e.userId }, { $inc: inc });
  }
});

async function claimMission(user, { id, weekly }) {
  const name = weekly === true ? 'weekly' : 'daily';
  const { field, key, list } = PERIODS[name];
  const mission = list().find((m) => m.id === id);
  if (!mission) throw new UserError('Esa misión ya no está disponible');
  const { users } = await getDb();
  const { matchedCount } = await users.updateOne(
    { _id: user._id, [`missions.${field}`]: key(), [`missions.${name}.${id}`]: { $gte: mission.goal }, [`missions.${name}Claimed`]: { $ne: id } },
    { $push: { [`missions.${name}Claimed`]: id }, $inc: { balance: mission.reward } },
  );
  if (!matchedCount) throw new UserError('Esa misión no está lista para cobrar');
  if (name === 'daily') await emit(user, 'mission');
  return { amount: mission.reward / 100 };
}

module.exports = { missionState, claimMission };
