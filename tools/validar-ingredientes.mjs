// Comprueba data/ingredientes.json antes de publicarlo:
//   node tools/validar-ingredientes.mjs
//
// - cada ingrediente tiene id único, categoría y unidad válidas, y nombre en
//   español e inglés;
// - los países de las variantes regionales existen en la lista de países;
// - «de» apunta a un ingrediente que existe, sin ciclos;
// - ningún nombre (ni su plural) pertenece a dos ingredientes distintos en el
//   mismo idioma, salvo las palabras declaradas en «ambiguos».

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

const total = data.ingredientes.length;
const perCat = data.categorias.map((c) => `${c.emoji} ${c.es}: ${data.ingredientes.filter((i) => i.cat === c.id).length}`);
if (errors.length) {
  console.error(`✗ ${errors.length} problema(s):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ ${total} ingredientes sin problemas\n  ${perCat.join('\n  ')}`);
