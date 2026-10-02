# Recuperer le jeton Moodle (acces aux cours) — tuto

Ce qu'on a fait le 13 septembre 2026 pour que le serveur rapatrie seul les polycopies de
`moodle.epita.fr`. A refaire a l'identique le jour ou le jeton expire (`jeton Moodle
perime — il faut en refaire un` dans l'app).

**Resultat** : trois lignes dans `~/.moodle-env`, et plus rien a faire ensuite.

```
MOODLE_URL=https://moodle.epita.fr
MOODLE_TOKEN=<32 caracteres hexa>
MOODLE_USERID=<ton id Moodle>
```

---

## 0. Pourquoi c'est un parcours et pas un mot de passe

Moodle expose tout ce qu'il sait par son service web
(`/webservice/rest/server.php`) — a condition de tenir un **jeton**. Trois constats, tous
verifies avant d'ecrire une ligne de code :

```bash
curl -s 'https://moodle.epita.fr/lib/ajax/service-nologin.php?info=tool_mobile_get_public_config' \
  -H 'Content-Type: application/json' \
  --data '[{"index":0,"methodname":"tool_mobile_get_public_config","args":{}}]'
```

- `enablewebservices: 1` et `enablemobilewebservice: 1` → l'API REST est ouverte, **pas
  besoin de scraper** les pages.
- `typeoflogin: 3` → connexion par **SSO navigateur** (Forge ID → Microsoft). Donc
  `login/token.php?username=…&password=…` repond **toujours** `invalidlogin`, meme avec
  les bons identifiants. Ce n'est pas une erreur de frappe, c'est la configuration.
- `qrcodetype: 2` → le **login par QR est annonce actif**. C'est la piste qu'on a suivie
  d'abord, et elle ne marche pas ici (section suivante).

## 1. Le QR : pourquoi il n'a rien donne

Sur un Moodle ordinaire, le QR se prend dans **Preferences → App mobile → code QR
d'acces**, il vit 10 minutes, et `tool_mobile_get_tokens_for_qr_login` l'echange contre
un jeton longue duree.

Ici, non :

```bash
for u in /admin/tool/mobile/qrcode.php /admin/tool/mobile/index.php \
         /admin/tool/mobile/autologin.php /user/qrlogin.php; do
  printf "%-36s " "$u"; curl -s -o /dev/null -w "%{http_code}\n" "https://moodle.epita.fr$u"
done
```

**404 partout** : la page qui dessine le QR n'est pas servie, et l'ecran « App mobile »
des preferences ne contient aucun code a photographier. `qrcodetype: 2` dit que la
fonction existe cote plugin, pas qu'il y a une page pour l'afficher.

Deux fausses pistes a ne pas refaire :

- **la « clef de securite » / clef RSS** de la page des preferences (32 hexa, elle a
  l'air d'un jeton) : le service web la refuse (`invalidtoken`), elle n'ouvre que des
  flux de forum ;
- envoyer `tool_mobile_get_tokens_for_qr_login` avec une clef bidon en se faisant passer
  pour l'app (`User-Agent: MoodleMobile 4.4.0`) : la fonction repond bien « clef
  incorrecte » et non « fonction inconnue » — c'est ce qui a fait croire que le QR etait la
  bonne porte. Sans page pour generer la clef, ca ne mene a rien.

## 2. Ce qui marche : le parcours de l'app mobile dans Safari

L'app mobile n'utilise pas le QR pour se connecter : elle ouvre
`admin/tool/mobile/launch.php`, laisse le SSO faire son travail, et recoit le jeton dans
l'URL de retour. On fait la meme chose a la main, **une fois**.

**a)** Sur le telephone (ou n'importe quel navigateur deja connecte au SSO), ouvrir :

```
https://moodle.epita.fr/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=4471&urlscheme=https
```

Deux parametres comptent :

- `passport` : **n'importe quel nombre**. Moodle le melange au nom du site pour que
  l'app verifie qu'elle parle bien au bon serveur ; nous, on ignore cette verification.
- `urlscheme=https` : **l'astuce**. Par defaut l'app demande `urlscheme=moodlemobile`,
  et la redirection finale `moodlemobile://token=…` est avalee par le systeme — on ne
  voit jamais le jeton. Avec `https`, la redirection devient une **adresse que le
  navigateur essaie d'ouvrir** et affiche donc dans sa barre.

**b)** Se connecter (Microsoft). A la fin, le navigateur tombe sur une **page d'erreur**
du genre « adresse non valide » ou « serveur introuvable » : **c'est le signe que ca a
marche**, il n'y a rien a ouvrir au bout.

**c)** Taper la barre d'adresse et **copier l'URL entiere**. Elle ressemble a :

```
https://token=Zm...UmUE=/#
```

## 3. Decoder le jeton

La partie apres `token=` est du **base64**. Decodee, elle contient trois champs separes
par `:::` :

```
<md5 du site+passport> ::: <le jeton> ::: <jeton prive>
```

Seul le **deuxieme** nous interesse :

```bash
python3 -c "
import base64,sys
s=sys.argv[1].split('token=')[1].rstrip('/#')
print(base64.b64decode(s).decode('latin1').split(':::')[1])
" 'https://token=Zm...UmUE=/#'
```

**Le piege de la casse.** Dans l'URL de retour, `token=…` se retrouve en position de
**nom d'hote** — et un navigateur normalise un hote en **minuscules**. Le base64 copie
depuis Safari arrive donc tout en bas de casse et ne se decode plus en rien de lisible.
Rattrapage : le base64 se decode **par blocs de 4 caracteres independants**, et les deux
premiers champs sont de l'**hexadecimal** ; on essaie donc les deux casses de chaque
lettre bloc par bloc et on garde le seul resultat fait de `[0-9a-f:]` —

```bash
python3 - <<'PY'
import base64, itertools, sys
s = sys.argv[1] if len(sys.argv) > 1 else input('base64 : ')
s = s.rstrip('=')
ok, out = set('0123456789abcdef:'), []
for i in range(0, len(s) // 4 * 4, 4):
    blk, cands = s[i:i+4], set()
    for combo in itertools.product(*[[c.lower(), c.upper()] if c.isalpha() else [c] for c in blk]):
        try: d = base64.b64decode(''.join(combo)).decode('latin1')
        except Exception: continue
        if all(ch in ok for ch in d): cands.add(d)
    out.append(cands.pop() if len(cands) == 1 else '?' * 3)
print(''.join(out))
PY
```

Sortie obtenue le 13 septembre :

```
fd5f6d…c21a7:::5a38b8…324b::???????????????????
```

Le `md5` et le jeton sortent nets, le **jeton prive** reste illisible (il melange les
casses) — on n'en a pas besoin. **Mieux** : copier l'URL depuis un navigateur qui
n'abaisse pas la casse, ou lire la redirection dans l'inspecteur reseau ; le decodage est
alors direct.

## 4. Verifier avant de ranger

Un jeton valide se reconnait en un appel — et Moodle ne rend **jamais** de code HTTP
d'erreur, c'est le JSON qu'il faut lire :

```bash
T=<le jeton>
curl -s https://moodle.epita.fr/webservice/rest/server.php \
  -d "wstoken=$T&moodlewsrestformat=json&wsfunction=core_webservice_get_site_info" \
  | python3 -m json.tool | head -20
```

Attendu : `fullname`, `username`, `userid` (c'est le `MOODLE_USERID`) et `release`
(4.5.10 ici). Si la reponse contient `exception` / `errorcode: invalidtoken`, le jeton
est mauvais — recommencer en 2.

Deuxieme verification, celle qui compte vraiment : **telecharger un PDF de bout en bout**.
Les `fileurl` rendus par le service web ne sont lisibles qu'avec le jeton en parametre :

```bash
curl -s "<fileurl>?token=$T" -o /tmp/t.pdf && head -c 8 /tmp/t.pdf   # doit donner %PDF-1.x
```

## 5. Ranger le jeton

Hors du depot, lisible du seul proprietaire, comme `~/.pd-env` :

```bash
umask 077
printf 'MOODLE_URL=https://moodle.epita.fr\nMOODLE_TOKEN=%s\nMOODLE_USERID=%s\n' \
  "$T" "$UID_MOODLE" > ~/.moodle-env
chmod 600 ~/.moodle-env
```

Le serveur le relit a chaque appel (`moodleConf()` dans `server.js`) : **aucun
redemarrage necessaire**. `PD_MOODLE_URL` / `PD_MOODLE_TOKEN` / `PD_MOODLE_USERID`
l'emportent sur le fichier — c'est par la qu'on essaie une instance de test.

## 6. Ce qu'on en tire ensuite

Le jeton pose, la recolte des cours est trois appels, tous en **lecture** :

| appel | ce qu'il rend |
|---|---|
| `core_webservice_get_site_info` | qui je suis (`userid`), la version |
| `core_enrol_get_users_courses` (`userid`) | mes cours, avec `startdate` et `shortname` |
| `core_course_get_contents` (`courseid`) | les sections du prof et leurs fichiers (`fileurl`, `timemodified`, `filesize`) |

Puis chaque `fileurl` + `?token=…` donne le PDF. C'est exactement ce que fait
`moodleSync()` — bouton **⟳** de la bibliotheque, aucun agent reveille, aucun cout.

Deux limites a connaitre :

- **ne pas tout rapatrier** : la scolarite entiere fait 37 cours et 496 PDF, soit 315 Mo
  et quatre minutes. Limite aux matieres du semestre (l'engrenage ⚙), la meme recherche
  prend 16 secondes.
- **les fonctions qui ecrivent sont interdites** (`mod_quiz_start_attempt`,
  `mod_quiz_process_attempt`) : elles ouvrent et envoient une copie, et la plupart des
  devoirs n'autorisent qu'un seul essai. `moodleLecture` refuse a l'execution toute
  fonction hors de `core_webservice_get_` / `core_enrol_get_` / `mod_quiz_get_`.
