import {
  $, app, esc, euro, percent, post, live, every, user, setUser, refreshUser, run, itemPicker, itemCard,
  wheelSVG, spinTo, revealSound, loseSound, toast,
} from '../core.js';

const COLORS = ['#e4ae39', '#4b69ff', '#eb4b4b', '#2f9e5b', '#8847ff', '#d32ce6', '#2fa7b8', '#d9733a'];
const SPIN = 7000;

export async function jackpot() {
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Bote</h1>
      <p>Cada jugador mete sus skins: cuanto más valen, más probabilidad de ganar. Quien gana se lleva todas.</p>
    </div></div>
    <div class="columns">
      <section class="panel">
        <div class="wheel-box pointer" id="wheel"></div>
        <p class="center muted" id="status"></p>
        <div id="players"></div>
      </section>
      <section>
        <h2>Tus skins</h2>
        <div id="mine"></div>
        <div class="sell-bar">
          <span id="mine-info"></span>
          <button class="btn ghost" id="withdraw" hidden>Retirar mis skins</button>
          <button class="btn primary" id="deposit" disabled>Meter en el bote</button>
        </div>
      </section>
    </div>
    <h2>Skins en el bote</h2>
    <div class="item-grid small" id="pot"></div>`;

  let state = null;
  let startedAt = 0;
  let spinningRound = false;
  let picker;
  const elapsed = () => performance.now() - startedAt;

  const drawActions = () => {
    const me = user && state?.players.find((p) => p.username === user.username);
    const total = picker?.total || 0;
    $('#deposit').disabled = !total || state?.phase === 'spinning';
    $('#deposit').textContent = total ? `Meter en el bote · ${euro(total)}` : 'Meter en el bote';
    $('#withdraw').hidden = !(me && state.phase === 'waiting');
    $('#mine-info').textContent = me ? `Tienes ${euro(me.value)} dentro · ${percent(me.chance)}` : '';
  };
  const drawStatus = () => {
    if (!state || spinningRound) return;
    const left = Math.max(0, Math.ceil((state.countdown - elapsed()) / 1000));
    $('#status').textContent = state.phase === 'countdown' ? `La ruleta gira en ${left} s`
      : state.players.length ? 'Falta al menos otro jugador'
        : state.last ? `Último bote: ${state.last.winner} ganó ${euro(state.last.total)} con un ${percent(state.last.chance)}` : 'Sé el primero en meter skins';
  };
  const drawRound = () => {
    const { players, total } = state;
    $('#wheel').innerHTML = `
      ${wheelSVG(players.length ? players.map((p, i) => ({ size: p.chance, color: COLORS[i % COLORS.length], label: p.username })) : [{ size: 1, color: 'var(--surface-2)' }])}
      <div class="wheel-text"><b>${euro(total)}</b><span>${players.length === 1 ? '1 jugador' : `${players.length} jugadores`}</span></div>`;
    $('#players').innerHTML = players.map((p, i) => `
      <div class="bet-row" data-player="${esc(p.username)}"><span><i class="dot" style="background:${COLORS[i % COLORS.length]}"></i>${esc(p.username)}</span><span>${euro(p.value)}</span><span>${percent(p.chance)}</span></div>`).join('');
    $('#pot').innerHTML = players.flatMap((p) => p.items.map((it) => ({ ...it, owner: p.username })))
      .sort((a, b) => b.price - a.price)
      .map((it) => itemCard(it, { cls: 'still', foot: `<div class="muted">${esc(it.owner)}</div>` })).join('') || '<p class="empty wide">El bote está vacío.</p>';
  };
  const spin = async () => {
    spinningRound = true;
    const { winner, landing } = state.result;
    const box = $('#wheel');
    $('#status').textContent = 'Girando…';
    await spinTo($('.wheel-spin', box), 8 - landing, SPIN, elapsed());
    if (!box.isConnected) return;
    $('.wheel-text b', box).textContent = winner;
    $('.wheel-text span', box).textContent = `gana ${euro(state.total)}`;
    document.querySelectorAll('[data-player]').forEach((r) => r.classList.add(r.dataset.player === winner ? 'good' : 'bad'));
    $('#status').textContent = `${winner} se lo lleva todo`;
    if (user && state.players.some((p) => p.username === user.username)) {
      if (winner === user.username) { revealSound('gold'); toast(`¡Has ganado el bote de ${euro(state.total)}!`, 'good'); } else loseSound();
      refreshUser().catch(() => {});
      picker?.reload().catch(() => {});
    }
  };

  live('jackpot', (next) => {
    // Tras un corte puede llegar repetido el estado de una tirada ya en marcha
    if (next.phase === 'spinning' && spinningRound) return;
    spinningRound = false;
    state = next;
    startedAt = performance.now() - next.elapsed;
    drawRound();
    drawStatus();
    drawActions();
    if (next.phase === 'spinning') spin();
  });
  every(250, drawStatus);

  picker = await itemPicker($('#mine'), { max: 50, onChange: drawActions });
  drawActions();
  const send = (id, url, body) => $(id).addEventListener('click', (e) => {
    const btn = e.currentTarget;
    run(btn, async () => {
      setUser((await post(url, body?.())).account);
      if (btn.isConnected) await picker.reload();
    }).then(() => { if (btn.isConnected) drawActions(); });
  });
  send('#deposit', '/api/jackpot/deposit', () => ({ uids: picker.selected.map((it) => it.uid) }));
  send('#withdraw', '/api/jackpot/withdraw');
}
