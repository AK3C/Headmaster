# Curvyroads — app de navigation moto

Servie par phone_director sur **`/moto`** :
`https://pd-cloud.tail39a2cc.ts.net:8787/moto` — à poser sur l'écran d'accueil.

## Ce qu'il y a dedans

| Fichier | Rôle |
|---|---|
| `index.html` | la coque : carte plein écran, panneau flottant, écran de guidage |
| `app.js` | recherche, itinéraires, spots, guidage, verrou d'écran |
| `sinuosite.js` | **le moteur de mesure** — isolé exprès, c'est la seule partie éprouvable hors navigateur |
| `test-sinuosite.js` | `node test-sinuosite.js` — droite, cercle de 50 m, puis la vraie D91 |
| `style.json` | style MapLibre, nuancier néon |
| `spots.json` | spots de toute la France, **aucun score écrit en dur** |
| `sw.js` | hors ligne léger : coque + tuiles déjà vues |

## L'interface

La carte occupe tout l'écran et **reste libre** : l'interface est un panneau flottant en
haut à gauche, dans l'esprit de la fiche « Itinéraire » de Plans — modes, liste d'étapes
avec poignées de réordonnancement, pastilles. Il se replie d'un geste sur son chevron.

**Toucher la carte** pose un marqueur ambre et ouvre une carte en bas : nom du lieu, puis
deux boutons — *Étape* ou *Destination*. Rien ne s'ajoute à l'itinéraire par accident.

**Ce qui est nommé a toujours la priorité.** Poser un point libre à côté d'un nom affiché
ne sert à rien : si une ville, un point de vue, un spot ou une route est écrit à l'écran,
c'est lui qu'on vise. L'app ratisse un carré de 26 px autour du doigt (un doigt ne vaut
pas un pixel), prend le plus proche et **cale le marqueur dessus**.

Deux chemins d'accrochage, volontairement séparés :
- **nos propres objets** (lieux, spots) sont mesurés en JavaScript à partir des données en
  mémoire — aucune dépendance au moteur de rendu ;
- les **étiquettes des tuiles** (villes, routes) passent par `queryRenderedFeatures`, qui
  ne rend que ce qui est effectivement dessiné.

Un **point libre** ne se pose que dans le seul cas où il a un sens : zoom ≥ 14 **et** aucun
nom alentour. Au large et loin de tout, on rend la **commune la plus proche** et le marqueur
se cale sur elle — à cette échelle un pixel couvre des centaines de mètres, désigner autre
chose serait du hasard.

Les **lieux** s'affichent en pastilles rondes à la façon de Plans — disque coloré, liseré
clair, pictogramme : œil (vue), goutte (eau), arche (pont), clé (moto), pompe (essence).
Elles sont fabriquées à la volée en SVG et enregistrées comme images de carte : pas de
planche de sprites à maintenir, et le dessin reste net sur tous les écrans. L'encre du
pictogramme suit la clarté de la pastille — trois des cinq couleurs sont claires, un
pictogramme blanc y serait invisible.

Affichage par zoom : vues, plans d'eau et grands ponts dès le niveau 10 ; garages et
stations à partir du 13 — une station n'a d'intérêt qu'une fois près du guidon.

Trois filtres côté serveur, sinon la carte devient illisible :
- **taille minimale** : 250 m pour un plan d'eau, 120 m pour un pont. On veut « le lac »
  et « le grand pont », pas chaque bassin d'orage ;
- **stations SP98 uniquement** (`fuel:octane_98=yes`). Réserve à connaître : seules les
  stations *explicitement taguées* passent, donc il en manque — 17 stations dans la zone
  de test, 13 retenues ;
- **points de vue notés** : voir plus bas.

### Choisir les points de vue

La première version ne choisissait rien : tout `tourism=viewpoint` atterrissait sur la
carte — onze pastilles dans une seule vue, dont des bancs face à un étang.

Chacun est noté sur ce que la base sait de lui : un nom (+2), une fiche Wikipédia (+2),
`viewpoint=panorama` (+1,5), une direction de regard (+0,6), une altitude (+0,5), une
photo (+0,8), un accès privé (−3). Un point de vue que quelqu'un a pris la peine de nommer
ou d'orienter vaut presque toujours l'arrêt ; un nœud nu posé sans un tag, presque jamais.

Puis deux coupes : l'**éclaircie** (deux points de vue à moins de 400 m donnent la même
vue, on garde le mieux renseigné) et le **plafond à 70 %**. Mesuré : 11 → 7, −36 %.
Limite assumée : là où OSM est pauvre en tags, les notes sont toutes nulles et le plafond
coupe entre égaux.

## Le mode Virages

C'est le point dur, et les trois premières idées étaient fausses — la mesure l'a dit :

1. interdire les voies rapides : « sans voie rapide » et « sinueux » rendaient le **même**
   tracé ;
2. détours latéraux à l'aveugle : six essais, tous entre 3,3 et 3,5 de sinuosité, pour
   20 km de plus ;
3. forcer le passage par le **milieu** des belles routes : le routeur les effleure et
   repart par le plus rapide — résultat **−8 %** de virages pour **+31 %** de temps.

Ce qui marche : le serveur classe les routes du couloir (`/moto/api/curvy` — Overpass
autour du tracé, recollage des tronçons OSM, mesure), puis le client les essaie **une par
une**, en entrant par un bout et en sortant par l'autre, et mesure à chaque fois. Il garde
celle qui rapporte le plus par minute perdue, puis tente d'en ajouter une seconde. Rien
n'est forcé : si aucun détour ne fait mieux, il ne se passe rien.

Trois réglages portent tout le caractère du mode :

- **on juge sur la qualité, pas sur les kilomètres en courbe.** La qualité, ce sont les
  mètres en courbe pondérés par la sévérité du virage, **au carré**. Dix kilomètres de
  courbes molles ne valent pas un kilomètre d'épingles — et c'est pourtant ce que le
  simple cumul laissait croire ;
- **les liaisons sont calculées en mode rapide** (`use_highways: 0.6`). Mieux vaut filer
  droit et vite jusqu'à la prochaine zone de virages que d'enchaîner des courbes médiocres
  pour « faire du sinueux » tout le long. Les essais sont donc comparés à un **squelette
  rapide de référence**, pas au trajet sans voie rapide : sinon on compare des liaisons
  rapides à des liaisons lentes et tout ressort négatif ;
- **les communales d'abord.** Une voie `unclassified` — la route sans numéro, celle qui
  relie deux hameaux — est majorée de 45 %, une `tertiary` de 15 %, une `secondary`
  minorée de 20 %. Et les voies sans nom ni numéro sont recollées par connexité : les
  écarter, comme le faisait la première version, revenait à supprimer du classement
  précisément les routes qu'on cherche.

Une route dont le virage le plus serré dépasse **110 m de rayon** est écartée : elle ne se
parcourt pas, elle se subit.

Villejuif → Dampierre, résultat mesuré : **+42 % de qualité, 20 épingles contre 9**, et
**77 min contre 79** — plus de virages *et* plus vite que le trajet sans voie rapide, par
la Rue de la Gruerie et l'Avenue de l'Union.

## Le principe

Un routeur ne connaît pas la notion de virage. On lui demande donc seulement d'éviter
les voies rapides et les péages, puis on **mesure** le tracé rendu : rayon de courbure
point par point, à pas constant de 15 m. Tout le reste en découle — le score, le profil,
les alertes d'épingle, le tri des alternatives.

Deux détails qui changent tout :
- **hystérésis** sur la détection : on entre dans un virage sous 150 m de rayon, on n'en
  sort qu'après deux échantillons franchement redressés. Sans ça une épingle compte double ;
- **les points de manœuvre du routeur servent de filtre** : un carrefour, un giratoire et
  une bretelle ne sont pas des virages. C'est exactement ce qui les distingue d'une courbe
  de route. Sans ce filtre, une traversée de banlieue ressortait plus sinueuse qu'un col.

## Services utilisés

- **Valhalla** public (`valhalla1.openstreetmap.de`), profil `motorcycle` : c'est lui qui
  porte `use_highways`, `use_tolls` et `use_trails` — les trois modes en sortent directement.
- **Valhalla `trace_attributes`** pour le revêtement arête par arête → les tronçons de terre.
- **Nominatim** pour la recherche et le géocodage inverse, **OpenFreeMap** pour les tuiles.
- **Overpass** pour les lieux affichés sur la carte, avec cache disque de 7 jours par
  cadre arrondi à 2 km. Overpass refuse du monde aux heures pleines : en cas d'échec on
  ressert le cache **même périmé** — des points de vue vieux d'un mois valent mieux qu'une
  carte vide, ils ne bougent pas.

Tout passe par `/moto/api/` côté serveur : ça règle le CORS, l'en-tête `User-Agent` que
Nominatim exige, et ça garde une seule origine pour le service worker.
Ce sont des serveurs **communautaires et gratuits** : usage personnel, pas de rafales.

## Mise au point

- `?me=lon,lat` force la position (navigateur de bureau, pas de GPS) ;
- `?to=lon,lat&nom=...` ouvre directement sur un calcul — c'est aussi le lien partageable.

## Les spots

La liste couvre toute la France. Les **cols** viennent d'OSM (`mountain_pass=yes`), filtrés
sur un critère indispensable : le col doit être **sur une voie carrossable**. OSM compte
aussi les cols de randonnée, qui sont la grande majorité — 684 dans les Alpes du Nord,
dont 94 seulement sont routiers. Le filtre se fait région par région : la même requête à
l'échelle de la France fait tomber l'instance publique d'Overpass.
Reconstruction : `app-moto/maquette/build_spots.py`.

Un col se décrit par un **point**, pas par un segment : c'est le passage qui compte. Pour
le mesurer, on fait calculer un itinéraire entre deux points placés de part et d'autre —
le routeur passe forcément par le col, et la portion obtenue est la vraie montée suivie de
la vraie descente.

L'app n'affiche que les **15 spots les plus proches** de l'endroit où l'on est : montrer
la France entière n'aurait aucun sens au guidon, et la noter entière voudrait dire cent
appels au routeur.

Une route d'Île-de-France, elle, est un **segment** et non un point. Le dessiner par un segment droit entre ses deux
bouts ne voulait rien dire : l'app garde donc la géométrie routée — celle qui sert déjà à
calculer le score — et c'est elle qu'elle affiche, en magenta avec liseré sombre. Tant
qu'un tracé n'est pas connu, rien ne s'affiche plutôt qu'une ligne inventée.
Toucher un spot ajoute **ses deux bouts** à l'itinéraire, sinon on s'arrête à l'entrée de
la route au lieu de la parcourir.

Limite assumée : les coordonnées de `spots.json` sont posées à la main. Le routeur relie
ces deux points par le chemin qu'il juge bon, qui n'est pas toujours la route visée — d'où
des scores bas sur certaines vallées. Pour les corriger, resserrer les coordonnées de
début et de fin sur la portion qui vaut le détour.

## Pas encore fait

- générateur de **boucles** (« 3 h, ramène-moi au départ ») ;
- agrégation des spots depuis les sites de balades : `spots.json` est écrit à la main ;
- **photo** du tronçon de terre (Mapillary) : seules la longueur et la durée s'affichent ;
- l'angle d'inclinaison est une **estimation géométrique** (v²/Rg), pas une mesure.
