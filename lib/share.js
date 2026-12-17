// Tarjeta que enseñan WhatsApp, Discord, etc. al compartir un enlace de la web. Lo que
// va detrás de # no llega al servidor, así que las invitaciones usan /battle/<id> y
// /clan/<código>; al abrirlas, public/app.js pasa a la dirección normal.
const fs = require('fs');
const path = require('path');
const { getDb } = require('./db');

const PUBLIC_URL = (process.env.PUBLIC_URL || 'https://cajascs2.dsatorre.es').replace(/\/+$/, '');
const INDEX = path.join(__dirname, '..', 'public', 'index.html');
const MARK = '<!-- tarjeta al compartir -->'; // dónde van las etiquetas en index.html

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const euro = (cents) => (cents / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const inviteUrl = (id) => `${PUBLIC_URL}/battle/${id}`;
const clanInviteUrl = (code) => `${PUBLIC_URL}/clan/${code}`;

const WEB = {
  url: `${PUBLIC_URL}/`,
  title: 'casesim · Simulador de cajas CS2',
  description: 'Abre cajas, colecciones y cápsulas de CS2, reta a tus amigos en batallas y juega con saldo ficticio.',
  image: 'share.jpg',
  alt: 'Logo de casesim',
};
async function battleCard(id) {
  const card = {
    url: inviteUrl(encodeURIComponent(id)), title: 'Batalla de cajas · casesim',
    description: 'Todos abren las mismas cajas y el ganador se queda con las skins.', image: 'share-battle.jpg', alt: 'Dos espadas cruzadas',
  };
  try {
    const { battles } = await getDb();
    const b = await battles.findOne({ _id: id }, { projection: { rounds: 0 } });
    if (!b) return card;
    const about = [
      b.boxes.length === 1 ? '1 caja' : `${b.boxes.length} cajas`,
      b.teams ? `${b.seats / 2} vs ${b.seats / 2}` : `${b.seats} jugadores`,
      b.low && 'gana quien menos saca',
      b.token && 'token dorado',
    ].filter(Boolean).join(' · ');
    return {
      ...card,
      title: b.cents ? `Batalla de ${euro(b.cents)} · casesim` : 'Batalla gratis · casesim',
      description: b.status === 'waiting' ? `${b.players[0].username} te invita a una batalla de cajas: ${about}` : about,
    };
  } catch (err) {
    console.warn('Tarjeta de batalla sin datos:', err.message);
    return card;
  }
}

async function clanCard(code) {
  const card = {
    url: clanInviteUrl(encodeURIComponent(code)), title: 'Únete a mi clan · casesim',
    description: 'Bote común, misiones en grupo y guerras contra otros clanes.', image: 'share-clan.jpg', alt: 'Una bandera',
  };
  try {
    const { clans } = await getDb();
    const c = await clans.findOne({ code: String(code).toLowerCase() }, { projection: { name: 1, tag: 1, members: 1, wins: 1 } });
    if (!c) return card;
    const wins = c.wins === 1 ? '1 guerra ganada' : `${c.wins} guerras ganadas`;
    return {
      ...card,
      title: `Únete a [${c.tag}] ${c.name} · casesim`,
      description: `Te invitan al clan ${c.name}: ${c.members.length === 1 ? '1 miembro' : `${c.members.length} miembros`} · ${wins}. Bote común, misiones en grupo y guerras.`,
    };
  } catch (err) {
    console.warn('Tarjeta de clan sin datos:', err.message);
    return card;
  }
}

function tags({ url, title, description, image, alt }) {
  const og = {
    type: 'website', site_name: 'casesim', locale: 'es_ES', url, title, description,
    image: `${PUBLIC_URL}/${image}`, 'image:type': 'image/jpeg', 'image:width': 1200, 'image:height': 630, 'image:alt': alt,
  };
  return [
    ...Object.entries(og).map(([k, v]) => `<meta property="og:${k}" content="${esc(v)}">`),
    '<meta name="twitter:card" content="summary_large_image">',
  ].join('\n  ');
}
const page = (cardOf) => async (req, res, next) => {
  try {
    const [html, card] = await Promise.all([fs.promises.readFile(INDEX, 'utf8'), cardOf(req)]);
    res.set('Cache-Control', 'public, max-age=0').type('html').send(html.replace(MARK, () => tags(card)));
  } catch (err) { next(err); }
};

module.exports = {
  inviteUrl, clanInviteUrl, webPage: page(() => WEB),
  battlePage: page((req) => battleCard(req.params.id)), clanPage: page((req) => clanCard(req.params.code)),
};
