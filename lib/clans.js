// Clanes: hasta 10 jugadores con un bote común. El bote solo se llena con las misiones de la
// semana y las guerras, no con aportaciones: si no, serviría para pasar saldo entre cuentas.
const express = require('express');
const crypto = require('crypto');
const { getDb } = require('./db');
const { action } = require('./action');
const { currentUser } = require('./auth');
const { UserError } = require('./errors');
const { charge, parseAmount, euros, withLock } = require('./economy');
const { on, emit } = require('./events');
const { weekKey, weekLeft } = require('./calendar');
const { notify, money } = require('./notices');
const { announce } = require('./chat');
const { clanInviteUrl } = require('./share');

const COST = 5000; // céntimos por crearlo
const MAX_MEMBERS = 10;
const MIN_STAKE = 500;
const WAR = 24 * 60 * 60 * 1000;
const ANSWER = 24 * 60 * 60 * 1000; // lo que dura un reto sin contestar
// each y reward son por miembro: un clan grande tiene que hacer más y gana más
const MIN_SIZE = 3; // como si fueran al menos tres
const GOALS = [
  { id: 'open', text: 'Abrid {n} cajas de pago', each: 40, reward: 800, count: (e) => (e.type === 'open' && e.paid ? e.items.length : 0) },
  { id: 'battle', text: 'Ganad {n} batallas', each: 5, reward: 800, count: (e) => (e.type === 'battle' && e.win ? 1 : 0) },
  { id: 'quiz', text: 'Acertad {n} preguntas del quiz', each: 15, reward: 500, count: (e) => (e.type === 'quiz' && e.streak ? 1 : 0) },
];
const goalsOf = ({ members }) => {
  const size = Math.max(MIN_SIZE, members.length);
  return GOALS.map((g) => ({ ...g, goal: g.each * size, reward: g.reward * size, text: g.text.replace('{n}', (g.each * size).toLocaleString('es-ES')) }));
};

// Clan: { _id, name, nameLower, tag, open, code, members: [userId] (el primero manda), inviters: [userId]
// (a quién deja el líder ver el código e invitar), pot, wins, week, goals: { misión: progreso }, done: [misión] }
// Guerra: { _id, status: pending | active | done, stake, sides: [{ clanId, name, tag, members, points }], endsAt, winner }
const locked = (fn) => withLock('clans', fn);
const leads = (clan, userId) => clan.members[0].equals(userId);
// El líder siempre puede invitar; los demás, si el líder les deja
const invites = (clan, userId) => leads(clan, userId) || (clan.inviters || []).some((id) => id.equals(userId));

/* ---------- Misiones y guerras ---------- */
on(async (e) => {
  const inc = Object.fromEntries(GOALS.map((g) => [`goals.${g.id}`, g.count(e)]).filter(([, n]) => n));
  if (!Object.keys(inc).length) return;
  const { clans, wars } = await getDb();
  if (e.type === 'open' && e.cents) {
    await wars.updateOne({ status: 'active', endsAt: { $gt: Date.now() }, 'sides.members': e.userId }, { $inc: { 'sides.$.points': e.cents } });
  }
  const mine = { members: e.userId };
  await clans.updateOne({ ...mine, week: { $ne: weekKey() } }, { $set: { week: weekKey(), goals: {}, done: [] } });
  const clan = await clans.findOneAndUpdate(mine, { $inc: inc }, { returnDocument: 'after' });
  for (const { id, goal, reward, text } of clan ? goalsOf(clan) : []) {
    if (!(clan.goals[id] >= goal) || clan.done.includes(id)) continue;
    const { matchedCount } = await clans.updateOne({ _id: clan._id, done: { $ne: id } }, { $push: { done: id }, $inc: { pot: reward } });
    if (matchedCount) for (const member of clan.members) await notify(member, `🚩 Tu clan ha completado «${text}»: ${money(reward)} al bote`, e.delay);
  }
});

const settle = () => locked(async () => {
  const { clans, wars, users } = await getDb();
  const now = Date.now();
  await wars.deleteMany({ status: 'pending', endsAt: { $lte: now } });
  for (const war of await wars.find({ status: 'active', endsAt: { $lte: now } }).toArray()) {
    const [a, b] = war.sides;
    const winner = a.points === b.points ? null : a.points > b.points ? a : b;
    const { matchedCount } = await wars.updateOne({ _id: war._id, status: 'active' }, { $set: { status: 'done', winner: winner?.clanId ?? null } });
    if (!matchedCount) continue;
    if (!winner) {
      await clans.updateMany({ _id: { $in: [a.clanId, b.clanId] } }, { $inc: { pot: war.stake } });
    } else {
      await clans.updateOne({ _id: winner.clanId }, { $inc: { pot: war.stake * 2, wins: 1 } });
      announce(`El clan ${winner.name} ha ganado la guerra contra ${(winner === a ? b : a).name} y suma ${money(war.stake * 2)} a su bote.`);
    }
    for (const side of war.sides) {
      for (const member of await users.find({ _id: { $in: side.members } }).project({ username: 1 }).toArray()) {
        const result = !winner ? 'ha terminado en empate' : side === winner ? 'es vuestra: habéis ganado' : 'ha terminado: habéis perdido';
        await notify(member._id, `🚩 La guerra contra ${(side === a ? b : a).name} ${result}`);
        if (side === winner) await emit(member, 'war');
      }
    }
  }
});
setInterval(() => settle().catch((err) => console.error('Error cerrando guerras de clanes:', err.message)), 30 * 1000).unref();

/* ---------- Lo que ve el navegador ---------- */
const brief = ({ _id, name, tag, open, members, wins }) => ({ id: _id, name, tag, open, members: members.length, wins });
function warView(war, clanId) {
  const own = war.sides.findIndex((s) => s.clanId === clanId);
  const side = ({ name, tag, points }) => ({ name, tag, points: euros(points) });
  return {
    id: war._id, status: war.status, stake: euros(war.stake), own: side(war.sides[own]), rival: side(war.sides[1 - own]),
    received: war.status === 'pending' && own === 1, // quien reta va el primero
    endsIn: Math.max(0, war.endsAt - Date.now()), won: war.winner === undefined ? null : war.winner && war.winner === clanId,
  };
}
async function mineView(clan, userId) {
  const { users, wars } = await getDb();
  const found = await users.find({ _id: { $in: clan.members } }).project({ username: 1, avatar: 1 }).toArray();
  const byId = new Map(found.map((u) => [String(u._id), u]));
  const list = await wars.find({ 'sides.clanId': clan._id }).sort({ endsAt: -1 }).limit(20).toArray();
  const fresh = clan.week === weekKey();
  const canInvite = invites(clan, userId);
  return {
    ...brief(clan),
    // El código es la llave para entrar: solo lo ve quien puede invitar
    code: canInvite ? clan.code : null,
    invite: canInvite ? clanInviteUrl(clan.code) : null,
    pot: euros(clan.pot),
    leader: leads(clan, userId),
    people: clan.members.map((id) => ({
      id: String(id), username: byId.get(String(id))?.username ?? '?', avatar: byId.get(String(id))?.avatar || null, invites: invites(clan, id),
    })),
    goals: goalsOf(clan).map(({ id, text, goal, reward }) => ({ text, goal, reward: euros(reward), progress: fresh ? Math.min(goal, clan.goals[id] || 0) : 0, done: fresh && clan.done.includes(id) })),
    weekLeft: weekLeft(),
    wars: list.filter((w) => w.status !== 'done').concat(list.filter((w) => w.status === 'done').slice(0, 5)).map((w) => warView(w, clan._id)),
  };
}
const tagOf = async (userId) => (await (await getDb()).clans.findOne({ members: userId }, { projection: { tag: 1, name: 1 } })) || null;

/* ---------- Rutas ---------- */
const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const { clans } = await getDb();
    const user = await currentUser(req);
    const mine = user && await clans.findOne({ members: user._id });
    const all = await clans.find().sort({ wins: -1, createdAt: 1 }).limit(100).toArray();
    res.json({ mine: mine ? await mineView(mine, user._id) : null, clans: all.map(brief), cost: euros(COST), max: MAX_MEMBERS, minStake: euros(MIN_STAKE) });
  } catch (err) { next(err); }
});

// Para la página de un enlace de invitación: qué clan es
router.get('/code/:code', async (req, res, next) => {
  try {
    const { clans } = await getDb();
    const clan = await clans.findOne({ code: String(req.params.code).toLowerCase() });
    if (!clan) throw new UserError('Esa invitación ya no vale', 404);
    res.json(brief(clan));
  } catch (err) { next(err); }
});

const route = (fn) => action((req) => locked(() => fn(req)), { prices: false });
async function myClan(req, { leader = false } = {}) {
  const { clans } = await getDb();
  const clan = await clans.findOne({ members: req.user._id });
  if (!clan) throw new UserError('No estás en ningún clan');
  if (leader && !leads(clan, req.user._id)) throw new UserError('Solo puede hacerlo el líder del clan', 403);
  return clan;
}
async function ensureFree(req) {
  const { clans } = await getDb();
  if (await clans.findOne({ members: req.user._id })) throw new UserError('Ya estás en un clan');
}

// Body: { name, tag, open }
router.post('/', route(async (req) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ') : '';
  const tag = typeof req.body?.tag === 'string' ? req.body.tag.trim().toUpperCase() : '';
  if (!/^[\p{L}\p{N} _.-]{3,24}$/u.test(name)) throw new UserError('El nombre debe tener entre 3 y 24 letras o números');
  if (!/^[\p{L}\p{N}]{2,5}$/u.test(tag)) throw new UserError('Las siglas deben tener entre 2 y 5 letras o números');
  await ensureFree(req);
  const { clans } = await getDb();
  if (await clans.findOne({ $or: [{ nameLower: name.toLowerCase() }, { tag }] })) throw new UserError('Ya hay un clan con ese nombre o esas siglas');
  await charge(req.user._id, COST);
  await clans.insertOne({
    _id: crypto.randomBytes(6).toString('hex'), name, nameLower: name.toLowerCase(), tag, open: req.body.open === true, code: crypto.randomBytes(4).toString('hex'),
    members: [req.user._id], inviters: [], pot: 0, wins: 0, week: weekKey(), goals: {}, done: [], createdAt: Date.now(),
  });
}));
// Body: { id } si está abierto, o { code } con el código de invitación
router.post('/join', route(async (req) => {
  await ensureFree(req);
  const { clans } = await getDb();
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toLowerCase() : '';
  const clan = await clans.findOne(code ? { code } : { _id: String(req.body?.id), open: true });
  if (!clan) throw new UserError(code ? 'Ese código no es de ningún clan' : 'A ese clan solo se entra con invitación');
  if (clan.members.length >= MAX_MEMBERS) throw new UserError('Ese clan está completo');
  await clans.updateOne({ _id: clan._id }, { $push: { members: req.user._id } });
}));
// Si se va el líder, manda el siguiente más antiguo. Si era el último, se lleva el bote y el clan desaparece.
router.post('/leave', route(async (req) => {
  const clan = await myClan(req);
  const { clans, wars, users } = await getDb();
  if (clan.members.length > 1) {
    await clans.updateOne({ _id: clan._id }, { $pull: { members: req.user._id, inviters: req.user._id } });
    if (leads(clan, req.user._id)) {
      const text = `Ahora eres el líder del clan ${clan.name}: ${req.user.username} se ha ido`;
      await notify(clan.members[1], `🚩 ${text}`, 0, { kind: 'clans', text: `${text}.` });
    }
    return;
  }
  if (await wars.findOne({ status: 'active', 'sides.clanId': clan._id })) throw new UserError('Eres el último del clan: espera a que termine la guerra');
  await wars.deleteMany({ status: 'pending', 'sides.clanId': clan._id });
  await clans.deleteOne({ _id: clan._id });
  await users.updateOne({ _id: req.user._id }, { $inc: { balance: clan.pot } });
}));
// Body: { id }
router.post('/kick', route(async (req) => {
  const clan = await myClan(req, { leader: true });
  const member = clan.members.slice(1).find((m) => String(m) === req.body?.id);
  if (!member) throw new UserError('Ese jugador no está en tu clan');
  const { clans } = await getDb();
  await clans.updateOne({ _id: clan._id }, { $pull: { members: member, inviters: member } });
  await notify(member, `Te han expulsado del clan ${clan.name}`, 0, { kind: 'clans', text: `Te han expulsado del clan ${clan.name}.` });
}));
// Deja o quita a un miembro invitar a otros (ver el código y el enlace). Body: { id, allow }
router.post('/inviter', route(async (req) => {
  const clan = await myClan(req, { leader: true });
  const member = clan.members.slice(1).find((m) => String(m) === req.body?.id);
  if (!member) throw new UserError('Ese jugador no está en tu clan');
  const allow = req.body?.allow === true;
  const { clans } = await getDb();
  await clans.updateOne({ _id: clan._id }, allow ? { $addToSet: { inviters: member } } : { $pull: { inviters: member } });
  const text = allow ? `Ya puedes invitar a otros jugadores al clan ${clan.name}` : `Ya no puedes invitar a nadie al clan ${clan.name}`;
  await notify(member, `🚩 ${text}`, 0, { kind: 'clans', text: `${text}.` });
}));
// Body: { open }
router.post('/open', route(async (req) => {
  const clan = await myClan(req, { leader: true });
  const { clans } = await getDb();
  await clans.updateOne({ _id: clan._id }, { $set: { open: req.body?.open === true } });
}));
// Reparte el bote a partes iguales
router.post('/share', route(async (req) => {
  const clan = await myClan(req, { leader: true });
  const { clans, users } = await getDb();
  const part = Math.floor(clan.pot / clan.members.length);
  if (!part) throw new UserError('El bote está vacío');
  await clans.updateOne({ _id: clan._id }, { $inc: { pot: -part * clan.members.length } });
  await users.updateMany({ _id: { $in: clan.members } }, { $inc: { balance: part } });
  for (const member of clan.members.slice(1)) await notify(member, `🚩 Tu clan ha repartido el bote: recibes ${money(part)}`);
  return { amount: euros(part) };
}));

const side = ({ _id, name, tag, members }) => ({ clanId: _id, name, tag, members, points: 0 });
async function ensurePeace(clan) {
  const { wars } = await getDb();
  if (await wars.findOne({ status: 'active', 'sides.clanId': clan._id })) throw new UserError(`${clan.name} ya está en guerra`);
}
// Reta a otro clan. Body: { id, stake }, con lo que pone cada bote
router.post('/war', route(async (req) => {
  const clan = await myClan(req, { leader: true });
  const stake = parseAmount(req.body?.stake, { min: MIN_STAKE });
  const { clans, wars } = await getDb();
  const rival = await clans.findOne({ _id: String(req.body.id) });
  if (!rival || rival._id === clan._id) throw new UserError('Elige otro clan');
  if (clan.pot < stake) throw new UserError('En el bote de tu clan no hay suficiente');
  await ensurePeace(clan);
  if (await wars.findOne({ status: 'pending', 'sides.0.clanId': clan._id })) throw new UserError('Ya tenéis un reto sin contestar');
  await wars.insertOne({ _id: crypto.randomBytes(6).toString('hex'), status: 'pending', stake, sides: [side(clan), side(rival)], endsAt: Date.now() + ANSWER });
  await notify(rival.members[0], `🚩 El clan ${clan.name} os reta a una guerra de ${money(stake)}`, 0, {
    kind: 'clans', text: `El clan ${clan.name} reta a tu clan a una guerra de ${money(stake)}. Tienes 24 horas para aceptar o rechazar el reto.`,
  });
}));
async function pendingWar(req, clan) {
  const { wars } = await getDb();
  const war = await wars.findOne({ _id: String(req.body?.id), status: 'pending', endsAt: { $gt: Date.now() }, 'sides.clanId': clan._id });
  if (!war) throw new UserError('Ese reto ya no está');
  return war;
}
// Los puntos son lo que gasta en cajas quien estaba en el clan al empezar. Body: { id }
router.post('/war/accept', route(async (req) => {
  const clan = await myClan(req, { leader: true });
  const war = await pendingWar(req, clan);
  const { clans, wars } = await getDb();
  const rival = await clans.findOne({ _id: war.sides[0].clanId });
  if (rival._id === clan._id) throw new UserError('Tiene que aceptarlo el otro clan');
  await ensurePeace(clan);
  await ensurePeace(rival);
  for (const c of [rival, clan]) if (c.pot < war.stake) throw new UserError(`En el bote de ${c.name} no hay suficiente`);
  await clans.updateMany({ _id: { $in: [clan._id, rival._id] } }, { $inc: { pot: -war.stake } });
  await wars.updateOne({ _id: war._id }, { $set: { status: 'active', sides: [side(rival), side(clan)], endsAt: Date.now() + WAR } });
  for (const member of rival.members) await notify(member, `🚩 Empieza la guerra contra ${clan.name}: 24 horas para abrir más cajas que ellos`);
  announce(`Guerra de clanes: ${rival.name} contra ${clan.name}. Termina en 24 horas.`);
}));
// Retira un reto propio o rechaza el de otro. Body: { id }
router.post('/war/decline', route(async (req) => {
  const war = await pendingWar(req, await myClan(req, { leader: true }));
  const { wars } = await getDb();
  await wars.deleteOne({ _id: war._id });
}));

module.exports = { router, tagOf };
