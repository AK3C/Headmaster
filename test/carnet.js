/**
 * Le banc du CARNET : la vraie page, un vrai navigateur, un vrai serveur.
 *
 * Une app de prise de notes est faite de canvas et de gestes — rien de tout cela ne se
 * verifie dans un faux DOM. Ce banc ouvre la bibliotheque, cree un carnet, ecrit un
 * trait AU STYLET, verifie que le doigt ne laisse rien quand l'outil est « main »,
 * attend l'enregistrement automatique et relit la page sur le disque.
 *
 * Il monte son propre serveur (HOME et carnets dans un dossier temporaire : rien ne
 * touche aux vraies donnees), sert la page, relaie `/api` vers lui, et attend que la
 * page renvoie ses resultats. Le navigateur est optionnel, comme pour `test/layout.js` :
 * absent, le banc le dit et sort en 0.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const RACINE = path.join(__dirname, '..');

function trouveNavigateur() {
  if (process.env.PD_CHROME && fs.existsSync(process.env.PD_CHROME)) return process.env.PD_CHROME;
  for (const nom of ['chs', 'chrome-headless-shell', 'chromium', 'google-chrome']) {
    const r = spawnSync('which', [nom], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

const nav = trouveNavigateur();
if (!nav) {
  console.log('  (navigateur absent : controles du carnet ignores — voir test/carnet.js)');
  process.exit(0);
}

const page = fs.readFileSync(path.join(RACINE, 'public', 'notes.html'), 'utf8');
const checks = fs.readFileSync(path.join(__dirname, 'carnet-checks.html'), 'utf8');
try { new Function(/<script>([\s\S]*)<\/script>/.exec(checks)[1]); }
catch (e) { console.log('  ECHEC  les controles ne se parsent pas : ' + e.message); process.exit(1); }

// un serveur jetable : ses donnees vivent dans un dossier temporaire, jamais dans ~/notes
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-carnet-'));
const PORT_API = 8900 + Math.floor(Math.random() * 90);
const PORT_PAGE = PORT_API + 1;
const srvApi = spawn(process.execPath, [path.join(RACINE, 'server.js'),
  '--port', String(PORT_API), '--http', '--cwd', tmp, '--no-watch'],
{ env: { ...process.env, HOME: tmp, PD_NOTES_DIR: path.join(tmp, 'notes') }, stdio: 'ignore' });

let fini = false;
const bilan = (code) => {
  if (fini) return;
  fini = true;
  try { srvApi.kill('SIGKILL'); } catch {}
  try { srvPage.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  process.exit(code);
};

const srvPage = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/resultats') {
    let corps = '';
    req.on('data', (d) => { corps += d; });
    req.on('end', () => {
      res.writeHead(200); res.end('ok');
      let ko = 0;
      corps.split(' @@ ').forEach((l, i) => {
        const b = l.split(' ~ ');
        if (b[0] !== 'OK') ko += 1;
        console.log(String(i + 1).padStart(2, '0') + '. ' + b[1] + ' : ' + b[2] + ' ' + b[0]);
      });
      bilan(ko ? 1 : 0);
    });
    return;
  }
  // pdf.js, les fontes d'ecriture, et un vrai polycopie : ni l'import ni le rendu du
  // texte ne se verifient sans les vrais fichiers. Le chemin est garde ENTIER (les
  // fontes vivent dans `vendor/fonts/`) : le reduire a son basename servait la page
  // HTML a la place du CSS, et `document.fonts.check` disait oui sur une fonte de repli.
  if (/^\/vendor\/[a-z0-9/.-]+$/.test(req.url)) {
    const lib = path.join(RACINE, 'public', req.url.replace(/^\//, ''));
    if (lib.startsWith(path.join(RACINE, 'public', 'vendor')) && fs.existsSync(lib)) {
      const ext = path.extname(lib);
      res.writeHead(200, { 'content-type': ext === '.css' ? 'text/css; charset=utf-8'
        : ext === '.woff2' ? 'font/woff2' : 'text/javascript; charset=utf-8' });
      return res.end(fs.readFileSync(lib));
    }
  }
  if (req.url.startsWith('/fixture.pdf')) {
    const f = path.join(RACINE, 'test', 'fixtures', 'theorie-des-langages-rationnels.pdf');
    res.writeHead(200, { 'content-type': 'application/pdf' });
    return res.end(fs.readFileSync(f));
  }
  if (req.url.startsWith('/api/')) {
    const r = http.request({ host: '127.0.0.1', port: PORT_API, path: req.url,
      method: req.method, headers: req.headers }, (x) => { res.writeHead(x.statusCode, x.headers); x.pipe(res); });
    req.pipe(r);
    r.on('error', () => { res.writeHead(500); res.end('{}'); });
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page.replace('</body>', checks + '</body>'));
});

let chrome = null;
srvPage.listen(PORT_PAGE, '127.0.0.1', () => {
  // le serveur d'API met une seconde a se lever : on lui laisse le temps
  setTimeout(() => {
    // `PD_DPR=2` : deux pixels d'ecran par pixel CSS, comme une tablette. Le banc tourne
    // a 1 par defaut, et c'est exactement la ou se cachaient les defauts d'alignement
    // entre le rendu de pdf.js et le notre.
    const args = ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--window-size=' + (process.env.PD_WIN || '1180,860')];
    if (process.env.PD_DPR) args.push('--force-device-scale-factor=' + process.env.PD_DPR);
    args.push(`http://127.0.0.1:${PORT_PAGE}/`);
    chrome = spawn(nav, args, { stdio: 'ignore' });
  }, 2500);
  setTimeout(() => { console.log('  ECHEC  aucun resultat en 90 s'); bilan(1); }, 90000);
});
