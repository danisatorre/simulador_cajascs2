// Últimas jugadas de todos los usuarios, para el panel de la izquierda. Viven en
// memoria: al reiniciar el servidor empiezan de cero.
const crypto = require('crypto');
const live = require('./live');
const { RARITIES } = require('./catalog');

const SIZE = 40;
const entries = []; // de más nueva a más antigua

live.defineTopic('feed', () => entries);

// De las armas solo salen las de grado restringido (moradas) para arriba, y las blue gem: si
// no, pasarían demasiadas skins sin interés. Pegatinas, agentes y el resto de jugadas, todas.
const SHOWN_FROM = RARITIES.indexOf('restricted');
const worthShowing = ({ item }) => !item || item.type !== 'skin' || item.gem || RARITIES.indexOf(item.rarity) >= SHOWN_FROM;

const brief = ({ name, image, rarity, stattrak, souvenir, wearShort, pattern, price, gem }) => ({ name, image, rarity, stattrak, souvenir, wearShort, pattern, price, gem });

// plays: [{ game, note?, item?, amount?, win? }], con amount en euros (negativo si lo
// pierde). delay: ms que dura la animación, para no adelantar el resultado.
function addPlays({ userId, username }, plays, delay = 0) {
  const shown = plays.filter(worthShowing);
  if (!shown.length) return;
  setTimeout(() => {
    for (const { item, ...play } of shown) {
      entries.unshift({ id: crypto.randomUUID(), userId: String(userId), username, ...play, ...(item && { item: brief(item) }) });
    }
    entries.length = Math.min(entries.length, SIZE);
    live.publish('feed');
  }, delay).unref();
}
const asPlayer = (user) => ({ userId: user._id, username: user.username });

module.exports = { addPlays, asPlayer };
