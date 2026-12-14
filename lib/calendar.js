// Días y semanas con la hora del servidor. La semana empieza el lunes a las 00:00.
const crypto = require('crypto');

const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Con new Date(año, mes, día) los días de cambio de hora también cuentan como uno
const dayAt = (offset) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
};
const toMonday = () => -((new Date().getDay() + 6) % 7);

const dayKey = (offset = 0) => key(dayAt(offset));
const weekKey = () => key(dayAt(toMonday()));
const dayLeft = () => dayAt(1) - Date.now();
const weekLeft = () => dayAt(toMonday() + 7) - Date.now();
// Elige siempre lo mismo para la misma clave
const pickFor = (seed, list) => list[crypto.createHash('sha256').update(seed).digest().readUInt32LE(0) % list.length];

module.exports = { dayKey, weekKey, dayLeft, weekLeft, pickFor };
