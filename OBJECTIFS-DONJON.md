# Donjon Mystere — feuille d'objectifs

Ce qui manque au donjon par rapport aux vrais jeux, et qu'Antoine a retenu les 25 et
26 septembre 2026. Dix-neuf objectifs, numerotes **comme les listes d'origine** pour
qu'on s'y retrouve en relisant la conversation : 2, 3, 4, 5, 6, 8, 9, 10, puis 11, 12,
13, 14, 15, 18, 20, puis 38 (le menu, venu de la deuxieme liste), 41 (les biomes, de la
troisieme), et 42 / 43, demandes directement le 26 septembre.

**Ce qui n'est PAS demande, et qu'on n'ecrit donc pas** :

- **le Ventre** (1) — la faim, les Pommes, mourir affame. La regeneration d'un point
  tous les douze tours reste l'usure du jeu ;
- **les competences IQ et les tactiques** (7) — « attends ici », « va ou tu veux » ;
- **le secours par un ami** (moitie de 10) — pas de lettre de detresse, pas d'equipe de
  sauvetage. Tomber coute ce qu'on portait, et c'est tout ;
- **l'equipe de quatre et le recrutement libre** (16) — on reste a trois, et le dormeur
  reste la seule porte d'entree ;
- **le vent qui expulse** (17) — aucune limite de tours par etage ;
- **la vitesse d'action** (19) — la Vitesse ordonne le tour et rien d'autre : personne ne
  joue deux fois ;
- **detecter les pieges** (moitie de 18) — voir sa section : on en ajoute, on n'en revele
  aucun ;
- **les attaques liees** (moitie de 15) — voir sa section.

**Deux objectifs sont demandes ATTENUES** — 4 (statuts) et 5 (meteo) : *moins d'impact
et un peu moins frequents* que dans Explorers of Sky. Les valeurs sont dans leurs
sections, et c'est la seule chose a relire si le jeu devient penible.

---

## Prendre une tache — l'etiquette de chaque objectif

Chaque titre d'objectif porte **deux marques**, et elles sont la SEULE verite : pas de
tableau recapitulatif ailleurs dans cette feuille, qui divergerait au premier oubli.

```
  ## 18 — Les pieges, plus nombreux  ·  COURT  ·  LIBRE
```

**La premiere dit le temps.** `COURT` : une zone du code, une seance d'agent, rien a
faire voyager sur le reseau. `LONG` : plusieurs fichiers, un catalogue a ecrire, le
bulletin du duo a completer, des controles a ajouter aux deux bancs.

**La seconde dit qui travaille**, et c'est elle qui evite que deux agents refassent le
meme chantier :

| marque | ce que ca veut dire |
|---|---|
| `LIBRE` | personne dessus, a prendre |
| `PRIS — <agent> <jour> <heure>` | un agent y travaille en ce moment |
| `FAIT — <hash>` | livre, le commit est nomme |

### La regle, en quatre points

1. **On se declare AVANT de commencer.** Premier geste du tour : changer `LIBRE` en
   `PRIS — <ton nom d'agent> <JJ/MM HH:MM>`, puis **commiter et pousser cette ligne
   seule**, tout de suite. Un agent qui code d'abord et se declare en finissant ne
   declare rien : la collision a deja eu lieu.
2. **Une ligne `PRIS` ne se prend pas**, meme si l'agent qui l'a posee semble avoir
   disparu. Tous les agents partagent **le meme dossier `~/pd-cloud`** sur ce VPS : ce
   qui est ecrit est visible a la seconde, il n'y a rien a tirer d'un depot distant. Si
   une prise date d'hier et que plus rien ne bouge, c'est Antoine qui tranche.
3. **On repose ce qu'on ne finit pas.** Abandon, interruption, tache plus grosse que
   prevu : remettre `LIBRE` dans le meme tour. Un `PRIS` orphelin bloque un objectif
   pour de bon.
4. **En livrant** : `FAIT — <hash du commit>`, et la ligne correspondante dans
   `CLAUDE.md` — c'est elle qu'on lira dans six mois, pas cette feuille.

### Ce qu'on ne lance pas en parallele

Deux agents sur deux objectifs qui ecrivent dans la meme fonction se marchent dessus,
meme en se declarant proprement. Les voisinages connus :

- **11, 12, 13** touchent tous `djDegats` / `djFrappe` — un seul a la fois ;
- **4, 13, 14, 18** se croisent sur les statuts et les crans de stats : 4 d'abord, les
  trois autres ensuite ;
- **2, 3, 6, 9, 10** partagent le sac et la sauvegarde — c'est la chaine de l'ordre de
  marche, elle se fait dans l'ordre ;
- **15 et 20** sont seuls dans leur coin : ils peuvent tourner pendant n'importe quoi.

### Voir l'etat d'un coup d'oeil

```bash
grep -n '^## [0-9]' OBJECTIFS-DONJON.md
```

---

## Ce qui vaut pour les dix-neuf

Aucun de ces dix-neuf chantiers n'est libre de ces contraintes. Elles ont toutes ete payees
une fois, elles sont dans `CLAUDE.md`, et on les rappelle ici parce qu'un objet au sol
ou une meteo les touche toutes les quatre.

1. **L'arbitre est le salon, pas la page.** `lib/duo.js` charge `donjon-regles.js` et
   `donjon-rendu.js` dans un `vm` et les appelle tels quels — **aucune regle nouvelle ne
   s'ecrit dans `donjon-ecran.js`** si le jeu en ligne doit la connaitre. Un sac, un
   statut, une meteo : ce sont des REGLES, elles vont dans `donjon-regles.js`.
2. **Tout ce qui est neuf doit voyager** (`etat()` dans `lib/duo.js`). Ce qui ne change
   pas de tout un etage part dans le bulletin COMPLET (la carte, les pieges) ; ce qui
   bouge part a chaque tour. Un `Set` ne survit pas a `JSON.stringify` (il rend `{}`) et
   un `Uint8Array` devient quarante kilo-octets : les deux voyagent en tableau.
3. **Aucun instant ne traverse le reseau, que des AGES.** Un objet qui scintille, une
   meteo qui commence, un statut qui s'allume : si ca porte un `Date.now()`, ca part en
   age et `duoApplique` le repose sur l'horloge du client.
4. **La plaque du bas n'est ecrite qu'une fois**, dans `donjon-rendu.js`. Un bouton SAC,
   une pastille de statut, une icone d'objet tenu : ils se dessinent la, et l'ecran de
   l'ami les a gratuitement. Ce qui differe entre les deux ecrans tient dans
   `djTenuParIA` et `djPoseChoix`, rien d'autre.
5. **Scripts ordinaires, une seule portee** : `var` et `function` au premier niveau,
   jamais `const` ni `let`, jamais `type=module`.
6. **La sauvegarde appartient a l'ECRAN.** `DJ_SAUVE`, `DJ_MODE` et `DJ_CHOIX` n'existent
   pas dans le salon : toute lecture passe par `typeof` (voir `djSolde`). Un sac qui se
   garde d'une descente a l'autre se range dans `DJ_SAUVE`, et les regles n'y touchent
   qu'a travers cette precaution.
7. **Les bancs comptent.** `node test/arcade.js` (donjon local) et `node test/duo.js`
   (le rendu de l'ami, sur un vrai bulletin) — chaque objectif ajoute ses controles et
   met a jour le nombre annonce dans `CLAUDE.md`.
8. **`CLAUDE.md` se met a jour en meme temps que le code**, pas apres : c'est lui qu'on
   lit dans six mois, pas cette feuille.

---

## 2 — Le sac et les objets  ·  LONG  ·  FAIT — bf3a186

**Le vrai jeu.** Un sac de 16 a 48 cases, des dizaines d'objets : baies, graines, orbes,
pierres, TM. On ramasse en marchant dessus, on lance, on mange, on jette.

**Ce qu'on en prend.** Un sac d'**equipe de 8 cases**, trois familles seulement :

- **baies** — soin immediat (Oran, Sitrus) et guerison d'un statut (Pecha, Rawst) ;
- **graines** — un effet, tout de suite : reveil, degats a la cible d'en face, fuite d'un
  etage (Graine de Vol) ;
- **orbes** — un effet de SALLE, rare : endormir la salle, rappeler l'equipe a soi,
  reveler l'etage.

Une dizaine d'objets en tout au catalogue. Plus, c'est un menu qu'on ne lit plus.

**Comment on les prend.** En marchant sur la case, comme le reste (`djPas`). Sac plein :
on ne ramasse pas, et le journal le dit — echanger au sol viendra plus tard s'il le faut.

**Comment on s'en sert.** Un bouton **SAC** sur la plaque du bas, a cote des quatre
attaques : il ouvre la liste, un tap utilise. Le geste coute le tour, comme une attaque.

**Ou ca vit.** `djObjets` (catalogue), `djObjetPose` / `djRamasse` / `djUtilise` dans
`donjon-regles.js` ; les objets au sol dans `e.sol`, voyages a CHAQUE tour (ils bougent) ;
le dessin de la case et le bouton dans `donjon-rendu.js`.

**Fait quand** : on descend un etage, on ramasse trois objets, on en mange un pour
remonter ses PV, et l'ami voit la meme chose sur son ecran.

---

## 3 — L'argent et la boutique Kecleon  ·  LONG  ·  FAIT — 0a1feb0

**Le vrai jeu.** Des Poke au sol, un Kecleon par donjon qui vend et rachete, et la regle
qui fait toute l'histoire : sortir de sa salle avec un objet non paye le rend hostile,
lui et toute la famille.

**Ce qu'on en prend.** Tout, y compris le vol — c'est l'ame du truc et ca coute trois
lignes : sortir de la salle avec un objet non paye fait naitre **un Kecleon hostile de
niveau equipe + 5**, et il frappe fort.

- **l'argent au sol** : de petits tas, ramasses au pas, portes pendant la descente ;
- **la boutique** : une salle sur un etage de la descente (pas tous), un marchand immobile,
  des objets poses sur un tapis. Tap sur le marchand = acheter / revendre ;
- **depenser hors donjon** : au hub (objectif 9).

**Ou ca vit.** `e.argent` sur la partie, `djMarchand` / `djAchete` / `djVole` dans les
regles ; le tapis et le marchand dans le rendu. L'argent gagne se solde dans `djSolde`,
au meme endroit que les niveaux.

**Fait quand** : on achete une baie, on tente de sortir sans payer, et on se fait courser.

---

## 4 — Les statuts, ATTENUES  ·  LONG  ·  FAIT — 934a978

**Le vrai jeu.** Brulure, poison (et poison grave), paralysie, confusion, gel, sommeil,
et une dizaine d'autres. Un statut mal tombe termine une descente.

**Ce qu'on en prend — et l'attenuation, qui est le coeur de cet objectif.** Quatre
statuts, pas dix : **brulure, poison, paralysie, confusion**. Ni gel ni sommeil par
attaque — le sommeil reste ce qu'il est aujourd'hui, le piege soporifique et le dormeur.

| | vrai jeu | ici |
|---|---|---|
| chance de poser | ~30 % | **la moitie** (~15 %) |
| duree | jusqu'a la fin ou tres long | **3 a 6 tours**, toujours |
| brulure / poison | 1/8 des PV max par tour | **1/16**, plancher 1 point |
| paralysie | un tour sur deux perdu | **un tour sur trois** |
| confusion | une frappe sur deux a cote | **une sur quatre** |
| sur le gardien | plein effet | **duree de moitie** |

Deux regles qui ne se negocient pas : **un statut ne tue jamais** (les degats de fin de
tour s'arretent a 1 PV, comme les pics), et **il se voit** — une pastille de couleur sur
le portrait, dans `donjon-rendu.js`, sinon on subit sans comprendre.

**Ou ca vit.** `a.statut = { t, reste }`, pose par `djFrappe` d'apres le champ de la
table d'attaques, consomme en tete de `djAgit`, use en fin de tour a cote de la
regeneration. La pastille dans le rendu, la guerison par les baies (objectif 2).

**Fait quand** : un Salameche nous brule, on le voit sur le portrait, on croque une
Rawst, ca s'arrete.

---

## 5 — La meteo, ATTENUEE  ·  COURT  ·  FAIT — 13d93de

**Le vrai jeu.** Pluie, soleil, grele, tempete de sable, brouillard, nuages : elle change
les degats d'un type entier, grignote les PV chaque tour, et certains etages en ont une
en permanence.

**Ce qu'on en prend.** Une ambiance, pas un piege :

- **un etage sur quatre** a une meteo, tiree a la pose de l'etage. Les trois autres n'en
  ont pas, et c'est voulu — une meteo permanente n'est plus un evenement ;
- **quatre meteos** : pluie, soleil, grele, tempete de sable ;
- **l'effet est de ±20 %** sur le type concerne (Eau/Feu sous la pluie ou le soleil), la
  ou le vrai jeu fait x1,5 / x0,5 ;
- **aucun degat de fin de tour.** La grele et le sable ne grignotent rien : c'est
  exactement le genre d'usure invisible qui tue une equipe qu'on croyait tranquille ;
- **elle s'annonce** — une ligne de journal a l'arrivee, et une teinte sur la vue
  (`djLumiere` sait deja teinter par biome).

**Ou ca vit.** `e.meteo` posee par `djPose`, lue par `djDegats` ; le voyage se fait dans
le bulletin COMPLET (elle ne change pas de l'etage) ; la teinte et la ligne dans le rendu.

**Fait quand** : on arrive sous la pluie, le journal le dit, l'ecran bleuit, et
Lance-Flammes rend visiblement moins.

---

## 6 — Les objets tenus  ·  COURT  ·  FAIT — bf3a186

**Le vrai jeu.** Un objet par Pokemon — bandeaux, echarpes, ceintures, lunettes — et la
moitie de la construction d'une equipe passe par la.

**Ce qu'on en prend.** Un objet tenu par heros, pris dans le sac, six au catalogue :

- **bandeau de puissance** : +10 % de degats donnes ;
- **ceinture de defense** : −10 % de degats recus ;
- **echarpe de type** : +20 % sur un type donne ;
- **grelot de soin** : un point de vie tous les six tours au lieu de douze ;
- **lunettes** : les attaques ne ratent plus ;
- **piece porte-bonheur** : +50 % d'argent ramasse.

Ni empilement ni ruse : un objet, un effet, lisible en une ligne.

**Comment on l'equipe.** Depuis le sac (objectif 2) ou depuis le hub (objectif 9), et ca
**se voit sur la plaque** — une petite icone a cote du portrait.

**Ou ca vit.** `a.tenu` sur l'acteur, lu par `djDegats` et par la regeneration de fin de
tour ; le catalogue a cote de celui des objets ; l'icone dans `donjon-rendu.js`.

**Fait quand** : on equipe un bandeau, les degats montent, et l'icone est visible des
deux cotes.

---

## 8 — Les missions  ·  LONG  ·  FAIT — f9ef170

**Le vrai jeu.** Un tableau de jobs, des Wonder Mail en codes, des sauvetages a aller
chercher a l'etage 7, des recompenses en objets et en argent.

**Ce qu'on en prend.** Un **tableau de trois missions** au hub,
renouvelees a chaque retour de descente. Trois formes seulement :

- **battre** — abattre N Pokemon d'une espece dans la descente ;
- **rapporter** — ramener un objet nomme, pose quelque part dans les etages ;
- **retrouver** — un Pokemon perdu attend a un etage ; le toucher le fait suivre, et il
  faut ressortir avec lui.

Pas de codes Wonder Mail : on ne les echange avec personne.

**Recompense** : de l'argent, parfois un objet. La mission « retrouver » peut rendre le
Pokemon recrutable — c'est la seule autre porte d'entree dans l'equipe apres le dormeur.

**Ou ca vit.** `DJ_SAUVE.missions` (elles survivent a une descente ratee), verifiees a
`djSolde`, posees dans l'etage par `djPose`. Le tableau est un ecran, donc
`donjon-ecran.js` — mais **la condition de reussite est une regle**, elle va dans
`donjon-regles.js` pour que le salon la connaisse.

**Fait quand** : on prend une mission au tableau, on la remplit en descendant, on est
paye au retour.

**Livre le 28 septembre 2026.** La recette a ete jouee dans un vrai navigateur
(`bin/clic.js`) pour les trois formes : on prend « Rapporter la Piece Porte-Bonheur » au
tableau, le premier etage annonce l'objet et le pose marque au nom de la mission, on marche
dessus, et le gardien tombe sur 60 P portes + 77 P de prime — 137 P au hub, carnet vide,
palier 2. Puis « Retrouver Melofee » : il attend a l'etage annonce, un pas contre lui le
fait suivre, et une mission recrutable en fait la seule autre porte d'entree dans l'equipe
apres le dormeur. Le detail est dans [`docs/donjon.md`](docs/donjon.md) ; trois decisions
que cette section ne donnait pas, et qui auraient chacune ete un bug muet : la condition de
« rapporter » se lit sur une **marque** posee dans l'etage (`o.m`) et non sur le type de
l'objet — sinon on achete la baie au hub et l'on touche la prime sans avoir fouille un
etage ; il a fallu un **second compteur de descentes** (`finis` ne monte que sur une
descente gagnee, donc tomber trois fois rendait trois fois le meme tableau) ; et ce qu'un
Pokemon retrouve devient en ressortant est ecrit **sur lui** (`a.garde`), la boucle de
`djSolde` n'ayant pas la mission sous la main. **Une seule « retrouver » a la fois** :
l'equipe plafonne a trois, il n'y a qu'une place de suiveur.

---

## 9 — Le hub entre deux descentes  ·  LONG  ·  FAIT — 3768c51

**Le vrai jeu.** La Place Pokemon : la boutique, le tableau des missions, le stockage
Kangaskhan, les ami-zones, et l'histoire qui enchaine les donjons.

**Ce qu'on en prend.** Un ecran entre deux descentes, qui **enveloppe l'ecran de choix
actuel** (`djChoixRend`) plutot que de le remplacer : on y voit son equipe, et autour
d'elle quatre choses.

- **la boutique** — depenser l'argent rapporte (objets, objets tenus) ;
- **le tableau des missions** (objectif 8) ;
- **le stockage** — ce qui n'est pas dans le sac y dort, et **ne se perd pas** quand on
  tombe (objectif 10). C'est lui qui rend la defaite supportable ;
- **DESCENDRE** — le bouton d'aujourd'hui, avec le palier.

Pas d'histoire, pas de cinematiques, pas d'ami-zones : le palier reste notre fil.

**Ou ca vit.** `donjon-ecran.js` et `donjon-rendu.js` (`djChoixRend` et ses voisines).
Le salon n'en sait rien — en ligne on entre directement dans la descente, comme
aujourd'hui.

**Fait quand** : on remonte d'une descente avec 400 Poke, on achete deux baies, on range
un orbe, on repart.

**Livre le 27 septembre 2026.** La recette a ete jouee dans un vrai navigateur
(`bin/clic.js`) : 400 Poke, deux Baies Oran a 60, un Orbe de Sommeil range, DESCENDRE — la
descente part avec les deux baies et 280 Poke, le stockage reste a la maison. Le hub a
fait apparaitre un trou plus gros que lui : `argent` et `sac` etaient **ecrits par
`djSolde` et jamais relus** (ni dans `djSauveNeuve`, ni dans `djSauveLit`), donc une
descente bouclee avec 900 Poke rendait tout a zero au premier rechargement de la page —
invisible dans la meme session, ou `DJ_SAUVE` est en memoire. Quatre decisions que cette
section ne donnait pas, expliquees dans [`docs/donjon.md`](docs/donjon.md) : l'etal est
tire sur le **palier** et non sur l'heure (sinon on ferme et on rouvre jusqu'a tomber sur
l'orbe qu'on voulait) ; **les trois baies y sont toujours**, le reste tourne avec le
palier ; **l'etal ne se vide pas** (deux baies se prennent sur la meme ligne) ; et sac
plein, l'achat **va au stockage** plutot que d'etre refuse.

**Ce que le hub laisse a l'objectif 10.** Le stockage est intact quand l'equipe tombe —
`djSolde` n'ecrit rien sur une descente perdue — mais `DJ_SAUVE.sac` reste alors tel que
la derniere descente **gagnee** l'avait laisse : on ne perd pas encore le sac en tombant,
seulement ce qu'on a ramasse. Le hub rend ce trou visible, il ne le creuse pas.

**Le tableau des missions (objectif 8) a sa place reservee** : `djVilleComptoirs` ajoute
l'onglet le jour ou `djMissionsRend` existera, et pas avant — un onglet vide est une
promesse qu'on ne tient pas.

---

## 10 — La defaite qui coute (sans secours)  ·  COURT  ·  FAIT — c88098d

**Le vrai jeu.** Tomber, c'est perdre l'argent porte et tout le sac, etre renvoye a la
base — et pouvoir etre secouru par un ami qui vient chercher nos affaires.

**Ce qu'on en prend, et ce qu'on laisse.** Le prix, pas le secours :

- on perd **l'argent porte** et **le sac entier** ;
- ce qui est au **stockage** du hub est intact — c'est la manoeuvre a apprendre, et elle
  est identique a celle du vrai jeu : on ne descend pas avec tout ce qu'on possede ;
- les **objets tenus** partent avec leur porteur : ils etaient dans la descente ;
- les **niveaux gagnes restent** (c'est deja le cas) et **le palier n'avance pas** (c'est
  deja le cas aussi) ;
- **aucune lettre de detresse, aucun ami qui vient nous chercher.** Demande
  explicitement : c'est du multi asynchrone, et on n'en a pas.

L'ecran de fin dit ce qu'on a perdu, poste par poste. Une punition qu'on ne lit pas n'en
est pas une.

**Ou ca vit.** `djSolde` pour le compte, l'ecran de fin dans `donjon-rendu.js`.

**Fait quand** : on tombe a l'etage 4, l'ecran annonce l'argent et les objets perdus, et
le stockage du hub est intact au retour.

---

## 11 — Les coups critiques  ·  COURT  ·  FAIT — 5c90d41

**Le vrai jeu.** Un coup sur huit passe en critique et frappe une fois et demie plus
fort, et certaines attaques le cherchent.

**Ce qu'on en prend.** Exactement ca : **12 % de chance**, **x1,5 degats**, pour tout le
monde — l'ennemi comme nous. Pas d'attaque a taux eleve pour l'instant : notre table
n'en porte pas le champ, et la regle simple suffit a rendre un echange incertain.

**Deux choses a ne pas rater.**

- **Le tirage appartient a l'ARBITRE.** `djDegats` est une fonction PURE — elle recoit
  son hasard en argument (`r`), c'est ce qui permet au banc de la mesurer. Le critique
  se tire donc au meme endroit que le reste, dans `djFrappe`, et se passe en second
  argument (`rc`) : **jamais de `Math.random()` a l'interieur de `djDegats`**.
- **Il se VOIT.** Un critique invisible n'est qu'un degat qui varie : le nombre flottant
  passe en jaune vif et grossit, et le journal ecrit « Coup critique ! ». Le retour de
  `djDegats` porte donc `crit`, que `djFrappe` relaie a `djFlotte` et a `djDit`.

**Fait quand** : on tape dix fois, un coup sort en jaune avec sa ligne de journal, et
l'ami le voit pareil.

---

## 12 — La precision et l'esquive  ·  COURT  ·  FAIT — 0e5ccb9

**Le vrai jeu.** Chaque attaque a une precision, on rate, on esquive, et Fatal-Foudre se
paie en incertitude ce qu'il rend en degats.

**Ce qu'on en prend.** La precision de l'attaque, rien de plus — pas d'esquive propre au
defenseur, pas de crans de precision (ils viendront avec 13 s'ils viennent).

**Le travail est d'abord dans le TUYAU, et c'est ce qui rend l'objectif moins trivial
qu'il n'en a l'air** : `lib/moveset.js` construit chaque attaque en
`{ i, m, t, c, p, pp, n }` — **il n'y a pas de champ precision**. Il faut donc l'ajouter
la (Showdown la donne, `true` valant « ne rate jamais »), la laisser passer par
`/api/ps/moves`, puis par `djMovesDe` jusqu'a `a.moves`.

**L'attenuation qu'on se donne** : **plancher a 70 %**. Une attaque a 50 % dans les jeux
principaux rend ici un tour sur deux perdu, et un tour perdu dans un roguelike sans soin
coute bien plus cher qu'en combat classique.

**Ce qui ne se negocie pas** : **l'IA rate aussi**. Un raté reserve au joueur serait une
difficulte deguisee. Et un coup manque **consomme le tour et le PP** — sinon rater ne
coute rien.

**Fait quand** : le journal ecrit « Raté ! », le PP est parti, et le tour a bien avance.

---

## 13 — Les attaques de statut et les crans de stats  ·  LONG  ·  FAIT — a370e46

**Le vrai jeu.** Danse-Lames, Rugissement, Toile, Grimace : la moitie du repertoire ne
fait aucun degat et change les forces en presence.

**Ce qu'on en prend.** Les **crans de stats**, et eux seuls. Les cinquante effets
exotiques (protection, substitut, copie) restent dehors.

- **cinq stats** : Attaque, Defense, Attaque Spe, Defense Spe, Vitesse ;
- **un cran vaut ±20 %**, et l'on va de **−3 a +3** ;
- **ca dure jusqu'a la fin de l'etage** — pas de la descente : un etage nettoye remet
  tout le monde a plat, et l'on ne traine pas une Danse-Lames pendant vingt minutes ;
- la **Vitesse** ne fait qu'une chose : changer l'ordre du tour, que `djOrdre` lit deja.
  Personne ne joue deux fois (l'objectif 19 n'est pas pris) ;
- **ca se voit** : de petites fleches sur le portrait, ▲ ou ▼, une par cran.

**Le trou a boucher d'abord.** `lib/moveset.js` ecrit `c: m.category === 'Physical' ?
'phy' : 'spe'` — donc **toutes les attaques de statut sont aujourd'hui rangees en
speciales** et frappent comme les autres. Il faut une troisieme valeur (`sta`), et
`djFrappe` doit s'en servir pour ne poser QUE l'effet, sans degats ni message de degats.

**Ou ca vit.** `a.crans = { atk: 0, def: 0, … }` sur l'acteur, lu par `djDegats` au
moment de choisir `a` et `d` ; l'effet pose par `djFrappe` ; les fleches dans
`donjon-rendu.js` ; remise a plat dans `djPose`.

**Fait quand** : Danse-Lames ne fait aucun degat, pose ▲▲, et le coup suivant tape
visiblement plus fort.

**Livre le 27 septembre 2026.** Il y avait un second verrou, plus discret que la
categorie : `lib/moveset.js` jette tout ce qui a moins de dix de puissance, or une
attaque de statut vaut ZERO chez Showdown — aucune n'entrait dans le repertoire. Quatre
decisions qui n'etaient pas dans la feuille et qui sont expliquees dans
[`docs/donjon.md`](docs/donjon.md) : le ±20 % est **lineaire** (x2,5 a +3 dans une
formule qui additionne la puissance ferait une arme absolue) ; c'est **le signe du cran
qui decide de la cible** (ce qui monte va sur soi), sans quoi Grondement renforcerait
l'ennemi ; **un Pokemon garde toujours de quoi frapper** (Chrysacier n'apprend qu'Armure
et Rempart) ; et **une case sur quatre reste au cran**, faute de quoi l'objectif
s'eteignait tout seul — mesure : au niveau 50, une espece sur onze gardait un cran, et la
sauvegarde ne retenant que le niveau, un heros repris au palier 40 est fabrique au
niveau 50. Plus deux planchers CSS mesures au navigateur (le nom de la plaque tombait
deja a zero pixel avant cet objectif).

---

## 14 — Les talents  ·  LONG  ·  FAIT — c9d7bc5

**Le vrai jeu.** Intimidation, Levitation, Torrent, Statik : c'est ce qui donne une
personnalite a une espece au-dela de ses chiffres.

**Ce qu'on en prend — et la regle qui evite le piege.** Une table d'une dizaine de
talents IMPLEMENTES (`DJ_TALENTS`), et **une espece ne recoit un talent que s'il est
dans cette table**. Afficher « Tempo Perso » sous un portrait alors que rien dans le
code ne le connait est pire que de ne rien afficher : on joue avec, et il ne se passe
rien.

Premiere fournee, choisie pour ne dependre que de ce qui existe :

- **Intimidation** — l'ennemi qui arrive au contact perd un cran d'Attaque (demande 13) ;
- **Torrent / Brasier / Engrais** — +50 % sur son type sous un tiers de PV ;
- **Statik / Corps Ardent** — un contact peut poser le statut (demande 4) ;
- **Absorb-Volt / Absorb-Eau** — le coup de ce type soigne au lieu de blesser ;
- **Cran** — les crans negatifs ne s'appliquent pas ;
- **Levitation** — les pieges au sol ne se declenchent pas (nos types n'ont pas
  d'immunite, c'est la seule lecture qui garde un sens ici).

**Le tuyau, la aussi** : `server.js` construit `especes[id]` **sans les talents** — le
dex de Showdown les a, il faut les faire voyager jusqu'a `djActeur`.

**Fait quand** : un Salameche a Brasier, ca se lit sur sa fiche, et ses degats montent
quand il est bas.

---

## 15 — Gerer ses attaques  ·  LONG  ·  FAIT — 9fb360d

**Le vrai jeu.** On choisit ce qu'on apprend et ce qu'on oublie, on reordonne, on
desactive une attaque, on en lie deux pour les lancer d'un coup.

**Ce qu'on en prend.** Trois gestes sur quatre :

- **choisir ce qu'on oublie** a la montee de niveau, quand une cinquieme arrive.
  Aujourd'hui `djMovesDe` garde les quatre dernieres apprises et jette le reste sans
  demander — on apprend donc des attaques qu'on n'a jamais vues arriver ;
- **reordonner** les quatre cases de la plaque ;
- **desactiver** une attaque, pour que le coequipier tenu par la machine cesse de la
  lancer (Seisme qui arrose l'equipe, par exemple).

**Ce qu'on laisse : les attaques liees.** La plaque tient une attaque par LIGNE depuis
qu'elle a ete refaite ; deux attaques liees demandent une case double et un ordre de
resolution dans le tour. Ce n'est pas le meme chantier.

**Le piege du duo.** La question « laquelle oublier ? » arrive **pendant** une descente,
et le salon ne dessine rien. Elle se pose donc sur l'ecran du joueur concerne, et
**l'arbitre ne l'attend pas** : tant que personne n'a repondu, l'attaque neuve patiente
et le tour part quand meme. Sans reponse a la fin de l'etage, on retombe sur le
comportement d'aujourd'hui — la plus faible saute.

**Ou ca vit.** L'ordre et le drapeau « desactivee » sur `a.moves` (donc dans les regles,
pour que `djIA` et `djPartenaire` les respectent) ; la question et le tri a la main dans
`donjon-ecran.js` et `donjon-rendu.js`.

**Fait quand** : on monte d'un niveau, on choisit ce qu'on jette, et le partenaire cesse
de nous arroser au Seisme.

---

## 18 — Les pieges, plus nombreux  ·  COURT  ·  FAIT — 046cb78

**Le vrai jeu.** Une quinzaine de pieges, qu'on peut reperer, desamorcer, ecraser, ou
faire sauter a l'ennemi.

**Ce qu'on en prend : les pieges, PAS la detection.** Demande tel quel — on en ajoute
cinq, et **rien ne les revele**. Ni objet, ni talent, ni case qui clignote : un piege
reste invisible jusqu'a ce qu'on marche dessus, exactement comme les quatre
d'aujourd'hui (`p.vu`, dans `djDeclenche`). C'est ce qui les garde surprenants tant
qu'on n'a pas de quoi en faire un jeu de placement.

Les quatre en place — pics, gaz soporifique, trappe, alarme — plus :

- **teleporteur** — le heros repart ailleurs sur l'etage. Poser `a.at = 0` et recaler
  `ax`/`ay` : une teleportation ne GLISSE pas, sinon le personnage traverse la carte en
  400 ms ;
- **boue** — un cran d'Attaque ou d'Attaque Spe en moins (demande 13) ;
- **invocation** — deux ennemis du biome naissent autour de la case ;
- **explosion** — des degats sur les cases voisines, le lanceur compris ;
- **piege a PP** — une attaque au hasard tombe a zero PP.

**La regle qui ne bouge pas** : **aucun piege ne tue.** Elle est deja ecrite dans
`djDeclenche` (plancher a 1 PV) et vaut pour les cinq nouveaux — perdre une partie a
deux sur une case invisible serait une punition, pas une surprise.

**Cote duo** : `e.pieges` voyage deja dans le bulletin COMPLET, et les ennemis invoques
partent avec les acteurs. Seul le teleporteur demande une ligne — il deplace un heros
sans pas.

**Fait quand** : on tombe sur chacun des cinq, le journal le nomme, et personne n'est
mort d'un piege.

---

## 20 — Le son  ·  LONG  ·  FAIT — abc730f

**Le vrai jeu.** Une musique par donjon, un cri par espece, un bruit par coup — et c'est
la moitie de ce qui fait qu'on s'y croit.

**Ce qu'il y a aujourd'hui** : rien. Pas un `new Audio`, pas un `AudioContext` dans les
quatre fichiers du jeu.

**Ce qu'on en prend, en deux couches** — la troisieme attend :

1. **Les bruitages, SYNTHETISES** (WebAudio, zero fichier a heberger) : le coup, le
   critique, le raté, le ramassage, l'escalier, le K.O. Quelques oscillateurs et une
   enveloppe : c'est du code, ca ne pese rien, et ca ne demande aucun droit ;
2. **Les cris des Pokemon, RELAYES** exactement comme les sprites — une route
   `GET /api/ps/cry/<id>.mp3` qui va chercher chez eux et garde le fichier dans
   `~/.claude/phone_director/ps-cries/`. Le chemin des sprites est deja ecrit
   (`djSpriteChemin`), la regle de nommage aussi : on la suit.
3. **La musique** attend une piste dont on ait le droit. On ne pose pas des megaoctets
   d'audio dans un depot git pour s'en apercevoir apres.

**Les trois choses qui vont faire perdre une heure si on ne les sait pas.**

- **iOS ne laisse sortir aucun son avant un geste.** L'`AudioContext` nait `suspended` :
  on le reprend au **premier contact du stylet**, pas au chargement de la page ;
- **l'arcade est un iframe**, et la fermer VIDE le cadre (`about:blank`) : le son s'y
  arrete tout seul, c'est exactement ce qu'on veut. Mais la page du **duo** est un autre
  document : elle a son propre contexte audio, et son propre bouton ;
- **un bouton COUPER**, dans la barre, garde dans `localStorage`. Un jeu qui se met a
  parler sans qu'on puisse le taire se ferme.

**Fait quand** : un coup fait un bruit, un Pokemon crie en entrant, le bouton coupe tout,
et la fermeture de l'arcade laisse le silence derriere elle.

---

## 38 — Le menu de pause  ·  LONG  ·  FAIT — 25776f4

**Le vrai jeu.** Le menu EST le jeu : objets, attaques, equipe, carte, reglages, et tout
s'arrete pendant qu'on y est. C'est la qu'on regarde une fiche avant de decider.

**Ce qu'il y a aujourd'hui.** Rien qui mette le jeu en pause : `djGele` existe, mais il
ne sert qu'a la ceremonie d'evolution. Et il manque les trois ecrans que le menu porte
la-bas :

- **la fiche d'un Pokemon** — on ne peut voir NULLE PART ses types, ses stats, son
  experience jusqu'au niveau suivant, ni le detail de ses quatre attaques. La plaque du
  bas montre ce qu'on peut lancer, pas ce qu'on est ;
- **la carte en grand** — il n'y a que la mini-carte, qui disparait des que la fenetre
  descend sous 260 x 170 (`djMiniPas`). C'est pourtant la seule chose qu'un etage garde
  cachee (`DJ_TOUT_VU` eclaire tout le reste), donc la seule qui merite un plein ecran ;
- **les reglages** — ils sont dans `#djBoutons`, **cinq boutons en permanence a
  l'ecran** (TOUR PAR TOUR, 2 JOUEURS, SON, BEAU, quitter). Sur un telephone ils tiennent
  une ligne entiere, prise au donjon, pour des reglages qu'on touche une fois par partie.

**Ce qu'on en fait.** Un bouton, quatre panneaux — **EQUIPE**, **CARTE**, **REGLAGES**
(les cinq boutons y demenagent, la barre se vide), **QUITTER** (il y rentre aussi). Le
modele est deja ecrit : la fenetre du **sac** (`#djSac`, objectif 2) se pose sur la
plaque sans cacher le donjon. On la copie.

**LE PIEGE, ET IL EST GRAVE : NE PAS METTRE EN PAUSE AVEC `djGele`.** `djPas` le lit, et
`djPas` tourne **dans le salon** : en ligne, un joueur qui ouvre son menu arreterait le
donjon de l'autre — exactement ce que le mode live a ete invente pour empecher (« a deux
ecrans, le tour par tour donne a chacun le pouvoir d'ARRETER le jeu de l'autre »). La
pause est donc un etat d'**ECRAN** :

- **en local, tour par tour**, il n'y a rien a geler : aucun tour ne part tant qu'on n'a
  pas choisi. Le menu s'ouvre, le temps ne passe pas, c'est gratuit ;
- **en local, en live** (stylet maintenu), ouvrir le menu suspend le battement — c'est
  `djCadence` / `djLiveMaj`, cote ecran, pas les regles ;
- **en ligne, le donjon CONTINUE** pendant qu'on lit sa fiche, et c'est voulu. Le menu
  doit donc laisser voir le donjon derriere lui, comme le sac.

**Ou ca vit.** Le dessin des quatre panneaux dans **`donjon-rendu.js`** — la regle payee
trois fois : ce que l'ecran de l'ami doit montrer aussi se dessine la, jamais dans
`duo-client.js`. Le bouton et l'etat ouvert/ferme dans `donjon-ecran.js` et
`duo-client.js`, qui ont chacun leur barre.

**Fait quand** : on ouvre le menu, on lit les stats et l'experience de ses deux heros, on
regarde la carte en grand, on coupe le son depuis le panneau des reglages — et la barre
du donjon ne porte plus cinq boutons.

---

## 41 — Dix biomes, et les Pokemon qui vont avec  ·  LONG  ·  FAIT — 10ec638

**Le vrai jeu.** Un donjon se reconnait en une image, et ce n'est pas qu'une question de
couleur : le Mont Braise n'a pas les habitants de la Foret de Jade. Le decor et la faune
disent la meme chose, et c'est ce qui donne envie de descendre voir.

**Ce qu'il y a aujourd'hui : QUATRE.** `DJ_BIOMES` (dans `donjon-rendu.js`) porte
`foret`, `grotte`, `lac` et `volcan` ; `djBiome(palier)` les sert a la roue, un par
palier ; et `pmdBiomeDe(types)` (dans `server.js`) range les especes dedans. Mesure sur
`/api/pmd/monde`, 1 139 especes : **foret 333, grotte 432, lac 214, volcan 160**. La
grotte est le fourre-tout assume — **huit types sur dix-huit** y tombent, Electrik et
Psy compris, ce qui ne veut rien dire.

**Ce qu'on veut : DIX**, les quatre en place et six neufs. Chacun a une inspiration prise
dans les jeux, des types a lui, et un compte d'especes **mesure** sur le dex reel :

| biome | d'ou il vient | types | especes | gardiens |
|---|---|---|---|---|
| Foret | Bois aux Chenes, Foret de Jade | Plante, Insecte, Fee | 174 | 39 |
| Ruines | Ruines d'Alpha, Tour Pokemon de Lavanville | Spectre, Psy | 180 | 55 |
| Centrale | Centrale Abandonnee, Nouvelle Chrysacier | Electrik, Acier | 136 | 53 |
| Lac souterrain | Grotte Azuree, Lac Colere | Eau | 127 | 25 |
| Grotte | Mont Selenite, Grotte Inconnue | Tenebres, Roche, Sol, Combat | 114 | 27 |
| Pilier celeste | Pilier Celeste, Tour Dragospire | Dragon, Vol | 103 | 39 |
| Cheminee | Mont Braise, Route Victoire | Feu | 89 | 37 |
| Marais | Marais de Vastaquatre, Parc Safari | Poison | 80 | **10** |
| Prairie | Route 1, les plaines de Sinnoh | Normal, et le reste | 75 | **11** |
| Congere | Antre Glacial, Route Glacee, Mont Couronne | Glace | 61 | 20 |

Les six neufs sont donc : **Ruines**, **Centrale**, **Pilier celeste**, **Marais**,
**Prairie**, **Congere**.

**Cinq choses a ne pas rater.**

1. **UNE GROTTE REPEINTE N'EST PAS UN BIOME.** La lecon est deja dans `CLAUDE.md` a
   propos de la foret : ce qui a fait le biome, ce n'est pas la palette verte, c'est le
   champ `style` — une autre FAMILLE de tuiles (le mur devient du feuillage, le sol de
   l'herbe, la lumiere tombe du ciel au lieu de sortir d'une torche). Quatre des six en
   demandent un : **congere** (neige, jour, pas de torches), **ruines** (pierre taillee,
   joints, colonnes), **centrale** (tole, cables, lumiere froide) et **pilier celeste**
   (le VIDE a la place de la roche — le plus gros morceau). **Marais** et **prairie**
   peuvent partir du style `foret` avec une autre palette : ce sont des exterieurs
   herbus, la famille de tuiles est la bonne.
2. **C'EST L'ORDRE DES TYPES QUI DECIDE, pas la liste.** `pmdBiomeDe` prend le PREMIER
   type qui correspond : Dracaufeu (Feu/Vol) doit aller a la Cheminee et non au Pilier,
   Leviator (Eau/Vol) au Lac. L'ordre qui rend le tableau ci-dessus, mesure :
   Glace, Feu, Spectre, Psy, Poison, Electrik, Acier, Dragon, Eau, Plante, Insecte, Fee,
   Vol, Tenebres, Roche, Sol, Combat, Normal — et le reste en Prairie. Le changer
   deplace des centaines d'especes d'un coup.
3. **DEUX BIOMES SONT PAUVRES EN GARDIENS.** `boss[b]` (dans `server.js`) ne garde que
   ce qui **ne s'evolue plus** et totalise **520 points de stats**, plafonne a 40. Le
   Marais en rend **10** et la Prairie **11** — soit le meme gardien tous les trois ou
   quatre passages, la ou les autres en ont quarante. A regler au moment de decouper :
   descendre le seuil pour ces deux-la, ou les laisser piocher dans la Grotte, qui reste
   le fourre-tout. Ne pas le voir, c'est livrer deux donjons sur dix qui se repetent.
4. **LE LIQUIDE APPARTIENT AU BIOME.** `djMares` pose les mares, la palette dit de quoi
   elles sont faites, et `opaque: true` dit qu'on ne voit pas au travers (la lave). La
   congere veut de la glace, le marais de la boue — et le pilier celeste n'a pas de
   liquide du tout : ce qui y remplace la mare, c'est le **vide**, qu'on ne traverse pas
   davantage.
5. **Le duo n'a rien a faire.** `biome` voyage deja dans le bulletin COMPLET, et les deux
   ecrans chargent `donjon-rendu.js` : une palette ajoutee est connue des deux cotes le
   jour meme. C'est tout l'interet d'avoir mis le decor dans le rendu.

**Fait quand** : dix descentes d'affilee donnent dix decors qu'on reconnait sans lire le
nom, et l'on ne croise ni Magneti dans le lac, ni Magicarpe dans la centrale.

---

## 42 — Les recrues montent de niveau a la maison  ·  LONG  ·  LIBRE

**Le probleme.** L'equipe qui descend est de deux, et le vivier en compte des dizaines
(le dormeur de chaque donjon s'y ajoute). Un Pokemon qu'on ne sort pas reste au niveau ou
on l'a laisse : au dixieme palier, tout le vivier est injouable et l'on redescend
toujours avec les deux memes. C'est le contraire de ce que le recrutement promet.

**Ce qu'on veut.** Un donjon **BOUCLE** verse a **chaque absent 70 % de l'experience
recoltee pendant la descente**. Trois regles avec, et chacune repare un effet de bord :

1. **Ils NE MONTENT QUE, ils n'evoluent pas.** L'evolution reste un acte : on emmene le
   Pokemon dans un donjon, et elle se joue la, avec sa scene. Un vivier qui evoluerait
   tout seul pendant qu'on regarde ailleurs, c'est la seule ceremonie du jeu qu'on
   raterait a coup sur.
2. **Chaque attaque apprise en montant remplace LA PLUS FAIBLE des quatre**, par
   puissance. Personne n'est la pour choisir — c'est l'objectif 15 qui donne le choix,
   et seulement aux presents.
3. **Rien n'est verse quand on tombe.** `djSolde` ne credite que sur `gagne`, comme les
   niveaux, l'argent et le sac. Le donjon est un pari, il le reste.

**Ce que ca donne, mesure.** Une descente de dix etages, quatre ennemis par etage, une
equipe de niveau 12 : la recolte vaut **2 320 points**, donc **1 624** pour chaque absent.
Les seuils du niveau 12 au 17 valant 565, 639, 717, 798, 882 et 969, **un absent prend
deux niveaux par donjon boucle** — le rythme de ceux qui jouent, sans les depasser.
C'est le chiffre a bouger si le vivier decroche ou s'emballe.

**LE PREREQUIS QUI PORTE TOUT L'OBJECTIF : la sauvegarde ne garde AUCUNE attaque.**
`DJ_SAUVE.equipe[espece]` vaut `{ n, xp, s }` — niveau, experience, chromatique — et les
quatre attaques sont **RECALCULEES** a chaque fois par `djMovesDe(id, niveau)`, « les
quatre dernieres apprises ». Tant que c'est vrai, « la nouvelle remplace la plus faible »
ne veut rien dire : au prochain chargement, la liste redevient celle du niveau. Il faut
donc **ranger le repertoire dans la sauvegarde** (`m: [ids]`), et c'est le vrai morceau
de ce chantier.

Deux consequences a ne pas manquer :

- **une vieille sauvegarde n'a pas de `m`.** Celle d'Antoine tourne depuis des jours :
  l'absence du champ doit retomber sur `djMovesDe`, pas rendre un Pokemon sans attaques ;
- **l'objectif 15 a besoin du meme champ** (il est PRIS). Le premier des deux qui atterrit
  l'ecrit, le second le lit — se croiser la-dessus, c'est deux formats de sauvegarde.

**Ou ca vit.** Le compte dans les regles (`e.xpRecolte`, accumule par `djXp` — le meme
endroit qui distribue deja aux presents), le versement dans **`djSolde`**, derriere le
`typeof DJ_SAUVE` qui y est deja : le salon du duo n'a pas de sauvegarde
(`duo-client.js` n'en porte aucune trace) et ne doit rien crediter.

**Fait quand** : on boucle un donjon avec deux heros, on ouvre l'ecran d'accueil, et tout
le vivier a pris deux niveaux — sans qu'aucun ait evolue.

---

## 43 — Le Maitre des Capacites, sur l'ecran d'accueil  ·  LONG  ·  LIBRE

**Le vrai jeu.** Le Maitre des Capacites reapprend contre monnaie ce qu'un Pokemon a
oublie, et la boutique d'Elekable arrange les attaques entre deux expeditions. On y va
AVANT de partir, jamais pendant.

**Ce qu'on veut.** Sur l'ecran d'accueil (`#djChoix`, celui ou l'on choisit ses deux
Pokemon), taper une vignette ouvre son repertoire :

- **les quatre qu'il connait** — a reordonner, a retirer ;
- **tout ce qu'il pourrait savoir a son niveau** — la table est deja chargee
  (`DJ_APPRIS[espece]`, par `djApprendCharge`), il suffit de retirer les quatre connues ;
- **reapprendre coute de l'or** : **100 Poke** par capacite, pris sur `DJ_SAUVE.argent`
  que l'objectif 3 a livre. Reordonner et oublier sont **gratuits** — on ne fait pas
  payer le rangement. Le chiffre est le bouton de reglage : trop bas, on recompose son
  equipe a chaque retour ; trop haut, on ne s'en sert jamais.

**Pourquoi maintenant, et pas avant.** Depuis l'objectif 42 les recrues montent seules, et
la regle automatique — « la nouvelle remplace la plus faible » — finit par jeter quelque
chose qu'on voulait garder. Cet ecran est la reparation de cette regle : elle decide vite
et sans nous, on la corrige ici, calmement, contre une piece.

**Le meme prerequis que 42**, et c'est la seule chose a lire avant de commencer : la
sauvegarde doit **garder le repertoire** (`DJ_SAUVE.equipe[espece].m`). Sans lui, tout ce
qu'on compose ici est efface au premier `djMovesDe`, qui recalcule les quatre attaques
depuis le niveau. Si 42 ou 15 a deja atterri, le champ existe : on le lit, on ne le
reinvente pas.

**Trois details qui ne se devinent pas.**

- **Le dessin va dans `donjon-rendu.js`**, a cote de `djChoixRend` : l'ecran de choix est
  partage avec le jeu en ligne, et la regle payee trois fois vaut ici aussi.
- **Quatre cases, jamais cinq.** Reapprendre alors que les quatre sont pleines demande
  laquelle part — c'est le meme geste que l'objectif 15 propose en donjon, et il faut
  qu'il se lise pareil aux deux endroits.
- **On ne depense pas ce qu'on n'a pas** : le bouton s'eteint sous 100 Poke, il ne rend
  pas une erreur apres coup. Et l'argent depense s'ecrit dans la sauvegarde **tout de
  suite** — on peut fermer l'app entre deux achats.

**Fait quand** : on rend a un Pokemon une attaque qu'il avait oubliee, on la range en
premiere case, on redescend, et elle est bien la sur la plaque.

---

## 44 — Le hub, en ligne  ·  LONG  ·  FAIT — le bourg

**Le constat.** Boutique, stockage et tableau des missions n'existent que dans l'arcade.
Chez l'ami, `djHubSauve()` rend `null` (`donjon-rendu.js`) et toute la rangee s'eteint par
cette seule accroche — la cinquieme tuile de l'ecran de choix, le comptoir, les trois
onglets. C'etait une decision au moment de l'objectif 9 (« le salon n'a rien a garder
entre deux »), et elle a cesse d'etre vraie : le salon TIENT une sauvegarde depuis
`poseSauve`, et depuis le 29 septembre 2026 elle porte aussi **l'argent, le sac et le
stockage**, qui redescendent avec l'equipe. Il ne manque plus que l'ecran et ses gestes.

**Ce qui est deja la, et c'est l'essentiel.** Tous les panneaux vivent dans
`donjon-rendu.js` — `djVilleOuvre`, `djVilleRend`, `djMissionsRend`, `djChoixRend` — donc
l'ami les aurait GRATUITEMENT, comme la plaque du bas et le sac. Le banc le verifie deja :
« le panneau des missions existe chez l ami mais n a pas de comptoir pour l ouvrir ».

**Ce qui manque, et c'est tout le chantier : les GESTES.** Chaque bouton du hub ECRIT dans
`DJ_SAUVE` puis appelle `djSauveEcrit()` — `djHubAchete`, `djHubRange`, `djHubVend`,
`djMissionPrend`. En local c'est un `localStorage` ; en ligne la sauvegarde vit sur le VPS,
et deux ecrans la partagent. Il faut donc :

1. **une route** — `POST /api/hub {quoi, i, …}` dans `bin/duo.js`, qui appelle la MEME
   regle sur `P.sauve` et rediffuse. Pas de nouvelle regle : c'est la lecon numero 1 de
   cette feuille ;
2. **une indirection cote page**, exactement comme `djPoseChoix` pour les choix de tour :
   le rendu partage ne doit pas savoir s'il ecrit dans un `localStorage` ou dans un
   salon. C'est le seul endroit ou l'on a le droit de diverger, et il n'en faut qu'un ;
3. **le contenu du hub dans le bulletin** : `resume()` ne porte aujourd'hui que le palier,
   les finis et l'equipe. L'argent, le sac et le stockage doivent y entrer — sinon
   `djHubSauve()` n'a rien a rendre ;
4. **qui a la main ?** Le joueur 1 possede l'equipe et lance la descente ; l'ecran de
   choix n'existe que chez lui. Le plus simple et le plus juste : **le hub est au joueur
   1**, comme « quitter la descente ». Donner a l'ami le pouvoir de vendre le sac de
   l'autre serait un cadeau douteux.

**Et alors les missions passent en ligne** (objectif 8) sans une ligne de plus : le carnet
est deja dans la sauvegarde, `djMissionsPose` est deja appelee par `nouvelle`, et
l'avancement voyage deja a chaque tour. Il ne manque que le tableau ou l'on en prend.

**Fait quand** : l'ami voit le comptoir, le joueur 1 achete une baie avec l'argent de la
descente d'avant, range un objet, prend une mission, redescend — et le sac de la descente
porte ce qu'il a achete.

**Livre le 1er octobre 2026, et plus large que prevu.** Le hub n'est plus une rangee de
boutons : c'est un **BOURG ou l'on marche**, 25 x 15 cases, quatre comptoirs qu'on aborde
en marchant dedans (Kecleon, Kangaskhan, Pelipper, Wigglytuff) et une guilde d'ou l'on
part vers **n'importe quel donjon deja ouvert**. La decision qui a tout rendu possible :
**la ville est un etage comme un autre** — meme carte, meme rendu, meme bulletin —, donc
l'ami s'y promene sans une ligne de reseau de plus, et les trois points de ce chantier se
sont reduits a trois accroches dans `duo-client.js`. Le detail et les pieges sont dans
[`docs/donjon.md`](docs/donjon.md).

---

## 45 — L’histoire, chapitre par chapitre  ·  LONG  ·  FAIT — 8242819 (le moteur + le chapitre 1), puis les VINGT chapitres le 8 octobre 2026

La cartouche **Storyline** existe sur l'etagere depuis le 2 octobre 2026 et ne lance
rien : son pied dit « en chantier », et il dit vrai. Tout le PLAN est ecrit — les
vingt-neuf points, l'echelle des mechants, les trois voix, l'equipage impose : voir
[`docs/histoire/`](docs/histoire/README.md), qui tient le releve des cinq jeux et ne doit
pas etre refait. **Rien n'en est code.**

Ce chantier ne touche presque pas au moteur : il lui ajoute une **couche de donnees** et
cinq accroches. Ce qu'il livre :

- **une variable de progression**, `chapitre`, a cote du palier, dans les DEUX sauvegardes
  et relue des deux cotes (`sauvePropre` comprise, sinon la premiere partie en ligne
  l'efface) ;
- **les scenes comme DONNEES** (point 10 des vingt-neuf) : un chapitre est une liste de
  pas, pas du code, et l'on en ajoute dix sans toucher au moteur ;
- **le gardien impose** : `djBoss` tire le plus fort du pot du biome, un chapitre doit
  pouvoir dire QUI attend (espece, niveau, escorte) ;
- **l'equipage impose** (Carapuce, Wushours, Goinfrex) et **pas de dormeur** dans une
  descente qui sert un chapitre ;
- **une descente d'histoire qui GARDE ce qu'elle gagne** : `djSolde` rend la main des que
  `DJ_MODE !== 'crawler'` — dans les vrais jeux, c'est dans l'histoire qu'on prend ses
  premiers niveaux.

Ne depend d'aucun autre objectif, et ne croise ni la chaine du sac ni celle du combat.

**Livre le 5 octobre 2026 — le moteur entier et le premier chapitre, DANS LES DEUX
CARTOUCHES.** Un fichier neuf, `public/jeu/donjon-histoire.js`, et une poignee d'accroches
ailleurs.

**ET SURTOUT : IL N'Y A PAS DE MODE HISTOIRE.** Le premier jet en avait fait un — une
cartouche « Storyline » a cote de « Dungeon Crawler », un `DJ_MODE` a deux valeurs — et
Antoine l'a fait retirer le jour meme : « tout doit etre dispo dans les modes multijoueur
local et multijoueur, avec la progression synced entre les deux ». Il avait raison : les
deux cartouches menaient au **meme bourg**, avec la **meme equipe** et le **meme fichier
de sauvegarde**, donc deux portes laissaient croire a deux progressions quand il n'y en a
qu'une. `DJ_MODE` et `djCrawler()` ont disparu avec la cartouche.

Ce que ca donne : la **mission du chapitre est la premiere ligne du comptoir de la
guilde**, au-dessus des explorations ouvertes, a l'arcade comme en ligne. Et ce qui lie
les deux n'est pas un mecanisme mais un fichier — `chapitre` et `chapPas` vivent dans
`donjon-sauve.json`, le meme que le palier.

Ce qui a tout rendu simple : **le pas attend son lieu** — un pas de chapitre porte
`ou: 'guilde'` et ne se joue que lorsqu'on y est, donc « va voir le maitre » ne demande ni
fleche, ni marqueur, ni quete. Chapitre 1, « La plaque numero 14 » : six scenes, trois
etages, un chapardeur **en dessous de l'equipe**. 36 controles dans `test/arcade.js`, 5
dans `test/duo.js` (dont la scene jouee bout en bout sur un vrai salon).

**Il reste les chapitres 2 a 20, et c'est de l'ecriture** : le moteur ne demande plus
rien. Deux chantiers a cote — une **question** dans une scene (`e.bulleRep` est deja
deposee, aucun pas ne la lit) et **ce que les habitants disent selon le chapitre** (le
meilleur rendement de la liste : memes PNJ, memes places, autres phrases). Le detail, les
sept pieges payes et la suite sont dans
[`docs/histoire/README.md`](docs/histoire/README.md), section « Le moteur d'histoire, ce
qui est code ».

---

## 46 — Les super capacités  ·  LONG  ·  FAIT — les 22, l objet, et le gardien arme

Vingt et une capacités d'exception — une par type, plus une pour chacun des quatre
nommés — ouvertes par un **objet** qu'on trouve chez Kecleon, au fond des donjons.

**Le cahier des charges entier est dans [`docs/capacites.md`](docs/capacites.md)** : les
21 capacités avec leur condition et leur garde-fou, les cinq arbitrages rendus par Antoine,
et les quatre contraintes mesurées dans le code. Il est écrit pour qu'on puisse attaquer
sans rien redemander — **le lire avant de poser une ligne**.

Ce qui est à faire, dans l'ordre :

1. **le socle**, avec les cinq capacités qui ne demandent aucune mécanique neuve (Fée,
   Électrique, Poison, Dragon, Combat) : la famille d'objets, la place garantie sur le tapis
   de Kecleon, la règle d'équipement (son type ou son espèce, un seul à la fois, dans la
   case de l'objet TENU), la cinquième case de la plaque, et la consommation ;
2. **le boss armé** : il porte toujours le Super de son type et s'en sert à partir du
   troisième gardien ;
3. **les seize autres**, une par une — elles ne retouchent plus au socle.

Trois demandent une mécanique de base en plus, et peuvent attendre : **Psy** (changer un
ennemi de camp), **Métal** (un mur à PV qui ne doit jamais sceller l'étage), **Insecte**
(sécrétion, un cinquième statut).

Ne dépend d'aucun autre objectif. Croise `djDegats` et les statuts — donc à ne pas mener en
parallèle des objectifs 11, 12 et 13.

---

## Ordre de marche

Les dependances ne laissent pas beaucoup de choix. **La chaine du sac** d'abord, parce
que tout s'y accroche :

1. **2 — le sac.** Rien ne peut etre achete, tenu, gagne en mission ni perdu a la mort
   tant qu'il n'y a pas de sac ;
2. **6 — les objets tenus.** Meme catalogue, meme menu, et ca se verifie tout de suite ;
3. **3 — l'argent et Kecleon.** Il faut un sac pour acheter quelque chose ;
4. **9 — le hub.** Il faut de l'argent a depenser et des objets a ranger pour qu'il ait
   un sens ;
5. **10 — la defaite qui coute.** Elle n'existe qu'une fois qu'il y a un stockage a
   opposer a ce qu'on perd ;
6. **8 — les missions.** Elles vivent dans le hub et paient en argent et en objets.

**La chaine du combat** ensuite, qui ne croise la premiere qu'au moment des baies :

7. **4 — les statuts**, puis **11 — les critiques** et **12 — la precision** (les deux
   touchent `djDegats`, donc l'un apres l'autre) ;
8. **13 — les crans de stats**, qui ouvre la porte a **14 — les talents** et aux deux
   nouveaux pieges de **18** ;
9. **18 — les pieges** et **5 — la meteo** : courts, independants, bons pour combler
   entre deux gros chantiers.

**La chaine du REPERTOIRE**, nee le 26 septembre : **15**, **42** et **43** ont besoin du
MEME champ dans la sauvegarde — les quatre attaques d'un Pokemon, qui aujourd'hui sont
recalculees depuis son niveau et ne se gardent nulle part. Le premier qui atterrit
l'ecrit, les deux autres le lisent. 42 avant 43 : la regle automatique doit exister avant
l'ecran qui la corrige.

**A PART, et ne depend de personne** : **44 — le hub en ligne**. Il ne touche ni aux
regles ni au donjon, seulement au salon et a l'ecran de l'ami ; il peut se mener pendant
que tout le reste avance, comme le 41.

**Seuls dans leur coin**, a prendre n'importe quand : **20 — le son**,
**38 — le menu de pause** et **41 — les dix biomes**. Le 38 attend
quand meme le **2** (le sac lui donne sa fenetre a copier) et gagne a passer apres le
**13**, dont les crans de stats s'affichent sur la fiche d'equipe. Ce dernier ne touche que la palette
(`donjon-rendu.js`) et le rangement des especes (`server.js`) : il ne croise aucune des
deux chaines, et c'est le seul qu'on puisse mener pendant que tout le reste avance.

A chaque etape : `node --check`, `node test/arcade.js`, `node test/duo.js`, une ligne
dans `CLAUDE.md`, un commit, un push.
