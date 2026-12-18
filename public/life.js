// Mi vida: tu personaje quiere forrarse con lo que le apasiona, CS2 y las skins. Trabaja (8 horas al
// día como mucho), invierte en criptomonedas, apuesta en las cajas y se compra casa, coche, relojes y joyas.
import { $, app, esc, euro, num, api, post, user, setUser, goLogin, onUser, onLeave, every, toast, run, clock } from './core.js';
import { characterSVG } from './character.js';

const KINDS = [['house', 'Casas', 'casa'], ['car', 'Vehículos', 'vehículo'], ['watch', 'Relojes', 'reloj'], ['necklace', '💎 Joyerías Zapatero', 'collar']];
// Lo que no tiene uno de serie y se puede quitar
const OPTIONAL = ['watch', 'necklace'];
const COLORS = ['skin', 'hairColor', 'topColor'];
const LABELS = { skin: 'Piel', hair: 'Pelo', hairColor: 'Color del pelo', top: 'Ropa', topColor: 'Color de la ropa', extra: 'Complemento' };
const coinEuro = (n) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: n < 10 ? 4 : 2 });
const units = (n) => n.toLocaleString('es-ES', { maximumFractionDigits: n < 1 ? 6 : 4 });
const signed = (n, fmt = euro) => `${n >= 0 ? '+' : '−'}${fmt(Math.abs(n))}`;
const pct = (p) => `${p >= 0 ? '+' : '−'}${Math.abs(p * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`;

function sparkline(values, up) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 200).toFixed(1)},${(56 - ((v - min) / span) * 52).toFixed(1)}`).join(' ');
  const color = up ? 'var(--win)' : 'var(--lose)';
  return `<svg class="spark" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">
    <polygon points="0,60 ${pts} 200,60" fill="${color}" opacity=".12"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

// Escena: el personaje delante de su casa, con su coche, su reloj y su collar
export function lifeScene(look, { house, car, watch, necklace } = {}, cls = '') {
  return `<div class="life-scene ${cls}">
    ${house ? `<span class="life-house" title="${esc(house.name)}">${house.icon}</span>` : ''}
    ${characterSVG(look)}
    ${car ? `<span class="life-car ${car.image ? 'photo' : ''}" title="${esc(car.name)}">${car.image ? `<img src="${esc(car.image)}" alt="">` : car.icon}</span>` : ''}
    ${watch ? `<span class="life-watch" title="${esc(watch.name)}">${watch.image ? `<img src="${esc(watch.image)}" alt="">` : watch.icon}</span>` : ''}
    ${necklace ? `<span class="life-watch life-necklace" title="${esc(necklace.name)}">${necklace.image ? `<img src="${esc(necklace.image)}" alt="">` : necklace.icon}</span>` : ''}
  </div>`;
}
const usedProps = (life) => Object.fromEntries(KINDS.map(([kind]) => [kind, life.properties[kind].find((p) => p.used)]));

export async function life() {
  if (!user) { goLogin(); return; }
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Mi vida</h1>
      <p>Tu personaje quiere forrarse con lo que más le gusta: CS2 y las skins. Trabaja (como mucho 8 horas al día), gana experiencia
      para ascender, invierte en cripto, prueba suerte en las cajas y date caprichos: casa, coche, relojes y joyas. Lo que usas te sube el sueldo.</p>
    </div></div>
    <section class="panel life-hero">
      <div class="life-left">
        <div class="chips life-view" id="life-view" hidden>
          <button class="chip active" data-view="draw">Dibujo</button><button class="chip" data-view="ai">Retrato IA</button>
        </div>
        <div id="life-scene"></div>
        <div class="toolbar life-actions">
          <button class="btn ghost small" id="life-edit">Personalizar</button>
          <button class="btn ghost small" id="life-ai" hidden></button>
        </div>
        <p class="muted life-ai-note" id="life-ai-note"></p>
      </div>
      <div class="life-right">
        <h2 id="life-title"></h2>
        <div class="inv-stats life-stats" id="life-stats"></div>
        <p class="muted" id="life-job"></p>
        <div class="toolbar">
          <a class="btn primary" href="#/earn">Ir a trabajar</a>
          <a class="btn ghost" href="#/">Apostar en las cajas</a>
          <a class="btn ghost" href="#/farm">Granja de criptos</a>
        </div>
      </div>
    </section>
    <section class="panel life-editor" id="life-editor" hidden></section>
    <h2>Criptomonedas</h2>
    <p class="muted">El precio cambia cada minuto, para todos igual. Comprar y vender tiene una comisión del <span id="life-fee"></span>. Puede subir… o hundirse.</p>
    <div class="coins" id="coins"><p class="empty wide">Cargando el mercado…</p></div>
    <h2>Propiedades</h2>
    <p class="muted" id="props-info"></p>
    <div class="chips spaced" id="prop-tabs">${KINDS.map(([kind, label], i) => `<button class="chip ${i ? '' : 'active'}" data-kind="${kind}">${label}</button>`).join('')}</div>
    <div class="props" id="props"></div>`;

  let kind = 'house';
  let draft = null; // personaje mientras se edita
  let coins = [];
  const drawn = new Map();
  const put = (sel, html) => { if (drawn.get(sel) !== html) { drawn.set(sel, html); $(sel).innerHTML = html; } };

  const drawHero = () => {
    const { life: l, job, balance } = user;
    const crypto = l.coins.reduce((s, c) => {
      const coin = coins.find((m) => m.id === c.id);
      return s + (coin ? c.units * coin.price : c.value);
    }, 0);
    const { portrait } = l;
    if (!portrait.url) view = 'draw';
    if (draft) view = 'draw'; // al personalizar se ve el dibujo
    $('#life-view').hidden = !portrait.url;
    document.querySelectorAll('#life-view .chip').forEach((c) => c.classList.toggle('active', c.dataset.view === view));
    put('#life-scene', view === 'ai'
      ? `<div class="life-scene life-portrait"><img src="${esc(portrait.url)}" alt="Retrato de tu personaje hecho por la IA"></div>`
      : lifeScene(draft || l.look, usedProps(l)));
    const ai = $('#life-ai');
    ai.hidden = !portrait.available;
    if (!generating) {
      ai.disabled = !portrait.left || Boolean(draft);
      ai.textContent = portrait.left ? `✨ ${portrait.url ? 'Nuevo retrato' : 'Crear retrato'} con IA (${portrait.left}/${portrait.perDay} hoy)` : 'Sin retratos hasta mañana';
    }
    $('#life-ai-note').textContent = !portrait.available ? ''
      : generating ? 'La IA está creando a tu personaje. Si hay otros retratos en cola, puede tardar hasta un minuto…'
        : draft ? 'Guarda el personaje antes de crear el retrato.'
          : portrait.url ? '' : 'La IA crea una persona ficticia con tu piel, tu pelo, tu ropa y tu complemento, delante de tu casa.';
    $('#life-title').innerHTML = `${esc(user.username)} <span class="pill life-rank">${esc(l.title)}</span>`;
    put('#life-stats', [
      [euro(balance + l.props + crypto), 'Patrimonio'],
      [euro(balance), 'Saldo'],
      [euro(l.props), 'Propiedades'],
      [euro(crypto), 'Cripto'],
    ].map(([v, t]) => `<div class="stat-card"><div class="v">${v}</div><div class="l">${t}</div></div>`).join(''));
    const rank = job.ranks[job.rank];
    const free = job.today.max - job.today.used;
    $('#life-job').innerHTML = `${rank.icon} <b>${esc(rank.name)}</b> · experiencia laboral de ${num(job.worked)} h · hoy ${num(job.today.used)} de ${job.today.max} h
      ${free ? '' : ` (descansas hasta dentro de ${clock(Math.max(0, job.today.resetIn - (Date.now() - user.at)))})`}
      · tus cosas te suben el sueldo un <b>${Math.round(l.bonus * 100)} %</b>`;
  };

  /* ---------- Retrato con IA ---------- */
  let view = user.life.portrait.url ? 'ai' : 'draw';
  let generating = false;
  $('#life-view').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]'); if (!b) return;
    view = b.dataset.view;
    drawHero();
  });
  $('#life-ai').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    generating = true;
    b.disabled = true;
    b.textContent = 'Creando retrato…';
    drawHero();
    try {
      const { account } = await post('/api/portraits');
      view = 'ai';
      setUser(account);
      toast('¡Tu retrato está listo!', 'good');
    } catch (err) {
      toast(err.message, 'bad', 9000);
    } finally {
      generating = false;
      if ($('#life-ai')) drawHero();
    }
  });

  /* ---------- Personalizar ---------- */
  const drawEditor = () => {
    const { looks } = user.life;
    $('#life-editor').innerHTML = `
      <h2>Personaliza tu personaje</h2>
      <div class="life-options">${Object.keys(looks).map((key) => `
        <div><b>${LABELS[key]}</b><div class="chips">${looks[key].map((opt, i) => (COLORS.includes(key)
    ? `<button class="swatch ${draft[key] === i ? 'active' : ''}" data-key="${key}" data-i="${i}" style="background:${opt}" aria-label="${LABELS[key]} ${i + 1}"></button>`
    : `<button class="chip ${draft[key] === i ? 'active' : ''}" data-key="${key}" data-i="${i}">${esc(opt)}</button>`)).join('')}</div></div>`).join('')}
      </div>
      <div class="toolbar"><button class="btn primary" id="look-save">Guardar</button><button class="btn ghost" id="look-cancel">Cancelar</button></div>`;
  };
  $('#life-edit').addEventListener('click', () => {
    draft = { ...user.life.look };
    $('#life-editor').hidden = false;
    drawEditor();
    drawHero();
    $('#life-editor').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  $('#life-editor').addEventListener('click', (e) => {
    const opt = e.target.closest('[data-key]');
    if (opt) { draft[opt.dataset.key] = Number(opt.dataset.i); drawEditor(); drawHero(); return; }
    if (e.target.closest('#look-cancel')) { draft = null; $('#life-editor').hidden = true; drawHero(); return; }
    const save = e.target.closest('#look-save');
    if (save) {
      run(save, async () => {
        setUser((await post('/api/life/look', { look: draft })).account);
        draft = null;
        $('#life-editor').hidden = true;
        toast('Personaje guardado', 'good');
      });
    }
  });

  /* ---------- Criptomonedas ---------- */
  const drawCoins = () => {
    if (!coins.length) return;
    $('#life-fee').textContent = `${num(user.life.fee * 100)} %`;
    // Lo escrito en las casillas se conserva al redibujar
    const typed = Object.fromEntries([...document.querySelectorAll('#coins [data-coin]')].map((el) => [el.dataset.coin, el.querySelector('input').value]));
    put('#coins', coins.map((c) => {
      const mine = user.life.coins.find((h) => h.id === c.id);
      const value = mine.units * c.price;
      const gain = value - mine.cost;
      return `<div class="coin" data-coin="${c.id}">
        <div class="coin-head"><i aria-hidden="true">${c.icon}</i><div><b>${esc(c.name)}</b><small class="muted">${c.symbol}</small></div>
          <div class="coin-price"><b>${coinEuro(c.price)}</b><small class="${c.change >= 0 ? 'good' : 'bad'}">${pct(c.change)} en 24 h</small></div></div>
        ${sparkline(c.history, c.change >= 0)}
        <p class="muted coin-mine">${mine.units ? `Tienes ${units(mine.units)} ${c.symbol} · <b>${euro(value)}</b> <span class="${gain >= 0 ? 'good' : 'bad'}">(${signed(gain)})</span>` : 'No tienes ninguna.'}</p>
        <div class="coin-trade">
          <input class="input" type="number" min="1" step="1" placeholder="€" aria-label="Euros para ${esc(c.name)}">
          <button class="btn primary small" data-buy>Comprar</button>
          <button class="btn ghost small" data-sell ${mine.units ? '' : 'disabled'}>Vender</button>
          <button class="btn ghost small" data-all ${mine.units ? '' : 'disabled'}>Vender todo</button>
        </div>
      </div>`;
    }).join(''));
    document.querySelectorAll('#coins [data-coin]').forEach((el) => { if (typed[el.dataset.coin]) el.querySelector('input').value = typed[el.dataset.coin]; });
  };
  const loadMarket = async () => {
    try {
      coins = (await api('/api/life/market')).coins;
      if (!$('#coins')) return;
      drawCoins();
      drawHero();
    } catch (err) { if ($('#coins') && !coins.length) $('#coins').innerHTML = `<p class="empty wide">No se pudo cargar el mercado: ${esc(err.message)}</p>`; }
  };
  $('#coins').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const card = b.closest('[data-coin]');
    const coin = coins.find((c) => c.id === card.dataset.coin);
    const amount = Number(card.querySelector('input').value);
    if (!('all' in b.dataset) && !(amount >= 1)) { toast('Escribe cuántos euros (1 € como mínimo)', 'bad'); return; }
    if ('all' in b.dataset && !confirm(`¿Vender todo tu ${coin.name} a ${coinEuro(coin.price)}?`)) return;
    run(b, async () => {
      if ('buy' in b.dataset) {
        const res = await post('/api/life/coin/buy', { coin: coin.id, amount });
        setUser(res.account);
        toast(`Has comprado ${units(res.units)} ${coin.symbol} a ${coinEuro(res.price)}`, 'good');
      } else {
        const res = await post('/api/life/coin/sell', 'all' in b.dataset ? { coin: coin.id, all: true } : { coin: coin.id, amount });
        setUser(res.account);
        toast(`Has vendido ${coin.name} por ${euro(res.amount)} (${signed(res.profit)})`, res.profit >= 0 ? 'good' : 'bad');
      }
      drawn.delete('#coins');
      drawCoins();
    });
  });

  /* ---------- Propiedades ---------- */
  const drawProps = () => {
    const { properties, resale } = user.life;
    const noun = KINDS.find(([k]) => k === kind)[2];
    $('#props-info').textContent = `${kind === 'necklace' ? 'Bienvenido a Joyerías Zapatero: collares de verdad, de una cadena de oro a joyas de museo. ' : ''}Se usa un${noun === 'casa' ? 'a' : ''} ${noun} a la vez: lo que usas te sube el sueldo. Puedes tener varios y cambiar cuando quieras. Al vender recuperas el ${Math.round(resale * 100)} %.`;
    put('#props', properties[kind].map((p) => {
      const actions = actionsOf(p, kind);
      return `<div class="prop ${p.owned ? 'owned' : ''} ${p.used ? 'used' : ''} ${kind === 'house' ? '' : 'openable'}" data-id="${p.id}" ${kind === 'house' ? '' : `title="Ver detalles de ${esc(p.name)}"`}>
        ${p.image ? `<img class="prop-photo ${kind}" src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">` : `<i aria-hidden="true">${p.icon}</i>`}
        <b>${esc(p.name)}</b>
        <span class="muted">${p.base ? 'Lo que tienes de serie' : euro(p.price)}${p.bonus ? ` · <span class="good">+${p.bonus} % de sueldo</span>` : ''}</span>
        <div class="toolbar">${actions}</div>
        ${p.credit ? `<small class="muted prop-credit">Foto: <a href="${esc(p.credit.url)}" target="_blank" rel="noopener">${esc(p.credit.author)}</a> · ${esc(p.credit.license)}, Wikimedia Commons</small>` : ''}
      </div>`;
    }).join(''));
  };
  $('#prop-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    kind = b.dataset.kind;
    document.querySelectorAll('#prop-tabs .chip').forEach((c) => c.classList.toggle('active', c === b));
    drawProps();
  });
  // Botones de comprar, usar y vender de una propiedad (en su tarjeta y en su ficha)
  function actionsOf(p, k) {
    const missing = p.price - user.balance;
    return p.owned
      ? `${p.used ? `<span class="pill ready">En uso</span>${OPTIONAL.includes(k) ? ' <button class="btn ghost small" data-unuse>Quitar</button>' : ''}` : '<button class="btn primary small" data-use>Usar</button>'}
         ${p.base ? '' : `<button class="btn ghost small" data-sell>Vender · ${euro(p.price * user.life.resale)}</button>`}`
      : `<button class="btn primary small" data-buy ${missing > 0.001 ? 'disabled' : ''}>${missing > 0.001 ? `Te faltan ${euro(missing)}` : `Comprar · ${euro(p.price)}`}</button>`;
  }

  /* ---------- Ficha de un coche, un reloj o un collar, en una ventana flotante ---------- */
  const detail = document.createElement('div');
  detail.className = 'prop-detail';
  detail.hidden = true;
  detail.setAttribute('role', 'dialog');
  detail.setAttribute('aria-modal', 'true');
  document.body.append(detail);
  let open = null; // { kind, id }
  const drawDetail = () => {
    if (!open || !user) return;
    const p = user.life.properties[open.kind].find((x) => x.id === open.id);
    detail.innerHTML = `
      <div class="prop-detail-backdrop" data-close></div>
      <div class="prop-detail-box" data-id="${p.id}" data-kind="${open.kind}">
        <button class="prop-detail-x" data-close aria-label="Cerrar">✕</button>
        ${p.image ? `<img class="prop-detail-photo ${open.kind}" src="${esc(p.image)}" alt="${esc(p.name)}">` : `<div class="prop-detail-icon" aria-hidden="true">${p.icon}</div>`}
        <div class="prop-detail-info">
          <h2>${esc(p.name)} ${p.used ? '<span class="pill ready">En uso</span>' : p.owned ? '<span class="pill">Es tuyo</span>' : ''}</h2>
          ${p.about ? `<p class="muted">${esc(p.about)}</p>` : ''}
          <dl class="prop-specs">
            <dt>Precio</dt><dd>${p.base ? 'Gratis, de serie' : euro(p.price)}</dd>
            <dt>Sube el sueldo</dt><dd>${p.bonus ? `<span class="good">+${p.bonus} %</span>` : 'Nada'}</dd>
            ${p.owned && !p.base ? `<dt>Si lo vendes</dt><dd>${euro(p.price * user.life.resale)}</dd>` : ''}
            ${(p.specs || []).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}
          </dl>
          <div class="toolbar">${actionsOf(p, open.kind)}</div>
          ${p.credit ? `<small class="muted prop-credit">Foto: <a href="${esc(p.credit.url)}" target="_blank" rel="noopener">${esc(p.credit.author)}</a> · ${esc(p.credit.license)}, Wikimedia Commons</small>` : ''}
        </div>
      </div>`;
  };
  const closeDetail = () => { open = null; detail.hidden = true; detail.innerHTML = ''; };
  const openDetail = (k, id) => {
    open = { kind: k, id };
    drawDetail();
    detail.hidden = false;
    detail.querySelector('.prop-detail-x').focus({ preventScroll: true });
  };
  const onKey = (e) => { if (e.key === 'Escape' && open) closeDetail(); };
  document.addEventListener('keydown', onKey);
  onLeave(() => { document.removeEventListener('keydown', onKey); detail.remove(); });
  detail.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { closeDetail(); return; }
    const b = e.target.closest('button');
    if (b) act(b, open.kind, open.id);
  });

  $('#props').addEventListener('click', (e) => {
    const card = e.target.closest('[data-id]'); if (!card) return;
    const b = e.target.closest('button');
    if (!b) {
      if (kind !== 'house' && !e.target.closest('a')) openDetail(kind, card.dataset.id);
      return;
    }
    act(b, kind, card.dataset.id);
  });
  function act(b, kind, id) { // eslint-disable-line no-shadow
    const p = user.life.properties[kind].find((x) => x.id === id);
    if ('buy' in b.dataset && !confirm(`¿Comprar ${p.name} por ${euro(p.price)}?`)) return;
    if ('sell' in b.dataset && !confirm(`¿Vender ${p.name} por ${euro(p.price * user.life.resale)}?`)) return;
    run(b, async () => {
      if ('buy' in b.dataset) {
        setUser((await post('/api/life/buy', { kind, id })).account);
        toast(`¡Ya es tuyo! ${p.image ? '' : `${p.icon} `}${p.name}`, 'good');
      } else if ('sell' in b.dataset) {
        const res = await post('/api/life/sell', { kind, id });
        setUser(res.account);
        toast(`Has vendido ${p.name} por ${euro(res.amount)}`, 'good');
      } else {
        setUser((await post('/api/life/use', { kind, id: 'unuse' in b.dataset ? null : id })).account);
      }
    });
  }

  const draw = () => {
    if (!user || !$('#props')) return;
    drawHero();
    drawCoins();
    drawProps();
    drawDetail();
  };
  onUser(draw);
  await loadMarket();
  every(60 * 1000, loadMarket);
  every(1000, () => { if (user && $('#life-job')) drawHero(); });
}
