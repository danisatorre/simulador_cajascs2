// Datos de la cuenta: nombre, contraseña, correo, avisos por correo y foto de perfil
const express = require('express');
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const { action } = require('./action');
const { UserError } = require('./errors');
const {
  limiter, mailLimiter, emailError, usernameError, passwordError, hashPassword, checkPassword, endOtherSessions,
} = require('./auth');
const mail = require('./mail');

// El navegador recorta y reduce la foto a 256×256 antes de enviarla
const MAX_BYTES = 200 * 1024;
const MAX_SIDE = 512;

// Ancho y alto de un JPEG, o null si no lo es
function jpegSize(b) {
  if (!Buffer.isBuffer(b) || b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    const marker = b[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
  }
  return null;
}

const account = express.Router();

account.post('/username', action(async (req) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const error = usernameError(username);
  if (error) throw new UserError(error);
  const { users } = await getDb();
  const usernameLower = username.toLowerCase();
  // Se puede cambiar solo las mayúsculas del propio nombre
  if (await users.findOne({ usernameLower, _id: { $ne: req.user._id } }, { projection: { _id: 1 } })) throw new UserError('Ese nombre de usuario ya está en uso. Elige otro.', 409);
  try {
    await users.updateOne({ _id: req.user._id }, { $set: { username, usernameLower } });
  } catch (err) {
    if (err.code !== 11000) throw err;
    throw new UserError('Ese nombre de usuario ya está en uso. Elige otro.', 409);
  }
}, { prices: false }));

account.post('/password', limiter, action(async (req) => {
  const { current, password } = req.body || {};
  if (typeof current !== 'string' || !await checkPassword(current.slice(0, 128), req.user.password)) {
    throw new UserError('La contraseña actual no es correcta');
  }
  const error = passwordError(password);
  if (error) throw new UserError(error);
  if (password === current) throw new UserError('La contraseña nueva debe ser distinta de la actual');
  const { users } = await getDb();
  await users.updateOne({ _id: req.user._id }, { $set: { password: await hashPassword(password) } });
  await endOtherSessions(req);
  mail.passwordChanged(req.user, 'change');
}, { prices: false }));

// Cambia el correo. Hace falta la contraseña; el nuevo queda sin confirmar y al anterior le
// llega un aviso. Body: { email, password }
account.post('/email', limiter, mailLimiter, action(async (req) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const error = emailError(email);
  if (error) throw new UserError(error);
  const { password } = req.body;
  if (typeof password !== 'string' || !await checkPassword(password.slice(0, 128), req.user.password)) {
    throw new UserError('La contraseña no es correcta');
  }
  if (email === req.user.email) throw new UserError('Ese ya es tu correo');
  const { users } = await getDb();
  try {
    await users.updateOne({ _id: req.user._id }, { $set: { email, emailVerified: false }, $unset: { mailQueue: '' } });
  } catch (err) {
    if (err.code !== 11000) throw err;
    throw new UserError('Ese correo ya está registrado', 409);
  }
  await mail.sendVerification({ ...req.user, email, emailVerified: false }, { change: true });
  mail.emailChanged(req.user, req.user.email, email);
}, { prices: false }));

// Vuelve a mandar el correo para confirmar la dirección
account.post('/verify-email', mailLimiter, action(async (req) => {
  if (req.user.emailVerified) throw new UserError('Tu correo ya está confirmado');
  if (!mail.enabled()) throw new UserError('El envío de correos no está disponible ahora mismo. Inténtalo más tarde.', 503);
  if (!await mail.sendVerification(req.user)) throw new UserError('Te lo acabamos de enviar. Mira también en la carpeta de spam y espera un par de minutos para pedir otro.', 429);
}, { prices: false }));

// Qué avisos le llegan por correo. Body: { suggestions, market, clans, farm, transfers }, con true o false
account.post('/email-prefs', action(async (req) => {
  const prefs = mail.prefsOf(req.user);
  for (const key of Object.keys(prefs)) if (typeof req.body?.[key] === 'boolean') prefs[key] = req.body[key];
  const { users } = await getDb();
  await users.updateOne({ _id: req.user._id }, { $set: { emailPrefs: prefs } });
}, { prices: false }));

account.put('/avatar', express.raw({ type: 'image/jpeg', limit: MAX_BYTES }), action(async (req) => {
  const size = jpegSize(req.body);
  if (!size || !size.width || !size.height || size.width > MAX_SIDE || size.height > MAX_SIDE) throw new UserError('La foto no es válida');
  const { users, avatars } = await getDb();
  await avatars.replaceOne({ _id: req.user._id }, { data: req.body }, { upsert: true });
  await users.updateOne({ _id: req.user._id }, { $set: { avatar: Date.now() } }); // versión, para la caché
}, { prices: false }));

account.delete('/avatar', action(async (req) => {
  const { users, avatars } = await getDb();
  await users.updateOne({ _id: req.user._id }, { $unset: { avatar: '' } });
  await avatars.deleteOne({ _id: req.user._id });
}, { prices: false }));

async function sendAvatar(req, res, next) {
  try {
    const { avatars } = await getDb();
    const doc = /^[0-9a-f]{24}$/.test(req.params.id)
      && await avatars.findOne({ _id: new ObjectId(req.params.id) }, { promoteBuffers: true });
    if (!doc) throw new UserError('No hay foto', 404);
    // La dirección lleva la versión (?v=), así que se puede guardar para siempre
    res.set({ 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(doc.data);
  } catch (err) { next(err); }
}

module.exports = { account, sendAvatar };
