import { state } from './state.js?v=220';
import { t } from './i18n.js?v=220';
import { getProfile } from './profile.js?v=220';
import { escapeHtml, currentMeal } from './utils.js?v=220';
import { iconHtml, dishEmoji } from './icons.js?v=220';
import { getAllRecipes } from './db.js?v=220';
import { getMissingIngredients } from './pantry.js?v=220';
import { buildUnifiedRecipeRowHtml } from './recipes.js?v=220';
import { initHomeDeck } from './home-deck.js?v=220';
import { rankForNow } from './suggest.js?v=220';

// =========================================================
// HOME: saludo, "Con lo que tienes" y "Recientes"
// Todo sale de tus recetas y Groceries: sin internet, al instante.
// =========================================================
const RECENT_KEY = 'foodie_recent';
const RECENT_MAX = 5;
const HOME_RECENT_SHOWN = 3;
const HOME_CAROUSEL_MAX = 5; // cartas de «Hoy toca»
const HOME_HAVE_SHOWN = 4; // filas de «Con lo que tienes»
const HOME_HAVE_MAX_MISSING = 2; // «les falta poco»: 2 ingredientes como mucho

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

// Carta del mazo «Con lo que tienes», como un pequeño póster: fondo naranja,
// el nombre en letra de titular (la última palabra en claro), el plato por
// delante de las letras (su foto, o su icono 3D), los datos, «Cocinar» (abre
// el modo cocina) y el 🎲 para otra idea.
function buildHomeCookCardHtml(rec) {
  const missing = getMissingIngredients(rec.ingredientes || []).length;
  const src = rec.imagen ? escapeHtml(rec.imagen) : '';
  const media = src
    ? `<div class="home-cook-photo"><img class="home-cook-img" src="${src}" alt="" loading="lazy" /></div>`
    : `<div class="home-cook-placeholder" aria-hidden="true">${iconHtml(dishEmoji(rec), { large: true })}</div>`;
  const words = String(rec.nombre || '').trim().split(/\s+/);
  const last = words.pop() || '';
  const titleHtml = `${escapeHtml(words.join(' '))}${words.length ? ' ' : ''}<em>${escapeHtml(last)}</em>`;
  const facts = [rec.prepTime || rec.cookTime, rec.servings].filter(Boolean).join(' · ');
  const hungry = escapeHtml(t('poster_hungry'));
  // Tuyas: data-recipe-id; del recetario de Foodie: data-foodie-id (main.js)
  const idAttr = String(rec.id).startsWith('foodie:') ? `data-foodie-id="${escapeHtml(rec.id)}"` : `data-recipe-id="${rec.id}"`;
  return `
    <div class="home-cook-card ${src ? 'has-photo' : ''}" ${idAttr} role="button" tabindex="0">
      <div class="home-cook-pattern" aria-hidden="true">${hungry} · FOODIE · ${hungry}<br>FOODIE · ${hungry} · FOODIE</div>
      <span class="home-cook-pill ${missing === 0 ? 'is-ready' : ''}">
        <span><span class="home-cook-meal">${escapeHtml(t(`surprise_for_${currentMeal()}`))}</span> · ${escapeHtml(missing === 0 ? t('poster_have_all') : t('poster_missing', missing))}</span>
      </span>
      <div class="home-cook-title">${titleHtml}</div>
      ${media}
      <div class="home-cook-content">
        ${facts ? `<div class="home-cook-facts">${escapeHtml(facts)}</div>` : ''}
        <div class="home-cook-actions">
          <button type="button" class="home-cook-btn" data-action="cook-now" ${idAttr}>
            <span class="home-cook-btn-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 13h12M7 13c0 3 2.2 5 5 5s5-2 5-5M9 9c0-1 .8-1.5.8-2.5S9 5 9 4M13 9c0-1 .8-1.5.8-2.5S13 5 13 4"/></svg></span>
            <span class="home-cook-btn-label">${escapeHtml(t('home_cook_btn'))}</span>
            <svg class="home-cook-btn-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
          </button>
          <button type="button" class="home-cook-dice" data-action="surprise" aria-label="${escapeHtml(t('chip_surprise'))}"><span class="surprise-dice" aria-hidden="true">🎲</span></button>
        </div>
      </div>
    </div>
  `;
}

// Inicio: «Hoy toca» (las mejores para ahora, de tus recetas y del recetario
// de Foodie), «Con lo que tienes» (listas o casi, sin repetir) y «Recientes».
let homeRenderId = 0;
export async function renderHomeSections(recipes) {
  const greetingEl = document.getElementById('home-greeting');
  if (greetingEl) greetingEl.textContent = greetingText();

  const container = document.getElementById('home-sections');
  if (!container) return;
  const renderId = ++homeRenderId;
  const [all, ranked] = await Promise.all([recipes || getAllRecipes(), rankForNow().catch(() => [])]);
  if (renderId !== homeRenderId) return; // ya hay otra más nueva

  // Los chips (index.html, pantry.js) van debajo del póster: antes de
  // rehacer las secciones se sacan, para no perderlos, y luego se ponen en
  // su hueco.
  const chipsRow = document.querySelector('#view-home .home-chips-row');
  if (chipsRow && container.contains(chipsRow)) container.before(chipsRow);

  const invite = `
      <div class="white-card empty-state-card home-empty-card">
        <h3 class="card-heading">${escapeHtml(t('home_empty_title'))}</h3>
        <p class="muted-text">${escapeHtml(t('home_empty_desc'))}</p>
        <div class="empty-state-actions">
          <button type="button" class="orange-btn" data-action="new-recipe">${escapeHtml(t('title_agregar'))}</button>
          <button type="button" class="chip" data-action="surprise">${escapeHtml(t('chip_surprise'))}</button>
        </div>
      </div>`;
  if (!ranked.length) {
    container.innerHTML = invite;
    return;
  }

  // Hoy toca: las mejores para ahora (momento del día, lo que tienes, tus
  // cocinas favoritas, tu perfil). Ver suggest.js.
  const today = ranked.slice(0, HOME_CAROUSEL_MAX).map((d) => d.rec);
  const shown = new Set(today.map((r) => String(r.id)));

  // Con lo que tienes: listas o a las que les falta poco, sin repetir las de
  // «Hoy toca». Solo con algo en Groceries.
  const have = state.pantry.length
    ? ranked
      .filter((d) => !shown.has(String(d.rec.id)) && d.have > 0 && d.missing <= HOME_HAVE_MAX_MISSING)
      .sort((a, b) => (a.missing - b.missing) || (b.weight - a.weight))
      .slice(0, HOME_HAVE_SHOWN)
      .map((d) => d.rec)
    : [];
  have.forEach((r) => shown.add(String(r.id)));

  // Recientes: tus recetas abiertas hace poco y, si faltan, las últimas
  // guardadas. Sin repetir la carta de delante ni «Con lo que tienes».
  const front = String(today[0]?.id);
  const skip = (r) => String(r.id) === front || have.includes(r);
  const byId = new Map(all.map((r) => [String(r.id), r]));
  const recent = getRecentIds().map((id) => byId.get(id)).filter((r) => r && !skip(r));
  const newest = [...all].sort((a, b) => (b.id || 0) - (a.id || 0));
  for (const rec of newest) {
    if (recent.length >= HOME_RECENT_SHOWN) break;
    if (!recent.includes(rec) && !skip(rec)) recent.push(rec);
  }

  const section = (title, rows) => rows.length ? `
    <section class="home-section">
      <div class="catalog-group-title">${escapeHtml(title)}</div>
      <div class="catalog-group-items">
        ${rows.map((r) => buildUnifiedRecipeRowHtml(r)).join('')}
      </div>
    </section>` : '';

  container.innerHTML = `
    <section class="home-section">
      <div class="home-deck" role="group" aria-roledescription="carrusel" aria-label="${escapeHtml(t('home_today'))}">
        <div class="home-deck-stack">
          ${today.map(buildHomeCookCardHtml).join('')}
        </div>
        ${today.length > 1 ? `<div class="home-deck-dots">${today.map((r, i) => `<button type="button" class="home-deck-dot" aria-label="${i + 1}"></button>`).join('')}</div>` : ''}
      </div>
    </section>
    <div class="home-chips-slot"></div>
    ${section(t('home_have'), have)}
    ${section(t('home_recent'), recent.slice(0, HOME_RECENT_SHOWN))}
    ${all.length ? '' : invite}
  `;
  if (chipsRow) container.querySelector('.home-chips-slot')?.replaceWith(chipsRow);
  initHomeDeck(container.querySelector('.home-deck'));
  fitPosterTitles(container);
}

// El nombre de la carta, lo más grande posible: como mucho 3 líneas y sin
// cortar ninguna palabra. Espera a la letra de titular para medir bien.
const POSTER_TITLE_MAX = 64;
const POSTER_TITLE_MIN = 30;
const POSTER_TITLE_LINES = 3;
function fitPosterTitles(root) {
  const fit = () => root.querySelectorAll('.home-cook-title').forEach((el) => {
    let size = POSTER_TITLE_MAX;
    el.style.fontSize = `${size}px`;
    const tooBig = () => el.scrollWidth > el.clientWidth + 1
      || el.offsetHeight > size * 0.92 * POSTER_TITLE_LINES + 2;
    while (size > POSTER_TITLE_MIN && tooBig()) {
      size -= 2;
      el.style.fontSize = `${size}px`;
    }
  });
  fit();
  document.fonts?.load(`400 ${POSTER_TITLE_MAX}px "Foodie Display"`).then(fit).catch(() => {});
}

window.addEventListener('resize', () => {
  const sections = document.getElementById('home-sections');
  if (sections) fitPosterTitles(sections);
});

// Al volver a la app, el saludo y el momento de la carta se ponen al día
// ("Buenas noches", "Para la cena"…).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const greetingEl = document.getElementById('home-greeting');
    if (greetingEl) greetingEl.textContent = greetingText();
    const meal = t(`surprise_for_${currentMeal()}`);
    document.querySelectorAll('.home-cook-meal').forEach((el) => { el.textContent = meal; });
  }
});
