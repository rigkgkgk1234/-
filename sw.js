// 오프라인 캐시: 한 번 접속하면 인터넷 없이도 플레이 가능
const CACHE = 'rune-survivor-v1';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './lib/three-bundle.js',
  './js/abilities.js',
  './js/audio.js',
  './js/batch.js',
  './js/enemies.js',
  './js/fx.js',
  './js/game.js',
  './js/gfx.js',
  './js/icons.js',
  './js/input.js',
  './js/main.js',
  './js/meta.js',
  './js/models.js',
  './js/pickups.js',
  './js/player.js',
  './js/proj.js',
  './js/ui.js',
  './js/util.js',
  './js/weapons.js',
  './js/world.js',
  './fonts/Galmuri11.woff2',
  './fonts/Galmuri11-Bold.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
// 네트워크 우선(최신 버전 반영), 실패하면 캐시
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
