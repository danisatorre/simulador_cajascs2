// Eventos de toda la web: jefe semanal, skin buscada, torneo y salón de la fama
import { $, app, esc, euro, num, api, post, user, setUser, goLogin, load, live, every, onUser, run, itemCard, showReveal, revealSound, bestOf, longClock, fullName } from './core.js';

const person = (p) => `<a href="#/user/${esc(p.id)}">${esc(p.username)}</a>`;
const table = (rows) => `<div class="ranking">${rows}</div>`;

export function events() {
  app.innerHTML = `
    <div class="page-head"><div><h1>Eventos</h1><p>Los mismos para toda la web, y en directo.</p></div><a class="btn ghost" href="#/hall">Salón de la fama</a></div>
    <p class="empty" id="world-empty">Cargando eventos…</p>
    <div id="world" hidden>
      <section class="panel boss" id="boss"></section>
      <div class="columns">
        <section class="panel" id="bounty"></section>
        <section class="panel" id="tournament"></section>
      </div>
    </div>`;
  let world = null;
  let at = 0;
  const left = (ms) => Math.max(0, ms - (Date.now() - at));

  const draw = () => {
    if (!world) return;
    const { boss, bounty, tournament: t } = world;
    $('#world-empty').hidden = true;
    $('#world').hidden = false;
    const me = boss.damage.findIndex((d) => d.id === user?.id);
    $('#boss').innerHTML = `
      <img src="${esc(boss.agent.image)}" alt="" class="${boss.dead ? 'dead' : ''}">
      <div>
        <small class="muted">Jefe semanal · <span data-left="${boss.endsIn}"></span></small>
        <h2>${esc(boss.agent.name.split(' | ')[0])}</h2>
        <div class="boss-life" role="img" aria-label="Le quedan ${euro(boss.left)} de vida"><i style="width:${(boss.left / boss.hp) * 100}%"></i><b>${boss.dead ? 'Derrotado' : `${num(Math.ceil(boss.left * 100))} / ${num(Math.round(boss.hp * 100))}`}</b></div>
        <p class="muted">${boss.dead ? `Premio de ${euro(boss.reward)} repartido. El próximo llega el lunes, y será más fuerte.` : `Cada céntimo que se gasta en cajas le quita un punto. Si cae antes del lunes, se reparten <b>${euro(boss.reward)}</b> según el daño de cada uno.`}</p>
        ${table(boss.damage.slice(0, 5).map((d, i) => `<div class="${i === me ? 'me' : ''}"><span>${i + 1}</span>${person(d)}<b>${num(Math.round(d.amount * 100))}</b></div>`).join('') || '<p class="muted">Nadie le ha hecho daño todavía.</p>')}
        ${me > 4 ? `<p class="muted">Vas el ${me + 1}.º con ${num(Math.round(boss.damage[me].amount * 100))} de daño.</p>` : ''}
      </div>`;
    $('#bounty').innerHTML = !bounty ? '<h2>Skin buscada</h2><p class="muted">No disponible: faltan precios de mercado.</p>' : `
      <small class="muted">Cambia en <span data-left="${bounty.endsIn}"></span></small>
      <h2>🎯 Skin buscada</h2>
      <div class="bounty">
        ${itemCard(bounty.item, { cls: 'still', owned: false })}
        <div>
          <div class="level-amount">${euro(bounty.amount)}</div>
          <p class="muted">${bounty.winner ? `La ha encontrado ${person(bounty.winner)}. Mañana habrá otra.` : 'Para el primero que la saque de una caja oficial, con cualquier desgaste. Si nadie la encuentra hoy, mañana el premio será mayor.'}</p>
          ${bounty.winner ? '' : `<a class="btn primary" href="#/case/${esc(bounty.box.id)}">Abrir ${esc(bounty.box.name)}${bounty.box.price == null ? '' : ` · ${euro(bounty.box.price)}`}</a>`}
        </div>
      </div>`;
    const entered = t?.players.some((p) => p.id === user?.id);
    $('#tournament').innerHTML = !t ? '<h2>Torneo semanal</h2><p class="muted">No disponible: faltan precios de mercado.</p>' : `
      <small class="muted">Termina en <span data-left="${t.endsIn}"></span></small>
      <h2>🏆 Torneo semanal</h2>
      <div class="level-amount">${euro(t.pot)}</div>
      <p class="muted">Todos abren ${t.openings} ${esc(t.box.name)}. Gana el bote quien saque la skin más cara, y cada uno se queda con las suyas. La entrada son las cajas más ${euro(t.extra)} para el bote. Hacen falta dos jugadores.</p>
      <button class="btn primary" id="enter" ${entered ? 'disabled' : ''}>${entered ? 'Ya has participado' : `Participar · ${euro(t.cost)}`}</button>
      ${table(t.players.slice(0, 10).map((p, i) => `<div class="${p.id === user?.id ? 'me' : ''}"><span>${i + 1}</span>${person(p)}<small title="${esc(fullName(p.item))}">${esc(fullName(p.item))}</small><b>${euro(p.value)}</b></div>`).join('') || '<p class="muted">Nadie ha participado todavía.</p>')}
      ${t.last ? `<p class="muted">Último campeón: ${person(t.last)}, con ${esc(fullName(t.last.item))}. Ganó ${euro(t.last.pot)}.</p>` : ''}`;
    ticking();
  };
  const ticking = () => app.querySelectorAll('[data-left]').forEach((el) => { el.textContent = longClock(left(Number(el.dataset.left))); });

  $('#tournament').addEventListener('click', (e) => {
    const b = e.target.closest('#enter'); if (!b) return;
    if (!user) { goLogin(); return; }
    const { cost, openings, box } = world.tournament;
    if (!confirm(`¿Participar en el torneo por ${euro(cost)}? Se abrirán ${openings} ${box.name} y solo hay un intento.`)) return;
    run(b, async () => {
      const { results, account } = await post('/api/tournament/enter', { cost });
      setUser(account);
      revealSound(bestOf(results).rarity);
      showReveal(results.sort((x, y) => (y.price ?? 0) - (x.price ?? 0)));
    }).then(draw);
  });
  live('world', (data) => { world = data; at = Date.now(); draw(); });
  onUser(draw);
  every(1000, ticking);
}

export async function hall() {
  app.innerHTML = '<p class="empty">Cargando el salón de la fama…</p>';
  const rows = await load(api('/api/hall'));
  app.innerHTML = `
    <div class="page-head"><div><h1>Salón de la fama</h1><p>Las 50 skins más caras que han salido en la web, aunque ya se hayan vendido.</p></div><a class="btn ghost" href="#/events">Ver eventos</a></div>
    <div class="item-grid hall">${rows.map(({ userId, username, at, item }, i) => itemCard(item, {
    i, cls: i < 3 ? `podium p${i + 1}` : '', foot: `<div class="hall-by"><b>${i + 1}</b><a href="#/user/${esc(userId)}">${esc(username)}</a><time>${new Date(at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: '2-digit' })}</time></div>`,
  })).join('') || '<p class="empty wide">Todavía no ha salido ninguna skin de 10 € o más.</p>'}</div>`;
}
