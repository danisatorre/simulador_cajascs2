// Bote: cada uno mete skins y su probabilidad es su parte del valor total.
// El ganador se lleva todas.
const crypto = require('crypto');
const express = require('express');
const { getDb } = require('../db');
const { withPrice } = require('../prices');
const { action } = require('../action');
const { UserError } = require('../errors');
const { pickPriced, sumCents, euros } = require('../economy');
const { addPlays } = require('../feed');
const live = require('../live');

const COUNTDOWN = 30000;
const SPIN = 12000; // giro de la ruleta más el rato que se enseña el resultado
const REVEAL = 7000; // solo el giro
const MAX_ITEMS = 50;

// phase: waiting → countdown (2 o más jugadores) → spinning
const newRound = () => ({ phase: 'waiting', at: 0, players: new Map(), result: null });
let round = newRound();
let last = null;

const totalOf = (players) => players.reduce((s, p) => s + p.cents, 0);

live.defineTopic('jackpot', () => {
  const players = [...round.players.values()];
  const total = totalOf(players);
  return {
    phase: round.phase,
    elapsed: Date.now() - round.at,
    countdown: COUNTDOWN,
    total: euros(total),
    maxItems: MAX_ITEMS,
    players: players.map((p) => ({ id: String(p.userId), username: p.username, value: euros(p.cents), chance: p.cents / total, items: p.items })),
    result: round.result,
    last,
  };
});
const publish = () => live.publish('jackpot');

async function spin() {
  const players = [...round.players.values()];
  const total = totalOf(players);
  const ticket = crypto.randomInt(0, total);
  let sum = 0;
  const winner = players.find((p) => (sum += p.cents) > ticket);
  round.phase = 'spinning';
  round.at = Date.now();
  round.result = { winner: winner.username, winnerId: String(winner.userId), landing: (ticket + 0.5) / total };
  publish();
  addPlays(winner, [{ game: 'Bote', note: `con un ${Math.round((winner.cents / total) * 100)} %`, amount: euros(total), win: true }], REVEAL);
  setTimeout(() => {
    last = { winner: winner.username, total: euros(total), chance: winner.cents / total };
    round = newRound();
    publish();
  }, SPIN);
  try {
    const { items } = await getDb();
    for (const p of players) {
      await items.updateMany(
        { userId: p.userId, uid: { $in: p.items.map((it) => it.uid) } },
        { $set: { userId: winner.userId, openedAt: Date.now() }, $unset: { hold: '' } },
      );
    }
  } catch (err) {
    // Lo no entregado sigue retenido a nombre de su dueño y se libera al reiniciar
    console.error('Error repartiendo el bote:', err);
  }
}

const router = express.Router();

router.post('/deposit', action(async (req) => {
  const userId = req.user._id;
  const key = String(userId);
  const current = round;
  if (current.phase === 'spinning') throw new UserError('La ruleta está girando. Espera a la siguiente ronda.');
  const already = current.players.get(key)?.items.length || 0;
  if (already >= MAX_ITEMS) throw new UserError(`Máximo ${MAX_ITEMS} skins por ronda`);
  const staked = await pickPriced(userId, req.body?.uids, { max: MAX_ITEMS - already });
  const { items } = await getDb();
  const filter = { _id: { $in: staked.map((it) => it._id) } };
  await items.updateMany(filter, { $set: { hold: 'jackpot' } });
  if (round !== current || current.phase === 'spinning') {
    await items.updateMany(filter, { $unset: { hold: '' } });
    throw new UserError('La ronda se ha cerrado. Espera a la siguiente.');
  }
  const player = current.players.get(key) || { userId, username: req.user.username, cents: 0, items: [] };
  player.cents += sumCents(staked);
  player.items.push(...staked.map(({ _id, userId: _owner, ...it }) => withPrice(it)));
  current.players.set(key, player);
  if (current.phase === 'waiting' && current.players.size > 1) {
    current.phase = 'countdown';
    current.at = Date.now();
    setTimeout(spin, COUNTDOWN);
  }
  publish();
}));

// Mientras no haya rival se pueden recuperar las skins
router.post('/withdraw', action(async (req) => {
  const key = String(req.user._id);
  const player = round.players.get(key);
  if (round.phase !== 'waiting' || !player) throw new UserError('Ya no puedes retirar tus skins');
  round.players.delete(key);
  const { items } = await getDb();
  await items.updateMany({ userId: player.userId, uid: { $in: player.items.map((it) => it.uid) } }, { $unset: { hold: '' } });
  publish();
}));

module.exports = router;
