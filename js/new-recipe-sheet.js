// «Nueva receta» como hoja que sube desde abajo, como al crear algo en el
// iPhone (una nota, un evento): «Cancelar» la cierra, «Guardar» guarda la
// receta (saveRecipe en recipes.js, que la cierra al terminar). También se
// cierra tocando fuera o arrastrándola hacia abajo desde su barra. Al cerrarla
// sin guardar, lo escrito se queda para la próxima vez.

import { t } from './i18n.js?v=229';
import { showToast } from './utils.js?v=229';
import { setDraftRecipeImage } from './api.js?v=229';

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

export function isNewRecipeSheetOpen() {
  return !!els().sheet?.classList.contains('open');
}

export function openNewRecipeSheet() {
  const { sheet, backdrop } = els();
  if (!sheet) return;
  sheet.querySelector('.sheet-body')?.scrollTo(0, 0);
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
  sheet.querySelector('[data-action="close-sheet"]')?.addEventListener('click', closeNewRecipeSheet);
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
