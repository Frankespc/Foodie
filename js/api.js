import { t } from './i18n.js?v=72';
import { state } from './state.js?v=72';
import { showToast, normalizeText } from './utils.js?v=72';
import { buildWebPlan, countPlanIngredients } from './search.js?v=72';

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
  else if (catRaw.includes('side') || catRaw.includes('starter') || catRaw.includes('vegan') || catRaw.includes('vegetarian')) {
    categoria = 'Ensalada';
  }

  return {
    id: `web-${meal.idMeal}`,
    isWeb: true,
    nombre: meal.strMeal,
    categoria,
    imagen: meal.strMealThumb || '',
    intro: meal.strArea ? `${meal.strArea} · ${meal.strCategory || ''}`.trim() : '',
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

  const promise = fetchWebRecipes(raw).then((results) => {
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
async function fetchWebRecipes(raw) {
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
      .slice(0, WEB_MAX_RESULTS)
      .map((x) => x.recipe);
  } catch {
    return [];
  }
}

export async function getRandomWebRecipe() {
  try {
    const res = await fetch('https://www.themealdb.com/api/json/v1/1/random.php');
    if (!res.ok) return null;
    const data = await res.json();
    return data?.meals?.[0] ? mapMealDbToRecipe(data.meals[0]) : null;
  } catch {
    return null;
  }
}

// ----- Importar desde un enlace (datos schema.org/Recipe del blog) -----

// Texto limpio: sin etiquetas HTML y con las entidades (&amp;, &#39;...) resueltas.
function cleanText(value) {
  const doc = new DOMParser().parseFromString(String(value ?? ''), 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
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

// Ancho declarado de una foto del blog (ImageObject.width puede ser número,
// texto o { value }); 0 si no lo dice.
function imageWidth(image) {
  const w = image && typeof image === 'object' ? image.width : null;
  return parseInt(w && typeof w === 'object' ? w.value : w, 10) || 0;
}

// Muchos blogs dan varias versiones de la foto (cuadrada, 4:3, 16:9 o
// tamaños distintos): se elige la más grande que indiquen; si no indican
// tamaños, la primera, como antes.
function pickImageUrl(image, pageUrl) {
  if (!image) return '';
  if (Array.isArray(image)) {
    const best = image.reduce((a, b) => (imageWidth(b) > imageWidth(a) ? b : a), image[0]);
    return pickImageUrl(best, pageUrl);
  }
  const raw = typeof image === 'string' ? image : (image.url || image.contentUrl || '');
  try {
    const abs = new URL(raw, pageUrl);
    return /^https?:$/.test(abs.protocol) ? abs.href : '';
  } catch {
    return '';
  }
}

// Los pasos pueden venir como texto, lista o secciones (HowToSection).
function flattenInstructions(inst) {
  if (!inst) return [];
  if (typeof inst === 'string') return [inst];
  if (Array.isArray(inst)) return inst.flatMap(flattenInstructions);
  if (inst.itemListElement) return flattenInstructions(inst.itemListElement);
  return [inst.text || inst.name || ''];
}

// Categoría a partir de lo que indica el blog (recipeCategory) y el nombre.
function guessCategory(recipeObj) {
  const text = normalizeText([recipeObj.recipeCategory, recipeObj.name].flat().filter(Boolean).join(' '));
  if (/(postre|dessert|pastel|tarta|cake|galleta|cookie|helado|brownie|flan|pie\b)/.test(text)) return 'Postre';
  if (/(ensalada|salad)/.test(text)) return 'Ensalada';
  return 'Plato fuerte';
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
}

let isExtracting = false;

function setExtractLoading(loading) {
  isExtracting = loading;
  const btn = document.getElementById('extract-url-btn');
  if (!btn) return;
  btn.disabled = loading;
  btn.classList.toggle('is-loading', loading);
  btn.textContent = t(loading ? 'btn_extracting' : 'btn_extract');
}

export async function extractRecipeFromUrl() {
  if (isExtracting) return;
  const input = document.getElementById('import-recipe-url');
  let url = (input?.value || '').trim();
  if (!url) {
    input?.focus();
    return;
  }
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  input?.blur();

  setExtractLoading(true);
  try {
    const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
    const res = await fetch(proxyUrl);
    if (!res.ok) throw new Error('Network');
    const payload = await res.json();
    const html = payload.contents || '';
    const doc = new DOMParser().parseFromString(html, 'text/html');

    let recipeObj = null;
    doc.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
      if (recipeObj) return;
      try {
        const parsed = JSON.parse(script.textContent);
        const list = Array.isArray(parsed) ? parsed : (parsed['@graph'] || [parsed]);
        const found = list.find((item) => {
          const type = item?.['@type'];
          return type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'));
        });
        if (found) recipeObj = found;
      } catch {
        // Ignorar bloques JSON-LD malformados
      }
    });

    if (!recipeObj) throw new Error('No recipe schema');

    const yieldValue = Array.isArray(recipeObj.recipeYield) ? recipeObj.recipeYield[0] : recipeObj.recipeYield;
    document.getElementById('rec-name').value = cleanText(recipeObj.name);
    document.getElementById('rec-intro').value = cleanText(recipeObj.description);
    document.getElementById('rec-servings').value = cleanText(yieldValue);
    document.getElementById('rec-prep').value = formatIsoDuration(recipeObj.prepTime);
    document.getElementById('rec-cook').value = formatIsoDuration(recipeObj.cookTime);
    document.getElementById('rec-cat').value = guessCategory(recipeObj);
    // Un ingrediente por línea: así los que llevan coma no se parten.
    document.getElementById('rec-ing').value = (recipeObj.recipeIngredient || [])
      .map(cleanText)
      .filter(Boolean)
      .join('\n');
    document.getElementById('rec-steps').value = flattenInstructions(recipeObj.recipeInstructions)
      .map(cleanText)
      .filter(Boolean)
      .join('\n');
    document.getElementById('rec-notes').value = url;
    setDraftRecipeImage(pickImageUrl(recipeObj.image, url));
    document.getElementById('rec-name')?.removeAttribute('aria-invalid');
    document.getElementById('rec-name')?.classList.remove('field-error');

    showToast(t('toast_extract_ok'));
  } catch {
    showToast(t('toast_extract_fail'));
  } finally {
    setExtractLoading(false);
  }
}
