// Datos para ver un objeto en 3D y dentro de CS2. El juego y el visor aceptan enlaces de
// inspección que llevan dentro el propio objeto (un CEconItemPreviewDataBlock de los
// protobuf de Valve), así que no hace falta que exista en Steam.
const express = require('express');
const { crc32 } = require('zlib');
const { game } = require('../data/cases.json');
const { items, wearsOf, WEARS } = require('./catalog');
const { PATTERNS, gemOf } = require('./bluegems');
const { UserError } = require('./errors');

const LINK = 'steam://rungame/730/76561202255233023/+csgo_econ_action_preview%20';
const STICKER = 1209; // todas las pegatinas son el mismo objeto del juego
const RARITY = { consumer: 1, industrial: 2, milspec: 3, restricted: 4, classified: 5, covert: 6, gold: 6 };
const QUALITY = { normal: 4, star: 3, stattrak: 9, souvenir: 12 };
const EXAMPLE_PATTERN = 1; // no es blue gem de ninguna arma

function varint(n) {
  const bytes = [];
  for (; n > 127; n = Math.floor(n / 128)) bytes.push((n % 128) | 128);
  return [...bytes, n];
}
// Campos [número, valor] de un mensaje protobuf; los valores son enteros o bytes
const message = (fields) => fields.filter(([, v]) => v != null).flatMap(([id, v]) => (Array.isArray(v)
  ? [...varint(id * 8 + 2), ...varint(v.length), ...v]
  : [...varint(id * 8), ...varint(v)]));
function floatBits(n) {
  const buf = Buffer.alloc(4);
  buf.writeFloatLE(n);
  return buf.readUInt32LE();
}

function encode({ id, type, rarity, stattrak, souvenir, float, pattern }) {
  const [def, paint] = game[id] || [];
  const star = rarity === 'gold';
  const body = Buffer.from([0, ...message(type === 'sticker'
    ? [[3, STICKER], [5, RARITY[rarity]], [6, QUALITY.normal], [12, message([[1, 0], [2, Number(id.split('-')[1])]])]]
    : [
      [3, def], [4, paint], [5, RARITY[rarity]],
      [6, star ? QUALITY.star : souvenir ? QUALITY.souvenir : stattrak ? QUALITY.stattrak : QUALITY.normal],
      [7, float == null ? null : floatBits(float)], [8, pattern],
      [9, stattrak ? 0 : null], [10, stattrak ? 0 : null],
    ])]);
  // Suma de comprobación que espera el juego
  const crc = crc32(body);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(((crc & 0xffff) ^ Math.imul(body.length - 1, crc)) >>> 0);
  return Buffer.concat([body, check]).toString('hex').toUpperCase();
}

// Cara con la que empieza el visor: en los blue gem, la más azul. Medido con todos sus patrones:
// en los cuchillos es la de atrás, salvo en estos dos.
const sideOf = ({ name, rarity }, gem) => (gem && rarity === 'gold' && !/Karambit|Talon/.test(name) ? 'back' : 'front');

const inRange = (text, min, max) => {
  const n = text ? Number(text) : NaN;
  return n >= min && n <= max ? n : null;
};
// Float de muestra para una skin que aún no ha salido: el centro de su desgaste, o el mejor
function exampleFloat(item, wearShort) {
  const wear = wearsOf(item).find((w) => w.wear?.short === wearShort)?.wear;
  return wear ? (Math.max(wear.min, item.minFloat) + Math.min(wear.max, item.maxFloat)) / 2 : item.minFloat;
}

const router = express.Router();

// Query: id y, si es una skin concreta, float, pattern y stattrak. Si todavía no ha salido
// (una caja o la tienda) no hay float, y se enseña un ejemplo con el desgaste wearShort.
router.get('/', (req, res) => {
  const { id, wearShort } = req.query;
  const item = items.get(id);
  if (!item || (item.type !== 'sticker' && !game[id])) throw new UserError('Este objeto no se puede ver', 404);
  const isSkin = item.type === 'skin';
  const worn = item.minFloat != null; // los cuchillos sin acabado no tienen float
  const stattrak = item.stattrak && req.query.stattrak === 'true';
  const known = worn ? inRange(req.query.float, 0, 1) : null;
  const float = worn ? known ?? exampleFloat(item, wearShort) : null;
  const pattern = isSkin ? inRange(req.query.pattern, 0, PATTERNS - 1) ?? EXAMPLE_PATTERN : null;
  const { type, name, image, rarity, phase, souvenir } = item;
  const gem = gemOf({ name, pattern });
  const hex = encode({ ...item, stattrak, float, pattern });
  res.json({
    type, name, image, rarity, phase, souvenir, stattrak, float, pattern,
    wear: worn ? WEARS.find((w) => float < w.max).name : null,
    gem,
    side: sideOf(item, gem),
    example: worn && known == null,
    hex,
    link: LINK + hex,
  });
});

module.exports = { router, encode };
