// Trabajos: se elige un turno de 1, 4 u 8 horas reales y se cobra al terminar. Las horas
// trabajadas (la experiencia laboral) hacen ascender, y los turnos largos pagan mejor la hora.
// Como en la vida real, no se trabajan más de 8 horas al día. La casa, el coche y el reloj
// que se usan en Mi vida (lib/life.js) suben el sueldo.
const { getDb } = require('./db');
const { UserError } = require('./errors');
const { prestigeBonus } = require('./levels');
const { dayKey, dayLeft } = require('./calendar');
const { jobBonus } = require('./life');

const HOUR = 60 * 60 * 1000;
// from: horas trabajadas para llegar al puesto. hourly: céntimos por hora.
const RANKS = [
  { name: 'Repartidor', icon: '🛵', from: 0, hourly: 100 },
  { name: 'Dependiente', icon: '🏪', from: 10, hourly: 200 },
  { name: 'Comerciante de skins', icon: '💼', from: 40, hourly: 400 },
  { name: 'Streamer', icon: '🎥', from: 100, hourly: 700 },
  { name: 'Jugador profesional', icon: '🏆', from: 250, hourly: 1100 },
  { name: 'Dueño de casino', icon: '🎰', from: 500, hourly: 1600 },
  { name: 'Dueño de un equipo de esports', icon: '🏟️', from: 1000, hourly: 2400 },
];
const MAX_DAY = 8; // horas al día como mucho
const SHIFTS = { 1: 1, 4: 1.15, 8: 1.3 }; // horas → cuánto mejora la paga

const rankOf = (worked) => RANKS.findLastIndex((r) => worked >= r.from);
const payFor = (rank, hours, user) => Math.round(RANKS[rank].hourly * hours * SHIFTS[hours] * prestigeBonus(user.prestige) * (1 + jobBonus(user)));
// user.workDay: { day, hours }, las horas de los turnos empezados ese día
const usedToday = ({ workDay }) => (workDay?.day === dayKey() ? workDay.hours : 0);

// user.job: { hours, pay, startedAt, day } mientras trabaja. user.worked: horas terminadas.
function jobState(user) {
  const { job, worked = 0 } = user;
  const rank = rankOf(worked);
  const used = usedToday(user);
  return {
    worked,
    rank,
    bonus: jobBonus(user),
    today: { used, max: MAX_DAY, resetIn: dayLeft() },
    ranks: RANKS.map(({ hourly, ...r }) => ({ ...r, hourly: hourly / 100 })),
    shifts: Object.keys(SHIFTS).map(Number).map((hours) => ({ hours, pay: payFor(rank, hours, user) / 100, allowed: used + hours <= MAX_DAY })),
    current: job ? { hours: job.hours, pay: job.pay / 100, left: Math.max(0, job.startedAt + job.hours * HOUR - Date.now()) } : null,
  };
}

async function startJob(userId, hours) {
  if (typeof hours !== 'number' || !Object.hasOwn(SHIFTS, hours)) throw new UserError('Elige un turno de 1, 4 u 8 horas');
  const { users } = await getDb();
  const user = await users.findOne({ _id: userId });
  const used = usedToday(user);
  if (used + hours > MAX_DAY) {
    throw new UserError(used >= MAX_DAY ? 'Hoy ya has trabajado 8 horas. Descansa y vuelve mañana.' : `Hoy solo puedes trabajar ${MAX_DAY - used} horas más`);
  }
  const day = dayKey();
  const job = { hours, pay: payFor(rankOf(user.worked || 0), hours, user), startedAt: Date.now(), day };
  const { matchedCount } = await users.updateOne({ _id: userId, job: null }, { $set: { job, workDay: { day, hours: used + hours } } });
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
  const user = await users.findOne({ _id: userId });
  if (!user.job) throw new UserError('No estás trabajando');
  // Si se deja el mismo día, esas horas se pueden volver a trabajar
  const update = { $unset: { job: '' } };
  if (user.job.day === dayKey() && user.workDay?.day === user.job.day) update.$inc = { 'workDay.hours': -user.job.hours };
  await users.updateOne({ _id: userId }, update);
}

module.exports = { jobState, startJob, collectJob, quitJob };
