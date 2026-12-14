// Jefe semanal: entre todos le quitan vida abriendo cajas de pago (un punto por céntimo). Si
// cae antes del lunes, el premio se reparte según el daño de cada uno.
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const { items } = require('./catalog');
const { on, emit } = require('./events');
const { weekKey, weekLeft, pickFor } = require('./calendar');
const { notify, money } = require('./notices');
const { announce } = require('./chat');
const live = require('./live');

// El premio es parte de lo gastado. Con el 10 % que se quedan las cajas y el 3 % que dan los
// niveles, sigue sin ganarse dinero abriéndolas.
const REWARD = 0.04;
const START = 100000; // vida del primero, en céntimos
// El siguiente se ajusta a lo que juega la gente
const HARDER = 1.5;
const EASIER = 0.6;
const MIN = 20000;

const agents = [...items.values()].filter((it) => it.type === 'agent' && it.rarity === 'covert');
const agentOf = ({ week }) => pickFor(`boss:${week}`, agents);

// { _id: 'boss', week, hp, total, damage: { usuario: céntimos }, names: { usuario: nombre }, dead }
async function current() {
  const { state } = await getDb();
  const week = weekKey();
  const last = await state.findOne({ _id: 'boss' });
  if (last?.week === week) return last;
  const hp = last ? Math.max(MIN, Math.round(last.hp * (last.dead ? HARDER : EASIER))) : START;
  const next = { week, hp, total: 0, damage: {}, names: {}, dead: false };
  if (last) await state.updateOne({ _id: 'boss', week: last.week }, { $set: next });
  else await state.updateOne({ _id: 'boss' }, { $setOnInsert: next }, { upsert: true });
  return state.findOne({ _id: 'boss' });
}

async function share(boss) {
  const { users } = await getDb();
  const pot = Math.floor(boss.hp * REWARD);
  for (const [id, damage] of Object.entries(boss.damage)) {
    const who = { userId: new ObjectId(id), username: boss.names[id] };
    const cents = Math.floor((pot * damage) / boss.total);
    await users.updateOne({ _id: who.userId }, { $inc: { balance: cents } });
    await notify(who.userId, `👹 ¡El jefe ha caído! Tu parte del premio: ${money(cents)}`);
    await emit(who, 'boss');
  }
}

on(async ({ type, cents, userId, username }) => {
  if (type !== 'open' || !cents) return;
  const { state } = await getDb();
  const { week } = await current();
  const alive = { _id: 'boss', week, dead: false };
  const { matchedCount } = await state.updateOne(alive, {
    $inc: { total: cents, [`damage.${userId}`]: cents },
    $set: { [`names.${userId}`]: username },
  });
  if (!matchedCount) return;
  // Solo una petición puede dar el golpe final
  const boss = await state.findOneAndUpdate({ ...alive, $expr: { $gte: ['$total', '$hp'] } }, { $set: { dead: true } }, { returnDocument: 'after' });
  if (boss) {
    await share(boss);
    announce(`${username} ha dado el golpe final al jefe semanal. El premio se ha repartido entre todos los que le han hecho daño.`);
  }
  live.publish('world');
});

async function bossView() {
  const boss = await current();
  const { id, type, name, image, rarity } = agentOf(boss);
  return {
    agent: { id, type, name, image, rarity },
    hp: boss.hp / 100,
    left: Math.max(0, boss.hp - boss.total) / 100,
    reward: Math.floor(boss.hp * REWARD) / 100,
    dead: boss.dead,
    endsIn: weekLeft(),
    damage: Object.entries(boss.damage)
      .map(([key, cents]) => ({ id: key, username: boss.names[key], amount: cents / 100 }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 100),
  };
}

module.exports = { bossView };
