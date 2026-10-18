# Les moteurs Mistral — et l'enveloppe qu'ils debitent

Deux tuiles de la modale « nouvel agent » lancent le CLI `vibe` : **MISTRAL**
(`engine: vibe`) et **MISTRALE VIBE CODE** (`engine: vibe-code`). Elles ne different
pas par le modele seulement — elles ne tapent pas dans la meme poche.

## Ce qui decide de la facture : la CLE, jamais le modele

Mistral tient deux enveloppes mensuelles, visibles sur la page de facturation :

| enveloppe | montant | ce qui la debite |
|---|---|---|
| Included **API** usage | 25,50 € | une cle Studio (`console.mistral.ai`) |
| Included **Vibe Code** usage | 255 € | la cle de l'abonnement, obtenue par le flux de connexion du CLI |

**On a cru pendant un moment que le modele choisissait l'enveloppe** — d'ou une
premiere version de `vibe-code` qui se contentait d'epingler `codestral-2508`. Elle
vidait les 25,50 € d'API pendant que les 255 € restaient a zero. Le depart se lit en
une commande, et c'est le premier geste de tout diagnostic :

```bash
node bin/vibe-login.js etat
```

Une cle rendue `API/FREE` par le `/whoami` de la console debite l'enveloppe API, quel
que soit le modele appele. Celle de l'abonnement rend `CHAT/INDIVIDUAL`.

## Obtenir la cle « Vibe Code » sur une machine sans navigateur

`vibe` sait se connecter en ouvrant un navigateur (PKCE, voir
`vibe/setup/auth/browser_sign_in.py`). Ce VPS n'en a pas — mais le flux n'a besoin
d'un navigateur **nulle part en particulier** : l'adresse s'ouvre sur le telephone.
`bin/vibe-login.js` rejoue le flux a la main :

```bash
node bin/vibe-login.js            # affiche l'adresse, attend, echange, ecrit la cle
node bin/vibe-login.js reprends   # rattrape un essai dont l'attente est morte
node bin/vibe-login.js etat       # quelle cle est en place, et son plan
```

La cle atterrit dans `~/.claude/phone_director/vibe-code.json`, **hors du depot** —
qui est prive mais part sur GitHub.

Trois pieges payes a l'installation :

- **La console limite le sondage.** A trois secondes d'intervalle elle rend des 429,
  et un 429 compte pour une panne faisait abandonner l'attente au bout de neuf
  secondes — bien avant que l'adresse ait ete ouverte. Le script espace (5 s, puis
  doublement jusqu'a 20 s) et ne compte pas un 429 comme un echec. Ne pas sonder a
  cote pendant qu'il tourne : les deux se partagent la meme limite.
- **La fenetre dure cinq a dix minutes**, et le verificateur PKCE ne vit qu'en
  memoire. Une attente tuee entre-temps rend la connexion inexploitable meme si elle
  a reussi : il faut tout recommencer. D'ou `vibe-code-essai.json`, ecrit des la
  creation, et la commande `reprends`.
- **Lancer l'attente en tache de fond ne suffit pas** : `cmd &` meurt avec le shell
  qui l'a lancee. `setsid nohup … < /dev/null &` la detache pour de bon.

## Les deux variables, et pourquoi ce sont celles-la

`VibeAgent` ne pose rien dans l'environnement du process `vibe` ordinaire. Pour
`vibe-code` il en pose deux :

- **`MISTRAL_API_KEY`** — la cle de l'abonnement. Posee dans l'environnement, elle
  l'emporte sur `~/.vibe/.env` : `load_dotenv_values` ne recopie une ligne de son
  fichier que si la variable est **absente** de l'environnement. Les agents mistral
  ordinaires gardent donc la leur, sans qu'on ait a separer les `VIBE_HOME`.
- **`VIBE_ACTIVE_MODEL`** — l'alias du modele. La couche de configuration de vibe lit
  les variables prefixees `VIBE_` (`core/config/layers/environment.py`,
  `env_prefix="VIBE_"`), `active_model` compris. **`ACTIVE_MODEL` ne veut rien dire
  pour lui** : `/active_model` est un chemin de config, pas une variable
  d'environnement. Une version l'a pose pendant des jours en croyant basculer de
  modele — le moteur tournait en fait sur celui de tout le monde.

L'alias doit exister comme bloc `[[models]]` dans `~/.vibe/config.toml` ; sans lui
vibe retombe sur son modele actif **sans rien dire**. Verifier ce qui a vraiment
tourne :

```bash
python3 -c "import json,glob;print(json.load(open(sorted(glob.glob(
  '$HOME/.vibe/logs/session/unified/<id>/generations/*/runtime-state.json'))[-1]
  ))['session_metadata']['active_model'])"
```

## Le moteur « Vibe Code » tourne au maximum

255 €/mois contre 25,50 € : la retenue n'a pas de sens de ce cote-la. Le moteur prend
donc **le plus gros du catalogue**, `mistral-large-4` — 1 048 576 jetons de contexte,
soit quatre fois les 262 144 de tous les autres, avec raisonnement, outils et vision —
a `thinking = "max"`.

**Ce modele n'existe pas pour une cle API gratuite.** Le catalogue rendu par
`GET /v1/models` depend de la cle : celui de la cle Free n'a ni `mistral-large-4` ni
`mistral-large-latest`, d'ou le commentaire de `config.toml` qui les croyait retires
du catalogue. La cle d'abonnement ouvre le modele autant qu'elle ouvre l'enveloppe —
donc **relister les modeles apres chaque reconnexion** plutot que se fier a ce qu'on
savait :

```bash
K=$(python3 -c "import json;print(json.load(open('$HOME/.claude/phone_director/vibe-code.json'))['key'])")
curl -s -H "Authorization: Bearer $K" https://api.mistral.ai/v1/models \
  | python3 -c "import sys,json;[print(m['id'], m.get('max_context_length')) for m in json.load(sys.stdin)['data']]"
```

`~/.vibe/config.toml` n'est **pas** dans le depot — c'est de l'etat machine. Le bloc a
recreer apres une reinstallation :

```toml
[[models]]
alias = "vibe-code-max"
name = "mistral-large-4"
provider = "mistral"
display_name = "Mistral Large 4 (Vibe Code, reflexion max)"
thinking = "max"
max_context_length = 1048576
supports_images = true
```

Un bloc maison qui ne declare pas `thinking_levels` recoit les cinq crans du CLI
(`off, low, medium, high, max`), donc `"max"` y est valide et conserve — alors qu'un
modele dont le CLI a **reduit** la liste (le defaut n'offre que `off` et `high`) voit
son niveau ramene au plus proche, en silence. Se relire dans le `runtime-state` :
`reasoning_effort` doit valoir `max`.

## Les pieces jointes : un chemin ne suffit pas pour une IMAGE

Les trois moteurs recoivent leurs pieces jointes de la meme facon — une liste de
chemins collee sous la consigne. Pour un fichier texte, cela marche : l'agent le lit
avec `read_file` (verifie). **Pour une image, non** : l'outil de lecture rend des
octets, jamais une image, et le modele repond « je n'ai pas de capacite de vision »
devant une photo que `mistral-large-4` sait pourtant regarder. On croit alors que le
moteur ne voit pas, alors que c'est le chemin qui ne dit rien.

Ce qui attache vraiment une image, c'est la **mention `@chemin`**. Vibe analyse le
message avant le tour (`build_path_prompt_payload`), classe chaque cible par son
extension et joint les images au message comme `image_url` — c'est la meme syntaxe
que dans son interface. D'ou `vibeJointes()` : une image prend `- @"<chemin>"`, le
reste garde son chemin nu.

Quatre points qui ne se devinent pas :

- **Les guillemets ne sont pas decoratifs.** Les pieces jointes gardent leur nom
  d'origine, espaces compris (« cours.pdf · p.12.jpg »), et une mention nue s'arrete
  au premier espace. `@"…"` est la forme que le parseur prevoit pour ca.
- **Le `@` doit etre precede d'un caractere non alphanumerique** — le « - » de la
  liste s'en charge, mais coller la mention a un mot la desactive en silence.
- **L'extension seule decide.** Vibe ne reconnait que `.png .jpg .jpeg .gif .webp`
  (`vibe/utils/images.py`). Un `.heic` ou un `.bmp` serait traite comme un fichier a
  lire, donc invisible — `saveImages` pose deja une extension d'apres le type MIME,
  c'est ce qui sauve la mise.
- **Huit images par message**, c'est la limite de vibe. Les surnumeraires repassent en
  chemin nu plutot que de faire echouer la preparation du prompt, donc le tour entier.

Le detour par le modele de description (`core/vision/_describer.py`) ne sert qu'aux
modeles **sans** vision : inutile ici, et ce serait un appel de plus par image.

## Le moteur doit survivre au redemarrage

`VibeAgent` forcait `this.engine = 'vibe'` dans son constructeur. `toJSON` ecrivait
donc `'vibe'` dans `state.json`, et au redemarrage du serveur un agent cree en
« MISTRALE VIBE CODE » **renaissait en mistral ordinaire** — c'est-a-dire se
remettait a debiter l'enveloppe API sans que rien ne le signale. Le moteur se garde
tel quel, et c'est lui seul qui porte la distinction : `makeAgent` passe `cfg` au
constructeur, qui en deduit `vibeCode`, l'alias et le modele.

Corollaire assume : un agent `vibe-code` **sans cle refuse de demarrer** au lieu de
retomber sur celle de `~/.vibe/.env`. Ce repli marcherait — et viderait l'enveloppe
API en faisant croire le contraire.
