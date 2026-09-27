# pd-cloud

Tu tournes sur le VPS qui heberge phone_director — l'interface web depuis laquelle
Antoine pilote ses agents. Ce n'est pas son Mac.

**Lis `RUNBOOK.md` avant toute intervention sur cette machine.** Il contient ce que
la machine est, comment la refaire integralement, ou vivent les secrets, et surtout
les pieges deja rencontres a l'installation — ils ont tous coute du temps une fois.

Points a ne jamais perdre de vue :

- Les agents tournent sur le **jeton d'abonnement** (`~/.pd-env`). Si tu vois
  « Not logged in », regenere ce jeton — ne bascule **jamais** sur une cle API :
  l'usage reel d'Antoine vaut ~3 030 $/mois au tarif API.
- L'acces a l'app passe par **Tailscale**. Ne publie jamais le port 8787 sur l'IP
  publique : `/api/shell` est un terminal et l'URL n'a pas de jeton.
- Le service est `pd.service` (systemd). Le rechargement a chaud sort en code 75,
  `Restart=always` relance — il n'y a pas de `run.sh` ici.
- Ne supprime jamais `~/.claude/phone_director/runs/` ni `charts/`.
- **DEUX GESTES DU DOIGT SUR LA CONVERSATION**, pour une tablette ou un telephone, ou
  `tab` n'existe pas et ou le bandeau des agents est hors de portee du pouce
  (`brancheGestes`, pose sur `#feed` et `#empty`) : **glisser a plat** passe a l'agent
  suivant (vers la gauche, comme on tourne une page) ou au precedent, **pincer pour
  dezoomer** fait descendre le bandeau des espaces — le geste du multitache d'iPadOS
  pour une vue d'ensemble. Trois choses a ne pas defaire : le glisse emprunte
  `focusSide` MOINS son dernier cran (`glisseAgent`) — au clavier le « VIDE » est un
  cran qu'on vise, au doigt c'est un ecran blanc obtenu en voulant tourner une page ; il
  ne part pas d'un bloc qui deborde (`glisseDepart`), lequel defile lui aussi a
  l'horizontale ; et l'ecouteur qui retient le zoom natif de Safari n'est branche
  qu'**une fois les deux doigts poses** — un `touchmove` non passif laisse en permanence
  sur la conversation retarderait le defilement a un doigt, qui est ce qu'on y fait tout
  le temps.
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
- **SHOWDOWN TOURNE SUR LA VM** (`showdown.service`, `~/showdown`, le depot smogon).
  Il ecoute sur **127.0.0.1:8000** et n'est joignable que par le relais WebSocket de
  `server.js` : `wss://<hote>:8787/api/ps` (`brancheShowdown`). Trois raisons de
  l'heberger : l'IP de ce VPS est **verrouillee** chez eux (« your IP is currently
  locked due to being a proxy » — mesure en connectant une sonde), leur `action.php`
  qui signe les connexions **n'a aucun en-tete CORS**, et surtout c'est notre
  simulateur — formats, regles et Pokemon sur mesure, ce qui est tout l'interet.
  Le port **8000 ne doit jamais etre publie** : `--no-security` fait tomber
  l'authentification des invites, ce qui est voulu en local et inacceptable dehors.
  Le **port en argument** (`start --no-security 8000`) n'est pas cosmetique : sans lui
  `listen()` passe par `cloud-env`, qui rend `0.0.0.0` et **ecrase** le `bindaddress`
  de `config/config.js`.
- **La cartouche Showdown, et la regle qui decide de tout.** Elle est dans le rayon avec
  les autres, a la couleur de la Gold (`#d29922`) : c'est une chose qu'on lance, pas un
  reglage. Un tap ouvre le serveur **officiel** (des adversaires humains, l'echelle), un
  appui long le **simulateur local**. L'ecran garde la forme d'une DS — le combat en haut,
  les actions en bas — et c'est la raison d'avoir ecrit ce client plutot que de forker le
  leur : leur page ne se coupe pas en deux.
  **En ligne, la connexion part du TELEPHONE et jamais du VPS** : l'IP du VPS est classee
  proxy chez eux (« your IP is currently locked ») et toute connexion venue d'ici est
  refusee. Le serveur ne fait qu'une chose, signer l'identite
  (`/api/ps/assertion` → leur `action.php`, qui n'a aucun en-tete CORS et que le
  navigateur ne peut donc pas lire lui-meme). Ne fais jamais passer le jeu en ligne par
  le relais `/api/ps` : il est pour le simulateur **local**, que Safari refuserait
  d'atteindre en `ws://` depuis une page `https`.
  Les **sprites passent par nous** (`/api/ps/sprite/<jeu>/<fichier>`, garde dans
  `~/.claude/phone_director/ps-sprites/`) : poser un fichier du meme nom **remplace** le
  sprite, c'est la porte d'entree de la customisation. La regle de nommage n'est pas
  celle qu'on devine — le **premier** tiret separe l'espece de sa forme, les suivants
  disparaissent (`Necrozma-Dusk-Mane` → `necrozma-duskmane`, `Tapu Koko` → `tapukoko`).
  Le **type et la puissance** des attaques viennent du dex du simulateur local
  (`/api/ps/moves`) : le protocole ne les donne pas, et sans eux les quatre boutons sont
  quatre rectangles gris.
  **Leur serveur peut refuser l'IP du telephone** (« currently locked due to being a
  proxy ») : c'est arrive des le premier essai, sur l'IP d'Antoine. Verifie dans leur
  source — `punishments.ts` pose `#hostfilter` des que `IPTools.getHostType` rend
  `proxy`, et **seul un compte du staff** (`user.trusted`) y echappe. **Aucune ligne de
  code d'ici ne leve ce verrou** : ni un autre nom, ni un compte enregistre, ni le
  relais — qui aggraverait meme les choses, l'IP du VPS etant verrouillee elle aussi.
  Les seules issues sont a eux (appel depuis leur client) ou a lui (autre reseau, VPN
  coupe).
  **MAIS UN COMPTE VERROUILLE JOUE QUAND MEME** — leur `ladders.ts` l'accepte a la
  recherche de combat, il lui retire seulement les surnoms et la **parole**. Le verrou
  n'est donc pas une fin de partie et ne doit jamais eteindre les boutons. Le piege qui
  a coute le premier vrai essai : le serveur annonce le nom **precede de son symbole de
  groupe**, `‽` pour un compte verrouille (`user-groups.ts`). On se cherchait par
  `startsWith`, on ne se reconnaissait pas, et « chercher un combat » restait eteint
  alors que tout fonctionnait. Comparer les **identifiants** (`psMemeNom`), jamais les
  noms affiches. Ne recode pas une enieme tentative de contournement du verrou :
  il n'y en a pas, et il n'en faut pas.
- **Le pare-feu est la deuxieme barriere, et il n'existait pas.** `server.listen` ecoute
  sur `0.0.0.0` et, jusqu'au 20 septembre 2026, aucun filtre ne protegeait l'IP
  publique : `https://213.32.71.93:8787/` **repondait 200** — l'app, ses agents et
  `/api/shell` (un terminal) ouverts a qui scanne. `ufw` est desormais actif
  (`deny incoming`, `allow 22/tcp`, `allow in on tailscale0`, `allow 41641/udp`) et
  active au demarrage. Ne le desactive jamais, et si tu ouvres un port, ouvre-le **sur
  `tailscale0`**, pas « anywhere ».
- **L'arcade ne contient aucune cartouche, et n'en telechargera jamais.** Les dumps
  vivent dans `~/.claude/phone_director/roms/` — hors du depot, donc hors de portee de
  `git add -A` — et c'est Antoine qui les y pose. Le depot ne porte que le lecteur :
  melonDS en WebAssembly (EmulatorJS, vendorise dans `public/vendor/ejs/`, ~1,6 Mo).
  Rien n'est emule sur le VPS : il n'a ni GPU, ni les coeurs pour encoder du 60 fps, et
  un flux video ajouterait un aller-retour reseau sur un ecran TACTILE.
- `~/pd-cloud` est le meme code que la version Mac, avec un drapeau
  `MAC = process.platform === 'darwin'`. Toute correction doit rester valable des
  deux cotes. Apres modification : `node --check server.js && node test/ui.js`
  (353 controles attendus) **et les quatre bancs navigateur** — `node test/layout.js`
  (la mise en page de l'app : le faux DOM de `ui.js` n'a ni largeur ni hauteur, et c'est
  la que se cachait la panne du clic dans l'editeur), `node test/carnet.js` (l'univers
  carnet : canvas, stylet, enregistrement — rien de tout cela ne se verifie ailleurs) et
  `node test/code.js` (l'univers code : 248 controles en **trois passages** — l'atelier en
  grand, l'atelier en fenetre de telephone, puis **l'app entiere avec l'atelier dans son
  cadre**. Le deuxieme passage existe parce que l'arbre y sort du flux de la grille et
  decale tout ce qui suit, ce qui ne se voit sur aucun ecran d'ordinateur ; le troisieme
  parce qu'un iframe qui ne charge pas reste noir sans rien dire. Il compare aussi
  l'arbre de `code.html` a celui d'`index.html`, caractere pour caractere), et
  `node test/arcade.js` (558 controles — l'univers arcade : la manette au stylet, et un
  combat Showdown **rejoue** ligne par ligne sur un faux WebSocket. Il RECOLLE la page
  avant de l'executer — le script de la page, puis les fichiers de `public/jeu/` dans
  l'ordre ou les balises les appellent, puis le script de demarrage : c'est exactement ce
  que fait le navigateur, et l'ordre est LU dans la page pour qu'un quatrieme fichier
  n'oblige pas a y penser. Depuis le
  22 septembre 2026 il couvre aussi le DONJON MYSTERE : un etage ou une salle serait
  injoignable ne se voit qu'apres dix minutes de jeu, et la coupure de l'ecran a deux
  joueurs a pour defaut naturel de clignoter quand on marche sur la limite. C'est la seule piece
  qui ne se controle pas a la main — une inversion de signe dans le pivot se voit comme
  un personnage qui part a gauche quand on tire a droite, et il faut une cartouche et un
  iPad pour s'en apercevoir autrement).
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
  par etage et aucun soin (la regeneration vaut un point tous les douze tours). Deux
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
- **ON COMMENCE AU NIVEAU 10** (`DJ_DEPART`), et non 5 : c'est le niveau ou l'on entre
  dans le deuxieme donjon d'Explorers of Sky, celui ou le jeu commence vraiment. A cinq,
  la plaque du bas etait a moitie vide — une ou deux attaques apprises — et l'on tapait
  faute de mieux.
- **LA VIE VAUT 1,8 FOIS CE QU'ELLE DISAIT** (`DJ_VIE`). Les degats de Donjon Mystere ne
  dependent PAS des PV (attaque, defense, niveau, puissance) : la reserve de vie est donc
  le seul reglage qui allonge un combat sans deformer la formule ni l'equilibre des
  types. Mesure apres : **3,7 a 4,3 coups encaisses**, l'ennemi tombant en 3,4 a 4,6 ; et
  au premier etage d'une descente, 9 a 18 coups, ce qui est la promenade voulue.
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
    l'equipe ») et non dans `gains.niveaux`. Tomber en chemin, c'est le perdre.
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
- **LE SON EST DECLENCHE PAR L'ECRAN, JAMAIS PAR LES REGLES** — et c'est la seule chose
  a comprendre de `public/jeu/donjon-son.js` (quatrieme fichier du jeu, charge par
  `arcade.html` ET `duo.html`, jamais par le salon). En ligne, `djFrappe` tourne sur le
  VPS : un `djSon('coup')` pose dedans ne ferait de bruit sur AUCUN des deux ecrans. On
  OBSERVE donc la partie a chaque image (`djSonVeille`) — les coups qui apparaissent,
  les PV qui tombent a zero, l'etage qui change, le niveau qui monte, la scene
  d'evolution — et l'on sonne ce qui est neuf. Le meme code vaut en local et en ligne,
  parce que les deux recoivent les memes tableaux.
  Trois pieges, tous payes ailleurs avant celui-la : **iOS ne laisse sortir aucun son
  avant un geste** (l'`AudioContext` nait `suspended` — il est donc cree au premier
  `pointerdown`/`keydown`, pas au chargement) ; la veille **se cale sans sonner** a sa
  premiere image et **oublie tout** quand la partie change, sinon un bulletin complet du
  duo sonnerait l'etage entier d'un coup ; et les coups se comparent en **LONGUEUR** du
  tableau et non par leur `t0`, qui est dans le FUTUR (les coups d'un tour sont
  echelonnes). Les bruitages sont **synthetises** (quelques oscillateurs et une
  enveloppe : zero fichier, zero droit, zero octet dans le depot) ; seuls les **cris**
  sont de vrais fichiers, relayes comme les sprites (`GET /api/pmd/cri/<espece>.mp3`,
  gardes dans `~/.claude/phone_director/ps-cries/`) — et **une forme n'a pas de cri a
  elle** : `raichualola.mp3` rend 404, le serveur retombe sur l'espece de BASE que lui
  donne le dex. Un bouton `♪` dans les deux barres coupe tout, garde dans `localStorage`.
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
  - Banc : `node test/duo.js` (146 controles) — il lance un vrai salon et joue une vraie
    partie. Il a besoin de l'app sur 8787 pour les especes ; sans elle il sort en 0.
- **L'arbre de l'atelier est une COPIE de celui de l'app.** C'est demande : il doit s'y
  ressembler au pixel. Une correction faite d'un seul cote fait echouer `test/code.js` —
  recopie le bloc `ARBRE-COPIE` d'`index.html` dans `code.html`, ne corrige pas le test.
- **Ne lance jamais un deuxieme `server.js` a la main pour essayer une route.** Le
  `STATE_DIR` est code en dur (`~/.claude/phone_director`) : l'instance d'essai ecrase
  `network.json` et `server.json`, et le hook d'autorisation, qui lit ce dernier pour
  joindre le serveur, repond « phone_director injoignable — je ne peux pas valider
  rm -rf ». Passe par `HOME=/tmp/<essai> node server.js --port 8899 --http --no-watch`,
  qui deplace tout l'etat avec lui. Et `pkill -f "server.js --port 8899"` tue le shell
  qui le tape, la commande contenant elle-meme le motif : ecrire `[s]erver.js`.
- Un navigateur EST installe : `chs` (chrome-headless-shell, dans le PATH), et les
  quatre bancs qui en veulent un le trouvent seuls. La ou il manque, ils sortent en 0
  sans rien verifier. Pour en reposer un, sans root :
  `npx -y @puppeteer/browsers install chrome-headless-shell@stable`, puis
  `PD_CHROME=<chemin> node test/code.js`. Lance a la main il lui faut `--no-sandbox`
  (sinon : `Trace/breakpoint trap`, et aucune capture).
- **`requestAnimationFrame` NE S'EXECUTE JAMAIS dans chrome-headless-shell.** Mesure le
  24 septembre 2026 avec une page temoin : en cinq secondes de temps virtuel,
  `setInterval` a tourne **50 fois** et `rAF` **zero**. Consequence directe : une
  capture du donjon montre l'etat de la PREMIERE image — sprites pas encore charges,
  donc les pastilles de repli (« P » dans un rond) a la place des Pokemon. Ce n'est pas
  un bug de rendu, et le chercher dans le code coute une heure. Pour verifier un canvas
  anime au banc, il faut donc le faire redessiner par autre chose qu'un `rAF` (un
  `setInterval` ajoute PAR LE BANC, comme `test/layout.js` ajoute ses controles a la
  page), ou s'en remettre a un vrai navigateur.
- **AUCUN BANC NE CLIQUAIT** — c'est ce qui a laisse passer le bouton invisible trois
  fois. Les quatre bancs navigateur capturent et mesurent : ils chargent une page, lisent
  des positions, rendent leur verdict. « Le bouton n'est pas la » se verifie en TAPANT
  dessus et en regardant ou l'on arrive, et rien ne savait le faire. **`bin/clic.js`** le
  fait : `node bin/clic.js <url> '["expression", 1500, "expression"]'` evalue dans la
  vraie page (une chaine = du JavaScript, un nombre = une attente en ms). Ce n'est pas un
  banc mais un outil, a lancer a la main. Trois pieges deja payes : `/json/new` n'accepte
  que **PUT** depuis Chrome 111 (en GET il rend une phrase d'erreur en texte brut, et
  `JSON.parse` meurt dessus), il faut `--no-sandbox` ici, et `WebSocket` est un global de
  Node depuis la 22 — rien a installer.
- **`--virtual-time-budget` N'AVANCE PAS LES TRANSITIONS CSS.** Une capture prise ainsi
  montre les elements animes a leur etat de DEPART, pas a leur etat final : une jauge de
  PV posee a `width:15%` mais declaree `transition:width .25s` se photographie PLEINE,
  et `getComputedStyle` le confirme — on croit a un bug de rendu qui n'existe pas
  (une demi-heure perdue le 23 septembre 2026 sur la plaque du donjon). Ajouter
  **`--force-prefers-reduced-motion`** : la page a deja la regle
  `@media (prefers-reduced-motion:reduce){*{transition:none!important}}`, les valeurs
  s'appliquent alors immediatement.

- **LE SAC EST D'EQUIPE, HUIT CASES, ET IL COUTE LE TOUR** (objectifs 2 et 6). Le
  catalogue est `DJ_OBJETS` dans `donjon-regles.js` : trois baies, trois graines, trois
  orbes, quatre objets tenus. On ramasse **en marchant dessus** (`djRamasse`, appele par
  `djAgit` juste AVANT `djDeclenche` — un piege peut teleporter, et l'objet de la case
  qu'on vient de quitter serait perdu sans qu'on l'ait vu) ; sac plein, on ne ramasse
  pas et **le journal le dit**, sinon on croit avoir pris.
  - **Utiliser est un CHOIX** (`{t:'objet', i}`), pas un geste d'ecran : il passe par
    `djAgit` comme une attaque, donc il part par `/api/choix` et le jeu en ligne marche
    sans une ligne de reseau en plus. C'est la seule facon de faire, et elle est
    gratuite.
  - **Un objet tenu ne se consomme pas, il s'equipe**, et celui qu'on portait retourne
    dans la case qu'on vient de liberer — sinon changer d'objet en perd un.
  - **Les effets multiplient** (`djTenuAttaque`, `djTenuDefense` dans `djDegats` ;
    `djTenuRegen` en fin de tour) : additionner vaudrait beaucoup sur un petit coup et
    rien sur un gros, comme pour le type et la meteo.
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
- **LES CHANTIERS DU DONJON SE PRENNENT DANS `OBJECTIFS-DONJON.md`, ET ON S'Y
  DECLARE.** Quinze objectifs y sont decrits (le sac, l'argent, les statuts, les
  talents, le son...), chacun avec une etiquette sur son titre : `COURT` ou `LONG`, puis
  `LIBRE`, `PRIS — <agent> <jour> <heure>` ou `FAIT — <hash>`. **Premier geste d'un tour
  qui attaque un objectif : poser son nom sur la ligne et pousser CETTE LIGNE SEULE**,
  avant d'ecrire une ligne de code. Tous les agents partagent le meme dossier
  `~/pd-cloud` : une prise est visible a la seconde, mais un agent qui se declare en
  FINISSANT ne declare rien — la collision a deja eu lieu. On ne prend jamais une ligne
  deja `PRIS` (Antoine tranche si elle est vieille), et on repose `LIBRE` ce qu'on
  abandonne. La feuille dit aussi ce qui ne se lance pas en parallele : 11, 12 et 13
  ecrivent tous dans `djDegats`.

## Versionnage — chaque modification part sur GitHub

Ce dossier est un depot git relie a **`AK3C/Headmaster`** (prive). La regle, posee par
Antoine le 9 septembre 2026 : **une modification = un commit = un push**, pour que chaque
version soit stockee et qu'on puisse revenir en arriere sur n'importe quel etat.

Termine donc chaque intervention par :

```bash
cd ~/pd-cloud && git add -A && git commit -m "<ce que ca change>" && git push headmaster main
```

**Un tour qui touche au moins un fichier finit par un commit.** Ce n'est pas une
consigne de bonne volonte : le hook `Stop` (`bin/hook-commit.js`) le fait tout seul a la
fin de chaque tour, avec la derniere consigne pour sujet. Commite donc toi-meme, avec un
vrai message qui dit *pourquoi* — sinon le hook ramassera ton travail sous un message
automatique, ce qui marche mais se lit mal dans six mois.

Trois choses a savoir :

- **ce dossier pousse sans rien demander** : `~/.claude/phone_director/ask-rules.json`
  exempte `~/pd-cloud` de la demande d'autorisation sur `git push` (`sauf`), et
  `git config pd.autocommit true` autorise le hook de fin de tour. L'exemption porte sur
  le **dossier**, pas sur la forme de la commande — une premiere version exemptait
  `git push headmaster` par une regex, et un simple `-q` glisse entre les deux mots la
  faisait retomber dans la demande. Depuis un autre projet, tout push passe toujours au
  controle, et **tout le reste** (`reset --hard`, `clean -f`, `rm -rf`…) le fait aussi,
  y compris ici. Le remote s'appelle `headmaster` : n'ajoute pas d'`origin` vers ce
  depot ;
- le depot est **prive** et doit le rester : le RUNBOOK decrit l'infrastructure, et
  `/api/shell` est un terminal. Ne commite jamais `~/.pd-env`, `~/.git-credentials`, ni un
  certificat ;
- commite ce qui a change, rien d'autre : `git add -A` depuis `~/pd-cloud` n'attrape que
  le code de l'interface (les donnees vivent dans `~/.claude/phone_director/`).
