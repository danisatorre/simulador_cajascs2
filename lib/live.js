// Actualizaciones en directo (Server-Sent Events). Cada tema tiene una función
// que devuelve su estado completo; se envía al conectar y en cada cambio.
const { UserError } = require('./errors');

const topics = new Map(); // nombre → fn(id)
const clients = new Map(); // tema → Set(res)

const defineTopic = (name, snapshot) => topics.set(name, snapshot);
const message = (data) => `data: ${JSON.stringify(data)}\n\n`;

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
    for (const res of set) res.write(msg);
  } catch (err) { console.error(`Error publicando ${topic}:`, err.message); }
}

async function handler(req, res, next) {
  const { topic } = req.params;
  try {
    await snapshot(topic); // 404 si no existe
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no', // que nginx no retenga los mensajes
    });
    res.flushHeaders();
    if (!clients.has(topic)) clients.set(topic, new Set());
    const set = clients.get(topic).add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    res.on('close', () => {
      clearInterval(ping);
      set.delete(res);
      if (!set.size && clients.get(topic) === set) clients.delete(topic);
    });
    // Después de suscribirse, para no perder un cambio entre medias
    res.write(message(await snapshot(topic)));
  } catch (err) { next(err); }
}

module.exports = { defineTopic, publish, handler };
