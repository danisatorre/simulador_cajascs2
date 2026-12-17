// Todos los juegos en una sola página
import { app } from '../core.js';

const GAMES = [
  ['upgrader', '⬆️', 'Upgrader', 'Cambia tus skins por una mejor, con más o menos probabilidad.'],
  ['contract', '📝', 'Contratos', 'Diez skins de un grado por una del siguiente.'],
  ['crash', '📈', 'Crash', 'Retírate antes de que se estrelle el multiplicador.'],
  ['plinko', '🔻', 'Plinko', 'Suelta bolas entre los clavos, hasta ×1000.'],
  ['roulette', '🎡', 'Ruleta', 'Apuesta skins o saldo al rojo, al negro o al verde.'],
  ['jackpot', '💰', 'Bote', 'Todos meten skins y uno se las lleva todas.'],
  ['hilo', '🃏', '¿Más cara o más barata?', 'Gratis. Adivina el precio y gana hasta 20 € al día.'],
  ['quiz', '🧠', 'Quiz de CS2', 'Gratis. Reconoce skins y desgastes, hasta 20 € al día.'],
  ['gallina', '🐔', 'La gallina', 'Gratis y sin límite, pero difícil.'],
];

export function games() {
  app.innerHTML = `
    <div class="page-head"><div><h1>Juegos</h1><p>Con tus skins, con tu saldo o gratis.</p></div></div>
    <div class="hub">${GAMES.map(([page, icon, name, text]) => `
      <a class="hub-card" href="#/${page}"><i aria-hidden="true">${icon}</i><b>${name}</b><span>${text}</span></a>`).join('')}</div>`;
}
