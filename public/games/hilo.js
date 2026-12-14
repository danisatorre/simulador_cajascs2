import { $, app, euro, post, user, setUser, goLogin, load, sleep, showError, itemCard, revealSound, loseSound } from '../core.js';

export async function hilo() {
  if (!user) { goLogin(); return; }
  app.innerHTML = '<p class="empty">Cargando partida…</p>';
  let { game } = await load(post('/api/hilo'));
  let busy = false;
  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1>¿Más cara o más barata?</h1>
        <p>Gratis y sin final. Cada acierto seguido da más saldo; si fallas, la racha vuelve a cero, pero no pierdes lo ganado.</p>
      </div>
    </div>
    <div class="inv-stats" id="stats"></div>
    <div class="hilo">
      <div id="left"></div>
      <div class="hilo-ask">
        <p id="ask" role="status"></p>
        <button class="btn primary big" data-higher="true">▲ Más cara</button>
        <button class="btn ghost big" data-higher="false">▼ Más barata</button>
      </div>
      <div id="right"></div>
    </div>`;
  const ask = $('#ask');
  const buttons = [...app.querySelectorAll('[data-higher]')];

  const drawStats = () => {
    const full = game.earned >= game.dailyMax;
    $('#stats').innerHTML = [
      [game.streak, 'Racha'],
      [game.best, 'Mejor racha'],
      [full ? '—' : euro(game.next), full ? 'Límite diario alcanzado: sigue por tu récord' : 'Próximo acierto'],
      [`${euro(game.earned)} / ${euro(game.dailyMax)}`, 'Ganado hoy'],
    ].map(([v, l]) => `<div class="stat-card"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');
  };
  const draw = () => {
    drawStats();
    $('#left').innerHTML = itemCard(game.left, { owned: true, view: false });
    $('#right').innerHTML = itemCard(game.right, { owned: true, view: false, foot: '<div class="price" id="hidden-price">¿?</div>' });
    ask.className = '';
    ask.textContent = 'La skin de la derecha es…';
    buttons.forEach((b) => { b.disabled = false; });
  };

  const guess = async (higher) => {
    if (busy) return;
    busy = true;
    buttons.forEach((b) => { b.disabled = true; });
    try {
      const res = await post('/api/hilo/guess', { round: game.round, higher });
      setUser(res.account);
      if (!ask.isConnected) return;
      game = res.game;
      $('#hidden-price').textContent = euro(res.price);
      ask.className = res.correct ? 'good' : 'bad';
      if (res.correct) ask.textContent = res.reward ? `¡Acierto! +${euro(res.reward)}` : '¡Acierto!';
      else ask.textContent = res.lost ? `Fallo. Racha perdida: ${res.lost}` : 'Fallo';
      if (res.correct) revealSound('milspec'); else loseSound();
      drawStats();
      await sleep(res.correct ? 1400 : 2200);
    } catch (err) { showError(err); } finally {
      busy = false;
      if (ask.isConnected) draw();
    }
  };
  app.querySelector('.hilo-ask').addEventListener('click', (e) => {
    const b = e.target.closest('[data-higher]');
    if (b) guess(b.dataset.higher === 'true');
  });
  draw();
}
