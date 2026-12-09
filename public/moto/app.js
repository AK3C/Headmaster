/* Curvyroads — navigation moto. Servie par phone_director sur /moto.
 *
 * Deux partis pris structurants :
 *  1. la carte occupe tout l'ecran et reste libre ; l'interface est un panneau flottant
 *     en haut a gauche, jamais une feuille qui mange le bas ;
 *  2. un routeur ne connait pas la notion de virage. On lui demande seulement d'eviter
 *     voies rapides et peages, puis on MESURE le trace rendu (sinuosite.js).
 */
'use strict';

const $ = (s) => document.querySelector(s);
const API = '/moto/api';
const { dist, sinuosite, decodePolyline } = Sin;

const MODES = {
  rapide:  { label: 'Rapide',           opts: { use_highways: 1, use_tolls: 0 } },
  calme:   { label: 'Sans voie rapide', opts: { use_highways: 0, use_tolls: 0 } },
  virages: { label: 'Virages',          opts: { use_highways: 0, use_tolls: 0,
                                                use_living_streets: 0.2 } },
};
// Couleurs systeme Apple, celles-la memes que Plans emploie pour ses categories.
// Les parkings 2RM ne sont plus affiches : ils noyaient la carte (774 points sur 1136
// autour de Paris) pour un service que la bleue et l'indigo rendaient deja confus.
const GENRES = { vue: '#FFD60A', eau: '#64D2FF', pont: '#ECEFF4',
                 moto: '#FF375F', essence: '#5E5CE6',
                 concess: '#FF375F', dafy: '#E2001A' };

/* Les concessions portent la couleur de leur marque et ses initiales.
 *
 * Pas le vrai logo : ce sont des marques deposees, et aucune ne tiendrait lisible dans
 * vingt pixels. La couleur de marque plus deux lettres se reconnaissent d'un coup d'oeil
 * au guidon, ce qu'un logo reduit ne ferait pas. */
const MARQUES = {
  honda:   ['#E60012', 'HO'], yamaha:   ['#0B3B8C', 'YA'], suzuki:  ['#0033A0', 'SU'],
  kawasaki:['#4BA820', 'KA'], bmw:      ['#0066B1', 'BM'], ducati:  ['#CC0000', 'DU'],
  ktm:     ['#FF6600', 'KT'], triumph:  ['#4A4A4F', 'TR'], harley:  ['#F26722', 'HD'],
  aprilia: ['#A6192E', 'AP'], piaggio:  ['#005CA9', 'PI'], guzzi:   ['#7A7A7A', 'MG'],
  enfield: ['#1E5631', 'RE'], husqvarna:['#003F6C', 'HQ'], mv:      ['#B01116', 'MV'],
  benelli: ['#0F8A3C', 'BE'], indian:   ['#B8292F', 'IN'], zontes:  ['#D81E05', 'ZO'],
  cfmoto:  ['#004B8D', 'CF'], voge:     ['#1B6AC9', 'VO'], vespa:   ['#00A0A0', 'VE'],
};

const S = {
  mode: 'virages', dirt: false, poi: true, spots: false,
  me: null, pts: [], routes: [], sel: 0,
  guiding: false, wake: null, watch: null, taken: 0, spoken: new Set(),
  cible: null,            // ou envoyer le prochain resultat de recherche
  pick: null, marqueurs: [],
  decor: [], decorAt: null,  // routes voisines pour les notes de rallye
  /* Deux choses distinctes, et les confondre coutait une panne : `modeNotes` est la
   * PREFERENCE — les notes de rallye sont le mode de guidage par defaut, c'est
   * l'affichage pense pour le guidon — tandis que `pacenotes` dit seulement si les notes
   * sont a l'ecran EN CE MOMENT. `stopNav` remettait `pacenotes` a faux, ce qui effacait
   * la preference : des le deuxieme trajet on partait sur la carte, sans ceremonie. */
  modeNotes: true, pacenotes: false, ceremonie: false,
};

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function toast(msg, ms = 3200) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

async function post(path, body) {
  const r = await fetch(API + path, { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || ('erreur ' + r.status));
  return j;
}
async function get(path) {
  const r = await fetch(API + path);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || ('erreur ' + r.status));
  return j;
}


/* LES PASTILLES DE LIEUX, a la facon de Plans : un disque colore, un liseré clair, un
 * pictogramme blanc. Elles sont fabriquees a la volee en SVG puis enregistrees comme
 * images de carte — pas de planche de sprites a maintenir, et le dessin reste net a
 * toutes les densites d'ecran (`pixelRatio: 2`). */
const PICTOS = {
  // un oeil : ce qu'on vient voir
  vue: '<path d="M8.5 20c3.5-5.5 19.5-5.5 23 0-3.5 5.5-19.5 5.5-23 0z" fill="none" '
     + 'stroke="%E%" stroke-width="2.4"/><circle cx="20" cy="20" r="3.1" fill="%E%"/>',
  // une goutte
  eau: '<path d="M20 10.5s6.8 7.6 6.8 11.8a6.8 6.8 0 1 1-13.6 0c0-4.2 6.8-11.8 6.8-11.8z" fill="%E%"/>',
  /* Un pont suspendu, et non l'arche de la premiere version : l'arche sur son tablier
   * se lisait comme un dome, ou comme un tunnel. Le cable, les deux pylones et le
   * tablier ne ressemblent a rien d'autre. */
  pont: '<path d="M6 27h28" stroke="%E%" stroke-width="2.4" stroke-linecap="round"/>'
      + '<path d="M13 27V12M27 27V12" stroke="%E%" stroke-width="2.2" stroke-linecap="round"/>'
      + '<path d="M6 21 13 12.5Q20 23 27 12.5L34 21" fill="none" stroke="%E%" '
      + 'stroke-width="2" stroke-linejoin="round"/>'
      + '<path d="M17 27v-6.4M23 27v-6.4" stroke="%E%" stroke-width="1.5"/>',
  // filet : une concession dont la marque n'est ni connue ni dessinee
  concess: '<path d="M26.8 11.2a5.6 5.6 0 0 0-6.7 7.1l-8.9 8.9a2.5 2.5 0 0 0 3.5 3.5l8.9-8.9'
         + 'a5.6 5.6 0 0 0 7.1-6.7l-3.6 3.6-3.3-.9-.9-3.3z" fill="%E%"/>',
  parking: '<text x="20" y="27.6" font-size="19" font-weight="700" text-anchor="middle" '
         + 'fill="%E%" font-family="-apple-system,Helvetica,Arial">P</text>',
  /* Dafy : l'aile et le mot, en blanc sur le rouge de l'enseigne. Logo fourni par
   * Antoine — il n'existe nulle part en libre, et dafy-moto.com refuse cette machine
   * (403 sur l'adresse IP, comme Waze). L'aile seule suffit a reconnaitre la marque
   * quand la pastille est petite ; le mot prend le relais des qu'elle grandit. */
  dafy: '<path d="M5.5 11.4Q20 7.4 34.5 11.4L34.5 13.2Q20 9.4 5.5 13.2Z" fill="%E%"/>'
      + '<path d="M12.4 12.2H27.6L20 22.2Z" fill="%E%"/>'
      + '<path d="M13.8 14.3H26.2L25.3 15.5H14.7Z" fill="#E2001A"/>'
      + '<path d="M15.6 16.7H24.4L23.4 17.9H16.6Z" fill="#E2001A"/>'
      + '<text x="20" y="31.2" font-size="12.4" font-weight="700" font-style="italic"'
      + ' text-anchor="middle" fill="%E%"'
      + ' font-family="-apple-system,Helvetica Neue,Helvetica,Arial">Dafy</text>',
  // une cle plate
  moto: '<path d="M26.8 11.2a5.6 5.6 0 0 0-6.7 7.1l-8.9 8.9a2.5 2.5 0 0 0 3.5 3.5l8.9-8.9'
      + 'a5.6 5.6 0 0 0 7.1-6.7l-3.6 3.6-3.3-.9-.9-3.3z" fill="%E%"/>',
  // une pompe
  essence: '<path d="M13.5 11.5h8.2a1.6 1.6 0 0 1 1.6 1.6v16.4h-11.4V13.1a1.6 1.6 0 0 1 1.6-1.6z" '
         + 'fill="%E%"/><path d="M13.8 14.4h7.6v3.6h-7.6z" fill="#FF9F0A" opacity=".0"/>'
         + '<path d="M25.3 16.2h1.9a2 2 0 0 1 2 2v6.1a1.6 1.6 0 0 0 3.2 0v-4.9" fill="none" '
         + 'stroke="%E%" stroke-width="2.1" stroke-linecap="round"/>',
};

/* L'encre du pictogramme suit la clarte de la pastille : trois des cinq couleurs sont
 * claires, un pictogramme blanc y serait invisible. */
function encreSur(hex) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.62 ? '#17352B' : '#FFFFFF';
}

/* La goutte d'une concession : fond a la couleur de la marque, contour blanc, logo en
 * blanc par-dessus — la meme grammaire que les autres pastilles, pour qu'on reconnaisse
 * la marque a la couleur avant meme de distinguer le logo.
 *
 * Les logos couleur sont ramenes a deux tons a la fabrication (voir marques.js) : le
 * trait passe en blanc, les reserves prennent la couleur du fond. Sans ce traitement,
 * les lettres evidees d'un Harley-Davidson se refermaient en pate blanche. */
function svgIcone(genre, marque) {
  const M = (typeof MARQUES_LOGOS !== 'undefined') ? MARQUES_LOGOS : {};
  const m = marque ? M[marque] : null;
  const forme = (fond) =>
    '<ellipse cx="20" cy="47" rx="6" ry="2.2" fill="rgba(0,0,0,.35)"/>'
    + '<path d="M20 2C11.2 2 4 9.2 4 18c0 11.5 16 28 16 28s16-16.5 16-28C36 9.2 28.8 2 20 2z" '
    + 'fill="' + fond + '" stroke="#ECEFF4" stroke-width="2.2"/>';

  if (m) {
    const dedans = (() => {
      if (m.mono || m.svg) {
        const [x, y, w, h] = m.vb;
        const k = Math.min(25 / w, 18 / h);           // fenetre utile, genereuse
        const tx = 20 - (x + w / 2) * k, ty = 18 - (y + h / 2) * k;
        const corps = m.mono
          ? m.mono.map((d) => '<path d="' + d + '" fill="#FFFFFF"/>').join('')
          : m.svg.split('%FG%').join('#FFFFFF').split('%BG%').join(m.c);
        return '<g transform="translate(' + tx.toFixed(2) + ',' + ty.toFixed(2)
             + ') scale(' + k.toFixed(4) + ')">' + corps + '</g>';
      }
      return '<text x="20" y="24" font-size="15.5" font-weight="700" text-anchor="middle"'
           + ' fill="#FFFFFF" font-family="-apple-system,Helvetica,Arial">' + m.i + '</text>';
    })();
    return '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="50" viewBox="0 0 40 50">'
      + forme(m.c) + dedans + '</svg>';
  }

  const c = GENRES[genre] || '#ECEFF4';
  const encre = encreSur(c);
  const pic = '<g transform="translate(0,-2.2) scale(0.86) translate(3.2,2.8)">'
    + (PICTOS[genre] || '').split('%E%').join(encre) + '</g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="50" viewBox="0 0 40 50">'
    + forme(c) + pic + '</svg>';
}

function poseIcone(id) {
  if (map.hasImage(id)) return Promise.resolve();
  const bouts = id.replace(/^ico-/, '').split('-');
  const genre = bouts[0], marque = bouts[1] || null;
  /* Gravees en 200x250 et declarees a `pixelRatio: 10` : la pastille occupe toujours
   * 20 px a l'ecran, mais l'image en contient dix fois plus. En 40x50 a `pixelRatio: 2`,
   * MapLibre n'avait que 40 pixels de large a etirer : des le zoom 16, ou la pastille
   * passe a 65 px, elle etait agrandie trois fois et devenait floue. */
  const grave = (svg) => svg.replace('width="40" height="50"', 'width="200" height="250"');
  return new Promise((ok) => {
    const img = new Image(200, 250);
    img.onload = () => { try { map.addImage(id, img, { pixelRatio: 10 }); } catch (e) {} ok(); };
    /* Repli : si le dessin d'une marque echoue, on enregistre quand meme la pastille du
     * genre sous ce nom. Sans cela MapLibre n'a pas d'image, et le lieu disparait
     * purement et simplement de la carte au lieu d'y figurer sans son logo. */
    img.onerror = () => {
      const sec = new Image(200, 250);
      sec.onload = () => { try { map.addImage(id, sec, { pixelRatio: 10 }); } catch (e) {} ok(); };
      sec.onerror = () => ok();
      sec.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(grave(svgIcone(genre, null)));
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(grave(svgIcone(genre, marque)));
  });
}
/* ---------- carte ---------- */
const map = new maplibregl.Map({
  container: 'map', style: '/moto/style.json',
  center: [2.3636, 48.7939], zoom: 10, attributionControl: { compact: true },
});
map.on('error', (e) => console.warn('carte', e && e.error));
// Filet de securite : si une pastille manque au moment du rendu, on la fabrique alors.
map.on('styleimagemissing', (e) => {
  if (e.id && e.id.indexOf('ico-') === 0) poseIcone(e.id);
});
window.addEventListener('resize', () => map.resize());
window.addEventListener('orientationchange', () => setTimeout(() => map.resize(), 250));
if (window.ResizeObserver) new ResizeObserver(() => map.resize()).observe($('#map'));

let demarre = false;

/* `load` n'arrive qu'une fois les premieres TUILES rendues. Sur un reseau lent — ou
 * derriere un tunnel — l'app restait muette : pas de position, pas d'itineraire, rien.
 * `style.load` arrive des que le style est analyse (il vient de notre origine, donc du
 * cache hors ligne), et c'est tout ce qu'il faut pour poser les couches. Le garde-fou a
 * 3 s couvre le cas ou aucun des deux evenements ne passe. */
/* On ne fait dependre AUCUNE fonction de l'app du chargement de la carte. Poser les
 * couches peut echouer tant que le style n'est pas pret : on retente, c'est tout. La
 * position, l'itineraire et le panneau, eux, partent tout de suite. */
function demarrer() {
  if (demarre) return;
  try { poserCouches(); } catch (e) { setTimeout(demarrer, 300); return; }
  demarre = true;
}

/* Pose les sources et les couches. Jette tant que le style n'est pas exploitable — c'est
 * le signal qu'on attend, et il est plus fiable que `isStyleLoaded()`, qui peut rester
 * faux indefiniment tant qu'une tuile se fait attendre. */
function poserCouches() {
  map.resize();
  const vide = { type: 'FeatureCollection', features: [] };

  // Les variantes : un seul calque, gris-bleu, sous tout le reste.
  map.addSource('route', { type: 'geojson', data: vide });
  map.addLayer({ id: 'route-alt', type: 'line', source: 'route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#8FB7E8', 'line-width': 5, 'line-opacity': .75 } });

  /* L'itineraire retenu a sa propre source, avec `lineMetrics` : c'est ce qui donne
   * acces a `line-progress` et permet de le faire SE TRACER au lieu d'apparaitre d'un
   * coup. Nourrir la source avec des tranches de coordonnees image par image marcherait
   * aussi, mais recalculerait la geometrie soixante fois par seconde — la, tout se passe
   * dans le degrade, cote carte graphique. */
  map.addSource('routeact', { type: 'geojson', lineMetrics: true, data: vide });
  // Trace retenu : 5,6 px de bleu sur 8,8 px de lisere — 20 % de moins qu'au depart,
  // le trait couvrait trop la voirie qu'il est cense suivre.
  map.addLayer({ id: 'route-casing', type: 'line', source: 'routeact',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-width': 8.8, 'line-gradient': degrade('#0062D6', 1) } });
  map.addLayer({ id: 'route-line', type: 'line', source: 'routeact',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-width': 5.6, 'line-gradient': degrade('#007AFF', 1) } });

  map.addSource('dirt', { type: 'geojson', data: vide });
  map.addLayer({ id: 'dirt-line', type: 'line', source: 'dirt',
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': '#C8A014', 'line-width': 7, 'line-dasharray': [1.6, 1.4] } });

  map.addSource('turns', { type: 'geojson', data: vide });
  map.addLayer({ id: 'turns-dot', type: 'circle', source: 'turns',
    paint: { 'circle-radius': 4, 'circle-color': '#FF9F0A',
             'circle-stroke-width': 1.5, 'circle-stroke-color': '#1C3C31' } });

  // Les lieux. Deux couches, parce qu'ils n'ont pas la meme densite : on voit un lac de
  // loin, une station-service n'a d'interet qu'une fois pres du guidon.
  map.addSource('poi', { type: 'geojson', data: vide });
  Object.keys(GENRES).forEach((g) => poseIcone('ico-' + g));
  /* Le nom de l'image vient du serveur (champ `ico`) : lui seul sait si un magasin est
   * une concession Honda, un Dafy ou un garage de quartier. Le `coalesce` couvre les
   * donnees d'avant ce champ. */
  const image = ['coalesce', ['get', 'ico'], 'ico-moto'];
  /* Trois seuils, selon la densite et l'interet a distance.
   * Les concessions etaient avec les stations a 13 : a l'ouverture (zoom 12) aucune
   * n'etait donc visible, ce qui ressemblait fort a un bug. Elles sont rares — 72 par
   * cellule d'un degre contre 360 stations — et ce sont elles qu'on cherche de loin. */
  /* `toujours` : la pastille est dessinee meme si elle en chevauche une autre.
   *
   * Sans cela les concessions n'apparaissaient qu'aux zooms extremes — invisibles « au
   * milieu ». C'est la que la pression de collision est maximale : les pastilles sont
   * deja grandes, la densite encore forte, et les etiquettes du fond de carte (villes,
   * routes) sont placees AVANT les notres, donc gagnent. Les concessions sont rares :
   * les laisser se chevaucher ne surcharge rien et garantit qu'on les voit. */
  [['poi-loin', 10, ['in', ['get', 'g'], ['literal', ['vue', 'eau', 'pont']]], false],
   ['poi-marques', 11, ['in', ['get', 'g'], ['literal', ['concess', 'dafy']]], true],
   ['poi-pres', 13, ['in', ['get', 'g'], ['literal', ['moto', 'essence']]], false]]
  .forEach(([id, mz, f, toujours]) => {
    map.addLayer({ id, type: 'symbol', source: 'poi', minzoom: mz, filter: f,
      layout: { 'icon-image': image, 'icon-anchor': 'bottom',
                /* La pastille grandit avec le zoom jusqu'au DOUBLE de sa taille d'avant (1,62 → 3,24).
                 * Elle plafonnait au zoom 17 : passe ce palier, on regarde une rue et non
                 * une region, et une pastille figee y paraissait minuscule. */
                'icon-size': ['interpolate', ['linear'], ['zoom'],
                  10, 0.83, 14, 1.5, 16, 2.2, 18, 3.24],
                'icon-allow-overlap': toujours, 'icon-ignore-placement': toujours,
                'icon-padding': 3,
                /* Qui passe devant quand ca se bouscule. MapLibre place les symboles par
                 * cle croissante et jette ceux qui ne tiennent plus : sans cet ordre, les
                 * 72 concessions d'une cellule perdaient systematiquement contre ses 360
                 * stations, et pas une seule n'apparaissait. */
                'symbol-sort-key': ['match', ['get', 'g'],
                  'concess', 0, 'dafy', 1, 'vue', 2, 'eau', 3, 'pont', 4,
                  'moto', 5, 'essence', 6, 9],
                'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'],
                'text-size': 11, 'text-offset': [0, 0.5], 'text-anchor': 'top',
                'text-optional': true, 'text-max-width': 9 },
      paint: { 'text-color': '#D9E1EE', 'text-halo-color': '#1C3C31', 'text-halo-width': 1.6 } });
  });

  map.addSource('spots', { type: 'geojson', data: vide });
  map.addLayer({ id: 'spots-casing', type: 'line', source: 'spots',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#1C3C31', 'line-width': 9 } });
  map.addLayer({ id: 'spots-line', type: 'line', source: 'spots',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#FF9F0A', 'line-width': 5 } });
  map.addLayer({ id: 'spots-label', type: 'symbol', source: 'spots',
    layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'],
              'symbol-placement': 'line-center', 'text-size': 12, 'text-offset': [0, 1.2] },
    paint: { 'text-color': '#FFD9A0', 'text-halo-color': '#1C3C31', 'text-halo-width': 1.8 } });

  map.on('click', surLaCarte);
  map.on('moveend', majPoi);
  majPoi();
  if (S.routes.length) { drawRoutes(); fitRoute(); }   // l'itineraire a pu arriver avant la carte
  majMarqueurs();
}
map.on('styledata', demarrer);
map.on('load', demarrer);
setTimeout(demarrer, 600);

let meMarker = null;
function setMe(lon, lat, cap) {
  S.me = [lon, lat];
  if (!meMarker) {
    const el = document.createElement('div');
    el.style.cssText = 'width:18px;height:18px;border-radius:50%;background:#007AFF;' +
      'border:3px solid #ECEFF4;box-shadow:0 0 0 6px rgba(0,122,255,.28)';
    meMarker = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(map);
  } else meMarker.setLngLat([lon, lat]);
  if (typeof cap === 'number' && !isNaN(cap)) S.cap = cap;
  if (!S._premiere) { S._premiere = true; renderWp(); }
}

// ?z=14 : niveau de zoom d'ouverture. Sert aux liens partages et aux verifications.
function zoomDemande() {
  const z = Number(new URLSearchParams(location.search).get('z'));
  return (Number.isFinite(z) && z >= 3 && z <= 19) ? z : 12;
}

function locate(center) {
  // ?me=lon,lat : position forcee, pour mettre au point sans GPS.
  const faux = new URLSearchParams(location.search).get('me');
  if (faux) {
    const [lo, la] = faux.split(',').map(Number);
    if (Number.isFinite(lo) && Number.isFinite(la)) {
      setMe(lo, la);
      if (center) map.easeTo({ center: [lo, la], zoom: zoomDemande() });
      return;
    }
  }
  if (!navigator.geolocation) return toast('Pas de GPS sur cet appareil');
  navigator.geolocation.getCurrentPosition(
    (p) => { setMe(p.coords.longitude, p.coords.latitude, p.coords.heading);
             if (center) map.easeTo({ center: [p.coords.longitude, p.coords.latitude],
                                      zoom: zoomDemande() }); },
    (e) => toast('Position indisponible (' + e.message + ')'),
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
}

/* ---------- lieux affiches sur la carte ----------
 *
 * On ne demande plus « ce qui est dans le cadre » mais DES CELLULES ENTIERES d'un degre,
 * la grille meme du moissonnage, gardees en memoire. Consequences :
 *  - se deplacer a l'interieur d'une cellule deja chargee n'ouvre aucune requete, donc
 *    les lieux sont la instantanement ;
 *  - revenir sur une zone deja vue est gratuit ;
 *  - une requete en vol n'annule plus les suivantes : avant, un deplacement pendant un
 *    chargement etait simplement ignore et la carte restait vide jusqu'au suivant.
 */
const LAT0 = 41.0, LON0 = -5.5;                 // origine de la grille, cote serveur aussi
const cellules = new Map();                     // cle → tableau de lieux
let enVol = 0, encore = false;

function cellulesDuCadre(b) {
  const out = [];
  for (let y = Math.floor(b.getSouth() - LAT0); y <= Math.floor(b.getNorth() - LAT0); y++) {
    for (let x = Math.floor(b.getWest() - LON0); x <= Math.floor(b.getEast() - LON0); x++) {
      out.push([y + LAT0, x + LON0]);
    }
  }
  return out;
}

function poseLieux() {
  if (!map.getSource('poi')) return;
  const b = map.getBounds();
  const vus = [];
  for (const [la, lo] of cellulesDuCadre(b)) {
    const l = cellules.get(la.toFixed(1) + '_' + lo.toFixed(1));
    if (l) vus.push.apply(vus, l);
  }
  S.poiData = vus;
  map.getSource('poi').setData({ type: 'FeatureCollection',
    features: vus.map((x) => ({ type: 'Feature',
      properties: { g: x.g, n: x.n, ico: x.ico || ('ico-' + x.g), b: x.b || null },
      geometry: { type: 'Point', coordinates: [x.lon, x.lat] } })) });
}

let poiTimer = null;
function majPoi() {
  clearTimeout(poiTimer);
  poiTimer = setTimeout(async () => {
    if (!S.poi || !map.getSource('poi')) return;
    if (map.getZoom() < 10) { map.getSource('poi').setData({ type: 'FeatureCollection', features: [] }); return; }
    if (enVol) { encore = true; return; }            // on reprendra, on n'abandonne pas

    const manquantes = cellulesDuCadre(map.getBounds())
      .filter(([la, lo]) => !cellules.has(la.toFixed(1) + '_' + lo.toFixed(1)));
    poseLieux();                                     // d'abord ce qu'on a deja : zero attente
    if (!manquantes.length) return;

    enVol = manquantes.length;
    try {
      await Promise.all(manquantes.map(async ([la, lo]) => {
        const cle = la.toFixed(1) + '_' + lo.toFixed(1);
        try {
          const l = await get(`/poi?s=${la}&w=${lo}&n=${la + 1}&e=${lo + 1}`);
          await Promise.all([...new Set(l.map((x) => x.ico).filter(Boolean))].map(poseIcone));
          cellules.set(cle, l);
        } catch (e) {
          if (!majPoi._prevenu) {
            majPoi._prevenu = true;
            toast('Lieux indisponibles : le service OpenStreetMap est saturé');
            setTimeout(() => { majPoi._prevenu = false; }, 120000);
          }
        }
      }));
      poseLieux();
    } finally {
      enVol = 0;
      if (encore) { encore = false; majPoi(); }
    }
  }, 220);
}

/* ---------- toucher la carte ---------- */
/* Le zoom decide de la finesse : de loin, un appui ne designe pas une rue mais une
 * commune ; de pres, c'est bien la voie qu'on vise. Le seuil est a 14 — en dessous, un
 * pixel couvre plusieurs centaines de metres et nommer une rue serait du hasard. */
const ZOOM_PRECIS = 14;

/* Ce qui est NOMME sur la carte a toujours la priorite.
 *
 * Poser un point libre a cote d'un nom affiche ne sert a rien : si une ville, un point de
 * vue ou une route est ecrite a l'ecran, c'est elle qu'on vise. On ratisse donc un carre
 * de 26 px autour du doigt (un doigt ne vaut pas un pixel) a travers toutes les couches
 * nommees, on prend la plus proche, et on cale le marqueur dessus.
 *
 * Un point libre ne se pose que dans le seul cas ou il a un sens : zoom suffisant ET
 * aucun nom alentour. Zoome au large et loin de tout, on rend la commune la plus proche
 * — a cette echelle un pixel couvre des centaines de metres, designer autre chose serait
 * du hasard. */
const COUCHES_NOMMEES = ['poi-pres', 'poi-marques', 'poi-loin',
                         'place-label', 'spots-label', 'road-label'];
const RAYON_ACCROCHE = 26;   // px

function genreDeCouche(id) {
  if (id.indexOf('poi') === 0) return 'lieu';
  if (id === 'place-label') return 'commune';
  if (id === 'spots-label') return 'spot';
  return 'route';
}

// Point d'une ligne le plus proche du clic — pour accrocher sur une route, pas sur
// l'etiquette qui flotte a cote.
function surLaLigne(coords, p) {
  let best = coords[0], bd = Infinity;
  for (const c of coords) {
    const q = map.project(c);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bd) { bd = d; best = c; }
  }
  return { pt: best, d: bd };
}

function nomDeFeature(f) {
  const pr = f.properties || {};
  return pr.n || pr.name || pr['name:fr'] || null;
}

/* Nos propres donnees d'abord : lieux et spots sont en memoire, on les mesure en pixels
 * sans rien demander au moteur de rendu. `queryRenderedFeatures` ne rend que ce qui est
 * effectivement dessine — pratique pour les etiquettes des tuiles (villes, routes), mais
 * c'est une dependance qu'on ne veut pas pour nos propres objets. */
function accrocheLocale(p) {
  let best = null;
  const voir = (nom, lonlat, genre, cat) => {
    const q = map.project(lonlat);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= RAYON_ACCROCHE && (!best || d < best.d)) {
      best = { nom: nom, pt: lonlat, d: d, poids: d, genre: genre, cat: cat || null };
    }
  };
  /* On n'accroche que ce qui est REELLEMENT dessine : les memes seuils de zoom que les
   * couches (vues, eau, ponts des 10 ; garages et stations des 13). Sans ce garde-fou,
   * un appui au large se collait a une station-service invisible a l'ecran. */
  const z = map.getZoom();
  if (S.poi) (S.poiData || []).forEach((x) => {
    const seuil = (x.g === 'moto' || x.g === 'essence') ? 13
                : (x.g === 'concess' || x.g === 'dafy') ? 11 : 10;
    if (z >= seuil) voir(x.n, [x.lon, x.lat], 'lieu', x.g);
  });
  if (S.spots) {
    (typeof SPOTS !== 'undefined' ? SPOTS : []).forEach((sp) => {
      const tr = traces[sp.id];
      if (!tr) return;
      let md = Infinity, mp = null;
      for (const c of tr) {
        const q = map.project(c);
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < md) { md = d; mp = c; }
      }
      if (mp) voir(sp.name, mp, 'spot');
    });
  }
  return best;
}

function accroche(e) {
  const p = e.point;
  const local = accrocheLocale(p);
  if (local) return local;
  const boite = [[p.x - RAYON_ACCROCHE, p.y - RAYON_ACCROCHE],
                 [p.x + RAYON_ACCROCHE, p.y + RAYON_ACCROCHE]];
  const dispo = COUCHES_NOMMEES.filter((id) => map.getLayer(id));
  let feats = [];
  try { feats = map.queryRenderedFeatures(boite, { layers: dispo }); } catch (err) { return null; }
  let best = null;
  for (const f of feats) {
    const nom = nomDeFeature(f);
    if (!nom) continue;
    const g = f.geometry;
    let pt = null, d = Infinity;
    if (g.type === 'Point') {
      pt = g.coordinates;
      const q = map.project(pt);
      d = Math.hypot(q.x - p.x, q.y - p.y);
    } else if (g.type === 'LineString' || g.type === 'MultiLineString') {
      const lignes = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
      for (const l of lignes) {
        const r = surLaLigne(l, p);
        if (r.d < d) { d = r.d; pt = r.pt; }
      }
    } else continue;
    if (d > RAYON_ACCROCHE) continue;
    // a distance comparable, un point nomme l'emporte sur une route qui passe par la
    const poids = g.type === 'Point' ? d : d + 8;
    if (!best || poids < best.poids) {
      best = { nom: nom, pt: pt, d: d, poids: poids, genre: genreDeCouche(f.layer.id) };
    }
  }
  return best;
}

async function surLaCarte(e) {
  if (S.guiding) return;
  const pres = map.getZoom() >= ZOOM_PRECIS;

  // 1. un nom affiche sous le doigt ? c'est lui qu'on prend.
  const acc = accroche(e);
  if (acc) {
    const etiquette = { lieu: 'Lieu', commune: 'Commune', spot: 'Spot', route: 'Route' }[acc.genre];
    S.pick = { lon: acc.pt[0], lat: acc.pt[1], name: acc.nom, detail: etiquette,
               pres: pres, cat: acc.cat || null };
    poseMarqueurPick(acc.pt[0], acc.pt[1], acc.nom);
    montrePick();
    return;
  }

  // 2. rien de nomme : point libre si l'on est assez zoome, commune sinon.
  const lon = e.lngLat.lng, lat = e.lngLat.lat;
  S.pick = { lon: lon, lat: lat, name: '…', detail: '', pres: pres };
  poseMarqueurPick(lon, lat, null);
  montrePick();
  try {
    const r = await get(`/rev?lon=${lon.toFixed(5)}&lat=${lat.toFixed(5)}&z=${pres ? 17 : 10}`);
    if (!S.pick) return;
    S.pick.name = r.name;
    if (!pres && r.centre) {              // au large, on se cale sur la commune designee
      S.pick.lon = r.centre.lon; S.pick.lat = r.centre.lat;
      poseMarqueurPick(r.centre.lon, r.centre.lat, r.name);
    }
    S.pick.detail = r.detail || (pres ? (r.precis ? 'Route' : '') : 'Commune la plus proche');
    poseMarqueurPick(S.pick.lon, S.pick.lat, r.name);
    montrePick();
  } catch (err) {
    if (S.pick) { S.pick.name = lat.toFixed(4) + ', ' + lon.toFixed(4); montrePick(); }
  }
}

/* Un marqueur temporaire a l'endroit touche : sans lui on ne sait pas ce qu'on vient de
 * designer, surtout quand le nom rendu est celui d'une commune voisine. */
function poseMarqueurPick(lon, lat, nom) {
  if (!S.pickMarker) {
    /* L'epingle de Plans, en rouge. Le rouge parce que l'ambre porte deja la sinuosite
     * dans toute l'app : lui donner un second sens, c'est n'en avoir plus aucun.
     * Le nom est une etiquette DOM accrochee au-dessus, et non une etiquette de carte :
     * `text-size` est une propriete de MISE EN PAGE dans MapLibre, elle ne sait pas
     * s'animer. En DOM, l'agrandissement et l'apparition sont deux lignes de CSS. */
    const el = document.createElement('div');
    el.className = 'pick-m';
    el.innerHTML = '<div class="pick-nom"></div>'
      + '<svg class="pick-pin" width="30" height="38" viewBox="0 0 30 38">'
      + '<ellipse cx="15" cy="36" rx="5" ry="2" fill="rgba(0,0,0,.45)"/>'
      + '<path d="M15 2 C8.4 2 3 7.4 3 14 C3 23 15 36 15 36 C15 36 27 23 27 14 '
      + 'C27 7.4 21.6 2 15 2Z" fill="#FF453A" stroke="#ECEFF4" stroke-width="2.5"/>'
      + '<circle cx="15" cy="13.5" r="4.8" fill="#ECEFF4"/></svg>';
    S.pickMarker = new maplibregl.Marker({ element: el, anchor: 'bottom' });
  }
  const el = S.pickMarker.getElement();
  const chip = el.querySelector('.pick-nom');
  const texte = nom && nom !== '…' ? nom : '';
  if (texte !== chip.textContent) {
    chip.textContent = texte;
    chip.style.display = texte ? '' : 'none';
    // relancer l'animation : retirer la classe ne suffit pas, il faut forcer un reflux.
    chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop');
  }
  const neuf = !S.pickMarker._pose;
  S.pickMarker.setLngLat([lon, lat]).addTo(map);
  if (neuf) {
    S.pickMarker._pose = true;
    const pin = el.querySelector('.pick-pin');
    pin.classList.remove('tombe'); void pin.offsetWidth; pin.classList.add('tombe');
  }
}

function otePick() {
  S.pick = null;
  if (S.pickMarker) { S.pickMarker.remove(); S.pickMarker._pose = false; }
  montrePick();
}

function montrePick() {
  if (!S.pick) { $('#pick').hidden = true; $('#pk-photo').hidden = true; return; }
  $('#pick').hidden = false;
  $('#pk-n').textContent = S.pick.name;
  const coord = `${S.pick.lat.toFixed(4)}, ${S.pick.lon.toFixed(4)}`;
  $('#pk-d').textContent = S.pick.detail ? S.pick.detail + ' · ' + coord : coord;
  if (S.pick.cat === 'vue') cherchePhoto(S.pick);
  else { $('#pk-photo').hidden = true; S.photoPour = null; }
}

/* La photo d'un point de vue, prise sur Wikimedia Commons par recherche geolocalisee.
 *
 * A dire franchement : c'est une photo PRES du point, pas forcement DEPUIS le point. On
 * peut tomber sur le panneau du belvedere plutot que sur le panorama — la source et la
 * licence sont affichees pour qu'on sache d'ou ca vient. */
async function cherchePhoto(pick) {
  const cle = pick.lat.toFixed(4) + '_' + pick.lon.toFixed(4);
  if (S.photoPour === cle) return;
  S.photoPour = cle;
  $('#pk-photo').hidden = true;
  try {
    const r = await get(`/photo?lat=${pick.lat.toFixed(4)}&lon=${pick.lon.toFixed(4)}`);
    if (!r.photo || !S.pick || S.photoPour !== cle) return;
    $('#pk-img').src = r.photo.url;
    $('#pk-src').textContent = [r.photo.auteur, r.photo.licence].filter(Boolean).join(' · ');
    $('#pk-photo').hidden = false;
  } catch (e) { /* pas de photo : la fiche reste telle quelle */ }
}
$('#pk-x').addEventListener('click', otePick);
$('#pk-dest').addEventListener('click', () => { if (S.pick) ajoute(S.pick, 'fin'); });
$('#pk-stop').addEventListener('click', () => { if (S.pick) ajoute(S.pick, 'avant'); });

function ajoute(p, ou) {
  const pt = { lon: p.lon, lat: p.lat, name: p.name, detail: p.detail || '' };
  if (ou === 'avant' && S.pts.length >= 1) S.pts.splice(S.pts.length - 1, 0, pt);
  else S.pts.push(pt);
  otePick();
  $('#panel').classList.remove('fold');
  renderWp(); calcul();
}

/* ---------- liste d'etapes ---------- */
function renderWp() {
  const rows = [];
  rows.push(`<div class="wp-row" data-fixe="1">
    <span class="wp-ic me">&#10148;</span>
    <span class="wp-n">${S.me ? 'Ma position' : 'Position en attente…'}</span></div>`);
  S.pts.forEach((p, i) => {
    const dernier = i === S.pts.length - 1;
    rows.push(`<div class="wp-row" data-i="${i}">
      <span class="wp-ic ${dernier ? 'dest' : ''}">${dernier ? '&#9873;' : i + 1}</span>
      <span class="wp-n" data-edit="${i}">${esc(p.name)}</span>
      <button class="wp-x" data-del="${i}">&#10005;</button>
      <span class="wp-h" data-drag="${i}">&#8801;</span></div>`);
  });
  rows.push(`<div class="wp-row" id="wp-add">
    <span class="wp-ic add">+</span><span class="wp-n add">Ajouter une étape</span></div>`);
  $('#wp').innerHTML = rows.join('');

  $('#wp-add').addEventListener('click', () => ouvreRecherche('fin'));
  $('#wp').querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    S.pts.splice(+b.dataset.del, 1); renderWp();
    if (S.pts.length) calcul(); else effaceRoutes();
  }));
  $('#wp').querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () =>
    ouvreRecherche(+b.dataset.edit)));
  brancheGlisser();
}

/* Reordonner a la main : les poignees de la fiche Plans, mais au pointeur — le
 * glisser-deposer HTML5 ne marche pas au doigt. */
function brancheGlisser() {
  let src = null;
  $('#wp').querySelectorAll('[data-drag]').forEach((h) => {
    h.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      src = +h.dataset.drag;
      const row = h.closest('.wp-row'); row.classList.add('drag');
      h.setPointerCapture(e.pointerId);
      const bouge = (ev) => {
        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        const cible = el && el.closest ? el.closest('.wp-row[data-i]') : null;
        $('#wp').querySelectorAll('.wp-row').forEach((r) => r.classList.remove('over'));
        if (cible) cible.classList.add('over');
      };
      const fin = (ev) => {
        h.removeEventListener('pointermove', bouge);
        h.removeEventListener('pointerup', fin);
        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        const cible = el && el.closest ? el.closest('.wp-row[data-i]') : null;
        if (cible && +cible.dataset.i !== src) {
          const [x] = S.pts.splice(src, 1);
          S.pts.splice(+cible.dataset.i, 0, x);
          renderWp(); calcul();
        } else renderWp();
        src = null;
      };
      h.addEventListener('pointermove', bouge);
      h.addEventListener('pointerup', fin);
    });
  });
}

/* ---------- recherche ---------- */
function ouvreRecherche(cible) {
  S.cible = cible;
  $('#search').hidden = false;
  $('#q').value = ''; $('#results').innerHTML = '';
  $('#q').focus();
}
$('#q-x').addEventListener('click', () => { $('#search').hidden = true; $('#results').innerHTML = ''; });
let qTimer = null;
$('#q').addEventListener('input', (e) => {
  const v = e.target.value.trim();
  clearTimeout(qTimer);
  if (v.length < 3) { $('#results').innerHTML = ''; return; }
  qTimer = setTimeout(() => cherche(v), 450);
});
async function cherche(q) {
  try {
    const near = S.me ? `&lon=${S.me[0]}&lat=${S.me[1]}` : '';
    const list = await get(`/geo?q=${encodeURIComponent(q)}${near}`);
    if (!list.length) { $('#results').innerHTML = '<div class="r">Rien trouvé</div>'; return; }
    $('#results').innerHTML = list.map((r, i) =>
      `<div class="r" data-i="${i}">${esc(r.name)}<small>${esc(r.detail || '')}</small></div>`).join('');
    $('#results').querySelectorAll('.r').forEach((el) => el.addEventListener('click', () => {
      const r = list[+el.dataset.i];
      const pt = { lon: r.lon, lat: r.lat, name: r.name, detail: r.detail };
      if (typeof S.cible === 'number') S.pts[S.cible] = pt; else S.pts.push(pt);
      $('#search').hidden = true; $('#q').blur();
      renderWp(); calcul();
    }));
  } catch (e) { toast('Recherche impossible : ' + e.message); }
}

/* ---------- modes et bascules ---------- */
$('#modes').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]'); if (!b) return;
  S.mode = b.dataset.mode;
  $('#modes').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  calcul();
});
$('#pill-dirt').addEventListener('click', (e) => {
  S.dirt = !S.dirt; e.target.classList.toggle('on', S.dirt); calcul();
});
$('#pill-poi').addEventListener('click', (e) => {
  S.poi = !S.poi; e.target.classList.toggle('on', S.poi);
  if (!S.poi) map.getSource('poi').setData({ type: 'FeatureCollection', features: [] });
  else majPoi();
  $('#legend').style.display = S.poi ? '' : 'none';
});
$('#pill-spots').addEventListener('click', (e) => {
  S.spots = !S.spots; e.target.classList.toggle('on', S.spots);
  if (S.spots) montreSpots();
  else {
    if (map.getSource('spots')) map.getSource('spots').setData({ type: 'FeatureCollection', features: [] });
    if (S.routes.length) renderRoutes(); else $('#panel-routes').innerHTML = '';
  }
});
$('#p-fold').addEventListener('click', () => $('#panel').classList.toggle('fold'));
$('#f-me').addEventListener('click', () => locate(true));
$('#f-north').addEventListener('click', () => map.easeTo({ bearing: 0, pitch: S.guiding ? 55 : 0 }));

/* ---------- itineraire ---------- */
function effaceRoutes() {
  S.routes = [];
  $('#panel-routes').innerHTML = '';
  const vide = { type: 'FeatureCollection', features: [] };
  ['route', 'routeact', 'dirt', 'turns'].forEach((s) => map.getSource(s) && map.getSource(s).setData(vide));
}

async function calcul() {
  if (!S.pts.length) return effaceRoutes();
  if (!S.me) { locate(false); return toast('J\'attends la position GPS…'); }
  const opts = Object.assign({}, MODES[S.mode].opts, { use_trails: S.dirt ? 0.6 : 0 });
  $('#panel-routes').innerHTML = '<div class="sub">Calcul en cours…</div>';
  try {
    const j = await post('/route', {
      locations: [{ lat: S.me[1], lon: S.me[0] }]
        .concat(S.pts.map((p) => ({ lat: p.lat, lon: p.lon }))),
      costing: 'motorcycle', costing_options: { motorcycle: opts },
      alternates: (S.mode === 'virages' && S.pts.length === 1) ? 2 : 0,
      directions_options: { units: 'kilometers', language: 'fr-FR' },
    });
    const trips = [j.trip].concat((j.alternates || []).map((a) => a.trip)).filter(Boolean);
    S.routes = trips.map(prepare);
    S.routes.sort((a, b) => S.mode === 'virages'
      ? b.sin.enVirage - a.sin.enVirage : a.time - b.time);
    S.sel = 0;
    renderRoutes(); drawRoutes(); fitRoute(); checkSurface(S.routes[0]);
    mesureVille(S.routes);
    if (S.mode === 'virages') chercheLesBellesRoutes(S.routes[0], opts);
  } catch (e) {
    $('#panel-routes').innerHTML = `<div class="sub">Itinéraire impossible : ${esc(e.message)}</div>`;
  }
}

function prepare(trip) {
  const pts = [];
  const man = [];
  trip.legs.forEach((leg) => {
    const d = decodePolyline(leg.shape, 6);
    const base = pts.length;
    (leg.maneuvers || []).forEach((m) => man.push(Object.assign({}, m,
      { begin_shape_index: m.begin_shape_index + base })));
    pts.push.apply(pts, base ? d.slice(1) : d);
  });
  // les points de manoeuvre servent de filtre : un carrefour n'est pas un virage.
  const noeuds = man.map((m) => pts[Math.min(m.begin_shape_index, pts.length - 1)]).filter(Boolean);
  const sin = sinuosite(pts, noeuds);
  sin.enVirage = sin.turns.reduce((a, t) => a + t.len, 0);
  return { trip, pts, man, dist: trip.summary.length * 1000, time: trip.summary.time,
           sin, dirt: null };
}

const fmtDur = (s) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`; };
const fmtKm = (m) => m >= 10000 ? Math.round(m / 1000) + ' km' : (m / 1000).toFixed(1) + ' km';
const eta = (s) => { const d = new Date(Date.now() + s * 1000);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

function renderRoutes() {
  if (!S.routes.length) { $('#panel-routes').innerHTML = ''; return; }
  const html = S.routes.map((r, i) => {
    const max = Math.max(1, ...r.sin.prof);
    const bars = r.sin.prof.map((v) => `<i class="${v === 0 ? '' : (v / max > .66 ? 'b' : 'a')}"></i>`).join('');
    const hp = r.sin.hairpins.length;
    const km = (r.sin.enVirage / 1000).toFixed(1);
    return `<div class="route ${i === S.sel ? 'sel' : ''}" data-i="${i}">
      <div class="tt">${fmtDur(r.time)}${r.parVirages ? ' <span class="etoile">&#9733;</span>' : ''}
        <span class="s2">${eta(r.time)} · ${fmtKm(r.dist)} · ${r.sin.turns.length} vir.</span></div>
      <div class="tag">&#8767; ${km} km${hp ? ` · ${hp} épingle${hp > 1 ? 's' : ''}` : ''}${
        r.ville ? `<span class="ville">${r.ville.km >= 500
          ? (r.ville.km / 1000).toFixed(1) + ' km en ville' : 'hors agglomération'}</span>` : ''}</div>
      ${r.parQuoi ? `<div class="par">par ${esc(r.parQuoi)}</div>` : ''}
      ${r.motif ? `<div class="par">${esc(r.motif)}</div>` : ''}
      <div class="sb">${bars}</div><div class="dirtslot"></div>
      <button class="go" data-go="${i}">Y aller</button></div>`;
  }).join('');
  $('#panel-routes').innerHTML =
    `<div class="sub">${MODES[S.mode].label}${S.dirt ? ' · terre' : ''}</div>` + html;
  $('#panel-routes').querySelectorAll('.route').forEach((el) => el.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-go]')) return;
    S.sel = +el.dataset.i; renderRoutes(); drawRoutes(); fitRoute(); checkSurface(S.routes[S.sel]);
  }));
  $('#panel-routes').querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', (ev) => {
    ev.stopPropagation(); S.sel = +b.dataset.go; startNav();
  }));
  S.routes.forEach((r, i) => paintDirt(i));
  majMarqueurs();
}

function majMarqueurs() {
  S.marqueurs.forEach((m) => m.remove());
  S.marqueurs = S.pts.map((p, i) => {
    const el = document.createElement('div');
    const dernier = i === S.pts.length - 1;
    el.style.cssText = `width:16px;height:16px;border-radius:50%;background:${dernier ? '#FF9F0A' : '#4C6F60'};`
      + 'border:2.5px solid #ECEFF4;box-shadow:0 2px 6px rgba(0,0,0,.6)';
    return new maplibregl.Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(map);
  });
}

/* Le degrade qui fait le trace progressif : plein jusqu'a `p`, une tete claire juste
 * devant, transparent au-dela. Les paliers doivent rester strictement croissants, sinon
 * MapLibre rejette l'expression — d'ou les bornes. */
function degrade(couleur, p) {
  if (p >= 1) {
    return ['interpolate', ['linear'], ['line-progress'], 0, couleur, 1, couleur];
  }
  const borne = (x, min, max) => Math.max(min, Math.min(max, x));
  const s1 = borne(p - 0.05, 0.0005, 0.9980);
  const s2 = borne(p - 0.008, s1 + 0.0005, 0.9990);
  const s3 = borne(p, s2 + 0.0005, 0.9995);
  return ['interpolate', ['linear'], ['line-progress'],
    0, couleur, s1, couleur, s2, '#ECEFF4', s3, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,0)'];
}

/* Le trace se dessine du depart vers l'arrivee, comme sur Copilot. Duree calee sur la
 * longueur, bornee : une boucle de 300 km ne doit pas mettre dix secondes a s'afficher. */
let animJeton = 0;
function animeTrace(km) {
  const moi = ++animJeton;
  const duree = Math.max(650, Math.min(1500, 450 + km * 12));
  const t0 = performance.now();
  const pas = () => {
    if (moi !== animJeton || !map.getLayer('route-line')) return;
    const u = Math.min(1, (performance.now() - t0) / duree);
    const p = 1 - Math.pow(1 - u, 3);          // depart franc, arrivee douce
    try {
      map.setPaintProperty('route-casing', 'line-gradient', degrade('#0062D6', p));
      map.setPaintProperty('route-line', 'line-gradient', degrade('#007AFF', p));
    } catch (e) { return; }
    if (u < 1) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}

function drawRoutes(anime) {
  if (!map.getSource('route') || !map.getSource('routeact')) return;
  map.getSource('route').setData({ type: 'FeatureCollection',
    features: S.routes.filter((r, i) => i !== S.sel).map((r) => ({ type: 'Feature',
      properties: {}, geometry: { type: 'LineString', coordinates: r.pts } })) });
  const choisi = S.routes[S.sel];
  map.getSource('routeact').setData({ type: 'FeatureCollection',
    features: choisi ? [{ type: 'Feature', properties: {},
      geometry: { type: 'LineString', coordinates: choisi.pts } }] : [] });
  if (choisi && anime !== false) animeTrace(choisi.dist / 1000);
  const r = S.routes[S.sel];
  map.getSource('turns').setData({ type: 'FeatureCollection',
    features: r ? r.sin.hairpins.map((t) => ({ type: 'Feature', properties: {},
      geometry: { type: 'Point', coordinates: t.pt } })) : [] });
}

function fitRoute() {
  const r = S.routes[S.sel]; if (!r) return;
  let minx = 180, miny = 90, maxx = -180, maxy = -90;
  r.pts.forEach((p) => { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
                         miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]); });
  /* Cadrer SOUS le panneau, pas a cote : reserver la largeur du panneau en marge gauche
   * ne laissait qu'une centaine de pixels utiles sur un telephone, et MapLibre
   * dezoomait jusqu'a faire tenir le trajet dans ce couloir — on se retrouvait a voir
   * Orleans pour un trajet de 57 km en Yvelines. */
  const p = $('#panel').getBoundingClientRect();
  const haut = Math.min(p.bottom + 16, innerHeight * 0.5);
  map.fitBounds([[minx, miny], [maxx, maxy]],
    { padding: { top: haut, bottom: 110, left: 28, right: 28 }, duration: 700 });
}


/* ---------- la traversee urbaine ----------
 *
 * « Eviter les grandes villes a tout prix » n'a pas d'option chez Valhalla, et les deux
 * leviers qui en approchent ont ete mesures et ecartes : `exclude_polygons` plafonne a
 * 10 km de perimetre CUMULE (de quoi masquer un seul carre de 2,4 km de cote — rien a
 * l'echelle d'un trajet), et `exclude_locations` ne bloque que les quelques aretes du
 * point donne, sans effet visible sur l'itineraire.
 *
 * Ce qui marche : MESURER. On releve l'urbanite le long de chaque variante, on l'ecrit
 * sur la fiche, et dans les modes « sans voie rapide » et « virages » on s'en sert pour
 * trier — a temps comparable, celle qui traverse le moins de ville passe devant. Le reste
 * du travail est fait en amont, par la note des portions, qui jette les virages de ville.
 */
async function mesureVille(routes) {
  const demandes = routes.map(async (r) => {
    try {
      const pts = Sin.resample(r.pts, 400).map((p) => [+p[0].toFixed(4), +p[1].toFixed(4)]);
      r.ville = await post('/urbain', { points: pts });
    } catch (e) { /* une mesure manquante ne doit pas empecher de rouler */ }
  });
  await Promise.all(demandes);
  if (S.mode !== 'rapide') {
    /* Un kilometre de ville coute une minute et demie dans le classement : c'est assez
     * pour departager deux variantes voisines, pas assez pour faire preferer un detour
     * de vingt minutes. */
    const cout = (r) => r.time + ((r.ville && r.ville.km) || 0) / 1000 * 90;
    const avant = S.routes[S.sel];
    /* Le trajet direct du repli reste en tete : c'est LA reponse du mode quand il n'y a
     * aucune belle route a aller chercher. Trie sur les virages, il tomberait en dernier
     * et on relirait le classement a l'envers. */
    S.routes.sort((a, b) => (b.direct ? 1 : 0) - (a.direct ? 1 : 0) || (S.mode === 'virages'
      ? (b.sin.enVirage - ((b.ville && b.ville.km) || 0) * 0.5)
        - (a.sin.enVirage - ((a.ville && a.ville.km) || 0) * 0.5)
      : cout(a) - cout(b)));
    const i = S.routes.indexOf(avant);
    S.sel = i < 0 ? 0 : i;
  }
  renderRoutes();
}
/* ---------- le mode Virages ----------
 *
 * Interdire les voies rapides ne suffit pas : mesure faite, « sans voie rapide » et
 * « sinueux » rendaient le MEME trace. Les detours lateraux a l'aveugle ne donnent rien
 * non plus — six essais, tous entre 3,3 et 3,5 de sinuosite, pour 20 km de plus.
 *
 * Ce qui marche : aller chercher les bonnes routes du couloir (le serveur les classe,
 * voir /moto/api/curvy), puis les essayer UNE PAR UNE en mesurant a chaque fois. On
 * garde celle qui rapporte le plus de virages par minute perdue, puis on tente d'en
 * ajouter une seconde par-dessus. Rien n'est force : si aucun detour ne fait mieux que
 * le trajet de base, il ne se passe rien.
 *
 * Deux reglages portent tout le caractere du mode :
 *  - on juge sur la QUALITE, pas sur les kilometres en courbe : les metres ponderes par
 *    la severite du virage, au carre. Dix kilometres de courbes molles ne valent pas un
 *    kilometre d'epingles, et les communales sont majorees (voir fusion.js) ;
 *  - les LIAISONS entre les belles routes sont calculees en mode rapide. Mieux vaut
 *    filer droit et vite jusqu'a la prochaine zone de virages que d'enchainer des
 *    courbes mediocres pour « faire du sinueux » tout le long. */
let jeton = 0;

async function chercheLesBellesRoutes(base, opts) {
  const moi = ++jeton;
  /* Une seule ligne d'etat. Avant, le nom du mode et l'avancement de la recherche
   * occupaient deux lignes l'une sous l'autre pour dire une seule chose. Celle-ci porte
   * les deux, et c'est aussi elle qui donne le nom des pictogrammes de mode. */
  const etat = (t) => {
    let el = $('#panel-routes').querySelector('.sub');
    if (!el) { el = document.createElement('div'); el.className = 'sub'; $('#panel-routes').prepend(el); }
    el.textContent = MODES[S.mode].label + (S.dirt ? ' · terre' : '') + (t ? ' · ' + t : '');
  };
  const dit = (t) => etat(t);
  dit('recherche des belles routes…');
  const note = { remove: () => etat('') };

  const dest = S.pts.map((pp) => ({ lat: pp.lat, lon: pp.lon }));
  const depart = { lat: S.me[1], lon: S.me[0] };
  /* Liaisons : ce qui compte, c'est d'arriver vite dans les virages. On autorise donc
   * franchement la voie rapide — mais bridee a 115 km/h, qui est la vitesse de croisiere
   * reelle d'une 400 monocylindre. Mesure sur Villejuif → Orleans : 96,7 min sans bride,
   * 101,1 min a 115, 137 min a 90. La bride coute quatre minutes et rend l'heure d'arrivee
   * honnete ; a 90 on perdrait quarante minutes pour rien.
   * Les grandes routes ont un second merite ici : elles contournent les villes par
   * construction, ce qu'aucune option de Valhalla ne sait demander. */
  const liaison = Object.assign({}, opts, { use_highways: 1, top_speed: 115 });

  async function essaie(liste) {
    const vias = [];
    liste.slice().sort((x, y) => x.t - y.t).forEach((x) => {
      // On entre par un bout et on sort par l'autre : toucher le milieu ne fait pas
      // parcourir la route, le routeur l'effleure et repart par le plus rapide.
      const [e1, e2] = proj(x.c.debut) <= proj(x.c.fin) ? [x.c.debut, x.c.fin] : [x.c.fin, x.c.debut];
      vias.push({ lat: e1[1], lon: e1[0] }, { lat: e2[1], lon: e2[0] });
    });
    const j = await post('/route', {
      locations: [depart].concat(vias).concat(dest),
      costing: 'motorcycle', costing_options: { motorcycle: liaison },
      directions_options: { units: 'kilometers', language: 'fr-FR' },
    });
    return j.trip ? prepare(j.trip) : null;
  }

  /* ---------- le repli quand il n'y a rien a chercher ----------
   *
   * Regle du mode, enoncee par Antoine : mieux vaut filer vite par la voie rapide pour
   * atteindre une zone qui vaut le coup que trainer sur des routes de ville en angle
   * droit. Elle n'etait appliquee qu'ENTRE les belles routes. Quand le couloir n'en
   * contient aucune, le mode restait sur son trajet de base — calcule, lui, avec
   * `use_highways: 0` — et gardait le pire des deux : la lenteur de l'evitement et pas
   * un virage digne de ce nom.
   *
   * Mesure sur Vitry → plateau de Saclay (le cas qui a revele le defaut) : 65 min contre
   * 35, soit trente minutes de plus pour 1 149 m de courbe sur 24 km, et les 23 virages
   * detectes tous en agglomeration, rayon median 60 m — des ronds-points.
   *
   * On ne replie que si le gain est franc : en dessous de cinq minutes ou de 12 %, la
   * voie rapide n'apporte rien et le trajet tranquille reste preferable. */
  const REPLI_MIN_MIN = 5 * 60, REPLI_MIN_PART = 0.12;

  async function replieRapide(motif) {
    if (moi !== jeton) return;          // une recherche plus recente a pris la main
    note.remove();
    try {
      const j = await post('/route', {
        locations: [depart].concat(dest),
        costing: 'motorcycle', costing_options: { motorcycle: liaison },
        directions_options: { units: 'kilometers', language: 'fr-FR' },
      });
      if (moi !== jeton || !j.trip) return;
      const vite = prepare(j.trip);
      const gain = base.time - vite.time;
      if (gain < REPLI_MIN_MIN || gain < base.time * REPLI_MIN_PART) return;
      vite.direct = true;
      vite.motif = motif + ' · direct par voie rapide';
      S.routes = [vite].concat(S.routes.filter((r) => r !== vite));
      S.sel = 0;
      renderRoutes(); drawRoutes(); fitRoute(); checkSurface(vite);
      mesureVille(S.routes);
    } catch (e) { /* le repli est un confort : s'il echoue, on garde l'existant */ }
  }

  /* La moisson des routes du couloir passe par Overpass, un service communautaire qui
   * repond en trois secondes les bons jours et pas du tout les mauvais — le serveur
   * essaie trois miroirs l'un apres l'autre avant d'abandonner. Sans delai ici, le mode
   * restait suspendu plusieurs minutes sur le trajet lent, sans rien afficher d'autre.
   * Vingt secondes : au-dela, on considere qu'il n'y a pas de belles routes a proposer
   * et on rend la main au trajet direct. La recherche, elle, continue en coulisse et le
   * resultat arrivera s'il arrive. */
  const DELAI_CURVY = 20000;
  const avecDelai = (promesse, ms) => Promise.race([promesse,
    new Promise((ok) => setTimeout(() => ok(null), ms))]);

  let proj = () => 0;
  try {
    const simple = Sin.resample(base.pts, 1500).map((p) => [+p[0].toFixed(4), +p[1].toFixed(4)]);
    const cands = await avecDelai(post('/curvy', { points: simple, rayon: 4000 }), DELAI_CURVY);
    if (moi !== jeton) return;
    if (!cands) return replieRapide('recherche indisponible');
    if (!cands.length) return replieRapide('aucune belle route ici');

    const A = S.me, B = [S.pts[S.pts.length - 1].lon, S.pts[S.pts.length - 1].lat];
    const k = Math.cos(((A[1] + B[1]) / 2) * Math.PI / 180);
    const ax = (B[0] - A[0]) * k, ay = B[1] - A[1], n2 = (ax * ax + ay * ay) || 1;
    proj = (p) => (((p[0] - A[0]) * k) * ax + (p[1] - A[1]) * ay) / n2;

    /* Etalement. Les candidats arrivent tries par note, et les meilleurs se tiennent
     * souvent dans le meme massif : on prenait huit routes du meme coin et le reste du
     * trajet restait plat. On n'en garde donc que deux par cinquieme du couloir. */
    /* Plancher de note. Sans lui on depensait huit calculs d'itineraire pour essayer des
     * rues de banlieue : sur Vitry → Saclay, les quatre candidats du couloir notaient 19 a
     * 45 avec un rayon minimal de 6 a 8 m — des ronds-points. L'echelle est calee sur les
     * mesures de `test-fusion.js` : communale de campagne 571, departementale 476,
     * nationale 171, peripherie 119, virages espaces 118. En dessous de 120 il n'y a rien
     * a aller chercher, et mieux vaut filer direct. */
    const NOTE_MIN = 120;
    const parCinquieme = new Map();
    const pool = [];
    for (const c of cands) {
      if ((c.note || 0) < NOTE_MIN) continue;
      const t = proj(c.mid);
      if (t <= 0.05 || t >= 0.95) continue;
      const k = Math.min(4, Math.floor(t * 5));
      const n = parCinquieme.get(k) || 0;
      if (n >= 2) continue;
      parCinquieme.set(k, n + 1);
      pool.push({ c: c, t: t });
      if (pool.length >= 8) break;
    }
    if (!pool.length) return replieRapide('aucune belle route sur l\'axe');

    /* Reference equitable : le MEME squelette rapide, sans aucune belle route. Comparer
     * les essais au trajet « sans voie rapide » reviendrait a comparer des liaisons
     * rapides a des liaisons lentes — tout ressortait negatif et le mode ne retenait
     * jamais qu'une seule route. */
    dit('trajet de référence…');
    const ref = await essaie([]);
    if (moi !== jeton) return;
    const qRef = ref ? ref.sin.qualite : base.sin.qualite;
    const tRef = ref ? ref.time : base.time;

    // --- premier tour : chaque route seule, mesuree
    const utiles = [];
    for (let i = 0; i < pool.length; i++) {
      if (moi !== jeton) return;
      dit(`essai ${i + 1}/${pool.length}`);
      try {
        const r = await essaie([pool[i]]);
        if (r) {
          const dq = r.sin.qualite - qRef, dt = (r.time - tRef) / 60;
          if (dq > 60 && r.time < base.time * 1.8) utiles.push({ x: pool[i], r: r, dv: dq, dt: dt });
        }
      } catch (e) { /* une route qui ne se calcule pas n'est pas une raison d'arreter */ }
      await new Promise((z) => setTimeout(z, 700));
    }
    if (!utiles.length) return replieRapide('aucun détour rentable');

    utiles.sort((p, q) => (q.dv / Math.max(q.dt, 1)) - (p.dv / Math.max(p.dt, 1)));
    let pris = [utiles[0].x], courant = utiles[0].r;

    // --- second tour : ce qui s'ajoute au trace deja retenu
    let mieux = null;
    for (const u of utiles.slice(1, 5)) {
      if (moi !== jeton) return;
      dit('essai d\'une deuxième route…');
      try {
        const r = await essaie(pris.concat([u.x]));
        if (r) {
          const dq = r.sin.qualite - courant.sin.qualite, dt = (r.time - courant.time) / 60;
          if (dq > 60 && r.time < base.time * 1.8
              && (!mieux || dq / Math.max(dt, 1) > mieux.rend)) {
            mieux = { x: u.x, r: r, rend: dq / Math.max(dt, 1) };
          }
        }
      } catch (e) { /* idem */ }
      await new Promise((z) => setTimeout(z, 700));
    }
    if (mieux) { pris = pris.concat([mieux.x]); courant = mieux.r; }

    if (moi !== jeton) return;
    note.remove();
    if (courant.sin.qualite <= base.sin.qualite) return replieRapide('les détours n\'apportent rien');
    if (courant.sin.qualite > base.sin.qualite) {
      courant.parVirages = true;
      courant.parQuoi = pris.sort((p, q) => p.t - q.t).map((x) => x.c.ref || x.c.n).join(' · ');
      courant.notes = pris.map((x) => x.c.note);
      S.routes.unshift(courant); S.sel = 0;
      renderRoutes(); drawRoutes(); fitRoute(); checkSurface(courant);
    }
  } catch (e) { return replieRapide('recherche en échec'); }
}

/* ---------- revetement ---------- */
const SALE = new Set(['gravel', 'dirt', 'path', 'impassable', 'sand', 'compacted']);
async function checkSurface(r) {
  if (!r || (r.dirt && r.limits)) return;
  try {
    const j = await post('/trace', {
      encoded_polyline: r.trip.legs[0].shape, costing: 'motorcycle', shape_match: 'edge_walk',
      filters: { attributes: ['edge.surface', 'edge.length', 'edge.begin_shape_index',
                              'edge.end_shape_index', 'edge.speed_limit', 'edge.road_class'],
                 action: 'include' } });
    relieLimites(r, j.edges || []);
    const segs = []; let cur = null;
    (j.edges || []).forEach((e) => {
      if (SALE.has(e.surface)) {
        if (cur && e.begin_shape_index <= cur.end + 2) { cur.end = e.end_shape_index; cur.len += e.length * 1000; }
        else { if (cur) segs.push(cur); cur = { start: e.begin_shape_index, end: e.end_shape_index, len: e.length * 1000 }; }
      } else if (cur) { segs.push(cur); cur = null; }
    });
    if (cur) segs.push(cur);
    r.dirt = segs.filter((s) => s.len > 80);
    paintDirt(S.routes.indexOf(r));
    if (r === S.routes[S.sel] && map.getSource('dirt')) {
      map.getSource('dirt').setData({ type: 'FeatureCollection',
        features: r.dirt.map((s) => ({ type: 'Feature', properties: {},
          geometry: { type: 'LineString', coordinates: r.pts.slice(s.start, s.end + 1) } })) });
    }
  } catch (e) { /* bonus : on ne casse pas l'itineraire pour un revetement inconnu */ }
}
/* ---------- limitations de vitesse ----------
 * Pacenotes interrogeait Overpass pour ses `maxspeed`. Ici elles viennent de la MEME
 * reponse que le revetement : Valhalla rend `edge.speed_limit` sur le trace deja parcouru
 * pour la surface. Zero requete supplementaire, et les indices de forme sont ceux de notre
 * propre geometrie puisque le trace est parcouru en `edge_walk`.
 *
 * Quand OSM ne porte aucun `maxspeed`, on deduit de la classe de route — et on le DIT :
 * le cadran attenue ses graduations sur les limites presumees. Un chiffre deduit ne doit
 * pas se presenter comme un chiffre releve. */
const LIMITE_PRESUMEE = { motorway: 130, trunk: 110, primary: 80, secondary: 80,
  tertiary: 80, unclassified: 80, residential: 50, service_other: 30 };

function relieLimites(r, edges) {
  const out = [];
  for (const e of edges) {
    const i0 = e.begin_shape_index, i1 = e.end_shape_index;
    if (i0 == null || i1 == null) continue;
    const lu = Number(e.speed_limit) > 0 ? Number(e.speed_limit) : 0;
    const kmh = lu || LIMITE_PRESUMEE[e.road_class] || 80;
    const der = out[out.length - 1];
    // Valhalla decoupe la route en dizaines d'aretes par carrefour : sans recollage, le
    // cadran redessinerait ses graduations tous les deux cents metres pour rien.
    if (der && der.kmh === kmh && der.implied === !lu && der.i1 >= i0 - 1) { der.i1 = i1; continue; }
    out.push({ i0, i1, kmh, source: 'osm', implied: !lu });
  }
  r.limits = out;
}

function paintDirt(i) {
  const r = S.routes[i]; if (!r || !r.dirt) return;
  const slot = $('#panel-routes').querySelector(`.route[data-i="${i}"] .dirtslot`);
  if (!slot) return;
  if (!r.dirt.length) { slot.innerHTML = ''; return; }
  const total = r.dirt.reduce((s, x) => s + x.len, 0);
  const mins = Math.max(1, Math.round(total / 1000 / 25 * 60));
  slot.innerHTML = `<div class="dirt-note"><div style="font-size:17px">&#9888;</div>
    <div><div class="dn">${(total / 1000).toFixed(1)} km de chemin · ~${mins} min</div>
    <div class="dd">${r.dirt.length} tronçon${r.dirt.length > 1 ? 's' : ''} non revêtu${r.dirt.length > 1 ? 's' : ''}</div></div></div>`;
}

/* ---------- spots ----------
 * Un spot est une ROUTE, pas un point : le dessiner par un segment droit entre ses deux
 * bouts ne voulait rien dire. On garde donc la geometrie routee — celle-la meme qui sert
 * a calculer le score — et c'est elle qu'on affiche. Tant qu'elle n'est pas connue, on
 * n'affiche rien plutot qu'une ligne inventee. */
let SPOTS = [];
const traces = JSON.parse(localStorage.getItem('spotTraces') || '{}');

function dessineSpots() {
  if (!map.getSource('spots')) return;
  const liste = S.spotsVus || SPOTS;
  const feats = liste.filter((s) => traces[s.id] && traces[s.id].length > 1).map((s) => ({
    type: 'Feature', properties: { n: s.name },
    geometry: { type: 'LineString', coordinates: traces[s.id] } }));
  map.getSource('spots').setData({ type: 'FeatureCollection', features: feats });
  return feats;
}

function cadreSpots() {
  const tous = (S.spotsVus || SPOTS).filter((s) => traces[s.id]).flatMap((s) => traces[s.id]);
  if (tous.length < 2) return;
  let minx = 180, miny = 90, maxx = -180, maxy = -90;
  tous.forEach((p) => { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
                        miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]); });
  const b = $('#panel').getBoundingClientRect();
  map.fitBounds([[minx, miny], [maxx, maxy]],
    { padding: { top: Math.min(b.bottom + 16, innerHeight * 0.5), bottom: 70, left: 28, right: 28 } });
}

/* Un col se decrit par un POINT, pas par un segment : c'est le passage qui compte. Pour
 * le mesurer, on fait calculer un itineraire entre deux points places de part et d'autre
 * — le routeur passe forcement par le col, et la portion obtenue est la vraie montee
 * suivie de la vraie descente. Les routes d'Ile-de-France, elles, gardent leur segment
 * debut → fin. */
function etapesDuSpot(sp) {
  if (sp.point) {
    const d = 0.045;   // ~5 km de part et d'autre
    return [{ lat: sp.point[0] + d, lon: sp.point[1] },
            { lat: sp.point[0], lon: sp.point[1] },
            { lat: sp.point[0] - d, lon: sp.point[1] }];
  }
  return [{ lat: sp.start[0], lon: sp.start[1] }, { lat: sp.end[0], lon: sp.end[1] }];
}

function distDeMoi(sp) {
  if (!S.me) return 0;
  const p = sp.point || sp.start;
  return dist(S.me, [p[1], p[0]]);
}

const SPOTS_AFFICHES = 15;

async function montreSpots() {
  if (!SPOTS.length) { try { SPOTS = await (await fetch('/moto/spots.json')).json(); } catch (e) { return; } }
  /* La liste couvre toute la France : l'afficher entiere n'aurait aucun sens au guidon,
   * et la noter entiere voudrait dire cent appels au routeur. On ne montre que les plus
   * proches de l'endroit ou l'on est. */
  const proches = SPOTS.slice().sort((a, b) => distDeMoi(a) - distDeMoi(b)).slice(0, SPOTS_AFFICHES);
  const notes = JSON.parse(localStorage.getItem('spotScores') || '{}');
  const km = (sp) => S.me ? (distDeMoi(sp) / 1000 < 10
    ? (distDeMoi(sp) / 1000).toFixed(1) + ' km' : Math.round(distDeMoi(sp) / 1000) + ' km') : '';

  $('#panel-routes').innerHTML = '<div class="sub">Les ' + proches.length
    + ' spots les plus proches · touche pour y aller</div>'
    + proches.map((sp, i) => `<div class="spotline" data-s="${i}">
        <div><div class="n">${esc(sp.name)}</div>
        <div class="d">${esc(sp.ref || '')}${sp.ref ? ' · ' : ''}${esc(sp.area)}${S.me ? ' · ' + km(sp) : ''}</div></div>
        <div class="v" id="sc-${sp.id}">${notes[sp.id] ? notes[sp.id].score.toFixed(1) : '…'}</div></div>`).join('');

  $('#panel-routes').querySelectorAll('[data-s]').forEach((el) => el.addEventListener('click', () => {
    const sp = proches[+el.dataset.s];
    if (sp.point) {
      S.pts.push({ lon: sp.point[1], lat: sp.point[0], name: sp.name });
    } else {
      // une route se parcourt : on ajoute ses deux bouts, sinon on s'arrete a l'entree.
      S.pts.push({ lon: sp.start[1], lat: sp.start[0], name: sp.name + ' (entrée)' });
      S.pts.push({ lon: sp.end[1], lat: sp.end[0], name: sp.name + ' (sortie)' });
    }
    S.spots = false; $('#pill-spots').classList.remove('on');
    renderWp(); calcul();
  }));

  S.spotsVus = proches;
  dessineSpots(); cadreSpots();

  for (const sp of proches) {
    if (traces[sp.id]) continue;
    try {
      const j = await post('/route', {
        locations: etapesDuSpot(sp),
        costing: 'motorcycle', costing_options: { motorcycle: { use_highways: 0, use_tolls: 0 } },
        directions_options: { units: 'kilometers' } });
      const pts = [];
      const man = [];
      j.trip.legs.forEach((l) => {
        const d = decodePolyline(l.shape, 6), base = pts.length;
        (l.maneuvers || []).forEach((m) => man.push(Object.assign({}, m,
          { begin_shape_index: m.begin_shape_index + base })));
        pts.push.apply(pts, base ? d.slice(1) : d);
      });
      const noeuds = man.map((m) => pts[Math.min(m.begin_shape_index, pts.length - 1)]).filter(Boolean);
      const sin = sinuosite(pts, noeuds);
      notes[sp.id] = { score: sin.score, turns: sin.turns.length };
      traces[sp.id] = pts.map((q) => [+q[0].toFixed(5), +q[1].toFixed(5)]);
      localStorage.setItem('spotScores', JSON.stringify(notes));
      try { localStorage.setItem('spotTraces', JSON.stringify(traces)); } catch (e) { /* quota */ }
      const el = document.getElementById('sc-' + sp.id);
      if (el) el.textContent = sin.score.toFixed(1);
      if (S.spots) dessineSpots();
    } catch (e) { /* on reessaiera */ }
    await new Promise((r) => setTimeout(r, 1100));
  }
  if (S.spots) cadreSpots();
}

/* ---------- guidage ---------- */
async function wakeOn() {
  try {
    if (!('wakeLock' in navigator)) throw new Error('non gere');
    S.wake = await navigator.wakeLock.request('screen');
    S.wake.addEventListener('release', () => { $('#f-wake').className = 'off'; });
    $('#f-wake').className = 'on'; return true;
  } catch (e) { $('#f-wake').className = 'off'; return false; }
}
// Le verrou saute des que l'app passe en arriere-plan : sans ce rattrapage, un appel
// entrant eteint l'ecran pour tout le reste du trajet.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.guiding) wakeOn();
});
$('#f-wake').addEventListener('click', async () => {
  if (S.wake) { try { await S.wake.release(); } catch (e) {} S.wake = null; $('#f-wake').className = 'off'; }
  else if (!await wakeOn()) toast('Verrou d\'écran refusé par le navigateur');
});
function dire(txt) {
  try { const u = new SpeechSynthesisUtterance(txt); u.lang = 'fr-FR'; u.rate = 1.05;
        speechSynthesis.speak(u); } catch (e) {}
}

async function startNav() {
  const r = S.routes[S.sel]; if (!r) return;
  S.guiding = true; S.taken = 0; S.spoken = new Set();
  /* Le bandeau de guidage ne se montre pas pendant la ceremonie : on doit voir la carte
   * perdre ses couleurs, pas une interface posee par-dessus. Il attend le retour a la
   * carte. */
  $('#nav').hidden = !!S.modeNotes; $('#panel').style.display = 'none';
  otePick(); $('#legend').style.display = 'none';
  $('#nav-sec').textContent = S.pts.length ? S.pts[S.pts.length - 1].name : '';
  $('#nav-dirt').hidden = !(r.dirt && r.dirt.length);
  if (r.dirt && r.dirt.length) {
    const t = r.dirt.reduce((s, x) => s + x.len, 0);
    $('#nav-dirt').innerHTML = `<div class="dn">${(t / 1000).toFixed(1)} km de chemin sur le parcours</div>`;
  }
  if (!await wakeOn()) toast('L\'écran peut s\'éteindre : ce navigateur refuse le verrou');
  /* En mode notes, la carte NE BOUGE PAS : la ceremonie doit faire noircir l'endroit
   * exact qu'on regardait en appuyant sur « Y aller ». Cadrer d'abord cassait le lien
   * entre les deux images. Le cadrage de guidage est pris au retour a la carte. */
  if (!S.modeNotes) map.easeTo({ zoom: 15, pitch: 55 });
  /* Le mode Pacenotes prepare son propre periple : il detecte les virages sur la
   * GEOMETRIE, avec ses propres seuils, et simplifie le trace par palier de zoom.
   * Rien n'est partage avec le moteur de sinuosite — ce sont deux lectures
   * differentes de la meme route. */
  if (typeof Pacenotes !== 'undefined') {
    // Les limites viennent d'ordinaire du releve de revetement, lance au calcul de
    // l'itineraire. S'il n'a pas eu lieu — itineraire restaure, releve en echec — on le
    // declenche ici : le cadran tourne entre-temps sur son echelle provisoire.
    if (!r.limits) checkSurface(r).then(() => { if (r.limits) Pacenotes.limites(r.limits); });
    Pacenotes.prepare(r.pts, S.pts.map((q) => [q.lon, q.lat]), r.limits);
    S.decor = moissonneDecor(); S.decorAt = r.pts[0];
    if (S.modeNotes) ceremonieDepart();
  }

  S.watch = navigator.geolocation.watchPosition(onFix,
    (e) => toast('GPS perdu : ' + e.message),
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}
/* ---------- le decor des notes de rallye ----------
 * Pacenotes allait chercher les routes voisines sur le serveur, par Overpass. Ici elles
 * sont deja la : MapLibre a telecharge les tuiles vectorielles autour du pilote pour
 * peindre la carte. On les lit dans la source, c'est gratuit et immediat — aucun reseau,
 * aucune attente, et le decor suit exactement la zone affichee.
 * Rang 1 pour les axes (ils situent), rang 0 pour le reste (ils meublent).
 * On ne retire pas la portion qui se confond avec l'itineraire : le trace fait 7 px de
 * blanc par-dessus 3,5 px de gris, il la couvre entierement. */
const DECOR_AXES = new Set(['motorway', 'trunk', 'primary', 'secondary']);
const DECOR_RUES = new Set(['tertiary', 'minor', 'service', 'track']);

/* Le decor s'ACCUMULE d'un releve a l'autre au lieu d'etre refait a neuf. MapLibre ne
 * garde que les tuiles du cadre courant : juste apres un changement de zoom, la source est
 * vide le temps du telechargement, et un releve a cet instant rendait une liste vide — les
 * routes voisines disparaissaient, puis revenaient. En gardant ce qu'on a deja vu, le
 * decor ne fait que s'enrichir ; on elague seulement ce qui s'eloigne du pilote. */
const decorVu = new Map();
const DECOR_MAX = 4000;        // troncons gardes en memoire
const DECOR_OUBLI = 9000;      // m : au-dela du pilote, on oublie

function moissonneDecor() {
  let brut;
  try { brut = map.querySourceFeatures('o', { sourceLayer: 'transportation' }); }
  catch (e) { return S.decor; }
  const out = [];
  const vus = new Set();
  for (const f of brut) {
    const cl = f.properties && f.properties.class;
    const axe = DECOR_AXES.has(cl);
    if (!axe && !DECOR_RUES.has(cl)) continue;
    const g = f.geometry;
    if (!g) continue;
    const lignes = g.type === 'MultiLineString' ? g.coordinates
                 : g.type === 'LineString' ? [g.coordinates] : [];
    for (const pts of lignes) {
      if (!pts || pts.length < 2) continue;
      // Les tuiles se recouvrent et un meme troncon revient decoupe : sans dedoublonnage
      // on repeint dix fois la meme rue, et le filigrane devient opaque.
      const cle = pts[0][0].toFixed(5) + ',' + pts[0][1].toFixed(5) + '>' +
                  pts[pts.length - 1][0].toFixed(5) + ',' + pts[pts.length - 1][1].toFixed(5);
      if (vus.has(cle)) continue;
      vus.add(cle);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of pts) {
        if (q[0] < x0) x0 = q[0];
        if (q[0] > x1) x1 = q[0];
        if (q[1] < y0) y0 = q[1];
        if (q[1] > y1) y1 = q[1];
      }
      out.push({ pts, rang: axe ? 1 : 0, x0, y0, x1, y1, cle });
    }
  }
  for (const t of out) decorVu.set(t.cle, t);
  return elagueDecor();
}

/** Garde la memoire bornee : on oublie ce qui est loin derriere, jamais ce qui est pres. */
function elagueDecor() {
  const ici = S.me;
  if (ici && decorVu.size > DECOR_MAX) {
    for (const [cle, t] of decorVu) {
      const d = dist([(t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2], ici);
      if (d > DECOR_OUBLI) decorVu.delete(cle);
      if (decorVu.size <= DECOR_MAX) break;
    }
  }
  return [...decorVu.values()];
}

/** Releve le decor si le pilote s'est deplace : inutile de rejouer la requete a chaque fix. */
function majDecor(here) {
  if (S.decorAt && dist(S.decorAt, here) < 300 && S.decor.length) return;
  S.decorAt = here;
  S.decor = moissonneDecor();
}

/* Chaque fois que la carte a fini de charger ses tuiles, on en profite : c'est exactement
 * le moment ou de nouvelles routes sont disponibles. Sans cela il fallait attendre d'avoir
 * roule trois cents metres pour que le decor se complete. */
map.on('idle', () => {
  if (!S.pacenotes && !S.ceremonie) return;
  S.decor = moissonneDecor();
});

/* ---------- la ceremonie de depart ----------
 * Entre la carte de choix — pleine de couleurs, de pastilles et de variantes — et les
 * notes de rallye — un trait blanc sur du noir — il y a tout un vocabulaire qui tombe.
 * Couper net donnait l'impression d'avoir change d'application. On fait donc le chemin
 * a vue : les variantes et les pastilles s'effacent, la carte perd ses couleurs, le
 * trace devient blanc. Quand il ne reste que le trait, on marque une seconde d'arret —
 * c'est elle qui fait comprendre que la carte et les notes montrent la MEME route — puis
 * on bascule.
 *
 * Le noir et blanc est fait par un filtre CSS sur la toile de la carte, pas en
 * retouchant trente couleurs du style : `brightness(.62)` puis `contrast(4)` place le
 * pivot du contraste entre la voirie et le blanc, donc le fond tombe a zero pendant que
 * le trace monte a 250. La voirie, au milieu, atterrit a 51 — le gris exact du filigrane
 * des notes de rallye. La carte noir et blanc EST deja l'image des notes. */
const CER_FONDU = 600;    // ms : variantes et pastilles s'effacent
const CER_MONO = 900;     // ms : la carte perd ses couleurs
const CER_PAUSE = 1000;   // ms : l'arret sur la carte noir et blanc
const CER_BASCULE = 350;  // ms : les notes se posent par-dessus

const CER_COUCHES = ['route-alt', 'poi-loin', 'poi-marques', 'poi-pres',
                     'spots-casing', 'spots-line', 'spots-label', 'turns-dot',
                     'road-label', 'place-label'];

/** Opacites d'origine, relevees au premier passage : c'est ce qu'on remet au retour. */
const cerOrigine = new Map();

function cerProps(id) {
  const c = map.getLayer(id);
  if (!c) return [];
  return c.type === 'symbol' ? ['icon-opacity', 'text-opacity']
       : c.type === 'line' ? ['line-opacity']
       : c.type === 'circle' ? ['circle-opacity', 'circle-stroke-opacity'] : [];
}

function cerOpacite(cible, ms) {
  for (const id of CER_COUCHES) {
    for (const prop of cerProps(id)) {
      const cle = id + '/' + prop;
      try {
        if (!cerOrigine.has(cle)) {
          const v = map.getPaintProperty(id, prop);
          cerOrigine.set(cle, v === undefined ? 1 : v);
        }
        map.setPaintProperty(id, prop + '-transition', { duration: ms, delay: 0 });
        map.setPaintProperty(id, prop, cible === null ? cerOrigine.get(cle) : cible);
      } catch (e) { /* une couche peut manquer si le style n'est pas pret */ }
    }
  }
}

/* Le trace est peint par un DEGRADE (c'est lui qui permet de le faire se tracer) et un
 * degrade ne se transitionne pas : on l'interpole a la main, image par image. */
const cerMelange = (a, b, t) => '#' + [0, 1, 2].map((i) => {
  const x = parseInt(a.substr(1 + 2 * i, 2), 16), y = parseInt(b.substr(1 + 2 * i, 2), 16);
  return Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
}).join('');

let cerJeton = 0;

function cerTrace(versBlanc, ms) {
  const jeton = ++cerJeton;
  const t0 = performance.now();
  const pas = () => {
    if (jeton !== cerJeton) return;
    const t = Math.min(1, (performance.now() - t0) / ms);
    const k = versBlanc ? t : 1 - t;
    try {
      map.setPaintProperty('route-line', 'line-gradient',
        degrade(cerMelange('#007AFF', '#FFFFFF', k), 1));
      map.setPaintProperty('route-casing', 'line-gradient',
        degrade(cerMelange('#0062D6', '#000000', k), 1));
    } catch (e) { return; }
    if (t < 1) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}

const attends = (ms) => new Promise((ok) => setTimeout(ok, ms));

/* Remet la carte dans son etat de depart, SANS transition : une ceremonie qui demarre
 * depuis l'etat d'arrivee ne montre rien. C'est ce qui manquait au deuxieme trajet. */
function cerReinitialise() {
  const m = $('#map');
  m.style.transition = 'none';
  m.classList.remove('mono');
  cerOpacite(null, 0);
  cerTrace(false, 0);
  void m.offsetWidth;            // force le recalcul avant de rendre la transition
  m.style.transition = '';
}

/* Cap du trace au point le plus proche : il faut une orientation des le premier rendu,
 * sinon les notes s'affichent couchees puis se redressent au premier relevé GPS. */
function capSurTrace(r, p) {
  const { i } = nearestIndex(r.pts, p);
  const j = Math.min(r.pts.length - 1, i + 3);
  if (j === i) return 0;
  const a = r.pts[i], b = r.pts[j];
  const la = a[1] * Math.PI / 180, lb = b[1] * Math.PI / 180;
  const dl = (b[0] - a[0]) * Math.PI / 180;
  return Math.atan2(Math.sin(dl) * Math.cos(lb),
                    Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dl));
}

/* Les notes mettaient une seconde a apparaitre : montees seulement a la bascule, leur
 * toile n'avait pas encore de taille, le cadran n'etait pas construit et les cartons
 * attendaient le premier relevé GPS — qui ne vient qu'une fois par seconde. On les monte
 * donc des le DEBUT de la ceremonie, a opacite zero : pendant que la carte noircit, tout
 * se mesure, se construit et se peint derriere le rideau. Il ne reste qu'un fondu a
 * jouer sur un ecran deja complet. */
function amorcePacenotes() {
  const r = S.routes[S.sel];
  if (!r || typeof Pacenotes === 'undefined') return;
  Pacenotes.mesure();
  const p = S.me || r.pts[0];
  S.decor = moissonneDecor();
  S.decorAt = p;
  Pacenotes.maj(p, capSurTrace(r, p), 0, S.decor);
}

async function ceremonieDepart() {
  S.ceremonie = true;
  cerReinitialise();
  $('#fabs').classList.add('parti');
  $('#pn').hidden = false;
  $('#pn').classList.add('entre');
  S.pacenotes = true;            // le guidage alimente les notes des maintenant
  requestAnimationFrame(amorcePacenotes);
  await attends(50);             // le temps que l'etat de depart soit peint
  if (!S.guiding) return;
  cerOpacite(0, CER_FONDU);
  cerTrace(true, CER_MONO);
  $('#map').classList.add('mono');
  await attends(Math.max(CER_FONDU, CER_MONO) + CER_PAUSE);
  S.ceremonie = false;
  if (!S.guiding) return;        // itineraire abandonne pendant l'arret
  ouvrePacenotes(true);
}

/** Retour a la carte : on remet les couleurs, sans ceremonie — on n'annonce pas un retour. */
function cerRetour() {
  $('#map').classList.remove('mono');
  $('#fabs').classList.remove('parti');
  cerOpacite(null, 300);
  cerTrace(false, 300);
}

/* ---------- bascule carte / notes de rallye ----------
 * Deux lectures de la meme route, et on passe de l'une a l'autre sans rien interrompre :
 * le guidage continue de tourner derriere, c'est seulement l'ecran qui change. */
function ouvrePacenotes(enFondu) {
  S.pacenotes = true; S.modeNotes = true;
  $('#pn').hidden = false;
  if (enFondu) {
    // Les notes se posent PAR-DESSUS la carte noir et blanc, elles ne la remplacent pas :
    // c'est ce recouvrement qui donne la continuite entre les deux ecrans.
    $('#pn').classList.add('entre');
    requestAnimationFrame(() => requestAnimationFrame(() => $('#pn').classList.remove('entre')));
  }
  $('#nav').hidden = true;
  /* La carte continue de tourner derriere, invisible : on l'ecarte d'un cran et demi
   * pour que les tuiles chargees couvrent les 1,4 km de portee des notes a vive allure.
   * A z15 le decor s'arretait net en haut de l'ecran. */
  /* Le recul attend la fin du fondu : pendant les 350 ms ou les notes sont encore
   * translucides, on verrait la carte s'ecarter derriere elles. */
  S.decorAt = null;
  setTimeout(() => {
    if (!S.pacenotes) return;
    map.easeTo({ zoom: 13.5, duration: 0 });
    // Les tuiles du nouveau cran arrivent apres le mouvement ; c'est le `on('idle')`
    // general qui les ramassera.
  }, enFondu ? CER_BASCULE : 0);
  // La toile doit etre mesuree APRES l'affichage : a `hidden` elle n'a pas de taille,
  // et le trace se dessinait dans un cadre de zero pixel.
  requestAnimationFrame(() => { if (typeof Pacenotes !== 'undefined') Pacenotes.mesure(); });
}

function fermePacenotes() {
  S.pacenotes = false; S.modeNotes = false;
  $('#pn').hidden = true;
  $('#pn').classList.remove('entre');
  cerRetour();
  $('#nav').hidden = false;
  // Le cadrage de guidage est pris ICI, pas au depart : c'est le retour a la carte qui
  // en a besoin.
  map.easeTo({ zoom: 15, pitch: 55, duration: 300 });
  map.resize();
}

$('#nav-mode').addEventListener('click', () => ouvrePacenotes(false));
$('#pn-mode').addEventListener('click', fermePacenotes);
$('#pn-quit').addEventListener('click', () => { fermePacenotes(); stopNav(); });
addEventListener('resize', () => { if (S.pacenotes && typeof Pacenotes !== 'undefined') Pacenotes.mesure(); });

$('#nav-stop').addEventListener('click', stopNav);
async function stopNav() {
  S.guiding = false;
  if (S.watch != null) navigator.geolocation.clearWatch(S.watch);
  S.watch = null;
  if (S.wake) { try { await S.wake.release(); } catch (e) {} S.wake = null; $('#f-wake').className = 'off'; }
  $('#nav').hidden = true; $('#pn').hidden = true; S.pacenotes = false;
  // La preference repart a sa valeur par defaut : CARTE se choisit pour un trajet, pas
  // une fois pour toutes.
  S.modeNotes = true; S.ceremonie = false;
  decorVu.clear(); S.decor = []; S.decorAt = null;
  $('#pn').classList.remove('entre');
  // Sans cela la carte restait en noir et blanc, variantes et pastilles effacees — et la
  // ceremonie suivante n'avait plus rien a jouer.
  cerRetour();
  $('#panel').style.display = '';
  $('#legend').style.display = S.poi ? '' : 'none';
  map.easeTo({ pitch: 0 });
  if (S.taken) toast(`Sortie terminée · ${S.taken} virages pris`);
}

function nearestIndex(pts, p) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < pts.length; i++) { const d = dist(pts[i], p); if (d < bd) { bd = d; best = i; } }
  return { i: best, d: bd };
}

function onFix(pos) {
  const c = pos.coords;
  setMe(c.longitude, c.latitude, c.heading);
  const r = S.routes[S.sel]; if (!r) return;
  const here = [c.longitude, c.latitude];
  const { i, d } = nearestIndex(r.pts, here);

  let rest = 0;
  for (let k = i; k < r.pts.length - 1; k++) rest += dist(r.pts[k], r.pts[k + 1]);
  const remT = r.time * (rest / Math.max(r.dist, 1));
  $('#nav-km').textContent = fmtKm(rest);
  $('#nav-rem').textContent = fmtDur(remT);
  $('#nav-eta').textContent = eta(remT);
  $('#nav-left').textContent = fmtKm(rest);

  const man = r.man.find((m) => m.begin_shape_index > i) || r.man[r.man.length - 1];
  if (man) {
    let dm = 0;
    for (let k = i; k < Math.min(man.begin_shape_index, r.pts.length - 1); k++) dm += dist(r.pts[k], r.pts[k + 1]);
    $('#nav-dist').textContent = dm > 950 ? (dm / 1000).toFixed(1) + ' km' : Math.round(dm / 10) * 10 + ' m';
    $('#nav-street').textContent = (man.street_names && man.street_names[0]) || man.instruction || '';
    $('#nav-arrow').innerHTML = flecheDe(man.type);
    const key = 'm' + man.begin_shape_index;
    if (dm < 220 && !S.spoken.has(key)) {
      S.spoken.add(key); dire(man.verbal_pre_transition_instruction || man.instruction || '');
    }
  }

  const cible = r.sin.hairpins.map((t) => ({ t, d: dist(t.pt, here) }))
    .filter((x) => x.d < 500).sort((a, b) => a.d - b.d)[0];
  if (cible) {
    $('#nav-warn').hidden = false;
    $('#warn-t').textContent = `Épingle dans ${Math.round(cible.d / 10) * 10} m`;
    $('#warn-s').textContent = `Rayon ${Math.round(cible.t.rmin)} m · conseillé ${cible.t.kmh} km/h`;
    const k = 'h' + Math.round(cible.t.at);
    if (cible.d < 320 && !S.spoken.has(k)) { S.spoken.add(k); dire('Épingle serrée, ' + cible.t.kmh + ' kilomètres heure'); }
  } else $('#nav-warn').hidden = true;

  const pris = r.sin.turns.filter((t) => t.i1 < i).length;
  if (pris > S.taken) S.taken = pris;
  $('#lean-n').textContent = S.taken;
  $('#nav-turn').textContent = S.taken + ' / ' + r.sin.turns.length;
  if (c.speed && cible && cible.d < 60) majAngle(c.speed, cible.t.rmin);
  if (d > 120) $('#nav-street').textContent = 'hors itinéraire';
  /* Pendant la ceremonie de depart, la carte ne suit PAS le pilote : le premier relevé
   * arrive dans la seconde qui suit l'appui sur « Y aller » — souvent une position en
   * cache, donc immediatement — et recentrait la carte juste avant que l'animation ne
   * commence. C'etait ca, « la carte bouge avant l'animation » : pas le cadrage de
   * guidage, qui avait pourtant ete retire, mais le suivi GPS. */
  if (!S.ceremonie) map.easeTo({ center: here,
    bearing: (typeof c.heading === 'number' && !isNaN(c.heading)) ? c.heading : map.getBearing(),
    duration: 700 });

  if (S.pacenotes && typeof Pacenotes !== 'undefined') {
    const cap = (typeof c.heading === 'number' && !isNaN(c.heading)) ? c.heading * Math.PI / 180 : 0;
    const kmh = c.speed ? c.speed * 3.6 : 0;
    majDecor(here);
    const e = Pacenotes.maj(here, cap, kmh, S.decor);
    if (e) {
      const hors = e.ecart > 45;
      $('#pn-banner').hidden = !hors;
      // Le bandeau couperait le cadran en deux : il descend le temps de l'alerte.
      $('#pn').classList.toggle('off', hors);
      $('#pn-remain').textContent = fmtKm(e.reste);
      $('#pn-eta').textContent = eta(r.time * (e.reste / Math.max(r.dist, 1)));
      $('#pn-street').textContent = (man && man.street_names && man.street_names[0]) || '';
    }
  }
}

/* tan(angle) = v2 / (R g). C'est une ESTIMATION geometrique, pas une mesure : l'app ne
 * lit pas la centrale inertielle pendant que le telephone vibre sur un guidon. */
function majAngle(v, R) {
  if (!v || !R || !isFinite(R)) return;
  const a = Math.atan((v * v) / (R * 9.81)) * 180 / Math.PI;
  if (a > (S.leanMax || 0) && a < 55) { S.leanMax = a; $('#lean-v').textContent = Math.round(a) + '°'; }
}

function flecheDe(type) {
  if ([16, 17, 18, 24, 26].includes(type)) return '&#8631;';
  if ([19, 20, 21, 25, 27].includes(type)) return '&#8630;';
  if ([9, 10].includes(type)) return '&#8630;';
  if ([4, 5, 6].includes(type)) return '&#9873;';
  return '&#8593;';
}

/* Lien partageable : /moto?to=lon,lat&nom=… — sert aussi a eprouver le calcul. */
function lienEntrant() {
  const q = new URLSearchParams(location.search);
  if (q.get('spots')) {                      // /moto?spots=1 : ouvre directement les spots
    S.spots = true; $('#pill-spots').classList.add('on');
    setTimeout(montreSpots, 400);
  }
  const to = q.get('to'); if (!to) return;
  const [lo, la] = to.split(',').map(Number);
  if (Number.isFinite(lo) && Number.isFinite(la)) {
    S.pts.push({ lon: lo, lat: la, name: q.get('nom') || 'Destination partagée' });
  }
  renderWp();
  const go = () => S.me ? calcul() : setTimeout(go, 600);
  setTimeout(go, 800);
}

renderWp();
locate(true);
lienEntrant();

/* Le service worker n'est enregistre qu'une fois la carte en place. Il prend la main en
 * cours de page (`clients.claim`) : s'il arrive pendant le chargement du style, il
 * s'interpose sur les tuiles au pire moment. */
setTimeout(() => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/moto/sw.js').catch(() => {});
}, 4000);
