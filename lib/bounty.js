// Skin buscada: cada día una distinta. El primero que la saca de una caja oficial se lleva el
// bote, que crece cada día que nadie la encuentra.
const { getDb } = require('./db');
const { boxes, items } = require('./catalog');
const { boxCost, priceRange } = require('./shop');
const { refreshPrices } = require('./prices');
const { on, emit } = require('./events');
const { creditLater } = require('./economy');
const { dayKey, dayLeft, pickFor } = require('./calendar');
const { notify, money } = require('./notices');
const { announce } = require('./chat');
const { addPlays } = require('./feed');
const live = require('./live');

const START = 5000; // céntimos
const GROWTH = 2500;
const MAX = 30000;
const MAX_BOX = 400; // céntimos, para que la caja esté al alcance de todos
const WANTED = ['restricted', 'classified'];

const isOfficial = (box) => box?.kind === 'case';

// { _id: 'bounty', day, itemId, boxId, cents, winner: { id, username } | null }, o null sin precios
async function current() {
  const { state } = await getDb();
  const day = dayKey();
  const last = await state.findOne({ _id: 'bounty' });
  if (last?.day === day) return last;
  await refreshPrices();
  const options = [...boxes.values()]
    .filter((b) => isOfficial(b) && boxCost(b) && boxCost(b) <= MAX_BOX)
    .flatMap((b) => b.items.filter((it) => WANTED.includes(it.rarity)).map((it) => ({ itemId: it.id, boxId: b.id })));
  if (!options.length) return null;
  const cents = last && !last.winner ? Math.min(MAX, last.cents + GROWTH) : START;
  const next = { day, ...pickFor(`bounty:${day}`, options), cents, winner: null };
  if (last) await state.updateOne({ _id: 'bounty', day: last.day }, { $set: next });
  else await state.updateOne({ _id: 'bounty' }, { $setOnInsert: next }, { upsert: true });
  return state.findOne({ _id: 'bounty' });
}

on(async ({ type, items: won, userId, username, delay }) => {
  if (type !== 'open') return;
  const bounty = await current();
  if (!bounty || bounty.winner || !won.some((it) => it.id === bounty.itemId && isOfficial(boxes.get(it.caseId)))) return;
  const { state } = await getDb();
  const { matchedCount } = await state.updateOne(
    { _id: 'bounty', day: bounty.day, winner: null },
    { $set: { winner: { id: String(userId), username, at: Date.now() + delay } } },
  );
  if (!matchedCount) return; // se le ha adelantado otro
  const prize = money(bounty.cents);
  const { name } = items.get(bounty.itemId);
  await creditLater(userId, bounty.cents, delay);
  await notify(userId, `🎯 ¡Has encontrado la skin buscada! Te llevas ${prize}`, delay);
  addPlays({ userId, username }, [{ game: 'Skin buscada', amount: bounty.cents / 100, win: true }], delay);
  setTimeout(() => {
    announce(`${username} ha encontrado la skin buscada (${name}) y se lleva ${prize}.`);
    live.publish('world');
  }, delay).unref();
  await emit({ userId, username }, 'bounty', { delay });
});

async function bountyView() {
  const bounty = await current();
  const item = bounty && items.get(bounty.itemId);
  const box = bounty && boxes.get(bounty.boxId);
  if (!item || !box) return null;
  const cost = boxCost(box);
  return {
    item: { ...item, range: priceRange(item) },
    box: { id: box.id, name: box.name, image: box.image, price: cost == null ? null : cost / 100 },
    amount: bounty.cents / 100,
    winner: bounty.winner?.at <= Date.now() ? bounty.winner : null, // aún puede estar girando
    endsIn: dayLeft(),
  };
}

module.exports = { bountyView };
