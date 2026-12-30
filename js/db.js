import { t } from './i18n.js?v=227';
import { showToast, normalizeText } from './utils.js?v=227';

const DB_NAME = 'RecetarioDB';
const DB_VERSION = 1;
const STORE_NAME = 'recetas';
let dbPromise = null;

// Una sola conexión, reutilizada. iOS la cierra a veces cuando la app pasa un
// rato en segundo plano ("Connection to Indexed Database server lost"): al
// cerrarse se olvida y la próxima operación abre otra.
export function openDB() {
  if (dbPromise) return dbPromise;
  const pending = new Promise((resolve, reject) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = (e) => {
      const db = e.target.result;
      const forget = () => {
        if (dbPromise === pending) dbPromise = null;
      };
      db.onclose = forget;
      // Otra pestaña con una versión nueva de la base: se cede la conexión.
      db.onversionchange = () => {
        db.close();
        forget();
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
  dbPromise = pending;
  // Si no se pudo abrir, la próxima vez se vuelve a intentar.
  pending.catch(() => {
    if (dbPromise === pending) dbPromise = null;
  });
  return pending;
}

// Ejecuta una operación sobre el almacén de recetas. Si falla porque la
// conexión estaba cerrada o se perdió, abre otra y lo intenta una vez más.
// `run(store)` devuelve la petición; se resuelve con su resultado cuando la
// transacción termina (así una escritura está guardada de verdad).
async function withStore(mode, run, retry = true) {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const req = run(tx.objectStore(STORE_NAME));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error || req.error || new Error('IndexedDB transaction failed'));
    });
  } catch (err) {
    const lostConnection = err?.name === 'InvalidStateError' || err?.name === 'UnknownError'
      || /connection|closing|lost/i.test(err?.message || '');
    if (!retry || !lostConnection) throw err;
    if (dbPromise) {
      try { db.close(); } catch {}
      dbPromise = null;
    }
    return withStore(mode, run, false);
  }
}

function readAllRecipes() {
  return withStore('readonly', (store) => store.getAll()).then((list) => list || []);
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
  return (await withStore('readonly', (store) => store.get(Number(id)))) || null;
}

export function addRecipeToDB(recipe) {
  return withStore('readwrite', (store) => store.add(recipe)).finally(invalidateRecipesCache);
}

// Guarda los cambios de una receta que ya existe (mismo id).
export function putRecipeToDB(recipe) {
  return withStore('readwrite', (store) => store.put(recipe)).finally(invalidateRecipesCache);
}

export function deleteRecipeFromDB(id) {
  return withStore('readwrite', (store) => store.delete(Number(id))).finally(invalidateRecipesCache);
}

// En iPhone/iPad (y Android) se usa la hoja de compartir: desde ahí se puede
// "Guardar en Archivos". La descarga directa no funciona bien en la app
// instalada en la pantalla de inicio. En ordenadores se descarga como siempre.
// La copia lleva las recetas y el perfil: { foodie: 1, recetas: [...], perfil: {...} }.
// Las copias antiguas eran solo la lista de recetas; se siguen pudiendo importar.
export async function exportDB(perfil = null) {
  const recipes = await getAllRecipes();
  const name = `foodie-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const data = { foodie: 1, recetas: recipes, perfil };
  const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });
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
// Si la copia trae perfil, se pasa a onProfile (que lo combina con el actual
// y dice si cambió algo).
export async function importDB(event, { onProfile } = {}) {
  const file = event.target?.files?.[0];
  if (!file) return 0;
  try {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      data = null;
    }
    const list = Array.isArray(data) ? data : Array.isArray(data?.recetas) ? data.recetas : null;
    const perfil = !Array.isArray(data) && data?.perfil && typeof data.perfil === 'object' ? data.perfil : null;
    const valid = Array.isArray(list) && (list.length > 0 || perfil)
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
    const profileChanged = perfil && onProfile ? onProfile(perfil) : false;
    const msg = list.length ? t('toast_imported', added, list.length - added) : '';
    showToast([msg, profileChanged ? t('toast_profile_imported') : ''].filter(Boolean).join(' · ') || t('toast_imported', 0, 0));
    return added;
  } finally {
    event.target.value = '';
  }
}
