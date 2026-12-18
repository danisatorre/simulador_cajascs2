// Ganar saldo: racha de días, misiones y trabajos, y enlaces a todo lo demás que da saldo
import { $, app, esc, euro, num, post, user, setUser, goLogin, onUser, every, toast, run, clock, longClock } from './core.js';
import { farmReady } from './farm.js';

const left = (ms) => Math.max(0, ms - (Date.now() - user.at));

// Cuántas cosas hay para cobrar ahora mismo
export function readyToEarn() {
  if (!user) return 0;
  const { streak, missions, job, level } = user;
  return Number(!streak.claimed)
    + [...missions.daily, ...missions.weekly].filter((m) => m.progress >= m.goal && !m.claimed).length
    + Number(Boolean(job.current) && !left(job.current.left))
    + Number(level.level > 0 && !left(level.daily.nextIn)) + Number(level.pending > 0) + Number(farmReady());
}

const reward = (r) => (r.box ? `<img src="${esc(r.box.image)}" alt=""><b title="${esc(r.box.name)}">Caja</b>` : `<b>${euro(r.amount)}</b>`);
const mission = (m, weekly) => `
  <div class="mission ${m.claimed ? 'done' : ''}">
    <div><b>${esc(m.text)}</b><div class="level-bar"><i style="width:${(m.progress / m.goal) * 100}%"></i></div><small class="muted">${num(m.progress)} / ${num(m.goal)}</small></div>
    <button class="btn small ${m.progress >= m.goal && !m.claimed ? 'primary' : 'ghost'}" data-mission="${m.id}" data-weekly="${weekly}" ${m.progress < m.goal || m.claimed ? 'disabled' : ''}>${m.claimed ? 'Cobrada' : euro(m.reward)}</button>
  </div>`;

export function earn() {
  if (!user) { goLogin(); return; }
  app.innerHTML = `
    <div class="page-head"><div><h1>Ganar saldo</h1><p>Todo lo que te da dinero sin apostar.</p></div></div>
    <section class="panel earn-streak">
      <div class="level-head"><div><h2 id="streak-title"></h2><p class="muted">Entra cada día: el premio sube hasta la caja del séptimo. Si fallas un día, vuelves a empezar.</p></div>
        <button class="btn primary" id="streak"></button></div>
      <div class="streak-days" id="streak-days"></div>
    </section>
    <div class="columns earn">
      <section class="panel"><h2>Misiones de hoy</h2><p class="muted" id="day-left"></p><div id="daily-missions"></div></section>
      <section class="panel"><h2>Misiones de la semana</h2><p class="muted" id="week-left"></p><div id="weekly-missions"></div></section>
    </div>
    <section class="panel earn-job">
      <div class="level-head"><div><h2 id="job-title"></h2><p class="muted" id="job-info"></p><p class="muted job-today" id="job-today"></p></div><div class="toolbar" id="job-actions"></div></div>
      <div class="level-bar" id="job-bar"><i></i></div>
      <div class="job-ranks" id="job-ranks"></div>
    </section>
    <h2>Más formas de ganar</h2>
    <div class="hub">
      <a class="hub-card" href="#/life"><i aria-hidden="true">🧑</i><b>Mi vida</b><span>Tu personaje: invierte en cripto y cómprate casa, coche, relojes y joyas.</span></a>
      <a class="hub-card" href="#/farm"><i aria-hidden="true">⛏️</i><b>Granja de criptos</b><span id="farm-line"></span></a>
      <a class="hub-card" href="#/level"><i aria-hidden="true">⭐</i><b>Paga diaria y nivel</b><span id="level-line"></span></a>
      <a class="hub-card" href="#/albums"><i aria-hidden="true">📚</i><b>Álbumes</b><span>Reúne todas las skins de una colección y cobra un premio.</span></a>
      <a class="hub-card" href="#/quiz"><i aria-hidden="true">🧠</i><b>Quiz de CS2</b><span>Hasta 20 € al día por reconocer skins.</span></a>
      <a class="hub-card" href="#/hilo"><i aria-hidden="true">🃏</i><b>¿Más cara o más barata?</b><span>Hasta 20 € al día por adivinar precios.</span></a>
      <a class="hub-card" href="#/gallina"><i aria-hidden="true">🐔</i><b>La gallina</b><span>Sin límite, pero difícil.</span></a>
    </div>`;

  // Los botones solo se vuelven a crear cuando cambia algo: así el reloj no corta un clic
  const drawn = new Map();
  const put = (sel, html) => { if (drawn.get(sel) !== html) { drawn.set(sel, html); $(sel).innerHTML = html; } };
  const drawJob = () => {
    const { current, ranks, rank, shifts, worked, today, bonus } = user.job;
    const free = today.max - today.used;
    const { name, icon } = ranks[rank];
    const next = ranks[rank + 1];
    const wait = current ? left(current.left) : 0;
    $('#job-title').textContent = current ? `${icon} Trabajando de ${name.toLowerCase()}` : `${icon} ${name}`;
    $('#job-info').textContent = current
      ? (wait ? `Turno de ${current.hours} h: terminas en ${clock(wait)}. Puedes cerrar la web.` : `Turno terminado: ${euro(current.pay)} por cobrar.`)
      : `Experiencia laboral: ${num(worked)} ${worked === 1 ? 'hora' : 'horas'}.${next ? ` Te faltan ${num(next.from - worked)} para ascender a ${next.name.toLowerCase()}.` : ' Has llegado a lo más alto.'} Son horas reales, y los turnos largos pagan mejor.`;
    $('#job-today').innerHTML = `Hoy: <b>${num(today.used)} de ${today.max} h</b> trabajadas${free ? '' : ` · vuelves a poder trabajar en ${clock(left(today.resetIn))}`}${bonus ? ` · <a href="#/life">tu casa, tu coche y tu reloj te suben el sueldo un ${Math.round(bonus * 100)} %</a>` : ' · <a href="#/life">mejora tu casa y tu coche para cobrar más</a>'}`;
    put('#job-actions', !current
      ? shifts.map((s) => `<button class="btn primary" data-shift="${s.hours}" ${s.allowed ? '' : 'disabled title="Como mucho 8 horas al día"'}>${s.hours} h · ${euro(s.pay)}</button>`).join('')
      : wait ? '<button class="btn ghost" data-quit>Dejar el turno</button>' : `<button class="btn primary" data-collect>Cobrar ${euro(current.pay)}</button>`);
    $('#job-bar').hidden = !current;
    if (current) $('#job-bar i').style.width = `${100 - (wait / (current.hours * 3600000)) * 100}%`;
    put('#job-ranks', ranks.map((r, i) => `
      <div class="${i === rank ? 'now' : ''} ${i > rank ? 'locked' : ''}"><i aria-hidden="true">${r.icon}</i><b>${esc(r.name)}</b><span>${euro(r.hourly)}/h</span><small class="muted">${r.from ? `${r.from} h` : 'Para empezar'}</small></div>`).join(''));
  };
  const draw = () => {
    if (!user) return;
    const { streak, missions, farm, level } = user;
    $('#streak-title').textContent = streak.count ? `🔥 Racha de ${num(streak.count)} ${streak.count === 1 ? 'día' : 'días'}` : '🔥 Empieza tu racha';
    $('#streak').disabled = streak.claimed;
    $('#streak').textContent = streak.claimed ? `Mañana más · ${clock(left(streak.nextIn))}` : 'Cobrar el premio de hoy';
    put('#streak-days', streak.rewards.map((r, i) => `
      <div class="${i < streak.today || (streak.claimed && i === streak.today) ? 'done' : ''} ${i === streak.today ? 'now' : ''}"><small>Día ${i + 1}</small>${reward(r)}</div>`).join(''));
    $('#day-left').textContent = `Cambian en ${clock(left(missions.dayLeft))}`;
    $('#week-left').textContent = `Cambian en ${longClock(left(missions.weekLeft))}`;
    put('#daily-missions', missions.daily.map((m) => mission(m, false)).join(''));
    put('#weekly-missions', missions.weekly.map((m) => mission(m, true)).join(''));
    drawJob();
    $('#farm-line').textContent = farmReady() ? 'Está llena: recógela.' : farm.level ? `Produciendo ${euro(farm.levels[farm.level - 1].daily)} al día.` : 'Se paga una vez y produce cada día.';
    $('#level-line').textContent = !level.level ? 'Desde el nivel 1.' : left(level.daily.nextIn) ? `Próxima paga en ${clock(left(level.daily.nextIn))}.` : `${euro(level.daily.amount)} listos para cobrar.`;
  };

  const act = async (btn, fn) => {
    await run(btn, fn);
    if ($('#job-ranks')) draw();
  };
  $('#streak').addEventListener('click', (e) => act(e.currentTarget, async () => {
    const { reward: won, count, account } = await post('/api/earn/streak');
    setUser(account);
    toast(won.box ? `Día ${count}: una ${won.box.name} gratis. La tienes en tu nivel, en cajas de regalo.` : `Día ${count}: +${euro(won.amount)}`, 'good');
  }));
  app.querySelector('.earn').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mission]'); if (!b) return;
    act(b, async () => {
      const { amount, account } = await post('/api/earn/mission', { id: b.dataset.mission, weekly: b.dataset.weekly === 'true' });
      setUser(account);
      toast(`Misión cobrada: +${euro(amount)}`, 'good');
    });
  });
  $('#job-actions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('quit' in b.dataset && !confirm('¿Dejar el turno? No cobrarás nada de lo trabajado en él.')) return;
    act(b, async () => {
      if (b.dataset.shift) {
        setUser((await post('/api/earn/job', { hours: Number(b.dataset.shift) })).account);
      } else if ('quit' in b.dataset) {
        setUser((await post('/api/earn/job/quit')).account);
      } else {
        const { amount, promoted, account } = await post('/api/earn/job/collect');
        setUser(account);
        toast(`Has cobrado ${euro(amount)}`, 'good');
        if (promoted) toast(`¡Ascenso! Ahora eres ${account.job.ranks[account.job.rank].name.toLowerCase()}`, 'good');
      }
    });
  });
  onUser(draw);
  every(1000, draw);
}
