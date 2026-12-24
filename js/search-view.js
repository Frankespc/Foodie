import { state } from './state.js?v=178';
import { t } from './i18n.js?v=178';
import { escapeHtml, normalizeText } from './utils.js?v=178';
import { iconHtml } from './icons.js?v=178';
import { getAllRecipes } from './db.js?v=178';
import { getMissingIngredients } from './pantry.js?v=178';
import { ingredientsReady, idsOf, getIngredient, suggestIngredients } from './ingredients.js?v=178';
import { ingredientLines } from './organizer.js?v=178';
import { searchRecipes } from './search.js?v=178';
import { buildUnifiedRecipeRowHtml, executeRecipeSearch } from './recipes.js?v=178';
import { switchTab } from './navigation.js?v=178';
import { openRecipeDetail } from './recipe-detail.js?v=178';
import { openIngredientView } from './ingredient-view.js?v=178';

// =========================================================
// BUSCAR: pestaña propia (también se abre desde el buscador de Inicio).
// Sin teclado al abrir: se ven las categorías (data/categorias.json) y se
// decide entre explorarlas o tocar el campo y escribir. Las categorías se
// llenan hoy con tus recetas; están pensadas para el futuro recetario de
// Foodie (campos cocina y momento), que entrará por getSearchRecipes().
// =========================================================

const CATEGORIES_URL = new URL('../data/categorias.json?v=178', import.meta.url);
let groupsPromise = null;
let recipes = [];
let facets = new Map();
let currentCategory = null;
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

// Recetas en las que se busca. Hoy, las tuyas; mañana, también las del
// recetario de Foodie.
async function getSearchRecipes() {
  return getAllRecipes();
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
function facetsOf(rec) {
  const family = new Set();
  const cats = new Set();
  let recognized = 0;
  for (const line of ingredientLines(rec.ingredientes || [])) {
    const { family: fam } = idsOf(line);
    if (fam.size) recognized++;
    fam.forEach((id) => {
      family.add(id);
      const cat = getIngredient(id)?.cat;
      if (cat) cats.add(cat);
    });
  }
  const times = [rec.prepTime, rec.cookTime, rec.restTime].map(minutesOf);
  return {
    family,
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
    .map((rec) => ({ rec, missing: getMissingIngredients(rec.ingredientes || []).length }))
    .sort((a, b) => a.missing - b.missing || (b.rec.id || 0) - (a.rec.id || 0))
    .map((x) => x.rec);
}

// ----- Pintar -----
async function renderCategories() {
  const body = el('search-view-body');
  const groups = await loadGroups();
  const html = groups.map((g) => {
    const tiles = g.categorias
      .map((c) => ({ c, n: recipes.filter((r) => matches(r, c.regla || {})).length }))
      .filter((x) => x.n > 0)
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

async function renderCategory(id) {
  const groups = await loadGroups();
  const cat = groups.flatMap((g) => g.categorias).find((c) => c.id === id);
  if (!cat) return renderCategories();
  currentCategory = id;
  const list = sortForCategory(recipes.filter((r) => matches(r, cat.regla || {})));
  el('search-view-body').innerHTML = `
    <button type="button" class="search-back" data-action="search-back"><span aria-hidden="true">‹</span> ${escapeHtml(t('search_back'))}</button>
    <div class="search-category-head" style="--tile:${escapeHtml(cat.color || '#ff6b00')}">
      <span class="search-category-icon" aria-hidden="true">${iconHtml(cat.emoji || '🍽️')}</span>
      <div>
        <h2 class="search-category-title">${escapeHtml(label(cat))}</h2>
        <p class="search-category-count">${escapeHtml(t('search_count', list.length))}</p>
      </div>
    </div>
    <div class="catalog-group-items">${list.map((r) => buildUnifiedRecipeRowHtml(r)).join('')}</div>`;
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function renderResults(query) {
  const body = el('search-view-body');
  const found = searchRecipes(recipes, query).results.slice(0, 30);
  const ings = suggestIngredients(query, state.currentLang === 'en' ? 'en' : 'es', 8);
  const recipesHtml = found.length
    ? `<section class="search-group"><h2 class="search-group-title">${escapeHtml(t('search_your_recipes'))}</h2><div class="catalog-group-items">${found.map((r) => buildUnifiedRecipeRowHtml(r)).join('')}</div></section>`
    : '';
  const ingsHtml = ings.length
    ? `<section class="search-group"><h2 class="search-group-title">${escapeHtml(t('search_ingredients'))}</h2><div class="search-chips">${ings.map((x) => `
        <button type="button" class="search-chip" data-ingredient-id="${escapeHtml(x.id)}" data-ingredient-text="${escapeHtml(x.name)}">
          <span class="search-chip-icon" aria-hidden="true">${iconHtml(x.emoji)}</span>${escapeHtml(x.name)}
        </button>`).join('')}</div></section>`
    : '';
  const webHtml = `
    <button type="button" class="search-web" data-action="search-web">
      <span class="search-web-icon" aria-hidden="true">🌐</span>
      <span>${escapeHtml(t('search_web', query))}</span>
    </button>`;
  body.innerHTML = (recipesHtml || ingsHtml ? '' : `<p class="search-empty">${escapeHtml(t('search_no_results'))}</p>`) + recipesHtml + ingsHtml + webHtml;
}

function refresh() {
  const q = (el('search-view-input')?.value || '').trim();
  if (q) {
    currentCategory = null;
    renderResults(q);
  } else if (currentCategory) {
    renderCategory(currentCategory);
  } else {
    renderCategories();
  }
}

// ----- Pestaña Buscar -----
// Al entrar se vuelven a leer las recetas (pueden haber cambiado) y se
// conserva lo que estabas viendo: la búsqueda o la categoría.
export async function refreshSearchView() {
  if (!el('search-view-body')) return;
  await ingredientsReady;
  recipes = await getSearchRecipes();
  facets = new Map(recipes.map((r) => [r, facetsOf(r)]));
  refresh();
}

// Desde el buscador de Inicio: la pestaña Buscar, en las categorías.
export function openSearchView() {
  const input = el('search-view-input');
  if (input) input.value = '';
  currentCategory = null;
  updateActive();
  switchTab('buscar');
  refreshSearchView();
}

function updateActive() {
  const input = el('search-view-input');
  const active = document.activeElement === input || Boolean(input?.value);
  el('view-buscar')?.classList.toggle('search-active', active);
}

// Búsqueda en internet: la de siempre, en el Recetario.
function searchWeb(query) {
  const recInput = document.getElementById('rec-search');
  if (recInput) recInput.value = query;
  switchTab('cocinar');
  executeRecipeSearch();
}

export function initSearchView() {
  const view = el('view-buscar');
  if (!view) return;
  el('home-search-open')?.addEventListener('click', openSearchView);
  document.querySelector('#tab-bar [data-root-tab="buscar"]')?.addEventListener('click', () => setTimeout(refreshSearchView, 0));
  const input = el('search-view-input');
  // Cancelar: borra lo escrito, cierra el teclado y vuelve a las categorías
  view.querySelector('[data-action="search-cancel"]')?.addEventListener('click', () => {
    if (input) { input.value = ''; input.blur(); }
    currentCategory = null;
    updateActive();
    refresh();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  el('search-view-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    input?.blur(); // el teclado se cierra y se ven los resultados
  });
  input?.addEventListener('focus', updateActive);
  input?.addEventListener('blur', () => setTimeout(updateActive, 0));
  input?.addEventListener('input', () => {
    updateActive();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(refresh, 120);
  });
  el('search-view-body')?.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-category]');
    if (tile) { renderCategory(tile.dataset.category); return; }
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'search-back') { currentCategory = null; renderCategories(); window.scrollTo({ top: 0, behavior: 'instant' }); return; }
    if (action === 'search-web') { searchWeb((input?.value || '').trim()); return; }
    const chip = e.target.closest('[data-ingredient-id]');
    if (chip) { openIngredientView(chip.dataset.ingredientText, chip.dataset.ingredientId); return; }
    const card = e.target.closest('[data-recipe-id]');
    if (card) openRecipeDetail(card.dataset.recipeId);
  });
}
