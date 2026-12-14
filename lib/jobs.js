// Trabajos: se elige un turno de 1, 4 u 8 horas reales y se cobra al terminar. Las horas
// trabajadas hacen ascender, y los turnos largos pagan mejor la hora.
const { getDb } = require('./db');
const { UserError } = require('./errors');
const { prestigeBonus } = require('./levels');

const HOUR = 60 * 60 * 1000;
// from: horas trabajadas para llegar al puesto. hourly: céntimos por hora.
const RANKS = [
  { name: 'Repartidor', icon: '🛵', from: 0, hourly: 100 },
  { name: 'Dependiente', icon: '🏪', from: 10, hourly: 200 },
  { name: 'Comerciante de skins', icon: '💼', from: 40, hourly: 400 },
  { name: 'Streamer', icon: '🎥', from: 100, hourly: 700 },
  { name: 'Jugador profesional', icon: '🏆', from: 250, hourly: 1100 },
  { name: 'Dueño de casino', icon: '🎰', from: 500, hourly: 1600 },
];
const SHIFTS = { 1: 1, 4: 1.15, 8: 1.3 }; // horas → cuánto mejora la paga

const rankOf = (worked) => RANKS.findLastIndex((r) => worked >= r.from);
const payFor = (rank, hours, prestige) => Math.round(RANKS[rank].hourly * hours * SHIFTS[hours] * prestigeBonus(prestige));

// user.job: { hours, pay, startedAt } mientras trabaja. user.worked: horas terminadas.
function jobState({ job, worked = 0, prestige }) {
  const rank = rankOf(worked);
  return {
    worked,
    rank,
    ranks: RANKS.map(({ hourly, ...r }) => ({ ...r, hourly: hourly / 100 })),
    shifts: Object.keys(SHIFTS).map(Number).map((hours) => ({ hours, pay: payFor(rank, hours, prestige) / 100 })),
    current: job ? { hours: job.hours, pay: job.pay / 100, left: Math.max(0, job.startedAt + job.hours * HOUR - Date.now()) } : null,
  };
}

async function startJob(userId, hours) {
  if (typeof hours !== 'number' || !Object.hasOwn(SHIFTS, hours)) throw new UserError('Elige un turno de 1, 4 u 8 horas');
  const { users } = await getDb();
  const { worked = 0, prestige } = await users.findOne({ _id: userId });
  const { matchedCount } = await users.updateOne({ _id: userId, job: null }, { $set: { job: { hours, pay: payFor(rankOf(worked), hours, prestige), startedAt: Date.now() } } });
  if (!matchedCount) throw new UserError('Ya estás trabajando');
}
async function collectJob(userId) {
  const { users } = await getDb();
  const user = await users.findOne({ _id: userId });
  if (!user.job) throw new UserError('No tienes ningún turno que cobrar');
  if (jobState(user).current.left) throw new UserError('Tu turno aún no ha terminado');
  const { hours, pay } = user.job;
  await users.updateOne({ _id: userId }, { $unset: { job: '' }, $inc: { balance: pay, worked: hours } });
  return { amount: pay / 100, rank: rankOf((user.worked || 0) + hours), promoted: rankOf((user.worked || 0) + hours) > rankOf(user.worked || 0) };
}
async function quitJob(userId) {
  const { users } = await getDb();
  const { matchedCount } = await users.updateOne({ _id: userId, job: { $ne: null } }, { $unset: { job: '' } });
  if (!matchedCount) throw new UserError('No estás trabajando');
}

module.exports = { jobState, startJob, collectJob, quitJob };
