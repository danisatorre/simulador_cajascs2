const { MongoClient } = require('mongodb');
const { buildCustomBox, addCustomBox } = require('./catalog');

const {
  MONGO_HOST = '127.0.0.1',
  MONGO_PORT = '27018',
  MONGO_USER = '',
  MONGO_PASSWORD = '',
  MONGO_DB = 'simulador_cajas',
} = process.env;

const client = new MongoClient(`mongodb://${MONGO_HOST}:${MONGO_PORT}`, {
  auth: MONGO_USER ? { username: MONGO_USER, password: MONGO_PASSWORD } : undefined,
  serverSelectionTimeoutMS: 4000,
});

let ready = null;

// Las rondas de crash y del bote viven en memoria: si el servidor se reinició con
// una a medias, se devuelve a cada uno lo que había apostado. Los premios de las
// batallas que se estaban viendo también esperan aquí, y se entregan igual.
async function releaseBets({ users, items, holds }) {
  for (const hold of await holds.find().toArray()) {
    await holds.deleteOne({ _id: hold._id });
    await users.updateOne({ _id: hold.userId }, { $inc: { balance: hold.cents } });
  }
  await items.updateMany({ hold: { $exists: true } }, { $unset: { hold: '' } });
}

async function init() {
  await client.connect();
  const db = client.db(MONGO_DB);
  const cols = {
    users: db.collection('users'),
    sessions: db.collection('sessions'),
    items: db.collection('items'),
    battles: db.collection('battles'),
    cases: db.collection('cases'), // cajas personalizadas
    avatars: db.collection('avatars'), // fotos de perfil: { _id: usuario, data }
    holds: db.collection('holds'), // dinero apostado en una ronda en curso o premio de una batalla que se está viendo
  };
  await Promise.all([
    cols.users.createIndex({ email: 1 }, { unique: true }),
    cols.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    cols.items.createIndex({ userId: 1, _id: -1 }),
    cols.battles.createIndex({ status: 1, createdAt: -1 }),
    cols.battles.createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
  // Antes los nombres no se podían repetir: se quita aquel índice
  if ((await cols.users.indexes()).some((i) => i.name === 'usernameLower_1' && i.unique)) await cols.users.dropIndex('usernameLower_1');
  await cols.users.createIndex({ usernameLower: 1 });
  await releaseBets(cols);
  // Cuentas anteriores a los niveles: empiezan con lo que ya habían gastado
  await cols.users.updateMany({ xp: { $exists: false } }, [{ $set: { xp: { $toInt: { $round: [{ $multiply: ['$stats.spent', 100] }, 0] } } } }]);
  // Cuentas anteriores a los roles
  await cols.users.updateMany({ role: { $exists: false } }, { $set: { role: 'client' } });
  for (const doc of await cols.cases.find().sort({ createdAt: 1 }).toArray()) addCustomBox(buildCustomBox(doc));
  return cols;
}

// Conecta una sola vez. Si falla (p. ej. el contenedor aún está arrancando)
// se vuelve a intentar en la siguiente petición.
function getDb() {
  ready ||= init().catch((err) => {
    ready = null;
    err.dbUnavailable = true;
    throw err;
  });
  return ready;
}

module.exports = { getDb, client, MONGO_DB };
