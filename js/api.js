import { t } from './i18n.js?v=41';
import { showToast, normalizeText } from './utils.js?v=41';
import { toEnglishQueryTerm } from './pantry.js?v=41';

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

export async function extractRecipeFromUrl() {
  const input = document.getElementById('import-recipe-url');
  const url = (input?.value || '').trim();
  if (!url) return;

  showToast(t('toast_extracting'));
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

    document.getElementById('rec-name').value = recipeObj.name || '';
    document.getElementById('rec-intro').value = recipeObj.description || '';
    document.getElementById('rec-servings').value = Array.isArray(recipeObj.recipeYield)
      ? recipeObj.recipeYield[0]
      : (recipeObj.recipeYield || '');
    document.getElementById('rec-ing').value = (recipeObj.recipeIngredient || []).join(', ');

    const inst = recipeObj.recipeInstructions || [];
    const stepsText = Array.isArray(inst)
      ? inst.map((s) => (typeof s === 'string' ? s : (s.text || ''))).filter(Boolean).join('\n')
      : String(inst);
    document.getElementById('rec-steps').value = stepsText;
    document.getElementById('rec-notes').value = url;

    showToast(t('toast_extract_ok'));
  } catch {
    showToast(t('toast_extract_fail'));
  }
}
