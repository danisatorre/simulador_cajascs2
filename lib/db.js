const { MongoClient } = require('mongodb');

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

async function init() {
  await client.connect();
  const db = client.db(MONGO_DB);
  const cols = {
    users: db.collection('users'),
    sessions: db.collection('sessions'),
    items: db.collection('items'),
  };
  await Promise.all([
    cols.users.createIndex({ email: 1 }, { unique: true }),
    cols.users.createIndex({ usernameLower: 1 }, { unique: true }),
    cols.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    cols.items.createIndex({ userId: 1, _id: -1 }),
  ]);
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

module.exports = { getDb };
