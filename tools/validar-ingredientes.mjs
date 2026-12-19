// Comprueba data/ingredientes.json y data/utensilios.json antes de publicarlos:
//   node tools/validar-ingredientes.mjs
//
// - cada ingrediente tiene id único, categoría y unidad válidas, y nombre en
//   español e inglés;
// - los países de las variantes regionales existen en la lista de países;
// - «de» apunta a un ingrediente que existe, sin ciclos;
// - ningún nombre (ni su plural) pertenece a dos ingredientes distintos en el
//   mismo idioma, salvo las palabras declaradas en «ambiguos»;
// - utensilios: id único, nombre en los dos idiomas, países válidos, ningún
//   nombre repetido, y ninguno que también sea un ingrediente.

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

for (const ing of data.ingredientes) {
  const where = `«${ing.id}»`;
  if (!/^[a-z0-9_]+$/.test(ing.id || '')) err(`${where}: id no válido`);
  if (byId.has(ing.id)) err(`${where}: id repetido`);
  byId.set(ing.id, ing);
  if (!cats.has(ing.cat)) err(`${where}: categoría desconocida «${ing.cat}»`);
  if (!units.has(ing.unidad)) err(`${where}: unidad desconocida «${ing.unidad}»`);
  if (ing.grupo && !['fresh', 'produce', 'dry'].includes(ing.grupo)) err(`${where}: grupo desconocido «${ing.grupo}»`);
  if (!ing.es || !ing.en) err(`${where}: falta el nombre en español o en inglés`);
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

const total = data.ingredientes.length;
const perCat = data.categorias.map((c) => `${c.emoji} ${c.es}: ${data.ingredientes.filter((i) => i.cat === c.id).length}`);
if (errors.length) {
  console.error(`✗ ${errors.length} problema(s):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ ${total} ingredientes y ${tools.utensilios.length} utensilios sin problemas\n  ${perCat.join('\n  ')}`);
