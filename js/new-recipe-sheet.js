// «Nueva receta» como hoja que sube desde abajo, como al crear algo en el
// iPhone (una nota, un evento): «Cancelar» la cierra, «Guardar» guarda la
// receta (saveRecipe en recipes.js, que la cierra al terminar). También se
// cierra tocando fuera o arrastrándola hacia abajo desde su barra. Al cerrarla
// sin guardar, lo escrito se queda para la próxima vez.

import { t } from './i18n.js?v=261';
import { showToast } from './utils.js?v=261';
import { setDraftRecipeImage, fillRecipeForm, extractRecipeFromUrl } from './api.js?v=261';
import { parseRecipeText } from './recipe-text.js?v=261';

const CLOSE_DISTANCE = 110; // px que hay que bajarla para que se cierre
const PHOTO_MAX = 1280; // lado mayor de la foto guardada, en px
const PHOTO_QUALITY = 0.82;

// Foto propia (cámara o galería): se reduce y se guarda como JPEG dentro de
// la receta, en el teléfono. Así no ocupa megas ni necesita internet.
function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, PHOTO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', PHOTO_QUALITY));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('foto ilegible'));
    };
    img.src = url;
  });
}

function els() {
  return { sheet: document.getElementById('view-agregar'), backdrop: document.getElementById('sheet-backdrop') };
}

// Los campos de varias líneas crecen con lo escrito, como en Notas o
// Calendario: sin barra propia ni esquina para estirarlos.
function fitField(el) {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

function fitAllFields() {
  els().sheet?.querySelectorAll('textarea.sheet-input').forEach(fitField);
}

// Pasos de la hoja: «choose» (cómo añadirla), «paste» (pegar texto) y
// «form» (el formulario). El botón de la izquierda cierra en el primero y
// vuelve atrás en los otros; «Guardar» solo está en el formulario.
const FORM_FIELDS = ['rec-name', 'rec-intro', 'rec-servings', 'rec-prep', 'rec-cook', 'rec-rest', 'rec-ing', 'rec-steps', 'rec-notes'];

function setStep(step) {
  const { sheet } = els();
  if (!sheet) return;
  sheet.dataset.step = step;
  const left = sheet.querySelector('[data-action="close-sheet"]');
  left?.setAttribute('aria-label', t(step === 'choose' ? 'sheet_cancel' : 'nr_back'));
  sheet.querySelector('.sheet-body')?.scrollTo(0, 0);
  if (step === 'form') fitAllFields();
}

// Con algo ya escrito (se cerró sin guardar), se vuelve al formulario.
function hasDraft() {
  return FORM_FIELDS.some((id) => (document.getElementById(id)?.value || '').trim())
    || !document.getElementById('rec-photo-preview')?.classList.contains('hidden');
}

export function isNewRecipeSheetOpen() {
  return !!els().sheet?.classList.contains('open');
}

export function openNewRecipeSheet() {
  const { sheet, backdrop } = els();
  if (!sheet) return;
  setStep(hasDraft() ? 'form' : 'choose');
  // La pantalla de detrás se aleja hacia el centro de lo que se ve.
  document.getElementById('views-stage')?.style.setProperty('--sheet-origin-y', `${window.scrollY + window.innerHeight / 2}px`);
  sheet.classList.add('open');
  backdrop?.classList.add('open');
  fitAllFields();
  sheet.setAttribute('aria-hidden', 'false');
  document.documentElement.classList.add('sheet-open');
}

export function closeNewRecipeSheet() {
  const { sheet, backdrop } = els();
  if (!sheet) return;
  if (sheet.contains(document.activeElement)) document.activeElement.blur();
  sheet.classList.remove('open');
  backdrop?.classList.remove('open');
  sheet.setAttribute('aria-hidden', 'true');
  document.documentElement.classList.remove('sheet-open');
}

export function initNewRecipeSheet() {
  const { sheet, backdrop } = els();
  if (!sheet) return;
  sheet.querySelector('[data-action="close-sheet"]')?.addEventListener('click', () => {
    if (sheet.dataset.step === 'choose') closeNewRecipeSheet();
    else setStep('choose');
  });
  sheet.querySelectorAll('[data-nr-step]').forEach((b) => b.addEventListener('click', () => {
    setStep(b.dataset.nrStep);
    if (b.dataset.nrStep === 'form') document.getElementById('rec-name')?.focus();
    if (b.dataset.nrStep === 'paste') document.getElementById('nr-paste-text')?.focus();
  }));
  // Momento del día: tocar marca o desmarca (se pueden varios).
  document.getElementById('rec-moments')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-moment]');
    if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
  });
  // Una receta leída (enlace, archivo o texto pegado): al formulario.
  window.addEventListener('foodie-recipe-filled', () => setStep('form'));
  // Pegar el enlace copiado e importarlo de una vez.
  document.getElementById('paste-url-btn')?.addEventListener('click', async () => {
    const input = document.getElementById('import-recipe-url');
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (input && text) { input.value = text; extractRecipeFromUrl(); return; }
    } catch { /* sin permiso: se pega a mano */ }
    input?.focus();
  });
  // Pegar texto: el mismo lector que los archivos de texto.
  document.getElementById('nr-paste-go')?.addEventListener('click', async () => {
    const area = document.getElementById('nr-paste-text');
    const text = (area?.value || '').trim();
    if (!text) { area?.focus(); return; }
    const recipe = parseRecipeText(text, '');
    if (!recipe || !(recipe.ingredients?.length || recipe.steps?.length)) { showToast(t('nr_paste_none')); return; }
    area.blur();
    await fillRecipeForm(recipe);
    area.value = '';
    showToast(t('toast_extract_ok'));
  });
  const photoInput = document.getElementById('rec-photo-input');
  photoInput?.addEventListener('change', async () => {
    const file = photoInput.files?.[0];
    photoInput.value = ''; // elegir la misma foto otra vez también cuenta
    if (!file) return;
    try {
      setDraftRecipeImage(await shrinkPhoto(file));
    } catch {
      showToast(t('rec_photo_fail'));
    }
  });
  // Al escribir (o al rellenarse desde un enlace, que avisa con «input»)
  sheet.addEventListener('input', (e) => {
    if (e.target.matches('textarea.sheet-input')) fitField(e.target);
  });
  backdrop?.addEventListener('click', closeNewRecipeSheet);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isNewRecipeSheetOpen()) closeNewRecipeSheet();
  });

  // Arrastrar hacia abajo desde la barra: la hoja sigue al dedo y, si baja
  // lo suficiente, se cierra; si no, vuelve a su sitio.
  const head = sheet.querySelector('.sheet-head');
  let startY = null;
  let dy = 0;
  head?.addEventListener('touchstart', (e) => {
    startY = e.touches[0].clientY;
    dy = 0;
  }, { passive: true });
  head?.addEventListener('touchmove', (e) => {
    if (startY === null) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    if (dy > 4) {
      sheet.classList.add('dragging');
      sheet.style.transform = `translateY(${dy}px)`;
    }
  }, { passive: true });
  const end = () => {
    if (startY === null) return;
    startY = null;
    sheet.classList.remove('dragging');
    sheet.style.transform = '';
    if (dy > CLOSE_DISTANCE) closeNewRecipeSheet();
  };
  head?.addEventListener('touchend', end);
  head?.addEventListener('touchcancel', end);
}
