// Pruebas del lector de texto (js/recipe-text.js) con documentos de varias
// recetas:  node tools/probar-lector-texto.mjs
//
// Foodie abre una sola receta por archivo: la que coincide con el título del
// documento o del archivo, o la más completa, y dice cuántas había. Un blog
// (artículo + ficha de la misma receta) cuenta como una sola.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

globalThis.fetch = async (url) => {
  const text = await readFile(fileURLToPath(String(url).split('?')[0]), 'utf8');
  return { ok: true, json: async () => JSON.parse(text) };
};
const js = new URL('../js/', import.meta.url);
const version = (await readFile(new URL('recipe-text.js', js), 'utf8')).match(/\?v=(\d+)/)[1];
const load = (name) => import(new URL(`${name}?v=${version}`, js));
const [ingredients, utensils, measures] = await Promise.all([load('ingredients.js'), load('utensils.js'), load('measures.js')]);
await Promise.all([ingredients.ingredientsReady, utensils.utensilsReady, measures.measuresReady]);
const { parseRecipeText } = await load('recipe-text.js');

const RECETARIO = `Recetas de la abuela

Tortilla de patatas
Ingredientes
4 patatas
6 huevos
1 cebolla
Preparación
Pela y corta las patatas en láminas finas.
Fríe las patatas con la cebolla y cuaja con los huevos batidos.

Gazpacho
Ingredientes
1 kg de tomates
1 pepino
1 pimiento verde
1 diente de ajo
50 ml de aceite de oliva
Sal
Preparación
Lava y trocea todas las verduras.
Tritura todo con el aceite y la sal.
Sirve muy frío.

Croquetas
Ingredientes
50 g de mantequilla
50 g de harina
500 ml de leche
Preparación
Haz una bechamel espesa y deja enfriar.
Forma las croquetas, rebózalas y fríelas.`;

const BLOG = `# Best Banana Bread
Banana bread is an old American standard that everybody loves.
Ingredients
Very ripe bananas
Eggs
Brown sugar
Butter
Tips
Use very ripe bananas for the best flavor and a moist crumb.
Best Banana Bread
Ingredients
3 ripe bananas
2 large eggs
1/2 cup brown sugar
1/2 cup melted butter
2 cups flour
Instructions
Preheat the oven to 350°F and grease a loaf pan.
Mash the bananas and whisk in the eggs, sugar and butter.
Stir in the flour and bake for 55 minutes.`;

const UNA = `Guacamole casero
Ingredientes
2 aguacates
1 tomate
Sal
Preparación
Machaca los aguacates y mezcla con el tomate picado y la sal.`;

const cases = [
  // [descripción, texto, archivo, nombre esperado, recetas esperadas, primer ingrediente]
  ['recetario sin título que coincida: la más completa', RECETARIO, 'recetario.txt', 'Gazpacho', 3, '1 kg de tomates'],
  ['recetario con el nombre del archivo', RECETARIO, 'croquetas.txt', 'Croquetas', 3, '50 g de mantequilla'],
  ['recetario con el título del documento', `# Tortilla de patatas\n${RECETARIO}`, 'recetario.pdf', 'Tortilla de patatas', 3, '4 patatas'],
  ['blog: el artículo y la ficha son la misma receta', BLOG, 'pagina.txt', 'Best Banana Bread', undefined, '3 ripe bananas'],
  ['una sola receta', UNA, 'guacamole.txt', 'Guacamole casero', undefined, '2 aguacates']
];

let fails = 0;
for (const [desc, text, file, name, count, first] of cases) {
  const r = parseRecipeText(text, file);
  const got = { name: r?.name, count: r?.recetas, first: r?.ingredients?.[0] };
  const ok = got.name === name && got.count === count && got.first === first;
  if (!ok) {
    fails++;
    console.log(`✗ ${desc}\n    esperado: ${JSON.stringify({ name, count, first })}\n    sale:     ${JSON.stringify(got)}`);
  }
}
console.log(fails ? `\n${fails} de ${cases.length} pruebas fallan` : `✓ ${cases.length} pruebas del lector de texto pasan`);
process.exit(fails ? 1 : 0);
