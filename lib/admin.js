// Administración: dar el rol de administrador, bloquear cuentas y crear, editar o borrar cajas personalizadas.
// Todas las rutas exigen una cuenta con role: 'admin'.
const crypto = require('crypto');
const express = require('express');
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const { requireUser, requireAdmin } = require('./auth');
const { UserError } = require('./errors');
const { RARITIES, items, boxes, buildCustomBox, addCustomBox, removeCustomBox } = require('./catalog');
const { refreshPrices, requirePrices } = require('./prices');
const { boxCost, priceRange } = require('./shop');
const { withLock, euros } = require('./economy');
const { levelOf } = require('./levels');
const { cancelBattlesWith } = require('./games/battles');
const ai = require('./ai');
const { createCaseImage, knownImage } = require('./caseart');
const mail = require('./mail');

const MAX_SHOWN = 60; // resultados de cada búsqueda
const MAX_ITEMS = 200; // skins por caja

const admin = express.Router();
admin.use(requireUser, requireAdmin);
const route = (fn) => async (req, res, next) => {
  try { res.json(await fn(req)); } catch (err) { next(err); }
};
const search = (req) => (typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase().slice(0, 254) : '');

/* ---------- Aviso a todos los que están en la web ---------- */
admin.use('/broadcast', require('./broadcast').admin);

/* ---------- Sugerencias de los usuarios ---------- */
admin.use('/suggestions', require('./suggestions').admin);

/* ---------- Usuarios ---------- */
// Por nombre, o por el correo completo. El correo no se devuelve: es privado.
admin.get('/users', route(async (req) => {
  const q = search(req);
  const { users } = await getDb();
  const filter = q.includes('@') ? { email: q } : { usernameLower: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') } };
  const found = await users.find(filter).sort({ role: 1, usernameLower: 1, _id: 1 }).limit(MAX_SHOWN).toArray();
  return found.map((u) => ({
    id: String(u._id), username: u.username, avatar: u.avatar || null, role: u.role, level: levelOf(u.xp), createdAt: u.createdAt,
    blocked: Boolean(u.blocked),
  }));
}));

async function findUser(id) {
  const { users } = await getDb();
  const user = /^[0-9a-f]{24}$/.test(id) && await users.findOne({ _id: new ObjectId(id) });
  if (!user) throw new UserError('Ese usuario no existe', 404);
  return user;
}

// Al nuevo administrador le llega un correo
admin.post('/users/:id/admin', route(async (req) => {
  const user = await findUser(req.params.id);
  if (user.blocked) throw new UserError('Desbloquea antes esa cuenta');
  const { users } = await getDb();
  const { modifiedCount } = await users.updateOne({ _id: user._id, role: { $ne: 'admin' } }, { $set: { role: 'admin' } });
  if (modifiedCount) mail.madeAdmin(user);
  return { ok: true };
}));

// Bloquea o desbloquea una cuenta. Bloqueada no puede entrar: se cierran sus sesiones y se
// retiran sus anuncios del mercado. Al bloquearla le llega un correo con el motivo.
// Body: { blocked, reason }
const MAX_REASON = 500;
admin.post('/users/:id/block', route(async (req) => {
  const user = await findUser(req.params.id);
  const block = req.body?.blocked === true;
  const { users, sessions, market, items } = await getDb();
  if (!block) {
    await users.updateOne({ _id: user._id }, { $unset: { blocked: '' } });
    return { ok: true };
  }
  if (user._id.equals(req.user._id)) throw new UserError('No puedes bloquear tu propia cuenta');
  if (user.role === 'admin') throw new UserError('No se puede bloquear a un administrador');
  if (user.blocked) return { ok: true };
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.replace(/\s+/g, ' ').trim().slice(0, MAX_REASON) : '';
  await users.updateOne({ _id: user._id }, { $set: { blocked: { at: new Date(), by: req.user._id, reason } }, $unset: { mailQueue: '' } });
  await sessions.deleteMany({ userId: user._id });
  await withLock(`user:${user._id}`, async () => {
    await market.deleteMany({ sellerId: user._id });
    await items.updateMany({ userId: user._id, hold: 'market' }, { $unset: { hold: '' } });
  });
  mail.accountBlocked(user, reason);
  return { ok: true };
}));

/* ---------- Cajas personalizadas ---------- */
// Skins que se pueden meter en una caja. Query: q, rarity
admin.get('/items', route(async (req) => {
  await refreshPrices();
  const words = search(req).split(/\s+/);
  const { rarity } = req.query;
  const found = [...items.values()].filter((it) => it.type === 'skin' && (!rarity || it.rarity === rarity)
    && words.every((w) => `${it.souvenir ? 'souvenir ' : ''}${it.name} ${it.phase || ''}`.toLowerCase().includes(w)));
  return { total: found.length, items: found.slice(0, MAX_SHOWN).map((it) => ({ ...it, range: priceRange(it) })) };
}));

// id: la caja que se está editando, que puede conservar su nombre
async function readCase({ name: rawName, items: ids, odds: rawOdds, image: imageId } = {}, id = null) {
  const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 3 || name.length > 40) throw new UserError('El nombre debe tener entre 3 y 40 caracteres');
  if ([...boxes.values()].some((b) => b.id !== id && b.name.toLowerCase() === name.toLowerCase())) throw new UserError('Ya hay una caja con ese nombre');

  if (!Array.isArray(ids) || !ids.length) throw new UserError('Elige al menos una skin');
  if (ids.length > MAX_ITEMS) throw new UserError(`En una caja caben como máximo ${MAX_ITEMS} skins`);
  const chosen = [...new Set(ids)].map((id) => items.get(id));
  if (chosen.some((it) => it?.type !== 'skin')) throw new UserError('Alguna de las skins no existe');
  if (chosen.every((it) => it.rarity === 'gold')) throw new UserError('Añade alguna skin que no sea un cuchillo o unos guantes');

  // Peso de cada grado; al sortear se ajustan para que sumen el 100 %
  const odds = {};
  for (const { rarity } of chosen) {
    const weight = rawOdds?.[rarity];
    if (typeof weight !== 'number' || !(weight > 0 && weight <= 100)) throw new UserError('Cada grado necesita una probabilidad mayor que 0 y de 100 como máximo');
    odds[rarity] = weight;
  }

  // La imagen es la de otra caja, la de una skin o una hecha por la IA; nunca una dirección externa
  const image = typeof imageId === 'string' && ((boxes.get(imageId) || items.get(imageId))?.image || await knownImage(imageId));
  if (!image) throw new UserError('Elige una imagen para la caja');
  return { name, items: chosen.map((it) => it.id), odds, image };
}

// Monta la caja sin ponerla todavía a la venta
function prepare(doc) {
  const box = buildCustomBox(doc);
  const cents = boxCost(box);
  if (cents == null) throw new UserError('Faltan precios de mercado de esas skins. Cambia alguna.');
  return { box, result: { id: box.id, name: box.name, price: euros(cents) } };
}
async function findCase(id) {
  const { cases } = await getDb();
  const doc = await cases.findOne({ _id: id });
  if (!doc) throw new UserError('Esa caja personalizada no existe', 404);
  return doc;
}

// Lo que se eligió al crearla, para editarla: los pesos, sin ajustar al 100 %
admin.get('/cases/:id', route(async (req) => {
  await refreshPrices();
  const { _id, name, image, odds, items: ids } = await findCase(req.params.id);
  return {
    id: _id, name, image, odds,
    items: ids.map((id) => items.get(id)).filter(Boolean).map((it) => ({ ...it, range: priceRange(it) })),
  };
}));

admin.post('/cases', route((req) => withLock('cases', async () => {
  await requirePrices();
  const doc = { _id: `custom-${crypto.randomBytes(6).toString('hex')}`, ...await readCase(req.body), createdBy: req.user._id, createdAt: new Date() };
  const { box, result } = prepare(doc);
  const { cases } = await getDb();
  await cases.insertOne(doc);
  addCustomBox(box);
  return result;
})));

// Si cambia lo que puede salir, cambia el precio: las batallas sin empezar que la usan se
// pagaron con el anterior, así que se cancelan y se devuelve el dinero.
const contentOf = ({ items: ids, odds }) => JSON.stringify([[...ids].sort(), Object.entries(odds).sort()]);
admin.put('/cases/:id', route((req) => withLock('cases', async () => {
  await requirePrices();
  const old = await findCase(req.params.id);
  const changes = await readCase(req.body, old._id);
  const doc = { ...old, ...changes };
  const { box, result } = prepare(doc);
  const { cases } = await getDb();
  await cases.updateOne({ _id: old._id }, { $set: { ...changes, updatedBy: req.user._id, updatedAt: new Date() } });
  if (contentOf(old) === contentOf(doc)) addCustomBox(box);
  else {
    removeCustomBox(box.id); // mientras se cancelan, nadie puede unirse a una
    try { await cancelBattlesWith(box.id); } finally { addCustomBox(box); }
  }
  return result;
})));

/* ---------- Caja hecha por la IA ---------- */
// La IA elige tema, nombre, skins y probabilidades entre unas cuantas skins de cada grado
// (todas no caben). Con instrucciones, antes elige con qué filtrar el catálogo para que estén
// las que pide. No se guarda: rellena el formulario para revisarla.
const AI_SAMPLE = { gold: 30 }; // skins de cada grado que se le enseñan sin instrucciones
const AI_SAMPLE_DEFAULT = 35;
const AI_SHOWN = 240; // skins que se le enseñan como mucho
const AI_FEW = 40; // si el filtro deja menos, se añaden otras al azar por si le hacen falta
const AI_MIN = 6;
const AI_MAX = 24;
const MAX_INSTRUCTIONS = 600;
const IDEAS = ['un color', 'un elemento de la naturaleza', 'una época de la historia', 'un animal', 'un lugar del mundo', 'un estado de ánimo',
  'una película o género de cine', 'la comida', 'el espacio', 'el mar', 'el fuego', 'el hielo', 'la noche', 'el lujo', 'lo militar', 'lo retro'];
const shuffle = (list) => {
  for (let i = list.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
};
const money = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const instructionsOf = (body) => (typeof body?.instructions === 'string' ? body.instructions.replace(/\s+/g, ' ').trim().slice(0, MAX_INSTRUCTIONS) : '');
const byRank = (a, b) => RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity);
const nameOf = (it) => `${it.name}${it.phase ? ` (${it.phase})` : ''}`;

// Qué skins del catálogo encajan con las instrucciones, según los filtros que elige la IA
async function filterFor(instructions, pool) {
  const system = `Conviertes lo que pide un administrador para una caja de un simulador de Counter-Strike 2 en filtros para buscar
skins en el catálogo. Los nombres están en inglés, como en el juego: "AK-47 | Redline", "★ Karambit | Doppler", "AWP | Dragon Lore".
Responde solo con JSON:
{"words": [palabras o trozos de nombre, en inglés, de los que la skin debe tener al menos uno; vacío si no importa el nombre],
 "rarities": [grados que puede tener; vacío si da igual], "minPrice": euros o null, "maxPrice": euros o null}
Grados: ${RARITIES.join(', ')} (gold son cuchillos y guantes). Pon en "words" armas, nombres de skins, colores o temas en inglés
("Dragon", "Neon", "Blue", "Fade"...) solo si los pide; si solo habla de un tema vago, deja "words" vacío.`;
  const f = await ai.generateJson({ system, turns: [{ role: 'user', text: instructions }], temperature: 0.2 });
  const words = (Array.isArray(f.words) ? f.words : []).filter((w) => typeof w === 'string' && w.trim()).map((w) => w.trim().toLowerCase()).slice(0, 30);
  const rarities = (Array.isArray(f.rarities) ? f.rarities : []).filter((r) => RARITIES.includes(r));
  const min = Number(f.minPrice) > 0 ? Number(f.minPrice) : 0;
  const max = Number(f.maxPrice) > 0 ? Number(f.maxPrice) : Infinity;
  const fits = (it) => {
    const [low, high] = priceRange(it);
    return (!words.length || words.some((w) => nameOf(it).toLowerCase().includes(w)))
      && (!rarities.length || rarities.includes(it.rarity)) && high >= min && low <= max;
  };
  return pool.filter(fits);
}

admin.post('/cases/ai', route(async (req) => {
  if (!ai.enabled()) throw new UserError('La IA no está configurada: falta GEMINI_API_KEY en el .env', 503);
  await requirePrices();
  const instructions = instructionsOf(req.body);
  const pool = [...items.values()].filter((it) => it.type === 'skin' && !it.souvenir && priceRange(it));
  let sample;
  if (instructions) {
    const matching = shuffle(await filterFor(instructions, pool)).slice(0, AI_SHOWN);
    const others = matching.length < AI_FEW ? shuffle(pool.filter((it) => !matching.includes(it))).slice(0, AI_SHOWN / 2) : [];
    sample = [...matching, ...others].sort(byRank);
  } else {
    const byRarity = {};
    for (const it of pool) (byRarity[it.rarity] ||= []).push(it);
    sample = RARITIES.flatMap((r) => shuffle(byRarity[r] || []).slice(0, AI_SAMPLE[r] ?? AI_SAMPLE_DEFAULT));
  }
  const lines = sample.map((it, i) => {
    const [low, high] = priceRange(it);
    return `${i}. ${nameOf(it)} | ${it.rarity} | ${money(low)}–${money(high)} €`;
  });
  const system = `Diseñas cajas personalizadas para un simulador de cajas de Counter-Strike 2. Responde solo con un objeto JSON:
{"name": "nombre de la caja, de 3 a 40 caracteres, en español", "theme": "una frase que explique el tema",
 "items": [números de las skins elegidas], "odds": {"grado": peso}}

Reglas:
- Elige un tema original y coherente, y entre ${AI_MIN} y ${AI_MAX} skins de la lista que encajen con él (por nombre, colores o estilo).
- Mezcla al menos tres grados distintos. Los grados, de más común a más raro: ${RARITIES.join(', ')} (gold son cuchillos y guantes).
- No pongas solo skins gold. Si pones alguna, que sean pocas.
- En "odds" va un peso para cada grado que hayas usado, mayor que 0 y como mucho 100: cuanto más raro el grado, menor el peso.
  Como referencia, en CS2 cada grado sale unas 5 veces menos que el anterior y gold ronda el 0,26.
- Solo puedes usar skins de la lista. Usa lo que sabes de cómo es cada skin (colores, dibujo, estilo) para elegir.${instructions ? `
- El administrador te da instrucciones: cúmplelas aunque contradigan las reglas de tema, número de skins, grados o probabilidades.
  Lo único que no puede cambiar es que haya al menos una skin que no sea gold.` : ''}`;
  const prompt = instructions
    ? `Instrucciones del administrador: ${instructions}\n\nSkins disponibles (número. nombre | grado | precio):\n${lines.join('\n')}`
    : `Inspírate en ${IDEAS[crypto.randomInt(IDEAS.length)]}, aunque puedes alejarte si las skins no encajan. Skins disponibles (número. nombre | grado | precio):\n${lines.join('\n')}`;
  const out = await ai.generateJson({ system, turns: [{ role: 'user', text: prompt }], temperature: instructions ? 0.7 : 1 });

  const chosen = [...new Set(Array.isArray(out.items) ? out.items : [])].map((n) => sample[n]).filter(Boolean).slice(0, MAX_ITEMS);
  if (!chosen.length) throw new UserError('La IA no ha encontrado skins que encajen. Prueba otra vez o cambia las instrucciones.', 502);
  if (chosen.every((it) => it.rarity === 'gold')) throw new UserError('La IA solo ha elegido cuchillos y guantes, y hace falta alguna skin más. Prueba otra vez.', 502);
  const odds = {};
  for (const r of RARITIES) {
    if (!chosen.some((it) => it.rarity === r)) continue;
    const weight = Number(out.odds?.[r]);
    odds[r] = weight > 0 && weight <= 100 ? Math.round(weight * 1000) / 1000 : Math.round(5 ** -RARITIES.indexOf(r) * 100000) / 1000;
  }
  let name = typeof out.name === 'string' ? out.name.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
  if (name.length < 3) name = 'Caja de la IA';
  const taken = (n) => [...boxes.values()].some((b) => b.name.toLowerCase() === n.toLowerCase());
  for (let i = 2; taken(name); i++) name = `${name.replace(/ \d+$/, '').slice(0, 36)} ${i}`;
  const theme = typeof out.theme === 'string' ? out.theme.slice(0, 300) : '';
  // La imagen la dibuja la IA; si falla, la de la skin más rara
  const image = await createCaseImage({ name, theme, instructions }, req.user._id)
    .catch((err) => { console.warn('Imagen de la caja de la IA:', err.message); return [...chosen].sort(byRank).at(-1).image; });
  return { name, theme, odds, image, items: chosen.map((it) => ({ ...it, range: priceRange(it) })) };
}));

// Solo la imagen, para la caja que se está creando o editando. Body: { name, theme, instructions }
admin.post('/cases/ai/image', route(async (req) => {
  if (!ai.enabled()) throw new UserError('La IA no está configurada: falta GEMINI_API_KEY en el .env', 503);
  const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  return { image: await createCaseImage({ name: text(req.body?.name, 40), theme: text(req.body?.theme, 300), instructions: instructionsOf(req.body) }, req.user._id) };
}));

// Las skins que ya han salido de ella no cambian. A quien la tuviera en una batalla
// sin empezar se le devuelve lo que puso.
admin.delete('/cases/:id', route((req) => withLock('cases', async () => {
  const { _id } = await findCase(req.params.id);
  const { cases } = await getDb();
  await cases.deleteOne({ _id });
  removeCustomBox(_id);
  await cancelBattlesWith(_id);
  return { ok: true };
})));

module.exports = admin;
