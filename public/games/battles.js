import {
  $, app, esc, euro, api, post, load, live, getCase, user, setUser, refreshUser, run, itemCard, sleep, totalPrice,
  revealSound, loseSound, toast, bestOf, boxImage, readyCases,
} from '../core.js';
import { TOKEN, idleReels, spinReel } from '../reel.js';

const PAUSE = 800;
const DELIVERY = 1000; // margen para que el servidor entregue el premio al terminar
const MIN_SPIN = 700; // si las rondas son más cortas que esto, cada giro enseña varias
const SHOWN = 60; // skins que se dibujan por jugador
const ADD = [1, 5, 10, 50, 100];

// Mientras faltan jugadores puede haber huecos entre medias
const playerAt = (b, slot) => b.players[b.slots.indexOf(slot)];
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
const TOKEN_PRICE = 13; // décimas: con token cuesta ×1,3
const TEAMS = [0, 1];
// Los equipos son la primera mitad de los asientos contra la segunda
const teamSize = (b) => b.seats / 2;
const teamOf = (b, slot) => Math.floor(slot / teamSize(b));
const sumOf = (list) => list.reduce((s, n) => s + n, 0);
const tags = (b) => [b.teams && `${teamSize(b)} vs ${teamSize(b)}`, b.low && 'Gana quien menos saca', b.token && 'Token dorado'].filter(Boolean)
  .map((t) => `<span class="pill">${t}</span>`).join('');
const names = (b) => (b.teams
  ? TEAMS.map((t) => b.players.filter((_, i) => teamOf(b, b.slots[i]) === t).map(esc).join(' y ') || '…').join(' vs ')
  : b.players.map(esc).join(' · '));
const card = (it) => itemCard(it, { cls: 'still', foot: it.token ? `<div class="token-note"><img src="${esc(TOKEN.image)}" alt="">Con token</div>` : '' });

/* ---------- Lista y creación ---------- */
// from "nivel": empieza con todas las cajas de nivel listas ya elegidas
export async function battles(from) {
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Batallas</h1>
      <p>Todos abren las mismas cajas. Quien saque más valor, o menos si así se elige, se queda con las skins de todos.</p>
    </div></div>
    <div class="columns">
      <section>
        <h2>Abiertas</h2><div id="waiting"></div>
        <h2>Últimas terminadas</h2><div id="done"></div>
      </section>
      <section class="panel sticky">
        <h2>Crear batalla</h2>
        <div class="seg" id="seats">${[2, 3, 4, 5].map((n) => `<button data-n="${n}" class="${n === 2 ? 'active' : ''}">${n} jugadores</button>`).join('')}<button data-n="4" data-teams="1">2 vs 2</button><button data-n="8" data-teams="1">4 vs 4</button></div>
        <div class="seg" id="rivals"><button data-bots="" class="active">Contra usuarios</button><button data-bots="1">Contra bots</button></div>
        <div class="seg" id="goal-mode"><button data-low="" class="active">Gana quien más saca</button><button data-low="1">Gana quien menos saca</button></div>
        <label class="toggle battle-token"><input type="checkbox" id="token"><img src="${esc(TOKEN.image)}" alt=""><span><b>Token dorado · precio ×1,3</b><small id="token-info"></small></span></label>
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
      <div><b>${cost(b.cost)}</b><small class="muted">${countOf(b.boxes) === 1 ? '1 caja' : `${countOf(b.boxes)} cajas`} · ${names(b)}</small>${tags(b)}</div>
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
  let teams = false;
  let low = false;
  let token = false;
  // Solo puede salir en cajas de pago con cuchillos o guantes
  const tokenFits = () => chosen.some((b) => b.price && b.rareLabel);
  const drawChosen = () => {
    const fits = tokenFits();
    $('#token').disabled = !fits;
    $('#token').checked = token && fits;
    $('#token-info').textContent = fits || !chosen.length
      ? 'Sale tanto como los cuchillos y guantes, y se cambia por uno de ellos.' : 'Añade alguna caja oficial de pago con cuchillos o guantes.';
    const cents = Math.round(chosen.reduce((s, b) => s + b.price, 0) * 100);
    const total = (token && fits ? Math.ceil((cents * TOKEN_PRICE) / 10) : cents) / 100;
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
    teams = Boolean(b.dataset.teams);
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
  $('#goal-mode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-low]'); if (!b) return;
    low = Boolean(b.dataset.low);
    document.querySelectorAll('#goal-mode button').forEach((x) => x.classList.toggle('active', x === b));
  });
  $('#token').addEventListener('change', (e) => { token = e.target.checked; drawChosen(); });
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
    const { id, account } = await post('/api/battles', {
      boxes: group(chosen).flatMap((b) => Array(b.times).fill(b.id)), seats, bots, teams, low, token: token && tokenFits(),
    });
    setUser(account);
    location.hash = `#/battle/${id}`;
  }));
  drawChosen();
  drawBoxes();
}

/* ---------- Una batalla ---------- */
export async function battle(id) {
  app.innerHTML = '<p class="empty">Cargando batalla…</p>';
  let playing = false;
  let linkShown = false;

  // Repite la batalla con los precios de ahora; quien la recrea la paga y espera rivales
  const recreateButton = (b) => {
    $('#actions').innerHTML = b.recreateCost == null
      ? '<button class="btn ghost" disabled>No se puede recrear: falta alguna caja</button>'
      : `<button class="btn primary" id="recreate">Recrear batalla · ${cost(b.recreateCost)}</button>`;
    $('#recreate')?.addEventListener('click', (e) => run(e.currentTarget, async () => {
      const { id: next, account } = await post(`/api/battles/${encodeURIComponent(id)}/recreate`);
      setUser(account);
      location.hash = `#/battle/${next}`;
    }));
  };

  const layout = (b) => {
    app.innerHTML = `
      <a href="#/battles" class="back">← Todas las batallas</a>
      <div class="page-head">
        <div><h1>${b.cost ? `Batalla de ${euro(b.cost)}` : 'Batalla gratis'}</h1><p id="status"></p><div class="battle-tags">${tags(b)}</div></div>
        <div id="actions" class="toolbar"></div>
      </div>
      <div class="panel invite" id="invite" hidden></div>
      ${boxesStrip(b.boxes)}
      ${b.teams ? `<div class="battle-teams">${TEAMS.map((t) => `<section class="panel" data-team-col="${t}"><b>Equipo ${t + 1}</b><span data-team-total>${euro(0)}</span></section>`).join('<i>vs</i>')}</div>` : ''}
      <div class="battle-cols${b.seats === 5 ? ' five' : ''}${b.seats === 8 ? ' eight' : ''}" style="--n:${b.seats}">${b.seats === 8
    // En el 4 contra 4, cada equipo en su lado, en dos filas de dos
    ? TEAMS.map((t) => `<div class="battle-team">${seatsOf(b, t * 4, 4)}</div>`).join('')
    : seatsOf(b, 0, b.seats)}</div>`;
  };
  // Las columnas de los jugadores, de from en adelante; siguen en orden para que columns() coincida con los asientos
  const seatsOf = (b, from, n) => Array.from({ length: n }, (_, k) => from + k).map((i) => `
        <section class="panel" data-col="${i}">
          <header><b>${playerAt(b, i) ? esc(playerAt(b, i)) : '<span class="muted">Esperando…</span>'}</b><span data-total>${euro(0)}</span></header>
          <div class="reels multi"><div class="reel"></div></div>
          <div class="item-grid small" data-items></div>
        </section>`).join('');
  const columns = () => [...document.querySelectorAll('[data-col]')];
  // Añade las rondas de from a to (sin incluirla); totals lleva la suma de cada jugador
  const addRounds = (b, from, to, totals) => { columns().forEach((col, i) => {
    const won = b.rounds.slice(from, to).map((r) => r[i]);
    totals[i] += totalPrice(won);
    const list = $('[data-items]', col);
    list.insertAdjacentHTML('afterbegin', won.slice(-SHOWN).reverse().map(card).join(''));
    while (list.children.length > SHOWN) list.lastElementChild.remove();
    $('[data-total]', col).textContent = euro(totals[i]);
  });
  document.querySelectorAll('[data-team-total]').forEach((el, t) => { el.textContent = euro(sumOf(totals.filter((_, i) => teamOf(b, i) === t))); });
  };
  const markBox = (id) => document.querySelectorAll('.box-strip [data-box]').forEach((el) => $('img', el).classList.toggle('active', el.dataset.box === id));

  const play = async (b) => {
    playing = true;
    const startedAt = performance.now() - b.elapsed;
    const root = $('.battle-cols');
    const count = b.rounds.length;
    const round = b.roundTime;
    const step = Math.max(1, Math.ceil(MIN_SPIN / round)); // rondas por giro
    const pause = Math.min(PAUSE, step * round * 0.2);
    // Si ya han borrado la caja, la barra gira entre lo que ha salido de ella
    const deleted = ({ id: boxId, image }) => ({ image, odds: [], rare: [], items: b.rounds.filter((_, i) => b.boxes[i].id === boxId).flat() });
    const boxes = new Map(await load(Promise.all(group(b.boxes).map(async (box) => [box.id, { ...await getCase(box.id).catch(() => deleted(box)), token: b.token }]))));
    const inTime = b.elapsed < count * round;
    const totals = b.players.map(() => 0);
    let r = 0;
    while (r < count) {
      // Las rondas que ya han pasado se muestran directamente
      const at = (performance.now() - startedAt) / round;
      const past = at - r > step / 2 ? Math.min(count, Math.max(r + 1, Math.round(at))) : r;
      if (past > r) { addRounds(b, r, past, totals); r = past; continue; }
      const to = count - r < step * 1.5 ? count : r + step; // sin dejar un último giro demasiado corto
      const end = startedAt + to * round;
      markBox(b.boxes[r].id);
      $('#status').textContent = to - r > 1 ? `Rondas ${r + 1} a ${to} de ${count}` : `Ronda ${r + 1} de ${count}`;
      const duration = Math.max(100, Math.min((to - r) * round - pause, end - performance.now() - pause / 2));
      await Promise.all(columns().map((col, i) => {
        // Con varias rondas en un giro, la barra para en la mejor skin de cada jugador
        let best = r;
        for (let k = r + 1; k < to; k++) if ((b.rounds[k][i].price ?? 0) > (b.rounds[best][i].price ?? 0)) best = k;
        return spinReel($('.reel', col), boxes.get(b.boxes[best].id), b.rounds[best][i], duration, i === 0);
      }));
      if (!root.isConnected) return;
      addRounds(b, r, to, totals);
      r = to;
      await sleep(Math.max(0, end - performance.now()));
      if (!root.isConnected) return;
    }
    markBox(null);
    if (count > SHOWN) {
      // No caben todas: al acabar se dejan las más valiosas
      columns().forEach((col, i) => {
        const best = b.rounds.map((x) => x[i]).sort((x, y) => (y.price ?? 0) - (x.price ?? 0)).slice(0, SHOWN);
        $('[data-items]', col).innerHTML = `${best.map(card).join('')}<p class="muted wide center">Las ${SHOWN} más valiosas de ${count}</p>`;
      });
    }
    columns().forEach((col, i) => {
      $('.reels', col).hidden = true;
      col.classList.add(b.winners.includes(i) ? 'winner' : 'loser');
    });
    document.querySelectorAll('[data-team-col]').forEach((el, t) => el.classList.add(teamOf(b, b.winners[0]) === t ? 'winner' : 'loser'));
    const prizes = b.prizes || [sumOf(b.totals)];
    // En las de equipos, parte del premio puede ir en saldo para que sea el 50 % exacto
    const prizeText = (i) => {
      const cash = b.cash?.[i] || 0;
      const skins = Math.round((prizes[i] - cash) * 100) / 100;
      return [(skins || !cash) && `${euro(skins)} en skins`, cash && `${euro(cash)} en saldo`].filter(Boolean).join(' y ');
    };
    $('#status').textContent = b.teams
      ? `Gana el equipo ${teamOf(b, b.winners[0]) + 1}: ${b.winners.map((w, i) => `${b.players[w]} se lleva ${prizeText(i)}`).join('; ')}`
      : `${b.players[b.winners[0]]} gana ${euro(prizes[0])} en skins`;
    if (inTime && user && b.playerIds.includes(user.id)) {
      const mine = b.winners.findIndex((w) => b.playerIds[w] === user.id);
      if (mine >= 0) { revealSound(bestOf(b.rounds.flat()).rarity); toast(`¡Ganas la batalla! ${prizeText(mine)}`, 'good'); } else loseSound();
      setTimeout(() => refreshUser().catch(() => {}), DELIVERY);
    }
  };

  const wait = async (b) => {
    const joined = user && b.playerIds.includes(user.id);
    const creator = joined && b.playerIds[0] === user.id;
    const missing = b.seats - b.players.length;
    $('#status').textContent = `Esperando a ${missing === 1 ? 'un jugador' : `${missing} jugadores`}. Si no se llena en 30 minutos se devuelve lo que ha puesto cada uno.${creator ? ' También puedes llenar los huecos con bots.' : ''}${b.boxes.some((x) => x.level) ? ' Para unirse hay que tener listas las mismas cajas de nivel.' : ''}`;
    $('#actions').innerHTML = joined
      ? `<button class="btn primary" id="link">Invitar con un enlace</button><button class="btn ghost" data-act="leave">${creator ? 'Cancelar batalla' : 'Salir'}</button>`
      : b.teams
        ? TEAMS.filter((t) => b.slots.filter((s) => teamOf(b, s) === t).length < teamSize(b)).map((t) => `<button class="btn primary big" data-act="join" data-team="${t}">Unirse al equipo ${t + 1} · ${cost(b.cost)}</button>`).join('')
        : `<button class="btn primary big" data-act="join">Unirse · ${cost(b.cost)}</button>`;
    const showLink = () => {
      $('#invite').hidden = false;
      $('#invite').innerHTML = `<label class="field">Quien abra este enlace podrá unirse a la batalla<input class="input" readonly value="${esc(b.invite)}"></label>`;
      $('#invite input').addEventListener('focus', (e) => e.target.select());
    };
    if (creator) columns().forEach((col, i) => {
      if (!playerAt(b, i)) $('[data-items]', col).innerHTML = `<button class="btn ghost wide" data-act="bot" data-seat="${i}">Añadir bot</button>`;
    });
    if (linkShown && joined) showLink();
    $('#link')?.addEventListener('click', async () => {
      linkShown = true;
      showLink();
      try { await navigator.clipboard.writeText(b.invite); toast('Enlace copiado', 'good'); } catch { $('#invite input')?.focus(); }
    });
    document.querySelectorAll('[data-act]').forEach((btn) => btn.addEventListener('click', () => run(btn, async () => {
      const { act, team, seat } = btn.dataset;
      const { account } = await post(`/api/battles/${id}/${act}`, { ...(team && { team: Number(team) }), ...(seat && { seat: Number(seat) }) });
      setUser(account);
    })));
    const box = await load(getCase(b.boxes[0].id));
    columns().forEach((col) => idleReels($('.reels', col), box, 1));
    columns().forEach((col) => $('.reels', col).classList.add('multi'));
  };

  // Si la batalla no existe, el directo no llega a conectar: se comprueba antes
  await load(api(`/api/battles/${encodeURIComponent(id)}`));
  live(`battle:${id}`, (b) => {
    if (playing) return;
    layout(b);
    if (b.status !== 'waiting') recreateButton(b);
    if (b.status === 'cancelled') $('#status').textContent = 'Batalla cancelada. Se ha devuelto a cada uno lo que había puesto.';
    else (b.status === 'done' ? play(b) : wait(b)).catch((err) => toast(err.message, 'bad'));
  });
}
