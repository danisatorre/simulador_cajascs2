// Envíos de saldo entre jugadores. Hace falta el nivel 10, como en el mercado, para que no sirva
// abrir cuentas nuevas solo para pasarle a la principal lo que dan gratis. Hay un tope al día.
const express = require('express');
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const { action } = require('./action');
const { requireUser } = require('./auth');
const { UserError } = require('./errors');
const { levelOf } = require('./levels');
const { dayKey } = require('./calendar');
const { notify, money } = require('./notices');
const mail = require('./mail');

const LEVEL = 10; // quien ya ha hecho prestigio no lo necesita
const DAILY = 1000000; // céntimos que se pueden enviar al día en total (10.000 €)
const MIN = 100; // 1 €
const MAX_MESSAGE = 100;
const HISTORY = 20;

// user.sent: { day, cents }, lo enviado hoy
const sentToday = ({ sent }) => (sent?.day === dayKey() ? sent.cents : 0);

async function sendBalance(from, body) {
  const { users, transfers } = await getDb();
  const cents = typeof body.amount === 'number' ? Math.round(body.amount * 100) : NaN;
  if (!Number.isSafeInteger(cents) || cents < MIN) throw new UserError('Envía 1 € como mínimo');
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE) : '';
  if (typeof body.to !== 'string' || !/^[0-9a-f]{24}$/.test(body.to)) throw new UserError('Ese jugador no existe');
  const toId = new ObjectId(body.to);
  if (toId.equals(from._id)) throw new UserError('No puedes enviarte saldo a ti mismo');
  const sender = await users.findOne({ _id: from._id });
  if (levelOf(sender.xp) < LEVEL && !sender.prestige) throw new UserError(`Necesitas el nivel ${LEVEL} para enviar saldo`);
  const used = sentToday(sender);
  if (used + cents > DAILY) {
    throw new UserError(used >= DAILY ? `Hoy ya has enviado ${money(DAILY)}, el máximo al día` : `Hoy solo puedes enviar ${money(DAILY - used)} más`);
  }
  const target = await users.findOne({ _id: toId }, { projection: { username: 1 } });
  if (!target) throw new UserError('Ese jugador no existe');

  const day = dayKey();
  const { matchedCount } = await users.updateOne(
    { _id: from._id, balance: { $gte: cents } },
    { $inc: { balance: -cents }, $set: { sent: { day, cents: used + cents } } },
  );
  if (!matchedCount) throw new UserError('No tienes saldo suficiente');
  await users.updateOne({ _id: toId }, { $inc: { balance: cents } });
  const { insertedId } = await transfers.insertOne({ from: from._id, to: toId, cents, message, at: Date.now() });
  // Aviso en la web y, si no la tiene abierta, un correo al momento (no en el resumen de avisos)
  await notify(toId, `💸 ${from.username} te ha enviado ${money(cents)}${message ? `: «${message}»` : ''}`);
  await mail.transferReceived(toId, { from: from.username, cents, message, transferId: insertedId })
    .catch((err) => console.error('No se pudo avisar por correo del saldo recibido:', err.message));
  return { amount: cents / 100, to: target.username };
}

const router = express.Router();
// Body: { to: id del jugador, amount: euros, message }
router.post('/', action((req) => sendBalance(req.user, req.body || {}), { prices: false }));
// Lo enviado y recibido últimamente, y cuánto queda por enviar hoy
router.get('/', requireUser, async (req, res, next) => {
  try {
    const { users, transfers } = await getDb();
    const me = req.user._id;
    const rows = await transfers.find({ $or: [{ from: me }, { to: me }] }).sort({ at: -1 }).limit(HISTORY).toArray();
    const ids = [...new Set(rows.map((t) => String(t.from.equals(me) ? t.to : t.from)))].map((id) => new ObjectId(id));
    const names = new Map((await users.find({ _id: { $in: ids } }, { projection: { username: 1 } }).toArray()).map((u) => [String(u._id), u.username]));
    res.json({
      level: LEVEL,
      daily: DAILY / 100,
      left: (DAILY - sentToday(req.user)) / 100,
      history: rows.map((t) => {
        const sent = t.from.equals(me);
        const other = String(sent ? t.to : t.from);
        return { sent, id: other, username: names.get(other) || 'Cuenta borrada', amount: t.cents / 100, message: t.message, at: t.at };
      }),
    });
  } catch (err) { next(err); }
});

module.exports = { router };
