let db;
let pantry = JSON.parse(localStorage.getItem('my_pantry') || '[]');
let currentFilter = 'todas';
let currentView = 'home';
let previousView = 'home';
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
    title_receta: "Receta",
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
    form_intro: "Introducción breve: por qué funciona o perfil de sabor (opcional)",
    form_servings: "Porciones (ej. 4 pers.)",
    form_prep: "Prep. (ej. 15 min)",
    form_cook: "Cocción (ej. 20 min)",
    form_rest: "Reposo/pasivo (opcional)",
    form_ing: "Ingredientes en orden de uso, separados por coma",
    form_steps: "Método: pasos en orden cronológico",
    form_notes: "Notas, sustituciones o conservación (opcional)",
    btn_save_rec: "Guardar Receta",
    sec_notes: "Notas y consejos",
    meta_servings: "Porciones",
    meta_prep: "Prep",
    meta_cook: "Cocción",
    meta_rest: "Reposo",
    meta_ings: "ingredientes",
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
    btn_delete_rec: "Eliminar receta",
    web_results: "Resultados en la Web",
    tap_to_read: "Toca para abrir",
    btn_cooking_mode: "Modo Cocina",
    cooking_on: "Modo Cocina activo · Pantalla encendida",
    quick_groceries: "Groceries",
    quick_save: "Guardar",
    quick_saved: "Guardada",
    quick_share: "Compartir",
    toast_saved_rec: "Receta guardada en el recetario",
    toast_deleted_rec: "Receta eliminada",
    toast_copied: "Enlace copiado al portapapeles",
    toast_shared: "Receta copiada para compartir",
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
    title_receta: "Recipe",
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
    form_intro: "Short intro: why it works or flavor profile (optional)",
    form_servings: "Servings (e.g. 4 servings)",
    form_prep: "Prep (e.g. 15 min)",
    form_cook: "Cook (e.g. 20 min)",
    form_rest: "Rest / passive (optional)",
    form_ing: "Ingredients in order of use, comma-separated",
    form_steps: "Method: chronological steps",
    form_notes: "Notes, swaps, or storage tips (optional)",
    btn_save_rec: "Save Recipe",
    sec_notes: "Notes & tips",
    meta_servings: "Servings",
    meta_prep: "Prep",
    meta_cook: "Cook",
    meta_rest: "Rest",
    meta_ings: "ingredients",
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
    btn_delete_rec: "Delete recipe",
    web_results: "Web Results",
    tap_to_read: "Tap to open",
    btn_cooking_mode: "Cooking Mode",
    cooking_on: "Cooking Mode on · Screen stays awake",
    quick_groceries: "Groceries",
    quick_save: "Save",
    quick_saved: "Saved",
    quick_share: "Share",
    toast_saved_rec: "Recipe saved to Cookbook",
    toast_deleted_rec: "Recipe deleted",
    toast_copied: "Link copied to clipboard",
    toast_shared: "Recipe copied to share",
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
    receta: t('title_receta'),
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
    intro: "El ácido del limón equilibra la grasa del aceite y el ajo dorado aporta fondo aromático sin tapar el pollo.",
    servings: "2 porciones",
    prepTime: "10 min",
    cookTime: "12 min",
    restTime: "3 min reposo",
    ingredients: ["pollo", "limón", "ajo", "aceite de oliva", "sal"],
    steps: "1. Seca bien las pechugas y sazona con ajo picado, jugo de limón y sal.\n2. Calienta el aceite a fuego medio-alto y dora 6 minutos por lado hasta que esté cocido.\n3. Deja reposar 3 minutos antes de cortar para conservar los jugos.",
    notes: "Si usas muslos deshuesados, suma 2-3 minutos de cocción; el reposo ayuda a redistribuir los jugos."
  },
  {
    name: "Pasta cremosa con ajo",
    category: "Plato fuerte",
    intro: "Emulsión rápida de mantequilla, ajo y queso parmesano que envuelve la pasta sin necesidad de espesantes.",
    servings: "3 porciones",
    prepTime: "8 min",
    cookTime: "12 min",
    ingredients: ["pasta", "ajo", "mantequilla", "queso parmesano", "crema"],
    steps: "1. Cuece la pasta en agua con sal hasta que esté al dente.\n2. En un sartén a fuego suave, derrite la mantequilla con el ajo sin que se queme.\n3. Agrega la crema y el queso parmesano, incorpora la pasta y mezcla hasta ligar.",
    notes: "Reserva un poco del agua de cocción por si necesitas soltar la salsa al final."
  },
  {
    name: "Ensalada fresca de pollo",
    category: "Ensalada",
    intro: "Contraste crujiente entre lechuga y pepino con la acidez del limón y el pollo tierno.",
    servings: "2 porciones",
    prepTime: "12 min",
    cookTime: "10 min",
    ingredients: ["lechuga", "pollo", "tomate", "pepino", "limón"],
    steps: "1. Lava y corta la lechuga, el tomate y el pepino en trozos parejos.\n2. Cocina y desmenuza el pollo.\n3. Mezcla todo justo antes de servir y adereza con limón y aceite.",
    notes: "Adereza al momento para que las hojas mantengan su textura crujiente."
  },
  {
    name: "Tacos de carne asada",
    category: "Plato fuerte",
    intro: "Clásico de asador rápido con cebolla, cilantro y limón para cortar la riqueza de la carne.",
    servings: "4 porciones",
    prepTime: "10 min",
    cookTime: "15 min",
    ingredients: ["carne", "tortillas", "cebolla", "cilantro", "limón"],
    steps: "1. Sazona la carne y ásala a fuego alto hasta lograr buen dorado por fuera.\n2. Reposa un par de minutos y corta en trozos pequeños.\n3. Sirve en tortillas calientes con cebolla, cilantro y limón al gusto.",
    notes: "Calienta las tortillas directamente sobre el comal o sartén antes de armar."
  }
];

const STARTER_RECIPES_EN = [
  {
    name: "Lemon Garlic Chicken",
    category: "Plato fuerte",
    intro: "Bright lemon juice balances the richness of olive oil and garlic while keeping the chicken juicy.",
    servings: "2 servings",
    prepTime: "10 min",
    cookTime: "12 min",
    restTime: "3 min rest",
    ingredients: ["chicken", "lemon", "garlic", "olive oil", "salt"],
    steps: "1. Pat chicken breasts dry and season with minced garlic, lemon juice, and salt.\n2. Pan-sear over medium-high heat for 6 minutes per side until cooked through.\n3. Rest for 3 minutes before slicing so juices redistribute.",
    notes: "Boneless thighs work well too; add 2-3 minutes of cooking time if needed."
  },
  {
    name: "Creamy Garlic Pasta",
    category: "Plato fuerte",
    intro: "A quick, comforting sauce built from butter, gentle garlic, cream, and parmesan.",
    servings: "3 servings",
    prepTime: "8 min",
    cookTime: "12 min",
    ingredients: ["pasta", "garlic", "butter", "parmesan cheese", "cream"],
    steps: "1. Boil pasta in salted water until al dente.\n2. Melt butter over low heat and cook garlic gently without browning.\n3. Stir in cream and parmesan, then toss with pasta until glossy.",
    notes: "Save a splash of pasta cooking water to loosen the sauce if it thickens too quickly."
  },
  {
    name: "Fresh Chicken Salad",
    category: "Ensalada",
    intro: "Crisp greens and cucumber paired with tender chicken and a bright lemon finish.",
    servings: "2 servings",
    prepTime: "12 min",
    cookTime: "10 min",
    ingredients: ["lettuce", "chicken", "tomato", "cucumber", "lemon"],
    steps: "1. Wash and chop lettuce, tomato, and cucumber into bite-sized pieces.\n2. Cook and shred the chicken.\n3. Toss ingredients together and dress with lemon and oil just before serving.",
    notes: "Dress right before eating so the greens stay crisp."
  },
  {
    name: "Carne Asada Tacos",
    category: "Plato fuerte",
    intro: "Savory seared beef finished with raw onion, fresh cilantro, and lime.",
    servings: "4 servings",
    prepTime: "10 min",
    cookTime: "15 min",
    ingredients: ["beef", "tortillas", "onion", "cilantro", "lime"],
    steps: "1. Season beef and sear over high heat for a deep crust.\n2. Let rest briefly, then chop into bite-sized pieces.\n3. Serve on warm tortillas topped with diced onion, cilantro, and lime.",
    notes: "Warm tortillas directly on a hot skillet right before serving."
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

// 3. Sugerencia Proactiva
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
          <button type="button" class="orange-btn btn-new-compact" onclick="openLocalRecipePage(${top.id})">${t('sug_ready_btn')}</button>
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

function formatIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return '';
  if (!iso.startsWith('PT')) return iso.trim();
  const hours = iso.match(/(\d+)H/);
  const mins = iso.match(/(\d+)M/);
  const parts = [];
  if (hours) parts.push(`${hours[1]}h`);
  if (mins) parts.push(`${mins[1]} min`);
  return parts.join(' ') || iso;
}

function splitStepsIntoLines(rawSteps) {
  const text = (rawSteps || '').trim();
  if (!text) return [];
  if (text.includes('\n')) {
    return text.split('\n').map(s => s.trim()).filter(Boolean);
  }
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map(s => s.trim())
    .filter(Boolean);
}

async function fetchAndOpenMealById(idMeal) {
  try {
    const res = await fetch(`https://www.themealdb.com/api/json/v1/1/lookup.php?i=${encodeURIComponent(idMeal)}`);
    const data = await res.json();
    if (data.meals && data.meals[0]) {
      const parsed = parseMealDBItem(data.meals[0]);
      webRecipesCache[parsed.webId] = parsed;
      openRecipePage(parsed, true, false);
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

      const cleanDesc = typeof recipeData.description === 'string'
        ? recipeData.description.replace(/<[^>]*>/g, '').trim()
        : '';
      document.getElementById('rec-intro').value = cleanDesc;

      const yieldVal = Array.isArray(recipeData.recipeYield)
        ? recipeData.recipeYield[0]
        : (recipeData.recipeYield || '');
      document.getElementById('rec-servings').value = String(yieldVal).trim();
      document.getElementById('rec-prep').value = formatIsoDuration(recipeData.prepTime);
      document.getElementById('rec-cook').value = formatIsoDuration(recipeData.cookTime);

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
      document.getElementById('rec-steps').value = stepsText.replace(/<[^>]*>/g, '').trim();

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

// 6. Búsqueda, Modo Cocina y Vista Póster de Receta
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
          openRecipePage(parsed, true, true);
          return;
        }
      } catch (err) {}
    }

    if (localRecipes.length > 0) {
      const random = localRecipes[Math.floor(Math.random() * localRecipes.length)];
      openRecipePage(random, false, true);
    }
  };
}

function openLocalRecipePage(id) {
  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").get(id).onsuccess = (e) => {
    if (e.target.result) openRecipePage(e.target.result, false, false);
  };
}

function openWebRecipePage(webId) {
  const item = webRecipesCache[webId];
  if (item) openRecipePage(item, true, false);
}

async function setCookingModeState(enable) {
  const page = document.getElementById('view-receta');
  const btn = document.getElementById('cooking-mode-btn');
  isCookingMode = enable;

  if (page) page.classList.toggle('cooking-active', enable);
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

function shareRecipeText(recipe) {
  const parts = [recipe.name];
  if (recipe.intro) parts.push(recipe.intro);
  if (recipe.ingredients?.length) {
    parts.push(`${currentLang === 'en' ? 'Ingredients' : 'Ingredientes'}: ${recipe.ingredients.join(', ')}`);
  }
  if (recipe.steps) {
    parts.push(`${currentLang === 'en' ? 'Method' : 'Método'}:\n${recipe.steps}`);
  }
  const text = parts.join('\n\n');
  if (navigator.share) {
    navigator.share({ title: recipe.name, text }).catch(() => {});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(text);
    showToast(t('toast_shared'));
  }
}

function openRecipePage(recipe, isFromWeb, allowAnother = false) {
  setCookingModeState(false);

  const have = recipe.ingredients.filter(i => hasIngredient(i));
  const miss = recipe.ingredients.filter(i => !hasIngredient(i));

  const forkIconBig = `<svg width="56" height="56" viewBox="0 0 24 24"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`;

  const imgBox = document.getElementById('detail-rec-img');
  imgBox.innerHTML = recipe.thumb
    ? `<img src="${recipe.thumb}" alt="${recipe.name}" class="poster-hero-img" />`
    : `<div class="poster-hero-placeholder">${forkIconBig}</div>`;

  document.getElementById('detail-rec-cat').innerText = isFromWeb
    ? `WEB · ${formatCatLabel(recipe.category)}`
    : formatCatLabel(recipe.category);
  document.getElementById('detail-rec-title').innerText = recipe.name;

  // Línea de metadatos centrada bajo el título
  const metaChunks = [
    recipe.servings ? `${t('meta_servings')}: ${recipe.servings}` : '',
    recipe.prepTime ? `${t('meta_prep')}: ${recipe.prepTime}` : '',
    recipe.cookTime ? `${t('meta_cook')}: ${recipe.cookTime}` : '',
    recipe.restTime ? `${t('meta_rest')}: ${recipe.restTime}` : '',
    recipe.ingredients?.length ? `${recipe.ingredients.length} ${t('meta_ings')}` : ''
  ].filter(Boolean);

  const metaLineEl = document.getElementById('detail-rec-meta-line');
  metaLineEl.innerHTML = metaChunks.join('<span class="poster-meta-sep">|</span>');

  // Acciones rápidas (Groceries, Guardar/Guardada, Compartir)
  const quickRow = document.getElementById('detail-quick-actions');
  const encodedMiss = JSON.stringify(miss).replace(/"/g, '&quot;');
  const groceriesAction = miss.length > 0
    ? `onclick="sendMissingToReminders(${encodedMiss})"`
    : `onclick="switchTab('despensa')"`;

  const saveActionBtn = isFromWeb
    ? `<button type="button" class="poster-quick-btn" onclick="saveWebRecipe('${recipe.webId}')">
         <svg width="20" height="20" viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
         <span>${t('quick_save')}</span>
       </button>`
    : `<button type="button" class="poster-quick-btn" onclick="showToast('${t('quick_saved')}')">
         <svg width="20" height="20" viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
         <span>${t('quick_saved')}</span>
       </button>`;

  const sharePayload = encodeURIComponent(JSON.stringify(recipe));
  quickRow.innerHTML = `
    <button type="button" class="poster-quick-btn" ${groceriesAction}>
      <svg width="20" height="20" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
      <span>${t('quick_groceries')}</span>
    </button>
    ${saveActionBtn}
    <button type="button" class="poster-quick-btn" onclick="shareRecipeText(JSON.parse(decodeURIComponent('${sharePayload}')))">
      <svg width="20" height="20" viewBox="0 0 24 24"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
      <span>${t('quick_share')}</span>
    </button>
  `;

  // Estado en Groceries
  const statusBox = document.getElementById('detail-rec-status');
  if (miss.length === 0) {
    statusBox.innerHTML = `<div class="alert-ready">${currentLang === 'en' ? 'You have all ingredients at home!' : '¡Tienes todos los ingredientes en casa!'}</div>`;
  } else {
    statusBox.innerHTML = `
      <div class="alert-missing">
        <strong>${currentLang === 'en' ? `Missing ${miss.length} ingredient(s):` : `Te faltan ${miss.length} ingrediente(s):`}</strong> ${miss.join(', ')}.
      </div>
    `;
  }

  // Introducción
  const introEl = document.getElementById('detail-rec-intro');
  if (recipe.intro && recipe.intro.trim()) {
    introEl.innerText = recipe.intro.trim();
    introEl.classList.remove('hidden');
  } else {
    introEl.innerText = '';
    introEl.classList.add('hidden');
  }

  // Ingredientes en orden de uso
  document.getElementById('detail-rec-ings').innerHTML = `
    <div class="modal-subhead">
      ${currentLang === 'en' ? `Ingredients (${recipe.ingredients.length})` : `Ingredientes (${recipe.ingredients.length})`}
    </div>
    ${have.map(i => `<span class="ing-tag have" onclick="this.classList.toggle('checked')">✓ ${i}</span>`).join('')}
    ${miss.map(i => `<span class="ing-tag need" onclick="this.classList.toggle('checked')">+ ${i}</span>`).join('')}
  `;

  // Preparación / Método
  const stepsCard = document.getElementById('detail-steps-card');
  const stepsBox = document.getElementById('detail-rec-steps');
  const stepsLines = splitStepsIntoLines(recipe.steps);

  if (stepsLines.length > 0) {
    stepsCard.classList.remove('hidden');
    stepsBox.innerHTML =
      `<div class="modal-subhead">${currentLang === 'en' ? 'Method' : 'Método'}</div>` +
      stepsLines.map(line => `<div class="step-line" onclick="this.classList.toggle('checked')">${line}</div>`).join('');
  } else {
    stepsCard.classList.add('hidden');
    stepsBox.innerHTML = '';
  }

  // Notas y consejos
  const notesCard = document.getElementById('detail-notes-card');
  const notesBox = document.getElementById('detail-rec-notes');
  if (recipe.notes && recipe.notes.trim()) {
    notesCard.classList.remove('hidden');
    notesBox.innerText = recipe.notes.trim();
  } else {
    notesCard.classList.add('hidden');
    notesBox.innerText = '';
  }

  // Acciones secundarias
  const actionsBox = document.getElementById('detail-actions');
  let buttonsHtml = '';

  if (miss.length > 0) {
    buttonsHtml += `<button type="button" class="btn-send-missing" onclick="sendMissingToReminders(${encodedMiss})">${currentLang === 'en' ? 'Add missing to Groceries' : 'Anotar faltantes en Groceries'}</button>`;
  }

  if (allowAnother) {
    buttonsHtml += `<button type="button" class="chip full-btn" onclick="surpriseRecipe()">${currentLang === 'en' ? 'Try another suggestion' : 'Probar otra sugerencia'}</button>`;
  }

  if (!isFromWeb && recipe.id) {
    buttonsHtml += `<button type="button" class="btn-danger-outline" onclick="deleteRecipe(${recipe.id})">${t('btn_delete_rec')}</button>`;
  }

  actionsBox.innerHTML = buttonsHtml;

  switchTab('receta', 'forward');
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
  const intro = document.getElementById('rec-intro').value.trim();
  const servings = document.getElementById('rec-servings').value.trim();
  const prepTime = document.getElementById('rec-prep').value.trim();
  const cookTime = document.getElementById('rec-cook').value.trim();
  const restTime = document.getElementById('rec-rest').value.trim();
  const ingredients = document.getElementById('rec-ing').value
    .split(',')
    .map(i => i.trim().toLowerCase())
    .filter(Boolean);
  const steps = document.getElementById('rec-steps').value.trim();
  const notes = document.getElementById('rec-notes').value.trim();

  if (!name || ingredients.length === 0) {
    showToast(t('toast_missing_fields'));
    return;
  }

  const newRecipe = {
    name,
    category,
    intro,
    servings,
    prepTime,
    cookTime,
    restTime,
    ingredients,
    steps,
    notes
  };

  const tx = db.transaction("recetas", "readwrite");
  tx.objectStore("recetas").add(newRecipe);

  tx.oncomplete = () => {
    ['rec-name', 'rec-intro', 'rec-servings', 'rec-prep', 'rec-cook', 'rec-rest', 'rec-ing', 'rec-steps', 'rec-notes']
      .forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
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
    intro: item.intro || "",
    servings: item.servings || "",
    prepTime: item.prepTime || "",
    cookTime: item.cookTime || "",
    restTime: item.restTime || "",
    ingredients: item.ingredients,
    steps: item.steps,
    notes: item.notes || ""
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
    if (currentView === 'receta') {
      goBack();
    }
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
    intro: meal.strArea ? `${meal.strArea} · ${meal.strCategory || ''}`.trim() : "",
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
    servings: item.servings ? `${item.servings}` : "",
    prepTime: item.prepTimeMinutes ? `${item.prepTimeMinutes} min` : "",
    cookTime: item.cookTimeMinutes ? `${item.cookTimeMinutes} min` : "",
    thumb: item.image,
    ingredients: (item.ingredients || []).map(i => i.toLowerCase()),
    steps: Array.isArray(item.instructions) ? item.instructions.map((s, idx) => `${idx + 1}. ${s}`).join('\n') : ""
  };
}

// 8. Renderizar Cookbook limpio (Foto + Categoría/Estado + Nombre)
function renderRecipes() {
  const container = document.getElementById('recipes-list');
  if (!container || !db) return;

  const query = (document.getElementById('rec-search')?.value || '').trim().toLowerCase();
  const tx = db.transaction("recetas", "readonly");

  const forkIconSvg = `<svg width="28" height="28" viewBox="0 0 24 24"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`;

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

      const thumbHtml = r.thumb
        ? `<img src="${r.thumb}" alt="${r.name}" class="recipe-thumb" />`
        : `<div class="recipe-thumb-placeholder">${forkIconSvg}</div>`;

      return `
        <div class="recipe-card" onclick="openLocalRecipePage(${r.id})" role="button" tabindex="0">
          <div class="recipe-main-row">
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
              <h3 class="recipe-title-clean">${r.name}</h3>
            </div>
            <span class="chevron">›</span>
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

            const thumbHtml = r.thumb
              ? `<img src="${r.thumb}" alt="${r.name}" class="recipe-thumb" />`
              : `<div class="recipe-thumb-placeholder">${forkIconSvg}</div>`;

            return `
              <div class="recipe-card" onclick="openWebRecipePage('${r.webId}')" role="button" tabindex="0">
                <div class="recipe-main-row">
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
                    <h3 class="recipe-title-clean">${r.name}</h3>
                  </div>
                  <span class="chevron">›</span>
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

// 11. Navegación fluida entre páginas y Swipes interactivos
function switchTab(tab, direction = 'forward') {
  if (tab === currentView) return;

  if (currentView === 'receta' && tab !== 'receta') {
    setCookingModeState(false);
  }

  if (tab === 'receta') {
    previousView = currentView === 'receta' ? 'cocinar' : currentView;
  }

  const views = ['home', 'cocinar', 'receta', 'agregar', 'despensa', 'ajustes'];
  views.forEach(v => {
    const el = document.getElementById('view-' + v);
    if (!el) return;
    el.classList.add('hidden');
    el.classList.remove('anim-enter-right', 'anim-enter-left', 'dragging');
    el.style.transform = '';
    el.style.opacity = '';
  });

  const nextEl = document.getElementById('view-' + tab);
  nextEl.classList.remove('hidden');
  nextEl.classList.add(direction === 'back' ? 'anim-enter-left' : 'anim-enter-right');

  document.body.classList.toggle('viewing-recipe-poster', tab === 'receta');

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

function goBack() {
  if (currentView === 'receta') {
    switchTab(previousView || 'cocinar', 'back');
  } else {
    switchTab('home', 'back');
  }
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
    setTimeout(() => goBack(), 160);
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
