// Retrato del personaje de Mi vida hecho por la IA: una persona ficticia con la piel, el pelo, la
// ropa y el complemento que el jugador ha elegido, delante de su casa. Usa el modelo de imagen de
// GEMINI_IMAGE_MODEL (o uno por defecto, ver portraitModel en lib/life.js), que es de pago: por eso
// hay un tope de retratos al día por jugador. Con una clave del plan gratuito no hay cupo de imágenes.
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

// Lo mismo que LOOKS en lib/life.js, en palabras para el modelo
const WORDS = {
  skin: ['very fair skin', 'light skin', 'olive / tan skin', 'brown skin', 'dark brown skin'],
  hair: ['a buzz cut (very short, almost shaved)', 'short hair', 'long hair, past the shoulders', 'curly hair', 'a mohawk', 'a baseball cap (the same colour as the clothes), hair barely visible under it'],
  hairColor: ['black', 'dark brown', 'light brown', 'blonde', 'red / ginger', 'grey'],
  top: ['a hoodie', 'a plain t-shirt', 'a button-up shirt with collar', 'a smart suit with a white shirt and a red tie'],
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

function prompt(user) {
  const look = life.lookOf(user);
  const w = (key) => WORDS[key][look[key]];
  const house = life.usedOf(user, 'house');
  const hair = look.hair === 5 ? w('hair') : `${w('hairColor')} ${w('hair')}`;
  return `Photorealistic portrait photo of a fictional young adult (not a real or famous person), from the chest up, looking at the camera with a confident smile.
They are a Counter-Strike 2 fan who wants to get rich with what they love: CS2 and weapon skins.
Appearance, follow it exactly:
- ${w('skin')}
- ${hair}${look.hair === 5 ? ` (hair colour: ${w('hairColor')})` : ''}
- wearing ${w('top')} in ${w('topColor')}${w('extra') ? `\n- ${w('extra')}` : ''}
Background, slightly blurred: ${PLACES[house] || PLACES.padres}.
Natural light, sharp focus on the face, high quality. No text, no logos, no watermark.`;
}

// Cuántos ha hecho hoy. user.life.portraitDay: { day, count }
const usedToday = (user) => (user.life?.portraitDay?.day === dayKey() ? user.life.portraitDay.count : 0);

async function createPortrait(userId) {
  if (!life.portraitEnabled()) throw new UserError('Los retratos con IA no están disponibles en esta web', 503);
  if (life.portraitsPaused()) throw new UserError('Los retratos con IA están en pausa: la clave de Gemini de la web no tiene cupo para generar imágenes.', 503);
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
      const part = await ai.generateImage(life.portraitModel(), prompt(user), TIMEOUT);
      const data = Buffer.from(part.data, 'base64');
      if (data.length > MAX_BYTES || !/^image\/(png|jpeg|webp)$/.test(part.mimeType)) throw new UserError('La imagen de la IA no vale. Prueba otra vez.', 502);
      await portraits.replaceOne({ _id: userId }, { type: part.mimeType, data, createdAt: new Date() }, { upsert: true });
      await users.updateOne({ _id: userId }, { $set: { 'life.portrait': Date.now() } }); // versión, para la caché
    } catch (err) {
      await users.updateOne({ _id: userId, 'life.portraitDay.day': day }, { $inc: { 'life.portraitDay.count': -1 } });
      if (err.noQuota) {
        life.pausePortraits();
        throw new UserError('Ahora mismo no se pueden crear retratos: la clave de Gemini de la web es del plan gratuito, que no permite generar imágenes. Un administrador tiene que activar la facturación en Google AI Studio.', 503);
      }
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
