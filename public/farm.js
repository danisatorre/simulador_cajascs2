// Granja de criptos: produce saldo hasta llenarse, a las 24 horas
import { $, app, esc, euro, post, user, setUser, goLogin, onUser, every, toast, run, clock } from './core.js';

// Lo producido hasta ahora, contando el tiempo desde la última respuesta
function progress({ level, levels, mined, fullIn, fullTime }) {
  if (!level) return { mined: 0, left: 0, filled: 0 };
  const { daily } = levels[level - 1];
  const passed = Date.now() - user.at;
  const left = Math.max(0, fullIn - passed);
  return { mined: Math.min(daily, Math.floor((mined + (daily * Math.min(passed, fullIn)) / fullTime) * 100) / 100), left, filled: 1 - left / fullTime };
}
export const farmReady = () => Boolean(user?.farm.level) && !progress(user.farm).left;

export function farm() {
  if (!user) { goLogin(); return; }
  app.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Granja de criptos</h1>
        <p>Se paga una vez y produce saldo sola. A las 24 horas se llena y se para hasta que lo recoges.</p>
      </div>
    </div>
    <div class="level-cards">
      <section class="panel" id="farm-mine">
        <h2 id="farm-name"></h2>
        <div class="level-amount" id="farm-mined"></div>
        <div class="level-bar" id="farm-bar"><i></i></div>
        <p class="muted" id="farm-info"></p>
        <button class="btn primary" id="farm-collect">Recoger</button>
      </section>
      <section class="panel">
        <h2 id="farm-next"></h2>
        <div class="level-amount" id="farm-cost"></div>
        <p class="muted" id="farm-gain"></p>
        <button class="btn primary" id="farm-upgrade"></button>
      </section>
    </div>
    <section class="panel farm-coin" id="farm-coin">
      <h2>¿Qué minas?</h2>
      <p class="muted" id="farm-coin-info"></p>
      <div class="chips" id="farm-coins"></div>
    </section>
    <h2>Niveles de la granja</h2>
    <div class="farm-levels" id="farm-levels"></div>
    <p class="muted">Cada nivel se amortiza en 20 días recogiendo a diario. La granja no da experiencia y no se puede vender.</p>`;

  const coinOf = (id) => user.farm.coins.find((c) => c.id === id);
  const drawCoin = () => {
    const { level, coin, coins, coinFrom } = user.farm;
    const unlocked = level >= coinFrom;
    const now = coinOf(coin);
    $('#farm-coin-info').innerHTML = unlocked
      ? `Ahora minas <b>${now ? `${now.icon} ${esc(now.name)}` : 'euros'}</b>. Con una criptomoneda, al recoger lo producido se convierte en ella al precio del momento y con un extra, y va a tu cartera de <a href="#/life">Mi vida</a>, donde puedes venderla cuando quieras. Su precio sube y baja.`
      : `Desde el nivel ${coinFrom} podrás elegir minar una de las criptomonedas de <a href="#/life">Mi vida</a> en vez de euros, con un extra de hasta el 20 %.`;
    const html = [{ id: null, name: 'Euros', icon: '€', bonus: 0 }, ...coins].map((c) => `
      <button class="chip ${(c.id ?? null) === (coin ?? null) ? 'active' : ''}" data-coin="${c.id ?? ''}" ${unlocked ? '' : 'disabled'}>${c.icon} ${esc(c.name)}${c.bonus ? ` · +${Math.round(c.bonus * 100)} %` : ''}</button>`).join('');
    if ($('#farm-coins').dataset.html !== html) { $('#farm-coins').dataset.html = html; $('#farm-coins').innerHTML = html; }
  };
  $('#farm-coins').addEventListener('click', (e) => {
    const b = e.target.closest('[data-coin]'); if (!b || b.classList.contains('active')) return;
    const coin = b.dataset.coin || null;
    act(b, async () => {
      setUser((await post('/api/earn/farm/coin', { coin })).account);
      toast(coin ? `Ahora minas ${coinOf(coin).name}` : 'Ahora minas euros', 'good');
    });
  });

  let busy = false;
  const draw = () => {
    if (!user) return;
    const { farm: state } = user;
    const { level, levels } = state;
    const own = levels[level - 1];
    const next = levels[level];
    const { mined, left, filled } = progress(state);
    $('#farm-mine').hidden = !level;
    $('#farm-coin').hidden = !level;
    if (level) drawCoin();
    if (own) {
      const mining = coinOf(state.coin);
      $('#farm-name').textContent = own.name;
      $('#farm-mined').textContent = euro(mining ? mined * (1 + mining.bonus) : mined);
      if (mining) $('#farm-mined').insertAdjacentHTML('beforeend', ` <small class="muted">en ${mining.icon} ${esc(mining.symbol)}</small>`);
      $('#farm-bar i').style.width = `${filled * 100}%`;
      $('#farm-info').textContent = left ? `De ${euro(own.daily)} al día. Se llena en ${clock(left)}.` : 'Está llena y parada. Recoge para que siga produciendo.';
      $('#farm-collect').disabled = busy || !mined;
    }
    $('#farm-next').textContent = !next ? 'Granja al máximo' : level ? `Mejorar a ${next.name}` : 'Empieza tu granja';
    $('#farm-cost').textContent = next ? euro(next.cost) : '';
    $('#farm-gain').textContent = !next ? 'Has llegado al último nivel.'
      : level ? `Pasa de ${euro(own.daily)} a ${euro(next.daily)} al día. Al mejorar se cobra lo que haya producido y vuelve a llenarse desde cero.`
        : `${next.name}: produce hasta ${euro(next.daily)} cada 24 horas.`;
    $('#farm-upgrade').hidden = !next;
    if (next) {
      const missing = next.cost - user.balance - mined;
      $('#farm-upgrade').disabled = busy || missing > 0.001;
      $('#farm-upgrade').textContent = missing > 0.001 ? `Te faltan ${euro(missing)}` : level ? 'Mejorar' : 'Comprar';
    }
    $('#farm-levels').innerHTML = levels.map((l, i) => `
      <div class="farm-level ${i < level ? 'on' : ''} ${i === level - 1 && left ? 'mining' : ''}">
        <div class="farm-rack ${i >= 5 ? 'double' : ''}" aria-hidden="true">${'<i></i>'.repeat(i + 1)}</div>
        <b>${i + 1}. ${esc(l.name)}</b>
        <span>${euro(l.daily)} al día</span>
        <small class="muted">${i < level ? (i === level - 1 ? 'Tu granja' : 'Superado') : `${i ? '+' : ''}${euro(l.cost)}`}</small>
      </div>`).join('');
  };
  const act = async (btn, fn) => {
    busy = true;
    await run(btn, fn);
    busy = false;
    if ($('#farm-levels')) draw(); // run vuelve a activar el botón
  };
  $('#farm-collect').addEventListener('click', (e) => act(e.currentTarget, async () => {
    const { amount, coin, units, value, account } = await post('/api/earn/farm/collect');
    const mined = coin && coinOf(coin);
    setUser(account);
    toast(mined ? `Has minado ${units.toLocaleString('es-ES', { maximumFractionDigits: units < 1 ? 6 : 2 })} ${mined.symbol} (ahora valen ${euro(value)})` : `Has recogido ${euro(amount)}`, 'good');
  }));
  $('#farm-upgrade').addEventListener('click', (e) => {
    const { level, levels } = user.farm;
    const next = levels[level];
    if (!confirm(`¿${level ? 'Mejorar la granja a' : 'Comprar'} ${next.name} por ${euro(next.cost)}? No se puede vender después.`)) return;
    act(e.currentTarget, async () => {
      const { account } = await post('/api/earn/farm/upgrade', { level: level + 1 });
      setUser(account);
      toast(`${next.name}: ya produce ${euro(next.daily)} al día`, 'good');
    });
  });
  onUser(draw);
  every(1000, draw);
}
