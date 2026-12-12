import {
  $, app, esc, euro, post, live, onLeave, onUser, user, setUser, refreshUser, run, revealSound, loseSound, toast,
} from '../core.js';

const mult = (m) => `×${m.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Acepta coma o punto decimal
const number = (s) => Number(String(s).trim().replace(',', '.'));

export function crash() {
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Crash</h1>
      <p>El multiplicador sube hasta que se estrella. Retírate antes y cobra tu apuesta multiplicada.</p>
    </div></div>
    <div class="chips spaced" id="history"></div>
    <div class="columns crash">
      <section class="panel crash-board" id="board">
        <svg id="curve" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
          <path id="area"/><path id="line" vector-effect="non-scaling-stroke"/>
        </svg>
        <div class="crash-text"><b id="mult">×1,00</b><span id="status"></span></div>
      </section>
      <section class="panel">
        <form id="bet">
          <label class="field">Apuesta (€)<input class="input" id="amount" inputmode="decimal" value="1" autocomplete="off"></label>
          <div class="chips">
            <button type="button" class="chip" data-x="0.5">½</button>
            <button type="button" class="chip" data-x="2">×2</button>
            <button type="button" class="chip" data-x="max">Todo</button>
          </div>
          <label class="field">Retirada automática (opcional)<input class="input" id="auto" inputmode="decimal" placeholder="Por ejemplo, 2" autocomplete="off"></label>
          <button class="btn primary big wide" id="act">Apostar</button>
        </form>
        <h2>Apuestas</h2>
        <div id="bets"></div>
      </section>
    </div>`;

  let state = null;
  let startedAt = 0;
  let previous = null;
  const mine = () => user && state?.bets.find((b) => b.username === user.username);
  const elapsed = () => performance.now() - startedAt;
  const current = () => Math.floor(100 * Math.exp(state.growth * elapsed())) / 100;

  const drawCurve = (m, crashed) => {
    // La curva ocupa siempre el ancho y el eje se estira con ella
    const t = Math.log(Math.max(m, 1.0001));
    const top = Math.max(m, 1.6) - 1;
    const pts = Array.from({ length: 41 }, (_, i) => {
      const x = i / 40;
      return `${(x * 96).toFixed(2)} ${(58 - ((Math.exp(t * x) - 1) / top) * 50).toFixed(2)}`;
    });
    $('#line').setAttribute('d', `M${pts.join('L')}`);
    $('#area').setAttribute('d', `M0 60L${pts.join('L')}L96 60Z`);
    $('#board').classList.toggle('crashed', crashed);
  };
  const drawButton = () => {
    const btn = $('#act');
    if (!state) return;
    const bet = mine();
    btn.className = 'btn primary big wide';
    btn.disabled = false;
    if (!user) btn.textContent = 'Inicia sesión para jugar';
    else if (state.phase === 'running' && bet && !bet.cashout) {
      btn.classList.add('cash');
      btn.textContent = `Retirar ${euro(Math.floor(bet.amount * 100 * current() + 1e-6) / 100)}`;
    } else if (bet?.cashout) { btn.textContent = `Retirado a ${mult(bet.cashout)}`; btn.disabled = true; }
    else if (bet) { btn.textContent = state.phase === 'crashed' ? 'Has perdido' : 'Apuesta hecha'; btn.disabled = true; }
    else if (state.phase === 'idle' || state.phase === 'countdown') btn.textContent = 'Apostar';
    else { btn.textContent = 'Espera a la siguiente ronda'; btn.disabled = true; }
  };
  const frame = () => {
    raf = requestAnimationFrame(frame);
    if (!state) return;
    if (state.phase === 'running') {
      const m = current();
      $('#mult').textContent = mult(m);
      $('#status').textContent = '';
      drawCurve(m, false);
      drawButton();
    } else if (state.phase === 'countdown') {
      $('#mult').textContent = `${Math.max(0, (state.countdown - elapsed()) / 1000).toFixed(1).replace('.', ',')} s`;
      $('#status').textContent = 'La ronda está a punto de empezar';
    }
  };
  let raf = requestAnimationFrame(frame);
  onLeave(() => cancelAnimationFrame(raf));

  live('crash', (next) => {
    state = next;
    startedAt = performance.now() - next.elapsed;
    $('#history').innerHTML = next.history.map((m) => `<span class="chip ${m >= 2 ? 'good' : 'bad'}">${mult(m)}</span>`).join('');
    $('#bets').innerHTML = [...next.bets].sort((a, b) => b.amount - a.amount).map((b) => `
      <div class="bet-row ${b.cashout ? 'good' : next.phase === 'crashed' ? 'bad' : ''}">
        <span>${esc(b.username)}</span><span>${euro(b.amount)}</span>
        <span>${b.cashout ? `${mult(b.cashout)} · ${euro(Math.floor(b.amount * 100 * b.cashout + 1e-6) / 100)}` : '—'}</span>
      </div>`).join('') || '<p class="muted">Nadie ha apostado todavía.</p>';
    if (next.phase === 'idle') {
      $('#mult').textContent = mult(1);
      $('#status').textContent = 'Apuesta para empezar la ronda';
      drawCurve(1, false);
    }
    if (next.phase === 'crashed') {
      $('#mult').textContent = mult(next.crash);
      $('#status').textContent = 'Se ha estrellado';
      drawCurve(next.crash, true);
    }
    const bet = mine();
    const before = user && previous?.bets.find((b) => b.username === user.username);
    if (bet?.cashout && before && !before.cashout) {
      revealSound('classified');
      toast(`Retirado a ${mult(bet.cashout)}`, 'good');
      refreshUser().catch(() => {});
    }
    if (next.phase === 'crashed' && previous?.phase === 'running' && bet && !bet.cashout) loseSound();
    previous = next;
    drawButton();
  });
  onUser(drawButton);

  $('[data-x="max"]').parentElement.addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    const value = x === 'max' ? user?.balance || 0 : Math.max(0.01, (number($('#amount').value) || 0) * x);
    $('#amount').value = (Math.floor(value * 100 + 1e-6) / 100).toFixed(2).replace('.', ',');
  });
  $('#bet').addEventListener('submit', (e) => {
    e.preventDefault();
    const cashing = state?.phase === 'running';
    run($('#act'), async () => {
      const auto = $('#auto').value.trim();
      const res = cashing ? await post('/api/crash/cashout')
        : await post('/api/crash/bet', { amount: number($('#amount').value), auto: auto ? number(auto) : null });
      setUser(res.account);
    }).then(() => { if ($('#act')) drawButton(); });
  });
}
