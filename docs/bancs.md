# Les bancs et le navigateur d'essai

Ce que chaque banc couvre, comment on essaie une page, et les pieges de
chrome-headless-shell. A lire avant d'ecrire ou de corriger un banc.

- `~/pd-cloud` est le meme code que la version Mac, avec un drapeau
  `MAC = process.platform === 'darwin'`. Toute correction doit rester valable des
  deux cotes. Apres modification : `node --check server.js && node test/ui.js`
  (440 OK attendus) **et les quatre bancs navigateur** — `node test/layout.js`
  (la mise en page de l'app : le faux DOM de `ui.js` n'a ni largeur ni hauteur, et c'est
  la que se cachait la panne du clic dans l'editeur), `node test/carnet.js` (l'univers
  carnet : canvas, stylet, enregistrement — rien de tout cela ne se verifie ailleurs) et
  `node test/code.js` (l'univers code : 250 controles en **trois passages** — l'atelier en
  grand, l'atelier en fenetre de telephone, puis **l'app entiere avec l'atelier dans son
  cadre**. Le deuxieme passage existe parce que l'arbre y sort du flux de la grille et
  decale tout ce qui suit, ce qui ne se voit sur aucun ecran d'ordinateur ; le troisieme
  parce qu'un iframe qui ne charge pas reste noir sans rien dire. Il compare aussi
  l'arbre de `code.html` a celui d'`index.html`, caractere pour caractere), et
  `node test/arcade.js` (1214 controles — l'univers arcade : la manette au stylet, et un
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

- `node test/arc.js` (95 controles) — **L'ARC**, le selecteur d'univers au pouce. Il ne
  se verifie nulle part ailleurs : `ui.js` n'a aucune geometrie, et l'arc n'est rien
  d'autre qu'un geste. Le banc fabrique donc de vrais `PointerEvent` dans la vraie page
  — appui, maintien d'une seconde, glissement, relachement — et regarde ce que la page
  DEVIENT (`#code.hidden`), pas ce que le code a l'air de faire. Il joue aussi le geste
  **depuis l'interieur du cadre de l'atelier** et verifie l'aller-retour par
  `postMessage` : c'est le seul chemin qui casse en silence. Deux contraintes propres a
  lui : **pas de temps virtuel** (l'arc attend une vraie seconde) et les controles
  doivent **attendre `__pdArc`**, `/apps.js` etant charge en `defer` — il s'execute
  apres les controles en ligne, et sans l'attente le banc meurt sur un indefini.
  Comme partout ici, les resultats partent par **`VRAI_FETCH`** : le bouchon
  (`layout-stub.html`) remplace `window.fetch`, et un `fetch` nu n'arrive jamais.
  **UN CADRE OUBLIE REPOND A LA PLACE DE LA PAGE** (4 novembre 2026). Le repli du
  serveur d'essai rend l'app ENTIERE — controles compris — pour toute adresse qu'il ne
  connait pas. `mistral.html`, dont le `src` est **ecrit dans la page** et qui charge
  donc tout seul, n'etait pas dans sa liste : le banc se repondait a lui-meme depuis un
  cadre de **0 px** et POSTait ses resultats le premier. Toute la geometrie echouait
  alors sur un `innerWidth` a zero, en annoncant « la bande fait 0 px sur 0 » — un banc
  qui mesure du vide et le dit calmement. Deux verrous : la page ajoutee a l'app doit
  etre ajoutee a la liste des routes, et les controles **refusent de jouer** hors du
  document du haut (`if (window.parent !== window) return`). Le second est le vrai :
  il n'y a rien a se rappeler.
  **`test/ui.js` POURRIT QUAND UNE PIECE DISPARAIT DE L'APP, ET IL MEURT EN SILENCE.**
  Le bandeau des espaces a ete retire (`tab` ouvre la roulette des apps) ; ses
  controles, eux, sont restes. La section 73 cherchait la vignette ARCADE dans
  `#wsitems`, `find(...)` rendait `undefined`, et le banc **tombait** sur
  `arc.onclick()` — donc TOUTES les sections suivantes, 78 comprise, ne tournaient
  plus, sans qu'une ligne le dise. La section 73 est reecrite sur ce qu'elle voulait
  vraiment prouver (fermer la console VIDE son cadre, apres sa sauvegarde) ; la
  **section 74 reste cassee** et c'est une vraie regression a traiter, pas du bruit :
  les glisses a deux doigts qui changeaient d'agent, et `closeWsBar`, sont partis avec
  le bandeau. Regle : retirer une piece de l'app veut dire **passer sur ses controles
  dans le meme tour**, sinon le banc s'arrete au premier appel manquant et tout ce qui
  suit cesse d'etre verifie.

  Autre piege du meme banc : **l'univers courant ne se lit pas sur `A().moi()`**, qui
  rend `MOI`, tire de l'ADRESSE du document — dans la page mere il repond « agents »
  quoi qu'on regarde. Des controles cales dessus comparaient leurs crans a un courant
  fige et echouaient des que le banc avait change d'univers en chemin. Il le lit donc
  sur la page (`curApp`), comme `MOI_MERE`.
  Il verifie en plus, **avant de lancer le navigateur**, que la balise `/apps.js` des
  trois pages n'est pas **commentee** : une balise posee dans un commentaire se charge
  sans rien dire, et le banc ne voit que la page mere — c'est ce qui a laissé l'arc
  mort dans le carnet une demi-journee.

- **`test/code.js` PEND UNE FOIS SUR TROIS, ET LE DIT MAL** (constate le 16 novembre
  2026). Le `setTimeout` de 180 s n'est pas un budget de temps : c'est un **chien de
  garde global**, arme une fois pour les trois passages, qui declare « aucun resultat en
  180 s » et sort. Un banc complet prend **une trentaine de secondes** ; un banc qui met
  trois minutes n'est donc pas un banc lent, c'est un banc **bloque** — et ce qu'on lit
  alors est une liste d'echecs TRONQUEE, celle des passages qui avaient deja repondu.
  Deux conclusions a en tirer : comparer un avant/apres sur un run qui a pendu ne prouve
  rien (on compare des listes de longueurs differentes), et le blocage existe **sans
  aucune modification** — il se reproduit sur un worktree de `HEAD`. Avant de conclure a
  une regression, **relancer jusqu'a un run complet** (celui qui ne porte pas la ligne
  « aucun resultat ») et diffuser les listes d'echecs de deux runs complets.

- **`node test/vm.js`** — le relais `/vm/`, qui fait voir a une page lancee dans
  l'arcade le `localhost` DE LA VM, et `/api/ports` qui dit QUI ecoute (30 controles,
  pas de navigateur). Il monte **les
  deux cotes pour de vrai** : une instance d'essai de phone_director (`HOME` deplace,
  le `STATE_DIR` etant code en dur) et un faux serveur de dev — HTTP et websocket —
  qui joue le role de l'Express d'Antoine. C'est voulu : ici il n'y a pas une regle a
  prouver, il y a des octets qui doivent traverser (un POST et son corps, une poignee
  de main websocket, un `x-frame-options` qui doit disparaitre), et rien de tout cela
  ne se lit dans le code. Deux pieges payes en l'ECRIVANT : la poignee de main est du
  TEXTE qui finit par une ligne vide et la trame qui suit est du BINAIRE — chercher
  `\r\n\r\n` dans la seconde ne rend jamais rien, et le banc conclut a un echec sur un
  echo parfaitement arrive ; et le serveur d'essai doit poser un `x-frame-options`,
  sinon le controle qui verifie qu'on le retire passe sans rien verifier.

  Les huit derniers controles chargent **`page-pont.js` dans un faux global** et lui
  posent les questions une par une, sans navigateur : c'est la que vit la decision, et
  c'est la seule facon de couvrir ses DEUX bases (`/page` et `/vm/…`) dans le meme
  banc. Ils ont ete ecrits apres coup, parce qu'un defaut y est passe en entier —
  le pont rebasait une adresse DEJA relayee et la page recevait
  `{"error":"piece absente"}`. Tous les controles serveur etaient verts : la
  reecriture du HTML etait juste, c'est ce que le navigateur en faisait ENSUITE qui
  ne l'etait pas.

- **`node test/reprise.js`** — LA REPRISE APRES COUPURE : un tour interrompu par un
  redemarrage repart-il tout seul ? Six controles, pas de navigateur, mais **deux vrais
  serveurs** lances l'un apres l'autre. C'est voulu : ce qui est en jeu n'est pas une
  regle qu'on peut lire dans le code, c'est un ETAT qui doit traverser un
  `process.exit` — `saveState` d'un cote, `Agent.reprendre()` de l'autre, et le fichier
  entre les deux. Deux precautions qui ne se devinent pas : `HOME` est deplace (le
  `STATE_DIR` est code en dur, une instance d'essai ecraserait `server.json` et le hook
  d'autorisation repondrait « phone_director injoignable »), et le binaire `vibe` est
  **bouchonne** par `PD_VIBE_BIN` — on ne verifie pas ce que Mistral repond, on verifie
  que la consigne coupee REPART, et l'evenement `prompt` est emis avant le spawn. Un
  piege paye en l'ecrivant : lire `events.jsonl` des que le JOURNAL annonce la reprise
  rend un fichier encore vide, il faut attendre l'evenement lui-meme.

- **`node test/echecs.js`** — les regles des echecs (`public/jeu/echecs/regles.js`), 25
  controles, aucune page ni navigateur. Il tient sur une idee : LES REGLES DES ECHECS NE
  SE VERIFIENT PAS EN JOUANT. Un roque qui traverse une case attaquee, un pion cloue qui
  bouge, une prise en passant qui mange la mauvaise case — ca arrive une fois sur vingt
  parties, et sur un ecran tactile on croit s'etre trompe soi-meme. Le COMPTE DE COUPS
  (perft) sur les quatre positions de reference du domaine tranche en une seconde :
  depart, « Kiwipete » (les quatre roques), la position de prise en passant sur la 5e
  ligne, et celle des promotions des deux cotes. Si les douze chiffres tombent juste
  jusqu'a la profondeur 3, la generation est bonne. Deux pieges deja payes en ECRIVANT ce
  banc, et ils tiennent tous les deux a la position qu'on monte de tete : un pion cloue
  SUR SA COLONNE avance tranquillement (le clouage qu'on veut tester est DIAGONAL), et un
  roi noir pose en e8 BOUCHE la case de promotion du pion e7 — le controle rendait alors
  zero coup pour une raison qui n'avait rien a voir avec la regle.

- **`node test/pasta.js`** — Emerald Pasta, **17 controles**, deux moities. Les trois
  etats de largeur de la cartouche (`public/jeu/pasta/ecran.js`, charge comme un module,
  sans DOM), puis les quatre routes sur une instance d'essai — `HOME` deplace **et
  `PASTA_DIR` bidon** : le banc ne lit pas la vraie ROM de 16 Mo et n'ecrit jamais dans
  les vraies sauvegardes. Le controle qui compte est le dernier : la ROM italienne
  n'apparait PAS dans `/api/roms`, sinon on la lancerait sans son ecran d'apprentissage.

- **UN BANC QUI PLANTE NE RATE PAS UN CONTROLE, IL EFFACE TOUS LES SUIVANTS**
  (26 novembre 2026). `test/arcade.js` mourait sur un `ReferenceError` a la ligne 8229 —
  une `const` capturee dans un bloc et rendue dans le bloc d'apres, donc hors de portee.
  Il annoncait alors **aucun compte et aucun KO** : rien ne distinguait ce plantage d'un
  banc qui n'a rien a dire, et six controles echouaient en silence derriere lui depuis ce
  jour-la. Les voila, intacts, le temps que leur domaine soit repris : l'appel du matin
  du bourg, la grille de ce qu'on possede, le quatrieme siege de l'equipe et les deux
  joueurs du depart. Regle : un banc qui ne finit pas par son **compte** n'a pas tourne,
  et `echo $?` le dit avant qu'on lise la sortie.

- Un navigateur EST installe : `chs` (chrome-headless-shell, dans le PATH), et les
  quatre bancs qui en veulent un le trouvent seuls. La ou il manque, ils sortent en 0
  sans rien verifier. Pour en reposer un, sans root :
  `npx -y @puppeteer/browsers install chrome-headless-shell@stable`, puis
  `PD_CHROME=<chemin> node test/code.js`. Lance a la main il lui faut `--no-sandbox`
  (sinon : `Trace/breakpoint trap`, et aucune capture).
- **UN JEU EMULE PEUT TOURNER ICI, ET ON PEUT LE JOUER** (`test/pasta-jeu.js`,
  27 novembre 2026). On a cru le contraire pendant toute la mise au point d'Emerald Pasta
  — quinze allers-retours avec Antoine, chaque diagnostic fait sur une phrase recopiee a
  la main depuis son ecran. Trois choses manquaient, et aucune n'est evidente :

  - **le Chrome COMPLET** (`/usr/bin/google-chrome`), pas `chrome-headless-shell` : le
    mode headless moderne execute `requestAnimationFrame`, l'autre non (voir la ligne
    suivante). `PD_CHROME=/usr/bin/google-chrome` suffit a le dire a `bin/clic.js` ;
  - **`--autoplay-policy=no-user-gesture-required`**, sans quoi le coeur rend **quatre
    images** et se bloque en attendant son tampon audio. C'est le symptome exact
    documente dans `arcade.html` (« The AudioContext was not allowed to start ») et on le
    prenait pour « headless ne sait pas emuler ». Avec le drapeau : 60 images par seconde ;
  - **`gameManager.simulateInput(0, bouton, 1|0)`** pour appuyer sur les touches — l'API
    du coeur, et non un `KeyboardEvent` fabrique, qu'EmulatorJS ignore (il lit `keyCode`,
    que le constructeur ne remplit pas). Numeros libretro : 0 = B, 3 = Start, 8 = A.

  Et `bin/clic.js` sait deja prendre une capture (`png:<fichier>`) : **on voit l'ecran du
  jeu**. C'est ce qui a tranche le dernier doute — la capture montrait « Ciao! Scusa se ti
  ho fatto attendere. » dans la boite pendant que la cartouche affichait autre chose.
  Compter sur une description vaut dix fois moins qu'une image.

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
- **`bin/clic.js` PHOTOGRAPHIE AUSSI** (26 novembre 2026) : une etape `"png:/tmp/x.png"`
  capture la page a cet instant precis. Le `--screenshot` de chrome ne sait
  photographier qu'une adresse **qu'on vient d'ouvrir**, jamais un ecran qu'il a fallu
  ATTEINDRE — un menu traverse, un bouton tape. C'est ce qui manquait pour tirer
  l'icone des echecs de son PROPRE plateau : on charge `/jeu/echecs/`, on clique
  `#ecMode1v1`, on lit la boite de `#ecPlateau`, on capture, on recadre. Trois lignes
  de CDP (`Page.enable` puis `Page.captureScreenshot`).

- **`getAnimations()` SE VIDE SOUS `chrome-headless-shell`, ET CE N'EST PAS UN BUG.**
  `rAF` n'y tourne jamais : une animation declenchee se termine donc a la premiere
  mesure, et une animation **finie** sans `fill` disparait de `getAnimations()`. Mesurer
  dans l'etape SUIVANTE de `bin/clic.js` (un aller-retour CDP plus loin) rend « aucune
  animation » pour du code parfaitement bon — vu le 26 novembre sur la fermeture d'un
  jeu. La parade : declencher ET relire **dans la meme expression**
  (`(quitteJeu(), el.getAnimations())`). Et ne jamais conclure d'une capture qu'une
  animation « ne joue pas » : elle n'y progresse d'aucun pixel, par construction.

- **`PD_CLIC_FLAGS` AJOUTE DES DRAPEAUX AU NAVIGATEUR** de `bin/clic.js` (separes par
  des espaces). Pose le 22 novembre 2026 pour une raison qui reviendra : certaines
  choses ne se mesurent pas tant qu'une POLITIQUE du navigateur s'y oppose. Un
  `AudioContext` reste `suspended` sans geste de l'utilisateur — impossible de prouver
  qu'on coupe le son d'un jeu ni qu'on le rend, les deux etats etant identiques.
  `PD_CLIC_FLAGS='--autoplay-policy=no-user-gesture-required'` et la mesure devient
  lisible (`running` → `suspended` → `running`).
- **`bin/clic.js` SUR LA VRAIE PAGE ECRIT DANS LE VRAI ETAT.** C'est un outil de
  verification, pas un banc : la page qu'il ouvre est celle d'Antoine, et tout ce qu'on y
  evalue arrive pour de bon. Paye le 1er octobre 2026 — pour prouver qu'un dormeur
  recrute entre bien dans la grille de choix, un `djSolde(DJ, true)` a ete lance sur
  `https://localhost:8787/arcade.html`. La sauvegarde du donjon n'est PAS dans le
  navigateur : c'est `~/.claude/phone_director/donjon-sauve.json`, une seule pour
  l'arcade et pour le salon (voir `docs/donjon.md`). Antoine a donc trouve dans sa
  selection un Larvibule qu'il n'avait jamais croise, un palier de plus et une descente
  bouclee qui n'avait pas eu lieu — et, le salon ayant encore son ancienne copie en
  memoire, les deux jeux semblaient desynchronises alors qu'ils ne l'etaient pas.

  Trois regles, dans cet ordre :
  - **ne JAMAIS appeler sur la vraie page une fonction qui ECRIT** — `djSolde`,
    `djSauveEcrit`, `djLance` sur une partie en cours, tout ce qui finit par un
    `POST /api/…`. Lire (`djCatalogue()`, `djJouables()`, le DOM rendu) ne coute rien ;
  - pour prouver un ENCHAINEMENT, passer par le `vm` des bancs (`test/arcade.js` monte
    les memes fonctions sans serveur ni fichier) ou par une instance d'essai :
    `HOME=/tmp/<essai> node server.js --port 8899 --http --no-watch`, qui deplace tout
    l'etat avec elle. C'est la meme precaution que pour les agents, et pour la meme
    raison : le `STATE_DIR` est code en dur ;
  - si l'ecriture a quand meme eu lieu, **la reparation se calcule** : relire ce que la
    fonction fait exactement (ici `djSolde` : `equipe[espece]`, `palier +1`, `finis +1`,
    `descentes +1`) et defaire ces champs-la, pas « remettre un etat plausible ». Et
    garder une copie du fichier AVANT d'y toucher.

- **`--virtual-time-budget` N'AVANCE PAS LES TRANSITIONS CSS.** Une capture prise ainsi
  montre les elements animes a leur etat de DEPART, pas a leur etat final : une jauge de
  PV posee a `width:15%` mais declaree `transition:width .25s` se photographie PLEINE,
  et `getComputedStyle` le confirme — on croit a un bug de rendu qui n'existe pas
  (une demi-heure perdue le 23 septembre 2026 sur la plaque du donjon). Ajouter
  **`--force-prefers-reduced-motion`** : la page a deja la regle
  `@media (prefers-reduced-motion:reduce){*{transition:none!important}}`, les valeurs
  s'appliquent alors immediatement.
- **UN BANC QUI PREND `moves[0]` POUR UNE ATTAQUE QUI FRAPPE.** `test/duo.js` abattait un
  ennemi avec la premiere attaque du heros pour verifier qu'un K.O. ne casse pas le tour.
  Depuis l'objectif 13 — les attaques de STATUT —, la premiere de Pikachu est **Charme**
  (`cat: 'sta'`, puissance nulle) : elle baisse deux crans d'Attaque et ne retire pas un
  point de vie. Le controle suivant (« ... et il est bien tombe ») echouait donc **a chaque
  lancement**, sur un ennemi bien vivant et un jeu parfaitement juste — un banc rouge en
  permanence ne dit plus rien de ce qu'on vient de modifier. Il prend maintenant la
  premiere attaque **qui a de la puissance**. Regle : un banc ne choisit jamais une attaque
  par son RANG dans le moveset, toujours par ce qu'elle fait.

## Une image ne remonte qu'UNE FOIS PAR CHEMIN (15 novembre 2026)

Trois maquettes poussees dans le flux, corrigees, re-rendues **sous les memes noms** :
rien n'est apparu, et aucune erreur nulle part. La marque `.by` etait bien consommee —
le hook avait donc parle au serveur et le serveur avait repondu 200.

C'est `seenCharts` (`server.js`, route `/api/chart`) : un `Set` de **chemins** garde pour
toute la vie du process. Un chemin deja vu est ignore en silence, meme si le fichier a
change depuis. Les trois entrees du flux pointaient toujours vers les trois chemins, dont
le CONTENU etait la nouvelle version — autrement dit la correction etait bien a l'ecran,
mais rien de neuf n'etait arrive dans la conversation, et c'est ce que l'on remarque.

Regle : **une version = un nom de fichier**. `maquette-v2-xxx.png`, pas `maquette-xxx.png`
reecrit. Ecraser un PNG deja pousse n'a aucun effet visible dans le flux.


## Un antislash dans un template literal (30 decembre 2026, `test/lightwars.js`)

Les expressions que le banc envoie au navigateur vivent dans des **template literals**
(`const VISEE = \`...\``). Deux pieges s'y cachent, et tous deux rendent un banc qui ment
plutot qu'un banc qui casse :

- **un backtick dans un commentaire ferme le template.** Ecrire `` `watchPosition` ``
  dans une explication coupe la chaine en deux et le fichier ne se charge plus ;
- **un antislash suivi d'une lettre est un echappement inconnu, et disparait.** La regex
  `/maximumAge:\s*0/` ecrite dans un template devient `/maximumAges*0/` : elle ne matche
  plus rien, le controle rend « faux », et l'on cherche le defaut dans le code teste
  alors qu'il est dans le test. Il faut **doubler** l'antislash.

Regle simple : dans ces blocs, pas de backtick dans les commentaires, et tout antislash
destine a une regex s'ecrit en double.
