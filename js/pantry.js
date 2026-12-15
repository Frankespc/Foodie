import { state } from './state.js';
import { t } from './i18n.js';
import { escapeHtml, normalizeText, showToast } from './utils.js';
import { updateCatalogCountPill } from './navigation.js';

const INGREDIENT_SYNONYM_GROUPS = [
  ['pollo', 'chicken', 'pechuga', 'muslo'],
  ['carne', 'beef', 'res', 'bistec', 'molida'],
  ['cerdo', 'pork', 'chuleta', 'tocino', 'bacon', 'jamon', 'ham'],
  ['pescado', 'fish', 'salmon', 'atun', 'tuna', 'camaron', 'shrimp'],
  ['huevo', 'huevos', 'egg', 'eggs'],
  ['queso', 'cheese', 'parmesano', 'parmesan', 'mozzarella', 'cheddar'],
  ['leche', 'milk', 'crema', 'cream', 'yogur', 'yogurt'],
  ['mantequilla', 'butter'],
  ['tomate', 'jitomate', 'tomato', 'tomatoes'],
  ['cebolla', 'onion', 'onions'],
  ['ajo', 'garlic'],
  ['papa', 'papas', 'patata', 'potato', 'potatoes'],
  ['zanahoria', 'zanahorias', 'carrot', 'carrots'],
  ['limon', 'lima', 'lemon', 'lime'],
  ['chile', 'chiles', 'jalapeno', 'pepper', 'peppers', 'pimiento'],
  ['aguacate', 'avocado'],
  ['lechuga', 'lettuce'],
  ['espinaca', 'espinacas', 'spinach'],
  ['pepino', 'cucumber'],
  ['brocoli', 'broccoli'],
  ['manzana', 'apple', 'apples'],
  ['platano', 'banana', 'bananas'],
  ['arroz', 'rice'],
  ['pasta', 'espagueti', 'spaghetti', 'penne', 'macaroni', 'noodles'],
  ['pan', 'bread', 'tortilla', 'tortillas'],
  ['frijol', 'frijoles', 'beans', 'lenteja', 'lentils'],
  ['aceite', 'oil', 'olive oil', 'aceite de oliva'],
  ['sal', 'salt'],
  ['pimienta', 'black pepper'],
  ['azucar', 'sugar'],
  ['harina', 'flour']
];

function containsWholeTerm(haystack, term) {
  if (!haystack || !term) return false;
  if (haystack === term) return true;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(haystack);
}

function expandTerms(normalizedStr) {
  const terms = new Set([normalizedStr]);
  for (const group of INGREDIENT_SYNONYM_GROUPS) {
    if (group.some((term) => containsWholeTerm(normalizedStr, term))) {
      group.forEach((term) => terms.add(term));
    }
  }
  return Array.from(terms);
}

export function toEnglishQueryTerm(item) {
  const norm = normalizeText(item);
  for (const group of INGREDIENT_SYNONYM_GROUPS) {
    if (group.some((term) => containsWholeTerm(norm, term))) {
      const englishCandidate = group.find((term) => /^[a-z ]+$/.test(term) && ['chicken', 'beef', 'pork', 'fish', 'salmon', 'tuna', 'shrimp', 'egg', 'cheese', 'milk', 'butter', 'tomato', 'onion', 'garlic', 'potato', 'carrot', 'lemon', 'pepper', 'avocado', 'lettuce', 'spinach', 'cucumber', 'broccoli', 'apple', 'banana', 'rice', 'pasta', 'bread', 'beans', 'olive oil', 'salt', 'black pepper', 'sugar', 'flour'].includes(term));
      if (englishCandidate) return englishCandidate;
    }
  }
  return item;
}

export function hasIngredient(recIng) {
  const target = normalizeText(recIng);
  if (!target) return false;
  const targetTerms = expandTerms(target);

  return state.pantry.some((pItem) => {
    const p = normalizeText(pItem);
    if (!p) return false;
    if (p.includes(target) || target.includes(p)) return true;
    return targetTerms.some((term) => containsWholeTerm(p, term) || containsWholeTerm(target, term) && expandTerms(p).includes(term));
  });
}

export function getMissingIngredients(ingredients = []) {
  return ingredients.filter((ing) => !hasIngredient(ing));
}

export function scoreRecipeAgainstPantry(ingredients = []) {
  const total = ingredients.length;
  const missing = getMissingIngredients(ingredients);
  const matched = total - missing.length;
  const ratio = total > 0 ? matched / total : 0;
  return { total, matched, missing, ratio };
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

export function renderPantry() {
  const container = document.getElementById('pantry-grouped-list');
  if (!container) return;

  updateCatalogCountPill();

  const query = normalizeText(document.getElementById('pantry-search')?.value || '');
  const filtered = state.pantry
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => !query || normalizeText(item).includes(query));

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="white-card empty-state-card">
        <h3 class="card-heading">${escapeHtml(t('no_pantry_title'))}</h3>
        <p class="muted-text">${escapeHtml(t('no_pantry_desc'))}</p>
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

  let html = '';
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

export async function addFromGrocerySearch(onChange) {
  const input = document.getElementById('pantry-search');
  const val = (input?.value || '').trim();
  if (!val) {
    input?.focus();
    return;
  }

  if (!state.pantry.some((p) => normalizeText(p) === normalizeText(val))) {
    state.pantry.unshift(val);
    localStorage.setItem('my_pantry', JSON.stringify(state.pantry));
    showToast(t('toast_pantry_added', val));
  }

  input.value = '';
  await onChange?.();
}

export async function addFromGrocerySearchOrFilter(onChange) {
  const input = document.getElementById('pantry-search');
  const val = (input?.value || '').trim();
  if (!val) return;

  const query = normalizeText(val);
  const hasMatches = state.pantry.some((item) => normalizeText(item).includes(query));
  if (!hasMatches) {
    await addFromGrocerySearch(onChange);
  }
}

export async function removePantry(index, onChange) {
  const removed = state.pantry[index];
  if (removed === undefined) return;
  state.pantry.splice(index, 1);
  localStorage.setItem('my_pantry', JSON.stringify(state.pantry));
  showToast(t('toast_pantry_removed', removed));
  await onChange?.();
}
