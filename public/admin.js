// Administración: cajas personalizadas y rol de los usuarios. El servidor comprueba
// el rol en cada petición; aquí solo se evita enseñar la vista a los demás.
import { STATUS, when, replyHTML } from './suggestions.js';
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
          <div class="admin-head"><h2 id="form-title"></h2><button type="button" class="btn ghost small ai-only" id="ai-case" title="La IA elige el tema, el nombre, las skins, las probabilidades y dibuja la imagen" hidden>✨ Caja con IA</button></div>
          <label class="field ai-only" hidden>Instrucciones para la IA <span class="muted">(opcional)</span>
            <textarea class="input" name="instructions" rows="2" maxlength="600" placeholder="Por ejemplo: una caja de AWP azules por debajo de 50 €, con un cuchillo Doppler como premio gordo"></textarea>
            <small class="muted">Las usa al pulsar «✨ Caja con IA» y «✨ Imagen con IA». Si lo dejas vacío, la IA decide todo.</small>
          </label>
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
          <div class="field"><span class="admin-head">Imagen<button type="button" class="btn ghost small ai-only" id="ai-image" title="La IA dibuja una imagen según el nombre de la caja y las instrucciones" hidden>✨ Imagen con IA</button></span><div class="admin-images" id="images"></div></div>
          <p class="muted">El precio se calcula solo a partir de lo que valen las skins, como en las demás cajas.</p>
          <p class="muted" id="edit-note" hidden>Si cambias las skins o las probabilidades, se cancelan las batallas sin empezar que usen esta caja y se devuelve el dinero.</p>
          <div class="admin-search"><button class="btn primary big" id="save"></button><button type="button" class="btn ghost big" id="cancel-edit" hidden>Cancelar</button></div>
        </form>
      </section>
      <section>
        <form class="panel broadcast-admin" id="broadcast-form">
          <h2>📢 Aviso a todos</h2>
          <p class="muted">Sale en grande, a pantalla completa, a todos los que están en la web ahora, con o sin sesión. Para cosas importantes, como un reinicio.</p>
          <div id="broadcast-live"></div>
          <textarea class="input" name="text" rows="3" maxlength="500" placeholder="Por ejemplo: en 5 minutos se reinicia la web para añadir novedades. Termina lo que estés jugando." aria-label="Texto del aviso" required></textarea>
          <div class="admin-search">
            <select class="select" name="minutes" aria-label="Durante cuánto tiempo lo ven también quienes entren">
              <option value="5">Lo ven también quienes entren en los próximos 5 minutos</option>
              <option value="15">… en los próximos 15 minutos</option>
              <option value="30">… en los próximos 30 minutos</option>
              <option value="60">… en la próxima hora</option>
            </select>
            <button class="btn primary">Avisar a todos</button>
          </div>
        </form>
        <div class="panel">
          <div class="admin-head"><h2>Sugerencias <span class="pill ready" id="pending-count" hidden></span></h2>
            <select class="select" id="sq" aria-label="Qué sugerencias ver">
              <option value="pending">Pendientes</option><option value="done">Añadidas</option><option value="rejected">Descartadas</option><option value="">Todas</option>
            </select></div>
          <div id="suggestions"></div>
        </div>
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
  let drawn = []; // imágenes que ha dibujado la IA: su dirección
  let theme = ''; // el tema que eligió la IA para la caja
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
    const images = [...drawn.map((url) => ({ id: url, image: url, name: 'Dibujada por la IA' })), ...chosen, ...all.filter((c) => c.kind === 'case')];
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
    const instructions = form.elements.instructions.value; // no se borran al cambiar de caja
    form.reset();
    form.elements.instructions.value = instructions;
    theme = box?.theme || '';
    drawn = box?.image?.startsWith('/api/case-images/') ? [box.image] : [];
    form.elements.name.value = box?.name ?? '';
    chosen = box ? [...box.items] : [];
    sortChosen();
    weights = { ...box?.odds };
    image = box && ([...chosen, ...all].find((x) => x.image === box.image)?.id ?? (drawn[0] || null));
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
  api('/api/ai').then(({ enabled }) => { if (form.isConnected) form.querySelectorAll('.ai-only').forEach((el) => { el.hidden = !enabled; }); }).catch(() => {});
  // Mientras la IA piensa, el botón lo dice
  const thinking = (btn, fn) => run(btn, async () => {
    const label = btn.textContent;
    btn.textContent = '✨ Pensando…';
    try { await fn(); } finally { btn.textContent = label; }
  });
  $('#ai-case').addEventListener('click', () => thinking($('#ai-case'), async () => {
    const draft = await post('/api/admin/cases/ai', { instructions: form.elements.instructions.value });
    if (!form.isConnected) return;
    await fill(draft);
    toast(`La IA propone «${draft.name}»`, 'good');
  }));
  // Solo cambia la imagen: lo demás del formulario se queda como está
  $('#ai-image').addEventListener('click', () => thinking($('#ai-image'), async () => {
    const { image: url } = await post('/api/admin/cases/ai/image', { name: form.elements.name.value, theme, instructions: form.elements.instructions.value });
    if (!form.isConnected) return;
    drawn = [url, ...drawn];
    image = url;
    drawChosen();
  }));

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

  /* ---------- Aviso a todos ---------- */
  const bform = $('#broadcast-form');
  const drawBroadcast = ({ notice }) => {
    $('#broadcast-live').innerHTML = notice ? `
      <div class="broadcast-live">
        <small class="muted">Aviso vigente de ${esc(notice.by)} · lo ven quienes entren hasta las ${new Date(notice.until).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</small>
        <p>${esc(notice.text)}</p>
        <button type="button" class="btn ghost small" id="broadcast-stop">Retirar aviso</button>
      </div>` : '';
  };
  bform.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = bform.elements.text.value.trim();
    if (!text) return;
    if (!confirm(`¿Enviar este aviso a todos los que están en la web?\n\n${text}`)) return;
    run($('button.primary', bform), async () => {
      drawBroadcast(await post('/api/admin/broadcast', { text, minutes: Number(bform.elements.minutes.value) }));
      bform.elements.text.value = '';
      toast('Aviso enviado a todos', 'good');
    });
  });
  bform.addEventListener('click', (e) => {
    const stop = e.target.closest('#broadcast-stop'); if (!stop) return;
    if (!confirm('¿Retirar el aviso? A quien lo tenga en pantalla se le cerrará.')) return;
    run(stop, async () => {
      drawBroadcast(await api('/api/admin/broadcast', { method: 'DELETE' }));
      toast('Aviso retirado', 'good');
    });
  });
  api('/api/admin/broadcast').then((data) => { if (bform.isConnected) drawBroadcast(data); }).catch(() => {});

  /* ---------- Sugerencias ---------- */
  const findSuggestions = searcher(() => api(`/api/admin/suggestions?${new URLSearchParams({ status: $('#sq').value })}`), (data) => {
    $('#pending-count').hidden = !data.pending;
    $('#pending-count').textContent = num(data.pending);
    $('#suggestions').innerHTML = data.suggestions.map((s) => `
      <div class="suggestion" data-id="${esc(s.id)}">
        <p>${esc(s.text)}</p>
        <small class="muted"><a href="#/user/${esc(s.userId)}">${esc(s.username)}</a> · ${when(s.createdAt)} · <span class="pill ${STATUS[s.status].cls}">${STATUS[s.status].label}</span></small>
        ${replyHTML(s.reply)}
        <form class="suggestion-answer" hidden>
          <textarea class="input" name="reply" rows="3" maxlength="1000" placeholder="Escribe la respuesta que verá en su apartado de sugerencias" aria-label="Respuesta">${esc(s.reply?.text || '')}</textarea>
          <div class="toolbar"><button class="btn primary small">${s.reply ? 'Guardar respuesta' : 'Enviar respuesta'}</button><button type="button" class="btn ghost small" data-cancel>Cancelar</button>
            ${s.reply ? '<button type="button" class="btn ghost small" data-unreply>Quitar respuesta</button>' : ''}</div>
        </form>
        <div class="toolbar">
          <button class="btn ghost small" data-answer>${s.reply ? 'Editar respuesta' : 'Responder'}</button>
          ${s.status === 'done' ? '' : '<button class="btn ghost small" data-status="done" title="Se le avisa de que ya está en la web">Añadida</button>'}
          ${s.status === 'rejected' ? '' : '<button class="btn ghost small" data-status="rejected" title="Se le avisa de que no se va a añadir">Descartar</button>'}
          ${s.status === 'pending' ? '' : '<button class="btn ghost small" data-status="pending">Pendiente</button>'}
          <button class="btn ghost small" data-remove>Eliminar</button>
        </div>
      </div>`).join('') || '<p class="muted">No hay ninguna.</p>';
  });
  $('#sq').addEventListener('change', findSuggestions.now);
  const reply = (btn, id, text) => run(btn, async () => {
    await post(`/api/admin/suggestions/${encodeURIComponent(id)}/reply`, { text });
    toast(text ? 'Respuesta enviada: le llega un aviso' : 'Respuesta quitada', 'good');
    if (form.isConnected) await findSuggestions.now();
  });
  // Responder abre un cuadro debajo de la sugerencia
  const answering = (box, on) => {
    $('.suggestion-answer', box).hidden = !on;
    $('[data-answer]', box).hidden = on;
    if (on) $('textarea', box).focus();
  };
  $('#suggestions').addEventListener('submit', (e) => {
    e.preventDefault();
    const box = e.target.closest('[data-id]');
    const text = e.target.elements.reply.value.trim();
    if (!text) { toast('Escribe la respuesta', 'bad'); return; }
    reply($('button', e.target), box.dataset.id, text);
  });
  $('#suggestions').addEventListener('click', (e) => {
    const box = e.target.closest('[data-id]'); if (!box) return;
    if (e.target.closest('[data-answer]')) { answering(box, true); return; }
    if (e.target.closest('[data-cancel]')) { answering(box, false); return; }
    const unreply = e.target.closest('[data-unreply]');
    if (unreply) { if (confirm('¿Quitar la respuesta? Dejará de verla.')) reply(unreply, box.dataset.id, ''); return; }
    const btn = e.target.closest('[data-status], [data-remove]'); if (!btn) return;
    const { id } = box.dataset;
    if (btn.matches('[data-remove]') && !confirm('¿Eliminar esta sugerencia? A quien la envió no se le avisa.')) return;
    run(btn, async () => {
      if (btn.matches('[data-remove]')) await api(`/api/admin/suggestions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      else await post(`/api/admin/suggestions/${encodeURIComponent(id)}`, { status: btn.dataset.status });
      if (form.isConnected) await findSuggestions.now();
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
        ${u.role === 'admin' ? '<span class="pill">Admin</span>' : u.blocked
    ? `<span class="pill off">Bloqueado</span><button class="btn ghost small" data-unblock="${esc(u.id)}">Desbloquear</button>`
    : `<button class="btn ghost small" data-grant="${esc(u.id)}">Hacer admin</button><button class="btn ghost small danger" data-block="${esc(u.id)}">Bloquear</button>`}
      </div>`).join('') || '<p class="muted">No hay usuarios que coincidan.</p>';
  });
  $('#uq').addEventListener('input', findUsers.later);
  $('#users').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-grant], [data-block], [data-unblock]'); if (!btn) return;
    const target = users.find((u) => u.id === (btn.dataset.grant || btn.dataset.block || btn.dataset.unblock));
    const done = async (text) => {
      toast(text, 'good');
      if (form.isConnected) await findUsers.now();
    };
    if (btn.dataset.block) {
      const reason = prompt(`¿Bloquear a ${target.username}? No podrá entrar, se cerrarán sus sesiones y se retirarán sus anuncios del mercado. Le llegará un correo con el motivo.\n\nMotivo (opcional):`);
      if (reason === null) return;
      run(btn, async () => {
        await post(`/api/admin/users/${target.id}/block`, { blocked: true, reason });
        await done(`${target.username} está bloqueado`);
      });
      return;
    }
    if (btn.dataset.unblock) {
      run(btn, async () => {
        await post(`/api/admin/users/${target.id}/block`, { blocked: false });
        await done(`${target.username} ya puede volver a entrar`);
      });
      return;
    }
    if (!confirm(`¿Hacer administrador a ${target.username}? Podrá crear, editar y eliminar cajas, bloquear cuentas y nombrar a otros administradores. Le llegará un correo.`)) return;
    run(btn, async () => {
      await post(`/api/admin/users/${target.id}/admin`);
      await done(`${target.username} ya es administrador`);
    });
  });

  drawCases();
  await Promise.all([fill(), findUsers.now(), findSuggestions.now()]);
}
