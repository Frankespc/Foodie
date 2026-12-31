import { normalizeText } from './utils.js?v=270';
import { isStepLine, isSectionLine } from './organizer.js?v=270';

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
// El final de la receta en una página entera: lo que viene detrás es la web
// (etiquetas, otras noticias, comentarios), no la receta.
const END_CORE = 'etiquetas|tags|temas relacionados|noticias relacionadas|ultimas noticias|te puede interesar|le puede interesar|puede interesarte|lee tambien|lea tambien|notas recomendadas|te recomendamos|te quedo|comentarios de|quieres comentar|deja tu comentario|leave a comment|you may also like|you might also like|more from|newsletter|suscribete|subscribe|nutrition|nutritional|informacion nutricional|valor nutricional|valores nutricionales|abrir en la app|open in app|guarda esta receta|save this recipe|mas noticias|calorias aproximadas|ver informacion nutricional|tambien te puede interesar|tambien te puede gustar';
const END_LINE_RE = new RegExp(`^(?:${END_CORE})\\b|^(?:gracias|thank you|thanks)$|^\\d+ (?:votos|votes|valoraciones|ratings|reviews|comentarios|comments)\\b`);
// Datos de la ficha que no son ingredientes: «Dificultad: Fácil», «40 minutos».
// (Y los botones de la ficha: «Scale», «1x 2x 3x», «Units: Metric US», «Nutrition».)
const META_RE = /^(?:dificultad|difficulty|tiempo(?: total| de preparacion| de coccion)?|total time|prep time|cook time|coccion|reposo|preparacion|scale|escala|nutrition|nutricion)$|^(?:dificultad|difficulty|units?|unidades) |^\d+ ?(?:min|minutos|minutes|h|horas?|hours?)$|^1 ?x ?2 ?x/;
const NOTE_LOOSE_RE = new RegExp(`^(?:${NOTE_CORE})\\b`);
// Un título con algo más detrás: «Ingredientes 4 personas:», «Ingredientes
// para preparar ceviche clásico», «Receta paso a paso del ceviche».
const ING_LOOSE_RE = new RegExp(`^(?:${ING_CORE})\\b`);
const STEP_LOOSE_RE = new RegExp(`^(?:(?:la )?receta )?(?:${STEP_CORE})\\b`);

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
export function headingKind(text, { strict: isLine = false, loose = false } = {}) {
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
  if (loose) {
    // Corto, sin punto final y sin cantidades (salvo las personas o un
    // paréntesis: «Ingredientes (6 arepas medianas)»): no es un ingrediente
    // («Necesitas 2 huevos») ni un tiempo («Preparación 15 min»).
    const bare = normalizeText(String(text).replace(/\([^()]*\)/g, ' '));
    if (/[.!]$/.test(String(text).trim()) || bare.split(' ').length > 9) return null;
    if (/\d/.test(bare.replace(/\d+\s*(?:personas|porciones|raciones|servings|people|unidades)\b/g, ''))) return null;
    if (ING_LOOSE_RE.test(t)) return 'ing';
    if (STEP_LOOSE_RE.test(t)) return 'steps';
    if (NOTE_LOOSE_RE.test(t)) return 'notes';
    return null;
  }
  if (SKIP_HEADING_RE.test(t)) return 'skip';
  if (ING_HEADING_RE.test(t)) return 'ing';
  if (STEP_HEADING_RE.test(t)) return 'steps';
  if (NOTE_HEADING_RE.test(t)) return 'notes';
  return null;
}

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// Enlaces para saltar al contenido y avisos de la web: nunca son el nombre.
const NAV_RE = /^(?:ir al|saltar al?|skip to|ir a la|es noticia|en vivo|menu|buscar|search|inicio|home|recetas|recipes|suscribete|subscribe|iniciar sesion|log ?in|sign in)\b/;

// Palabras con contenido de un texto (para comparar el nombre con la receta).
const STOP = new Set('para con los las del una unos unas por que como sus este esta esto with from that this your have will into the and for are its'.split(' '));
const contentWords = (s) => new Set(normalizeText(s).split(' ').filter((w) => w.length > 3 && !STOP.has(w)));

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
const AD_RE = /^\[?\s*(?:publicidad|anuncio|advertisement|advertising|ad|sponsored|patrocinado|guardada|saved)\s*\]?$/;
const PROMO_RE = /^\(?\s*(?:te puede interesar|le puede interesar|puede interesarte|lee tambien|lea tambien|ver tambien|tambien te puede gustar|te recomendamos|notas recomendadas|ultimas noticias|you may also like|you might also like|read more|read next|related)\b/;
// Un crédito al final de un paso: «…sweet potato slices.Recipe and image from
// Peru: The Cookbook…», «Receta cortesía de Vitamix».
const CREDIT_RE = /(^|[.!?)]\s*)(?:recipe (?:and (?:image|photo|photograph)s? )?(?:from|courtesy of|adapted from|by)|receta (?:y fotos? )?(?:cortes[ií]a de|adaptada de|de:|por:)|receta cortes[ií]a)\b.*$/i;

// ¿Es una línea basura (para ingredientes y pasos)?
// Un enlace a otra receta o noticia: «➥ Seguimos con una receta de…».
const LINK_LINE_RE = /^[➥►▶→⇒»]/;
// Un pie de foto: «El plato más famoso del Perú. Foto: iStock.»
const CAPTION_RE = /\b(?:foto|fotos|photo|imagen|image|credit)\s*:\s*\S+\.?$/i;

export function isJunkLine(line) {
  const n = normalizeText(line);
  return !n || LINK_LINE_RE.test(clean(line)) || (CAPTION_RE.test(clean(line)) && clean(line).split(/\s+/).length <= 16) || AD_RE.test(n) || PROMO_RE.test(n) || CREDIT_RE.test(clean(line)) && !clean(line).replace(CREDIT_RE, '$1').trim();
}

// Un paso sin lo que pone la web alrededor: «Paso 1», negritas de Markdown
// («**Abre los chiles**»), créditos al final. Sin nada útil, vacío.
export function cleanStepLine(line) {
  const s = clean(String(line ?? '')
    .replace(/^\s*\*+(?=\S)(?!.*\*\*)/, '')
    .replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/\*\*/g, '')
    .replace(/^\s*(?:paso|step)\s*\d+\s*[:.)\-–]?\s*/i, '')
    // «1 In an ungreased skillet…»: el número del paso sin punto.
    .replace(/^\s*\d{1,2}\s+(?=\p{Lu})/u, ''))
    .replace(CREDIT_RE, '$1').trim();
  return isJunkLine(s) ? '' : s;
}

// El nombre de una receta dentro de un documento con varias: corto, sin
// punto final ni cantidad delante.
function isBlockTitle(l) {
  const s = clean(l);
  const w = s.split(/\s+/).length;
  return w >= 1 && w <= 8 && !/[.:;,!?]$/.test(s) && !/^[\d½¼¾⅓⅔]/.test(s) && !isStepLine(s) && !isJunkLine(s);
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
  const blocks = [];
  let blockTitle = '';
  let ingInSteps = false;
  for (const raw of all) {
    if (!raw) continue;
    // Una página entera: lo que va tras la receta (etiquetas, otras noticias…)
    // ya no es la receta.
    // (Entre paréntesis, «(Le puede interesar: …)», es un enlace en medio del
    // artículo: se quita la línea y la receta sigue.)
    if (section !== 'head' && out.ingredients.length && !/^\(/.test(raw) && END_LINE_RE.test(normalizeText(raw))) { section = 'skip'; continue; }
    // (El título, «# …», no es una sección aunque diga «Cómo hacer…».)
    // Dentro de los ingredientes, solo un título de verdad o el de los pasos
    // («Cómo hacer arepas venezolanas»): «Ingredientes para el relleno» es
    // una parte de la lista.
    const loose = headingKind(raw.replace(/^#+\s*/, ''), { loose: true });
    const kind = /^#\s/.test(raw) ? null : headingKind(raw, { strict: true }) || (section !== 'ing' || !out.ingredients.length || loose !== 'ing' ? loose : null);
    // «Más recetas», «Comentarios»…: lo de detrás no es la receta. (Antes de
    // la receta, un botón «Compartir» de la página no corta nada.)
    if (kind === 'skip') { if (section !== 'head') section = 'skip'; continue; }
    // Otra vez «Ingredientes» a secas, con ingredientes ya leídos: empieza
    // otra receta (un recetario) o la ficha tras el artículo (un blog). Cada
    // parte se guarda y al final se elige una. Su nombre es la línea corta de
    // justo antes, que quedó al final de la anterior («…sírvelo frío.» /
    // «Gazpacho» / «Ingredientes»).
    // («Ingredientes para el relleno» es otra parte de la misma: se suma.)
    // (La primera receta se llama como la línea de justo antes de su
    // «Ingredientes», si no es la única de arriba: esa es el título del documento.)
    if (kind === 'ing' && !blocks.length && !out.ingredients.length && head.length >= 2 && isBlockTitle(head[head.length - 1])) blockTitle = head[head.length - 1].replace(/^#+\s*/, '');
    if (kind === 'ing' && out.ingredients.length && headingKind(raw, { strict: true }) === 'ing') {
      const tail = out.notes.length ? out.notes : out.steps;
      const last = tail[tail.length - 1];
      const title = last && isBlockTitle(last) ? tail.pop() : '';
      blocks.push({ ingredients: out.ingredients, steps: out.steps, notes: out.notes, title: blockTitle });
      blockTitle = title;
      out.ingredients = [];
      out.steps = [];
      out.notes = [];
    }
    if (kind === 'steps') ingInSteps = section === 'ing' && !out.ingredients.length;
    // Pasos antes de los ingredientes: eran de la página («How to Make the
    // best…» en un menú), no de la receta.
    if (kind === 'ing' && !out.ingredients.length) out.steps = [];
    if (kind) { section = kind; sawHeaders = true; continue; }
    if (section === 'skip') continue;
    // Un anuncio entre dos líneas no se pega al paso de antes.
    if (section !== 'head' && isJunkLine(raw)) continue;
    const field = FIELD.find(([, re]) => re.test(raw));
    if (field) { const m = raw.match(field[1]); out[field[0]] = clean(m[m.length - 1]); continue; }
    // «Los ingredientes principales son: una pizca de pimienta, 1 kg de
    // pescado, …»: la lista va en la frase; lo que sigue son los pasos.
    const inline = !out.ingredients.length && raw.match(/^(?:los |las )?(?:ingredientes|ingredients)(?: principales| basicos| que (?:necesitas?|se necesitan))?(?: son| are)?\s*:\s*(.+)$/i);
    if (inline && (inline[1].match(/,/g) || []).length >= 2) {
      out.ingredients.push(...inline[1].replace(/\.$/, '').split(/\s*,\s*/).map(clean).filter((x) => /\p{L}/u.test(x)));
      section = 'steps';
      sawHeaders = true;
      continue;
    }
    // En los ingredientes, «1. Fríe las patatas:» empieza los pasos.
    if (section === 'ing' && out.ingredients.length && /^1\s*[.)]\s+\p{L}/u.test(raw) && (/:$/.test(raw) || looksLikeStep(stripMark(raw)))) section = 'steps';
    if (section === 'head') head.push(raw);
    else if (section === 'ing') {
      const t = normalizeText(raw);
      if (META_RE.test(t)) continue;
      // «Para 8 unidades»: las porciones.
      const serves = raw.match(/^(?:para|rinde|serves|makes)\s+(\d+(?:\s*-\s*\d+)?\s*(?:personas|porciones|raciones|unidades|people|servings)?)\s*:?$/i);
      if (serves) { out.servings ||= clean(serves[1]); continue; }
      // Un ingrediente partido en dos líneas (columna estrecha de un PDF):
      // «1/4 cup salted pumpkin seeds or» / «pepitas».
      const before = out.ingredients[out.ingredients.length - 1];
      if (before && /(?:,|\b(?:and|or|y|o|de|con|with|of))$/i.test(before) && /^\p{Ll}/u.test(raw)) {
        out.ingredients[out.ingredients.length - 1] = `${before} ${clean(raw)}`;
        continue;
      }
      // La cantidad en su propia línea, tras el nombre («Harina de maíz» /
      // «300 g»): va delante del ingrediente.
      const prev = out.ingredients[out.ingredients.length - 1];
      if (prev && /^[\d½¼¾⅓⅔.,/\s-]+(?:\s*[\p{L}.]{1,12})?$/u.test(raw) && !/^[\d½¼¾⅓⅔]/.test(prev)) {
        out.ingredients[out.ingredients.length - 1] = `${clean(raw)} ${prev}`;
        continue;
      }
      // Un párrafo del artículo no es un ingrediente.
      if (raw.split(/\s+/).length >= 12 && /[.!?:]$/.test(raw) && !/^[\d½¼¾⅓⅔]/.test(raw)) continue;
      out.ingredients.push(stripMark(raw));
    }
    else if (section === 'steps') {
      // Un paso partido en varias líneas (PDF, texto con saltos): si la línea
      // no empieza con número ni viñeta y el paso anterior no acabó, se une.
      const prev = out.steps[out.steps.length - 1];
      // «Ingredients» y «Directions» juntos (dos columnas de una ficha en un
      // PDF): hasta el primer paso, lo que viene son los ingredientes.
      if (!prev && ingInSteps && !looksLikeStep(stripMark(raw)) && !META_RE.test(normalizeText(raw))) {
        const last = out.ingredients[out.ingredients.length - 1];
        if (last && /(?:,|\b(?:and|or|y|o|de|con|with|of))$/i.test(last) && /^\p{Ll}/u.test(raw)) out.ingredients[out.ingredients.length - 1] = `${last} ${clean(raw)}`;
        else out.ingredients.push(stripMark(raw));
        continue;
      }
      // Antes del primer paso, los datos de la ficha («10 min», «Cocción»).
      if (!prev && (META_RE.test(normalizeText(raw)) || (raw.split(/\s+/).length <= 3 && !/[.!?]$/.test(raw)))) continue;
      // Un subtítulo corto del paso («Fríe las patatas:») va con su texto.
      if (prev && /:$/.test(prev) && prev.split(/\s+/).length <= 8 && !/^(\d+\s*[.)]|(paso|step)\s*\d)/i.test(raw)) { out.steps[out.steps.length - 1] = `${prev} ${clean(raw)}`; continue; }
      if (prev && !/[.!?:]$/.test(prev) && !/^(\d+\s*[.)\-]|[-•*·]|(paso|step)\s*\d)/i.test(raw)) out.steps[out.steps.length - 1] = `${prev} ${clean(raw)}`;
      else out.steps.push(stripMark(raw));
    }
    else out.notes.push(raw);
  }
  // Varias partes con «Ingredientes»: se queda con una.
  let chosenTitle = '';
  if (blocks.length) {
    const all = [...blocks, { ingredients: out.ingredients, steps: out.steps, notes: out.notes, title: blockTitle }]
      .filter((b) => b.ingredients.length && b.steps.length);
    // Una receta de verdad lleva cantidades («Very ripe bananas», «Eggs» en el
    // artículo de un blog no lo son).
    const qty = (b) => b.ingredients.filter((l) => /^[\d½¼¾⅓⅔]/.test(l)).length;
    const real = all.filter((b) => qty(b) >= 2);
    const pool = real.length ? real : all;
    // La del título del documento (o del archivo); si no, la más completa.
    const docTitle = (head.find((l) => /^#\s+\S/.test(l)) || '').replace(/^#+\s*/, '') || String(fileName).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const docWords = contentWords(docTitle);
    const matches = (b) => {
      const w = [...contentWords(b.title)];
      return w.length && w.filter((x) => docWords.has(x)).length >= Math.ceil(w.length / 2);
    };
    const chosen = pool.find((b) => b.title && matches(b))
      || pool.reduce((a, b) => (qty(b) + b.steps.length > qty(a) + a.steps.length ? b : a), pool[0]);
    if (chosen) {
      Object.assign(out, { ingredients: chosen.ingredients, steps: chosen.steps, notes: chosen.notes });
      chosenTitle = chosen.title;
      // Cuántas recetas distintas hay (la ficha de un blog con el mismo nombre
      // que el artículo es la misma receta).
      const names = new Set(real.map((b) => normalizeText(b.title || docTitle)));
      if (names.size > 1) out.recetas = names.size;
    }
  }
  // El nombre: el título marcado con «#» (el de la página en el texto de una
  // web), o la línea corta de arriba que más se parece a la receta (en un
  // PDF de una web la primera suele ser el nombre del sitio o un menú), o la
  // primera línea, o el nombre del archivo.
  const marked = head.findIndex((l) => /^#\s+\S/.test(l));
  const recipeWords = contentWords([...out.ingredients, ...out.steps].join(' '));
  const isTitle = (l) => {
    const w = clean(l).split(/\s+/).length;
    return w >= 1 && w <= 14 && !/[.:;]$/.test(l) && !isStepLine(l) && !NAV_RE.test(normalizeText(l)) && !isJunkLine(l);
  };
  let at = marked;
  if (at < 0 && sawHeaders && head.length > 1) {
    let best = 0;
    head.slice(0, 60).forEach((l, i) => {
      if (!isTitle(l)) return;
      const score = [...contentWords(l)].filter((w) => recipeWords.has(w)).length;
      if (score > best) { best = score; at = i; }
    });
  }
  if (at < 0) at = head[0] && isTitle(head[0].replace(/^#+\s*/, '')) ? 0 : -1;
  out.name = at >= 0 ? clean(head[at].replace(/^#+\s*/, '')) : clean(String(fileName).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  // En un documento con varias recetas, la elegida tiene su propio nombre.
  if (out.recetas && chosenTitle) out.name = clean(chosenTitle);
  const rest = at >= 0 ? head.slice(at + 1) : head;
  if (sawHeaders) {
    // La introducción: lo que va tras el nombre, sin lo que es de la web.
    // En una página entera, solo el primer párrafo de verdad.
    const lines = rest.map((l) => l.replace(/^#+\s*/, '')).filter((l) => !isJunkLine(l) && !NAV_RE.test(normalizeText(l)));
    out.intro = marked >= 0 || head.length > 8 ? (lines.find((l) => l.split(/\s+/).length >= 8 && /[.!?]$/.test(l)) || '') : lines.join(' ');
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
  // El título de la página (el primer H1 del artículo; a menudo va dentro de
  // un <header>, que se quita), marcado como en Markdown: es el nombre.
  const h1 = [...body.querySelectorAll('main h1, article h1'), ...body.querySelectorAll('h1')].find((el) => !el.closest('nav') && el.textContent.trim());
  const title = h1 ? h1.textContent.replace(/\s+/g, ' ').trim() : '';
  body.querySelectorAll('script, style, noscript, nav, aside, footer, header, form, svg, iframe, template').forEach((el) => el.remove());
  body.querySelectorAll('br').forEach((el) => el.replaceWith('\n'));
  body.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, div, tr, dt, dd, section, article, blockquote, pre').forEach((el) => el.append('\n'));
  const text = body.textContent.replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*\n+/g, '\n');
  return title ? `# ${title}\n${text}` : text;
}
