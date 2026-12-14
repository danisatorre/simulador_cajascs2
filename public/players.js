// Perfil público de cada jugador, con su colección personal, y lista de jugadores
import { $, app, esc, euro, api, post, user, setUser, goLogin, load, toast, run, itemCard, avatar } from './core.js';

const count = (n) => n.toLocaleString('es-ES');
const PAGE = 300; // skins de la colección que se dibujan de una vez
const link = (id) => `#/user/${id}`;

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
        <span class="pill">Nv. ${p.level}</span>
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
        <h1>${mine ? 'Mi colección' : esc(data.username)}</h1>
        <p>${mine ? 'Todo el mundo puede verla. Las skins guardadas aquí no se pueden vender ni apostar.' : 'Colección personal'}</p>
        </div>
      </div>
      <div class="toolbar">
        ${mine ? '<a class="btn primary" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ" target="_blank" rel="noopener">Retirar inventario a mi cuenta de steam</a>' : ''}
        ${mine ? '<button class="btn ghost" id="share">Copiar enlace</button>' : ''}
        <a class="btn ghost" href="#/players">Ver jugadores</a>
      </div>
    </div>
    <div class="inv-stats" id="stats"></div>
    <div class="item-grid" id="collection"></div>`;

  const draw = () => {
    $('#stats').innerHTML = [
      [data.level, 'Nivel'],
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
