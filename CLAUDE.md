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
- **L'arcade est une FENETRE, pas un espace de travail.** Elle est posee par-dessus
  l'app en permanence (`#arcade`, `z-index:30`, hors de `#v2` — un ancetre transforme
  rendrait `position:fixed` relatif a lui), on ne s'y rend pas. Son cadre n'est JAMAIS
  demonte : le coeur melonDS y vit, le retirer du document tuerait la partie en cours.
  Le clavier ne lui est donne que sur intention — `j`, ou un doigt dans la fenetre — et
  repris des qu'on touche l'app ailleurs : dans cette fenetre les touches JOUENT, les y
  laisser reviendrait a commander des agents en appuyant sur A.
  Elle a QUATRE CRANS de taille (`ARC_ZOOMS`, bouton de la poignee, maj+J ou deux
  doigts). Les TROIS premiers sont donnes par la part d'ecran qu'ils occupent : un
  vingt-septieme, un neuvieme, un tiers — des tiers les uns des autres. C'est une SURFACE
  qu'on vise et non une largeur : diviser la largeur par trois diviserait la fenetre par
  NEUF, et le petit cran serait un timbre. La largeur qui rend un cran depend donc de la
  forme de l'ecran (`arcTaille`). Le QUATRIEME vaut UN PANNEAU D'AGENT et se **mesure**
  (`arcAgent` lit `#feed .pane:not(.ghost)`) : une fraction en dur aurait ete fausse des
  le deuxieme ecran — un panneau ne fait pas la meme largeur selon qu'il y en a un ou deux
  a l'affiche, selon que l'arbre est deplie, selon la tablette. Sans agent a mesurer il
  retombe sur la moitie de la dalle, et la depouille d'un agent supprime (`.ghost`, posee
  en absolu, inset 0) est ecartee — elle mesure la colonne entiere. Le
  REPLI, lui, n'appartient qu'a son bouton : ni le clavier, ni un doigt pose dessus, ni
  un changement de cran ne la deplient. On prend la console par sa poignee pour la
  DEPLACER — la derouler a ce moment-la est le contraire de ce qu'on demande. Elle se deplace PARTOUT, telephone compris — elle s'y amarrait en bas,
  pleine largeur, et prenait la moitie de l'ecran sans pouvoir etre poussee ailleurs.
- **L'arcade ne contient aucune cartouche, et n'en telechargera jamais.** Les dumps
  vivent dans `~/.claude/phone_director/roms/` — hors du depot, donc hors de portee de
  `git add -A` — et c'est Antoine qui les y pose. Le depot ne porte que le lecteur :
  melonDS en WebAssembly (EmulatorJS, vendorise dans `public/vendor/ejs/`, ~1,6 Mo).
  Rien n'est emule sur le VPS : il n'a ni GPU, ni les coeurs pour encoder du 60 fps, et
  un flux video ajouterait un aller-retour reseau sur un ecran TACTILE.
- `~/pd-cloud` est le meme code que la version Mac, avec un drapeau
  `MAC = process.platform === 'darwin'`. Toute correction doit rester valable des
  deux cotes. Apres modification : `node --check server.js && node test/ui.js`
  (320 controles attendus) **et les quatre bancs navigateur** — `node test/layout.js`
  (la mise en page de l'app : le faux DOM de `ui.js` n'a ni largeur ni hauteur, et c'est
  la que se cachait la panne du clic dans l'editeur), `node test/carnet.js` (l'univers
  carnet : canvas, stylet, enregistrement — rien de tout cela ne se verifie ailleurs) et
  `node test/code.js` (l'univers code : 201 controles en **trois passages** — l'atelier en
  grand, l'atelier en fenetre de telephone, puis **l'app entiere avec l'atelier dans son
  cadre**. Le deuxieme passage existe parce que l'arbre y sort du flux de la grille et
  decale tout ce qui suit, ce qui ne se voit sur aucun ecran d'ordinateur ; le troisieme
  parce qu'un iframe qui ne charge pas reste noir sans rien dire. Il compare aussi
  l'arbre de `code.html` a celui d'`index.html`, caractere pour caractere), et
  `node test/arcade.js` (l'univers arcade : la manette au stylet. C'est la seule piece
  qui ne se controle pas a la main — une inversion de signe dans le pivot se voit comme
  un personnage qui part a gauche quand on tire a droite, et il faut une cartouche et un
  iPad pour s'en apercevoir autrement).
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
- Aucun navigateur n'est installe : les bancs qui en veulent un sortent en 0 sans rien
  verifier quand il manque. Pour en avoir un, sans root :
  `npx -y @puppeteer/browsers install chrome-headless-shell@stable`, puis
  `PD_CHROME=<chemin> node test/code.js`.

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
