// Offline support for coopertenney.org/frame: the app files and recently shown photos load from cache when the
// Wi-Fi drops, so the frame keeps cycling what it already has.
const SHELL_CACHE = "frame-shell-v1";
const MEDIA_CACHE = "frame-media-v1";
const MEDIA_MAX = 400; // photos/thumbs kept for offline (each ~0.3-1 MB)
const SHELL = ["./", "./index.html", "./common.js", "./renderer.js", "./manifest.webmanifest",
               "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
const MEDIA_PATH = "/storage/v1/object/public/frame_media/";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("frame-") && k !== SHELL_CACHE && k !== MEDIA_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

let trimming = false;
async function trim() {
  if (trimming) return; trimming = true;
  try {
    const c = await caches.open(MEDIA_CACHE), keys = await c.keys();
    for (let i = 0; i < keys.length - MEDIA_MAX; i++) await c.delete(keys[i]); // oldest first
  } finally { trimming = false; }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Photos, thumbnails and posters: UUID paths never change, so cache-first. Videos stream from the network
  // (Safari uses range requests for video, which a cache can't answer well).
  if (url.pathname.includes(MEDIA_PATH)) {
    if (/\.(mp4|mov)$/i.test(url.pathname)) return;
    e.respondWith(caches.open(MEDIA_CACHE).then(async (c) => {
      const hit = await c.match(url.href);
      if (hit) return hit;
      const res = await fetch(url.href, { mode: "cors", credentials: "omit" });
      if (res.ok) { await c.put(url.href, res.clone()); trim(); }
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;            // API calls and CDN scripts go straight to the network
  if (!url.pathname.startsWith(new URL("./", self.registration.scope).pathname)) return;

  // App files: network first so updates arrive, cached copy when offline.
  const net = req.mode === "navigate" ? fetch(req.url, { cache: "no-cache" }) : fetch(req, { cache: "no-cache" });
  e.respondWith(net.then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(SHELL_CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || Response.error())));
});
