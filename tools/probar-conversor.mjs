// Pruebas del conversor de medidas (js/converter.js):
//   node tools/probar-conversor.mjs
//
// Cada caso es [línea ya limpia, idioma, sistema, resultado esperado]. El
// conversor solo cambia cantidad y medida: el resto de la línea se queda.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Los módulos de la app cargan los diccionarios con fetch: aquí se leen del disco.
globalThis.fetch = async (url) => {
  const text = await readFile(fileURLToPath(String(url).split('?')[0]), 'utf8');
  return { ok: true, json: async () => JSON.parse(text) };
};

const js = new URL('../js/', import.meta.url);
const version = (await readFile(new URL('converter.js', js), 'utf8')).match(/\?v=(\d+)/)[1];
const load = (name) => import(new URL(`${name}?v=${version}`, js));
const [ingredients, utensils, measures] = await Promise.all([load('ingredients.js'), load('utensils.js'), load('measures.js')]);
await Promise.all([ingredients.ingredientsReady, utensils.utensilsReady, measures.measuresReady]);
const { convertLine } = await load('converter.js');
const { processLine } = await load('pipeline.js');

const CASES = [
  // Métricas: onzas, libras y pintas a gramos y mililitros.
  ['1 libra de carne molida', 'es', 'metric', '455 g de carne molida'],
  ['1 lb ground beef', 'en', 'metric', '455 g ground beef'],
  ['2 libras de papas', 'es', 'metric', '905 g de papas'],
  ['3 lb pork shoulder', 'en', 'metric', '1.4 kg pork shoulder'],
  ['1-2 lb ground beef', 'en', 'metric', '455-905 g ground beef'],
  ['aprox. 1 libra de carne molida', 'es', 'metric', 'aprox. 455 g de carne molida'],
  ['1 pinta de leche', 'es', 'metric', '475 ml de leche'],
  // Tazas y cucharadas son de los dos sistemas: se quedan.
  ['2 cups milk', 'en', 'metric', '2 cups milk'],
  ['1 cucharada de aceite de oliva', 'es', 'metric', '1 cucharada de aceite de oliva'],
  // La cantidad del autor entre paréntesis manda.
  ['8 oz cheese (230 g)', 'en', 'metric', '230 g cheese'],
  ['1 lata de tomates en cubos (14 ½ onzas)', 'es', 'metric', '1 lata de tomates en cubos (410 g)'],
  ['2 cups milk (480 ml)', 'en', 'metric', '2 cups milk (480 ml)'],
  ['455 g de carne molida (1 libra)', 'es', 'metric', '455 g de carne molida'],
  // Una línea que se quedó en español con la app en inglés.
  ['1 libra de carne molida', 'en', 'metric', '455 g de carne molida'],
  // Imperiales: gramos a onzas o libras, mililitros a tazas o cucharadas.
  ['500 g de carne molida', 'es', 'imperial', '1 libra de carne molida'],
  ['1 kg de harina de trigo', 'es', 'imperial', '2 ¼ libras de harina de trigo'],
  ['200 g cheese', 'en', 'imperial', '7 oz cheese'],
  ['100 g butter', 'en', 'imperial', '3 ½ oz butter'],
  ['250 ml milk', 'en', 'imperial', '1 cup milk'],
  ['30 ml olive oil', 'en', 'imperial', '2 tbsp olive oil'],
  ['5 ml vanilla extract', 'en', 'imperial', '1 tsp vanilla extract'],
  ['2 cups all-purpose flour (250 g)', 'en', 'imperial', '2 cups all-purpose flour (9 oz)'],
  ['2 tazas de leche (480 ml)', 'es', 'imperial', '2 tazas de leche'],
  ['1 lb ground beef', 'en', 'imperial', '1 lb ground beef'],
  // Como vengan: nada cambia.
  ['1 lb ground beef', 'en', 'original', '1 lb ground beef'],
  ['500 g de carne molida', 'es', 'original', '500 g de carne molida'],
  // Sin cantidad o sin medida que cambiar.
  ['Sal al gusto', 'es', 'metric', 'Sal al gusto'],
  ['2 huevos', 'es', 'imperial', '2 huevos'],
];

// La receta entera: el traductor traduce las medidas tal cual y el
// conversor las cambia según el ajuste.
const PIPELINE = [
  ['1 lb Minced Beef', 'en', 'es', 'original', '1 libra de carne molida'],
  ['1 lb Minced Beef', 'en', 'es', 'metric', '455 g de carne molida'],
  ['1 lb Minced Beef', 'en', 'en', 'metric', '455 g ground beef'],
  ['500 g de carne molida', 'es', 'en', 'imperial', '1 lb ground beef'],
  ['For the filling:', 'en', 'es', 'metric', 'Para el relleno:'],
];

let failed = 0;
for (const [line, lang, system, expected] of CASES) {
  const got = convertLine(line, lang, system);
  if (got !== expected) {
    failed++;
    console.log(`✗ «${line}» (${lang}, ${system})\n    esperado: ${expected}\n    sale:     ${got}`);
  }
}
for (const [line, from, to, system, expected] of PIPELINE) {
  const got = processLine(line, from, to, system).text;
  if (got !== expected) {
    failed++;
    console.log(`✗ «${line}» (${from}→${to}, ${system})\n    esperado: ${expected}\n    sale:     ${got}`);
  }
}
const total = CASES.length + PIPELINE.length;
console.log(failed ? `\n${failed} de ${total} pruebas fallan` : `✓ ${total} pruebas del conversor pasan`);
process.exit(failed ? 1 : 0);
