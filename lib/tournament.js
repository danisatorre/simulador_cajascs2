// Torneo semanal: todos abren las mismas cajas y gana quien saque la skin más cara. Cada uno se
// queda sus skins, y el suplemento que se paga por entrar va al bote.
const express = require('express');
const { getDb } = require('./db');
const { boxes, roll } = require('./catalog');
const { boxCost } = require('./shop');
const { withPrice, refreshPrices } = require('./prices');
const { action } = require('./action');
const { UserError } = require('./errors');
const { charge, refund, addItems, ensureRoom, centsOf, euros, withLock } = require('./economy');
const { addXp } = require('./levels');
const { emit } = require('./events');
const { weekKey, weekLeft, pickFor } = require('./calendar');
const { notify, money } = require('./notices');
const { announce } = require('./chat');
const { addPlays, asPlayer } = require('./feed');
const live = require('./live');

const OPENINGS = 10;
const EXTRA = 0.25; // suplemento, sobre lo que cuestan las cajas
const HOUSE = 5000; // céntimos que pone la web si compiten al menos dos
const BOX = [100, 600]; // precio de las cajas entre las que se elige, en céntimos

// { _id: semana, boxId, extra, players: [{ userId, username, item, cents }], done }, o null sin precios
async function current() {
  const { tournaments } = await getDb();
  const week = weekKey();
  const found = await tournaments.findOne({ _id: week });
  if (found) return found;
  await refreshPrices();
  const options = [...boxes.values()].filter((b) => b.kind === 'case' && boxCost(b) >= BOX[0] && boxCost(b) <= BOX[1]);
  if (!options.length) return null;
  const box = pickFor(`tournament:${week}`, options);
  const extra = Math.ceil(boxCost(box) * OPENINGS * EXTRA);
  await tournaments.updateOne({ _id: week }, { $setOnInsert: { boxId: box.id, extra, players: [], done: false } }, { upsert: true });
  return tournaments.findOne({ _id: week });
}
const potOf = ({ players, extra }) => extra * players.length + (players.length > 1 ? HOUSE : 0);
// En un empate gana quien lo consiguió antes
const ranking = (players) => [...players].sort((a, b) => b.cents - a.cents);
const entryCost = (t) => boxCost(boxes.get(t.boxId)) * OPENINGS + t.extra;

// Cierra los de semanas anteriores. Con un solo participante, recupera su suplemento.
async function settle() {
  const { tournaments, users } = await getDb();
  for (;;) {
    const ended = await tournaments.findOneAndUpdate({ _id: { $lt: weekKey() }, done: false }, { $set: { done: true } });
    if (!ended) return;
    const [winner] = ranking(ended.players);
    if (!winner) continue;
    const pot = potOf(ended);
    await users.updateOne({ _id: winner.userId }, { $inc: { balance: pot } });
    if (ended.players.length < 2) {
      await notify(winner.userId, `Nadie más se apuntó al torneo: se te devuelven los ${money(pot)} del suplemento`);
      continue;
    }
    await notify(winner.userId, `🏆 ¡Has ganado el torneo semanal! Te llevas ${money(pot)}`);
    addPlays(winner, [{ game: 'Torneo', note: 'ganado', amount: euros(pot), win: true }]);
    announce(`${winner.username} ha ganado el torneo semanal con ${winner.item.name} y se lleva ${money(pot)}.`);
    await emit(winner, 'tournament');
    live.publish('world');
  }
}
setInterval(() => settle().catch((err) => console.error('Error cerrando el torneo:', err.message)), 60 * 1000).unref();

const row = ({ userId, username, item, cents }) => ({ id: String(userId), username, item, value: euros(cents) });
async function tournamentView() {
  const t = await current();
  const box = t && boxes.get(t.boxId);
  if (!box || boxCost(box) == null) return null;
  const { tournaments } = await getDb();
  const last = await tournaments.findOne({ done: true, 'players.1': { $exists: true } }, { sort: { _id: -1 } });
  return {
    box: { id: box.id, name: box.name, image: box.image },
    openings: OPENINGS,
    cost: euros(entryCost(t)),
    extra: euros(t.extra),
    pot: euros(t.extra * t.players.length + HOUSE),
    endsIn: weekLeft(),
    players: ranking(t.players).map(row),
    last: last && { ...row(ranking(last.players)[0]), pot: euros(potOf(last)) },
  };
}

const router = express.Router();

// Body: { cost }, con el precio que se ha visto
router.post('/enter', action((req) => withLock('tournament', async () => {
  const userId = req.user._id;
  const t = await current();
  if (!t) throw new UserError('El torneo no está disponible ahora mismo');
  if (t.players.some((p) => p.userId.equals(userId))) throw new UserError('Ya has participado en el torneo de esta semana');
  const box = boxes.get(t.boxId);
  const cents = entryCost(t);
  if (cents !== Math.round(req.body?.cost * 100)) throw new UserError('El precio ha cambiado. Recarga la página.');
  await ensureRoom(userId, OPENINGS);
  await charge(userId, cents, { opened: OPENINGS, spent: true });
  const results = Array.from({ length: OPENINGS }, () => roll(box));
  const won = results.map(withPrice);
  const best = won.reduce((a, b) => (centsOf(b) > centsOf(a) ? b : a));
  const { tournaments } = await getDb();
  const { matchedCount } = await tournaments.updateOne(
    { _id: t._id, done: false },
    { $push: { players: { userId, username: req.user.username, item: best, cents: centsOf(best) } } },
  );
  if (!matchedCount) {
    await refund(userId, cents, OPENINGS);
    throw new UserError('El torneo acaba de terminar');
  }
  await addItems(userId, results);
  const spent = cents - t.extra; // el suplemento vuelve a los jugadores: no da experiencia
  await addXp(userId, spent);
  addPlays(asPlayer(req.user), [{ game: 'Torneo', item: best }]);
  await emit(req.user, 'open', { items: won, cents: spent, paid: true });
  live.publish('world');
  return { results: won };
})));

module.exports = { router, tournamentView };
