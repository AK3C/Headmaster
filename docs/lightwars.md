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
