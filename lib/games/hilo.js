// ¿Más cara o más barata?: gratis e infinito. Cada acierto seguido da más saldo,
// con un máximo al día porque los precios se pueden consultar.
const express = require('express');
const { pick, rand } = require('../catalog');
const { getDb } = require('../db');
const { variants } = require('../shop');
const { action } = require('../action');
const { UserError } = require('../errors');
const { euros } = require('../economy');
const { addPlays, asPlayer } = require('../feed');
const { emit } = require('../events');

const STEP = 5; // céntimos por cada acierto de la racha
const MAX_REWARD = 50; // céntimos por acierto
const DAILY_MAX = 2000; // céntimos
const MIN_PRICE = 1; // €, para dejar fuera las skins que valen casi lo mismo
const MIN_RATIO = 1.08; // diferencia mínima entre las dos
// La diferencia máxima baja con la racha: cada vez es más difícil
const maxRatio = (streak) => Math.max(1.5, 6 - streak * 0.3);

const today = () => new Date().toDateString();
const rewardFor = (streak, earned) => Math.max(0, Math.min(streak * STEP, MAX_REWARD, DAILY_MAX - earned));

const pool = () => variants().filter((v) => v.type === 'skin' && v.price >= MIN_PRICE);
const card = ({ id, type, name, image, rarity, phase, stattrak, souvenir, wear, wearShort, price }) => (
  { id, type, name, image, rarity, phase, stattrak, souvenir, wear, wearShort, price });

// Primero se sortea si será más cara o más barata: así el precio que se ve no da pistas
function rival(left, streak) {
  const ratio = maxRatio(streak);
  const list = pool().filter((v) => v.id !== left.id);
  const up = list.filter((v) => v.price >= left.price * MIN_RATIO && v.price <= left.price * ratio);
  const down = list.filter((v) => v.price <= left.price / MIN_RATIO && v.price >= left.price / ratio);
  const side = rand() < 0.5 ? up : down;
  const options = [side, up, down].find((l) => l.length);
  return options && card(pick(options));
}
// Empieza con una skin que tenga rival (las más caras pueden quedarse solas)
function pair(streak, left) {
  for (let i = 0; i < 100; i++) {
    const first = left || card(pick(pool()));
    const right = rival(first, streak);
    if (right) return { left: first, right };
    left = null;
  }
  throw new UserError('No hay suficientes skins con precio ahora mismo', 503);
}

// Lo que ve el navegador: nunca el precio de la segunda
function view({ round, left, right, streak, best, day, earned }) {
  const { price, ...hidden } = right;
  const won = day === today() ? earned : 0;
  return {
    round, left, right: hidden, streak, best,
    next: euros(rewardFor(streak + 1, won)), earned: euros(won), dailyMax: euros(DAILY_MAX),
  };
}

const router = express.Router();

// La partida se guarda en la cuenta: recargar la página no cambia las skins
router.post('/', action(async (req) => {
  const { users } = await getDb();
  const filter = { _id: req.user._id };
  let { hilo } = await users.findOne(filter);
  if (!hilo) {
    hilo = { round: 1, ...pair(0), streak: 0, best: 0, day: today(), earned: 0 };
    await users.updateOne(filter, { $set: { hilo } });
  }
  return { game: view(hilo) };
}));

router.post('/guess', action(async (req) => {
  const { round, higher } = req.body || {};
  if (typeof higher !== 'boolean') throw new UserError('Elige más cara o más barata');
  const { users } = await getDb();
  const filter = { _id: req.user._id };
  const { hilo } = await users.findOne(filter);
  // Evita que un doble clic u otra pestaña responda a la pareja siguiente
  if (!hilo || hilo.round !== round) throw new UserError('Esa ronda ya ha terminado. Recarga la página.');

  const { left, right } = hilo;
  const correct = right.price > left.price === higher;
  const earned = hilo.day === today() ? hilo.earned : 0;
  const streak = correct ? hilo.streak + 1 : 0;
  const reward = correct ? rewardFor(streak, earned) : 0;
  const next = {
    round: round + 1,
    ...pair(streak, correct ? right : null),
    streak,
    best: Math.max(hilo.best, streak),
    day: today(),
    earned: earned + reward,
  };
  await users.updateOne(filter, { $set: { hilo: next }, $inc: { balance: reward } });
  if (!correct && hilo.streak) addPlays(asPlayer(req.user), [{ game: 'Hi-Lo', note: `racha de ${hilo.streak}` }]);
  await emit(req.user, 'hilo', { streak });
  return { correct, price: right.price, reward: euros(reward), lost: correct ? 0 : hilo.streak, game: view(next) };
}));

module.exports = router;
