# Maquettes de l'espace code

Trois designs pour l'univers CODE, rendus en PNG et pousses dans le flux du telephone.
Ce sont des maquettes **inertes** : du HTML statique, aucun lien avec `server.js`.

- `design-a.html` — L'ATELIER : un troisieme univers, jumeau du carnet (VS Code entier)
- `design-b.html` — LA STATION : on muscle les colonnes de la V2 en place
- `design-c.html` — LE BANC : source a gauche, ce que le code produit a droite

`commun.css` porte la palette de l'app et le lisere `.neuf` qui marque ce qui s'ajoute.

## Les rendre

Aucun navigateur n'est installe sur le VPS. Le binaire autonome suffit — il n'a besoin
ni de root ni de snap :

```bash
npx -y @puppeteer/browsers install chrome-headless-shell@stable
CHR=/tmp/chrome-headless-shell/*/chrome-headless-shell-linux64/chrome-headless-shell
$CHR --headless --no-sandbox --disable-gpu --hide-scrollbars \
     --force-device-scale-factor=1.6 --screenshot=a.png --window-size=1500,1000 \
     file://$PWD/design-a.html
```

Puis dans `~/.claude/phone_director/charts/`, avec la marque `<image>.png.by` contenant
`$PHONE_DIRECTOR_AGENT_ID` : sans elle, le hook ne remonte rien.

## Deux pieges, tous deux vus ici

- **La police de la machine n'a aucun glyphe emoji** : `&#128462;` rend un carre tofu, et
  un tofu dans une maquette se lit comme un bug de la maquette. Les icones passent donc
  par `icons.py`, qui injecte des SVG a la place des marqueurs `__NOM__`.
- **`.f` colorie un nom de fonction** (`commun.css`). L'avoir reutilise pour le pied d'un
  panneau (`.pan .f{display:flex}`) transformait chaque appel de fonction du code en bloc,
  et la colonne source se pliait en trois. Le pied s'appelle `.ft`.

## AURORA — la palette a trois couleurs (15 novembre 2026)

Demande d'Antoine : « a quoi l'app ressemblerait si on n'utilisait que Black, ice white,
aurora green », dans le style d'une affiche d'horlogerie (serif a fort contraste, filets
d'un pixel). Puis, apres la premiere serie : **« plus 50 % noir et 50 % blanc, le vert ne
vient que pour de petites touches »** — c'est l'etat actuel des fichiers.

L'EQUILIBRE EST LE SUJET, pas la teinte. Premiere version : tout noir, la glace servait
d'encre (9 % de la surface) et le vert faisait les accents — joli, mais c'etait une app
sombre de plus. Version retenue : **le noir tient les colonnes et les commandes, la glace
tient la lecture**, moitie-moitie, et le vert ne couvre AUCUNE surface — neuf touches
comptees sur l'ecran de bureau. Deux consequences a connaitre :

- **Deux verts, pas un.** `#2BE08C` sur le noir (il doit bruler), `#17C972` sur la glace
  (le premier y passe a 1,6:1 de contraste, illisible). Une couleur qui traverse deux
  surfaces en vaut toujours deux.
- **Ce qui etait ambre devient NOIR.** Une demande d'accord sur la page claire est un bloc
  noir pleine largeur : sans quatrieme teinte, c'est la surface qui crie, pas la couleur.

- `aurora.css` — les trois encres et le fond d'aurore. **Aucune quatrieme teinte** : les
  niveaux de texte sont le meme blanc a 92 / 62 / 34 / 16 %, les bordures ce blanc a 13 %.
- `aurora-agents.html` — l'ecran de bureau (colonne des agents, conversation, navigateur)
- `aurora-telephone.html` — trois telephones : conversation, bandeau des projets, pages
- `aurora-systeme.html` — les trois encres, la bascule des sept couleurs actuelles, et
  les etats dits par la FORME (point barre, point plein blanc, filet pointille)

Les rendre : meme procede que ci-dessus (`icons.inject` puis `chs`), hauteurs 940 / 940 / 850.

Deux choses apprises ici :

- **Le fond d'aurore doit s'arreter avant la zone de lecture.** Les premiers rubans
  passaient au milieu de l'ecran : le texte y perdait son contraste et la palette devenait
  un decor. Un voile (`.aur .vg`) les repousse au PIED des colonnes noires — c'est lui qui
  rend la chose utilisable, pas les rubans.
- **`#col > *{position:relative}` tue le fond d'aurore**, et sans un mot : la regle a l'ID
  l'emporte sur `.aur{position:absolute}`, le calque passe en relatif, `inset:0` ne veut
  plus rien dire et il se replie sur zero. L'aurore etait dans le DOM, invisible, et on
  cherchait la faute dans les gradients. Ecrire `#col > *:not(.aur)`.
- **A trois couleurs, un etat ne se dit plus par la teinte.** Erreur, attente et file
  partageaient le rouge, l'ambre et le violet ; ils passent a la forme (point barre, point
  plein blanc, filet pointille). Ce qui se perd vraiment : la couleur par projet, qui
  n'existe plus — elle devient un nombre de points pleins sur la vignette.
