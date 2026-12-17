// Caches the storybook files so repeat visits load fast, with the network as the first choice.
// Bump VERSION when files change so phones pick up the new build.
const VERSION = 'xg26-v13';
const FILES = [
  './', 'index.html', 'css/theme.css', 'css/book.css', 'css/glow.css',
  'src/bridge.js', 'src/core/shell.js', 'src/core/story.js', 'src/core/games.js', 'src/core/decay.js',
  'src/core/store.js', 'src/core/audio.js', 'src/core/input.js', 'src/core/net.js', 'src/core/sync.js', 'src/core/qr.js', 'src/core/cast.js',
  'src/core/table.js', 'src/core/table-rules.js', 'src/art/cookie.js', 'src/art/ornament.js', 'src/art/ornament-traits.js',
  'src/art/kit.js', 'src/art/santa.js', 'src/art/badges.js', 'src/art/jacob3d.js',
  'games/eula/', 'games/eula/index.html',
  'games/santa-after-hours/', 'games/santa-after-hours/index.html', 'games/santa-after-hours/game.js'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // Network first so updates arrive quickly, cache as the offline fallback.
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok) { const copy = response.clone(); caches.open(VERSION).then(c => c.put(event.request, copy)); }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
