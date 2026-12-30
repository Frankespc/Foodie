// Banco de pruebas del extractor de recetas con páginas reales:
//   node tools/extractor/descargar.mjs     (una vez: baja las páginas)
//   node tools/probar-extractor.mjs        (prueba todas)
//   node tools/probar-extractor.mjs hola-tortilla pdf   (filtra por caso o formato)
//   node tools/probar-extractor.mjs --detalle           (enseña lo que salió)
//   node tools/probar-extractor.mjs okdiario-arepas texto --crudo  (el texto que lee)
//
// Cada receta de tools/extractor/casos.json se lee de cuatro formas, como le
// llegaría a la app: «enlace» (la página), «sin datos» (la página sin JSON-LD
// ni datos internos: el lector de títulos), «texto» (el texto visible de la
// página, como si se copiara a un .txt) y «pdf» (la página guardada como PDF).
// Se compara con lo esperado: las claves de ingredientes y pasos, el nombre y
// la basura que no debe colarse. Necesita Edge o Chrome (NAVEGADOR=ruta).
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const pages = join(root, 'tools/extractor/paginas');
const args = process.argv.slice(2);
const detalle = args.includes('--detalle');
const crudo = args.includes('--crudo');
const filtros = args.filter((a) => !a.startsWith('--'));
const FORMATOS = ['enlace', 'sin datos', 'texto', 'pdf'];
const formatos = filtros.filter((f) => FORMATOS.includes(f));
const casos = JSON.parse(readFileSync(join(root, 'tools/extractor/casos.json'), 'utf8'))
  .filter((c) => existsSync(join(pages, `${c.id}.html`)))
  .filter((c) => !filtros.some((f) => !FORMATOS.includes(f)) || filtros.includes(c.id));
if (!casos.length) {
  console.error('No hay páginas: ejecuta antes  node tools/extractor/descargar.mjs');
  process.exit(1);
}

const navegador = process.env.NAVEGADOR || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
].find((p) => existsSync(p));
if (!navegador) {
  console.error('No encuentro Edge ni Chrome: indica la ruta con NAVEGADOR=…');
  process.exit(1);
}
const perfil = join(tmpdir(), `foodie-banco-${process.pid}`);

// PDF de cada página (como «Guardar como PDF»), sin imágenes para que pese poco.
for (const c of casos) {
  const pdf = join(pages, `${c.id}.pdf`);
  const html = join(pages, `${c.id}.html`);
  if (existsSync(pdf) && statSync(pdf).mtimeMs >= statSync(html).mtimeMs) continue;
  spawnSync(navegador, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--blink-settings=imagesEnabled=false', '--timeout=20000',
    `--user-data-dir=${perfil}-pdf`, `--print-to-pdf=${pdf}`, `file:///${html.replace(/\\/g, '/')}`], { timeout: 60000 });
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.pdf': 'application/pdf', '.css': 'text/css' };
const server = createServer((req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!path.startsWith(root) || !existsSync(path) || statSync(path).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' });
  res.end(readFileSync(path));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const debugPort = 9400 + (process.pid % 500);
const browser = spawn(navegador, ['--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${perfil}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  target = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0;
const pend = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluar = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'error');
  return r.result?.result?.value;
};

const version = readFileSync(join(root, 'js/api.js'), 'utf8').match(/\?v=(\d+)/)[1];
await send('Page.navigate', { url: `http://127.0.0.1:${port}/tools/extractor/banco.html?v=${version}` });
for (let i = 0; i < 100 && !(await evaluar('window.bancoListo === true').catch(() => false)); i++) await sleep(200);

const pct = (x) => (x === undefined ? '  —' : `${Math.round(x * 100)}`.padStart(3));
const totales = Object.fromEntries(FORMATOS.map((f) => [f, { ok: 0, n: 0 }]));
console.log(`${'caso'.padEnd(31)} ${'formato'.padEnd(9)} ok  ingr% prec% pasos%  notas`);
try {
  if (crudo) {
    for (const c of casos) for (const fmt of (formatos.length ? formatos : ['texto'])) {
      console.log(`===== ${c.id} · ${fmt}`);
      console.log(await evaluar(`textoCrudo(${JSON.stringify(c)}, ${JSON.stringify(fmt)})`));
    }
    casos.length = 0;
  }
  for (const c of casos) {
    const res = await evaluar(`probarCaso(${JSON.stringify(c)}, ${JSON.stringify(formatos.length ? formatos : null)})`);
    for (const [fmt, r] of Object.entries(res)) {
      if (r.omitido) {
        console.log(`${c.id.padEnd(31)} ${fmt.padEnd(9)} —   omitido: ${r.omitido}`);
        continue;
      }
      totales[fmt].n++;
      if (r.ok) totales[fmt].ok++;
      const notas = [r.motivo, r.nombre === false && 'nombre', r.basura?.length && `basura: ${r.basura.join(', ')}`].filter(Boolean).join('; ');
      console.log(`${c.id.padEnd(31)} ${fmt.padEnd(9)} ${r.ok ? '✓ ' : '✗ '}  ${pct(r.recall)}   ${pct(r.precision)}   ${pct(r.cobertura)}   ${notas}`);
      if (detalle && r.salida) {
        console.log(`    nombre: ${r.salida.nombre}`);
        r.salida.ingredientes.forEach((l) => console.log(`    · ${l}`));
        r.salida.pasos.forEach((l, i) => console.log(`    ${i + 1}. ${l.slice(0, 140)}`));
      }
    }
  }
} finally {
  ws.close();
  browser.kill();
  server.close();
}
console.log('\nResumen (recetas que salen bien a la primera):');
for (const [fmt, t] of Object.entries(totales)) if (t.n) console.log(`  ${fmt.padEnd(9)} ${t.ok}/${t.n}  (${Math.round((100 * t.ok) / t.n)} %)`);
console.log('ok = ingredientes ≥ 90 %, precisión ≥ 85 %, pasos ≥ 80 %, nombre correcto y sin basura.');
console.log('(Omitidas: la receta no está en ese archivo; no cuentan.)');
