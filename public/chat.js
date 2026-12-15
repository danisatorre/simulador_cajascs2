// Chat entre jugadores: un desplegable abajo a la derecha, en todas las vistas
import { $, esc, user, watchUser, post, prefs, savePrefs, run } from './core.js';
import { onPanel } from './panels.js';

const SIZE = 50;
const panel = $('#chat-panel');
const toggle = $('#chat-toggle');
const list = $('#chat-list');
const form = $('#chat-form');
const input = $('#chat-input');
const badge = $('#chat-unread');

const known = new Set();
let started = false;
let unread = 0;

const time = (at) => new Date(at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
// Sin userId: un aviso de la web
const row = ({ id, userId, username, text, at }) => (!userId ? `
  <div class="chat-row notice" data-id="${esc(id)}"><p>${esc(text)}</p></div>` : `
  <div class="chat-row ${userId === user?.id ? 'mine' : ''}" data-id="${esc(id)}" data-user="${esc(userId)}">
    <a href="#/user/${esc(userId)}">${esc(username)}</a> <time>${time(at)}</time>
    <p>${esc(text)}</p>
  </div>`);

const toEnd = () => { list.scrollTop = list.scrollHeight; };
function drawUnread() {
  badge.hidden = !unread;
  badge.textContent = unread > 9 ? '9+' : unread;
  toggle.setAttribute('aria-label', unread ? `Chat, ${unread} sin leer` : 'Chat');
}

function draw(messages) {
  const added = messages.filter((m) => !known.has(m.id));
  // Si se está leyendo más arriba, no se mueve; salvo que el mensaje sea propio
  const follow = list.scrollHeight - list.scrollTop - list.clientHeight < 40 || added.some((m) => m.userId === user?.id);
  list.insertAdjacentHTML('beforeend', added.map(row).join(''));
  added.forEach((m) => known.add(m.id));
  while (list.children.length > SIZE) {
    known.delete(list.firstElementChild.dataset.id);
    list.firstElementChild.remove();
  }
  $('#chat-empty').hidden = list.children.length > 0;
  if (!panel.hidden) { if (follow) toEnd(); } else if (started) {
    // Los que ya estaban al entrar en la web no cuentan como nuevos
    unread += added.filter((m) => m.userId && m.userId !== user?.id).length;
    drawUnread();
  }
  started = true;
}

function open(on) {
  panel.hidden = !on;
  toggle.setAttribute('aria-expanded', on);
  if (!on) return;
  unread = 0;
  drawUnread();
  toEnd();
}
function setOpen(on) {
  open(on);
  prefs.chat = on;
  savePrefs();
  if (!on) { toggle.focus(); return; }
  // Solo uno de los dos desplegables a la vez (public/ai.js)
  document.dispatchEvent(new CustomEvent('side-panel', { detail: 'chat' }));
  // En pantallas táctiles el foco abriría el teclado
  if (user && matchMedia('(hover: hover)').matches) input.focus();
}
toggle.addEventListener('click', () => setOpen(panel.hidden));
document.addEventListener('side-panel', (e) => { if (e.detail !== 'chat' && !panel.hidden) { open(false); prefs.chat = false; savePrefs(); } });
$('#chat-close').addEventListener('click', () => setOpen(false));
panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  run($('button', form), async () => {
    await post('/api/chat', { text });
    input.value = '';
  });
});

watchUser(() => {
  form.hidden = !user;
  $('#chat-login').hidden = Boolean(user);
  for (const el of list.children) el.classList.toggle('mine', Boolean(user) && el.dataset.user === user.id);
});
open(Boolean(prefs.chat));
onPanel('chat', draw);
