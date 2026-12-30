// Pruebas del limpiador de recetas (js/cleaner.js):
//   node tools/probar-limpiador.mjs
//
// Cada caso es [línea original, idioma de la receta, idioma de la app,
// resultado esperado]. Si el limpiador o un diccionario cambian y alguna
// línea deja de salir igual, el script la muestra y termina con error.
// Al añadir un arreglo, añade aquí la línea que lo motivó.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Los módulos de la app cargan los diccionarios con fetch: aquí se leen del disco.
globalThis.fetch = async (url) => {
  const text = await readFile(fileURLToPath(String(url).split('?')[0]), 'utf8');
  return { ok: true, json: async () => JSON.parse(text) };
};

// Con el mismo ?v=N que usa cleaner.js: sin él serían otros módulos, con
// sus diccionarios sin cargar.
const js = new URL('../js/', import.meta.url);
const version = (await readFile(new URL('cleaner.js', js), 'utf8')).match(/\?v=(\d+)/)[1];
const load = (name) => import(new URL(`${name}?v=${version}`, js));
const [ingredients, utensils, measures] = await Promise.all([load('ingredients.js'), load('utensils.js'), load('measures.js')]);
await Promise.all([ingredients.ingredientsReady, utensils.utensilsReady, measures.measuresReady]);
const { detectLanguage } = await load('cleaner.js');
// Una línea limpia, traducida si va a otro idioma y convertida (pipeline.js).
// Las medidas, como lo habitual con cada idioma: métricas al traducir al
// español y como vengan en lo demás. El conversor tiene sus propias pruebas.
const { processLine, prepareRecipe: cleanRecipe } = await load('pipeline.js');
const cleanLine = (line, from, to) => processLine(line, from, to, from !== to && to === 'es' ? 'metric' : 'original');

const CASES = [
  // TheMealDB: cada autor escribe las medidas a su manera.
  ['1tbs Olive Oil', 'en', 'es', '1 cucharada de aceite de oliva'],
  ['1 tablespoon Sugar', 'en', 'es', '1 cucharada de azúcar'],
  ['1tblsp Butter', 'en', 'es', '1 cucharada de mantequilla'],
  ['2 tbls Flour', 'en', 'es', '2 cucharadas de harina de trigo'],
  ['3 Tablespoons Honey', 'en', 'es', '3 cucharadas de miel'],
  ['1/2 tsp Salt', 'en', 'es', '½ cucharadita de sal'],
  ['2 cups Rice', 'en', 'es', '2 tazas de arroz'],
  // Onzas y libras a gramos; medida doble.
  ['1 lb Minced Beef', 'en', 'es', '455 g de carne molida'],
  ['8 oz Cheddar Cheese', 'en', 'es', '225 g de queso cheddar'],
  ['75g/3oz caster sugar', 'en', 'es', '75 g de azúcar extrafina'],
  // Preparaciones, concordancia y plurales.
  ['1 chopped Onion', 'en', 'es', '1 cebolla picada'],
  ['3 cloves Garlic Minced', 'en', 'es', '3 dientes de ajo finamente picados'],
  ['1 Garlic Clove', 'en', 'es', '1 diente de ajo'],
  ['3 large Eggs', 'en', 'es', '3 huevos grandes'],
  ['400g Chopped Tomatoes', 'en', 'es', '400 g de tomates picados'],
  ['2 sliced Red Onions', 'en', 'es', '2 cebollas moradas en rodajas'],
  ['1 chopped Red Chilli', 'en', 'es', '1 chile rojo picado'],
  ['1 can Chickpeas, drained', 'en', 'es', '1 lata de garbanzos escurridos'],
  ['100g Feta, crumbled', 'en', 'es', '100 g de queso feta desmenuzado'],
  ['2 tbs Fresh Parsley, chopped', 'en', 'es', '2 cucharadas de perejil fresco picado'],
  ['4 Chicken Breasts', 'en', 'es', '4 pechugas de pollo'],
  ['1 whole Chicken', 'en', 'es', '1 pollo entero'],
  // Jugo, ralladura y medidas sin número.
  ['Juice of 1 Lemon', 'en', 'es', 'Jugo de 1 limón'],
  ['Zest and juice of 2 Limes', 'en', 'es', 'Ralladura y jugo de 2 limas'],
  ['1 tbsp Lemon Juice', 'en', 'es', '1 cucharada de jugo de limón'],
  ['Bunch Coriander', 'en', 'es', 'Manojo de cilantro'],
  ['Knob Ginger', 'en', 'es', 'Trozo de jengibre'],
  ['2cm piece Ginger', 'en', 'es', '2 cm de jengibre'],
  ['Salt to taste', 'en', 'es', 'Sal al gusto'],
  ['For frying Sunflower Oil', 'en', 'es', 'Aceite vegetal para freír'],
  ['2 tblsp Honey (optional)', 'en', 'es', '2 cucharadas de miel (opcional)'],
  // Si no entiende todo, no traduce a medias: medida en español, el resto igual.
  ['1 tablespoon Orange Blossom Water', 'en', 'es', '1 cucharada de agua de azahar'],
  ['3 Beef tomatoes', 'en', 'es', '3 tomates corazón de buey'],
  // Una coma que no está entre los dos nombres no los separa.
  ['3 Beef tomatoes, chopped', 'en', 'es', '3 tomates corazón de buey picados'],
  // Dos nombres pegados que no forman uno: no se traduce.
  ['2 Pork Shoulder Steaks', 'en', 'es', '2 pork shoulder steaks'],
  // Ingredientes de TheMealDB (tools/ingredientes-mealdb.json).
  // Compuestos: el principal detrás en inglés, delante con «de» en español.
  ['500ml Fish Stock', 'en', 'es', '500 ml de caldo de pescado'],
  ['2 tbsp Peanut Oil', 'en', 'es', '2 cucharadas de aceite de maní'],
  ['100g Raspberry Jam', 'en', 'es', '100 g de mermelada de frambuesa'],
  ['200g Rice Flour', 'en', 'es', '200 g de harina de arroz'],
  ['500g Turkey Mince', 'en', 'es', '500 g de carne molida de pavo'],
  ['2 scoops vanilla ice cream', 'en', 'es', '2 bolas de helado de vainilla'],
  ['2 tazas de caldo de pescado', 'es', 'en', '2 cups fish broth'],
  ['1 cucharada de aceite de maní', 'es', 'en', '1 tbsp peanut oil'],
  // Variante y nombre general: la variante.
  ['2 Kabanos Sausages', 'en', 'es', '2 salchichas'],
  // Cortes y partes (formas), en plural si se cuentan.
  ['4 Lamb Shanks', 'en', 'es', '4 jarretes de cordero'],
  ['2 Duck Legs', 'en', 'es', '2 piernas de pato'],
  ['1 Vanilla Pod', 'en', 'es', '1 vaina de vainilla'],
  ['1kg Beef Brisket', 'en', 'es', '1 kg de pecho de res'],
  // Gentilicios y variedades.
  ['2 tbsp Thai Fish Sauce', 'en', 'es', '2 cucharadas de salsa de pescado tailandesa'],
  ['1 tsp English Mustard', 'en', 'es', '1 cucharadita de mostaza inglesa'],
  ['1 cucharadita de mostaza inglesa', 'es', 'en', '1 tsp English mustard'],
  ['200g Basmati Rice', 'en', 'es', '200 g de arroz basmati'],
  ['600g New Potatoes', 'en', 'es', '600 g de papas nuevas'],
  ['1 tsp Pink Food Colouring', 'en', 'es', '1 cucharadita de colorante alimentario rosa'],
  ['Cloves', 'en', 'es', 'Clavo de olor'],
  ['4 Egg Plants', 'en', 'es', '4 berenjenas'],
  ['Salt and Pepper', 'en', 'es', 'Sal y pimienta negra'],
  // Normalización (etapa 1): compuestas, multiplicadas, latas, rangos, «aprox.».
  ['1 lb 2 oz Pecorino Cheese', 'en', 'es', '510 g de queso pecorino'],
  ['1lb 4oz Minced Beef', 'en', 'en', '1 ¼ lb minced beef'],
  ['2 x 400g Plum Tomatoes', 'en', 'es', '800 g de tomates pera'],
  ['2 x 400g tins Chopped Tomatoes', 'en', 'es', '2 latas de tomates picados (400 g)'],
  ['1 (12 oz) can Coconut Milk', 'en', 'es', '1 lata de leche de coco (340 g)'],
  ['50g/1¾oz flaked almonds', 'en', 'es', '50 g de almendras desmenuzadas'],
  ['About 2 cups Rice', 'en', 'es', 'Aprox. 2 tazas de arroz'],
  ['aprox. 200 g de queso', 'es', 'en', 'About 200 g cheese'],
  ['1 to 2 tbsp Honey', 'en', 'es', '1-2 cucharadas de miel'],
  ['3–4 Tomatoes', 'en', 'es', '3-4 tomates'],
  ['1 and 1/8 cup Water', 'en', 'en', '1 cup water'],
  // Punto de miles con gramos y mililitros.
  ['1.000 g de harina', 'es', 'en', '1,000 g all-purpose flour'],
  ['1.500 ml de agua', 'es', 'en', '1,500 ml water'],
  // Dos cantidades sumadas: se deja como venía.
  ['1 tablespoon + 1 teaspoon sugar', 'en', 'es', '1 tablespoon + 1 teaspoon sugar'],
  ['1 taza más 2 cucharadas de harina', 'es', 'en', '1 taza más 2 cucharadas de harina'],
  // Paréntesis (etapa 3): cantidades y comentarios.
  ['2 (460g) Chicken Breasts', 'en', 'es', '2 pechugas de pollo (460 g)'],
  ['1 can Chickpeas (400g), drained', 'en', 'en', '1 can chickpeas (400 g), drained'],
  ['1 can Chickpeas (400g), drained', 'en', 'es', '1 lata de garbanzos escurridos (400 g)'],
  ['Pescado (½ kilo)', 'es', 'en', '½ kg fish'],
  ['Pescado (½ kilo)', 'es', 'es', 'Pescado (½ kilo)'],
  ['Cebolla (1 mediana, picada)', 'es', 'en', '1 medium onion, chopped'],
  ['Alcohol (2 cdas soperas)', 'es', 'en', 'Alcohol (2 cdas soperas)'],
  ['1 – 14-ounce can Condensed Milk', 'en', 'es', '1 lata de leche condensada (395 g)'],
  ['650g/1lb 8 oz Small Potatoes', 'en', 'es', '650 g de papas pequeñas'],
  ['8 ounces (230 grams) Macaroni', 'en', 'es', '230 g de macarrones'],
  ['6 tablespoons (85 grams) Butter', 'en', 'es', '6 cucharadas de mantequilla (85 g)'],
  ['3 rashers (100g) chopped dry-cured Bacon', 'en', 'en', '3 strips chopped dry-cured Bacon (100 g)'],
  // Formas y medidas detrás del nombre (etiquetas FORM y MEASURE).
  ['1 teaspoon Cumin Seeds', 'en', 'es', '1 cucharadita de semillas de comino'],
  ['1 tablespoon chopped Coriander Leaves', 'en', 'es', '1 cucharada de hojas de cilantro picadas'],
  ['1 ½ tsp Turmeric Powder', 'en', 'es', '1 ½ cucharaditas de cúrcuma en polvo'],
  ['Grated Zest of 2 Lemons', 'en', 'es', 'Ralladura de 2 limones'],
  ['1 Garlic Bulb', 'en', 'es', '1 cabeza de ajo'],
  ['2 strips Bacon', 'en', 'es', '2 tiras de tocino'],
  ['2 plátanos verdes en pedacitos', 'es', 'en', '2 green plantains, diced'],
  ['as required salt', 'en', 'es', 'Sal al gusto'],
  ['1 tsp Coarse Salt', 'en', 'es', '1 cucharadita de sal gruesa'],
  ['Large handful Ice Cubes', 'en', 'es', 'Puñado de hielo grande'],
  // Palabras de doble sentido: no se traducen.
  ['1 taza de habichuela cortada', 'es', 'en', '1 taza de habichuela cortada'],
  // Jugo, «of» y plurales en inglés.
  ['1 Lemon Juice', 'en', 'es', 'Jugo de 1 limón'],
  ['1 tsp Lemon Juice', 'en', 'en', '1 tsp lemon juice'],
  ['Jugo de 4 limones', 'es', 'en', 'Juice of 4 lemons'],
  ['El zumo de 1 Limón', 'es', 'en', 'Juice of 1 lemon'],
  ['Juice of 1 Lemon, to serve', 'en', 'es', 'Jugo de 1 limón para servir'],
  ['Juice of 1 Lemon, to serve', 'en', 'en', 'Juice of 1 lemon, to serve'],
  // Si detrás de la fruta hay algo más, no se tira: queda sin traducir.
  ['Juice of 2 limes and 1 orange', 'en', 'es', 'Juice of 2 limes and 1 orange'],
  ['Pinch Nutmeg', 'en', 'en', 'Pinch of nutmeg'],
  ['1/4 lb Noodles', 'en', 'en', '¼ lb noodles'],
  ['2 nueces o 8 anacardos.', 'es', 'en', '2 walnuts or cashews'],
  ['2 vasos de Azúcar', 'es', 'en', '2 glasses sugar'],
  // Títulos y utensilios se dejan igual.
  ['For the sauce:', 'en', 'es', 'Para la salsa:'],
  // Títulos de sección traducidos (data/medidas.json: «secciones»).
  ['FOR THE DOUGH', 'en', 'es', 'PARA LA MASA'],
  ['— Filling —', 'en', 'es', '— Relleno —'],
  ['For the chicken', 'en', 'es', 'Para el pollo'],
  ['For the tomatoes:', 'en', 'es', 'Para los tomates:'],
  ['Dry ingredients:', 'en', 'es', 'Ingredientes secos:'],
  ['To garnish:', 'en', 'es', 'Para decorar:'],
  ['For the frosting', 'en', 'es', 'Para la cobertura'],
  ['For the something else:', 'en', 'es', 'For the something else:'],
  ['Para el relleno:', 'es', 'en', 'For the filling:'],
  ['Para decorar', 'es', 'en', 'To garnish'],
  ['Para el armado', 'es', 'en', 'For the assembly'],
  ['Fuente de horno', 'es', 'es', 'Fuente de horno'],
  ['Para el relleno', 'es', 'es', 'Para el relleno'],
  // Inglés en una app en inglés: también se normaliza con el diccionario.
  ['1tblsp Butter', 'en', 'en', '1 tbsp butter'],
  ['1 tablespoon Sugar', 'en', 'en', '1 tbsp sugar'],
  ['2 Tbs Sugar', 'en', 'en', '2 tbsp sugar'],
  ['1 Large Chopped Onion', 'en', 'en', '1 large onion, chopped'],
  ['3 Cloves Crushed Garlic', 'en', 'en', '3 cloves garlic, crushed'],
  ['1 small finely diced Red Onions', 'en', 'en', '1 small red onion, finely chopped'],
  ['Salt to taste', 'en', 'en', 'Salt, to taste'],
  ['1 can Chickpeas, drained', 'en', 'en', '1 can chickpeas, drained'],
  ['Juice of 1 Lemon', 'en', 'en', 'Juice of 1 lemon'],
  ['Leaves Mint', 'en', 'en', 'Leaves of mint'],
  ['2 tblsp Worcestershire Sauce', 'en', 'en', '2 tbsp Worcestershire sauce'],
  ['100g Greek Yogurt', 'en', 'en', '100 g Greek yogurt'],
  ['200g Dark Chocolate Chips', 'en', 'en', '200 g dark chocolate chips'],
  ['1 lb Minced Beef', 'en', 'en', '1 lb minced beef'],
  // En su idioma, el nombre es el del autor (banco de recetas reales):
  ['1l hot vegetable stock (from a cube is fine)', 'en', 'en', '1 l hot vegetable stock (from a cube is fine)'],
  ['10 whole peppercorns', 'en', 'en', '10 whole peppercorns'],
  ['1/4 teaspoon each coriander seeds and aniseed', 'en', 'en', '¼ tsp each coriander seeds and aniseed'],
  ['2 slices French bread (1 inch thick), cubed', 'en', 'en', '2 slices French bread (1 inch thick), diced'],
  ['pinch chilli flakes', 'en', 'en', 'Pinch of chilli flakes'],
  ['1 cinnamon stick (1/2 inch)', 'en', 'en', '1 cinnamon stick (½ inch)'],
  ['plain yogurt and naan bread, to serve', 'en', 'en', 'Plain yogurt and naan bread, to serve'],
  ['For the sauce:', 'en', 'en', 'For the sauce:'],
  // Español con la app en inglés.
  ['4 tomates maduros', 'es', 'en', '4 ripe tomatoes'],
  // Sinónimos con color: el color no se pierde; el tamaño de la lata va con la lata.
  ['2 pimientos rojos', 'es', 'en', '2 red bell peppers'],
  ['1 cup black olives', 'en', 'es', '1 taza de aceitunas negras'],
  ['1 litro de leche entera', 'es', 'en', '1 l whole milk'],
  ['1 lata pequeña de maíz', 'es', 'en', '1 small can corn'],
  // Palabras que los sinónimos del diccionario se tragaban (dry, extra virgin, ground…).
  ['1 cup dry white wine', 'en', 'es', '1 taza de vino blanco seco'],
  ['1 cup dry white wine', 'en', 'en', '1 cup dry white wine'],
  ['100ml dry sherry', 'en', 'es', '100 ml de jerez seco'],
  ['1 tbsp extra virgin olive oil', 'en', 'es', '1 cucharada de aceite de oliva virgen extra'],
  ['1 tbsp ground cumin', 'en', 'es', '1 cucharada de comino molido'],
  ['2 red peppers', 'en', 'es', '2 pimientos rojos'],
  ['1 tbsp white wine vinegar', 'en', 'es', '1 cucharada de vinagre de vino blanco'],
  ['1 tsp dry mustard', 'en', 'es', '1 cucharadita de mostaza en polvo'],
  ['Pinch of red pepper flakes', 'en', 'es', 'Pizca de chile en hojuelas'],
  ['1 cup crushed tomatoes', 'en', 'es', '1 taza de puré de tomate'],
  ['Salsa', 'es', 'en', 'Salsa'],
  // Preparaciones nuevas.
  ['10 oz frozen spinach, thawed', 'en', 'es', '285 g de espinaca congelada descongelada'],
  ['Olive oil, for drizzling', 'en', 'es', 'Aceite de oliva para rociar'],
  ['1 cup packed brown sugar', 'en', 'es', '1 taza de azúcar morena compactada'],
  ['2 cups low-sodium chicken broth', 'en', 'es', '2 tazas de caldo de pollo bajo en sodio'],
  ['1 tbsp dark soy sauce', 'en', 'es', '1 cucharada de salsa de soja oscura'],
  ['½ cup sun-dried tomatoes', 'en', 'es', '½ taza de tomates deshidratados'],
  ['2 cups day-old bread', 'en', 'es', '2 tazas de pan duro'],
  ['1 seeded jalapeño', 'en', 'en', '1 seeded jalapeño'],
  ['1 seeded jalapeño', 'en', 'es', '1 chile jalapeño sin semillas'],
  // «Shredded»: desmenuzado en la carne, rallado en el queso.
  ['2 cups shredded chicken', 'en', 'es', '2 tazas de pollo desmenuzado'],
  ['1 cup shredded cheese', 'en', 'es', '1 taza de queso rallado'],
  // Concordancia con nombres en plural.
  ['1 cup frozen vegetables', 'en', 'es', '1 taza de verduras mixtas congeladas'],
  // No se separa si el nombre ya lleva la palabra o el sinónimo significa otra cosa.
  ['200 g de grosella roja', 'es', 'en', '200 g redcurrants'],
  ['1 sal gruesa', 'es', 'en', '1 coarse salt'],
  ['100g plain flour', 'en', 'es', '100 g de harina de trigo'],
  // Datos del diccionario: «segun» (seco es dry en el vino), «genero» (la
  // leche, la sal) y frases con rasgo (red pepper, sal gruesa).
  ['1 taza de vino blanco seco', 'es', 'en', '1 cup dry white wine'],
  ['1 cucharadita de orégano seco', 'es', 'en', '1 tsp dried oregano'],
  ['1 taza de leche tibia', 'es', 'es', '1 taza de leche tibia'],
  // Errores que salían con confianza 1 (tools/evaluar-limpiador.mjs).
  // El idioma de la receta manda: «tuna» en español es la fruta del nopal.
  ['2 tunas', 'es', 'en', '2 prickly pears'],
  ['1 can tuna, drained', 'en', 'es', '1 lata de atún escurrido'],
  ['1 taza de queso rallado', 'es', 'en', '1 cup cheese, grated'],
  ['100 g de manteca', 'es', 'en', '100 g de manteca'],
  ['1 chile jalapeño sin semillas', 'es', 'en', '1 seeded jalapeño'],
  ['1 taza de uvas sin semillas', 'es', 'en', '1 cup seedless grapes'],
  ['1 seedless cucumber', 'en', 'en', '1 seedless cucumber'],
  ['1 taza de tomates cereza', 'es', 'en', '1 cup cherry tomatoes'],
  ['1 cup cherry tomatoes', 'en', 'es', '1 taza de tomates cereza'],
  ['2 calabacines', 'es', 'en', '2 zucchini'],
  ['300 g de camarones', 'es', 'en', '300 g shrimp'],
  ['200 g de harina para arepas', 'es', 'en', '200 g precooked cornmeal'],
  ['1 cup light brown sugar', 'en', 'es', '1 taza de azúcar morena clara'],
  ['1 cucharada de salsa de soja clara', 'es', 'en', '1 tbsp light soy sauce'],
  ['1 tbsp light mayonnaise', 'en', 'es', '1 cucharada de light mayonnaise'],
  ['1 tsp kosher salt', 'en', 'es', '1 cucharadita de sal gruesa'],
  ['1 tsp sea salt', 'en', 'es', '1 cucharadita de sal marina'],
  ['1 (14.5 oz) can diced tomatoes', 'en', 'es', '1 lata de tomates en cubos (410 g)'],
  // Preparaciones que llevan un ingrediente dentro («sal», «vinagre», «tostada»).
  ['2 cucharadas de mantequilla sin sal', 'es', 'en', '2 tbsp unsalted butter'],
  ['1 tbsp unsalted butter, softened', 'en', 'es', '1 cucharada de mantequilla sin sal a temperatura ambiente'],
  ['200 g de cebolla en vinagre', 'es', 'en', '200 g pickled onion'],
  ['1 cup roasted vegetables', 'en', 'es', '1 taza de verduras mixtas tostadas'],
  ['2 tostadas', 'es', 'en', '2 tostadas'],
  ['1 taza de chiles en vinagre', 'es', 'en', '1 cup pickled jalapeños'],
  // Palabras regionales y preparaciones nuevas.
  ['250 g de champiñones laminados', 'es', 'en', '250 g mushrooms, sliced'],
  ['1 pechuga de pollo deshuesada', 'es', 'en', '1 boneless chicken breast'],
  ['1 taza de queso fresco desmoronado', 'es', 'en', '1 cup queso fresco, crumbled'],
  ['1/2 taza de aceitunas sin hueso', 'es', 'en', '½ cup pitted olives'],
  ['1 cucharada de mantequilla blanda', 'es', 'en', '1 tbsp butter, softened'],
  ['1 taza de frijoles negros de lata', 'es', 'en', '1 cup canned black beans'],
  ['2 cucharadas de jugo de limón recién exprimido', 'es', 'en', '2 tbsp freshly squeezed lemon juice'],
  ['Freshly ground black pepper', 'en', 'es', 'Pimienta negra recién molida'],
  ['300 g shrimp, peeled and deveined', 'en', 'es', '300 g de camarón pelado y desvenado'],
  ['1 can chickpeas, rinsed and drained', 'en', 'es', '1 lata de garbanzos enjuagados y escurridos'],
  ['400g can chickpeas', 'en', 'es', '1 lata de garbanzos (400 g)'],
  ['1 cup coconut cream', 'en', 'es', '1 taza de crema de coco'],
  ['250 g de espaguetis', 'es', 'en', '250 g spaghetti'],
  ['2 cloves', 'en', 'es', '2 clavos de olor'],
  ['1 cucharadita de pimentón', 'es', 'en', '1 cucharadita de pimentón'],
  ['1 tsp paprika', 'en', 'es', '1 cucharadita de páprika'],
  ['1 cucharadita de páprika', 'es', 'en', '1 tsp paprika'],
  ['1 tsp fine salt', 'en', 'es', '1 cucharadita de sal fina'],
  ['1 cucharada de azúcar fina', 'es', 'en', '1 tbsp fine sugar'],
  ['1 cebolla en rodajas finas', 'es', 'en', '1 onion, thinly sliced'],
  ['1 cup warm milk', 'en', 'es', '1 taza de leche tibia'],
  ['2 tbsp grated Parmesan', 'en', 'es', '2 cucharadas de queso parmesano rallado'],
  ['100g shredded cooked salmon', 'en', 'es', '100 g de salmón desmenuzado y cocido'],
  // …pero no si el color es de otra palabra o el sinónimo es otra cosa.
  ['1 tbsp red wine vinegar', 'en', 'es', '1 cucharada de vinagre de vino tinto'],
  ['1 tsp Coarse Salt', 'en', 'en', '1 tsp coarse salt'],
  ['1 cucharada de Aji Panca o Aji Amarillo', 'es', 'en', '1 tbsp aji panca or aji amarillo'],
  ['Chiles habaneros (2)', 'es', 'en', '2 habanero peppers'],
  ['1 unidad de Yogur natural', 'es', 'en', '1 plain yogurt'],
  ['1/2 kg de batata', 'es', 'en', '½ kg sweet potato'],
  ['3 papas medianas', 'es', 'en', '3 medium potatoes'],
  ['Sal, pimienta y comino al gusto.', 'es', 'en', 'Salt, black pepper and cumin, to taste'],
  ['200 g de cebolla finamente picada (opcional).', 'es', 'en', '200 g onion, finely chopped (optional)'],
  ['1 hoja de laurel', 'es', 'en', '1 bay leaf'],
  ['2 dientes de ajo triturados', 'es', 'en', '2 cloves garlic, crushed'],
  ['1 cebolla cabezona rallada', 'es', 'en', '1 onion, grated'],
  // Si no la entiende entera, se queda en español (sin mezclar idiomas).
  ['3 kg de pernil de cerdo.', 'es', 'en', '3 kg de pernil de cerdo.'],
  ['1 taza de habichuela cortada', 'es', 'en', '1 taza de habichuela cortada'],
  // Español en una app en español: se respetan las palabras del autor.
  ['2 cdas. de aceite', 'es', 'es', '2 cucharadas de aceite'],
  ['1 cdta de sal', 'es', 'es', '1 cucharadita de sal'],
  ['1 tazas de hogao de cebolla larga y tomate', 'es', 'es', '1 taza de hogao de cebolla larga y tomate'],
  ['4 lonchas de Jamón serrano (opcional)', 'es', 'es', '4 lonchas de Jamón serrano (opcional)'],
  ['1 atado de Perejil', 'es', 'es', '1 atado de Perejil'],
  ['1 bote pequeño de nata para cocinar', 'es', 'es', '1 bote pequeño de nata para cocinar'],
  ['1 lata pequeña de maíz', 'es', 'es', '1 lata pequeña de maíz'],
  ['ramitas de Cilantro', 'es', 'es', 'ramitas de Cilantro'],
  ['1 kg y 1/2 de cebollas', 'es', 'es', '1 ½ kg de cebollas'],
  ['1 kg y medio de harina', 'es', 'es', '1 ½ kg de harina'],
  // «y 1/2» de otra cosa: no se suma al primer número.
  ['2 huevos y 1/2 taza de leche', 'es', 'es', '2 huevos y 1/2 taza de leche'],
  ['500 g de sepionets', 'es', 'es', '500 g de sepionets'],
  ['50 g mantequilla sin sal, suavizada', 'es', 'es', '50 g de mantequilla sin sal, suavizada'],
  ['1/2 kg de batata', 'es', 'es', '½ kg de batata'],
  ['0,4 litros de agua', 'es', 'es', '0,4 l de agua'],
  ['11/2 cucharada de pimentón', 'es', 'es', '1 ½ cucharadas de pimentón'],
  ['Dos tazas de harina,', 'es', 'es', '2 tazas de harina,'],
  ['Una pizca de sal', 'es', 'es', '1 pizca de sal'],
  ['1+1/2 taza de leche', 'es', 'es', '1+1/2 taza de leche'],
  ['250 cc de aceite de oliva (1 vaso)', 'es', 'es', '250 ml de aceite de oliva (1 vaso)']
];

// Ajuste de raciones con concordancia («1 cebolla picada» × 2).
const SCALE_CASES = [
  ['1 cebolla picada', 1.5, '1 ½ cebollas picadas'],
  ['1 chile rojo picado', 2, '2 chiles rojos picados'],
  ['3 cebollas moradas picadas', 1 / 3, '1 cebolla morada picada'],
  ['1 huevo grande', 2, '2 huevos grandes'],
  ['1 cebolla de verdeo', 2, '2 cebollas de verdeo'],
  // Con la app en inglés las líneas limpias están en inglés.
  ['4 tbsp olive oil', 1.5, '6 tbsp olive oil', 'en'],
  ['1 large onion, chopped', 1.5, '1 ½ large onions, chopped', 'en'],
  ['1 red chili pepper, chopped', 2, '2 red chili peppers, chopped', 'en'],
  ['2 tomatoes', 0.5, '1 tomato', 'en'],
  ['1 bay leaf', 2, '2 bay leaves', 'en'],
  ['1 cebolla picada', 2, '2 cebollas picadas', 'en']
];

let failed = 0;
for (const [line, from, to, expected] of CASES) {
  const got = cleanLine(line, from, to).text;
  if (got !== expected) {
    failed++;
    console.log(`✗ «${line}» (${from}→${to})\n    esperado: ${expected}\n    sale:     ${got}`);
  }
}
for (const [line, factor, expected, lang = 'es'] of SCALE_CASES) {
  const got = measures.scaleLine(line, factor, lang);
  if (got !== expected) {
    failed++;
    console.log(`✗ «${line}» ×${factor}\n    esperado: ${expected}\n    sale:     ${got}`);
  }
}

// Una receta entera: guarda el original y el resumen.
const rec = cleanRecipe({ idioma: 'en', ingredientes: ['For the sauce:', '1tbs Olive Oil', '1 chopped Onion'] }, 'es');
if (rec.ingredientesOriginal?.[1] !== '1tbs Olive Oil' || rec.limpieza?.cambiadas !== 3 || rec.limpieza?.reconocidas !== 2) {
  failed++;
  console.log('✗ cleanRecipe no guarda bien el original o el resumen', rec.limpieza);
}
// Limpiar otra vez parte del original, no de lo ya limpio.
const again = cleanRecipe(rec, 'en');
if (again.ingredientes[1] !== '1 tbsp olive oil') {
  failed++;
  console.log('✗ volver a limpiar en otro idioma no parte del original:', again.ingredientes[1]);
}

// Confianza: lo que no se traduce no puede salir como entendido del todo.
const CONFIDENCE_CASES = [
  ['2 Pork Shoulder Steaks', 'en', 'es', (c) => c < 1],
  ['Juice of 2 limes and 1 orange', 'en', 'es', (c) => c < 1],
  ['Salt and Pepper', 'en', 'es', (c) => c === 1],
  ['1 chopped Onion', 'en', 'es', (c) => c === 1]
];
for (const [line, from, to, ok] of CONFIDENCE_CASES) {
  const { confidence } = cleanLine(line, from, to);
  if (!ok(confidence)) {
    failed++;
    console.log(`✗ confianza de «${line}» (${from}→${to}): ${confidence}`);
  }
}

// Idioma de una lista sin palabras típicas: por los nombres de los ingredientes.
const LANG_CASES = [[['Salt', 'Pepper'], 'en'], [['sal', 'pimienta'], 'es'], [['2 eggs', '1 cup flour'], 'en'], [['2 huevos', 'harina'], 'es']];
for (const [lines, expected] of LANG_CASES) {
  const got = detectLanguage(lines);
  if (got !== expected) {
    failed++;
    console.log(`✗ idioma de ${JSON.stringify(lines)}: esperado ${expected}, sale ${got}`);
  }
}

const total = CASES.length + SCALE_CASES.length + CONFIDENCE_CASES.length + LANG_CASES.length + 2;
if (failed) {
  console.log(`\n${failed} de ${total} pruebas fallan`);
  process.exit(1);
}
console.log(`✓ ${total} pruebas del limpiador pasan`);
