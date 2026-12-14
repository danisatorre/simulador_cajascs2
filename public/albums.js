// Álbumes: completar las colecciones del juego
import { $, app, esc, euro, num, api, post, user, setUser, goLogin, load, toast, run, itemCard } from './core.js';

const bar = (a) => `<div class="level-bar"><i style="width:${(a.have / a.total) * 100}%"></i></div>`;

export async function albums(id) {
  if (!user) { goLogin(); return; }
  app.innerHTML = '<p class="empty">Cargando álbumes…</p>';
  if (id) { await album(id); return; }
  const rows = await load(api('/api/albums'));
  const order = (a) => (a.claimed ? -1 : a.have / a.total);
  rows.sort((a, b) => order(b) - order(a) || a.reward - b.reward);
  app.innerHTML = `
    <div class="page-head"><div><h1>Álbumes</h1><p>Ten a la vez todas las skins de una colección, con cualquier desgaste, y cobra su premio una vez. Cuentan las guardadas en tu colección; las compradas, no.</p></div>
      <div class="stat-card"><div class="v">${rows.filter((a) => a.claimed).length} / ${rows.length}</div><div class="l">Completados</div></div></div>
    <div class="case-grid">${rows.map((a, i) => `
      <a class="case-card ${a.claimed ? 'off' : ''}" href="#/albums/${esc(a.id)}" style="--i:${Math.min(i, 30)}">
        <img src="${esc(a.image)}" alt="" loading="lazy">
        <div class="name">${esc(a.name)}</div>
        ${bar(a)}
        <div class="meta"><span>${num(a.have)} / ${num(a.total)}</span><span>${a.claimed ? 'Cobrado' : euro(a.reward)}</span></div>
      </a>`).join('')}</div>`;
}

async function album(id) {
  const data = await load(api(`/api/albums/${encodeURIComponent(id)}`));
  const label = () => (data.claimed ? 'Premio cobrado' : data.have < data.total ? `Te faltan ${num(data.total - data.have)}` : `Cobrar ${euro(data.reward)}`);
  app.innerHTML = `
    <a class="back" href="#/albums">← Álbumes</a>
    <div class="page-head"><div><h1>${esc(data.name)}</h1><p>${num(data.have)} de ${num(data.total)} skins · premio de ${euro(data.reward)}</p></div>
      <div class="toolbar"><a class="btn ghost" href="#/case/${esc(data.id)}">Abrir la colección</a><button class="btn primary" id="album-claim" ${data.claimed || data.have < data.total ? 'disabled' : ''}>${label()}</button></div></div>
    ${bar(data)}
    <div class="item-grid">${data.items.map((it, i) => itemCard(it, { i, cls: it.have ? '' : 'missing', owned: false })).join('')}</div>`;
  $('#album-claim').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    await run(btn, async () => {
      const { amount, account } = await post(`/api/albums/${encodeURIComponent(id)}/claim`);
      setUser(account);
      data.claimed = true;
      toast(`Álbum completo: +${euro(amount)}`, 'good');
    });
    btn.disabled = data.claimed;
    btn.textContent = label();
  });
}
