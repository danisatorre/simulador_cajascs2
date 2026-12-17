// Mini ruleta: se apuestan skins o saldo a un color y se gana saldo
const crypto = require('crypto');
const express = require('express');
const { action } = require('../action');
const { UserError } = require('../errors');
const {
  pickPriced, removeItems, parseAmount, charge, credit, sumCents, euros,
} = require('../economy');
const { addXp } = require('../levels');
const { addPlays, asPlayer } = require('../feed');
const { emit } = require('../events');

// 15 casillas: 1 verde, 7 rojas y 7 negras. Devuelve de media el 93 %.
const PAYS = { red: 2, black: 2, green: 14 };
const SLOTS = ['green', ...Array.from({ length: 14 }, (_, i) => (i % 2 ? 'black' : 'red'))];

const SPIN = 5500; // giro en el navegador

const router = express.Router();
router.post('/', action(async (req) => {
  const { uids, amount, color } = req.body || {};
  if (!Object.hasOwn(PAYS, color)) throw new UserError('Elige un color');
  // Con «amount» se apuesta saldo; si no, las skins elegidas
  const staked = amount === undefined ? await pickPriced(req.user._id, uids) : null;
  const bet = staked ? sumCents(staked) : parseAmount(amount);
  const slot = crypto.randomInt(0, SLOTS.length);
  const payout = SLOTS[slot] === color ? bet * PAYS[color] : 0;
  if (staked) await removeItems(staked);
  else await charge(req.user._id, bet);
  await credit(req.user._id, payout);
  await addXp(req.user._id, bet);
  addPlays(asPlayer(req.user), [{ game: 'Ruleta', amount: euros(payout || -bet), win: payout > 0 }], SPIN);
  await emit(req.user, 'bet', { game: 'roulette', win: payout > 0, delay: SPIN });
  return { slot, color: SLOTS[slot], bet: euros(bet), payout: euros(payout) };
}));
module.exports = router;
