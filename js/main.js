import { state } from './state.js?v=41';
import { applyTranslations } from './i18n.js?v=41';
import { exportDB, importDB } from './db.js?v=41';
import { extractRecipeFromUrl } from './api.js?v=41';
import { IS_APPLE_DEVICE } from './utils.js?v=41';
import {
  registerBeforeLeaveHook,
  updateHeaderForView,
  updateCatalogCountPill,
  switchTab,
  goBack,
  initEdgeSwipe
} from './navigation.js?v=41';
import {
  loadShortcutConfigUI,
  saveShortcutConfig,
  updateSyncLabel,
  runReadShortcut,
  sendMissingToReminders,
  copyAppUrl,
  parseIncomingUrlParams
} from './shortcuts.js?v=41';
import {
  getMissingIngredients,
  renderPantry,
  addFromGrocerySearch,
  addFromGrocerySearchOrFilter,
  removePantry
} from './pantry.js?v=41';
import {
  renderRecipes,
  setFilter,
  executeRecipeSearch,
  searchFromHome,
  quickFilter,
  surpriseRecipe,
  setCookingModeState,
  toggleCookingMode,
  openRecipeDetail,
  openRecipeDetailObject,
  saveCurrentWebRecipe,
  deleteCurrentRecipe,
  shareCurrentRecipe,
  saveRecipe,
  refreshAll
} from './recipes.js?v=41';

function setLanguage(lang) {
  if (lang !== 'es' && lang !== 'en') return;
  state.currentLang = lang;
  localStorage.setItem('foodie_lang', lang);
  applyTranslations();
  updateSyncLabel();
  updateCatalogCountPill();
  refreshAll();
}

function bindEvents() {
  // Header global (tuerca solo en Home y botones back de subvistas)
  document.querySelectorAll('[data-action="go-back"]').forEach((btn) => {
    btn.addEventListener('click', goBack);
  });
  document.getElementById('settings-header-btn')?.addEventListener('click', () => switchTab('ajustes'));

  // Lupa a la derecha de las barras: con texto hace lo mismo que Intro (envía
  // el formulario); vacía, solo pone el cursor en la barra.
  document.querySelectorAll('.catalog-search-btn').forEach((btn) => {
    const input = btn.closest('form')?.querySelector('input');
    // Que tocar la lupa no quite el foco del campo (el teclado no se cierra).
    btn.addEventListener('pointerdown', (e) => e.preventDefault());
    btn.addEventListener('click', (e) => {
      if (!input?.value.trim()) {
        e.preventDefault();
        input?.focus();
      }
    });
  });

  // Home
  // Al buscar se cierra el teclado del iPhone para que no tape los resultados.
  document.getElementById('home-search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    document.getElementById('home-search')?.blur();
    searchFromHome();
  });

  document.querySelectorAll('#view-home .home-chip[data-quick-term]').forEach((btn) => {
    btn.addEventListener('click', () => quickFilter(btn.dataset.quickTerm, true));
  });

  document.querySelector('#view-home .home-chip[data-action="surprise"]')?.addEventListener('click', surpriseRecipe);

  document.querySelectorAll('#view-home .home-pillar-card[data-tab]').forEach((row) => {
    row.addEventListener('click', () => switchTab(row.dataset.tab));
  });

  // Recetario
  document.getElementById('rec-search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    document.getElementById('rec-search')?.blur();
    executeRecipeSearch();
  });
  document.getElementById('rec-search')?.addEventListener('input', renderRecipes);

  document.querySelectorAll('#view-cocinar .seg-btn[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => setFilter(btn.dataset.cat, btn));
  });

  document.getElementById('recipes-list')?.addEventListener('click', (e) => {
    const webBtn = e.target.closest('[data-action="execute-recipe-search"]');
    if (webBtn) {
      executeRecipeSearch();
      return;
    }
    const card = e.target.closest('.catalog-item-card');
    if (!card) return;
    if (card.dataset.recipeId) {
      openRecipeDetail(card.dataset.recipeId);
    } else if (card.dataset.webIndex !== undefined) {
      openRecipeDetailObject(state.webSearchResults[Number(card.dataset.webIndex)]);
    }
  });

  document.getElementById('rec-fab-add')?.addEventListener('click', () => switchTab('agregar'));
  document.getElementById('rec-fab-surprise')?.addEventListener('click', surpriseRecipe);

  // Vista póster de receta
  document.getElementById('cooking-mode-btn')?.addEventListener('click', toggleCookingMode);

  const handleDetailAction = (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'save-web-recipe') saveCurrentWebRecipe();
    else if (action === 'send-missing') sendMissingToReminders(getMissingIngredients(state.currentDetailRecipe?.ingredientes || []));
    else if (action === 'share-recipe') shareCurrentRecipe();
    else if (action === 'delete-recipe') deleteCurrentRecipe();
  };

  document.getElementById('detail-quick-actions')?.addEventListener('click', handleDetailAction);
  document.getElementById('detail-actions')?.addEventListener('click', handleDetailAction);
  document.getElementById('detail-rec-status')?.addEventListener('click', handleDetailAction);

  document.getElementById('detail-rec-ings')?.addEventListener('click', (e) => {
    const tag = e.target.closest('.ing-tag');
    if (tag) tag.classList.toggle('checked');
  });

  document.getElementById('detail-rec-steps')?.addEventListener('click', (e) => {
    const step = e.target.closest('.step-line');
    if (step) step.classList.toggle('checked');
  });

  // Nueva receta
  document.getElementById('extract-url-btn')?.addEventListener('click', extractRecipeFromUrl);
  document.getElementById('save-recipe-btn')?.addEventListener('click', saveRecipe);

  // Groceries
  document.getElementById('pantry-search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    addFromGrocerySearchOrFilter(refreshAll);
  });
  document.getElementById('pantry-search')?.addEventListener('input', renderPantry);

  document.getElementById('pantry-grouped-list')?.addEventListener('click', (e) => {
    // Tarjeta "Añadir «…»" que aparece cuando lo escrito no está en la lista.
    if (e.target.closest('[data-action="add-from-search"]')) {
      addFromGrocerySearch(refreshAll);
      return;
    }
    const card = e.target.closest('[data-pantry-index]');
    if (!card) return;
    removePantry(Number(card.dataset.pantryIndex), refreshAll);
  });


  // Ajustes
  document.getElementById('lang-es')?.addEventListener('click', () => setLanguage('es'));
  document.getElementById('lang-en')?.addEventListener('click', () => setLanguage('en'));

  // Los nombres de los atajos se guardan solos al terminar de escribir.
  ['cfg-read-shortcut', 'cfg-write-shortcut'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => saveShortcutConfig());
  });
  document.getElementById('test-read-shortcut-btn')?.addEventListener('click', () => {
    saveShortcutConfig({ silent: true });
    runReadShortcut();
  });
  document.getElementById('test-write-shortcut-btn')?.addEventListener('click', () => {
    saveShortcutConfig({ silent: true });
    sendMissingToReminders(['prueba']);
  });
  document.getElementById('copy-url-btn')?.addEventListener('click', copyAppUrl);
  document.getElementById('export-db-btn')?.addEventListener('click', exportDB);
  document.getElementById('import-db-btn')?.addEventListener('click', () => {
    document.getElementById('import-file')?.click();
  });
  document.getElementById('import-file')?.addEventListener('change', async (e) => {
    const count = await importDB(e);
    if (count > 0) await refreshAll();
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  // Fuera de Apple se ocultan las opciones de Atajos (ver .apple-only).
  document.documentElement.classList.toggle('no-apple', !IS_APPLE_DEVICE);

  registerBeforeLeaveHook((fromView, toView) => {
    if (fromView === 'receta' && toView !== 'receta') {
      setCookingModeState(false);
    }
  });

  bindEvents();
  initEdgeSwipe();
  parseIncomingUrlParams();
  loadShortcutConfigUI();
  applyTranslations();
  updateSyncLabel();
  updateHeaderForView(state.currentView);
  // Limpieza: sugerencia guardada por la antigua sección "Para ti ahora".
  localStorage.removeItem('foodie_proactive_cache');
  await refreshAll();
});
