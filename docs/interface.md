# L'interface de l'app — gestes, atelier

Ce que `CLAUDE.md` renvoyait ici : les gestes du doigt sur la conversation, et l'arbre
de l'atelier. A lire avant de toucher a `public/index.html` ou `public/code.html`.

## LE TELEPHONE N'EST PAS LE PALIER DE 900 PX (24 decembre 2026)

**Le piege a connaitre avant d'ecrire une seule ligne de CSS « pour le telephone » :**
la page n'avait qu'un palier etroit, `@media (max-width:900px)`, et **un iPad tenu en
portrait fait 820 px**. Tout ce qu'on y ecrit change donc la tablette autant que le
mobile — et quand Antoine demande « change tout sur telephone, rien sur iPad », ce bloc
ne peut pas servir.

Un second palier existe depuis : **`@media (max-width:540px)`**, pose juste apres
l'autre (un iPhone fait 375 a 430 px, un iPad jamais moins de 744). Cote script, le meme
nombre vit dans `TEL_MAX` et se lit par **`estTel()`** — qui le **relit a chaque appel**
plutot que de le figer au chargement, pour qu'une rotation ou une fenetre etroite sur
l'ordinateur change d'avis sans recharger. Les deux doivent rester d'accord.

Verification faite ce jour-la, et c'est celle qu'il faut refaire : la meme page servie
par deux serveurs d'essai (`HOME=/tmp/<essai> node server.js --port 88xx --http
--no-watch`, voir `CLAUDE.md`), mesuree a **820, 1194 et 1280 px** — geometrie de
`#v2`, des deux colonnes, du bandeau, du composeur, plus `grid-template-columns` et
l'`inputmode` du champ. Les trois doivent sortir **identiques au pixel** avant/apres.

Trois choses vivent dans ce palier :

- **CELUI D'APPLE PLUTOT QUE LE NOTRE.** Nos touches (`#clav`) ont ete ecrites pour
  l'iPad et y gagnent ; sur un telephone elles prennent un tiers de l'ecran et n'ont ni
  dictee, ni correction, ni accents par appui long, ni glisse, ni presse-papier. Ce qui
  empechait celui du systeme de monter, c'est **`inputmode="none"` ecrit en dur dans le
  markup** : il est desormais pose par `clavModeChamp()` selon l'ecran
  (`clavSysDefaut()` = `estTel()`), le doigt dans le champ ne deplie plus les notres sur
  telephone, et le bouton **⌨** reste la sortie de secours — il coupe celui d'iOS en
  **defocalisant** le champ, sans quoi les deux claviers se superposent. Replier les
  notres **rend la main** a celui d'Apple (`clavMontre(false)`), sans quoi un
  aller-retour par ⌨ laissait un champ ou plus aucun clavier ne montait. Ce qu'on perd
  en echange : celui d'iOS monte **par-dessus** la conversation — c'est la machinerie
  `visualViewport`, ecrite pour ca, qui recale l'app sur la partie visible.

- **LA LISTE NE GARDE QUE LES RECENTS** (`telListe`). Mesure du jour : 41 agents dans 21
  projets, **douze** avaient servi dans la journee, les vingt-neuf autres dormaient de 9
  a 101 jours — et la colonne les dessinait tous, en-tetes de projet compris, dans
  92 px. La liste du telephone est **a plat** (la couleur du projet passe sur la carte,
  point en haut a gauche), **triee** : ce qui attend un accord, puis ce qui tourne, puis
  le plus recemment utilise. **Vingt-quatre heures** et non quatre (`fresh`, `estFrais`)
  — on rouvre l'app le lendemain matin —, **un plancher de six** pour qu'un reveil ne
  rende pas un ecran vide, et le reste **replie** derriere « + N plus anciens », jamais
  cache. L'agent ouvert y figure toujours.
  L'ordre vient de **`lastPromptAt`**, que le serveur pose desormais sur chaque agent
  (`emit`, et relu du journal par `loadHistory`) : le deduire de l'historique rejoue ne
  marche pas, l'instantane ne portant que les conversations vivantes et etant plafonne.

- **L'APP PREND TOUT L'ECRAN** (`fenPlace`, qui enveloppe `fenBornes`). La barre de
  titre part avec : c'est la poignee qui sert a deplacer la fenetre, on ne deplace pas
  une fenetre au pouce, et elle coutait 30 px. Seule `v2` est concernee — les carnets et
  l'atelier gardent la leur. Les places rangees (`FENETRES`) ne sont ni lues ni
  ecrasees : rebranche sur un grand ecran, la fenetre retrouve la sienne.
  **La colonne des agents a du etre protegee de l'encoche** a ce moment-la : elle ne
  figurait pas dans la liste des elements qui portent `env(safe-area-inset-top)`, la
  barre de titre la tenant a distance jusque-la.

Deux defauts mesures le meme jour, invisibles sur tout autre ecran :

- **la colonne des agents passait PAR-DESSUS la conversation.** La piste de la grille
  fait 72 px, `#agentsCol` en imposait 92 : les 20 px d'ecart recouvraient le flux sur
  toute sa hauteur. Les deux valeurs doivent s'accorder — c'est la piste qui decide ;
- **les deux derniers boutons de l'app tombaient hors de l'ecran.** La rangee depassait
  le bandeau de **57 px** a 390 px, et un bouton hors cadre ne se voit pas : on croit
  qu'il n'existe pas. Ils passent a la ligne plutot que d'etre serres a 28 px — la
  hauteur vient de la barre de titre retiree.

**LE CHAMP DE CONSIGNE FAISAIT ZERO PIXEL DE LARGE**, et c'est ce qu'Antoine a vu en
premier : « impossible de cliquer sur la zone qui ouvre le clavier pour parler a un
agent ». Deux causes, independantes, qui se cumulaient — et aucune ne se voit sans
mesurer :

- la rangee du composeur dispose de **280 px** a 390 px d'ecran et en reclamait **325** :
  le destinataire (120 — son `max-width:64px` du palier de 900 px etait lui-meme perdu,
  voir le piege d'ordre ci-dessous), quatre boutons ronds de 40 et cinq ecarts de 9. Le
  champ est le **seul element elastique** de la rangee : c'est lui qui absorbe le
  debordement, en tombant a zero. Rien ne le dit — la rangee a l'air complete, il n'y a
  simplement plus rien a toucher. Le destinataire est passe **sur sa propre ligne** (on
  doit savoir a qui part la consigne, et l'en-tete est masque), les boutons a 36 px, et
  le champ garde 90 px quoi qu'il arrive ;
- **la console arcade se posait dessus.** Elle s'ouvre seule (`ARC_DEF.ouvert`) et se
  range en bas a DROITE : sur 390 x 844 cela fait 146 x 249 a partir de (226, 577),
  c'est-a-dire exactement par-dessus la moitie droite du composeur, `z-index` 30 contre
  20. C'etait vrai de **tous les telephones, des le premier chargement**. Son plancher
  n'est donc plus le bas de l'ecran mais le **haut du composeur** (`arcPlancher`),
  **mesure** et non estime — la hauteur du composeur change avec les pieces jointes et
  avec le texte qu'on tape. Au-dessus de 540 px, rien ne bouge.

**LE PIEGE D'ORDRE, QUI A DEJA COUTE DEUX FOIS.** Les deux paliers (`900` et `540`)
sont ecrits vers la ligne 1250-1400 de la feuille, mais **le composeur, `#cprompt` et
`#chint` sont definis plus bas** (vers 1700). A specificite egale, c'est la derniere
regle qui gagne : `#cprompt{max-width:64px}` et `#chint{display:none}`, tous deux ecrits
« pour le telephone » au palier de 900 px, **n'ont jamais rien fait** — le destinataire
restait a 120 px et les rappels de raccourcis clavier s'affichaient sur un appareil qui
n'a ni `ESC` ni `Z`. Toute regle d'un palier qui vise le composeur doit donc etre
prefixee de **`#v2`**. A verifier systematiquement : une regle ecrite dans un palier
n'est pas une regle appliquee.

Et un piege de mesure : en colonne (`flex-direction:column`), **`flex:1` regle la
hauteur, pas la largeur**. `.acard .tx` gardait donc la largeur de son contenu, et les
trois mots du resume — qui n'ont pas de `max-width`, contrairement au nom — etiraient la
boite au-dela de la carte : le texte sortait des deux cotes, tronque du mauvais
(« dactyl », « eelix »). On borne la boite, pas chaque ligne.

## LA MANETTE PILOTE L'APP, PAS SEULEMENT LES JEUX (27 novembre 2026)

Demande d'Antoine : « je veux que la manette permette d'utiliser l'app Headmaster. Que les
fleches du dpad passent exactement comme les fleches du clavier, pour passer entre les
agents. Utilise le joystick droit pour la roulette des apps. »

**On ne reecrit aucune logique** : la croix fabrique un `keydown` (`padEnvoie`) et le laisse
suivre le chemin du clavier. Tout ce qui marche a la main marche alors a la manette — y
compris ce qui sera ajoute demain —, et il n'y a pas deux endroits qui decident de la meme
chose. C'est la seule facon de ne pas les voir diverger.

| ce qu'on pousse | ce que l'app recoit |
|---|---|
| croix haut/bas/gauche/droite | `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight` |
| A | `Enter` — B : `Escape` (la convention de toutes les consoles) |
| stick DROIT | ouvre la roulette des apps, puis s'y deplace |
| moins + plus | ouvre Gaming (inchange) |

Trois choses a savoir :

- **un bouton maintenu ne vaut qu'une pression** (`PAD_PREC`) : sans ce front, un pouce
  pose une seconde traverserait huit agents ;
- **le stick droit ouvre la roulette avant de s'y deplacer**, sinon la premiere poussee
  serait perdue a chaque fois ;
- **la manette ne pilote l'app que si l'app est DEVANT** : dans Gaming, ou dans une console
  qui a le clavier, c'est au jeu qu'on appuie. Leur voler la croix serait le plus sur moyen
  de rendre les deux inutilisables.

`padTouches` est **pure** — elle rend ce que la manette demande, sans rien envoyer — et
c'est elle que `test/ui.js` verifie (86e a 86i).

## LA COLONNE VIDEOS (6 decembre 2026)

Demande d'Antoine : « un panneau sur la droite comme le browser, qui me permette de voir
la liste des noms des videos creees et cliquer dessus pour les visualiser ».

Un agent qui fabrique une video (un montage, une capture animee, un rendu) n'avait aucun
moyen de la MONTRER : le flux ne remonte que des PNG, et le fichier restait sur le VPS.
La colonne `#vids` fait pour les videos ce que `#web` fait pour les pages — **touche `v`**,
ou la pellicule du bandeau des commandes.

Ce qu'il faut savoir :

- **elle liste le WORKSPACE regarde** (`WS`, a defaut le dossier de l'agent affiche),
  la plus recente en tete — et **si ce projet n'en a aucune, elle elargit a tous les
  projets connus** (`?tous=1`, le nom du projet en tete du chemin). Premiere version :
  elle annoncait « aucune video dans ce projet » et s'arretait la. C'est faux par
  omission — la conversation qui MONTE les videos moto vit dans le workspace
  `MotoWork` et range ses sorties dans `moto` : le panneau etait vide le jour ou il
  venait d'etre ecrit pour ca. `GET /api/videos?dir=` parcourt en largeur, **borne a 4 000
  dossiers et 6 niveaux** : l'arbre, lui, ne descend que d'un niveau par appel, mais une
  video vit au fond d'un dossier de sortie — il faut traverser, donc la borne remplace la
  paresse. Mesure sur les 1 074 dossiers de `~/projects` : 0,3 s ;
- **les octets passent par `/api/raw`**, qui existait deja pour pdf.js et **repond aux
  requetes partielles** (`Range`). C'est tout ce qui separe un lecteur video utilisable
  d'un lecteur qui ne sait que « lire depuis le debut » : sans `206`, la barre de
  progression ne se deplace pas ;
- **le nom affiche est celui du DOSSIER quand le fichier s'appelle `final.mp4`**
  (`vidNom`) — ou `video`, `out`, `export`, `master`, `render`. C'est le nom que tout le
  monde donne a sa sortie : une liste de six `final.mp4` ne se lit pas, alors que
  `2026-12-06-mallemort-bonnieux-112-virages` dit tout. Le chemin reste ecrit dessous ;
- **`preload="none"`** : la liste peut porter vingt fichiers de 20 Mo, on ne telecharge
  que celui qu'on tape ;
- **fermer arrete la lecture** (`closeVids` : pause, `removeAttribute('src')`). Une video
  qui continue hors ecran est exactement le defaut deja paye par le cadre du navigateur,
  ou la musique d'un jeu cite jouait console fermee ;
- **les trois colonnes de droite s'excluent** — navigateur, vocal, videos : il n'y a
  qu'une troisieme piste de grille, et chacune chasse les deux autres (`vidsIf`,
  `webIf`, `voiceIf`). Comme le panneau vocal, `#vids` porte `hidden` ET
  `#vids[hidden]{display:none}` : sans cette regle, la section repliee reste un element
  de grille, tombe sur une deuxieme rangee et laisse une bande de fond en bas de l'app.

Piege du banc : un id absent de la liste `byId` de `test/ui.js` rend un noeud **neuf a
chaque `querySelector`** — `ouvreVid` posait donc sa `src` dans une copie que le controle
ne relisait jamais, et le controle echouait sur du code juste. Les huit noeuds de la
colonne y sont declares (section 87).

## La memoire de l'iPad — les carres noirs (20 octobre 2026)

Antoine : « il y a beaucoup trop de carres noirs dans l'app et de temps de chargement »,
« surtout dans le carnet, des que je bouge ou que je zoome, gros rectangles noirs ou
ecritures qui disparaissent ». Ce n'est pas un defaut de rendu : c'est **WebKit qui
manque de place**. Sous la pression memoire il lache ses tuiles de compositing (les
rectangles noirs) et **vide le tampon des canvas** (l'encre qui disparait) — sans un mot,
sans evenement, et sans que rien ne redemande le dessin. Les cinq univers partagent **un
seul process** : le carnet paie donc ce que la conversation et la console ont pris.

Mesures prises ce jour-la, sur le serveur et dans un vrai navigateur :

| ce qui prenait la place | combien |
|---|---|
| les 53 images de l'historique courant, une fois decodees | 311 Mo (41 Mo pour la plus grosse) |
| les vignettes du sommaire d'un polycopie de 215 pages | 54 Mo — 161 Mo sur celui de 646 |
| les canvas d'une feuille regardee (encre + fond, 2 px/pt) | 13 a 16 Mo chacun |
| l'instantane des agents, a chaque connexion | 2,12 Mo, 5 231 evenements, 51 agents |
| ce qui se retelechargeait a chaque ouverture | 5,7 Mo, sans compression ni cache |

Ce qui a ete corrige, et la raison de chacun :

- **UN CANVAS REPRIS PAR WEBKIT DOIT ETRE REPEINT** (`repeintTout`, `veilleCanvas` dans
  `notes.html`). Rien n'ecoutait `contextlost` / `contextrestored` — les deux evenements
  que Safari emet justement quand il reprend puis rend un contexte 2D —, ni le retour au
  premier plan, ni le retour DANS le carnet. Le dessin ne vit pas dans le canvas, il vit
  dans `p.traits` : repeindre ne coute qu'un `rendNet`, qui ne touche qu'aux pages
  visibles. On n'annule PAS `contextlost` : l'annuler interdit au navigateur de restaurer
  le contexte. Et la page mere envoie `{pd:'repeint'}` en rouvrant le carnet — son cadre
  passe des minutes en `display:none` pendant qu'on lit ses agents, et **rien ne previent
  un document cache**, qui est pourtant le premier a etre vide.
- **LES GRAPHES DU FLUX DORMENT JUSQU'A LEUR NIVEAU** (`imgSomnole`). `loading="lazy"` ne
  suffisait pas : WebKit charge tres en avance et garde les pixels decodes de tout ce
  qu'il a vu. Deux observateurs — l'un pose la `src` quand l'image approche (300 px),
  l'autre la RETIRE quand on l'a laissee loin derriere (1 800 px) — et la boite est tenue
  par son `aspect-ratio`, mesure au premier chargement, pour que rendre une image ne
  fasse pas sauter la lecture. Rien n'est dessine dedans : un cadre d'attente sombre
  serait exactement le defaut qu'on corrige (voir le CSS de `.chart`).
- **ET ILS ARRIVENT EN VERSION DE FLUX** (`?flux=1`, `vignetteFlux` dans `server.js`) :
  borne en largeur **et en aire** — une capture de 1 640x6 540 ne gagne rien a n'etre
  bornee qu'en largeur. 41 Mo decodes deviennent 8,4. Le plein format reste servi sans le
  parametre : c'est lui qu'ouvre le tap.
- **LES VIGNETTES DU SOMMAIRE NE SONT PEINTES QUE SI ON LES REGARDE, ET FERMER LES REND**
  (`peintVignette`, `fermeSommaire`). Il se fermait en retirant une classe : `display:none`
  epargne la peinture, **pas la memoire** — les vignettes restaient allouees pour le reste
  de la session, juste avant qu'on retourne zoomer dans une feuille.
- **L'INSTANTANE NE PORTE QUE LES CONVERSATIONS VIVANTES**, et c'est **la derniere
  consigne** qui en decide, pas le dernier evenement : `restore()` pose un `status`
  « reprise apres redemarrage » dans chaque flux au demarrage, donc au dernier evenement
  les 51 agents venaient tous d'etre touches. Les endormies ne sont pas perdues — l'app va
  chercher celle qu'on ouvre (`histoireDe`, `/api/agents/:id/log`) — et l'instantane ne
  vide que les flux qu'il rapporte, sinon chaque retour au premier plan effacerait ce
  qu'on est alle chercher a la carte.
- **LES PIECES STATIQUES SONT COMPRESSEES ET REVALIDEES** (`envoieStatique`) : `etag` tire
  du (taille, mtime), gzip garde en memoire par signature, et `PD_STAMP` a la place de
  `?v=Date.now()` — qui interdisait tout cache **par construction**. `index.html` passe de
  512 ko a 175, et a zero octet quand rien n'a change (`304`). La raison d'origine du `?v=`
  tient toujours, et elle est mieux servie : la signature change des que le fichier change.
- **pdf.js EST DETRUIT EN CHANGEANT DE CARNET** (`ouvreCarnet`) : `DOCPDF = null` laissait
  vivre son transport, son worker et les caches de polices et d'images de chaque page
  peinte. Et une feuille qui s'eloigne appelle `page.cleanup()` (`liberePage`).

Deux choses qui n'ont PAS ete faites, volontairement : differer le chargement de la
console (essaye, remis — la console refermee pendant le delai se rechargeait toute seule
derriere, et `test/layout.js` tient a ce qu'elle soit la des le depart), et toucher a
`AIRE_MAX` / `MARGE_VUE` / la finesse des canvas du carnet, qui restent les leviers de
reglage si les carres noirs reviennent.

## La bande noire en bas de l'app agents (25 octobre 2026)

Antoine : « j'ai un gros espace noir en bas tout le temps ». Ce n'etait ni le clavier
virtuel ni la fenetre mal dimensionnee — les deux premieres pistes, toutes deux fausses.

`#v2` est une **grille a TROIS colonnes**, toujours (`232px`, la conversation, et la
troisieme que se partagent le navigateur et le panneau vocal). Ses enfants dans le flux
sont `#agentsCol`, `#right`, `#web` et `#voice` : **quatre pour trois cases**. Le
panneau vocal tombait donc sur une **deuxieme rangee**, et les rangees automatiques se
partagent la hauteur libre — d'ou une bande de fond `--bg` en bas, large comme la
fenetre, presente **meme panneau ferme** (il etait replie par `width:0`, ce qui ne
retire rien de la grille).

`voiceIf` posait pourtant `sec.hidden = !on`, et l'intention etait la bonne. Mais
**`#voice{display:flex}` l'emporte sur `[hidden]`** : l'attribut ne cachait rien du
tout. Un `#voice[hidden]{display:none}` suffit, et le panneau ouvert reprend `flex` par
`#v2.voice #voice`.

Trois choses a retenir :

- **`hidden` ne cache plus rien des qu'une regle pose `display` sur le meme element.**
  Partout ou l'on ecrit `#x{display:flex}`, il faut son `#x[hidden]{display:none}` —
  sinon le code qui pose l'attribut a l'air juste et ne fait rien ;
- **un enfant de grille replie a `width:0` occupe toujours une case.** Pour le sortir de
  la mise en page, c'est `display:none` — c'est d'ailleurs ce que fait deja
  `#v2.web #voice` dans l'autre sens ;
- la bande faisait **la moitie** de la hauteur sur une page vide et **un cinquieme** sur
  celle d'Antoine : les rangees automatiques sont d'abord dimensionnees a leur contenu,
  et une longue conversation laisse moins d'espace libre a partager. Une proportion qui
  change d'un ecran a l'autre ne dit donc rien contre cette piste.

Le geste de diagnostic qui a tranche, et qui vaut pour toute question de mise en page :
rejouer la vraie page dans chrome-headless-shell (le harnais de `test/layout.js`) et
lire `getComputedStyle(v2).gridTemplateRows`. Il rendait `512px 482px` — deux rangees,
l'affaire etait close. Aucune lecture du CSS ne l'aurait montre.

## La bande noire a DROITE de l'app agents (26 novembre 2026)

Antoine : « j'ai souvent une bande noire qui apparait et bug sur la partie droite de
l'ecran, une bande verticale de 20 % de la longueur. Ca clignote, si je clique ca
disparait/reapparait. »

C'est la **colonne vocal** (`#voice`), et c'est la **quatrieme fois que la meme liste
oublie un enfant** : `#v2.univ > …{visibility:hidden}` nomme les colonnes a ne plus
peindre quand un univers est ouvert par-dessus l'app agents, et `#voice` est arrive apres
elle — comme `.titre` et `.grip` le 18 octobre, `#agentsCol` le 22.

Panneau vocal ouvert, on ouvre le carnet (ou l'atelier) : sa colonne reste peinte.
Mesure au harnais de `test/layout.js`, fenetre 1280x900 : **523 px de large sur 852 de
haut, collee a droite, fond `#080b10`** — 340 px, soit un cinquieme de l'ecran, sur
l'iPad ou la colonne tombe a son minimum. Et comme `#v2.univ` ne peint plus rien autour,
cette colonne se retrouve **seule en couche de compositing** par-dessus l'app regardee :
WebKit la lache et la recompose, d'ou le clignotement et l'aller-retour au moindre clic.
Meme famille que les carres noirs plus haut.

Deux choses a retenir :

- **le controle du banc ecarte ce qui est en `display:none`**, donc une colonne REPLIEE
  passe sans rien prouver. Il parcourt bien les enfants de `#v2` au lieu de les nommer
  (la lecon du 22 octobre), mais il les regardait tous fermes. Il **ouvre desormais tout
  ce qui peut l'etre** — vocal et navigateur — avant de poser un univers par-dessus ;
- **ce bloc de controle ne tourne plus** : une exception plus haut dans
  `layout-checks.html` (controle 47, « la pastille du carnet ouvre les espaces » — le
  bandeau des espaces a ete retire, `getBoundingClientRect` sur `null`) coupe le `try`
  global avant lui. Meme pourrissement que la section 74 de `test/ui.js`, et meme
  consequence : tout ce qui suit cesse d'etre verifie sans qu'une ligne le dise. A
  traiter — tant que ce n'est pas fait, ce contrat se verifie a la main.

## La liste des agents qui ne se laisse pas defiler (25 octobre 2026)

Antoine : « je ne peux pas descendre ou monter dans la liste des agents, ca me ramene a
l'agent actuel ». Deux causes dans la meme fonction, `renderOthers`, et il fallait les
deux pour que le defilement soit vraiment impossible :

- **`scrollIntoView` etait rejoue a chaque rendu.** Il n'etait la que pour un cas juste
  — passe dix agents, celui qu'on vient d'OUVRIR peut etre hors champ — mais la colonne
  se redessine a chaque evenement d'agent (donc plusieurs fois par seconde quand un
  agent travaille) et, de toute facon, toutes les cinq secondes. Il est desormais garde
  par `OTHERS_VU` : on ne ramene la carte sous les yeux que lorsque `CURRENT` a
  **change** ;
- **`innerHTML = ''` remet `scrollTop` a zero.** La boite videe fait zero pixel de haut,
  le navigateur borne le defilement avec elle, et la remplir de nouveau ne le rend pas.
  La liste repartait donc du haut a chaque rendu, avant meme que `scrollIntoView` ne
  s'en mele. On relit `scrollTop` avant de vider, on le repose apres avoir rempli.

Regle generale : **toute boite qui defile et qu'on reconstruit par `innerHTML` doit
reposer son `scrollTop`**, et tout recentrage automatique doit etre conditionne a ce qui
l'a motive — sinon c'est un defilement dont l'utilisateur ne peut plus sortir.

Mesure (harnais de `test/layout.js`, 60 agents dans une fenetre de 900x500) : avant,
`scrollTop` pose a 300 retombait a 28 au premier rendu ; apres, il tient a 300 sur trois
rendus et ne bouge qu'au changement d'agent (568, pour devoiler la carte visee).

**ET IL SURVIT AU RECHARGEMENT DEPUIS LE 26 NOVEMBRE 2026.** Antoine : « si je scrolle
dans la liste des agents a gauche puis que je reload, ca me ramene en haut ». Il tenait
d'un rendu a l'autre, pas d'une PAGE a l'autre — et sur cette app on recharge souvent,
c'est ce qui prend le code neuf. La position part donc dans `localStorage`
(`pd_others_scroll`), comme le reste de la disposition.

Deux choses qui ne se devinent pas :

- **on ne peut pas la reposer une fois pour toutes au chargement.** A cet instant la
  liste est vide ou courte (les agents arrivent par l'instantane, puis par le flux) et
  le navigateur **borne** `scrollTop` a la hauteur du moment : poser 400 sur une boite
  qui n'en fait que 80 rend 80, definitivement. On reessaie donc a chaque rendu tant que
  la pose n'a rien donne (`OTHERS_REPRISE`), et on cesse des qu'elle prend. Mesure dans
  un vrai navigateur, 40 agents (2568 px de contenu pour 618 visibles) : une reprise de
  400 est reposee et consommee, une reprise absurde de 99999 est rabotee a 1950 par le
  navigateur — et consommee aussi, puisqu'elle a pris ;
- **on n'ecrit pas a chaque pixel** : un `scroll` part a chaque image pendant tout un
  glissement de pouce. `othersNote` attend 250 ms d'immobilite, et elle est **declaree**
  pour etre atteignable depuis le banc — un `scroll` ne s'envoie pas depuis un faux DOM
  (controles 85a-85e de `test/ui.js`).

## Les fenetres flottantes (18 octobre 2026)

Les quatre apps — agents (`#v2`), carnet (`#notes`), atelier (`#code`), Mistral
(`#mistral`) — sont des **fenetres** qu'on deplace par leur barre de titre (`.titre`) et
qu'on redimensionne par leur poignee (`.grip`), comme l'arcade. Le fond d'ecran `#home`
est **permanent**, pose dessous (z-index 10) : on le voit sur leurs bords. Une seule app
a l'ecran a la fois ; l'arcade (z-index 30) flotte par-dessus.

Tout le placement passe par **`fenetrePose`**, et rien ne vient du CSS : `fenDefaut`
donne la place de depart, `fenBornes` rabat sur l'ecran courant, `fenetreRepose` rejoue
le tout quand l'ecran change (rotation). Les positions vivent dans `pd_fen_<app>`.

- **`#home` A DEUX ROLES, ET UN SEUL SE FERME.** Il est l'univers accueil (classe
  `plein`, z-index 22) *et* le fond d'ecran permanent (z-index 10). `showHome(false)`
  faisait `box.hidden = true` et defaisait les deux : on revenait des agents, le
  wallpaper disparaissait, et la fenetre 98 % bordee de noir sur un `html` noir se lisait
  comme un plein ecran — « #v2 est repasse full screen ». Il ne l'etait pas : mesure au
  banc, `#v2` faisait toujours 1254x882 dans 1280x900, avant comme apres. Le carnet seul
  y echappait, parce que `showNotes(true)` rappelle `montreFond()`. Corollaire pour
  `apps.js` : `visible('home')` ne peut plus se lire sur `hidden` — c'est la classe
  `plein` qui dit que l'accueil est a l'ecran, sinon `MOI_MERE()` repond « home » quoi
  qu'on regarde et l'arc centre la mauvaise icone.

- **ON REND 20 % DE LA RESERVE DU HAUT, ET UNE BANDE NOIRE PREND LE RESTE.** L'arcade
  s'interdit toute l'encoche (`arcHaut()`) ; pour les fenetres c'etait trop prudent,
  elles s'arretaient visiblement bas. Elles montent donc d'un cinquieme de cette reserve
  (`FEN_MONTE`), et les quatre cinquiemes restants cessent d'etre un bout de fond
  d'ecran qu'on n'atteint jamais : `#fenHaut` les peint en noir d'un bord a l'autre.
  Sa hauteur est posee par **`fenHautPose()`, pas en CSS** — elle doit valoir exactement
  le plafond de `fenHaut()`, et deux `calc()` a tenir d'accord finissent par diverger.
  Elle est au-dessus de l'arcade (z 40 contre 30) et en `pointer-events:none` : rien ne
  vit la, elle ne doit rien intercepter.

- **LA CONSOLE NE BLOQUE L'APP QUE TANT QU'ELLE A LE CLAVIER.** Deux regles la liaient
  a son simple etat OUVERT, et toutes deux etaient trop larges. (1) `applyFilter`
  eteignait le champ des consignes des que la console etait depliee — « replie-la pour
  ecrire » : il fallait ranger le jeu pour envoyer une consigne. (2) `arcGarde` avalait
  **tout** evenement du stylet hors de la console (`stopImmediatePropagation` +
  `preventDefault`), ce qui rendait l'app entierement inerte au crayon : on ne pouvait
  meme pas taper la fenetre des agents pour recuperer ses commandes. Desormais le champ
  suit `ARCADE_CLAV` (et `arcClavier` appelle `applyFilter`, sinon rendre le clavier ne
  se voyait nulle part), et la garde ne couvre que `ARC_DERAPE` px autour du cadre — la
  marge ou la mine derape vraiment, qui etait sa seule raison d'etre. La console et les
  fenetres partagent aussi le meme plafond (`arcPose` prend `fenHaut()`).

- **LE FOND D'ECRAN NE DOIT PAS PRENDRE LE CLAVIER.** Depuis qu'il est permanent, le
  cadre de `#home` est toujours dans la page — et un iframe affiche est focusable. Il
  raflait le curseur : `a` posait bien le focus dans le champ de saisie, le cadre du
  fond le reprenait dans la foulee, et plus une touche de l'app ne repondait.
  `majInertHome()` le rend **inerte** tant qu'il n'est qu'un decor, comme l'atelier
  ferme. `pointer-events:none` ne suffit pas : il arrete les doigts, pas le focus.

- **UNE APP COUVERTE NE PEINT PLUS RIEN, ET CA NE SE VERIFIE PAS PAR UNE LISTE**
  (22 octobre 2026). `#v2.univ` masque les colonnes de l'app agents **nommement**, par
  leur id, en CSS. Chaque enfant ajoute a `#v2` depuis est donc reparu par-dessus l'app
  qu'on regarde, et il a fallu le voir a l'oeil : la barre de titre et la poignee le
  18 octobre, puis **`#agentsCol`** — la colonne des agents, fond opaque et bordure a
  droite — le 22 : « l'appli agent s'affiche en partie derriere l'app active ». Trois
  ajouts a la liste, et le troisieme n'etait pas visible : le **clavier de l'app**
  (`#clav`, pose en absolu, donc hors de la liste des colonnes) restait affiche en bas du
  carnet quand on l'avait deplie, et les **huit `.bord`** — les bandes de
  redimensionnement posees par `rendFenetre` — ne peignent rien mais **avalaient le
  doigt** au ras des bords de l'app qu'on regarde : tirer la bordure du carnet retaillait
  la fenetre des agents, invisible, dessous. `visibility:hidden` leur retire aussi le
  doigt. Deux details de specificite : `#v2.univ.clav #clav` doit venir **apres**
  `#v2.clav #clav` (meme poids, c'est la derniere qui tranche), et le bandeau des espaces
  (`#wsscrim`, `#wsrail`) reste **exclu** — `tab` doit pouvoir l'ouvrir depuis le carnet.
  Le controle 49 de `layout-checks.html` **parcourt** les enfants de `#v2` au lieu de les
  nommer : c'est lui qui a trouve les `.bord`, et c'est la seule forme qui couvre
  l'enfant qu'on ajoutera demain.

- **ARRIVER SUR UNE APP LA REPOSE, ET REVEILLE SON CADRE** (`fenetreMontre`,
  22 octobre 2026). Antoine : « souvent, l'app sur laquelle j'arrive par l'arc ne prend
  que la partie gauche de l'ecran, mais des que je la bouge d'un pixel elle reprend sa
  taille ». Les deux moities du symptome nommaient chacune une cause, et les deux
  tenaient au meme oubli : **aucune porte d'univers ne reposait sa fenetre** —
  `fenetrePose` ne tournait qu'au chargement, au glissement et au `resize`.
  (1) `fenetrePose` ne touche pas a la place rangee, elle la **borne a l'ecran du
  moment** : une seule pose faite sur un ecran plus etroit — la largeur intermediaire
  qu'iOS annonce en tournant la tablette, un demarrage en Split View — laissait la
  fenetre collee a gauche pour le reste de la session, la taille memorisee valant
  toujours 90 %, et le premier pixel de glissement (qui repasse par `fenBornes` avec le
  bon ecran) la rendait d'un coup. (2) Le cadre d'une app a passe des minutes en
  `display:none` : WebKit lui redonne sa place sans toujours refaire la mise en page du
  document qu'il contient, et le contenu revient cale a gauche dans une fenetre qui,
  elle, a la bonne taille — meme famille que les canvas du carnet qui revenaient noirs.
  Un pas d'un pixel sur la largeur du cadre, avec une lecture d'`offsetWidth` entre les
  deux pour forcer la mise en page, plus un `resize` envoye DANS le document (ses
  propres ecouteurs savent se remesurer), et il reprend toute la place. Rien ne clignote :
  tout se joue dans la meme image, le navigateur ne peint pas au milieu d'un script.
  Trois details : `#v2` n'a **pas** de porte a lui (on y revient en fermant les autres),
  c'est donc `majUniv` qui le repose quand plus rien ne le couvre ; il n'y passe **pas**
  par `fenetreMontre`, son premier `iframe` etant celui du NAVIGATEUR integre et non une
  app a reveiller ; et `FEN_PRET` interdit toute pose avant que les places rangees aient
  ete relues, sans quoi revenir sur les agents pendant les 250 ms du demarrage les
  mettrait a leur taille de depart pour se faire corriger juste apres. Controles 79f et
  79g de `test/ui.js` — ils tombent tous les deux si l'appel est retire.

- **UNE POSE N'EST PLUS DEFINITIVE : ON REVIENT VOIR SI L'ECRAN DISAIT VRAI**
  (`fenetreRattrape`, 16 novembre 2026). Antoine : « quand je quitte et reviens sur
  cette app, la fenetre active se reduit souvent a la moitie gauche de l'ecran, et des
  que je la resize un peu elle reprend sa taille entiere d'origine ». C'est la suite
  directe du 22 octobre : les portes reposent bien, mais **une pose vaut pour la mesure
  de l'instant ou elle est faite**, et cet instant est justement une transition — retour
  d'arriere-plan, bascule d'univers, rotation, Split View qui s'ouvre. iOS y annonce une
  largeur de passage ; `fenBornes` rabote dessus ; plus rien ne repose avant le prochain
  `resize` ou le prochain glissement. D'ou le symptome exact, qui est aussi son propre
  aveu : la fenetre se rend des qu'on la touche, donc **la memoire etait juste depuis le
  debut** — seule la pose etait fausse.
  On ne cherche pas a reconnaitre la mesure qui ment, on ne le peut pas. On garde l'ecran
  de la derniere pose (`FEN_VUE`, ecrit par `fenetrePose`) et on **revient voir** trois
  fois — 60, 250 et 700 ms : si la mesure a bouge depuis, on repose, et on reprend
  rendez-vous tant qu'elle bouge. Quand elle se stabilise, la chaine s'eteint d'elle-meme
  et **pas une ecriture DOM de plus** n'a lieu : rien ne peut bousculer une fenetre qu'on
  est en train de glisser (le glissement ne change pas l'ecran, donc aucun rattrapage ne
  part). Le rattrapage est branche sur les quatre portes qui comptent : `fenetreMontre`,
  `majUniv` (le retour sur les agents), le `resize`/`orientationchange`, et surtout
  **`visibilitychange` / `pageshow` / `focus`** — on quitte l'app, iOS envoie son `resize`
  de transition pendant qu'on est ailleurs, et au retour plus rien n'arrive : sans ces
  trois-la, la fenetre reste rabotee par un evenement qu'on n'a jamais vu passer. Ces
  trois portes-la **ne reposent pas tout de suite**, elles prennent seulement rendez-vous :
  la mesure de l'instant du retour est justement celle dont on se mefie, et la fenetre
  qu'on a quittee etait juste — reposer dessus ne pourrait que la casser le temps d'une
  image.
  Il se tait tant que `FEN_PRET` est faux, pour la raison du 22 octobre. Controles 83a et
  83b de `test/ui.js` : la fenetre se rend **sans qu'aucun `resize` n'ait ete envoye**,
  ce que l'ancien code ne savait pas faire.

- **LE BANC MOURAIT AU 61e CONTROLE, EN SILENCE** (16 novembre 2026). `test/ui.js` est
  une suite de `setTimeout` : une exception dans l'un d'eux tuait le process, et tout ce
  qui suivait ne tournait plus — sans un mot, un banc mort ne comptant pas ses KO. Une
  methode manquante du faux DOM (`append`, que la carte d'un agent qui attend un accord
  utilise pour poser ses deux boutons) cachait ainsi **la moitie des controles**, dont
  tous ceux des fenetres. Trois corrections, toutes dans le harnais : `El.append`,
  un `uncaughtException` qui dit l'echec comme un KO ordinaire au lieu d'emporter la
  suite (c'est deja ce que fait `test/layout.js`), et un **total en fin de banc**. Ce
  qui etait cache est apparu : ~26 KO heritant de fonctions disparues de la page
  (le bandeau des workspaces, `closeWsBar`) — chantier a part, aucun rapport avec les
  fenetres. Lecon generale : un banc doit survivre a ses propres echecs et dire son
  compte, sans quoi « il passe » ne veut rien dire.

- **`mistral.html` DOIT ETRE SERVI PAR LES BANCS NAVIGATEUR.** C'est le piege deja paye
  pour `notes.html`, `code.html` et `arcade.html`, et il etait reste ouvert pour celui-ci
  — en pire, car `#mistral` porte son `src` **dans le markup** : son cadre se charge au
  demarrage de chaque banc sans qu'on ait rien demande, tombe sur le repli du bas qui
  rend l'app entiere, et cette seconde copie prend le curseur
  (`document.activeElement === 'mistralFrame'` des le chargement).

- **L'APP NE FAIT AUCUN BRUIT, ET C'EST UNE REGLE.** Elle jouait un bip synthetise a
  chaque fin de tour, erreur ou demande d'autorisation — et il COUPAIT LA MUSIQUE :
  sur iOS, une page qui ouvre un `AudioContext` prend la session audio du systeme et
  Spotify s'arrete. Pire, le contexte etait garde (`actx ||=`) et jamais referme, donc
  un seul bip tenait la session pour le reste de la journee ; le symptome se lisait
  comme un caprice (« des fois ca coupe ma musique »). On ne peut pas jouer un son sans
  prendre cette session : la seule facon de ne pas couper la musique est de n'avoir
  aucun son. Restent la bulle, la vibration (muette), la notification du systeme et le
  push ntfy. **Ne pas reintroduire de `new AudioContext()` dans `index.html`.**

  La console, elle, a le droit de chanter — mais **plus par defaut** (`ARC_DEF.son` et
  `DJ_SON` a `false`). Elle est ouverte au demarrage de l'app, et `djSonReveille` est
  branche sur le PREMIER `pointerdown` de son document : deplacer la fenetre suffisait a
  ouvrir son contexte, qui declare en plus `audioSession.type = 'playback'` — la
  declaration qui dit au systeme « c'est du contenu », et qui arrete la musique pour de
  bon. On touche cette fenetre cent fois plus souvent qu'on ne lance une partie ; le
  bouton ♪ de sa poignee rend le son, et le choix tient d'une session a l'autre.

- **UNE FENETRE NE SORT PLUS DE L'ECRAN, PAR AUCUN BORD** (`fenBornes`, 18 octobre
  2026 — la regle a tenu une journee dans l'autre sens). Elle avait eu le droit de
  deborder sur les cotes : on n'en gardait que `FEN_BORD` (48 px) de barre de titre
  attrapable, et « ca c'est pas un probleme ». Antoine le retire le soir meme —
  « empeche les fenetres de sortir de l'ecran » : une fenetre a moitie dehors, c'est une
  conversation coupee en deux et une poignee qu'on vise a l'aveugle, et sur une tablette
  on ne pousse pas une fenetre de cote pour la ranger, on change d'univers.
  **L'ordre compte : la TAILLE d'abord, la POSITION ensuite.** Borner `y` avant de
  connaitre `h` laisse une fenetre haute sortir par le bas — c'est exactement ce que
  faisait `fenY(y, H)`, qui ne gardait que la barre de titre a l'ecran, et c'est
  pourquoi il a disparu. La hauteur est en plus bornee a ce qui reste **sous l'encoche**
  (`fenHaut()`), sans quoi aucune position ne pourrait la contenir.
  Le plafond, lui, n'a pas change et reste la vraie lecon : sous la barre d'etat d'une
  tablette, la barre de titre n'est plus attrapable et, la position etant memorisee,
  recharger ne la rend pas non plus. `fenHaut()` mesure la sonde `#safeTop` (seule a
  connaitre `env(safe-area-inset-top)`) plus un doigt — **et il vaut aussi pour la place
  de depart** : `top:1%` fait 10 px sur un iPad, donc l'app agents naissait intouchable.
  C'est pourquoi `fenDefaut` existe au lieu du CSS. Controles 79a-79e de `test/ui.js`.

- **LA BARRE DE TITRE DE `#v2` EST POSEE EN ABSOLU**, avec un `padding-top` sur `#v2` :
  c'est une **grille** a quatre colonnes, un enfant de plus dans le flux y prendrait une
  colonne. Piege de specificite paye au passage : la barre est un `<header>`, or
  `#v2 header{display:none}` masque les en-tetes de l'app — (1,0,1) l'emporte sur
  `.titre` (0,1,0) et la barre disparaissait **sans un mot** (0x0 au banc, les colonnes
  pourtant bien decalees de 30 px). Le selecteur d'id doit redeclarer `display:flex`.

- **UNE FENETRE COUVERTE NE DOIT PLUS RIEN PEINDRE.** `#v2.univ` rendait le fond
  transparent et masquait ses colonnes, mais **la barre de titre, la poignee et le
  lisere bleu restaient** : on voyait depasser le haut de l'app agents au-dessus de
  celle qu'on regardait, et son contour tout autour, comme une seconde fenetre vide.
  Elles sont posees en absolu, donc elles echappaient a la liste des colonnes ; et
  `background:transparent` ne retire pas un `box-shadow`.

- **CHOISIR UNE APP LA FAIT PASSER DEVANT LA CONSOLE — ET LA RETAPER LA RAMENE**
  (18 octobre 2026, `arcZ` / `arcZPose` / `appDevant` / `arcDevant`). L'arcade flottait
  au-dessus des apps en permanence (z 30 contre 20) : on reposait la manette, on allait
  lire un agent, et elle restait plantee par-dessus le flux. La pile a donc deux etats.
  Choisir une app la fait passer devant — l'arcade retombe a **15**, au-dessus du fond
  d'ecran (10) et sous les fenetres (20) ; elle **n'est pas fermee**, le jeu tourne,
  l'IA continue de jouer. La retaper la remet devant : un doigt sur son bandeau ou ses
  bords, **dans le jeu lui-meme**, ou sa vignette du bandeau des espaces.
  Quatre points qui ne se devinent pas :
  **on ne monte pas les fenetres a la place** — passe 25/26 elles couvriraient le
  bandeau des espaces, qui doit rester par-dessus tout le monde : c'est l'arcade qui
  descend ;
  **un seul endroit pose le `z-index`** (`arcZPose`, sur la regle pure `arcZ()`). Il y
  en avait deux, `arcadeSous` et `arcadeDessus`, et le `zIndex = ''` du second — « son
  z-index normal » — remettait la console devant **quelle que soit l'app qu'on venait
  de choisir** : refermer la roulette defaisait le choix qu'on venait d'y faire. Deux
  ecritures d'un meme style s'effacent l'une l'autre ;
  **un doigt pose DANS le jeu, la page mere ne le voit pas** — les evenements d'un
  cadre ne remontent pas, elle ne recoit un `pointerdown` que sur les trente pixels de
  bandeau et de bordure. C'est `arcade.html` qui le dit (`postMessage
  { pd: 'arcade-devant' }`), sans rien avaler : le contact joue son coup comme
  d'habitude ;
  **la vignette de la console ne la FERME plus quand elle est derriere** — elle la
  ramene. C'est le seul geste qui reste quand une fenetre de 98 % l'a entierement
  couverte, et la fermer aurait tue la partie en cours pour avoir voulu la regarder.
  Il faut donc deux taps pour la fermer depuis sa vignette : le premier la ramene, le
  second la ferme (controles 73b2-73c).
  **ET L'APP DES AGENTS N'A PAS DE PORTE.** Premiere version : `appDevant` n'etait
  appele que par les portes des univers (`showNotes`, `showCode`, `showAgenda`…) — or
  `#v2` n'en a aucune, on y revient en FERMANT les autres, et le plus souvent on ne
  vient meme pas d'ailleurs, on tape simplement dedans. La seule app qu'on regarde en
  permanence etait la seule qu'on ne pouvait pas remonter. La regle est donc posee sur
  le DOIGT, dans les deux sens, la ou elle l'etait deja a moitie : `dedans ? arcDevant()
  : appDevant()`. Et comme les evenements d'un cadre ne remontent pas, `apps.js` —
  charge par tous les univers — poste `{ pd: 'appDevant' }` depuis le carnet, l'atelier,
  l'accueil et l'agenda : une ligne, quatre documents.
  Enfin la pile **ne se restaure pas** : les apps rouvertes au demarrage (`CODE_MEM`,
  `?ws=`) passent par les memes portes que le doigt, donc `arcDevant()` est repose a la
  fin du `load` — sans quoi la console, ouverte par defaut, naissait derriere une
  fenetre de 98 %, donc invisible, sans qu'on ait rien demande. Le choix de la pile
  appartient a un GESTE. Controles 78a-78l de `test/ui.js`.

- **LE CLAVIER EST A NOUS, ET IL SE DEPLIE DU BAS DE LA FENETRE** (`#clav`,
  `clavApplique` / `clavMontre` / `clavTape`, 18 octobre 2026). Celui d'iOS pose trois
  problemes qu'aucun reglage ne corrige : il monte **par-dessus** la fenetre — donc
  par-dessus la conversation qu'on lisait —, il emporte la mise en page avec lui, et il
  n'arrive pas toujours quand le Pencil est en main. Celui-ci vit **dans `#v2`** : le
  contenu se retrecit d'autant (`padding-bottom`), le champ reste visible juste au-dessus
  des touches (mesure : bas du `#composer` et haut de `#clav` au meme pixel), et rien
  n'est recouvert. AZERTY, cinq rangees, les accents en clair sur la rangee de commande
  (`é è à ç` : c'est le quart de ce qu'on ecrit en francais, et les cacher derriere un
  appui long demande de savoir qu'ils y sont), une page de symboles, `⇧` qui ne vaut que
  **pour la touche suivante**, et `↵` qui envoie.
  Cinq points qui ne se devinent pas :
  **`inputmode="none"` sur `#txt` est ce qui empeche celui du systeme de monter** — et
  rien d'autre : un clavier Bluetooth continue d'ecrire dedans normalement, l'attribut
  ne parle qu'au clavier virtuel ;
  **les touches travaillent au `pointerdown` et AVALENT le geste** (`preventDefault`) :
  sans cela le champ perd le curseur a chaque frappe, on ne sait plus ou inserer ;
  **la zone s'ouvre sur un doigt pose dans le champ, pas sur le focus** — la touche `a`
  donne le curseur au champ pour taper sur un vrai clavier, dix rangees de touches n'ont
  rien a y faire — et **se replie au `blur`** : le clavier appartient au champ qui l'a
  demande, et la console qui prend le clavier desactive ce champ ;
  **la hauteur est posee par `clavPose()`, pas en CSS** : elle doit valoir exactement le
  `padding-bottom` de `#v2`, et deux `calc()` a tenir d'accord finissent par diverger
  (lecon de `#fenHaut`, payee une fois). Elle est bornee a 132-248 px — une fenetre
  retrecie ne doit pas etre entierement mangee par ses propres touches ;
  **la touche `⌨` rend la main au clavier du systeme**, et elle existe parce que
  `inputmode="none"` est pose en dur : si cette zone venait a ne plus repondre, un
  telephone n'aurait plus aucun moyen d'ecrire une consigne.
  `clavApplique(val, a, b, touche)` est **pure et declaree au premier niveau** — c'est
  la seule facon de verifier la regle sans navigateur, et c'est la qu'est le detail qui
  compte : effacer avec du texte selectionne efface **la selection**, pas le caractere
  d'avant. Controles 80a-80p.

- **... ET LE CLAVIER BLUETOOTH GARDE LA MAIN** (meme jour, dans la foulee). Trois
  choses lui manquaient, et deux etaient anterieures a la zone de touches.
  **(1) ENTREE N'ENVOYAIT PAS SUR L'IPAD.** La condition portait
  `!/Mobi/i.test(navigator.userAgent)` — vrai sur un Mac, faux sur la tablette, qui
  s'annonce « Mobile » : la consigne ne partait pas, elle passait a la ligne. La raison
  d'origine avait cesse d'etre vraie (sur un clavier tactile on ne peut pas faire
  shift+entree, donc entree devait pouvoir aller a la ligne) : depuis que la zone de
  touches est la notre, c'est son `↵` qui envoie, et un `keydown` Entree vient
  forcement d'un clavier materiel. La condition saute ; shift+entree reste le retour
  a la ligne.
  **(2) LE REPLI ESTIMAIT UN CLAVIER QUI N'EXISTE PLUS.** Tout le mecanisme de
  `visualViewport` existe parce que la tablette n'annonce pas le clavier du systeme :
  faute de mesure, il l'ESTIME (361 px) et serre l'app d'autant. Avec
  `inputmode="none"` ce clavier ne s'ouvre plus — l'app se repliait donc pour rien, la
  barre de saisie et nos propres touches sortaient par le bas, avec un toast
  « clavier estime a 361 px » pour l'annoncer. `replie()` sort desormais quand le champ
  qui a le curseur porte `inputmode="none"` : on lit l'ATTRIBUT et non l'identite du
  champ, la regle vaut donc pour tout champ qu'on declarera ainsi, et elle revient
  toute seule quand la touche `⌨` repose `inputmode="text"`.
  **(3) NOS TOUCHES SE RANGENT DES QU'UN VRAI CLAVIER PARLE** (`clavVraiClavier`) :
  elles n'emettent aucun `keydown`, donc une touche qui arrive au champ vient d'un
  clavier materiel — on replie, et on ne redeploie plus de la session. Les
  modificateurs seuls ne comptent pas (poser la main sur un clavier enfonce souvent
  shift sans rien ecrire). Rien n'est memorise d'une session a l'autre : on pose et on
  reprend un clavier dix fois par jour.
  D'ou le **bouton `⌨` dans les commandes de l'app** (`btnClav`, `clavBascule`), qui
  n'est pas qu'un raccourci : c'est la seule facon de revenir en arriere — debrancher
  le Bluetooth ne se voit pas depuis une page web —, et c'est aussi la seule chose a
  l'ecran qui DISE que l'app a son clavier. Il efface `CLAV_VRAI`, deplie, et pose le
  curseur dans le champ (nos touches ecrivent a la position du curseur ; un champ
  jamais focalise les prendrait toutes au tout debut du texte).
  Au passage : la rangee des commandes **passe a la ligne** (`.wtools{flex-wrap:wrap}`).
  Au pied de l'arbre la colonne fait 236 px, cinq commandes y tenaient — la sixieme
  sortait du cadre et disparaissait sous la conversation, sans un mot.

- **TENIR UNE TOUCHE LA REPETE** (`clavTient` / `clavLache` / `clavRepetable`, 18
  octobre 2026). Un clavier le fait depuis toujours et l'on ne s'en apercoit qu'en s'en
  passant : effacer une consigne de deux lignes demandait quarante appuis. Trois temps,
  ceux d'un vrai clavier, et ils ne se reglent pas a l'oreille — **420 ms** avant que la
  boucle parte (en dessous, un appui un peu appuye double la lettre), **55 ms** de
  cadence, et **apres 1,6 s, effacer passe au MOT entier**. Ce dernier point se mesure :
  a dix-huit caracteres par seconde, vider deux cents signes prend onze secondes, on
  relache et on recommence avant la fin ; par mots, deux secondes. L'espace qui precede
  le mot part **dans le meme coup** (comme `⌥⌫`), sinon le curseur hesite entre mot et
  espace et l'on paie deux fois le temps.
  Trois choses a ne pas defaire :
  **seules les touches qui ECRIVENT se repetent, jamais celles qui DECIDENT.** `go`
  tenu une seconde enverrait vingt fois la meme consigne a l'agent — vingt tours
  factures —, `pli` replierait la zone a vingt hertz, `maj` et `sym` feraient clignoter
  la disposition sous le doigt. C'est `clavRepetable`, et c'est la seule raison pour
  laquelle elle existe ;
  **la relache est ecoutee sur le DOCUMENT, pas sur la touche.** On ne capture pas le
  pointeur (la capture empecherait de glisser d'une touche a l'autre), donc un doigt qui
  quitte le bouton avant de se lever ne rend jamais son `pointerup` a la touche — et la
  boucle continuerait seule, ce qui est le pire defaut imaginable pour une touche qui
  efface. `pointercancel` compte autant : iOS l'emet des qu'il decide que le geste
  appartient a autre chose ;
  **replier la zone coupe la boucle** — une touche tenue au moment ou le champ perd le
  curseur continuerait d'ecrire dans le vide.
  C'est un `setTimeout` qui se relance et non un `setInterval` : la cadence change en
  cours de route, un intervalle pose une fois pour toutes ne sait pas changer d'avis.
  Controles 81a-81j.
  **Piege d'essai, pas de produit** : un agent fabrique a la console disparait au
  prochain `/api/state` (5 s), `applyFilter` desactive alors le champ, ce qui le
  **blur** et replie la zone — une boucle qui s'arrete toute seule au bout de cinq
  secondes au banc ne dit rien du produit.

- **L'AGENDA EST UNE FENETRE, PLUS UNE MODALE** (18 octobre 2026, `public/agenda.html`,
  `showAgenda`). La vue semaine etait un `#calview` plein ecran a **z-index 90** : pose
  par-dessus le bandeau des espaces et l'arc lui-meme, on n'en sortait que par sa croix,
  et c'etait le seul univers qu'on ne pouvait ni deplacer ni redimensionner. Sa grille,
  ses couleurs et ses appels (`/api/zeus`, `/api/qcm`) ont suivi la page ; il ne reste
  dans `index.html` que la couche (`#agenda`, z 20) et la porte. Trois consequences :
  la page porte `/apps.js` comme les autres, sinon le bord droit cesserait de repondre
  des qu'elle est a l'ecran et on ne pourrait plus en sortir au pouce ; le serveur la
  sert (`GET /agenda.html`) **et `test/layout.js` aussi** — c'est le piege de
  `mistral.html` une quatrieme fois, un cadre sans route tombe sur le repli du bas, qui
  rend l'APP ENTIERE dans l'iframe ; et `apps.js` ne lit plus `#calview` pour savoir ou
  l'on est, mais la section, comme pour le carnet et l'atelier. Rouvrir la fenetre lui
  **redemande ses donnees** (`{ pd: 'recharge' }`) : le cadre n'est charge qu'une fois,
  et un emploi du temps qu'on rouvre est exactement ce qu'on vient y chercher.

- **LA BANDE DE L'ARC EST CELLE DE L'ECRAN, PAS CELLE DU CADRE.** Chaque document ecoute
  pour lui-meme (un iframe affiche avale les evenements de la page mere), et chacun
  mesurait la bande sur son propre `innerWidth` : elle suivait donc la fenetre. Tant que
  les apps occupaient 98 % de l'ecran les deux se confondaient ; depuis qu'on les
  deplace, non — une fenetre poussee a droite emportait sa bande avec elle, l'arc
  s'ouvrait en plein milieu du carnet, et le bord droit de l'ecran ne repondait plus.
  `ecran()` (dans `apps.js`) donne la reference : les documents etant de la meme origine,
  `frameElement` donne l'ecart et `parent` les dimensions. **Un banc qui lit son propre
  `innerWidth` verifie le contrat d'avant** — et le passe pour rien quand le navigateur
  d'essai annonce 0, `|0 - 0/8| < 0.5` etant vrai sans rien prouver. `__pdArc.ecran()`
  est expose pour ca.

- **LES GESTES DU DOIGT SE FONT A DEUX DOIGTS** (3 octobre 2026), pour une tablette ou
  un telephone, ou `tab` n'existe pas et ou le bandeau des agents est hors de portee du
  pouce (`brancheGestes`). **Un doigt ne sert plus qu'a lire et a taper** : c'est le
  geste le plus frequent de l'ecran, et le lui reprendre faisait tourner la page a qui
  voulait seulement defiler. Quatre gestes :
  **glisser a plat** passe a l'agent suivant (vers la gauche, comme on tourne une page)
  ou au precedent ; **glisser vers le bas** fait descendre le bandeau des espaces — le
  geste dit ce qu'il fait, on tire le bandeau par le haut —, et **pincer pour dezoomer**
  l'ouvre toujours, c'est le geste du multitache d'iPadOS ; **bandeau ouvert**, le glisse
  a plat n'appartient plus aux agents, il **alterne entre les espaces** (`wsBarMove`,
  comme la fleche), et le glisse **vertical** change de RANGEE : vers le bas il descend le
  curseur sur les trois univers (`wsBarBas` — carnet, atelier, arcade, un par cran), vers
  le haut il remonte aux projets — a celui d'ou l'on venait. C'est tout l'objet du
  changement : les atteindre a la fleche demandait de traverser tous les projets, sept
  pressions pour ouvrir un carnet ; **taper a un doigt hors du bandeau** (`#wsscrim`)
  **valide** —
  `closeWsBar`, on garde l'espace ou le glisse nous a menes : c'est entree, au doigt, et
  annuler reste echap (`wsBarCancel`) ou le glisse en sens inverse.
  Cinq choses a ne pas defaire. L'ecoute est posee sur **`#v2`**, plus sur `#feed` : le
  bandeau ouvert, ce sont le voile et les vignettes qui recoivent les doigts, et le
  geste doit marcher « n'importe ou » — **une seule** zone, aussi, sans quoi un geste
  serait compte deux fois en remontant. C'est le **centre** des deux doigts qui glisse
  (`centreDoigts`), et il se lit au dernier `touchmove` : `touchend` ne porte que le
  doigt qu'on vient de lever. Le glisse emprunte `focusSide` MOINS son dernier cran
  (`glisseAgent`) — au clavier le « VIDE » est un cran qu'on vise, au doigt c'est un
  ecran blanc obtenu en voulant tourner une page. Le filtre `glisseDepart` ne vaut que
  pour l'**horizontale** (un bloc qui deborde defile lui aussi a plat) : tirer vers le
  bas et pincer partent de partout, ils n'entrent en concurrence avec rien. Enfin
  **le `touchmove` est NON PASSIF en permanence** : deux doigts qui descendent font
  defiler comme un seul sur iOS, donc la conversation glissait sous le bandeau qu'on
  venait d'ouvrir. Un ecouteur branche dans le `touchstart` du geste en cours — ce qu'on
  faisait pour epargner le defilement a un doigt — **n'est pas vu par Safari**, qui a
  deja decide que cette cible laissait defiler ; c'etait sans consequence tant qu'il ne
  servait qu'a retenir le zoom (decision prise plus tard), ca ne l'est plus des qu'on
  glisse. Le prix est assume : chaque `touchmove` a un doigt passe par le handler, mais
  il en sort sur une comparaison. `test/ui.js` verifie les deux cotes — deux doigts
  retiennent, un doigt seul ne se fait rien retenir.

- **LES TROIS UNIVERS VIVENT SUR LA RANGEE DU BAS** du bandeau des espaces — carnet,
  atelier, arcade —, separes des projets par `.wsgap` : pleine largeur, hauteur nulle,
  il force le retour a la ligne. Il ne le faisait que sous 900 px jusqu'au 3 octobre
  2026, et au-dela les trois finissaient la rangee des projets, ou l'on ne les
  distinguait plus. Le « + » reste en haut : il appartient aux projets. Deux choses a
  savoir. **L'ARCADE est un cran de la file** (`wsBarList`) depuis la meme date — sans
  `data-ws` ni chiffre, le curseur ne pouvait pas s'y poser et le glisse vers le bas
  n'atteignait que deux univers sur trois ; mais c'est le **seul cran ou viser n'est pas
  y aller** (`wsBarVa` sort tout de suite), parce que la console couvre l'app et que sa
  page tourne : on ne l'allume pas pour un coup d'oeil, elle attend la validation
  (`wsBarEnter` → `arcMontre`). Et ce `wsBarVa` doit tout de meme **redessiner** : rien
  d'autre ne le fait pour l'arcade, et le curseur s'y posait sans que ca se voie.
  La rangee elle-meme se verifie dans `test/layout.js` et nulle part ailleurs : le faux
  DOM de `ui.js` n'a pas de geometrie, et sa surcharge du carnet n'y pose meme pas le
  separateur.

- **DEUX RANGEES, DEUX AXES** (`wsRangee`, `wsBarMove`, `wsBarBas`) — au doigt comme au
  clavier, et c'est la correction du 3 octobre 2026 : **l'horizontale ne sort pas de sa
  rangee**, la **verticale** change de rangee (fleche haut/bas, ou deux doigts). Pendant
  quelques heures la file etait unique : depuis le premier projet, la fleche DROITE
  bouclait jusqu'a l'arcade — en bas a droite de l'ecran — et la fleche GAUCHE partait
  vers le carnet, en bas a gauche. Le geste et ce qu'on voyait ne disaient plus la meme
  chose (« les controles sont inverses entre gauche et droite »). Consequence assumee :
  dans un bandeau ou un seul projet a des agents, l'horizontale ne bouge plus du tout —
  les univers sont a un cran de la verticale, ou au chiffre. Et la rangee du bas
  **boucle sur elle-meme** : carnet → atelier → arcade → carnet.

- **L'INCLINAISON DU STYLET S'AFFICHE EN DIRECT** sur la conversation (`#penTilt`,
  `penAngles` / `penPaint`) : l'angle a la verticale en grand, le cap, la pression, et
  une aiguille qui montre vers ou le crayon penche. Trois choses a ne pas defaire. La
  mesure a **deux sources** et aucune n'est garantie : `altitudeAngle`/`azimuthAngle`
  (radians, Safari 16.4+) d'abord, `tiltX`/`tiltY` derives sinon — par la formule de la
  spec Pointer Events, qui ne se devine pas (`altitude = atan(1 / hypot(tan tiltX, tan
  tiltY))`). Quand l'evenement ne porte **ni l'un ni l'autre**, on rend `null` et le
  temoin l'ecrit : un 0° invente se lirait comme « crayon droit », donc comme une mesure.
  Et il se nourrit du **survol** autant que du contact — poser la mine sur la
  conversation ouvre le carnet (`penOuvre`), on ne lirait l'angle qu'un clignement.
  L'affichage passe par un `requestAnimationFrame` : un Pencil Pro envoie 240 evenements
  par seconde, et autant d'ecritures dans le DOM. Ce qui reste **hors de portee d'une
  page web** : le pincement, le double-tap, le retour haptique — `UIPencilInteraction`
  est UIKit. Le `twist` (barrel roll) **reste a zero** sur l'iPad d'Antoine (2 668
  evenements releves) : WebKit ne l'expose pas, le temoin ne l'affiche donc jamais.

- **CE QUE L'IPAD DONNE VRAIMENT** (releve du 1er octobre 2026, iPad Air + Pencil Pro,
  Safari 26.5, 2 668 evenements — `~/.claude/phone_director/stylet.json`). Trois faits
  mesures, qui dispensent de redeviner :
  **au contact**, la vraie inclinaison arrive des le `pointerdown` (47°, puis 20°), sur
  les deux familles d'evenements, et elle monte a 70° quand on couche le crayon ;
  **au survol**, `altitudeAngle` vaut π/2 PILE dans 260 cas sur 262 — la valeur par
  defaut de la spec, donc aucune mesure : un survol n'affiche plus « 0° » mais « -- » ;
  **`twist` ne bouge pas** (0 partout), le barrel roll du Pencil Pro n'arrive pas
  jusqu'a la page. A noter : `azimuthAngle` est rendu NEGATIF par Safari (-1,28 a 1,05)
  la ou la spec le veut dans [0, 2π) — le cap se normalise, ne pas s'y fier brut.

- **COUCHER LE CRAYON GOMME, DANS LE CARNET** (`outilPour` / `crayonCouche` /
  `effacePoint` dans `public/notes.html`). Passe **70°** d'ecart a la verticale (60°
  jusqu'au 2 octobre 2026 : trop peu, une ecriture penchee l'atteignait), le
  stylo efface au lieu d'ecrire — et il efface **sous la mine** en coupant le trait en
  deux, la ou la gomme d'outil (`efface`) emporte le trait entier ; les deux usages
  existent. Trois choses a ne pas defaire : le **surligneur n'y est pas soumis** (on
  surligne justement crayon couche, il effacerait ce qu'on vient de marquer) ; le geste
  se decide **a la pose**, ce que le releve autorise (l'inclinaison est juste des le
  `pointerdown`) ; et `effacePoint` coupe aussi quand c'est le **segment** qui passe
  sous la gomme — un trait rapide a des points si espaces que la gomme passerait entre
  deux sans rien toucher.

- **LE BANC DU STYLET est une page a part : `/stylet.html`** (`public/stylet.html`,
  route dans `server.js`, releve poste sur `POST /api/stylet` →
  `~/.claude/phone_director/stylet.json`). Elle existe parce qu'on ne peut PAS mesurer
  le Pencil depuis l'app : poser la mine sur la conversation ouvre le carnet, et c'est
  justement le contact qu'il faut observer. Elle ne conclut rien — elle montre les
  champs bruts des deux familles d'evenements avec leurs **extremes depuis
  l'ouverture** : un champ present mais fige entre 0 et 0 est la reponse qu'on cherche,
  et elle ne se lit pas sur une valeur instantanee. Elle poste son releve toutes les
  cinq secondes : trente nombres ne se recopient pas a la main depuis un iPad.
  **Depuis le 3 octobre 2026 il ecoute aussi TOUT LE RESTE** (`mouchard`), pour le
  squeeze du Pencil Pro : ce geste n'a aucune API web — il est capte par UIKit
  (`UIPencilInteraction`) —, donc s'il arrive jusqu'a la page, c'est sous un nom qu'on
  ne connait pas, et on ne peut pas ecouter un nom qu'on ignore. Les types sont donc
  pris par **introspection** : tous les `on*` de `window` et de `document` (158 sur
  l'iPad), plus une poignee de noms ecrits a la main pour un evenement qui n'aurait pas
  d'attribut. Deux details qui decident de la lisibilite : le journal ne garde que les
  evenements **rares** — `pointer*`, `touch*`, `scroll` et les **capteurs**
  (`devicemotion` a 60 Hz) sont comptes mais jamais journalises, sinon la ligne qu'on
  cherche est couverte en une seconde —, et on ecoute en **capture** sans rien annuler.
  Le squeeze peut aussi n'etre qu'un bit de `buttons` sur un pointeur `pen` (c'est la
  forme qu'ont les boutons de stylet) : d'ou la consigne du pied de page, cinq pressions
  **sans toucher l'ecran** puis cinq **mine posee**.
  **Pointer Events v3 donne des valeurs PAR DEFAUT** a ces champs (`altitudeAngle` =
  π/2, `azimuthAngle` et les `tilt` = 0) : un appareil muet et une mine verticale
  ecrivent donc le meme 0. On ne peut pas les departager — le temoin de l'app marque
  seulement d'un `?` (`penDefaut`) une valeur pile egale au defaut.

- **UN 0° AFFICHE NE VEUT PAS DIRE « CRAYON DROIT »** : `tiltX` et `tiltY` existent
  toujours sur un PointerEvent et valent **0 par defaut**. Le garde-fou de `penAngles`
  cense rendre `null` faute de mesure ne se declenche donc jamais par cette voie, et le
  temoin affichait 0° en permanence sans que rien ne dise pourquoi. Deux reponses, et
  les deux comptent : la ligne `penDiag` ecrit sous le cadran **les champs bruts tels
  qu'ils arrivent** (`pointer survol alt - az - t 0/0`), et on lit **aussi les
  TouchEvents** (`penVuTouch`) — Safari expose l'inclinaison du Pencil sur
  `Touch.altitudeAngle` / `azimuthAngle` depuis 2015, memes radians, memes conventions
  que la spec, la ou les Pointer Events peuvent rendre zero en silence. Un contact emet
  les DEUX familles : le tactile prime 400 ms, sinon l'affichage saute d'une source a
  l'autre a chaque image. Et comme un Touch n'existe qu'au CONTACT, la pastille elle-meme
  accepte la mine (`touch-action:none`) : elle est le seul endroit de la colonne ou la
  poser ne bascule pas dans le carnet.

- **LE CODE D'UNE REPONSE EST UN BLOC, DANS LA CONVERSATION COMME DANS L'ATELIER**
  (`corps`, `blocHtml`, `copieBloc` dans `index.html` ; `iaCorps` dans `code.html`).
  `riche` ne connait que l'accent grave SIMPLE : une cloture a trois accents lui
  laissait ses accents a l'ecran et noyait la fonction entiere dans un seul `<code>` —
  chaque ligne sur le fond gris du code en ligne, aucune coloration, et le prendre
  voulait dire le selectionner au doigt. Les clotures font donc un bloc : bandeau avec
  la langue, coloration de l'editeur (`color`), et un tap qui COPIE. Trois choses a
  savoir si l'on y touche : `.ev.text` est en `pre-wrap`, donc le bloc rogne le saut de
  ligne qui le precede (sinon il traine une ligne vide) et son `<pre>` repose
  `white-space:pre` ; une cloture **jamais fermee** (reponse coupee) fait un bloc quand
  meme, sans quoi on retombe exactement sur le defaut qu'on corrige ; et le code brut
  est garde a part (`BLOCS`, lu par `blocBrut`) parce que ce qu'on copie doit etre ce
  que l'agent a ecrit, pas un aller-retour par du HTML echappe. Les mots-cles du C ont
  ete ajoutes a `KEYWORDS` — mais **pas les mnemoniques assembleur** de l'atelier : ici
  le meme `color` sert l'editeur, et teindre le `push` de chaque tableau JS serait un
  recul. Verifie par `test/ui.js` (69o a 69z) et `test/layout.js` (82 a 89, le cadre et
  la non-repliure, qu'un faux DOM ne peut pas voir).

- **RUN SUR UN `.html` OUVRE LA CONSOLE, PAS LE TERMINAL** (`lanceHtml`, 16 octobre
  2026). `courseDe` sait compiler un `.c` et lancer un `.py`, mais une page n'a rien a
  faire dans un flux de terminal : elle se REGARDE. RUN la depose donc sur le serveur
  (`POST /api/page`) et demande a l'app d'ouvrir l'arcade dessus (`pont('arcade')`) — une
  seule page a la fois, la suivante remplace la precedente. Tout le detail — le dossier
  servi sous `/page/`, l'attente du chargement du cadre, la partie en cours qu'on ne
  chasse pas — est dans [`docs/arcade.md`](arcade.md).

- **L'ATELIER BASCULE SUR MISTRAL** (17 octobre 2026, `#iaBasc`, `moteurBascule`). Le
  jeton d'abonnement Claude s'epuise, et l'atelier devenait muet au milieu d'un
  travail. L'en-tete de la colonne de l'assistant porte donc une bascule. Quatre
  points :
  - **UN ROBOT PAR (DOSSIER, MOTEUR)**, cote serveur (`/api/code/agent?dir=&engine=`).
    Basculer et revenir retrouve la conversation qu'on avait laissee au lieu de
    l'effacer — c'est ce qui rend la bascule utilisable au milieu d'un travail ;
  - **L'ETIQUETTE DIT LE MOTEUR** : l'onglet affiche CLAUDE ou MISTRAL, et le champ
    change de phrase. Un onglet qui annonce Claude pendant que Mistral repond serait
    le pire des affichages. La bascule, elle, dit **ou elle mene** (`→ MISTRAL`) et non
    ou l'on est : un interrupteur a deux etiquettes demande de chercher laquelle est
    allumee ;
  - **CE QUI L'EMPECHE DE DEMARRER EST ECRIT DANS LE FIL.** Un agent Mistral sans cle
    (ou sans binaire) nait en erreur avec une phrase qui dit quoi faire ; la colonne
    l'affiche. Attention : un evenement d'erreur porte **`message`**, pas `text` (voir
    `Agent.emit`) — lire `text` seul affichait « echec » tout court ;
  - **LE CHOIX SUIT ANTOINE, PAS LE CHANTIER** (`cd_moteur`) : on bascule parce qu'un
    jeton est epuise, ce qui n'a rien a voir avec le dossier ouvert.

  Ce que Mistral sait du depot et de ses skills est decrit dans le RUNBOOK (section 4,
  « Mistral (le CLI `vibe`) ») : `AGENTS.md` et non `CLAUDE.md`, skills en tete du
  premier message, et le 429 d'un compte sans plan actif.

- **PLUSIEURS TERMINAUX DANS L'ATELIER** (17 octobre 2026). Il n'y en avait qu'UN pour
  tout le serveur : lancer `npm run dev` et vouloir compiler a cote rendait
  « 409 — une commande tourne deja », et il fallait couper le serveur pour taper une
  ligne. Le bandeau du bas porte donc N onglets `TERMINAL`, puis **GIT en dernier** —
  ce n'est pas un terminal, c'est un autre panneau dans le meme cadre —, un **+** qui
  en ouvre un, et un **×** qui ferme celui qu'on regarde. Cinq points :
  - **LE SERVEUR TIENT LA TABLE** (`shells`, `shellDe`, `shellNeuf`), la page ne fait
    que la lire (`GET /api/shells`). Chaque requete dit duquel elle parle (`sh`), et
    **un id inconnu rend 404** au lieu d'ouvrir un shell : sinon une page rechargee,
    qui redemande ses vieux onglets, ressusciterait des terminaux vides a chaque fois.
    Un terminal perdu dans un redemarrage du serveur doit disparaitre de la barre, pas
    y rester comme une coquille ;
  - **LE PREMIER (`1`) EST CELUI DE L'APP**, la touche `t`. Il ne se ferme pas — cette
    fenetre-la n'a pas d'onglets et ne saurait pas se rabattre ailleurs —, et le `×`
    n'apparait donc que sur les autres. C'est aussi pour cela que l'atelier le PARTAGE
    plutot que d'en ouvrir un a lui : ce qu'on lance ici se relit la-bas, comme avant ;
  - **CHAQUE MESSAGE PORTE SON TERMINAL** (`shellSay(sh, …)` pose `sh` dans l'evenement
    SSE). Sans cette marque, la sortie d'un `make` lance dans l'atelier s'ecrivait dans
    la fenetre de l'app au milieu d'une autre commande — d'ou le filtre en tete de
    `termEvent` (`index.html`) ;
  - **UN SEUL `#termOut` POUR TOUS.** Changer d'onglet le vide et rejoue le journal du
    terminal choisi (le serveur en garde 400 messages). Garder un `<pre>` par terminal
    demanderait de les tenir a jour tous ensemble, pour une sortie qu'on ne regarde que
    pendant qu'elle defile. Corollaire : `termTire` jette ce qui revient d'un onglet
    qu'on vient de quitter (`r.id !== TERM_CUR`) ;
  - **FERMER TUE CE QUI TOURNE.** Le groupe de process part avec l'onglet : un onglet
    ferme qui laisse un `npm run dev` derriere lui garde un port pris sans que rien ne
    le dise. La pastille verte sur l'onglet dit lequel travaille — avec plusieurs
    onglets portant le meme mot, c'est la seule chose qui les distingue.

  Les controles sont dans `test/code-checks.html` (bloc « PLUSIEURS TERMINAUX ») : ils
  verifient l'ordre des onglets, le `×` absent sur le principal, et surtout que **deux
  commandes tournent VRAIMENT en meme temps** — c'est la seule raison d'etre du
  changement, et un 409 la ferait disparaitre sans bruit.

- **TAB COMPLETE DANS LE TERMINAL DE L'ATELIER** (`termTab`, 16 novembre 2026). Antoine :
  « sur le terminal de l'atelier, appuyer sur tab doit permettre de completer les noms de
  fichiers si j'en tape le debut ». Elle n'y faisait rien — pire : personne ne la prenant,
  le navigateur en faisait ce qu'il en fait toujours, sortir du champ pour le bouton
  suivant. Taper un chemin entier au doigt est exactement ce qui decourage d'ouvrir ce
  terminal. La route existait deja (`POST /api/shell/complete`, servie a la fenetre de
  l'app depuis toujours) : on ne reecrit pas les regles de bash, `compgen` EST la
  completion de bash. Trois choses propres a l'atelier :
  - **ON PASSE `sh`**. Il y a ici autant de terminaux que d'onglets, chacun avec SON
    dossier courant ; sans le dire, on compléterait dans le dossier d'un autre onglet et
    les noms proposes ne seraient pas ceux qu'on a sous les yeux. C'est le seul ecart
    avec le code de la fenetre de l'app, qui n'a qu'un terminal ;
  - **LA LISTE MONTE** (`#tSug`, `bottom:100%`). Le terminal est en pied d'ecran :
    des propositions posees SOUS le champ, comme dans l'app, tomberaient hors de la
    fenetre. Elle couvre la sortie le temps qu'on choisisse, ce qui est bien ce qu'on
    regarde a cet instant ;
  - **UNE PROPOSITION SE PREND AU `pointerdown`**, pas au `click` : au doigt comme a la
    souris, le `click` arrive apres le `blur` du champ, et la liste se refermerait sous
    le doigt. Un telephone n'a pas de touche tab — c'est le seul chemin qui lui reste.

  Le reste est calque sur la fenetre de l'app : un seul candidat se pose en entier (un
  dossier suivi de `/`, pour enchainer ; un fichier d'une espace), plusieurs candidats
  completent jusqu'au plus long debut commun et s'affichent, une deuxieme tabulation
  descend dans la liste, echap la referme **sans** fermer le terminal ni lancer quoi que
  ce soit. `alt+tab` (les espaces) et `ctrl+tab` (l'onglet voisin) sont pris plus haut,
  dans l'ecouteur du document, et n'arrivent jamais au champ. Controles 251 a 257 de
  `test/code.js` — dont le dernier ne regarde pas la completion mais le
  `defaultPrevented` de la touche : c'est la seule chose que l'atelier ne faisait pas.

- **LA FLECHE DU HAUT REPREND LES COMMANDES, ET C'EST LE SERVEUR QUI LES A GARDEES**
  (`termHistNote` / `termHistVa`, 16 novembre 2026). Antoine, le meme jour : « appuyer
  sur fleche du haut dans le terminal doit permettre de reprendre les prompts
  precedents ». La page ne tient aucune liste a part : le **journal du terminal** (400
  messages cote serveur) porte deja chaque commande lancee, sous sa ligne `start`. On la
  ramasse en la rejouant — ce que la page fait de toute facon pour peindre la sortie.
  Trois proprietes qu'une liste tenue dans la page n'aurait pas eues : elle **survit au
  rechargement** (c'est la meme qu'avant de quitter, alors qu'on recharge des qu'un agent
  touche au code), elle appartient a l'**onglet** qu'on regarde (chaque terminal a son
  dossier, donc ses commandes — d'ou la remise a zero dans `termVa`, le journal du
  nouveau la reconstruisant aussitot), et elle contient ce qui a ete lance **d'ailleurs**
  dans le meme terminal : la fenetre de l'app partage le terminal `1`, ce qu'on y a tape
  se reprend ici. Deux details de confort, tous deux volés a bash : le **brouillon en
  cours est garde** (redescendre le rend, au lieu d'un champ vide) et le curseur se pose
  **en fin de ligne**, une ligne reprise se corrigeant par la fin neuf fois sur dix.
  Deux fois la meme commande a la suite ne compte qu'une — on relance `make` dix fois.
  Un piege : le journal peut **retrecir** (le serveur n'en garde que 400), auquel cas
  `termTire` rejoue tout ; l'historique se vide alors avec `TERM_VU`, sinon chaque
  commande y entrerait une seconde fois. Controles 258 a 262 de `test/code.js`.

- **LE DOSSIER COURANT NE BOUGE PAS AU RECHARGEMENT** (`termVaAuProjet`, 16 novembre
  2026). Antoine : « recharger la page reset le cwd du terminal, alors que le terminal
  doit rester le meme lors d'un rechargement ». Le dossier courant vit **cote serveur**
  (`sh.cwd`) : il n'avait aucune raison de bouger, c'est la **page** qui le defaisait.
  `ouvreProjet` finissait par un `cd` **force** vers la racine du chantier, et rouvrir
  le dernier chantier au demarrage (`cd_chantier`) est un `ouvreProjet` : on descendait
  dans `src/`, on rechargeait — ce qu'on fait des qu'un agent touche au code — et on se
  retrouvait a la racine. La variante qui force est **supprimee**, il n'en reste qu'une :
  on ne ramene au projet que si le terminal en est **sorti**. Cette seule regle suffit
  aux deux besoins — changer de chantier fait bien partir le terminal vers le nouveau
  (son dossier appartient a l'ancien, donc il est dehors), et rechargement, ouverture du
  panneau et retour sur le meme projet ne touchent a rien. L'onglet affiche, lui, etait
  deja range dans `cd_term` et relu au demarrage : on revient dans le terminal ou l'on
  travaillait, pas sur le premier.
  Controles 263 a 265 de `test/code.js`, et le 264 ne vaut que parce qu'il **simule un
  vrai rechargement** : rouvrir le projet DEJA ouvert ne prouve rien, `ouvreProjet` sort
  aussitot quand le chantier ne change pas — il faut vider l'atelier avant de le rouvrir,
  comme au demarrage. Verifie dans les deux sens : le controle echoue sur la page d'avant.

- **L'arbre de l'atelier est une COPIE de celui de l'app.** C'est demande : il doit s'y
  ressembler au pixel. Une correction faite d'un seul cote fait echouer `test/code.js` —
  recopie le bloc `ARBRE-COPIE` d'`index.html` dans `code.html`, ne corrige pas le test.

- **GAMING — LE LANCEUR, SIXIEME UNIVERS** (26 novembre 2026 ; `public/jeux.html`,
  bloc GAMING de `server.js` et d'`index.html`, controles 84a-84j de `test/ui.js`).
  **LE SEUL VRAI PLEIN ECRAN DE L'APP.** Il a d'abord ete une fenetre 98 % comme les
  autres ; Antoine le retire le jour meme — « je veux que l'application soit vraiment
  fullscreen ». Une console de salon ne se regarde pas dans un cadre pose sur un fond
  d'ecran, et sa barre de titre comme sa poignee ne servaient a rien : on n'y vise
  qu'a la manette. Il n'a donc plus ni `.fenetre`, ni `.titre`, ni `.grip`, ni entree
  dans **`FENETRES`** (sans elle `fenetrePose` sort des la premiere ligne — c'est
  voulu), et il sort des trois listes qui enumerent les fenetres (`fenetreRepose`,
  `rendFenetre`, `majLisere`). Deux consequences qui ne se devinent pas :
  le reveil du cadre a ete **extrait** de `fenetreMontre` (`cadreReveille`) — un iframe
  qui a passe des minutes en `display:none` revient cale a gauche, et ca n'a rien a
  voir avec le fait d'etre une fenetre ; et la bande noire du haut (`#fenHaut`, z 40,
  qui peint la reserve de l'encoche) **s'efface** tant qu'il est la (`body.jeuxplein`),
  sinon « plein ecran » s'arreterait a vingt pixels du bord. Il vit a **z 22**, celui
  de `#home.plein` : par-dessus les apps (20), mais SOUS le bandeau des espaces (25/26)
  et la console (30) — un lanceur qui couvrirait `tab` rendrait les espaces
  injoignables.
  **SA CROIX DEFAIT SON ENTREE.** `showJeux(false)` seul rend la fenetre des agents,
  quel que soit l'univers d'ou l'on venait : on ouvrait Gaming depuis le carnet et l'on
  retombait sur les agents. L'entree note donc ce qu'elle recouvre (`JEUX_DEPUIS`,
  pose par `universVu()`) et `fermerJeux` rouvre celui-la. « agents » n'a pas de porte
  a lui : fermer tout le reste suffit, c'est le cas par defaut. Trois chemins mènent a
  cette sortie — la croix du bandeau, **B** a la manette, **echap** — et B referme
  d'abord une modale si elle est ouverte : c'est le bouton retour de toutes les
  consoles, lui donner un autre role serait le seul reflexe a desapprendre de cet
  ecran.
  **LE DESSIN VIENT DE CORTEX** (capture donnee le meme jour), et ce qu'on lui prend
  est precis : fond en degrade plein cadre, **pas de carte autour des tuiles — l'icone
  EST la tuile** (150 px, en dessous une icone d'app cesse d'etre reconnaissable a deux
  metres), titres de section en gras blanc, **la section qu'on ne vise pas s'efface**,
  et **le nom ne s'affiche que sous la tuile visee**. Ce dernier point n'est pas une
  economie de place : une grille ou chaque case porte son nom se lit mot a mot, alors
  qu'on reconnait une icone sans lire — le nom n'est la que pour lever le doute sur
  celle qu'on vise. Sa hauteur est **reservee** (22 px, `opacity` et non `display`),
  sans quoi la rangee du dessous sautait a chaque deplacement du viseur.
  **ET LE VISEUR SE DEPLACE PAR LA GEOMETRIE** (`viseVers`), pas par un nombre de
  colonnes : les deux sections n'ont ni la meme largeur ni le meme nombre de tuiles par
  rangee, et compter les cases faisait sauter le viseur en diagonale des qu'on passait
  de l'une a l'autre. On prend la tuile la plus proche DANS la direction demandee, en
  penalisant l'ecart lateral (x3) — c'est ce que fait un menu de console, et c'est pour
  ca qu'on n'y pense jamais.
  Il porte deux familles de tuiles qui n'ont rien en commun :
  **les jeux d'ici** (les echecs, PolyTrack, Emerald Pasta) s'ouvrent **en plein ecran
  dans la page du lanceur**, et non dans la console (`ARCADE`, `joue`, `quitteJeu` dans
  `jeux.html`). Ils y sont passes une demi-journee — la tuile envoyait `jeux-cartouche`
  et `arcOuvreCartouche` montrait l'arcade —, puis Antoine a tranche : « les applis
  arcade doivent s'ouvrir en full screen directement dans l'app gaming, avec juste une
  croix pour retourner au launcher ». La console est une fenetre d'un neuvieme d'ecran
  qu'on deplace a la poignee : elle est faite pour jouer **a cote**, pas pour jouer.
  Rien n'est duplique — c'est la MEME page (`/jeu/echecs/`, `/poly/?son=1&v=0`,
  `/jeu/pasta/`), seulement encadree ailleurs — et les trois fonctions de l'ancien
  chemin sont parties avec leur message, cote app comme cote console.
  Trois choses que ce cadre doit faire, et qui ne se devinent pas : **prendre le
  clavier** (`focus` a l'ouverture ET a l'`onload` — un jeu est un document a part, une
  touche qui n'entre pas dans son cadre n'existe pas pour lui, c'est le piege de
  `polyFocus` repose a l'identique) ; **arreter la sonde de manette** du lanceur, qui
  lit la MEME manette — sans quoi le B presse en jouant refermerait le jeu ; et **vider
  le cadre en sortant** (`about:blank`) au lieu de le cacher, une page cachee continuant
  de tourner.
  **MOINS + PLUS FERMENT, QUOI QU'ON REGARDE** (26 novembre) : le jeu s'il y en a un,
  l'univers sinon — c'est `ferme()` qui descend les couches, la combinaison n'a pas a
  savoir ou l'on est. Dans la disposition standard des manettes, 8 est « moins » et 9
  « plus » ; ensemble, et ensemble seulement : personne ne les presse par accident en
  jouant, et aucun jeu ne s'en sert. C'est la combinaison de sortie des consoles.
  Consequence sur la regle d'au-dessus, et il faut la tenir : **la sonde tourne pendant
  la partie**, sinon plus personne n'entendrait la combinaison — mais `padSonde` n'y
  regarde QUE cette paire, ni viseur, ni A, ni B. Le jeu garde tout le reste.
  **LES FLECHES DU CLAVIER MARCHENT PARCE QUE LE CADRE A LE FOCUS** (27 novembre).
  Antoine : « les fleches gauche et droite doivent fonctionner sur l'app gaming pour
  changer entre les options, comme avec la manette ». Elles etaient ecrites depuis le
  premier jour (`viseVers`, meme route que la manette) et ne faisaient rien : les
  touches du lanceur vivent dans SA page, et tant que le focus reste dans la page mere,
  c'est **l'app des agents** — dessous, invisible sous un plein ecran — qui les lit et
  qui deplace une selection que personne ne voit. Deux gestes, et ce sont ceux de la
  console (`arcClavier`) et de PolyTrack (`polyFocus`), reposes a l'identique :
  `jeuxClavier(true)` pose le focus sur le cadre **a l'ouverture ET au `onload`** — au
  premier passage la page n'existe pas encore quand on le demande —, et `false` le
  rend (`blur` + `window.focus()`), sans quoi les fleches restaient dans un cadre devenu
  invisible. La page mere, elle, **sort de son `keydown`** tant que `JEUX_ON` : il
  suffit d'avoir tape ailleurs une fois pour que le focus revienne a elle, et ses
  fleches n'ont rien a faire sous un ecran qui en couvre un autre.
  Troisieme endroit, moins evident : en refermant un JEU, le focus etait reste dans le
  cadre du jeu (`c.focus()`) — `quitteJeu` le rend donc au lanceur. Mesure dans un vrai
  navigateur : a l'ouverture `document.activeElement` vaut `jeuxFrame`, droite puis
  gauche ramenent sur la meme tuile, la fleche de la page mere ne bouge plus `CURRENT`,
  et apres un jeu referme les fleches deplacent encore le viseur.
  **... ET CE QUI N'EST PAS A LUI REMONTE A LA MERE** (27 novembre, le defaut d'apres).
  Antoine : « des que j'appuie sur tab et sur les fleches ca fait n'importe quoi, la
  roulette ne s'affiche pas et les fleches ne marchent plus ». Les deux moities se
  suivent. Depuis que le cadre prend le clavier, la page mere ne recoit plus rien — or
  **`tab` n'est pas a lui** (c'est le bandeau des espaces) et le pilotage de la
  roulette au clavier n'existe QUE dans `index.html` (`ouvreArcClavier` n'est exposee
  que si `!DANS_CADRE`). Tab ne faisait donc rien du tout. Et quand la roulette finit
  par s'ouvrir, **les fleches ne sont plus a lui non plus** : elles la parcourent.
  Le lanceur emprunte donc le pont du carnet, a l'identique : `A_LA_MERE` (tab) toujours,
  `AU_BANDEAU` (fleches, entree, echap, chiffres) **quand la roulette est ouverte** —
  et il sait qu'elle l'est parce que `ditBandeau` le lui dit (`{pd:'wsbar'}`), comme au
  carnet et a l'atelier.
  Le routage de ces touches etait ecrit **deux fois a l'identique** (carnet, atelier) et
  le lanceur en demandait une troisieme copie : il vit maintenant dans
  **`toucheRoulette(k)`**, qui rend `true` quand elle a pris la touche — chaque univers
  garde ainsi ses raccourcis a lui (`n`, `c`, `m`) et ne lui laisse que ce qui
  appartient a la roulette.
  **ET LE PONT SE TRAVERSE DANS LES DEUX SENS** (meme jour, le defaut d'apres : « la
  roulette s'affiche mais les fleches n'y fonctionnent pas, et si j'annule et que je
  reviens, les fleches ne marchent plus »). Deux causes, independantes, et chacune
  suffisait.
  (1) **Le drapeau restait a « ouverte ».** La page mere l'annoncait depuis les
  enveloppes de `ouvreArcClavier` / `fermeArcClavier` — or la roulette se ferme AUSSI
  par des chemins qui ne passent pas par elles : un clic sur le voile, un clic sur un
  cran. Le cadre croyait donc la roulette encore la et lui renvoyait toutes ses fleches,
  a jamais. C'est `apps.js` qui le dit maintenant, **a la source**
  (`ditAuxCadres`, dans `ouvreClavier` et `fermeClavier`) : d'ou que vienne la
  fermeture, tous les cadres l'apprennent.
  (2) **Le focus revient a la page mere des qu'on y tape**, et la roulette se clique.
  Les fleches tombaient alors dans le `return` muet pose la veille. La page mere ne se
  tait plus : elle essaie la roulette, puis **fait suivre la touche au cadre**
  (`{pd:'touche'}`) — plus rien ne se perd, ou que soit le focus. Cote lanceur, la
  logique du clavier est passee dans `toucheJeux(k, deLaMere)`, appelee par le `keydown`
  ET par le message ; `deLaMere` evite l'aller-retour.
  Mesure dans un vrai navigateur, les deux sens : tab DEPUIS le cadre ouvre la roulette
  sur « Gaming — ici », deux fleches haut la menent au Carnet, entree y va et ferme
  Gaming ; tab et fleches tapes DANS LA MERE font la meme chose ; la roulette fermee par
  son voile rend bien les fleches au lanceur ; et apres un aller-retour Gaming -> Carnet
  -> Gaming, la fleche redeplace le viseur.
  Attention en mesurant : `postMessage` est **asynchrone** — lire `VISE` dans la meme
  expression que la touche rend l'etat d'AVANT, et l'on croit que rien ne bouge (c'est
  ce qui a fait conclure a tort « la fleche ne passe pas »). 250 ms d'attente suffisent. Attention en mesurant : l'etiquette de la roulette se redessine en differe, et
  `rAF` ne tourne pas dans le navigateur des bancs — sans 250 ms d'attente on lit
  l'etat d'AVANT la touche et l'on croit que rien ne bouge (voir `docs/bancs.md`).
  **ET LA MEME COMBINAISON RAMENE** (27 novembre). Antoine : « quand je pars de l'app
  gaming avec + et -, je n'arrive plus a y retourner en utilisant les boutons de la
  manette ». `gamepadconnected` ne part qu'UNE FOIS, a la premiere pression apres le
  branchement : sorti du lanceur, la manette est toujours branchee, donc plus aucun
  evenement et plus aucune porte — l'API des manettes se LIT, elle ne previent de rien.
  La page mere guette donc (`padVeilleTic`, un tic a **120 ms** et seulement si une
  manette est branchee : un `rAF` permanent y garderait l'ecran reveille pour rien, et
  une combinaison tenue par un pouce dure dix fois ca). Et c'est bien **la combinaison
  de sortie** qui ramene, pas « n'importe quel bouton » : celui-la reposerait le lanceur
  par-dessus ce qu'on regarde des qu'une manette traine branchee, c'est-a-dire qu'on ne
  pourrait plus en sortir.
  **Le va-et-vient tient a deux amorces, et sans elles il boucle.** (1) En sortant,
  `fermerJeux` marque la combinaison comme **deja vue** (`PAD_SORTIE_PREC = true`) :
  le cadre la lit a son premier `rAF` (16 ms) et ferme, la veille la decouvrirait a son
  tic suivant — pouce toujours dessus, Gaming plus a l'ecran — et la prendrait pour un
  nouvel appui. (2) En revenant, `padDepart` **amorce `PAD_PREC` sur l'etat courant** de
  la manette (`padEtatDe`) au lieu d'un etat vide : on arrive precisement parce qu'on
  presse moins + plus, et partir de zero revenait a ressortir dans la foulee.
  Mesure de bout en bout dans un vrai navigateur, manette simulee partagee par les deux
  documents : la combinaison ferme Gaming et rend le carnet ; le MEME appui ne rouvre
  rien ; relache puis represse, il ramene ; et le cadre revient avec `PAD_PREC.sortie`
  deja vrai. Controles 86a-86i de `test/ui.js`.
  **ET `VU` COUPE POUR DE BON.** Une fois l'univers quitte, la page du lanceur vit
  toujours : la page mere ne fait que la CACHER, son `visibilityState` ne bouge pas et
  aucun evenement ne part. Une manette continuait donc d'y etre lue derriere le carnet —
  et le A y lancait des jeux que personne ne regardait. `showJeux` lui dit desormais
  qu'elle est a l'ecran ou non (`{pd:'jeux-visible'}`), et `padDoitTourner` l'exige.
  Verifie dans un vrai navigateur avec une fausse manette (`pads` remplace) : en jeu, A
  et la croix directionnelle ne font RIEN, moins+plus ferme le jeu ; sur le lanceur, la
  meme combinaison ferme l'univers et rend le carnet d'ou l'on venait ; et `VU` suit
  l'univers (true, false en le quittant, true en y revenant).
  **ET L'ARRET DE LA SONDE SE RELIT AVANT CHAQUE REARMEMENT**, pas seulement au depart
  (`padDoitTourner`, corrige le 26 novembre). `joue()` appelle bien `padStop()`, mais
  quand c'est le **A de la manette** qui a ouvert le jeu, on est DANS `padSonde` : elle
  reprend la main juste apres le clic et reposait un `requestAnimationFrame`
  par-dessus l'arret. Un jeu lance a la manette laissait donc le lanceur lire la meme
  manette que lui — et le B du jeu le refermait. Lance au DOIGT le meme code s'arretait
  proprement : c'est ce qui rendait le defaut intermittent, et introuvable en lisant
  `joue()`. La condition est maintenant ECRITE UNE FOIS et lue aux deux endroits qui
  decident.
  **LA CROIX DU JEU EST EN HAUT A GAUCHE, celle du lanceur en haut a droite.** Deux
  croix au meme endroit ne diraient pas la meme chose selon la couche, et c'est un
  bouton qu'on tape sans regarder ; a gauche aussi parce que les jeux posent leurs
  propres commandes a droite. La croix du jeu rend le lanceur, celle du lanceur rend
  l'univers d'avant : `ferme()` descend les couches dans l'ordre (modale, jeu,
  univers).
  **LE JEU EST PLEIN ECRAN MAIS PAS BORD A BORD** (26 novembre) : 22 px de marge tout
  autour, parce qu'un bouton pose au ras du bord se dispute le doigt avec les gestes du
  systeme et qu'un angle de dalle arrondi en mange la moitie. Et ce qu'on voit dans
  cette marge est **le fond du lanceur lui-meme** : `#jJeu` est transparent, le reste du
  lanceur est cache (`body.enjeu`), et c'est `#jFond` — meme boite, `fixed inset:0` —
  qu'on apercoit dessous. Pas une copie du degrade : l'original, donc aucune derive
  possible entre les deux ecrans.
  Un piege de CSS a payer une fois : **un element REMPLACE pose en absolu avec `left`
  ET `right` mais `width:auto` ne s'etire pas**, il prend sa taille INTRINSEQUE — 300 x
  150 pour un `iframe`. Mesure au banc : 22 px de marge a gauche et **578** a droite sur
  un ecran de 900. La marge est donc portee par une **boite** ordinaire (`#jJeuBoite`),
  que le cadre remplit en 100 %.
  `?jeu=<id>` ouvre directement un jeu : l'app ne s'en sert pas, mais c'est par la qu'on
  PHOTOGRAPHIE cet ecran — un navigateur d'essai charge une adresse, il ne tape pas sur
  une tuile.
  **LE LANCEMENT DURE UNE DEMI-SECONDE** (26 novembre) : les tuiles s'effacent et la
  fenetre GRANDIT depuis celle qu'on vient de taper. Trois points.
  **Deux classes, pas une** : `part` fait le fondu — il faut que les tuiles soient
  encore LA pour qu'on les voie partir —, et `enjeu` ne les retire du flux qu'a 300 ms.
  Les poser ensemble revient a escamoter l'ecran d'un coup, c'est-a-dire a n'avoir
  aucune animation.
  **La fenetre n'est pas deplacee, elle part petite** : `transformDepuis` rend la
  transformation qui la ramene sur la tuile, et on la laisse revenir a `none`. Une
  seule etape au lieu de deux positions a tenir d'accord. La boite est mesuree APRES
  `.on` — avant, elle est en `display:none` et ne mesure rien.
  **La fermeture est le meme chemin a l'envers** (26 novembre, dans la foulee) : la
  fenetre retourne se poser sur sa tuile pendant que les tuiles reviennent en fondu.
  Meme duree, meme `transformDepuis` — on n'echange que les deux images-cles, et la
  tuile de depart est retenue a l'ouverture (`JEU_TUILE`). Trois precautions : le cadre
  n'est vide qu'a la FIN (sinon on regarde une boite noire retrecir au lieu du jeu),
  `enjeu` et `part` sont retires AU DEBUT (les tuiles doivent etre la, et revenir,
  pendant que la fenetre part), et une fermeture en vol se souvient d'elle-meme
  (`JEU_FERMETURE`) — sans quoi un second B dans la demi-seconde ne trouvait plus de jeu
  ouvert et fermait l'univers entier.
  **Et la fonction est pure, a dessein** : les bancs navigateur tournent en
  `--force-prefers-reduced-motion` **et** sous `chrome-headless-shell`, ou
  `requestAnimationFrame` ne s'execute jamais — une animation ne progresse donc pas
  d'un pixel et ne se photographie pas (mesure : la boite rend sa taille FINALE a
  170 ms). Ce qui se verifie, c'est l'objet d'animation (500 ms, la bonne
  transformation de depart) et le calcul, pas le rendu ;
  **les apps de l'iPad** ne peuvent qu'etre LANCEES, jamais affichees — aucune API
  n'encadre ni ne streame une app iOS.
  **LES LOGOS DES JEUX D'ICI SONT DESSINES, PAS TROUVES** (`public/logos/`, servis par
  `/logos/<nom>.png`) : des traces blancs sur fond transparent, rendus en PNG 512 a
  partir de SVG par chrome headless (`--default-background-color=00000000`). Deux
  lecons de la premiere fournee, qui ont coute une passe chacune : un **trace de piste**
  blanc ne se lit pas (il fait un « S » — c'est un damier qu'il faut pour dire
  « course »), et une fourchette **superposee** a sa spirale de spaghettis fusionne avec
  elle en un oeil, les deux etant blanches : on les separe. La spirale elle-meme est
  **calculee** (Archimede, en python) — tracee a la main en bezier elle fait toujours un
  escargot. Dans la tuile, un logo ne se pose pas comme une icone d'App Store : `.ico
  .logo img` est en `contain` a 56 %, la ou une icone d'app est en `cover` plein cadre.
  Une **illustration** prend donc le second reglage, pas le premier — d'ou le drapeau
  `art` dans `ARCADE` : une illustration rognee par `contain` flotterait dans du vide,
  un trace blanc etire par `cover` serait coupe. Les trois jeux d'ici en portent une
  depuis le 26 novembre : le Rayquaza d'Emerald et une photo de F1 donnees par Antoine,
  et pour les echecs **le plateau du jeu lui-meme**, tire de sa propre page par
  `bin/clic.js` (on traverse le menu, on lit la boite de `#ecPlateau`, on capture, on
  recadre — voir `docs/bancs.md`). Une icone qui montre le jeu dit ce qu'on va trouver
  mieux qu'un symbole.
  Consequence immediate, et elle se voit : **l'anneau du viseur a recu un lisere sombre
  derriere lui**. Blanc sur une illustration sombre il se detachait tout seul ; blanc
  sur un plateau d'echecs, il n'existe plus.
  **ET UNE IMAGE PARTAGEE DEPUIS L'IPAD PEUT ARRIVER ENTIEREMENT NOIRE.** Deux des
  trois icones envoyees ce jour-la ne portaient **aucun** pixel non noir (verifie :
  extrema `(0,0)` sur les trois canaux, 0/90000 et 0/40000). La cause probable est un
  trace **sombre sur fond transparent** aplati sur du noir en route — et il n'y a rien a
  recuperer, l'information n'existe plus dans le fichier. Le reflexe a avoir avant de
  chercher dans le code : ouvrir l'image et compter ses pixels.
  Quatre choses a ne pas defaire.
  **ON NE RECOIT PAS DE PARTAGE, ON RECOIT UN LIEN COLLE.** C'est la moitie de la
  methode Razer Cortex qu'iOS ne prete pas a une page : il n'y a pas de Web Share
  Target dans Safari, ni pour une app posee sur l'ecran d'accueil. Antoine colle donc
  le lien App Store (`Partager l'app` -> `Copier`) et `jeuxAjoute` en tire le nom,
  l'editeur, le `bundleId` et l'icone 512 par `itunes.apple.com/lookup` — sans compte
  ni cle. Le `country` compte : une app absente du magasin **francais** rend un
  resultat VIDE avec un 200 bien poli, et l'on croirait le lien faux ; on retombe sur
  `us`. L'icone est **rapatriee** (`jeuxOctets`, servie par `/api/jeux/icone/<id>.png`)
  et non pointee chez `mzstatic` : l'app sert sous notre origine, l'iPad n'a pas a
  joindre le CDN d'Apple pour qu'une grille s'affiche.
  **LE DEFAUT EST UN RACCOURCI, PAS UN SCHEMA.** Lancer une app depuis une autre n'a
  qu'une porte sur iOS : le schema d'URL de l'app visee. Aucune API ne lance par
  identifiant de paquet, aucune ne liste ce qui est installe — c'est exactement
  pourquoi le catalogue de Razer est cure a la main, c'est leur base de schemas. La
  plupart des jeux n'en publient aucun (Art of Rally, `com.noodlecake.artofrally`, n'en
  a pas de documente), d'ou `shortcuts://run-shortcut?name=...` : l'action « Ouvrir
  l'app » de Raccourcis marche pour n'importe quelle app installee, sans rien savoir
  d'elle. Le champ `scheme` reste pour le jour ou l'on en connait un, et il passe
  devant. **Jamais de `x-success`** sur cet appel : il part quand le raccourci a FINI,
  c'est-a-dire juste apres l'ouverture du jeu, et ramenerait Headmaster par-dessus
  l'app qu'on vient de lancer.
  **ET LE RETOUR N'EST ASSURE PAR RIEN** (mesure le 26 novembre 2026 ; le contraire
  avait ete ecrit ici le jour de la pose, et c'etait faux). Une app qui en ouvre une
  autre fait poser par iOS la pastille « < <nom> » en haut a gauche ; une app **web**
  d'ecran d'accueil, non. L'essai qui tranche a ete fait en schema **direct**
  (`music://` dans le champ d'une tuile, donc sans aucun detour par Raccourcis) :
  Musique s'ouvre, aucune pastille — ce n'est donc ni le saut par Raccourcis, ni le
  `name` du manifeste. Une fois le jeu lance, **rien de nous n'est a l'ecran** : il n'y
  a aucun endroit ou poser un bouton retour.
  **ET RACCOURCIS NE SAIT PAS NOUS OUVRIR NON PLUS** (meme jour, la piste suivante et
  elle est fermee) : une app web d'ecran d'accueil **ne figure pas** dans la liste de
  l'action « Ouvrir l'app ». Aucun raccourci ne peut donc ramener ici, ni depuis le
  Centre de controle, ni d'ailleurs — et « Ouvrir URL » ne vaut rien pour ca : iOS ne
  capture pas les liens pour les apps web, l'adresse s'ouvrirait dans Safari, pas dans
  l'app installee. Le retour est le **geste systeme**, et il n'y a rien d'autre :
  glisser depuis le bas, ou quatre doigts vers la droite pour l'app precedente. Ne pas
  rouvrir ce chantier : les trois portes (pastille, raccourci, lien) ont ete essayees
  et mesurees le meme jour.
  **C'EST LA PAGE MERE QUI POSE L'ADRESSE, PAS LE CADRE** (`jeuxMessage`, sur
  `jeux-lance`). Un `shortcuts://` ouvre une demande systeme, et Safari la refuse selon
  le contexte quand elle vient d'un iframe. Rien n'est risque : une affectation de
  `location` sur un schema qu'iOS ne connait pas ne fait RIEN, la page reste ou elle
  est.
  **LA MANETTE AMENE ICI, ET LE VERROU N'EST PAS « LA CONSOLE EST-ELLE OUVERTE ».**
  Le navigateur ne voit une manette qu'au PREMIER APPUI sur un de ses boutons
  (`getGamepads()` ne rend que des trous avant), et cet appui est le bon signal : on
  vient de la prendre en main. Reste a savoir a qui elle appartient. La console est
  ouverte le plus souvent — son etat est memorise, elle passe des journees a l'ecran
  posee sur son rayon —, donc s'en servir comme verrou aurait eteint la bascule pour de
  bon (mesure : `jeuxManette()` rendait `false` des le chargement). Ce qui dit qu'un jeu
  tourne, c'est qu'on lui a DONNE LE CLAVIER (`ARCADE_CLAV`) : dans cet etat les touches
  jouent, une manette aussi. `jeuxManette` est declaree et rend ce qu'elle a fait — un
  `addEventListener('gamepadconnected')` ne s'appelle pas depuis un faux DOM.
  **ET LE FAUX DOM VEUT SES DEUX IDS.** `#jeux` et `#jeuxFrame` sont ajoutes a la liste
  `byId` de `test/ui.js` : un id absent de cette liste rend un noeud NEUF a chaque
  `querySelector`, donc le code ecrit sa `src` et sa place dans une copie que le
  controle ne relit jamais (84a et 84c, vus KO avant l'ajout). Dans la foulee, `jeux` a
  ete ajoute a **`FENETRES`** d'`index.html` : sans son entree, `fenetrePose` sort des
  la premiere ligne et la fenetre n'a aucune place a elle.

- **L'ARC — CHANGER D'UNIVERS AU POUCE, DEPUIS N'IMPORTE LEQUEL** (`public/apps.js`,
  route `/apps.js`, banc `test/arc.js`). Un doigt tenu **0,7 s** dans une bande
  **invisible** du bord droit (1/8 de la largeur, 1/3 de la hauteur, centree) ouvre un
  demi-cercle d'icones ; l'univers courant y est **a hauteur du doigt**, on glisse
  verticalement sans lever, on relache, on y est. Glisser vers le **centre** abandonne
  (`horsjeu`) — on ne continue que tant que le doigt est dans la bande —, et il n'y a
  **pas de boucle** : on bute sur le premier et sur le dernier.
  Cinq choses a ne pas defaire.
  **Le fichier est charge par TOUTES les pages, et c'est la raison d'etre du geste.**
  Les univers sont des documents distincts (`index.html`, et dans ses iframes
  `code.html`, `notes.html`, `home.html` et `agenda.html`) : un calque pose dans la page mere ne recoit RIEN tant
  qu'un cadre couvre l'ecran, les evenements d'un iframe ne remontant pas. Chaque
  document ecoute donc pour lui-meme, et celui qui n'est pas la page mere passe la
  consigne par `postMessage`. C'est le controle 26-29 du banc, et c'est le seul chemin
  qui casse en silence : sans lui l'arc ne marcherait que depuis les agents.
  **L'univers courant se LIT A L'ADRESSE du document** qui a recu le doigt — pas dans un
  etat partage entre les cadres : un iframe affiche couvre l'ecran, donc le doigt tombe
  forcement dans la page de l'univers qu'on regarde. Rien a synchroniser.
  **Aucune des apps n'est modifiee** : la bascule emprunte les portes qui existent deja
  (`showCode`, `showNotes`, `toggleNotes`, toutes globales parce que declarees en
  `function`) et lit la visibilite de `#code` / `#notes` pour savoir ou l'on est. Les
  trois pages n'ont qu'une balise `<script>` de plus.
  **Les crans sont a pas VERTICAL constant (52 px), et c'est leur ABSCISSE qui suit le
  cercle.** Les poser tous les deux sur l'arc donne des ecarts verticaux de 49, 41 puis
  25 px : le meme centimetre de doigt ne vaudrait plus le meme cran, et viser
  deviendrait un jeu d'adresse. Le demi-cercle reste pourtant vrai a l'oeil — c'est le
  controle 11-14.
  **Le stylet n'ouvre jamais l'arc** (`pointerType === 'pen'`) : dans le carnet, seul le
  stylo dessine (`outilPour` rend `null` pour tout le reste), donc un doigt tenu dans la
  bande ne coute rien, mais une mine qui ouvrirait un menu couperait un trait. C'est
  aussi pourquoi on a renonce a un calque capteur dans la page mere : il aurait avale la
  bande entiere du carnet, stylet compris.
  Le `touchmove` qui retient le defilement est **branche en permanence** et sort
  sur une comparaison : Safari decide du caractere passif a la premiere pose, un
  ecouteur ajoute au moment du geste n'est pas vu (meme piege que `brancheGestes`).
  **Deux defauts payes le 16 octobre 2026, le jour meme de la pose.**
  La balise, posee automatiquement « avant le premier `<script>` », a atterri dans
  `notes.html` **au milieu d'un commentaire** — la premiere occurrence du mot y etait du
  texte explicatif. La page se chargeait sans rien dire et l'arc ne marchait simplement
  pas dans le carnet ; aucun controle ne pouvait le voir, le banc ne chargeant que la
  page mere. `test/arc.js` verifie donc maintenant, AVANT de lancer le navigateur, que
  la balise des trois pages n'est pas commentee — un `grep` ne suffit pas.
  Et le calque etait laisse **en permanence dans la page** a `opacity:0` avec
  `contain:strict` : sur Safari cela donne une couche de composition qui **se voyait**,
  une bande sombre a l'endroit meme de la zone, qui doit etre invisible. Au repos il est
  donc en `display:none` — rien n'est peint du tout —, `contain` a disparu, et le fondu
  passe par une classe `la` posee avant `on` (au `setTimeout` suivant, pas au `rAF` :
  il ne tourne pas dans le navigateur des bancs).
  Enfin **l'appui long selectionnait du texte** : iOS decide de la selection vers
  **500 ms**, donc AVANT notre seconde — l'arc s'ouvrait sur un mot surligne, avec la
  loupe de Safari par-dessus. La parade est posee **des le `pointerdown`**, pas a
  l'ouverture (a 1 s il est deja trop tard) : classe `pdnosel` sur `<html>`
  (`user-select` et `-webkit-touch-callout` a `none`), `selectstart` refuse tant que le
  doigt est pose, et la selection defaite a l'ouverture au cas ou — la regle CSS
  n'annule pas une selection deja faite. Tout est retire au relachement : hors du
  geste, la page se selectionne normalement.
  **MONTRER OU CACHER LA CONSOLE — POUSSER A DROITE, REVENIR A GAUCHE**
  (4 novembre 2026). L'arcade n'est pas un univers : on ne s'y rend pas, on
  l'affiche par-dessus celui qu'on regarde. Elle a donc le second axe de la
  roulette. Le doigt deja pose **pousse vers le bord droit** (`POUSSE`, 22 px) : la
  voie s'ouvre, les pastilles des univers s'effacent derriere (`#pdArc.voie`) et un
  **interrupteur** entre par la droite, a hauteur du doigt. Au bout a droite il dit
  « montrer », **recule de `RECUL`** (40 px) il dit « cacher » — la position du
  bouton EST l'etat —, et **au-dela de `SORTIE`** (84 px) on quitte la voie : les
  univers reviennent. Lacher applique ce que l'interrupteur montre. Au clavier,
  **fleche droite** ouvre la voie sur « montrer », **gauche** ramene sur « cacher »
  puis, une pression de plus, sort de la voie ; **entree** applique.

  Cinq choses a ne pas defaire.

  **LES SEUILS SONT PRIS SUR LE POINT DE DEPART DU DOIGT, PAS SUR LE BORD DE
  L'ECRAN.** La premiere version armait la voie « a moins de 18 px du bord » : or la
  bande ne fait qu'un **huitieme de la largeur** — 52 px sur un telephone —, donc ce
  seuil tombe DEDANS. Le pouce qui ouvre la roulette au ras du bord, c'est-a-dire le
  geste normal, se retrouvait dans la voie a l'instant ou elle apparaissait, et
  **plus aucun univers ne pouvait etre choisi**. Au banc cela se lisait « on vise
  l atelier : cran 1 » — le cran de depart, jamais quitte. On exige donc un vrai
  mouvement vers la droite (`dx > 6`), avec un plafond pour que le seuil reste sur
  l'ecran.

  **DANS LA VOIE, ON N'EST JAMAIS « HORS JEU ».** La position « cacher » est a
  gauche de l'entree de la voie et, sur un telephone, tombe juste au-dela du bord de
  la bande : reculer pour cacher la console mettait le geste `horsjeu`, et lacher
  n'appliquait rien. `SORTIE` est la seule porte par laquelle on revient aux
  univers.

  **ON DIT MONTRER OU CACHER, JAMAIS « BASCULER ».** `arcMontre()` sans argument
  inverse ce qu'il trouve ; l'interrupteur, lui, a affiche un etat precis pendant
  tout le glissement et doit obtenir **celui-la**. La consigne porte donc l'etat
  (`va('arcade', on)` → `appliqueIci(id, on)` → `arcMontre(!!on)`), et taper
  l'interrupteur **applique ce qui est ecrit** au lieu de l'inverser — l'inverser
  donnait l'action contraire de celle qu'on lisait.

  **MONTREE, ELLE EST PAR-DESSUS L'APP ACTIVE — TOUJOURS** (4 novembre 2026). La
  pile avait deux etats : taper une app faisait passer la console derriere
  (`appDevant`, z 15), la retaper la ramenait (`arcDevant`, z 30). L'intention etait
  bonne — on repose la manette, on va lire un agent, et la console reste plantee
  par-dessus le flux — mais a l'usage c'est l'autre moitie qui gene : on l'allume
  depuis la roulette POUR LA VOIR, on tape dans l'app d'a cote, et elle disparait
  sous une fenetre de 98 %. Antoine : « si l'arcade est activee elle doit etre
  toujours par-dessus l'app active meme si je clique sur l'app. » La pile n'a donc
  plus qu'une regle : **montree, elle est devant ; cachee, elle n'est pas la**. Pour
  la ranger, on la cache — c'est le glissement vers la gauche, et il remplace
  l'ancien « passer derriere ». `ARC_DEVANT` et `ARC_Z_DESSOUS` ont disparu ;
  `appDevant` est **conservee mais vide**, a dessein : un appelant oublie (les portes
  des univers, `apps.js`, les `pointerdown` de la page — il y en a sept) ne doit pas
  pouvoir reinstaller l'ancien comportement.

  Le seul cran qui subsiste est `arcadeSous` / `ARC_ROULETTE` : la roulette ouverte
  **dans un cadre** vit a z 20, la console a 30 la cacherait, donc elle passe sous
  lui le temps du geste. Depuis la page mere il n'y a rien a descendre — la roulette
  y est dans le meme document, a un z-index enorme. Cinq controles du banc mesurent
  tout cela sur le `z-index` **calcule**, pas sur l'intention du code, et l'un d'eux
  **clique dans l'app** apres avoir montre la console : c'est la demande, mot pour
  mot.

  **IL N'Y A NI CARTE, NI PANNEAU, NI TITRE.** La version precedente posait une
  carte grise « CONTROLS » avec un interrupteur facon iOS : deux vocabulaires dans
  le meme calque. La roulette n'en a qu'un — pastilles rondes a encre sombre,
  etiquette en gras a leur gauche, ombre portee — et l'interrupteur parle celui-la :
  rail sombre, bouton rond **or** quand la console est montree, **ardoise** quand
  elle est cachee, manette dessinee dedans, et l'etiquette des univers au caractere
  pres.

  **TAB OUVRE LA MEME ROULETTE, AU MEME ENDROIT, ET ELLE SE CLIQUE**
  (4 novembre 2026). Elle s'ouvrait **au centre de l'ecran** : le demi-cercle
  partait du milieu, la voie de l'arcade se trouvait a un demi-ecran de la, et les
  deux chemins ne se ressemblaient plus du tout. Son foyer est desormais le milieu
  de la bande du bord droit (`foyerClavier`), exactement ou le pouce l'ouvre. Et
  comme elle **reste a l'ecran sans doigt pose**, elle prend aussi la souris : la
  classe `clav` rend les crans et l'interrupteur cliquables, survoler un cran le
  vise, le taper y va, taper **a cote** abandonne (le pendant du « glisser vers le
  centre »), et approcher le bord droit a la souris ouvre la voie comme le doigt.
  Deux precautions : le calque reste en `pointer-events:none` **pendant un
  glissement** — un cran passant sous le doigt capterait le contact et le geste
  deraperait en pleine course —, et `debut()` sort tout de suite si la roulette du
  clavier est ouverte, sinon un doigt pose dans la bande armait un second geste par
  en dessous et deux roulettes se disputaient le meme calque.

## La regle — les devoirs en ligne (`public/notes.html`, section Moodle de `server.js`)

Le jeton qui ouvre tout ca se recolte a la main, une fois : la procedure, les fausses
pistes (le QR, la clef RSS) et le piege de la casse sont dans
[`moodle-jeton.md`](moodle-jeton.md).

Les QCM du semestre sur un axe de temps, dans la bibliotheque des carnets. Ce qui a
coute du temps, et qu'on ne redevine pas :

- **Moodle ne sait pas dire « mes devoirs a faire » en un appel.** Le calendrier
  (`core_calendar_get_calendar_monthly_view`) ne rend que des titres, en double
  (« s'ouvre » puis « se termine ») : ni duree, ni etat, ni note. Il faut croiser
  `mod_quiz_get_quizzes_by_courses` (fenetre, `timelimit`, nombre d'essais) et
  `mod_quiz_get_user_attempts` (fait ou non). Le calendrier ne sert a rien ici.
- **`mod_quiz_start_attempt` et `mod_quiz_process_attempt` sont INTERDITES.** Elles
  ouvrent et envoient une copie, et la plupart de ces devoirs n'autorisent qu'un seul
  essai : un appel malheureux coute la note, definitivement. `moodleLecture` refuse a
  l'execution toute fonction hors de `core_webservice_get_` / `core_enrol_get_` /
  `mod_quiz_get_` — le garde-fou ne doit pas tenir a la vigilance du prochain qui
  ajoutera un appel. Cote page, une ligne mene a `mod/quiz/view.php`, jamais a
  `attempt.php`, et `test/carnet.js` le verifie.
- **Filtrer sur les dates AVANT de demander les tentatives.** Sur 248 quiz visibles dans
  les 44 cours d'une scolarite, **13** portent des dates : les autres sont des exercices
  d'entrainement sans enjeu. Demander les tentatives de tout le catalogue, c'est 248
  allers-retours pour en afficher 12.
- **La matiere est ECRITE sous le nom, pas suggeree par une couleur.** Elle a d'abord
  ete un point de 6 px de la teinte du classeur : « Devoir 1 », « Devoir 2 »,
  « Devoir 3 » restaient trois lignes dont rien ne disait de quel cours elles venaient.
  Une couleur ne se lit que si l'on connait deja le code, et c'est justement ce qu'on
  vient chercher. Corollaire de mise en page : le nom et sa matiere doivent etre plus
  PROCHES l'un de l'autre que de la ligne voisine — a 40 px de hauteur de ligne, l'ecart
  mesurait 10,5 px au-dessus et 8,5 px en dessous, et l'etiquette se lisait comme
  appartenant au devoir du dessous. 46 px, et l'ecart interne tombe a 1 px.
- **La couleur dit l'ETAT, pas la matiere.** `MOODLE_COULEURS` contient un rouge
  (`#c0433a`) et un vert (`#91cd6b`) : colorier les barres par matiere faisait lire
  « urgent » sur les devoirs d'ASN et « rendu » sur ceux de langages — deux fois juste
  par accident, donc faux. L'etat prend la barre (vert rendu, gris ratee, bleu a faire,
  rouge ferme sous 48 h), la matiere garde un point de 6 px devant son nom.
- **Une fenetre de dix-sept heures sur un axe de six semaines fait moins d'un pixel** :
  le devoir qui ferme ce soir etait le moins visible de la regle. `min-width` sur la
  barre, sinon l'axe de temps ment par sa propre echelle.
- **A 390 px, la colonne des noms ne nomme plus rien** (« DM - AS… », « [algo DM… »).
  Sous 620 px le nom passe donc sur SA PROPRE LIGNE, au-dessus de sa barre : deux lignes
  lisibles valent mieux qu'une illisible. Le decalage du trait « maintenant » et de la
  graduation suit la variable `--nc`, mise a `0px` par la meme media query — sans
  variable partagee ils se decalent d'un ecran a l'autre.
- **Un titre Moodle porte un doublage anglais ecrit A LA MAIN**, hors du filtre
  multilangue que `moodleTexte` sait deja defaire : « Devoir 1 / Homework Assignment 1 ».
  `qcmNom` ne le reconnait qu'a son MIROIR — les deux moities finissent par le meme
  numero —, jamais au mot « Homework » : un titre qui contient vraiment une barre
  oblique (« Arbres / Graphes 2 ») doit garder sa seconde moitie.
