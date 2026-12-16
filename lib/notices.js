// Avisos para un jugador aunque no esté mirando (ha vendido algo, ha ganado un torneo…).
// Se guardan en su cuenta y el navegador los recoge cada poco; cada uno sale una sola vez.
// Algunos también le llegan por correo si no está en la web (lib/mail.js).
const express = require('express');
const { getDb } = require('./db');
const mail = require('./mail');

const MAX = 20;
const money = (cents) => (cents / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

// delay: para no adelantar el resultado de una animación.
// email: { kind, text, detail } para mandarlo también por correo (kind: una de mail.CATEGORIES)
async function notify(userId, text, delay = 0, email = null) {
  const { users } = await getDb();
  const queued = mail.queueItem(email, delay);
  await users.updateOne({ _id: userId }, {
    $push: { notices: { $each: [{ text, at: Date.now() + delay }], $slice: -MAX }, ...(queued && mail.queueUpdate(queued)) },
  });
}

const router = express.Router();
router.post('/', require('./auth').requireUser, async (req, res, next) => {
  try {
    const now = Date.now();
    const due = (req.user.notices || []).filter((n) => n.at <= now);
    if (due.length) {
      const { users } = await getDb();
      await users.updateOne({ _id: req.user._id }, { $pull: { notices: { at: { $lte: now } } } });
    }
    await mail.seen(req.user); // ya los ha visto: no hace falta mandarlos por correo
    res.json(due.map((n) => n.text));
  } catch (err) { next(err); }
});

module.exports = { notify, money, router };
