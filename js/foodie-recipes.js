import { state } from './state.js?v=267';
import { getAllRecipes, putRecipeToDB } from './db.js?v=267';
import { normalizeText } from './utils.js?v=267';

// =========================================================
// RECETARIO DE FOODIE: recetas propias en español e inglés. Se ven en Buscar
// junto a las tuyas, con la etiqueta «Foodie», y se pueden guardar en tu
// Recetario.
//
// Para que pueda crecer sin pesar más en el iPhone se descarga por partes:
// - data/recetario/indice.json: nombre, ingredientes y datos de categorías
//   de todas las recetas. Basta para Buscar, las categorías y lo que falta.
// - data/recetario/recetas/<id>.json: la receta completa (introducción,
//   pasos, notas), solo al abrirla. Queda en la caché de la app.
// =========================================================

const V = '?v=267';
const INDEX_URL = new URL('../data/recetario/indice.json' + V, import.meta.url);
const recipeUrl = (id) => new URL(`../data/recetario/recetas/${encodeURIComponent(id)}.json${V}`, import.meta.url);

let indexPromise = null;
const fullCache = new Map();

function loadIndex() {
  if (!indexPromise) {
    indexPromise = fetch(INDEX_URL)
      .then((r) => (r.ok ? r.json() : { recetas: [] }))
      .then((d) => d.recetas || [])
      .catch(() => { indexPromise = null; return []; });
  }
  return indexPromise;
}

// 75 → «1 h 15 min»
function minutes(n) {
  if (!n) return '';
  const h = Math.floor(n / 60);
  const m = n % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

const lang = () => (state.currentLang === 'en' ? 'en' : 'es');

function toRecipe(r, l) {
  const L = r[l] || r.es;
  return {
    id: `foodie:${r.id}`,
    isWeb: true, // se abre y se guarda como una receta de internet
    isFoodie: true,
    nombre: L.nombre,
    intro: L.intro || '',
    ingredientes: L.ingredientes || [],
    pasos: (L.pasos || []).join('\n'),
    notas: L.notas || '',
    categoria: r.categoria || 'Plato fuerte',
    cocina: r.cocina || '',
    momento: r.momento || [],
    servings: r.porciones ? (l === 'en' ? `${r.porciones} servings` : `${r.porciones} porciones`) : '',
    prepTime: minutes(r.prep),
    cookTime: minutes(r.coccion),
    // 0 minutos: no se cocina (guacamole, gazpacho…); no es un dato que falte.
    noCook: r.coccion === 0,
    restTime: minutes(r.reposo),
    imagen: r.imagen || '',
    foto: r.foto || null, // autor y licencia de la foto (se citan en la receta)
  };
}

// Las recetas de Foodie (versión del índice: sin pasos) en el idioma de la app.
export async function getFoodieRecipes() {
  const l = lang();
  return (await loadIndex()).map((r) => toRecipe(r, l));
}

// Las recetas de Foodie que guardaste antes de que el recetario tuviera
// fotos son copias sin foto: se les pone la suya (y su crédito). Solo a las
// que no tienen ninguna; nunca cambia una foto que pusiste tú. Devuelve
// cuántas cambió.
export async function addPhotosToSavedFoodieRecipes() {
  const index = await loadIndex();
  if (!index.length) return 0;
  const byId = new Map(index.map((r) => [`foodie:${r.id}`, r]));
  // Guardadas antes de tener sourceId: se reconocen por el nombre (es o en)
  const byName = new Map();
  for (const r of index) {
    for (const l of ['es', 'en']) if (r[l]?.nombre) byName.set(normalizeText(r[l].nombre), r);
  }
  let changed = 0;
  for (const rec of await getAllRecipes()) {
    if (rec.imagen) continue;
    const src = byId.get(rec.sourceId) || (!rec.sourceId && byName.get(normalizeText(rec.nombre || '')));
    if (!src?.imagen) continue;
    try {
      await putRecipeToDB({ ...rec, imagen: src.imagen, foto: src.foto || null });
      changed++;
    } catch (err) {
      console.error('Foodie: no se pudo poner la foto a', rec.nombre, err);
    }
  }
  return changed;
}

// La receta completa, descargada al abrirla. null si no hay conexión y
// nunca se abrió.
export async function loadFoodieRecipe(id) {
  const key = String(id).replace(/^foodie:/, '');
  let raw = fullCache.get(key);
  if (!raw) {
    try {
      const res = await fetch(recipeUrl(key));
      if (!res.ok) return null;
      raw = await res.json();
      fullCache.set(key, raw);
    } catch {
      return null;
    }
  }
  return toRecipe(raw, lang());
}
