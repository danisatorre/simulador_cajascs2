// Administración: cajas personalizadas y rol de los usuarios. El servidor comprueba
// el rol en cada petición; aquí solo se evita enseñar la vista a los demás.
import { $, app, RARITY, esc, euro, num, percent, api, post, send, user, goLogin, load, toast, run, showError, itemCard, avatar } from './core.js';

const TYPING = 250; // ms sin escribir antes de buscar
const round = (n) => Math.round(n * 1000) / 1000;

export async function admin() {
  if (!user) { goLogin(); return; }
  if (user.role !== 'admin') {
    app.innerHTML = '<p class="empty">Solo pueden entrar los administradores. <a href="#/">Volver</a></p>';
    return;
  }
  app.innerHTML = '<p class="empty">Cargando…</p>';
  let all = await load(api('/api/cases'));
  app.innerHTML = `
    <div class="page-head"><div><h1>Administración</h1><p>Cajas personalizadas y administradores de la web.</p></div></div>
    <div class="columns admin">
      <section>
        <form class="panel" id="new-case">
          <div class="admin-head"><h2 id="form-title"></h2><button type="button" class="btn ghost small" id="ai-case" title="La IA elige el tema, el nombre, las skins, las probabilidades y la imagen" hidden>✨ Caja al azar con IA</button></div>
          <p class="muted" id="ai-theme" hidden></p>
          <label class="field">Nombre<input class="input" name="name" minlength="3" maxlength="40" autocomplete="off" required></label>
          <div class="admin-search">
            <input class="input" id="iq" type="search" placeholder="Buscar skins…" aria-label="Buscar skins" autocomplete="off">
            <select class="select" id="ir" aria-label="Grado">
              <option value="">Todos los grados</option>
              ${Object.entries(RARITY).map(([k, r]) => `<option value="${k}">${r.label}</option>`).join('')}
            </select>
          </div>
          <p class="muted" id="found"></p>
          <div class="item-grid small admin-items" id="items"></div>
          <div><h2>Contenido <span class="muted" id="chosen-count"></span></h2></div>
          <div class="item-grid small admin-items" id="chosen"></div>
          <div id="odds-box" hidden>
            <div class="field">Probabilidad de cada grado. Si no suman 100, se ajustan solas.</div>
            <div class="admin-odds" id="odds"></div>
          </div>
          <div class="field">Imagen<div class="admin-images" id="images"></div></div>
          <p class="muted">El precio se calcula solo a partir de lo que valen las skins, como en las demás cajas.</p>
          <p class="muted" id="edit-note" hidden>Si cambias las skins o las probabilidades, se cancelan las batallas sin empezar que usen esta caja y se devuelve el dinero.</p>
          <div class="admin-search"><button class="btn primary big" id="save"></button><button type="button" class="btn ghost big" id="cancel-edit" hidden>Cancelar</button></div>
        </form>
      </section>
      <section>
        <div class="panel"><h2>Cajas personalizadas</h2><div id="cases"></div></div>
        <div class="panel">
          <h2>Usuarios</h2>
          <div class="admin-search"><input class="input" id="uq" type="search" placeholder="Nombre, o correo completo" aria-label="Buscar usuarios" autocomplete="off"></div>
          <div id="users"></div>
        </div>
      </section>
    </div>`;
  const form = $('#new-case');

  /* ---------- Crear o editar una caja ---------- */
  let editing = null; // id de la caja que se edita; null al crear una
  let results = [];
  let chosen = [];
  let weights = {}; // solo los que se han escrito a mano
  let image = null;
  const sortChosen = () => chosen.sort((a, b) => RARITY[b.rarity].rank - RARITY[a.rarity].rank);
  const present = () => Object.keys(RARITY).filter((r) => chosen.some((it) => it.rarity === r));
  // Por defecto, cada grado es 5 veces más raro que el anterior
  const oddsNow = () => {
    const ranks = present().map((r) => [r, 5 ** -RARITY[r].rank]);
    const total = ranks.reduce((s, [, w]) => s + w, 0);
    return Object.fromEntries(ranks.map(([r, w]) => [r, weights[r] ?? round((w / total) * 100)]));
  };
  const drawResults = () => {
    $('#items').innerHTML = results.map((it) => itemCard({ ...it, uid: it.id }, {
      cls: `still clickable ${chosen.some((c) => c.id === it.id) ? 'selected' : ''}`,
    })).join('') || '<p class="empty wide">No hay skins que coincidan.</p>';
  };
  const drawShares = () => {
    const odds = oddsNow();
    const total = Object.values(odds).reduce((s, w) => s + w, 0);
    document.querySelectorAll('#odds [data-share]').forEach((el) => { el.textContent = total > 0 ? percent(odds[el.dataset.share] / total) : '—'; });
  };
  const drawChosen = () => {
    $('#chosen-count').textContent = `· ${chosen.length} ${chosen.length === 1 ? 'skin' : 'skins'}`;
    $('#chosen').innerHTML = chosen.map((it) => itemCard({ ...it, uid: it.id }, { cls: 'still clickable' })).join('')
      || '<p class="muted wide">Pulsa las skins de arriba para añadirlas.</p>';
    $('#odds-box').hidden = !chosen.length;
    $('#odds').innerHTML = Object.entries(oddsNow()).map(([r, w]) => `
      <span><span style="color:${RARITY[r].color}">●</span> ${RARITY[r].label}</span>
      <input class="input" type="number" min="0.001" max="100" step="any" value="${w}" data-weight="${r}" aria-label="Probabilidad de ${RARITY[r].label}" required>
      <b data-share="${r}"></b>`).join('');
    drawShares();
    const images = [...chosen, ...all.filter((c) => c.kind === 'case')];
    if (!images.some((x) => x.id === image)) image = images[0].id;
    $('#images').innerHTML = images.map((x) => `
      <button type="button" data-image="${esc(x.id)}" class="${x.id === image ? 'active' : ''}" title="${esc(x.name)}"><img src="${esc(x.image)}" alt="${esc(x.name)}" loading="lazy"></button>`).join('');
  };
  // Añade o quita una skin
  const toggle = (id) => {
    if (chosen.some((it) => it.id === id)) chosen = chosen.filter((it) => it.id !== id);
    else chosen = [...chosen, results.find((it) => it.id === id)];
    sortChosen();
    drawResults();
    drawChosen();
  };
  for (const id of ['#items', '#chosen']) {
    $(id).addEventListener('click', (e) => { const card = e.target.closest('[data-uid]'); if (card) toggle(card.dataset.uid); });
  }
  $('#odds').addEventListener('input', (e) => { weights[e.target.dataset.weight] = e.target.valueAsNumber || 0; drawShares(); });
  $('#images').addEventListener('click', (e) => {
    const b = e.target.closest('[data-image]'); if (!b) return;
    image = b.dataset.image;
    document.querySelectorAll('#images button').forEach((x) => x.classList.toggle('active', x === b));
  });

  // Busca al dejar de escribir y descarta las respuestas que llegan tarde
  const searcher = (fetchRows, draw) => {
    let timer;
    let last = 0;
    const now = async () => {
      const n = ++last;
      try {
        const rows = await load(fetchRows());
        if (n === last) draw(rows);
      } catch (err) { showError(err); }
    };
    return { now, later: () => { clearTimeout(timer); timer = setTimeout(() => { if (form.isConnected) now(); }, TYPING); } };
  };
  const findItems = searcher(
    () => api(`/api/admin/items?${new URLSearchParams({ q: $('#iq').value, rarity: $('#ir').value })}`),
    (data) => {
      results = data.items;
      $('#found').textContent = data.total > results.length ? `Mostrando ${results.length} de ${data.total.toLocaleString('es-ES')}. Escribe para afinar.` : `${data.total} skins`;
      drawResults();
    },
  );
  $('#iq').addEventListener('input', findItems.later);
  $('#iq').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); }); // sin enviar el formulario
  $('#ir').addEventListener('change', findItems.now);

  // Deja el formulario con los datos de una caja, o vacío para crear otra
  const fill = (box = null) => {
    // Sin id: una caja que propone la IA, todavía sin crear
    editing = box?.id ?? null;
    form.reset();
    form.elements.name.value = box?.name ?? '';
    chosen = box ? [...box.items] : [];
    sortChosen();
    weights = { ...box?.odds };
    image = box && ([...chosen, ...all].find((x) => x.image === box.image)?.id ?? null);
    $('#form-title').textContent = editing ? `Editar «${box.name}»` : 'Crear caja';
    $('#save').textContent = editing ? 'Guardar cambios' : 'Crear caja';
    $('#cancel-edit').hidden = !box;
    $('#cancel-edit').textContent = editing ? 'Cancelar' : 'Descartar';
    $('#edit-note').hidden = !editing;
    $('#ai-theme').hidden = !box?.theme;
    $('#ai-theme').textContent = box?.theme ? `Idea de la IA: ${box.theme} Revísala y pulsa «Crear caja» para guardarla.` : '';
    drawChosen();
    return findItems.now();
  };
  $('#cancel-edit').addEventListener('click', () => fill());
  // La IA propone una caja y rellena el formulario; no se crea hasta pulsar «Crear caja»
  api('/api/ai').then(({ enabled }) => { if (form.isConnected) $('#ai-case').hidden = !enabled; }).catch(() => {});
  $('#ai-case').addEventListener('click', () => {
    const btn = $('#ai-case');
    run(btn, async () => {
      btn.textContent = '✨ Pensando…';
      try {
        const draft = await post('/api/admin/cases/ai');
        if (!form.isConnected) return;
        await fill(draft);
        toast(`La IA propone «${draft.name}»`, 'good');
      } finally { btn.textContent = '✨ Caja al azar con IA'; }
    });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run($('#save'), async () => {
      const id = editing;
      const body = { name: form.elements.name.value, items: chosen.map((it) => it.id), odds: oddsNow(), image };
      const box = id ? await send('PUT', `/api/admin/cases/${encodeURIComponent(id)}`, body) : await post('/api/admin/cases', body);
      toast(`Caja «${box.name}» ${id ? 'guardada' : 'creada'}. Cuesta ${euro(box.price)}`, 'good');
      if (!form.isConnected) return;
      if (editing === id) fill();
      await reloadCases();
    });
  });

  /* ---------- Cajas creadas ---------- */
  const drawCases = () => {
    $('#cases').innerHTML = all.filter((c) => c.kind === 'custom').reverse().map((c) => `
      <div class="admin-row">
        <img src="${esc(c.image)}" alt="">
        <a href="#/case/${encodeURIComponent(c.id)}">${esc(c.name)}<small>${c.price == null ? 'No disponible: faltan precios' : euro(c.price)}</small></a>
        <button class="btn ghost small" data-edit="${esc(c.id)}">Editar</button>
        <button class="btn ghost small" data-delete="${esc(c.id)}">Eliminar</button>
      </div>`).join('') || '<p class="muted">Todavía no hay ninguna.</p>';
  };
  const reloadCases = async () => { all = await load(api('/api/cases')); drawCases(); };
  $('#cases').addEventListener('click', (e) => {
    const edit = e.target.closest('[data-edit]');
    if (edit) {
      run(edit, async () => {
        const box = await load(api(`/api/admin/cases/${encodeURIComponent(edit.dataset.edit)}`));
        fill(box);
        form.scrollIntoView({ behavior: 'smooth' });
      });
      return;
    }
    const btn = e.target.closest('[data-delete]'); if (!btn) return;
    const box = all.find((c) => c.id === btn.dataset.delete);
    if (!confirm(`¿Eliminar la caja «${box.name}»? Las skins que ya han salido de ella no se pierden, y las batallas sin empezar que la usen se cancelan.`)) return;
    run(btn, async () => {
      await api(`/api/admin/cases/${encodeURIComponent(box.id)}`, { method: 'DELETE' });
      toast('Caja eliminada', 'good');
      if (!form.isConnected) return;
      if (editing === box.id) fill();
      await reloadCases();
    });
  });

  /* ---------- Usuarios ---------- */
  let users = [];
  const findUsers = searcher(() => api(`/api/admin/users?${new URLSearchParams({ q: $('#uq').value })}`), (rows) => {
    users = rows;
    $('#users').innerHTML = rows.map((u) => `
      <div class="admin-row">
        ${avatar(u)}
        <a href="#/user/${esc(u.id)}">${esc(u.username)}<small>Nv. ${num(u.level)} · desde el ${new Date(u.createdAt).toLocaleDateString('es-ES')}</small></a>
        ${u.role === 'admin' ? '<span class="pill">Admin</span>' : `<button class="btn ghost small" data-grant="${esc(u.id)}">Hacer admin</button>`}
      </div>`).join('') || '<p class="muted">No hay usuarios que coincidan.</p>';
  });
  $('#uq').addEventListener('input', findUsers.later);
  $('#users').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-grant]'); if (!btn) return;
    const target = users.find((u) => u.id === btn.dataset.grant);
    if (!confirm(`¿Hacer administrador a ${target.username}? Podrá crear, editar y eliminar cajas y nombrar a otros administradores.`)) return;
    run(btn, async () => {
      await post(`/api/admin/users/${target.id}/admin`);
      toast(`${target.username} ya es administrador`, 'good');
      if (form.isConnected) await findUsers.now();
    });
  });

  drawCases();
  await Promise.all([fill(), findUsers.now()]);
}
