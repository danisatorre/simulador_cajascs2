import {
  $, app, euro, api, post, load, onLeave, onUser, user, setUser, run, tick, revealSound,
} from '../core.js';

const RISKS = { low: 'Bajo', medium: 'Medio', high: 'Alto' };
const BALLS = [1, 5, 10, 50, 100];
const W = 700; // tamaño del tablero en unidades propias; el CSS lo adapta al hueco
const H = 560;
const TOP = 50;
const STEP = 130; // ms por fila
const HISTORY = 12;

const mult = (m) => `×${m.toLocaleString('es-ES')}`;
const number = (s) => Number(String(s).trim().replace(',', '.')); // acepta coma o punto decimal
const colorOf = (m) => (m >= 10 ? '#eb4b4b' : m >= 3 ? '#e8743b' : m >= 1 ? '#e4ae39' : '#6b7280');
const options = { rows: '12', risk: 'medium', balls: 1, amount: '1' }; // se recuerdan al volver

export async function plinko() {
  app.innerHTML = '<p class="empty">Cargando plinko…</p>';
  const { tables, minBet } = await load(api('/api/plinko'));
  const seg = (id, list) => `<div class="seg" id="${id}">${list.map(([k, l]) => `<button type="button" data-k="${k}">${l}</button>`).join('')}</div>`;
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Plinko</h1>
      <p>Cada bola rebota entre los clavos y multiplica su apuesta según dónde caiga. En los bordes están los premios grandes.</p>
    </div></div>
    <div class="columns plinko">
      <section class="panel">
        <canvas id="board" role="img" aria-label="Tablero de plinko"></canvas>
        <div class="plinko-slots" id="slots"></div>
        <div class="chips plinko-history" id="history" aria-live="polite"></div>
      </section>
      <section class="panel">
        <form id="bet">
          <label class="field">Apuesta por bola (€)<input class="input" id="amount" inputmode="decimal" value="${options.amount}" autocomplete="off"></label>
          <div class="chips" id="quick-bet">
            <button type="button" class="chip" data-x="0.5">½</button>
            <button type="button" class="chip" data-x="2">×2</button>
            <button type="button" class="chip" data-x="max">Todo</button>
          </div>
          <div class="field">Bolas${seg('balls', BALLS.map((n) => [n, n]))}</div>
          <div class="field">Riesgo${seg('risk', Object.entries(RISKS))}</div>
          <div class="field">Filas${seg('rows', Object.keys(tables).map((n) => [n, n]))}</div>
          <button class="btn primary big wide" id="drop"></button>
        </form>
        <dl class="facts" id="facts"></dl>
      </section>
    </div>`;

  const board = $('#board');
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  board.width = W * ratio;
  board.height = H * ratio;
  const ctx = board.getContext('2d');
  ctx.scale(ratio, ratio);

  let flying = []; // bolas en el aire
  let sending = 0; // tiradas a la espera de respuesta
  let account = null; // última respuesta del servidor: ya incluye lo que aún no ha caído
  const session = { bet: 0, won: 0 };

  /* ---------- Tablero ---------- */
  const rows = () => Number(options.rows);
  const pitch = () => W / (rows() + 2); // separación entre clavos
  const gap = () => (H - TOP - 20) / rows(); // separación entre filas
  const draw = (now) => {
    ctx.clearRect(0, 0, W, H);
    const p = pitch();
    const g = gap();
    ctx.fillStyle = '#8a909c';
    for (let r = 0; r < rows(); r++) {
      for (let j = 0; j < r + 3; j++) {
        ctx.beginPath();
        ctx.arc(W / 2 + (j - (r + 2) / 2) * p, TOP + r * g, Math.min(5, p * 0.11), 0, 7);
        ctx.fill();
      }
    }
    const radius = Math.min(13, p * 0.27);
    for (const ball of flying) {
      const t = (now - ball.start) / STEP;
      if (t < 0) continue;
      // Tramo 0: cae sobre el primer clavo. Los demás van de un clavo al siguiente.
      const k = Math.min(Math.floor(t), ball.path.length);
      const f = Math.min(1, t - k);
      const from = k ? ball.xs[k - 1] : 0;
      const x = W / 2 + (from + (ball.xs[k] - from) * f) * p;
      const y0 = TOP + (k - 1) * g - radius;
      const hop = k ? 4 * f * (1 - f) * g * 0.28 : 0;
      ctx.fillStyle = '#e4ae39';
      ctx.beginPath();
      ctx.arc(x, y0 + g * f * f - hop, radius, 0, 7);
      ctx.fill();
    }
  };
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const landed = flying.filter((b) => now >= b.end);
    if (landed.length) {
      flying = flying.filter((b) => now < b.end);
      land(landed);
    }
    draw(now);
  };
  let raf = requestAnimationFrame(frame);
  onLeave(() => cancelAnimationFrame(raf));

  /* ---------- Resultados ---------- */
  // El saldo se enseña sin los premios de las bolas que siguen cayendo
  const showBalance = () => {
    if (!user || !account) return;
    const waiting = flying.reduce((s, b) => s + b.payout, 0);
    setUser({ ...account, balance: Math.round((account.balance - waiting) * 100) / 100 });
  };
  const drawFacts = () => {
    const net = session.won - session.bet;
    $('#facts').innerHTML = [['Apostado', euro(session.bet)], ['Ganado', euro(session.won)], ['Balance', `<span class="${net < 0 ? 'bad' : 'good'}">${euro(net)}</span>`]]
      .map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('');
  };
  const land = (balls) => {
    for (const b of balls) {
      session.bet += b.bet;
      session.won += b.payout;
      $('#history').insertAdjacentHTML('afterbegin', `<span class="chip" style="color:${colorOf(b.multiplier)}">${mult(b.multiplier)}</span>`);
      $('#slots').children[b.slot].animate([{ transform: 'translateY(0)' }, { transform: 'translateY(7px)' }, { transform: 'translateY(0)' }], 220);
    }
    while ($('#history').children.length > HISTORY) $('#history').lastElementChild.remove();
    const best = Math.max(...balls.map((b) => b.multiplier));
    if (best >= 10) revealSound('gold'); else if (best >= 3) revealSound('restricted'); else tick();
    showBalance();
    drawFacts();
    drawControls();
  };

  /* ---------- Apuesta ---------- */
  const drawControls = () => {
    for (const id of ['balls', 'risk', 'rows']) {
      document.querySelectorAll(`#${id} button`).forEach((b) => {
        b.classList.toggle('active', b.dataset.k === String(options[id]));
        // Con bolas en el aire no se puede cambiar el tablero
        b.disabled = id !== 'balls' && (flying.length > 0 || sending > 0);
      });
    }
    const total = (number(options.amount) || 0) * options.balls;
    $('#drop').textContent = !user ? 'Inicia sesión para jugar'
      : `Tirar ${options.balls === 1 ? 'bola' : `${options.balls} bolas`}${total > 0 ? ` · ${euro(total)}` : ''}`;
  };
  const drawSlots = () => {
    $('#slots').style.setProperty('--n', rows() + 1);
    $('#slots').innerHTML = tables[options.rows][options.risk]
      .map((m) => `<span style="--c:${colorOf(m)}" title="${mult(m)}">${m >= 1000 ? `${m / 1000}K` : m.toLocaleString('es-ES')}</span>`).join('');
  };
  for (const id of ['balls', 'risk', 'rows']) {
    $(`#${id}`).addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]'); if (!b) return;
      options[id] = id === 'balls' ? Number(b.dataset.k) : b.dataset.k;
      drawSlots();
      drawControls();
    });
  }
  $('#amount').addEventListener('input', (e) => { options.amount = e.target.value; drawControls(); });
  $('#quick-bet').addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    const value = x === 'max' ? (user?.balance || 0) / options.balls : (number(options.amount) || 0) * x;
    options.amount = (Math.floor(Math.max(minBet, value) * 100 + 1e-6) / 100).toFixed(2).replace('.', ',');
    $('#amount').value = options.amount;
    drawControls();
  });
  $('#bet').addEventListener('submit', (e) => {
    e.preventDefault();
    run($('#drop'), async () => {
      const bet = number(options.amount);
      sending++;
      drawControls();
      try {
        const res = await post('/api/plinko', { amount: bet, balls: options.balls, rows: options.rows, risk: options.risk });
        if (!board.isConnected) { if (user) setUser(res.account); return; }
        account = res.account;
        // Las tiradas de muchas bolas salen seguidas, en unos 4 segundos como mucho
        const every = Math.min(180, 4000 / res.drops.length);
        const now = performance.now();
        flying.push(...res.drops.map((d, i) => {
          let x = 0;
          // xs: posición de la bola sobre cada clavo y en la casilla final
          const xs = [0, ...d.path.map((right) => (x += right ? 0.5 : -0.5))];
          const start = now + i * every;
          return { ...d, bet, xs, start, end: start + (d.path.length + 1) * STEP };
        }));
        showBalance();
      } finally {
        sending--;
        if (board.isConnected) drawControls();
      }
    });
  });

  drawSlots();
  drawFacts();
  onUser(drawControls);
}
