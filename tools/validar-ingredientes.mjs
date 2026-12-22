// Comprueba data/ingredientes.json, data/utensilios.json y data/medidas.json
// antes de publicarlos:
//   node tools/validar-ingredientes.mjs
//
// - cada ingrediente tiene id único, categoría y unidad válidas, y nombre en
//   español e inglés;
// - los países de las variantes regionales existen en la lista de países;
// - «de» apunta a un ingrediente que existe, sin ciclos;
// - ningún nombre (ni su plural) pertenece a dos ingredientes distintos en el
//   mismo idioma, salvo las palabras declaradas en «ambiguos»;
// - utensilios: id único, nombre en los dos idiomas, países válidos, ningún
//   nombre repetido, y ninguno que también sea un ingrediente;
// - medidas: id único, tipo válido, equivalencia («base») en las de volumen,
//   peso y tiempo, ningún nombre repetido ni compartido con un ingrediente o
//   un utensilio, y toda «unidad» de los ingredientes existe como medida;
// - definiciones (data/definiciones.json): una por ingrediente, con texto en
//   español e inglés, y ninguna de un id que no existe.

import { readFileSync } from 'node:fs';

const file = new URL('../data/ingredientes.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
const errors = [];
const err = (msg) => errors.push(msg);

// Igual que normalizeText de js/utils.js, más el singular de cada palabra.
const normalize = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
// nueces → nuez, strawberries → strawberry, limones → limon, papas → papa.
function singular(w) {
  if (w.length > 4 && w.endsWith('ces')) return w.slice(0, -3) + 'z';
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
  return w;
}
const key = (s) => normalize(s).split(' ').map(singular).join(' ');

const countries = new Set(data.paises);
const units = new Set(data.unidades);
const cats = new Set(data.categorias.map((c) => c.id));
const ambiguous = new Set(Object.keys(data.ambiguos || {}).map(key));
const byId = new Map();
const ids = new Set(data.ingredientes.map((i) => i.id));
const measureIds = new Set(JSON.parse(readFileSync(new URL('../data/medidas.json', import.meta.url), 'utf8')).medidas.map((m) => m.id));

for (const ing of data.ingredientes) {
  const where = `«${ing.id}»`;
  if (!/^[a-z0-9_]+$/.test(ing.id || '')) err(`${where}: id no válido`);
  if (byId.has(ing.id)) err(`${where}: id repetido`);
  byId.set(ing.id, ing);
  if (!cats.has(ing.cat)) err(`${where}: categoría desconocida «${ing.cat}»`);
  if (!units.has(ing.unidad)) err(`${where}: unidad desconocida «${ing.unidad}»`);
  if (ing.grupo && !['fresh', 'produce', 'dry'].includes(ing.grupo)) err(`${where}: grupo desconocido «${ing.grupo}»`);
  if (!ing.es || !ing.en) err(`${where}: falta el nombre en español o en inglés`);
  if (ing.genero !== undefined && !['f', 'm'].includes(ing.genero)) err(`${where}: «genero» tiene que ser 'f' o 'm'`);
  if (ing.compuesto !== undefined && ing.compuesto !== true) err(`${where}: «compuesto» solo puede ser true`);
  if (ing.raiz !== undefined && !(typeof ing.raiz?.es === 'string' && typeof ing.raiz?.en === 'string')) err(`${where}: «raiz» necesita «es» y «en»`);
  // Conservación, sustitutos y equivalencias (vista del ingrediente).
  const bilingual = (x) => x && typeof x.es === 'string' && x.es && typeof x.en === 'string' && x.en;
  const DURA = /^(\d+(-\d+)?[dsma]|nunca)$/;
  const LUGARES = ['nevera', 'despensa', 'encimera', 'fresco', 'congelador'];
  const checkKeep = (k, label) => {
    if (!LUGARES.includes(k?.lugar)) err(`${where}: ${label} «lugar» tiene que ser ${LUGARES.join(', ')}`);
    if (!DURA.test(k?.dura || '')) err(`${where}: ${label} «dura» como «1-2d», «3s», «6m», «2a» o «nunca»`);
  };
  if (ing.conservar !== undefined) {
    const k = ing.conservar;
    checkKeep(k, '«conservar»:');
    if (k.congelar !== undefined && k.congelar !== false && !DURA.test(k.congelar)) err(`${where}: «congelar» es una duración o false`);
    if (k.abierto !== undefined) checkKeep(k.abierto, '«conservar.abierto»:');
    if (k.nota !== undefined && !bilingual(k.nota)) err(`${where}: la nota de «conservar» necesita «es» y «en»`);
    if (k.cuando !== undefined && !bilingual(k.cuando)) err(`${where}: «cuando» de «conservar» necesita «es» y «en»`);
  }
  for (const s of ing.sustitutos || []) {
    if (!bilingual(s)) err(`${where}: cada sustituto necesita «es» y «en»`);
    if (s.id !== undefined && !ids.has(s.id)) err(`${where}: el sustituto «${s.id}» no es un ingrediente`);
    if (s.id === ing.id) err(`${where}: no puede sustituirse a sí mismo`);
  }
  for (const e of ing.equivalencias || []) {
    if (!measureIds.has(e.medida)) err(`${where}: la equivalencia usa la medida «${e.medida}», que no existe`);
    if (!(e.g > 0) && !(e.ml > 0)) err(`${where}: cada equivalencia necesita «g» o «ml»`);
    if (e.nota !== undefined && !bilingual(e.nota)) err(`${where}: la nota de la equivalencia necesita «es» y «en»`);
  }
  for (const lang of ['es', 'en']) {
    const pl = ing[`${lang}_plural`];
    if (pl !== undefined && (typeof pl !== 'string' || !pl.trim() || pl.split(' ').length !== ing[lang].split(' ').length)) err(`${where}: «${lang}_plural» tiene que ser el nombre en plural, con las mismas palabras`);
  }
  for (const lang of ['es', 'en']) {
    for (const [name, list] of Object.entries(ing[`${lang}_alt`] || {})) {
      if (!Array.isArray(list)) err(`${where}: «${name}» debe llevar una lista de países`);
      else list.filter((c) => !countries.has(c)).forEach((c) => err(`${where}: país desconocido «${c}» en «${name}»`));
    }
  }
}

for (const ing of data.ingredientes) {
  if (!ing.de) continue;
  if (!byId.has(ing.de)) err(`«${ing.id}»: «de» apunta a «${ing.de}», que no existe`);
  const seen = new Set([ing.id]);
  for (let p = byId.get(ing.de); p; p = byId.get(p.de)) {
    if (seen.has(p.id)) { err(`«${ing.id}»: ciclo en «de»`); break; }
    seen.add(p.id);
  }
}

for (const lang of ['es', 'en']) {
  const owner = new Map();
  for (const ing of data.ingredientes) {
    const names = [ing[lang], ...Object.keys(ing[`${lang}_alt`] || {})];
    for (const name of names) {
      const k = key(name);
      const prev = owner.get(k);
      if (prev && prev !== ing.id && !ambiguous.has(k)) err(`${lang}: «${name}» está en «${prev}» y en «${ing.id}»`);
      if (!prev) owner.set(k, ing.id);
    }
  }
}

// ----- Utensilios -----
const tools = JSON.parse(readFileSync(new URL('../data/utensilios.json', import.meta.url), 'utf8'));
const toolCountries = new Set(tools.paises);
const toolIds = new Set();
const toolOwner = new Map();
const ingNames = new Set();
for (const ing of data.ingredientes) {
  for (const lang of ['es', 'en']) [ing[lang], ...Object.keys(ing[`${lang}_alt`] || {})].forEach((n) => ingNames.add(key(n)));
}
for (const u of tools.utensilios) {
  const where = `utensilio «${u.id}»`;
  if (!/^[a-z0-9_]+$/.test(u.id || '')) err(`${where}: id no válido`);
  if (toolIds.has(u.id)) err(`${where}: id repetido`);
  toolIds.add(u.id);
  if (!u.es || !u.en) err(`${where}: falta el nombre en español o en inglés`);
  if (typeof u.comun !== 'boolean') err(`${where}: falta «comun» (true o false)`);
  for (const lang of ['es', 'en']) {
    for (const [name, list] of Object.entries(u[`${lang}_alt`] || {})) {
      if (!Array.isArray(list)) err(`${where}: «${name}» debe llevar una lista de países`);
      else list.filter((c) => !toolCountries.has(c)).forEach((c) => err(`${where}: país desconocido «${c}» en «${name}»`));
    }
    for (const name of [u[lang], ...Object.keys(u[`${lang}_alt`] || {})]) {
      const k = key(name);
      const prev = toolOwner.get(k);
      if (prev && prev !== u.id) err(`${lang}: «${name}» está en los utensilios «${prev}» y «${u.id}»`);
      if (!prev) toolOwner.set(k, u.id);
      if (ingNames.has(k)) err(`«${name}» es a la vez utensilio («${u.id}») e ingrediente`);
    }
  }
}

// ----- Medidas -----
const meas = JSON.parse(readFileSync(new URL('../data/medidas.json', import.meta.url), 'utf8'));
const measCountries = new Set(meas.paises);
const measTypes = new Set(meas.tipos);
// Secciones de receta («masa», «relleno»): con los dos idiomas y su género,
// para escribir «Para la masa» / «For the dough».
{
  const seen = new Set();
  for (const s of meas.secciones || []) {
    const where = `sección «${s.id}»`;
    if (!s.id || !s.es || !s.en) err(`${where}: le falta id, es o en`);
    if (!['f', 'm'].includes(s.genero)) err(`${where}: «genero» tiene que ser 'f' o 'm'`);
    // (El mismo nombre en los dos idiomas, como «base», vale.)
    for (const k of new Set([s.es, s.en, ...Object.keys(s.es_alt || {}), ...Object.keys(s.en_alt || {})].map(normalize))) {
      const n = k;
      if (seen.has(k)) err(`${where}: «${n}» ya está en otra sección`);
      seen.add(k);
    }
  }
}
const measIds = new Set();
const measOwner = new Map();
for (const m of meas.medidas) {
  const where = `medida «${m.id}»`;
  if (!/^[a-z0-9_]+$/.test(m.id || '')) err(`${where}: id no válido`);
  if (measIds.has(m.id)) err(`${where}: id repetido`);
  measIds.add(m.id);
  if (!measTypes.has(m.tipo)) err(`${where}: tipo desconocido «${m.tipo}»`);
  if (['volumen', 'peso', 'tiempo'].includes(m.tipo) && !(m.base > 0)) err(`${where}: falta «base» (su valor en ml, g o segundos)`);
  if (!m.es || !m.en) err(`${where}: falta el nombre en español o en inglés`);
  for (const lang of ['es', 'en']) {
    for (const [name, list] of Object.entries(m[`${lang}_alt`] || {})) {
      if (!Array.isArray(list)) err(`${where}: «${name}» debe llevar una lista de países`);
      else list.filter((c) => !measCountries.has(c)).forEach((c) => err(`${where}: país desconocido «${c}» en «${name}»`));
    }
  }
  // Una abreviatura puede ser igual en los dos idiomas («kg»): se compara
  // con todas las medidas, sin separar por idioma.
  const names = new Set(['es', 'en'].flatMap((lang) => [m[lang], ...Object.keys(m[`${lang}_alt`] || {})]).map(normalize));
  for (const k of names) {
    const prev = measOwner.get(k);
    if (prev && prev !== m.id) err(`«${k}» está en las medidas «${prev}» y «${m.id}»`);
    if (!prev) measOwner.set(k, m.id);
    if (ingNames.has(key(k))) err(`«${k}» es a la vez medida («${m.id}») e ingrediente`);
    if (toolOwner.has(key(k))) err(`«${k}» es a la vez medida («${m.id}») y utensilio`);
  }
}
const prepIds = new Set();
for (const p of meas.preparaciones || []) {
  const where = `preparación «${p.id}»`;
  if (!/^[a-z0-9_]+$/.test(p.id || '')) err(`${where}: id no válido`);
  if (prepIds.has(p.id)) err(`${where}: id repetido`);
  prepIds.add(p.id);
  if (!p.es || !p.en) err(`${where}: falta el nombre en español o en inglés`);
  if (p.varia && !/(o|és|án)$/.test(p.es.split(' ').pop())) err(`${where}: «varia» necesita que la última palabra acabe en «o», «és» o «án» (picado, inglés, alemán)`);
  if (p.tipo !== undefined && !['tamano', 'estado', 'uso', 'nota'].includes(p.tipo)) err(`${where}: tipo desconocido «${p.tipo}»`);
}
// ----- Sinónimos con un rasgo -----
// Un sinónimo significa exactamente lo mismo que el nombre. Si empieza o
// acaba con una preparación («dry white wine», «pimiento rojo»):
// - si sin ella queda el nombre, sobra: el limpiador ya entiende «dry» +
//   «white wine», y con el sinónimo el rasgo se perdía al traducir;
// - si no, hay que declararlo en «frases» de ingredientes.json: con
//   «rasgo» si el rasgo se conserva al traducir («red pepper» → pimiento
//   rojo), sin él si es una frase hecha («manjar blanco», «hot dog»).
// No cuenta si el nombre ya lleva la palabra («pargo rojo» → red snapper;
// también dentro de otra: «redcurrant»).
const frases = data.frases || {};
const prepForms = new Map();
for (const p of meas.preparaciones || []) {
  if (p.tipo === 'uso' || p.tipo === 'nota') continue;
  const words = p.es.split(' ');
  const last = words.pop();
  const lead = words.length ? `${words.join(' ')} ` : '';
  const esForms = p.varia ? ['o', 'a', 'os', 'as'].map((e) => `${lead}${last.slice(0, -1)}${e}`) : p.numero ? [p.es, `${p.es}s`] : [p.es];
  for (const n of [...esForms, ...Object.keys(p.es_alt || {}), p.en, ...Object.keys(p.en_alt || {})]) {
    const k = normalize(n);
    if (k && !prepForms.has(k)) prepForms.set(k, p.id);
  }
}
// Las medidas que se cuentan («garlic clove» es ajo + diente) y las formas
// («basil leaves» es albahaca + hojas): mismo caso.
for (const m of meas.medidas) {
  if (m.tipo !== 'unidad') continue;
  for (const n of [m.es, ...Object.keys(m.es_alt || {}), m.en, ...Object.keys(m.en_alt || {})]) {
    const k = normalize(n);
    if (k && k.length > 2 && !prepForms.has(k)) prepForms.set(k, `medida:${m.id}`);
    if (k && k.length > 2 && !prepForms.has(`${k}s`)) prepForms.set(`${k}s`, `medida:${m.id}`);
  }
  // «diente de ajo»: la medida delante con «de».
  for (const n of [m.es, ...Object.keys(m.es_alt || {})]) {
    const k = `${normalize(n)} de`;
    if (!prepForms.has(k)) prepForms.set(k, `medida:${m.id}`);
  }
}
for (const fm of meas.formas || []) {
  for (const n of [fm.es, ...Object.keys(fm.es_alt || {}), fm.en, ...Object.keys(fm.en_alt || {})]) {
    const k = normalize(n);
    if (k && !prepForms.has(k)) prepForms.set(k, `forma:${fm.id}`);
  }
}
const prepMax = Math.max(...[...prepForms.keys()].map((k) => k.split(' ').length));
const aliasSeen = new Set();
for (const ing of data.ingredientes) {
  // ¿Es el nombre, en singular o plural? (olives, aceitunas, ajíes…)
  const forms = (w) => [w, w.replace(/s$/, ''), w.replace(/es$/, ''), singular(w)];
  const canonForms = new Set([ing.es, ing.en].flatMap((n) => {
    let keys = [''];
    for (const w of normalize(n).split(' ')) keys = keys.flatMap((k) => forms(w).map((v) => (k ? `${k} ${v}` : v)));
    return keys;
  }));
  const isCanon = (ws) => {
    let keys = [''];
    for (const w of ws) keys = keys.flatMap((k) => forms(w).map((v) => (k ? `${k} ${v}` : v)));
    return keys.some((k) => canonForms.has(k));
  };
  const nameWords = [...new Set([ing.es, ing.en].map(normalize).join(' ').split(' '))];
  // También con otro género o número («negra» y «negro») o dentro de otra palabra.
  const stem = (w) => (w.length > 4 ? w.replace(/(os|as|es|o|a|s)$/, '') : w);
  const inName = (x) => nameWords.some((n) => n === x || stem(n) === stem(x) || (Math.min(n.length, x.length) >= 3 && (n.startsWith(x) || x.startsWith(n))));
  const prepById = new Map((meas.preparaciones || []).map((p) => [p.id, p]));
  // La preparación, en cualquiera de sus dos idiomas, ya está en el nombre.
  const formById = new Map([...(meas.formas || []).map((f) => [`forma:${f.id}`, f]), ...meas.medidas.map((m) => [`medida:${m.id}`, m])]);
  const prepInName = (id) => [(prepById.get(id) || formById.get(id)).es, (prepById.get(id) || formById.get(id)).en].some((n) => normalize(n).split(' ').some(inName));
  for (const lang of ['es', 'en']) {
    for (const alias of Object.keys(ing[`${lang}_alt`] || {})) {
      aliasSeen.add(normalize(alias));
      const words = normalize(alias).split(' ');
      for (let n = Math.min(prepMax, words.length - 1); n >= 1; n--) {
        const edges = [[words.slice(0, n), words.slice(n)], [words.slice(-n), words.slice(0, -n)]];
        const hit = edges.find(([trait]) => prepForms.has(trait.join(' ')) && !trait.some(inName) && !prepInName(prepForms.get(trait.join(' '))));
        if (!hit) continue;
        const [trait, rest] = hit;
        const prep = prepForms.get(trait.join(' '));
        if (frases[normalize(alias)]) break;
        // Las de «solo_frases» no se entienden sueltas: no sobra, hay que declararla.
        if (isCanon(rest) && !prepById.get(prep)?.solo_frases) err(`«${ing.id}»: «${alias}» sobra, es «${rest.join(' ')}» + «${prep}» (el limpiador ya lo entiende; con el sinónimo el rasgo se pierde)`);
        else err(`«${ing.id}»: «${alias}» lleva el rasgo «${prep}»: declárala en «frases» (con «rasgo» si se conserva, sin él si es una frase hecha)`);
        break;
      }
    }
  }
}
for (const [frase, f] of Object.entries(frases)) {
  if (frase !== normalize(frase)) err(`frases: «${frase}» tiene que ir en minúsculas, sin tildes ni signos`);
  if (!aliasSeen.has(frase)) err(`frases: «${frase}» no es sinónimo de ningún ingrediente`);
  if (!f || typeof f.porque !== 'string') err(`frases: «${frase}» necesita «porque» (por qué no es un sinónimo normal)`);
  const traitOk = (r) => prepIds.has(r) || (meas.formas || []).some((fm) => `forma:${fm.id}` === r) || meas.medidas.some((m) => `medida:${m.id}` === r);
  if (f?.rasgo !== undefined && !traitOk(f.rasgo)) err(`frases: el rasgo «${f.rasgo}» de «${frase}» no es una preparación, forma ni medida`);
}

for (const m of meas.medidas) {
  const where = `medida «${m.id}»`;
  if (m.metrica !== undefined && !measIds.has(m.metrica)) err(`${where}: «metrica» apunta a una medida que no existe`);
  if (m.en_corto !== undefined && typeof m.en_corto !== 'string') err(`${where}: «en_corto» tiene que ser texto`);
  for (const k of ['pieza', 'simbolo']) if (m[k] !== undefined && typeof m[k] !== 'boolean') err(`${where}: «${k}» tiene que ser true o false`);
}
data.unidades.filter((u) => !measIds.has(u)).forEach((u) => err(`la unidad «${u}» de los ingredientes no existe en medidas.json`));

// Preparaciones según la categoría («segun»): categorías y preparaciones que existan.
for (const p of meas.preparaciones || []) {
  for (const [cat, other] of Object.entries(p.segun || {})) {
    if (!cats.has(cat)) err(`preparación «${p.id}»: «segun» usa la categoría «${cat}», que no existe`);
    if (!prepIds.has(other)) err(`preparación «${p.id}»: «segun» apunta a «${other}», que no es una preparación, forma ni medida`);
  }
}
// Palabras inglesas: en minúsculas, sin tildes y sin repetir.
for (const list of ['nombres_propios', 'incontables']) {
  const words = data.palabras_en?.[list] || [];
  words.filter((w) => w !== normalize(w) || w.includes(' ')).forEach((w) => err(`palabras_en.${list}: «${w}» tiene que ser una palabra en minúsculas, sin tildes`));
  words.filter((w, i) => words.indexOf(w) !== i).forEach((w) => err(`palabras_en.${list}: «${w}» está repetida`));
}

// Definiciones: todas las de los ingredientes, en los dos idiomas, y ninguna de más.
const defs = JSON.parse(readFileSync(new URL('../data/definiciones.json', import.meta.url), 'utf8')).definiciones || {};
for (const id of ids) {
  const d = defs[id];
  if (!d) err(`ingrediente «${id}»: no tiene definición en definiciones.json`);
  else for (const lang of ['es', 'en']) if (typeof d[lang] !== "string" || !d[lang].trim()) err(`ingrediente «${id}»: a su definición le falta el texto en «${lang}»`);
}
Object.keys(defs).filter((id) => !ids.has(id)).forEach((id) => err(`definiciones.json: «${id}» no es un ingrediente`));

const total = data.ingredientes.length;
const perCat = data.categorias.map((c) => `${c.emoji} ${c.es}: ${data.ingredientes.filter((i) => i.cat === c.id).length}`);
if (errors.length) {
  console.error(`✗ ${errors.length} problema(s):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ ${total} ingredientes, ${tools.utensilios.length} utensilios y ${meas.medidas.length} medidas (y ${(meas.preparaciones || []).length} preparaciones) sin problemas, todos los ingredientes con su definición\n  ${perCat.join('\n  ')}`);
