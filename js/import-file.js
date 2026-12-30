import { t } from './i18n.js?v=224';
import { state } from './state.js?v=224';
import { showToast } from './utils.js?v=224';
import { parseRecipeHtml, fillRecipeForm } from './api.js?v=224';
import { isStepLine, isSectionLine } from './organizer.js?v=224';

// =========================================================
// NUEVA RECETA DESDE UN ARCHIVO: rellena el formulario, sin internet, con
// - texto (.txt, .md, notas exportadas): nombre, ingredientes y pasos;
// - una página web guardada (.html, .webarchive de Safari): el mismo lector
//   que «Desde un enlace»;
// - una receta en .json: la de Foodie o la de otras apps (schema.org Recipe).
// Una copia de seguridad entera se importa desde Ajustes, no aquí.
// =========================================================
const MAX_BYTES = 5 * 1024 * 1024;

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const lines = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/\r?\n/)).map(clean).filter(Boolean);
const httpUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

// ----- Texto -----
const HEAD = (s) => clean(s).replace(/^[#*\-–—=\s]+|[#*:\-–—=\s]+$/g, '').toLocaleLowerCase();
const ING_HEAD = /^(ingredientes|ingredients|lo que necesitas|necesitas)$/;
const STEP_HEAD = /^(preparaci[oó]n|pasos|instrucciones|elaboraci[oó]n|procedimiento|modo de preparaci[oó]n|c[oó]mo se hace|method|directions|instructions|steps|preparation)$/;
const NOTE_HEAD = /^(notas?|consejos?|trucos?|tips?|notes?)$/;
const FIELD = [
  ['servings', /^(porciones|raciones|rinde|personas|servings|serves|yield)\s*[:\-]\s*(.+)$/i],
  ['prep', /^(tiempo de preparaci[oó]n|preparaci[oó]n|prep(aration)?( time)?)\s*[:\-]\s*(.+)$/i],
  ['cook', /^(tiempo de cocci[oó]n|cocci[oó]n|cook(ing)?( time)?)\s*[:\-]\s*(.+)$/i],
];
// «1.», «2)», «Paso 3:», viñetas
const stripMark = (s) => clean(s).replace(/^(paso|step)\s*\d+\s*[:.)\-]\s*/i, '').replace(/^\d+\s*[.)\-]\s+/, '').replace(/^[-•*·▪︎◦]\s*/, '');

// Un paso: lo reconoce el organizador, o es una frase (sin cantidad delante,
// 6 palabras o más y acabada en punto), o es muy larga para ser ingrediente.
function looksLikeStep(s) {
  const words = s.split(/\s+/).length;
  if (isStepLine(s) || words > 14) return true;
  return words >= 6 && /[.!]$/.test(s) && !/^(\d|[½¼¾⅓⅔]|un[ao]?\b|medi[ao]\b|a\b|an?\b)/i.test(s);
}

export function parseRecipeText(text, fileName = '') {
  const all = String(text || '').split(/\r?\n/).map((l) => l.trim());
  const out = { name: '', intro: '', servings: '', prep: '', cook: '', ingredients: [], steps: [], notes: [] };
  let section = 'head';
  const head = [];
  let sawHeaders = false;
  for (const raw of all) {
    if (!raw) continue;
    const h = HEAD(raw);
    if (ING_HEAD.test(h)) { section = 'ing'; sawHeaders = true; continue; }
    if (STEP_HEAD.test(h)) { section = 'steps'; sawHeaders = true; continue; }
    if (NOTE_HEAD.test(h)) { section = 'notes'; sawHeaders = true; continue; }
    const field = FIELD.find(([, re]) => re.test(raw));
    if (field) { const m = raw.match(field[1]); out[field[0]] = clean(m[m.length - 1]); continue; }
    if (section === 'head') head.push(raw);
    else if (section === 'ing') out.ingredients.push(stripMark(raw));
    else if (section === 'steps') out.steps.push(stripMark(raw));
    else out.notes.push(raw);
  }
  // El nombre: la primera línea (sin «#»), o el nombre del archivo
  const first = head[0] ? clean(head[0].replace(/^#+\s*/, '')) : '';
  const firstIsName = first && first.split(/\s+/).length <= 12 && !isStepLine(first);
  out.name = firstIsName ? first : clean(String(fileName).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  const rest = firstIsName ? head.slice(1) : head;
  if (sawHeaders) {
    out.intro = rest.join(' ');
  } else {
    // Sin títulos: cada línea, a ingredientes o a pasos según lo que parece
    for (const l of rest) {
      const s = stripMark(l);
      if (isSectionLine(s)) out.ingredients.push(s);
      else if (looksLikeStep(s)) out.steps.push(s);
      else out.ingredients.push(s);
    }
  }
  if (!out.ingredients.length || !out.steps.length) return null;
  return out;
}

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

// ----- Entrada -----
export async function importRecipeFromFile(file) {
  if (!file) return;
  if (file.size > MAX_BYTES) { showToast(t('toast_file_too_big')); return; }
  const ext = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  let recipe = null;
  let notes = '';
  try {
    if (ext === 'json' || file.type === 'application/json') {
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
  showToast(t('toast_extract_ok'));
}
