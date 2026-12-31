import { state } from './state.js?v=266';
import { normalizeText, currentMeal } from './utils.js?v=266';
import { getAllRecipes } from './db.js?v=266';
import { getMissingIngredients } from './pantry.js?v=266';
import { ingredientsReady } from './ingredients.js?v=266';
import { ingredientLines } from './organizer.js?v=266';
import { getFoodieRecipes } from './foodie-recipes.js?v=266';
import { getProfileMatcher } from './profile.js?v=266';
import { facetsOf } from './search-view.js?v=266';

// =========================================================
// QUÉ TOCA AHORA: puntúa tus recetas y las del recetario de Foodie según el
// momento del día, lo que tienes en Groceries, tus cocinas favoritas y tu
// perfil. Lo usan Sorpréndeme (elige al azar, con estos pesos) y la carta
// «Hoy toca» de Inicio (las mejores, en orden). Sin internet, al instante.
// =========================================================

// Lo que se sabe de cada receta para elegirla y explicar por qué salió.
export function describe(rec, meal, matcher) {
  const f = facetsOf(rec);
  const total = ingredientLines(rec.ingredientes || []).length;
  const missing = getMissingIngredients(rec.ingredientes || []).length;
  return {
    rec,
    fits: matcher.fits(f),
    forMeal: f.momento.includes(meal),
    otherMeal: f.momento.length > 0 && !f.momento.includes(meal),
    total,
    missing,
    have: Math.max(0, total - missing),
    minutes: f.minutes,
    favorite: !!f.cocina && matcher.isFavorite(f.cocina),
  };
}

export function weightOf(d) {
  let w = 1;
  if (d.forMeal) w *= 3;
  else if (d.otherMeal) w *= 0.4;
  // Con algo en Groceries, cuanto más tengas de la receta, más pesa
  if (state.pantry.length && d.total) w *= 0.5 + 2.5 * (d.have / d.total);
  if (d.favorite) w *= 1.5;
  return w;
}

// El momento con el que se eligió la última vez (el póster lo dice).
let lastMeal = '';
export function mealNow() {
  const now = currentMeal();
  return now === 'snack' && lastMeal === 'cena' ? 'cena' : now;
}

// Todas las candidatas, ya descritas. Las de Foodie que guardaste cuentan
// como tuyas (no salen dos veces). El perfil manda; si nada encaja, mejor
// algo que nada.
export async function describeAll() {
  const [own, foodie, matcher] = await Promise.all([getAllRecipes(), getFoodieRecipes().catch(() => []), getProfileMatcher(), ingredientsReady]);
  const saved = new Set(own.map((r) => r.sourceId).filter(Boolean));
  const names = new Set(own.map((r) => normalizeText(r.nombre || '')));
  const pool = [...own, ...foodie.filter((r) => !saved.has(r.id) && !names.has(normalizeText(r.nombre || '')))];
  // A la hora del snack, si ninguna receta es de snack, se piensa ya en la
  // cena: mejor «Para la cena» que una lasaña «para el snack».
  let meal = currentMeal();
  if (meal === 'snack' && !pool.some((r) => [].concat(r.momento || []).includes('snack'))) meal = 'cena';
  lastMeal = meal;
  const all = pool.map((rec) => describe(rec, meal, matcher));
  const allowed = all.filter((d) => d.fits);
  return { meal, list: allowed.length ? allowed : all };
}

// Las mejores para ahora, en orden. A igual puntuación, primero las tuyas.
export async function rankForNow() {
  const { list } = await describeAll();
  return list
    .map((d) => ({ ...d, weight: weightOf(d) }))
    .sort((a, b) => (b.weight - a.weight) || (Number(!!a.rec.isFoodie) - Number(!!b.rec.isFoodie)));
}
