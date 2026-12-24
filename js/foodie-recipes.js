import { state } from './state.js?v=186';

// =========================================================
// RECETARIO DE FOODIE: recetas propias (data/recetario.json) en español e
// inglés. Se ven en Buscar junto a las tuyas, con la etiqueta «Foodie»; se
// abren como una receta de internet (sin guardar) y se pueden guardar en tu
// Recetario. El archivo se descarga la primera vez que se abre Buscar y
// queda en la caché de la app.
// =========================================================

const DATA_URL = new URL('../data/recetario.json?v=186', import.meta.url);
let dataPromise = null;
let built = new Map();

function load() {
  if (!dataPromise) {
    dataPromise = fetch(DATA_URL)
      .then((r) => (r.ok ? r.json() : { recetas: [] }))
      .then((d) => d.recetas || [])
      .catch(() => { dataPromise = null; return []; });
  }
  return dataPromise;
}

// 75 → «1 h 15 min»
function minutes(n) {
  if (!n) return '';
  const h = Math.floor(n / 60);
  const m = n % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

function toRecipe(r, lang) {
  const L = r[lang] || r.es;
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
    servings: r.porciones ? (lang === 'en' ? `${r.porciones} servings` : `${r.porciones} porciones`) : '',
    prepTime: minutes(r.prep),
    cookTime: minutes(r.coccion),
    restTime: minutes(r.reposo),
    imagen: r.imagen || '',
  };
}

// Las recetas de Foodie en el idioma de la app.
export async function getFoodieRecipes() {
  const list = (await load()).map((r) => toRecipe(r, state.currentLang === 'en' ? 'en' : 'es'));
  built = new Map(list.map((x) => [x.id, x]));
  return list;
}

export function getFoodieRecipe(id) {
  return built.get(id) || null;
}
