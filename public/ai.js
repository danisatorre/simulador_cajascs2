// Asistente con IA: un desplegable abajo a la derecha, junto al chat, para preguntar
// dudas sobre la web. Se puede usar sin cuenta. La conversación dura lo que la pestaña.
import { $, esc, api, post, prefs, savePrefs } from './core.js';

const KEPT = 12; // mensajes que se le recuerdan a la IA
const STORE = 'ai-history';
const HELLO = 'Hola, soy el asistente de casesim. Pregúntame cómo funciona cualquier parte de la web: cajas, juegos, clanes, niveles…';

const panel = $('#ai-panel');
const toggle = $('#ai-toggle');
const list = $('#ai-list');
const form = $('#ai-form');
const input = $('#ai-input');

let history = []; // [{ role: user | model, text }]
try { history = JSON.parse(sessionStorage.getItem(STORE)) || []; } catch { /* sin almacenamiento */ }
const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify(history.slice(-KEPT))); } catch { /* sin almacenamiento */ } };

// Texto plano con **negrita** y listas de «- »
const format = (text) => esc(text)
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/^\s*[-*] /gm, '• ')
  .replace(/\n/g, '<br>');
const bubble = ({ role, text }, cls = '') => `<div class="ai-msg ${role === 'user' ? 'mine' : ''} ${cls}"><p>${format(text)}</p></div>`;
function draw() {
  list.innerHTML = bubble({ role: 'model', text: HELLO }) + history.map((m) => bubble(m)).join('');
  list.scrollTop = list.scrollHeight;
}

function open(on) {
  panel.hidden = !on;
  toggle.setAttribute('aria-expanded', on);
  if (on) list.scrollTop = list.scrollHeight;
}
function setOpen(on) {
  open(on);
  prefs.ai = on;
  savePrefs();
  if (!on) { toggle.focus(); return; }
  // Solo uno de los dos desplegables a la vez (public/chat.js)
  document.dispatchEvent(new CustomEvent('side-panel', { detail: 'ai' }));
  if (matchMedia('(hover: hover)').matches) input.focus();
}
document.addEventListener('side-panel', (e) => { if (e.detail !== 'ai' && !panel.hidden) { open(false); prefs.ai = false; savePrefs(); } });
toggle.addEventListener('click', () => setOpen(panel.hidden));
$('#ai-close').addEventListener('click', () => setOpen(false));
$('#ai-clear').addEventListener('click', () => { history = []; save(); draw(); input.focus(); });
panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const question = input.value.trim();
  const btn = $('button', form);
  if (!question || btn.disabled) return;
  btn.disabled = true;
  input.value = '';
  list.insertAdjacentHTML('beforeend', bubble({ role: 'user', text: question }) + bubble({ role: 'model', text: 'Pensando…' }, 'waiting'));
  list.scrollTop = list.scrollHeight;
  try {
    const page = location.hash.replace(/^#\/?/, '').split('/')[0] || 'inicio';
    const { answer } = await post('/api/ai/ask', { question, history: history.slice(-KEPT), page });
    history.push({ role: 'user', text: question }, { role: 'model', text: answer });
    save();
    draw();
  } catch (err) {
    list.querySelector('.waiting')?.remove();
    list.insertAdjacentHTML('beforeend', bubble({ role: 'model', text: err.message || 'No se ha podido preguntar a la IA' }, 'error'));
    list.scrollTop = list.scrollHeight;
    if (!input.value) input.value = question;
  } finally {
    btn.disabled = false;
  }
});

draw();
open(Boolean(prefs.ai) && !prefs.chat);
// Si el servidor no tiene la IA configurada, se avisa y no se deja preguntar
api('/api/ai').then(({ enabled }) => {
  form.hidden = !enabled;
  $('#ai-off').hidden = enabled;
}).catch(() => {});
