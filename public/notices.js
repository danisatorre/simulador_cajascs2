// Avisos personales del servidor (lib/notices.js): se preguntan cada poco y al volver a la pestaña
import { user, post, toast, refreshUser } from './core.js';

const EVERY = 20000;

async function check() {
  if (!user || document.hidden) return;
  try {
    const texts = await post('/api/notices');
    texts.forEach((text) => toast(text, 'good', 8000));
    if (texts.length) await refreshUser(); // muchos traen saldo
  } catch { /* ya saldrán la próxima vez */ }
}
setInterval(check, EVERY);
document.addEventListener('visibilitychange', check);
window.addEventListener('hashchange', check);
setTimeout(check, 1500);
