import {
  $, app, esc, euro, percent, api, post, load, user, setUser, run, itemPicker, itemCard, fullName,
  wheelSVG, spinTo, showReveal, revealSound, loseSound, toast, sleep,
} from '../core.js';

const FACTORS = [[0, 'Todos'], [1.5, '×1,5'], [2, '×2'], [5, '×5'], [10, '×10'], [50, '×50']];
const STAKE_SHOWN = 11; // skins apostadas que se dibujan; del resto solo se dice cuántas son
const keyOf = (t) => `${t.id}|${t.stattrak}|${t.wearShort}`;

export async function upgrader() {
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Upgrader</h1>
      <p>Apuesta todas las skins que quieras por otra más valiosa. Arrastra la zona verde para elegir dónde quieres que caiga la flecha.</p>
    </div></div>
    <section class="panel upgrader">
      <div class="upg-side"><h2>Apuestas</h2><div id="stake"></div></div>
      <div class="wheel-box" id="wheel"></div>
      <div class="upg-side"><h2>Objetivo</h2><div id="goal"></div></div>
      <button class="btn primary big" id="go" disabled>Mejorar</button>
    </section>
    <div class="columns">
      <section><h2>1. Elige tus skins</h2><div id="mine"></div></section>
      <section>
        <h2>2. Elige el objetivo</h2>
        <div class="picker-bar">
          <input class="input" id="tq" type="search" placeholder="Buscar objetivo…" autocomplete="off">
          <div class="chips" id="factor">${FACTORS.map(([f, l]) => `<button class="chip ${f ? '' : 'active'}" data-f="${f}">${l}</button>`).join('')}</div>
        </div>
        <div class="item-grid small" id="targets"></div>
      </section>
    </div>`;

  let target = null;
  let targets = [];
  let factor = 0;
  let giveBack = 0.95;
  let offset = 0; // dónde empieza la zona de victoria, en fracción de vuelta
  let spinning = false;
  let picker;
  const chance = () => (target && picker?.total ? Math.min(0.9, (picker.total / target.price) * giveBack) : 0);

  /* ---------- Rueda con zona arrastrable ---------- */
  const box = $('#wheel');
  box.innerHTML = `
    <div class="wheel-zone" id="zone" tabindex="0" role="slider" aria-label="Posición de la zona de victoria" aria-valuemin="0" aria-valuemax="359"></div>
    <div class="wheel-arrow" id="arrow"></div>
    <div class="wheel-fail" aria-hidden="true"></div>
    <div class="wheel-text"><b id="pct"></b><span id="pct-label"></span></div>`;
  const zone = $('#zone');
  const turnZone = () => {
    zone.style.transform = `rotate(${offset}turn)`;
    zone.setAttribute('aria-valuenow', Math.round(offset * 360));
  };
  const drawWheel = (c = chance()) => {
    zone.innerHTML = wheelSVG(c ? [{ size: c, color: 'var(--win)' }, { size: 1 - c, color: 'var(--surface-2)' }] : [{ size: 1, color: 'var(--surface-2)' }], { inner: 78 });
    turnZone();
    $('#pct').textContent = c ? percent(c) : '—';
    $('#pct-label').textContent = c ? 'de ganar' : 'Elige skins y objetivo';
    $('#go').disabled = spinning || !c;
  };
  const angleOf = (e) => {
    const r = box.getBoundingClientRect();
    return Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)) / (2 * Math.PI);
  };
  const moveZone = (value) => { offset = ((value % 1) + 1) % 1; turnZone(); };
  zone.addEventListener('pointerdown', (e) => {
    if (spinning) return;
    e.preventDefault();
    zone.focus();
    zone.setPointerCapture(e.pointerId);
    const grab = angleOf(e) - offset;
    const move = (ev) => moveZone(angleOf(ev) - grab);
    zone.addEventListener('pointermove', move);
    const stop = () => zone.removeEventListener('pointermove', move);
    zone.addEventListener('pointerup', stop, { once: true });
    zone.addEventListener('pointercancel', stop, { once: true });
  });
  zone.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 0.02, ArrowUp: 0.02, ArrowLeft: -0.02, ArrowDown: -0.02 }[e.key];
    if (!step || spinning) return;
    e.preventDefault();
    moveZone(offset + step);
  });

  /* ---------- Resumen y objetivos ---------- */
  const draw = () => {
    const chosen = picker?.selected || [];
    $('#stake').innerHTML = chosen.length
      ? `<div class="stake-list">${chosen.slice(0, STAKE_SHOWN).map((it) => `<img src="${esc(it.image)}" alt="${esc(it.name)}" title="${esc(fullName(it))} · ${euro(it.price)}">`).join('')}${chosen.length > STAKE_SHOWN ? `<span>+${chosen.length - STAKE_SHOWN}</span>` : ''}</div><b class="big-price">${euro(picker.total)}</b>`
      : '<p class="muted">Ninguna skin elegida</p>';
    $('#goal').innerHTML = target
      ? `<div class="goal"><img src="${esc(target.image)}" alt=""><div>${esc(fullName(target))}<small class="muted">${esc([target.wear, target.phase].filter(Boolean).join(' · '))}</small></div></div><b class="big-price">${euro(target.price)}</b>`
      : '<p class="muted">Ningún objetivo elegido</p>';
    drawWheel();
  };
  const drawTargets = () => {
    $('#targets').innerHTML = targets.map((t) => itemCard({ ...t, uid: keyOf(t) }, { cls: `still clickable ${target && keyOf(t) === keyOf(target) ? 'selected' : ''}` })).join('')
      || '<p class="empty wide">No hay objetivos que coincidan.</p>';
  };
  let request = 0;
  const loadTargets = async () => {
    const id = ++request;
    const value = picker.total;
    try {
      const data = await load(api(`/api/upgrader/targets?${new URLSearchParams({ value, factor, q: $('#tq').value })}`));
      if (id !== request) return;
      targets = data.items;
      giveBack = data.return;
      // Si el objetivo se ha quedado por debajo de lo apostado, ya no vale
      if (target && (value * giveBack) / target.price > 0.9) target = null;
      drawTargets();
      draw();
    } catch (err) { toast(err.message, 'bad'); }
  };
  let typing;
  $('#tq').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(loadTargets, 250); });
  $('#factor').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    factor = +b.dataset.f;
    document.querySelectorAll('#factor .chip').forEach((c) => c.classList.toggle('active', c === b));
    loadTargets();
  });
  $('#targets').addEventListener('click', (e) => {
    const card = e.target.closest('[data-uid]'); if (!card || spinning) return;
    target = targets.find((t) => keyOf(t) === card.dataset.uid);
    drawTargets(); draw();
  });

  picker = await itemPicker($('#mine'), { max: Infinity, onChange: () => { if (picker) { draw(); loadTargets(); } } });
  draw();
  loadTargets();

  $('#go').addEventListener('click', (e) => run(e.currentTarget, async () => {
    spinning = true;
    try {
      const res = await post('/api/upgrader', {
        uids: picker.selected.map((it) => it.uid),
        target: { id: target.id, stattrak: target.stattrak, wearShort: target.wearShort },
        offset,
      });
      drawWheel(res.chance); // por si algún precio ha cambiado
      $('#go').disabled = true;
      await spinTo($('#arrow'), 6 + res.landing, 5500);
      if (!box.isConnected) { if (user) setUser(res.account); return; }
      box.classList.add(res.win ? 'won' : 'lost');
      $('#pct').textContent = res.win ? '¡Ganas!' : 'FALLO';
      $('#pct-label').textContent = res.win ? percent(res.chance) : `Tenías un ${percent(res.chance)}`;
      if (res.win) revealSound(res.prize.rarity); else loseSound();
      await sleep(res.win ? 1100 : 1800);
      if (!box.isConnected) return;
      setUser(res.account);
      box.classList.remove('won', 'lost');
      if (res.win) showReveal([res.prize], { onSold: () => box.isConnected && picker.reload() });
      spinning = false;
      await picker.reload();
    } finally {
      spinning = false;
      if (box.isConnected) draw();
    }
  }).then(() => { if (box.isConnected) drawWheel(); }));
}
