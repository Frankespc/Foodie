import { state } from './state.js?v=190';
import { t } from './i18n.js?v=190';
import { escapeHtml } from './utils.js?v=190';
import { iconHtml } from './icons.js?v=190';
import { ingredientsReady, getIngredient, suggestIngredients } from './ingredients.js?v=190';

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
    dietsPromise = fetch(new URL('../data/dietas.json?v=190', import.meta.url))
      .then((r) => r.json()).then((d) => d.dietas || [])
      .catch(() => { dietsPromise = null; return []; });
  }
  return dietsPromise;
}

let cuisinesPromise = null;
function loadCuisines() {
  if (!cuisinesPromise) {
    cuisinesPromise = fetch(new URL('../data/categorias.json?v=190', import.meta.url))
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

// ----- Avatar y nombre -----
// Avatar (Inicio y cabecera del perfil) y nombre bajo el avatar.
export function renderProfileSummary() {
  const p = getProfile();
  const initial = (p.nombre || '').trim().charAt(0).toLocaleUpperCase();
  document.querySelectorAll('[data-profile-avatar]').forEach((a) => {
    a.textContent = initial;
    a.classList.toggle('profile-avatar-empty', !initial);
  });
  const name = document.getElementById('profile-hero-name');
  if (name) name.textContent = p.nombre.trim() || t('profile_setup');
}

// ----- Página Perfil -----
export async function renderProfilePage() {
  const body = document.getElementById('profile-body');
  if (!body) return;
  const [diets, cuisines] = await Promise.all([loadDiets(), loadCuisines(), ingredientsReady]);
  const p = getProfile();
  const avoidChips = p.evitar.map((id) => {
    const ing = getIngredient(id);
    const name = ing ? (state.currentLang === 'en' ? ing.en : ing.es) : id;
    return `<button type="button" class="profile-chip profile-chip-on" data-avoid-remove="${escapeHtml(id)}">
      <span>${escapeHtml(name.charAt(0).toLocaleUpperCase() + name.slice(1))}</span><span class="profile-chip-x" aria-hidden="true">×</span></button>`;
  }).join('');
  body.innerHTML = `
    <div class="settings-group-title">${escapeHtml(t('profile_name'))}</div>
    <div class="settings-group">
      <label class="settings-row">
        <input id="profile-name" class="profile-input" type="text" maxlength="30" autocomplete="given-name"
          placeholder="${escapeHtml(t('profile_name_ph'))}" value="${escapeHtml(p.nombre)}">
      </label>
    </div>
    <p class="settings-footnote">${escapeHtml(t('profile_name_note'))}</p>

    <div class="settings-group-title">${escapeHtml(t('profile_diets'))}</div>
    <div class="settings-group">
      ${diets.map((d) => `
        <label class="settings-row">
          <span class="profile-emoji" aria-hidden="true">${iconHtml(d.emoji)}</span>
          <span class="settings-label">${escapeHtml(label(d))}</span>
          <input type="checkbox" switch class="profile-switch" data-diet="${escapeHtml(d.id)}" ${p.dietas.includes(d.id) ? 'checked' : ''}>
        </label>`).join('')}
    </div>
    <p class="settings-footnote">${escapeHtml(t('profile_diets_note'))}</p>

    <div class="settings-group-title">${escapeHtml(t('profile_avoid'))}</div>
    <div class="settings-group profile-avoid">
      ${avoidChips ? `<div class="profile-chips">${avoidChips}</div>` : ''}
      <label class="settings-row profile-avoid-row">
        <input id="profile-avoid-input" class="profile-input" type="text" autocomplete="off" enterkeyhint="done"
          placeholder="${escapeHtml(t('profile_avoid_ph'))}">
      </label>
      <div id="profile-avoid-suggest"></div>
    </div>
    <p class="settings-footnote">${escapeHtml(t('profile_avoid_note'))}</p>

    <div class="settings-group-title">${escapeHtml(t('profile_cuisines'))}</div>
    <div class="profile-chips profile-cuisines">
      ${cuisines.map((c) => `
        <button type="button" class="profile-chip ${p.cocinas.includes(c.id) ? 'profile-chip-on' : ''}" data-cuisine="${escapeHtml(c.id)}" aria-pressed="${p.cocinas.includes(c.id)}">
          <span class="profile-chip-emoji" aria-hidden="true">${iconHtml(c.emoji)}</span><span>${escapeHtml(label(c))}</span>
        </button>`).join('')}
    </div>
    <p class="settings-footnote">${escapeHtml(t('profile_cuisines_note'))} ${escapeHtml(t('profile_private'))}</p>`;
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
  renderProfilePage();
  const body = document.getElementById('profile-body');
  if (!body) return;

  let nameTimer;
  body.addEventListener('input', (e) => {
    if (e.target.id === 'profile-name') {
      clearTimeout(nameTimer);
      const value = e.target.value.trim();
      nameTimer = setTimeout(() => update((p) => { p.nombre = value; }), 250);
    } else if (e.target.id === 'profile-avoid-input') {
      renderAvoidSuggestions(e.target.value);
    }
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
      renderProfilePage().then(() => document.getElementById('profile-avoid-input')?.focus());
    } else if (remove) {
      update((p) => { p.evitar = p.evitar.filter((id) => id !== remove.dataset.avoidRemove); });
      renderProfilePage();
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
