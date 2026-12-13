const CACHE_NAME = "shanque-kindergarten-v3";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

function getVersionTag(res) {
  if (!res) return "";
  const etag = res.headers.get("etag") || "";
  const lm = res.headers.get("last-modified") || "";
  const cl = res.headers.get("content-length") || "";
  if (etag) return `e:${etag}`;
  if (lm || cl) return `m:${lm}|${cl}`;
  return "";
}

async function revalidateIfChanged(req, cached) {
  try {
    const headRes = await fetch(req.url, { method: "HEAD", cache: "no-store" });
    if (!headRes || !headRes.ok) return;
    const oldTag = getVersionTag(cached);
    const newTag = getVersionTag(headRes);
    if (oldTag && newTag && oldTag === newTag) return;

    const freshRes = await fetch(req.url, { cache: "no-store" });
    if (freshRes && freshRes.ok) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(req, freshRes);
    }
  } catch (_) {}
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_ASSETS.map((asset) =>
            fetch(asset, { cache: "no-store" }).then((res) => {
              if (res && res.ok) return cache.put(asset, res);
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isShell =
    url.pathname.endsWith("/index.html") ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith("/manifest.webmanifest");

  if (isShell) {
    event.respondWith(
      fetch(req.url, { cache: "no-store" })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match("./index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) {
        event.waitUntil(revalidateIfChanged(req, cached));
        return cached;
      }
      return fetch(req.url, { cache: "no-store" })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => {
          if (req.mode === "navigate") {
            return caches.match("./index.html").then(
              (home) =>
                home ||
                new Response(
                  "<!doctype html><meta charset=utf-8><title>离线提示</title><body style='font-family:sans-serif;padding:32px;text-align:center'><h2>当前处于离线状态</h2><p>这一天的课程尚未离线缓存，请联网后再打开，或在首页点击「一键离线缓存全部课程」。</p><p><a href='./index.html'>返回课程目录</a></p></body>",
                  { headers: { "Content-Type": "text/html; charset=utf-8" } }
                )
            );
          }
          return new Response("", { status: 503, statusText: "Offline" });
        });
    })
  );
});
