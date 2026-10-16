# Zeus : l'emploi du temps (lien ICS d'abonnement) — tuto

Ce qu'on a fait le 16 octobre 2026 pour que le serveur rapatrie seul l'emploi du temps
de `zeus.ionis-it.com`. A refaire a l'identique le jour ou le lien est revoque
(`Zeus a repondu 401 — le lien ICS a change ou a ete revoque` dans le journal).

**Resultat** : une ligne dans `~/.zeus-env`, et plus rien a faire ensuite.

```
ZEUS_ICS_URL=https://zeus.ionis-it.com/api/group/<idGroupe>/ics/<jeton>
```

---

## 0. Ce qu'est Zeus, et pourquoi l'API est fermee

Zeus est un **front Angular** (`zeus.ionis-it.com`, bundle `main.*.js`) pose sur une API
REST `/api/*`. Les endpoints se lisent directement dans le bundle :

```bash
curl -s https://zeus.ionis-it.com/main.<hash>.js -o /tmp/z.js
grep -oE '/api/[a-zA-Z0-9/{}$._-]*' /tmp/z.js | sort -u
```

Ce qu'on y trouve : `/api/User/OfficeLogin`, `/api/User/UserProfile`, `/api/course`,
`/api/group`, `/api/room`, `/api/teacher`, `/api/reservation`, `/api/location`.

L'authentification est un **SSO Microsoft** (`assets/env.js` :
`officeClientId=39cd5b3d-08c6-4e1b-8730-6603bc77ba45`, tenant `common`). Le parcours est :
jeton Microsoft → `POST /api/User/OfficeLogin {accessToken}` → **jeton Zeus**, pose ensuite
en `Authorization: Bearer` par un intercepteur Angular sur **toutes** les requetes.

Donc, comme pour Moodle : pas de login/mot de passe utilisable, et — pire que Moodle — le
jeton obtenu est **court** (de l'ordre de l'heure). Le ranger dans un fichier n'aurait
servi qu'une matinee. Verifie : sans Bearer, `/api/teacher/public`,
`/api/group/hierarchy` et `/api/User/testAuth` repondent tous **401**.

## 1. La seule porte qui reste ouverte : le lien ICS

Le bundle construit, dans sa modale d'export, des URL de cette forme
(`generateLink`, trois variantes `group` / `teacher` / `room`) :

```
${origin}/api/group/${selectedGroup}/ics/${profile.token}${startDate ? '?startDate=…' : ''}
```

Le jeton est **dans le chemin**, pas dans un en-tete. Ce n'est pas un oubli : ce lien est
fait pour etre **colle dans un agenda** (Apple Calendrier, Google Agenda), et un client
de calendrier ne sait pas envoyer de Bearer. La route est donc servie **anonymement** et
valide le jeton du chemin elle-meme.

C'est tout ce dont on a besoin : un jeton long, personnel, et aucune session a entretenir.

**Attention a l'indice trompeur** : avec un jeton bidon
(`/api/group/1/ics/BADTOKEN`) la route repond **401**, exactement comme les routes
protegees. On pourrait en conclure qu'elle reclame un Bearer elle aussi. Non — c'est le
jeton du chemin qui est refuse. Avec le vrai jeton, elle rend 200 et `text/calendar`
sans aucun en-tete d'authentification.

## 2. Recolter le lien

Dans Zeus connecte : son planning → **« Generer un lien »** → choisir **son groupe** →
copier l'URL. Pour un eleve, l'emploi du temps personnel **est** celui de son groupe
(ici le 97).

Verifier avant de ranger :

```bash
curl -s "https://zeus.ionis-it.com/api/group/97/ics/<jeton>" -o /tmp/z.ics \
  -w "HTTP %{http_code} ct=%{content_type} taille=%{size_download}\n"
head -3 /tmp/z.ics     # doit donner BEGIN:VCALENDAR
```

Attendu : `200`, `text/calendar`, quelques dizaines de ko.

## 3. Ranger le lien

Hors du depot, lisible du seul proprietaire, comme `~/.pd-env` et `~/.moodle-env` :

```bash
umask 077
printf 'ZEUS_ICS_URL=%s\n' 'https://zeus.ionis-it.com/api/group/97/ics/<jeton>' > ~/.zeus-env
chmod 600 ~/.zeus-env
```

Le serveur le relit a chaque appel (`zeusConf()` dans `server.js`) : **aucun redemarrage
necessaire** pour changer de lien. `PD_ZEUS_URL` l'emporte sur le fichier — c'est par la
qu'on essaie un autre groupe.

## 4. Ce que le serveur en fait

| | |
|---|---|
| `zeusConf()` | le lien, ou `null` si la machine n'en a pas |
| `zeusParse(txt)` | les `VEVENT` → `{uid, start, end, summary, location}` (ms) |
| `zeusSync()` | va chercher l'ICS, parse, ecrit `~/.claude/phone_director/zeus.json` |
| `zeusResume(jours)` | ce qui vient, pour l'affichage (14 jours par defaut) |
| `zeusRafraichit()` | la relecture en tache de fond, jamais deux a la fois |
| `GET /api/zeus?jours=` | **lecture seule** : ne joint pas Zeus, repond hors ligne |
| `POST /api/zeus/sync` | forcer une relecture |

**Le rafraichissement est automatique** : 20 s apres le demarrage du serveur (le temps
que le reseau soit la), puis toutes les **3 h** (`ZEUS_INTERVALLE`). L'emploi du temps
bouge a la derniere minute — une relecture par jour ne suffirait pas, et relire un ICS
de 40 ko ne coute rien : ni compte, ni agent reveille, ni facture.

## 5. Deux regles du format ICS qu'on ne devine pas

Elles sont la raison d'etre de `zeusDeplie` et `zeusDesechappe` :

- **le pliage de ligne** : une ligne trop longue est coupee, et la suite commence par une
  **espace** (ou une tabulation). Lire le fichier ligne a ligne sans recoller donne des
  salles tronquees — un `LOCATION` de quatorze salles d'examen passe sur deux lignes :

  ```
  LOCATION:A202\, A207\, A208\, A105\, A108\, A204\, A106\, A107\, A109\, A2
   05\, A206\, A01\, A102\, A203
  ```

- **l'echappement** : `\,` `\;` `\n` `\\` dans les valeurs. Sans le defaire, chaque salle
  s'affiche avec une barre oblique devant sa virgule.

Troisieme detail, cote dates : `DTSTART:20261110T230000Z` est de l'**UTC** (le `Z`), et
une date nue (`20261110`, journee entiere) aussi par convention ici. Les afficher sans
conversion decale tous les cours d'une a deux heures selon la saison — c'est au rendu de
repasser en `Europe/Paris`, pas au stockage, qui reste en millisecondes UTC.
