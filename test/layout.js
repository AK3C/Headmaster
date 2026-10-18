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
 * controles, et on sert le tout sur un port libre. La page joue ses controles puis les
 * **renvoie au serveur** (`POST /resultats`) : pas de protocole a parler, pas de
 * dependance npm. Le premier essai passait par `--dump-dom` et un budget de temps
 * virtuel — le navigateur crachait le DOM avant que pdf.js ait fini de lire un vrai
 * document, et la visionneuse n'etait jamais verifiee.
 *
 * Deux choses viennent du VRAI disque, servies par le banc : pdf.js et le polycopie de
 * `test/fixtures/`. Une visionneuse ne se verifie qu'avec un vrai PDF.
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

/**
 * Les controles sont du JavaScript pose dans une page : une virgule de travers et le
 * navigateur ne joue RIEN — pas de resultat, pas d'erreur visible, et le banc meurt
 * quatre-vingt-dix secondes plus tard sans dire pourquoi. On les parse donc ici, avant
 * de lancer quoi que ce soit. (Vecu : une variable redeclaree dans le meme bloc.)
 */
function verifieControles() {
  const html = lire('layout-checks.html');
  const m = /<script>([\s\S]*)<\/script>/.exec(html);
  if (!m) return 'aucun script dans layout-checks.html';
  try { new Function(m[1]); } catch (e) { return String(e.message); }
  return null;
}

const faute = verifieControles();
if (faute) {
  console.log('  ECHEC  les controles ne se parsent pas : ' + faute);
  process.exit(1);
}

const nav = trouveNavigateur();
if (!nav) {
  console.log('  (navigateur absent : controles de mise en page ignores — voir test/layout.js)');
  process.exit(0);
}

const page = harnais();
const PDF = path.join(RACINE, 'test', 'fixtures', 'theorie-des-langages-rationnels.pdf');

let fini = () => {};

const srv = http.createServer((req, res) => {
  // Les resultats reviennent par le RESEAU, pas par `--dump-dom` : sous temps virtuel,
  // le navigateur crache le DOM avant que pdf.js ait fini de lire un vrai document, et
  // le banc ne voyait jamais la visionneuse. Ici c'est la page qui dit « j'ai fini ».
  if (req.method === 'POST' && req.url === '/resultats') {
    let corps = '';
    req.on('data', (d) => { corps += d; });
    req.on('end', () => { res.writeHead(200); res.end('ok'); fini(corps); });
    return;
  }
  // pdf.js et le PDF d'essai passent par le vrai disque : la visionneuse ne se verifie
  // qu'avec un vrai document — un bouchon rendrait un banc qui ne prouve rien.
  if (req.url.startsWith('/vendor/')) {
    const lib = path.join(RACINE, 'public', 'vendor', path.basename(req.url));
    if (fs.existsSync(lib)) {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      return res.end(fs.readFileSync(lib));
    }
  }
  // la page du carnet, vraie elle aussi : c'est le seul moyen de verifier ce qui se
  // passe DE PART ET D'AUTRE d'un iframe — a qui appartient le clavier, par exemple
  if (req.url.startsWith('/notes.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(RACINE, 'public', 'notes.html')));
  }
  // L'ATELIER, pour la meme raison — et il lui manquait cette route.
  //
  // Sans elle, l'iframe de l'atelier tombait sur le repli du bas, qui rend l'APP
  // ENTIERE : le banc chargeait donc une seconde copie de lui-meme dans le cadre,
  // contoles compris. Cette copie prenait le curseur, et les deux derniers controles —
  // ceux du clavier virtuel — echouaient parce que la barre de saisie de la vraie page
  // n'avait plus le focus. Le defaut etait ici, pas dans l'app.
  if (req.url.startsWith('/code.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(RACINE, 'public', 'code.html')));
  }
  // MISTRAL, et c'est le meme piege une troisieme fois — celui-la est reste en place.
  // `#mistral` porte son `src` DANS LE MARKUP : son cadre se charge au demarrage de
  // chaque banc, sans qu'on ait rien demande. Faute de cette route il tombait sur le
  // repli du bas, qui rend l'APP ENTIERE : une seconde copie du banc tournait dans le
  // cadre a chaque execution, et elle prenait le curseur (mesure du 18 octobre 2026 :
  // `document.activeElement` valait `mistralFrame` des le chargement, et le clavier
  // n'arrivait plus nulle part).
  if (req.url.startsWith('/mistral.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(RACINE, 'public', 'mistral.html')));
  }
  // L'ARCADE, et exactement le meme piege que ci-dessus — il s'est repose tel quel le
  // jour ou elle est devenue le troisieme univers. Sans cette route, la fleche qui
  // atteint sa vignette chargeait dans le cadre une SECONDE COPIE du banc, controles
  // compris : elle prenait le curseur, renvoyait ses propres resultats, et les deux
  // controles du clavier virtuel echouaient sans rapport avec ce qu'ils mesurent.
  if (req.url.startsWith('/arcade.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(RACINE, 'public', 'arcade.html')));
  }
  // L'AGENDA, quatrieme fois le meme piege — il devient une fenetre le 18 octobre 2026
  // et porte donc un cadre comme les autres. Sa `src` n'est posee qu'a l'ouverture,
  // mais la roulette et le bandeau savent l'ouvrir : sans cette route, le cadre
  // tomberait sur le repli du bas, qui rend l'APP ENTIERE.
  if (req.url.startsWith('/agenda.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(RACINE, 'public', 'agenda.html')));
  }
  if (req.url.startsWith('/api/raw') && fs.existsSync(PDF)) {
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': fs.statSync(PDF).size });
    return res.end(fs.readFileSync(PDF));
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(page);
});
srv.listen(0, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  // `spawn` et non `execFileSync` : le serveur qui sert la page vit dans CE processus.
  // Un appel bloquant tiendrait la boucle d'evenements, la requete du navigateur ne
  // serait jamais servie, et le banc mourrait sur un delai d'attente.
  const p = spawn(nav, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--window-size=' + (process.env.PD_WIN || '1280,900'), url], { stdio: 'ignore' });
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
