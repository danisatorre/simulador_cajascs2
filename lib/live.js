// Actualizaciones en directo (Server-Sent Events). Cada tema tiene una función
// que devuelve su estado completo; se envía al conectar y en cada cambio.
const { UserError } = require('./errors');

const topics = new Map(); // nombre → fn(id)
const clients = new Map(); // tema → Set(función que envía un mensaje)

const defineTopic = (name, snapshot) => topics.set(name, snapshot);
const message = (data) => `data: ${JSON.stringify(data)}\n\n`;
// Una conexión puede seguir varios temas, separados por comas; entonces cada mensaje lleva el suyo
const MAX_TOPICS = 5;

async function snapshot(topic) {
  const [name, id] = topic.split(':');
  const data = await topics.get(name)?.(id);
  if (!data) throw new UserError('No encontrado', 404);
  return data;
}

async function publish(topic) {
  const set = clients.get(topic);
  if (!set) return;
  try {
    const msg = message(await snapshot(topic));
    for (const write of set) write(msg);
  } catch (err) { console.error(`Error publicando ${topic}:`, err.message); }
}

async function handler(req, res, next) {
  const followed = [...new Set(req.params.topic.split(','))];
  try {
    if (followed.length > MAX_TOPICS) throw new UserError('Demasiados temas');
    await Promise.all(followed.map(snapshot)); // 404 si no existe
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no', // que nginx no retenga los mensajes
    });
    res.flushHeaders();
    const writers = new Map(followed.map((topic) => [topic, (msg) => res.write(followed.length > 1 ? `event: ${topic}\n${msg}` : msg)]));
    for (const [topic, write] of writers) {
      if (!clients.has(topic)) clients.set(topic, new Set());
      clients.get(topic).add(write);
    }
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    res.on('close', () => {
      clearInterval(ping);
      for (const [topic, write] of writers) {
        const set = clients.get(topic);
        set.delete(write);
        if (!set.size) clients.delete(topic);
      }
    });
    // Después de suscribirse, para no perder un cambio entre medias
    for (const [topic, write] of writers) write(message(await snapshot(topic)));
  } catch (err) { next(err); }
}

module.exports = { defineTopic, publish, handler };
