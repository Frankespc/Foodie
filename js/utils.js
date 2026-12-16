export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
