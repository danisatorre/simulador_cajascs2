// Ventana para ver un objeto en 3D, con su float y su patrón, y abrirlo en CS2.
// El 3D es el visor de ChainSkins incrustado: https://3d.chainskins.net/api
import { $, RARITY, rarityLabel, esc, api, fullName, gemBadge, showError } from './core.js';

const ORIGIN = 'https://3d.chainskins.net';
const PATIENCE = 15000; // si en este tiempo ni ha arrancado, se da por caído

const dialog = document.createElement('dialog');
dialog.className = 'viewer';
dialog.setAttribute('aria-labelledby', 'viewer-title');
document.body.append(dialog);
let patience;
let request = 0;

const close = () => dialog.close();
dialog.addEventListener('close', () => {
  clearTimeout(patience);
  dialog.innerHTML = ''; // al quitar el visor deja de gastar memoria y gráfica
});
dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('[data-close]')) close(); });
// Que Esc no cierre también lo que haya debajo
dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });

const frame = () => $('iframe', dialog);
const tell = (message) => frame()?.contentWindow.postMessage(message, ORIGIN);
function fail() {
  clearTimeout(patience);
  frame()?.remove();
  $('.viewer-stage', dialog).classList.remove('ready');
  $('[data-turn]', dialog).hidden = true;
  $('.viewer-status', dialog).textContent = 'El modelo 3D de este objeto no está disponible.';
}
window.addEventListener('message', (e) => {
  if (e.origin !== ORIGIN || !frame() || e.source !== frame().contentWindow) return;
  const { type, key } = e.data;
  if (type === 'cs3d:ready') clearTimeout(patience);
  if (type === 'cs3d:loaded') {
    $('.viewer-stage', dialog).classList.add('ready');
    $('[data-turn]', dialog).hidden = dialog.dataset.type !== 'skin';
  }
  if (type === 'cs3d:error') fail();
  if (type === 'cs3d:key' && key === 'Escape') close();
});

function draw(it) {
  const details = [
    it.wear && `<span class="badge wear">${esc(it.wear)}</span>`,
    it.phase && `<span class="badge wear">${esc(it.phase)}</span>`,
    it.gem && gemBadge(it),
  ].filter(Boolean).join('');
  dialog.dataset.type = it.type;
  dialog.innerHTML = `
    <header>
      <div>
        <small style="color:${RARITY[it.rarity].color}">${esc(rarityLabel(it))}</small>
        <h2 id="viewer-title">${esc(fullName(it))}</h2>
      </div>
      <button class="btn ghost small" data-close autofocus>Cerrar</button>
    </header>
    <div class="viewer-stage">
      <img src="${esc(it.image)}" alt="${esc(it.name)}">
      <p class="viewer-status" role="status">Cargando el modelo 3D…</p>
      <iframe src="${ORIGIN}/embed?ui=0&side=${it.side}&inspect=${it.hex}" title="Modelo 3D" allow="fullscreen" referrerpolicy="no-referrer"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"></iframe>
    </div>
    ${details ? `<div class="viewer-details">${details}</div>` : ''}
    ${it.float != null ? `
      <div class="float-bar"><i style="left:${(it.float * 100).toFixed(2)}%"></i></div>
      <p class="muted">${it.example ? `Ejemplo con float ${it.float.toFixed(4)}: la que te toque tendrá el suyo y su propio patrón.` : `Float ${it.float.toFixed(9)} · Patrón ${it.pattern}`}</p>` : ''}
    <footer>
      <button class="btn ghost" data-turn hidden>Ver la otra cara</button>
      <div class="viewer-game">
        <a class="btn primary" href="${esc(it.link)}">Ver en CS2</a>
        <small class="muted">Necesitas Steam y CS2. Si el juego estaba cerrado, espera a que salga el menú y vuelve a pulsar.</small>
      </div>
    </footer>`;
  let { side } = it;
  $('[data-turn]', dialog).addEventListener('click', () => {
    side = side === 'front' ? 'back' : 'front';
    tell({ type: 'cs3d:set', options: { side } });
  });
  dialog.showModal();
  patience = setTimeout(fail, PATIENCE);
}

async function open(query) {
  const id = ++request;
  try {
    const item = await api(`/api/inspect?${query}`);
    if (id === request && !dialog.open) draw(item);
  } catch (err) { showError(err); }
}

// Todas las tarjetas llevan un botón [data-view]. Si la tarjeta no sirve para elegir la skin,
// vale pulsar en cualquier parte. Se mira antes que la propia vista (capture) para que el
// botón no la seleccione también.
document.addEventListener('click', (e) => {
  let btn = e.target.closest('[data-view]');
  if (!btn && !e.target.closest('button, a, .clickable')) btn = e.target.closest('.item, .reveal')?.querySelector('[data-view]');
  if (!btn) return;
  e.stopPropagation();
  open(btn.dataset.view);
}, true);
window.addEventListener('hashchange', () => { request++; if (dialog.open) close(); });
