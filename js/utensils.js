// Diccionario de utensilios (data/utensilios.json): sartén, horno,
// licuadora… Va aparte del de ingredientes porque un utensilio nunca debe
// salir en Groceries ni en «te falta».
//
// Sirve para dos cosas:
// - una línea de ingredientes que solo nombra utensilios («Cuchara de
//   madera», «Fuente de horno») no cuenta como ingrediente;
// - cada receta muestra los utensilios que necesita, sacados de esas líneas
//   y de los pasos («precalienta el horno», «en una sartén»).
//
// Se carga igual que el de ingredientes: sin top-level await (ver
// ingredients.js), y main.js espera a utensilsReady antes de pintar.

import { normalizeText } from './utils.js?v=281';
import { keysOfWord, findIngredients, ingredientsReady } from './ingredients.js?v=281';

const DATA_URL = new URL('../data/utensilios.json?v=281', import.meta.url);

const byId = new Map();
const order = new Map(); // id → posición en el diccionario, para ordenar
const phraseIndex = new Map(); // nombre normalizado → id
let maxPhraseWords = 1;

function buildIndex(data) {
  (data.utensilios || []).forEach((u, i) => {
    byId.set(u.id, u);
    order.set(u.id, i);
    for (const lang of ['es', 'en']) {
      [u[lang], ...Object.keys(u[`${lang}_alt`] || {})].forEach((name) => {
        const key = normalizeText(name);
        if (!key || phraseIndex.has(key)) return;
        phraseIndex.set(key, u.id);
        maxPhraseWords = Math.max(maxPhraseWords, key.split(' ').length);
      });
    }
  });
}

export const utensilsReady = fetch(DATA_URL)
  .then((res) => (res.ok ? res.json() : null))
  .then((data) => {
    if (data) buildIndex(data);
  })
  .catch(() => {
    console.warn('Foodie: no se pudo cargar el diccionario de utensilios');
  })
  .finally(() => findCache.clear());

// Id de una frase, probando el plural de cada palabra: «tijeras», «moldes»,
// «sartenes», «ollas». En frases de hasta 3 palabras se prueban todas las
// combinaciones, como en ingredients.js.
function lookupPhrase(words) {
  if (words.length > 3) return phraseIndex.get(words.join(' '));
  let keys = [''];
  for (const w of words) keys = keys.flatMap((k) => keysOfWord(w).map((v) => (k ? `${k} ${v}` : v)));
  for (const k of keys) {
    const id = phraseIndex.get(k);
    if (id) return id;
  }
  return undefined;
}

// Utensilios que nombra un texto, en orden y sin repetir. Las palabras que
// forman parte de un ingrediente no cuentan: «pan de molde» no es un molde,
// «baking powder» no es hornear.
const findCache = new Map();
export function findUtensils(text) {
  const norm = normalizeText(text);
  let found = findCache.get(norm);
  if (found) return found;
  found = [];
  const words = norm ? norm.split(' ') : [];
  const taken = new Array(words.length).fill(false);
  ingredientsOutsideUtensils(text, words).forEach(({ start, len }) => {
    for (let k = start; k < start + (len || 1); k++) taken[k] = true;
  });
  let i = 0;
  while (i < words.length) {
    if (taken[i]) { i++; continue; }
    let len = Math.min(maxPhraseWords, words.length - i);
    let id;
    for (; len >= 1; len--) {
      if (taken.slice(i, i + len).some(Boolean)) continue;
      id = lookupPhrase(words.slice(i, i + len));
      if (id) break;
    }
    if (id && !found.includes(id)) found.push(id);
    i += len || 1;
  }
  if (findCache.size > 3000) findCache.clear();
  findCache.set(norm, found);
  return found;
}

// Ingredientes de un texto que no están dentro de un utensilio más largo:
// en «palillos de dientes», «palillo» (la cúrcuma en Perú) no cuenta.
function ingredientsOutsideUtensils(text, words = normalizeText(text).split(' ')) {
  return findIngredients(text).filter(({ start, len }) => {
    const end = start + (len || 1);
    for (let i = Math.max(0, end - maxPhraseWords); i <= start; i++) {
      for (let n = Math.min(maxPhraseWords, words.length - i); i + n >= end && n > (len || 1); n--) {
        if (lookupPhrase(words.slice(i, i + n))) return false;
      }
    }
    return true;
  });
}

// ¿La línea de ingredientes solo nombra utensilios? «Cuchara de madera» sí;
// «1 taza de leche» o «Para el relleno» no.
export function isUtensilLine(line) {
  return findUtensils(line).length > 0 && ingredientsOutsideUtensils(line).length === 0;
}

// Utensilios que necesita una receta: los de sus líneas de utensilios y los
// que nombran los pasos, en el orden del diccionario.
// Devuelve [{ id, emoji, name }] con el nombre en el idioma pedido.
export function utensilsOfRecipe(rec, lang = 'es') {
  const ids = new Set();
  (rec?.ingredientes || []).forEach((l) => {
    if (isUtensilLine(l)) findUtensils(l).forEach((id) => ids.add(id));
  });
  findUtensils(rec?.pasos || '').forEach((id) => ids.add(id));
  return [...ids]
    .sort((a, b) => order.get(a) - order.get(b))
    .map((id) => {
      const u = byId.get(id);
      return { id, emoji: u.emoji || '🍴', name: lang === 'en' ? u.en : u.es };
    });
}

// Hasta que el diccionario de ingredientes esté listo, findIngredients no
// reconoce nada: lo calculado antes de tiempo se olvida.
ingredientsReady.then(() => findCache.clear());
