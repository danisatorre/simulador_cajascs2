// Precio de las cajas, calculado a partir del valor real de lo que contienen
const { items, WEARS, wearsOf, createItem, randomFloat, STATTRAK_CHANCE } = require('./catalog');
const { gemOdds } = require('./bluegems');
const { priceOf, exactPrice, pricesUpdatedAt } = require('./prices');

// De media, una caja devuelve este porcentaje de lo que cuesta. Al ser menor que
// 1 para todas, ninguna sirve para ganar dinero abriéndola en bucle.
const CASE_RETURN = 0.9;
const MIN_PRICE = 5; // céntimos
const MIN_COVERAGE = 0.9; // parte de los premios que debe tener precio conocido

// Valor medio de una skin al salir de una caja (€), contando con que puede ser blue gem, y
// probabilidad de que tenga precio
function expectedValue(item) {
  let value = 0, known = 0;
  for (const [stattrak, pSt] of item.stattrak ? [[true, STATTRAK_CHANCE], [false, 1 - STATTRAK_CHANCE]] : [[false, 1]]) {
    for (const { wear, chance } of wearsOf(item)) {
      const { price } = priceOf({ ...item, stattrak, wearShort: wear?.short });
      if (price == null) continue;
      value += pSt * chance * price;
      known += pSt * chance;
    }
  }
  return { value: value * (gemOdds(item)?.average ?? 1), known };
}

// Precio más bajo y más alto con los que puede salir una skin, según desgaste y
// StatTrak™ y sin contar los blue gems; null si no se conoce ninguno
function priceRange(item) {
  const prices = (item.stattrak ? [false, true] : [false])
    .flatMap((stattrak) => wearsOf(item).map(({ wear }) => priceOf({ ...item, stattrak, wearShort: wear?.short }).price))
    .filter((p) => p != null);
  return prices.length ? [Math.min(...prices), Math.max(...prices)] : null;
}

// Si puede salir blue gem, con qué probabilidad y cuánto valdría como mucho (€)
function gemPrize(item) {
  const odds = gemOdds(item);
  const range = odds && priceRange(item);
  return range ? { chance: odds.chance, max: range[1] * odds.most } : null;
}

function quote(box) {
  let value = 0, known = 0;
  for (const tier of box.tiers) {
    for (const item of tier.items) {
      const ev = expectedValue(item);
      value += (tier.chance / tier.items.length) * ev.value;
      known += (tier.chance / tier.items.length) * ev.known;
    }
  }
  if (known < MIN_COVERAGE) return { value, cents: null };
  return { value, cents: Math.max(MIN_PRICE, Math.ceil((value / CASE_RETURN) * 100)) };
}

// Los cálculos se repiten solo cuando cambian los precios
function perPrices(compute) {
  let at, result;
  return () => {
    if (at !== pricesUpdatedAt() || !result) { result = compute(); at = pricesUpdatedAt(); }
    return result;
  };
}

// Se calculan según se piden, porque los administradores crean cajas en cualquier momento.
// Van por objeto y no por id: al editar una caja cambia el objeto, y quien ya estaba
// abriendo la anterior paga lo que valía esa.
const quotes = perPrices(() => new WeakMap());
function quoteOf(box) {
  const known = quotes();
  if (!known.has(box)) known.set(box, quote(box));
  return known.get(box);
}
// Coste en céntimos, o null si faltan precios para calcularlo
const boxCost = (box) => quoteOf(box).cents;
const boxValue = (box) => quoteOf(box).value;

// Todas las variantes con precio de mercado, de más barata a más cara
const variants = perPrices(() => {
  const list = [];
  for (const item of items.values()) {
    for (const stattrak of item.stattrak ? [false, true] : [false]) {
      for (const { wear } of wearsOf(item)) {
        const v = { ...item, stattrak, wear: wear?.name ?? null, wearShort: wear?.short ?? null };
        const p = exactPrice(v);
        if (p && !p.priceEstimated) list.push({ ...v, ...p });
      }
    }
  }
  return list.sort((a, b) => a.price - b.price);
});

// Las que contienen todas las palabras, de más barata a más cara
function searchVariants(q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return variants().filter((v) => {
    const text = `${v.stattrak ? 'stattrak ' : ''}${v.souvenir ? 'souvenir ' : ''}${v.name} ${v.wear || ''} ${v.phase || ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
const findVariant = ({ id, stattrak, wearShort } = {}) => variants()
  .find((v) => v.id === id && v.stattrak === Boolean(stattrak) && v.wearShort === (wearShort ?? null));
// Crea una skin como esa. Nunca es blue gem: se elige por su precio, que es el de una normal.
function makeVariant(variant, source) {
  const item = items.get(variant.id);
  const wear = WEARS.find((w) => w.short === variant.wearShort);
  return createItem(item, {
    stattrak: variant.stattrak,
    float: wear ? randomFloat(Math.max(wear.min, item.minFloat), Math.min(wear.max, item.maxFloat)) : null,
    plain: true,
    source,
  });
}

module.exports = { boxCost, boxValue, searchVariants, findVariant, makeVariant, variants, expectedValue, priceRange, gemPrize, perPrices };
