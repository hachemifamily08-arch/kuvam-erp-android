// Service worker de Kuvam ERP : permet d'ouvrir l'application sans réseau.
// - Fichiers de l'application (/assets/...) : gardés en cache (leur nom change à chaque version).
// - Pages : réseau d'abord, sinon la dernière version gardée.
// - Les données ne passent pas par ici : Firestore gère son propre cache hors ligne.

const CACHE = "kuvam-erp-v4";
const SHELL = ["/", "/index.html", "/patron.html", "/ouvrier.html", "/icon.svg", "/manifest.webmanifest", "/patron.webmanifest", "/ouvrier.webmanifest", "/__/firebase/init.json"];

/** Page HTML à servir selon l'application (ERP, Patron, Atelier). */
const pageFor = (path) => (path === "/patron" || path.startsWith("/patron/") ? "/patron.html" : path === "/ouvrier" || path.startsWith("/ouvrier/") ? "/ouvrier.html" : "/index.html");

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase, Google : jamais intercepté

  // Fichiers versionnés : cache d'abord
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  // Pages et configuration : réseau d'abord, cache en secours
  if (req.mode === "navigate" || url.pathname === "/__/firebase/init.json" || SHELL.includes(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req.mode === "navigate" ? pageFor(url.pathname) : req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req.mode === "navigate" ? pageFor(url.pathname) : req).then((hit) => hit || caches.match("/index.html"))),
    );
  }
});

// Toucher une notification : ouvrir (ou ramener devant) l'application.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c) return c.focus();
      return self.clients.openWindow(url);
    }),
  );
});
