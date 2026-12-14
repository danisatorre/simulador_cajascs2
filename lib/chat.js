// Chat entre todos los usuarios. Los mensajes viven en memoria: al reiniciar el
// servidor empieza de cero.
const crypto = require('crypto');
const express = require('express');
const live = require('./live');
const { requireUser } = require('./auth');
const { UserError } = require('./errors');

const SIZE = 50;
const MAX_LENGTH = 300;
// Como máximo BURST mensajes por usuario en cada ventana de tiempo
const BURST = 5;
const WINDOW = 10 * 1000;

const messages = []; // de más antiguo a más nuevo
const recent = new Map(); // usuario → cuándo envió sus últimos mensajes

live.defineTopic('chat', () => messages);

setInterval(() => {
  for (const [id, times] of recent) if (times.at(-1) < Date.now() - WINDOW) recent.delete(id);
}, 60 * 1000).unref();

// En una sola línea y sin caracteres de control ni de los que invierten el sentido del texto
const clean = (v) => (typeof v === 'string' ? v.replace(/[\p{Cc}\s\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim() : '');

function add(message) {
  messages.push({ id: crypto.randomUUID(), ...message, at: Date.now() });
  if (messages.length > SIZE) messages.shift();
  live.publish('chat');
}
// Mensaje de la web, sin autor
const announce = (text) => add({ userId: null, text });

const router = express.Router();

// No devuelve la cuenta, como hacen los juegos: si hay una partida a medias, el saldo
// nuevo delataría el resultado.
router.post('/', requireUser, (req, res, next) => {
  try {
    const text = clean(req.body?.text);
    if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(text)) throw new UserError('Escribe un mensaje');
    if (text.length > MAX_LENGTH) throw new UserError(`El mensaje no puede pasar de ${MAX_LENGTH} caracteres`);
    const userId = String(req.user._id);
    const now = Date.now();
    const times = (recent.get(userId) || []).filter((t) => t > now - WINDOW);
    if (times.length >= BURST) throw new UserError('Vas muy rápido. Espera unos segundos para escribir otra vez.', 429);
    recent.set(userId, [...times, now]);
    add({ userId, username: req.user.username, text });
    res.status(201).json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = { router, announce };
