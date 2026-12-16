// Retrato del personaje de Mi vida hecho por la IA: una persona ficticia con la piel, el pelo, la
// ropa y el complemento que el jugador ha elegido, delante de su casa.
//
// Se hace con Cloudflare Workers AI (modelo FLUX.1 schnell) si están CLOUDFLARE_ACCOUNT_ID y
// CLOUDFLARE_API_TOKEN: su plan gratuito da 10.000 «neuronas» al día y un retrato gasta unas 43, así que
// salen unos 230 al día gratis. Si se acaba el cupo del día (se renueva a las 00:00 UTC) o falla, se usa
// Pollinations (https://pollinations.ai):
// - Con POLLINATIONS_API_KEY (clave secreta sk_… de https://enter.pollinations.ai/keys) se usa su API
//   (gen.pollinations.ai) con el modelo de POLLINATIONS_MODEL: sin esperas ni marca de agua, y cada
//   imagen gasta un poco del saldo de la cuenta. Si la clave no vale o se queda sin saldo, se avisa en
//   la consola y se pasa al modo gratuito.
// - Sin clave, la API gratuita (image.pollinations.ai): una imagen cada 45 segundos para todo el
//   servidor y con marca de agua; por eso los retratos se piden de uno en uno, esperando lo que haga falta.
// Si se pone GEMINI_IMAGE_MODEL se prueba antes Gemini, que es de pago: con una clave del plan gratuito
// no tiene cupo, y entonces se deja de probar unas horas.
const express = require('express');
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const { requireUser } = require('./auth');
const { UserError } = require('./errors');
const { accountState } = require('./economy');
const { dayKey } = require('./calendar');
const ai = require('./ai');
const life = require('./life');

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT = 55 * 1000; // por debajo de los 60 s que suelen esperar los proxys (nginx)
const busy = new Set(); // jugadores con un retrato en marcha
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Lo mismo que LOOKS en lib/life.js, en palabras para el modelo
const WORDS = {
  skin: ['very fair skin', 'light skin', 'olive / tan skin', 'brown skin', 'dark brown skin'],
  hair: ['a buzz cut (very short, almost shaved)', 'short hair', 'long hair, past the shoulders', 'curly hair', 'a mohawk', 'a {c} baseball cap'],
  hairColor: ['black', 'dark brown', 'light brown', 'blonde', 'red / ginger', 'grey'],
  top: ['a {c} hoodie', 'a plain {c} t-shirt', 'a {c} button-up shirt with collar', 'a smart {c} suit with a white shirt and a red tie'],
  topColor: ['blue', 'red', 'green', 'orange', 'purple', 'black', 'white', 'pink'],
  extra: [null, 'regular glasses', 'sunglasses', 'a gaming headset with a microphone around the neck/ears', 'a thick gold chain necklace'],
};
const PLACES = {
  padres: 'a teenage bedroom at their parents\' house with a gaming PC',
  compartido: 'a small room in a shared flat with a gaming PC',
  estudio: 'a modern studio apartment in the city centre',
  adosado: 'the living room of a nice terraced house',
  chalet: 'the garden of a villa with a swimming pool',
  atico: 'a luxury penthouse with a big window over the city skyline',
  mansion: 'the grand hall of a huge mansion',
};

// Frases cortas y directas: el modelo gratuito se lía con las largas. Nada de CS2 ni de armas,
// que si no se las pone en las manos.
function prompt(user) {
  const look = life.lookOf(user);
  const color = WORDS.topColor[look.topColor];
  const w = (key) => WORDS[key][look[key]]?.replace('{c}', color);
  const house = life.usedOf(user, 'house');
  const cap = look.hair === 5;
  return [
    'Photorealistic portrait photo, head and shoulders, of a fictional young adult with a friendly confident smile, looking at the camera.',
    `${w('skin')[0].toUpperCase()}${w('skin').slice(1)}.`,
    cap ? `Wearing ${w('hair')}. ${w('hairColor')[0].toUpperCase()}${w('hairColor').slice(1)} hair.` : `${w('hairColor')[0].toUpperCase()}${w('hairColor').slice(1)} hair, ${w('hair')}.`,
    `Wearing ${w('top')}.`,
    w('extra') && `Wearing ${w('extra')}.`,
    `Background, slightly blurred: ${PLACES[house] || PLACES.padres}.`,
    'Natural light, high detail. No weapons, no text, no logos.',
  ].filter(Boolean).join(' ');
}

/* ---------- Gemini (de pago, opcional) ---------- */
const NO_QUOTA_PAUSE = 6 * 60 * 60 * 1000;
let geminiPausedUntil = 0;
const geminiReady = () => Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_IMAGE_MODEL) && Date.now() > geminiPausedUntil;

/* ---------- Pollinations ---------- */
const IMAGE_TYPE = /^image\/(png|jpeg|webp)$/;
const HEADERS = { 'User-Agent': 'simulador-cajas/1.0' };
const seed = () => String(Math.floor(Math.random() * 1e9));

// Lee la imagen de la respuesta, o null si no es una imagen
async function imageOf(res) {
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  if (!res.ok || !IMAGE_TYPE.test(type)) return null;
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length > MAX_BYTES) throw new UserError('La imagen es demasiado grande. Prueba otra vez.', 502);
  return { type, data };
}
async function ask(url, headers, deadline) {
  try {
    return await fetch(url, { headers, signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())) });
  } catch (err) {
    console.warn('Pollinations no responde:', err.name === 'TimeoutError' ? 'se acabó el tiempo' : err.cause?.message || err.message);
    throw new UserError('El servicio de imágenes no responde. Prueba de nuevo en un rato.', 503);
  }
}
const wasted = () => new UserError('El servicio de imágenes no ha podido hacer el retrato. Prueba de nuevo en un rato.', 503);

/* Con clave: modelos de pago, sin esperas */
const KEY_API = 'https://gen.pollinations.ai/image/';
// Fotos realistas y baratas (unos 0,004 $ la imagen); si falla, el segundo. Hasta 4, separados por comas
const DEFAULT_MODELS = 'tongyi-mai/z-image-turbo,black-forest-labs/flux.1-schnell';
const KEY_PAUSE = 60 * 60 * 1000;
let keyPausedUntil = 0;
const apiKey = () => (Date.now() > keyPausedUntil && (process.env.POLLINATIONS_API_KEY || process.env.POLLINATIONS_TOKEN || '').trim()) || '';

// La imagen, o null si la clave no vale o no tiene saldo (y entonces se usa el modo gratuito)
async function withKey(key, text, deadline) {
  const url = `${KEY_API}${encodeURIComponent(text)}?${new URLSearchParams({ model: process.env.POLLINATIONS_MODEL || DEFAULT_MODELS, seed: seed() })}`;
  const headers = { ...HEADERS, Authorization: `Bearer ${key}` };
  for (;;) {
    const res = await ask(url, headers, deadline);
    const image = await imageOf(res);
    if (image) return image;
    const body = await res.json().catch(() => ({}));
    const why = `${body.error?.code || ''} ${body.error?.message || res.statusText}`.trim();
    console.warn(`Pollinations con clave ha fallado (${res.status}):`, why);
    if ([401, 402, 403].includes(res.status)) {
      console.warn('Revisa POLLINATIONS_API_KEY (tiene que ser la secreta, sk_…) y el saldo de la cuenta. Mientras, una hora en modo gratuito.');
      keyPausedUntil = Date.now() + KEY_PAUSE;
      return null;
    }
    if (res.status === 422) throw new UserError('El servicio de imágenes no ha aceptado el retrato. Cambia algo del personaje y prueba otra vez.', 422);
    // Saturado o un fallo suelto: se reintenta si da tiempo
    const after = Number(res.headers.get('retry-after')) || 3;
    if ((res.status === 429 || res.status >= 500) && Date.now() + after * 1000 + 8000 < deadline) {
      await sleep(after * 1000);
      continue;
    }
    throw wasted();
  }
}

/* Sin clave: gratis, una cada 45 s */
const FREE_API = 'https://image.pollinations.ai/prompt/';
const FREE_GAP = 46 * 1000;
let nextFree = 0; // cuándo se puede pedir la siguiente
let queue = Promise.resolve(); // de una en una

async function free(text, deadline) {
  const url = `${FREE_API}${encodeURIComponent(text)}?${new URLSearchParams({ width: 768, height: 768, nologo: 'true', private: 'true', seed: seed() })}`;
  for (;;) {
    const wait = Math.max(0, nextFree - Date.now());
    // Lo que tarda en hacerla (unos 5 s) tiene que caber antes de que se corte la petición
    if (Date.now() + wait + 8000 > deadline) {
      throw new UserError(`Ahora mismo se están creando otros retratos. Prueba de nuevo en ${Math.ceil(wait / 1000) + 5} segundos.`, 429);
    }
    await sleep(wait);
    const res = await ask(url, HEADERS, deadline);
    nextFree = Date.now() + FREE_GAP;
    const image = await imageOf(res);
    if (image) return image;
    const body = await res.json().catch(() => ({}));
    console.warn(`Pollinations ha fallado (${res.status}):`, body.error?.message || res.statusText);
    // Límite gratuito (402), saturado (429, 503) o un fallo suelto (404, 5xx): se espera y se reintenta
    const after = Number(body.error?.message?.match(/retry after (\d+)\s*s/i)?.[1]);
    if ([402, 404, 429].includes(res.status) || res.status >= 500) {
      nextFree = Date.now() + (after ? after * 1000 + 1000 : 6000);
      continue;
    }
    throw wasted();
  }
}
function freeQueued(text, deadline) {
  const job = queue.then(() => free(text, deadline));
  queue = job.catch(() => {});
  return job;
}

async function pollinations(text, deadline) {
  const key = apiKey();
  return (key && await withKey(key, text, deadline)) || freeQueued(text, deadline);
}

/* ---------- Cloudflare Workers AI (gratis hasta 10.000 neuronas al día) ---------- */
const CF_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const CF_STEPS = 4; // lo que recomienda el modelo: unas 43 neuronas por retrato
let cfPausedUntil = 0;
// El Account ID son 32 caracteres hexadecimales. Si están cambiados de sitio en .env, se usan bien y se avisa
const ACCOUNT_ID = /^[0-9a-f]{32}$/i;
let swapWarned = false;
function cfCredentials() {
  let account = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  let token = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!account || !token) return null;
  if (!ACCOUNT_ID.test(account) && ACCOUNT_ID.test(token)) {
    if (!swapWarned) console.warn('CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN están cambiados de sitio en .env: se usan al revés. Corrígelo cuando puedas.');
    swapWarned = true;
    [account, token] = [token, account];
  }
  if (!ACCOUNT_ID.test(account)) {
    if (!swapWarned) console.warn('CLOUDFLARE_ACCOUNT_ID no es un Account ID (32 caracteres hexadecimales): los retratos se hacen con Pollinations.');
    swapWarned = true;
    return null;
  }
  return { account, token };
}
const cfReady = () => Boolean(cfCredentials()) && Date.now() > cfPausedUntil;
const nextUtcMidnight = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); return d.getTime(); };
// El tipo, por los primeros bytes (la API no lo dice; suele ser JPEG)
const sniff = (b) => (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png'
  : b.slice(8, 12).toString() === 'WEBP' ? 'image/webp' : null);

// La imagen, o null si no se puede (y entonces se usa otro servicio)
async function cloudflare(text, deadline) {
  const { account, token } = cfCredentials();
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${CF_MODEL}`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ prompt: text, steps: CF_STEPS }),
      signal: AbortSignal.timeout(Math.max(1000, Math.min(40 * 1000, deadline - Date.now() - 10 * 1000))),
    });
  } catch (err) {
    console.warn('Cloudflare Workers AI no responde:', err.name === 'TimeoutError' ? 'se acabó el tiempo' : err.cause?.message || err.message);
    return null;
  }
  const body = await res.json().catch(() => ({}));
  const data = typeof body.result?.image === 'string' ? Buffer.from(body.result.image, 'base64') : null;
  const type = data && sniff(data);
  if (res.ok && type && data.length <= MAX_BYTES) return { type, data };
  // Sin la dirección que a veces repite el mensaje: lleva el identificador de la cuenta
  const why = (body.errors || []).map((e) => `${e.code}: ${String(e.message).replaceAll(account, '…')}`).join('; ') || res.statusText;
  console.warn(`Cloudflare Workers AI ha fallado (${res.status}):`, why);
  // 404: el identificador de cuenta no existe
  if ([401, 403, 404].includes(res.status)) {
    console.warn('Revisa CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN (permisos Workers AI). Mientras, una hora con Pollinations.');
    cfPausedUntil = Date.now() + 60 * 60 * 1000;
  } else if (res.status === 429 && /neuron|allocation|daily|quota|limit/i.test(why)) {
    console.warn('Se ha acabado el cupo gratuito de hoy de Cloudflare: hasta las 00:00 UTC, con Pollinations.');
    cfPausedUntil = nextUtcMidnight();
  } else if (res.status === 429) {
    cfPausedUntil = Date.now() + 60 * 1000;
  }
  return null;
}

// { type, data }: con Cloudflare si está configurado; si no, Gemini si está configurado y tiene cupo;
// si no, o si fallan, con Pollinations
async function makeImage(user) {
  const deadline = Date.now() + TIMEOUT;
  const text = prompt(user);
  if (cfReady()) {
    const image = await cloudflare(text, deadline);
    if (image) return image;
  }
  if (geminiReady() && deadline - Date.now() > 40 * 1000) {
    try {
      const part = await ai.generateImage(process.env.GEMINI_IMAGE_MODEL, text, 30 * 1000);
      const data = Buffer.from(part.data, 'base64');
      if (data.length <= MAX_BYTES && IMAGE_TYPE.test(part.mimeType)) return { type: part.mimeType, data };
    } catch (err) {
      if (err.noQuota) geminiPausedUntil = Date.now() + NO_QUOTA_PAUSE;
      console.warn('Retrato con Gemini:', err.message, '· se hace con Pollinations');
    }
  }
  return pollinations(text, deadline);
}

// Cuántos ha hecho hoy. user.life.portraitDay: { day, count }
const usedToday = (user) => (user.life?.portraitDay?.day === dayKey() ? user.life.portraitDay.count : 0);

async function createPortrait(userId) {
  if (!life.portraitEnabled()) throw new UserError('Los retratos con IA no están disponibles en esta web', 503);
  const key = String(userId);
  // Se marca antes de cualquier espera, para que dos peticiones seguidas no pasen las dos
  if (busy.has(key)) throw new UserError('Ya se está haciendo tu retrato. Espera un poco.', 429);
  busy.add(key);
  try {
    const { users, portraits } = await getDb();
    const user = await users.findOne({ _id: userId });
    const day = dayKey();
    const used = usedToday(user);
    if (used >= life.PORTRAITS_PER_DAY) throw new UserError(`Ya has hecho ${life.PORTRAITS_PER_DAY} retratos hoy. Mañana más.`, 429);
    // Se cuenta antes de pedirlo, y se devuelve si falla
    await users.updateOne({ _id: userId }, { $set: { 'life.portraitDay': { day, count: used + 1 } } });
    try {
      const { type, data } = await makeImage(user);
      await portraits.replaceOne({ _id: userId }, { type, data, createdAt: new Date() }, { upsert: true });
      await users.updateOne({ _id: userId }, { $set: { 'life.portrait': Date.now() } }); // versión, para la caché
    } catch (err) {
      await users.updateOne({ _id: userId, 'life.portraitDay.day': day }, { $inc: { 'life.portraitDay.count': -1 } });
      throw err;
    }
  } finally {
    busy.delete(key);
  }
}

const router = express.Router();
// No usa action(): tarda hasta un minuto y no debe bloquear el resto de la cuenta mientras tanto
router.post('/', requireUser, async (req, res, next) => {
  try {
    await createPortrait(req.user._id);
    res.json({ account: await accountState(req.user._id) });
  } catch (err) { next(err); }
});
// Público, como las fotos de perfil. La dirección lleva la versión (?v=), así que se guarda para siempre
router.get('/:id', async (req, res, next) => {
  try {
    const { portraits } = await getDb();
    const doc = /^[0-9a-f]{24}$/.test(req.params.id) && await portraits.findOne({ _id: new ObjectId(req.params.id) }, { promoteBuffers: true });
    if (!doc) throw new UserError('No hay retrato', 404);
    res.set({ 'Content-Type': doc.type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(doc.data);
  } catch (err) { next(err); }
});

module.exports = { router, prompt };
