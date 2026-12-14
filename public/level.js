// Nivel del usuario y saldo que da
import {
  $, app, esc, euro, num, post, user, setUser, goLogin, onUser, every, toast, run, boxImage, waitOf, readyCases, clock, showReveal, revealSound, bestOf,
} from './core.js';

export function level() {
  if (!user) { goLogin(); return; }
  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Nivel <span id="lv"></span></h1>
        <p>Subes de nivel jugando y solo bajas si haces prestigio: aunque lo pierdas todo, tu nivel te sigue dando saldo.</p>
      </div>
    </div>
    <section class="panel level-progress">
      <div class="level-bar"><i id="lv-bar"></i></div>
      <p class="muted" id="lv-next"></p>
    </section>
    <div class="level-cards">
      <section class="panel">
        <h2>Paga diaria</h2>
        <div class="level-amount" id="daily-amount"></div>
        <p class="muted" id="daily-info"></p>
        <button class="btn primary" id="daily"></button>
      </section>
      <section class="panel">
        <h2>Recompensas de nivel</h2>
        <div class="level-amount" id="pending-amount"></div>
        <p class="muted">Se acumulan al subir de nivel, hasta el ${user.level.lastReward}. Puedes cobrarlas ya o dejarlas guardadas para cuando te quedes sin saldo.</p>
        <button class="btn primary" id="claim">Cobrar</button>
      </section>
      <section class="panel">
        <h2>Prestigio</h2>
        <div class="level-amount" id="prestige-count"></div>
        <p class="muted" id="prestige-info"></p>
        <button class="btn primary" id="prestige"></button>
      </section>
    </div>
    <div class="level-head">
      <div><h2>Cajas de nivel</h2><p class="muted">Cuanto más nivel, mejores premios. Cada una se puede abrir una vez cada 24 horas.</p></div>
      <div class="toolbar">
        <a class="btn ghost" id="to-battle" href="#/battles/nivel">Usarlas en una batalla</a>
        <button class="btn primary" id="open-all"></button>
      </div>
    </div>
    <div class="case-grid level-grid" id="cases"></div>
    <h2>Cajas de regalo</h2>
    <p class="muted level-note">Al subir de nivel, hasta el ${user.level.lastReward}, se ganan aperturas gratis de estas cajas. No caducan.</p>
    <div class="case-grid level-grid" id="gifts"></div>
    <h2>Cómo se gana experiencia</h2>
    <p class="muted">100 XP por cada euro gastado en cajas y batallas o apostado en el upgrader, la ruleta, crash y plinko, ganes o pierdas. Las cajas gratis no dan experiencia. Las batallas cuentan cuando se juegan.</p>`;

  let opening = false;
  let drawnGifts = '';
  const draw = () => {
    if (!user) return;
    const lv = user.level;
    const wait = Math.max(0, lv.daily.nextIn - (Date.now() - user.at));
    $('#lv').textContent = num(lv.level);
    $('#lv-bar').style.width = `${lv.to ? ((lv.xp - lv.from) / (lv.to - lv.from)) * 100 : 100}%`;
    $('#lv-next').textContent = lv.to
      ? `${num(lv.xp)} / ${num(lv.to)} XP para el nivel ${num(lv.level + 1)}${lv.nextReward ? ` · al llegar ganas ${euro(lv.nextReward)}` : ` · a partir del nivel ${lv.lastReward} no hay más recompensas`}`
      : `${num(lv.xp)} XP · has llegado al nivel máximo`;
    $('#daily-amount').textContent = euro(lv.daily.amount);
    $('#daily-info').textContent = `${euro(lv.daily.perLevel)} por cada nivel hasta el ${lv.lastReward}, una vez cada 24 horas.`;
    $('#daily').disabled = !lv.level || wait > 0;
    $('#daily').textContent = !lv.level ? 'Disponible desde el nivel 1' : wait ? `Disponible en ${clock(wait)}` : 'Cobrar';
    $('#pending-amount').textContent = euro(lv.pending);
    $('#claim').disabled = !lv.pending;

    $('#prestige-count').textContent = `★ ${num(lv.prestige)}`;
    $('#prestige-info').textContent = `Vuelve al nivel 0 a cambio de una estrella y de un ${Math.round(lv.prestigeBonus * 100)} % más para siempre en la paga diaria y en los trabajos (hasta ${lv.prestigeMax} veces). Las recompensas de nivel se ganan otra vez; las cajas de regalo, no.`;
    $('#prestige').disabled = lv.level < lv.lastReward;
    $('#prestige').textContent = lv.level < lv.lastReward ? `Desde el nivel ${lv.lastReward}` : 'Hacer prestigio';

    const ready = readyCases().length;
    $('#open-all').disabled = opening || !ready;
    $('#open-all').textContent = ready ? `Abrir todas · ${ready}` : 'Ninguna lista';
    $('#to-battle').hidden = !ready;
    const states = lv.cases.map((c) => (c.level > lv.level ? `Nivel ${c.level}` : waitOf(c) ? clock(waitOf(c)) : 'Lista'));
    // Las tarjetas se crean una vez y luego solo cambia su estado
    if (!$('#cases').children.length) {
      $('#cases').innerHTML = lv.cases.map((c) => `
        <a class="case-card" href="#/case/${c.id}">
          ${boxImage(c)}
          <div class="name">${esc(c.name)}</div>
          <div class="price"></div>
          <div class="meta"><span>Premio de hasta ${euro(c.maxPrize)}</span></div>
        </a>`).join('');
    }
    [...$('#cases').children].forEach((el, i) => {
      $('.price', el).textContent = states[i];
      el.classList.toggle('off', states[i] !== 'Lista');
    });
    const gifts = lv.gifts.map((g) => `
      <a class="case-card ${g.available ? '' : 'off'}" href="#/case/${g.id}">
        ${boxImage(g)}
        <div class="name">${esc(g.name)}</div>
        <div class="price">${g.available === 1 ? '1 gratis' : `${num(g.available)} gratis`}</div>
        <div class="meta"><span>Cada ${g.every} niveles</span><span>${g.nextAt ? `Próxima: nivel ${num(g.nextAt)}` : ''}</span></div>
      </a>`).join('');
    if (gifts !== drawnGifts) { drawnGifts = gifts; $('#gifts').innerHTML = gifts; }
  };
  const claim = (url) => async (e) => {
    await run(e.currentTarget, async () => {
      const { amount, account } = await post(url);
      setUser(account);
      toast(`Has cobrado ${euro(amount)}`, 'good');
    });
    if ($('#lv')) draw(); // run vuelve a activar el botón
  };
  $('#daily').addEventListener('click', claim('/api/level/daily'));
  $('#claim').addEventListener('click', claim('/api/level/claim'));
  $('#prestige').addEventListener('click', async (e) => {
    if (!confirm(`Vas a volver del nivel ${num(user.level.level)} al 0. Tu paga diaria bajará a cero y las cajas de nivel se cerrarán hasta que vuelvas a subir. Tu saldo y tus skins no cambian. No se puede deshacer. ¿Seguro?`)) return;
    await run(e.currentTarget, async () => {
      const { count, account } = await post('/api/level/prestige');
      setUser(account);
      toast(`★ Prestigio ${num(count)}`, 'good');
    });
    if ($('#lv')) draw();
  });
  $('#open-all').addEventListener('click', async (e) => {
    opening = true;
    await run(e.currentTarget, async () => {
      const { results, account } = await post('/api/level/open-all');
      setUser(account);
      revealSound(bestOf(results).rarity);
      showReveal(results);
    });
    opening = false;
    if ($('#lv')) draw();
  });
  onUser(draw);
  every(1000, draw);
}
