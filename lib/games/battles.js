// Batallas: todos abren las mismas cajas y quien saca más valor se lo lleva todo
const crypto = require('crypto');
const express = require('express');
const { roll, pick } = require('../catalog');
const { getDb } = require('../db');
const { withPrice } = require('../prices');
const { boxCost } = require('../shop');
const { getBox } = require('../levelcases');
const { action } = require('../action');
const { UserError } = require('../errors');
const { withLock, charge, refund, addItems, sumCents, euros } = require('../economy');
const { addXp, useLevelCases, restoreLevelCases } = require('../levels');
const live = require('../live');

// No es una regla del juego: la batalla entera se guarda en un solo documento de
// MongoDB (16 MB como mucho), y con más cajas podría no caber.
const MAX_ROUNDS = 1000;
const BOTS = ['Yogi', 'Crusher', 'Minh', 'Vladimir', 'Gunner', 'Dragomir', 'Wolf', 'Ringo'];
const EXPIRES = 30 * 60 * 1000; // una batalla sin llenar se cancela y se devuelve el dinero
const KEEP = 24 * 60 * 60 * 1000; // las terminadas se borran al día siguiente

const summary = (b) => ({
  id: b._id,
  status: b.status,
  seats: b.seats,
  cost: euros(b.cents),
  boxes: b.boxes,
  players: b.players.map((p) => p.username),
  playerIds: b.players.map((p) => p.userId && String(p.userId)), // los nombres se pueden repetir
});
// En las listas, las cajas repetidas van una sola vez y con su cantidad
function listing(b) {
  const groups = new Map();
  for (const box of b.boxes) {
    const group = groups.get(box.id);
    if (group) group.times++;
    else groups.set(box.id, { ...box, times: 1 });
  }
  return { ...summary(b), boxes: [...groups.values()] };
}
live.defineTopic('battles', async () => {
  const { battles } = await getDb();
  const find = (status, n) => battles.find({ status }).project({ rounds: 0 }).sort({ createdAt: -1 }).limit(n).toArray();
  return { waiting: (await find('waiting', 50)).map(listing), done: (await find('done', 10)).map(listing) };
});
live.defineTopic('battle', async (id) => {
  const { battles } = await getDb();
  const b = await battles.findOne({ _id: String(id) });
  return b && {
    ...summary(b),
    elapsed: b.startedAt ? Date.now() - b.startedAt : null,
    rounds: b.rounds || null, // rounds[ronda][jugador]
    totals: b.totals?.map(euros) || null,
    winner: b.winner ?? null,
  };
});
function publish(id) {
  live.publish('battles');
  live.publish(`battle:${id}`);
}

async function play(battle) {
  const rounds = battle.boxes.map((b) => battle.players.map(() => roll(getBox(b.id))));
  const totals = battle.players.map((_, i) => sumCents(rounds.map((r) => r[i])));
  const best = Math.max(...totals);
  const winner = pick(totals.flatMap((t, i) => (t === best ? [i] : []))); // empate: al azar
  const { battles } = await getDb();
  await battles.updateOne({ _id: battle._id }, {
    $set: {
      status: 'done',
      startedAt: Date.now(),
      expireAt: new Date(Date.now() + KEEP),
      players: battle.players,
      rounds: rounds.map((r) => r.map(withPrice)),
      totals,
      winner,
    },
  });
  if (battle.players[winner].userId) await addItems(battle.players[winner].userId, rounds.flat());
  for (const p of battle.players) if (p.userId && battle.cents) await addXp(p.userId, battle.cents);
}

// Cada jugador paga las cajas normales y gasta sus propias cajas de nivel
const levelsIn = (battle) => battle.boxes.filter((b) => b.level).map((b) => b.level);
async function pay(userId, battle) {
  await useLevelCases(userId, levelsIn(battle));
  try {
    await charge(userId, battle.cents, { opened: battle.boxes.length, spent: true });
  } catch (err) {
    await restoreLevelCases(userId, levelsIn(battle));
    throw err;
  }
}
async function giveBack(userId, battle) {
  await restoreLevelCases(userId, levelsIn(battle));
  await refund(userId, battle.cents, battle.boxes.length);
}

// Anula una batalla sin empezar y devuelve el dinero a todos
async function cancel(battle) {
  const { battles } = await getDb();
  await battles.updateOne({ _id: battle._id }, { $set: { status: 'cancelled', expireAt: new Date(Date.now() + KEEP) } });
  for (const p of battle.players) await giveBack(p.userId, battle);
}
async function loadWaiting(id) {
  const { battles } = await getDb();
  const battle = await battles.findOne({ _id: String(id) });
  if (!battle) throw new UserError('Esa batalla no existe', 404);
  if (battle.status !== 'waiting') throw new UserError('Esa batalla ya no admite cambios');
  return battle;
}
async function setPlayers(battle) {
  const { battles } = await getDb();
  await battles.updateOne({ _id: battle._id }, { $set: { players: battle.players } });
}

setInterval(async () => {
  try {
    const { battles } = await getDb();
    const old = await battles.find({ status: 'waiting', createdAt: { $lt: new Date(Date.now() - EXPIRES) } }).project({ _id: 1 }).toArray();
    for (const { _id } of old) {
      await withLock(`battle:${_id}`, async () => cancel(await loadWaiting(_id)));
      publish(_id);
    }
  } catch (err) { console.error('Error caducando batallas:', err.message); }
}, 60 * 1000).unref();

const router = express.Router();

router.get('/:id', async (req, res, next) => {
  try {
    const { battles } = await getDb();
    const battle = await battles.findOne({ _id: req.params.id });
    if (!battle) throw new UserError('Esa batalla no existe', 404);
    res.json(summary(battle));
  } catch (err) { next(err); }
});

const asPlayer = (user) => ({ userId: user._id, username: user.username });

router.post('/', action(async (req) => {
  const { boxes: ids, seats, bots } = req.body || {};
  if (![2, 3, 4].includes(seats)) throw new UserError('Una batalla es de 2 a 4 jugadores');
  if (!Array.isArray(ids) || !ids.length) throw new UserError('Elige al menos una caja');
  if (ids.length > MAX_ROUNDS) throw new UserError(`En una batalla caben como máximo ${MAX_ROUNDS} cajas`);
  const chosen = ids.map((id) => {
    const box = getBox(id);
    if (box?.kind === 'level') return { id: box.id, name: box.name, image: box.image, price: 0, level: box.level };
    const cents = box && boxCost(box);
    if (!cents) throw new UserError('Alguna de las cajas no se puede usar en batallas');
    return { id: box.id, name: box.name, image: box.image, price: euros(cents) };
  });
  const free = chosen.filter((b) => b.level);
  if (new Set(free.map((b) => b.id)).size !== free.length) throw new UserError('Cada caja de nivel solo se puede usar una vez');
  const cents = Math.round(chosen.reduce((s, b) => s + b.price, 0) * 100);
  const battle = {
    _id: crypto.randomBytes(6).toString('hex'),
    status: 'waiting',
    seats,
    cents,
    boxes: chosen,
    players: [asPlayer(req.user)],
    createdAt: new Date(),
  };
  const { battles } = await getDb();
  await pay(req.user._id, battle);
  await battles.insertOne(battle);
  if (bots === true) {
    const names = [...BOTS];
    while (battle.players.length < seats) {
      battle.players.push({ userId: null, username: `BOT ${names.splice(crypto.randomInt(0, names.length), 1)}` });
    }
    await play(battle);
  }
  publish(battle._id);
  return { id: battle._id };
}));

router.post('/:id/join', action((req) => withLock(`battle:${req.params.id}`, async () => {
  const battle = await loadWaiting(req.params.id);
  if (battle.players.some((p) => p.userId.equals(req.user._id))) throw new UserError('Ya estás en esta batalla');
  if (battle.boxes.some((b) => !getBox(b.id))) throw new UserError('Esta batalla usa una caja que ya no está disponible');
  await pay(req.user._id, battle);
  battle.players.push(asPlayer(req.user));
  if (battle.players.length === battle.seats) await play(battle);
  else await setPlayers(battle);
  publish(battle._id);
})));

// Si se va quien la creó se cancela; si se va otro, deja su hueco libre
router.post('/:id/leave', action((req) => withLock(`battle:${req.params.id}`, async () => {
  const battle = await loadWaiting(req.params.id);
  const index = battle.players.findIndex((p) => p.userId.equals(req.user._id));
  if (index < 0) throw new UserError('No estás en esta batalla');
  if (index === 0) await cancel(battle);
  else {
    battle.players.splice(index, 1);
    await setPlayers(battle);
    await giveBack(req.user._id, battle);
  }
  publish(battle._id);
})));

module.exports = router;
