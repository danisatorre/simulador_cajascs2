// Lo que hace cada jugador, para misiones, logros, clanes, jefe, etc. Los juegos avisan con
// emit y cada función se apunta con on. Si una falla, la partida sigue igual.
//
// Tipos: open { items, cents, paid }, battle { win }, bet { game, cents, win, multiplier, balls, chance },
// contract { item }, sell { count }, hilo, quiz { streak }, gallina { score }, job { rank },
// farm { level }, streak { count }, prestige { count }, album, bounty, boss, tournament, war, sale.
// delay: ms que faltan para que el jugador vea el resultado.
const listeners = [];
const on = (fn) => listeners.push(fn);

async function emit(who, type, data = {}) {
  const event = { delay: 0, ...data, type, userId: who.userId || who._id, username: who.username };
  for (const fn of listeners) {
    try { await fn(event); } catch (err) { console.error(`Error en el evento ${type}:`, err); }
  }
}

module.exports = { on, emit };
