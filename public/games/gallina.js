import { $, app, euro, post, user, setUser, goLogin, load, onLeave, showError, tick, loseSound, revealSound } from '../core.js';
import { WIDTH, HEIGHT, TICKS, BIRD_X, COLUMN, GRENADE, createGame, step } from './gallina-sim.mjs';

/* ---------- Dibujo ---------- */
function drawCrates(ctx, x, from, to, up) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, from, COLUMN, to - from); ctx.clip();
  // Las cajas se apilan desde el hueco hacia fuera
  for (let k = 0; k * COLUMN < to - from; k++) {
    const y = up ? to - (k + 1) * COLUMN : from + k * COLUMN;
    ctx.fillStyle = '#8a6335'; ctx.fillRect(x, y, COLUMN, COLUMN);
    ctx.strokeStyle = '#5f4221'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x + 6, y + 6); ctx.lineTo(x + COLUMN - 6, y + COLUMN - 6); ctx.stroke();
    ctx.strokeStyle = '#a97c46'; ctx.lineWidth = 7; ctx.strokeRect(x + 3.5, y + 3.5, COLUMN - 7, COLUMN - 7);
    ctx.strokeStyle = '#4a3319'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 0.75, y + 0.75, COLUMN - 1.5, COLUMN - 1.5);
  }
  ctx.restore();
}
function drawGrenade(ctx, { x, y }, time) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(Math.sin(time * 4) * 0.4);
  ctx.fillStyle = '#4d6b3a'; ctx.beginPath(); ctx.ellipse(0, 2, GRENADE - 2, GRENADE, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2f4423'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-9, 2); ctx.lineTo(9, 2); ctx.moveTo(0, -9); ctx.lineTo(0, 13); ctx.stroke();
  ctx.fillStyle = '#9aa0a8'; ctx.fillRect(-4, -15, 8, 6); ctx.fillRect(3, -14, 4, 13);
  ctx.strokeStyle = '#e4ae39'; ctx.beginPath(); ctx.arc(-7, -13, 3.5, 0, 7); ctx.stroke();
  ctx.restore();
}
function drawChicken(ctx, { y, v, dead }, time) {
  ctx.save();
  ctx.translate(BIRD_X, y); ctx.rotate(dead ? 1.4 : Math.max(-0.4, Math.min(0.9, v * 0.07)));
  ctx.strokeStyle = '#e08a2c'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-3, 11); ctx.lineTo(-5, 18); ctx.moveTo(3, 11); ctx.lineTo(1, 18); ctx.stroke();
  ctx.fillStyle = '#d9d4c8'; ctx.beginPath(); ctx.moveTo(-10, -2); ctx.lineTo(-22, -11); ctx.lineTo(-19, 5); ctx.fill();
  ctx.fillStyle = '#f7f4ec'; ctx.beginPath(); ctx.ellipse(-1, 1, 15, 12, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(11, -8, 7.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#d8343a'; ctx.beginPath(); ctx.arc(8, -16, 3, 0, 7); ctx.arc(12, -17, 3, 0, 7); ctx.arc(16, -2, 2.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#e4ae39'; ctx.beginPath(); ctx.moveTo(17, -11); ctx.lineTo(25, -7); ctx.lineTo(17, -4); ctx.fill();
  ctx.fillStyle = '#17181c'; ctx.beginPath(); ctx.arc(13, -10, 1.6, 0, 7); ctx.fill();
  const wing = v < 0 ? -9 : 5 + Math.sin(time * 18) * 2;
  ctx.fillStyle = '#cfc9ba'; ctx.beginPath(); ctx.moveTo(4, 0); ctx.quadraticCurveTo(-4, wing * 1.6, -13, wing); ctx.quadraticCurveTo(-8, 5, 4, 0); ctx.fill();
  ctx.restore();
}
function drawScene(ctx, game, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#27324a'); sky.addColorStop(0.7, '#8c6a4c'); sky.addColorStop(1, '#b98f58');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  // Muros del fondo
  const shift = (game.tick * 0.8) % 240;
  ctx.fillStyle = 'rgba(48, 36, 30, .45)';
  for (let x = -shift; x < WIDTH; x += 240) {
    ctx.fillRect(x, HEIGHT - 150, 130, 150); ctx.fillRect(x + 130, HEIGHT - 95, 110, 95); ctx.fillRect(x + 20, HEIGHT - 185, 45, 40);
  }
  for (const o of game.columns) { drawCrates(ctx, o.x, 0, o.top, true); drawCrates(ctx, o.x, o.bottom, HEIGHT, false); }
  for (const o of game.grenades) drawGrenade(ctx, o, time);
  drawChicken(ctx, game, time);
  ctx.fillStyle = '#fff'; ctx.font = '700 44px Inter, sans-serif'; ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0, 0, 0, .6)'; ctx.shadowBlur = 8;
  ctx.fillText(game.score, WIDTH / 2, 64);
  ctx.shadowBlur = 0;
}

/* ---------- Partida ---------- */
export async function gallina() {
  if (!user) { goLogin(); return; }
  app.innerHTML = '<p class="empty">Cargando partida…</p>';
  let info = await load(post('/api/gallina/start'));
  let { best } = info;
  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1>La gallina</h1>
        <p>Gratis y sin límite, pero cada vez más difícil. Ganas ${euro(info.perPoint)} por obstáculo a partir del ${info.freeScore + 1}.</p>
      </div>
      <div class="muted">Tu récord: <b id="best">${best}</b></div>
    </div>
    <div class="gallina" id="board">
      <canvas id="canvas"></canvas>
      <div class="gallina-text" id="text" role="status"></div>
      <button type="button" class="btn ghost small gallina-expand" id="expand"></button>
    </div>
    <p class="center muted">Toca la pantalla, haz clic o pulsa espacio para volar.</p>`;
  const board = $('#board');
  const canvas = $('#canvas');
  const ctx = canvas.getContext('2d');
  // Se dibuja a la resolución con la que se ve, para que ampliado no salga borroso
  const resize = () => {
    if (!canvas.clientWidth) return;
    const scale = (canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1)) / WIDTH;
    canvas.width = Math.round(WIDTH * scale); canvas.height = Math.round(HEIGHT * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawScene(ctx, game, performance.now() / 1000);
  };

  // phase: ready → playing → over (enviando o esperando a que se pida otra)
  let phase, game, flaps, pending, last, acc;
  const say = (title, detail = '') => {
    $('#text').innerHTML = title ? `<b>${title}</b><span>${detail}</span>` : '';
  };
  const ready = () => {
    game = createGame(info.seed);
    flaps = [];
    pending = false;
    acc = 0;
    phase = 'ready';
    say('¡A volar!', 'Toca para empezar');
  };
  const finish = async () => {
    phase = 'over';
    let again = 'Toca para jugar otra vez';
    loseSound();
    say(`${game.score} ${game.score === 1 ? 'obstáculo' : 'obstáculos'}`, 'Comprobando…');
    try {
      const res = await post('/api/gallina/finish', { seed: info.seed, flaps });
      setUser(res.account);
      if (!board.isConnected) return;
      if (res.score > best) { best = res.score; $('#best').textContent = best; again = `¡Nuevo récord! ${again}`; }
      if (res.reward) revealSound('restricted');
      say(res.reward ? `+${euro(res.reward)}` : `${res.score} de ${info.freeScore}`, `${res.reward ? `${res.score} obstáculos. ` : 'Sigue practicando para ganar saldo. '}${again}`);
    } catch (err) {
      showError(err);
      if (!board.isConnected) return;
      say('No se ha podido guardar', again);
    }
    // Un momento para no empezar otra sin querer
    setTimeout(() => { if (phase === 'over') phase = 'done'; }, 400);
  };
  const press = async () => {
    if (phase === 'ready') { phase = 'playing'; last = performance.now(); say(''); }
    if (phase === 'playing') { pending = true; return; }
    if (phase !== 'done') return;
    phase = 'loading';
    try {
      info = await post('/api/gallina/start');
      if (board.isConnected) ready();
    } catch (err) { phase = 'done'; showError(err); }
  };

  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    if (phase === 'playing') {
      // Si la pestaña se queda parada, el juego también
      acc += Math.min(100, Math.max(0, now - last));
      last = now;
      while (acc >= 1000 / TICKS && !game.dead) {
        acc -= 1000 / TICKS;
        if (pending) flaps.push(game.tick);
        const before = game.score;
        step(game, pending);
        pending = false;
        if (game.score > before) tick();
      }
      if (game.dead) finish();
    }
    drawScene(ctx, game, now / 1000);
  };
  // Ampliado, el tablero tapa toda la web
  const expand = (on) => {
    board.classList.toggle('expanded', on);
    document.documentElement.classList.toggle('no-scroll', on);
    $('#expand').textContent = on ? '✕ Reducir' : '⛶ Ampliar';
    $('#expand').title = on ? 'Reducir (Esc)' : 'Ampliar a toda la pantalla';
    $('#expand').blur(); // si no, el espacio pulsaría el botón en vez de volar
  };
  const onKey = (e) => {
    if (e.code === 'Escape' && board.classList.contains('expanded')) { expand(false); return; }
    if (e.code !== 'Space' && e.code !== 'ArrowUp') return;
    if (e.target.closest?.('a, button, input')) return;
    e.preventDefault();
    if (!e.repeat) press();
  };
  $('#expand').addEventListener('pointerdown', (e) => e.stopPropagation()); // no cuenta como aleteo
  $('#expand').addEventListener('click', () => expand(!board.classList.contains('expanded')));
  board.addEventListener('pointerdown', (e) => { e.preventDefault(); document.activeElement?.blur(); press(); });
  document.addEventListener('keydown', onKey);
  ready();
  expand(false);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.activeElement?.blur(); // si no, el espacio pulsaría el enlace del menú
  let raf = requestAnimationFrame(frame);
  onLeave(() => { cancelAnimationFrame(raf); observer.disconnect(); expand(false); document.removeEventListener('keydown', onKey); });
}
