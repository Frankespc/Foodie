// Diccionario de ingredientes (data/ingredientes.json): la única lista de
// ingredientes de la app. Groceries (grupo y emoji), «te falta», la búsqueda
// (sinónimos y traducciones) y TheMealDB salen de aquí.
//
// Se carga al abrir la app sin bloquear el arranque: main.js espera a
// ingredientsReady antes de pintar recetas y Groceries. No usar top-level
// await aquí: retrasa main.js, su DOMContentLoaded ya no llega y la app se
// queda sin eventos (pasó en la versión 83). El service worker lo guarda
// como el resto de archivos con ?v=N, así que sin internet también está. Si
// no se pudiera leer, las funciones responden «no lo conozco» y la app sigue
// funcionando con la comparación de palabras de siempre.

import { normalizeText } from './utils.js?v=276';
import { getForms, getPreparations } from './measures.js?v=276';

const DATA_URL = new URL('../data/ingredientes.json?v=276', import.meta.url);

// Singular de cada palabra, igual que tools/validar-ingredientes.mjs:
// nueces → nuez, strawberries → strawberry, limones → limon, papas → papa.
function singular(w) {
  if (w.length > 4 && w.endsWith('ces')) return w.slice(0, -3) + 'z';
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
  return w;
}

// Quitando solo la «s» final: «jitomates» → «jitomate» (singular() daría
// «jitomat», que es correcto para «limones» → «limon» pero no aquí).
const stripS = (w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);

// Quitando «es» aunque acabe en «ies»: «ajíes» → «aji», «chillies» →
// «chilli» (singular() daría «ajy» y «chilly»).
const stripEs = (w) => (w.length > 4 && w.endsWith('es') ? w.slice(0, -2) : w);

// Claves con las que se busca una palabra: tal cual, en singular, sin la
// «s» y sin «es» finales. Todas, porque ninguna regla de plural acierta siempre.
export const keysOfWord = (w) => [...new Set([w, singular(w), stripS(w), stripEs(w)])];

const byId = new Map();
const catById = new Map();
// Frase (palabras ya en singular) → ids. Casi siempre uno; las palabras de
// «ambiguos» (pimentón, fideo, habichuela) pueden tener varios.
const phraseIndex = new Map();
// Lo mismo, pero solo con los nombres de un idioma: el limpiador sabe en qué
// idioma está la receta, y «tuna» en español es la fruta y en inglés el atún.
const phraseIndexByLang = { es: new Map(), en: new Map() };
let maxPhraseWords = 1;
// Sinónimos con un rasgo («red pepper» → rojo), por sus claves en singular.
const traitPhrases = new Map();
// Palabras inglesas con mayúscula y sin plural.
const englishWords = { proper: new Set(), mass: new Set() };

function addPhrase(text, id, isMainName, index = phraseIndex) {
  const words = normalizeText(text).split(' ').filter(Boolean);
  if (!words.length) return;
  for (const variant of [words, words.map(singular), words.map(stripS)]) {
    const key = variant.join(' ');
    const ids = index.get(key) || [];
    if (!ids.includes(id)) {
      // El nombre principal va antes que un nombre regional: «pimentón» es
      // primero la especia y después el pimiento de Colombia o Venezuela.
      if (isMainName) ids.unshift(id);
      else ids.push(id);
    }
    index.set(key, ids);
  }
  maxPhraseWords = Math.max(maxPhraseWords, words.length);
}

// Primero los nombres en español y luego en inglés: si una palabra existe en
// los dos idiomas con significados distintos, gana el español («crema»),
// salvo las de PREFER_ENGLISH («tuna» casi siempre es atún, no la fruta).
const PREFER_ENGLISH = new Set(['tuna']);

function buildIndex(data) {
  for (const [phrase, f] of Object.entries(data.frases || {})) {
    const words = phrase.split(' ');
    for (const variant of [words, words.map(singular), words.map(stripS)]) traitPhrases.set(variant.join(' '), f);
  }
  (data.palabras_en?.nombres_propios || []).forEach((w) => englishWords.proper.add(w));
  (data.palabras_en?.incontables || []).forEach((w) => englishWords.mass.add(w));
  (data.categorias || []).forEach((c) => catById.set(c.id, c));
  (data.ingredientes || []).forEach((ing) => byId.set(ing.id, ing));
  for (const lang of ['es', 'en']) {
    (data.ingredientes || []).forEach((ing) => {
      const names = [[ing[lang], true], ...Object.keys(ing[`${lang}_alt`] || {}).map((n) => [n, false])];
      names.forEach(([name, main]) => {
        addPhrase(name, ing.id, main, phraseIndexByLang[lang]);
        const key = normalizeText(name);
        const prev = phraseIndex.get(key);
        if (lang === 'en' && prev && !prev.includes(ing.id)) {
          if (!PREFER_ENGLISH.has(key)) return;
          phraseIndex.delete(key);
          phraseIndex.delete(key.split(' ').map(singular).join(' '));
        }
        addPhrase(name, ing.id, main);
      });
    });
  }
}

// Se cumple cuando el diccionario está listo, o cuando no se pudo leer
// (nunca falla: la app arranca igual).
export const ingredientsReady = fetch(DATA_URL)
  .then((res) => (res.ok ? res.json() : null))
  .then((data) => {
    if (data) buildIndex(data);
  })
  .catch(() => {
    console.warn('Foodie: no se pudo cargar el diccionario de ingredientes');
  })
  .finally(() => {
    // Lo que se hubiera preguntado antes de tiempo se vuelve a calcular.
    lineageCache.clear();
    findCache.clear();
  });

// La frase declarada en «frases» que forman estas palabras (ya
// normalizadas), en singular o plural: «red peppers» → { rasgo: 'rojo' }.
export function phraseOf(words) {
  let keys = [''];
  for (const w of words) keys = keys.flatMap((k) => keysOfWord(w).map((v) => (k ? `${k} ${v}` : v)));
  for (const k of keys) if (traitPhrases.has(k)) return traitPhrases.get(k);
  return null;
}

// ¿Va con mayúscula en inglés (Dijon, Cheddar)? ¿Es incontable (rice, flour)?
export const isProperEnglish = (word) => englishWords.proper.has(word);
export const isMassEnglish = (word) => englishWords.mass.has(word);

export function getIngredient(id) {
  return byId.get(id) || null;
}

// El ingrediente y todos aquellos de los que es variante:
// pechuga_pollo → [pechuga_pollo, pollo].
const lineageCache = new Map();
export function lineageOf(id) {
  let list = lineageCache.get(id);
  if (!list) {
    list = [];
    for (let cur = byId.get(id); cur && !list.includes(cur.id); cur = byId.get(cur.de)) list.push(cur.id);
    lineageCache.set(id, list);
  }
  return list;
}

// Icono propio: el emoji de un ingrediente solo si es «suyo», para que dos
// ingredientes distintos nunca salgan con el mismo dibujo. Cada emoji tiene
// un dueño (el primer ingrediente principal que lo usa: 🧂 es de la sal); lo
// muestran el dueño y sus variantes (🍗 en pollo y muslo de pollo), pero no
// otros que lo comparten (el comino). El de la categoría nunca es propio.
let emojiOwners = null;
export function ownEmoji(id) {
  const ing = byId.get(id);
  if (!ing) return null;
  if (!emojiOwners) {
    emojiOwners = new Map();
    for (const x of byId.values()) if (x.emoji && !x.de && !emojiOwners.has(x.emoji)) emojiOwners.set(x.emoji, x.id);
    for (const x of byId.values()) if (x.emoji && !emojiOwners.has(x.emoji)) emojiOwners.set(x.emoji, x.id);
  }
  const emoji = ing.emoji || byId.get(ing.de)?.emoji;
  if (!emoji) return null;
  return lineageOf(id).includes(emojiOwners.get(emoji)) ? emoji : null;
}

// El más general de la familia: salmón → pescado, tomate cherry → tomate.
export function rootOf(id) {
  const list = lineageOf(id);
  return list[list.length - 1] || id;
}

function lookupPhrase(words, index = phraseIndex) {
  const hit = index.get(words.join(' '))
    || index.get(words.map(singular).join(' '))
    || index.get(words.map(stripS).join(' '))
    || index.get(words.map(stripEs).join(' '));
  if (hit || words.length < 2 || words.length > 3) return hit || null;
  // Cada palabra puede necesitar una regla distinta: «ajíes dulces» es
  // «aji» (sin «es») + «dulce» (sin «s»). En frases cortas se prueban todas
  // las combinaciones.
  let keys = [''];
  for (const w of words) keys = keys.flatMap((k) => keysOfWord(w).map((v) => (k ? `${k} ${v}` : v)));
  for (const k of keys) {
    const ids = index.get(k);
    if (ids) return ids;
  }
  return null;
}

// Ingredientes que aparecen en un texto, en orden. En cada posición se toma
// la frase más larga que se conoce: «caldo de pollo» es caldo de pollo, no
// caldo + pollo; «black pepper» es pimienta, no pimiento.
// Devuelve [{ ids, start, len }] (len = palabras que ocupa): ids con más de
// uno solo en palabras ambiguas. Con `lang` (el idioma del texto), en cada
// posición manda el nombre en ese idioma: «tuna» en una receta en español es
// la fruta. Sin él (la búsqueda, la despensa), los dos idiomas a la vez.
const findCache = new Map();
export function findIngredients(text, lang = null) {
  const norm = normalizeText(text);
  const own = phraseIndexByLang[lang];
  const cacheKey = own ? `${lang}|${norm}` : norm;
  let found = findCache.get(cacheKey);
  if (found) return found;
  found = [];
  const words = norm ? norm.split(' ') : [];
  let i = 0;
  while (i < words.length) {
    let len = Math.min(maxPhraseWords, words.length - i);
    for (; len >= 1; len--) {
      const phrase = words.slice(i, i + len);
      const ids = (own && lookupPhrase(phrase, own)) || lookupPhrase(phrase);
      if (ids) {
        found.push({ ids, start: i, len });
        break;
      }
    }
    i += len || 1;
  }
  found = dropPrepWords(dropFormWords(found, words), words);
  if (!formHeads || !prepWords) return found; // sin las formas aún: no se guarda
  if (findCache.size > 3000) findCache.clear();
  findCache.set(cacheKey, found);
  return found;
}

// «Pasta de achiote» es achiote en pasta, no pasta + achiote: una palabra
// que es una forma del diccionario de medidas («pasta de», «salsa de»,
// «hojas de»…) seguida de «de» y de otro ingrediente no cuenta aparte.
let formHeads = null;
function dropFormWords(found, words) {
  if (!formHeads) {
    const forms = getForms();
    if (!forms.length) return found;
    formHeads = new Set();
    forms.forEach((fm) => [fm.es, ...Object.keys(fm.es_alt || {})].forEach((name) => {
      const m = normalizeText(name).match(/^(\S+) de$/);
      if (m) keysOfWord(m[1]).forEach((k) => formHeads.add(k));
    }));
  }
  return found.filter(({ start, len }) => !(len === 1
    && words[start + 1] === 'de'
    && keysOfWord(words[start]).some((k) => formHeads.has(k))
    && found.some((o) => o.start === start + 2)));
}

// Palabras que no son ingredientes aunque lo parezcan, según lo que las rodea:
// - «zanahoria en cubitos», «cebolla en plumas»: con el «en» de antes forman
//   una preparación del diccionario de medidas (un corte), no un cubito de
//   caldo ni una pasta;
// - «almendras tostadas», «cerveza clara»: justo detrás de un ingrediente
//   dicho en español, una palabra de preparación («tostado», «claro»…) es un
//   adjetivo (en inglés va delante: «corn tostadas» sí son tostadas);
// - «sal para el caldo», «salt for the broth»: lo que sigue a «para el» o
//   «for the» dice para qué es, y ese ingrediente ya tiene su propia línea.
let prepWords = null;
let prepAdjectives = null;
function dropPrepWords(found, words) {
  if (!prepWords) {
    const preps = getPreparations();
    if (!preps.length) return found;
    prepWords = new Set();
    prepAdjectives = new Set();
    preps.forEach((p) => [p.es, ...Object.keys(p.es_alt || {})].forEach((name) => {
      const n = normalizeText(name);
      const m = n.match(/^en (\S+)$/);
      if (m) keysOfWord(m[1]).forEach((k) => prepWords.add(k));
      if (/^\S+$/.test(n)) {
        const forms = n.endsWith('o') ? [n, n.slice(0, -1) + 'a'] : [n];
        forms.forEach((w) => [w, w + 's', w + 'es'].forEach((x) => prepAdjectives.add(x)));
      }
    }));
  }
  const spanishEnds = new Set(found
    .filter(({ start, len }) => lookupPhrase(words.slice(start, start + len), phraseIndexByLang.es))
    .map(({ start, len }) => start + len));
  return found.filter(({ start, len }) => {
    if (len === 1 && start > 0 && words[start - 1] === 'en'
      && keysOfWord(words[start]).some((k) => prepWords.has(k))) return false;
    if (len === 1 && spanishEnds.has(start) && prepAdjectives.has(words[start])) return false;
    if (start > 1 && ((words[start - 2] === 'para' && /^(el|la|los|las)$/.test(words[start - 1]))
      || (words[start - 2] === 'for' && words[start - 1] === 'the'))) return false;
    return true;
  });
}

// Id de una sola palabra (ya normalizada), o undefined. Para la búsqueda:
// «jitomate» → tomate, «porotos» → frijol, «tomatoes» → tomate.
export function ingredientIdOfWord(w) {
  for (const k of keysOfWord(w)) {
    const ids = phraseIndex.get(k);
    if (ids) return ids[0];
  }
  return undefined;
}

// Nombre en inglés para buscar en TheMealDB. Sus ingredientes usan nombres
// británicos y a veces plurales («prawns», «aubergine»): estos difieren del
// nombre en inglés del diccionario.
const MEALDB_NAMES = {
  camaron: 'prawns', berenjena: 'aubergine', calabacin: 'courgette', cilantro: 'coriander',
  maiz: 'sweetcorn', champinon: 'mushrooms', fresa: 'strawberries', almendra: 'almonds',
  nuez: 'walnuts', mani: 'peanuts', garbanzo: 'chickpeas', lenteja: 'lentils', salchicha: 'sausages',
  mejillon: 'mussels', chile: 'chilli', frijol: 'beans', res: 'beef', carne_molida: 'minced beef',
  cerdo: 'pork', pimiento: 'red pepper', papa: 'potatoes', tomate: 'tomatoes', huevo: 'eggs',
  zanahoria: 'carrots', cebolla: 'onions', pimienta: 'black pepper', harina: 'plain flour',
  pasta: 'pasta', fideo: 'vermicelli', crema: 'double cream', cebollin: 'spring onions'
};
export function mealDbNameOf(id) {
  return MEALDB_NAMES[id] || byId.get(id)?.en;
}

// Grupo de Groceries (fresh / produce / dry) y emoji de lo que se escribió.
// «pechuga de pollo» y «leche de coco» se reconocen como frase entera; si
// hay varios ingredientes, en español manda el primero («arroz con leche» →
// arroz) y en inglés el último («chicken stock» ya es una frase, «garlic
// bread» → pan).
export function classifyIngredientText(text) {
  const found = findIngredients(text);
  if (!found.length) return null;
  const norm = normalizeText(text);
  const spanishHead = / (?:de|del|con|para|en|al|y) /.test(` ${norm} `);
  const hit = spanishHead ? found[0] : found[found.length - 1];
  const ing = byId.get(hit.ids[0]);
  const cat = catById.get(ing?.cat);
  if (!ing || !cat) return null;
  // Sin emoji propio: el del ingrediente del que es variante, y si no, el de la categoría.
  const emoji = ing.emoji || byId.get(ing.de)?.emoji || cat.emoji;
  return { id: ing.id, cat: cat.id, group: ing.grupo || cat.grupo, emoji };
}

// Categorías en el orden en que se muestran en Groceries (de la nevera a la
// despensa), con su nombre en español e inglés.
export function getCategories() {
  return [...catById.values()];
}

// ¿Todo lo que se reconoce en la línea es básico (sal, pimienta, aceite,
// agua)? «Sal y pimienta al gusto» no cuenta como ingrediente que falta.
export function isOnlyBasics(text) {
  const found = findIngredients(text);
  return found.length > 0 && found.every(({ ids }) => ids.some((id) => lineageOf(id).some((x) => byId.get(x)?.basico)));
}

// Ingredientes de un texto: los que nombra (own) y esos con toda su familia
// hacia arriba (family). «pechuga de pollo» → own {pechuga_pollo},
// family {pechuga_pollo, pollo}.
export function idsOf(text) {
  const own = new Set();
  const family = new Set();
  for (const { ids } of findIngredients(text)) {
    ids.forEach((id) => {
      own.add(id);
      lineageOf(id).forEach((x) => family.add(x));
    });
  }
  return { own, family };
}

// Básicos que los pasos nombran y la lista no tiene («sazona con sal y
// pimienta» sin sal ni pimienta en la lista). Solo los básicos (sal,
// pimienta, aceite, agua, hielo): en los pasos, otras palabras rara vez son
// un ingrediente («el jugo del limón», «del tamaño de una nuez», «hasta que
// quede una crema»). Cuenta la familia: «aceite de oliva» en la lista cubre
// «el aceite» de los pasos. En el orden en que aparecen, con el nombre que
// usan los pasos: [{ id, name }].
export function ingredientsOnlyInSteps(ingredientLines, stepsText, lang = null) {
  const listed = new Set();
  const listWords = new Set();
  for (const line of ingredientLines) {
    for (const { ids } of findIngredients(line, lang)) ids.forEach((id) => lineageOf(id).forEach((x) => listed.add(x)));
    normalizeText(line).split(' ').forEach((w) => listWords.add(w));
  }
  const words = normalizeText(stepsText || '').split(' ');
  const out = [];
  const seen = new Set();
  const isBasic = (id) => lineageOf(id).some((x) => byId.get(x)?.basico);
  const add = (id, name) => {
    const root = rootOf(id);
    if (seen.has(root) || listed.has(root)) return;
    seen.add(root);
    out.push({ id, name });
  };
  const found = findIngredients(stepsText || '', lang).slice();
  // «Salpimienta», «salpimentar»: sal y pimienta en una palabra.
  words.forEach((w, i) => {
    if (/^salpiment|^salpimient/.test(w)) found.push({ ids: ['sal'], start: i, len: 1, name: 'sal' }, { ids: ['pimienta'], start: i, len: 1, name: 'pimienta' });
  });
  found.sort((a, b) => a.start - b.start);
  for (const { ids, start, len, name } of found) {
    if (ids.some((id) => lineageOf(id).some((x) => listed.has(x)))) continue;
    // La misma palabra ya está en la lista: es ese ingrediente («pepper» de
    // los pasos y «green bell pepper» de la lista).
    if (words.slice(start, start + len).every((w) => listWords.has(w))) continue;
    // «Sartén sin aceite», «without oil»: no se usa.
    if (/^(?:sin|without|no)$/.test(words[start - 1] || '')) continue;
    const id = ids.find(isBasic);
    if (id && byId.has(id)) add(id, name || words.slice(start, start + len).join(' '));
  }
  return out;
}

// ----- Sugerencias al escribir (Groceries) -----
// Distancia de edición con tope: ¿se parecen «a» y «b» con, como mucho, «max»
// cambios? Para aceptar una errata pequeña («maisena» → maicena).
function closeEnough(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    if (best > max) return false;
    prev = row;
  }
  return prev[b.length] <= max;
}

// Qué tan bien encaja lo escrito con un nombre (más alto, mejor; 0, nada):
// el nombre empieza igual, una palabra empieza igual, o una errata pequeña.
function matchScore(query, name) {
  if (name === query) return 100;
  if (name.startsWith(query)) return 80 - Math.min(name.length - query.length, 30) / 2;
  if (name.split(' ').some((w) => w.startsWith(query))) return 50;
  if (query.length >= 4) {
    const max = query.length >= 8 ? 2 : 1;
    if (closeEnough(query, name.slice(0, query.length), max) || closeEnough(query, name, max)) return 30;
  }
  return 0;
}

// Ingredientes del diccionario que encajan con lo escrito, en el idioma de la
// app: «cacah» → { name: 'Cacahuate', main: 'maní' }. Busca en los nombres de
// cada país y en el otro idioma. Si lo que encaja es un nombre del idioma de
// la app, se enseña ese (cada uno lo llama como en su país); si es del otro
// idioma, el nombre principal en el de la app.
export function suggestIngredients(text, lang = 'es', limit = 6) {
  const query = normalizeText(text);
  if (query.length < 2) return [];
  const other = lang === 'es' ? 'en' : 'es';
  const results = [];
  for (const ing of byId.values()) {
    let best = null;
    const consider = (name, own, tags) => {
      const score = matchScore(query, normalizeText(name)) + (own ? 5 : 0);
      if (score > 5 && (!best || score > best.score)) best = { score, name, own, tags };
    };
    consider(ing[lang], true);
    Object.entries(ing[`${lang}_alt`] || {}).forEach(([n, tags]) => consider(n, true, tags));
    consider(ing[other], false);
    Object.keys(ing[`${other}_alt`] || {}).forEach((n) => consider(n, false));
    if (!best) continue;
    const cat = catById.get(ing.cat);
    const shown = best.own ? best.name : ing[lang];
    results.push({
      id: ing.id,
      name: shown.charAt(0).toLocaleUpperCase() + shown.slice(1),
      main: normalizeText(shown) === normalizeText(ing[lang]) ? '' : ing[lang],
      matched: best.own ? '' : best.name,
      tags: best.tags || [],
      emoji: ing.emoji || byId.get(ing.de)?.emoji || cat?.emoji || '🛒',
      score: best.score - (ing.de ? 1 : 0),
    });
  }
  // Las erratas solo si no hay nada mejor («cacah» no sugiere «cacao»).
  const good = results.some((r) => r.score >= 50);
  return results.filter((r) => !good || r.score >= 50)
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length).slice(0, limit);
}

// Variantes directas de un ingrediente («de»): frijol → negro, rojo, pinto…
export function variantsOf(id) {
  return [...byId.values()].filter((ing) => ing.de === id);
}
