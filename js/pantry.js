import { state } from './state.js?v=103';
import { t } from './i18n.js?v=103';
import { escapeHtml, normalizeText, showToast, storeLocal, IS_APPLE_DEVICE } from './utils.js?v=103';
import { updateCatalogCountPill } from './navigation.js?v=103';
import { searchTexts, findSameItem, wordForms } from './search.js?v=103';
import { idsOf, isOnlyBasics, classifyIngredientText, getCategories, ingredientsReady } from './ingredients.js?v=103';
import { isIngredientLine } from './organizer.js?v=103';

// Groceries ya normalizado; se recalcula solo cuando cambia la lista.
let preparedPantryKey = null;
let preparedPantry = [];

// Respuestas ya calculadas de hasIngredient para este Groceries: el mismo
// ingrediente se pregunta varias veces al pintar (fila, orden, tarjeta…).
let haveCache = new Map();

function getPreparedPantry() {
  const key = state.pantry.join('\n');
  if (key !== preparedPantryKey) {
    preparedPantryKey = key;
    haveCache = new Map();
    preparedPantry = state.pantry
      .map((item) => normalizeText(item))
      .filter(Boolean)
      .map((p) => ({ p, ...idsOf(p), words: wordsOf(p) }));
  }
  return preparedPantry;
}

// Palabras de un texto ya normalizado, cada una con sus formas (singular).
function wordsOf(normalizedStr) {
  return normalizedStr.split(' ').map(wordForms);
}

// ¿Aparecen las palabras de `needle`, seguidas y en orden, dentro de `hay`?
function containsWords(hay, needle) {
  for (let i = 0; i + needle.length <= hay.length; i++) {
    let all = true;
    for (let j = 0; j < needle.length && all; j++) {
      all = needle[j].some((f) => hay[i + j].includes(f));
    }
    if (all) return true;
  }
  return false;
}

function hasPrepared(prepared, recIng) {
  let have = haveCache.get(recIng);
  if (have !== undefined) return have;
  const target = normalizeText(recIng);
  // Sal, pimienta, aceite y agua se dan por tenidos: no cuentan como «falta».
  if (target && isOnlyBasics(target)) {
    haveCache.set(recIng, true);
    return true;
  }
  const t = target ? idsOf(target) : null;
  let targetWords = null;
  have = Boolean(target) && prepared.some(({ p, own, family, words: pantryWords }) => {
    if (p === target) return true;
    // Si los dos se reconocen en el diccionario, deciden los ingredientes:
    // vale el mismo o uno de su familia hacia arriba o hacia abajo
    // (tienes «pollo» y la receta pide «pechuga de pollo», o al revés), pero
    // no dos hermanos (frijol negro no es frijol rojo).
    if (t.own.size && own.size) {
      for (const id of own) if (t.family.has(id)) return true;
      for (const id of t.own) if (family.has(id)) return true;
      return false;
    }
    // Si no, palabras completas (también en plural), no trozos de texto:
    // "ajo" no es "ajonjolí" ni "pan" es "panceta"; "pollo" sí está en
    // "500 g de pollos".
    if (!targetWords) targetWords = wordsOf(target);
    return containsWords(targetWords, pantryWords) || containsWords(pantryWords, targetWords);
  });
  if (haveCache.size > 5000) haveCache.clear();
  haveCache.set(recIng, have);
  return have;
}

export function hasIngredient(recIng) {
  return hasPrepared(getPreparedPantry(), recIng);
}

export function getMissingIngredients(ingredients = []) {
  // Groceries se prepara una vez por receta, no una vez por ingrediente.
  // Los utensilios («Fuente de horno») y los títulos («Para la salsa:») no faltan.
  const prepared = getPreparedPantry();
  return ingredients.filter((ing) => isIngredientLine(ing) && !hasPrepared(prepared, ing));
}

// ----- Categorías e iconos de Groceries -----
// Groceries se ordena por las categorías del diccionario (Carnes y aves,
// Huevos y lácteos, Verduras…); lo que no está en el diccionario va en
// «Otros». group (fresh = nevera, produce = verduras y frutas, dry =
// despensa) solo ordena los chips de Home.
const PANTRY_UNKNOWN = { cat: null, group: 'dry', emoji: '🧺' };

// Grupo y emoji de cada producto, en caché: Groceries se vuelve a pintar con
// cada letra del buscador y los productos no cambian.
const classifyCache = new Map();

export function classifyPantryItem(item) {
  let info = classifyCache.get(item);
  if (!info) {
    info = classifyPantryItemUncached(item);
    if (classifyCache.size > 1000) classifyCache.clear();
    classifyCache.set(item, info);
  }
  return info;
}

function classifyPantryItemUncached(item) {
  const hit = classifyIngredientText(item);
  return hit ? { cat: hit.cat, group: hit.group, emoji: hit.emoji } : PANTRY_UNKNOWN;
}

// Chips de Home: salen de lo que hay en Groceries (proteínas primero, luego
// frutas y verduras, luego el resto; máximo 6). Sin ingredientes, se muestran
// los chips de siempre. "Sorpréndeme" va siempre al final.
const HOME_CHIP_LIMIT = 6;
const DEFAULT_HOME_CHIPS = [
  { term: 'pollo', key: 'chip_chicken' },
  { term: 'pasta', key: 'chip_pasta' },
  { term: 'carne', key: 'chip_beef' },
  { term: 'ensalada', key: 'chip_salad' }
];

// Los chips solo dependen de Groceries y del idioma: buscar en Groceries no
// los cambia, así que no se regeneran con cada letra.
let homeChipsKey = null;

// Lo calculado antes de que cargara el diccionario se vuelve a calcular.
ingredientsReady.then(() => {
  classifyCache.clear();
  haveCache = new Map();
  preparedPantryKey = null;
  homeChipsKey = null;
});

export function renderHomeChips() {
  const row = document.querySelector('#view-home .home-chips-row');
  if (!row) return;
  const key = `${state.currentLang}\n${state.pantry.join('\n')}`;
  if (key === homeChipsKey && row.childElementCount) return;
  homeChipsKey = key;
  const order = { fresh: 0, produce: 1, dry: 2 };
  const seen = new Set();
  const fromPantry = state.pantry
    .map((item, index) => ({ item: capitalizeFirst(String(item).trim()), index }))
    .filter(({ item }) => {
      const key = normalizeText(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((x) => ({ ...x, rank: order[classifyPantryItem(x.item).group] }))
    .sort((a, b) => (a.rank - b.rank) || (a.index - b.index))
    .slice(0, HOME_CHIP_LIMIT)
    .map(({ item }) => ({ term: item, label: item }));
  const chips = fromPantry.length ? fromPantry : DEFAULT_HOME_CHIPS.map((c) => ({ term: c.term, label: t(c.key) }));
  row.innerHTML = chips
    .map((c) => `<button type="button" class="home-chip" data-quick-term="${escapeHtml(c.term)}">${escapeHtml(c.label)}</button>`)
    .join('') + `<button type="button" class="home-chip home-chip-accent" data-action="surprise">${escapeHtml(t('chip_surprise'))}</button>`;
  row.scrollLeft = 0;
  updateHomeChipsFade(row);
}

// Degradado en los bordes solo cuando hay más chips hacia ese lado.
export function updateHomeChipsFade(row = document.querySelector('#view-home .home-chips-row')) {
  if (!row) return;
  const max = row.scrollWidth - row.clientWidth;
  row.classList.toggle('can-scroll-left', row.scrollLeft > 4);
  row.classList.toggle('can-scroll-right', row.scrollLeft < max - 4);
}

export function renderPantry() {
  renderHomeChips();
  const container = document.getElementById('pantry-grouped-list');
  if (!container) return;

  updateCatalogCountPill();

  const rawQuery = (document.getElementById('pantry-search')?.value || '').trim();
  const query = normalizeText(rawQuery);
  // Plurales, sinónimos exactos (jitomate = tomate) y erratas: ver search.js.
  const filtered = (query ? searchTexts(state.pantry, rawQuery) : state.pantry.map((_, idx) => idx))
    .map((idx) => ({ item: state.pantry[idx], idx }));

  // Mientras se escribe algo que no está en la lista: tarjeta "Añadir «…»"
  // (lo mismo que hace Intro) en lugar de "Sin ingredientes".
  const alreadyThere = query && findSameItem(state.pantry, rawQuery) !== -1;
  const addCardHtml = query && !alreadyThere ? `
    <div class="catalog-item-card pantry-add-card" data-action="add-from-search" role="button" tabindex="0">
      <div class="catalog-item-badge" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
      </div>
      <div class="catalog-item-body">
        <div class="catalog-item-title">${escapeHtml(t('pantry_add_title', rawQuery))}</div>
        <div class="catalog-item-sub">${escapeHtml(t('pantry_add_sub'))}</div>
      </div>
    </div>
  ` : '';

  if (filtered.length === 0) {
    container.innerHTML = addCardHtml || `
      <div class="white-card empty-state-card">
        <h3 class="card-heading">${escapeHtml(t('no_pantry_title'))}</h3>
        <p class="muted-text">${escapeHtml(t(IS_APPLE_DEVICE ? 'no_pantry_desc' : 'no_pantry_desc_generic'))}</p>
      </div>
    `;
    return;
  }

  // Una sección por categoría del diccionario, solo las que tienen algo.
  const lang = state.currentLang === 'en' ? 'en' : 'es';
  const groups = new Map(getCategories().map((c) => [c.id, { label: c[lang] || c.es, items: [] }]));
  groups.set(null, { label: t('pantry_group_other'), items: [] });

  filtered.forEach(({ item, idx }) => {
    const info = classifyPantryItem(item);
    (groups.get(info.cat) || groups.get(null)).items.push({ item, idx, emoji: info.emoji });
  });

  let html = addCardHtml;
  groups.forEach((g) => {
    if (g.items.length > 0) {
      html += `
        <section>
          <div class="catalog-group-title">${escapeHtml(g.label)}</div>
          <div class="catalog-group-items">
            ${g.items.map(({ item, idx, emoji }) => `
              <div class="catalog-item-card" data-pantry-index="${idx}" role="button" tabindex="0">
                <div class="catalog-item-badge" aria-hidden="true">${emoji}</div>
                <div class="catalog-item-body">
                  <div class="catalog-item-title">${escapeHtml(item)}</div>
                  <div class="catalog-item-sub">${escapeHtml(t('pantry_tap_remove'))}</div>
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      `;
    }
  });

  container.innerHTML = html;
}

function savePantry() {
  storeLocal('my_pantry', JSON.stringify(state.pantry));
}

// Lleva a la vista un ingrediente de la lista y lo resalta un momento.
function highlightPantryItem(index) {
  const card = document.querySelector(`#pantry-grouped-list [data-pantry-index="${index}"]`);
  if (!card) return;
  card.scrollIntoView({ block: 'center', behavior: 'smooth' });
  card.classList.remove('flash-highlight');
  void card.offsetWidth;
  card.classList.add('flash-highlight');
  card.addEventListener('animationend', () => card.classList.remove('flash-highlight'), { once: true });
}

// "tomate" → "Tomate": misma presentación sin depender del teclado.
function capitalizeFirst(text) {
  return text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : text;
}

// Intro y tarjeta "Añadir" del buscador de Groceries: si el ingrediente ya
// está en la lista lo resalta (sin duplicarlo); si no, lo añade.
export async function addFromGrocerySearch(onChange) {
  const input = document.getElementById('pantry-search');
  const val = capitalizeFirst((input?.value || '').trim().replace(/\s+/g, ' '));
  if (!val) {
    input?.focus();
    return;
  }

  input.value = '';
  // "tomates" o "jitomate" cuando ya está "Tomate": se resalta, no se duplica
  const existingIndex = findSameItem(state.pantry, val);
  if (existingIndex !== -1) {
    renderPantry();
    highlightPantryItem(existingIndex);
    showToast(t('toast_pantry_exists', capitalizeFirst(state.pantry[existingIndex])));
    return;
  }

  state.pantry.unshift(val);
  savePantry();
  showToast(t('toast_pantry_added', val));
  await onChange?.();
}

export async function addFromGrocerySearchOrFilter(onChange) {
  const val = (document.getElementById('pantry-search')?.value || '').trim();
  if (!val) return;
  await addFromGrocerySearch(onChange);
}

export async function removePantry(index, onChange) {
  const removed = state.pantry[index];
  if (removed === undefined) return;
  state.pantry.splice(index, 1);
  savePantry();
  showToast(t('toast_pantry_removed', capitalizeFirst(removed)), {
    label: t('toast_undo'),
    onClick: async () => {
      // Volver a ponerlo en su sitio, salvo que se haya añadido de nuevo.
      if (findSameItem(state.pantry, removed) !== -1) return;
      state.pantry.splice(Math.min(index, state.pantry.length), 0, removed);
      savePantry();
      await onChange?.();
    }
  });
  await onChange?.();
}
