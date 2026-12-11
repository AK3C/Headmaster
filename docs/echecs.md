# Les echecs — les trois modes, le tournoi a quatre, le debrief

Ce que le jeu d'echecs de l'arcade doit devenir, et pourquoi chaque piece est posee la.
A lire avant de toucher a `public/jeu/echecs/`.
**Au 3 decembre 2026, les modes 1 et 2 existent**, avec l'interface et le debrief de
chess.com (section suivante) ; **le mode 3 (le tournoi a quatre) reste une CONCEPTION**,
pas un releve. **Les huit questions de conception ont ete tranchees par Antoine le
16 octobre 2026** et sont ecrites ici comme des decisions : ce qui suit se code tel
quel, sans redemander.

---

## L'INTERFACE DE CHESS.COM (3 decembre 2026) — fait

Demande d'Antoine : « reprendre exactement le style de chess.com ; pour chaque coup un
icone a cote de la piece jouee, style Brillant, Bon, pour savoir la qualite du coup, avec
une explication texte detaillee si je clique dessus ».

### Ce qui a change a l'ecran

Le damier passe du **noir et blanc** de la photo de reference (17 octobre 2026) au
**vert de chess.com** (`#ebecd0` / `#739552`), et les sprites perdent leur
`grayscale(1)`. Le dernier coup et la selection restent un **voile jaune** ; les
destinations deviennent des **ronds gris translucides** — un vert sur un damier vert ne
se voit plus.

La page gagne **une colonne** : la feuille de partie, a droite au-dela de 860 px, en
dessous du plateau en deca. Elle porte le nom de l'ouverture, les coups par paires avec
leur numero, l'explication quand on en ouvre une, et la barre de navigation
(⏮ ◀ ▶ ⏭, le retournement, l'annulation, « nouvelle partie »). Le plateau gagne une
**jauge d'avantage** a sa gauche, et les bandeaux deviennent des **cartes joueur**
(avatar, nom, pieces prises, avantage materiel `+3`, precision en fin de partie).

### LES PIECES (4 decembre 2026) — vectorielles, et PAS celles de chess.com

Antoine a envoye une capture de chess.com : « copie exactement ces sprites ». **On ne
l'a pas fait, et c'est delibere** : les fichiers d'images de chess.com sont les leurs,
on ne les recopie pas et on ne les redessine pas a l'identique. Ce qu'on a fait a la
place donne le meme resultat a l'oeil, parce que c'est le meme dessin d'origine : le
**Staunton** de 1849, dont la forme appartient a tout le monde.

Le jeu retenu est celui de **Cburnett, CC BY-SA 3.0** — celui de Wikipedia et de
Lichess. Memes silhouettes, meme aplat cerne de noir. **L'attribution est obligatoire**
et elle est a DEUX endroits : l'en-tete de `pieces.js`, et une ligne a l'ecran en pied du
menu (`EC_PIECES_CREDIT`, posee dans `#ecCredit`). Ne la retire pas, c'est la condition
de la licence.

**TOUT LE CALCUL D'ECHELLE EST TOMBE AVEC LE PIXEL ART**, et c'est la vraie
simplification. L'ancienne planche avait douze sprites de tailles differentes
(`l` x `h` pixels d'art) : il fallait les rapporter a la case (`--px`, `--l`, `--h`,
`--ha`), descendre chaque piece pour que son PIED touche le bas (`--d`), reserver dans
`ecTaille` la marge de ce qui depassait sur la rangee du dessus (`EC_DEBORD`, 20 % de la
hauteur), trier les `z-index` par rangee pour que les dames passent dans le bon ordre
— et depuis le passage au damier vert, **recadrer un socle** (`EC_PIECE_SOCLE`) : les
deux dernieres rangees de pixels de chaque sprite etaient un petit tapis VERT VIF, que
le `grayscale` d'avant faisait passer pour une ombre et qui etait devenu douze bandes de
gazon. Les douze dessins vectoriels sont cadres dans le **meme carre de 45 sur 45**, deja
a l'echelle les uns des autres : une piece est un carre de la taille de sa case. Plus de
`--px`, plus de `--d`, plus de `z-index`, plus de socle — et **le plateau est 13 % plus
grand**, la marge de debordement n'ayant plus de raison d'etre.

Deux choses mesurees, a ne pas reregler au jugé :

- **le `viewBox` est AJOUTE a chaque SVG** a la generation. La planche d'origine ne porte
  que `width`/`height` — sans `viewBox`, l'image reste a 45 px et refuse de grandir avec
  la case. Et la balise d'ouverture n'est pas la meme sur les douze (le roi blanc n'a pas
  d'attribut `version`) : la reecrire par correspondance litterale ratait une piece sur
  douze, en silence. C'est une **regex sur `<svg …>`** ;
- **les pieces sont posees a 92 %, pas a 100 %.** Releve sur la capture d'Antoine, un
  cavalier occupe 68 % de la largeur de sa case et une tour 59 % ; ce jeu-ci les dessine
  a 76 % et 64 % dans son carre. A 100 %, une rangee pleine se touchait presque. Le
  facteur 0,92 ramene les deux largeurs exactement sur celles de la capture.

Les couleurs du damier sont elles aussi **relevees au pixel** sur la capture :
`#ececd0` et `#779557` (on avait approche a l'oeil, a un ou deux points pres).

### Les dix pastilles, et ou se decide leur couleur

Tout est dans **`public/jeu/echecs/notes.js`**, qui ne connait ni le DOM ni le dessin :
la table des dix classes (couleur, symbole, mot), les seuils, le livre d'ouvertures, le
classement d'un coup et le texte detaille. `test/echecs-notes.js` le prouve dans Node,
sans navigateur.

| classe | quand | couleur |
|---|---|---|
| **Brillant** `!!` | un sacrifice d'au moins 1,5 pion que le moteur approuve | turquoise |
| **Trouvaille** `!` | le seul coup qui tenait (1,2 pion d'ecart avec le deuxieme) | bleu |
| **Meilleur coup** | exactement le coup du moteur | vert |
| **Excellent** / **Bon** | moins de 0,20 / 0,50 pion laches | vert |
| **Theorie** `♟` | le coup est dans le livre | brun |
| **Imprecision** `?!` / **Erreur** `?` / **Gaffe** `??` | 0,50 / 1,20 / 3,00 pion | jaune, orange, rouge |
| **Occasion manquee** `✗` | une partie gagnee qui ne l'est plus, sans rien avoir donne | rouge clair |

Trois decisions a ne pas defaire, chacune payee par une panne :

- **LA PERTE SE LIT SUR UNE SEULE RECHERCHE** (`ecIaRacine`, nouveau dans `ia.js`), qui
  rend le score de **chaque** coup de la position a la **meme profondeur**. L'ancien
  debrief soustrayait deux appels separes (avant / apres) : ils ne finissaient pas a la
  meme profondeur, et le meme coup correct ressortait « imprecision » une fois sur
  quatre. C'est elle aussi qui donne l'ecart avec le deuxieme coup (la trouvaille) et la
  liste des solutions de rechange. Le prix : fenetre PLEINE sur chaque coup de la racine,
  donc deux a trois fois les noeuds d'une recherche ordinaire.
- **LA THEORIE PASSE AVANT LA MACHINE.** A quatre plis, le moteur desapprouve des
  ouvertures vieilles de deux siecles — il criait « imprecision » sur l'espagnole. Un
  coup du livre est marque THEORIE et n'est pas note. **Deux questions distinctes** :
  « ce coup est-il de la theorie ? » se demande sur la suite EXACTE jusqu'a lui
  (`ecNoteOuverture`), « quelle ouverture joue-t-on ? » sur le plus long prefixe connu
  (`ecOuvertureNom`) — les confondre laissait le bandeau vide a la reouverture de l'app.
- **BRILLANT N'EST PAS « TRES BON »** : c'est un sacrifice qui marche, et ca ne se lit
  pas dans le score (un bon coup et un sacrifice brillant ont la meme perte nulle). Il
  faut compter le materiel APRES la meilleure riposte (`ecIaSacrifie`). Sans ce calcul,
  « Brillant » devient un synonyme de « Meilleur coup ».

### Comment c'est calcule pendant la partie

**DEUX OUVRIERS, PAS UN.** L'un joue (l'IA cherche son coup), l'autre note (chaque
position, l'une apres l'autre, dans l'ordre de la partie). Un seul les ferait attendre
l'un l'autre : le coup de l'IA arriverait apres la note du coup precedent, soit une
demi-seconde de retard a chaque fois pour un calcul dont personne n'attend le resultat.

**900 ms ET QUATRE PLIS PAR POSITION.** A 500 ms le navigateur ne finissait que la
profondeur 2 — une recherche a deux plis ne voit que la riposte immediate, elle note donc
« bon » un coup qui perd une piece en deux temps. La note ne vaut que ce que vaut la
recherche. Personne n'attend ce calcul : il tourne pendant que l'adversaire reflechit.

**LE COUP DE L'OUVRIER VOYAGE EN TEXTE** (`e2e4`), et la page le **retrouve dans ses
propres coups legaux**. Un coup porte `roque`, `ep` et `double` : reconstruit en
`{de, vers}`, un roque deplace le roi sans sa tour et une prise en passant laisse le pion
mange sur le plateau. Meme regle pour `racine`. **Un oubli de `uci` cote ouvrier a fait
reflechir l'IA sans jamais jouer** — la page jetait silencieusement chaque reponse.

**CE QUI EST GARDE DANS LE NAVIGATEUR** (`pd_echecs`, version 3) : la partie et les
pastilles, mais **pas `racine`** (quarante listes de trente coups). A la reouverture, la
pastille est la ; ouvrir son explication remet le coup **en tete de file** et le panneau
se remplit quand la reponse arrive.

### L'explication detaillee

Elle se calcule **au clic**, pas pendant la partie (`ecNoteExplique`) : il y a quarante
coups et on en ouvre trois ou quatre, et le texte peut alors s'autoriser une recherche de
plus pour montrer la **suite** du meilleur coup. Elle rend une structure, pas du HTML.
Blocs : ce que dit le moteur (les deux scores **du point de vue des blancs**, comme la
jauge — en interne ils sont du point de vue de celui qui joue), pourquoi cette pastille,
le coup a jouer avec sa variante, le plan, les autres coups avec leur score, et ce qu'il
faut retenir. Le coup joue **figure toujours** dans les autres coups, avec son rang.

**UNE FLECHE VERTE** montre le meilleur coup sur le plateau. Elle est accrochee a
`MONTRE` (l'explication ouverte), **pas** a « on relit » : calee sur la relecture, elle ne
s'affichait jamais pour le dernier coup joue — celui qu'on ouvre neuf fois sur dix.

### LE NIVEAU, L'INDICE ET LE LIVRE (7 decembre 2026)

#### Le livre d'ouvertures disait des noms faux

**UNE VARIANTE NE SE NOMME PAS SUR DEUX COUPS.** Le premier livre accrochait des noms
celebres a des prefixes de deux ou trois coups, et cinq d'entre eux etaient donc faux :
`1.e4 c5 2.Cf3 d6` etait annonce « Najdorf » (il faut aller jusqu'a 5...a6),
`3.Cc3` dans la francaise « Winawer » (il faut 3...Fb4), `1.e4 e5 2.Cf3 Cc6 3.Cc3` « les
quatre cavaliers » (ce sont les TROIS, il manque 3...Cf6), et ainsi de suite. Le livre
est passe de 60 a **125 entrees**, chaque nom accroche au coup qui le DEFINIT, et les
prefixes courts portent un nom de famille (« Sicilienne », « Indienne ») au lieu d'une
variante inventee.

Le banc rejoue les 125 lignes sur un vrai plateau : une faute de frappe dans une entree
ne se verrait jamais a l'usage — l'entree ne serait simplement jamais atteinte.

#### Le niveau de l'adversaire, en Elo

Neuf paliers, **de 200 a 2500 par tranches de 300** (`EC_ELO` dans `ia.js`), choisis dans
le menu avant de lancer et gardes a part de la partie (`pd_echecs_elo`) : on veut
retrouver SON niveau en lancant une partie neuve, pas celui de la derniere jouee.

**CE QUE CES CHIFFRES SONT : des cibles, pas des Elo mesures.** Personne n'a fait jouer ce
moteur contre des joueurs classes. Ne pas les presenter autrement.

**LA COLONNE QUI SEPARE DEUX PALIERS VOISINS EST `fautes`, PAS LA PROFONDEUR.** Un premier
reglage montait la profondeur par paliers de deux (1,1,2,2,3,3,4,5,6) et les niveaux
marchaient par PAIRES — 200 et 500 rendaient la meme perte moyenne (1,50 et 1,57 pion),
800 et 1100 aussi, et 500 jouait meme tres legerement moins bien que 200. La profondeur
ecrase tout le reste quand elle change, et ne fait rien quand elle ne change pas.

**ET LA PROFONDEUR SEULE NE DESCEND PAS A 400 ELO** : meme a un pli, le moteur ne pend
jamais une piece en un coup. C'est `fautes` (probabilite de ne pas jouer son meilleur
coup) et `fenetre` (de combien le coup choisi peut etre moins bon) qui donnent un
debutant credible. `ecIaRacine` rend deja le score de chaque coup : la faute ne coute
donc aucune recherche de plus.

**LES SCORES SONT BORNES A ±20 PIONS AVANT D'ETRE COMPARES A LA FENETRE**, et cette ligne
fait la difference entre un debutant credible et un debutant qui mate toujours. Un mat
vaut 99 999 : aucune fenetre, meme de dix pions, n'y laisse entrer un coup qui ne mate
pas — le palier 200 trouvait donc TOUS les mats en un.

Mesure (perte moyenne par coup contre une reference profonde, c'est-a-dire ce que le
debrief montre au joueur) : **1,26 · 1,07 · 0,77 · 0,27 · 0,16 · 0,07 · 0,07 · 0,00 ·
0,00** pion. La courbe est dans le bon sens. **Au-dessus de 1400, la mesure sature** : la
reference n'est pas assez forte, et avec `fautes` a 0,07 il faut bien plus d'echantillons
qu'on ne peut s'en payer pour separer deux voisins. Les paliers hauts different
reellement (profondeur 3 a 6), on ne sait simplement pas le DEMONTRER. Le banc
(`test/echecs-ia.js`) compare donc des paliers **ecartes de trois crans** — exiger des
voisins donnerait un banc qui clignote — et remplace `Math.random` par un tirage a
graine fixe, sans quoi un banc qui mesure une IA qui se trompe expres passerait un jour
et echouerait le lendemain.

#### L'indice

Un bouton 💡 en pied de panneau, **en deux temps** : premier appui, la PIECE a jouer
s'allume d'un anneau bleu ; second appui, la fleche vers sa case ; troisieme, on efface.
Tout donner d'un coup reviendrait a jouer a la place du joueur, alors que savoir quelle
piece bouger laisse encore tout le travail interessant.

**L'INDICE VIENT DU MOTEUR A PLEINE FORCE, PAS DE L'ADVERSAIRE.** Le demander au niveau
regle (200 Elo) rendrait le coup qu'un debutant jouerait : ce ne serait pas un indice.
Il n'existe qu'en partie vivante et quand c'est a nous (`ecIndicePossible`) — en
relecture il n'a aucun objet, et pendant que l'ordinateur reflechit il porterait sur une
position qui va changer. Il s'efface a chaque coup, annulation, navigation et nouvelle
partie : un indice qui survit a son coup designe une piece au hasard.

### LES PARTIES A L'AVEUGLE (8 decembre 2026)

Demande d'Antoine : « m'entrainer aux parties de tete — un echiquier vide ou je tape une
case puis une autre, les coups adverses en notation, et je rallume quand je veux pour
verifier ».

**CE QUI DECIDE DE TOUT : EN AVEUGLE, ON NE CALCULE PAS LES COUPS LEGAUX.** L'interface
ordinaire allume les destinations des qu'on tape une piece — et ces points lumineux
DISENT OU SONT LES PIECES. Un mode aveugle qui les garderait ne cacherait que les
sprites : il suffirait de taper les 64 cases pour relever la position entiere. `DESTS`
reste donc vide, et le coup se nomme par ses deux cases, a l'aveuglette.

**ON CACHE TOUT CE QUI EST SUR LE PLATEAU, pas seulement les pieces.** Le voile jaune du
dernier coup dirait de quelle case a quelle case l'adversaire a joue, le halo rouge de
l'echec dirait ou est le roi, la pastille de qualite dirait la case d'arrivee : trois
fuites qui rendraient l'exercice sans objet. Ce qui reste, et qui est indispensable, ce
sont les **reperes a1…h8**.

**LE REFUS NE DIT JAMAIS POURQUOI.** On se trompe souvent en aveugle ; le message est
« e2e5 — coup impossible » et rien d'autre. « Il n'y a pas de piece en e2 » serait un
aveu gratuit sur la position, alors que « impossible » n'apprend que ce que la tentative
apprenait deja. La premiere case est d'ailleurs retenue **sans verifier qu'il y a une
piece dessus** : verifier reviendrait a repondre case par case.

Trois details qui font le mode :
- `AVEUGLE` (le mode, une preference gardee dans `pd_echecs_aveugle`) et `OEIL` (le coup
  d'oeil) sont **separes** : on rallume dix fois dans une partie sans vouloir quitter le
  mode. Tout le dessin passe par `ecMontre()`, qui vaut `!AVEUGLE || OEIL` ;
- **les coups d'oeil sont COMPTES** (`OEILS`). C'est la seule mesure honnete de
  l'exercice : une partie finie sans avoir rallume n'a rien a voir avec une partie ou
  l'on a verifie a chaque coup. Le chiffre repart a zero avec la partie ;
- **la fin de partie rallume** : on veut voir la position finale, et il n'y a plus rien a
  retenir.

Ce qui reste visible et qu'on peut vouloir changer un jour : les **pieces prises** sur
les cartes joueur et la **jauge d'avantage**. Ce ne sont pas des informations de plateau
(elles se deduisent de la feuille de partie), mais ce sont des bequilles.

### LE NOIR TOTAL, ET DEUX COUPS SEULEMENT (10 decembre 2026)

**A L'AVEUGLE, LA FEUILLE DE PARTIE SE REDUIT AUX DEUX DERNIERS DEMI-COUPS** — le sien
et celui d'en face. La liste entiere etait une bequille au moins aussi forte que le
plateau : on la relit du debut pour reconstruire la position au lieu de la tenir en
tete, et l'exercice n'a plus d'objet. Le coup d'oeil (`ecMontre`) rend tout.

**LA BORNE EST AU DEMI-COUP, PAS A LA PAIRE.** Les lignes de la feuille vont par deux
(blanc, noir) : se contenter de demarrer a la derniere PAIRE masquait le coup de
l'adversaire des que le nombre de demi-coups etait impair — on venait de jouer, et la
reponse d'en face avait disparu de l'ecran. On part donc de la ligne qui CONTIENT
l'avant-dernier demi-coup, et `ecDemi` vide les cellules d'avant.

**LE NOIR TOTAL** (bouton ⬛, visible seulement a l'aveugle) eteint tout : ni damier, ni
reperes, ni cartes, ni panneau — un ecran noir, les deux derniers coups en grand, et
c'est tout. Le fond est le NOIR franc et non le brun de l'app : sur un ecran OLED il
s'eteint pour de bon.

**IL FALLAIT UNE SAISIE AU CLAVIER, ET CE N'EST PAS UN AJOUT GRATUIT.** Le mode aveugle
ordinaire laisse un damier vide et ses reperes : on vise une case au doigt. Ici il ne
reste rien — donc plus rien a viser. Le coup s'ecrit donc en notation (`Cf3`, `exd5`,
`O-O`, `e8=D`) ou en deux cases (`g1f3`), ce qui est de toute facon la facon dont se
jouent les vraies parties a l'aveugle : l'arbitre annonce.

**ON N'ANALYSE PAS LA NOTATION, ON LA COMPARE** (`ecLitCoup`) : pour chaque coup legal on
demande sa notation a `ecNotation` et on regarde si elle correspond. Ecrire un analyseur
voudrait dire reimplementer la desambiguisation (`Cbd2`), le roque, la promotion et la
prise en passant — tout ce que `regles.js` sait deja faire, et qu'il saurait faire
DIFFEREMMENT au premier desaccord. Un texte qui correspond a plusieurs coups est une
promotion ecrite sans sa piece (`e8`) : on ouvre le choix habituel plutot que de deviner
la dame, une sous-promotion gagnant des finales.

**LA CROIX ✕ RAMENE AU MENU ET N'ABANDONNE RIEN.** La partie reste gardee, « Reprendre »
la rouvre telle quelle. Une croix qui jetterait la partie serait un piege, d'autant
qu'elle est a cote des boutons qu'on tape en jouant. Elle a oblige a sortir l'etat du
menu dans `ecMenuEtat` : il vivait dans le bloc de demarrage, et n'etait donc juste
qu'a la PREMIERE ouverture.

**L'OEIL MONTRE TOUT, MEME EN NOIR** (11 decembre 2026). Il ne faisait rien dans ce
mode : il basculait bien `OEIL`, mais la classe CSS `noir` restait posee et le damier
restait masque — on appuyait et il ne se passait rien. La cause est une confusion entre
**deux questions** qui se repondaient par la meme variable :

| | |
|---|---|
| `NOIR` | le mode noir est-il PRIS ? (c'est lui qui porte la saisie au clavier) |
| `ecEcranNoir()` | l'ecran est-il effectivement ETEINT en ce moment ? |

La classe CSS et le placement des boutons suivent desormais la SECONDE. L'oeil fait donc
ce qu'il fait partout ailleurs — tout montrer, damier, pieces, cartes et feuille de
partie — et un second appui ramene droit a l'ecran noir, **curseur rendu au champ de
saisie** : on y revient pour jouer, pas pour regarder.

Deux consequences a tenir si l'on y retouche :
- **le placement des boutons suit CE QU'ON VOIT, pas le mode.** Le panneau reparait quand
  on rallume ; laisser les cinq boutons dans le cadre flottant les montrerait par-dessus
  une barre a laquelle il en manquerait cinq ;
- **l'oeil doit rappeler `ecPlace` et `ecTaille`** en mode noir, pas seulement
  `ecDessine` : il change la mise en page entiere, de l'ecran noir au plateau et retour.

**LE NOIR N'EST PAS GARDE D'UNE SESSION A L'AUTRE** (contrairement a l'aveugle et au
repli) : rouvrir l'app sur un ecran entierement noir se lit comme une panne, pas comme
un reglage.

### LES REPERES SORTENT DU DAMIER, ET LA LISTE SE REPLIE (8 decembre 2026)

**LES REPERES SONT EN MARGE** : une colonne de rangs a gauche, une rangee de colonnes
dessous, un coin vide. Le plateau occupe la case (1,2) d'une petite grille. Dans les
cases, ils se posaient SUR le damier — un caractere dans l'angle de chaque case du bord,
qu'on confondait avec une marque de jeu, et qui genait surtout la lecture a l'aveugle ou
ils sont la seule chose qui reste.

Deux consequences a connaitre :
- **les gouttieres sont en pixels FIXES** (`16px` et `15px`, `EC_REP_L` / `EC_REP_H`) et
  non en `auto` : `ecTaille` doit les retirer du budget AVANT de calculer le cote du
  plateau, et une largeur dictee par le contenu n'est connue qu'APRES la mise en page —
  on mesurerait alors un plateau deja pose ;
- **les reperes ne tournent plus avec le plateau, on REECRIT leur texte** (`ecReperes`).
  Les contre-tourner par CSS, comme on le faisait dans les cases, mettrait les chiffres a
  l'envers de leur propre rangee.

**LA LISTE DES COUPS SE REPLIE** (bouton ☰). Le panneau disparait en entier et `ecTaille`
recalcule. **La barre de boutons vit DANS le panneau** : la masquer emporterait l'oeil,
l'indice et le deplier lui-meme — on se retrouverait enferme avec un grand plateau et
aucun moyen d'en sortir. Les trois boutons qui servent en jouant sont donc **deplaces**
dans un cadre flottant (`ecPlace`, `#ecFlot`), et non recopies : un bouton copie veut
dire deux identifiants, deux branchements, et un jour les deux qui divergent. Taper une
pastille sur le plateau **deplie** d'office, sinon le panneau se remplirait derriere un
`display:none`.

**CE QUE LE REPLI RAPPORTE DEPEND DE LA FORME DE LA FENETRE, et il faut le savoir** —
mesure : **+96 %** de cote en 820 x 560, **+185 %** en paysage telephone (780 x 390, ou
le plateau tombait a 80 px avec la liste ouverte), **+6 %** en 900 x 700 et **0 %** en
1000 x 640. Le repli rend de la LARGEUR (ou de la hauteur sur un ecran etroit) ; quand
c'est deja la hauteur qui limite, il n'y a rien a gagner. Sur un **telephone en
portrait, le gain est nul** : le plateau occupe deja toute la largeur de l'ecran. Ce
n'est pas un defaut a corriger, c'est de la geometrie.

### Deux pannes du 7 decembre 2026

**« PARTIE NULLE PAR REPETITION » AU TROISIEME COUP D'UNE PARTIE NEUVE.** La regle etait
juste, le compteur etait juste — c'est ce qu'on comptait qui etait faux. `ecCle` collait
le plateau avec `plateau.join('')`, et une case vide y est une chaine VIDE :
`['', '', 'P'].join('')` rend `'P'`. Les vides s'evaporaient, la cle ne gardait donc que
la **suite des pieces sans leurs cases**, et un pion en a3 rendait exactement la meme
chaine qu'un pion en b3. Mesure sur 18 000 positions tirees au hasard : **une cle sur
dix** designait deux positions differentes — trois fausses rencontres suffisaient a
declarer la nulle. Les cases vides s'ecrivent desormais `.`, et la cle fait toujours
64 caracteres. Conséquence sans gravite a connaitre : la forme de la cle a change, les
cles gardees dans `pd_echecs` par une partie d'avant ne correspondent plus aux neuves.

**LE PLATEAU RETRECISSAIT A CHAQUE COUP.** Sous 860 px, le panneau etait en hauteur
automatique sous un `max-height` : il grandissait d'une ligne a chaque coup joue,
`ecTaille` remesurait, et le plateau fondait — 299 px au premier coup, 226 px au
huitieme, mesure sur une fenetre de 820 sur 560. On jouait en regardant son plateau
diminuer, et c'etait la feuille de partie qui le mangeait. Le panneau a maintenant une
**base fixe** (`flex:0 0 38%`, et 58 % quand l'explication est ouverte) : la liste DEFILE
dedans au lieu de pousser, et le plateau fait la meme taille du premier coup au dernier.
Contrepartie assumee : en debut de partie le panneau est en partie vide, la ou il
s'ajustait au contenu. Un plateau stable vaut mieux qu'un plateau grand deux coups.

**REGLE GENERALE QUI VAUT POUR LES DEUX :** rien de ce qui GRANDIT avec la partie (la
feuille de coups, les pieces prises, le bilan) ne doit entrer dans le calcul de la taille
du plateau.

### Les pieges de mise en page deja payes

- **`ecTaille` se rappelle quand le panneau s'ouvre, et APRES que le texte est pose.**
  Appelee sur un panneau encore vide, elle mesurait une boite de trente pixels : le
  plateau gardait sa taille, le texte arrivait derriere, et sur telephone le plateau
  sortait par le haut de l'ecran.
- **Sur telephone, l'explication prend le corps du panneau et DEFILE dedans**
  (`flex:1` + `min-height:0`). A sa hauteur naturelle elle poussait la barre de
  navigation hors de l'ecran — au moment precis ou l'on relit la partie. La liste des
  coups garde **deux lignes** : a zero, le coup suivant devenait intapable.
- **La jauge est DANS l'aire du plateau.** Dans un parent commun, elle restait plaquee au
  bord gauche de la fenetre pendant que le plateau se centrait : dix centimetres de vide
  entre les deux, et une barre qu'on prenait pour un chargement.
- **La barre de boutons est sur deux rangees** : sept boutons sur une ligne dans un
  panneau de 300 px laissaient 55 px au bouton vert, et « Nouvelle » y etait coupe.

### Ce qui n'a pas bouge

La **bascule a 180°** du 1 v 1 reste : chess.com ne la fait pas (on y joue seul devant
son ecran), ici deux joueurs se font face autour d'un iPad. La carte du haut reste
retournee en 1 v 1 — elle appartient a celui d'en face —, et droite en mode IA. Le
bouton ⇅ retourne le plateau a la main et **gagne toujours** sur l'automatisme.

---

## Ce qui existe deja (et qui ne bouge pas)

| fichier | role |
|---|---|
| `public/jeu/echecs/regles.js` | le moteur de regles, sans une ligne de DOM : coups legaux, FEN, notation francaise, issues (mat, pat, 50 coups, repetition, materiel) |
| `public/jeu/echecs/ia.js` | l'evaluation, la recherche alpha-beta, la recherche **a la racine** (`ecIaRacine`), le materiel et le sacrifice (`ecIaMateriel`, `ecIaSacrifie`), le coach |
| `public/jeu/echecs/notes.js` | les dix pastilles : la table des classes, les seuils, le livre d'ouvertures, le classement d'un coup, le texte detaille, le bilan de fin de partie |
| `public/jeu/echecs/ouvrier.js` | l'IA dans un fil a part : `coup`, `analyse`, et `racine` (la note) |
| `public/jeu/echecs/pieces.js` | les douze pieces en SVG (jeu Cburnett, CC BY-SA 3.0), en data-URL, et le credit a afficher |
| `public/jeu/echecs/index.html` | la page du jeu : plateau, cartes joueur, jauge, feuille de partie, pastilles, explication |
| `test/echecs.js` | 28 controles, dont le perft sur les quatre positions de reference et la **cle de position** (les cases vides doivent y figurer, voir plus bas) |
| `test/echecs-ia.js` | 26 controles du moteur de recherche, dont l'**echelle des niveaux** en Elo |
| `test/echecs-notes.js` | 57 controles de la note d'un coup : la regle (pure), la mesure (sur de vraies positions), le livre, les textes, le bilan |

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

### Le debrief coup par coup — FAIT le 3 decembre 2026

Voir la section **« L'interface de chess.com »** en tete de fiche : c'est le releve de ce
qui a ete code. Ce qui suit etait la conception, et elle a tenu — a une correction pres,
ecrite en gras plus bas (la perte se lit sur UNE recherche, pas deux).

Le modele est celui de chess.com : a la fin de la partie, chaque coup est **note** et la
partie se rejoue coup par coup avec un commentaire.

**LA NOTE SE CALCULE PAR DIFFERENCE D'EVALUATION — MAIS DANS UNE SEULE RECHERCHE**
(correction du 3 decembre 2026 : telle qu'ecrite ci-dessous, en deux appels separes, elle
donnait une « imprecision » sur un coup correct une fois sur quatre, les deux recherches
ne finissant pas a la meme profondeur. Voir `ecIaRacine`.) Pour chaque demi-coup, on
compare l'evaluation de la position AVANT (meilleur coup trouve par le moteur) et APRES le
coup reellement joue. L'ecart, exprime en centiemes de pion, donne la classe : coup
excellent, bon, imprecision, erreur, gaffe — et « meilleur coup » quand c'est exactement
celui que le moteur avait choisi. Les seuils sont a regler a la main sur de vraies
parties ; les reprendre d'ailleurs sans les verifier donne un debrief qui crie a la
gaffe sur des coups corrects.

**IL SE CALCULE PENDANT LA PARTIE, PAS A LA FIN.** Analyser cinquante positions a la fin
du match fait attendre une minute devant un ecran vide. Le Worker a tout le temps de
travailler pendant que l'humain reflechit : chaque position est evaluee des qu'elle est
jouee, le resultat est garde a cote du coup, et le debrief s'ouvre instantanement.

**A LA FIN D'UNE PARTIE, UN SEUL BOUTON FAIT TOURNER TROIS VUES** (decide le 16 octobre
2026) : **ma partie** (le plateau final, qu'on veut souvent relire), **l'autre partie**
(le meme spectateur que pendant le jeu) et **l'analyse**. C'est le meme bouton que celui
qui servait a aller voir l'autre plateau pendant la partie — il gagne juste une
troisieme position quand la partie est finie. Trois vues sur un bouton valent mieux que
trois boutons : sur un telephone, la barre du bas n'a pas la place, et l'ordre dit ce
qu'on regarde en premier.

Ce que le debrief montre, et rien de plus :
- la **courbe d'avantage** le long de la partie (c'est elle qu'on regarde en premier) ;
- la **liste des coups** en notation francaise, avec leur pastille de classe ;
- en tapant un coup : la position a cet instant, et **le meilleur coup a la place** —
  dessine sur le plateau par une fleche, pas decrit en texte.

**LE DEBRIEF VAUT POUR LES TROIS MODES** (decide le 16 octobre 2026), pas seulement
contre l'ordinateur : une partie entre deux humains est exactement celle qu'on a envie de
revoir. Consequence a tenir : le Worker d'analyse tourne donc AUSSI pendant une partie
locale et pendant une partie de tournoi — toujours en tache de fond, position par
position, jamais en bloc a la fin.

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

**ON PASSE SUR L'AUTRE PLATEAU QUAND ON VEUT, ET PAS SEULEMENT EN ATTENDANT** (decide
le 16 octobre 2026). Un bouton, present **pendant toute sa propre partie**, bascule la
vue sur l'autre match en SPECTATEUR ; on revient d'un second appui. L'attente entre les
deux rondes n'a donc rien de special a prevoir : celui qui a fini appuie sur le meme
bouton que depuis le debut.

Quatre points que ce bouton impose, et qu'on ne voit qu'en l'ecrivant :
- **la vue spectateur est MORTE AU TOUCHER** : taper une piece n'y selectionne rien. Le
  serveur refuserait le coup de toute facon (ce n'est pas ta partie), mais un plateau qui
  repond en montrant des destinations pour finir par un refus est pire qu'un plateau qui
  ne repond pas ;
- **elle est orientee pour le spectateur, pas pour celui qui joue** : on regarde de
  l'exterieur, le plateau ne bascule plus a chaque coup — il garde la couleur du joueur
  qu'on regardait en entrant ;
- **le bouton de retour doit DIRE que c'est a toi.** On part voir l'autre partie, l'autre
  joue pendant ce temps, et rien ne le dit : une pastille sur le bouton de retour, et
  c'est tout ce qu'il faut ;
- **les deux parties arrivent donc a tout le monde.** Le serveur diffuse les deux a
  chacun des quatre joueurs — deux FEN et deux listes de coups, on ne menage rien a ce
  prix-la — plutot que de les demander au moment de la bascule : un plateau qui met une
  seconde a s'afficher donne l'impression que la partie est figee.

**PAS DE PENDULE** (decide le 16 octobre 2026) : on joue entre amis, personne ne perd
une partie parce qu'il est alle chercher un verre. Ce que ca enleve, il faut le savoir :
rien ne conclut plus une partie tout seul — ni l'absence, ni la lenteur. C'est
**l'abandon** qui tient ce role, et lui seul (voir plus bas).

### Les liens

**UN LIEN PAR JOUEUR**, comme le salon du donjon :

```
  Antoine     https://<hote>/echecs/<secret>?j=1     (ou l'arcade, sans lien)
  Maxime      https://<hote>/echecs/<secret>?j=2
  Nathanael   https://<hote>/echecs/<secret>?j=3
  Tristan     https://<hote>/echecs/<secret>?j=4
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

**LES QUATRE NOMS SONT FIXES** (decide le 16 octobre 2026) : **Antoine, Maxime,
Nathanael, Tristan** — dans cet ordre, `?j=1` a `?j=4`. Personne ne tape son nom en
arrivant, il n'y a pas d'ecran de saisie : ce sont toujours les memes quatre joueurs, et
une place EST une personne. Le lien qu'on envoie a quelqu'un porte donc son nom
(`?j=3` = Nathanael), ce qui fait d'une pierre deux coups — l'arbre du tournoi est
lisible des la premiere seconde, et on sait a qui envoyer quel lien.

La liste vit **a un seul endroit** du code, en constante. Le jour ou un cinquieme
remplace quelqu'un, c'est une ligne — mais ce n'est pas un ecran de reglages, et ca ne
doit pas en devenir un.

### L'animation de matchmaking

Quand les quatre places sont prises, l'ecran ne doit PAS passer directement au plateau :
les quatre pastilles se posent, se melangent, et les paires se forment sous les yeux —
puis le plateau arrive. Ca dure deux secondes et ca fait trois choses a la fois : tout le
monde comprend qui joue contre qui, personne ne se demande si le quatrieme est arrive, et
l'instant ou la partie commence est le MEME pour les deux adversaires.

**LES PAIRES ET LES COULEURS SONT TIREES AU SORT** (decide le 16 octobre 2026). C'est
ce que l'animation raconte — un melange qui s'arrete sur deux paires — et ce serait un
mensonge de l'animer si l'ordre etait connu d'avance. Le tirage est fait **par le
serveur** et une seule fois : quatre pages qui tireraient chacune de leur cote
n'obtiendraient pas les memes paires.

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

**C'EST DECIDE : LE MEME PROCESSUS, LE MEME PORT** (16 octobre 2026). Le donjon a deux
et le tournoi d'echecs ne tourneront pas en meme temps — ce sont les memes personnes —,
donc un reverse proxy et un second service seraient deux pieces de plus a maintenir pour
un conflit qui n'arrivera pas. Un `systemctl restart duo.service` coupe les deux : c'est
la raison pour laquelle l'etat du tournoi est ecrit sur le disque a chaque coup (plus
bas), et non une raison de separer les services.

### Ce qui casse, et ce qu'on en fait

- **UN JOUEUR FERME SON ONGLET.** Le salon du donjon mesure l'absence par le flux ouvert
  (dix secondes sans flux et la place repasse a la machine). Aux echecs, la place NE DOIT
  PAS etre reprise par un automate : la partie attend, l'adversaire voit « deconnecte »,
  et le joueur retrouve sa partie en rouvrant son lien — c'est pour ca que l'etat vit
  cote serveur.
  **AUCUN FORFAIT AUTOMATIQUE** (decide le 16 octobre 2026). Il n'y a pas de pendule, et
  une partie n'est jamais perdue par absence : elle attend, meme une nuit. La seule
  facon de terminer une partie autrement que sur l'echiquier est **le bouton ABANDONNER**
  — petit, dans un coin, **avec une confirmation** (on ne clique pas « abandonner » par
  megarde sur un ecran tactile ou l'on vise une case). Ce que ca implique et qu'il faut
  assumer : si quelqu'un part sans abandonner, le tournoi attend indefiniment. C'est
  voulu — les quatre joueurs sont dans la meme piece.
- **LE SERVICE REDEMARRE** (un deploiement, un `restart`). Le donjon perd sa partie en
  cours ; un tournoi a quatre qui disparait parce qu'on a pousse du code est une autre
  affaire. L'etat du tournoi — l'arbre, les deux parties en FEN, les coups joues — doit
  donc etre **ecrit sur le disque a chaque coup** et relu au demarrage. Une FEN fait
  70 octets, il n'y a aucune raison de s'en priver.
- **TROIS JOUEURS SEULEMENT : ON ATTEND** (decide le 16 octobre 2026). Le tournoi ne
  part qu'a **quatre humains** — l'IA ne bouche pas un trou. Un tournoi a trois humains
  et un automate n'est pas le meme jeu, et le quatrieme arrive toujours. L'ecran
  d'attente dit donc QUI MANQUE, par son nom (« on attend Tristan »), et non « 3/4
  joueurs » : un nom se relance d'un message, un chiffre ne se relance pas.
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
4. le **tournoi**, et dans cet ordre : d'abord **deux joueurs sur deux appareils** (une
   seule partie en ligne, l'arbitre, l'etat sur le disque), ensuite l'**arbre a quatre**
   et l'animation de tirage, et **le spectateur en dernier** — il a besoin que les deux
   parties existent pour avoir quelque chose a montrer. Un tournoi a quatre qui ne sait
   pas encore faire jouer DEUX personnes n'est pas debogable.

Chaque etape se termine par son banc : `test/echecs.js` pour les regles (il existe),
un banc pour l'IA (elle doit trouver un mat en un, ne pas pendre sa dame, et finir dans
le temps qu'on lui donne), et un banc d'arbitre pour le tournoi (un coup illegal est
refuse, **un coup envoye sur la partie des AUTRES est refuse aussi** — c'est la meme
route, et le spectateur a le plateau sous les yeux —, une partie finie fait avancer
l'arbre, un abandon la termine, un redemarrage ne perd rien).
