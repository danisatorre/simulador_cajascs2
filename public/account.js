// Datos de la cuenta: foto, nombre, contraseña, correo y avisos por correo
import { $, app, esc, euro, num, api, post, user, setUser, goLogin, toast, run, showError, avatar } from './core.js';

const SIDE = 256;
const MAIL_PREFS = {
  suggestions: ['Respuestas a mis sugerencias', 'Cuando un administrador responde o revisa una idea tuya.'],
  market: ['Ventas en el mercado', 'Cuando alguien compra una skin que tenías a la venta.'],
  clans: ['Cambios en mi clan', 'Si te expulsan, te dan permisos, pasas a ser el líder o retan a tu clan.'],
  farm: ['Granja de criptos llena', 'Cuando se llena y deja de producir hasta que la recoges.'],
  transfers: ['Saldo que me envían', 'Cuando otro jugador te manda saldo.'],
};
// Recorta la imagen al cuadrado central y la reduce
async function toAvatar(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('No se ha podido leer esa imagen. Prueba con un JPG o un PNG.'); });
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement('canvas');
  canvas.width = SIDE; canvas.height = SIDE;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1c1f26'; // fondo para las transparentes
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
  return new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.85); });
}
export const uploadAvatar = (blob) => api('/api/account/avatar', { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob });

// Avisa con la foto ya reducida cada vez que se elige un archivo
export function onAvatarPick(input, fn) {
  input.addEventListener('change', async () => {
    const [file] = input.files;
    input.value = ''; // permite volver a elegir la misma
    if (!file) return;
    try { await fn(await toAvatar(file)); } catch (err) { showError(err); }
  });
}

export function account() {
  if (!user) { goLogin(); return; }
  app.innerHTML = `
    <div class="page-head"><div><h1>Mi cuenta</h1><p>Tu nombre y tu foto son públicos. Tu correo solo lo ves tú.</p></div></div>
    <div class="account-grid">
      <section class="panel form">
        <h2>Perfil</h2>
        <div class="avatar-edit">
          <div id="photo"></div>
          <div class="toolbar">
            <label class="btn ghost small">Cambiar foto<input type="file" id="file" accept="image/*" class="sr-only"></label>
            <button class="btn ghost small" id="remove-photo">Quitar foto</button>
          </div>
        </div>
        <form id="name-form" class="form">
          <label>Nombre de usuario<input class="input" name="username" autocomplete="nickname" minlength="3" maxlength="20" value="${esc(user.username)}" required></label>
          <button class="btn primary">Guardar nombre</button>
        </form>
      </section>
      <section class="panel form">
        <h2>Cambiar contraseña</h2>
        <form id="password-form" class="form">
          <input type="email" autocomplete="username" value="${esc(user.email)}" hidden>
          <label>Contraseña actual<input class="input" name="current" type="password" autocomplete="current-password" maxlength="128" required></label>
          <label>Contraseña nueva<input class="input" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" placeholder="Mínimo 8 caracteres" required></label>
          <label>Repite la contraseña nueva<input class="input" name="repeat" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
          <button class="btn primary">Cambiar contraseña</button>
        </form>
        <p class="muted">Se cerrará la sesión en tus otros dispositivos.</p>
      </section>
      <section class="panel form" id="mail-panel"></section>
      <section class="panel form">
        <h2>Avisos por correo</h2>
        <p class="muted">Solo te llegan si no estás en la web en ese momento, juntos en un correo y como mucho uno cada 3 horas. Los avisos de seguridad de tu cuenta te llegan siempre.</p>
        <div class="mail-prefs" id="mail-prefs">
          ${Object.entries(MAIL_PREFS).map(([key, [label, help]]) => `
            <label class="toggle"><input type="checkbox" name="${key}" ${user.emailPrefs?.[key] !== false ? 'checked' : ''}><span><b>${label}</b><small>${help}</small></span></label>`).join('')}
        </div>
        <p class="muted" id="prefs-note"></p>
      </section>
      <section class="panel">
        <h2>Datos de la cuenta</h2>
        <dl class="account-data">
          <dt>Cuenta creada</dt><dd>${new Date(user.createdAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}</dd>
          <dt>Saldo</dt><dd>${euro(user.balance)}</dd>
          <dt>Nivel</dt><dd><a href="#/level">${num(user.level.level)}</a></dd>
          <dt>Skins en el inventario</dt><dd><a href="#/inventory">${user.inventoryCount}</a></dd>
          <dt>Perfil público</dt><dd><a href="#/collection">Ver mi colección</a></dd>
        </dl>
      </section>
    </div>`;

  const drawPhoto = () => {
    if (!$('#photo')) return;
    $('#photo').innerHTML = avatar(user, 'big');
    $('#remove-photo').hidden = !user.avatar;
  };
  onAvatarPick($('#file'), async (blob) => {
    setUser((await uploadAvatar(blob)).account);
    toast('Foto actualizada', 'good');
    drawPhoto();
  });
  $('#remove-photo').addEventListener('click', (e) => run(e.currentTarget, async () => {
    setUser((await api('/api/account/avatar', { method: 'DELETE' })).account);
    toast('Foto eliminada', 'good');
    drawPhoto();
  }));
  $('#name-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    run($('button', form), async () => {
      setUser((await post('/api/account/username', { username: form.username.value })).account);
      form.username.value = user.username;
      toast('Nombre actualizado', 'good');
      drawPhoto();
    });
  });
  $('#password-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const { current, password, repeat } = Object.fromEntries(new FormData(form));
    if (password !== repeat) { toast('Las contraseñas nuevas no coinciden', 'bad'); return; }
    run($('button', form), async () => {
      await post('/api/account/password', { current, password });
      form.reset();
      toast('Contraseña cambiada', 'good');
    });
  });
  drawMail();
  $('#mail-prefs').addEventListener('change', async (e) => {
    const input = e.target;
    input.disabled = true;
    try {
      setUser((await post('/api/account/email-prefs', { [input.name]: input.checked })).account);
      toast(input.checked ? 'Te avisaremos por correo' : 'Ya no te llegará ese aviso', 'good');
    } catch (err) {
      input.checked = !input.checked;
      showError(err);
    } finally { input.disabled = false; }
  });
  drawPhoto();
}

// Correo: si está confirmado, reenviar la confirmación y cambiarlo
function drawMail() {
  const panel = $('#mail-panel');
  if (!panel) return;
  panel.innerHTML = `
    <h2>Correo</h2>
    <div class="mail-status">
      <b>${esc(user.email)}</b>
      ${user.emailVerified ? '<span class="pill good">Confirmado</span>' : '<span class="pill off">Sin confirmar</span>'}
    </div>
    ${user.emailVerified ? '<p class="muted">Lo usamos para recuperar tu contraseña y para los avisos que elijas. Solo lo ves tú.</p>' : `
      <p class="muted">Confírmalo para poder recuperar la contraseña y recibir avisos. Te enviamos un enlace al registrarte; si no lo encuentras, mira en spam o pide otro.</p>
      <button class="btn ghost small" id="verify-again" type="button">Reenviar correo de confirmación</button>`}
    <form id="email-form" class="form">
      <label>Correo nuevo<input class="input" name="email" type="email" autocomplete="email" maxlength="254" required></label>
      <label>Contraseña actual<input class="input" name="password" type="password" autocomplete="current-password" maxlength="128" required></label>
      <button class="btn primary">Cambiar correo</button>
    </form>
    <p class="muted">Te enviaremos un enlace al correo nuevo para confirmarlo, y un aviso al anterior.</p>`;
  $('#prefs-note').textContent = user.emailVerified ? '' : 'Confirma tu correo para que te lleguen estos avisos.';
  $('#prefs-note').hidden = user.emailVerified;
  $('#verify-again')?.addEventListener('click', (e) => run(e.currentTarget, async () => {
    await post('/api/account/verify-email');
    toast(`Te hemos enviado el enlace a ${user.email}`, 'good', 6000);
  }));
  $('#email-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    run($('button', form), async () => {
      setUser((await post('/api/account/email', Object.fromEntries(new FormData(form)))).account);
      toast(`Correo cambiado. Confírmalo con el enlace que te hemos enviado a ${user.email}`, 'good', 8000);
      drawMail();
    });
  });
}
