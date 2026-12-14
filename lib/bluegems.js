// Blue gems: los pocos patrones de las Case Hardened en los que casi todo se ve azul. El
// patrón de cada skin sale al azar entre 1001 (de 0 a 1000), como en el juego, así que la
// probabilidad de que sea uno de estos es la real.
//
// Cada arma tiene los suyos: [nivel 1, nivel 2], con el mejor de todos el primero. Valve no
// los publica: son las listas de la comunidad. Los guantes Hydra no están porque no hay
// acuerdo en que su patrón se note.
const PATTERNS = 1001;
const SEEDS = {
  'AK-47': [[661, 151, 955, 321, 387, 670, 179], [592, 4, 905, 13, 168, 429]],
  'Five-SeveN': [[278, 690, 868, 363, 670, 768], [823, 321, 879, 770, 555, 661, 387, 13, 905, 927, 844, 126, 103, 955, 434, 557, 468, 151, 872, 344, 273, 592, 396]],
  'MAC-10': [[667, 114, 406, 18, 546, 587, 222, 95, 239, 898, 315], [503, 959, 924, 29, 147, 414, 311, 195, 328, 652, 251, 570, 379, 964, 400, 598, 199, 807, 885, 788, 475, 899, 285, 889, 6, 972, 358, 381, 182, 345, 629, 292, 80, 144]],
  'Karambit': [[387, 442, 269, 321, 73, 955, 853, 902, 507, 776], [905, 698, 670, 130, 375, 664, 828, 74, 282, 453, 868, 377, 891, 798, 341, 541, 713, 661, 494, 4, 182, 823, 273, 838, 917, 82, 721, 510, 809, 470, 179]],
  'M9 Bayonet': [[601, 417], [58, 503, 523, 406, 349, 403]],
  'Butterfly Knife': [[182, 652, 398, 838, 29, 494], [371, 881, 721, 638, 283, 330, 868, 891, 917, 749, 839, 214, 147, 919, 73]],
  'Skeleton Knife': [[403, 456, 169, 681, 316, 577, 58], [704, 55, 281, 922, 668, 449, 556, 351, 447, 583, 262, 180, 880, 210, 345, 850]],
  'Talon Knife': [[55, 923, 241, 602, 899, 316, 180, 222, 528, 10, 837], [185, 3, 14, 80, 114, 351, 866, 311, 176, 170, 199, 805, 819, 299, 357, 56, 609, 501, 707, 468, 657, 379, 365, 345, 583, 283, 807, 506, 576, 116, 570]],
  'Bayonet': [[555, 592, 670, 151, 179], [695, 955, 321, 661, 228, 969, 828, 168, 209, 387]],
  'Flip Knife': [[670, 321, 151, 592, 661, 555], [828, 955, 179, 387, 844, 168, 868, 363, 969, 750, 823, 103, 760]],
  'Kukri Knife': [[494, 770, 575, 652, 618, 917, 844, 112, 891, 838, 868], [283, 130, 721, 468, 330, 510, 798, 702, 841, 664, 629, 371, 182, 38, 881, 631, 638, 61]],
  'Stiletto Knife': [[182, 713, 494], [74, 917, 407, 868, 92, 453, 322, 112, 798, 965, 398, 721, 139, 891, 838, 321, 905, 664]],
  'Survival Knife': [[403, 456, 169, 681, 316, 577, 281, 704, 58], [922, 55, 449, 668, 634, 351, 601, 585, 583, 447, 210, 850, 628, 880, 556, 180]],
  'Ursus Knife': [[494, 770, 618, 575, 652, 112], [891, 838, 283, 917, 130, 844, 702, 721, 868, 881, 468, 510, 798, 371, 330, 629]],
  'Nomad Knife': [[577, 456, 169, 681, 55, 403, 922, 704, 316, 850, 628, 187, 447], [281, 210, 700, 180, 588, 262, 13, 336, 880, 668, 383, 429, 698, 797, 14, 496, 634, 351, 166, 556, 529, 916, 442, 872, 583]],
  'Paracord Knife': [[403, 316, 456, 58, 681, 577, 169], [922, 704, 601, 281, 345, 583, 180, 55, 449, 585, 634, 351, 239, 668, 447]],
  'Huntsman Knife': [[618, 652, 721, 29], [770, 494, 702, 838, 881, 505, 891, 306, 638, 798, 248, 576, 283, 112, 371, 917, 130, 575]],
  'Classic Knife': [[403, 58, 681, 169, 456, 601, 316, 577], [704, 449, 281, 585, 922, 634, 55, 210, 351]],
  'Bowie Knife': [[182, 398], [652, 29, 838, 371, 358, 638, 214]],
  'Falchion Knife': [[494, 838, 638, 891, 371, 917, 868, 283, 112, 398, 130, 182, 749], [330, 721, 770, 798, 919, 664, 652, 575, 881, 694, 522, 38, 214, 194, 885, 964, 989, 902, 841, 73, 547, 282, 630, 631, 809, 510, 488, 61, 803, 116, 335]],
  'Gut Knife': [[567, 962, 125, 60], [165, 799, 140, 171, 591, 215, 977, 723, 997, 644, 870, 724, 232, 939, 384, 756, 974]],
  'Shadow Daggers': [[56, 505, 866, 417, 609], [657, 176, 830, 771, 576, 707]],
  'Navaja Knife': [[398, 407, 838, 371, 182, 839, 638, 720, 74, 273, 749, 919, 713, 401], [877, 913, 332, 598, 453, 283, 928, 632, 139, 965, 773, 282, 902, 321, 515, 420, 975, 891, 322, 335, 989, 30, 424, 797, 809, 811, 463, 782, 798, 635, 358, 917]],
};
// Cuántas veces vale lo que una normal. En el mercado real cada venta se negocia, y van de
// 50 a 500 veces las de nivel 1 y de 10 a 50 las de nivel 2.
const TIERS = {
  top: { label: 'Blue gem nº 1', times: 500 },
  1: { label: 'Blue gem', times: 100 },
  2: { label: 'Blue gem nivel 2', times: 20 },
};

const FINISH = ' | Case Hardened';
const seedsOf = ({ name }) => (name.endsWith(FINISH) ? SEEDS[name.slice(0, -FINISH.length).replace('★ ', '')] : undefined);

// { tier, label, times }, o null si no lo es
function gemOf(item) {
  if (item.pattern == null) return null;
  const at = seedsOf(item)?.findIndex((seeds) => seeds.includes(item.pattern)) ?? -1;
  if (at < 0) return null;
  const tier = at === 0 && seedsOf(item)[0][0] === item.pattern ? 'top' : at + 1;
  return { tier, ...TIERS[tier] };
}

// De una skin del catálogo: probabilidad de que salga blue gem y, de media y como mucho,
// cuántas veces multiplica eso su precio. null si no tiene.
function gemOdds(item) {
  const seeds = seedsOf(item);
  if (!seeds) return null;
  const [first, second] = seeds.map((s) => s.length);
  const extra = (TIERS.top.times - 1) + (first - 1) * (TIERS[1].times - 1) + second * (TIERS[2].times - 1);
  return { chance: (first + second) / PATTERNS, average: 1 + extra / PATTERNS, most: TIERS.top.times };
}

module.exports = { PATTERNS, gemOf, gemOdds };
