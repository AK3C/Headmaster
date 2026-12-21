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
- **UN TOUR COUPE PAR UN REDEMARRAGE REPART TOUT SEUL** (18 octobre 2026). `saveState`
  ecrit, pour chaque agent, le tour en cours (`lastSent`, efface seulement quand un tour
  ABOUTIT) et sa file ; au demarrage, `reprendre()` les remet en tete et **relance
  l'agent** — un agent restaure dormait jusqu'a la consigne suivante, c'est-a-dire
  jusqu'a ce qu'un humain revienne, et la consigne sur laquelle il travaillait etait
  perdue. Deux consequences a connaitre : la sauvegarde se fait **juste avant le
  `exit`**, pas avant de tuer les agents (une consigne arrivee pendant les 400 ms de
  grace serait sinon perdue) ; et `REPRISES_MAX` (2) borne la chose, sans quoi une
  consigne qui fait tomber le serveur serait rejouee a chaque demarrage, en boucle et a
  plein tarif. Au-dela, l'agent le DIT dans son flux et s'arrete.
- Ne supprime jamais `~/.claude/phone_director/runs/` ni `charts/`.
- **Le pare-feu** est actif (`ufw`) et le reste : `deny incoming`, `allow 22/tcp`,
  `allow in on tailscale0`, `allow 41641/udp`. Jusqu'au 20 septembre 2026 il n'y en avait
  aucun et `https://213.32.71.93:8787/` **repondait 200** — l'app, ses agents et
  `/api/shell` (un terminal) ouverts a qui scanne. Si tu ouvres un port, ouvre-le **sur
  `tailscale0`**, pas « anywhere ».
- **Le meme code que la version Mac**, avec un drapeau `MAC = process.platform ===
  'darwin'` : toute correction doit rester valable des deux cotes. Apres modification :
  `node --check server.js && node test/ui.js`, puis le banc de ce qu'on a touche —
  `test/layout.js`, `test/carnet.js`, `test/code.js`, `test/arcade.js`, `test/duo.js`,
  `test/arc.js`, `test/echecs.js`, `test/echecs-ia.js`, `test/echecs-notes.js`,
  `test/vm.js`, `test/reprise.js`, `test/pasta.js`, `test/lightwars.js`,
  `test/pasta-jeu.js` (celui-la joue vraiment au jeu : 90 s, a lancer quand on touche a
  la lecture de la memoire).
  **Ce que chacun couvre et les pieges du navigateur d'essai sont dans
  [`docs/bancs.md`](docs/bancs.md)** : lis-la avant d'en ecrire un.
- **Ne lance jamais un deuxieme `server.js` a la main pour essayer une route.** Le
  `STATE_DIR` est code en dur (`~/.claude/phone_director`) : l'instance d'essai ecrase
  `network.json` et `server.json`, et le hook d'autorisation, qui lit ce dernier pour
  joindre le serveur, repond « phone_director injoignable — je ne peux pas valider
  rm -rf ». Passe par `HOME=/tmp/<essai> node server.js --port 8899 --http --no-watch`,
  qui deplace tout l'etat avec lui. Et `pkill -f "server.js --port 8899"` tue le shell
  qui le tape, la commande contenant elle-meme le motif : ecrire `[s]erver.js`.
- **NE LIS JAMAIS UN GROS FICHIER EN ENTIER.** `public/index.html` fait **427 ko**,
  `server.js` 344, `public/notes.html` 255, `public/code.html` 207,
  `public/jeu/donjon-rendu.js` 199, `donjon-regles.js` 177, `public/arcade.html` 121. Un
  `cat` de l'un d'eux coute entre 30 000 et 120 000 jetons **pour changer vingt lignes**,
  et il faudra les repayer au tour suivant. La facon de travailler ici :
  `grep -n '<ce que je cherche>' <fichier>` pour trouver l'endroit, puis
  `sed -n '<debut>,<fin>p'` pour lire **la fonction**, et une edition ciblee. Les outils
  de recherche valent mieux qu'une lecture : ils rendent des lignes, pas des fichiers.

## Ou est ecrit le reste

`CLAUDE.md` ne garde que ce qui vaut pour TOUS les chantiers. Le detail de chaque domaine
— et c'est la que sont les pieges deja payes — vit dans `docs/`. **Lis la fiche du domaine
que tu touches, et elle seule** : les charger toutes couterait ce qu'on vient d'economiser.

| tu touches | tu lis d'abord |
|---|---|
| `public/jeu/*.js` (le donjon) | [`docs/donjon.md`](docs/donjon.md) |
| le bourg, la guilde, l histoire | [`docs/histoire/`](docs/histoire/README.md) |
| les super capacites, les objets Super | [`docs/capacites.md`](docs/capacites.md) |
| `public/jeu/virages/` (le jeu de circuit) | [`docs/arcade.md`](docs/arcade.md) |
| `bin/duo.js`, `lib/duo.js`, `duo.html`, `duo-client.js` | [`docs/duo.md`](docs/duo.md) |
| `public/arcade.html`, le cadre `#arcade` | [`docs/arcade.md`](docs/arcade.md) |
| le relais `/vm/`, `public/page-pont.js` | [`docs/arcade.md`](docs/arcade.md) |
| `public/jeu/pasta/` (Emerald Pasta, l italien en jouant) | [`docs/emerald-pasta.md`](docs/emerald-pasta.md) |
| `public/jeu/echecs/` (les echecs : modes, IA, tournoi) | [`docs/echecs.md`](docs/echecs.md) |
| `public/jeu/lw/`, `bin/lightwars.js` (Light Wars, tir en AR) | [`docs/lightwars.md`](docs/lightwars.md) |
| le client Showdown, `/api/ps/` | [`docs/showdown.md`](docs/showdown.md) |
| les moteurs mistral, `vibe`, la cle Vibe Code | [`docs/mistral.md`](docs/mistral.md) |
| `public/index.html`, `public/code.html` | [`docs/interface.md`](docs/interface.md) |
| `public/apps.js`, l arc de bascule | [`docs/interface.md`](docs/interface.md) |
| le jeton Moodle, les cours rapatries | [`docs/moodle-jeton.md`](docs/moodle-jeton.md) |
| le lien Zeus, l emploi du temps | [`docs/zeus-edt.md`](docs/zeus-edt.md) |
| un banc, une capture, `bin/clic.js` | [`docs/bancs.md`](docs/bancs.md) |
| la machine, les secrets, le reseau | [`RUNBOOK.md`](RUNBOOK.md) |

Une lecon neuve s'ecrit **dans la fiche de son domaine**, pas ici — sauf si elle vaut pour
tout le monde.

- **L'EQUIPE DE NUIT PREND DES OBJECTIFS TOUTE SEULE** (`bin/nuit.js`, `nuit.timer`).
  La machine ne dort pas — ce VPS tourne depuis des semaines sans personne de connecte —
  mais un agent Claude ne se donne pas de travail : il finit son tour et attend. Toutes
  les quinze minutes, le contremaitre regarde s'il y a de la place, prend le prochain
  objectif de sa file dans `OBJECTIFS-DONJON.md`, cree un agent, **pose son nom sur la
  ligne** comme tout le monde (`PRIS — <nom> <heure> (nuit)`) et lui donne sa consigne.
  Ce qui compte : **`max` dans `~/.claude/phone_director/nuit.json` vaut 1**, parce que
  les agents tournent sur le jeton d'abonnement et que trois agents toute une nuit
  videraient la fenetre d'usage de la matinee ; la fenetre est **22 h – 7 h** (la journee
  appartient a Antoine) ; la **file est ordonnee a la main**, l'ordre de marche n'etant
  pas une decision de script. `node bin/nuit.js etat` dit ce qu'il ferait,
  `node bin/nuit.js essai` verifie la plomberie avec un agent jetable, `off` l'arrete.
  Un agent de nuit BLOQUE par une question de conception doit remettre sa ligne a `LIBRE`
  et ecrire sa question dans la section : personne ne peut lui repondre avant le matin.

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

**ET NE LAISSE JAMAIS LE DEPOT DANS UN ETAT DE TRAVAIL** (22 novembre 2026) : ce hook
commite ce qu'il TROUVE, et un tour peut etre coupe avant que tu ne remettes les choses
en place. Un `git checkout HEAD~1 -- <fichiers>` pose le temps de verifier si un banc
echouait deja, puis une coupure de session, et le commit automatique a enregistre le
RETOUR EN ARRIERE : 300 lignes de relais annulees, et au tour suivant la fonction
« ne marche plus » sans que rien n'explique pourquoi (une demi-heure, et c'est Antoine
qui l'a vu avant moi). Pour comparer une version anterieure, passe par une copie hors du
depot — `git worktree add /tmp/<essai> <commit>` — jamais par un aller-retour dans les
fichiers surveilles. Meme regle pour `git stash` : rien ne doit dependre d'une commande
que tu n'as pas encore tapee.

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
