# Showdown — le simulateur local et le jeu en ligne

Le service, le relais, les sprites, et le verrou d'IP de leur serveur.
A lire avant de toucher au client Showdown ou aux routes `/api/ps/`.

- **SHOWDOWN TOURNE SUR LA VM** (`showdown.service`, `~/showdown`, le depot smogon).
  Il ecoute sur **127.0.0.1:8000** et n'est joignable que par le relais WebSocket de
  `server.js` : `wss://<hote>:8787/api/ps` (`brancheShowdown`). Trois raisons de
  l'heberger : l'IP de ce VPS est **verrouillee** chez eux (« your IP is currently
  locked due to being a proxy » — mesure en connectant une sonde), leur `action.php`
  qui signe les connexions **n'a aucun en-tete CORS**, et surtout c'est notre
  simulateur — formats, regles et Pokemon sur mesure, ce qui est tout l'interet.
  Le port **8000 ne doit jamais etre publie** : `--no-security` fait tomber
  l'authentification des invites, ce qui est voulu en local et inacceptable dehors.
  Le **port en argument** (`start --no-security 8000`) n'est pas cosmetique : sans lui
  `listen()` passe par `cloud-env`, qui rend `0.0.0.0` et **ecrase** le `bindaddress`
  de `config/config.js`.
- **La cartouche Showdown, et la regle qui decide de tout.** Elle est dans le rayon avec
  les autres, a la couleur de la Gold (`#d29922`) : c'est une chose qu'on lance, pas un
  reglage. Un tap ouvre le serveur **officiel** (des adversaires humains, l'echelle), un
  appui long le **simulateur local**. L'ecran garde la forme d'une DS — le combat en haut,
  les actions en bas — et c'est la raison d'avoir ecrit ce client plutot que de forker le
  leur : leur page ne se coupe pas en deux.
  **En ligne, la connexion part du TELEPHONE et jamais du VPS** : l'IP du VPS est classee
  proxy chez eux (« your IP is currently locked ») et toute connexion venue d'ici est
  refusee. Le serveur ne fait qu'une chose, signer l'identite
  (`/api/ps/assertion` → leur `action.php`, qui n'a aucun en-tete CORS et que le
  navigateur ne peut donc pas lire lui-meme). Ne fais jamais passer le jeu en ligne par
  le relais `/api/ps` : il est pour le simulateur **local**, que Safari refuserait
  d'atteindre en `ws://` depuis une page `https`.
  Les **sprites passent par nous** (`/api/ps/sprite/<jeu>/<fichier>`, garde dans
  `~/.claude/phone_director/ps-sprites/`) : poser un fichier du meme nom **remplace** le
  sprite, c'est la porte d'entree de la customisation. La regle de nommage n'est pas
  celle qu'on devine — le **premier** tiret separe l'espece de sa forme, les suivants
  disparaissent (`Necrozma-Dusk-Mane` → `necrozma-duskmane`, `Tapu Koko` → `tapukoko`).
  Le **type et la puissance** des attaques viennent du dex du simulateur local
  (`/api/ps/moves`) : le protocole ne les donne pas, et sans eux les quatre boutons sont
  quatre rectangles gris.
  **Leur serveur peut refuser l'IP du telephone** (« currently locked due to being a
  proxy ») : c'est arrive des le premier essai, sur l'IP d'Antoine. Verifie dans leur
  source — `punishments.ts` pose `#hostfilter` des que `IPTools.getHostType` rend
  `proxy`, et **seul un compte du staff** (`user.trusted`) y echappe. **Aucune ligne de
  code d'ici ne leve ce verrou** : ni un autre nom, ni un compte enregistre, ni le
  relais — qui aggraverait meme les choses, l'IP du VPS etant verrouillee elle aussi.
  Les seules issues sont a eux (appel depuis leur client) ou a lui (autre reseau, VPN
  coupe).
  **MAIS UN COMPTE VERROUILLE JOUE QUAND MEME** — leur `ladders.ts` l'accepte a la
  recherche de combat, il lui retire seulement les surnoms et la **parole**. Le verrou
  n'est donc pas une fin de partie et ne doit jamais eteindre les boutons. Le piege qui
  a coute le premier vrai essai : le serveur annonce le nom **precede de son symbole de
  groupe**, `‽` pour un compte verrouille (`user-groups.ts`). On se cherchait par
  `startsWith`, on ne se reconnaissait pas, et « chercher un combat » restait eteint
  alors que tout fonctionnait. Comparer les **identifiants** (`psMemeNom`), jamais les
  noms affiches. Ne recode pas une enieme tentative de contournement du verrou :
  il n'y en a pas, et il n'en faut pas.
