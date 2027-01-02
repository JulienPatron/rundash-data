// Service worker — coquille hors ligne de la PWA (ADR-039).
//
// Deux régimes délibérément différents :
//   - `index.html`, `data.json` et `status.json` : RÉSEAU D'ABORD, cache en
//     secours. Une page d'entraînement servie depuis le cache sans le dire
//     serait exactement le « cache muet » que le projet s'interdit — le
//     contenu affiche de toute façon l'âge réel de la donnée (`freshness`).
//   - le reste (icônes, manifest) : cache d'abord, ça ne change jamais.
//
// `data.json` est venu s'ajouter avec ADR-057 : les données ne sont plus
// embarquées dans `index.html`, la coquille va les chercher au chargement.
// Sans cette ligne, la PWA hors ligne afficherait une coquille vide.
//
// Pas de préchargement agressif, pas de stratégie de purge savante : un
// utilisateur, un site de cinq fichiers.

const CACHE = "coach-v2"; // v2 : coquille sans données (ADR-057)
const SHELL = [
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  const fraisDAbord =
    url.pathname.endsWith("status.json") ||
    url.pathname.endsWith("data.json") ||
    url.pathname.endsWith("index.html") ||
    url.pathname === "/" ||
    url.pathname.endsWith("/");

  if (fraisDAbord) {
    event.respondWith(
      // `no-cache` : l'hôte annonce 10 min de cache, on revalide à chaque
      // ouverture pour qu'une nouvelle version s'affiche tout de suite.
      fetch(event.request, { cache: "no-cache" })
        .then((reponse) => {
          const copie = reponse.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copie));
          return reponse;
        })
        .catch(() => caches.match(event.request)),
    );
  } else {
    event.respondWith(
      caches.match(event.request).then((r) => r || fetch(event.request)),
    );
  }
});
