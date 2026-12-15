// Piezas comunes a todas las vistas
export const $ = (sel, root = document) => root.querySelector(sel);
export const app = $('#app');
const euroFormat = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
export const euro = (n) => euroFormat.format(n);
const numFormat = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
export const num = (n) => numFormat.format(n); // 1.000.000
export const percent = (p) => `${(p * 100).toLocaleString('es-ES', { maximumFractionDigits: p < 0.01 ? 3 : 2 })} %`;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const randItem = (arr) => arr[Math.floor(Math.random() * arr.length)];

export const RARITY = {
  consumer:   { label: 'Consumidor',       sticker: 'Básico',         color: '#b0c3d9', rank: 1 },
  industrial: { label: 'Industrial',       sticker: 'Básico',         color: '#5e98d9', rank: 2 },
  milspec:    { label: 'Grado militar',    sticker: 'Alto grado', agent: 'Distinguido',     color: '#4b69ff', rank: 3 },
  restricted: { label: 'Restringido',      sticker: 'Notable', agent: 'Excepcional',        color: '#8847ff', rank: 4 },
  classified: { label: 'Clasificado',      sticker: 'Exótico', agent: 'Superior',        color: '#d32ce6', rank: 5 },
  covert:     { label: 'Encubierto',       sticker: 'Extraordinario', agent: 'Maestro', color: '#eb4b4b', rank: 6 },
  gold:       { label: '★ Especial raro',  sticker: '★',              color: '#e4ae39', rank: 7 },
};
export const rarityLabel = (it) => RARITY[it.rarity][it.type] || RARITY[it.rarity].label;
export const bestOf = (items) => items.reduce((a, b) => (RARITY[b.rarity].rank > RARITY[a.rarity].rank ? b : a));

/* ---------- Preferencias (se guardan en el navegador) ---------- */
const PREFS = 'cs2sim.prefs';
export const prefs = { quick: false, sound: true, count: 1, chat: false, autoSell: [] }; // autoSell: grados que se venden al abrir
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS))); } catch { /* sin almacenamiento */ }
export const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* sin almacenamiento */ } };

/* ---------- Sonido (Web Audio, sin archivos) ---------- */
let audio;
function tone(freq, start, dur, type = 'sine', vol = 0.06) {
  if (!prefs.sound) return;
  audio ||= new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === 'suspended') audio.resume();
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  const t = audio.currentTime + start;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
export const alertSound = () => [660, 880, 660, 880].forEach((f, i) => tone(f, i * 0.18, 0.16, 'square', 0.04));
export const tick = () => tone(2100, 0, 0.03, 'triangle', 0.035);
export function revealSound(rarity) {
  const { rank } = RARITY[rarity];
  const base = [262, 294, 330, 392, 440, 523, 587][rank - 1];
  [0, 4, 7, 12].slice(0, Math.max(2, rank - 1)).forEach((st, i) =>
    tone(base * 2 ** (st / 12), i * 0.09, 0.5, rank >= 6 ? 'triangle' : 'sine', 0.07));
}
export const loseSound = () => [294, 220].forEach((f, i) => tone(f, i * 0.14, 0.35, 'triangle', 0.05));

/* ---------- API ---------- */
export async function api(url, opts) {
  const res = await fetch(url, opts);
  if (!res.ok) {
    const err = new Error((await res.json().catch(() => ({}))).error || res.statusText);
    err.status = res.status;
    throw err;
  }
  return res.json();
}
export const send = (method, url, body) => api(url, {
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
export const post = (url, body = {}) => send('POST', url, body);
const boxCache = new Map();
export async function getCase(id) {
  if (!boxCache.has(id)) boxCache.set(id, await api(`/api/cases/${encodeURIComponent(id)}`));
  return boxCache.get(id);
}
// Los precios cambian: se pide de nuevo al entrar en la caja
export const freshCase = (id) => { boxCache.delete(id); return getCase(id); };

/* ---------- Cuenta ---------- */
// Foto de perfil, o la inicial del nombre si no tiene
export const avatar = ({ id, username, avatar: version }, cls = '') => (version
  ? `<img class="avatar ${cls}" src="/api/avatars/${id}?v=${version}" alt="">`
  : `<span class="avatar ${cls}" aria-hidden="true">${esc([...username][0].toUpperCase())}</span>`);
// Prestigios, delante del nivel
export const stars = (prestige) => (prestige ? `<span class="prestige" title="Prestigio ${num(prestige)}">★${num(prestige)}</span> ` : '');
export let user = null; // { id, username, email, role, avatar, createdAt, balance, stats, inventoryCount, level, at }
const userListeners = new Set();
export function setUser(next) {
  if (user && user.id === next?.id && next.level.level > user.level.level) toast(`¡Has subido al nivel ${num(next.level.level)}!`, 'good');
  user = next && { ...next, at: Date.now() };
  $('#balance').hidden = !user;
  $('#inv-count').hidden = !user;
  $('#nav-admin').hidden = user?.role !== 'admin';
  $('#account').innerHTML = user
    ? `<a class="pill" href="#/level" title="Nivel y recompensas">${stars(user.level.prestige)}Nv. ${num(user.level.level)}</a><a class="account-link" href="#/account" title="Mi cuenta">${avatar(user)}<span class="account-name">${esc(user.username)}</span></a><button class="btn ghost small" id="logout">Salir</button>`
    : '<a class="btn primary small" href="#/login">Iniciar sesión</a>';
  if (user) {
    $('#balance span').textContent = euro(user.balance);
    $('#inv-count').textContent = user.inventoryCount;
  }
  userListeners.forEach((fn) => fn());
}
export async function refreshUser() {
  setUser((await api('/api/auth/me')).user);
}
// Tras entrar se vuelve a la página desde la que se pidió la sesión
let returnTo = '#/';
export function goLogin() {
  if (!/^#\/(login|register)/.test(location.hash)) returnTo = location.hash || '#/';
  location.hash = '#/login';
}
export function leaveLogin() {
  location.hash = returnTo;
  returnTo = '#/';
}

/* ---------- Ciclo de vida de las vistas ---------- */
// Lo que una vista deja en marcha (directo, temporizadores) se para al salir de ella
const cleanups = new Set();
let viewId = 0;
export const onLeave = (fn) => cleanups.add(fn);
export function leaveView() {
  viewId++;
  cleanups.forEach((fn) => fn());
  cleanups.clear();
}
// Espera datos para la vista actual. Si mientras tanto se cambia de página no
// vuelve nunca, para que la vista vieja no pinte encima de la nueva.
export async function load(promise) {
  const id = viewId;
  const result = await promise.then((value) => ({ value }), (error) => ({ error }));
  if (id !== viewId) return new Promise(() => {});
  if (result.error) throw result.error;
  return result.value;
}
// Avisa cada vez que cambia la cuenta: onUser mientras dure la vista, watchUser siempre
export function watchUser(fn) {
  userListeners.add(fn);
  fn();
}
export function onUser(fn) {
  onLeave(() => userListeners.delete(fn));
  watchUser(fn);
}
export function every(ms, fn) {
  const t = setInterval(fn, ms);
  onLeave(() => clearInterval(t));
}
// Estado en directo de un juego; se reconecta solo si se corta
export function live(topic, fn) {
  const source = new EventSource(`/api/live/${encodeURIComponent(topic)}`);
  source.onmessage = (e) => fn(JSON.parse(e.data));
  onLeave(() => source.close());
}

/* ---------- Avisos ---------- */
export function toast(text, kind = '', time = 4500) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), time);
}
export function showError(err) {
  if (err.status === 401) { setUser(null); goLogin(); } else toast(err.message, 'bad');
}
// Ejecuta la acción de un botón: lo desactiva mientras dura y avisa si falla
export async function run(btn, fn) {
  if (btn.disabled) return;
  if (!user) { goLogin(); return; }
  btn.disabled = true;
  try { await fn(); } catch (err) { showError(err); } finally { btn.disabled = false; }
}

/* ---------- Cajas de nivel ---------- */
// Todas usan la misma imagen, con un tono distinto y su número encima
export const boxImage = (box) => (box.level
  ? `<span class="level-box"><img src="${esc(box.image)}" alt="${esc(box.name)}" title="${esc(box.name)}" style="filter:hue-rotate(${Math.round(box.level * 2.3)}deg)"><i>${box.level}</i></span>`
  : `<img src="${esc(box.image)}" alt="${esc(box.name)}" title="${esc(box.name)}">`);
// Lo que falta para poder abrir una, contando el tiempo desde la última respuesta
export const waitOf = (levelCase) => Math.max(0, levelCase.nextIn - (Date.now() - user.at));
export const readyCases = () => (user ? user.level.cases.filter((c) => c.level <= user.level.level && !waitOf(c)) : []);
export function clock(ms) {
  const s = Math.ceil(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
// Para lo que puede durar varios días
export function longClock(ms) {
  const hours = Math.floor(ms / 3600000);
  return hours >= 24 ? `${Math.floor(hours / 24)} d ${hours % 24} h` : clock(Math.max(0, ms));
}

/* ---------- Objetos ---------- */
export function priceText(it) {
  if (it.price == null) return 'Sin precio';
  return (it.priceEstimated ? '≈ ' : '') + euro(it.price);
}
export const priceTitle = (it) => (it.price == null ? 'No hay datos de mercado para este objeto'
  : it.gem ? `${it.gem.times} veces lo que vale con un patrón normal (estimación)`
  : it.priceEstimated ? 'Sin ofertas fiables: precio de referencia de Skinport'
    : 'Oferta más barata en Skinport en la última actualización');
export const totalPrice = (items) => items.reduce((s, it) => s + (it.price ?? 0), 0);
export const fullName = (it) => (it.stattrak ? 'StatTrak™ ' : it.souvenir ? 'Souvenir ' : '') + it.name;
// Patrón de una Case Hardened casi toda azul
export const gemBadge = (it) => (it.gem ? `<span class="badge gem">💎 ${esc(it.gem.label)}${it.pattern != null ? ` · #${it.pattern}` : ''}</span>` : '');

// Lo que puede valer una skin de una caja: depende del desgaste y de si es StatTrak™
function rangeText(range) {
  if (!range) return 'Sin precio';
  const [min, max] = range;
  return min === max ? euro(min) : `${euro(min)} – ${euro(max)}`;
}

// Botón que abre la ventana con el 3D (viewer.js). Sin float se ve un ejemplo.
const viewButton = (it, owned, cls) => {
  const query = new URLSearchParams({
    id: it.id,
    ...(it.float != null && { float: it.float }),
    ...(it.pattern != null && { pattern: it.pattern }),
    ...(it.wearShort && { wearShort: it.wearShort }),
    ...(owned && it.stattrak && { stattrak: true }),
  });
  return `<button class="btn ghost small ${cls}" data-view="${esc(query)}" title="Ver en 3D y en CS2" aria-label="Ver ${esc(it.name)} en 3D y en CS2">Ver</button>`;
};

// owned: objeto concreto (con desgaste y StatTrak) y no una entrada del catálogo
export function itemCard(it, { i = 0, cls = '', owned = it.price !== undefined, foot = '', view = true } = {}) {
  const [first, ...rest] = it.name.split(' | ');
  // En los agentes va primero su nombre y después su grupo
  const [weapon, skin] = it.type === 'agent' ? [rest.join(' | '), first] : [first, rest.join(' | ') || 'Vanilla'];
  const wear = it.wearShort ? `<span class="badge wear" title="${esc(it.wear)}">${it.wearShort}</span>` : '';
  const st = it.stattrak && owned ? '<span class="badge st">ST™</span>' : '';
  const sv = it.souvenir ? '<span class="badge sv">SOUVENIR</span>' : '';
  const left = it.float != null ? it.float.toFixed(4) : esc(it.phase || rarityLabel(it));
  return `
    <article class="item ${it.gem ? 'gem' : ''} ${cls}" style="--c:${RARITY[it.rarity].color};--i:${Math.min(i, 40)}" data-uid="${esc(it.uid || '')}">
      <img src="${esc(it.image)}" alt="${esc(it.name)}" loading="lazy">
      ${view ? viewButton(it, owned, 'item-view') : ''}
      <div class="weapon">${esc(weapon)}</div>
      <div class="skin">${esc(skin)}</div>
      <div class="row"><span>${left}</span><span>${sv}${st}${wear}</span></div>
      ${gemBadge(it)}
      ${it.price !== undefined ? `<div class="price" title="${priceTitle(it)}">${priceText(it)}</div>` : ''}
      ${it.range !== undefined ? `<div class="price range" title="Según el desgaste y si es StatTrak™">${rangeText(it.range)}</div>` : ''}
      ${it.gemPrize ? `<div class="gem-note" title="Probabilidad de que, al salir esta skin, su patrón sea un blue gem">💎 ${percent(it.gemPrize.chance)} blue gem · hasta ${euro(it.gemPrize.max)}</div>` : ''}
      ${foot}
    </article>`;
}

/* ---------- Selector de skins del inventario ---------- */
// Devuelve { items, selected, total, reload }. allow(it, elegidas) limita qué se puede añadir.
// max: Infinity quita el límite y añade un botón para elegirlas todas.
export async function itemPicker(root, { max, allow = () => true, onChange }) {
  root.innerHTML = `
    <div class="picker-bar">
      <input class="input" type="search" placeholder="Buscar en tu inventario…" autocomplete="off">
      <span class="muted" data-info></span>
      <button class="btn ghost small" data-all ${max === Infinity ? '' : 'hidden'}>Seleccionar todas</button>
      <button class="btn ghost small" data-clear>Quitar todas</button>
    </div>
    <div class="item-grid small" data-grid></div>`;
  const grid = $('[data-grid]', root);
  const picker = { items: [], selected: [], get total() { return totalPrice(this.selected); } };
  let q = '';
  const limit = () => (typeof max === 'function' ? max(picker.selected) : max);

  const matches = (it) => allow(it, picker.selected) && fullName(it).toLowerCase().includes(q);
  const draw = () => {
    const on = new Set(picker.selected);
    const rows = picker.items.filter((it) => on.has(it) || matches(it));
    $('[data-info]', root).textContent = `${limit() === Infinity ? on.size : `${on.size} / ${limit()}`} · ${euro(picker.total)}`;
    $('[data-all]', root).disabled = !picker.items.some((it) => !on.has(it) && matches(it));
    grid.innerHTML = rows.slice(0, 300).map((it) => itemCard(it, { cls: `still clickable ${on.has(it) ? 'selected' : ''}` })).join('') + (rows.length > 300 ? `<p class="empty wide">Mostrando 300 de ${rows.length}</p>` : '')
      || `<p class="empty wide">${user ? 'No tienes skins que sirvan aquí. <a href="#/">Abre alguna caja →</a>' : '<a href="#/login">Inicia sesión</a> para usar tus skins.'}</p>`;
  };
  const change = () => { draw(); onChange?.(picker.selected); };
  picker.clear = () => { picker.selected = []; change(); };
  picker.reload = async () => {
    picker.items = user ? (await load(api('/api/inventory'))).items.filter((it) => it.price).sort((a, b) => b.price - a.price) : [];
    picker.selected = [];
    change();
  };
  grid.addEventListener('click', (e) => {
    const card = e.target.closest('[data-uid]'); if (!card) return;
    const it = picker.items.find((x) => x.uid === card.dataset.uid);
    if (picker.selected.includes(it)) picker.selected = picker.selected.filter((x) => x !== it);
    else if (picker.selected.length < limit()) picker.selected = [...picker.selected, it];
    else { toast(`Puedes elegir como máximo ${limit()} skins`); return; }
    change();
  });
  $('input', root).addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
  // Con una búsqueda escrita, solo añade las que coinciden
  $('[data-all]', root).addEventListener('click', () => {
    const on = new Set(picker.selected);
    picker.selected = [...picker.selected, ...picker.items.filter((it) => !on.has(it) && matches(it))];
    change();
  });
  $('[data-clear]', root).addEventListener('click', () => picker.clear());
  await picker.reload();
  return picker;
}

/* ---------- Rueda ---------- */
// Las posiciones son fracciones de vuelta, desde arriba y en sentido horario
const R = 100;
const at = (frac, r) => {
  const a = frac * 2 * Math.PI;
  return `${(Math.sin(a) * r).toFixed(3)} ${(-Math.cos(a) * r).toFixed(3)}`;
};
function slice(from, size, inner) {
  if (size > 0.9999) return slice(from, 0.5, inner) + slice(from + 0.5, 0.49999, inner);
  const big = size > 0.5 ? 1 : 0;
  const to = from + size;
  return `M${at(from, R)}A${R} ${R} 0 ${big} 1 ${at(to, R)}L${at(to, inner)}A${inner} ${inner} 0 ${big} 0 ${at(from, inner)}Z`;
}
// segments: [{ size, color, label? }]; la suma de size es 1
export function wheelSVG(segments, { inner = 62 } = {}) {
  let from = 0;
  const parts = segments.map(({ size, color, label }) => {
    const mid = from + size / 2;
    const path = `<path d="${slice(from, size, inner)}" fill="${color}"${size < 0.9999 ? ' stroke="var(--bg)" stroke-width=".8"' : ''}/>`;
    // El texto sigue el radio y nunca queda boca abajo
    const r = (R + inner) / 2;
    const flip = mid > 0.5 ? 180 : 0;
    const text = label && size > 0.025
      ? `<text transform="translate(${at(mid, r)}) rotate(${mid * 360 - 90 + flip})" text-anchor="middle" dominant-baseline="central">${esc(label.length > 10 ? `${label.slice(0, 9)}…` : label)}</text>` : '';
    from += size;
    return path + text;
  });
  return `<svg class="wheel" viewBox="-104 -104 208 208"><g class="wheel-spin">${parts.join('')}</g></svg>`;
}
// Gira un elemento hasta `turns` vueltas. elapsed: ms ya transcurridos (al entrar tarde).
export async function spinTo(el, turns, duration, elapsed = 0) {
  const anim = el.animate(
    [{ transform: 'rotate(0turn)' }, { transform: `rotate(${turns}turn)` }],
    { duration, easing: 'cubic-bezier(0.12, 0.6, 0.12, 1)', fill: 'forwards' },
  );
  anim.currentTime = Math.min(elapsed, duration);
  await anim.finished;
  el.style.transform = `rotate(${turns}turn)`;
  anim.cancel();
}

/* ---------- Modal de resultado ---------- */
const modal = $('#modal');
let againHandler = null;
let soldHandler = null;
let shown = [];
// onAgain: repetir la apertura. onSold: avisa de que se han vendido. sellable: son del usuario.
// Los que traen sold: true ya se vendieron al abrir (venta automática). note: texto encima.
export function showReveal(items, { onAgain, onSold, sellable = true, note = '' } = {}) {
  shown = items.filter((it) => !it.sold);
  againHandler = onAgain || null;
  soldHandler = onSold || null;
  const total = totalPrice(items);
  const sell = $('#modal-sell');
  sell.hidden = !sellable || !shown.length || !shown.every((it) => it.price);
  sell.disabled = false;
  sell.textContent = `Vender${shown.length > 1 ? ' todo' : ''} · ${euro(totalPrice(shown))}`;
  const autoSold = items.filter((it) => it.sold);
  $('#modal-again').hidden = !onAgain;
  $('#modal-content').innerHTML = `<div class="reveal-grid">${items.map((it, i) => {
    const pos = it.float != null ? (it.float * 100).toFixed(2) : null;
    return `
      <div class="reveal ${it.rarity} ${it.gem ? 'gem' : ''} ${it.sold ? 'sold' : ''}" style="--c:${it.gem ? 'var(--gem)' : RARITY[it.rarity].color};--i:${i}">
        <img src="${esc(it.image)}" alt="${esc(it.name)}">
        <div class="rarity">${rarityLabel(it)}${it.sold ? ' · <b class="sold-tag">Vendida</b>' : ''}</div>
        <div class="title">${esc(fullName(it))}</div>
        <div class="price" title="${priceTitle(it)}">${priceText(it)}</div>
        ${it.wear || it.phase || it.stattrak ? `<div class="details">
          ${gemBadge(it)}
          ${it.wear ? `<span class="badge wear">${esc(it.wear)}</span>` : ''}
          ${it.stattrak ? '<span class="badge st">ST™</span>' : ''}
          ${it.phase ? `<span class="badge wear">${esc(it.phase)}</span>` : ''}
        </div>` : ''}
        ${pos != null ? `<div class="float">Float ${it.float.toFixed(9)} · Patrón ${it.pattern}</div><div class="float-bar"><i style="left:${pos}%"></i></div>` : ''}
        <div class="float">${esc(it.caseName)}</div>
        ${viewButton(it, true, 'reveal-view')}
      </div>`;
  }).join('')}</div>${items.length > 1 ? `<p class="reveal-total">Valor total <b>${euro(total)}</b></p>` : ''}${autoSold.length && !note ? `<p class="reveal-total">Vendidas al abrir: ${autoSold.length} por <b>${euro(totalPrice(autoSold))}</b></p>` : ''}`;
  if (note) $('#modal-content').insertAdjacentHTML('afterbegin', `<p class="reveal-note">${note}</p>`);
  modal.hidden = false;
  $('.modal-body').scrollTop = 0;
  $(onAgain ? '#modal-again' : '.modal-actions [data-close]').focus({ preventScroll: true });
}
export function closeModal() { modal.hidden = true; }
modal.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModal(); });
$('#modal-again').addEventListener('click', () => { const fn = againHandler; closeModal(); fn?.(); });
$('#modal-sell').addEventListener('click', (e) => run(e.currentTarget, async () => {
  const sold = soldHandler;
  const data = await post('/api/inventory/sell', { uids: shown.map((it) => it.uid) });
  setUser(data.account);
  toast(`Vendido por ${euro(data.total)}`, 'good');
  closeModal();
  sold?.();
}));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modal.hidden) closeModal();
});
