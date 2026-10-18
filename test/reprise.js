/**
 * LA REPRISE APRES COUPURE — un tour interrompu par un redemarrage repart-il seul ?
 *
 * Ca ne se verifie pas autrement qu'en montant les deux cotes pour de vrai : un
 * serveur, un agent avec un tour en cours, le serveur qu'on tue comme le fait un
 * rechargement a chaud, puis le serveur suivant. Ce qui est en jeu n'est pas une regle
 * qu'on peut lire dans le code, c'est un ETAT qui doit traverser un `process.exit` —
 * `saveState` d'un cote, `reprendre()` de l'autre, et le fichier entre les deux.
 *
 * `HOME` est deplace : le `STATE_DIR` est code en dur (voir CLAUDE.md), et une instance
 * d'essai qui ecrirait dans le vrai ecraserait `server.json` — le hook d'autorisation
 * le lit pour joindre le serveur, et repondrait « phone_director injoignable ».
 *
 * `vibe` est bouchonne (`PD_VIBE_BIN`) : on ne verifie pas ce que Mistral repond, on
 * verifie que la consigne coupee REPART. Un binaire qui sort en 0 sans un mot suffit —
 * l'evenement `prompt` est emis avant le spawn.
 */
const { spawn, execSync } = require('child_process');
const fs = require('fs'), http = require('http'), os = require('os');
const HOME = '/tmp/pd-reprise-banc';
fs.rmSync(HOME, { recursive: true, force: true });
fs.mkdirSync(HOME + '/.claude/phone_director', { recursive: true });
fs.mkdirSync(HOME + '/.vibe', { recursive: true });
fs.writeFileSync(HOME + '/.vibe/.env', 'MISTRAL_API_KEY=essai-bidon');
const ETAT = HOME + '/.claude/phone_director/state.json';
const BOUCHON = HOME + '/vibe-bouchon';
fs.writeFileSync(BOUCHON, '#!/bin/sh\nsleep 0.3\nexit 0\n');
fs.chmodSync(BOUCHON, 0o755);
let ko = 0;
const R = (n, ok, i) => { if (!ok) ko++; console.log((ok ? 'OK  ' : 'KO  ') + n + ' : ' + i); };
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

function lance() {
  return spawn('node', ['server.js', '--port', '8899', '--http', '--no-watch', '--ntfy', 'off'],
    { cwd: __dirname + '/..', env: { ...process.env, HOME, PD_VIBE_BIN: BOUCHON }, stdio: ['ignore', 'pipe', 'pipe'] });
}
const attends = async (test, ms) => { const f = Date.now() + ms;
  while (Date.now() < f) { if (await test()) return true; await dors(200); } return false; };
const vivant = () => new Promise((r) => {
  const q = http.get('http://127.0.0.1:8899/api/state', (res) => { res.resume(); r(res.statusCode === 200); });
  q.on('error', () => r(false)); });

(async () => {
  let srv = lance();
  let log = ''; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  R('le serveur d essai repond', await attends(vivant, 15000), 'port 8899');

  // un agent mistral avec un tour en cours, ecrit directement dans l'etat
  srv.kill('SIGTERM'); await dors(1200); try { srv.kill('SIGKILL'); } catch {}
  fs.writeFileSync(ETAT, JSON.stringify({ agents: [{
    id: 'cyc1', name: 'Steelix', cwd: '/tmp', engine: 'vibe', model: 'mistral-medium-3.5',
    permissionMode: 'bypassPermissions', sessionId: '11111111-1111-1111-1111-111111111111',
    createdAt: new Date().toISOString(),
    pending: [{ text: 'LA CONSIGNE COUPEE', images: [], at: new Date().toISOString() }],
  }] }, null, 2));

  srv = lance(); log = '';
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  R('il repart', await attends(vivant, 15000), 'port 8899');
  const vu = await attends(async () => /reprise du tour interrompu/.test(log), 12000);
  R('il REPREND tout seul le tour coupe', vu,
    (log.split('\n').filter((l) => /reprise du tour interrompu/.test(l))[0] || 'rien dans le journal').trim());

  // le flux de l'agent doit porter la ligne, et la consigne doit etre repartie
  const ev = HOME + '/.claude/phone_director/runs/cyc1/events.jsonl';
  const lis = () => (fs.existsSync(ev) ? fs.readFileSync(ev, 'utf8').trim().split('\n')
    .map((l) => { try { return JSON.parse(l); } catch { return {}; } }) : []);
  await attends(async () => lis().some((e) => e.kind === 'prompt'), 15000);
  const lignes = lis();
  R('la conversation le dit, pour qu on sache pourquoi ca a bouge',
    lignes.some((e) => /reprise du tour interrompu/.test(e.note || '')),
    lignes.filter((e) => e.note).map((e) => e.note).join(' / ') || 'aucune note');
  R('la consigne coupee est bien repartie dans le process',
    lignes.some((e) => e.kind === 'prompt' && /LA CONSIGNE COUPEE/.test(e.text || '')),
    lignes.filter((e) => e.kind === 'prompt').map((e) => (e.text || '').slice(0, 30)).join(' | ') || 'aucune');

  // et l'etat garde la trace de la reprise, pour que le plafond tienne
  const apres = JSON.parse(fs.readFileSync(ETAT, 'utf8')).agents[0];
  R('la reprise est comptee sur le disque', apres.reprises === 1, 'reprises=' + apres.reprises);

  srv.kill('SIGTERM'); await dors(1000); try { srv.kill('SIGKILL'); } catch {}
  process.exit(ko ? 1 : 0);
})();
