/* Bora Streaming Service Worker - Offline Shell, Catalog SWR & 50MB Poster Cache */
var CACHE_SHELL = "bora-shell-v14";
var CACHE_DATA = "bora-data-v1";
var CACHE_POSTERS = "bora-posters-v1";
var MAX_POSTER_ENTRIES = 1800;

var POSTER_HOSTS = [
  "image.tmdb.org",
  "live.metahub.space",
  "wsrv.nl",
  "i.imgur.com",
  "i.ibb.co"
];

function isPosterRequest(urlObj) {
  if (!urlObj || !urlObj.hostname) return false;
  var host = urlObj.hostname.toLowerCase();
  for (var i = 0; i < POSTER_HOSTS.length; i++) {
    if (host === POSTER_HOSTS[i] || host.indexOf("." + POSTER_HOSTS[i]) !== -1) {
      return true;
    }
  }
  return false;
}

function prunePosterCache() {
  return caches.open(CACHE_POSTERS).then(function (cache) {
    return cache.keys().then(function (keys) {
      if (keys.length <= MAX_POSTER_ENTRIES) return 0;
      var excess = keys.length - MAX_POSTER_ENTRIES + 120;
      var jobs = [];
      for (var i = 0; i < excess && i < keys.length; i++) {
        jobs.push(cache.delete(keys[i]));
      }
      return Promise.all(jobs).then(function () { return excess; });
    });
  }).catch(function () { return 0; });
}

self.addEventListener("install", function (ev) {
  ev.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", function (ev) {
  ev.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        if (name !== CACHE_SHELL && name !== CACHE_DATA && name !== CACHE_POSTERS) {
          return caches.delete(name);
        }
        return Promise.resolve();
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (ev) {
  var req = ev.request;
  if (!req || req.method !== "GET") return;

  var urlObj;
  try {
    urlObj = new URL(req.url);
  } catch (err) {
    return;
  }

  if (urlObj.protocol !== "https:" && urlObj.protocol !== "http:") return;

  if (isPosterRequest(urlObj)) {
    ev.respondWith(
      caches.open(CACHE_POSTERS).then(function (cache) {
        return cache.match(req).then(function (cached) {
          if (cached) return cached;
          return fetch(req).then(function (netRes) {
            if (netRes && (netRes.ok || netRes.type === "opaque")) {
              cache.put(req, netRes.clone()).then(function () {
                if (Math.random() < 0.04) prunePosterCache();
              }).catch(function () {});
            }
            return netRes;
          });
        });
      })
    );
    return;
  }

  if (urlObj.origin !== self.location.origin) return;

  if (urlObj.pathname.indexOf("/data/catalog-full.json") !== -1 || urlObj.pathname.indexOf("data/catalog-full.json") !== -1) {
    ev.respondWith(
      caches.open(CACHE_DATA).then(function (cache) {
        return cache.match(req).then(function (cached) {
          var netFetch = fetch(req).then(function (netRes) {
            if (netRes && netRes.ok) {
              cache.put(req, netRes.clone()).catch(function () {});
            }
            return netRes;
          }).catch(function () { return cached; });
          return cached || netFetch;
        });
      })
    );
    return;
  }

  if (
    /\.(html|css|js|json|png|svg|webp)(\?.*)?$/i.test(urlObj.pathname) ||
    urlObj.pathname === "/" ||
    urlObj.pathname.slice(-1) === "/"
  ) {
    ev.respondWith(
      fetch(req).then(function (netRes) {
        if (netRes && netRes.ok) {
          caches.open(CACHE_SHELL).then(function (cache) {
            cache.put(req, netRes.clone()).catch(function () {});
          });
        }
        return netRes;
      }).catch(function () {
        return caches.match(req);
      })
    );
  }
});

self.addEventListener("message", function (ev) {
  var data = ev.data || {};
  if (data.type === "CLEAR_POSTER_CACHE") {
    caches.delete(CACHE_POSTERS).then(function () {
      if (ev.ports && ev.ports[0]) ev.ports[0].postMessage({ ok: true });
    });
  } else if (data.type === "GET_CACHE_STATS") {
    caches.open(CACHE_POSTERS).then(function (cache) {
      return cache.keys().then(function (keys) {
        if (ev.ports && ev.ports[0]) ev.ports[0].postMessage({ ok: true, count: keys.length });
      });
    }).catch(function () {
      if (ev.ports && ev.ports[0]) ev.ports[0].postMessage({ ok: false, count: 0 });
    });
  }
});
