import { state } from './state.js?v=31';
import { t } from './i18n.js?v=31';
import { escapeHtml, normalizeText, splitStepsIntoLines, showToast } from './utils.js?v=31';
import { getAllRecipes, getRecipeById, addRecipeToDB, deleteRecipeFromDB } from './db.js?v=31';
import { searchWebRecipes, getRandomWebRecipe } from './api.js?v=31';
import { hasIngredient, getMissingIngredients, scoreRecipeAgainstPantry, classifyPantryItem, renderPantry } from './pantry.js?v=31';
import { switchTab, goBack, updateCatalogCountPill } from './navigation.js?v=31';

function compareScoredRecipes(a, b) {
  const aReady = a.score.missing.length === 0 && a.score.matched > 0;
  const bReady = b.score.missing.length === 0 && b.score.matched > 0;
  if (aReady !== bReady) return aReady ? -1 : 1;
  if (b.score.matched !== a.score.matched) return b.score.matched - a.score.matched;
  if (b.score.ratio !== a.score.ratio) return b.score.ratio - a.score.ratio;
  return a.score.missing.length - b.score.missing.length;
}

function getPrioritizedPantrySeeds(limit = 3) {
  const weight = { fresh: 0, produce: 1, dry: 2 };
  return [...state.pantry]
    .sort((a, b) => weight[classifyPantryItem(a).group] - weight[classifyPantryItem(b).group])
    .slice(0, limit);
}

const PROACTIVE_SKELETON_HTML = '<div class="skeleton-card proactive-skeleton" aria-hidden="true"></div>';
// Cada render tiene un número: si llega la respuesta de uno antiguo (por
// ejemplo tras añadir varios ingredientes seguidos), se descarta.
let proactiveRenderId = 0;

export async function renderProactiveHomeCard(recipes) {
  const container = document.getElementById('proactive-card');
  if (!container) return;
  const renderId = ++proactiveRenderId;

  const pantryCount = state.pantry.length;
  if (pantryCount === 0) {
    container.innerHTML = `
      <div class="white-card card-accent-orange" data-action="switch-tab" data-tab="despensa" role="button" tabindex="0">
        <span class="recipe-cat">${escapeHtml(t('proactive_empty_tag'))}</span>
        <h3 class="card-heading">${escapeHtml(t('proactive_empty_title'))}</h3>
        <p class="muted-text">${escapeHtml(t('proactive_empty_desc'))}</p>
        <span class="recipe-cat">${escapeHtml(t('proactive_empty_btn'))}</span>
      </div>
    `;
    return;
  }

  const scoredLocal = recipes
    .map((recipe) => ({ recipe, score: scoreRecipeAgainstPantry(recipe.ingredientes || []) }))
    .filter((entry) => entry.score.matched > 0)
    .sort(compareScoredRecipes);

  const readyLocal = scoredLocal.find((entry) => entry.score.missing.length === 0);
  if (readyLocal) {
    const { recipe, score } = readyLocal;
    container.innerHTML = `
      <div class="white-card card-accent-orange" data-action="open-local-recipe" data-id="${recipe.id}" role="button" tabindex="0">
        <span class="recipe-cat">${escapeHtml(t('proactive_ready_tag'))}</span>
        <h3 class="card-heading">${escapeHtml(recipe.nombre)}</h3>
        <p class="muted-text">${escapeHtml(t('proactive_match_all', score.matched, score.total))}</p>
        <span class="recipe-cat">${escapeHtml(t('proactive_ready_btn'))}</span>
      </div>
    `;
    return;
  }

  // Búsqueda ligera para Home: 2 ingredientes y como mucho 2 detalles extra por cada uno.
  // Mientras llega la respuesta se mantiene la sugerencia visible; si no hay,
  // se muestra la última guardada (mismos Groceries e idioma) o, si no, la
  // tarjeta de carga del mismo tamaño.
  const cacheKey = `${state.currentLang}|${state.pantry.join('\n')}|${recipes.map((r) => r.id).join(',')}`;
  if (!container.querySelector('.white-card')) {
    const cached = readProactiveCache(cacheKey);
    if (cached) {
      container.innerHTML = cached.html;
      state.homeProactiveWebIdea = cached.webIdea;
    } else {
      container.innerHTML = PROACTIVE_SKELETON_HTML;
    }
  }

  const seeds = getPrioritizedPantrySeeds(2);
  const webBatches = await Promise.all(seeds.map((seed) => searchWebRecipes(seed, { maxLookups: 2 })));
  if (renderId !== proactiveRenderId) return;
  const seenWebIds = new Set();
  const scoredWeb = [];
  webBatches.flat().forEach((recipe) => {
    if (!seenWebIds.has(recipe.id)) {
      seenWebIds.add(recipe.id);
      const score = scoreRecipeAgainstPantry(recipe.ingredientes || []);
      if (score.matched > 0) scoredWeb.push({ recipe, score });
    }
  });

  const bestCandidates = [...scoredLocal, ...scoredWeb].sort(compareScoredRecipes);
  const best = bestCandidates[0];
  const tooFewIngredients = pantryCount < 2 && (!best || (best.score.ratio < 0.2 && best.score.missing.length > 5));

  if (!best || tooFewIngredients) {
    container.innerHTML = `
      <div class="white-card card-accent-orange" data-action="switch-tab" data-tab="despensa" role="button" tabindex="0">
        <span class="recipe-cat">${escapeHtml(t('proactive_few_tag'))}</span>
        <h3 class="card-heading">${escapeHtml(t('proactive_few_title', pantryCount))}</h3>
        <p class="muted-text">${escapeHtml(t('proactive_few_desc'))}</p>
        <span class="recipe-cat">${escapeHtml(t('proactive_empty_btn'))}</span>
      </div>
    `;
    saveProactiveCache(cacheKey, container.innerHTML, null);
    return;
  }

  const { recipe, score } = best;
  const matchSummary = score.missing.length === 0
    ? t('proactive_match_all', score.matched, score.total)
    : t('proactive_match_partial', score.matched, score.total, score.missing.length);

  if (!recipe.isWeb) {
    container.innerHTML = `
      <div class="white-card card-accent-orange" data-action="open-local-recipe" data-id="${recipe.id}" role="button" tabindex="0">
        <span class="recipe-cat">${escapeHtml(t('proactive_ready_tag'))}</span>
        <h3 class="card-heading">${escapeHtml(recipe.nombre)}</h3>
        <p class="muted-text">${escapeHtml(matchSummary)}</p>
        <span class="recipe-cat">${escapeHtml(t('proactive_ready_btn'))}</span>
      </div>
    `;
    saveProactiveCache(cacheKey, container.innerHTML, null);
    return;
  }

  state.homeProactiveWebIdea = recipe;
  container.innerHTML = `
    <div class="white-card card-accent-orange" data-action="open-proactive-web" role="button" tabindex="0">
      <span class="recipe-cat">${escapeHtml(t('proactive_web_tag'))}</span>
      <h3 class="card-heading">${escapeHtml(recipe.nombre)}</h3>
      <p class="muted-text">${escapeHtml(matchSummary)}</p>
      <span class="recipe-cat">${escapeHtml(t('proactive_web_btn'))}</span>
    </div>
  `;
  saveProactiveCache(cacheKey, container.innerHTML, recipe);
}

// Última sugerencia que dependía de internet, para mostrarla al instante en la
// próxima apertura mientras llega la nueva.
const PROACTIVE_CACHE_KEY = 'foodie_proactive_cache';

function readProactiveCache(key) {
  try {
    const cached = JSON.parse(localStorage.getItem(PROACTIVE_CACHE_KEY));
    return cached && cached.key === key && typeof cached.html === 'string' ? cached : null;
  } catch {
    return null;
  }
}

function saveProactiveCache(key, html, webIdea) {
  try {
    localStorage.setItem(PROACTIVE_CACHE_KEY, JSON.stringify({ key, html, webIdea }));
  } catch {
    // Sin espacio o almacenamiento bloqueado: no pasa nada, solo no se guarda.
  }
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

  const dataAttr = rec.isWeb
    ? `data-web-index="${indexInWeb}"`
    : `data-recipe-id="${rec.id}"`;

  return `
    <div class="catalog-item-card" ${dataAttr} role="button" tabindex="0">
      ${mediaHtml}
      <div class="catalog-item-body">
        <div class="catalog-item-title">${escapeHtml(rec.nombre)}</div>
        <div class="catalog-item-sub">${escapeHtml(subLine)}</div>
      </div>
    </div>
  `;
}

export async function renderRecipes() {
  const listEl = document.getElementById('recipes-list');
  if (!listEl) return;

  const allRecipes = await getAllRecipes();
  const pill = document.getElementById('rec-count-pill');
  if (pill) {
    pill.dataset.recCount = String(allRecipes.length);
    updateCatalogCountPill(allRecipes.length);
  }

  const query = normalizeText(document.getElementById('rec-search')?.value || '');

  const filtered = allRecipes.filter((rec) => {
    const catMatch = state.currentFilter === 'todas' || (rec.categoria || 'Plato fuerte') === state.currentFilter;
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

  // Los resultados de internet solo se muestran si son de lo que hay escrito:
  // al vaciar la barra o cambiar el texto desaparecen.
  const webMatchesQuery = Boolean(query) && query === state.webSearchQuery;

  if (state.isSearchingWeb && webMatchesQuery) {
    html += `
      <section>
        <div class="catalog-group-title">${escapeHtml(t('group_web'))}</div>
        <div class="catalog-group-items">
          <div class="skeleton-card"></div>
          <div class="skeleton-card"></div>
        </div>
      </section>
    `;
  } else if (state.webSearchResults.length > 0 && webMatchesQuery) {
    html += `
      <section>
        <div class="catalog-group-title">${escapeHtml(t('group_web'))}</div>
        <div class="catalog-group-items">
          ${state.webSearchResults.map((r, idx) => buildUnifiedRecipeRowHtml(r, idx)).join('')}
        </div>
      </section>
    `;
  } else if (query && query !== state.webSearchQuery) {
    html += `
      <button type="button" class="chip full-btn" data-action="execute-recipe-search">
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

export function setFilter(cat, btnEl) {
  state.currentFilter = cat;
  document.querySelectorAll('#view-cocinar .seg-btn').forEach((b) => b.classList.remove('active'));
  if (btnEl) {
    btnEl.classList.add('active');
  } else {
    const target = document.querySelector(`#view-cocinar .seg-btn[data-cat="${cat}"]`);
    target?.classList.add('active');
  }
  renderRecipes();
}


export async function executeRecipeSearch() {
  const rawQuery = (document.getElementById('rec-search')?.value || '').trim();
  if (!rawQuery) {
    state.webSearchResults = [];
    state.webSearchQuery = '';
    renderRecipes();
    return;
  }

  const searchedQuery = normalizeText(rawQuery);
  state.webSearchQuery = searchedQuery;
  state.isSearchingWeb = true;
  renderRecipes();

  const results = await searchWebRecipes(rawQuery);
  // Si mientras tanto se lanzó otra búsqueda, esta respuesta ya no sirve.
  if (state.webSearchQuery !== searchedQuery) return;
  state.webSearchResults = results;
  state.isSearchingWeb = false;
  renderRecipes();
}

export function searchFromHome() {
  const homeInput = document.getElementById('home-search');
  const q = (homeInput?.value || '').trim();
  // La búsqueda pasa a Cookbook: Home queda limpia para la próxima vez.
  if (homeInput) homeInput.value = '';
  const recInput = document.getElementById('rec-search');
  if (recInput) recInput.value = q;
  switchTab('cocinar');
  if (q) executeRecipeSearch();
}

export function quickFilter(term, goToRecipes = false) {
  const recInput = document.getElementById('rec-search');
  if (recInput) recInput.value = term;
  if (goToRecipes) switchTab('cocinar');
  executeRecipeSearch();
}

let isLoadingSurprise = false;

function setSurpriseLoading(loading) {
  isLoadingSurprise = loading;
  document.querySelectorAll('[data-action="surprise"], #rec-fab-surprise').forEach((btn) => {
    btn.classList.toggle('is-loading', loading);
    btn.disabled = loading;
    btn.setAttribute('aria-busy', String(loading));
  });
}

export async function surpriseRecipe() {
  if (isLoadingSurprise) return;
  setSurpriseLoading(true);
  try {
    const localRecipes = await getAllRecipes();
    const webIdea = await getRandomWebRecipe();
    if (webIdea) {
      openRecipeDetailObject(webIdea);
      return;
    }
    if (localRecipes.length > 0) {
      const pick = localRecipes[Math.floor(Math.random() * localRecipes.length)];
      openRecipeDetail(pick.id);
      return;
    }
    showToast(t('toast_surprise_fail'));
  } finally {
    setSurpriseLoading(false);
  }
}

// Modo cocina: mantener la pantalla encendida (Screen Wake Lock, iOS 16.4+).
// Si el navegador no lo admite, el modo cocina funciona igual sin ello.
let screenWakeLock = null;

async function updateScreenWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    if (state.isCookingMode && document.visibilityState === 'visible') {
      if (!screenWakeLock) {
        screenWakeLock = await navigator.wakeLock.request('screen');
        screenWakeLock.addEventListener('release', () => { screenWakeLock = null; });
      }
    } else if (screenWakeLock) {
      await screenWakeLock.release();
      screenWakeLock = null;
    }
  } catch {
    screenWakeLock = null;
  }
}

// El sistema suelta el bloqueo al salir de la app: se pide otra vez al volver.
document.addEventListener('visibilitychange', updateScreenWakeLock);

export function setCookingModeState(active) {
  state.isCookingMode = Boolean(active);
  const page = document.getElementById('view-receta');
  const btn = document.getElementById('cooking-mode-btn');
  page?.classList.toggle('cooking-active', state.isCookingMode);
  btn?.classList.toggle('active', state.isCookingMode);
  if (btn) {
    const span = btn.querySelector('span');
    if (span) span.textContent = state.isCookingMode ? t('btn_cooking_active') : t('btn_cooking_mode');
  }
  updateScreenWakeLock();
}

export function toggleCookingMode() {
  setCookingModeState(!state.isCookingMode);
}

export async function openRecipeDetail(id) {
  const rec = await getRecipeById(id);
  if (rec) openRecipeDetailObject(rec);
}

export function openRecipeDetailObject(rec) {
  if (!rec) return;
  state.currentDetailRecipe = rec;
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
        <button type="button" class="poster-quick-btn" data-action="save-web-recipe">
          <svg width="20" height="20" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
          <span>${escapeHtml(t('qa_save'))}</span>
        </button>
      ` : ''}
      <button type="button" class="poster-quick-btn" data-action="share-recipe">
        <svg width="20" height="20" viewBox="0 0 24 24"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
        <span>${escapeHtml(t('qa_share'))}</span>
      </button>
    `;
  }

  const statusEl = document.getElementById('detail-rec-status');
  if (statusEl) {
    // Faltantes en un solo sitio: el recuadro con la lista y su botón debajo.
    statusEl.innerHTML = missing.length === 0
      ? `<div class="status-pill ok detail-status-ready">${escapeHtml(t('detail_ready'))}</div>`
      : `
        <div class="detail-missing-block">
          <div class="alert-missing">${escapeHtml(t('detail_missing', missing.join(', ')))}</div>
          <button type="button" class="btn-send-missing" data-action="send-missing">${escapeHtml(t('btn_send_missing', missing.length))}</button>
        </div>
      `;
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
      return `<span class="ing-tag ${ok ? 'have' : 'need'}">${escapeHtml(ing)}</span>`;
    }).join('');
    ingsEl.innerHTML = `<div class="modal-subhead">${escapeHtml(t('detail_ings'))}</div><div>${tags}</div>`;
  }

  const stepsEl = document.getElementById('detail-rec-steps');
  if (stepsEl) {
    const lines = splitStepsIntoLines(rec.pasos);
    const stepsHtml = lines
      .map((line, i) => `<div class="step-line"><strong>${i + 1}.</strong> ${escapeHtml(line.replace(/^\d+[\.\)]\s*/, ''))}</div>`)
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
    if (rec.isWeb) {
      actHtml += `<button type="button" class="orange-btn full-btn" data-action="save-web-recipe">${escapeHtml(t('btn_save_from_web'))}</button>`;
    } else {
      actHtml += `<button type="button" class="btn-danger-outline" data-action="delete-recipe">${escapeHtml(t('btn_delete_rec'))}</button>`;
    }
    actionsEl.innerHTML = actHtml;
  }

  switchTab('receta');
}

export async function refreshAll() {
  const recipes = await getAllRecipes();
  const recCountEl = document.getElementById('card-rec-count');
  const panCountEl = document.getElementById('card-pan-count');

  if (recCountEl) recCountEl.textContent = recipes.length;
  if (panCountEl) panCountEl.textContent = state.pantry.length;

  renderPantry();
  await renderRecipes();
  await renderProactiveHomeCard(recipes);
}

let isSavingWebRecipe = false;

export async function saveCurrentWebRecipe() {
  const webRecipe = state.currentDetailRecipe;
  if (!webRecipe || !webRecipe.isWeb || isSavingWebRecipe) return;
  isSavingWebRecipe = true;
  try {
    // ¿Ya está guardada? Por su id de origen o, en recetas guardadas antes de
    // tener ese dato, por el nombre.
    const saved = await getAllRecipes();
    const existing = saved.find((r) => r.sourceId === webRecipe.id)
      || saved.find((r) => normalizeText(r.nombre) === normalizeText(webRecipe.nombre));
    if (existing) {
      showToast(t('toast_already_saved'));
      openRecipeDetail(existing.id);
      return;
    }

    const copy = { ...webRecipe, sourceId: webRecipe.id };
    delete copy.id;
    delete copy.isWeb;
    const newId = await addRecipeToDB(copy);
    showToast(t('toast_saved'));
    await refreshAll();
    openRecipeDetail(newId);
  } finally {
    isSavingWebRecipe = false;
  }
}

// Sin diálogo de confirmación: se elimina y el aviso ofrece Deshacer.
export async function deleteCurrentRecipe() {
  const recipe = state.currentDetailRecipe;
  if (!recipe || recipe.isWeb) return;
  await deleteRecipeFromDB(recipe.id);
  goBack();
  showToast(t('toast_deleted'), {
    label: t('toast_undo'),
    onClick: async () => {
      await addRecipeToDB({ ...recipe });
      await refreshAll();
    }
  });
  await refreshAll();
}

export function shareCurrentRecipe() {
  if (!state.currentDetailRecipe) return;
  const text = `${state.currentDetailRecipe.nombre}\n\n${(state.currentDetailRecipe.ingredientes || []).join(', ')}\n\n${state.currentDetailRecipe.pasos || ''}`;
  if (navigator.share) {
    navigator.share({ title: state.currentDetailRecipe.nombre, text }).catch(() => {});
  } else {
    navigator.clipboard?.writeText(text);
    showToast(t('toast_shared'));
  }
}

export async function saveRecipe() {
  const nameInput = document.getElementById('rec-name');
  const nombre = (nameInput?.value || '').trim();
  if (!nombre) {
    // Marcar el campo y avisar; la marca se quita al empezar a escribir.
    nameInput?.classList.add('field-error');
    nameInput?.addEventListener('input', () => nameInput.classList.remove('field-error'), { once: true });
    nameInput?.focus();
    showToast(t('toast_name_required'));
    return;
  }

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
