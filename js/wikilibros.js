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

import { normalizeText } from './utils.js?v=82';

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
    const recipes = (data?.query?.pages || [])
      .sort((a, b) => (a.index || 0) - (b.index || 0))
      .map(pageToRecipe)
      .filter(Boolean);
    await addMissingPhotos(recipes);
    return recipes;
  } catch {
    return [];
  }
}

// ----- Fotos de Wikipedia para las recetas que no traen -----
//
// Pocas recetas de Wikilibros tienen foto. Para las demás se usa la del
// artículo de Wikipedia en español del plato, todas en una sola petición:
// primero con el nombre exacto («Ajiaco») y, si no hay, con el tipo de plato
// del principio del nombre («Flan de queso» → «Flan»). Solo con tipos de
// plato conocidos: «Arroz con pollo» no debe mostrar arroz crudo.

const WIKIPEDIA_API = 'https://es.wikipedia.org/w/api.php';
const PHOTO_TIMEOUT_MS = 4000;
// Tipos de plato que se reconocen en una foto. No los muy genéricos (sopa,
// ensalada, tarta…): una sopa cualquiera no sirve de foto para otra.
const DISH_HEADS = new Set([
  'tamal', 'tamales', 'tamalitos', 'arepa', 'arepas', 'empanada', 'empanadas', 'empanadillas', 'flan',
  'ceviche', 'cebiche', 'taco', 'tacos', 'enchiladas', 'quesadillas', 'tostadas', 'pupusas', 'paella',
  'pizza', 'lasana', 'croquetas', 'albondigas', 'gazpacho', 'salmorejo', 'churros', 'bunuelos', 'natillas',
  'brownie', 'brownies', 'crepes', 'crepas', 'hamburguesa', 'hamburguesas', 'risotto', 'mole', 'pozole',
  'chilaquiles', 'tiramisu', 'magdalenas', 'rosquillas', 'quiche', 'alfajores', 'tequenos', 'humitas'
]);

const CONNECTOR_RE = /^(?:de|del|con|al|a|la|el|en|y|sin|para)$/i;

// Del nombre más largo al más corto, cortando antes de cada «de», «con»…:
// «Tarta de queso al horno» → «Tarta de queso» → (Tarta, demasiado
// genérico). Una sola palabra solo si es un tipo de plato conocido, también
// en singular («Empanadas» → «Empanada»).
function photoCandidates(name) {
  const words = name.replace(/\s*\(.*?\)\s*/g, ' ').trim().split(/\s+/);
  const list = [words.join(' ')];
  for (let i = words.length - 1; i > 0; i--) {
    if (!CONNECTOR_RE.test(words[i]) || CONNECTOR_RE.test(words[i - 1])) continue;
    const prefix = words.slice(0, i).filter((w, j, arr) => !(j === arr.length - 1 && CONNECTOR_RE.test(w)));
    if (prefix.length >= 2 || DISH_HEADS.has(normalizeText(prefix[0]))) list.push(prefix.join(' '));
  }
  const first = words[0];
  if (DISH_HEADS.has(normalizeText(first))) {
    list.push(first);
    if (/s$/i.test(first)) list.push(first.replace(/es$/i, ''), first.replace(/s$/i, ''));
  }
  return [...new Set(list)].filter((c) => c.length > 2);
}

function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

// Una redirección puede llevar a otra cosa («Nuégados» → una planta): el
// artículo tiene que compartir una palabra con lo buscado, o casi
// («Ceviche» → «Cebiche», «Calentao» → «Calentado»).
function looksLikeSameDish(searched, found) {
  const a = normalizeText(searched).split(' ').filter((w) => w.length > 3);
  const b = normalizeText(found).split(' ').filter((w) => w.length > 3);
  return a.some((x) => b.some((y) => x === y || (x.length >= 5 && editDistance(x, y) <= 2)));
}

// Primero la foto del artículo de Wikipedia (una sola petición para todas)
// y, para las que siguen sin foto, una de Wikimedia Commons (una petición
// por receta, pocas a la vez para que Wikimedia no las rechace).
const COMMONS_PARALLEL = 4;

async function addMissingPhotos(recipes) {
  const missing = recipes.filter((r) => !r.imagen);
  if (!missing.length) return;
  const candidates = new Map(missing.map((r) => [r, photoCandidates(r.nombre)]));
  const fromWikipedia = await wikipediaPhotos(candidates);
  const queue = missing.filter((recipe) => {
    recipe.imagen = fromWikipedia.get(recipe) || '';
    return !recipe.imagen;
  });
  const worker = async () => {
    for (let recipe = queue.shift(); recipe; recipe = queue.shift()) {
      recipe.imagen = await commonsPhoto(candidates.get(recipe));
    }
  };
  await Promise.all(Array.from({ length: COMMONS_PARALLEL }, worker));
}

// Wikipedia en español: todas las recetas en una sola petición.
async function wikipediaPhotos(candidates) {
  const found = new Map();
  const titles = [...new Set([...candidates.values()].flat())].slice(0, 50);
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    redirects: '1',
    titles: titles.join('|'),
    prop: 'pageimages',
    piprop: 'thumbnail',
    pithumbsize: '700'
  });
  try {
    const res = await fetch(`${WIKIPEDIA_API}?${params}`, { signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
    if (!res.ok) return found;
    const q = (await res.json())?.query || {};
    const normalized = new Map((q.normalized || []).map((x) => [x.from, x.to]));
    const redirects = new Map((q.redirects || []).map((x) => [x.from, x.to]));
    const photos = new Map((q.pages || []).filter((p) => p.thumbnail?.source).map((p) => [p.title, p.thumbnail.source]));
    candidates.forEach((list, recipe) => {
      for (const c of list) {
        const n = normalized.get(c) || c;
        const target = redirects.get(n) || n;
        if (target !== n && !looksLikeSameDish(c, target)) continue;
        const photo = photos.get(target);
        if (photo) {
          found.set(recipe, photo.replace(/\?.*$/, ''));
          break;
        }
      }
    });
  } catch {
    // Sin foto de Wikipedia: queda la de Commons o el icono.
  }
  return found;
}

// ----- Fotos de Wikimedia Commons -----
//
// Commons tiene fotos de muchos más platos que Wikipedia («Arroz con
// pollo», «Tarta selva negra»…), pero su buscador devuelve también fotos
// que solo mencionan las palabras («Sándwiches de pollo con tomate» para
// «Pollo con tomate»). Por eso el nombre del archivo tiene que empezar por
// el nombre del plato, sin contar «de», «con»… ni plurales: «Tarta de la
// Selva Negra.JPG» vale para «Tarta selva negra»; «Arroz con pollo
// asado.jpg», para «Arroz con pollo».

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';

const stem = (w) => w.replace(/(?:es|s)$/, '');
const dishWords = (text) => normalizeText(text).split(' ').filter((w) => w && !CONNECTOR_RE.test(w)).map(stem);

function fileStartsWith(fileTitle, candidate) {
  const file = dishWords(fileTitle.replace(/^[^:]*:/, '').replace(/\.[a-z0-9]+$/i, ''));
  const dish = dishWords(candidate);
  return dish.length > 0 && dish.every((w, i) => file[i] === w);
}

async function commonsPhoto(candidates) {
  // Un nombre de una sola palabra («Colegial», «Rondon») solo si es un tipo
  // de plato conocido: si no, sale cualquier cosa que se llame igual.
  const usable = candidates.filter((c) => dishWords(c).length >= 2 || DISH_HEADS.has(normalizeText(c)));
  if (!usable.length) return '';
  // Se busca la versión más corta («Pechuga de pollo al microondas» →
  // «Pechuga de pollo»), que encuentra más fotos, y se prefiere la que
  // coincide con el nombre más largo.
  const query = usable[usable.length - 1];
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: '10',
    prop: 'imageinfo',
    iiprop: 'url',
    iiurlwidth: '700'
  });
  try {
    const res = await fetch(`${COMMONS_API}?${params}`, { signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
    if (!res.ok) return '';
    const files = ((await res.json())?.query?.pages || [])
      .filter((p) => p.imageinfo?.[0]?.thumburl)
      .sort((a, b) => (a.index || 0) - (b.index || 0));
    for (const c of usable) {
      const file = files.find((p) => fileStartsWith(p.title, c));
      if (file) return file.imageinfo[0].thumburl.replace(/\?.*$/, '');
    }
  } catch {
    // Sin foto de Commons: la receta se muestra igual, con el icono.
  }
  return '';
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
  if (/\bensaladas?\b/.test(text)) return 'Ensalada';
  return 'Plato fuerte';
}
