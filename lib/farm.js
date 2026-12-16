// Granja de criptos: se paga una vez y produce saldo. Se llena en 24 horas y se para hasta
// que se recoge. Cada nivel se amortiza en 20 días. No da experiencia ni cuenta como gasto:
// si no, se subiría de nivel sin jugar.
// Desde el nivel COIN_FROM se puede elegir minar una criptomoneda de Mi vida (lib/life.js) en vez
// de euros: al recoger, lo producido se convierte en esa moneda al precio del momento, con un
// extra (COIN_BONUS) porque su precio sube y baja.
const { getDb } = require('./db');
const { UserError } = require('./errors');
const { coinList, coinPriceOf } = require('./life');

const FULL = 24 * 60 * 60 * 1000; // lo que tarda en llenarse
// cost: lo que cuesta llegar a ese nivel desde el anterior. daily: lo que produce al día. En céntimos.
const LEVELS = [
  { name: 'Portátil viejo', cost: 300000, daily: 15000 },
  { name: 'PC con dos gráficas', cost: 400000, daily: 35000 },
  { name: 'Rig de ocho gráficas', cost: 600000, daily: 65000 },
  { name: 'Armario de mineros', cost: 1000000, daily: 115000 },
  { name: 'Nave industrial', cost: 1700000, daily: 200000 },
  { name: 'Centro de datos', cost: 2400000, daily: 320000 },
  { name: 'Granja junto a una presa', cost: 3600000, daily: 500000 },
  { name: 'Campus de minería', cost: 5000000, daily: 750000 },
  { name: 'Megacentro en Islandia', cost: 7000000, daily: 1100000 },
  { name: 'Red mundial de minado', cost: 10000000, daily: 1600000 },
];
const COIN_FROM = 7;
const COIN_BONUS = { btm: 0.05, etr: 0.1, skc: 0.2 };

// user.farm: { level, since, coin }, con since = cuándo se empezó a llenar y coin = la moneda que
// mina (sin ella, euros)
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
    coin: farm?.level >= COIN_FROM && farm.coin ? farm.coin : null,
    coinFrom: COIN_FROM,
    coins: coinList().map((c) => ({ ...c, bonus: COIN_BONUS[c.id] })),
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
  const coin = farm.level >= COIN_FROM && farm.coin;
  if (coin) {
    // Se apunta como coste lo que habría dado en euros: el extra sale como ganancia
    const units = (cents * (1 + COIN_BONUS[coin])) / coinPriceOf(coin);
    await users.updateOne({ _id: userId }, { $set: { 'farm.since': now }, $inc: { [`life.coins.${coin}`]: units, [`life.cost.${coin}`]: cents } });
    return { amount: cents / 100, coin, units, value: Math.floor(units * coinPriceOf(coin)) / 100 };
  }
  await users.updateOne({ _id: userId }, { $set: { 'farm.since': now }, $inc: { balance: cents } });
  return { amount: cents / 100 };
}
// coin: id de una moneda, o null para minar euros. Lo que lleve producido se cobra al recoger en
// la que esté elegida entonces.
async function setFarmCoin(userId, coin) {
  if (coin !== null && !Object.hasOwn(COIN_BONUS, coin)) throw new UserError('Esa moneda no existe');
  const { users } = await getDb();
  const { farm } = await users.findOne({ _id: userId });
  if (!farm || farm.level < COIN_FROM) throw new UserError(`Necesitas la granja de nivel ${COIN_FROM} para minar criptomonedas`);
  await users.updateOne({ _id: userId }, coin ? { $set: { 'farm.coin': coin } } : { $unset: { 'farm.coin': '' } });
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
    { $set: { farm: { level, since: now, ...(farm?.coin && { coin: farm.coin }) } }, $inc: { balance: -cents } },
  );
  if (!matchedCount) throw new UserError('No tienes saldo suficiente');
}

module.exports = { FULL, farmState, collectFarm, upgradeFarm, setFarmCoin };
