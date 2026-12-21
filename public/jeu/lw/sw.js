/* LIGHT WARS — le gardien hors ligne.
 *
 * Il existe pour DEUX raisons, et la premiere n'est pas la vitesse :
 *
 * 1. sans lui, Android refuse d'installer l'app (« installable » exige un service worker
 *    qui repond aux requetes, en plus du manifeste) ;
 * 2. les modeles pesent 18 Mo. Les laisser au cache du navigateur, c'est les voir
 *    disparaitre au premier menage — et une partie qui commence par un telechargement de
 *    18 Mo sur le Wi-Fi d'un salon, c'est une partie qu'on ne joue pas.
 *
 * Ce qui est mis de cote : UNIQUEMENT `v/` (les modeles) et les icones, qui ne changent
 * jamais. La page, le script et surtout les routes `api/` passent toujours par le
 * reseau : un salon servi depuis un cache afficherait une partie finie hier.
 */
const CAVE = 'lw-modeles-1';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  /* On ne precharge rien : les 18 Mo arrivent a la premiere partie, et il vaut mieux
     que ce soit pendant que l'ecran d'entree est affiche qu'a l'installation. */
  e.waitUntil(caches.open(CAVE));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nom of await caches.keys()) if (nom !== CAVE) await caches.delete(nom);
    await self.clients.claim();
  })());
});

const durable = (url) => /\/v\/[^/]+$/.test(url.pathname) || /icone-\d+\.png$/.test(url.pathname);

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (!durable(url)) return;                 /* page, script, api : toujours le reseau */
  e.respondWith((async () => {
    const cave = await caches.open(CAVE);
    const garde = await cave.match(e.request);
    if (garde) return garde;
    const rep = await fetch(e.request);
    /* une reponse partielle (206) ne se met pas en cache : elle ressortirait tronquee */
    if (rep.ok && rep.status === 200) cave.put(e.request, rep.clone());
    return rep;
  })());
});
