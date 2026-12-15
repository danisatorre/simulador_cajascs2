// Aviso de los administradores a todos (lib/broadcast.js): a pantalla completa, en todas las
// vistas y también sin sesión. Cada aviso sale una vez; si lo retiran, se cierra solo.
import { $, alertSound } from './core.js';
import { onPanel } from './panels.js';

const SEEN = 'broadcast-seen';
const box = $('#broadcast');
let shown = null; // id del aviso en pantalla
let before = null; // lo que tenía el foco antes del aviso

const seen = () => { try { return localStorage.getItem(SEEN); } catch { return null; } };
const time = (at) => new Date(at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

function close() {
  if (shown) try { localStorage.setItem(SEEN, shown); } catch { /* sin almacenamiento */ }
  shown = null;
  box.hidden = true;
  before?.focus?.();
}
function show(notice) {
  if (shown === notice.id) return;
  shown = notice.id;
  $('#broadcast-text').textContent = notice.text;
  $('#broadcast-meta').textContent = `${notice.by} · ${time(notice.at)}`;
  if (box.hidden) before = document.activeElement;
  box.hidden = false;
  $('#broadcast-ok').focus();
  alertSound();
}

$('#broadcast-ok').addEventListener('click', close);
box.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') close();
  if (e.key === 'Tab') { e.preventDefault(); $('#broadcast-ok').focus(); } // el foco no se escapa detrás
});
onPanel('broadcast', ({ notice }) => {
  if (notice && notice.id !== seen()) show(notice);
  else if (!notice && shown) { shown = null; box.hidden = true; } // lo han retirado
});
