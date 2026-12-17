export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Fotos de TheMealDB en miniatura: el servidor ofrece /small (150 px) y
// /medium (350 px) además de la original (700 px). Con srcset el navegador
// elige la más pequeña que se ve nítida en esa pantalla (en iPhone, 3×).
// Otras fotos (blogs, propias) se usan tal cual.
const MEALDB_IMAGE_RE = /^https:\/\/www\.themealdb\.com\/images\/media\/meals\/[^/?#]+\.(?:jpe?g|png)$/i;

export function thumbImgAttrs(url, cssPx) {
  const src = escapeHtml(url);
  if (!MEALDB_IMAGE_RE.test(url)) return `src="${src}"`;
  return `src="${src}/medium" srcset="${src}/small 150w, ${src}/medium 350w, ${src} 700w" sizes="${cssPx}px"`;
}

export function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitStepsIntoLines(stepsText) {
  if (!stepsText) return [];
  const byNewline = String(stepsText)
    .split(/\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byNewline.length > 1) return byNewline;
  return String(stepsText)
    .split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// action opcional: { label, onClick } añade un botón (p. ej. "Deshacer") y
// deja el aviso visible más tiempo.
export function showToast(message, action = null) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('toast-has-action', Boolean(action));

  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      clearTimeout(el._timer);
      el.classList.add('hidden');
      action.onClick();
    }, { once: true });
    el.append(btn);
  }

  // Reiniciar la animación de entrada aunque ya estuviera visible.
  el.classList.add('hidden');
  void el.offsetWidth;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), action ? 4500 : 2600);
}

// Los Atajos (Apple Shortcuts) solo existen en iPhone, iPad y Mac.
// El iPad con iPadOS se presenta como "Macintosh", así que también entra.
export const IS_APPLE_DEVICE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
