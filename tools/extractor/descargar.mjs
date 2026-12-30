// Descarga las páginas de tools/extractor/casos.json a tools/extractor/paginas/
// (no se suben al repositorio: son contenido de otras webs). Pasa por el
// Worker propio, como la app, para que lo que se prueba sea lo que la app ve.
//   node tools/extractor/descargar.mjs          (solo las que faltan)
//   node tools/extractor/descargar.mjs --todas  (vuelve a bajarlas todas)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const WORKER = 'https://foodie-app.foodie-recipe.workers.dev/';
const dir = new URL('./paginas/', import.meta.url);
mkdirSync(dir, { recursive: true });
const casos = JSON.parse(readFileSync(new URL('./casos.json', import.meta.url), 'utf8'));
const todas = process.argv.includes('--todas');

for (const c of casos) {
  const file = new URL(`${c.id}.html`, dir);
  if (!todas && existsSync(file)) continue;
  try {
    const res = await fetch(`${WORKER}?url=${encodeURIComponent(c.url)}`, {
      headers: { Origin: 'https://frankespc.github.io' },
      signal: AbortSignal.timeout(20000)
    });
    const html = await res.text();
    if (res.ok) writeFileSync(file, html);
    console.log(`${c.id.padEnd(32)} ${res.status} ${Math.round(html.length / 1024)} KB  receta en datos: ${/"@type"\s*:\s*(?:"Recipe"|\[[^\]]*"Recipe")/.test(html) ? 'sí' : 'no'}`);
  } catch (err) {
    console.log(`${c.id.padEnd(32)} error: ${err.name}`);
  }
}
