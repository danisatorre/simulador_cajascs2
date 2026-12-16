const crypto = require('crypto');
const { promisify } = require('util');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { getDb } = require('./db');
const { accountState, emptyStats } = require('./economy');
const mail = require('./mail');

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'cajas_session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

/* ---------- Contraseñas ---------- */
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}
async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':').map((h) => Buffer.from(h, 'hex'));
  return crypto.timingSafeEqual(await scrypt(password, salt, 64), hash);
}
// Se compara contra este hash si el usuario no existe, para que la respuesta
// tarde lo mismo y no revele qué cuentas hay.
const dummyHash = hashPassword(crypto.randomUUID());

/* ---------- Sesiones ---------- */
// En la base de datos solo se guarda el hash del token.
const tokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');

function readToken(req) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`));
  return m ? m[1] : null;
}
const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });

async function startSession(req, res, userId) {
  const { sessions } = await getDb();
  const token = crypto.randomBytes(32).toString('base64url');
  await sessions.insertOne({ _id: tokenHash(token), userId, expiresAt: new Date(Date.now() + SESSION_MS) });
  res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_MS });
}

async function currentUser(req) {
  const token = readToken(req);
  if (!token) return null;
  const { users, sessions } = await getDb();
  const session = await sessions.findOne({ _id: tokenHash(token), expiresAt: { $gt: new Date() } });
  const user = session && await users.findOne({ _id: session.userId });
  return user && !user.blocked ? user : null; // una cuenta bloqueada no puede usar la web
}

async function requireUser(req, res, next) {
  try {
    req.user = await currentUser(req);
    if (!req.user) return res.status(401).json({ error: 'Inicia sesión para continuar' });
    next();
  } catch (err) { next(err); }
}

// Va después de requireUser. El rol se lee de la base de datos en cada petición.
function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Solo pueden entrar los administradores' });
  next();
}

// Cierra las sesiones del usuario en los demás dispositivos
async function endOtherSessions(req) {
  const { sessions } = await getDb();
  await sessions.deleteMany({ userId: req.user._id, _id: { $ne: tokenHash(readToken(req)) } });
}

/* ---------- Validación ---------- */
const text = (v) => (typeof v === 'string' ? v.trim() : '');
// Devuelven el mensaje de error, o null si es válido. Sin "@": así un nombre de
// usuario nunca se confunde con un correo al entrar.
const usernameError = (v) => (/^[\p{L}\p{N}_.-]{3,20}$/u.test(v) ? null : 'El nombre de usuario debe tener entre 3 y 20 letras, números, puntos o guiones');
const emailError = (v) => (v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'El correo no es válido');
const passwordError = (v) => (typeof v === 'string' && v.length >= 8 && v.length <= 128 ? null : 'La contraseña debe tener entre 8 y 128 caracteres');

function validateRegister(body) {
  const email = text(body?.email).toLowerCase();
  const username = text(body?.username);
  const password = body?.password;
  const error = emailError(email) || usernameError(username) || passwordError(password);
  return error ? { error } : { email, username, password };
}

/* ---------- Rutas ---------- */
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Prueba de nuevo en unos minutos.' },
});
// Lo que manda un correo cuenta siempre, salga bien o no: que no sirva para llenar el buzón de nadie
const mailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados correos pedidos. Prueba de nuevo dentro de un rato.' },
});

const router = express.Router();

router.post('/register', limiter, mailLimiter, async (req, res, next) => {
  try {
    const data = validateRegister(req.body);
    if (data.error) return res.status(400).json({ error: data.error });
    const { users } = await getDb();
    if (await users.findOne({ usernameLower: data.username.toLowerCase() }, { projection: { _id: 1 } })) {
      return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso. Elige otro.' });
    }
    const user = {
      email: data.email,
      username: data.username,
      usernameLower: data.username.toLowerCase(),
      role: 'client',
      password: await hashPassword(data.password),
      balance: 0, // céntimos
      stats: emptyStats(),
      xp: 0,
      createdAt: new Date(),
      lastSeen: Date.now(),
      emailVerified: false,
    };
    try {
      await users.insertOne(user);
    } catch (err) {
      if (err.code !== 11000) throw err;
      return res.status(409).json({ error: err.keyPattern?.usernameLower ? 'Ese nombre de usuario ya está en uso. Elige otro.' : 'Ese correo ya está registrado' });
    }
    await startSession(req, res, user._id);
    await mail.noteDevice(req, res, user, { quiet: true });
    await mail.sendVerification(user);
    res.status(201).json({ user: await accountState(user._id) });
  } catch (err) { next(err); }
});

router.post('/login', limiter, async (req, res, next) => {
  try {
    const login = text(req.body?.login).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 128) : '';
    const { users } = await getDb();
    const found = login ? await users.find(login.includes('@') ? { email: login } : { usernameLower: login }).limit(2).toArray() : [];
    if (found.length > 1) return res.status(409).json({ error: 'Hay varias cuentas con ese nombre. Entra con tu correo.' });
    const [user] = found;
    const ok = await checkPassword(password, user ? user.password : await dummyHash);
    if (!user || !ok) return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    if (user.blocked) return res.status(403).json({ error: 'Tu cuenta está bloqueada. Si crees que es un error, responde al correo que te enviamos.' });
    await startSession(req, res, user._id);
    await mail.noteDevice(req, res, user);
    res.json({ user: await accountState(user._id) });
  } catch (err) { next(err); }
});

router.post('/logout', async (req, res, next) => {
  try {
    const token = readToken(req);
    res.clearCookie(COOKIE, cookieOptions(req));
    if (token) await (await getDb()).sessions.deleteOne({ _id: tokenHash(token) });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Manda el enlace para elegir una contraseña nueva. Responde lo mismo aunque el correo no
// tenga cuenta, para no revelar quién está registrado. Body: { email }
router.post('/forgot', mailLimiter, async (req, res, next) => {
  try {
    const email = text(req.body?.email).toLowerCase();
    if (emailError(email)) return res.status(400).json({ error: 'El correo no es válido' });
    if (!mail.enabled()) return res.status(503).json({ error: 'El envío de correos no está disponible ahora mismo. Inténtalo más tarde.' });
    await mail.sendReset(email);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Contraseña nueva con el enlace del correo. Cierra todas las sesiones y entra. Body: { token, password }
router.post('/reset', limiter, async (req, res, next) => {
  try {
    const error = passwordError(req.body?.password);
    if (error) return res.status(400).json({ error });
    const token = await mail.takeToken('reset', req.body?.token);
    const { users, sessions } = await getDb();
    const user = token && await users.findOne({ _id: token.userId });
    if (!user || user.blocked) return res.status(400).json({ error: 'El enlace no es válido o ha caducado. Pide otro.' });
    // Ha abierto el enlace que le llegó al correo: el correo es suyo
    await users.updateOne({ _id: user._id }, {
      $set: { password: await hashPassword(req.body.password), ...(token.email === user.email && { emailVerified: true }) },
    });
    await sessions.deleteMany({ userId: user._id });
    await startSession(req, res, user._id);
    await mail.noteDevice(req, res, user, { quiet: true });
    mail.passwordChanged(user, 'reset');
    res.json({ user: await accountState(user._id) });
  } catch (err) { next(err); }
});

// Devuelve { user: null } si no hay sesión
router.get('/me', async (req, res, next) => {
  try {
    const user = await currentUser(req);
    res.json({ user: user ? await accountState(user._id) : null });
  } catch (err) { next(err); }
});

module.exports = {
  router, currentUser, requireUser, requireAdmin, limiter, mailLimiter, emailError, usernameError, passwordError, hashPassword, checkPassword, endOtherSessions,
};
