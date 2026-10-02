# Le village et l'histoire — deux plans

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
  - **un pas tous les TROIS crans** (`DJ_VILLE_PAS`), et chacun sur son pied (`phase`) —
    sans le decalage, les quatre badauds de la place avancent au meme tour, ce qui fait
    un defile. Le heros va donc trois fois plus vite qu'eux : c'est le rapport des vrais
    jeux, on traverse la place pendant qu'un Pokemon fait deux pas ;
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

## Dix points : comment leur HISTOIRE fonctionne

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

Deux contraintes a garder en tete le jour ou l'on s'y met : la cartouche **Histoire**
existe deja comme second mode (`DJ_MODE`), donc la place est prete ; et le point dur sera
le jeu **a deux** — une scene qui attend une reponse doit dire QUI repond, exactement comme
la bulle le fait deja avec `choix.joueur`.
