// Precios de mercado en EUR, tomados de la API pública de Skinport. Una sola
// petición trae todos los objetos; Skinport la actualiza cada 5 minutos.
const fs = require('fs');
const path = require('path');
const { WEARS } = require('./catalog');
const { UserError } = require('./errors');

const URL = 'https://api.skinport.com/v1/items?app_id=730&currency=EUR&tradable=0';
const CACHE = path.join(__dirname, '..', 'data', 'prices-cache.json');
const TTL = 5 * 60 * 1000;
const RETRY = 60 * 1000;
const MAX_WAIT_AGE = 10 * 60 * 1000; // con precios más recientes no se hace esperar a nadie
const SAVE_EVERY = 60 * 60 * 1000; // para no desgastar la tarjeta SD

const WEAR_EN = {
  FN: 'Factory New',
  MW: 'Minimal Wear',
  FT: 'Field-Tested',
  WW: 'Well-Worn',
  BS: 'Battle-Scarred',
};
const WEAR_ORDER = WEARS.map((w) => w.short);

let prices = new Map(); // nombre de mercado → { price, priceEstimated }
let updatedAt = null;
let savedAt = 0;
let nextTry = 0;
let pending = null;

// Últimos precios conocidos, para arrancar sin depender de Skinport
try {
  const cache = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  prices = new Map(cache.prices);
  updatedAt = cache.updatedAt;
  savedAt = updatedAt;
  nextTry = updatedAt + TTL;
} catch { /* primera ejecución */ }

// "★ Karambit | Doppler" + ST + FN → "★ StatTrak™ Karambit | Doppler (Factory New)"
function marketKey(name, phase, stattrak, wearShort) {
  let n = name;
  if (stattrak) n = n.startsWith('★ ') ? `★ StatTrak™ ${n.slice(2)}` : `StatTrak™ ${n}`;
  if (wearShort) n += ` (${WEAR_EN[wearShort]})`;
  return `${n}#${phase || ''}`;
}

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
      if (p) next.set(`${it.market_hash_name}#${it.version || ''}`, p);
    }
    if (!next.size) throw new Error('respuesta vacía');
    prices = next;
    updatedAt = Date.now();
    nextTry = updatedAt + TTL;
    if (updatedAt - savedAt >= SAVE_EVERY) {
      savedAt = updatedAt;
      fs.promises.writeFile(CACHE, JSON.stringify({ updatedAt, prices: [...prices] }))
        .catch((err) => console.warn('No se pudo guardar la caché de precios:', err.message));
    }
  } catch (err) {
    // Se siguen usando los últimos precios conocidos
    console.warn('No se pudieron actualizar los precios:', err.message);
  }
}

// Renueva los precios si toca. Solo espera si los que hay son viejos.
async function refreshPrices() {
  if (Date.now() >= nextTry) pending ||= refresh().finally(() => { pending = null; });
  if (pending && !(Date.now() - updatedAt < MAX_WAIT_AGE)) await pending;
}
// Igual, pero falla si no se conoce ningún precio: sin ellos no se puede jugar
async function requirePrices() {
  await refreshPrices();
  if (!prices.size) throw new UserError('Los precios de mercado no están disponibles. Inténtalo en un minuto.', 503);
}

const exactPrice = (it) => prices.get(marketKey(it.name, it.phase, it.stattrak, it.wearShort)) || null;

// Precio actual de un objeto: { price, priceEstimated }. Si nadie vende ese
// desgaste se toma el del más parecido, y si no hay StatTrak, el de la normal.
function priceOf(it) {
  const exact = exactPrice(it);
  if (exact) return exact;
  const at = WEAR_ORDER.indexOf(it.wearShort);
  const wears = at < 0 ? [null] : [...WEAR_ORDER].sort((a, b) => Math.abs(WEAR_ORDER.indexOf(a) - at) - Math.abs(WEAR_ORDER.indexOf(b) - at));
  for (const stattrak of it.stattrak ? [true, false] : [false]) {
    for (const wear of wears) {
      const p = prices.get(marketKey(it.name, it.phase, stattrak, wear));
      if (p) return { price: p.price, priceEstimated: true };
    }
  }
  return { price: null, priceEstimated: false };
}
const withPrice = (it) => ({ ...it, ...priceOf(it) });

module.exports = { refreshPrices, requirePrices, exactPrice, priceOf, withPrice, pricesUpdatedAt: () => updatedAt };
