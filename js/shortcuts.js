import { state } from './state.js?v=37';
import { t } from './i18n.js?v=37';
import { showToast } from './utils.js?v=37';
import { switchTab } from './navigation.js?v=37';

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

export function updateSyncLabel() {
  const el = document.getElementById('last-sync-label');
  if (!el) return;
  const last = localStorage.getItem('foodie_last_sync');
  el.textContent = last ? t('sync_last', last) : t('sync_never');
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

export function saveShortcutConfig() {
  const read = (document.getElementById('cfg-read-shortcut')?.value || '').trim();
  const write = (document.getElementById('cfg-write-shortcut')?.value || '').trim();
  localStorage.setItem('shortcut_config', JSON.stringify({ read, write }));
  showToast(t('toast_shortcuts_saved'));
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
  navigator.clipboard?.writeText(base);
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
      localStorage.setItem('my_pantry', JSON.stringify(state.pantry));
      const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      localStorage.setItem('foodie_last_sync', now);
      updateSyncLabel();
    }
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}
