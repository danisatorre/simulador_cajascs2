/* Simulador de cajas CS2 — frontend */
(() => {
  'use strict';

  const RARITY = {
    milspec:    { label: 'Grado militar', color: '#4b69ff', rank: 1 },
    restricted: { label: 'Restringido',   color: '#8847ff', rank: 2 },
    classified: { label: 'Clasificado',   color: '#d32ce6', rank: 3 },
    covert:     { label: 'Encubierto',    color: '#eb4b4b', rank: 4 },
    gold:       { label: '★ Especial raro', color: '#e4ae39', rank: 5 },
  };
  const REEL_LEN = 64;
  const WIN_INDEX = 56;

  const $ = (sel, root = document) => root.querySelector(sel);
  const app = $('#app');
  const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const randItem = (arr) => arr[Math.floor(Math.random() * arr.length)];

  /* ---------- Preferencias (se guardan en el navegador) ---------- */
  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
    },
  };
  const prefs = store.get('cs2sim.prefs', { quick: false, sound: true, count: 1 });
  const savePrefs = () => store.set('cs2sim.prefs', prefs);

  /* ---------- Cuenta ---------- */
  let user = null; // { username, email, stats, inventoryCount }
  function setUser(next) {
    user = next;
    $('#stats').hidden = !user;
    $('#inv-count').hidden = !user;
    $('#account').innerHTML = user
      ? `<span class="account-name" title="${esc(user.email)}">${esc(user.username)}</span><button class="btn ghost small" id="logout">Salir</button>`
      : '<a class="btn primary small" href="#/login">Iniciar sesión</a>';
    if (!user) return;
    $('#stat-opened').textContent = user.stats.opened.toLocaleString('es-ES');
    $('#stat-spent').textContent = euro.format(user.stats.spent);
    $('#inv-count').textContent = user.inventoryCount;
  }
  // Tras entrar se vuelve a la página desde la que se pidió la sesión
  let returnTo = '#/';
  function goLogin() {
    if (!/^#\/(login|register)/.test(location.hash)) returnTo = location.hash || '#/';
    location.hash = '#/login';
  }

  /* ---------- Sonido (Web Audio, sin archivos) ---------- */
  let audio;
  function ac() {
    if (!prefs.sound) return null;
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    return audio;
  }
  function tone(freq, start, dur, type = 'sine', vol = 0.06) {
    const ctx = ac(); if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    const t = ctx.currentTime + start;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  const tick = () => tone(2100, 0, 0.03, 'triangle', 0.035);
  function revealSound(rarity) {
    const rank = RARITY[rarity]?.rank || 1;
    const base = [330, 392, 440, 523, 587][rank - 1];
    [0, 4, 7, 12].slice(0, 1 + rank).forEach((st, i) =>
      tone(base * 2 ** (st / 12), i * 0.09, 0.5, rank >= 4 ? 'triangle' : 'sine', 0.07));
  }

  /* ---------- API ---------- */
  const cache = { list: null, cases: new Map() };
  async function api(url, opts) {
    const res = await fetch(url, opts);
    if (!res.ok) {
      const err = new Error((await res.json().catch(() => ({}))).error || res.statusText);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }
  const post = (url, body = {}) => api(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const getCases = async () => (cache.list ||= await api('/api/cases'));
  async function getCase(id) {
    if (!cache.cases.has(id)) cache.cases.set(id, await api(`/api/cases/${encodeURIComponent(id)}`));
    return cache.cases.get(id);
  }

  /* ---------- Helpers de render ---------- */
  function splitName(name) {
    const [weapon, skin] = name.split(' | ');
    return { weapon, skin: skin || 'Vanilla' };
  }
  function formatDate(d) {
    if (!d) return 'Nueva';
    return new Date(d + 'T00:00:00').toLocaleDateString('es-ES', { month: 'short', year: 'numeric' });
  }
  function priceText(it) {
    if (it.price == null) return 'Sin precio';
    return (it.priceEstimated ? '≈ ' : '') + euro.format(it.price);
  }
  const priceTitle = (it) => (it.price == null ? 'No hay datos de mercado para este objeto'
    : it.priceEstimated ? 'Sin ofertas fiables ahora mismo: precio de referencia de Skinport'
      : 'Oferta más barata ahora mismo en Skinport');
  const totalPrice = (items) => items.reduce((s, it) => s + (it.price ?? 0), 0);
  function itemCard(it, i = 0, extra = '') {
    const { weapon, skin } = splitName(it.name);
    const wear = it.wearShort ? `<span class="badge wear" title="${esc(it.wear)}">${it.wearShort}</span>` : '';
    const st = it.stattrak && it.float !== undefined ? '<span class="badge st">ST™</span>' : '';
    const sub = it.float != null
      ? `<span>${it.float.toFixed(4)}</span><span>${st}${wear}</span>`
      : `<span>${esc(it.phase || RARITY[it.rarity].label)}</span>`;
    return `
      <article class="item ${extra}" style="--c:${RARITY[it.rarity].color};--i:${Math.min(i, 40)}" data-uid="${esc(it.uid || '')}">
        <img src="${esc(it.image)}" alt="${esc(it.name)}" loading="lazy">
        <div class="weapon">${st && !wear ? st + ' ' : ''}${esc(weapon)}</div>
        <div class="skin">${esc(skin)}</div>
        <div class="row">${sub}</div>
        ${it.price !== undefined ? `<div class="price" title="${priceTitle(it)}">${priceText(it)}</div>` : ''}
      </article>`;
  }

  /* ---------- Vistas ---------- */
  const views = {};
  let filters = { q: '', sort: 'new', kind: 'all' };

  views.home = async () => {
    app.innerHTML = '<p class="empty">Cargando cajas…</p>';
    const list = await getCases();
    app.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Cajas</h1>
          <p>${list.length} cajas de Counter-Strike 2 · probabilidades oficiales</p>
        </div>
        <div class="toolbar">
          <input class="input" id="q" type="search" placeholder="Buscar caja…" value="${esc(filters.q)}" autocomplete="off">
          <select class="select" id="sort">
            <option value="new">Más recientes</option>
            <option value="old">Más antiguas</option>
            <option value="az">A → Z</option>
          </select>
        </div>
      </div>
      <div class="chips" id="kind" style="margin-bottom:20px">
        <button class="chip" data-kind="all">Todas</button>
        <button class="chip" data-kind="knife">Con cuchillos</button>
        <button class="chip" data-kind="gloves">Con guantes</button>
      </div>
      <div class="case-grid" id="grid"></div>`;
    $('#sort').value = filters.sort;

    const newest = new Set(list.slice(0, 3).map((c) => c.id));
    const draw = () => {
      const q = filters.q.trim().toLowerCase();
      let rows = list.filter((c) => c.name.toLowerCase().includes(q) && (filters.kind === 'all' || c.rareLabel === filters.kind));
      if (filters.sort === 'old') rows = [...rows].reverse();
      if (filters.sort === 'az') rows = [...rows].sort((a, b) => a.name.localeCompare(b.name));
      document.querySelectorAll('#kind .chip').forEach((b) => b.classList.toggle('active', b.dataset.kind === filters.kind));
      $('#grid').innerHTML = rows.length ? rows.map((c, i) => `
        <a class="case-card" href="#/case/${encodeURIComponent(c.id)}" style="--i:${Math.min(i, 30)}">
          ${newest.has(c.id) ? '<span class="tag-new">NUEVA</span>' : ''}
          <img src="${esc(c.image)}" alt="${esc(c.name)}" loading="lazy">
          <div class="name">${esc(c.name)}</div>
          <div class="meta"><span>${formatDate(c.date)}</span><span>${c.count} skins${c.rareLabel ? ' · ★' : ''}</span></div>
        </a>`).join('') : '<p class="empty">No hay cajas que coincidan.</p>';
    };
    $('#q').addEventListener('input', (e) => { filters.q = e.target.value; draw(); });
    $('#sort').addEventListener('change', (e) => { filters.sort = e.target.value; draw(); });
    $('#kind').addEventListener('click', (e) => {
      const b = e.target.closest('[data-kind]'); if (!b) return;
      filters.kind = b.dataset.kind; draw();
    });
    draw();
  };

  views.auth = async (mode) => {
    if (user) { location.hash = returnTo; return; }
    const isNew = mode === 'register';
    app.innerHTML = `
      <form class="auth" id="auth">
        <h1>${isNew ? 'Crear cuenta' : 'Iniciar sesión'}</h1>
        <p class="muted">Tu inventario se guarda en tu cuenta.</p>
        ${isNew ? `
          <label>Correo<input class="input" name="email" type="email" autocomplete="email" maxlength="254" required></label>
          <label>Nombre de usuario<input class="input" name="username" autocomplete="username" minlength="3" maxlength="20" required></label>`
        : '<label>Correo o nombre de usuario<input class="input" name="login" autocomplete="username" required></label>'}
        <label>Contraseña<input class="input" name="password" type="password" autocomplete="${isNew ? 'new-password' : 'current-password'}" ${isNew ? 'minlength="8" placeholder="Mínimo 8 caracteres"' : ''} maxlength="128" required></label>
        <p class="auth-error" id="auth-error" role="alert" hidden></p>
        <button class="btn primary big">${isNew ? 'Crear cuenta' : 'Entrar'}</button>
        <p class="muted">${isNew ? '¿Ya tienes cuenta? <a href="#/login">Inicia sesión</a>' : '¿No tienes cuenta? <a href="#/register">Regístrate</a>'}</p>
      </form>`;
    const form = $('#auth');
    form.querySelector('input').focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button');
      btn.disabled = true;
      $('#auth-error').hidden = true;
      try {
        const data = await post(`/api/auth/${isNew ? 'register' : 'login'}`, Object.fromEntries(new FormData(form)));
        setUser(data.user);
        location.hash = returnTo;
        returnTo = '#/';
      } catch (err) {
        $('#auth-error').textContent = err.message;
        $('#auth-error').hidden = false;
        btn.disabled = false;
      }
    });
  };

  views.case = async (id) => {
    app.innerHTML = '<p class="empty">Cargando caja…</p>';
    const box = await getCase(id);
    const sorted = [...box.items].sort((a, b) => RARITY[b.rarity].rank - RARITY[a.rarity].rank);
    const rareName = box.rareLabel === 'gloves' ? 'guantes' : 'cuchillos';

    app.innerHTML = `
      <a href="#/" class="back">← Todas las cajas</a>
      <section class="case-hero">
        <img src="${esc(box.image)}" alt="${esc(box.name)}">
        <div>
          <h1>${esc(box.name)}</h1>
          <p class="sub">${box.date ? 'Lanzada ' + formatDate(box.date) : 'Contenedor reciente'} · ${box.items.length} skins${box.rare.length ? ` · ${box.rare.length} ${rareName}` : ''}</p>
        </div>
      </section>

      <section class="opener">
        <div class="reels" id="reels"></div>
        <div class="controls">
          <div class="seg" id="count">
            ${[1, 2, 3, 4, 5].map((n) => `<button data-n="${n}">×${n}</button>`).join('')}
          </div>
          <label class="toggle"><input type="checkbox" id="quick" ${prefs.quick ? 'checked' : ''}> Apertura rápida</label>
          <label class="toggle"><input type="checkbox" id="sound" ${prefs.sound ? 'checked' : ''}> Sonido</label>
          <button class="btn primary big" id="open">Abrir</button>
        </div>
      </section>

      <h2>Probabilidades</h2>
      <div class="odds">${box.odds.map((o) => `<div style="width:${o.chance}%;background:${RARITY[o.rarity].color}" title="${RARITY[o.rarity].label}"></div>`).join('')}</div>
      <div class="odds-legend">${box.odds.map((o) => `<span><span class="chip-dot" style="color:${RARITY[o.rarity].color}">●</span> ${RARITY[o.rarity].label} <b>${o.chance.toFixed(2)}%</b></span>`).join('')}</div>

      <h2>Contenido de la caja</h2>
      <div class="item-grid">${sorted.map((it, i) => itemCard(it, i)).join('')}</div>

      ${box.rare.length ? `
        <section class="rare-section">
          <h2>★ Objetos especiales raros <span class="muted" style="font-weight:400">· ${box.rare.length} ${rareName}</span></h2>
          <div class="item-grid">${box.rare.map((it, i) => itemCard(it, i)).join('')}</div>
        </section>` : ''}`;

    const reels = $('#reels');
    const countSeg = $('#count');
    const openBtn = $('#open');
    const setCount = (n) => {
      prefs.count = n; savePrefs();
      countSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('active', +b.dataset.n === n));
      openBtn.textContent = !user ? 'Inicia sesión para abrir' : `Abrir ${n > 1 ? n + ' cajas' : 'caja'} · ${euro.format(n * box.keyPrice)}`;
      buildIdleReels(reels, box, n);
    };
    countSeg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !openBtn.disabled) setCount(+b.dataset.n); });
    $('#quick').addEventListener('change', (e) => { prefs.quick = e.target.checked; savePrefs(); });
    $('#sound').addEventListener('change', (e) => { prefs.sound = e.target.checked; savePrefs(); });
    setCount(prefs.count || 1);

    const doOpen = async () => {
      if (openBtn.disabled) return;
      if (!user) return goLogin();
      openBtn.disabled = true;
      countSeg.style.pointerEvents = 'none';
      try {
        const { results, stats, inventoryCount } = await post(`/api/cases/${encodeURIComponent(box.id)}/open`, { count: prefs.count });
        if (user) setUser({ ...user, stats, inventoryCount });

        if (!prefs.quick) await spinAll(reels, box, results);
        const best = results.reduce((a, b) => (RARITY[b.rarity].rank > RARITY[a.rarity].rank ? b : a));
        revealSound(best.rarity);
        showReveal(results, doOpen);
      } catch (err) {
        if (err.status === 401) { setUser(null); goLogin(); } else alert('Error al abrir la caja: ' + err.message);
      } finally {
        openBtn.disabled = false;
        countSeg.style.pointerEvents = '';
      }
    };
    openBtn.addEventListener('click', doOpen);
  };

  views.inventory = async () => {
    if (!user) return goLogin();
    app.innerHTML = '<p class="empty">Cargando inventario…</p>';
    const { items: inventory, stats, pricesUpdatedAt } = await api('/api/inventory');
    setUser({ ...user, stats, inventoryCount: inventory.length });
    const priceInfo = pricesUpdatedAt
      ? `Precios de mercado de Skinport, actualizados a las ${new Date(pricesUpdatedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}.`
      : 'Los precios de mercado no están disponibles ahora mismo.';
    let rarityFilter = 'all';
    let sort = 'new';
    const counts = Object.fromEntries(Object.keys(RARITY).map((r) => [r, 0]));
    inventory.forEach((it) => counts[it.rarity]++);
    const st = inventory.filter((i) => i.stattrak).length;

    app.innerHTML = `
      <div class="page-head">
        <div><h1>Inventario</h1><p>${priceInfo}</p></div>
        <button class="btn ghost" id="clear" ${inventory.length ? '' : 'disabled'}>Vaciar inventario</button>
      </div>
      <div class="inv-stats">
        <div class="stat-card"><div class="v">${stats.opened.toLocaleString('es-ES')}</div><div class="l">Cajas abiertas</div></div>
        <div class="stat-card"><div class="v">${euro.format(stats.spent)}</div><div class="l">Gastado en llaves</div></div>
        <div class="stat-card"><div class="v">${euro.format(totalPrice(inventory))}</div><div class="l">Valor del inventario</div></div>
        <div class="stat-card"><div class="v">${st}</div><div class="l">StatTrak™</div></div>
        ${Object.entries(RARITY).map(([k, r]) => `
          <div class="stat-card"><div class="v">${counts[k]}</div><div class="l"><i style="background:${r.color}"></i>${r.label}</div></div>`).join('')}
      </div>
      <div class="inv-bar">
        <div class="chips" id="rf">
          <button class="chip" data-r="all">Todo</button>
          ${Object.entries(RARITY).reverse().map(([k, r]) => `<button class="chip" data-r="${k}"><span class="dot" style="background:${r.color}"></span>${r.label}</button>`).join('')}
        </div>
        <select class="select" id="isort">
          <option value="new">Más recientes</option>
          <option value="price">Mayor precio</option>
          <option value="rarity">Mayor rareza</option>
          <option value="float">Mejor float</option>
        </select>
      </div>
      <div class="item-grid" id="inv"></div>`;

    const draw = () => {
      let rows = rarityFilter === 'all' ? inventory : inventory.filter((i) => i.rarity === rarityFilter);
      if (sort === 'price') rows = [...rows].sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
      if (sort === 'rarity') rows = [...rows].sort((a, b) => RARITY[b.rarity].rank - RARITY[a.rarity].rank);
      if (sort === 'float') rows = [...rows].sort((a, b) => (a.float ?? 2) - (b.float ?? 2));
      document.querySelectorAll('#rf .chip').forEach((b) => b.classList.toggle('active', b.dataset.r === rarityFilter));
      const shown = rows.slice(0, 300);
      $('#inv').innerHTML = shown.length
        ? shown.map((it, i) => itemCard(it, i, 'clickable')).join('') + (rows.length > 300 ? `<p class="empty" style="grid-column:1/-1">Mostrando 300 de ${rows.length}</p>` : '')
        : '<p class="empty" style="grid-column:1/-1">Aún no hay nada aquí. <a href="#/" style="color:var(--accent)">Abre alguna caja →</a></p>';
    };
    $('#rf').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) { rarityFilter = b.dataset.r; draw(); } });
    $('#isort').addEventListener('change', (e) => { sort = e.target.value; draw(); });
    $('#inv').addEventListener('click', (e) => {
      const card = e.target.closest('[data-uid]'); if (!card) return;
      const it = inventory.find((i) => i.uid === card.dataset.uid);
      if (it) showReveal([it]);
    });
    $('#clear').addEventListener('click', async () => {
      if (!confirm('¿Vaciar el inventario y reiniciar las estadísticas?')) return;
      try {
        await api('/api/inventory', { method: 'DELETE' });
        route();
      } catch (err) {
        if (err.status === 401) { setUser(null); goLogin(); } else alert('No se pudo vaciar el inventario: ' + err.message);
      }
    });
    draw();
  };

  /* ---------- Ruleta ---------- */
  function fillerItem(box) {
    // Relleno con las mismas probabilidades que el sorteo real
    let r = Math.random() * 100;
    for (const o of box.odds) {
      if (r < o.chance) return o.rarity === 'gold' ? { rarity: 'gold', placeholder: true } : randItem(box.items.filter((i) => i.rarity === o.rarity));
      r -= o.chance;
    }
    return randItem(box.items);
  }
  function reelItemHTML(it, box) {
    const color = RARITY[it.rarity].color;
    if (it.rarity === 'gold') {
      const img = box.rareImage || box.image;
      return `<div class="reel-item" style="--c:${color}"><img src="${esc(img)}" alt="" data-gold><span>★ Objeto raro</span></div>`;
    }
    return `<div class="reel-item" style="--c:${color}"><img src="${esc(it.image)}" alt=""><span>${esc(it.name)}</span></div>`;
  }
  function buildIdleReels(container, box, n) {
    container.classList.toggle('multi', n > 1);
    container.innerHTML = Array.from({ length: n }, () => `
      <div class="reel"><div class="strip">${Array.from({ length: 16 }, () => reelItemHTML(fillerItem(box), box)).join('')}</div></div>`).join('');
    container.querySelectorAll('.strip').forEach((s) => {
      const reelW = s.parentElement.clientWidth;
      const w = s.firstElementChild.offsetWidth + 6;
      s.style.transform = `translateX(${reelW / 2 - (8 * w + w / 2)}px)`;
    });
  }

  function spinReel(reel, box, winner, duration, withTicks) {
    const items = Array.from({ length: REEL_LEN }, (_, i) => (i === WIN_INDEX ? winner : fillerItem(box)));
    const strip = reel.querySelector('.strip');
    strip.style.transform = 'translateX(0)';
    strip.innerHTML = items.map((it) => reelItemHTML(it, box)).join('');

    const w = strip.firstElementChild.offsetWidth + 6;
    const reelW = reel.clientWidth;
    const jitter = (Math.random() - 0.5) * w * 0.8;
    const target = reelW / 2 - (WIN_INDEX * w + w / 2) - jitter;

    const anim = strip.animate(
      [{ transform: 'translateX(0)' }, { transform: `translateX(${target}px)` }],
      { duration, easing: 'cubic-bezier(0.08, 0.6, 0.12, 1)', fill: 'forwards' },
    );

    if (withTicks) {
      let last = -1;
      const loop = () => {
        if (anim.playState !== 'running') return;
        const x = new DOMMatrix(getComputedStyle(strip).transform).m41;
        const idx = Math.floor((reelW / 2 - x) / w);
        if (idx !== last) { last = idx; tick(); }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }

    return anim.finished.then(() => {
      strip.style.transform = `translateX(${target}px)`;
      anim.cancel();
      const win = strip.children[WIN_INDEX];
      if (winner.rarity === 'gold') {
        const img = win.querySelector('img');
        img.src = winner.image;
        win.querySelector('span').textContent = winner.name;
      }
      win.classList.add('win');
      reel.classList.add('done');
    });
  }

  async function spinAll(container, box, results) {
    container.classList.toggle('multi', results.length > 1);
    container.innerHTML = results.map(() => '<div class="reel"><div class="strip"></div></div>').join('');
    const reels = [...container.querySelectorAll('.reel')];
    await Promise.all(results.map((r, i) => spinReel(reels[i], box, r, 5600 + i * 280, i === 0)));
    if (results.some((r) => RARITY[r.rarity].rank >= 4)) {
      container.closest('.opener').classList.add('shake');
      setTimeout(() => container.closest('.opener')?.classList.remove('shake'), 600);
    }
    await sleep(700);
  }

  /* ---------- Modal de resultado ---------- */
  const modal = $('#modal');
  let againHandler = null;
  function showReveal(items, onAgain) {
    againHandler = onAgain || null;
    $('#modal-again').hidden = !onAgain;
    const total = items.length > 1
      ? `<p class="reveal-total">Valor total <b>${euro.format(totalPrice(items))}</b></p>` : '';
    $('#modal-content').innerHTML = `<div class="reveal-grid">${items.map((it, i) => {
      const r = RARITY[it.rarity];
      const pos = it.float != null ? (it.float * 100).toFixed(2) : null;
      return `
        <div class="reveal ${it.rarity}" style="--c:${r.color};--i:${i}">
          <img src="${esc(it.image)}" alt="${esc(it.name)}">
          <div class="rarity">${r.label}</div>
          <div class="title">${it.stattrak ? 'StatTrak™ ' : ''}${esc(it.name)}</div>
          <div class="price" title="${priceTitle(it)}">${priceText(it)}</div>
          <div class="details">
            ${it.wear ? `<span class="badge wear">${esc(it.wear)}</span>` : '<span class="badge wear">Sin desgaste</span>'}
            ${it.stattrak ? '<span class="badge st">ST™</span>' : ''}
            ${it.phase ? `<span class="badge wear">${esc(it.phase)}</span>` : ''}
          </div>
          ${pos != null ? `<div class="float">Float ${it.float.toFixed(9)} · Patrón ${it.pattern}</div><div class="float-bar"><i style="left:${pos}%"></i></div>` : ''}
          <div class="float">${esc(it.caseName)}</div>
        </div>`;
    }).join('')}</div>${total}`;
    modal.hidden = false;
    $('#modal-again').focus();
  }
  function closeModal() { modal.hidden = true; }
  modal.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModal(); });
  $('#modal-again').addEventListener('click', () => { const fn = againHandler; closeModal(); fn?.(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeModal();
  });

  /* ---------- Router ---------- */
  async function route() {
    closeModal();
    const hash = location.hash.replace(/^#\/?/, '');
    const [page, param] = hash.split('/');
    document.querySelectorAll('[data-nav]').forEach((a) =>
      a.classList.toggle('active', a.dataset.nav === (page === 'inventory' ? 'inventory' : 'cases')));
    try {
      if (page === 'case' && param) await views.case(decodeURIComponent(param));
      else if (page === 'inventory') await views.inventory();
      else if (page === 'login' || page === 'register') await views.auth(page);
      else await views.home();
    } catch (err) {
      if (err.status === 401) { setUser(null); goLogin(); return; }
      app.innerHTML = `<p class="empty">No se pudo cargar: ${esc(err.message)}. <a href="#/" style="color:var(--accent)">Volver</a></p>`;
    }
    window.scrollTo({ top: 0 });
  }
  window.addEventListener('hashchange', route);
  $('#account').addEventListener('click', async (e) => {
    if (!e.target.closest('#logout')) return;
    try {
      await post('/api/auth/logout');
      setUser(null);
      route();
    } catch (err) { alert('No se pudo cerrar la sesión: ' + err.message); }
  });

  // Si falla (p. ej. base de datos caída) se puede seguir viendo las cajas
  api('/api/auth/me').catch(() => ({ user: null })).then((data) => {
    setUser(data.user);
    route();
  });
})();
