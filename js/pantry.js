import { state } from './state.js?v=220';
import { t } from './i18n.js?v=220';
import { escapeHtml, normalizeText, showToast, storeLocal, IS_APPLE_DEVICE } from './utils.js?v=220';
import { updateCatalogCountPill } from './navigation.js?v=220';
import { searchTexts, findSameItem, wordForms } from './search.js?v=220';
import { idsOf, isOnlyBasics, classifyIngredientText, getCategories, ingredientsReady, suggestIngredients, getIngredient } from './ingredients.js?v=220';
import { iconHtml } from './icons.js?v=220';
import { isIngredientLine, ingredientLines } from './organizer.js?v=220';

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
const PANTRY_UNKNOWN = { id: null, cat: null, group: 'dry', emoji: '🧺' };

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
  return hit ? { id: hit.id, cat: hit.cat, group: hit.group, emoji: hit.emoji } : PANTRY_UNKNOWN;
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
  // Solo ingredientes: «Sorpréndeme» es el botón 🎲 junto a la pregunta.
  row.innerHTML = chips
    .map((c) => {
      // Solo si se reconoce el ingrediente (si no, saldría la cesta genérica)
      const info = classifyPantryItem(c.term);
      const emoji = info.id ? info.emoji : '';
      const icon = emoji ? `<span class="home-chip-icon" aria-hidden="true">${iconHtml(emoji)}</span>` : '';
      return `<button type="button" class="home-chip${icon ? ' has-icon' : ''}" data-quick-term="${escapeHtml(c.term)}">${icon}${escapeHtml(c.label)}</button>`;
    })
    .join('');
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

// Lo que aporta añadir un ingrediente, según tus recetas: cuántas lo usan y
// cuántas podrías cocinar ya si lo tuvieras (era lo único que les faltaba).
// Las recetas llegan con setPantryRecipes (desde refreshAll).
let pantryRecipes = [];
let recipeInsightKey = null;
let recipeInsight = [];

export function setPantryRecipes(recipes) {
  pantryRecipes = recipes || [];
  recipeInsightKey = null;
}

function getRecipeInsight() {
  const key = `${state.pantry.join('\n')}|${pantryRecipes.map((r) => r.id).join(',')}`;
  if (key !== recipeInsightKey) {
    recipeInsightKey = key;
    recipeInsight = pantryRecipes.map((rec) => ({
      uses: ingredientLines(rec.ingredientes || []).map((line) => idsOf(line).family),
      missing: getMissingIngredients(rec.ingredientes || []).map((line) => idsOf(line).family),
    }));
  }
  return recipeInsight;
}

function suggestionNote(s) {
  const insight = getRecipeInsight();
  const completes = insight.filter((r) => r.missing.length && r.missing.every((f) => f.has(s.id))).length;
  if (completes) return t('pantry_completes', completes);
  const uses = insight.filter((r) => r.uses.some((f) => f.has(s.id))).length;
  if (uses) return t('pantry_used_by', uses);
  return s.main || s.matched || '';
}

// Una fila de la lista: deslizar a la izquierda enseña «Borrar»; tocarla abre
// la vista del ingrediente.
function pantryRowHtml({ item, idx, emoji, id }) {
  return `
    <div class="swipe-row" data-pantry-index="${idx}">
      <button type="button" class="swipe-delete" data-action="delete-pantry" tabindex="-1">${escapeHtml(t('pantry_delete'))}</button>
      <div class="catalog-item-card swipe-card">
        <div class="catalog-item-badge" aria-hidden="true">${iconHtml(emoji)}</div>
        <div class="catalog-item-body">
          <div class="catalog-item-title">${escapeHtml(item)}</div>
        </div>
      </div>
    </div>`;
}

export function renderPantry() {
  renderHomeChips();
  const container = document.getElementById('pantry-grouped-list');
  if (!container) return;

  updateCatalogCountPill();

  const rawQuery = (document.getElementById('pantry-search')?.value || '').trim();
  // «tomate, cebolla»: se busca y se sugiere por lo último que se escribe.
  const lastPart = rawQuery.split(',').pop().trim();
  const several = rawQuery.includes(',');
  const query = normalizeText(lastPart);
  const lang = state.currentLang === 'en' ? 'en' : 'es';

  // Sin buscar: la lista entera, una sección por categoría del diccionario.
  if (!query) {
    if (!state.pantry.length) {
      container.innerHTML = `
        <div class="white-card empty-state-card">
          <h3 class="card-heading">${escapeHtml(t('no_pantry_title'))}</h3>
          <p class="muted-text">${escapeHtml(t(IS_APPLE_DEVICE ? 'no_pantry_desc' : 'no_pantry_desc_generic'))}</p>
        </div>`;
      return;
    }
    const groups = new Map(getCategories().map((c) => [c.id, { label: c[lang] || c.es, items: [] }]));
    groups.set(null, { label: t('pantry_group_other'), items: [] });
    state.pantry.forEach((item, idx) => {
      const info = classifyPantryItem(item);
      (groups.get(info.cat) || groups.get(null)).items.push({ item, idx, emoji: info.emoji, id: info.id });
    });
    let html = '';
    groups.forEach((g) => {
      if (!g.items.length) return;
      html += `
        <section>
          <div class="catalog-group-title">${escapeHtml(g.label)}</div>
          <div class="catalog-group-items">${g.items.map(pantryRowHtml).join('')}</div>
        </section>`;
    });
    container.innerHTML = html;
    return;
  }

  // Buscando: 1) lo que ya tienes y coincide; 2) sugerencias para añadir, con
  // lo que te aportan según tus recetas; 3) «Añadir «…» tal cual», pequeño.
  // Plurales, sinónimos exactos (jitomate = tomate) y erratas: ver search.js.
  // Además, por el principio de cada palabra: la búsqueda general no cuenta
  // como prefijo lo que tiene menos de 3 letras («aj» → Ajo).
  const found = new Set(searchTexts(state.pantry, lastPart));
  state.pantry.forEach((item, idx) => {
    if (normalizeText(item).split(' ').some((w) => w.startsWith(query))) found.add(idx);
  });
  const inList = [...found].sort((x, y) => x - y).map((idx) => ({
    item: state.pantry[idx], idx, emoji: classifyPantryItem(state.pantry[idx]).emoji, id: classifyPantryItem(state.pantry[idx]).id,
  }));
  const haveIds = new Set(state.pantry.flatMap((item) => [...idsOf(item).own]));
  const suggestions = several ? [] : suggestIngredients(lastPart, lang, 8)
    .filter((s) => !haveIds.has(s.id) && findSameItem(state.pantry, s.name) === -1).slice(0, 5);
  const alreadyThere = findSameItem(state.pantry, lastPart) !== -1;

  let html = '';
  if (inList.length) {
    html += `
      <section>
        <div class="catalog-group-title">${escapeHtml(t('pantry_in_list'))}</div>
        <div class="catalog-group-items">${inList.map(pantryRowHtml).join('')}</div>
      </section>`;
  }
  if (suggestions.length) {
    html += `
      <section>
        <div class="catalog-group-title">${escapeHtml(t('pantry_to_add'))}</div>
        <div class="catalog-group-items">
          ${suggestions.map((s) => {
            const note = suggestionNote(s);
            const strong = /^(Completa|Completes)/.test(note);
            return `
            <div class="catalog-item-card pantry-suggestion" data-action="add-suggestion" data-name="${escapeHtml(s.name)}" role="button" tabindex="0">
              <div class="catalog-item-badge" aria-hidden="true">${iconHtml(s.emoji)}</div>
              <div class="catalog-item-body">
                <div class="catalog-item-title">${escapeHtml(s.name)}</div>
                ${note ? `<div class="catalog-item-sub${strong ? ' pantry-completes' : ''}">${escapeHtml(note)}</div>` : ''}
              </div>
              <span class="pantry-suggestion-plus" aria-hidden="true">+</span>
            </div>`;
          }).join('')}
        </div>
      </section>`;
  }
  // Ya no se añade «tal cual»: varios a la vez se añaden los que se
  // reconocen; si no hay nada en el diccionario, se dice.
  if (several) {
    html += `
      <button type="button" class="pantry-add-row" data-action="add-from-search">
        <span aria-hidden="true">+</span> ${escapeHtml(t('pantry_add_many', rawQuery))}
      </button>`;
  } else if (!inList.length && !suggestions.length && !alreadyThere) {
    html += `<p class="pantry-unknown">${escapeHtml(t('pantry_not_found', lastPart))}</p>`;
  }
  container.innerHTML = html;
}

function savePantry() {
  storeLocal('my_pantry', JSON.stringify(state.pantry));
}

// Lleva a la vista un ingrediente de la lista y lo resalta un momento.
function highlightPantryItem(index) {
  // La tarjeta de la fila (la fila es solo el contenedor para deslizar).
  const card = document.querySelector(`#pantry-grouped-list [data-pantry-index="${index}"] .catalog-item-card`);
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
// Solo se añade lo que está en el diccionario, con su nombre bien escrito:
// - igual a un nombre (de cada país o en inglés), también en plural
//   («tomates» → Tomate);
// - con una errata pequeña, si hay un único candidato claro («cebola» →
//   Cebolla, avisando de la corrección).
// Lo que solo empieza como un ingrediente («ceb») hay que elegirlo en las
// sugerencias; letras sueltas o lo que no está en el diccionario, no se añade.
// Devuelve { name, corrected } o { reason: 'pick' | 'unknown' }.
export function resolveIngredientName(text, lang = state.currentLang === 'en' ? 'en' : 'es') {
  const q = normalizeText(text);
  if (q.replace(/[^a-z]/g, '').length < 2) return { reason: 'unknown' };
  const forms = [q, q.replace(/es$/, ''), q.replace(/s$/, '')].filter((f, i, a) => f.length >= 2 && a.indexOf(f) === i);
  for (const f of forms) {
    const exact = suggestIngredients(f, lang, 12).find((s) => [s.name, s.matched].some((n) => n && normalizeText(n) === f));
    if (exact) return { name: capitalizeFirst(exact.name), corrected: false };
  }
  const list = suggestIngredients(q, lang, 12);
  if (!list.length) return { reason: 'unknown' };
  if (list[0].score >= 50) return { reason: 'pick' };
  // Solo erratas (nada empieza igual): se corrige si un nombre completo queda
  // a 1 letra (2 en palabras largas) y ningún otro igual de cerca.
  const max = q.length >= 8 ? 2 : 1;
  const ranked = list.map((sug) => ({
    sug, d: Math.min(...[sug.name, sug.matched].filter(Boolean).map((n) => editDistance(q, normalizeText(n)))),
  })).sort((x, y) => x.d - y.d);
  if (ranked[0].d > max || (ranked[1] && ranked[1].d === ranked[0].d)) return { reason: 'pick' };
  return { name: capitalizeFirst(ranked[0].sug.name), corrected: true };
}

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export async function addFromGrocerySearch(onChange, text = null) {
  const input = document.getElementById('pantry-search');
  const raw = text ?? (input?.value || '');
  // «tomate, cebolla, ajo»: los tres.
  const pieces = raw.split(/[,\n]/).map((p) => p.trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (!pieces.length) {
    input?.focus();
    return;
  }
  const resolved = pieces.map((p) => ({ text: p, ...resolveIngredientName(p) }));
  const parts = resolved.filter((r) => r.name).map((r) => r.name);
  const rejected = resolved.filter((r) => !r.name);
  if (!parts.length) {
    // Nada reconocible: no se añade y el texto se queda para corregirlo.
    const r = rejected[0];
    showToast(t(r.reason === 'pick' ? 'toast_pantry_pick' : 'toast_pantry_unknown', r.text));
    input?.focus();
    return;
  }
  if (input) {
    input.value = '';
    // Añadido: se esconde el teclado (para seguir, la lupa o tocar el campo).
    input.blur();
  }
  if (pieces.length > 1) {
    const added = [];
    for (const p of parts) {
      if (findSameItem(state.pantry, p) !== -1 || findSameItem(added, p) !== -1) continue;
      added.push(p);
    }
    state.pantry.unshift(...added);
    savePantry();
    let msg = added.length ? t('toast_pantry_added_many', added.length) : t('toast_pantry_exists', parts.join(', '));
    if (rejected.length) msg += ' · ' + t('toast_pantry_skipped', rejected.map((r) => r.text).join(', '));
    showToast(msg);
    await onChange?.();
    return;
  }
  const val = parts[0];
  const corrected = resolved[0].corrected;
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
  showToast(corrected ? t('toast_pantry_corrected', val, resolved[0].text) : t('toast_pantry_added', val));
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

// «Ya los tengo» en una receta: añade a Groceries los ingredientes que
// faltaban, con su nombre del diccionario («2 tazas de arroz» → Arroz). Las
// líneas que no reconoce se saltan. Avisa con Deshacer.
export async function addMissingToPantry(lines, onChange) {
  const lang = state.currentLang === 'en' ? 'en' : 'es';
  const added = [];
  for (const line of lines) {
    const hit = classifyIngredientText(line);
    const ing = hit && getIngredient(hit.id);
    if (!ing) continue;
    const name = capitalizeFirst(ing[lang]);
    if (findSameItem(state.pantry, name) !== -1 || findSameItem(added, name) !== -1) continue;
    added.push(name);
  }
  if (!added.length) {
    showToast(t('toast_have_none'));
    return;
  }
  state.pantry.unshift(...added);
  savePantry();
  showToast(t('toast_have_added', added.length), {
    label: t('toast_undo'),
    onClick: async () => {
      state.pantry = state.pantry.filter((x) => !added.includes(x));
      savePantry();
      await onChange?.();
    }
  });
  await onChange?.();
}
