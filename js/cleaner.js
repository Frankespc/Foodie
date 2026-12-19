// Limpiador de recetas: toda receta que llega de fuera (TheMealDB, Wikilibros,
// un enlace importado) pasa por aquí antes de mostrarse. Trabaja como los
// analizadores de ingredientes de referencia (el de NYT Cooking e
// ingredient-parser), en cuatro etapas, pero con los diccionarios en vez de
// un modelo entrenado:
//
//   1. Normalizar: fracciones, rangos, «200g» → «200 g», medidas dobles
//      («75g/3oz»), compuestas («1 lb 2 oz»), multiplicadas («2 x 400g»),
//      «aprox.», «(2)» al final…
//   2. Cantidad y medida: parseQuantity (measures.js).
//   3. Partir el resto en palabras, conservando cómo las escribió el autor,
//      y etiquetar cada una: NOMBRE (ingrediente), TAMAÑO, ESTADO,
//      PREPARACIÓN, USO, NOTA, SEPARADOR («y», «o», «,»), RELLENO («de»),
//      COMENTARIO (entre paréntesis) o DESCONOCIDA.
//   4. Escribir la línea en el idioma de la app a partir de las etiquetas.
//
// La confianza de una línea es la parte de sus palabras que entendió. Solo
// se reescribe entera si la confianza es 1: si queda algo sin entender,
// traducir el resto cambiaría el significado («Fish Sauce» no es «pescado»).
//
// - Inglés (con la app en español o en inglés) y español con la app en
//   inglés: se reescribe con el diccionario.
// - Español con la app en español: solo se ordenan cantidad y medida; el
//   resto queda con las palabras del autor (lonchas, atado, bote).
// - Utensilios y títulos («Para el relleno:») se dejan igual.
// - Los pasos no se tocan: son texto libre y harían falta un traductor.
// El original se guarda en ingredientesOriginal («Ver original»).

import { normalizeText } from './utils.js?v=102';
import { findIngredients, getIngredient, keysOfWord, phraseOf, isProperEnglish, isMassEnglish } from './ingredients.js?v=102';
import { isUtensilLine } from './utensils.js?v=102';
// Qué es cada línea lo decide el organizador; aquí solo se deja igual.
import { isSectionLine } from './organizer.js?v=102';
import { parseQuantity, formatAmount, getMeasure, getPreparations, getForms, getSections } from './measures.js?v=102';

export const CLEANER_VERSION = 9;

const capitalize = (s) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

// =====================================================================
// 1. Normalizar
// =====================================================================

const FRACTION = '\\d+(?:[.,]\\d+)?(?:\\s+\\d+\\/\\d+)?|\\d+\\/\\d+|[½¼¾⅓⅔⅛]';
const NUM_WORD = { a: 1, an: 1, one: 1, half: 0.5 };
const toNumber = (text) => parseQuantity(`${text} x`).amount;
const APPROX_RE = /^(?:about|approx\.?|approximately|around|roughly|aprox\.?|aproximadamente|alrededor de|unos|unas)\s+(?=[\d½¼¾⅓⅔])/i;

// Cada paso recibe el texto y devuelve el texto. El orden importa.
const NORMALIZE_STEPS = [
  // Espacios, guiones largos y entidades HTML que a veces trae una web.
  (t) => t.replace(/[\u2013\u2014]/g, '-').replace(/&frac12;/g, '½').replace(/&frac14;/g, '¼').replace(/&frac34;/g, '¾')
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(),
  // Punto de miles: «1.000 g», «1.500 ml» son mil y mil quinientos (nadie
  // escribe «1,5 g» con tres decimales). Solo con gramos y mililitros.
  (t) => t.replace(/^(\d{1,3})\.(\d{3})(?=\s*(?:g|gr|grs|gramos|grams|ml|cc|mililitros)\b)/i, '$1$2'),
  // Precios: «($1.99)».
  (t) => t.replace(/\s*\(\s*\$\s*\d+(?:[.,]\d+)?\s*\)/g, ''),
  // Medida doble: «75g/3oz», «50g/1¾oz» → «75g», «50g».
  // (También compuesta: «650g/1lb 8oz» → «650g».)
  (t) => t.replace(/^([\d.,½¼¾⅓⅔]+\s*(?:g|kg|ml|l)\b)\s*\/\s*[\d.,½¼¾⅓⅔]+\s*(?:oz|lb|fl ?oz|pt|cups?)\b\.?(?:\s*\d+(?:[.,]\d+)?\s*oz\b\.?)?/i, '$1'),
  // Tamaño de lata con guion: «1 - 14-ounce can X», «14-ounce can X» → «1 can X (14 oz)».
  (t) => t.replace(/^(?:(\d+)\s*(?:-\s*|\s+))?(\d+(?:[.,]\d+)?)-(ounce|oz|gram|g|ml)\s+(cans?|tins?|jars?|packages?|packets?)\b(.*)$/i,
    (m, n, size, u, kind, rest) => `${n || 1} ${kind}${rest} (${size} ${u})`),
  // «1½» → «1 ½»; «11/2 taza» es 1 ½ (falta el espacio).
  (t) => t.replace(/(\d)([½¼¾⅓⅔⅛])/g, '$1 $2').replace(/^(\d)([13]\/[24])\b/, '$1 $2'),
  // «1 and 1/2», «1 y 1/2», «1 & 1/2» → «1 1/2».
  (t) => t.replace(/^(\d+)\s+(?:and|y|&)\s+(\d\/\d|[½¼¾⅓⅔])/i, '$1 $2'),
  // «1 kg y 1/2 de cebollas», «1 kg y medio» → «1 1/2 kg de cebollas».
  // Solo si detrás viene «de» o nada: en «2 huevos y 1/2 taza de leche» el
  // medio es de otra cosa.
  (t) => t.replace(/^(\d+)\s*([a-záéíóú.]+)\s+y\s+(?:1\/2|½|medio|media)(?=\s+de\b|\s*\.?$)/i, '$1 1/2 $2'),
  // Rangos con palabras: «1 to 2», «2 a 3» → «1-2», «2-3».
  (t) => t.replace(/^(\d+(?:[.,]\d+)?)\s+(?:to|a)\s+(\d+(?:[.,]\d+)?)\b/i, '$1-$2'),
  // Compuesta: «1 lb 2 oz» → «18 oz».
  // (En libras si las onzas son un cuarto, media o tres cuartos: «1 ¼ lb».)
  (t) => t.replace(/^(\d+)\s*(?:lbs?|pounds?)\s+(\d+(?:[.,]\d+)?)\s*(?:oz|ounces?)\b/i, (m, lb, oz) => {
    const ounces = Number(oz.replace(',', '.'));
    return ounces % 4 === 0 ? `${Number(lb) + ounces / 16} lb` : `${Number(lb) * 16 + ounces} oz`;
  }),
  // Tamaño de la lata delante: «1 (12 oz) can coconut milk» → «1 can coconut milk (12 oz)».
  (t) => t.replace(/^(\d+)\s*\(([^()]+)\)\s*(tins?|cans?|jars?|packets?|packs?|packages?|latas?|botes?|frascos?|paquetes?)\b(.*)$/i, '$1 $3$4 ($2)'),
  // Lata sin número: «400g can chickpeas» → «1 can chickpeas (400g)».
  (t) => t.replace(/^(\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|oz))\s+(tins?|cans?|jars?)\b(.*)$/i, '1 $2$3 ($1)'),
  // Latas multiplicadas: «2 x 400g tins beans» → «2 tins (400g) beans».
  (t) => t.replace(/^(\d+)\s*x\s*(\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|oz))\s+(tins?|cans?|jars?|packets?|packs?|latas?|botes?|frascos?)\b(.*)$/i, '$1 $3$4 ($2)'),
  // Multiplicada: «2 x 400g» → «800 g».
  (t) => t.replace(/^(\d+)\s*x\s*(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l|oz)\b/i, (m, n, q, u) => `${Number(n) * Number(q.replace(',', '.'))} ${u}`),
  // Cantidad al final: «Nabo (1)» → «1 Nabo».
  (t) => t.replace(/^(\D[^(]*?)\s*\((\d+(?:[.,]\d+)?)\)\.?$/, '$2 $1')
];

// Al traducir, la cantidad entre paréntesis al final pasa delante:
// «Pescado (½ kilo)» → «½ kilo Pescado», «Cebolla (1 mediana, picada)» →
// «1 mediana, picada Cebolla». En español con la app en español no: se
// respetan las palabras del autor.
const TRAILING_AMOUNT_RE = /^([^\d(][^(]*?)\s*\(((?:\d+(?:[.,]\d+)?(?:-\d+)?|[½¼¾⅓⅔]|media|medio|una|un|one|half)(?![\d\p{L}])[^()]*|\d+(?:[.,]\d+)?\s*[a-z]+)\)\.?$/iu;

export function normalizeLine(raw, { reorder = false } = {}) {
  let text = NORMALIZE_STEPS.reduce((t, step) => step(t), String(raw ?? ''));
  if (reorder) text = text.replace(TRAILING_AMOUNT_RE, '$2 $1');
  // «About 2 cups», «aprox. 200 g»: se anota y se quita para leer la cantidad.
  const approx = APPROX_RE.test(text);
  if (approx) text = text.replace(APPROX_RE, '');
  return { text, approx };
}

// =====================================================================
// 3. Palabras y etiquetas
// =====================================================================

// Palabras, comas y paréntesis, con su forma original y la normalizada
// (la misma que usa findIngredients, para que los índices coincidan).
function tokenize(text) {
  const tokens = [];
  let depth = 0;
  let group = 0;
  let afterComma = false;
  for (const m of String(text).matchAll(/[(),]|[\p{L}\p{N}]+(?:['’]\p{L}+)?/gu)) {
    const word = m[0];
    if (word === '(') { depth++; group++; continue; }
    if (word === ')') { depth = Math.max(0, depth - 1); continue; }
    if (word === ',') { tokens.push({ orig: ',', norm: ',', punct: true, inParens: depth > 0 }); afterComma = true; continue; }
    for (const norm of normalizeText(word).split(' ').filter(Boolean)) {
      tokens.push({ orig: word, norm, inParens: depth > 0, group: depth > 0 ? group : 0, afterComma });
    }
  }
  return tokens;
}

// Palabras de relleno: no cuentan para entender la línea.
const FILLER = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'en', 'para', 'al', 'a', 'con', 'aprox',
  'of', 'the', 'an', 'to', 'for', 'into', 'some', 'about', 'approx', 'approximately', 'plus', 'cut', 'pieces', 'piece', 'each', 'cada', 'uno',
  'in', 'with', 'freshly', 'recien', 'cortado', 'cortada', 'cortados', 'cortadas', 'muy'
]);
const SEPARATORS = new Set(['y', 'o', 'u', 'and', 'or', '&']);

// Preparaciones del diccionario, por su forma normalizada.
let prepIndex = null;
let prepMaxWords = 1;

// Formas en español que concuerdan: picado, picada, picados, picadas. Cambia
// la última palabra: «finamente picado» → «finamente picadas».
function spanishForms(p) {
  const words = p.es.split(' ');
  const last = words.pop();
  const lead = words.length ? `${words.join(' ')} ` : '';
  if (p.varia && /o$/.test(last)) return ['o', 'a', 'os', 'as'].map((e) => `${lead}${last.slice(0, -1)}${e}`);
  if (p.numero) return [p.es, `${lead}${last}s`];
  return [p.es];
}

function getPrepIndex() {
  if (!prepIndex) {
    prepIndex = new Map();
    // Las de «solo_frases» («light», «sea») solo se ponen desde una frase del
    // diccionario («light brown sugar»): sueltas significan otras cosas.
    for (const p of getPreparations().filter((x) => !x.solo_frases)) {
      for (const key of prepNames(p)) {
        if (!key || prepIndex.has(key)) continue;
        prepIndex.set(key, p);
        prepMaxWords = Math.max(prepMaxWords, key.split(' ').length);
      }
    }
  }
  return prepIndex;
}

// Todos los nombres de una preparación, normalizados, en los dos idiomas.
function prepNames(p) {
  return [...spanishForms(p), ...Object.keys(p.es_alt || {}), p.en, ...Object.keys(p.en_alt || {})].map(normalizeText);
}

const PREP_LABEL = { tamano: 'SIZE', estado: 'STATE', uso: 'PURPOSE', nota: 'NOTE' };

// Formas del ingrediente (semillas, hojas, ralladura…), por su forma normalizada.
let formIndex = null;
function getFormIndex() {
  if (!formIndex) {
    formIndex = new Map();
    for (const fm of getForms()) {
      for (const n of [fm.es, ...Object.keys(fm.es_alt || {}), fm.en, ...Object.keys(fm.en_alt || {})]) {
        const key = normalizeText(n);
        if (key && !formIndex.has(key)) formIndex.set(key, fm);
      }
    }
  }
  return formIndex;
}

// ¿Es una medida que se cuenta por piezas? («fillet», «bunch», «bulb»).
function measureOfWord(word) {
  const q = parseQuantity(`1 ${word}`);
  return q.unit && !normalizeText(q.rest) && getMeasure(q.unit)?.tipo === 'unidad' ? q.unit : null;
}

// Una preparación que lleva dentro el nombre de un ingrediente gana a ese
// ingrediente: en «mantequilla sin sal» y «cebolla en vinagre», la sal y el
// vinagre no son otro ingrediente. Y una preparación pegada detrás de otro
// nombre, sin coma ni «y», es una preparación: «verduras tostadas» (no la
// tostada de maíz). «chiles en vinagre» no cambia: es un nombre entero.
function preferPreps(found, tokens, words) {
  const index = getPrepIndex();
  const isPrep = (from, len) => from >= 0 && from + len <= words.length && index.has(words.slice(from, from + len).map((w) => w.norm).join(' '));
  const adjacent = (a, b) => tokens.indexOf(words[b]) === tokens.indexOf(words[a]) + 1;
  const owner = (k) => found.find((f) => k >= f.start && k < f.start + f.len);
  return found.filter((f, n) => {
    const prev = found[n - 1];
    if (prev && prev.start + prev.len === f.start && adjacent(f.start - 1, f.start) && isPrep(f.start, f.len)) return false;
    for (let len = f.len + 1; len <= prepMaxWords; len++) {
      for (let s = f.start + f.len - len; s < f.start; s++) {
        const span = Array.from({ length: len }, (_, k) => s + k);
        if (isPrep(s, len) && span.every((k) => !owner(k) || owner(k) === f)) return false;
      }
    }
    return true;
  });
}

// Etiqueta cada palabra. Devuelve { tokens, words, found, preps, confidence }.
export function labelTokens(rest, { hasUnit = false, lang = null } = {}) {
  const tokens = tokenize(rest);
  const words = tokens.filter((t) => !t.punct);
  // Ingredientes: la frase más larga que exista en el diccionario.
  const found = preferPreps(findIngredients(words.map((t) => t.norm).join(' '), lang), tokens, words);
  // Un sinónimo declarado en «frases» con un rasgo lo conserva: «red
  // peppers» es pimiento + rojo, «garlic cloves» es ajo + diente (el
  // validador no deja otros sinónimos con rasgo).
  const preps = [];
  // Las palabras de la receta con que se dijo cada preparación.
  const prepWords = new Map();
  const forms = [];
  let measure = null;
  for (const f of found) {
    const phraseWords = words.slice(f.start, f.start + f.len);
    const rasgo = phraseOf(phraseWords.map((w) => w.norm))?.rasgo || '';
    const [kind, id] = rasgo.includes(':') ? rasgo.split(':') : ['prep', rasgo];
    if (kind === 'medida' && getMeasure(id)) measure = { unit: id, plural: /[^s]s$/.test(phraseWords[phraseWords.length - 1].norm) };
    const trait = kind === 'forma' ? getForms().find((fm) => fm.id === id) : kind === 'prep' ? getPreparations().find((p) => p.id === id) : null;
    if (trait) (kind === 'forma' ? forms : preps).push(trait);
  }
  // Una palabra que significa cosas distintas según el país («habichuela»:
  // frijol en el Caribe, ejote en Colombia) no se traduce: se marca dudosa.
  for (const f of found) {
    for (let k = f.start; k < f.start + f.len; k++) words[k].label = f.ids.length > 1 ? 'AMBIGUOUS' : 'NAME';
  }
  // Preparaciones, tamaños, usos…
  const index = getPrepIndex();
  for (let i = 0; i < words.length;) {
    if (words[i].label) { i++; continue; }
    let hit = null;
    let len = Math.min(prepMaxWords, words.length - i);
    for (; len >= 1; len--) {
      if (words.slice(i, i + len).some((w) => w.label)) continue;
      hit = index.get(words.slice(i, i + len).map((w) => w.norm).join(' '));
      if (hit) break;
    }
    if (hit) {
      if (!preps.includes(hit)) preps.push(hit);
      prepWords.set(hit, words.slice(i, i + len).map((w) => w.norm).join(' '));
      for (let k = i; k < i + len; k++) words[k].label = PREP_LABEL[hit.tipo] || 'PREP';
      i += len;
    } else i++;
  }
  // Formas («cumin seeds», «semillas de comino») y medidas detrás del nombre
  // («salmon fillet», «coriander bunch»).
  const fIndex = getFormIndex();
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.label) continue;
    const two = i + 1 < words.length && !words[i + 1].label ? fIndex.get(`${w.norm} ${words[i + 1].norm}`) : null;
    const fm = two || fIndex.get(w.norm);
    if (fm) {
      if (!forms.includes(fm)) forms.push(fm);
      w.label = 'FORM';
      if (two) { words[i + 1].label = 'FORM'; i++; }
      continue;
    }
    // Con otra medida delante («500g Beef Fillet») no se puede usar: queda sin entender.
    // Tampoco tras «en» («plátanos en pedacitos» no es una medida).
    const prev = words[i - 1]?.norm;
    const unit = !measure && !w.inParens && !hasUnit && prev !== 'en' && prev !== 'in' ? measureOfWord(w.orig) : null;
    if (unit) { measure = { unit, plural: /[^s]s$/i.test(w.norm) }; w.label = 'MEASURE'; }
  }

  // El resto: separadores, relleno, números, comentarios o desconocidas.
  for (const w of words) {
    if (w.label) continue;
    if (SEPARATORS.has(w.norm)) w.label = 'SEP';
    else if (FILLER.has(w.norm)) w.label = 'FILLER';
    else if (/^\d+$/.test(w.norm)) w.label = 'NUM';
    else if (w.inParens) w.label = 'COMMENT';
    else w.label = 'UNKNOWN';
  }
  const content = words.filter((w) => !['SEP', 'FILLER', 'NUM'].includes(w.label));
  const known = content.filter((w) => !['UNKNOWN', 'COMMENT', 'AMBIGUOUS'].includes(w.label));
  return { tokens, words, found, preps, prepWords, forms, measure, confidence: content.length ? known.length / content.length : 0 };
}

// Lo que va entre paréntesis: una cantidad («(400 g)») o un comentario con
// alguna palabra que no se entiende («(de lata)»). Si todo lo de dentro se
// entiende («(optional)», «(1 mediana, picada)»), ya está en las etiquetas.
function parenComments(rest, words) {
  return [...String(rest).matchAll(/\(([^()]*)\)/g)].map((m, k) => ({ text: m[1].trim(), group: k + 1 }))
    .filter(({ text, group }) => {
      if (!text) return false;
      const q = parseQuantity(text);
      if (q.amount !== null && q.unit) return true;
      return words.some((w) => w.group === group && w.label === 'COMMENT');
    })
    .map(({ text }) => text);
}

// =====================================================================
// 4. Escribir
// =====================================================================

// ----- Español: género y plural -----
// Género del sustantivo: el «genero» del ingrediente en el diccionario si lo
// tiene (la leche, la sal, el maracuyá) y si no, por cómo acaba.
function isFeminine(noun, id = null) {
  const g = id && getIngredient(id)?.genero;
  if (g) return g === 'f';
  let w = normalizeText(noun).split(' ')[0] || '';
  if (/[aeiou]s$/.test(w)) w = w.slice(0, -1);
  else if (/[^aeiou]es$/.test(w)) w = w.slice(0, -2);
  return /(a|cion|dad|tud|umbre)$/.test(w);
}

function pluralEs(word) {
  if (/[aeiouáéíóú]$/i.test(word)) return `${word}s`;
  if (/z$/i.test(word)) return `${word.slice(0, -1)}ces`;
  if (/s$/i.test(word)) return word;
  return `${word.replace(/[áéíóú](?=[^aeiouáéíóú]*$)/i, (c) => c.normalize('NFD')[0])}es`;
}

function pluralEn(word) {
  if (/ss$/i.test(word)) return `${word}es`; // glass → glasses
  if (/s$/i.test(word) || /fish$/i.test(word)) return word; // ya en plural, o «fish»
  if (/(tomato|potato|mango|echo|hero)$/i.test(word)) return `${word}es`;
  if (/^(leaf|loaf|half)$/i.test(word)) return `${word.slice(0, -1)}ves`;
  if (/(sh|ch|x)$/i.test(word)) return `${word}es`;
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}

// Nombre en plural: en español el sustantivo y sus adjetivos hasta el primer
// «de» («cebolla morada» → «cebollas moradas», «pechuga de pollo» →
// «pechugas de pollo», «masa para empanadas» → «masas para empanadas»); en
// inglés la última palabra antes de «in», «of» o «with» («red onion» → «red
// onions»). Donde la regla no acierta, el diccionario lo dice («es_plural»,
// «en_plural»: «tomates cereza», «shrimp»).
// Posición del sustantivo en un nombre inglés: la última palabra antes de
// «in», «of» o «with» («chipotle peppers in adobo», «hearts of palm»).
function headEn(words) {
  const cut = words.findIndex((w, k) => k > 0 && ['in', 'of', 'with'].includes(w));
  return (cut === -1 ? words.length : cut) - 1;
}

function pluralName(name, lang, id = null) {
  const ing = id && getIngredient(id);
  if (ing && ing[lang] === name && ing[`${lang}_plural`]) return ing[`${lang}_plural`];
  const words = name.split(' ');
  if (lang === 'en') {
    const head = headEn(words);
    return words.map((w, k) => (k === head ? pluralEn(w) : w)).join(' ');
  }
  let stop = false;
  return words.map((w) => {
    if (stop || ['de', 'del', 'en', 'con', 'al', 'para', 'a', 'sin', 'y'].includes(w)) { stop = true; return w; }
    return pluralEs(w);
  }).join(' ');
}

// ¿Viene en plural el nombre encontrado? Se mira el sustantivo: en español la
// primera palabra («tomates cereza»), en inglés la última antes de «of»
// («cherry tomatoes», «hearts of palm»), y no cuenta si el nombre ya es así en
// singular («frutos rojos»).
function foundPlural(f, words, id, from) {
  const ing = getIngredient(id);
  if (!f || !ing) return false;
  const own = normalizeText(ing[from] || '').split(' ');
  const phrase = words.slice(f.start, f.start + f.len).map((w) => w.norm);
  const [said, canon] = from === 'es' ? [phrase[0], own[0]] : [phrase[headEn(phrase)], own[headEn(own)]];
  return /[^s]s$/.test(said || '') && !/s$/.test(canon || '');
}

// La preparación escrita en español concordando con el nombre:
// picado + femenino plural → picadas; grande + plural → grandes.
function agreePrep(p, feminine, plural) {
  const words = p.es.split(' ');
  const last = words.pop();
  const lead = words.length ? `${words.join(' ')} ` : '';
  if (p.varia && /o$/.test(last)) return `${lead}${last.slice(0, -1)}${feminine ? 'a' : 'o'}${plural ? 's' : ''}`;
  if (p.numero && plural) return `${lead}${last}s`;
  return p.es;
}

// ----- Inglés: mayúsculas -----
// TheMealDB escribe cada palabra con mayúscula («Dark Chocolate Chips»): se
// pasa a minúscula salvo los nombres propios («palabras_en» del diccionario).
const properWord = (w) => (isProperEnglish(normalizeText(w)) ? w.charAt(0).toLocaleUpperCase() + w.slice(1).toLocaleLowerCase() : w);

function properCaseEn(text) {
  const words = String(text).split(' ');
  const titled = words.filter((w) => /^\p{Lu}/u.test(w)).length;
  const counted = words.filter((w) => /^\p{L}/u.test(w)).length;
  // Solo si el autor puso mayúsculas en casi todo: si no, se respeta.
  if (titled < Math.max(1, counted - 1)) return text;
  return words.map((w) => properWord(w.toLocaleLowerCase())).join(' ');
}

// ----- Medidas -----
// Al pasar a español, onzas, libras y pintas se dan en gramos y mililitros
// («metrica» en el diccionario); tazas y cucharadas se quedan.
function toMetric(unit, amount, amountMax) {
  const target = getMeasure(unit)?.metrica;
  if (!target || amount === null) return { unit, amount, amountMax };
  const base = getMeasure(unit).base || 1;
  let a = amount * base;
  let b = amountMax !== null ? amountMax * base : null;
  let u = target;
  if ((b ?? a) >= 1000) {
    u = target === 'g' ? 'kg' : 'l';
    a /= 1000;
    if (b !== null) b /= 1000;
  }
  return { unit: u, amount: a, amountMax: b };
}

function unitName(unit, lang, plural) {
  const m = getMeasure(unit);
  if (!m) return '';
  if (m.simbolo) return m.id;
  if (lang === 'en') {
    if (m.en_corto) return m.en_corto;
    return plural ? m.en.split(' ').map((w, i, all) => (i === all.length - 1 ? pluralEn(w) : w)).join(' ') : m.en;
  }
  return plural ? m.es.split(' ').map(pluralEs).join(' ') : m.es;
}

function quantityText(unit, amount, amountMax, lang) {
  if (amount === null) return '';
  // Kilos y litros con medio o cuarto: «½ kg» mejor que «0,5 kg».
  const fraction = getMeasure(unit)?.simbolo && ['kg', 'l'].includes(unit) && [0.25, 0.5, 0.75].includes(amount % 1) && amountMax === null;
  const u = fraction ? null : unit;
  return formatAmount(amount, u, lang) + (amountMax !== null ? `-${formatAmount(amountMax, u, lang)}` : '');
}

// «aprox.» vale para cualquier género («unos 2 tazas» no).
const APPROX_TEXT = { es: 'aprox.', en: 'about' };

// «Juice of 1 lemon», «zest and juice of 2 limes»: TheMealDB lo pone así.
const JUICE_RE = /^(?:(?:finely\s+)?grated\s+)?(zest and juice|juice and zest|juice|zest)\s+of\s+(\d+(?:\/\d+)?|½|¼|¾|a|an|one|half)\s+(.+)$/i;
const JUICE_ES_RE = /^(?:el\s+|la\s+)?((?:jugo|zumo|ralladura)(?:\s+y\s+(?:jugo|zumo|ralladura))?)\s+de\s+(\d+(?:\/\d+)?|½|¼|un|una|medio|media)\s+([^(),]+?)\.?$/i;
const NUM_WORD_ES = { un: 1, una: 1, medio: 0.5, media: 0.5 };
const JUICE_TEXT = {
  es: { juice: 'Jugo de', zest: 'Ralladura de', 'zest and juice': 'Ralladura y jugo de', 'juice and zest': 'Ralladura y jugo de' },
  en: { juice: 'Juice of', zest: 'Zest of', 'zest and juice': 'Zest and juice of', 'juice and zest': 'Zest and juice of' }
};

// Lo que va detrás de «juice of 1»: exactamente una fruta («Juice of 1 Fish
// Sauce» o «Juice of 2 limes and 1 orange» no), y tras una coma, si acaso,
// solo preparaciones o usos que se entiendan («, to serve»). Si no, null y
// la línea sigue el camino normal.
function juiceFruit(text, lang) {
  const [fruitText, ...tail] = String(text).replace(/\.$/, '').split(',');
  const fruits = findIngredients(normalizeText(fruitText), lang);
  const f = fruits.length === 1 ? fruits[0] : null;
  if (!f || f.start !== 0 || f.ids.length !== 1 || f.len !== normalizeText(fruitText).split(' ').length) return null;
  if (getIngredient(f.ids[0])?.cat !== 'frutas') return null;
  const rest = tail.join(',').trim();
  if (!rest) return { id: f.ids[0], preps: [] };
  const lab = labelTokens(rest, { lang });
  if (lab.confidence < 1 || lab.found.length || lab.forms.length || lab.measure) return null;
  return { id: f.ids[0], preps: lab.preps };
}

function juiceLine(kind, n, { id, preps }, to) {
  const fruit = getIngredient(id)[to];
  let text = `${JUICE_TEXT[to][kind]} ${formatAmount(n, null, to)} ${n > 1 ? pluralName(fruit, to) : fruit}`;
  const shown = preps.filter((x) => x.tipo !== 'nota');
  // Concuerda con «jugo» / «ralladura»: «ralladura rallada», «jugo colado».
  if (shown.length) text += to === 'en' ? `, ${shown.map((x) => x.en).join(', ')}` : ` ${shown.map((x) => agreePrep(x, kind === 'zest', false)).join(' ')}`;
  if (preps.some((x) => x.tipo === 'nota')) text += to === 'es' ? ' (opcional)' : ' (optional)';
  return { text, kind: 'ingredient', ids: [id], confidence: 1 };
}

// Español con la app en español: solo cantidad y medida, con las palabras
// del autor (las abreviaturas, el singular y plural y los números sí).
function tidySpanish(raw, src, p, found, ids, approx) {
  const kind = ids.length ? 'ingredient' : 'other';
  // Sin número («Ramitas de cilantro») o con algo raro detrás de la cantidad
  // («1+1/2 taza»): se deja como está.
  if (p.amount === null || /^(y|o|ó|e|and|or)\s/i.test(p.rest) || /^\s*\d+\s*\+/.test(src)) return { text: raw, kind, ids };
  const plural = (p.amountMax ?? p.amount ?? 1) > 1;
  const qty = quantityText(p.unit, p.amount, p.amountMax, 'es');
  let unit = '';
  if (p.unit) {
    const canon = unitName(p.unit, 'es', plural);
    const at = src.lastIndexOf(p.rest);
    const written = (at > 0 ? src.slice(0, at) : '')
      .replace(/^[\d\s½¼¾⅓⅔⅛.,/-]+(?:(?:y|o|ó|a|or|to)\s+[\d\s½¼¾⅓⅔⅛.,/-]+)?/i, '')
      .replace(/^(un|una|uno|unos|unas|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|medio|media|a|an|one|two|three|four|five|six|half)\s+/i, '')
      .replace(/\s+(de|of)\s*$/i, '').trim();
    const wn = normalizeText(written);
    const forms = [unitName(p.unit, 'es', false), unitName(p.unit, 'es', true)].map(normalizeText);
    const m = getMeasure(p.unit);
    const metric = m?.tipo === 'peso' || (m?.tipo === 'volumen' && !['taza', 'cucharada', 'cucharadita'].includes(p.unit));
    const abbreviation = /\.$/.test(written) || (wn.length <= 5 && !/[aeiou].*[aeiou]/.test(wn));
    unit = !written || forms.includes(wn) || abbreviation || metric ? canon : written.toLocaleLowerCase();
  }
  // «de» solo si el ingrediente va justo detrás («50 g mantequilla» →
  // «50 g de mantequilla»), no en «1 lata pequeña de maíz».
  const restDe = /^(de|of)\s/i.test(p.rest);
  const before = src.slice(0, Math.max(0, src.lastIndexOf(p.rest)));
  const hadDe = /\b(de|of)\s*$/i.test(before);
  const needsDe = p.unit && !restDe && (hadDe || found[0]?.start === 0);
  const head = [approx ? APPROX_TEXT.es : '', qty, unit].filter(Boolean).join(' ');
  const text = capitalize(head ? `${head}${p.rest ? (needsDe ? ' de ' : ' ') + p.rest : ''}` : p.rest);
  return { text, kind, ids };
}

// Cuando no se entiende entera: la medida en el idioma de la app y el
// ingrediente tal como venía («1 cucharada de orange blossom water»).
// Una cantidad entre paréntesis, en el idioma y las medidas de destino.
// Vacía si repite en gramos lo que la línea ya dice en gramos
// («8 ounces (230 grams)» → «225 g», no «225 g (230 g)»).
const METRIC_UNITS = new Set(['g', 'kg', 'mg', 'ml', 'l', 'cl', 'dl']);
function amountNote(a, to, lineUnit) {
  const q = to === 'es' ? toMetric(a.unit, a.amount, a.amountMax) : a;
  if (METRIC_UNITS.has(q.unit) && METRIC_UNITS.has(lineUnit)) return '';
  return [quantityText(q.unit, q.amount, q.amountMax, to), unitName(q.unit, to, (q.amountMax ?? q.amount) > 1)].join(' ');
}

function unitOnly(src, p, from, to, ids, approx) {
  const { unit, amount, amountMax } = to === 'es' ? toMetric(p.unit, p.amount, p.amountMax) : p;
  // El paréntesis de cantidad del final también se escribe en el destino.
  p = { ...p, rest: p.rest.replace(/\s*\(([^()]*)\)$/, (m, inner) => {
    const q = parseQuantity(inner);
    if (q.amount === null || !q.unit || normalizeText(q.rest)) return m;
    const note = amountNote(q, to, unit);
    return note ? ` (${note})` : '';
  }) };
  const plural = (amountMax ?? amount ?? 1) > 1;
  const qty = quantityText(unit, amount, amountMax, to);
  const unitWord = unit ? unitName(unit, to, plural) : '';
  const head = [approx ? APPROX_TEXT[to] : '', qty, unitWord].filter(Boolean).join(' ');
  const joiner = unitWord && to === 'es' ? ' de ' : ' ';
  const rest = from === 'en' && head ? properCaseEn(p.rest) : p.rest;
  return { text: capitalize(head ? `${head}${joiner}${rest}` : rest), kind: ids.length ? 'ingredient' : 'other', ids };
}

// =====================================================================
// La línea entera
// =====================================================================

// ----- Títulos de sección -----
// Qué títulos son lo decide el organizador; aquí solo se traducen, como
// cualquier otra línea: «For the filling:» → «Para el relleno:», «FOR THE
// DOUGH» → «PARA LA MASA», «— Sauce —» → «— Salsa —», «Para decorar» → «To
// garnish», «For the chicken» → «Para el pollo». Lo que no se conoce se queda
// como venía.
function translateSection(raw, from, to) {
  const m = String(raw).match(/^(\s*[-–—=*_]{1,3}\s*)?(.*?)(\s*[-–—=*_]{1,3}\s*)?(:?)\s*$/);
  if (!m) return raw;
  const [, pre = '', core, post = '', colon] = m;
  const norm = normalizeText(core);
  // Un uso de una sola pieza: «Para decorar», «To serve», «For frying».
  const use = getPrepIndex().get(norm);
  let text = use?.tipo === 'uso' ? capitalize(use[to]) : null;
  if (!text) {
    const lead = from === 'en' ? /^for (?:the )?/ : /^para (?:el |la |los |las )?/;
    const hasFor = lead.test(norm);
    const rest = norm.replace(lead, '');
    let noun = null;
    let feminine = false;
    let plural = false;
    const named = (x) => [x[from], ...Object.keys(x[`${from}_alt`] || {})].map(normalizeText).includes(rest);
    const section = getSections().find(named);
    if (section) {
      noun = section[to];
      feminine = section.genero === 'f';
      plural = Boolean(section.plural);
    } else {
      // El nombre de un ingrediente, entero: «For the chicken», «Para los tomates».
      const words = rest.split(' ').map((w) => ({ norm: w }));
      const found = findIngredients(rest, from);
      const f = found.length === 1 && found[0].start === 0 && found[0].len === words.length && found[0].ids.length === 1 ? found[0] : null;
      const ing = f && getIngredient(f.ids[0]);
      if (ing) {
        plural = foundPlural(f, words, ing.id, from);
        noun = plural ? pluralName(ing[to], to, ing.id) : ing[to];
        feminine = isFeminine(ing.es, ing.id);
      }
    }
    if (!noun) return raw;
    if (to === 'es') text = hasFor ? `Para ${feminine ? 'la' : 'el'}${plural ? 's' : ''} ${noun}`.replace(/^Para els /, 'Para los ') : capitalize(noun);
    else text = hasFor ? `For the ${noun}` : capitalize(noun);
  }
  // En mayúsculas si así venía.
  if (/\p{Lu}/u.test(core) && core === core.toLocaleUpperCase()) text = text.toLocaleUpperCase();
  return `${pre}${text}${post}${colon}`;
}

// Una línea limpia: { text, kind, ids, confidence } con kind ingredient,
// utensil, section u other (no reconocida: se deja igual).
const lineCache = new Map();

export function cleanLine(line, from, to) {
  const raw = String(line ?? '').replace(/\s+/g, ' ').trim();
  const key = `${from}>${to}|${raw}`;
  let result = lineCache.get(key);
  if (!result) {
    result = cleanLineUncached(raw, from, to);
    if (lineCache.size > 5000) lineCache.clear();
    lineCache.set(key, result);
  }
  return result;
}

function cleanLineUncached(raw, from, to) {
  if (!raw) return { text: raw, kind: 'other', ids: [], confidence: 0 };
  if (isSectionLine(raw)) return { text: from === to ? raw : translateSection(raw, from, to), kind: 'section', ids: [], confidence: 1 };
  if (isUtensilLine(raw)) return { text: raw, kind: 'utensil', ids: [], confidence: 1 };

  // 1. Normalizar.
  const { text: src, approx } = normalizeLine(raw, { reorder: !(from === 'es' && to === 'es') });

  // «Jugo de 4 limones», «El zumo de 1 limón» (solo al traducir).
  if (from === 'es' && to !== 'es') {
    const j = src.match(JUICE_ES_RE);
    const juice = j && juiceFruit(j[3], 'es');
    if (juice) {
      const n = NUM_WORD_ES[normalizeText(j[2])] ?? toNumber(j[2]) ?? 1;
      const kind = /ralladura/i.test(j[1]) ? (/jugo|zumo/i.test(j[1]) ? 'zest and juice' : 'zest') : 'juice';
      return juiceLine(kind, n, juice, to);
    }
  }

  if (from === 'en') {
    const j = src.match(JUICE_RE);
    const juice = j && juiceFruit(j[3], 'en');
    if (juice) {
      const n = NUM_WORD[j[2].toLowerCase()] ?? toNumber(j[2]) ?? 1;
      return juiceLine(j[1].toLowerCase(), n, juice, to);
    }
  }

  // 2. Cantidad y medida.
  let p = parseQuantity(src);
  // «2 cloves» sin nada detrás no es «2 dientes de…»: es el clavo de olor.
  if (p.unit && !normalizeText(p.rest) && getMeasure(p.unit)?.tipo === 'unidad') {
    const word = src.replace(/^[\d\s.,/½¼¾⅓⅔-]+/, '');
    if (findIngredients(word, from).length) p = { ...p, unit: null, rest: word };
  }
  // «Bunch Coriander», «Knob Ginger»: medida sin número delante.
  if (p.amount === null && !p.unit) {
    const withOne = parseQuantity(`1 ${src}`);
    if (withOne.unit && getMeasure(withOne.unit)?.tipo === 'unidad') p = { ...withOne, amount: null, amountMax: null };
  }
  // Dos cantidades sumadas («1 tablespoon + 1 teaspoon sugar», «1 taza más
  // 2 cucharadas»): no se sabe escribir una sola, se deja como venía.
  if (p.amount !== null && /^(?:\+|(?:plus|más|mas)\s+[\d½¼¾⅓⅔])/i.test(p.rest)) {
    const ids = findIngredients(p.rest, from).filter((f) => f.ids.length === 1).map((f) => f.ids[0]);
    return { text: raw, kind: ids.length ? 'ingredient' : 'other', ids, confidence: 0 };
  }

  // 3. Palabras y etiquetas.
  // El paréntesis de detrás de la medida va al final, como un comentario más.
  if (p.note && !(from === 'es' && to === 'es')) p = { ...p, rest: `${p.rest} ${p.note}` };
  const lab = labelTokens(p.rest, { hasUnit: Boolean(p.unit), lang: from });
  let { found } = lab;
  let ids = found.map((f) => f.ids[0]);

  if (from === to && from === 'es') return { ...tidySpanish(raw, src, p, found, ids, approx), confidence: lab.confidence };

  // «lemon juice», «jugo de limón»: un solo ingrediente.
  let juiceOf = null;
  if (ids.includes('jugo') && ids.length === 2) {
    juiceOf = ids.find((id) => id !== 'jugo');
    ids = [juiceOf];
    found = [{ ...found[0], ids: [juiceOf], start: Math.min(found[0].start, found[1].start), len: found[0].len + found[1].len }];
  }

  // Dos ingredientes solo si el original los separa («salt and pepper»,
  // «sal, pimienta»); «Beef tomatoes» es un tomate, no carne y tomate.
  // La coma tiene que estar entre los dos: en «Beef tomatoes, chopped» no.
  const words = lab.words;
  const separated = (prev, f) => {
    if (words.slice(prev.start + prev.len, f.start).some((w) => w.label === 'SEP')) return true;
    const after = lab.tokens.indexOf(words[prev.start + prev.len - 1]);
    const until = lab.tokens.indexOf(words[f.start]);
    return lab.tokens.slice(after + 1, until).some((t) => t.punct);
  };
  // Los nombres pegados sin separar quedan dudosos: no cuentan como entendidos.
  const doubtful = new Set();
  found.slice(1).forEach((f, k) => {
    if (separated(found[k], f)) return;
    for (const g of [found[k], f]) words.slice(g.start, g.start + g.len).forEach((w) => doubtful.add(w));
  });
  const joined = doubtful.size === 0;

  // Comentarios entre paréntesis: si son una cantidad («(400 g)») se pueden
  // escribir en cualquier idioma; si son texto, solo en el mismo.
  const comments = parenComments(p.rest, words).map((c) => {
    const q = parseQuantity(c);
    if (q.amount !== null && q.unit && !normalizeText(q.rest).replace(/\b(each|cada uno|c u)\b/g, '').trim()) return { amount: q };
    return { text: c };
  });
  const textComments = comments.filter((c) => c.text);
  const commentsOk = from === to || textComments.length === 0;
  // (Los comentarios de texto solo cuentan como entendidos si no hay que traducirlos.)
  const notKnown = commentsOk ? ['UNKNOWN', 'AMBIGUOUS'] : ['UNKNOWN', 'AMBIGUOUS', 'COMMENT'];
  const content = words.filter((w) => !['SEP', 'FILLER', 'NUM'].includes(w.label));
  const confidence = content.length ? content.filter((w) => !notKnown.includes(w.label) && !doubtful.has(w)).length / content.length : 0;

  // ¿No se entiende entera? Traducir solo una parte cambiaría el significado.
  if (!ids.length || confidence < 1 || !joined) {
    // Una línea en español se queda en español, ordenada como con la app en
    // español (sin pasar la cantidad del paréntesis delante), sin mezclar idiomas.
    if (from === 'es') return { ...cleanLineUncached(raw, 'es', 'es'), confidence };
    return { ...unitOnly(src, p, from, to, ids, approx), confidence };
  }

  // 4. Escribir.
  const names = [...new Set(ids)].map((id) => getIngredient(id)?.[to]).filter(Boolean);
  // «1 Garlic Clove», «1 Salmon fillet»: la medida va detrás del nombre.
  if (!p.unit && lab.measure) p = { ...p, unit: lab.measure.unit };
  let { unit, amount, amountMax } = to === 'es' ? toMetric(p.unit, p.amount, p.amountMax) : p;
  // Sin número, la medida va en plural si así venía («Leaves Mint»).
  const plural = amount === null ? (lab.measure?.plural || /^\p{L}+[^s]s\b/iu.test(src)) : (amountMax ?? amount ?? 1) > 1;
  const counted = !unit && amount !== null && names.length === 1;
  // ¿Venía el nombre en plural? «Chickpeas» → «garbanzos».
  const srcPlural = names.length === 1 && !juiceOf && foundPlural(found[0], words, ids[0], from);
  const piece = Boolean(getMeasure(unit)?.pieza);
  const namePlural = (counted && plural) || (srcPlural && !counted && !piece);
  // «aji panca o aji amarillo»: se respeta «o» y «y».
  const isOr = found.length > 1 && words.slice(found[0].start + found[0].len, found[found.length - 1].start).some((w) => ['o', 'or', 'u'].includes(w.norm));
  const andWord = isOr ? (to === 'es' ? 'o' : 'or') : (to === 'es' ? 'y' : 'and');
  // Cada nombre en plural si así venía («habichuelas o garbanzos» →
  // «green beans or chickpeas»), salvo los incontables en inglés (pasta).
  const shown = names.map((n, k) => {
    const wasPlural = names.length > 1 && foundPlural(found[k], words, ids[k], from);
    const want = names.length > 1 ? wasPlural : namePlural;
    // Incontables (por su nombre en inglés, valen para los dos idiomas).
    const massWord = normalizeText(getIngredient(ids[k])?.en || n).split(' ').pop();
    // En inglés no llevan plural cuando no se cuentan («palabras_en»: rice, pasta).
    if (!want || (!counted && isMassEnglish(massWord))) return n;
    return pluralName(n, to, ids[k]);
  });
  // Plural de verdad tras los incontables («albahaca», no «albahacas»).
  const shownPlural = names.length > 1 ? namePlural : shown[0] !== names[0];
  let name = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} ${andWord} ${shown[shown.length - 1]}` : shown[0];
  if (to === 'en') name = name.split(' ').map(properWord).join(' ');
  if (juiceOf) name = to === 'es' ? `jugo de ${name}` : `${name} juice`;
  // «Cumin seeds» → «semillas de comino»; «garlic powder» → «ajo en polvo».
  const form = names.length === 1 && lab.forms.length === 1 ? lab.forms[0] : null;
  if (form) {
    const base = shown[0].replace(/s$/, '') === shown[0] ? shown[0] : names[0];
    name = to === 'en' ? `${base} ${form.en}` : form.despues ? `${base} ${form.es}` : `${form.es} ${base}`;
  }

  // «1 unidad de yogur» en inglés es «1 yogurt».
  if (to === 'en' && unit === 'u') unit = null;
  // La medida ya va en el nombre: «1 hoja de laurel» → «1 bay leaf».
  if (unit && name.split(' ').map(normalizeText).includes(normalizeText(unitName(unit, to, false)))) unit = null;

  // «1 Lemon Juice» (sin medida): es el jugo de 1 limón.
  if (juiceOf && !unit && amount !== null) {
    const fruit = getIngredient(juiceOf)[to];
    return { text: `${JUICE_TEXT[to].juice} ${quantityText(null, amount, amountMax, to)} ${plural ? pluralName(fruit, to) : fruit}`, kind: 'ingredient', ids, confidence: 1 };
  }
  const qty = quantityText(unit, amount, amountMax, to);
  // El plural según la cantidad que se escribe: 1,125 tazas se escribe «1 taza».
  const unitWord = unit ? unitName(unit, to, plural && qty !== '1') : '';
  const head = [approx ? APPROX_TEXT[to] : '', qty, unitWord].filter(Boolean).join(' ');
  // Preparaciones que cambian según la categoría («segun» en el diccionario):
  // «shredded» es rallado en el queso pero desmenuzado en la carne. Solo si
  // lo que dice la receta también es un nombre de la otra: «sin semillas» es
  // seedless en la uva y seeded en el chile, pero «seedless» es siempre seedless.
  const cats = [...new Set(ids.map((id) => getIngredient(id)?.cat))];
  const preps = lab.preps.map((x) => {
    const other = cats.length === 1 && x.segun?.[cats[0]];
    const target = other && getPreparations().find((y) => y.id === other);
    const said = lab.prepWords.get(x);
    return target && (!said || prepNames(target).includes(said)) ? target : x;
  });
  const optional = preps.some((x) => x.tipo === 'nota');
  // Tamaño y estado (grande, rojo, fresco) antes que la forma de cortar y
  // el uso: «chile rojo picado», «2 large eggs», «, for frying».
  // El tamaño justo detrás de la medida es de la medida: «1 lata pequeña de
  // maíz» → «1 small can corn», no «1 can small corn».
  // (Solo en español, con «de» detrás: en «1 tsp Coarse Salt» es de la sal.)
  const unitSize = from === 'es' && unitWord && p.unit && lab.words[0]?.label === 'SIZE' && lab.words[1]?.norm === 'de' && (found[0]?.start ?? 0) > 1
    ? getPrepIndex().get(lab.words[0].norm) || null : null;
  const describe = preps.filter((x) => x !== unitSize && (x.tipo === 'tamano' || x.tipo === 'estado'));
  const after = preps.filter((x) => !x.tipo || x.tipo === 'uso');
  // Dos cortes o más van con «y»: «enjuagados y escurridos», «peeled and diced».
  const cuts = after.filter((x) => !x.tipo);
  const uses = after.filter((x) => x.tipo === 'uso');
  const list = (items, word) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`);
  const commentText = comments.map((c) => {
    if (c.text) return to === 'en' ? properCaseEn(c.text) : c.text;
    return amountNote(c.amount, to, unit);
  }).filter(Boolean);

  let text;
  if (to === 'es') {
    // Concuerda con la medida si se cuenta en piezas («2 dientes de ajo
    // picados»); si no, con el ingrediente («1 taza de cebolla picada»).
    // (La medida puede haberse quitado arriba: «1 bay leaf».)
    const isPiece = Boolean(getMeasure(unit)?.pieza);
    const formNoun = form && !form.despues ? form.es.split(' ')[0] : null;
    const headNoun = isPiece ? getMeasure(unit).es : formNoun || name;
    // Un nombre que ya es plural («verduras mixtas», «semillas de amapola»).
    const namePluralWord = /(as|os)$/.test(normalizeText(name).split(' ')[0]);
    const headPlural = isPiece ? plural : formNoun ? /s$/.test(formNoun) : shownPlural || namePluralWord;
    const agree = (x) => agreePrep(x, isFeminine(headNoun, headNoun === name ? ids[0] : null), headPlural);
    const prepText = [...describe.map(agree), list(cuts.map(agree), 'y'), ...uses.map(agree)].filter(Boolean).join(' ');
    const sizeText = unitSize ? ` ${agreePrep(unitSize, isFeminine(getMeasure(unit).es), plural && qty !== '1')}` : '';
    text = `${head ? `${head}${sizeText}${unitWord ? ' de ' : ' '}` : ''}${name}${prepText ? ` ${prepText}` : ''}`;
    if (commentText.length) text += ` (${commentText.join('; ')})`;
  } else {
    const before = describe.map((x) => x.en).join(' ');
    const afterText = [list(cuts.map((x) => x.en), 'and'), ...uses.map((x) => x.en)].filter(Boolean).join(', ');
    // Medida sin número: «Pinch of nutmeg», «Bunch of cilantro».
    const of = unitWord && amount === null ? ' of' : '';
    const headEn = unitSize ? [approx ? APPROX_TEXT.en : '', qty, unitSize.en, unitWord].filter(Boolean).join(' ') : head;
    text = `${headEn ? `${headEn}${of} ` : ''}${before ? `${before} ` : ''}${name}`;
    if (commentText.length) text += ` (${commentText.join('; ')})`;
    if (afterText) text += `, ${afterText}`;
  }
  if (optional) text += to === 'es' ? ' (opcional)' : ' (optional)';
  return { text: capitalize(text), kind: 'ingredient', ids, confidence: 1 };
}

// ¿En qué idioma está escrito cada ingrediente de la línea? Se compara la
// frase encontrada con los nombres del diccionario en cada idioma
// («salt» → en, «sal» → es; «chocolate», igual en los dos, no cuenta).
function nameVotes(line) {
  const words = normalizeText(line).split(' ');
  const votes = { en: 0, es: 0 };
  for (const f of findIngredients(line)) {
    const ing = f.ids.length === 1 ? getIngredient(f.ids[0]) : null;
    if (!ing) continue;
    let keys = [''];
    for (const w of words.slice(f.start, f.start + f.len)) keys = keys.flatMap((k) => keysOfWord(w).map((v) => (k ? `${k} ${v}` : v)));
    const inLang = (lang) => [ing[lang], ...Object.keys(ing[`${lang}_alt`] || {})].map(normalizeText).some((n) => keys.includes(n));
    const en = inLang('en');
    const es = inLang('es');
    if (en !== es) votes[en ? 'en' : 'es']++;
  }
  return votes;
}

// Idioma de una lista de ingredientes cuando la fuente no lo dice (una web
// importada): cuenta palabras típicas de cada idioma y los nombres de los
// ingredientes («Salt», «Pepper» no llevan ninguna palabra típica).
export function detectLanguage(lines = []) {
  const text = ` ${normalizeText(lines.join(' '))} `;
  const count = (words) => words.reduce((n, w) => n + (text.split(` ${w} `).length - 1), 0);
  const votes = lines.map(nameVotes);
  const en = votes.reduce((n, v) => n + v.en, 0) + count(['of', 'and', 'cup', 'cups', 'tbsp', 'tsp', 'chopped', 'oz', 'lb', 'large', 'fresh', 'the']);
  const es = votes.reduce((n, v) => n + v.es, 0) + count(['de', 'y', 'taza', 'tazas', 'cucharada', 'cucharadas', 'cucharadita', 'picado', 'picada', 'la', 'el', 'al']);
  return en > es ? 'en' : 'es';
}

// La receta con sus ingredientes limpios. Guarda el original (la primera
// vez) y un resumen: cuántas líneas se reconocieron, cuántas cambiaron y la
// confianza media (qué parte de sus palabras se entendió).
export function cleanRecipe(rec, to = 'es') {
  if (!rec) return rec;
  const original = rec.ingredientesOriginal || rec.ingredientes || [];
  // Lo que dejó el organizador (sin títulos de lista, pasos ni repetidas), o
  // todo si la receta no pasó por él.
  const source = rec.ingredientesOrganizados || original;
  const from = rec.idioma || detectLanguage(source);
  const lines = source.map((l) => cleanLine(l, from, to));
  const ingredientes = lines.map((l) => l.text);
  const counted = lines.filter((l) => l.kind === 'ingredient' || l.kind === 'other');
  return {
    ...rec,
    idioma: from,
    ingredientes,
    ingredientesOriginal: original,
    limpieza: {
      version: CLEANER_VERSION,
      lang: to,
      total: counted.length,
      reconocidas: lines.filter((l) => l.kind === 'ingredient').length,
      cambiadas: ingredientes.filter((l, i) => l !== String(source[i] ?? '').replace(/\s+/g, ' ').trim()).length,
      confianza: counted.length ? Math.round(100 * counted.reduce((n, l) => n + l.confidence, 0) / counted.length) / 100 : 1
    }
  };
}
