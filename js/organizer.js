// Organizador de recetas: mira la receta entera. El limpiador (cleaner.js)
// arregla cada línea de ingrediente; el organizador decide antes qué es cada
// línea de la lista que llega de la web y la deja en orden:
//
//   - títulos de sección («Para la salsa:», «FOR THE DOUGH»), que agrupan
//     los ingredientes que van debajo;
//   - utensilios («Fuente de horno»), que la app enseña aparte;
//   - pasos que se colaron entre los ingredientes («Mezclar todo y hornear»),
//     que pasan a los pasos;
//   - y lo que sobra: el título de la lista («Ingredientes:»), viñetas,
//     líneas vacías, secciones sin nada debajo y líneas repetidas.
//
// No cambia el orden de los ingredientes: en una receta suele ser el de los
// pasos. No toca el texto de las líneas (eso es del limpiador) y guarda lo que
// llegó (ingredientesOriginal, pasosOriginal) para volver a organizar desde
// ahí si cambia ORGANIZER_VERSION.

import { normalizeText, splitStepsIntoLines } from './utils.js?v=109';
import { findIngredients } from './ingredients.js?v=109';
import { isUtensilLine } from './utensils.js?v=109';
import { getPreparations } from './measures.js?v=109';

// «Para decorar», «To serve», «For frying»: un uso solo, como título.
function isUseTitle(text) {
  const norm = normalizeText(text);
  return getPreparations().some((p) => p.tipo === 'uso'
    && [p.es, p.en, ...Object.keys(p.es_alt || {}), ...Object.keys(p.en_alt || {})].map(normalizeText).includes(norm));
}

export const ORGANIZER_VERSION = 2;

const STARTS_WITH_AMOUNT = /^[\d½¼¾⅓⅔⅛]/;

// Viñetas y casillas que algunas webs dejan delante: «• 2 huevos», «▢ sal».
const BULLET_RE = /^\s*(?:[•·▪◦▢☐□✓✔○●◆◇►▶*]|[-–—](?=\s))\s*/;

// El título de la lista entera, no de una sección: «Ingredientes:»,
// «Ingredientes para 4 personas», «Ingredients», «You will need:».
const LIST_TITLE_RE = /^(?:ingredientes?|ingredients?|lo que necesitas|necesitas|you(?: will|'ll) need|what you need)\b[^:]{0,30}:?$/i;

// ----- Títulos de sección -----
// «Para el relleno:», «For the sauce», «Salsa:», «PARA LA MASA», «— Relleno —»:
// sin cantidad delante, cortos, y acabados en «:», en mayúsculas, entre rayas
// o empezando por «para el…» / «for the…».
export function isSectionLine(line) {
  const text = String(line ?? '').trim();
  if (!text || STARTS_WITH_AMOUNT.test(text)) return false;
  const words = text.split(/\s+/).length;
  if (words <= 8 && /:$/.test(text)) return true;
  if (words <= 5 && /^[-–—=*_]{1,3}\s*\S.*\S\s*[-–—=*_]{1,3}$/.test(text)) return true;
  const forThe = /^(para|for)\s+(el|la|los|las|the)\s/i.test(text);
  if (words <= 3 && isUseTitle(text)) return true;
  // En mayúsculas: «PARA LA MASA», «RELLENO» (pero no «SAL», un ingrediente).
  const upper = /\p{Lu}/u.test(text) && text === text.toLocaleUpperCase() && words <= 5;
  // «Para el pollo» también: con «para el…» delante no es un ingrediente.
  return (words <= 6 && forThe) || (upper && (forThe || !findIngredients(text).length));
}

// Título y contenido en una sola línea: «Para la salsa: 2 tomates» →
// «Para la salsa:» + «2 tomates». Solo si detrás empieza una cantidad o un
// ingrediente («Sal: al gusto» no se parte).
function splitHeader(text) {
  const m = text.match(/^([^:\d]{2,40}):\s*(\S.*)$/);
  if (!m || m[1].trim().split(/\s+/).length > 5) return [text];
  const rest = m[2].trim();
  const startsLikeIngredient = STARTS_WITH_AMOUNT.test(rest) || findIngredients(rest).some((f) => f.start === 0);
  return startsLikeIngredient && !findIngredients(m[1]).length ? [`${m[1].trim()}:`, rest] : [text];
}

// ----- Pasos que se colaron -----
// Una línea sin cantidad que empieza por un verbo de cocina en imperativo o
// infinitivo y es una frase («Mezclar todo y hornear 20 minutos»), o que
// empieza por «Paso 1» / «Step 1». «Sal al gusto» o «Picada fina» no lo son.
const STEP_VERBS = new Set([
  // español: infinitivo e imperativo (tú y usted)
  'mezclar', 'mezcla', 'mezcle', 'batir', 'bate', 'bata', 'hornear', 'hornea', 'hornee', 'precalentar', 'precalienta', 'precaliente',
  'agregar', 'agrega', 'agregue', 'añadir', 'añade', 'añada', 'incorporar', 'incorpora', 'incorpore', 'cocinar', 'cocina', 'cocine',
  'cortar', 'corta', 'corte', 'picar', 'pica', 'pique', 'pelar', 'pela', 'pele', 'colocar', 'coloca', 'coloque', 'poner', 'pon', 'ponga',
  'verter', 'vierte', 'vierta', 'calentar', 'calienta', 'caliente', 'servir', 'sirve', 'sirva', 'retirar', 'retira', 'retire',
  'freír', 'freir', 'fríe', 'fria', 'fría', 'sofreír', 'sofreir', 'sofríe', 'hervir', 'hierve', 'hierva', 'dejar', 'deja', 'deje',
  'reservar', 'reserva', 'reserve', 'salpimentar', 'salpimienta', 'salpimiente', 'escurrir', 'escurre', 'escurra', 'licuar', 'licúa', 'licue',
  'triturar', 'tritura', 'triture', 'rellenar', 'rellena', 'rellene', 'untar', 'unta', 'unte', 'cubrir', 'cubre', 'cubra', 'enfriar', 'enfría', 'enfríe',
  // inglés
  'mix', 'stir', 'bake', 'preheat', 'add', 'combine', 'whisk', 'cook', 'place', 'pour', 'heat', 'bring', 'serve', 'remove',
  'season', 'transfer', 'simmer', 'boil', 'fry', 'let', 'set', 'beat', 'fold', 'cover', 'drain', 'spread', 'sprinkle', 'blend', 'cut', 'put',
]);
const STEP_PREFIX_RE = /^(?:paso|step)\s*\d+\b/i;
// Lo que suele ir detrás del verbo en un paso («Mezclar todo», «Mix the
// flour»): así «Corte de res para asar» no es un paso.
const STEP_SECOND = new Set(['el', 'la', 'los', 'las', 'lo', 'todo', 'todos', 'todas', 'un', 'una', 'en', 'a', 'al', 'con', 'bien', 'hasta', 'y',
  'the', 'all', 'everything', 'in', 'into', 'until', 'with', 'and', 'well', 'a', 'an', 'to', 'it', 'them']);

export function isStepLine(line) {
  const text = String(line ?? '').trim();
  if (!text || STARTS_WITH_AMOUNT.test(text)) return false;
  if (STEP_PREFIX_RE.test(text)) return true;
  const words = text.split(/\s+/);
  const first = words[0].toLocaleLowerCase().replace(/[^\p{L}]/gu, '');
  const second = (words[1] || '').toLocaleLowerCase().replace(/[^\p{L}]/gu, '');
  return STEP_VERBS.has(first) && words.length >= 4 && (/[.!]$/.test(text) || STEP_SECOND.has(second));
}

// ¿Es una línea de ingrediente (ni título, ni utensilio, ni paso)?
export function isIngredientLine(line) {
  return !isSectionLine(line) && !isUtensilLine(line) && !isStepLine(line);
}

// Las líneas de una lista que de verdad son ingredientes.
export function ingredientLines(lines = []) {
  return lines.filter(isIngredientLine);
}

// ----- La receta entera -----

// Organiza una lista de líneas. Devuelve { lines, steps, changes }: lines,
// los títulos, ingredientes y utensilios en su orden; steps, los pasos que
// estaban entre los ingredientes; changes, cuántas cosas se movieron o quitaron.
export function organizeLines(original = []) {
  const items = [];
  let changes = 0;
  for (const raw of original) {
    const plain = String(raw ?? '').replace(/\s+/g, ' ').trim();
    // «— Relleno —» es un título entre rayas, no una viñeta.
    const text = /[-–—=*_]$/.test(plain) ? plain : plain.replace(BULLET_RE, '').trim();
    if (text !== plain) changes++;
    if (!text || LIST_TITLE_RE.test(text)) { if (String(raw ?? '').trim()) changes++; continue; }
    const parts = splitHeader(text);
    if (parts.length > 1) changes++;
    for (const part of parts) {
      const kind = isSectionLine(part) ? 'section' : isStepLine(part) ? 'step' : 'line';
      items.push({ kind, text: part });
    }
  }

  const lines = [];
  const steps = [];
  let seen = new Set();
  items.forEach((item, i) => {
    if (item.kind === 'step') { steps.push(item.text); changes++; return; }
    if (item.kind === 'section') {
      // Una sección sin nada debajo (otra sección o el final) no se enseña.
      const next = items.slice(i + 1).find((x) => x.kind !== 'step');
      if (!next || next.kind === 'section') { changes++; return; }
      seen = new Set();
      lines.push(item.text);
      return;
    }
    // La misma línea dos veces en la misma sección: una basta.
    const key = normalizeText(item.text);
    if (seen.has(key)) { changes++; return; }
    seen.add(key);
    lines.push(item.text);
  });
  return { lines, steps, changes };
}

// La receta organizada: ingredientesOrganizados (lo que el limpiador va a
// limpiar), los pasos con los que se colaron al final, y lo original guardado.
export function organizeRecipe(rec) {
  if (!rec) return rec;
  const original = rec.ingredientesOriginal || rec.ingredientes || [];
  const pasosOriginal = rec.pasosOriginal ?? rec.pasos ?? '';
  const { lines, steps, changes } = organizeLines(original);
  const out = {
    ...rec,
    ingredientesOriginal: original,
    ingredientesOrganizados: lines,
    organizacion: { version: ORGANIZER_VERSION, cambios: changes },
  };
  if (steps.length) {
    out.pasosOriginal = pasosOriginal;
    out.pasos = [...splitStepsIntoLines(pasosOriginal), ...steps].join('\n');
  } else if (rec.pasosOriginal !== undefined) {
    out.pasos = pasosOriginal;
  }
  return out;
}
