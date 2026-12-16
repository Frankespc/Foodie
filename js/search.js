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

import { normalizeText } from './utils.js?v=54';
import { synonymGroupOf, synonymEnglishOf } from './pantry.js?v=54';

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
function wordForms(w) {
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
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function typoAllowance(w) {
  if (w.length >= 8) return 2;
  if (w.length >= 5) return 1;
  return 0;
}

// Una palabra de la búsqueda, preparada una vez.
function prepareQueryWord(w, isLast) {
  const en = englishOf(w);
  return {
    w,
    forms: wordForms(w),
    group: groupOfWord(w),
    // la traducción puede tener varias palabras ("ice cream", "olive oil")
    enWords: en ? normalizeText(en).split(' ') : [],
    // la última palabra puede estar a medio escribir: se acepta como prefijo
    prefix: isLast && w.length >= 3,
    typos: typoAllowance(w)
  };
}

// Puntuación de una palabra de la búsqueda contra una palabra del texto.
function matchWord(q, word, allowTypos) {
  const wf = word.forms;
  if (q.forms.some((f) => wf.includes(f))) return 1;
  if (q.prefix && word.w.startsWith(q.w)) return 0.9;
  if (q.group !== undefined && q.group === word.group) return 0.85;
  if (q.enWords.length && q.enWords.some((e) => wf.includes(e))) return 0.85;
  if (allowTypos && q.typos && word.w.length >= 4 && editDistance(q.w, word.w, q.typos) <= q.typos) return 0.6;
  return 0;
}

// Índice de cada receta (sus palabras por campo), en caché.
const FIELD_WEIGHTS = { name: 10, ings: 6, meta: 3, steps: 1 };
const indexCache = new Map();

function prepareWords(text) {
  return [...new Set(normalizeText(text).split(' ').filter(Boolean))]
    .map((w) => ({ w, forms: wordForms(w), group: groupOfWord(w) }));
}

function getRecipeIndex(rec) {
  const ings = rec.ingredientes || [];
  const key = `${rec.id}|${rec.nombre}|${ings.length}|${(rec.pasos || '').length}|${rec.categoria}|${rec.intro}`;
  let idx = indexCache.get(key);
  if (!idx) {
    idx = {
      nameNorm: normalizeText(rec.nombre),
      name: prepareWords(rec.nombre),
      ings: prepareWords(ings.join(' ')),
      meta: prepareWords(`${rec.categoria || ''} ${rec.intro || ''}`),
      steps: prepareWords(rec.pasos || '')
    };
    if (indexCache.size > 1000) indexCache.clear();
    indexCache.set(key, idx);
  }
  return idx;
}

// Mejor puntuación de una palabra de la búsqueda dentro de la receta.
function scoreWord(q, idx, allowTypos) {
  let best = 0;
  for (const field of ['name', 'ings', 'meta', 'steps']) {
    // las erratas solo cuentan en nombre e ingredientes (en los pasos dan ruido)
    const typos = allowTypos && (field === 'name' || field === 'ings');
    for (const word of idx[field]) {
      const m = matchWord(q, word, typos);
      if (m) best = Math.max(best, m * FIELD_WEIGHTS[field]);
      if (best >= FIELD_WEIGHTS[field] && field === 'name') return best;
    }
  }
  return best;
}

function scoreRecipe(rec, words, queryNorm, allowTypos) {
  const idx = getRecipeIndex(rec);
  let total = 0;
  let matched = 0;
  for (const q of words) {
    const s = scoreWord(q, idx, allowTypos);
    if (s > 0) matched++;
    total += s;
  }
  // la frase tal cual en el nombre pesa mucho
  if (queryNorm && idx.nameNorm.includes(queryNorm)) total += 15;
  if (queryNorm && idx.nameNorm.startsWith(queryNorm)) total += 5;
  return { total, matched };
}

// Busca en las recetas. Devuelve { results, mode } con mode:
// 'exact' (todas las palabras), 'typos' (con erratas) o 'partial'.
export function searchRecipes(recipes, rawQuery) {
  const queryNorm = normalizeText(rawQuery);
  let tokens = tokenize(rawQuery);
  if (!tokens.length && queryNorm) tokens = queryNorm.split(' ');
  if (!tokens.length) return { results: recipes, mode: 'all' };

  const words = tokens.map((w, i) => prepareQueryWord(w, i === tokens.length - 1));
  const sortByScore = (list) => list
    .sort((a, b) => b.score - a.score || (b.rec.id || 0) - (a.rec.id || 0))
    .map((x) => x.rec);

  for (const allowTypos of [false, true]) {
    const hits = [];
    for (const rec of recipes) {
      const { total, matched } = scoreRecipe(rec, words, queryNorm, allowTypos);
      if (matched === words.length) hits.push({ rec, score: total });
    }
    if (hits.length) return { results: sortByScore(hits), mode: allowTypos ? 'typos' : 'exact' };
  }

  if (words.length >= 2) {
    const need = Math.ceil(words.length / 2);
    const hits = [];
    for (const rec of recipes) {
      const { total, matched } = scoreRecipe(rec, words, queryNorm, true);
      if (matched >= need) hits.push({ rec, score: total + matched * 20 });
    }
    if (hits.length) return { results: sortByScore(hits), mode: 'partial' };
  }
  return { results: [], mode: 'none' };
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
