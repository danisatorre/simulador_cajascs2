// Panel de la izquierda: lo que saca cada usuario en el momento, en todas las vistas
import { $, RARITY, esc, euro, fullName, priceText } from './core.js';

const SIZE = 40;
const RETRY = 5000;
const ICONS = { Crash: '📈', Plinko: '🔻', Ruleta: '🎡', Bote: '💰', Batalla: '⚔️', Upgrader: '⬆️', 'Hi-Lo': '🃏', Gallina: '🐔' };

const list = $('#feed-list');
const known = new Set();

function row({ id, userId, username, game, note, item, amount, win }, fresh) {
  const value = item ? priceText(item) : amount == null ? '' : euro(amount);
  const tone = win == null ? '' : win ? 'good' : 'bad';
  return `
    <a class="feed-row ${item?.rarity === 'gold' ? 'gold' : ''} ${fresh ? 'fresh' : ''}" href="#/user/${esc(userId)}" data-id="${esc(id)}" style="--c:${item ? RARITY[item.rarity].color : 'var(--line)'}">
      ${item ? `<img src="${esc(item.image)}" alt="">` : `<i aria-hidden="true">${ICONS[game] || '🎲'}</i>`}
      <span class="feed-text">
        <b>${esc(username)}</b>
        ${item ? `<span title="${esc(fullName(item))}">${esc(fullName(item))}</span>` : ''}
        <small>${esc([game, note].filter(Boolean).join(' · '))}</small>
        ${value ? `<em class="${tone}">${value}</em>` : ''}
      </span>
    </a>`;
}

function draw(entries) {
  const first = !known.size;
  const added = entries.filter((e) => !known.has(e.id));
  list.insertAdjacentHTML('afterbegin', added.map((e) => row(e, !first)).join(''));
  added.forEach((e) => known.add(e.id));
  while (list.children.length > SIZE) {
    known.delete(list.lastElementChild.dataset.id);
    list.lastElementChild.remove();
  }
  $('#feed-empty').hidden = list.children.length > 0;
}

// Sin HTTP/2 el navegador solo admite 6 conexiones por web entre todas las pestañas:
// las que no se ven cierran la suya.
let source = null;
let retry;
function connect() {
  clearTimeout(retry);
  source?.close();
  source = null;
  if (document.hidden) return;
  source = new EventSource('/api/live/feed');
  source.onmessage = (e) => draw(JSON.parse(e.data));
  // Los cortes los reintenta solo el navegador, pero no las respuestas de error
  source.onerror = () => { if (source?.readyState === EventSource.CLOSED) retry = setTimeout(connect, RETRY); };
}
document.addEventListener('visibilitychange', connect);
connect();
