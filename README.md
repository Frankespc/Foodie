# Foodie

Recetario y lista de Groceries para el iPhone. Es una app web (HTML, CSS y
JavaScript, sin dependencias ni paso de compilación) publicada con GitHub Pages
en **https://frankespc.github.io/Foodie/** y pensada para usarse instalada en la
pantalla de inicio.

Las recetas y Groceries se guardan en el propio dispositivo, sin cuentas ni
servidor, y la app abre también sin internet.

## Qué hace

- **Home:** saludo según la hora, buscador de recetas, chips («＋ Nueva receta», "Sorpréndeme" y
  los ingredientes que tienes en Groceries, o sugerencias si está vacío). Debajo, "Con lo que tienes" (tus recetas, primero las que
  puedes cocinar con tus Groceries) y "Recientes".
- **Recetario:**
  - tus recetas agrupadas por categoría (platos fuertes, ensaladas y postres):
    primero las listas para cocinar («✓ Listo para cocinar», en verde) y
    luego las demás, de la más reciente a la más antigua (una receta nueva
    se crea con el chip «＋ Nueva receta» de Inicio);
  - botón de filtro dentro del buscador: un menú con la categoría y «Listas
    para cocinar» (no falta nada en Groceries); los filtros activos salen
    dentro de la barra, delante del texto, y se quitan con su ✕;
  - el buscador encuentra todas las palabras en cualquier orden, entiende
    sinónimos (jitomate = tomate, chicken = pollo), plurales y erratas, y ordena
    por relevancia;
  - si ya tienes recetas que coinciden, "Más ideas de «…» en internet" busca
    otras formas de hacerlo;
  - si no está en tu Recetario, busca solo en internet
    ([TheMealDB](https://www.themealdb.com/)),
    traduciendo ingredientes, tipos de plato y cocinas ("sopa de pollo" →
    chicken soup, "postre", "mexicana") y combinando varios ingredientes;
  - cada receta indica cuántos ingredientes te faltan según Groceries.
- **Página de una receta:**
  - bajo el nombre, siempre porciones · prep. · cocción (si la receta no lo dice, solo el nombre del dato, sin valor);
  - ingredientes en lista, uno por fila: el ingrediente (sin cómo se prepara: «picado», «en cubos»… quedan para el modo cocina) y su cantidad;
    lo que falta lleva un punto y el nombre en naranja;
  - bajo el título «Ingredientes», «Faltan N ingredientes · Ya los tengo», que los añade a Groceries de un toque
    (con Deshacer), o «✓ Tienes todos los ingredientes» en el mismo recuadro, en verde;
  - utensilios en lista, uno por fila; Compartir y Eliminar en el menú «…» de arriba.
- **Barra de pestañas** (flotante, en cápsula): Inicio, Recetario, Groceries y Ajustes a un toque; cada
  sección vuelve a donde la dejaste y tocar la pestaña activa sube al
  principio. En una receta, un ingrediente o Nueva receta se oculta y se vuelve
  con «‹» o deslizando desde el borde.
- **Nueva receta:**
  - escribirla a mano;
  - o pegar el enlace de un blog de cocina, y la app rellena nombre,
    ingredientes, pasos, tiempos, foto y categoría (lee los datos
    `schema.org/Recipe` de la página).
- **Página de la receta:**
  - ingredientes que tienes y que te faltan;
  - compartir con un texto con formato;
  - eliminar, con opción de deshacer.
- **Modo cocina:**
  - pantalla completa con fondo cálido y pasos grandes, uno debajo de otro, con
    las cantidades en negrita y una barra fina de progreso;
  - botones grandes «Siguiente» (en el último paso, «Terminar») y «Anterior»
    (a partir del segundo paso);
  - los tiempos («5 minutos») son botones: tocarlos arranca un temporizador
    que se ve arriba, suena al acabar y avisa (puede haber varios a la vez);
  - bajo el paso actual, los ingredientes que usa con su cantidad;
  - lista de ingredientes con secciones, que puedes ir marcando (cambian de
    color);
  - la pantalla no se apaga mientras está abierto.
- **Groceries:**
  - ingredientes agrupados por categoría (carnes, lácteos, verduras…), cada
    uno con su icono 3D (todos con el mismo diseño, dentro de la app);
  - al escribir («Buscar o añadir…»), primero sale lo que ya tienes y
    coincide; después, para añadir, ingredientes del diccionario (nombres de
    cada país, en inglés y con erratas pequeñas: «cacah» → Cacahuate,
    «maisena» → Maicena) con lo que aportan según tus recetas («Completa 2
    recetas», «Lo usan 3 de tus recetas»);
  - solo se añade lo que está en el diccionario, con su nombre bien escrito:
    igual a un nombre (también en plural) o con una errata pequeña clara
    («cebola» → Cebolla, avisando); lo que solo empieza igual («ceb») se
    elige en las sugerencias, y letras sueltas o lo desconocido no se añaden;
  - Intro añade,
    y varios a la vez separados por comas («tomate, cebolla, ajo»); al añadir
    se esconde el teclado, y la lupa de la barra (aparece al bajar, cuando el buscador ya no se ve) vuelve al
    campo desde cualquier punto de la lista;
  - se borran deslizando a la izquierda (a medias enseña «Borrar»; hasta el
    final, borra), siempre con opción de deshacer;
  - tocar un ingrediente abre su vista: cómo se llama en cada país (con su
    bandera) y en inglés, de qué es variante y sus variantes, tus recetas que
    lo llevan (primero las que puedes cocinar ya), buscar más recetas con él,
    cómo conservarlo, sus sustitutos y equivalencias (1 taza ≈ 120 g), y
    añadirlo a Groceries o quitarlo. Sale del diccionario y de tus recetas.
- **Ajustes:**
  - idioma (español / inglés);
  - Atajos de Apple;
  - copia de seguridad: exportar e importar las recetas en un archivo JSON.

## Instalar en el iPhone

1. Abre https://frankespc.github.io/Foodie/ en **Safari**.
2. Pulsa **Compartir** → **Añadir a pantalla de inicio**.
3. Abre Foodie desde el icono una vez con internet: a partir de ahí también
   funciona sin conexión.

Las recetas y Groceries se guardan en Safari. Si borras la app o los datos de
Safari se pierden, así que de vez en cuando conviene hacer una copia en
**Ajustes → Exportar recetas**.

## Atajos de Apple (opcional)

Sirven para sincronizar Groceries con una lista de Recordatorios. Solo aparecen
en iPhone, iPad y Mac. Se configuran en **Ajustes → Atajos de Apple**.

- **Leer Groceries** (por defecto "Sincronizar Foodie"): un atajo que lee tu
  lista de Recordatorios y abre la app con los ingredientes en la dirección:

  ```
  https://frankespc.github.io/Foodie/?items=Pollo,Tomate,Arroz
  ```

  Admite separarlos con comas o saltos de línea. La lista que llega reemplaza
  la de Groceries. La dirección base se puede copiar desde Ajustes ("Enlace de
  conexión").
- **Anotar faltantes** (por defecto "Agregar Groceries"): un atajo que recibe
  texto, un ingrediente por línea, y lo añade a Recordatorios. La app lo usa
  desde el botón "Anotar faltantes en Groceries" de una receta.

Los nombres en Ajustes tienen que coincidir exactamente con los de la app
Atajos.

## Estructura

```
index.html        Todas las pantallas; enlaza los CSS y precarga los módulos JS
css/              tokens.css (colores claro/oscuro), base.css, catalog.css, poster.css
js/main.js        Arranque y eventos
js/navigation.js  Cambio de pantalla, animaciones y volver deslizando desde el borde
js/recipes.js     Recetario: lista, búsqueda, filtros, «Sorpréndeme» (desde Inicio) y guardar una receta nueva
js/recipe-detail.js  Página de una receta: raciones, ingredientes, modo cocina, guardar, borrar y compartir
js/home.js        Inicio: saludo, «Con lo que tienes» y «Recientes»
js/cooking.js     Modo cocina
js/pantry.js      Groceries (búsqueda con sugerencias y lo que aportan a tus recetas), grupos e iconos, chips de Home y coincidencia de ingredientes
js/swipe.js       Deslizar una fila a la izquierda para borrarla
js/icons.js       Iconos 3D (Fluent Emoji) en lugar de los emojis
js/ingredient-view.js  Vista de un ingrediente: nombres, variantes y tus recetas con él
js/new-recipe-sheet.js  Nueva receta como hoja que sube desde abajo (Cancelar / Guardar)
js/home-deck.js   «Con lo que tienes» en Home: mazo de cartas que se pasa deslizando a los lados
js/foodie-recipes.js Recetario de Foodie en Buscar: carga data/recetario/indice.json y cada receta (data/recetario/recetas/<id>.json) al abrirla. Tras añadir o cambiar recetas: node tools/recetario-indice.mjs
js/profile.js Perfil (solo en el iPhone): nombre para el saludo, dieta y alergias (data/dietas.json), lo que no te gusta y cocinas favoritas; Buscar filtra y ordena las recetas de Foodie con él
js/search-view.js Vista Buscar (desde Inicio): categorías de data/categorias.json y búsqueda en recetas e ingredientes
js/ingredients.js Carga el diccionario de ingredientes y reconoce ingredientes en un texto
js/utensils.js   Carga el diccionario de utensilios y saca los que necesita cada receta
js/measures.js   Carga el diccionario de medidas y separa cantidad, medida e ingrediente
js/organizer.js  Organizador: qué es cada línea de la receta (títulos, utensilios, pasos)
js/cleaner.js    Limpiador: entiende cada línea de ingredientes y la deja limpia en su idioma
js/translator.js Traductor: pasa al idioma de la app lo que entendió el limpiador
js/grammar.js    Gramática: género, plural, concordancia y orden de las palabras (es/en)
js/converter.js  Conversor: medidas métricas, imperiales u originales (ajuste «Medidas»)
js/pipeline.js   Orden de los pasos: organizador → limpiador → traductor → conversor
js/search.js      Buscador en cascada (Recetario e internet)
js/api.js         TheMealDB e importación desde un enlace
js/db.js          IndexedDB (recetas) y copia de seguridad
js/shortcuts.js   Atajos de Apple
js/i18n.js        Textos en español e inglés
js/state.js       Estado compartido
js/utils.js       Utilidades (avisos, normalizar texto...)
sw.js             Service worker: guarda la app para usarla sin internet
data/ingredientes.json  Diccionario único de ingredientes (ver abajo)
data/definiciones.json  Qué es cada ingrediente, en español e inglés (mismo id)
data/utensilios.json    Diccionario de utensilios (ver abajo)
data/medidas.json       Diccionario de medidas (ver abajo)
tools/validar-ingredientes.mjs  Comprueba los tres diccionarios
tools/probar-organizador.mjs    Pruebas del organizador (recetas revueltas y cómo deben quedar)
tools/probar-limpiador.mjs      Pruebas del limpiador (líneas difíciles y su resultado esperado)
tools/probar-conversor.mjs      Pruebas del conversor de medidas (métricas, imperiales, originales)
tools/evaluar-limpiador.mjs     Mide cuánto acierta el limpiador (referencia, ida y vuelta, TheMealDB)
tools/ingredientes-mealdb.json  Los 992 ingredientes de TheMealDB, para la evaluación
tools/referencia-limpiador.json Líneas traducidas a mano para medir el limpiador
icons/            Iconos de la pantalla de inicio
```

## Diccionario de ingredientes

`data/ingredientes.json` es la única lista de ingredientes de la app: de ahí
salen el grupo y el emoji de Groceries, lo que te falta para una receta, los
sinónimos de la búsqueda (jitomate = tomate = tomato, palta = aguacate) y los
nombres en inglés para TheMealDB. Cada ingrediente tiene su nombre en español
e inglés, los nombres de cada país (con su código: `"poroto": ["AR", "CL"]`),
categoría, unidad habitual, si es variante de otro (`"de": "pollo"` en la
pechuga: tener pechuga cuenta como tener pollo) y si es un básico que no cuenta
como «falta» (sal, pimienta, aceite, agua).

Después de tocarlo:

```sh
node tools/validar-ingredientes.mjs
```

Avisa si un nombre está en dos ingredientes, si falta un idioma o si un país,
una unidad o una variante no existe. Las palabras que de verdad cambian de
significado según el país (pimentón, fideo, habichuela, manteca) van en `ambiguos`.
El nombre principal de un ingrediente no puede ser una de ellas: la app lo
escribe y luego tiene que poder leerlo (por eso la especia es «páprika»).

Un sinónimo significa exactamente lo mismo que el nombre. Si empieza o acaba
con una preparación, una forma o una medida («dry white wine», «basil
leaves», «fish fillet»), el
validador avisa: si sin ella queda el nombre, sobra (el limpiador ya entiende
«dry» + «white wine», y con el sinónimo el rasgo se perdía al traducir); si
no, va en `frases`, con `rasgo` si se conserva al traducir («red pepper» →
pimiento rojo, «garlic clove» → diente) o sin él si es una frase hecha
(«manjar blanco», «hot dog»).

**Para la vista de cada ingrediente** (comprobado por el validador):

- `emoji`: además de emoji, elige el icono 3D: `data/iconos/<código>.webp`
  (Fluent Emoji de Microsoft, licencia MIT en `data/iconos/LICENSE.txt`).
  Para un emoji nuevo hay que añadir su icono (PNG «3D» del repositorio
  `microsoft/fluentui-emoji`, a 144 px en WebP) y su código en `js/icons.js`;
  sin icono se ve el emoji.

- `conservar`: `lugar` (nevera, despensa, encimera, fresco, congelador),
  `dura` («1-2d», «3s», «6m», «2a» o «nunca»), `congelar` (una duración o
  `false` si no se congela bien), `cuando` (en qué condiciones vale esa
  duración, en español e inglés: «una vez abierto», «sin las hojas»; va en
  la misma fila), `abierto` (dónde y cuánto, una vez abierto, si cambia de
  sitio) y `nota` en español e inglés. Valores aproximados, de las guías
  habituales de conservación (como USDA FoodKeeper).
- `sustitutos`: lista de `{ es, en }`; con `id` si el sustituto está en el
  diccionario (en la vista se puede abrir).
- `equivalencias`: `{ medida, g }` o `{ medida, ml }` con `nota` opcional:
  1 taza de harina ≈ 120 g, 1 diente de ajo ≈ 5 g. `medida` es un id de
  `data/medidas.json` (`u` = una pieza mediana).

Lo que el limpiador necesita saber del idioma también está en los
diccionarios, no en el código: `genero` en los ingredientes cuyo final no
lo dice (la leche, el maracuyá), `palabras_en` (palabras inglesas con
mayúscula o sin plural), `es_plural`/`en_plural` en los nombres cuyo plural no
sale de la regla («tomates cereza», «shrimp»), `segun` en las preparaciones
que cambian con la categoría («shredded» es rallado en el queso y desmenuzado
en la carne; «sin semillas», seeded en el chile y seedless en la uva) y
`solo_frases` en las que sueltas significan otra cosa: «light» solo es claro
desde una frase («light brown sugar»), porque en «light mayonnaise» no lo es.
El limpiador busca los nombres primero en el idioma de la receta: «tuna» en
una receta en español es la fruta del nopal, y en inglés, el atún. Y una
preparación gana al ingrediente que lleva dentro: en «mantequilla sin sal» o
«cebolla en vinagre», la sal y el vinagre no son otro ingrediente.
Los ingredientes con `compuesto` (caldo, aceite, mermelada, harina…) se
combinan con el que llevan al lado: «fish stock» es caldo de pescado y «peanut
oil», aceite de maní, sin un ingrediente para cada combinación. `raiz` da el
nombre corto que se usa al combinar («aceite», no «aceite vegetal»). Si un
ingrediente es la variante de otro (`de`), dos nombres pegados que se
refieren a lo mismo («Kabanos Sausages») se leen como la variante.
El archivo se carga con el mismo `?v=` que los JS (está en `js/ingredients.js`).

## Diccionario de utensilios

`data/utensilios.json` tiene el mismo formato (nombre en español e inglés y
nombres por país) más `comun` (lo tiene casi cualquier cocina). Va aparte
porque un utensilio nunca debe salir en Groceries ni en «te falta». Cada
receta muestra los utensilios que nombran sus pasos («precalienta el horno»)
y sus líneas de ingredientes que solo son utensilios («Fuente de horno»), que
dejan de contar como ingredientes. Las palabras que forman parte de un
ingrediente no cuentan: «pan de molde» no es un molde. El mismo validador lo
comprueba, y avisa si un nombre es a la vez utensilio e ingrediente.

## Diccionario de medidas

`data/medidas.json` tiene las medidas (taza, cucharada, gramo, libra,
diente, lata, minuto…) con el mismo formato, más su `tipo` (volumen, peso,
unidad, tiempo o temperatura) y su equivalencia en `base` (1 taza = 240 ml,
1 libra = 453,6 g). Los plurales se reconocen solos. `js/measures.js` separa
cada línea en cantidad, medida y resto («1 ½ tazas de harina» → 1,5 · taza ·
harina) y marca las cantidades que el modo cocina pone en negrita. Las
`unidades` del diccionario de ingredientes tienen que existir aquí: el
validador lo comprueba, junto con que ninguna medida comparta nombre con un
ingrediente o un utensilio.

Con esas equivalencias funciona el ajuste de raciones de cada receta (− / +
junto a «Ingredientes»): `scaleLine` recalcula cada línea, con fracciones de
cocina en tazas y cucharadas (¾ taza) y números redondeados en gramos y
mililitros (375 g), y pone la medida y el nombre en singular o plural.

## Organizador de recetas

Antes de limpiar, `js/organizer.js` mira la lista de ingredientes entera, tal
como llegó, y decide qué es cada línea:

- **Títulos de sección** («Para la salsa:», «FOR THE DOUGH», «— Relleno —»):
  el detalle de la receta agrupa debajo los ingredientes de cada uno. «Para la
  salsa: 2 tomates» se parte en título e ingrediente.
- **Utensilios** («Fuente de horno»): van aparte, como siempre.
- **Pasos que se colaron** («Mezclar todo y hornear 20 minutos.»): pasan al
  final de los pasos.
- **Lo que sobra**: el título de la lista («Ingredientes para 4 personas»),
  viñetas, líneas vacías, secciones sin nada debajo y la misma línea repetida
  en una sección.

No cambia el orden de los ingredientes (en una receta suele ser el de los
pasos) ni el texto de cada línea, que es cosa del limpiador. El traductor
traduce los títulos, con las `secciones` de `data/medidas.json` (masa, relleno,
salsa… con su género) o el nombre de un ingrediente: «For the filling» →
«Para el relleno», «FOR THE CHICKEN» → «PARA EL POLLO», «To serve» → «Para
servir». Un título que no conoce se queda como venía. Guarda lo que
llegó (`ingredientesOriginal`, `pasosOriginal`) y deja en
`ingredientesOrganizados` lo que limpia el limpiador; si cambia
`ORGANIZER_VERSION`, las recetas guardadas se vuelven a organizar al abrirlas.
Pruebas: `node tools/probar-organizador.mjs`.

## Limpiador y traductor de recetas

Toda receta que llega de fuera (TheMealDB, Wikilibros, un enlace importado)
pasa por cuatro pasos, en este orden (`js/pipeline.js`):

1. **Organizador** (`js/organizer.js`): qué es cada línea de la receta.
2. **Limpiador** (`js/cleaner.js`): lee cada línea de ingredientes con los
   tres diccionarios (cantidad, medida, ingrediente y preparación) y la deja
   limpia en su idioma. El medidas.json incluye para eso las
   `preparaciones` (picado, en cubos, rallado, grande…).
3. **Traductor** (`js/translator.js`): solo si la receta está en otro
   idioma que la app. No vuelve a leer el texto: escribe en el otro idioma lo
   que entendió el limpiador (`analyzeLine`). Las medidas se traducen tal
   cual: «1 lb» → «1 libra».
4. **Conversor** (`js/converter.js`): las medidas en el sistema del ajuste
   «Medidas» (Ajustes), métricas por defecto:
   - **Métricas**: onzas, libras y pintas → gramos y mililitros («1 libra de
     carne molida» → «455 g de carne molida»).
   - **Imperiales**: gramos → onzas o libras, mililitros → tazas o
     cucharadas («500 g ground beef» → «1 lb ground beef»).
   - **Originales**: como vengan en la receta.
   Tazas y cucharadas son de los dos sistemas y se quedan. Si la receta ya da
   la cantidad en el otro sistema entre paréntesis («8 ounces (230 grams)»),
   usa la del autor. Las medidas son las estándar (1 lb = 453,6 g). Pruebas:
   `node tools/probar-conversor.mjs`.

La **gramática** (`js/grammar.js`: género, plural, concordancia, orden de
las palabras) no es un paso: es la herramienta con la que escriben el
limpiador, el traductor y el conversor.

- **Otro idioma** (TheMealDB, en inglés, con la app en español): el
  traductor, si el limpiador entendió la línea entera, la escribe en español
  (y el conversor, con el ajuste por defecto, en medidas métricas)
  («1tblsp chopped Onion» → «1 cucharada de cebolla picada», «1 lb Minced
  Beef» → «455 g de carne molida»). Si queda alguna palabra que no entiende,
  traduce solo la medida y deja el ingrediente como venía, para no cambiar
  el significado («1 cucharada de Orange Blossom Water»).
- **Inglés con la app en inglés**: también se reescribe con el diccionario,
  al estilo de las recetas en inglés («1 Large Chopped Onion» → «1 large
  onion, chopped»; «1tblsp Butter» → «1 tbsp butter»). Lo que no entiende
  conserva sus palabras, en minúscula salvo nombres propios (Worcestershire).
- **Español con la app en español**: solo unifica abreviaturas («2 cdas.» →
  «2 cucharadas»), el singular y plural y la forma de los números; respeta
  las palabras del autor («lonchas», «atado», «bote»).
- Títulos («Para el relleno:») y utensilios se dejan igual, salvo que el
  traductor pase los títulos al otro idioma.
- Los pasos no se tocan: son texto libre.

### Cómo lee cada línea

Sigue las mismas etapas que los analizadores de ingredientes conocidos
([ingredient-phrase-tagger](https://github.com/NYTimes/ingredient-phrase-tagger)
del New York Times e
[ingredient-parser](https://ingredient-parser.readthedocs.io/en/latest/explanation/index.html)),
pero con reglas y los diccionarios en vez de un modelo entrenado:

1. **Normalizar** (`NORMALIZE_STEPS`): fracciones (`1½`, `11/2`), rangos
   («1 to 2» → «1-2»), medida doble («75g/3oz» → «75g»), compuestas
   («1 lb 2 oz»), multiplicadas («2 x 400g»), tamaño de lata («1 (12 oz)
   can», «14-ounce can») y «aprox.».
2. **Cantidad y medida** (`parseQuantity` de `measures.js`), con el
   paréntesis que va detrás de la medida («6 tablespoons (85 grams)»).
3. **Etiquetar cada palabra** (`labelTokens`): NAME (ingrediente),
   AMBIGUOUS (palabra que cambia de sentido según el país, como
   «habichuela»: no se traduce), FORM (semillas, hojas, ralladura, en
   polvo…: `formas` en medidas.json), MEASURE (medida detrás del nombre:
   «garlic bulb», «salmon fillet»), SIZE/STATE/PURPOSE/NOTE/PREP (las
   `preparaciones`, según su `tipo`), COMMENT (texto entre paréntesis),
   separadores y relleno. Lo que no encaja es UNKNOWN.
4. **Confianza**: palabras entendidas ÷ palabras con contenido. Solo con
   confianza 1 se reescribe la línea entera; si no, se traduce únicamente la
   medida (o, si la línea está en español, se ordena en español). Cada receta
   guarda en `limpieza` cuántas líneas entendió y la confianza media.
5. **Escribir** (`writeIngredient` de `grammar.js`), en el idioma de la
   receta el limpiador y en el de la app el traductor: concordancia en español («hojas de
   cilantro picadas»), estilo inglés («1 large onion, chopped»), incontables
   sin plural («albahaca», «rice»), medidas métricas en español.

Cada línea limpia o traducida se guarda en memoria (`lineCache`), así que
volver a pintar una receta no repite el trabajo.

El original se guarda en `ingredientesOriginal` y el detalle de la receta
muestra «Ver original» si algo cambió. Si se cambia el idioma de la app, la
receta se vuelve a preparar desde el original (también si cambia
`CLEANER_VERSION`, `TRANSLATOR_VERSION`, `CONVERTER_VERSION` u
`ORGANIZER_VERSION`, o el ajuste de medidas). Las pruebas están en
`tools/probar-limpiador.mjs` (`node tools/probar-limpiador.mjs`): al
arreglar un caso, añade la línea que lo motivó.

Para saber si un cambio mejora el limpiador en general, y no solo en el caso
que lo motivó, `node tools/evaluar-limpiador.mjs` lo mide de tres maneras,
sin depender de ninguna web:

- **Referencia** (`tools/referencia-limpiador.json`): líneas escritas y
  traducidas a mano, en el español de varios países y en el inglés de EE. UU.
  y del Reino Unido. Mide la *cobertura* (cuántas traduce), la *precisión*
  (cuántas de las que traduce están bien: un fallo aquí es lo peor, porque la
  app enseña algo mal con toda seguridad) y que no traduzca las que no debe.
  La respuesta esperada es la correcta, no la que da hoy el limpiador.
- **Ida y vuelta**: cada ingrediente, sinónimo, medida y preparación del
  diccionario va al otro idioma y vuelve. Lo que se va tiene que volver igual;
  así salen las palabras que chocan («fine» → «fino» → «thin») y los rasgos
  que se pierden, y cada cosa nueva del diccionario se prueba sola.
- **Ingredientes de TheMealDB** (`tools/ingredientes-mealdb.json`): la lista
  entera de ingredientes de la fuente de recetas en inglés que usa la app
  (992 nombres). Cada uno, solo, tiene que entenderse y traducirse.

No tiene que dar el 100 %: es una medida. Compara el resultado antes y
después de un cambio.

## Publicar un cambio: subir la versión

Cada archivo CSS y JS se carga con un número de versión (`?v=68`). **En cada
cambio hay que subir ese número en todos los archivos a la vez**, con el mismo
valor:

```sh
sed -i 's/?v=68/?v=69/g' index.html js/*.js
grep -ohE "\?v=[0-9]+" index.html js/*.js | sort | uniq -c   # todas iguales
```

El motivo: el service worker (`sw.js`) sirve los CSS y JS guardados en el
dispositivo según su dirección. Si un archivo cambia pero su `?v=` no, el
iPhone seguirá usando la copia vieja indefinidamente. La página (`index.html`)
siempre se pide primero a internet, así que basta con subir el número para que
el cambio llegue. Al final de Ajustes se ve la versión cargada
("Foodie · versión 68"), útil para comprobarlo en el iPhone.

`sw.js` no lleva versión y no hace falta tocarlo. Los iconos tampoco llevan
`?v=`: para cambiar uno, usa un nombre de archivo nuevo.

## Probar en local

Basta con servir la carpeta con cualquier servidor estático, por ejemplo:

```sh
python -m http.server 8000
```

y abrir http://localhost:8000/. El service worker funciona en `localhost`.
