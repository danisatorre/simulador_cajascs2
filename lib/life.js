// Mi vida: cada jugador tiene un personaje que quiere forrarse con lo que le apasiona, CS2 y las
// skins. Trabaja (lib/jobs.js, 8 horas al día como mucho), invierte en criptomonedas y se compra
// casas, coches y relojes. La casa, el coche y el reloj que usa suben lo que cobra en el trabajo.
// Nada de esto da experiencia ni cuenta como gasto, igual que la granja.
const crypto = require('crypto');
const { getDb } = require('./db');
const { dayKey } = require('./calendar');
const { UserError } = require('./errors');

/* ---------- Personaje ---------- */
// Cada opción se guarda como un índice de su lista
const LOOKS = {
  skin: ['#f6d2b8', '#e9b48f', '#c98d62', '#9a6440', '#5e3b25'],
  hair: ['Rapado', 'Corto', 'Largo', 'Rizado', 'Cresta', 'Gorra'],
  hairColor: ['#1d1a17', '#4a2f1b', '#8b5a2b', '#d8b26a', '#b33a2a', '#9aa4ad'],
  top: ['Sudadera', 'Camiseta', 'Camisa', 'Traje'],
  topColor: ['#2f6fdf', '#d2453b', '#2e9d5b', '#f0a32a', '#7a4fd0', '#1f2430', '#e8e8e8', '#e0679c'],
  extra: ['Nada', 'Gafas', 'Gafas de sol', 'Cascos', 'Cadena de oro'],
};
// Sin personalizar, cada uno tiene el suyo, siempre el mismo
function defaultLook(userId) {
  const bytes = crypto.createHash('sha256').update(String(userId)).digest();
  return Object.fromEntries(Object.entries(LOOKS).map(([key, list], i) => [key, key === 'extra' ? 0 : bytes[i] % list.length]));
}
const lookOf = (user) => ({ ...defaultLook(user._id), ...user.life?.look });
// Retrato hecho por la IA (lib/portrait.js)
const PORTRAITS_PER_DAY = 3;
// Sin GEMINI_IMAGE_MODEL se usa este. Con una clave del plan gratuito los modelos de imagen no tienen
// cupo: tras el primer intento se ponen en pausa unas horas y se explica por qué (pausePortraits)
const portraitModel = () => process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image';
const portraitEnabled = () => Boolean(process.env.GEMINI_API_KEY);
const NO_QUOTA_PAUSE = 6 * 60 * 60 * 1000;
let portraitsPausedUntil = 0;
const pausePortraits = () => { portraitsPausedUntil = Date.now() + NO_QUOTA_PAUSE; };
const portraitsPaused = () => Date.now() < portraitsPausedUntil;
const portraitUrl = (user) => (user.life?.portrait ? `/api/portraits/${user._id}?v=${user.life.portrait}` : null);
const portraitsLeft = (user) => PORTRAITS_PER_DAY - (user.life?.portraitDay?.day === dayKey() ? user.life.portraitDay.count : 0);
function checkLook(look) {
  if (!look || typeof look !== 'object') throw new UserError('Personaje no válido');
  return Object.fromEntries(Object.entries(LOOKS).map(([key, list]) => {
    const v = look[key];
    if (!Number.isInteger(v) || v < 0 || v >= list.length) throw new UserError('Personaje no válido');
    return [key, v];
  }));
}

/* ---------- Propiedades ---------- */
// price en céntimos; bonus: % más de sueldo mientras se usa. La primera de casas y coches es la de
// partida: es gratis, se tiene siempre y no se vende.
const PROPERTIES = {
  house: [
    { id: 'padres', name: 'Tu cuarto en casa de tus padres', icon: '🛏️', price: 0, bonus: 0 },
    { id: 'compartido', name: 'Habitación en piso compartido', icon: '🚪', price: 150000, bonus: 2 },
    { id: 'estudio', name: 'Estudio en el centro', icon: '🏢', price: 1200000, bonus: 5 },
    { id: 'adosado', name: 'Casa adosada', icon: '🏘️', price: 5000000, bonus: 8 },
    { id: 'chalet', name: 'Chalet con piscina', icon: '🏡', price: 20000000, bonus: 12 },
    { id: 'atico', name: 'Ático con vistas', icon: '🌆', price: 60000000, bonus: 16 },
    { id: 'mansion', name: 'Mansión', icon: '🏰', price: 200000000, bonus: 20 },
  ],
  // Coches reales, a un precio parecido al de mercado, con foto en public/cars/<id>.jpg (de
  // Wikimedia Commons, como los relojes). Los id de antes (utilitario, suv…) se mantienen.
  // about y specs salen en la ficha que se abre al pulsar uno.
  car: [
    { id: 'bus', name: 'Transporte público', icon: '🚌', price: 0, bonus: 0, about: 'Bus, metro y mucha paciencia. Es gratis, pero llegas tarde a todo.' },
    { id: 'patinete', name: 'Patinete eléctrico', icon: '🛴', price: 40000, bonus: 1, about: 'Para moverte por la ciudad sin pagar gasolina. Cuando llueve, no tanto.' },
    { id: 'moto', name: 'Moto de segunda mano', icon: '🏍️', price: 250000, bonus: 2, about: 'Una 125 con unos cuantos kilómetros. Se aparca en cualquier sitio.' },
    {
      id: 'sandero', name: 'Dacia Sandero', icon: '🚗', price: 1300000, bonus: 2, photo: ['Alexander-93', 'CC BY-SA 4.0', '2023_Dacia_Sandero_III_DSC_6012.jpg'],
      about: 'El utilitario más barato de su tamaño y uno de los coches más vendidos de Europa.', specs: [['Tipo', 'Utilitario de 5 puertas'], ['Generación', 'Tercera, desde 2020'], ['Fabricante', 'Dacia (Grupo Renault)']],
    },
    {
      id: 'fiat500', name: 'Fiat 500', icon: '🚗', price: 1700000, bonus: 3, photo: ['Ad Meskens', 'CC BY-SA 3.0', 'Fiat_500_(2007)_02.JPG'],
      about: 'El pequeño urbano italiano que recupera el estilo del 500 de 1957.', specs: [['Tipo', 'Urbano de 3 puertas'], ['A la venta', 'Desde 2007'], ['País', 'Italia']],
    },
    {
      id: 'yaris', name: 'Toyota Yaris', icon: '🚗', price: 1900000, bonus: 3, photo: ['Vauxford', 'CC BY-SA 4.0', '2020_Toyota_Yaris_Design_HEV_CVT_1.5_Front.jpg'],
      about: 'Utilitario híbrido: gasta muy poco en ciudad. Coche del Año en Europa 2021.', specs: [['Tipo', 'Utilitario de 5 puertas'], ['Motor', '1.5 híbrido'], ['Generación', 'Cuarta, desde 2020']],
    },
    {
      id: 'clio', name: 'Renault Clio', icon: '🚗', price: 1900000, bonus: 3, photo: ['M 93', 'CC BY-SA 3.0 DE', 'Renault_Clio_(V,_Facelift)_–_f_02092025.jpg'],
      about: 'Uno de los utilitarios más vendidos de Europa desde 1990.', specs: [['Tipo', 'Utilitario de 5 puertas'], ['Generación', 'Quinta'], ['País', 'Francia']],
    },
    {
      id: 'p208', name: 'Peugeot 208', icon: '🚗', price: 2000000, bonus: 3, photo: ['M 93', 'CC BY-SA 3.0 DE', 'Peugeot_208_PureTech_130_EAT8_Allure_GT-Line_(II)_–_f_17102021.jpg'],
      about: 'Coche del Año en Europa 2020, con versiones de gasolina y eléctricas.', specs: [['Tipo', 'Utilitario de 5 puertas'], ['Motor de la foto', '1.2 PureTech de 130 CV'], ['Generación', 'Segunda, desde 2019']],
    },
    {
      id: 'utilitario', name: 'SEAT Ibiza', icon: '🚗', price: 1800000, bonus: 3, photo: ['Alexander Migl', 'CC BY-SA 4.0', '2026_SEAT_Ibiza_FR_6F_Auto_Zuerich_2025_DSC_3262.jpg'],
      about: 'El utilitario de SEAT, hecho en Martorell y a la venta desde 1984.', specs: [['Tipo', 'Utilitario de 5 puertas'], ['Acabado de la foto', 'FR'], ['País', 'España']],
    },
    {
      id: 'focus', name: 'Ford Focus', icon: '🚗', price: 2500000, bonus: 3, photo: ['Vauxford', 'CC BY-SA 4.0', '2018_Ford_Focus_ST-Line_X_1.0.jpg'],
      about: 'Compacto de Ford, a la venta desde 1998.', specs: [['Tipo', 'Compacto de 5 puertas'], ['Motor de la foto', '1.0 EcoBoost'], ['Generación', 'Cuarta, desde 2018']],
    },
    {
      id: 'leon', name: 'SEAT León', icon: '🚗', price: 2700000, bonus: 4, photo: ['Vauxford', 'CC BY-SA 4.0', '2020_SEAT_Leon_FR_TSi_Evo_1.5_Front.jpg'],
      about: 'El compacto de SEAT, hecho en Martorell. Comparte base con el Golf.', specs: [['Tipo', 'Compacto de 5 puertas'], ['Motor de la foto', '1.5 TSI evo'], ['Generación', 'Cuarta, desde 2020']],
    },
    {
      id: 'corolla', name: 'Toyota Corolla', icon: '🚗', price: 2800000, bonus: 4, photo: ['Alexander Migl', 'CC BY-SA 4.0', 'Toyota_Corolla_Hybrid_(E210)_IMG_4338.jpg'],
      about: 'El modelo de coche más vendido de la historia, desde 1966.', specs: [['Tipo', 'Compacto'], ['Motor', 'Híbrido'], ['Generación', 'E210, desde 2018']],
    },
    {
      id: 'golf', name: 'Volkswagen Golf', icon: '🚗', price: 3500000, bonus: 4, photo: ['Vauxford', 'CC BY-SA 4.0', '2020_Volkswagen_Golf_Style_1.5_Front.jpg'],
      about: 'El compacto de referencia desde 1974.', specs: [['Tipo', 'Compacto de 5 puertas'], ['Motor de la foto', '1.5 TSI'], ['Generación', 'Octava, desde 2019']],
    },
    {
      id: 'sportage', name: 'Kia Sportage', icon: '🚙', price: 3300000, bonus: 4, photo: ['LuvsMG481', 'CC BY-SA 4.0', '2025_Kia_Sportage_S_front_only.jpg'],
      about: 'SUV compacto, uno de los más vendidos en España.', specs: [['Tipo', 'SUV compacto'], ['Generación', 'Quinta, desde 2021'], ['País', 'Corea del Sur']],
    },
    {
      id: 'tucson', name: 'Hyundai Tucson', icon: '🚙', price: 3500000, bonus: 4, photo: ['M 93', 'CC BY-SA 3.0 DE', 'Hyundai_Tucson_1.6_T-GDI_PHEV_Prime_(IV)_–_f_05072025.jpg'],
      about: 'SUV compacto con versiones híbridas e híbridas enchufables.', specs: [['Tipo', 'SUV compacto'], ['Motor de la foto', '1.6 T-GDI híbrido enchufable'], ['Generación', 'Cuarta, desde 2020']],
    },
    {
      id: 'mx5', name: 'Mazda MX-5', icon: '🚗', price: 3200000, bonus: 4, photo: ['Negawa Ohashi', 'CC BY-SA 4.0', 'Mazda_Roadster_(MX-5)_by_Negawa_Bridge_(cropped).jpg'],
      about: 'Biplaza descapotable y ligero: el deportivo descapotable más vendido de la historia.', specs: [['Tipo', 'Roadster biplaza'], ['Tracción', 'Trasera'], ['Generación', 'ND, desde 2015']],
    },
    {
      id: 'suv', name: 'BMW X5', icon: '🚙', price: 8500000, bonus: 5, photo: ['Vauxford', 'CC BY-SA 4.0', '2019_BMW_X5_M50d_Automatic_3.0.jpg'],
      about: 'SUV grande de lujo de BMW.', specs: [['Tipo', 'SUV grande'], ['Motor de la foto', '3.0 diésel de 6 cilindros (M50d)'], ['Generación', 'G05, desde 2018']],
    },
    {
      id: 'tesla', name: 'Tesla Model S', icon: '🚗', price: 10000000, bonus: 6, photo: ['Peteratkins', 'CC BY-SA 4.0', 'Tesla_Model_S_(Facelift_ab_04-2016)_(cropped).jpg'],
      about: 'La berlina eléctrica que hizo famosa a Tesla.', specs: [['Tipo', 'Berlina de 5 puertas'], ['Motor', '100 % eléctrico'], ['A la venta', 'Desde 2012']],
    },
    {
      id: 'rs6', name: 'Audi RS 6 Avant', icon: '🚗', price: 13000000, bonus: 7, photo: ['Mr.choppers', 'CC BY-SA 3.0', '2021_Audi_RS6_Avant_in_Nardo_Gray,_front_right.jpg'],
      about: 'Un familiar con alma de superdeportivo.', specs: [['Tipo', 'Familiar (Avant)'], ['Motor', '4.0 V8 biturbo de 600 CV'], ['Generación', 'C8, desde 2019']],
    },
    {
      id: 'gclass', name: 'Mercedes-Benz Clase G', icon: '🚙', price: 15000000, bonus: 8, photo: ['Julian Herzog', 'CC BY 4.0', 'Mercedes-Benz_W463_G_350_BlueTEC_01_(cropped).jpg'],
      about: 'El todoterreno cuadrado de Mercedes, casi igual por fuera desde 1979.', specs: [['Tipo', 'Todoterreno'], ['Modelo de la foto', 'G 350 BlueTEC (W463)'], ['A la venta', 'Desde 1979']],
    },
    {
      id: 'deportivo', name: 'Porsche 911 GT3', icon: '🏎️', price: 20000000, bonus: 9, photo: ['Alexander Migl', 'CC BY-SA 4.0', 'Porsche_992_GT3_1X7A0323.jpg'],
      about: 'El 911 más pensado para el circuito sin dejar de ser de calle.', specs: [['Motor', '4.0 bóxer de 6 cilindros atmosférico, 510 CV'], ['0-100 km/h', '3,4 s'], ['Generación', '992']],
    },
    {
      id: 'lambo', name: 'Lamborghini Huracán', icon: '🏎️', price: 25000000, bonus: 10, photo: ['MrWalkr', 'CC BY-SA 4.0', '2017_Lamborghini_Huracan_LP610.jpg'],
      about: 'El V10 de Lamborghini.', specs: [['Versión de la foto', 'LP 610-4'], ['Motor', '5.2 V10 atmosférico, 610 CV'], ['0-100 km/h', '3,2 s']],
    },
    {
      id: 'ferrari', name: 'Ferrari SF90 Stradale', icon: '🏎️', price: 45000000, bonus: 11, photo: ['Alexandre Prevot', 'CC BY-SA 2.0', 'Red_2019_Ferrari_SF90_Stradale_(48264238897)_(cropped).jpg'],
      about: 'El primer Ferrari de calle híbrido enchufable.', specs: [['Motor', '4.0 V8 biturbo y tres motores eléctricos'], ['Potencia', '1000 CV'], ['0-100 km/h', '2,5 s']],
    },
    {
      id: 'super', name: 'Bugatti Chiron', icon: '🏎️', price: 300000000, bonus: 12, photo: ['Calreyn88', 'CC BY-SA 4.0', 'Bugatti_Chiron_1.jpg'],
      about: 'Uno de los coches más rápidos y caros del mundo.', specs: [['Motor', '8.0 W16 con cuatro turbos, 1500 CV'], ['Velocidad máxima', '420 km/h (limitada)'], ['Unidades', '500']],
    },
  ],
  // Modelos reales, a un precio parecido al de mercado. Los id de antes de usar marcas se
  // mantienen (digital, automatico…) para que quien ya tenía uno lo conserve.
  // Las fotos están en public/watches/<id>.jpg y son de Wikimedia Commons, con licencia libre:
  // photo es su autor, su licencia y la página del archivo, que se enseñan junto a ella.
  watch: [
    {
      id: 'f91w', name: 'Casio F-91W', icon: '⌚', price: 2000, bonus: 0, photo: ['Ashley Pomeroy', 'CC BY-SA 3.0', 'Casio_F-91W_5051.jpg'],
      about: 'El reloj digital más famoso del mundo: barato, ligero y casi eterno.', specs: [['Movimiento', 'Cuarzo, digital'], ['A la venta', 'Desde 1989'], ['Caja', 'Resina']],
    },
    {
      id: 'digital', name: 'Casio G-Shock DW-5600E', icon: '⌚', price: 12000, bonus: 0, photo: ['Simon Le Bon y Pittigrilli', 'Dominio público', 'Casio_G-Shock_DW-5600E_wristwatch.jpg'],
      about: 'El G-Shock cuadrado de siempre, hecho para aguantar golpes.', specs: [['Movimiento', 'Cuarzo, digital'], ['Resistencia al agua', '200 m'], ['Caja', 'Resina, antigolpes']],
    },
    {
      id: 'automatico', name: 'Tissot PRX', icon: '⌚', price: 70000, bonus: 1, photo: ['Clyde94', 'CC BY-SA 4.0', 'Tissot_PRX.jpg'],
      about: 'Reedición de un modelo de 1978, con el brazalete integrado en la caja.', specs: [['Caja', 'Acero, 40 mm'], ['Reedición', '2021'], ['País', 'Suiza']],
    },
    {
      id: 'crono', name: 'TAG Heuer Carrera', icon: '⌚', price: 600000, bonus: 2, photo: ['Pinback66', 'CC BY-SA 3.0', 'TAG_Heuer_Carrera_chronograph_CV2010_retusche_(cropped).jpg'],
      about: 'El cronógrafo pensado para las carreras de coches.', specs: [['Tipo', 'Cronógrafo automático'], ['Referencia de la foto', 'CV2010'], ['Desde', '1963']],
    },
    {
      id: 'buceo', name: 'Rolex Submariner', icon: '⌚', price: 1400000, bonus: 3, photo: ['Dr.K.', 'CC BY-SA 3.0', 'Rolex_Submariner_Professional.JPG'],
      about: 'El reloj de buceo más famoso. Sale en las primeras películas de James Bond.', specs: [['Tipo', 'Buceo, automático'], ['Resistencia al agua', '300 m'], ['Desde', '1953']],
    },
    {
      id: 'oro', name: 'Rolex Daytona de oro', icon: '⌚', price: 4500000, bonus: 4, photo: ['Alesili', 'CC BY-SA 3.0', 'Daytona_16528.jpg'],
      about: 'El cronógrafo de Rolex, aquí en oro amarillo.', specs: [['Referencia de la foto', '16528'], ['Caja', 'Oro amarillo de 18 quilates'], ['Tipo', 'Cronógrafo automático']],
    },
    {
      id: 'octogonal', name: 'Audemars Piguet Royal Oak', icon: '⌚', price: 7000000, bonus: 4, photo: ['OpaleHorse', 'CC BY-SA 4.0', 'Audemars_Piguet_Royal_Oak_ref._15202.jpg'],
      about: 'El primer reloj deportivo de lujo en acero, con su bisel octogonal.', specs: [['Diseño', 'Gérald Genta, 1972'], ['Referencia de la foto', '15202'], ['Caja', 'Acero, 39 mm']],
    },
    {
      id: 'nautilus', name: 'Patek Philippe Nautilus', icon: '⌚', price: 12000000, bonus: 5, photo: ['Patek Philippe SA', 'CC BY-SA 4.0', 'Patek-Philippe-Nautilus-5711-1A-010-1.jpg'],
      about: 'Uno de los relojes más buscados del mundo, con listas de espera de años.', specs: [['Diseño', 'Gérald Genta, 1976'], ['Referencia de la foto', '5711/1A'], ['Caja', 'Acero, 40 mm']],
    },
    {
      id: 'tourbillon', name: 'Richard Mille RM 030', icon: '⌚', price: 20000000, bonus: 6, photo: ['Y.Leclercq', 'CC BY-SA 4.0', 'RM_030_Automatic.jpg'],
      about: 'Reloj de alta tecnología con caja de tonel y el movimiento a la vista.', specs: [['Movimiento', 'Automático con rotor desembragable'], ['Caja', 'Forma de tonel'], ['País', 'Suiza']],
    },
  ],
};
const RESALE = 0.7; // al vender se recupera el 70 %
const BASE = { house: 'padres', car: 'bus', watch: null };
// Títulos según el patrimonio, en céntimos
const TITLES = [
  [0, 'Sin blanca'], [100000, 'Currante'], [1000000, 'Ahorrador'], [10000000, 'Acomodado'],
  [100000000, 'Rico'], [1000000000, 'Millonario'], [10000000000, 'Magnate'],
];

const findProp = (kind, id) => PROPERTIES[kind]?.find((p) => p.id === id);
// Foto y crédito, para el navegador
const photoOf = (kind, { id, photo }) => photo && {
  image: `/${{ watch: 'watches', car: 'cars' }[kind]}/${id}.jpg`,
  credit: { author: photo[0], license: photo[1], url: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(photo[2])}` },
};
// user.life: { look, owned: { house: [id], car: [id], watch: [id] }, use: { house, car, watch }, coins: { id: unidades }, cost: { id: céntimos } }
function ownedOf(user, kind) {
  const list = user.life?.owned?.[kind] || [];
  return BASE[kind] ? [BASE[kind], ...list.filter((id) => id !== BASE[kind])] : list;
}
function usedOf(user, kind) {
  const id = user.life?.use?.[kind];
  return id && ownedOf(user, kind).includes(id) ? id : BASE[kind];
}
// Lo que suben el sueldo la casa, el coche y el reloj que se usan, en tanto por uno
const jobBonus = (user) => Object.keys(PROPERTIES).reduce((s, kind) => s + (findProp(kind, usedOf(user, kind))?.bonus || 0), 0) / 100;

/* ---------- Criptomonedas ---------- */
// El precio no se guarda: sale de un ruido suave con varias escalas, el mismo para todos y en todo
// momento, que oscila alrededor del precio base. Sin el secreto no se puede adelantar.
const SEED = process.env.CRYPTO_SEED || 'cajas-cs2-cripto';
const MIN = 60 * 1000;
const H = 60 * MIN;
const D = 24 * H;
const STEP = MIN; // el precio cambia cada minuto
const FEE = 0.01; // comisión al comprar y al vender
const COINS = [
  { id: 'btm', name: 'Bitmoneda', symbol: 'BTM', icon: '₿', base: 6500000, waves: [[15 * MIN, 0.004], [2 * H, 0.012], [12 * H, 0.03], [3 * D, 0.07], [14 * D, 0.16]] },
  { id: 'etr', name: 'Éter', symbol: 'ETR', icon: 'Ξ', base: 250000, waves: [[15 * MIN, 0.006], [2 * H, 0.018], [12 * H, 0.045], [3 * D, 0.1], [14 * D, 0.2]] },
  { id: 'skc', name: 'SkinCoin', symbol: 'SKC', icon: '🔫', base: 150, waves: [[10 * MIN, 0.02], [H, 0.05], [6 * H, 0.12], [D, 0.25], [5 * D, 0.4]] },
];
const HISTORY = 96; // puntos de la gráfica: 24 horas, cada 15 minutos

const noiseCache = new Map();
function noise(key) {
  let v = noiseCache.get(key);
  if (v === undefined) {
    v = crypto.createHash('sha256').update(`${SEED}:${key}`).digest().readUInt32LE(0) / 0xffffffff * 2 - 1;
    if (noiseCache.size > 20000) noiseCache.clear();
    noiseCache.set(key, v);
  }
  return v;
}
// Precio en céntimos (con decimales) de una moneda en un momento
function coinPrice(coin, at = Date.now()) {
  const t = Math.floor(at / STEP) * STEP;
  let log = 0;
  for (const [scale, amp] of coin.waves) {
    const k = Math.floor(t / scale);
    const f = (t - k * scale) / scale;
    const s = (1 - Math.cos(f * Math.PI)) / 2;
    log += amp * ((1 - s) * noise(`${coin.id}:${scale}:${k}`) + s * noise(`${coin.id}:${scale}:${k + 1}`));
  }
  return coin.base * Math.exp(log);
}
const findCoin = (id) => COINS.find((c) => c.id === id);
const unitsOf = (user, id) => Math.max(0, user.life?.coins?.[id] || 0);
const euro4 = (cents) => Math.round(cents * 100) / 10000; // euros con 4 decimales, para las monedas baratas

function market() {
  const now = Date.now();
  return COINS.map((coin) => {
    const price = coinPrice(coin, now);
    const history = Array.from({ length: HISTORY + 1 }, (_, i) => euro4(coinPrice(coin, now - (HISTORY - i) * 15 * MIN)));
    return {
      id: coin.id, name: coin.name, symbol: coin.symbol, icon: coin.icon,
      price: euro4(price), change: price / coinPrice(coin, now - D) - 1, history,
    };
  });
}

/* ---------- Estado ---------- */
const propsValue = (user) => Object.keys(PROPERTIES).reduce((s, kind) => s + ownedOf(user, kind).reduce((a, id) => a + (findProp(kind, id)?.price || 0), 0), 0);
const coinsValue = (user, now = Date.now()) => COINS.reduce((s, c) => s + Math.floor(unitsOf(user, c.id) * coinPrice(c, now)), 0);
const titleOf = (cents) => TITLES.findLast(([from]) => cents >= from)[1];

function lifeState(user) {
  const portrait = {
    url: portraitUrl(user), available: portraitEnabled(), paused: portraitsPaused(), left: Math.max(0, portraitsLeft(user)), perDay: PORTRAITS_PER_DAY,
  };
  const now = Date.now();
  const worth = (user.balance || 0) + propsValue(user) + coinsValue(user, now);
  return {
    look: lookOf(user),
    portrait,
    looks: LOOKS,
    title: titleOf(worth),
    worth: worth / 100,
    props: propsValue(user) / 100,
    bonus: jobBonus(user),
    resale: RESALE,
    fee: FEE,
    properties: Object.fromEntries(Object.entries(PROPERTIES).map(([kind, list]) => [kind, [...list].sort((x, y) => x.price - y.price).map(({ photo, ...p }) => ({
      ...p, ...photoOf(kind, { id: p.id, photo }), price: p.price / 100, owned: ownedOf(user, kind).includes(p.id), used: usedOf(user, kind) === p.id, base: p.id === BASE[kind],
    }))])),
    coins: COINS.map((c) => {
      const units = unitsOf(user, c.id);
      return { id: c.id, units, value: Math.floor(units * coinPrice(c, now)) / 100, cost: (user.life?.cost?.[c.id] || 0) / 100 };
    }),
  };
}
// Lo que se enseña en el perfil público
function publicLife(user) {
  const worth = (user.balance || 0) + propsValue(user) + coinsValue(user);
  const used = (kind) => { const p = findProp(kind, usedOf(user, kind)); return p && { name: p.name, icon: p.icon, image: photoOf(kind, p)?.image }; };
  return {
    look: lookOf(user), portrait: portraitUrl(user), title: titleOf(worth), worth: worth / 100,
    house: used('house'), car: used('car'), watch: used('watch'),
    watches: ownedOf(user, 'watch').length,
  };
}

/* ---------- Acciones (con la cuenta bloqueada, ver action.js) ---------- */
async function setLook(userId, look) {
  const { users } = await getDb();
  await users.updateOne({ _id: userId }, { $set: { 'life.look': checkLook(look) } });
}
function checkProp(kind, id) {
  const prop = findProp(kind, id);
  if (!prop) throw new UserError('Esa propiedad no existe');
  return prop;
}
async function buyProp(userId, kind, id) {
  const prop = checkProp(kind, id);
  const { users } = await getDb();
  const user = await users.findOne({ _id: userId });
  if (ownedOf(user, kind).includes(id)) throw new UserError('Ya la tienes');
  const { matchedCount } = await users.updateOne(
    { _id: userId, balance: { $gte: prop.price } },
    { $inc: { balance: -prop.price }, $addToSet: { [`life.owned.${kind}`]: id }, $set: { [`life.use.${kind}`]: id } },
  );
  if (!matchedCount) throw new UserError('No tienes saldo suficiente');
  return { name: prop.name };
}
async function sellProp(userId, kind, id) {
  const prop = checkProp(kind, id);
  if (id === BASE[kind]) throw new UserError('Esa no se puede vender');
  const { users } = await getDb();
  const user = await users.findOne({ _id: userId });
  if (!ownedOf(user, kind).includes(id)) throw new UserError('No la tienes');
  const cents = Math.floor(prop.price * RESALE);
  const update = { $inc: { balance: cents }, $pull: { [`life.owned.${kind}`]: id } };
  if (usedOf(user, kind) === id) update.$unset = { [`life.use.${kind}`]: '' };
  await users.updateOne({ _id: userId }, update);
  return { name: prop.name, amount: cents / 100 };
}
// id null quita el reloj
async function useProp(userId, kind, id) {
  const { users } = await getDb();
  if (kind === 'watch' && id === null) {
    await users.updateOne({ _id: userId }, { $unset: { 'life.use.watch': '' } });
    return {};
  }
  checkProp(kind, id);
  const user = await users.findOne({ _id: userId });
  if (!ownedOf(user, kind).includes(id)) throw new UserError('No la tienes');
  await users.updateOne({ _id: userId }, { $set: { [`life.use.${kind}`]: id } });
  return {};
}

// amount: euros que se invierten
async function buyCoin(userId, id, amount) {
  const coin = findCoin(id);
  if (!coin) throw new UserError('Esa moneda no existe');
  const cents = typeof amount === 'number' ? Math.round(amount * 100) : NaN;
  if (!Number.isSafeInteger(cents) || cents < 100 || cents > 1e12) throw new UserError('Invierte 1 € como mínimo');
  const price = coinPrice(coin);
  const units = (cents * (1 - FEE)) / price;
  const { users } = await getDb();
  const { matchedCount } = await users.updateOne(
    { _id: userId, balance: { $gte: cents } },
    { $inc: { balance: -cents, [`life.coins.${id}`]: units, [`life.cost.${id}`]: cents } },
  );
  if (!matchedCount) throw new UserError('No tienes saldo suficiente');
  return { units, price: euro4(price) };
}
// amount: euros que se quieren sacar, o all: true para venderlo todo
async function sellCoin(userId, id, { amount, all }) {
  const coin = findCoin(id);
  if (!coin) throw new UserError('Esa moneda no existe');
  const { users } = await getDb();
  const user = await users.findOne({ _id: userId });
  const have = unitsOf(user, id);
  const price = coinPrice(coin);
  if (!(have * price >= 1)) throw new UserError(`No tienes ${coin.name}`);
  let units = have;
  if (all !== true) {
    const cents = typeof amount === 'number' ? Math.round(amount * 100) : NaN;
    if (!Number.isSafeInteger(cents) || cents < 100) throw new UserError('Vende 1 € como mínimo');
    units = cents / (price * (1 - FEE));
    if (units > have * 1.000001) throw new UserError(`No tienes tanto ${coin.name}`);
    units = Math.min(units, have);
  }
  const cents = Math.floor(units * price * (1 - FEE));
  const share = units / have;
  const cost = Math.round((user.life?.cost?.[id] || 0) * share);
  const rest = have - units;
  const update = rest * price < 1
    ? { $inc: { balance: cents }, $unset: { [`life.coins.${id}`]: '', [`life.cost.${id}`]: '' } }
    : { $inc: { balance: cents, [`life.coins.${id}`]: -units, [`life.cost.${id}`]: -cost } };
  await users.updateOne({ _id: userId }, update);
  return { amount: cents / 100, profit: (cents - cost) / 100 };
}

// Para la granja (lib/farm.js): mina criptomonedas desde cierto nivel
const coinList = () => COINS.map(({ id, name, symbol, icon }) => ({ id, name, symbol, icon }));
const coinPriceOf = (id) => { const coin = findCoin(id); return coin ? coinPrice(coin) : null; };

module.exports = {
  lookOf, usedOf, portraitEnabled, portraitModel, pausePortraits, portraitsPaused, PORTRAITS_PER_DAY,
  coinList, coinPriceOf,
  lifeState, publicLife, jobBonus, market, STEP, setLook, buyProp, sellProp, useProp, buyCoin, sellCoin,
};
