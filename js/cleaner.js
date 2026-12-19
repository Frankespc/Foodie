// Limpiador de recetas: toda receta que llega de fuera (TheMealDB, Wikilibros,
// un enlace importado) pasa por aquí antes de mostrarse. Lee cada línea de
// ingredientes con los tres diccionarios, como el analizador de un documento:
//
//   «1tblsp chopped Onion» → cantidad 1 · medida cucharada · cebolla · picada
//   → «1 cucharada de cebolla picada»
//
// - Mismo idioma que la app: solo se ordena la cantidad y la medida
//   («2 cdas. de aceite» → «2 cucharadas de aceite»); el resto se deja como
//   lo escribió el autor, con sus palabras de su país.
// - Otro idioma (TheMealDB en inglés): si reconoce el ingrediente, escribe la
//   línea entera en el idioma de la app, con medidas métricas (onzas y libras
//   → gramos). Lo que no entiende va entre paréntesis, para no perderlo.
// - Utensilios («Fuente de horno») y títulos («Para el relleno:») se dejan
//   como están: la receta los muestra aparte.
//
// Los pasos no se tocan: son texto libre y harían falta un traductor.
// El original se guarda siempre en ingredientesOriginal («Ver original»).

import { normalizeText } from './utils.js?v=91';
import { findIngredients, getIngredient } from './ingredients.js?v=91';
import { isUtensilLine } from './utensils.js?v=91';
import { parseQuantity, formatAmount, getMeasure, getPreparations } from './measures.js?v=91';

export const CLEANER_VERSION = 1;

// ----- Títulos de sección -----
// «Para el relleno:», «For the sauce», «Salsa:»: sin cantidad, cortos y
// acabados en «:» o empezando por «para el…» / «for the…».
export function isSectionLine(line) {
  const text = String(line ?? '').trim();
  if (!text || /^[\d½¼¾⅓⅔]/.test(text)) return false;
  const words = text.split(/\s+/).length;
  if (words <= 8 && /:$/.test(text)) return true;
  return words <= 6 && /^(para|for)\s+(el|la|los|las|the)\s/i.test(text) && !findIngredients(text).length;
}

// ----- Preparaciones (picado, en cubos, grande…) -----
let prepIndex = null; // forma normalizada → preparación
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
    for (const p of getPreparations()) {
      const names = [...spanishForms(p), ...Object.keys(p.es_alt || {}), p.en, ...Object.keys(p.en_alt || {})];
      for (const n of names) {
        const key = normalizeText(n);
        if (!key || prepIndex.has(key)) continue;
        prepIndex.set(key, p);
        prepMaxWords = Math.max(prepMaxWords, key.split(' ').length);
      }
    }
  }
  return prepIndex;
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

// ----- Español: género y plural -----
const FEMININE_WORDS = new Set(['leche', 'carne', 'sal', 'miel', 'nuez', 'col', 'coliflor', 'flor', 'piel', 'clara', 'yema', 'unidad', 'mitad', 'raiz']);
const MASCULINE_A = new Set(['dia', 'cacao', 'mapa']);

function isFeminine(noun) {
  let w = normalizeText(noun).split(' ')[0] || '';
  if (/[aeiou]s$/.test(w)) w = w.slice(0, -1);
  else if (/[^aeiou]es$/.test(w)) w = w.slice(0, -2);
  if (FEMININE_WORDS.has(w)) return true;
  if (MASCULINE_A.has(w)) return false;
  return /(a|cion|dad|tud|umbre)$/.test(w);
}

function pluralEs(word) {
  if (/[aeiouáéíóú]$/i.test(word)) return `${word}s`;
  if (/z$/i.test(word)) return `${word.slice(0, -1)}ces`;
  if (/s$/i.test(word)) return word;
  return `${word.replace(/[áéíóú](?=[^aeiouáéíóú]*$)/i, (c) => c.normalize('NFD')[0])}es`;
}

function pluralEn(word) {
  if (/(s|sh|ch|x)$/i.test(word)) return `${word}es`;
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}

// Nombre en plural: en español el sustantivo y sus adjetivos hasta el primer
// «de» («cebolla morada» → «cebollas moradas», «pechuga de pollo» →
// «pechugas de pollo»); en inglés la última palabra («red onion» → «red onions»).
function pluralName(name, lang) {
  const words = name.split(' ');
  if (lang === 'en') return [...words.slice(0, -1), pluralEn(words[words.length - 1])].join(' ');
  let stop = false;
  return words.map((w) => {
    if (stop || ['de', 'en', 'con', 'al'].includes(w)) { stop = true; return w; }
    return pluralEs(w);
  }).join(' ');
}

// Medidas que son trozos de la cosa: la preparación concuerda con ellas
// («2 dientes de ajo picados»). Con las demás, con el ingrediente
// («1 lata de garbanzos escurridos»).
const PIECE_UNITS = new Set(['diente', 'rebanada', 'rodaja', 'filete', 'trozo', 'hoja', 'rama', 'tallo', 'cabeza']);

const DESCRIBES = new Set(['rojo', 'verde', 'amarillo', 'blanco', 'negro', 'dulce', 'crudo', 'maduro', 'sin_sal', 'con_sal',
  'sin_hueso', 'sin_piel', 'entero', 'magro', 'natural', 'suave', 'picante', 'fresco', 'seco', 'congelado', 'grande', 'mediano', 'pequeno']);

// «Juice of 1 lemon», «zest and juice of 2 limes»: TheMealDB lo pone así.
const JUICE_RE = /^(zest and juice|juice and zest|juice|zest)\s+of\s+(\d+(?:\/\d+)?|½|¼|¾|a|an|one|half)\s+(.+)$/i;
const JUICE_ES = { juice: 'Jugo de', zest: 'Ralladura de', 'zest and juice': 'Ralladura y jugo de', 'juice and zest': 'Ralladura y jugo de' };

// ----- Medidas -----
// Al pasar a español, las medidas de Estados Unidos y Reino Unido se dan en
// gramos y mililitros (tazas y cucharadas se quedan: se usan igual).
const TO_METRIC = { onza: 'g', libra: 'g', onza_liquida: 'ml', pinta: 'ml', cuarto_galon: 'ml', galon: 'ml' };
const EN_SHORT = { cm: 'cm', cucharada: 'tbsp', cucharadita: 'tsp', onza: 'oz', libra: 'lb', g: 'g', kg: 'kg', ml: 'ml', l: 'l', mg: 'mg', cl: 'cl', dl: 'dl', onza_liquida: 'fl oz' };

function toMetric(unit, amount, amountMax) {
  const target = TO_METRIC[unit];
  if (!target) return { unit, amount, amountMax };
  const base = getMeasure(unit)?.base || 1;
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
  if (lang === 'en') {
    if (EN_SHORT[unit]) return EN_SHORT[unit];
    return plural ? m.en.split(' ').map((w, i, all) => (i === all.length - 1 ? pluralEn(w) : w)).join(' ') : m.en;
  }
  if (['g', 'kg', 'mg', 'ml', 'l', 'cl', 'dl', 'cm'].includes(unit)) return unit;
  return plural ? m.es.split(' ').map(pluralEs).join(' ') : m.es;
}

function quantityText(unit, amount, amountMax, lang) {
  if (amount === null) return '';
  return formatAmount(amount, unit, lang) + (amountMax !== null ? `-${formatAmount(amountMax, unit, lang)}` : '');
}

// ----- Palabras de relleno -----
const STOPWORDS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'y', 'o', 'un', 'una', 'unos', 'unas', 'en', 'para', 'al', 'a', 'con', 'aprox',
  'of', 'the', 'and', 'or', 'an', 'to', 'for', 'into', 'some', 'about', 'approx', 'approximately', 'plus', 'cut', 'pieces', 'piece'
]);

const capitalize = (s) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

// Una línea limpia: { text, kind, ids } con kind ingredient, utensil,
// section u other (no reconocida: se deja igual).
export function cleanLine(line, from, to) {
  const raw = String(line ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return { text: raw, kind: 'other', ids: [] };
  if (isSectionLine(raw)) return { text: raw, kind: 'section', ids: [] };
  if (isUtensilLine(raw)) return { text: raw, kind: 'utensil', ids: [] };

  if (from === 'en' && to === 'es') {
    const j = raw.match(JUICE_RE);
    const fruit = j && findIngredients(j[3])[0];
    if (fruit) {
      const n = { a: 1, an: 1, one: 1, half: 0.5 }[j[2].toLowerCase()] ?? parseQuantity(`${j[2]} x`).amount ?? 1;
      const name = getIngredient(fruit.ids[0]).es;
      return { text: `${JUICE_ES[j[1].toLowerCase()]} ${formatAmount(n, null, to)} ${n > 1 ? pluralName(name, to) : name}`, kind: 'ingredient', ids: [fruit.ids[0]] };
    }
  }

  // «75g/3oz caster sugar»: la segunda medida sobra.
  const src = raw
    .replace(/^(\d)([13]\/[24])\b/, '$1 $2') // «11/2 taza»: es 1 ½
    .replace(/^([\d.,½¼¾⅓⅔]+\s*(?:g|kg|ml|l)\b)\s*\/\s*[\d.,½¼¾⅓⅔]+\s*(?:oz|lb|fl ?oz|pt|cups?)\b\.?/i, '$1');
  let p = parseQuantity(src);
  // «Bunch Coriander», «Knob Ginger», «Sprigs of fresh Thyme»: medida sin
  // número delante. Se reconoce leyéndola como si llevara un 1.
  if (p.amount === null && !p.unit) {
    const withOne = parseQuantity(`1 ${src}`);
    if (withOne.unit && getMeasure(withOne.unit)?.tipo === 'unidad') p = { ...withOne, amount: null, amountMax: null };
  }
  const found = findIngredients(p.rest);
  let ids = found.map((f) => f.ids[0]);

  // Mismo idioma: solo se ordena la cantidad y la medida, y el resto queda
  // como estaba.
  if (from === to) {
    const kind = ids.length ? 'ingredient' : 'other';
    // Sin número («Ramitas de cilantro») o con algo raro detrás de la
    // cantidad («1 kg y 1/2 de cebollas»): se deja como está.
    if (p.amount === null || /^(y|o|ó|e|and|or)\s/i.test(p.rest) || /^\s*\d+\s*\+/.test(src)) return { text: raw, kind, ids };
    const plural = (p.amountMax ?? p.amount ?? 1) > 1;
    // Kilos y litros con fracción: «½ kg» mejor que «0,5 kg».
    const fractionMetric = ['kg', 'l'].includes(p.unit) && [0.25, 0.5, 0.75].includes(p.amount % 1) && p.amountMax === null;
    const qty = quantityText(fractionMetric ? null : p.unit, p.amount, p.amountMax, to);
    // La medida como la escribió el autor, salvo abreviaturas (cda, gr.),
    // pesos y volúmenes, o el singular y plural («1 tazas» → «1 taza»).
    let unit = '';
    if (p.unit) {
      const canon = unitName(p.unit, from, plural);
      const at = src.lastIndexOf(p.rest);
      const written = (at > 0 ? src.slice(0, at) : '')
        .replace(/^[\d\s½¼¾⅓⅔⅛.,/-]+(?:(?:y|o|ó|a|or|to)\s+[\d\s½¼¾⅓⅔⅛.,/-]+)?/i, '')
        .replace(/^(un|una|uno|unos|unas|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|medio|media|a|an|one|two|three|four|five|six|half)\s+/i, '')
        .replace(/\s+(de|of)\s*$/i, '').trim();
      const wn = normalizeText(written);
      const forms = [unitName(p.unit, from, false), unitName(p.unit, from, true)].map(normalizeText);
      const metric = getMeasure(p.unit)?.tipo === 'peso' || getMeasure(p.unit)?.tipo === 'volumen' && !['taza', 'cucharada', 'cucharadita'].includes(p.unit);
      const abbreviation = /\.$/.test(written) || (wn.length <= 5 && !/[aeiou].*[aeiou]/.test(wn));
      unit = !written || forms.includes(wn) || abbreviation || (metric && from === 'es') ? canon : written.toLocaleLowerCase();
    }
    // «de» solo si el ingrediente va justo detrás («50 g mantequilla» →
    // «50 g de mantequilla»), no en «1 lata pequeña de maíz».
    const restDe = /^(de|of)\s/i.test(p.rest);
    const before = src.slice(0, Math.max(0, src.lastIndexOf(p.rest)));
    const hadDe = /\b(de|of)\s*$/i.test(before);
    const needsDe = p.unit && from === 'es' && !restDe && (hadDe || found[0]?.start === 0);
    const head = [qty, unit].filter(Boolean).join(' ');
    const text = capitalize(head ? `${head}${p.rest ? (needsDe ? ' de ' : ' ') + p.rest : ''}` : p.rest);
    return { text, kind, ids };
  }

  // Otro idioma: la línea entera en el de la app.
  // «lemon juice», «jugo de limón»: un solo ingrediente, «jugo de limón».
  let juiceOf = null;
  if (ids.includes('jugo') && ids.length === 2) {
    juiceOf = ids.find((id) => id !== 'jugo');
    ids = [juiceOf];
    found.splice(0, found.length, { ...found[0], ids: [juiceOf], start: Math.min(found[0].start, found[1].start), len: found[0].len + found[1].len });
  }
  const tokens = normalizeText(p.rest).split(' ').filter(Boolean);
  const used = new Array(tokens.length).fill(false);
  found.forEach(({ start, len }) => { for (let k = start; k < start + len; k++) used[k] = true; });
  const preps = [];
  const index = getPrepIndex();
  for (let i = 0; i < tokens.length;) {
    if (used[i]) { i++; continue; }
    let hit = null;
    let len = Math.min(prepMaxWords, tokens.length - i);
    for (; len >= 1; len--) {
      if (used.slice(i, i + len).some(Boolean)) continue;
      hit = index.get(tokens.slice(i, i + len).join(' '));
      if (hit) break;
    }
    if (hit) {
      if (!preps.includes(hit)) preps.push(hit);
      for (let k = i; k < i + len; k++) used[k] = true;
      i += len;
    } else i++;
  }
  // Colores, tamaños y estados antes que la forma de cortar: «chile rojo
  // picado», no «chile picado rojo».
  preps.sort((a, b) => (DESCRIBES.has(b.id) ? 1 : 0) - (DESCRIBES.has(a.id) ? 1 : 0));
  const extras = tokens.filter((tk, k) => !used[k] && !STOPWORDS.has(tk) && !/^\d+$/.test(tk));
  // Dos ingredientes solo si el original los separa («salt and pepper»,
  // «sal, pimienta»); «Beef tomatoes» es un tomate, no carne y tomate.
  const joined = found.length < 2 || found.slice(1).every((f, k) => {
    const prev = found[k];
    const between = tokens.slice(prev.start + prev.len, f.start);
    return between.some((tk) => ['and', 'y', 'or', 'o', '&'].includes(tk)) || /,/.test(p.rest);
  });

  // Quedan palabras que no entiende («Fish Sauce», «Egg Plants»): traducir
  // solo el ingrediente que sí reconoce cambiaría el significado. Se escribe
  // la medida en el idioma de la app y el ingrediente tal como venía.
  if (!ids.length || extras.length || !joined) {
    let { unit, amount, amountMax } = to === 'es' ? toMetric(p.unit, p.amount, p.amountMax) : p;
    const plural = (amountMax ?? amount ?? 1) > 1;
    const qty = quantityText(unit, amount, amountMax, to);
    const unitWord = unit ? unitName(unit, to, plural) : '';
    const head = [qty, unitWord].filter(Boolean).join(' ');
    const joiner = unitWord && to === 'es' ? ' de ' : ' ';
    return { text: capitalize(head ? `${head}${joiner}${p.rest}` : p.rest), kind: 'ingredient', ids };
  }

  const names = [...new Set(ids)].map((id) => getIngredient(id)?.[to]).filter(Boolean);
  // «1 Garlic Clove»: el diente va detrás del ajo.
  if (!p.unit && ids[0] === 'ajo' && /\bcloves?\b/i.test(p.rest)) p = { ...p, unit: 'diente' };
  let { unit, amount, amountMax } = to === 'es' ? toMetric(p.unit, p.amount, p.amountMax) : p;
  const plural = (amountMax ?? amount ?? 1) > 1;
  const counted = !unit && amount !== null && names.length === 1;
  const measure = getMeasure(unit);
  // ¿Venía en plural en el original? «Chickpeas» → «garbanzos».
  const first = found[0];
  const lastToken = first ? tokens[first.start + first.len - 1] || '' : '';
  const srcPlural = names.length === 1 && !juiceOf && /[^s]s$/.test(lastToken)
    && !/s$/.test(normalizeText(getIngredient(ids[0])?.[from] || ''));
  const namePlural = (counted && plural) || (srcPlural && !counted && !PIECE_UNITS.has(unit));
  let name = names.length > 1
    ? `${names.slice(0, -1).join(', ')} ${to === 'es' ? 'y' : 'and'} ${names[names.length - 1]}`
    : names[0];
  if (namePlural) name = pluralName(name, to);
  if (juiceOf) name = to === 'es' ? `jugo de ${name}` : `${name} juice`;

  const qty = quantityText(unit, amount, amountMax, to);
  const unitWord = unit ? unitName(unit, to, plural) : '';
  const optional = preps.some((x) => x.id === 'opcional');
  const shownPreps = preps.filter((x) => x.id !== 'opcional');
  let text;
  if (to === 'es') {
    // Concuerda con la medida si se cuenta en piezas («2 dientes de ajo
    // picados»); si no, con el ingrediente («1 taza de cebolla picada»).
    const piece = PIECE_UNITS.has(unit);
    const headNoun = piece ? measure.es : name;
    const headPlural = piece ? plural : namePlural;
    const prepText = shownPreps.map((x) => agreePrep(x, isFeminine(headNoun), headPlural)).join(' ');
    const head = [qty, unitWord].filter(Boolean).join(' ');
    text = `${head ? `${head}${unitWord ? ' de ' : ' '}` : ''}${name}${prepText ? ` ${prepText}` : ''}`;
  } else {
    const head = [qty, unitWord].filter(Boolean).join(' ');
    text = `${head ? `${head} ` : ''}${name}${shownPreps.length ? `, ${shownPreps.map((x) => x.en).join(', ')}` : ''}`;
  }
  if (optional) text += to === 'es' ? ' (opcional)' : ' (optional)';
  return { text: capitalize(text), kind: 'ingredient', ids };
}

// Idioma de una lista de ingredientes cuando la fuente no lo dice (una web
// importada): cuenta palabras típicas de cada idioma.
export function detectLanguage(lines = []) {
  const text = ` ${normalizeText(lines.join(' '))} `;
  const count = (words) => words.reduce((n, w) => n + (text.split(` ${w} `).length - 1), 0);
  const en = count(['of', 'and', 'cup', 'cups', 'tbsp', 'tsp', 'chopped', 'oz', 'lb', 'large', 'fresh', 'the']);
  const es = count(['de', 'y', 'taza', 'tazas', 'cucharada', 'cucharadas', 'cucharadita', 'picado', 'picada', 'la', 'el', 'al']);
  return en > es ? 'en' : 'es';
}

// La receta con sus ingredientes limpios. Guarda el original (la primera
// vez) y un resumen: cuántas líneas se reconocieron y cuántas cambiaron.
export function cleanRecipe(rec, to = 'es') {
  if (!rec) return rec;
  const original = rec.ingredientesOriginal || rec.ingredientes || [];
  const from = rec.idioma || detectLanguage(original);
  const lines = original.map((l) => cleanLine(l, from, to));
  const ingredientes = lines.map((l) => l.text);
  return {
    ...rec,
    idioma: from,
    ingredientes,
    ingredientesOriginal: original,
    limpieza: {
      version: CLEANER_VERSION,
      lang: to,
      total: lines.filter((l) => l.kind === 'ingredient' || l.kind === 'other').length,
      reconocidas: lines.filter((l) => l.kind === 'ingredient').length,
      cambiadas: ingredientes.filter((l, i) => l !== String(original[i] ?? '').replace(/\s+/g, ' ').trim()).length
    }
  };
}
