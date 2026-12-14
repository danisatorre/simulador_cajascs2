// Datos de la cuenta: foto, nombre y contraseña
import { $, app, esc, euro, num, api, post, user, setUser, goLogin, toast, run, showError, avatar } from './core.js';

const SIDE = 256;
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
      <section class="panel">
        <h2>Datos de la cuenta</h2>
        <dl class="account-data">
          <dt>Correo</dt><dd>${esc(user.email)}</dd>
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
  drawPhoto();
}
