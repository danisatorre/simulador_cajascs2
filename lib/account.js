// Datos de la cuenta: nombre, contraseña y foto de perfil
const express = require('express');
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const { action } = require('./action');
const { UserError } = require('./errors');
const { limiter, usernameError, passwordError, hashPassword, checkPassword, endOtherSessions } = require('./auth');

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
  await users.updateOne({ _id: req.user._id }, { $set: { username, usernameLower: username.toLowerCase() } });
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
