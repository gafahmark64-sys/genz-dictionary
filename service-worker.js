
"use strict";

const CACHE_NAME = "genz-dictionary-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./data/entries.json",
  "./data/categories.json",
  "./data/schema.json",
  "./data/sources.json"
];

// Install: cache the application files.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
      .catch((error) => {
        console.error("GENZ Dictionary installation cache failed:", error);
        throw error;
      })
  );
});

// Activate: remove old application caches.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) =>
              name.startsWith("genz-dictionary-") &&
              name !== CACHE_NAME
            )
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Fetch: use cached files first, then try the network.
self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") {
    return;
  }

  const requestURL = new URL(request.url);

  // Only handle requests from this website.
  if (requestURL.origin !== self.location.origin) {
    return;
  }

  // Do not cache browser navigation requests from other origins.
  event.respondWith(
    caches.match(request)
      .then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }

        return fetch(request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.ok &&
              networkResponse.type === "basic"
            ) {
              const responseCopy = networkResponse.clone();

              caches.open(CACHE_NAME)
                .then((cache) => cache.put(request, responseCopy))
                .catch((error) => {
                  console.warn("Could not cache requested file:", error);
                });
            }

            return networkResponse;
          })
          .catch(() => {
            if (request.mode === "navigate") {
              return caches.match("./index.html");
            }

            return new Response(
              "This content is unavailable offline. Connect to the internet and try again.",
              {
                status: 503,
                statusText: "Offline",
                headers: {
                  "Content-Type": "text/plain; charset=utf-8"
                }
              }
            );
          });
      })
  );
});

// Allow the app to request an update when appropriate.
self.addEventListener("message", (event) => {
  if (event.data && event.data.action === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
