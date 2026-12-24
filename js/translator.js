// Traductor de recetas: solo cuando la receta está en otro idioma que la app.
// No limpia ni organiza: parte de lo que entendió el limpiador (analyzeLine,
// en cleaner.js) y lo escribe en el otro idioma con la gramática
// (grammar.js). Si no entendió la línea entera, no la traduce: traducir solo
// una parte cambiaría el significado («Fish Sauce» no es «pescado»).
//
// - Inglés → español: «1 cup chopped onion» → «1 taza de cebolla picada».
//   Si no se entiende entera, solo la medida («1 cucharada de orange blossom
//   water»).
// - Español → inglés: igual; si no se entiende entera, se queda en español,
//   limpia, sin mezclar idiomas.
// - Títulos de sección: «For the filling:» → «Para el relleno:».
// - Los pasos no se traducen: son texto libre.

import { normalizeText } from './utils.js?v=193';
import { findIngredients, getIngredient } from './ingredients.js?v=193';
import { isUtensilLine } from './utensils.js?v=193';
import { isSectionLine } from './organizer.js?v=193';
import { getSections } from './measures.js?v=193';
import { analyzeLine, cleanLine, getPrepIndex } from './cleaner.js?v=193';
import { capitalize, isFeminine, foundPlural, pluralName, writeIngredient, writeJuice } from './grammar.js?v=193';

// 2: las medidas se traducen tal cual; las cambia el conversor.
export const TRANSLATOR_VERSION = 2;

// ----- Títulos de sección -----
// Qué títulos son lo decide el organizador; aquí solo se traducen: «For the filling:» → «Para el relleno:», «FOR THE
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

// Una línea traducida: { text, kind, ids, confidence }, como cleanLine.
const lineCache = new Map();

export function translateLine(line, from, to) {
  const raw = String(line ?? '').replace(/\s+/g, ' ').trim();
  const key = `${from}>${to}|${raw}`;
  let result = lineCache.get(key);
  if (!result) {
    result = translateLineUncached(raw, from, to);
    if (lineCache.size > 5000) lineCache.clear();
    lineCache.set(key, result);
  }
  return result;
}

function translateLineUncached(raw, from, to) {
  if (!raw) return { text: raw, kind: 'other', ids: [], confidence: 0 };
  if (isSectionLine(raw)) return { text: translateSection(raw, from, to), kind: 'section', ids: [], confidence: 1 };
  if (isUtensilLine(raw)) return { text: raw, kind: 'utensil', ids: [], confidence: 1 };
  const u = analyzeLine(raw, from, { translating: true });
  if (u.done) return u.done;
  if (u.juice) return writeJuice(u.juice.kind, u.juice.n, u.juice.fruit, to);
  const { a } = u;
  // Una línea en español que no se entiende entera se queda en español,
  // limpia como con la app en español (sin pasar la cantidad del paréntesis
  // delante).
  if (from === 'es' && (!a.ids.length || a.confidence < 1 || !a.joined)) return { ...cleanLine(raw, 'es'), confidence: a.confidence };
  // Las medidas se traducen tal cual («1 lb» → «1 libra»): cambiarlas es
  // cosa del conversor, según el ajuste de medidas.
  return writeIngredient(a, to);
}
