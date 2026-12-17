import { t } from './i18n.js?v=75';
import { showToast, normalizeText } from './utils.js?v=75';

const DB_NAME = 'RecetarioDB';
const DB_VERSION = 1;
const STORE_NAME = 'recetas';
let dbInstance = null;

export function openDB() {
  return new Promise((resolve, reject) => {
    if (dbInstance) return resolve(dbInstance);
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = (e) => {
      dbInstance = e.target.result;
      resolve(dbInstance);
    };
    req.onerror = (e) => reject(e.target.error);
  });
}

async function readAllRecipes() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

// Copia en memoria de todas las recetas: el buscador las pide con cada letra
// y leer IndexedDB cada vez es lo más lento. Toda escritura pasa por este
// archivo y la descarta, así que nunca queda desactualizada.
let recipesCache = null;

function invalidateRecipesCache() {
  recipesCache = null;
}

export async function getAllRecipes() {
  if (!recipesCache) {
    const pending = readAllRecipes();
    recipesCache = pending;
    // Si la lectura falla, la próxima vez se vuelve a intentar.
    pending.catch(() => {
      if (recipesCache === pending) recipesCache = null;
    });
  }
  // Copia de la lista: quien la ordene o filtre no cambia la caché.
  return (await recipesCache).slice();
}

export async function getRecipeById(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(Number(id));
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function addRecipeToDB(recipe) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.add(recipe);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(invalidateRecipesCache);
}

export async function deleteRecipeFromDB(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(Number(id));
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  }).finally(invalidateRecipesCache);
}

// En iPhone/iPad (y Android) se usa la hoja de compartir: desde ahí se puede
// "Guardar en Archivos". La descarga directa no funciona bien en la app
// instalada en la pantalla de inicio. En ordenadores se descarga como siempre.
export async function exportDB() {
  const recipes = await getAllRecipes();
  const name = `foodie-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(recipes, null, 2)], name, { type: 'application/json' });
  // Solo móviles y tablets: muchos portátiles con Windows también dicen tener
  // pantalla táctil. El iPad con iPadOS se presenta como "Macintosh" táctil.
  const ua = navigator.userAgent;
  const isMobile = /Android|iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (isMobile && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (err) {
      // Cerrar la hoja de compartir no es un error; cualquier otro fallo
      // pasa a la descarga normal.
      if (err?.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  showToast(t('toast_exported'));
}

// Importa una copia sin duplicar: se salta las recetas que ya tienes (mismo id
// de origen o mismo nombre), igual que al guardar una receta de internet.
export async function importDB(event) {
  const file = event.target?.files?.[0];
  if (!file) return 0;
  try {
    let list;
    try {
      list = JSON.parse(await file.text());
    } catch {
      list = null;
    }
    const valid = Array.isArray(list) && list.length > 0
      && list.every((r) => r && typeof r === 'object' && typeof r.nombre === 'string' && r.nombre.trim());
    if (!valid) {
      showToast(t('toast_import_invalid'));
      return 0;
    }

    const existing = await getAllRecipes();
    const names = new Set(existing.map((r) => normalizeText(r.nombre)));
    const sourceIds = new Set(existing.map((r) => r.sourceId).filter(Boolean));
    let added = 0;
    for (const item of list) {
      const key = normalizeText(item.nombre);
      if (names.has(key) || (item.sourceId && sourceIds.has(item.sourceId))) continue;
      const copy = { ...item };
      delete copy.id;
      await addRecipeToDB(copy);
      names.add(key);
      if (item.sourceId) sourceIds.add(item.sourceId);
      added++;
    }
    showToast(t('toast_imported', added, list.length - added));
    return added;
  } finally {
    event.target.value = '';
  }
}
