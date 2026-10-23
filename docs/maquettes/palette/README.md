# La palette d'Antoine appliquee a l'app des agents (22 octobre 2026)

> **ESSAI ABANDONNE LE 23 OCTOBRE 2026.** Antoine a repris les couleurs d'origine :
> l'app est revenue a `--bg:#080b10`, `--accent:#4f8be3`, l'ambre pour « au travail »
> et le vert pour « disponible ». Ce dossier garde l'essai et ce qu'il a appris (les
> trois derives ci-dessous, et les deux pieges de la passe de reteinte) ; il ne decrit
> PAS l'habillage en vigueur.

```
#1912EA   bleu plein      #F02C10   alerte
#DADFE5   encre           #081A19   fond
#C135EB   mes consignes
```

`roles.html` dit quel role tient chaque couleur ; `v5/c1/c3/c4.html` sont les maquettes
reteintes. `reteinte.py` fait la passe automatique (les gris bleutes prennent la teinte
du fond vert, les couleurs saturees sont rabattues sur le role le plus proche).

Trois derives ont ete necessaires — la palette ne peut pas tout porter :

- **`#6F6BFF`**, bleu eclairci. `#1912EA` sur `#081A19` donne un contraste de 2,1:1 : il
  tient en aplat (bouton d'envoi, bordure de l'agent actif) mais ne peut pas porter du
  texte. C'est le derive qui ecrit les verbes d'outils.
- **`#93271A`**, rouge sourd, pour le liseré des reponses d'agent. Le rouge franc est
  reserve a l'echec et a l'accord a donner : un liseré permanent ne doit pas crier
  comme une erreur (meme regle que `--mine` / `--err` aujourd'hui).
- **`#9FB3B1`**, gris-vert : la palette n'a **ni vert ni ambre**. « Disponible », les
  coches et les compteurs de bancs passent donc en gris — l'attention appartient au
  rouge, seul.

Deux pieges de la passe automatique, payes une fois :

- **`&#128276;` contient `#128276`**, six chiffres hexadecimaux : la regex des couleurs
  mangeait les entites HTML et la cloche s'affichait en « f6bff; ». D'ou le `(?<![&\w])`.
- **la saturation HLS d'un quasi-noir est trompeuse** : `#0b1017` (un fond) la mesure a
  .35 sur un ecart de trois points, et partait en bleu franc — la colonne entiere
  repeinte. C'est le **chroma** (max &minus; min) qui dit si une couleur est un gris.
