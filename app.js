let db;
let pantry = JSON.parse(localStorage.getItem('my_pantry') || '[]');
let currentFilter = 'todas';
let currentView = 'home';
let isIngredientSearch = false;
let webRecipesCache = {};

let shortcutConfig = JSON.parse(localStorage.getItem('shortcut_config') || JSON.stringify({
  readName: "",
  writeName: "",
  lastSync: null
}));

const TITLES = {
  home: 'Mi Cocina',
  cocinar: 'Mi Recetario',
  agregar: 'Nueva Receta',
  despensa: 'Despensa',
  conexiones: 'Conexiones'
};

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

const STARTER_RECIPES = [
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

// 1. Inicializar IndexedDB
const request = indexedDB.open("RecetarioDB", 3);

request.onupgradeneeded = (e) => {
  db = e.target.result;
  let store;
  if (!db.objectStoreNames.contains("recetas")) {
    store = db.createObjectStore("recetas", { keyPath: "id", autoIncrement: true });
    STARTER_RECIPES.forEach(r => store.add(r));
  } else {
    store = e.currentTarget.transaction.objectStore("recetas");
    store.count().onsuccess = (ev) => {
      if (ev.target.result === 0) {
        STARTER_RECIPES.forEach(r => store.add(r));
      }
    };
  }
};

request.onsuccess = (e) => {
  db = e.target.result;
  checkUrlIngredients();
  checkImportUrlParam();
  loadConnectionsUI();
  refreshAll();
};

function refreshAll() {
  renderPantry();
  renderRecipes();
  updateHomeStats();
  renderProactiveSuggestion();
}

// 2. Sugerencia Proactiva: SOLO recomienda lo que se puede hacer con los ingredientes disponibles
function renderProactiveSuggestion() {
  const box = document.getElementById('proactive-card');
  if (!box) return;

  if (pantry.length === 0) {
    box.innerHTML = `
      <div class="white-card" style="margin-bottom: 22px;">
        <span style="font-size:11px; font-weight:800; color:var(--muted); letter-spacing:0.4px;">SUGERENCIA INTELIGENTE</span>
        <div style="font-size:16px; font-weight:700; margin:4px 0;">Agrega tus ingredientes en casa</div>
        <p class="muted-text" style="margin-bottom:12px;">Cuando registres lo que tienes en tu despensa, te sugeriré automáticamente platillos que puedas preparar al 100%.</p>
        <button class="chip" onclick="switchTab('despensa')">+ Añadir ingredientes a Despensa</button>
      </div>
    `;
    return;
  }

  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = async (e) => {
    const recipes = e.target.result;

    // Filtrar recetas locales donde tenemos TODOS los ingredientes
    const readyLocal = recipes.filter(r => r.ingredients.every(i => hasIngredient(i)));

    if (readyLocal.length > 0) {
      const top = readyLocal[0];
      box.innerHTML = `
        <div class="white-card" style="border-left: 4px solid #34c759; margin-bottom: 22px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <span style="font-size:11px; font-weight:800; color:#1e7e34; letter-spacing:0.4px;">✓ PUEDES PREPARAR HOY CON TU DESPENSA</span>
            <span style="font-size:12px; color:var(--muted);">${top.category}</span>
          </div>
          <div style="font-size:18px; font-weight:700; margin-bottom:6px;">${top.name}</div>
          <p class="muted-text" style="margin-bottom:12px;">Tienes todos los ingredientes: <strong>${top.ingredients.join(', ')}</strong>.</p>
          <button class="orange-btn" style="padding:10px 16px; font-size:13px;" onclick="openLocalRecipeModal(${top.id})">Ver receta completa</button>
        </div>
      `;
      return;
    }

    // Si no hay receta local completa, buscar proactivamente en la web usando su ingrediente principal
    const mainIng = pantry[0];
    const apiTerm = ES_TO_EN[mainIng] || mainIng;
    try {
      const res = await fetch(`https://themealdb.com{encodeURIComponent(apiTerm)}`);
      const data = await res.json();
      if (data.meals && data.meals.length > 0) {
        const meal = data.meals[0];
        box.innerHTML = `
          <div class="white-card" style="border-left: 4px solid var(--orange); margin-bottom: 22px;">
            <span style="font-size:11px; font-weight:800; color:var(--orange); letter-spacing:0.4px;">💡 IDEA CON TU INGREDIENTE: ${mainIng.toUpperCase()}</span>
            <div style="font-size:17px; font-weight:700; margin:6px 0;">${meal.strMeal}</div>
            <p class="muted-text" style="margin-bottom:12px;">Encontramos esta opción usando <strong>${mainIng}</strong> de tu despensa.</p>
            <button class="orange-btn" style="padding:10px 16px; font-size:13px;" onclick="fetchAndOpenMealById('${meal.idMeal}')">Leer artículo</button>
          </div>
        `;
        return;
      }
    } catch (err) {}

    box.innerHTML = `
      <div class="white-card" style="margin-bottom: 22px;">
        <span style="font-size:11px; font-weight:800; color:var(--orange); letter-spacing:0.4px;">TU DESPENSA ACTIVA</span>
        <div style="font-size:16px; font-weight:700; margin:4px 0;">Tienes ${pantry.length} ingrediente(s) listos</div>
        <p class="muted-text" style="margin-bottom:12px;">Explora el recetario para ver qué platillos aprovechan mejor tus ingredientes.</p>
        <button class="chip" onclick="switchTab('cocinar')">Explorar recetario</button>
      </div>
    `;
  };
}

async function fetchAndOpenMealById(idMeal) {
  try {
    const res = await fetch(`https://themealdb.com{idMeal}`);
    const data = await res.json();
    if (data.meals && data.meals[0]) {
      const parsed = parseMealDBItem(data.meals[0]);
      webRecipesCache[parsed.webId] = parsed;
      showArticleModal(parsed, true, false);
    }
  } catch (err) {
    alert("No se pudo cargar la receta.");
  }
}

// 3. Extractor de artículos web por URL
async function extractRecipeFromUrl(customUrl = null) {
  const input = document.getElementById('import-recipe-url');
  const url = (customUrl || input.value).trim();

  if (!url || !url.startsWith('http')) {
    alert("Pega un enlace válido que empiece con http:// o https://");
    return;
  }

  const btn = input.nextElementSibling;
  const originalText = btn.innerText;
  btn.innerText = "Leyendo...";
  btn.disabled = true;

  try {
    const proxyUrl = `https://allorigins.win{encodeURIComponent(url)}`;
    const response = await fetch(proxyUrl);
    const data = await response.json();

    if (!data.contents) throw new Error("Sin contenido");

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
      alert("¡Artículo extraído! Revisa los campos abajo y toca Guardar Receta.");
    } else {
      document.getElementById('rec-name').value = doc.querySelector('h1')?.innerText.trim() || doc.title;
      alert("Se extrajo el título del artículo, completa los ingredientes abajo.");
    }
  } catch (err) {
    alert("Este sitio bloqueó la lectura automática.");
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

// 4. Conexiones opcionales con Apple Shortcuts
function loadConnectionsUI() {
  const readInput = document.getElementById('cfg-read-shortcut');
  const writeInput = document.getElementById('cfg-write-shortcut');
  const urlDisplay = document.getElementById('app-url-display');
  const syncLabel = document.getElementById('last-sync-label');

  if (readInput) readInput.value = shortcutConfig.readName || "";
  if (writeInput) writeInput.value = shortcutConfig.writeName || "";
  if (urlDisplay) urlDisplay.innerText = `${window.location.origin}${window.location.pathname}?items=`;
  if (syncLabel && shortcutConfig.lastSync) {
    syncLabel.innerText = `Última sincronización: ${shortcutConfig.lastSync}`;
  }
}

function saveShortcutConfig() {
  shortcutConfig.readName = document.getElementById('cfg-read-shortcut').value.trim();
  shortcutConfig.writeName = document.getElementById('cfg-write-shortcut').value.trim();
  localStorage.setItem('shortcut_config', JSON.stringify(shortcutConfig));
  alert("Configuración guardada.");
}

function copyAppUrl() {
  const url = `${window.location.origin}${window.location.pathname}?items=`;
  navigator.clipboard.writeText(url);
  alert("Enlace copiado al portapapeles.");
}

function runReadShortcut() {
  if (!shortcutConfig.readName) {
    switchTab('conexiones');
    return;
  }
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutConfig.readName)}`;
}

function sendMissingToReminders(missingArray) {
  if (!missingArray || missingArray.length === 0) return;
  if (!shortcutConfig.writeName) {
    alert(`Ingredientes faltantes:\n• ${missingArray.join('\n• ')}\n\nConfigura tu Atajo de escritura en Conexiones si deseas enviarlos directo a Recordatorios.`);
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

      const now = new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
      shortcutConfig.lastSync = `${now} (${pantry.length} ingredientes)`;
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

  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = (e) => {
    const recipes = e.target.result;
    document.getElementById('card-rec-count').innerText = recipes.length;
    document.getElementById('home-stats').innerText = `${recipes.length} recetas · ${pantry.length} ing.`;
  };
}

// 5. Búsqueda y Visor de Artículo
function searchFromHome() {
  const q = document.getElementById('home-search').value.trim();
  // Detectar si el usuario busca por uno de sus ingredientes o está explorando un platillo
  isIngredientSearch = pantry.some(p => p === q.toLowerCase());
  document.getElementById('rec-search').value = q;
  switchTab('cocinar');
  renderRecipes();
}

function quickFilter(term, byIngredient = false) {
  isIngredientSearch = byIngredient;
  document.getElementById('rec-search').value = term;
  switchTab('cocinar');
  renderRecipes();
}

function onRecipeSearchInput() {
  const q = document.getElementById('rec-search').value.trim().toLowerCase();
  isIngredientSearch = pantry.some(p => p === q);
  renderRecipes();
}

async function surpriseRecipe() {
  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = async (e) => {
    const localRecipes = e.target.result;
    const useWeb = localRecipes.length === 0 || Math.random() > 0.4;

    if (useWeb) {
      try {
        const res = await fetch('https://themealdb.com');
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

function showArticleModal(recipe, isFromWeb, allowAnother = false) {
  const have = recipe.ingredients.filter(i => hasIngredient(i));
  const miss = recipe.ingredients.filter(i => !hasIngredient(i));

  const imgBox = document.getElementById('modal-rec-img');
  imgBox.innerHTML = recipe.thumb
    ? `<img src="${recipe.thumb}" alt="${recipe.name}" style="width:100%; height:180px; object-fit:cover; border-radius:16px; margin-bottom:12px;" />`
    : '';

  document.getElementById('modal-rec-cat').innerText = isFromWeb ? `🌐 ARTÍCULO WEB · ${recipe.category}` : recipe.category;
  document.getElementById('modal-rec-title').innerText = recipe.name;

  const statusBox = document.getElementById('modal-rec-status');
  if (miss.length === 0) {
    statusBox.innerHTML = `<div class="alert-ready">¡Tienes todos los ingredientes en casa para prepararlo!</div>`;
  } else {
    statusBox.innerHTML = `
      <div class="alert-missing">
        <strong>Te faltan ${miss.length} ingrediente(s):</strong> ${miss.join(', ')}.
      </div>
    `;
  }

  document.getElementById('modal-rec-ings').innerHTML = `
    <div style="font-weight:700; font-size:14px; margin-bottom:6px;">Ingredientes (${recipe.ingredients.length})</div>
    ${have.map(i => `<span class="ing-tag have">✓ ${i}</span>`).join('')}
    ${miss.map(i => `<span class="ing-tag need">+ ${i}</span>`).join('')}
  `;

  document.getElementById('modal-rec-steps').innerHTML = recipe.steps
    ? `<div style="font-weight:700; font-size:14px; color:var(--text); margin-bottom:6px;">Preparación</div>${recipe.steps}`
    : '';

  const actionsBox = document.getElementById('modal-actions');
  let buttonsHtml = '';

  if (isFromWeb) {
    buttonsHtml += `<button class="orange-btn full-btn" onclick="saveWebRecipe('${recipe.webId}'); document.getElementById('surprise-modal').classList.add('hidden');">+ Guardar en mi Recetario</button>`;
  }

  if (miss.length > 0) {
    const encodedMiss = JSON.stringify(miss).replace(/"/g, '&quot;');
    buttonsHtml += `<button class="chip full-btn" onclick="sendMissingToReminders(${encodedMiss})">Anotar faltantes en Groceries</button>`;
  }

  if (allowAnother) {
    buttonsHtml += `<button class="chip full-btn" onclick="surpriseRecipe()">Probar otra sugerencia</button>`;
  }

  buttonsHtml += `<button class="chip full-btn" onclick="document.getElementById('surprise-modal').classList.add('hidden')">Cerrar lectura</button>`;
  actionsBox.innerHTML = buttonsHtml;

  document.getElementById('surprise-modal').classList.remove('hidden');
}

function closeSurpriseModal(e) {
  if (e.target.id === 'surprise-modal') {
    document.getElementById('surprise-modal').classList.add('hidden');
  }
}

function setFilter(cat, btn) {
  isIngredientSearch = false;
  currentFilter = cat;
  document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderRecipes();
}

// 6. Guardar y eliminar recetas en IndexedDB
function saveRecipe() {
  const name = document.getElementById('rec-name').value.trim();
  const category = document.getElementById('rec-cat').value;
  const ingredients = document.getElementById('rec-ing').value
    .split(',')
    .map(i => i.trim().toLowerCase())
    .filter(Boolean);
  const steps = document.getElementById('rec-steps').value.trim();

  if (!name || ingredients.length === 0) {
    alert("Escribe el nombre y al menos un ingrediente.");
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
    alert(`"${item.name}" guardada en tu recetario local.`);
    refreshAll();
  };
}

function deleteRecipe(id) {
  if (!confirm("¿Eliminar esta receta?")) return;
  const tx = db.transaction("recetas", "readwrite");
  tx.objectStore("recetas").delete(id);
  tx.oncomplete = () => refreshAll();
}

// Normalizadores de APIs abiertas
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

// 7. Renderizar recetas (Oculta alertas de faltantes si busca por ingrediente, las muestra al explorar)
function renderRecipes() {
  const container = document.getElementById('recipes-list');
  const query = (document.getElementById('rec-search')?.value || '').trim().toLowerCase();
  const tx = db.transaction("recetas", "readonly");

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
      const have = r.ingredients.filter(i => hasIngredient(i));
      const miss = r.ingredients.filter(i => !hasIngredient(i));
      const isReady = miss.length === 0;
      const encodedMiss = JSON.stringify(miss).replace(/"/g, '&quot;');

      return `
        <div class="recipe-card">
          <div class="recipe-top" onclick="openLocalRecipeModal(${r.id})" style="cursor:pointer;">
            <div>
              <span class="recipe-cat">${r.category}</span>
              <div class="recipe-title">${r.name}</div>
            </div>
            ${showMissingBadges ? `
              <span class="status-pill ${isReady ? 'ok' : 'miss'}">
                ${isReady ? '¡Lista!' : `Faltan ${miss.length}`}
              </span>
            ` : ''}
          </div>
          <div>
            ${have.map(i => `<span class="ing-tag have">✓ ${i}</span>`).join('')}
            ${miss.map(i => `<span class="ing-tag ${showMissingBadges ? 'need' : 'have'}">${showMissingBadges ? '+ ' : ''}${i}</span>`).join('')}
          </div>
          <div class="recipe-footer">
            <button class="btn-delete" style="padding:0;" onclick="deleteRecipe(${r.id})">Eliminar</button>
            <div style="display:flex; gap:6px;">
              <button class="chip" style="padding:6px 12px; font-size:12px;" onclick="openLocalRecipeModal(${r.id})">Leer receta</button>
              ${(showMissingBadges && !isReady) ? `<button class="btn-send-missing" onclick="sendMissingToReminders(${encodedMiss})">+ Groceries</button>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');

    if (recipes.length === 0 && !query) {
      html = `
        <div class="white-card" style="text-align:center;">
          <p class="muted-text" style="margin-bottom:12px;">No hay recetas en esta categoría.</p>
          <button class="orange-btn full-btn" onclick="switchTab('agregar')">+ Crear nueva receta</button>
        </div>`;
    }

    container.innerHTML = html + (query ? `<div id="web-search-results"><p class="muted-text" style="text-align:center; padding:14px;">Buscando artículos de recetas...</p></div>` : '');

    if (query) {
      const apiTerm = ES_TO_EN[query] || query;
      try {
        const [resMealDB, resDummy] = await Promise.all([
          fetch(`https://themealdb.com{encodeURIComponent(apiTerm)}`).then(r => r.json()).catch(() => ({})),
          fetch(`https://dummyjson.com{encodeURIComponent(apiTerm)}`).then(r => r.json()).catch(() => ({}))
        ]);

        const webBox = document.getElementById('web-search-results');
        if (!webBox) return;

        const itemsMeal = (resMealDB.meals || []).slice(0, 6).map(parseMealDBItem);
        const itemsDummy = (resDummy.recipes || []).slice(0, 4).map(parseDummyJSONItem);
        const allWeb = [...itemsMeal, ...itemsDummy];

        if (allWeb.length === 0) {
          webBox.innerHTML = recipes.length === 0
            ? `<div class="white-card" style="text-align:center;"><p class="muted-text">No encontramos "${query}". ¡Créala o pégala desde un enlace!</p><button class="orange-btn full-btn" onclick="switchTab('agregar')">+ Agregar receta</button></div>`
            : '';
          return;
        }

        allWeb.forEach(item => { webRecipesCache[item.webId] = item; });

        webBox.innerHTML = `
          <div class="section-header" style="margin-top:20px;">
            <h2>Resultados en la Web (${allWeb.length})</h2>
            <span class="section-sub">Toca para leer</span>
          </div>
          ${allWeb.map(r => {
            const have = r.ingredients.filter(i => hasIngredient(i));
            const miss = r.ingredients.filter(i => !hasIngredient(i));
            const isReady = miss.length === 0;
            return `
              <div class="recipe-card">
                <div class="recipe-top" onclick="openWebArticleModal('${r.webId}')" style="cursor:pointer;">
                  <div style="display:flex; gap:12px; align-items:center;">
                    ${r.thumb ? `<img src="${r.thumb}" alt="${r.name}" style="width:54px; height:54px; border-radius:12px; object-fit:cover;" />` : ''}
                    <div>
                      <span class="recipe-cat">🌐 WEB · ${r.category}</span>
                      <div class="recipe-title">${r.name}</div>
                    </div>
                  </div>
                  ${showMissingBadges ? `
                    <span class="status-pill ${isReady ? 'ok' : 'miss'}">
                      ${isReady ? '¡Lista!' : `Faltan ${miss.length}`}
                    </span>
                  ` : ''}
                </div>
                <div>
                  ${have.map(i => `<span class="ing-tag have">✓ ${i}</span>`).join('')}
                  ${miss.slice(0, 6).map(i => `<span class="ing-tag ${showMissingBadges ? 'need' : 'have'}">${showMissingBadges ? '+ ' : ''}${i}</span>`).join('')}
                </div>
                <div class="recipe-footer">
                  <button class="chip" style="padding:6px 12px; font-size:12px;" onclick="openWebArticleModal('${r.webId}')">Leer artículo completo</button>
                  <button class="btn-send-missing" onclick="saveWebRecipe('${r.webId}')">+ Guardar</button>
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

// 8. Gestión de Despensa
function renderPantry() {
  const box = document.getElementById('pantry-pills');
  if (pantry.length === 0) {
    box.innerHTML = `<p class="muted-text">Aún no hay ingredientes en despensa. Agrega los que tienes en casa para activar las sugerencias proactivas.</p>`;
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

// 9. Exportar e Importar respaldo JSON
function exportDB() {
  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = (e) => {
    const blob = new Blob([JSON.stringify(e.target.result, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "respaldo-recetas.json";
    a.click();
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
      alert("Recetas importadas");
      refreshAll();
    };
  };
  reader.readAsText(file);
}

// 10. Navegación fluida y Swipes interactivos
function switchTab(tab, direction = 'forward') {
  if (tab === currentView) return;

  const views = ['home', 'cocinar', 'agregar', 'despensa', 'conexiones'];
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

  document.getElementById('page-title').innerText = TITLES[tab];

  const backBtn = document.getElementById('back-btn');
  const subtitle = document.getElementById('top-subtitle');

  if (tab === 'home') {
    backBtn.classList.add('hidden');
    subtitle.classList.remove('hidden');
  } else {
    backBtn.classList.remove('hidden');
    subtitle.classList.add('hidden');
  }

  currentView = tab;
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
