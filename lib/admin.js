// Administración: dar el rol de administrador y crear o borrar cajas personalizadas.
// Todas las rutas exigen una cuenta con role: 'admin'.
const crypto = require('crypto');
const express = require('express');
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const { requireUser, requireAdmin } = require('./auth');
const { UserError } = require('./errors');
const { items, boxes, addCustomBox, removeCustomBox } = require('./catalog');
const { refreshPrices, requirePrices } = require('./prices');
const { boxCost, priceRange } = require('./shop');
const { withLock, euros } = require('./economy');
const { levelOf } = require('./levels');
const { cancelBattlesWith } = require('./games/battles');

const MAX_SHOWN = 60; // resultados de cada búsqueda
const MAX_ITEMS = 200; // skins por caja

const admin = express.Router();
admin.use(requireUser, requireAdmin);
const route = (fn) => async (req, res, next) => {
  try { res.json(await fn(req)); } catch (err) { next(err); }
};
const search = (req) => (typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase().slice(0, 254) : '');

/* ---------- Usuarios ---------- */
// Por nombre, o por el correo completo. El correo no se devuelve: es privado.
admin.get('/users', route(async (req) => {
  const q = search(req);
  const { users } = await getDb();
  const filter = q.includes('@') ? { email: q } : { usernameLower: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') } };
  const found = await users.find(filter).sort({ role: 1, usernameLower: 1, _id: 1 }).limit(MAX_SHOWN).toArray();
  return found.map((u) => ({
    id: String(u._id), username: u.username, avatar: u.avatar || null, role: u.role, level: levelOf(u.xp), createdAt: u.createdAt,
  }));
}));

admin.post('/users/:id/admin', route(async (req) => {
  const { id } = req.params;
  const { users } = await getDb();
  const { matchedCount } = /^[0-9a-f]{24}$/.test(id)
    ? await users.updateOne({ _id: new ObjectId(id) }, { $set: { role: 'admin' } }) : { matchedCount: 0 };
  if (!matchedCount) throw new UserError('Ese usuario no existe', 404);
  return { ok: true };
}));

/* ---------- Cajas personalizadas ---------- */
// Skins que se pueden meter en una caja. Query: q, rarity
admin.get('/items', route(async (req) => {
  await refreshPrices();
  const words = search(req).split(/\s+/);
  const { rarity } = req.query;
  const found = [...items.values()].filter((it) => it.type === 'skin' && (!rarity || it.rarity === rarity)
    && words.every((w) => `${it.name} ${it.phase || ''}`.toLowerCase().includes(w)));
  return { total: found.length, items: found.slice(0, MAX_SHOWN).map((it) => ({ ...it, range: priceRange(it) })) };
}));

function readCase({ name: rawName, items: ids, odds: rawOdds, image: imageId } = {}) {
  const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 3 || name.length > 40) throw new UserError('El nombre debe tener entre 3 y 40 caracteres');
  if ([...boxes.values()].some((b) => b.name.toLowerCase() === name.toLowerCase())) throw new UserError('Ya hay una caja con ese nombre');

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

  // La imagen es la de otra caja o la de una skin, nunca una dirección externa
  const image = typeof imageId === 'string' && (boxes.get(imageId) || items.get(imageId))?.image;
  if (!image) throw new UserError('Elige una imagen para la caja');
  return { name, items: chosen.map((it) => it.id), odds, image };
}

admin.post('/cases', route((req) => withLock('cases', async () => {
  await requirePrices();
  const doc = { _id: `custom-${crypto.randomBytes(6).toString('hex')}`, ...readCase(req.body), createdBy: req.user._id, createdAt: new Date() };
  const { cases } = await getDb();
  const box = addCustomBox(doc);
  try {
    const cents = boxCost(box);
    if (cents == null) throw new UserError('Faltan precios de mercado de esas skins. Cambia alguna.');
    await cases.insertOne(doc);
    return { id: box.id, name: box.name, price: euros(cents) };
  } catch (err) {
    removeCustomBox(box.id);
    throw err;
  }
})));

// Las skins que ya han salido de ella no cambian. A quien la tuviera en una batalla
// sin empezar se le devuelve lo que puso.
admin.delete('/cases/:id', route(async (req) => {
  const { id } = req.params;
  const { cases } = await getDb();
  const { deletedCount } = await cases.deleteOne({ _id: id });
  if (!deletedCount) throw new UserError('Esa caja personalizada no existe', 404);
  removeCustomBox(id);
  await cancelBattlesWith(id);
  return { ok: true };
}));

module.exports = admin;
