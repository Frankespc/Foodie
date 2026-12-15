/* =========================================================
   1. ESTADO GLOBAL & INTERNACIONALIZACIÓN (ES / EN)
   ========================================================= */
let pantry = JSON.parse(localStorage.getItem('my_pantry')) || [];
let currentFilter = 'todas';
let currentView = 'home';
let currentDetailRecipe = null;
let isCookingMode = false;
let webSearchResults = [];
let webSearchQuery = '';
let isSearchingWeb = false;
let searchDebounceTimer = null;

function detectInitialLanguage() {
  const saved = localStorage.getItem('foodie_lang');
  if (saved === 'es' || saved === 'en') return saved;
  const sysLang = (navigator.language || navigator.userLanguage || 'es').toLowerCase();
  return sysLang.startsWith('en') ? 'en' : 'es';
}

let currentLang = detectInitialLanguage();

const I18N = {
  es: {
    subtitle: 'GROCERIES & RECETARIO',
    hero_badge: 'BUSCADOR LOCAL & WEB',
    hero_title: '¿Qué quieres cocinar?',
    hero_desc: 'Busca por platillo o ingrediente en tu recetario guardado y en Internet sin salir de la app.',
    hero_placeholder: 'Ej. pollo, pasta, tacos, ensalada...',
    btn_search: 'Buscar',
    chip_chicken: 'Pollo',
    chip_pasta: 'Pasta',
    chip_beef: 'Carne',
    chip_salad: 'Ensalada',
    chip_surprise: 'Sorpréndeme',
    sec_explore: 'Explorar',
    nav_recipes: 'Recetario',
    nav_recipes_sub: 'Explorar guardadas y agregar nuevas',
    nav_groceries: 'Groceries',
    nav_groceries_sub: 'ingredientes disponibles en casa',
    rec_placeholder: 'Buscar platillo o ingrediente...',
    groc_search_placeholder: 'Buscar ingrediente...',
    cat_all: 'Todas',
    cat_main: 'Fuerte',
    cat_salad: 'Ensalada',
    cat_dessert: 'Postre',
    btn_new: '+ Nueva',
    btn_cooking_mode: 'MODO COCINA',
    btn_cooking_active: 'MODO COCINA ACTIVO',
    sec_notes: 'Notas y consejos',
    ext_tag: 'EXTRACTOR DE ARTÍCULO WEB',
    ext_title: 'Importar desde enlace',
    ext_desc: 'Pega el enlace de cualquier blog de cocina para extraer ingredientes y pasos dentro de la app.',
    btn_extract: 'Extraer',
    form_title: 'Guardar en Recetario',
    form_name: 'Nombre del platillo (ej. Pollo al limón)',
    form_intro: 'Introducción breve: por qué funciona o perfil de sabor (opcional)',
    form_servings: 'Porciones (ej. 4 pers.)',
    form_prep: 'Prep. (ej. 15 min)',
    form_cook: 'Cocción (ej. 20 min)',
    form_rest: 'Reposo/pasivo (opcional)',
    form_ing: 'Ingredientes en orden de uso, separados por coma',
    form_steps: 'Método: pasos en orden cronológico',
    form_notes: 'Notas, sustituciones o conservación (opcional)',
    btn_save_rec: 'Guardar Receta',
    groc_desc: 'Toca un ingrediente para quitarlo o añade lo que tienes disponible en casa.',
    groc_placeholder: 'Añadir ingrediente...',
    btn_add: 'Añadir',
    set_lang_title: 'Idioma / Language',
    set_lang_desc: 'Detectado automáticamente desde tu dispositivo, pero puedes cambiarlo manualmente.',
    set_conn_title: 'Conexiones · Apple Shortcuts',
    set_read_lbl: '1. Atajo de Lectura (Lee Groceries y abre Foodie)',
    set_write_lbl: '2. Atajo de Escritura (Anota faltantes en Groceries)',
    btn_test: 'Probar',
    btn_save_shortcuts: 'Guardar nombres de Atajos',
    set_url_title: 'Enlace de Conexión',
    set_url_desc: 'Usa esta URL en tu atajo de lectura seguido de ?items=',
    btn_copy_url: 'Copiar enlace base',
    set_backup_title: 'Datos y Respaldo Local',
    set_backup_desc: 'Exporta o restaura las recetas guardadas en tu dispositivo en formato JSON.',
    btn_export: 'Exportar JSON',
    btn_import: 'Importar JSON',
    titles: {
      home: 'Foodie',
      cocinar: 'Recetario',
      receta: 'Receta',
      agregar: 'Nueva Receta',
      despensa: 'Groceries',
      ajustes: 'Ajustes'
    },
    pill_recipes: (n) => `${n} ${n === 1 ? 'receta guardada' : 'recetas guardadas'}`,
    pill_groceries: (n) => `${n} ${n === 1 ? 'ingrediente' : 'ingredientes'}`,
    stats_fmt: (r, p) => `${r} ${r === 1 ? 'receta' : 'recetas'} · ${p} ing.`,
    proactive_ready_tag: 'LISTA PARA COCINAR CON TUS GROCERIES',
    proactive_ready_btn: 'Ver receta completa ›',
    proactive_web_tag: 'SUGERENCIA EN INTERNET CON TUS GROCERIES',
    proactive_web_desc: 'Tienes ingredientes disponibles en casa para preparar esta receta.',
    proactive_web_btn: 'Abrir sugerencia ›',
    proactive_empty_tag: 'SUGERENCIA DEL DÍA',
    proactive_empty_title: 'Sincroniza o añade tus Groceries',
    proactive_empty_desc: 'Agrega lo que tienes en casa o busca un platillo arriba para encontrar recetas al instante.',
    proactive_empty_btn: 'Ir a Groceries ›',
    status_ready: 'Listo para cocinar',
    status_missing: (n) => `Falta ${n} ing.`,
    web_badge: 'SUGERENCIA WEB',
    group_main: 'PLATOS FUERTES',
    group_salad: 'ENSALADAS',
    group_dessert: 'POSTRES',
    group_web: 'SUGERENCIAS EN INTERNET',
    pantry_group_fresh: 'PROTEÍNAS Y LÁCTEOS',
    pantry_group_produce: 'VERDURAS Y FRUTAS',
    pantry_group_dry: 'DESPENSA Y OTROS',
    pantry_tap_remove: 'Toca para quitar de Groceries',
    no_recipes_title: 'No se encontraron recetas',
    no_recipes_desc: 'Prueba buscando otro platillo o ingrediente arriba, o guarda una receta nueva.',
    no_pantry_title: 'Sin ingredientes en Groceries',
    no_pantry_desc: 'Añade ingredientes abajo o sincroniza con tu atajo de Apple Shortcuts.',
    web_loading: 'Buscando recetas en Internet...',
    web_search_cta: (q) => `Buscar "${q}" en Internet`,
    detail_ready: '¡Tienes todos los ingredientes en Groceries!',
    detail_missing: (list) => `Faltan en Groceries: ${list}`,
    detail_ings: 'Ingredientes',
    detail_steps: 'Preparación',
    detail_servings: (s) => `${s} porciones`,
    detail_prep: (t) => `Prep. ${t}`,
    detail_cook: (t) => `Cocción ${t}`,
    detail_rest: (t) => `Reposo ${t}`,
    qa_save: 'Guardar',
    qa_saved: 'Guardada',
    qa_groceries: 'Faltantes',
    qa_share: 'Compartir',
    btn_send_missing: (n) => `Anotar ${n} faltante(s) en Groceries`,
    btn_save_from_web: 'Guardar en mi Recetario',
    btn_another_idea: 'Otra sugerencia aleatoria',
    btn_delete_rec: 'Eliminar receta del recetario',
    toast_saved: 'Receta guardada en tu recetario',
    toast_deleted: 'Receta eliminada',
    toast_pantry_added: (item) => `Añadido: ${item}`,
    toast_pantry_removed: (item) => `Quitado: ${item}`,
    toast_copied: 'Enlace copiado al portapapeles',
    toast_shortcuts_saved: 'Nombres de atajos guardados',
    toast_imported: (n) => `${n} recetas importadas`,
    toast_extracting: 'Extrayendo receta del enlace...',
    toast_extract_ok: 'Receta extraída. Revisa y guarda.',
    toast_extract_fail: 'No se pudo leer ese enlace automáticamente. Puedes pegarla manualmente.',
    toast_shared: 'Receta lista para compartir',
    confirm_delete: '¿Eliminar esta receta de tu recetario?',
    sync_never: 'Última sincronización: Aún sin sincronizar',
    sync_last: (d) => `Última sincronización: ${d}`
  },
  en: {
    subtitle: 'GROCERIES & COOKBOOK',
    hero_badge: 'LOCAL & WEB SEARCH',
    hero_title: 'What do you want to cook?',
    hero_desc: 'Search by dish or ingredient across your saved cookbook and the web without leaving the app.',
    hero_placeholder: 'E.g. chicken, pasta, tacos, salad...',
    btn_search: 'Search',
    chip_chicken: 'Chicken',
    chip_pasta: 'Pasta',
    chip_beef: 'Beef',
    chip_salad: 'Salad',
    chip_surprise: 'Surprise me',
    sec_explore: 'Explore',
    nav_recipes: 'Cookbook',
    nav_recipes_sub: 'Browse saved and add new',
    nav_groceries: 'Groceries',
    nav_groceries_sub: 'ingredients available at home',
    rec_placeholder: 'Search dishes or ingredients...',
    groc_search_placeholder: 'Search ingredients...',
    cat_all: 'All',
    cat_main: 'Mains',
    cat_salad: 'Salads',
    cat_dessert: 'Desserts',
    btn_new: '+ New',
    btn_cooking_mode: 'COOKING MODE',
    btn_cooking_active: 'COOKING MODE ACTIVE',
    sec_notes: 'Notes & tips',
    ext_tag: 'WEB RECIPE EXTRACTOR',
    ext_title: 'Import from link',
    ext_desc: 'Paste any cooking blog URL to extract ingredients and steps right inside the app.',
    btn_extract: 'Extract',
    form_title: 'Save to Cookbook',
    form_name: 'Dish name (e.g. Lemon Garlic Chicken)',
    form_intro: 'Short intro: why it works or flavor profile (optional)',
    form_servings: 'Servings (e.g. 4 servings)',
    form_prep: 'Prep (e.g. 15 min)',
    form_cook: 'Cook (e.g. 20 min)',
    form_rest: 'Rest/passive (optional)',
    form_ing: 'Ingredients in order of use, comma-separated',
    form_steps: 'Method: chronological steps',
    form_notes: 'Notes, swaps, or storage (optional)',
    btn_save_rec: 'Save Recipe',
    groc_desc: 'Tap an ingredient to remove it or add what you have at home.',
    groc_placeholder: 'Add ingredient...',
    btn_add: 'Add',
    set_lang_title: 'Language / Idioma',
    set_lang_desc: 'Detected automatically from your device, or switch manually below.',
    set_conn_title: 'Connections · Apple Shortcuts',
    set_read_lbl: '1. Read Shortcut (Reads Groceries and opens Foodie)',
    set_write_lbl: '2. Write Shortcut (Adds missing items to Groceries)',
    btn_test: 'Test',
    btn_save_shortcuts: 'Save Shortcut names',
    set_url_title: 'Connection URL',
    set_url_desc: 'Use this URL in your read shortcut followed by ?items=',
    btn_copy_url: 'Copy base URL',
    set_backup_title: 'Data & Local Backup',
    set_backup_desc: 'Export or restore saved recipes on your device in JSON format.',
    btn_export: 'Export JSON',
    btn_import: 'Import JSON',
    titles: {
      home: 'Foodie',
      cocinar: 'Cookbook',
      receta: 'Recipe',
      agregar: 'New Recipe',
      despensa: 'Groceries',
      ajustes: 'Settings'
    },
    pill_recipes: (n) => `${n} ${n === 1 ? 'saved recipe' : 'saved recipes'}`,
    pill_groceries: (n) => `${n} ${n === 1 ? 'item' : 'items'}`,
    stats_fmt: (r, p) => `${r} ${r === 1 ? 'recipe' : 'recipes'} · ${p} ing.`,
    proactive_ready_tag: 'READY TO COOK FROM GROCERIES',
    proactive_ready_btn: 'View full recipe ›',
    proactive_web_tag: 'WEB IDEA WITH YOUR GROCERIES',
    proactive_web_desc: 'You have matching ingredients at home to make this dish.',
    proactive_web_btn: 'Open idea ›',
    proactive_empty_tag: 'DAILY SUGGESTION',
    proactive_empty_title: 'Sync or add your Groceries',
    proactive_empty_desc: 'Add what you have at home or search any dish above to find recipes right away.',
    proactive_empty_btn: 'Open Groceries ›',
    status_ready: 'Ready to cook',
    status_missing: (n) => `Missing ${n}`,
    web_badge: 'WEB SUGGESTION',
    group_main: 'MAINS',
    group_salad: 'SALADS',
    group_dessert: 'DESSERTS',
    group_web: 'WEB SUGGESTIONS',
    pantry_group_fresh: 'PROTEINS & DAIRY',
    pantry_group_produce: 'VEGETABLES & FRUITS',
    pantry_group_dry: 'PANTRY & OTHERS',
    pantry_tap_remove: 'Tap to remove from Groceries',
    no_recipes_title: 'No recipes found',
    no_recipes_desc: 'Try searching another dish or ingredient above, or add a new recipe.',
    no_pantry_title: 'No items in Groceries',
    no_pantry_desc: 'Add ingredients below or sync with your Apple Shortcut.',
    web_loading: 'Searching recipes on the web...',
    web_search_cta: (q) => `Search "${q}" on the web`,
    detail_ready: 'You have all ingredients in Groceries!',
    detail_missing: (list) => `Missing in Groceries: ${list}`,
    detail_ings: 'Ingredients',
    detail_steps: 'Preparation',
    detail_servings: (s) => `${s} servings`,
    detail_prep: (t) => `Prep ${t}`,
    detail_cook: (t) => `Cook ${t}`,
    detail_rest: (t) => `Rest ${t}`,
    qa_save: 'Save',
    qa_saved: 'Saved',
    qa_groceries: 'Missing',
    qa_share: 'Share',
    btn_send_missing: (n) => `Add ${n} missing item(s) to Groceries`,
    btn_save_from_web: 'Save to my Cookbook',
    btn_another_idea: 'Another random suggestion',
    btn_delete_rec: 'Delete recipe from cookbook',
    toast_saved: 'Recipe saved to your cookbook',
    toast_deleted: 'Recipe deleted',
    toast_pantry_added: (item) => `Added: ${item}`,
    toast_pantry_removed: (item) => `Removed: ${item}`,
    toast_copied: 'Link copied to clipboard',
    toast_shortcuts_saved: 'Shortcut names saved',
    toast_imported: (n) => `${n} recipes imported`,
    toast_extracting: 'Extracting recipe from link...',
    toast_extract_ok: 'Recipe extracted. Review and save.',
    toast_extract_fail: 'Could not auto-extract that link. You can paste it manually.',
    toast_shared: 'Recipe ready to share',
    confirm_delete: 'Delete this recipe from your cookbook?',
    sync_never: 'Last sync: Not synced yet',
    sync_last: (d) => `Last sync: ${d}`
  }
};

function t(key, ...args) {
  const dict = I18N[currentLang] || I18N.es;
  const val = dict[key];
  return typeof val === 'function' ? val(...args) : (val || key);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 2600);
}

function setLanguage(lang) {
  if (lang !== 'es' && lang !== 'en') return;
  currentLang = lang;
  localStorage.setItem('foodie_lang', lang);
  applyTranslations();
  refreshAll();
}

function applyTranslations() {
  document.documentElement.lang = currentLang;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key));
  });

  const titleEl = document.getElementById('page-title');
  const dict = I18N[currentLang] || I18N.es;
  if (titleEl && dict.titles[currentView]) {
    titleEl.textContent = dict.titles[currentView];
  }

  document.getElementById('lang-es')?.classList.toggle('active', currentLang === 'es');
  document.getElementById('lang-en')?.classList.toggle('active', currentLang === 'en');

  updateSyncLabel();
  updateCatalogCountPill();
}

/* =========================================================
   2. BASE DE DATOS LOCAL (INDEXEDDB)
   ========================================================= */
const DB_NAME = 'RecetarioDB';
const DB_VERSION = 1;
const STORE_NAME = 'recetas';
let dbInstance = null;

function openDB() {
  return new Promise((resolve, reject) => {
    if (dbInstance) return resolve(dbInstance);
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = (e) => {
      dbInstance = e.target.result;
      resolve(dbInstance);
    };
    req.onerror = (e) => reject(e.target.error);
  });
}

async function getAllRecipes() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function getRecipeById(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(Number(id));
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function addRecipeToDB(recipe) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.add(recipe);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function deleteRecipeFromDB(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(Number(id));
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/* =========================================================
   3. NORMALIZACIÓN Y COINCIDENCIA DE INGREDIENTES
   ========================================================= */
function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasIngredient(recIng) {
  const target = normalizeText(recIng);
  if (!target) return false;
  return pantry.some((pItem) => {
    const p = normalizeText(pItem);
    return p && (p.includes(target) || target.includes(p));
  });
}

function getMissingIngredients(ingredients = []) {
  return ingredients.filter((ing) => !hasIngredient(ing));
}

function splitStepsIntoLines(stepsText) {
  if (!stepsText) return [];
  const byNewline = String(stepsText)
    .split(/\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byNewline.length > 1) return byNewline;
  return String(stepsText)
    .split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/* =========================================================
   4. APIS WEB (THEMEALDB + EXTRACTOR DE ENLACES)
   ========================================================= */
function mapMealDbToRecipe(meal) {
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

async function searchWebRecipes(query) {
  const q = (query || '').trim();
  if (!q) return [];
  try {
    const [byNameRes, byIngRes] = await Promise.all([
      fetch(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`),
      fetch(`https://www.themealdb.com/api/json/v1/1/filter.php?i=${encodeURIComponent(q)}`)
    ]);
    const byNameData = byNameRes.ok ? await byNameRes.json() : { meals: null };
    const byIngData = byIngRes.ok ? await byIngRes.json() : { meals: null };

    const seen = new Set();
    const results = [];

    (byNameData.meals || []).slice(0, 8).forEach((m) => {
      if (!seen.has(m.idMeal)) {
        seen.add(m.idMeal);
        results.push(mapMealDbToRecipe(m));
      }
    });

    const extraIds = (byIngData.meals || [])
      .map((m) => m.idMeal)
      .filter((id) => !seen.has(id))
      .slice(0, 4);

    if (extraIds.length > 0) {
      const details = await Promise.all(
        extraIds.map((id) =>
          fetch(`https://www.themealdb.com/api/json/v1/1/lookup.php?i=${id}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        )
      );
      details.forEach((d) => {
        if (d?.meals?.[0]) {
          results.push(mapMealDbToRecipe(d.meals[0]));
        }
      });
    }

    return results;
  } catch {
    return [];
  }
}

async function getRandomWebRecipe() {
  try {
    const res = await fetch('https://www.themealdb.com/api/json/v1/1/random.php');
    if (!res.ok) return null;
    const data = await res.json();
    return data?.meals?.[0] ? mapMealDbToRecipe(data.meals[0]) : null;
  } catch {
    return null;
  }
}

async function extractRecipeFromUrl() {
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

/* =========================================================
   5. APPLE SHORTCUTS & SINCRONIZACIÓN
   ========================================================= */
function getShortcutConfig() {
  try {
    return JSON.parse(localStorage.getItem('shortcut_config')) || {
      read: 'Sincronizar Foodie',
      write: 'Agregar Groceries'
    };
  } catch {
    return { read: 'Sincronizar Foodie', write: 'Agregar Groceries' };
  }
}

function loadShortcutConfigUI() {
  const cfg = getShortcutConfig();
  const readEl = document.getElementById('cfg-read-shortcut');
  const writeEl = document.getElementById('cfg-write-shortcut');
  const urlEl = document.getElementById('app-url-display');
  if (readEl) readEl.value = cfg.read || '';
  if (writeEl) writeEl.value = cfg.write || '';
  if (urlEl) urlEl.textContent = window.location.origin + window.location.pathname;
  updateSyncLabel();
}

function saveShortcutConfig() {
  const read = (document.getElementById('cfg-read-shortcut')?.value || '').trim();
  const write = (document.getElementById('cfg-write-shortcut')?.value || '').trim();
  localStorage.setItem('shortcut_config', JSON.stringify({ read, write }));
  showToast(t('toast_shortcuts_saved'));
}

function updateSyncLabel() {
  const el = document.getElementById('last-sync-label');
  if (!el) return;
  const last = localStorage.getItem('foodie_last_sync');
  el.textContent = last ? t('sync_last', last) : t('sync_never');
}

function runReadShortcut() {
  const cfg = getShortcutConfig();
  if (!cfg.read) {
    switchTab('ajustes');
    return;
  }
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(cfg.read)}`;
}

function sendMissingToReminders(items) {
  if (!items || !items.length) return;
  const cfg = getShortcutConfig();
  if (!cfg.write) {
    switchTab('ajustes');
    return;
  }
  const text = items.join('\n');
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(cfg.write)}&input=text&text=${encodeURIComponent(text)}`;
}

function copyAppUrl() {
  const base = window.location.origin + window.location.pathname;
  navigator.clipboard?.writeText(base);
  showToast(t('toast_copied'));
}

function parseIncomingUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const itemsParam = params.get('items');
  if (itemsParam) {
    const incoming = itemsParam
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (incoming.length > 0) {
      pantry = Array.from(new Set(incoming));
      localStorage.setItem('my_pantry', JSON.stringify(pantry));
      const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      localStorage.setItem('foodie_last_sync', now);
      updateSyncLabel();
    }
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

/* =========================================================
   6. RENDERIZADO DE HOME, RECETARIO Y GROCERIES UNIFICADOS
   ========================================================= */
function updateCatalogCountPill(countOverride = null) {
  const pill = document.getElementById('header-count-pill');
  if (!pill) return;

  if (currentView === 'cocinar') {
    const count = countOverride !== null ? countOverride : Number(pill.dataset.recCount || 0);
    pill.textContent = t('pill_recipes', count);
    pill.classList.remove('hidden');
  } else if (currentView === 'despensa') {
    pill.textContent = t('pill_groceries', pantry.length);
    pill.classList.remove('hidden');
  } else {
    pill.classList.add('hidden');
  }
}

async function renderProactiveHomeCard(recipes) {
  const container = document.getElementById('proactive-card');
  if (!container) return;

  if (recipes.length > 0 && pantry.length > 0) {
    const readyRec = recipes.find((r) => getMissingIngredients(r.ingredientes).length === 0);
    if (readyRec) {
      container.innerHTML = `
        <div class="white-card card-accent-orange" onclick="openRecipeDetail(${readyRec.id})" role="button" tabindex="0">
          <span class="recipe-cat">${escapeHtml(t('proactive_ready_tag'))}</span>
          <h3 class="card-heading">${escapeHtml(readyRec.nombre)}</h3>
          <p class="muted-text">${escapeHtml((readyRec.ingredientes || []).slice(0, 5).join(', '))}</p>
          <span class="recipe-cat">${escapeHtml(t('proactive_ready_btn'))}</span>
        </div>
      `;
      return;
    }
  }

  if (pantry.length > 0) {
    const seed = pantry[0];
    const webMatches = await searchWebRecipes(seed);
    if (webMatches.length > 0) {
      const idea = webMatches[0];
      window._homeProactiveWebIdea = idea;
      container.innerHTML = `
        <div class="white-card card-accent-orange" onclick="openRecipeDetailObject(window._homeProactiveWebIdea)" role="button" tabindex="0">
          <span class="recipe-cat">${escapeHtml(t('proactive_web_tag'))}</span>
          <h3 class="card-heading">${escapeHtml(idea.nombre)}</h3>
          <p class="muted-text">${escapeHtml(t('proactive_web_desc'))}</p>
          <span class="recipe-cat">${escapeHtml(t('proactive_web_btn'))}</span>
        </div>
      `;
      return;
    }
  }

  container.innerHTML = `
    <div class="white-card card-accent-orange" onclick="switchTab('despensa')" role="button" tabindex="0">
      <span class="recipe-cat">${escapeHtml(t('proactive_empty_tag'))}</span>
      <h3 class="card-heading">${escapeHtml(t('proactive_empty_title'))}</h3>
      <p class="muted-text">${escapeHtml(t('proactive_empty_desc'))}</p>
      <span class="recipe-cat">${escapeHtml(t('proactive_empty_btn'))}</span>
    </div>
  `;
}

function getCategoryGroupLabel(cat) {
  if (cat === 'Ensalada') return t('group_salad');
  if (cat === 'Postre') return t('group_dessert');
  return t('group_main');
}

function buildUnifiedRecipeRowHtml(rec, indexInWeb = -1) {
  const missing = getMissingIngredients(rec.ingredientes || []);
  const metaParts = [];
  if (rec.prepTime) metaParts.push(rec.prepTime);
  else if (rec.cookTime) metaParts.push(rec.cookTime);
  if (rec.servings) metaParts.push(rec.servings);

  const statusText = rec.isWeb
    ? t('web_badge')
    : (missing.length === 0 ? t('status_ready') : t('status_missing', missing.length));

  const subLine = [metaParts.join(' · '), statusText].filter(Boolean).join(' · ');

  const mediaHtml = rec.imagen
    ? `<img class="catalog-item-thumb" src="${escapeHtml(rec.imagen)}" alt="${escapeHtml(rec.nombre)}" loading="lazy" />`
    : `<div class="catalog-item-badge" aria-hidden="true">🍽️</div>`;

  const clickAttr = rec.isWeb
    ? `onclick="openRecipeDetailObject(webSearchResults[${indexInWeb}])"`
    : `onclick="openRecipeDetail(${rec.id})"`;

  return `
    <div class="catalog-item-card" ${clickAttr} role="button" tabindex="0">
      ${mediaHtml}
      <div class="catalog-item-body">
        <div class="catalog-item-title">${escapeHtml(rec.nombre)}</div>
        <div class="catalog-item-sub">${escapeHtml(subLine)}</div>
      </div>
    </div>
  `;
}

async function renderRecipes() {
  const listEl = document.getElementById('recipes-list');
  if (!listEl) return;

  const allRecipes = await getAllRecipes();
  const pill = document.getElementById('header-count-pill');
  if (pill) {
    pill.dataset.recCount = String(allRecipes.length);
    if (currentView === 'cocinar') updateCatalogCountPill(allRecipes.length);
  }

  const query = normalizeText(document.getElementById('rec-search')?.value || '');

  const filtered = allRecipes.filter((rec) => {
    const catMatch = currentFilter === 'todas' || (rec.categoria || 'Plato fuerte') === currentFilter;
    if (!catMatch) return false;
    if (!query) return true;
    const inName = normalizeText(rec.nombre).includes(query);
    const inIngs = (rec.ingredientes || []).some((i) => normalizeText(i).includes(query));
    return inName || inIngs;
  });

  const groupsOrder = ['Plato fuerte', 'Ensalada', 'Postre'];
  const grouped = { 'Plato fuerte': [], 'Ensalada': [], 'Postre': [] };

  filtered.forEach((rec) => {
    const key = groupsOrder.includes(rec.categoria) ? rec.categoria : 'Plato fuerte';
    grouped[key].push(rec);
  });

  let html = '';
  groupsOrder.forEach((catKey) => {
    const items = grouped[catKey];
    if (items.length > 0) {
      html += `
        <section>
          <div class="catalog-group-title">${escapeHtml(getCategoryGroupLabel(catKey))}</div>
          <div class="catalog-group-items">
            ${items.map((r) => buildUnifiedRecipeRowHtml(r)).join('')}
          </div>
        </section>
      `;
    }
  });

  if (isSearchingWeb) {
    html += `
      <section>
        <div class="catalog-group-title">${escapeHtml(t('group_web'))}</div>
        <div class="catalog-group-items">
          <div class="skeleton-card"></div>
          <div class="skeleton-card"></div>
        </div>
      </section>
    `;
  } else if (webSearchResults.length > 0) {
    html += `
      <section>
        <div class="catalog-group-title">${escapeHtml(t('group_web'))}</div>
        <div class="catalog-group-items">
          ${webSearchResults.map((r, idx) => buildUnifiedRecipeRowHtml(r, idx)).join('')}
        </div>
      </section>
    `;
  } else if (query && query !== webSearchQuery) {
    html += `
      <button type="button" class="chip full-btn" onclick="executeRecipeSearch()">
        ${escapeHtml(t('web_search_cta', document.getElementById('rec-search')?.value || ''))}
      </button>
    `;
  }

  if (!html) {
    html = `
      <div class="white-card empty-state-card">
        <h3 class="card-heading">${escapeHtml(t('no_recipes_title'))}</h3>
        <p class="muted-text">${escapeHtml(t('no_recipes_desc'))}</p>
      </div>
    `;
  }

  listEl.innerHTML = html;
}

function classifyPantryItem(item) {
  const n = normalizeText(item);
  if (/(pollo|chicken|carne|beef|res|cerdo|pork|pescado|fish|salmon|atun|tuna|huevo|egg|queso|cheese|leche|milk|yogur|yogurt|crema|mantequilla|butter|jamon|tocino|bacon)/.test(n)) {
    return { group: 'fresh', emoji: '🥩' };
  }
  if (/(tomate|tomato|jitomate|cebolla|onion|ajo|garlic|papa|potato|zanahoria|carrot|pepino|cucumber|lechuga|lettuce|espinaca|spinach|limon|lemon|lime|manzana|apple|platano|banana|aguacate|avocado|chile|pepper|brocoli|broccoli)/.test(n)) {
    return { group: 'produce', emoji: '🥬' };
  }
  return { group: 'dry', emoji: '🧺' };
}

function renderPantry() {
  const container = document.getElementById('pantry-grouped-list');
  if (!container) return;

  if (currentView === 'despensa') {
    updateCatalogCountPill();
  }

  const query = normalizeText(document.getElementById('pantry-search')?.value || '');
  const filtered = pantry
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => !query || normalizeText(item).includes(query));

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="white-card empty-state-card">
        <h3 class="card-heading">${escapeHtml(t('no_pantry_title'))}</h3>
        <p class="muted-text">${escapeHtml(t('no_pantry_desc'))}</p>
      </div>
    `;
    return;
  }

  const groups = {
    fresh: { label: t('pantry_group_fresh'), items: [] },
    produce: { label: t('pantry_group_produce'), items: [] },
    dry: { label: t('pantry_group_dry'), items: [] }
  };

  filtered.forEach(({ item, idx }) => {
    const info = classifyPantryItem(item);
    groups[info.group].items.push({ item, idx, emoji: info.emoji });
  });

  let html = '';
  ['fresh', 'produce', 'dry'].forEach((gKey) => {
    const g = groups[gKey];
    if (g.items.length > 0) {
      html += `
        <section>
          <div class="catalog-group-title">${escapeHtml(g.label)}</div>
          <div class="catalog-group-items">
            ${g.items.map(({ item, idx, emoji }) => `
              <div class="catalog-item-card" onclick="removePantry(${idx})" role="button" tabindex="0">
                <div class="catalog-item-badge" aria-hidden="true">${emoji}</div>
                <div class="catalog-item-body">
                  <div class="catalog-item-title">${escapeHtml(item)}</div>
                  <div class="catalog-item-sub">${escapeHtml(t('pantry_tap_remove'))}</div>
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      `;
    }
  });

  container.innerHTML = html;
}

function focusManualPantry() {
  const input = document.getElementById('manual-ing');
  if (!input) return;
  input.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => input.focus(), 220);
}

function addManualPantry() {
  const input = document.getElementById('manual-ing');
  const val = (input?.value || '').trim();
  if (!val) return;
  if (!pantry.some((p) => normalizeText(p) === normalizeText(val))) {
    pantry.unshift(val);
    localStorage.setItem('my_pantry', JSON.stringify(pantry));
  }
  input.value = '';
  showToast(t('toast_pantry_added', val));
  refreshAll();
}

function removePantry(index) {
  const removed = pantry[index];
  if (removed === undefined) return;
  pantry.splice(index, 1);
  localStorage.setItem('my_pantry', JSON.stringify(pantry));
  showToast(t('toast_pantry_removed', removed));
  refreshAll();
}

/* =========================================================
   7. BÚSQUEDA Y FILTROS EN RECETARIO Y HOME
   ========================================================= */
function setFilter(cat, btnEl) {
  currentFilter = cat;
  document.querySelectorAll('#view-cocinar .seg-btn').forEach((b) => b.classList.remove('active'));
  if (btnEl) {
    btnEl.classList.add('active');
  } else {
    const target = document.querySelector(`#view-cocinar .seg-btn[data-cat="${cat}"]`);
    target?.classList.add('active');
  }
  renderRecipes();
}

function cycleCategoryFilter() {
  const order = ['todas', 'Plato fuerte', 'Ensalada', 'Postre'];
  const nextIdx = (order.indexOf(currentFilter) + 1) % order.length;
  setFilter(order[nextIdx]);
}

async function executeRecipeSearch() {
  const rawQuery = (document.getElementById('rec-search')?.value || '').trim();
  if (!rawQuery) {
    webSearchResults = [];
    webSearchQuery = '';
    renderRecipes();
    return;
  }

  webSearchQuery = normalizeText(rawQuery);
  isSearchingWeb = true;
  renderRecipes();

  webSearchResults = await searchWebRecipes(rawQuery);
  isSearchingWeb = false;
  renderRecipes();
}

function searchFromHome() {
  const q = (document.getElementById('home-search')?.value || '').trim();
  const recInput = document.getElementById('rec-search');
  if (recInput) recInput.value = q;
  switchTab('cocinar');
  if (q) executeRecipeSearch();
}

function quickFilter(term, goToRecipes = false) {
  const recInput = document.getElementById('rec-search');
  if (recInput) recInput.value = term;
  if (goToRecipes) switchTab('cocinar');
  executeRecipeSearch();
}

async function surpriseRecipe() {
  const localRecipes = await getAllRecipes();
  const webIdea = await getRandomWebRecipe();
  if (webIdea) {
    openRecipeDetailObject(webIdea);
    return;
  }
  if (localRecipes.length > 0) {
    const pick = localRecipes[Math.floor(Math.random() * localRecipes.length)];
    openRecipeDetail(pick.id);
  }
}

/* =========================================================
   8. VISTA PÓSTER DE RECETA & MODO COCINA
   ========================================================= */
function setCookingModeState(active) {
  isCookingMode = Boolean(active);
  const page = document.getElementById('view-receta');
  const btn = document.getElementById('cooking-mode-btn');
  page?.classList.toggle('cooking-active', isCookingMode);
  btn?.classList.toggle('active', isCookingMode);
  if (btn) {
    const span = btn.querySelector('span');
    if (span) span.textContent = isCookingMode ? t('btn_cooking_active') : t('btn_cooking_mode');
  }
}

function toggleCookingMode() {
  setCookingModeState(!isCookingMode);
}

async function openRecipeDetail(id) {
  const rec = await getRecipeById(id);
  if (rec) openRecipeDetailObject(rec);
}

function openRecipeDetailObject(rec) {
  if (!rec) return;
  currentDetailRecipe = rec;
  setCookingModeState(false);

  const imgBox = document.getElementById('detail-rec-img');
  if (imgBox) {
    imgBox.innerHTML = rec.imagen
      ? `<img class="poster-hero-img" src="${escapeHtml(rec.imagen)}" alt="${escapeHtml(rec.nombre)}" />`
      : `<div class="poster-hero-placeholder"><svg width="64" height="64" viewBox="0 0 24 24"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" y1="17" x2="18" y2="17"/></svg></div>`;
  }

  document.getElementById('detail-rec-cat').textContent = rec.isWeb
    ? t('web_badge')
    : (rec.categoria || 'RECETA').toUpperCase();
  document.getElementById('detail-rec-title').textContent = rec.nombre || '';

  const metaItems = [];
  if (rec.servings) metaItems.push(t('detail_servings', rec.servings));
  if (rec.prepTime) metaItems.push(t('detail_prep', rec.prepTime));
  if (rec.cookTime) metaItems.push(t('detail_cook', rec.cookTime));
  if (rec.restTime) metaItems.push(t('detail_rest', rec.restTime));

  const metaEl = document.getElementById('detail-rec-meta-line');
  if (metaEl) {
    metaEl.innerHTML = metaItems
      .map((m) => `<span>${escapeHtml(m)}</span>`)
      .join('<span class="poster-meta-sep">•</span>');
  }

  const missing = getMissingIngredients(rec.ingredientes || []);
  const quickRow = document.getElementById('detail-quick-actions');
  if (quickRow) {
    quickRow.innerHTML = `
      ${rec.isWeb ? `
        <button type="button" class="poster-quick-btn" onclick="saveCurrentWebRecipe()">
          <svg width="20" height="20" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
          <span>${escapeHtml(t('qa_save'))}</span>
        </button>
      ` : ''}
      ${missing.length > 0 ? `
        <button type="button" class="poster-quick-btn" onclick="sendMissingToReminders(getMissingIngredients(currentDetailRecipe.ingredientes))">
          <svg width="20" height="20" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18"/></svg>
          <span>${escapeHtml(t('qa_groceries'))} (${missing.length})</span>
        </button>
      ` : ''}
      <button type="button" class="poster-quick-btn" onclick="shareCurrentRecipe()">
        <svg width="20" height="20" viewBox="0 0 24 24"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
        <span>${escapeHtml(t('qa_share'))}</span>
      </button>
    `;
  }

  const statusEl = document.getElementById('detail-rec-status');
  if (statusEl) {
    statusEl.innerHTML = missing.length === 0
      ? `<div class="status-pill ok" style="display:inline-block;margin-bottom:10px;">${escapeHtml(t('detail_ready'))}</div>`
      : `<div class="alert-missing" style="margin-bottom:12px;">${escapeHtml(t('detail_missing', missing.join(', ')))}</div>`;
  }

  const introEl = document.getElementById('detail-rec-intro');
  if (introEl) {
    if (rec.intro) {
      introEl.textContent = rec.intro;
      introEl.classList.remove('hidden');
    } else {
      introEl.classList.add('hidden');
    }
  }

  const ingsEl = document.getElementById('detail-rec-ings');
  if (ingsEl) {
    const tags = (rec.ingredientes || []).map((ing) => {
      const ok = hasIngredient(ing);
      return `<span class="ing-tag ${ok ? 'have' : 'need'}" onclick="this.classList.toggle('checked')">${escapeHtml(ing)}</span>`;
    }).join('');
    ingsEl.innerHTML = `<div class="modal-subhead">${escapeHtml(t('detail_ings'))}</div><div>${tags}</div>`;
  }

  const stepsEl = document.getElementById('detail-rec-steps');
  if (stepsEl) {
    const lines = splitStepsIntoLines(rec.pasos);
    const stepsHtml = lines
      .map((line, i) => `<div class="step-line" onclick="this.classList.toggle('checked')"><strong>${i + 1}.</strong> ${escapeHtml(line.replace(/^\d+[\.\)]\s*/, ''))}</div>`)
      .join('');
    stepsEl.innerHTML = `<div class="modal-subhead">${escapeHtml(t('detail_steps'))}</div>${stepsHtml}`;
  }

  const notesCard = document.getElementById('detail-notes-card');
  const notesText = document.getElementById('detail-rec-notes');
  if (notesCard && notesText) {
    if (rec.notas) {
      notesText.textContent = rec.notas;
      notesCard.classList.remove('hidden');
    } else {
      notesCard.classList.add('hidden');
    }
  }

  const actionsEl = document.getElementById('detail-actions');
  if (actionsEl) {
    let actHtml = '';
    if (missing.length > 0) {
      actHtml += `<button type="button" class="btn-send-missing" onclick="sendMissingToReminders(getMissingIngredients(currentDetailRecipe.ingredientes))">${escapeHtml(t('btn_send_missing', missing.length))}</button>`;
    }
    if (rec.isWeb) {
      actHtml += `<button type="button" class="orange-btn full-btn" onclick="saveCurrentWebRecipe()">${escapeHtml(t('btn_save_from_web'))}</button>`;
      actHtml += `<button type="button" class="chip full-btn" onclick="surpriseRecipe()">${escapeHtml(t('btn_another_idea'))}</button>`;
    } else {
      actHtml += `<button type="button" class="btn-danger-outline" onclick="deleteCurrentRecipe()">${escapeHtml(t('btn_delete_rec'))}</button>`;
    }
    actionsEl.innerHTML = actHtml;
  }

  switchTab('receta');
}

async function saveCurrentWebRecipe() {
  if (!currentDetailRecipe) return;
  const copy = { ...currentDetailRecipe };
  delete copy.id;
  delete copy.isWeb;
  const newId = await addRecipeToDB(copy);
  showToast(t('toast_saved'));
  await refreshAll();
  openRecipeDetail(newId);
}

async function deleteCurrentRecipe() {
  if (!currentDetailRecipe || currentDetailRecipe.isWeb) return;
  if (!confirm(t('confirm_delete'))) return;
  await deleteRecipeFromDB(currentDetailRecipe.id);
  showToast(t('toast_deleted'));
  await refreshAll();
  goBack();
}

function shareCurrentRecipe() {
  if (!currentDetailRecipe) return;
  const text = `${currentDetailRecipe.nombre}\n\n${(currentDetailRecipe.ingredientes || []).join(', ')}\n\n${currentDetailRecipe.pasos || ''}`;
  if (navigator.share) {
    navigator.share({ title: currentDetailRecipe.nombre, text }).catch(() => {});
  } else {
    navigator.clipboard?.writeText(text);
    showToast(t('toast_shared'));
  }
}

/* =========================================================
   9. GUARDAR RECETA MANUAL Y RESPALDOS JSON
   ========================================================= */
async function saveRecipe() {
  const nombre = (document.getElementById('rec-name')?.value || '').trim();
  if (!nombre) return;

  const nueva = {
    nombre,
    categoria: document.getElementById('rec-cat')?.value || 'Plato fuerte',
    intro: (document.getElementById('rec-intro')?.value || '').trim(),
    servings: (document.getElementById('rec-servings')?.value || '').trim(),
    prepTime: (document.getElementById('rec-prep')?.value || '').trim(),
    cookTime: (document.getElementById('rec-cook')?.value || '').trim(),
    restTime: (document.getElementById('rec-rest')?.value || '').trim(),
    ingredientes: (document.getElementById('rec-ing')?.value || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    pasos: (document.getElementById('rec-steps')?.value || '').trim(),
    notas: (document.getElementById('rec-notes')?.value || '').trim(),
    imagen: ''
  };

  await addRecipeToDB(nueva);

  ['rec-name', 'rec-intro', 'rec-servings', 'rec-prep', 'rec-cook', 'rec-rest', 'rec-ing', 'rec-steps', 'rec-notes', 'import-recipe-url']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });

  showToast(t('toast_saved'));
  await refreshAll();
  switchTab('cocinar');
}

async function exportDB() {
  const recipes = await getAllRecipes();
  const blob = new Blob([JSON.stringify(recipes, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `foodie-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

async function importDB(event) {
  const file = event.target?.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const list = JSON.parse(text);
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const copy = { ...item };
      delete copy.id;
      await addRecipeToDB(copy);
    }
    showToast(t('toast_imported', list.length));
    refreshAll();
  } catch {
    // Archivo JSON inválido
  } finally {
    event.target.value = '';
  }
}

/* =========================================================
   10. NAVEGACIÓN NATIVA ESTILO iOS (PUSH / POP + EDGE SWIPE)
   ========================================================= */
const viewStack = ['home'];
const scrollPositions = {};
let isAnimatingTransition = false;

function getPreviousView() {
  return viewStack.length > 1 ? viewStack[viewStack.length - 2] : 'home';
}

function updateHeaderForView(tab) {
  const backBtn = document.getElementById('back-btn');
  const subtitle = document.getElementById('top-subtitle');
  const isCatalog = tab === 'cocinar' || tab === 'despensa';

  document.body.classList.toggle('viewing-recipe-poster', tab === 'receta');
  document.body.classList.toggle('viewing-catalog', isCatalog);

  if (tab === 'home') {
    backBtn?.classList.add('hidden');
    subtitle?.classList.remove('hidden');
  } else {
    backBtn?.classList.remove('hidden');
    subtitle?.classList.add('hidden');
  }

  updateCatalogCountPill();
}

function cleanupTransitionClasses(el) {
  if (!el) return;
  el.classList.remove('view-transitioning', 'view-underlay', 'ios-ease', 'dragging');
  el.style.transform = '';
  el.style.opacity = '';
  el.style.removeProperty('--underlay-dim');
}

function switchTab(tab, direction = 'forward') {
  if (tab === currentView || isAnimatingTransition) return;

  if (currentView === 'receta' && tab !== 'receta') {
    setCookingModeState(false);
  }

  const fromView = currentView;
  const fromEl = document.getElementById('view-' + fromView);
  const toEl = document.getElementById('view-' + tab);
  if (!fromEl || !toEl) return;

  scrollPositions[fromView] = window.scrollY;

  if (direction === 'back') {
    if (viewStack.length > 1) viewStack.pop();
  } else {
    if (tab === 'home') {
      viewStack.length = 0;
      viewStack.push('home');
    } else if (viewStack[viewStack.length - 1] !== tab) {
      viewStack.push(tab);
    }
  }

  isAnimatingTransition = true;
  currentView = tab;
  applyTranslations();
  updateHeaderForView(tab);

  const targetScroll = direction === 'back' ? (scrollPositions[tab] || 0) : 0;

  if (direction === 'forward') {
    fromEl.classList.add('view-underlay');
    fromEl.style.transform = 'translate3d(0, 0, 0)';
    fromEl.style.setProperty('--underlay-dim', '0');

    toEl.classList.remove('hidden');
    toEl.classList.add('view-transitioning');
    toEl.style.transform = 'translate3d(100%, 0, 0)';

    toEl.getBoundingClientRect();

    requestAnimationFrame(() => {
      fromEl.classList.add('ios-ease');
      toEl.classList.add('ios-ease');
      fromEl.style.transform = 'translate3d(-28%, 0, 0)';
      fromEl.style.setProperty('--underlay-dim', '0.18');
      toEl.style.transform = 'translate3d(0, 0, 0)';
    });
  } else {
    toEl.classList.remove('hidden');
    toEl.classList.add('view-underlay');
    toEl.style.transform = 'translate3d(-28%, 0, 0)';
    toEl.style.setProperty('--underlay-dim', '0.18');

    fromEl.classList.add('view-transitioning');
    fromEl.style.transform = 'translate3d(0, 0, 0)';

    fromEl.getBoundingClientRect();

    requestAnimationFrame(() => {
      fromEl.classList.add('ios-ease');
      toEl.classList.add('ios-ease');
      fromEl.style.transform = 'translate3d(100%, 0, 0)';
      toEl.style.transform = 'translate3d(0, 0, 0)';
      toEl.style.setProperty('--underlay-dim', '0');
    });
  }

  setTimeout(() => {
    fromEl.classList.add('hidden');
    cleanupTransitionClasses(fromEl);
    cleanupTransitionClasses(toEl);
    window.scrollTo({ top: targetScroll, behavior: 'instant' });
    isAnimatingTransition = false;
  }, 390);
}

function goBack() {
  const target = getPreviousView();
  switchTab(target, 'back');
}

/* Gesto interactivo Edge Swipe */
let touchStartX = 0;
let touchStartY = 0;
let touchLastX = 0;
let touchStartTime = 0;
let isEdgeSwiping = false;

document.addEventListener('touchstart', (e) => {
  if (isAnimatingTransition || currentView === 'home') return;
  const touch = e.touches[0];
  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
  touchLastX = touchStartX;
  touchStartTime = performance.now();
  isEdgeSwiping = false;
}, { passive: true });

document.addEventListener('touchmove', (e) => {
  if (isAnimatingTransition || currentView === 'home') return;
  const touch = e.touches[0];
  const dx = touch.clientX - touchStartX;
  const dy = touch.clientY - touchStartY;

  if (!isEdgeSwiping) {
    if (touchStartX <= 48 && dx > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      isEdgeSwiping = true;
      const prevTab = getPreviousView();
      const activeEl = document.getElementById('view-' + currentView);
      const prevEl = document.getElementById('view-' + prevTab);

      prevEl.classList.remove('hidden');
      prevEl.classList.add('view-underlay', 'dragging');
      activeEl.classList.add('view-transitioning', 'dragging');
    } else {
      return;
    }
  }

  touchLastX = touch.clientX;
  const progress = Math.min(1, Math.max(0, dx / window.innerWidth));
  const prevTab = getPreviousView();
  const activeEl = document.getElementById('view-' + currentView);
  const prevEl = document.getElementById('view-' + prevTab);

  activeEl.style.transform = `translate3d(${Math.max(0, dx)}px, 0, 0)`;
  prevEl.style.transform = `translate3d(${-28 * (1 - progress)}%, 0, 0)`;
  prevEl.style.setProperty('--underlay-dim', `${0.18 * (1 - progress)}`);
}, { passive: true });

document.addEventListener('touchend', () => {
  if (!isEdgeSwiping) return;
  isEdgeSwiping = false;

  const dx = touchLastX - touchStartX;
  const elapsed = Math.max(1, performance.now() - touchStartTime);
  const velocity = dx / elapsed;
  const shouldComplete = dx > window.innerWidth * 0.35 || velocity > 0.45;

  const prevTab = getPreviousView();
  const activeEl = document.getElementById('view-' + currentView);
  const prevEl = document.getElementById('view-' + prevTab);

  isAnimatingTransition = true;
  activeEl.classList.remove('dragging');
  prevEl.classList.remove('dragging');
  activeEl.classList.add('ios-ease');
  prevEl.classList.add('ios-ease');

  if (shouldComplete) {
    if (currentView === 'receta') setCookingModeState(false);
    if (viewStack.length > 1) viewStack.pop();
    const targetScroll = scrollPositions[prevTab] || 0;

    currentView = prevTab;
    applyTranslations();
    updateHeaderForView(prevTab);

    activeEl.style.transform = 'translate3d(100%, 0, 0)';
    prevEl.style.transform = 'translate3d(0, 0, 0)';
    prevEl.style.setProperty('--underlay-dim', '0');

    setTimeout(() => {
      activeEl.classList.add('hidden');
      cleanupTransitionClasses(activeEl);
      cleanupTransitionClasses(prevEl);
      window.scrollTo({ top: targetScroll, behavior: 'instant' });
      isAnimatingTransition = false;
    }, 390);
  } else {
    activeEl.style.transform = 'translate3d(0, 0, 0)';
    prevEl.style.transform = 'translate3d(-28%, 0, 0)';
    prevEl.style.setProperty('--underlay-dim', '0.18');

    setTimeout(() => {
      prevEl.classList.add('hidden');
      cleanupTransitionClasses(activeEl);
      cleanupTransitionClasses(prevEl);
      isAnimatingTransition = false;
    }, 390);
  }
}, { passive: true });

/* =========================================================
   11. REFRESCO GENERAL & ARRANQUE
   ========================================================= */
async function refreshAll() {
  const recipes = await getAllRecipes();
  const recCountEl = document.getElementById('card-rec-count');
  const panCountEl = document.getElementById('card-pan-count');
  const statsEl = document.getElementById('home-stats');

  if (recCountEl) recCountEl.textContent = recipes.length;
  if (panCountEl) panCountEl.textContent = pantry.length;
  if (statsEl) statsEl.textContent = t('stats_fmt', recipes.length, pantry.length);

  renderPantry();
  await renderRecipes();
  await renderProactiveHomeCard(recipes);
}

window.addEventListener('DOMContentLoaded', async () => {
  parseIncomingUrlParams();
  loadShortcutConfigUI();
  applyTranslations();
  updateHeaderForView(currentView);
  await refreshAll();
});
