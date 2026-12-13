// 오프라인 캐시: 한 번 접속하면 인터넷 없이도 플레이할 수 있습니다.
const CACHE = 'ashnames-v24';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/art.js',
  './js/audio.js',
  './js/battle.js',
  './js/battle_core.js',
  './js/bg.js',
  './js/data/battle.js',
  './js/data/endings.js',
  './js/data/looks.js',
  './js/data/scenes.js',
  './js/explore.js',
  './js/icons.js',
  './js/input.js',
  './js/levelup.js',
  './js/main.js',
  './js/script.js',
  './js/stage.js',
  './js/state.js',
  './js/story/ch0.js',
  './js/story/ch1.js',
  './js/story/ch2.js',
  './js/story/ch3.js',
  './js/story/ch4.js',
  './js/story/ch5.js',
  './js/story/endings.js',
  './js/story/index.js',
  './js/ui.js',
  './js/util.js',
  './js/vm.js',
  './js/voice.js',
  './fonts/Galmuri11.woff2',
  './fonts/Galmuri11-Bold.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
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
