# Le village et l'histoire — deux plans

**Ce dossier** : ce fichier (le village, les vingt-neuf points, l'echelle des mechants),
[`personnages.md`](personnages.md) (qui parle chez nous, et comment) et
[`jeux.md`](jeux.md) (ce que raconte chacun des cinq jeux, avec les chiffres et les
sources — **il spoile tout, Antoine ne doit rien en voir**).

Deux listes relevees sur les vrais jeux (Explorateurs du Temps / des Tenebres / du Ciel) et
rapportees a ce que notre donjon fait deja. Elles vivent ici pour qu'on n'ait pas a les
refaire. A lire avant de toucher au bourg (`djVillePose`, `DJ_BOURG_PLAN`,
`DJ_BOURG_PNJ`) ou au mode `histoire` (`public/jeu/donjon-histoire.js`).

**LE PREMIER CHAPITRE EST ECRIT, ET IL SE JOUE DANS LES DEUX CARTOUCHES** (5 octobre
2026, objectif 45) — jusqu'au 3 octobre, tout ce fichier etait un plan et rien n'en etait
code. Ce qui existe maintenant, et ou : voir **« Le moteur d'histoire, ce qui est code »**
plus bas.

**IL N'Y A PAS DE MODE HISTOIRE, ET C'EST LA DECISION QUI COMPTE.** Le mode a existe une
matinee — une cartouche « Storyline » a cote de « Dungeon Crawler », un `DJ_MODE` a deux
valeurs — et Antoine l'a fait retirer le jour meme : « tout doit etre dispo dans les modes
multijoueur local et multijoueur, avec la progression synced entre les deux ». Il avait
raison, et la raison tient en une phrase : les deux cartouches menaient au **meme bourg**,
avec la **meme equipe** et le **meme fichier de sauvegarde** — deux portes laissaient donc
croire a deux progressions quand il n'y en a qu'une. **L'histoire n'est pas un autre jeu,
c'est ce qu'on fait dans celui-la.** Tout ce fichier doit se lire avec ca en tete : quand
il dit « le mode histoire », il parle de la COUCHE d'histoire du jeu unique.

Ce qui reste du plan reste du plan : les chapitres 2 a 20, et les points 11 a 29 de la
liste.

Ce que la structure reelle donne comme repere : **vingt chapitres**, un post-game, et des
Episodes Speciaux ; chaque chapitre tient en quatre temps, et le donjon n'en est qu'un.

## Ce que le bourg a (2 octobre 2026 — les dix points sont faits)

**Avant** : une seule place, quatre batiments, une mare, personne d'autre, et
l'horloge du donjon. **Apres** : quatre lieux, des habitants, une heure du jour.

- **SIX LIEUX, RELIES PAR DES PORTES** (`DJ_VILLE_LIEUX`) : la place (23x15), la guilde
  (17x11), le dortoir (13x8) et la plage (19x8). Un lieu est un PLAN, exactement comme un
  etage est une carte : changer de lieu, c'est reposer (`djVillePose(e, sv, nom, arrivee)`).
  On franchit une porte **en marchant dedans**, comme tout le reste du jeu, et l'on arrive
  sur la case **nommee** par la porte — jamais une case calculee : « au centre » mettrait
  l'equipe dans la mare le jour ou l'on deplace un batiment.
  **Les plans sont SERRES, et c'est voulu** (2 octobre 2026) : les premiers etaient une
  demi-fois plus grands (31x17 pour la place) et l'on traversait des rangees entieres de
  vide entre deux batiments. Un village se mesure en PAS, pas en cases : trois pas d'un
  comptoir a l'autre font une place, douze font un terrain vague. Regle pour qui redessine
  un plan : aucune rangee ne doit etre vide sur toute sa longueur, et un batiment ne touche
  jamais la cloture — `djBlocDe` suit la pierre de proche en proche et sortirait du
  batiment pour faire le tour du plan (vu : une maison de 23 de large).
- **LE MAITRE EST DANS SA GUILDE.** Wigglytuff attendait DEHORS, devant une porte qu'on ne
  franchissait jamais. La porte a garde sa maison (`portes.G.maison`), peinte comme celle
  d'un tenancier — sans quoi le plus gros batiment de la place serait un bloc anonyme.
- **DES BADAUDS** (`DJ_VILLE_BADAUDS`) : quatre dehors de jour, un la nuit, deux dedans.
  Ils ne vendent rien et ne donnent aucune quete — c'est exactement pour ca qu'ils sont la.
  Ils marchent **au TOUR**, jamais sur une porte ni un lit : un badaud qui bougerait a
  l'horloge de l'ecran avancerait chez l'un et pas chez l'autre.
  **CHACUN SUIT UNE ROUTE, ET IL LA SUIT LENTEMENT** (`djVilleRoute`, `DJ_VILLE_PAS`,
  2 octobre 2026). Ils tiraient une direction au hasard a chaque tour, une case sur
  deux : vu de l'ecran, ce ne sont pas des habitants qui vaquent, ce sont des billes qui
  tremblent sur place — personne ne marche au hasard dans son village, on va quelque
  part et l'on en revient. Chacun recoit donc a la pose du lieu une route **tracee une
  fois**, qu'il parcourt en aller-retour. Quatre choses a ne pas defaire :
  - **un pas toutes les QUATRE SECONDES** (`DJ_VILLE_PAS`, cinq crans de 800 ms), et
    chacun sur son pied (`phase`) — sans le decalage, les quatre badauds de la place
    avancent au meme cran, ce qui fait un defile. C'etait 1,2 s au premier essai, et
    c'etait encore une fourmiliere : dans les vrais villages on croise des Pokemon qui
    font deux pas pendant qu'on traverse la place, pas des promeneurs presses ;
  - **une halte a chaque bout** (`DJ_VILLE_HALTE`), sinon il rebondit sur l'extremite de
    sa route comme une bille — exactement ce qu'on venait de defaire ;
  - **la route est DROITE** : les diagonales sont ecartees au trace, une route en
    escalier se lit comme une erreur de calcul et non comme une promenade ;
  - **bloque deux fois, il fait demi-tour** : le heros se gare volontiers au milieu d'une
    place, et sans ca il immobilise un habitant pour le reste de la visite.
- **ON PARLE A TOUT LE MONDE — ET SEULS LES VRAIS JOUEURS PARLENT** (2 octobre 2026).
  Deux defauts d'un coup, et le premier etait invisible :
  - **les badauds etaient MUETS depuis qu'ils existent.** `djVilleAborde` ouvrait sur
    `if (!p.pnj) return false`, et un badaud n'a que `badaud` — son propre bloc, trois
    lignes plus bas, etait donc inatteignable. On marchait dans un habitant, il ne
    disait rien. Les quatre Pokemon censes faire « 80 % de la vie du village » ne
    faisaient rien du tout ;
  - **le pas de la MACHINE n'ouvre plus de bulle.** Le partenaire colle au heros ; dans
    une place peuplee il bute sans arret dans quelqu'un, et chaque bute ouvrait un
    dialogue que personne n'avait demande. Le critere n'est pas **qui marche** mais
    **qui a decide** : `djPartenaire` marque desormais tout ce qu'il rend (`choix.ia`),
    et `djAgit` s'y fie. `djTenuMachine` n'aurait pas suffi — il ne couvre que la
    recrue, alors qu'en solo c'est le partenaire de la place 2 qui est pilote.

- **LE VOCABULAIRE DU DECOR** (`DJ_VILLE_DECO`, `djDecoDur`, `djVilleDecor` dans
  `donjon-rendu.js`). Une carte de village est un tableau de caracteres : chaque signe
  de plus est un motif de plus, pose a la main, sans toucher au moteur. Neuf signes
  aujourd'hui — `,` herbe, `"` fleurs, `o` galets, `_` pont, `t` arbre, `;` buisson,
  `!` lanterne, `O` puits, `C` caisses — plus les panneaux `1` a `9`. Quatre choses a
  savoir :
  - **deux familles** : on MARCHE sur l'herbe, les fleurs, les galets et les planches ;
    on CONTOURNE l'arbre, le buisson, la lanterne, le puits et les caisses
    (`DJ_VILLE_DUR`) ;
  - **un obstacle de decor n'est PAS un mur**, et c'est la raison d'etre de
    `djDecoDur` : `djBlocDe` suit la pierre de proche en proche pour trouver les
    batiments, et un arbre isole pris pour une maison recevrait un toit. Il se refuse
    donc dans `djPassable`, exactement comme l'eau ;
  - **un panneau reste PASSABLE** : on le lit en marchant dedans, comme le tableau des
    missions, et `djAgit` teste la passabilite avant le decor. Son texte vit dans `mots`
    du lieu, le plan ne porte qu'un chiffre — une table de coordonnees mentirait des
    qu'on redessine une carte, et l'on redessine ;
  - **ne pas le coller au point d'arrivee** : le premier panneau etait a une case du
    `@`, donc le premier pas vers la droite en rentrant au village lisait l'ecriteau.
  La **lanterne s'allume quand le jour tombe** (elle lit `e.heure`) et pose un halo :
  l'heure se voit mieux par deux lumieres que par un voile de plus sur toute la carte.

- **LE JOUEUR MARCHE PARTOUT A LA MEME ALLURE, LE VILLAGE AUTOUR EST LENT.** Deux
  horloges, et il a fallu trois essais pour comprendre qu'elles devaient etre
  INDEPENDANTES : le village a eu deux fois la vitesse du donjon (1er octobre), la meme
  (2 au matin), la moitie (2 au soir, pour allonger l'animation d'un pas), puis de
  nouveau la meme — chaque etape jouee avant d'etre tranchee. Ce qui reste :
  - **l'animation d'un pas ne s'allonge pas toute seule** : le pas glisse sur la duree
    du tour (`djGlisse` lit `djCadence`), et un glissement plus long que le tour deborde
    sur le suivant — le personnage n'arrive jamais. Allonger l'animation du joueur, donc,
    c'est le ralentir ; on paie en confort de marche ce qu'on gagne en douceur, et le
    confort gagne ;
  - **ce qui est lent, c'est le village autour** (`DJ_VILLE_TIC` = 800 ms le cran,
    `DJ_VILLE_PAS` = 5 crans, soit **un pas de badaud toutes les quatre secondes**). Le
    cran ne suit PAS `djPlancher` : les deux ont ete lies un moment, et le jour ou l'on
    a rendu ses 400 ms au joueur, les badauds auraient repris les leurs avec — or c'est
    exactement l'inverse qu'on voulait.

- **LE VILLAGE A SON HORLOGE — IL VIT MEME QUAND ON NE BOUGE PAS** (`djVilleVie`,
  `e.villeTic` ; 2 octobre 2026). Les badauds marchaient AU TOUR, pour que les deux
  ecrans d'une partie a deux voient la meme place. Mais le village n'a pas de battement
  (point 10) : le tour n'y tombe que si l'on marche. Des qu'on s'arretait pour lire une
  pancarte, quatre Pokemon se figeaient au milieu de la place — **un village ou rien ne
  bouge quand on s'arrete est un decor**. Trois points :
  - **le tour du heros ne les pousse plus** : deux horloges sur le meme pas feraient
    sauter deux cases a chaque fois qu'on marche. C'est `e.villeTic` qui compte, et lui
    seul ;
  - **UNE SEULE horloge tourne a la fois**, et c'est la structure qui le garantit :
    `djVilleVeille` vit dans `donjon-ecran.js`, que **le salon ne charge pas**
    (`duo.html` prend `duo-client.js`). En ligne, c'est l'arbitre qui pousse les crans
    (`DUO.villeVie`, boucle de 400 ms dans `bin/duo.js`) et qui diffuse — **seulement si
    quelqu'un a bouge**, sinon une place animee couterait un bulletin toutes les 400 ms
    pour rien, et **seulement s'il reste un client** : une partie oubliee ne tourne pas
    dans le vide ;
  - **le pas glisse quand meme** : `djCadence` rendait zero au village des que personne
    ne touchait l'ecran, donc les badauds sautaient d'une case a l'autre au plancher du
    glissement. Au village elle rend desormais `djPlancher`.

- **L'HEURE PASSE EN DORMANT** (`djVilleDort`, `sv.heure`), et c'est le seul geste qui la
  fasse avancer : jour → soir → nuit. Lire l'horloge de la machine aurait rendu le village
  impraticable a qui joue le soir, et surtout ca ne se decide pas. La lumiere suit
  (`djHeureVoile`, un voile ambre le soir, bleu la nuit, **dehors seulement**), les badauds
  rentrent, et les tenanciers changent de phrase.
- **LES TENANCIERS REPONDENT AU CONTEXTE** (`djVilleDit`) : sac plein, bourse vide, rien en
  depot, palier atteint, nuit tombee. Trois lignes par tenancier au plus — dix variantes
  qu'on lit une fois chacune ne se remarquent pas.
- **LE TABLEAU DES MISSIONS EST UN OBJET DU DECOR**, cloue au mur de la guilde : on marche
  dedans, il ouvre le meme panneau. Ce n'est plus un menu qu'on ouvre, c'est un endroit ou
  l'on va.
- **ON A UN CHEZ-SOI** : le dortoir et ses quatre lits de paille. Aucune fonction de jeu
  sauf dormir — et c'est le genre d'endroit qui fait qu'on EST quelque part.
- **LE VILLAGE GRANDIT** : la plage n'existe qu'une fois un donjon boucle
  (`portes.P.ouvert`). Un lieu ferme n'est pas annonce — sa porte ne mene simplement nulle
  part, et l'on tombe dessus en revenant.
- **LE RITUEL DU MATIN** (`djVilleRituel`) : en entrant a la guilde, de jour, une fois par
  retour de descente (`sv.rituel` retient le compteur de retours). L'appel de Cornebre et
  la devise. Une habitude qu'on subit a chaque passage de porte cesse d'etre une habitude :
  elle devient un peage.
- **LE TEMPS DU VILLAGE N'EST PAS CELUI DU DONJON** : plus de battement, plus de jauge, pas
  de tour qui tombe tout seul (`djBatGele`, `djBatTic`). On marche, on s'arrete, on lit.
- **ET TOUT CA VOYAGE** : `lieu`, `lieuNom`, `dehors` et `heure` partent dans le bulletin,
  donc l'ami est dans la MEME piece que nous, au meme moment de la journee. `heure` et
  `rituel` sont declares dans les deux sauvegardes neuves et relus des deux cotes — le
  salon reecrit le fichier, ne pas relire un champ c'est l'effacer.

## La poste de Bequipan — du courrier, pas des missions (2 octobre 2026)

Bequipan tenait les missions. Le tableau de la guilde les tient depuis que la guilde
existe, et deux portes pour le meme service, c'est une porte de trop. Il fait donc ce que
fait un Pokemon facteur : il distribue le **courrier**.

- **UNE LETTRE N'EST PAS UN TEXTE QU'ON INVENTE.** Les anecdotes viennent de
  `lib/courrier.json` : l'entree officielle d'un jeu **nomme**, l'etymologie du nom, la
  difference male/femelle quand il y en a une, et la fiche chiffree (numero, categorie,
  taille au decimetre, poids a l'hectogramme, taux de capture, cycles d'eclosion). Pas un
  mot n'est reecrit, et **la source est ecrite sous la lettre** — c'est tout ce qui separe
  une anecdote d'une rumeur. 70 especes, 207 entrees, **358 lettres possibles**.
- **OU ELLES SONT PRISES, ET POURQUOI PAS BULBAPEDIA** (qui etait demande) : Bulbapedia est
  derriere un mur anti-robot (Cloudflare — « Just a moment… », 403 sur l'API comme sur les
  pages, verifie depuis ce VPS **et** par le recuperateur d'Anthropic : ce n'est pas une
  question d'adresse IP). On prend son equivalent francais, **Poképédia** — meme moteur
  MediaWiki, meme niveau de detail, et les textes officiels **deja en francais**, la ou
  Bulbapedia les aurait donnes en anglais. Les nombres viennent de `pokeapi.co`.
  `bin/courrier.js` fait le relevé (`node bin/courrier.js`, 4 minutes).
- **LES SECTIONS SE LISENT EN HTML, PAS EN WIKITEXTE** : en wikitexte le jeu est un code
  (`{{Jeu|Ec}}`) qu'il faudrait traduire a la main pour quarante versions, et une table de
  codes ecrite a cote d'un wiki se desynchronise. Le wiki sait deja les deplier — on
  demande la section rendue et l'on y lit « Pokémon Écarlate ».
- **LA TOURNEE PASSE QUAND ON RENTRE** (`djCourrierTournee`, appelee par `djVillePose`) :
  une lettre par retour de descente, deux au tout premier passage — une boite vide le jour
  ou l'on decouvre la poste ne donne aucune raison d'y revenir. `sv.poste` retient le
  compte de retours de la derniere tournee : rouvrir la fenetre dix fois ne fait rien
  venir. La boite garde les douze dernieres (`DJ_POSTE_BOITE`).
- **UNE LETTRE SUR SIX PORTE UN COLIS** (`DJ_POSTE_COLIS`, mesure : 16,7 % sur 400
  tournees) — un cadeau qu'on attend n'est plus un cadeau. Il va au **depot** et non dans
  le sac : on est au bourg, le sac est celui de la descente, un cadeau pose dedans serait
  vide au depart. Depot plein, le colis **reste dans la lettre**.
- **LE TIRAGE VIENT DU COMPTE DE RETOURS**, jamais de l'heure : les deux ecrans d'une
  partie a deux doivent recevoir la meme lettre, du meme expediteur, avec le meme colis.
  Et l'expediteur n'est jamais celui dont la lettre parle — « Pikachu vous ecrit au sujet
  de Pikachu » se lit comme un bug.
- **LA TOURNEE S'ECRIT TOUT DE SUITE** (`djSauveEcrit` au bout de `djCourrierTournee`).
  Sans ca, recharger la page relivrait la meme tournee (le tirage est stable) mais
  perdrait `lu` et `pris` : un colis deja pris redeviendrait a prendre, autant de fois
  qu'on recharge. `lettres` et `poste` sont declares dans les **deux** sauvegardes neuves
  et relus des deux cotes (`lettresRelues`) — le salon reecrit le fichier, ne pas relire un
  champ c'est l'effacer. Quatrieme fois que cette lecon se paie.
- **LE RELEVE SE DEMANDE A PART** (`GET /api/pmd/courrier`, 48 ko, cache un jour) et **sans
  bloquer** : la poste peut etre muette une seconde, le donjon ne doit pas. Les regles
  choisissent la lettre, donc le relevé est pose partout ou elles tournent — l'arcade,
  l'ecran de l'ami, et le salon (`poseCourrier`).

## Les dix manques du bourg, corriges (3 octobre 2026)

Un releve avait mesure ce qui manquait. Chaque reponse est gardee par un controle du banc
arcade — sans eux elles se re-perdent une par une, comme la premiere fois.

**ET D'ABORD LA CADENCE, qui n'etait pas dans la liste et qui genait le plus.** Le bourg
n'a plus de battement (son temps n'est pas celui du donjon) et le tour y part des qu'on
choisit. Ce qui a disparu avec le battement, c'est la seule chose qui BORNAIT la vitesse :
un appui clavier, un tap, et le tour se resolvait sur-le-champ — on traversait la place en
quatre dixiemes de seconde. Le pas du bourg a donc sa cadence, portee par les REGLES
(`djVilleDu`, `DJ_VILLE_TOUR` = 400 ms) et posee par les deux cotes : l'arcade la demande
a chaque image (`djVilleVeille`), l'arbitre toutes les 400 ms (`villeVie`). Un choix pose
trop tot n'est pas perdu, il attend son tour. Et **les deux durees d'animation sont
ECRITES** : 400 ms pour un joueur, **600 pour un habitant** (`DJ_VILLE_GLISSE`,
`djGlisse(a)` prend l'acteur). Elles ne se deduisent plus de la cadence du tour — c'est ce
decalage qui fait qu'on se sent presse au milieu de gens qui ne le sont pas.

0. **LE TROISIEME JOUEUR DISPARAISSAIT EN FRANCHISSANT UNE PORTE** (signale le 3 octobre
   2026 : « entrer dans la guilde ne fonctionne pas en mode 3j »). `djVillePose` ecartait
   les **recrues** (`!a.recrue`) en reposant les acteurs — juste tant qu'une recrue etait
   un dormeur reveille au fond d'un donjon, faux depuis que la troisieme place existe :
   `djTroisPose` pose `recrue: true`, et un dormeur reveille prend la **meme place**
   (`joueur: 3`). Les deux ont exactement la meme forme, et rien ne les distingue.
   Entrer dans la guilde effaçait donc le heros du joueur 3 : son ecran se retrouvait sans
   personnage, et le monde cessait meme de l'attendre (`djPret` n'attend que ceux qui sont
   la). Tous les joueurs suivent desormais, recrue comprise.
   **Et le cas que le filtre protegeait ne peut pas arriver** : on n'entre jamais au bourg
   depuis un etage — `djVilleEntre` (arcade) et `bourg()` (salon) fabriquent un etat NEUF
   avec les deux heros, et `djVillePose` ne revoit ensuite que les acteurs qu'elle a
   elle-meme poses. La seule recrue presente au moment d'un changement de lieu est donc le
   troisieme joueur, ou son Pokemon rendu a la machine quand il s'en va — qui **reste dans
   l'equipe** et doit donc rester sur la place avec elle.
   *Piege de banc au passage* : `djHeros` ne compte que les joueurs 1 et 2, c'est
   `djEquipe` qui porte les trois places (« djEquipe n'est pas djHeros »).
1. **LES INTERIEURS ETAIENT DES PIECES VIDES.** Deux caisses pour cent soixante cases de
   sol nu dans la guilde et le dortoir, contre cent cinquante-deux objets de decor sur la
   place. Cinq meubles neufs (`DJ_VILLE_DECO`) : `b` banc, `u` tapis, `E` etagere,
   `F` foyer, `M` marmite. Le banc et le tapis se marchent dessus, les trois autres
   barrent (`DJ_VILLE_DUR`). Un interieur se reconnait a ses meubles — les murs sont tous
   en pierre.
2. **LES BANCS ETAIENT MORTS.** Le symbole `b` etait dans les plans depuis le premier jour
   du village (deux dans la guilde, deux sur la plage) : `djVillePose` les ramassait dans
   une variable locale **jamais posee sur l'etat**, et personne ne les lisait. On marchait
   sur quatre bancs invisibles. Ils sont du decor (donc dessines) **et** une liste
   (`e.bancs`) : un habitant qui passe dessus **s'y assied** (`DJ_VILLE_ASSIS`, huit crans
   — on s'assied pour rester, pas pour reprendre son souffle). C'est la seule chose au
   village qui donne a une promenade une raison de s'arreter quelque part.
3. **LE BOURG N'EMETTAIT PAS UN SON.** La veille ne surveillait que l'etage, les coups, les
   K.O., les niveaux et l'evolution — or au village `e.etage` vaut 0 et ne change JAMAIS.
   Trois timbres (`porte`, `comptoir`, `dort`) et trois mesures dans `djSonVeille`, avec la
   meme regle que le reste : **inconnu, on note sans sonner**. Les trois memoires partent a
   `null` et non a `''` — une chaine vide est une valeur connue, et arriver au bourg aurait
   fait grincer une porte qu'on n'a pas franchie. Elles valent **en ligne sans une ligne de
   plus** : `lieu`, `heure` et `comptoir` sont trois champs du bulletin.
4. **LA NUIT NE FERMAIT RIEN.** Les comptoirs DISAIENT « l'étal est rangé », « repassez au
   matin » — puis s'ouvraient et servaient quand meme ; trois tenanciers debout a leur etal
   a trois heures du matin ; et deux badauds dedans quelle que soit l'heure, la guilde ne
   dormant jamais. Le **bazar et la poste ferment pour de bon** (`djVilleTenancierLa` ne
   pose plus leur tenancier la nuit), **la guilde dort** (zero badaud dedans la nuit), et
   les deux lignes « nuit » de `djVilleDit` ont disparu avec eux. **Le depot reste** (un
   coffre n'est pas un commerce) et **le maitre reste** : une nuit ou l'on ne pourrait plus
   descendre serait une nuit ou l'on n'a rien a faire — on dormirait pour la passer, ce
   qui n'est pas un choix.
5. **L'HEURE ET LE RITUEL N'ETAIENT JAMAIS ECRITS.** `djVilleDort` posait `sv.heure` et
   `djVilleRituel` `sv.rituel`, et aucun des deux n'appelait `djSauveEcrit` : les deux ne
   survivaient que par accident, au prochain achat. Dormir puis fermer la page, et il
   faisait jour a nouveau — la seule chose qui fasse passer l'heure ne survivait pas a la
   console qu'on referme, et l'appel du matin rejouait.
6. **`djVilleOuvert` EXISTAIT EN DOUBLE.** Les regles en declaraient une (« ce lieu est-il
   ouvert ? »), le rendu une autre (« une fenetre de comptoir est-elle ouverte ? »), et le
   rendu est charge APRES : la premiere etait masquee, inappelable, **des deux cotes du
   reseau**. Personne ne l'appelait, mais qui l'aurait fait aurait recu la reponse a l'autre
   question sans rien pour le lui dire. Elle s'appelle `djLieuOuvert`. **Un nom par
   question.**
7. **LES BADAUDS PARLAIENT DE LA PLACE OU QU'ILS SOIENT.** La liste etait plate : Ecrapince
   disait « Y a du monde sur la place aujourd'hui » depuis le dortoir, Taupiqueur « Je
   surveille l'entree » depuis la plage. Chaque badaud a desormais une phrase **par lieu**
   (`ou`, et `dit` en defaut ; `djVilleMot` choisit). Une phrase qui ne colle pas a
   l'endroit est pire qu'un silence : elle dit que personne n'habite ici.
8. **LE SAC AU BOURG ETAIT UN CUL-DE-SAC.** `djVillePose` vide `e.sac` (ce qu'on porte
   reste a la maison), donc on l'ouvrait sur la place et il annonçait « le sac est vide »
   pendant qu'il debordait au depot. Il montre ce qu'on possede vraiment, **en lecture
   seule**, et le titre dit ou sont les gestes. Piege paye au passage : la ligne qui calcule
   `b.disabled` est **plus bas** dans la boucle et REECRIT tout ce qu'on a pose avant elle.
9. **LE VILLAGE NE GRANDISSAIT QU'UNE FOIS** — la plage, au premier donjon boucle. Grandir
   une seule fois n'est pas grandir : c'est etre livre en deux morceaux. **Le cafe ouvre au
   troisieme** (`DJ_VILLE_CAFE_FINIS`), Spinda derriere son comptoir — c'est lui qui le
   tient dans *Explorateurs* —, et un panneau de la place l'annonce comme il annonce la
   plage.
10. **LA GUILDE N'AVAIT PAS D'ETAGES.** Un et demi : la salle et le dortoir. Elle descend
    maintenant aussi au **refectoire** (la marmite, les tables, six bancs), ou Carillon
    tient la table. **Le bureau du maitre n'est volontairement PAS ajoute** : le comptoir de
    depart est le plus utilise du village, et l'enterrer une piece plus loin se paierait a
    chaque descente.

**LES HOTES, une categorie neuve** (`DJ_VILLE_HOTES`) : ni tenanciers (pas de comptoir, on
ne leur achete rien) ni badauds (ils ne deambulent pas). Ils tiennent un POSTE, ce qui est
la moitie de ce qui fait un lieu. Techniquement des badauds immobiles (`badaud: 1`,
`hote: 1`) : ils ont la bulle et la phrase sans une ligne de code de plus. Leur espece ne
doit pas etre deja dans la rue — le cafe avait Pijako et le refectoire Heliatronc, qui sont
AUSSI des badauds, et l'on tombait sur deux Heliatronc dans la meme piece.

## Dix points : ce qui rend leurs villages VIVANTS

1. **Ce n'est pas une place, c'est un reseau de lieux.** Carrefour → Place du Tresor →
   Guilde → Plage → la falaise ou l'on dort. On passe de l'un a l'autre **par les bords de
   l'ecran**, et chaque lieu a UNE fonction et une ambiance. Vouloir tout tenir sur un
   ecran est ce qui aplatit le notre.
2. **La guilde est un interieur, et il a des etages.** La grille qui identifie a l'entree,
   le rez avec les apprentis, le sous-sol avec le refectoire et le dortoir, le bureau du
   maitre au fond. Y descendre est deja une petite exploration — et c'est le meme moteur
   de carte que le reste.
3. **Des habitants qui ne servent a rien.** Des badauds qui deambulent, se croisent,
   s'arretent. Ils ne vendent rien et ne donnent aucune quete : ils disent une phrase qui
   change selon le chapitre et l'heure. **C'est 80 % de la sensation de vie, et ca ne
   demande aucune mecanique.**
4. **Les boutiques sont des PERSONNES, pas des panneaux.** Les freres Kecleon cote a cote,
   Kangaskhan devant son coffre, Duskull a sa banque. On leur parle, et ils repondent
   **differemment selon ce qu'on apporte** — sac plein, ardoise impayee, premier passage.
5. **L'heure passe.** Jour, soir, nuit : la lumiere change, les habitants rentrent,
   certaines boutiques ferment, la guilde dort. Que le village ne soit PAS le meme a deux
   moments suffit a lui donner une vie propre.
6. **Le tableau des missions est un objet du decor.** Cloue au mur a l'entree de la guilde,
   on se plante devant, et d'autres equipes font la queue. Ce n'est pas un menu qu'on
   ouvre : c'est un endroit ou l'on va.
7. **Un rituel qui revient.** Le matin, tout le monde se range en ligne, Cornebre fait
   l'appel, on crie la devise, chacun part travailler. La repetition EST l'effet : c'est
   elle qui fait exister les journees.
8. **On a un chez-soi.** Une chambre, un lit, une vue. Aucun interet de jeu — on y dort et
   on y parle — et c'est precisement la que se jouent les scenes du soir.
9. **Le village grandit avec l'histoire.** Le cafe ouvre au chapitre 6, le village Shaymin
   au post-game, la carte marque de nouveaux points. Un lieu qui apparait vaut dix lignes
   de dialogue : **on VOIT qu'on a avance.**
10. **Le temps du village n'est pas celui du donjon.** Pas de tour, pas de battement, pas
    de jauge : on marche, on s'arrete, on lit. Notre bourg tourne encore sur l'horloge du
    donjon — c'est ce qui fait qu'on s'y sent *en pause* plutot que *quelque part*.

**Ordre de valeur pour commencer** : **3, 1 et 2** rapportent le plus pour le moins
d'effort — des habitants qui deambulent, un deuxieme lieu atteignable par le bord, puis
l'interieur de la guilde. Les points 5 et 9 ne valent que quand il y a deja du monde a
faire rentrer le soir.

## Vingt-neuf points : comment leur HISTOIRE fonctionne

1. **Le chapitre est l'unite, pas le donjon.** Un chapitre = une scene au village → un
   donjon → un combat ou une revelation → une scene du soir. Le donjon n'est qu'un des
   quatre temps ; chez nous la descente est tout, il manque l'avant et l'apres.
2. **Tout passe par la meme boite de dialogue.** Portrait a gauche, nom, texte page par
   page, on avance en tapant. Aucune cinematique : les scenes sont jouees par des Pokemon
   qui entrent, parlent et sortent sur une carte normale. **On a deja exactement ca**
   (`djBullePose` : pages, portraits, choix) — la brique centrale est ecrite.
3. **Le hub est le theatre.** La Guilde EST le decor narratif : memes lieux, memes PNJ aux
   memes places, et c'est leur dialogue qui change selon l'avancement. Un chapitre doit
   surtout changer **ce que disent les habitants**, pas le decor.
4. **Le rythme est une journee.** Reveil, briefing, travail, repas, nuit — et la nuit porte
   toujours une scene courte : le partenaire doute, le heros reve. C'est ce battement qui
   donne l'impression d'une vie, pas la longueur du texte.
5. **Le heros est muet, le partenaire parle.** Toute l'emotion passe par le second
   personnage. Chez nous, le partenaire narratif doit etre **le Pokemon de la place 2**,
   quel que soit qui le tient (un joueur, le clavier, la machine).
6. **La progression est UNE seule variable.** Un numero de chapitre, et tout en decoule :
   dialogues, lieux ouverts, donjons accessibles. Rien n'est debloque separement. Chez
   nous : un champ dans la sauvegarde, a cote du palier — et qui traverse `sauvePropre`
   du salon, sinon la premiere partie en ligne l'efface.
7. **Les donjons d'histoire sont scenarises, pas aleatoires.** Meme generateur, mais
   longueur fixe, gardien impose, equipe imposee (pas de recrutement pendant l'histoire),
   et une scene obligatoire a l'arrivee. C'est exactement notre arene : il suffit que le
   chapitre dise QUI y attend.
8. **Echouer ne fait pas reculer l'histoire.** On perd l'argent et le sac, on rentre au
   village, le chapitre reste au meme point. C'est deja notre regle de chute : compatible
   telle quelle.
9. **Les missions optionnelles vivent A COTE.** Le tableau tourne en parallele et sert a
   monter de niveau entre deux chapitres. Il ne faut surtout pas les melanger : l'histoire
   ne se prend pas au tableau.
10. **Les scenes sont des DONNEES, pas du code.** Un chapitre est une liste de pas :
    « parler, deplacer tel PNJ, ouvrir tel donjon, attendre la victoire, parler ». Ecrit
    comme une table lisible (un fichier par chapitre), on en ajoute dix sans toucher au
    moteur — et le salon les joue sans une ligne de reseau en plus, puisque la bulle voyage
    deja dans le bulletin.

**Les dix-neuf suivants** ont ete releves le 2 octobre 2026 en relisant l'histoire des **cinq**
jeux — *Red/Blue Rescue Team* et son remake *DX*, *Explorers of Time/Darkness/Sky*, la
trilogie WiiWare *Adventure Squad*, *Gates to Infinity*, *Super Mystery Dungeon*. Les dix
premiers disent comment une histoire est MONTEE ; ceux-la disent ce qu'elle RACONTE, et
c'est la qu'est la matiere.

11. **Le heros est un humain, et il l'a oublie.** L'enigme de fond n'est pas la menace,
    c'est « qui suis-je » — et les quatre jeux principaux la gardent fermee jusqu'aux
    trois quarts. Une histoire de Donjon Mystere a DEUX fils : le monde, et toi.
12. **Le vrai coupable n'est jamais celui qu'on poursuit.** Les cinq jeux ont la meme
    bascule a mi-parcours : celui qu'on chassait avait raison, et celui qui nous aidait
    ment. C'est le moteur du milieu de jeu, et ca ne coute pas une mecanique — seulement
    l'ordre dans lequel on apprend les choses.
13. **Le monde est MALADE avant d'etre menace.** Catastrophes naturelles, temps qui
    s'arrete, Pokemon changes en pierre : la crise se voit dans le decor et dans la
    meteo bien avant qu'on sache d'ou elle vient. Chez nous la meteo existe deja
    (objectif 5) — c'est elle qui doit porter le chapitre, gratuitement.
14. **La ville se retourne contre le heros.** Au milieu du jeu on est accuse, chasse,
    ou soupconne ; le hub ne change pas de decor, il change de TON. C'est le meilleur
    rendement de toute la liste : les memes PNJ, aux memes places, avec d'autres
    phrases.
15. **La trahison vient d'un familier, jamais d'un inconnu.** Celui qui heberge, celui
    qui guide, celui qui a confie la mission. Un monstre inconnu ne trahit personne —
    il faut avoir dormi chez lui.
16. **La recompense d'un chapitre est un LIEU.** Pas un objet, pas un niveau : un
    endroit nouveau sur la carte, ou une boutique qui ouvre. On VOIT qu'on a avance, et
    c'est ce que notre plage (`portes.P.ouvert`) fait deja une fois.
17. **La fin separe.** Les quatre jeux principaux se terminent par une disparition — le
    heros s'efface du monde qu'il vient de sauver, ou c'est le partenaire qui part. Un
    Donjon Mystere ne finit pas sur une victoire, il finit sur une perte.
18. **Et l'apres-generique la defait.** Le heros revient, ramene par le dieu qu'il a
    aide ou par le voeu du partenaire. La vraie fin est APRES le generique : il faut
    donc que notre mode histoire sache qu'il reste quelque chose a jouer quand il
    s'arrete.
19. **Le post-game est un deuxieme jeu, plus dur que le premier.** Et il est plus long.
    L'histoire est la porte, pas le batiment : vingt chapitres pour vingt-cinq heures,
    puis cent heures de donjons. Notre donjon est deja le batiment — l'histoire lui
    manque, pas l'inverse.
20. **On joue quelqu'un d'autre.** Les Episodes Speciaux de *Sky* donnent la main a un
    PNJ — l'apprenti timide, le maitre de la guilde enfant, le rival — avec son equipe
    et son donjon. Meme moteur, autre point de vue : c'est la facon la moins chere de
    rendre un habitant reel, et chez nous le choix d'equipe le permet deja.
21. **Le rival de la guilde est un lache, pas une menace.** Il revient trois ou quatre
    fois, triche, perd, et fait rire. Sans lui, la montee vers le dieu n'a aucun palier
    comique — et c'est ce qui la rend supportable.
22. **La legende est racontee avant d'etre vecue.** Un conte, une fresque, un vieux qui
    raconte : on apprend la prophetie au tiers du jeu et on la traverse a la fin. Le
    plaisir n'est pas la surprise, c'est la RECONNAISSANCE.
23. **Le reve est le seul canal surnaturel.** Visions, cauchemars, souvenirs qui
    reviennent par morceaux : c'est par le sommeil que le heros apprend ce qu'aucun PNJ
    ne peut lui dire. Chez nous on dort deja au dortoir (`djVilleDort`) — le reve a sa
    place toute faite.
24. **Un objet du premier chapitre ouvre le dernier donjon.** Le caillou sans valeur
    ramasse a la plage, l'echarpe qu'on porte depuis le debut. Poser l'objet de la fin
    dans la premiere scene coute une ligne et paye vingt heures plus tard.
25. **Tous les dieux ne se combattent pas.** Certains reparent, certains donnent, l'un
    se rachete. Le pantheon n'est pas une rangee de boss : un dieu qui AIDE vaut autant
    qu'un dieu qu'on abat, et il coute moins cher a ecrire.
26. **Il y a un donjon qu'on doit PERDRE.** Une fuite, une capture, un combat ou le jeu
    triche. C'est le moment dont tout le monde se souvient — et chez nous la regle de
    chute (objectif 10) sait deja faire rentrer au village les mains vides.
27. **Quelque part, le monde est fige.** Un lieu ou le temps s'est arrete, ou tout est
    de pierre : on y va, on en revient, et l'on sait desormais ce qu'on risque. Montrer
    la fin du monde une fois vaut mieux que la raconter dix fois.
28. **Le dialogue des habitants EST le journal du jeu.** Ils annoncent la rumeur avant
    l'evenement et la commentent apres. Un chapitre ne doit pas d'abord changer le
    decor : il doit changer ce que les badauds disent.
29. **Le ton est leger jusqu'a ce qu'il ne le soit plus.** Les WiiWare tiennent toute
    une histoire sur une dispute autour d'un chocolat ; les gros jeux ouvrent pareil,
    sur des querelles de village, et c'est ce contraste qui rend la suite grave. Ne pas
    commencer serieux.

Deux contraintes qui etaient a garder en tete, et qui sont levees : il n'y a **pas de
cartouche d'histoire** — elle a existe une matinee le 5 octobre 2026 et c'etait une erreur
(voir l'en-tete), l'histoire est une couche du jeu unique ; et le jeu **a deux**, qu'on
croyait etre le point dur, n'a rien coute : la bulle voyageait deja dans le bulletin, et
une scene qui attend une reponse sait deja dire QUI repond (`choix.joueur`).

## L'equipe d'histoire est IMPOSEE (decide le 2 octobre 2026)

**Dans un donjon d'histoire, on joue les trois heros, et eux seuls** :

| place | qui | pourquoi lui |
|---|---|---|
| J1 | **Carapuce** | le pilote (voir [`personnages.md`](personnages.md)) |
| J2 | **Wushours** | c'est le nom du jeu ; **Shifours** est ce qu'il devient |
| J3 | **Goinfrex** | deja impose partout ailleurs par `DJ_TROIS` |

**Les Pokemon recrutes ne servent QUE dans un donjon refait sans objectif d'histoire.**
Un chapitre ne peut pas etre joue par une equipe inconnue : c'est le point 5 de la liste
(le partenaire porte toute l'emotion, donc il faut savoir QUI il est), et c'est aussi la
seule facon de regler la difficulte d'un chapitre — on ne calibre pas un combat contre
une equipe qu'on ne connait pas. Consequence directe : **pas de recrutement pendant une
descente d'histoire**, donc **le dormeur n'y nait pas**. Il occuperait la troisieme
place, qui appartient a Goinfrex.

**Le declencheur n'est pas « la premiere fois qu'on y va ».** La question se pose
naturellement, et la reponse est non : on peut **tomber** au fond d'un donjon d'histoire,
et la regle de chute (objectif 10) nous renvoie au village les mains vides. Avec « la
premiere visite » pour critere, la deuxieme tentative — celle qui compte, celle ou l'on a
appris le donjon — se ferait avec les recrues, et l'equipe imposee s'evaporerait
exactement au moment ou elle sert. Le bon critere est l'**objectif** :

> un donjon est un donjon d'histoire **tant que le chapitre qui l'a ouvert n'est pas
> boucle**. Une fois le chapitre fini, on y redescend librement, equipe complete et
> recrues comprises.

C'est aussi ce qui rend la regle lisible pour le joueur : ce n'est pas le donjon qui est
ferme, c'est **la mission** qui impose son equipage.

**Attention, ca vient de bouger** : la troisieme place etait tenue d'office par Goinfrex
(`DJ_TROIS`), elle est **libre depuis le 2 octobre 2026** — l'ecran de selection a trois
vedettes (`DJ_PLACES`, `DJ_CHOIX`) et `DJ_TROIS` n'est plus qu'un defaut. L'imposition
doit donc etre portee par le **mode**, pour les trois places a la fois, et non par une
constante. Ce qui manque tient en un drapeau sur la descente — « celle-ci sert un
chapitre » — lu par la grille de choix des heros, par le dormeur, et par rien d'autre.

## Le moteur d'histoire, ce qui est code (5 octobre 2026 — objectif 45)

Les huit manques releves le 2 octobre sont corriges. Tout tient dans **un fichier neuf**,
`public/jeu/donjon-histoire.js`, plus une poignee d'accroches dans les fichiers qui
existaient. Les controles qui le gardent : `test/arcade.js` (section « L'HISTOIRE,
CHAPITRE PAR CHAPITRE ») et `test/duo.js` (section « L'HISTOIRE SE JOUE AUSSI EN LIGNE »).

### Un seul jeu, deux cartouches, une progression

**Le rayon n'a que deux lanceurs** : *Final* (en ligne, par le salon) et *Donjon Mystere*
(l'onglet, a deux sur un ecran). L'histoire est dans les deux, et elle n'a pas de
cartouche : la **mission du chapitre est la premiere ligne du comptoir de la guilde**
(`djDepartHistoire`), juste au-dessus des explorations ouvertes. C'est exactement ou l'on
va chercher « qu'est-ce que je fais maintenant », et ca dit au passage la bonne chose :
les missions du tableau vivent **a cote** de l'histoire (point 9), pas a sa place.

**Ce qui lie les deux cartouches n'est pas un mecanisme, c'est un fichier.** `chapitre` et
`chapPas` vivent dans `donjon-sauve.json` — le MEME que le palier, l'equipe et le sac, lu
par l'arcade via `GET/POST /api/dj/sauve` et par le salon directement. Une scene jouee a
deux avance donc l'histoire de l'iPad, et l'inverse. Il n'y a **aucun code de
synchronisation** et il n'en faut pas : c'est la meme decision qui fait que le bourg est
un etage comme un autre.

**Et il n'y a qu'une horloge a la fois.** Le moteur de scenes est pousse par la veille du
village : `djVilleVeille` a l'arcade (`donjon-ecran.js`), `villeVie` au salon
(`lib/duo.js`, un cran toutes les 400 ms depuis `bin/duo.js`). Les deux ne tournent jamais
ensemble — l'arcade ne charge pas le salon, et le salon ne charge pas `donjon-ecran.js`.
C'est la **meme structure** qui garantit deja qu'un badaud ne fait pas deux pas par tour,
et c'est elle qui garantit ici qu'une replique ne se pose pas deux fois.

**Le salon n'a pas une ligne d'histoire a lui** : `charge()` ajoute
`donjon-histoire.js` a son `vm` (a cote des regles et du rendu), `resume()` porte les deux
entiers du chapitre pour que l'ecran de l'ami affiche la meme mission, et `nouvelle()`
accepte `etages` / `gardien` / `histoire`. Les regles, elles, sont les memes des deux
cotes — `djBoss`, `djPose` et `djSolde` n'ont pas ete dupliques.

### Ce que le moteur apporte

- **UNE SEULE VARIABLE DE PROGRESSION** (point 6), `chapitre`, a cote du palier. Elle est
  dans les **deux** sauvegardes neuves (`djSauveNeuve`, `sauveNeuve`) et relue des deux
  cotes (`djSauveDe`, `sauvePropre`) : la lecon qui a coute quatre fois — missions, sac,
  heure, lettres — ne se repaie pas une cinquieme. `chapPas` l'accompagne et **n'est pas
  une seconde progression** : c'est le curseur de REPRISE dans le chapitre en cours, pour
  qu'une console refermee au milieu d'une scene ne rejoue pas le briefing du matin.
  L'arcade borne `chapitre` au dernier chapitre ECRIT (`djChapMax`), le salon a 40 — il ne
  tient pas la table, et `sauvePropre` tourne **avant** que le `vm` des regles existe,
  exactement comme pour les tailles du sac.
- **LES SCENES SONT DES DONNEES** (point 10) : `DJ_CHAPITRES`, une liste de pas par
  chapitre. Un verbe de plus se pose ici et nulle part ailleurs.
- **LE PAS ATTEND SON LIEU, et c'est tout le mecanisme.** Un pas porte `ou: 'guilde'` et
  ne se joue que lorsqu'on y est : « va voir le maitre » n'a donc besoin d'aucune fleche,
  d'aucun marqueur et d'aucune quete — le joueur marche, et la scene est la quand il
  arrive. `heure: 'nuit'` fait de meme pour la scene du soir, et la seule chose qui fasse
  tomber la nuit est d'aller DORMIR : le chapitre se ferme par un geste que personne n'a
  eu besoin d'annoncer.
- **TOUT PASSE PAR LA BOITE QUI EXISTAIT** (point 2). Les repliques d'un pas partent d'un
  coup dans `djBullePose`, qui a deja une file : elle les sert l'une apres l'autre, et
  c'est le joueur qui avance a son rythme. Rien n'a ete ecrit cote dialogue — et comme la
  bulle VOYAGE deja dans le bulletin, le jeu a deux n'a rien coute.
- **DES DIDASCALIES, ET ELLES NE SONT PAS UN ORNEMENT** (5 octobre 2026). Une ligne de pas
  est soit `{ qui, texte }` — une REPLIQUE, avec nom et portrait — soit `{ scene }` — une
  DIDASCALIE : personne ne parle, et la bulle passe en italique sur une encre plus froide
  (`#djBulle.nu .txt`, dans `donjon.css` ; la classe `.nu` existait deja et ne faisait que
  masquer la languette du nom).
  **Le defaut qu'elles corrigent, signale par Antoine** : « dans la scene d'ouverture on
  n'a pas compris direct que le Rattata prenait la plaque ». Et pour cause — le vol
  n'etait raconte NULLE PART. La scene s'ouvrait sur « Merci ! » et il fallait le deviner.
  Une scene sans narration ne peut dire que ce que les personnages DISENT, or ce qui
  ARRIVE, personne ne le dit : c'est la limite du dialogue pur, pas un oubli d'ecriture.
  Le vol se raconte donc en trois temps — l'ombre qui file, la patte vide, la fuite avec
  la plaque entre les dents — et le « Merci ! » n'arrive qu'apres, comme une insulte.
  **Trois emplois, et il n'y en a pas d'autre** : ce qu'on VOIT (un geste, une entree, une
  fuite), ce qui a CHANGE hors champ (« le chapardeur a lache la plaque et file »), et
  **OU ALLER ensuite** — « la guilde, c'est le grand batiment rose », « le dortoir est
  dans la guilde, en bas ». Ce dernier est le seul guidage de tout le mode, et une phrase
  de decor vaut mieux qu'une fleche : on la lit comme un indice, pas comme une consigne.
  **Chaque scene en porte au moins une** (le banc le verifie), et aucune ne depasse
  90 caracteres : ce sont elles qui invitent le plus a expliquer, et c'est justement ce
  qu'il ne faut pas en faire.
- **LE GARDIEN EST NOMME PAR LE CHAPITRE**, et c'etait la seule piece qui manquait a
  l'echelle des mechants. Son `niveau` est un **ECART sur l'equipe**, jamais un niveau
  absolu : au chapitre 1 il vaut **-1**, donc le chapardeur est EN DESSOUS de nous — ce
  qu'aucune descente ordinaire ne fait jamais (`djBossForce` donne +2 a +6). Un chiffre
  absolu aurait ete juste au chapitre 1 et faux des qu'on redescend le meme donjon monte.
- **L'EQUIPAGE EST IMPOSE PAR LA MISSION, PAS PAR LE DONJON.** On compose son equipe comme
  d'habitude, on arrive au bourg avec elle, et c'est le bouton PARTIR de la ligne du
  chapitre qui appelle les trois heros (`djHistoireCasting` a l'arcade, le meme trio cote
  salon). C'est la formulation exacte de la decision du 2 octobre : « ce n'est pas le
  donjon qui est ferme, c'est la MISSION qui impose son equipage ». Le drapeau vit sur la
  **descente** (`e.histoire`) : chapitre boucle, on redescend le meme donjon librement,
  recrues comprises. Trois regles le lisent et rien d'autre — le dormeur (qui ne nait pas,
  la troisieme place etant a Goinfrex), `djBoss`, et `djSolde`.
- **L'INSCRIPTION DES TROIS HEROS DANS LA POCHE VIT DANS LES REGLES** (`djHistoirePoche`)
  et non dans l'ecran : les deux cartouches en ont besoin. Ecrite une seule fois a
  l'arcade, elle aurait donne un Carapuce de niveau 5 en local et de niveau 10 en ligne (le
  defaut du salon), sur la MEME sauvegarde.
- **UNE DESCENTE DE CHAPITRE GARDE CE QU'ELLE GAGNE, ET POUSSE LE PALIER COMME LES
  AUTRES.** La question laissee ouverte (« l'histoire doit-elle faire monter l'equipe ? »)
  se repond d'elle-meme des lors qu'il n'y a qu'un jeu : oui. Les quatre vrais jeux disent
  la meme chose — c'est dans l'histoire qu'on prend ses premiers niveaux. Le palier a ete
  garde a part le temps d'une matinee, et c'etait l'erreur en petit : on aurait debloque
  la suite d'un mode en jouant l'autre. `finis` monte aussi, donc **le village grandit avec
  l'histoire** (point 16) sans une ligne de plus.
- **LES TROIS VOIX SONT BRANCHEES** (`DJ_VOIX`, douze repliques chacun) et le chapitre 1
  les fait entendre l'une apres l'autre dans leur ordre naturel — Carapuce se vante,
  Wushours rectifie, Goinfrex desamorce. Une replique se tire **sans hasard**
  (`djVoixReplique(espece, n)`) : la meme entree rend la meme phrase, et c'est la condition
  pour que les deux ecrans d'une partie a deux entendent la meme chose.
- **LA CARTOUCHE PORTE LES DEUX PROGRESSIONS** sous son nom : le chapitre ou l'on en est,
  et le palier. Ce sont les deux seules choses qu'on veuille savoir avant de reprendre, et
  c'est ce qui remplace la seconde cartouche.

### Huit pieges payes en l'ecrivant

- **UN CHAPITRE SANS PAS `fin` NE SE BOUCLE JAMAIS**, et le curseur doit passer DERRIERE
  le dernier pas, pas dessus. Pose sur le `fin` lui-meme, l'etat se declarait « pas fini »
  (`fini` compare le curseur a la longueur) et le comptoir cherchait indefiniment une
  scene a jouer. Un chapitre est fini quand il ne reste rien, pas quand il reste sa
  derniere ligne.
- **L'APPEL DU MATIN PASSE AVANT LA SCENE.** `djVilleRituel` pose sa bulle en entrant a la
  guilde de jour : le monde est donc arrete, et `djHistoirePret` doit refuser — une scene
  posee par-dessus ferait parler trois Pokemon derriere une fenetre que personne ne
  regarde. C'est `djGele` qui repond a cette question pour tout le reste du jeu, on lui
  demande plutot que de la reposer.
- **UN PAS `donjon` NE SE JOUE PAS AU VILLAGE.** Sans ce garde, la scene du village posait
  zero bulle et avancait le curseur quand meme : le chapitre sautait sa propre descente en
  traversant la place.
- **UNE SCENE EN COURS EMPECHE DE PARTIR EN EXPLORATION**, et c'est le bon comportement
  (on ne part pas au milieu d'une phrase) : `/api/hub {quoi:'part'}` sort sur `DUO.gele`.
  Mais ca se paie au banc — six controles de `test/duo.js` sont devenus rouges d'un coup
  le 5 octobre, sur un jeu parfaitement juste, parce que leurs sauvegardes d'essai ne
  disaient rien du chapitre (donc « chapitre 1, scene d'ouverture »). Une fixture de banc
  qui ne veut pas d'histoire doit l'ecrire : `chapitre: 1, chapPas: 999` dit « plus rien a
  jouer » sans nommer un numero de pas qui vieillirait au chapitre suivant.
- **`DJ_BULLE_DELAI` VAUT UNE MINUTE**, et c'est un filet, pas un rythme : le texte
  n'avance tout seul que si personne ne touche l'ecran. Un banc qui ATTEND la suite d'une
  scene attendra donc en vain — il faut taper (`POST /api/bulle`). Et un banc qui s'arrete
  au premier silence ne lit que la premiere scene : le pas suivant ne part qu'au prochain
  cran de l'horloge du village.
- **`ok()` N'A PAS LA MEME SIGNATURE DANS LES DEUX BANCS.** A l'arcade c'est
  `ok(titre, ce_qu_on_affiche, booleen)` ; dans `test/duo.js` c'est
  `ok(titre, obtenu, attendu)` — et avec un seul argument, un simple test de verite.
  Ecrire l'un dans l'autre compare une phrase a un booleen, donc echoue toujours.
- **UNE SCENE QUI S'OUVRE SUR SA DIDASCALIE CASSE TOUT BANC QUI LIT `bulle.nom`.** La
  premiere bulle d'un pas n'est plus une replique : son `nom` est vide, par construction.
  Deux controles qui cherchaient « WIGGLYTUFF » ou « CARAPUCE » au premier plan sont
  devenus rouges d'un coup. On lit donc le nom dans la FILE (`bulle` + `bulleFile`), pas
  dans la bulle affichee — c'est la forme de toutes les scenes depuis : le decor d'abord,
  la replique apres.
- **UN SALON DE BANC QUI FUIT FAIT ROUGIR LE BANC SUIVANT.** Un `bin/duo.js --port 8794`
  reste vivant apres un lancement interrompu, et le banc d'apres mesure SON etat : palier
  6 la ou la fixture dit 3, « le second salon demarre — jamais arrive ». Verifier avant de
  soupconner le code : `pgrep -af "[d]uo.js"`, et ne tuer que les `--port` (le salon de
  production n'en a pas).

### Ce qui reste du plan

Les chapitres **2 a 20**, et c'est maintenant de l'ecriture : le moteur ne demande plus
rien. Plus deux chantiers :

1. **une question dans une scene** : `djBulleRepond` depose deja la reponse dans
   `e.bulleRep`, et `choix.joueur` dit QUI repond — le point dur du jeu a deux est resolu
   depuis longtemps. Aucun pas ne la lit encore. C'est la brique du point 5 (le partenaire
   porte l'emotion) et elle coute un verbe ;
2. **ce que les habitants DISENT selon le chapitre** (points 3 et 28 — « le dialogue des
   habitants EST le journal du jeu »). C'est le meilleur rendement de toute la liste : les
   memes PNJ, aux memes places, avec d'autres phrases. `djVilleMot` est le seul endroit a
   toucher.

### La fiche de quete, dans les REGLAGES (7 octobre 2026)

Antoine : « code dans les settings un endroit pour voir la mission histoire en cours et ce
qu'on doit faire si on a oublie ». La demande est juste et le manque etait reel : **la
seule aide a la navigation de toute l'histoire** etait une ligne au comptoir de la guilde.
Trois defauts, cumules :

- il faut **traverser le bourg** pour la lire ;
- elle **n'existe pas sous terre** ;
- au pas d'une scene elle dit « **Rien a explorer pour l'instant** » — soit l'inverse du
  renseignement qu'on vient chercher.

Reposer la console deux jours, revenir, et plus rien ne disait pourquoi la place etait
muette.

**`djHistoireConsigne(sv)` est une REGLE, pas un dessin.** On lui donne la sauvegarde,
elle rend `{n, titre, pas, total, quoi, rappel}` — des chaines, aucun global lu. C'est la
discipline de la maison (`djHubAchete`, `djMissionPrend`) et c'est ce qui la rend mesurable
au banc sans ouvrir un menu. Quatre sortes de pas, quatre consignes :

| le pas en cours | ce que `quoi` dit |
|---|---|
| une **scene** (`ou`) | « Va dans le dortoir : la scene s'y joue. » |
| une scene a une **heure** (`heure`) | « … Il faut qu'il fasse nuit : dors 2 fois dans un lit. » |
| une **descente** (`donjon`) | « Descends dans la Foret de Jade — 3 etages. Le depart se prend a la guilde, et l'equipage est impose. » |
| `fin`, ou chapitre **boucle** | « Le chapitre se termine : rentre au bourg. » / « Chapitre termine. La suite n'est pas encore ecrite. » |

**L'HEURE EST LE PIEGE DU CHAPITRE 1, et il n'etait dit nulle part.** Le dernier pas attend
la nuit (`{ou:'dortoir', heure:'nuit'}`) ; rien a l'ecran ne l'expliquait, et l'on fait
trois fois le tour du dortoir en croyant que le jeu est casse. **Dormir est la seule chose
qui fasse passer l'heure** (`djVilleDort`) — on dit donc COMBIEN de fois, et le compte est
un **modulo** sur `DJ_VILLE_HEURES` : de « jour » a « nuit » il y a deux sommeils, et de
« nuit » a « soir » il y en a deux aussi, pas moins un.

**`rappel` est la moitie de la demande** (« si on a oublie ») : la **derniere didascalie
deja jouee**, remontee depuis le pas franchi le plus recent. Une replique ne fait pas un
rappel — « Le chapardeur a lache la plaque et file » remet le monde en memoire, « Elle est
rayee. C'est encore mieux. » ne remet rien. Au premier pas il n'y a rien a rappeler et la
ligne **n'est pas posee** : une citation vide se lit comme un texte qui n'a pas charge.

**POURQUOI LES REGLAGES et non un onglet de plus** : c'est le seul panneau qu'on ouvre
quand on ne sait plus quoi faire, et les trois onglets du menu sont une rangee de boutons
qui tient tout juste au petit cran de l'arcade. Un quatrieme les rendrait illisibles pour
une fiche qu'on lit deux fois par partie.

**ELLE EST LA DES DEUX COTES sans une ligne de reseau** : `djMenuHistoire` vit dans
`donjon-rendu.js`, et `djHubSauve` rend la sauvegarde de l'arcade ou le resume du salon.
Un sixieme champ a du etre ajoute a ce resume — **`heure`** — pour la meme raison que les
cinq precedents : un panneau le LIT. Sans lui la fiche annoncait « dors 2 fois » a
quelqu'un pour qui la nuit etait deja tombee. C'est la **sixieme fois** que ce resume est
complete apres coup ; la regle tient toujours : *tout ce qu'un panneau lit doit y figurer.*

**Deux faux rouges payes au banc**, et ils valent d'etre connus :

- `... et le panneau pose bien une ligne par reglage` comptait **tous** les enfants de
  `#djMenuC` : la fiche en ajoutait un, d'ou « 6 lignes pour 5 reglages » sur un panneau
  juste. Il ne compte plus que les `.lig` ;
- `aucun reglage ici` s'ecrivait **sous la fiche** chez l'ami (qui a trois reglages, mais
  la liste peut etre vide) : annoncer le vide sous un texte qu'on vient de lire se lit comme
  une panne. Le message ne sort plus que si le panneau est reellement vide.

Verifie sur les **vraies pages** (`bin/clic.js`, pas le faux DOM) : l'arcade au premier pas
(« Va sur la place : la scene s'y joue. », sans rappel) et le salon au pas du dortoir en
plein jour (« dors 2 fois dans un lit », avec la didascalie du dortoir en rappel).

## LES VINGT CHAPITRES SONT ECRITS (8 octobre 2026)

Antoine : « go, ecris tous les chapitres, au moins 20x ce que j'ai fait jusqu'a present ».
Le chapitre 1 faisait 44 lignes ; l'histoire en fait **886**, en **20 chapitres** et
**146 pas**, soit **20,14 fois** le premier. Le moteur n'a pas bouge d'une ligne — c'est
exactement ce que la section precedente annoncait : « les chapitres 2 a 20, et c'est
maintenant de l'ecriture ».

### La carte des vingt chapitres

Un chapitre = une scene de briefing, une complication, **une** descente, le retour, une
scene du soir ou de nuit, un `fin`. Le palier du donjon **croit de 1 a 20** — c'est la
seule mesure objective de l'enjeu, et le banc la garde.

| ch | titre | palier | gardien | cran |
|---|---|---|---|---|
| 1 | La plaque numero 14 | 1 | RATTATA −1 ×1 | chapardeur |
| 2 | Les provisions du refectoire | 2 | NOSFERAPTI −1 ×1 | chapardeur |
| 3 | L'affiche du marais | 3 | SOPORIFIK +2 | hors-la-loi |
| 4 | Celui qui tenait le mont | 4 | MACHOPEUR +2 ×1 | hors-la-loi |
| 5 | La Team Moufflair | 5 | MOUFFLAIR +3 ×2 | bande rivale |
| 6 | La fresque d'Alpha | 6 | SPIRITOMB +4 ×2 | bete du lieu |
| 7 | Le froid qui n'etait pas prevu | 7 | ARTIKODIN +4 | bete du lieu |
| 8 | La centrale qui s'est rallumee | 8 | ELECSPRINT +4 ×2 | bete du lieu |
| 9 | Le retour de Moufflair | 9 | MOUFFLAIR +3 ×2 | bande rivale |
| 10 | Le sommet du Pilier | 10 | CORBOSS +4 ×2 | bete du lieu |
| 11 | Celui qui annonce | 11 | ABSOL +4 | bete du lieu |
| 12 | Le bourg se retourne | 12 | CHAFFREUX +4 ×2 | bete du lieu |
| 13 | Ce que Cradopaud a dit | 13 | COATOX +4 ×2 | bande rivale |
| 14 | Le monde fige | 14 | METALOSSE +4 ×2 | bete du lieu |
| 15 | Tutetekri | 15 | TUTETEKRI +6 ×4 | **rival** |
| 16 | Ce qu'Absol savait | 16 | NEITRAM +5 ×2 | bete du lieu |
| 17 | La trahison de Trousselin | 17 | TUTETEKRI +6 ×4 | **rival** |
| 18 | Le choix de Tutetekri | 18 | GOLEMASTOC +5 ×3 | rival |
| 19 | Dialga | 19 | DIALGA +6 | **dieu** |
| 20 | Le passager | 20 | RAYQUAZA +6 | **dieu** |

### Le fil, et il etait deja dans la fiche du Pokemon

**La reponse au point 11 — « le heros est un humain, et il l'a oublie » — n'a pas ete
inventee : elle est dans le Pokedex de Motorizard**, releve dans `personnages.md` le
2 octobre 2026. Trois lignes officielles, et elles font l'histoire entiere :

- il **porte quelqu'un sur son dos depuis dix mille ans**, et *des fresques l'attestent* ;
- il court a 120 km/h **avec un passager** ;
- **la chaleur de son passager le rechauffe et lui donne de l'energie**.

La fiche appelait la troisieme « la plus precieuse » : *un bon pilote ne dirige pas sa
monture, il la RECHAUFFE*. Le passager, c'est **la main qui tient la console**. Carapuce
parle de courses depuis le premier matin sans savoir qu'il parle de nous ; au chapitre 20
il s'adresse directement a l'ecran, et c'est la seule fois du jeu. Point 17 — « un Donjon
Mystere ne finit pas sur une victoire, il finit sur une perte » : celui qui part, c'est le
joueur.

**La plaque numero 14 ouvre la derniere porte** (point 24 : « poser l'objet de la fin dans
la premiere scene coute une ligne et paye vingt heures plus tard »). Elle ne sert a rien
pendant neuf chapitres ; elle **tiedit** au chapitre 10, elle **brule** au 15, elle
**sonne** au 18 quand Tutetekri rend la seconde moitie, et elle franchit l'arche au 20. On
a juste ecrit « une plaque de metal avec un 14 » le premier matin.

**Qui trahit** (points 12 et 15) : **Trousselin**, le secretaire qui donne les consignes
depuis le chapitre 2, note les sorties, paie Moufflair, et **dort dans la meme rangee de
lits**. Chacune de ses mesquineries des quinze premiers chapitres etait une preparation —
aucune n'etait un indice gratuit. Et **Tutetekri, celui qu'on poursuit, avait raison** : il
empechait le retour du passager parce que le retour casse un monde arrange autour de son
absence. Il avait tort sur un seul point, et il le dit : il n'avait jamais demande leur
avis.

### Le traitre et le rival ont change de visage (8 octobre 2026)

Antoine : « modifie qui est le traitre et qui fait le role de Noctunoir, je ne veux pas
connaitre les poke ». **Les deux roles etaient recopies d'*Explorers of Sky* trait pour
trait** — un Pijako secretaire de guilde qui note les sorties, un Noctunoir a +6 avec quatre
Sableye d'escorte. Quiconque a joue ce jeu-la reconnaissait la bascule du point 12 **avant
qu'elle arrive**, et un retournement devine n'en est plus un. L'hommage etait sympathique
dans les PNJ de fond ; sur les deux roles qui portent toute la seconde moitie, c'etait une
fuite.

**Ce qui a change, et ce qui n'a pas bouge** : les chiffres du releve sont intacts — +6 et
quatre d'escorte pour le rival, +5 et trois pour la derniere marche. Seuls les visages sont
neufs, et ils ont ete choisis pour **dire quelque chose que les anciens ne disaient pas** :

- le secretaire est un **Trousselin** (`klefki`), Pokemon Porte-cles. Tout le motif de la
  cle devient litteral : le tiroir ferme a cle du chapitre 6, la cle posee au milieu de la
  table au 17, celle que Grodoudou garde dans sa patte au 18, celle qu'on leur donne au 19
  alors qu'il n'y a plus rien dedans. Il ne **detient** plus un secret, il **est** le
  trousseau. Et un trousseau qui tremble TINTE — ce qui s'entend d'un bout de la salle ;
- celui qui tenait le role de Noctunoir est un **Tutetekri** (`runerigus`), Pokemon Tombeau :
  un bloc de pierre **peinte**. Celui qui cachait la fresque depuis dix mille ans EN EST
  une. Il ne « disparait » plus, il **s'efface comme une peinture qu'on lave** ;
- son escorte n'est plus faite de farceurs qui sourient mais de **Gringolem** (`golett`),
  des automates anciens : ils n'attendent pas, ils executent, et ils n'ont pas de regard. Et
  le gardien du chapitre 18 est devenu leur **grand frere evolue** (`golurk`) — l'ancien
  n'avait aucun lien avec eux, et l'on ne gagne rien a changer un visage si le suivant ne
  raconte pas d'ou il sort.

Les quatre especes ont ete verifiees avant d'etre ecrites : presentes dans le releve du
monde (donc un nom francais et une fiche), **sprite et portrait de bulle a 200** sur
`/api/pmd/f/sprite/<n>/AnimData.xml` et `/api/pmd/f/portrait/<n>/Normal.png`. Une espece
sans portrait affiche une bulle sans visage, et on ne s'en apercoit qu'en jouant la scene.

Reste un emprunt assume au chapitre 3 (le faux guide qui propose des raccourcis) : il est
cite comme tel dans son commentaire, il ne porte aucun retournement, et c'est un **type** de
mechant plutot qu'un personnage.

### Cinq decisions prises en ecrivant, et pourquoi

1. **LE POINT 26 EST SERVI PAR LE RECIT, PAS PAR LA MECANIQUE.** « Il y a un donjon qu'on
   doit PERDRE. » Le moteur ne sait pas faire echouer une descente reussie —
   `djHistoireAvance` franchit le pas quand le donjon est boucle — et il n'a pas a
   l'apprendre pour ca. Au chapitre 5 on descend, **on gagne en bas**, et la Team Moufflair
   a signe le rapport pendant ce temps-la. La defaite est au tableau, pas au fond. C'est la
   seule facon honnete de servir le point sans mentir au joueur sur ce qu'il vient de
   reussir.
2. **LA SCENE DE NUIT EST POSEE UNE FOIS SUR DEUX.** Le point 4 veut une scene de nuit a
   chaque chapitre ; mecaniquement, `heure: 'nuit'` coute **deux sommeils** au joueur
   (`djVilleDort` est le seul moyen de faire passer l'heure), soit quarante allers au
   dortoir sur vingt chapitres. Le `soir` — **un** sommeil — sert de demi-mesure. Ce n'est
   pas le plan qu'on trahit, c'est le pouce qu'on epargne.
3. **LA COURBE DES NIVEAUX REDESCEND, ET C'EST LE RELEVE QUI L'ORDONNE.** Moufflair est a
   +3 au chapitre 9, apres trois +4 : « un boss faible apres un fort ne casse rien tant
   qu'il CHANGE DE REGISTRE ». Ce qui monte sans jamais redescendre, c'est **le palier** —
   le banc verifie qu'il croit, et surtout **pas** que le niveau croisse.
4. **TOUT CE QUI PARLE HORS DES TROIS VOIX PORTE SON `nom`.** `djVoixPortrait` rend le nom
   du releve du monde pour n'importe quelle espece, mais le banc ne charge pas ce releve :
   une ligne sans `nom` s'affiche alors **sans nom au-dessus du texte**, et l'on ne sait
   plus si c'est une replique ou une didascalie. Le banc l'a attrape du premier coup, sur
   une replique de Taupiqueur au chapitre 3.
5. **LES VINGT CHAPITRES ONT ETE ECRITS COMME DES DONNEES VALIDEES, PUIS EMIS.** 900 lignes
   tapees a la main dans un fichier de 138 ko, c'est une ligne de 91 caracteres ou une
   didascalie oubliee qu'on ne voit qu'au banc. Elles ont ete ecrites en Python, verifiees
   avant d'etre emises (90 caracteres, une didascalie par scene, un `fin` au bout, un lieu
   qui existe, une espece que le releve connait), puis rendues en JS. Le JS est desormais
   **la** source : le generateur etait un outil, pas un maillon.

### Le piege qui attendait toute suite d'histoire

**UNE PARTIE QUI AVAIT FINI LE DERNIER CHAPITRE ECRIT NE VOYAIT PAS LA SUITE.**
`djHistoireAvance` a deux branches, et la seconde est un cul-de-sac volontaire : arrive au
dernier chapitre ecrit, le curseur passe **derriere** son dernier pas plutot que de
repartir au chapitre 1 (ce qui se lirait comme « tu as tout perdu »).

Mais la suite arrive un jour. La partie d'Antoine portait `chapitre: 1, chapPas: 7` — elle
avait consomme le `fin` du chapitre 1 a une epoque ou `djChapMax()` valait 1. **Les
dix-neuf chapitres neufs auraient ete invisibles pour la seule partie qui avait fini le
premier.** D'ou `djHistoireSuite(sv)`, appelee par le battement (`djHistoireTic`, qui tourne
au bourg dans les deux cartouches et ecrit deja la progression) : chapitre courant fini et
un chapitre apres, on y entre. Deux lignes, et elles valent pour **toutes** les suites a
venir.

Verifie sur un salon jetable avec une copie de la vraie sauvegarde : trois secondes au
bourg et la fiche de quete passe de « Chapitre termine. La suite n'est pas encore ecrite. »
a « CHAPITRE 2 — LES PROVISIONS DU REFECTOIRE · etape 1/7 · Va dans le refectoire ».

### Ce que le banc garde maintenant (`test/arcade.js`)

Les cinq controles de la table ne lisaient **que le chapitre 1** — c'etait le seul ecrit.
Une regle verifiee sur un chapitre sur vingt ne verifie rien : la ligne de 91 caracteres et
la scene sans didascalie sont dans le chapitre qu'on vient d'ecrire. Tout est balaye, et
quatre controles neufs s'y ajoutent :

- le palier croit a chaque chapitre, les ecarts restent dans **−1 a +6**, aucune escorte ne
  depasse les **4** que `djHistoireGardien` sait poser ;
- chaque scene attend un **lieu et une heure qui existent** — un `ou` mal orthographie ne
  leve aucune erreur, il fait attendre le chapitre pour toujours dans un bourg ou l'on a
  tout visite. C'est la panne la plus silencieuse que cette table puisse produire ;
- la fiche de quete **sait quoi dire sur chacun des 146 pas** ;
- et surtout : **on joue les 106 scenes pour de vrai**, chacune dans son lieu et a son
  heure — `djHistoirePret` dit oui, `djHistoireJoue` pose au moins une bulle, le curseur
  avance d'exactement un. 886 bulles posees, aucune ratee. C'est le seul controle qui
  prouve quelque chose : les autres lisent la table, celui-la la JOUE.

### Ce qui a ete mesure, et comment (8 octobre 2026)

Antoine : « verifie si toute l'histoire fonctionne, avec les didascalies ». Deux niveaux, et
le second ne remplace pas le premier.

**Au banc** (`test/arcade.js`, et ca tourne en une seconde) : on rejoue les **106 scenes**,
chacune dans son lieu et a son heure, et l'on regarde ce qui sort de `djBullePose` —
**886 bulles, 249 didascalies, 637 repliques, une page chacune**.

Ce qui est garde, et pourquoi chaque ligne vaut quelque chose :

- **la didascalie ne porte NI nom NI portrait.** Tout tient a `nom` : le rendu fait
  `classList.toggle('nu', !b.nom)`, et c'est `nu` qui retire la languette du nom et met le
  texte en italique. Une didascalie nommee s'afficherait comme une **replique** — « Le bourg
  s'eveille » attribue a Carapuce —, et une replique sans nom deviendrait de la narration.
  Les deux fautes sont **invisibles dans la table et evidentes a l'ecran** ;
- **une bulle = une page.** 90 caracteres au plus, donc `djBullePose` ne doit jamais
  paginer : deux pages par ligne, c'est un tap de plus 886 fois ;
- **autant de bulles que de lignes**, dans l'ordre des lignes ;
- **le decor d'abord** : aucune scene n'ouvre sur une replique. C'est la faute du 5 octobre,
  quand l'ouverture commencait sur « Merci ! » et qu'il fallait deviner le vol.

**Sur les vraies pages** (`bin/clic.js`, salon jetable sur une copie de la sauvegarde), et
c'est la que se verifie ce qu'aucun banc ne peut voir : **le portrait**. Le banc tourne sur
un releve du monde factice — `djVoixPortrait` y rend `num: 0` pour presque tout le monde,
donc un numero de portrait n'y veut rien dire. On a donc deroule trois scenes bulle par
bulle en lisant le DOM :

| scene | ce qu'on a lu |
|---|---|
| ch. 1 pas 0 | `DIDASCALIE` sans nom ni portrait, puis CARAPUCE 0007, WUSHOURS 0891, GOINFREX 0446 |
| ch. 15 pas 0 | les deux didascalies, puis le rival avec son portrait, et l'escorte nommee |
| ch. 17 pas 2 | le traitre ET le rival dans la meme scene, chacun avec son portrait |

Aucune replique ne porte la classe `sansport` : **les dix-huit locuteurs de l'histoire ont
tous un visage**. C'est le controle a faire a chaque personnage ajoute — une espece dont
SpriteCollab n'a pas le portrait parle avec un cadre vide, et on ne s'en apercoit qu'en
jouant la scene.

**Un defaut de langue trouve en mesurant** : `djHistoireTexte` remplace `{donjon}` par
`djDonjonNom`, et **ce nom arrive sans son article** — « parti vers Foret de Jade ». Y coller
un « la » casserait au premier donjon masculin (« la Mont Selenite »). La phrase a donc ete
retournee pour n'avoir pas besoin d'article (« Direction {donjon} »), et la regle est ecrite
a cote de la substitution : **c'est a l'ecriture d'eviter l'article, pas a la substitution de
le deviner**.

Et le controle du salon qui verifiait cette substitution **epelait la replique** — il est
tombe au premier mot relu. Il mesure maintenant le gabarit : aucun `{donjon}` ne doit
survivre dans ce qui s'affiche, et le nom du donjon du chapitre 1 doit y etre. Un banc qui
recopie le texte d'un dialogue casse chaque fois qu'on relit ce dialogue.

### « Je suis bloque a fini l'histoire » — deux lectures de la progression (8 octobre 2026)

Antoine : « comment continuer l'histoire ? Je suis bloque a "fini l'histoire" ». **Il ne
l'etait pas** : sa sauvegarde portait deja `chapitre 2, chapPas 0`. C'est l'ECRAN qui disait
le contraire, et a **trois endroits a la fois** :

- le **pied de la cartouche**, sur le rayon : « histoire terminee » — donc avant meme
  d'avoir lance la partie, avec dix-neuf chapitres en attente. C'est la qu'il l'a lu ;
- la **fiche de quete** des reglages : « Chapitre termine. La suite n'est pas encore
  ecrite. » ;
- le **comptoir de la guilde**, qui faisait disparaitre sa section entiere.

**LA CAUSE EST UN DECALAGE ENTRE DEUX INSTANTS.** `djHistoireSuite` fait bien entrer dans le
chapitre suivant — mais c'est une **ECRITURE**, et elle n'a lieu que dans le battement, qui
ne tourne **qu'au bourg**. Entre l'instant ou l'on boucle un chapitre et celui ou l'on remet
un pied sur la place, tout ce qui DECRIT l'histoire lisait un chapitre fini et en concluait
que le jeu l'etait.

**D'ou deux lectures de la meme progression, et la distinction tient :**

| | rend | qui s'en sert |
|---|---|---|
| `djHistoireEtat` | l'etat **BRUT**, celui qu'on ECRIT | `djHistoirePret`, `djHistoireJoue`, `djHistoireAvance`, `djHistoireSuite` — elles avancent un curseur, et un curseur ne se devine pas |
| `djHistoireVu` | l'etat **VU**, le basculement resolu en lecture | la fiche de quete, le comptoir de la guilde, le pied de la cartouche, **et `djHistoireDescente`** |

`djHistoireVu` n'ecrit rien : le chapitre suivant est deja la verite, le battement ne fait
que la poser sur le disque une fraction de seconde plus tard.

**`djHistoireDescente` EN FAIT PARTIE, ET CE N'EST PAS UN DETAIL** : c'est le comptoir de la
guilde qui affiche cette descente, et c'est elle que le bouton PARTIR declenche. Si l'un lit
l'etat vu et l'autre l'etat brut, **le bouton s'affiche et ne fait rien** — la faute payee
deux fois en octobre, sur les comptoirs du bourg puis sur la guilde elle-meme.

**Au passage, le rappel traverse la frontiere des chapitres.** Au premier pas d'un chapitre
il n'y avait rien derriere soi, donc pas de citation — or c'est exactement l'instant ou l'on
a le plus besoin qu'on nous rappelle ce qui vient de se passer : **on vient de boucler le
precedent**. `djHistoireRappel` remonte donc au chapitre d'avant prendre sa derniere
didascalie. Un chapitre 2 qui s'ouvre affiche « Personne ne repond. Fin du premier
chapitre. »

**Et le banc AFFIRMAIT la faute.** Deux controles posaient `chapitre 1, chapPas 999` et
attendaient que la section de la guilde s'efface et que la fiche dise « Chapitre termine ».
C'etait juste quand le chapitre 1 etait le seul ecrit, et faux depuis qu'il y en a vingt.
Ils portent desormais sur `djChapMax()` — le seul chapitre pour lequel « termine » veut dire
quelque chose —, et trois controles neufs gardent l'autre moitie : un chapitre boucle au
milieu annonce le SUIVANT, son rappel vient du chapitre d'avant, et le pied de la cartouche
ne dit plus « histoire terminee » tant qu'il reste de la suite.

**Lecon generale, et c'est la troisieme fois du mois** : quand un etat est corrige par une
ECRITURE differee, tout ce qui le LIT doit resoudre la correction lui-meme. Sinon l'ecran dit
une chose, le disque en dit une autre, et c'est toujours l'ecran que le joueur croit.

## L'echelle des mechants — releve des quatre jeux (2 octobre 2026)

Antoine veut **cette** progression : des petits voleurs du coin au debut, des dieux a la
fin. Elle n'est pas une impression — elle se mesure, et les quatre jeux la montent de la
meme facon. Releve sur les tables de boss de la Mystery Dungeon Franchise Wiki (niveau et
PV sont ceux du jeu). Bulbapedia est derriere un mur anti-robot depuis ce VPS, les pages
Fandom rendent 402 : passer par `mysterydungeonwiki.com`, qui repond.

### Les six crans, et ils sont les memes partout

1. **LE CHAPARDEUR — on ne perd pas un combat, on perd un OBJET.** Koffing et Zubat
   volent le Fragment au deuxieme ecran d'*Explorers* : **niveau 3 et 6**, 15 et 27 PV,
   soit la force d'un ennemi ordinaire du premier etage. Gurdurr et Scraggy rackettent au
   niveau 10 dans *Gates*, Skarmory enleve un Taupiqueur au niveau 10 dans *Rescue Team*.
   Le premier mechant d'un Donjon Mystere **n'est pas un mur** : c'est une humiliation
   qu'on repare dans les cinq minutes.
2. **LE HORS-LA-LOI LOCAL — il a un nom, une tete, et une prime.** Drowzee (**niveau 12**,
   100 PV, Mt. Bristle) enleve un enfant en se faisant passer pour un guide ; le gang
   Mankey (niveau 11) tient une foret. C'est la que le tableau des missions prend son
   sens : un avis de recherche est une affiche, pas une scene.
3. **LA BANDE RIVALE — elle ne vole pas un objet, elle vole ta PLACE.** Team Skull
   (Skuntank et ses deux comparses), la Team Meanies de *Rescue Team* (niveau 15), Purugly
   et Toxicroak dans *Gates* (niveau 23 a 25). Ils **reviennent trois ou quatre fois**,
   perdent, trichent, et finissent par etre dangereux. Un mechant qui ne revient pas
   n'existe pas.
4. **LA BETE DU LIEU — un proprietaire, pas un criminel.** Le Groudon de la Grotte Vapeur
   (**niveau 30**, 480 PV), Electrike puis Manectric sur la meme plaine (18 puis 33),
   Mesprit (42, 350 PV), Spiritomb (37), Kabutops (42) ; les trois oiseaux de *Rescue
   Team* (25, 32, 33). Ils defendent un endroit ou sont rendus fous par le desordre du
   monde. **C'est le cran le plus long** : la moitie des combats d'un jeu sont la.
5. **LE RIVAL QUI A RAISON.** Grovyle (**44**, 500 PV) et Dusknoir (**45**, 550 PV,
   escorte de quatre Sableye) : on les combat une histoire entiere avant d'apprendre que
   leur plan etait le bon. C'est le cran qu'on oublie en recopiant la liste, et c'est lui
   qui tient tout — sans lui on passe du voyou au dieu sans transition.
6. **LE DIEU.** Dialga Primal (**48**, 700 PV), Rayquaza (35), Kyurem (40) puis le
   Bittercold (50), Dark Matter. Et **au-dessus de la fin**, le post-game : Palkia 48,
   Regigigas 49, **Darkrai 53 et 800 PV**. Le dernier mechant de l'histoire n'est jamais
   le plus fort du jeu.

### Trois choses que la courbe dit, et qu'on n'aurait pas devinees

- **L'ecart de bout en bout est de x8** (6 → 48 dans *Explorers*, x16 si l'on compte
  Darkrai). Notre gardien, lui, est toujours a `niveau de l'equipe + 2 a 6` : il monte
  AVEC nous et ne raconte donc aucune histoire. Une echelle de mechants a besoin que
  certains soient **largement en dessous** de ce qu'on sait faire.
- **La courbe n'est pas monotone, et il ne faut surtout pas la lisser.** *Rescue Team*
  redescend de 33 (Articuno) a **11** (le gang Mankey) puis 27 (Groudon) avant Rayquaza.
  Un boss faible apres un fort ne casse rien tant qu'il **change de registre** — une
  bagarre de rue au milieu d'une fuite n'est pas un combat de fin de donjon. Ce qui monte
  sans jamais redescendre, c'est l'ENJEU, pas le niveau.
- **Un dieu ne se fabrique pas avec des points.** Rayquaza ne vaut que deux niveaux de
  plus que Moltres ; ce qui en fait un dieu, c'est le meteore derriere lui et la moitie du
  jeu passee a monter vers lui. Le seul outil mecanique qui marque vraiment la marche,
  c'est **l'escorte** (Dusknoir et ses quatre Sableye) — ce que `djBossForce` fait deja
  avec ses `gardes`.

### La piece qui manquait, et elle est posee (5 octobre 2026)

`djBoss` tirait **le plus fort du pot du biome qui tienne sous le plafond** : un gardien
anonyme, choisi par sa fiche de stats, qui monte AVEC nous et ne raconte donc rien. Tout
le reste de l'echelle existait deja — `djBossForce` donne +2 a +6 niveaux, x1,6 a x2,2 de
vie et 0 a 4 gardes du palier 1 au palier 20.

**Un chapitre peut desormais dire QUI attend** : `{ espece, nom, niveau, gardes }` dans
son pas `donjon`, lu par `djHistoireGardien` et honore par `djBoss`. Le `niveau` est un
**ECART sur l'equipe** — c'est ce qui permet au chapardeur d'ouverture d'etre a **-1**,
soit en dessous de nous, et a un dieu d'etre a +6 vingt chapitres plus tard, sans qu'aucun
des deux chiffres ne vieillisse. L'escorte vient du chapitre elle aussi : c'est le seul
outil mecanique qui marque vraiment une marche, et donc le seul qui se regle a la main.

La table ci-dessous est la **feuille de route des gardiens** : le chapitre 1 applique son
premier cran, les suivants restent a ecrire.

| cran | palier | qui attend | ce que le combat coute |
|---|---|---|---|
| chapardeur | 1-2 | deux petits, en dessous de l'equipe | un objet vole, repris sur place |
| hors-la-loi | 3-5 | un seul, +2 niveaux, une prime | une mission du tableau |
| bande rivale | 5-10 | trois, et **les memes a chaque fois** | on perd la premiere fois |
| bete du lieu | 8-14 | un gros, +4 niveaux, deux gardes | la moitie des descentes |
| rival | 15-18 | un seul, +6 niveaux, quatre gardes | on le bat et on a tort |
| dieu | 19-20+ | vie x2,2, pas d'escorte — il est seul | la fin |

Deux regles qui tombent du releve, et qu'on ecrira dans le mode histoire :
**un mechant qui ne revient pas n'existe pas** (la bande rivale se bat trois fois, et
perd deux fois) ; et **un cran peut redescendre en niveau s'il change de registre** — ce
n'est pas une erreur d'equilibrage, c'est ce qui donne sa respiration a la montee.

Sources : `mysterydungeonwiki.com` (tables de boss d'*Explorers of Sky*, *Rescue Team* et
*Gates to Infinity*). Les niveaux des boss de *Super Mystery Dungeon* ne sont pas publies
sur une source atteignable d'ici — seul l'ordre l'est (Gabite, Beedrill, Poliwrath,
Giratina, Magmortar, Entei, Ombres du Vide, Beheeyem, Nuzleaf et Yveltal, puis Dark
Matter), et il suit exactement les six crans.
