// Recetas de Wikilibros en español (es.wikibooks.org, «Artes culinarias»):
// un recetario libre (licencia CC BY-SA) con unas mil recetas escritas en
// español, muchas latinoamericanas. Su API se puede consultar desde el
// navegador sin clave (origin=*).
//
// Una sola petición trae, para cada resultado, el texto de la página
// (wikitexto) y su foto. La mayoría de las recetas usan la plantilla
// {{Artes culinarias/Datos de receta|comensales=…|tiempo=…|ingredientes=…|
// procedimiento=…}}; las más antiguas, secciones «== Ingredientes ==» y
// «== Preparación ==». Se aceptan las dos formas.

import { normalizeText } from './utils.js?v=280';

const API = 'https://es.wikibooks.org/w/api.php';
const PAGE_URL = 'https://es.wikibooks.org/wiki/';
const PREFIX = 'Artes culinarias/Recetas/';
const SEARCH_LIMIT = 12;
const TIMEOUT_MS = 8000;

export async function searchWikilibros(query) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    generator: 'search',
    // Las bebidas alcohólicas (muchos cócteles de pisco) no son recetas de
    // cocina: fuera ya en la búsqueda, para que no ocupen sitio.
    gsrsearch: `${query} -incategory:"Bebidas alcohólicas" prefix:${PREFIX}`,
    gsrlimit: String(SEARCH_LIMIT),
    prop: 'revisions|pageimages',
    rvprop: 'content',
    rvslots: 'main',
    piprop: 'thumbnail',
    pithumbsize: '700'
  });
  try {
    const res = await fetch(`${API}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.query?.pages || [])
      .sort((a, b) => (a.index || 0) - (b.index || 0))
      .map(pageToRecipe)
      .filter(Boolean);
  } catch {
    return [];
  }
}

function pageToRecipe(page) {
  const name = String(page.title || '').startsWith(PREFIX) ? page.title.slice(PREFIX.length) : '';
  // Las páginas índice («Artes culinarias/Recetas/P») no son recetas.
  if (!name || name.length < 3 || name.includes('/')) return null;
  const wikitext = page.revisions?.[0]?.slots?.main?.content || '';
  const parsed = parseRecipeWikitext(wikitext);
  // Sin ingredientes la app no puede decir qué falta: no se muestra.
  if (!parsed.ingredients.length || !parsed.steps.length || parsed.isDrink) return null;

  const url = PAGE_URL + encodeURIComponent(page.title.replace(/ /g, '_')).replace(/%2F/g, '/');
  const notes = [parsed.tips.join('\n'), `Fuente: Wikilibros (CC BY-SA) ${url}`].filter(Boolean).join('\n\n');
  return {
    id: `wb-${page.pageid}`,
    isWeb: true,
    idioma: 'es',
    nombre: name,
    categoria: parsed.category,
    imagen: page.thumbnail?.source ? page.thumbnail.source.replace(/\?.*$/, '') : '',
    intro: parsed.intro,
    ingredientes: parsed.ingredients,
    pasos: parsed.steps.join('\n'),
    prepTime: parsed.time,
    servings: parsed.servings,
    notas: notes
  };
}

// ----- Wikitexto → texto -----

// Enlaces, negritas, etiquetas y entidades: queda el texto que se lee.
function cleanInline(text) {
  return String(text || '')
    .replace(/\[\[(?:archivo|file|imagen|image|categor[ií]a|category):[^\]]*\]\]/gi, '')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1')
    .replace(/\[https?:\/\/[^\]]+\]/g, '')
    .replace(/'{2,}/g, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

// Plantillas sueltas dentro del texto que solo marcan una palabra:
// {{ing|pollo}}, {{ing|Chile|Chile mulato}}, {{ute|olla}}, {{rec|gazpacho}}.
const INLINE_TEMPLATES = new Set(['ing', 'ute', 'rec', 'w', 'lang', 'nowrap']);

// Cada plantilla, de la más interior a la exterior. Las de la receta se
// guardan aparte; las que marcan una palabra dejan esa palabra; el resto
// (iconos, avisos…) se quita.
function extractTemplates(text) {
  const found = { data: null, info: '', tips: [], names: [] };
  let out = text;
  for (let i = 0; i < 50; i++) {
    const next = out.replace(/\{\{([^{}]*)\}\}/g, (_, inner) => {
      const parts = inner.split('|');
      const nameRaw = parts[0].trim();
      const name = normalizeText(nameRaw);
      const args = parts.slice(1);
      found.names.push(name);
      if (/datos de receta$/.test(name)) {
        found.data = templateParams(args);
        return '\n';
      }
      if (/informacion receta$/.test(name)) {
        found.info = args.join('|');
        return '\n';
      }
      if (/trucos$/.test(name)) {
        found.tips.push(args.join('|'));
        return '\n';
      }
      if (INLINE_TEMPLATES.has(name.split(' ')[0]) && args.length) return args[args.length - 1];
      return '';
    });
    if (next === out) break;
    out = next;
  }
  return { rest: out, ...found };
}

// |nombre = valor (varias líneas) → { nombre: valor }
function templateParams(args) {
  const params = {};
  args.forEach((arg) => {
    const m = /^\s*([^=\n]+?)\s*=([\s\S]*)$/.exec(arg);
    if (m) params[normalizeText(m[1])] = m[2].trim();
  });
  return params;
}

// Líneas de una lista (* o #); si no es una lista, los párrafos.
function listItems(text) {
  const lines = String(text || '').split(/\r?\n/);
  const items = lines.filter((l) => /^\s*[*#]/.test(l)).map((l) => cleanInline(l.replace(/^\s*[*#:]+/, '')));
  if (items.length) return items.filter(Boolean);
  return String(text || '').split(/\n\s*\n/).map((p) => cleanInline(p.replace(/^\s*[;:]+/gm, ''))).filter(Boolean);
}

const ING_SECTION_RE = /^ingredientes?\b/;
const SKIP_SECTION_RE = /\b(?:vease|ver tambien|enlaces|referencias|bibliografia|fuentes|notas|galeria|historia|variantes|curiosidades)\b/;
const TIPS_SECTION_RE = /\b(?:trucos|consejos|sugerencias)\b/;

const PLACEHOLDER_RE = /\b(?:numero|del 1 al 5)\b/;

function parseRecipeWikitext(wikitext) {
  const noComments = String(wikitext || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>/]*\/>/gi, '')
    .replace(/<ref[\s\S]*?<\/ref>/gi, '')
    .replace(/__[A-Z]+__/g, '');
  const categories = [...noComments.matchAll(/\[\[categor[ií]a:([^\]|]+)/gi)].map((m) => normalizeText(m[1]));
  // Los enlaces se resuelven antes que las plantillas: su «|» no es un
  // separador de parámetros.
  const linked = noComments
    .replace(/\[\[(?:categor[ií]a|category):[^\]]*\]\]/gi, '')
    .replace(/\[\[(?:archivo|file|imagen|image):(?:[^\][]|\[\[[^\]]*\]\])*\]\]/gi, '')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1');
  const { rest, data, info, tips, names } = extractTemplates(linked);

  // Lo que queda, por secciones: [{ title, body }]; la primera, sin título.
  const sections = [{ title: '', body: [] }];
  rest.split(/\r?\n/).forEach((line) => {
    const h = /^\s*(=+)\s*(.*?)\s*\1\s*$/.exec(line);
    if (h) sections.push({ title: normalizeText(h[2]), heading: cleanInline(h[2]), body: [] });
    else sections[sections.length - 1].body.push(line);
  });
  sections.forEach((s) => { s.text = s.body.join('\n').trim(); });

  let ingredients = data?.ingredientes ? listItems(data.ingredientes) : [];
  let steps = data?.procedimiento ? listItems(data.procedimiento) : [];
  const tipLines = tips.flatMap(listItems);

  if (!ingredients.length) {
    const sec = sections.find((s) => ING_SECTION_RE.test(s.title));
    if (sec) ingredients = listItems(sec.text);
  }
  if (!steps.length) {
    // Todas las secciones con contenido que no son ingredientes ni anexos,
    // en orden («Preparación», «Armar», «Asar»…). Con más de una, su título
    // queda como un paso más para no perder el contexto.
    const stepSections = sections.filter((s) => s.title && s.text
      && !ING_SECTION_RE.test(s.title) && !SKIP_SECTION_RE.test(s.title) && !TIPS_SECTION_RE.test(s.title));
    steps = stepSections.flatMap((s) => (stepSections.length > 1 ? [`${s.heading.replace(/:$/, '')}:`] : []).concat(listItems(s.text)));
  }
  sections.filter((s) => TIPS_SECTION_RE.test(s.title)).forEach((s) => tipLines.push(...listItems(s.text)));

  const introText = cleanInline(info) || cleanInline(sections[0].text.split(/\n\s*\n/)[0] || '');
  const servings = cleanInline(data?.comensales || '');
  const time = cleanInline(data?.tiempo || '').replace(/\.$/, '');

  return {
    ingredients: ingredients.slice(0, 60),
    steps: steps.slice(0, 60),
    tips: tipLines.slice(0, 10),
    intro: introText.length > 400 ? `${introText.slice(0, 397).replace(/\s+\S*$/, '')}…` : introText,
    servings: PLACEHOLDER_RE.test(normalizeText(servings)) ? '' : servings,
    time: PLACEHOLDER_RE.test(normalizeText(time)) ? '' : time,
    category: guessCategory(categories, data?.cat),
    // Por si alguna bebida no tiene la categoría: los cócteles de pisco
    // llevan la plantilla {{Pisco (Perú)}}.
    isDrink: /\b(?:bebidas?|cocteles?|cocteleria|tragos?|licores?)\b/.test(` ${categories.join(' ')} ${normalizeText(data?.cat)} `)
      || names.some((n) => /^pisco\b/.test(n))
  };
}

function guessCategory(categories, cat) {
  const text = ` ${[...categories, normalizeText(cat)].join(' ')} `;
  if (/\b(?:postres?|reposteria|dulces?|tartas?|pasteles?|galletas|helados?)\b/.test(text)) return 'Postre';
  if (/\b(?:bebidas?|refrescos?|licuados?|batidos?)\b/.test(text)) return 'Bebida';
  if (/\bensaladas?\b/.test(text)) return 'Ensalada';
  if (/\b(?:sopas?|caldos?|cremas?|pozoles?)\b/.test(text)) return 'Sopa';
  if (/\b(?:antojitos?|tacos?|tamales?|tortas?)\b/.test(text)) return 'Antojito';
  if (/\b(?:entradas?|aperitivos?|botanas?|tapas?|salsas?)\b/.test(text)) return 'Entrada';
  if (/\b(?:guarniciones?|acompanamientos?)\b/.test(text)) return 'Guarnición';
  if (/\b(?:panes?|panaderia|bolleria)\b/.test(text)) return 'Pan';
  return 'Plato fuerte';
}
