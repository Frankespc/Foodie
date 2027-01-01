// Gramática de Foodie: cómo se escribe una línea de ingredientes en español
// o en inglés (género, plural, concordancia, mayúsculas y orden de las
// palabras). No es un paso de la receta: es la herramienta que usan el
// limpiador (cleaner.js), para dejar una línea limpia en su idioma, y el
// traductor (translator.js), para escribirla en el otro. Solo depende de los
// diccionarios.

import { normalizeText } from './utils.js?v=276';
import { getIngredient, isProperEnglish, isMassEnglish } from './ingredients.js?v=276';
import { parseQuantity, formatAmount, getMeasure } from './measures.js?v=276';

export const capitalize = (s) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

// ----- Español: género y plural -----
// Género del sustantivo: el «genero» del ingrediente en el diccionario si lo
// tiene (la leche, la sal, el maracuyá) y si no, por cómo acaba.
export function isFeminine(noun, id = null) {
  const g = id && getIngredient(id)?.genero;
  if (g) return g === 'f';
  let w = normalizeText(noun).split(' ')[0] || '';
  if (/[aeiou]s$/.test(w)) w = w.slice(0, -1);
  else if (/[^aeiou]es$/.test(w)) w = w.slice(0, -2);
  return /(a|cion|dad|tud|umbre)$/.test(w);
}

export function pluralEs(word) {
  if (/[aeiouáéíóú]$/i.test(word)) return `${word}s`;
  if (/z$/i.test(word)) return `${word.slice(0, -1)}ces`;
  if (/s$/i.test(word)) return word;
  return `${word.replace(/[áéíóú](?=[^aeiouáéíóú]*$)/i, (c) => c.normalize('NFD')[0])}es`;
}

export function pluralEn(word) {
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
export function headEn(words) {
  const cut = words.findIndex((w, k) => k > 0 && ['in', 'of', 'with'].includes(w));
  return (cut === -1 ? words.length : cut) - 1;
}

export function pluralName(name, lang, id = null) {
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
export function foundPlural(f, words, id, from) {
  const ing = getIngredient(id);
  if (!f || !ing) return false;
  const own = normalizeText(ing[from] || '').split(' ');
  const phrase = words.slice(f.start, f.start + f.len).map((w) => w.norm);
  const [said, canon] = from === 'es' ? [phrase[0], own[0]] : [phrase[headEn(phrase)], own[headEn(own)]];
  return /[^s]s$/.test(said || '') && !/s$/.test(canon || '');
}

// La preparación escrita en español concordando con el nombre:
// picado + femenino plural → picadas; grande + plural → grandes.
export function agreePrep(p, feminine, plural) {
  const words = p.es.split(' ');
  const last = words.pop();
  const lead = words.length ? `${words.join(' ')} ` : '';
  if (p.varia && /o$/.test(last)) return `${lead}${last.slice(0, -1)}${feminine ? 'a' : 'o'}${plural ? 's' : ''}`;
  // inglés → inglesa, ingleses; alemán → alemana, alemanes.
  if (p.varia && /(és|án)$/.test(last)) {
    if (!feminine && !plural) return p.es;
    const stem = `${last.slice(0, -2)}${last.endsWith('és') ? 'es' : 'an'}`;
    return `${lead}${stem}${feminine ? 'a' : ''}${plural ? (feminine ? 's' : 'es') : ''}`;
  }
  if (p.numero && plural) return `${lead}${last}s`;
  return p.es;
}

// ----- Inglés: mayúsculas -----
// TheMealDB escribe cada palabra con mayúscula («Dark Chocolate Chips»): se
// pasa a minúscula salvo los nombres propios («palabras_en» del diccionario).
export const properWord = (w) => (isProperEnglish(normalizeText(w)) ? w.charAt(0).toLocaleUpperCase() + w.slice(1).toLocaleLowerCase() : w);

export function properCaseEn(text) {
  const words = String(text).split(' ');
  const titled = words.filter((w) => /^\p{Lu}/u.test(w)).length;
  const counted = words.filter((w) => /^\p{L}/u.test(w)).length;
  // Solo si el autor puso mayúsculas en casi todo: si no, se respeta.
  if (titled < Math.max(1, counted - 1)) return text;
  return words.map((w) => properWord(w.toLocaleLowerCase())).join(' ');
}

export function unitName(unit, lang, plural) {
  const m = getMeasure(unit);
  if (!m) return '';
  if (m.simbolo) return m.id;
  if (lang === 'en') {
    if (m.en_corto) return m.en_corto;
    return plural ? m.en.split(' ').map((w, i, all) => (i === all.length - 1 ? pluralEn(w) : w)).join(' ') : m.en;
  }
  return plural ? m.es.split(' ').map(pluralEs).join(' ') : m.es;
}

export function quantityText(unit, amount, amountMax, lang) {
  if (amount === null) return '';
  // Kilos y litros con medio o cuarto: «½ kg» mejor que «0,5 kg».
  const fraction = getMeasure(unit)?.simbolo && ['kg', 'l'].includes(unit) && [0.25, 0.5, 0.75].includes(amount % 1) && amountMax === null;
  const u = fraction ? null : unit;
  return formatAmount(amount, u, lang) + (amountMax !== null ? `-${formatAmount(amountMax, u, lang)}` : '');
}

// «aprox.» vale para cualquier género («unos 2 tazas» no).
export const APPROX_TEXT = { es: 'aprox.', en: 'about' };

export const JUICE_TEXT = {
  es: { juice: 'Jugo de', zest: 'Ralladura de', 'zest and juice': 'Ralladura y jugo de', 'juice and zest': 'Ralladura y jugo de' },
  en: { juice: 'Juice of', zest: 'Zest of', 'zest and juice': 'Zest and juice of', 'juice and zest': 'Zest and juice of' }
};

export function writeJuice(kind, n, { id, preps }, to) {
  const fruit = getIngredient(id)[to];
  let text = `${JUICE_TEXT[to][kind]} ${formatAmount(n, null, to)} ${n > 1 ? pluralName(fruit, to) : fruit}`;
  const shown = preps.filter((x) => x.tipo !== 'nota');
  // Concuerda con «jugo» / «ralladura»: «ralladura rallada», «jugo colado».
  if (shown.length) text += to === 'en' ? `, ${shown.map((x) => x.en).join(', ')}` : ` ${shown.map((x) => agreePrep(x, kind === 'zest', false)).join(' ')}`;
  if (preps.some((x) => x.tipo === 'nota')) text += to === 'es' ? ' (opcional)' : ' (optional)';
  return { text, kind: 'ingredient', ids: [id], confidence: 1 };
}

// Una cantidad entre paréntesis, en el idioma de destino. Vacía si repite
// en gramos lo que la línea ya dice en gramos («225 g (230 g)»).
const METRIC_UNITS = new Set(['g', 'kg', 'mg', 'ml', 'l', 'cl', 'dl']);
export function amountNote(q, to, lineUnit) {
  if (METRIC_UNITS.has(q.unit) && METRIC_UNITS.has(lineUnit)) return '';
  return [quantityText(q.unit, q.amount, q.amountMax, to), unitName(q.unit, to, (q.amountMax ?? q.amount) > 1)].join(' ');
}

// Cuando no se entiende entera: la medida en el idioma de destino y el
// ingrediente tal como venía («1 cucharada de orange blossom water»).
export function writeQuantityOnly(src, p, from, to, ids, approx) {
  const { unit, amount, amountMax } = p;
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

// Una línea entendida (analyzeLine, en cleaner.js) escrita en un idioma:
// la usa el limpiador en el idioma de la receta y el traductor en el otro.
// Si no se entendió entera, solo la cantidad y la medida: escribir el resto
// cambiaría el significado («Fish Sauce» no es «pescado»).
export function writeIngredient(a, to) {
  const { src, approx, lab, found, words, ids, juiceOf, comments, preps, sizeOfUnit, confidence, joined, from } = a;
  if (!ids.length || confidence < 1 || !joined) return { ...writeQuantityOnly(src, a.p, from, to, ids, approx), confidence };
  let { p } = a;
  // (En su idioma, dos nombres del mismo ingrediente se dejan los dos:
  // «culantro or coriander leaves».)
  const names = (from === to && !juiceOf ? ids : [...new Set(ids)]).map((id) => getIngredient(id)?.[to]).filter(Boolean);
  // En su mismo idioma, el nombre es el del autor («vegetable stock»,
  // «peppercorns», «coriander seeds»): el limpiador no lo cambia por el del
  // diccionario, que es para traducir. Solo se ordenan cantidad y medida.
  // Con su forma justo detrás («coriander seeds»), y con varios nombres, con
  // lo que lleva cada uno delante («plain yogurt and naan bread»).
  const absorbed = new Set();
  const own = from === to && !juiceOf && names.length === found.length
    ? found.map((f) => {
      let [a0, a1] = [f.start, f.start + f.len];
      // (También la medida detrás del nombre: «1 cinnamon stick», no «1 bar cinnamon».)
      while (a1 < words.length && (words[a1].label === 'FORM' || (words[a1].label === 'MEASURE' && !a.p.unit))) absorbed.add(words[a1++]);
      while (found.length > 1 && a0 > 0 && ['SIZE', 'STATE'].includes(words[a0 - 1].label)) absorbed.add(words[--a0]);
      return words.slice(a0, a1).map((w) => w.orig).filter((w, i, all) => i === 0 || w !== all[i - 1]).join(' ');
    })
    : null;
  // (Lo que ya va en el nombre no se repite como preparación ni como forma.)
  const saidIn = (x) => absorbed.size && [...absorbed].some((w) => lab.prepWords.get(x)?.split(' ').includes(w.norm));
  // «1 Garlic Clove», «1 Salmon fillet»: la medida va detrás del nombre.
  if (!p.unit && lab.measure && ![...absorbed].some((w) => w.label === 'MEASURE')) p = { ...p, unit: lab.measure.unit };
  let { unit, amount, amountMax } = p;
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
    if (own) {
      // En minúsculas (las mayúsculas de verdad, «Greek», las pone properWord)
      // y en singular si se cuenta uno: «1 small Red Onions» → «red onion».
      const phrase = own[k].toLocaleLowerCase();
      const single = normalizeText(n).split(' ').pop();
      return counted && !plural && names.length === 1 && normalizeText(phrase).endsWith(` ${single}s`) ? phrase.replace(/s$/, '') : phrase;
    }
    const wasPlural = names.length > 1 && foundPlural(found[k], words, ids[k], from);
    const want = names.length > 1 ? wasPlural : namePlural;
    // Incontables (por su nombre en inglés, valen para los dos idiomas).
    const massWord = normalizeText(getIngredient(ids[k])?.en || n).split(' ').pop();
    // En inglés no llevan plural cuando no se cuentan («palabras_en»: rice, pasta).
    if (!want || (!counted && isMassEnglish(massWord))) return n;
    return pluralName(n, to, ids[k]);
  });
  // Un compuesto: «caldo de pescado», «peanut oil». Con el nombre corto
  // («raiz» en el diccionario): «aceite de maní», no «aceite vegetal de maní».
  const rootOf = (id) => getIngredient(id)?.raiz?.[to] || getIngredient(id)?.[to];
  const mod = !own && names.length === 1 && found[0]?.mod;
  if (mod) {
    const head = rootOf(ids[0]);
    const compose = (n) => (to === 'es' ? `${n} de ${rootOf(mod)}` : `${rootOf(mod)} ${n}`);
    shown[0] = compose(shown[0] !== names[0] ? pluralName(head, to) : head);
    names[0] = compose(head);
  }
  // Plural de verdad tras los incontables («albahaca», no «albahacas»).
  const shownPlural = names.length > 1 ? namePlural : shown[0] !== names[0];
  let name = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} ${andWord} ${shown[shown.length - 1]}` : shown[0];
  if (to === 'en') name = name.split(' ').map(properWord).join(' ');
  if (juiceOf) name = to === 'es' ? `jugo de ${name}` : `${name} juice`;
  // «Cumin seeds» → «semillas de comino»; «garlic powder» → «ajo en polvo».
  const form = names.length === 1 && lab.forms.length === 1 && !(own && [...absorbed].some((w) => w.label === 'FORM')) ? lab.forms[0] : null;
  if (form) {
    const root = !own && !mod && getIngredient(ids[0])?.raiz?.[to];
    const base = own ? shown[0] : root || (shown[0].replace(/s$/, '') === shown[0] ? shown[0] : names[0]);
    // Las piezas («shank», «jarrete») van en plural si se cuentan varias.
    const many = form.pieza && namePlural;
    const formEs = many ? form.es.replace(/^\S+/, (w) => pluralEs(w)) : form.es;
    const formEn = many ? form.en.replace(/\S+$/, (w) => pluralEn(w)) : form.en;
    name = to === 'en' ? `${base} ${formEn}` : form.despues ? `${base} ${formEs}` : `${formEs} ${base}`;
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
  // «¼ tsp each coriander seeds and aniseed»: «each» importa.
  const each = own && found.length > 1 && words.slice(0, found[0].start).some((w) => w.norm === 'each') ? 'each' : '';
  const head = [approx ? APPROX_TEXT[to] : '', qty, unitWord, each].filter(Boolean).join(' ');
  const optional = preps.some((x) => x.tipo === 'nota');
  // Tamaño y estado (grande, rojo, fresco) antes que la forma de cortar y
  // el uso: «chile rojo picado», «2 large eggs», «, for frying».
  // El tamaño de la medida («1 lata pequeña de maíz»), si queda medida.
  const unitSize = unitWord ? sizeOfUnit : null;
  const describe = preps.filter((x) => x !== unitSize && (x.tipo === 'tamano' || x.tipo === 'estado') && !saidIn(x));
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
    const headText = unitSize ? [approx ? APPROX_TEXT.en : '', qty, unitSize.en, unitWord].filter(Boolean).join(' ') : head;
    text = `${headText ? `${headText}${of} ` : ''}${before ? `${before} ` : ''}${name}`;
    if (commentText.length) text += ` (${commentText.join('; ')})`;
    if (afterText) text += `, ${afterText}`;
  }
  if (optional) text += to === 'es' ? ' (opcional)' : ' (optional)';
  return { text: capitalize(text), kind: 'ingredient', ids, confidence: 1 };}
