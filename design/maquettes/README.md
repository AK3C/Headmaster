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
