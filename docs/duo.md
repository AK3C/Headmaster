# Le donjon a deux en ligne — le salon

`duo.service`, l'arbitre, le bulletin, le live, et les pieges d'horloge.
A lire avant de toucher a `bin/duo.js`, `lib/duo.js`, `public/duo.html` ou
`public/jeu/duo-client.js`.

- **LE DONJON A DEUX EN LIGNE : un salon a part, jamais le 8787.** `duo.service`
  (`bin/duo.js`) est un PROCESSUS SEPARE qui ne sait faire qu'une chose : jouer une
  partie de donjon. Ni agents, ni `/api/shell`, ni fichiers hors `public/jeu` — c'est la
  condition pour qu'il soit, lui, **joignable de l'exterieur** : depuis le 24 septembre
  2026 il ecoute sur le **443** avec un certificat Let's Encrypt, et c'est le seul port
  de cette machine ouvert sur Internet avec quelque chose derriere. Le 8787 reste ferme
  et ne passe que par `tailscale0`. Details d'infrastructure dans le RUNBOOK.
  - **On y entre par une CARTOUCHE** (`carteDuo` dans `arcade.html`, id `romDuo`) : un
    tap ouvre la page du salon en place 1 dans un cadre plein ecran (`#duo`), un appui
    long copie le lien de l'ami. Le cadre est **vide** a la fermeture (`about:blank`) et
    pas seulement cache : une page laissee dans un iframe garde son flux ouvert, et le
    salon compte un flux ouvert comme un joueur present — l'ami attendrait un coequipier
    qui ne joue plus au lieu de le voir rendu a la machine.
  - **L'adresse ne se fabrique qu'a UN endroit** : `bin/duo.js` ecrit son secret et son
    nom public (`PD_DUO_HOTE`) dans `duo.json`, et `GET /api/duo` la compose pour
    l'arcade. La recomposer dans la page en ferait une deuxieme verite, fausse le jour
    ou le salon change de nom.
  - **L'ARBITRE EST ICI, PAS SUR L'IPAD.** Les regles tirent au sort a chaque coup
    (`Math.random` dans `djFrappe`, dans l'IA, dans le peuplement) : deux simulations
    divergeraient au premier critique, il faut donc un seul cerveau. Et ce cerveau ne
    peut pas etre la tablette — Safari suspend le JavaScript d'un onglet des qu'elle se
    verrouille, la partie se figerait chaque fois qu'Antoine la pose.
  - **AUCUNE REGLE N'EST REECRITE.** `lib/duo.js` charge `donjon-regles.js` et
    `donjon-rendu.js` dans un `vm` et les appelle tels quels. Le decor est dans
    `rendu.js` mais `djPose` s'en sert (`djBiome`, `djPassable`) : il faut charger les
    DEUX. `donjon-ecran.js`, lui, branche des boutons des la premiere ligne — il reste
    a la page. C'est pour ca que `djJoueur`, `djLongueur` et `djProfondeur` ont
    demenage dans les regles : `djPartenaire` appelle la premiere, et le salon mourait
    au premier coequipier tenu par la machine.
  - **`ctx.DJ` DOIT POINTER SUR LA PARTIE.** Dans la page, `DJ` EST la partie, et
    certaines regles lisent le global au lieu du parametre qu'on leur passe. Chaque
    operation de `lib/duo.js` repose donc `ctx.DJ = e` avant d'appeler les regles.
  - **Le bulletin part en deux temps** : la carte (1 564 octets de murs, 2 ko en base64)
    a l'arrivee d'un etage et plus jamais ; le reste — qui est ou, les PV, le journal —
    a chaque tour. `mur` et `vu` sont des `Uint8Array` : en JSON nu, chacun ferait
    quarante kilo-octets d'objet `{"0":1,…}` par tour. Et `liquide` est un `Set` que
    JSON rend en `{}` — il voyage en tableau et redevient un `Set` a l'arrivee, sinon on
    marche sur une mare invisible.
  - **Les deux joueurs ouvrent la MEME adresse** (`public/duo.html`) : `?j=1` commande
    la descente, sans parametre on est le joueur 2. L'ecran local (`donjon-ecran.js`)
    n'y est jamais charge — les deux tiendraient la meme partie, l'un en local et
    l'autre en reseau.
  - **LE LIVE EST LE MODE PAR DEFAUT EN LIGNE** (`P.live`, bouton de la barre pour
    revenir au tour par tour). La raison n'existe qu'ici : a deux ecrans, le tour par
    tour strict donne a chacun le pouvoir d'ARRETER le jeu de l'autre — une hesitation
    en face, et l'on regarde un donjon immobile. Le battement est celui du jeu local
    (`djLiveDelai` : 500 ms au calme, 2 s des qu'un ennemi approche), et c'est pour ca
    que `DJ_ALERTE`, `djEnnemiProche` et les deux constantes ont demenage dans les
    regles — le salon ne charge pas l'ecran, et le battement doit battre pareil des deux
    cotes. L'horloge du salon tourne a **100 ms** : au tick de une seconde, un battement
    de 500 ms serait parti deux fois trop tard une fois sur deux.
  - **DEUX REGLES FONT PARTIR UN TOUR, pas une.** Le battement seul rendait le jeu en
    ligne plus LENT que la meme partie jouee ici : en local, stylet maintenu, un tour
    dure 400 ms au calme (`DJ_PAS_CALME`) et part des que tout le monde a choisi ; en
    ligne il attendait le battement — 500 ms, deux secondes en combat — meme quand plus
    personne n'avait rien a decider. Vingt-cinq pour cent de plus a chaque pas. Donc :
    **tout le monde a choisi ET le PLANCHER est passe** (`djPlancher`, dans les regles :
    400 ms / 1 500 ms), ou le battement si quelqu'un hesite. Le plancher n'est pas une
    coquetterie — sans lui, deux joueurs rapides feraient tourner le donjon a la vitesse
    du reseau. Mesure : 529 ms par tour avant, **403 ms** apres, pour un plancher a 400.
    Le tick est passe a **40 ms** (un plancher de 400 ms ne se decoupe pas en dixiemes)
    et `PD_DUO_VERBEUX=1` fait dire au salon quelle regle a fait partir chaque tour.
  - **UNE SEULE HORLOGE EN LIVE.** Le tick qui comble les absents ne resout plus quand
    le live est actif : l'horloge du battement le fait deja au moment ou elle fait
    partir le tour. A deux, un tour partait parfois 160 ms apres le precedent — sous le
    plancher — et le jeu avait des a-coups.
  - **Le bulletin annonce la DUREE du dernier tour** (`dure`), pas seulement le
    battement : quand le tour part au plancher, une animation calculee sur le battement
    deborde sur le tour suivant. Et le client repose son intention toutes les **150 ms**
    tant que le doigt est pose — a 300 ms elle arrivait parfois apres le plancher, et le
    tour retombait sur le battement sans raison visible.
  - **Personne ne regarde, rien ne bouge** : le battement est suspendu des que plus
    aucun flux n'est ouvert. Sans ce garde-fou une partie oubliee continue a deux tours
    par seconde, et l'on retrouve l'equipe a terre sans avoir joue.
  - **Le rythme voyage en temps RESTANT** (`reste`), pas en heure de depart : les deux
    horloges ne sont pas a la meme heure et une minute d'ecart remplirait la jauge d'un
    coup. Le client la recale sur la sienne a chaque bulletin, et l'anime entre deux.
  - **AUCUN INSTANT NE TRAVERSE LE RESEAU — que des AGES.** C'est le meme piege, et il
    a coute une soiree : les regles datent chaque animation sur l'horloge de la machine
    qui les execute (`a.at` pour le pas, `a.touche` pour l'encaissement, `t0` pour les
    coups, les traits et les degats qui montent). Envoyes tels quels, ces instants
    arrivaient sur une horloge qui n'est pas la meme, et `djOu` comparait `Date.now()` a
    un temps venu d'ailleurs. Ce que ca donnait chez le joueur 2, exactement : le
    personnage se TELEPORTE a l'arrivee, REVIENT au depart quand l'horloge locale
    rattrape l'instant annonce, et alors seulement le glissement se joue — trois
    mouvements pour un pas. Le bulletin porte donc `atAge`, `toucheAge` et `age`, et
    `duoApplique` repose les instants sur l'horloge du client. Les coordonnees de
    depart (`ax`/`ay`), elles, voyagent telles quelles : ce sont des cases, pas des
    heures. Le banc le verrouille.
  - **LA CARTE DECOUVERTE NON PLUS** — meme cause, meme famille. `e.vu` n'est rempli
    que par le DESSIN : une seule ligne, dans `djVueRend`, qui marque ce que la vue
    montre. Le salon ne dessine jamais, donc son `vu` reste vide a jamais — et il
    l'envoyait quand meme. La mini-carte du client se remplissait pendant le temps d'un
    tour, puis repartait a zero au bulletin suivant : elle restait noire toute la
    descente. C'est aussi une donnee d'ECRAN (on decouvre ce qui est a l'affiche, donc
    plus vite sur une grande dalle), donc chacun garde la sienne, et un bulletin complet
    d'un ETAGE NEUF la remet a zero. Le champ ne part plus du salon : deux kilo-octets
    de moins par tour, soit pres de la moitie du bulletin.
  - **LA COUPURE DE L'ECRAN N'EST PAS DANS LE BULLETIN.** Elle depend de la largeur de
    la DALLE — l'iPad du joueur 1 n'a pas la meme que le PC du joueur 2 —, donc chacun
    la decide chez lui, a chaque image, dans `djDessine`. L'envoyer avait un effet plus
    vicieux que faux : `djSepare` garde une HYSTERESIS (dix cases pour couper, mais on
    reste coupe jusqu'a huit) et cette memoire vit dans la valeur PRECEDENTE — que le
    bulletin remettait a zero a chaque tour. L'ecran de l'ami revenait donc en vue
    unique entre neuf et sept cases la ou celui du joueur 1 restait separe, ce qui se
    lit comme « ca ne coupe pas ». `duoApplique` garde donc `coupe` de l'etat d'avant.
  - **Le rendu de l'ami se verifie dans `test/duo.js`**, et nulle part ailleurs : le
    banc y monte `duo-client.js` sur un faux DOM, lui donne un vrai bulletin fabrique
    par l'arbitre, appelle `djDessine` et lit la decision. `test/arcade.js`, lui, joue
    le donjon LOCAL.
  - **LES ENNEMIS AUSSI ONT UN REPERTOIRE, et il faut aller le chercher.** Les heros,
    on connait leur espece d'avance ; les monstres naissent en cours de descente, d'une
    espece tiree au sort. Les regles demandent alors leur table a `djApprendCharge`, qui
    dans la page passe par `fetch` — absent du `vm`. La fonction retombait sur un
    tableau vide : **tous les ennemis du jeu en ligne naissaient sans une seule
    attaque**. Mesure : un Paras colle au heros pendant douze tours, zero coup, zero
    deplacement. `DUO.poseChargeur` branche donc un chargeur sur l'app, avec
    dedoublonnage (un etage peut faire naitre six fois la meme espece). Apres :
    l'equipe passe de 59 PV a zero en quatorze tours sans qu'on touche a rien.
  - **QUITTER UNE DESCENTE**, ce qui n'existait pas : engage dans un mauvais etage, on
    y restait jusqu'a tomber. Le salon savait deja le faire (`POST /api/stop`, qui vide
    la partie et diffuse `fin` avec `raison: 'arretee'`) — **il manquait le bouton**.
    Il est dans `#barre`, en rouge parce qu'il DETRUIT, et il ne s'affiche que pendant
    une descente (`duoQuitteMaj`). En local « quitter » rend le rayon ; ici la page EST
    le jeu, donc sortir veut dire revenir a l'ecran de choix des Pokemon.
    Deux decisions : **seul le joueur 1 l'a** — lui seul possede l'equipe, lui seul peut
    LANCER une descente, et l'ecran de choix n'existe que chez lui ; le donner a l'ami
    serait lui donner le pouvoir de finir la partie de l'autre sans pouvoir en relancer
    une. Et un **arret DEMANDE ramene droit au choix** au lieu de poser un ecran « la
    partie est terminee » avec un bouton REDESCENDRE : on a tape quitter pour repartir,
    deux gestes pour celui qui en a demande un. L'ami, lui, recoit le message comme
    pour toute autre fin. Pas de confirmation, comme en local — le palier n'est credite
    qu'a l'arrivee (`djSolde`), donc abandonner ne perd aucune progression acquise.
    **ET IL A FALLU LE RENDRE VISIBLE**, ce qui est une deuxieme histoire : le bouton
    existait, marchait, et Antoine l'a signale absent **trois fois**. Deux causes qui se
    cumulaient. La premiere : **le chrome du cadre de l'arcade disait aussi « quitter »**
    (`#duoBarre`), en plus gros et en bas — or celui-la referme la CARTOUCHE et rend le
    rayon. On tapait le plus evident, on se retrouvait sur le rayon, et l'on en concluait
    qu'aucun bouton ne ramenait a l'ecran de depart. Il s'appelle desormais **`#duoFerme`
    / « fermer »** : un mot par destination. La seconde : `#barre` etait une ligne flex
    unique ancree a droite, et le **rappel des touches** — inutile sur une tablette — y
    tenait 380 px : a 430 px la ligne debordait, « LIVE » passait sous le mot « ÉTAGE »
    et « quitter » devenait un timbre coince entre les deux. La barre s'enroule
    (`flex-wrap`), le rappel passe a la ligne et **disparait sous 700 px** (la largeur du
    cadre de l'arcade), et le bouton dit ou il mene — « ✕ quitter la descente », 190 x 30
    px au lieu de 75 x 28.
  - **L'absence se mesure** : dix secondes sans flux ouvert et le heros repasse a la
    machine (`djPartenaire`), exactement comme en solo. Sans ce delai, une partie
    s'arretait des qu'un ami fermait son couvercle.
  - Le secret de l'adresse vit dans `~/.claude/phone_director/duo.json`, hors du depot,
    et ne change jamais : le lien EST le mot de passe, comme le sujet ntfy.
  - Banc : `node test/duo.js` (156 controles) — il lance un vrai salon et joue une vraie
    partie. Il a besoin de l'app sur 8787 pour les especes ; sans elle il sort en 0.
