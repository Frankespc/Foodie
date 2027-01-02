import { t } from './i18n.js?v=280';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Fotos de TheMealDB en miniatura: el servidor ofrece /small (150 px) y
// /medium (350 px) además de la original (700 px). Con srcset el navegador
// elige la más pequeña que se ve nítida en esa pantalla (en iPhone, 3×).
// Otras fotos (blogs, propias) se usan tal cual.
const MEALDB_IMAGE_RE = /^https:\/\/www\.themealdb\.com\/images\/media\/meals\/[^/?#]+\.(?:jpe?g|png)$/i;

export function thumbImgAttrs(url, cssPx) {
  const src = escapeHtml(url);
  if (!MEALDB_IMAGE_RE.test(url)) return `src="${src}"`;
  return `src="${src}/medium" srcset="${src}/small 150w, ${src}/medium 350w, ${src} 700w" sizes="${cssPx}px"`;
}

// Momento del día: desayuno (5–11 h), comida (11–17 h) o cena. Lo usan
// Sorpréndeme y la carta de Inicio («Para la cena · Lo tienes todo»).
// Momento del día: desayuno (5–11 h), almuerzo (11–16 h, «comida» en los
// datos), snack (16–19 h) y cena.
export const MOMENTS = ['desayuno', 'comida', 'snack', 'cena'];

export function currentMeal(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 5 && h < 11) return 'desayuno';
  if (h >= 11 && h < 16) return 'comida';
  if (h >= 16 && h < 19) return 'snack';
  return 'cena';
}

// Tipos de plato (el campo «categoria» de cada receta), en el orden en que
// se muestran: grupos del Recetario, su filtro, el formulario y Buscar.
export const RECIPE_TYPES = [
  { key: 'Plato fuerte', id: 'main', filter: 'filter_main' },
  { key: 'Sopa', id: 'soup', filter: 'filter_soup' },
  { key: 'Antojito', id: 'street', filter: 'filter_street' },
  { key: 'Entrada', id: 'starter', filter: 'filter_starter' },
  { key: 'Ensalada', id: 'salad', filter: 'cat_salad' },
  { key: 'Guarnición', id: 'side', filter: 'filter_side' },
  { key: 'Pan', id: 'bread', filter: 'filter_bread' },
  { key: 'Postre', id: 'dessert', filter: 'cat_dessert' },
  { key: 'Bebida', id: 'drink', filter: 'cat_drink' },
];
// País (o región) de origen de cada receta del recetario: data/recetario
// guarda el id en «cocina»; Buscar agrupa los países por región en
// data/categorias.json. Se muestra en la receta con su bandera.
export const CUISINES = {
  mexicana: ['🇲🇽', 'México', 'Mexico'], italiana: ['🇮🇹', 'Italia', 'Italy'], espanola: ['🇪🇸', 'España', 'Spain'],
  peruana: ['🇵🇪', 'Perú', 'Peru'], americana: ['🇺🇸', 'Estados Unidos', 'United States'], argentina: ['🇦🇷', 'Argentina', 'Argentina'],
  colombiana: ['🇨🇴', 'Colombia', 'Colombia'], cubana: ['🇨🇺', 'Cuba', 'Cuba'], salvadorena: ['🇸🇻', 'El Salvador', 'El Salvador'],
  caribena: ['🌴', 'Caribe', 'Caribbean'], centroamericana: ['🌎', 'Centroamérica', 'Central America'],
  japonesa: ['🇯🇵', 'Japón', 'Japan'], china: ['🇨🇳', 'China', 'China'], india: ['🇮🇳', 'India', 'India'],
  coreana: ['🇰🇷', 'Corea', 'Korea'], tailandesa: ['🇹🇭', 'Tailandia', 'Thailand'], vietnamita: ['🇻🇳', 'Vietnam', 'Vietnam'],
  griega: ['🇬🇷', 'Grecia', 'Greece'], libanesa: ['🇱🇧', 'Líbano', 'Lebanon'], tunecina: ['🇹🇳', 'Túnez', 'Tunisia'],
  mediterranea: ['🫒', 'Mediterráneo', 'Mediterranean'], asiatica: ['🥢', 'Asia', 'Asia'],
};
export function cuisineLabel(id, lang) {
  const c = CUISINES[id];
  return c ? `${c[0]} ${lang === 'en' ? c[2] : c[1]}` : '';
}
export const typeOf = (rec) => RECIPE_TYPES.find((x) => x.key === rec?.categoria) || RECIPE_TYPES[0];

export function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Muchas recetas (sobre todo de TheMealDB) traen marcas sueltas entre los
// pasos: "step 1", "STEP 2", "Paso 3", "1", "1.", "▢", o títulos como
// "DIRECTIONS:". No son pasos: se quitan, y también la numeración al
// principio de cada paso ("1. Precalienta…", "Step 2: Mix…"), porque la
// app pone la suya.
const STEP_MARKER_RE = /^(?:(?:step|paso|etapa)\s*\d+|\d+)\s*[.:)\-–—]?$/i;
const STEP_BULLET_RE = /^[▢☐□■•·*\-–—]+$/;
const STEPS_HEADING_RE = /^(?:directions?|instructions?|method|preparation|procedure|steps|instrucciones|preparaci[oó]n|elaboraci[oó]n|procedimiento|pasos|modo de preparaci[oó]n)\s*:?$/i;
const STEP_PREFIX_RE = /^(?:(?:step|paso|etapa)\s*\d+\s*[.:)\-–—]?\s+|\d+[.)](?!\d)\s*|[▢☐□•·*]\s*)/i;

function cleanStepLine(line) {
  const s = line.trim();
  if (!s || STEP_MARKER_RE.test(s) || STEP_BULLET_RE.test(s) || STEPS_HEADING_RE.test(s)) return '';
  return s.replace(STEP_PREFIX_RE, '').trim();
}

export function splitStepsIntoLines(stepsText) {
  if (!stepsText) return [];
  const rawLines = String(stepsText).split(/\r?\n+/).filter((s) => s.trim());
  const byNewline = rawLines.map(cleanStepLine).filter(Boolean);
  // Varias líneas (aunque al quitar las marcas quede una): un paso por línea.
  if (byNewline.length > 1 || (rawLines.length > 1 && byNewline.length)) return byNewline;
  // Un solo párrafo: se separa por frases.
  return String(stepsText)
    .split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ0-9])/)
    .map(cleanStepLine)
    .filter(Boolean);
}

// Guarda un ajuste en localStorage. Safari lanza un error si no queda espacio
// (o si el almacenamiento está desactivado): se avisa en lugar de perder el
// cambio en silencio. Devuelve si se guardó.
export function storeLocal(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    showToast(t('toast_storage_fail'));
    return false;
  }
}

// action opcional: { label, onClick } añade un botón (p. ej. "Deshacer") y
// deja el aviso visible más tiempo.
export function showToast(message, action = null) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('toast-has-action', Boolean(action));

  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      clearTimeout(el._timer);
      el.classList.add('hidden');
      action.onClick();
    }, { once: true });
    el.append(btn);
  }

  // Reiniciar la animación de entrada aunque ya estuviera visible.
  el.classList.add('hidden');
  void el.offsetWidth;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), action ? 4500 : 2600);
}

// Los Atajos (Apple Shortcuts) solo existen en iPhone, iPad y Mac.
// El iPad con iPadOS se presenta como "Macintosh", así que también entra.
export const IS_APPLE_DEVICE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

// Minutos de un tiempo escrito a mano: «1 h 20 min», «45 minutos», «PT20M».
export function minutesOf(text) {
  const s = normalizeText(text || '');
  if (!s) return 0;
  const iso = s.match(/^pt(?:(\d+)h)?(?:(\d+)m)?/);
  if (iso && (iso[1] || iso[2])) return Number(iso[1] || 0) * 60 + Number(iso[2] || 0);
  let total = 0;
  const h = s.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hora|horas|hour|hours)\b/);
  const m = s.match(/(\d+)\s*(?:m|min|mins|minuto|minutos|minute|minutes)\b/);
  if (h) total += Math.round(Number(h[1].replace(',', '.')) * 60);
  if (m) total += Number(m[1]);
  if (!h && !m) {
    const n = s.match(/^(\d+)$/);
    if (n) total = Number(n[1]);
  }
  return total;
}

// Minutos como texto: 135 → «2 h 15 min».
export function formatMinutes(n) {
  const h = Math.floor(n / 60);
  const m = n % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}
