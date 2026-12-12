// Precios de mercado en EUR, tomados de la API pública de Skinport. Una sola
// petición trae todos los objetos; Skinport la actualiza cada 5 minutos.
const URL = 'https://api.skinport.com/v1/items?app_id=730&currency=EUR&tradable=0';
const TTL = 5 * 60 * 1000;
const RETRY = 60 * 1000;

const WEAR_EN = {
  FN: 'Factory New',
  MW: 'Minimal Wear',
  FT: 'Field-Tested',
  WW: 'Well-Worn',
  BS: 'Battle-Scarred',
};

let prices = new Map();
let updatedAt = null;
let nextTry = 0;
let pending = null;

// "★ Karambit | Doppler" + ST + FN → "★ StatTrak™ Karambit | Doppler (Factory New)"
function marketName({ name, stattrak, wearShort }) {
  let n = name;
  if (stattrak) n = n.startsWith('★ ') ? `★ StatTrak™ ${n.slice(2)}` : `StatTrak™ ${n}`;
  return wearShort ? `${n} (${WEAR_EN[wearShort]})` : n;
}
const key = (name, phase) => `${name}#${phase || ''}`;

// Precio = anuncio más barato a la venta ahora mismo. Si no hay ninguno, o solo
// quedan anuncios sueltos disparatados, se usa el precio de referencia.
function toPrice({ min_price: min, suggested_price: suggested, quantity }) {
  const outlier = suggested != null && quantity < 5 && min > suggested * 2;
  if (min != null && !outlier) return { price: min, priceEstimated: false };
  return suggested != null ? { price: suggested, priceEstimated: true } : null;
}

async function refresh() {
  nextTry = Date.now() + RETRY;
  try {
    // Skinport exige aceptar brotli
    const res = await fetch(URL, { headers: { 'Accept-Encoding': 'br' }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const next = new Map();
    for (const it of await res.json()) {
      const p = toPrice(it);
      if (p) next.set(key(it.market_hash_name, it.version), p);
    }
    prices = next;
    updatedAt = Date.now();
    nextTry = updatedAt + TTL;
  } catch (err) {
    // Se siguen usando los últimos precios conocidos
    console.warn('No se pudieron actualizar los precios:', err.message);
  }
}

// Añade a cada objeto su precio actual (null si se desconoce)
async function withPrices(items) {
  if (Date.now() >= nextTry) pending ||= refresh().finally(() => { pending = null; });
  if (pending) await pending;
  return items.map((it) => ({
    ...it,
    ...(prices.get(key(marketName(it), it.phase)) || { price: null, priceEstimated: false }),
  }));
}

module.exports = { withPrices, pricesUpdatedAt: () => updatedAt };
