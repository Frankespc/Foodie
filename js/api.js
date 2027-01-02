import { t } from './i18n.js?v=281';
import { state } from './state.js?v=281';
import { showToast, normalizeText } from './utils.js?v=281';
import { buildWebPlan, countPlanIngredients, tokenize, wordForms } from './search.js?v=281';
import { searchWikilibros } from './wikilibros.js?v=281';
import { prepareRecipe } from './pipeline.js?v=281';
import { headingKind, ING_HEADING_RE, STEP_HEADING_RE, SKIP_HEADING_RE, parseRecipeText, visibleTextOf, cleanStepLine, isJunkLine } from './recipe-text.js?v=281';
import { ingredientsReady } from './ingredients.js?v=281';
import { utensilsReady } from './utensils.js?v=281';
import { measuresReady } from './measures.js?v=281';

// Las recetas de fuera pasan por el organizador, el limpiador y el traductor
// (pipeline.js), con los tres diccionarios ya cargados.
const dictionariesReady = Promise.all([ingredientsReady, utensilsReady, measuresReady]);
const cleanAll = async (recipes) => {
  await dictionariesReady;
  return recipes.map((r) => prepareRecipe(r, state.currentLang, state.units));
};

export function mapMealDbToRecipe(meal) {
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const ing = (meal[`strIngredient${i}`] || '').trim();
    const meas = (meal[`strMeasure${i}`] || '').trim();
    if (ing) {
      ingredients.push(meas ? `${meas} ${ing}` : ing);
    }
  }
  const catRaw = (meal.strCategory || '').toLowerCase();
  let categoria = 'Plato fuerte';
  if (catRaw.includes('dessert')) categoria = 'Postre';
  else if (catRaw.includes('drink') || catRaw.includes('beverage')) categoria = 'Bebida';
  else if (catRaw.includes('side')) categoria = 'Guarnición';
  else if (catRaw.includes('starter')) categoria = 'Entrada';
  else if (catRaw.includes('vegan') || catRaw.includes('vegetarian')) {
    categoria = 'Ensalada';
  }

  return {
    id: `web-${meal.idMeal}`,
    isWeb: true,
    idioma: 'en',
    nombre: meal.strMeal,
    categoria,
    imagen: meal.strMealThumb || '',
    intro: '',
    ingredientes: ingredients,
    pasos: meal.strInstructions || '',
    notas: meal.strSource ? `Fuente: ${meal.strSource}` : ''
  };
}

// Caché en memoria (por sesión) de búsquedas: guarda la promesa para que
// varias llamadas simultáneas con el mismo término compartan las peticiones.
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const searchCache = new Map();

export function searchWebRecipes(query) {
  const raw = (query || '').trim();
  if (!raw) return Promise.resolve([]);

  const key = normalizeText(raw);
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.time < SEARCH_CACHE_TTL_MS) return cached.promise;

  const promise = fetchWebRecipes(raw).then(cleanAll).then((results) => {
    // No guardar búsquedas vacías (puede haber sido un fallo de red).
    if (results.length === 0) searchCache.delete(key);
    return results;
  });
  searchCache.set(key, { time: Date.now(), promise });
  return promise;
}

const MEALDB = 'https://www.themealdb.com/api/json/v1/1';
const WEB_TARGET_RESULTS = 8;
const WEB_MAX_RESULTS = 12;
// Con las dos fuentes juntas se muestran algunas más.
const COMBINED_MAX_RESULTS = 16;
const WEB_MAX_LOOKUPS = 8;

const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const searchByName = (phrase) => getJson(`${MEALDB}/search.php?s=${encodeURIComponent(phrase)}`).then((d) => d?.meals || []);
const filterIds = (type, value) => getJson(`${MEALDB}/filter.php?${type}=${encodeURIComponent(value.replace(/ /g, '_'))}`)
  .then((d) => (d?.meals || []).map((m) => m.idMeal));
const lookupMeal = (id) => getJson(`${MEALDB}/lookup.php?i=${id}`).then((d) => d?.meals?.[0] || null);

// Búsqueda en cascada en TheMealDB (en inglés). Cada nivel solo añade lo que
// los anteriores no encontraron, y el orden final respeta el nivel:
//   0. Recetas que cumplen todo a la vez: todos los ingredientes y, si se
//      pidió, la categoría (postre…) o la cocina (mexicana…).
//   1. Por nombre: «sopa de pollo» → «chicken soup», o el texto tal cual si
//      tenía palabras sin traducir.
//   2. Parciales: recetas que cumplen parte de lo pedido (más coincidencias
//      primero) y, al final, búsquedas generales como solo «soup».
// Dentro de cada nivel, primero las que llevan más ingredientes buscados.
//
// A la vez se busca en Wikilibros (recetas escritas en español). Sus
// resultados se ordenan según cuántas palabras de la búsqueda lleva el
// nombre: con todas van antes que las de TheMealDB por nombre; con alguna,
// entre esas y las parciales; sin ninguna, al final.
async function fetchWebRecipes(raw) {
  const [mealDb, wiki] = await Promise.all([fetchMealDbRecipes(raw), searchWikilibros(raw)]);
  const words = tokenize(raw);
  const wikiTier = (recipe) => {
    const name = ` ${normalizeText(recipe.nombre)} `;
    const hits = words.filter((w) => wordForms(w).some((f) => name.includes(` ${f}`))).length;
    if (words.length && hits === words.length) return 0.5;
    return hits ? 1.5 : 2.5;
  };
  return [
    ...mealDb.map((x) => ({ ...x, source: 0 })),
    ...wiki.map((recipe, order) => ({ recipe, tier: wikiTier(recipe), hits: 0, order, source: 1 }))
  ]
    .sort((a, b) => a.tier - b.tier || b.hits - a.hits || a.source - b.source || a.order - b.order)
    .slice(0, COMBINED_MAX_RESULTS)
    .map((x) => x.recipe);
}

// Devuelve { recipe, tier, hits, order } para mezclarlas con las de Wikilibros.
async function fetchMealDbRecipes(raw) {
  const plan = buildWebPlan(raw);
  const found = new Map(); // idMeal → { recipe, tier, order }
  const add = (meal, tier) => {
    if (!meal || found.has(meal.idMeal)) return;
    found.set(meal.idMeal, { recipe: mapMealDbToRecipe(meal), tier, order: found.size });
  };
  let lookups = 0;
  const lookupAll = async (ids, tier) => {
    const pending = ids.filter((id) => !found.has(id)).slice(0, Math.max(0, WEB_MAX_LOOKUPS - lookups));
    lookups += pending.length;
    (await Promise.all(pending.map(lookupMeal))).forEach((m) => add(m, tier));
  };

  try {
    const filters = [
      ...plan.ingredients.map((v) => ['i', v]),
      ...(plan.category ? [['c', plan.category]] : []),
      ...(plan.area ? [['a', plan.area]] : [])
    ];
    // Las listas de filtros y la primera búsqueda por nombre van en paralelo.
    const [lists, firstByName] = await Promise.all([
      Promise.all(filters.map(([type, value]) => filterIds(type, value))),
      plan.namePhrases.length ? searchByName(plan.namePhrases[0]) : Promise.resolve([])
    ]);

    // Nivel 0: intersección de todos los filtros.
    const counts = new Map();
    lists.forEach((ids) => new Set(ids).forEach((id) => counts.set(id, (counts.get(id) || 0) + 1)));
    if (lists.length >= 2) {
      const all = [...counts].filter(([, n]) => n === lists.length).map(([id]) => id);
      await lookupAll(all, 0);
    }

    // Nivel 1: por nombre, frases concretas.
    firstByName.slice(0, WEB_MAX_RESULTS).forEach((m) => add(m, 1));
    for (const phrase of plan.namePhrases.slice(1)) {
      if (found.size >= WEB_TARGET_RESULTS) break;
      (await searchByName(phrase)).slice(0, WEB_MAX_RESULTS).forEach((m) => add(m, 1));
    }

    // Nivel 2: parciales (o el único filtro, si solo había uno)…
    if (found.size < WEB_TARGET_RESULTS && counts.size) {
      const ranked = [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => id);
      await lookupAll(ranked, 2);
    }
    // …y, si aún faltan, búsquedas generales ("soup").
    for (const phrase of plan.generalPhrases) {
      if (found.size >= WEB_TARGET_RESULTS) break;
      (await searchByName(phrase)).slice(0, WEB_MAX_RESULTS).forEach((m) => add(m, 2));
    }

    // Se cuenta una vez por receta, no en cada comparación del orden.
    return [...found.values()]
      .map((x) => ({ ...x, hits: countPlanIngredients(plan, x.recipe) }))
      .sort((a, b) => a.tier - b.tier || b.hits - a.hits || a.order - b.order)
      .slice(0, WEB_MAX_RESULTS);
  } catch {
    return [];
  }
}


// ----- Importar desde un enlace (datos schema.org/Recipe del blog) -----
//
// 1. Se descarga la página a través de varios intermediarios (proxies) a la
//    vez: el navegador no deja leer otras webs directamente y los gratuitos
//    se caen a menudo. Gana el primero que trae una receta.
// 2. Se busca la receta en los datos JSON-LD de la página (lo más común) o,
//    si no hay, en las etiquetas microdata (itemprop) de webs más antiguas.
// 3. Se normaliza todo (textos, listas, tiempos, foto) y se rellena el
//    formulario para revisarlo antes de guardar.

// jina responde en 1–3 s: a los 8 s, mejor avisar que seguir esperando.
const EXTRACT_TIMEOUT_MS = 8000;

// Intermediario propio (Cloudflare Worker, ver worker/README.md). Vacío =
// solo los públicos.
const RECIPE_PROXY_URL = 'https://foodie-app.foodie-recipe.workers.dev/';
// Con el propio, los públicos esperan un poco: solo entran si el propio no
// trae la receta enseguida (así se gastan menos sus cupos y la dirección
// de la receta se comparte con menos servicios).
const PUBLIC_PROXY_DELAY_MS = RECIPE_PROXY_URL ? 1500 : 0;

const PAGE_PROXIES = [
  // solo=receta: el Worker devuelve solo los datos de la receta si la página
  // los trae (unos KB); si no, la página entera.
  ...(RECIPE_PROXY_URL ? [(url) => ({ url: `${RECIPE_PROXY_URL}?url=${encodeURIComponent(url)}&solo=receta` })] : []),
  (url) => ({ url: `https://cors.eu.org/${url}`, delay: PUBLIC_PROXY_DELAY_MS }),
  (url) => ({ url: `https://r.jina.ai/${url}`, headers: { 'X-Return-Format': 'html' }, delay: PUBLIC_PROXY_DELAY_MS })
  // allorigins se quitó (dic. 2026): respondía 500/502 o no respondía.
];

// Texto limpio: sin etiquetas HTML y con las entidades (&amp;, &#39;...)
// resueltas. Algunas páginas las codifican dos veces ("&amp;#39;").
function cleanText(value) {
  let text = String(value ?? '');
  for (let i = 0; i < 2 && /[<&]/.test(text); i++) {
    text = new DOMParser().parseFromString(text, 'text/html').body.textContent || '';
  }
  return text.replace(/\s+/g, ' ').trim();
}

// Texto con varias líneas (HTML o saltos de línea) → una línea por elemento.
function splitLines(value) {
  return String(value ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|li|div|h[1-6])>/gi, '\n')
    .split(/\r?\n+/)
    .map(cleanText)
    .filter(Boolean);
}

function toList(value) {
  if (value === undefined || value === null || value === '') return [];
  return Array.isArray(value) ? value : [value];
}

// "PT1H20M" -> "1 h 20 min"; "PT15M" -> "15 min".
function formatIsoDuration(value) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?)?$/i.exec(String(value || '').trim());
  if (!m) return '';
  const total = (Number(m[1]) || 0) * 1440 + Math.round((Number(m[2]) || 0) * 60 + (Number(m[3]) || 0));
  if (!total) return '';
  const h = Math.floor(total / 60);
  const min = total % 60;
  if (!h) return `${min} min`;
  return min ? `${h} h ${min} min` : `${h} h`;
}

// Tiempos en formato ISO o, si la página lo escribe a mano ("30 minutos"),
// tal cual.
function formatDuration(value) {
  const raw = toList(value)[0];
  const iso = formatIsoDuration(raw);
  if (iso || /^P/i.test(String(raw ?? '').trim())) return iso;
  return cleanText(raw);
}

// ----- JSON-LD -----

const LD_TYPE_PREFIX = /^(?:https?:\/\/schema\.org\/|schema:)/i;

function hasLdType(node, type) {
  return toList(node?.['@type']).some((t) => String(t).replace(LD_TYPE_PREFIX, '').toLowerCase() === type);
}

// Muchas webs publican JSON con saltos de línea sin escapar, comas sobrantes
// o envuelto en comentarios: se intenta tal cual y, si falla, reparado.
function parseJsonLd(text) {
  const raw = String(text || '')
    .replace(/^\s*(?:<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)/, '')
    .replace(/(?:-->|\/\/\s*\]\]>|\]\]>)\s*$/, '')
    .trim();
  try {
    return JSON.parse(raw);
  } catch {
    try {
      return JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ').replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
}

// Todos los objetos del JSON-LD, estén donde estén (@graph, mainEntity,
// listas…), para encontrar la receta y resolver referencias {"@id": …}.
function collectLdNodes(value, out, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 12) return;
  if (Array.isArray(value)) {
    value.forEach((v) => collectLdNodes(v, out, depth + 1));
    return;
  }
  out.push(value);
  Object.values(value).forEach((v) => collectLdNodes(v, out, depth + 1));
}

function jsonLdRecipe(doc) {
  const nodes = [];
  doc.querySelectorAll('script[type="application/ld+json" i]').forEach((script) => {
    collectLdNodes(parseJsonLd(script.textContent), nodes);
  });
  const ids = new Map();
  nodes.forEach((n) => {
    if (typeof n['@id'] === 'string' && Object.keys(n).length > 1 && !ids.has(n['@id'])) ids.set(n['@id'], n);
  });
  // Si hay varias recetas (relacionadas, resúmenes…), la más completa.
  const recipes = nodes.filter((n) => hasLdType(n, 'recipe'));
  if (!recipes.length) return null;
  const size = (r) => toList(r.recipeIngredient || r.ingredients).length;
  const recipe = recipes.reduce((a, b) => (size(b) > size(a) ? b : a));
  return { recipe, ids };
}

// {"@id": "#foto"} → el objeto al que apunta.
function deref(value, ids) {
  if (value && typeof value === 'object' && !Array.isArray(value)
    && typeof value['@id'] === 'string' && Object.keys(value).length === 1) {
    return ids.get(value['@id']) || value;
  }
  return value;
}

// ----- Microdata (itemprop), webs más antiguas -----

function microdataRecipe(doc) {
  const root = doc.querySelector('[itemtype*="schema.org/Recipe" i]');
  if (!root) return null;
  // Solo propiedades de la receta, no de otros elementos dentro (autor, opiniones…).
  const own = (el) => {
    const scope = el.hasAttribute('itemscope') ? el.parentElement?.closest('[itemscope]') : el.closest('[itemscope]');
    return scope === root;
  };
  const props = (...names) => [...root.querySelectorAll(names.map((n) => `[itemprop~="${n}"]`).join(','))].filter(own);
  const valueOf = (el) => el.getAttribute('content') ?? el.getAttribute('datetime') ?? el.textContent;
  const first = (...names) => {
    const el = props(...names)[0];
    return el ? valueOf(el) : '';
  };
  const steps = props('recipeInstructions').flatMap((el) => {
    if (el.hasAttribute('itemscope')) {
      const text = el.querySelector('[itemprop~="text"]');
      return [text ? text.innerHTML : el.innerHTML];
    }
    const items = el.querySelectorAll('li');
    return items.length ? [...items].map((li) => li.innerHTML) : [el.innerHTML];
  });
  const img = props('image')[0];
  return {
    recipe: {
      name: first('name'),
      description: first('description'),
      recipeYield: first('recipeYield', 'yield'),
      prepTime: first('prepTime'),
      cookTime: first('cookTime'),
      totalTime: first('totalTime'),
      recipeCategory: first('recipeCategory'),
      keywords: first('keywords'),
      recipeIngredient: props('recipeIngredient', 'ingredients').map(valueOf),
      recipeInstructions: steps,
      image: img ? (img.getAttribute('content') || img.getAttribute('src') || img.getAttribute('href') || '') : ''
    },
    ids: new Map()
  };
}

// ----- Plan B 1: secciones visibles ("Ingredientes", "Preparación"…) -----
// Para webs cuyos datos estructurados no traen los pasos o vienen mal.

// Los títulos de sección se reconocen igual en todos los lectores: ver
// recipe-text.js (ING_HEADING_RE, STEP_HEADING_RE, SKIP_HEADING_RE).

function headingLevel(el) {
  const m = /^H([1-6])$/.exec(el.tagName);
  if (m) return Number(m[1]);
  // <p><strong>Ingredientes</strong></p>: título escrito en negrita
  const text = el.textContent.trim();
  if (!text || text.length > 60) return 0;
  if (el.tagName === 'STRONG' || el.tagName === 'B') return 7;
  if (el.tagName === 'P') {
    const bold = el.querySelector('strong, b');
    if (bold && bold.textContent.trim() === text) return 7;
  }
  return 0;
}

// Lista que sigue a un título hasta el siguiente título de su nivel o mayor:
// los <li> si los hay; si no, los párrafos.
function sectionItems(all, start, level) {
  const lis = [];
  const ps = [];
  const head = all[start];
  for (let i = start + 1; i < all.length && i < start + 600; i++) {
    const el = all[i];
    if (head.contains(el)) continue;
    const lv = headingLevel(el);
    // Termina en un título de su nivel o mayor, o en otro título en negrita
    // que abre otra sección (p. ej. "Preparación" tras "Ingredientes").
    if (lv && lv < 7 && lv <= level) break;
    if (lv === 7) {
      const t = normalizeText(el.textContent);
      if (ING_HEADING_RE.test(t) || STEP_HEADING_RE.test(t)) break;
    }
    if (el.closest('nav, aside, footer, figure, form, script, style')) continue;
    if (el.tagName === 'LI' && !el.querySelector('li')) lis.push(el.innerHTML);
    else if (el.tagName === 'P' && !el.closest('li')) ps.push(el.innerHTML);
  }
  return (lis.length ? lis : ps).flatMap(splitLines).filter((x) => x.length <= 600).slice(0, 80);
}

function htmlSections(doc) {
  const all = [...(doc.body?.querySelectorAll('*') || [])];
  let ingredients = [];
  let steps = [];
  // Primero los títulos que son solo eso («ELABORACIÓN:», «Ingredientes»);
  // si no hay, los que lo dicen en una frase. Así un pie de foto («…para la
  // preparación del cebiche») no se toma por el título de los pasos.
  for (const strict of [true, false]) {
    all.forEach((el, i) => {
      const level = headingLevel(el);
      // (El título de la página no es una sección: «…, paso a paso».)
      if (!level || el.tagName === 'H1' || el.closest('nav, aside, footer')) return;
      const text = normalizeText(el.textContent);
      if (!text || SKIP_HEADING_RE.test(text)) return;
      const kind = strict ? headingKind(el.textContent, { strict: true }) : null;
      if (!ingredients.length && (strict ? kind === 'ing' : ING_HEADING_RE.test(text))) ingredients = sectionItems(all, i, level);
      else if (!steps.length && (strict ? kind === 'steps' : STEP_HEADING_RE.test(text) && text.length <= 80)) steps = sectionItems(all, i, level);
    });
  }
  return { ingredients, steps };
}

// ----- Plan B 2: datos internos de la página -----
// Algunas webs (p. ej. Kiwilimón) crean la receta con JavaScript a partir de
// un bloque de datos: listas "ingredients" y "steps" de objetos con "text".

// Lista JSON que empieza en `start` ("["), respetando textos y escapes.
function jsonArrayAt(text, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length && i < start + 200000; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '[') depth++;
    else if (c === ']' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function embeddedTexts(html, key) {
  const re = new RegExp(`"${key}"\\s*:\\s*\\[\\s*\\{`, 'g');
  let m;
  while ((m = re.exec(html))) {
    const list = jsonArrayAt(html, html.indexOf('[', m.index));
    const texts = Array.isArray(list)
      ? list.map((x) => (x && typeof x.text === 'string' ? cleanText(x.text) : '')).filter(Boolean)
      : [];
    if (texts.length) return texts;
  }
  return [];
}

function embeddedData(html) {
  const ingredients = embeddedTexts(html, 'ingredients');
  return { ingredients, steps: ingredients.length ? embeddedTexts(html, 'steps') : [] };
}

// La lista con más elementos (con desempate a favor de la primera).
function longest(...lists) {
  return lists.reduce((a, b) => (b.length > a.length ? b : a), []);
}

// ----- Normalización -----

// Ancho declarado de una foto del blog (ImageObject.width puede ser número,
// texto o { value }); 0 si no lo dice.
// Si no lo dice, se deduce de la dirección, donde muchas webs lo ponen:
// "-500x375.jpg", "/1200x630cq80/", "w_6976", "?w=800", "_1600w_", "/1200_900.jpeg".
const URL_WIDTH_RES = [
  /(?:^|[^\d])(\d{3,5})x\d{1,5}(?!\d)/,
  /\bw_(\d{2,5})\b/,
  /[?&](?:w|width|resize)=(\d{2,5})/,
  /_(\d{3,5})w[_.]/,
  /\/(\d{3,4})_\d{3,4}\.(?:jpe?g|png|webp)/i
];

function imageUrlOf(image) {
  return typeof image === 'string' ? image : String(image?.url || image?.contentUrl || '');
}

function imageWidth(image) {
  const w = image && typeof image === 'object' ? image.width : null;
  const declared = parseInt(w && typeof w === 'object' ? w.value : w, 10);
  if (declared) return declared;
  const url = imageUrlOf(image);
  for (const re of URL_WIDTH_RES) {
    const m = re.exec(url);
    if (m) return Number(m[1]);
  }
  return 0;
}

// WordPress: "foto-500x375.jpg" es una copia reducida de "foto.jpg".
const WP_SIZE_SUFFIX_RE = /-\d+x\d+(?=\.\w+(?:[?#].*)?$)/;

// Muchos blogs dan varias versiones de la foto (cuadrada, 4:3, 16:9 o
// tamaños distintos). Se elige la más pequeña que ya se ve nítida a
// pantalla completa en el iPhone (≥ 1200 px); si ninguna llega, la más
// grande; si no indican tamaños, la primera. Así no se baja una foto de
// 7000 px (varios MB) cuando basta una de 1200.
const IMAGE_TARGET_WIDTH = 1200;

// Devuelve { url, width } (width 0 si no se sabe).
const NO_IMAGE = { url: '', width: 0 };

function pickImage(image, pageUrl, ids = new Map()) {
  const list = toList(deref(image, ids)).map((x) => deref(x, ids)).filter(Boolean);
  if (!list.length) return NO_IMAGE;
  const bigEnough = list.filter((x) => imageWidth(x) >= IMAGE_TARGET_WIDTH);
  // La original de WordPress (sin medidas) gana a sus copias reducidas.
  const reduced = new Set(list.map(imageUrlOf).filter((u) => WP_SIZE_SUFFIX_RE.test(u)).map((u) => u.replace(WP_SIZE_SUFFIX_RE, '')));
  const original = list.find((x) => !imageWidth(x) && reduced.has(imageUrlOf(x)));
  const best = bigEnough.length
    ? bigEnough.reduce((a, b) => (imageWidth(b) < imageWidth(a) ? b : a))
    : original || list.reduce((a, b) => (imageWidth(b) > imageWidth(a) ? b : a), list[0]);
  const raw = typeof best === 'string' ? best : (best.url || best.contentUrl || '');
  if (Array.isArray(raw)) return pickImage(raw, pageUrl, ids);
  try {
    const abs = new URL(String(raw).trim(), pageUrl);
    if (!/^https?:$/.test(abs.protocol)) return NO_IMAGE;
    // La original de WordPress no dice su tamaño, pero es la más grande.
    return { url: abs.href, width: best === original ? IMAGE_TARGET_WIDTH : imageWidth(best) };
  } catch {
    return NO_IMAGE;
  }
}

// Ingredientes: lista de textos, un texto con varias líneas u objetos.
// Algunas webs dejan restos de su plantilla: "null Canela en polvo".
function ingredientLines(value) {
  return toList(value).flatMap((item) => (
    item && typeof item === 'object' ? [cleanText(item.text || item.name || '')] : splitLines(item)
  )).map((line) => line.replace(/^(?:null|undefined)\s+/i, '')).filter(Boolean);
}

// Líneas que no son pasos: notas del editor o la lista de etiquetas de la
// página ("arroz, cebolla, coco") que a veces queda al final.
// (Se compara ya normalizado: "Editor’s note" queda "editor s note".)
const NOT_A_STEP_RE = /^(?:editor ?s note|nota del editor|nota de la redaccion)\b/;

function cleanSteps(steps, recipe) {
  const junk = new Set(toList(recipe.keywords).concat(toList(recipe.recipeIngredient))
    .map((k) => normalizeText(typeof k === 'string' ? k : '')).filter(Boolean));
  return steps.filter((s) => {
    const n = normalizeText(s);
    return n && !junk.has(n) && !NOT_A_STEP_RE.test(n);
  });
}

// Los pasos pueden venir como texto (con HTML o saltos de línea), lista,
// pasos (HowToStep) o secciones (HowToSection) con sus pasos dentro.
function flattenInstructions(inst, ids, depth = 0) {
  inst = deref(inst, ids);
  if (!inst || depth > 8) return [];
  if (typeof inst === 'string') return splitLines(inst);
  if (Array.isArray(inst)) return inst.flatMap((x) => flattenInstructions(x, ids, depth + 1));
  if (typeof inst !== 'object') return splitLines(String(inst));
  if (inst.itemListElement) return flattenInstructions(inst.itemListElement, ids, depth + 1);
  return toList(inst.text || inst.name || inst.description || '').flatMap((t) => splitLines(t));
}

// Raciones: si hay varias formas ("4" y "4 porciones"), la más descriptiva.
function pickYield(value) {
  const list = toList(value).map(cleanText).filter(Boolean);
  return list.find((y) => /\D/.test(y)) || list[0] || '';
}

// Categoría a partir de lo que indica el blog (recipeCategory) y el nombre.
function guessCategory(recipeObj) {
  const text = normalizeText(toList(recipeObj.recipeCategory).concat(recipeObj.name || '')
    .map((x) => (typeof x === 'object' ? x?.name || '' : x)).join(' '));
  if (/(postre|dessert|pastel|tarta|cake|galleta|cookie|helado|brownie|flan|pie\b)/.test(text)) return 'Postre';
  if (/\b(?:bebidas?|drinks?|beverages?|smoothies?|licuados?|batidos?|aguas? frescas?|atole|champurrado|horchata|limonada|lemonade|milkshakes?)\b/.test(text)) return 'Bebida';
  if (/(ensalada|salad)/.test(text)) return 'Ensalada';
  if (/\b(?:sopas?|caldos?|pozole|menudo|consome|soups?|broths?|chowder)\b/.test(text)) return 'Sopa';
  if (/\b(?:tacos?|quesadillas?|tortas?|tamales?|sopes|burritos?|tostadas?|sandwich(?:es)?|sandwiches|burgers?|hamburguesas?|street food)\b/.test(text)) return 'Antojito';
  if (/\b(?:entradas?|botanas?|aperitivos?|appetizers?|starters?|dips?)\b/.test(text)) return 'Entrada';
  if (/\b(?:guarnicion(?:es)?|acompanamientos?|side dish(?:es)?|sides?)\b/.test(text)) return 'Guarnición';
  if (/\b(?:pan|panes|breads?|focaccia|bollos?|muffins?|rolls?)\b/.test(text)) return 'Pan';
  return 'Plato fuerte';
}

// Momento del día a partir de lo que indica la web (categoría, etiquetas,
// cocina) y el nombre: desayuno, almuerzo («comida»), snack o cena. Sin
// pistas, ninguno (la receta cuenta para cualquier hora).
const MOMENT_HINTS = [
  ['desayuno', /\b(?:desayunos?|breakfast|brunch|pancakes?|hot ?cakes?|waffles?|tortitas|huevos revueltos|scrambled eggs|granola|avena|oatmeal|smoothie bowl)\b/],
  ['comida', /\b(?:almuerzos?|comidas?|lunch|main (?:course|dish)|plato (?:fuerte|principal)|segundo plato|entree)\b/],
  // Snack: algo pequeño entre comidas (botana, merienda, para picar). El
  // postre no lo es: va al final de una comida (y ya es un tipo de plato).
  ['snack', /\b(?:snacks?|meriendas?|botanas?|colacion(?:es)?|refrigerios?|tentempies?|picoteo|para picar|aperitivos?|appetizers?|starters?|tapas?|dips?|finger food)\b/],
  ['cena', /\b(?:cenas?|dinner|supper|main (?:course|dish)|plato (?:fuerte|principal)|entree)\b/]
];

function guessMoments(recipeObj) {
  const text = normalizeText([recipeObj.recipeCategory, recipeObj.keywords, recipeObj.recipeCuisine, recipeObj.name]
    .flatMap((v) => toList(v)).map((x) => (typeof x === 'object' ? x?.name || '' : x)).join(' '));
  return MOMENT_HINTS.filter(([, re]) => re.test(text)).map(([m]) => m);
}

function metaContent(doc, ...names) {
  for (const n of names) {
    const el = doc.querySelector(`meta[property="${n}"], meta[name="${n}"]`);
    if (el?.getAttribute('content')) return el.getAttribute('content');
  }
  return '';
}

// Foto de la receta o, si es pequeña y la de redes sociales (og:image) es
// más grande, esa; sin foto de receta, la de redes.
function bestRecipeImage(doc, recipe, pageUrl, ids) {
  const main = pickImage(recipe.image, pageUrl, ids);
  const social = pickImage(metaContent(doc, 'og:image', 'twitter:image'), pageUrl);
  if (!main.url) return social.url;
  if (main.width && main.width < IMAGE_TARGET_WIDTH && social.width > main.width) return social.url;
  return main.url;
}

// Receta de una página HTML, lista para el formulario; null si no hay.
export function parseRecipeHtml(html, pageUrl) {
  html = String(html || '');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const found = jsonLdRecipe(doc) || microdataRecipe(doc);
  const recipe = found?.recipe || {};
  const ids = found?.ids || new Map();
  let ingredients = ingredientLines(recipe.recipeIngredient || recipe.ingredients);
  let steps = flattenInstructions(recipe.recipeInstructions, ids);

  // Datos incompletos (sin pasos, un solo ingrediente con todo junto…) o
  // sin datos: se completan con el texto visible o los datos internos.
  if (ingredients.length < 2 || steps.length < 2) {
    const visible = htmlSections(doc);
    const embedded = embeddedData(html);
    if (ingredients.length < 2) ingredients = longest(ingredients, visible.ingredients, embedded.ingredients);
    if (steps.length < 2) steps = longest(steps, visible.steps, embedded.steps);
  }
  // Último recurso: el texto visible de la página, leído como un archivo de
  // texto (el mismo lector que los .txt y los PDF), solo si trae sus títulos.
  let asText = null;
  if (ingredients.length < 2 || steps.length < 2) {
    asText = parseRecipeText(visibleTextOf(doc), '', { requireHeadings: true });
    if (asText) {
      if (ingredients.length < 2) ingredients = longest(ingredients, asText.ingredients);
      if (steps.length < 2) steps = longest(steps, asText.steps);
    }
  }
  steps = cleanSteps(steps, recipe).map(cleanStepLine).filter(Boolean);
  ingredients = ingredients.filter((l) => !isJunkLine(l));
  // Sin datos de receta, solo se acepta si hay ingredientes y pasos claros.
  if (found ? (!ingredients.length && !steps.length) : (ingredients.length < 2 || !steps.length)) return null;
  // Sin nombre en los datos, el título de la página sin el del sitio
  // («Sopa de lentejas | Mi blog» → «Sopa de lentejas»).
  const pageTitle = (cleanText(metaContent(doc, 'og:title')) || cleanText(doc.title)).replace(/\s+[|–—·]\s+[^|–—·]+$/, '');
  // (Sin título ni datos: el título grande de la página, su H1.)
  const name = cleanText(toList(recipe.name)[0]) || pageTitle || asText?.name || cleanText(doc.querySelector('main h1, article h1, h1')?.textContent) || '';
  return {
    name,
    intro: cleanText(toList(recipe.description)[0]) || cleanText(metaContent(doc, 'og:description', 'description')),
    servings: pickYield(recipe.recipeYield),
    // Solo el tiempo total (sin preparación ni cocción): como preparación.
    prep: formatDuration(recipe.prepTime) || (recipe.cookTime ? '' : formatDuration(recipe.totalTime)),
    cook: formatDuration(recipe.cookTime),
    category: guessCategory({ ...recipe, name }),
    momento: guessMoments({ ...recipe, name }),
    ingredients,
    steps,
    image: bestRecipeImage(doc, recipe, pageUrl, ids)
  };
}

// ----- Descarga -----

// Enlace a partir de lo que se pegó: también vale el texto que trae la hoja
// de compartir ("Mira esta receta https://…").
function urlFromInput(text) {
  const value = String(text || '').trim();
  const m = value.match(/https?:\/\/[^\s<>"']+/i);
  if (m) return m[0].replace(/[),.;!?»"']+$/, '');
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(value)) return `https://${value}`;
  return '';
}

// Pide la página a todos los intermediarios a la vez y se queda con el
// primero que trae una receta. Para dar el aviso adecuado si no hay receta:
//   reached: alguno trajo la página, pero no tenía receta.
//   blocked: la web rechazó la lectura (403, 451…): hay webs que no lo permiten.
// Si un intermediario ya trajo la página sin receta, los demás tienen unos
// segundos más (uno puede ver lo que otro no) y no se espera al límite.
const BLOCKED_STATUS = new Set([401, 403, 429, 451]);
const EXTRACT_GRACE_MS = 3000;

function fetchRecipe(url) {
  return new Promise((resolve) => {
    const ctrl = new AbortController();
    let pending = PAGE_PROXIES.length;
    let reached = false;
    let blocked = false;
    let done = false;
    let grace = 0;
    const finish = (recipe) => {
      if (done) return;
      done = true;
      clearTimeout(overall);
      clearTimeout(grace);
      ctrl.abort();
      resolve({ recipe, reached, blocked });
    };
    const overall = setTimeout(() => finish(null), EXTRACT_TIMEOUT_MS);
    PAGE_PROXIES.forEach(async (proxy) => {
      try {
        const { url: proxyUrl, headers, delay = 0 } = proxy(url);
        if (delay) await new Promise((r) => setTimeout(r, delay));
        if (done) return;
        const res = await fetch(proxyUrl, { headers, signal: ctrl.signal });
        if (BLOCKED_STATUS.has(res.status)) blocked = true;
        const parsed = parseRecipeHtml(await res.text(), url);
        if (parsed) {
          finish(parsed);
          return;
        }
        if (res.ok) {
          reached = true;
          if (!grace) grace = setTimeout(() => finish(null), EXTRACT_GRACE_MS);
        }
      } catch {
        // Intermediario caído o sin conexión: cuentan los demás.
      }
      if (--pending === 0) finish(null);
    });
  });
}

// Foto que acompaña al formulario de Nueva receta hasta que se guarda.
export function setDraftRecipeImage(url) {
  state.draftImage = url || '';
  const box = document.getElementById('rec-photo-preview');
  if (!box) return;
  const img = box.querySelector('img');
  if (state.draftImage) {
    img.src = state.draftImage;
    box.classList.remove('hidden');
  } else {
    img.removeAttribute('src');
    box.classList.add('hidden');
  }
  // Sin foto, el botón «Añadir foto» ocupa su sitio
  document.getElementById('rec-photo-add')?.classList.toggle('hidden', !!state.draftImage);
}

let isExtracting = false;

function setExtractLoading(loading) {
  isExtracting = loading;
  const btn = document.getElementById('extract-url-btn');
  if (!btn) return;
  btn.disabled = loading;
  btn.classList.toggle('is-loading', loading);
  const label = btn.querySelector('.sheet-file-label') || btn;
  label.textContent = t(loading ? 'btn_extracting' : 'nr_import_link');
}

// Momento del día en el formulario: botones que se marcan (varios a la vez).
export function setFormMoments(list) {
  document.querySelectorAll('#rec-moments [data-moment]').forEach((b) => {
    b.setAttribute('aria-pressed', String(list.includes(b.dataset.moment)));
  });
}

export function getFormMoments() {
  return [...document.querySelectorAll('#rec-moments [data-moment][aria-pressed="true"]')].map((b) => b.dataset.moment);
}

// Rellena el formulario de Nueva receta con una receta leída (de un enlace o
// de un archivo): { name, intro, servings, prep, cook, category, ingredients,
// steps, image }. notes va a las notas (el enlace de origen, si lo hay).
export async function fillRecipeForm(recipe, notes = '') {
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = value || '';
    el.dispatchEvent(new Event('input', { bubbles: true })); // los campos se ajustan al texto
  };
  set('rec-name', recipe.name);
  set('rec-intro', recipe.intro);
  set('rec-servings', recipe.servings);
  set('rec-prep', recipe.prep);
  set('rec-cook', recipe.cook);
  if (recipe.category) set('rec-cat', recipe.category);
  setFormMoments(recipe.momento || []);
  // Un ingrediente y un paso por línea: así los que llevan coma no se parten.
  // Organizados (los pasos que se colaron, a los pasos) y limpios, en el
  // idioma de la app.
  await dictionariesReady;
  const prepared = prepareRecipe({ ingredientes: recipe.ingredients || [], pasos: (recipe.steps || []).join('\n') }, state.currentLang, state.units);
  set('rec-ing', prepared.ingredientes.join('\n'));
  set('rec-steps', prepared.pasos);
  set('rec-notes', notes);
  setDraftRecipeImage(recipe.image || '');
  document.getElementById('rec-name')?.removeAttribute('aria-invalid');
  document.getElementById('rec-name')?.classList.remove('field-error');
  // La hoja pasa al formulario (new-recipe-sheet.js).
  window.dispatchEvent(new Event('foodie-recipe-filled'));
}

export async function extractRecipeFromUrl() {
  if (isExtracting) return;
  const input = document.getElementById('import-recipe-url');
  if (!(input?.value || '').trim()) {
    input?.focus();
    return;
  }
  const url = urlFromInput(input.value);
  if (!url) {
    showToast(t('toast_extract_bad_url'));
    input.focus();
    return;
  }
  input.value = url;
  input.blur();

  setExtractLoading(true);
  try {
    const { recipe, reached, blocked } = await fetchRecipe(url);
    if (!recipe) {
      const key = reached ? 'toast_extract_no_recipe' : blocked ? 'toast_extract_blocked' : 'toast_extract_fail';
      showToast(t(key));
      return;
    }
    await fillRecipeForm(recipe, url);
    showToast(t('toast_extract_ok'));
  } finally {
    setExtractLoading(false);
  }
}
