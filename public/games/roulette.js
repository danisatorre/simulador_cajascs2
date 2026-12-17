import {
  $, app, euro, post, user, onUser, setUser, run, itemPicker, wheelSVG, spinTo, revealSound, loseSound, toast,
  prefs, savePrefs,
} from '../core.js';

const COLORS = {
  red: { label: 'Rojo', pays: 2, color: '#c93c3c' },
  black: { label: 'Negro', pays: 2, color: '#2b303a' },
  green: { label: 'Verde', pays: 14, color: '#2f9e5b' },
};
// Mismo orden que en el servidor: una verde y después rojas y negras alternas
const SLOTS = ['green', ...Array.from({ length: 14 }, (_, i) => (i % 2 ? 'black' : 'red'))];
// Acepta coma o punto decimal
const number = (s) => Number(String(s).trim().replace(',', '.'));
const cents = (v) => Math.floor(v * 100 + 1e-6) / 100;

export async function roulette() {
  let mode = prefs.rouletteMode === 'cash' ? 'cash' : 'skins';
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Ruleta</h1>
      <p>Apuesta skins o saldo a un color y gana saldo. Rojo y negro pagan ×2; el verde, ×14.</p>
    </div></div>
    <div class="columns">
      <section>
        <div class="seg roulette-mode" id="mode">
          <button type="button" data-k="skins">Skins</button>
          <button type="button" data-k="cash">Saldo</button>
        </div>
        <div id="skins-box"><h2>Tus skins</h2><div id="mine"></div></div>
        <form class="panel" id="cash-box">
          <label class="field">Apuesta (€)<input class="input" id="amount" inputmode="decimal" value="1" autocomplete="off"></label>
          <div class="chips">
            <button type="button" class="chip" data-x="0.5">½</button>
            <button type="button" class="chip" data-x="2">×2</button>
            <button type="button" class="chip" data-x="max">Todo</button>
          </div>
          <p class="muted" id="cash-balance"></p>
        </form>
      </section>
      <section class="panel sticky">
        <div class="wheel-box pointer" id="wheel">
          ${wheelSVG(SLOTS.map((c, i) => ({ size: 1 / SLOTS.length, color: COLORS[c].color, label: String(i) })))}
          <div class="wheel-text"><b id="res">—</b><span id="res-label"></span></div>
        </div>
        <div class="bet-colors">${Object.entries(COLORS).map(([k, c]) => `
          <button class="btn" data-color="${k}" style="background:${c.color}" disabled>${c.label} ×${c.pays}<small></small></button>`).join('')}</div>
      </section>
    </div>`;

  const box = $('#wheel');
  const buttons = [...document.querySelectorAll('[data-color]')];
  let spinning = false;
  let picker;
  const stake = () => (mode === 'cash' ? cents(number($('#amount').value) || 0) : picker?.total || 0);
  const draw = () => {
    const total = stake();
    $('#skins-box').hidden = mode !== 'skins';
    $('#cash-box').hidden = mode !== 'cash';
    document.querySelectorAll('#mode button').forEach((b) => {
      b.classList.toggle('active', b.dataset.k === mode);
      b.disabled = spinning;
    });
    $('#cash-balance').textContent = `Tienes ${euro(user?.balance || 0)}`;
    if (!spinning && $('#res').textContent === '—') {
      $('#res-label').textContent = mode === 'cash' ? 'Elige cantidad y color' : 'Elige skins y color';
    }
    buttons.forEach((b) => {
      b.disabled = spinning || total <= 0;
      $('small', b).textContent = total > 0 ? `Ganas ${euro(total * COLORS[b.dataset.color].pays)}` : '';
    });
  };
  picker = await itemPicker($('#mine'), { max: 50, onChange: draw });
  draw();
  onUser(() => { if (box.isConnected) draw(); });

  $('#mode').addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (!k || spinning) return;
    mode = k;
    prefs.rouletteMode = k; savePrefs();
    draw();
  });
  $('#amount').addEventListener('input', draw);
  $('#cash-box').addEventListener('submit', (e) => e.preventDefault());
  $('#cash-box .chips').addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    const value = x === 'max' ? user?.balance || 0 : Math.max(0.01, (number($('#amount').value) || 0) * x);
    $('#amount').value = cents(value).toFixed(2).replace('.', ',');
    draw();
  });

  buttons.forEach((b) => b.addEventListener('click', () => run(b, async () => {
    const color = b.dataset.color;
    const bet = stake();
    const body = mode === 'cash' ? { amount: bet, color } : { uids: picker.selected.map((it) => it.uid), color };
    spinning = true; draw();
    $('#res').textContent = '…';
    $('#res-label').textContent = `${euro(bet)} al ${COLORS[color].label.toLowerCase()}`;
    try {
      const res = await post('/api/roulette', body);
      const landing = (res.slot + 0.15 + Math.random() * 0.7) / SLOTS.length;
      await spinTo($('.wheel-spin', box), 7 - landing, 5500);
      setUser(res.account);
      if (!box.isConnected) return;
      $('#res').textContent = res.payout ? `+${euro(res.payout)}` : COLORS[res.color].label;
      $('#res-label').textContent = res.payout ? `Sale ${COLORS[res.color].label.toLowerCase()}` : `Pierdes ${euro(res.bet)}`;
      if (res.payout) { revealSound('covert'); toast(`Has ganado ${euro(res.payout)}`, 'good'); } else loseSound();
    } catch (err) {
      $('#res').textContent = '—';
      throw err;
    } finally {
      spinning = false;
      if (box.isConnected && mode === 'skins') await picker.reload();
    }
  }).then(() => { if (box.isConnected) draw(); })));
}
