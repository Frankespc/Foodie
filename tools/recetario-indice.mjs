// Recetario de Foodie: comprueba las recetas y genera el índice.
//
//   node tools/recetario-indice.mjs
//
// Cada receta es un archivo en data/recetario/recetas/<id>.json. La app
// descarga solo data/recetario/indice.json (nombres, ingredientes y datos
// para las categorías y la búsqueda) y baja cada receta completa al abrirla.
// Para añadir una receta: crea su archivo y vuelve a ejecutar este script.

import { readdirSync, readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'data', 'recetario', 'recetas');
const OUT = join(ROOT, 'data', 'recetario', 'indice.json');
const CATEGORIAS = ['Plato fuerte', 'Sopa', 'Antojito', 'Entrada', 'Ensalada', 'Guarnición', 'Pan', 'Postre', 'Bebida'];
const MOMENTOS = ['desayuno', 'comida', 'snack', 'cena'];

const problems = [];
const entries = [];
for (const file of readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
  let r;
  try { r = JSON.parse(readFileSync(join(DIR, file), 'utf8')); } catch (e) { problems.push(`${file}: JSON inválido (${e.message})`); continue; }
  const p = (msg) => problems.push(`${file}: ${msg}`);
  if (r.id + '.json' !== file) p(`el id «${r.id}» no coincide con el nombre del archivo`);
  if (!/^[a-z0-9-]+$/.test(r.id || '')) p('id con caracteres no válidos (solo a-z, 0-9 y -)');
  if (!r.cocina) p('falta cocina');
  if (!CATEGORIAS.includes(r.categoria)) p(`categoria debe ser una de: ${CATEGORIAS.join(', ')}`);
  if (!Array.isArray(r.momento) || r.momento.some((m) => !MOMENTOS.includes(m))) p(`momento debe ser una lista de: ${MOMENTOS.join(', ')}`);
  if (!(r.porciones > 0)) p('faltan porciones');
  for (const k of ['prep', 'coccion', 'reposo']) if (r[k] !== undefined && !(r[k] >= 0)) p(`${k} debe ser minutos`);
  for (const lang of ['es', 'en']) {
    const L = r[lang];
    if (!L) { p(`falta el idioma ${lang}`); continue; }
    for (const k of ['nombre', 'intro']) if (!L[k]) p(`${lang}: falta ${k}`);
    for (const k of ['ingredientes', 'pasos']) if (!Array.isArray(L[k]) || !L[k].length) p(`${lang}: faltan ${k}`);
  }
  if (r.es && r.en) {
    if (r.es.ingredientes?.length !== r.en.ingredientes?.length) p('español e inglés no tienen el mismo número de ingredientes');
    if (r.es.pasos?.length !== r.en.pasos?.length) p('español e inglés no tienen el mismo número de pasos');
  }
  entries.push({
    id: r.id, cocina: r.cocina, categoria: r.categoria, momento: r.momento,
    porciones: r.porciones, prep: r.prep, coccion: r.coccion, reposo: r.reposo, imagen: r.imagen, foto: r.foto,
    es: { nombre: r.es?.nombre, ingredientes: r.es?.ingredientes },
    en: { nombre: r.en?.nombre, ingredientes: r.en?.ingredientes },
  });
}

if (problems.length) {
  console.error(`✗ ${problems.length} problema(s):\n  ` + problems.join('\n  '));
  process.exit(1);
}
const body = entries.map((e) => '    ' + JSON.stringify(e)).join(',\n');
writeFileSync(OUT, `{\n  "version": 1,\n  "notas": "Generado por tools/recetario-indice.mjs a partir de data/recetario/recetas/. No editar a mano.",\n  "recetas": [\n${body}\n  ]\n}\n`);
console.log(`✓ ${entries.length} recetas; índice de ${(readFileSync(OUT).length / 1024).toFixed(0)} KB`);

// Listado legible (data/recetario/LISTADO.md): todas las recetas por cocina
// y tipo, para consultar antes de añadir una nueva y no repetir platos.
const COCINAS = { americana: 'Estadounidense', argentina: 'Argentina', asiatica: 'Asiática', caribena: 'Caribeña', centroamericana: 'Centroamericana', china: 'China', colombiana: 'Colombiana', coreana: 'Coreana', cubana: 'Cubana', espanola: 'Española', griega: 'Griega', india: 'India', italiana: 'Italiana', japonesa: 'Japonesa', libanesa: 'Libanesa', mediterranea: 'Mediterránea', mexicana: 'Mexicana', peruana: 'Peruana', salvadorena: 'Salvadoreña', tailandesa: 'Tailandesa', tunecina: 'Tunecina', vietnamita: 'Vietnamita' };
const MOM = { desayuno: 'desayuno', comida: 'almuerzo', snack: 'snack', cena: 'cena' };
const porCocina = {};
for (const e of entries) (porCocina[e.cocina] ||= []).push(e);
let md = `# Listado del recetario\n\nGenerado por \`tools/recetario-indice.mjs\`. No editar a mano. Consúltalo antes de añadir una receta para no repetir platos.\n\n**${entries.length} recetas** · ${entries.filter((e) => !e.imagen).length} sin foto\n\n`;
md += Object.keys(porCocina).sort((a, b) => porCocina[b].length - porCocina[a].length).map((c) => `- ${COCINAS[c] || c}: ${porCocina[c].length}`).join('\n') + '\n';
for (const c of Object.keys(porCocina).sort((a, b) => (COCINAS[a] || a).localeCompare(COCINAS[b] || b, 'es'))) {
  md += `\n## ${COCINAS[c] || c} (${porCocina[c].length})\n`;
  for (const cat of CATEGORIAS) {
    const list = porCocina[c].filter((e) => e.categoria === cat).sort((a, b) => a.es.nombre.localeCompare(b.es.nombre, 'es'));
    if (!list.length) continue;
    md += `\n### ${cat} (${list.length})\n\n`;
    md += list.map((e) => `- ${e.es.nombre} · \`${e.id}\` · ${e.momento.map((m) => MOM[m]).join(', ') || '—'}${e.imagen ? '' : ' · sin foto'}`).join('\n') + '\n';
  }
}
writeFileSync(join(ROOT, 'data', 'recetario', 'LISTADO.md'), md);

// Páginas para compartir (js/share.js): r/<id>.html lleva la vista previa de
// la receta (nombre y descripción para WhatsApp o Mensajes) y abre la receta
// en la app. Se rehacen todas y se borran las de recetas que ya no existen.
const SITE = 'https://frankespc.github.io/Foodie/';
const PAGES = join(ROOT, 'r');
mkdirSync(PAGES, { recursive: true });
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const short = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s);
const keep = new Set();
for (const file of readdirSync(DIR).filter((f) => f.endsWith('.json'))) {
  const r = JSON.parse(readFileSync(join(DIR, file), 'utf8'));
  const app = `../?receta=${r.id}`;
  const desc = short(r.es.intro, 160);
  writeFileSync(join(PAGES, `${r.id}.html`), `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<!-- Generado por tools/recetario-indice.mjs. No editar a mano. -->
<title>${esc(r.es.nombre)} · Foodie</title>
<meta name="description" content="${esc(desc)}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Foodie" />
<meta property="og:title" content="${esc(r.es.nombre)}" />
<meta property="og:description" content="${esc(desc)}" />
<meta property="og:image" content="${SITE}${r.imagen || 'icons/icon-512.png'}" />
<meta property="og:url" content="${SITE}r/${r.id}.html" />
<meta name="twitter:card" content="${r.imagen ? 'summary_large_image' : 'summary'}" />
<meta http-equiv="refresh" content="0; url=${app}" />
<script>location.replace(${JSON.stringify(app)});</script>
</head>
<body><a href="${app}">${esc(r.es.nombre)} · Foodie</a></body>
</html>
`);
  keep.add(`${r.id}.html`);
}
for (const f of readdirSync(PAGES)) if (f.endsWith('.html') && !keep.has(f)) unlinkSync(join(PAGES, f));
console.log(`✓ ${keep.size} páginas para compartir en r/`);
