// Foodie: intermediario propio para importar recetas desde un enlace.
//
// El navegador no deja que la app lea otras webs directamente (CORS). Este
// Worker de Cloudflare descarga la página de la receta y se la devuelve a
// la app. Sustituye a los proxies gratuitos públicos, que se caen o limitan
// el uso a menudo.
//
// Uso:  GET https://<tu-worker>.workers.dev/?url=https://blog.com/receta
//       Con &solo=receta, si la página trae la receta en datos estándar
//       (JSON-LD de schema.org), devuelve solo esos datos, el título y las
//       etiquetas meta: unos KB en vez de la página entera (Kiwilimón: 1,2 MB
//       → 3 KB). Si no los trae, devuelve la página completa, para que la app
//       la lea por sus títulos, aligerada (sin estilos, iconos ni scripts que
//       no traen la receta). La cabecera X-Foodie-Mode dice cuál fue
//       (compact, slim o full).
//
// Protecciones, para que no sirva como proxy abierto para cualquiera:
// - Solo responde a la app (cabecera Origin de ALLOWED_ORIGINS).
// - Solo GET, solo http/https, sin direcciones IP ni nombres internos.
// - Solo devuelve páginas HTML, como mucho 5 MB, con límite de 10 s.
// - No reenvía cookies ni datos del usuario; se identifica con un
//   User-Agent propio y honesto (no se hace pasar por un navegador).
// - Guarda en la caché de Cloudflare las páginas descargadas durante un día.

const ALLOWED_ORIGINS = [
  'https://frankespc.github.io',
  // Para probar la app en el ordenador y en la vista previa del iPhone:
  'http://localhost:8765',
  'http://192.168.1.152:8080'
];

const USER_AGENT = 'Mozilla/5.0 (compatible; FoodieRecipeImporter/1.0; +https://frankespc.github.io/Foodie/)';
const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 10000;
const CACHE_SECONDS = 86400;

// ----- Modo «solo receta» -----
const LD_JSON_RE = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>[\s\S]*?<\/script>/gi;
const HAS_RECIPE_RE = /"@type"\s*:\s*(?:"Recipe"|\[[^\]]*"Recipe")/;

// Lo que la app usa de una página con datos de receta: los bloques JSON-LD,
// el título, las etiquetas meta (og:image, descripción…) y el enlace canónico.
// null si no hay receta en JSON-LD (entonces se devuelve la página entera).
// Lista JSON que empieza en `start` ("["), respetando textos y escapes.
function jsonArrayAt(text, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length && i < start + 400000; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '[') depth++;
    else if (c === ']' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

// Datos internos (Kiwilimón y otras): listas "ingredients" y "steps" de
// objetos con "text", dentro de un script enorme. Solo esas dos listas.
function embeddedLists(html) {
  const find = (key) => {
    const re = new RegExp(`"${key}"\\s*:\\s*\\[\\s*\\{`, 'g');
    let m;
    while ((m = re.exec(html))) {
      const list = jsonArrayAt(html, html.indexOf('[', m.index));
      const texts = Array.isArray(list) ? list.filter((x) => x && typeof x.text === 'string').map((x) => ({ text: x.text })) : [];
      if (texts.length) return texts;
    }
    return [];
  };
  const ingredients = find('ingredients');
  return ingredients.length ? { ingredients, steps: find('steps') } : null;
}

function compactRecipeHtml(html) {
  const blocks = html.match(LD_JSON_RE) || [];
  let data = '';
  if (!blocks.some((b) => HAS_RECIPE_RE.test(b))) {
    const lists = embeddedLists(html);
    if (!lists?.steps.length) return null;
    data = `<script type="application/json">${JSON.stringify(lists).replace(/</g, '\\u003c')}</script>`;
  }
  const head = html.slice(0, Math.max(html.search(/<\/head>/i), 0)) || html;
  const title = /<title\b[^>]*>[\s\S]*?<\/title>/i.exec(head)?.[0] || '';
  const metas = head.match(/<meta\b[^>]*(?:property|name)\s*=\s*["']?(?:og:|twitter:|description)[^>]*>/gi) || [];
  const canonical = /<link\b[^>]*rel\s*=\s*["']?canonical["']?[^>]*>/i.exec(head)?.[0] || '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${title}${metas.join('')}${canonical}${blocks.join('')}${data}</head><body></body></html>`;
}

// Página sin JSON-LD de receta: se aligera sin perder lo que la app lee
// (títulos, listas, párrafos y los datos internos de algunas webs, como
// Kiwilimón, que van en un script con "ingredients"). Se quitan estilos,
// iconos SVG, comentarios y los scripts que no traen la receta.
function slimHtml(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (tag) => (/application\/ld\+json|"ingredients"\s*:/i.test(tag) ? tag : ''))
    .replace(/<link\b(?![^>]*rel\s*=\s*["']?canonical)[^>]*>/gi, '')
    .replace(/\s{2,}/g, ' ');
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function reply(status, body, origin, extra = {}) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...corsHeaders(origin), ...extra }
  });
}

// Solo nombres de dominio públicos: nada de IPs (v4 o v6), localhost ni
// nombres internos.
function isPublicHost(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.')) return false;
  if (/^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[')) return false;
  if (/(?:^|\.)(?:localhost|local|internal|intranet|lan|home|corp)$/.test(host)) return false;
  return true;
}

function targetFrom(requestUrl) {
  const raw = new URL(requestUrl).searchParams.get('url') || '';
  let target;
  try {
    target = new URL(raw);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(target.protocol) || target.username || target.password) return null;
  if (target.port && !['80', '443'].includes(target.port)) return null;
  if (!isPublicHost(target.hostname)) return null;
  target.hash = '';
  return target;
}

// Lee el cuerpo hasta MAX_BYTES; si se pasa, lo corta (una receta cabe de sobra).
async function readLimited(response) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = MAX_BYTES - size;
    chunks.push(value.byteLength > room ? value.subarray(0, room) : value);
    size += Math.min(value.byteLength, room);
    if (size >= MAX_BYTES) {
      await reader.cancel();
      break;
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  // Respeta la codificación que declare la web (algunas siguen en latin-1).
  const charset = /charset=([\w-]+)/i.exec(response.headers.get('Content-Type') || '')?.[1] || 'utf-8';
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

async function handle(request, ctx) {
  const origin = request.headers.get('Origin') || '';
  if (!ALLOWED_ORIGINS.includes(origin)) {
    return new Response('Forbidden', { status: 403 });
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== 'GET') return reply(405, 'Method not allowed', origin);

  const target = targetFrom(request.url);
  const compact = new URL(request.url).searchParams.get('solo') === 'receta';
  if (!target) return reply(400, 'Invalid url', origin);

  // Caché compartida por dirección de la receta (no por quién la pide).
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(`https://foodie-proxy.cache/${encodeURIComponent(target.href)}`);
  const cached = cache && await cache.match(cacheKey);
  if (cached) {
    if (compact) return serve(await cached.text(), cached.status, origin, 'HIT', true);
    return new Response(cached.body, { status: cached.status, headers: { ...Object.fromEntries(cached.headers), ...corsHeaders(origin), 'X-Foodie-Cache': 'HIT', 'X-Foodie-Mode': 'full' } });
  }

  let upstream;
  try {
    upstream = await fetch(target.href, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Language': 'es,en;q=0.8'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (err) {
    return reply(err?.name === 'TimeoutError' ? 504 : 502, 'Could not reach the page', origin);
  }

  // Tras redirecciones, el destino final también debe ser público.
  if (!isPublicHost(new URL(upstream.url || target.href).hostname)) return reply(400, 'Invalid redirect', origin);

  const type = upstream.headers.get('Content-Type') || '';
  if (type && !/text\/html|application\/xhtml\+xml/i.test(type)) {
    await upstream.body?.cancel();
    return reply(415, 'Not an HTML page', origin);
  }

  const html = await readLimited(upstream);
  // Se devuelve el mismo estado que dio la web (403, 404…) para que la app
  // sepa si la web bloquea la lectura o la página no existe.
  const response = new Response(html, {
    status: upstream.status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` }
  });
  // En la caché va siempre la página entera; la versión corta se saca al servir.
  if (cache && upstream.ok) ctx?.waitUntil?.(cache.put(cacheKey, response.clone()));
  return serve(html, upstream.status, origin, 'MISS', compact);
}

function serve(html, status, origin, cacheState, compact) {
  const short = compact ? compactRecipeHtml(html) : null;
  const body = short ?? (compact ? slimHtml(html) : html);
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      ...corsHeaders(origin),
      'Access-Control-Expose-Headers': 'X-Foodie-Cache, X-Foodie-Mode',
      'X-Foodie-Cache': cacheState,
      'X-Foodie-Mode': short ? 'compact' : compact ? 'slim' : 'full'
    }
  });
}

export default {
  fetch(request, env, ctx) {
    return handle(request, ctx).catch(() => new Response('Error', { status: 500 }));
  }
};
