# Les super capacités — l'objet, et ce qu'il déclenche

**C'est codé depuis le 7 octobre 2026** (objectif **46**). Cette fiche a d'abord été le
cahier des charges — dictée par Antoine en deux temps, la liste des capacités puis l'objet
qui les ouvre — et elle dit maintenant ce que le jeu fait vraiment. Les **cinq écarts** par
rapport au cahier sont nommés en fin de fiche : ce ne sont pas des oublis, ce sont des
décisions, et chacune a sa raison.

Le code vit dans `public/jeu/donjon-regles.js`, section « LES SUPER CAPACITES » : la table
`DJ_SUPER` (les 22), `DJ_SUPER_FAIT` (les effets), et le contrat (`djSuperPret`,
`djSuper`). Les contrôles sont dans `test/arcade.js`.

Tout ce qui est marqué **mesuré** a été verifié dans le code : ce sont des contraintes, pas
des avis.

## La décision de base : l'objet EST la condition

Pas de jauge, pas de compteur, rien à remplir. **On a l'objet, on peut ; on ne l'a pas, on
ne peut pas.** C'est la version la plus simple qui tienne, et elle a une conséquence
heureuse (voir le rythme, plus bas) : il y a à peu près un objet par descente, donc à peu
près une capacité par descente.

## Les 21 objets

`super-eau`, `super-feu`, … pour les **17 types**, plus `super-shifours`,
`super-carapuce`, `super-goinfrex`, `super-kecleon` pour les quatre nommés. Ils s'affichent
« Super Eau », « Super Shifours ».

**Une famille neuve** à côté de `baie`, `graine`, `orbe` et `tenu` : un **consommable qui
s'équipe**. Il ne fait rien tant qu'on ne l'utilise pas, et il part en servant.

Kecleon est marchand, pas héros : `super-kecleon` ne sert que si l'on **recrute** un
Kecleon (c'est possible, le dormeur est tiré dans le pot du biome). Sinon il porterait
`super-normal`.

## Où on les trouve, et le rythme que ça donne

Sur le **tapis de Kecleon, dans les donjons** — jamais au bazar du bourg. Une place
**garantie** en plus du tirage ordinaire (`djBoutiquePose` étale `DJ_BOUTIQUE_OBJETS` = 5
objets pris dans `DJ_TIRAGE`).

**Mesuré : il n'y a qu'UNE boutique par descente.** `djBoutiqueEtage` tire un seul étage
entre le premier et le fond. Donc « un Super dans chaque boutique » veut dire **un Super par
descente**, et c'est le bon rythme pour une capacité de cette force.

Il est **payant** (`djPrix`), et tout ce qui vaut pour le tapis vaut pour lui : on marche
dessus, le panneau demande (`djEtalDemande`, depuis le 6 octobre 2026), et sortir de la
salle sans payer rend Kecleon hostile pour le reste de la descente. **Voler son Super sera
tentant, et c'est très bien.**

**Le tirage est VRAIMENT aléatoire parmi les 21** (tranché par Antoine : « pas grave »).
Conséquence chiffrée, à connaître avant de s'en étonner : une équipe de trois est éligible à
**6 identifiants sur 21**, donc **moins d'une chance sur trois** qu'un tirage tombe juste.
Sept boutiques sur dix offriront un Super que personne ne peut porter. C'est assumé — c'est
ce qui le rend précieux.

## Qui peut l'équiper

**Son type, ou son espèce** si un Super porte son nom. Carapuce est donc éligible à deux
(`super-eau` et `super-carapuce`) — mais il n'en porte **qu'un seul à la fois** (tranché).
Pour un double type, c'est le **premier** qui compte (`djFiche(id).t[0]`).

**Le Super occupe la case de l'objet TENU** (tranché). **Mesuré : il n'y a qu'une case par
Pokémon** (`a.tenu`), aujourd'hui disputée par sept objets — Bandeau de Puissance, Ceinture
de Défense, Écharpe, Grelot de Soin, Griffe Rasoir, Lunettes de Visée, Pièce Porte-Bonheur.
Équiper un Super, c'est donc **renoncer à son bonus passif de toute la descente pour un seul
coup**. C'est un vrai dilemme, et c'est voulu.

**On ne l'équipe pas sur un allié tenu par la machine** : elle ne pourra jamais s'en servir,
et l'objet serait perdu. On refuse l'équipement plutôt que de le laisser gâcher.

## Le contrat commun — ce qui vaut pour les 21

1. **avoir l'objet équipé** (c'est la seule condition d'ouverture) ;
2. **pas au bourg**, et pas pendant que le monde est gelé (bulle, cérémonie, comptoir) ;
3. **le lanceur est debout et libre** — ni K.O., ni endormi, ni paralysé ce tour-là ;
4. **jamais la machine** (`choix.ia`). Une ultime est une intention — même règle que le
   décor du bourg et que le tapis de Kecleon ;
5. **si rien ne peut se passer, le geste est REFUSÉ, pas dépensé.** Perdre son unique
   capacité de la descente sur un doigt mal posé est ce qu'on ne pardonne pas.

**La durée par défaut est de 5 tours** (tranché), partout où Antoine n'a pas fixé un
chiffre. Un seul nombre à régler, une seule règle à apprendre. Les exceptions qu'il a
nommées : Roche **6**, Sol **5**, Dragon **6**, Psy **6**, Combat **5**.

## Les 21 capacités

| capacité | ce qu'elle fait | condition au geste | garde-fou |
|---|---|---|---|
| **Shifours** | close combat toujours super efficace, coup critique, confusion | un ennemi sur les 8 cases autour | boss : **30 % de ses PV max**, pas un point de plus |
| **Carapuce** | une attaque d'eau en plus pour **tous les alliés** | — | la seconde attaque ne peut pas déclencher une ultime |
| **Goinfrex** | beaucoup de baies autour de lui + soin d'équipe | des cases libres autour (sinon moins de baies, pas d'échec) | les baies vont **au sol**, jamais dans le sac |
| **Kecleon** | invisible X tours | — | ne traverse pas les murs ; ne masque pas des pièges |
| **Eau** | les alliés immunisés au feu | — | un seul effet d'équipe à la fois |
| **Feu** | +dégâts et dégâts de **zone** | — | la zone ne touche pas les alliés |
| **Plante** | vole-vie sur les Pokémon proches (peut attaquer en même temps) | un ennemi à 1 case | le soin volé est plafonné aux PV manquants |
| **Poison** | empoisonne **tout l'étage** | au moins un ennemi debout | voir **le boss**, plus bas |
| **Vol** | se téléporter n'importe où dans l'étage | case **passable, libre, et connue de l'ÉQUIPE** | voir la contrainte réseau |
| **Roche** | 6 tours : 1 chance sur 2 de ne prendre qu'**1 dégât**, sinon la moitié | — | ne protège pas d'un statut déjà posé |
| **Sol** | les ennemis à 6 cases immobilisés **5 tours** | un ennemi dans les 6 cases | voir **le boss** |
| **Insecte** | sécrétion sur tous les ennemis de l'étage | au moins un ennemi debout | **sécrétion n'existe pas** : 5ᵉ statut à écrire |
| **Électrique** | paralysie sur tous les adversaires de l'étage | au moins un ennemi debout | voir **le boss** |
| **Normal** | beaucoup de dégâts | une cible | *à préciser : cible unique ou salle ?* |
| **Combat** | attaques physiques des alliés très boostées, **5 tours** | — | un seul effet d'équipe à la fois |
| **Spectre** | intangible, peu de tours | — | ne traverse pas les murs |
| **Fée** | soigne tous les alliés | au moins un allié blessé | — |
| **Ténèbres** | les ennemis ne voient qu'à une case, **jusqu'à la fin de l'étage** | au moins un ennemi debout | voir **le boss** |
| **Dragon** | toutes les stats du lanceur, **6 tours** | — | passe par les crans de stats, donc plafonné comme eux |
| **Métal** | crée un mur avec énormément de PV | une case libre devant | **ne doit jamais pouvoir sceller l'étage** |
| **Psy** | contrôle un ennemi **6 tours** | un ennemi **non-boss** en vue, un seul à la fois | le contrôlé n'ouvre pas de coffre et ne descend pas |

## Le boss n'est pas immunisé — il est ARMÉ

Tranché par Antoine, et c'est le choix le plus intéressant du lot : **on n'ajoute aucune
immunité**. Être un gardien suffit — il a déjà la vie (`djBossForce` : x1,6 à x2,2), les
niveaux (+2 à +6) et l'escorte (jusqu'à 4 gardes).

**En échange, le boss porte TOUJOURS le Super de son type, et il s'en sert — à partir du
troisième.** La capacité cesse d'être un jouet de joueur : à partir du troisième gardien, on
sait qu'en face aussi quelque chose peut tomber. C'est exactement ce qui manquait à l'échelle
des méchants (voir [`histoire/README.md`](histoire/README.md)) : un outil qui marque la
marche sans être un chiffre de plus.

> *Point à confirmer avec Antoine si un doute surgit à l'implémentation : « le boss suffit »
> a été lu comme « pas d'immunité, sa stature suffit ». La lecture inverse (l'exclure des
> quatre capacités d'étage) rendrait le second membre de sa phrase contradictoire — il
> serait protégé ET armé.*

## Quatre contraintes mesurées

- **UNE SEULE CASE D'OBJET TENU** (`a.tenu`). Sept objets s'y disputent déjà la place ; le
  Super y entre et il faut choisir. Ce n'est pas un détail d'implémentation, c'est la
  mécanique de coût de tout le système.
- **UNE SEULE BOUTIQUE PAR DESCENTE** (`djBoutiqueEtage`). D'où « un Super par descente ».
  Si un jour on en met une par étage, tout l'équilibre de cette fiche change.
- **SÉCRÉTION N'EXISTE PAS.** Il y a **quatre** statuts (`DJ_STATUTS` : brûlure, poison,
  paralysie, confusion) et le Super Insecte en demande un cinquième. C'est le seul des 21
  qui ajoute une mécanique de base.
- **LA MINI-CARTE NE TRAVERSE PAS LE RÉSEAU.** `e.vu` est rempli **pendant le dessin**
  (`donjon-rendu.js`), ne voyage jamais, et chacun des trois écrans en a une différente.
  L'Orbe de Vision a déjà buté là-dessus et a dû passer par `e.revele`. La condition du
  **Super Vol** — « une case découverte » — doit donc s'exprimer sur quelque chose que
  l'arbitre possède : par exemple **toute case déjà visitée par l'équipe**, qu'il peut
  suivre lui-même. Sinon la capacité marchera en local et pas à deux.

## Les cinq écarts avec le cahier des charges

1. **IL Y EN A 22, PAS 21.** La liste d'Antoine couvrait 17 types — il manquait la
   **Glace**. Un type sans Super, c'est un Pokémon qui ne peut jamais rien utiliser. J'ai
   donc écrit `super-glace` dans l'esprit du type : elle **ralentit** l'étage entier
   (Vitesse −2 crans), comme ses voisines de famille. **À confirmer avec lui.**
2. **SÉCRÉTION NE CRÉE PAS UN CINQUIÈME STATUT.** La fiche annonçait qu'il en faudrait un ;
   or sécrétion, dans ces jeux, c'est la **Vitesse qui tombe** — et le jeu sait déjà le
   faire (`djCranPose`). Écrire un statut pour dire la même chose aurait ajouté une
   pastille, une usure et une règle de cumul pour rien. Le Super Insecte passe donc par les
   crans, et il reste distinct du Super Glace par son texte, pas par sa mécanique.
3. **LE SUPER VOL NE CHOISIT PAS SA DESTINATION.** Viser une case demanderait un pointeur
   de case qui n'existe pas, et la carte découverte ne traverse pas le réseau (voir les
   contraintes). Il tire donc une case libre **à huit cases au moins**, dans une salle. Le
   jour où un pointeur de case existera, c'est la seule ligne à changer.
4. **LE SUPER PSY NE CHANGE PAS LE CAMP DE SA CIBLE.** Retourner un ennemi (`k`) casserait
   le ciblage de tout le monde, le compte des K.O. et le solde de fin. C'est `c.charme` qui
   est posé, et `djIA` lui fait chasser **les siens** pendant six tours. Conséquence
   connue : nos attaques peuvent encore le toucher. Dans les faits on le laisse travailler.
5. **LE MUR D'ACIER A FAIT CORRIGER `djChemin`.** Il est un *acteur* (pour pouvoir être
   cassé), et `djChemin` ne bloquait que sur `k === 'ennemi'` : la garantie « il ne scelle
   jamais l'étage » demandait donc la route à une fonction qui **traversait le mur** —
   elle ne vérifiait rien. Un mur y bloque maintenant comme un mur.

**Et une chose qui était déjà vraie, et qui soutient le choix d'Antoine sur le boss** : un
statut posé sur un gardien dure **déjà la moitié du temps** (`djStatutPose`). Les quatre
capacités « tout l'étage » ne l'épargnent donc pas, mais elles ne l'exécutent pas non plus.

## Ce qui reste à faire

**Cinq capacités ne demandaient aucune mécanique neuve** — statuts, crans de stats et soins
existent : **Fée, Électrique, Poison, Dragon, Combat**. Elles suffisent à prouver tout le
socle : la famille d'objets, la place garantie dans la boutique, la règle d'équipement, le
bouton et la consommation. Les seize autres se posent ensuite une par une sans y retoucher.

**Trois sont de vrais chantiers**, chacun pour une raison différente : **Psy** (faire changer
un ennemi de camp), **Métal** (un mur à PV, et la garantie de ne jamais sceller l'étage),
**Insecte** (le cinquième statut). **Kecleon** et **Spectre** touchent au ciblage et à la
vue, donc à ce que chaque écran dessine.

**La cinquième case de la plaque existe** : une rangée à elle, sous le sac, en or — la
couleur de la famille. Elle n'apparaît **que** si un Super est équipé (un bouton grisé en
permanence sur une plaque de deux cents pixels serait une case perdue toute la descente),
elle dit le nom en toutes lettres et « BRISER », et elle porte la description en infobulle.

**Ce qui reste, et c'est de l'usage** : jouer avec, et régler. Les trois nombres à surveiller
sont le **prix** (900 P), la **part de Shifours sur un gardien** (30 %) et le **palier à
partir duquel le gardien est armé** (3). Ils sont nommés en tête de la section du code
(`DJ_SUPER_PRIX`, `DJ_SUPER_BOSS_PART`, `DJ_SUPER_BOSS_DES`) pour qu'on n'ait pas à les
chercher.
