/**
 * Le banc de MISE EN PAGE : la page reelle, dans un vrai navigateur, sans serveur.
 *
 * `test/ui.js` verifie les regles ; il ne peut pas voir la geometrie — son faux DOM n'a
 * ni largeur ni hauteur. C'est pourtant la que se cachait la panne la plus couteuse de
 * l'editeur : la regle generale `textarea{max-height:130px}`, ecrite pour le champ de
 * consigne, plafonnait AUSSI celui de l'editeur. Il mesurait 130 px quel que soit le
 * fichier, et tout clic passe la septieme ligne tombait a cote — « je n'arrive pas a
 * cliquer pour editer ». Aucun controle logique ne pouvait l'attraper.
 *
 * Fonctionnement : on prend `public/index.html` TEL QUEL, on lui prepend un bouchon qui
 * remplace `fetch` et `EventSource` (le banc n'a pas de serveur), on lui append les
 * controles, on sert le tout sur un port libre, et on demande a Chrome de rendre la page
 * puis d'en cracher le DOM final (`--dump-dom`). Les resultats voyagent dans un `<div>` :
 * pas de protocole a parler, pas de dependance npm.
 *
 * Le navigateur est OPTIONNEL : absent, le banc le dit et sort en 0 — un Mac sans
 * chrome-headless-shell doit pouvoir lancer `pd test` comme avant. Pour l'installer :
 * chrome-headless-shell (googlechromelabs.github.io/chrome-for-testing), puis
 * `PD_CHROME=<chemin>` ou un lien `chs` dans le PATH.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const RACINE = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

function trouveNavigateur() {
  if (process.env.PD_CHROME && fs.existsSync(process.env.PD_CHROME)) return process.env.PD_CHROME;
  for (const nom of ['chs', 'chrome-headless-shell', 'chromium', 'google-chrome']) {
    const r = spawnSync('which', [nom], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

/** La page de l'app, encadree du bouchon et des controles. */
function harnais() {
  const src = fs.readFileSync(path.join(RACINE, 'public', 'index.html'), 'utf8');
  const i = src.indexOf('<script>');   // le script de l'app : tout ce qui precede est du decor
  return src.slice(0, i) + lire('layout-stub.html') + src.slice(i) + lire('layout-checks.html');
}

const nav = trouveNavigateur();
if (!nav) {
  console.log('  (navigateur absent : controles de mise en page ignores — voir test/layout.js)');
  process.exit(0);
}

const page = harnais();
const srv = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(page);
});
srv.listen(0, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  // `spawn` et non `execFileSync` : le serveur qui sert la page vit dans CE processus.
  // Un appel bloquant tiendrait la boucle d'evenements, la requete du navigateur ne
  // serait jamais servie, et le banc mourrait sur un delai d'attente.
  // `--virtual-time-budget` : le navigateur avance ses horloges au plus vite et rend la
  // main des que la page est calme — sans lui, il faudrait attendre en vrai temps.
  const p = spawn(nav, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--window-size=1280,900', '--virtual-time-budget=6000', '--dump-dom', url],
  { stdio: ['ignore', 'pipe', 'ignore'] });
  let dom = '';
  p.stdout.on('data', (d) => { dom += d; });
  const minuteur = setTimeout(() => p.kill('SIGKILL'), 90000);
  p.on('close', () => {
    clearTimeout(minuteur);
    srv.close();
    const m = /<div id="RESULTS">([\s\S]*?)<\/div>/.exec(dom);
    if (!m) {
      console.log('  ECHEC  aucun resultat : la page n a pas fini de se charger');
      process.exit(1);
    }
    const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'").replace(/&amp;/g, '&');
    let ko = 0;
    dec(m[1]).split(' @@ ').forEach((l, i) => {
      const b = l.split(' ~ ');
      if (b[0] !== 'OK') ko += 1;
      console.log(String(i + 1).padStart(2, '0') + '. ' + b[1] + ' : ' + b[2] + ' ' + b[0]);
    });
    process.exit(ko ? 1 : 0);
  });
});
