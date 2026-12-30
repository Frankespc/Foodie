import { normalizeText } from './utils.js?v=230';
import { isStepLine, isSectionLine } from './organizer.js?v=230';

// =========================================================
// LECTURA DE RECETAS DESDE TEXTO: lo comparten todos los lectores.
// - headingKind reconoce los títulos de sección («Ingredientes»,
//   «Preparación», «Notas», «Más recetas»…). Lo usa el lector de páginas
//   (api.js) al recorrer los títulos de la web y el lector de texto.
// - parseRecipeText lee una receta escrita como texto: archivos .txt, PDF
//   (ya convertido a texto) y, como último recurso, el texto visible de una
//   página web sin datos de receta.
// Después, todos pasan por la misma cadena (pipeline.js): organizador,
// limpiador, traductor, gramática y conversor.
// =========================================================

// Sobre texto normalizado (minúsculas, sin acentos ni signos)
const ING_CORE = '(?:los |lista de )?(?:ingredientes|ingredients)|lo que necesitas|necesitas|you will need|what you need';
const STEP_CORE = 'elaboracion|preparacion|instrucciones|pasos?|paso a paso|modo de preparacion|procedimiento|como (?:se )?(?:hace|hacer|preparar)|asi se hace|directions|instructions|method|steps|how to make|preparation';
const NOTE_CORE = 'notas?|consejos?|trucos?|sugerencias|tips?|notes?';
const SKIP_CORE = 'mas recetas|recetas relacionadas|otras recetas|more recipes|related|comentarios|comments|votar|compartir|share';

export const ING_HEADING_RE = new RegExp(`^(?:${ING_CORE})\\b`);
export const STEP_HEADING_RE = new RegExp(`\\b(?:${STEP_CORE})\\b`);
export const SKIP_HEADING_RE = new RegExp(`\\b(?:${SKIP_CORE})\\b`);
const NOTE_HEADING_RE = new RegExp(`^(?:${NOTE_CORE})\\b`);
// Estrictos, para líneas de texto: el título es la línea entera (con un
// número detrás como mucho: «Paso 2»), no una frase que lo menciona.
const strict = (core) => new RegExp(`^(?:${core})(?: \\d+)?$`);
const ING_LINE_RE = strict(ING_CORE);
const STEP_LINE_RE = strict(STEP_CORE);
const NOTE_LINE_RE = strict(NOTE_CORE);
const SKIP_LINE_RE = strict(SKIP_CORE);

// 'ing' | 'steps' | 'notes' | 'skip' | null
export function headingKind(text, { strict: isLine = false } = {}) {
  const t = normalizeText(text);
  if (!t || t.length > 80) return null;
  if (isLine) {
    if (/[.!]$/.test(String(text).trim()) || t.split(' ').length > 6) return null;
    if (SKIP_LINE_RE.test(t)) return 'skip';
    if (ING_LINE_RE.test(t)) return 'ing';
    if (STEP_LINE_RE.test(t)) return 'steps';
    if (NOTE_LINE_RE.test(t)) return 'notes';
    return null;
  }
  if (SKIP_HEADING_RE.test(t)) return 'skip';
  if (ING_HEADING_RE.test(t)) return 'ing';
  if (STEP_HEADING_RE.test(t)) return 'steps';
  if (NOTE_HEADING_RE.test(t)) return 'notes';
  return null;
}

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

const FIELD = [
  ['servings', /^(porciones|raciones|rinde|personas|servings|serves|yield)\s*[:\-]\s*(.+)$/i],
  ['prep', /^(tiempo de preparaci[oó]n|preparaci[oó]n|prep(aration)?( time)?)\s*[:\-]\s*(.+)$/i],
  ['cook', /^(tiempo de cocci[oó]n|cocci[oó]n|cook(ing)?( time)?)\s*[:\-]\s*(.+)$/i],
];
// «1.», «2)», «Paso 3:», viñetas
const stripMark = (s) => clean(s).replace(/^(paso|step)\s*\d+\s*[:.)\-]\s*/i, '').replace(/^\d+\s*[.)\-]\s+/, '').replace(/^[-•*·▪︎◦]\s*/, '');

// ----- Basura de las webs -----
// Lo que nunca es parte de una receta y se cuela en sus listas: anuncios,
// enlaces a otras noticias y créditos. Lo usan los dos lectores.
const AD_RE = /^\[?\s*(?:publicidad|anuncio|advertisement|advertising|sponsored|patrocinado)\s*\]?$/;
const PROMO_RE = /^\(?\s*(?:te puede interesar|le puede interesar|puede interesarte|lee tambien|lea tambien|ver tambien|tambien te puede gustar|te recomendamos|notas recomendadas|ultimas noticias|you may also like|you might also like|read more|read next|related)\b/;
// Un crédito al final de un paso: «…sweet potato slices.Recipe and image from
// Peru: The Cookbook…», «Receta cortesía de Vitamix».
const CREDIT_RE = /(^|[.!?)]\s*)(?:recipe (?:and (?:image|photo|photograph)s? )?(?:from|courtesy of|adapted from|by)|receta (?:y fotos? )?(?:cortes[ií]a de|adaptada de|de:|por:)|receta cortes[ií]a)\b.*$/i;

// ¿Es una línea basura (para ingredientes y pasos)?
export function isJunkLine(line) {
  const n = normalizeText(line);
  return !n || AD_RE.test(n) || PROMO_RE.test(n) || CREDIT_RE.test(clean(line)) && !clean(line).replace(CREDIT_RE, '$1').trim();
}

// Un paso sin lo que pone la web alrededor: «Paso 1», negritas de Markdown
// («**Abre los chiles**»), créditos al final. Sin nada útil, vacío.
export function cleanStepLine(line) {
  const s = clean(String(line ?? '')
    .replace(/^\s*\*+(?=\S)(?!.*\*\*)/, '')
    .replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/\*\*/g, '')
    .replace(/^\s*(?:paso|step)\s*\d+\s*[:.)\-–]?\s*/i, ''))
    .replace(CREDIT_RE, '$1').trim();
  return isJunkLine(s) ? '' : s;
}

// Un paso: lo reconoce el organizador, o es una frase (sin cantidad delante,
// 6 palabras o más y acabada en punto), o es muy larga para ser ingrediente.
function looksLikeStep(s) {
  const words = s.split(/\s+/).length;
  if (isStepLine(s) || words > 14) return true;
  return words >= 6 && /[.!]$/.test(s) && !/^(\d|[½¼¾⅓⅔]|un[ao]?\b|medi[ao]\b|a\b|an?\b)/i.test(s);
}

// Lee una receta escrita como texto (archivo, PDF o el texto visible de una
// página). Con requireHeadings, solo la acepta si encontró sus títulos
// («Ingredientes», «Preparación»): así el texto de una página entera no se
// toma por receta.
export function parseRecipeText(text, fileName = '', { requireHeadings = false } = {}) {
  const all = String(text || '').split(/\r?\n/).map((l) => l.trim());
  const out = { name: '', intro: '', servings: '', prep: '', cook: '', ingredients: [], steps: [], notes: [] };
  let section = 'head';
  const head = [];
  let sawHeaders = false;
  for (const raw of all) {
    if (!raw) continue;
    const kind = headingKind(raw, { strict: true });
    if (kind === 'skip') { section = 'skip'; continue; } // «Más recetas», «Comentarios»…
    if (kind) { section = kind; sawHeaders = true; continue; }
    if (section === 'skip') continue;
    const field = FIELD.find(([, re]) => re.test(raw));
    if (field) { const m = raw.match(field[1]); out[field[0]] = clean(m[m.length - 1]); continue; }
    if (section === 'head') head.push(raw);
    else if (section === 'ing') out.ingredients.push(stripMark(raw));
    else if (section === 'steps') {
      // Un paso partido en varias líneas (PDF, texto con saltos): si la línea
      // no empieza con número ni viñeta y el paso anterior no acabó, se une.
      const prev = out.steps[out.steps.length - 1];
      if (prev && !/[.!?:]$/.test(prev) && !/^(\d+\s*[.)\-]|[-•*·]|(paso|step)\s*\d)/i.test(raw)) out.steps[out.steps.length - 1] = `${prev} ${clean(raw)}`;
      else out.steps.push(stripMark(raw));
    }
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
  if (requireHeadings && !sawHeaders) return null;
  out.ingredients = out.ingredients.filter((l) => !isJunkLine(l));
  out.steps = out.steps.map(cleanStepLine).filter(Boolean);
  if (!out.ingredients.length || !out.steps.length) return null;
  return out;
}

// El texto visible de una página, una línea por bloque (párrafo, elemento de
// lista, título…), sin menús, pies, formularios ni scripts.
export function visibleTextOf(doc) {
  const body = doc.body?.cloneNode(true);
  if (!body) return '';
  body.querySelectorAll('script, style, noscript, nav, aside, footer, header, form, svg, iframe, template').forEach((el) => el.remove());
  body.querySelectorAll('br').forEach((el) => el.replaceWith('\n'));
  body.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, div, tr, dt, dd, section, article, blockquote, pre').forEach((el) => el.append('\n'));
  return body.textContent.replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*\n+/g, '\n');
}
