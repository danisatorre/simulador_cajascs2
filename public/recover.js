// Contraseña olvidada: pedir el enlace por correo (#/forgot) y elegir una nueva con él (#/reset/<token>)
import { $, app, esc, post, setUser, toast } from './core.js';

const error = (err) => {
  $('#auth-error').textContent = err.message;
  $('#auth-error').hidden = false;
};

export function forgot() {
  app.innerHTML = `
    <form class="auth" id="auth">
      <h1>¿Has olvidado la contraseña?</h1>
      <p class="muted">Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una nueva.</p>
      <label>Correo<input class="input" name="email" type="email" autocomplete="email" maxlength="254" required></label>
      <p class="auth-error" id="auth-error" role="alert" hidden></p>
      <button class="btn primary big">Enviar enlace</button>
      <p class="muted"><a href="#/login">Volver a iniciar sesión</a></p>
    </form>`;
  const form = $('#auth');
  form.email.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button', form);
    btn.disabled = true;
    $('#auth-error').hidden = true;
    try {
      const email = form.email.value.trim();
      await post('/api/auth/forgot', { email });
      form.innerHTML = `
        <h1>Mira tu correo</h1>
        <p class="muted">Si <b>${esc(email)}</b> tiene una cuenta, te llegará en unos minutos un enlace para elegir una contraseña nueva. Caduca en 1 hora.</p>
        <p class="muted">¿No te llega? Mira en la carpeta de spam o <a href="#/forgot" id="again">pídelo otra vez</a>.</p>
        <a class="btn primary big" href="#/login">Volver a iniciar sesión</a>`;
      $('#again').addEventListener('click', (ev) => { ev.preventDefault(); forgot(); });
    } catch (err) {
      error(err);
      btn.disabled = false;
    }
  });
}

export function reset(token) {
  app.innerHTML = `
    <form class="auth" id="auth">
      <h1>Elige una contraseña nueva</h1>
      <p class="muted">Se cerrará la sesión en todos tus dispositivos y entrarás con la nueva.</p>
      <label>Contraseña nueva<input class="input" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" placeholder="Mínimo 8 caracteres" required></label>
      <label>Repítela<input class="input" name="repeat" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
      <p class="auth-error" id="auth-error" role="alert" hidden></p>
      <button class="btn primary big">Cambiar contraseña</button>
      <p class="muted">¿El enlace ha caducado? <a href="#/forgot">Pide otro</a>.</p>
    </form>`;
  const form = $('#auth');
  form.password.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { password, repeat } = Object.fromEntries(new FormData(form));
    if (password !== repeat) { error(new Error('Las contraseñas no coinciden')); return; }
    const btn = $('button', form);
    btn.disabled = true;
    $('#auth-error').hidden = true;
    try {
      const data = await post('/api/auth/reset', { token, password });
      setUser(data.user);
      location.hash = '#/';
      toast('Contraseña cambiada. ¡Ya estás dentro!', 'good');
    } catch (err) {
      error(err);
      btn.disabled = false;
    }
  });
}
