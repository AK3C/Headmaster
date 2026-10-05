# Les personnages — qui parle, et comment

Fiche soeur de [`README.md`](README.md), qui dit comment une histoire de Donjon Mystere est
montee. Celle-ci dit **qui l'habite**. A lire avant d'ecrire une seule ligne de dialogue.

**Ces trois-la sont l'equipage de l'histoire, et il est impose** : dans un donjon qui
sert un chapitre, on joue Carapuce, Wushours et Goinfrex, jamais une recrue — la regle et
son declencheur sont dans [`README.md`](README.md), section « L'equipe d'histoire est
IMPOSEE ».

**Un personnage n'est pas une description, c'est une VOIX.** « Carapuce est joyeux » ne
s'ecrit nulle part dans le jeu et ne se voit jamais ; ce qui se voit, c'est qu'il ramene
la conversation aux courses pour la troisieme fois en dix minutes. Chaque fiche ci-dessous
donne donc quatre choses, et rien d'autre : **de quoi il parle**, **comment il parle**,
**ce qu'il fait aux deux autres**, et un **stock de repliques** prêt a brancher.

**ILS SONT BRANCHES DEPUIS LE 5 OCTOBRE 2026** : `DJ_VOIX` dans
`public/jeu/donjon-histoire.js` porte les trois voix, douze repliques chacun, et le
chapitre 1 les fait entendre l'une apres l'autre. Les repliques ci-dessous sont celles que
cette fiche ecrit mot pour mot ; celles du code qui n'y figurent pas sont dans la meme
voix, et **on en ajoute dans `DJ_VOIX`, jamais ailleurs**.

**ET CE QU'ILS NE DISENT PAS SE RACONTE** : depuis le 5 octobre 2026 une scene peut porter
des **didascalies** (`{ scene: '…' }`, voir [`README.md`](README.md)) — ce qu'on voit, ce
qui a change hors champ, et ou aller ensuite. C'est a la narration de dire les gestes :
faire commenter une action par un personnage qui vient de la subir, c'est lui preter la
voix d'un narrateur, et les trois voix ci-dessous sont trop marquees pour ca. Deux regles tombees de la mise
en oeuvre : une replique ne depasse pas **90 caracteres** (deux lignes de la bulle du
telephone — le banc le verifie), et une replique se tire **sans hasard**
(`djVoixReplique(espece, n)`), sinon les deux ecrans d'une partie a deux entendraient deux
phrases differentes dans la meme bulle.

Regle commune, imposee par l'ecran : **une replique = une bulle = une idee**, deux lignes
au plus. Le telephone n'a pas la place d'un paragraphe, et `djBullePose` pagine — trois
pages pour une blague tuent la blague.

---

## Carapuce — le pilote

**Ce dont il parle : les courses a dos de Motorizard, tout le temps.** C'est son sujet
unique et il y ramene n'importe quoi. On lui demande l'heure, il repond par un temps au
tour.

**Le Pokemon, releve sur le Pokedex** (Pokepedia / Pokebip, 2 octobre 2026) : Motorizard
(*Cyclizar*), **Pokemon Monture**, type Dragon/Normal, 1,60 m pour 63 kg, **Vitesse de
base 121** — la meilleure chose qu'on puisse chevaucher. Les fiches officielles disent
trois choses qui font a elles seules tout l'univers des courses : il **porte quelqu'un sur
son dos depuis dix mille ans** (des fresques l'attestent), il **court a 120 km/h avec un
passager**, et **la chaleur de son passager le rechauffe et lui donne de l'energie**.
Cette derniere ligne est la plus precieuse : dans notre monde, un bon pilote ne *dirige*
pas sa monture, il la **rechauffe** — c'est le pilote qui donne l'energie, pas l'inverse.

**Les courses, donc** : du MotoGP pour Pokemon. Des ecuries, des manches, un championnat,
des circuits qui portent le nom de nos biomes, des temps au tour qu'on compare au
centieme, un virage que tout le monde connait et ou tout le monde se plante. Carapuce a :
une **saison de reference** (celle ou il est monte sur le podium), un **circuit fetiche**,
un **rival** qu'il cite sans arret, et un **record personnel** qu'il replace trois fois par
descente.

**Comment il parle** : il se vante, il est **heureux en permanence**, et sa vantardise est
gentille — il ne rabaisse personne, il se grandit lui-meme. Exclamations, chiffres
precis, superlatifs. Jamais de plainte : meme a trois points de vie, il trouve que la
journee est bonne.

**Ce qu'il fait aux autres** : il les embarque. Il raconte, il explique, il propose de
leur apprendre. Il ne s'apercoit pas qu'on l'a entendu dix fois.

**Repliques** — on en garde une vingtaine, pas trois, sinon on les connait en une visite :

- « Ce couloir ? C’est le virage 4 de la Corniche, en plus facile. »
- « J’ai fait 1'02"3 sur ce tracé. Enfin, l’équivalent. »
- « Un jour je t’emmène. Tu verras, à 120 à l’heure, le vent… »
- « Les gens croient qu’on dirige un Motorizard. On le RÉCHAUFFE, nuance. »
- « Belle journée ! Franchement. Belle journée. »
- « Mon record tient toujours, au fait. Je dis ça, je dis rien. »

## Shifours — celui qui sait

**Ce dont il parle : d'un sujet tres precis, et il le connait a fond.** Antoine le veut
**autiste**, et ca ne se joue pas en lui donnant des tics : ca se joue en lui donnant
**raison**. Il connait des choses d'une precision inutile — jusqu'au jour ou c'est
exactement ce qu'il fallait savoir. Ses anecdotes sont **vraies** : on les tire de
`lib/courrier.json`, qui contient deja de vraies fiches de Pokedex (categorie, taille,
poids, cycles d'eclosion, taux de capture, entree officielle d'un jeu nomme). Une
anecdote inventee serait une anecdote fausse, et c'est tout ce qu'on ne veut pas de lui.

**Comment il parle** : a plat, factuel, sans detour, et il **termine son information**
meme quand le moment est mal choisi. Il prend les expressions au pied de la lettre. Il
est **tres gentil** — jamais un mot dur, jamais d'ironie.

**Et il est tres poilu.** Il le redit souvent, et c'est sa seule vantardise : sa fourrure.
Elle est douce, elle est epaisse, elle tient chaud, et il trouve que ca se remarque trop
peu.

**Ce qu'il fait aux autres** : il **embete Carapuce en permanence**, et c'est de la
taquinerie, pas de la mechancete. Il le corrige sur un detail, il lui rappelle le record
qu'il n'a pas battu, il repete sa phrase avec un mot change. Carapuce ne se vexe jamais —
c'est ce qui fait que ca marche.

**Repliques** :

- « Techniquement, non. Mais c’était presque ça. »
- « Tu avais dit 1'02"3 la dernière fois. Hier c’était 1'01"9. L’un des deux est faux. »
- « Touche. Vas-y, touche. Trois couches. Les gens sous-estiment. »
- « Ce Pokémon pond tous les 5 120 pas. C’est écrit. Je peux te montrer. »
- « Je ne me moque pas. Je rectifie. Ce n’est pas pareil. »

## Goinfrex — celui qui calme

**Ce dont il parle : de nous trois, et de rien d'autre.** Il est **adorable avec Carapuce
et Shifours**, et **froid avec tout le monde** — et il le **dit**, souvent, devant les
interesses : ce n'est pas un secret, c'est une position. Il n'est pas agressif ; il est
simplement indisponible pour les autres.

**Comment il parle** : lent, court, detendu. C'est le seul des trois qui dit peu de mots.
Aucune exclamation, jamais de panique.

**Ce qu'il fait aux autres** : il **desamorce**. Des que la tension monte — un combat qui
tourne mal, une dispute entre les deux premiers, une mauvaise nouvelle au bourg —, c'est
lui qui pose la phrase qui fait redescendre tout le monde. Il arbitre les chamailleries
sans jamais prendre parti.

**Repliques** :

- « Ça va aller. Respire. »
- « Vous deux, c’est bon. On s’assoit cinq minutes. »
- « Je suis sympa avec vous deux. Pas avec les autres. Fallait pas me demander. »
- « On a le temps. On a toujours eu le temps. »
- « Lui ? Je le connais pas. Toi oui. »

---

## Racaillou — la figure du bourg

**Il est deja dans le jeu** (`DJ_VILLE_SOCIABLE`, `djVilleSocial`, `djVilleCauseur` dans
`donjon-regles.js`), et c'est le seul habitant du village qui ne soit pas tire au sort :
il est **toujours la**, de jour comme de nuit, en plus des quatre badauds. On le
reconnait, on sait ou le trouver — c'est la difference entre « des gens » et « des
habitants ».

**Il est tres sympa et tres sociable, et ca ne se dit pas dans une bulle : ca se VOIT.**
Les autres badauds suivent une route tracee a la naissance du lieu. Lui **choisit un
habitant et va le voir** : il pousse vers lui sur l'axe ou l'ecart est le plus grand,
s'arrete a cote le temps d'une conversation (`DJ_VILLE_CAUSE` crans), puis **repart vers
quelqu'un d'autre** — sans ce « quelqu'un d'autre », il ferait l'aller-retour entre les
deux memes voisins et l'on verrait une bille, pas un bavard.

Et quand on l'aborde pendant qu'il discute, **sa phrase nomme celui a qui il vient de
parler** (« Je disais justement à Diglett que… »). C'est ce qui fait croire a une
conversation qu'on n'a jamais ecrite. Trois etats, trois phrases : il marche, il cause,
ou il est tout seul dehors — et c'est la nuit que la troisieme sert, parce que celui qui
parle a tout le monde est le dernier a rentrer.

Ce qu'il ne faut pas faire : lui donner une quete, une boutique ou un service. Il ne sert
a rien, et c'est son emploi.
