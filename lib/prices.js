// Precios de mercado en EUR, tomados de la API pública de Skinport. Una sola
// petición trae todos los objetos. Skinport limita las peticiones por IP y, si se
// abusa, bloquea durante un buen rato: hay que pedir poco y respetar su espera.
const fs = require('fs');
const path = require('path');
const { WEARS } = require('./catalog');
const { gemOf } = require('./bluegems');
const { UserError } = require('./errors');

const URL = 'https://api.skinport.com/v1/items?app_id=730&currency=EUR&tradable=0';
const CACHE = path.join(__dirname, '..', 'data', 'prices-cache.json');
// Precios de partida incluidos en el repositorio, por si Skinport no responde en
// una instalación nueva. Se renuevan con: npm run update-seed
const SEED = path.join(__dirname, '..', 'data', 'prices-seed.json');
const TTL = 24 * 60 * 60 * 1000; // una descarga al día
const MIN_RETRY = 2 * 60 * 1000;
const MAX_RETRY = 60 * 60 * 1000;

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
let nextTry = 0;
let failures = 0;
let pending = null;

// Se arranca con los precios más recientes que haya en disco
for (const file of [SEED, CACHE]) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const valid = typeof saved.prices[0]?.[1] === 'number'; // las primeras versiones usaban otro formato
    if (valid && saved.updatedAt > updatedAt) {
      prices = new Map(saved.prices.map(([key, price, estimated]) => [key, { price, priceEstimated: Boolean(estimated) }]));
      updatedAt = saved.updatedAt;
      nextTry = updatedAt + TTL;
    }
  } catch { /* no existe todavía */ }
}

// "★ Karambit | Doppler" + ST + FN → "★ StatTrak™ Karambit | Doppler (Factory New)"
function marketKey({ name, phase, souvenir }, stattrak, wearShort) {
  let n = souvenir ? `Souvenir ${name}` : name;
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

// Cuánto esperar tras un fallo: lo que pida Skinport o, si no dice nada, cada vez más
function retryDelay(res) {
  const asked = Number(res?.headers.get('retry-after')) * 1000;
  return Math.max(asked || 0, Math.min(MAX_RETRY, MIN_RETRY * 2 ** (failures - 1)));
}

async function refresh() {
  let res;
  try {
    // Skinport exige aceptar brotli
    res = await fetch(URL, { headers: { 'Accept-Encoding': 'br' }, signal: AbortSignal.timeout(10000) });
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
    failures = 0;
    // Al guardarlos, reiniciar el servidor no provoca otra descarga
    fs.promises.writeFile(CACHE, JSON.stringify({ updatedAt, prices: [...prices].map(([key, p]) => [key, p.price, +p.priceEstimated]) }))
      .catch((err) => console.warn('No se pudo guardar la caché de precios:', err.message));
  } catch (err) {
    // Se siguen usando los últimos precios conocidos
    failures++;
    const delay = retryDelay(res);
    nextTry = Date.now() + delay;
    console.warn(`No se pudieron actualizar los precios (${err.message}). Nuevo intento en ${Math.round(delay / 60000)} min.`);
  }
}

// Renueva los precios si toca. Solo hace esperar si no hay ninguno.
async function refreshPrices() {
  if (Date.now() >= nextTry) pending ||= refresh().finally(() => { pending = null; });
  if (pending && !prices.size) await pending;
}
// Igual, pero falla si no se conoce ningún precio: sin ellos no se puede jugar
async function requirePrices() {
  await refreshPrices();
  if (!prices.size) throw new UserError('Los precios de mercado no están disponibles. Inténtalo en un minuto.', 503);
}

const exactPrice = (it) => prices.get(marketKey(it, it.stattrak, it.wearShort)) || null;

// Precio sin contar el patrón. Si nadie vende ese desgaste se toma el del más
// parecido, y si no hay StatTrak, el de la normal.
function basePrice(it) {
  const exact = exactPrice(it);
  if (exact) return exact;
  const at = WEAR_ORDER.indexOf(it.wearShort);
  const wears = at < 0 ? [null] : [...WEAR_ORDER].sort((a, b) => Math.abs(WEAR_ORDER.indexOf(a) - at) - Math.abs(WEAR_ORDER.indexOf(b) - at));
  for (const stattrak of it.stattrak ? [true, false] : [false]) {
    for (const wear of wears) {
      const p = prices.get(marketKey(it, stattrak, wear));
      if (p) return { price: p.price, priceEstimated: true };
    }
  }
  return { price: null, priceEstimated: false };
}
// Precio actual de un objeto: { price, priceEstimated } y, si su patrón es un blue gem,
// { gem }. Skinport no distingue patrones, así que el de esos es una estimación.
function priceOf(it) {
  const base = basePrice(it);
  const gem = gemOf(it);
  if (!gem || base.price == null) return base;
  return { price: Math.round(base.price * gem.times * 100) / 100, priceEstimated: true, gem };
}
const withPrice = (it) => ({ ...it, ...priceOf(it) });

module.exports = { refreshPrices, requirePrices, exactPrice, priceOf, withPrice, pricesUpdatedAt: () => updatedAt };
