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
async function releaseBets({ users, items, holds, market }) {
  for (const hold of await holds.find().toArray()) {
    await holds.deleteOne({ _id: hold._id });
    await users.updateOne({ _id: hold.userId }, { $inc: { balance: hold.cents } });
  }
  // Las anunciadas en el mercado siguen retenidas, si su anuncio llegó a guardarse
  const listed = await market.distinct('uid');
  await items.updateMany({ hold: { $exists: true }, $or: [{ hold: { $ne: 'market' } }, { uid: { $nin: listed } }] }, { $unset: { hold: '' } });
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
    caseImages: db.collection('caseImages'), // imágenes de cajas hechas por la IA: { _id, type, data, createdAt }
    state: db.collection('state'), // jefe semanal y skin buscada, un documento cada uno
    tournaments: db.collection('tournaments'), // uno por semana
    hall: db.collection('hall'), // salón de la fama
    market: db.collection('market'), // anuncios
    clans: db.collection('clans'),
    wars: db.collection('wars'), // guerras de clanes
    holds: db.collection('holds'), // dinero apostado en una ronda en curso o premio de una batalla que se está viendo
    suggestions: db.collection('suggestions'), // ideas de los usuarios para la web
    portraits: db.collection('portraits'), // retratos de Mi vida hechos por la IA: { _id: usuario, type, data, createdAt }
    transfers: db.collection('transfers'), // saldo enviado entre jugadores: { from, to, cents, message, at }
    mailTokens: db.collection('mailTokens'), // enlaces de los correos para confirmar el correo o cambiar la contraseña
  };
  await Promise.all([
    cols.users.createIndex({ email: 1 }, { unique: true }),
    cols.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    cols.items.createIndex({ userId: 1, _id: -1 }),
    cols.battles.createIndex({ status: 1, createdAt: -1 }),
    cols.market.createIndex({ sellerId: 1 }),
    cols.hall.createIndex({ price: -1 }),
    cols.clans.createIndex({ members: 1 }),
    cols.wars.createIndex({ status: 1, 'sides.members': 1 }),
    cols.battles.createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 }),
    cols.suggestions.createIndex({ userId: 1, createdAt: -1 }),
    cols.suggestions.createIndex({ status: 1, createdAt: -1 }),
    cols.mailTokens.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    cols.transfers.createIndex({ from: 1, at: -1 }),
    cols.transfers.createIndex({ to: 1, at: -1 }),
    cols.mailTokens.createIndex({ userId: 1, kind: 1 }),
    cols.users.createIndex({ 'mailQueue.at': 1 }), // avisos pendientes de ir por correo
    cols.users.createIndex({ 'farm.since': 1 }, { sparse: true }),
  ]);
  // Los nombres no se pueden repetir (sin distinguir mayúsculas). Hubo una época en que sí, con un
  // índice normal: se cambia por uno único. Si quedaran nombres repetidos no se podría crear, así
  // que se avisa de cuáles son y se deja el normal (lib/auth.js y lib/account.js lo comprueban igual).
  const nameIndex = (await cols.users.indexes()).find((i) => i.name === 'usernameLower_1');
  if (nameIndex && !nameIndex.unique) await cols.users.dropIndex('usernameLower_1');
  try {
    await cols.users.createIndex({ usernameLower: 1 }, { unique: true });
  } catch (err) {
    if (err.code !== 11000) throw err;
    const repeated = await cols.users.aggregate([{ $group: { _id: '$usernameLower', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]).toArray();
    console.warn('Hay nombres de usuario repetidos; cámbialos para que no se puedan repetir:', repeated.map((r) => r._id).join(', '));
    await cols.users.createIndex({ usernameLower: 1 });
  }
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
