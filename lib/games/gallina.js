// La gallina: juego de habilidad gratis y sin límite de partidas. El navegador
// envía las pulsaciones, no la puntuación: aquí se repite la partida para saberla.
const crypto = require('crypto');
const express = require('express');
const { getDb } = require('../db');
const { action } = require('../action');
const { UserError } = require('../errors');
const { credit, euros } = require('../economy');
const { addPlays, asPlayer } = require('../feed');
const { emit } = require('../events');

const FREE_SCORE = 10; // los primeros obstáculos no dan nada
const PER_POINT = 5; // céntimos por cada uno de los siguientes
const MARGIN = 15; // pasos de más que se admiten por el redondeo del reloj

const sim = import('../../public/games/gallina-sim.mjs');
const rewardFor = (score) => Math.max(0, score - FREE_SCORE) * PER_POINT;

// Partida en curso de cada usuario. Una sola: empezar otra anula la anterior.
const runs = new Map();

async function replay({ seed, startedAt }, flaps) {
  const { createGame, step, TICKS } = await sim;
  const limit = ((Date.now() - startedAt) / 1000) * TICKS + MARGIN;
  const valid = Array.isArray(flaps) && flaps.every((t, i) => Number.isInteger(t) && t >= 0 && t <= limit && (!i || t > flaps[i - 1]));
  if (!valid) throw new UserError('Partida no válida');
  const game = createGame(seed);
  // Termina siempre: sin más pulsaciones, la gallina cae al suelo
  for (let i = 0; !game.dead; ) {
    const flap = flaps[i] === game.tick;
    if (flap) i++;
    step(game, flap);
  }
  if (game.tick > limit) throw new UserError('Partida no válida'); // más rápida que el reloj
  return game.score;
}

const router = express.Router();

router.post('/start', action(async (req) => {
  const run = { seed: crypto.randomInt(0, 2 ** 31), startedAt: Date.now() };
  runs.set(String(req.user._id), run);
  return { seed: run.seed, best: req.user.gallinaBest || 0, freeScore: FREE_SCORE, perPoint: euros(PER_POINT) };
}, { prices: false }));

router.post('/finish', action(async (req) => {
  const userId = req.user._id;
  const key = String(userId);
  const run = runs.get(key);
  if (!run || run.seed !== req.body?.seed) throw new UserError('Esa partida ya no vale: has empezado otra o se ha reiniciado el servidor');
  runs.delete(key); // cada partida se cobra una sola vez
  const score = await replay(run, req.body.flaps);
  const reward = rewardFor(score);
  const { users } = await getDb();
  await users.updateOne({ _id: userId }, { $max: { gallinaBest: score } });
  await credit(userId, reward);
  if (reward) addPlays(asPlayer(req.user), [{ game: 'Gallina', note: `${score} obstáculos`, amount: euros(reward), win: true }]);
  await emit(req.user, 'gallina', { score });
  return { score, reward: euros(reward) };
}, { prices: false }));

module.exports = router;
