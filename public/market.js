// Mercado entre jugadores
import { $, app, esc, euro, percent, num, api, post, user, setUser, goLogin, load, run, showError, itemCard, itemPicker, showReveal, fullName, toast } from './core.js';

const KINDS = [['', 'Todo'], ['skin', 'Skins'], ['gold', 'Cuchillos y guantes'], ['gem', 'Blue gems'], ['souvenir', 'Souvenir'], ['agent', 'Agentes'], ['sticker', 'Pegatinas']];
const TYPING = 250;
const filters = { q: '', kind: '', sort: 'new', mine: '' }; // se conservan al volver
const price = (text) => Number(text.trim().replace(',', '.'));

export async function market(tab) {
  if (tab === 'sell') { await sell(); return; }
  filters.mine = tab === 'mine' ? '1' : '';
  if (filters.mine && !user) { goLogin(); return; }
  app.innerHTML = `
    <div class="page-head">
      <div><h1>Mercado</h1><p id="market-info">Skins que venden otros jugadores.</p></div>
      <div class="toolbar">
        <input class="input" id="mq" type="search" placeholder="Buscar skin o vendedor…" value="${esc(filters.q)}" autocomplete="off">
        <select class="select" id="ms" aria-label="Orden">
          <option value="new">Más recientes</option>
          <option value="deal">Mejores ofertas</option>
          <option value="cheap">Más baratas</option>
          <option value="expensive">Más caras</option>
        </select>
        <a class="btn primary" href="#/market/sell">Vender una skin</a>
      </div>
    </div>
    <div class="chips spaced"><a class="chip ${filters.mine ? '' : 'active'}" href="#/market">En venta</a><a class="chip ${filters.mine ? 'active' : ''}" href="#/market/mine">Mis anuncios</a></div>
    <div class="chips spaced" id="mk">${KINDS.map(([k, l]) => `<button class="chip ${k === filters.kind ? 'active' : ''}" data-kind="${k}">${l}</button>`).join('')}</div>
    <div class="item-grid" id="market-items"></div>
    <button class="btn ghost wide" id="market-more" hidden>Mostrar más</button>`;
  $('#ms').value = filters.sort;

  let items = [];
  let request = 0;
  const card = (it) => {
    const diff = it.market ? it.cost / it.market - 1 : null;
    const own = it.sellerId === user?.id;
    return itemCard(it, {
      cls: 'still',
      owned: true,
      foot: `
        <div class="market-by"><a href="#/user/${esc(it.sellerId)}">${esc(it.seller)}</a>${diff == null ? '' : `<span class="${diff <= 0 ? 'good' : 'muted'}" title="Comparado con su precio de mercado, ${euro(it.market)}">${diff > 0 ? '+' : ''}${percent(diff)}</span>`}</div>
        <button class="btn ${own ? 'ghost' : 'primary'} small" data-${own ? 'cancel' : 'buy'}="${esc(it.listing)}">${own ? 'Retirar' : 'Comprar'} · ${euro(it.cost)}</button>`,
    });
  };
  const draw = (data) => {
    $('#market-info').textContent = `Cada jugador pone su precio y la web se queda el ${Math.round(data.fee * 100)} % de la venta. Desde el nivel ${data.level}. ${num(data.total)} ${data.total === 1 ? 'anuncio' : 'anuncios'}.`;
    $('#market-items').innerHTML = items.map(card).join('')
      || `<p class="empty wide">${filters.mine ? 'No tienes nada a la venta.' : 'No hay nada a la venta que coincida.'} <a href="#/market/sell">Vende una skin →</a></p>`;
    $('#market-more').hidden = items.length >= data.total;
  };
  const fetchItems = async (more = false) => {
    const id = ++request;
    const data = await load(api(`/api/market?${new URLSearchParams({ ...filters, from: more ? items.length : 0 })}`));
    if (id !== request) return; // ya se ha pedido otra cosa
    items = more ? [...items, ...data.items] : data.items;
    draw(data);
  };
  const search = () => fetchItems().catch(showError);

  let typing;
  $('#mq').addEventListener('input', (e) => {
    filters.q = e.target.value;
    clearTimeout(typing);
    typing = setTimeout(() => { if ($('#mq') === e.target) search(); }, TYPING);
  });
  $('#ms').addEventListener('change', (e) => { filters.sort = e.target.value; search(); });
  $('#mk').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    filters.kind = b.dataset.kind;
    document.querySelectorAll('#mk .chip').forEach((c) => c.classList.toggle('active', c === b));
    search();
  });
  $('#market-more').addEventListener('click', (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    fetchItems(true).catch(showError).finally(() => { b.disabled = false; });
  });
  $('#market-items').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-buy], [data-cancel]'); if (!btn) return;
    if (!user) { goLogin(); return; }
    const id = btn.dataset.buy || btn.dataset.cancel;
    const it = items.find((x) => x.listing === id);
    if (btn.dataset.buy && !confirm(`¿Comprar ${fullName(it)}${it.wear ? ` (${it.wear})` : ''} a ${it.seller} por ${euro(it.cost)}?`)) return;
    run(btn, async () => {
      try {
        const { item, account } = await post(`/api/market/${btn.dataset.buy ? 'buy' : 'cancel'}`, { id, cost: it.cost });
        setUser(account);
        if (item) showReveal([item]);
        else toast('Ha vuelto a tu inventario', 'good');
      } finally { if ($('#market-items')) search(); } // si falla, es que el anuncio ha cambiado
    });
  });
  await fetchItems();
}

async function sell() {
  if (!user) { goLogin(); return; }
  app.innerHTML = '<p class="empty">Cargando…</p>';
  const { fee, lowest, highest, level, max } = await load(api('/api/market?mine=1'));
  app.innerHTML = `
    <a class="back" href="#/market">← Mercado</a>
    <div class="page-head"><div><h1>Vender una skin</h1><p>Desde el nivel ${level}, hasta ${max} anuncios a la vez. Mientras esté a la venta no podrás usarla, pero puedes retirarla cuando quieras.</p></div></div>
    <div class="columns">
      <section id="mine"></section>
      <form class="panel form sticky" id="sell-form">
        <h2 id="sell-name">Elige una skin</h2>
        <label>Precio en euros<input class="input" id="sell-price" inputmode="decimal" autocomplete="off" disabled></label>
        <p class="muted" id="sell-info"></p>
        <button class="btn primary" id="sell-go">Poner a la venta</button>
      </form>
    </div>`;
  let item = null;
  const input = $('#sell-price');
  const draw = () => {
    const value = price(input.value);
    // Los mismos límites que en lib/market.js
    const cents = item ? Math.round(item.price * 100) : 0;
    const low = Math.max(1, Math.ceil(cents * lowest)) / 100;
    const high = Math.max(1, Math.floor(cents * highest)) / 100;
    const valid = item && value >= low && value <= high;
    $('#sell-go').disabled = !valid;
    $('#sell-info').textContent = !item ? 'Elige una skin de tu inventario y ponle precio.'
      : !valid ? `Puedes pedir entre ${euro(low)} y ${euro(high)}. Su precio de mercado es ${euro(item.price)}.`
        : `Recibirás ${euro(Math.floor(Math.round(value * 100) * (1 - fee) + 1e-6) / 100)}. Si se la vendes ahora a la web, ${euro(item.price)}.`;
  };
  const picker = await itemPicker($('#mine'), {
    max: 1,
    onChange: ([chosen = null]) => {
      if (chosen !== item) {
        item = chosen;
        input.value = item ? (Math.floor(Math.round(item.price * 100) * 1.1) / 100).toFixed(2).replace('.', ',') : '';
      }
      input.disabled = !item;
      $('#sell-name').textContent = item ? `${fullName(item)}${item.wear ? ` (${item.wear})` : ''}` : 'Elige una skin';
      draw();
    },
  });
  input.addEventListener('input', draw);
  $('#sell-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await run($('#sell-go'), async () => {
      const { account } = await post('/api/market/sell', { uid: item.uid, price: price(input.value) });
      setUser(account);
      toast('Puesta a la venta', 'good');
      await picker.reload();
    });
    if ($('#sell-go')) draw();
  });
}
