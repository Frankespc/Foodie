// Página de una receta: raciones, ingredientes, modo cocina, guardar,
// borrar y compartir.
import { state } from './state.js?v=282';
import { t } from './i18n.js?v=282';
import { escapeHtml, normalizeText, splitStepsIntoLines, showToast, IS_APPLE_DEVICE, minutesOf, formatMinutes, cuisineLabel } from './utils.js?v=282';
import { getAllRecipes, getRecipeById, addRecipeToDB, deleteRecipeFromDB } from './db.js?v=282';
import { hasIngredient, getMissingIngredients } from './pantry.js?v=282';
import { switchTab, goBack } from './navigation.js?v=282';
import { openCookingOverlay, closeCookingOverlay } from './cooking.js?v=282';
import { utensilsOfRecipe } from './utensils.js?v=282';
import { ingredientsOnlyInSteps } from './ingredients.js?v=282';
import { ingredientLines, isSectionLine } from './organizer.js?v=282';
import { parseQuantity, scaleLine, formatAmount } from './measures.js?v=282';
import { prepareRecipe, needsPreparing } from './pipeline.js?v=282';
import { stripPreparation } from './cleaner.js?v=282';
import { POSTER_PLACEHOLDER_HTML, displayIntro, refreshAll } from './recipes.js?v=282';
import { rememberRecent, renderHomeSections } from './home.js?v=282';
import { buildShareUrl } from './share.js?v=282';

let screenWakeLock = null;

// Nombre del sitio de donde viene la foto, sacado de su enlace.
function photoSourceName(url) {
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  if (/flickr\.com$/.test(host)) return 'Flickr';
  if (/unsplash\.com$/.test(host)) return 'Unsplash';
  if (/pexels\.com$/.test(host)) return 'Pexels';
  return 'Wikimedia Commons';
}

async function updateScreenWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    if (state.isCookingMode && document.visibilityState === 'visible') {
      if (!screenWakeLock) {
        screenWakeLock = await navigator.wakeLock.request('screen');
        screenWakeLock.addEventListener('release', () => { screenWakeLock = null; });
      }
    } else if (screenWakeLock) {
      await screenWakeLock.release();
      screenWakeLock = null;
    }
  } catch {
    screenWakeLock = null;
  }
}

// El sistema suelta el bloqueo al salir de la app: se pide otra vez al volver.
document.addEventListener('visibilitychange', updateScreenWakeLock);

// El modo cocina se abre a pantalla completa encima de la receta (cooking.js)
// y mantiene la pantalla encendida mientras está abierto.
export function setCookingModeState(active) {
  state.isCookingMode = Boolean(active) && Boolean(state.currentDetailRecipe);
  if (state.isCookingMode) {
    // Con las cantidades ajustadas a las raciones elegidas.
    openCookingOverlay({ ...state.currentDetailRecipe, ingredientes: currentDetailIngredients() }, () => setCookingModeState(false));
  } else {
    closeCookingOverlay();
  }
  updateScreenWakeLock();
}

export function toggleCookingMode() {
  setCookingModeState(!state.isCookingMode);
}

export async function openRecipeDetail(id) {
  const rec = await getRecipeById(id);
  if (rec) openRecipeDetailObject(rec);
}

// ----- Ajustar raciones -----
// La receta abierta se puede cocinar para más o menos personas: − / + junto
// a «Ingredientes». Si dice para cuántas es («4 porciones»), se cuenta en
// porciones; si no, se multiplica (×½, ×2…). No se guarda: cada vez que se
// abre una receta empieza en sus raciones de siempre.
const SERVING_FACTORS = [0.5, 1, 1.5, 2, 3, 4];
let servingsChoice = null; // porciones elegidas, o el factor si no hay base
let showOriginal = false; // «Ver original»: las líneas tal como llegaron

function servingsBase(rec) {
  const m = String(rec?.servings || '').match(/\d+(?:[.,]\d+)?/);
  const n = m ? Number(m[0].replace(',', '.')) : 0;
  return n > 0 && n <= 100 ? n : null;
}

function servingsFactor(rec) {
  const base = servingsBase(rec);
  if (servingsChoice === null) return 1;
  return base ? servingsChoice / base : servingsChoice;
}

// Ingredientes de la receta abierta con las cantidades ajustadas.
export function currentDetailIngredients() {
  const rec = state.currentDetailRecipe;
  const factor = servingsFactor(rec);
  const lines = showOriginal && rec?.ingredientesOriginal ? rec.ingredientesOriginal : rec?.ingredientes;
  return (lines || []).map((l) => scaleLine(l, factor, state.currentLang));
}

function servingsLabel(rec) {
  const base = servingsBase(rec);
  if (base) {
    const n = servingsChoice ?? base;
    const text = String(rec.servings).trim();
    // «4 porciones» → «6 porciones», «6 tacos» → «9 tacos», «4» → «4 porciones»
    return /^\d+([.,]\d+)?$/.test(text)
      ? t('detail_servings', n)
      : text.replace(/\d+(?:[.,]\d+)?(?:\s*[-–a]\s*\d+(?:[.,]\d+)?)?/, String(n));
  }
  return `×${formatAmount(servingsChoice ?? 1, null, state.currentLang)}`;
}

export function changeServings(delta) {
  const rec = state.currentDetailRecipe;
  if (!rec) return;
  const base = servingsBase(rec);
  if (base) {
    const now = servingsChoice ?? base;
    servingsChoice = Math.min(99, Math.max(1, Math.round(now) + delta));
  } else {
    const i = SERVING_FACTORS.indexOf(servingsChoice ?? 1);
    servingsChoice = SERVING_FACTORS[Math.min(SERVING_FACTORS.length - 1, Math.max(0, i + delta))];
  }
  renderDetailIngredients(rec);
}

// Alterna entre los ingredientes ordenados por el limpiador y el original.
// Tras cambiar Groceries («Ya los tengo»): se vuelve a pintar la receta.
export function refreshDetailIngredients() {
  if (state.currentDetailRecipe) renderDetailIngredients(state.currentDetailRecipe);
}

export function toggleOriginalIngredients() {
  const rec = state.currentDetailRecipe;
  if (!rec?.ingredientesOriginal) return;
  showOriginal = !showOriginal;
  renderDetailIngredients(rec);
}

// «Te falta», ingredientes (con las cantidades ajustadas) y utensilios.
function renderDetailIngredients(rec) {
  const lines = currentDetailIngredients();
  const missing = getMissingIngredients(lines);

  // Bajo el título «Ingredientes», para verlo de entrada. Cuáles faltan ya se ve en la
  // lista (en naranja): aquí solo cuántos y «Ya los tengo» para añadirlos a
  // Groceries de un toque.
  const statusHtml = missing.length === 0
      ? `<div class="detail-ready-line"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>${escapeHtml(t('detail_have_all'))}</div>`
      : `
        <div class="detail-missing-line">
          <span>${escapeHtml(t('status_missing', missing.length))}</span>
          <button type="button" class="detail-have-btn" data-action="have-missing">${escapeHtml(t('btn_have_missing'))}</button>
        </div>
        ${IS_APPLE_DEVICE ? `<button type="button" class="btn-send-missing" data-action="send-missing">${escapeHtml(t('btn_send_missing', missing.length))}</button>` : ''}
      `;

  const ingsEl = document.getElementById('detail-rec-ings');
  if (ingsEl) {
    // Cada título de sección («Para la salsa:») abre un grupo; las líneas que
    // solo nombran utensilios van en su propia sección.
    // Un ingrediente por fila: el ingrediente (sin cómo se prepara, que queda
    // para el modo cocina) y su cantidad. Lo que falta lleva un punto y el
    // nombre en naranja.
    const tag = (ing) => {
      const have = hasIngredient(ing);
      const { name, measure } = splitNameMeasure(ing);
      return `<div class="ing-row ing-tag ${have ? 'have' : 'need'}"${have ? '' : ` aria-label="${escapeHtml(`${name}, ${t('ing_need')}`)}"`}>
        ${have ? '' : '<span class="ing-row-dot" aria-hidden="true"></span>'}
        <span class="ing-row-text">${escapeHtml(capitalize(stripPreparation(name)))}</span>
        ${measure ? `<span class="ing-row-measure">${escapeHtml(measure)}</span>` : ''}
      </div>`;
    };
    let tags = '';
    let group = [];
    const flush = () => { if (group.length) tags += `<div class="ings-group ings-list">${group.map(tag).join('')}</div>`; group = []; };
    lines.forEach((line) => {
      if (isSectionLine(line)) {
        flush();
        tags += `<div class="ings-section">${escapeHtml(line.replace(/\s*:$/, ''))}</div>`;
      } else if (ingredientLines([line]).length) group.push(line);
    });
    flush();
    // Básicos que solo nombran los pasos («sazona con sal y pimienta»): al
    // final, aparte, sin contar como ingredientes que faltan.
    const extra = ingredientsOnlyInSteps(ingredientLines(lines), rec.pasos || '', state.currentLang === 'en' ? 'en' : 'es');
    if (extra.length) {
      tags += `<div class="ings-section">${escapeHtml(t('detail_in_steps'))}</div><div class="ings-group ings-list">${extra
        .map((x) => `<div class="ing-row ing-tag have"><span class="ing-row-text">${escapeHtml(capitalize(x.name))}</span></div>`).join('')}</div>`;
    }
    // Equipo: lista como la de ingredientes, un utensilio por fila.
    const tools = utensilsOfRecipe(rec, state.currentLang)
      .map((u) => `<div class="ing-row ing-tag tool-row"><span class="ing-row-text">${escapeHtml(capitalize(u.name))}</span></div>`)
      .join('');
    // El selector solo aparece si hay alguna cantidad que ajustar.
    const scalable = (rec.ingredientes || []).some((l) => parseQuantity(l).amount !== null);
    const stepper = scalable ? `
      <div class="servings-stepper">
        <button type="button" data-action="servings-minus" aria-label="${escapeHtml(t('servings_less'))}">−</button>
        <span aria-live="polite">${escapeHtml(servingsLabel(rec))}</span>
        <button type="button" data-action="servings-plus" aria-label="${escapeHtml(t('servings_more'))}">+</button>
      </div>` : '';
    // Si el organizador o el limpiador cambiaron algo, se puede ver cómo llegó la receta.
    const original = (rec.limpieza?.cambiadas > 0 || rec.organizacion?.cambios > 0) && rec.ingredientesOriginal
      ? `<button type="button" class="btn-original" data-action="toggle-original">${escapeHtml(t(showOriginal ? 'detail_show_clean' : 'detail_show_original'))}</button>`
      : '';
    ingsEl.innerHTML = `<div class="ings-head"><div class="modal-subhead">${escapeHtml(t('detail_ings'))}</div>${stepper}</div><div class="detail-rec-status">${statusHtml}</div><div>${tags}</div>${original}`
      + (tools ? `<div class="modal-subhead tools-head">${escapeHtml(t('detail_utensils'))}</div><div class="ings-list">${tools}</div>` : '');
  }
}

const capitalize = (s) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

// «2 tazas de arroz» → { name: 'Arroz', measure: '2 tazas' };
// «1 cebolla picada» → { name: 'Cebolla picada', measure: '1' };
// «sal» → { name: 'Sal', measure: '' }.
export function splitNameMeasure(line) {
  const text = String(line ?? '').trim();
  const { amount, unit, rest } = parseQuantity(text);
  if ((amount === null && !unit) || !rest || !text.endsWith(rest)) return { name: capitalize(text), measure: '' };
  const measure = text.slice(0, text.length - rest.length).trim().replace(/\s+(de|del|of)$/i, '');
  const name = rest.replace(/^(de|del|of)\s+/i, '').trim();
  return name ? { name: capitalize(name), measure } : { name: capitalize(text), measure: '' };
}

export function openRecipeDetailObject(rec) {
  if (!rec) return;
  // Preparada en otro idioma o con otras medidas (se cambió el ajuste) o con
  // un organizador, limpiador o traductor anterior: se rehace desde el original.
  if (needsPreparing(rec, state.currentLang, state.units)) rec = prepareRecipe(rec, state.currentLang, state.units);
  state.currentDetailRecipe = rec;
  // El enlace para compartir se prepara ya: iOS solo abre la hoja de
  // compartir justo después del toque, sin esperas.
  shareLink = { rec, url: '' };
  const forLink = shareLink;
  buildShareUrl(rec).then((url) => { forLink.url = url; }).catch(() => {});
  servingsChoice = null;
  showOriginal = false;
  if (!rec.isWeb && rec.id !== undefined) {
    rememberRecent(rec.id);
    renderHomeSections();
  }
  setCookingModeState(false);

  const imgBox = document.getElementById('detail-rec-img');
  if (imgBox) {
    imgBox.innerHTML = rec.imagen
      ? `<img class="poster-hero-img" src="${escapeHtml(rec.imagen)}" alt="${escapeHtml(rec.nombre)}" />`
      : POSTER_PLACEHOLDER_HTML;
  }

  document.getElementById('detail-rec-cat').textContent = rec.isFoodie
    ? t('foodie_badge')
    : rec.isShared
    ? t('shared_badge')
    : rec.isWeb
    ? t('web_badge')
    : (rec.categoria || 'RECETA').toUpperCase();
  document.getElementById('detail-rec-title').textContent = rec.nombre || '';
  const navTitle = document.getElementById('detail-nav-title');
  if (navTitle) navTitle.textContent = rec.nombre || '';

  // Porciones, preparación y cocción siempre a la vista; si la receta no lo
  // dice, solo el nombre del dato, sin valor. El reposo, solo si lo tiene.
  const label = (text) => { const v = text.trim(); return v.charAt(0).toLocaleUpperCase() + v.slice(1); };
  const metaItems = [
    rec.servings ? formatServings(rec.servings) : label(t('detail_servings', '')),
    rec.prepTime ? t('detail_prep', rec.prepTime) : label(t('detail_prep', ''))
  ];
  // Sin cocción (receta de Foodie con 0 minutos): no se muestra.
  if (!rec.noCook || rec.cookTime) metaItems.push(rec.cookTime ? t('detail_cook', rec.cookTime) : label(t('detail_cook', '')));
  if (rec.restTime) metaItems.push(t('detail_rest', rec.restTime));
  // Tiempo total (preparación + cocción + reposo), cuando hay al menos dos
  // de esos tiempos: con uno solo, el total sería el mismo número.
  const times = [rec.prepTime, rec.cookTime, rec.restTime].map(minutesOf).filter((x) => x > 0);
  if (times.length >= 2) metaItems.push(t('detail_total', formatMinutes(times.reduce((a, b) => a + b, 0))));
  // País de origen (recetas del recetario), al principio de la línea.
  const origin = cuisineLabel(rec.cocina, state.currentLang);
  if (origin) metaItems.unshift(origin);

  // Receta de «Sorpréndeme»: una línea con por qué salió (solo esa vez)
  const hintEl = document.getElementById('detail-surprise-hint');
  if (hintEl) {
    const hint = state.surpriseHint;
    state.surpriseHint = null;
    hintEl.textContent = hint ? `🎲 ${hint}` : '';
    hintEl.classList.toggle('hidden', !hint);
  }

  const metaEl = document.getElementById('detail-rec-meta-line');
  if (metaEl) {
    // Cada dato lleva delante su «•»: si la línea se parte, el punto baja con
    // el dato y no se queda colgando al final.
    metaEl.innerHTML = metaItems
      .map((m, i) => `<span>${i ? '<span class="poster-meta-sep">•</span>' : ''}${escapeHtml(m)}</span>`)
      .join('');
  }

  // Guardar (solo recetas de internet) sigue a la vista bajo Modo cocina;
  // Compartir y Eliminar van en el menú «…» de la barra.
  const quickRow = document.getElementById('detail-quick-actions');
  if (quickRow) {
    quickRow.innerHTML = rec.isWeb ? `
        <button type="button" class="poster-quick-btn" data-action="save-web-recipe">
          <svg width="20" height="20" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
          <span>${escapeHtml(t('qa_save'))}</span>
        </button>` : '';
    quickRow.classList.toggle('hidden', !rec.isWeb);
  }
  const moreMenu = document.getElementById('detail-more-menu');
  if (moreMenu) {
    moreMenu.classList.add('hidden');
    moreMenu.innerHTML = `
      <button type="button" class="filter-option" role="menuitem" data-action="share-recipe"><span>${escapeHtml(t('qa_share'))}</span><svg class="menu-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg></button>
      ${rec.isWeb ? '' : `<button type="button" class="filter-option menu-danger" role="menuitem" data-action="delete-recipe"><span>${escapeHtml(t('menu_delete_rec'))}</span><svg class="menu-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg></button>`}`;
  }

  renderDetailIngredients(rec);

  const introEl = document.getElementById('detail-rec-intro');
  if (introEl) {
    const intro = displayIntro(rec.intro);
    if (intro) {
      introEl.textContent = intro;
      introEl.classList.remove('hidden');
    } else {
      introEl.classList.add('hidden');
    }
  }

  const stepsEl = document.getElementById('detail-rec-steps');
  if (stepsEl) {
    const lines = splitStepsIntoLines(rec.pasos);
    const stepsHtml = lines
      .map((line, i) => `<div class="step-line"><strong>${i + 1}.</strong> ${escapeHtml(line)}</div>`)
      .join('');
    stepsEl.innerHTML = `<div class="modal-subhead">${escapeHtml(t('detail_steps'))}</div>${stepsHtml}`;
  }

  // Crédito de la foto: «Foto: Autor · CC BY-SA 4.0 · Wikimedia Commons»
  // (el sitio sale del enlace: Wikimedia Commons, Flickr…)
  const credit = document.getElementById('detail-photo-credit');
  if (credit) {
    const f = rec.imagen && rec.foto;
    credit.classList.toggle('hidden', !f);
    credit.innerHTML = f
      ? `${escapeHtml(t('photo_credit'))}: ${escapeHtml(f.autor || t('photo_author_unknown'))} · ${escapeHtml(f.licencia || '')} · <a href="${escapeHtml(f.fuente || '#')}" target="_blank" rel="noopener">${escapeHtml(photoSourceName(f.fuente))}</a>`
      : '';
  }

  const notesCard = document.getElementById('detail-notes-card');
  const notesText = document.getElementById('detail-rec-notes');
  if (notesCard && notesText) {
    if (rec.notas) {
      notesText.textContent = rec.notas;
      notesCard.classList.remove('hidden');
    } else {
      notesCard.classList.add('hidden');
    }
  }


  switchTab('receta');
}

let isSavingWebRecipe = false;

export async function saveCurrentWebRecipe() {
  const webRecipe = state.currentDetailRecipe;
  if (!webRecipe || !webRecipe.isWeb || isSavingWebRecipe) return;
  isSavingWebRecipe = true;
  try {
    // ¿Ya está guardada? Por su id de origen o, en recetas guardadas antes de
    // tener ese dato, por el nombre.
    const saved = await getAllRecipes();
    const existing = saved.find((r) => r.sourceId === webRecipe.id)
      || saved.find((r) => normalizeText(r.nombre) === normalizeText(webRecipe.nombre));
    if (existing) {
      showToast(t('toast_already_saved'));
      openRecipeDetail(existing.id);
      return;
    }

    const copy = { ...webRecipe, sourceId: webRecipe.id };
    delete copy.id;
    delete copy.isWeb;
    delete copy.isFoodie;
    delete copy.isShared;
    let newId;
    try {
      newId = await addRecipeToDB(copy);
    } catch (err) {
      console.error('Foodie: no se pudo guardar la receta', err);
      showToast(t('toast_save_fail'));
      return;
    }
    showToast(t('toast_saved'));
    await refreshAll();
    openRecipeDetail(newId);
  } finally {
    isSavingWebRecipe = false;
  }
}

// Sin diálogo de confirmación: se elimina y el aviso ofrece Deshacer.
export async function deleteCurrentRecipe() {
  const recipe = state.currentDetailRecipe;
  if (!recipe || recipe.isWeb) return;
  try {
    await deleteRecipeFromDB(recipe.id);
  } catch (err) {
    console.error('Foodie: no se pudo eliminar la receta', err);
    showToast(t('toast_action_fail'));
    return;
  }
  goBack();
  let undone = false;
  showToast(t('toast_deleted'), {
    label: t('toast_undo'),
    onClick: async () => {
      if (undone) return; // dos toques seguidos no duplican la receta
      undone = true;
      try {
        await addRecipeToDB({ ...recipe });
      } catch (err) {
        undone = false;
        console.error('Foodie: no se pudo restaurar la receta', err);
        showToast(t('toast_save_fail'));
        return;
      }
      await refreshAll();
    }
  });
  await refreshAll();
}

// Texto para compartir, legible en WhatsApp o Notas: nombre, tiempos,
// ingredientes con guiones, pasos numerados, notas y enlace a la receta original.
// "4" -> "4 porciones"; si ya trae texto ("4 porciones", "6 tacos") se deja.
function formatServings(servings) {
  const v = String(servings || '').trim();
  return /^\d+([.,]\d+)?$/.test(v) ? t('detail_servings', v) : v;
}

function buildShareText(rec) {
  const blocks = [rec.nombre || ''];
  const meta = [];
  if (rec.prepTime) meta.push(t('detail_prep', rec.prepTime));
  if (rec.cookTime) meta.push(t('detail_cook', rec.cookTime));
  if (rec.restTime) meta.push(t('detail_rest', rec.restTime));
  if (rec.servings) meta.push(formatServings(rec.servings));
  if (meta.length) blocks.push(meta.join(' · '));

  const ings = rec.ingredientes || [];
  if (ings.length) blocks.push(`${t('detail_ings')}\n${ings.map((i) => `- ${i}`).join('\n')}`);

  const steps = splitStepsIntoLines(rec.pasos);
  if (steps.length) blocks.push(`${t('detail_steps')}\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`);

  // La fuente (un enlace en las notas) va aparte, al final.
  const notes = String(rec.notas || '').trim();
  const url = (notes.match(/https?:\/\/\S+/) || [])[0] || '';
  const notesText = notes.replace(/^Fuente:\s*/i, '').replace(url, '').trim();
  if (notesText) blocks.push(`${t('share_notes')}\n${notesText}`);
  if (url) blocks.push(`${t('share_source')}: ${url}`);
  return blocks.join('\n\n');
}

// Compartir: un enlace que abre la receta en Foodie (js/share.js). Si aún no
// está listo, el texto de siempre.
let shareLink = null;

export function shareCurrentRecipe() {
  const rec = state.currentDetailRecipe;
  if (!rec) return;
  const url = shareLink?.rec === rec ? shareLink.url : '';
  if (navigator.share) {
    const data = url ? { title: rec.nombre, url } : { title: rec.nombre, text: buildShareText(rec) };
    navigator.share(data).catch(() => {});
  } else {
    navigator.clipboard?.writeText(url || buildShareText(rec)).catch(() => {});
    showToast(t(url ? 'toast_copied' : 'toast_shared'));
  }
}

// Un ingrediente por línea. Si todo está en una sola línea, se separa por
// comas (como antes), así ambas formas funcionan.
