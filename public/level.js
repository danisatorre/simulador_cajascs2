// Nivel del usuario y saldo que da
import { $, app, euro, post, user, setUser, goLogin, onUser, every, toast, run } from './core.js';

const num = (n) => n.toLocaleString('es-ES');
function clock(ms) {
  const s = Math.ceil(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

export function level() {
  if (!user) { goLogin(); return; }
  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Nivel <span id="lv"></span></h1>
        <p>Subes de nivel jugando y nunca bajas: si lo pierdes todo, tu nivel te sigue dando saldo.</p>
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
        <p class="muted">Se acumulan al subir de nivel. Puedes cobrarlas ya o dejarlas guardadas para cuando te quedes sin saldo.</p>
        <button class="btn primary" id="claim">Cobrar</button>
      </section>
    </div>
    <h2>Cómo se gana experiencia</h2>
    <p class="muted">100 XP por cada euro gastado en cajas y batallas o apostado en el upgrader, la ruleta y crash, ganes o pierdas. Cada apertura gratis da 10 XP. Las batallas cuentan cuando se juegan.</p>`;

  const draw = () => {
    if (!user) return;
    const lv = user.level;
    const wait = Math.max(0, lv.daily.nextIn - (Date.now() - user.free.at));
    $('#lv').textContent = lv.level;
    $('#lv-bar').style.width = `${lv.to ? ((lv.xp - lv.from) / (lv.to - lv.from)) * 100 : 100}%`;
    $('#lv-next').textContent = lv.to
      ? `${num(lv.xp)} / ${num(lv.to)} XP · al llegar al nivel ${lv.level + 1} ganas ${euro(lv.nextReward)}`
      : `${num(lv.xp)} XP · has llegado al nivel máximo`;
    $('#daily-amount').textContent = euro(lv.daily.amount);
    $('#daily-info').textContent = `${euro(lv.daily.perLevel)} por cada nivel, una vez cada 24 horas.`;
    $('#daily').disabled = !lv.level || wait > 0;
    $('#daily').textContent = !lv.level ? 'Disponible desde el nivel 1' : wait ? `Disponible en ${clock(wait)}` : 'Cobrar';
    $('#pending-amount').textContent = euro(lv.pending);
    $('#claim').disabled = !lv.pending;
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
  onUser(draw);
  every(1000, draw);
}
