// Motor de búsqueda en cascada.
//
// Recetario (local): se prueba primero la forma más estricta y solo si no
// encuentra nada se pasa a una más flexible, para que los resultados dudosos
// nunca tapen a los buenos:
//   1. Todas las palabras: exactas, en plural/singular, sinónimos
//      (jitomate = tomate, chicken = pollo) o traducciones (sopa = soup).
//   2. Igual, pero aceptando erratas (una letra de diferencia).
//   3. Parecidas: recetas que tienen al menos la mitad de las palabras.
// Dentro de cada paso se ordena por relevancia: nombre > ingredientes >
// categoría > pasos.
//
// Internet (TheMealDB): ver buildWebPlan.

import { normalizeText } from './utils.js?v=78';
import { synonymGroupOf, synonymEnglishOf } from './pantry.js?v=78';

// Palabras que no aportan nada a la búsqueda.
const STOPWORDS = new Set([
  'de', 'del', 'con', 'al', 'a', 'la', 'el', 'los', 'las', 'lo', 'y', 'e', 'en', 'para', 'por',
  'un', 'una', 'unos', 'unas', 'receta', 'recetas', 'sin', 'comida', 'comidas', 'platillo', 'platillos',
  'plato', 'platos', 'casera', 'casero', 'facil', 'rapida', 'rapido',
  'the', 'with', 'and', 'of', 'in', 'an', 'recipe', 'recipes', 'food', 'dish', 'easy'
]);

// Traducciones para buscar en TheMealDB (en inglés) y para encontrar en el
// Recetario recetas guardadas de internet, que tienen el texto en inglés.
// Ingredientes que no están en los sinónimos de Groceries:
const EXTRA_INGREDIENTS = {
  chocolate: 'chocolate', cacao: 'chocolate', coco: 'coconut', fresa: 'strawberries', fresas: 'strawberries',
  salmon: 'salmon', atun: 'tuna', camaron: 'prawns', camarones: 'prawns', gamba: 'prawns', gambas: 'prawns',
  cordero: 'lamb', pato: 'duck', pavo: 'turkey', champinon: 'mushrooms', champinones: 'mushrooms',
  hongos: 'mushrooms', setas: 'mushrooms', naranja: 'orange', mango: 'mango', pina: 'pineapple',
  miel: 'honey', canela: 'cinnamon', vainilla: 'vanilla', calabaza: 'pumpkin', berenjena: 'aubergine',
  calabacin: 'courgette', maiz: 'sweetcorn', elote: 'sweetcorn', jengibre: 'ginger', almendra: 'almonds',
  almendras: 'almonds', nuez: 'walnuts', nueces: 'walnuts', cacahuate: 'peanuts', mani: 'peanuts',
  garbanzo: 'chickpeas', garbanzos: 'chickpeas', tofu: 'tofu', lentejas: 'lentils', avena: 'oats',
  chorizo: 'chorizo', salchicha: 'sausages', salchichas: 'sausages', mejillones: 'mussels',
  calamar: 'squid', bacalao: 'cod', cilantro: 'coriander', perejil: 'parsley', albahaca: 'basil'
};

// Tipos de plato: se buscan por nombre.
const DISH_WORDS = {
  sopa: 'soup', caldo: 'soup', crema: 'soup', pastel: 'cake', torta: 'cake', bizcocho: 'cake',
  tarta: 'tart', pay: 'pie', empanada: 'pie', guiso: 'stew', estofado: 'stew', cocido: 'stew',
  ensalada: 'salad', hamburguesa: 'burger', hamburguesas: 'burger', taco: 'tacos', tacos: 'tacos',
  pizza: 'pizza', lasana: 'lasagne', sandwich: 'sandwich', galleta: 'cookies', galletas: 'cookies',
  panqueques: 'pancakes', hotcakes: 'pancakes', crepas: 'crepes', crepa: 'crepes', curry: 'curry',
  brownie: 'brownies', brownies: 'brownies', risotto: 'risotto', paella: 'paella', flan: 'flan',
  helado: 'ice cream', pudin: 'pudding', budin: 'pudding', tortilla: 'omelette', omelette: 'omelette',
  enchiladas: 'enchilada', burrito: 'burrito', burritos: 'burrito', fajitas: 'fajitas', quiche: 'quiche',
  albondigas: 'meatballs', brochetas: 'kebab', kebab: 'kebab', ramen: 'ramen', sushi: 'sushi',
  frito: 'fried', frita: 'fried', fritos: 'fried', asado: 'roast', asada: 'roast', horneado: 'baked',
  horneada: 'baked', parrilla: 'grilled'
};

// Categorías de TheMealDB (filter.php?c=).
const CATEGORY_WORDS = {
  postre: 'Dessert', postres: 'Dessert', dulce: 'Dessert', desayuno: 'Breakfast', desayunos: 'Breakfast',
  entrada: 'Starter', entradas: 'Starter', aperitivo: 'Starter', botana: 'Starter', guarnicion: 'Side',
  acompanamiento: 'Side', vegetariano: 'Vegetarian', vegetariana: 'Vegetarian', vegano: 'Vegan',
  vegana: 'Vegan', mariscos: 'Seafood', marisco: 'Seafood',
  dessert: 'Dessert', breakfast: 'Breakfast', starter: 'Starter', side: 'Side',
  vegetarian: 'Vegetarian', vegan: 'Vegan', seafood: 'Seafood'
};

// Cocinas de TheMealDB (filter.php?a=).
const AREA_WORDS = {
  mexicana: 'Mexican', mexicano: 'Mexican', mexico: 'Mexican', italiana: 'Italian', italiano: 'Italian',
  china: 'Chinese', chino: 'Chinese', japonesa: 'Japanese', japones: 'Japanese', india: 'Indian',
  hindu: 'Indian', francesa: 'French', frances: 'French', espanola: 'Spanish', espanol: 'Spanish',
  tailandesa: 'Thai', tailandes: 'Thai', griega: 'Greek', griego: 'Greek', americana: 'American',
  americano: 'American', britanica: 'British', britanico: 'British', inglesa: 'British', ingles: 'British',
  marroqui: 'Moroccan', turca: 'Turkish', turco: 'Turkish', vietnamita: 'Vietnamese',
  portuguesa: 'Portuguese', portugues: 'Portuguese', jamaiquina: 'Jamaican', irlandesa: 'Irish',
  canadiense: 'Canadian', filipina: 'Filipino', polaca: 'Polish', rusa: 'Russian', egipcia: 'Egyptian',
  malaya: 'Malaysian', croata: 'Croatian', holandesa: 'Dutch', tunecina: 'Tunisian', ucraniana: 'Ukrainian',
  keniana: 'Kenyan'
};

export function tokenize(text) {
  return normalizeText(text).split(' ').filter((w) => w && !STOPWORDS.has(w));
}

// Formas de una palabra: tal cual y en singular ("papas" → "papa",
// "limones" → "limon").
export function wordForms(w) {
  const forms = [w];
  if (w.length > 4 && w.endsWith('es')) forms.push(w.slice(0, -2));
  if (w.length > 3 && w.endsWith('s')) forms.push(w.slice(0, -1));
  return forms;
}

function groupOfWord(w) {
  for (const f of wordForms(w)) {
    const g = synonymGroupOf(f);
    if (g !== undefined) return g;
  }
  return undefined;
}

function lookupWord(dict, w) {
  for (const f of wordForms(w)) if (dict[f]) return dict[f];
  return undefined;
}

// Traducción al inglés de una palabra, si la conocemos.
function englishOf(w) {
  const extra = lookupWord(EXTRA_INGREDIENTS, w);
  if (extra) return extra;
  const g = groupOfWord(w);
  if (g !== undefined) return synonymEnglishOf(g);
  return lookupWord(DISH_WORDS, w)
    || lookupWord(CATEGORY_WORDS, w)?.toLowerCase() || lookupWord(AREA_WORDS, w)?.toLowerCase();
}

// Distancia de edición con corte: devuelve max+1 en cuanto se pasa.
// Usa dos filas que se reaprovechan entre llamadas: se llama miles de veces
// al buscar con erratas.
let distPrev = new Uint16Array(32);
let distCur = new Uint16Array(32);
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  if (distPrev.length <= b.length) {
    distPrev = new Uint16Array(b.length + 1);
    distCur = new Uint16Array(b.length + 1);
  }
  let prev = distPrev;
  let cur = distCur;
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca === b.charCodeAt(j - 1) ? 0 : 1));
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const swap = prev;
    prev = cur;
    cur = swap;
  }
  return prev[b.length];
}

function typoAllowance(w) {
  if (w.length >= 8) return 2;
  if (w.length >= 5) return 1;
  return 0;
}

// Sinónimos exactos: palabras intercambiables de verdad (no solo del mismo
// grupo: leche y crema son lácteos, pero no son lo mismo). Sirven para no
// duplicar ingredientes en Groceries y para buscar.
const EXACT_SYNONYMS = [
  ['tomate', 'jitomate', 'tomato'],
  ['papa', 'patata', 'potato'],
  ['aguacate', 'palta', 'avocado'],
  ['frijol', 'poroto', 'judia', 'bean'],
  ['elote', 'maiz', 'choclo', 'corn', 'sweetcorn'],
  ['chile', 'aji', 'chili', 'chilli'],
  ['platano', 'banana', 'banano'],
  ['durazno', 'melocoton', 'peach'],
  ['camaron', 'gamba', 'shrimp', 'prawn'],
  ['cerdo', 'puerco', 'pork'],
  ['res', 'beef'],
  ['pollo', 'chicken'],
  ['huevo', 'egg'],
  ['queso', 'cheese'],
  ['leche', 'milk'],
  ['mantequilla', 'manteca', 'butter'],
  ['cebolla', 'onion'],
  ['ajo', 'garlic'],
  ['zanahoria', 'carrot'],
  ['limon', 'lemon'],
  ['arroz', 'rice'],
  ['harina', 'flour'],
  ['azucar', 'sugar'],
  ['sal', 'salt'],
  ['manzana', 'apple'],
  ['fresa', 'frutilla', 'strawberry'],
  ['lechuga', 'lettuce'],
  ['espinaca', 'spinach'],
  ['pepino', 'cucumber'],
  ['champinon', 'hongo', 'seta', 'mushroom'],
  ['cilantro', 'coriander'],
  ['salmon'],
  ['atun', 'tuna']
];
const SYNONYM_CANON = new Map();
EXACT_SYNONYMS.forEach((set) => set.forEach((w) => SYNONYM_CANON.set(w, set[0])));

function synonymCanonOf(forms) {
  for (const f of forms) {
    const c = SYNONYM_CANON.get(f);
    if (c) return c;
  }
  return undefined;
}

// Una palabra de la búsqueda, preparada una vez.
function prepareQueryWord(w, isLast) {
  const en = englishOf(w);
  const forms = wordForms(w);
  return {
    w,
    forms,
    syn: synonymCanonOf(forms),
    group: groupOfWord(w),
    // la traducción puede tener varias palabras ("ice cream", "olive oil")
    enWords: en ? normalizeText(en).split(' ') : [],
    // la última palabra puede estar a medio escribir: se acepta como prefijo
    prefix: isLast && w.length >= 3,
    typos: typoAllowance(w),
    // Puntuaciones ya calculadas contra cada palabra del texto: las mismas
    // ("de", "pollo", "sal"…) salen en muchas recetas y se calculan una vez.
    // Una tabla por combinación de broad y erratas.
    memo: [new Map(), new Map(), new Map(), new Map()]
  };
}

// Puntuación de una palabra de la búsqueda contra una palabra del texto.
// Con broad=false (Groceries) no se usan los grupos amplios ni traducciones
// sueltas: solo formas, sinónimos exactos, prefijo y erratas.
// Todo lo que mira de la palabra del texto (formas, sinónimo, grupo) sale de
// word.w, así que el resultado se puede guardar por word.w.
function matchWord(q, word, allowTypos, broad = true) {
  const memo = q.memo[(broad ? 2 : 0) + (allowTypos ? 1 : 0)];
  let score = memo.get(word.w);
  if (score === undefined) {
    score = computeMatchWord(q, word, allowTypos, broad);
    memo.set(word.w, score);
  }
  return score;
}

function computeMatchWord(q, word, allowTypos, broad) {
  const wf = word.forms;
  if (q.forms.some((f) => wf.includes(f))) return 1;
  if (q.syn && q.syn === word.syn) return 0.95;
  if (q.prefix && word.w.startsWith(q.w)) return 0.9;
  if (broad && q.group !== undefined && q.group === word.group) return 0.85;
  if (broad && q.enWords.length && q.enWords.some((e) => wf.includes(e))) return 0.85;
  if (allowTypos && q.typos && word.w.length >= 4 && editDistance(q.w, word.w, q.typos) <= q.typos) return 0.6;
  return 0;
}

// Índice de cada receta (sus palabras por campo), en caché.
// Va unido a cada objeto receta: la caché de db.js entrega los mismos
// objetos hasta que se guarda o se borra algo (entonces llegan objetos
// nuevos y se indexan de nuevo). Las recetas no se modifican en el sitio.
// WeakMap: cuando una receta deja de usarse, su índice se libera solo.
const FIELD_WEIGHTS = { name: 10, ings: 6, meta: 3, steps: 1 };
const indexCache = new WeakMap();

// Palabras de un texto, normalizadas, guardando cómo estaban escritas
// (con acentos) para poder mostrarlas.
function prepareWords(text) {
  const byNorm = new Map();
  for (const token of String(text || '').split(/[^\p{L}\p{N}]+/u)) {
    for (const w of normalizeText(token).split(' ')) {
      if (w && !byNorm.has(w)) byNorm.set(w, token);
    }
  }
  return [...byNorm].map(([w, orig]) => {
    const forms = wordForms(w);
    return { w, orig, forms, syn: synonymCanonOf(forms), group: groupOfWord(w) };
  });
}

// Palabras preparadas de cada producto de Groceries, en caché: la lista
// cambia poco y se filtra con cada letra que se escribe.
const wordsCache = new Map();
function preparedWordsOf(text) {
  let words = wordsCache.get(text);
  if (!words) {
    words = prepareWords(text);
    if (wordsCache.size > 1000) wordsCache.clear();
    wordsCache.set(text, words);
  }
  return words;
}

function getRecipeIndex(rec) {
  let idx = indexCache.get(rec);
  if (!idx) {
    const ings = rec.ingredientes || [];
    idx = {
      nameNorm: normalizeText(rec.nombre),
      name: prepareWords(rec.nombre),
      ings: prepareWords(ings.join(' ')),
      meta: prepareWords(`${rec.categoria || ''} ${rec.intro || ''}`),
      steps: prepareWords(rec.pasos || '')
    };
    indexCache.set(rec, idx);
  }
  return idx;
}

// Mejor coincidencia de una palabra de la búsqueda dentro de la receta:
// { score, field, word, kind }.
function bestWordMatch(q, idx, allowTypos) {
  let best = { score: 0 };
  for (const field of ['name', 'ings', 'meta', 'steps']) {
    // las erratas solo cuentan en nombre e ingredientes (en los pasos dan ruido)
    const typos = allowTypos && (field === 'name' || field === 'ings');
    for (const word of idx[field]) {
      const m = matchWord(q, word, typos);
      const score = m * FIELD_WEIGHTS[field];
      if (score > best.score) best = { score, field, word, kind: m };
      if (best.score >= FIELD_WEIGHTS.name) return best;
    }
  }
  return best;
}

function scoreRecipe(rec, words, queryNorm, allowTypos) {
  const idx = getRecipeIndex(rec);
  let total = 0;
  let matched = 0;
  const hints = [];
  for (const q of words) {
    const m = bestWordMatch(q, idx, allowTypos);
    if (m.score > 0) {
      matched++;
      // Se explica la coincidencia salvo que sea la palabra tal cual en el
      // nombre (ahí ya se ve).
      if (!(m.field === 'name' && m.kind === 1) && !hints.includes(m.word.orig)) hints.push(m.word.orig);
    }
    total += m.score;
  }
  // la frase tal cual en el nombre pesa mucho
  if (queryNorm && idx.nameNorm.includes(queryNorm)) total += 15;
  if (queryNorm && idx.nameNorm.startsWith(queryNorm)) total += 5;
  return { total, matched, hints };
}

function queryWordsOf(rawQuery) {
  const queryNorm = normalizeText(rawQuery);
  let tokens = tokenize(rawQuery);
  if (!tokens.length && queryNorm) tokens = queryNorm.split(' ');
  return { queryNorm, words: tokens.map((w, i) => prepareQueryWord(w, i === tokens.length - 1)) };
}

// Busca en las recetas. Devuelve { results, mode, hints } con mode:
// 'exact' (todas las palabras), 'typos' (con erratas) o 'partial'.
// hints: Map receta → palabras que explican por qué salió.
export function searchRecipes(recipes, rawQuery) {
  const { queryNorm, words } = queryWordsOf(rawQuery);
  if (!words.length) return { results: recipes, mode: 'all', hints: new Map() };

  const finish = (hits, mode) => {
    hits.sort((a, b) => b.score - a.score || (b.rec.id || 0) - (a.rec.id || 0));
    return { results: hits.map((x) => x.rec), mode, hints: new Map(hits.map((x) => [x.rec, x.hints.slice(0, 3)])) };
  };

  // Las puntuaciones con erratas sirven también para el paso de "parecidas":
  // se guardan para no volver a recorrer todas las recetas.
  const withTypos = [];
  for (const allowTypos of [false, true]) {
    const hits = [];
    for (const rec of recipes) {
      const s = scoreRecipe(rec, words, queryNorm, allowTypos);
      if (allowTypos && words.length >= 2) withTypos.push({ rec, ...s });
      if (s.matched === words.length) hits.push({ rec, score: s.total, hints: s.hints });
    }
    if (hits.length) return finish(hits, allowTypos ? 'typos' : 'exact');
  }

  if (words.length >= 2) {
    const need = Math.ceil(words.length / 2);
    const hits = withTypos
      .filter((x) => x.matched >= need)
      .map(({ rec, total, matched, hints }) => ({ rec, score: total + matched * 20, hints }));
    if (hits.length) return finish(hits, 'partial');
  }
  return { results: [], mode: 'none', hints: new Map() };
}

// Groceries: índices de los textos que coinciden con la búsqueda, con la
// misma cascada (exactas → con erratas) pero sin grupos amplios: buscar
// "leche" no debe mostrar "Crema".
export function searchTexts(texts, rawQuery) {
  const { words } = queryWordsOf(rawQuery);
  if (!words.length) return texts.map((_, i) => i);
  const prepared = texts.map((text) => preparedWordsOf(text));
  for (const allowTypos of [false, true]) {
    const hits = [];
    prepared.forEach((itemWords, i) => {
      const all = words.every((q) => itemWords.some((word) => matchWord(q, word, allowTypos, false)));
      if (all) hits.push(i);
    });
    if (hits.length) return hits;
  }
  return [];
}

// ¿Es el mismo ingrediente? Mismas palabras salvo plurales y sinónimos
// exactos: "tomates" = "Tomate" = "jitomate"; "aceite de oliva" = "Aceite oliva".
// Devuelve el índice del que ya existe, o -1.
export function findSameItem(texts, value) {
  const keyOf = (text) => {
    const words = tokenize(text);
    return words.length ? words : normalizeText(text).split(' ').filter(Boolean);
  };
  const same = (a, b) => {
    const fa = wordForms(a);
    const fb = wordForms(b);
    if (fa.some((f) => fb.includes(f))) return true;
    const ca = synonymCanonOf(fa);
    return Boolean(ca) && ca === synonymCanonOf(fb);
  };
  const target = keyOf(value);
  if (!target.length) return -1;
  return texts.findIndex((text) => {
    const words = keyOf(text);
    return words.length === target.length
      && target.every((t) => words.some((w) => same(t, w)))
      && words.every((w) => target.some((t) => same(t, w)));
  });
}

// Plan de búsqueda en TheMealDB a partir del texto del usuario.
//   ingredients: ingredientes en inglés (para filter.php?i=)
//   dishes: tipos de plato en inglés (para buscar por nombre)
//   category / area: para filter.php?c= / ?a=
//   namePhrases: frases para search.php?s=, de más a menos concreta
export function buildWebPlan(rawQuery) {
  const tokens = tokenize(rawQuery);
  const ingredients = [];
  const dishes = [];
  const unknown = [];
  let category = null;
  let area = null;

  for (const w of tokens) {
    const cat = lookupWord(CATEGORY_WORDS, w);
    const ar = lookupWord(AREA_WORDS, w);
    const dish = lookupWord(DISH_WORDS, w);
    const g = groupOfWord(w);
    // el nombre concreto antes que el grupo: salmón → salmon, no fish
    const ing = lookupWord(EXTRA_INGREDIENTS, w) || (g !== undefined ? synonymEnglishOf(g) : undefined);
    if (cat && !category) category = cat;
    else if (ar && !area) area = ar;
    else if (dish) dishes.push(dish);
    else if (ing) ingredients.push(ing);
    else unknown.push(w);
  }

  const uniq = (list) => [...new Set(list)];
  const englishPhrase = uniq([...ingredients, ...dishes]).join(' ');
  const rawPhrase = tokens.join(' ') || normalizeText(rawQuery);
  // Frases concretas: lo que se pidió, traducido y tal cual.
  const namePhrases = uniq([
    // "sopa de pollo" → "chicken soup"
    englishPhrase && [englishPhrase, ...unknown].join(' '),
    // el texto tal cual, solo si había palabras sin traducir ("teriyaki")
    (unknown.length || !englishPhrase) && rawPhrase
  ].filter(Boolean));
  // Frases generales, para el final: solo el tipo de plato ("soup") o cada
  // palabra desconocida por separado.
  const generalPhrases = uniq([
    ...(dishes.length && (ingredients.length || unknown.length) ? dishes : []),
    ...(unknown.length > 1 ? unknown : [])
  ]).filter((p) => !namePhrases.includes(p));

  return {
    ingredients: uniq(ingredients).slice(0, 3),
    dishes: uniq(dishes),
    category,
    area,
    namePhrases,
    generalPhrases: generalPhrases.slice(0, 3)
  };
}

// Cuántos de los ingredientes buscados lleva una receta de TheMealDB.
export function countPlanIngredients(plan, recipe) {
  if (!plan.ingredients.length) return 0;
  const text = ` ${normalizeText((recipe.ingredientes || []).join(' '))} `;
  return plan.ingredients.filter((ing) => text.includes(` ${normalizeText(ing)}`)).length;
}
