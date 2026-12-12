import {
  $, app, esc, euro, percent, post, load, setUser, run, itemPicker, itemCard, fullName, showReveal, revealSound, showError,
} from '../core.js';

export async function contract() {
  app.innerHTML = `
    <div class="page-head"><div>
      <h1>Contratos de mejora</h1>
      <p>10 skins del mismo grado por una del grado superior, o 5 encubiertas por un cuchillo o unos guantes. No se mezclan StatTrak™ y normales.</p>
    </div></div>
    <div class="columns">
      <section><h2>Tus skins</h2><div id="mine"></div></section>
      <section class="panel sticky">
        <h2>Contrato</h2>
        <div class="slots" id="slots"></div>
        <div id="summary"></div>
        <button class="btn primary big wide" id="sign" disabled>Firmar contrato</button>
        <div id="outcomes"></div>
      </section>
    </div>`;

  const sizeOf = (list) => list[0]?.contractSize || 10;
  let picker;
  let request = 0;
  const draw = async () => {
    const chosen = picker.selected;
    const size = sizeOf(chosen);
    const id = ++request;
    $('#sign').disabled = true;
    $('#slots').innerHTML = Array.from({ length: size }, (_, i) => (chosen[i]
      ? `<button class="slot" data-i="${i}" title="Quitar ${esc(fullName(chosen[i]))}"><img src="${esc(chosen[i].image)}" alt="${esc(chosen[i].name)}"></button>`
      : '<span class="slot"></span>')).join('');
    if (!chosen.length) {
      $('#summary').innerHTML = '<p class="muted">Elige una skin para ver qué puede salir. Las demás tendrán que ser del mismo grado.</p>';
      $('#outcomes').innerHTML = '';
      return;
    }
    const data = await load(post('/api/contract/preview', { uids: chosen.map((it) => it.uid) }));
    if (id !== request) return;
    $('#summary').innerHTML = `
      <dl class="facts">
        <div><dt>Valor de tus skins</dt><dd>${euro(data.cost)}</dd></div>
        <div><dt>Resultado medio</dt><dd>${euro(data.average)}</dd></div>
      </dl>`;
    const missing = size - chosen.length;
    $('#sign').disabled = missing > 0;
    $('#sign').textContent = missing ? `Faltan ${missing}` : 'Firmar contrato';
    $('#outcomes').innerHTML = `<h2>Puede salir</h2><div class="item-grid small">${data.outcomes.map((o) => itemCard(o, { cls: 'still', foot: `<div class="muted">${percent(o.chance)}</div>` })).join('')}</div>`;
  };
  const change = () => { if (picker) draw().catch(showError); };

  picker = await itemPicker($('#mine'), {
    max: sizeOf,
    allow: (it, chosen) => it.contractSize > 0 && (!chosen.length || (it.rarity === chosen[0].rarity && it.stattrak === chosen[0].stattrak)),
    onChange: change,
  });
  change();
  $('#slots').addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const { uid } = picker.selected[+b.dataset.i];
    $(`#mine [data-uid="${uid}"]`)?.click();
  });
  $('#sign').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    run(btn, async () => {
      const { prize, account } = await post('/api/contract', { uids: picker.selected.map((it) => it.uid) });
      setUser(account);
      if (!btn.isConnected) return;
      revealSound(prize.rarity);
      showReveal([prize], { onSold: () => btn.isConnected && picker.reload() });
      await picker.reload();
    }).then(() => { if (btn.isConnected) change(); });
  });
}
