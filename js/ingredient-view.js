// Vista propia de un ingrediente (se abre tocándolo en Groceries): qué es,
// cómo se llama en cada país y en inglés, sus variantes, tus recetas que lo
// usan (primero las que puedes cocinar ya) y añadirlo a Groceries o quitarlo.
// Todo sale del diccionario y de tus recetas: sin internet.
import { state } from './state.js?v=168';
import { t } from './i18n.js?v=168';
import { escapeHtml, normalizeText } from './utils.js?v=168';
import { getAllRecipes } from './db.js?v=168';
import { switchTab, setZoomOrigin } from './navigation.js?v=168';
import { getIngredient, getCategories, variantsOf, idsOf, classifyIngredientText } from './ingredients.js?v=168';
import { iconHtml } from './icons.js?v=168';
import { getMissingIngredients, addFromGrocerySearch } from './pantry.js?v=168';
import { findSameItem } from './search.js?v=168';
import { getMeasure } from './measures.js?v=168';
import { ingredientLines } from './organizer.js?v=168';
import { buildUnifiedRecipeRowHtml, quickFilter, refreshAll } from './recipes.js?v=168';
import { openRecipeDetail } from './recipe-detail.js?v=168';

// Lo que enseña la vista ahora: el ingrediente del diccionario (si lo hay) y
// el texto con que se abrió («Cacahuate» en Groceries).
let current = { id: null, text: '' };

// Qué es cada ingrediente (data/definiciones.json). Va aparte del diccionario
// para que la app no tarde más en abrir: se descarga la primera vez que se
// abre un ingrediente y el service worker lo guarda para usarlo sin internet.
// Si falla la descarga, se vuelve a intentar la próxima vez.
const DEFINITIONS_URL = new URL('../data/definiciones.json?v=168', import.meta.url);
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

// ----- La ficha: cada sección es una tarjeta con su título dentro -----
const CHEVRON = '<svg class="ingfact-chevron" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 6 15 12 9 18"/></svg>';

// key: el texto del título en i18n; debajo va su subtítulo (key + «_sub»).
function factCard(key, inner) {
  return `<section class="ingfact"><h3 class="ingfact-title">${escapeHtml(t(key))}</h3><p class="ingfact-subtitle">${escapeHtml(t(`${key}_sub`))}</p>${inner}</section>`;
}

// Un bloque con título grande que agrupa secciones; sin secciones, no sale.
function factBlock(key, sections) {
  return sections.trim() ? `<div class="ingblock"><h2 class="ingblock-title">${escapeHtml(t(key))}</h2>${sections}</div>` : '';
}

// Otro ingrediente del diccionario, como etiqueta que se puede tocar.
function ingredientChip(x) {
  return `<button type="button" class="ingfact-chip ingfact-chip-link" data-ingredient-id="${escapeHtml(x.id)}"><span class="ingfact-chip-icon" aria-hidden="true">${iconHtml(x.emoji || getIngredient(x.de)?.emoji || '🛒')}</span>${escapeHtml(capitalize(x[langNow()]))}${CHEVRON}</button>`;
}

const chip = (text, flags = '') => `<span class="ingfact-chip">${escapeHtml(capitalize(text))}${flags ? `<span class="ingfact-flags">${flags}</span>` : ''}</span>`;

// Otros nombres en el idioma de la app (con las banderas de dónde se usan) y,
// debajo, cómo se llama en el otro idioma.
function namesHtml(ing, shown) {
  const lang = langNow();
  const other = lang === 'es' ? 'en' : 'es';
  const main = ing[lang];
  const rows = [];
  for (const [name, tags] of Object.entries(ing[`${lang}_alt`] || {})) {
    if (normalizeText(name) === normalizeText(main) || normalizeText(name) === normalizeText(shown)) continue;
    rows.push(chip(name, (tags || []).map(flagOf).join(' ')));
  }
  const otherNames = [ing[other], ...Object.keys(ing[`${other}_alt`] || {})]
    .filter((n, i, all) => n && all.findIndex((x) => normalizeText(x) === normalizeText(n)) === i)
    .map((n) => chip(n));
  const otherTitle = other === 'en' ? 'ingview_in_english' : 'ingview_in_spanish';
  if (!rows.length) return otherNames.length ? factCard(otherTitle, `<div class="ingfact-chips">${otherNames.join('')}</div>`) : '';
  return factCard('ingview_other_names', `
    <div class="ingfact-chips">${rows.join('')}</div>
    ${otherNames.length ? `<div class="ingfact-sub">${escapeHtml(t(otherTitle))}</div><div class="ingfact-chips">${otherNames.join('')}</div>` : ''}`);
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

// Un recuadro: dónde, cuánto dura y, si hace falta, en qué condiciones.
function keepTile(icon, place, time, when = '') {
  return `<div class="ingfact-tile">
    <span class="ingfact-tile-icon" aria-hidden="true">${iconHtml(icon)}</span>
    <span class="ingfact-tile-label">${escapeHtml(place)}</span>
    <span class="ingfact-tile-value">${escapeHtml(time)}</span>
    ${when ? `<span class="ingfact-tile-when">${escapeHtml(capitalize(when))}</span>` : ''}
  </div>`;
}

function keepHtml(ing) {
  const k = ing.conservar;
  if (!k) return '';
  const lang = langNow();
  const tiles = [keepTile(PLACE_ICON[k.lugar], t(`keep_place_${k.lugar}`), durationText(k.dura), k.cuando?.[lang] || '')];
  if (k.abierto) tiles.push(keepTile(PLACE_ICON[k.abierto.lugar], t(`keep_place_${k.abierto.lugar}`), durationText(k.abierto.dura), t('keep_once_opened')));
  if (k.congelar) tiles.push(keepTile(PLACE_ICON.congelador, t('keep_place_congelador'), durationText(k.congelar)));
  else if (k.congelar === false) tiles.push(keepTile(PLACE_ICON.congelador, t('keep_place_congelador'), t('keep_no_freeze')));
  const note = k.nota ? `<p class="ingfact-note">${escapeHtml(k.nota[lang])}</p>` : '';
  // Con tres sitios van en tres columnas, para que el último no quede solo.
  return factCard('ingview_keep', `<div class="ingfact-tiles${tiles.length === 3 ? ' ingfact-tiles-3' : ''}">${tiles.join('')}</div>${note}`);
}

function substitutesHtml(ing) {
  const list = ing.sustitutos || [];
  if (!list.length) return '';
  const lang = langNow();
  const rows = list.map((s) => {
    const ref = s.id ? getIngredient(s.id) : null;
    const icon = ref ? (ref.emoji || getIngredient(ref.de)?.emoji || '🔁') : '🔁';
    const inner = `<span class="ingfact-row-icon" aria-hidden="true">${iconHtml(icon)}</span><span class="ingfact-row-text">${escapeHtml(s[lang])}</span>`;
    return ref
      ? `<button type="button" class="ingfact-row" data-ingredient-id="${escapeHtml(ref.id)}">${inner}${CHEVRON}</button>`
      : `<div class="ingfact-row">${inner}</div>`;
  });
  return factCard('ingview_substitutes', `<div class="ingfact-list">${rows.join('')}</div>`);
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
    return `<div class="ingfact-row"><span class="ingfact-row-text">${escapeHtml(left)}</span><span class="ingfact-row-value">${escapeHtml(right)}</span></div>`;
  });
  return factCard('ingview_equivalences', `<div class="ingfact-list">${rows.join('')}</div>`);
}

// part: «parent» (de qué es un tipo) o «variants» (sus variantes).
function familyHtml(ing, part) {
  if (part === 'parent') {
    const parent = ing.de ? getIngredient(ing.de) : null;
    return parent ? factCard('ingview_kind_of', `<div class="ingfact-chips">${ingredientChip(parent)}</div>`) : '';
  }
  const variants = variantsOf(ing.id);
  return variants.length ? factCard('ingview_variants', `<div class="ingfact-chips">${variants.map(ingredientChip).join('')}</div>`) : '';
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
  // Si ya está en Groceries no hace falta decirlo (se abrió desde ahí). Al
  // saltar a una variante o un sustituto que no está, se puede añadir; justo
  // después, una línea confirma que se añadió.
  const pantryBtn = index === -1
    ? `<button type="button" class="ingview-pantry-btn" data-action="ingview-add">${escapeHtml(t('ingview_add'))}</button>`
    : current.added ? `<p class="ingview-pantry-added">${escapeHtml(t('ingview_added'))}</p>` : '';

  const [list, definitions] = await Promise.all([
    recipesWith(ing, current.text),
    ing ? loadDefinitions() : {}
  ]);
  const definition = ing ? definitions[ing.id]?.[lang] : '';
  const recipesHtml = list.length
    ? `<div class="catalog-group-items">${list.map(({ rec }) => buildUnifiedRecipeRowHtml(rec)).join('')}</div>`
    : `<p class="ingfact-empty">${escapeHtml(t('ingview_no_recipes', name))}</p>`;

  view.querySelector('#ingredient-body').innerHTML = `
    ${pantryBtn}
    ${factBlock('ingview_block_know', (definition ? factCard('ingview_what_is', `<p class="ingview-definition">${escapeHtml(definition)}</p>`) : '')
      + (ing ? familyHtml(ing, 'parent') + namesHtml(ing, name) : ''))}
    ${factBlock('ingview_block_keep', ing ? keepHtml(ing) : '')}
    ${factBlock('ingview_block_cook', (ing ? substitutesHtml(ing) + equivalencesHtml(ing) + familyHtml(ing, 'variants') : '')
      + factCard('ingview_your_recipes', `${recipesHtml}
      <button type="button" class="ingview-search-btn" data-action="ingview-search">${escapeHtml(t('ingview_search', name))}</button>`))}`;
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
      setZoomOrigin(recipeCard);
      openRecipeDetail(recipeCard.dataset.recipeId);
      return;
    }
    const ing = current.id ? getIngredient(current.id) : null;
    const name = displayName(ing, current.text);
    if (e.target.closest('[data-action="ingview-add"]')) {
      await addFromGrocerySearch(refreshAll, name);
      current.text = name;
      current.added = true;
      await renderIngredientView();
      return;
    }
    if (e.target.closest('[data-action="ingview-search"]')) {
      quickFilter(ing ? ing[langNow()] : name, true);
    }
  });
}
