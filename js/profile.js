import { state } from './state.js?v=192';
import { t } from './i18n.js?v=192';
import { escapeHtml } from './utils.js?v=192';
import { iconHtml } from './icons.js?v=192';
import { ingredientsReady, getIngredient, suggestIngredients } from './ingredients.js?v=192';
import { switchTab } from './navigation.js?v=192';

// =========================================================
// PERFIL: se guarda solo en este iPhone (localStorage), sin cuenta.
//   nombre    → el saludo de Inicio
//   dietas    → ids de data/dietas.json (vegetariano, sin gluten…)
//   evitar    → ingredientes del diccionario que no le gustan
//   cocinas   → ids de categorías de cocina (data/categorias.json)
// Buscar oculta las recetas de Foodie que no encajan con dietas y evitar, y
// pone primero las de sus cocinas favoritas. Las recetas propias nunca se
// ocultan. Cada cambio avisa con el evento «foodie-profile».
// =========================================================

const KEY = 'foodie_profile';
const EMPTY = { nombre: '', dietas: [], evitar: [], cocinas: [] };

export function getProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    return p && typeof p === 'object' ? { ...EMPTY, ...p } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
  window.dispatchEvent(new CustomEvent('foodie-profile'));
  renderProfileSummary();
}

// Combina un perfil de una copia de seguridad con el actual: el nombre actual
// se queda si ya hay uno; las listas se unen. Devuelve si cambió algo.
export function mergeProfile(incoming) {
  const p = getProfile();
  const before = JSON.stringify(p);
  const list = (x) => (Array.isArray(x) ? x.filter((v) => typeof v === 'string') : []);
  if (!p.nombre && typeof incoming.nombre === 'string') p.nombre = incoming.nombre.trim().slice(0, 30);
  for (const k of ['dietas', 'evitar', 'cocinas']) p[k] = [...new Set([...p[k], ...list(incoming[k])])];
  if (JSON.stringify(p) === before) return false;
  saveProfile(p);
  renderProfilePage();
  return true;
}

function update(fn) {
  const p = getProfile();
  fn(p);
  saveProfile(p);
}

// ----- Datos: dietas y cocinas -----
let dietsPromise = null;
function loadDiets() {
  if (!dietsPromise) {
    dietsPromise = fetch(new URL('../data/dietas.json?v=192', import.meta.url))
      .then((r) => r.json()).then((d) => d.dietas || [])
      .catch(() => { dietsPromise = null; return []; });
  }
  return dietsPromise;
}

let cuisinesPromise = null;
function loadCuisines() {
  if (!cuisinesPromise) {
    cuisinesPromise = fetch(new URL('../data/categorias.json?v=192', import.meta.url))
      .then((r) => r.json())
      .then((d) => (d.grupos || []).find((g) => g.id === 'cocina')?.categorias || [])
      .catch(() => { cuisinesPromise = null; return []; });
  }
  return cuisinesPromise;
}

const label = (x) => (state.currentLang === 'en' ? x.en : x.es) || x.es;

// Función que dice si una receta (sus «facets»: family y cats de sus
// ingredientes, y cocina) encaja con el perfil, y cuánto le gusta su cocina.
export async function getProfileMatcher() {
  const p = getProfile();
  const [diets, cuisines] = await Promise.all([loadDiets(), loadCuisines()]);
  const rules = diets.filter((d) => p.dietas.includes(d.id));
  const avoid = new Set(p.evitar);
  const favCocinas = new Set(cuisines.filter((c) => p.cocinas.includes(c.id)).flatMap((c) => c.regla?.cocina || []));
  return {
    fits(f) {
      for (const id of f.family) {
        if (avoid.has(id)) return false;
        for (const d of rules) {
          if (d.permitidos?.includes(id)) continue;
          if (d.ingredientes?.includes(id)) return false;
          if (d.categorias?.includes(getIngredient(id)?.cat)) return false;
        }
      }
      return true;
    },
    isFavorite: (cocina) => favCocinas.has(cocina),
    favoriteCategories: new Set(p.cocinas),
  };
}

// ----- Avatar, nombre y filas de «Mis gustos» -----
const ingName = (id) => {
  const ing = getIngredient(id);
  const name = ing ? (state.currentLang === 'en' ? ing.en : ing.es) : id;
  return name.charAt(0).toLocaleUpperCase() + name.slice(1);
};

export async function renderProfileSummary() {
  const p = getProfile();
  const initial = (p.nombre || '').trim().charAt(0).toLocaleUpperCase();
  document.querySelectorAll('[data-profile-avatar]').forEach((a) => {
    a.textContent = initial;
    a.classList.toggle('profile-avatar-empty', !initial);
  });
  const input = document.getElementById('profile-name');
  if (input && document.activeElement !== input) input.value = p.nombre;

  // Lo elegido, a la derecha de cada fila («Vegetariano, Sin gluten»).
  const [diets, cuisines] = await Promise.all([loadDiets(), loadCuisines(), ingredientsReady]);
  const values = {
    dietas: diets.filter((d) => p.dietas.includes(d.id)).map(label),
    evitar: p.evitar.map(ingName),
    cocinas: cuisines.filter((c) => p.cocinas.includes(c.id)).map(label),
  };
  for (const [kind, list] of Object.entries(values)) {
    const el = document.querySelector(`[data-pref-value="${kind}"]`);
    if (el) el.textContent = list.length ? list.join(', ') : t('profile_none');
  }
}

// ----- Páginas de cada gusto -----
let currentPref = null;
const PREF_TITLE = { dietas: 'profile_diets', evitar: 'profile_avoid', cocinas: 'profile_cuisines' };

async function renderPref() {
  const body = document.getElementById('pref-body');
  if (!body || !currentPref) return;
  const title = t(PREF_TITLE[currentPref]);
  document.getElementById('pref-title').textContent = title;
  document.getElementById('pref-nav-title').textContent = title;
  const [diets, cuisines] = await Promise.all([loadDiets(), loadCuisines(), ingredientsReady]);
  const p = getProfile();

  if (currentPref === 'dietas') {
    body.innerHTML = `
      <div class="settings-group">
        ${diets.map((d) => `
          <label class="settings-row">
            <span class="profile-emoji" aria-hidden="true">${iconHtml(d.emoji)}</span>
            <span class="settings-label">${escapeHtml(label(d))}</span>
            <input type="checkbox" switch class="profile-switch" data-diet="${escapeHtml(d.id)}" ${p.dietas.includes(d.id) ? 'checked' : ''}>
          </label>`).join('')}
      </div>
      <p class="settings-footnote">${escapeHtml(t('profile_diets_note'))}</p>`;
  } else if (currentPref === 'evitar') {
    const chips = p.evitar.map((id) => `
      <button type="button" class="profile-chip profile-chip-on" data-avoid-remove="${escapeHtml(id)}">
        <span>${escapeHtml(ingName(id))}</span><span class="profile-chip-x" aria-hidden="true">×</span></button>`).join('');
    body.innerHTML = `
      <div class="settings-group profile-avoid">
        <label class="settings-row profile-avoid-row">
          <input id="profile-avoid-input" class="profile-input" type="text" autocomplete="off" enterkeyhint="done"
            placeholder="${escapeHtml(t('profile_avoid_ph'))}">
        </label>
        <div id="profile-avoid-suggest"></div>
      </div>
      ${chips ? `<div class="profile-chips profile-avoid-list">${chips}</div>` : ''}
      <p class="settings-footnote">${escapeHtml(t('profile_avoid_note'))}</p>`;
  } else {
    body.innerHTML = `
      <div class="profile-chips profile-cuisines">
        ${cuisines.map((c) => `
          <button type="button" class="profile-chip ${p.cocinas.includes(c.id) ? 'profile-chip-on' : ''}" data-cuisine="${escapeHtml(c.id)}" aria-pressed="${p.cocinas.includes(c.id)}">
            <span class="profile-chip-emoji" aria-hidden="true">${iconHtml(c.emoji)}</span><span>${escapeHtml(label(c))}</span>
          </button>`).join('')}
      </div>
      <p class="settings-footnote">${escapeHtml(t('profile_cuisines_note'))}</p>`;
  }
}

function openPref(kind) {
  currentPref = kind;
  renderPref();
  switchTab('preferencia');
}

// Al cambiar de idioma o importar una copia.
export function renderProfilePage() {
  renderProfileSummary();
  renderPref();
}

function renderAvoidSuggestions(text) {
  const box = document.getElementById('profile-avoid-suggest');
  if (!box) return;
  const taken = new Set(getProfile().evitar);
  const list = suggestIngredients(text, state.currentLang, 6).filter((s) => !taken.has(s.id));
  box.innerHTML = list.map((s) => `
    <button type="button" class="settings-row settings-row-button profile-suggest" data-avoid-add="${escapeHtml(s.id)}">
      <span class="profile-emoji" aria-hidden="true">${iconHtml(s.emoji)}</span>
      <span class="settings-label">${escapeHtml(s.name)}</span>
    </button>`).join('');
}

export function initProfile() {
  renderProfileSummary();

  // Nombre: se escribe directamente bajo el avatar.
  const nameInput = document.getElementById('profile-name');
  let nameTimer;
  nameInput?.addEventListener('input', () => {
    clearTimeout(nameTimer);
    const value = nameInput.value.trim();
    nameTimer = setTimeout(() => update((p) => { p.nombre = value; }), 250);
  });
  nameInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur(); });

  document.querySelectorAll('[data-pref]').forEach((row) => {
    row.addEventListener('click', () => openPref(row.dataset.pref));
  });

  const body = document.getElementById('pref-body');
  if (!body) return;

  body.addEventListener('input', (e) => {
    if (e.target.id === 'profile-avoid-input') renderAvoidSuggestions(e.target.value);
  });

  body.addEventListener('change', (e) => {
    const sw = e.target.closest('[data-diet]');
    if (!sw) return;
    update((p) => {
      p.dietas = p.dietas.filter((d) => d !== sw.dataset.diet);
      if (sw.checked) p.dietas.push(sw.dataset.diet);
    });
  });

  body.addEventListener('click', (e) => {
    const add = e.target.closest('[data-avoid-add]');
    const remove = e.target.closest('[data-avoid-remove]');
    const cuisine = e.target.closest('[data-cuisine]');
    if (add) {
      update((p) => { if (!p.evitar.includes(add.dataset.avoidAdd)) p.evitar.push(add.dataset.avoidAdd); });
      renderPref().then(() => document.getElementById('profile-avoid-input')?.focus());
    } else if (remove) {
      update((p) => { p.evitar = p.evitar.filter((id) => id !== remove.dataset.avoidRemove); });
      renderPref();
    } else if (cuisine) {
      const id = cuisine.dataset.cuisine;
      update((p) => {
        p.cocinas = p.cocinas.includes(id) ? p.cocinas.filter((c) => c !== id) : [...p.cocinas, id];
      });
      const on = getProfile().cocinas.includes(id);
      cuisine.classList.toggle('profile-chip-on', on);
      cuisine.setAttribute('aria-pressed', String(on));
    }
  });

  // Enter en «No me gusta»: añade la primera sugerencia.
  body.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.id !== 'profile-avoid-input') return;
    e.preventDefault();
    document.querySelector('#profile-avoid-suggest [data-avoid-add]')?.click();
  });
}
