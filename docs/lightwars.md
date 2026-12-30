# Light Wars — le tir en realite augmentee

`lightwars.service`, la visee par le visage, et ce que le banc a mesure.
A lire avant de toucher a `bin/lightwars.js` ou a `public/jeu/lw/`.

- **POURQUOI LE VISAGE, ET PAS LA POSITION** (21 decembre 2026). L'original, Light Wars
  AR, place les joueurs par GPS + boussole : on tire dans un AZIMUT, et le telephone
  decide si quelqu'un s'y trouve. C'est la source des deux pannes qu'Antoine decrit — on
  tire **a travers les murs** (un azimut ne sait pas qu'il y a une cloison) et la
  **hitbox est decalee** (en interieur le GPS a 5 a 15 m de marge, et la boussole derive
  de 20 a 40° pres du metal et de l'electronique). Les cinq joueurs tiennent dans la
  meme piece : pour le GPS ils sont tous au meme endroit. **Refaire la meme chose en web
  refabriquerait exactement les memes bugs** — ce n'est pas une question de soin, c'est
  le capteur qui est faux pour cet usage.
  La seule facon de ne jamais tirer a travers un mur est que **la camera voie la cible** :
  un mur cache la tete, le tir ne part pas. Et la hitbox devient la tete elle-meme, dans
  l'image, au pixel pres. Antoine a exclu de porter un marqueur (un QR epingle au torse
  serait plus simple et plus robuste) — donc **on reconnait le visage**.
- **CE QUE LE BANC A MESURE, ET LE CHIFFRE QUI DECIDE** (`test/lightwars.js`) : la meme
  tete vue de pres puis de loin donne **0,83** de ressemblance, deux tetes differentes
  **0,36**. La marge existe, mais elle est plus etroite qu'elle n'en a l'air sur deux
  inconnus : **une famille partage des traits**. D'ou trois precautions qui tiennent
  ensemble, et dont aucune ne se devine :
  - le seuil est a **0,55**, pas a 0,45 ;
  - il faut en plus **devancer le deuxieme de 0,08** (`MARGE`), sinon deux freres se
    volent leurs tirs ;
  - et le jeu ne compare qu'aux **adversaires vivants** — deux ou trois personnes, jamais
    les cinq : c'est ce qui divise le risque par deux sans rien couter.
  Un visage non reconnu ne touche personne. Consequence de regle, a dire aux joueurs :
  **de dos, on ne peut pas etre touche** — il faut se montrer pour tirer.
- **LES MODELES SONT SERVIS PAR LA MACHINE, PAS PAR UN CDN** (`public/jeu/lw/vendor/`,
  8,9 Mo) : `human.js` + `blazeface` (trouver les tetes) + `faceres` (le descripteur de
  1024 nombres). Ils sont dans le depot et **ne changent jamais** — d'ou un cache d'un an
  sur les `.bin` et les `.json`, et `no-store` sur la page. `facemesh` a ete essaye puis
  **retire** : avec lui le second visage de la photo d'essai disparaissait, pour 1,5 Mo
  de plus et du GPU en moins.
- **LE SALON EST UN SERVICE A PART, SUR LE 8443** (`lightwars.service`), avec le
  **meme certificat Let's Encrypt que duo** — certbot le renouvelle, `bin/duo-cert.sh`
  en depose la copie, les deux services la lisent. Un second certificat pour le meme nom
  ne ferait que se perimer tout seul. Le port est ouvert dans `ufw` **pour tout le
  monde** : c'est assume, comme pour duo, parce que ce service ne sait rien faire
  d'autre que jouer. Le 8787 — l'app, les agents, le terminal — reste ferme.

      https://vps-c4b96519.vps.ovh.net:8443/lw/essai.html

- **LE BANC A BESOIN D'UN VRAI NAVIGATEUR** : blazeface et faceres tournent sur le GPU
  par WebGL, un faux DOM ne les charge pas. `test/lightwars.js` lance donc le salon sur
  son propre port et pilote Chrome par `bin/clic.js`. Compter 40 s. Et **`clic.js` ouvre
  une page neuve a chaque appel** : un `window.H` pose a l'etape 1 n'existe plus a
  l'etape 2 — tout ce qui doit se suivre tient dans UNE expression.
- **`/tmp/inspect.py` CASSE MATPLOTLIB** : un fichier d'un autre chantier y masque le
  module standard `inspect`, et tout script `pd_chart` lance **depuis `/tmp`** meurt sur
  `No module named 'bpy'`. Lancer d'ailleurs.

## Le salon et la partie (21 decembre 2026)

- **LE DESCRIPTEUR NE SE CALCULE QU'AU TIR, ET C'EST LA DECISION CENTRALE.** Antoine l'a
  senti en trois secondes sur le banc : « ca identifie bien les tetes mais avec un
  delai ». Mesure : trouver les tetes coute **1,8 s** par image sur le processeur du
  serveur, trouver les tetes **et** calculer le descripteur **3,9 s** — le double, et le
  meme rapport sur un telephone. Or le descripteur ne sert a rien tant que personne
  n'appuie : le viseur n'a besoin que de savoir qu'une tete est dans le cercle. La boucle
  tourne donc avec `face.description.enabled = false`, et le tir **fige l'image**
  (`drawImage` dans un canvas — la tete a deja bouge quand la reponse arrive), rallume la
  description pour UNE detection, puis la recoupe. Le delai disparait de la visee et se
  cache dans l'animation du tir.
- **CHACUN POSE SA TETE EN ENTRANT, EN TROIS PRISES** : de face, puis un peu a gauche,
  puis a droite. Une seule prise de face ne reconnait pas un joueur de trois quarts — et
  on est de trois quarts tout le temps. `nomme()` garde la **meilleure** des trois
  ressemblances. Ce qui circule, ce sont **1024 nombres par prise**, jamais une image :
  le salon les redistribue (`GET api/visages`) a l'entree en partie, et chaque telephone
  compare chez lui.
- **LE SALON EST L'ARBITRE, PAS LE TELEPHONE.** Le telephone dit seulement « j'ai reconnu
  Lea » ; c'est `arbitre()` qui verifie que Lea est une adversaire vivante, que le tireur
  a une balle, qu'il respecte la cadence (400 ms) et qu'il n'est pas en train de renaitre.
  Un client modifie ne peut donc pas s'inventer des touches — et surtout, deux telephones
  ne peuvent pas diverger sur le score.
- **Les regles** : 3 vies, 12 balles, recharge 2,2 s (armee toute seule a zero balle),
  7 s avant de renaitre, 6 minutes de partie. Un tir sans tete reconnue part quand meme
  et **consomme une balle** : sans ca, on tire en rafale pour voir.
- **LE FLUX OUVERT EST LA PREUVE DE PRESENCE** : un joueur sans flux depuis 45 s quitte le
  salon tout seul. Il n'y a pas d'autre menage possible — personne n'a de clavier.
- **Le lien de la partie est `/lw/<secret>`**, le secret etant tire une fois et garde dans
  `~/.claude/phone_director/lightwars.json`. Le banc **lit ce meme fichier** et ne le
  reecrit pas : lancer `test/lightwars.js` pendant une partie ne deconnecte personne.

## « Viser un inconnu touche l'autre equipe » (21 decembre 2026)

Le symptome accusait la reconnaissance ; la reconnaissance n'y etait pour rien. **Trois
fautes empilees**, toutes dans le choix de la cible, et la premiere suffisait :

- **ON PRENAIT LA TETE LA PLUS GROSSE DU VISEUR**, pas celle qu'on visait
  (`dans.sort((a,b) => b.box[2]-a.box[2])`). Deux personnes dans l'image, on vise la
  petite au fond, on tire sur celle qui est devant. C'est tout le bug, et il se voit
  surtout quand la personne visee n'est PAS un joueur : il ne reste alors que le voisin
  a toucher.
- **LA TOLERANCE DU VISEUR GRANDISSAIT AVEC LA TETE** : une tete etait « dans le
  cercle » des que son CENTRE etait a moins de `rayon + sa demi-largeur` — 120 px pour
  une tete proche. Autant dire que tout ce qui etait a l'ecran etait vise. La distance se
  mesure maintenant **a la boite** (`ecartAuReticule`, zero quand le reticule est pose
  dessus), et quand deux boites contiennent le reticule on departage **par le centre** :
  une grande tete peut contenir le reticule alors qu'on visait la petite derriere.
- **ON NE COMPARAIT QU'AUX ADVERSAIRES VIVANTS**, ce qui semblait prudent (moins de
  candidats, moins de confusion) et **fabriquait le faux positif** : un inconnu ou un
  coequipier n'ayant que des adversaires a qui ressembler devenait l'un d'eux des qu'il
  passait le seuil. On compare desormais a **tout le monde**, et on decide ENSUITE si le
  nom trouve est une cible — un coequipier reconnu affiche « X est avec toi ».

Deux lecons generales : **un filtre pose avant la decision devient un biais** (restreindre
les candidats ne reduit pas le bruit, ca le deguise) ; et **« le plus proche du centre »
n'a de sens que mesure sur la boite**, pas sur son centre.

- **LA PORTEE EST UNE MESURE, PAS UNE REGLE** : sur une image de 640 px de large, la meme
  tete se reconnait a 0,87 quand elle fait 150 px, 0,82 a 92 px, 0,72 a 63 px, puis
  **0,56 a 27 px** — c'est a dire le seuil lui-meme —, pendant qu'une AUTRE tete reste a
  0,42 quoi qu'il arrive. La discrimination ne s'effondre pas d'un coup : elle se
  resserre jusqu'a disparaitre vers 30 px. D'ou `TETE_MIN_PART = 0.07` (44 px sur 640,
  environ cinq metres) : en dessous, on ne nomme personne. Changer la resolution de la
  camera ne change donc pas la portee, c'est une fraction de l'image.

## « La barre de vie doit s'afficher » (21 decembre 2026)

Elle s'affichait : trois traits de **26 x 7 px** dans le coin bas gauche, sous le bouton
de tir. Presents dans le DOM, invisibles en courant — et c'est la seule mesure qui
compte. Elle prend desormais **toute la largeur** en segments de 14 px, et la derniere
vie se signale **sans qu'on ait a baisser les yeux** : les segments passent au rouge et
battent, un cadre rouge pulse sur tout l'ecran (`#peril`), la mention « DERNIERE VIE »
s'allume, et chaque coup recu declenche un flash rouge plein ecran avec vibration.
Le banc controle la **taille** du segment, pas son existence.

## Le scan ne se fait plus doubler (21 decembre 2026)

Deux causes, l'une dans la page, l'autre dans le salon.

- **UN MESSAGE DU SALON FAISAIT SAUTER L'ECRAN DE SCAN.** `surEtat` appliquait l'etat
  recu quoi qu'on soit en train de faire : qu'un autre joueur lance la partie pendant
  qu'on posait sa tete, et on se retrouvait **en jeu sans visage enregistre** — donc
  intirable, et incapable de nommer qui que ce soit. L'ecran est maintenant commande par
  une **etape locale** (`ETAPE`, `occupeAScanner()`) : tant qu'on n'a pas pose sa tete,
  rien ne nous deplace, et `rejoinsLaPartie()` nous range ensuite sur ce que le salon est
  reellement en train de faire — partie deja commencee comprise.
- **UN AUTRE PRENOM, C'EST UNE AUTRE PERSONNE.** Le telephone se passe de main en main
  dans une famille ; garder les prises du precedent revenait a tirer sur le nom d'avant.
  La route `entre` **jette les descripteurs** quand le prenom change, et rend `pret` —
  c'est lui, et non une memoire locale, qui decide si le telephone redemande le scan.
  Corollaire utile : **le meme prenom ne rescanne pas**, et comme `lw_moi` est relu du
  `localStorage`, un rechargement en pleine partie (Safari le fait des que le telephone
  se verrouille) retrouve ses vies au lieu de creer un inconnu.

## Tout le corps, de dos compris (21 decembre 2026)

Le visage ne touchait que ce qui se montrait ; Antoine voulait tirer dans un dos. Deux
pieces a ajouter, et aucune des deux n'est evidente.

- **LA CIBLE EST UN CORPS, PLUS UNE TETE** — `movenet-multipose` (9,4 Mo, telecharge a
  part : il n'est pas dans le paquet npm de human). Mesures : **2,3 s par image** sur le
  processeur du serveur, contre 1,8 s pour la detection de visage — autant dire le meme
  prix, et il rend jusqu'a six personnes ENTIERES avec leurs articulations. **`centernet`
  a ete essaye d'abord et rejete** : il voit les personnes aussi bien, pour **11 s par
  image**, six fois le budget. Ne pas y revenir.
  Attention au cadrage : la meme photo en **640x640** coute 12,7 s la ou **640x480** en
  coute 2,3 — c'est le nombre de pixels, pas la difficulte de l'image.
- **LE VETEMENT NOMME LE DOS.** De dos il n'y a pas de visage, mais il y a un pull, et un
  pull bleu est bleu des deux cotes. On garde du torse une **signature de couleurs** — 27
  cases : 12 teintes x 2 saturations, plus 3 niveaux pour le gris et le tres sombre, dont
  la teinte ne veut rien dire. Ce n'est volontairement **pas un modele** : quelques
  milliers de pixels lus a la main coutent une fraction de milliseconde.
  **Et elle separe mieux que le visage** : meme torse vu a deux tailles **0,96**, le torse
  du voisin **0,26** (le visage donne 0,83 contre 0,36).
- **ELLE SE PREND EN MEME TEMPS QUE LE VISAGE, sans etape en plus** : au scan, le torse
  est juste sous le menton (`torseSousLaTete`) ; en jeu, il se lit entre les epaules et
  les hanches (`torseDuCorps`, par les articulations). On **retrecit** de part et d'autre
  — les bords d'une boite contiennent le decor, et le decor est le meme pour tout le
  monde. Des trois prises on garde la **mediane** case par case : un bras leve ou un
  reflet ne doit pas emporter la signature a lui seul.
- **DEUX PULLS IDENTIQUES RENDENT DEUX JOUEURS INTERCHANGEABLES DE DOS**, et rien ne peut
  l'empecher. Le salon le **dit** au moment du scan (`sosie`, intersection > 0,8) : il est
  le seul a voir deux signatures a la fois. Le jeu, lui, prefere rater que se tromper —
  seuil 0,55 et marge 0,12 sur le deuxieme.
- **L'ORDRE AU MOMENT DU TIR** : une seule detection, corps **et** visage. Le corps sous
  le reticule dit ou l'on tire ; une tete posee dans CE corps (`dansLaBoite`) le nomme
  surement ; a defaut, la couleur de son torse le nomme. La boucle de visee, elle, ne
  fait tourner QUE le corps.
- **LES TROIS MODELES SE CHARGENT AU DEMARRAGE, pas au premier tir** : `human` ne
  telecharge que ce que la config ALLUME au moment du `load()`. Laisser `description`
  eteinte reportait les 7 Mo de `faceres` sur le premier coup de feu. On allume tout pour
  charger, on eteint ensuite.

## L'arme, la vie des autres, la recharge, les bruits, l'installation (21 decembre 2026)

- **LE MANIFESTE EST FABRIQUE PAR LE SERVEUR, PAS SERVI DU DISQUE** — et c'est le piege
  de l'installation. Un `start_url` ecrit en dur valait `/lw/`, qui sert le **banc
  d'essai** : l'app posee sur l'ecran d'accueil aurait ouvert le mauvais ecran a chaque
  fois. Le secret ne peut pas vivre dans un fichier statique public, il est donc pose par
  la route (`?s=<secret>`), et la page recolle ce parametre sur son `<link rel=manifest>`
  avant toute installation. Sans le lien, le manifeste existe mais ne mene nulle part.
- **UN SERVICE WORKER EST OBLIGATOIRE POUR ANDROID** (le manifeste seul ne suffit pas :
  il faut un worker qui REPONDE aux requetes), et il sert a autre chose ici — les modeles
  pesent **18 Mo**. Laisses au cache du navigateur, ils disparaissent au premier menage,
  et une partie qui commence par 18 Mo sur le Wi-Fi d'un salon est une partie qu'on ne
  joue pas. `sw.js` ne garde QUE `v/` et les icones ; la page, le script et surtout les
  routes `api/` passent toujours par le reseau — un salon servi depuis un cache
  afficherait une partie finie hier.
- **LA VIE DES ADVERSAIRES S'AFFICHE EN CONTINU, ET C'EST LA COULEUR QUI LE PERMET.**
  Nommer par le vetement coute une fraction de milliseconde (quelques milliers de pixels
  lus) ; un descripteur de visage a chaque image couterait 1,8 s. Le visage reste pour le
  TIR, ou il faut etre sur ; l'etiquette, elle, n'a qu'a ecrire un prenom au-dessus d'un
  dos. Les etiquettes sont **retenues au bord de l'ecran** : `object-fit: cover` rogne les
  cotes, et une etiquette suivant betement sa boite partait hors champ.
- **L'ARME A LE CANON VERS LE HAUT**, posee en bas a droite. Premiere version de profil,
  canon vers la droite : elle sortait de l'ecran et ressemblait a un objet pose sur une
  etagere. Son temoin dit l'etat (vert, ambre pendant la recharge, gris mort), elle
  **recule** a chaque coup et bascule quand le chargeur est vide.
- **L'ANIMATION DE RECHARGE EST LOCALE.** Le salon n'envoie un etat qu'au changement et
  une fois par seconde : une jauge pilotee par ces messages avancerait par a-coups. Il
  envoie donc `rechargeA` **et son heure a lui** (`maintenant`), le telephone en deduit la
  duree qui reste et laisse une transition CSS la parcourir.
- **LES BRUITS SONT FABRIQUES A LA VOLEE** (WebAudio, aucun fichier). Un tir, c'est une
  hauteur qui **s'effondre** (1150 → 170 Hz) plus un souffle filtre : un bip de hauteur
  fixe sonnait comme un micro-ondes. Le son ne demarre qu'apres un geste — `sonOn()`
  reveille le contexte, iOS le suspend sinon.

## Seul contre les robots (21 decembre 2026)

- **LE SOLO NE FAIT TOURNER AUCUN MODELE**, et c'est tout son interet technique : il n'y
  a personne a reconnaitre. Pas de `movenet`, pas de `blazeface`, pas de `faceres` — la
  boucle ne fait que dessiner, et le jeu va a la vitesse de l'ecran la ou une partie a
  plusieurs paie 2,3 s de detection par image sur un petit processeur. Il ne demande donc
  **ni prenom ni scan** : on appuie, on joue.
- **LES ROBOTS SONT ANCRES PAR L'ORIENTATION DU TELEPHONE** (azimut + elevation), et
  c'est le retournement de la lecon fondatrice de ce jeu. On a ecarte la boussole pour
  placer de vrais joueurs — elle derive de 20 a 40 degres en interieur, et le GPS met
  cinq personnes au meme endroit. Mais **un robot n'a pas de position vraie** : s'il
  derive, personne ne peut s'en apercevoir. Le capteur qui etait faux pour nommer des
  gens est exactement le bon pour poser des fantomes.
  iOS exige `DeviceOrientationEvent.requestPermission()` **depuis un geste** : la demande
  part donc du bouton, jamais du chargement. Et l'on ne travaille qu'en **ecart** avec
  l'orientation de depart (`ecartAngle`), ce qui evite `webkitCompassHeading` contre
  `alpha`, qui tournent en sens inverse.
- **CAPTEURS REFUSES, LA PARTIE A QUAND MEME LIEU** : `roboSansCapteurs` fait alors
  traverser l'ecran aux robots. Un telephone sans boussole ne doit pas tomber sur un jeu
  injouable sans explication.
- **UNE FLECHE AU BORD POUR CEUX QU'ON NE VOIT PAS**, et une vague **repartie tout
  autour** (controle au banc : plus de 180 degres d'etendue). Sans la fleche on tourne
  sur soi-meme sans indice ; sans la repartition, on jouerait sans bouger et autant jouer
  a un jeu de tir ordinaire.
- **LE HUD EST CELUI DE LA PARTIE A PLUSIEURS**, et pas une copie : `roboEtat()` fabrique
  l'etat qu'un salon aurait envoye, puis appelle `dessineJeu()`. Vies, chargeur, jauge de
  recharge, arme, cadre rouge — tout vient de la. Un second HUD aurait diverge du premier
  des la semaine suivante.

## L'arme vue de derriere, et la recharge volontaire (21 decembre 2026)

- **LE CANON DOIT FUIR VERS LE RETICULE.** L'arme a d'abord ete dessinee de profil dans
  un coin : elle se lisait comme un objet range sur une etagere, et elle sortait de
  l'ecran. Puis canon vers le haut, toujours dans le coin : mieux, mais on ne la TIENT
  toujours pas. Ce qui donne la sensation de tenir un blaster, c'est le **raccourci** —
  vue de derriere, au milieu du bas, large pres de l'oeil et pincee au loin, le canon
  pointant vers ce qu'on vise. C'est la vue des jeux de tir en realite augmentee, et elle
  ne coute qu'un trapeze.
  Elle est **bornee a 48 % de la largeur** et s'arrete une cinquantaine de pixels sous le
  centre : une arme qui mange le reticule rend le jeu aveugle. Le recul la tire vers
  l'oeil **et la grossit** (`scale(1.06)`) — en perspective centrale, une simple
  translation ne se lit pas comme un coup parti.
- **ON RECHARGE QUAND ON VEUT.** Le salon armait deja la recharge tout seul a zero balle,
  mais attendre d'etre a sec revient a se faire toucher pendant qu'on attend. Le bouton
  vit a cote du FEU, s'eteint quand le chargeur est plein ou qu'une recharge tourne, et
  **se signale en ambre** sous un tiers de chargeur. Touche `r` au clavier. La route
  `api/recharge` existait depuis le debut cote salon, elle n'avait simplement aucun
  geste pour l'appeler.

## Une prise de loin n'aide pas — mais la mesure a renverse l'ordre (21 decembre 2026)

Antoine : « si on ajoute une photo selfie de loin ca ameliorera la detection non ? »
Mesure, sur **trois photos differentes de deux personnes** (et non la meme image
redimensionnee, ce qui faussait tout) :

| reference | la meme personne, vue de loin | quelqu'un d'autre | ecart utile |
|---|---|---|---|
| prise de PRES (ce qu'on fait) | 0,46 | 0,35 | **0,11** |
| prise de LOIN (la proposition) | 0,42 | 0,32 | **0,10** |

**Aucun gain** : la ressemblance baisse des deux cotes, l'ecart ne bouge pas. Une
reference de loin est une reference plus pauvre, pas une reference mieux adaptee.

**Mais ces chiffres disent autre chose, et c'est plus grave** : nos 0,83 venaient d'une
MEME photo redimensionnee — flatteur et faux. Entre deux photos reellement differentes,
la meme personne tombe a **0,46**. Le seuil de 0,55 etait donc **au-dessus de tout** : en
partie, le visage ne reconnaissait presque personne. Trois consequences :

- **le vetement passe en PREMIER, le visage devient un secours** (il l'etait a l'envers).
  La couleur separe a 0,96 contre 0,26, le visage a 0,46 contre 0,35 — trois fois mieux,
  de dos en plus, et pour une fraction de milliseconde ;
- **le seuil du visage descend a 0,50**, puisqu'il ne tranche plus seul ;
- **ON APPREND EN JOUANT** (`api/apprend`). Quand le vetement a nomme quelqu'un **sans
  l'ombre d'un doute** (plus de 0,75, et 0,2 d'avance sur le second) et qu'on voyait son
  visage, ce visage-la est envoye au salon et s'ajoute a ses prises. Il vaut mieux que
  ceux du scan : il vient des conditions du jeu — l'autre camera, la bonne distance, la
  lumiere de la piece. C'est **ca** qui comble l'ecart qu'une prise de plus a
  l'enregistrement ne comblait pas. Les quatre dernieres sont gardees, les telephones
  relisent la liste des qu'elle change (`visagesRev`).

Nuance a garder en tete : ces photos sont un **pire cas** (annees d'ecart, barbe, lumiere
de festival). En partie, les prises datent de deux minutes et de la meme piece — la
verite est entre 0,46 et 0,83. C'est pour ca que le seuil reste a regler apres une vraie
partie, et que l'apprentissage, lui, s'ajuste tout seul.

## Les menus (21 decembre 2026)

Ce qui a change n'est pas l'allure, c'est le **chemin**.

- **LE MODE SE CHOISIT AVANT LE PRENOM.** L'accueil demandait un prenom, une equipe, puis
  offrait le solo en bouton gris tout en bas — alors que le solo ne demande **ni prenom
  ni scan**. Deux cartes maintenant, et le formulaire ne se **deplie** (`.repli.ouvert`)
  que si l'on choisit « a plusieurs ». Demander un prenom a quelqu'un qui veut jouer
  seul, c'est une porte fermee pour rien.
- **LE SALON MONTRE DEUX CAMPS COTE A COTE**, avec leur effectif et une coche par joueur
  pret. Une liste unique obligeait a lire la couleur de chaque liseré pour savoir qui
  etait avec qui. **CHANGER DE CAMP** ne refait pas scanner : le salon ne jette les prises
  que si le **prenom** change (c'est lui qui designe la personne), pas l'equipe.
- **INVITER** partage le lien (`navigator.share`, sinon presse-papier). La famille n'est
  pas sur Tailscale et personne ne retape au clavier d'un telephone une adresse a secret.
- **Le fond des menus est un halo et une trame**, pas une image : une image serait un
  telechargement de plus, et la camera prend tout l'ecran des qu'on joue. Les ecrans
  entrent en fondu (`venir`) — **sauf l'ecran de jeu**, ou un fondu sur l'image de la
  camera donnerait l'impression d'un ralenti.

## Un bouton hors de la fenetre est un bouton qui n'existe pas (21 decembre 2026)

Antoine : « cliquer sur les boutons doit ouvrir une nouvelle page sinon incliquable ».
Le formulaire se **depliait sous** les cartes de mode (`.repli.ouvert`), dans une page ou
rien ne defile (`overflow:hidden`, impose par l'ecran de jeu qui ne doit pas bouger d'un
pixel). Sur un petit telephone — et sur n'importe lequel des que le **clavier monte** —
le bouton CONTINUER passait sous le bord de l'ecran, sans aucun moyen d'aller le
chercher. Deux corrections, et la seconde est la vraie :

- **chaque etape a son ECRAN** (`#ecrNom`), avec son bouton de retour ;
- **les menus defilent** (`overflow-y:auto` sur `.ecran`), **l'ecran de jeu non**
  (`#ecrJeu { overflow:hidden }`). C'est ce qui protege de toutes les prochaines fois —
  une liste de huit joueurs dans le salon aurait pose le meme probleme.

A retenir pour toute page de ce genre : un `overflow:hidden` global pose pour un ecran
qui ne doit pas bouger **vole le defilement a tous les autres**, et le symptome n'est pas
« la page est coupee » mais « le bouton ne marche pas ».

## Trois armes, et le salon qui arbitre (21 decembre 2026)

- **LES CHIFFRES SONT DANS LE SALON**, pas dans la page : degats, chargeur, cadence et
  recharge vivent dans `ARMES` (`bin/lightwars.js`). Un telephone qui annoncerait
  « sniper, dix coups par seconde » ne serait pas cru — le client dit seulement sur QUI
  il tire. Meme regle que pour les touches.
  **Mais le mode solo n'a pas de salon** : la table est donc AUSSI dans `armes.js`
  (`stats`), et un controle du banc compare les deux chiffre par chiffre. Deux tables qui
  divergent donneraient un jeu ou la meme arme ne fait pas la meme chose selon le mode,
  et rien ne le dirait.
- **TROIS ARMES TRANCHEES** : pistolet (12 balles, recharge courte), fusil (30 balles,
  110 ms entre deux coups), sniper (5 balles, 1,3 s, **tue en un coup** — 3 degats pour
  3 vies). Deux armes qui se ressemblent n'en font qu'une.
- **ON N'EN CHANGE QU'A TERRE.** Pouvoir passer au sniper a l'instant ou l'adversaire
  apparait reviendrait a n'avoir qu'une arme, la meilleure : les sept secondes de
  renaissance sont le prix du choix. En solo, perdre une vie met **a terre trois
  secondes** — invulnerable, le temps de choisir — au lieu de ne rien faire.
- **LE DESSIN EST DE PROFIL, POINTE VERS LE HAUT-GAUCHE.** Deux versions precedentes ont
  echoue : de profil posee a plat (un objet sur une etagere) et vue de derriere en
  perspective centrale (lisible, mais on ne reconnaissait aucune arme). Une arme se
  reconnait a sa **ligne** — glissiere, garde-main, chargeur courbe, lunette —, et c'est
  de profil qu'on la voit. Chaque arme porte **sa propre largeur** (`large`) : un sniper
  n'occupe pas la place d'un pistolet.
- **LES MUNITIONS PASSENT DEVANT L'ARME**, avec un fond en degrade : dans un coin ou les
  deux cohabitent, un chiffre sans fond devient illisible des qu'il tombe sur le metal.
- **CHAQUE ARME A SON BRUIT** : le pistolet claque (souffle aigu court + chute de
  hauteur), le fusil est plus grave et plus sec, le sniper **detonne** — 0,3 s, puis deux
  queues decalees qui font la piece. Toujours fabrique a la volee, aucun fichier.

## Trois pannes du premier chargement (24 decembre 2026)

- **L'APERCU DU SCAN ROGNAIT LA MOITIE DE L'IMAGE.** `#apercu` prenait la place
  disponible (`flex:1`) — sur un telephone, un rectangle presque carre-portrait — pendant
  que la camera rend du **paysage**. Avec `object-fit: cover`, l'echelle vaut alors
  `max(354/640, 573/480)` : l'image est affichee a 764 px de large dans 354 px, soit
  **54 % rognes horizontalement**, et l'on ne voit qu'un bout de tete. Aucune constante
  ne pouvait corriger ca, chaque telephone rendant un format different : **l'apercu prend
  desormais le format de ce que la camera renvoie** (`aspectRatio` pose en JS apres
  `play()`), et la camera avant est demandee en **portrait** — plus de pixels sur le
  visage.
- **LE BOUTON PRENDRE NE REPONDAIT PAS** : le guidage detecte toutes les 120 ms et prend
  le verrou `occupe` ; la prise, elle, ne le prenait pas. Appuyer pile pendant un
  guidage lancait une **seconde detection sur le meme moteur** — human n'est pas
  reentrant — et la prise echouait sur « tete non vue », ou ne faisait rien. Elle attend
  maintenant son tour. (Symptome trompeur : au rechargement « ca marche », parce que les
  modeles sont en cache et que le guidage ne tombe plus au meme moment.)
- **LE MEME PRENOM REDEMANDAIT LA TETE.** Les prises vivaient dans l'objet joueur, et un
  joueur disparait : quarante-cinq secondes sans flux — telephone verrouille, onglet
  ferme — et il etait oublie. La memoire est tenue **par prenom** (`MEMOIRE`), ecrite
  dans `lightwars.json`. (Sa portee a ete **reduite** le meme jour, voir plus bas : une
  couleur ne se garde pas d'un jour a l'autre.)
- **LE BANC ECRIVAIT DANS L'ETAT DE LA VRAIE PARTIE.** Des que la memoire est persistee,
  deux instances qui partagent `lightwars.json` se marchent dessus : lancer le banc
  pendant une partie en effacait les visages. D'ou `PD_LW_ETAT`, et un banc qui tire son
  propre secret dans `/tmp`. Meme piege que le `server.js` d'essai de phone_director.

## Un onglet ferme sort des equipes (24 decembre 2026)

Un joueur qui fermait son onglet restait trois quarts de minute dans les equipes : il
comptait dans l'effectif, bloquait le compte des « prets », et restait une cible en
partie. Or **le depart se voit a la seconde** — c'est le flux SSE qui se coupe. Le salon
compte donc les flux ouverts **par joueur** (`ouverts`), et l'absence commence quand le
dernier se ferme (`partiA`).

- **Deux delais de grace, pas un** : **9 s dans le salon**, **25 s en partie**. Recharger
  la page ferme et rouvre le flux — on n'efface pas quelqu'un qui rafraichit — et un trou
  de reseau en pleine fusillade ne doit pas faire disparaitre un joueur de l'ecran des
  autres.
- **Il s'affiche GRISE et barre pendant ce delai** plutot que de disparaitre d'un coup :
  on comprend ce qui se passe, et s'il revient il reprend sa place sans que la liste ait
  saute. Un parti **ne compte pas comme pret** — sinon deux fantomes suffiraient a
  lancer une partie.
- L'ancienne regle (soixante secondes sans aucune nouvelle) reste **en filet**, pour un
  client qui n'ouvrirait jamais de flux.

**Et le banc ne rangeait pas ce qu'il croyait ranger** : il faisait sortir ses joueurs
PUIS demandait le retour au salon — or cette route exige un joueur connu, elle repondait
« entre d'abord », et la partie restait ouverte. Le controle du delai de grace mesurait
donc les 25 s de la partie au lieu des 9 s du salon. L'ordre compte : **le salon
d'abord, les departs ensuite**.

## La reference du vetement se prend COMME ON LA RELIRA (24 decembre 2026)

Antoine : « ca detecte bien qu'il y a quelqu'un mais ca ne trouve pas que c'est une
personne du jeu ». Le corps etait vu, le nom ne venait pas. La cause est une **mesure
faite de deux facons differentes** :

- en **jeu**, le torse se lit entre les epaules et les hanches (`torseDuCorps`,
  articulations de movenet) ;
- au **scan**, il etait deduit de la boite du visage (`torseSousLaTete`, « juste sous le
  menton »), parce que le selfie ne montrait qu'une tete.

Mesure qui tranche, en cadrage selfie reel (tete de 480 px dans un cadre 480x640) : la
zone calculee valait `[0, 638, 720, 546]` — elle **commencait deux pixels avant le bas de
l'image**. La signature enregistree ne contenait donc ni le vetement ni meme le mur :
deux selfies pris **devant des murs de couleurs differentes** rendaient la **meme**
signature (1,00), et la meme personne prise de pres puis de loin donnait **0,03**. En
jeu, plus rien ne correspondait.

Corrections :

- **une etape de plus, « Ton haut »**, prise de LOIN, bras tendu, la tete en haut de
  l'image. Au declic, une detection complete : si movenet voit un corps, le torse est lu
  par `torseDuCorps` — **la fonction meme que le jeu utilisera** ; sinon il est pris sous
  le menton, borne.
- **PAS DE GUIDAGE, et c'est une correction, pas une facilite.** Une premiere version
  mesurait la largeur d'epaules a chaque image pour dire « recule » / « approche ». Deux
  raisons de l'abandonner, aucune corrigeable : chaque mesure coute **2,4 s** (movenet
  redimensionne lui-meme l'image — la reduire a 320x240 ne gagne rien, mesure faite), et
  surtout, **une fois recule assez loin pour qu'on voie le buste, le bouton n'est plus a
  portee de main**. Deux reperes dessines (tete en haut, t-shirt dans le grand cadre) et
  une consigne qu'on lit une fois valent mieux qu'un guidage qui arrive apres coup.
- **`signatureCouleur` refuse une zone majoritairement hors cadre**. C'est le garde-fou
  general : sans lui, n'importe quel futur cadrage hasardeux rendrait une signature
  silencieusement fausse, au lieu de dire non.
- `torseSousLaTete` **a disparu** — et le banc verifie qu'il ne revient pas.

## Le visage disparait completement (24 decembre 2026)

Antoine : « si le visage est caché par le téléphone on ne peut pas toucher ». C'est le
cas NORMAL, pas l'exception — **chacun tient son telephone devant soi pour viser**, donc
le visage d'un adversaire est masque par son propre appareil la plupart du temps. Un
identifiant invisible n'est pas un identifiant, et aucun reglage ne rattrape ca.

Tout ce qui touchait au visage a ete retire :

- **plus de modeles** : `blazeface` et `faceres` ne sont plus charges ni meme livres
  (7,5 Mo de moins). Le jeu ne telecharge que `movenet-multipose` — **9 Mo au lieu de
  18** — et ne fait plus qu'**une** detection par tir au lieu de deux ;
- **plus d'ecran « Ta tete »** ni de trois prises : apres le prenom, on passe directement
  a **« Ton haut »**, une seule photo ;
- **plus de route `api/apprend`** (elle affinait les visages en jouant) ni de
  descripteurs cote salon : l'identite d'un joueur, c'est **sa couleur**, et rien
  d'autre. `pret` veut dire « a une couleur » ;
- `essai.html`, le banc de visee du premier jour, est supprime avec eux. `/lw/` rend
  desormais une phrase au lieu de l'ouvrir.

Le banc verifie qu'**aucun visage ne revient** (`sansVisage` : ni `torseSousLaTete`, ni
`nomme`, et `cfg.face.enabled === false`) — c'est la tentation evidente au prochain bug
de reconnaissance.

**Deux bugs trouves en faisant le menage :**

- **une requete invalide effacait la donnee valide** : la route `visage` assignait
  `joueur.couleur` AVANT de verifier, puis refusait. Un appel malforme remettait donc le
  joueur a « pas pret » sans que rien ne le dise. On valide avant d'ecrire.
- **un banc interrompu laisse son salon en vie**, et la panne qui suit ment : le nouveau
  salon ne peut pas prendre le port et meurt — mais il a **deja ecrit son secret** dans
  le fichier d'etat. Le banc parle alors a l'ancien salon avec le secret du nouveau et
  recoit « lien invalide » sur des routes qui marchent. `test/lightwars.js` fait
  desormais place nette (`fuser -k`) avant de demarrer, et `premierEtat` **dit pourquoi**
  il echoue au lieu de rendre `null` en silence.


## On redemande la photo, meme a un prenom connu (24 decembre 2026)

Tant que l'identite tenait a un VISAGE, retrouver un prenom suffisait : un visage ne
change pas entre deux parties. Depuis qu'elle tient au **vetement**, garder une couleur
est un piege — on se change, et le salon continuerait de designer quelqu'un par un
t-shirt qu'il ne porte plus. **La photo est donc redemandee.**

Une seule exception, volontairement etroite : **le meme appareil revenu dans les dix
minutes** (`MEM_FRAIS`). C'est le telephone qu'on verrouille, l'onglet qu'on recharge, le
reseau qui saute en pleine partie — ressortir faire une photo la serait absurde. La
memoire retient donc, a cote de la couleur, **l'identifiant d'appareil et l'heure**, et
ne rend la couleur que si les deux concordent.

**Et l'identifiant est celui de l'APPAREIL, pas une place dans le salon.** Il n'etait
accepte que si le joueur figurait encore dans la partie : apres une sortie — ou un
redemarrage du service — le meme telephone recevait un identifiant neuf et perdait sa
couleur, exception comprise. Le salon accepte desormais celui que le client presente des
lors qu'il en a la forme. Ce n'est pas un secret : c'est le lien de la partie qui protege
l'acces, et tout le monde le partage deja.

## « Ca bloque a "on regarde" en boucle » (24 decembre 2026)

Une **ligne survivante**. Le retrait du visage avait laisse, dans `ouvreLeHaut()`, un
`human.config.face.enabled = true` — et les modeles de visage, eux, n'etaient plus
livres. `human.detect` partait donc chercher `blazeface.json`, recevait un 404 et
**n'en revenait pas** : l'ecran restait sur « on regarde… », sans erreur, sans fin.

Trois corrections, et la deuxieme vaut pour tout le reste du jeu :

- la ligne est partie, et le **banc lit desormais le TEXTE des fichiers** pour verifier
  qu'aucun `face.enabled = true` ne revient. Une ligne qui ne s'execute que sur un ecran
  precis n'est pas attrapee autrement ;
- **une detection est bornee dans le temps** (`Promise.race`, 20 s). On ne prevoira
  jamais tout ce qui peut manquer a un modele ; on sait borner l'attente ;
- **a defaut de corps detecte, on lit le cadre qu'on a dessine**. L'utilisateur y a mis
  son t-shirt — c'est le contrat de l'ecran — donc cette zone vaut mieux qu'un refus.

**Et le modele se chauffe a l'accueil.** La toute premiere detection compile ses
programmes graphiques : **14 s** sur le processeur du serveur, **5 s** ensuite. La payer
pendant qu'on lit l'ecran d'accueil vaut mieux que la payer au declic de la photo — ou
au premier coup de feu.

## « Je touche mon frere, lui ne me touche pas » (24 decembre 2026)

Panne **asymetrique**, donc ce n'est jamais la detection : les deux telephones voient les
corps. C'est l'IDENTIFICATION qui echouait d'un seul cote, et la cause tient en une
phrase d'Antoine — « j'ai utilise plein de pseudos ».

Chaque pseudo avait cree un joueur, chacun avec **le meme t-shirt**. Quand le frere
tirait, sa liste de couleurs contenait cinq entrees quasi identiques : la **marge** avec
le deuxieme candidat n'etait jamais atteinte, « pas sur » l'emportait, et aucun tir ne
portait. Lui, Antoine, n'avait qu'un seul « frere » a comparer — d'ou l'asymetrie
parfaite.

Pourquoi les pseudos abandonnes etaient-ils encore la ? Parce que **`visagesRev` ne
changeait qu'a l'enregistrement d'une couleur**, jamais a une arrivee ni a un depart :
les telephones gardaient donc la liste du debut, partis compris. Trois corrections :

- `visagesRev` change aussi quand quelqu'un **entre** ou **quitte** ;
- **ceinture** : `nommeParCouleur` ne compare plus qu'aux joueurs presents dans
  `VUE.joueurs`, qui est toujours a jour — meme si la liste des couleurs a pris du
  retard ;
- et la condition `&& GENS.length` du rafraichissement est tombee : un telephone entre
  AVANT que les autres ne posent leur couleur avait une liste vide, et **comme elle etait
  vide il ne la rechargeait jamais**.

**Deux outils pour voir ca de l'exterieur**, parce que le symptome ne disait rien :

- **une pastille de couleur dans le salon**, par joueur : c'est le seul endroit ou l'on
  verifie son propre scan avant de jouer. Grise alors qu'on porte un pull rouge = on a
  photographie le mur ;
- **un tir rate dit pourquoi** : « personne d'enregistre » (on n'a vu aucun corps connu)
  ou « inconnu (Lea 0,42) » (on a vu quelqu'un, la ressemblance ne suffit pas). Les deux
  appellent des corrections differentes.

**Et la memoire se purge.** Douze essais de pseudo un soir de mise au point la
remplissaient (`MEM_MAX`), evincant les entrees utiles. Ce qui a passe `MEM_FRAIS` ne
servira plus jamais — seul le meme appareil revenu vite la reclame — donc on le jette au
chargement et a chaque ecriture.

**Piege de cette correction** : la purge appelait `maintenant()`, une `const` definie
plus bas. Au chargement du fichier elle n'existe pas encore, l'erreur partait dans le
`catch` (large) du bloc de lecture, et **la purge ne se faisait jamais sans que rien ne
le signale**. `Date.now()` directement. A retenir : un `catch` pose pour « premier
demarrage » avale aussi les erreurs de programmation.

## Le plus ressemblant gagne, et un mode visee (24 decembre 2026)

- **SEUIL A 0,10, PLUS AUCUNE MARGE.** Antoine s'est vu refuser a **0,54** pour un seuil
  a 0,55 — sous le nom qui etait pourtant le sien. Les 0,96 mesures au banc comparent
  deux cadrages de la MEME image ; entre un scan et une partie, la lumiere a change et
  les chiffres tombent. Le reglage voulu : **celui qui ressemble le plus l'emporte**, du
  moment qu'il depasse 0,10. Se tromper de cible de temps en temps vaut mieux que de ne
  jamais pouvoir toucher personne.
  Consequence a connaitre : le filtre des **joueurs presents** devient le seul garde-fou
  contre un nom errone — sans lui, un joueur parti serait desormais designe sans hesiter.
- **UN MODE VISEE** (bouton ◎ a gauche du FEU, touche `v`) : l'image grossit deux fois,
  une lunette s'affiche, et le reticule se resserre. Le zoom est **numerique** et pose en
  CSS, mais il entre dans `echelleVideo` : a x2, le cercle de visee couvre deux fois
  moins d'image, donc on vise deux fois plus fin. Sans ce report, le reticule designerait
  un point et le tir en toucherait un autre — le bug de decembre, exactement.
  **La detection continue de travailler sur l'image entiere** : ce qui sort du cadre
  reste vu, et les etiquettes des adversaires ne disparaissent pas parce qu'on a zoome.

## Deviner la couleur malgre l'ombre et le soleil (24 decembre 2026)

Le symptome d'Antoine — « inconnu (Coucou 0,54) » sous son propre nom — n'etait pas un
probleme de seuil : c'etait **la lumiere**. Trois corrections dans `signatureCouleur`,
et chacune repond a une mesure.

- **LA LUMIERE AMBIANTE EST MESUREE A PART** (`refLumiere`, « monde gris ») : moyenne des
  canaux sur l'image ENTIERE, par laquelle on divise chaque pixel. Reste la couleur du
  vetement **relativement a sa scene**, qui ne bouge plus quand on passe de l'ombre au
  soleil. La moyenne se prend sur l'image, **jamais sur le torse seul** — un torse uni
  est sa propre moyenne, le normaliser par lui-meme rendrait du gris a tous les coups.
- **LA CORRECTION EST PARTIELLE** (exposant 0,75). A pleine force, une image qui ne
  contient QUE le vetement — un adversaire colle a l'objectif — redevient grise et
  **toutes les couleurs se valent** (mesure : bleu contre rouge, 1,00). Aux trois quarts,
  l'eclairage est compense sans que la couleur s'efface. Le prix : une lampe tres chaude
  se corrige un peu moins bien (0,81 au lieu de 0,92).
- **PLUS DE BASCULE ENTRE « COULEUR » ET « GRIS »**, et c'est la correction decisive. Un
  gris-bleu photographie au soleil tombait du cote couleur, le MEME a l'ombre du cote
  gris : **0,00** de ressemblance. La cause n'est pas le reglage du seuil — dans les tons
  sombres les trois canaux se rapprochent (8 bits, l'arrondi mange les ecarts) et la
  saturation chute mecaniquement. Chaque pixel est donc **reparti entre les deux** selon
  sa saturation, et la clarte s'etale elle aussi sur deux cases.
- **ON ETALE SUR LES TEINTES VOISINES** (0,6 / 0,14 / 0,14) : deux photos de la meme
  chemise tombent souvent de part et d'autre d'une frontiere de case.

Mesures, avec un haut peu sature passe a l'ombre (gain 0,3) :

| | meme haut a l'ombre | un autre haut a l'ombre |
|---|---|---|
| avant | **0,00** | 1,00 |
| apres | **0,94** | 0,19 |

Sur photos reelles : **0,98** a l'ombre, **0,81** sous lampe chaude, le voisin a **0,20**.

## L'app posee sur l'ecran d'accueil (24 decembre 2026)

« Si je mets en app, ca ne marche pas » : l'app s'ouvrait ailleurs que sur la partie, et
affichait une phrase au lieu du jeu. Deux causes, et une regle a retenir.

- **LE SECRET ETAIT POSE EN JAVASCRIPT.** La page corrigeait au chargement l'adresse de
  son `<link rel="manifest">` ; **iOS, lui, lit le document tel qu'il arrive** pour
  decider quoi installer. Il recevait donc un manifeste sans secret. C'est le serveur qui
  reecrit desormais la balise en servant la page (`sert(..., remplace)`).
- **ET LE DEFAUT DU MANIFESTE ETAIT NUISIBLE** : `start_url` valait `/lw/`, une adresse
  qui ne menait a aucune partie. Sans secret, **on n'envoie plus de `start_url` du
  tout** — le telephone garde alors l'adresse depuis laquelle on a installe, qui est la
  bonne.
- **`/lw/` SERT LE MENU**, plus un message. Il a rendu un 404, puis une page « ouvre
  d'abord le lien » : dans une app plein ecran, ca se lit comme une panne. Sans secret,
  la page se rabat sur ce qu'elle sait faire seule — **le solo marche**, il ne demande
  rien a personne — et « a plusieurs » dit ce qui manque.

**Et ce qu'il ne faut PAS esperer d'iOS** : une app posee sur l'ecran d'accueil a son
**propre stockage**, separe de Safari. Le lien retenu dans `localStorage` (`lw_lien`) ne
lui est donc d'aucun secours au premier lancement — il ne sert qu'a elle-meme ensuite.
Tout ce qui doit survivre a l'installation doit tenir dans **l'URL ou le manifeste**.

## Une troisieme equipe (30 decembre 2026)

Le jeu a eu deux camps pendant des semaines, et la **binarite s'etait ecrite partout** :
« l'autre equipe », « passer chez les bleus », deux colonnes, deux nombres. Ajouter un
camp, c'est surtout defaire ces raccourcis.

- **LE SCORE SE COMPTAIT A L'ENVERS**, et personne ne pouvait le voir a deux : il
  additionnait les touches **recues** en les creditant « a l'autre » (`score[j.equipe ===
  'bleu' ? 'rouge' : 'bleu'] += j.recu`). Avec deux camps le resultat tombe juste par
  accident ; avec trois, un point marque par le violet allait au bleu. On compte
  desormais les touches **donnees**, ce qui vaut pour n'importe quel nombre d'equipes.
- **LA LISTE FAIT FOI, DES DEUX COTES** : `EQUIPES` dans le salon (qui la publie dans
  `vue()`), `EQ` dans la page (noms et couleurs). Les camps du salon, les boutons de
  choix, les pastilles et le classement de fin sont **fabriques** par boucle — ajouter
  un quatrieme camp ne demandera pas d'y revenir.
- **LE BOUTON DE CAMP ANNONCE OU L'ON VA**, et tourne (`campSuivant`) : « passer chez les
  autres » n'a plus de sens a trois.
- **NI VERT NI AMBRE** pour la nouvelle couleur : le vert dit « cible valide » dans le
  viseur, l'ambre annonce un danger. Un camp dans ces teintes se lirait comme un etat du
  jeu — d'ou le **violet**.
- **Le bandeau de score n'affiche que les camps qui ont du monde** : trois nombres en
  haut d'ecran alors qu'on joue a deux, c'est une colonne a lire pour rien. En **solo**,
  il n'y a donc qu'un score — et les robots encore debout se comptent a cote de la vague,
  la ou on lit le temps a plusieurs.

## GPS et gyroscope : non. Un nom par corps : oui (30 decembre 2026)

Antoine : « tu pourrais utiliser le gps + gyroscope pour eviter les erreurs de
reconnaissance ? » L'idee est juste — il manque bien une information pour departager —
mais **les capteurs ne portent pas sur le cas a departager** :

| cap faux de… | ecart lateral a 4 m |
|---|---|
| 10° | 0,7 m |
| 20° | **1,5 m** |
| 40° | 3,4 m |

Deux joueurs cote a cote sont a **0,8 – 1,5 m** l'un de l'autre, et la boussole derive de
20 a 40° en interieur : le controle se tromperait exactement la ou l'on compte sur lui.
Le GPS, lui, donne 3 a 5 m en plein ciel et 10 a 20 sous un toit — il place toute la
famille au meme point. Ils ne trancheraient que des cas qu'on traite deja autrement (un
joueur parti, un absent).

**Ce qui manquait vraiment etait gratuit : une personne ne peut pas etre a deux
endroits.** Chaque corps etait nomme dans son coin, donc deux personnes a l'ecran
pouvaient revendiquer le meme joueur — et c'est precisement la que ca se trompait : celui
qu'on vise ressemble a Lea a 0,55, le voisin a 0,95, et c'est pourtant le premier qui
recevait le nom.

`affecteCouleurs` resout donc les corps **ensemble** : toutes les paires (corps, joueur)
sont classees par ressemblance, on sert la meilleure d'abord, et l'on retire au fur et a
mesure le corps et le joueur deja pris. Celui qu'on vise herite de son meilleur choix
**encore libre**. Mesure au banc : nommes separement, deux corps rendent `Lea,Lea` ;
resolus ensemble, `—,Lea`.

Les **etiquettes** passent par la meme affectation : voir deux fois le meme prenom
au-dessus de deux personnes est le symptome visible de l'erreur qu'on corrige au tir.

## Le filtre de position (30 decembre 2026)

Antoine, apres avoir lu les chiffres ci-dessus : « rajoute quand meme le controle GPS et
rotation, il ne faut regarder que les personnes raisonnablement touchables — je ne veux
pas toucher quelqu'un qui est a l'autre bout de la salle. » L'usage est le bon, et il
n'est pas celui que les chiffres refusaient : **ecarter l'absurde**, pas departager deux
voisins.

- **CE QU'IL FAIT** : chaque telephone publie sa position et son cap (`POST api/ou`, une
  fois toutes les trois secondes), le salon les redistribue, et le tireur retire de ses
  candidats ceux qu'il ne peut PAS etre en train de viser — au-dela de **30 m**, ou
  au-dela d'un cone de **75°** autour de son cap.
- **CE QU'IL NE FAIT PAS** : trancher entre deux personnes cote a cote. Il n'en a pas la
  precision et ne doit pas pretendre l'avoir.
- **SA REGLE DE CONDUITE, et c'est la partie qui compte : dans le doute, il laisse
  passer.** Position absente, plus vieille que 30 s, ou trop imprecise pour la distance
  en jeu — il se tait. Concretement : l'angle n'est consulte que si l'incertitude des
  deux positions est **inferieure a la distance** qui les separe (a quatre metres avec
  dix metres de marge, la direction est un tirage au sort), et jamais si le flou
  angulaire depasse 50°. Un capteur qui hesite ne doit jamais empecher de jouer.
- **TOUTES LES MARGES SONT ADDITIONNEES** : `prec` (la marge annoncee par chaque
  telephone) voyage avec la position, et la distance doit depasser `30 m + prec_moi +
  prec_autre` pour qu'on ecarte. Un GPS qui annonce 60 m de marge n'ecarte plus personne.
- **Le rate le dit** : « trop loin, ou pas dans cette direction » quand des joueurs ont
  ete retires par la position — la seule explication que le tireur puisse corriger en
  bougeant.
- Les capteurs ne sont demandes qu'**en entrant en partie**, et leur refus ne change rien
  au jeu.

Verification au banc : a 10 m dans l'axe on vise, a 100 m non, dans le dos a 50 m non —
mais avec un GPS a 60 m de marge, a quatre metres, ou sur une position d'il y a une
minute, **on ne tranche plus**.

## Les mines (30 decembre 2026)

Une par joueur, posee **sur sa propre position** (bouton a gauche du FEU). En poser une
seconde **amorce** la premiere : trois secondes de sursis pendant lesquelles ceux qui
sont dans le rayon sont prevenus, puis tout ce qui se trouve dans **trois metres** meurt
d'un coup — toutes ses vies, pas une.

- **L'ARBITRE EST LE SALON**, comme pour les touches : il connait toutes les positions,
  et le compte a rebours doit etre le meme pour tout le monde. Un telephone ne decide
  pas qu'il a survecu.
- **LE GPS N'A PAS LA PRECISION DE CE RAYON**, et la premiere version s'est fait
  rattraper : « si j'appuie et que personne ne bouge, tout le monde meurt meme s'ils sont
  loin ». Evidemment — avec dix metres d'incertitude, **chacun est a zero metre de
  chacun**. Trois conditions sont donc exigees pour mourir, et chacune repond a un cas :
  1. **etre dessus** selon la meilleure estimation, sans preter de marge a personne
     (sinon l'incertitude tue la piece entiere) ;
  2. **que le telephone sache ou il est a cette echelle** (`MINE_PREC_MAX`, 6 m) : au-dela
     on ne peut affirmer de personne qu'il etait dessus. Seul **le poseur** echappe a
     cette condition — la mine a ete posee a SA position, il est dessus par construction ;
  3. **n'avoir pas bouge** (`MINE_FUITE`, 2 m depuis l'alerte). C'est ce qu'on annonce
     aux joueurs, et c'est la mesure la plus fiable dont on dispose : le **deplacement**
     d'un meme telephone est bien meilleur que sa position absolue, le biais du GPS
     etant commun aux deux mesures et s'annulant.
  Consequence a connaitre : **en interieur, la mine ne tue guere que son poseur**, parce
  que personne d'autre n'a une position assez sure. C'est volontaire — mieux vaut une
  mine inoffensive qu'une mine qui fauche la maison. Dehors, avec 3 a 5 m de precision,
  elle fait son travail.
  L'**alerte**, elle, reste large mais plafonnee (la marge comptee ne depasse pas 6 m) :
  prevenir tout le monde a chaque mine reviendrait a ne prevenir personne.
- **LES MINES BATTENT A 250 ms**, pas a la seconde comme le reste : un sursis de trois
  secondes verifie une fois par seconde, c'est jusqu'a un tiers du delai d'erreur.
- **Le poseur saute avec**, s'il est reste dessus — et le banc le verifie.
- L'alerte prend **tout l'ecran** avec son decompte et une alarme a deux notes : on la
  recoit en courant, dos a l'ecran, et elle ne dure que trois secondes.
- Pas de mines en **solo** : il n'y a personne a piéger.

**Et un bug de style, trouve en regardant la capture** : `font: 800 64px/1 inherit` est
**invalide**. Dans le raccourci `font`, la derniere valeur est une FAMILLE de police ;
`inherit` n'en est pas une, et le navigateur jette la declaration **entiere** — poids,
taille et interligne compris. **Vingt-six regles** de la page etaient dans ce cas depuis
le debut : ca ne se voyait pas tant que les tailles demandees restaient proches des 16 px
par defaut, et ca a saute aux yeux le jour ou l'une d'elles demandait 64. Le banc lit
desormais la feuille de style pour que ca ne revienne pas.

## « Sans position, pas de mine » et le mode diagnostic (30 decembre 2026)

- **LE REFUS DE MINE ETAIT MUET SUR SA CAUSE.** Le suivi de position tourne en fond
  depuis l'entree en partie, mais il peut n'avoir **encore rien trouve** — en interieur,
  un premier point GPS demande parfois une dizaine de secondes, et il peut ne jamais
  venir. Le bouton **declenche desormais une recherche** (`getCurrentPosition`, ce qui
  pose aussi la demande d'autorisation si elle ne l'a jamais ete), le dit (« on cherche
  ta position… »), et pose la mine des qu'elle arrive. S'il n'y a vraiment pas de GPS :
  « pas de GPS ici — pas de mine ». Le bouton se **grise** sans se desactiver : c'est
  justement en appuyant qu'on lance la recherche.

- **UN MODE DIAGNOSTIC**, parce qu'« on ne reconnait pas les bonnes personnes » ne se
  corrige pas en devinant une fois de plus. **Bouton ⓘ en haut a droite** (ou touche
  `d`) — il a d'abord ete cache derriere un appui long sur les munitions, et personne ne
  l'a trouve : un outil qu'on sort quand ca se passe mal doit etre sous les yeux. Le
  caractere « ⓘ » lui-meme a ete remplace par un **dessin**, bien des polices ne l'ayant
  pas — et un carre vide ne se tape pas.
  Il ouvre un **panneau** qui repond aux trois questions d'un rate, **meme quand aucun
  corps n'est detecte** (sinon il se tairait exactement quand on en a besoin) :
  - **vêtement** : le meilleur candidat et le suivant, **en %**, avec le seuil ;
  - **position** : l'adversaire le plus proche, sa distance, la marge cumulee des deux
    GPS, et si le filtre l'a garde ou ecarte ;
  - **angle** : l'ecart au cap et le cone accepte — ou « trop flou, filtre inactif »,
    qui est le cas le plus frequent en interieur.

  Et sur chaque corps detecte :
  - **la zone lue** (rectangle jaune) — si elle tombe sur le mur ou le pantalon, c'est le
    reperage du torse qu'il faut revoir, pas les couleurs ;
  - **la couleur lue** (une pastille, la meme traduction que celle du salon) — a comparer
    d'un coup d'oeil au vrai vetement ;
  - **les deux meilleurs candidats avec leurs scores** — a 0,40 contre 0,38, deux joueurs
    se ressemblent trop ; si le bon est a 0,15, c'est la prise qui est ratee.

  Ces trois symptomes appellent des corrections differentes, et c'est pour ca qu'il faut
  les distinguer **avant** de toucher a quoi que ce soit.

## « Pas de boussole », et deux t-shirts a 50 % chacun (30 decembre 2026)

**LA BOUSSOLE N'ARRIVAIT JAMAIS**, et le panneau de diagnostic le disait sans pouvoir
l'expliquer. iOS exige que `DeviceOrientationEvent.requestPermission()` parte d'un
**geste** ; elle etait demandee automatiquement en entrant en partie, donc refusee — en
silence, comme toujours avec cette API. La demande attend desormais le **premier contact
avec l'ecran de jeu**, qui en est un. (Meme piege que la dictee du telephone, meme
famille de permissions.)

**LA CLARTE N'ENTRAIT PAS DANS LA SIGNATURE DES COULEURS**, seulement dans celle des
gris. Mesure : un **rouge vif et un bordeaux rendaient 1,00** — litteralement la meme
signature. C'est tout le « ca hesite entre Capou et Fk, 50 % chacun ». Les cases
chromatiques comptent donc maintenant **12 teintes x 2 saturations x 3 clartes**, plus 3
gris (75 cases).

Et l'echelle de clarte est **logarithmique**, ce qui n'est pas un raffinement : en
lineaire, tout ce qui est plus lumineux que la piece tombait encore dans la meme case et
les deux rouges restaient a **0,92** quelle que soit la taille du sujet. En doublements
de luminosite — moitie moins, autant, deux fois plus — ils se separent enfin :

| | avant | lineaire | logarithmique |
|---|---|---|---|
| rouge vif / bordeaux | 1,00 | 0,92 | **0,27** (sujet lointain) |
| le meme rouge a l'ombre | — | 1,00 | **0,99** |

L'invariance a la lumiere tient, parce que la clarte reste **relative a la scene** : une
division par deux de toute l'image ne change aucun rapport.

**L'ANGLE DEPARTAGE, IL NE TRANCHE PAS.** Quand deux vetements se ressemblent, la
direction ou l'on vise est ce qui reste — mais elle entre comme un **bonus plafonne a
0,12**, jamais comme un filtre : de quoi separer deux candidats a egalite, pas de quoi
renverser un ecart franc (le banc verifie les deux). Il vaut zero des que la position est
trop imprecise pour la distance en jeu, ce qui le rend inoffensif en interieur.

**Au passage** : la pastille de couleur du salon se calculait sur 27 cases. Passee a 75,
elle n'en fabriquait plus **aucune** — et le vestiaire perdait le seul endroit ou l'on
verifie son propre scan. Le decoupage est desormais ecrit aux deux endroits, et le banc
compare les couleurs rendues.


## Une mine qui en est une (30 decembre 2026)

Antoine : « les mines ne marchent pas du tout ! elles ne se declenchent pas quand
quelqu'un d'autre passe proche, et elles se declenchent sur le poseur direct souvent ».
Les deux reproches portaient sur la meme erreur de conception.

- **CE N'ETAIT PAS UN PIEGE, c'etait une grenade a retardement.** La mine n'explosait que
  si son poseur en posait une seconde ; personne d'autre ne pouvait la declencher. Elle
  **s'amorce desormais toute seule** des qu'un **adversaire** entre dans son rayon
  (`amorcePar`), et poser une seconde mine reste un moyen de la faire sauter a volonte.
- **SON CAMP PASSE DESSUS.** Le poseur et ses coequipiers ne la declenchent pas, ne sont
  pas alertes et **ne sont pas touches** : la version precedente tuait son poseur des
  qu'il posait une seconde mine sans s'eloigner, ce qui rendait l'arme inutilisable. Un
  piege ne doit pas etre dangereux pour celui qui le tend.
- **LE SEUIL DE PRECISION PASSE DE 6 A 25 m.** A six metres, aucune mine n'explosait
  jamais en interieur — c'est l'autre moitie de « elles ne se declenchent pas ». Ce n'est
  pas ce seuil qui protege les joueurs, c'est **la fuite** : on previent, et deux metres
  de deplacement sauvent. Le seuil ne sert plus qu'a ecarter un telephone qui s'avoue
  perdu.
- Ce qu'on **retranche** a la distance pour prevenir et pour declencher reste plafonne a
  6 m (`MINE_PREC_ALERTE`) : rater un declenchement rend la mine invisible, un
  declenchement de trop laisse trois secondes pour courir.

## Le debogueur montre toutes les mines (30 decembre 2026)

« Les mines n'explosent toujours pas au contact des autres joueurs » — et aucun moyen de
savoir pourquoi. Le panneau de diagnostic affiche donc **une ligne par mine posee**, pour
**chaque** joueur, les siennes comprises :

    mine  Capou · 2.6 m · prête
    mine  Moi   · 0.4 m · ton camp
    mine  Fk    · 12.1 m · amorcée

Trois choses y sont, et la troisieme est celle qui manquait :

- **le nom du poseur** — « mine [nom] », comme demande ;
- **sa propre distance** a cette mine, calculee **par le salon** (lui seul a les
  positions ; le client, lui, n'a jamais eu les coordonnees des autres) ;
- **ce qui l'empeche d'y sauter**, nomme dans l'ordre ou le declencheur le verifie :
  `tu n'as pas de position` · `ton camp` · `ton GPS est perdu` · `trop loin` · `prête`.

**La reponse la plus frequente sera « ton camp »** : une mine ne se declenche que sur un
ADVERSAIRE du poseur. Deux joueurs de la meme equipe peuvent se marcher dessus sans
jamais rien faire sauter — c'est voulu, mais ca se confond avec une panne tant que rien
ne le dit.

## Le rayon, l'approche, et le GPS en tete du debogueur (30 decembre 2026)

« D'un bout a l'autre de la piece, des que je cree une mine elle s'amorce et eclate sur
Capu » : le GPS d'interieur place a « un metre » quelqu'un qui est a dix. **Reduire le
rayon ne suffisait pas** — a 1,5 m comme a 3 m, une distance fausse reste fausse.

Ce qui regle le probleme est ailleurs : **il faut s'etre APPROCHE**. La distance absolue
entre deux telephones est inexploitable sous un toit ; l'**ecart** de distance, lui, est
fiable — le biais du GPS est lent et commun aux deux mesures, donc il s'annule. Le salon
retient donc, pour chaque joueur et chaque mine, **la plus grande distance qu'il lui ait
vue**, et exige d'en avoir perdu **deux metres** (`MINE_APPROCHE`) :

- qui n'a jamais ete loin ne s'est jamais approche — il ne declenche rien et ne saute
  pas, meme si le GPS le pose sur la mine ;
- qui arrive vraiment (vingt metres, puis un) declenche et saute s'il reste.

La meme exigence vaut pour le **declenchement** et pour les **degats** : sans elle sur
les degats, celui que le GPS place a tort sur la mine sautait quand meme avec les autres.
Le rayon passe par ailleurs a **1,5 m** (un pas, pas une piece) et le plafond de
precision a 12 m. Le debogueur affiche le motif exact : `tu ne t'es pas approché`.

**Et le panneau s'ouvre desormais sur le GPS** : coordonnees, marge annoncee, cap, et
l'age de la mesure si elle a plus de cinq secondes. Tout le reste en decoule — distances
aux mines, filtre de position, filtre d'angle — et des coordonnees figees ou une marge de
vingt metres expliquent la moitie des surprises, encore faut-il les voir.

## Le suivi de position ne demarrait pas sur le chemin normal (30 decembre 2026)

« Les coordonnees gps affichees ne changent toujours pas » — apres avoir corrige le
cache, apres avoir ajoute un sondage actif. La cause etait en amont de tout ca :
**`suisMaPosition()` n'etait appelee que par `rejoinsLaPartie()`**, c'est-a-dire en
rejoignant une partie DEJA commencee. Lancee depuis le salon — le cas normal — on passe
par `surEtat`, et le suivi ne demarrait **jamais**.

Les seules coordonnees venaient alors du bouton mine, qui prend **un point unique** avec
`getCurrentPosition`. D'ou une position parfaitement figee, et une mine de Capou
immobile a 3,3 m.

Trois lecons, dans l'ordre d'importance :

- **un demarrage doit etre pose sur l'ETAT, pas sur un chemin.** La condition est
  desormais « la partie tourne et je suis un joueur », dans `surEtat`, et la fonction se
  garde elle-meme d'un second demarrage. Peu importe par ou l'on arrive.
- **ca ne se voit pas a l'execution** sans deux telephones et une vraie partie — mais ca
  se lit dans le texte. Le banc verifie que `surEtat` lance le suivi.
- **un refus doit se voir** : les deux rappels d'erreur de la geolocalisation etaient
  vides. Permission refusee, position indisponible et delai depasse donnaient le meme
  ecran muet. Le panneau dit maintenant « suivi ARRETE · refusé », et compte les mesures
  recues — c'est ce qui separe « le capteur ne bouge pas » de « on ne recoit rien ».

## Savoir ce que le telephone envoie vraiment (30 decembre 2026)

Apres trois corrections successives, les coordonnees restaient figees — et chaque fois
j'avais corrige une cause plausible sans pouvoir verifier laquelle agissait. Quand « les
coordonnees ne changent pas », il n'y a pourtant que **trois** possibilites :

1. le telephone **n'envoie rien** ;
2. il envoie **toujours la meme chose** (le capteur ne se rafraichit pas) ;
3. l'**affichage** ne se refait plus.

Aucune ne se distingue depuis l'ecran. D'ou deux ajouts :

- **`GET /lw/api/journal-ou?s=<secret>`** : les six dernieres positions recues par joueur,
  avec leur age et le nombre total. Lisible **pendant** une partie, depuis n'importe ou,
  sans toucher au telephone. C'est ce qui separe (1) de (2).
- **le panneau se refait a chaque etat recu** (dans `dessineJeu`), et non plus seulement
  apres une detection reussie — il n'etait redessine que dans la boucle de vision, donc
  au mieux une fois toutes les deux secondes, et **jamais** si la camera ou la detection
  s'arretait. C'etait (3), et il fallait l'eliminer pour pouvoir lire les deux autres.

**Lecon** : quand une correction « plausible » ne change rien **trois fois de suite**,
le probleme n'est pas la correction — c'est qu'on ne mesure pas. Instrumenter d'abord.

## La position arrivait, elle n'etait jamais DIFFUSEE (30 decembre 2026)

Quatre corrections plausibles n'avaient rien change ; le journal (`api/journal-ou`) a
tranche en une lecture : le telephone envoyait **quinze positions, toutes les trois
secondes, toutes differentes**. Tout marchait — sauf la derniere etape.

**`POST api/ou` enregistrait la position sans jamais appeler `pousse()`.** Les ecrans ne
recevaient donc un etat que lorsque AUTRE CHOSE le declenchait (un tir, une mine, un
changement de vie). En situation calme, aucun flux ne partait et chaque telephone restait
sur le dernier etat connu. « Les coordonnees ne changent pas » etait **exact**, et le
capteur n'y etait pour rien — pas plus que le cache, le suivi passif ou le chemin de
demarrage, corriges tour a tour pour rien.

La diffusion est **groupee** : la route pose un drapeau (`P.aPousser`), et le battement
de 250 ms envoie un seul etat pour toutes les positions arrivees entre-temps — sinon
chaque joueur declencherait un envoi complet toutes les trois secondes. Elle vaut aussi
**au salon** : c'est la qu'on verifie son GPS avant de lancer.

Deux lecons :

- **ecrire une donnee et la diffuser sont deux actes**, et rien dans le code ne le
  rappelait : toutes les autres routes de ce fichier finissent par `pousse()`, celle-ci
  l'avait simplement oublie. Une route qui modifie l'etat partage doit le dire.
- **le panneau affiche six decimales** : a cinq, un deplacement d'un metre ne se voit
  pas bouger. C'est au sixieme chiffre que vit le bruit du GPS.

## Immobile, un telephone bouge de cinq metres (30 decembre 2026)

Antoine, une fois les coordonnees enfin affichees et rafraichies : « meme en restant
immobiles, les chiffres de fin changent, de 03 a 45 ». A la **sixieme decimale**, une
unite vaut **11 cm** en latitude : 42 unites, c'est **4,7 m** d'oscillation sur place.
Ce n'est pas un defaut, c'est le capteur — mais ca disqualifie tout seuil plus petit.

- **LE SEUIL D'APPROCHE ETAIT DANS LE BRUIT** (2 m) : une mine pouvait sauter sur
  quelqu'un qui n'avait pas quitte sa chaise. Il passe a **5 m**.
- **ON TRAVAILLE SUR LA MEDIANE DES TROIS DERNIERES MESURES** (`medianePos`), jamais sur
  la derniere. La mediane ecarte le saut isole **sans attendre**, la ou une moyenne le
  dilue et ou un filtre plus long retarderait toute detection de plusieurs secondes. Un
  seul endroit decide de la position de travail (`posDe`), sinon la moitie du code
  mesure sur la brute et l'autre sur la lissee.
- **LE BRUIT EST MESURE ET AFFICHE** : « bouge de 4,2 m sur place », en rouge au-dela de
  quatre metres. C'est l'ecart reel entre les dernieres mesures, et non la marge que le
  telephone s'attribue — les deux different souvent, et c'est le premier qui dit si une
  distance veut dire quelque chose.
- L'affichage reste la mesure **brute** : c'est elle qu'on veut pouvoir juger.


## Le GPS disparait, trois armes le remplacent (30 decembre 2026)

**Deux telephones poses L'UN SUR L'AUTRE annoncaient onze metres d'ecart** (Antoine, en
comparant les coordonnees affichees : 100 unites de sixieme decimale en latitude, 50 en
longitude). Ce biais est **propre a chaque recepteur**, stable, et aucune moyenne ne
l'enleve — seule une mesure differentielle y echappe, et un rayon de mine de 1,5 m ne
pouvait donc jamais etre atteint.

Recherche faite, les applications natives ne s'appuient pas sur le GPS pour ca :
[AR Laser Tag](https://play.google.com/store/apps/details?id=com.zt.lightwars.fun) et ses
semblables tournent sur **ARKit/ARCore** — du suivi visuel-inertiel au centimetre, une
carte 3D partagee entre les telephones — et ne gardent le GPS que comme **secours en
exterieur**, « precis a 3-10 m, pour de grands espaces ouverts, avec un cone de tir
elargi pour compenser ». Un navigateur n'a acces a rien de tout cela.

**Tout ce qui dependait d'une coordonnee est donc parti** : le filtre de position, le
bonus d'angle, les mines, le suivi, le journal, les lignes GPS du debogueur. Ne reste que
ce que ce jeu sait vraiment faire — **voir**.

A la place, **trois armes qui se distinguent par le RYTHME** autant que par les degats,
sur **trente points de vie** :

| | cadence | degats | il faut |
|---|---|---|---|
| **pistolet** | 1 s | 10 | 3 coups |
| **mitraillette** | 0,5 s | 4 | 8 coups |
| **sniper** | 6 s | 30 | **1 coup** |

- **la barre de vie devient continue** : avec trois vies, trois traits disaient tout ;
  avec trente points et des armes qui en enlevent 4, 10 ou 30, c'est la **descente** qu'il
  faut voir, coup par coup. Les etiquettes des adversaires suivent la meme regle.
- **l'arme se choisit AUSSI au salon**, par un bouton qui porte celle qu'on porte et
  ouvre les trois. A terre, il est trop tard pour decouvrir qu'on n'aime pas le sniper —
  et le salon est le seul moment calme du jeu.


## Le double-tap ne zoome plus (30 decembre 2026)

On tape vite sur le bouton de tir — deux fois par seconde a la mitraillette — et chaque
rafale faisait grossir la page.

**`user-scalable=no` ne sert a rien** : Safari iOS l'ignore depuis iOS 10, par souci
d'accessibilite. Ce qui fonctionne, c'est **`touch-action: manipulation`**, pose sur
**tout** (`*`) et pas seulement sur les boutons : il retire le double-tap qui zoome, garde
le defilement et le pincement, et supprime au passage le delai de 300 ms que les
navigateurs s'imposaient pour attendre ce double-tap.

En dernier recours, le **second tap rapproche** (moins de 350 ms) est annule. Jamais le
premier, et jamais le tir : les boutons du jeu repondent a `pointerdown`, qui est deja
passe quand `touchend` arrive. Le pincement a deux doigts, lui, reste disponible — zoomer
pour lire est legitime, zoomer parce qu'on a tire deux fois ne l'est pas.

## Le doigt reste posé, ça tire (30 decembre 2026)

Un appui = un coup rendait la **mitraillette** injouable : deux coups par seconde a la
main, pendant six minutes de partie. Le bouton FEU relance donc tant que le doigt est la.

- **au rythme de l'arme**, jamais plus vite : tirer au-dela de la cadence ne ferait que
  collectionner des refus du salon, qui arbitre — et qui a raison de le faire. Trente
  millisecondes de marge en plus, sinon un coup sur deux tombe pile sur la limite et se
  fait refuser.
- **le delai est relu a CHAQUE coup** : on renait parfois avec une autre arme, et la
  rafale ne doit pas garder l'ancien rythme.
- **le relachement s'ecoute sur la FENETRE**, pas sur le bouton : un doigt qui glisse
  hors du bouton ne declenche pas `pointerup` dessus, et la rafale ne s'arreterait
  jamais. `blur` l'arrete aussi — basculer d'application ne doit pas laisser l'arme
  bloquee en position ouverte.
- **la barre d'espace** se maintient de la meme facon (`keydown` sans `repeat`, `keyup`
  pour arreter).
