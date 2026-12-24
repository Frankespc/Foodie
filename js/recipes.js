import { state } from './state.js?v=194';
import { t } from './i18n.js?v=194';
import { escapeHtml, normalizeText, showToast, thumbImgAttrs } from './utils.js?v=194';
import { iconHtml } from './icons.js?v=194';
import { getAllRecipes, addRecipeToDB, getRecipeById, deleteRecipeFromDB } from './db.js?v=194';
import { searchWebRecipes, getRandomWebRecipe, setDraftRecipeImage } from './api.js?v=194';
import { getMissingIngredients, renderPantry, setPantryRecipes } from './pantry.js?v=194';
import { switchTab, updateCatalogCountPill } from './navigation.js?v=194';
import { searchRecipes } from './search.js?v=194';
import { openRecipeDetail, openRecipeDetailObject } from './recipe-detail.js?v=194';
import { renderHomeSections } from './home.js?v=194';
import { closeNewRecipeSheet } from './new-recipe-sheet.js?v=194';

export const POSTER_PLACEHOLDER_HTML = '<div class="poster-hero-placeholder"><svg width="64" height="64" viewBox="0 0 24 24"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" y1="17" x2="18" y2="17"/></svg></div>';

// Si la foto de una receta ya no existe (la borraron del blog), se muestra el
// mismo dibujo que en las recetas sin foto en lugar del icono de imagen rota.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  if (img.classList.contains('catalog-item-thumb')) {
    const badge = document.createElement('div');
    badge.className = 'catalog-item-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = iconHtml('🍽️');
    img.replaceWith(badge);
  } else if (img.classList.contains('home-cook-img') || img.classList.contains('home-cook-blur')) {
    const card = img.closest('.home-cook-card');
    if (!card || card.querySelector('.home-cook-placeholder')) return;
    card.querySelectorAll('.home-cook-img, .home-cook-blur').forEach((el) => el.remove());
    card.classList.remove('has-photo');
    const ph = document.createElement('div');
    ph.className = 'home-cook-placeholder';
    ph.setAttribute('aria-hidden', 'true');
    ph.innerHTML = iconHtml('🍽️');
    card.prepend(ph);
  } else if (img.classList.contains('poster-hero-img')) {
    img.parentElement.innerHTML = POSTER_PLACEHOLDER_HTML;
  }
}, true);

function getCategoryGroupLabel(cat) {
  if (cat === 'Ensalada') return t('group_salad');
  if (cat === 'Postre') return t('group_dessert');
  return t('group_main');
}

// Estado vacío según el caso: recetario sin recetas, categoría sin recetas o
// búsqueda sin resultados.
function buildEmptyStateHtml(totalRecipes, query) {
  const card = (title, desc, actions = '') => `
    <div class="white-card empty-state-card">
      <h3 class="card-heading">${escapeHtml(title)}</h3>
      ${desc ? `<p class="muted-text">${escapeHtml(desc)}</p>` : ''}
      ${actions ? `<div class="empty-state-actions">${actions}</div>` : ''}
    </div>
  `;
  if (!query && totalRecipes === 0) {
    return card(t('empty_cookbook_title'), t('empty_cookbook_desc'), `
      <button type="button" class="orange-btn" data-action="new-recipe">${escapeHtml(t('title_agregar'))}</button>
      <button type="button" class="chip" data-action="surprise">${escapeHtml(t('chip_surprise'))}</button>
    `);
  }
  if (!query && state.readyOnly) {
    return card(t('empty_ready'), '', `<button type="button" class="chip" data-action="show-all">${escapeHtml(t('btn_see_all'))}</button>`);
  }
  if (!query && state.currentFilter !== 'todas') {
    const key = { 'Plato fuerte': 'empty_cat_main', 'Ensalada': 'empty_cat_salad', 'Postre': 'empty_cat_dessert' }[state.currentFilter] || 'no_recipes_title';
    return card(t(key), '', `<button type="button" class="chip" data-action="show-all">${escapeHtml(t('btn_see_all'))}</button>`);
  }
  return card(t('no_recipes_title'), t('no_recipes_desc'));
}

// TheMealDB da el país y la categoría en inglés ("Mexican · Dessert"). Se
// traducen al mostrarlos, así sirve también para recetas ya guardadas.
const MEALDB_AREA_ES = {
  American: 'Estadounidense', Argentinian: 'Argentina', Australian: 'Australiana', British: 'Británica',
  Canadian: 'Canadiense', Chinese: 'China', Croatian: 'Croata', Dutch: 'Neerlandesa', Egyptian: 'Egipcia',
  Filipino: 'Filipina', French: 'Francesa', Greek: 'Griega', Indian: 'India', Irish: 'Irlandesa',
  Italian: 'Italiana', Jamaican: 'Jamaicana', Japanese: 'Japonesa', Kenyan: 'Keniana', Malaysian: 'Malasia',
  Mexican: 'Mexicana', Moroccan: 'Marroquí', Norwegian: 'Noruega', Polish: 'Polaca', Portuguese: 'Portuguesa',
  Russian: 'Rusa', 'Saudi Arabian': 'Saudí', Slovakian: 'Eslovaca', Spanish: 'Española', Syrian: 'Siria',
  Thai: 'Tailandesa', Tunisian: 'Tunecina', Turkish: 'Turca', Ukrainian: 'Ucraniana', Uruguayan: 'Uruguaya',
  Venezulan: 'Venezolana', Venezuelan: 'Venezolana', Vietnamese: 'Vietnamita', Algerian: 'Argelina'
};
const MEALDB_CATEGORY_ES = {
  Beef: 'Res', Breakfast: 'Desayuno', Chicken: 'Pollo', Dessert: 'Postre', Goat: 'Cabra', Lamb: 'Cordero',
  Miscellaneous: 'Variado', Pasta: 'Pasta', Pork: 'Cerdo', Seafood: 'Mariscos', Side: 'Guarnición',
  Starter: 'Entrante', Vegan: 'Vegana', Vegetarian: 'Vegetariana'
};

// La introducción que se enseña. Las recetas de TheMealDB guardadas antes
// traían como «introducción» solo el país y el tipo («Mexican · Beef»): eso
// no se enseña.
export function displayIntro(intro) {
  const text = String(intro ?? '').trim();
  const parts = text.split(' · ').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return '';
  const originOnly = parts.length <= 2 && parts.every((p) => MEALDB_AREA_ES[p] || MEALDB_CATEGORY_ES[p] || p === 'Unknown');
  return originOnly ? '' : text;
}

// swipe: en el Recetario, las tuyas se borran deslizando (como en Groceries).
export function buildUnifiedRecipeRowHtml(rec, indexInWeb = -1, matchHints = [], { swipe = false } = {}) {
  const missing = getMissingIngredients(rec.ingredientes || []);
  const metaParts = [];
  if (rec.prepTime) metaParts.push(rec.prepTime);
  else if (rec.cookTime) metaParts.push(rec.cookTime);
  if (rec.servings) metaParts.push(rec.servings);

  // Las de internet también dicen cuánto falta: así se elige la que se
  // puede cocinar con lo que hay.
  // «Listo para cocinar» en verde con ✓: se ve de un vistazo qué se puede
  // cocinar ya.
  const ready = missing.length === 0;
  const statusHtml = ready
    ? `<span class="status-ready"><svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>${escapeHtml(t('status_ready'))}</span>`
    : escapeHtml(t('status_missing', missing.length));
  const originLabel = rec.isFoodie ? t('foodie_label') : rec.isWeb ? t('web_label') : '';
  const subLine = [originLabel ? escapeHtml(originLabel) : '', escapeHtml(metaParts.join(' · ')), statusHtml].filter(Boolean).join(' · ');

  const mediaHtml = rec.imagen
    ? `<img class="catalog-item-thumb" ${thumbImgAttrs(rec.imagen, 52)} alt="${escapeHtml(rec.nombre)}" loading="lazy" />`
    : `<div class="catalog-item-badge" aria-hidden="true">${iconHtml('🍽️')}</div>`;

  const dataAttr = rec.isFoodie
    ? `data-foodie-id="${escapeHtml(rec.id)}"`
    : rec.isWeb
    ? `data-web-index="${indexInWeb}"`
    : `data-recipe-id="${rec.id}"`;

  const card = `
    <div class="catalog-item-card${swipe ? ' swipe-card' : ''}" ${dataAttr} role="button" tabindex="0">
      ${mediaHtml}
      <div class="catalog-item-body">
        <div class="catalog-item-title">${escapeHtml(rec.nombre)}</div>
        <div class="catalog-item-sub">${subLine}</div>
        ${matchHints.length ? `<div class="catalog-item-match">${escapeHtml(t('search_match'))} ${matchHints.map((h) => `<strong>${escapeHtml(h)}</strong>`).join(', ')}</div>` : ''}
      </div>
    </div>
  `;
  if (!swipe || rec.isWeb) return card;
  return `
    <div class="swipe-row" data-swipe-recipe-id="${rec.id}">
      <button type="button" class="swipe-delete" data-action="delete-recipe-row" tabindex="-1">${escapeHtml(t('pantry_delete'))}</button>
      ${card}
    </div>`;
}

// Borra una receta del Recetario; el aviso ofrece Deshacer.
export async function deleteRecipeWithUndo(id) {
  const recipe = await getRecipeById(Number(id));
  if (!recipe) return;
  try {
    await deleteRecipeFromDB(recipe.id);
  } catch (err) {
    console.error('Foodie: no se pudo eliminar la receta', err);
    showToast(t('toast_action_fail'));
    await refreshAll();
    return;
  }
  let undone = false;
  showToast(t('toast_deleted'), {
    label: t('toast_undo'),
    onClick: async () => {
      if (undone) return;
      undone = true;
      try {
        await addRecipeToDB({ ...recipe });
      } catch (err) {
        undone = false;
        console.error('Foodie: no se pudo restaurar la receta', err);
        showToast(t('toast_save_fail'));
        return;
      }
      await refreshAll();
    }
  });
  await refreshAll();
}

// Cada pintado tiene un número: si mientras espera las recetas empieza otro
// (se escribió otra letra), este se descarta y solo pinta el último.
let renderRecipesTurn = 0;

export async function renderRecipes() {
  const listEl = document.getElementById('recipes-list');
  if (!listEl) return;
  const turn = ++renderRecipesTurn;

  // Las más recientes primero: al guardar una receta se ve arriba de su grupo.
  const allRecipes = (await getAllRecipes()).sort((a, b) => (b.id || 0) - (a.id || 0));
  if (turn !== renderRecipesTurn) return;
  const pill = document.getElementById('rec-count-pill');
  if (pill) {
    pill.dataset.recCount = String(allRecipes.length);
    updateCatalogCountPill(allRecipes.length);
  }

  const rawQuery = document.getElementById('rec-search')?.value || '';
  const query = normalizeText(rawQuery);

  updateFilterUi();
  const inCategory = allRecipes.filter(passesFilter);

  let html = '';
  // ¿Está en el Recetario? Solo cuentan las coincidencias de verdad (todas
  // las palabras, aunque sea con erratas); las "parecidas" no.
  let foundLocally = false;
  if (query) {
    // Con búsqueda: una sola lista, de la más relevante a la menos (ver search.js).
    const { results, mode, hints } = searchRecipes(inCategory, rawQuery);
    foundLocally = results.length > 0 && (mode === 'exact' || mode === 'typos');
    if (results.length > 0) {
      const title = mode === 'partial' ? t('group_partial', rawQuery.trim()) : t('group_results');
      html += `
        <section>
          <div class="catalog-group-title">${escapeHtml(title)}</div>
          <div class="catalog-group-items">
            ${results.map((r) => buildUnifiedRecipeRowHtml(r, -1, hints.get(r) || [], { swipe: true })).join('')}
          </div>
        </section>
      `;
    }
  }

  const groupsOrder = ['Plato fuerte', 'Ensalada', 'Postre'];
  const grouped = { 'Plato fuerte': [], 'Ensalada': [], 'Postre': [] };

  // Dentro de cada grupo, primero las listas para cocinar (sin perder el
  // orden de más reciente a más antigua entre ellas).
  const isReady = (rec) => getMissingIngredients(rec.ingredientes || []).length === 0;
  (query ? [] : inCategory).forEach((rec) => {
    const key = groupsOrder.includes(rec.categoria) ? rec.categoria : 'Plato fuerte';
    grouped[key].push(rec);
  });
  for (const key of groupsOrder) {
    const list = grouped[key];
    grouped[key] = [...list.filter(isReady), ...list.filter((r) => !isReady(r))];
  }

  groupsOrder.forEach((catKey) => {
    const items = grouped[catKey];
    if (items.length > 0) {
      html += `
        <section>
          <div class="catalog-group-title">${escapeHtml(getCategoryGroupLabel(catKey))}</div>
          <div class="catalog-group-items">
            ${items.map((r) => buildUnifiedRecipeRowHtml(r, -1, [], { swipe: true })).join('')}
          </div>
        </section>
      `;
    }
  });

  // Internet solo si no está en el Recetario, o si se pidieron "más ideas".
  // Los resultados solo se muestran si son de lo que hay escrito: al cambiar
  // el texto desaparecen.
  const webMatchesQuery = Boolean(query) && query === state.webSearchQuery;
  const longEnough = query.length >= MIN_WEB_QUERY_LENGTH;
  const askedForMore = foundLocally && state.moreIdeasQuery === query;
  const wantsWeb = Boolean(query) && longEnough && (!foundLocally || askedForMore);
  const webPending = wantsWeb && !webMatchesQuery;
  // La búsqueda automática es solo para lo que no está en el Recetario.
  if (webPending && !foundLocally) scheduleWebSearch(query);
  else cancelScheduledWebSearch();

  // Ya tienes recetas de esto: un toque para ver otras formas de hacerlo.
  if (foundLocally && longEnough && !askedForMore) {
    html += `
      <button type="button" class="more-web-ideas" data-action="more-web-ideas">
        <span>${escapeHtml(t('more_web_ideas', rawQuery.trim()))}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
      </button>
    `;
  }

  if (wantsWeb && (webPending || state.isSearchingWeb)) {
    html += `
      <section>
        <div class="catalog-group-title">${escapeHtml(t('group_web'))}</div>
        <div class="catalog-group-items">
          <div class="skeleton-card"></div>
          <div class="skeleton-card"></div>
        </div>
      </section>
    `;
  } else if (wantsWeb && state.webSearchResults.length > 0) {
    html += `
      <section>
        <div class="catalog-group-title">${escapeHtml(t('group_web'))}</div>
        <div class="catalog-group-items">
          ${webResultsCookableFirst().map(({ r, idx }) => buildUnifiedRecipeRowHtml(r, idx)).join('')}
        </div>
      </section>
    `;
  }

  if (!html) {
    html = buildEmptyStateHtml(allRecipes.length, query);
  }

  listEl.innerHTML = html;
}

// Resultados de internet con las que se pueden cocinar ya (no falta nada)
// primero; el resto mantiene el orden de relevancia. Se calcula al pintar,
// así sigue al día si cambia Groceries. idx es su posición original.
function webResultsCookableFirst() {
  const ready = [];
  const rest = [];
  state.webSearchResults.forEach((r, idx) => {
    (getMissingIngredients(r.ingredientes || []).length === 0 ? ready : rest).push({ r, idx });
  });
  return [...ready, ...rest];
}

// Filtros del Recetario (botón de filtro del buscador): una categoría y,
// aparte, «Listas para cocinar» (no falta nada en Groceries).
function passesFilter(rec) {
  if (state.currentFilter !== 'todas' && (rec.categoria || 'Plato fuerte') !== state.currentFilter) return false;
  return !state.readyOnly || getMissingIngredients(rec.ingredientes || []).length === 0;
}

const FILTER_LABEL = { 'Plato fuerte': 'filter_main', 'Ensalada': 'cat_salad', 'Postre': 'cat_dessert' };

// Pinta el estado de los filtros: marcas del menú, punto del botón y las
// pastillas de debajo del buscador (con ✕ para quitarlas).
export function updateFilterUi() {
  document.querySelectorAll('#rec-filter-menu .filter-option').forEach((b) => {
    const on = b.dataset.ready ? state.readyOnly : b.dataset.cat === state.currentFilter;
    b.classList.toggle('checked', on);
    b.setAttribute('aria-checked', String(on));
  });
  const active = state.currentFilter !== 'todas' || state.readyOnly;
  document.getElementById('rec-filter-btn')?.classList.toggle('active', active);
  const box = document.getElementById('rec-filter-active');
  if (!box) return;
  const pills = [];
  if (state.currentFilter !== 'todas') pills.push(['cat', t(FILTER_LABEL[state.currentFilter] || 'cat_all')]);
  if (state.readyOnly) pills.push(['ready', t('filter_ready_short')]);
  box.innerHTML = pills.map(([k, label]) => `<button type="button" class="filter-pill" data-clear-filter="${k}" aria-label="${escapeHtml(t('aria_clear_filter', label))}">${escapeHtml(label)}<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>`).join('');
  box.classList.toggle('hidden', pills.length === 0);
  // Con filtros dentro de la barra queda menos sitio: texto de ayuda corto.
  const input = document.getElementById('rec-search');
  // Con dos filtros no cabe ni el corto: sin texto de ayuda.
  if (input) input.placeholder = pills.length > 1 ? '' : t(pills.length ? 'rec_placeholder_short' : 'rec_placeholder');
}

// clearAll: «Todas» en el menú (o «Ver todas») quita también «Listas para
// cocinar»; la ✕ de la pastilla de categoría solo quita la categoría.
export function setFilter(cat, { clearAll = cat === 'todas' } = {}) {
  state.currentFilter = cat;
  if (clearAll) state.readyOnly = false;
  updateFilterUi();
  renderRecipes();
}

export function setReadyOnly(on) {
  state.readyOnly = on;
  updateFilterUi();
  renderRecipes();
}


// Búsqueda en internet automática: solo cuando lo escrito no está en el
// Recetario, tras una pausa al escribir (o al instante con Intro / desde Home).
const MIN_WEB_QUERY_LENGTH = 3;
const WEB_SEARCH_DELAY_MS = 700;
let webSearchTimer = null;
let scheduledWebQuery = '';

function scheduleWebSearch(query) {
  if (scheduledWebQuery === query) return;
  cancelScheduledWebSearch();
  scheduledWebQuery = query;
  webSearchTimer = setTimeout(() => {
    webSearchTimer = null;
    scheduledWebQuery = '';
    // Solo si sigue escrito lo mismo
    if (normalizeText(document.getElementById('rec-search')?.value || '') === query) executeRecipeSearch();
  }, WEB_SEARCH_DELAY_MS);
}

function cancelScheduledWebSearch() {
  if (webSearchTimer) clearTimeout(webSearchTimer);
  webSearchTimer = null;
  scheduledWebQuery = '';
}

// Intro, Home y la búsqueda automática. Si lo escrito está en el Recetario,
// solo se muestran tus recetas; si no, se busca en internet. Con
// moreIdeas (fila "Más ideas de … en internet") se busca igualmente.
export async function executeRecipeSearch({ moreIdeas = false } = {}) {
  cancelScheduledWebSearch();
  const rawQuery = (document.getElementById('rec-search')?.value || '').trim();
  if (!rawQuery) {
    state.webSearchResults = [];
    state.webSearchQuery = '';
    renderRecipes();
    return;
  }

  const inCategory = (await getAllRecipes()).filter(passesFilter);
  const searchedQuery = normalizeText(rawQuery);
  if (moreIdeas) {
    state.moreIdeasQuery = searchedQuery;
  } else {
    const local = searchRecipes(inCategory, rawQuery);
    if (local.results.length > 0 && (local.mode === 'exact' || local.mode === 'typos')) {
      renderRecipes();
      return;
    }
  }

  if (searchedQuery.length < MIN_WEB_QUERY_LENGTH) {
    renderRecipes();
    return;
  }
  // Ya buscado (o buscándose) con resultados: no repetir. Si falló (sin
  // conexión), Intro vuelve a intentarlo.
  if (state.webSearchQuery === searchedQuery && (state.isSearchingWeb || state.webSearchResults.length > 0)) {
    renderRecipes();
    return;
  }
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
  document.querySelectorAll('[data-action="surprise"]').forEach((btn) => {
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

export async function refreshAll() {
  const recipes = await getAllRecipes();
  setPantryRecipes(recipes);
  renderPantry();
  await renderRecipes();
  await renderHomeSections(recipes);
}

function parseIngredientList(text) {
  const raw = String(text || '').trim();
  const parts = raw.includes('\n') ? raw.split(/\r?\n/) : raw.split(',');
  return parts.map((s) => s.replace(/^[-•*·]\s*/, '').trim()).filter(Boolean);
}

let isSavingRecipe = false;

export async function saveRecipe() {
  if (isSavingRecipe) return; // un doble toque no crea la receta dos veces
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
    ingredientes: parseIngredientList(document.getElementById('rec-ing')?.value),
    pasos: (document.getElementById('rec-steps')?.value || '').trim(),
    notas: (document.getElementById('rec-notes')?.value || '').trim(),
    imagen: state.draftImage || ''
  };

  let newId;
  isSavingRecipe = true;
  try {
    newId = await addRecipeToDB(nueva);
  } catch (err) {
    // El formulario no se borra: lo escrito sigue ahí para intentarlo otra vez.
    console.error('Foodie: no se pudo guardar la receta', err);
    showToast(t('toast_save_fail'));
    return;
  } finally {
    isSavingRecipe = false;
  }

  ['rec-name', 'rec-intro', 'rec-servings', 'rec-prep', 'rec-cook', 'rec-rest', 'rec-ing', 'rec-steps', 'rec-notes', 'import-recipe-url']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
  setDraftRecipeImage('');

  showToast(t('toast_saved'));
  // Que la receta nueva se vea: sin filtro de otra categoría ni búsqueda.
  if (state.currentFilter !== 'todas' && state.currentFilter !== nueva.categoria) setFilter('todas');
  const recSearch = document.getElementById('rec-search');
  if (recSearch) recSearch.value = '';
  await refreshAll();
  closeNewRecipeSheet();
  switchTab('cocinar');
  highlightRecipeCard(newId);
}

// Resalta un momento la tarjeta de una receta (cuando la pantalla ya entró).
function highlightRecipeCard(id) {
  setTimeout(() => {
    const card = document.querySelector(`#recipes-list [data-recipe-id="${id}"]`);
    if (!card) return;
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    card.classList.remove('flash-highlight');
    void card.offsetWidth;
    card.classList.add('flash-highlight');
    card.addEventListener('animationend', () => card.classList.remove('flash-highlight'), { once: true });
  }, 450);
}
