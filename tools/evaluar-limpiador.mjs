// Evaluación del limpiador de recetas (js/cleaner.js):
//   node tools/evaluar-limpiador.mjs            resumen y los primeros fallos de cada tipo
//   node tools/evaluar-limpiador.mjs --todo     todos los fallos
//
// No es una lista de pruebas que tengan que pasar (eso es probar-limpiador.mjs):
// mide cuánto acierta el limpiador, para saber si un cambio lo mejora.
// Tiene tres partes:
//
// 1. Referencia: líneas escritas y traducidas a mano, en tools/referencia-limpiador.json,
//    sin depender de ninguna web. Para cada idioma de llegada mide:
//    - cobertura: de las líneas que debería traducir, cuántas traduce;
//    - precisión: de las que traduce, cuántas bien. Un error aquí es lo peor:
//      la app enseña algo mal con toda seguridad;
//    - y que no traduzca las líneas que no debe (las marcadas con null).
//
// 2. Ida y vuelta: líneas generadas con todo el diccionario (cada ingrediente,
//    cada sinónimo, cada medida y cada preparación), traducidas al otro idioma
//    y de vuelta. No necesitan respuesta escrita a mano: lo que se va tiene que
//    volver igual. Encuentra palabras que el limpiador no entiende en contexto,
//    nombres que chocan y rasgos que se pierden por el camino.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Los módulos de la app cargan los diccionarios con fetch: aquí se leen del disco.
globalThis.fetch = async (url) => {
  const text = await readFile(fileURLToPath(String(url).split('?')[0]), 'utf8');
  return { ok: true, json: async () => JSON.parse(text) };
};

const js = new URL('../js/', import.meta.url);
const version = (await readFile(new URL('cleaner.js', js), 'utf8')).match(/\?v=(\d+)/)[1];
const load = (name) => import(new URL(`${name}?v=${version}`, js));
const [ingredients, utensils, measures] = await Promise.all([load('ingredients.js'), load('utensils.js'), load('measures.js')]);
await Promise.all([ingredients.ingredientsReady, utensils.utensilsReady, measures.measuresReady]);
// Una línea limpia, traducida si va a otro idioma y convertida (pipeline.js):
// métricas al traducir al español, como vengan en lo demás.
const { processLine } = await load('pipeline.js');
const cleanLine = (line, from, to) => processLine(line, from, to, from !== to && to === 'es' ? 'metric' : 'original');
const { findIngredients } = ingredients;

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const dict = await readJson('../data/ingredientes.json');
const meas = await readJson('../data/medidas.json');
const reference = await readJson('./referencia-limpiador.json');

const ALL = process.argv.includes('--todo');
const other = (lang) => (lang === 'en' ? 'es' : 'en');
const pct = (a, b) => (b ? `${Math.round((a / b) * 1000) / 10} %` : '—');

// Para comparar sin fijarse en mayúsculas, espacios ni en cómo se escribe ½.
const FRACTIONS = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' };
const same = (s) => String(s).normalize('NFC').toLowerCase()
  .replace(/[½¼¾⅓⅔]/g, (f) => ` ${FRACTIONS[f]}`)
  .replace(/\s+/g, ' ').replace(/\s*\.$/, '').trim();
// Las mismas palabras, en cualquier orden («200 g onion, chopped» = «200 g chopped onion»).
const bag = (s) => same(s).replace(/[,;:()]/g, ' ').split(' ')
  .filter((w) => w && !['of', 'de', 'del'].includes(w)).sort().join(' ');

// =====================================================================
// 1. Referencia
// =====================================================================

function evaluateReference() {
  const stats = {};
  const failures = { error: [], untranslated: [], notRefused: [] };
  for (const entry of reference.lineas) {
    for (const from of ['es', 'en']) {
      if (entry[from] == null || (entry.solo && entry.solo !== from)) continue;
      const to = other(from);
      if (!(to in entry)) continue;
      const expected = entry[to];
      const s = (stats[`${from}>${to}`] ??= { total: 0, translated: 0, right: 0, refuse: 0, refused: 0 });
      const r = cleanLine(entry[from], from, to);
      const line = { from, to, src: entry[from], got: r.text, expected, confidence: r.confidence };
      if (expected === null) {
        s.refuse += 1;
        if (r.confidence < 1) s.refused += 1;
        else failures.notRefused.push(line);
        continue;
      }
      s.total += 1;
      if (r.confidence < 1) { failures.untranslated.push(line); continue; }
      s.translated += 1;
      const options = Array.isArray(expected) ? expected : [expected];
      if (options.some((e) => bag(e) === bag(r.text))) s.right += 1;
      else failures.error.push(line);
    }
  }
  return { stats, failures };
}

// =====================================================================
// 2. Ida y vuelta
// =====================================================================

const byId = new Map(dict.ingredientes.map((i) => [i.id, i]));
const roundFailures = { notUnderstood: [], otherIngredient: [], changed: [], unstable: [] };
let roundTotal = 0;

// Una línea va al otro idioma y vuelve. `exact`: tiene que volver con las
// mismas palabras; si no, basta con que la vuelta se entienda y sea estable.
function roundTrip(line, from, id, { exact = true, what = '' } = {}) {
  roundTotal += 1;
  const to = other(from);
  const a = cleanLine(line, from, to);
  const failure = (kind, extra = {}) => roundFailures[kind].push({ line, from, what, a: a.text, ...extra });
  if (a.confidence < 1) return failure('notUnderstood', { confidence: a.confidence });
  if (id && a.ids[0] !== id) return failure('otherIngredient', { got: a.ids.join(', '), want: id });
  const b = cleanLine(a.text, to, from);
  if (b.confidence < 1) return failure('notUnderstood', { back: b.text, confidence: b.confidence, step: 'vuelta' });
  if (exact && bag(b.text) !== bag(line)) return failure('changed', { back: b.text });
  if (!exact) {
    const a2 = cleanLine(b.text, from, to);
    if (same(a2.text) !== same(a.text)) return failure('changed', { back: b.text, again: a2.text });
  }
  // El texto en español que da la app tiene que quedarse igual si se vuelve a limpiar.
  const es = to === 'es' ? a.text : line;
  if (to === 'es') {
    const again = cleanLine(es, 'es', 'es');
    if (same(again.text) !== same(es)) failure('unstable', { again: again.text });
  }
}

function evaluateRoundTrip() {
  // Cada ingrediente, con su nombre y en una cantidad que no se cuenta.
  for (const i of dict.ingredientes) {
    roundTrip(`200 g ${i.en}`, 'en', i.id, { what: 'nombre' });
    roundTrip(`200 g de ${i.es}`, 'es', i.id, { what: 'nombre' });
    // Contado: el plural lo pone el limpiador, así que solo se pide que se
    // entienda a la vuelta y que dé lo mismo la segunda vez.
    if (i.unidad === 'u') roundTrip(`2 ${i.en}`, 'en', i.id, { exact: false, what: 'contado' });
  }

  // Cada sinónimo tiene que llevar a su ingrediente (menos los que según el
  // país significan otra cosa: esos, a propósito, no se traducen).
  const ambiguous = new Set(Object.keys(dict.ambiguos ?? {}));
  for (const i of dict.ingredientes) {
    for (const alias of Object.keys(i.en_alt ?? {})) roundTrip(`200 g ${alias}`, 'en', i.id, { exact: false, what: 'sinónimo' });
    for (const alias of Object.keys(i.es_alt ?? {})) {
      if (!ambiguous.has(alias)) roundTrip(`200 g de ${alias}`, 'es', i.id, { exact: false, what: 'sinónimo' });
    }
  }

  // Cada medida (las que no se pasan a gramos o mililitros).
  // Se escriben como las escribe el limpiador («ml», «tbsp»), para que la vuelta
  // pueda dar lo mismo. «unidad» no se escribe nunca («1 piece carrot» → «1 carrot»).
  const skip = new Set(['segundo', 'minuto', 'hora', 'grado', 'cm', 'u']);
  for (const m of meas.medidas) {
    if (m.metrica || skip.has(m.id)) continue;
    const ing = m.tipo === 'peso' ? byId.get('arroz')
      : m.tipo === 'volumen' ? byId.get('agua')
      : dict.ingredientes.find((i) => i.unidad === m.id) ?? byId.get('tomate');
    const en = m.simbolo ? m.id : m.en_corto ?? m.en;
    const es = m.simbolo ? `${m.id} de` : `${m.es} de`;
    roundTrip(`1 ${en} ${ing.en}`, 'en', ing.id, { what: `medida ${m.id}` });
    roundTrip(`1 ${es} ${ing.es}`, 'es', ing.id, { what: `medida ${m.id}` });
  }

  // Cada preparación con ingredientes de los dos géneros. En inglés, los
  // estados y tamaños van delante («200 g dried tomato») y el resto detrás
  // con coma («200 g tomato, chopped»).
  // Se salta lo que no es un fallo: con «segun», la preparación cambia con la
  // categoría (rallado → desmenuzado en la carne), y la que solo se llega por
  // «segun» no se pide fuera de su categoría; y si la preparación con el
  // nombre forma otro ingrediente («red onion», «tomate verde»), es ese.
  const onlyFor = new Map();
  for (const p of meas.preparaciones) for (const [cat, to] of Object.entries(p.segun ?? {})) onlyFor.set(to, [...(onlyFor.get(to) ?? []), cat]);
  const isOther = (text, id) => findIngredients(text).some((f) => f.ids[0] !== id);
  const samples = ['tomate', 'cebolla', 'pollo', 'zanahoria'].map((id) => byId.get(id));
  // Las de «solo_frases» («light», «sea») no se usan sueltas: se prueban con
  // sus frases, que ya están en los sinónimos.
  for (const p of meas.preparaciones.filter((x) => !x.solo_frases)) {
    for (const ing of samples) {
      if (p.segun?.[ing.cat]) continue;
      if (onlyFor.has(p.id) && !onlyFor.get(p.id).includes(ing.cat)) continue;
      const before = p.tipo === 'estado' || p.tipo === 'tamano';
      const en = before ? `200 g ${p.en} ${ing.en}` : `200 g ${ing.en}, ${p.en}`;
      if (isOther(en, ing.id) || isOther(cleanLine(en, 'en', 'es').text, ing.id)) continue;
      roundTrip(en, 'en', ing.id, { what: `preparación ${p.id}` });
    }
  }
}

// =====================================================================
// Informe
// =====================================================================

const show = (list, format, limit = 12) => {
  for (const x of ALL ? list : list.slice(0, limit)) console.log(`    ${format(x)}`);
  if (!ALL && list.length > limit) console.log(`    … y ${list.length - limit} más (--todo para verlos)`);
};
const conf = (c) => Math.round(c * 100) / 100;

const ref = evaluateReference();
console.log('1. Referencia (tools/referencia-limpiador.json)\n');
for (const [dir, s] of Object.entries(ref.stats)) {
  console.log(`  ${dir}  cobertura ${pct(s.translated, s.total)} (${s.translated}/${s.total})`
    + `  ·  precisión ${pct(s.right, s.translated)} (${s.right}/${s.translated})`
    + (s.refuse ? `  ·  no traduce lo que no debe ${s.refused}/${s.refuse}` : ''));
}
const fmtRef = (x) => `${x.from}>${x.to}  «${x.src}» → «${x.got}»` + (x.expected === null ? '' : `  (esperado «${[x.expected].flat().join('» o «')}»)`);
if (ref.failures.error.length) { console.log('\n  Traducidas mal, con confianza 1 (lo más grave):'); show(ref.failures.error, fmtRef, 40); }
if (ref.failures.notRefused.length) { console.log('\n  Traducidas aunque no debían:'); show(ref.failures.notRefused, fmtRef, 40); }
if (ref.failures.untranslated.length) { console.log('\n  Sin traducir (confianza < 1):'); show(ref.failures.untranslated, (x) => `${fmtRef(x)}  [${conf(x.confidence)}]`, 40); }

evaluateRoundTrip();
const bad = new Set(Object.values(roundFailures).flat().map((f) => `${f.from}|${f.line}`));
console.log(`\n2. Ida y vuelta con el diccionario: ${roundTotal - bad.size} de ${roundTotal} líneas bien (${pct(roundTotal - bad.size, roundTotal)})`);
const groups = [
  ['notUnderstood', 'No las entiende entera (confianza < 1)', (f) => `${f.what}: «${f.line}» → «${f.step ? f.back : f.a}» [${conf(f.confidence)}]${f.step ? ' a la vuelta' : ''}`],
  ['otherIngredient', 'Lee otro ingrediente', (f) => `${f.what}: «${f.line}» → ${f.got || 'ninguno'} (es ${f.want})`],
  ['changed', 'No vuelve igual', (f) => `${f.what}: «${f.line}» → «${f.a}» → «${f.back}»${f.again ? ` → «${f.again}»` : ''}`],
  ['unstable', 'El español cambia al limpiarlo otra vez', (f) => `${f.what}: «${f.a}» → «${f.again}»`],
];
for (const [key, title, format] of groups) {
  const list = roundFailures[key];
  console.log(`\n  ${title}: ${list.length}`);
  show(list, format);
}

// 3. Los ingredientes de TheMealDB, la fuente de recetas en inglés que usa la
// app: cada nombre de su lista entera (tools/ingredientes-mealdb.json), solo,
// tiene que entenderse y traducirse al español.
const mealdb = JSON.parse(await readFile(new URL('ingredientes-mealdb.json', import.meta.url), 'utf8')).ingredientes;
const notMealdb = mealdb.filter((n) => { const r = cleanLine(n, 'en', 'es'); return !(r.kind === 'ingredient' && r.confidence === 1); });
console.log(`\n3. Ingredientes de TheMealDB: ${mealdb.length - notMealdb.length} de ${mealdb.length} entendidos (${pct(mealdb.length - notMealdb.length, mealdb.length)})`);
show(notMealdb, (n) => `«${n}» → «${cleanLine(n, 'en', 'es').text}»`);
