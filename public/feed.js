// Panel de la izquierda: lo que saca cada usuario en el momento, en todas las vistas
import { $, RARITY, esc, euro, fullName, priceText, gemBadge } from './core.js';
import { onPanel } from './panels.js';

const SIZE = 40;
const ICONS = { Crash: '📈', Plinko: '🔻', Ruleta: '🎡', Bote: '💰', Batalla: '⚔️', Upgrader: '⬆️', 'Hi-Lo': '🃏', Gallina: '🐔', Torneo: '🏆', 'Skin buscada': '🎯' };

const list = $('#feed-list');
const known = new Set();

function row({ id, userId, username, game, note, item, amount, win }, fresh) {
  const value = item ? priceText(item) : amount == null ? '' : euro(amount);
  const tone = win == null ? '' : win ? 'good' : 'bad';
  return `
    <a class="feed-row ${item?.rarity === 'gold' || item?.gem ? 'gold' : ''} ${fresh ? 'fresh' : ''}" href="#/user/${esc(userId)}" data-id="${esc(id)}" style="--c:${item ? RARITY[item.rarity].color : 'var(--line)'}">
      ${item ? `<img src="${esc(item.image)}" alt="">` : `<i aria-hidden="true">${ICONS[game] || '🎲'}</i>`}
      <span class="feed-text">
        <b>${esc(username)}</b>
        ${item ? `<span title="${esc(fullName(item))}">${esc(fullName(item))}</span>` : ''}
        ${item ? gemBadge(item) : ''}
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

onPanel('feed', draw);
