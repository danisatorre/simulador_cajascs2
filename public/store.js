// Tienda: comprar skins concretas
import { $, app, esc, euro, api, post, user, setUser, goLogin, load, run, showError, itemCard, showReveal, fullName } from './core.js';

const KINDS = [['', 'Todo'], ['skin', 'Skins'], ['gold', 'Cuchillos y guantes'], ['souvenir', 'Souvenir'], ['agent', 'Agentes'], ['sticker', 'Pegatinas']];
const TYPING = 250;
const keyOf = (v) => `${v.id}|${v.stattrak}|${v.wearShort}`;
const filters = { q: '', kind: '', sort: 'expensive' }; // se conservan al volver

export async function store() {
  app.innerHTML = `
    <div class="page-head">
      <div><h1>Tienda</h1><p id="store-info">Compra la skin que quieras y la tendrás en tu inventario.</p></div>
      <div class="toolbar">
        <input class="input" id="sq" type="search" placeholder="Buscar: ak-47 redline recién…" value="${esc(filters.q)}" autocomplete="off">
        <select class="select" id="ss" aria-label="Orden">
          <option value="expensive">Más caras</option>
          <option value="cheap">Más baratas</option>
        </select>
      </div>
    </div>
    <div class="chips spaced" id="sk">${KINDS.map(([k, l]) => `<button class="chip ${k === filters.kind ? 'active' : ''}" data-kind="${k}">${l}</button>`).join('')}</div>
    <p class="muted" id="store-count"></p>
    <div class="item-grid" id="store-items"></div>
    <button class="btn ghost wide" id="store-more" hidden>Mostrar más</button>`;
  $('#ss').value = filters.sort;

  let items = [];
  let request = 0;
  const draw = (data) => {
    $('#store-info').textContent = `Precio de mercado más un ${Math.round(data.fee * 100)} % de comisión. Las compradas no valen para contratos de mejora, y las Case Hardened nunca son blue gem: esas solo salen de cajas y contratos.`;
    $('#store-count').textContent = `${data.total.toLocaleString('es-ES')} ${data.total === 1 ? 'resultado' : 'resultados'}`;
    $('#store-items').innerHTML = items.map(({ price, ...v }) => itemCard({ ...v, uid: keyOf(v) }, {
      cls: 'still', owned: true, foot: `<button class="btn primary small" data-buy>Comprar · ${euro(v.cost)}</button>`,
    })).join('') || '<p class="empty wide">No hay nada que coincida.</p>';
    $('#store-more').hidden = items.length >= data.total;
  };
  const fetchItems = async (more = false) => {
    const id = ++request;
    const data = await load(api(`/api/store?${new URLSearchParams({ ...filters, from: more ? items.length : 0 })}`));
    if (id !== request) return; // ya se ha pedido otra cosa
    items = more ? [...items, ...data.items] : data.items;
    draw(data);
  };
  const search = () => fetchItems().catch(showError);

  let typing;
  $('#sq').addEventListener('input', (e) => {
    filters.q = e.target.value;
    clearTimeout(typing);
    typing = setTimeout(() => { if ($('#sq') === e.target) search(); }, TYPING);
  });
  $('#ss').addEventListener('change', (e) => { filters.sort = e.target.value; search(); });
  $('#sk').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    filters.kind = b.dataset.kind;
    document.querySelectorAll('#sk .chip').forEach((c) => c.classList.toggle('active', c === b));
    search();
  });
  $('#store-more').addEventListener('click', (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    fetchItems(true).catch(showError).finally(() => { b.disabled = false; });
  });
  $('#store-items').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-buy]'); if (!btn) return;
    if (!user) { goLogin(); return; }
    const goal = items.find((v) => keyOf(v) === btn.closest('[data-uid]').dataset.uid);
    const name = `${fullName(goal)}${goal.wear ? ` (${goal.wear})` : ''}`;
    if (!confirm(`¿Comprar ${name} por ${euro(goal.cost)}?`)) return;
    run(btn, async () => {
      const { item, account } = await post('/api/store/buy', { id: goal.id, stattrak: goal.stattrak, wearShort: goal.wearShort, cost: goal.cost });
      setUser(account);
      showReveal([item]);
    });
  });
  await fetchItems();
}
