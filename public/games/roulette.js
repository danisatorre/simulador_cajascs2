import {
  $, app, euro, post, setUser, run, itemPicker, wheelSVG, spinTo, revealSound, loseSound, toast,
} from '../core.js';

const COLORS = {
  red: { label: 'Rojo', pays: 2, color: '#c93c3c' },
  black: { label: 'Negro', pays: 2, color: '#2b303a' },
  green: { label: 'Verde', pays: 14, color: '#2f9e5b' },
};
// Mismo orden que en el servidor: una verde y después rojas y negras alternas
const SLOTS = ['green', ...Array.from({ length: 14 }, (_, i) => (i % 2 ? 'black' : 'red'))];

export async function roulette() {
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Ruleta</h1>
      <p>Apuesta tus skins a un color y gana saldo. Rojo y negro pagan ×2; el verde, ×14.</p>
    </div></div>
    <div class="columns">
      <section><h2>Tus skins</h2><div id="mine"></div></section>
      <section class="panel sticky">
        <div class="wheel-box pointer" id="wheel">
          ${wheelSVG(SLOTS.map((c, i) => ({ size: 1 / SLOTS.length, color: COLORS[c].color, label: String(i) })))}
          <div class="wheel-text"><b id="res">—</b><span id="res-label">Elige skins y color</span></div>
        </div>
        <div class="bet-colors">${Object.entries(COLORS).map(([k, c]) => `
          <button class="btn" data-color="${k}" style="background:${c.color}" disabled>${c.label} ×${c.pays}<small></small></button>`).join('')}</div>
      </section>
    </div>`;

  const box = $('#wheel');
  const buttons = [...document.querySelectorAll('[data-color]')];
  let spinning = false;
  let picker;
  const draw = () => {
    const total = picker?.total || 0;
    buttons.forEach((b) => {
      b.disabled = spinning || !total;
      $('small', b).textContent = total ? `Ganas ${euro(total * COLORS[b.dataset.color].pays)}` : '';
    });
  };
  picker = await itemPicker($('#mine'), { max: 50, onChange: draw });
  draw();

  buttons.forEach((b) => b.addEventListener('click', () => run(b, async () => {
    const uids = picker.selected.map((it) => it.uid);
    spinning = true; draw();
    $('#res').textContent = '…';
    $('#res-label').textContent = `${euro(picker.total)} al ${COLORS[b.dataset.color].label.toLowerCase()}`;
    try {
      const res = await post('/api/roulette', { uids, color: b.dataset.color });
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
      if (box.isConnected) await picker.reload();
    }
  }).then(() => { if (box.isConnected) draw(); })));
}
