# Le village et l'histoire — deux plans

**Ce dossier** : ce fichier (le village, les vingt-neuf points, l'echelle des mechants),
[`personnages.md`](personnages.md) (qui parle chez nous, et comment) et
[`jeux.md`](jeux.md) (ce que raconte chacun des cinq jeux, avec les chiffres et les
sources — **il spoile tout, Antoine ne doit rien en voir**).

Deux listes relevees sur les vrais jeux (Explorateurs du Temps / des Tenebres / du Ciel) et
rapportees a ce que notre donjon fait deja. **Rien de tout ca n'est ecrit** : ce sont des
plans, et ils vivent ici pour qu'on n'ait pas a les refaire. A lire avant de toucher au
bourg (`djVillePose`, `DJ_BOURG_PLAN`, `DJ_BOURG_PNJ`) ou d'ouvrir le mode `histoire`.

Ce que la structure reelle donne comme repere : **vingt chapitres**, un post-game, et des
Episodes Speciaux ; chaque chapitre tient en quatre temps, et le donjon n'en est qu'un.

## Ce que le bourg a (2 octobre 2026 — les dix points sont faits)

**Avant** : une seule place, quatre batiments, une mare, personne d'autre, et
l'horloge du donjon. **Apres** : quatre lieux, des habitants, une heure du jour.

- **QUATRE LIEUX, RELIES PAR DES PORTES** (`DJ_VILLE_LIEUX`) : la place (23x15), la guilde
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

Deux contraintes a garder en tete le jour ou l'on s'y met : la cartouche **Histoire**
existe deja comme second mode (`DJ_MODE`), donc la place est prete ; et le point dur sera
le jeu **a deux** — une scene qui attend une reponse doit dire QUI repond, exactement comme
la bulle le fait deja avec `choix.joueur`.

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

## Ce qui manque avant le premier chapitre (etat au 2 octobre 2026)

Inventaire fait a la demande d'Antoine. **Ce qui est pret** : le bourg et ses quatre
lieux, la boite de dialogue (`djBullePose` : pages, portraits, et `choix.joueur` qui dit
QUI repond — c'etait le point dur du jeu a deux, il est resolu), le generateur, la courbe
de force du gardien (`djBossForce`), l'arene, la regle de chute, et la cartouche
**Storyline** qui existe sur l'etagere.

**Ce qui manque**, et aucun de ces points n'est gros tout seul :

1. **la cartouche ne fait rien d'autre** que lancer le meme moteur que le crawler
   (`djOuvre('histoire')` ne change que `DJ_MODE`). Son pied dit « en chantier », et il
   dit vrai ;
2. **aucune variable de chapitre** n'existe nulle part — c'est le point 6 de la liste, et
   tout en decoule. Elle doit traverser `sauvePropre` (`lib/duo.js`), sinon la premiere
   partie en ligne l'efface ;
3. **les scenes n'existent pas comme donnees** (point 29 de la liste) : pas de fichier de
   chapitre, pas de liste de pas, pas de moteur qui les joue ;
4. **le gardien ne peut pas etre impose** : `djBoss` prend le plus fort du pot du biome
   qui tienne sous le plafond. Un chapitre n'a aucun moyen de dire QUI attend — c'est la
   seule piece qui manque a l'echelle des mechants ;
5. **l'equipage impose n'est pas implemente**, et il vient de reculer (voir juste
   au-dessus) ;
6. **une descente d'histoire ne garde RIEN** : `djSolde` rend la main des que
   `DJ_MODE !== 'crawler'` — ni niveaux, ni recrues, ni argent, ni palier. Question a
   trancher avant d'ecrire le chapitre 1 : l'histoire doit-elle faire monter l'equipe ?
   Dans les vrais jeux, **oui**, et c'est meme la qu'on prend ses premiers niveaux ;
7. **le dormeur ne se coupe pas par mode**, alors que l'equipage impose l'exige ;
8. **les voix des trois heros ne sont branchees nulle part** (voir
   [`personnages.md`](personnages.md)) : les repliques sont ecrites, rien ne les appelle.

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

### Ce qu'il manque chez nous, et c'est une seule chose

`djBoss` tire **le plus fort du pot du biome qui tienne sous le plafond** : un gardien
anonyme, choisi par sa fiche de stats. Tout le reste de l'echelle existe deja —
`djBossForce` donne +2 a +6 niveaux, x1,6 a x2,2 de vie et 0 a 4 gardes du palier 1 au
palier 20, et `DJ_MODE` a sa cartouche **Histoire**. Ce qui manque, c'est que **le
chapitre puisse dire QUI attend** (une espece imposee, son niveau, son escorte), et que
l'echelle ci-dessous remplace le tirage dans ce mode-la.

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
