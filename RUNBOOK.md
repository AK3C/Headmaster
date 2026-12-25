# pd-cloud — la machine, et comment la refaire

Ce fichier existe pour un cas precis : **le Mac d'Antoine ne repond plus, et il faut
comprendre ou reconstruire ce serveur sans lui.** Il est ecrit pour etre lu par un
agent autant que par un humain. Tout ce qui suit a ete etabli en installant la
machine pour de vrai le 8-9 septembre 2026 ; les pieges cites ont tous ete
rencontres, aucun n'est theorique.

---

## 1. Ce que c'est

Un VPS qui heberge **phone_director** — l'interface web depuis laquelle Antoine
pilote plusieurs agents Claude Code depuis son telephone ou son iPad. La version
d'origine tourne sur son Mac ; celle-ci est la **meme interface, hebergee en ligne**,
pour qu'aucun ordinateur n'ait besoin d'etre allume.

| | |
|---|---|
| Hebergeur | OVHcloud, VPS-1, Gravelines |
| Prix | 4,49 € HT / mois, sans engagement, sauvegarde quotidienne incluse |
| Machine | 2 vCPU, 4 Go, 40 Go NVMe, Ubuntu 24.04 LTS |
| Adresses | `213.32.71.93` · `vps-c4b96519.vps.ovh.net` |
| Nom Tailscale | `pd-cloud.tail39a2cc.ts.net` (100.124.81.30) |
| URL de l'app | **https://pd-cloud.tail39a2cc.ts.net:8787/** |
| Utilisateur | `ubuntu` (sudo), connexion **par cle SSH uniquement** |
| Code | `~/pd-cloud` — copie de `~/.claude/skills/phone_director` portee sous Linux |
| Projets | `~/projects` |
| Etat, journaux | `~/.claude/phone_director/` (state.json, runs/, charts/, uploads/) |
| Service | `pd.service` (systemd), `Restart=always` |

**Le dimensionnement n'est pas arbitraire** : un agent claude au repos prend ~200 Mo,
le serveur Node ~30 Mo. Six agents plus Ubuntu tiennent dans 4 Go avec de la marge.
Ne pas y installer ollama : pas de GPU, un 7B en CPU pur y serait inutilisable.

---

## 2. Les trois decisions qui expliquent tout le reste

**a) Le jeton d'abonnement, pas une cle API.** C'est le point capital. L'usage reel
d'Antoine — mesure sur 2 973 tours en 42 jours — vaudrait **~3 030 $/mois** au tarif
API. Avec `claude setup-token`, Claude Code s'authentifie sur son abonnement Max et
ce cout tombe a zero. Le jeton vit dans `~/.pd-env`, charge par systemd via
`EnvironmentFile`. **Si un jour les agents echouent en « Not logged in », c'est ce
jeton qui a expire — le regenerer, ne surtout pas basculer sur `ANTHROPIC_API_KEY`.**

**b) Tailscale n'est pas un confort, c'est la condition de securite.** Le serveur
expose `/api/shell` (un terminal) et des agents en `bypassPermissions`, sur une URL
**sans jeton**. Sur une IP publique nue, ce serait un shell offert a Internet. Le
tailnet le rend prive, et donne en prime un nom stable et un vrai certificat.
Ne jamais publier le port 8787 sur l'IP publique.

**c) systemd remplace `bin/run.sh`.** Le rechargement a chaud du serveur sort en
**code 75** ; `Restart=always` le relance. Il n'y a pas de superviseur a part.

---

## 3. Refaire la machine de zero

### 3.1 Commander

OVHcloud → **VPS** (pas « Serveurs dedies », c'est une autre gamme a 50 €) → VPS-1,
Gravelines, **Ubuntu 24.04**, distribution seule (aucun panneau de controle),
engagement **Aucun**. Refuser toutes les options payantes.

### 3.2 Premiere connexion — le mot de passe est expire d'avance

OVH envoie un mot de passe **deja marque comme expire** : la premiere connexion
impose de le changer, et ca ne peut pas se faire en commande non interactive
(`Password change required but no TTY available`). Il faut un `ssh -tt` interactif.

> **Piege deja paye** : en automatisant avec `expect`, un motif `assword:` attrape
> aussi le champ **New password** et renvoie l'ancien mot de passe — `passwd` refuse
> alors un mot de passe inchange. Mettre les motifs **du plus specifique au plus
> general** : `Retype new password`, puis `New password`, puis `Current password`,
> et le motif de connexion **en dernier**.

Le nouveau mot de passe ne sert ensuite qu'a la **console KVM d'OVH** (l'ecran de
secours de l'espace client, le jour ou SSH ou le reseau sont casses). Sur le Mac
d'Antoine il est dans `~/.ssh/vps-ovh.txt`.

### 3.3 Poser la cle SSH puis lancer l'installation

```bash
ssh-copy-id ubuntu@<ip>          # ou coller la cle dans ~/.ssh/authorized_keys
./install.sh ubuntu@<ip>         # dans ce dossier ; idempotent, relançable
```

`install.sh` fait tout le reste : durcissement SSH, mises a jour automatiques,
paquets, Node 22, Claude Code, Tailscale, envoi du code, venv matplotlib, unite
systemd. Il ne pose **aucun secret**.

### 3.4 Les deux secrets, a poser a la main

Aucun des deux ne doit s'afficher a l'ecran ni entrer dans un historique.

**Le jeton Claude** — sur le Mac : `claude setup-token`, copier la chaine qui
commence par `sk-ant-oat`, puis :

```bash
pbpaste | tr -d '\r\n' | ssh ubuntu@<ip> \
  "umask 077; { printf 'CLAUDE_CODE_OAUTH_TOKEN='; cat; echo; } > ~/.pd-env"
```

Verifier sans afficher le jeton :

```bash
ssh ubuntu@<ip> 'v=$(cut -d= -f2- ~/.pd-env); echo "${#v} caracteres, ${v:0:10}"'
# attendu : ~108 caracteres, sk-ant-oat
```

**L'acces git** — pour que les agents clonent et poussent au nom d'Antoine (il est
collaborateur `WRITE` sur `hu-vi/ASSET_01`, ce qui suffit : aucune GitHub App n'est
necessaire des lors qu'on s'authentifie comme lui) :

```bash
gh auth token | ssh ubuntu@<ip> "umask 077; \
  { printf 'https://AK3C:'; cat | tr -d '\r\n'; printf '@github.com\n'; } > ~/.git-credentials"
ssh ubuntu@<ip> "git config --global credential.helper store; \
  git config --global user.name 'AK3C'; \
  git config --global user.email '183116589+AK3C@users.noreply.github.com'"
```

### 3.5 Tailscale

```bash
ssh ubuntu@<ip> 'sudo tailscale up --hostname=pd-cloud'
```

Ouvrir l'URL affichee dans un navigateur connecte au tailnet, autoriser.

> **Piege deja paye** : `tailscale cert` **refuse de repondre a un non-root**
> (« Access denied: cert access denied »). Le serveur retombe alors sur un
> certificat auto-signe, Safari alerte — et **une alerte de certificat coupe le
> micro sur iOS**, donc la dictee vocale. Le correctif est une seule commande,
> deja dans `install.sh` :
> ```bash
> sudo tailscale set --operator=ubuntu
> ```
> Verifier : `openssl s_client -connect 127.0.0.1:8787 ... | openssl x509 -noout -issuer`
> doit dire **Let's Encrypt**, pas `CN=phone-director`.

**Tailscale SSH est actif** (25 decembre 2026, `sudo tailscale set --ssh`) : depuis
n'importe quelle machine du tailnet, `ssh ubuntu@pd-cloud` entre **sans clef** — c'est
tailscaled qui prend le port 22 de l'adresse du tailnet, pas sshd, et l'identite est
celle du tailnet (confirmation dans le navigateur la premiere fois, valable ~12 h). Un
ordinateur neuf n'a donc plus rien a poser dans `authorized_keys` : il suffit qu'il
rejoigne le tailnet. La clef reste la seule voie par l'**IP publique** (port 22, ouvert)
— c'est le secours si le tailnet tombe, ne pas la retirer.

### 3.6 Demarrer et verifier

```bash
ssh ubuntu@<ip> 'sudo systemctl start pd && sleep 5 && journalctl -u pd -n 20 --no-pager -o cat'
```

Le journal doit annoncer l'URL, les projets, et **ne pas** parler de certificat
auto-signe. Preuve de bout en bout que l'abonnement fonctionne :

```bash
ssh ubuntu@<ip> 'export PATH=$HOME/.local/bin:$PATH; set -a; . ~/.pd-env; set +a
  claude --print --model sonnet "Reponds exactement le mot PRET, rien d autre."'
```

---

## 4. Les projets et leurs skills

Restaures depuis le Mac. `projects.json` vit dans `~/.claude/phone_director/`.

| Projet | Origine | Skills | Couleur |
|---|---|---|---|
| ASSET_01 | clone `hu-vi/ASSET_01` | hugo-assistant | noir |
| moto | copie locale (pas de git) | speed-400-customization, moto-spots | rouge |
| Random | copie locale (pas de git) | — | bleu |
| pd-cloud | le serveur lui-meme | phone_director | jaune |
| Copilot | clone `AK3C/Pacenotes` | — | rose |
| TopGun | copie locale (pas de git) | TopGun | blanc |

Les skills sont dans `~/.claude/skills/`. Ils sont **relus au demarrage de chaque
agent** : modifier un `SKILL.md` suffit, le serveur n'a pas besoin d'etre relance.

**`pd-cloud` pointe sur le serveur lui-meme** : on modifie l'interface depuis
l'interface. Le rechargement a chaud s'applique (sortie 75 → systemd relance).

**Attention** : `moto`, `Random` et `TopGun` ne sont pas versionnes. Ce sont des
**copies independantes** de celles du Mac ; rien ne les synchronise, et une machine
detruite les perd. S'ils comptent, les mettre dans git.

### Mistral (le CLI `vibe`) — le moteur de secours

Installe le 17 octobre 2026, pour une raison simple : **le jeton d'abonnement Claude
s'epuise**, et quand il s'epuise tout s'arrete. Mistral prend le relais — dans la zone
agents (tuile MISTRAL du « + ») comme dans l'atelier (la bascule `→ MISTRAL` en tete de
la colonne de l'assistant).

```bash
python3 -m venv ~/.vibe-venv
~/.vibe-venv/bin/pip install mistral-vibe
ln -sf ~/.vibe-venv/bin/vibe ~/.local/bin/vibe     # c'est ce chemin que le serveur appelle
```

La cle vit dans **`~/.vibe/.env`** (`MISTRAL_API_KEY=...`), jamais dans le depot. Le
serveur ne la lit pas : il verifie seulement qu'elle existe (`vibeClePresente`) pour
pouvoir refuser de demarrer en le DISANT, plutot que de laisser l'agent repondre
« Error: Missing MISTRAL_API_KEY » au premier tour.

Quatre choses apprises en l'installant, et aucune ne se devine :

- **UNE CLE VALIDE NE VEUT PAS DIRE UN COMPTE QUI REPOND.** Au 17 octobre 2026,
  `GET /v1/models` rend 200 et `POST /v1/chat/completions` rend **429
  `rate_limited`** avec `x-ratelimit-limit-req-minute: 0` — la cle est bonne, le
  **plan n'est pas active** (console.mistral.ai → Billing). Rien dans vibe ne le dit
  clairement : il **reessaie dix-sept fois sur cinq minutes** et finit par sortir sans
  un mot ;
- d'ou **`--time-limit`** (`PD_VIBE_TIME_LIMIT`, 420 s par defaut) et **`vibeSouci()`**,
  qui relit la fin de `~/.vibe/logs/vibe.log` pour nommer les deux cas reels (429 et
  401). Un tour qui echoue doit rendre une phrase, pas « vibe a quitte (code 3) » ;
- **vibe lit `AGENTS.md`, pas `CLAUDE.md`.** C'est sa convention, a la racine du dossier
  de travail et dans `$VIBE_HOME`. `~/pd-cloud/AGENTS.md` est donc un **lien symbolique
  vers `CLAUDE.md`** — une seule source, aucune divergence possible — et pour les
  depots qui n'ont qu'un `CLAUDE.md`, le serveur le pose lui-meme en tete du premier
  message (`vibeConsignesProjet`). Sans cela Mistral travaille dans le depot sans
  connaitre une seule de ses regles ;
- **les skills du workspace lui sont donnes** comme a un agent local : en tete du
  PREMIER message de la session (`ollamaSkillPrompt`, budget 120 000 caracteres —
  `phone_director` fait 56 ko et passe entier), puis le contexte les porte. Vibe a bien
  son propre systeme de skills (`$VIBE_HOME/skills/`, meme format `SKILL.md`) : c'est
  la bonne piste si le premier message devient trop lourd.

Le modele n'est **pas** impose par le serveur : vibe suit son `active_model`
(`mistral-medium-3-5`). `PD_VIBE_MODEL` ne change que l'etiquette affichee.

---

## 5. Exploitation courante

```bash
sudo systemctl status pd                 # etat
journalctl -u pd -n 50 --no-pager -o cat # journal
sudo systemctl restart pd                # relance
tailscale status                         # le tailnet est-il monte
```

**IL Y A DEUX COPIES DU CODE, ET LA SYNCHRO NE VA QUE DANS UN SENS.** Le Mac a
`~/Desktop/Projects/pd-cloud`, le VPS a `~/pd-cloud`, et la commande ci-dessous pousse le
Mac VERS le VPS. Rien ne fait le trajet inverse tout seul — or c'est sur le VPS que les
agents travaillent, et c'est de la que partent les commits vers `headmaster`.

**Le symptome, paye le 5 octobre 2026** : « je ne vois pas les modifs dans l'arcade ».
Tout etait pourtant juste — le fichier identique a `headmaster/main`, tous ses commits
sur le remote, et le serveur du VPS servant bien la nouvelle version. Mais l'arcade qu'on
regardait etait servie par le phone_director DU MAC, c'est-a-dire l'autre copie, restee ou
elle etait. On cherche alors dans le deploiement ce qui est dans la geographie.

**Comment trancher en dix secondes** : ouvrir l'arcade du VPS
(`https://pd-cloud.tail39a2cc.ts.net:8787/arcade`) et comparer. Ou, sur n'importe quelle
arcade, regarder le RAYON : deux cartouches (« Final », puis « Dungeon Crawler ») depuis
le 5 octobre — s'il y en a trois, ou s'il reste une cartouche « Storyline », c'est une
vieille copie.

**Rapatrier le travail du VPS sur le Mac** (le sens qui manquait) :

```bash
# sur le Mac, si pd-cloud y est un clone du depot :
cd ~/Desktop/Projects/pd-cloud && git pull headmaster main && pd restart
```

**Mettre le code a jour depuis le Mac** :

```bash
cd ~/Desktop/Projects && tar czf - --exclude='__pycache__' pd-cloud \
  | ssh ubuntu@<ip> 'tar xzf - -C ~'
ssh ubuntu@<ip> 'cd ~/pd-cloud && node --check server.js && node test/ui.js | tail -1'
```

Les tests d'interface (243 controles) passent sous Linux et doivent le rester.

**Le skill du tuteur** (`skills/tuteur/SKILL.md`) est versionne ici mais doit etre
**installe** pour servir : `cp -r ~/pd-cloud/skills/tuteur ~/.claude/skills/`. Le serveur
declare `~/notes` comme projet portant ce skill au demarrage ; l'agent « Tuteur » y nait
a la premiere question posee depuis un carnet.

**Le banc de mise en page** (`node test/layout.js`) rend la page dans un vrai navigateur
et verifie ce qu'un faux DOM ne peut pas voir : ou tombe un clic, si le champ de saisie
couvre le fichier, si une note revient a la ligne. Il a ete ecrit apres une panne qui a
coute une matinee — `textarea{max-height:130px}`, une regle du champ de consigne, bridait
aussi le champ de l'editeur, et tout clic passe la septieme ligne tombait a cote. Le
navigateur est optionnel : absent, le banc le dit et sort en 0. Pour l'installer sur une
machine neuve :

```bash
sudo apt-get install -y unzip libnss3 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 \
  libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 \
  libpango-1.0-0 libcairo2 libasound2t64 fonts-liberation
# chrome-headless-shell : la version courante est annoncee par
# https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json
curl -sSL -o /tmp/chs.zip https://storage.googleapis.com/chrome-for-testing-public/<version>/linux64/chrome-headless-shell-linux64.zip
sudo unzip -q -o /tmp/chs.zip -d /opt/chs
sudo ln -sf /opt/chs/chrome-headless-shell-linux64/chrome-headless-shell /usr/local/bin/chs
```

`PD_CHROME=<chemin>` designe un autre binaire (Chrome, Chromium) si besoin.

**L'assembleur 68000** (la colonne MACHINE de l'atelier). Le partage : le serveur
assemble, le navigateur execute. Deux pieces, et une seule s'installe.

Le coeur d'execution, **Musashi compile en WebAssembly**, est dans le depot
(`public/vendor/musashi.out.mjs` + `musashi-universal.out.wasm`, 3,7 Mo) : il tourne dans
la page, pas ici. Le nom du `.wasm` n'est pas libre — le module va le chercher a cote de
lui sous ce nom precis.

L'assembleur, lui, **n'est pas dans le depot** : c'est un ELF Linux, il n'aurait aucun
sens du cote Mac. C'est `vasm` en syntaxe Motorola, et non le `m68k-linux-gnu-as` que
propose apt : `as` veut la syntaxe GNU (`.org`, `%d0`, `|` pour commenter), pas celle
qu'on apprend et qu'on ecrit (`ORG $1000`, `DC.W`, `*`). Donner l'un pour l'autre, c'est
refuser la premiere ligne de tous les programmes du cours.

```bash
curl -sSLO http://sun.hasenbraten.de/vasm/release/vasm.tar.gz
tar xzf vasm.tar.gz && cd vasm && make CPU=m68k SYNTAX=mot
install -m755 vasmm68k_mot ~/.local/bin/
```

L'onglet **68K** de la colonne de droite n'apparait que si le chantier contient au moins
un fichier assembleur — `GET /api/code/asm68` marche le dossier, borne en profondeur et
en nombre d'entrees, et s'arrete au premier trouve. Dans un projet Python, la colonne
appartient donc entierement a Claude et rien ne signale une machine qui n'a rien a faire
la.

Absent, la route `/api/asm68k` le dit en clair (« vasm n'est pas installe sur ce
serveur ») au lieu de rendre un echec muet, et le banc de l'atelier saute les controles
d'execution en le signalant. `PD_VASM=<chemin>` designe un autre binaire.

**Le donjon et ses trois sources de donnees.** Les REGLES viennent du simulateur
Showdown qu'on heberge deja (`~/showdown/dist/data`) : 1 139 especes jouables, doubles
types, statistiques, evolutions et surtout les NIVEAUX D'APPRENTISSAGE. Les NOMS
FRANCAIS viennent de deux CSV de PokeAPI (langue 5) — le simulateur ne parle qu'anglais.
Les IMAGES viennent de SpriteCollab, qui decide aussi du casting : on ne tire que les
especes qu'elle a dessinees (962 de base + 54 formes regionales, chacune dans son
sous-dossier `sprite/<num>/<forme>/`).

Les trois sont fondues une fois dans `~/.claude/phone_director/pmd/` (`formes.json`,
`noms.json`) : les 11 Mo du tracker et les CSV ne sont donc tires qu'a la premiere
partie. Supprimer ce dossier ne casse rien — il se refait au prochain lancement, avec un
aller-retour reseau de plus. Sans reseau du tout, le donjon marche en anglais et avec
des pastilles de couleur.

Piege deja paye : `psGet` plafonnait a 6 Mo. Le tracker en fait 11, il arrivait donc
TRONQUE, `JSON.parse` echouait en silence et le casting etait vide sans que rien ne le
dise. Le plafond est desormais un argument.

**Ce qu'il ne faut jamais supprimer** : `~/.claude/phone_director/runs/` (tout
l'historique des conversations, auquel le flux du telephone renvoie) et `charts/`.

**NE LANCE PAS UN SCRIPT PYTHON DEPUIS `/tmp`** (24 novembre 2026). Des fichiers y
trainent, poses par des agents de passage, et **`/tmp/inspect.py` existe** : Python met
le dossier du script en tete de `sys.path`, donc `import inspect` ramene ce fichier-la au
lieu du module standard. Tout script lance depuis `/tmp` meurt alors dans une bibliotheque
qui n'a rien demande — ici `import matplotlib` echouant sur `No module named 'bpy'`, ce
qui ne ressemble en rien a la vraie cause. Un sous-dossier (`/tmp/<essai>/`) suffit a
s'en sortir.

---

## 6. Ce qui differe de la version Mac

Le code est **le meme fichier**, avec un drapeau `MAC = process.platform === 'darwin'`
— deux copies divergeraient au premier correctif.

- **Memoire** : `/proc/meminfo` au lieu de `vm_stat`. On lit `MemAvailable`, pas
  `MemFree` : ce dernier ignore le cache, qui est de la place disponible, et ferait
  croire a une machine saturee des le premier `git clone`.
- **Notifications** : pas de banniere `osascript`, ntfy fait le travail. Le sujet
  a change avec la machine — il est annonce au demarrage dans le journal.
- **Fenetres** : ni Ghostty ni `viewer.js`. Les sessions tmux existent quand meme
  et se regardent en SSH : `tmux -L pd attach -t <session>`.
- **Chromium** au lieu de Google Chrome pour les captures (`chromeBin()`), annonce
  tel quel dans le prompt des agents — sinon ils recopient un chemin macOS.
- **`/api/reveal`** rend 501 : il n'y a pas de Finder.
- **La veille WhatsApp a ete retiree** du code le 8 septembre 2026 : sa base vit
  dans WhatsApp Desktop, sur le Mac, elle ne pouvait pas suivre.
- **Les fichiers locaux du Mac n'existent pas ici.** Tout passe par git.

---

## 6 bis. Showdown — le simulateur local

`showdown.service` fait tourner le depot **smogon/pokemon-showdown** (`~/showdown`,
hors du depot pd-cloud) sur **127.0.0.1:8000**. L'arcade s'y connecte par le relais
`wss://pd-cloud.tail39a2cc.ts.net:8787/api/ps`.

```bash
sudo systemctl status showdown        # etat
tail -f ~/.claude/phone_director/showdown.log
```

Le refaire de zero :

```bash
git clone --depth 1 https://github.com/smogon/pokemon-showdown.git ~/showdown
cd ~/showdown && npm install --no-audit --no-fund
cp config/config-example.js config/config.js
sed -i "s/^exports.bindaddress = .*/exports.bindaddress = '127.0.0.1';/" config/config.js
sudo systemctl enable --now showdown
```

> **Piege deja paye** : le port doit etre donne **en argument**
> (`start --no-security 8000`). Sans argument, `listen()` interroge `cloud-env`, qui
> rend `0.0.0.0` et **ecrase** le `bindaddress` du fichier de config — le simulateur
> s'ouvre alors sur toutes les interfaces.

> **Piege deja paye** : le serveur **officiel** est inutilisable depuis ce VPS. Son
> IP est classee proxy (« your IP is currently locked due to being a proxy »), et leur
> `action.php`, qui signe les connexions, ne renvoie aucun en-tete CORS — le navigateur
> ne peut donc pas la lire lui-meme. D'ou le simulateur local, qui n'a besoin d'aucune
> signature (`--no-security`).

Ce que le local n'a pas : ni echelle, ni adversaires humains. Pour jouer seul contre
la machine, il faut un **bot** qui se connecte au meme serveur (`poke-env` et ses
joueurs heuristiques, ou un bot maison) — Showdown ne contient aucune IA.

---

## 7. Securite — l'etat actuel, et ce qui reste ouvert

Fait : connexion SSH **par cle uniquement** (`PasswordAuthentication no`), root
interdit, mises a jour de securite automatiques, acces a l'app **restreint au
tailnet par `ufw`**, secrets en `umask 077`.

> **Piege deja paye, et le plus gros** : « restreint au tailnet » etait **faux**
> jusqu'au 20 septembre 2026. `server.listen` ecoute sur `0.0.0.0`, il n'y avait
> **aucun pare-feu** (`ufw` inactif, `iptables -P INPUT ACCEPT`), et
> `https://213.32.71.93:8787/` repondait **200** depuis l'Internet : l'app entiere,
> ses agents en `bypassPermissions` et `/api/shell` — un terminal — a qui scanne le
> port. Le tailnet ne protege rien tout seul : c'est une interface de plus, pas une
> barriere. Les regles posees :
>
> ```bash
> sudo ufw allow 22/tcp            # ssh par cle, sur l'IP publique
> sudo ufw allow in on tailscale0  # tout le tailnet, lui, passe
> sudo ufw allow 41641/udp         # sans quoi tailscale retombe sur un relais
> sudo ufw default deny incoming && sudo ufw --force enable
> ```
>
> A verifier depuis la 4G du telephone, pas depuis la machine : un paquet envoye a sa
> propre IP publique passe par `lo`, que `ufw` laisse entrer — le test local ne prouve
> donc RIEN.

> **Piege deja paye** : sshd garde la **premiere** valeur lue, et cloud-init pose un
> `/etc/ssh/sshd_config.d/50-cloud-init.conf` qui **autorise** le mot de passe. Un
> fichier `99-*.conf` est donc sans effet. Le notre s'appelle `01-pd.conf`.

Restent ouverts, assumes :

- **L'URL n'a pas de jeton.** Qui est sur le tailnet pilote les agents. C'est le
  choix d'origine (une URL nue s'installe sur l'ecran d'accueil) ; le tailnet est
  la barriere. `--token auto` retablirait une protection mais casserait
  l'installation en app.
- **La cle privee du Mac n'a pas de phrase de passe.** Qui a la session macOS
  ouverte a le serveur. Corrigeable par `ssh-keygen -p -f ~/.ssh/id_ed25519` puis
  `ssh-add --apple-use-keychain`.
- **Les branches d'`hu-vi/ASSET_01` ne sont pas protegees**, `main` et `prod`
  comprises. Le hook `PreToolUse` demande l'accord avant un `git push` — il est
  actif et verifie — mais il protege de l'agent, pas d'un « oui » donne trop vite,
  et il ne voit pas ce qui pousse hors agent. Faire pousser sur `Antoine/<sujet>`,
  et demander a Hugo (proprietaire du depot) de proteger `main` et `prod`.

---

## 8. Si tout est perdu

L'ordre : commander le VPS (§3.1) → mot de passe (§3.2) → cle SSH puis
`./install.sh` (§3.3) → les deux secrets (§3.4) → Tailscale (§3.5) → demarrer (§3.6)
→ recloner les projets et recopier les skills (§4).

Ce qui est **irrecuperable** sans sauvegarde : `~/.claude/phone_director/runs/`, et
les projets non versionnes (`moto`, `Random`, `TopGun`). Tout le reste se refait
depuis ce fichier et `install.sh`. **Activer les snapshots OVH** — c'est la seule
chose qui manque encore a cette machine.

## Le salon du jeu a deux — le SEUL port public de cette machine

Depuis le 24 septembre 2026, le VPS repond sur Internet, sur **443 et lui seul**, et ce
qu'il y a derriere n'est pas l'app : c'est `duo.service` (`bin/duo.js`), un processus
separe qui ne sait faire qu'une chose, jouer une partie de donjon a deux. Ni agents, ni
`/api/shell`, ni fichiers hors `public/jeu`. Le **8787 reste ferme** — il ecoute sur
`0.0.0.0` mais `ufw` ne le laisse passer que par `tailscale0`, comme avant.

| | |
|---|---|
| Adresse | `https://vps-c4b96519.vps.ovh.net/duo/<secret>` |
| Secret | `~/.claude/phone_director/duo.json` — tire une fois, ne change jamais |
| Service | `duo.service` → `bin/duo.js`, port 443, `CAP_NET_BIND_SERVICE` |
| Certificat | Let's Encrypt sur le nom OVH de la machine, renouvele par `certbot.timer` |
| Copie du certificat | `bin/duo-cert.sh`, installe en hook de deploiement certbot |
| Pare-feu | `443/tcp` (le salon) et `80/tcp` (ACME, rien n'ecoute dessus le reste du temps) |

**Le lien EST le mot de passe** : l'adresse est publique, le chemin ne l'est pas. C'est
le meme raisonnement que le sujet ntfy. Le changer : editer `duo.json` et relancer le
service — mais il faudra le renvoyer a l'ami.

**Le certificat ne se prend PAS pour le nom Tailscale.** `.ts.net` a le sien, delivre
par Tailscale, et il ne couvre pas le nom OVH. Ici c'est Let's Encrypt, en HTTP-01, ce
qui demande que le port 80 soit ouvert au moment du renouvellement — il l'est, et rien
n'ecoute dessus entre deux renouvellements. A savoir : `vps.ovh.net` n'est PAS dans la
liste des suffixes publics, donc le quota Let's Encrypt de ce nom est partage avec tous
les VPS d'OVH (50 certificats par semaine). Le premier essai est passe ; s'il devait
echouer un jour, prendre un nom a soi (DuckDNS ou un domaine) et refaire un `certbot
certonly --standalone -d <nom>`.

**Le salon a besoin de l'app** pour les especes, les attaques et les sprites : il les
demande a `https://127.0.0.1:8787` (`/api/pmd/...`). `pd.service` arrete, on ne peut pas
lancer de descente — mais une partie en cours continue, elle n'a plus besoin de rien.

