// Ruleta horizontal de apertura de cajas
import { RARITY, esc, randItem, tick } from './core.js';

const REEL_LEN = 64;
const WIN_INDEX = 56;

function fillerItem(box) {
  // Relleno con las mismas probabilidades que el sorteo real
  let r = Math.random() * 100;
  for (const o of box.odds) {
    if (r < o.chance) return o.rarity === 'gold' ? { rarity: 'gold' } : randItem(box.items.filter((i) => i.rarity === o.rarity));
    r -= o.chance;
  }
  return randItem(box.items);
}
function reelItemHTML(it, box) {
  const color = RARITY[it.rarity].color;
  // Los especiales raros salen tapados hasta que la ruleta para
  const [img, name] = it.rarity === 'gold' ? [box.rareImage || box.image, '★ Objeto raro'] : [it.image, it.name];
  return `<div class="reel-item" style="--c:${color}"><img src="${esc(img)}" alt=""><span>${esc(name)}</span></div>`;
}

export function idleReels(container, box, n) {
  container.classList.toggle('multi', n > 1);
  container.innerHTML = Array.from({ length: n }, () => `
    <div class="reel"><div class="strip">${Array.from({ length: 16 }, () => reelItemHTML(fillerItem(box), box)).join('')}</div></div>`).join('');
  container.querySelectorAll('.strip').forEach((s) => {
    const w = s.firstElementChild.offsetWidth + 6;
    s.style.transform = `translateX(${s.parentElement.clientWidth / 2 - (8 * w + w / 2)}px)`;
  });
}

export async function spinReel(reel, box, winner, duration, withTicks) {
  const items = Array.from({ length: REEL_LEN }, (_, i) => (i === WIN_INDEX ? winner : fillerItem(box)));
  reel.classList.remove('done');
  reel.innerHTML = `<div class="strip">${items.map((it) => reelItemHTML(it, box)).join('')}</div>`;
  const strip = reel.firstElementChild;
  const w = strip.firstElementChild.offsetWidth + 6;
  const reelW = reel.clientWidth;
  const jitter = (Math.random() - 0.5) * w * 0.8;
  const target = reelW / 2 - (WIN_INDEX * w + w / 2) - jitter;

  const anim = strip.animate(
    [{ transform: 'translateX(0)' }, { transform: `translateX(${target}px)` }],
    { duration, easing: 'cubic-bezier(0.08, 0.6, 0.12, 1)', fill: 'forwards' },
  );
  if (withTicks) {
    let last = -1;
    const loop = () => {
      if (anim.playState !== 'running' || !strip.isConnected) return;
      const x = new DOMMatrix(getComputedStyle(strip).transform).m41;
      const idx = Math.floor((reelW / 2 - x) / w);
      if (idx !== last) { last = idx; tick(); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  await anim.finished;
  strip.style.transform = `translateX(${target}px)`;
  anim.cancel();
  const win = strip.children[WIN_INDEX];
  if (winner.rarity === 'gold') {
    win.querySelector('img').src = winner.image;
    win.querySelector('span').textContent = winner.name;
  }
  win.classList.add('win');
  reel.classList.add('done');
}
