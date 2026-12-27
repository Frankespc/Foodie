import { state } from './state.js?v=209';
import { t } from './i18n.js?v=209';
import { normalizeText, showToast } from './utils.js?v=209';
import { getAllRecipes } from './db.js?v=209';
import { getMissingIngredients } from './pantry.js?v=209';
import { ingredientsReady } from './ingredients.js?v=209';
import { ingredientLines } from './organizer.js?v=209';
import { getFoodieRecipes, loadFoodieRecipe } from './foodie-recipes.js?v=209';
import { getProfileMatcher } from './profile.js?v=209';
import { facetsOf } from './search-view.js?v=209';
import { openRecipeDetail, openRecipeDetailObject } from './recipe-detail.js?v=209';

// =========================================================
// SORPRÉNDEME: elige una receta al instante y sin internet, entre todo el
// recetario de Foodie (crezca lo que crezca) y tus recetas. No es al azar
// del todo: pesan más las que encajan con la hora, las que puedes hacer con
// lo que tienes y las de tus cocinas favoritas; respeta tu perfil (dieta y
// lo que no te gusta) y no repite las últimas sorpresas.
// =========================================================
const RECENT_KEY = 'foodie_surprise_recent';
const RECENT_MAX = 12;
const DICE_MS = 550; // lo que tarda el dado en girar

function currentMeal(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 11) return 'desayuno';
  if (h >= 11 && h < 17) return 'comida';
  return 'cena';
}

function getRecent() {
  try { return (JSON.parse(localStorage.getItem(RECENT_KEY)) || []).map(String); } catch { return []; }
}

function remember(id) {
  const ids = [String(id), ...getRecent().filter((x) => x !== String(id))].slice(0, RECENT_MAX);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(ids)); } catch {} // solo evita repetir
}

// Lo que se sabe de cada receta para elegirla y explicar por qué salió.
function describe(rec, meal, matcher) {
  const f = facetsOf(rec);
  const total = ingredientLines(rec.ingredientes || []).length;
  const missing = getMissingIngredients(rec.ingredientes || []).length;
  return {
    rec,
    fits: matcher.fits(f),
    forMeal: f.momento.includes(meal),
    otherMeal: f.momento.length > 0 && !f.momento.includes(meal),
    total,
    have: Math.max(0, total - missing),
    minutes: f.minutes,
    favorite: !!f.cocina && matcher.isFavorite(f.cocina),
  };
}

function weightOf(d) {
  let w = 1;
  if (d.forMeal) w *= 3;
  else if (d.otherMeal) w *= 0.4;
  // Con algo en Groceries, cuanto más tengas de la receta, más pesa
  if (state.pantry.length && d.total) w *= 0.5 + 2.5 * (d.have / d.total);
  if (d.favorite) w *= 1.5;
  return w;
}

function pickWeighted(list) {
  const total = list.reduce((s, d) => s + weightOf(d), 0);
  let r = Math.random() * total;
  for (const d of list) {
    r -= weightOf(d);
    if (r <= 0) return d;
  }
  return list[list.length - 1];
}

// 25 → «25 min»; 170 → «2 h 50 min»
function duration(n) {
  const h = Math.floor(n / 60);
  const m = n % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

// «Para la cena · Tienes 5 de 7 ingredientes · 25 min»
function hintOf(d, meal) {
  const parts = [];
  if (d.forMeal) parts.push(t(`surprise_for_${meal}`));
  if (state.pantry.length && d.total && d.have > 0) {
    parts.push(d.have === d.total ? t('surprise_have_all') : t('surprise_have', d.have, d.total));
  }
  if (d.minutes) parts.push(duration(d.minutes));
  if (d.favorite && parts.length < 3) parts.push(t('surprise_favorite'));
  return [t('surprise_label'), ...parts].join(' · ');
}

async function pickSurprise() {
  const [own, foodie, matcher] = await Promise.all([getAllRecipes(), getFoodieRecipes(), getProfileMatcher(), ingredientsReady]);
  // Las de Foodie que ya guardaste cuentan como tuyas (no salen dos veces)
  const saved = new Set(own.map((r) => r.sourceId).filter(Boolean));
  const names = new Set(own.map((r) => normalizeText(r.nombre || '')));
  const pool = [...own, ...foodie.filter((r) => !saved.has(r.id) && !names.has(normalizeText(r.nombre || '')))];
  if (!pool.length) return null;

  const meal = currentMeal();
  const all = pool.map((rec) => describe(rec, meal, matcher));
  // El perfil manda; si nada encaja, mejor algo que nada
  const allowed = all.filter((d) => d.fits);
  let candidates = allowed.length ? allowed : all;
  const recent = new Set(getRecent());
  const fresh = candidates.filter((d) => !recent.has(String(d.rec.id)));
  if (fresh.length) candidates = fresh;

  const d = pickWeighted(candidates);
  remember(d.rec.id);
  return { rec: d.rec, hint: hintOf(d, meal) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let busy = false;

export async function surpriseRecipe() {
  if (busy) return;
  busy = true;
  const buttons = [...document.querySelectorAll('[data-action="surprise"]')];
  buttons.forEach((b) => b.classList.add('is-rolling'));
  try {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    await sleep(reduced ? 0 : DICE_MS);
    // Sin conexión, una receta de Foodie que nunca abriste no se puede
    // descargar: se prueba con otra.
    for (let attempt = 0; attempt < 5; attempt++) {
      const choice = await pickSurprise();
      if (!choice) break;
      if (String(choice.rec.id).startsWith('foodie:')) {
        const full = await loadFoodieRecipe(choice.rec.id);
        if (!full) continue;
        state.surpriseHint = choice.hint; // la receta lo enseña al abrirse
        openRecipeDetailObject(full);
      } else {
        state.surpriseHint = choice.hint;
        await openRecipeDetail(choice.rec.id);
      }
      return;
    }
    showToast(t('toast_surprise_fail'));
  } finally {
    buttons.forEach((b) => b.classList.remove('is-rolling'));
    busy = false;
  }
}
