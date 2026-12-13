import {
  $, app, esc, euro, api, post, load, live, getCase, user, setUser, refreshUser, run, itemCard, sleep, totalPrice,
  revealSound, loseSound, toast, bestOf, boxImage, readyCases,
} from '../core.js';
import { idleReels, spinReel } from '../reel.js';

const ROUND = 4200; // ms por ronda: giro y pausa
const PAUSE = 800;
const LONGEST = 90000; // con muchas cajas las rondas se acortan para no pasar de aquí
const MIN_SPIN_ROUND = 900; // más cortas que esto, se enseñan sin girar
const SHOWN = 60; // skins que se dibujan por jugador
const ADD = [1, 5, 10, 50, 100];

const seatsText = (b) => `${b.players.length}/${b.seats}`;
// Junta las cajas repetidas: [{ ...caja, times }]
function group(boxes) {
  const groups = new Map();
  for (const b of boxes) {
    const g = groups.get(b.id);
    if (g) g.times += b.times || 1;
    else groups.set(b.id, { ...b, times: b.times || 1 });
  }
  return [...groups.values()];
}
const counted = (b) => `${boxImage(b)}${b.times > 1 ? `<em>×${b.times}</em>` : ''}`;
const boxesStrip = (boxes) => `<div class="box-strip">${group(boxes).map((b) => `<span class="box-count" data-box="${esc(b.id)}">${counted(b)}</span>`).join('')}</div>`;
const countOf = (boxes) => boxes.reduce((s, b) => s + (b.times || 1), 0);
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
        <div class="add-count"><span class="muted">Añadir de</span><div class="seg" id="add">${ADD.map((n) => `<button data-n="${n}" class="${n === 1 ? 'active' : ''}">×${n}</button>`).join('')}</div></div>
        <input class="input wide" id="bq" type="search" placeholder="Buscar caja, colección o cápsula…" autocomplete="off">
        <div class="box-list" id="boxes"></div>
      </section>
    </div>`;

  const row = (b) => `
    <a class="battle-row" href="#/battle/${b.id}">
      ${boxesStrip(b.boxes)}
      <div><b>${cost(b.cost)}</b><small class="muted">${countOf(b.boxes) === 1 ? '1 caja' : `${countOf(b.boxes)} cajas`} · ${b.players.map(esc).join(' · ')}</small></div>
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
  let add = 1;
  let bots = false;
  const drawChosen = () => {
    const total = chosen.reduce((s, b) => s + b.price, 0);
    $('#chosen').innerHTML = group(chosen).map((b) => `<button data-box="${esc(b.id)}" class="box-count" aria-label="Quitar ${esc(b.name)}">${counted(b)}</button>`).join('') || '<p class="muted">Añade las cajas que quieras.</p>';
    $('#create').disabled = !chosen.length;
    $('#create').textContent = chosen.length ? `Crear batalla · ${chosen.length === 1 ? '1 caja' : `${chosen.length} cajas`} · ${cost(total)}` : 'Crear batalla';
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
  $('#add').addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]'); if (!b) return;
    add = +b.dataset.n;
    document.querySelectorAll('#add button').forEach((x) => x.classList.toggle('active', x === b));
  });
  $('#bq').addEventListener('input', drawBoxes);
  $('#boxes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    const box = list.find((c) => c.id === b.dataset.id);
    if (box.level && chosen.includes(box)) { toast('Cada caja de nivel solo se puede usar una vez'); return; }
    chosen.push(...Array(box.level ? 1 : add).fill(box));
    drawChosen();
  });
  $('#add-level').addEventListener('click', () => {
    chosen = [...chosen, ...mine.filter((b) => !chosen.includes(b))];
    drawChosen();
  });
  $('#rivals').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bots]'); if (!b) return;
    bots = Boolean(b.dataset.bots);
    document.querySelectorAll('#rivals button').forEach((x) => x.classList.toggle('active', x === b));
  });
  $('#chosen').addEventListener('click', (e) => {
    const b = e.target.closest('[data-box]'); if (!b) return;
    // Quita tantas como se añaden de una vez
    for (let n = 0; n < add; n++) {
      const i = chosen.findLastIndex((x) => x.id === b.dataset.box);
      if (i < 0) break;
      chosen.splice(i, 1);
    }
    drawChosen();
  });
  $('#create').addEventListener('click', (e) => run(e.currentTarget, async () => {
    const { id, account } = await post('/api/battles', { boxes: group(chosen).flatMap((b) => Array(b.times).fill(b.id)), seats, bots });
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
  // Añade las rondas de from a to (sin incluirla); totals lleva la suma de cada jugador
  const addRounds = (b, from, to, totals) => columns().forEach((col, i) => {
    const won = b.rounds.slice(from, to).map((r) => r[i]);
    totals[i] += totalPrice(won);
    const list = $('[data-items]', col);
    list.insertAdjacentHTML('afterbegin', won.slice(-SHOWN).reverse().map((it) => itemCard(it, { cls: 'still' })).join(''));
    while (list.children.length > SHOWN) list.lastElementChild.remove();
    $('[data-total]', col).textContent = euro(totals[i]);
  });
  const markBox = (id) => document.querySelectorAll('.box-strip [data-box]').forEach((el) => $('img', el).classList.toggle('active', el.dataset.box === id));

  const play = async (b) => {
    playing = true;
    const startedAt = performance.now() - b.elapsed;
    const root = $('.battle-cols');
    const count = b.rounds.length;
    const round = Math.min(ROUND, LONGEST / count);
    const spins = round >= MIN_SPIN_ROUND;
    const pause = Math.min(PAUSE, round * 0.2);
    const boxes = new Map(await load(Promise.all(group(b.boxes).map(async ({ id: boxId }) => [boxId, await getCase(boxId)]))));
    const inTime = b.elapsed < count * round;
    const totals = b.players.map(() => 0);
    let skip = false;
    if (inTime) {
      $('#actions').innerHTML = '<button class="btn ghost" id="skip">Ver resultado</button>';
      $('#skip').addEventListener('click', (e) => { skip = true; e.currentTarget.disabled = true; });
    }
    if (!spins) columns().forEach((col) => { $('.reels', col).hidden = true; });
    let r = 0;
    while (r < count) {
      // Las rondas que ya han pasado se muestran directamente
      const past = skip ? count : Math.min(count, Math.floor((performance.now() - startedAt) / round + 0.5));
      if (past > r) { addRounds(b, r, past, totals); r = past; continue; }
      const end = startedAt + (r + 1) * round;
      markBox(b.boxes[r].id);
      $('#status').textContent = `Ronda ${r + 1} de ${count}`;
      if (spins) {
        const duration = Math.max(100, Math.min(round - pause, end - performance.now() - pause / 2));
        await Promise.all(columns().map((col, i) => spinReel($('.reel', col), boxes.get(b.boxes[r].id), b.rounds[r][i], duration, i === 0)));
        if (!root.isConnected) return;
      }
      addRounds(b, r, r + 1, totals);
      r++;
      if (!skip) await sleep(Math.max(0, end - performance.now()));
      if (!root.isConnected) return;
    }
    $('#actions').innerHTML = '';
    markBox(null);
    if (count > SHOWN) {
      // No caben todas: al acabar se dejan las más valiosas
      columns().forEach((col, i) => {
        const best = b.rounds.map((x) => x[i]).sort((x, y) => (y.price ?? 0) - (x.price ?? 0)).slice(0, SHOWN);
        $('[data-items]', col).innerHTML = `${best.map((it) => itemCard(it, { cls: 'still' })).join('')}<p class="muted wide center">Las ${SHOWN} más valiosas de ${count}</p>`;
      });
    }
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
