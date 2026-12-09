/* Hors ligne leger : la coque et les tuiles deja vues. Ce n'est pas un telechargement de
 * region — c'est de quoi traverser un tunnel, un fond de vallee, ou une sortie du reseau
 * Tailscale de quelques minutes.
 *
 * Regle d'airain apprise a la dure : un gestionnaire `fetch` doit TOUJOURS rendre une
 * Response. Une branche qui retombe sur `undefined` ne degrade pas le hors ligne, elle
 * casse la requete — et comme le service worker prend la main en cours de page, c'est la
 * carte entiere qui restait noire sans la moindre erreur a la console. */
/* Renommes avec l'app (Curvyroads, 9 decembre 2026) : l'ancien nom de cache est
 * balaye tout seul au prochain `activate`, qui supprime tout ce qui n'est pas
 * SHELL ou TILES. */
const SHELL = 'curvyroads-shell-v9';
const TILES = 'curvyroads-tuiles-v9';
const FILES = [
  '/moto', '/moto/app.css', '/moto/app.js', '/moto/sinuosite.js', '/moto/marques.js', '/moto/pacenotes.js', '/moto/style.json',
  '/moto/spots.json', '/moto/maplibre-gl.js', '/moto/maplibre-gl.css',
  '/moto/icon-180.png', '/moto/icon-512.png', '/moto/manifest.webmanifest',
];

self.addEventListener('install', (e) => {
  // addAll est tout-ou-rien : un seul fichier manquant et le worker ne s'installe
  // jamais. On met donc en cache piece par piece, sans faire echouer l'installation.
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.all(FILES.map((f) => c.add(f).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const noms = await caches.keys();
    await Promise.all(noms.filter((n) => n !== SHELL && n !== TILES).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

/* Nos propres fichiers : RESEAU D'ABORD, cache en secours.
 *
 * En cache d'abord, une correction poussee sur le serveur pouvait ne jamais atteindre le
 * telephone : l'app continuait de tourner sur la version mise en cache au premier
 * chargement. Ces fichiers pesent quelques dizaines de kilo-octets et viennent du reseau
 * local — les chercher a chaque fois ne coute rien, et le cache garde son role : faire
 * fonctionner l'app hors ligne. */
async function reseauDabord(req, nom) {
  const c = await caches.open(nom);
  try {
    const r = await fetch(req, { cache: 'no-cache' });
    if (r && r.ok) { c.put(req, r.clone()); return r; }
    const hit = await c.match(req);
    return hit || r;
  } catch (e) {
    const hit = await c.match(req);
    return hit || new Response('', { status: 504, statusText: 'hors ligne' });
  }
}

async function cacheDabord(req, nom) {
  const c = await caches.open(nom);
  const hit = await c.match(req);
  if (hit) {
    // on rafraichit en arriere-plan, sans bloquer l'affichage
    fetch(req).then((r) => { if (r && r.ok) c.put(req, r.clone()); }).catch(() => {});
    return hit;
  }
  try {
    const r = await fetch(req);
    if (r && r.ok) c.put(req, r.clone());
    return r;
  } catch (e) {
    return new Response('', { status: 504, statusText: 'hors ligne' });
  }
}

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;             // les calculs d'itineraire sont en POST
  if (u.pathname.startsWith('/moto/api/')) return;    // jamais de cache sur le routage
  if (u.hostname === 'tiles.openfreemap.org') { e.respondWith(cacheDabord(e.request, TILES)); return; }
  if (u.origin === location.origin && u.pathname.startsWith('/moto')) {
    e.respondWith(reseauDabord(e.request, SHELL));
  }
});
