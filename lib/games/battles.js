// Batallas: todos abren las mismas cajas y quien saca más valor se lo lleva todo.
// Opciones: low (gana quien saca menos), teams (dos equipos: la primera mitad de los
// asientos contra la segunda; 2 contra 2 con 4 asientos y 4 contra 4 con 8) y token (tirada extra de dorados a cambio de más precio).
const crypto = require('crypto');
const express = require('express');
const { roll, pick, rand } = require('../catalog');
const { getDb } = require('../db');
const { withPrice } = require('../prices');
const { boxCost } = require('../shop');
const { getBox } = require('../levelcases');
const { action } = require('../action');
const { UserError } = require('../errors');
const { withLock, charge, credit, refund, addItems, centsOf, sumCents, euros } = require('../economy');
const { addXp, useLevelCases, restoreLevelCases } = require('../levels');
const { addPlays } = require('../feed');
const { emit } = require('../events');
const live = require('../live');
const { inviteUrl } = require('../share');

// No es una regla del juego: la batalla entera se guarda en un solo documento de
// MongoDB (16 MB como mucho), y con más cajas podría no caber.
const MAX_ROUNDS = 1000;
// Con token, en cada caja con dorados puede salir uno, con la misma probabilidad que
// un dorado, y se cambia por un dorado de esa caja. No sale en las cajas de nivel,
// que son gratis, ni en las personalizadas: con sus probabilidades a medida se podría
// ganar dinero repitiendo batallas.
const TOKEN_PRICE = 13; // décimas: ×1,3
const BOTS = ['Yogi', 'Crusher', 'Minh', 'Vladimir', 'Gunner', 'Dragomir', 'Wolf', 'Ringo'];
const EXPIRES = 30 * 60 * 1000; // una batalla sin llenar se cancela y se devuelve el dinero
const KEEP = 24 * 60 * 60 * 1000; // las terminadas se borran al día siguiente
const ROUND = 4200; // ms por ronda: giro y pausa
const LONGEST = 90000; // con muchas cajas las rondas se acortan para no pasar de aquí
const roundTime = (b) => Math.min(ROUND, LONGEST / b.boxes.length);

const summary = (b) => ({
  id: b._id,
  status: b.status,
  seats: b.seats,
  cost: euros(b.cents),
  low: Boolean(b.low),
  teams: Boolean(b.teams),
  token: Boolean(b.token),
  boxes: b.boxes,
  players: b.players.map((p) => p.username),
  playerIds: b.players.map((p) => p.userId && String(p.userId)), // los nombres se pueden repetir
  slots: b.players.map((p, i) => p.seat ?? i), // asiento de cada uno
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
    roundTime: roundTime(b),
    elapsed: b.startedAt ? Date.now() - b.startedAt : null,
    rounds: b.rounds || null, // rounds[ronda][jugador]
    totals: b.totals?.map(euros) || null,
    winners: b.winners || (b.winner != null ? [b.winner] : null), // winner: batallas antiguas
    prizes: b.prizes?.map(euros) || null, // valor que se lleva cada ganador
    cash: b.cash?.map(euros) || null, // parte de ese valor que va en saldo
    invite: inviteUrl(b._id),
    recreateCost: costNow(b),
  };
});
function publish(id) {
  live.publish('battles');
  live.publish(`battle:${id}`);
}

const goldOf = (box) => (box.kind === 'level' || box.kind === 'custom' ? null : box.tiers.find((t) => t.rarity === 'gold'));
function open(box, withToken) {
  const gold = withToken && goldOf(box);
  const token = Boolean(gold) && rand() < gold.chance;
  return { token, item: roll(token ? { ...box, tiers: [{ ...gold, chance: 1 }] } : box) };
}
// Equipos de la batalla, por asientos: [[0, 1], [2, 3]] en un 2 contra 2
function sidesOf({ teams, seats }) {
  const all = Array.from({ length: seats }, (_, i) => i);
  return teams ? [all.slice(0, seats / 2), all.slice(seats / 2)] : all.map((i) => [i]);
}

// Divide el valor a partes iguales entre los n del equipo. Las skins van de más a
// menos valor a quien más le falta para su parte; las que no caben en ella se venden
// a su precio, y con ese saldo se completan las partes.
function share(list, n) {
  const total = sumCents(list);
  const start = crypto.randomInt(0, n); // desde quién se reparten los céntimos sueltos
  const parts = Array.from({ length: n }, (_, i) => {
    const cents = Math.floor(total / n) + ((i - start + n) % n < total % n ? 1 : 0);
    return { items: [], cents, cash: cents };
  });
  for (const it of [...list].sort((a, b) => centsOf(b) - centsOf(a))) {
    const most = Math.max(...parts.map((p) => p.cash));
    if (centsOf(it) > most) continue;
    const part = pick(parts.filter((p) => p.cash === most));
    part.items.push(it);
    part.cash -= centsOf(it);
  }
  return parts;
}

// El premio se guarda ya, pero retenido hasta que termina la animación: antes, el
// inventario o el saldo delatarían quién gana. Si el servidor se reinicia entre
// medias, se entrega al arrancar (ver db.js).
async function holdPrize(battle, userId, { items, cash }) {
  const hold = `battle:${battle._id}`;
  if (items.length) await addItems(userId, items.map((it) => ({ ...it, hold })));
  const { holds, items: stored } = await getDb();
  const held = cash && await holds.insertOne({ userId, cents: cash });
  return async () => {
    await stored.updateMany({ userId, hold }, { $unset: { hold: '' } });
    if (held && (await holds.deleteOne({ _id: held.insertedId })).deletedCount) await credit(userId, cash);
  };
}

// En el panel de últimas jugadas, lo que saca cada usuario según avanza la batalla.
// Si las rondas van muy rápidas, solo la mejor skin de cada rato.
function announce(battle, rounds) {
  const time = roundTime(battle);
  const step = Math.ceil(ROUND / time);
  for (let from = 0; from < rounds.length; from += step) {
    const part = rounds.slice(from, from + step);
    battle.players.forEach((p, i) => {
      if (!p.userId) return;
      const item = part.map((r) => r[i]).reduce((a, b) => ((b.price ?? 0) > (a.price ?? 0) ? b : a));
      addPlays(p, [{ game: 'Batalla', item }], (from + part.length) * time);
    });
  }
}

// boxes: las cajas de la batalla, leídas antes de cobrar por si alguien borra una entre medias
async function play(battle, boxes) {
  const opened = boxes.map((box) => battle.players.map(() => open(box, battle.token)));
  const rounds = opened.map((r) => r.map((o) => o.item));
  const totals = battle.players.map((_, i) => sumCents(rounds.map((r) => r[i])));
  const sides = sidesOf(battle);
  const scores = sides.map((side) => side.reduce((s, i) => s + totals[i], 0));
  const best = battle.low ? Math.min(...scores) : Math.max(...scores);
  const winners = pick(sides.filter((_, i) => scores[i] === best)); // empate: al azar
  const all = rounds.flat();
  const parts = battle.teams ? share(all, winners.length) : [{ items: all, cents: sumCents(all), cash: 0 }];
  const shown = opened.map((r) => r.map(({ item, token }) => ({ ...withPrice(item), ...(token && { token }) })));
  const { battles } = await getDb();
  await battles.updateOne({ _id: battle._id }, {
    $set: {
      status: 'done',
      startedAt: Date.now(),
      expireAt: new Date(Date.now() + KEEP),
      players: battle.players,
      rounds: shown,
      totals,
      winners,
      prizes: parts.map((p) => p.cents),
      cash: parts.map((p) => p.cash),
    },
  });
  // Lo que le toque a un bot se pierde
  const length = battle.boxes.length * roundTime(battle);
  announce(battle, shown);
  for (const [i, part] of parts.entries()) {
    const player = battle.players[winners[i]];
    if (!player.userId) continue;
    const deliver = await holdPrize(battle, player.userId, part);
    setTimeout(() => deliver().catch((err) => console.error('Error entregando el premio de una batalla:', err)), length);
    addPlays(player, [{ game: 'Batalla', note: 'ganada', amount: euros(part.cents), win: true }], length);
  }
  const paid = battle.cents > 0;
  for (const [i, p] of battle.players.entries()) {
    if (!p.userId) continue;
    if (paid) await addXp(p.userId, battle.cents);
    // Las cajas de nivel son gratis: no cuentan como abiertas de pago
    const own = shown.filter((_, n) => !battle.boxes[n].level).map((r) => r[i]);
    if (own.length) await emit(p, 'open', { items: own, cents: battle.cents, paid, delay: length });
    await emit(p, 'battle', { win: winners.includes(i), delay: length });
  }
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
  for (const p of battle.players) if (p.userId) await giveBack(p.userId, battle);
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

// Anula las batallas sin empezar que cumplan el filtro
async function cancelAll(filter) {
  const { battles } = await getDb();
  for (const { _id } of await battles.find({ ...filter, status: 'waiting' }).project({ _id: 1 }).toArray()) {
    await withLock(`battle:${_id}`, async () => {
      const battle = await battles.findOne({ _id, status: 'waiting' }); // puede haber empezado mientras tanto
      if (battle) await cancel(battle);
    });
    publish(_id);
  }
}

setInterval(async () => {
  try {
    await cancelAll({ createdAt: { $lt: new Date(Date.now() - EXPIRES) } });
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

const sameUser = (player, user) => Boolean(player.userId?.equals(user._id)); // los bots no tienen userId
const asPlayer = (user, seat) => ({ userId: user._id, username: user.username, seat });
// Asientos libres; con team (0 o 1), solo los de ese equipo
function freeSeats(battle, team) {
  const taken = new Set(battle.players.map((p, i) => p.seat ?? i));
  const seats = team == null ? sidesOf(battle).flat() : sidesOf(battle)[team];
  return seats.filter((i) => !taken.has(i));
}
// Siempre por orden de asiento. Quien la creó tiene el 0, así que va el primero.
function seat(battle, player) {
  battle.players.push(player);
  battle.players.sort((a, b) => a.seat - b.seat);
}

function seatBot(battle, free) {
  const used = battle.players.map((p) => p.username);
  seat(battle, { userId: null, username: pick(BOTS.map((name) => `BOT ${name}`).filter((name) => !used.includes(name))), seat: free });
}
// Empieza si ya está llena; si no, guarda quién está
async function playOrWait(battle, boxes) {
  if (battle.players.length === battle.seats) await play(battle, boxes);
  else await setPlayers(battle);
}
// Cajas de una batalla ya creada. Puede faltar alguna si la han borrado.
function boxesOf(battle) {
  const boxes = battle.boxes.map((b) => getBox(b.id));
  if (boxes.includes(undefined)) throw new UserError('Esta batalla usa una caja que ya no está disponible');
  return boxes;
}

// Comprueba las cajas y calcula lo que cuesta la batalla con los precios de ahora
function priceBoxes(ids, token) {
  if (!Array.isArray(ids) || !ids.length) throw new UserError('Elige al menos una caja');
  if (ids.length > MAX_ROUNDS) throw new UserError(`En una batalla caben como máximo ${MAX_ROUNDS} cajas`);
  const chosen = ids.map((id) => {
    const box = getBox(id);
    if (box?.kind === 'level') return { id: box.id, name: box.name, image: box.image, price: 0, level: box.level };
    const cents = box && boxCost(box);
    if (!cents) throw new UserError('Alguna de las cajas no se puede usar en batallas');
    return { id: box.id, name: box.name, image: box.image, price: euros(cents) };
  });
  const boxes = ids.map(getBox);
  const free = chosen.filter((b) => b.level);
  if (new Set(free.map((b) => b.id)).size !== free.length) throw new UserError('Cada caja de nivel solo se puede usar una vez');
  let cents = Math.round(chosen.reduce((s, b) => s + b.price, 0) * 100);
  if (token) {
    if (!boxes.some(goldOf)) throw new UserError('El token necesita alguna caja oficial de pago con cuchillos o guantes');
    cents = Math.ceil((cents * TOKEN_PRICE) / 10);
  }
  return { chosen, boxes, cents };
}
// Lo que costaría recrearla, en euros; null si alguna caja ya no se puede usar
function costNow(battle) {
  try {
    return euros(priceBoxes(battle.boxes.map((b) => b.id), battle.token).cents);
  } catch (err) {
    if (err instanceof UserError) return null;
    throw err;
  }
}

// botSeats: asientos que ocupan bots desde el principio
async function create(user, { ids, seats, low, teams, token, botSeats }) {
  const { chosen, boxes, cents } = priceBoxes(ids, token);
  const battle = {
    _id: crypto.randomBytes(6).toString('hex'),
    status: 'waiting',
    seats,
    low,
    teams,
    token,
    cents,
    boxes: chosen,
    players: [asPlayer(user, 0)],
    createdAt: new Date(),
  };
  const { battles } = await getDb();
  await pay(user._id, battle);
  for (const free of botSeats) seatBot(battle, free);
  await battles.insertOne(battle);
  if (battle.players.length === seats) await play(battle, boxes);
  publish(battle._id);
  return { id: battle._id };
}

router.post('/', action((req) => {
  const { boxes: ids, seats, bots, low, teams, token } = req.body || {};
  if (teams === true && ![4, 8].includes(seats)) throw new UserError('Las batallas por equipos son de 2 contra 2 o de 4 contra 4');
  if (teams !== true && ![2, 3, 4, 5].includes(seats)) throw new UserError('Una batalla es de 2 a 5 jugadores');
  return create(req.user, {
    ids, seats, low: low === true, teams: teams === true, token: token === true,
    botSeats: bots === true ? Array.from({ length: seats - 1 }, (_, i) => i + 1) : [],
  });
}));

// Otra batalla igual, a los precios de ahora. Sirve cualquiera, aunque no se jugara en ella:
// quien la recrea ocupa el primer asiento, los bots repiten el suyo y el resto queda libre.
router.post('/:id/recreate', action(async (req) => {
  const { battles } = await getDb();
  const old = await battles.findOne({ _id: req.params.id }, { projection: { rounds: 0 } });
  if (!old) throw new UserError('Esa batalla no existe', 404);
  if (old.status === 'waiting') throw new UserError('Esa batalla todavía no ha empezado');
  return create(req.user, {
    ids: old.boxes.map((b) => b.id), seats: old.seats, low: Boolean(old.low), teams: Boolean(old.teams), token: Boolean(old.token),
    botSeats: old.players.flatMap((p, i) => (p.userId ? [] : [p.seat ?? i])),
  });
}));

// Quien la creó puede llenar los huecos con bots, de uno en uno. Body: { seat }
router.post('/:id/bot', action((req) => withLock(`battle:${req.params.id}`, async () => {
  const battle = await loadWaiting(req.params.id);
  if (!sameUser(battle.players[0], req.user)) throw new UserError('Solo puede añadir bots quien ha creado la batalla', 403);
  const free = req.body?.seat;
  if (!freeSeats(battle).includes(free)) throw new UserError('Ese hueco ya está ocupado');
  const boxes = boxesOf(battle);
  seatBot(battle, free);
  await playOrWait(battle, boxes);
  publish(battle._id);
})));

router.post('/:id/join', action((req) => withLock(`battle:${req.params.id}`, async () => {
  const battle = await loadWaiting(req.params.id);
  if (battle.players.some((p) => sameUser(p, req.user))) throw new UserError('Ya estás en esta batalla');
  const boxes = boxesOf(battle);
  // En las de equipos se puede elegir: { team: 0 o 1 }
  const team = battle.teams && [0, 1].includes(req.body?.team) ? req.body.team : null;
  const [free] = freeSeats(battle, team);
  if (free == null) throw new UserError('Ese equipo ya está completo');
  await pay(req.user._id, battle);
  seat(battle, asPlayer(req.user, free));
  await playOrWait(battle, boxes);
  publish(battle._id);
})));

// Si se va quien la creó se cancela; si se va otro, deja su hueco libre
router.post('/:id/leave', action((req) => withLock(`battle:${req.params.id}`, async () => {
  const battle = await loadWaiting(req.params.id);
  const index = battle.players.findIndex((p) => sameUser(p, req.user));
  if (index < 0) throw new UserError('No estás en esta batalla');
  if (index === 0) await cancel(battle);
  else {
    battle.players.splice(index, 1);
    await setPlayers(battle);
    await giveBack(req.user._id, battle);
  }
  publish(battle._id);
})));

module.exports = { battles: router, cancelBattlesWith: (boxId) => cancelAll({ 'boxes.id': boxId }) };
