
const CACHE_NAME = "genz-dictionary-v3";

const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./data/entries.json",
  "./icons/icon-192-1.png",
  "./icons/icon-512-1.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_FILES))
  );

  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key =>
            key.startsWith("genz-dictionary-") &&
            key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      )
    )
  );

  self.clients.claim();
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  if (url.origin !== self.location.origin) return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.match("./index.html")
      )
    );

    return;
  }

  // Get the newest dictionary data while online.
  // Use the saved copy when offline.
  if (url.pathname.endsWith("/data/entries.json")) {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          if (response.ok) {
            return caches.open(CACHE_NAME).then(cache =>
              cache.put(event.request, response.clone())
                .then(() => response)
            );
          }

          return response;
        })
        .catch(() => caches.match(event.request))
    );

    return;
  }

  // Other files use the cache-first approach.
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;

      return fetch(event.request).then(response => {
        if (response.ok) {
          const copy = response.clone();

          caches.open(CACHE_NAME).then(cache =>
            cache.put(event.request, copy)
          );
        }

        return response;
      });
    })
  );
});
