// Logros: insignias para el perfil. No dan saldo. Cuentan desde que existen, no lo de antes.
const { getDb } = require('./db');
const { on } = require('./events');
const { notify } = require('./notices');

// test recibe los contadores del jugador (user.counters)
const LIST = [
  { id: 'box1', icon: '📦', name: 'Primera caja', text: 'Abre una caja de pago', test: (c) => c.opened >= 1 },
  { id: 'box100', icon: '🗃️', name: 'Coleccionista de cajas', text: 'Abre 100 cajas de pago', test: (c) => c.opened >= 100 },
  { id: 'box1000', icon: '🏭', name: 'Almacén', text: 'Abre 1.000 cajas de pago', test: (c) => c.opened >= 1000 },
  { id: 'covert', icon: '🔴', name: 'La roja', text: 'Saca una skin encubierta', test: (c) => c.coverts >= 1 },
  { id: 'gold', icon: '🔪', name: 'Dorado', text: 'Saca un cuchillo o unos guantes', test: (c) => c.golds >= 1 },
  { id: 'gem', icon: '💎', name: 'Primer blue gem', text: 'Saca un blue gem', test: (c) => c.gems >= 1 },
  { id: 'rich', icon: '💰', name: 'Cuatro cifras', text: 'Saca una skin de 1.000 € o más', test: (c) => c.bestPrice >= 1000 },
  { id: 'battle1', icon: '⚔️', name: 'Primera victoria', text: 'Gana una batalla', test: (c) => c.wins >= 1 },
  { id: 'battle50', icon: '🛡️', name: 'Veterano', text: 'Gana 50 batallas', test: (c) => c.wins >= 50 },
  { id: 'losses', icon: '💀', name: 'Gafado', text: 'Pierde 10 batallas seguidas', test: (c) => c.lossStreak >= 10 },
  { id: 'crash10', icon: '📈', name: 'Nervios de acero', text: 'Retírate con ×10 o más en crash', test: (c) => c.crash >= 10 },
  { id: 'crash100', icon: '🚀', name: 'A la luna', text: 'Retírate con ×100 o más en crash', test: (c) => c.crash >= 100 },
  { id: 'plinko', icon: '🔻', name: 'Al borde', text: 'Cae en una casilla de ×100 o más en plinko', test: (c) => c.plinko >= 100 },
  { id: 'upgrade', icon: '⬆️', name: 'Milagro', text: 'Gana en el upgrader con un 5 % o menos', test: (c) => c.longShot >= 20 },
  { id: 'contract10', icon: '📝', name: 'Notario', text: 'Completa 10 contratos', test: (c) => c.contracts >= 10 },
  { id: 'hilo15', icon: '🃏', name: 'Tasador', text: 'Racha de 15 en ¿Más cara o más barata?', test: (c) => c.hilo >= 15 },
  { id: 'quiz15', icon: '🧠', name: 'Experto', text: 'Racha de 15 en el quiz', test: (c) => c.quiz >= 15 },
  { id: 'gallina30', icon: '🐔', name: 'Gallina de acero', text: 'Supera 30 obstáculos en La gallina', test: (c) => c.gallina >= 30 },
  { id: 'streak30', icon: '🔥', name: 'Un mes seguido', text: 'Racha de 30 días', test: (c) => c.streak >= 30 },
  { id: 'casino', icon: '🎰', name: 'Dueño de casino', text: 'Llega al último trabajo', test: (c) => c.jobRank >= 5 },
  { id: 'farm5', icon: '⛏️', name: 'Magnate cripto', text: 'Lleva la granja al nivel 5', test: (c) => c.farm >= 5 },
  { id: 'album', icon: '📚', name: 'Álbum completo', text: 'Completa una colección', test: (c) => c.albums >= 1 },
  { id: 'bounty', icon: '🎯', name: 'Cazarrecompensas', text: 'Encuentra la skin buscada', test: (c) => c.bounties >= 1 },
  { id: 'boss', icon: '👹', name: 'Matajefes', text: 'Ayuda a derrotar a un jefe', test: (c) => c.bosses >= 1 },
  { id: 'tournament', icon: '🏆', name: 'Campeón', text: 'Gana un torneo semanal', test: (c) => c.tournaments >= 1 },
  { id: 'war', icon: '🚩', name: 'Guerra ganada', text: 'Gana una guerra de clanes', test: (c) => c.wars >= 1 },
  { id: 'sale', icon: '🤝', name: 'Vendedor', text: 'Vende una skin en el mercado', test: (c) => c.sales >= 1 },
  { id: 'prestige', icon: '⭐', name: 'Prestigio', text: 'Reinicia tu nivel por primera vez', test: (c) => c.prestige >= 1 },
];

// Tipo de evento → contador que sube en uno
const TIMES = { boss: 'bosses', tournament: 'tournaments', war: 'wars', sale: 'sales', bounty: 'bounties', album: 'albums', contract: 'contracts' };
// Tipo de evento → contador que guarda el máximo, y de qué dato
const RECORDS = {
  hilo: ['hilo', 'streak'], quiz: ['quiz', 'streak'], gallina: ['gallina', 'score'], streak: ['streak', 'count'],
  job: ['jobRank', 'rank'], farm: ['farm', 'level'], prestige: ['prestige', 'count'],
};

function changes(e) {
  const inc = {}, max = {}, set = {};
  if (Object.hasOwn(TIMES, e.type)) inc[TIMES[e.type]] = 1;
  if (Object.hasOwn(RECORDS, e.type)) max[RECORDS[e.type][0]] = e[RECORDS[e.type][1]];
  const won = e.type === 'open' ? e.items : e.type === 'contract' ? [e.item] : [];
  if (won.length) {
    const count = (test) => won.filter(test).length;
    if (e.paid) inc.opened = won.length;
    inc.coverts = count((it) => it.rarity === 'covert' && it.type === 'skin');
    inc.golds = count((it) => it.rarity === 'gold');
    inc.gems = count((it) => it.gem);
    max.bestPrice = Math.max(...won.map((it) => it.price ?? 0));
  }
  if (e.type === 'battle') {
    if (e.win) { inc.wins = 1; set.lossStreak = 0; } else inc.lossStreak = 1;
  }
  if (e.type === 'bet') {
    if (e.game === 'crash' && e.win) max.crash = e.multiplier;
    if (e.game === 'upgrader' && e.win) max.longShot = 1 / e.chance;
    if (e.game === 'plinko') max.plinko = e.multiplier;
  }
  const update = {};
  for (const [op, values] of Object.entries({ $inc: inc, $max: max, $set: set })) {
    const used = Object.entries(values).filter(([, n]) => n || op === '$set');
    if (used.length) update[op] = Object.fromEntries(used.map(([k, n]) => [`counters.${k}`, n]));
  }
  return update;
}

on(async (e) => {
  const update = changes(e);
  if (!Object.keys(update).length) return;
  const { users } = await getDb();
  const user = await users.findOneAndUpdate({ _id: e.userId }, update, { returnDocument: 'after', projection: { counters: 1, achievements: 1 } });
  if (!user) return;
  for (const a of LIST) {
    if (user.achievements?.[a.id] || !a.test(user.counters)) continue;
    const field = `achievements.${a.id}`;
    const { matchedCount } = await users.updateOne({ _id: e.userId, [field]: { $exists: false } }, { $set: { [field]: Date.now() + e.delay } });
    if (matchedCount) await notify(e.userId, `${a.icon} Logro conseguido: ${a.name}`, e.delay);
  }
});

// at: cuándo lo consiguió, o null
const achievementsOf = ({ achievements = {} }) => LIST.map(({ id, icon, name, text }) => ({
  id, icon, name, text, at: achievements[id] <= Date.now() ? achievements[id] : null,
}));

module.exports = { achievementsOf };
