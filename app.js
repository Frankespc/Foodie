let db;
let pantry = JSON.parse(localStorage.getItem('my_pantry') || '[]');
let currentFilter = 'todas';

// Cambia este nombre por el nombre exacto de tu Atajo en iPhone
const SHORTCUT_NAME = "Sincronizar Cocina";

const TITLES = {
  home: 'Mi Cocina',
  cocinar: 'Recetario',
  agregar: 'Nueva Receta',
  despensa: 'Despensa'
};

// 1. Inicializar IndexedDB
const request = indexedDB.open("RecetarioDB", 1);

request.onupgradeneeded = (e) => {
  db = e.target.result;
  if (!db.objectStoreNames.contains("recetas")) {
    db.createObjectStore("recetas", { keyPath: "id", autoIncrement: true });
  }
};

request.onsuccess = (e) => {
  db = e.target.result;
  checkUrlIngredients();
  refreshAll();
};

request.onerror = (e) => {
  console.error("Error al abrir IndexedDB:", e.target.error);
};

function refreshAll() {
  renderPantry();
  renderRecipes();
  updateHomeStats();
}

// 2. Lanzar Apple Shortcut desde el botón naranja
function runShortcutsSync() {
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}`;
}

// 3. Leer ingredientes recibidos desde Shortcuts (?items=...)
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
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }
}

function hasIngredient(recIng) {
  return pantry.some(p => p.includes(recIng) || recIng.includes(p));
}

// 4. Actualizar contadores en HomeView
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

// 5. Buscador y filtros rápidos desde HomeView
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
    document.getElementById('rec-search').value = random.name;
    switchTab('cocinar');
    renderRecipes();
  };
}

function setFilter(cat, btn) {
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

// 7. Renderizar lista de recetas y cruzar con despensa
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
      container.innerHTML = `<div class="white-card"><p class="muted-text" style="text-align:center; margin:0;">No se encontraron recetas.</p></div>`;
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
          <button class="btn-delete" onclick="deleteRecipe(${r.id})">Eliminar receta</button>
        </div>
      `;
    }).join('');
  };
}

// 8. Gestión de Despensa
function renderPantry() {
  const box = document.getElementById('pantry-pills');
  if (pantry.length === 0) {
    box.innerHTML = `<p class="muted-text">Despensa vacía. Toca "Sincronizar Despensa" en Inicio.</p>`;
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

// 10. Navegación fluida entre vistas
let currentView = 'home';

function switchTab(tab, direction = 'forward') {
  if (tab === currentView) return;

  const views = ['home', 'cocinar', 'agregar', 'despensa'];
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

// 11. Gestos táctiles interactivos (siguen el dedo en tiempo real)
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

  // Determinar si el usuario está deslizando horizontalmente o haciendo scroll vertical
  if (!isHorizontalSwipe && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
    isHorizontalSwipe = true;
  }

  if (!isHorizontalSwipe) return;

  // Permitir arrastre solo en direcciones válidas (Derecha para volver, Izquierda en Inicio)
  const canSwipeRight = dx > 0 && currentView !== 'home';
  const canSwipeLeft = dx < 0 && currentView === 'home';

  if (canSwipeRight || canSwipeLeft) {
    currentDeltaX = dx;
    const activeEl = document.getElementById('view-' + currentView);
    activeEl.classList.add('dragging');
    // Resistencia suave (0.65) para sensación táctil natural
    activeEl.style.transform = `translateX(${dx * 0.65}px)`;
    activeEl.style.opacity = `${Math.max(0.45, 1 - Math.abs(dx) / 420)}`;
  }
}, { passive: true });

document.addEventListener('touchend', () => {
  if (!isHorizontalSwipe) return;

  const activeEl = document.getElementById('view-' + currentView);
  activeEl.classList.remove('dragging');

  const threshold = window.innerWidth * 0.25; // 25% del ancho de pantalla

  if (currentDeltaX > threshold && currentView !== 'home') {
    // Completar salida hacia la derecha y entrar Inicio
    activeEl.style.transform = 'translateX(100%)';
    activeEl.style.opacity = '0';
    setTimeout(() => switchTab('home', 'back'), 160);
  } else if (currentDeltaX < -threshold && currentView === 'home') {
    // Completar salida hacia la izquierda y entrar Recetario
    activeEl.style.transform = 'translateX(-100%)';
    activeEl.style.opacity = '0';
    setTimeout(() => switchTab('cocinar', 'forward'), 160);
  } else {
    // Si no pasó el umbral, regresar suavemente a su posición original
    activeEl.style.transform = 'translateX(0)';
    activeEl.style.opacity = '1';
  }

  isHorizontalSwipe = false;
  currentDeltaX = 0;
}, { passive: true });
