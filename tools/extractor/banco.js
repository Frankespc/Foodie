// Banco de pruebas del extractor, en el navegador (los lectores usan
// DOMParser y pdf.js). Lo carga tools/probar-extractor.mjs y llama a
// window.probarCaso(caso) por cada receta de casos.json.
const V = new URL(import.meta.url).searchParams.get('v') || '';
const load = (name) => import(`../../js/${name}?v=${V}`);
const [api, text, file, pipeline, ingredients, utensils, measures, utils] = await Promise.all([
  load('api.js'), load('recipe-text.js'), load('import-file.js'), load('pipeline.js'),
  load('ingredients.js'), load('utensils.js'), load('measures.js'), load('utils.js')
]);
await Promise.all([ingredients.ingredientsReady, utensils.utensilsReady, measures.measuresReady]);
const norm = utils.normalizeText;

// Quita los datos estándar (JSON-LD, microdatos) y los internos: así se
// prueba el lector de títulos y de texto con la misma página.
function sinDatos(html) {
  return html
    .replace(/<script\b[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?"ingredients"\s*:\s*\[[\s\S]*?<\/script>/gi, '')
    .replace(/\sitem(?:type|prop|scope)(?:="[^"]*")?/gi, '');
}

// Como la ve el usuario en el formulario: organizada y limpia, en el idioma
// de la página (para comparar sin traducir).
function preparar(rec, idioma) {
  if (!rec) return null;
  const p = pipeline.prepareRecipe({ ingredientes: rec.ingredients || [], pasos: (rec.steps || []).join('\n') }, idioma, 'original');
  return { nombre: rec.name || '', ingredientes: p.ingredientes.filter(Boolean), pasos: String(p.pasos || '').split('\n').map((s) => s.trim()).filter(Boolean) };
}

// Cada clave casa con una línea distinta (la primera libre que la contiene).
function emparejar(claves, lineas) {
  const usadas = new Set();
  let encontradas = 0;
  for (const c of claves.map(norm)) {
    const re = new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    const i = lineas.findIndex((l, k) => !usadas.has(k) && re.test(norm(l)));
    if (i >= 0) { usadas.add(i); encontradas++; }
  }
  return { encontradas, usadas };
}

function puntuar(caso, out) {
  if (!out) return { ok: false, motivo: 'sin receta' };
  const ings = out.ingredientes;
  const titulos = ings.filter((l) => /:$/.test(l.trim())).length; // «Para la salsa:» no cuenta
  const ing = emparejar(caso.ingredientes, ings);
  const recall = ing.encontradas / caso.ingredientes.length;
  const precision = ings.length - titulos ? ing.usadas.size / (ings.length - titulos) : 0;
  const pasosTexto = norm(out.pasos.join(' '));
  const cobertura = caso.pasos.filter((c) => pasosTexto.includes(norm(c))).length / caso.pasos.length;
  const todo = `${out.nombre}\n${ings.join('\n')}\n${out.pasos.join('\n')}`.toLowerCase();
  const basura = (caso.no || []).filter((b) => todo.includes(b.toLowerCase()) || norm(todo).includes(norm(b) || '\u0000'));
  const nombre = norm(out.nombre).includes(norm(caso.nombre));
  const ok = recall >= 0.9 && precision >= 0.85 && cobertura >= 0.8 && !basura.length && nombre;
  return { ok, recall, precision, cobertura, basura, nombre, ingredientes: ings.length, pasos: out.pasos.length };
}

window.probarCaso = async (caso, formatos) => {
  const html = await (await fetch(`paginas/${caso.id}.html`)).text();
  const pageUrl = caso.url;
  const res = {};
  const run = async (fmt, fn) => {
    if (formatos && !formatos.includes(fmt)) return;
    try {
      const out = preparar(await fn(), caso.idioma);
      res[fmt] = { ...puntuar(caso, out), salida: out };
    } catch (err) {
      res[fmt] = { ok: false, motivo: `error: ${err.message}` };
    }
  };
  await run('enlace', () => api.parseRecipeHtml(html, pageUrl));
  if (!caso.sinDatos) await run('sin datos', () => api.parseRecipeHtml(sinDatos(html), pageUrl));
  await run('texto', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return text.parseRecipeText(text.visibleTextOf(doc), `${caso.id}.txt`);
  });
  await run('pdf', async () => {
    const r = await fetch(`paginas/${caso.id}.pdf`);
    if (!r.ok) throw new Error('falta el PDF');
    const blob = await r.blob();
    return text.parseRecipeText(await file.readPdfText(new File([blob], `${caso.id}.pdf`)), `${caso.id}.pdf`);
  });
  return res;
};
window.bancoListo = true;
