/* Simulador de cajas CS2 — vistas principales y navegación */
import {
  $, app, RARITY, rarityLabel, esc, euro, num, percent, sleep, prefs, savePrefs, revealSound, bestOf, api, post, freshCase,
  user, setUser, refreshUser, goLogin, leaveLogin, leaveView, load, onUser, watchUser, every, toast, showError, run,
  itemCard, totalPrice, showReveal, closeModal, boxImage, waitOf, readyCases, clock,
} from './core.js';
import { idleReels, spinReel } from './reel.js';
import { upgrader } from './games/upgrader.js';
import { contract } from './games/contract.js';
import { roulette } from './games/roulette.js';
import { crash } from './games/crash.js';
import { jackpot } from './games/jackpot.js';
import { battles, battle } from './games/battles.js';
import { plinko } from './games/plinko.js';
import { gallina } from './games/gallina.js';
import { hilo } from './games/hilo.js';
import { quiz } from './games/quiz.js';
import { games } from './games/hub.js';
import { account, uploadAvatar, onAvatarPick } from './account.js';
import { level } from './level.js';
import { store } from './store.js';
import { market } from './market.js';
import { farm } from './farm.js';
import { life } from './life.js';
import { earn, readyToEarn } from './earn.js';
import { events, hall } from './events.js';
import { albums } from './albums.js';
import { clans } from './clans.js';
import { players, profile, collection } from './players.js';
import { admin } from './admin.js';
import { suggestions } from './suggestions.js';
import { forgot, reset } from './recover.js';
import './feed.js';
import './chat.js';
import './ai.js';
import './broadcast.js';
import './viewer.js';
import './notices.js';
import { startPanels } from './panels.js';

function formatDate(d) {
  if (!d) return 'Nueva';
  return new Date(d + 'T00:00:00').toLocaleDateString('es-ES', { month: 'short', year: 'numeric' });
}
const boxPrice = (box) => (box.kind === 'starter' ? 'GRATIS' : box.price == null ? 'No disponible' : euro(box.price));

/* ---------- Cajas ---------- */
const KINDS = {
  case: { label: 'Cajas', unit: 'skins' },
  collection: { label: 'Colecciones', unit: 'skins' },
  capsule: { label: 'Cápsulas de pegatinas', unit: 'pegatinas' },
  special: { label: 'Especiales', unit: 'objetos' },
  custom: { label: 'Personalizadas', unit: 'skins' },
};
const filters = { q: '', sort: 'new', kind: 'case' };

async function home() {
  app.innerHTML = '<p class="empty">Cargando cajas…</p>';
  const list = await load(api('/api/cases'));
  // Las personalizadas solo aparecen si hay alguna
  const kinds = Object.entries(KINDS).filter(([k]) => k !== 'custom' || list.some((c) => c.kind === k));
  if (!kinds.some(([k]) => k === filters.kind)) filters.kind = 'case';
  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Cajas</h1>
        <p>El precio depende de lo que valen ahora mismo las skins que contiene cada una.</p>
      </div>
      <div class="toolbar">
        <input class="input" id="q" type="search" placeholder="Buscar…" value="${esc(filters.q)}" autocomplete="off">
        <select class="select" id="sort">
          <option value="new">Más recientes</option>
          <option value="old">Más antiguas</option>
          <option value="cheap">Más baratas</option>
          <option value="expensive">Más caras</option>
          <option value="az">A → Z</option>
        </select>
      </div>
    </div>
    <a class="starter" href="#/case/starter">
      <img src="${esc(list.find((c) => c.kind === 'starter').image)}" alt="">
      <div><b>Caja inicial gratis</b><span>Ábrela hasta 1500 veces cada 24 horas. Casi siempre da céntimos, pero puede salir una skin de hasta 5 €.</span></div>
      <span class="btn primary small">Abrir gratis</span>
    </a>
    <div class="starter-games">
      <a class="starter" href="#/earn">
        <div><b>Ganar saldo</b><span id="earn-info"></span></div>
        <span class="btn primary small">Ver</span>
      </a>
      <a class="starter" href="#/events">
        <div><b>Eventos</b><span>Jefe semanal, skin buscada y torneo con toda la web.</span></div>
        <span class="btn primary small">Ver</span>
      </a>
      <a class="starter" href="#/case/agents">
        <div><b>Caja de agentes</b><span>Los 63 agentes del juego, de Distinguido a Maestro.</span></div>
        <span class="btn primary small">Ver caja</span>
      </a>
      <a class="starter" href="#/case/souvenir">
        <div><b>Caja souvenir</b><span>Skins souvenir de todos los torneos, con la Dragon Lore entre ellas.</span></div>
        <span class="btn primary small">Ver caja</span>
      </a>
      <a class="starter" href="#/level">
        <div><b>Cajas de nivel</b><span id="level-info"></span></div>
        <span class="btn primary small">Ver cajas</span>
      </a>
      <a class="starter" href="#/games">
        <div><b>Juegos</b><span>Crash, plinko, ruleta, upgrader, quiz y más.</span></div>
        <span class="btn primary small">Jugar</span>
      </a>
    </div>
    <div class="chips spaced" id="kind">
      ${kinds.map(([k, { label }]) => `<button class="chip" data-kind="${k}">${label} · ${list.filter((c) => c.kind === k).length}</button>`).join('')}
    </div>
    <div class="case-grid" id="grid"></div>`;
  $('#sort').value = filters.sort;
  onUser(() => {
    const ready = readyCases().length + (user ? user.level.gifts.reduce((s, g) => s + g.available, 0) : 0);
    $('#level-info').textContent = ready ? `Tienes ${ready === 1 ? 'una lista' : `${num(ready)} listas`} para abrir gratis.` : 'Gratis desde el nivel 5, y mejores cuanto más subes.';
    const due = readyToEarn();
    $('#earn-info').textContent = due ? `Tienes ${due === 1 ? 'una cosa' : `${due} cosas`} para cobrar.` : 'Racha diaria, misiones, trabajos, granja y más.';
  });

  const sorts = {
    old: (a, b) => (a.date || '9999').localeCompare(b.date || '9999'),
    cheap: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
    expensive: (a, b) => (b.price ?? -1) - (a.price ?? -1),
    az: (a, b) => a.name.localeCompare(b.name),
  };
  const draw = () => {
    const q = filters.q.trim().toLowerCase();
    const rows = list.filter((c) => c.kind === filters.kind && c.name.toLowerCase().includes(q));
    if (sorts[filters.sort]) rows.sort(sorts[filters.sort]);
    else if (filters.kind === 'custom') rows.reverse(); // llegan de más antigua a más nueva
    document.querySelectorAll('#kind .chip').forEach((b) => b.classList.toggle('active', b.dataset.kind === filters.kind));
    $('#grid').innerHTML = rows.length ? rows.map((c, i) => `
      <a class="case-card ${c.price == null ? 'off' : ''}" href="#/case/${encodeURIComponent(c.id)}" style="--i:${Math.min(i, 30)}">
        <img src="${esc(c.image)}" alt="" loading="lazy">
        <div class="name">${esc(c.name)}</div>
        <div class="price">${boxPrice(c)}</div>
        <div class="meta"><span>${formatDate(c.date)}</span><span>${c.count} ${KINDS[c.kind].unit}${c.rareLabel ? ' · ★' : ''}</span></div>
      </a>`).join('') : '<p class="empty wide">No hay nada que coincida.</p>';
  };
  $('#q').addEventListener('input', (e) => { filters.q = e.target.value; draw(); });
  $('#sort').addEventListener('change', (e) => { filters.sort = e.target.value; draw(); });
  $('#kind').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    filters.kind = b.dataset.kind; draw();
  });
  draw();
}

/* ---------- Abrir una caja ---------- */
async function casePage(id) {
  app.innerHTML = '<p class="empty">Cargando caja…</p>';
  const box = await load(freshCase(id));
  const isFree = box.kind === 'starter';
  const isLevel = box.kind === 'level';
  const howMany = () => (isLevel ? 1 : prefs.count);
  const sorted = [...box.items].sort((a, b) => RARITY[b.rarity].rank - RARITY[a.rarity].rank);
  const rareName = isLevel || box.kind === 'custom' ? 'cuchillos o guantes' : box.rareLabel === 'gloves' ? 'guantes' : 'cuchillos';
  const unit = box.kind === 'capsule' ? 'pegatinas' : box.id === 'agents' ? 'agentes' : 'skins';
  const label = (rarity) => rarityLabel({ rarity, type: box.items[0].type });

  app.innerHTML = `
    <a href="#/${isLevel ? 'level' : ''}" class="back">← ${isLevel ? 'Cajas de nivel' : 'Todas las cajas'}</a>
    <section class="case-hero">
      ${boxImage(box)}
      <div>
        <h1>${esc(box.name)}</h1>
        <p class="sub">${isFree ? `Gratis, 1500 cada 24 horas · Premio de hasta ${euro(box.maxPrize)} · No da experiencia` : isLevel ? `Gratis cada 24 horas · Premio de hasta ${euro(box.maxPrize)}` : formatDate(box.date)} · ${box.items.length} ${unit}${box.rare.length ? ` · ${box.rare.length} ${rareName}` : ''}</p>
      </div>
    </section>

    <section class="opener">
      <div class="reels" id="reels"></div>
      <div class="controls">
        <div class="seg" id="count" ${isLevel ? 'hidden' : ''}>
          ${[1, 2, 3, 4, 5].map((n) => `<button data-n="${n}">×${n}</button>`).join('')}
        </div>
        <label class="toggle"><input type="checkbox" id="quick" ${prefs.quick ? 'checked' : ''}> Apertura rápida</label>
        <label class="toggle"><input type="checkbox" id="sound" ${prefs.sound ? 'checked' : ''}> Sonido</label>
        <button class="btn ghost big" id="open-gift" hidden></button>
        <button class="btn primary big" id="open">Abrir</button>
      </div>
      ${isFree ? `<div class="bulk-open">
        <div><b>Abrir de golpe</b><small class="muted" id="bulk-info"></small></div>
        <label class="toggle"><input type="checkbox" id="bulk-sell"> Venderlo todo al abrir</label>
        <button class="btn ghost" id="bulk-open"></button>
      </div>` : `<div class="auto-sell" id="auto-sell">
        <span><b>Vender al abrir</b><small class="muted">Lo que salga de estos grados se vende solo, a su precio</small></span>
        <div class="chips">${box.odds.map((o) => `<button class="chip" data-sell="${o.rarity}" aria-pressed="false"><span class="dot" style="background:${RARITY[o.rarity].color}"></span>${label(o.rarity)}</button>`).join('')}</div>
      </div>`}
    </section>

    <h2>Probabilidades</h2>
    <div class="odds">${box.odds.map((o) => `<div style="width:${o.chance}%;background:${RARITY[o.rarity].color}" title="${label(o.rarity)}"></div>`).join('')}</div>
    <div class="odds-legend">${box.odds.map((o) => `<span><span style="color:${RARITY[o.rarity].color}">●</span> ${label(o.rarity)} <b>${percent(o.chance / 100)}</b></span>`).join('')}</div>

    <h2>Contenido</h2>
    <div class="item-grid">${sorted.map((it, i) => itemCard(it, { i })).join('')}</div>

    ${box.rare.length ? `
      <section class="rare-section">
        <h2>★ Objetos especiales raros <span class="muted">· ${box.rare.length} ${rareName}</span></h2>
        <div class="item-grid">${box.rare.map((it, i) => itemCard(it, { i })).join('')}</div>
      </section>` : ''}`;

  const reels = $('#reels');
  const countSeg = $('#count');
  const openBtn = $('#open');
  const giftBtn = $('#open-gift');
  // Aperturas de regalo que quedan de esta caja
  const gifts = () => user?.level.gifts.find((g) => g.id === box.id)?.available || 0;
  let busy = false;
  // Caja inicial: aperturas que quedan en estas 24 horas y cuánto falta para que se renueven
  const starter = () => {
    const s = user?.starter;
    if (!s) return { max: 1500, left: 1500, wait: 0 };
    const wait = Math.max(0, s.resetIn - (Date.now() - user.at));
    return { max: s.max, left: s.resetIn && !wait ? s.max : s.left, wait };
  };

  const drawButton = () => {
    const n = howMany();
    giftBtn.hidden = !gifts();
    giftBtn.disabled = busy;
    giftBtn.textContent = `Abrir ${Math.min(n, gifts())} gratis · ${gifts() === 1 ? 'queda 1' : `quedan ${num(gifts())}`}`;
    openBtn.disabled = busy || box.price == null;
    if (!user) openBtn.textContent = 'Inicia sesión para abrir';
    else if (isLevel) {
      const mine = user.level.cases.find((c) => c.id === box.id);
      const locked = user.level.level < box.level;
      const wait = waitOf(mine);
      openBtn.textContent = locked ? `Se desbloquea en el nivel ${box.level}` : wait ? `Disponible en ${clock(wait)}` : 'Abrir gratis';
      openBtn.disabled = busy || locked || wait > 0;
    } else if (isFree) {
      const { left, wait } = starter();
      openBtn.textContent = !left ? `Disponible en ${clock(wait)}` : n > left ? `Solo te quedan ${num(left)}` : `Abrir ${n > 1 ? `${n} ` : ''}gratis`;
      openBtn.disabled = busy || n > left;
    } else openBtn.textContent = box.price == null ? 'No disponible: faltan precios' : `Abrir ${n > 1 ? n : ''} · ${euro(n * box.price)}`;
  };
  const setCount = (n) => {
    if (!isLevel) { prefs.count = n; savePrefs(); }
    countSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('active', +b.dataset.n === n));
    idleReels(reels, box, n);
    drawButton();
  };
  countSeg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !busy) setCount(+b.dataset.n); });
  $('#quick').addEventListener('change', (e) => { prefs.quick = e.target.checked; savePrefs(); });
  $('#sound').addEventListener('change', (e) => { prefs.sound = e.target.checked; savePrefs(); });
  setCount(isLevel ? 1 : prefs.count || 1);
  onUser(drawButton);
  if (isLevel || isFree) every(1000, drawButton);

  // Venta automática: los grados elegidos valen para todas las cajas (no para la inicial)
  const autoSell = () => (isFree ? [] : (prefs.autoSell || []).filter((r) => box.odds.some((o) => o.rarity === r)));
  const drawAutoSell = () => document.querySelectorAll('#auto-sell [data-sell]').forEach((b) => {
    const on = autoSell().includes(b.dataset.sell);
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
  });
  $('#auto-sell')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sell]'); if (!b) return;
    const r = b.dataset.sell;
    const list = prefs.autoSell || [];
    prefs.autoSell = list.includes(r) ? list.filter((x) => x !== r) : [...list, r];
    savePrefs();
    drawAutoSell();
  });
  drawAutoSell();

  const doOpen = async (free) => {
    if (busy) return;
    if (!user) { goLogin(); return; }
    busy = true; drawButton();
    try {
      const { results, price, account, sold } = await post(`/api/cases/${encodeURIComponent(box.id)}/open`, { count: free ? Math.min(howMany(), gifts()) : howMany(), free, quick: prefs.quick, autoSell: autoSell() });
      box.price = price;
      // Si se ha vendido algo, el saldo sube al terminar la animación, para no adelantar lo que sale
      if (!sold || prefs.quick) setUser(account);
      if (!prefs.quick) {
        reels.classList.toggle('multi', results.length > 1);
        reels.innerHTML = results.map(() => '<div class="reel"></div>').join('');
        await Promise.all(results.map((r, i) => spinReel(reels.children[i], box, r, 5600 + i * 280, i === 0)));
        if (RARITY[bestOf(results).rarity].rank >= 6) {
          const opener = reels.closest('.opener');
          opener.classList.add('shake');
          setTimeout(() => opener.classList.remove('shake'), 600);
        }
        await sleep(700);
      }
      if (sold && !prefs.quick) setUser(account);
      if (!reels.isConnected) return; // se ha ido a otra página mientras giraba
      if (sold) toast(`Vendidas al abrir: ${num(sold.count)} por ${euro(sold.total)}`, 'good');
      revealSound(bestOf(results).rarity);
      showReveal(results, { onAgain: isLevel || (free && !gifts()) ? null : () => doOpen(free) });
    } catch (err) { showError(err); } finally { busy = false; if (openBtn.isConnected) drawButton(); }
  };
  openBtn.addEventListener('click', () => doOpen(false));
  giftBtn.addEventListener('click', () => doOpen(true));

  /* Caja inicial: abrir todas las que caben en el inventario de golpe */
  if (!isFree) return;
  const bulkBtn = $('#bulk-open');
  const bulkSell = $('#bulk-sell');
  const MAX_INVENTORY = 1500;
  const room = () => Math.max(0, MAX_INVENTORY - (user?.inventoryCount ?? 0));
  const bulkCount = () => Math.min(starter().left, bulkSell.checked ? MAX_INVENTORY : room());
  const drawBulk = () => {
    const n = bulkCount();
    const { left, max, wait } = starter();
    bulkBtn.disabled = busy || (user && !n);
    bulkBtn.textContent = !user ? 'Inicia sesión para abrir' : n ? `Abrir ${num(n)} de golpe` : !left ? `Disponible en ${clock(wait)}` : 'Inventario lleno';
    $('#bulk-info').textContent = `${bulkSell.checked
      ? 'Se abren todas las que te quedan y se vende todo al momento: el saldo va a tu cuenta.'
      : 'Se abren las que caben en tu inventario y te quedas con todo.'} Te quedan ${num(left)} de ${num(max)} en estas 24 horas.`;
  };
  bulkSell.addEventListener('change', drawBulk);
  onUser(drawBulk);
  every(1000, drawBulk);
  drawBulk();
  bulkBtn.addEventListener('click', async () => {
    if (busy) return;
    if (!user) { goLogin(); return; }
    const n = bulkCount();
    if (!confirm(bulkSell.checked ? `¿Abrir ${num(n)} cajas iniciales y venderlo todo?` : `¿Abrir ${num(n)} cajas iniciales y guardar todo en tu inventario?`)) return;
    busy = true; drawButton(); drawBulk();
    const label = bulkBtn.textContent;
    bulkBtn.textContent = 'Abriendo…';
    try {
      const res = await post('/api/cases/starter/open-all', { sell: bulkSell.checked });
      setUser(res.account);
      const lines = [`Has abierto <b>${num(res.opened)}</b> cajas iniciales.`];
      if (res.sold) lines.push(`Vendidas: ${num(res.sold)} por <b>${euro(res.soldTotal)}</b>.`);
      if (res.kept) lines.push(`A tu inventario: ${num(res.kept)}, que valen <b>${euro(res.keptValue)}</b>.`);
      lines.push('Lo mejor que ha salido:');
      if (res.best.length) revealSound(bestOf(res.best).rarity);
      showReveal(res.best, { sellable: false, note: lines.join(' ') });
    } catch (err) { showError(err); bulkBtn.textContent = label; } finally { busy = false; if (bulkBtn.isConnected) { drawButton(); drawBulk(); } }
  });
}

/* ---------- Inventario ---------- */
async function inventory() {
  if (!user) { goLogin(); return; }
  app.innerHTML = '<p class="empty">Cargando inventario…</p>';
  const data = await load(api('/api/inventory'));
  let items = data.items;
  let rarity = 'all'; // o 'gem'
  const shownIn = (r) => (it) => r === 'all' || (r === 'gem' ? it.gem : it.rarity === r);
  let sort = 'new';
  const selected = new Set();
  const updated = data.pricesUpdatedAt
    ? `Precios de mercado de Skinport, actualizados el ${new Date(data.pricesUpdatedAt).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`
    : 'Los precios de mercado no están disponibles ahora mismo.';

  app.innerHTML = `
    <div class="page-head">
      <div><h1>Inventario</h1><p>${updated}</p></div>
      <div class="toolbar">
        <button class="btn ghost" id="reset-stats">Reiniciar estadísticas</button>
        <button class="btn ghost" id="sell-all">Vender todo</button>
      </div>
    </div>
    <div class="inv-stats" id="stats"></div>
    <div class="inv-bar">
      <div class="chips" id="rf"></div>
      <select class="select" id="isort">
        <option value="new">Más recientes</option>
        <option value="price">Mayor precio</option>
        <option value="rarity">Mayor rareza</option>
        <option value="float">Mejor float</option>
      </select>
    </div>
    <div class="item-grid" id="inv"></div>
    <div class="sell-bar" id="sell-bar" hidden>
      <span></span>
      <button class="btn ghost small" id="unselect">Quitar selección</button>
      <button class="btn ghost" id="save">Guardar en mi colección</button>
      <button class="btn primary" id="sell">Vender</button>
    </div>`;

  const drawSelection = () => {
    const chosen = items.filter((it) => selected.has(it.uid));
    $('#sell-bar').hidden = !chosen.length;
    $('#sell-bar span').textContent = `${chosen.length} seleccionadas`;
    $('#sell').textContent = `Vender · ${euro(totalPrice(chosen))}`;
  };
  const draw = () => {
    const cards = [
      [items.length.toLocaleString('es-ES'), 'Skins'],
      [euro(totalPrice(items)), 'Valor del inventario'],
      [user.stats.opened.toLocaleString('es-ES'), 'Cajas abiertas'],
      [euro(user.stats.spent), 'Gastado en cajas'],
    ];
    $('#stats').innerHTML = cards.map(([v, l]) => `<div class="stat-card"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');
    $('#rf').innerHTML = `<button class="chip ${rarity === 'all' ? 'active' : ''}" data-r="all">Todo</button>${items.some((it) => it.gem) ? `<button class="chip ${rarity === 'gem' ? 'active' : ''}" data-r="gem">💎 Blue gem · ${items.filter((it) => it.gem).length}</button>` : ''}${Object.entries(RARITY).reverse().map(([k, r]) => {
      const n = items.filter((it) => it.rarity === k).length;
      return n ? `<button class="chip ${rarity === k ? 'active' : ''}" data-r="${k}"><span class="dot" style="background:${r.color}"></span>${r.label} · ${n}</button>` : '';
    }).join('')}`;
    $('#sell-all').disabled = !items.some((it) => it.price);

    const rows = items.filter(shownIn(rarity));
    if (sort === 'price') rows.sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
    if (sort === 'rarity') rows.sort((a, b) => RARITY[b.rarity].rank - RARITY[a.rarity].rank);
    if (sort === 'float') rows.sort((a, b) => (a.float ?? 2) - (b.float ?? 2));
    $('#inv').innerHTML = rows.length
      ? rows.slice(0, 300).map((it, i) => itemCard(it, {
        i,
        cls: `clickable ${selected.has(it.uid) ? 'selected' : ''}`,
        foot: `<div class="item-foot">${it.price ? '<button class="btn ghost small" data-sell>Vender</button>' : ''}<button class="btn ghost small" data-save title="Guardar en mi colección" aria-label="Guardar en mi colección">☆</button></div>`,
      })).join('') + (rows.length > 300 ? `<p class="empty wide">Mostrando 300 de ${rows.length}</p>` : '')
      : '<p class="empty wide">Aún no hay nada aquí. <a href="#/">Abre alguna caja →</a></p>';
    drawSelection();
  };
  const sell = (btn, body) => run(btn, async () => {
    const res = await post('/api/inventory/sell', body);
    setUser(res.account);
    toast(`${res.sold === 1 ? 'Vendida' : `${res.sold} skins vendidas`} por ${euro(res.total)}`, 'good');
    items = body.all ? items.filter((it) => !it.price) : items.filter((it) => !body.uids.includes(it.uid));
    selected.clear();
    if (!items.some(shownIn(rarity))) rarity = 'all';
    if ($('#inv')) draw();
  });

  const save = (btn, uids) => run(btn, async () => {
    setUser((await post('/api/collection/add', { uids })).account);
    toast(uids.length === 1 ? 'Guardada en tu colección' : `${uids.length} skins guardadas en tu colección`, 'good');
    items = items.filter((it) => !uids.includes(it.uid));
    uids.forEach((uid) => selected.delete(uid));
    if (!items.some(shownIn(rarity))) rarity = 'all';
    if ($('#inv')) draw();
  });

  $('#rf').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) { rarity = b.dataset.r; draw(); } });
  $('#isort').addEventListener('change', (e) => { sort = e.target.value; draw(); });
  $('#inv').addEventListener('click', (e) => {
    const card = e.target.closest('[data-uid]'); if (!card) return;
    const { uid } = card.dataset;
    const btn = e.target.closest('[data-sell]');
    if (btn) { sell(btn, { uids: [uid] }); return; }
    const star = e.target.closest('[data-save]');
    if (star) { save(star, [uid]); return; }
    if (!items.find((it) => it.uid === uid).price) return;
    if (!selected.delete(uid)) selected.add(uid);
    card.classList.toggle('selected');
    drawSelection();
  });
  $('#unselect').addEventListener('click', () => { selected.clear(); draw(); });
  $('#save').addEventListener('click', (e) => save(e.currentTarget, [...selected]));
  $('#sell').addEventListener('click', (e) => sell(e.currentTarget, { uids: [...selected] }));
  $('#sell-all').addEventListener('click', (e) => {
    if (confirm(`¿Vender todo tu inventario por ${euro(totalPrice(items))}?`)) sell(e.currentTarget, { all: true });
  });
  $('#reset-stats').addEventListener('click', (e) => {
    if (!confirm('¿Reiniciar tus estadísticas? Las cajas abiertas y lo gastado volverán a cero y no se podrá deshacer. Tu saldo, tus skins y tu nivel no cambian.')) return;
    run(e.currentTarget, async () => {
      const res = await post('/api/stats/reset');
      setUser(res.account);
      toast('Estadísticas reiniciadas', 'good');
      if ($('#inv')) draw();
    });
  });
  draw();
}

/* ---------- Iniciar sesión ---------- */
function authPage(mode) {
  if (user) { leaveLogin(); return; }
  const isNew = mode === 'register';
  app.innerHTML = `
    <form class="auth" id="auth">
      <h1>${isNew ? 'Crear cuenta' : 'Iniciar sesión'}</h1>
      <p class="muted">Tu saldo y tu inventario se guardan en tu cuenta.</p>
      ${isNew ? `
        <div class="avatar-edit">
          <div id="photo"><span class="avatar big" aria-hidden="true">?</span></div>
          <div class="toolbar">
            <label class="btn ghost small">Añadir foto<input type="file" id="file" accept="image/*" class="sr-only"></label>
            <span>Opcional</span>
          </div>
        </div>
        <label>Correo<input class="input" name="email" type="email" autocomplete="email" maxlength="254" required></label>
        <label>Nombre de usuario<input class="input" name="username" autocomplete="username" minlength="3" maxlength="20" required></label>`
    : '<label>Correo o nombre de usuario<input class="input" name="login" autocomplete="username" required></label>'}
      <label>Contraseña<input class="input" name="password" type="password" autocomplete="${isNew ? 'new-password' : 'current-password'}" ${isNew ? 'minlength="8" placeholder="Mínimo 8 caracteres"' : ''} maxlength="128" required></label>
      ${isNew ? '' : '<a class="auth-forgot" href="#/forgot">¿Has olvidado la contraseña?</a>'}
      <p class="auth-error" id="auth-error" role="alert" hidden></p>
      <button class="btn primary big">${isNew ? 'Crear cuenta' : 'Entrar'}</button>
      <p class="muted">${isNew ? '¿Ya tienes cuenta? <a href="#/login">Inicia sesión</a>' : '¿No tienes cuenta? <a href="#/register">Regístrate</a>'}</p>
    </form>`;
  const form = $('#auth');
  form.querySelector('input:not([type=file])').focus();
  let photo = null;
  if (isNew) {
    onAvatarPick($('#file'), (blob) => {
      photo = blob;
      const img = new Image();
      img.className = 'avatar big';
      img.alt = 'Tu foto de perfil';
      img.src = URL.createObjectURL(blob);
      $('#photo')?.replaceChildren(img);
    });
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button.big');
    btn.disabled = true;
    $('#auth-error').hidden = true;
    try {
      const data = await post(`/api/auth/${isNew ? 'register' : 'login'}`, Object.fromEntries(new FormData(form)));
      setUser(data.user);
      // La cuenta ya está creada: si la foto falla, se puede añadir después
      if (photo) await uploadAvatar(photo).then((res) => setUser(res.account), showError);
      leaveLogin();
      if (isNew) toast(`Te hemos enviado un correo a ${data.user.email} para confirmar tu dirección`, 'good', 8000);
    } catch (err) {
      $('#auth-error').textContent = err.message;
      $('#auth-error').hidden = false;
      btn.disabled = false;
    }
  });
}
$('#account').addEventListener('click', async (e) => {
  if (!e.target.closest('#logout')) return;
  try {
    await post('/api/auth/logout');
    setUser(null);
    route();
  } catch (err) { showError(err); }
});

/* ---------- Router ---------- */
const pages = { life, store, market, games, quiz, earn, events, hall, albums, clans, suggestions, farm, case: casePage, inventory, login: () => authPage('login'), register: () => authPage('register'), forgot, reset, upgrader, contract, roulette, crash, jackpot, battles, battle, plinko, hilo, gallina, level, players, user: profile, collection, account, admin };
const navOf = {
  case: 'cases', battle: 'battles', user: 'collection', players: 'collection', hall: 'events',
  upgrader: 'games', contract: 'games', crash: 'games', plinko: 'games', roulette: 'games', jackpot: 'games', hilo: 'games', gallina: 'games', quiz: 'games',
  farm: 'earn', level: 'earn', albums: 'earn',
};
// Lo que hay para cobrar cambia también con el paso del tiempo
function drawEarnCount() {
  const due = readyToEarn();
  $('#earn-count').hidden = !due;
  $('#earn-count').textContent = due;
}
watchUser(drawEarnCount);
setInterval(drawEarnCount, 5000);
async function route() {
  leaveView();
  closeModal();
  const [page, param] = location.hash.replace(/^#\/?/, '').split('/');
  const view = pages[page] || home;
  const nav = view === home ? 'cases' : navOf[page] || page;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const active = a.dataset.nav === nav;
    a.classList.toggle('active', active);
    if (active) a.scrollIntoView({ block: 'nearest', inline: 'center' });
  });
  window.scrollTo({ top: 0 });
  // El saldo puede haber cambiado en otra parte (bote, batallas, crash)
  if (user) refreshUser().catch(() => {});
  const hash = location.hash;
  try {
    await view(param && decodeURIComponent(param));
  } catch (err) {
    if (location.hash !== hash) return;
    if (err.status === 401) { showError(err); return; }
    app.innerHTML = `<p class="empty">No se pudo cargar: ${esc(err.message)}. <a href="#/">Volver</a></p>`;
  }
}
// Las invitaciones llegan como /battle/<id> y /clan/<código>, para que se vea su tarjeta al compartirlas
const invited = location.pathname.match(/^\/(battle|clan)\/([\w-]+)\/?$/);
if (invited) history.replaceState(null, '', `/#/${invited[1] === 'clan' ? 'clans' : 'battle'}/${invited[2]}`);
window.addEventListener('hashchange', route);
startPanels();

// Si falla (p. ej. base de datos caída) se puede seguir viendo las cajas
api('/api/auth/me').catch(() => ({ user: null })).then((data) => {
  setUser(data.user);
  route();
});
