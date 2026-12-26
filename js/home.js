import { state } from './state.js?v=195';
import { t } from './i18n.js?v=195';
import { getProfile } from './profile.js?v=195';
import { escapeHtml } from './utils.js?v=195';
import { iconHtml } from './icons.js?v=195';
import { getAllRecipes } from './db.js?v=195';
import { getMissingIngredients } from './pantry.js?v=195';
import { ingredientLines } from './organizer.js?v=195';
import { parseQuantity } from './measures.js?v=195';
import { buildUnifiedRecipeRowHtml } from './recipes.js?v=195';
import { initHomeDeck } from './home-deck.js?v=195';

// =========================================================
// HOME: saludo, "Con lo que tienes" y "Recientes"
// Todo sale de tus recetas y Groceries: sin internet, al instante.
// =========================================================
const RECENT_KEY = 'foodie_recent';
const RECENT_MAX = 5;
const HOME_RECENT_SHOWN = 3;
const HOME_CAROUSEL_MAX = 8;
const HOME_CAROUSEL_VISIBLE = 1; // la carta de delante del mazo

function getRecentIds() {
  try {
    return (JSON.parse(localStorage.getItem(RECENT_KEY)) || []).map(String);
  } catch {
    return [];
  }
}

// Recetas propias abiertas hace poco (para "Recientes").
export function rememberRecent(id) {
  if (id === undefined || id === null) return;
  const ids = [String(id), ...getRecentIds().filter((x) => x !== String(id))].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(ids));
  } catch {} // solo es la lista de recientes: no merece un aviso
}

function greetingKey(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'greet_morning';
  if (h >= 12 && h < 19) return 'greet_afternoon';
  return 'greet_evening';
}

// «Buenas tardes» o, con nombre en el perfil, «Buenas tardes, Ana».
function greetingText() {
  const name = getProfile().nombre.trim();
  return name ? `${t(greetingKey())}, ${name}` : t(greetingKey());
}

window.addEventListener('foodie-profile', () => {
  const greetingEl = document.getElementById('home-greeting');
  if (greetingEl) greetingEl.textContent = greetingText();
});

// "500 g de pollo" → "Pollo": para la descripción de las tarjetas de Home.
// «2 tazas de harina» → «Harina». La cantidad y la medida salen del
// diccionario de medidas (measures.js).
function shortIngredient(text) {
  const clean = parseQuantity(text).rest.split(/[,(]/)[0].trim();
  return clean ? clean.charAt(0).toLocaleUpperCase() + clean.slice(1) : '';
}

function homeCardDescription(rec) {
  const names = ingredientLines(rec.ingredientes || []).map(shortIngredient).filter(Boolean);
  const unique = [...new Set(names)].slice(0, 4);
  return unique.join(', ');
}

// Tarjeta grande con foto (carrusel "Con lo que tienes"): foto a sangre, la
// parte de abajo se funde con un desenfoque de la propia foto, título grande,
// ingredientes y botón "Cocinar" (abre el modo cocina).
function buildHomeCookCardHtml(rec) {
  const missing = getMissingIngredients(rec.ingredientes || []).length;
  const src = rec.imagen ? escapeHtml(rec.imagen) : '';
  const media = src
    ? `<img class="home-cook-img" src="${src}" alt="" loading="lazy" />
       <img class="home-cook-blur" src="${src}" alt="" loading="lazy" aria-hidden="true" />`
    : `<div class="home-cook-placeholder" aria-hidden="true">${iconHtml('🍽️')}</div>`;
  const desc = homeCardDescription(rec);
  return `
    <div class="home-cook-card ${src ? 'has-photo' : ''}" data-recipe-id="${rec.id}" role="button" tabindex="0">
      ${media}
      <div class="home-cook-shade" aria-hidden="true"></div>
      <span class="home-cook-pill ${missing === 0 ? 'is-ready' : ''}">
        ${escapeHtml(missing === 0 ? t('status_ready') : t('status_missing', missing))}
      </span>
      <div class="home-cook-content">
        <div class="home-cook-title">${escapeHtml(rec.nombre)}</div>
        ${desc ? `<div class="home-cook-desc">${escapeHtml(desc)}</div>` : ''}
        <button type="button" class="home-cook-btn" data-action="cook-now" data-recipe-id="${rec.id}">${escapeHtml(t('home_cook_btn'))}</button>
      </div>
    </div>
  `;
}

export async function renderHomeSections(recipes) {
  const greetingEl = document.getElementById('home-greeting');
  if (greetingEl) greetingEl.textContent = greetingText();

  const container = document.getElementById('home-sections');
  if (!container) return;
  const all = recipes || await getAllRecipes();

  if (all.length === 0) {
    container.innerHTML = `
      <div class="white-card empty-state-card home-empty-card">
        <h3 class="card-heading">${escapeHtml(t('home_empty_title'))}</h3>
        <p class="muted-text">${escapeHtml(t('home_empty_desc'))}</p>
        <div class="empty-state-actions">
          <button type="button" class="orange-btn" data-action="new-recipe">${escapeHtml(t('title_agregar'))}</button>
          <button type="button" class="chip" data-action="surprise">${escapeHtml(t('chip_surprise'))}</button>
        </div>
      </div>
    `;
    return;
  }

  // Con lo que tienes: las que menos ingredientes necesitan primero; a
  // igualdad, las más nuevas.
  const byMissing = all
    .map((rec) => ({ rec, missing: getMissingIngredients(rec.ingredientes || []).length }))
    .sort((a, b) => a.missing - b.missing || (b.rec.id || 0) - (a.rec.id || 0))
    .slice(0, HOME_CAROUSEL_MAX)
    .map((x) => x.rec);

  // Recientes: las abiertas hace poco y, si faltan, las últimas guardadas.
  // No repite las tarjetas que se ven en el carrusel sin deslizar.
  const visibleInCarousel = new Set(byMissing.slice(0, HOME_CAROUSEL_VISIBLE));
  const byId = new Map(all.map((r) => [String(r.id), r]));
  const recent = getRecentIds().map((id) => byId.get(id)).filter((r) => r && !visibleInCarousel.has(r));
  const newest = [...all].sort((a, b) => (b.id || 0) - (a.id || 0));
  for (const rec of newest) {
    if (recent.length >= HOME_RECENT_SHOWN) break;
    if (!recent.includes(rec) && !visibleInCarousel.has(rec)) recent.push(rec);
  }

  const cookTitle = state.pantry.length > 0 ? t('home_cook_now') : t('home_your_recipes');
  container.innerHTML = `
    <section class="home-section">
      <div class="catalog-group-title">${escapeHtml(cookTitle)}</div>
      <div class="home-deck" role="group" aria-roledescription="carrusel">
        <div class="home-deck-stack">
          ${byMissing.map(buildHomeCookCardHtml).join('')}
        </div>
        ${byMissing.length > 1 ? `<div class="home-deck-dots">${byMissing.map((r, i) => `<button type="button" class="home-deck-dot" aria-label="${i + 1}"></button>`).join('')}</div>` : ''}
      </div>
    </section>
    ${recent.length ? `
    <section class="home-section">
      <div class="catalog-group-title">${escapeHtml(t('home_recent'))}</div>
      <div class="catalog-group-items">
        ${recent.slice(0, HOME_RECENT_SHOWN).map((r) => buildUnifiedRecipeRowHtml(r)).join('')}
      </div>
    </section>` : ''}
  `;
  initHomeDeck(container.querySelector('.home-deck'));
}

// Al volver a la app, el saludo se pone al día ("Buenas noches"…).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const greetingEl = document.getElementById('home-greeting');
    if (greetingEl) greetingEl.textContent = greetingText();
  }
});
