// Imagen de una caja personalizada hecha por la IA. Los modelos de imagen de Gemini no tienen
// plan gratuito, así que la IA de texto elige colores, estampado y un emblema, y la caja se
// dibuja aquí en SVG. Solo pasan las formas y atributos de la lista: nada de scripts,
// enlaces ni imágenes externas. Con GEMINI_IMAGE_MODEL (de pago) la dibuja ese modelo.
const crypto = require('crypto');
const express = require('express');
const { getDb } = require('./db');
const { UserError } = require('./errors');
const ai = require('./ai');

const MAX_EMBLEM = 6000; // caracteres
const MAX_RASTER = 3 * 1024 * 1024;
const KEEP_UNUSED = 24 * 60 * 60 * 1000; // las que no se usan en ninguna caja se borran pasado un día
const PATTERNS = ['none', 'stripes', 'camo', 'hex', 'dots', 'waves', 'scales', 'circuit'];

/* ---------- Emblema: solo formas básicas ---------- */
const SHAPES = new Set(['g', 'path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line']);
const ATTRS = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'points', 'x1', 'y1', 'x2', 'y2', 'fill', 'stroke',
  'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'transform']);
const COLOR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|none|white|black|currentColor)$/i;
const SAFE = /^[\w\s.,#%()+-]*$/; // números, comandos de trazado, colores y transform

function cleanEmblem(raw) {
  const out = [];
  const open = [];
  for (const [, close, name, attrs, self] of String(raw).slice(0, MAX_EMBLEM).matchAll(/<(\/?)([a-zA-Z]+)([^<>]*?)(\/?)>/g)) {
    const tag = name.toLowerCase();
    if (!SHAPES.has(tag)) continue;
    if (close) {
      if (open.at(-1) === tag) { open.pop(); out.push(`</${tag}>`); }
      continue;
    }
    const kept = [...attrs.matchAll(/([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, k, a, b]) => [k, a ?? b]).filter(([k, v]) => {
      const key = k.toLowerCase();
      if (!ATTRS.has(key) || !SAFE.test(v) || /url|script/i.test(v)) return false;
      return key === 'fill' || key === 'stroke' ? COLOR.test(v.trim()) : true;
    }).map(([k, v]) => ` ${k.toLowerCase()}="${v.trim()}"`).join('');
    if (self || tag !== 'g') out.push(`<${tag}${kept}/>`);
    else { open.push(tag); out.push(`<g${kept}>`); }
  }
  while (open.pop()) out.push('</g>');
  // Sin ninguna forma que dibujar, una estrella
  return out.some((t) => !/^<\/?g/.test(t)) ? out.join('') : '<path d="M50 8 L62 38 L94 40 L69 60 L78 92 L50 74 L22 92 L31 60 L6 40 L38 38 Z" fill="currentColor"/>';
}

const hex = (v, fallback) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : fallback);
function shade(color, amount) { // amount de -1 (negro) a 1 (blanco)
  const n = parseInt(color.slice(1), 16);
  const mix = (c) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, '0')).join('')}`;
}

/* ---------- Estampados del frente ---------- */
function pattern(kind, color) {
  const p = (w, h, body) => `<pattern id="pat" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${body}</pattern>`;
  switch (kind) {
    case 'stripes': return p(40, 40, `<path d="M-10 50 L50 -10 M-10 10 L10 -10 M30 50 L50 30" stroke="${color}" stroke-width="12"/>`);
    case 'camo': return p(160, 120, `<path d="M10 20 q30 -25 55 0 t40 15 q-10 30 -45 20 t-50 -35z M100 70 q25 -20 50 5 q5 30 -30 30 t-20 -35z M20 85 q20 -10 35 5 t-5 25 q-30 5 -30 -30z" fill="${color}"/>`);
    case 'hex': return p(42, 72, `<path d="M21 0 L42 12 L42 36 L21 48 L0 36 L0 12 Z M21 48 L21 72" fill="none" stroke="${color}" stroke-width="3"/>`);
    case 'dots': return p(28, 28, `<circle cx="14" cy="14" r="5" fill="${color}"/>`);
    case 'waves': return p(80, 30, `<path d="M0 15 q20 -14 40 0 t40 0" fill="none" stroke="${color}" stroke-width="6"/>`);
    case 'scales': return p(40, 24, `<path d="M0 24 a20 20 0 0 1 40 0 M-20 12 a20 20 0 0 1 40 0 M20 12 a20 20 0 0 1 40 0" fill="none" stroke="${color}" stroke-width="3"/>`);
    case 'circuit': return p(90, 90, `<path d="M0 20 H40 V60 H90 M20 90 V70 H60 V0" fill="none" stroke="${color}" stroke-width="3"/><circle cx="40" cy="20" r="5" fill="${color}"/><circle cx="60" cy="70" r="5" fill="${color}"/>`);
    default: return '';
  }
}

// La caja: tapa, cuerpo con estampado, esquinas, cierres, asa y el emblema en el centro
function drawCase({ primary, secondary, accent, pattern: kind, emblem }) {
  const main = hex(primary, '#3a4250');
  const second = hex(secondary, shade(main, -0.45));
  const glow = hex(accent, '#e4ae39');
  const style = PATTERNS.includes(kind) ? kind : 'none';
  const metal = '#5b6170';
  const corner = (x, y, sx, sy) => `<path transform="translate(${x} ${y}) scale(${sx} ${sy})" d="M0 0 H46 V14 H14 V46 H0 Z" fill="url(#metal)" stroke="#1b1e24" stroke-width="2"/>`;
  const latch = (x) => `<g transform="translate(${x} 158)"><rect x="-22" y="-14" width="44" height="40" rx="6" fill="url(#metal)" stroke="#1b1e24" stroke-width="2"/><rect x="-12" y="-4" width="24" height="14" rx="3" fill="#2a2e36"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 384">
<defs>
<linearGradient id="front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(main, 0.18)}"/><stop offset="1" stop-color="${shade(main, -0.35)}"/></linearGradient>
<linearGradient id="top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(main, 0.05)}"/><stop offset="1" stop-color="${shade(main, 0.35)}"/></linearGradient>
<linearGradient id="metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9ced8"/><stop offset=".5" stop-color="${metal}"/><stop offset="1" stop-color="#9aa1ae"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="${glow}" stop-opacity=".55"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>
<linearGradient id="shine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="body"><rect x="56" y="120" width="400" height="214" rx="18"/></clipPath>
${pattern(style, second)}
</defs>
<ellipse cx="256" cy="348" rx="210" ry="18" fill="#000" opacity=".45"/>
<path d="M92 80 H420 L456 124 H56 Z" fill="url(#top)" stroke="${shade(main, -0.55)}" stroke-width="3" stroke-linejoin="round"/>
<rect x="206" y="62" width="100" height="26" rx="10" fill="#2a2e36" stroke="#15171c" stroke-width="3"/>
<rect x="222" y="70" width="68" height="10" rx="5" fill="${metal}"/>
<rect x="56" y="120" width="400" height="214" rx="18" fill="url(#front)" stroke="${shade(main, -0.6)}" stroke-width="3"/>
${style === 'none' ? '' : `<rect x="56" y="120" width="400" height="214" fill="url(#pat)" opacity=".35" clip-path="url(#body)"/>`}
<rect x="56" y="150" width="400" height="16" fill="${shade(main, -0.5)}" opacity=".85" clip-path="url(#body)"/>
<rect x="56" y="120" width="400" height="214" fill="url(#shine)" clip-path="url(#body)"/>
${corner(56, 120, 1, 1)}${corner(456, 120, -1, 1)}${corner(56, 334, 1, -1)}${corner(456, 334, -1, -1)}
${latch(150)}${latch(362)}
<circle cx="256" cy="250" r="78" fill="url(#glow)"/>
<path d="M256 192 L306 221 L306 279 L256 308 L206 279 L206 221 Z" fill="${shade(second, -0.35)}" stroke="${glow}" stroke-width="4" stroke-linejoin="round"/>
<svg x="214" y="208" width="84" height="84" viewBox="0 0 100 100" color="${glow}">${cleanEmblem(emblem)}</svg>
</svg>`;
}

/* ---------- Generar y guardar ---------- */
const SYSTEM = `Diseñas el aspecto de una caja de armas para un simulador de cajas de Counter-Strike 2. La caja ya está dibujada:
tú eliges sus colores, el estampado del frente y dibujas el emblema que va en el centro. Responde solo con JSON:
{"primary": "#rrggbb color principal de la caja", "secondary": "#rrggbb color del estampado y del fondo del emblema",
 "accent": "#rrggbb color del brillo y del borde del emblema", "pattern": uno de ${PATTERNS.map((p) => `"${p}"`).join(', ')},
 "emblem": "formas SVG del emblema"}

El emblema:
- Representa el tema de la caja con un símbolo claro y reconocible (un animal, un objeto, un elemento…), estilo icono plano.
- Va en un cuadro de 0 a 100 (viewBox="0 0 100 100"). Usa solo <path>, <circle>, <ellipse>, <rect>, <polygon>, <polyline>, <line> y <g>.
- Atributos permitidos: d, cx, cy, r, rx, ry, x, y, width, height, points, x1, y1, x2, y2, fill, stroke, stroke-width,
  stroke-linecap, stroke-linejoin, opacity, fill-rule, transform. Colores solo en #rrggbb, "none" o "currentColor" (el de accent).
- Sin texto, sin letras, sin degradados ni url(). Entre 3 y 15 formas. Que se vea bien en pequeño sobre un fondo oscuro.

Que los colores combinen y tengan contraste entre ellos.`;

const describe = ({ name, theme, instructions }) => [
  name && `Caja: «${name}».`,
  theme && `Tema: ${theme}`,
  instructions && `Instrucciones del administrador (síguelas): ${instructions}`,
].filter(Boolean).join('\n') || 'Inventa un tema original para la caja.';

async function rasterImage(about) {
  const prompt = `Image of a single closed weapon case (hard plastic loot crate) in the style of Counter-Strike 2 cases, three-quarter view,
centered, isolated on a plain dark background, no text. It must reflect this theme (in Spanish):\n${describe(about)}`;
  const part = await ai.generateImage(process.env.GEMINI_IMAGE_MODEL, prompt);
  const data = Buffer.from(part.data, 'base64');
  if (data.length > MAX_RASTER || !/^image\/(png|jpeg|webp)$/.test(part.mimeType)) throw new UserError('La imagen de la IA no vale', 502);
  return { type: part.mimeType, data };
}
async function vectorImage(about) {
  const design = await ai.generateJson({ system: SYSTEM, turns: [{ role: 'user', text: describe(about) }], temperature: 1 });
  return { type: 'image/svg+xml', data: Buffer.from(drawCase(design)) };
}

const url = (id) => `/api/case-images/${id}`;
// about: { name, theme, instructions }
async function createCaseImage(about, userId) {
  let image;
  if (process.env.GEMINI_IMAGE_MODEL) {
    try { image = await rasterImage(about); } catch (err) { console.warn('Imagen de caja con GEMINI_IMAGE_MODEL:', err.message, '· se dibuja en SVG'); }
  }
  image ||= await vectorImage(about);
  const { caseImages, cases } = await getDb();
  const id = crypto.randomBytes(12).toString('hex');
  await caseImages.insertOne({ _id: id, ...image, createdBy: userId, createdAt: new Date() });
  // Las que se generaron y no se usaron en ninguna caja
  const old = await caseImages.find({ createdAt: { $lt: new Date(Date.now() - KEEP_UNUSED) } }).project({ _id: 1 }).toArray();
  const used = new Set((await cases.find({ image: { $in: old.map((o) => url(o._id)) } }).project({ image: 1 }).toArray()).map((c) => c.image));
  const unused = old.map((o) => o._id).filter((o) => !used.has(url(o)));
  if (unused.length) await caseImages.deleteMany({ _id: { $in: unused } });
  return url(id);
}
// Si la dirección es de una imagen guardada, la devuelve
async function knownImage(value) {
  const id = typeof value === 'string' && value.match(/^\/api\/case-images\/([0-9a-f]{24})$/)?.[1];
  if (!id) return null;
  const { caseImages } = await getDb();
  return (await caseImages.findOne({ _id: id }, { projection: { _id: 1 } })) ? url(id) : null;
}

// Se sirven sin poder ejecutar nada, aunque se abran sueltas
async function sendCaseImage(req, res, next) {
  try {
    const { caseImages } = await getDb();
    const doc = /^[0-9a-f]{24}$/.test(req.params.id) && await caseImages.findOne({ _id: req.params.id }, { promoteBuffers: true });
    if (!doc) throw new UserError('No hay imagen', 404);
    res.set({
      'Content-Type': doc.type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    });
    res.send(doc.data);
  } catch (err) { next(err); }
}
const router = express.Router();
router.get('/:id', sendCaseImage);

module.exports = { router, createCaseImage, knownImage, drawCase, cleanEmblem };
