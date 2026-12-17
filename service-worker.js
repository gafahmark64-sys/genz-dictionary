
"use strict";

/* =========================================
   GENZ DICTIONARY — SERVICE WORKER
   Version: 1.2.0
   Network-first updates + offline fallback
   ========================================= */

const CACHE_NAME = "genz-dictionary-v1.2.0";

const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./splash-screen.png",
  "./icons/icon-192-1.png",
  "./icons/icon-512-1.png",
  "./data/entries.json",
  "./data/categories.json",
  "./data/schema.json",
  "./data/sources.json"
];

/* INSTALL */

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      const results = await Promise.allSettled(
        APP_SHELL.map(async (path) => {
          const url = new URL(path, self.registration.scope);
          const response = await fetch(url, { cache: "reload" });

          if (!response.ok) {
            throw new Error(`Failed to cache ${path}: ${response.status}`);
          }

          await cache.put(url, response);
        })
      );

      results.forEach((result, index) => {
        if (result.status === "rejected") {
          console.warn(
            "GENZ Dictionary: Could not cache:",
            APP_SHELL[index],
            result.reason
          );
        }
      });

      await self.skipWaiting();
    })()
  );
});

/* ACTIVATE */

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter((name) =>
            name.startsWith("genz-dictionary-") &&
            name !== CACHE_NAME
          )
          .map((name) => caches.delete(name))
      );

      await self.clients.claim();
    })()
  );
});

/* FETCH */

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const requestURL = new URL(request.url);
  const scopeURL = new URL(self.registration.scope);

  if (
    requestURL.origin !== scopeURL.origin ||
    !requestURL.pathname.startsWith(scopeURL.pathname)
  ) {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const networkResponse = await fetch(request, {
          cache: "no-store"
        });

        if (
          networkResponse &&
          networkResponse.ok &&
          networkResponse.type === "basic"
        ) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, networkResponse.clone());
        }

        return networkResponse;

      } catch (error) {
        const cachedResponse = await caches.match(request);

        if (cachedResponse) return cachedResponse;

        if (request.mode === "navigate") {
          const offlinePage = await caches.match(
            new URL("./index.html", self.registration.scope)
          );

          if (offlinePage) return offlinePage;
        }

        return new Response(
          "This content is unavailable offline. Please reconnect and try again.",
          {
            status: 503,
            statusText: "Offline",
            headers: {
              "Content-Type": "text/plain; charset=utf-8"
            }
          }
        );
      }
    })()
  );
});

/* MESSAGES */

self.addEventListener("message", (event) => {
  if (
    event.data &&
    event.data.action === "SKIP_WAITING"
  ) {
    self.skipWaiting();
  }
});
