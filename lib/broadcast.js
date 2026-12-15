// Aviso de los administradores a todos los que están en la web (por ejemplo, «en 5 minutos se
// reinicia la web»). Sale en grande, a pantalla completa. Llega por el directo (lib/live.js), así
// que también lo ve quien entre mientras siga vigente. Vive en memoria: un reinicio lo quita.
const crypto = require('crypto');
const express = require('express');
const live = require('./live');
const { UserError } = require('./errors');

const MAX_LENGTH = 500;
const MINUTES = [5, 15, 30, 60]; // cuánto tiempo lo ve también quien entra después
let current = null; // { id, text, by, at, until }
let timer;

const active = () => (current && current.until > Date.now() ? current : null);
live.defineTopic('broadcast', () => ({ notice: active() }));

function clear() {
  clearTimeout(timer);
  current = null;
  live.publish('broadcast');
}

/* ---------- Administradores (lib/admin.js comprueba el rol) ---------- */
const admin = express.Router();
const route = (fn) => async (req, res, next) => {
  try { res.json(await fn(req)); } catch (err) { next(err); }
};

admin.get('/', route(() => ({ notice: active(), minutes: MINUTES, max: MAX_LENGTH })));

// Body: { text, minutes }
admin.post('/', route((req) => {
  const text = typeof req.body?.text === 'string'
    ? req.body.text.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]|[‪-‮⁦-⁩]/gu, '').replace(/\n{3,}/g, '\n\n').trim() : '';
  if (!text) throw new UserError('Escribe el aviso');
  if (text.length > MAX_LENGTH) throw new UserError(`El aviso no puede pasar de ${MAX_LENGTH} caracteres`);
  const minutes = MINUTES.includes(req.body?.minutes) ? req.body.minutes : MINUTES[0];
  const at = Date.now();
  current = { id: crypto.randomUUID(), text, by: req.user.username, at, until: at + minutes * 60 * 1000 };
  clearTimeout(timer);
  timer = setTimeout(clear, minutes * 60 * 1000).unref();
  live.publish('broadcast');
  return { notice: current };
}));

// Lo retira: a quien lo tenga en pantalla se le cierra
admin.delete('/', route(() => {
  clear();
  return { notice: null };
}));

module.exports = { admin };
