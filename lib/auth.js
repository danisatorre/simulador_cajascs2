const crypto = require('crypto');
const { promisify } = require('util');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { getDb } = require('./db');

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
  return session && users.findOne({ _id: session.userId });
}

async function requireUser(req, res, next) {
  try {
    req.user = await currentUser(req);
    if (!req.user) return res.status(401).json({ error: 'Inicia sesión para continuar' });
    next();
  } catch (err) { next(err); }
}

async function publicUser(user) {
  const { items } = await getDb();
  return {
    username: user.username,
    email: user.email,
    stats: user.stats,
    inventoryCount: await items.countDocuments({ userId: user._id }),
  };
}

/* ---------- Validación ---------- */
const text = (v) => (typeof v === 'string' ? v.trim() : '');

function validateRegister(body) {
  const email = text(body?.email).toLowerCase();
  const username = text(body?.username);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'El correo no es válido' };
  // Sin "@": así un nombre de usuario nunca se confunde con un correo al entrar
  if (!/^[\p{L}\p{N}_.-]{3,20}$/u.test(username)) return { error: 'El nombre de usuario debe tener entre 3 y 20 letras, números, puntos o guiones' };
  if (password.length < 8 || password.length > 128) return { error: 'La contraseña debe tener entre 8 y 128 caracteres' };
  return { email, username, password };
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

const router = express.Router();

router.post('/register', limiter, async (req, res, next) => {
  try {
    const data = validateRegister(req.body);
    if (data.error) return res.status(400).json({ error: data.error });
    const { users } = await getDb();
    const user = {
      email: data.email,
      username: data.username,
      usernameLower: data.username.toLowerCase(),
      password: await hashPassword(data.password),
      stats: { opened: 0, spent: 0 },
      createdAt: new Date(),
    };
    try {
      await users.insertOne(user);
    } catch (err) {
      if (err.code !== 11000) throw err;
      const field = err.keyPattern?.email ? 'Ese correo' : 'Ese nombre de usuario';
      return res.status(409).json({ error: `${field} ya está registrado` });
    }
    await startSession(req, res, user._id);
    res.status(201).json({ user: await publicUser(user) });
  } catch (err) { next(err); }
});

router.post('/login', limiter, async (req, res, next) => {
  try {
    const login = text(req.body?.login).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 128) : '';
    const { users } = await getDb();
    const user = login && await users.findOne(login.includes('@') ? { email: login } : { usernameLower: login });
    const ok = await checkPassword(password, user ? user.password : await dummyHash);
    if (!user || !ok) return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    await startSession(req, res, user._id);
    res.json({ user: await publicUser(user) });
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

// Devuelve { user: null } si no hay sesión
router.get('/me', async (req, res, next) => {
  try {
    const user = await currentUser(req);
    res.json({ user: user ? await publicUser(user) : null });
  } catch (err) { next(err); }
});

module.exports = { router, requireUser };
