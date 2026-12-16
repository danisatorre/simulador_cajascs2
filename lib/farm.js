// Granja de criptos: se paga una vez y produce saldo. Se llena en 24 horas y se para hasta
// que se recoge. Cada nivel se amortiza en 20 días. No da experiencia ni cuenta como gasto:
// si no, se subiría de nivel sin jugar.
const { getDb } = require('./db');
const { UserError } = require('./errors');

const FULL = 24 * 60 * 60 * 1000; // lo que tarda en llenarse
// cost: lo que cuesta llegar a ese nivel desde el anterior. daily: lo que produce al día. En céntimos.
const LEVELS = [
  { name: 'Portátil viejo', cost: 300000, daily: 15000 },
  { name: 'PC con dos gráficas', cost: 400000, daily: 35000 },
  { name: 'Rig de ocho gráficas', cost: 600000, daily: 65000 },
  { name: 'Armario de mineros', cost: 1000000, daily: 115000 },
  { name: 'Nave industrial', cost: 1700000, daily: 200000 },
];

// user.farm: { level, since }, con since = cuándo se empezó a llenar
const elapsed = ({ since }, now) => Math.min(FULL, Math.max(0, now - since));
const minedCents = (farm, now) => (farm ? Math.floor((LEVELS[farm.level - 1].daily * elapsed(farm, now)) / FULL) : 0);

function farmState({ farm }) {
  const now = Date.now();
  return {
    level: farm?.level || 0,
    mined: minedCents(farm, now) / 100,
    fullIn: farm ? FULL - elapsed(farm, now) : null,
    fullTime: FULL,
    levels: LEVELS.map(({ name, cost, daily }) => ({ name, cost: cost / 100, daily: daily / 100 })),
  };
}

// Las dos se llaman con la cuenta bloqueada (ver action.js)
async function collectFarm(userId) {
  const { users } = await getDb();
  const { farm } = await users.findOne({ _id: userId });
  if (!farm) throw new UserError('Todavía no tienes una granja');
  const now = Date.now();
  const cents = minedCents(farm, now);
  if (!cents) throw new UserError('Aún no hay nada que recoger');
  await users.updateOne({ _id: userId }, { $set: { 'farm.since': now }, $inc: { balance: cents } });
  return { amount: cents / 100 };
}
// Compra la granja o la mejora. Lo que hubiera producido se cobra a la vez y vale para pagar.
// level: el que se quiere, para que un doble clic no compre dos.
async function upgradeFarm(userId, level) {
  const { users } = await getDb();
  const { farm } = await users.findOne({ _id: userId });
  const owned = farm?.level || 0;
  if (owned === LEVELS.length) throw new UserError('Tu granja ya está al máximo');
  if (level !== owned + 1) throw new UserError('Tu granja ha cambiado. Vuelve a intentarlo.');
  const now = Date.now();
  const cents = LEVELS[level - 1].cost - minedCents(farm, now);
  const { matchedCount } = await users.updateOne(
    { _id: userId, balance: { $gte: cents } },
    { $set: { farm: { level, since: now } }, $inc: { balance: -cents } },
  );
  if (!matchedCount) throw new UserError('No tienes saldo suficiente');
}

module.exports = { FULL, farmState, collectFarm, upgradeFarm };
