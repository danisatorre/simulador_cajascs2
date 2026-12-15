// Sugerencias: ideas de los usuarios para la web. Los administradores las ven en su panel.
import { $, app, esc, api, post, user, load, toast, run } from './core.js';

const MAX = 1000;
export const STATUS = {
  pending: { label: 'Pendiente', cls: '' },
  done: { label: 'Añadida', cls: 'good' },
  rejected: { label: 'Descartada', cls: 'off' },
};
export const when = (at) => new Date(at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
// La respuesta de un administrador, si la hay
export const replyHTML = (r) => (r ? `
  <div class="suggestion-reply">
    <small><b>Respuesta de ${esc(r.by)}</b> · ${when(r.at)}</small>
    <p>${esc(r.text)}</p>
  </div>` : '');
const row = (s) => `
  <div class="suggestion">
    <p>${esc(s.text)}</p>
    <small class="muted">${when(s.createdAt)} · <span class="pill ${STATUS[s.status].cls}">${STATUS[s.status].label}</span></small>
    ${replyHTML(s.reply)}
  </div>`;

export async function suggestions() {
  app.innerHTML = '<p class="empty">Cargando…</p>';
  const data = user ? await load(api('/api/suggestions')) : null;
  app.innerHTML = `
    <div class="page-head"><div><h1>Sugerencias</h1><p>¿Echas algo en falta? Cuéntanos qué te gustaría que añadiéramos a la web: un juego, una caja, un cambio… Los administradores leen todas.</p></div></div>
    <div class="columns">
      ${user ? `<form class="panel form" id="suggest-form">
        <h2>Nueva sugerencia</h2>
        <label>Tu idea
          <textarea class="input" name="text" rows="6" minlength="10" maxlength="${MAX}" placeholder="Por ejemplo: un modo de batalla por equipos de 3 contra 3" required></textarea>
          <small class="muted"><span id="suggest-left">${MAX}</span> caracteres libres</small>
        </label>
        <button class="btn primary">Enviar sugerencia</button>
      </form>` : '<section class="panel"><h2>Nueva sugerencia</h2><p class="muted"><a href="#/login">Inicia sesión</a> para enviar una sugerencia.</p></section>'}
      <section class="panel">
        <h2>Tus sugerencias</h2>
        <div id="mine">${data?.suggestions.map(row).join('') || '<p class="muted">Todavía no has enviado ninguna.</p>'}</div>
      </section>
    </div>`;
  const form = $('#suggest-form');
  if (!form) return;
  const text = form.elements.text;
  text.addEventListener('input', () => { $('#suggest-left').textContent = MAX - text.value.length; });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run($('button', form), async () => {
      const added = await post('/api/suggestions', { text: text.value });
      toast('¡Gracias! Hemos recibido tu sugerencia', 'good');
      if (!form.isConnected) return;
      form.reset();
      $('#suggest-left').textContent = MAX;
      const mine = $('#mine');
      if (!mine.querySelector('.suggestion')) mine.innerHTML = '';
      mine.insertAdjacentHTML('afterbegin', row(added));
    });
  });
}
