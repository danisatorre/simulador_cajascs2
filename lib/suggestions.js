// Sugerencias de los usuarios para la web. Cada uno ve las suyas y en qué han quedado; los
// administradores las ven todas en su panel y las marcan como hechas o descartadas.
const crypto = require('crypto');
const express = require('express');
const { getDb } = require('./db');
const { requireUser } = require('./auth');
const { UserError } = require('./errors');
const { notify } = require('./notices');
const mail = require('./mail');

const MIN_LENGTH = 10;
const MAX_LENGTH = 1000;
const MAX_REPLY = 1000;
const PER_DAY = 5; // por usuario, para que no se llene de spam
const DAY = 24 * 60 * 60 * 1000;
const SHOWN = 200;
const STATUSES = ['pending', 'done', 'rejected'];

// Suggestion: { _id, userId, username, text, status: pending | done | rejected, createdAt, reviewedAt,
// reply: { text, by: nombre del administrador, at } }
const route = (fn) => async (req, res, next) => {
  try { res.json(await fn(req)); } catch (err) { next(err); }
};
const view = ({ _id, userId, username, text, status, createdAt, reply }) => ({
  id: _id, userId: String(userId), username, text, status, createdAt, reply: reply ? { text: reply.text, by: reply.by, at: reply.at } : null,
});
// Varias líneas, sin caracteres de control ni de los que invierten el sentido del texto
const clean = (v) => (typeof v === 'string'
  ? v.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]|[‪-‮⁦-⁩]/gu, '').replace(/\n{3,}/g, '\n\n').trim() : '');

/* ---------- Usuarios ---------- */
const router = express.Router();
router.use(requireUser);

router.get('/', route(async (req) => {
  const { suggestions } = await getDb();
  const mine = await suggestions.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50).toArray();
  return { suggestions: mine.map(view), max: MAX_LENGTH };
}));

// Body: { text }
router.post('/', route(async (req) => {
  const text = clean(req.body?.text);
  if (text.length < MIN_LENGTH) throw new UserError(`Cuéntalo un poco más: al menos ${MIN_LENGTH} caracteres`);
  if (text.length > MAX_LENGTH) throw new UserError(`La sugerencia no puede pasar de ${MAX_LENGTH} caracteres`);
  const { suggestions } = await getDb();
  const today = await suggestions.countDocuments({ userId: req.user._id, createdAt: { $gt: new Date(Date.now() - DAY) } });
  if (today >= PER_DAY) throw new UserError(`Puedes enviar como mucho ${PER_DAY} sugerencias al día. Gracias por las ideas.`, 429);
  const doc = { _id: crypto.randomBytes(8).toString('hex'), userId: req.user._id, username: req.user.username, text, status: 'pending', createdAt: new Date() };
  await suggestions.insertOne(doc);
  mail.suggestionToAdmins(doc).catch((err) => console.error('[correo] sugerencia a los administradores:', err.message));
  return view(doc);
}));

/* ---------- Administradores (lib/admin.js comprueba el rol) ---------- */
const admin = express.Router();

// Query: status (pending, done, rejected; sin él, todas)
admin.get('/', route(async (req) => {
  const { suggestions } = await getDb();
  const { status } = req.query;
  const filter = STATUSES.includes(status) ? { status } : {};
  const [found, pending] = await Promise.all([
    suggestions.find(filter).sort({ createdAt: -1 }).limit(SHOWN).toArray(),
    suggestions.countDocuments({ status: 'pending' }),
  ]);
  return { suggestions: found.map(view), pending };
}));

async function findSuggestion(id) {
  const { suggestions } = await getDb();
  const doc = await suggestions.findOne({ _id: String(id) });
  if (!doc) throw new UserError('Esa sugerencia ya no existe', 404);
  return doc;
}
// A quien la envió le llega un aviso. Body: { status }
admin.post('/:id', route(async (req) => {
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) throw new UserError('Estado no válido');
  const doc = await findSuggestion(req.params.id);
  if (doc.status === status) return view(doc);
  const { suggestions } = await getDb();
  await suggestions.updateOne({ _id: doc._id }, { $set: { status, reviewedAt: new Date(), reviewedBy: req.user._id } });
  const quote = doc.text.length > 60 ? `${doc.text.slice(0, 60)}…` : doc.text;
  const email = (text) => ({ kind: 'suggestions', text, detail: doc.text });
  if (status === 'done') await notify(doc.userId, `💡 Tu sugerencia «${quote}» ya está en la web. ¡Gracias!`, 0, email('Tu sugerencia ya está en la web. ¡Gracias por la idea!'));
  if (status === 'rejected') {
    await notify(doc.userId, `💡 Hemos leído tu sugerencia «${quote}», pero de momento no la vamos a añadir. ¡Gracias por la idea!`, 0,
      email('Hemos leído tu sugerencia, pero de momento no la vamos a añadir. ¡Gracias por la idea!'));
  }
  return view({ ...doc, status });
}));

// Responde (o cambia la respuesta). Vacía, la quita. Body: { text }
admin.post('/:id/reply', route(async (req) => {
  const text = clean(req.body?.text);
  if (text.length > MAX_REPLY) throw new UserError(`La respuesta no puede pasar de ${MAX_REPLY} caracteres`);
  const doc = await findSuggestion(req.params.id);
  const { suggestions } = await getDb();
  if (!text) {
    await suggestions.updateOne({ _id: doc._id }, { $unset: { reply: '' } });
    return view({ ...doc, reply: null });
  }
  const changed = Boolean(doc.reply);
  const reply = { text, by: req.user.username, byId: req.user._id, at: new Date() };
  await suggestions.updateOne({ _id: doc._id }, { $set: { reply } });
  const quote = doc.text.length > 60 ? `${doc.text.slice(0, 60)}…` : doc.text;
  await notify(doc.userId, `💬 ${changed ? 'Han cambiado la respuesta a' : 'Han respondido a'} tu sugerencia «${quote}». Mírala en Sugerencias.`, 0, {
    kind: 'suggestions', text: `${req.user.username} ${changed ? 'ha cambiado su respuesta a' : 'ha respondido a'} tu sugerencia «${quote}»:`, detail: text,
  });
  return view({ ...doc, reply });
}));

admin.delete('/:id', route(async (req) => {
  const doc = await findSuggestion(req.params.id);
  const { suggestions } = await getDb();
  await suggestions.deleteOne({ _id: doc._id });
  return { ok: true };
}));

module.exports = { router, admin };
