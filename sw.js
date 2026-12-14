/*
  CHAKULA RESCUE service worker.
  It makes the app installable and lets it open without internet.

  - The page itself (index.html): network first, so phones get your newest version when online,
    and the saved copy when offline.
  - Icons, manifest, sql.js (the in-browser database) and the fonts: cache first, so they load fast and offline.
  - The AI server (the Colab tunnel) is never cached: it always goes straight to the network.

  When you change index.html or any other file, change VERSION below (v1 → v2 …).
  That makes every phone throw away the old copies and save the new ones.
*/
const VERSION = "chakula-v1";

// Saved when the app is installed. If any one of these fails to download, installation is retried later.
const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.js",
  "https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.wasm",
];

// Other websites whose files may be saved as they are used (the fonts)
const CACHE_HOSTS = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())          // use the new version straight away
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== VERSION).map((n) => caches.delete(n))))   // delete old versions
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;                  // AI chat requests are POST: leave them alone
  const url = new URL(request.url);
  const sameSite = url.origin === self.location.origin;

  // The page: network first, saved copy when offline. ignoreSearch so ?server=... links still open offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((reply) => {
          if (reply.ok) { const copy = reply.clone(); caches.open(VERSION).then((c) => c.put("./index.html", copy)); }
          return reply;
        })
        .catch(() => caches.match("./index.html").then((saved) => saved || caches.match("./")))
    );
    return;
  }

  // Only the app's own files and the CDN/font hosts are cached. Everything else (the AI tunnel's /api/tags …) goes to the network.
  if (!sameSite && !CACHE_HOSTS.includes(url.hostname)) return;
  if (sameSite && url.pathname.includes("/api/")) return;

  // Files: cache first, then the network (and save what comes back for next time)
  event.respondWith(
    caches.match(request, { ignoreSearch: sameSite }).then((saved) => {
      if (saved) return saved;
      return fetch(request).then((reply) => {
        if (reply.ok || reply.type === "opaque") {
          const copy = reply.clone();
          caches.open(VERSION).then((c) => c.put(request, copy));
        }
        return reply;
      });
    })
  );
});
