# Banco de pruebas del extractor de recetas

Mide cuántas recetas reales lee bien Foodie a la primera, por formato.

```sh
node tools/extractor/descargar.mjs        # una vez: baja las páginas (por el Worker)
node tools/probar-extractor.mjs           # prueba todo (unos 20 s; la primera vez genera los PDF)
node tools/probar-extractor.mjs sbs-ceviche enlace --detalle   # un caso, con lo que salió
node tools/probar-extractor.mjs okdiario-arepas pdf --crudo    # el texto que le llega al lector
```

- **`casos.json`**: 23 recetas de 18 webs (España, México, Perú, Venezuela, EE. UU., Reino Unido, Australia). De cada una se guardan solo **claves**: el ingrediente principal de cada línea, unas palabras de cada paso, una palabra del nombre y la **basura** que no debe colarse («publicidad», «le puede interesar»…). No se guarda el texto de las webs.
- **`paginas/`** (no se sube al repositorio): las páginas descargadas y sus PDF.
- **Formatos**: `enlace` (la página), `sin datos` (la página sin JSON-LD ni datos internos: prueba el lector de títulos), `texto` (el texto visible de la página, como si se copiara a un `.txt`) y `pdf` (la página guardada como PDF, sin imágenes).
- **Una receta sale bien** si encuentra ≥ 90 % de los ingredientes, ≥ 85 % de sus líneas son ingredientes de verdad, cubre ≥ 80 % de los pasos, acierta el nombre y no cuela basura. Se compara lo que vería el usuario: tras el organizador y el limpiador, en el idioma de la página.
- Al arreglar un fallo, añade aquí la receta que lo motivó.

## Mediciones

| Formato | v229 (partida) | v230 (limpiador y basura) | v232 (nombre y final) | v233 (sin títulos y PDF) |
|---|---|---|---|---|
| enlace | 13/23 (57 %) | 21/23 (91 %) | 21/23 (91 %) | 22/23 (96 %) |
| sin datos | 5/17 (29 %) | 7/17 (41 %) | 7/17 (41 %) | 8/17 (47 %) |
| texto | 0/23 | 0/23 | 13/23 (57 %) | 20/22 (91 %) |
| pdf | 0/23 | 0/23 | 5/23 (22 %) | 13/21 (62 %) |

Desde v233 se **omiten** (no cuentan) los casos en que la receta no está en
ese archivo: Kiwilimón crea el texto con JavaScript (sin él, la página está
vacía) y dos PDF salieron en blanco al imprimirlos (aviso de cookies encima).

v233: páginas con títulos poco claros («Ingredientes (6 arepas medianas)»,
pasos numerados como subtítulos, «Los ingredientes principales son: …» en
una frase); PDF ordenado por posición, con columnas y párrafos unidos, y
hasta 40 páginas (la ficha de un blog va al final).

v230: el limpiador deja las palabras del autor en su idioma; fuera «Paso 1»,
negritas, «2count», anuncios, «Le puede interesar» y créditos; el lector de
títulos prefiere los títulos de verdad y no usa el de la página.

v232: el nombre sale del título de la página (H1) o del título del PDF; se
para al llegar a etiquetas, otras noticias, comentarios o la tabla
nutricional; títulos con algo detrás («Ingredientes 4 personas:»); la
cantidad en su propia línea se une al ingrediente; en un blog, la ficha de
la receta gana al artículo.

Pendiente: en PDF, fichas con datos sueltos (Cookpad, Directo al Paladar) y
recetas partidas en columnas raras; «sin datos» en páginas que solo tienen
la receta en datos estándar.

## Medición de partida (30 de diciembre de 2026, v229)

| Formato | Bien a la primera |
|---|---|
| enlace | 13/23 (57 %) |
| sin datos | 5/17 (29 %) |
| texto | 0/23 (0 %) |
| pdf | 0/23 (0 %) |

Fallos principales encontrados:

1. **El limpiador estropea ingredientes en inglés**: «vegetable stock» → «fine broth», «plain yogurt and naan bread» → «Plain naan yogurt and bread», «peppercorns» → «black peppers», «cinnamon stick» → «bar cinnamon».
2. **Basura en los pasos**: «Paso 1» delante (El Español), asteriscos de Markdown y «2count» (Directo al Paladar), «[Publicidad]» y créditos («Receta cortesía de…», «Recipe and image from…»).
3. **Nombre de la receta en texto y PDF**: se toma la primera línea, que en una página copiada entera es el nombre del sitio o un menú.
4. **El final de la página se cuela** en texto y PDF («Te puede interesar», «Últimas noticias», «Etiquetas»…).
5. **El lector de títulos** no encuentra la receta en 12 de 17 páginas cuando se quitan los datos estándar.
6. **PDF de páginas web**: el texto sale desordenado (columnas, menús); a menudo no encuentra la receta.
