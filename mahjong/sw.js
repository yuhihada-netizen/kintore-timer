// 麻雀コーチ専用。通信できる時は最新、できない時は保存分を使う
const C = "mahjong-coach-v10";
const F = ["./", "index.html", "style.css", "icon.svg", "manifest.webmanifest", "vendor/anthropic.js", ...["ui", "tiles", "shanten", "score", "game", "view", "advisor", "explain", "bot", "ai", "tileart", "store", "cloud", "review", "flow", "keep", "rivals", "whatif"].map((x) => "js/" + x + ".js")];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(F))); self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("mahjong-coach-") && x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(C).then((x) => x.put(e.request, c))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
