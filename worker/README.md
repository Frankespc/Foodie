# Intermediario propio para importar recetas (Cloudflare Worker)

Para importar una receta desde un enlace, la app necesita que alguien descargue
la página por ella: el navegador no la deja leer otras webs directamente. Hasta
ahora lo hacían proxies públicos gratuitos, que se caen o limitan el uso. Este
Worker es un intermediario propio en Cloudflare, **gratis** (hasta 100 000
peticiones al día) y solo para Foodie.

Qué hace `foodie-proxy.js`:

- Solo responde a la app (`https://frankespc.github.io`) y, para pruebas, a
  `http://localhost:8765` y a la vista previa (`http://192.168.1.152:8080`). Cualquier otra web, o abrirlo directamente en el
  navegador, recibe **Forbidden**: es lo esperado.
- Solo descarga páginas web públicas (nada de IPs, localhost ni redes internas),
  solo devuelve HTML, como mucho 5 MB y con un límite de 10 segundos.
- **Modo «solo receta»** (la app lo pide con `&solo=receta`): en vez de la
  página entera, devuelve solo los datos de la receta. Medido con páginas
  reales:

  | Página | Entera | Solo receta |
  |---|---|---|
  | BBC Good Food | 553 KB | 6 KB |
  | Allrecipes | 607 KB | 20 KB |
  | Kiwilimón | 1,2 MB | 2 KB |

  Si la página no trae la receta en datos, la devuelve aligerada (sin estilos,
  iconos ni scripts que no la traen) para que la app la lea por sus títulos.
  La app saca exactamente la misma receta de las dos versiones.
- Guarda las páginas en la caché de Cloudflare un día: la segunda vez que
  alguien importa la misma receta, la respuesta es inmediata.
- No reenvía cookies ni datos tuyos. Se identifica honestamente como
  `FoodieRecipeImporter`; si una web no quiere atenderlo, la app usa los
  proxies públicos de respaldo o avisa de que esa web bloquea la lectura.

## Dirección actual

`https://foodie-app.frankmoisesalessandro1.workers.dev/` (publicado con Wrangler desde `worker/`).

## Publicarlo desde la web de Cloudflare (sin instalar nada)

1. Crea una cuenta gratuita en <https://dash.cloudflare.com/sign-up> y entra.
2. En el menú, ve a **Compute (Workers) → Workers & Pages** y pulsa **Create**.
3. Elige **Start with Hello World!**, pon de nombre `foodie-app` y pulsa
   **Deploy**.
4. Pulsa **Edit code**. Borra todo el código de ejemplo y pega el contenido
   completo de [`foodie-proxy.js`](foodie-proxy.js). Pulsa **Deploy**.
5. Copia la dirección del Worker. Es parecida a
   `https://foodie-app.TU-SUBDOMINIO.workers.dev`.

Para comprobarlo, abre en el navegador
`https://foodie-app.TU-SUBDOMINIO.workers.dev/?url=https://example.com`.
Debe responder **Forbidden**: la protección funciona, porque no lo pide la app.

## Alternativa: publicarlo con Wrangler (terminal)

Desde esta carpeta (`worker/`), con Node instalado:

```sh
npx wrangler login     # abre el navegador para entrar en Cloudflare
npx wrangler deploy    # publica foodie-app y muestra su dirección
```

## Conectarlo a la app

En `js/api.js`, pon la dirección en `RECIPE_PROXY_URL` (terminada en `/`):

```js
const RECIPE_PROXY_URL = 'https://foodie-app.TU-SUBDOMINIO.workers.dev/';
```

…y sube el `?v=N` de la app (ver la nota de versiones). Con el Worker
configurado, la app lo usa primero (en modo «solo receta»); los proxies
públicos solo entran si en 1,5 s no ha llegado la receta.

## Probarlo en el ordenador antes de publicarlo

```sh
npx wrangler dev       # lo sirve en http://localhost:8787
```

## Cambiar quién puede usarlo

La lista `ALLOWED_ORIGINS`, al principio de `foodie-proxy.js`, dice desde qué
webs se acepta. Si la app se publica en otra dirección, añádela ahí y vuelve a
publicar el Worker.
