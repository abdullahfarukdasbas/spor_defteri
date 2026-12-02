// İnternetsiz ve zayıf internette hızlı açılış: uygulama dosyaları önbelleğe alınır.
// Strateji: stale-while-revalidate. Önbellekte varsa ANINDA o döner (ağ beklenmez), aynı anda arka
// planda ağdan güncelleyip önbelleğe yazılır; yeni sürüm bir sonraki açılışta devreye girer.
// Önbellekte yoksa ağdan alınır.
const CACHE = 'spor-defteri-v4';
const ASSETS = ['./', './index.html', './styles.css', './exercises.js', './config.js', './app.js', './sync.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  // cache: 'reload' → tarayıcının eski HTTP önbelleğini atla, her zaman taze dosyayı al
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = (await cache.match(req, { ignoreSearch: true }))
      || (req.mode === 'navigate' ? await cache.match('./index.html') : undefined);
    const update = fetch(req).then(res => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    if (cached) {
      e.waitUntil(update.catch(() => {})); // arka planda güncelle, hata olursa sessiz geç
      return cached;
    }
    return update;
  })());
});
