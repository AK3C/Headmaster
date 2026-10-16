# Les echecs — les trois modes, le tournoi a quatre, le debrief

Ce que le jeu d'echecs de l'arcade doit devenir, et pourquoi chaque piece est posee la.
A lire avant de toucher a `public/jeu/echecs/`.
**Au 16 octobre 2026, seul le mode 1 existe** : le reste de cette fiche est une
CONCEPTION, pas un releve. Ce qui est ecrit « decide » l'est ; ce qui est en
**QUESTION OUVERTE** attend une reponse d'Antoine et ne doit pas etre code avant.

---

## Ce qui existe deja (et qui ne bouge pas)

| fichier | role |
|---|---|
| `public/jeu/echecs/regles.js` | le moteur de regles, sans une ligne de DOM : coups legaux, FEN, notation francaise, issues (mat, pat, 50 coups, repetition, materiel) |
| `public/jeu/echecs/pieces.js` | les douze sprites, en data-URL |
| `public/jeu/echecs/index.html` | la page du jeu : plateau, bascule 180°, bandeaux, promotion |
| `test/echecs.js` | 25 controles, dont le perft sur les quatre positions de reference |

**`regles.js` EST LA FONDATION DES TROIS MODES, et c'est pour ca qu'il est a part.**
L'IA a besoin des coups legaux pour chercher ; le debrief a besoin de la notation et des
issues ; l'arbitre du tournoi a besoin de VERIFIER qu'un coup recu est legal — on ne
croit pas un client sur parole. Le meme fichier sert dans la page ET dans Node
(`module.exports` en pied de fichier) : c'est ce qui permet a l'arbitre d'appliquer
exactement les regles que le joueur voit.

---

## Les trois modes, et comment on y entre

La cartouche **Echecs** du rayon ouvre desormais un **MENU** a trois entrees, pas
directement un plateau :

1. **1 v 1 ici** — deux joueurs, un seul ecran, la bascule a 180° (ce qui existe) ;
2. **Contre l'ordinateur** — un joueur, l'IA en face, et un **debrief coup par coup** a
   la fin ;
3. **Tournoi a quatre** — quatre appareils, quatre liens, deux demi-finales simultanees
   puis finale et petite finale.

**UN MENU, ET NON TROIS CARTES DANS LE RAYON.** Le rayon a deja porte cinq lanceurs pour
un seul jeu (le donjon y figurait trois fois) : il fallait choisir entre trois portes
avant de savoir ce qu'il y avait derriere. C'est le MEME jeu d'echecs ; ce qui change,
c'est qui tient les noirs. Le choix se fait donc une fois entre, a l'interieur.

**LE MENU GARDE LA DERNIERE PARTIE EN COURS.** Une partie locale inachevee (deja gardee
dans `localStorage`) doit etre proposee en tete — « reprendre », et non « nouvelle
partie » en premier bouton : on referme la console dix fois par heure.

---

## Mode 2 — contre l'ordinateur

### L'adversaire

**L'IA TOURNE DANS LA PAGE, PAS SUR LE SERVEUR.** Une recherche a quelques coups sur un
plateau de 64 cases est l'affaire de quelques millisecondes en JavaScript ; passer par le
reseau pour ca ajouterait un aller-retour, une panne possible et une dependance a
`pd.service` pour un jeu qui doit marcher dans un cadre ferme. Le fichier sera
`public/jeu/echecs/ia.js`, au-dessus de `regles.js`, sans rien y toucher.

Ce qu'il faut dedans, dans l'ordre de ce qui rapporte :
- une **evaluation** (materiel + tables de position par piece — un cavalier au centre
  vaut mieux qu'un cavalier dans un coin) ;
- une recherche **alpha-beta** avec approfondissement iteratif, bornee par le TEMPS et
  non par la profondeur (sinon le dernier niveau explose sur une position ouverte) ;
- une **recherche de quiescence** sur les prises : sans elle, le moteur s'arrete au
  milieu d'un echange et croit avoir gagne une dame qu'il va rendre au coup suivant.
  C'est l'erreur qui fait qu'une IA « de profondeur 4 » joue comme un debutant ;
- une **ouverture tiree au sort parmi quelques coups raisonnables** sur les trois
  premiers coups, sinon elle rejoue la meme partie a l'identique et on l'apprend par
  coeur.

**ELLE NE DOIT PAS GELER L'ECRAN.** Une recherche d'une seconde dans le fil principal
bloque le rendu et le doigt : elle vivra dans un **Web Worker**, qui recoit une FEN et
rend un coup. C'est aussi ce qui permet de l'utiliser pour le debrief sans bloquer la
page.

### Le debrief coup par coup

Le modele est celui de chess.com : a la fin de la partie, chaque coup est **note** et la
partie se rejoue coup par coup avec un commentaire.

**LA NOTE SE CALCULE PAR DIFFERENCE D'EVALUATION.** Pour chaque demi-coup, on compare
l'evaluation de la position AVANT (meilleur coup trouve par le moteur) et APRES le coup
reellement joue. L'ecart, exprime en centiemes de pion, donne la classe : coup
excellent, bon, imprecision, erreur, gaffe — et « meilleur coup » quand c'est exactement
celui que le moteur avait choisi. Les seuils sont a regler a la main sur de vraies
parties ; les reprendre d'ailleurs sans les verifier donne un debrief qui crie a la
gaffe sur des coups corrects.

**IL SE CALCULE PENDANT LA PARTIE, PAS A LA FIN.** Analyser cinquante positions a la fin
du match fait attendre une minute devant un ecran vide. Le Worker a tout le temps de
travailler pendant que l'humain reflechit : chaque position est evaluee des qu'elle est
jouee, le resultat est garde a cote du coup, et le debrief s'ouvre instantanement.

Ce que le debrief montre, et rien de plus :
- la **courbe d'avantage** le long de la partie (c'est elle qu'on regarde en premier) ;
- la **liste des coups** en notation francaise, avec leur pastille de classe ;
- en tapant un coup : la position a cet instant, et **le meilleur coup a la place** —
  dessine sur le plateau par une fleche, pas decrit en texte.

**QUESTION OUVERTE (A)** — le debrief vaut-il aussi pour le 1 v 1 local et pour les
parties du tournoi, ou seulement pour le mode IA ?

---

## Mode 3 — le tournoi a quatre

### La structure

```
  demi-finale 1   J1 ─┐
                      ├─ gagnant 1 ─┐
                  J2 ─┘             ├── FINALE          (1re et 2e place)
  demi-finale 2   J3 ─┐             │
                      ├─ gagnant 2 ─┘
                  J4 ─┘
                    └─ perdant 1 ─┐
                                  ├── PETITE FINALE      (3e et 4e place)
                       perdant 2 ─┘
```

Les deux demi-finales se jouent **EN MEME TEMPS** : quatre joueurs, quatre ecrans, deux
parties. La seconde ronde ne part que lorsque les DEUX demi-finales sont finies — c'est
une barriere, et elle a une consequence qu'il faut regarder en face : la paire qui finit
en huit minutes attend celle qui en met trente.

**QUESTION OUVERTE (B)** — pendant cette attente, que voit celui qui a fini ? Trois
reponses possibles, et elles ne demandent pas le meme travail : l'arbre du tournoi avec
l'etat des deux matchs ; **le plateau de l'autre partie en direct** (on regarde, on ne
joue pas) ; ou un debrief de sa propre partie. Mon avis : le plateau de l'autre partie —
c'est ce qu'on fait dans un vrai tournoi, et tout est deja la cote serveur.

**QUESTION OUVERTE (C)** — faut-il une **pendule** ? Sans elle, trois personnes peuvent
attendre un quatrieme qui reflechit vingt minutes, et rien ne permet de conclure une
partie abandonnee. Avec elle, il faut choisir une cadence (5 min + 3 s par coup est le
standard pour ce format) et accepter qu'une partie puisse finir au temps.

### Les liens

**UN LIEN PAR JOUEUR**, comme le salon du donjon :

```
  joueur 1   https://<hote>/echecs/<secret>?j=1
  joueur 2   https://<hote>/echecs/<secret>?j=2
  joueur 3   https://<hote>/echecs/<secret>?j=3
  joueur 4   https://<hote>/echecs/<secret>?j=4
```

Trois choses heritees du salon, et aucune n'est negociable :
- **le lien EST le mot de passe** : qui l'a peut prendre la place. C'est la contrepartie
  assumee partout ici ;
- **le joueur 1 n'est pas oblige de passer par son lien** : il ouvre le tournoi depuis
  l'arcade, dans le cadre, et sa place est prise d'office — l'arcade ouvre l'adresse en
  `?j=1`, exactement comme `duoOuvre` ;
- **les quatre liens se copient d'un geste** depuis l'arcade (le donjon le fait deja avec
  `duoLiens`, et il a fallu une correction pour qu'il les donne TOUS : on partait du
  principe que l'autre serait toujours sur cet iPad-la).

**QUESTION OUVERTE (D)** — chaque joueur tape-t-il un **nom** en arrivant, ou en
recoit-il un (le serveur sait deja tirer des noms de Pokemon sans doublon) ? L'arbre du
tournoi n'est lisible que si les quatre places ont un nom ; « joueur 3 » ne se retient
pas pendant vingt minutes.

### L'animation de matchmaking

Quand les quatre places sont prises, l'ecran ne doit PAS passer directement au plateau :
les quatre pastilles se posent, se melangent, et les paires se forment sous les yeux —
puis le plateau arrive. Ca dure deux secondes et ca fait trois choses a la fois : tout le
monde comprend qui joue contre qui, personne ne se demande si le quatrieme est arrive, et
l'instant ou la partie commence est le MEME pour les deux adversaires.

**QUESTION OUVERTE (E)** — les paires sont-elles **tirees au sort** (c'est ce que
l'animation raconte, et c'est plus juste) ou fixees par l'ordre d'arrivee (J1 contre J2,
J3 contre J4) ? Et **les couleurs** : tirees au sort aussi, ou le joueur de rang
impair prend les blancs ?

### L'arbitre

**L'ARBITRE EST SUR LE SERVEUR, ET IL EST LE SEUL A DIRE CE QUI EST VRAI.** La page
envoie une INTENTION (« je joue e2e4 »), le serveur verifie avec `regles.js` que le coup
est legal POUR CE JOUEUR, l'applique, et diffuse la nouvelle position aux deux. Un client
qui enverrait un coup impossible ne casse rien : il est refuse. C'est la meme raison
qu'au donjon — deux simulations divergent, il faut un seul cerveau — avec un argument de
plus ici : aux echecs, l'autre joueur a un interet direct a tricher.

**OU CA TOURNE.** Le seul port ouvert sur Internet avec quelque chose derriere est le
**443**, tenu par `duo.service` (`bin/duo.js`). Deux processus ne peuvent pas l'ecouter
ensemble : le tournoi vivra donc **dans ce processus-la**, sous `/echecs/`, en gardant sa
charte — ni agents, ni `/api/shell`, ni fichiers hors `public/jeu`. C'est ce qui rend ce
port ouvrable sans danger, et ca ne doit pas changer pour un jeu d'echecs.

**QUESTION OUVERTE (F)** — d'accord pour loger le tournoi dans `duo.service` (donc un
`systemctl restart duo.service` qui coupe une partie de donjon en cours lors d'un
deploiement), ou preferes-tu un service a part et un reverse proxy devant le 443 ?

### Ce qui casse, et ce qu'on en fait

- **UN JOUEUR FERME SON ONGLET.** Le salon du donjon mesure l'absence par le flux ouvert
  (dix secondes sans flux et la place repasse a la machine). Aux echecs, la place NE DOIT
  PAS etre reprise par un automate : la partie attend, l'adversaire voit « deconnecte »,
  et le joueur retrouve sa partie en rouvrant son lien — c'est pour ca que l'etat vit
  cote serveur. **QUESTION OUVERTE (G)** : au bout de combien de temps declare-t-on
  forfait ? (Avec une pendule, la question se resout d'elle-meme : le temps court.)
- **LE SERVICE REDEMARRE** (un deploiement, un `restart`). Le donjon perd sa partie en
  cours ; un tournoi a quatre qui disparait parce qu'on a pousse du code est une autre
  affaire. L'etat du tournoi — l'arbre, les deux parties en FEN, les coups joues — doit
  donc etre **ecrit sur le disque a chaque coup** et relu au demarrage. Une FEN fait
  70 octets, il n'y a aucune raison de s'en priver.
- **TROIS JOUEURS SEULEMENT.** **QUESTION OUVERTE (H)** : peut-on lancer a trois (l'IA
  prend la quatrieme place — le mode 2 l'aura de toute facon), ou le tournoi attend-il
  ses quatre humains ?
- **LA PAGE SERVIE SANS EN-TETE DE CACHE.** Deja paye au salon : `duo.html` partait sans
  consigne de cache, un navigateur en invente alors une, et l'ami recevait une page de
  trois jours avec un `donjon-rendu.js` tout neuf — deux moities de version dans la meme
  page. Toute page du tournoi part en **`no-store`**.
- **AUCUN INSTANT NE TRAVERSE LE RESEAU — QUE DES AGES.** L'autre lecon du salon : les
  horloges de deux appareils ne sont pas a l'heure l'une de l'autre. Une pendule qui
  voyagerait en « heure de depart » afficherait des minutes de travers ; elle voyage en
  **temps restant**.

---

## L'ordre de marche propose

1. le **menu a trois entrees** (sans les modes 2 et 3 : deux entrees grisees qui disent
   ce qui arrive) — c'est ce qui rend le reste ajoutable sans rien casser ;
2. l'**IA** (`ia.js` + Worker), mode 2 jouable sans debrief ;
3. le **debrief** (il reutilise l'evaluation de l'IA, donc il vient apres, et pas avant) ;
4. le **tournoi** : d'abord deux joueurs sur deux appareils (une seule partie en ligne),
   ensuite seulement l'arbre a quatre et l'animation. Un tournoi a quatre qui ne sait pas
   encore faire jouer DEUX personnes n'est pas debogable.

Chaque etape se termine par son banc : `test/echecs.js` pour les regles (il existe),
un banc pour l'IA (elle doit trouver un mat en un, ne pas pendre sa dame, et finir dans
le temps qu'on lui donne), et un banc d'arbitre pour le tournoi (un coup illegal est
refuse, une partie finie fait avancer l'arbre, un redemarrage ne perd rien).
