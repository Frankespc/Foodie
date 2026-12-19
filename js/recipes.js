import { state } from './state.js?v=101';
import { t } from './i18n.js?v=101';
import { escapeHtml, normalizeText, splitStepsIntoLines, showToast, IS_APPLE_DEVICE, thumbImgAttrs } from './utils.js?v=101';
import { getAllRecipes, getRecipeById, addRecipeToDB, deleteRecipeFromDB } from './db.js?v=101';
import { searchWebRecipes, getRandomWebRecipe, setDraftRecipeImage } from './api.js?v=101';
import { hasIngredient, getMissingIngredients, renderPantry } from './pantry.js?v=101';
import { switchTab, goBack, updateCatalogCountPill } from './navigation.js?v=101';
import { searchRecipes } from './search.js?v=101';
import { openCookingOverlay, closeCookingOverlay } from './cooking.js?v=101';
import { utensilsOfRecipe } from './utensils.js?v=101';
import { ingredientLines, isSectionLine, organizeRecipe, ORGANIZER_VERSION } from './organizer.js?v=101';
import { parseQuantity, scaleLine, formatAmount } from './measures.js?v=101';
import { cleanRecipe, CLEANER_VERSION } from './cleaner.js?v=101';

const POSTER_PLACEHOLDER_HTML = '<div class="poster-hero-placeholder"><svg width="64" height="64" viewBox="0 0 24 24"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" y1="17" x2="18" y2="17"/></svg></div>';

// Si la foto de una receta ya no existe (la borraron del blog), se muestra el
// mismo dibujo que en las recetas sin foto en lugar del icono de imagen rota.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  if (img.classList.contains('catalog-item-thumb')) {
    const badge = document.createElement('div');
    badge.className = 'catalog-item-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = '🍽️';
    img.replaceWith(badge);
  } else if (img.classList.contains('home-cook-img') || img.classList.contains('home-cook-blur')) {
    const card = img.closest('.home-cook-card');
    if (!card || card.querySelector('.home-cook-placeholder')) return;
    card.querySelectorAll('.home-cook-img, .home-cook-blur').forEach((el) => el.remove());
    card.classList.remove('has-photo');
    const ph = document.createElement('div');
    ph.className = 'home-cook-placeholder';
    ph.setAttribute('aria-hidden', 'true');
    ph.textContent = '🍽️';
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

function displayIntro(intro) {
  if (state.currentLang !== 'es') return intro;
  const parts = String(intro).split(' · ');
  if (parts.length > 2 || !parts.every((p) => MEALDB_AREA_ES[p] || MEALDB_CATEGORY_ES[p] || p === 'Unknown')) return intro;
  return parts
    .map((p) => MEALDB_AREA_ES[p] || MEALDB_CATEGORY_ES[p] || '')
    .filter(Boolean)
    .join(' · ') || intro;
}

function buildUnifiedRecipeRowHtml(rec, indexInWeb = -1, matchHints = []) {
  const missing = getMissingIngredients(rec.ingredientes || []);
  const metaParts = [];
  if (rec.prepTime) metaParts.push(rec.prepTime);
  else if (rec.cookTime) metaParts.push(rec.cookTime);
  if (rec.servings) metaParts.push(rec.servings);

  // Las de internet también dicen cuánto falta: así se elige la que se
  // puede cocinar con lo que hay.
  const statusText = missing.length === 0 ? t('status_ready') : t('status_missing', missing.length);
  const subLine = [rec.isWeb ? t('web_label') : '', metaParts.join(' · '), statusText].filter(Boolean).join(' · ');

  const mediaHtml = rec.imagen
    ? `<img class="catalog-item-thumb" ${thumbImgAttrs(rec.imagen, 52)} alt="${escapeHtml(rec.nombre)}" loading="lazy" />`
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
        ${matchHints.length ? `<div class="catalog-item-match">${escapeHtml(t('search_match'))} ${matchHints.map((h) => `<strong>${escapeHtml(h)}</strong>`).join(', ')}</div>` : ''}
      </div>
    </div>
  `;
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

  const inCategory = allRecipes.filter((rec) =>
    state.currentFilter === 'todas' || (rec.categoria || 'Plato fuerte') === state.currentFilter);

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
            ${results.map((r) => buildUnifiedRecipeRowHtml(r, -1, hints.get(r) || [])).join('')}
          </div>
        </section>
      `;
    }
  }

  const groupsOrder = ['Plato fuerte', 'Ensalada', 'Postre'];
  const grouped = { 'Plato fuerte': [], 'Ensalada': [], 'Postre': [] };

  (query ? [] : inCategory).forEach((rec) => {
    const key = groupsOrder.includes(rec.categoria) ? rec.categoria : 'Plato fuerte';
    grouped[key].push(rec);
  });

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

  const inCategory = (await getAllRecipes()).filter((rec) =>
    state.currentFilter === 'todas' || (rec.categoria || 'Plato fuerte') === state.currentFilter);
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

// El modo cocina se abre a pantalla completa encima de la receta (cooking.js)
// y mantiene la pantalla encendida mientras está abierto.
export function setCookingModeState(active) {
  state.isCookingMode = Boolean(active) && Boolean(state.currentDetailRecipe);
  if (state.isCookingMode) {
    // Con las cantidades ajustadas a las raciones elegidas.
    openCookingOverlay({ ...state.currentDetailRecipe, ingredientes: currentDetailIngredients() }, () => setCookingModeState(false));
  } else {
    closeCookingOverlay();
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

// ----- Ajustar raciones -----
// La receta abierta se puede cocinar para más o menos personas: − / + junto
// a «Ingredientes». Si dice para cuántas es («4 porciones»), se cuenta en
// porciones; si no, se multiplica (×½, ×2…). No se guarda: cada vez que se
// abre una receta empieza en sus raciones de siempre.
const SERVING_FACTORS = [0.5, 1, 1.5, 2, 3, 4];
let servingsChoice = null; // porciones elegidas, o el factor si no hay base
let showOriginal = false; // «Ver original»: las líneas tal como llegaron

function servingsBase(rec) {
  const m = String(rec?.servings || '').match(/\d+(?:[.,]\d+)?/);
  const n = m ? Number(m[0].replace(',', '.')) : 0;
  return n > 0 && n <= 100 ? n : null;
}

function servingsFactor(rec) {
  const base = servingsBase(rec);
  if (servingsChoice === null) return 1;
  return base ? servingsChoice / base : servingsChoice;
}

// Ingredientes de la receta abierta con las cantidades ajustadas.
export function currentDetailIngredients() {
  const rec = state.currentDetailRecipe;
  const factor = servingsFactor(rec);
  const lines = showOriginal && rec?.ingredientesOriginal ? rec.ingredientesOriginal : rec?.ingredientes;
  return (lines || []).map((l) => scaleLine(l, factor, state.currentLang));
}

function servingsLabel(rec) {
  const base = servingsBase(rec);
  if (base) {
    const n = servingsChoice ?? base;
    const text = String(rec.servings).trim();
    // «4 porciones» → «6 porciones», «6 tacos» → «9 tacos», «4» → «4 porciones»
    return /^\d+([.,]\d+)?$/.test(text)
      ? t('detail_servings', n)
      : text.replace(/\d+(?:[.,]\d+)?(?:\s*[-–a]\s*\d+(?:[.,]\d+)?)?/, String(n));
  }
  return `×${formatAmount(servingsChoice ?? 1, null, state.currentLang)}`;
}

export function changeServings(delta) {
  const rec = state.currentDetailRecipe;
  if (!rec) return;
  const base = servingsBase(rec);
  if (base) {
    const now = servingsChoice ?? base;
    servingsChoice = Math.min(99, Math.max(1, Math.round(now) + delta));
  } else {
    const i = SERVING_FACTORS.indexOf(servingsChoice ?? 1);
    servingsChoice = SERVING_FACTORS[Math.min(SERVING_FACTORS.length - 1, Math.max(0, i + delta))];
  }
  renderDetailIngredients(rec);
}

// Alterna entre los ingredientes ordenados por el limpiador y el original.
export function toggleOriginalIngredients() {
  const rec = state.currentDetailRecipe;
  if (!rec?.ingredientesOriginal) return;
  showOriginal = !showOriginal;
  renderDetailIngredients(rec);
}

// «Te falta», ingredientes (con las cantidades ajustadas) y utensilios.
function renderDetailIngredients(rec) {
  const lines = currentDetailIngredients();
  const missing = getMissingIngredients(lines);

  const statusEl = document.getElementById('detail-rec-status');
  if (statusEl) {
    // Faltantes en un solo sitio: el recuadro con la lista y su botón debajo.
    statusEl.innerHTML = missing.length === 0
      ? `<div class="detail-ready-badge"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>${escapeHtml(t('status_ready'))}</div>`
      : `
        <div class="detail-missing-block">
          <div class="alert-missing">${escapeHtml(t('detail_missing', missing.join(', ')))}</div>
          ${IS_APPLE_DEVICE ? `<button type="button" class="btn-send-missing" data-action="send-missing">${escapeHtml(t('btn_send_missing', missing.length))}</button>` : ''}
        </div>
      `;
  }

  const ingsEl = document.getElementById('detail-rec-ings');
  if (ingsEl) {
    // Cada título de sección («Para la salsa:») abre un grupo; las líneas que
    // solo nombran utensilios van en su propia sección.
    const tag = (ing) => `<span class="ing-tag ${hasIngredient(ing) ? 'have' : 'need'}">${escapeHtml(ing)}</span>`;
    let tags = '';
    let group = [];
    const flush = () => { if (group.length) tags += `<div class="ings-group">${group.map(tag).join('')}</div>`; group = []; };
    lines.forEach((line) => {
      if (isSectionLine(line)) {
        flush();
        tags += `<div class="ings-section">${escapeHtml(line.replace(/\s*:$/, ''))}</div>`;
      } else if (ingredientLines([line]).length) group.push(line);
    });
    flush();
    const tools = utensilsOfRecipe(rec, state.currentLang)
      .map((u) => `<span class="ing-tag tool"><span aria-hidden="true">${u.emoji}</span> ${escapeHtml(u.name.charAt(0).toLocaleUpperCase() + u.name.slice(1))}</span>`)
      .join('');
    // El selector solo aparece si hay alguna cantidad que ajustar.
    const scalable = (rec.ingredientes || []).some((l) => parseQuantity(l).amount !== null);
    const stepper = scalable ? `
      <div class="servings-stepper">
        <button type="button" data-action="servings-minus" aria-label="${escapeHtml(t('servings_less'))}">−</button>
        <span aria-live="polite">${escapeHtml(servingsLabel(rec))}</span>
        <button type="button" data-action="servings-plus" aria-label="${escapeHtml(t('servings_more'))}">+</button>
      </div>` : '';
    // Si el organizador o el limpiador cambiaron algo, se puede ver cómo llegó la receta.
    const original = (rec.limpieza?.cambiadas > 0 || rec.organizacion?.cambios > 0) && rec.ingredientesOriginal
      ? `<button type="button" class="btn-original" data-action="toggle-original">${escapeHtml(t(showOriginal ? 'detail_show_clean' : 'detail_show_original'))}</button>`
      : '';
    ingsEl.innerHTML = `<div class="ings-head"><div class="modal-subhead">${escapeHtml(t('detail_ings'))}</div>${stepper}</div><div>${tags}</div>${original}`
      + (tools ? `<div class="modal-subhead tools-head">${escapeHtml(t('detail_utensils'))}</div><div>${tools}</div>` : '');
  }
}

export function openRecipeDetailObject(rec) {
  if (!rec) return;
  // Ordenada en otro idioma (se cambió el de la app) o con un organizador o
  // un limpiador anterior: se vuelve a organizar y limpiar desde el original.
  if (rec.limpieza && (rec.limpieza.lang !== state.currentLang || rec.limpieza.version !== CLEANER_VERSION
    || rec.organizacion?.version !== ORGANIZER_VERSION)) {
    rec = cleanRecipe(organizeRecipe(rec), state.currentLang);
  }
  state.currentDetailRecipe = rec;
  servingsChoice = null;
  showOriginal = false;
  if (!rec.isWeb && rec.id !== undefined) {
    rememberRecent(rec.id);
    renderHomeSections();
  }
  setCookingModeState(false);

  const imgBox = document.getElementById('detail-rec-img');
  if (imgBox) {
    imgBox.innerHTML = rec.imagen
      ? `<img class="poster-hero-img" src="${escapeHtml(rec.imagen)}" alt="${escapeHtml(rec.nombre)}" />`
      : POSTER_PLACEHOLDER_HTML;
  }

  document.getElementById('detail-rec-cat').textContent = rec.isWeb
    ? t('web_badge')
    : (rec.categoria || 'RECETA').toUpperCase();
  document.getElementById('detail-rec-title').textContent = rec.nombre || '';
  const navTitle = document.getElementById('detail-nav-title');
  if (navTitle) navTitle.textContent = rec.nombre || '';

  const metaItems = [];
  if (rec.servings) metaItems.push(formatServings(rec.servings));
  if (rec.prepTime) metaItems.push(t('detail_prep', rec.prepTime));
  if (rec.cookTime) metaItems.push(t('detail_cook', rec.cookTime));
  if (rec.restTime) metaItems.push(t('detail_rest', rec.restTime));

  const metaEl = document.getElementById('detail-rec-meta-line');
  if (metaEl) {
    metaEl.innerHTML = metaItems
      .map((m) => `<span>${escapeHtml(m)}</span>`)
      .join('<span class="poster-meta-sep">•</span>');
  }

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

  renderDetailIngredients(rec);

  const introEl = document.getElementById('detail-rec-intro');
  if (introEl) {
    if (rec.intro) {
      introEl.textContent = displayIntro(rec.intro);
      introEl.classList.remove('hidden');
    } else {
      introEl.classList.add('hidden');
    }
  }

  const stepsEl = document.getElementById('detail-rec-steps');
  if (stepsEl) {
    const lines = splitStepsIntoLines(rec.pasos);
    const stepsHtml = lines
      .map((line, i) => `<div class="step-line"><strong>${i + 1}.</strong> ${escapeHtml(line)}</div>`)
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

  // Guardar (recetas de internet) está en la fila de iconos de arriba; abajo
  // solo queda Eliminar para las recetas propias.
  const actionsEl = document.getElementById('detail-actions');
  if (actionsEl) {
    actionsEl.innerHTML = rec.isWeb ? '' : `<button type="button" class="btn-danger-outline" data-action="delete-recipe">${escapeHtml(t('btn_delete_rec'))}</button>`;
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
  await renderHomeSections(recipes);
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
    let newId;
    try {
      newId = await addRecipeToDB(copy);
    } catch (err) {
      console.error('Foodie: no se pudo guardar la receta', err);
      showToast(t('toast_save_fail'));
      return;
    }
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
  try {
    await deleteRecipeFromDB(recipe.id);
  } catch (err) {
    console.error('Foodie: no se pudo eliminar la receta', err);
    showToast(t('toast_action_fail'));
    return;
  }
  goBack();
  let undone = false;
  showToast(t('toast_deleted'), {
    label: t('toast_undo'),
    onClick: async () => {
      if (undone) return; // dos toques seguidos no duplican la receta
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

// Texto para compartir, legible en WhatsApp o Notas: nombre, tiempos,
// ingredientes con guiones, pasos numerados, notas y enlace a la receta original.
// "4" -> "4 porciones"; si ya trae texto ("4 porciones", "6 tacos") se deja.
function formatServings(servings) {
  const v = String(servings || '').trim();
  return /^\d+([.,]\d+)?$/.test(v) ? t('detail_servings', v) : v;
}

function buildShareText(rec) {
  const blocks = [rec.nombre || ''];
  const meta = [];
  if (rec.prepTime) meta.push(t('detail_prep', rec.prepTime));
  if (rec.cookTime) meta.push(t('detail_cook', rec.cookTime));
  if (rec.restTime) meta.push(t('detail_rest', rec.restTime));
  if (rec.servings) meta.push(formatServings(rec.servings));
  if (meta.length) blocks.push(meta.join(' · '));

  const ings = rec.ingredientes || [];
  if (ings.length) blocks.push(`${t('detail_ings')}\n${ings.map((i) => `- ${i}`).join('\n')}`);

  const steps = splitStepsIntoLines(rec.pasos);
  if (steps.length) blocks.push(`${t('detail_steps')}\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`);

  // La fuente (un enlace en las notas) va aparte, al final.
  const notes = String(rec.notas || '').trim();
  const url = (notes.match(/https?:\/\/\S+/) || [])[0] || '';
  const notesText = notes.replace(/^Fuente:\s*/i, '').replace(url, '').trim();
  if (notesText) blocks.push(`${t('share_notes')}\n${notesText}`);
  if (url) blocks.push(`${t('share_source')}: ${url}`);
  return blocks.join('\n\n');
}

export function shareCurrentRecipe() {
  if (!state.currentDetailRecipe) return;
  const text = buildShareText(state.currentDetailRecipe);
  if (navigator.share) {
    navigator.share({ title: state.currentDetailRecipe.nombre, text }).catch(() => {});
  } else {
    navigator.clipboard?.writeText(text).catch(() => {});
    showToast(t('toast_shared'));
  }
}

// Un ingrediente por línea. Si todo está en una sola línea, se separa por
// comas (como antes), así ambas formas funcionan.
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

// =========================================================
// HOME: saludo, "Con lo que tienes" y "Recientes"
// Todo sale de tus recetas y Groceries: sin internet, al instante.
// =========================================================
const RECENT_KEY = 'foodie_recent';
const RECENT_MAX = 5;
const HOME_RECENT_SHOWN = 3;
const HOME_CAROUSEL_MAX = 8;
const HOME_CAROUSEL_VISIBLE = 2; // tarjetas que se ven sin deslizar

function getRecentIds() {
  try {
    return (JSON.parse(localStorage.getItem(RECENT_KEY)) || []).map(String);
  } catch {
    return [];
  }
}

// Recetas propias abiertas hace poco (para "Recientes").
function rememberRecent(id) {
  if (id === undefined || id === null) return;
  const ids = [String(id), ...getRecentIds().filter((x) => x !== String(id))].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(ids));
  } catch {} // solo es la lista de recientes: no merece un aviso
}

function greetingKey(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'greet_morning';
  if (h >= 12 && h < 19) return 'greet_afternoon';
  return 'greet_evening';
}

// "500 g de pollo" → "Pollo": para la descripción de las tarjetas de Home.
// «2 tazas de harina» → «Harina». La cantidad y la medida salen del
// diccionario de medidas (measures.js).
function shortIngredient(text) {
  const clean = parseQuantity(text).rest.split(/[,(]/)[0].trim();
  return clean ? clean.charAt(0).toLocaleUpperCase() + clean.slice(1) : '';
}

function homeCardDescription(rec) {
  const names = ingredientLines(rec.ingredientes || []).map(shortIngredient).filter(Boolean);
  const unique = [...new Set(names)].slice(0, 4);
  return unique.join(', ');
}

// Tarjeta grande con foto (carrusel "Con lo que tienes"): foto a sangre, la
// parte de abajo se funde con un desenfoque de la propia foto, título grande,
// ingredientes y botón "Cocinar" (abre el modo cocina).
function buildHomeCookCardHtml(rec) {
  const missing = getMissingIngredients(rec.ingredientes || []).length;
  const src = rec.imagen ? escapeHtml(rec.imagen) : '';
  const media = src
    ? `<img class="home-cook-img" src="${src}" alt="" loading="lazy" />
       <img class="home-cook-blur" src="${src}" alt="" loading="lazy" aria-hidden="true" />`
    : '<div class="home-cook-placeholder" aria-hidden="true">🍽️</div>';
  const desc = homeCardDescription(rec);
  return `
    <div class="home-cook-card ${src ? 'has-photo' : ''}" data-recipe-id="${rec.id}" role="button" tabindex="0">
      ${media}
      <div class="home-cook-shade" aria-hidden="true"></div>
      <span class="home-cook-pill ${missing === 0 ? 'is-ready' : ''}">
        ${escapeHtml(missing === 0 ? t('status_ready') : t('status_missing', missing))}
      </span>
      <div class="home-cook-content">
        <div class="home-cook-title">${escapeHtml(rec.nombre)}</div>
        ${desc ? `<div class="home-cook-desc">${escapeHtml(desc)}</div>` : ''}
        <button type="button" class="home-cook-btn" data-action="cook-now" data-recipe-id="${rec.id}">${escapeHtml(t('home_cook_btn'))}</button>
      </div>
    </div>
  `;
}

export async function renderHomeSections(recipes) {
  const greetingEl = document.getElementById('home-greeting');
  if (greetingEl) greetingEl.textContent = t(greetingKey());

  const container = document.getElementById('home-sections');
  if (!container) return;
  const all = recipes || await getAllRecipes();

  if (all.length === 0) {
    container.innerHTML = `
      <div class="white-card empty-state-card home-empty-card">
        <h3 class="card-heading">${escapeHtml(t('home_empty_title'))}</h3>
        <p class="muted-text">${escapeHtml(t('home_empty_desc'))}</p>
        <div class="empty-state-actions">
          <button type="button" class="orange-btn" data-action="new-recipe">${escapeHtml(t('title_agregar'))}</button>
          <button type="button" class="chip" data-action="surprise">${escapeHtml(t('chip_surprise'))}</button>
        </div>
      </div>
    `;
    return;
  }

  // Con lo que tienes: las que menos ingredientes necesitan primero; a
  // igualdad, las más nuevas.
  const byMissing = all
    .map((rec) => ({ rec, missing: getMissingIngredients(rec.ingredientes || []).length }))
    .sort((a, b) => a.missing - b.missing || (b.rec.id || 0) - (a.rec.id || 0))
    .slice(0, HOME_CAROUSEL_MAX)
    .map((x) => x.rec);

  // Recientes: las abiertas hace poco y, si faltan, las últimas guardadas.
  // No repite las tarjetas que se ven en el carrusel sin deslizar.
  const visibleInCarousel = new Set(byMissing.slice(0, HOME_CAROUSEL_VISIBLE));
  const byId = new Map(all.map((r) => [String(r.id), r]));
  const recent = getRecentIds().map((id) => byId.get(id)).filter((r) => r && !visibleInCarousel.has(r));
  const newest = [...all].sort((a, b) => (b.id || 0) - (a.id || 0));
  for (const rec of newest) {
    if (recent.length >= HOME_RECENT_SHOWN) break;
    if (!recent.includes(rec) && !visibleInCarousel.has(rec)) recent.push(rec);
  }

  const cookTitle = state.pantry.length > 0 ? t('home_cook_now') : t('home_your_recipes');
  container.innerHTML = `
    <section class="home-section">
      <div class="catalog-group-title">${escapeHtml(cookTitle)}</div>
      <div class="home-cook-row">
        ${byMissing.map(buildHomeCookCardHtml).join('')}
      </div>
    </section>
    ${recent.length ? `
    <section class="home-section">
      <div class="catalog-group-title">${escapeHtml(t('home_recent'))}</div>
      <div class="catalog-group-items">
        ${recent.slice(0, HOME_RECENT_SHOWN).map((r) => buildUnifiedRecipeRowHtml(r)).join('')}
      </div>
    </section>` : ''}
  `;
}

// Al volver a la app, el saludo se pone al día ("Buenas noches"…).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const greetingEl = document.getElementById('home-greeting');
    if (greetingEl) greetingEl.textContent = t(greetingKey());
  }
});
