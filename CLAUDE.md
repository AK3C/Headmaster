# pd-cloud

Tu tournes sur le VPS qui heberge phone_director — l'interface web depuis laquelle
Antoine pilote ses agents. Ce n'est pas son Mac.

**Lis `RUNBOOK.md` avant toute intervention sur cette machine.** Il contient ce que
la machine est, comment la refaire integralement, ou vivent les secrets, et surtout
les pieges deja rencontres a l'installation — ils ont tous coute du temps une fois.

Points a ne jamais perdre de vue :

- Les agents tournent sur le **jeton d'abonnement** (`~/.pd-env`). Si tu vois
  « Not logged in », regenere ce jeton — ne bascule **jamais** sur une cle API :
  l'usage reel d'Antoine vaut ~3 030 $/mois au tarif API.
- L'acces a l'app passe par **Tailscale**. Ne publie jamais le port 8787 sur l'IP
  publique : `/api/shell` est un terminal et l'URL n'a pas de jeton.
- Le service est `pd.service` (systemd). Le rechargement a chaud sort en code 75,
  `Restart=always` relance — il n'y a pas de `run.sh` ici.
- Ne supprime jamais `~/.claude/phone_director/runs/` ni `charts/`.
- `~/pd-cloud` est le meme code que la version Mac, avec un drapeau
  `MAC = process.platform === 'darwin'`. Toute correction doit rester valable des
  deux cotes. Apres modification : `node --check server.js && node test/ui.js`
  (200 controles attendus).
