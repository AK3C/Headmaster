# Emerald Pasta — apprendre l'italien en jouant

Une cartouche de l'arcade : **Pokemon Versione Smeraldo** (GBA, italien) a droite, un
ecran **APPRENTISSAGE** a gauche. Chaque phrase du jeu est lue a voix haute en italien
des qu'elle s'affiche ; un bouton montre le francais ; un mot qu'on ne connait pas se
tape pour entrer dans la bibliothèque, et se revise ensuite en flashcards.

Le projet, les decisions prises et ce qui reste ouvert. Ce fichier est la specification
arretee avec Antoine, plus ce qui a deja ete verifie sur la machine.

**Ou en est le chantier (26 novembre 2026)** : le corpus est sorti, les **9 567 phrases
sont traduites**, les mots avancent en tache de fond, et la **cartouche nue tourne** —
carte dans le rayon, coeur mGBA, ROM servie, sauvegarde qui monte et descend du serveur
(etape 3, `public/jeu/pasta/`). Reste le lien avec le jeu (etape 4) et tout ce qui suit.

## Ce qui est deja verifie (ne pas refaire ces essais)

- **La cartouche** : `POKEMON EMER` / code **BPEI** (Italy), 16 Mo, md5
  `c3e85be7372bbd5e43f6334a565968c1`. Elle vit dans
  `~/.claude/phone_director/emerald-pasta/rom/`.
- **LE TEXTE EST SORTI, IL EST DANS `emerald-pasta/textes/`** (24 novembre 2026).
  `bin/pasta-extrait.js` en tire **9 583 phrases** (837 ko), **3 072 chaines courtes** et
  **11 522 mots distincts**, accents compris — par exemple « *La tua potenza… sei proprio
  un osso duro!* ». Le format est decrit dans `textes/LISEZMOI.md`. Pas d'OCR pour
  obtenir le texte : on a tout le script du jeu, hors ligne, en moins d'une seconde.

  Trois choses apprises en l'ecrivant, qui valent pour toute ROM Gen 3 :

  - **ce sont les POINTEURS qui donnent l'index, pas un balayage.** La premiere version
    decodait les 16 Mo octet par octet : elle marchait et mettait **plus de deux
    minutes** (a chaque octet du code ARM elle decode une chaine qui n'en est pas une).
    Les pointeurs `0x08xxxxxx` de la ROM — lus a **tous** les offsets, les scripts ne les
    alignant pas — ramenent le travail a **0,9 s**, cadrent les phrases exactement comme
    le jeu, et donnent le MEME nombre que la memoire rendra en jouant ;
  - **un pointeur sur six tombe au milieu d'une phrase** et en sort un bout
    (« *ivali… Ma nessuno mi da retta…* »). Deux marques les trahissent, aucune ne se
    voit en lisant : l'octet qui **precede** le debut (une lettre = le texte continuait
    avant) et le fait d'etre le **suffixe strict** d'une autre chaine. Sans ce tri, un
    mot sur cinq de la bibliotheque serait un bout de mot ;
  - **la ROM italienne traine 16 phrases en anglais**, restes de la version americaine.
    Elles sont marquees `lang:"en"` et exclues des mots — les lire a voix haute en
    italien n'aurait aucun sens.
- **Le coeur mGBA est vendorise** : `public/vendor/ejs/cores/mgba-wasm.data` (1,05 Mo,
  pris sur `cdn.emulatorjs.org/stable`, meme provenance que melonDS). EmulatorJS 4.2.3
  mappe `gba:["mgba"]`, donc **`EJS_core = 'gba'`** suffit — ne pas ecrire `'mgba'`,
  c'est le nom du fichier, pas celui du systeme.
- **La memoire du coeur est atteignable** : `gameManager.Module.HEAPU8` existe (c'est par
  la qu'EmulatorJS lit ses propres sauvegardes d'etat). Il n'y a **pas** de
  `read_memory` libretro expose : on lira le heap directement, voir plus bas.
- **tesseract parle italien** (`ita` installe le 24 novembre 2026) — pour le plan de
  repli seulement.

## L'ecran

Une seule cartouche, **deux moities** : APPRENTISSAGE a gauche, le jeu a droite.

La fenetre de l'arcade fait un neuvieme de l'ecran par defaut (voir
[`arcade.md`](arcade.md)) : coupee en deux, ca laisse ~220 px au jeu, soit un ecran GBA
minuscule. **On n'agrandit pas la fenetre a sa place** — Antoine la prend par sa poignee
quand il veut. Mais sous une largeur ou la moitie gauche ne sert a rien, la cartouche
**n'affiche que le jeu**, avec un bouton **« Apprentissage plein ecran »** qui *cache le
jeu* et donne tout l'espace a l'apprentissage. Donc trois etats, et un seul bouton pour
passer du troisieme au premier :

| largeur | ce qu'on voit |
|---|---|
| assez large | jeu a droite, apprentissage a gauche |
| etroite | le jeu seul + le bouton « Apprentissage plein ecran » |
| bouton enfonce | l'apprentissage seul, le jeu continue de tourner derriere |

Le jeu **ne se met pas en pause** quand l'apprentissage passe devant : c'est l'inverse
du pli de la fenetre, ou la pause est justement le but.

## Le texte du jeu

### Ce qu'on prepare a l'avance

Le corpus sort de la ROM une fois pour toutes, et **Claude le traduit en entier avant la
premiere partie** — pas phrase par phrase pendant qu'on joue : une traduction qui arrive
en 2 s casse le rythme, et l'abonnement se vide a jouer.

Ce qu'on garde dans `emerald-pasta/textes/` (les phrases y sont **deja**, la traduction
viendra a cote) :

- **les 9 583 phrases**, chacune avec son adresse dans la ROM, le texte italien et sa
  traduction francaise ;
- **les mots**, chacun avec sa forme de base, sa traduction, sa nature, et pour les
  verbes **la conjugaison a tous les temps simples et aux six personnes** (presente,
  imperfetto, passato remoto, futuro semplice, condizionale presente, congiuntivo
  presente et imperfetto) — c'est ce qu'Antoine veut voir en tapant sur *continuero*.

### Comment la traduction tourne (et survit)

`bin/pasta-traduit.js`. Elle dure une heure et demie, elle tourne sur la **fenetre
d'usage de l'abonnement** (`~/.pd-env`, jamais une cle API), et elle peut etre coupee a
n'importe quelle seconde — fenetre epuisee, session fermee, machine relancee. Tout le
fichier est construit autour de ca :

```bash
node bin/pasta-traduit.js          # les phrases
node bin/pasta-traduit.js courtes  # les menus, objets et lieux (2 285 lisibles sur 3 072)
node bin/pasta-traduit.js mots     # les mots : sens, nature, forme de base, conjugaison
node bin/pasta-traduit.js etat     # ou on en est, sans rien lancer
```

**`etat` est un MODE, pas une option** : `node bin/pasta-traduit.js courtes etat` ne dit
pas ou en est la passe des courtes — il la **lance** (le deuxieme argument est ignore).
Vu le 26 novembre 2026 : la commande a demarre 39 lots pour de vrai depuis un shell
d'agent, c'est-a-dire a l'endroit le plus fragile qui soit (voir plus bas, le process meurt
avec le shell).

- **chaque lot est ecrit des qu'il arrive**, en ajout dans `traductions.jsonl`. Ce
  fichier n'est pas un journal qu'on relit a la fin : c'est **la memoire du travail**. Au
  lancement, ce qui y est deja n'est jamais redemande — relancer la commande reprend ou
  elle s'etait arretee ;
- **LA FENETRE PLEINE N'EST PAS UNE ERREUR, C'EST UNE HEURE.** Le 24 novembre 2026, la
  limite est tombee a 402 phrases (4 %) avec cette phrase-la : « *You've hit your session
  limit · resets 9:40pm (UTC)* ». Le detecteur ne connaissait que « usage limit » : les
  **306 lots suivants ont echoue d'affilee en deux minutes**, trois essais chacun, et le
  service s'est termine en annoncant 9 165 echecs — alors qu'il n'y avait rien a corriger,
  juste a attendre. Depuis, `attenteQuota` **lit l'heure du reset dans le message** et
  dort jusque-la (plafond 6 h) ; a defaut d'heure, quinze minutes. Rien n'est marque en
  echec pour cette raison ;
- **…MAIS CETTE HEURE PEUT ETRE PERIMEE, ET LA SIESTE EST AVEUGLE** (26 novembre 2026).
  La passe des mots s'est arretee a 2 385/11 522 sur « *resets 1:30am (UTC)* » et dormait
  **quatre heures** d'un seul bloc. A 21h40 un simple `systemctl stop` + relance a repris
  les lots **du premier coup** : la fenetre s'etait liberee entre-temps (limite de session
  glissante), et `attenteQuota` n'avait aucun moyen de le voir — il dort jusqu'a l'heure
  qu'on lui a dite, sans jamais ressonder. Rien n'est perdu (la reprise est integrale,
  2 385 mots n'ont pas ete redemandes), mais **des heures de fenetre partent en fumee**.
  En attendant que l'attente soit decoupee en re-sondages, le reflexe quand on voit
  `reprise` loin devant : relancer le service pour verifier, ca ne coute qu'un lot ;
- **il mange la MEME fenetre d'usage que les agents d'Antoine.** C'est le vrai cout de
  cette passe, et il ne se voit pas dans un journal : pendant qu'elle tourne, il reste
  moins de quota pour piloter. D'ou `PASTA_FRONTS=2` et `PASTA_PAUSE=3` (trois secondes
  entre deux lots) plutot que cinq lots de front — et `systemctl stop pasta-traduit` rend
  la fenetre immediatement, la reprise ne coutant que le lot en vol ;
- une phrase **absente de la reponse** repart dans la file (trois essais), puis finit
  nommement dans `traduction-echecs.jsonl` : on sait toujours ce qui manque ;
- **UN LOT QUI ECHOUE EN `Reached max turns (1)` EST UN LOT TROP GROS** (26 novembre
  2026). Les phrases sont tombees a 9 492/9 567 : 3 lots sur 306, 75 phrases, tous avec
  ce message. Ce ne sont ni le quota ni le modele — c'est la **reponse** qui ne tient pas
  dans un seul tour quand le lot tombe sur des dialogues longs. Les 75 memes phrases sont
  passees du premier coup en **`PASTA_LOT=10`**, en deux minutes et sans un echec. Donc :
  on ne corrige pas un residu de fin de passe en relancant a l'identique, on **reduit le
  lot** ;
- **UN RESIDU, MEME DE 0,8 %, BLOQUE L'ENCHAINEMENT.** `PASTA_PUIS=mots` est conditionne
  a `etat.fini`, et `fini` ne vaut `true` que si `restants` vaut zero. Ces 75 phrases ont
  donc coute **la passe des mots entiere** : le service s'est termine en annoncant
  « fini : 9492/9567 » dans son journal — un mot qui ne veut pas dire le champ du meme nom
  —, personne n'a lance les mots, et la nuit est passee. Verifier `restants` dans
  `traduction-etat.json`, pas la derniere ligne du log ;
- **il tourne comme un SERVICE, pas comme un process de fond.** `setsid nohup … &` ne
  suffit pas ici : le process avait beau avoir sa propre session (`pgid` = `sid` = son
  pid, verifie), il est mort **deux fois** avec le shell de l'agent qui l'avait lance —
  ce qui ne se voit qu'apres coup, le journal s'arretant net sur sa premiere ligne. On
  passe donc par systemd, qui est fait pour ca :

  ```bash
  sudo systemd-run --unit=pasta-traduit --uid=1000 --gid=1000 \
    --working-directory=/home/ubuntu/pd-cloud --setenv=HOME=/home/ubuntu \
    --setenv=PATH=/home/ubuntu/.local/bin:/usr/local/bin:/usr/bin:/bin \
    --setenv=PASTA_FRONTS=5 --setenv=PASTA_PUIS=mots \
    --property=Restart=on-failure --property=RestartSec=30 \
    --property=StandardOutput=append:<…>/textes/traduction.log \
    --property=StandardError=append:<…>/textes/traduction.log \
    /usr/bin/node bin/pasta-traduit.js
  ```

  `PATH` n'est pas une precaution : sans lui le service ne trouve pas `claude`. Suivre
  avec `systemctl status pasta-traduit`, arreter avec `systemctl stop pasta-traduit` — et
  comme la reprise est integrale, l'arreter ne coute que le lot en vol ;
- **`PASTA_PUIS=mots` enchaine la passe suivante** quand les phrases sont finies. Elles
  finissent au milieu de la nuit : attendre un humain pour lancer les mots, c'est perdre
  la matinee.

Trois reglages par l'environnement : `PASTA_FRONTS` (lots en parallele, 3 par defaut),
`PASTA_LOT` (phrases par appel, 30) et **`PASTA_LOTS_MAX`**, qui borne la depense quand
la fenetre d'usage est deja entamee.

Le modele est **Sonnet** (`PASTA_MODELE`) : pour traduire des dialogues de jeu, Opus ne
rend pas une phrase meilleure et pese bien plus lourd sur la fenetre d'usage — ce qui, ici,
se paie en heures d'attente pour Antoine. **Haiku a ete essaye** pour alleger encore : la
traduction tient la route, mais il **n'echappe pas les guillemets** dans son JSON
(« *“Le MAGICIEN du QUIZ…”* » casse la ligne) et enrobe sa reponse d'un bloc de code. Une
ligne illisible = une phrase a refaire : ce qu'on gagne en poids, on le reperd en lots
rejoues.

**TOUT EST TRADUIT, Y COMPRIS LES CHAINES COURTES** (Antoine, 26 novembre 2026 — la
regle d'origine disait l'inverse, voir plus bas). `bin/pasta-traduit.js courtes` les passe
dans `courtes-fr.jsonl`, et le serveur les charge **dans le meme index** que les
dialogues, marquees `court: true`.

Ce qui a fait changer la decision : **« NUOVO GIOCO »**. C'est le premier ecran du jeu, et
il est dans `courtes.jsonl` — donc l'ecran d'accueil restait illisible. La regle du depart
(« les noms d'objets, d'attaques et de lieux ne sont pas traduits, ce n'est pas de
l'italien a apprendre ») tenait pour le vocabulaire, pas pour ce qu'on a sous les yeux en
jouant. Le marquage `court` reste, parce que ces chaines **ne se comportent pas** comme
des phrases : elles ne sortent jamais au tirage au hasard (« MAISON de LINO » n'a ni verbe
ni contexte) et c'est a elles qu'on reconnait qu'une boite n'affiche pas une phrase a lire.

Trois choses sur cette passe : elle ne traduit que les **2 285 chaines lisibles** sur
3 072 (une sur quatre est du charabia de pointeur, « vô » — la faire traduire coute du
quota pour rien), les lots sont de **60** (elles sont courtes), et la consigne insiste sur
deux points qui n'existent pas pour une phrase : **garder la casse** (« NUOVO GIOCO » →
« NOUVELLE PARTIE », pas « Nouvelle partie ») et **rester aussi court que l'original**,
une entree de menu qui double de largeur sortant de sa boite.

### Les variables du jeu

Les dialogues portent des trous que le jeu remplit (`{NOM_JOUEUR}`, `{POKEMON}`, le
symbole `[PK]`). **On les affiche en clair**, tels quels, dans les deux langues. On ne va
pas chercher sur l'image ce que le jeu y a mis : ca demanderait l'OCR qu'on evite, pour
un mot qu'Antoine connait deja (c'est son nom).

### La cartouche nue (etape 3, faite le 26 novembre 2026)

`public/jeu/pasta/index.html` (la page), `public/jeu/pasta/ecran.js` (ce qui se decide
sans DOM), quatre routes dans `server.js`, une carte dans `public/arcade.html`, et
**17 controles** dans `test/pasta.js`. Ce qui ne se devine pas :

- **LES REGLES D'ECRAN VIVENT A PART DE LA PAGE** (`ecran.js`), pour une raison qui n'a
  rien a voir avec le style : un `>=` ecrit `>` ne se verrait que sur l'iPad, a la main,
  en tirant la poignee de la fenetre de l'arcade. Sorties de la page, elles se chargent
  comme un module et le banc les interroge sans navigateur — comme
  `public/jeu/echecs/regles.js`. La borne est **inclusive** (760 px) : un iPad en
  portrait fait 768 et doit garder ses deux moities, de justesse et volontairement ;
- **L'APPRENTISSAGE PLEIN ECRAN SORT LE JEU DE L'ECRAN, il ne le cache pas.**
  `display:none` sur un canvas suspend son rendu, donc **met le jeu en pause** — soit
  exactement l'inverse de la specification (c'est le pli de la fenetre qui met en pause,
  pas cet ecran-la). Le jeu part donc en `position:absolute;left:-99999px` et continue de
  tourner derriere ;
- **LA ROM EST DEMANDEE AVEC SON EXTENSION DANS L'ADRESSE** (`/api/pasta/rom.gba`) :
  EmulatorJS tire le nom du fichier de l'URL (`getBaseFileName`), et une adresse nue lui
  donne un nom sans extension qui finit par servir de cle de sauvegarde. Elle est servie
  en **cache long et immutable**, a l'inverse des dumps du rayon : ce fichier ne changera
  jamais, et 16 Mo retelecharges a chaque ouverture sur de la 4G, c'est une minute par
  partie. Pas de `blob:` comme dans `arcade.html` — ici c'est au navigateur de garder la
  cartouche, pas a nous de la recopier ;
- **LA SAUVEGARDE VIT SUR LE SERVEUR** (`/api/pasta/save`), parce qu'une cartouche jouee
  tantot sur l'iPad tantot sur le telephone, dont la partie reste dans le navigateur,
  c'est deux parties qui divergent. Deux details de l'API d'EmulatorJS :
  `gameManager.getSaveFile()` appelle `saveSaveFiles()` **avant** de lire (sans quoi on
  enverrait la sauvegarde d'il y a deux minutes), et la reprise s'ecrit dans le systeme de
  fichiers du coeur — `FS.writeFile(gameManager.getSaveFilePath(), octets)` puis
  `loadSaveFiles()`. Elle monte toutes les minutes, et a chaque `pagehide` : refermer la
  cartouche sauve donc la partie ;
- **LE CADRE EST VIDE A LA FERMETURE**, et ici ce n'est pas qu'une boucle de rendu qu'on
  arrete comme pour Virages : le coeur mGBA continuerait d'**emuler** dans un cadre
  invisible, 60 images par seconde sur un iPad ;
- **LE CORPUS PASSE PAR UNE LISTE BLANCHE** (`PASTA_TEXTES`) et non par un chemin
  nettoye : le meme dossier contient les etats du chantier
  (`traduction-etat.json`, les journaux), qui n'ont rien a faire dans un navigateur ;
- **UN BOUTON NE DOIT JAMAIS S'EFFACER SUR DU VIDE** (26 novembre 2026, rapporte par
  Antoine : « appuyer sur francais fait juste crash »). Rien ne plantait : FRANÇAIS posait
  sa classe, le francais apparaissait — vide, l'etape 4 n'etant pas branchee —, et la
  regle `body.vu #bFr{display:none}` effacait le bouton. Il ne restait plus rien dans la
  moitie gauche et aucun moyen de revenir : ca se lit comme un plantage, et c'en est un du
  point de vue de celui qui tape. Deux corrections, dans cet ordre : le bouton **palit**
  au lieu de disparaitre, et la cartouche **affiche une vraie phrase des le chargement**
  — tiree du corpus par `GET /api/pasta/phrase`, avec « phrase suivante » et 🔊 a cote.
  L'ecran d'apprentissage marche donc AVANT le lien avec le jeu, ce qui etait le vrai
  manque ;
- **`GET /api/pasta/phrase` — par id, par adresse GBA, ou au hasard.** C'est la route que
  l'etape 4 appellera avec l'adresse lue dans le heap : elle est ecrite maintenant, et
  l'index (9 567 phrases + leurs traductions, deux `Map`) est construit **une fois** et
  garde en memoire — relire 2,8 Mo de JSON pour rendre une ligne, a chaque image, n'aurait
  pas tenu. L'adresse est acceptee dans les deux casses ;
- **LE TIRAGE AU HASARD DEMANDE UN CRIBLE, ET IL N'EST PAS OU L'ON CROIT**
  (`pastaLisible`). Un pointeur sur six de la ROM vise des donnees qui ne sont pas du
  texte : la phrase decodee ressemble a « ♂ÉêÒêÑêûêÉ:u », elle a une adresse et peut
  s'afficher en jouant, mais elle n'a rien a apprendre. Compter les mots ne suffit pas —
  ce charabia forme des « mots » convaincants. Ce qui tranche, c'est que **quatre lettres
  sur cinq doivent etre de l'ASCII** : l'italien du jeu n'accentue qu'en minuscules, le
  decodage de tuiles rend des suites de capitales accentuees. Avec deux mots minimum et
  dix caracteres, **9 005 phrases sur 9 567** sont tirables ; exiger trois mots en
  perdait 741, toutes vraies (« Lasciami andare! ») ;
- **LA VOIX NE PARLE PAS AVANT LE PREMIER GESTE** (`VOIX_OK`), et les variables du jeu ne
  se LISENT pas : `{JOUEUR}` s'affiche en clair — c'est la specification — mais « accolade
  joueur » au milieu d'une phrase italienne n'apprend rien, donc elles sont retirees du
  texte dit. iOS demande en plus de relire `getVoices()` a `voiceschanged` : la liste est
  vide au chargement ;
- **LA TOUCHE `@` FAIT SORTIR DU JEU** (27 novembre 2026). Quand une cartouche tourne,
  c'est **son cadre** qui a le clavier : l'app mere ne voit plus rien passer, donc ni
  `tab` ni `echap` ne peuvent la ramener. La sortie doit partir de la cartouche et
  remonter par `postMessage` (`{pd:'quitterJeu'}`) : l'arcade referme ce qui est ouvert et
  fait suivre, l'app range la console et reprend le clavier — `tab` y rouvre alors la
  roulette des apps. La partie est deposee avant de partir.
- **LA MANETTE JOUE, BRANCHEE DIRECTEMENT SUR L'ENTREE DU COEUR** (27 novembre 2026). La
  mesure d'abord, avec une **fausse manette** posee dans la page (`navigator.getGamepads`
  remplace, boutons pousses a la main) : EmulatorJS la voit (`gamepads: 1`), ses
  correspondances existent (`BUTTON_1`, `START`…), ses evenements partent (trois
  `buttondown` recus) — **et le jeu ne bouge pas**. La derniere marche, entre son
  gestionnaire et le coeur, ne passe pas.

  On ne debugge pas cette couche, on la contourne : `simulateInput(joueur, bouton, 1|0)`
  est l'API du coeur, c'est deja ce que `test/pasta-jeu.js` utilise pour jouer l'intro, et
  elle marche. La cartouche lit donc la manette elle-meme et la lui donne, bouton par
  bouton (`PAD_VERS_GBA` — les numeros sont ceux de **libretro**, pas ceux du navigateur).

  Trois details qui comptent : **soixante fois par seconde** (lue moins souvent, elle rate
  les pressions breves, et un jeu qui en rate une sur trois est injouable) ; **seulement
  les changements** (repeter « appuye » soixante fois noierait le coeur) ; et **le stick
  gauche vaut la croix**, parce que c'est lui qu'on prend en premier et qu'un jeu qui n'y
  repond pas passe pour casse. Verifie par la fausse manette : Start puis A font passer de
  l'ecran d'attente au discours du professeur.

- **L'ECRAN DE CHOIX SE PILOTE AU CLAVIER ET A LA MANETTE** : fleches, entree, ou un
  chiffre pour aller droit au but ; croix et `A` a la manette. Le pont manette de l'app
  mere ne voit pas cet ecran — il vit deux cadres plus haut et se tait des qu'une console
  a le clavier —, alors que c'est justement ici qu'on choisit sa partie, manette en main,
  avant que le jeu demarre. La cartouche la lit donc elle-meme, et la **relache des que le
  choix est fait** : apres, elle appartient au jeu. Il vise d'emblee la premiere partie commencee — reprendre est le geste le
  plus frequent, autant epargner une fleche.
- **ON CHOISIT SA PARTIE AVANT DE JOUER** (27 novembre 2026). La cartouche s'ouvre sur
  les **trois emplacements d'etat**, avec ce qu'il y a dedans : le temps de jeu, le
  dresseur et l'equipe. Un emplacement vide porte « commencer une nouvelle partie » — même
  carte, pas de bouton separe a chercher ailleurs.

  **Ce qu'on lit, et ou.** Pas dans la sauvegarde du jeu : celle d'Antoine est
  **entierement vierge** (que des `0xFF`), parce qu'il n'a jamais sauvegarde DANS le jeu —
  c'est aussi pourquoi son menu n'offre pas « CONTINUA ». Tout est donc lu dans l'etat
  lui-meme (`lib/pasta-sav.js`), qui contient la memoire emulee.

  **Ce qui rend la lecture sure** : un Pokemon de la Gen 3 porte sa propre **somme de
  controle**. On balaie l'etat, on dechiffre chaque candidat (les quatre sous-structures
  sont permutees selon sa personnalite et masquees par un XOR), et on ne retient que ceux
  dont la somme tombe juste — un octet de travers suffit a rejeter. Rien n'est devine :
  ni offset recopie d'une documentation americaine, ni signature inventee. La table des
  **noms d'especes** est trouvee dans la ROM **par son contenu** (« BULBASAUR », puis
  « IVYSAUR » onze octets plus loin) : la cartouche italienne ne la met pas ou la
  documentation le dit.

  **Le temps de jeu demande une equipe**, et c'est une limite assumee : il vit dans le
  second bloc de sauvegarde, qu'on ne trouve que par le **numero de dresseur** — lequel
  est porte par les Pokemon. Sans equipe, la carte affiche la date de l'etat.

  Et le choix sert deux fois : **le tap qui le valide est le geste qui debloque l'audio**
  du coeur. La cartouche demarre donc seule, sans que personne ait touche un bouton.

- **ELLE DEMARRE SEULE, SANS « TOUCHER POUR JOUER »** (demande d'Antoine, 27 novembre
  2026). Ce bouton n'etait pas decoratif : un navigateur refuse de faire du son tant que
  personne n'a touche la page, et le coeur **attend son tampon audio** — il rend quatre
  images et se bloque. Le bouton fournissait ce geste.
  `EJS_startOnLoaded = true` demarre le coeur tout de suite ; le son, lui, se reveille au
  **premier contact quel qu'il soit** (`reveilleAudio`), et dans l'arcade ce contact a
  deja eu lieu — c'est le tap sur la carte qui a ouvert la cartouche. Le contexte audio
  n'est pas dans EmulatorJS mais dans le coeur (SDL2, cote wasm) : on va le chercher dans
  `Module.SDL2.audioContext`. Et si le jeu reste fige, `veilleDepart` affiche « touche
  l'ecran pour lancer le jeu » en une ligne — un ecran noir qui ne bouge pas ressemble a
  une panne, une instruction non ;
- **LES REGLAGES DE LA CONSOLE SONT REFAITS A LA MAIN** (⚙ dans la moitie du jeu, 26
  novembre 2026) : vitesse ×1/×2/×4 et trois emplacements d'etat. Le mobilier
  d'EmulatorJS est entierement coupe (`EJS_Buttons`) — sa barre mange l'ecran et ouvre
  des menus qui n'ont rien a voir avec l'italien —, donc les trois gestes qui servent
  sont reecrits. Deux choses a savoir : **la vitesse demande DEUX appels**
  (`setFastForwardRatio(v)` fixe le rapport, mais rien n'accelere tant que
  `toggleFastForward(1)` n'a pas ete appele — poser le rapport seul ne fait rien, et on
  cherche ailleurs), et `getState()` **leve une exception** quand le coeur n'est pas
  pret, d'ou le `try` : sans lui un tap trop tot ne dit rien et le bouton passe pour
  mort. Les etats vont **au serveur** (`/api/pasta/save?quoi=1|2|3`), pas dans Safari :
  c'est une cartouche qu'on reprend sur un autre appareil. Un emplacement vide le dit
  avant qu'on tape dessus (`prend` desactive) ;
- **L'INVARIANT** : la ROM italienne ne doit JAMAIS apparaitre dans `/api/roms`. Si elle y
  entre un jour, on la lancera depuis la liste des dumps — sans son ecran
  d'apprentissage, c'est-a-dire pour rien. C'est le dernier controle de `test/pasta.js`,
  et c'est celui qui compte le plus.

### Savoir quelle phrase est a l'ecran

C'est le seul point dur du projet, et **on commence par la memoire** (decision du
24 novembre 2026).

Le plan : le heap wasm du coeur contient la RAM du GBA. En Gen 3, une phrase affichee
passe par un *text printer* dont le champ `currentChar` pointe sur le caractere en cours
— un pointeur ROM (`0x08xxxxxx`) qui avance pendant que les lettres tombent. On n'a pas
les symboles de la version italienne, donc **on trouve l'adresse par balayage, une fois
par session** : chercher dans le heap les u32 qui ressemblent a un pointeur ROM dont la
cible decode en une phrase connue du corpus — et ce corpus est deja la, indexe **par
adresse GBA**, ce qui rend la verification immediate. L'offset trouve, on le relit a chaque image
— c'est quelques microsecondes — et **un changement de pointeur = une phrase nouvelle**.
C'est exact, instantane, sans reseau, et ca donne la phrase *entiere* avant meme qu'elle
soit finie de s'ecrire a l'ecran.

**ECRIT LE 26 NOVEMBRE 2026, ET VOICI CE QUI MANQUAIT AU PLAN.** Le balayage
(`PastaEcran.balaye`) cherche dans le heap les entiers de 32 bits qui soient des adresses
de phrases connues — `/api/pasta/adresses.bin` les sert **triees, en binaire** (12 639
adresses, 50 ko ; en JSON c'etait 120 ko et un `JSON.parse` a chaque ouverture), et la
page les interroge par dichotomie, des centaines de milliers de fois par balayage.

Le piege qui decide de **tout l'algorithme** : **le heap contient aussi la ROM entiere**,
donc toutes les tables de pointeurs du jeu. Un balayage naif rend des centaines de
milliers de candidats, tous parfaitement valides, et aucun moyen de choisir. Ce qui separe
le bon, c'est qu'il **AVANCE DANS SA PHRASE**.

**LE PREMIER ESSAI NE CONVERGEAIT JAMAIS, ET LA CAUSE N'ETAIT PAS LA OU ON LA CHERCHAIT**
(le discours du professeur Birch, 26 novembre 2026 — « ça me dit de retester sur un autre
dialogue »). Le raisonnement « on garde ce qui a bouge d'une boite a l'autre » etait bon ;
ce qui etait faux, c'est qu'on ne reconnaissait que les **DEBUTS** de phrase. Or le champ
du text printer pointe sur **le caractere en cours** : pendant que les lettres tombent, il
vaut « debut + 37 ». A chaque relecture, le seul candidat qu'on cherchait etait donc
**elimine** — et l'ecran demandait une autre boite de dialogue, indefiniment.

Depuis, `/api/pasta/adresses.bin` sert des **paires (adresse, longueur)** — 101 ko,
12 639 phrases — et `dansPhrase()` dit si un entier tombe **dans** une phrase. Deux
consequences :

- **une seule pression suffit** : au lieu de demander une deuxieme boite, on relit le heap
  **150 ms plus tard**, pendant que le texte s'ecrit. Ce qui a avance de quelques octets
  **dans la meme phrase** est un text printer, et rien d'autre ne fait ca — une table de
  la ROM ne bouge pas, un compteur saute n'importe ou. Trois tours de 150 ms au plus
  (`avancesT`), et il n'en reste qu'un ;
- **si rien n'avance, la boite a fini de s'ecrire**, et la seule chose utile a dire est
  « appuie PENDANT que le texte s'ecrit » — pas « ouvre une autre boite » ;
- le serveur **remonte au debut** quand on lui donne une adresse au milieu d'une phrase
  (`pastaContient`) : c'est la demande normale, la refuser revenait a refuser presque
  toujours. Il rend `dans` (combien de caracteres sont deja tombes).

**LE CHARABIA DE L'INDEX PIEGEAIT LE BALAYAGE** (26 novembre 2026, deuxieme essai :
« adresse 0x890b79c — hors du corpus »). Le verrou avait fonctionne, le candidat passait
toutes les regles de mouvement — et pointait dans un **trou de 216 ko sans le moindre
texte**. La cause : l'index d'adresses contenait encore les entrees illisibles du corpus
(« Dç », « vô », deux caracteres), soit des **centaines de petites fenetres de six octets
eparpillees dans les zones de donnees de la ROM**. N'importe quel pointeur de graphismes
ou de musique qui avance de deux octets a l'interieur ressemble alors exactement a un text
printer. Trois corrections, et les trois comptent :

- **l'index d'adresses ne prend que ce qui peut s'AFFICHER** (`pastaAffichable` : trois
  lettres et quatre sur cinq en ASCII — plus large que `pastaLisible`, car « NUOVO GIOCO »
  doit passer). Les ids, eux, gardent tout : le charabia reste consultable, il n'est plus
  cherchable par adresse ;
- **la longueur est lue DANS LA ROM**, jusqu'au terminateur `0xFF` (`pastaLongueurs`), et
  non deduite du texte decode : les variables et les sauts de ligne sont des codes de
  controle, donc une phrase est **plus longue en octets qu'en caracteres**. Avec une
  etendue trop courte, un pointeur arrive au bout d'une longue phrase retombe « hors du
  corpus » ;
- **on ne verrouille pas le premier candidat, mais le premier qui RESOUT** : la page
  demande au serveur ce qu'il y a a l'adresse, pour huit candidats au plus. Et **deux
  lectures a vide de suite lachent l'offset** — rester accroche a une mauvaise piste, c'est
  repondre « hors du corpus » a chaque pression sans jamais rien reessayer, ce qui se lit
  comme une panne definitive.

**ET LE SYMPTOME SUIVANT N'ETAIT PAS DANS LE JEU DU TOUT** (26 novembre 2026 : « 1
candidat possible », puis « 260 391 candidat(s), aucun ne vise du texte connu »). Le
serveur en vie avait **deux versions de retard** : il servait encore des adresses SEULES,
que la page neuve lisait comme des **paires**. Une adresse prise pour une longueur fait
une fenetre de 137 millions d'octets — tout « tombe dans une phrase », d'ou les 260 391
candidats, et rien ne resout puisque ce serveur-la ne savait pas remonter au debut d'une
phrase. Rien dans les symptomes ne disait « versions decalees ».

C'est le piege general de cette machine (voir `CLAUDE.md`) : **le rechargement a chaud
attend qu'aucun agent ne travaille**, et l'agent qui modifie le code est justement en
train de travailler — tandis que la page, servie du disque, est a jour immediatement. Un
client neuf pilote par un serveur ancien. Deux protections depuis :

- la page **verifie le format** de `adresses.bin` (une longueur de phrase ne depasse pas
  4 ko) et dit « serveur pas a jour » au lieu de balayer du charabia ;
- apres une modification du serveur, terminer par un redemarrage **detache** :
  `nohup sh -c 'sleep 10; sudo systemctl restart pd' >/dev/null 2>&1 &`.

Et le **nombre de tours** d'affinage est passe a six de 130 ms, parce que c'est la DUREE
qui tranche : un pointeur de donnees qui passe par hasard dans une fenetre de texte en
sort au bout de quelques dixiemes de seconde, le text printer y reste jusqu'au bout de sa
boite. Si aucun tour n'a rien fait avancer, **on ne resout rien** — interroger huit
pointeurs de la ROM pris au hasard pour annoncer « aucun ne vise du texte connu », c'est se
faire passer pour une panne alors que c'est juste le mauvais moment pour appuyer.

**LE BALAYAGE ECRIT CE QU'IL FAIT, ET CA REMONTE ICI** (`POST /api/pasta/journal`,
27 novembre 2026). Il tourne dans le navigateur d'Antoine, et personne du cote serveur ne
voit ce qu'il trouve : les trois essais rates ont ete diagnostiques sur une phrase recopiee
a la main depuis l'ecran (« 1 candidat possible », « 260 391 candidat(s) ») — et chacune
cachait une cause differente qu'aucune ne nommait. La page note donc la taille du heap, le
nombre de candidats, le resultat de chaque tour avec trois adresses en clair, et ce que le
serveur a repondu pour chaque candidat essaye. On relit avec
`GET /api/pasta/journal?n=40`, ou directement dans `emerald-pasta/journal.jsonl` (borne a
400 ko, il repart du debut : c'est un carnet, pas une archive).

La regle qui va avec : **il ne doit jamais faire echouer ce qu'il mesure** — tout est dans
un `try` et on n'attend pas la reponse.

**ET LE VRAI FILTRE ETAIT AILLEURS : IL FAUT ECARTER LA COPIE DE LA ROM** (27 novembre
2026, et c'est le journal qui l'a prouve avant qu'on ecrive une ligne). Le diagnostic
rendait : emulateur en marche (**94 images en 400 ms**), `HEAPU8` inchange et bien le bon,
`pause: false` — et pourtant **1 ou 2 candidats sur 29 800** seulement changeaient de
valeur, avec des valeurs qui ressemblaient a du son. Les 29 798 autres sont donc dans les
**tables de pointeurs de la cartouche**, constantes par nature.

Deux conclusions, et la seconde renverse ce qu'on croyait :

- **la ROM est DENSE et CONTIGUE, la RAM non.** On compte les candidats par tranche de
  1 Mo (`tranchesDenses`), on jette les tranches qui en portent plus de 200, et il reste
  la poignee qui vit en RAM (`horsDenses`). C'est deterministe, ca ne demande rien a
  personne, et c'est ce qui manquait depuis le debut ;
- **le mouvement n'etait PAS le bon critere.** Quand une boite a FINI de s'ecrire — son
  etat pendant presque tout le temps ou on la lit —, le champ du text printer ne bouge
  plus : il reste pose sur la fin de la phrase, donc **dans** la phrase, donc parfaitement
  resolvable. Exiger qu'il bouge revenait a exiger de taper dans les deux secondes ou les
  lettres tombent. Le mouvement est devenu un **classement** entre candidats restants, pas
  une condition d'entree.

**ET LE DERNIER PIEGE : UN OFFSET RETENU UNE FOIS N'EST PAS UN OFFSET TROUVE**
(27 novembre 2026, deux symptomes pour une seule cause — « ça charge la mauvaise phrase »
et « la phrase traduite reste la meme pendant tous les dialogues »). Apres avoir ecarte la
ROM il restait **920** candidats ; la page prenait le PREMIER et ne le remettait jamais en
question. Il pointait « I miei splendidi POKéMON sono cresciuti! », et il y est reste.

Ce qui distingue le champ du text printer des 919 autres **ne se voit pas sur une image**,
ca se compte dans le **temps** : c'est le mot qui saute d'une phrase connue a une **autre**
quand la boite change. D'ou :

- `suivreInit` / `suivreMaj` / `classement` : les candidats sont relus **toutes les
  400 ms**, et on compte pour chacun ses sauts de phrase a phrase. Un mot qui part vers
  autre chose qu'une phrase connue est **remis a zero** — sinon le bruit finit par gagner
  le classement ;
- **la surveillance commence au demarrage de la console**, pas a la premiere pression :
  choisir demande d'avoir vu une boite changer, donc une page qui ne regarde qu'au moment
  du clic ne peut rien savoir ;
- **le choix se refait a chaque pression**. Tant qu'aucun candidat n'a change, la
  cartouche le DIT (« passe au dialogue suivant et retape ») au lieu de tirer au sort —
  c'est exactement ce tirage au sort qui affichait une phrase fausse.

**ET ON FOUILLAIT UN CIMETIERE** (27 novembre 2026, la sonde). Apres tout le reste, le
symptome etait devenu « 937 candidats suivis, **zero** changement en seize secondes de
jeu ». Une console qui tourne ecrit sans arret : si rien ne bouge, on ne regarde pas au bon
endroit. La sonde (`sonde()` dans la page) prend **un mot tous les 4 ko sur les 128 Mo**,
deux fois a 400 ms d'intervalle, et dit ou ca change. Verdict :

```
32 768 echantillons, 22 changes — tranches : 38 Mo:15, 5 Mo:3, 7 Mo:3, 6 Mo:1
```

**Tout tient dans une tranche, vers 38 Mo.** Le reste des 128 Mo est mort : la copie de la
ROM, les tables, et des dizaines de Mo jamais alloues. Or les 937 candidats vivaient tous
**vers 0,4 Mo**. D'ou l'ordre des operations, desormais :

1. **trouver ou ca bouge** (`echantillonne` + `tranchesVives`, deux lectures espacees de
   300 ms) — les tranches voisines sont prises aussi, la RAM emulee ne tombant pas sur des
   bornes rondes ;
2. **ne balayer que la** (`balayeVives`), en gardant **tout ce qui ressemble a un pointeur
   de cartouche** (`0x08…`) — et non plus seulement ce qui vise deja une phrase connue :
   au moment ou l'on regarde, le champ peut pointer une chaine que le corpus ignore (un
   nom tape par le joueur, un menu systeme). Ce qui le trahira, c'est qu'il visera une
   phrase connue **plus tard** ;
3. **suivre dans le temps** comme avant.

Deux choses utiles trouvees en passant : `Module` n'expose **que** `HEAPU8` (pas de
`wasmMemory`), et son tampon est un `ArrayBuffer` ordinaire — donc pas de worker a aller
chercher, la memoire qu'on lit est bien la bonne, c'est l'endroit qui etait faux.

**ET LE DERNIER RENVERSEMENT : ON NE DEVINE PLUS L'ENDROIT DU TOUT** (27 novembre 2026).
Chercher d'abord « ou ca bouge » puis fouiller la etait plus fin — et plus faux. Un
echantillon tous les 4 ko ne voit qu'un **millieme** de la memoire : une tranche peut etre
tres vivante sans qu'aucun des mots tires au sort n'ait change, et le champ du jeu tombait
systematiquement dans l'angle mort. Le journal, encore :

```
8 833 candidats dans les tranches « vives », 344 visant du texte
— tous figes (chg=0, tot=0), et aucun n'etait le bon
```

Desormais : **tous** les mots du heap dont l'octet haut vaut `0x08`/`0x09`
(`balayePointeurs`), moins les tranches ou ils se comptent par milliers — la copie de la
ROM et ses tables (`tranchesDenses`, seuil 2 000). Quelques centaines de milliers de mots
relus toutes les 400 ms, soit quelques millisecondes, et **aucune hypothese sur la carte
memoire du coeur**.

Avec, la regle qui evite la phrase fausse : **on ne choisit sans mouvement que s'il reste
trois candidats ou moins**. Avec 344 pointeurs de texte figes en memoire, en prendre un au
hasard c'est afficher « La mia fantasia scoppia… » quand le professeur dit « Ciao! Scusa se
ti ho fatto attendere » — c'est exactement ce qui est arrive.

## QUATRE APPROCHES PAR POINTEUR, ET POURQUOI ON LIT MAINTENANT LE TEXTE

Tout ce qui precede decrit la recherche du **pointeur** du text printer. Elle a echoue,
quatre fois, et le journal a nomme chaque cause (27 novembre 2026). Le bilan chiffre, qui
vaut mieux qu'un raisonnement :

```
259 681 pointeurs de ROM balayes → 596 visant du texte → AUCUN n'a jamais bouge
237 094 pointeurs de RAM balayes →  65 agites → tous des adresses de PILE (0x03006xxx)
```

Le champ du text printer ne se laisse pas prendre par la memoire — pas comme ca, et pas
en un temps raisonnable. **On a donc arrete de chercher l'adresse du texte pour chercher
LE TEXTE.**

Le jeu encode ses chaines avec sa propre table (majuscules a partir de `0xBB`, minuscules
a partir de `0xD5`, accents dans les tres bas octets) et les termine par `0xFF`. Un bloc
d'au moins quinze octets lisibles, **hors de la copie de la ROM**, c'est du texte vivant :
`gStringVar4`, le tampon de la boite, ce que le jeu est en train d'afficher. On le decode
(`blocsTexte`, `decodeTexte`) et `POST /api/pasta/reconnait` dit de quelle phrase il
s'agit.

Ce qu'il fallait pour que ca marche, et qui ne se devine pas :

- **la table de caracteres est partagee** (`lib/pasta-charmap.js`), entre l'extraction qui
  a sorti le corpus et la cartouche qui lit la RAM. Deux copies auraient diverge le jour
  ou l'on corrigerait un caractere ;
- **on saute la ROM** : elle contient TOUT le texte du jeu, donc y chercher du texte vivant
  rendrait les 9 567 phrases a la fois. **Et on la situe a l'octet pres, par deux
  reperes** (`/api/pasta/reperes`) : deux phrases connues cherchees octet par octet dans
  le heap, l'ecart avec leur offset dans le fichier donnant la base, et le second
  confirmant le premier. L'exclure a la densite de pointeurs etait FAUX (27 novembre
  2026) — la RAM du jeu est elle aussi pleine de pointeurs vers la cartouche, donc la
  tranche ou le jeu ECRIT son texte passait pour de la ROM et etait sautee. Symptome : un
  seul bloc reconnu dans toute la memoire, toujours le meme, pendant que le dialogue
  avancait ;
- **une plage d'octets nuls n'est pas du texte** : `0x00` est l'espace du jeu, donc
  lisible — sans exiger de vraies lettres, 128 Mo de zeros passeraient pour des phrases ;
- **la comparaison se fait lettre a lettre**, accents et ponctuation retires
  (`pastaNu`) : les sauts de ligne d'une boite ne sont pas ceux du corpus, et une phrase a
  substitution porte « ANTOINE » la ou le corpus porte `{JOUEUR}`. **C'est ce qu'aucune
  approche par adresse n'aurait su faire** — la limite annoncee des le depart sur
  `gStringVar4` disparait avec cette methode ;
- **du charabia reconnait du charabia** si on le laisse faire (27 novembre 2026) : la
  memoire vive rend des blocs de donnees graphiques decodes en « Œ  ¿Œ  ¿Œ  ¿… », et le
  corpus **contient les memes** — ils viennent des memes zones de la ROM. Ils se sont
  reconnus, et la cartouche a affiche du charabia pendant que le professeur disait « Ma
  per tutti sono BIRCH ». L'index par texte ne prend donc que ce qui peut vraiment
  s'afficher (`pastaAffichable`), comme l'index par adresse, et il faut **seize lettres**
  de correspondance — douze suffisaient a faire coincider deux bouts de rien ;
- **on n'envoie pas que les plus longs** : les blocs les plus longs sont justement les
  donnees graphiques, et le vrai dialogue (soixante caracteres) se noyait. La page envoie
  **tout** (6 000 blocs), et le serveur les range par leurs douze premieres lettres —
  chaque bloc coute alors une recherche, la ou la comparaison une a une aurait fait
  57 millions de comparaisons de chaines ;
- **UNE ENTREE DU CORPUS N'EST PAS UNE BOITE DE DIALOGUE** (27 novembre 2026, et ca
  change la facon de chercher). Le discours d'ouverture du professeur Birch tient en
  **une seule ligne** du corpus (id 209) — « Ciao! Scusa se ti ho fatto attendere… Io mi
  chiamo BIRCH… Ma per tutti sono il PROF. POKéMON. » — que le jeu affiche en **quatre
  boites**. Ce qu'on lit a l'ecran est donc un **fragment du milieu**, qu'un index par
  DEBUT de phrase ne peut pas reconnaitre. Les phrases sont desormais rangees par
  **fenetres de douze lettres prises tous les huit caracteres** : n'importe quel fragment
  d'au moins vingt lettres en contient forcement une. 115 000 clefs pour 9 567 phrases, et
  la reconnaissance reste une simple recherche ;
- **ET LE TAMPON DE LA RAM NE PORTE QUE LA BOITE AFFICHEE** — verifie sur l'ecran
  d'Antoine le 27 novembre 2026 : a l'offset 6 158 830, on lit exactement « Ma per tutti
  sono il PROF. POKéMON. », puis « mani\nli consideriamo amici fedeli » a la boite
  suivante. Comme une entree du corpus porte tout un discours, on **retrouve la boite**
  (decoupage sur la ligne vide, qui est le saut de page du jeu) et on rend **elle seule**,
  avec le morceau de traduction qui lui correspond. Les deux decoupages doivent avoir le
  meme nombre de parties, sinon on rend le texte entier : afficher trop vaut mieux
  qu'afficher a cote ;
### PRENDRE LA BONNE LIGNE AU BON MOMENT

**Le probleme a coute six essais, et il tient en une phrase : sur un instant, un tampon
fige est indiscernable d'un tampon vivant.** Il porte un vrai texte du jeu, il se
reconnait dans le corpus, il est souvent le plus long — et il ne changera jamais. Choisir
le plus long, le premier, ou celui qui vise une phrase connue : toutes ces regles tombent
sur un mort.

**Ce qui les separe est la DUREE**, et ca ne se mesure pas au moment ou l'on appuie. La
cartouche surveille donc ses blocs de texte **des l'ouverture** (`veille`, toutes les
350 ms, avec un balayage complet toutes les 15 s pour attraper les tampons qui
apparaissent en cours de partie) et retient **le dernier qui a change** : c'est la boite
qu'on est en train de lire.

### ON REGARDAIT AU MAUVAIS ENDROIT : C'EST L'ETAT QU'IL FAUT LIRE (27 novembre 2026)

Toute la mise au point ci-dessous — tampons figes, pointeurs de text printer, tables de
scripts, filtres a charabia — vient d'une seule erreur : on fouillait **le tas du coeur**,
128 Mo ou la ROM est recopiee trois fois et ou la boite affichee **n'est meme pas**.

`gameManager.getState()` rend la memoire emulee en **528 ko et cinq millisecondes**, sans
la ROM dedans. La mesure, pendant le discours du professeur :

```
tas du coeur (128 Mo) : 6 000 blocs de texte — la boite affichee ABSENTE
etat         (528 ko) : TROIS blocs — « Ti trovi nel mondo dei POKéMON. »
                                      « Ma per tutti sono il PROF. POKéMON. »
```

**L'etat porte les boites elles-memes, une par une.** La cartouche le lit donc a chaque
pression et a chaque tour de veille ; le balayage du tas ne sert plus qu'en secours, si le
coeur ne sait pas rendre son etat. Le banc du jeu est passe de deux controles en echec a
**sept sur sept**, et la phrase est trouvee des le PREMIER tour au lieu de jamais.

### CE QUE LA LECTURE RATTRAPE, MESURE SUR 600 PHRASES (27 novembre 2026)

La chaine entiere rejouee sur 600 phrases tirees au hasard du jeu — octets de la cartouche,
blocs, decodage, reconnaissance :

```
600 essayees → 594 bloc trouve → 555 reconnues → 499 la BONNE entree → 0 faux positif
```

Avant d'elargir l'index : **515** reconnues. Ce qui manquait n'etait pas la lecture mais
**l'indexation** : on appliquait au corpus le meme crible qu'a la memoire, et « Tutti a
bordo! », « sale di molto! », « Calma e concentrazione. » n'en sortaient jamais — trop
courtes, ou deux mots au lieu de trois. D'ou **deux regles au lieu d'une**
(`lib/pasta-texte.js`) :

- **`credible`** juge des octets lus en memoire, **seul** : il lui faut trois mots et deux
  mots en minuscules, sinon le charabia passe ;
- **`indexable`** decrit ce que le corpus accepte de reconnaitre : les memes criteres de
  LANGUE (ASCII, pas de lettre qui domine, des voyelles), sans ceux qui ne mesuraient que
  la longueur. Six lettres suffisent.

Et le risque a ete mesure, pas suppose : neuf blocs de charabia reels, passes au meme
chemin, rendent **zero** reconnaissance. Le corpus est un juge sur — c'est ce qui autorise
a lui laisser le dernier mot.

**Les 45 phrases qui echouent encore** commencent presque toutes par une variable que le
jeu remplit : le corpus porte le code, la memoire porte la valeur, et les premieres lettres
different. C'est une limite du CORPUS, pas de la lecture.

**ET LA BOITE EST LA PLUS RECEMMENT REECRITE, pas la plus longue.** L'etat porte deux ou
trois tampons de texte : la boite affichee, et celle d'avant ou d'apres. En prenant la
plus longue, on affichait « une phrase avant ou apres » (Antoine, 27 novembre 2026). La
veille horodate chaque bloc qui change, et la cartouche essaie **du plus frais au plus
ancien**, en gardant le premier que le corpus reconnait. Le banc du jeu rend desormais
« boite 4/4 » et la phrase exacte, au lieu du discours entier.

**LA MUSIQUE, ELLE, NE PEUT PAS RESTER A SA VITESSE.** Elle sort de la puce sonore
**emulee** : quand la console va quatre fois plus vite, elle aussi. Il n'y a pas de
reglage a trouver — ce serait rejouer la bande-son par ailleurs, en la synchronisant sur
un jeu qui n'avance pas au meme rythme. Ce qu'on fait a la place, et qui est sans doute ce
qu'on voulait : **couper le son en accelere** (`setVolume(0)`), et le rendre en revenant
a ×1.

La lecon, et elle depasse cette cartouche : quand on cherche une aiguille, verifier
d'abord qu'on est dans la bonne botte de foin. Six heures de filtres de plus en plus fins
n'auraient jamais trouve ce qui n'etait pas la.

**LA PISTE DU POINTEUR EST ENTERREE, ET PAR UNE MESURE** (27 novembre 2026). On croyait
tenir la signature du text printer : un mot portant le **debut exact** d'une phrase
connue, et **160 octets plus loin** un mot pointant dans la meme phrase — le caractere en
cours. Elle existe : pendant que « Ciao! Scusa se ti ho fatto attendere. » etait a
l'ecran, la memoire portait quatre mots visant cette phrase, en deux paires (22,25 Mo et
39,64 Mo), et le second valait `debut + 163`.

**Suivies a travers quatre pressions, avec le dialogue qui avance, ces paires ne changent
JAMAIS.** Ce sont des tables de scripts de la cartouche. `pairesImprimeur` reste dans
`ecran.js` — la forme est juste et la mesure a coute cher — mais elle n'est plus appelee :
la balayer a chaque pression coutait 250 ms pour rien.

Reste donc ce qui marche : **lire le texte lui-meme**, quand le jeu en laisse une copie en
memoire. Et un **outil** qui ne dependait de personne : `/api/pasta/phrase?debut=&adr=`
rend la **boite exacte** a partir d'une position en octets, en decodant la cartouche
jusque-la — c'est ce qu'il faudra brancher le jour ou l'on saura lire une position vraie.

**Et ce que le jeu laisse en memoire est parfois un FRAGMENT qui commence au milieu d'un
mot** : « ci, non è bello qua? » pour « Cosa ne dici, non è bello qua? » (27 novembre
2026). Quatorze lettres. Avec des fenetres d'index posees tous les huit caracteres, il en
faut vingt pour etre sur d'en contenir une — ce fragment tombait entre deux et n'etait
jamais reconnu. Le pas est passe a **quatre** (seize lettres suffisent, l'index double
seulement de taille), et il reste un **filet** : quand la page ne demande que pour une
poignee de textes — c'est le cas de la veille, qui envoie le bloc qu'elle vient de voir
changer —, on repasse le corpus en entier. A un bloc, c'est dix millisecondes ; a six
mille, ce serait 57 millions de comparaisons, d'ou la condition.

**Et ce qui change le plus souvent n'est pas du texte** : la donnee graphique se decode en
suites de capitales accentuees (« Ì É Ò Ë Ì È Ì Ì Î É ») et change **a chaque image**, donc
elle gagne toujours la course du « dernier qui a change ». Compter les lettres ne suffit
pas, il faut regarder **lesquelles** : la veille ne retient qu'un bloc d'au moins douze
lettres dont **quatre sur cinq sont de l'ASCII** (`texteCredible`, le meme crible que le
serveur).

**Et le piege de la veille elle-meme** : les blocs sortent du balayage **dans l'ordre des
adresses**, donc n'en garder que les premiers revient a ne garder que le bas du tas —
c'est-a-dire exactement les tampons morts. Le tampon vivant du jeu est a onze mega-octets.
Avec une liste coupee a 400, la veille ne voyait **jamais** rien changer, et la cartouche
retombait sur le discours entier a chaque fois. On les surveille donc tous (8 000 au
plus), en ne decodant que **soixante caracteres** pour savoir si un bloc a bouge — le
texte entier n'est decode que pour celui qui a change.

Et la regle qui empeche de retomber dans le faux : **on ne decoupe en boites que ce qu'on
a vu s'ecrire**. Quand la veille n'a rien vu — on vient d'ouvrir, le jeu n'affiche rien —,
on rend le **discours entier**, qui n'est jamais faux. Trop vaut mieux qu'a cote.

### RETOUR EN ARRIERE ASSUME (27 novembre 2026)

**Ce qui marche aujourd'hui affiche TOUT le discours, pas la boite courante.** Les trois
raffinements qui suivaient — ne rendre que la boite a l'ecran, choisir le bloc « qui vient
de changer », situer la ROM par deux reperes — ont ete **retires sur demande d'Antoine** :
chacun semblait juste, et les trois ensemble affichaient des phrases fausses.

Ils sont decrits ci-dessous parce que le raisonnement reste bon et que les chiffres sont
payes ; **ils ne sont plus dans le code**. Ce qui reste a resoudre, et qui est le vrai
sujet : parmi les blocs de texte reconnus en memoire, **lequel est affiche**. On sait
desormais que ni la longueur, ni la fraicheur mesuree sur une pression, ni la densite de
pointeurs ne suffisent — et pourquoi.

La version en service est celle du commit « une entree du corpus n'est pas une boite,
c'est tout un discours » : elle reconnait la phrase et montre le discours entier. On lit
donc trois boites d'avance, ce qui est inconfortable mais **jamais faux**.

- **LA MEMOIRE PORTE DES TAMPONS FIGES, et rien dans leur contenu ne les trahit**
  (27 novembre 2026). Dans les premiers kilo-octets du tas vivent des blocs qui gardent une
  vieille phrase indefiniment : ils se reconnaissent parfaitement dans le corpus, ils sont
  souvent les plus longs — et ils ne changeront jamais. Seul le TEMPS les separe d'un
  tampon vivant. D'ou trois criteres, dans cet ordre : (1) le bloc a change **depuis la
  pression precedente**, (2) sinon celui qui a le plus change **depuis qu'on le
  surveille** (`surveille`, quelques dizaines d'offsets relus deux fois par seconde),
  (3) sinon seulement, le plus long. Les deux premiers font toute la difference entre « ce
  texte est en memoire » et « c'est CETTE phrase qui est a l'ecran » ;
- **ON NE RETIENT PAS « SON » BLOC — on prend celui qui vient de CHANGER** (27 novembre
  2026). La memoire porte plusieurs tampons de texte, et certains ne sont **pas reecrits a
  chaque boite** : la cartouche, qui gardait l'adresse ou elle avait trouve la premiere
  fois, relisait fidelement « Ma per tutti sono il PROF. POKéMON. » pendant tout le reste
  du dialogue. Le balayage complet coute 250 ms, autant le refaire a chaque pression. Le
  serveur rend **toutes** les correspondances (`trouves`), et la page compare ce que chaque
  bloc porte avec ce qu'il portait la fois d'avant (`DEJAVU`) : celui qui a change est
  celui qui est a l'ecran. Faute de changement — premiere pression, ou boite qu'on relit —,
  le plus long gagne.

Le balayage tourne en **tableaux types** (`balayeT`, deux `Uint32Array`) : des centaines de
milliers d'objets alloues sur un iPad, c'est le ramasse-miettes en plein milieu, et ca se
voit a l'ecran. L'ordre des deux tests compte aussi — `estPointeur` fait trois
instructions, `dansPhrase` est une dichotomie, et un mot sur 250 seulement passe le
premier.

Et la veille ne vide l'ecran que sur un **changement de phrase**, pas a chaque caractere :
le pointeur avance pendant que la boite s'ecrit, effacer la traduction sous les yeux
d'Antoine serait absurde.

Tout ce raisonnement se verifie sur un **faux heap de 64 octets** (`test/pasta.js`) : une
table constante, un champ qui bouge, un nombre qui n'est pas un pointeur, un pointeur
plausible hors corpus. Dans un vrai navigateur il faudrait une partie en cours, une boite
de dialogue et un oeil — autant dire jamais, et c'est pour ca que la logique vit dans
`ecran.js` et non dans la page.

Trois choses a savoir avant de s'y mettre :

- l'offset du heap **peut changer d'un chargement a l'autre** : on rebalaye au demarrage,
  jamais une adresse en dur ;
- une phrase sans substitution est lue **depuis la ROM** ; une phrase avec substitution
  est recopiee en RAM (`gStringVar4`). Le balayage doit donc accepter les deux (pointeur
  `0x08…` vers la ROM, ou `0x02…` vers l'EWRAM) ;
- **plan de repli, si le balayage ne tient pas** : capture de la boite de dialogue,
  `tesseract -l ita`, puis **appariement sur les 8 183 phrases** par distance d'edition —
  l'OCR peut se tromper, l'appariement rend quand meme le texte exact. Cout : un
  aller-retour VPS et ~0,5 s. C'est le filet, pas l'objectif.

### TOUT LE DISCOURS, EN ITALIEN, DANS L'ORDRE (27 novembre 2026)

**Decision d'Antoine, et elle resout ce que trois jours de mesures n'ont pas su
resoudre.** Savoir LAQUELLE des six boites est a l'ecran n'est inscrit nulle part en
memoire : le tampon porte **tout le discours**, ecrit une seule fois quand il commence —
le journal l'a montre, le meme bloc retenu seize secondes de suite —, et aucun pointeur
vers cette copie ne se trouve dans l'etat. On a donc arrete de deviner.

La moitie gauche ecrit **toutes les parties, numerotees, dans l'ordre**. Au pire on a de
l'avance sur l'ecran ; **jamais un contresens**. Trois regles :

- **l'italien s'affiche tout seul**, des qu'un dialogue est reconnu — la veille demande au
  corpus **une fois par dialogue**, pas trois fois par seconde ;
- **le francais ne vient qu'au clic** : sur une partie pour elle seule, sur FRANÇAIS pour
  tout. Un clic sur un MOT ouvre sa fiche, comme avant — les deux ne se marchent pas
  dessus ;
- **le clavier appartient au JEU, toujours.** Un clic dans la moitie gauche — devoiler une
  traduction, ouvrir la fiche d'un mot — fait perdre le focus au cadre : `z` continuait
  alors de faire avancer le surlignage (notre ecouteur est pose sur la fenetre) mais
  n'arrivait plus au coeur, donc le dialogue ne bougeait plus. Les deux se
  desynchronisaient, et c'est le pire des deux mondes. On rend la main au jeu apres chaque
  clic (`rendsLeClavierAuJeu`, avec `preventScroll` — rendre le focus a un canevas fait
  sauter la page sur un telephone) ;
- **la voix suit le surlignage** : des que la ligne en cours change, elle est lue en
  italien. C'est tout l'interet du dispositif — l'oreille apprend la ou l'oeil se contente
  de reconnaitre. On retient ce qu'on vient de lire (`LUE`) : le compte des appuis bouge
  aussi quand on marche ou qu'on ouvre un menu, et sans cette garde la meme ligne serait
  relue a chaque pas ;
- **la partie ou l'on en est est SURLIGNEE, pas isolee.** Son rang se deduit des appuis
  sur **`z` au clavier, et sur `A` ou `B` a la manette** — les gestes qui passent au
  dialogue suivant, et eux seuls. Le compte doit suivre le geste qui fait avancer le
  texte **d'ou qu'il vienne**, sinon la ligne surlignee et celle de l'ecran se separent
  des qu'on lache le clavier. Au clavier c'est `z`, et `z` seulement — la touche qui passe au dialogue suivant. Il y en avait
  six (A et B du GBA, entree, espace…) et c'etait trop : n'importe quel bouton faisait
  sauter le surlignage, y compris ceux qui ouvrent le sac ou annulent un menu. Le tap dans
  la moitie du jeu ne compte plus non plus, pour la meme raison — quand la cartouche se
  jouera au doigt, il faudra reconnaitre le BOUTON A de la manette virtuelle, pas la
  moitie de l'ecran. Le rang se recale a chaque nouveau dialogue. Si le compte se trompe, on
  n'a rien perdu : tout est a l'ecran.

### LA MOITIE GAUCHE PORTE LA BOITE DU JEU (29 novembre 2026)

Quatre directions ont ete dessinees et montrees a Antoine en maquette ; il a pris **« la
boite »**. La moitie gauche n'est plus une pile de paragraphes : elle porte **la fenetre
de dialogue de la cartouche** — double liseré, chasse fixe, la fleche ▼ au coin. L'oeil
ne change pas de monde en passant d'une moitie a l'autre, et la boite ouverte dit
d'elle-meme laquelle des six est a l'ecran.

Ce qui en decoule, et qu'il ne faut pas defaire sans y penser :

- **une SEULE boite est ouverte.** Les autres se replient sur une ligne — les passees
  au-dessus en gris, celles a venir en dessous en contour. **Un appui sur l'une d'elles
  l'ouvre** : le compte des appuis derive des qu'on marche ou qu'on ouvre le sac, et la
  main doit pouvoir le rattraper sans attendre la boite suivante. Tout le discours reste
  donc a l'ecran, ce qui preserve l'invariant du 27 novembre (jamais un contresens) ;
- **le francais est un FEUILLET glisse sous la boite**, jamais une ligne de plus dedans :
  la boite du jeu ne porte que ce que le jeu affiche, sinon le dispositif ment. Les deux
  lignes ne s'echangent plus de place — l'italien est **toujours** dans la boite, et le
  bouton ⇄ ne decide plus que d'une chose : le feuillet est-il la tout de suite
  (`sens-fr`, le defaut) ou attend-il l'appui (`sens-it`) ;
- **le feuillet ouvert est retenu** (`VUS`) : `poseEnCours` reconstruit la pile a chaque
  appui sur `z`, et sans cette memoire le francais qu'on vient d'ouvrir se refermait sous
  les yeux ;
- **le bas de l'ecran ne porte plus que la voix** (29 novembre 2026, Antoine : « plus
  besoin »). TRADUIRE et ⇄ sont passes dans le panneau **⚙** : le premier n'est qu'un
  **secours** depuis que la veille reconnait la boite toute seule, le second se regle une
  fois pour toutes — un bouton qu'on touche trois fois par mois n'a rien a faire sous le
  pouce. Ils restent ATTEIGNABLES, et c'est la condition : une reconnaissance a la main
  qui disparait, c'est la cartouche muette sans recours le jour ou la veille ne voit
  rien. Reste en bas le haut-parleur, plus **FR** quand on est en `sens-it` ;
- **le haut-parleur est un INTERRUPTEUR, pas un geste** : il coupe et rend la **lecture
  automatique** (`AUTO`, garde dans `pasta_auto`). « Relire » n'avait pas de sens — la
  phrase se lit toute seule a chaque boite ; ce qu'on veut pouvoir faire, c'est la faire
  taire sans quitter la partie. Coupe, on **ne note pas** non plus ce qu'on aurait lu
  (`LUE`) : rallumer doit dire la boite qu'on a sous les yeux, pas attendre la suivante
  — et rallumer la lit **sur le champ**, sinon l'interrupteur ne prouve rien et on le
  croit casse ;
- **l'avancement de la traduction du corpus a quitte le pied** pour le coin haut, et ne
  s'y affiche que **tant qu'il reste du travail** : c'est de la telemetrie de chantier,
  pas un outil d'apprentissage. Le pied porte a la place les **derniers mots appris**
  (`/api/pasta/biblio`, un appui rouvre la fiche) et une jauge de 2 px qui dit ou l'on en
  est dans le discours ;
- **`#fr` et `#pied` ont disparu** — `#fr` etait du code mort depuis que les parties
  portent les deux langues (vide a chaque rendu, six regles CSS pour rien).

Ce qui reste vrai de la version d'avant :

### Ce que la moitie gauche affiche, et quand

« La partie de gauche ne doit afficher que la phrase en cours dans la partie sur l'ecran a
droite. Soit rien si je n'ai pas appuye sur traduire, soit la phrase traduite avec les
mots cliquables » (Antoine, 26 novembre 2026). Donc :

- **au repos, elle est VIDE.** Le tirage au hasard qui servait de bouche-trou est parti :
  il affichait une phrase qui n'etait pas celle du jeu, et ca se lit comme une traduction
  fausse — c'est exactement ce qu'Antoine a vu sur « NUOVO GIOCO » ;
- **TRADUIRE** lit le pointeur, resout l'adresse et affiche. Si l'adresse n'est pas un
  DEBUT de phrase connu, c'est normal (le pointeur a avance dans la phrase pendant que
  les lettres tombent) et c'est dit tel quel ;
- **la boite change, l'ecran se vide** (`lanceVeille`, un `u32` relu deux fois par
  seconde) : « que la phrase en cours » ne souffre pas de phrase perimee a l'ecran ;
- **les mots italiens sont des boutons**, le francais non — le dictionnaire va de
  l'italien vers le francais, et c'est l'italien qu'on apprend. Un mot cliquable **reste
  du texte** (meme police, meme couleur, un soulignement pointille) : un bouton dessine au
  milieu d'une phrase la rendrait illisible. Les variables du jeu (`{JOUEUR}`) s'affichent
  en clair et ne s'ouvrent pas ;
- **APPRENDRE** range le mot dans `emerald-pasta/biblio/mots.jsonl` **avec la phrase ou on
  l'a rencontre** — un journal, jamais reecrit : une ligne plus recente remplace la
  precedente a la lecture. Un mot pas encore traduit le DIT (« la passe des mots tourne
  encore ») : ici, « pas encore » est une heure, pas une absence.

## L'audio

**Chaque phrase est lue des qu'elle s'affiche, toutes les fois, sans qu'on demande
rien** — y compris une phrase deja entendue : les PNJ se repetent, et c'est de la
repetition qu'on apprend.

La voix est celle de l'appareil (**Web Speech**, `it-IT`) : hors ligne, gratuite,
immediate sur iPad. Deux pieges iOS a prevoir : `getVoices()` ne repond pas tout de
suite, et la premiere synthese exige un geste de l'utilisateur — le bouton « TOUCHER
POUR JOUER » de la cartouche fera ce geste. Si la voix d'iPad decoit a l'usage, on
rebranchera ailleurs : c'est **un seul appel** a remplacer.

## Le francais

**IL S'AFFICHE D'ABORD** (Antoine, 26 novembre 2026 : « il faut que tout soit traduisible,
et s'affiche direct en francais plutot qu'en italien »). Les deux langues sont a l'ecran
en arrivant : le francais en tete, l'italien dessous, et la voix lit l'italien.

Ca **retourne la pedagogie du depart**, qui etait : « il ne s'affiche jamais tout seul ;
l'italien s'ecrit et se lit, la traduction n'apparait qu'au bouton — on essaie de
comprendre, *puis* on verifie. » Cette regle-la n'a pas disparu, elle est devenue un
bouton : **⇄** echange les deux lignes, et dans ce sens le francais redevient cache
jusqu'au bouton FRANÇAIS. Le choix est garde d'une ouverture a l'autre (`pasta_sens`).
La couleur suit la **langue** et non la place (vert l'italien, ambre le francais) : sans
cela on ne sait plus laquelle on lit.

## La bibliotheque

Taper un mot de la phrase italienne ouvre sa fiche (traduction, nature, conjugaison s'il
le faut) et **l'ajoute a la bibliotheque**. On garde avec lui **la phrase dans laquelle
on l'a rencontre**, qui s'affichera a la revision : « tu l'as vu chez l'infirmiere du
centre POKéMON » vaut dix definitions.

La bibliotheque vit dans `emerald-pasta/biblio/`, **sur le VPS** — donc la meme depuis
l'iPad et le telephone. Elle appartient a cette cartouche et **n'en sort pas** : pas
d'export Anki, pas de CSV, c'est ici qu'on revise.

## Les flashcards

Dans la moitie APPRENTISSAGE, sous le lecteur. Deux regimes qui cohabitent :

- **repetition espacee** par defaut — le paquet du jour s'ouvre tout seul, un mot revient
  quand on l'oublie ;
- **« reviser toute la liste »** a cote, pour passer la bibliotheque en revue quand on en
  a envie.

**Les trois formes de carte sont tirees au hasard**, sans qu'on choisisse : mot italien →
traduction, mot francais → mot italien, et **audio → mot francais** (c'est l'oreille qui
manque le plus). La phrase d'origine s'affiche a la reponse.

## Les touches du jeu

**Les boutons tactiles ne s'affichent que si on joue au doigt.** Clavier ou manette
branchee : rien a l'ecran, l'espace revient au jeu. Doigt sur l'ecran : les boutons
apparaissent, **en gros** — un pad GBA dessine a la taille d'un bouton de barre d'outils
ne se vise pas en courant.

La bascule se lit sur le **dernier geste** (un `keydown`, un evenement de manette ou un
`touchstart`), pas sur une detection de materiel : un iPad avec un clavier branche joue
des deux facons dans la meme partie.

## Les sauvegardes

La cartouche a les memes trois emplacements que les autres (voir LA PAUSE dans
`arcade.html`), plus la sauvegarde propre du jeu (`.sav`). Tout va dans
`emerald-pasta/saves/`, pas dans `roms/saves/` : **Emerald Pasta n'est pas un dump du
rayon**, c'est une cartouche ecrite ici, comme Virages — sa ROM lui appartient et ne doit
pas apparaitre dans la liste des cartouches ordinaires, sinon on la lancerait sans son
ecran d'apprentissage.

## Ou vivent les choses

```
~/.claude/phone_director/emerald-pasta/     (hors du depot : la ROM pese 16 Mo)
├── rom/        Pokemon - Versione Smeraldo (Italy).gba
├── textes/     dialogues.jsonl, courtes.jsonl, mots.jsonl, resume.json, LISEZMOI.md
├── biblio/     les mots retenus, leur phrase d'origine, l'avancement des revisions
├── saves/      les trois emplacements + le .sav du jeu
└── outils/     essai-charmap.py — le brouillon qui a prouve l'extraction
```

Le **code** de la cartouche ira dans le depot, sous `public/jeu/pasta/`, et la carte du
rayon dans `public/arcade.html`. Le nom du dossier est **`emerald-pasta`** sans espace ni
majuscule — « Emerald Pasta » est le nom affiche ; un espace dans un chemin se paie tot
ou tard.

## Plan de travail

1. ~~**sortir le corpus** de la ROM, le ranger dans `textes/`~~ — **fait** le 24 novembre
   2026 (`bin/pasta-extrait.js`) ;
2. **le faire traduire** par Claude, par lots — lance le 24 novembre 2026
   (`bin/pasta-traduit.js`), les mots et leurs conjugaisons dans la foulee ;
3. ~~**la cartouche nue** : carte dans le rayon, coeur `gba`, la ROM servie depuis son
   dossier, les sauvegardes a leur place~~ — **fait** le 26 novembre 2026 (voir plus
   haut) ;
4. ~~**le lien avec le jeu** : la phrase affichee, lue dans la memoire du coeur~~ —
   **fait** le 27 novembre 2026, et pas du tout comme prevu : ce n'est pas le pointeur du
   text printer qu'on lit, c'est **le texte lui-meme** dans le tampon de la boite (voir
   plus haut). Verifie sur l'ecran d'Antoine, sur le discours d'ouverture du professeur
   Birch ;
5. ~~**l'ecran APPRENTISSAGE** : phrase, voix, bouton francais, mots tapables, les trois
   etats de largeur~~ — **fait** le 26 novembre 2026 ;
6. **la bibliotheque et les flashcards** : la bibliotheque prend les mots (APPRENDRE,
   `/api/pasta/biblio`) ; les flashcards et la repetition espacee restent a faire ;
7. **les boutons tactiles** et leur regle d'apparition.

Un banc par morceau (`test/pasta.js`, **97 controles**), dans l'esprit de
[`bancs.md`](bancs.md) : le decodage de la charmap et l'appariement d'une phrase se
verifient sans navigateur, et c'est la que les erreurs couteront le plus cher. Il monte
une instance d'essai avec son `HOME` deplace **et un `PASTA_DIR` bidon** — il ne lit pas
la vraie ROM de 16 Mo et n'ecrit jamais dans les vraies sauvegardes.
