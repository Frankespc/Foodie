import { t } from './i18n.js?v=272';
import { state } from './state.js?v=272';
import { showToast } from './utils.js?v=272';
import { parseRecipeHtml, fillRecipeForm } from './api.js?v=272';
import { parseRecipeText } from './recipe-text.js?v=272';

// =========================================================
// NUEVA RECETA DESDE UN ARCHIVO: rellena el formulario, sin internet, con
// - texto (.txt, .md, notas exportadas): nombre, ingredientes y pasos;
// - una página web guardada (.html, .webarchive de Safari): el mismo lector
//   que «Desde un enlace»;
// - una receta en .json: la de Foodie o la de otras apps (schema.org Recipe);
// - un PDF con texto (no escaneado): se lee con pdf.js (vendor/), que solo
//   se descarga la primera vez que se elige un PDF.
// Una copia de seguridad entera se importa desde Ajustes, no aquí.
// =========================================================
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_PDF_PAGES = 40; // una web guardada como PDF deja la ficha de la receta al final (25 páginas en un blog); un libro entero no se lee
const PDFJS = '../vendor/pdfjs-6.5.438/';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const lines = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/\r?\n/)).map(clean).filter(Boolean);
const httpUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

// ----- JSON -----
function fromFoodieJson(j) {
  // Archivo del recetario de Foodie: { es: {...}, en: {...} }
  const L = j.es || j.en ? (j[state.currentLang] || j.es || j.en) : j;
  const name = clean(L.nombre || L.name);
  const ingredients = lines(L.ingredientes);
  const steps = lines(L.pasos);
  if (!name || !ingredients.length) return null;
  const min = (n) => (typeof n === 'number' && n > 0 ? `${n} min` : clean(n));
  return {
    name,
    intro: clean(L.intro),
    servings: clean(j.servings || (j.porciones ? String(j.porciones) : '')),
    prep: clean(j.prepTime) || min(j.prep),
    cook: clean(j.cookTime) || min(j.coccion),
    category: clean(j.categoria),
    ingredients,
    steps,
    image: httpUrl(j.imagen),
    notes: L.notas ? [clean(L.notas)] : [],
  };
}

function isSchemaRecipe(j) {
  const types = (x) => [].concat(x?.['@type'] || []).map(String);
  if (types(j).includes('Recipe')) return true;
  return [].concat(j['@graph'] || []).some((x) => types(x).includes('Recipe'));
}

function parseRecipeJson(text) {
  let j;
  try { j = JSON.parse(text); } catch { return { error: 'toast_file_unreadable' }; }
  // Una lista de recetas (schema.org): la más completa, y se dice cuántas hay.
  if (Array.isArray(j) && j.length > 1 && j.every((x) => x && isSchemaRecipe(x))) {
    const size = (x) => [].concat(x.recipeIngredient || x.ingredients || []).length;
    const best = j.reduce((a, b) => (size(b) > size(a) ? b : a));
    const html = `<script type="application/ld+json">${JSON.stringify(best).replace(/</g, '\\u003c')}</script>`;
    const recipe = parseRecipeHtml(html, '');
    return { recipe: recipe && { ...recipe, recetas: j.length } };
  }
  if (Array.isArray(j) && j.length > 1) return { error: 'toast_file_backup' };
  if (Array.isArray(j)) j = j[0] || {};
  if (j && (j.foodie || Array.isArray(j.recetas))) return { error: 'toast_file_backup' };
  if (j && isSchemaRecipe(j)) {
    const html = `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`;
    return { recipe: parseRecipeHtml(html, '') };
  }
  return { recipe: j && typeof j === 'object' ? fromFoodieJson(j) : null };
}

// ----- Página web guardada -----
function pageUrlOf(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return httpUrl(doc.querySelector('meta[property="og:url"]')?.content)
    || httpUrl(doc.querySelector('link[rel="canonical"]')?.href);
}

async function readHtml(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = new TextDecoder('utf-8').decode(bytes);
  // .webarchive (Safari) es un plist binario con el HTML dentro
  const m = text.match(/<!doctype html[\s\S]*<\/html>|<html[\s\S]*<\/html>/i);
  return m ? m[0] : text;
}

// ----- PDF -----
// El texto de cada página, línea a línea: pdf.js da trozos de texto con su
// posición; los que comparten altura forman una línea y, si hay hueco entre
// dos trozos, se separan con un espacio.
// Las líneas de una página de PDF en el orden en que se leen. El PDF guarda
// trozos de texto con su posición, no líneas ni párrafos: se ordenan de
// arriba abajo, se separan las columnas de texto (una web impresa en dos
// columnas) y se unen las líneas de un mismo párrafo, que el ancho de la
// página cortó («…corta las patatas en» / «panadera fina.»).
function pdfPageLines(items, pageWidth) {
  const parts = items
    // (Un trozo vacío con fin de línea marca el final del anterior.)
    .map((it, i, all) => (typeof it.str === 'string' && !it.str.trim() && it.hasEOL && i > 0 ? (all[i - 1].hasEOL = true, it) : it))
    .filter((it) => typeof it.str === 'string' && it.str.trim())
    .map((it) => {
      const [, , , d, x, y] = it.transform;
      return { str: it.str, x, y, x1: x + (it.width || 0), h: Math.abs(d) || it.height || 10, eol: Boolean(it.hasEOL) };
    })
    .sort((a, b) => b.y - a.y || a.x - b.x);
  // Filas: trozos a la misma altura.
  const rows = [];
  for (const it of parts) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row.y - it.y) <= Math.min(row.h, it.h) * 0.5) row.items.push(it);
    else rows.push({ y: it.y, h: it.h, items: [it] });
  }
  // Cada fila, en trozos separados por un hueco grande (otra columna).
  const segs = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    let seg = null;
    for (const it of row.items) {
      const gap = seg ? it.x - seg.x1 : 0;
      // (Un trozo que el PDF marca como final de línea cierra el segmento:
      // dos ingredientes de una rejilla en la misma fila van separados.)
      if (seg && !seg.eol && gap <= Math.max(it.h * 1.5, 12)) {
        seg.str += gap > it.h * 0.15 && !/\s$/.test(seg.str) && !/^\s/.test(it.str) ? ` ${it.str}` : it.str;
        seg.x1 = Math.max(seg.x1, it.x1);
        seg.eol = it.eol;
      } else {
        seg = { str: it.str, x: it.x, x1: it.x1, y: row.y, h: row.h, eol: it.eol };
        segs.push(seg);
      }
    }
  }
  // Dos columnas de texto (no una tabla de nombre y cantidad): primero la
  // de la izquierda entera y luego la otra.
  const mid = pageWidth / 2;
  const right = segs.filter((g) => g.x >= mid * 0.9);
  const twoColumns = right.length >= 6 && segs.some((g) => g.x < mid * 0.9)
    && right.reduce((n, g) => n + g.str.trim().length, 0) / right.length > 25;
  const columns = twoColumns ? [segs.filter((g) => g.x < mid * 0.9), right] : [segs];
  const lines = [];
  for (const col of columns) {
    // El borde derecho del texto de la columna: una línea que llega a él
    // sigue en la de abajo.
    const ends = col.filter((g) => g.str.trim().length > 20).map((g) => g.x1).sort((a, b) => a - b);
    const edge = ends.length ? ends[Math.floor(ends.length * 0.9)] : Infinity;
    // (Y casi tan larga como las más largas: una lista de ingredientes en una
    // caja estrecha también llega al borde, pero no es un párrafo.)
    const lens = col.map((g) => g.str.trim().length).sort((a, b) => a - b);
    const longLine = lens.length ? lens[Math.floor(lens.length * 0.9)] * 0.7 : Infinity;
    let prev = null;
    for (const g of col) {
      const text = g.str.replace(/\s+/g, ' ').trim();
      const wraps = prev && prev.x1 >= edge - g.h * 3 && Math.abs(g.x - prev.x) <= g.h * 1.5
        && prev.y - g.y <= g.h * 2 && !/[:]$/.test(prev.text) && !/^(?:\d+\s*[.)]|[-•*·▪◦])\s/.test(text)
        && prev.text.length >= Math.min(longLine, 70)
        // (Lo que empieza por una cantidad es otro ingrediente, salvo tras una
        // línea muy larga: «…sazona con» / «2 cucharadas de sal».)
        && (!/^[\d½¼¾⅓⅔]/.test(text) || prev.text.length >= 80);
      if (wraps) {
        prev.text = `${prev.text} ${text}`;
        Object.assign(prev, { x1: g.x1, y: g.y });
      } else {
        prev = { text, x: g.x, x1: g.x1, y: g.y };
        lines.push(prev);
      }
    }
  }
  return lines.map((l) => l.text);
}

export async function readPdfText(file) {
  const pdfjs = await import(new URL(PDFJS + 'pdf.min.mjs', import.meta.url).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(PDFJS + 'pdf.worker.min.mjs', import.meta.url).href;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: true }).promise;
  const out = [];
  for (let p = 1; p <= Math.min(pdf.numPages, MAX_PDF_PAGES); p++) {
    const page = await pdf.getPage(p);
    const { items } = await page.getTextContent();
    out.push(...pdfPageLines(items, page.getViewport({ scale: 1 }).width), '');
  }
  // El título del PDF (al guardar una web como PDF es el de la página, con
  // el del sitio detrás: «Sopa de lentejas | Mi blog»), marcado como en
  // Markdown: es el nombre de la receta.
  const meta = await pdf.getMetadata().catch(() => null);
  const title = String(meta?.info?.Title || '').replace(/\s+/g, ' ').trim()
    .replace(/\s+[|–—·-]\s+[^|–—·-]+$/, '');
  pdf.destroy?.();
  const text = out.join('\n');
  return title && !/^(?:untitled|sin t[ií]tulo|microsoft word|document)\b|\.(?:docx?|pdf|txt|html?|pages|odt)$/i.test(title) ? `# ${title}\n${text}` : text;
}

// ----- Entrada -----
export async function importRecipeFromFile(file) {
  if (!file) return;
  const ext = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  const isPdf = ext === 'pdf' || file.type === 'application/pdf';
  if (file.size > (isPdf ? MAX_PDF_BYTES : MAX_BYTES)) { showToast(t(isPdf ? 'toast_pdf_too_big' : 'toast_file_too_big')); return; }
  let recipe = null;
  let notes = '';
  try {
    if (isPdf) {
      showToast(t('toast_pdf_reading'));
      const text = await readPdfText(file);
      // Sin texto: es un escaneo (fotos de páginas)
      if (text.replace(/\s+/g, '').length < 40) { showToast(t('toast_pdf_scanned')); return; }
      recipe = parseRecipeText(text, file.name);
    } else if (ext === 'json' || file.type === 'application/json') {
      const r = parseRecipeJson(await file.text());
      if (r.error) { showToast(t(r.error)); return; }
      recipe = r.recipe;
    } else if (['html', 'htm', 'webarchive', 'mhtml'].includes(ext) || /html/.test(file.type)) {
      const html = await readHtml(file);
      const url = pageUrlOf(html);
      recipe = parseRecipeHtml(html, url);
      notes = url;
    } else {
      recipe = parseRecipeText(await file.text(), file.name);
    }
  } catch (err) {
    console.error('Foodie: no se pudo leer el archivo', err);
    showToast(t('toast_file_unreadable'));
    return;
  }
  if (!recipe) { showToast(t('toast_file_no_recipe')); return; }
  if (recipe.notes?.length) notes = [notes, ...recipe.notes].filter(Boolean).join('\n');
  await fillRecipeForm(recipe, notes);
  // Con varias recetas en el archivo se abre una y se dice cuál.
  showToast(recipe.recetas > 1 ? t('toast_file_several', recipe.recetas, recipe.name) : t('toast_extract_ok'));
}
