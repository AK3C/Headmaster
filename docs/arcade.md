# L'arcade — la fenetre, les cartouches

La fenetre de l'arcade (deplacement, taille, clavier, fermeture) et la regle des ROM.
A lire avant de toucher a `public/arcade.html` ou au cadre `#arcade` d'`index.html`.

- **L'arcade est une FENETRE, pas un espace de travail.** Elle est posee par-dessus
  l'app (`#arcade`, `z-index:30`, hors de `#v2` — un ancetre transforme rendrait
  `position:fixed` relatif a lui), on ne s'y rend pas. Son cadre n'est JAMAIS demonte
  par un geste ordinaire — deplacer, zoomer, replier, changer d'espace : le coeur
  melonDS y vit, le retirer du document tuerait la partie en cours.
  **UNE SEULE CHOSE L'ETEINT : la vignette ARCADE**, derniere du bandeau des espaces
  apres CARNETS et ATELIER (`arcMontre`, `pd_arcade.ouvert`). Fermer VIDE le cadre
  (`about:blank`) au lieu de le cacher, parce qu'une page cachee continue de tourner —
  coeur, boucle de rendu du donjon, sockets de Showdown — et qu'on ne met pas en pause
  le script d'un autre document depuis l'exterieur. Mais on ne coupe pas sans prevenir :
  la console recoit `{pd:'ferme'}`, depose la sauvegarde de la cartouche sur le serveur
  (elle ne le fait sinon que toutes les deux minutes) et repond `arcade-fermee` ; une
  page trop vieille pour connaitre ce message est videe au bout d'une seconde et demie.
  La vignette n'a ni `data-ws` ni chiffre — une console n'est pas une PLACE, les fleches
  du bandeau promettent toutes d'emmener quelque part.
  Le clavier ne lui est donne que sur intention — `j`, ou un doigt dans la fenetre — et
  repris des qu'on touche l'app ailleurs : dans cette fenetre les touches JOUENT, les y
  laisser reviendrait a commander des agents en appuyant sur A.
  **UNE SEULE TAILLE EST IMPOSEE, ET C'EST LA PLUS PETITE** (`arcPetite` : un NEUVIEME
  de l'ecran). Elle avait quatre crans et trois facons d'en changer — un bouton dans la
  poignee, maj+J, deux doigts poses dessus — pour un reglage qu'on touche une fois par
  semaine, et un bouton de plus dans une poignee de trente pixels de haut. Les trois
  sont partis (septembre 2026) : **la poignee du coin bas-droit (`#arcGrip`) est la
  seule chose qui redimensionne**, elle le fait librement, et la fenetre ne descend
  JAMAIS sous sa taille d'ouverture — le plancher est applique a chaque pose, donc une
  largeur trop petite deja rangee remonte d'elle-meme. C'est une SURFACE qu'on vise et
  non une largeur : diviser la largeur par trois diviserait la fenetre par NEUF. La
  largeur qui rend un neuvieme depend donc de la forme de la dalle, et se resout a la
  main (deux ecrans DS empiles font du 2:3). Dans la page du jeu, les deux doigts
  gardent leur MOITIE utile : un second doigt pose lache le stylet (`doigtBas`), sans
  quoi il laisse un trait en travers du jeu. Et maj+J ne retombe pas sur `j` : on
  donnerait le clavier a la console en croyant l'agrandir.
  REPLI, lui, n'appartient qu'a son bouton : ni le clavier, ni un doigt pose dessus, ni
  un changement de cran ne la deplient. On prend la console par sa poignee pour la
  DEPLACER — la derouler a ce moment-la est le contraire de ce qu'on demande. Elle se deplace PARTOUT, telephone compris — elle s'y amarrait en bas,
  pleine largeur, et prenait la moitie de l'ecran sans pouvoir etre poussee ailleurs.

- **LE LANCEUR N'OUVRE PLUS DE CARTOUCHE ICI** (26 novembre 2026, pose et retire le
  meme jour). L'univers Gaming a eu, une demi-journee, une tuile par cartouche qui
  demandait a ce cadre de l'ouvrir (`{pd:'cartouche', id}` -> `echOuvre` / `polyOuvre`).
  Antoine tranche : « les applis arcade doivent s'ouvrir en full screen directement dans
  l'app gaming ». Gaming encadre donc lui-meme `/jeu/echecs/`, `/poly/` et `/jeu/pasta/`
  — la MEME page, rien n'est duplique — et le message a disparu des deux cotes. Ce qui
  reste vrai et vaut d'etre su : **une page de jeu de ce dossier s'encadre n'importe
  ou**, elle ne depend pas d'`arcade.html` ; seules les commandes de FENETRE (le son, le
  pli) viennent de son hote.

- **REPLIER LA FENETRE MET LE JEU EN PAUSE** (octobre 2026). Repliee sur sa poignee, la
  console reste a l'ecran — c'est ce qui la distingue d'une fenetre fermee —, mais son
  cadre n'est pas vide pour autant : **seule la FERMETURE coupe la page**. Elle
  continuait donc de jouer, et en mode LIVE le donjon fait partir un tour tout seul
  toutes les deux secondes : on repliait pour s'occuper d'autre chose et l'on retrouvait
  l'equipe deux etages plus bas, a terre. Trois points :
  - **l'app DIT le pli, elle ne l'impose pas.** `arcDisPli()` envoie
    `{pd:'plie', on}` au cadre (le meme canal que le son, pour la meme raison : c'est un
    reglage de FENETRE), et `arcDisEtat` le redit a chaque `onload` — la page nait
    plusieurs fois par session, la console se fermant et se rouvrant. On ne met pas en
    pause le script d'un autre document depuis l'exterieur ;
  - **ce qu'on suspend tient en une chose : l'horloge.** `djEnPause()` (dans
    `donjon-ecran.js`, qui lit `window.arcadePliee` pose par `arcade.html`) garde
    `djBatTic` et `djDoigtPas` — le battement du live et la cadence du stylet maintenu,
    les deux seules choses qui avancent toutes seules. Pas de drapeau « pause » a
    promener dans le jeu, pas d'etat a restaurer : le dessin, les sons et la plaque
    restent exactement comme on les a laisses ;
  - **on REPOUSSE le battement, on n'arrete pas le minuteur** (`DJ.bat = Date.now()`) —
    exactement comme le menu qui couvre la plaque. La jauge repart donc de zero au
    depli, et rien n'a besoin d'etre redemarre : arreter `DJ_BAT` demanderait de savoir
    le relancer, et depuis quel etat.

  **DEPLOYEE, LE STYLET N'EXISTE QUE DANS LA CONSOLE** (octobre 2026) : elle ne couvre
  qu'un neuvieme de l'ecran, et les huit autres repondaient au Pencil — une mine posee
  a cote ouvrait le carnet, tapait une carte d'agent ou suivait un lien. `arcGarde`
  pose donc, le temps de la partie, une garde en capture sur le document (`arcAvale`)
  qui avale tout ce qui vient du stylet hors de la console. Cinq points : le **`click`**
  est avale lui aussi (le navigateur le fabrique a partir des evenements natifs, pas
  des notres — bloquer `pointerdown` n'empeche pas un bouton de s'activer) ; les
  **TouchEvents** le sont aussi (`touchType === 'stylus'`, ce sont eux que lisent les
  gestes de la conversation) ; le **doigt passe toujours**, c'est la sortie de secours —
  fermer la console ou changer d'espace reste faisable, mais a la main ; la garde n'est
  posee que **pendant la partie**, un `touchmove` non passif laisse en permanence sur le
  document retarderait le defilement a un doigt ; et l'ecouteur qui donne le clavier a
  la console **la consulte lui-meme** (`ARC_GARDE`), parce que `stopPropagation`
  n'arrete pas un voisin pose sur le MEME noeud et que l'ordre des deux depend de
  l'instant ou l'on ouvre la fenetre. Repliee, elle rend le crayon : le jeu est en
  pause, l'app redevient l'app.
  **ET LE CHAMP DES CONSIGNES S'ETEINT AVEC** (`applyFilter`, classe `off` sur
  `#composer`) : dans cette fenetre les touches JOUENT, un champ qui garde le focus les
  avale, et sur une tablette il fait monter le clavier virtuel par-dessus le jeu. Il le
  **dit** — « console ouverte — replie-la pour ecrire » —, un champ grise sans raison se
  lit comme une panne et l'on cherche la panne. Consequence a connaitre : la console
  etant ouverte PAR DEFAUT, qui la laisse deployee n'a plus de champ ; replier la rend.
  Cote banc, `test/ui.js` la replie des le controle 7 — sans quoi tout ce qui parle a un
  agent echouerait pour une raison sans rapport — et les blocs 72, 75 et 76 la deploient
  eux-memes.

  **COUCHER LE CRAYON REPLIE LA CONSOLE** (octobre 2026) : passe **70 degres** d'ecart
  a la verticale, le contact ne joue plus, il range la fenetre — et comme replier met
  le jeu en pause, on repose la manette d'un seul geste au lieu de viser le trait de
  trente pixels du bandeau. C'est le meme geste que dans le carnet, ou le stylo couche
  gomme. Quatre points : la detection vit dans **les deux documents** (`arcCrayonCouche`
  dans `arcade.html` pour le jeu, `arcCoucheIci` dans `index.html` pour le bandeau et
  les bords — un iframe garde ses evenements, le cadre DEMANDE le pli par
  `{pd:'arcade-plie'}`) ; elle est posee en **capture** et **avale le geste**
  (`stopPropagation`), sans quoi le donjon joue un coup au moment ou l'on range ; elle
  **replie sans basculer** (`arcPliDemande`), rouvrir reste un geste a la poignee ; et
  elle ne lit l'inclinaison qu'**au contact**, le survol ne mesurant rien (voir le
  releve dans `docs/interface.md`).

  Ouverte SEULE — `/arcade.html` dans un onglet —, il n'y a pas de fenetre qui la porte :
  `arcadePliee` n'existe pas et il n'y a jamais de pause. C'est pour cela que le jeu ne
  lit pas le DOM du parent.

- **L'arcade ne contient aucune cartouche, et n'en telechargera jamais.** Les dumps
  vivent dans `~/.claude/phone_director/roms/` — hors du depot, donc hors de portee de
  `git add -A` — et c'est Antoine qui les y pose. Le depot ne porte que le lecteur :
  melonDS en WebAssembly (EmulatorJS, vendorise dans `public/vendor/ejs/`, ~1,6 Mo).
  Rien n'est emule sur le VPS : il n'a ni GPU, ni les coeurs pour encoder du 60 fps, et
  un flux video ajouterait un aller-retour reseau sur un ecran TACTILE.

- **`Virages` tourne en WebGL** (septembre 2026), pas en canvas 2D : piste, vibreurs,
  glissieres et decor sont de la vraie geometrie, generee au chargement a partir de la
  description du circuit. **three.js est vendorise** dans `public/vendor/three/` et servi
  par sa propre route (cache long : il ne change qu'a une montee de version) ; le jeu le
  charge par un *import map*, donc ses fichiers sont des **modules ES**. Trois choses
  qu'on ne devine pas : aucune image n'est telechargee (les textures sont peintes dans
  un canvas au demarrage, `textures.js`) ; **sans carte d'environnement, tout ce qui est
  metallique rend NOIR** — un materiau metallique ne fait que refleter, et il n'a rien a
  refleter — d'ou le ciel cuit en PMREM dans `monde.js` ; et la camera ne roule qu'a
  **34 %** de l'angle de la moto, sans quoi l'ecran devient illisible a 50°.
  Le detail est dans `public/jeu/virages/README.md`.

- **Un jeu ecrit ici se range dans le rayon comme une cartouche**, et s'ouvre dans un
  cadre a nous : meme origine, aucun refus d'iframe a craindre. `Virages` (le jeu de
  circuit — Carole, Montlhery, Ecuyers) vit dans `public/jeu/virages/` et est servi sur
  **`/jeu/virages/`** ; la route `/jeu/` accepte pour cela **un** niveau de
  sous-dossier et l'extension `.html`, `..` restant refuse deux fois. Sa carte est la
  DERNIERE du rayon (`carteVirages`, apres les Pokemon : c'est le seul qui n'en soit
  pas un) et son cadre `#vg` est **vide a la fermeture** — une boucle de rendu laissee
  dans un cadre cache continue de tourner, exactement comme pour le donjon a deux.

- **LES ECHECS SE JOUENT A DEUX SUR LE MEME ECRAN** (`public/jeu/echecs/`, octobre
  2026) — et ce n'est que le premier des trois modes prevus : le mode IA avec debrief et
  le tournoi a quatre appareils sont decrits dans **[`docs/echecs.md`](echecs.md)**, a
  lire avant d'y toucher, et c'est le premier jeu du rayon qui ne demande ni cartouche, ni reseau, ni
  deuxieme appareil : une tablette posee entre deux joueurs. Quatre choses a savoir.
  - **ON TAPE SA PIECE, ON LIT SES COUPS.** Pas de case de depart a nommer : taper une
    piece allume ses destinations legales — un point sur une case vide, un anneau sur une
    prise —, et c'est le moteur qui les donne. Un coup illegal n'est pas REFUSE, il n'est
    pas PROPOSE : personne n'a besoin de connaitre les regles pour jouer, et il n'y a
    aucun message d'erreur a ecrire.
  - **L'ECRAN BASCULE DE 180° A CHAQUE COUP**, pour que celui qui joue ait ses pieces en
    bas, comme on tourne un plateau de bois. Ce sont le plateau et les bandeaux qui
    tournent, PAS les pieces : elles se contre-tournent (`#ecPlateau.pivot .piece`) et
    restent droites — un roi a l'envers ne se lit pas, et le but de la bascule est
    justement de rendre la position lisible. Le bandeau du haut est deja retourne au
    repos : il appartient a celui d'en face. Les deux transitions sont sur la MEME duree,
    sinon les pieces tournent sans leur plateau.
  - **LES PIECES SONT DOUZE SPRITES** (`pieces.js`, 16 octobre 2026), plus des glyphes
    Unicode (♚♛♜). Un glyphe depend de la POLICE de l'appareil — le meme roi n'a pas le
    meme dessin sur l'iPad et dans le navigateur d'essai, et sur Linux il sort filaire ;
    surtout, seuls les PLEINS sont lisibles en petit, donc les blancs etaient dessines
    avec le glyphe des noirs et recolories : des pions blancs a l'ame grise, ce qui se
    voit et se dit (« les pions blancs doivent etre blancs »). La planche vient d'Antoine.
    Deux choses a refaire si on en change : **retirer le liseré blanc** — il ne s'enleve
    pas par couleur, les pieces claires ayant des reflets blancs PURS dans la couronne ;
    on remplit depuis le BORD de l'image a travers le fond ET le blanc qui lui touche, le
    trait noir qui cerne chaque piece arretant le remplissage — et **revenir a la
    resolution native** (l'art etait agrandi x4), le navigateur se chargeant de
    l'agrandir en `image-rendering:pixelated`. Les douze tiennent alors en 7 ko de
    data-URL, ce qui evite d'ouvrir la route `/jeu/` aux images. Elles sont **centrees**
    dans leur case et non posees sur le bas : la case tourne a chaque coup, un pied colle
    au bord bas se retrouverait colle au bord haut. Et elles sont toutes a la MEME
    echelle, celle du roi (92 % de la case) : mettre chaque sprite a 100 % de sa case les
    rendrait toutes de la meme taille, et un pion aussi haut qu'un roi ne se lit plus.
  - **LE DAMIER EST EN BOIS**, erable `#e4be8d` et acajou `#683929`, **releves sur une
    photo** donnee par Antoine (mediane des pixels clairs, mediane des pixels sombres —
    deux couleurs choisies a l'oeil finissent toujours trop saturees). Il a ete noir et
    blanc le temps d'une heure, parce que les pieces etaient alors des glyphes
    recolories et dependaient du damier pour avoir une silhouette ; les sprites ont leur
    propre trait noir, la question ne se pose plus. **Le dernier coup s'y marque en
    JAUNE** : un voile bleu a 28 % sur de l'acajou ne donne pas du bleu, il donne du
    GRIS — et une case grise au milieu du bois se lit comme un defaut d'affichage, pas
    comme une information.
  - **LES PIECES DEBORDENT SUR LA RANGEE DU DESSUS** (le roi fait 1,29 case de haut), et
    c'est ce qui donne l'impression d'un plateau vu de face plutot que d'une maquette.
    Trois consequences, et aucune ne se devine :
    - le plateau passe en **`overflow:visible`** — `hidden` decapitait les dames de la
      premiere rangee —, et `ecTaille` **reserve la marge au-dessus** du plateau, des
      deux cotes puisqu'il se retourne ;
    - le decalage qui pose le pied sur la case (`--d`) est ecrit **APRES** la rotation
      dans la liste de transformations (`rotate(180deg) translateY(var(--d))`) : pose
      avant, il enverrait les pieces vers le haut de leur case une fois sur deux. Et les
      deux regles portent la **meme liste de fonctions** (`rotate(0deg)` cote endroit),
      sinon le navigateur interpole des matrices et la rotation part dans le sens
      qu'elle veut ;
    - l'**empilement se calcule par rangee** (`z-index` pose au rendu, inverse quand le
      plateau est retourne) : une piece doit couvrir celle qui est derriere elle, et
      « derriere » change de sens a chaque coup. L'ordre du document ne suffit pas.
  - **LE MOTEUR EST DANS SON FICHIER** (`regles.js`), sans une ligne de DOM, et la page
    ne connait AUCUNE regle des echecs — pas un rang de promotion, pas une condition de
    roque. C'est ce qui rend les regles PROUVABLES : `test/echecs.js` compte les coups
    (perft) sur les quatre positions de reference, en une seconde et sans navigateur. Un
    roque qui traverse une case attaquee ou une prise en passant qui decouvre son roi ne
    se voient pas en jouant — on croit s'etre trompe soi-meme.
  - **SA CARTE EST TOUJOURS DANS LE RAYON**, contrairement a Virages et a Showdown qui
    n'y sont plus poses : c'est le seul jeu qu'on lance SANS L'AVOIR PREVU — quelqu'un
    vient de s'asseoir en face. Son cadre `#ech` est vide a la fermeture comme les
    autres, mais rien n'y est perdu : la partie est gardee par la page elle-meme
    (`localStorage`, `pd_echecs`, position + pile d'annulation) et reprend a la
    reouverture. Il n'y a rien a mettre sur le serveur, c'est un jeu local.

- **RUN SUR UN `.html` LE POSE DANS LE RAYON** (16 octobre 2026). Dans l'atelier, RUN
  ouvre un terminal pour un `.py` ou un `.c` ; sur un `.html` il repondait « rien a
  lancer pour un HTML » — sur le seul fichier qui n'a justement rien d'autre a faire que
  s'afficher. L'arcade sait deja poser une page dans un cadre a nous et lui rendre
  l'ecran : la page lancee y devient une cartouche de plus, verte, **en tete du rayon**
  (c'est la seule dont on sait deja qu'on la cherche — on vient de taper RUN).
  Cinq points, et aucun ne se devine :
  - **IL N'Y EN A QU'UNE A LA FOIS.** C'est un APERCU de ce qu'on ecrit, pas une
    bibliotheque : lancer un autre `.html` remplace le precedent, exactement comme RUN
    remplace la commande du terminal. Le serveur ne retient donc qu'un chemin, dans
    `~/.claude/phone_director/page-lancee.json` — **sur le disque** et non en memoire,
    le serveur se rechargeant a chaud dix fois par jour : la cartouche disparaitrait du
    rayon a chaque fois sans que rien ne le dise. Elle disparait en revanche d'elle-meme
    si le fichier a ete supprime ou renomme — une cartouche qui ouvre un cadre vide est
    pire qu'une cartouche absente ;
  - **C'EST LE DOSSIER QUI EST SERVI, PAS LE FICHIER.** `/page/` rend le `.html`,
    `/page/<rel>` ce qui est a cote — `style.css`, `main.js`, les images. Servir le seul
    fichier donnerait une page sans style et personne ne comprendrait pourquoi. Le
    chemin est verifie **apres** resolution (`..` refuse deux fois, comme `/jeu/`) et
    rendu **`no-store`** : le fichier est en train d'etre ecrit, c'est tout l'interet de
    RUN, et un cache d'une minute montrerait la version d'avant la correction ;
  - **UNE PARTIE EN COURS NE SE FAIT PAS CHASSER PAR UN APERCU.** La console decide
    seule (`pageLancee` dans `arcade.html`) : elle n'ouvre la page que si **le rayon est
    a l'ecran**, ou si l'apercu y est deja (on relance alors). Un cadre melonDS vide pour
    montrer un `index.html` serait le pire des echanges — dans ce cas la cartouche est
    posee, et on le dit ;
  - **L'INTENTION ATTEND LE CHARGEMENT DU CADRE.** Quand on lance, la console est le
    plus souvent FERMEE : `arcMontre(true)` ne fait que poser la `src`, et la page
    n'existe pas encore a cet instant. `ARC_PAGE` (dans `index.html`) retient donc la
    demande et c'est l'`onload` — `arcDisEtat`, le meme canal que le son et le pli — qui
    la delivre, **une fois** : la console nait plusieurs fois dans une session, et une
    intention restee posee rouvrirait l'apercu a chaque reouverture. Repliee, on la
    deplie : on vient de demander a VOIR quelque chose ;
  - **retirer la cartouche ne supprime pas le fichier** (appui long → `/api/page/remove`),
    contrairement a `retire()` qui efface un dump et ses sauvegardes. On range la
    cartouche, on ne brule pas le code.

  Ouvert seul — `/code.html` dans un onglet —, l'atelier n'a pas de mere a qui parler :
  il ouvre `/arcade.html` lui-meme, sinon le bouton aurait l'air de n'avoir rien fait.
  Les controles **77a a 77f** de `test/ui.js` couvrent le decalage ; la page servie et le
  refus de `..` se verifient sur une instance d'essai (`HOME=/tmp/… --port 8899`).

- **LA PAGE LANCEE VOIT LE `localhost` DE LA VM** (`/vm/`, `public/page-pont.js`,
  16 octobre 2026). Une page d'atelier qui appelle `http://localhost:3000` echouait
  **deux fois**, et aucune des deux ne se corrige dans la page : le `localhost` de
  l'iPad est **celui de l'iPad** — le serveur de dev tourne sur la VM, a l'autre bout
  du tailnet —, et une requete `http` partie d'une page `https` est refusee par le
  navigateur (contenu mixte). Un Express lance sur la VM etait donc invisible de la
  seule fenetre depuis laquelle on voulait le voir. Ce qu'on a mis :
  - **UN RELAIS, `/vm/<schema>/<hote>/<chemin>`**, qui va frapper a la porte depuis la
    VM. Il ressemble a `/api/local/` — celui de la colonne navigateur, qu'on n'a pas
    touche — et en differe sur trois points : **toutes les methodes** et le corps avec
    (la colonne ne fait qu'afficher ; ici la page JOUE, elle poste, et un relais en
    lecture seule transforme chaque action en 405 qu'on cherche ensuite dans le jeu),
    les **websockets** (`/vm/ws/<hote>/<chemin>`, par `upgrade` — un jeu multijoueur
    sans socket n'est pas un jeu multijoueur), et le **pont injecte** plutot que les
    seules adresses reecrites. Meme barriere que partout : `linkPrive`, donc rien
    d'autre que le local ;
  - **UN PONT POSE EN TETE DE LA PAGE** (`/page-pont.js`), qui remplace `fetch`,
    `XMLHttpRequest`, `WebSocket`, `EventSource` et `sendBeacon`. **Il ne fait pas
    double emploi avec la reecriture du HTML** : le serveur reecrit ce qu'il VOIT,
    le pont attrape ce qui est **calcule** — `'http://localhost:' + port`, une
    variable de configuration, un `io()` de socket.io qui se branche tout seul sur
    `location.origin`. Un observateur ramasse en plus ce que la page fabrique apres
    coup (`img.src = …`). Ce qu'il ne couvre PAS : un `Worker`, qui a son propre
    contexte global ;
  - **L'ORDRE DES DEUX TESTS DANS LE PONT**, qui ne se devine pas : **notre propre
    origine D'ABORD**, l'adresse locale ensuite. L'app s'ouvre parfois sur
    `http://127.0.0.1:8787`, qui est une adresse locale comme une autre — teste dans
    l'autre sens, un `/css/x.css` de la page repartait dans le relais vers NOTRE port
    au lieu de retomber dans sa base. Ca ne se voit qu'en ouvrant l'app par son
    adresse de bouclage, donc jamais depuis l'iPad ;
  - **CE QUE VEUT DIRE UNE ADRESSE A LA RACINE** depend d'ou vient la page. Servie
    depuis `/page/` (un fichier du disque), `/css/x.css` designe la **racine du
    dossier** — c'est ce que ferait `express.static`. Servie depuis `/vm/…`, elle
    designe la racine **de ce serveur-la**. Dans les deux cas elle ne doit surtout pas
    atteindre phone_director : notre API repondrait a sa place, et un JSON valide qui
    ne parle pas de toi est bien pire qu'une erreur reseau ;
  - **DEUX ECOUTEURS `upgrade` NE PEUVENT PAS SE TUER L'UN L'AUTRE.** Node les appelle
    TOUS : le `socket.destroy()` que Showdown posait sur un chemin qui n'etait pas le
    sien coupait la poignee de main du relais quelques microsecondes apres qu'il
    l'avait acceptee, et la websocket mourait sans un mot cote page. Chacun marque
    desormais la prise qu'il prend (`socket.__pdPris`, **au moment ou il reconnait son
    chemin** — pas quand la liaison aboutit, qui vient bien plus tard), et
    `brancheReste`, pose en dernier, ferme ce dont personne n'a voulu ;
  - **« rien n ecoute sur localhost:3000 — ton serveur est-il lance ? »** est le cas de
    loin le plus frequent, et il est dit en clair. Une page qui attend une reponse qui
    ne viendra jamais ressemble a un bug du jeu : c'est la qu'on perd l'heure.

  - **CE QUI EST DEJA PASSE PAR LE RELAIS N'Y REPASSE PAS.** Le serveur reecrit la
    page AVANT que le pont ne soit pose : elle demande donc `/vm/http/localhost:3000/…`,
    qui est bien une adresse a la racine de notre origine. Sans exception explicite, le
    pont la rebasait en `/page/vm/http/localhost:3000/…`, c'est-a-dire un FICHIER a
    chercher sur le disque — et la page recevait `{"error":"piece absente"}`, un JSON
    parfaitement valide qui ne parle pas d'elle. C'est le piege de `localReecrit`
    (prefixer deux fois) vu de l'autre cote, et aucun controle serveur ne pouvait le
    voir : la reecriture du HTML etait juste, c'est la SUITE qui ne l'etait pas.

  Le banc est **`node test/vm.js`** (26 controles, sans navigateur) : il monte les deux
  cotes pour de vrai — une instance d'essai de phone_director et un faux serveur de dev,
  HTTP et websocket — parce qu'ici tout est de la plomberie et que rien ne se lit dans
  le code.

- **LOCAL PORTS : CE QUI ECOUTE SUR LA VM, DANS UNE CARTOUCHE** (17 octobre 2026). Le
  relais `/vm/` savait deja aller frapper a `localhost:3000` ; ce qui manquait, c'etait
  de **savoir que quelqu'un y ecoute**. Un serveur lance a la main — `node serveur.js`,
  `npm run dev`, `python -m http.server` — n'annonce son port a personne : il fallait
  le retenir, le retaper, et se tromper d'un chiffre. La cartouche **Local ports**
  (derniere du rayon, en permanence : ce n'est pas un jeu, c'est l'outil qui dit ce qui
  tourne) ouvre la liste ; on tape un port, sa page s'affiche dans le cadre, et
  **recharger** la relit. Six points :
  - **C'EST LA SONDE QUI DECIDE DE CE QU'ON LIT, PAS `ss`.** Une base de donnees et un
    serveur de dev ecoutent exactement de la meme facon : seule la REPONSE les
    distingue. `GET /api/ports` frappe donc a chaque porte (1,2 s, toutes en parallele)
    et en rapporte le `<title>` — c'est le nom du projet qui s'affiche sous le port, et
    non un numero de plus. Un port qui n'a pas repondu reste dans la liste, en retrait
    et **toujours tapable** : la sonde a pu tomber pendant un demarrage, et le relais,
    lui, sait dire en clair ce qu'il trouve ;
  - **ON OUVRE AVEC LE SCHEMA QUE LA SONDE A TROUVE.** `https` n'est tente que si le
    dialogue en clair s'est mal passe AUTREMENT qu'en refus de connexion — parler HTTP
    a un serveur TLS casse l'analyse de la reponse, et c'est exactement cette trace
    qu'on suit. Sans ce schema-la dans l'adresse du relais, le cadre reste blanc et
    muet ;
  - **L'ECRAN NOMME LA MACHINE** (`hote`, renvoye avec la liste) : « localhost » lu sur
    un iPad se comprend comme le localhost DE L'IPAD, et c'est tout le malentendu que
    cette cartouche doit lever — ces ports sont ceux de la VM, atteints par le relais
    DEPUIS la VM. L'ecran vide le redit en toutes lettres : un serveur lance sur
    l'ordinateur d'Antoine ne s'y verra jamais ;
  - **LA LISTE S'EFFACE ELLE-MEME.** Notre propre port y figure comme les autres, et
    l'ouvrir afficherait l'app DANS l'app, a l'infini ; meme raison pour le **443**,
    qui est `tailscale serve` et ne fait que nous ramener ici. Avec eux, `PORTS_MUETS` :
    22, 53, 631 ne seront jamais une page ;
  - **SEUL CE QUI REPOND SUR LA BOUCLE EST GARDE.** `ss` rend aussi les prises liees a
    une seule adresse exterieure (un transfert ssh sur l'adresse Tailscale) : le relais
    frappe sur `localhost`, il n'y arriverait jamais — et une carte qui ouvre un cadre
    vide est pire qu'une carte absente ;
  - **LA LISTE SE RELIT TOUTE SEULE** (4 s) tant qu'elle est a l'ecran, jamais pendant
    qu'on regarde une page : on lance son serveur APRES avoir ouvert la cartouche une
    fois sur deux, et une liste qui ne bouge pas se lit comme « mon serveur n'est pas
    vu ». Le cadre est **vide** au retour comme a la fermeture : au bout, ce n'est pas
    un fichier, c'est un serveur a qui la page continuerait de parler ;
  - **« RECHARGER » RECHARGE CE QU'ON A SOUS LES YEUX** — les ports dans la liste, la
    page dans la page. Un seul bouton, parce que c'est un seul geste. Le cadre vient de
    NOTRE origine (c'est le relais qui sert), donc `contentWindow.location.reload()`
    passe vraiment ; la `src` reposee reste le filet.

  La difference avec la page lancee (`/page/`) tient en un mot : la, c'est un FICHIER du
  disque qu'on affiche (RUN sur un `.html`) ; ici, c'est un SERVEUR qui tourne — ses
  routes repondent, ses sockets s'ouvrent. Les deux recoivent le meme pont. Cote bancs :
  `test/vm.js` monte un vrai port muet et verifie les trois regles de la liste,
  `test/arcade.js` couvre le va-et-vient liste → page → liste et le chemin de relais.

- **POKESURVIVOR NE S'ENCADRE PAS, ET CE N'EST PAS UN ACCIDENT** (6 novembre 2026).
  C'est le premier du rayon qui n'est pas de nous — un jeu de jptr78 sur
  `pokesurvivor.com` —, et sa carte (`cartePokeSurvivor`, `psvOuvre`) est la seule qui
  **n'ouvre aucun cadre** : elle ouvre le vrai site dans un **onglet a part**. Les
  en-tetes ne disent rien (ni `x-frame-options`, ni `frame-ancestors` : c'est du GitHub
  Pages), donc `/api/link` l'aurait declare encadrable — le refus est **dans la page**.
  Elle charge un `js/noframe.js` qui compare `window.top` a `window.self`, lit
  `location.ancestorOrigins`, et couvre le jeu d'un panneau « ce n'est pas le site
  officiel » (en francais, il est traduit) des qu'elle se voit dans un cadre ; la liste
  des origines autorisees y est **vide**. On ne contourne pas : l'auteur demande que son
  jeu ne se joue que chez lui, gratuit et sans publicite. Corollaire a retenir avant de
  retenter : **des en-tetes permissifs ne veulent pas dire encadrable**, un refus pose
  en JavaScript ne se lit nulle part cote serveur. Trois points sur la carte :
  - elle porte un **`↗`** et non le `▶` des autres, et son pied dit qu'elle sort de
    l'app : une carte qui ressemble a ses neuf voisines et qui quitte l'application est
    une carte qui ment ;
  - c'est **`window.open`** et non `window.top.location` — emmener l'onglet entier sur
    un site tiers ferait disparaitre l'app, les agents et la partie en cours ;
  - **`noopener` n'est pas dans les options** de `window.open` : pose la, la spec impose
    un retour `null`, et le test de secours concluait « bloque » a chaque ouverture
    reussie. Le lien est coupe a la main sur la fenetre rendue (`f.opener = null`), ce
    qui donne les deux. Un ouvre-fenetre refuse affiche l'adresse plutot que rien.

- **POLYTRACK NON PLUS, ET LA LE REFUS EST DANS LES EN-TETES** (20 novembre 2026).
  Antoine l'a demande « en petit comme le jeu d'echecs ». Il est ressorti en carte a
  `↗` (`cartePolyTrack`, `polyOuvre`), a cote de PokeSurvivor, pour trois mesures qui se
  cumulent et qu'aucun travail cote page ne corrige :
  - **`https://www.kodub.com/apps/polytrack` n'est qu'une coquille** : le jeu vit dans un
    iframe vers `https://app-polytrack.kodub.com/<version>/` — 0.6.3 au moment ou ceci
    est ecrit, donc un numero de version a aller relire a chaque fois, et non une adresse
    qu'on code ;
  - **les DEUX portent le meme CSP** : `frame-ancestors https://kodub.com
    https://*.kodub.com https://webgamer.io` (la coquille y ajoute kongregate). C'est une
    liste nominative de partenaires, l'inverse d'un oubli ;
  - **le serveur de classement verifie l'`Origin`** : `https://vps.kodub.com/…` rend
    **403 Forbidden** avec une origine quelconque, et repond (avec
    `access-control-allow-origin`) a `https://app-polytrack.kodub.com`. Le bundle le
    nomme treize fois.
  - **ET LE JEU SE VERIFIE LUI-MEME**, ce qu'aucun en-tete ne dit : `main.bundle.js`
    porte `[/\.kodub\.com$/].some(r => r.test(location.hostname))` et, si l'hote ne
    correspond pas, leve son drapeau « bloque » et renvoie vers
    `crazygames.com/game/polytrack`. Il existe bien un `window.polytrackModConfiguration
    .unblocked` qui le desarme — c'est une porte pour les versions moddees, pas pour
    nous. Un relais seul ne donne donc PAS le jeu : il faudrait patcher le bundle a la
    volee. Corollaire, le meme que pour PokeSurvivor dans l'autre sens : **le CSP n'etait
    pas le dernier verrou**, il faut lire le bundle avant de conclure qu'un relais suffit.
  - **ET AUCUN PORTAIL NE DONNE DE PORTE DE SORTIE** : `webgamer.io`, nomme dans le CSP,
    et `crazygames.com`, ou l'auteur renvoie lui-meme, repondent tous les deux
    `x-frame-options: SAMEORIGIN`. Encadrer la page d'un partenaire autorise, plutot que
    le jeu, ne marche pas non plus — c'est verifie, inutile d'y revenir.

  La carte est donc nee en `↗`, comme PokeSurvivor. **Antoine a tranche l'inverse le
  meme jour**, le chiffrage sous les yeux : le jeu est gratuit, l'app est privee
  (tailnet, un seul utilisateur), et il voulait son cadre. D'ou **le relais `/poly/`**
  — et la lecon du rayon s'ecrit maintenant dans l'autre sens : `▶` pour ce qu'on sert
  (le notre, et ce qu'on relaie), `↗` pour ce qu'on ne fait que pointer.

- **LE RELAIS `/poly/` — CE QU'IL FAUT POUR ENCADRER UN JEU QUI NE VEUT PAS**
  (20 novembre 2026, `polyRelais` et `branchePoly` dans `server.js`). Cinq pieces, et
  chacune repond a un des verrous releves ci-dessus :
  - **`/poly/` redirige vers `/poly/<version>/`**, la version etant lue dans la coquille
    (`polyVersion`, gardee 6 h, `POLY_VER_SECOURS` si kodub ne repond pas). Elle est
    **dans le chemin** pour deux raisons qui ne se devinent pas : les adresses relatives
    de la page la portent alors toutes seules — il n'y a RIEN a reecrire dans le HTML, ce
    qui rend ce relais trois fois plus court que `/vm/` — et le cache du navigateur se
    perime de lui-meme a la mise a jour du jeu. Sans ca, il faudrait tout servir en
    `no-store` : 1,8 Mo de bundle plus les `.bin` a chaque ouverture ;
  - **le CSP tombe avec `VM_TETES_MUETTES`**, deja ecrit pour `/vm/`, et **le notre est
    pose a la place** (`POLY_CSP`). Il ne protege pas de tout — voir le point suivant —
    mais `connect-src 'self'` ferme ce qui compte : tout ce que le jeu appelle passe par
    `/poly-api/`, donc une version qui se mettrait a poster ailleurs serait refusee par
    le navigateur. `wasm-unsafe-eval` est indispensable (la physique est en WebAssembly),
    `unsafe-inline` aussi (son index compile porte ses styles) ;
  - **le HTML recoit `window.polytrackModConfiguration = {unblocked:true}`**
    (`polyInjecte`). C'est la porte que l'auteur laisse aux versions moddees, et elle
    coute un script de 60 octets la ou un patch de la regex minifiee casserait a la
    prochaine compilation. **On ne pose NI `modName` NI `author`** : ces deux-la ensemble
    allument un bandeau « mod » qui n'aurait rien a dire ici ;
  - **dans le bundle, `https://vps.kodub.com/` devient `/poly-api/`** (`polyPatchJs`,
    13 remplacements, resultat garde en memoire par version), et cette route repart d'ici
    avec l'`Origin` du jeu posee a la main. Son prefixe d'API est **`v6/`** et il est
    dans le bundle, pas devinable : `/poly-api/v6/leaderboard?version=…` rend 200,
    `/poly-api/leaderboard` rend 404 — un 404 sur ce relais ne veut donc pas dire qu'il
    est casse ;
  - **le multijoueur passe en websocket** (`branchePoly`, `tls.connect` et non
    `net.connect` comme `brancheVm` : on sort de la machine, en 443). Le jeu le fabrique
    avec la MEME chaine que ses appels de classement — la reecriture la transforme en
    adresse relative, qui arrive donc chez nous. Sans ce branchement, `brancheReste`
    fermerait la prise et le menu multijoueur echouerait sans un mot.

  **CE QUE CE RELAIS COUTE, ET QU'IL FAUT ASSUMER** : servi sous notre origine, ce jeu
  est du code tiers qui **peut atteindre `window.parent` et nos routes** — `/api/shell`
  comprise. L'iframe ne peut pas l'eviter : sans `allow-same-origin` l'origine devient
  opaque, et le jeu lit `window.localStorage` **sans garde** (verifie dans le bundle) —
  plus de sauvegarde, et sans doute plus de demarrage. Ce qui reste du sandbox sert quand
  meme : pas d'`allow-top-navigation`, donc le jeu ne peut pas emmener l'onglet entier
  (son code sait renvoyer vers CrazyGames). Les deux autres bornes sont cote serveur :
  **deux hotes nommes en dur** et rien d'autre de joignable, et **aucun cookie ne
  traverse** dans un sens ni dans l'autre — les notres n'ont rien a faire chez un tiers,
  et un `set-cookie` de kodub pose sur notre origine serait un cookie de plus sur l'app
  qui porte le terminal.

  **ET REPLIER LA FENETRE LE RETIRE DU RENDU** (`polyPli`) : on ne suspend pas l'horloge
  d'un jeu dont on ne connait pas le code, mais un `display:none` sur son cadre suffit —
  le navigateur ne donne pas d'image a une iframe qui n'est pas dessinee, donc la boucle
  s'arrete d'elle-meme. Le document reste vivant, la course est la au depli.

  **`display:none` N'ARRETE PAS LE SON** (22 novembre 2026), et c'est ce qu'Antoine a
  entendu : la musique de PolyTrack jouait dans l'app, console repliee, et le bouton son
  de la fenetre ne la touchait pas — il parle au coeur melonDS et aux jeux d'ici, pas a
  une page tierce. Il n'y a aucune prise cote navigateur : pas de volume de page, pas
  d'`<iframe muted>`. Ce qui en donne une, c'est justement le relais — le jeu est servi
  sous NOTRE origine, donc la console peut appeler une fonction dans sa page.
  - **le pont est pose par le serveur** (`POLY_PONT`, injecte par `polyInjecte` avec le
    drapeau `unblocked`) et enveloppe la **creation** des `AudioContext` : il faut etre
    la AVANT le bundle, sinon le contexte existe deja quand on cherche a l'attraper. Le
    jeu n'en cree qu'un, et `window.__pdCtxs` le tient ;
  - **`resume` est enveloppe lui aussi.** Suspendre ne suffit pas : la regle d'autoplay
    veut qu'un jeu reprenne son contexte au premier geste, ils le font tous — le son
    serait revenu de lui-meme au premier appui sur une fleche. Enveloppe, il rend une
    promesse resolue et ne reprend rien tant que la console dit muet (verifie) ;
  - **l'etat de depart arrive par l'ADRESSE** (`/poly/?muet=1`, lu par le pont), pas par
    un message : la console pose la `src` et la musique peut partir avant que l'`onload`
    ne reponde. La redirection vers `/poly/<version>/` **garde la question** — la perdre
    donnait un jeu qui demarre en musique une fois sur deux, pour une cause introuvable
    depuis la page. L'etat est redit a l'`onload` par-dessus, la page naissant plusieurs
    fois dans une session ;
  - **trois endroits decident, et un seul sens compte** : `polyOuvre` (l'adresse),
    `son()` (le bouton de la fenetre) et `polyPli` (le pli). Au depli on ne rend que ce
    que le bouton autorise — `polySon(!on && !MUET)` —, sinon replier puis deplier
    rallumerait un son qu'on venait de couper.

  **LE SILENCE EST LE DEFAUT, ET C'EST LA REGLE QUI COMPTE** (22 novembre 2026).
  Antoine entendait la musique « tout le temps, meme arcade fermee » — console vide,
  rien a replier, rien a couper. La cause n'etait pas la console : **cette page s'ouvre
  par d'autres chemins**, et le premier est la **colonne navigateur de l'app**, qui
  encadre toute adresse locale citee dans un flux d'agent (`linkPrive` accepte `.ts.net`
  et `127.`, et `/api/local/` retire le CSP exactement comme nous). Il a suffi que je
  cite `https://127.0.0.1:8787/poly/0.6.3/` dans une reponse pour que le jeu s'ouvre
  dans cette colonne, musique comprise — et `WEBMEM` garde la colonne par projet, donc
  elle rouvrait a chaque demarrage de l'app. Deux corrections, et la premiere suffirait :
  - **le pont est muet par defaut** : il faut `?son=1` dans l'adresse, et seule la
    console le pose (`polyOuvre`, quand le bouton l'autorise). Toute ouverture qu'elle
    n'a pas demandee est silencieuse — il n'y a aucune liste de chemins a tenir a jour,
    et un chemin qu'on n'a pas prevu sera muet lui aussi ;
  - **la colonne navigateur ne fait plus de bruit du tout** (`allow="autoplay 'none';
    camera 'none'; microphone 'none'"` sur `#webFrame`). La politique d'autoplay est
    **heritee** de la page qui encadre : l'app autorisant le son, n'importe quelle page
    citee pouvait demarrer sa musique. On ne regarde pas une page citee pour l'entendre
    (controle 64z de `test/ui.js`).

  **ET LA VISIBILITE DE L'APP EN FAIT PARTIE** (22 novembre 2026) : « des que j'ouvre
  l'app il y a toujours une musique ». La console reste ouverte d'une session a l'autre,
  l'app installee n'est pas rechargee quand on y revient — le jeu laisse sur sa piste
  reprenait donc exactement ou on l'avait quitte, musique comprise, avant meme qu'on ait
  regarde la console. C'est le **pont** qui s'en charge (`visibilitychange`, dans la page
  du jeu) et non la console : elle peut etre en arriere-plan elle aussi. Il ne reprend
  **que si le bouton son l'autorise** — revenir dans l'app ne rallume pas ce qu'on avait
  coupe (verifie : `running` → arriere-plan `suspended` → retour `running`, et
  `suspended` tout du long quand le bouton est coupe).

- **LES FLECHES NE CONDUISAIENT PAS LA VOITURE** (22 novembre 2026, `polyFocus`,
  `POLY_CODES`). Le clavier a **deux portes**, et la seconde n'existait pas : l'app donne
  le clavier a la CONSOLE sur intention (`arcClavier` pose le focus sur le cadre
  `/arcade.html`), et cette page le gardait pour elle. Les jeux d'ici n'en souffrent pas
  — leurs ecouteurs vivent dans la MEME page — mais PolyTrack est un document a part :
  **une touche qui n'entre pas dans son cadre n'existe pas pour lui**. C'est la premiere
  chose a verifier pour toute cartouche relayee a venir.
  - **le focus est pose a l'ouverture** (a l'`onload`, avec le son) **et a chaque fois que
    la page le recoit** (`window.addEventListener('focus')`) : l'app le rend a la console
    quand on y pose un doigt, il doit continuer sa route jusqu'au jeu ;
  - **ce qui arrive ici malgre tout est REJOUE dans sa fenetre** — le focus se perd (on
    vient de taper le bandeau, un menu l'a pris), et dans un jeu de course la premiere
    touche perdue est celle qui lance la voiture. Possible parce que le relais le sert
    sous notre origine. **Aucun risque de doublon** : les evenements d'un cadre ne
    remontent pas a son parent, donc si le focus est deja dans le jeu, cette page ne voit
    rien. Le jeu ecoute sur `window` (16 `keydown`, 7 `keyup` dans son bundle), d'ou le
    `dispatchEvent` sur `contentWindow` ;
  - **`Escape` n'est PAS de la liste** : c'est elle qui rend le clavier a l'app. Relayee,
    elle aurait ouvert le menu du jeu au lieu de refermer la console.

  Le banc le prouve de bout en bout (controles 11 a 13 de `test/arcade.js` pour la regle,
  et
  l'enchainement reel sur une instance d'essai : `running` → repli `suspended` → depli
  `running` → bouton coupe `suspended` → repli/depli toujours `suspended`). **Pour le
  verifier soi-meme, il faut lever la politique d'autoplay du navigateur d'essai** —
  sans quoi le contexte reste `suspended` quoi qu'on fasse et l'on ne prouve rien :
  `PD_CLIC_FLAGS='--autoplay-policy=no-user-gesture-required' node bin/clic.js …`
  (le drapeau a ete ajoute a `bin/clic.js` pour cette mesure).

  La limite a connaitre, la meme que `/vm/` : **avec `--token`, les sous-requetes de la
  page** — relatives, emises par le navigateur — n'ont pas le jeton et tombent en 401.
  Ce relais ne sert donc une app qu'en acces libre, ce qui est le cas de ce VPS. Et le
  recours quand tout cela casse est l'adresse du vrai site, gardee dans `POLY_URL` et
  juste au-dessus dans cette fiche — elle a eu son bouton dans le cadre, il est parti
  avec la barre. Les controles 7 a 13 de `test/arcade.js` gardent la place des cartes,
  l'adresse sans version, le sandbox, le vidage a la fermeture, le pli, le son et le
  clavier.

- **ON PEUT LE MODDER, ET LE POINT D'ENTREE EST LE RELAIS** (22 novembre 2026,
  `POLY_MODS`, `polyMod`). Les modeles de PolyTrack ne sont **pas dans le bundle** : ce
  sont des glTF binaires demandes un par un — `models/car.glb` (119 ko), `road.glb`,
  `blocks.glb`, `pillar.glb`, `signs.glb`, `planes.glb`, `wall_track.glb` — plus des
  images (`images/clouds.jpg`). Ils passent donc tous par le relais, et **un fichier de
  meme nom depose dans `~/.claude/phone_director/poly-mods/` est servi a leur place** :

  ```
  ~/.claude/phone_director/poly-mods/models/car.glb      ← la voiture
  ~/.claude/phone_director/poly-mods/images/clouds.jpg   ← le ciel
  ```

  Hors du depot, comme les ROM. Retirer le fichier suffit a revenir au jeu d'origine
  (verifie : 118 992 octets servis avec le mod, 119 008 sans). Le fichier est rendu en
  `no-store` : on le remplace et on recharge, en boucle, sans vider de cache.

  **CE QUE LE MODELE DOIT RESPECTER**, et ce n'est pas une question de gout :
  - **ne touche pas au maillage `Collision` de `car.glb`**, ni aux dimensions des roues.
    La physique est deterministe et le jeu le VERIFIE lui-meme (`determinismState`, qui
    refuse jusqu'au multijoueur quand il n'est pas `Ok`) : une voiture qui ne roule plus
    pareil, ce sont des temps qui ne valent rien et un classement fausse pour les
    autres. **On change ce qui se VOIT** ;
  - **les noms sont une interface** : noeuds `Body`, `Collision`, `Wheel0..11`,
    `Exhaust0..7`, `Suspension` ; materiaux `Main`, `AirIntake`, `Metal`, `BrakeLight`,
    `Tire`, `Rim`. Le jeu les cherche par leur nom pour faire tourner les roues et poser
    les couleurs choisies par le joueur (`carStyle`, qu'on voit aussi dans les
    classements). Un modele qui les perd s'affiche immobile, ou pas du tout ;
  - le `.glb` d'origine sort de **Blender** (`Khronos glTF Blender I/O`), sans aucune
    texture : tout l'aspect tient dans six materiaux. Les retoucher est donc du JSON —
    le premier chunk d'un `.glb` est du glTF lisible, et c'est ce qu'a fait le mod de
    demonstration (vernis sur `Main`, chrome sur `Metal`/`Rim`, gomme mate sur `Tire`,
    `BrakeLight` emissif). **Il ne touche pas aux couleurs** : elles appartiennent au
    joueur.

  **ET CE QUI N'EST DANS AUCUN FICHIER SE RETOUCHE DANS LE BUNDLE** (`polyMotifs`,
  `poly-mods/bundle.json`). La couleur du terrain est un ENTIER dans le code du jeu —
  `#355638` l'ete, `#a8a8a8` l'hiver, `#aa7642` le desert, et une seconde serie pour les
  ombres (`#265143`, `#789dc9`, `#796f4f`). Un mod d'ambiance sans elles laisse des
  collines vert pomme sous une route de nuit. Le fichier porte une liste
  `[{de, vers, quoi}]` de remplacements de texte, et **une regle stricte : un motif qui
  n'apparait pas EXACTEMENT UNE FOIS est ignore**, avec une ligne de journal. C'est ce
  qui rend tenable un patch dans du minifie qu'on ne controle pas — a la prochaine
  version du jeu, un motif ambigu ou disparu ne casse rien, il ne s'applique plus.
  Toucher ce fichier vide le cache du bundle (`polyCacheSuit`), sinon on met une couleur
  au point en rechargeant une page qui ne changera jamais.

  **`bin/poly-theme.py` fait les deux d'un coup** : `python3 bin/poly-theme.py singer`
  (ou `underground`, ou `rien` pour tout retirer). Deux themes y sont ecrits — le fond
  d'ecran de l'app (911 noire laquee, jantes bronze, brique, ambre) et NFSU2 (bitume
  mouille, neons magenta et cyan, chrome). **Ce qui manque pour une vraie nuit, c'est le
  CIEL** : il n'est ni une image ni une `Color` du jeu (ni `scene.background`, ni
  `FogExp2`, qui ne servent qu'a three.js) — il est peint dans un shader, et le jeu
  modifie deja les shaders de three par `onBeforeCompile` (13 fois). Il y a donc une
  prise, mais elle demande une recherche : tant qu'elle n'est pas faite, une ambiance
  nocturne se joue sous un ciel de plein jour.

- **LE GARAGE : CINQ VOITURES, CINQ MOTEURS, TOUCHES 1 A 5** (22 novembre 2026,
  `bin/poly-garage.py`, `lib/poly_carrosserie.py`, `lib/poly_voitures.py`,
  `lib/poly_moteur.py`). Antoine a donne une planche — F1, 911 GT3, Supra, M3 GTR, Evo —
  et demande qu'elles soient **moins detaillees, plus cartoon**, pour s'accorder au
  reste du jeu. Chaque voiture vit dans `poly-mods/voitures/<n>/` : `models/car.glb` et
  `audio/engine.mp3` + `.ogg`. Ce qui est pose a la racine de `poly-mods/` vaut, lui,
  pour toutes — c'est la que sont le decor et le theme.
  - **ON NE REMPLACE QUE LE MESH `Body`.** Les roues, la suspension, les echappements et
    surtout `Collision` restent ceux du jeu : sa physique est deterministe et il le
    verifie. Le reste du `.glb` est recopie tel quel, les donnees neuves etant AJOUTEES
    a la fin de son buffer.
  - **LE REPERE, mesure et pas devine** : X la largeur (±0,70), Y la hauteur (−0,34 au
    plancher, 0,38 au pavillon), **Z+ vers l'AVANT** — c'est le materiau `BrakeLight`
    qui le dit, a z ≈ −1,86. Une carrosserie qui sort de ces bornes flotte au-dessus des
    roues ou traverse les decors bas.
  - **CE QUI REND UNE VOITURE RECONNAISSABLE EN DIX POLYGONES, c'est la SILHOUETTE** :
    ou commence le pavillon, combien de capot devant, quelle hauteur d'aileron. D'ou des
    boites biseautees — quatre a sept par voiture, normales par FACE, aucun arrondi. Un
    modele fin a cote de blocs low-poly ne fait pas « plus joli », il fait piece
    rapportee.
  - **LE MOTEUR EST UN FICHIER**, pas une synthese du jeu : `audio/engine.mp3`, 2,367 s,
    et son spectre est une serie d'harmoniques de **19 Hz** (pics a 95, 114, 152, 190 —
    soit 5, 6, 8 et 10 fois 19). C'est le regime, que le jeu transpose ensuite a la
    vitesse des roues : **une boucle d'une autre fondamentale sonne faux a tous les
    regimes**, et l'on cherche l'erreur dans le melange. Ce qui distingue deux moteurs
    est le PROFIL D'HARMONIQUES — un quatre cylindres pousse les rangs 2-4-6, une F1 ne
    vit que dans les rangs 16-28, d'ou son cri. La duree est un nombre ENTIER de cycles
    (45 / 19 Hz), sans quoi la boucle claque quarante fois par minute.
  - **CHANGER DE VOITURE RECHARGE LA PAGE**, et il n'y a pas de demi-mesure : modele et
    son sont charges une fois, au demarrage, par du code qu'on n'a pas ecrit. La console
    le DIT (une bulle au nom de la voiture) pour que les deux secondes d'ecran noir se
    lisent comme un changement et non comme un plantage.
  - **LE CHOIX VOYAGE PAR UN COOKIE** (`pdcar`, `Path=/poly/`). La console ouvre la page
    avec `?v=<n>` et le serveur pose le cookie sur la redirection : c'est le seul moyen
    simple d'atteindre les SOUS-REQUETES, le chargeur glTF construisant ses adresses
    lui-meme — ni la question de la page ni un en-tete n'y survivent.
  - **LA TOUCHE 1 REND LE JEU D'ORIGINE** (24 novembre 2026) : `?v=0`, et le serveur ne
    sert alors plus rien de nous — ni voiture, ni decor, ni retouche du bundle
    (`polyMod` rend vide, `polyPatchJs` saute `polyMotifs`). C'est la question qu'on se
    pose des qu'un defaut apparait — « est-ce nous ? » — et sans elle il fallait aller
    effacer des fichiers sur le serveur pour y repondre. **Le cookie est pose pour `0`
    comme pour le reste** : sans lui, les sous-requetes du jeu retombaient sur les mods
    et la touche ne montrait rien. Les voitures occupent donc 2 a 5 ; la F1 dessinee qui
    tenait la place faisait de toute facon doublon avec celle d'Antoine, en 3. Le relais
    `/poly-api/`, lui, RESTE — sans quoi le jeu d'origine ne joindrait plus ses
    classements.
  - **LE CHIFFRE EST LU DANS LA PAGE DU JEU, PAS DANS LA CONSOLE** — et c'est tout le
    piege. Quand on roule, le clavier est DANS le cadre (la console le lui donne expres,
    sinon les fleches ne conduisent pas), et **les evenements d'un cadre ne remontent
    jamais a leur parent** : l'ecouteur pose cote console ne voyait rien de ce qu'on
    tapait en roulant, la touche ne marchant que si l'on avait d'abord clique a cote du
    jeu. C'est donc le **pont** qui lit le chiffre et le renvoie
    (`postMessage {pd:'poly-car'}`). L'ecouteur de la console reste pour le cas ou elle
    a le clavier. Les chiffres sont pris **avant** le relais des touches au jeu, qui
    s'en sert pour ses propres raccourcis : une touche qui fait deux choses n'en fait
    aucune. Et `e.code` d'abord, parce que sur un AZERTY `1` se tape sans shift.
  - **DEUX NIVEAUX D'ECHAPPEMENT, ET UN GUILLEMET SORTI NU.** Le pont est du JavaScript
    ecrit dans une chaine, elle-meme dans un fichier JavaScript. Ecrire la liste des
    touches AZERTY (`& e-aigu " ' (`) y a casse le script injecte — **tout** le pont
    tombait, le son avec, et rien ne le disait : la page s'affiche, le jeu tourne, seule
    la balise `<script>` est morte. Les caracteres speciaux sont donc passes en CODES
    (`[38,233,34,39,40]`), et le controle 27 de `test/vm.js` **compile** le pont a chaque
    passage (`new Function`) — c'est exactement ce qu'un banc doit attraper.
  - **PIEGE D'OUTIL** : `urllib` sur `app-polytrack.kodub.com` rend **403** — Cloudflare
    refuse l'agent par defaut de Python. L'erreur ne dit pas « robot », elle dit
    « Forbidden », et l'on cherche un probleme de chemin qui n'existe pas. Le script
    pose donc un agent de navigateur.

- **UN MODELE VENU D'AILLEURS : LES CINQ CHOSES QUI NE SE DEVINENT PAS**
  (23 novembre 2026, `bin/poly-blend.py`, `importe_glb`). Antoine a envoye une McLaren
  Senna (`.blend`, 140 Mo, 494 000 polygones) et une F1 (`.obj`, 61 000). Blender tourne
  sur la machine (`~/.cache/blender`, 3.6 LTS) et fait la conversion ; tout le reste a
  ete paye en essais :
  - **L'AVANT DOIT REGARDER −Y DANS BLENDER.** L'exporteur glTF envoie +Y sur −Z, et le
    jeu a son avant en +Z : lire la scene « a l'endroit » donne une voiture qui roule en
    marche arriere. Le sens se deduit des roues du modele (`FR`/`FL` contre `RR`/`RL`),
    et a defaut des **points de contact au sol** (`essieux_par_le_sol` : toute voiture
    touche le sol par ses quatre pneus) — c'est ce qui a sauve la F1, un seul maillage
    sans rien de nomme ;
  - **ON CALE SUR L'EMPATTEMENT, PAS SUR LA LONGUEUR.** Le jeu place SES roues a
    z = +1,38 et −1,56 : ce sont les essieux qu'il faut faire coincider. Caler sur la
    longueur decale les roues de quarante centimetres, et c'est la seule chose qu'on
    voit a l'ecran (« les pneus ne sont pas au bon endroit ») ;
  - **MAIS CE JEU A DES PROPORTIONS DE KART** — empattement 2,94 pour une caisse de
    3,52, soit un rapport de 1,2 quand une vraie voiture est a 1,75. Caler l'empattement
    d'une Senna donne donc 5,13 m et elle deborde de la piste. On garde l'empattement et
    l'on **comprime ce qui depasse devant et derriere** (`--long=`), en epargnant une
    marge de 0,40 autour de chaque axe : sans elle, un modele qui apporte ses propres
    roues (la F1) se retrouve avec quatre demi-lunes. La largeur se ramene a part
    (`--larg=`), X et Y ensemble — sinon la voiture sort en tranche de pain ;
  - **LE JEU N'AFFICHE PAS LES TEXTURES.** Une voiture texturee arrive BLANCHE, UV,
    image et `baseColorTexture` pourtant corrects (verifie des deux cotes). Il ne lit
    que la couleur de base d'un materiau. `cuis_texture` echantillonne donc la texture
    au centre de chaque triangle et la reduit a quatorze aplats, un materiau par
    couleur : la livree est **cuite dans la geometrie**. Deux details : on reduit
    l'image a 1024 et pas a 256 — a 256 le redimensionnement MOYENNE un pneu noir avec
    le rouge voisin et la roue sort rose — et l'on remappe les sommets par couleur, sans
    quoi le fichier passe de 1,2 Mo a **9** ;
  - **LES ROUES DU JEU SONT EN DRACO, ON NE PEUT PAS Y TOUCHER** (24 novembre 2026).
    Son `car.glb` declare `KHR_draco_mesh_compression` : les accessors des `Wheel` n'ont
    **pas de `bufferView`**, leur geometrie vit dans un flux compresse. Tout ce qu'on
    croyait leur faire — rapetisser, descendre — ne faisait donc **rien, en silence** :
    la fonction parcourait 37 accessors et n'ecrivait pas un octet, et la voiture restait
    perchee sur des pneus de 0,33 de rayon pour une caisse de 0,86 de haut (« les
    voitures sont encore trop hautes, ca se voit surtout dans le garage »). Le piege
    general : **un accessor sans `bufferView` n'est pas vide, il est COMPRESSE**.
    `remplace_roues` les redessine donc entierement — un cylindre d'axe X et deux jantes,
    en materiaux `Tire` et `Rim` pour que le Garage du jeu continue de les peindre — et
    le pneu est pose pour que son BAS reste a −0,33 du moyeu quel que soit le rayon : le
    jeu place le centre de roue a hauteur fixe, un pneu plus petit centre dessus
    flotterait au-dessus de la piste.
  - **ON NE PEUT PAS SUPPRIMER LES ROUES DU JEU.** Vider les primitives d'un `Wheel`
    fait tomber PolyTrack sur « Mesh "Wheel0" is not a valid mesh », ecran d'erreur
    compris : il les charge par leur nom et exige un maillage. Pour un modele qui
    apporte les siennes, on les reduit a un point et on les descend de quatre unites
    (`redimensionne_roues(..., 0)`). Le meme outil les rapetisse a 72 % pour les autres
    voitures : elles sont enormes — rayon 0,33 pour une caisse de 0,72 de haut — et
    **seul le dessin bouge**, la physique etant en WebAssembly et ne lisant pas les
    modeles. **UN PNEU RAPETISSE DOIT REDESCENDRE** : le jeu pose le centre de la roue
    a y = −0,01, donc reduire autour du moyeu souleve le bas du pneu d'autant — a 72 %,
    les quatre roues flottaient **neuf centimetres** au-dessus de la piste et la voiture
    avait l'air perchee sans qu'on sache le nommer (« les voitures sont trop hautes par
    rapport aux roues »). On redescend le moyeu de ce qu'on a retire ;
  - **LA LARGEUR EMMENE LA HAUTEUR AVEC ELLE**, d'ou `--haut=` en plus de `--larg=` :
    ramener la F1 a 1,75 de large l'avait GRANDIE de 6 %, et une monoplace plus haute
    que large de moitie ne ressemble plus a une monoplace. L'ecrasement se fait depuis
    le SOL, pour que les roues restent posees.

  Et deux pieges d'outil, tous deux muets : l'exporteur glTF de Blender 3.6 **meurt**
  sur un materiau specular/glossiness (`ZeroDivisionError` dans `specular_calculation`,
  et rien ne parle de materiaux) — on remplace donc les materiaux par un `Principled`
  neuf ; et un `.obj` sort souvent **couche le long de X**, d'ou une F1 en travers de la
  piste tant qu'on ne regarde pas quelle dimension est la plus grande.

  **LE PIEGE DU PBR, deja paye sur Virages** : mettre `metallicFactor` a 0,35 sur la
  carrosserie l'a fait virer au **gris sombre** — un materiau metallique ne fait que
  REFLETER, et sans carte d'environnement il n'a rien a refleter. Un vernis, c'est une
  surface **lisse** (`roughness` bas, `metallic` a zero), pas du metal.

- **CETTE CARTOUCHE N'A AUCUN CHROME** (22 novembre 2026). Elle a eu la barre des
  autres — les touches a utiliser, un bouton « site officiel », un bouton « fermer » —
  et Antoine l'a fait retirer en entier. Deux raisons, et la seconde ne se voit qu'en
  jouant : la console fait **un neuvieme de l'ecran**, ou 34 px de barre valent un
  dixieme de la hauteur ; et **ce jeu porte deja son tableau de bord en BAS de son
  image** (chrono, vitesse, ecart), que la barre coupait — pour annoncer des touches
  qu'on apprend en une seconde. Ne reste que le geste qu'on ne peut pas prendre au jeu,
  revenir au rayon : un **`✕` pose PAR-DESSUS** (`#polyQuitte`), dans le coin
  **haut-droit** — le seul que PolyTrack laisse libre, Exit/Watch et le nom de la piste
  tenant le haut-gauche —, pale tant qu'on ne le touche pas. Regle generale pour une
  cartouche relayee : **regarder ou le jeu met SON interface avant de poser la notre**,
  et ne rien poser qu'on puisse lui laisser.

- **YOUTUBE — ON NE PREND DE CHEZ EUX QUE LE LECTEUR** (27 novembre 2026,
  `public/jeu/tube/`, bloc YOUTUBE de `server.js`, controles 6 a 8 de `test/arcade.js`).
  Demande en fenetre (« je pourrais avoir youtube dans l'app ? genre comme l'arcade, une
  fenetre que je peux bouger et mettre en full screen ») : c'est une **cartouche du
  rayon**, et rien dans Gaming. La fenetre etait deja la — on herite du deplacement, de
  la poignee, du pli et du plein ecran sans une ligne.
  **TROIS CHOSES DECIDENT DE TOUT, ET AUCUNE NE SE VOIT DEPUIS LA PAGE** :
  - **`youtube.com` NE S'ENCADRE PAS.** L'accueil, `/results` et `/watch` repondent
    `x-frame-options: SAMEORIGIN` : le cadre reste **blanc et muet**, sans erreur ni
    evenement. Seul **`/embed/<id>`** est sans cet en-tete (releve au curl, c'est la
    premiere chose a refaire si ca casse). D'ou une page intermediaire a nous : elle
    porte la recherche et la liste, et n'encadre que le lecteur. Le controle 7 garde
    qu'aucune adresse `youtube.com` n'est jamais posee dans un `src`.
  - **LE NAVIGATEUR NE PEUT PAS CHERCHER** : pas de CORS chez eux. La recherche part du
    VPS (`GET /api/yt/search?q=`), et **avec le token** — la page appelle une route
    derriere l'auth, sans lui elle recoit 401 et on l'impute a YouTube.
  - **ET SANS COOKIE DE CONSENTEMENT, YOUTUBE REPOND UN MUR** : 200, 1,8 Mo, et **zero
    resultat**, ce qui se lit comme « rien trouve » alors que la requete n'a jamais ete
    lue. `CONSENT=YES+cb` suffit — mesure sur la meme requete : **0 video sans lui, 45
    avec**. C'est la premiere chose a verifier le jour ou la liste revient vide.

  On parle a **InnerTube** (`/youtubei/v1/search`), l'API que la page de YouTube
  s'adresse a elle-meme, et non a `/results` : la meme donnee en **700 ko de JSON
  structure** au lieu de 1,6 Mo de HTML ou il faut peigner `ytInitialData` a la regex —
  et ou le bloc utile commence au **909e kilo-octet**, donc hors de portee de la coupe a
  400 ko de `linkGet` (c'est pour cela que `ytPost` lit jusqu'a 4 Mo : un JSON tronque
  echoue sans dire pourquoi). Ni cle, ni quota. En echange c'est une porte non
  publique : `ytVideos` **cherche une FORME** (`videoRenderer`) par une marche en
  profondeur au lieu de suivre un chemin — les resultats sont enfouis sous six niveaux
  de `contents`/`sectionListRenderer`, et une pub ou un bandeau « les internautes
  recherchent aussi » s'y intercalent d'une requete a l'autre. Un chemin ecrit en dur
  marche le jour ou on l'ecrit.

  **LE PLEIN ECRAN TRAVERSE TROIS CADRES** — l'app → `#arcadeFrame` → `#tubeCadre` → le
  lecteur — et il suffit qu'**un** maillon oublie la permission pour que le bouton du
  lecteur **ne fasse rien du tout** : pas d'erreur, pas de message, il repond a vide.
  Les deux premiers la portaient deja ; le notre porte `allowfullscreen` **et**
  `allow="fullscreen"` (l'attribut historique et la Permissions Policy, les navigateurs
  ne lisant pas le meme selon leur age).

  **« VIDEO UNAVAILABLE SUR TOUTES » — TROIS CAUSES, LE MEME ECRAN** (le jour meme).
  Premiere ouverture, et chaque video repond « Video unavailable » : or elles etaient
  parfaitement integrables — `oembed` rendait **200 et le bon titre** pour chacune, ce
  qui est le test a faire en premier (il repond **401** quand le proprietaire interdit
  l'integration). Le message vient donc du LECTEUR, qui s'est charge : ni CSP, ni DNS,
  ni cadre refuse. Trois choses rendent cet ecran-la, aucune ne se lit dans la console,
  et les trois ont ete corrigees ensemble :
  - **`youtube-nocookie.com` ne joue qu'avec un consentement enregistre**, qu'un cadre
    tiers sans stockage ne peut pas obtenir — et c'est le domaine que visent les regles
    des bloqueurs de contenu. Il a l'air plus propre, il est plus fragile :
    `www.youtube.com/embed/` est sans `x-frame-options` lui aussi (mesure au curl) et
    s'encadre exactement pareil ;
  - **`origin=` doit etre pose** : c'est ce que demande l'IFrame Player API, et un cadre
    imbrique trois fois n'a aucun autre moyen de dire d'ou il parle ;
  - **pas d'`autoplay`** : iOS refuse de lui-meme une lecture non demandee, et un refus
    d'autoplay dans un cadre se solde par un ecran d'erreur au lieu du bouton de
    lecture. Le geste a deja eu lieu — on a tape la video pour l'ouvrir.

  **ET CE VPS NE PEUT PAS JUGER UNE LECTURE** : son IP est bloquee par YouTube
  (`/youtubei/v1/player` rend `LOGIN_REQUIRED — Connectez-vous pour confirmer que vous
  n'etes pas un robot`). Toute mesure de lecture faite d'ici rend « indisponible »,
  quelle que soit la cause reelle. Ce qui se verifie ici : les en-tetes (`x-frame-options`),
  l'integrabilite (`oembed`) et la recherche. Ce qui ne se verifie que sur l'appareil :
  la lecture. Le test qui tranche, en un geste : ouvrir
  `https://www.youtube.com/embed/<id>` dans un onglet du navigateur — s'il dit la meme
  chose hors de l'app, c'est l'appareil (bloqueur de contenu, DNS filtrant) et non le
  montage. Les controles **12 et 13** de `test/arcade.js` gardent les trois corrections.

  **LE LECTEUR DIT MAINTENANT POURQUOI IL REFUSE, ET LE SILENCE EST UNE REPONSE.**
  « Video unavailable » reste affiche chez Antoine apres les trois corrections
  ci-dessus — alors que le montage joue ICI de bout en bout : embed de controle, page
  seule par le vrai nom d'hote, et **la chaine complete** (app → console → cartouche)
  rejouee avec `bin/clic.js`, captures a l'appui. Quand les deux cotes ne voient pas la
  meme chose, continuer a corriger a l'aveugle, c'est tirer au sort. Le lecteur, lui,
  SAIT : avec **`enablejsapi=1`** il repond a qui lui envoie `{"event":"listening"}` et
  poste ses `onError` — **2** (identifiant refuse), **5** (lecteur HTML5), **100**
  (video privee ou supprimee), **101/150** (integration interdite). La barre du bas les
  traduit, en rouge, a la place du titre. Et **rien en 7 s** est dit aussi : le lecteur
  n'a pas pu se presenter — bloqueur de contenu, DNS filtrant, reseau. Un cadre muet ne
  se distingue pas d'un cadre lent.

  **ET ELLE PARLE DANS LES DEUX SENS** — lecon du tour suivant, « il n'y a pas d'erreur
  rouge ». Une barre qui ne dit rien quand tout va bien ne distingue pas un lecteur qui
  repond d'un canal qui n'a **jamais** parle : le silence voulu et le silence subi se
  ressemblent trait pour trait. Trois etats desormais, toujours visibles a la place du
  titre : **gris** tant qu'on attend, **vert avec le titre de la video** quand elle est
  chargee, **rouge** sinon. Et la preuve qu'une video est chargee, c'est son **titre
  rendu par le lecteur** (`infoDelivery.videoData.title`) : `onReady` ne dit que la
  presence du LECTEUR, et « Video unavailable » s'affiche avec un lecteur parfaitement
  vivant, sans la moindre `onError`. D'ou deux rouges distincts au bout de 7 s — « n'a
  pas repondu » (il ne s'est pas charge : bloqueur, DNS, reseau) et « repond mais ne
  charge pas la video » (YouTube la refuse sur cet appareil-la).

  **ET VOICI CE QUE C'ETAIT : « VIDEO UNAVAILABLE, MAIS VERT ».** Le lecteur se charge,
  rend le TITRE de la video — donc il la connait —, et c'est a la **LECTURE** que
  YouTube la refuse : **aucune `onError`**, et un ecran qui ne dit pas pourquoi.
  Reproduit sur le VPS en envoyant `playVideo` au lecteur (ce qu'aucune capture
  precedente ne faisait : elles photographiaient la vignette et le bouton, pas une
  lecture) — et la, l'ecran l'ecrit en clair : **« connectez-vous pour confirmer que
  vous n'etes pas un robot »**. C'est l'**IP** qui est jugee non fiable, pas la video.
  Chez Antoine, meme cause probable : relais prive iCloud, VPN, ou **exit node
  Tailscale** — tout ce qui fait sortir le trafic par une adresse que YouTube n'aime
  pas. La cartouche, elle, n'y est pour rien.

  **SA SIGNATURE SE LIT DANS LES ETATS DU LECTEUR** : `-1 → 3 → -1` (releve au banc) —
  il met en memoire tampon, puis renonce ; un lecteur sain fait `-1 → 3 → 1`. On ne
  guette donc pas un message qui ne viendra jamais, **on guette le renoncement**, et la
  barre le dit avec sa cause. Le lien « ouvrir sur YouTube » devient alors un **bouton
  rouge** : une ligne qui explique sans offrir d'issue laisse devant le meme ecran noir.

  **CE N'EST PAS REPARABLE D'ICI**, et il faut le savoir avant d'essayer : relayer le
  flux par le VPS ne servirait a rien — son IP est refusee pour exactement la meme
  raison (`/youtubei/v1/player` y rend `LOGIN_REQUIRED`). La seule sortie est d'ouvrir
  la video chez YouTube, dans une app ou un onglet qui a une session. Controle **15** de
  `test/arcade.js`.

  **On ne charge PAS `iframe_api`** pour cela : ce serait un script de plus a prendre
  chez eux, donc une cinquieme chose susceptible d'etre bloquee, et son silence
  ressemblerait exactement a celui qu'on cherche a expliquer. Le canal `postMessage`
  brut suffit — c'est ce que l'API utilise en dessous. Verification : `?v=<id>` ouvre
  une video sans toucher la page (c'est pour cela que ce parametre existe), et un
  identifiant bidon bien forme rend **« le lecteur refuse (150) »** en moins de deux
  secondes. Controle **14** de `test/arcade.js`.

  Deux details qui ne se devinent pas : **`playsinline=1`**, sans quoi iOS prend l'ecran
  entier des la lecture et sort de la fenetre — exactement ce qu'on ne veut pas par
  defaut ; et le lecteur est **arrete au PLI** (`{pd:'plie'}`), pas seulement a la
  fermeture — repliee, la console garde sa page, et une video continuerait de jouer dans
  une fenetre de trente pixels de haut. C'est la meme regle que la pause du donjon.

  **CE QU'ON N'AURA PAS, et il vaut mieux le savoir avant de le chercher** : le COMPTE
  d'Antoine — abonnements, historique, playlists, Regarder plus tard. Il faudrait un
  OAuth Google, et la connexion ne peut pas se faire dans un cadre puisque youtube.com
  ne s'encadre pas. Le remplacant honnete, le jour ou la question revient, est une liste
  de chaines tenue sur le VPS et lue par leur **flux RSS**
  (`/feeds/videos.xml?channel_id=`, gratuit et stable, les 15 dernieres video). Les pubs
  du lecteur restent, et quelques videos refusent l'integration : le lecteur affiche
  alors son propre message, d'ou le lien « ouvrir sur YouTube » de la barre du bas.

- **SEA OF PIRATES — LE DEUXIEME JEU RELAYE, ET IL A COUTE UN EN-TETE** (27 novembre
  2026, `/pirates/`, `sopRelais` dans `server.js`). Demande comme PolyTrack (« j'aime
  bien le jeu sea of pirates sur crazygames, possible de l'avoir dans l'app gaming ? »),
  et la lecon est que **le releve se refait a chaque fois** : ce jeu-la n'a presque aucun
  des verrous du precedent, et le relais tient en trois fois moins de code.
  Ce qu'on a mesure avant d'ecrire une ligne :
  - **le slug du portail n'est pas celui qu'on croit** : `/game/sea-of-pirates` rend
    **404**, le vrai est `sea-of-pirates-wgp`. Il se trouve par leur recherche
    (`https://api.crazygames.com/v3/en_US/search?q=...` — le parametre est `q`, et `query`
    rend une liste vide sans dire pourquoi) ;
  - **le jeu est auto-heberge sur leur CDN**, pas chez un auteur :
    `sea-of-pirates-wgp.game-files.crazygames.com/sea-of-pirates-wgp/<build>/index.html`,
    adresse lue dans le `loaderConfig` de la page du portail. Le `<build>` est un entier
    qui monte a chaque mise a jour (9 le 27 novembre, pour un jeu publie la veille : il
    bouge toutes les semaines) — d'ou la meme regle que PolyTrack, **le numero dans le
    chemin** et jamais dans la cartouche ;
  - **le seul verrou est un REFERER**, et il ne porte que sur le DOCUMENT : sans lui le
    CDN rend **403** sur `index.html` et **200** sur n'importe quel asset. Avec
    `referer: https://www.crazygames.com/`, la reponse arrive — et elle ne porte **ni
    `x-frame-options` ni CSP**. Il n'y avait donc rien a arracher, juste un en-tete a
    poser ;
  - **le bundle ne se verifie pas** : aucun `location.hostname`, aucun test d'iframe,
    aucune `ancestorOrigins`. C'etait le dernier mur de PolyTrack, celui qui a coute un
    patch de bundle a la volee ; ici il n'existe pas, donc **rien du JS n'est relu** — il
    traverse en flux, compression du CDN comprise (`content-encoding` et `content-length`
    GARDES : un corps qu'on ne touche pas reste exact, et 600 ko de bundle n'ont pas a
    etre bufferises) ;
  - **le serveur de parties n'a pas besoin de relais** : `wss://crazy-pirates-eu.fly.dev`
    accepte **n'importe quelle `Origin`** (poignee de main 101 verifiee depuis une
    origine quelconque) et son `/health` repond `access-control-allow-origin: *`. Il
    suffit de le NOMMER dans notre CSP. Corollaire a retenir : **mesurer l'`Origin` avant
    d'ecrire un relais d'API** — celui de PolyTrack existe parce que kodub rend 403, pas
    par principe.

  **LE COMPTE CRAZYGAMES NE PEUT PAS SUIVRE, et ce n'est pas un reglage.** Leur SDK ne
  regarde pas le domaine : il **crie a ses fenetres parentes** (`checkCrazyGamesGF` en
  postMessage, jusqu'a l'arriere-grand-parent) et attend la confirmation de LEUR
  cadre-de-jeu. Personne ne repond sous notre origine, donc au bout de 7 s
  `environment` passe a `disabled` : pas de compte, pas de pub, pas de lien
  d'invitation. Le jeu est **ecrit pour ca** (`init()` rend `false`, tout ce qui en
  depend est saute) et repart sur un invite dont la cle `{gid, secret}` vit dans notre
  `localStorage`, la carriere etant gardee contre elle sur leur serveur de parties :
  Antoine a donc ici un pirate a lui, durable, multijoueur compris, qui **ne fusionnera
  jamais** avec celui de crazygames.com. L'autre demanderait d'encadrer LEUR page (qui
  refuse le cadre) et d'y faire traverser son cookie de session — du proxy
  d'identifiants pour un tiers servi sous notre origine, ce que la regle du relais
  interdit. Tranche le jour meme : **pas de sortie `↗` vers le site**, la question est
  close. Benefice collatéral : le module publicitaire est eteint avec le reste, et
  `script-src 'self'` (sans `sdk.crazygames.com`) le garde eteint.

  **CE QU'ON REECRIT QUAND MEME : LE DOCUMENT, POUR LE SON** (`sopInjecte`, `SOP_PONT`).
  Onze ko lus et rendus avec un `<script>` de plus en tete de `<head>` — la partie SON de
  `POLY_PONT`, recopiee et non partagee, parce que `test/vm.js` lit chaque pont par une
  expression qu'il `eval` et qu'un bout commun extrait en constante le rendrait aveugle.
  Sans ce pont il n'y a **aucune prise** sur le son d'un jeu tiers : pas de volume de
  page, pas d'`<iframe muted>`, et le `display:none` du pli arrete le rendu mais pas la
  musique. Le pont est **muet par defaut** — il faut `?son=1` dans l'adresse, et seules
  la cartouche (`sopSrc`) et la tuile Gaming le posent.

  **LA MANETTE : LE JEU N'A PAS DE GAMEPAD API DU TOUT** (`SOP_MANETTE`, 27 novembre
  2026). Mesure avant d'ecrire une ligne, sur les **14 morceaux decompresses** du bundle
  (1 070 ko) : `getGamepads`, `gamepadconnected`, `GamepadButton` — **zero occurrence**.
  Sea of Pirates ne regarde jamais une manette, donc il n'y avait rien a reparer ni cote
  cadre ni cote Permissions Policy : `allow="gamepad"` etait bien pose, et ce n'etait pas
  la question. **C'est le reflexe a garder** : avant de soupconner le cadre, grepper le
  bundle — un jeu clavier-souris reste muet quelle que soit la plomberie.

  Ce qu'il lit, en revanche, est **entierement imitable**, et sa carte est en clair dans
  le bundle : `keydown`/`keyup` sur `window` dont il ne tire que **`e.code`**
  (`{Space:jump, ShiftLeft:sprint, KeyC:crouch, KeyF/KeyE:interact, KeyQ:cancel,
  KeyR:reload, KeyV:view, KeyT:shotType, KeyX:centre}` et `KeyW/KeyS/KeyA/KeyD` ou leurs
  fleches pour la barre), `mousedown`/`mouseup` (bouton **0** = `primary`, on tire ;
  bouton **2** = `aim`, on vise), et `mousemove` dont il ne lit que
  **`movementX`/`movementY`**. Surtout : **aucun `isTrusted` nulle part** sur les 14
  morceaux, donc des evenements fabriques passent pour de vrais. D'ou un second pont
  injecte a cote de celui du son — croix et stick gauche vers ZQSD, A/B/X/Y vers
  `Space`/`KeyQ`/`KeyF`/`KeyV`, LB/RB vers `KeyT`/`KeyX`, L3/R3 vers
  `ShiftLeft`/`KeyC`, **LT/RT vers les boutons de souris 2 et 0**, stick droit vers
  `mousemove`, et `select + start` qui poste `{pd:'quitterJeu'}` au parent comme
  `public/jeu/sortie.js` (le `Tab` du lanceur ne traverse pas un cadre tiers).

  Trois details qui ne se devinent pas :

  - **on n'emet que les changements d'etat**, jamais l'etat a 60 Hz : un `keydown` par
    image remplirait le jeu d'`e.repeat`, qu'il filtre — la touche ne serait jamais
    tenue. D'ou le `pose(cle, on)` qui compare avant d'emettre ;
  - **le voulu d'abord, la difference ensuite.** La croix ET le stick gauche menent aux
    memes touches ; les poser l'un apres l'autre ferait relacher ce que l'autre tient.
    Un tour construit `v = {}`, le suivant seul emet ;
  - **LE STICK DROIT A DEMANDE UN VERROU FEINT** (corrige le 27 novembre 2026 au soir).
    Premiere version : la camera ne tournait **que si l'on tirait en meme temps**, et ce
    symptome-la dit tout. Le jeu n'accumule son `_look` que si
    `pointerLocked || _dragLook` ; or un `mousedown` bouton 0 hors capture met justement
    `_dragLook = true`. La gachette ouvrait donc la camera par effet de bord, et rien
    d'autre ne l'ouvrait : a la manette seule on ne clique jamais, donc la souris n'est
    jamais capturee. **Compter sur le clic du joueur etait l'erreur** — et le reparer en
    demandant `requestPointerLock` nous-memes est impossible, Chrome exige un geste
    utilisateur qu'un appui de manette ne donne pas.

    Ce qui marche : **feindre la capture**. `pointerLocked` est recalcule par le jeu dans
    `document.pointerLockElement === this.element` ; on redefinit donc ce getter et on
    emet `pointerlockchange`. Trois precautions qui font tout :

      - **on ne devine aucun canvas** — il y en a six une fois le jeu charge. L'element
        se trouve par une **sonde** : `_onContextMenu` du jeu ne fait qu'une chose,
        `preventDefault()` si `pointerLocked`, donc un `contextmenu` fabrique de cible
        `window` est un **oracle** qui repond oui exactement quand le jeu se croit
        capture. On essaie chaque canvas, du plus grand au plus petit, jusqu'a ce que
        l'oracle reponde — et si l'oracle repond oui des le depart (quelqu'un d'autre
        annule les `contextmenu`), il ne vaut rien et on prend le plus grand canvas.
        Un evenement non fiable ne declenche aucune action par defaut : rien ne s'ouvre
        a l'ecran, rien ne tire. Repete toutes les 1,5 s, le jeu etant encore dans son
        menu au premier essai ;

        **ET SURTOUT PAS UN APPUI FANTOME** — c'etait la premiere version, et elle a
        coute un deuxieme aller-retour. L'idee etait de faire appeler
        `requestPointerLock` au jeu en lui envoyant un `mousedown` bouton 0. Mais
        `lockFirst = !nm` ou `nm` vaut **« ecran tactile + pointeur grossier »** : sur
        le telephone et la tablette d'Antoine, `lockFirst` est FAUX, le jeu n'appelle
        jamais `requestPointerLock`... et ce meme `mousedown` tombe directement dans
        la branche qui tire. Resultat vecu : **un coup de canon toutes les deux
        secondes**, indefiniment, puisque l'element n'arrivait jamais. Regle a garder :
        **on ne fabrique jamais un appui pour poser une question.** Le patch de
        `requestPointerLock` est conserve — sur un vrai ordinateur il donne l'element du
        premier coup — mais il n'est plus le moyen principal ;
      - **un VRAI verrou passe toujours avant le notre**, et un clic de souris nous
        retire 3 s — sans quoi le clic ne serait plus qu'un tir et la capture reelle
        n'arriverait jamais ;
      - **la vraie souris est filtree pendant qu'on feint.** Le jeu se croit capture :
        promener le curseur vers la croix de fermeture ferait tourner le bateau. Le pont
        enveloppe donc le `mousemove` que le jeu inscrit — c'est possible parce qu'il
        est pose en tete de `<head>`, avant le module — et `removeEventListener` suit
        par une table, sinon le jeu ne pourrait plus se defaire de son propre ecouteur.

    (Et Chrome ne rend les manettes qu'apres un appui, cadre focalise : regle de l'API,
    pas du jeu.)

  **LES MENUS AUSSI** (27 novembre 2026, « dans le main menu tu peux activer la manette
  aussi ? »). Titre, equipage, pause, reglages : ce sont des `<button>` HTML, pas du
  canvas. Le pont les parcourt donc **au focus**, a la facon d'une console — croix ou
  stick gauche pour viser (le plus proche DANS la direction poussee, l'ecart de travers
  comptant double, sinon on saute a l'autre bout du panneau), **A** valide, **B** envoie
  echap, et un liseré ambre dit ou l'on est. Tant qu'un menu est a l'ecran la barre est
  **relachee** et la manette ne parle plus au bateau : sinon on appareillerait en
  choisissant un reglage.

  **LE MODE MENU SE PREND A LA MAIN — ON NE LE DEVINE PLUS** (28 novembre 2026, apres
  trois echecs). Les trois auto-detections essayees, et ce qui les a tuees :

  1. « tout bouton visible **hors** `.cp-hud` » → `.cp-hud` est justement la couche que
     ce jeu laisse vide ; ses commandes a l'ecran vivent dans `k-zone`, `cpt-dock`,
     `kit-ribbon`, `cpx`. Sur un ecran tactile elles sont toutes affichees ;
  2. une **liste de couches nommees** (`.kit-sheet`, `.cp-title`, `.cpl-root`…) → le
     panneau d'equipage affiche sur le cote EST un `.cpl-root` ;
  3. « et la couche doit **barrer l'ecran** » → l'icone de messagerie en haut a gauche
     passait encore.

  A chaque fois le meme degat, et le pire possible : **le jeu ne repond plus**. La lecon
  depasse ce jeu — **deviner l'intention dans le DOM d'une interface qu'on n'a pas
  ecrite est un pari qu'on perd**, et ici le pari est deraisonnable : un faux positif
  retire au joueur sa barre, un faux negatif coute un appui. Donc la manette **pilote
  toujours le bateau**, et le mode menu **se tient a la main** : **L + R ensemble**, et
  rien d'autre (28 novembre — une bascule se perd de vue, un maintien se voit). Relaches,
  on est sur le bateau ; on ne peut donc pas rester coince. Et tant qu'il n'y a rien a
  viser, le maintien **ne fige pas la barre** : on retombe sur les commandes du jeu.

  Ces deux gachettes servent donc deux fois — seules elles changent d'arme, ensemble
  elles tiennent le menu —, d'ou la precaution qui ne se devine pas : **le maintien
  n'emet aucun cran de molette**, sinon on changerait d'arme chaque fois qu'on ouvre un
  menu.

  **UN PIEGE DE MESURE, pour le prochain banc** : ce jeu pose `pointer-events:none` tres
  largement, et un bouton temoin injecte sans `pointer-events:auto` est **invisible a
  `elementFromPoint`** — c'est le canvas qui repond. Le pont a l'air casse alors que
  c'est le decor d'essai qui n'est pas cliquable.

  **LE + OUVRE LES REGLAGES** (demande du 27 novembre). Aucune touche ne les ouvre —
  mesure faite sur `Tab`, `Escape`, `KeyP`, `KeyM` : rien. C'est un bouton du HUD, en
  haut a droite (`cp-menu-btn`), et le pont le clique ; a defaut, le cliquable visible
  le plus a droite de la bande du haut. Start agit **au relachement** et seulement si
  `select` n'a pas suivi : `select+start` quitte, et on presse toujours l'un une image
  avant l'autre. **Represse, il referme** le panneau au lieu d'en rouvrir un (`ouvert()`
  tranche) ; il ne touche plus au mode menu, qui appartient a L+R.

  **ET SORTIR, C'EST REFERMER SON PANNEAU** (28 novembre). Premiere version : on
  envoyait `Escape` — qui ne ferme rien dans ce jeu, mesure faite. Le panneau restait
  donc ouvert et le jeu restait dans son etat « modal » : on retrouvait le bateau **sans
  barre ni camera**, et comme l'ecran avait l'air normal, la cause n'etait nulle part.
  `ferme()` reclique donc la fermeture du panneau (`kit-close`), ou a defaut le bouton
  du HUD qui l'a ouvert — **et seulement si un panneau est encore ouvert**, un
  interrupteur reclique a vide rouvrant ce qu'on vient de fermer. On rend aussi le focus
  et on re-annonce le verrou feint, pour que le jeu recalcule `pointerLocked`.

  Mesure, ecran tactile emule : panneau de reglages a l'ecran, rien n'est vise et le
  stick rend `KeyW` ; **L+R tenus** → « Graphismes » visé, **aucune molette emise**, et
  le stick ne touche plus au bateau ; bas → « Audio » ; **relaches** → barre rendue,
  `KeyW` a nouveau ; **R seul** → molette +100, l'arme change toujours.

  Et « visible » est l'autre piege.
  Ce jeu laisse ses couches EN PLACE et les fait seulement disparaitre (`cp-fade cp-out`,
  `cpl-off`) : sur un ecran de titre efface, `offsetParent` repond oui, `getBoundingClientRect`
  rend un vrai rectangle, et `elementFromPoint` **aussi** — une opacite nulle reste
  hit-testable. Mesure faite : six boutons « visibles » (`Create crew`, `Practice vs
  AI`...) alors que l'ecran montre la mer. D'ou `opq`, qui **remonte les parents en
  multipliant les opacites** et s'arrete au premier `display:none` / `visibility:hidden`.
  Le relevé coute une passe de style : il est fait **5 fois par seconde**, pas 60.

  **L ET R CHANGENT D'ARME** (demande du 27 novembre). Le jeu n'a pas de touche « arme
  suivante » : ce qu'il a, c'est un **accumulateur de molette signe** (`_wheelAcc` →
  `wheelSteps` dans son relevé d'entrées), et son sélecteur radial s'appelle d'ailleurs
  `cpc-wheel`. LB et RB emettent donc **un cran de molette** chacun, −1 et +1, un par
  appui — une molette ne se tient pas. La carte complete (28 novembre) : A sauter,
  **B courir** (`ShiftLeft`), X interagir, Y type de tir, LB/RB arme −/+ **et tenus
  ensemble le mode menu**, LT viser, RT tirer, R3 vue premiere/troisieme personne,
  croix et stick gauche la barre, stick droit la camera, **− la carte**
  (`cpn-map-btn`, `aria-label="Sea chart"`), **+ les reglages**, select+start quitter.
  Le clic du stick gauche est libre, et `KeyQ` (annuler), `KeyC` (s'accroupir), `KeyX`
  (recentrer) ne sont plus relies.

  **UN PIEGE QUI S'EST PAYE SUR LE `-`** : le HUD de ce jeu s'efface et se refait, et
  `document.querySelector(".cpn-map-btn")` rendait obstinement un bouton **cache**
  pendant qu'un autre, identique, etait a l'ecran. Le bouton ne faisait rien, et rien ne
  le disait. D'ou `premier(sel)` — le premier **visible**, pas le premier du document —,
  utilise aussi pour `kit-close` et `cp-menu-btn`.

  Mesure du pont lui-meme, manette factice dans un vrai Chrome (`bin/clic.js`) : A →
  `kd:Space`/`ku:Space`, stick avant → `kd:KeyW`, RT → `md:0`, stick droit → `mm:14,0`,
  `select+start` → `quitterJeu`. Et apres la correction du soir : **0 tir fantome** en
  4 s, l'oracle trouve le canvas 900x700 parmi les six, le jeu repond « je me crois
  capture », et le stick droit seul rend `mm:16,-9` sans qu'on touche a la gachette.
  En jeu, sur le ponton, **rien n'est vise** — la detection ne se declenche pas sur le
  HUD. Menu temoin pose dans la page : `Jouer` visé d'office, bas → `Reglages`, bas →
  `Quitter`, haut → `Reglages`, **A** clique bien `Reglages`, et le menu retire rend la
  main au bateau. Barre tenue puis menu ouvert : le `KeyW` est **relache** a l'ouverture
  et le stick pousse n'emet plus rien. Sept controles dans `test/vm.js`.

  **IL EST AUX DEUX ENDROITS, ET C'EST LA MEME PAGE.** Cartouche de l'arcade (`#sop`,
  `carteSeaOfPirates`, a cote de PolyTrack : les deux jeux relayes se suivent, le jour ou
  l'un casse on vient regarder l'autre) et tuile de l'univers Gaming
  (`/pirates/?son=1`, icone fournie par Antoine, centree sur son fond noir comme une
  icone d'app). Rien n'est duplique — exactement la regle posee le 26 novembre pour les
  echecs, PolyTrack et Emerald Pasta.

  **CE QUE CE RELAIS COUTE**, et c'est le meme prix que `/poly/`, accepte en connaissance
  de cause : servi sous notre origine, ce jeu est du code tiers qui **peut atteindre
  `window.parent` et nos routes**, `/api/shell` comprise. Les bornes sont les memes — pas
  d'`allow-top-navigation`, deux hotes nommes en dur et rien d'autre de joignable, aucun
  cookie qui traverse dans un sens ni dans l'autre, et `connect-src` ferme sur le seul
  serveur de parties.

  **VERIFIE POUR DE VRAI, pas sur plan** (`bin/clic.js` contre une instance d'essai) :
  le jeu charge ses 121 fichiers, construit son canvas et son ecran-titre, appelle le
  `/health` du serveur de parties a travers notre CSP, et n'emet **aucune** erreur ; les
  trois seules requetes refusees sont celles qu'on refuse expres (le SDK, deux appels
  GameAnalytics). Le pont repond (`running` → `suspended` → `running`), la carte de
  l'arcade ouvre le cadre, la tuile Gaming l'ouvre en plein ecran. **Une capture vaut dix
  descriptions** : c'est elle qui a montre l'ecran-titre dore et prouve que le relais
  tenait.

- **LA MANETTE N'ARRIVE PAS DANS UN CADRE QUI NE LA DEMANDE PAS** (27 novembre 2026).
  `navigator.getGamepads()` rend des **trous** dans un iframe sans `allow="gamepad"` —
  c'est la Permissions Policy, dont le defaut est `self` —, et ce defaut se propage a tout
  ce qui vit dessous. Le cadre de l'arcade (`#arcadeFrame`, cote app) ne la demandait pas :
  **aucune cartouche ne pouvait voir la manette**, pas meme l'ecran de choix d'Emerald
  Pasta, et on cherchait un defaut dans le code. PolyTrack, lui, marchait — son cadre
  l'avait depuis le debut, ce qui rendait le symptome d'autant plus trompeur.

  Donc : `allow="gamepad"` sur le cadre de l'arcade **et** sur chacun des cadres de jeu.
  `test/pasta.js` le verifie — c'est le genre d'attribut qu'on oublie en ajoutant une
  cartouche, et le symptome ne ressemble pas a sa cause.

- **LA TOUCHE `TAB` SORT DE N'IMPORTE QUEL JEU** (`public/jeu/sortie.js`, 27 novembre
  2026). Quand un jeu tourne, c'est **son cadre** qui a le clavier : l'app mere ne voit
  plus rien passer — ni `tab`, ni `echap` —, et il n'y a aucun moyen de revenir au
  lanceur sans lacher la manette et viser un bouton. La sortie part donc de la page du jeu
  et remonte par `postMessage` (`{pd:'quitterJeu'}`) : l'arcade referme ce qui est ouvert
  (`sortDuJeu`, qui essaie les sept cadres), puis fait suivre ; l'app range la console et
  reprend le clavier, ou `tab` rouvre la roulette.

  **Ce fut `@` pendant une heure, et ca ne marchait nulle part** : sur un clavier francais
  il s'obtient par une combinaison, et les jeux lisent le **code brut** de la touche — ce
  qui arrivait n'etait donc pas `@`. `tab` n'a pas ce defaut, et le geste se lit : dans un
  jeu elle en sort, dans le lanceur elle ouvre la roulette. (`@` reste accepte, il ne gene
  personne.)

  **ET A LA MANETTE : SELECT + START ensemble** (les boutons « moins » et « plus »). Le
  lanceur Gaming lit deja cette combinaison — mais seulement pour les jeux qu'**il** a
  ouverts, et pendant une partie il laisse tout le reste au jeu (`B` lui appartient). Une
  cartouche ouverte par l'arcade lui est donc inconnue : la manette ne la fermait pas, et
  sans clavier il n'y avait aucune sortie. La combinaison est donc lue **dans la page du
  jeu**, comme la touche — deux boutons ensemble, que personne ne presse par hasard et
  dont aucun jeu ne se sert pour jouer. On ne fait que LIRE la manette : le jeu continue
  de recevoir tout ce qu'il attend.

  Trois choses a savoir : le code ne vit qu'**a un endroit** et chaque page de jeu le
  charge (`<script src="/jeu/sortie.js">`) — la touche a deja change une fois ; une
  cartouche qui a quelque chose a deposer avant de partir pose `window.avantDeQuitter`
  (Emerald Pasta y pousse sa sauvegarde) ; et **le donjon n'a pas de cadre** — il tourne
  DANS `arcade.html`, donc sa touche se capte la-bas, sans quoi le seul jeu ecrit ici
  serait le seul sans sortie.

- **Un jeu du rayon doit se jouer AU DOIGT.** L'arcade s'ouvre sur l'iPad ; un jeu qui
  n'ecoute que `keydown` y est mort, et on ne s'en apercoit pas en le mettant au point
  sur un clavier. `Virages` traite la moitie gauche/droite de la vue comme ses deux
  fleches, en maintien, et suit les doigts par leur `pointerId` — lever le second ne
  doit pas relacher le premier.
