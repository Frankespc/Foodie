import { state } from './state.js?v=47';
import { t } from './i18n.js?v=47';
import { escapeHtml, normalizeText, showToast, IS_APPLE_DEVICE } from './utils.js?v=47';
import { updateCatalogCountPill } from './navigation.js?v=47';

// `en` es el término que se usa para buscar en TheMealDB (en inglés).
const INGREDIENT_SYNONYM_GROUPS = [
  { en: 'chicken', terms: ['pollo', 'chicken', 'pechuga', 'muslo'] },
  { en: 'beef', terms: ['carne', 'beef', 'res', 'bistec', 'molida'] },
  { en: 'pork', terms: ['cerdo', 'pork', 'chuleta', 'tocino', 'bacon', 'jamon', 'ham'] },
  { en: 'fish', terms: ['pescado', 'fish', 'salmon', 'atun', 'tuna', 'camaron', 'shrimp'] },
  { en: 'egg', terms: ['huevo', 'huevos', 'egg', 'eggs'] },
  { en: 'cheese', terms: ['queso', 'cheese', 'parmesano', 'parmesan', 'mozzarella', 'cheddar'] },
  { en: 'milk', terms: ['leche', 'milk', 'crema', 'cream', 'yogur', 'yogurt'] },
  { en: 'butter', terms: ['mantequilla', 'butter'] },
  { en: 'tomato', terms: ['tomate', 'jitomate', 'tomato', 'tomatoes'] },
  { en: 'onion', terms: ['cebolla', 'onion', 'onions'] },
  { en: 'garlic', terms: ['ajo', 'garlic'] },
  { en: 'potato', terms: ['papa', 'papas', 'patata', 'potato', 'potatoes'] },
  { en: 'carrot', terms: ['zanahoria', 'zanahorias', 'carrot', 'carrots'] },
  { en: 'lemon', terms: ['limon', 'lima', 'lemon', 'lime'] },
  // Chiles y pimientos (no la especia). "pepper" a secas es pimienta negra.
  {
    en: 'chilli',
    terms: ['chile', 'chiles', 'chili', 'chilli', 'jalapeno', 'jalapenos', 'pimiento', 'pimientos',
      'bell pepper', 'green pepper', 'red pepper', 'yellow pepper', 'chili pepper', 'chilli pepper', 'peppers']
  },
  { en: 'avocado', terms: ['aguacate', 'avocado'] },
  { en: 'lettuce', terms: ['lechuga', 'lettuce'] },
  { en: 'spinach', terms: ['espinaca', 'espinacas', 'spinach'] },
  { en: 'cucumber', terms: ['pepino', 'cucumber'] },
  { en: 'broccoli', terms: ['brocoli', 'broccoli'] },
  { en: 'apple', terms: ['manzana', 'apple', 'apples'] },
  { en: 'banana', terms: ['platano', 'banana', 'bananas'] },
  { en: 'rice', terms: ['arroz', 'rice'] },
  { en: 'pasta', terms: ['pasta', 'espagueti', 'spaghetti', 'penne', 'macaroni', 'noodles'] },
  { en: 'bread', terms: ['pan', 'bread', 'tortilla', 'tortillas'] },
  { en: 'beans', terms: ['frijol', 'frijoles', 'beans', 'lenteja', 'lentils'] },
  { en: 'olive oil', terms: ['aceite', 'oil', 'olive oil', 'aceite de oliva'] },
  { en: 'salt', terms: ['sal', 'salt'] },
  { en: 'black pepper', terms: ['pimienta', 'pimienta negra', 'pepper', 'black pepper'] },
  { en: 'sugar', terms: ['azucar', 'sugar'] },
  { en: 'flour', terms: ['harina', 'flour'] }
];

// Índice término → grupo, construido una sola vez.
const TERM_TO_GROUP = new Map();
let MAX_TERM_WORDS = 1;
INGREDIENT_SYNONYM_GROUPS.forEach((group, groupIndex) => {
  group.terms.forEach((term) => {
    TERM_TO_GROUP.set(term, groupIndex);
    MAX_TERM_WORDS = Math.max(MAX_TERM_WORDS, term.split(' ').length);
  });
});

// Caché: los mismos textos (ingredientes, Groceries) se comparan muchas veces.
const groupsCache = new Map();

// Devuelve los grupos de sinónimos que describen el texto (ya normalizado).
// Recorre las palabras y en cada posición toma el término más largo que
// coincide, así "black pepper" o "green pepper" no cuentan como "pepper".
function matchGroups(normalizedStr) {
  const cached = groupsCache.get(normalizedStr);
  if (cached) return cached;

  const groups = new Set();
  const words = normalizedStr ? normalizedStr.split(' ') : [];
  let i = 0;
  while (i < words.length) {
    let matchedLen = 0;
    for (let len = Math.min(MAX_TERM_WORDS, words.length - i); len >= 1; len--) {
      const groupIndex = TERM_TO_GROUP.get(words.slice(i, i + len).join(' '));
      if (groupIndex !== undefined) {
        groups.add(groupIndex);
        matchedLen = len;
        break;
      }
    }
    i += matchedLen || 1;
  }

  if (groupsCache.size > 2000) groupsCache.clear();
  groupsCache.set(normalizedStr, groups);
  return groups;
}

export function toEnglishQueryTerm(item) {
  const groups = matchGroups(normalizeText(item));
  const [first] = groups;
  return first !== undefined ? INGREDIENT_SYNONYM_GROUPS[first].en : item;
}

// Groceries ya normalizado; se recalcula solo cuando cambia la lista.
let preparedPantryKey = null;
let preparedPantry = [];

function getPreparedPantry() {
  const key = state.pantry.join('\n');
  if (key !== preparedPantryKey) {
    preparedPantryKey = key;
    preparedPantry = state.pantry
      .map((item) => normalizeText(item))
      .filter(Boolean)
      .map((p) => ({ p, groups: matchGroups(p) }));
  }
  return preparedPantry;
}

export function hasIngredient(recIng) {
  const target = normalizeText(recIng);
  if (!target) return false;
  const targetGroups = matchGroups(target);

  return getPreparedPantry().some(({ p, groups: pantryGroups }) => {
    if (p === target) return true;
    // Si ambos se reconocen como ingredientes conocidos, decide el grupo.
    if (targetGroups.size > 0 && pantryGroups.size > 0) {
      return [...pantryGroups].some((g) => targetGroups.has(g));
    }
    return p.includes(target) || target.includes(p);
  });
}

export function getMissingIngredients(ingredients = []) {
  return ingredients.filter((ing) => !hasIngredient(ing));
}

export function classifyPantryItem(item) {
  const n = normalizeText(item);
  if (/(pollo|chicken|carne|beef|res|cerdo|pork|pescado|fish|salmon|atun|tuna|huevo|egg|queso|cheese|leche|milk|yogur|yogurt|crema|mantequilla|butter|jamon|tocino|bacon)/.test(n)) {
    return { group: 'fresh', emoji: '🥩' };
  }
  if (/(tomate|tomato|jitomate|cebolla|onion|ajo|garlic|papa|potato|zanahoria|carrot|pepino|cucumber|lechuga|lettuce|espinaca|spinach|limon|lemon|lime|manzana|apple|platano|banana|aguacate|avocado|chile|pepper|brocoli|broccoli)/.test(n)) {
    return { group: 'produce', emoji: '🥬' };
  }
  return { group: 'dry', emoji: '🧺' };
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

export function renderHomeChips() {
  const row = document.querySelector('#view-home .home-chips-row');
  if (!row) return;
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
    .sort((a, b) => (order[classifyPantryItem(a.item).group] - order[classifyPantryItem(b.item).group]) || (a.index - b.index))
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
  const filtered = state.pantry
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => !query || normalizeText(item).includes(query));

  // Mientras se escribe algo que no está en la lista: tarjeta "Añadir «…»"
  // (lo mismo que hace Intro) en lugar de "Sin ingredientes".
  const exactExists = query && state.pantry.some((item) => normalizeText(item) === query);
  const addCardHtml = query && !exactExists ? `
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

  const groups = {
    fresh: { label: t('pantry_group_fresh'), items: [] },
    produce: { label: t('pantry_group_produce'), items: [] },
    dry: { label: t('pantry_group_dry'), items: [] }
  };

  filtered.forEach(({ item, idx }) => {
    const info = classifyPantryItem(item);
    groups[info.group].items.push({ item, idx, emoji: info.emoji });
  });

  let html = addCardHtml;
  ['fresh', 'produce', 'dry'].forEach((gKey) => {
    const g = groups[gKey];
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
  localStorage.setItem('my_pantry', JSON.stringify(state.pantry));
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
  const existingIndex = state.pantry.findIndex((p) => normalizeText(p) === normalizeText(val));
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
      if (state.pantry.some((p) => normalizeText(p) === normalizeText(removed))) return;
      state.pantry.splice(Math.min(index, state.pantry.length), 0, removed);
      savePantry();
      await onChange?.();
    }
  });
  await onChange?.();
}
