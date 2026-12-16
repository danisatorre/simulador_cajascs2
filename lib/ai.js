// IA con Google Gemini, que tiene un plan gratuito: basta con poner GEMINI_API_KEY en .env
// (se saca en https://aistudio.google.com/apikey). Sin ella, la web funciona igual y lo
// que usa la IA avisa de que no está configurada.
//  - Asistente: responde preguntas sobre la web (el desplegable de abajo a la derecha)
//  - Cajas: los administradores le piden una caja personalizada al azar (lib/admin.js) y su
//    imagen (lib/caseart.js)
const fs = require('fs');
const path = require('path');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { currentUser } = require('./auth');
const { UserError } = require('./errors');

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
// Si el primero no responde o falla, se prueba el siguiente. Los alias como gemini-flash-latest
// pueden apuntar a modelos lentos que tardan más de un minuto: mejor nombres concretos.
const MODELS = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite').split(',').map((m) => m.trim()).filter(Boolean);
const TIMEOUT = 25 * 1000;
const MAX_QUESTION = 500;
const MAX_TURNS = 12; // mensajes anteriores de la conversación que se le pasan

const enabled = () => Boolean(process.env.GEMINI_API_KEY);

// system: instrucciones; turns: [{ role: user | model, text }]; json: si debe responder en JSON
async function generate(options) {
  if (!enabled()) throw new UserError('La IA no está configurada en esta web', 503);
  let error;
  for (const model of MODELS) {
    try {
      return await generateWith(model, options);
    } catch (err) {
      error = err;
      // Una respuesta vacía o un límite de uso no se arreglan cambiando de modelo
      if (!err.retry) break;
    }
  }
  throw error;
}
const failure = (message, status, retry = true) => Object.assign(new UserError(message, status), { retry });
async function generateWith(model, { system, turns, json = false, temperature = 0.7 }) {
  const parts = await call(model, {
    systemInstruction: { parts: [{ text: system }] },
    contents: turns.map(({ role, text }) => ({ role, parts: [{ text }] })),
    generationConfig: { temperature, ...(json && { responseMimeType: 'application/json' }) },
  });
  const text = parts.filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  if (!text) throw failure('La IA no ha sabido qué responder. Prueba a preguntarlo de otra forma.', 502, false);
  return text;
}
// Modelos de imagen (no tienen plan gratuito). Devuelve { mimeType, data en base64 }
async function generateImage(model, prompt, timeout = 60 * 1000) {
  if (!enabled()) throw new UserError('La IA no está configurada en esta web', 503);
  const parts = await call(model, { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'] } }, timeout);
  const image = parts.find((p) => p.inlineData?.data)?.inlineData;
  if (!image) throw failure('La IA no ha devuelto ninguna imagen', 502, false);
  return image;
}
// Devuelve las partes de la respuesta
async function call(model, body, timeout = TIMEOUT) {
  let res;
  try {
    res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (err) {
    console.warn(`La IA (${model}) no responde:`, err.name === 'TimeoutError' ? `más de ${timeout / 1000} s` : err.cause?.message || err.message);
    throw failure('La IA no responde. Prueba de nuevo en un momento.', 503);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.warn(`La IA (${model}) ha fallado (${res.status}):`, data.error?.message || res.statusText);
    // «limit: 0»: la clave no tiene cupo para ese modelo (los de imagen no lo tienen en el plan gratuito)
    if (res.status === 429 && /limit: 0\b/.test(data.error?.message || '')) {
      throw Object.assign(failure(`La clave de Gemini no tiene cupo para el modelo ${model}: en el plan gratuito no se pueden generar imágenes. Hay que activar la facturación en Google AI Studio.`, 503, false), { noQuota: true });
    }
    if (res.status === 429) throw failure('La IA está saturada. Prueba de nuevo en un rato.', 429);
    if (res.status === 400 || res.status === 403) throw failure('La clave de la IA (GEMINI_API_KEY) no es válida', 503, false);
    throw failure('La IA no está disponible ahora mismo', 503);
  }
  return data.candidates?.[0]?.content?.parts || [];
}
async function generateJson(options) {
  const text = await generate({ ...options, json: true });
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    throw new UserError('La IA ha respondido algo que no se entiende. Prueba otra vez.', 502);
  }
}

/* ---------- Asistente ---------- */
// Lo que sabe de la web sale del README: las secciones para jugadores, no las de instalación
const GUIDE = (() => {
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  const keep = ['Características', 'Economía'];
  return readme.split(/^(?=## )/m).filter((s) => keep.some((k) => s.startsWith(`## ${k}`))).join('\n');
})();
const SYSTEM = `Eres el asistente de casesim, una web en español que simula la apertura de cajas de Counter-Strike 2 con saldo ficticio.
Respondes a los jugadores dudas sobre cómo funciona la web, sus juegos, la economía, los clanes, etc.

Reglas:
- Responde siempre en español, de tú, con frases cortas y claras. Como mucho 120 palabras, salvo que pidan más detalle.
- Texto plano: sin títulos ni tablas. Puedes usar **negrita** y listas que empiecen por "- ".
- Básate solo en la guía de abajo. Si algo no está en ella, dilo y no te lo inventes.
- El saldo es ficticio y no se puede cambiar por dinero real. No ayudes a hacer trampas ni a sacar fallos de la web.
- Las secciones se abren con el menú de la web; si ayuda, di cómo se llama la sección (por ejemplo, «Clanes» o «Batallas»).
- Si preguntan algo que no tiene nada que ver con la web o con CS2, recuérdales con amabilidad para qué estás.

Guía de la web:
${GUIDE}`;

const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\p{Cc}‪-‮⁦-⁩]+/gu, (c) => (c === '\n' ? c : ' ')).trim().slice(0, max) : '');

// Por IP: el plan gratuito tiene un límite de peticiones y se puede preguntar sin cuenta
const limiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Has hecho muchas preguntas seguidas. Espera unos minutos.' },
});

const router = express.Router();
router.get('/', (req, res) => res.json({ enabled: enabled() }));

// Body: { question, history: [{ role: user | model, text }], page: vista en la que está }
router.post('/ask', limiter, async (req, res, next) => {
  try {
    const question = clean(req.body?.question, MAX_QUESTION);
    if (!/[\p{L}\p{N}]/u.test(question)) throw new UserError('Escribe una pregunta');
    const history = (Array.isArray(req.body?.history) ? req.body.history : []).slice(-MAX_TURNS)
      .filter((t) => (t?.role === 'user' || t?.role === 'model') && typeof t.text === 'string')
      .map((t) => ({ role: t.role, text: clean(t.text, 2000) })).filter((t) => t.text);
    // La conversación tiene que empezar por el usuario
    while (history[0]?.role === 'model') history.shift();
    const user = await currentUser(req).catch(() => null);
    const page = clean(req.body?.page, 60);
    const about = `[Contexto: ${user ? `el jugador se llama ${user.username}` : 'no ha iniciado sesión'}${page ? `; está en la vista ${page}` : ''}]`;
    const answer = await generate({ system: SYSTEM, turns: [...history, { role: 'user', text: `${about}\n${question}` }], temperature: 0.4 });
    res.json({ answer });
  } catch (err) { next(err); }
});

module.exports = { router, enabled, generateJson, generateImage };
