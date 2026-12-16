// Personaje de Mi vida dibujado en SVG. look: índices de cada opción (lib/life.js, LOOKS)
const SKIN = ['#f6d2b8', '#e9b48f', '#c98d62', '#9a6440', '#5e3b25'];
const HAIR = ['#1d1a17', '#4a2f1b', '#8b5a2b', '#d8b26a', '#b33a2a', '#9aa4ad'];
const TOP = ['#2f6fdf', '#d2453b', '#2e9d5b', '#f0a32a', '#7a4fd0', '#1f2430', '#e8e8e8', '#e0679c'];

// Color más oscuro, para sombras
function shade(hex, f = 0.75) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * f));
  return `rgb(${c.join(',')})`;
}

function body(top, color, skin) {
  const dark = shade(color);
  const shoulders = `<path d="M26 230 C26 178 58 156 100 156 C142 156 174 178 174 230 Z" fill="${color}"/>`;
  switch (top) {
    case 0: // sudadera con capucha
      return `<path d="M64 162 C70 140 130 140 136 162 L120 172 C112 164 88 164 80 172 Z" fill="${dark}"/>${shoulders}
        <path d="M84 160 Q100 178 116 160" fill="none" stroke="${dark}" stroke-width="5"/>
        <path d="M92 170 v20 M108 170 v20" stroke="#eee" stroke-width="2.5" stroke-linecap="round"/>
        <rect x="76" y="198" width="48" height="22" rx="6" fill="${dark}"/>`;
    case 1: // camiseta
      return `${shoulders}<path d="M84 156 Q100 176 116 156" fill="${skin}"/>`;
    case 2: // camisa
      return `${shoulders}<path d="M86 154 L100 176 L114 154 Z" fill="${skin}"/>
        <path d="M84 152 L100 178 L92 186 L78 160 Z M116 152 L100 178 L108 186 L122 160 Z" fill="#f4f4f4"/>
        <circle cx="100" cy="194" r="2.2" fill="${dark}"/><circle cx="100" cy="210" r="2.2" fill="${dark}"/>`;
    default: // traje
      return `${shoulders}<path d="M84 156 L100 214 L116 156 Z" fill="#f4f4f4"/>
        <path d="M96 168 L104 168 L106 200 L100 210 L94 200 Z" fill="#b3202a"/>
        <path d="M80 158 L100 214 L88 214 L70 168 Z M120 158 L100 214 L112 214 L130 168 Z" fill="${dark}"/>`;
  }
}

function hairBack(hair, color) {
  if (hair === 2) return `<path d="M58 84 C56 40 144 40 142 84 L148 166 C130 176 70 176 52 166 Z" fill="${color}"/>`;
  return '';
}
function hairFront(hair, color, cap) {
  switch (hair) {
    case 0: return `<path d="M62 86 C60 46 140 46 138 86 C126 66 74 66 62 86 Z" fill="${color}" opacity=".55"/>`;
    case 1: return `<path d="M60 92 C54 44 92 38 104 40 C132 42 146 58 140 92 C132 70 116 62 100 64 C86 62 70 70 60 92 Z" fill="${color}"/>`;
    case 2: return `<path d="M58 100 C52 46 92 38 104 40 C134 42 148 60 142 100 C134 72 118 60 98 64 C82 64 66 74 58 100 Z" fill="${color}"/>`;
    case 3: return [[66, 70], [78, 56], [94, 50], [110, 50], [125, 57], [135, 70], [62, 86], [139, 86], [86, 60], [102, 58], [118, 62]]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="${color}"/>`).join('');
    case 4: return `<path d="M64 84 C62 56 138 56 136 84 C124 70 76 70 64 84 Z" fill="${color}" opacity=".45"/>
      <path d="M90 66 C88 40 94 22 100 14 C106 22 112 40 110 66 Z" fill="${color}"/>`;
    default: // gorra
      return `<path d="M58 80 C58 36 142 36 142 80 Z" fill="${cap}"/><path d="M58 80 C80 72 120 72 142 80 L172 84 C160 90 120 88 58 86 Z" fill="${shade(cap, 0.6)}"/>
        <circle cx="100" cy="42" r="4" fill="${shade(cap, 0.6)}"/>`;
  }
}

function extra(id, skin) {
  switch (id) {
    case 1: return `<g fill="none" stroke="#222" stroke-width="3"><circle cx="85" cy="94" r="11"/><circle cx="115" cy="94" r="11"/><path d="M96 94 h8 M74 92 l-10 -3 M126 92 l10 -3"/></g>`;
    case 2: return `<g fill="#111"><rect x="72" y="86" width="26" height="16" rx="6"/><rect x="102" y="86" width="26" height="16" rx="6"/></g>
      <path d="M98 92 h4 M72 90 l-8 -2 M128 90 l8 -2" stroke="#111" stroke-width="3"/><path d="M77 90 l8 0" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>`;
    case 3: return `<path d="M58 96 C54 34 146 34 142 96" fill="none" stroke="#222" stroke-width="7"/>
      <rect x="50" y="84" width="16" height="28" rx="7" fill="#222"/><rect x="134" y="84" width="16" height="28" rx="7" fill="#222"/>
      <rect x="53" y="90" width="5" height="16" rx="2" fill="#e4ae39"/><rect x="142" y="90" width="5" height="16" rx="2" fill="#e4ae39"/>
      <path d="M58 110 C62 126 74 128 84 124" fill="none" stroke="#222" stroke-width="3"/><circle cx="85" cy="124" r="3.5" fill="#222"/>`;
    case 4: return `<path d="M78 160 Q100 196 122 160" fill="none" stroke="#e4ae39" stroke-width="4" stroke-dasharray="5 2"/><circle cx="100" cy="182" r="6" fill="#e4ae39"/>`;
    default: return '';
  }
}

export function characterSVG(look, { cls = '', title = '' } = {}) {
  const skin = SKIN[look.skin] || SKIN[0];
  const hair = HAIR[look.hairColor] || HAIR[0];
  const top = TOP[look.topColor] || TOP[0];
  const face = shade(skin, 0.85);
  return `<svg class="character ${cls}" viewBox="0 0 200 230" role="img" aria-label="${title || 'Personaje'}">
    ${hairBack(look.hair, hair)}
    <rect x="87" y="120" width="26" height="42" rx="8" fill="${face}"/>
    ${body(look.top, top, skin)}
    <circle cx="61" cy="98" r="9" fill="${face}"/><circle cx="139" cy="98" r="9" fill="${face}"/>
    <ellipse cx="100" cy="92" rx="39" ry="45" fill="${skin}"/>
    ${look.hair === 5 ? '' : `<path d="M78 80 q7 -5 14 0 M108 80 q7 -5 14 0" fill="none" stroke="${hair}" stroke-width="3.5" stroke-linecap="round"/>`}
    <circle cx="85" cy="94" r="4.2" fill="#222"/><circle cx="115" cy="94" r="4.2" fill="#222"/>
    <circle cx="86.5" cy="92.5" r="1.3" fill="#fff"/><circle cx="116.5" cy="92.5" r="1.3" fill="#fff"/>
    <path d="M100 98 q-4 10 0 12" fill="none" stroke="${face}" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M88 116 Q100 126 112 116" fill="none" stroke="#5a2b22" stroke-width="3" stroke-linecap="round"/>
    ${hairFront(look.hair, hair, top)}
    ${extra(look.extra, skin)}
  </svg>`;
}
