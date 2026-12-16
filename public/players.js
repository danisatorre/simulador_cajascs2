// Perfil público de cada jugador, con su colección personal, y lista de jugadores
import { $, app, esc, euro, num as count, api, post, user, setUser, goLogin, load, toast, run, itemCard, avatar, onLeave, stars } from './core.js';
import { lifeScene } from './life.js';

const PAGE = 300; // skins de la colección que se dibujan de una vez
const link = (id) => `#/user/${id}`;

// Vídeo a pantalla completa encima de la web. Se cierra con el botón, con Esc o al cambiar de vista
function playVideo(id) {
  const box = document.createElement('div');
  box.className = 'video';
  // YouTube exige saber desde qué web se incrusta (referrerpolicy)
  box.innerHTML = `
    <iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0" title="Vídeo"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
    <button class="btn ghost small">Cerrar</button>`;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => {
    box.remove();
    document.body.classList.remove('no-scroll');
    document.removeEventListener('keydown', onKey);
  };
  $('button', box).addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  onLeave(close);
  document.body.classList.add('no-scroll');
  document.body.append(box);
}

export async function players() {
  app.innerHTML = '<p class="empty">Cargando jugadores…</p>';
  const rows = await load(api('/api/players'));
  app.innerHTML = `
    <div class="page-head"><div><h1>Jugadores</h1><p>Los inventarios más grandes.</p></div></div>
    <div class="player-list">${rows.map((p, i) => `
      <a class="player-row" href="${link(p.id)}">
        <span class="muted">${i + 1}</span>
        ${avatar(p)}
        <b>${esc(p.username)}</b>
        <span class="pill">${stars(p.prestige)}Nv. ${count(p.level)}</span>
        <span class="muted">${count(p.count)} skins · ${count(p.saved)} en su colección</span>
      </a>`).join('') || '<p class="empty">Todavía no hay nadie con skins.</p>'}</div>`;
}

export async function profile(id) {
  app.innerHTML = '<p class="empty">Cargando colección…</p>';
  const data = await load(api(`/api/players/${encodeURIComponent(id)}`));
  const mine = user?.id === data.id;
  let items = data.collection;
  let shown = PAGE;
  app.innerHTML = `
    <div class="page-head">
      <div class="profile-head">
        ${avatar(data, 'big')}
        <div>
        <h1>${mine ? 'Mi colección' : esc(data.username)} ${data.clan ? `<span class="pill clan-tag" title="Clan ${esc(data.clan.name)}">${esc(data.clan.tag)}</span>` : ''}</h1>
        <p>${mine ? 'Todo el mundo puede verla. Las skins guardadas aquí no se pueden vender ni apostar.' : 'Colección personal'}</p>
        </div>
      </div>
      <div class="toolbar">
        ${mine ? '<button class="btn primary" id="withdraw">Retirar inventario a mi cuenta de steam</button>' : ''}
        ${mine ? '<button class="btn ghost" id="share">Copiar enlace</button>' : ''}
        <a class="btn ghost" href="#/players">Ver jugadores</a>
      </div>
    </div>
    <div class="inv-stats" id="stats"></div>
    ${!mine && user ? `<section class="panel transfer">
      <h2>Enviar saldo a ${esc(data.username)}</h2>
      <form class="transfer-form" id="transfer">
        <input class="input" name="amount" type="number" min="1" step="0.01" placeholder="€" aria-label="Euros" required>
        <input class="input" name="message" maxlength="100" placeholder="Mensaje (opcional)" aria-label="Mensaje">
        <button class="btn primary">Enviar</button>
      </form>
      <p class="muted" id="transfer-info"></p>
    </section>` : ''}
    ${mine ? '<section class="panel transfer" id="transfers" hidden><h2>Envíos de saldo</h2><p class="muted" id="transfer-info"></p><div class="transfer-list" id="transfer-list"></div></section>' : ''}
    <section class="panel life-profile">
      ${data.life.portrait ? `<div class="life-scene small life-portrait"><img src="${esc(data.life.portrait)}" alt="Retrato de ${esc(data.username)} hecho por la IA"></div>` : lifeScene(data.life.look, data.life, 'small')}
      <div>
        <h2>${mine ? 'Mi vida' : 'Su vida'} <span class="pill life-rank">${esc(data.life.title)}</span></h2>
        <p class="muted">Patrimonio: <b>${euro(data.life.worth)}</b></p>
        <p class="muted">Vive en: ${data.life.house.icon} ${esc(data.life.house.name)} · Se mueve en: ${data.life.car.image ? `<img class="inline-car" src="${esc(data.life.car.image)}" alt="">` : data.life.car.icon} ${esc(data.life.car.name)}</p>
        <p class="muted">${data.life.watches ? `Relojes: ${count(data.life.watches)}${data.life.watch ? ` · lleva ${data.life.watch.image ? `<img class="inline-watch" src="${esc(data.life.watch.image)}" alt="">` : data.life.watch.icon} ${esc(data.life.watch.name)}` : ''}` : 'Sin relojes de lujo… todavía.'}</p>
        ${mine ? '<a class="btn ghost small" href="#/life">Ir a Mi vida</a>' : ''}
      </div>
    </section>
    <section class="panel badges-panel">
      <h2>Logros <span class="muted">${data.achievements.filter((a) => a.at).length} / ${data.achievements.length}</span></h2>
      <div class="badges">${[...data.achievements].sort((a, b) => Boolean(b.at) - Boolean(a.at)).map((a) => `
        <div class="${a.at ? '' : 'locked'}" title="${a.at ? `Conseguido el ${new Date(a.at).toLocaleDateString('es-ES')}` : 'Sin conseguir'}"><i aria-hidden="true">${a.icon}</i><b>${esc(a.name)}</b><small>${esc(a.text)}</small></div>`).join('')}</div>
    </section>
    <div class="item-grid" id="collection"></div>`;

  const draw = () => {
    $('#stats').innerHTML = [
      [stars(data.prestige) + count(data.level), 'Nivel'],
      [count(data.inventory.count), 'Skins en total'],
      [euro(data.inventory.value), 'Valor del inventario'],
      [count(items.length), 'En la colección'],
    ].map(([v, l]) => `<div class="stat-card"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');
    const left = items.length - shown;
    $('#collection').innerHTML = items.slice(0, shown).map((it, i) => itemCard(it, {
      i, foot: mine ? '<button class="btn ghost small" data-remove>Quitar</button>' : '',
    })).join('') || `<p class="empty wide">${mine ? 'Aún no has guardado ninguna skin. <a href="#/inventory">Elige alguna de tu inventario →</a>' : 'Aún no ha guardado ninguna skin.'}</p>`;
    if (left > 0) $('#collection').insertAdjacentHTML('beforeend', `<button class="btn ghost wide" data-more>Mostrar más · quedan ${count(left)}</button>`);
  };
  $('#collection').addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) { shown += PAGE; draw(); return; }
    const btn = e.target.closest('[data-remove]'); if (!btn) return;
    const { uid } = btn.closest('[data-uid]').dataset;
    run(btn, async () => {
      setUser((await post('/api/collection/remove', { uid })).account);
      toast('Ha vuelto a tu inventario', 'good');
      items = items.filter((it) => it.uid !== uid);
      if ($('#collection')) draw();
    });
  });
  /* ---------- Enviar saldo ---------- */
  const loadTransfers = async () => {
    const t = await load(api('/api/transfer'));
    if (!$('#transfer-info')) return;
    $('#transfer-info').textContent = `Hace falta el nivel ${t.level}. Puedes enviar hasta ${euro(t.daily)} al día: hoy te quedan ${euro(t.left)}.`;
    if (!mine) return;
    $('#transfers').hidden = false;
    $('#transfer-list').innerHTML = t.history.map((h) => `
      <div class="${h.sent ? 'sent' : 'got'}">
        <b class="${h.sent ? 'bad' : 'good'}">${h.sent ? '−' : '+'}${euro(h.amount)}</b>
        <span>${h.sent ? 'A' : 'De'} <a href="${link(h.id)}">${esc(h.username)}</a>${h.message ? ` · «${esc(h.message)}»` : ''}</span>
        <small class="muted">${new Date(h.at).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}</small>
      </div>`).join('') || '<p class="muted">Aún no has enviado ni recibido saldo. Para enviar, entra en el perfil de otro jugador.</p>';
  };
  if (user) loadTransfers().catch(() => {});
  $('#transfer')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const amount = Number(form.amount.value);
    if (!(amount >= 1)) { toast('Envía 1 € como mínimo', 'bad'); return; }
    if (!confirm(`¿Enviar ${euro(amount)} a ${data.username}? No se puede deshacer.`)) return;
    run(form.querySelector('button'), async () => {
      const res = await post('/api/transfer', { to: data.id, amount, message: form.message.value });
      setUser(res.account);
      toast(`Has enviado ${euro(res.amount)} a ${res.to}`, 'good');
      form.reset();
      loadTransfers().catch(() => {});
    });
  });
  $('#withdraw')?.addEventListener('click', () => playVideo('dQw4w9WgXcQ'));
  $('#share')?.addEventListener('click', async () => {
    const url = new URL(link(data.id), location.href).href;
    try { await navigator.clipboard.writeText(url); toast('Enlace copiado', 'good'); } catch { toast(url); }
  });
  draw();
}

export function collection() {
  if (!user) { goLogin(); return undefined; }
  return profile(user.id);
}
