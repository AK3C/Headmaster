# Le donjon mystere — regles, rendu, ecran

Tout ce qui a ete paye une fois sur le donjon : la carte du code, la plaque du bas, la
camera, le tour, les portees, la formule de degats, la difficulte, le gardien, le
dormeur, la meteo, les critiques, les statuts, les crans de stats, le son, les movesets,
le sac, l'argent, le hub, la defaite.
A lire avant de toucher a `public/jeu/*.js`.

- **LE DONJON MYSTERE N'EST PAS DANS `arcade.html`.** Il vit dans **`public/jeu/`** —
  `donjon.css`, puis `donjon-regles.js` (carte, tour, combat, niveaux, peuplement),
  `donjon-rendu.js` (sprites, biomes, tuiles, lumiere) et `donjon-ecran.js` (plaque du
  bas, choix des heros, sauvegarde, stylet). `arcade.html` est le RAYON : la
  bibliotheque de cartouches, le coeur melonDS, le client Showdown. Elle ne garde du jeu
  que le `<section id="dj">` ou il se monte, et les balises qui appellent ses fichiers.
  Trois choses a savoir avant d'y toucher :
  - ce sont des **scripts ordinaires**, charges dans cet ordre, qui partagent UNE SEULE
    portee globale. Tout s'y declare en `var` et en `function` : un `const` au premier
    niveau appartiendrait au script qui le porte, et les deux autres fichiers ne le
    verraient pas. Des modules (`type=module`) differeraient leur execution apres le
    document et casseraient le branchement des boutons, qui se fait au premier niveau ;
  - le jeu emprunte `$` et `api` a la page, qui sont des `const` : `arcade.html` les
    **publie** (`window.$`, `window.api`) juste avant de charger le jeu. Sans ca,
    cinquante et un appels a `$` ne trouvent rien ;
  - la route est `GET /jeu/<fichier>.(js|css)`, servie **sans cache** — ce sont nos
    sources, pas une bibliotheque de `/vendor/`. Un fichier ajoute dans `public/jeu/`
    est servi tout de suite, mais **la page ne le charge que si on ajoute sa balise**.

- **LA PLAQUE DU BAS N'EST ECRITE QU'UNE FOIS**, dans `donjon-rendu.js`
  (`djAttaquesRend` et ses aides : `djPorteeMarque`, `djTypeFr`, `djEffCible`,
  `djEncreSur`, `djPlaqueRang`, `djCouleurType`). Elle l'etait DEUX fois — une pour
  l'arcade, une pour l'ecran de l'ami — et la copie distante avait perdu en route la
  barre d'experience, la couleur de la vie, l'anneau de type, la marque de portee, la
  pastille de type et le badge d'efficacite. Trois bugs signales par Antoine venaient de
  la meme cause. Ce qui reste propre a chaque ecran tient en DEUX fonctions que chacun
  redefinit — `djTenuParIA(a)` (ce heros n'est pas jouable ici) et `djPoseChoix(a,
  choix)` (ou part le choix) : le dernier script charge gagne, comme pour `djCadence`.
  Regle generale, payee trois fois : **si l'ecran de l'ami doit montrer la meme chose
  que l'arcade, le code qui le dessine vit dans `donjon-rendu.js`**, pas dans
  `duo-client.js`.
- **LA MINI-CARTE SE RETIRE QUAND LA FENETRE EST PETITE** (`djMiniPas`), et c'est la
  premiere chose a regarder quand « elle ne marche pas » : elle ne casse pas, elle
  disparait. Le seuil etait a 300 x 220 — or dans la FENETRE de l'arcade, au cran d'un
  neuvieme d'ecran, la vue fait 455 x 210 sur un iPad. Il est a **260 x 170** : a deux
  pixels par case la carte mesure 102 x 78, ce qui tient largement, et on ne la retire
  plus qu'au plus petit cran, ou le jeu lui-meme n'est de toute facon plus lisible.
  Autre defaut, silencieux depuis le debut : l'eau n'y etait JAMAIS dessinee —
  `[].slice.call(unSet)` rend un tableau vide, un `Set` n'ayant pas de `length`. C'est
  `Array.from`. Le banc `test/duo.js` compte desormais les rectangles de la mini-carte :
  c'est le seul moyen de voir qu'elle a cesse de tracer quelque chose.
- **LA CAMERA ET LE SPRITE LISENT LA MEME POSITION** — `djOu(a)`, qui rend la case
  pendant l'immobilite et un point entre deux cases pendant le pas. La camera se calait
  sur `a.x` : le personnage glissait doucement et le DECOR sautait d'un coup sous ses
  pieds, ce qu'on prend pour une camera nerveuse alors que c'est le sol qui se
  teleporte. Mesure au navigateur sur un tour de 400 ms : la camera avancait sur 0 image
  sur 23, elle avance sur 20. La **lueur** du heros en dependait aussi et trainait d'une
  case derriere lui. Ce qui reste sur la case ENTIERE, et doit y rester : la decision de
  couper l'ecran (`djSepare`) — une coupure qui bascule en plein pas clignote.
- **UN PAS DURE CE QUE DURE LE TOUR.** Le glissement d'une case etait fige a 130 ms,
  quelle que soit la cadence : en accelere — stylet maintenu (400 ms) ou mode live
  (500 ms) — le personnage arrivait en un huitieme de seconde et restait plante les
  trois quarts du temps. Mesure au navigateur : 8 images sur 23 le montraient avancer.
  `djGlisse()` (dans `donjon-rendu.js`) lit maintenant la cadence reelle par
  `djCadence(e)` (dans `donjon-ecran.js` : le battement en live, l'attente au stylet,
  ZERO quand chaque tour est demande a la main) et lui donne `DJ_GLISSE_PART` — 20
  images sur 23. La planche de marche et la vitesse de la foulee suivent la meme duree.
  L'adoucissement (`djAdouci`) ne va qu'a MI-CHEMIN du lissage complet : adouci a fond,
  deux pas enchaines font du sur-place a chaque jonction.
- **Les coups d'un tour se SUIVENT, et le tour les contient.** `DJ_CADENCE` valait
  170 ms pour un elan (`DJ_ELAN`) de 420 : deux coups se chevauchaient aux deux tiers et
  le second partait avant que le premier ait touche. A 280 ms ils se suivent — mais alors
  le dernier coup d'une melee a quatre s'acheve vers 1,3 s, d'ou `DJ_PAS_COMBAT` passe a
  1 500 ms. **Le contrat a ne jamais casser** : `DJ_ATTENTE + DJ_ELAN <= DJ_PAS_COMBAT`,
  sinon le tour suivant repart par-dessus la fin du precedent et l'on retrouve
  l'empilement qu'on venait de defaire. Le banc le controle.
- **UN ENNEMI AU CONTACT CHERCHE UNE ATTAQUE QUI RESTE**, et non une au hasard.
  `djIA` tirait un indice dans `a.moves` — case vide ou attaque a court de PP comprise —
  et, ne trouvant rien, tentait un pas SUR sa proie. La case etant occupee par elle, le
  pas echouait : une statue collee au heros, tour apres tour. Il choisit desormais parmi
  ce qu'il peut VRAIMENT lancer (le hasard reste, sinon il jouerait toujours la meme),
  et s'il n'a plus rien il ATTEND — un tour d'attente est honnete, un pas rate ne l'est
  pas.
- **UNE CASE D'ATTAQUE TIENT SUR UNE LIGNE, et porte un MINI-PLAN de sa portee.**
  Elle tenait sur deux etages, dont un entier occupe par la repetition du type — le
  fond de la case porte deja sa couleur, qui est l'element le plus reconnaissable de
  toute l'interface Pokemon, et c'est d'ailleurs cette pastille-la qu'on sacrifiait en
  premier des que la plaque se serrait, ce qui dit assez ce qu'elle valait. Dans
  l'ordre ou l'on decide, donc : **QUOI** (le plan), **SUR QUI** (le nom), **CE QUE CA
  VAUT ICI** (l'efficacite, quand un ennemi est colle), **COMBIEN** (la puissance, en
  gros — elle etait noyee dans « 6 · 30/30 » alors que c'est le seul nombre qu'on
  compare entre quatre boutons). Les PP passent au pied, dans la jauge qui y etait
  deja : c'est un budget, pas un argument. La vue du donjon recupere la hauteur ainsi
  rendue — `#djHaut` passe de 62 % a **70 %**.

  **Le plan remplace le signe** (`→ ⇢ ◎ ⦿ ⋔`), qui avait trois defauts payes : il
  mangeait deux caracteres a la ligne la plus serree, rien ne disait que `→` porte cinq
  fois plus loin que `⇢`, et **`⦿` s'affichait en CARRE VIDE** — la police du systeme ne
  l'a pas. C'est une grille de cinq sur cinq (`djPlanPortee`, `DJ_PLANS`), et deux
  details ne se devinent pas :
  - il **regarde toujours vers le haut**, il ne tourne pas avec le personnage : c'est
    une legende, pas un radar. Un glyphe qui pivote a chaque pas ne se reconnait jamais ;
  - le lanceur est en **`DJ_PLAN_MOI`, une rangee sous le milieu**, ce qui laisse trois
    rangees devant lui — c'est la LONGUEUR du trait qui dit la portee (une case au
    contact, deux, trois pour un tir). Au centre, le contact et le tir a dix cases
    auraient eu la meme allure.

  **Le tir ami s'allume en violet, et seulement quand il est vrai** : `djPlanTouchAmi`
  interroge `djCibles` sur l'etat reel de la partie. Un avertissement permanent sur les
  35 attaques concernees ne voudrait rien dire ; celui-ci ne se leve qu'au moment
  d'hesiter.

  **Ce qui se passe quand la plaque retrecit** — a deux joueurs sur un telephone chaque
  plaque fait deux cents pixels, et c'est la que tout se joue. Le plan et la puissance
  ne partent jamais, ils ne veulent rien dire a moitie. Cedent, dans l'ordre : le nom
  passe **sur deux lignes**, puis le badge d'efficacite devient une **pastille de
  couleur** (elle portait deja toute l'information : vert, orange, gris). Deux
  garde-fous sans lesquels le nom DISPARAISSAIT entierement — on lisait « ×½ 2 » sans
  savoir de quelle attaque il s'agissait : un **plancher** de `3.4em` sur le nom, parce
  qu'il est le seul des trois morceaux a pouvoir retrecir et qu'il tombait donc a zero ;
  et **`overflow-wrap:anywhere`**, parce que « Vive-Attaque » se casse a son trait
  d'union et « Coup d'Jus » a son espace, mais « Tranch'Herbe » n'offre AUCUNE coupure
  et se faisait jeter en entier.
- **UNE ATTAQUE A UNE PORTEE, et c'est elle qui explique sa puissance.** Donjon Mystere
  en a HUIT, la table de la ROM les donne, et `djCibles` les rend toutes
  (`DJ_P_DEVANT`, `_COIN`, `_LIGNE` — dix cases —, `_DEUX`, `_VOISINS`, `_SALLE`,
  `_SALLETOUS`, `_FLANCS`). Avant, tout tapait au contact : les 46 attaques a distance
  avaient donc la puissance BASSE qu'il leur donne **parce qu'**elles portent loin —
  Tranch'Herbe vaut 2 parce qu'il balaie dix cases, Seisme 5 parce qu'il nettoie la
  salle — sans rien recevoir en echange. Le prix sans la marchandise, 1,8 fois moins
  fort pour rien. Quatre choses a savoir :
  - **le nom de la portee dit QUI elle touche.** La ROM ecrit « Enemy in front » mais
    « **Pokemon** within a 10 tile range » et « Enemies **and allies** in the room » :
    c'est la, noir sur blanc, la regle du tir ami. Un rayon s'arrete sur le premier
    Pokemon de la ligne — allie compris quand la portee le dit, et c'est pour ca qu'on
    se place dans ces jeux. 35 attaques sur 262 ;
  - **un rayon s'arrete au premier MUR**, pas a la premiere mare : on tire par-dessus
    l'eau (`djLibre`, pas `djPassable`) ;
  - **l'ennemi tire aussi** (`djTirPossible` dans `djIA`), sinon la portee serait un
    bouton « gagner » reserve au joueur. Il ne cherche pas la meilleure attaque, il
    prend la premiere qui atteint vraiment sa proie — et il l'essaie en appelant
    `djCibles`, pour ne pas reecrire les huit portees une deuxieme fois ;
  - **elle se VOIT sur le bouton** (`djPorteeMarque` : `→` `⇢` `◎` `⦿` `⋔`, rien pour
    la case d'en face). Une portee invisible ne se joue pas, et marquer les trois
    quarts des boutons ne marquerait rien.

  `DEVANT` et `COIN` se confondent volontairement : nos heros se deplacent deja en
  diagonale sans se soucier des coins, refuser le coup la ou l'on accepte le pas serait
  incoherent. Une attaque de salle lancee **dans un couloir** retombe sur les voisins,
  sinon elle serait un coup dans le vide. Et un tir de plus d'une case pose un TRAIT
  (`djTrait` / `e.traits`) qui court du tireur a sa cible : l'elan du lanceur ne se voit
  pas a six cases, l'impact eclosait sans qu'on sache d'ou il venait.
- **SEPT GESTES, ET C'EST LA PORTEE QUI CHOISIT.** Les 262 attaques partageaient UN
  effet : un anneau qui s'ouvre et six eclats a la couleur du type. Charge,
  Lance-Flammes, Seisme et Danse-Lames se jouaient donc exactement pareil — la couleur
  changeait, le geste jamais —, et la seule chose qui disait ce qui venait de frapper
  etait la ligne de journal, qui defile. Le choix se lit sur **`mv.portee`**, pas sur le
  type : elle est deja dans la table, elle est deja ce qui explique la puissance d'une
  attaque, et c'est elle qu'on voit a l'ecran. Le mappage n'a donc coute aucune donnee a
  saisir (`djGesteLance` / `djGesteImpact`, `donjon-regles.js`). Le type ne departage
  que les coups au CONTACT, ou il ne reste rien d'autre pour le faire.

  | ce qui PART du lanceur | quand |
  |---|---|
  | **cone** | `FLANCS`, et le contact d'un type qui souffle (Feu, Glace, Poison, Eau, Dragon, Fee, Spectre) |
  | **rayon** | `LIGNE`, `DEUX` — en zigzag recalcule 11 fois par seconde si le type est Electrik |
  | **onde** | `SALLE`, `SALLETOUS`, `VOISINS` |
  | rien | le contact : l'elan du sprite suffit, un effet de depart sur la case d'a cote ferait double emploi |

  | ce qui ARRIVE sur la cible | quand |
  |---|---|
  | **griffure** | un coup physique au contact — trois balafres decalees de 50 ms |
  | **onde au sol** | Roche, Sol, Acier : deux anneaux ecrases a hauteur de l'ombre, et des eclats qui sautent |
  | **spirale** | `cat === 'sta'` : elle MONTE en or, DESCEND en rouge pale, et se joue **sur soi** |
  | **eclat** | le defaut — l'effet d'avant, pour les coups speciaux a distance |

  Quatre choses qui ne se devinent pas :
  - **deux couches, et c'est ce qui evite de dessiner huit fois la meme chose.** Ce qui
    PART est pose une fois par attaque (`djLanceGeste`, appele depuis `djAgit` — le seul
    endroit qui connait TOUTES les cibles) ; ce qui ARRIVE est pose par cible, dans
    `djFrappe`. Une Seisme a donc UNE onde et cinq impacts, et non cinq ondes
    superposees. C'est aussi pour cela qu'un cone va jusqu'a la cible la plus LOIN :
    s'arreter a la premiere montrerait un souffle plus court que ce qu'il vient de
    bruler ;
  - **l'onde BALAIE**, et les impacts sont echelonnes a sa vitesse (`djImpactQuand`,
    `DJ_ONDE_PAS`) : la case collee au lanceur s'allume tout de suite, le fond de la
    salle quand l'onde lui arrive dessus. Huit impacts allumes ensemble ne disent pas
    d'ou ils viennent — c'etait tout le defaut. `c.touche` suit l'impact et non le
    depart du coup, sinon le fond de la piece clignote un quart de seconde trop tot ;
  - **tout voyage en ligne sans toucher a `lib/duo.js`.** `e.coups` est deja diffuse, et
    `vieillit` / `duoDate` recopient les champs un a un : un geste ajoute arrive chez
    l'ami tel quel. C'est la raison pour laquelle l'onde est rangee dans `e.coups` (sur
    la case du lanceur) au lieu d'avoir sa propre liste — une liste neuve aurait demande
    deux fichiers de plus. La file est passee de 12 a **16** : une attaque de salle pose
    une onde et jusqu'a neuf impacts, et a douze l'onde du coup suivant chassait les
    impacts du precedent (des cibles qui clignotent sans que rien ne les touche) ;
  - **la spirale se joue MEME SUR SOI**, et c'est tout son interet. Le `djCoup` d'avant
    etait saute quand la cible etait le lanceur — a juste titre, un impact sur sa propre
    case se lit comme un coup encaisse. Une Danse-Lames etait donc un tour ou il ne se
    passait rien a l'ecran. Une spirale, elle, ne ressemble pas a un coup. Le
    CLIGNOTEMENT, lui, reste reserve a ce qu'on encaisse.

  Le **critique** n'est pas un huitieme geste : il se pose PAR-DESSUS celui qu'on joue
  (`djCritRend`) — un eclair blanc tres court et neuf fractures qui filent. Il ne se
  voyait qu'a la couleur du nombre, et deux ors voisins (le sien, celui du « super
  efficace ») ne se distinguent pas au-dessus d'une tete de quarante pixels.

  **LE NOM D'UNE FONCTION DE REGLE NE PEUT PAS ETRE DEJA PRIS PAR L'ECRAN.** Le geste
  s'est appele `djLance` pendant une heure — or `donjon-ecran.js` en a deja une, celle
  qui DEMARRE la partie. Les trois scripts partagent une seule portee globale et
  l'ecran est charge en DERNIER : chaque tir, chaque Seisme appelait donc le lanceur de
  partie au lieu de poser son onde. Et le defaut etait **invisible la moitie du temps** —
  en LIGNE tout marchait (le salon ne charge jamais `donjon-ecran.js`), en LOCAL rien ne
  partait, et les bancs d'unite passaient tous puisqu'ils appellent la fonction par son
  nom sans charger l'ecran. D'ou deux choses :
  - un controle dans `test/arcade.js` : **aucune fonction de `donjon-regles.js` ne doit
    etre redefinie** par le rendu, le son ou l'ecran. Les collisions **rendu ↔ ecran**,
    elles, sont voulues — c'est le motif des fonctions que chaque ecran redefinit
    (`djTenuParIA`, `djPoseChoix`, `djCadence`) ;
  - la regle generale : une verification qui ne passe que par le vm des bancs ne prouve
    rien sur le jeu LOCAL. `test/arcade.js` joue de vrais tours (`djAgit`), c'est la
    qu'un geste se verifie bout en bout.

  **Ou ca se verifie** : le mappage et l'echelonnement dans `test/duo.js` (il charge
  deja les deux fichiers dans la meme portee que le salon), le DESSIN dans
  `test/gestes-attaque.html` — une page qui appelle le vrai `djGesteRend` sur des coups
  fabriques, avec un `t0` pose dans le passe pour choisir l'image a photographier
  (chrome-headless-shell n'execute aucun `rAF`). `test/maquettes-attaques.html`, lui,
  est l'ATELIER : les huit propositions d'origine, qui ne tournent pas dans le jeu.
  Piege du canvas, verrouille par le banc : chaque geste pose `globalAlpha`, `lineCap`,
  des rotations — un `save()`/`restore()` encadre chacun, et une seule valeur laissee
  derriere repeint la moitie de l'etage en translucide.

- **LES DEGATS SUIVENT LA FORMULE DE DONJON MYSTERE, pas celle des jeux principaux.**
  Celle d'Explorers of Sky, telle que la rendent les demonteurs de la ROM :

  ```
  DMG = (A + P) x 39168/65536 − D/2 + 50 x ln(((A − D)/8 + L + 50) x 10) − 311
  ```

  Elle est dans `djDegats` (`donjon-regles.js`) et chacun de ses termes repare un defaut
  de celle d'avant, qui avait la FORME des jeux principaux et un trou au milieu :
  - l'attaque et la **puissance s'ADDITIONNENT** au lieu de se multiplier — un gros coup
    ne se fait pas multiplier par une grosse attaque, la courbe n'explose pas ;
  - la **defense se SOUSTRAIT**, a moitie, en points fixes. L'ancienne en faisait un
    diviseur noye sous un `+ 20` : au niveau 5, `(a+20)/(d+20)` valait 1,07 quoi qu'on
    fasse, la defense ne servait a rien ;
  - le **NIVEAU porte les degats**, par un logarithme. Tout le bloc `50 x ln(…) − 311`
    vaut `50 x ln(1 + (L + (A−D)/8) / 50)` : 5 points au niveau 5, 35 au niveau 50.
    **C'est le terme qui manquait** — l'ancienne formule ignorait completement le niveau,
    donc des degats PLATS de 5 a 50 pendant que la vie sextuplait. Mesure : on tombait
    en 0,7 coup au niveau 5 et 2,5 au niveau 50 ; c'est 1,5 a 2,0 partout maintenant.

  **Et les PUISSANCES vont avec** — c'est l'autre moitie, sans elle la formule frappe
  cinq fois trop fort, la puissance s'AJOUTANT en points de degats. Celles de Donjon
  Mystere vont de **1 a 60** (Charge 6, Lance-Flammes 18, Ultralaser 30, Giga Impact 60)
  la ou Showdown va de 40 a 120. `bin/moves-pmd.js` lit la table de la ROM sur le wiki de
  la serie et la fige dans `lib/moves-pmd.json` (262 attaques) ; `lib/moveset.js` s'en
  sert, et ramene les 376 attaques nees APRES Donjon Mystere par le rapport median
  mesure sur les 177 que les deux jeux partagent (**5,5**). Piege : chez eux la puissance
  encode la PORTEE — Seisme vaut 5 parce qu'il touche toute la salle, Tranch'Herbe 2
  parce qu'il touche une ligne. Le champ `z` de la table dit lesquelles.

  Les **multiplicateurs de type** sont les leurs aussi (`pmdTypes()` dans `server.js`) :
  super efficace **x1,7** et non x2, peu efficace **x0,7** et non x0,5, et surtout
  **aucune immunite** — ce qui ne devrait rien faire fait quand meme la moitie. Il n'y a
  donc plus de rencontre ou l'on ne peut RIEN faire faute du bon type. STAB **x1,5**.

  Ce qui n'a PAS ete touche et reste un levier si c'est encore trop dur : la densite
  (jusqu'a 9 ennemis par etage).
- **LA DIFFICULTE SE LIT DANS LE VRAI JEU, PAS DANS UN DUEL A ARMES EGALES.** Le banc
  annoncait « un echange tient en trois coups » et ne mentait pas : il opposait le heros
  a LUI-MEME. Sur de vrais etages, mesure faite, l'equipe encaissait **1,7 a 2,5 coups**
  et en rendait 2,4 a 3,9 — un echange PERDU a tous les niveaux, avec quatre adversaires
  par etage et aucun soin en cours d'etage (le repos est l'escalier, pas le temps). Deux
  ennemis colles, c'etait litteralement une mort en deux tours, et c'est ce qu'Antoine a
  signale par « on meurt toujours en un coup ». **Une mesure qui ne porte pas sur ce que
  le jeu fabrique vraiment ne mesure rien** : `test/arcade.js` compte desormais les coups
  sur des ennemis sortis de `djEnnemi`, au premier etage et au dernier.
- **LES ENNEMIS SONT SOUS L'EQUIPE, ET L'ECART SE REFERME EN DESCENDANT.** Regle relevee
  dans Explorers of Sky plutot que devinee : la **Falaise Trempee** est conseillee a une
  equipe de **niveau 9** pour des habitants de **niveau 3 a 5** — la moitie —, et la
  **Tour du Temps** au **niveau 39** pour des habitants de **38 a 40**. On entre dans un
  donjon en le dominant, on en sort a egalite ; seule la Fleche du Temps qui la prolonge
  passe au-dessus (42-46). Nos niveaux d'ennemis ne peuvent pas etre une table figee —
  l'equipe monte librement pendant la descente — donc c'est la meme courbe en PART du
  niveau de l'equipe : **55 % au premier etage, 95 % au dernier** (`DJ_SOUS_HAUT`,
  `DJ_SOUS_FOND`). Le gardien est le **seul** a la depasser, de deux niveaux.
  Le piege qui annulerait tout : `djEspeceHasard` compare l'ennemi a l'equipe **mesuree
  au niveau de l'ennemi** (`djTotalEquipe(e, n)`). Compare au niveau de l'EQUIPE, le
  filtre choisirait une espece d'autant plus grosse que l'ecart de niveau est grand — et
  rendrait par l'espece la difficulte qu'on vient de retirer par le niveau. Dans le vrai
  jeu, les premiers donjons ont des especes faibles ET de bas niveau : les deux vont
  ensemble.
- **LE POT DES GARDIENS SE PREND AU RANG, ET L'ARENE A TOUJOURS UNE SORTIE** (2 octobre
  2026). Les gardiens etaient tires au-dessus d'un seuil en POINTS — 520, plancher a 450 —
  et ces deux nombres ont cesse de vouloir dire quoi que ce soit le jour ou les
  statistiques sont passees a l'echelle de la ROM : les totaux vont desormais de **40 a
  131**, donc aucune espece ne franchissait 450. **Les dix pots sont devenus vides**,
  `djBoss` a rendu `null`, et comme l'arene n'a pas d'escalier — la sortie est le coffre,
  et le coffre n'apparait qu'a la chute du gardien — la salle du fond n'avait plus aucune
  issue. On arrivait au bout d'une descente et l'on y restait. Signale en jouant, deux
  jours apres la conversion.
  - **UN SEUIL ABSOLU NE SURVIT PAS A UN CHANGEMENT D'ECHELLE ; UN RANG, SI.** On prend
    les vingt-cinq plus forts de chaque biome (quarante au plus), et plus aucun nombre de
    points n'est ecrit en dur. Le banc le verifie sur la SOURCE : il exige le tri par
    total et l'absence de `BOSS_HAUT`/`BOSS_BAS`.
  - **ET L'ARENE POSE UN COFFRE VIDE QUAND IL N'Y A PAS DE GARDIEN** (`djArene`,
    `e.coffre.vide`). C'est un FILET, pas une regle de jeu : il ne rend rien — on ne paie
    pas le prix d'un combat qui n'a pas eu lieu — mais il rend la sortie. Si ce filet se
    declenche, c'est que le monde est mal fabrique ; il ne doit jamais couter une descente
    a celui qui joue.
- **EN PAUSE, LA JAUGE DU TOUR RESTE A ZERO** (`djBatGele`, 2 octobre 2026). Les trois
  pauses — l'ecran de choix, une ceremonie (`djGele`), le menu quand il COUVRE la plaque,
  et la console repliee — repoussaient `DJ.bat` a chaque tic de 50 ms. Ca suffit a
  suspendre le TOUR, pas a arreter la JAUGE : dessinee soixante fois par seconde entre
  deux tics, elle montrait les cinquante millisecondes ecoulees depuis le dernier — elle
  se remplissait, retombait a zero, se remplissait. Une barre qui bat en pause dit
  exactement le contraire de ce qui se passe. Elle rend donc **zero** tant que le monde
  est arrete, ce qui est aussi la verite : en sortant, le battement repart du debut.
  **PIEGE DE NOM AU PASSAGE** : `djEnPause` existe **deux fois** — dans les REGLES elle lit
  `e.pause` (la pause que pose la troisieme place), dans l'ECRAN elle dit si la console de
  l'app est repliee —, et le dernier fichier charge gagne. Dans la page c'est donc la
  seconde : `djEnPause(DJ)` ne pose pas la question qu'on croit. `djBatGele` lit le champ
  a la main pour l'une et appelle la fonction sans argument pour l'autre.
- **TRENTE ETAGES, ET UN REPERE AU QUINZIEME** (2 octobre 2026 ; `DJ_REPERE`, `djRang`,
  `djRepereIci`, `djRepereDe`, `djRepereOuvre`, `djRepereRelu`, plus `djRepereVeille` dans
  l'ECRAN). Le plafond etait a dix, et son commentaire disait pourquoi : « au-dela, une
  descente demande plus d'une heure et la sauvegarde ne tient qu'a la fin ». C'est donc le
  point de reprise qu'il fallait ecrire, pas le plafond qu'il fallait lever : les deux
  vont ensemble.
  - **CE N'EST PAS UNE SECONDE VIE**, et c'est la decision qui tient tout le reste. On
    pose un repere au quinzieme etage traverse, on FERME la console, on revient : le jeu
    demande alors si l'on reprend d'ici ou si l'on **abandonne** — et abandonner coute ce
    que coute une chute (`djSolde(e, false)` : l'argent porte et le sac entier). Mourir
    pour de vrai l'efface (`djSolde` le met a `null`, gagne comme perdu) : sans ca, chaque
    mort deviendrait un reessai et la descente n'aurait plus d'enjeu.
  - **IL SE REFABRIQUE, IL NE SE PHOTOGRAPHIE PAS.** La carte d'un etage est une fonction
    de la GRAINE et du NUMERO d'etage : garder la graine suffit a retrouver le meme etage,
    au mur pres (le banc le verifie en comparant les murs). On ne garde donc que ce qui ne
    se recalcule pas — qui est la, dans quel etat, avec quoi dans le sac, ou en sont les
    missions. **Deux cents octets au lieu de trente kilos.**
  - **LE RANG, PAS LE NUMERO.** Les etages sont numerotes en profondeur absolue (B16 au
    palier 6) ; le repere compte « le quinzieme qu'on TRAVERSE » (`djRang`). Un seuil pose
    sur le numero ne se serait jamais declenche dans les premiers donjons et deux fois
    dans les derniers.
  - **REPRENDRE N'EST PAS DESCENDRE** : `djPose` refabrique l'etage dans les deux cas,
    mais le repos de l'escalier (10 % de la vie, 20 % des PP) recompense le
    FRANCHISSEMENT. Donne a la reprise, il rendrait l'etat de celui qui ferme la console
    meilleur que celui qu'il a quitte — on poserait un repere a trois points de vie, et
    l'on reviendrait soigne. D'ou le drapeau `e.reprise`, qui ne vit que le temps d'un
    `djPose`.
  - **C'EST UN CHOIX, PAS UN ENREGISTREMENT AUTOMATIQUE.** La question passe par la bulle
    (`djBullePose`, id `repere`), donc par le meme tuyau que tout le reste et sans une
    ligne de reseau de plus ; l'ECRAN encaisse la reponse (`djRepereVeille`), parce
    qu'ecrire la sauvegarde ne lui appartient qu'a lui. `repereVu` est pose **quoi qu'on
    reponde** : la question ne se repose pas dans la meme descente.
  - **ET LE CHAMP TRAVERSE LES DEUX SAUVEGARDES.** `djSauveNeuve` et `sauveNeuve` le
    declarent a vide, `djSauveLit` le relit avec `djRepereRelu`, et **`sauvePropre` du
    salon le fait traverser meme s'il ne s'en sert pas** : les deux jeux partagent un
    fichier et le salon le REECRIT — ne pas relire ce champ, c'est effacer le repere pose
    sur l'iPad des la premiere partie en ligne. C'est la lecon du carnet de missions, mot
    pour mot.
- **LES STATISTIQUES ET LES REPERTOIRES VIENNENT DE LA ROM** (2 octobre 2026 ;
  `bin/stats-pmd.js` → `lib/stats-pmd.json`, 530 especes). On avait pris leurs PUISSANCES
  et garde les STATISTIQUES de Showdown : c'etait la moitie de la conversion, et c'est ce
  qui rendait le casting injouable. Mesure avant : au palier 25, **Pikachu mettait 17
  coups a abattre un Ronflex qui en mettait 2** — et l'ecart GRANDISSAIT avec les niveaux
  (x3,7 au niveau 5, x8,5 au 25), l'ancienne croissance etant lineaire en stat de base.
  - **CE NE SONT PAS LES MEMES CHIFFRES A L'ECHELLE PRES, CE SONT D'AUTRES CHIFFRES.**
    Chez eux, au niveau 1 : Pikachu PV 20 / Atq 3 / Def 3, Ronflex PV 30 / Atq 5 / **Def
    3** — une vie et demie, et la MEME defense. Chez Showdown : 35/55/40 contre
    160/110/65. La correlation entre les deux tables, mesuree sur les 487 especes
    communes, est de **0,2** : Caterpie frappe plus fort qu'un Ronflex chez eux. On ne
    pouvait donc pas « compresser » Showdown — il fallait leur table.
  - **POUR LES ESPECES QU'ILS N'ONT PAS** (Explorateurs du Ciel s'arrete a la generation
    4 : 530 de nos 1139), on mappe **par rang** (`pmdStatsDe` dans `server.js`) : le 80e
    centile d'attaque chez Showdown recoit le 80e centile chez eux. L'ordre de ces
    especes-la reste celui de Showdown, mais l'ECHELLE est la leur. Une regression
    lineaire aurait tasse toute la variance (r = 0,2) ; le mapping par rang garde leur
    distribution — meme etendue, meme mediane, memes extremes.
  - **LA VITESSE AUSSI PASSE PAR LE RANG**, et il a fallu s'en apercevoir : chez eux la
    vitesse n'est pas un nombre (c'est une facon de se deplacer), donc leur table n'en a
    pas. Laisser celle de Showdown (5 a 180) a cote de stats qui valent 3 a 25 aurait
    fait du TOTAL une mesure de la seule vitesse — or c'est `djTotalDe` qui choisit les
    ennemis d'un etage. On aurait trie le donjon par vitesse sans le voir.
  - **LA CROISSANCE EST EN DEUX MORCEAUX** (`DJ_POUSSE`, `DJ_POUSSE_PART`, `DJ_PV_PAS`,
    `DJ_PV_PART`) : une part FIXE, la meme pour tout le monde, et une part
    proportionnelle a ce qu'on vaut deja. La part fixe est ce qui RAPPROCHE les especes a
    mesure qu'on monte — c'est exactement ce que fait Donjon Mystere, et c'est pour ca
    qu'un Ronflex n'y ecrase pas un Pikachu : l'ecart de depart (x1,7) se dilue dans
    quarante niveaux de croissance commune. Mesure apres, avec le vrai tirage d'ennemis :
    **5 a 7 coups pour abattre un ennemi de son etage, 6 a 7 pour nous abattre, du niveau
    5 au niveau 40** — soit, au coup pres, ce que rendait l'ancienne echelle. Le jeu n'a
    pas change de rythme, il a change d'echelle. Et Pikachu contre Ronflex passe de
    **x8,5 a x1,7**.
  - **LE REPERTOIRE AUSSI EST LE LEUR**, et c'est la premiere source de `lib/moveset.js`
    (avant la feuille des 40 especes, avant Showdown). Pikachu apprend Eclair au **26** et
    Fatal-Foudre au **45**, Vive-Attaque au 13 — pas l'echelle mediane qu'on calculait.
    Ce que la ROM donne et que le moteur ne sait pas jouer (une attaque de statut qui ne
    bouge aucun cran) est ECARTE, jamais remplace : le repertoire est le sien, moins ce
    qui n'existe pas ici.
- **ON COMMENCE AU NIVEAU 5** (`DJ_DEPART`), comme chez eux. On etait passe au 10 parce
  que les statistiques de Showdown ne donnaient rien d'utilisable plus bas — deux points
  de degats et une plaque a moitie vide. Avec la table de la ROM, le niveau 5 est
  exactement ce qu'il est dans Explorateurs du Ciel : le heros et son partenaire y
  commencent la, ils connaissent deja trois ou quatre attaques, et les premiers etages
  sont calibres pour ca.
- **LA VIE VAUT 1,8 FOIS CE QU'ELLE DISAIT** (`DJ_VIE`). Les degats de Donjon Mystere ne
  dependent PAS des PV (attaque, defense, niveau, puissance) : la reserve de vie est donc
  le seul reglage qui allonge un combat sans deformer la formule ni l'equilibre des
  types. Mesure apres : **3,7 a 4,3 coups encaisses**, l'ennemi tombant en 3,4 a 4,6 ; et
  au premier etage d'une descente, 9 a 18 coups, ce qui est la promenade voulue.
- **LE REPOS EST L'ESCALIER, PLUS JAMAIS LE TEMPS** (1er octobre 2026 ; `djRepos`,
  appele par `djPose` ; `DJ_REPOS_PV`, `DJ_REPOS_PP`, `djTenuRepos`). Il y avait **un
  point de vie tous les douze tours** (`DJ_REGEN`, parti) : un soin qu'on obtenait en
  **attendant**. La bonne reponse a une equipe entamee etait donc de se planter dans un
  couloir vide et de passer le tour trente fois — ca ne se joue pas, et ca retirait son
  sens a tout le sac (baies, Grelot, boutique). Descendre un etage rend desormais
  **10 % de la vie max** — 20 % au porteur du Grelot, qui double cette part — et
  **20 % des PP de CHAQUE attaque**. Trois effets, et c'est
  pour eux qu'on l'a fait : le soin se **merite** (il se paie d'un etage de plus, donc
  d'un risque) ; les PP redeviennent un budget d'**etage** et non de descente, donc on
  peut depenser sa grosse attaque sans la regretter pendant huit etages ; et un donjon
  **long** n'est plus une mort lente, ou la seule courbe possible descendait.
  **LA PART DE VIE A ETE 20 % PENDANT UNE HEURE**, le temps de la mesurer : cinq etages
  rendaient alors une barre ENTIERE, on arrivait plein au gardien, et le repos effacait
  l'etage qu'on venait de jouer au lieu de l'adoucir. A 10 %, dix etages rendent neuf
  fois 10 % — de quoi encaisser la longueur sans annuler les degats pris.
  **ET LES PP, EUX, SONT RESTES A 20 %** : ce n'est pas la meme monnaie. La vie se
  rachete au sac (baies, boutique) ; les PP ne se rechargent que par la **Baie Lechi**,
  qui est rare — un repertoire vide est une impasse, pas une blessure, et une impasse ne
  se dose pas, elle se debloque. Les deux chiffres ne bougeront donc jamais ensemble.
  Quatre pieges, tous payes une fois :
  - **ON NE SOIGNE PAS UN MORT.** Un heros tombe remonte a **30 %** plus bas dans
    `djPose` ; lui donner sa part AVANT le ferait passer a `pv > 0`, la reprise ne se
    declencherait plus, et il repartirait a 10 % — un K.O. moins bien traite qu'une
    egratignure. `djRepos` ne regarde que ceux qui tiennent debout.
  - **LE PREMIER ETAGE N'EST PAS UN REPOS.** `djPose` fabrique aussi l'etage d'ARRIVEE,
    ou l'on debarque soigne. Le plancher a `pv < pvMax` suffit cote chiffres, mais le
    **journal** doit se taire completement — d'ou le `etage > 1`. Et le controle qui le
    verifie ne peut pas chercher « escalier » : la ligne d'entree d'etage en parle deja
    (« L'escalier : l'un dessus, l'autre a cote »). C'est la phrase entiere qu'on vise.
  - **LES PP SE COMPTENT SUR LE MAXIMUM DE L'ATTAQUE, PAS SUR CE QUI MANQUE.** 20 % de
    ce qui manque rendrait beaucoup a une attaque vide et rien a une attaque entamee,
    soit l'inverse de ce qu'on veut ; et l'arrondi monte a **1 au minimum**, sans quoi
    une attaque a 5 PP (Seisme, Ultralaser) ne reprendrait **jamais** rien.
  - **`djRepos` S'APPELLE APRES LE PLACEMENT, ET LA REPRISE DU K.O. VIT DEDANS.** Il
    fait monter un nombre au-dessus de chaque heros soigne (`djFlotte` lit `a.x`/`a.y`) :
    appele avant la boucle qui pose l'equipe, ces coordonnees sont encore celles de
    l'escalier de l'etage **qu'on vient de quitter**, et le « +28 » part d'une case au
    hasard de la carte neuve. La reprise a 30 % a donc demenage dans `djRepos` avec lui,
    ce qui est mieux : les deux regles sont **exclusives** et se lisent cote a cote, on
    ne peut plus les appliquer toutes les deux par accident.
  - **LE MULTIJOUEUR N'A PAS UNE LIGNE A ECRIRE.** `lib/duo.js` charge
    `donjon-regles.js` tel quel et appelle le meme `djPose` a la descente ; `pv` et
    `moves` (donc `m.reste`) voyagent **a chaque tour** dans `acteur()`. Toute regle
    posee dans `djPose` vaut des deux cotes — c'est la raison d'etre du montage.
- **LE GARDIEN MONTE EN GRADE AVEC LE PALIER** (`djBossForce`), parce que les boss de
  Donjon Mystere racontent la progression : Skuntank et ses deux Smogogo se battent tot,
  Dusknoir arrive avec **quatre Sableye**, Primal Dialga ecrase, et le post-game remet
  une couche au-dessus de la fin de l'histoire. Quatre choses montent du palier 1 au
  palier 20 (au-dela il n'enfle plus, c'est l'equipe qui continue) : **+2 a +6 niveaux**,
  **+5 % a +12 % de stats**, **x1,6 a x2,2 de vie**, et **0 a 4 gardes**.
  **LA MONTEE VIT DANS LES GARDES, PAS DANS LES STATS**, et ce n'est pas un choix de
  confort : la formule de Donjon Mystere **soustrait** la defense, donc passe un certain
  ecart la defense du gardien depasse notre attaque et chacun de nos coups retombe au
  plancher d'un point. Mesure a +35 % — ce qu'il valait a TOUS les paliers — : **15 a 456
  coups** pour l'abattre pendant qu'il en mettait **2,5** a nous tuer. Aucune fin de
  descente n'etait gagnable, et personne ne s'en etait apercu faute d'avoir compte les
  coups. D'ou le plafond a +12 % : au-dela, ce n'est pas de la difficulte, c'est une
  saturation.
  **SES GARDES SONT DE LA PIETAILLE** — ils naissent au niveau du **premier etage** du
  donjon, celui qu'on dominait en arrivant. Quatre ennemis a la hauteur de l'equipe
  autour d'un gardien tuent en **un tour**, mesure faite : ce n'est plus un combat. A
  hauteur de pietaille on tient deux tours au contact de tout le monde, ce qui veut dire
  qu'on gagne en ne restant pas au contact de tout le monde — on les prend dans le
  couloir, un par un, comme dans le vrai jeu. Mesure de la salle entiere, du palier 1 au
  palier 30 : **4,4 puis 11 tours** pour la nettoyer, **3,3 puis 2,1 tours** de survie au
  contact de tous.
- **UN DONJON SUR QUATRE N'AVAIT PAS DE COMBAT FINAL.** Le gardien se posait au centre de
  sa salle, un cran a cote si l'escalier s'y trouvait — et ce cran pouvait tomber sur un
  mur : il etait alors abandonne **sans un mot** (mesure : 15 etages finaux sur 20 en
  avaient un). On balaie desormais la salle et l'on prend la case libre la plus proche du
  centre. 20/20.
- **ON NE RECRUTE PLUS EN TUANT : UN POKEMON DORT DANS LE DONJON.** Un ennemi abattu
  demandait a suivre une fois sur cinq (`djRecrute`, `DJ_RECRUE`, partis) — la regle des
  jeux principaux plaquee sur un roguelike, et elle disait le contraire de ce qu'on
  voulait : le seul moyen d'agrandir l'equipe etait de vider l'etage, donc de jouer
  exactement comme si l'on ne recrutait pas. A la place, **un seul** Pokemon dort par
  DESCENTE — pas par etage —, a l'etage que `djDormeurEtage` tire sur la graine, jamais
  celui du gardien. C'est un Pokemon qu'on **aurait pu croiser en ennemi ici** :
  `djDormeur` passe par `djEnnemi`, donc meme pot de biome, meme bande de force, meme
  niveau. Trois choses a ne pas defaire :
  - **il n'est d'aucun camp** (`k: 'dormeur'`), et c'est la que tout se joue. `djAgit`
    teste `la.dormeur` **avant** `la.k !== a.k`, sinon marcher dedans le FRAPPE — la
    seule recrue du donjon perdue d'un coup de museau. Meme raison dans `djCibles`,
    `djAutourDe` et `djRayon` : il n'est la cible de personne, et un rayon lui passe
    par-dessus plutot que de s'arreter sur lui. `djPas` ne le fait pas jouer non plus
    (seul `k === 'ennemi'` passe par `djIA`) : sinon on aurait fabrique un ennemi
    immobile et chasseur a la fois ;
  - **reveille, il est le JOUEUR 3**, tenu par la machine (`djAllieIA`) : il suit le
    chef par `djPartenaire`, encaisse, gagne de l'experience et monte de niveau. Trois
    et pas quatre (`djPlaceLibre`) — la plaque du bas a deux places, la troisieme tient
    dans le jeton `#djTrio` du bandeau (`djTrioRend`, dans le RENDU : les deux ecrans le
    montrent) ;
  - **il ne se garde qu'en BOUCLANT le donjon.** `djSolde` l'inscrit dans la liste des
    jouables au niveau ou il en sort, et l'annonce dans `gains.recrues` (« rejoint
    l'equipe ») et non dans `gains.niveaux`. Tomber en chemin, c'est le perdre. Il entre
    alors dans la GRILLE DE CHOIX du depart suivant, **starter ou pas** : `djSolde`
    ecrit `equipe[espece]` sans rien demander a personne, et `djJouables` prend toutes
    les cles de la poche — la liste s'ouvre sur les mille cent trente-neuf especes, pas
    sur les dix du depart.
- **PLUS AUCUNE CARTE GRISEE DANS LA GRILLE DE CHOIX** (octobre 2026). Elle montrait les
  dix starters quoi qu'il arrive, huit d'entre eux verrouilles et marques « A TROUVER » :
  une liste de courses. Mais **on ne debloque pas une liste** — le dormeur d'une descente
  est tire dans le pot du BIOME (`djDormeur` passe par `djEnnemi`), donc parmi toutes les
  especes. Les huit cartes promettaient neuf places la ou il y en a mille, et elles les
  promettaient a l'envers : on ne « decroche » pas Grenousse, on tombe sur qui dort a
  l'etage sept. `djCatalogue` rend donc exactement ce que rend `djJouables` — ce qu'on
  possede, starters possedes dans l'ordre des generations puis recrues par numero de
  Pokedex —, et le `off`, le « A TROUVER », la bulle de refus et leur CSS sont partis
  avec. Ce que la grille montre et ce qu'on peut jouer sont desormais **la meme chose**,
  et c'est ce que verrouille le banc (`test/arcade.js`, les deux listes comparees). Les
  deux fonctions restent separees : `djJouables` sert aussi aux fleches du joueur 2 et au
  bouton AU HASARD, `djCatalogue` a l'ordre d'affichage.
- **UN ENNEMI ABATTU DONNE TOUJOURS DE L'EXPERIENCE — ET IL FAUT QUE CA SE VOIE.** La
  regle n'avait jamais bouge : retirer le recrutement n'a touche qu'a `djRecrute`, et la
  mesure le confirme (58 points au tueur, 35 au partenaire, par ennemi de niveau 9).
  Mais le journal disait « Spododo est vaincu. » et **rien d'autre** : la jauge
  d'experience est un liseré de deux pixels en pied de plaque, et il faut **dix ennemis
  pour la remplir** (565 points de seuil au niveau 12 contre 58 par ennemi). Abattre un
  monstre ne rapportait donc visiblement RIEN, et la conclusion — la bonne, vu ce qu'on
  voit — a ete que le recrutement avait emporte l'experience avec lui. Le nombre est
  desormais **sur la ligne du K.O.** (« Spododo est vaincu. +58 Exp. ») et **monte
  au-dessus de chaque heros** qui l'encaisse. Deux details qui ne se devinent pas :
  - le gain est **calcule avant d'etre distribue** (`djGain` est pure). `djXp` peut faire
    monter d'un niveau, et `djMonte` ecrit alors dans le journal : appelee avant la ligne
    du K.O., on lirait « passe au niveau 13 ! » puis « est vaincu. » ;
  - il est **BLEU** (`#7ec8ff`), et il a ete vert jusqu'au 25 septembre 2026 : le vert
    est celui des **PV qu'on regagne** depuis que les baies existent (objectif 2), et
    deux « +12 » et « +58 » de la meme teinte au-dessus de la meme tete ne se
    distinguent pas. Une couleur par chose gagnee — le soin garde le vert, les degats
    l'or et le saumon, l'experience prend le bleu, qu'aucun autre nombre n'occupe ;
  - le nombre est pose **une demi-case plus haut** que les degats (`dy` de
    `djFlotte`, en cases). On tue toujours ce qui est COLLE a soi : le « −12 » de
    l'ennemi et le « +58 » du heros naissent a une case d'ecart, a la meme hauteur, et se
    lisaient « +58−12 ». Les echelonner dans le temps ne suffit pas — un nombre ne monte
    que de six pixels par dixieme de seconde, il faudrait une seconde entiere.
- **DEUX HEROS, ET PARFOIS UN TROISIEME : `djHeros` n'est pas `djEquipe`.** La paire
  choisie decide de tout ce qui se REGARDE et de tout ce qui se PERD — la camera, la
  coupure de l'ecran, l'echange de places, la descente des marches, la defaite — et
  l'equipe entiere est ce que les ennemis visent et ce que l'escalier emmene. Quatre
  endroits lisaient « tous les joueurs vivants » et se sont casses le jour ou il y en a
  eu trois : `djEchange` exigeait `length === 2` et se taisait donc des qu'on avait
  recrute (le couloir d'une case redevenait infranchissable) ; `djDessine` testait
  `vivants.length === 2` et l'ecran ne se separait **plus jamais** ; `djFinEtage` aurait
  laisse une recrue debout sauver une equipe a terre, et une recrue restee au loin barrer
  les marches ; `djNiveauEquipe` et `djTotalEquipe` auraient fait BAISSER le niveau des
  ennemis d'apres — toute la difficulte est calee sur une equipe de deux.
- **LE SOMMEIL SE VOIT ENFIN.** `a.dort` n'etait dessine nulle part : le gaz soporifique
  donnait un heros qui « ne repond plus » sans un mot, et le dormeur du donjon aurait ete
  un ennemi immobile de plus. Deux « z » qui montent au-dessus de la tete, dans
  `djActeurRend` — mauves pour le dormeur, blancs pour un endormi ordinaire.
- **UNE COLLISION DE NOM ENTRE LES TROIS FICHIERS DU JEU REMPLACE UNE FONCTION EN
  SILENCE.** `donjon-regles.js` declare `djChemin(e, ax, ay, bx, by)` — le parcours en
  largeur qui fait rejoindre le coequipier — et `donjon-rendu.js`, charge APRES, avait
  declare un `djChemin(num, forme, shiny)` pour le dossier d'un sprite. Meme portee
  globale, donc le second gagnait : `djPartenaire` recevait la chaine « 0001/3/0001 » a
  la place d'un `{dx, dy}`, et le coequipier ne bougeait plus — ni vers les marches, ni
  pour contourner un mur. Rien ne le disait, la partie tournait. Renomme
  `djSpriteChemin`. Pour verifier apres toute addition :
  `grep -hoE '^(function|var) dj[A-Za-z_$]*' public/jeu/donjon-*.js | sort | uniq -d`
  (`djPvMax` sort aussi : il est declare deux fois dans les regles, et c'est la seconde
  qui compte).
- **LA METEO EST ATTENUEE, ET C'EST LE COEUR DE L'OBJECTIF** (`DJ_METEOS`,
  `djMeteoDe`, `djMeteoMult`). Dans Explorers of Sky elle change les degats d'un type
  entier (x1,5 / x0,5), grignote les PV chaque tour et occupe des etages entiers : trois
  facons de perdre une equipe sans l'avoir vue venir. Ici, **un etage sur quatre**
  (tire sur la GRAINE, donc identique des deux cotes du reseau et rejouable au banc),
  **±20 %** sur un type qui monte et un qui descend, et **aucun degat de fin de tour** —
  c'est exactement le genre d'usure invisible qui tue une equipe qu'on croyait
  tranquille, et le donjon n'a aucun soin a lui opposer. Quatre temps : pluie (Eau+,
  Feu−), soleil (Feu+, Eau−), grele (Glace+, Feu−), sable (Roche+, Vol−) — les deux
  derniers ne portent RIEN dans le vrai jeu une fois les degats retires, il a donc fallu
  leur donner un sens.
  Trois choses a ne pas defaire : `djDegats` reste **PURE** — elle recoit le temps en
  argument comme son hasard, sinon elle n'est plus mesurable au banc ; la meteo voyage
  dans le bulletin **COMPLET** et le client la GARDE d'un tour a l'autre (sans ca il
  pleut le temps d'un bulletin) ; et elle se dessine **hors de `DJ_EFFETS`** — c'est la
  seule couche du rendu dans ce cas, parce qu'elle CHANGE LES DEGATS : la cacher en mode
  rapide, c'est laisser taper vingt pour cent moins fort sans rien pour l'expliquer.
  Elle se lit a trois endroits : une ligne de journal a l'arrivee, l'entete
  (`djEnteteTexte`, dans le RENDU : les deux ecrans l'affichent — le journal DEFILE), et
  ce qui tombe a l'ecran. Le **soleil** a demande deux passes : un voile chaud de dix
  pour cent ne se distingue pas d'un etage sans meteo sur une foret deja etalonnee en
  vert. Il lui faut une FORME — quatre colonnes de lumiere en biais — et non une couleur.
- **LES COUPS CRITIQUES : 12 %, x1,5, POUR TOUT LE MONDE** (`DJ_CRIT`, `djCritique`) —
  l'ennemi comme nous, sinon c'est une difficulte deguisee d'un cote et une punition de
  l'autre. Le point qui compte : **`djDegats` reste PURE**. Elle recoit le critique tout
  tire, en argument, comme son hasard (`r`) — un `Math.random()` glisse dedans casserait
  la seule fonction du jeu qu'on peut mesurer au banc sans fabriquer une partie, et rien
  ne le dirait. Le tirage vit dans `djFrappe`, avec le reste. Et il **se voit**, sinon ce
  n'est qu'un degat qui varie : « Coup critique ! » au journal, et le nombre qui monte
  prend un `!`, du jaune vif et un tiers de taille en plus — la couleur seule ne
  suffisait pas, le « super efficace » est deja dore et deux ors voisins ne se
  distinguent pas au-dessus d'une tete de quarante pixels.
- **LES STATUTS SONT ATTENUES DE MOITIE, ET C'EST TOUT L'OBJECTIF** (`DJ_STATUTS`,
  `djStatutPose`, `djStatutUse`, `djStatutBloque`, `djStatutRate`). Le vrai jeu en a une
  dizaine et un statut mal tombe termine une descente. Ici QUATRE — brulure, poison,
  paralysie, confusion —, **ni gel ni sommeil par attaque** (le sommeil reste le piege
  soporifique et le dormeur), et chaque chiffre divise par deux : **15 %** de chance de
  poser au lieu de ~30, **1/16** des PV max par tour au lieu de 1/8, **un tour sur
  trois** perdu a la paralysie au lieu d'un sur deux, **une frappe sur quatre** a cote en
  confusion au lieu d'une sur deux, duree **toujours de 3 a 6 tours**, et **moitie sur le
  gardien** — un boss paralyse six tours n'est plus un combat.
  Trois regles qui ne se negocient pas : **un statut ne tue jamais** (plancher a 1 PV,
  comme les pics) ; **on n'en cumule pas deux** (une seule pastille tient sur un
  portrait, et deux usures a la fois tuent une equipe sans qu'elle ait rien vu venir) ;
  et **un etage neuf remet tout a plat** — l'escalier est le seul repos du donjon.
  L'usure passe sur TOUT LE MONDE, ennemis compris, sinon le poison serait un bouton
  « gagner » reserve au joueur. Le champ vient de la table de Showdown
  (`statutDe` dans `lib/moveset.js` : `status` ET `secondary`/`secondaries`, plus
  `volatileStatus` pour la confusion — une attaque qui embrouille sans empoisonner
  n'aurait rien pose sans cette lecture) ; la CHANCE, elle, n'en vient pas : elle vit
  dans les regles, parce que deux sources pour un meme chiffre en font deux le jour ou
  l'on regle la difficulte. Ca se voit a deux endroits : la pastille du portrait
  (`djStatutRend`, dans le RENDU) et un point de couleur au-dessus de l'acteur dans le
  donjon — la plaque ne montre que les deux heros, et le poison use aussi les ennemis.
- **LES CRANS DE STATS — LA MOITIE DU REPERTOIRE QUI NE FAISAIT RIEN** (objectif 13 ;
  `DJ_CRANS`, `djCranPose`, `djStatAvec`, `djFrappeCrans`, `djCransRend`). Danse-Lames,
  Rugissement, Toile, Grimace : elles ne tapent pas, elles changent les forces en
  presence. **Elles n'existaient pas ici**, et pour deux raisons qu'il fallait lever
  toutes les deux — c'est ca, le travail :
  - `lib/moveset.js` jetait tout ce qui a moins de 10 de puissance. Une attaque de statut
    vaut **zero** chez Showdown : aucune n'entrait dans le repertoire, jamais ;
  - et celle qui serait passee aurait ete rangee en SPECIALE (`c: m.category ===
    'Physical' ? 'phy' : 'spe'` n'a que deux branches), donc frappee comme les autres
    avec une puissance de zero — le coup le plus faible du jeu. D'ou la troisieme
    valeur, **`'sta'`**, dont `djFrappe` se sert pour sortir AVANT tout calcul de degat.

  Les chiffres, et ce sont eux qu'on relira : **cinq stats** (ni precision ni esquive,
  elles ont leur objectif et leur tirage a elles), **un cran a ±20 %**, **de −3 a +3**,
  **jusqu'a la fin de l'ETAGE**. Le ±20 % est **lineaire** et non multiplicatif comme
  chez eux (x1,5 / x2 / x2,5) : dans une formule qui ADDITIONNE la puissance a l'attaque,
  trois Danse-Lames a x2,5 feraient une arme absolue. Mesure : +3 crans font passer un
  coup de 14 a 21, et de 36 a 54 sur un ennemi ordinaire.

  Six choses qui ne se devinent pas :
  - **les crans ne vivent PAS dans `a.stats`**. `djStats` refait ce tableau a chaque
    niveau et a chaque evolution : un cran ecrit dedans serait efface au premier passage
    de niveau. Ils vivent a part (`a.crans`) et se lisent au moment de s'en servir —
    `djStatAvec`, **seul point d'entree**, appele par `djDegats` et par `djOrdre` ;
  - **le signe decide de la cible**, pas le champ `target` de Showdown (`cranPortee`
    dans `lib/moveset.js`). Ce qui monte va sur soi, ce qui baisse sur l'en face : de
    cette facon-la il est **impossible** d'ecrire une attaque qui renforce l'adversaire,
    ce que `target: 'allies'` (Grondement) aurait fait tout seul. Meme raison pour
    refuser les attaques a signes MELANGES : on ne saurait pas ou les envoyer ;
  - **il a fallu une neuvieme portee**, `DJ_P_MOI`. `djCibles` ne rendait JAMAIS le
    lanceur : une Danse-Lames aurait « frappe dans le vide » a chaque fois, en consommant
    le PP ;
  - **un Pokemon a toujours de quoi frapper** (`djMovesFrappe`), et c'est le piege que
    les crans ont tendu. Chrysacier n'apprend qu'Armure et Rempart : depuis qu'elles
    entrent dans le repertoire, le secours de `lib/moveset.js` (« aucune attaque de
    niveau ») ne partait plus, et il descendait avec deux boutons incapables de tuer quoi
    que ce soit. On teste la liste des coups qui FRAPPENT, pas la liste tout court ;
  - **un cran reste dans la plaque** (`djMovesCran`), sinon l'objectif s'eteint tout seul
    au milieu du jeu. Mesure sur quatre cents especes : `dispo.slice(-4)` garde les quatre
    attaques les plus RECENTES, et les attaques de statut tombent tot (niveaux 1 et 10,
    leur echelle a elles) — au niveau 20, neuf especes sur dix ont un cran sous les
    doigts ; **au niveau 50, une sur onze**. Or la sauvegarde ne garde que le niveau et
    l'experience, **pas les attaques** : un heros repris au palier 40 est FABRIQUE au
    niveau 50. On echange donc la premiere case (la plus ancienne des quatre) contre le
    meilleur cran connu — 93 % a tous les niveaux. Ce n'est pas une case perdue : l'appui
    long ouvre le rangement, on la coupe en deux gestes ;
  - **les attaques de statut ont leur PROPRE echelle de niveaux**. `ECHELLE` est la
    mediane du niveau ou tombe le n-ieme coup OFFENSIF : les glisser dans cette file-la
    aurait repousse d'un cran toutes les vraies armes de mille quatre cents especes.
    Elles sont bornees a **DEUX** par espece — une plaque a quatre cases, et a trois
    Danse-Lames il ne reste rien pour frapper. La feuille d'Antoine, elle, ne liste que
    des coups qui frappent : les quarante especes jouables recoivent donc leurs deux
    crans par le learnset, la feuille restant seule maitre des degats.

- **CE QUE LES CRANS ONT APPRIS SUR LA PLAQUE — ET ON NE LE DEVINE QU'EN MESURANT.** On
  les met naturellement a cote du nom, avec le statut et l'objet tenu. C'est faux, et le
  navigateur le dit : a **390 px** de fenetre, chaque plaque fait 183 px et **la ligne du
  nom en a 118**. Avec un statut et un objet tenu elle demande deja **128** — et le NOM y
  tombe a **ZERO pixel**, defaut qui existait AVANT les crans et que personne n'avait
  mesure. Une seule pastille de cran la portait a 168, cinq a 304. Cette ligne ne passe
  jamais a la ligne (regle payee : un nom long renvoyait la mention en dessous et toute
  la plaque descendait, donc les cases d'attaque retrecissaient pour un nom), il n'y
  avait donc rien a regler. Trois consequences, toutes mesurees :
  - **les crans vont sur la ligne des PV**, et c'est leur place : un cran dit « je tape
    combien, je vais a quelle vitesse EN CE MOMENT » — une constante vitale, pas une
    identite. La jauge est `flex:1`, elle rend la place ;
  - **une pastille, pas cinq** : `ATQ▲▲` (le cran le plus FORT, par son amplitude) et un
    `+N` pour dire qu'il y en a d'autres. Cinq stats a la fois — c'est possible — font
    150 px sur une ligne qui en a 118. Le detail est dans la bulle et dans le journal,
    qui les nomme un par un au moment ou ils tombent. Le `+N` part le premier au rang
    `r0`/`r1` : il coute 22 px et la jauge de PV descendait a 21 px, or la jauge est ce
    qui dit si l'on va mourir ;
  - **deux planchers de plus** : `min-width:3.2em` sur le nom et `min-width:40px` sur la
    jauge. C'est exactement la lecon deja payee sur les cases d'attaque (« on lisait
    ×½ 2 sans savoir de quelle attaque il s'agissait ») — `flex` cede jusqu'a zero si on
    ne l'en empeche pas.

  Meme histoire sur la CASE d'attaque, capture a l'appui : elle fait 90 px, dont 19 de
  plan de portee et 34 de plancher pour le nom. Il en reste 25, et « ATQ▼ » en demande
  42 — la fleche se faisait couper par le bord du bouton. L'abrege de la stat est donc
  dans son propre `<i class="q">` et **c'est le CSS qui le retire** aux rangs serres ; il
  ne reste que les fleches, qui disent ce qu'on compare entre quatre boutons (ca monte ou
  ca baisse, et de combien), le nom de l'attaque etant deja au milieu de la case. En CSS
  et non en JavaScript : le rang change avec la fenetre, une regle de rendu qui en depend
  serait fausse a chaque redimensionnement.

- **LES TALENTS — UNE TABLE FERMEE, ET C'EST LA TOUT LE TRAVAIL** (objectif 14 ;
  `DJ_TALENTS`, `djTalentDe`, `djTalentDegats`, `djTalentAbsorbe`, `djTalentContact`,
  `djTalentRefuse`, `djTalentVole`, `djIntimide`, plus `PMD_TALENTS` dans `server.js`).
  Quinze talents : Intimidation, Brasier/Torrent/Engrais/Essaim, Statik/Corps
  Ardent/Point Poison, Absorb-Volt/Absorb-Eau, Cran, Corps Sain/Ecran Fumee/Corps Metal,
  Levitation. **319 especes sur 1 139** en recoivent un — un quart du dex.
  - **UNE ESPECE NE RECOIT UN TALENT QUE S'IL EST DANS LA TABLE.** Afficher « Tempo
    Perso » sous un portrait alors que rien dans le code ne le connait est PIRE que de
    ne rien afficher : on joue avec, on compte dessus, et il ne se passe rien. D'ou le
    filtre, refait des deux cotes du tuyau.
  - **LE SEUL RISQUE EST LA LISTE EN DOUBLE, et il est SILENCIEUX.** `DJ_TALENTS` porte
    les EFFETS (regles), `PMD_TALENTS` porte le TRANSPORT (serveur). Un identifiant
    present cote serveur seulement ne coute que des octets ; **l'inverse eteint un talent
    sans un mot** — il est ecrit, il ne remonte jamais, et rien ne le dit. Le banc
    compare donc les deux listes caractere pour caractere (`test/arcade.js`, il LIT
    `server.js`). Ne jamais ajouter un talent d'un seul cote.
  - **POURQUOI LE SERVEUR FILTRE plutot que d'envoyer le dex tel quel** : le dex connait
    **321 talents distincts**, soit **36,5 ko** sur les 198 du monde (+18 %) pour que le
    client en jette 97 %. Filtre, le monde passe de **198 367 a 207 118 octets**
    (+4,4 %). C'est la meme raison que les cles courtes de `especes[id]` : ca voyage
    jusqu'a un iPad en 4G.
  - **LE TALENT APPARTIENT A L'ESPECE, PAS AU POKEMON.** Pose par `djActeur`, **repose
    par `djEvoApplique`** : sans cette seconde ligne, Chenipan garderait a vie le talent
    qu'il n'avait pas. Et le choix est le **premier emplacement implemente**, jamais un
    tirage — une personnalite qui change d'une descente a l'autre n'en est pas une.
  - **AUCUN EFFET NE DOUBLE UNE REGLE DEJA ECRITE**, et c'est ce qui rend la fournee
    courte a lire : les crans passent par `djCranPose` (donc Corps Sain refuse aussi
    l'Intimidation, comme chez eux, **sans une ligne de plus**), les statuts par
    `djStatutPose` (donc ses 15 % et l'interdiction d'en cumuler deux), les degats par la
    meme chaine de multiplications que la meteo et l'objet tenu. Un talent qui aurait
    son propre tirage en ferait deux le jour ou l'on regle la difficulte.
  - **« AU CONTACT » N'EXISTE PAS DANS NOS DONNEES.** Showdown porte un drapeau
    `contact` sur chaque attaque ; la table de la ROM, elle, ne connait que des PORTEES.
    `djAuContact` lit donc les deux seules choses vraies ici — une portee de melee
    (`DEVANT`, `COIN`, `VOISINS`, `FLANCS`) **et** une cible effectivement collee. Sans
    le second test, un lance-flammes tire a six cases paralyserait le tireur.
  - **L'INTIMIDATION A BESOIN D'UNE MEMOIRE** (`a.intimide`, remis a plat par
    `djTalentRaz` au meme endroit que les statuts et les crans). Chez eux elle part a
    l'ENTREE sur le terrain ; ici on se croise dans un couloir, donc elle part quand
    quelqu'un arrive au contact — et **une seule fois par etage et par victime**. Sans
    cette memoire, rester colle a un Intimidation fait tomber a −3 en trois tours : ce
    n'est plus un talent, c'est une arme. Elle est constatee dans `djPas`, **apres** le
    menage des tombes : elle part quand deux Pokemon se TROUVENT au contact, que ce soit
    l'un ou l'autre qui ait fait le pas.
  - **LEVITATION NE DONNE AUCUNE IMMUNITE DE TYPE** — nos types n'en ont pas, la lecture
    n'aurait pas de sens. Elle fait la seule chose qui en garde un dans un donjon : les
    pieges qui se declenchent SOUS le pied (`pics`, `bond`, `explosion`, `pp`) ne partent
    pas. Le gaz, la nuee, l'alarme et le courant d'air n'ont rien a voir avec le sol, ils
    attrapent un Pokemon qui flotte comme les autres. Le piege survole est quand meme
    **marque** (`vu = 2`) : cache, le talent ne se verrait pas ; laisse arme, il ne
    servirait qu'a soi et le coequipier tomberait dedans au tour suivant.
  - **« CRAN » N'EST PAS LE TALENT QUE LA FEUILLE DECRIVAIT.** Elle appelait « Cran » le
    talent qui refuse les crans negatifs ; dans le jeu, Cran (`guts`) monte l'Attaque de
    moitie quand on porte un statut, et celui qui refuse les baisses est Corps Sain
    (`clearbody`). Les deux sont ecrits plutot que confondus — un talent qui ne fait pas
    ce que son nom dit se joue faux, et c'est exactement le defaut que l'objectif voulait
    eviter.
  - **IL SE LIT SUR LA FICHE, PAS SUR LA PLAQUE.** Une troisieme ligne d'etat dans
    `djFicheRend` (donc les DEUX ecrans l'ont), **en tete** des trois : le talent dit qui
    il est, l'objet tenu ce qu'il porte, le statut ce qu'il subit. La ligne du nom de la
    plaque a 118 px et elle est deja pleine (lecon mesuree des crans) ; un talent ne
    change jamais de tout une descente, il n'a rien a y faire. Il voyage dans le bulletin
    (`acteur()` de `lib/duo.js`) : sans cette ligne, l'ami lit « SANS TALENT » sous un
    Pokemon qui vient de taper une fois et demie plus fort sous ses yeux.

- **LE FAUX DOM D'UN BANC DOIT RENDRE CE QUE SES ENFANTS PORTENT.** Celui de
  `test/duo.js` ne rendait dans `textContent` que le texte pose sur l'element lui-meme.
  Le jour ou le gros chiffre d'une case est passe de « 6 » (un texte) a deux morceaux, le
  banc a lu une chaine **vide** — et l'aurait laissee passer si le controle n'avait pas
  ete ecrit le meme jour. Celui de `test/arcade.js` concatene depuis toujours ; les deux
  le font maintenant. Un faux DOM qui rend moins que le vrai fait passer des rendus qui
  n'affichent rien.

- **LE SON EST DECLENCHE PAR L'ECRAN, JAMAIS PAR LES REGLES** — et c'est la seule chose
  a comprendre de `public/jeu/donjon-son.js` (quatrieme fichier du jeu, charge par
  `arcade.html` ET `duo.html`, jamais par le salon). En ligne, `djFrappe` tourne sur le
  VPS : un `djSon('coup')` pose dedans ne ferait de bruit sur AUCUN des deux ecrans. On
  OBSERVE donc la partie a chaque image (`djSonVeille`) — les coups qui apparaissent,
  les PV qui tombent a zero, l'etage qui change, le niveau qui monte, la scene
  d'evolution — et l'on sonne ce qui est neuf. Le meme code vaut en local et en ligne,
  parce que les deux recoivent les memes tableaux.
  Quatre pieges, et le troisieme a rendu le jeu A DEUX entierement muet pendant des
  semaines :
  - **iOS ne laisse sortir aucun son avant un geste** : l'`AudioContext` nait
    `suspended`, il est donc cree au premier `pointerdown`/`keydown` et pas au
    chargement ;
  - **... et le BOUTON SILENCIEUX de l'iPad coupe le Web Audio sans rien dire.** La page
    tourne, le contexte est `running`, les oscillateurs partent, il ne sort RIEN — c'est
    la panne la plus courante du son sur iOS, et on la cherche dans le code. Depuis iOS
    16.4, `navigator.audioSession.type = 'playback'` dit au systeme que c'est du
    CONTENU, pas une notification : l'interrupteur lateral cesse alors de s'appliquer.
    Une ligne dans `djSonReveille`, ignoree partout ailleurs. Et comme « le son ne marche
    pas » est une phrase qu'on ne peut pas verifier — rien ne distingue un jeu silencieux
    d'un jeu qui n'a rien a dire —, **rallumer le son joue une note** : c'est le seul
    essai possible ;
  - **ON NE DEMANDE PLUS « EST-CE LA MEME PARTIE ? ».** La veille comparait
    `DJ_SON_ETAT.partie !== e`, l'OBJET, pour decider d'oublier ce qu'elle savait. A
    l'arcade `DJ` est fabrique une fois par descente : la garde ne servait qu'au depart.
    En ligne, `duoApplique` fabrique un objet NEUF a chaque bulletin — c'est sa regle,
    « le bulletin qui arrive EST la partie » — donc a chaque TOUR : la veille se croyait
    devant une partie neuve a chaque tour, recopiait l'etat **sans un bruit**, et
    sortait. Jamais un coup, jamais un K.O., jamais une montee de niveau, jamais l'etage.
    Chaque mesure porte desormais sa propre memoire et la meme regle — **inconnue, on la
    note sans sonner ; connue, on sonne la difference** —, ce que les PV et les coups
    faisaient deja. Une descente neuve ne peut pas rejouer les K.O. de la precedente pour
    autant : un K.O. n'est pas un ETAT, c'est un PASSAGE a zero, et personne ne repasse a
    zero en naissant. `djSonOublie()` reste, pour l'ecran qui veut vraiment le silence ;
  - et les coups se comparent en **LONGUEUR** du tableau et non par leur `t0`, qui est
    dans le FUTUR (les coups d'un tour sont echelonnes). Les bruitages sont **synthetises** (quelques oscillateurs et une
  enveloppe : zero fichier, zero droit, zero octet dans le depot) ; seuls les **cris**
  sont de vrais fichiers, relayes comme les sprites (`GET /api/pmd/cri/<espece>.mp3`,
  gardes dans `~/.claude/phone_director/ps-cries/`) — et **une forme n'a pas de cri a
  elle** : `raichualola.mp3` rend 404, le serveur retombe sur l'espece de BASE que lui
  donne le dex. Un bouton `♪` dans les deux barres coupe tout, garde dans `localStorage`.
- **DIX BIOMES, ET LES POKEMON QUI VONT AVEC** (objectif 41). Il y en avait QUATRE, et
  la grotte etait un fourre-tout mesurable : **432 especes sur 1 139** y tombaient —
  huit types sur dix-huit, Electrik et Psy compris, ce qui ne veut rien dire. Trois
  descentes sur quatre se ressemblaient. Les dix, et leur compte d'especes mesure sur le
  dex reel : ruines 180, foret 174, centrale 136, lac 127, grotte 114, pilier 103,
  volcan 89, marais 80, prairie 75, congere 61. Chacun est pris dans un vrai donjon des
  jeux (Ruines d'Alpha, Centrale Abandonnee, Pilier Celeste, Marais de Vastaquatre,
  Route 1, Antre Glacial). Cinq choses a ne pas defaire :
  - **C'EST L'ORDRE DE `PMD_BIOMES` QUI RANGE LES ESPECES, PAS SA LISTE** (`server.js`,
    lu par `pmdBiomeDe`) : on prend le PREMIER type qui correspond. Dracaufeu est
    Feu/Vol et doit aller au volcan, pas au pilier ; Leviator est Eau/Vol et va au lac ;
    Artikodin est Glace/Vol et va a la congere — d'ou la Glace **en tete**. Deplacer une
    ligne deplace des centaines d'especes d'un coup, et rien ne le dirait : on s'en
    apercevrait en croisant Magneti dans un lac, trois descentes plus tard. Le banc lit
    la table DANS `server.js` (une copie serait une deuxieme verite) et verifie dix
    doubles types.
  - **UNE GROTTE REPEINTE N'EST PAS UN BIOME** — la lecon de la foret, et elle valait
    pour quatre des six neufs. Ce qui fait la famille, c'est la MATIERE :
    `djSolTexture` / `djMurTexture` posent les joints des **ruines** (appareil croise sur
    une maille de DEUX cases, mortier plus CLAIR que la dalle — une rainure noire se lit
    comme une fissure), la tole rivetee de la **centrale** (panneaux de trois cases,
    rivets, cables, grilles d'aeration) et la neige de la **congere**. Le **pilier** n'a
    pas de roche du tout : `djMur` rend immediatement, ce qui borde la plate-forme est le
    CIEL (`P.fond`), et `djBordVide` dessine l'arete claire et l'epaisseur qui plonge —
    sans elle le sol flotte comme un autocollant. **Marais** et **prairie** gardent la
    famille `foret` : ce sont des exterieurs herbus, la bonne famille existait deja.
  - **UN MOTIF A L'ECHELLE DE LA CASE FAIT REAPPARAITRE LA GRILLE**, et la congere l'a
    prouve une deuxieme fois : la coiffe de neige ne prenait que le HAUT de chaque bloc
    (46 %), les blocs d'un meme mur se touchant — donc **une bande blanche par rangee**,
    la glace entre deux, et la carte entiere en CODE-BARRES. Elle couvre la case entiere,
    et a **28 %** seulement : a 62 % le dessus des blocs devenait aussi clair que le sol
    de neige et l'on ne distinguait plus un mur d'un couloir. Les deux defauts ne se
    voient qu'a l'ecran, aucune relecture ne les montre.
  - **DEUX BIOMES ETAIENT PAUVRES EN GARDIENS.** A 520 points de stats fixes, le marais
    en rendait **10** et la prairie **11** contre 39 a 55 ailleurs — le meme gardien tous
    les trois passages dans deux donjons sur dix, invisible avant la dixieme descente. Le
    seuil descend donc de vingt en vingt jusqu'a en avoir **25**, et jamais sous **450**
    (`BOSS_HAUT`, `BOSS_BAS`, `BOSS_ASSEZ`). Les sept biomes fournis ne bougent pas d'une
    espece. Apres : 25 a 40 partout.
  - **LE LIQUIDE APPARTIENT AU BIOME.** La boue du marais est **opaque** comme la lave —
    on ne voit pas le fond d'une vasiere —, et le pilier n'a **pas de liquide du tout**
    (`sansLiquide`, lu par `djMares`) : a mille metres, ce qui fait tomber c'est le bord.
    Et `djFeux` ne suit plus le style mais un drapeau `ciel` : **cinq biomes sur dix sont
    dehors** (foret, prairie, marais, congere, pilier) et la lumiere y tombe du ciel au
    milieu des salles. Une congere eclairee a la torche redevient un souterrain bleu.
- **Les movesets du donjon ne viennent pas de Showdown tels quels.** Le rythme des jeux
  principaux n'est pas le notre : des especes qui apprennent tout au niveau 1, d'autres
  rien avant 40. La regle est dans **`lib/moveset.js`** (`server.js` ne fait que
  l'appeler) et elle a deux sources : la **feuille d'Antoine**, lue une fois pour toutes
  par `bin/moveset-pmd.js` et figee dans `lib/moveset-pmd.json` — quarante especes, leurs
  niveaux a elles, un stade evolue heritant au niveau 1 de ce que le precedent savait —
  et, pour les mille quatre cents autres, **leurs** attaques replacees sur **l'echelle**
  mesuree sur la feuille : 1, 10, 19, 28, 36, 43, 49, puis un cran tous les sept niveaux.
  Deux pieges deja payes : Showdown ne range le repertoire que sous l'espece de BASE,
  donc 271 formes (megas, Gigamax, Arceus Insecte) sortaient **sans une seule attaque**
  — et leur entree existe parfois, vide, ce qui arrete un `||` naif avant qu'il demande a
  la mere ; et a egalite de niveau c'est la **puissance** qui departage, sinon
  `djMovesDe` (qui garde les quatre DERNIERS coups) jette Fatal-Foudre au profit de
  Vive-Attaque, par ordre alphabetique.

- **LE SAC EST D'EQUIPE, HUIT CASES, ET IL COUTE LE TOUR** (objectifs 2 et 6). Le
  catalogue est `DJ_OBJETS` dans `donjon-regles.js` : quatre baies, cinq graines, six
  orbes, sept objets tenus. On ramasse **en marchant dessus** (`djRamasse`, appele par
  `djAgit` juste AVANT `djDeclenche` — un piege peut teleporter, et l'objet de la case
  qu'on vient de quitter serait perdu sans qu'on l'ait vu) ; sac plein, on ne ramasse
  pas et **le journal le dit**, sinon on croit avoir pris.
  - **UN ORBE EST UN EFFET DE SALLE, ET LA PORTEE S'ECRIT UNE SEULE FOIS**
    (`djOrbeDans` : la salle de celui qui l'utilise, ou ses huit voisins dans un
    couloir). Elle a ete sortie de `djOrbeCibles` le jour ou l'Orbe de Deminage est
    arrive : lui vise des **cases**, les autres des **acteurs**, et deux ecritures de la
    meme regle finissent toujours par diverger d'une case sans que personne le voie.
  - **LE BULDIZORBE ABAT TOUS LES MURS DE L'ETAGE** (`djMursTombent`) : l'etage entier
    devient UNE salle, comme chez eux. Il ne touche a personne — c'est le TERRAIN qui
    change : plus un couloir ou se faire coincer, plus un detour vers l'escalier, mais
    plus un endroit ou se cacher non plus, et les orbes joues ensuite portent sur tout
    l'etage. Trois points qui ne se devinent pas. **Le pourtour reste** (on abat
    `1..w-2`, `1..h-2`) : c'est lui qui tient l'etage dans son tableau. **`carte.salles`
    est reecrit** — `djSalleDe` lit ce tableau, et tout ce qui parle de salle en depend
    (portee des orbes, salle monstre, attaques de salle) ; abattre les murs sans le dire
    laisserait des cloisons invisibles dans les regles. **Elle est IDEMPOTENTE**, et
    c'est ce qui la fait passer en ligne : la carte ne voyage qu'avec l'etage (bulletin
    complet), donc seul le drapeau **`murTombe`** part a chaque tour et `duoApplique`
    REFAIT la demolition chez l'ami — renvoyer la carte entiere pour un orbe joue une
    fois par descente couterait deux kilo-octets par tour toute la partie. Meme famille
    de probleme que `revele` et `e.vu`, et `test/duo.js` le verrouille.
  - **L'ORBE DE PANIQUE POSE LA CONFUSION A COUP SUR** sur toute la salle, comme la
    Petrigraine : les 15 % de `DJ_STATUT_CHANCE` sont le tirage d'une ATTAQUE, pas d'un
    objet a 260 P qu'on depense. Sa couleur est celle du statut (`DJ_STATUTS.confus`),
    comme la Griffe Rasoir porte celle du nombre critique.
  - **L'ORBE DE DEMINAGE NE FAIT RIEN DE NEUF** : il marque les pieges de la salle comme
    **vus**, et `djDeclenche` sortait deja sur `p.vu === 2` — decouvrir un piege, c'est
    le desamorcer, c'est ce qui fait qu'on ne retombe jamais deux fois dans le meme. Il
    s'arrete a la SALLE : sur l'etage entier il remplacerait la prudence par un achat.
  - **LA REANIGRAINE EST LE SEUL OBJET QUI PART SANS QU'ON LE CHOISISSE**
    (`djReanime`, appelee dans `djFrappe` juste apres la ligne du K.O.). C'est l'objet de
    Donjon Mystere, celui qui fait descendre un etage de plus : il attend dans le sac et
    n'existe qu'a l'instant ou un heros tombe. **Elle releve a PLEINE VIE et efface le
    statut** — relever a trois points de vie rend le tour suivant identique au precedent,
    on retombe, et la graine est partie pour une ligne de journal. **Elle ne sauve que
    l'equipe** (`k === 'joueur'`) : le sac est a nous. **Elle refuse d'etre croquee**
    (`djUtilise` sort AVANT le `splice`) et le dit, sinon elle partirait sans rien faire.
    Et elle se paie **400 P**, hors du prix de sa famille : a 90 P on en garderait trois
    en permanence et tomber ne voudrait plus rien dire. `djFrappe` est le seul endroit ou
    un heros peut tomber — les pieges et les statuts s'arretent a 1 PV.
  - **LA PETRIGRAINE EST LE PENDANT HOSTILE DE L'EXPLOGRAINE** : meme geste, meme case
    d'en face, un statut au lieu des degats. Elle pose la paralysie **a coup sur** (le
    zero passe a `djStatutPose`) — les 15 % sont le tirage d'une ATTAQUE, et une graine
    qu'on depense ne se rate pas. Sur un ennemi deja marque elle ne cumule pas, **et le
    journal le dit** : sans cette ligne elle se lit comme une graine qui ne marche pas.
  - **LA GRIFFE RASOIR DOUBLE LE CRITIQUE** (`djCritChance`, `DJ_CRIT_GRIFFE`) : 12 %
    deviennent 24 %, un coup sur quatre au lieu d'un sur huit. Elle double et n'ajoute
    pas : +5 points donnerait 17 %, soit trois descentes avant de s'apercevoir de quoi
    que ce soit. C'est le seul objet tenu qui touche au HASARD et non aux degats — d'ou
    `djCritique(r, a)`, qui garde son premier argument pour le banc de la formule.
  - **LA GRAINE BOMBE S'APPELLE EXPLOGRAINE** depuis le 1er octobre 2026 : c'est la Blast
    Seed, elle l'a toujours ete. **L'identifiant n'a pas bouge** (`bombe`) — il est ecrit
    dans les sauvegardes, et le renommer les aurait videes de leurs graines.
  - **LA BAIE LECHI EST LA SEULE CHOSE QUI RENDE DES PP**, et elle VISE TOUTE SEULE
    (`djLechiCase`, `DJ_LECHI_PP` = 10). Rien n'en rendait : les PP d'une descente
    etaient le stock du depart, le seul amortisseur etant l'attaque normale. Trois
    decisions tiennent ensemble. **Pas de sous-menu** — utiliser un objet est deja UN
    choix, en demander un second pour designer la case serait le seul geste du donjon
    qui en coute deux ; elle prend donc **la plus entamee**, a egalite la premiere de la
    plaque. **Elle saute les attaques coupees** (`off`) : le joueur les a grisees
    lui-meme, y verser dix PP perd la baie sans qu'il le voie. **Elle est RARE** — un
    jeton sur dix-huit comme un orbe, 200 P chez Kecleon (la seule baie qui echappe au
    prix de sa famille dans `djPrix`) — parce que l'attaque normale doit rester le vrai
    fond de sac : une baie a PP qu'on a toujours en poche rend le budget de PP
    decoratif, et c'est lui qui fait choisir ses coups. Plaque pleine, elle se croque
    quand meme et le journal le dit, comme la Graine Bombe qui eclate dans le vide.
  - **LE CARNET S'ANNONCE EN ARRIVANT** (`djMissionsDit`, appelee par `djMissionsPose`),
    et c'est un garde-fou, pas un confort. Tant que TOUTES les missions descendaient, le
    silence n'existait pas : on finissait toujours par tomber sur « X attend a cet
    etage ». Depuis qu'une mission appartient a un donjon, **ne rien voir de toute une
    descente est un etat NORMAL** — celui ou l'on porte trois contrats pour trois autres
    donjons — et il se lit exactement comme une panne. Signale en jouant le jour meme :
    mission acceptee, descente entiere, pas un mot. Le journal dit donc des la premiere
    seconde ce qui descend (et a quel etage, quand la mission porte un rang), combien
    attendent ailleurs, et — le cas qui compte — **« aucune mission dans ce donjon »**
    quand rien ne descend. Dans la meme veine, un perdu que `djMissionsSeme` n'arrive pas
    a poser (pas une case libre, ou une espece que le dex ne sert plus) **le dit** : les
    deux sorties etaient muettes, et l'on fouillait l'etage annonce de bout en bout.
  - **ON PEUT POSER UN OBJET AU SOL** (`djJette`, choix `{t:'jette', i}`, interrupteur
    POSER dans la fenetre du sac). Huit cases et rien pour en liberer une : le sac plein,
    `djRamasse` laisse l'objet au sol en le disant, et l'on finit la descente a ramasser
    des refus. Trois points : on **pose**, on ne detruit pas (l'objet se reprend en
    marchant dessus, a ses pieds d'abord puis sur une case voisine, jamais sur
    l'escalier) ; un objet **non paye redevient un objet a vendre** (`o.du` → `o.prix`),
    sans quoi le poser dans la boutique l'effaçait de l'ardoise — `djDoit` ne lit que le
    SAC — et l'on sortait sans payer ET sans l'objet ; et l'objet d'une **mission
    previent**, parce que quitter l'etage sans lui, c'est la mission perdue pour cette
    descente.
  - **ON PEUT EQUIPER LE PARTENAIRE JOUE PAR LA MACHINE** (`{t:'objet', i, pour}`,
    `djPourQui`, bouton POUR). Le sac est d'equipe, mais un objet tenu n'a de sens que
    sur quelqu'un : quand le second heros est joue par la machine, **personne** ne pouvait
    l'equiper et son Bandeau de Puissance restait en case jusqu'a la sortie. Le TOUR est
    celui qui ouvre le sac, l'effet est pour l'autre. Le bouton n'apparait **que** dans ce
    cas-la (a deux joueurs, chacun ouvre le sien), un numero qui ne designe personne de
    vivant retombe sur celui qui a ouvert, et **seuls les objets qui visent quelqu'un
    suivent** : une graine part de la case que regarde celui qui la croque, un orbe de la
    salle ou il se trouve — les rediriger n'aurait aucun sens, et on perdrait l'objet a
    essayer.
  - **Utiliser est un CHOIX** (`{t:'objet', i}`), pas un geste d'ecran : il passe par
    `djAgit` comme une attaque, donc il part par `/api/choix` et le jeu en ligne marche
    sans une ligne de reseau en plus. C'est la seule facon de faire, et elle est
    gratuite.
  - **Un objet tenu ne se consomme pas, il s'equipe**, et celui qu'on portait retourne
    dans la case qu'on vient de liberer — sinon changer d'objet en perd un.
  - **Les effets multiplient** (`djTenuAttaque`, `djTenuDefense` dans `djDegats` ;
    `djTenuRepos` a l'arrivee d'un etage) : additionner vaudrait beaucoup sur un petit
    coup et rien sur un gros, comme pour le type et la meteo. Le **Grelot de Soin** a
    change de sens le 1er octobre 2026 en meme temps que le repos : il raccourcissait la
    regeneration au tour, qui n'existe plus, et il **double** desormais la part de vie
    que l'escalier rend (20 % au lieu de 10). Un objet dont la mecanique disparait doit
    en recevoir une autre le jour meme — sinon il reste au tirage et ne fait RIEN, ce que
    la feuille d'objectifs interdit nommement.
  - **`e.sac` et `e.sol` voyagent a CHAQUE tour**, pas dans le bulletin complet : ils
    bougent. `e.sac` se pose dans `djPose` en `|| []` — il appartient a la DESCENTE, pas
    a l'etage — et l'ecran le resert depuis `DJ_SAUVE.sac`, garde par `djSolde` **a la
    seule condition d'avoir boucle**. Tomber le perd, ce qui est deja la regle de
    l'objectif 10.
  - **L'ORBE DE VISION NE TOUCHE PAS `e.vu`.** Le champ de vision n'est rempli que par
    le dessin et ne traverse jamais le reseau : il ne revelerait rien chez l'ami. C'est
    `e.revele`, un booleen qui voyage, et il se lit **dans la mini-carte** — la vue du
    donjon est deja entierement eclairee (`DJ_TOUT_VU`), la mini-carte est donc la seule
    chose qu'un etage garde encore cachee.
  - **La Graine de Vol NE GLISSE PAS** (`djTeleporte` : `at = 0`, `ax`/`ay` recales).
    `djOu` interpole entre la case de depart et celle d'arrivee — un saut de vingt cases
    se jouerait comme une traversee de la carte en 400 ms. Meme piege que le
    teleporteur de l'objectif 18.
  - **La fenetre du sac et la pastille de l'objet tenu sont dans `donjon-rendu.js`**
    (`djSacRend`, `djTenuRend`), et le bouton SAC est la **cinquieme case** posee par
    `djAttaquesRend` : l'ami a tout gratuitement. La fenetre recouvre la PLAQUE seule —
    elle est posee dans `#djBas`, pas dans `#dj` : on choisit un objet en regardant
    encore ou en est l'ennemi qui approche.
  - **DEUX OBJETS TENUS ONT ETE ECRITS SANS ETRE DISTRIBUES**, faute d'une mecanique a
    laquelle s'accrocher : les lunettes (« ne rate plus jamais ») attendaient qu'un
    rate existe, la piece porte-bonheur qu'il y ait de l'argent a ramasser. Les
    objectifs 12 et 3 les ont fait entrer le meme jour. La regle qui les tenait dehors
    vaut pour la suite, et le banc la verrouille : un objet qu'on equipe et qui ne fait
    RIEN est pire que pas d'objet du tout.
- **CHAQUE ATTAQUE PEUT RATER** (objectif 12). Il n'y avait pas de champ de precision
  du tout : tout touchait, toujours, des deux cotes. Le travail est d'abord dans le
  TUYAU — `bin/moves-pmd.js` lit la colonne « Total Acc. (M) » de la ROM (et pas une
  des deux valeurs brutes, dont l'une depasse cent : Acide est a 125), `lib/moveset.js`
  la fait voyager jusqu'a `a.moves`. **Plancher a 70 %** (`PR_PLANCHER`) : Danse-Fleurs
  est a 34 % chez eux, et un tour sur trois perdu dans un donjon sans soin ne se paie
  pas comme dans un combat classique ou l'on recommence. 79 % des attaques distribuees
  peuvent desormais rater.
  Le tirage est `djAtteint`, dans `djFrappe` — **par ou passent le joueur ET l'ennemi** :
  un rate reserve au joueur serait une difficulte deguisee. Il se fait **par CIBLE**
  (une attaque de salle qui toucherait tout ou rien sur un seul jet rendrait la
  precision binaire), un coup manque **consomme le tour et le PP**, et il se VOIT —
  « raté » monte au-dessus de la tete, le journal defilant trop vite.
  **Piege de nom paye sur-le-champ** : `djTouche` existait deja, c'est le clavier du
  joueur 2 (`donjon-ecran.js`). Meme portee globale, donc la seconde declaration gagne
  et le clavier serait mort en silence. Puis `djVise` — pris aussi, par le stylet. C'est
  `djAtteint`. Relancer `grep -hoE '^(function|var) dj[A-Za-z_$]*' public/jeu/donjon-*.js
  | sort | uniq -d` apres TOUTE addition.
- **L'ARGENT, LA BOUTIQUE, ET LE VOL QUI VA AVEC** (objectif 3). Des tas de Poke au sol
  (`e.sous`, ramasses au pas), **une** boutique par descente (`djBoutiqueEtage`, tire
  sur la graine — donc identique des deux cotes du reseau), un Kecleon au comptoir et
  cinq objets sur un tapis. On prend le vol **entier**, parce qu'un magasin ou l'on ne
  PEUT pas voler n'est pas un magasin, c'est un distributeur.
  - **Tout se joue au PAS.** Marcher sur un objet du tapis le ramasse — avec son
    ardoise (`o.du`) — et marcher dans le marchand paie. Aucun ecran de caisse : le
    donjon entier se joue en marchant, un menu serait la seule chose qui n'en soit pas.
    La REVENTE, elle, est dans la fenetre du sac, derriere un interrupteur qui
    n'apparait **qu'au comptoir** (`djAuComptoir`) — huit cases a deux boutons feraient
    seize cibles de doigt sur une plaque de deux cents pixels.
  - **`djVole` se verifie a la FIN du tour**, pas au pas : une trappe ou un Orbe de
    Rappel peuvent pousser un heros hors de la boutique, et c'est un vol quand meme.
    Kecleon passe alors a `equipe + 5` — et c'est **le MEME acteur qui change de camp**.
    En faire naitre un second laisserait le premier au comptoir, et l'on paierait
    tranquillement le vol qu'on est en train de commettre.
  - **`djNeutre(c)` remplace huit `!c.dormeur`.** Le marchand est un neutre comme le
    dormeur : on ne le frappe pas, un rayon lui passe par-dessus, il n'est la cible de
    personne. Ecrit huit fois, il en aurait manque un — et un marchand qu'on abat ne
    dit rien : il tombe, et la boutique n'existe plus.
  - **L'argent est dans l'ENTETE** (`djEnteteTexte`, donc les deux ecrans), pas sur la
    plaque : il appartient a l'equipe, et la plaque est coupee en deux moities qui
    portent chacune un Pokemon. L'ardoise s'affiche a cote, en toutes lettres — c'est le
    seul chiffre du jeu qui declenche un combat si on l'oublie.
  - Il se solde dans `djSolde` comme les niveaux, **garde en bouclant, perdu en
    tombant** ; ce qui reste du ne part pas avec (on ne rentre pas chez soi avec la
    marchandise volee). `e.argent`, `e.sous` et `e.boutique` voyagent **a chaque tour** :
    la boutique ne change qu'une fois, mais ce changement-la doit arriver au tour ou il
    se produit.
  - **PLUS AUCUN OBJET TENU N'ATTEND.** Les lunettes (objectif 12) et la piece
    porte-bonheur (objectif 3) etaient ecrites sans effet depuis la livraison du sac :
    les deux sont entrees. Un controle du banc verifie maintenant que **tout** le
    catalogue est distribue.

- **TROIS ACCROCHES, PAS DEUX** (29 septembre 2026). La regle disait « ce qui differe
  entre les deux ecrans tient dans `djTenuParIA` et `djPoseChoix`, rien d'autre ». Elles
  sont cinq depuis que la plaque, le bandeau et la jauge sont ecrits une seule fois, et
  chacune nomme une VRAIE difference — jamais l'ecran lui-meme :
  `djMotPlaque` (qui tient ce Pokemon : « stylet / clavier » ou « toi / en face »),
  `djMotEtat` (le mot du bandeau ; l'ami annonce en plus qu'un tour a saute),
  `djBattement` (quelle horloge bat : celle de la page ou celle du salon),
  et **`djScenePasse`** — taper l'ecran pendant une ceremonie la passe, la regle etant
  appliquee sur place a l'arcade et demandee a l'arbitre en ligne. Le geste commun, lui,
  est partage : `djTapScene` dit si le doigt a ete MANGE par une scene, et il l'est aussi
  par une QUESTION (« laquelle oublier ? ») — qui a ses boutons et ne se repond pas en
  tapant le decor.
  - Ce tap etait la derniere chose que le premier joueur savait faire et pas le second :
    il marchait a l'arcade (`pointerdown` sur `#djVue`) et ne faisait rien chez l'ami, qui
    regardait cinq secondes et demie de donjon arrete sans pouvoir y toucher.
  - Cote reseau, le geste est pris DANS le `pointerdown` et non dans `duoVise` : la pointe
    maintenue rejoue son intention toutes les 150 ms, et le passage serait demande sept
    fois par seconde au salon. Un tap, une demande.
  - **Passer n'est pas annuler** — et c'est la question qu'on se pose en le decouvrant :
    `djEvoPasse` recule `t0` jusqu'a `AVERT + MUE`, c'est-a-dire pile sur l'ECLAT, qui est
    l'instant ou `djEvoApplique` change l'espece. Le tap fait donc evoluer **tout de
    suite** au lieu d'attendre la mue. Rien n'annule une evolution : le seul `e.evo = null`
    des regles est APRES la bascule. Refuser une evolution (le B des jeux principaux)
    demanderait de RETENIR le refus dans la sauvegarde — sans quoi `djEvolue` reteste la
    condition a chaque niveau et regele le donjon cinq secondes et demie a chaque fois.

- **UNE SEULE PROGRESSION, POUR L'ARCADE ET POUR LE JEU EN LIGNE** (29 septembre 2026).
  L'arcade et le salon sont LE MEME JEU : la descente faite sur l'iPad et celle faite avec
  un ami avancent la meme equipe, le meme palier, le meme sac. Il y avait pourtant **deux
  sauvegardes qui ne se voyaient pas** — le `localStorage` du navigateur (`pd_dj_crawler`)
  d'un cote, un fichier du VPS (`duo-sauve.json`) de l'autre : on bouclait un donjon a
  deux, on rouvrait la cartouche, et l'equipe etait restee au niveau 5.
  - **LA VERITE EST LE FICHIER**, `~/.claude/phone_director/donjon-sauve.json`, et les deux
    y accedent : le salon directement (il tourne sur la machine), la page par
    **`GET/POST /api/dj/sauve`** (`server.js`, qui delegue la relecture mefiante a
    `lib/duo.js` — meme fichier, meme validation, une seule fonction : `sauvePropre`).
  - **LE `localStorage` RESTE, MAIS CHANGE DE ROLE : c'est un MIROIR.** Il sert a deux
    choses et a rien d'autre — la cartouche du rayon affiche « palier 3 · 7 Pokemon » sans
    attendre une requete (elle est dessinee dans une fonction qui n'est pas asynchrone), et
    si l'app ne repond pas on joue avec ce qu'on avait plutot qu'avec rien. Toutes les
    lectures synchrones (`djPoche`, `djPalierInfo`, `djHubSauve`) le lisent donc encore.
  - **CE QUI EVITE LES DEUX VERITES : ON RELIT AVANT CHAQUE DESCENTE.** La page appelle
    `djSauveCharge()` dans `djOuvre` (l'ecran de choix), dans `djLance` (l'instant du
    depart — l'ecran de choix peut etre reste ouvert une heure) et apres une fin
    (`djRejoue`). Le salon fait exactement la meme chose (`relis()` dans `bin/duo.js`), et
    il en a **plus** besoin que la page : il tourne des semaines sans redemarrer, donc sa
    copie en memoire date du dernier boot — sans relecture, la premiere victoire en ligne
    ECRASAIT tout ce qui avait ete joue sur l'iPad depuis. Les deux jeux n'auraient ete
    lies que dans un sens.
  - **LA REPRISE DE L'ANCIENNE PARTIE se fait une fois, et se decide sur `existe`.** La
    route ajoute ce drapeau au GET : si la machine n'a pas encore de fichier et que le
    miroir porte une partie commencee (`djSauveCommencee` : un palier > 1, un donjon fini,
    une recrue, une piece), c'est la progression de l'iPad d'avant le partage — on la
    POUSSE, et elle devient la progression commune. Sans ce detour, « lier les deux jeux »
    aurait voulu dire repartir de zero.
  - **Ecrire se fait aux deux endroits** (`djSauveEcrit` : le miroir, puis un POST qui ne
    se fait pas attendre — `djSolde` est appele au milieu d'un tour, on ne suspend pas un
    tour de jeu pour un aller-retour reseau).

- **LE HUB, ET LE CHAMP DE SAUVEGARDE QU'IL A FAIT APPARAITRE** (objectif 9). Entre deux
  descentes : l'argent, une boutique, un stockage, et DESCENDRE. Il **enveloppe** l'ecran
  de choix (`#djChoix`) au lieu de le remplacer — une rangee (`#djHub`) sous le palier, un
  comptoir (`#djVille`) qui se pose par-dessus le temps d'un achat : on voit son equipe
  pendant qu'on depense, parce que c'est elle qui decide de l'achat.
  - **`argent` ET `sac` ETAIENT ECRITS ET JAMAIS RELUS.** `djSolde` les pose dans
    `DJ_SAUVE` depuis les objectifs 2 et 3, mais ils ne figuraient ni dans
    `djSauveNeuve` ni dans `djSauveLit` : cette derniere repart de la sauvegarde neuve et
    ne recopie que ce qu'elle connait, donc une descente bouclee avec 900 Poke et huit
    objets rendait **un hub a zero au premier rechargement de la page**. Ca ne se voyait
    pas : dans la meme session `DJ_SAUVE` est en memoire et tout semble tenir. Regle
    generale — **un champ absent de `djSauveNeuve` est un champ qu'on oublie de relire**,
    et c'est `djSauveLit` qui decide de ce qui survit a un F5, pas `djSauveEcrit`.
  - **LE HUB EST UNE CINQUIEME ACCROCHE**, `djHubSauve()`, a cote des quatre de
    `djChoixRend` (`djPoche`, `djChoixGarde`, `djChoixQui`, `djPalierInfo`). Elle rend
    `null` dans `donjon-rendu.js` et n'est redefinie que par `donjon-ecran.js` : l'ecran
    de l'ami ne montre donc ni rangee ni comptoir **sans qu'une seule ligne y teste le nom
    de l'ecran**. Un `if (DUO)` aurait ete oublie a la deuxieme fonction.
  - **LES GESTES SONT DES REGLES**, dans `donjon-regles.js` (`djHubEtal`, `djHubAchete`,
    `djHubVend`, `djHubBouge`, `djHubPlace`), meme si le salon ne les appelle jamais — il
    n'y a pas de hub en ligne. La raison n'est pas le reseau mais le BANC : une regle
    ecrite dans `donjon-ecran.js` ne se verifie qu'a travers un faux DOM, celles-ci se
    verifient sur un objet nu. Elles recoivent la sauvegarde **en argument** plutot que de
    lire `DJ_SAUVE` : c'est le `typeof` de `djSolde`, en plus solide — on ne peut pas
    oublier un argument.
  - **L'ETAL EST TIRE SUR LE PALIER, pas sur l'heure.** Deux ouvertures du hub dans la
    meme soiree montrent le meme etal ; sinon on ferme et on rouvre jusqu'a tomber sur
    l'orbe qu'on voulait, et la boutique devient une machine a sous. Il change quand le
    palier change — c'est le seul moment ou l'on a merite de voir autre chose. **Les trois
    baies y sont toujours** (`DJ_HUB_FOND`) : le soin est la seule reponse aux degats
    qu'on prend, et une boutique qui n'en aurait pas ce jour-la se lirait comme un hub
    inutile, pas comme un tirage.
  - **L'ETAL NE SE VIDE PAS** : on prend deux baies sur la meme ligne. Tenir un stock dans
    la sauvegarde aurait ajoute une raison de rouvrir le hub sans rien ajouter au choix.
  - **UN REFUS SE LIT.** Chaque geste rend `{ok, dit}` et le comptoir affiche la phrase
    (`#djVilleD`) : « il manque 40 P » est une information, un bouton qui ne reagit pas
    est un bug. Meme raison pour le bouton d'achat trop cher, qui reste **tapable** —
    eteint, il ne dirait pas pourquoi.
  - **SAC PLEIN, L'ACHAT VA AU STOCKAGE** plutot que d'etre refuse : on vient de payer.
    C'est `djHubPlace`, le sac d'abord — c'est avec lui qu'on descend.
  - **LE STOCKAGE NE SE PERD PAS QUAND ON TOMBE**, et c'est toute sa raison d'etre :
    `djPerteEncaisse` ne connait que `sac` et `argent`, jamais `sv.stock`. L'objectif 10
    s'appuie dessus : c'est le stockage qui rend la defaite tenable, et c'est pour ca qu'il
    existe. (Le trou que le hub avait rendu visible — une descente perdue laissait
    `DJ_SAUVE.sac` tel que la derniere descente GAGNEE l'avait laisse — est bouche depuis.)
  - **UN COMPTOIR OUVERT PREND LE CLAVIER.** Sans la garde en tete du `keydown` de l'ecran
    de choix, **entree DESCENDAIT depuis la boutique** : la partie partait derriere une
    fenetre d'achat, avec l'argent qu'on etait en train de depenser. Et `echap` doit
    s'arreter au comptoir : `arcade.html` rend le clavier a l'app sur cette touche, donc
    la fenetre de l'arcade se repliait sur un achat interrompu (meme garde que
    `djMenuOuvert`, deux lignes plus haut).
  - Le **tableau des missions** (objectif 8) a sa place reservee : `djVilleComptoirs`
    ajoute l'onglet le jour ou `djMissionsRend` existera, et pas avant — un onglet vide
    est une promesse qu'on ne tient pas.

- **LA DEFAITE QUI COUTE** (objectif 10). Tomber prend **l'argent porte et le sac
  entier** ; le **stockage du hub** ne bouge pas, et c'est toute la manoeuvre a apprendre —
  la meme que dans le vrai jeu : on ne descend pas avec tout ce qu'on possede. Aucune
  lettre de detresse, aucun ami qui vient chercher nos affaires : c'est du multi
  asynchrone, et on n'en a pas.
  - **JUSQU'ICI UNE DEFAITE NE PERDAIT QUE CE QU'ON AVAIT RAMASSE.** `djSolde` sortait au
    premier `return` sur une descente perdue, donc `DJ_SAUVE.sac` et `DJ_SAUVE.argent`
    restaient tels que la derniere descente **gagnee** les avait laisses : on redescendait
    avec le meme sac, indefiniment, et le stockage ne servait a rien. Le trou etait
    silencieux parce qu'il ressemblait a la regle — « perdu n'ecrit rien » etait vrai a la
    lettre et faux dans l'intention.
  - **DEUX FONCTIONS, PARCE QU'ELLES NE PARLENT PAS A LA MEME CHOSE.** `djPerte(e)` dresse
    la facture sur la PARTIE (argent, sac, objets tenus) et ne touche a rien ;
    `djPerteEncaisse(sv)` l'encaisse sur la sauvegarde qu'on lui PASSE, comme les gestes du
    hub et pour la meme raison — ca se verifie sur un objet nu, sans faux DOM. Elle ne
    connait que `sac` et `argent` : `sv.stock` n'est pas dans son vocabulaire, ce qui est
    plus solide qu'une ligne de commentaire disant de ne pas y toucher.
  - **LA FACTURE SE DRESSE AVANT LES `typeof`**, et c'est la seule facon qu'elle arrive
    chez l'ami : les trois `return` du haut de `djSolde` sont justement ceux que prend le
    salon quand il n'a pas de sauvegarde branchee. Ecrite plus bas, la punition n'aurait existe
    qu'en solo — et personne ne l'aurait vu, l'ecran de fin de `duo.html` n'etant pas celui
    qu'on regarde en developpant.
  - **UNE DEFAITE ECRIT SUR LE DISQUE**, ce qui n'etait jamais arrive : `djSauveEcrit` est
    appelee dans la branche perdue. Sans elle, un `F5` ramenait le sac qu'on venait de
    perdre — le meme trou que `argent` et `sac` jamais relus (objectif 9), a l'envers.
    Consequence sur le banc : `test/duo.js` attendait qu'aucun fichier n'existe apres une
    defaite. Il en existe un desormais, et c'est la perte qu'il met a l'abri.
  - **LES LIGNES DE LA CARTE DE FIN VIVENT DANS `donjon-rendu.js`** (`djPerteLignes`), pas
    dans l'ecran : les DEUX ecrans de fin les affichent — `djFinRend` (arcade) et `duoFin`
    (l'ami). C'est la regle de la maison, deja payee trois fois sur la plaque du bas. Ce
    qui est partage, c'est le TEXTE (`{t, v, c}`) et non le balisage : une liste
    `<li><span><i>` d'un cote, des `<div>` de journal de l'autre.
  - **LA DERNIERE LIGNE DIT CE QUI RESTE** — « le stockage du hub est intact ». Le moment
    ou l'on paie est le seul ou la manoeuvre s'apprend ; une carte de fin qui n'annonce que
    des pertes n'enseigne pas a s'en proteger. Et les mains vides, elle le dit aussi
    (« Rien a perdre : ni argent, ni objet ») : une carte muette se lit comme un bug.
  - **CE QU'ON N'A PAS TOUCHE, ET LE POINT A TRANCHER.** La feuille dit « les niveaux
    gagnes restent (c'est deja le cas) » — au sens ou rien n'est **rembobine** : l'equipe
    ressort au niveau de la derniere descente BOUCLEE, et les niveaux pris pendant la
    descente perdue ne sont pas credites. C'est le comportement d'avant, garde tel quel
    parce que la parenthese demande de ne pas y toucher. Si Antoine voulait le vrai jeu —
    ou l'on garde ses niveaux en tombant —, ce serait un objectif a lui seul : il retire au
    palier la moitie de ce qui fait hesiter. **Meme remarque pour l'argent** : il n'y a pas
    de banque, tout l'argent est porte, donc tomber le perd en entier. Une banque au hub
    (le pendant du stockage pour l'argent) donnerait un sens plein a « l'argent PORTE » —
    elle n'est pas dans l'objectif 10.

- **QUATRE PIEGES DE PLUS, ET DEUX QU'ON N'A PAS ECRITS** (objectif 18). `DJ_PIEGES` en
  porte huit : pics, gaz soporifique, trappe et alarme, plus **explosion** (des degats
  sur la case et ses huit voisines, le declencheur compris — le seul qui touche le
  coequipier), **piege a PP** (une attaque au hasard tombe a zero : il ne coute pas un
  point de vie, on ne s'apercoit de rien jusqu'au combat suivant), **nuee de spores**
  (un statut au hasard, pose a coup SUR — `djStatutPose` porte les 15 % d'une attaque,
  on les court-circuite avec un `r` a zero) et **courant d'air** (souffle le heros de
  trois ou quatre cases, s'arrete au premier mur ou au premier Pokemon, et **ne glisse
  pas** : `djTeleporte`, sinon `djOu` interpole la traversee).
  Deux de la liste n'ont PAS ete ecrits, faute d'etre distinguables de ce qui existait :
  le « teleporteur » est la **trappe** (elle repose le heros ailleurs sur l'etage) et
  l'« invocation » est l'**alarme** (deux ennemis naissent autour de la case). La
  « boue » attend l'objectif 13 : elle retire un cran d'Attaque, et les crans de stats
  n'existent pas. Le banc force les huit types un par un — le tirage de `djPieges` n'en
  pose pas forcement un de chaque, et un piege ajoute pouvait n'etre jamais joue.

- **GERER SES ATTAQUES, ET LA QUESTION QUI ARRETE LE MONDE** (objectif 15). `djMovesDe`
  gardait les quatre DERNIERES attaques apprises et jetait le reste **sans un mot** : on
  montait de niveau, on perdait Tranch'Herbe, et on l'apprenait au combat suivant. Trois
  gestes, dont un seul est une question.
  - **REORDONNER et COUPER ne coutent rien** (`djMoveEchange`, `djMoveCoupe`, le drapeau
    `off` sur `a.moves[i]`). Couper sert a UNE chose et c'est pour elle que ca existe :
    le coequipier tenu par la machine cesse de lancer Seisme, qui arrose l'equipe autant
    que l'ennemi. `djMeilleure` et `djTirPossible` sautent ce qui est coupe, `djAgit`
    aussi — c'est le garde-fou du salon, qui recoit un numero de case sans savoir d'ou il
    vient.
  - **LA CINQUIEME ATTAQUE POSE UNE QUESTION, ET LE MONDE S'ARRETE** : `djGele` rend
    `true` sur `e.evo` **ou** `e.oubli`, donc la meme mecanique que la scene d'evolution
    et pour la meme raison — en live, une question qui laisse le donjon tourner se repond
    en se faisant mordre, donc ne se repond pas : on tape la premiere case pour revenir
    au jeu, ce qui est le contraire de choisir. (La feuille proposait l'inverse,
    « l'arbitre ne l'attend pas » ; Antoine a tranche pour le gel.)
  - **UN MONDE GELE DOIT TOUJOURS REPARTIR**, et c'est la condition qui autorise a
    l'arreter : passe `DJ_OUBLI_DELAI` (25 s), `djOubliAvance` applique le defaut d'avant
    l'objectif — la plus ANCIENNE apprise saute. Sans ce delai, le joueur concerne pose
    sa tablette et l'autre regarde un donjon immobile pour toujours.
  - **UNE RECRUE NE GELE RIEN** : `djOubliDemande` tranche sur-le-champ quand le heros est
    tenu par la machine (`djTenuParIA` s'il existe, `djAllieIA` sinon — le salon n'a pas
    d'ecran). Personne ne repondrait, ce seraient vingt-cinq secondes pour rien.
  - **LA NEUVE PREND LA CASE DE CELLE QU'ON JETTE** (`djOubliEchange`) : la ranger a la
    fin defait l'ordre qu'on vient de choisir, et la case qu'on visait au doigt n'est plus
    la meme au tour suivant. `djMonte` n'appelle donc PLUS `djMovesDe` — refaire la liste
    effacait l'ordre et les coupures — mais ajoute une attaque a la fois (`djMoveFiche`,
    extraite pour ca), et `djEvoApplique` garde les `off` avec les PP.
  - **UNE CEREMONIE N'AVANCE PAS DERRIERE UNE QUESTION** : monter d'un niveau peut faire
    les deux, et `djMonte` demande AVANT d'annoncer l'evolution. `djEvoAvance` repousse
    donc son `t0` tant que `e.oubli` est la, sinon la scene se joue derriere la fenetre du
    choix et l'on rate la seule minute spectaculaire du donjon en lisant quatre noms
    d'attaques.
  - **UNE SEULE FENETRE POUR LES DEUX USAGES** (`#djMov`, `djMovRend` — dans le RENDU
    comme le sac, donc l'ami a tout gratuitement). On l'ouvre par un **APPUI LONG** sur
    une case de la plaque : il n'y a pas de place pour un bouton de plus dans deux cents
    pixels, et ce qu'on range, ce sont ces cases-la. Le clic qui suit l'appui long est
    **avale** (`DJ_MOV_LONG`), sinon on lance l'attaque en croyant la deplacer. En mode
    question la **ligne entiere** est le bouton « oublier » (trois petites cibles sous un
    compte a rebours, c'est une erreur de manipulation garantie), le bouton du haut
    devient « renoncer », et la fenetre **se referme a la reponse** — on ne l'avait pas
    demandee.
  - **`djMovVeille`, appelee par `djDessine`**, ouvre la question toute seule et **chez le
    joueur concerne seulement** ; elle ne redessine qu'au changement de seconde du compte
    a rebours (reconstruire la fenetre a 60 Hz vole le doigt qui vise une case).
  - **Cote reseau** : `POST /api/attaques` — et non `/api/choix`, ca ne fait partir
    personne et ca marche monde gele —, `DUO.attaques` qui reverifie la PLACE, `e.oubli`
    dans le bulletin **en AGE** comme tout le reste, et `djMovEnvoie` defini par chaque
    ecran (troisieme accroche apres `djTenuParIA` et `djPoseChoix` ; le rendu l'appelle
    par `djMovDit`, sous `typeof`, parce que le salon charge ce fichier sans avoir
    d'ecran). Et le tick d'une seconde du salon fait desormais avancer le monde gele
    **dans les deux modes** : en tour par tour, une evolution restait figee POUR
    TOUJOURS — l'autre horloge s'arrete a `P.live`, celle-la sortait sur `vides.length`.

- **LE MENU DE PAUSE, ET LA PAUSE QUI N'EN EST PAS UNE** (objectif 38). Un bouton `☰`
  remplace les CINQ que le donjon portait en permanence dans le coin de la vue, et trois
  panneaux s'ouvrent derriere : **EQUIPE** (la fiche : types, PV, experience jusqu'au
  niveau suivant, cinq stats, objet tenu, statut, et le detail des quatre attaques avec
  leur PRECISION — qui n'existait nulle part, la plaque n'ayant la place que de ce qui
  sert a decider), **CARTE** et **REGLAGES**, cette derniere portant les cinq boutons
  d'avant plus la ligne rouge qui quitte. Tout est dessine dans `donjon-rendu.js`
  (`djMenuRend`, `djFicheRend`, `djCarteDessine`) : l'ami a la meme.
  - **LA PAUSE N'EST PAS `djGele`, ET C'EST LE PIEGE GRAVE.** Ce drapeau est lu par
    `djPas`, qui tourne **dans le salon** : en ligne, un joueur qui ouvre son menu
    arreterait le donjon de l'autre — exactement ce que le mode live a ete invente pour
    empecher. La pause est un etat d'ECRAN, et chaque ecran en tire les consequences chez
    lui (`djMenuChange`). En jouant seul, on ne peut pas s'en apercevoir ; le banc, si.
  - **`djMenuCouvre()` N'EST PAS `djMenuOuvert()`** : le temps s'arrete exactement quand
    on ne peut plus jouer. La fiche et les reglages couvrent la PLAQUE (`#djMenu`, dans
    `#djBas`, comme le sac) : clavier muet, stylet lache, battement du live suspendu. La
    carte, elle, prend la place de la VUE (`#djCarte`, dans `#djHaut`) et laisse la
    plaque libre — on peut encore frapper en lisant le plan, donc le temps continue de
    passer. Sur la plaque, « en grand » n'aurait rien voulu dire : au petit cran de
    l'arcade elle fait quatre-vingt-dix pixels de haut.
  - **LA CARTE NE DOIT RIEN ECRIRE DANS `e.vu`.** `djMiniRend` a ete coupee en deux et
    les deux tailles passent par `djCarteDessine` — un second dessin aurait refait, en
    plus grand, la faute de la plaque. Le champ de vision n'est rempli que par le dessin
    de la VUE et ne traverse jamais le reseau : une carte qui marquerait ce qu'elle
    montre revelerait l'etage entier au premier regard, et l'Orbe de Vision n'aurait plus
    rien a devoiler.
  - **LES REGLAGES SONT LE SEUL PANNEAU QUI DIFFERE DES DEUX COTES** — cinq lignes a
    l'arcade, trois chez l'ami. C'est la LISTE qui vient de l'ecran (`djReglages`), pas
    le dessin : meme patron que `djTenuParIA` et `djPoseChoix`. Et une ligne dit son
    ETAT (« RYTHME … tour par tour ») la ou un bouton a bascule laissait deviner si
    « ✦ BEAU » voulait dire que c'est beau ou qu'on va le rendre beau.
  - **UNE CLASSE COURTE TOMBE DANS LES REGLES DU VOISIN.** `arcade.html` porte sa propre
    feuille de style, et elle declare `.eq` et `.mv` **sans aucune portee** — l'equipe et
    les attaques du client Showdown. La fiche, qui s'en servait, heritait de
    `flex-direction:column` et d'un fond bleu nuit : ses lignes s'empilaient sur trois
    etages (mesure : 60 px pour 12 px de contenu, 88 px pour une ligne d'attaque) sans
    que rien ne le signale. Toutes ses classes sont prefixees `f` (`fet`, `fmv`,
    `fmvs`). Les classes bares de la page : `.eq .etat .kf .mv .rom`.
  - **`--mono` MANQUAIT DANS `arcade.html`**, et ce n'est pas une coquetterie : tout
    `donjon.css` ecrit ses tailles dans la forme courte `font: 800 11px/1 var(--mono)`,
    et une variable inconnue rend la declaration ENTIERE invalide — la police tombe, et
    **la taille avec elle**. La plaque du donjon s'affichait donc en 15 px sans
    empattement (le corps de la page) la ou elle est ecrite en 11 px a chasse fixe,
    depuis toujours. Mesure au navigateur avant/apres : 15 px -> 11 px. `duo.html`, lui,
    definissait les variables ; aucun banc ne lit de CSS, et le faux DOM encore moins.
    **Toute page qui charge `donjon.css` doit definir `--mono` et les couleurs.**

- **LES MISSIONS, ET LE SEUL ENDROIT OU L'ON POUVAIT LES TRICHER** (objectif 8 ;
  `DJ_MISSIONS`, `DJ_MISSION_FORMES`, `djMissionsEtal`, `djMissionPrend`, `djMissionLache`,
  `djMissionsPose`, `djMissionsSeme`, `djPerdu`, `djMissionTue`, `djMissionFinie`,
  `djMissionsFaites`, `djMissionsPaie`, plus `djMissionsRend` / `djMissionsLignes` dans le
  RENDU). Un tableau de trois offres au hub, renouvele a chaque retour de descente, trois
  formes — **abattre** N Pokemon d'une espece, **rapporter** un objet nomme, **retrouver**
  un Pokemon perdu et ressortir avec lui —, trois places au carnet. Pas de Wonder Mail :
  on ne les echange avec personne.
  - **LE PIEGE PRINCIPAL EST DANS « RAPPORTER », et il est SILENCIEUX** : si la condition
    se lit sur le TYPE de l'objet (« le sac contient-il une Baie Sitrus ? »), il suffit
    d'en acheter une au hub **avant** de descendre pour toucher la prime sans avoir
    fouille un etage — la mission devient un distributeur, exactement comme une boutique
    ou l'on ne pourrait pas voler ne serait pas une boutique. La condition se lit donc sur
    une **MARQUE** posee par `djMissionsSeme` (`o.m = <id de la mission>`), et le garde-fou
    tient a une ligne qui existait deja : `djObjetCopie` ne recopie que `t` et `ty`, donc
    un achat **ne peut pas** porter cette marque. C'est la meme mecanique que l'ardoise de
    Kecleon (`o.du`), et le banc verifie le refus explicitement.
  - **IL A FALLU UN SECOND COMPTEUR DE DESCENTES** (`sv.descentes`), et ce n'est pas un
    doublon de `finis` : celui-la ne monte **que** sur une descente gagnee. Le tableau
    etant tire sur `palier` + `descentes` — comme l'etal de la boutique est tire sur le
    palier, et pour la meme raison : on ne doit pas pouvoir fermer et rouvrir le hub
    jusqu'a tomber sur la mission qu'on voulait —, tomber trois fois de suite rendait
    **trois fois le meme tableau**, et « renouvelees a chaque retour » devenait faux
    precisement au moment ou l'on avait besoin d'autre chose. Consequence sur le banc :
    une descente PERDUE ecrit desormais une ligne de plus, et le controle « tomber en
    chemin, c'est la perdre » ne peut plus comparer la sauvegarde entiere — il compare les
    **acquis**, comme celui de l'objectif 10.
  - **CE QU'ON A PRIS SURVIT A UNE DESCENTE RATEE, L'AVANCEMENT NON.** Le carnet vit dans
    `sv.missions` (donc dans le `localStorage`, relu par `djMissionRelue` avec la mefiance
    du sac) ; l'avancement vit sur la PARTIE (`e.missions`, pose par `djMissionsPose`) et
    tombe avec le sac. La mission se reprend au tour suivant, elle ne se re-accepte pas.
  - **UN SEUL SAUVETAGE PAR DONJON — et la MOITIE du tableau leur est reservee**
    (`DJ_MISSION_SAUVE`, 2 octobre 2026). Le plafond n'est pas arbitraire : l'equipe
    plafonne a trois (`djPlaceLibre`), donc il n'y a qu'**une** place de suiveur. Mais
    elle n'est unique que **pendant une descente** : depuis qu'une mission appartient a un
    donjon, deux perdus dans deux donjons differents ne se croisent jamais, puisque seules
    les missions du donjon ou l'on descend descendent. Le plafond porte donc sur le
    DONJON, pas sur le carnet — `djMissionPrend` refuse le second sauvetage **du meme
    donjon** et accepte celui d'un autre, et `djMissionsPose` garde un filet (un seul
    descend, quoi qu'un vieux carnet raconte).
    C'est ce qui a permis d'en faire la **moitie du tableau** : « retrouver » est la seule
    forme qui RAMENE quelqu'un — le perdu suit, ressort avec l'equipe et devient jouable
    une fois sur deux —, donc la seule qui fasse grandir le rayon, et a une offre sur
    trois tiree au hasard on ouvrait le tableau trois fois de suite sans en voir une. Le
    tableau est passe de **trois a six offres** du meme coup : mesure sur le vrai monde,
    **47 %** des offres sont des sauvetages et il y en a au moins deux par tableau des le
    palier 3. Au palier 1 il n'y en a qu'un, et c'est juste : un seul donjon est ouvert,
    donc une seule place de suiveur a promettre.
  - **LE POKEMON PERDU REUTILISE TOUTE LA MACHINERIE DU DORMEUR** (`dormeur: true`, donc
    `djNeutre`, donc personne ne le vise, un rayon lui passe par-dessus, `djPas` ne le joue
    pas, et `djAgit` le fait SUIVRE au lieu de le frapper) — mais **trois differences
    comptent**, et chacune aurait ete un bug muet : il ne DORT pas (`dort: 0`, d'ou un
    « ? » qui bat au-dessus de la tete a la place des « z » — sans un signe a lui, il se
    lirait comme le dormeur de la descente, dont on n'a qu'UN) ; il ne consomme pas
    `e.dormeurPris`, donc le dormeur reste a trouver ; et ce qu'il devient en ressortant
    est ecrit **sur lui** (`a.garde`, pose par `djPerdu`) parce que la boucle de `djSolde`
    parcourt l'equipe et **n'a pas la mission sous la main**. Sans ce drapeau, tout Pokemon
    escorte jusqu'a la sortie devenait jouable : « il nous a suivis » et « il rejoint
    l'equipe » ne sont pas la meme chose, et une « retrouver » sur deux seulement est
    recrutable — c'est la seule autre porte d'entree apres le dormeur.
  - **L'ETAGE EST GARDE EN RANG, PAS EN NUMERO** (`m.rang`, lu par `djMissionEtageDe`).
    Une mission ratee reste au carnet, une descente bouclee fait avancer le palier, et la
    profondeur avec lui : un numero d'etage fige designerait un etage qu'on ne traverse
    plus. Il est **annonce** avant de descendre, comme un Wonder Mail annonce « B7F » —
    sans lui, « rapporter une Baie Sitrus » se lit comme une fouille au hasard de tout le
    donjon. Et jamais l'etage du gardien, meme borne que le dormeur : on y entre pour se
    battre, pas pour fouiller.
  - **L'ECHARPE EST LE SEUL OBJET DONT LE NOM DEPEND D'UN SOUS-TYPE**, et ca se voit
    immediatement dans une mission de rapport : le tableau demandait « une Écharpe » et
    l'etage posait « une Écharpe Feu ». `djMissionsEtal` fabrique donc l'objet ENTIER
    (`djObjetNeuf` sur le tirage du tableau, donc deterministe) et garde son type
    (`m.oty`) ; `djMissionsSeme` repose exactement le meme.
  - **UNE MISSION APPARTIENT A UN DONJON, ET SON NOM EST DANS L'ENONCE** (`m.palier`,
    pose par `djMissionsEtal`, dit par `djMissionTitre`). Depuis le bourg on choisit ou
    l'on descend (`djDonjonsOuverts`) : une mission qui ne dit pas DANS QUEL donjon elle
    se remplit ne se lit plus — on la prend, on part ailleurs, et rien n'arrive. Quatre
    consequences, toutes dans les regles et aucune dans l'ecran :
    - **le tirage ne sort jamais des donjons OUVERTS** (1..`sv.palier`) : une mission dans
      un donjon qu'on ne peut pas atteindre est une ligne qu'on relit trois fois avant de
      comprendre qu'elle ne se prendra jamais ;
    - **la premiere offre est celle du donjon du jour.** Au palier 12, un tirage uniforme
      donnerait une chance sur douze d'avoir quelque chose a faire la ou l'on va
      justement descendre : on repartirait du bourg le carnet vide. Les deux autres
      invitent a redescendre ailleurs, ce qui est tout l'interet d'avoir rouvert les
      anciens donjons ;
    - **tout se lit sur CE donjon** : l'espece vient du pot de SON biome, le rang de SA
      longueur, la paie de SON palier, et `djMissionLigne` compte l'etage dans SON donjon
      et non dans celui qu'on regarde ;
    - **seules descendent les missions du donjon ou l'on descend** (`djMissionsPose`
      filtre sur `m.palier`). Les poser toutes semerait l'objet d'une mission de la Forêt
      dans le Mont Braise et compterait les tetes d'un contrat qu'on n'est pas venu
      remplir ; les autres ne bougent pas du carnet.

    Ca a fait disparaitre une lecon : `djMissionLigne` ecrivait **« hors de ce donjon »**
    quand l'espece nommee n'habitait plus le biome du palier courant — une « abattre
    Chenipan » prise en foret n'ayant personne a abattre dans la congere. L'avis est parti
    avec sa cause. Le bouton **LÂCHER**, lui, reste : sans lui une mission qu'on n'arrive
    pas a remplir occupe une des trois places pour toujours, et le tableau se renouvelant
    on ne pourrait meme plus la relire pour comprendre pourquoi.
  - **UNE MISSION SANS DONJON EST JETEE A LA RELECTURE** (`djMissionRelue`), au meme titre
    qu'une forme inconnue ou un objet retire du catalogue. Ce sont les missions d'avant le
    bourg : les garder voudrait dire les rattacher au hasard a un donjon qu'on n'a pas
    choisi. Le tableau se renouvelle a chaque retour de descente, le carnet se refait en
    une sortie.
  - **LE PANNEAU MONTRE DEUX LISTES**, le CARNET puis le TABLEAU, comme le stockage montre
    le sac ET le stockage : les identifiants changent a chaque retour de descente, donc un
    tableau seul obligerait a se souvenir de ce qu'on a accepte. Une offre deja prise garde
    son bouton, **eteint** (« PRISE ») : retirer la ligne la ferait disparaitre sous le
    doigt au moment ou l'on tape. Et l'avancement est une **pastille** a droite
    (`.rang i.p`, verte quand c'est rempli) — mais **seulement au carnet** : un « 0/3 » a
    cote de PRENDRE se lit comme un avancement qui n'a pas commence, alors que l'intitule
    dit deja « Abattre 3 ».
  - **L'ONGLET N'EXISTE QUE PARCE QUE LA FONCTION EXISTE.** `djVilleComptoirs` cherche
    `djMissionsRend` par `typeof` depuis l'objectif 9 : il n'y avait rien a brancher, la
    place etait reservee. Et le panneau vit dans `donjon-rendu.js` comme la boutique — donc
    l'ami l'a, et le comptoir reste ferme chez lui par la seule cinquieme accroche
    (`djHubSauve()` rend `null`), sans une ligne qui teste le nom de l'ecran.
  - **LA CONDITION DE REUSSITE EST UNE REGLE, ET ELLE TOURNE DEJA DANS LE SALON.** Il n'y
    a pas de hub en ligne, donc pas de mission a accepter — mais `djMissionFinie` et
    `djMissionTue` vivent dans `donjon-regles.js`, `e.missions` voyage **a chaque tour**
    (l'avancement BOUGE : une tete comptee, un objet ramasse, un perdu qui se met a suivre)
    et `a.perdu` voyage avec son porteur. Ca ne coute rien aujourd'hui et ca coutera une
    demi-journee le jour ou les missions passeront en ligne — c'est exactement le defaut
    deja paye sur les crans, le statut et le talent.
  - **UN PIEGE DE BANC, ET IL FAUSSE UN CONTROLE SANS LE FAIRE ROUGIR** : `djMissionPrend`
    a trois refus, et « trois missions a la fois, pas plus » masque « une seule a
    retrouver » si le carnet est deja plein quand on teste le second. Le controle passait
    au vert en lisant le mauvais message. Regle : quand une fonction a plusieurs refus, les
    verifier **dans l'ordre ou ils se declenchent**, chacun sur un etat ou les autres ne
    peuvent pas parler.

- **L'ATTAQUE NORMALE — CE QU'ON FAIT QUAND LES QUATRE CASES SONT VIDES** (30 septembre
  2026). Vingt PP par attaque et neuf etages a descendre : la plaque finit grise, et il
  ne restait alors **aucun geste** qui enleve un point de vie. C'est le trou que Donjon
  Mystere bouche avec l'attaque du bouton A, celle qui ne coute rien et qu'on garde
  jusqu'au bout. Elle est dans `DJ_COUP` / `djCoupDeBase` (`donjon-regles.js`), et elle
  ne se lance **pas par un bouton** : on marche dans l'ennemi, comme dans le jeu
  d'origine — c'est deja le geste, et ca n'ajoute pas une cinquieme case a une plaque qui
  se dispute deja ses deux cents pixels. Elle part **qu'il reste des PP ou non**.
  - **LE PAS DANS L'ENNEMI ETAIT UN BOUTON « FRAPPER SANS PAYER »**, et personne ne
    l'avait vu : `djAgit` y lancait `a.moves[0]` — a pleine puissance, sans decompter le
    PP, **PP a zero comprise et attaque coupee comprise**, et selon l'espece c'etait
    Charme (qui ne fait aucun degat) ou un rayon de dix cases tire au contact. Un joueur
    qui l'aurait trouve n'aurait plus jamais touche a la plaque.
  - **ET L'ELAN NE PARTAIT PAS.** `frappeT` n'etait pose que dans la branche `attaque` :
    le coup enlevait des points de vie **sans que le sprite bouge**, et `djPas` ne
    comptait pas ce coup-la dans son echelonnement (`rangCoup` teste `a.frappeT !==
    avant`) — donc deux coups du meme tour se superposaient des qu'un des deux etait un
    pas dans l'ennemi. Les deux defauts vivaient dans la meme ligne depuis le debut.
  - **UNE PETITE PUISSANCE NE DONNE PAS UNE PETITE ATTAQUE.** Dans la formule de Donjon
    Mystere la puissance s'**AJOUTE** (`(A + P) x 0,6`) au lieu de multiplier : entre 1
    et les 6 de Charge il n'y a que **trois points** d'ecart, le gros du degat venant du
    terme de niveau. Mesure a puissance 1 : 12 degats contre 15, soit les quatre
    cinquiemes d'une vraie attaque, gratuitement et sans fin. C'est une **FRACTION** qu'il
    faut (`DJ_COUP_PART = 0,35`, drapeau `mv.deBase` lu par `djDegats`, dans la meme
    chaine que le type et la meteo) : dix coups de base au premier palier, vingt-deux au
    dernier, la ou Charge en demande trois puis sept — **un tiers d'elle, partout**.
  - **ELLE NE RATE JAMAIS** (`pr: 100`) : un dernier recours qui echoue une fois sur
    vingt rend des tours ou il n'existe litteralement aucun geste utile. Et elle est de
    **type Normal**, pas sans type — sans type, `djCouleurType` rend `#141c28`, soit un
    eclat noir sur un fond noir, et elle echapperait a la table des types.
  - **L'ENNEMI Y A DROIT AUSSI**, et c'est la meme statue par l'autre bout : `djIA` a
    court de PP au contact renvoyait `attend`, parce que le pas sur la proie echouait.
    Ce pas-la ne rate plus, il **est** le coup. Le banc qui disait « sans attaque, il
    attend au lieu de pousser un mur vivant » decrivait exactement ce qu'on venait de
    corriger : il verifie maintenant qu'il marche dedans, et dans la bonne direction.
  - **ET IL FAUT QUE LE JOUEUR L'APPRENNE AU BON MOMENT.** La plaque grise ses boutons
    sur `reste <= 0` : quatre cases mortes, et rien qui dise qu'un geste reste.
    `djPlusDePP` pose une ligne de journal **a l'instant exact** ou la derniere case se
    vide — et une seule fois, la branche `attaque` ne repassant plus ensuite.

- **LES BULLES DE TEXTE — DE QUOI RACONTER QUELQUE CHOSE** (1er octobre 2026). Le donjon
  savait DIRE des choses — le journal, trois lignes grises en pied de vue — mais il ne
  savait pas faire PARLER quelqu'un. Le cadre retenu est celui d'**Explorers of Sky**
  (double liseré crème, portrait à cheval sur le coin, languette de nom, ▼ ambre), et il
  prend **toute la largeur** de la vue. Tout tient dans `e.bulle` (`donjon-regles.js`),
  `djBulleRend` (`donjon-rendu.js`) et `#djBulle` (`donjon.css`).
  - **L'HISTOIRE EST UN ETAT DE LA PARTIE, PAS UN AFFICHAGE.** C'est la seule decision
    qui compte, et tout le reste en decoule : `e` voyage deja dans le bulletin a chaque
    tour, donc l'ami voit la meme page que nous **sans un canal de plus**. Ecrite dans la
    page, il aurait fallu un second tuyau et deux verites a tenir d'accord.
  - **PAS DE FONCTION DE RAPPEL.** Une fonction ne traverse pas le JSON du bulletin : un
    `onRepond` marcherait en local et serait perdu en ligne — soit le genre de difference
    qu'on ne decouvre qu'a deux, un soir, sans savoir pourquoi. `djBullePose` prend un
    `id`, la reponse se depose dans **`e.bulleRep`** (`{ id, i, texte }`), le scenario l'y
    lira.
  - **LE MONDE S'ARRETE** (`djGele`), comme pour la ceremonie et pour « laquelle
    oublier ? ». En live un tour tombe toutes les 500 ms : sans le gel, une repartie de
    deux pages se lirait sous quatre attaques. **Et `gele()` de `lib/duo.js` est une
    SECONDE liste a tenir a jour** — elle duplique `djGele` cote salon ; l'oublier
    laisserait le monde tourner sous le texte pour l'ami seul.
  - **PASSER UNE PAGE N'APPARTIENT A PERSONNE, REPONDRE APPARTIENT A QUELQU'UN.** Le
    premier qui tape tourne la page pour les deux — exactement ce qu'on a decide pour la
    ceremonie d'evolution, et pour la meme raison : c'est un seul monde qui repart. Une
    question, elle, porte le numero de son joueur et `djBulleRepond` le reverifie : deux
    doigts qui repondent le contraire sur le meme tour ne sont pas un choix.
  - **LA QUESTION NE S'OUVRE QU'A LA DERNIERE PAGE**, et seulement une fois le texte
    ECRIT. Ouverte avant, on repond a une phrase qu'on n'a pas fini de lire. Et sur une
    question, **pas de ▼** : il promettrait qu'un doigt sur le decor suffit, alors que
    `djBullePasse` refuse (c'est la meme regle que pour « laquelle oublier ? » — elle a
    ses boutons).
  - **LA MACHINE A ECRIRE EST LOCALE, ET CE N'EST PAS UN DETAIL.** On aurait compte les
    lettres depuis `b.t0`, qui voyage — mais `t0` est pose par l'horloge du SALON et lu
    par celle de l'iPad : deux secondes d'ecart, et la page arrive **deja ecrite en
    entier, ou jamais**. `DJ_BULLE_VU` date donc l'instant ou CET ecran a vu la page.
    Corollaire assume : le premier tap **acheve** la page (geste du jeu d'origine), et
    cet achevement-la ne regarde que celui qui tape — sinon un doigt impatient ferait
    sauter la page que l'autre n'a pas lue.
  - **EN DOM, PAS DANS LE CANVAS** — contrairement a la ceremonie. La premiere raison
    suffit : le RETOUR A LA LIGNE. Une phrase de cent caracteres dans un cadre dont la
    largeur depend de l'ecran se decoupe toute seule en CSS et se decoupe a la main en
    canvas, mot par mot, a chaque image.
  - **UNE BOITE DESSINEE DANS `donjon-rendu.js` NE DOIT RIEN DEVOIR A LA PAGE QUI
    L'ACCUEILLE.** `arcade.html` remet les boutons a plat (`button{background:none}`),
    **`duo.html` non** : la fenetre de choix serait arrivee chez l'ami avec le chrome gris
    du navigateur — fond clair, bord en relief, texte creme dessus, illisible. Le banc ne
    lit pas le CSS ; c'est une capture au navigateur d'essai qui l'a montre.
  - **DEUX CLASSES ET NON UNE** : `nu` = personne ne parle (narration), `sansport` = on
    sait qui parle, on n'a pas son visage. Confondues, toute espece dont SpriteCollab n'a
    pas le portrait perdait AUSSI sa languette — quelqu'un parlait, et plus rien ne disait
    qui.
  - **UN MONDE GELE DOIT TOUJOURS REPARTIR** (`DJ_BULLE_DELAI`, 60 s) : lecon deja payee
    sur « laquelle oublier ? ». `djBulleAvance` tourne dans la boucle locale **et** dans
    `evolue()` du salon — le salon ne dessine rien, donc si personne ne fait tourner cette
    horloge-la, deux ecrans fermes laissent le donjon arrete pour l'eternite.
  - **LE PREMIER DIALOGUE DU JEU EST LE DORMEUR QU'ON REVEILLE.** Il n'invente rien : la
    boite porte le texte qui partait deja dans le journal, avec le portrait de celui dont
    il parle. Le scenario posera les siens par le meme appel.
  - **PIEGE DE BANC, paye sur-le-champ** : le `ok` de `test/arcade.js` prend un **VERDICT**
    en troisieme argument, pas une valeur attendue — celui de `test/duo.js` compare. Dix
    controles ecrits a la mode du second passaient au vert quoi qu'il arrive dans le
    premier (`ok('…', etat.tour, tourAvant)` : un nombre non nul est vrai). Les seuls qui
    ont rougi sont ceux dont la valeur attendue etait `false`.

- **LE BOURG — UNE PLACE OU L'ON MARCHE, ET NON UN MENU** (objectif 44 ; 1er octobre
  2026). Le hub existait depuis l'objectif 9 : une rangee de boutons sous l'ecran de
  choix, une fenetre par comptoir. Il disait tout ce qu'il fallait et ne donnait jamais
  l'impression d'un LIEU. Or le bourg de Donjon Mystere n'est pas une page de reglages,
  c'est une place qu'on traverse. Tout tient dans `djVillePose` (`donjon-regles.js`),
  `djVilleSuit` / `djDepartRend` (`donjon-rendu.js`) et le biome `bourg`.
  - **LA DECISION QUI PORTE TOUT : LA VILLE EST UN ETAGE COMME UN AUTRE.** Meme
    `e.carte`, meme rendu, meme camera, meme pas, meme ecran scinde, meme mini-carte, et
    donc **meme bulletin**. Il n'y a pas une ligne de reseau a ecrire pour que l'ami s'y
    promene : `e` voyage deja a chaque tour. Une ville dessinee a part aurait demande un
    second moteur, une seconde camera et un second canal, pour un resultat moins bon.
  - **ET LES BOUTIQUES SONT DES PNJ DANS LESQUELS ON MARCHE.** C'est la grammaire du jeu,
    ecrite quatre fois maintenant : on reveille le dormeur en poussant le museau contre
    lui, on paie Kecleon en marchant dedans, on frappe en marchant dans un ennemi, on
    aborde un comptoir de meme. Un bouton flottant au-dessus d'une tete aurait ete une
    cinquieme facon de faire. `djNeutre` les compte — sans cette ligne, aller acheter une
    baie mettait un coup de museau au marchand (`la.k !== a.k`).
  - **QUATRE COMPTOIRS, PRIS CHEZ EUX** : Kecleon la boutique, Kangaskhan le stockage,
    Pelipper le courrier (donc les missions — c'est la Poste Pelipper), Wigglytuff la
    guilde (donc le DEPART : c'est lui qui envoie en exploration). Le plan est ECRIT A LA
    MAIN (`DJ_BOURG_PLAN`, 25 x 15) et ce n'est pas un renoncement : un bourg genere au
    hasard serait un etage de plus. On veut savoir ou est Kecleon sans regarder — c'est
    tout ce qui distingue un lieu d'un decor.
  - **UN DECOR QUI N'EST PAS UN DONJON.** Le bourg a sa palette (`DJ_BIOMES.bourg`) et
    elle a demande un champ neuf : **`murStyle`**. Le style gouvernait le sol ET le mur ;
    avec celui de la prairie, les quatre boutiques rendaient en **masses de feuillage** et
    le village ressemblait a un bosquet — on ne voyait pas qu'on entrait quelque part. De
    l'herbe sous les pieds (`style: 'foret'`), de la pierre autour (`murStyle`), et il y
    fait GRAND JOUR : `nuit: 1`, pas de torche, vignette a 0,12. Une place eclairee a la
    torche redevient un donjon.
  - **ET ON LA REGARDE DE PLUS LOIN** (`DJ_VUE_VILLE = 19`). Onze cases de large est la
    fenetre qu'on veut quand un Carabaffe peut sortir d'un couloir ; sur une place de
    vingt-cinq, on n'en voyait pas la moitie et le hub redevenait un labyrinthe. Le
    DONJON n'a pas bouge d'un pixel — `djTuileTaille` a une branche a part, parce que ses
    chiffres (fenetre de 11, plancher de 16 px, demi-largeur) ont ete regles une fois sur
    de vrais ecrans.
  - **ON NE GELE PAS LE MONDE AU COMPTOIR**, contrairement a un dialogue d'histoire : a
    deux, l'autre continue de se promener pendant qu'on fait ses courses. La fenetre
    n'appartient qu'a celui qui a marche dedans — c'est la SIXIEME accroche,
    `djVilleAMoi` : vraie partout a l'arcade (les deux joueurs sont devant le meme ecran),
    restreinte a sa place en ligne.
  - **ON PEUT REDESCENDRE DANS UN DONJON DEJA BOUCLE** : la guilde liste un donjon par
    palier atteint, le plus recent en tete, chacun avec un NOM (`djDonjonNom` — « Forêt de
    Jade », pas « donjon 1 » ; « Forêt de Jade II » au second tour de roue, sinon deux
    lignes identiques ne se distinguent pas). **Et `djSolde` a du apprendre a ne pas
    creder le palier** quand la descente n'etait pas celle de la frontiere : sans ce test,
    finir la Forêt de Jade au palier 7 poussait la sauvegarde au palier 8 — on
    debloquerait la suite en rejouant le plus facile.
  - **ON RENTRE SOIGNE** : PV pleins, PP refaits, statuts et crans a plat. Revenir d'une
    descente a trois points de vie et devoir y retourner ainsi serait une punition de plus
    apres celle qu'on vient de prendre.
  - **LE HUB EXISTE DESORMAIS EN LIGNE** (objectif 44), et il n'a demande que trois
    accroches dans `duo-client.js` : `djHubSauve` (le resume du salon porte maintenant
    l'argent, le sac, le stockage et le carnet — un champ de moins, et l'onglet s'ouvre
    vide), `djVilleGeste` (chaque bouton ECRIT : en local un `localStorage`, en ligne la
    sauvegarde du VPS que deux ecrans partagent) et `djVilleAMoi`. **Les regles n'ont pas
    bouge** : `djHubAchete`, `djHubVend`, `djHubBouge` et `djMissionPrend` prennent la
    SAUVEGARDE en parametre et ne lisent aucun global — c'est tout ce qu'il fallait pour
    que `lib/duo.js` les appelle sur `P.sauve`.
  - **EN LIGNE, ON N'APPLIQUE RIEN LOCALEMENT** (`djHubAgit`). Appliquer sur la copie du
    resume la ferait diverger de la sauvegarde du salon jusqu'au bulletin suivant : on
    verrait son argent descendre puis remonter.
  - **LE DEPART EST AU JOUEUR 1**, les comptoirs sont a tout le monde. C'est une equipe et
    une bourse ; mais emmener l'equipe de l'autre sous terre d'un clic serait un cadeau
    douteux. `/api/hub {quoi:'part'}` rend **403** a la place 2.
  - **DEUX TEMPS DEPUIS LE BOURG** : `/api/partie` ouvre la PLACE, `/api/hub {quoi:'part'}`
    emmene sous terre. Un banc qui ne ferait que le premier mesurerait la ville en croyant
    mesurer le donjon — c'est exactement ce qui a rougi dans `test/duo.js`.

- **LE BOURG, DEUXIEME DESSIN : UNE GRAND-RUE** (1er octobre 2026). Le premier plan
  posait quatre blocs identiques aux quatre coins d'une pelouse. On y marchait, et ca ne
  ressemblait a rien — c'etait un plan de masse, pas un village. **Trois plans ont ete
  dessines et PHOTOGRAPHIES cote a cote** (la croisee, la place en anneau, la grand-rue),
  et la comparaison dit une chose qu'on ne voit pas sur le papier : **une rue qu'on
  REMONTE raconte quelque chose, un carrefour non**. Les trois boutiques s'alignent donc
  du meme cote, on passe devant l'une pour aller a l'autre, et la guilde est AU BOUT.
  C'est la forme du bourg Tresor.
  - **LA RUE EST UNE MATIERE, PAS UNE TEINTE** (`e.chemin`, `djTerre`). De la terre
    battue : sol lisse la ou l'herbe est faite de nappes qui se chevauchent, ornieres
    dans le sens de la marche, cailloux fixes. Et ses **bords sont ronges par l'herbe**,
    du cote ou il y en a vraiment — une rue aux aretes droites se lit comme un carrelage,
    ce sont les touffes qui debordent dessus qui en font un chemin que des pieds ont
    creuse. Elle ne change RIEN au jeu : on y marche comme sur l'herbe.
  - **CHAQUE MAISON PORTE SON ENSEIGNE** (`e.enseignes`, `djEnseignesRend`). Quatre
    facades de pierre identiques ne disent pas chez qui l'on entre : il fallait marcher
    dans quelqu'un pour l'apprendre, ce qui est le contraire d'une rue qu'on lit. Le
    panneau est pose sur la case de facade qui touche la porte, il porte la couleur du
    service et son mot (BAZAR, DEPOT, POSTE, GUILDE). **Sous 26 px de case on ne garde
    que la couleur** : sur le plus petit cran d'arcade une case fait 12 px, « GUILDE » y
    tiendrait sur trois pixels de haut — une pastille qui ne se lit pas vaut mieux qu'un
    mot illisible qui salit la facade.
  - **LE TENANCIER TOURNE LE DOS A SA MAISON** : `djVillePose` regarde si le mur est
    au-dessus ou en dessous de lui et pose `a.dir` en consequence — sinon la moitie des
    marchands regardaient leur propre facade.
  - **DES TAILLES DIFFERENTES.** La guilde fait huit cases sur trois contre cinq sur deux
    aux boutiques, et elle est seule de son cote de la rue : c'est le batiment ou l'on
    part a l'aventure, il doit se voir du bout du village. Quatre rectangles identiques
    se lisent comme un plan de masse — c'etait exactement le defaut du premier plan.
  - **PIEGE DE CAPTURE, paye deux fois.** Photographier le bourg au navigateur d'essai
    demande trois precautions qui ne se devinent pas : `fetch` sur `file://` est bloque
    meme avec `--allow-file-access-from-files` (on charge le monde par une balise
    `<script>` qui pose un `var`), les sprites doivent etre **tires d'avance** dans le
    cache (`/api/pmd/f/sprite/...`) sinon tout le monde s'affiche en pastille de repli, et
    **`DJ_EFFETS` doit etre coupe** : les passes plein ecran (bloom, flou) font tenir une
    image en quelques centaines de millisecondes, et le budget de temps virtuel expire
    avant la capture — le navigateur rendait la main sans jamais ecrire le PNG.

- **CHACUN SA TENTE, ET SA TETE DESSUS** (1er octobre 2026). Les quatre batiments etaient
  quatre rectangles de pierre identiques avec une pancarte dessus : une rue de bureaux.
  Une **capture du vrai jeu** a tranche le sujet en une seconde — la banque de Skelenox
  est une masse ronde surmontee de son MASQUE, la boutique de Kecleon est une TENTE
  rayee. Aucun des deux n'est une boite. `e.maisons` (pose par `djVillePose`) et
  `djMaisonsRend` / `djMaisonRend` / `djPortraitIm` (`donjon-rendu.js`).
  - **TROIS CHOSES FONT LA TENTE, et il les faut toutes les trois.** Une SILHOUETTE qui
    n'est pas carree — une cloche, large au sol, qui se resserre en montant : c'est elle
    qu'on reconnait a l'autre bout de la rue, avant la couleur et bien avant le mot. Des
    RAYURES verticales avec un feston en bas, qui disent « toile » et non « planche ». Et
    la TETE, en haut.
  - **LA TETE N'EST PAS UN DESSIN A NOUS : c'est le PORTRAIT du tenancier**, celui-la
    meme que la bulle de dialogue affiche quand il parle (`/api/pmd/f/portrait/...`,
    `djPortraitIm`). Un visage redessine a la main aurait diverge du sien au premier
    changement d'espece, et il aurait fallu en dessiner un par tenancier a venir. Un
    portrait absent — SpriteCollab ne les a pas tous — laisse le medaillon plein de la
    couleur de la tente, jamais un trou.
  - **LES RAYURES SONT CALEES SUR LA CASE**, pas sur la largeur du batiment : deux tentes
    de tailles differentes doivent avoir la meme toile, pas le meme nombre de bandes.
  - **ON EFFACE LA PIERRE SOUS LA TOILE.** Le bloc de mur reste — c'est lui qui barre le
    passage —, mais une tente ne se pose pas sur un cube de granit : la toile se resserre
    en montant, donc les coins hauts du bloc depassaient de chaque cote et l'on voyait
    quatre tentes plantees sur des caisses grises. `djMaisonsRend` repeint donc le SOL
    sous l'emprise (`djSol`, celui de partout) avant de dessiner, et la tente se pose
    comme un objet du village.
  - **LE RECTANGLE EST CHERCHE, PAS ECRIT** (`djBlocDe`) : on part de la case de facade et
    on suit la pierre de proche en proche. Les maisons sont des ilots separes de la
    cloture, donc le parcours s'arrete tout seul. Une liste ecrite a cote du plan se
    serait desynchronisee au premier batiment qu'on agrandit — et le plan a change deux
    fois dans la journee.
  - **LE MOT EST DESSINE PAR LA MAISON**, et plus par case. Il vivait dans une passe a
    part (`djEnseignesRend`), posee sur la case de facade : sur une TENTE, la case ne veut
    plus rien dire — le panneau se place par rapport a la PORTE et a la hauteur de la
    toile, c'est-a-dire par rapport au batiment. La passe a disparu avec `e.enseignes`.

- **UNE REGLE NE CASSE PAS SUR UN ETAT FABRIQUE A LA MAIN** (`djDit`, 1er octobre 2026).
  Les bancs montent des parties minimales — une carte, deux acteurs — et toute regle qui
  se met a PARLER tombait alors sur `e.journal` absent, **en emportant le banc entier**
  (872 controles qui ne s'executent plus, pour une ligne de journal). Le journal se cree,
  il ne se suppose pas.

- **AU VILLAGE, LE MODE LIVE N'EXISTE PAS** (`djVilleLive`, `djDoigtDelai`, `djCadence`
  dans `donjon-ecran.js` ; 2 octobre 2026). « On va beaucoup trop vite dans le hub » —
  et la cause n'etait dans aucune des fonctions qu'on regardait, parce que les trois
  pieces sont justes separement :
  - le **stylet maintenu est une horloge** qui tourne toutes les **50 ms**
    (`djDoigtPas`) et ne pose un pas que si `djDoigtDelai` est ecoule ;
  - **en live ce delai vaut ZERO**, a dessein : c'est le battement qui donne la cadence,
    et deux horloges l'une sur l'autre donneraient un pas tous les 0,9 s ;
  - mais depuis que **le village resout tout de suite** (`djChoisit` : le bourg n'a plus
    de battement, son temps n'est pas celui du donjon), plus rien ne retient ces pas.
    Resultat : une case par tic, **vingt cases par seconde**.

  Le village reprend donc la cadence du stylet, battement ou pas — c'est la seule
  horloge qui lui reste —, et `djCadence` suit pour que le pas glisse sur la bonne
  duree. Lecon generale : **couper une horloge oblige a regarder ce qui comptait sur
  elle pour se retenir**, pas seulement ce qu'elle faisait avancer.

- **KECLEON EST AU NIVEAU 99, IL SUIT, ET IL JOUE DEUX FOIS** (`DJ_KECLEON_NIV`,
  `djKecleonSuit`, `a.actions` ; 2 octobre 2026). Il valait le niveau de l'equipe au
  comptoir et ce niveau **plus cinq** une fois fache : a l'equipe de depart, 36 points
  de vie et six d'attaque — il tombait en deux coups. Une punition qu'on encaisse en
  deux tours est un peage. Quatre choses, et elles ne se separent pas :
  - **99 des le comptoir**, comme la ROM. La table de Donjon Mystere donne a sa fiche
    des stats de base a **UN** (hp, atk, def, spa, spd) — seule avec celle de son petit
    frere sur 530 : ce sont des PNJ, le jeu ne lit pas ces chiffres-la. Chez nous la
    formule de niveau ajoute une constante par cran, donc 99 rend **588 PV et 85
    d'attaque** sans qu'on touche aux donnees ;
  - **il SUIT d'un etage a l'autre** (`e.kecleonSuit`, drapeau de la DESCENTE et non de
    l'etage) : prendre l'escalier etait la parade, on volait et la dette disparaissait
    avec l'etage. Il revient **meme abattu** — ce n'est pas un ennemi, c'est une
    consequence ; chez eux non plus on ne « gagne » pas contre Kecleon ;
  - **il arrive dans la salle la PLUS LOIN** de l'equipe, et non « la premiere a six
    cases ou plus » : ce seuil etait une condition, donc sur une carte ou aucune salle
    ne l'atteignait il ne venait pas du tout — une poursuite qui s'evanouit en silence
    selon la forme de l'etage ;
  - **deux actions par tour** (`a.actions`, relu par la boucle de `djPas`) : la vitesse
    ne donne pas d'action en plus dans ce jeu, c'est donc un champ porte par l'acteur.
    On relit `pv` et `fini` entre les deux — un ennemi tombe entre ses deux coups ne
    joue pas le second.

  **Piege de banc** : `djKecleonSuit` POSE un acteur. L'appeler une fois pour l'affichage
  du controle et une fois pour son verdict en pose deux, et le second echoue sur une
  carte a une seule salle — le banc accusait le code d'un defaut qu'il venait de
  fabriquer.

- **LE BOURG VA A LA VITESSE DU DONJON AU CALME — et il a eu la sienne pendant un
  jour** (`DJ_VILLE_PART`, 1er octobre 2026 ; retire le 2). L'idee se tenait sur le
  papier : il ne s'y passe ni coup ni piege, donc le temps d'un tour y est du temps
  d'attente, et il y a trente cases entre Kecleon et la guilde. A l'usage, non — le pas
  glissant sur un tour deux fois plus court, on traversait la place **en courant**, et
  un lieu ou l'on flane se parcourait plus vite qu'un couloir sombre. Antoine l'a
  demandee ralentie : **une seule allure pour se deplacer**, le danger seul la change.
  Trois choses a garder si l'envie revient :
  - ce serait un **PLANCHER qu'on abaisse**, pas une animation qu'on accelere — le pas
    glisse sur la duree du tour (`djGlisse` lit `djCadence`, qui lit `djPlancher` ou
    `djLiveDelai`) — et surtout pas `DJ_GLISSE_PART`, qui donnerait un personnage
    arrivant avant son tour ;
  - **le salon suivrait sans une ligne** : `plancher()` et `delaiLive()` de `lib/duo.js`
    delegent aux regles, le bourg en ligne va donc toujours a la meme vitesse que celui
    de l'arcade ;
  - **le bourg reste couvert par `djDanger`** : le jour ou il s'y passera quelque chose,
    la cadence de combat s'y appliquera d'elle-meme, sans ligne a ecrire pour la ville.

- **L'ETAGE DU GARDIEN N'EST PAS UN ETAGE — C'EST UNE ARENE** (`djArene`, `djEstBoss` ;
  1er octobre 2026). Il etait fabrique comme les autres : sept salles, des couloirs, neuf
  habitants, des pieges, un marchand — et le gardien attendait quelque part dedans. On
  arrivait au bout d'un donjon de dix etages pour refaire une onzieme fois la meme chose,
  chercher la derniere salle, et tomber sur lui par hasard au detour d'un couloir. Dans
  les vrais jeux, la derniere porte donne sur UNE SALLE et il est en face.
  - **CE QU'ELLE N'A PAS fait la moitie de ce qu'elle est** : pas de couloirs, pas de
    pieges, pas d'objets au sol, pas de tas de Poke, pas de marchand, pas de dormeur, pas
    de salle monstre, **pas d'escalier**, et aucun habitant en dehors du gardien et de ses
    sbires. Un seul de ces oublis et l'arene redevient un etage ou le boss habite — c'est
    pour ca que le banc les enumere un par un.
  - **ELLE EST ECLAIREE D'UN COUP** (`e.vu.fill(1)`). On n'explore pas une arene : on y
    entre, on le voit, on sait ce qu'on a a faire. **Et il a fallu l'allumer DEUX FOIS** :
    le brouillard ne traverse jamais le reseau — chacun decouvre ce qu'il affiche —, donc
    l'arbitre a beau l'allumer chez lui, l'ami serait entre dans le noir et aurait cherche
    le gardien a la lampe de poche pendant que l'autre le voyait deja. `duo-client.js`
    remplit donc `e.vu` sur le drapeau `arene` du bulletin (meme chose pour le bourg).
  - **LE PLACEMENT DIT LE COMBAT** : l'equipe entre par le bas, le gardien attend en
    haut, ses sbires en demi-cercle DEVANT lui (`gy > b.y + 3` les ecarte du fond). Dans
    un couloir on les prenait un par un ; dans une arene, leur position doit dire qu'ils
    le protegent, sinon ce sont des ennemis de plus poses au hasard.
- **ON NE REPART PAS LES MAINS VIDES : LE COFFRE** (`djCoffrePose`, `djCoffreOuvre`).
  Abattre le gardien concluait la descente **dans la seconde** — l'ecran de fin surgissait
  sur le dernier coup, et le tresor du donjon n'existait pas : on rentrait avec ce qu'on
  avait ramasse en chemin, exactement comme si l'on avait pris l'escalier.
  - **LE COFFRE EST LA SORTIE.** Il s'ouvre la ou le gardien se tenait, et **on marche
    dedans** — comme on reveille un dormeur, comme on paie Kecleon, comme on aborde un
    comptoir : le donjon entier se joue au pas. C'est CE geste qui boucle la descente.
    Tant qu'on ne l'a pas pris, la salle reste ouverte : on souffle, on range son sac.
  - **IL N'EST PAS UN ACTEUR**, d'ou un test a part dans `djAgit`, place AVANT celui des
    acteurs. Rien ne se tient dessus — l'ordre dit seulement ce qui compte.
  - **SON CONTENU EST TIRE SUR LA GRAINE**, jamais sur l'heure : un coffre qui ne rendrait
    pas la meme chose aux deux joueurs serait la pire des pannes, celle ou les deux ecrans
    ne racontent plus la meme partie.
  - **SAC PLEIN, L'OBJET N'EST PAS PERDU** (`e.horsSac`) : il n'y a plus d'etage apres
    celui-ci, le laisser au sol reviendrait a le jeter.
- **L'EXPERIENCE SE GARDAIT SEULEMENT QUAND LE NIVEAU MONTAIT** — et c'est un trou qu'on
  ne voyait pas (`djSolde`, 1er octobre 2026). La condition etait `av.n >= a.niveau` :
  une descente entiere bouclee **sans passer de niveau n'ecrivait RIEN**, ni le niveau
  (le meme), ni les deux cents points gagnes en chemin. Plus on monte, plus les paliers
  sont longs (`djSeuil` est en puissance 1,55) et plus ce cas devient le cas ORDINAIRE :
  au niveau 30 on peut boucler deux donjons sans voir le compteur changer, et l'on
  repartait a chaque fois de l'experience d'avant. On n'ecrase desormais que ce qui est
  MOINS AVANCE — niveau plus haut, et a niveau egal l'experience tranche —, ce qui garde
  la regle « un retour plus bas n'ecrase rien » (on peut redescendre un vieux donjon
  depuis le bourg). La carte de fin, elle, ne liste toujours que ce qui a MONTE : une
  ligne « niv. 14 → 14 » serait du bruit sur l'ecran qu'on lit le plus.

- **LE REPERTOIRE NE SE GARDAIT PAS** (`djMovesGarde` / `djMovesReprend`, 1er octobre
  2026). La sauvegarde portait le niveau, l'experience et la couleur — **pas les
  attaques**. `djMovesDe` refabriquait donc les quatre cases depuis le tableau
  d'apprentissage a chaque depart, et tout ce qu'on en avait fait disparaissait avec
  l'ecran de fin : l'ORDRE choisi, les cases COUPEES (objectif 15), et surtout la reponse
  a **« laquelle oublier ? »** — on sacrifie une attaque pour en apprendre une autre, on
  boucle le donjon, et le Pokemon repart avec les quatre que la table lui donne. C'etait
  la seule decision durable du jeu de combat, et elle etait effacee a chaque retour.
  - **ON GARDE DES IDENTIFIANTS, PAS DES FICHES.** Les attaques sont refabriquees au
    niveau du JOUR — puissance, PP et precision viennent de `lib/moves-pmd.json` : garder
    la fiche entiere figerait dans la sauvegarde des chiffres qu'on rectifiera un jour, et
    on les retrouverait six mois plus tard sans savoir d'ou ils sortent. On ne remet donc
    que le CHOIX : l'ordre, et les coupures.
  - **UN IDENTIFIANT INCONNU EST SAUTE**, et l'on ne rend jamais un Pokemon sans un seul
    coup : le tableau d'apprentissage peut changer, et la sauvegarde est un fichier que
    n'importe quoi a pu ecrire. Meme mefiance que pour le sac et le carnet.
  - **LES PP, EUX, NE SE GARDENT PAS, ET C'EST VOULU.** Le bourg est le REPOS : on y
    rentre, on y dort, on repart avec ses quatre attaques pleines (`djVillePose` fait
    `m.reste = m.pp`), exactement comme dans le jeu d'origine. Les PP sont une ressource
    de DESCENTE — l'escalier n'en rend qu'un cinquieme (`DJ_REPOS_PP`) — et les porter
    d'un donjon a l'autre reviendrait a punir deux fois la meme depense.
  - **QUATRE ENDROITS A SERVIR, et les oublier se voit tard** : `djLance` et
    `djVilleEntre` a l'arcade (la plaque du bourg doit montrer les attaques gardees, pas
    celles de la table), `nouvelle` et `bourg` dans `lib/duo.js`. Plus les deux relecteurs
    de sauvegarde, qui ont chacun le leur (`djMovesRelus` cote ecran, `movesRelus` cote
    salon) : un champ absent d'un relecteur est un champ qu'on ecrit et qu'on ne relit
    jamais — la lecon de l'objectif 9, qui vaut toujours.

## Les types Eau nagent, et eux seuls (8 octobre 2026)

Antoine : « les types eau doivent etre les seuls a pouvoir aller sur l'eau ». La mare etait
infranchissable pour tout le monde — c'est elle qui rend un etage different d'un autre, il
faut contourner. Elle devient une **porte reservee a 14 % des especes** (160 sur les 1139
du releve).

**`djPassable(e, x, y, a)` A UN QUATRIEME PARAMETRE, ET IL EST FACULTATIF.** Son absence
veut dire « n'importe qui », donc la reponse **la plus severe**. Tout le travail est dans
ce defaut, parce que deux garanties de pose se demandent **sans acteur** et doivent le
rester :

- **une mare ne scelle jamais l'etage** (`djToutJoignable`, appelee par `djMares` qui
  retire la mare entiere si le sol n'est plus joignable) ;
- **un objet, un coffre, un escalier, un ennemi ne naissent jamais dans l'eau** (`djPose`,
  `djCoffrePose`, `djArene`, `djTroisPose`).

Les demander sans acteur, c'est les demander **pour celui qui ne nage pas** — et laisser
nager quelqu'un ne peut que les rendre **plus** vraies. C'est la seule raison pour laquelle
cette modification ne touche a aucune de ces fonctions.

**QUI RECOIT L'ACTEUR, ET QUI NE LE RECOIT PAS.** Dix appels, et le partage est net :

| appelant | acteur ? | pourquoi |
|---|---|---|
| `djAgit` (le pas du joueur) | **oui** | le seul endroit ou le pas d'une personne est decide |
| `djIA` (trois appels) | **oui** | sinon le coequipier reste au bord d'une eau ou son chef vient d'entrer, et un ennemi Eau ne se sert pas de sa mare |
| `djChemin` | **oui**, facultatif | un chemin demande POUR QUELQU'UN passe par l'eau s'il nage |
| `djPose`, `djCoffrePose`, `djArene`, `djTroisPose`, `djToutJoignable` | **non** | ce sont les garanties : elles doivent valoir pour le plus faible |

**`djChemin` SANS ACTEUR RESTE PESSIMISTE, ET C'EST INDISPENSABLE** : la garantie « le mur
d'acier ne scelle jamais l'etage » (Super Metal) lui demande la route sans personne. Lui
passer un nageur aurait rendu cette garantie creuse.

**L'ECHANGE DE PLACES ETAIT LA SEULE PORTE DEROBEE.** `djEchange` ne demande aucun terrain —
il ne traverse rien —, mais il POSE deux acteurs sur deux cases. Un nageur au milieu de la
mare, son coequipier au bord, les deux se visent : le second se retrouvait sur l'eau sans
savoir nager, sur une case dont il ne pourrait plus sortir que par un second echange. Il
verifie donc **le liquide, et rien d'autre** : les deux sont DEJA DEBOUT sur ces cases, donc
les murs et le decor sont deja tranches. Un `djPassable` complet y refusait **cinq echanges
legitimes** — cinq controles du banc sont tombes dessus, sur des etats ou la carte n'est pas
celle qui a pose les heros.

**Le type se lit en ANGLAIS** (`types.indexOf('Water')`) : il vient du releve du monde,
comme la table des types et le STAB. Ecrire « Eau » aurait rendu faux pour tout le monde,
en silence — et un predicat qui rend toujours faux ressemble a une mare ordinaire. Et l'on
regarde **les deux types** : un Eau/Vol nage. (`djSuperFiche` ne lit que `types[0]`, mais
c'est une autre question — un objet Super s'equipe selon le type PRINCIPAL.)

**Ce que ca change au jeu, et qu'il faut savoir** : dans l'equipage de l'histoire, **seul
Carapuce nage**. Wushours est Combat, Goinfrex est Normal. Un chef qui entre dans une mare
laisse donc ses deux coequipiers sur la berge, sans chemin pour le rejoindre — ils
attendent. C'est le comportement des vrais jeux, et ce n'est pas un defaut ; mais c'est la
premiere fois qu'une case du donjon separe l'equipe, et la premiere chose qu'on verra.

**Un controle rouge a ete remis d'aplomb au passage** : « la mare ne se traverse pas »
demandait `liquide.size === 15` et lisait 12 — rouge depuis que le plan de la place a ete
resserre, donc il ne gardait plus rien. Ce qui compte n'est pas le nombre de cases, c'est
qu'il y ait une fontaine et qu'elle se contourne.

## Le tir allie a ete RETIRE, et l'allie est transparent (8 octobre 2026)

Deux demandes d'Antoine le meme jour, et la seconde annule la premiere reponse.

**D'abord** : « je peux attaquer le j3 en tant que j1 !! c'est quoi ca ». Reponse mesuree :
c'etait la regle, la ROM la dit dans le NOM de ses portees — « Enemy in front », mais
« **Pokemon** within a 10 tile range » —, elle etait **symetrique** (le j2 se prenait la
meme chose), et l'avertissement du bouton avait un trou : il commencait par
`if (!mv.tous) return false`, alors que `DJ_P_SALLETOUS` touche les allies **sans** ce
drapeau. Un Seisme enlevait 10 PV au coequipier et le plan du bouton restait bleu.

**Ensuite** : « enleve le tir allie completement, les projectiles que j'envoie doivent
traverser mes allies sans les toucher ». C'est ce qui est en place, et il a raison sur le
fond : a trois sur un telephone, personne ne lit un plan de portee de vingt pixels avant
chaque coup.

### Ce qui a change

**DEUX comportements sont partis ensemble**, et le second etait le plus agacant des deux :

- l'allie n'est plus une **CIBLE**, quelle que soit la portee et quel que soit `mv.tous` ;
- l'allie n'est plus un **OBSTACLE**. Sans `tous`, `djRayon` faisait `return []` : un
  coequipier colle au chef **eteignait** toutes ses attaques a distance, sans un mot pour
  le dire. Le projectile lui passe desormais au travers, exactement comme au-dessus d'un
  dormeur (`djNeutre`).

Il s'arrete toujours au premier adversaire : ce n'est pas un rayon qui **perce**, c'est un
rayon qui **ignore les siens**. Deux questions differentes, et la seconde n'a pas ete posee.

**UNE SEULE LIGNE DIT TOUT, REPETEE CINQ FOIS DANS `djCibles` : `c.k !== a.k`.** Elle vaut
pour les deux camps — un ennemi ne ramasse pas ses congeneres dans une attaque de salle non
plus. C'est la meme regle pour tout le monde, la seule facon de ne pas avoir a l'expliquer.

**`DJ_P_SALLE` et `DJ_P_SALLETOUS` ne se distinguent plus que par leur DESSIN** dans le
bouton. Les deux prennent la piece entiere, adversaires seulement.

**`mv.tous` N'EST PLUS LU, ET LE CHAMP RESTE.** Il ne voulait dire qu'une chose — « les
allies comptent comme des cibles » — jamais « combien de cibles » : `djAutourDe` balayait
les huit cases dans tous les cas, c'est le FILTRE qui changeait. Verifie avant d'y toucher,
justement pour ne pas transformer une attaque a huit cibles en attaque a une. Le champ
reste dans les donnees du repertoire (`lib/moveset.js`, `tous: m.tt ? 1 : 0`) : c'est le
releve de la ROM, qui note ainsi ses attaques de zone, et **on ne reecrit pas un releve
parce qu'on a change une regle**.

**L'AVERTISSEMENT EST PARTI AVEC LA REGLE** : `djPlanTouchAmi` et les quatre regles CSS
`.plan.ami` (le plan du bouton virait au violet). Un avertissement n'a de sens que devant
un danger — et un style que plus personne ne pose est un piege pour qui le relira.

### Ce que le banc garde, et ce qu'il gardait

**Quatre controles affirmaient l'ancienne regle** et ont ete refaits ou retires : « un allie
sur la ligne de tir la BARRE, et prend le coup si la portee le dit », « celle qui dit
"allies compris" n'epargne pas le coequipier », et les trois du plan violet.

Ce qui les remplace **mesure la regle, pas la couleur qui la signalait** :

- **un projectile traverse l'allie et touche l'ennemi derriere lui** — la demande, mot pour
  mot, et le controle qui compte : avant, cette ligne rendait zero cible ;
- **aucune des huit portees ne touche un allie, `tous` compris** : seize cas balayes plutot
  que deux choisis. C'est la troisieme fois ce mois-ci qu'une regle verifiee sur un cas sur
  huit laisse passer celui qu'on n'avait pas regarde — et c'etait `SALLETOUS`, justement ;
- **l'ennemi derriere lui reste atteignable** par DEUX, LIGNE, SALLE et SALLETOUS : retirer
  les siens ne doit pas avoir vide les attaques de leur objet ;
- **un renforcement se pose toujours sur le lanceur** (`DJ_P_MOI`) : c'est la seule portee
  du jeu dont la cible est de son propre camp, et la confondre avec le tir allie ferait
  rater toutes les Danse-Lames ;
- **un ennemi n'epargne pas que lui** : il epargne les siens aussi.

**Un piege de banc paye deux fois** : l'axe d'essai. La rangee 2 est la seule dont on SAIT
qu'elle est degagee dans la carte d'`etat()`. Un axe choisi ailleurs tombe sur de la roche,
les seize controles rendent « rien vise » — ce qui ressemble a « aucun allie touche », soit
un **vert mensonger**.

### La lecon, et c'est la troisieme fois en trois jours

Un drapeau pose en tete d'une fonction pour lui eviter un calcul finit par ne plus decrire
ce que le calcul repond :

- `mv.tous` dans `djPlanTouchAmi` — l'avertissement taisait les attaques de salle ;
- `h.fini` dans la fiche de quete — « la suite n'est pas encore ecrite » avec dix-neuf
  chapitres ecrits ;
- `!ici.has(n)` dans `absents()` — un siege connecte n'etait jamais absent, et le troisieme
  joueur figeait le tour.

Les trois fois, la bonne reponse a ete de **poser la question a la fonction qui sait y
repondre** et de retirer le raccourci.

## Ce qui est a vendre se DEMANDE (6 octobre 2026)

Marcher sur un objet du tapis de Kecleon le ramassait. Antoine : « marcher sur un objet des
boutiques kecleon des donjon ne doit pas le prendre direct, il faut un hud avec le nom de
l'objet, le prix et un bouton pour le prendre. »

Ce n'etait pas qu'un confort : ramasser pose une **ardoise** (`o.du`), et sortir de la
salle sans payer rend Kecleon hostile pour le reste de la descente. **On s'endettait en
traversant une piece**, sans avoir rien demande et sans savoir combien.

**LE PANNEAU EST UNE BULLE A CHOIX**, et c'est tout ce qu'il fallait. La boite de dialogue
sait deja le portrait, le nom, le texte et les options ; elle **voyage dans le bulletin** ;
et son `choix.joueur` fait que **seul celui qui a marche dessus repond** — a trois, c'est
exactement ce qu'on veut. Zero ligne de rendu, zero ligne de reseau.

Trois choses qui ne se devinent pas :

- **LAISSER est la PREMIERE option**, et ce n'est pas un detail de presentation. Le gel du
  monde finit tout seul : au bout d'une minute (`DJ_BULLE_DELAI`), `djBulleAvance` repond
  l'option **visee**, et l'option visee au depart est la premiere. Mettre PRENDRE en tete
  aurait voulu dire qu'une partie oubliee s'endette toute seule.
- **LA MACHINE NE DECLENCHE RIEN** — ni le panneau, ni l'achat. Meme regle que le decor du
  bourg : acheter est une intention, et un coequipier qui nous endette aupres de Kecleon en
  nous suivant serait la pire des surprises. Il marche sur le tapis, il ne prend rien, et
  le panneau ne s'ouvre pas (personne ne l'a demande).
- **`djBulleAgit` EST LE PREMIER LECTEUR DE `e.bulleRep`.** La reponse d'une bulle s'y
  deposait depuis le premier jour — « c'est la que le scenario ira la lire » — et personne
  n'allait la lire. Il est appele par `djBulleRepond` **elle-meme**, et c'est voulu : elle
  est le seul endroit ou une reponse se fabrique, et elle tourne des deux cotes du reseau
  (l'arcade par son clavier, l'arbitre par `/api/bulle`). Un lecteur pose ailleurs aurait
  demande une accroche dans chacune des deux boucles, et l'une des deux aurait fini par
  l'oublier. L'identifiant porte ce qu'il faut pour agir (`etal:x,y`) : aucun etat a garder
  entre la question et la reponse, donc rien a desynchroniser. **Et l'on reverifie qu'on est
  toujours DESSUS** au moment de prendre : entre les deux, un piege a pu teleporter, un
  allie echanger sa place, un orbe rappeler l'equipe — ramasser de loin serait un bras de
  dix cases.

## Le village entier demande une INTENTION (6 octobre 2026)

Tout le bourg s'utilise en marchant dedans : une porte, un lit, un panneau, le tableau des
missions, un tenancier, un badaud. C'est ce qui fait qu'on devine la regle sans qu'on
l'explique — et c'est aussi ce qui la rend dangereuse, parce que **le coequipier tenu par
la machine marche, lui aussi**. Il colle au heros ; dans un bourg serre il bute sans arret
dans le decor.

Le garde existait, et pour les PNJ seulement (`if (choix.ia) return`, dans le bloc des
acteurs) : « parler est une intention, seul un siege tenu par une personne en a une ». Il
manquait partout ailleurs. Mesure du 6 octobre 2026, un pas de machine dans chaque chose
du village :

- une **PORTE** → franchie, **l'equipe entiere change de piece**. C'est ce qu'Antoine a vu
  (« l'IA de l'allie ne doit pas pouvoir utiliser les tp ») ;
- un **LIT** → tout le monde dort, donc **l'heure passe**. La pire des quatre, et la seule
  qui ne se voyait pas : l'heure est ce qui ouvre la scene du soir d'un chapitre, et le
  seul geste qui la fasse avancer etait cense etre un choix ;
- un **PANNEAU** → le journal se remplit d'ecriteaux que personne n'a lus ;
- le **TABLEAU des missions** → un comptoir s'ouvre a l'ecran sans qu'on l'ait demande.

**Un seul garde en tete du bloc `e.ville`, et non quatre.** Tout ce qui est la est du decor
qu'on utilise en marchant dedans, donc tout ce qui est la demande une intention. Le pas est
consomme et personne ne bouge — exactement ce que fait deja la bute dans un tenancier.

**L'allie n'est pas laisse derriere pour autant** : quand le HEROS franchit une porte,
`djVilleVa` → `djVillePose` repose **tous** les joueurs dans la nouvelle piece (lecon du
3 octobre, « le troisieme joueur ne disparait plus en franchissant une porte »). L'allie
est donc transporte par le transit du heros ; il n'a jamais besoin de passer la porte
lui-meme.

**Le banc mesure les DEUX SENS**, et le second compte autant que le premier : la machine ne
declenche rien, un vrai joueur declenche tout. Fermer le bloc a tout le monde aurait rendu
le village inutilisable, et seul ce controle-la s'en apercevrait.

## Au village, le pas part tout de suite — et il le FAUT

Le bourg n'a pas de battement : son temps n'est pas celui du donjon, et rester plante
devant une vitrine ne doit pas faire avancer les badauds tout seuls. D'ou, dans
`djBatTic`, un retour sec quand `DJ.ville` — et `djBatGele()` qui garde la jauge a zero.

**Ce retour a coute le deplacement entier** (2 octobre 2026) : en mode LIVE, le choix
d'un joueur est seulement NOTE, et c'est l'horloge qui resout le tour. En coupant
l'horloge au village, on a coupe la seule chose qui resolvait les tours — un pas etait
enregistre et ne se jouait jamais. « Je ne peux plus me deplacer. » En tour-par-tour tout
marchait, ce qui brouillait la piste.

Le village resout donc **a la seconde ou l'on choisit**, des deux cotes et quel que soit
le mode : `djChoisit` (arcade) et `choisit` (`lib/duo.js`) appellent `djResout` tout de
suite quand `e.ville`. Ce n'est pas un rattrapage : une place ou l'on attend un battement
pour avancer d'une case n'est pas une place, c'est une file. Le coequipier decide dans la
foulee — il n'y a personne a surprendre, le bourg n'a pas un seul ennemi.

**Regle generale** : couper une horloge coupe tout ce qui en dependait, y compris ce
qu'on ne lui demandait pas. Chercher qui l'appelait AVANT de la couper.
