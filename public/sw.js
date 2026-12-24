// 발걸음 이야기 — 인터넷이 없어도 화면이 열리게 (기록 자체는 휴대폰 IndexedDB에 저장)
const CACHE = "balgeoum-v20-rotation2";
const SHELL = ["/rotation.js?v=2","/", "/app-status.js?v=20", "/manifest.json?v=20", "/icons/icon-192.png?v=20", "/icons/icon-512.png", "/vendor/fonts/fonts.css?v=20", "/video.js?v=20", "/i18n.js?v=20", "/i18n_en.js?v=20", "/vendor/mp4-muxer.js?v=20",
  ...["mic", "moon", "note", "case", "book", "pin", "play", "pencil", "printer", "house", "feet", "camera"].map(n => `/icons/3d/${n}.png`)];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put("/", c)); return r; }).catch(() => caches.match("/")));
    return;
  }
  // 글꼴·그림: 저장해 둔 것 먼저 (처음 쓴 글꼴 조각도 저장)
  e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
    return r;
  })));
});
