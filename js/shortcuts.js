import { state } from './state.js?v=184';
import { t } from './i18n.js?v=184';
import { showToast, storeLocal } from './utils.js?v=184';
import { switchTab } from './navigation.js?v=184';

export function getShortcutConfig() {
  try {
    return JSON.parse(localStorage.getItem('shortcut_config')) || {
      read: 'Sincronizar Foodie',
      write: 'Agregar Groceries'
    };
  } catch {
    return { read: 'Sincronizar Foodie', write: 'Agregar Groceries' };
  }
}

// "hoy, 10:24", "ayer, 18:05" o "12 dic, 09:30". Las versiones anteriores
// guardaban solo la hora ("10:24"): esas se muestran tal cual.
function formatSyncDate(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime()) || !String(value).includes('T')) return value;
  const locale = state.currentLang === 'en' ? 'en-US' : 'es-ES';
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
  if (days === 0) return t('sync_today', time);
  if (days === 1) return t('sync_yesterday', time);
  return `${date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}, ${time}`;
}

export function updateSyncLabel() {
  const el = document.getElementById('last-sync-label');
  if (!el) return;
  const last = localStorage.getItem('foodie_last_sync');
  el.textContent = last ? t('sync_last', formatSyncDate(last)) : t('sync_never');
}

export function loadShortcutConfigUI() {
  const cfg = getShortcutConfig();
  const readEl = document.getElementById('cfg-read-shortcut');
  const writeEl = document.getElementById('cfg-write-shortcut');
  const urlEl = document.getElementById('app-url-display');
  if (readEl) readEl.value = cfg.read || '';
  if (writeEl) writeEl.value = cfg.write || '';
  if (urlEl) urlEl.textContent = window.location.origin + window.location.pathname;
  updateSyncLabel();
}

// Se guarda solo al terminar de escribir un nombre (evento change). Avisa
// únicamente si algo cambió; los botones "Probar" guardan sin avisar.
export function saveShortcutConfig({ silent = false } = {}) {
  const read = (document.getElementById('cfg-read-shortcut')?.value || '').trim();
  const write = (document.getElementById('cfg-write-shortcut')?.value || '').trim();
  const before = getShortcutConfig();
  if (!storeLocal('shortcut_config', JSON.stringify({ read, write }))) return;
  if (!silent && (before.read !== read || before.write !== write)) showToast(t('toast_shortcuts_saved'));
}

export function runReadShortcut() {
  const cfg = getShortcutConfig();
  if (!cfg.read) {
    switchTab('ajustes');
    return;
  }
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(cfg.read)}`;
}

export function sendMissingToReminders(items) {
  if (!items || !items.length) return;
  const cfg = getShortcutConfig();
  if (!cfg.write) {
    switchTab('ajustes');
    return;
  }
  const text = items.join('\n');
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(cfg.write)}&input=text&text=${encodeURIComponent(text)}`;
}

export function copyAppUrl() {
  const base = window.location.origin + window.location.pathname;
  navigator.clipboard?.writeText(base).catch(() => {});
  showToast(t('toast_copied'));
}

export function parseIncomingUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const itemsParam = params.get('items');
  if (itemsParam) {
    const incoming = itemsParam
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (incoming.length > 0) {
      state.pantry = Array.from(new Set(incoming));
      if (storeLocal('my_pantry', JSON.stringify(state.pantry))) {
        storeLocal('foodie_last_sync', new Date().toISOString());
      }
      updateSyncLabel();
    }
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}
