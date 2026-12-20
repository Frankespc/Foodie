// Vista propia de un ingrediente (se abre tocándolo en Groceries): cómo se
// llama en cada país y en inglés, sus variantes, tus recetas que lo usan
// (primero las que puedes cocinar ya) y añadirlo a Groceries o quitarlo.
// Todo sale del diccionario y de tus recetas: sin internet.
import { state } from './state.js?v=110';
import { t } from './i18n.js?v=110';
import { escapeHtml, normalizeText } from './utils.js?v=110';
import { getAllRecipes } from './db.js?v=110';
import { switchTab } from './navigation.js?v=110';
import { getIngredient, getCategories, variantsOf, idsOf, classifyIngredientText } from './ingredients.js?v=110';
import { getMissingIngredients, addFromGrocerySearch, removePantry } from './pantry.js?v=110';
import { findSameItem } from './search.js?v=110';
import { ingredientLines } from './organizer.js?v=110';
import { buildUnifiedRecipeRowHtml, quickFilter, refreshAll } from './recipes.js?v=110';
import { openRecipeDetail } from './recipe-detail.js?v=110';

// Lo que enseña la vista ahora: el ingrediente del diccionario (si lo hay) y
// el texto con que se abrió («Cacahuate» en Groceries).
let current = { id: null, text: '' };

// «MX» → 🇲🇽 (dos letras regionales).
const flagOf = (code) => String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
const capitalize = (s) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

function langNow() {
  return state.currentLang === 'en' ? 'en' : 'es';
}

// Cómo se ve: el nombre con que lo tienes en Groceries, o el del diccionario.
function displayName(ing, text) {
  return capitalize(text || (ing ? ing[langNow()] : ''));
}

// Tus recetas con este ingrediente o una de sus variantes (la del frijol
// también sale con «frijoles negros»). Sin diccionario, por el texto.
async function recipesWith(ing, text) {
  const recipes = await getAllRecipes();
  const needle = normalizeText(text);
  const uses = (line) => (ing ? idsOf(line).family.has(ing.id) : normalizeText(line).includes(needle));
  return recipes
    .filter((rec) => ingredientLines(rec.ingredientes || []).some(uses))
    .map((rec) => ({ rec, missing: getMissingIngredients(rec.ingredientes || []).length }))
    .sort((a, b) => a.missing - b.missing || String(a.rec.nombre).localeCompare(String(b.rec.nombre)));
}

function pantryIndexOf(ing, text) {
  const byText = text ? findSameItem(state.pantry, text) : -1;
  if (byText !== -1) return byText;
  if (!ing) return -1;
  return state.pantry.findIndex((item) => idsOf(item).own.has(ing.id));
}

function namesHtml(ing, shown) {
  const lang = langNow();
  const other = lang === 'es' ? 'en' : 'es';
  const rows = [];
  const main = ing[lang];
  // Nombres en el idioma de la app, con las banderas de dónde se usan.
  for (const [name, tags] of Object.entries(ing[`${lang}_alt`] || {})) {
    if (normalizeText(name) === normalizeText(main) || normalizeText(name) === normalizeText(shown)) continue;
    rows.push({ name, flags: (tags || []).map(flagOf).join(' ') });
  }
  const otherNames = [ing[other], ...Object.keys(ing[`${other}_alt`] || {})]
    .filter((n, i, all) => n && all.findIndex((x) => normalizeText(x) === normalizeText(n)) === i);
  let html = '';
  if (rows.length) {
    html += `
      <div class="settings-group-title">${escapeHtml(t('ingview_other_names'))}</div>
      <div class="settings-group">
        ${rows.map((r) => `
          <div class="settings-row ingview-row ingview-plain">
            <span class="ingview-name">${escapeHtml(capitalize(r.name))}</span>
            ${r.flags ? `<span class="ingview-flags">${r.flags}</span>` : ''}
          </div>`).join('')}
      </div>`;
  }
  if (otherNames.length) {
    html += `
      <div class="settings-group-title">${escapeHtml(t(other === 'en' ? 'ingview_in_english' : 'ingview_in_spanish'))}</div>
      <div class="settings-group">
        <div class="settings-row ingview-row ingview-plain"><span class="ingview-name">${escapeHtml(otherNames.map(capitalize).join(' · '))}</span></div>
      </div>`;
  }
  return html;
}

function familyHtml(ing) {
  const lang = langNow();
  const parent = ing.de ? getIngredient(ing.de) : null;
  const variants = variantsOf(ing.id);
  const row = (x) => `
    <button type="button" class="settings-row settings-row-button ingview-row" data-ingredient-id="${escapeHtml(x.id)}">
      <span class="ingview-emoji" aria-hidden="true">${x.emoji || getIngredient(x.de)?.emoji || '🛒'}</span>
      <span class="ingview-name">${escapeHtml(capitalize(x[lang]))}</span>
      <svg class="settings-chevron" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 6 15 12 9 18"/></svg>
    </button>`;
  let html = '';
  if (parent) {
    html += `<div class="settings-group-title">${escapeHtml(t('ingview_kind_of'))}</div><div class="settings-group">${row(parent)}</div>`;
  }
  if (variants.length) {
    html += `<div class="settings-group-title">${escapeHtml(t('ingview_variants'))}</div><div class="settings-group">${variants.map(row).join('')}</div>`;
  }
  return html;
}

export async function renderIngredientView() {
  const view = document.getElementById('view-ingrediente');
  if (!view) return;
  const ing = current.id ? getIngredient(current.id) : null;
  const name = displayName(ing, current.text);
  const lang = langNow();
  const cat = ing ? getCategories().find((c) => c.id === ing.cat) : null;
  const emoji = ing ? (ing.emoji || getIngredient(ing.de)?.emoji || cat?.emoji || '🛒') : (classifyIngredientText(current.text)?.emoji || '🛒');
  // Si en Groceries lo llamas distinto («Cacahuate»), debajo va el nombre principal.
  const mainName = ing && normalizeText(ing[lang]) !== normalizeText(name) ? capitalize(ing[lang]) : '';

  view.querySelector('.nav-bar-title').textContent = name;
  view.querySelector('.large-title').innerHTML = `
    <div class="ingview-hero">
      <div class="ingview-hero-emoji" aria-hidden="true">${emoji}</div>
      <div class="ingview-hero-text">
        <h1>${escapeHtml(name)}</h1>
        <div class="ingview-hero-sub">${escapeHtml([mainName, cat?.[lang] || cat?.es || t('ingview_not_in_dictionary')].filter(Boolean).join(' · '))}</div>
      </div>
    </div>`;

  const index = pantryIndexOf(ing, current.text);
  const pantryBtn = index !== -1
    ? `<button type="button" class="ingview-pantry-btn have" data-action="ingview-remove">${escapeHtml(t('ingview_in_pantry'))}<span>${escapeHtml(t('ingview_remove'))}</span></button>`
    : `<button type="button" class="ingview-pantry-btn" data-action="ingview-add">${escapeHtml(t('ingview_add'))}</button>`;

  const list = await recipesWith(ing, current.text);
  const recipesHtml = list.length
    ? `<div class="catalog-group-items">${list.map(({ rec }) => buildUnifiedRecipeRowHtml(rec)).join('')}</div>`
    : `<div class="white-card empty-state-card">
        <p class="muted-text">${escapeHtml(t('ingview_no_recipes', name))}</p>
      </div>`;

  view.querySelector('#ingredient-body').innerHTML = `
    ${pantryBtn}
    <div class="settings-group-title">${escapeHtml(t('ingview_your_recipes'))}</div>
    ${recipesHtml}
    <button type="button" class="ingview-search-btn" data-action="ingview-search">${escapeHtml(t('ingview_search', name))}</button>
    ${ing ? namesHtml(ing, name) + familyHtml(ing) : ''}`;
}

// Desde Groceries: el texto tal como está en la lista.
export async function openIngredientView(text, id = null) {
  current = { id: id || classifyIngredientText(text)?.id || null, text };
  await renderIngredientView();
  if (state.currentView === 'ingrediente') window.scrollTo(0, 0);
  else switchTab('ingrediente');
}

export function initIngredientView() {
  const view = document.getElementById('view-ingrediente');
  view?.addEventListener('click', async (e) => {
    const family = e.target.closest('[data-ingredient-id]');
    if (family) {
      // Otra entrada del diccionario: se cambia aquí mismo.
      const ing = getIngredient(family.dataset.ingredientId);
      current = { id: ing.id, text: '' };
      await renderIngredientView();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const recipeCard = e.target.closest('[data-recipe-id]');
    if (recipeCard) {
      openRecipeDetail(recipeCard.dataset.recipeId);
      return;
    }
    const ing = current.id ? getIngredient(current.id) : null;
    const name = displayName(ing, current.text);
    if (e.target.closest('[data-action="ingview-add"]')) {
      await addFromGrocerySearch(refreshAll, name);
      current.text = name;
      await renderIngredientView();
      return;
    }
    if (e.target.closest('[data-action="ingview-remove"]')) {
      const index = pantryIndexOf(ing, current.text);
      if (index !== -1) await removePantry(index, async () => { await refreshAll(); await renderIngredientView(); });
      return;
    }
    if (e.target.closest('[data-action="ingview-search"]')) {
      quickFilter(ing ? ing[langNow()] : name, true);
    }
  });
}
