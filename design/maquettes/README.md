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
aurora green », dans le style d'une affiche d'horlogerie (fond noir, rubans d'aurore,
serif a fort contraste, filets d'un pixel).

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
  un decor. Un voile noir radial (`.aur .vg`) ramene le noir au centre et laisse l'aurore
  aux bords — c'est lui qui rend la chose utilisable, pas les rubans.
- **A trois couleurs, un etat ne se dit plus par la teinte.** Erreur, attente et file
  partageaient le rouge, l'ambre et le violet ; ils passent a la forme (point barre, point
  plein blanc, filet pointille). Ce qui se perd vraiment : la couleur par projet, qui
  n'existe plus — elle devient un nombre de points pleins sur la vignette.
