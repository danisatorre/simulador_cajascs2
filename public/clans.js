// Clanes: miembros, bote, misiones de la semana y guerras
import { $, app, esc, euro, num, api, post, user, setUser, goLogin, load, every, toast, run, avatar, longClock } from './core.js';

const REFRESH = 15000;
const wins = (n) => `${num(n)} ${n === 1 ? 'guerra ganada' : 'guerras ganadas'}`;

/* ---------- Tu clan ---------- */
function warRow(w, leader) {
  const result = w.won == null ? 'Empate' : w.won ? 'Ganada' : 'Perdida';
  const waiting = w.status === 'pending' ? (w.received ? ' para contestar' : ' · esperando respuesta') : '';
  return `
    <div class="war ${w.status}">
      <div class="war-sides">
        <b>[${esc(w.own.tag)}] ${esc(w.own.name)}</b>
        <span>${w.status === 'pending' ? 'contra' : `${euro(w.own.points)} – ${euro(w.rival.points)}`}</span>
        <b>[${esc(w.rival.tag)}] ${esc(w.rival.name)}</b>
      </div>
      <small class="muted">${euro(w.stake)} por clan · ${w.status === 'done' ? result : `<span data-left="${w.endsIn}"></span>${waiting}`}</small>
      ${w.status === 'pending' && leader ? `<div class="toolbar">
        ${w.received ? `<button class="btn primary small" data-act="war/accept" data-id="${w.id}">Aceptar</button>` : ''}
        <button class="btn ghost small" data-act="war/decline" data-id="${w.id}">${w.received ? 'Rechazar' : 'Retirar reto'}</button></div>` : ''}
    </div>`;
}
const goalRow = (g) => `
  <div class="mission ${g.done ? 'done' : ''}">
    <div><b>${esc(g.text)}</b><div class="level-bar"><i style="width:${g.done ? 100 : (g.progress / g.goal) * 100}%"></i></div><small class="muted">${num(g.progress)} / ${num(g.goal)}</small></div>
    <span class="pill">${g.done ? 'Hecha' : euro(g.reward)}</span>
  </div>`;
const mineHTML = ({ mine: c, minStake, max, clans: all }) => `
  <div class="page-head">
    <div><h1>${esc(c.name)} <span class="pill clan-tag">${esc(c.tag)}</span></h1><p>${c.members} de ${max} miembros · ${wins(c.wins)}</p></div>
    <div class="toolbar">
      ${c.code ? `<button class="btn primary" id="copy-link" title="Quien lo abra podrá entrar en el clan">Copiar enlace de invitación</button>
      <button class="btn ghost" id="copy-code" title="Con este código se puede entrar">Código: ${esc(c.code)}</button>` : ''}
      ${c.leader ? `<button class="btn ghost" data-act="open" data-open="${!c.open}">${c.open ? 'Solo con invitación' : 'Abrir a todos'}</button>` : ''}
      <button class="btn ghost" data-act="leave">Salir</button>
    </div>
  </div>
  <div class="columns">
    <section class="panel">
      <h2>Bote del clan</h2>
      <div class="level-amount">${euro(c.pot)}</div>
      <p class="muted">Se llena con las misiones de la semana y con las guerras.${c.leader ? '' : ' El líder decide cuándo se reparte, a partes iguales.'}</p>
      ${c.leader ? `<button class="btn primary" data-act="share" ${c.pot ? '' : 'disabled'}>Repartir entre todos</button>` : ''}
      <h2 class="clan-sub">Misiones de la semana</h2>
      <p class="muted">Suman las de todos. Cambian en <span data-left="${c.weekLeft}"></span>.</p>
      ${c.goals.map(goalRow).join('')}
    </section>
    <section class="panel">
      <h2>Miembros</h2>
      <div class="clan-people">${c.people.map((p, i) => `
        <div><a class="account-link" href="#/user/${esc(p.id)}">${avatar(p)}<span>${esc(p.username)}</span></a>
          ${i ? '' : '<span class="pill">Líder</span>'}${i && p.invites && !c.leader ? '<span class="pill">Invita</span>' : ''}
          ${c.leader && i ? `<button class="btn ghost small" data-act="inviter" data-id="${esc(p.id)}" data-allow="${!p.invites}" title="${p.invites ? 'Quitarle el permiso de invitar' : 'Dejarle ver el código y el enlace para invitar'}">${p.invites ? 'Quitar invitar' : 'Dejar invitar'}</button>
            <button class="btn ghost small" data-act="kick" data-id="${esc(p.id)}" data-name="${esc(p.username)}">Expulsar</button>` : ''}</div>`).join('')}</div>
      ${c.leader ? '<p class="muted">Solo tú y a quien dejes invitar veis el código y el enlace para entrar.</p>' : ''}
    </section>
  </div>
  <section class="panel">
    <h2>Guerras</h2>
    <p class="muted">Los dos clanes ponen lo mismo de su bote. Durante 24 horas reales, gana el que más gaste en cajas y se lo lleva todo.</p>
    ${c.wars.map((w) => warRow(w, c.leader)).join('')}
    ${c.leader && !c.wars.some((w) => w.status === 'active') ? `<form class="toolbar" id="war-form">
      <select class="select" name="rival" aria-label="Clan rival" required><option value="">Elige un rival…</option>${all.filter((o) => o.id !== c.id).map((o) => `<option value="${o.id}">[${esc(o.tag)}] ${esc(o.name)}</option>`).join('')}</select>
      <input class="input" name="stake" inputmode="decimal" autocomplete="off" placeholder="Apuesta, desde ${euro(minStake)}" aria-label="Apuesta en euros" required>
      <button class="btn primary">Retar</button></form>` : ''}
  </section>`;

/* ---------- Sin clan ---------- */
// invited: el clan del enlace con el que se ha llegado, si lo hay
const invitedHTML = (c, code, max) => `
  <section class="panel clan-invited">
    <h2>Te han invitado a <span class="pill clan-tag">${esc(c.tag)}</span> ${esc(c.name)}</h2>
    <p class="muted">${c.members} de ${max} miembros · ${wins(c.wins)}</p>
    ${c.members >= max ? '<p>Está completo.</p>' : `<button class="btn primary" data-act="join" data-code="${esc(code)}">Entrar en el clan</button>`}
  </section>`;
const joinHTML = ({ max, cost }, code = '') => `
  <div class="page-head"><div><h1>Clanes</h1><p>Hasta ${max} jugadores con un bote común, misiones en grupo y guerras contra otros clanes.</p></div></div>
  <div class="columns">
    <form class="panel form" id="create-form">
      <h2>Crear un clan</h2>
      <label>Nombre<input class="input" name="name" minlength="3" maxlength="24" autocomplete="off" required></label>
      <label>Siglas, de 2 a 5 letras<input class="input" name="tag" minlength="2" maxlength="5" autocomplete="off" required></label>
      <label class="toggle clan-open"><input type="checkbox" name="open" checked> Puede entrar cualquiera</label>
      <button class="btn primary">Crear · ${euro(cost)}</button>
    </form>
    <form class="panel form" id="join-form">
      <h2>Entrar con un código</h2>
      <label>Código de invitación<input class="input" name="code" maxlength="8" autocomplete="off" value="${esc(code)}" required></label>
      <button class="btn primary">Entrar</button>
    </form>
  </div>`;
const listHTML = ({ clans: all, mine, max }) => {
  const last = (c) => {
    if (mine) return c.id === mine.id ? 'El tuyo' : '';
    if (c.members >= max) return 'Completo';
    return c.open ? `<button class="btn primary small" data-act="join" data-id="${c.id}">Entrar</button>` : 'Con invitación';
  };
  return `
    <h2 class="clan-sub">Todos los clanes</h2>
    <div class="player-list">${all.map((c, i) => `
      <div class="player-row"><span class="muted">${i + 1}</span><span class="pill clan-tag">${esc(c.tag)}</span><b>${esc(c.name)}</b><span class="muted">${c.members} / ${max} · ${wins(c.wins)}</span><span>${last(c)}</span></div>`).join('') || '<p class="empty">Todavía no hay ninguno. Crea el primero.</p>'}</div>`;
};

// code: el de un enlace de invitación (#/clans/<código>)
export async function clans(code) {
  app.innerHTML = '<p class="empty">Cargando clanes…</p>';
  let data = await load(api('/api/clans'));
  let invited = code ? await api(`/api/clans/code/${encodeURIComponent(code)}`).catch((err) => { toast(err.message, 'bad'); return null; }) : null;
  if (invited && data.mine) {
    if (invited.id !== data.mine.id) toast('Ya estás en un clan: para entrar en otro, sal antes de este');
    invited = null;
  }
  let at = Date.now();
  app.innerHTML = '<div id="clans"></div>';
  const root = $('#clans');

  const ticking = () => root.querySelectorAll('[data-left]').forEach((el) => { el.textContent = longClock(Number(el.dataset.left) - (Date.now() - at)); });
  // Solo se repinta si hay algo nuevo. Los tiempos cambian siempre: no cuentan.
  const stamp = () => JSON.stringify(data, (k, v) => (k === 'endsIn' || k === 'weekLeft' ? undefined : v));
  let drawn;
  const draw = () => {
    drawn = stamp();
    const head = data.mine ? mineHTML(data) : (invited ? invitedHTML(invited, code, data.max) : '') + joinHTML(data, invited ? code : '');
    root.innerHTML = head + listHTML(data);
    ticking();
  };
  const reload = async (force) => {
    data = await load(api('/api/clans'));
    at = Date.now();
    if (force || stamp() !== drawn) draw();
  };
  const act = (btn, path, body, done) => run(btn, async () => {
    const res = await post(`/api/clans${path}`, body);
    setUser(res.account);
    if (done) toast(done(res), 'good');
    await reload(true);
  });

  const QUESTIONS = {
    leave: () => (data.mine.members > 1 ? '¿Salir del clan?' : '¿Salir? Eres el último: el clan se borrará y te llevarás lo que haya en el bote.'),
    kick: (b) => `¿Expulsar a ${b.dataset.name}?`,
    share: () => `¿Repartir los ${euro(data.mine.pot)} del bote entre ${data.mine.members}?`,
  };
  root.addEventListener('click', async (e) => {
    const copy = e.target.closest('#copy-code, #copy-link');
    if (copy) {
      const [text, what] = copy.id === 'copy-link' ? [data.mine.invite, 'Enlace copiado'] : [data.mine.code, 'Código copiado'];
      try { await navigator.clipboard.writeText(text); toast(what, 'good'); } catch { toast(text); }
      return;
    }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const name = b.dataset.act;
    if (QUESTIONS[name] && !confirm(QUESTIONS[name](b))) return;
    if (name === 'join' && !user) { goLogin(); return; }
    const done = { share: (res) => `Cada uno recibe ${euro(res.amount)}`, join: () => 'Ya estás en el clan' }[name];
    act(b, `/${name}`, { id: b.dataset.id, code: b.dataset.code, open: b.dataset.open === 'true', allow: b.dataset.allow === 'true' }, done);
  });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!user) { goLogin(); return; }
    const form = e.target;
    const f = Object.fromEntries(new FormData(form));
    const btn = $('button', form);
    if (form.id === 'create-form') act(btn, '', { ...f, open: f.open === 'on' }, () => 'Clan creado');
    if (form.id === 'join-form') act(btn, '/join', f, () => 'Ya estás en el clan');
    if (form.id === 'war-form') act(btn, '/war', { id: f.rival, stake: Number(f.stake.trim().replace(',', '.')) }, () => 'Reto enviado');
  });
  draw();
  every(1000, ticking);
  // Mientras se rellena un formulario no se repinta
  const typing = () => [...root.querySelectorAll('form input:not([type=checkbox]), form select')].some((el) => el.value || el === document.activeElement);
  every(REFRESH, () => { if (!document.hidden && !typing()) reload().catch(() => {}); });
}
