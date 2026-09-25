# Donjon Mystere — feuille d'objectifs

Ce qui manque au donjon par rapport aux vrais jeux, et qu'Antoine a retenu le
25 septembre 2026. Huit objectifs, numerotes **comme la liste d'origine** pour qu'on
s'y retrouve en relisant la conversation : 2, 3, 4, 5, 6, 8, 9, 10.

**Ce qui n'est PAS demande, et qu'on n'ecrit donc pas** :

- **le Ventre** (1) — la faim, les Pommes, mourir affame. La regeneration d'un point
  tous les douze tours reste l'usure du jeu ;
- **les competences IQ et les tactiques** (7) — « attends ici », « va ou tu veux » ;
- **le secours par un ami** (moitie de 10) — pas de lettre de detresse, pas d'equipe de
  sauvetage. Tomber coute ce qu'on portait, et c'est tout.

**Deux objectifs sont demandes ATTENUES** — 4 (statuts) et 5 (meteo) : *moins d'impact
et un peu moins frequents* que dans Explorers of Sky. Les valeurs sont dans leurs
sections, et c'est la seule chose a relire si le jeu devient penible.

---

## Ce qui vaut pour les huit

Aucun de ces huit chantiers n'est libre de ces contraintes. Elles ont toutes ete payees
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

## 2 — Le sac et les objets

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

## 3 — L'argent et la boutique Kecleon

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

## 4 — Les statuts, ATTENUES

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

## 5 — La meteo, ATTENUEE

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

## 6 — Les objets tenus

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

## 8 — Les missions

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

---

## 9 — Le hub entre deux descentes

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

---

## 10 — La defaite qui coute (sans secours)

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

## Ordre de marche

Les dependances ne laissent pas beaucoup de choix :

1. **2 — le sac.** Tout le reste s'y accroche. Rien ne peut etre achete, tenu, gagne en
   mission ni perdu a la mort tant qu'il n'y a pas de sac ;
2. **6 — les objets tenus.** Meme catalogue, meme menu, et ca se verifie tout de suite ;
3. **3 — l'argent et Kecleon.** Il faut un sac pour acheter quelque chose ;
4. **9 — le hub.** Il faut de l'argent a depenser et des objets a ranger pour qu'il ait
   un sens ;
5. **10 — la defaite qui coute.** Elle n'existe qu'une fois qu'il y a un stockage a
   opposer a ce qu'on perd ;
6. **8 — les missions.** Elles vivent dans le hub et paient en argent et en objets ;
7. **4 — les statuts** et **5 — la meteo** sont independants des six autres : ils peuvent
   se faire a tout moment, et les baies du sac leur donnent leur antidote.

A chaque etape : `node --check`, `node test/arcade.js`, `node test/duo.js`, une ligne
dans `CLAUDE.md`, un commit, un push.
