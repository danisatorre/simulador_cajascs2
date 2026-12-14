// Crash: una ronda compartida por todos. El multiplicador sube hasta que se
// estrella; quien se retira antes cobra su apuesta multiplicada.
const express = require('express');
const { rand } = require('../catalog');
const { getDb } = require('../db');
const { action } = require('../action');
const { UserError } = require('../errors');
const { parseAmount, charge, credit, euros } = require('../economy');
const { addXp } = require('../levels');
const { addPlays } = require('../feed');
const { emit } = require('../events');
const live = require('../live');

const RETURN = 0.95;
const GROWTH = 0.00009; // por ms: ×2 a los 7,7 s
const COUNTDOWN = 8000;
const PAUSE = 4000;
const MAX_CRASH = 1000;

// phase: idle (esperando la primera apuesta) → countdown → running → crashed
const round = { phase: 'idle', at: 0, crash: null, bets: new Map() };
const history = [];

// P(llegar a m) = 0,95 / m: de media se devuelve lo mismo sea cual sea la estrategia
const drawCrash = () => Math.min(MAX_CRASH, Math.max(1, Math.floor((100 * RETURN) / (1 - rand())) / 100));
const multiplierAt = (ms) => Math.floor(100 * Math.exp(GROWTH * ms) + 1e-6) / 100;
const payoutOf = (bet) => Math.floor(bet.cents * bet.cashout + 1e-6);

live.defineTopic('crash', () => ({
  phase: round.phase,
  elapsed: Date.now() - round.at,
  countdown: COUNTDOWN,
  growth: GROWTH,
  crash: round.phase === 'crashed' ? round.crash : null,
  bets: [...round.bets.values()].map((b) => ({ id: String(b.userId), username: b.username, amount: euros(b.cents), cashout: b.cashout })),
  history,
}));
const publish = () => live.publish('crash');
const logError = (err) => console.error('Error en crash:', err);

function setPhase(phase) {
  round.phase = phase;
  round.at = Date.now();
}
const crashTime = () => Math.log(round.crash) / GROWTH; // ms desde el inicio

function startCountdown() {
  setPhase('countdown');
  setTimeout(startRun, COUNTDOWN);
}
function startRun() {
  round.crash = drawCrash();
  setPhase('running');
  publish();
  const timer = setInterval(() => {
    const elapsed = Date.now() - round.at;
    const crashed = elapsed >= crashTime();
    const reached = crashed ? round.crash : multiplierAt(elapsed);
    for (const bet of round.bets.values()) {
      if (!bet.cashout && bet.auto && bet.auto <= reached) pay(bet, bet.auto).then(publish).catch(logError);
    }
    if (crashed) {
      clearInterval(timer);
      endRun();
    }
  }, 50);
}
function endRun() {
  setPhase('crashed');
  history.unshift(round.crash);
  history.length = Math.min(history.length, 15);
  const losers = [...round.bets.values()].filter((b) => !b.cashout);
  for (const b of losers) addPlays(b, [{ game: 'Crash', amount: -euros(b.cents), win: false }]);
  const lost = losers.map((b) => b.holdId);
  getDb().then(({ holds }) => holds.deleteMany({ _id: { $in: lost } })).catch(logError);
  publish();
  setTimeout(() => {
    round.bets = new Map();
    setPhase('idle');
    publish();
  }, PAUSE);
}
async function pay(bet, multiplier) {
  bet.cashout = multiplier; // antes de cualquier await: evita cobrar dos veces
  const { holds } = await getDb();
  await holds.deleteOne({ _id: bet.holdId });
  await credit(bet.userId, payoutOf(bet));
  addPlays(bet, [{ game: 'Crash', note: `×${multiplier.toLocaleString('es-ES')}`, amount: euros(payoutOf(bet)), win: true }]);
  await emit(bet, 'bet', { game: 'crash', win: true, multiplier });
}

const router = express.Router();

router.post('/bet', action(async (req) => {
  const cents = parseAmount(req.body?.amount);
  const auto = req.body?.auto == null ? null : Math.floor(Number(req.body.auto) * 100 + 1e-6) / 100;
  if (auto != null && !(auto >= 1.01 && auto <= MAX_CRASH)) throw new UserError(`La retirada automática debe estar entre 1,01 y ${MAX_CRASH}`);
  const userId = req.user._id;
  const key = String(userId);
  const check = () => {
    if (round.phase !== 'idle' && round.phase !== 'countdown') throw new UserError('La ronda ya ha empezado. Espera a la siguiente.');
    if (round.bets.has(key)) throw new UserError('Ya has apostado en esta ronda');
  };
  check();
  await charge(userId, cents);
  // Queda anotada: si el servidor se reinicia a mitad de ronda, se devuelve
  const { holds } = await getDb();
  const { insertedId } = await holds.insertOne({ userId, cents });
  try {
    check(); // la ronda puede haber empezado mientras se cobraba
  } catch (err) {
    await holds.deleteOne({ _id: insertedId });
    await credit(userId, cents);
    throw err;
  }
  round.bets.set(key, { userId, username: req.user.username, cents, auto, cashout: null, holdId: insertedId });
  if (round.phase === 'idle') startCountdown();
  publish();
  await addXp(userId, cents);
}, { prices: false }));

router.post('/cashout', action(async (req) => {
  const bet = round.bets.get(String(req.user._id));
  const elapsed = Date.now() - round.at;
  if (round.phase !== 'running' || !bet || bet.cashout || elapsed >= crashTime()) throw new UserError('Ya no puedes retirarte');
  await pay(bet, multiplierAt(elapsed));
  publish();
  return { multiplier: bet.cashout, payout: euros(payoutOf(bet)) };
}, { prices: false }));

module.exports = router;
