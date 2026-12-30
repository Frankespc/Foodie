import { state } from './state.js?v=243';
import { t } from './i18n.js?v=243';
import { escapeHtml, normalizeText, showToast } from './utils.js?v=243';
import { iconHtml } from './icons.js?v=243';
import { getAllRecipes } from './db.js?v=243';
import { getMissingIngredients } from './pantry.js?v=243';
import { ingredientsReady, idsOf, getIngredient, suggestIngredients } from './ingredients.js?v=243';
import { ingredientLines } from './organizer.js?v=243';
import { buildUnifiedRecipeRowHtml } from './recipes.js?v=243';
import { searchWebRecipes } from './api.js?v=243';
import { switchTab } from './navigation.js?v=243';
import { openRecipeDetail, openRecipeDetailObject } from './recipe-detail.js?v=243';
import { getFoodieRecipes, loadFoodieRecipe } from './foodie-recipes.js?v=243';
import { getProfileMatcher } from './profile.js?v=243';
import { openIngredientView } from './ingredient-view.js?v=243';

// =========================================================
// BUSCAR: pestaña propia.
// Sin teclado al abrir: se ven las categorías (data/categorias.json) y se
// decide entre explorarlas o tocar el campo y escribir. Al escribir salen
// sugerencias al instante; al elegir una (o pulsar Buscar) se abre una página
// a pantalla completa (#view-busqueda): la de la categoría o la de resultados. Las categorías se
// llenan con tus recetas y con las del recetario de Foodie
// (js/foodie-recipes.js, data/recetario/).
// =========================================================

const CATEGORIES_URL = new URL('../data/categorias.json?v=243', import.meta.url);
let groupsPromise = null;
let recipes = [];
let facets = new Map();
let searchTimer = 0;

function loadGroups() {
  if (!groupsPromise) {
    groupsPromise = fetch(CATEGORIES_URL)
      .then((r) => (r.ok ? r.json() : { grupos: [] }))
      .then((d) => d.grupos || [])
      .catch(() => { groupsPromise = null; return []; });
  }
  return groupsPromise;
}

// Buscar es para descubrir algo nuevo: muestra solo recetas del recetario de
// Foodie que aún no tienes (ni guardadas ni con el mismo nombre que una
// tuya) y que encajan con tu perfil (dieta y lo que no te gusta). Tus
// recetas se buscan en el Recetario.
let profile = null;
async function getSearchRecipes() {
  const [own, foodie, matcher] = await Promise.all([getAllRecipes(), getFoodieRecipes(), getProfileMatcher(), ingredientsReady]);
  profile = matcher;
  const saved = new Set(own.map((r) => r.sourceId).filter(Boolean));
  const names = new Set(own.map((r) => normalizeText(r.nombre || '')));
  return foodie.filter((r) => !saved.has(r.id) && !names.has(normalizeText(r.nombre)) && matcher.fits(facetsOf(r)));
}

// Una receta de Foodie se descarga completa al abrirla.
async function openFoodieRecipe(id) {
  const rec = await loadFoodieRecipe(id);
  if (rec) openRecipeDetailObject(rec);
  else showToast(t('foodie_offline'));
}

function openAnyRecipe(id) {
  if (String(id).startsWith('foodie:')) openFoodieRecipe(id);
  else openRecipeDetail(id);
}

const el = (id) => document.getElementById(id);
const label = (x) => (state.currentLang === 'en' ? x.en : x.es) || x.es;

// Minutos de un tiempo escrito a mano: «1 h 20 min», «45 minutos», «PT20M».
function minutesOf(text) {
  const s = normalizeText(text || '');
  if (!s) return 0;
  const iso = s.match(/^pt(?:(\d+)h)?(?:(\d+)m)?/);
  if (iso && (iso[1] || iso[2])) return Number(iso[1] || 0) * 60 + Number(iso[2] || 0);
  let total = 0;
  const h = s.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hora|horas|hour|hours)\b/);
  const m = s.match(/(\d+)\s*(?:m|min|mins|minuto|minutos|minute|minutes)\b/);
  if (h) total += Math.round(Number(h[1].replace(',', '.')) * 60);
  if (m) total += Number(m[1]);
  if (!h && !m) {
    const n = s.match(/^(\d+)$/);
    if (n) total = Number(n[1]);
  }
  return total;
}

// Lo que se sabe de cada receta para las reglas, calculado una vez.
// ¿Es un ingrediente principal de la receta, o solo un toque (el queso de
// unos chilaquiles)? Principal si va en mucha cantidad (150 g o más), o si
// va entre los primeros de la lista y no en poca cantidad.
function isMainLine(line, index, total) {
  const n = normalizeText(line);
  const kg = n.match(/(\d+(?:[.,]\d+)?)\s*kg\b/);
  const g = n.match(/(\d+(?:[.,]\d+)?)\s*g\b/);
  const grams = kg ? parseFloat(kg[1].replace(',', '.')) * 1000 : g ? parseFloat(g[1].replace(',', '.')) : 0;
  if (grams >= 150) return true;
  const small = (grams && grams < 100) || /\b(?:cucharad|cdta|cda|pizca|al gusto|para (?:decorar|servir|acompanar)|opcional|tbsp|tsp|teaspoon|tablespoon|pinch|to taste|to serve|garnish)/.test(n);
  return !small && index / total <= 0.4;
}

export function facetsOf(rec) {
  const family = new Set();
  const main = new Set();
  const cats = new Set();
  let recognized = 0;
  const lines = ingredientLines(rec.ingredientes || []);
  lines.forEach((line, i) => {
    const { family: fam } = idsOf(line);
    if (fam.size) recognized++;
    const isMain = isMainLine(line, i, lines.length);
    fam.forEach((id) => {
      family.add(id);
      if (isMain) main.add(id);
      const cat = getIngredient(id)?.cat;
      if (cat) cats.add(cat);
    });
  });
  const times = [rec.prepTime, rec.cookTime, rec.restTime].map(minutesOf);
  return {
    family,
    main,
    cats,
    recognized,
    minutes: times.some((x) => x > 0) ? times.reduce((a, b) => a + b, 0) : 0,
    servings: parseInt(String(rec.servings || '').match(/\d+/)?.[0] || '0', 10),
    name: normalizeText(rec.nombre || ''),
    categoria: normalizeText(rec.categoria || ''),
    cocina: normalizeText(rec.cocina || ''),
    momento: [].concat(rec.momento || []).map(normalizeText),
  };
}

function matches(rec, rule) {
  const f = facets.get(rec);
  if (!f) return false;
  const norm = (list) => list.map(normalizeText);
  if (rule.categoria && !norm(rule.categoria).includes(f.categoria)) return false;
  if (rule.palabras && !norm(rule.palabras).some((w) => f.name.split(' ').some((x) => x === w || x === `${w}s`))) return false;
  if (rule.ingredientes && !rule.ingredientes.some((id) => f.family.has(id))) return false;
  if (rule.sinIngredientes && rule.sinIngredientes.some((id) => f.family.has(id))) return false;
  if (rule.catIngrediente && !rule.catIngrediente.some((c) => f.cats.has(c))) return false;
  if (rule.sinCatIngrediente && (f.recognized === 0 || rule.sinCatIngrediente.some((c) => f.cats.has(c)))) return false;
  if (rule.despensa && (state.pantry.length === 0 || getMissingIngredients(rec.ingredientes || []).length > 1)) return false;
  if (rule.maxMinutos && !(f.minutes > 0 && f.minutes <= rule.maxMinutos)) return false;
  if (rule.minPorciones && f.servings < rule.minPorciones) return false;
  if (rule.cocina && !norm(rule.cocina).includes(f.cocina)) return false;
  if (rule.momento && !norm(rule.momento).some((m) => f.momento.includes(m))) return false;
  return true;
}

// Con lo que tienes: primero las que no necesitan nada.
function sortForCategory(list) {
  return list
    .map((rec) => ({ rec, fav: profile?.isFavorite(rec.cocina) ? 0 : 1, missing: getMissingIngredients(rec.ingredientes || []).length }))
    .sort((a, b) => a.fav - b.fav || a.missing - b.missing || (typeof b.rec.id === 'number' ? b.rec.id : 0) - (typeof a.rec.id === 'number' ? a.rec.id : 0))
    .map((x) => x.rec);
}

// ----- Pestaña: categorías y sugerencias -----

function countOf(cat) {
  return recipes.filter((r) => matches(r, cat.regla || {})).length;
}

async function findCategory(id) {
  const groups = await loadGroups();
  return groups.flatMap((g) => g.categorias).find((c) => c.id === id) || null;
}

async function renderCategories() {
  const body = el('search-view-body');
  const groups = await loadGroups();
  const html = groups.map((g) => {
    const favs = profile?.favoriteCategories || new Set();
    const tiles = g.categorias
      .map((c, i) => ({ c, n: countOf(c), order: (favs.has(c.id) ? 0 : 1000) + i }))
      .filter((x) => x.n > 0)
      .sort((a, b) => a.order - b.order)
      .map(({ c, n }) => `
        <button type="button" class="search-tile" data-category="${escapeHtml(c.id)}" style="--tile:${escapeHtml(c.color || '#ff6b00')}">
          <span class="search-tile-name">${escapeHtml(label(c))}</span>
          <span class="search-tile-count">${escapeHtml(t('search_count', n))}</span>
          <span class="search-tile-icon" aria-hidden="true">${iconHtml(c.emoji || '🍽️')}</span>
        </button>`).join('');
    return tiles ? `<section class="search-group"><h2 class="search-group-title">${escapeHtml(label(g))}</h2><div class="search-grid">${tiles}</div></section>` : '';
  }).join('');
  body.innerHTML = html || `<p class="search-empty">${escapeHtml(t('search_categories_empty'))}</p>`;
}

// Sugerencias mientras se escribe: lo escrito, categorías, recetas e
// ingredientes que coinciden. Elegir una abre su página.
// Al escribir, los resultados salen aquí mismo (sin hoja aparte): las
// categorías que coinciden, recetas para descubrir, ingredientes y, al dejar
// de escribir un momento, internet.
async function renderSuggestions(query) {
  const body = el('search-view-body');
  const nq = normalizeText(query);
  const groups = await loadGroups();
  if ((el('search-view-input')?.value || '').trim() !== query) return; // ya escribió otra cosa
  const cats = groups.flatMap((g) => g.categorias)
    .filter((c) => normalizeText(label(c)).includes(nq) && countOf(c) > 0)
    .slice(0, 3)
    .map((c) => `
    <button type="button" class="search-suggest" data-suggest="category" data-value="${escapeHtml(c.id)}">
      <span class="search-suggest-icon" aria-hidden="true">${iconHtml(c.emoji || '🍽️')}</span>
      <span class="search-suggest-text">${escapeHtml(label(c))}</span>
      <span class="search-suggest-note">${escapeHtml(t('search_kind_category'))}</span>
    </button>`);
  const short = nq.length < WEB_MIN_CHARS;
  // Una búsqueda en internet que no encontró nada se olvida al volver a
  // escribir lo mismo: se repite, con tarjetas grises, en vez de un «nada»
  // que se queda de antes.
  if (web.query === query && !web.loading && !web.results.length) web = { query: '', loading: false, results: [] };
  const ings = suggestIngredients(query, state.currentLang === 'en' ? 'en' : 'es', 8);
  // Las recetas, por lo que se está escribiendo:
  // 1. Las que lo tienen en el nombre: cada palabra escrita es el principio
  //    de una palabra del nombre («quesa» → Quesadillas; «po» → Pollo…). Las
  //    que empiezan así, primero.
  // 2. Si lo escrito ya es un ingrediente entero («queso», «pollo»), además
  //    las que lo llevan como ingrediente principal (no los chilaquiles, en
  //    los que el queso va por encima). A medio escribir («quesa») no.
  const words = nq.split(/\s+/).filter(Boolean);
  const nameOf = (r) => facets.get(r)?.name ?? normalizeText(r.nombre || '');
  const byName = recipes
    .filter((r) => { const nw = nameOf(r).split(/\s+/); return words.every((q) => nw.some((w) => w.startsWith(q))); })
    .sort((x, y) => Number(!nameOf(x).startsWith(nq)) - Number(!nameOf(y).startsWith(nq)));
  const whole = ings.find((x) => normalizeText(x.name) === nq || normalizeText(x.main || '') === nq);
  const byIngredient = whole
    ? recipes.filter((r) => !byName.includes(r) && facets.get(r)?.main.has(whole.id))
    : [];
  const found = [...byName, ...byIngredient].slice(0, 50);
  const catsHtml = cats.length ? `<div class="search-suggest-list">${cats.join('')}</div>` : '';
  // Los ingredientes no son recetas (llevan a su ficha): una fila de chips arriba.
  const ingsHtml = ings.length
    ? `<div class="search-chips is-row" aria-label="${escapeHtml(t('search_ingredients'))}">${ings.map((x) => `
        <button type="button" class="search-chip" data-ingredient-id="${escapeHtml(x.id)}" data-ingredient-text="${escapeHtml(x.name)}">
          <span class="search-chip-icon" aria-hidden="true">${iconHtml(x.emoji)}</span>${escapeHtml(x.name)}
        </button>`).join('')}</div>`
    : '';
  // Una sola lista de recetas: las de Foodie al instante y, cuando llegan,
  // las de internet a continuación (al final, para que la lista no salte;
  // cada una dice «Internet» en su línea).
  localCount = found.length;
  // Si lo que sale es lo mismo que ya se ve («poll» → «pollo»), no se vuelve
  // a pintar: sin parpadeos ni fotos que se recargan. Solo internet.
  const key = [short, cats.join(''), ings.map((x) => x.id), found.map((r) => r.id)].join('|');
  if (key === lastKey && el('search-web-slot')) {
    paintWeb(query);
    scheduleWeb(query);
    return;
  }
  lastKey = key;
  const recipesHtml = short && !found.length ? '' : `<section class="search-group">
    <h2 class="search-group-title">${escapeHtml(t('search_recipes'))}</h2>
    <div class="catalog-group-items">${found.map((r) => buildUnifiedRecipeRowHtml(r)).join('')}<div id="search-web-slot" style="display:contents">${webSectionHtml(query)}</div></div>
  </section>`;
  body.innerHTML = catsHtml + ingsHtml + recipesHtml;
  scheduleWeb(query);
}

function refresh() {
  const q = (el('search-view-input')?.value || '').trim();
  if (q) renderSuggestions(q);
  else renderCategories();
}

// ----- Página a pantalla completa (#view-busqueda) -----
function showPage(titleHtml, title, bodyHtml) {
  const view = el('view-busqueda');
  if (!view) return;
  view.querySelector('.nav-bar-title').textContent = title;
  view.querySelector('.large-title').innerHTML = titleHtml;
  el('search-page-body').innerHTML = bodyHtml;
  switchTab('busqueda');
}

const rowsHtml = (list) => `<div class="catalog-group-items">${list.map((r) => buildUnifiedRecipeRowHtml(r)).join('')}</div>`;

function recipeSectionsHtml(list) {
  return list.length
    ? `<section class="search-group"><h2 class="search-group-title">${escapeHtml(t('search_new_recipes'))}</h2>${rowsHtml(list)}</section>`
    : '';
}

async function openCategoryPage(id) {
  const cat = await findCategory(id);
  if (!cat) return;
  const list = sortForCategory(recipes.filter((r) => matches(r, cat.regla || {})));
  const color = escapeHtml(cat.color || '#ff6b00');
  showPage(`
    <div class="search-page-hero" style="--tile:${color}">
      <span class="search-page-hero-icon" aria-hidden="true">${iconHtml(cat.emoji || '🍽️')}</span>
    </div>
    <h1>${escapeHtml(label(cat))}</h1>
    <p class="search-page-sub">${escapeHtml(t('search_count', list.length))}</p>`,
  label(cat),
  list.length ? recipeSectionsHtml(list) : `<p class="search-empty">${escapeHtml(t('search_no_results'))}</p>`);
}

// ----- Pestaña Buscar -----
// Al entrar se vuelven a leer las recetas (pueden haber cambiado); lo escrito
// se conserva.
export async function refreshSearchView() {
  if (!el('search-view-body')) return;
  await ingredientsReady;
  recipes = await getSearchRecipes();
  facets = new Map(recipes.map((r) => [r, facetsOf(r)]));
  refresh();
}

function updateActive() {
  const input = el('search-view-input');
  const active = document.activeElement === input || Boolean(input?.value);
  el('view-buscar')?.classList.toggle('search-active', active);
}

// ----- Internet, dentro de la página de resultados -----
// Se busca al dejar de escribir un momento (o al pulsar Buscar), con al
// menos 3 letras. Mientras, tarjetas grises. Lo ya buscado sale de la caché.
const WEB_DELAY_MS = 700;
const WEB_MIN_CHARS = 3;
let webTimer = 0;

function scheduleWeb(q) {
  clearTimeout(webTimer);
  if (normalizeText(q).length < WEB_MIN_CHARS) return;
  if (web.query === q && (web.loading || web.results.length)) return;
  webTimer = setTimeout(() => {
    if ((el('search-view-input')?.value || '').trim() === q) searchWeb(q);
  }, WEB_DELAY_MS);
}
let web = { query: '', loading: false, results: [] };

// Recetas de Foodie en la lista ahora mismo (para el aviso de «nada»), y
// qué se pintó la última vez.
let localCount = 0;
let lastKey = '';

// Lo de internet, dentro de la lista de recetas: tarjetas grises mientras
// carga, sus filas, o (si no hay ninguna receta) el aviso y «reintentar».
function webSectionHtml(q) {
  if (normalizeText(q).length < WEB_MIN_CHARS) return '';
  if (web.query !== q || web.loading) {
    return '<div class="skeleton-card"></div><div class="skeleton-card"></div>';
  }
  if (!web.results.length) {
    if (localCount) return '';
    return `<p class="search-empty">${escapeHtml(t('search_web_none'))}</p>
    <button type="button" class="search-web" data-action="search-web" data-query="${escapeHtml(q)}">
      <span class="search-web-icon" aria-hidden="true">↻</span>
      <span>${escapeHtml(t('search_web_retry'))}</span>
    </button>`;
  }
  // Las que se pueden cocinar ya (no falta nada) primero.
  const order = web.results.map((r, i) => ({ r, i }));
  const ready = order.filter(({ r }) => !getMissingIngredients(r.ingredientes || []).length);
  const rest = order.filter(({ r }) => getMissingIngredients(r.ingredientes || []).length);
  return [...ready, ...rest].map(({ r, i }) => buildUnifiedRecipeRowHtml(r, i)).join('');
}

function paintWeb(q, html) {
  const slot = el('search-web-slot');
  if (!slot || (el('search-view-input')?.value || '').trim() !== q) return;
  slot.innerHTML = html ?? webSectionHtml(q);
}

async function searchWeb(query) {
  const q = query.trim();
  clearTimeout(webTimer);
  if (normalizeText(q).length < WEB_MIN_CHARS) return;
  web = { query: q, loading: true, results: [] };
  paintWeb(q);
  let results = [];
  try { results = await searchWebRecipes(q); } catch { results = []; }
  // Si mientras tanto se buscó otra cosa, esta respuesta ya no sirve.
  if (web.query !== q) return;
  web = { query: q, loading: false, results };
  paintWeb(q);
}

// Desde fuera de Buscar (chips de Inicio, Recetario sin resultados): la
// pestaña Buscar con eso escrito y sus resultados.
export async function openSearchResults(query) {
  const q = String(query || '').trim();
  if (!q) return;
  if (!recipes.length) {
    await ingredientsReady;
    recipes = await getSearchRecipes();
    facets = new Map(recipes.map((r) => [r, facetsOf(r)]));
  }
  // Primero a la pestaña Buscar (con lo buscado en su campo), y encima, la
  // página de resultados: «atrás» vuelve a Buscar, no a donde se pidió.
  if (state.currentView !== 'buscar') switchTab('buscar');
  const input = el('search-view-input');
  if (input) input.value = q;
  updateActive();
  window.scrollTo({ top: 0, behavior: 'instant' });
  await renderSuggestions(q);
  searchWeb(q);
}

// Toques en recetas, ingredientes y búsqueda web (pestaña y página)
function handleResultClick(e) {
  const action = e.target.closest('[data-action]');
  if (action?.dataset.action === 'search-web') { searchWeb(action.dataset.query || ''); return true; }
  const wcard = e.target.closest('[data-web-index]');
  if (wcard) { const r = web.results[Number(wcard.dataset.webIndex)]; if (r) openRecipeDetailObject(r); return true; }
  const chip = e.target.closest('[data-ingredient-id]');
  if (chip) { openIngredientView(chip.dataset.ingredientText, chip.dataset.ingredientId); return true; }
  const fcard = e.target.closest('[data-foodie-id]');
  if (fcard) { openFoodieRecipe(fcard.dataset.foodieId); return true; }
  const card = e.target.closest('[data-recipe-id]');
  if (card) { openRecipeDetail(card.dataset.recipeId); return true; }
  return false;
}

export function initSearchView() {
  window.addEventListener('foodie-profile', () => refreshSearchView());
  const view = el('view-buscar');
  if (!view) return;
  const tabBtn = document.querySelector('#tab-bar [data-root-tab="buscar"]');
  tabBtn?.addEventListener('click', () => setTimeout(refreshSearchView, 0));
  const input = el('search-view-input');
  // Cancelar: borra lo escrito, cierra el teclado y vuelve a las categorías
  view.querySelector('[data-action="search-cancel"]')?.addEventListener('click', () => {
    if (input) { input.value = ''; input.blur(); }
    updateActive();
    refresh();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  // Buscar en el teclado: página de resultados
  el('search-view-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = (input?.value || '').trim();
    if (!q) return;
    input?.blur();
    searchWeb(q);
  });
  input?.addEventListener('focus', updateActive);
  input?.addEventListener('blur', () => setTimeout(updateActive, 0));
  input?.addEventListener('input', () => {
    updateActive();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(refresh, 60);
  });
  el('search-view-body')?.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-category]');
    if (tile) { openCategoryPage(tile.dataset.category); return; }
    const sug = e.target.closest('[data-suggest]');
    if (sug) {
      input?.blur();
      const { suggest, value } = sug.dataset;
      if (suggest === 'category') openCategoryPage(value);
      else if (suggest === 'recipe') openAnyRecipe(value);
      return;
    }
    handleResultClick(e);
  });
  el('search-page-body')?.addEventListener('click', handleResultClick);
}
