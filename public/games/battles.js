import {
  $, app, esc, euro, api, post, load, live, getCase, user, setUser, refreshUser, run, itemCard, sleep, totalPrice,
  revealSound, loseSound, toast, bestOf, boxImage, readyCases,
} from '../core.js';
import { idleReels, spinReel } from '../reel.js';

const MAX_ROUNDS = 20;
const ROUND = 4200; // ms por ronda: giro y pausa
const SPIN = 3400;

const seatsText = (b) => `${b.players.length}/${b.seats}`;
const boxesStrip = (boxes) => `<div class="box-strip">${boxes.map(boxImage).join('')}</div>`;
const cost = (n) => (n ? euro(n) : 'Gratis');

/* ---------- Lista y creación ---------- */
// from "nivel": empieza con todas las cajas de nivel listas ya elegidas
export async function battles(from) {
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Batallas</h1>
      <p>Todos abren las mismas cajas. Quien saque más valor se queda con las skins de todos.</p>
    </div></div>
    <div class="columns">
      <section>
        <h2>Abiertas</h2><div id="waiting"></div>
        <h2>Últimas terminadas</h2><div id="done"></div>
      </section>
      <section class="panel sticky">
        <h2>Crear batalla</h2>
        <div class="seg" id="seats">${[2, 3, 4].map((n) => `<button data-n="${n}" class="${n === 2 ? 'active' : ''}">${n} jugadores</button>`).join('')}</div>
        <div class="seg" id="rivals"><button data-bots="" class="active">Contra usuarios</button><button data-bots="1">Contra bots</button></div>
        <div class="box-strip editable" id="chosen"></div>
        <button class="btn ghost small wide" id="add-level" hidden></button>
        <button class="btn primary big wide" id="create" disabled>Crear batalla</button>
        <input class="input wide" id="bq" type="search" placeholder="Buscar caja, colección o cápsula…" autocomplete="off">
        <div class="box-list" id="boxes"></div>
      </section>
    </div>`;

  const row = (b) => `
    <a class="battle-row" href="#/battle/${b.id}">
      ${boxesStrip(b.boxes)}
      <div><b>${cost(b.cost)}</b><small class="muted">${b.players.map(esc).join(' · ')}</small></div>
      <span class="pill">${b.status === 'waiting' ? seatsText(b) : 'Ver'}</span>
    </a>`;
  live('battles', ({ waiting, done }) => {
    $('#waiting').innerHTML = waiting.map(row).join('') || '<p class="muted">No hay ninguna esperando jugadores. Crea la primera.</p>';
    $('#done').innerHTML = done.map(row).join('') || '<p class="muted">Todavía no hay.</p>';
  });

  const paid = (await load(api('/api/cases'))).filter((c) => c.price);
  const mine = readyCases().map((c) => ({ ...c, price: 0 }));
  const list = [...mine, ...paid];
  let chosen = from === 'nivel' ? [...mine] : [];
  let seats = 2;
  let bots = false;
  const drawChosen = () => {
    const total = chosen.reduce((s, b) => s + b.price, 0);
    $('#chosen').innerHTML = chosen.map((b, i) => `<button data-i="${i}" aria-label="Quitar ${esc(b.name)}">${boxImage(b)}</button>`).join('') || `<p class="muted">Añade entre 1 y ${MAX_ROUNDS} cajas.</p>`;
    $('#create').disabled = !chosen.length;
    $('#create').textContent = chosen.length ? `Crear batalla · ${cost(total)}` : 'Crear batalla';
    const left = mine.filter((b) => !chosen.includes(b)).length;
    $('#add-level').hidden = !left;
    $('#add-level').textContent = `Añadir mis cajas de nivel · ${left}`;
  };
  const drawBoxes = () => {
    const q = $('#bq').value.trim().toLowerCase();
    $('#boxes').innerHTML = list.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 60).map((c) => `
      <button data-id="${esc(c.id)}">${boxImage(c)}<span>${esc(c.name)}</span><b>${cost(c.price)}</b></button>`).join('');
  };
  $('#seats').addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]'); if (!b) return;
    seats = +b.dataset.n;
    document.querySelectorAll('#seats button').forEach((x) => x.classList.toggle('active', x === b));
  });
  $('#bq').addEventListener('input', drawBoxes);
  $('#boxes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    if (chosen.length >= MAX_ROUNDS) { toast(`Máximo ${MAX_ROUNDS} cajas`); return; }
    const box = list.find((c) => c.id === b.dataset.id);
    if (box.level && chosen.includes(box)) { toast('Cada caja de nivel solo se puede usar una vez'); return; }
    chosen.push(box);
    drawChosen();
  });
  $('#add-level').addEventListener('click', () => {
    chosen = [...chosen, ...mine.filter((b) => !chosen.includes(b))].slice(0, MAX_ROUNDS);
    drawChosen();
  });
  $('#rivals').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bots]'); if (!b) return;
    bots = Boolean(b.dataset.bots);
    document.querySelectorAll('#rivals button').forEach((x) => x.classList.toggle('active', x === b));
  });
  $('#chosen').addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    chosen.splice(+b.dataset.i, 1);
    drawChosen();
  });
  $('#create').addEventListener('click', (e) => run(e.currentTarget, async () => {
    const { id, account } = await post('/api/battles', { boxes: chosen.map((b) => b.id), seats, bots });
    // Contra bots ya está jugada: el número de skins delataría quién gana
    setUser({ ...account, inventoryCount: user.inventoryCount });
    location.hash = `#/battle/${id}`;
  }));
  drawChosen();
  drawBoxes();
}

/* ---------- Una batalla ---------- */
export async function battle(id) {
  app.innerHTML = '<p class="empty">Cargando batalla…</p>';
  let playing = false;

  const layout = (b) => {
    app.innerHTML = `
      <a href="#/battles" class="back">← Todas las batallas</a>
      <div class="page-head">
        <div><h1>${b.cost ? `Batalla de ${euro(b.cost)}` : 'Batalla gratis'}</h1><p id="status"></p></div>
        <div id="actions"></div>
      </div>
      ${boxesStrip(b.boxes)}
      <div class="battle-cols" style="--n:${b.seats}">${Array.from({ length: b.seats }, (_, i) => `
        <section class="panel" data-col="${i}">
          <header><b>${b.players[i] ? esc(b.players[i]) : '<span class="muted">Esperando…</span>'}</b><span data-total>${euro(0)}</span></header>
          <div class="reels multi"><div class="reel"></div></div>
          <div class="item-grid small" data-items></div>
        </section>`).join('')}</div>`;
  };
  const columns = () => [...document.querySelectorAll('[data-col]')];
  const addRound = (b, r) => columns().forEach((col, i) => {
    $('[data-items]', col).insertAdjacentHTML('afterbegin', itemCard(b.rounds[r][i], { cls: 'still' }));
    $('[data-total]', col).textContent = euro(totalPrice(b.rounds.slice(0, r + 1).map((x) => x[i])));
  });
  const markRound = (r) => document.querySelectorAll('.box-strip img').forEach((img, i) => img.classList.toggle('active', i === r));

  const play = async (b) => {
    playing = true;
    const startedAt = performance.now() - b.elapsed;
    const root = $('.battle-cols');
    const boxes = await load(Promise.all(b.boxes.map((x) => getCase(x.id))));
    const inTime = b.elapsed < b.rounds.length * ROUND;
    for (let r = 0; r < b.rounds.length; r++) {
      const end = startedAt + (r + 1) * ROUND;
      // Las rondas que ya han pasado se muestran directamente
      if (end - performance.now() > ROUND / 2) {
        markRound(r);
        $('#status').textContent = `Ronda ${r + 1} de ${b.rounds.length}`;
        const duration = Math.min(SPIN, end - performance.now() - 500);
        await Promise.all(columns().map((col, i) => spinReel($('.reel', col), boxes[r], b.rounds[r][i], duration, i === 0)));
        if (!root.isConnected) return;
        addRound(b, r);
        await sleep(Math.max(0, end - performance.now()));
        if (!root.isConnected) return;
      } else addRound(b, r);
    }
    markRound(-1);
    columns().forEach((col, i) => {
      $('.reels', col).hidden = true;
      col.classList.add(i === b.winner ? 'winner' : 'loser');
    });
    const prize = b.totals.reduce((s, t) => s + t, 0);
    $('#status').textContent = `${b.players[b.winner]} gana ${euro(prize)} en skins`;
    if (inTime && user && b.playerIds.includes(user.id)) {
      if (b.playerIds[b.winner] === user.id) { revealSound(bestOf(b.rounds.flat()).rarity); toast(`¡Ganas la batalla! ${euro(prize)} en skins`, 'good'); } else loseSound();
      refreshUser().catch(() => {});
    }
  };

  const wait = async (b) => {
    const joined = user && b.playerIds.includes(user.id);
    const missing = b.seats - b.players.length;
    $('#status').textContent = `Esperando a ${missing === 1 ? 'un jugador' : `${missing} jugadores`}. Si no se llena en 30 minutos se devuelve lo que ha puesto cada uno.${b.boxes.some((x) => x.level) ? ' Para unirse hay que tener listas las mismas cajas de nivel.' : ''}`;
    $('#actions').innerHTML = joined
      ? `<button class="btn ghost" data-act="leave">${b.playerIds[0] === user.id ? 'Cancelar batalla' : 'Salir'}</button>`
      : `<button class="btn primary big" data-act="join">Unirse · ${cost(b.cost)}</button>`;
    $('[data-act]').addEventListener('click', (e) => run(e.currentTarget, async () => {
      const { account } = await post(`/api/battles/${id}/${e.target.dataset.act}`);
      // El número de skins delataría quién gana antes de que acabe la animación
      setUser({ ...account, inventoryCount: user.inventoryCount });
    }));
    const box = await load(getCase(b.boxes[0].id));
    columns().forEach((col) => idleReels($('.reels', col), box, 1));
    columns().forEach((col) => $('.reels', col).classList.add('multi'));
  };

  // Si la batalla no existe, el directo no llega a conectar: se comprueba antes
  await load(api(`/api/battles/${encodeURIComponent(id)}`));
  live(`battle:${id}`, (b) => {
    if (playing) return;
    layout(b);
    if (b.status === 'cancelled') $('#status').textContent = 'Batalla cancelada. Se ha devuelto a cada uno lo que había puesto.';
    else (b.status === 'done' ? play(b) : wait(b)).catch((err) => toast(err.message, 'bad'));
  });
}
