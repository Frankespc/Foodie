let db;
let pantry = JSON.parse(localStorage.getItem('my_pantry') || '[]');
let currentFilter = 'todas';
let currentView = 'home';

// Configuración opcional de Atajos
let shortcutConfig = JSON.parse(localStorage.getItem('shortcut_config') || JSON.stringify({
  readName: "",
  writeName: "",
  lastSync: null
}));

const TITLES = {
  home: 'Mi Cocina',
  cocinar: 'Recetario',
  agregar: 'Nueva Receta',
  despensa: 'Despensa',
  conexiones: 'Conexiones'
};

// Recetas iniciales para que el buscador funcione desde el primer momento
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
const request = indexedDB.open("RecetarioDB", 1);

request.onupgradeneeded = (e) => {
  db = e.target.result;
  if (!db.objectStoreNames.contains("recetas")) {
    const store = db.createObjectStore("recetas", { keyPath: "id", autoIncrement: true });
    // Cargar recetas iniciales la primera vez
    STARTER_RECIPES.forEach(r => store.add(r));
  }
};

request.onsuccess = (e) => {
  db = e.target.result;
  checkUrlIngredients();
  loadConnectionsUI();
  refreshAll();
};

function refreshAll() {
  renderPantry();
  renderRecipes();
  updateHomeStats();
}

// 2. Conexiones opcionales con Apple Shortcuts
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
  const r = document.getElementById('cfg-read-shortcut').value.trim();
  const w = document.getElementById('cfg-write-shortcut').value.trim();
  shortcutConfig.readName = r;
  shortcutConfig.writeName = w;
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
    alert("Aún no has configurado un Atajo de lectura. Puedes usar la app manualmente o configurar el nombre en Conexiones.");
    switchTab('conexiones');
    return;
  }
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutConfig.readName)}`;
}

// Alias por compatibilidad
const runShortcutsSync = runReadShortcut;

function sendMissingToReminders(missingArray) {
  if (!missingArray || missingArray.length === 0) return;
  if (!shortcutConfig.writeName) {
    alert(`Te faltan: ${missingArray.join(', ')}.\n\nSi quieres que se anoten solos en Recordatorios, configura el nombre de tu Atajo en la sección Conexiones.`);
    return;
  }
  const textPayload = missingArray.join(', ');
  const url = `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutConfig.writeName)}&input=text&text=${encodeURIComponent(textPayload)}`;
  window.location.href = url;
}

// Leer ingredientes recibidos desde Shortcuts (?items=...)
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

// 3. Actualizar contadores en HomeView
function updateHomeStats() {
  document.getElementById('card-pan-count').innerText = pantry.length;

  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = (e) => {
    const recipes = e.target.result;
    const readyCount = recipes.filter(r => r.ingredients.every(i => hasIngredient(i))).length;

    document.getElementById('card-rec-count').innerText = recipes.length;
    document.getElementById('home-stats').innerText = `${readyCount} listas · ${pantry.length} ing.`;
  };
}

// 4. Buscador y "Sorpréndeme"
function searchFromHome() {
  const q = document.getElementById('home-search').value.trim();
  document.getElementById('rec-search').value = q;
  switchTab('cocinar');
  renderRecipes();
}

function quickFilter(term) {
  document.getElementById('rec-search').value = term;
  switchTab('cocinar');
  renderRecipes();
}

function surpriseRecipe() {
  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = (e) => {
    const recipes = e.target.result;
    if (recipes.length === 0) {
      alert("Aún no tienes recetas guardadas. ¡Agrega tu primera receta!");
      switchTab('agregar');
      return;
    }

    const random = recipes[Math.floor(Math.random() * recipes.length)];
    const have = random.ingredients.filter(i => hasIngredient(i));
    const miss = random.ingredients.filter(i => !hasIngredient(i));

    document.getElementById('modal-rec-cat').innerText = random.category;
    document.getElementById('modal-rec-title').innerText = random.name;

    const statusBox = document.getElementById('modal-rec-status');
    const actionsBox = document.getElementById('modal-actions');

    if (miss.length === 0) {
      statusBox.innerHTML = `<div class="alert-ready">¡Tienes todos los ingredientes en casa para prepararlo!</div>`;
      actionsBox.innerHTML = `
        <button class="orange-btn full-btn" onclick="openRecipeDetail('${random.name}')">Ver receta</button>
        <button class="chip full-btn" onclick="surpriseRecipe()">Probar otra sugerencia</button>
      `;
    } else {
      statusBox.innerHTML = `
        <div class="alert-missing">
          <strong>Te faltan ${miss.length} ingrediente(s):</strong> ${miss.join(', ')}.
        </div>
      `;
      const encodedMiss = JSON.stringify(miss).replace(/"/g, '&quot;');
      actionsBox.innerHTML = `
        <button class="orange-btn full-btn" onclick="sendMissingToReminders(${encodedMiss})">
          Anotar faltantes en Groceries
        </button>
        <button class="chip full-btn" onclick="surpriseRecipe()">Probar otra sugerencia</button>
      `;
    }

    document.getElementById('modal-rec-ings').innerHTML = `
      ${have.map(i => `<span class="ing-tag have">✓ ${i}</span>`).join('')}
      ${miss.map(i => `<span class="ing-tag need">+ ${i}</span>`).join('')}
    `;

    document.getElementById('surprise-modal').classList.remove('hidden');
  };
}

function openRecipeDetail(name) {
  document.getElementById('surprise-modal').classList.add('hidden');
  document.getElementById('rec-search').value = name;
  switchTab('cocinar');
  renderRecipes();
}

function closeSurpriseModal(e) {
  if (e.target.id === 'surprise-modal') {
    document.getElementById('surprise-modal').classList.add('hidden');
  }
}

function setFilter(cat, btn) {
  currentFilter = cat;
  document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderRecipes();
}

// 5. Guardar y eliminar recetas en IndexedDB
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
    switchTab('cocinar');
    refreshAll();
  };
}

function deleteRecipe(id) {
  if (!confirm("¿Eliminar esta receta?")) return;
  const tx = db.transaction("recetas", "readwrite");
  tx.objectStore("recetas").delete(id);
  tx.oncomplete = () => refreshAll();
}

// 6. Renderizar lista de recetas
function renderRecipes() {
  const container = document.getElementById('recipes-list');
  const query = (document.getElementById('rec-search')?.value || '').trim().toLowerCase();
  const tx = db.transaction("recetas", "readonly");

  tx.objectStore("recetas").getAll().onsuccess = (e) => {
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

    if (recipes.length === 0) {
      container.innerHTML = `
        <div class="white-card" style="text-align:center;">
          <p class="muted-text" style="margin-bottom:12px;">No se encontraron recetas con ese filtro.</p>
          <button class="orange-btn full-btn" onclick="switchTab('agregar')">+ Crear nueva receta</button>
        </div>`;
      return;
    }

    recipes.sort((a, b) => {
      const missA = a.ingredients.filter(i => !hasIngredient(i)).length;
      const missB = b.ingredients.filter(i => !hasIngredient(i)).length;
      return missA - missB;
    });

    container.innerHTML = recipes.map(r => {
      const have = r.ingredients.filter(i => hasIngredient(i));
      const miss = r.ingredients.filter(i => !hasIngredient(i));
      const isReady = miss.length === 0;
      const encodedMiss = JSON.stringify(miss).replace(/"/g, '&quot;');

      return `
        <div class="recipe-card">
          <div class="recipe-top">
            <div>
              <span class="recipe-cat">${r.category}</span>
              <div class="recipe-title">${r.name}</div>
            </div>
            <span class="status-pill ${isReady ? 'ok' : 'miss'}">
              ${isReady ? '¡Lista!' : `Faltan ${miss.length}`}
            </span>
          </div>
          <div>
            ${have.map(i => `<span class="ing-tag have">✓ ${i}</span>`).join('')}
            ${miss.map(i => `<span class="ing-tag need">+ ${i}</span>`).join('')}
          </div>
          ${r.steps ? `<p style="font-size:14px; color:#3a3a3c; white-space:pre-line; margin:10px 0 0;">${r.steps}</p>` : ''}
          <div class="recipe-footer">
            <button class="btn-delete" style="padding:0;" onclick="deleteRecipe(${r.id})">Eliminar</button>
            ${!isReady ? `<button class="btn-send-missing" onclick="sendMissingToReminders(${encodedMiss})">+ Anotar faltantes en Groceries</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  };
}

// 7. Gestión de Despensa
function renderPantry() {
  const box = document.getElementById('pantry-pills');
  if (pantry.length === 0) {
    box.innerHTML = `<p class="muted-text">Aún no hay ingredientes en despensa. Agrega algunos aquí abajo o sincroniza desde Conexiones.</p>`;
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

// 8. Exportar e Importar respaldo JSON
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

// 9. Navegación fluida y Swipes interactivos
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
