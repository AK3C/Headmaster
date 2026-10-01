# Virages — jeu de circuit, en 3D

Vue pilote sur trois circuits (Carole, Montlhéry, Écuyers). La moto roule toute seule :
il faut **maintenir** la flèche du bon côté pendant toute la durée du virage.

Servi par phone_director sur **`/jeu/virages/`**, ouvert depuis l'arcade (dernière
carte du rayon). `?c=carole|montlhery|ecuyers` ouvre un circuit précis,
`&auto=1` lance le tour de démonstration en pilotage automatique,
`&s=<mètres>&v=<m/s>` place la moto — c'est ainsi qu'on vérifie un rendu sans jouer.

## Les pièces

| fichier | ce qu'il porte |
|---|---|
| `circuits.js` | les trois circuits, en droites et virages (angle, rayon) |
| `piste.js` | la piste jouable : `courbure(s)`, la liste des virages, le tracé de la minimap |
| `trace3d.js` | la ligne centrale en **mètres**, fermée, avec relief et dévers |
| `monde.js` | la géométrie : piste, vibreurs, bas-côtés, glissières, arbres, ciel, lumières |
| `textures.js` | bitume, herbe, vibreur, métal — **peints dans un canvas**, aucune image téléchargée |
| `cockpit3d.js` | guidon clubman, rétros bout-de-guidon, compteur, bulle, réservoir |
| `jeu3d.js` | la boucle : pilotage, caméra, minimap, HUD |

## Ce qu'il faut savoir avant d'y toucher

- **three.js est vendorisé** dans `public/vendor/three/` et chargé par un *import map* :
  le jeu est un module ES, pas un script classique. Pas de npm, pas de CDN.
- **Rien n'est téléchargé au chargement** : les textures sont générées au démarrage.
  Changer l'échelle d'une texture (`repetV` dans `monde.js`) se voit tout de suite —
  un bitume à grain de gravier, ou une moquette.
- **La carte d'environnement est obligatoire** : sans elle, tout ce qui est métallique
  (glissières, miroirs) rend **noir**. Elle est cuite depuis le ciel dans `monde.js`.
- **La caméra ne roule qu'à 34 % de l'angle réel** : un pilote garde la tête plus droite
  que sa moto, et un écran qui bascule à 50° est illisible.
- Le **réservoir** n'est visible qu'en format haut (téléphone) : en paysage il tombe
  sous le champ, comme dans la réalité quand on regarde la route.
- Au doigt, la moitié gauche ou droite de la vue vaut la flèche du même côté.

Les tracés sont reconstruits depuis longueurs, angles et rayons : justes d'esprit,
pas au mètre. Pour du réel, il faudrait importer les traces OSM des circuits.
