import { t } from './i18n.js?v=168';
import { escapeHtml, splitStepsIntoLines, showToast } from './utils.js?v=168';
import { hasIngredient } from './pantry.js?v=168';
import { quantityRanges } from './measures.js?v=168';
import { ingredientLines, isSectionLine } from './organizer.js?v=168';
import { classifyIngredientText, idsOf, ownEmoji } from './ingredients.js?v=168';
import { iconHtml } from './icons.js?v=168';

// =========================================================
// MODO COCINA: vista a pantalla completa para cocinar con las manos ocupadas.
// Pasos grandes uno debajo de otro; el actual brilla y los demás se atenúan.
// =========================================================

// Cantidades que se resaltan en negrita: "200 g", "2 tazas", "1/2", "180°C",
// "10-15 min"... Las medidas salen del diccionario (measures.js).
// Los tiempos («5 minutos», «1 h», «10-15 min») son botones: tocarlos
// arranca un temporizador (stepIndex: el paso al que pertenecen).
function withQuantities(text, stepIndex = null) {
  const str = String(text ?? '');
  let html = '';
  let pos = 0;
  for (const { start, end } of quantityRanges(str)) {
    const part = str.slice(start, end);
    const seconds = stepIndex === null ? 0 : timeInSeconds(part);
    html += escapeHtml(str.slice(pos, start)) + (seconds
      ? `<button type="button" class="cook-time" data-seconds="${seconds}" data-step="${stepIndex}"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>${escapeHtml(part)}</button>`
      : `<strong>${escapeHtml(part)}</strong>`);
    pos = end;
  }
  return html + escapeHtml(str.slice(pos));
}

// «5 minutos» → 300. En un rango («10-15 min») se toma el menor: mejor
// mirar antes que pasarse.
const TIME_RE = /^(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|a|to)\s*\d+(?:[.,]\d+)?)?\s*(h|hr|hrs|horas?|hours?|min|mins|minutos?|minutes?|seg|segs|segundos?|s|sec|secs|seconds?)\.?$/i;
function timeInSeconds(text) {
  const m = String(text).trim().match(TIME_RE);
  if (!m) return 0;
  const n = parseFloat(m[1].replace(',', '.'));
  const unit = m[2].toLowerCase();
  const factor = unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1;
  return Math.round(n * factor);
}

// =========================================================
// Temporizadores: siguen aunque se cierre el modo cocina; al acabar suenan
// (si la app está abierta) y avisan.
// =========================================================
const timers = [];
let timerId = 0;
let timerTick = 0;
let audioCtx = null;

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

function beep() {
  try {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, now + i * 0.45);
      gain.gain.exponentialRampToValueAtTime(0.4, now + i * 0.45 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.45 + 0.3);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + i * 0.45);
      osc.stop(now + i * 0.45 + 0.32);
    }
  } catch { /* sin sonido */ }
  navigator.vibrate?.([300, 150, 300, 150, 300]);
}

function startTimer(seconds, stepIndex) {
  // El sonido solo se puede preparar dentro de un toque (iPhone).
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    audioCtx.resume?.();
  } catch { audioCtx = null; }
  timers.push({ id: ++timerId, step: stepIndex, total: seconds, end: Date.now() + seconds * 1000, done: false });
  if (!timerTick) timerTick = setInterval(tickTimers, 1000);
  renderTimers();
}

function removeTimer(id) {
  const i = timers.findIndex((x) => x.id === id);
  if (i !== -1) timers.splice(i, 1);
  if (!timers.length) { clearInterval(timerTick); timerTick = 0; }
  renderTimers();
}

function tickTimers() {
  const now = Date.now();
  for (const tm of timers) {
    if (!tm.done && now >= tm.end) {
      tm.done = true;
      beep();
      showToast(t('cook_timer_done', tm.step + 1));
    }
  }
  renderTimers();
}

function renderTimers() {
  const box = overlay?.querySelector('.cook-timers');
  if (!box) return;
  const now = Date.now();
  box.innerHTML = timers.map((tm) => `
    <div class="cook-timer${tm.done ? ' done' : ''}">
      <span class="cook-timer-time">${tm.done ? escapeHtml(t('cook_timer_ready')) : formatClock((tm.end - now) / 1000)}</span>
      <span class="cook-timer-step">${escapeHtml(t('cook_timer_step', tm.step + 1))}</span>
      <button type="button" class="cook-timer-x" data-timer-x="${tm.id}" aria-label="${escapeHtml(t('cook_timer_cancel'))}"><svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
    </div>`).join('');
  box.classList.toggle('hidden', !timers.length);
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
    <div class="cook-progress" aria-hidden="true"><span></span></div>
    <div class="cook-timers hidden" aria-live="polite"></div>
    <div class="cook-segment" role="tablist">
      <button type="button" role="tab" data-cook-tab="ings"></button>
      <button type="button" role="tab" data-cook-tab="steps"></button>
    </div>
    <div class="cook-panel cook-steps" data-cook-panel="steps"></div>
    <div class="cook-panel cook-ings hidden" data-cook-panel="ings"></div>
    <nav class="cook-nav">
      <button type="button" class="cook-nav-btn" data-cook-nav="prev"></button>
      <button type="button" class="cook-nav-btn primary" data-cook-nav="next"></button>
    </nav>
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
    const time = e.target.closest('.cook-time');
    if (time) {
      startTimer(Number(time.dataset.seconds), Number(time.dataset.step));
      return;
    }
    const x = e.target.closest('[data-timer-x]');
    if (x) {
      removeTimer(Number(x.dataset.timerX));
      return;
    }
    const nav = e.target.closest('[data-cook-nav]');
    if (nav) {
      const n = stepsEl.querySelectorAll('.cook-step').length;
      if (nav.dataset.cookNav === 'next' && currentStep >= n - 1) onCloseCallback?.();
      else goToStep(currentStep + (nav.dataset.cookNav === 'next' ? 1 : -1));
      return;
    }
    const step = e.target.closest('.cook-step');
    if (step) {
      // Tocar un paso lo lleva arriba y lo marca como el actual.
      goToStep(Number(step.dataset.index));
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

let currentStep = 0;

// Paso actual: lo resalta y pone al día la barra de progreso y los botones
// Anterior / Siguiente (en el último, «Terminar»).
function setActiveStep(index) {
  const steps = stepsEl.querySelectorAll('.cook-step');
  currentStep = Math.max(0, Math.min(index, steps.length - 1));
  steps.forEach((s, i) => s.classList.toggle('active', i === currentStep));
  const n = steps.length || 1;
  const bar = overlay.querySelector('.cook-progress span');
  if (bar) bar.style.width = `${((currentStep + 1) / n) * 100}%`;
  const prev = overlay.querySelector('[data-cook-nav="prev"]');
  const next = overlay.querySelector('[data-cook-nav="next"]');
  // «Anterior» solo aparece a partir del segundo paso.
  if (prev) { prev.textContent = t('cook_prev'); prev.hidden = currentStep === 0; }
  if (next) next.textContent = currentStep >= n - 1 ? t('cook_finish') : t('cook_next');
}

// Mientras se desplaza solo hacia el paso elegido, el desplazamiento no
// cambia el paso actual (si no, los pasos intermedios lo pisarían).
let navLockUntil = 0;

function goToStep(index) {
  setActiveStep(index);
  navLockUntil = Date.now() + 900;
  const step = stepsEl.querySelectorAll('.cook-step')[currentStep];
  if (step) stepsEl.scrollTo({ top: step.offsetTop - stepTopOffset(), behavior: 'smooth' });
}

// Ingredientes que nombra un paso («sofríe la cebolla y el ajo» → «1 cebolla
// picada», «2 dientes de ajo»), con su cantidad.
function ingredientsOfStep(stepText, ings) {
  const step = idsOf(stepText);
  if (!step.own.size) return [];
  return ings.filter((line) => {
    const ing = idsOf(line);
    return [...ing.own].some((id) => step.family.has(id)) || [...step.own].some((id) => ing.family.has(id));
  });
}

// El paso actual es el último cuyo borde superior ya llegó arriba del panel.
function updateActiveFromScroll() {
  if (Date.now() < navLockUntil) return;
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
  overlay.classList.toggle('on-ings', tab === 'ings');
}

export function isCookingOverlayOpen() {
  return Boolean(overlay && overlay.classList.contains('open'));
}

export function openCookingOverlay(rec, onClose) {
  if (!rec) return;
  if (!overlay) buildOverlay();
  onCloseCallback = onClose;
  clearTimeout(hideTimer);

  const lines = splitStepsIntoLines(rec.pasos);
  // Sin las líneas que solo nombran utensilios («Fuente de horno»).
  const ings = ingredientLines(rec.ingredientes || []);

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
    ? lines.map((line, i) => {
      const uses = ingredientsOfStep(line, ings);
      return `
        <div class="cook-step${i === 0 ? ' active' : ''}" data-index="${i}">
          <div class="cook-step-label">${escapeHtml(t('cook_step_label', i + 1, lines.length))}</div>
          <div class="cook-step-text">${withQuantities(line, i)}</div>
          ${uses.length ? `<div class="cook-step-ings">${uses.map((u) => { const id = classifyIngredientText(u)?.id; const e = id ? ownEmoji(id) : null; return `<span class="cook-step-ing${e ? '' : ' no-icon'}">${e ? `<span class="cook-step-ing-icon" aria-hidden="true">${iconHtml(e)}</span>` : ''}${withQuantities(u)}</span>`; }).join('')}</div>` : ''}
        </div>`;
    }).join('') + '<div class="cook-steps-end" aria-hidden="true"></div>'
    : `<p class="cook-empty">${escapeHtml(t('cook_no_steps'))}</p>`;

  // Ingredientes con sus secciones («Para el pollo»); sin iconos, para no
  // distraer mientras se cocina.
  const ingRow = (ing) => `
        <button type="button" class="cook-ing">
          <span class="cook-check" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg></span>
          <span class="cook-ing-text">${withQuantities(ing)}</span>
          ${hasIngredient(ing) ? '' : `<span class="cook-ing-miss">${escapeHtml(t('cook_missing'))}</span>`}
        </button>`;
  ingsEl.innerHTML = ings.length
    ? (rec.ingredientes || []).map((line) => {
      if (isSectionLine(line)) return `<div class="cook-ing-section">${escapeHtml(line.replace(/\s*:$/, ''))}</div>`;
      return ingredientLines([line]).length ? ingRow(line) : '';
    }).join('')
    : `<p class="cook-empty">${escapeHtml(t('cook_no_ings'))}</p>`;

  showTab(lines.length ? 'steps' : 'ings');
  setActiveStep(0);
  renderTimers();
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
