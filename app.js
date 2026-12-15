let db;
let pantry = JSON.parse(localStorage.getItem('my_pantry') || '[]');
let currentFilter = 'todas';
let currentView = 'home';
let isIngredientSearch = false;
let webRecipesCache = {};
let wakeLockSentinel = null;
let isCookingMode = false;
let toastTimer = null;

let shortcutConfig = JSON.parse(localStorage.getItem('shortcut_config') || JSON.stringify({
  readName: "",
  writeName: "",
  lastSync: null
}));

// 1. Sistema de Idioma Automático + Manual (ES / EN)
const browserLang = (navigator.language || 'es').toLowerCase().startsWith('en') ? 'en' : 'es';
let currentLang = localStorage.getItem('foodie_lang') || browserLang;

const I18N = {
  es: {
    subtitle: "GROCERIES & RECETARIO",
    title_home: "Foodie",
    title_cocinar: "Recetario",
    title_agregar: "Nueva Receta",
    title_despensa: "Groceries",
    title_ajustes: "Ajustes",
    hero_badge: "BUSCADOR LOCAL & WEB",
    hero_title: "¿Qué quieres cocinar?",
    hero_desc: "Busca por platillo o ingrediente en tu recetario guardado y en Internet sin salir de la app.",
    hero_placeholder: "Ej. pollo, pasta, tacos, ensalada...",
    btn_search: "Buscar",
    chip_chicken: "Pollo",
    chip_pasta: "Pasta",
    chip_beef: "Carne",
    chip_salad: "Ensalada",
    chip_surprise: "Sorpréndeme",
    sec_explore: "Explorar",
    nav_recipes: "Recetario",
    nav_recipes_sub: "Explorar guardadas y agregar nuevas",
    nav_groceries: "Groceries",
    nav_groceries_sub: "ingredientes disponibles en casa",
    rec_placeholder: "Buscar platillo o ingrediente...",
    cat_all: "Todas",
    cat_salad: "Ensalada",
    cat_main: "Fuerte",
    cat_dessert: "Postre",
    btn_new: "+ Nueva",
    ext_tag: "EXTRACTOR DE ARTÍCULO WEB",
    ext_title: "Importar desde enlace",
    ext_desc: "Pega el enlace de cualquier blog de cocina para extraer ingredientes y pasos dentro de la app.",
    btn_extract: "Extraer",
    form_title: "Guardar en Recetario",
    form_name: "Nombre del platillo (ej. Pollo al limón)",
    form_ing: "Ingredientes separados por coma",
    form_steps: "Pasos de preparación",
    btn_save_rec: "Guardar Receta",
    groc_title: "Ingredientes disponibles",
    groc_desc: "Toca un ingrediente para quitarlo o añade lo que tienes disponible en casa.",
    groc_placeholder: "Añadir ingrediente...",
    btn_add: "Añadir",
    set_lang_title: "Idioma / Language",
    set_lang_desc: "Detectado automáticamente desde tu dispositivo, pero puedes cambiarlo manualmente.",
    set_conn_title: "Conexiones · Apple Shortcuts",
    set_read_lbl: "1. Atajo de Lectura (Lee Groceries y abre Foodie)",
    set_write_lbl: "2. Atajo de Escritura (Anota faltantes en Groceries)",
    btn_test: "Probar",
    btn_save_shortcuts: "Guardar nombres de Atajos",
    set_url_title: "Enlace de Conexión",
    set_url_desc: "Usa esta URL en tu atajo de lectura seguido de ?items=",
    btn_copy_url: "Copiar enlace base",
    set_backup_title: "Datos y Respaldo Local",
    set_backup_desc: "Exporta o restaura las recetas guardadas en tu dispositivo en formato JSON.",
    btn_export: "Exportar JSON",
    btn_import: "Importar JSON",
    sug_empty_tag: "SUGERENCIA INTELIGENTE",
    sug_empty_title: "Agrega tus ingredientes en casa",
    sug_empty_desc: "Cuando registres lo que tienes en Groceries, te sugeriré automáticamente platillos que puedas preparar al 100%.",
    sug_empty_btn: "+ Añadir ingredientes a Groceries",
    sug_ready_tag: "✓ PUEDES PREPARAR HOY CON GROCERIES",
    sug_ready_desc: "Tienes todos los ingredientes:",
    sug_ready_btn: "Ver receta completa",
    sug_web_tag: "💡 IDEA CON TU INGREDIENTE:",
    sug_web_btn: "Leer artículo",
    status_ready: "¡Lista!",
    status_missing: "Faltan",
    btn_read: "Leer receta",
    btn_read_article: "Leer artículo completo",
    btn_save: "+ Guardar",
    btn_delete: "Eliminar",
    web_results: "Resultados en la Web",
    tap_to_read: "Toca para leer",
    btn_cooking_mode: "Modo Cocina",
    cooking_on: "Modo Cocina activo · Pantalla encendida",
    cooking_off: "Modo Cocina desactivado",
    toast_saved_rec: "Receta guardada en el recetario",
    toast_deleted_rec: "Receta eliminada",
    toast_copied: "Enlace copiado al portapapeles",
    toast_saved_cfg: "Configuración guardada",
    toast_imported: "Recetas importadas correctamente",
    toast_exported: "Respaldo JSON descargado",
    toast_invalid_url: "Pega un enlace válido con http:// o https://",
    toast_extracted: "¡Artículo extraído! Revisa y guarda",
    toast_partial_extracted: "Título extraído. Completa los ingredientes",
    toast_extract_blocked: "Este sitio bloqueó la lectura automática",
    toast_load_error: "No se pudo cargar la receta",
    toast_missing_fields: "Escribe el nombre y al menos un ingrediente",
    toast_missing_hint: "Configura tu Atajo de escritura en Ajustes para enviar faltantes a Groceries"
  },
  en: {
    subtitle: "GROCERIES & COOKBOOK",
    title_home: "Foodie",
    title_cocinar: "Cookbook",
    title_agregar: "New Recipe",
    title_despensa: "Groceries",
    title_ajustes: "Settings",
    hero_badge: "LOCAL & WEB SEARCH",
    hero_title: "What do you want to cook?",
    hero_desc: "Search by dish or ingredient in your saved cookbook and on the web without leaving the app.",
    hero_placeholder: "E.g. chicken, pasta, tacos, salad...",
    btn_search: "Search",
    chip_chicken: "Chicken",
    chip_pasta: "Pasta",
    chip_beef: "Beef",
    chip_salad: "Salad",
    chip_surprise: "Surprise me",
    sec_explore: "Explore",
    nav_recipes: "Cookbook",
    nav_recipes_sub: "Browse saved and add new ones",
    nav_groceries: "Groceries",
    nav_groceries_sub: "available ingredients at home",
    rec_placeholder: "Search dish or ingredient...",
    cat_all: "All",
    cat_salad: "Salad",
    cat_main: "Main",
    cat_dessert: "Dessert",
    btn_new: "+ New",
    ext_tag: "WEB ARTICLE EXTRACTOR",
    ext_title: "Import from link",
    ext_desc: "Paste any cooking blog link to extract ingredients and steps right inside the app.",
    btn_extract: "Extract",
    form_title: "Save to Cookbook",
    form_name: "Dish name (e.g. Lemon Garlic Chicken)",
    form_ing: "Ingredients separated by comma",
    form_steps: "Preparation steps",
    btn_save_rec: "Save Recipe",
    groc_title: "Available ingredients",
    groc_desc: "Tap an ingredient to remove it or add what you have at home.",
    groc_placeholder: "Add ingredient...",
    btn_add: "Add",
    set_lang_title: "Language / Idioma",
    set_lang_desc: "Automatically detected from your device, or switch manually below.",
    set_conn_title: "Connections · Apple Shortcuts",
    set_read_lbl: "1. Read Shortcut (Reads Groceries & opens Foodie)",
    set_write_lbl: "2. Write Shortcut (Adds missing items to Groceries)",
    btn_test: "Test",
    btn_save_shortcuts: "Save Shortcut Names",
    set_url_title: "Connection Link",
    set_url_desc: "Use this URL in your read shortcut followed by ?items=",
    btn_copy_url: "Copy base link",
    set_backup_title: "Local Data & Backup",
    set_backup_desc: "Export or restore your locally saved recipes in JSON format.",
    btn_export: "Export JSON",
    btn_import: "Import JSON",
    sug_empty_tag: "SMART SUGGESTION",
    sug_empty_title: "Add your ingredients at home",
    sug_empty_desc: "Once you add items to Groceries, I will proactively suggest dishes you can cook 100%.",
    sug_empty_btn: "+ Add ingredients to Groceries",
    sug_ready_tag: "✓ READY TO COOK TODAY",
    sug_ready_desc: "You have all ingredients:",
    sug_ready_btn: "Read full recipe",
    sug_web_tag: "💡 IDEA WITH YOUR INGREDIENT:",
    sug_web_btn: "Read article",
    status_ready: "Ready!",
    status_missing: "Missing",
    btn_read: "Read recipe",
    btn_read_article: "Read full article",
    btn_save: "+ Save",
    btn_delete: "Delete",
    web_results: "Web Results",
    tap_to_read: "Tap to read",
    btn_cooking_mode: "Cooking Mode",
    cooking_on: "Cooking Mode on · Screen stays awake",
    cooking_off: "Cooking Mode off",
    toast_saved_rec: "Recipe saved to Cookbook",
    toast_deleted_rec: "Recipe deleted",
    toast_copied: "Link copied to clipboard",
    toast_saved_cfg: "Settings saved",
    toast_imported: "Recipes imported successfully",
    toast_exported: "JSON backup downloaded",
    toast_invalid_url: "Paste a valid URL starting with http:// or https://",
    toast_extracted: "Article extracted! Review and save",
    toast_partial_extracted: "Title extracted. Please complete ingredients",
    toast_extract_blocked: "This site blocked automatic reading",
    toast_load_error: "Could not load recipe",
    toast_missing_fields: "Enter dish name and at least one ingredient",
    toast_missing_hint: "Set up your Write Shortcut in Settings to send missing items to Groceries"
  }
};

function t(key) {
  return I18N[currentLang]?.[key] || I18N.es[key] || key;
}

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;

  clearTimeout(toastTimer);
  toast.innerText = message;
  toast.classList.remove('hidden');

  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 2600);
}

function setLanguage(lang) {
  currentLang = lang;
  localStorage.setItem('foodie_lang', lang);
  applyTranslations();
  refreshAll();
}

function applyTranslations() {
  document.documentElement.lang = currentLang;

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (I18N[currentLang][key]) el.innerText = I18N[currentLang][key];
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (I18N[currentLang][key]) el.placeholder = I18N[currentLang][key];
  });

  const btnEs = document.getElementById('lang-es');
  const btnEn = document.getElementById('lang-en');
  if (btnEs && btnEn) {
    btnEs.classList.toggle('active', currentLang === 'es');
    btnEn.classList.toggle('active', currentLang === 'en');
  }

  const titleMap = {
    home: t('title_home'),
    cocinar: t('title_cocinar'),
    agregar: t('title_agregar'),
    despensa: t('title_despensa'),
    ajustes: t('title_ajustes')
  };
  document.getElementById('page-title').innerText = titleMap[currentView] || 'Foodie';
}

const ES_TO_EN = {
  pollo: 'chicken',
  carne: 'beef',
  res: 'beef',
  cerdo: 'pork',
  pescado: 'fish',
  camaron: 'shrimp',
  camarones: 'shrimp',
  arroz: 'rice',
  pasta: 'pasta',
  ensalada: 'salad',
  huevo: 'egg',
  huevos: 'egg',
  papa: 'potato',
  papas: 'potato',
  tomate: 'tomato',
  queso: 'cheese',
  chocolate: 'chocolate',
  postre: 'cake',
  tacos: 'tacos',
  sopa: 'soup'
};

const STARTER_RECIPES_ES = [
  {
    name: "Pollo al limón y ajo",
    category: "Plato fuerte",
    ingredients: ["pollo", "limón", "ajo", "aceite de oliva", "sal"],
    steps: "1. Sazona las pechugas de pollo con ajo picado, jugo de limón y sal.\n2. Cocina a la plancha 6 minutos por lado hasta dorar."
  },
  {
    name: "Pasta cremosa con ajo",
    category: "Plato fuerte",
    ingredients: ["pasta", "ajo", "mantequilla", "queso parmesano", "crema"],
    steps: "1. Hierve la pasta al dente.\n2. Derrite mantequilla con ajo, agrega crema y queso, y mezcla con la pasta."
  },
  {
    name: "Ensalada fresca de pollo",
    category: "Ensalada",
    ingredients: ["lechuga", "pollo", "tomate", "pepino", "limón"],
    steps: "1. Corta la lechuga, el tomate y el pepino.\n2. Agrega pollo desmenuzado y adereza con limón y aceite."
  },
  {
    name: "Tacos de carne asada",
    category: "Plato fuerte",
    ingredients: ["carne", "tortillas", "cebolla", "cilantro", "limón"],
    steps: "1. Asa la carne sazonada al gusto y pícala en trozos.\n2. Sirve en tortillas calientes con cebolla, cilantro y limón."
  }
];

const STARTER_RECIPES_EN = [
  {
    name: "Lemon Garlic Chicken",
    category: "Plato fuerte",
    ingredients: ["chicken", "lemon", "garlic", "olive oil", "salt"],
    steps: "1. Season chicken breasts with minced garlic, lemon juice, and salt.\n2. Pan-sear for 6 minutes per side until golden."
  },
  {
    name: "Creamy Garlic Pasta",
    category: "Plato fuerte",
    ingredients: ["pasta", "garlic", "butter", "parmesan cheese", "cream"],
    steps: "1. Boil pasta until al dente.\n2. Melt butter with garlic, stir in cream and cheese, then toss with pasta."
  },
  {
    name: "Fresh Chicken Salad",
    category: "Ensalada",
    ingredients: ["lettuce", "chicken", "tomato", "cucumber", "lemon"],
    steps: "1. Chop lettuce, tomato, and cucumber.\n2. Top with shredded chicken and dress with lemon and olive oil."
  },
  {
    name: "Carne Asada Tacos",
    category: "Plato fuerte",
    ingredients: ["beef", "tortillas", "onion", "cilantro", "lime"],
    steps: "1. Grill seasoned beef to taste and slice into strips.\n2. Serve on warm tortillas with onion, cilantro, and lime."
  }
];

// 2. Inicializar IndexedDB
const request = indexedDB.open("RecetarioDB", 4);

request.onupgradeneeded = (e) => {
  db = e.target.result;
  const starters = currentLang === 'en' ? STARTER_RECIPES_EN : STARTER_RECIPES_ES;
  if (!db.objectStoreNames.contains("recetas")) {
    const store = db.createObjectStore("recetas", { keyPath: "id", autoIncrement: true });
    starters.forEach(r => store.add(r));
  } else {
    const store = e.currentTarget.transaction.objectStore("recetas");
    store.count().onsuccess = (ev) => {
      if (ev.target.result === 0) {
        starters.forEach(r => store.add(r));
      }
    };
  }
};

request.onsuccess = (e) => {
  db = e.target.result;
  bindKeyboardAccessibility();
  applyTranslations();
  checkUrlIngredients();
  checkImportUrlParam();
  loadConnectionsUI();
  refreshAll();
};

function bindKeyboardAccessibility() {
  document.querySelectorAll('.pillar-row[role="button"]').forEach(row => {
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        row.click();
      }
    });
  });
}

function refreshAll() {
  renderPantry();
  renderRecipes();
  updateHomeStats();
  renderProactiveSuggestion();
}

// 3. Sugerencia Proactiva (solo con ingredientes disponibles en Groceries)
function renderProactiveSuggestion() {
  const box = document.getElementById('proactive-card');
  if (!box || !db) return;

  if (pantry.length === 0) {
    box.innerHTML = `
      <div class="white-card">
        <span class="recipe-cat">${t('sug_empty_tag')}</span>
        <div class="card-heading">${t('sug_empty_title')}</div>
        <p class="muted-text">${t('sug_empty_desc')}</p>
        <button type="button" class="chip" onclick="switchTab('despensa')">${t('sug_empty_btn')}</button>
      </div>
    `;
    return;
  }

  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = async (e) => {
    const recipes = e.target.result;
    const readyLocal = recipes.filter(r => r.ingredients.every(i => hasIngredient(i)));

    if (readyLocal.length > 0) {
      const top = readyLocal[0];
      box.innerHTML = `
        <div class="white-card">
          <div class="modal-meta-row">
            <span class="status-pill ok">${t('sug_ready_tag')}</span>
            <span class="section-sub">${formatCatLabel(top.category)}</span>
          </div>
          <div class="card-heading">${top.name}</div>
          <p class="muted-text">${t('sug_ready_desc')} <strong>${top.ingredients.join(', ')}</strong>.</p>
          <button type="button" class="orange-btn btn-new-compact" onclick="openLocalRecipeModal(${top.id})">${t('sug_ready_btn')}</button>
        </div>
      `;
      return;
    }

    const mainIng = pantry[0];
    const apiTerm = ES_TO_EN[mainIng] || mainIng;
    try {
      const res = await fetch(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(apiTerm)}`);
      const data = await res.json();
      if (data.meals && data.meals.length > 0) {
        const meal = data.meals[0];
        box.innerHTML = `
          <div class="white-card card-accent-orange">
            <span class="recipe-cat">${t('sug_web_tag')} ${mainIng.toUpperCase()}</span>
            <div class="card-heading">${meal.strMeal}</div>
            <button type="button" class="orange-btn btn-new-compact btn-top-space" onclick="fetchAndOpenMealById('${meal.idMeal}')">${t('sug_web_btn')}</button>
          </div>
        `;
        return;
      }
    } catch (err) {}

    box.innerHTML = '';
  };
}

function formatCatLabel(cat) {
  if (currentLang === 'en') {
    if (cat === 'Plato fuerte') return 'Main';
    if (cat === 'Ensalada') return 'Salad';
    if (cat === 'Postre') return 'Dessert';
  }
  return cat;
}

async function fetchAndOpenMealById(idMeal) {
  try {
    const res = await fetch(`https://www.themealdb.com/api/json/v1/1/lookup.php?i=${encodeURIComponent(idMeal)}`);
    const data = await res.json();
    if (data.meals && data.meals[0]) {
      const parsed = parseMealDBItem(data.meals[0]);
      webRecipesCache[parsed.webId] = parsed;
      showArticleModal(parsed, true, false);
    }
  } catch (err) {
    showToast(t('toast_load_error'));
  }
}

// 4. Extractor de artículos web por URL
async function extractRecipeFromUrl(customUrl = null) {
  const input = document.getElementById('import-recipe-url');
  const url = (customUrl || input.value).trim();

  if (!url || !/^https?:\/\//i.test(url)) {
    showToast(t('toast_invalid_url'));
    return;
  }

  const btn = input.nextElementSibling;
  const originalText = btn.innerText;
  btn.innerText = "...";
  btn.disabled = true;

  try {
    const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
    const response = await fetch(proxyUrl);
    const data = await response.json();

    if (!data.contents) throw new Error("No content");

    const parser = new DOMParser();
    const doc = parser.parseFromString(data.contents, 'text/html');
    const scripts = [...doc.querySelectorAll('script[type="application/ld+json"]')];
    let recipeData = null;

    for (const s of scripts) {
      try {
        const json = JSON.parse(s.textContent);
        const items = Array.isArray(json) ? json : (json['@graph'] || [json]);
        const found = items.find(i =>
          i['@type'] === 'Recipe' ||
          (Array.isArray(i['@type']) && i['@type'].includes('Recipe'))
        );
        if (found) {
          recipeData = found;
          break;
        }
      } catch (e) {}
    }

    if (recipeData) {
      document.getElementById('rec-name').value = recipeData.name || doc.title;
      const rawIngs = Array.isArray(recipeData.recipeIngredient) ? recipeData.recipeIngredient : [];
      document.getElementById('rec-ing').value = rawIngs.map(i => i.replace(/<[^>]*>/g, '').trim()).join(', ');

      let stepsText = "";
      if (Array.isArray(recipeData.recipeInstructions)) {
        stepsText = recipeData.recipeInstructions
          .map((step, idx) => `${idx + 1}. ${typeof step === 'string' ? step : (step.text || '')}`)
          .join('\n');
      } else if (typeof recipeData.recipeInstructions === 'string') {
        stepsText = recipeData.recipeInstructions;
      }
      document.getElementById('rec-steps').value = stepsText.trim();
      input.value = '';
      showToast(t('toast_extracted'));
    } else {
      document.getElementById('rec-name').value = doc.querySelector('h1')?.innerText.trim() || doc.title;
      showToast(t('toast_partial_extracted'));
    }
  } catch (err) {
    showToast(t('toast_extract_blocked'));
  } finally {
    btn.innerText = originalText;
    btn.disabled = false;
  }
}

function checkImportUrlParam() {
  const params = new URLSearchParams(window.location.search);
  const importUrl = params.get('importUrl');
  if (importUrl) {
    window.history.replaceState({}, document.title, window.location.pathname);
    switchTab('agregar');
    document.getElementById('import-recipe-url').value = importUrl;
    extractRecipeFromUrl(importUrl);
  }
}

// 5. Conexiones con Apple Shortcuts
function loadConnectionsUI() {
  const readInput = document.getElementById('cfg-read-shortcut');
  const writeInput = document.getElementById('cfg-write-shortcut');
  const urlDisplay = document.getElementById('app-url-display');
  const syncLabel = document.getElementById('last-sync-label');

  if (readInput) readInput.value = shortcutConfig.readName || "";
  if (writeInput) writeInput.value = shortcutConfig.writeName || "";
  if (urlDisplay) urlDisplay.innerText = `${window.location.origin}${window.location.pathname}?items=`;
  if (syncLabel && shortcutConfig.lastSync) {
    syncLabel.innerText = `${currentLang === 'en' ? 'Last sync' : 'Última sincronización'}: ${shortcutConfig.lastSync}`;
  }
}

function saveShortcutConfig() {
  shortcutConfig.readName = document.getElementById('cfg-read-shortcut').value.trim();
  shortcutConfig.writeName = document.getElementById('cfg-write-shortcut').value.trim();
  localStorage.setItem('shortcut_config', JSON.stringify(shortcutConfig));
  showToast(t('toast_saved_cfg'));
}

function copyAppUrl() {
  const url = `${window.location.origin}${window.location.pathname}?items=`;
  navigator.clipboard.writeText(url);
  showToast(t('toast_copied'));
}

function runReadShortcut() {
  if (!shortcutConfig.readName) {
    switchTab('ajustes');
    return;
  }
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutConfig.readName)}`;
}

function sendMissingToReminders(missingArray) {
  if (!missingArray || missingArray.length === 0) return;
  if (!shortcutConfig.writeName) {
    showToast(t('toast_missing_hint'));
    return;
  }
  const textPayload = missingArray.join(', ');
  const url = `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutConfig.writeName)}&input=text&text=${encodeURIComponent(textPayload)}`;
  window.location.href = url;
}

function checkUrlIngredients() {
  const params = new URLSearchParams(window.location.search);
  const rawItems = params.get('items');
  if (rawItems) {
    const incoming = rawItems
      .split(/[\n,]+/)
      .map(i => i.trim().toLowerCase())
      .filter(Boolean);

    if (incoming.length > 0) {
      pantry = [...new Set(incoming)];
      localStorage.setItem('my_pantry', JSON.stringify(pantry));

      const now = new Date().toLocaleString(currentLang === 'en' ? 'en-US' : 'es-MX', {
        dateStyle: 'short',
        timeStyle: 'short'
      });
      shortcutConfig.lastSync = `${now} (${pantry.length})`;
      localStorage.setItem('shortcut_config', JSON.stringify(shortcutConfig));

      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }
}

function hasIngredient(recIng) {
  return pantry.some(p => p.includes(recIng) || recIng.includes(p));
}

function updateHomeStats() {
  document.getElementById('card-pan-count').innerText = pantry.length;
  if (!db) return;

  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = (e) => {
    const recipes = e.target.result;
    document.getElementById('card-rec-count').innerText = recipes.length;
    document.getElementById('home-stats').innerText =
      currentLang === 'en'
        ? `${recipes.length} recipes · ${pantry.length} items`
        : `${recipes.length} recetas · ${pantry.length} ing.`;
  };
}

// 6. Búsqueda, Modo Cocina y Visor de Artículo
function searchFromHome() {
  const input = document.getElementById('home-search');
  const q = input.value.trim();
  input.blur();
  isIngredientSearch = pantry.some(p => p === q.toLowerCase());
  document.getElementById('rec-search').value = q;
  switchTab('cocinar');
  renderRecipes();
}

function quickFilter(term, byIngredient = false) {
  isIngredientSearch = byIngredient;
  const searchVal = currentLang === 'en' ? (ES_TO_EN[term] || term) : term;
  document.getElementById('rec-search').value = searchVal;
  switchTab('cocinar');
  renderRecipes();
}

function executeRecipeSearch() {
  const input = document.getElementById('rec-search');
  const q = input.value.trim().toLowerCase();
  isIngredientSearch = pantry.some(p => p === q);
  input.blur();
  renderRecipes();
}

async function surpriseRecipe() {
  if (!db) return;
  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = async (e) => {
    const localRecipes = e.target.result;
    const useWeb = localRecipes.length === 0 || Math.random() > 0.4;

    if (useWeb) {
      try {
        const res = await fetch('https://www.themealdb.com/api/json/v1/1/random.php');
        const data = await res.json();
        if (data.meals && data.meals[0]) {
          const parsed = parseMealDBItem(data.meals[0]);
          webRecipesCache[parsed.webId] = parsed;
          showArticleModal(parsed, true, true);
          return;
        }
      } catch (err) {}
    }

    if (localRecipes.length > 0) {
      const random = localRecipes[Math.floor(Math.random() * localRecipes.length)];
      showArticleModal(random, false, true);
    }
  };
}

function openLocalRecipeModal(id) {
  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").get(id).onsuccess = (e) => {
    if (e.target.result) showArticleModal(e.target.result, false, false);
  };
}

function openWebArticleModal(webId) {
  const item = webRecipesCache[webId];
  if (item) showArticleModal(item, true, false);
}

async function setCookingModeState(enable) {
  const sheet = document.querySelector('#surprise-modal .modal-sheet');
  const btn = document.getElementById('cooking-mode-btn');
  isCookingMode = enable;

  if (sheet) sheet.classList.toggle('cooking-active', enable);
  if (btn) btn.classList.toggle('active', enable);

  if (enable) {
    try {
      if ('wakeLock' in navigator) {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
      }
    } catch (err) {}
    showToast(t('cooking_on'));
  } else {
    if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch (err) {}
      wakeLockSentinel = null;
    }
  }
}

function toggleCookingMode() {
  setCookingModeState(!isCookingMode);
}

function showArticleModal(recipe, isFromWeb, allowAnother = false) {
  setCookingModeState(false);

  const have = recipe.ingredients.filter(i => hasIngredient(i));
  const miss = recipe.ingredients.filter(i => !hasIngredient(i));

  const imgBox = document.getElementById('modal-rec-img');
  imgBox.innerHTML = recipe.thumb
    ? `<img src="${recipe.thumb}" alt="${recipe.name}" class="modal-hero-img" />`
    : '';

  document.getElementById('modal-rec-cat').innerText = isFromWeb
    ? `WEB · ${formatCatLabel(recipe.category)}`
    : formatCatLabel(recipe.category);
  document.getElementById('modal-rec-title').innerText = recipe.name;

  const statusBox = document.getElementById('modal-rec-status');
  if (miss.length === 0) {
    statusBox.innerHTML = `<div class="alert-ready">${currentLang === 'en' ? 'You have all ingredients at home!' : '¡Tienes todos los ingredientes en casa!'}</div>`;
  } else {
    statusBox.innerHTML = `
      <div class="alert-missing">
        <strong>${currentLang === 'en' ? `Missing ${miss.length} ingredient(s):` : `Te faltan ${miss.length} ingrediente(s):`}</strong> ${miss.join(', ')}.
      </div>
    `;
  }

  document.getElementById('modal-rec-ings').innerHTML = `
    <div class="modal-subhead">
      ${currentLang === 'en' ? `Ingredients (${recipe.ingredients.length})` : `Ingredientes (${recipe.ingredients.length})`}
    </div>
    ${have.map(i => `<span class="ing-tag have" onclick="this.classList.toggle('checked')">✓ ${i}</span>`).join('')}
    ${miss.map(i => `<span class="ing-tag need" onclick="this.classList.toggle('checked')">+ ${i}</span>`).join('')}
  `;

  const stepsLines = (recipe.steps || '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);

  document.getElementById('modal-rec-steps').innerHTML = stepsLines.length > 0
    ? `<div class="modal-subhead">${currentLang === 'en' ? 'Preparation' : 'Preparación'}</div>` +
      stepsLines.map(line => `<div class="step-line" onclick="this.classList.toggle('checked')">${line}</div>`).join('')
    : '';

  const actionsBox = document.getElementById('modal-actions');
  let buttonsHtml = '';

  if (isFromWeb) {
    buttonsHtml += `<button type="button" class="orange-btn full-btn" onclick="saveWebRecipe('${recipe.webId}'); hideRecipeModal();">${currentLang === 'en' ? '+ Save to Cookbook' : '+ Guardar en Recetario'}</button>`;
  }

  if (miss.length > 0) {
    const encodedMiss = JSON.stringify(miss).replace(/"/g, '&quot;');
    buttonsHtml += `<button type="button" class="chip full-btn" onclick="sendMissingToReminders(${encodedMiss})">${currentLang === 'en' ? 'Add missing to Groceries' : 'Anotar faltantes en Groceries'}</button>`;
  }

  if (allowAnother) {
    buttonsHtml += `<button type="button" class="chip full-btn" onclick="surpriseRecipe()">${currentLang === 'en' ? 'Try another suggestion' : 'Probar otra sugerencia'}</button>`;
  }

  buttonsHtml += `<button type="button" class="chip full-btn" onclick="hideRecipeModal()">${currentLang === 'en' ? 'Close' : 'Cerrar lectura'}</button>`;
  actionsBox.innerHTML = buttonsHtml;

  document.getElementById('surprise-modal').classList.remove('hidden');
}

function hideRecipeModal() {
  setCookingModeState(false);
  document.getElementById('surprise-modal').classList.add('hidden');
}

function closeSurpriseModal(e) {
  if (e.target.id === 'surprise-modal') {
    hideRecipeModal();
  }
}

function setFilter(cat, btn) {
  isIngredientSearch = false;
  currentFilter = cat;
  document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderRecipes();
}

// 7. Guardar y eliminar recetas en IndexedDB
function saveRecipe() {
  const name = document.getElementById('rec-name').value.trim();
  const category = document.getElementById('rec-cat').value;
  const ingredients = document.getElementById('rec-ing').value
    .split(',')
    .map(i => i.trim().toLowerCase())
    .filter(Boolean);
  const steps = document.getElementById('rec-steps').value.trim();

  if (!name || ingredients.length === 0) {
    showToast(t('toast_missing_fields'));
    return;
  }

  const tx = db.transaction("recetas", "readwrite");
  tx.objectStore("recetas").add({ name, category, ingredients, steps });

  tx.oncomplete = () => {
    document.getElementById('rec-name').value = '';
    document.getElementById('rec-ing').value = '';
    document.getElementById('rec-steps').value = '';
    document.getElementById('rec-search').value = '';
    isIngredientSearch = false;
    showToast(t('toast_saved_rec'));
    switchTab('cocinar');
    refreshAll();
  };
}

function saveWebRecipe(webId) {
  const item = webRecipesCache[webId];
  if (!item) return;

  const tx = db.transaction("recetas", "readwrite");
  tx.objectStore("recetas").add({
    name: item.name,
    category: item.category,
    ingredients: item.ingredients,
    steps: item.steps
  });

  tx.oncomplete = () => {
    showToast(currentLang === 'en' ? `"${item.name}" saved` : `"${item.name}" guardada`);
    refreshAll();
  };
}

function deleteRecipe(id) {
  const tx = db.transaction("recetas", "readwrite");
  tx.objectStore("recetas").delete(id);
  tx.oncomplete = () => {
    showToast(t('toast_deleted_rec'));
    refreshAll();
  };
}

function parseMealDBItem(meal) {
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const ing = meal[`strIngredient${i}`];
    if (ing && ing.trim()) ingredients.push(ing.trim().toLowerCase());
  }
  let category = "Plato fuerte";
  if (meal.strCategory === "Dessert") category = "Postre";
  if (meal.strCategory === "Side" || meal.strCategory === "Starter" || meal.strCategory === "Vegetarian") category = "Ensalada";

  return {
    webId: `mdb_${meal.idMeal}`,
    name: meal.strMeal,
    category,
    thumb: meal.strMealThumb,
    ingredients: [...new Set(ingredients)],
    steps: meal.strInstructions ? meal.strInstructions.trim() : ""
  };
}

function parseDummyJSONItem(item) {
  let category = "Plato fuerte";
  if (item.mealType?.includes("Dessert") || item.tags?.includes("Dessert")) category = "Postre";
  if (item.tags?.includes("Salad")) category = "Ensalada";

  return {
    webId: `dj_${item.id}`,
    name: item.name,
    category,
    thumb: item.image,
    ingredients: (item.ingredients || []).map(i => i.toLowerCase()),
    steps: Array.isArray(item.instructions) ? item.instructions.map((s, idx) => `${idx + 1}. ${s}`).join('\n') : ""
  };
}

// 8. Renderizar recetas locales + Web con layout limpio (Imagen izquierda + Info derecha)
function renderRecipes() {
  const container = document.getElementById('recipes-list');
  if (!container || !db) return;

  const query = (document.getElementById('rec-search')?.value || '').trim().toLowerCase();
  const tx = db.transaction("recetas", "readonly");

  const forkIconSvg = `<svg width="26" height="26" viewBox="0 0 24 24"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`;

  tx.objectStore("recetas").getAll().onsuccess = async (e) => {
    let recipes = e.target.result;

    if (currentFilter !== 'todas') {
      recipes = recipes.filter(r => r.category === currentFilter);
    }

    if (query) {
      recipes = recipes.filter(r =>
        r.name.toLowerCase().includes(query) ||
        r.category.toLowerCase().includes(query) ||
        r.ingredients.some(i => i.includes(query))
      );
    }

    recipes.sort((a, b) => {
      const missA = a.ingredients.filter(i => !hasIngredient(i)).length;
      const missB = b.ingredients.filter(i => !hasIngredient(i)).length;
      return missA - missB;
    });

    const showMissingBadges = !isIngredientSearch;

    let html = recipes.map(r => {
      const miss = r.ingredients.filter(i => !hasIngredient(i));
      const isReady = miss.length === 0;
      const encodedMiss = JSON.stringify(miss).replace(/"/g, '&quot;');

      const summaryText = showMissingBadges && !isReady
        ? `${r.ingredients.length} ing. · ${currentLang === 'en' ? 'Missing' : 'Faltan'}: ${miss.join(', ')}`
        : `${r.ingredients.length} ${currentLang === 'en' ? 'ingredients' : 'ingredientes'}: ${r.ingredients.join(', ')}`;

      const thumbHtml = r.thumb
        ? `<img src="${r.thumb}" alt="${r.name}" class="recipe-thumb" />`
        : `<div class="recipe-thumb-placeholder">${forkIconSvg}</div>`;

      return `
        <div class="recipe-card">
          <div class="recipe-main-row" onclick="openLocalRecipeModal(${r.id})">
            ${thumbHtml}
            <div class="recipe-info">
              <div class="recipe-header-line">
                <span class="recipe-cat">${formatCatLabel(r.category)}</span>
                ${showMissingBadges ? `
                  <span class="status-pill ${isReady ? 'ok' : 'miss'}">
                    ${isReady ? t('status_ready') : `${t('status_missing')} ${miss.length}`}
                  </span>
                ` : ''}
              </div>
              <div class="recipe-title-compact">${r.name}</div>
              <p class="recipe-summary-line">${summaryText}</p>
            </div>
          </div>
          <div class="recipe-footer">
            <button type="button" class="btn-delete" onclick="deleteRecipe(${r.id})">${t('btn_delete')}</button>
            <div class="recipe-footer-actions">
              <button type="button" class="chip" onclick="openLocalRecipeModal(${r.id})">${t('btn_read')}</button>
              ${(showMissingBadges && !isReady) ? `<button type="button" class="btn-send-missing" onclick="sendMissingToReminders(${encodedMiss})">+ Groceries</button>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');

    if (recipes.length === 0 && !query) {
      html = `
        <div class="white-card empty-state-card">
          <p class="muted-text">${currentLang === 'en' ? 'No recipes in this category.' : 'No hay recetas en esta categoría.'}</p>
          <button type="button" class="orange-btn full-btn" onclick="switchTab('agregar')">${t('btn_new')}</button>
        </div>`;
    }

    const skeletonHtml = `
      <div id="web-search-results">
        <div class="section-header section-spaced">
          <h2>${t('web_results')}</h2>
          <span class="section-sub">${currentLang === 'en' ? 'Searching...' : 'Buscando...'}</span>
        </div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
      </div>
    `;

    container.innerHTML = html + (query ? skeletonHtml : '');

    if (query) {
      const apiTerm = ES_TO_EN[query] || query;
      try {
        const [resMealDB, resDummy] = await Promise.all([
          fetch(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(apiTerm)}`).then(r => r.json()).catch(() => ({})),
          fetch(`https://dummyjson.com/recipes/search?q=${encodeURIComponent(apiTerm)}`).then(r => r.json()).catch(() => ({}))
        ]);

        const webBox = document.getElementById('web-search-results');
        if (!webBox) return;

        const itemsMeal = (resMealDB.meals || []).slice(0, 6).map(parseMealDBItem);
        const itemsDummy = (resDummy.recipes || []).slice(0, 4).map(parseDummyJSONItem);
        const allWeb = [...itemsMeal, ...itemsDummy];

        if (allWeb.length === 0) {
          webBox.innerHTML = recipes.length === 0
            ? `<div class="white-card empty-state-card"><p class="muted-text">${currentLang === 'en' ? `No results for "${query}".` : `No encontramos "${query}".`}</p><button type="button" class="orange-btn full-btn" onclick="switchTab('agregar')">${t('btn_new')}</button></div>`
            : '';
          return;
        }

        allWeb.forEach(item => { webRecipesCache[item.webId] = item; });

        webBox.innerHTML = `
          <div class="section-header section-spaced">
            <h2>${t('web_results')} (${allWeb.length})</h2>
            <span class="section-sub">${t('tap_to_read')}</span>
          </div>
          ${allWeb.map(r => {
            const miss = r.ingredients.filter(i => !hasIngredient(i));
            const isReady = miss.length === 0;

            const summaryText = showMissingBadges && !isReady
              ? `${r.ingredients.length} ing. · ${currentLang === 'en' ? 'Missing' : 'Faltan'}: ${miss.join(', ')}`
              : `${r.ingredients.length} ${currentLang === 'en' ? 'ingredients' : 'ingredientes'}: ${r.ingredients.join(', ')}`;

            const thumbHtml = r.thumb
              ? `<img src="${r.thumb}" alt="${r.name}" class="recipe-thumb" />`
              : `<div class="recipe-thumb-placeholder">${forkIconSvg}</div>`;

            return `
              <div class="recipe-card">
                <div class="recipe-main-row" onclick="openWebArticleModal('${r.webId}')">
                  ${thumbHtml}
                  <div class="recipe-info">
                    <div class="recipe-header-line">
                      <span class="recipe-cat">WEB · ${formatCatLabel(r.category)}</span>
                      ${showMissingBadges ? `
                        <span class="status-pill ${isReady ? 'ok' : 'miss'}">
                          ${isReady ? t('status_ready') : `${t('status_missing')} ${miss.length}`}
                        </span>
                      ` : ''}
                    </div>
                    <div class="recipe-title-compact">${r.name}</div>
                    <p class="recipe-summary-line">${summaryText}</p>
                  </div>
                </div>
                <div class="recipe-footer">
                  <button type="button" class="chip" onclick="openWebArticleModal('${r.webId}')">${t('btn_read_article')}</button>
                  <button type="button" class="btn-send-missing" onclick="saveWebRecipe('${r.webId}')">${t('btn_save')}</button>
                </div>
              </div>
            `;
          }).join('')}
        `;
      } catch (err) {
        const webBox = document.getElementById('web-search-results');
        if (webBox) webBox.innerHTML = '';
      }
    }
  };
}

// 9. Gestión de Groceries
function renderPantry() {
  const box = document.getElementById('pantry-pills');
  if (!box) return;
  if (pantry.length === 0) {
    box.innerHTML = `<p class="muted-text">${currentLang === 'en' ? 'No ingredients in Groceries yet. Add what you have at home to activate smart suggestions.' : 'Aún no hay ingredientes en Groceries. Agrega los que tienes en casa para activar las sugerencias proactivas.'}</p>`;
    return;
  }
  box.innerHTML = pantry.map((item, idx) =>
    `<span class="ing-tag pantry" onclick="removePantry(${idx})">${item} ✕</span>`
  ).join('');
}

function addManualPantry() {
  const input = document.getElementById('manual-ing');
  const val = input.value.trim().toLowerCase();
  if (val && !pantry.includes(val)) {
    pantry.push(val);
    localStorage.setItem('my_pantry', JSON.stringify(pantry));
    input.value = '';
    refreshAll();
  }
}

function removePantry(idx) {
  pantry.splice(idx, 1);
  localStorage.setItem('my_pantry', JSON.stringify(pantry));
  refreshAll();
}

// 10. Exportar e Importar respaldo JSON
function exportDB() {
  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = (e) => {
    const blob = new Blob([JSON.stringify(e.target.result, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "foodie-backup.json";
    a.click();
    showToast(t('toast_exported'));
  };
}

function importDB(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const items = JSON.parse(e.target.result);
    const tx = db.transaction("recetas", "readwrite");
    const store = tx.objectStore("recetas");
    items.forEach(item => {
      delete item.id;
      store.add(item);
    });
    tx.oncomplete = () => {
      showToast(t('toast_imported'));
      refreshAll();
    };
  };
  reader.readAsText(file);
}

// 11. Navegación fluida (con encabezado en línea) y Swipes interactivos
function switchTab(tab, direction = 'forward') {
  if (tab === currentView) return;

  const views = ['home', 'cocinar', 'agregar', 'despensa', 'ajustes'];
  views.forEach(t => {
    const el = document.getElementById('view-' + t);
    el.classList.add('hidden');
    el.classList.remove('anim-enter-right', 'anim-enter-left', 'dragging');
    el.style.transform = '';
    el.style.opacity = '';
  });

  const nextEl = document.getElementById('view-' + tab);
  nextEl.classList.remove('hidden');
  nextEl.classList.add(direction === 'back' ? 'anim-enter-left' : 'anim-enter-right');

  currentView = tab;
  applyTranslations();

  const backBtn = document.getElementById('back-btn');
  const subtitle = document.getElementById('top-subtitle');
  const headerLeft = document.getElementById('header-left');

  if (tab === 'home') {
    backBtn.classList.add('hidden');
    subtitle.classList.remove('hidden');
    if (headerLeft) headerLeft.classList.remove('inline-mode');
  } else {
    backBtn.classList.remove('hidden');
    subtitle.classList.add('hidden');
    if (headerLeft) headerLeft.classList.add('inline-mode');
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

let startX = 0;
let startY = 0;
let currentDeltaX = 0;
let isHorizontalSwipe = false;

document.addEventListener('touchstart', (e) => {
  startX = e.touches[0].clientX;
  startY = e.touches[0].clientY;
  currentDeltaX = 0;
  isHorizontalSwipe = false;
}, { passive: true });

document.addEventListener('touchmove', (e) => {
  const dx = e.touches[0].clientX - startX;
  const dy = e.touches[0].clientY - startY;

  if (!isHorizontalSwipe && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
    isHorizontalSwipe = true;
  }

  if (!isHorizontalSwipe) return;

  const canSwipeRight = dx > 0 && currentView !== 'home';
  const canSwipeLeft = dx < 0 && currentView === 'home';

  if (canSwipeRight || canSwipeLeft) {
    currentDeltaX = dx;
    const activeEl = document.getElementById('view-' + currentView);
    activeEl.classList.add('dragging');
    activeEl.style.transform = `translateX(${dx * 0.65}px)`;
    activeEl.style.opacity = `${Math.max(0.45, 1 - Math.abs(dx) / 420)}`;
  }
}, { passive: true });

document.addEventListener('touchend', () => {
  if (!isHorizontalSwipe) return;

  const activeEl = document.getElementById('view-' + currentView);
  activeEl.classList.remove('dragging');

  const threshold = window.innerWidth * 0.25;

  if (currentDeltaX > threshold && currentView !== 'home') {
    activeEl.style.transform = 'translateX(100%)';
    activeEl.style.opacity = '0';
    setTimeout(() => switchTab('home', 'back'), 160);
  } else if (currentDeltaX < -threshold && currentView === 'home') {
    activeEl.style.transform = 'translateX(-100%)';
    activeEl.style.opacity = '0';
    setTimeout(() => switchTab('cocinar', 'forward'), 160);
  } else {
    activeEl.style.transform = 'translateX(0)';
    activeEl.style.opacity = '1';
  }

  isHorizontalSwipe = false;
  currentDeltaX = 0;
}, { passive: true });
