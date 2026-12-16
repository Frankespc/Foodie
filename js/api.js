import { t } from './i18n.js?v=50';
import { state } from './state.js?v=50';
import { showToast, normalizeText } from './utils.js?v=50';
import { toEnglishQueryTerm } from './pantry.js?v=50';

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

export function searchWebRecipes(query, { maxLookups = 4 } = {}) {
  const raw = (query || '').trim();
  if (!raw) return Promise.resolve([]);

  const key = `${normalizeText(raw)}|${maxLookups}`;
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.time < SEARCH_CACHE_TTL_MS) return cached.promise;

  const promise = fetchWebRecipes(raw, maxLookups).then((results) => {
    // No guardar búsquedas vacías (puede haber sido un fallo de red).
    if (results.length === 0) searchCache.delete(key);
    return results;
  });
  searchCache.set(key, { time: Date.now(), promise });
  return promise;
}

async function fetchWebRecipes(raw, maxLookups) {
  const englishAlt = toEnglishQueryTerm(raw);
  // TheMealDB está en inglés: se prueba primero la traducción.
  const queries = normalizeText(englishAlt) !== normalizeText(raw) ? [englishAlt, raw] : [raw];

  try {
    const seen = new Set();
    const results = [];

    for (const q of queries) {
      const [byNameRes, byIngRes] = await Promise.all([
        fetch(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`),
        fetch(`https://www.themealdb.com/api/json/v1/1/filter.php?i=${encodeURIComponent(q)}`)
      ]);
      const byNameData = byNameRes.ok ? await byNameRes.json() : { meals: null };
      const byIngData = byIngRes.ok ? await byIngRes.json() : { meals: null };

      (byNameData.meals || []).slice(0, 8).forEach((m) => {
        if (!seen.has(m.idMeal)) {
          seen.add(m.idMeal);
          results.push(mapMealDbToRecipe(m));
        }
      });

      const extraIds = (byIngData.meals || [])
        .map((m) => m.idMeal)
        .filter((id) => !seen.has(id))
        .slice(0, maxLookups);

      if (extraIds.length > 0) {
        const details = await Promise.all(
          extraIds.map((id) =>
            fetch(`https://www.themealdb.com/api/json/v1/1/lookup.php?i=${id}`)
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          )
        );
        details.forEach((d) => {
          if (d?.meals?.[0] && !seen.has(d.meals[0].idMeal)) {
            seen.add(d.meals[0].idMeal);
            results.push(mapMealDbToRecipe(d.meals[0]));
          }
        });
      }

      if (results.length > 0) break;
    }

    return results;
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

function pickImageUrl(image, pageUrl) {
  if (!image) return '';
  if (Array.isArray(image)) return pickImageUrl(image[0], pageUrl);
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
