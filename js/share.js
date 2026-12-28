// =========================================================
// COMPARTIR CON UN ENLACE: en vez de mandar la receta como texto, se manda un
// enlace a Foodie que la abre con su diseño (y se puede guardar).
// - Recetas de Foodie: r/<id>.html, una página pequeña con la vista previa
//   (nombre y descripción para WhatsApp o Mensajes) que abre ?receta=<id>.
//   Las genera tools/recetario-indice.mjs.
// - Tus recetas: viven solo en tu iPhone, así que van dentro del enlace,
//   comprimidas, tras #r= (lo de después de # no sale del teléfono hasta que
//   se abre el enlace). Tu foto no cabe: solo va la de una web (su dirección).
// =========================================================
export const SITE_URL = 'https://frankespc.github.io/Foodie/';

// Claves cortas: el enlace queda más corto
const FIELDS = {
  n: 'nombre', c: 'categoria', i: 'intro', g: 'ingredientes', p: 'pasos', o: 'notas',
  s: 'servings', a: 'prepTime', b: 'cookTime', r: 'restTime', f: 'imagen', k: 'cocina', m: 'momento',
};

// La dirección de esta copia de Foodie (en GitHub Pages, SITE_URL; en local,
// la del servidor de pruebas).
function baseUrl() {
  const { origin, pathname } = window.location;
  if (!origin.startsWith('http')) return SITE_URL;
  return origin + pathname.replace(/index\.html$/, '');
}

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

// FNV-1a de 32 bits: una huella corta del enlace
function hashOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

function foodieIdOf(rec) {
  const id = rec.isFoodie ? rec.id : rec.sourceId;
  return String(id || '').startsWith('foodie:') ? String(id).slice(7) : '';
}

export async function buildShareUrl(rec) {
  const foodieId = foodieIdOf(rec);
  if (foodieId) return `${baseUrl()}r/${encodeURIComponent(foodieId)}.html`;

  const data = {};
  for (const [short, key] of Object.entries(FIELDS)) {
    let v = rec[key];
    if (key === 'imagen' && !/^https?:\/\//.test(v || '')) v = '';
    if (Array.isArray(v) ? v.length : v) data[short] = v;
  }
  const json = new TextEncoder().encode(JSON.stringify(data));
  // «z»: comprimido; «j»: sin comprimir (navegadores sin CompressionStream)
  const payload = typeof CompressionStream === 'function'
    ? 'z' + toBase64Url(await pipe(json, new CompressionStream('deflate-raw')))
    : 'j' + toBase64Url(json);
  return `${baseUrl()}#r=${payload}`;
}

// Receta que llega en un enlace #r=…, lista para abrirla como una de internet
// (con «Guardar»). null si el enlace está roto.
export async function decodeSharedRecipe(payload) {
  try {
    const kind = payload[0];
    let bytes = fromBase64Url(payload.slice(1));
    if (kind === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    else if (kind !== 'j') return null;
    const data = JSON.parse(new TextDecoder().decode(bytes));
    const rec = {};
    for (const [short, key] of Object.entries(FIELDS)) if (data[short] !== undefined) rec[key] = data[short];
    if (!rec.nombre) return null;
    rec.ingredientes = Array.isArray(rec.ingredientes) ? rec.ingredientes : [];
    rec.id = `shared:${hashOf(payload)}`; // el mismo enlace no se guarda dos veces
    rec.isWeb = true;
    rec.isShared = true;
    return rec;
  } catch {
    return null;
  }
}
