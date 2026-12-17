import { state } from './state.js?v=79';
import { t } from './i18n.js?v=79';
import { escapeHtml, normalizeText, showToast, storeLocal, IS_APPLE_DEVICE } from './utils.js?v=79';
import { updateCatalogCountPill } from './navigation.js?v=79';
import { searchTexts, findSameItem, wordForms } from './search.js?v=79';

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

// Para el buscador: grupo de sinónimos de una palabra (o frase corta) ya
// normalizada, y su término en inglés para TheMealDB.
export function synonymGroupOf(term) {
  return TERM_TO_GROUP.get(term);
}

export function synonymEnglishOf(groupIndex) {
  return INGREDIENT_SYNONYM_GROUPS[groupIndex]?.en;
}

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
      .map((p) => ({ p, groups: matchGroups(p), words: wordsOf(p) }));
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
  const targetGroups = target ? matchGroups(target) : null;
  let targetWords = null;
  have = Boolean(target) && prepared.some(({ p, groups: pantryGroups, words: pantryWords }) => {
    if (p === target) return true;
    // Si ambos se reconocen como ingredientes conocidos, decide el grupo.
    if (targetGroups.size > 0 && pantryGroups.size > 0) {
      for (const g of pantryGroups) if (targetGroups.has(g)) return true;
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
  const prepared = getPreparedPantry();
  return ingredients.filter((ing) => !hasPrepared(prepared, ing));
}

// ----- Grupos e iconos de Groceries -----
// Se comparan palabras completas (también en plural), no trozos: antes
// "fresas" caía en proteínas porque contiene "res".
// fresh = proteínas y lácteos, produce = verduras y frutas, dry = despensa.
const PANTRY_DICTIONARY = [
  ['fresh', '🍗', 'pollo chicken pechuga muslo pierna alitas pavo turkey'],
  ['fresh', '🥩', 'carne res beef bistec steak cerdo pork chuleta molida cordero lamb ternera filete lomo costilla arrachera'],
  ['fresh', '🥓', 'tocino bacon jamon ham chorizo salchicha sausage salami pepperoni'],
  ['fresh', '🐟', 'pescado fish salmon atun tuna tilapia bacalao cod sardina'],
  ['fresh', '🦐', 'camaron shrimp mariscos seafood pulpo calamar'],
  ['fresh', '🥚', 'huevo egg'],
  ['fresh', '🥛', 'leche milk crema cream nata yogur yogurt yoghurt'],
  ['fresh', '🧀', 'queso cheese parmesano mozzarella cheddar requeson'],
  ['fresh', '🧈', 'mantequilla butter margarina'],
  ['fresh', '🥩', 'tofu'],
  ['produce', '🍅', 'tomate jitomate tomato'],
  ['produce', '🧅', 'cebolla onion cebollin chalote shallot'],
  ['produce', '🧄', 'ajo garlic'],
  ['produce', '🥔', 'papa patata potato'],
  ['produce', '🍠', 'camote boniato'],
  ['produce', '🥕', 'zanahoria carrot'],
  ['produce', '🥒', 'pepino cucumber calabacita calabacin zucchini'],
  ['produce', '🥬', 'lechuga lettuce espinaca spinach acelga kale col repollo cabbage apio celery'],
  ['produce', '🥦', 'brocoli broccoli coliflor cauliflower'],
  ['produce', '🌶️', 'chile chili jalapeno serrano poblano chipotle habanero'],
  ['produce', '🫑', 'pimiento morron pepper'],
  ['produce', '🌽', 'elote maiz corn'],
  ['produce', '🍄', 'champinon hongo mushroom seta'],
  ['produce', '🎃', 'calabaza pumpkin squash'],
  ['produce', '🌿', 'cilantro perejil parsley albahaca basil hierbabuena menta mint romero rosemary tomillo thyme'],
  ['produce', '🫚', 'jengibre ginger'],
  ['produce', '🫛', 'ejote chicharo peas'],
  ['produce', '🍋', 'limon lemon lima lime'],
  ['produce', '🍊', 'naranja orange mandarina'],
  ['produce', '🍎', 'manzana apple'],
  ['produce', '🍐', 'pera pear'],
  ['produce', '🍌', 'platano banana'],
  ['produce', '🍓', 'fresa strawberry frambuesa raspberry mora blueberry arandano'],
  ['produce', '🍇', 'uva grape'],
  ['produce', '🥭', 'mango'],
  ['produce', '🍍', 'pina pineapple'],
  ['produce', '🍑', 'durazno melocoton peach'],
  ['produce', '🍉', 'sandia watermelon'],
  ['produce', '🍈', 'melon papaya'],
  ['produce', '🍒', 'cereza cherry'],
  ['produce', '🥝', 'kiwi'],
  ['produce', '🥥', 'coco coconut'],
  ['produce', '🥑', 'aguacate avocado'],
  ['dry', '🍚', 'arroz rice'],
  ['dry', '🍝', 'pasta espagueti spaghetti fideo macarron'],
  ['dry', '🍞', 'pan bread'],
  ['dry', '🫓', 'tortilla tostada'],
  ['dry', '🌾', 'harina flour avena oats'],
  ['dry', '🫘', 'frijol bean lenteja lentil garbanzo chickpea'],
  ['dry', '🧂', 'sal salt pimienta comino cumin canela cinnamon oregano paprika pimenton especias'],
  ['dry', '🫒', 'aceite oil oliva olive aceituna'],
  ['dry', '🍯', 'azucar sugar miel honey'],
  ['dry', '🥫', 'salsa sauce caldo broth stock consome lata pure'],
  ['dry', '🥜', 'cacahuate mani peanut nuez walnut almendra almond'],
  ['dry', '🍫', 'chocolate cacao'],
  ['dry', '☕', 'cafe coffee'],
  ['dry', '🫙', 'vinagre vinegar mostaza mustard mayonesa mayo ketchup'],
  ['dry', '🥣', 'cereal granola'],
  ['dry', '🍪', 'galleta cookie'],
  ['dry', '🧃', 'jugo juice'],
  ['dry', '🍷', 'vino wine'],
  ['dry', '🍺', 'cerveza beer']
];

// Frases que, palabra por palabra, caerían en el grupo equivocado.
const PANTRY_PHRASES = [
  ['dry', '🧂', ['pimienta negra', 'black pepper', 'chile en polvo', 'chili powder', 'ajo en polvo', 'garlic powder', 'cebolla en polvo', 'onion powder']],
  ['dry', '🥜', ['crema de cacahuate', 'mantequilla de mani', 'mantequilla de cacahuate', 'peanut butter']],
  ['dry', '🥥', ['leche de coco', 'coconut milk']],
  ['dry', '🥫', ['leche condensada', 'leche evaporada', 'condensed milk', 'evaporated milk', 'salsa de tomate', 'pure de tomate', 'tomato sauce', 'tomato paste']]
];

const PANTRY_GROUP_DEFAULTS = { fresh: '🥩', produce: '🥬', dry: '🧺' };

const PANTRY_WORDS = new Map();
PANTRY_DICTIONARY.forEach(([group, emoji, words]) => {
  words.split(' ').forEach((w) => {
    if (!PANTRY_WORDS.has(w)) PANTRY_WORDS.set(w, { group, emoji });
  });
});

// Palabra exacta o su singular: limones -> limon, nueces -> nuez, uvas -> uva.
function lookupPantryWord(token) {
  if (PANTRY_WORDS.has(token)) return PANTRY_WORDS.get(token);
  if (token.endsWith('ces') && PANTRY_WORDS.has(token.slice(0, -3) + 'z')) return PANTRY_WORDS.get(token.slice(0, -3) + 'z');
  if (token.endsWith('es') && PANTRY_WORDS.has(token.slice(0, -2))) return PANTRY_WORDS.get(token.slice(0, -2));
  if (token.endsWith('s') && PANTRY_WORDS.has(token.slice(0, -1))) return PANTRY_WORDS.get(token.slice(0, -1));
  return null;
}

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
  const n = normalizeText(item);
  const padded = ` ${n} `;
  for (const [group, emoji, phrases] of PANTRY_PHRASES) {
    if (phrases.some((p) => padded.includes(` ${p} `) || padded.includes(` ${p}s `))) return { group, emoji };
  }
  // "pechuga de pollo": manda lo que va antes de "de" (la primera palabra
  // conocida). "chicken breast", "tomato sauce": en inglés manda la última.
  const head = n.split(/ (?:de|del|con|para|en|al) /)[0];
  const matches = head.split(' ').map(lookupPantryWord).filter(Boolean);
  const hit = head !== n ? matches[0] : matches[matches.length - 1];
  if (hit) return { group: hit.group, emoji: hit.emoji };
  return { group: 'dry', emoji: PANTRY_GROUP_DEFAULTS.dry };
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
