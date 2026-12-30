import { state } from './state.js?v=258';
import { applyTranslations, t } from './i18n.js?v=258';
import { exportDB, importDB } from './db.js?v=258';
import { extractRecipeFromUrl, setDraftRecipeImage } from './api.js?v=258';
import { importRecipeFromFile } from './import-file.js?v=258';
import { IS_APPLE_DEVICE, showToast, storeLocal } from './utils.js?v=258';
import { ingredientsReady } from './ingredients.js?v=258';
import { utensilsReady } from './utensils.js?v=258';
import { measuresReady } from './measures.js?v=258';
import {
  registerBeforeLeaveHook,
  updateHeaderForView,
  updateCatalogCountPill,
  switchTab,
  goBack,
  initEdgeSwipe,
  initNavBars,
  initTabBar
} from './navigation.js?v=258';
import {
  loadShortcutConfigUI,
  saveShortcutConfig,
  updateSyncLabel,
  runReadShortcut,
  sendMissingToReminders,
  copyAppUrl,
  parseIncomingUrlParams
} from './shortcuts.js?v=258';
import {
  getMissingIngredients,
  renderPantry,
  addFromGrocerySearch,
  addFromGrocerySearchOrFilter,
  removePantry,
  updateHomeChipsFade,
  addMissingToPantry
} from './pantry.js?v=258';
import { enableSwipeToDelete, collapseRow, closeOpenRow } from './swipe.js?v=258';
import { openIngredientView, initIngredientView } from './ingredient-view.js?v=258';
import { openNewRecipeSheet, initNewRecipeSheet } from './new-recipe-sheet.js?v=258';
import { initSearchView, openSearchResults } from './search-view.js?v=258';
import { initEasterEgg } from './easter-egg.js?v=258';
import { surpriseRecipe } from './surprise.js?v=258';
import { decodeSharedRecipe } from './share.js?v=258';
import { loadFoodieRecipe, addPhotosToSavedFoodieRecipes } from './foodie-recipes.js?v=258';
import {
  renderRecipes,
  setFilter,
  setReadyOnly,
  updateFilterUi,
  executeRecipeSearch,
  saveRecipe,
  refreshAll,
  deleteRecipeWithUndo
} from './recipes.js?v=258';
import {
  setCookingModeState,
  toggleCookingMode,
  openRecipeDetail,
  openRecipeDetailObject,
  changeServings,
  toggleOriginalIngredients,
  currentDetailIngredients,
  refreshDetailIngredients,
  saveCurrentWebRecipe,
  deleteCurrentRecipe,
  shareCurrentRecipe
} from './recipe-detail.js?v=258';
import { initProfile, renderProfilePage, renderProfileSummary, getProfile, mergeProfile } from './profile.js?v=258';

function setLanguage(lang) {
  if (lang !== 'es' && lang !== 'en') return;
  state.currentLang = lang;
  storeLocal('foodie_lang', lang);
  applyTranslations();
  updateSyncLabel();
  updateCatalogCountPill();
  refreshAll();
  renderProfileSummary();
  renderProfilePage();
}

// Medidas de las recetas de internet: métricas, imperiales u originales. Las
// recetas abiertas después se vuelven a preparar con el nuevo ajuste.
function setUnits(units) {
  if (!['metric', 'imperial', 'original'].includes(units)) return;
  state.units = units;
  storeLocal('foodie_units', units);
  applyTranslations();
  refreshAll();
}

// Varias letras en el mismo fotograma (escribir rápido, pegar, dictado):
// se pinta una sola vez, con el texto final.
function oncePerFrame(fn) {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fn();
    });
  };
}

function bindEvents() {
  // Header global (tuerca solo en Home y botones back de subvistas)
  document.querySelectorAll('[data-action="go-back"]').forEach((btn) => {
    btn.addEventListener('click', goBack);
  });
  // Ajustes: ya no es pestaña; la tuerca de Inicio lo abre (con ‹ para volver)
  document.querySelectorAll('[data-action="open-settings"]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab('ajustes'));
  });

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
  // El buscador de Inicio abre la vista Buscar (js/search-view.js)
  initSearchView();
  initProfile();
  initEasterEgg();

  // Los chips se vuelven a crear cuando cambia Groceries: se escucha en la fila.
  const chipsRow = document.querySelector('#view-home .home-chips-row');
  chipsRow?.addEventListener('click', (e) => {
    const chip = e.target.closest('.home-chip');
    if (!chip) return;
    if (chip.dataset.action === 'surprise') surpriseRecipe();
    // Un ingrediente de Inicio: qué cocinar con él → resultados de Buscar.
    else if (chip.dataset.quickTerm) openSearchResults(chip.dataset.quickTerm);
  });
  document.getElementById('new-recipe-btn')?.addEventListener('click', () => openNewRecipeSheet());
  chipsRow?.addEventListener('scroll', () => updateHomeChipsFade(chipsRow), { passive: true });
  window.addEventListener('resize', () => updateHomeChipsFade(chipsRow));

  // Recetario
  document.getElementById('rec-search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    document.getElementById('rec-search')?.blur();
    executeRecipeSearch();
  });
  document.getElementById('rec-search')?.addEventListener('input', oncePerFrame(renderRecipes));

  // Botón de filtro del buscador del Recetario: abre el menú; elegir una
  // opción filtra y lo cierra; tocar fuera también lo cierra.
  const filterBtn = document.getElementById('rec-filter-btn');
  const filterMenu = document.getElementById('rec-filter-menu');
  const setFilterMenu = (open) => {
    filterMenu?.classList.toggle('hidden', !open);
    filterBtn?.setAttribute('aria-expanded', String(open));
  };
  filterBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setFilterMenu(filterMenu.classList.contains('hidden'));
  });
  filterMenu?.addEventListener('click', (e) => {
    const opt = e.target.closest('.filter-option');
    if (!opt) return;
    e.stopPropagation();
    if (opt.dataset.ready) setReadyOnly(!state.readyOnly);
    else setFilter(opt.dataset.cat);
    setFilterMenu(false);
  });
  document.addEventListener('click', (e) => {
    if (filterMenu && !filterMenu.classList.contains('hidden') && !e.target.closest('#rec-filter-menu')) setFilterMenu(false);
  });
  document.getElementById('rec-filter-active')?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-clear-filter]');
    if (!pill) return;
    if (pill.dataset.clearFilter === 'ready') setReadyOnly(false);
    else setFilter('todas', { clearAll: false });
  });
  updateFilterUi();

  document.getElementById('recipes-list')?.addEventListener('click', (e) => {
    // A Buscar (recetario de Foodie e internet) con lo escrito.
    const everywhere = e.target.closest('[data-action="search-everywhere"]');
    if (everywhere) {
      document.getElementById('rec-search')?.blur();
      openSearchResults(everywhere.dataset.query || '');
      return;
    }
    // Botones de los estados vacíos
    const emptyBtn = e.target.closest('.empty-state-actions [data-action]');
    if (emptyBtn) {
      const action = emptyBtn.dataset.action;
      if (action === 'new-recipe') openNewRecipeSheet();
      else if (action === 'surprise') surpriseRecipe();
      else if (action === 'show-all') setFilter('todas');
      return;
    }
    // «Borrar» (al deslizar una receta tuya).
    const delRow = e.target.closest('[data-action="delete-recipe-row"]');
    const swipeRow = e.target.closest('.swipe-row');
    if (delRow && swipeRow) {
      collapseRow(swipeRow, () => deleteRecipeWithUndo(swipeRow.dataset.swipeRecipeId));
      return;
    }
    if (closeOpenRow()) return;
    const card = e.target.closest('.catalog-item-card');
    if (!card) return;
    if (card.dataset.recipeId) {
      openRecipeDetail(card.dataset.recipeId);
    }
  });

  // Home: tarjetas de recetas y botones de la invitación. Las recetas pueden
  // ser tuyas (data-recipe-id) o del recetario de Foodie (data-foodie-id).
  const openHomeRecipe = async (el) => {
    if (el.dataset.recipeId) {
      await openRecipeDetail(el.dataset.recipeId);
      return true;
    }
    const rec = await loadFoodieRecipe(el.dataset.foodieId);
    if (!rec) {
      showToast(t('foodie_offline'));
      return false;
    }
    openRecipeDetailObject(rec);
    return true;
  };
  document.getElementById('home-sections')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (btn) {
      if (btn.dataset.action === 'new-recipe') openNewRecipeSheet();
      else if (btn.dataset.action === 'surprise') surpriseRecipe();
      // "Cocinar": abre la receta directamente en modo cocina
      else if (btn.dataset.action === 'cook-now') openHomeRecipe(btn).then((ok) => { if (ok) setCookingModeState(true); });
      return;
    }
    const card = e.target.closest('[data-recipe-id], [data-foodie-id]');
    if (card) openHomeRecipe(card);
  });


  // Vista póster de receta
  document.getElementById('cooking-mode-btn')?.addEventListener('click', toggleCookingMode);

  const handleDetailAction = (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'save-web-recipe') saveCurrentWebRecipe();
    else if (action === 'send-missing') sendMissingToReminders(getMissingIngredients(currentDetailIngredients()));
    else if (action === 'servings-minus') changeServings(-1);
    else if (action === 'servings-plus') changeServings(1);
    else if (action === 'toggle-original') toggleOriginalIngredients();
    else if (action === 'share-recipe') shareCurrentRecipe();
    else if (action === 'delete-recipe') deleteCurrentRecipe();
    else if (action === 'have-missing') addMissingToPantry(getMissingIngredients(currentDetailIngredients()), async () => { await refreshAll(); refreshDetailIngredients(); });
  };

  document.getElementById('detail-quick-actions')?.addEventListener('click', handleDetailAction);
  // Menú «…» de la receta.
  const moreBtn = document.getElementById('detail-more-btn');
  const moreMenu = document.getElementById('detail-more-menu');
  const setMoreMenu = (open) => {
    moreMenu?.classList.toggle('hidden', !open);
    moreBtn?.setAttribute('aria-expanded', String(open));
  };
  moreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setMoreMenu(moreMenu.classList.contains('hidden'));
  });
  moreMenu?.addEventListener('click', (e) => {
    e.stopPropagation();
    setMoreMenu(false);
    handleDetailAction(e);
  });
  document.addEventListener('click', (e) => {
    if (moreMenu && !moreMenu.classList.contains('hidden') && !e.target.closest('#detail-more-menu')) setMoreMenu(false);
  });

  document.getElementById('detail-rec-ings')?.addEventListener('click', (e) => {
    // Botones − / + de las raciones y «Ya los tengo». La lista es solo para
    // leer: marcar lo que ya echaste se hace en el modo cocina.
    if (e.target.closest('[data-action]')) handleDetailAction(e);
  });


  // Nueva receta
  document.getElementById('extract-url-btn')?.addEventListener('click', extractRecipeFromUrl);
  // Nueva receta desde un archivo (texto, página guardada, .json)
  const recipeFile = document.getElementById('import-recipe-file');
  // «Desde un PDF» y «Desde una nota o página guardada»: el mismo selector,
  // con los tipos de cada uno.
  const FILE_KINDS = {
    pdf: '.pdf,application/pdf',
    texto: '.txt,.md,.html,.htm,.webarchive,.json,text/plain,text/html,application/json'
  };
  document.querySelectorAll('[data-file-kind]').forEach((b) => b.addEventListener('click', () => {
    if (!recipeFile) return;
    recipeFile.accept = FILE_KINDS[b.dataset.fileKind] || recipeFile.accept;
    recipeFile.click();
  }));
  recipeFile?.addEventListener('change', async () => {
    const file = recipeFile.files?.[0];
    recipeFile.value = ''; // el mismo archivo se puede volver a elegir
    await importRecipeFromFile(file);
  });
  document.getElementById('import-recipe-url')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      extractRecipeFromUrl();
    }
  });
  document.getElementById('rec-photo-remove')?.addEventListener('click', () => setDraftRecipeImage(''));
  // Si la foto del blog no carga, no se guarda una imagen rota.
  document.querySelector('#rec-photo-preview img')?.addEventListener('error', () => setDraftRecipeImage(''));
  document.getElementById('save-recipe-btn')?.addEventListener('click', saveRecipe);

  // Groceries
  document.getElementById('pantry-search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    addFromGrocerySearchOrFilter(refreshAll);
  });
  document.getElementById('pantry-search')?.addEventListener('input', oncePerFrame(renderPantry));

  const pantryList = document.getElementById('pantry-grouped-list');
  pantryList?.addEventListener('click', (e) => {
    // Tarjeta "Añadir «…»" que aparece cuando lo escrito no está en la lista.
    if (e.target.closest('[data-action="add-from-search"]')) {
      addFromGrocerySearch(refreshAll);
      return;
    }
    // Una sugerencia del diccionario: se añade con su nombre bien escrito.
    const suggestion = e.target.closest('[data-action="add-suggestion"]');
    if (suggestion) {
      const input = document.getElementById('pantry-search');
      // «tomate, ceb» + Cebolla: se añaden los dos.
      const before = (input?.value || '').split(',').slice(0, -1).join(',');
      addFromGrocerySearch(refreshAll, before ? `${before},${suggestion.dataset.name}` : suggestion.dataset.name);
      return;
    }
    // «Borrar» (al deslizar).
    const del = e.target.closest('[data-action="delete-pantry"]');
    const row = e.target.closest('.swipe-row');
    if (del && row) {
      collapseRow(row, () => removePantry(Number(row.dataset.pantryIndex), refreshAll));
      return;
    }
    // Tocar un ingrediente abre su vista (si había una fila abierta, solo la cierra).
    if (closeOpenRow()) return;
    if (row) openIngredientView(state.pantry[Number(row.dataset.pantryIndex)]);
  });
  initIngredientView();
  initNewRecipeSheet();
  if (pantryList) enableSwipeToDelete(pantryList, (row) => removePantry(Number(row.dataset.pantryIndex), refreshAll));
  const recipesList = document.getElementById('recipes-list');
  if (recipesList) enableSwipeToDelete(recipesList, (row) => deleteRecipeWithUndo(row.dataset.swipeRecipeId));


  // Ajustes
  document.getElementById('lang-es')?.addEventListener('click', () => setLanguage('es'));
  document.getElementById('lang-en')?.addEventListener('click', () => setLanguage('en'));
  for (const u of ['metric', 'imperial', 'original']) document.getElementById(`units-${u}`)?.addEventListener('click', () => setUnits(u));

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
  document.getElementById('export-db-btn')?.addEventListener('click', () => exportDB(getProfile()));
  document.getElementById('import-db-btn')?.addEventListener('click', () => {
    document.getElementById('import-file')?.click();
  });
  document.getElementById('import-file')?.addEventListener('change', async (e) => {
    const count = await importDB(e, { onProfile: mergeProfile });
    if (count > 0) await refreshAll();
  });
}

// Guarda los archivos de la app en el dispositivo para que abra sin internet
// (ver sw.js). Tras registrarlo se le pasan los archivos que ya se cargaron.
function registerOfflineSupport() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then((reg) => {
      const urls = performance.getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter((u) => u.startsWith(location.origin));
      reg.active?.postMessage({ type: 'cache-urls', urls });
    })
    .catch(() => {});
}

// Se limpia cuando la pantalla ya terminó de salir (la animación dura ~0,4 s),
// para que la lista no cambie mientras se desliza.
function clearSearchAfterLeaving(view) {
  const input = document.getElementById(view === 'cocinar' ? 'rec-search' : 'pantry-search');
  input?.blur();
  setTimeout(() => {
    if (state.currentView === view || !input?.value) return;
    input.value = '';
    if (view === 'cocinar') {
      state.webSearchResults = [];
      state.webSearchQuery = '';
      state.moreIdeasQuery = '';
      renderRecipes();
    } else {
      renderPantry();
    }
  }, 450);
}

// Icono 3D que no carga (sin internet antes de verlo): queda el emoji.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img.classList?.contains('emoji-icon')) img.replaceWith(document.createTextNode(img.dataset.emoji || ''));
}, true);

// Sin zoom al pellizcar: Safari ignora user-scalable=no fuera de la app de
// la pantalla de inicio, así que se cancela el gesto.
for (const type of ['gesturestart', 'gesturechange']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1) e.preventDefault();
}, { passive: false });

// Teclado abierto (escribiendo en un campo, en pantallas táctiles): la barra
// de pestañas se oculta, como en las apps del iPhone. Si no, Safari la deja
// detrás del teclado y, al deslizar un poco, la sube de golpe encima de él.
const NOT_TYPING = ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color'];
function isTextField(el) {
  if (!el) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && !NOT_TYPING.includes(el.type);
}
if (window.matchMedia('(pointer: coarse)').matches) {
  document.addEventListener('focusin', (e) => {
    if (isTextField(e.target)) document.documentElement.classList.add('keyboard-open');
  });
  // Pasar de un campo a otro no la muestra un instante: se espera al foco nuevo.
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!isTextField(document.activeElement)) document.documentElement.classList.remove('keyboard-open');
    }, 0);
  });

  // Escribiendo en un buscador, deslizar la pantalla cierra el teclado, como
  // en las apps del iPhone. Solo en los buscadores: en el formulario de Nueva
  // receta se desliza para revisar lo escrito. Tocar sin deslizar, o deslizar
  // sobre el propio campo (para mover el cursor), no lo cierra.
  const DRAG_TO_CLOSE_PX = 10;
  let dragStart = null;
  document.addEventListener('touchstart', (e) => {
    const field = document.activeElement;
    dragStart = field?.type === 'search' && e.touches.length === 1 && e.target !== field
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
      : null;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!dragStart || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - dragStart.x;
    const dy = e.touches[0].clientY - dragStart.y;
    if (Math.hypot(dx, dy) < DRAG_TO_CLOSE_PX) return;
    dragStart = null;
    if (document.activeElement?.type === 'search') document.activeElement.blur();
  }, { passive: true });
}

window.addEventListener('DOMContentLoaded', async () => {
  // Fuera de Apple se ocultan las opciones de Atajos (ver .apple-only).
  document.documentElement.classList.toggle('no-apple', !IS_APPLE_DEVICE);
  document.documentElement.dataset.view = 'home';
  registerOfflineSupport();

  registerBeforeLeaveHook((fromView, toView) => {
    if (fromView === 'receta' && toView !== 'receta') {
      setCookingModeState(false);
    }
    // Al volver a Home se limpian los buscadores de Recetario y Groceries.
    // Abrir una receta de los resultados y volver mantiene la búsqueda.
    if (toView === 'home' && (fromView === 'cocinar' || fromView === 'despensa')) {
      clearSearchAfterLeaving(fromView);
    }
  });

  bindEvents();
  initEdgeSwipe();
  initNavBars();
  initTabBar();
  parseIncomingUrlParams();
  loadShortcutConfigUI();
  applyTranslations();
  updateSyncLabel();
  updateHeaderForView(state.currentView);
  // Limpieza: sugerencia guardada por la antigua sección "Para ti ahora".
  try {
    localStorage.removeItem('foodie_proactive_cache');
  } catch {}
  // El diccionario de ingredientes (grupos, «te falta») antes de pintar.
  // Los botones ya funcionan mientras tanto: bindEvents va antes.
  await Promise.all([ingredientsReady, utensilsReady, measuresReady]);
  try {
    await refreshAll();
  } catch (err) {
    // Sin recetas (base de datos inaccesible) la app sigue funcionando:
    // Groceries y la búsqueda en internet no dependen de ellas.
    console.error('Foodie: no se pudieron cargar las recetas', err);
    showToast(t('toast_db_fail'));
  }
  openIncomingRecipe();
  requestPersistentStorage();
  // Fotos para las recetas de Foodie guardadas antes de que las tuvieran
  addPhotosToSavedFoodieRecipes()
    .then((n) => (n > 0 ? refreshAll() : null))
    .catch((err) => console.error('Foodie: fotos de recetas guardadas', err));
});

// Enlace compartido (js/share.js): ?receta=<id> abre una receta de Foodie;
// #r=… trae una receta dentro del enlace. Se abre como una de internet, con
// «Guardar», y la dirección se limpia para que no se vuelva a abrir.
async function openIncomingRecipe() {
  const foodieId = new URLSearchParams(window.location.search).get('receta');
  const inLink = window.location.hash.match(/^#r=(.+)$/)?.[1];
  if (!foodieId && !inLink) return;
  window.history.replaceState({}, document.title, window.location.pathname);
  if (foodieId) {
    const rec = await loadFoodieRecipe(`foodie:${foodieId}`);
    if (rec) openRecipeDetailObject(rec);
    else showToast(t('foodie_offline'));
    return;
  }
  const rec = await decodeSharedRecipe(inLink);
  if (rec) openRecipeDetailObject(rec);
  else showToast(t('toast_shared_broken'));
}

// Pide al navegador que no borre los datos de Foodie (recetas y Groceries)
// cuando falte espacio o la app pase tiempo sin usarse. Safari lo concede
// sobre todo a las apps instaladas en la pantalla de inicio. No muestra nada.
function requestPersistentStorage() {
  const storage = navigator.storage;
  if (!storage?.persist) return;
  Promise.resolve(storage.persisted?.())
    .then((already) => (already ? true : storage.persist()))
    .catch(() => {});
}

// Último recurso: un error no previsto en una acción (guardar, borrar…) se
// registra y se avisa, en lugar de que el botón parezca no hacer nada.
// Se ignoran las cancelaciones (cerrar la hoja de compartir, etc.).
window.addEventListener('unhandledrejection', (e) => {
  const err = e.reason;
  if (err?.name === 'AbortError' || err?.name === 'NotAllowedError') return;
  console.error('Foodie:', err);
  showToast(t('toast_action_fail'));
});
