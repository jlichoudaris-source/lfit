/* Offline service worker for L-Fit.
   To push an update to everyone's phone, change VERSION and upload this file
   with the changed ones. (tool/build_web_site.dart does this for you.) */
const VERSION = '2026-12-03-18-45-54';
const PREFIX = 'lfit-';
const CACHE = PREFIX + VERSION;

// Every file in the site. Filled in by tool/build_web_site.dart.
const FILES = [
  "assets/AssetManifest.bin",
  "assets/AssetManifest.bin.json",
  "assets/FontManifest.json",
  "assets/NOTICES",
  "assets/assets/data/training-data.json",
  "assets/assets/fonts/Roboto-Black.ttf",
  "assets/assets/fonts/Roboto-Bold.ttf",
  "assets/assets/fonts/Roboto-Medium.ttf",
  "assets/assets/fonts/Roboto-Regular.ttf",
  "assets/fonts/MaterialIcons-Regular.otf",
  "assets/shaders/ink_sparkle.frag",
  "assets/shaders/stretch_effect.frag",
  "lib/canvaskit/canvaskit.js",
  "lib/canvaskit/canvaskit.wasm",
  "flutter_bootstrap.js",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "index.html",
  "lib/sqflite_sw.js",
  "lib/sqlite3.wasm",
  "main.dart.js",
  "manifest.webmanifest",
];
// The app can get these from a CDN, so a missing one must not block install.
const OPTIONAL = (f) => f.startsWith('lib/canvaskit/');
const CDN_HOSTS = ['www.gstatic.com', 'fonts.gstatic.com'];

async function saveMissing(cache) {
  const save = async (file) => {
    if (await cache.match(file)) return;
    // no-cache: always check with the server, so an old copy is never saved.
    await cache.add(new Request(file, { cache: 'no-cache' }));
  };
  await Promise.all(
    FILES.map((f) => (OPTIONAL(f) ? save(f).catch(() => {}) : save(f))),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await saveMissing(await caches.open(CACHE));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Other apps on the same github.io address share this storage, so only
    // ever remove our own old versions.
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE)
        .map((k) => caches.delete(k)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // The page: network first, so updates arrive; saved copy when offline.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(request);
        if (fresh.ok) {
          const copy = fresh.clone();
          // Also repairs the saved files if something cleared them.
          event.waitUntil(
            cache.put('index.html', copy).then(() => saveMissing(cache))
              .catch(() => {}),
          );
          return fresh;
        }
        return (await cache.match('index.html')) || fresh;
      } catch (_) {
        return (await cache.match('index.html')) || Response.error();
      }
    })());
    return;
  }

  // Everything else: saved copy first, then network (and keep a copy).
  if (url.origin !== location.origin && !CDN_HOSTS.includes(url.hostname)) {
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok) {
      event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
    }
    return response;
  })());
});
