// Pruebas del organizador de recetas (js/organizer.js):
//   node tools/probar-organizador.mjs
//
// Cada caso es una lista de ingredientes como llega de una web, y lo que el
// organizador tiene que dejar: las líneas (títulos, ingredientes y utensilios,
// en su orden) y los pasos que se colaron entre los ingredientes. Al arreglar
// un caso, añade aquí la receta que lo motivó.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

globalThis.fetch = async (url) => {
  const text = await readFile(fileURLToPath(String(url).split('?')[0]), 'utf8');
  return { ok: true, json: async () => JSON.parse(text) };
};

const js = new URL('../js/', import.meta.url);
const version = (await readFile(new URL('cleaner.js', js), 'utf8')).match(/\?v=(\d+)/)[1];
const load = (name) => import(new URL(`${name}?v=${version}`, js));
const [ingredients, utensils, measures] = await Promise.all([load('ingredients.js'), load('utensils.js'), load('measures.js')]);
await Promise.all([ingredients.ingredientsReady, utensils.utensilsReady, measures.measuresReady]);
const { organizeLines, organizeRecipe, isStepLine, isSectionLine } = await load('organizer.js');
const { prepareRecipe: cleanRecipe } = await load('pipeline.js');

const CASES = [
  {
    name: 'título de la lista, viñetas y secciones',
    in: ['Ingredientes:', '• 2 tazas de harina', '• 1 huevo', 'Para el relleno:', '▢ 200 g de queso', '▢ Sal al gusto'],
    lines: ['2 tazas de harina', '1 huevo', 'Para el relleno:', '200 g de queso', 'Sal al gusto'],
    steps: [],
  },
  {
    name: 'secciones en mayúsculas y entre rayas (inglés)',
    in: ['FOR THE DOUGH', '2 cups flour', '1 tsp salt', '— Filling —', '1 cup ricotta'],
    lines: ['FOR THE DOUGH', '2 cups flour', '1 tsp salt', '— Filling —', '1 cup ricotta'],
    steps: [],
  },
  {
    name: 'título y contenido en la misma línea',
    in: ['Para la salsa: 2 tomates', '1 cebolla', 'Sal: al gusto'],
    lines: ['Para la salsa:', '2 tomates', '1 cebolla', 'Sal: al gusto'],
    steps: [],
  },
  {
    name: 'pasos colados entre los ingredientes',
    in: ['500 g de carne molida', '1 cebolla picada', 'Mezclar todo y formar las albóndigas.', 'Hornear a 180 °C durante 20 minutos'],
    lines: ['500 g de carne molida', '1 cebolla picada'],
    steps: ['Mezclar todo y formar las albóndigas.', 'Hornear a 180 °C durante 20 minutos'],
  },
  {
    name: 'pasos colados en inglés y «Step 1»',
    in: ['2 eggs', 'Whisk the eggs with the milk', 'Step 1: preheat the oven', '1 cup milk'],
    lines: ['2 eggs', '1 cup milk'],
    steps: ['Whisk the eggs with the milk', 'Step 1: preheat the oven'],
  },
  {
    name: 'no son pasos: nombres que empiezan como un verbo',
    in: ['Corte de res para asar en trozos', 'Pica de gallo', 'Sal y pimienta al gusto', 'Cocina'],
    lines: ['Corte de res para asar en trozos', 'Pica de gallo', 'Sal y pimienta al gusto', 'Cocina'],
    steps: [],
  },
  {
    name: 'secciones vacías y líneas repetidas',
    in: ['Para la masa:', 'Para el relleno:', '1 taza de queso', '1 taza de queso', 'Para decorar:'],
    lines: ['Para el relleno:', '1 taza de queso'],
    steps: [],
  },
  {
    name: 'la misma línea en dos secciones se queda en las dos',
    in: ['Para la masa:', '1 huevo', 'Para el relleno:', '1 huevo'],
    lines: ['Para la masa:', '1 huevo', 'Para el relleno:', '1 huevo'],
    steps: [],
  },
  {
    name: 'utensilios y líneas vacías',
    in: ['2 papas', '', '   ', 'Fuente de horno', '1 cucharada de aceite'],
    lines: ['2 papas', 'Fuente de horno', '1 cucharada de aceite'],
    steps: [],
  },
  {
    name: '«Ingredientes para 4 personas» es el título de la lista',
    in: ['Ingredientes para 4 personas', '4 huevos', 'Ingredients:', '1 cup sugar'],
    lines: ['4 huevos', '1 cup sugar'],
    steps: [],
  },
  {
    name: 'un uso solo y «para el…» con un ingrediente son títulos',
    in: ['Para el pollo', '1 kg de pechuga', 'Para decorar', 'Perejil picado', 'To serve', '1 lime'],
    lines: ['Para el pollo', '1 kg de pechuga', 'Para decorar', 'Perejil picado', 'To serve', '1 lime'],
    steps: [],
  },
  {
    name: 'un ingrediente en mayúsculas no es un título',
    in: ['SAL', '2 HUEVOS', 'ACEITE DE OLIVA'],
    lines: ['SAL', '2 HUEVOS', 'ACEITE DE OLIVA'],
    steps: [],
  },
];

let failed = 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const c of CASES) {
  const got = organizeLines(c.in);
  if (!same(got.lines, c.lines) || !same(got.steps, c.steps)) {
    failed++;
    console.log(`✗ ${c.name}`);
    if (!same(got.lines, c.lines)) console.log(`    líneas esperadas: ${JSON.stringify(c.lines)}\n    salen:            ${JSON.stringify(got.lines)}`);
    if (!same(got.steps, c.steps)) console.log(`    pasos esperados: ${JSON.stringify(c.steps)}\n    salen:           ${JSON.stringify(got.steps)}`);
  }
}

// La receta entera: los pasos colados van al final de los pasos, lo original
// se guarda y volver a organizar da lo mismo.
const rec = {
  idioma: 'es',
  ingredientes: ['Ingredientes:', '2 huevos', 'Batir los huevos con el azúcar.', '100 g de azúcar'],
  pasos: 'Precalentar el horno. Hornear 30 minutos.',
};
const once = organizeRecipe(rec);
const twice = organizeRecipe(cleanRecipe(once, 'es'));
const checks = [
  ['pasos con el colado al final', once.pasos, 'Precalentar el horno.\nHornear 30 minutos.\nBatir los huevos con el azúcar.'],
  ['pasos originales guardados', once.pasosOriginal, rec.pasos],
  ['ingredientes originales guardados', once.ingredientesOriginal, rec.ingredientes],
  ['volver a organizar da lo mismo', twice.pasos, once.pasos],
  ['el limpiador limpia lo organizado', cleanRecipe(once, 'es').ingredientes, ['2 huevos', '100 g de azúcar']],
  ['es un paso', isStepLine('Mezclar todo y hornear.'), true],
  ['es un título', isSectionLine('Para la salsa:'), true],
];
for (const [name, got, want] of checks) {
  if (!same(got, want)) { failed++; console.log(`✗ ${name}\n    esperado: ${JSON.stringify(want)}\n    sale:     ${JSON.stringify(got)}`); }
}

const total = CASES.length + checks.length;
if (failed) {
  console.log(`\n${failed} de ${total} pruebas fallan`);
  process.exit(1);
}
console.log(`✓ ${total} pruebas del organizador pasan`);
