# Intermediario propio para importar recetas (Cloudflare Worker)

Para importar una receta desde un enlace, la app necesita que alguien descargue
la página por ella: el navegador no la deja leer otras webs directamente. Hasta
ahora lo hacían proxies públicos gratuitos, que se caen o limitan el uso. Este
Worker es un intermediario propio en Cloudflare, **gratis** (hasta 100 000
peticiones al día) y solo para Foodie.

Qué hace `foodie-proxy.js`:

- Solo responde a la app (`https://frankespc.github.io`) y, para pruebas, a
  `http://localhost:8765`. Cualquier otra web, o abrirlo directamente en el
  navegador, recibe **Forbidden**: es lo esperado.
- Solo descarga páginas web públicas (nada de IPs, localhost ni redes internas),
  solo devuelve HTML, como mucho 5 MB y con un límite de 10 segundos.
- No reenvía cookies ni datos tuyos. Se identifica honestamente como
  `FoodieRecipeImporter`; si una web no quiere atenderlo, la app usa los
  proxies públicos de respaldo o avisa de que esa web bloquea la lectura.

## Publicarlo desde la web de Cloudflare (sin instalar nada)

1. Crea una cuenta gratuita en <https://dash.cloudflare.com/sign-up> y entra.
2. En el menú, ve a **Compute (Workers) → Workers & Pages** y pulsa **Create**.
3. Elige **Start with Hello World!**, pon de nombre `foodie-proxy` y pulsa
   **Deploy**.
4. Pulsa **Edit code**. Borra todo el código de ejemplo y pega el contenido
   completo de [`foodie-proxy.js`](foodie-proxy.js). Pulsa **Deploy**.
5. Copia la dirección del Worker. Es parecida a
   `https://foodie-proxy.TU-SUBDOMINIO.workers.dev`.

Para comprobarlo, abre en el navegador
`https://foodie-proxy.TU-SUBDOMINIO.workers.dev/?url=https://example.com`.
Debe responder **Forbidden**: la protección funciona, porque no lo pide la app.

## Alternativa: publicarlo con Wrangler (terminal)

Desde esta carpeta (`worker/`), con Node instalado:

```sh
npx wrangler login     # abre el navegador para entrar en Cloudflare
npx wrangler deploy    # publica foodie-proxy y muestra su dirección
```

## Conectarlo a la app

En `js/api.js`, pon la dirección en `RECIPE_PROXY_URL` (terminada en `/`):

```js
const RECIPE_PROXY_URL = 'https://foodie-proxy.TU-SUBDOMINIO.workers.dev/';
```

…y sube el `?v=N` de la app (ver la nota de versiones). Con el Worker
configurado, la app lo usa primero; los proxies públicos solo entran si en
1,5 s no ha llegado la receta.

## Cambiar quién puede usarlo

La lista `ALLOWED_ORIGINS`, al principio de `foodie-proxy.js`, dice desde qué
webs se acepta. Si la app se publica en otra dirección, añádela ahí y vuelve a
publicar el Worker.
