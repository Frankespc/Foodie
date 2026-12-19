// Diccionario de medidas (data/medidas.json): taza, cucharada, gramo,
// libra, diente, lata, minuto… Antes había dos listas de medidas sueltas en
// el código (recipes.js y cooking.js) que no coincidían; ahora salen de aquí.
//
// - parseQuantity: separa una línea de ingredientes en cantidad, medida y
//   el resto: «1 ½ tazas de harina» → 1.5 · taza · «harina».
// - quantityRanges: dónde hay cantidades en un texto, para resaltarlas en
//   el modo cocina («200 g», «10-15 min», «180 °C»).
//
// Se carga igual que los otros diccionarios: sin top-level await (ver
// ingredients.js), y main.js espera a measuresReady antes de pintar. Sin el
// diccionario todo sigue funcionando: solo se reconocen los números.

const DATA_URL = new URL('../data/medidas.json?v=89', import.meta.url);

// Minúsculas y sin tildes, letra por letra, para que las posiciones sigan
// valiendo en el texto original: «Cucharadas» → «cucharadas», «galón» → «galon».
const fold = (s) => Array.from(String(s ?? ''), (c) => {
  const lower = c.toLowerCase();
  if (lower.length !== c.length) return c;
  const nfd = lower.normalize('NFD');
  return nfd.length > 1 && /^[\u0300-\u036f]+$/.test(nfd.slice(1)) ? nfd[0] : lower;
}).join('');

const byId = new Map();
const formToId = new Map(); // forma (sin tildes, también en plural) → id
let unitsSource = ''; // alternativa de todas las formas, para las expresiones

// Plurales: «taza» → «tazas», «unidad» → «unidades», «cup» → «cups»,
// «pinch» → «pinches». En nombres de varias palabras, todas en plural
// («cucharadas soperas»). Las de una o dos letras (g, ml, oz) se dejan
// igual: sus plurales van escritos en el diccionario (lbs, kgs).
function formsOf(name) {
  const base = fold(name).trim();
  const words = base.split(/\s+/);
  const forms = new Set([base]);
  if (words.every((w) => /^[a-z]{3,}$/.test(w))) {
    const plural = (w) => (/[aeiou]$/.test(w) ? [`${w}s`] : [`${w}s`, `${w}es`]);
    let all = [''];
    for (const w of words) all = all.flatMap((p) => plural(w).map((v) => (p ? `${p} ${v}` : v)));
    all.forEach((f) => forms.add(f));
  }
  return [...forms];
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildIndex(data) {
  (data.medidas || []).forEach((m) => {
    byId.set(m.id, m);
    for (const lang of ['es', 'en']) {
      [m[lang], ...Object.keys(m[`${lang}_alt`] || {})].forEach((name) => {
        formsOf(name).forEach((f) => {
          if (!formToId.has(f)) formToId.set(f, m.id);
        });
      });
    }
  });
  // Las más largas primero: «cucharadita» antes que «cucharada», «fl oz»
  // antes que «oz».
  unitsSource = [...formToId.keys()]
    .sort((a, b) => b.length - a.length)
    .map((f) => escapeRe(f).replace(/ /g, '\\s+'))
    .join('|');
  qtyRe = null;
  parseRe = null;
}

export const measuresReady = fetch(DATA_URL)
  .then((res) => (res.ok ? res.json() : null))
  .then((data) => {
    if (data) buildIndex(data);
  })
  .catch(() => {
    console.warn('Foodie: no se pudo cargar el diccionario de medidas');
  });

export function getMeasure(id) {
  return byId.get(id) || null;
}

// ----- Cantidades -----
const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
const FRACTION_CHARS = Object.keys(FRACTIONS).join('');
const WORD_NUMBERS = {
  medio: 0.5, media: 0.5, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12,
  half: 0.5, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12
};
// «un», «una», «a»… solo cuentan delante de una medida: «una taza de leche»
// sí; «una cebolla» o «un poco de sal» se dejan como están.
const ARTICLES = ['un', 'una', 'uno', 'a', 'an'];

const NUM = `\\d+\\s+\\d+\\/\\d+|\\d+\\s*[${FRACTION_CHARS}]|\\d+\\/\\d+|[${FRACTION_CHARS}]|\\d+(?:[.,]\\d+)?`;
const AMOUNT = `${NUM}|(?:${Object.keys(WORD_NUMBERS).join('|')})(?![a-z])`;

// Medidas que tienen sentido sin cantidad delante: «pizca de sal». En el
// resto, sin número la primera palabra es parte del nombre: «Filete de res»,
// «Hoja santa».
const VAGUE_UNITS = new Set(['pizca', 'chorrito', 'punado', 'gota']);

function amountValue(text) {
  const s = text.trim();
  if (s in WORD_NUMBERS) return WORD_NUMBERS[s];
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = s.match(new RegExp(`^(\\d+)\\s*([${FRACTION_CHARS}])$`));
  if (m) return Number(m[1]) + FRACTIONS[m[2]];
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) / Number(m[2]);
  if (s in FRACTIONS) return FRACTIONS[s];
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

let parseRe = null;
function getParseRe() {
  if (!parseRe) {
    const units = unitsSource ? `(${unitsSource})(?![a-z0-9])\\.?` : '(?!)';
    parseRe = new RegExp(
      `^(?:(${AMOUNT})(?:\\s*(?:-|–|a|o|to|or)\\s*(${NUM}))?(?:\\s+(?:de|of)(?=\\s))?|(${ARTICLES.join('|')})(?=\\s+(?:${unitsSource || '(?!)'})(?![a-z0-9])))?`
      + `\\s*(?:${units}(\\s+y\\s+(?:medio|media))?\\s*(?:\\([^)]*\\))?\\s*(?:(?:de|del|of)\\s+)?)?`
    );
  }
  return parseRe;
}

// «1 ½ tazas de harina» → { amount: 1.5, amountMax: null, unit: 'taza',
// rest: 'harina' }. Sin cantidad ni medida reconocidas: amount y unit null y
// rest es la línea entera (sin viñetas). «3 huevos» → 3 · null · «huevos».
export function parseQuantity(line) {
  const text = String(line ?? '').replace(/^[\s\-–•*·]+/, '');
  const folded = fold(text);
  const m = folded.match(getParseRe());
  const amountText = m?.[1];
  const unitText = m?.[4];
  const unit = unitText ? formToId.get(unitText.replace(/\s+/g, ' ')) || null : null;
  const counted = Boolean(amountText || m?.[3]);
  if (!m || (!amountText && !unitText) || (!counted && !VAGUE_UNITS.has(unit))) {
    return { amount: null, amountMax: null, unit: null, rest: text.trim() };
  }
  return {
    // «1 litro y medio» → 1.5
    amount: amountText ? amountValue(amountText) + (m[5] ? 0.5 : 0) : (m[3] ? 1 : null),
    amountMax: m[2] ? amountValue(m[2]) : null,
    unit,
    rest: text.slice(m[0].length).trim()
  };
}

// ----- Cantidades dentro de un texto (modo cocina) -----
let qtyRe = null;
function getQtyRe() {
  if (!qtyRe) {
    const unit = unitsSource ? `|\\s*(?:${unitsSource})(?![a-z])` : '';
    qtyRe = new RegExp(
      `(?<![a-z0-9])(?:\\d+\\s+\\d+\\/\\d+|\\d+\\s*[${FRACTION_CHARS}]|\\d+(?:[.,]\\d+)?(?:\\/\\d+)?|[${FRACTION_CHARS}])(?:\\s*(?:-|–|a|to)\\s*\\d+(?:[.,]\\d+)?)?`
      + `(?:\\s*[°º]\\s*[cf]?(?![a-z])${unit})?`,
      'g'
    );
  }
  return qtyRe;
}

// Trozos de un texto que son cantidades: [{ start, end }]. «Hornea 20 min a
// 180 °C» → «20 min» y «180 °C».
export function quantityRanges(text) {
  const folded = fold(text);
  return [...folded.matchAll(getQtyRe())].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}
