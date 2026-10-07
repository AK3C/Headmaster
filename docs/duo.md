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
  - **DEUX LIENS, ET LE MEME SALON** (1er octobre 2026). La page du salon est complete
    pour les DEUX places — `DUO_PLACE` commande l'ecran de choix, la descente, la moitie
    d'ecran et le heros qu'on pilote — et `?j=1` suffit a la prendre :

        joueur 1 (il choisit l'equipe et lance)  https://<hote>/duo/<secret>?j=1
        joueur 2                                 https://<hote>/duo/<secret>

    **Aucun Tailscale n'est necessaire** : le 443 est public, le certificat est un vrai
    Let's Encrypt, et `ufw` l'ouvre a tout le monde (c'est le seul port de la machine dans
    ce cas). Deux ordinateurs quelconques, n'importe ou, suffisent donc — l'arcade n'est
    plus un passage oblige, elle ouvre d'ailleurs ce meme lien dans son cadre
    (`duoOuvre`, deja en `?j=1`).
    **`?j=1` est le seul qui COMMANDE** : sans le parametre on est le joueur 2, et deux
    joueurs 2 attendraient un joueur 1 qui n'existe pas. L'appui long sur la cartouche
    copie donc les deux lignes (`duoLiens`), et non plus celle de l'ami seule.
    **Le lien EST le mot de passe**, et les deux le partagent : qui a l'un peut se
    presenter a l'une ou l'autre place. C'est la meme contrepartie qu'ailleurs, assumee.
  - **LA PAGE DU SALON PARTAIT SANS EN-TETE DE CACHE** (1er octobre 2026), et c'est la
    panne la plus trompeuse du chantier : les fichiers de `/jeu/` ont `no-store` depuis
    toujours — ce sont nos sources —, mais `duo.html` n'avait RIEN. Un navigateur sans
    consigne en invente une : il garde la reponse pour un dixieme de son age. L'ami
    rouvrait donc son lien et retrouvait le `duo.html` d'il y a trois jours — sans le
    comptoir du bourg, sans les tentes, sans la troisieme place — **tout en recevant un
    `donjon-rendu.js` tout neuf**. Deux moities de version differentes dans la meme page,
    et l'on cherche dans le code ce qui est dans l'en-tete. Le salon relit le fichier a
    chaque requete : `no-store` ne coute rien, et il n'a jamais rien eu a cacher.
    **Le symptome a retenir** : « le salon n'a pas pris les dernieres modifications »
    alors que `curl` montre le bon fichier servi — c'est le navigateur, pas le serveur.
  - **ELLE S'APPELLE « FINAL »** (1er octobre 2026 ; `carteDuo` dans `arcade.html`, id
    `romFinal`). Elle s'appelait « Donjon Mystere — A deux, en ligne », et ce nom disait le
    CONTRAIRE de ce qu'elle est devenue : on n'y joue pas forcement a deux, on y joue a un,
    a deux ou a trois selon qui se connecte. « A deux » obligeait a se demander avec qui
    avant de pouvoir lancer. Elle n'est pas « le donjon en reseau » non plus : c'est la
    MEME partie que Dungeon Crawler, mais tenue par le SALON au lieu de l'onglet — donc
    atteignable, et c'est toute la difference. Dungeon Crawler reste en dessous d'elle dans
    le rayon : le meme jeu hors ligne, que personne ne peut rejoindre.
  - **On y entre par une CARTOUCHE** : un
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
  - **UNE MODIFICATION DES REGLES NE PART PAS EN LIGNE TOUTE SEULE** (30 septembre
    2026). `public/jeu/*.js` est servi **du disque et sans cache** : l'arcade a le
    nouveau code des qu'on recharge la page, et c'est ce qui trompe. Le salon, lui, lit
    ces memes fichiers **UNE FOIS, au demarrage** (`P.ctx = DUO.charge()` dans
    `bin/duo.js`, volontairement : l'ecran d'attente doit pouvoir annoncer la forme du
    donjon des l'accueil). Un `duo.service` qui tourne depuis la veille joue donc encore
    les regles de la veille, pendant que l'arcade joue les neuves — deux comportements
    pour un meme code, et rien a l'ecran qui l'explique. Toute modification de
    `donjon-regles.js` ou `donjon-rendu.js` se termine par **`sudo systemctl restart
    duo.service`**. `pd.service`, lui, n'a rien a relancer pour ca.
  - **CE QUI N'EST PAS UN CHOIX DE TOUR A SA PROPRE ROUTE**, et il y en a quatre :
    `/api/attaques` (ranger son repertoire, repondre a « laquelle oublier ? »),
    `/api/evo` (passer la ceremonie), `/api/bulle` (tourner la page d'un dialogue, viser
    et repondre a une question) et `/api/hub` (les comptoirs du bourg, et le DEPART). Le point commun qui les sort de `/api/choix` : ca
    ne consomme rien, ca ne fait partir personne, et **ca marche precisement quand le
    monde est GELE** — c'est meme leur cas principal. Chacune diffuse tout de suite, sans
    quoi l'ecran de celui qui vient de taper resterait sur la meme image jusqu'au tour
    suivant, c'est-a-dire pour toujours, le monde etant arrete.
    Et `gele()` est une **seconde liste** a cote de `djGele` : tout nouvel ecran qui
    arrete le monde doit etre ajoute aux deux, sinon le donjon continue de tourner sous
    le texte pour l'ami seul.
  - **ON ARRIVE AU BOURG, PAS DANS LE DONJON** (1er octobre 2026). `/api/partie` ouvre
    desormais la PLACE — un etage comme un autre, donc rien a ajouter au bulletin — et
    c'est `/api/hub {quoi:'part'}` qui emmene sous terre. Deux temps, donc, et un banc qui
    ne ferait que le premier mesurerait la ville en croyant mesurer le donjon. Le depart
    est au **joueur 1** (403 pour l'autre) : il possede l'equipe et la sauvegarde. Les
    comptoirs, eux, sont a tout le monde — c'est une equipe et une bourse.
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
  - **LA PROGRESSION EST CELLE DE L'ARCADE**, depuis le 29 septembre 2026 : un seul
    fichier, `~/.claude/phone_director/donjon-sauve.json`, que la page du donjon local lit
    par `GET/POST /api/dj/sauve` et que le salon lit sur le disque. Deux consequences a ne
    pas perdre : `bin/duo.js` **relit** ce fichier avant chaque descente et a chaque
    arrivee sur l'ecran d'attente (`relis()`) — il tourne des semaines, sa copie en memoire
    date du boot, et sans relecture la premiere victoire en ligne ecraserait tout ce qui a
    ete joue sur l'iPad depuis ; et `poseSauve` doit etre REAPPELEE avec la sauvegarde
    fraiche, sinon les regles continuent d'ecrire dans l'objet qu'on vient d'abandonner.
    Le detail est dans [`docs/donjon.md`](donjon.md).
  - Le secret de l'adresse vit dans `~/.claude/phone_director/duo.json`, hors du depot,
    et ne change jamais : le lien EST le mot de passe, comme le sujet ntfy.
  - **CE QUI MARCHAIT EN LOCAL ET PAS EN LIGNE — la revue du 29 septembre 2026.** Antoine
    a signale « plein de fonctionnalites » mortes en ligne, et il avait raison : sept, et
    toutes de la meme famille. Aucune regle n'etait fausse — c'est ce qui les rendait
    invisibles. La lecon generale, a relire avant d'ajouter quoi que ce soit au jeu :
    **une regle partagee ne suffit pas ; il faut que le CHOIX puisse arriver, que l'ETAT
    reparte, et que l'ECRAN de l'ami soit branche.** Trois portes, et chacune en a ferme
    une.
    - **Le sac tout entier (objectifs 2, 3, 6) passait par une liste blanche a deux
      entrees.** `propre()` n'acceptait que `pas` et `attaque` ; `objet` et `vendre`
      retombaient sur `attend`. Le sac se REMPLISSAIT en ligne (`djRamasse` tourne dans
      l'arbitre) et rien ne pouvait en sortir : baie croquee sans effet, ceinture non
      equipee, revente a zero P. Les regles annoncaient pourtant le contraire, noir sur
      blanc dans `djPas` (« utiliser un objet est un choix comme un autre, et c'est ce qui
      le fait marcher en ligne sans une ligne de reseau en plus »). **Une liste blanche
      doit s'allonger avec ce qu'elle garde**, sinon elle devient un mensonge.
    - **L'interrupteur UTILISER / VENDRE du sac n'etait branche nulle part** — ni en
      ligne, ni a l'arcade. Le bouton etait dessine, nomme, style, et aucun `onclick` :
      revendre a Kecleon etait donc impossible des deux cotes. Il vit desormais dans
      `djSacRend`, avec le panneau qu'il retourne.
    - **L'elan du coup ne voyageait pas.** `djFrappe` pose `frappeT` et `frappeD` sur le
      frappeur, et le rendu en fait un elan qui monte puis redescend — « on voit partir le
      coup, on voit le contact, on voit revenir ». Aucun des deux n'etait dans le
      bulletin : chez l'ami, PERSONNE ne s'est jamais jete sur personne. Le combat
      paraissait plat sans qu'on sache dire pourquoi.
    - **UN AGE PEUT ETRE NEGATIF, et le `Math.max(0, …)` l'ecrasait.** La moitie des
      animations sont datees DANS LE FUTUR : les regles posent le nombre de degats,
      l'eclair de l'impact, le flash de l'encaissement et l'elan a
      `Date.now() + e.retard + DJ_ELAN`, pour qu'ils tombent quand le coup PORTE et pas
      quand il part — et le rendu les saute tant que `age < 0`. Ramenes a zero par le
      reseau, ils arrivaient tous a l'instant du bulletin : le « −40 » montait avant
      l'elan, la cible clignotait avant d'etre touchee, un tour de combat se lisait comme
      un seul paquet. C'est le meme piege que les instants, au signe pres.
    - **Un piege declenche n'apparaissait jamais.** `e.pieges` partait dans le bulletin
      COMPLET et plus jamais, ce qui semblait juste (la liste ne change pas de tout un
      etage) et etait faux a l'ecran : un piege ne se DESSINE qu'une fois declenche
      (`vu === 2`), et il passe de 0 a 2 dans `djDeclenche`, donc toujours APRES
      l'arrivee. Ceux qui sont decouverts partent maintenant a chaque tour, et le client
      les POSE sur ceux qu'il avait. **Regle generale : ce n'est pas la liste qui decide
      du bulletin, c'est le CHAMP QUI BOUGE dedans.**
    - **Le salon se croyait pilote par quelqu'un.** `djTenuParIA` est l'une des deux
      fonctions que chaque ecran redefinit ; le defaut de `donjon-rendu.js` rend `false`
      (« tout est jouable ici »), ce qui est vrai d'un ecran et faux d'un arbitre. Une
      recrue qui apprend une cinquieme attaque posait donc la question « laquelle
      oublier ? » au nom du joueur `0` : aucun ecran ne l'ouvre, et le donjon restait gele
      **vingt-cinq secondes** (`DJ_OUBLI_DELAI`) a chaque niveau qu'elle prenait. Idem
      pour le heros d'un ami parti. `charge()` pose donc le bon defaut des le chargement,
      et `poseTenu` l'affine avec les places absentes.
    - **L'argent et le sac ne repartaient jamais avec l'equipe.** `djSolde` les ECRIT
      depuis l'objectif 3 et `djPerteEncaisse` les encaisse depuis le 10, mais aucune des
      deux fonctions de sauvegarde du salon ne les nommait et `nouvelle` ne les ressortait
      pas : chaque descente en ligne partait les mains vides, l'argent ramasse ne servait
      a rien, et **tomber ne coutait rien** puisqu'on ne portait jamais rien. La lecon de
      l'objectif 9 a la lettre : un champ absent de la sauvegarde neuve est un champ qu'on
      oublie de relire. Le catalogue des objets, lui, vit dans le `vm` : `sauveLit` ne
      verifie que la forme, c'est `poseSauve` qui jette un identifiant inconnu.
    - **LE CARNET DE MISSIONS NE SE RELISAIT PAS — et le salon l'EFFAÇAIT.** Exactement la
      meme lecon, un cran plus bas et six semaines plus tard : `missions` etait bien dans
      `sauveNeuve` (donc on le croyait traite), mais **`sauvePropre` ne le recopiait nulle
      part**. Deux degats, et le second est le pire. Une mission prise au bourg en ligne
      disparaissait a la relecture suivante — `relis()` tourne avant chaque entree au
      bourg, et a chaque redemarrage du salon. Surtout, **les deux jeux partagent un seul
      fichier** (`donjon-sauve.json`) : le salon le REECRIT apres chaque geste de hub et
      chaque victoire, il y reposait donc un carnet **vide**, et les missions prises sur
      l'iPad etaient effacees par la premiere partie en ligne. Regle generale : *ce qu'on
      ne relit pas d'une sauvegarde partagee, on l'efface.* Le partage des roles est celui
      du sac — `sauvePropre` verifie la FORME (`missionRelue`, qui exige desormais le
      `palier`, c'est-a-dire le donjon), `poseSauve` jette au CATALOGUE avec
      `djMissionRelue`, qui seule connait les trois formes et les objets.
    - **Un echec reseau se gravait dans le repertoire des especes.** `poseChargeur`
      ecrivait `[]` dans `DJ_APPRIS` sur une erreur : le cache le rendait ensuite au
      premier test, la requete n'etait plus jamais tentee, et le salon tourne des semaines
      sans redemarrer. Un hoquet de l'app a midi rendait donc tous les Paras de la soiree
      inoffensifs — le bug des statues, en intermittent, donc bien plus dur a voir.
    - **Et trois manques d'ecran** : le doigt et les touches de l'ami jouaient PENDANT une
      ceremonie (l'intention etait notee par le salon et partait d'un coup a la fin, on
      marchait dans un piege sans l'avoir voulu) ; la scene d'evolution ne pouvait pas
      etre PASSEE alors que n'importe quelle touche la passe a l'arcade (cinq evolutions
      dans une descente, et la ceremonie devient une punition de vingt-sept secondes —
      d'ou `POST /api/evo`) ; et `djPlaqueRang`, la mesure qui fait tomber l'abrege de la
      stat et la mention de droite quand la fenetre se resserre, n'etait appliquee que par
      `djRendBas`, donc jamais chez l'ami.
    - **Ce qui reste, et c'est un chantier a part : LE HUB.** Boutique, stockage et
      tableau des missions n'existent pas en ligne — `djHubSauve()` rend `null` chez
      l'ami, et toute la rangee s'eteint par cette seule accroche. Ce n'est pas un oubli
      mais une porte non ouverte : les panneaux sont deja dans `donjon-rendu.js`, mais
      chacun de leurs gestes ECRIT dans `DJ_SAUVE`, qui vit sur le VPS. Il faut une route
      (`POST /api/hub`) et une indirection comme `djPoseChoix`. C'est l'objectif 44 de
      `OBJECTIFS-DONJON.md`.
  - Banc : `node test/duo.js` (214 controles) — il lance un vrai salon et joue une vraie
    partie. Il a besoin de l'app sur 8787 pour les especes ; sans elle il sort en 0.

- **UN DRAPEAU N'EST PAS UN AFFICHAGE** (1er octobre 2026). Le hub en ligne (objectif 44)
  a ete livre avec tout ce qu'il fallait — les trois accroches, la sauvegarde dans le
  bulletin, les gestes par `/api/hub` — et il ne s'affichait PAS : **`duo.html` n'avait ni
  `#djVille` ni `#djHub`**. Le balisage entier manquait, `djVilleRend` et `djHubRend`
  cherchaient des noeuds absents, et marcher dans Wigglytuff ne levait qu'une bulle de
  dialogue : le joueur 1 ne pouvait pas partir en exploration.
  - **LE BANC DISAIT VERT**, et c'est la vraie lecon : le controle lisait
    `page.djVilleOuvert()`, c'est-a-dire un BOOLEEN pose par la fonction qu'on teste. Il
    serait reste vert sur une page vide. On compte desormais les LIGNES rendues
    (`els['#djVilleC'].kids`) — pour la boutique et pour la guilde — et les elements de la
    rangee du hub. Regle generale : quand un controle verifie qu'une fenetre s'ouvre, il
    doit lire ce qu'elle CONTIENT.
  - **ET LE BALISAGE DES DEUX PAGES SE RELIT ENSEMBLE.** `donjon-rendu.js` dessine pour
    les deux ecrans, donc tout noeud qu'il cherche doit exister dans `arcade.html` **et**
    dans `duo.html`. C'est la troisieme fois que ce fichier-la prend du retard (la barre
    d'experience, la couleur de la vie, l'anneau de type la premiere fois).
  - **Au passage, deux defauts du meme chantier** : le bouton de l'ecran de choix disait
    encore « DESCENDRE » alors qu'il mene au BOURG depuis que `/api/partie` ouvre la
    place ; et la signature de `djVilleSuit` portait `c.t0`, qui voyage en AGE et que le
    client repose sur SON horloge a chaque bulletin — la fenetre se reconstruisait donc
    sous le doigt toutes les quatre cents millisecondes, et un bouton rebati n'attrape pas
    le clic. `quoi#joueur` suffit, le comptoir etant remis a `null` entre deux visites.

- **LA TROISIEME PLACE EST UN SIEGE, PAS UN MODE** (refait le 5 octobre 2026). L'equipe a
  TOUJOURS eu trois places — deux heros et le Pokemon reveille dans le donjon
  (`djEquipe` n'est pas `djHeros`) — mais la troisieme etait **tenue par la machine**
  (`djPartenaire` decidait pour elle a chaque tour). Y asseoir quelqu'un ne demande donc
  pas un troisieme heros : **ca demande de rendre les commandes**.
  - **IL Y A EU UN MODE, ET C'ETAIT L'ERREUR.** Un drapeau de partie (`e.trio`), une
    PAUSE du monde entier (`e.pause`) le temps que le renfort ouvre son lien, une route
    pour ouvrir et refermer (`/api/trio`), un bouton sur l'ecran, deux champs dans le
    bulletin, et un bulletin COMPLET diffuse a son arrivee. Antoine l'a fait retirer le
    jour ou il a essaye de jouer a trois : « entrer dans la guilde ne fonctionne pas et
    l'histoire non plus en mode 3j. Je voudrais supprimer le mode 3j […] juste le mode 2j
    ou un autre joueur revient, sans que les autres ne soient recharges. »
  - **IL NE RESTE QU'UNE QUESTION**, et c'est celle qu'on se posait deja pour la place 2 :
    *est-ce que quelqu'un tient ce siege ?* Elle a deja son accroche, `djTenuParIA`, que
    chaque ecran redefinit — l'arcade avec `DJ_SOLO`, le salon avec sa liste d'absents.
    `djTenuMachine` la relaie aux **deux seules** regles qui en dependent : `djPret` (le
    tour l'attend-il ?) et `djPas` (la machine decide-t-elle pour lui ?). Rien a declarer,
    rien a mettre en pause, rien a recharger.
  - **LE GARDE-FOU `djAllieIA` RESTE EN TETE DE `djTenuMachine`**, et il n'est pas
    decoratif : seuls les sieges **en plus** (la recrue, donc la place 3) peuvent tomber a
    la machine du point de vue des regles. Sans lui, `djTenuParIA` de l'arcade aurait
    repondu « machine » pour la place 2 des qu'on joue en solo, et `djPret` aurait cesse
    d'attendre le deuxieme joueur : le tour partait sur le seul choix du premier.
  - **`P.vus[n]` NE NOTE QUE LES GESTES**, et c'est la correction qui fait tout marcher.
    Il valait « derniere fois qu'on a eu des nouvelles » et il etait ecrit a la CONNEXION
    et a la FERMETURE du flux. Deux consequences, et les deux figeaient le jeu :
    - un troisieme joueur qui ouvre son lien et **regarde** — le cas normal, on invite
      quelqu'un et il s'installe — passait pour present a jamais. `djPret` attendait son
      choix, personne ne le posait, et plus rien ne bougeait ni au donjon ni au bourg.
      C'est la panne qu'Antoine decrivait : on poussait vers la porte de la guilde et le
      village restait fige. **Ca ne se voit pas a deux** parce que la place 2 a un second
      conducteur — le clavier de l'ecran du joueur 1 — qui donne des gestes pendant ce
      temps-la ;
    - fermer son onglet ecrivait un signe de VIE : le monde attendait dix secondes
      quelqu'un qui venait de partir. L'ancien code s'en sortait en REFERMANT la place a
      la main, ce qui est le genre de rustine qu'on paie en mode a part.

    Seuls `/api/choix`, `/api/hub`, `/api/bulle` et `/api/attaques` l'ecrivent desormais.
    **Le delai de grace survit la ou il sert** : celui qui JOUAIT et dont le reseau tombe
    garde sa place quelques secondes — une coupure de deux secondes ne rend pas son
    Pokemon a la machine. Celui qui n'avait rien touche n'a rien a garder. Et `places()`
    est partie avec : plus personne ne lisait la liste des flux ouverts.
  - **LE LIEN EST TOUJOURS LE MEME** : celui du salon, en `?j=3`, et il est VALIDE tout le
    temps. `refus(3)` ne pose plus qu'une question — le siege est-il libre ? —, la meme que
    pour la deuxieme place. La condition « la troisieme n'ouvre que lorsqu'un deuxieme
    joueur est la » a disparu avec le mode : elle etait defendable et elle coutait une
    porte fermee a expliquer, un delai de presence a mesurer, et une page de refus a
    recharger.
  - **SON ARRIVEE NE RECHARGE PERSONNE** : `diffuse(false)`, pas `diffuse(true)`. Le
    bulletin partiel porte DEJA les acteurs (`etat()` les envoie a chaque tour), donc le
    troisieme Pokemon apparait sans que la carte, le bandeau et les plaques des deux
    autres soient rebatis au milieu de leurs pas.
  - **LE RENFORT N'A PAS DE MOITIE D'ECRAN.** L'ecran se coupe entre les deux HEROS
    (`djSepare`) ; la recrue n'a pas de cote. D'ou `djVueSuit`, une accroche de plus dans
    `donjon-rendu.js` : elle rend `null` partout, et son propre Pokemon a la place 3, qui
    regarde alors la vue pleine. **Et la VISEE doit suivre la meme camera que le dessin**,
    sinon on tape a cote — c'est la faute deja payee une fois sur `djTuileTaille`.
  - **UNE CARTOUCHE = UN JEU, ET AUCUNE NE SE TRANSFORME EN UNE AUTRE** (5 octobre 2026).
    Il y a eu un reglage « 3 JOUEURS » dans le menu de pause de l'arcade : il faisait
    `djFerme()` puis `duoOuvre()` — il DETRUISAIT la descente en cours et chargeait
    `duo.html` dans un cadre, c'est-a-dire une autre page, avec son menu, ses reglages et
    son chemin de retour. Le libelle annoncait bien le prix (« la descente en cours
    s'arrete »), mais pas la nature de ce qu'on trouvait derriere.
    **Antoine l'a fait retirer** : « un bouton qui recharge la page et entre dans un mode
    different du 2 joueurs, avec plein de problemes… Je pensais que le mode 3 joueurs
    standalone etait supprime et juste un ajout d'un joueur au mode 2 joueurs, pas charger
    une page differente avec des fonctionnalites differentes. »
    Il n'y a plus de pont. Le jeu LOCAL se joue a un ou deux sur un ecran (stylet +
    clavier) et c'est tout ce qu'il sait faire : la partie vit dans la page, il n'a pas de
    serveur, donc une troisieme personne ne peut pas l'atteindre — et l'ecran de selection
    n'y montre plus que **deux** vedettes (`DJ_PLACES = [1, 2]`, pose par
    `donjon-ecran.js`). Le jeu du SALON — cartouche « Final », deja dans le rayon, « seul,
    a deux ou a trois » — se joue a un, deux ou trois : le troisieme s'assied par son lien,
    sans mode a ouvrir et sans recharger les autres. **Qui veut jouer a trois prend cette
    cartouche des le depart.**

- **UN SEUL LANCEUR, ET CE SONT LES PLACES QUI DISENT COMMENT ON JOUE** (1er octobre
  2026). Le rayon portait cinq cartouches, et le donjon y figurait **trois fois** —
  histoire, crawler, « a deux en ligne » : il fallait choisir entre trois portes avant de
  savoir ce qu'il y avait derriere, alors que c'est le MEME jeu. Il n'en reste qu'une,
  **Donjon Mystere**, et c'est la partie qui decide du nombre de joueurs selon qui se
  connecte. **L'HISTOIRE N'A PAS DE CARTOUCHE NON PLUS**, et pour exactement la meme
  raison : elle en a eu une le temps d'une matinee le 5 octobre 2026 (« Storyline »), et
  deux portes vers le meme bourg laissaient croire a deux progressions quand il n'y en a
  qu'une. La mission du chapitre est la premiere ligne du comptoir de la guilde, ici comme
  a l'arcade, et le chapitre vit dans le meme fichier de sauvegarde que le palier — voir
  [`docs/histoire/README.md`](histoire/README.md). (Showdown et Virages ne sont plus poses par
  `poseSansDump` ; rien n'est supprime, une ligne les ramene. Les cartouches dumpees
  viennent du serveur et ne sont pas concernees.)
  - **ON PART A UN JOUEUR** (`DJ_SOLO` vaut `true` au depart) : le second Pokemon est mene
    par la machine. On demarrait a deux, donc avec un coequipier plante au milieu du
    couloir tant que personne ne touchait le clavier, et rien pour dire pourquoi.
    **Piege paye sur-le-champ** : la ligne qui relit le reglage faisait `=== '1'`, donc une
    cartouche jamais reglee (clef absente) repassait a DEUX — exactement le defaut qu'on
    venait de retirer. On ne quitte le solo que si quelqu'un l'a demande une fois.
  - **LE CLAVIER FAIT ASSEOIR LE DEUXIEME**, tout seul, et des deux cotes (`djDeuxJoueurs`
    a l'arcade, `DUO_CLAVIER2` au salon). Il « suivait le stylet » : les fleches
    commandaient le heros 1, par confort. C'etait une impasse — quelqu'un qui s'asseyait a
    cote et prenait le clavier ne jouait pas, il DOUBLAIT les commandes du premier, et il
    fallait aller chercher un reglage pour comprendre pourquoi. Seules les touches de JEU
    comptent : `tab` ou `echap` ne font asseoir personne.
  - **ET UN VRAI JOUEUR 2 LE REPREND.** `b.tenues` dit au client quelles places sont
    tenues — ca ne vient pas de `etat()`, les regles ne connaissent pas les connexions.
    Place 2 libre : la machine, ou le clavier de cet ecran-ci. Place 2 prise : c'est son
    Pokemon, le clavier n'a plus rien a commander.
  - **ENCORE FALLAIT-IL QUE LE JOUEUR 1 L'APPRENNE.** `tenues` ne voyage que dans un
    BULLETIN, et le salon n'en diffusait aucun a l'arrivee d'un flux : le joueur 1 ne
    decouvrait la place 2 prise qu'au TOUR suivant — c'est-a-dire **jamais hors du mode
    live**. Au bourg, en tour par tour, dans un menu, le monde n'avance pas : aucun
    bulletin ne part, les deux ecrans commandent le MEME Pokemon, l'ami tape dans le vide
    et se croit mal connecte. Une arrivee et un depart de place 2 ou 3 diffusent donc
    maintenant, **apres** le `bonjour` et l'`etage` du nouveau venu (un bulletin de tour
    n'emporte pas la carte : recu en premier, il ferait dessiner une partie sans decor).
    Et l'intention deja posee pour sa place est **annulee** — resoudre le tour avec le
    choix que le clavier du joueur 1 venait de donner, c'est jouer a la place de celui
    qui vient de s'asseoir. Cote ecran, le journal le DIT (« un deuxieme joueur est en
    ligne : il reprend son Pokemon ») : quatre cases de la plaque qui s'eteignent sans un
    mot se lisent comme une panne.
  - **UN SIEGE N'EST TENU QUE PAR QUELQU'UN QUI EST VRAIMENT LA** (`nettoie`, appelee par
    `refus`). `P.clients` se vide sur `req.on('close')`, ce qui marche quand le navigateur
    ferme proprement — et pas quand la connexion meurt en silence : telephone qui change
    de reseau, couvercle rabattu, relais qui coupe. Le flux mort restait alors dans la
    liste jusqu'au battement suivant, **vingt secondes**, et pendant ces vingt secondes le
    salon repondait a l'ami « quelqu'un tient deja la deuxieme place » — en parlant de
    lui-meme, qui venait de recharger. On ecrit donc un octet (une ligne de commentaire
    SSE, invisible du client) avant de compter : la socket morte se retire toute seule.
  - **LE DEUXIEME PANNEAU DE LA PLAQUE EST LE SIEN** (`djPlaqueQui`, accroche posee dans
    `donjon-rendu.js` et redefinie par `duo-client.js`). La plaque du bas montre deux
    Pokemon : panneau 1 pour le joueur 1, panneau 2 pour le joueur 2 — vrai partout tant
    qu'il n'y avait que deux places. Le renfort voyait donc les quatre attaques du JOUEUR
    2 : un repertoire qu'il ne peut pas lancer, et pas le sien. Il garde le panneau 1 (le
    chef, qu'on suit des yeux) et reprend le second pour Goinfrex. **Tout ce qui part d'un
    numero de PANNEAU doit passer par cette accroche** — la plaque, `djSacOuvre`,
    `djMovOuvre` —, sinon le sac s'ouvre au nom du Pokemon d'a cote.
  - **ET IL A SA COLONNE DES QU'IL S'ELOIGNE** (`djGroupes`, `djDessine`). L'ecran se
    coupait entre les DEUX heros de depart et la troisieme place n'avait pas de moitie :
    le renfort n'etait visible que s'il se trouvait dans la vue d'un autre, donc il
    disparaissait de l'ecran des deux autres des qu'il partait de son cote — on jouait a
    trois en n'en voyant que deux. On ne coupe plus « en deux » mais **par GROUPE** : les
    Pokemon assez proches pour tenir dans la meme vue en partagent une, et chaque groupe
    prend sa colonne. A deux, ca rend exactement ce que ca rendait ; a trois, une, deux ou
    trois colonnes selon qui s'eloigne de qui. Trois precautions : le seuil reste celui de
    `djSepare` (**hysteresis comprise**, sinon l'ecran clignote sur la limite) ; la recrue
    ne compte QUE si quelqu'un la tient (`djTrioOuvert`) — tenue par la machine elle suit
    le chef, lui donner un ecran couperait la vue pour un Pokemon qui ne decide de rien ;
    et `djDessine` pose le decoupage sur la partie (`DJ.cols`) parce que **la scene
    d'evolution en a besoin** : elle se calait sur une moitie supposee, et a trois
    colonnes elle tombait a cheval sur deux ecrans dont aucun n'etait le bon.
  - **LE GARDE-FOU DES 60 ms EST PAR PLACE** depuis qu'un ecran peut en commander deux :
    global, le stylet et le clavier se mangeaient l'un l'autre dans la meme demi-seconde,
    et l'intention disparaissait sans rien a l'ecran pour le dire.
  - **LA TROISIEME PLACE EST GOINFREX PAR DEFAUT** (`DJ_TROIS`, nomme dans les REGLES —
    l'espece se choisit depuis a l'ecran de selection), et le siege se prend a l'arrivee :
    aucun reglage a basculer, aucune pause a attendre.
    S'il y a deja un troisieme membre — le dormeur reveille —, le renfort prend ses
    commandes ; sinon Goinfrex est fabrique et pose a cote du premier heros. Il est entre
    dans `DJ_STARTERS` pour une raison precise : `djSolde` n'ecrit le niveau que des
    especes qu'on joue, et un Pokemon dont la progression ne se garde pas ne se joue
    qu'une fois.
  - **ENTRER ET AGIR NE POSAIENT PAS LA MEME QUESTION**, et les confondre a coute la
    fonctionnalite entiere (1er octobre 2026). `place()` ne rendait 3 que si le siege etait
    DEJA ouvert (`e.trio`) — et le siege ne s'ouvrait que lorsque quelqu'un prenait la
    place 3. Impasse parfaite : le renfort recevait la place 1, **il commandait le heros du
    premier joueur**, et Goinfrex n'arrivait jamais. La distinction a survecu jusqu'au
    5 octobre 2026, ou le mode a disparu : `place()` ne borne plus qu'un nombre venu du
    reseau, et c'est `refus()` qui dit a l'ARRIVEE si le siege est libre. Un flux refuse
    rend toujours **409 avec la raison**, jamais une autre place en silence.
  - **« UN DEUXIEME JOUEUR EST LA » N'EST PAS « UN DEUXIEME FLUX EST OUVERT »**, et cette
    lecon a survecu a la condition qui l'avait provoquee. `refus(3)` exigeait un deuxieme
    joueur et comptait les CONNEXIONS ; or le cas le plus courant est deux personnes devant
    le meme iPad, le second au CLAVIER de l'ecran du premier, sans connexion a lui. On a
    donc appris a lire la presence sur **le dernier GESTE** (`P.vus[n]`) et non sur la
    socket — et c'est precisement la mesure qui sert aujourd'hui a repondre « qui tient ce
    siege ? », pour les trois places. La condition, elle, a disparu le 5 octobre 2026 avec
    le mode : il n'y a plus de porte a ouvrir.
  - **ET IL S'ASSIED AUSSI QUAND LA PARTIE NAIT** (`troisSiBesoin`, appele aux deux
    naissances) : quelqu'un qui attend deja sur son lien avant le depart n'aurait jamais
    recu de Pokemon.
  - **ET LE REFUS S'EXPLIQUE** (`refus`, `pageRefus`). La place etait seulement BORNEE :
    `?j=3` sur une partie a deux rendait la place 1, et le curieux se retrouvait a
    commander le heros de quelqu'un d'autre **sans le savoir**. Une place silencieusement
    echangee est la pire des reponses. La page dit pourquoi, rappelle a quoi servent les
    trois liens, et **se recharge toute seule** : la raison est presque toujours
    temporaire, et demander a quelqu'un de rafraichir pour savoir si c'est son tour, c'est
    lui demander de deviner.

## Chacun sa vue, et les lointains s'incrustent (6 octobre 2026)

Demande d'Antoine, apres maquettes : « plutot que de separer l'ecran en 2 ou 3, le joueur
voie toujours la vue de son personnage en plein ecran, mais si les autres partent trop loin
on voie leur pov dans un petit rectangle a gauche au milieu, un rectangle par allie trop
loin, les uns en dessous des autres ».

**CE QUE LA COUPURE COUTAIT** : elle redimensionne TOUT. Des que quelqu'un s'eloigne, les
cases passent de 44 a 26 px et la carte entiere se recompose sous les yeux de celui qui n'a
pas bouge. L'incrustation se pose PAR-DESSUS : la vue principale ne change jamais d'echelle.

**CA NE VAUT QUE DANS LE SALON**, et c'est l'accroche `djVueMoi` qui tranche : elle rend mon
Pokemon dans `duo-client.js` et `null` partout ailleurs. L'arcade a **un seul ecran pour deux
personnes** (stylet + clavier) — « ta vue en plein ecran » n'y veut rien dire, et donner le
plein ecran au joueur 1 ferait jouer le joueur 2 dans une vignette. Elle garde donc ses
colonnes, et les deux presentations cohabitent dans la meme fonction.

### `DJ.vues` : la seule description de l'image

C'est la piece centrale, et elle corrige un defaut qui a mordu trois fois. `djDessine` NOTE
ce qu'il vient de dessiner — pour chaque vue : son rectangle, sa taille de case, sa camera,
et les places qu'elle montre. Tout ce qui a besoin de savoir « ou est quoi a l'ecran » le
LIT au lieu de refaire le calcul :

- **la visee** (`djViseVers`, partagee par `djVise` et `duoVise`). Les deux ecrans
  recopiaient la formule de la camera, chacun dans son coin, et supposaient « deux
  moities » : a TROIS colonnes ils tapaient a cote, et la place 3 a garde pendant un jour
  la formule d'une vue pleine qu'on venait de retirer du dessin. La camera du doigt est
  maintenant celle du dessin **par construction** ;
- **la scene d'evolution**, qui cherchait sa colonne dans `DJ.cols` — remplace, c'etait la
  meme chose en moins complet. Elle ne se joue **jamais dans une incrustation** : onze
  cases de large, c'est illisible, et c'est l'ecran de quelqu'un d'autre. Elle passe en
  grand sur la vue pleine.

**La visee depend donc d'un dessin prealable.** Dans l'app la question ne se pose pas
(`djDessine` tourne a chaque image, bien avant le moindre doigt) ; au banc, un `duoVise`
sans dessin ne trouve aucune vue et ne part pas — un controle qui l'oublie passe au vert
pour la mauvaise raison.

### Quatre details qui ne se devinent pas

- **UN DOIGT SUR UNE INCRUSTATION NE COMMANDE RIEN.** On cherche la vue **du dessus vers le
  dessous** (les incrustations sont posees apres, donc plus loin dans la liste) et l'on
  verifie qu'elle montre MA place. On ne joue pas depuis la fenetre d'un autre.
- **LES TOMBES ONT UNE FENETRE AUSSI**, et c'est le moment ou elle sert le plus : elle dit
  s'il faut courir le chercher. La liste des colonnes ne garde que les debout (une colonne
  sur un Pokemon couche n'a rien a montrer) ; les incrustations prennent les sieges tels
  qu'ils sont, et affichent « A TERRE » par-dessus.
- **L'HYSTERESIS VIT DANS LE MODULE** (`DJ_LOIN`), pas sur la partie. Dans le salon, `DJ`
  est un objet NEUF a chaque bulletin (`DJ = e`) : tout ce qu'on y poserait serait perdu au
  tour suivant — c'est exactement ce qui arrive a `DJ.coupe`, dont la protection
  anti-clignotement ne survit pas d'un tour a l'autre. Une table indexee par place survit.
- **LE CADRE PORTE QUATRE CHOSES, ET PAS UNE DE PLUS** : le nom a sa couleur (on se cherche
  a la couleur dans ce jeu), la vie (la seule raison pour laquelle on regarde vraiment), la
  direction et la distance. La fenetre dit ce qui lui arrive, la fleche dit ou il est —
  l'ancienne boussole de bord disait l'inverse, et seulement ca.

## Les portes du bourg ne s'ouvraient pas EN LIGNE (6 octobre 2026)

Antoine : « les zones de tp ne marchent pas, je ne peux pas sortir de la guilde
rondoudou ». Il en sortait pourtant. C'est son ECRAN qui ne le suivait pas.

**IL Y A DEUX BULLETINS, ET LA CARTE N'EST QUE DANS L'UN DES DEUX.** Le bulletin de tour
(`event: tour`) porte ce qui bouge — acteurs, journal, sac, sol, argent ; le bulletin
COMPLET (`event: etage`) porte en plus la **carte**, le decor du bourg (`villePaquet`), la
mare, les pieges, les feux et la meteo. C'est toute la raison d'etre du decoupage : les
murs font deux kilo-octets en base64, on ne les renvoie pas soixante fois par minute.

**ET LA DECISION SE PRENAIT SUR LE SEUL ETAGE.** `apresTour` posait
`neuf = P.e.etage !== etagePrecedent`. Au bourg, `e.etage` vaut **0 et ne bouge JAMAIS** —
changer de lieu n'est pas changer d'etage. Franchir une porte reposait donc une carte
neuve cote serveur (`djVilleVa` → `djVillePose`) et n'envoyait qu'un bulletin de tour :
les ecrans recevaient les nouvelles positions **dessinees sur la piece d'avant**. On
poussait vers la sortie, le personnage se tenait n'importe ou dans une guilde qu'on avait
quittee, et rien ne disait pourquoi.

**La question n'est pas « a-t-on change d'etage » mais « la carte a-t-elle change ».** Elle
a deux reponses — l'etage (le donjon) et le LIEU (le bourg) —, et c'est `carteNeuve()` qui
les pose toutes les deux en mettant les deux memoires a jour. **Deux appelants, et il faut
les deux** : `/api/choix` (le pas qu'on vient de poser) et la boucle du village, qui fait
partir le pas en ATTENTE (`djVilleDu` → `resout`) — un `diffuse(false)` code en dur dans
la seconde laissait les ecrans sur la piece d'avant une fois sur deux, selon qui avait
fait partir le tour.

**CE QUE LE BANC MESURAIT, ET POURQUOI IL ETAIT VERT.** Il lisait `etat.lieu` dans le
bulletin — un champ qui voyage a chaque tour et qui etait **deja juste**. Le serveur
changeait bien de lieu ; c'est la raison pour laquelle le controle « on entre dans la
guilde a trois » passait sur un jeu injouable. Le controle mesure desormais ce que le
CLIENT a recu : la taille de la carte (place 23x15, guilde 17x11, ecrit dans les plans).
Remettre la panne expres fait rendre `23x15` la ou l'on attend `17x11` — c'est la seule
preuve qu'un controle d'affichage vaut quelque chose.

**La regle, pour la prochaine fois** : tout ce qui est pose par `djVillePose` ou `djPose`
voyage dans le bulletin COMPLET, donc tout ce qui les appelle doit faire partir un
bulletin complet. Il y a deja une lecon jumelle trois sections plus haut — le decor du
bourg oublie trois fois dans `etat()` — et c'est la meme maladie : le village a ete ajoute
dans un salon qui ne connaissait que des etages.

## Les boutons des comptoirs « ne faisaient rien » (7 octobre 2026)

Antoine : « les boutons dans les commerces sur la place et sur le tableau des missions
buggent, genre le ranger ou choisir mission, ils ne font rien ». **Ils faisaient tout.**
Mesure, sur un salon jetable : `POST /api/hub {quoi:'range'}` rendait `ok:true`, la baie
passait du sac au stockage dans `donjon-sauve.json`, `mission` entrait au carnet, `achete`
debitait l'argent. Rien ne manquait cote regle. C'est l'ECRAN qui restait sur l'etat
d'avant le clic — et un panneau qui ne change pas apres qu'on l'a tape est
**indistinguable d'un bouton mort**.

C'est la MEME maladie que les portes du bourg, section precedente, et au meme endroit :
**la sauvegarde ne voyage que dans le bulletin COMPLET**. Trois trous, decouverts l'un
derriere l'autre :

**1. Le serveur diffusait un bulletin de tour.** `/api/hub` finissait par `diffuse(false)`
apres avoir ecrit la sauvegarde. Or `sauve` n'est QUE dans le bulletin complet — donc le
VPS rangeait l'objet et n'en disait un mot a personne. `diffuse(true)` desormais, et ca ne
coute rien : un geste de comptoir est un appui de bouton, pas un battement. Verifie
qu'un bulletin complet est sans danger au bourg : il remet le brouillard a zero si
l'etage ou la taille de la carte change — au bourg l'etage vaut 0 et `b.ville` rallume
tout de toute facon.

**2. La page recevait la sauvegarde et ne redessinait pas.** `if (b.sauve) { DUO_SAUVE =
b.sauve; duoPalierRend(); }` : l'etat etait pose, la rangee du hub et le comptoir ouvert
continuaient d'afficher le precedent. `djVilleSuit` ne redessine que lorsque
**`e.comptoir` change** — et il ne change pas quand on achete. D'ou `duoSauveRecoit(sv)`,
qui appelle `djHubRend()` et, si une fenetre est ouverte, `djVilleRend()`.

**ON NE REDESSINE QUE SI ELLE A CHANGE**, et ce n'est pas une optimisation : au bourg le
salon diffuse toutes les **400 ms**, et un bouton reconstruit sous le doigt n'attrape pas
le clic — la panne qu'on vient de corriger, a l'envers. C'est la meme precaution que la
signature de `djVilleSuit`, deja payee une fois sur `t0`.

**ET LA SIGNATURE S'APPOSE APRES LE DESSIN.** Piege trouve au banc : les comptoirs
**completent** la sauvegarde qu'ils lisent — la poste y pose une `lettres: []` si elle
n'en trouve pas. Prise avant le rendu, la signature ne collait jamais avec celle du
bulletin suivant, et l'on retombait dans le redessin perpetuel.

**3. `hub()` ne connaissait pas la place 3.** `const j = +n === 2 ? 2 : 1` — ecrit quand le
salon avait deux sieges, survivant a la refonte du troisieme joueur. Tout ce que le j3
faisait au bourg etait attribue au j1 ; le geste ou ca se voit est `quitte`, qui compare
le siege a `e.comptoir.joueur` : le j3 tapait « fermer » et sa fenetre restait collee.

**Au passage, un refus se LIT maintenant.** La route rendait `{ok:true}` par politesse,
quoi qu'ait dit la regle. `hub()` rend donc `{ok, dit}` (`rendu()` normalise les regles qui
rendent un booleen) et `djVilleGeste` repose `dit` dans `DJ_VILLE_DIT`. Sans ca, taper
PRENDRE avec un sac plein ne laissait **aucune trace** — le meme symptome que le bug, pour
une autre raison. Mesure sur un salon jetable : sept achats, le septieme rend
« Il manque 20 P. ».

**Ce que le banc mesure** (`test/duo.js`, bloc du hub chez l'ami) : un **temoin** glisse
dans `#djVilleC` et l'on regarde s'il est balaye. Une sauvegarde identique le laisse en
place, la baie qui passe au stockage l'efface, et le panneau affiche alors « le sac est
vide ». Un drapeau n'aurait rien prouve : c'est encore la lecon des portes du bourg.

**A l'arcade, rien de tout ca n'existe** : `djHubAgit` y prend l'autre branche
(`djSauveEcrit` existe) et `djHubFait` appelle `djVilleRend()` lui-meme. Les deux
cartouches partagent les boutons, pas le chemin qui les fait vivre.

## La guilde refusait de partir, sans le dire (7 octobre 2026)

Antoine : « je ne peux pas partir dans un donjon, le bouton ne marche pas ». Mesure sur la
**vraie page**, avec `bin/clic.js` sur un salon jetable :

```
> DUO_PLACE                                    =>  3
> djVilleOuvre("depart"); ...boutons           =>  "PARTIR,PARTIR"
> ...find(x=>x.textContent==="PARTIR").click() =>  "clic"
> la reponse du salon                          =>  403 {"error":"le depart est au joueur 1"}
> DJ_VILLE_DIT                                 =>  ""
> #djVilleD.textContent                        =>  ""
```

**Le bouton partait, le salon refusait, et l'ecran n'en disait pas un mot.** Deux defauts
en un, et le second est le plus cher : un bouton muet se lit comme un bouton mort.

**LE DEPART N'EST PLUS RESERVE A LA PLACE 1.** `/api/hub` portait
`if (j !== 1) return 403` — « donner a l'ami le pouvoir d'emmener l'equipe de l'autre sous
terre serait un cadeau douteux ». Le raisonnement visait un ami de passage ; il condamnait
la place qu'on donne a **son propre telephone**. Et il etait deja contredit trois lignes
plus bas : les comptoirs sont a tout le monde, explicitement — « c'est une equipe, une
bourse, et celui qui a marche dans Kecleon est celui qui achete ». Les trois sieges
partagent UNE equipe, UNE bourse, UNE sauvegarde : la guilde etait la seule exception.
L'equipe qui descend reste celle que la place 1 a composee (`P.duo` ne vient pas du
client), donc rien ne change sur ce point.

**UN REFUS DE ROUTE SE LIT MAINTENANT.** `djVilleGeste` ne reposait que `dit` (le mot des
regles). `error` — celui du salon : « pas de partie », « la partie a casse », et ce 403 —
etait jete. C'est `r.dit || r.error || ''` desormais. **C'est la deuxieme fois le meme
jour** qu'un bouton « ne faisait rien » parce que personne n'affichait sa reponse ; la
regle generale : *tout ce qu'une route rend doit pouvoir arriver a l'ecran*.

**Comment le banc le garde** : le controle vit dans le salon a **trois places** du bloc
histoire, pas dans le flux principal. Deux raisons mesurees, chacune a coute un passage
rouge :
- un **second `part`** dans le flux principal repose une descente neuve au milieu du banc
  et decale tous les numeros de tour qui suivent ;
- partir **depuis la place 3** stampe `P.vus[3]`, donc le siege 3 devient attendu pendant
  dix secondes — et le controle « le tour part quand les deux ont choisi » n'arrive jamais.

Le salon a trois meurt juste apres : une descente neuve n'y gene personne. `poste4` rend
desormais le **code HTTP** (il resolvait `undefined`) — sans quoi « 200 attendu, undefined
obtenu », et l'on croit a une regression la ou le helper ne mesurait rien.

## Un banc qui echoue une fois sur six, et ce n'est pas toi

`un seul joueur ne fait pas avancer le monde` (`test/duo.js`, bloc « un tour part a
DEUX ») tombe **environ une fois sur six**, sur ce VPS, et le tombait deja avant qu'on
touche au village — mesure : six passages avant modification, six apres, un echec de
chaque cote. Le controle pose un choix pour le joueur 1, dort **250 ms** et verifie que
le tour n'a pas bouge ; quand la machine est chargee, l'arbitre a eu le temps de battre.

Ne pars donc pas chercher une regression dans la simultaneite sur ce seul echec :
**relance le banc**. S'il tombe deux fois de suite, la, c'est autre chose.

## « Tout s'est mis en local mais pas en ligne » — les deux listes ecrites a la main

C'est **la** faute structurelle du salon, et elle s'est repetee quatre fois. Les regles
sont partagees (`donjon-regles.js` tourne dans le `vm` du salon ET dans le navigateur) :
ce qui diverge, c'est **ce qui voyage**. Et ce qui voyage est decrit par deux listes de
champs ecrites a la main, dans `lib/duo.js`, loin de l'endroit ou les champs naissent :

| la liste | ce qu'elle porte | ce qui s'y est oublie |
|---|---|---|
| `etat(e, complet, sauve)` | l'etage : carte, acteurs, decor | la mare (`liquide`), le lieu et l'heure, puis **tout le decor du bourg** |
| `resume(ctx, s)` | la sauvegarde que les comptoirs lisent | l'argent et le sac (objectif 44), puis **la boite aux lettres** |

Le symptome est toujours le meme et il ne ressemble pas a un bug de reseau : a l'arcade on
se promene dans un village, en ligne l'ami voit **une dalle grise avec des Pokemon
dessus** ; a l'arcade la poste deborde, en ligne elle s'ouvre sur « rien pour vous ».

### Ce qui a ete fait : le village voyage en UN champ

`djVilleEmballe(e)` / `djVilleDeballe(e, p)` vivent dans **les regles**, a trois lignes de
`djVillePose` qui remplit ces champs — c'est la seule place ou l'on puisse penser a
completer la liste. `djVillePose` pose le paquet sur `e.villePaquet`, `etat()` l'envoie
tel quel avec la carte, `duoApplique` le deballe **avec la meme fonction**. Le salon n'a
plus rien a savoir du village.

Trois formes, parce que JSON n'en connait qu'une : les `Set` de cases (`chemin`, `lits`,
`tableau`) deviennent des tableaux — **un `Set` serialise rend `{}`**, c'est exactement ce
qui avait rendu la mare invisible et praticable —, les tables de cases (`deco`, `mots`)
partent telles quelles, et les **portes** perdent leur fonction `ouvert(sv)` et leur
maison : l'ecran n'en dessine que le seuil, donc on n'envoie que le nom du lieu ou elles
menent.

Le paquet ne part qu'avec la **carte** (il ne change pas entre deux pas), donc
`duoApplique` doit le **reprendre** de l'etat precedent dans le bulletin de tour — sans
cette ligne, le village perdait son decor au premier pas. Et il s'**efface** quand on
descend : un decor qui survit a un changement de carte se dessine par-dessus les murs.

**Regle pour la suite** : tout ce qu'une fonction de pose ecrit sur `e` et que le rendu
lit doit entrer dans le paquet de son domaine, pas dans `etat()`.

## Le troisieme joueur arrivait sans ses attaques

`troisSiBesoin()` est **synchrone** — le renfort s'assied au milieu d'une descente, on ne
peut pas attendre un aller-retour reseau pour fabriquer son heros. Or `djActeur` lit la
table d'apprentissage de l'espece (`DJ_APPRIS`), et le salon ne demandait que celles des
**deux heros choisis** : Goinfrex naissait donc avec un repertoire de secours.

La table est maintenant tiree dans `prepare()`, avec le monde. Une seule espece a prevoir,
et c'est pour ca que ca marche : la troisieme place est **toujours** `DJ_TROIS`, c'est ce
qui en fait une place et non un Pokemon de plus a choisir. Un appel par partie.

Corollaire : **tout heros fabrique en dehors du chemin asynchrone** (`/api/partie`,
`/api/hub` → `part`) a le meme probleme. Si un jour une recrue se joint autrement, sa
table se tire dans `prepare()` elle aussi.

## La troisieme place se CHOISIT (2 octobre 2026)

Le renfort arrivait toujours en Goinfrex. L'espece etait ecrite dans les regles
(`DJ_TROIS`), avec un argument qui se tenait — « c'est ce qui en fait une PLACE et non un
Pokemon de plus a choisir » — et une consequence qui ne tenait pas : on ne pouvait pas
inviter quelqu'un a jouer ce qu'il voulait.

L'ecran de selection du SALON a donc **trois vedettes** (`DJ_PLACES = [1, 2, 3]` dans
`donjon-rendu.js`, une seule liste lue par le rendu, les bornes de possession et les
marques de la grille). On remplit celle qu'on a **visee** (`DJ_CIBLE`), comme avant ; les
fleches restent au joueur 2.

**Celui de l'ARCADE n'en montre que deux** (`DJ_PLACES = [1, 2]`, pose par
`donjon-ecran.js`, charge apres le rendu) : la partie locale vit dans la page, personne
d'autre ne peut l'atteindre, et proposer de composer une place que rien ne peut tenir
n'avait pas de sens. Un controle du banc arcade lit la SOURCE du rendu pour verifier que
le salon en garde bien trois — sinon ramener la grille a deux partout passerait inapercu,
et le troisieme joueur perdrait le choix de son Pokemon.

Trois points qui ne se devinent pas :

- **le troisieme choix se garde meme quand personne ne vient**, et c'est tout son interet :
  la place existe avant son occupant, donc elle est **prete** au moment ou quelqu'un se
  connecte. Il voyage dans `choix[3]` (les deux `sauveNeuve`, `sauvePropre`, `resume`,
  `djSolde`) et dans le `localStorage` des deux ecrans. Il est **facultatif** partout ou on
  le relit : rien de ce qui a ete ecrit avant n'en a, et jeter l'ensemble pour ca ferait
  reprendre les deux premiers au hasard ;
- **l'espece arrive en PARAMETRE de `djTroisPose(e, niveau, espece)`.** `DJ_CHOIX`
  appartient a l'ECRAN — la page en local, le salon en ligne — et les regles ne lisent pas
  l'ecran. Le salon la tient dans `P.duo.trois` et tire **sa table d'apprentissage avec la
  partie** : `troisSiBesoin` est synchrone, le renfort s'assied au milieu d'un etage et son
  Pokemon se fabrique sur-le-champ ;
- **`djActeur` ne rend JAMAIS `null`.** Elle fabrique un Pokemon de secours (Pikachu, 50
  partout) **sous le nom demande** : un `trois` forge dans la requete donnait donc un
  acteur nomme « nexistepas » avec des statistiques qui ne sont celles de personne. C'est
  le **dex** qu'on interroge (`djFiche`), et l'on retombe sur `DJ_TROIS` s'il ne connait
  pas. A verifier pour tout endroit qui fabrique un acteur a partir d'un nom venu d'un
  ecran.

A deux joueurs, rien ne change : `troisSiBesoin()` ne fait rien tant qu'aucun client ne
tient la place 3 — le Pokemon n'est pas fabrique, seul le choix est retenu.

## Le troisieme joueur a la MEME FORME qu'un dormeur recrute

`djTroisPose` fabrique son heros avec `recrue: true` et `joueur: 3` — et un dormeur
reveille au fond d'un donjon prend **exactement** la meme place (`djReveille` : `k`
`joueur`, `joueur: 3`, `recrue: true`). C'est voulu — la troisieme place est une place, et
l'un ou l'autre l'occupe — mais ca veut dire que **`a.recrue` ne distingue pas « le
renfort » de « le Pokemon ramasse en bas »**.

Toute regle ecrite avec `!a.recrue` est donc suspecte. Celle-la a coute l'entree dans la
guilde a trois (3 octobre 2026) : `djVillePose` ecartait les recrues en reposant les
acteurs, donc franchir une porte du bourg effaçait le heros du joueur 3 — ecran sans
personnage, et le monde qui ne l'attend meme plus.

Les bonnes questions, quand on veut vraiment trier : **`a.joueur`** (quelle place), et
**`djTenuMachine(e, a)`** (quelqu'un la tient-il ?). Pas `recrue`, qui ne dit que « ce
n'est pas un des deux heros de depart ».
