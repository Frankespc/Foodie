let db;
let pantry = JSON.parse(localStorage.getItem('my_pantry') || '[]');

const TITLES = {
  home: 'Inicio',
  cocinar: 'Qué cocinar',
  agregar: 'Nueva Receta',
  despensa: 'Mi Despensa'
};

// Inicializar IndexedDB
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

function refreshAll() {
  renderPantry();
  renderRecipes();
  renderHome();
}

// Leer ingredientes desde Apple Shortcuts (?items=...)
function checkUrlIngredients() {
  const params = new URLSearchParams(window.location.search);
  const rawItems = params.get('items');
  if (rawItems) {
    const incoming = rawItems.split(/[\n,]+/)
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

// Actualizar HomeView
function renderHome() {
  document.getElementById('home-pantry-count').innerText = pantry.length;

  const tx = db.transaction("recetas", "readonly");
  tx.objectStore("recetas").getAll().onsuccess = (e) => {
    const recipes = e.target.result;
    const readyRecipes = recipes.filter(r => r.ingredients.every(i => hasIngredient(i)));
    document.getElementById('home-ready-count').innerText = readyRecipes.length;

    const highlight = document.getElementById('home-highlight');
    if (recipes.length === 0) {
      highlight.innerHTML = `<p class="muted-text">Aún no tienes recetas guardadas. Toca "+ Nueva receta" para empezar.</p>`;
      return;
    }

    const best = readyRecipes[0] || recipes[0];
    const missCount = best.ingredients.filter(i => !hasIngredient(i)).length;
    highlight.innerHTML = `
      <div class="recipe-header">
        <strong>${best.name}</strong>
        <span class="badge ${missCount === 0 ? 'ready' : 'partial'}">
          ${missCount === 0 ? '¡Lista hoy!' : `Faltan ${missCount}`}
        </span>
      </div>
      <p class="muted-text" style="margin:6px 0 0;">Categoría: ${best.category}</p>
    `;
  };
}

// Guardar y eliminar recetas
function saveRecipe() {
  const name = document.getElementById('rec-name').value.trim();
  const category = document.getElementById('rec-cat').value;
  const ingredients = document.getElementById('rec-ing').value
    .split(',')
    .map(i => i.trim().toLowerCase())
    .filter(Boolean);
  const steps = document.getElementById('rec-steps').value.trim();

  if (!name || ingredients.length === 0) return alert("Escribe el nombre y al menos un ingrediente.");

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

// Renderizar lista de recetas
function renderRecipes() {
  const container = document.getElementById('recipes-list');
  const filter = document.getElementById('filter-category').value;
  const tx = db.transaction("recetas", "readonly");

  tx.objectStore("recetas").getAll().onsuccess = (e) => {
    let recipes = e.target.result;
    if (filter !== 'todas') recipes = recipes.filter(r => r.category === filter);

    if (recipes.length === 0) {
      container.innerHTML = `<div class="card muted-text" style="text-align:center;">No hay recetas en esta categoría.</div>`;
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
        <div class="card">
          <div class="recipe-header">
            <div>
              <span class="muted-text" style="text-transform:uppercase; font-size:11px;">${r.category}</span>
              <h2>${r.name}</h2>
            </div>
            <span class="badge ${isReady ? 'ready' : 'partial'}">
              ${isReady ? '¡Lista!' : `Faltan ${miss.length}`}
            </span>
          </div>
          <div>
            ${have.map(i => `<span class="pill have">✓ ${i}</span>`).join('')}
            ${miss.map(i => `<span class="pill miss">+ ${i}</span>`).join('')}
          </div>
          ${r.steps ? `<p style="font-size:14px; white-space:pre-line; margin-top:12px;">${r.steps}</p>` : ''}
          <div style="text-align:right; margin-top:8px;">
            <button class="danger" onclick="deleteRecipe(${r.id})">Eliminar</button>
          </div>
        </div>
      `;
    }).join('');
  };
}

// Despensa
function renderPantry() {
  const box = document.getElementById('pantry-pills');
  if (pantry.length === 0) {
    box.innerHTML = `<span class="muted-text">Despensa vacía. Ejecuta tu Atajo o agrega ingredientes aquí.</span>`;
    return;
  }
  box.innerHTML = pantry.map((item, idx) =>
    `<span class="pill neutral" onclick="removePantry(${idx})">${item} ✕</span>`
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

// Exportar / Importar JSON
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
    items.forEach(item => { delete item.id; store.add(item); });
    tx.oncomplete = () => { alert("Recetas importadas"); refreshAll(); };
  };
  reader.readAsText(file);
}

// Navegación
function switchTab(tab) {
  ['home', 'cocinar', 'agregar', 'despensa'].forEach(t => {
    document.getElementById('view-' + t).classList.add('hidden');
  });
  document.getElementById('view-' + tab).classList.remove('hidden');
  document.getElementById('page-title').innerText = TITLES[tab];

  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
}
