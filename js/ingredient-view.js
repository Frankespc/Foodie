// Vista propia de un ingrediente (se abre tocándolo en Groceries): qué es,
// cómo se llama en cada país y en inglés, sus variantes, tus recetas que lo
// usan (primero las que puedes cocinar ya) y añadirlo a Groceries o quitarlo.
// Todo sale del diccionario y de tus recetas: sin internet.
import { state } from './state.js?v=151';
import { t } from './i18n.js?v=151';
import { escapeHtml, normalizeText } from './utils.js?v=151';
import { getAllRecipes } from './db.js?v=151';
import { switchTab } from './navigation.js?v=151';
import { getIngredient, getCategories, variantsOf, idsOf, classifyIngredientText } from './ingredients.js?v=151';
import { iconHtml } from './icons.js?v=151';
import { getMissingIngredients, addFromGrocerySearch, removePantry } from './pantry.js?v=151';
import { findSameItem } from './search.js?v=151';
import { getMeasure } from './measures.js?v=151';
import { ingredientLines } from './organizer.js?v=151';
import { buildUnifiedRecipeRowHtml, quickFilter, refreshAll } from './recipes.js?v=151';
import { openRecipeDetail } from './recipe-detail.js?v=151';

// Lo que enseña la vista ahora: el ingrediente del diccionario (si lo hay) y
// el texto con que se abrió («Cacahuate» en Groceries).
let current = { id: null, text: '' };

// Qué es cada ingrediente (data/definiciones.json). Va aparte del diccionario
// para que la app no tarde más en abrir: se descarga la primera vez que se
// abre un ingrediente y el service worker lo guarda para usarlo sin internet.
// Si falla la descarga, se vuelve a intentar la próxima vez.
const DEFINITIONS_URL = new URL('../data/definiciones.json?v=151', import.meta.url);
let definitionsPromise = null;

function loadDefinitions() {
  if (!definitionsPromise) {
    definitionsPromise = fetch(DEFINITIONS_URL)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data) => data.definiciones || {})
      .catch(() => {
        definitionsPromise = null;
        return {};
      });
  }
  return definitionsPromise;
}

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

// part: «others» (otros nombres en el idioma de la app) o «english» (en el otro idioma).
function namesHtml(ing, shown, part) {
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
  if (rows.length && part === 'others') {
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
  if (otherNames.length && part === 'english') {
    html += `
      <div class="settings-group-title">${escapeHtml(t(other === 'en' ? 'ingview_in_english' : 'ingview_in_spanish'))}</div>
      <div class="settings-group">
        <div class="settings-row ingview-row ingview-plain"><span class="ingview-name">${escapeHtml(otherNames.map(capitalize).join(' · '))}</span></div>
      </div>`;
  }
  return html;
}

// ----- Conservación, sustitutos y equivalencias -----
// Lugar fresco y oscuro: la cesta donde se guardan papas y cebollas.
const PLACE_ICON = { nevera: '🧊', congelador: '❄️', despensa: '🫙', encimera: '🏠', fresco: '🧺' };

// «1-2d» → «1–2 días»; «1s» → «1 semana»; «nunca» → «No caduca».
function durationText(code) {
  if (code === 'nunca') return t('keep_never');
  const m = String(code).match(/^(\d+)(?:-(\d+))?([dsma])$/);
  if (!m) return code;
  const [, a, b, unit] = m;
  const many = Number(b || a) !== 1;
  return `${b ? `${a}–${b}` : a} ${t(`keep_unit_${unit}`, many)}`;
}

function keepRow(icon, text) {
  return `<div class="settings-row ingview-row"><span class="ingview-emoji" aria-hidden="true">${iconHtml(icon)}</span><span class="ingview-name">${escapeHtml(text)}</span></div>`;
}

function keepHtml(ing) {
  const k = ing.conservar;
  if (!k) return '';
  const lang = langNow();
  // «Nevera · 6 meses, una vez abierto»: «cuando» dice en qué condiciones vale.
  const when = k.cuando?.[lang] ? `, ${k.cuando[lang]}` : '';
  const rows = [keepRow(PLACE_ICON[k.lugar], `${t(`keep_place_${k.lugar}`)} · ${durationText(k.dura)}${when}`)];
  if (k.abierto) rows.push(keepRow(PLACE_ICON[k.abierto.lugar], t('keep_opened', t(`keep_place_${k.abierto.lugar}`).toLocaleLowerCase(), durationText(k.abierto.dura))));
  if (k.congelar) rows.push(keepRow(PLACE_ICON.congelador, `${t('keep_place_congelador')} · ${durationText(k.congelar)}`));
  else if (k.congelar === false) rows.push(keepRow(PLACE_ICON.congelador, t('keep_no_freeze')));
  if (k.nota) rows.push(`<div class="settings-row ingview-row ingview-note">${escapeHtml(k.nota[lang])}</div>`);
  return `<div class="settings-group-title">${escapeHtml(t('ingview_keep'))}</div><div class="settings-group">${rows.join('')}</div>`;
}

function substitutesHtml(ing) {
  const list = ing.sustitutos || [];
  if (!list.length) return '';
  const lang = langNow();
  const rows = list.map((s) => {
    const ref = s.id ? getIngredient(s.id) : null;
    const icon = ref ? (ref.emoji || getIngredient(ref.de)?.emoji || '🔁') : '🔁';
    const inner = `<span class="ingview-emoji" aria-hidden="true">${iconHtml(icon)}</span><span class="ingview-name">${escapeHtml(s[lang])}</span>`;
    return ref
      ? `<button type="button" class="settings-row settings-row-button ingview-row" data-ingredient-id="${escapeHtml(ref.id)}">${inner}<svg class="settings-chevron" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 6 15 12 9 18"/></svg></button>`
      : `<div class="settings-row ingview-row">${inner}</div>`;
  });
  return `<div class="settings-group-title">${escapeHtml(t('ingview_substitutes'))}</div><div class="settings-group">${rows.join('')}</div>`;
}

// «1 taza ≈ 120 g», «1 taza (compacta) ≈ 213 g», «1 cebolla (mediana) ≈ 150 g»,
// «1 limón ≈ 45 ml de jugo».
function equivalencesHtml(ing) {
  const list = ing.equivalencias || [];
  if (!list.length) return '';
  const lang = langNow();
  const rows = list.map((e) => {
    const what = e.medida === 'u' ? ing[lang].toLocaleLowerCase() : (getMeasure(e.medida)?.[lang] || e.medida);
    const note = e.nota?.[lang] || '';
    const after = /^(de|of) /.test(note);
    const left = `1 ${what}${note && !after ? ` (${note})` : ''}`;
    const right = `≈ ${e.g ? `${e.g} g` : `${e.ml} ml`}${note && after ? ` ${note}` : ''}`;
    return `<div class="settings-row ingview-row ingview-plain"><span class="ingview-name">${escapeHtml(left)}</span><span class="ingview-value">${escapeHtml(right)}</span></div>`;
  });
  return `<div class="settings-group-title">${escapeHtml(t('ingview_equivalences'))}</div><div class="settings-group">${rows.join('')}</div>`;
}

// part: «parent» (de qué es un tipo) o «variants» (sus variantes).
function familyHtml(ing, part) {
  const lang = langNow();
  const parent = ing.de ? getIngredient(ing.de) : null;
  const variants = variantsOf(ing.id);
  const row = (x) => `
    <button type="button" class="settings-row settings-row-button ingview-row" data-ingredient-id="${escapeHtml(x.id)}">
      <span class="ingview-emoji" aria-hidden="true">${iconHtml(x.emoji || getIngredient(x.de)?.emoji || '🛒')}</span>
      <span class="ingview-name">${escapeHtml(capitalize(x[lang]))}</span>
      <svg class="settings-chevron" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 6 15 12 9 18"/></svg>
    </button>`;
  let html = '';
  if (parent && part === 'parent') {
    html += `<div class="settings-group-title">${escapeHtml(t('ingview_kind_of'))}</div><div class="settings-group">${row(parent)}</div>`;
  }
  if (variants.length && part === 'variants') {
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
      <div class="ingview-hero-emoji" aria-hidden="true">${iconHtml(emoji)}</div>
      <div class="ingview-hero-text">
        <h1>${escapeHtml(name)}</h1>
        <div class="ingview-hero-sub">${escapeHtml([mainName, cat?.[lang] || cat?.es || t('ingview_not_in_dictionary')].filter(Boolean).join(' · '))}</div>
      </div>
    </div>`;

  const index = pantryIndexOf(ing, current.text);
  const pantryBtn = index !== -1
    ? `<button type="button" class="ingview-pantry-btn have" data-action="ingview-remove">${escapeHtml(t('ingview_in_pantry'))}<span>${escapeHtml(t('ingview_remove'))}</span></button>`
    : `<button type="button" class="ingview-pantry-btn" data-action="ingview-add">${escapeHtml(t('ingview_add'))}</button>`;

  const [list, definitions] = await Promise.all([
    recipesWith(ing, current.text),
    ing ? loadDefinitions() : {}
  ]);
  const definition = ing ? definitions[ing.id]?.[lang] : '';
  const recipesHtml = list.length
    ? `<div class="catalog-group-items">${list.map(({ rec }) => buildUnifiedRecipeRowHtml(rec)).join('')}</div>`
    : `<div class="white-card empty-state-card">
        <p class="muted-text">${escapeHtml(t('ingview_no_recipes', name))}</p>
      </div>`;

  view.querySelector('#ingredient-body').innerHTML = `
    ${pantryBtn}
    ${definition ? `<p class="ingview-definition">${escapeHtml(definition)}</p>` : ''}
    ${ing ? keepHtml(ing) + familyHtml(ing, 'parent') + namesHtml(ing, name, 'others') : ''}
    ${ing ? substitutesHtml(ing) + equivalencesHtml(ing) + namesHtml(ing, name, 'english') + familyHtml(ing, 'variants') : ''}
    <div class="settings-group-title">${escapeHtml(t('ingview_your_recipes'))}</div>
    ${recipesHtml}
    <button type="button" class="ingview-search-btn" data-action="ingview-search">${escapeHtml(t('ingview_search', name))}</button>`;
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
