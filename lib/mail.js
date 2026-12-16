// Correos a los usuarios: los de la cuenta (confirmar el correo, bienvenida, contraseña y
// avisos de seguridad), los de moderación y los avisos que les llegan mientras no están en la web.
//
// Avisos mientras no está: notify() (lib/notices.js) los guarda también en user.mailQueue. Si el
// navegador los recoge (el usuario está en la web), se borran de la cola. Si no, cada pocos
// minutos se juntan en un solo correo, como mucho uno cada DIGEST_GAP, y solo si tiene el correo
// confirmado y ese tipo de aviso activado en Mi cuenta.
const crypto = require('crypto');
const express = require('express');
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const mailer = require('./mailer');
const T = require('./mailtemplates');
const { FULL: FARM_FULL } = require('./farm');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const VERIFY_MS = 48 * HOUR;
const RESET_MS = HOUR;
const RESEND_GAP = 2 * MINUTE; // entre dos correos de confirmar o de contraseña
const OFFLINE = 10 * MINUTE; // sin pasar por la web: ya no está
const SETTLE = 2 * MINUTE; // lo que espera un aviso antes de ir al correo
const DIGEST_GAP = 3 * HOUR;
const MAX_QUEUE = 30;
const MAX_DEVICES = 10;
const DEVICE_COOKIE = 'cajas_device';

// Avisos que se pueden desactivar. Los de la cuenta, seguridad y moderación llegan siempre.
const CATEGORIES = {
  suggestions: 'Respuestas a mis sugerencias',
  market: 'Ventas en el mercado',
  clans: 'Cambios en mi clan',
  farm: 'Granja de criptos llena',
  transfers: 'Saldo que me envían',
};
const prefsOf = (user) => Object.fromEntries(Object.keys(CATEGORIES).map((k) => [k, user?.emailPrefs?.[k] !== false]));

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const send = (to, mail, extra = {}) => mailer.sendLater({ to, ...mail, ...extra });

// da***@gmail.com
function maskEmail(email) {
  const [name, domain] = String(email).split('@');
  return `${name.slice(0, Math.min(2, name.length - 1))}${'•'.repeat(3)}@${domain}`;
}

/* ---------- Enlaces de un solo uso ---------- */
// mailTokens: { _id: hash del token, userId, kind: verify | reset, email, createdAt, expiresAt }
async function createToken(user, kind, ttl) {
  const { mailTokens } = await getDb();
  const recent = await mailTokens.findOne({ userId: user._id, kind, createdAt: { $gt: new Date(Date.now() - RESEND_GAP) } });
  if (recent) return null;
  await mailTokens.deleteMany({ userId: user._id, kind });
  const token = crypto.randomBytes(32).toString('base64url');
  await mailTokens.insertOne({ _id: sha(token), userId: user._id, kind, email: user.email, createdAt: new Date(), expiresAt: new Date(Date.now() + ttl) });
  return token;
}
// Lo gasta: devuelve el documento si vale, o null
async function takeToken(kind, token) {
  if (typeof token !== 'string' || !/^[\w-]{20,100}$/.test(token)) return null;
  const { mailTokens } = await getDb();
  return mailTokens.findOneAndDelete({ _id: sha(token), kind, expiresAt: { $gt: new Date() } });
}

/* ---------- Cuenta ---------- */
// Devuelve false si se pidió otro hace muy poco. change: tras cambiar el correo en Mi cuenta.
async function sendVerification(user, { change = false } = {}) {
  if (user.emailVerified) return true;
  const token = await createToken(user, 'verify', VERIFY_MS);
  if (!token) return false;
  send(user.email, T.verify({ username: user.username, link: mailer.url(`/api/email/verify?t=${token}`), change }));
  return true;
}

// Siempre responde igual, exista o no la cuenta, para no revelar qué correos hay
async function sendReset(email) {
  const { users } = await getDb();
  const user = await users.findOne({ email });
  if (!user || user.blocked) return;
  const token = await createToken(user, 'reset', RESET_MS);
  if (token) send(user.email, T.reset({ username: user.username, link: mailer.url(`/#/reset/${token}`) }));
}

const passwordChanged = (user, how) => send(user.email, T.passwordChanged({ username: user.username, how }));
const emailChanged = (user, oldEmail, newEmail) => send(oldEmail, T.emailChanged({ username: user.username, newEmail: maskEmail(newEmail) }));
const accountBlocked = (user, reason) => send(user.email, T.blocked({ username: user.username, reason }));
const madeAdmin = (user) => send(user.email, T.madeAdmin({ username: user.username }));

// Un correo a cada administrador (por separado, para no mostrar las direcciones de los demás),
// menos al que la ha escrito
async function suggestionToAdmins(suggestion) {
  const { users } = await getDb();
  const admins = await users.find({ role: 'admin', _id: { $ne: suggestion.userId }, blocked: { $exists: false } }, { projection: { email: 1, username: 1 } }).toArray();
  for (const admin of admins) {
    send(admin.email, T.newSuggestion({ username: admin.username, author: suggestion.username, text: suggestion.text, at: suggestion.createdAt }),
      { idempotencyKey: `suggestion-${suggestion._id}-${admin._id}` });
  }
}

// Saldo de otro jugador: un correo al momento, pero solo si no tiene la web abierta. El navegador
// pregunta por los avisos cada 20 segundos con la pestaña a la vista (public/notices.js) y eso
// actualiza lastSeen como mucho una vez por minuto (seen): sin noticias en ONLINE, no está.
const ONLINE = 2 * MINUTE;
async function transferReceived(userId, { from, cents, message, transferId }) {
  const { users } = await getDb();
  const user = await users.findOne({ _id: userId });
  if (!user || user.lastSeen > Date.now() - ONLINE) return false;
  if (!user.emailVerified || user.blocked || !prefsOf(user).transfers) return false;
  const money = (c) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  const unsubscribe = await unsubscribeUrl(user);
  send(user.email, T.transferReceived({
    username: user.username, from, amount: money(cents), message, balance: money(user.balance || 0), unsubscribe,
  }), { unsubscribe, idempotencyKey: `transfer-${transferId}` });
  return true;
}

/* ---------- Dispositivos ---------- */
// Cada navegador lleva un identificador propio en una cookie. Al entrar desde uno que la
// cuenta no conoce, se avisa por correo. quiet: solo lo apunta (al registrarse, al restablecer
// la contraseña desde el enlace del correo y en las cuentas de antes de existir esto).
function deviceName(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador desconocido';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : null;
  return os ? `${browser} en ${os}` : browser;
}
async function noteDevice(req, res, user, { quiet = false } = {}) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${DEVICE_COOKIE}=([\\w-]{16,64})`));
  const id = m ? m[1] : crypto.randomBytes(18).toString('base64url');
  if (!m) res.cookie(DEVICE_COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', maxAge: 400 * 24 * HOUR });
  const hash = sha(id);
  const known = user.devices?.includes(hash);
  if (known) return;
  const { users } = await getDb();
  await users.updateOne({ _id: user._id }, { $push: { devices: { $each: [hash], $slice: -MAX_DEVICES } } });
  if (!quiet && user.devices) send(user.email, T.newDevice({ username: user.username, device: deviceName(req.get('user-agent')), ip: req.ip }));
}

/* ---------- Avisos mientras no está ---------- */
// Entrada para user.mailQueue, o null si ese aviso no va por correo
function queueItem(mail, delay = 0) {
  if (!mail || !CATEGORIES[mail.kind] || !mail.text) return null;
  return { kind: mail.kind, text: String(mail.text).slice(0, 300), ...(mail.detail && { detail: String(mail.detail).slice(0, 1200) }), at: Date.now() + delay };
}
const queueUpdate = (item) => ({ mailQueue: { $each: [item], $slice: -MAX_QUEUE } });

// El navegador ha recogido los avisos: está en la web, no hace falta mandárselos
async function seen(user) {
  const now = Date.now();
  if (!user.mailQueue?.length && user.lastSeen > now - MINUTE) return;
  const { users } = await getDb();
  await users.updateOne({ _id: user._id }, { $set: { lastSeen: now }, $pull: { mailQueue: { at: { $lte: now } } } });
}

async function unsubscribeUrl(user) {
  let key = user.emailKey;
  if (!key) {
    key = crypto.randomBytes(18).toString('base64url');
    const { users } = await getDb();
    await users.updateOne({ _id: user._id, emailKey: { $exists: false } }, { $set: { emailKey: key } });
    key = (await users.findOne({ _id: user._id }, { projection: { emailKey: 1 } })).emailKey;
  }
  return mailer.url(`/api/email/unsubscribe?u=${user._id}&k=${key}`);
}

const offline = (now) => ({ $or: [{ lastSeen: { $lt: now - OFFLINE } }, { lastSeen: { $exists: false } }] });

async function sendDigests() {
  const { users } = await getDb();
  const now = Date.now();
  const due = await users.find({
    'mailQueue.at': { $lte: now - SETTLE },
    $and: [offline(now), { $or: [{ lastDigestAt: { $lt: now - DIGEST_GAP } }, { lastDigestAt: { $exists: false } }] }],
  }).project({ _id: 1 }).limit(200).toArray();
  for (const { _id } of due) {
    // Se sacan de la cola antes de enviar: si el correo falla, no se repite en bucle
    const user = await users.findOneAndUpdate({ _id, ...offline(now) }, { $pull: { mailQueue: { at: { $lte: now } } } }, { returnDocument: 'before' });
    if (!user || !user.emailVerified || user.blocked) continue;
    const prefs = prefsOf(user);
    const items = (user.mailQueue || []).filter((it) => it.at <= now && prefs[it.kind]);
    if (!items.length) continue;
    await users.updateOne({ _id }, { $set: { lastDigestAt: now } });
    const unsubscribe = await unsubscribeUrl(user);
    send(user.email, T.digest({ username: user.username, items, unsubscribe }), { unsubscribe, idempotencyKey: `digest-${_id}-${now}` });
  }
}

// La granja se para al llenarse: se avisa una vez por cada vez que se llena
async function remindFarms() {
  const { users } = await getDb();
  const now = Date.now();
  const full = await users.find({
    'farm.since': { $lte: now - FARM_FULL }, emailVerified: true, blocked: { $exists: false }, 'emailPrefs.farm': { $ne: false },
    lastSeen: { $lt: now - OFFLINE }, $expr: { $ne: ['$farm.reminded', '$farm.since'] },
  }).project({ farm: 1 }).limit(500).toArray();
  for (const { _id, farm } of full) {
    const item = queueItem({ kind: 'farm', text: 'Tu granja de criptos está llena y ha dejado de producir. Recoge lo minado para que vuelva a funcionar.' }, -SETTLE);
    await users.updateOne({ _id, 'farm.since': farm.since, 'farm.reminded': { $ne: farm.since } }, { $set: { 'farm.reminded': farm.since }, $push: queueUpdate(item) });
  }
}

function startWorkers() {
  const run = (name, fn) => () => fn().catch((err) => { if (!err.dbUnavailable) console.error(`Error en los correos (${name}):`, err.message); });
  setInterval(run('avisos', sendDigests), MINUTE).unref();
  setInterval(run('granja', remindFarms), 10 * MINUTE).unref();
}

/* ---------- Rutas que se abren desde los correos ---------- */
const router = express.Router();
const html = (res, page, status = 200) => res.status(status).set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }).type('html').send(page);

// Confirmar el correo. La primera vez también le da la bienvenida.
router.get('/verify', async (req, res, next) => {
  try {
    const token = await takeToken('verify', req.query.t);
    const { users } = await getDb();
    const user = token && await users.findOneAndUpdate({ _id: token.userId, email: token.email }, { $set: { emailVerified: true } }, { returnDocument: 'before' });
    if (!user) {
      return html(res, T.page({
        tone: 'bad', title: 'El enlace no vale', text: 'Puede que haya caducado, que ya lo hayas usado o que hayas cambiado de correo después. Pide otro desde Mi cuenta.',
        button: ['Ir a Mi cuenta', mailer.url('/#/account')],
      }), 400);
    }
    if (!user.welcomed) {
      const { modifiedCount } = await users.updateOne({ _id: user._id, welcomed: { $ne: true } }, { $set: { welcomed: true } });
      if (modifiedCount) send(user.email, T.welcome({ username: user.username }));
    }
    html(res, T.page({ title: 'Correo confirmado', text: `Gracias, ${user.username}. Ya puedes recuperar la contraseña si la olvidas y recibir los avisos que elijas.`, button: ['Ir a casesim', mailer.url('/')] }));
  } catch (err) { next(err); }
});

// Darse de baja de todos los avisos opcionales. Con solo abrir el enlace no pasa nada (los
// filtros de correo abren los enlaces): hay que pulsar el botón, o que el programa de correo
// lo pida por POST (List-Unsubscribe-Post).
async function unsubscribeTarget(req) {
  const { u, k } = req.query;
  if (typeof u !== 'string' || !/^[0-9a-f]{24}$/.test(u) || typeof k !== 'string') return null;
  const { users } = await getDb();
  const user = await users.findOne({ _id: new ObjectId(u) }, { projection: { emailKey: 1 } });
  const ok = user?.emailKey && user.emailKey.length === k.length && crypto.timingSafeEqual(Buffer.from(user.emailKey), Buffer.from(k));
  return ok ? user : null;
}
const badLink = () => T.page({ tone: 'bad', title: 'El enlace no vale', text: 'Puedes elegir qué avisos te llegan desde Mi cuenta.', button: ['Ir a Mi cuenta', mailer.url('/#/account')] });

router.get('/unsubscribe', async (req, res, next) => {
  try {
    if (!await unsubscribeTarget(req)) return html(res, badLink(), 400);
    html(res, T.page({
      tone: 'info', title: '¿Dejar de recibir avisos?', text: 'No te llegarán más correos de ventas, sugerencias, clan ni granja. Los de seguridad de tu cuenta te seguirán llegando.',
      form: { action: req.originalUrl, label: 'Sí, darme de baja' },
    }));
  } catch (err) { next(err); }
});
router.post('/unsubscribe', async (req, res, next) => {
  try {
    const user = await unsubscribeTarget(req);
    if (!user) return html(res, badLink(), 400);
    const { users } = await getDb();
    await users.updateOne({ _id: user._id }, { $set: { emailPrefs: Object.fromEntries(Object.keys(CATEGORIES).map((k) => [k, false])) }, $unset: { mailQueue: '' } });
    html(res, T.page({ title: 'Te has dado de baja', text: 'Ya no te llegarán avisos por correo. Puedes volver a activarlos cuando quieras desde Mi cuenta.', button: ['Ir a Mi cuenta', mailer.url('/#/account')] }));
  } catch (err) { next(err); }
});

module.exports = {
  router, startWorkers, sendDigests, transferReceived, remindFarms, enabled: mailer.enabled, CATEGORIES, prefsOf, takeToken, sendVerification, sendReset,
  passwordChanged, emailChanged, accountBlocked, madeAdmin, suggestionToAdmins, noteDevice, queueItem, queueUpdate, seen,
};
