// Envío de correos con Resend (https://resend.com), por su API HTTP: no hace falta ningún
// paquete. Toda la configuración está en el .env (ver .env.example). Sin RESEND_API_KEY la
// web funciona igual: los correos no se envían y se escribe en la consola qué se habría enviado.
const API = 'https://api.resend.com/emails';
const TIMEOUT = 10000;

const config = {
  key: (process.env.RESEND_API_KEY || '').trim(),
  from: (process.env.MAIL_FROM || 'casesim <no-reply@dsatorre.es>').trim(),
  replyTo: (process.env.MAIL_REPLY_TO || '').trim(),
  publicUrl: (process.env.PUBLIC_URL || 'https://cajascs2.dsatorre.es').trim().replace(/\/+$/, ''),
};

const enabled = () => Boolean(config.key);
const url = (path = '/') => `${config.publicUrl}${path.startsWith('/') ? '' : '/'}${path}`;

if (!enabled()) console.warn('Correos desactivados: falta RESEND_API_KEY en el .env');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// mail: { to, subject, html, text, tag, unsubscribe (dirección para darse de baja), idempotencyKey }
async function send(mail) {
  if (!enabled()) {
    console.log(`[correo sin enviar] Para: ${mail.to} · ${mail.subject}\n${mail.text}\n`);
    return { skipped: true };
  }
  const headers = {};
  if (mail.unsubscribe) {
    headers['List-Unsubscribe'] = `<${mail.unsubscribe}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  const body = {
    from: config.from,
    to: [mail.to],
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    ...(config.replyTo && { reply_to: config.replyTo }),
    ...(Object.keys(headers).length && { headers }),
    ...(mail.tag && { tags: [{ name: 'tipo', value: mail.tag }] }),
  };
  // Un reintento si Resend va saturado o falla por su lado
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(API, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.key}`,
        'Content-Type': 'application/json',
        ...(mail.idempotencyKey && { 'Idempotency-Key': mail.idempotencyKey }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (res.ok) return res.json();
    const detail = await res.text().catch(() => '');
    if (attempt < 2 && (res.status === 429 || res.status >= 500)) { await sleep(1500); continue; }
    throw new Error(`Resend respondió ${res.status}: ${detail.slice(0, 300)}`);
  }
}

// Para no hacer esperar ni romper la petición si falla el correo
function sendLater(mail) {
  send(mail).catch((err) => console.error(`No se pudo enviar el correo «${mail.subject}» a ${mail.to}:`, err.message));
}

module.exports = { send, sendLater, enabled, url, config };
