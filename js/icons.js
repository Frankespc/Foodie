// Iconos 3D de los ingredientes: Fluent Emoji de Microsoft (licencia MIT,
// github.com/microsoft/fluentui-emoji), reducidos a 144 px y guardados en
// data/iconos/ con el código del emoji (🍅 → 1f345.webp). Así todos tienen el
// mismo diseño en cualquier aparato y salen sin internet.
// Para añadir uno: su PNG «3D» del repositorio, a 144 px en WebP, y su código aquí.
// Los de los platos están también a 256 px en data/iconos/256/, para el
// icono grande de la carta-póster de Inicio (HD_AVAILABLE).
import { escapeHtml, normalizeText } from './utils.js?v=259';

const AVAILABLE = new Set(['1f300','1f311','1f321','1f32a','1f32d','1f330','1f331','1f334','1f335','1f336','1f33a','1f33b','1f33c','1f33d','1f33e','1f33f','1f343','1f344','1f345','1f346','1f347','1f348','1f349','1f34a','1f34b','1f34c','1f34d','1f34e','1f34f','1f350','1f351','1f352','1f353','1f354','1f355','1f356','1f357','1f358','1f35a','1f35b','1f35c','1f35d','1f35e','1f35f','1f360','1f361','1f362','1f365','1f368','1f36a','1f36b','1f36c','1f36e','1f36f','1f372','1f373','1f374','1f375','1f376','1f377','1f37a','1f37d','1f37f','1f382','1f383','1f38b','1f3a8','1f3e0','1f407','1f416','1f419','1f41a','1f41f','1f438','1f4a7','1f4dc','1f4df','1f501','1f525','1f52a','1f532','1f58c','1f6d2','1f943','1f944','1f950','1f951','1f952','1f953','1f954','1f955','1f956','1f957','1f958','1f959','1f95a','1f95b','1f95c','1f95d','1f95f','1f962','1f963','1f965','1f966','1f967','1f968','1f969','1f96b','1f96c','1f96d','1f980','1f983','1f986','1f990','1f991','1f99e','1f9aa','1f9c0','1f9c1','1f9c2','1f9c3','1f9c4','1f9c5','1f9c6','1f9c8','1f9ca','1f9f5','1f9fa','1f9fb','1fa78','1faa8','1fab5','1fad0','1fad1','1fad2','1fad3','1fad5','1fad7','1fad8','1fad9','1fada','1fadb','2615','2668','2696','2699','2702','2744','2b50']);

const HD_AVAILABLE = new Set(['1f336','1f354','1f355','1f357','1f35a','1f35b','1f35c','1f35d','1f35e','1f36a','1f36b','1f36e','1f372','1f373','1f37d','1f41f','1f957','1f958','1f95f','1f969','1f9c1','1fad3']);

// Icono del plato a partir de su nombre (español o inglés): «Ramen de pollo»
// → 🍜, «Arroz chaufa» → 🍚. Lo más concreto va antes que lo general (una
// sopa de pollo es sopa, no pollo). Sin coincidencias, el plato de siempre.
const DISH_RULES = [
  [/\b(ramen|pho|udon|soba)\b/, '🍜'],
  [/\bcurry\b/, '🍛'],
  [/\b(paella|risotto|tofu)\b/, '🥘'],
  [/\b(sopa|crema de|caldo|pozole|sancocho|gazpacho|lentejas|frijoles|estofad|guiso|chili|soup|stew)/, '🍲'],
  [/\b(arroz|rice|chaufa|gallo pinto)/, '🍚'],
  [/\b(tortilla de patata|huevo|huevos|shakshuka|omelet|frittata|egg)/, '🍳'],
  [/\b(pasta|espagueti|spaghetti|macarron|mac and cheese|lasana|lasagna|carbonara|pomodoro|fideo|noodle|pad thai|bolones)/, '🍝'],
  [/\b(pizza)\b/, '🍕'],
  [/\b(hamburguesa|burger)/, '🍔'],
  [/\b(arepa|pupusa|taco|enchilada|quesadilla|tinga|fajita|chilaquil)/, '🫓'],
  [/\b(empanada|dumpling|gyoza)/, '🥟'],
  [/\b(ensalada|salad|causa)/, '🥗'],
  [/\b(chile|chiles|pimiento|pepper)\b/, '🌶️'],
  [/\b(ceviche|pescado|salmon|atun|bacalao|gambas|camaron|fish|shrimp)/, '🐟'],
  [/\b(pollo|gallina|chicken|alitas)/, '🍗'],
  [/\b(carne|lomo|res|ternera|ropa vieja|albondiga|filete|bistec|steak|beef|cerdo|pork)/, '🥩'],
  [/\b(brownie|chocolate)/, '🍫'],
  [/\b(flan|crema catalana|natilla|pudin|pudding)/, '🍮'],
  [/\b(pastel|tres leches|tiramisu|bizcocho|tarta|cake|muffin|cupcake)/, '🧁'],
  [/\b(galleta|cookie)/, '🍪'],
  [/\b(pan|tostada|bread|toast)\b/, '🍞'],
];

export function dishEmoji(rec) {
  const name = normalizeText(rec?.nombre || '');
  for (const [re, emoji] of DISH_RULES) if (re.test(name)) return emoji;
  return '🍽️';
}

export function emojiCode(emoji) {
  return [...String(emoji || '')].map((c) => c.codePointAt(0).toString(16)).filter((c) => c !== 'fe0f').join('-');
}

// El icono 3D del emoji, o el emoji tal cual si no hay icono. Si la imagen no
// carga, se cambia por el emoji (ver main.js).
// Con { large: true }, la versión de 256 px si la hay (iconos grandes).
export function iconHtml(emoji, { large = false } = {}) {
  const code = emojiCode(emoji);
  if (!AVAILABLE.has(code)) return escapeHtml(emoji || '');
  const dir = large && HD_AVAILABLE.has(code) ? 'data/iconos/256' : 'data/iconos';
  return `<img class="emoji-icon" src="${dir}/${code}.webp" alt="" data-emoji="${escapeHtml(emoji)}" decoding="async">`;
}
