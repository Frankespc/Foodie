// Limpiador de recetas: cada línea de ingredientes que llega de fuera
// (TheMealDB, Wikilibros, un enlace importado), limpia en su idioma. Trabaja
// como los analizadores de ingredientes de referencia (el de NYT Cooking e
// ingredient-parser), con los diccionarios en vez de un modelo entrenado:
//
//   1. Normalizar: fracciones, rangos, «200g» → «200 g», medidas dobles
//      («75g/3oz»), compuestas («1 lb 2 oz»), multiplicadas («2 x 400g»),
//      «aprox.», «(2)» al final…
//   2. Cantidad y medida: parseQuantity (measures.js).
//   3. Partir el resto en palabras, conservando cómo las escribió el autor,
//      y etiquetar cada una: NOMBRE (ingrediente), TAMAÑO, ESTADO,
//      PREPARACIÓN, USO, NOTA, SEPARADOR («y», «o», «,»), RELLENO («de»),
//      COMENTARIO (entre paréntesis) o DESCONOCIDA.
//   4. Escribir la línea limpia con la gramática (grammar.js).
//
// La confianza de una línea es la parte de sus palabras que entendió.
//
// - Inglés: se reescribe con el diccionario («1tbs Olive Oil» → «1 tbsp
//   olive oil»), solo si se entendió entera.
// - Español: solo se ordenan cantidad y medida; el resto queda con las
//   palabras del autor (lonchas, atado, bote).
// - Qué es cada línea (título, utensilio, paso) lo decide el organizador
//   (organizer.js); pasarla a otro idioma, el traductor (translator.js), que
//   usa lo que entiende este módulo (analyzeLine). El orden de los tres está
//   en pipeline.js.

import { normalizeText } from './utils.js?v=272';
import { findIngredients, getIngredient, keysOfWord, phraseOf } from './ingredients.js?v=272';
import { isUtensilLine } from './utensils.js?v=272';
import { isSectionLine } from './organizer.js?v=272';
import { parseQuantity, getMeasure, getPreparations, getForms } from './measures.js?v=272';
import { capitalize, quantityText, unitName, APPROX_TEXT, writeIngredient, writeJuice } from './grammar.js?v=272';

export const CLEANER_VERSION = 11;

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
  // «2count chiles» (algunas webs ponen «count» como medida de lo que se cuenta).
  (t) => t.replace(/^(\d+(?:[.,]\d+)?|[½¼¾⅓⅔])\s*count\b\s*/i, '$1 '),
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
  // inglés → inglesa, ingleses, inglesas; alemán → alemana…
  if (p.varia && /[éá]n?s?$/.test(last) && /(és|án)$/.test(last)) {
    const stem = last.slice(0, -2);
    const v = last.endsWith('és') ? 'es' : 'an';
    return [p.es, ...[`${v}a`, `${v}es`, `${v}as`].map((e) => `${lead}${stem}${e}`)];
  }
  if (p.numero) return [p.es, `${lead}${last}s`];
  return [p.es];
}

export function getPrepIndex() {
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

// Cómo se prepara un ingrediente (picado, en cubos, derretido, para
// decorar, al gusto…), a diferencia de qué ingrediente es (rojo, seco,
// integral, grande). La lista de la receta enseña solo el ingrediente y su
// cantidad; la preparación queda para el modo cocina.
let removablePreps = null;
let removableMaxWords = 1;
function getRemovablePreps() {
  if (!removablePreps) {
    const kept = new Set();
    const drop = new Set();
    for (const p of getPreparations()) {
      const target = !p.tipo || p.tipo === 'uso' || p.tipo === 'nota' ? drop : kept;
      prepNames(p).forEach((k) => k && target.add(k));
    }
    removablePreps = new Set([...drop].filter((k) => !kept.has(k)));
    removablePreps.forEach((k) => { removableMaxWords = Math.max(removableMaxWords, k.split(' ').length); });
  }
  return removablePreps;
}

const JOINERS = new Set(['y', 'e', 'o', 'and', 'or', ',', ';']);

// «cebolla picada» → «cebolla»; «ajo, finamente picado» → «ajo»;
// «mantequilla derretida, para pintar» → «mantequilla»; «pimiento rojo en
// tiras» → «pimiento rojo». Si quitarla dejara el nombre vacío, no se toca.
export function stripPreparation(text) {
  const keys = getRemovablePreps();
  const tokens = String(text ?? '').match(/[^\s,;()]+|[,;()]/g) || [];
  const norm = tokens.map((tk) => normalizeText(tk));
  // Las palabras que forman el nombre de un ingrediente («pan rallado») no
  // se tocan, aunque una de ellas sea también una preparación.
  const words = norm.filter(Boolean).join(' ').split(' ');
  const inName = new Set();
  for (const { start, len } of findIngredients(words.join(' '))) for (let k = start; k < start + len; k++) inName.add(k);
  const protectedTk = new Set();
  let w = 0;
  norm.forEach((n, ti) => {
    if (!n) return;
    n.split(' ').forEach(() => { if (inName.has(w)) protectedTk.add(ti); w++; });
  });
  const out = [];
  for (let i = 0; i < tokens.length;) {
    let len = 0;
    if (norm[i] && !protectedTk.has(i)) {
      for (let n = Math.min(removableMaxWords, tokens.length - i); n > 0; n--) {
        const span = norm.slice(i, i + n);
        let free = true;
        for (let k = i; k < i + n; k++) if (protectedTk.has(k)) free = false;
        if (free && span.every(Boolean) && keys.has(span.join(' '))) { len = n; break; }
      }
    }
    if (len) i += len; else out.push(tokens[i++]);
  }
  // Uniones y signos que quedaron sueltos: «cebolla, y» → «cebolla».
  const clean = [];
  for (const tk of out) {
    const low = tk.toLowerCase();
    if (tk === ')' && clean[clean.length - 1] === '(') { clean.pop(); continue; }
    if (JOINERS.has(low) && (!clean.length || JOINERS.has(clean[clean.length - 1].toLowerCase()))) continue;
    clean.push(tk);
  }
  while (clean.length && JOINERS.has(clean[clean.length - 1].toLowerCase())) clean.pop();
  const result = clean.join(' ').replace(/\s+([,;)])/g, '$1').replace(/\(\s+/g, '(').trim();
  return normalizeText(result) ? result : String(text ?? '').trim();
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
  const prepHits = [];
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
      prepHits.push({ hit, words: words.slice(i, i + len) });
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
  // Un paréntesis con algo que no se entiende se deja entero como comentario
  // («(from a cube is fine)», «(1 inch thick)»): sus palabras no son
  // preparaciones de la línea (no «hot fine stock» ni «, thick and diced»).
  const commentGroups = new Set(words.filter((w) => w.label === 'COMMENT').map((w) => w.group));
  for (const { hit, words: ws } of prepHits) {
    if (!ws.every((w) => w.inParens && commentGroups.has(w.group))) continue;
    ws.forEach((w) => { w.label = 'COMMENT'; });
    if (!prepHits.some((o) => o.hit === hit && !o.words.every((w) => w.label === 'COMMENT'))) preps.splice(preps.indexOf(hit), 1);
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

// ----- Zumo y ralladura -----
// «Juice of 1 lemon», «zest and juice of 2 limes»: TheMealDB lo pone así.
const JUICE_RE = /^(?:(?:finely\s+)?grated\s+)?(zest and juice|juice and zest|juice|zest)\s+of\s+(\d+(?:\/\d+)?|½|¼|¾|a|an|one|half)\s+(.+)$/i;
const JUICE_ES_RE = /^(?:el\s+|la\s+)?((?:jugo|zumo|ralladura)(?:\s+y\s+(?:jugo|zumo|ralladura))?)\s+de\s+(\d+(?:\/\d+)?|½|¼|un|una|medio|media)\s+([^(),]+?)\.?$/i;
const NUM_WORD_ES = { un: 1, una: 1, medio: 0.5, media: 0.5 };

// Lo que va detrás de «juice of 1»: exactamente una fruta («Juice of 1 Fish
// Sauce» o «Juice of 2 limes and 1 orange» no), y tras una coma, si acaso,
// solo preparaciones o usos que se entiendan («, to serve»). Si no, null y
// la línea sigue el camino normal.
function juiceFruit(text, lang) {
  // (El tamaño de la fruta no cambia nada: «juice of 20 small lemons».)
  const [fruitText, ...tail] = String(text).replace(/\.$/, '').replace(/^(?:small|medium|large|big|pequeñ[oa]s?|median[oa]s?|grandes?)\s+/i, '').split(',');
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

// =====================================================================
// La línea entera
// =====================================================================

// Lo que entiende de una línea:
// - { done }: ya está decidida («1 tablespoon + 1 teaspoon sugar» se deja
//   igual; español en español: solo cantidad y medida);
// - { juice }: «Juice of 1 lemon», «jugo de 4 limones»;
// - { a }: la línea entendida, que se escribe con writeIngredient.
// `translating`: va a otro idioma (translator.js). Entonces el español
// también se entiende entero y los comentarios de texto no cuentan como
// entendidos, porque no se pueden traducir.
export function analyzeLine(raw, from, { translating = false } = {}) {
  const tidy = from === 'es' && !translating;

  // 1. Normalizar.
  const { text: src, approx } = normalizeLine(raw, { reorder: !tidy });

  // «Jugo de 4 limones», «El zumo de 1 limón» (solo al traducir).
  if (from === 'es' && translating) {
    const j = src.match(JUICE_ES_RE);
    const fruit = j && juiceFruit(j[3], 'es');
    if (fruit) {
      const n = NUM_WORD_ES[normalizeText(j[2])] ?? toNumber(j[2]) ?? 1;
      const kind = /ralladura/i.test(j[1]) ? (/jugo|zumo/i.test(j[1]) ? 'zest and juice' : 'zest') : 'juice';
      return { juice: { kind, n, fruit } };
    }
  }

  if (from === 'en') {
    const j = src.match(JUICE_RE);
    const fruit = j && juiceFruit(j[3], 'en');
    if (fruit) {
      const n = NUM_WORD[j[2].toLowerCase()] ?? toNumber(j[2]) ?? 1;
      return { juice: { kind: j[1].toLowerCase(), n, fruit } };
    }
  }

  // 2. Cantidad y medida.
  let p = parseQuantity(src);
  // «2 cloves» sin nada detrás no es «2 dientes de…»: es el clavo de olor.
  if (p.unit && !normalizeText(p.rest) && getMeasure(p.unit)?.tipo === 'unidad') {
    const word = src.replace(/^[\d\s.,/½¼¾⅓⅔-]+/, '');
    if (findIngredients(word, from).length) p = { ...p, unit: null, rest: word };
  }
  // «2 hojas de plátano», «1 hoja santa»: la «medida» es el principio del
  // nombre de un ingrediente, no una medida (no «2 leaves banana»).
  if (p.unit && getMeasure(p.unit)?.tipo === 'unidad' && normalizeText(p.rest)) {
    const word = src.replace(/^[\d\s.,/½¼¾⅓⅔-]+/, '');
    const first = findIngredients(word, from)[0];
    if (first && first.start === 0 && first.len > 1 && first.ids.length === 1 && !phraseOf(normalizeText(word).split(' ').slice(0, first.len))?.rasgo) p = { ...p, unit: null, rest: word };
  }
  // «Bunch Coriander», «Knob Ginger»: medida sin número delante.
  if (p.amount === null && !p.unit) {
    const withOne = parseQuantity(`1 ${src}`);
    // («Cloves» sola no es una medida: es el clavo de olor.)
    if (withOne.unit && getMeasure(withOne.unit)?.tipo === 'unidad' && normalizeText(withOne.rest)) p = { ...withOne, amount: null, amountMax: null };
  }
  // Dos cantidades sumadas («1 tablespoon + 1 teaspoon sugar», «1 taza más
  // 2 cucharadas»): no se sabe escribir una sola, se deja como venía.
  if (p.amount !== null && /^(?:\+|(?:plus|más|mas)\s+[\d½¼¾⅓⅔])/i.test(p.rest)) {
    const ids = findIngredients(p.rest, from).filter((f) => f.ids.length === 1).map((f) => f.ids[0]);
    return { done: { text: raw, kind: ids.length ? 'ingredient' : 'other', ids, confidence: 0 } };
  }

  // 3. Palabras y etiquetas.
  // El paréntesis de detrás de la medida va al final, como un comentario más.
  if (p.note && !tidy) p = { ...p, rest: `${p.rest} ${p.note}` };
  const lab = labelTokens(p.rest, { hasUnit: Boolean(p.unit), lang: from });
  let { found } = lab;
  let ids = found.map((f) => f.ids[0]);

  if (tidy) return { done: { ...tidySpanish(raw, src, p, found, ids, approx), confidence: lab.confidence } };

  // Dos nombres pegados que son uno solo:
  // - el mismo ingrediente dos veces («Kabanos Sausages»);
  // - una variante y su nombre general («Penne Pasta», «Snapper Fish»): la variante;
  // - un compuesto: «fish stock», «peanut oil», «caldo de pescado», «harina
  //   de arroz». El principal («compuesto» en el diccionario: caldo, aceite,
  //   harina…) va detrás en inglés y delante, con «de», en español.
  for (let k = 1; k < found.length; k++) {
    const [prev, f] = [found[k - 1], found[k]];
    if (prev.ids.length !== 1 || f.ids.length !== 1 || prev.mod || f.mod) continue;
    const between = lab.words.slice(prev.start + prev.len, f.start).map((w) => w.norm);
    const after = lab.tokens.indexOf(lab.words[prev.start + prev.len - 1]);
    const until = lab.tokens.indexOf(lab.words[f.start]);
    if (lab.tokens.slice(after + 1, until).some((t) => t.punct)) continue;
    const [a, b] = [getIngredient(prev.ids[0]), getIngredient(f.ids[0])];
    let keep = null;
    let mod = null;
    if (!between.length && (a.id === b.id || a.de === b.id)) keep = a.id;
    else if (!between.length && b.de === a.id) keep = b.id;
    else if (from === 'en' && !between.length && b.compuesto && !a.compuesto) { keep = b.id; mod = a.id; }
    else if (from === 'es' && between.join(' ') === 'de' && a.compuesto && !b.compuesto) { keep = a.id; mod = b.id; }
    if (!keep) continue;
    found = [...found.slice(0, k - 1), { ...prev, ids: [keep], len: f.start + f.len - prev.start, ...(mod ? { mod } : {}) }, ...found.slice(k + 1)];
    k--;
  }
  ids = found.map((f) => f.ids[0]);
  // (Las palabras del medio, «de», son parte del nombre.)
  for (const f of found) if (f.mod) for (let k = f.start; k < f.start + f.len; k++) lab.words[k].label = 'NAME';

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
  const commentsOk = !translating || textComments.length === 0;
  // (Los comentarios de texto solo cuentan como entendidos si no hay que traducirlos.)
  const notKnown = commentsOk ? ['UNKNOWN', 'AMBIGUOUS'] : ['UNKNOWN', 'AMBIGUOUS', 'COMMENT'];
  const content = words.filter((w) => !['SEP', 'FILLER', 'NUM'].includes(w.label));
  const confidence = content.length ? content.filter((w) => !notKnown.includes(w.label) && !doubtful.has(w)).length / content.length : 0;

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
  // El tamaño justo detrás de la medida es de la medida: «1 lata pequeña de
  // maíz» → «1 small can corn», no «1 can small corn».
  // (Solo en español, con «de» detrás: en «1 tsp Coarse Salt» es de la sal.)
  const sizeOfUnit = from === 'es' && lab.words[0]?.label === 'SIZE' && lab.words[1]?.norm === 'de' && (found[0]?.start ?? 0) > 1
    ? getPrepIndex().get(lab.words[0].norm) || null : null;

  return { a: { from, src, approx, p, lab, found, words, ids, juiceOf, comments, preps, sizeOfUnit, confidence, joined } };
}

// Una línea limpia, en su idioma: { text, kind, ids, confidence } con kind
// ingredient, utensil, section u other (no reconocida: se deja igual).
const lineCache = new Map();

export function cleanLine(line, lang) {
  const raw = String(line ?? '').replace(/\s+/g, ' ').trim();
  const key = `${lang}|${raw}`;
  let result = lineCache.get(key);
  if (!result) {
    result = cleanLineUncached(raw, lang);
    if (lineCache.size > 5000) lineCache.clear();
    lineCache.set(key, result);
  }
  return result;
}

function cleanLineUncached(raw, lang) {
  if (!raw) return { text: raw, kind: 'other', ids: [], confidence: 0 };
  if (isSectionLine(raw) || isUtensilLine(raw)) return { text: raw, kind: isSectionLine(raw) ? 'section' : 'utensil', ids: [], confidence: 1 };
  const u = analyzeLine(raw, lang);
  if (u.done) return u.done;
  if (u.juice) return writeJuice(u.juice.kind, u.juice.n, u.juice.fruit, lang);
  return writeIngredient(u.a, lang);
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
