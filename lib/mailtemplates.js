// Plantillas de los correos y de las páginas que se abren desde ellos (confirmar el correo,
// darse de baja). Mismos colores que la web (public/styles.css). Los correos van con tablas y
// estilos en línea porque los programas de correo no entienden bien el CSS moderno.
const { url } = require('./mailer');

const C = {
  bg: '#0e0f12', surface: '#15171c', surface2: '#1c1f26', line: '#262a33', text: '#e8eaed', soft: '#c3c7ce', muted: '#8a909c',
  accent: '#e4ae39', onAccent: '#17130a', milspec: '#4b69ff', restricted: '#8847ff', classified: '#d32ce6', covert: '#eb4b4b', win: '#3fb970',
};
const FONT = "'Inter', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const RAINBOW = `linear-gradient(90deg, ${C.milspec}, ${C.restricted}, ${C.classified}, ${C.covert}, ${C.accent})`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Texto de varias líneas (respuestas de los administradores)
const lines = (s) => esc(s).replace(/\n/g, '<br>');
const when = (date = new Date()) => new Date(date).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'long', timeStyle: 'short' });

/* ---------- Piezas ---------- */
const p = (html, { muted = false, size = 15 } = {}) => `<p style="margin:0 0 16px;font-size:${size}px;line-height:1.6;color:${muted ? C.muted : C.soft};">${html}</p>`;
const b = (s) => `<strong style="color:${C.text};font-weight:600;">${esc(s)}</strong>`;
const link = (href, label = href) => `<a href="${esc(href)}" style="color:${C.accent};text-decoration:none;word-break:break-all;">${esc(label)}</a>`;

function button(label, href) {
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
    <tr><td bgcolor="${C.accent}" style="border-radius:10px;background:${C.accent};">
      <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:13px 24px;font-family:${FONT};font-size:15px;font-weight:700;color:${C.onAccent};text-decoration:none;border-radius:10px;">${esc(label)}</a>
    </td></tr>
  </table>`;
}
// Por si el botón no se puede pulsar
const fallback = (href) => p(`Si el botón no funciona, copia este enlace en el navegador:<br>${link(href)}`, { muted: true, size: 13 });

function box(html, color = C.line) {
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
    <tr><td style="background:${C.surface2};border:1px solid ${C.line};border-left:3px solid ${color};border-radius:12px;padding:16px 18px;font-size:14px;line-height:1.6;color:${C.soft};">${html}</td></tr>
  </table>`;
}
// Filas de dato: valor
function facts(rows) {
  return box(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.map(([k, v]) => `
    <tr><td style="padding:4px 12px 4px 0;font-size:13px;color:${C.muted};white-space:nowrap;vertical-align:top;">${esc(k)}</td>
    <td style="padding:4px 0;font-size:14px;color:${C.text};font-weight:600;text-align:right;">${esc(v)}</td></tr>`).join('')}</table>`);
}
const eyebrow = (text, color = C.accent) => `<div style="margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${color};">${esc(text)}</div>`;
const h1 = (text) => `<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;font-weight:700;letter-spacing:-.01em;color:${C.text};">${esc(text)}</h1>`;

function brand() {
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 20px;">
    <tr>
      <td style="padding-right:10px;vertical-align:middle;"><div style="width:22px;height:15px;border-radius:4px;background:${C.accent};box-shadow:inset 0 -5px 0 rgba(0,0,0,.35);"></div></td>
      <td style="vertical-align:middle;font-size:20px;letter-spacing:-.02em;color:${C.muted};"><a href="${esc(url('/'))}" style="color:${C.muted};text-decoration:none;">case<strong style="color:${C.text};">sim</strong></a></td>
    </tr>
  </table>`;
}

// reason: por qué le llega; unsubscribe: enlace para darse de baja (solo los avisos opcionales)
function layout({ preheader, content, reason, unsubscribe }) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>casesim</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};font-family:${FONT};-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg};">${esc(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.bg}" style="background:${C.bg};">
  <tr><td align="center" style="padding:32px 12px 40px;">
    ${brand()}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:${C.surface};border:1px solid ${C.line};border-radius:16px;overflow:hidden;">
      <tr><td height="4" bgcolor="${C.accent}" style="height:4px;line-height:4px;font-size:0;background:${C.accent};background-image:${RAINBOW};">&nbsp;</td></tr>
      <tr><td style="padding:32px 32px 16px;font-family:${FONT};">${content}</td></tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
      <tr><td style="padding:20px 16px 0;text-align:center;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted};">
        ${reason ? `${esc(reason)}<br>` : ''}
        ${unsubscribe ? `<a href="${esc(unsubscribe)}" style="color:${C.muted};text-decoration:underline;">Dejar de recibir estos avisos</a> · <a href="${esc(url('/#/account'))}" style="color:${C.muted};text-decoration:underline;">Elegir cuáles en Mi cuenta</a><br>` : ''}
        <a href="${esc(url('/'))}" style="color:${C.muted};text-decoration:none;">casesim</a> · Simulador con saldo ficticio, sin dinero real · no afiliado a Valve
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

const ACCOUNT_REASON = 'Te escribimos porque es un aviso sobre tu cuenta de casesim.';
const footText = (unsubscribe) => `\n\n—\ncasesim · ${url('/')}\n${unsubscribe ? `Dejar de recibir estos avisos: ${unsubscribe}\n` : ''}`;

/* ---------- Cuenta ---------- */
// change: si es un correo nuevo tras cambiarlo en Mi cuenta
function verify({ username, link: href, change = false }) {
  const intro = change
    ? 'Has cambiado el correo de tu cuenta. Confirma que esta dirección es tuya para seguir recibiendo los avisos.'
    : 'Gracias por crear tu cuenta. Confirma que esta dirección es tuya y empieza a abrir cajas.';
  return {
    subject: change ? 'Confirma tu nuevo correo de casesim' : 'Confirma tu correo de casesim',
    tag: 'verify',
    html: layout({
      preheader: 'Pulsa el botón para confirmar tu correo. El enlace caduca en 48 horas.',
      reason: 'Te llega porque alguien ha usado esta dirección en casesim. Si no has sido tú, ignóralo y no pasará nada.',
      content: `${eyebrow('Confirma tu correo')}${h1(`Hola, ${username}`)}${p(esc(intro))}
        ${button('Confirmar mi correo', href)}
        ${p('El enlace caduca en 48 horas. Con el correo confirmado podrás recuperar la contraseña y recibir los avisos que elijas.', { muted: true, size: 14 })}
        ${fallback(href)}`,
    }),
    text: `Hola, ${username}:\n\n${intro}\n\nConfirma tu correo aquí (caduca en 48 horas):\n${href}\n\nSi no has sido tú, ignora este correo.${footText()}`,
  };
}

function welcome({ username }) {
  const items = [
    ['🎁', 'Caja inicial gratis', 'Ábrela hasta 1500 veces cada 24 horas para conseguir tu primer saldo.', '/#/case/starter'],
    ['📈', 'Ganar saldo', 'Racha diaria, misiones, trabajos y tu propia granja de criptos.', '/#/earn'],
    ['⚔️', 'Batallas y juegos', 'Reta a otros jugadores o prueba crash, plinko, upgrader y más.', '/#/games'],
    ['🚩', 'Clanes', 'Únete a un clan, llenad el bote común y ganad guerras.', '/#/clans'],
  ];
  const list = items.map(([icon, title, text, path]) => `
    <tr><td style="padding:0 0 10px;">
      <a href="${esc(url(path))}" style="display:block;text-decoration:none;background:${C.surface2};border:1px solid ${C.line};border-radius:12px;padding:14px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="font-size:22px;padding-right:14px;vertical-align:top;">${icon}</td>
          <td><div style="font-size:15px;font-weight:600;color:${C.text};">${esc(title)}</div><div style="font-size:13px;line-height:1.5;color:${C.muted};">${esc(text)}</div></td>
        </tr></table>
      </a>
    </td></tr>`).join('');
  return {
    subject: `Bienvenido a casesim, ${username}`,
    tag: 'welcome',
    html: layout({
      preheader: 'Tu correo está confirmado. Esto es lo que puedes hacer en casesim.',
      reason: ACCOUNT_REASON,
      content: `${eyebrow('Bienvenido')}${h1(`Ya estás dentro, ${username}`)}
        ${p('Tu correo está confirmado. casesim es un simulador de cajas de CS2 con saldo ficticio: abre cajas, colecciona skins y compite con otros jugadores sin gastar dinero real.')}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 14px;">${list}</table>
        ${button('Abrir mi primera caja', url('/#/case/starter'))}`,
    }),
    text: `¡Hola, ${username}!\n\nTu correo está confirmado. Esto es lo que puedes hacer en casesim:\n\n${items.map(([, t, d, path]) => `· ${t}: ${d} ${url(path)}`).join('\n')}${footText()}`,
  };
}

function reset({ username, link: href }) {
  return {
    subject: 'Restablece tu contraseña de casesim',
    tag: 'reset',
    html: layout({
      preheader: 'Has pedido una contraseña nueva. El enlace caduca en 1 hora.',
      reason: 'Te llega porque alguien ha pedido cambiar la contraseña de esta cuenta. Si no has sido tú, ignóralo: tu contraseña no cambia.',
      content: `${eyebrow('Contraseña')}${h1('Elige una contraseña nueva')}
        ${p(`Hola, ${b(username)}. Hemos recibido una petición para restablecer la contraseña de tu cuenta.`)}
        ${button('Cambiar mi contraseña', href)}
        ${p('El enlace caduca en 1 hora y solo sirve una vez. Al cambiarla se cerrará la sesión en todos tus dispositivos.', { muted: true, size: 14 })}
        ${fallback(href)}`,
    }),
    text: `Hola, ${username}:\n\nHemos recibido una petición para restablecer tu contraseña. Elige una nueva aquí (caduca en 1 hora):\n${href}\n\nSi no has sido tú, ignora este correo: tu contraseña no cambia.${footText()}`,
  };
}

/* ---------- Seguridad ---------- */
const notYou = () => p(`¿No has sido tú? ${link(url('/#/forgot'), 'Restablece tu contraseña ahora')} y responde a este correo para que lo revisemos.`, { size: 14 });
const notYouText = () => `¿No has sido tú? Restablece tu contraseña ahora: ${url('/#/forgot')} y responde a este correo para que lo revisemos.`;

// how: 'change' desde Mi cuenta o 'reset' con el enlace del correo
function passwordChanged({ username, how, at = new Date() }) {
  const how_ = how === 'reset' ? 'con el enlace para restablecerla' : 'desde Mi cuenta';
  return {
    subject: 'Tu contraseña de casesim ha cambiado',
    tag: 'security',
    html: layout({
      preheader: 'Si no has sido tú, restablece la contraseña cuanto antes.',
      reason: ACCOUNT_REASON,
      content: `${eyebrow('Seguridad', C.covert)}${h1('Tu contraseña ha cambiado')}
        ${p(`Hola, ${b(username)}. La contraseña de tu cuenta se ha cambiado ${esc(how_)} y se ha cerrado la sesión en los demás dispositivos.`)}
        ${facts([['Fecha', when(at)]])}
        ${notYou()}`,
    }),
    text: `Hola, ${username}:\n\nLa contraseña de tu cuenta se ha cambiado ${how_} (${when(at)}).\n\n${notYouText()}${footText()}`,
  };
}

// Va a la dirección antigua. newEmail llega ya medio tapado.
function emailChanged({ username, newEmail, at = new Date() }) {
  return {
    subject: 'El correo de tu cuenta de casesim ha cambiado',
    tag: 'security',
    html: layout({
      preheader: 'Esta dirección ya no está asociada a tu cuenta.',
      reason: 'Te llega a tu correo anterior para que sepas que se ha cambiado.',
      content: `${eyebrow('Seguridad', C.covert)}${h1('Has cambiado tu correo')}
        ${p(`Hola, ${b(username)}. El correo de tu cuenta ya no es esta dirección: a partir de ahora los avisos y la recuperación de la contraseña irán al correo nuevo.`)}
        ${facts([['Correo nuevo', newEmail], ['Fecha', when(at)]])}
        ${p('¿No has sido tú? Responde a este correo cuanto antes para que lo revisemos y recuperes tu cuenta.', { size: 14 })}`,
    }),
    text: `Hola, ${username}:\n\nEl correo de tu cuenta se ha cambiado a ${newEmail} (${when(at)}).\n\n¿No has sido tú? Responde a este correo cuanto antes para que lo revisemos.${footText()}`,
  };
}

function newDevice({ username, device, ip, at = new Date() }) {
  return {
    subject: 'Nuevo inicio de sesión en tu cuenta de casesim',
    tag: 'security',
    html: layout({
      preheader: `Se ha entrado en tu cuenta desde ${device}.`,
      reason: ACCOUNT_REASON,
      content: `${eyebrow('Seguridad', C.covert)}${h1('Nuevo inicio de sesión')}
        ${p(`Hola, ${b(username)}. Se ha entrado en tu cuenta desde un dispositivo o navegador que no conocíamos.`)}
        ${facts([['Dispositivo', device], ['Dirección IP', ip || 'Desconocida'], ['Fecha', when(at)]])}
        ${p('Si has sido tú, no tienes que hacer nada.', { size: 14 })}
        ${notYou()}`,
    }),
    text: `Hola, ${username}:\n\nSe ha entrado en tu cuenta desde un dispositivo nuevo.\nDispositivo: ${device}\nIP: ${ip || 'desconocida'}\nFecha: ${when(at)}\n\nSi has sido tú, no tienes que hacer nada. ${notYouText()}${footText()}`,
  };
}

/* ---------- Administración ---------- */
function blocked({ username, reason }) {
  return {
    subject: 'Tu cuenta de casesim ha sido bloqueada',
    tag: 'moderation',
    html: layout({
      preheader: 'Un administrador ha bloqueado tu cuenta.',
      reason: ACCOUNT_REASON,
      content: `${eyebrow('Moderación', C.covert)}${h1('Tu cuenta está bloqueada')}
        ${p(`Hola, ${b(username)}. Un administrador ha bloqueado tu cuenta, así que no podrás entrar en casesim mientras siga así.`)}
        ${reason ? box(`<div style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${C.muted};margin-bottom:6px;">Motivo</div>${lines(reason)}`, C.covert) : ''}
        ${p('Si crees que es un error, responde a este correo y lo revisaremos.', { size: 14 })}`,
    }),
    text: `Hola, ${username}:\n\nUn administrador ha bloqueado tu cuenta de casesim.${reason ? `\n\nMotivo: ${reason}` : ''}\n\nSi crees que es un error, responde a este correo y lo revisaremos.${footText()}`,
  };
}

function madeAdmin({ username }) {
  return {
    subject: 'Ahora eres administrador de casesim',
    tag: 'moderation',
    html: layout({
      preheader: 'Ya tienes acceso al panel de administración.',
      reason: ACCOUNT_REASON,
      content: `${eyebrow('Administración')}${h1('Eres administrador')}
        ${p(`Hola, ${b(username)}. Te han dado el rol de administrador en casesim. Desde el panel de administración puedes:`)}
        ${box(['Crear, editar y eliminar cajas personalizadas, también con la IA.', 'Responder a las sugerencias de los usuarios.', 'Enviar avisos a todos los que están en la web.', 'Bloquear cuentas y nombrar a otros administradores.']
    .map((t) => `<div style="padding:2px 0;">· ${esc(t)}</div>`).join(''), C.accent)}
        ${button('Ir al panel de administración', url('/#/admin'))}
        ${p('Si no esperabas este cambio, responde a este correo.', { muted: true, size: 13 })}`,
    }),
    text: `Hola, ${username}:\n\nTe han dado el rol de administrador en casesim. Entra en el panel aquí: ${url('/#/admin')}\n\nSi no esperabas este cambio, responde a este correo.${footText()}`,
  };
}

// A cada administrador cuando alguien envía una sugerencia
function newSuggestion({ username, author, text, at = new Date() }) {
  const short = text.length > 60 ? `${text.slice(0, 60)}…` : text;
  return {
    subject: `Nueva sugerencia de ${author}`,
    tag: 'suggestion',
    html: layout({
      preheader: short,
      reason: 'Te escribimos porque eres administrador de casesim.',
      content: `${eyebrow('Sugerencias', C.restricted)}${h1('Nueva sugerencia')}
        ${p(`Hola, ${b(username)}. ${b(author)} ha enviado una sugerencia para la web:`)}
        ${box(lines(text), C.restricted)}
        ${p(`Enviada el ${esc(when(at))}.`, { muted: true, size: 13 })}
        ${button('Revisarla en el panel', url('/#/admin'))}`,
    }),
    text: `Hola, ${username}:\n\n${author} ha enviado una sugerencia para la web (${when(at)}):\n\n${text}\n\nRevísala en el panel de administración: ${url('/#/admin')}${footText()}`,
  };
}

// Otro jugador le ha enviado saldo mientras no estaba en la web
function transferReceived({ username, from, amount, message, balance, at = new Date(), unsubscribe }) {
  return {
    subject: `${from} te ha enviado ${amount}`,
    tag: 'transfer',
    html: layout({
      preheader: message ? `«${message}»` : `Ya lo tienes en tu saldo de casesim.`,
      reason: 'Te llega porque tienes activado el aviso de saldo recibido y no estabas en la web.',
      unsubscribe,
      content: `${eyebrow('Saldo recibido', C.win)}${h1(`¡Te han enviado ${amount}!`)}
        ${p(`Hola, ${b(username)}. ${b(from)} te ha enviado ${b(amount)} y ya está en tu saldo.`)}
        ${message ? box(`«${lines(message)}»`, C.win) : ''}
        ${facts([['De', from], ['Cantidad', amount], ['Tu saldo ahora', balance], ['Cuándo', when(at)]])}
        ${button('Ver mis envíos', url('/#/collection'))}`,
    }),
    text: `Hola, ${username}:\n\n${from} te ha enviado ${amount} y ya está en tu saldo (ahora tienes ${balance}).${message ? `\n\nMensaje: «${message}»` : ''}\n\n${when(at)}\n\nVer mis envíos: ${url('/#/collection')}${footText(unsubscribe)}`,
  };
}

/* ---------- Avisos mientras no está en la web ---------- */
const KINDS = {
  suggestions: { label: 'Sugerencias', color: C.restricted, path: '/#/suggestions', action: 'Ver mis sugerencias' },
  market: { label: 'Mercado', color: C.win, path: '/#/market', action: 'Ir al mercado' },
  clans: { label: 'Tu clan', color: C.milspec, path: '/#/clans', action: 'Ver mi clan' },
  farm: { label: 'Granja de criptos', color: C.accent, path: '/#/farm', action: 'Recoger lo minado' },
  transfers: { label: 'Saldo recibido', color: C.win, path: '/#/collection', action: 'Ver mis envíos' },
};

// items: [{ kind, text, detail }], de más antiguo a más nuevo
function digest({ username, items, unsubscribe }) {
  const single = items.length === 1 && items[0];
  const subject = single ? single.text.replace(/[.!]$/, '').slice(0, 90) : `Tienes ${items.length} avisos nuevos en casesim`;
  const kinds = [...new Set(items.map((it) => it.kind))];
  const main = KINDS[kinds.length === 1 ? kinds[0] : null];
  const rows = items.map(({ kind, text, detail }) => {
    const k = KINDS[kind];
    return `
    <tr><td style="padding:0 0 10px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td style="background:${C.surface2};border:1px solid ${C.line};border-left:3px solid ${k.color};border-radius:12px;padding:14px 16px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${k.color};margin-bottom:4px;">${esc(k.label)}</div>
          <div style="font-size:15px;line-height:1.5;color:${C.text};">${esc(text)}</div>
          ${detail ? `<div style="margin-top:10px;padding:10px 12px;background:${C.bg};border-radius:8px;font-size:14px;line-height:1.6;color:${C.soft};">${lines(detail)}</div>` : ''}
        </td></tr>
      </table>
    </td></tr>`;
  }).join('');
  const cta = main ? [main.action, url(main.path)] : ['Ir a casesim', url('/')];
  return {
    subject,
    tag: 'notices',
    html: layout({
      preheader: single ? single.text : `${items.length} cosas han pasado mientras no estabas.`,
      reason: 'Te llega porque tienes activados los avisos por correo y no estabas en la web cuando pasó.',
      unsubscribe,
      content: `${eyebrow('Mientras no estabas')}${h1(single ? `Hola, ${username}` : `${username}, tienes ${items.length} avisos`)}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 10px;">${rows}</table>
        ${button(...cta)}`,
    }),
    text: `Hola, ${username}:\n\nMientras no estabas en casesim:\n\n${items.map((it) => `· [${KINDS[it.kind].label}] ${it.text}${it.detail ? `\n  «${it.detail.replace(/\n/g, '\n   ')}»` : ''}`).join('\n')}\n\n${cta[1]}${footText(unsubscribe)}`,
  };
}

/* ---------- Páginas que se abren desde los correos ---------- */
// form: { action, label } para confirmar con un botón (no con solo abrir el enlace)
function page({ title, text, tone = 'good', form, button: btn = ['Ir a casesim', url('/')] }) {
  const color = { good: C.win, bad: C.covert, info: C.accent }[tone];
  const action = form
    ? `<form method="post" action="${esc(form.action)}" style="margin:8px 0 0;"><button style="cursor:pointer;border:0;border-radius:10px;background:${C.accent};color:${C.onAccent};font:700 15px ${FONT};padding:13px 24px;">${esc(form.label)}</button></form>`
    : `<a href="${esc(btn[1])}" style="display:inline-block;margin-top:8px;border-radius:10px;background:${C.accent};color:${C.onAccent};font:700 15px ${FONT};padding:13px 24px;text-decoration:none;">${esc(btn[0])}</a>`;
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} · casesim</title>
<style>
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:24px; box-sizing:border-box;
    background:${C.bg}; color:${C.text}; font-family:${FONT}; color-scheme:dark; }
  body::before { content:''; position:fixed; inset:0; z-index:-1;
    background: radial-gradient(55vmax 45vmax at 8% 0%, ${C.restricted}55, transparent 70%), radial-gradient(50vmax 42vmax at 96% 8%, ${C.milspec}50, transparent 70%),
      radial-gradient(46vmax 38vmax at 4% 100%, ${C.accent}38, transparent 70%); }
  .card { width:min(440px,100%); background:${C.surface}; border:1px solid ${C.line}; border-radius:16px; padding:32px; text-align:center; }
  .mark { width:46px; height:46px; margin:0 auto 18px; border-radius:50%; display:flex; align-items:center; justify-content:center;
    font-size:22px; font-weight:700; background:${color}22; color:${color}; }
  h1 { font-size:22px; margin:0 0 10px; }
  p { margin:0 0 18px; color:${C.muted}; line-height:1.6; }
</style>
</head>
<body>
  <main class="card">
    <div class="mark">${tone === 'good' ? '✓' : tone === 'bad' ? '!' : '✉'}</div>
    <h1>${esc(title)}</h1>
    <p>${esc(text)}</p>
    ${action}
  </main>
</body>
</html>`;
}

module.exports = { verify, welcome, reset, passwordChanged, emailChanged, newDevice, blocked, madeAdmin, newSuggestion, transferReceived, digest, page, KINDS };
