import { t } from './i18n.js?v=61';
import { escapeHtml, splitStepsIntoLines } from './utils.js?v=61';
import { hasIngredient } from './pantry.js?v=61';

// =========================================================
// MODO COCINA: vista a pantalla completa para cocinar con las manos ocupadas.
// Pasos grandes uno debajo de otro; el actual brilla y los demás se atenúan.
// =========================================================

// Cantidades que se resaltan en negrita: "200 g", "2 tazas", "1/2", "180°C",
// "10-15 min"... (el grupo exterior es el único que captura, para split()).
const QTY_RE = /((?<![A-Za-z0-9])(?:\d+(?:[.,]\d+)?(?:\/\d+)?|[½¼¾⅓⅔⅛])(?:\s*(?:-|–|a|to)\s*\d+(?:[.,]\d+)?)?(?:\s*°\s*[CF]?(?![a-z])|\s*(?:kg|g|gr|mg|ml|cl|l|lb|lbs|oz|tazas?|cups?|cucharadas?|cucharaditas?|cdas?|cditas?|tbsp|tsp|minutos?|mins?|horas?|hrs?|hours?|minutes?|segundos?|seconds?|grados|degrees)(?![a-záéíóúñ]))?)/gi;

function withQuantities(text) {
  return String(text ?? '')
    .split(QTY_RE)
    .map((part, i) => (i % 2 ? `<strong>${escapeHtml(part)}</strong>` : escapeHtml(part)))
    .join('');
}

const CHEF_HAT_SVG = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" y1="17" x2="18" y2="17"/></svg>';

// Color de la zona de la barra de estado mientras el modo cocina está abierto
// (el tono de arriba del fondo cálido). Al cerrar se restaura el de siempre.
const COOK_THEME_COLOR = '#9a4a08';

function setWarmThemeColor(on) {
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    if (on) {
      if (meta.dataset.original === undefined) meta.dataset.original = meta.getAttribute('content') || '';
      meta.setAttribute('content', COOK_THEME_COLOR);
    } else if (meta.dataset.original !== undefined) {
      meta.setAttribute('content', meta.dataset.original);
      delete meta.dataset.original;
    }
  });
}

let overlay = null;
let stepsEl = null;
let ingsEl = null;
let onCloseCallback = null;
let scrollFrame = 0;
let hideTimer = 0;

// Foto rota: dibujo del gorro en la miniatura y fondo de degradado.
function handleBrokenPhoto() {
  overlay.querySelector('.cook-thumb').innerHTML = CHEF_HAT_SVG;
  overlay.classList.remove('has-photo');
  overlay.querySelector('.cook-bg').style.backgroundImage = '';
}

function buildOverlay() {
  overlay = document.createElement('div');
  overlay.id = 'cook-overlay';
  overlay.className = 'cook-overlay hidden';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="cook-bg" aria-hidden="true"></div>
    <header class="cook-header">
      <div class="cook-thumb"></div>
      <div class="cook-title-stack">
        <div class="cook-title"></div>
        <div class="cook-sub"></div>
      </div>
      <button type="button" class="cook-close" data-cook-close>
        <svg width="16" height="16" viewBox="0 0 24 24"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
      </button>
    </header>
    <div class="cook-segment" role="tablist">
      <button type="button" role="tab" data-cook-tab="ings"></button>
      <button type="button" role="tab" data-cook-tab="steps"></button>
    </div>
    <div class="cook-panel cook-steps" data-cook-panel="steps"></div>
    <div class="cook-panel cook-ings hidden" data-cook-panel="ings"></div>
  `;
  document.body.appendChild(overlay);
  overlay.addEventListener('error', (e) => {
    if (e.target instanceof HTMLImageElement && e.target.closest('.cook-thumb')) handleBrokenPhoto();
  }, true);
  stepsEl = overlay.querySelector('[data-cook-panel="steps"]');
  ingsEl = overlay.querySelector('[data-cook-panel="ings"]');

  overlay.addEventListener('click', (e) => {
    if (e.target.closest('[data-cook-close]')) {
      onCloseCallback?.();
      return;
    }
    const tab = e.target.closest('[data-cook-tab]');
    if (tab) {
      showTab(tab.dataset.cookTab);
      return;
    }
    const step = e.target.closest('.cook-step');
    if (step) {
      // Tocar un paso lo lleva arriba y lo marca como el actual.
      setActiveStep(Number(step.dataset.index));
      stepsEl.scrollTo({ top: step.offsetTop - stepTopOffset(), behavior: 'smooth' });
      return;
    }
    const ing = e.target.closest('.cook-ing');
    if (ing) ing.classList.toggle('done');
  });

  stepsEl.addEventListener('scroll', () => {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = requestAnimationFrame(updateActiveFromScroll);
  }, { passive: true });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isCookingOverlayOpen()) onCloseCallback?.();
  });
}

function stepTopOffset() {
  return parseFloat(getComputedStyle(stepsEl).paddingTop) || 0;
}

function setActiveStep(index) {
  stepsEl.querySelectorAll('.cook-step').forEach((s, i) => {
    s.classList.toggle('active', i === index);
  });
}

// El paso actual es el último cuyo borde superior ya llegó arriba del panel.
function updateActiveFromScroll() {
  const steps = stepsEl.querySelectorAll('.cook-step');
  if (!steps.length) return;
  const limit = stepsEl.scrollTop + stepTopOffset() + 40;
  let index = 0;
  steps.forEach((s, i) => {
    if (s.offsetTop <= limit) index = i;
  });
  setActiveStep(index);
}

function showTab(tab) {
  overlay.querySelectorAll('[data-cook-tab]').forEach((b) => {
    const on = b.dataset.cookTab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  overlay.querySelectorAll('[data-cook-panel]').forEach((p) => {
    p.classList.toggle('hidden', p.dataset.cookPanel !== tab);
  });
}

export function isCookingOverlayOpen() {
  return Boolean(overlay && overlay.classList.contains('open'));
}

export function openCookingOverlay(rec, onClose) {
  if (!rec) return;
  if (!overlay) buildOverlay();
  onCloseCallback = onClose;
  clearTimeout(hideTimer);

  const lines = splitStepsIntoLines(rec.pasos).map((line) => line.replace(/^\d+[\.\)]\s*/, ''));
  const ings = rec.ingredientes || [];

  // Fondo: la foto desenfocada con un tono cálido, o un degradado si no hay foto.
  const bg = overlay.querySelector('.cook-bg');
  bg.style.backgroundImage = rec.imagen ? `url(${JSON.stringify(rec.imagen)})` : '';
  overlay.classList.toggle('has-photo', Boolean(rec.imagen));

  overlay.querySelector('.cook-thumb').innerHTML = rec.imagen
    ? `<img src="${escapeHtml(rec.imagen)}" alt="" />`
    : CHEF_HAT_SVG;
  overlay.querySelector('.cook-title').textContent = rec.nombre || '';
  overlay.querySelector('.cook-sub').textContent = t('cook_summary', lines.length, ings.length);
  overlay.querySelector('[data-cook-close]').setAttribute('aria-label', t('cook_close'));
  overlay.querySelector('[data-cook-tab="ings"]').textContent = t('cook_tab_ings');
  overlay.querySelector('[data-cook-tab="steps"]').textContent = t('cook_tab_steps');

  stepsEl.innerHTML = lines.length
    ? lines.map((line, i) => `
        <div class="cook-step${i === 0 ? ' active' : ''}" data-index="${i}">
          <div class="cook-step-label">${escapeHtml(t('cook_step_label', i + 1, lines.length))}</div>
          <div class="cook-step-text">${withQuantities(line)}</div>
        </div>`).join('') + '<div class="cook-steps-end" aria-hidden="true"></div>'
    : `<p class="cook-empty">${escapeHtml(t('cook_no_steps'))}</p>`;

  ingsEl.innerHTML = ings.length
    ? ings.map((ing) => `
        <button type="button" class="cook-ing">
          <span class="cook-check" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg></span>
          <span class="cook-ing-text">${withQuantities(ing)}</span>
          ${hasIngredient(ing) ? '' : `<span class="cook-ing-miss">${escapeHtml(t('cook_missing'))}</span>`}
        </button>`).join('')
    : `<p class="cook-empty">${escapeHtml(t('cook_no_ings'))}</p>`;

  showTab(lines.length ? 'steps' : 'ings');
  overlay.classList.remove('hidden');
  stepsEl.scrollTop = 0;
  ingsEl.scrollTop = 0;
  document.documentElement.classList.add('cook-open');
  setWarmThemeColor(true);
  requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add('open')));
}

export function closeCookingOverlay() {
  if (!overlay || overlay.classList.contains('hidden')) return;
  overlay.classList.remove('open');
  document.documentElement.classList.remove('cook-open');
  setWarmThemeColor(false);
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (!overlay.classList.contains('open')) overlay.classList.add('hidden');
  }, 300);
}
