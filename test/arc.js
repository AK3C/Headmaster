/**
 * Le banc de L'ARC — le selecteur d'univers au pouce, joue pour de vrai.
 *
 * Il n'y avait pas moyen de le verifier ailleurs. `test/ui.js` ne voit aucune
 * geometrie (son faux DOM n'a ni largeur ni hauteur) et, surtout, l'arc n'est RIEN
 * d'autre qu'un geste : un appui tenu, un glissement, un relachement. On ne prouve pas
 * un geste en lisant du code — c'est la lecon deja payee ici (« aucun banc ne
 * cliquait », trois boutons invisibles passes). Ce banc fabrique donc de vrais
 * `PointerEvent` dans la vraie page et regarde ce que la page devient : la couche de
 * l'atelier est-elle posee, oui ou non.
 *
 * Meme montage que `test/layout.js` : la page telle quelle, un bouchon a la place du
 * serveur, les controles a la fin, le tout servi sur un port libre ; la page renvoie
 * ses resultats par `POST /resultats`. `/apps.js` vient du vrai disque — c'est le
 * fichier qu'on verifie.
 *
 * PAS de `--virtual-time-budget` ici : l'arc attend une VRAIE seconde, et le temps
 * virtuel n'avance pas les transitions CSS (voir `docs/bancs.md`). On paye donc
 * quelques secondes d'horloge, et c'est le prix d'un geste mesure.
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

function harnais() {
  const src = fs.readFileSync(path.join(RACINE, 'public', 'index.html'), 'utf8');
  const i = src.indexOf('<script>');
  return src.slice(0, i) + lire('layout-stub.html') + src.slice(i) + lire('arc-checks.html');
}

/** Une virgule de travers dans les controles et la page ne joue RIEN, en silence. */
function verifieControles() {
  const m = /<script>([\s\S]*)<\/script>/.exec(lire('arc-checks.html'));
  if (!m) return 'aucun script dans arc-checks.html';
  try { new Function(m[1]); } catch (e) { return String(e.message); }
  return null;
}

/**
 * LA BALISE DOIT ETRE VIVANTE DANS LES TROIS PAGES.
 *
 * Vecu le 16 octobre 2026 : posee automatiquement « avant le premier `<script>` », elle
 * a atterri dans `notes.html` AU MILIEU D'UN COMMENTAIRE — la premiere occurrence du
 * mot y etait du texte explicatif. La page se chargeait sans rien dire, l'arc ne
 * marchait simplement pas dans le carnet, et aucun controle ne pouvait le voir : le
 * banc ne charge que la page mere. Un `grep` ne suffit donc pas, il faut verifier que
 * l'occurrence n'est pas commentee.
 */
function verifiePages() {
  const manque = [];
  for (const nom of ['index.html', 'code.html', 'notes.html', 'home.html', 'agenda.html',
    'jeux.html']) {
    const src = fs.readFileSync(path.join(RACINE, 'public', nom), 'utf8');
    // LA BALISE PORTE UN CACHE-BUSTER (`?v=...`) depuis le 18 octobre 2026 : chercher
    // le guillemet fermant juste apres `/apps.js` ne trouvait plus rien, et ce banc
    // echouait sur les CINQ pages a la fois en annoncant « aucune balise » — alors que
    // l'arc marchait. Un controle qui ne survit pas a un numero de version n'en est pas
    // un : on s'arrete au nom du fichier.
    const i = src.indexOf('<script src="/apps.js');
    if (i < 0) { manque.push(nom + ' : aucune balise'); continue; }
    const avant = src.slice(0, i);
    if (avant.lastIndexOf('<!--') > avant.lastIndexOf('-->')) {
      manque.push(nom + ' : la balise est DANS UN COMMENTAIRE, donc inerte');
    }
  }
  return manque.length ? manque.join(' ; ') : null;
}

const faute = verifieControles() || verifiePages();
if (faute) {
  console.log('  ECHEC  ' + faute);
  process.exit(1);
}

const nav = trouveNavigateur();
if (!nav) {
  console.log('  (navigateur absent : controles de l arc ignores — voir test/arc.js)');
  process.exit(0);
}

const page = harnais();
let fini = () => {};

const srv = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/resultats') {
    let corps = '';
    req.on('data', (d) => { corps += d; });
    req.on('end', () => { res.writeHead(200); res.end('ok'); fini(corps); });
    return;
  }
  // LE FICHIER QU'ON VERIFIE, pris sur le vrai disque : un bouchon ne prouverait rien.
  if (req.url.startsWith('/apps.js')) {
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(RACINE, 'public', 'apps.js')));
  }
  // Les univers, servis pour de vrai : relacher sur l'atelier CHARGE son cadre. Sans
  // ces routes, l'iframe retombe sur le repli du bas — qui rend l'app entiere, controles
  // compris — et le banc se repond a lui-meme depuis son propre cadre (piege deja paye
  // dans `test/layout.js`).
  // `mistral.html` est le piege : son `src` est ECRIT DANS LA PAGE, donc il charge
  // tout seul, avant tout le reste. Absent de cette liste, il retombait sur le repli
  // du bas — qui rend l'app ENTIERE, controles compris : le banc se repondait a
  // lui-meme depuis un cadre de 0 px, et toute la geometrie echouait sur `innerWidth`
  // a zero. Une page ajoutee a l'app doit etre ajoutee ici.
  for (const u of ['/code.html', '/notes.html', '/arcade.html', '/home.html',
    '/agenda.html', '/mistral.html', '/jeux.html']) {
    if (req.url.startsWith(u)) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(RACINE, 'public', u.slice(1))));
    }
  }
  if (req.url.startsWith('/wallpaper.jpg')) {
    res.writeHead(200, { 'content-type': 'image/jpeg' });
    return res.end(fs.readFileSync(path.join(RACINE, 'public', 'wallpaper.jpg')));
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(page);
});

srv.listen(0, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const p = spawn(nav, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--force-prefers-reduced-motion',
    '--window-size=' + (process.env.PD_WIN || '420,900'), url], { stdio: 'ignore' });
  const minuteur = setTimeout(() => {
    console.log('  ECHEC  aucun resultat en 90 s : la page n a pas fini ses controles');
    p.kill('SIGKILL'); srv.close(); process.exit(1);
  }, 90000);
  fini = (texte) => {
    clearTimeout(minuteur);
    p.kill('SIGKILL');
    srv.close();
    let ko = 0;
    texte.split(' @@ ').forEach((l, i) => {
      const b = l.split(' ~ ');
      if (b[0] !== 'OK') ko += 1;
      console.log(String(i + 1).padStart(2, '0') + '. ' + b[1] + ' : ' + b[2] + ' ' + b[0]);
    });
    process.exit(ko ? 1 : 0);
  };
});
