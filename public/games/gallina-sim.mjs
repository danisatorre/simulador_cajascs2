// Reglas del juego de la gallina. Las ejecutan el navegador, para jugar, y el
// servidor, que repite la partida para comprobar la puntuación. Tienen que dar
// exactamente lo mismo: sin reloj, sin Math.random y solo con sumas y productos.
export const WIDTH = 600;
export const HEIGHT = 500;
export const TICKS = 60; // pasos por segundo
export const BIRD_X = 140;
export const RADIUS = 13;
export const COLUMN = 60; // ancho de las cajas
export const GRENADE = 12;

const SPACING = 250;
const GRAVITY = 0.45;
const FLAP = -7.6;
const MAX_FALL = 11;
// Cada columna es un poco más difícil que la anterior, sin final
const gapOf = (i) => Math.max(112, 165 - i * 1.5);
const speedOf = (score) => 3.2 + score * 0.035;

// Números pseudoaleatorios a partir de la semilla (mulberry32)
function random(game) {
  game.rng = (game.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(game.rng ^ (game.rng >>> 15), 1 | game.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createGame(seed) {
  return { rng: seed | 0, tick: 0, y: HEIGHT / 2, v: 0, count: 0, center: HEIGHT / 2, next: WIDTH + 60, columns: [], grenades: [], score: 0, dead: false };
}

function addColumn(game) {
  const i = game.count++;
  const gap = gapOf(i);
  const margin = gap / 2 + 30;
  const center = game.center + (random(game) * 2 - 1) * 170;
  game.center = Math.min(HEIGHT - margin, Math.max(margin, center));
  game.columns.push({ x: game.next, top: game.center - gap / 2, bottom: game.center + gap / 2 });
  // Desde la quinta columna, a veces hay una granada entre una y otra
  const lucky = random(game) < 0.4;
  const y = 60 + random(game) * (HEIGHT - 120);
  if (i >= 4 && lucky) game.grenades.push({ x: game.next + COLUMN + (SPACING - COLUMN) / 2, y });
  game.next += SPACING;
}

function hitsBox(y, left, top, bottom) {
  const dx = BIRD_X - Math.min(left + COLUMN, Math.max(left, BIRD_X));
  const dy = y - Math.min(bottom, Math.max(top, y));
  return dx * dx + dy * dy < RADIUS * RADIUS;
}

export function step(game, flap) {
  if (game.dead) return;
  game.tick++;
  game.v = flap ? FLAP : Math.min(MAX_FALL, game.v + GRAVITY);
  game.y += game.v;
  if (game.y < RADIUS) { game.y = RADIUS; game.v = 0; }

  const speed = speedOf(game.score);
  game.next -= speed;
  for (const o of game.columns) o.x -= speed;
  for (const o of game.grenades) o.x -= speed;
  while (game.next < WIDTH + 60) addColumn(game);
  if (game.columns[0]?.x < -COLUMN) game.columns.shift();
  if (game.grenades[0]?.x < -GRENADE) game.grenades.shift();

  for (const o of game.columns) {
    if (hitsBox(game.y, o.x, -HEIGHT, o.top) || hitsBox(game.y, o.x, o.bottom, HEIGHT * 2)) game.dead = true;
    if (!o.passed && o.x + COLUMN < BIRD_X - RADIUS) { o.passed = true; game.score++; }
  }
  for (const { x, y } of game.grenades) {
    const reach = RADIUS + GRENADE;
    if ((x - BIRD_X) * (x - BIRD_X) + (y - game.y) * (y - game.y) < reach * reach) game.dead = true;
  }
  if (game.y > HEIGHT - RADIUS) game.dead = true;
}
