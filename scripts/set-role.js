// Cambia el rol de una cuenta. Sirve para crear el primer administrador.
// Uso: npm run set-role -- <correo> <admin|client>
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
// Sin getDb(): al conectar devuelve las apuestas a medias, y la web puede estar en marcha
const { client, MONGO_DB } = require('../lib/db');

async function main() {
  const [email, role] = process.argv.slice(2);
  if (!email || !['admin', 'client'].includes(role)) throw new Error('Uso: npm run set-role -- <correo> <admin|client>');
  const { matchedCount } = await client.db(MONGO_DB).collection('users').updateOne({ email: email.toLowerCase() }, { $set: { role } });
  if (!matchedCount) throw new Error('No hay ninguna cuenta con ese correo');
  console.log(`Hecho: la cuenta tiene ahora el rol "${role}"`);
}
main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => client.close());
