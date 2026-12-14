import { $, app, esc, euro, post, user, setUser, goLogin, load, sleep, showError, revealSound, loseSound } from '../core.js';

const MODES = { image: 'Adivina la skin', float: 'Adivina el desgaste' };
const VIEWER = 'https://3d.chainskins.net/embed?ui=0&inspect='; // el mismo de viewer.js
let mode = 'image'; // se conserva al volver

export async function quiz() {
  if (!user) { goLogin(); return; }
  app.innerHTML = `
    <div class="page-head">
      <div><h1>Quiz de CS2</h1><p>Gratis y sin final. Cada acierto seguido da más saldo; si fallas, la racha vuelve a cero, pero no pierdes lo ganado.</p></div>
      <div class="seg" id="quiz-mode">${Object.entries(MODES).map(([k, l]) => `<button data-mode="${k}">${l}</button>`).join('')}</div>
    </div>
    <div class="inv-stats" id="stats"></div>
    <section class="panel quiz">
      <div class="quiz-stage" id="quiz-stage"></div>
      <p id="quiz-ask" role="status"></p>
      <div class="quiz-options" id="quiz-options"></div>
    </section>`;
  let game;
  let busy = false;
  const ask = $('#quiz-ask');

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
    document.querySelectorAll('#quiz-mode button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    ask.className = '';
    ask.textContent = mode === 'image' ? '¿De qué skin es este trozo?' : `¿Qué desgaste tiene esta ${game.name}?`;
    $('#quiz-stage').innerHTML = mode === 'image'
      ? `<img class="quiz-zoom" src="${esc(game.image)}" alt="Trozo de una skin" style="transform-origin:${game.x}% ${game.y}%">`
      : `<iframe src="${VIEWER}${game.hex}" title="Modelo 3D. Arrastra para girarlo" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin"></iframe>`;
    $('#quiz-options').classList.toggle('pairs', mode === 'image');
    $('#quiz-options').innerHTML = game.options.map((o, i) => `<button class="btn ghost" data-answer="${i}">${esc(o)}</button>`).join('');
  };
  const start = async () => {
    ({ game } = await load(post('/api/quiz', { mode })));
    draw();
  };

  $('#quiz-mode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b || busy || b.dataset.mode === mode) return;
    mode = b.dataset.mode;
    start().catch(showError);
  });
  $('#quiz-options').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-answer]');
    if (!b || busy) return;
    busy = true;
    const buttons = [...$('#quiz-options').children];
    buttons.forEach((x) => { x.disabled = true; });
    try {
      const res = await post('/api/quiz/guess', { mode, round: game.round, answer: Number(b.dataset.answer) });
      setUser(res.account);
      if (!ask.isConnected) return;
      game = res.game;
      buttons[res.answer].classList.add('right');
      if (!res.correct) b.classList.add('wrong');
      $('.quiz-zoom')?.classList.add('full');
      const extra = res.float == null ? '' : ` · float ${res.float.toFixed(4)}`;
      ask.className = res.correct ? 'good' : 'bad';
      ask.textContent = (res.correct ? (res.reward ? `¡Acierto! +${euro(res.reward)}` : '¡Acierto!') : 'Fallo') + extra;
      if (res.correct) revealSound('milspec'); else loseSound();
      drawStats();
      await sleep(res.correct ? 1500 : 2600);
      if (ask.isConnected) draw();
    } catch (err) {
      showError(err);
      buttons.forEach((x) => { x.disabled = false; });
    } finally { busy = false; }
  });
  await start();
}
