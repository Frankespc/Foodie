// Foodie: guarda los archivos de la app en el iPhone para que abra sin internet.
// Las recetas y Groceries ya están en el dispositivo (IndexedDB / localStorage);
// solo las búsquedas y fotos de internet necesitan conexión.
//
// - La página (index.html): primero la red, para recibir cada versión nueva;
//   sin conexión (o si tarda más de 4 s) se usa la copia guardada.
// - CSS, JS e iconos: llevan ?v=N en la dirección, así que una copia guardada
//   nunca queda vieja: se sirven desde el iPhone y se descargan si faltan.
//   Al guardar una versión nueva se borran las anteriores del mismo archivo.
// - Todo lo de otros dominios (TheMealDB, fotos, proxy) va directo a la red.

const CACHE_NAME = 'foodie-app';
const NAVIGATION_TIMEOUT_MS = 4000;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function sameOrigin(url) {
  return new URL(url, self.location.href).origin === self.location.origin;
}

async function putInCache(request, response) {
  if (!response || !response.ok || response.type === 'opaque') return;
  const cache = await caches.open(CACHE_NAME);
  const url = new URL(request.url || request, self.location.href);
  // Quitar versiones anteriores del mismo archivo (otro ?v=)
  const keys = await cache.keys();
  await Promise.all(keys.map((key) => {
    const k = new URL(key.url);
    return k.pathname === url.pathname && k.search !== url.search ? cache.delete(key) : null;
  }));
  await cache.put(url.href, response);
}

// La página nueva se guarda siempre que llega, aunque llegue tarde: si tardó
// más de 4 s se muestra la copia guardada, pero la próxima vez ya se abre
// la versión nueva. Sin copia guardada (primera visita), se espera a la red
// en lugar de fallar.
//
// cache: 'no-cache' pregunta siempre a GitHub Pages si la página cambió. Sin
// esto, el navegador reutilizaba su propia copia durante 10 minutos
// (Cache-Control: max-age=600) y una versión nueva, o un arreglo, tardaba
// ese rato en llegar. Si no cambió, GitHub responde «304» y apenas gasta
// datos. redirect: 'manual', como la petición original de la página: una
// redirección se le entrega al navegador tal cual.
async function networkFirstPage(event) {
  const network = fetch(event.request.url, {
    cache: 'no-cache',
    redirect: 'manual',
    credentials: 'same-origin'
  }).then(async (response) => {
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put('./', response.clone());
    }
    return response;
  });
  // Mantiene vivo el service worker hasta guardar la página.
  event.waitUntil(network.catch(() => {}));

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), NAVIGATION_TIMEOUT_MS);
  });
  try {
    return await Promise.race([network, timeout]);
  } catch {
    const cached = await caches.match('./', { cacheName: CACHE_NAME });
    if (cached) return cached;
    return network;
  } finally {
    clearTimeout(timer);
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request.url);
  if (cached) return cached;
  const response = await fetch(request);
  await putInCache(request, response.clone());
  return response;
}

// Fotos de ingredientes (TheMealDB): se guardan aparte la primera vez que se
// ven, para que después salgan sin internet. Solo respuestas CORS completas
// (las <img> llevan crossorigin), nunca opacas.
const PHOTO_CACHE = 'foodie-fotos';
const PHOTO_PREFIX = 'https://www.themealdb.com/images/ingredients/';

async function photoFirst(request) {
  const cache = await caches.open(PHOTO_CACHE);
  const cached = await cache.match(request.url);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type !== 'opaque') await cache.put(request.url, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'GET' && request.url.startsWith(PHOTO_PREFIX)) {
    event.respondWith(photoFirst(request));
    return;
  }
  if (request.method !== 'GET' || !sameOrigin(request.url)) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(event));
    return;
  }
  event.respondWith(cacheFirst(request));
});

// La página avisa de los archivos que ya cargó antes de que este service
// worker existiera, para guardarlos también (la primera visita).
self.addEventListener('message', (event) => {
  const urls = event.data?.type === 'cache-urls' ? event.data.urls : null;
  if (!Array.isArray(urls)) return;
  // La página siempre se guarda con la dirección de la app (./)
  const pageUrl = new URL('./', self.registration.scope).href;
  const list = [pageUrl, ...urls.filter((u) => sameOrigin(u) && !/\/(index\.html)?([?#].*)?$/.test(new URL(u).pathname + new URL(u).search))];
  event.waitUntil(Promise.all(list.map(async (u) => {
    try {
      if (await caches.match(u)) return;
      const response = await fetch(u);
      await putInCache(u, response);
    } catch {
      // Sin conexión ahora: se guardará en la próxima visita.
    }
  })));
});
