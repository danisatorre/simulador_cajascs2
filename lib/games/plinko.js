// Plinko: cada bola rebota a izquierda o derecha en cada fila de clavos y la
// casilla en la que cae multiplica la apuesta
const crypto = require('crypto');
const express = require('express');
const { action } = require('../action');
const { UserError } = require('../errors');
const { parseAmount, charge, credit, euros } = require('../economy');
const { addXp } = require('../levels');
const { addPlays, asPlayer } = require('../feed');
const { emit } = require('../events');

const MIN_BET = 10; // céntimos por bola: con menos, el redondeo se comería los premios
const MAX_BALLS = 100; // por tirada
// Filas → riesgo → multiplicador de cada casilla, desde el borde hasta el centro.
// Todas las tablas devuelven de media entre el 94 y el 95 %.
const HALVES = {
  8: {
    low: [5.5, 2.1, 1.1, 0.9, 0.5],
    medium: [12.3, 2.9, 1.3, 0.7, 0.3],
    high: [28, 4, 1.3, 0.3, 0.2],
  },
  12: {
    low: [9, 3, 1.6, 1.3, 1.1, 0.92, 0.5],
    medium: [31, 10, 4, 1.9, 1.1, 0.6, 0.2],
    high: [165, 23, 8, 1.9, 0.7, 0.2, 0.1],
  },
  16: {
    low: [15, 8, 2, 1.4, 1.3, 1.2, 1.1, 0.9, 0.5],
    medium: [105, 39, 10, 5, 2.9, 1.5, 1, 0.4, 0.3],
    high: [1000, 120, 25, 9, 4, 1.9, 0.2, 0.2, 0.1],
  },
};
const mirror = (half) => [...half, ...half.slice(0, -1).reverse()];
const TABLES = Object.fromEntries(Object.entries(HALVES).map(([rows, risks]) => [
  rows, Object.fromEntries(Object.entries(risks).map(([risk, half]) => [risk, mirror(half)])),
]));

const router = express.Router();

router.get('/', (req, res) => res.json({ tables: TABLES, minBet: euros(MIN_BET), maxBalls: MAX_BALLS }));

router.post('/', action(async (req) => {
  const { amount, balls, rows, risk } = req.body || {};
  if (!Object.hasOwn(TABLES, rows) || !Object.hasOwn(TABLES[rows], risk)) throw new UserError('Elige las filas y el riesgo');
  if (!Number.isInteger(balls) || balls < 1 || balls > MAX_BALLS) throw new UserError(`Tira entre 1 y ${MAX_BALLS} bolas`);
  const cents = parseAmount(amount);
  if (cents < MIN_BET) throw new UserError('La apuesta mínima es de 0,10 € por bola');
  const table = TABLES[rows][risk];
  const drops = Array.from({ length: balls }, () => {
    const path = Array.from({ length: Number(rows) }, () => crypto.randomInt(0, 2)); // 1: a la derecha
    const slot = path.reduce((s, d) => s + d, 0);
    return { path, slot, multiplier: table[slot], cents: Math.floor(cents * table[slot] + 1e-6) };
  });
  await charge(req.user._id, cents * balls);
  const won = drops.reduce((s, d) => s + d.cents, 0);
  await credit(req.user._id, won);
  await addXp(req.user._id, cents * balls);
  // Hasta que cae la última bola (mismos tiempos que en public/games/plinko.js)
  const falling = (balls - 1) * Math.min(180, 4000 / balls) + (Number(rows) + 1) * 130;
  addPlays(asPlayer(req.user), [{ game: 'Plinko', note: balls > 1 ? `${balls} bolas` : `×${drops[0].multiplier.toLocaleString('es-ES')}`, amount: euros(won), win: won >= cents * balls }], falling);
  await emit(req.user, 'bet', { game: 'plinko', balls, win: won >= cents * balls, multiplier: Math.max(...drops.map((d) => d.multiplier)), delay: falling });
  return { drops: drops.map(({ cents: payout, ...d }) => ({ ...d, payout: euros(payout) })) };
}, { prices: false }));

module.exports = router;
