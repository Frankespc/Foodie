import { state } from './state.js';
import { t } from './i18n.js';
import { escapeHtml, normalizeText, showToast } from './utils.js';
import { updateCatalogCountPill } from './navigation.js';

export function hasIngredient(recIng) {
  const target = normalizeText(recIng);
  if (!target) return false;
  return state.pantry.some((pItem) => {
    const p = normalizeText(pItem);
    return p && (p.includes(target) || target.includes(p));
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

export function renderPantry() {
  const container = document.getElementById('pantry-grouped-list');
  if (!container) return;

  if (state.currentView === 'despensa') {
    updateCatalogCountPill();
  }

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
