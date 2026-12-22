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

const DATA_URL = new URL('../data/medidas.json?v=150', import.meta.url);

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
const formInfo = new Map(); // forma → { lang, base, plural, wordy }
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

let preparationList = [];
let formList = [];
let sectionList = [];

function buildIndex(data) {
  preparationList = data.preparaciones || [];
  formList = data.formas || [];
  sectionList = data.secciones || [];
  (data.medidas || []).forEach((m) => {
    byId.set(m.id, m);
    for (const lang of ['es', 'en']) {
      [m[lang], ...Object.keys(m[`${lang}_alt`] || {})].forEach((name) => {
        const forms = formsOf(name);
        // Las abreviaturas no cambian en plural («2 tbsp», «2 oz»).
        const wordy = forms.length > 1 && name !== m.en_corto && name !== m.simbolo;
        forms.forEach((f, i) => {
          if (formToId.has(f)) return;
          formToId.set(f, m.id);
          formInfo.set(f, { lang, base: name, plural: i > 0, wordy });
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

// Palabras de preparación (picado, en cubos, rallado, grande…), para el
// limpiador de recetas (cleaner.js).
export function getPreparations() {
  return preparationList;
}

// Formas de un ingrediente (semillas, hojas, ralladura…), para el limpiador.
export function getForms() {
  return formList;
}

// Nombres de secciones de una receta (masa, relleno, salsa…), para traducir
// los títulos («For the filling» → «Para el relleno»).
export function getSections() {
  return sectionList;
}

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
      + `\\s*(?:${units}(\\s+y\\s+(?:medio|media))?\\s*(\\([^)]*\\))?\\s*(?:(?:de|del|of)\\s+)?)?`,
      'd'
    );
  }
  return parseRe;
}

// «1 ½ tazas de harina» → { amount: 1.5, amountMax: null, unit: 'taza',
// rest: 'harina' }. Sin cantidad ni medida reconocidas: amount y unit null y
// rest es la línea entera (sin viñetas). «3 huevos» → 3 · null · «huevos».
export function parseQuantity(line) {
  const { text, m } = matchLine(line);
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
    // «3 rashers (100g) bacon»: el paréntesis de detrás de la medida.
    note: m[6] ? text.slice(m.index ?? 0).match(/\([^)]*\)/)?.[0] || null : null,
    rest: text.slice(m[0].length).trim()
  };
}

function matchLine(line) {
  const text = String(line ?? '').replace(/^[\s\-–•*·]+/, '');
  return { text, m: fold(text).match(getParseRe()) };
}

// ----- Ajustar raciones -----
const METRIC = new Set(['g', 'kg', 'mg', 'ml', 'l', 'cl', 'dl']);
const NICE_FRACTIONS = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];

// Cantidad escrita como en una receta. Gramos y mililitros redondeados
// (113,4 g → 115 g); tazas, cucharadas y piezas en fracciones de cocina
// (0,66 → ⅔, 1,5 → 1 ½).
export function formatAmount(n, unit, lang = 'es') {
  const locale = lang === 'en' ? 'en' : 'es';
  if (METRIC.has(unit)) {
    let v;
    if (n >= 100) v = Math.round(n / 5) * 5;
    else if (n >= 10) v = Math.round(n);
    else if (n >= 1) v = Math.round(n * 10) / 10;
    else v = Math.round(n * 100) / 100;
    return v.toLocaleString(locale, { maximumFractionDigits: 2 });
  }
  let whole = Math.floor(n);
  const frac = n - whole;
  let [value, char] = NICE_FRACTIONS.reduce((best, x) => (Math.abs(x[0] - frac) < Math.abs(best[0] - frac) ? x : best));
  if (value === 1) whole += 1;
  if (!whole && !char) char = n > 0 ? '⅛' : '0';
  return whole ? (char ? `${whole} ${char}` : String(whole)) : char;
}

// Plural de una palabra: «taza» → «tazas», «unidad» → «unidades», «galón» →
// «galones», «cup» → «cups», «pinch» → «pinches».
function pluralWord(w, lang) {
  if (!/^\p{L}+$/u.test(w)) return w;
  if (lang === 'en') {
    if (/(tomato|potato)$/i.test(w)) return `${w}es`;
    if (/[^aeiou]y$/i.test(w)) return `${w.slice(0, -1)}ies`;
    if (/(leaf|loaf|half)$/i.test(w)) return `${w.slice(0, -1)}ves`;
    return /(s|sh|ch|x)$/i.test(w) ? `${w}es` : `${w}s`;
  }
  if (/[aeiouáéíóú]$/i.test(w)) return `${w}s`;
  if (/s$/i.test(w)) return w;
  return `${w.replace(/[áéíóú](?=[^aeiouáéíóú]*$)/i, (c) => c.normalize('NFD')[0])}es`;
}

// Singular de una palabra: «limones» → «limón», «panes» → «pan», «tomates»
// → «tomate», «nueces» → «nuez», «eggs» → «egg». Si no está claro, igual.
function singularWord(w, lang = 'es') {
  if (!/^\p{L}+$/u.test(w)) return w;
  if (lang === 'en') {
    if (/(tomato|potato)es$/i.test(w)) return w.slice(0, -2);
    if (/[^aeiou]ies$/i.test(w)) return `${w.slice(0, -3)}y`;
    if (/(lea|loa|hal)ves$/i.test(w)) return `${w.slice(0, -3)}f`;
    if (/(ss|sh|ch|x)es$/i.test(w)) return w.slice(0, -2);
    return /[^s]s$/i.test(w) ? w.slice(0, -1) : w;
  }
  if (/ces$/i.test(w)) return `${w.slice(0, -3)}z`;
  if (/ones$/i.test(w)) return `${w.slice(0, -4)}ón`;
  if (/[aeiou][lrnd]es$/i.test(w)) return w.slice(0, -2);
  if (/[aeiou]s$/i.test(w) || /[^aeious]s$/i.test(w)) return w.slice(0, -1);
  return w;
}

// Palabras que concuerdan con el ingrediente: preparaciones (picado,
// rallado…) y colores o tamaños (rojo, grande) del diccionario.
let agreeingWords = null;
function agreesWithNoun(w) {
  if (!agreeingWords) {
    agreeingWords = new Set();
    for (const prep of preparationList) {
      if (!prep.varia && !prep.numero) continue;
      const last = fold(prep.es.split(' ').pop());
      const stem = prep.varia ? last.slice(0, -1) : last;
      (prep.varia ? ['o', 'a', 'os', 'as'].map((e) => stem + e) : [last, `${last}s`]).forEach((x) => agreeingWords.add(x));
    }
  }
  // También participios y colores: «moradas», «troceado», «cocidas».
  return agreeingWords.has(fold(w)) || /^(morad|rosad|dorad|[a-z]+(ad|id))[oa]s?$/.test(fold(w));
}

// La medida escrita en singular o plural según la nueva cantidad, sin tocar
// las abreviaturas: «1 taza» → «2 tazas», «2 cdas» sigue «cdas».
function unitText(original, plural) {
  const info = formInfo.get(fold(original).replace(/\s+/g, ' '));
  if (!info || !info.wordy || info.plural === plural) return original;
  return plural ? info.base.split(' ').map((w) => pluralWord(w, info.lang)).join(' ') : info.base;
}

// Idioma de una línea, para el plural de lo que va sin medida («1 huevo» →
// «2 huevos», «1 egg» → «2 eggs»).
// Las líneas limpias ya están en el idioma de la app; si la línea tiene
// señales claras de otro idioma, manda la línea.
const lineLang = (text, fallback = 'es') => {
  const t = ` ${text} `;
  if (/ de | del | y |[áéíóúñ]|\p{L}(?:ad|id)[oa]s? /iu.test(t)) return 'es';
  if (/ of | and |, /i.test(t)) return 'en';
  return fallback;
};

// «2 tazas de harina» × 0.5 → «1 taza de harina»; «3 huevos» × 2 →
// «6 huevos»; «1 huevo» × 2 → «2 huevos». Las líneas sin cantidad («Sal al
// gusto», «Pizca de sal») se dejan igual. Un paréntesis con números justo
// detrás de la medida («1 taza (240 ml)») se quita: ya no correspondería.
export function scaleLine(line, factor, lang = 'es') {
  if (!factor || factor === 1) return line;
  const { text, m } = matchLine(line);
  if (!m || !m.indices || (!m[1] && !m[3])) return line;
  const p = parseQuantity(line);
  if (p.amount === null) return line;
  const amount = p.amount * factor;
  const amountMax = p.amountMax !== null ? p.amountMax * factor : null;
  const shown = formatAmount(amount, p.unit, lang) + (amountMax !== null ? `-${formatAmount(amountMax, p.unit, lang)}` : '');
  const plural = (amountMax ?? amount) > 1;
  const [amtStart] = (m.indices[1] || m.indices[3]);
  const amtEnd = (m.indices[2] || m.indices[1] || m.indices[3])[1];
  let out = text.slice(0, amtStart) + shown;
  if (m[4]) {
    const [uStart, uEnd] = m.indices[4];
    out += text.slice(amtEnd, uStart) + unitText(text.slice(uStart, uEnd), plural);
    let pos = uEnd;
    if (m[5]) pos = m.indices[5][1];
    if (m[6] && /\d/.test(m[6])) {
      out += text.slice(pos, m.indices[6][0]).replace(/\s+$/, '');
      pos = m.indices[6][1];
    }
    return out + text.slice(pos);
  }
  // Sin medida, el nombre va detrás: «1 huevo» → «2 huevos», y con él las
  // palabras que concuerdan («1 cebolla picada» → «2 cebollas picadas»).
  const wasPlural = (p.amountMax ?? p.amount) > 1;
  const textLang = lineLang(text, lang);
  const change = (word) => {
    if (plural && !wasPlural) return pluralWord(word, textLang);
    if (!plural && wasPlural) return singularWord(word, textLang);
    return word;
  };
  // En inglés el nombre es la última palabra antes de la coma o el
  // paréntesis: «1 large onion, chopped» → «2 large onions, chopped».
  if (textLang === 'en') {
    return out + text.slice(amtEnd).replace(/^(\s+(?:\p{L}+\s+)*?)(\p{L}+)(?=\s*(?:[,(]|$))/u, (all, before, noun) => before + change(noun));
  }
  return out + text.slice(amtEnd).replace(/^(\s+)(\p{L}+)((?:\s+\p{L}+)*)/u, (all, sp, noun, more) => {
    let agreeing = textLang !== 'en';
    const rest = more.replace(/(\s+)(\p{L}+)/gu, (m, s2, w) => {
      if (agreeing && agreesWithNoun(w)) return s2 + change(w);
      agreeing = false;
      return m;
    });
    return sp + change(noun) + rest;
  });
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
