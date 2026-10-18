/**
 * Le banc de l'ATELIER : la vraie page, un vrai navigateur, un vrai serveur.
 *
 * Deux familles de controles, et la premiere ne demande rien :
 *
 *  1. L'ARBRE EST UNE COPIE. `public/code.html` reprend le bloc d'icones et la feuille
 *     de style de l'arbre d'`index.html`, parce qu'il doit s'y ressembler au pixel. Une
 *     copie diverge toujours ; celle-ci est donc comparee caractere pour caractere a sa
 *     source, et le banc echoue des que l'une des deux bouge sans l'autre. Sans ce
 *     controle, une teinte corrigee d'un cote resterait fausse de l'autre pendant des
 *     mois, sans que rien ne le signale.
 *
 *  2. LA PAGE VIVANTE. Le faux DOM de `test/ui.js` n'a ni largeur ni hauteur : la
 *     fleche qui replie l'IA, la hauteur d'une ligne d'arbre et le clic dans l'editeur
 *     ne s'y verifient pas. Comme pour le carnet, on monte un serveur jetable (HOME
 *     dans un dossier temporaire : rien ne touche aux vraies donnees), on sert la page,
 *     on relaie `/api`, et la page renvoie ses resultats.
 *
 * Le navigateur est optionnel : absent, la seconde famille est ignoree et le banc sort
 * en 0 — les controles de copie, eux, tournent toujours.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const RACINE = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(RACINE, 'public', 'index.html'), 'utf8');
const page = fs.readFileSync(path.join(RACINE, 'public', 'code.html'), 'utf8');

let n = 0;
let ko = 0;
function dis(nom, detail, ok) {
  n += 1;
  if (!ok) ko += 1;
  console.log(String(n).padStart(2, '0') + '. ' + nom + ' : ' + detail + (ok ? ' OK' : '  ECHEC'));
}

/* ---------------------------------------------------------------- la copie ---*/

/** Le bloc entre deux marqueurs, espaces de bout normalises. */
function entre(src, debut, fin) {
  const i = src.indexOf(debut);
  const j = src.indexOf(fin, i + 1);
  if (i < 0 || j < 0) return null;
  return src.slice(i + debut.length, j).replace(/^\s+|\s+$/g, '');
}

// 1. le bloc d'icones : EXT_COLOR, FILE_ICONS, EXT_FAMILY, docIcon, foldIcon, chevIcon
const iconesSource = entre(index, 'const EXT_COLOR = {', '/** dossier -> [{name, dir}] deja lus');
const iconesCopie = entre(page, 'const EXT_COLOR = {', '/* ===================== ARBRE-COPIE fin');
dis('le bloc d icones est present des deux cotes',
  (iconesSource ? iconesSource.length : 0) + ' vs ' + (iconesCopie ? iconesCopie.length : 0) + ' octets',
  !!iconesSource && !!iconesCopie);
dis('... et il est identique au caractere pres',
  iconesSource === iconesCopie ? 'identique'
    : 'ils ont diverge — recopie le bloc d index.html dans code.html',
  iconesSource === iconesCopie);

// 2. la feuille de style de l'arbre : chaque regle d'index.html doit se retrouver telle
//    quelle dans la copie. On compare regle a regle et non le bloc entier : `index.html`
//    intercale les siennes au fil de sa feuille, l'ordre n'a pas a etre le meme.
const REGLES = [
  '#tree{', '#treeHead{', '#treeHead b{', '#treeHead s{', '#treeBody{',
  '.tn{', '.tn.d{', '.tn.d .nm{', '.tn:hover{', '.tn.on{', '.tn.on .nm{',
  '.tn .ic{', '.tn .ic svg,.tn .chev{', '.tn .chev{', '.tn.f .chev{', '.tn .tag{',
  '.tsep{', '#treeMenu{', '#treeMenu .mi{', '#treeMenu .mi:hover{',
  '.tn.more{', '.tn.more:hover{', '.tn.skill .nm{', '.tn.skill .tag{',
  '#tree .tn .dl{', '#tree .tn .dl svg{', '#tree .tn .dl:hover{', '#tree .tn .dl:active{',
  '#tree .tn.on .dl{',
];
const corpsDe = (src, sel) => {
  const i = src.indexOf('\n  ' + sel);
  if (i < 0) return null;
  const j = src.indexOf('}', i);
  return src.slice(i + 3 + sel.length, j).replace(/\s+/g, ' ').trim();
};
const divergentes = REGLES.filter((sel) => {
  const a = corpsDe(index, sel);
  const b = corpsDe(page, sel);
  return a === null || b === null || a !== b;
});
dis('les ' + REGLES.length + ' regles de style de l arbre sont identiques',
  divergentes.length ? 'divergent : ' + divergentes.join(' ') : 'toutes identiques',
  divergentes.length === 0);

// 3. la page doit se parser — une erreur de syntaxe donne un ecran noir muet
let parse = 'ok';
try { new Function(/<script>([\s\S]*)<\/script>/.exec(page)[1]); }
catch (e) { parse = e.message; }
dis('le script de l atelier se parse', parse, parse === 'ok');

// 4. et la page doit etre SERVIE : une route oubliee, et l'iframe affiche un 404
const srv = fs.readFileSync(path.join(RACINE, 'server.js'), 'utf8');
dis('le serveur sert /code.html', srv.includes("p === '/code.html'") ? 'route presente' : 'route absente',
  srv.includes("p === '/code.html'"));
dis('... et la signature de version la couvre',
  /\['index\.html', 'notes\.html', 'code\.html'\]/.test(srv) ? 'les trois pages' : 'l atelier manque',
  /\['index\.html', 'notes\.html', 'code\.html'\]/.test(srv));

// 5. LA COUCHE EST UNE FENETRE 95% x 95% CENTREE (18 oct 2026). Le fond d'ecran
// reste visible sur les bords, l'app flotte au-dessus comme une fenetre macOS.
// Coins arrondis + ombre portee, SANS barre de titre ni padding pour l'encoche :
// la fenetre est centree, la marge de 2.5% suffit.
for (const quoi of ['#notes', '#code', '#mistral']) {
  const r = new RegExp('\\' + quoi + '\\{([^}]*)\\}').exec(index);
  const regle = r ? r[1] : '';
  dis('la couche ' + quoi + ' est une fenetre 95% centree',
    /top:2\.5%/.test(regle) && /width:95%/.test(regle) ? 'fenetre 95% centree' : 'pas une fenetre 95%',
    /top:2\.5%/.test(regle) && /left:2\.5%/.test(regle)
      && /width:95%/.test(regle) && /height:95%/.test(regle)
      && /border-radius:12px/.test(regle)
      && /box-shadow/.test(regle)
      && !/padding-top:env\(safe-area-inset-top\)/.test(regle));
}

/* ------------------------------------------------------------ la page vivante ---*/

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
  console.log('  (navigateur absent : controles de la page ignores — voir test/code.js)');
  process.exit(ko ? 1 : 0);
}

const checks = fs.readFileSync(path.join(__dirname, 'code-checks.html'), 'utf8');
const appPage = fs.readFileSync(path.join(RACINE, 'public', 'index.html'), 'utf8');
const appChecks = fs.readFileSync(path.join(__dirname, 'app-checks.html'), 'utf8');
for (const [nom, src] of [['code-checks.html', checks], ['app-checks.html', appChecks]]) {
  try { new Function(/<script>([\s\S]*)<\/script>/.exec(src)[1]); }
  catch (e) { console.log('  ECHEC  ' + nom + ' ne se parse pas : ' + e.message); process.exit(1); }
}

// un projet jetable, avec de quoi remplir un arbre et trois langages a lancer
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-code-'));
const projet = path.join(tmp, 'projet');
fs.mkdirSync(path.join(projet, 'src'), { recursive: true });
fs.mkdirSync(path.join(projet, 'tools'), { recursive: true });
fs.mkdirSync(path.join(tmp, '.claude', 'skills', 'tuteur'), { recursive: true });
fs.writeFileSync(path.join(tmp, '.claude', 'skills', 'tuteur', 'SKILL.md'), '# tuteur\n');
fs.writeFileSync(path.join(projet, 'src', 'fft.c'),
  '#include <math.h>\nvoid fft_radix2(cplx *v, size_t n) {\n  if (n < 2) return;\n}\n');
// UN FICHIER PLUS HAUT QUE L ECRAN. Il ne sert qu'a une chose, mais elle ne se verifie
// pas autrement : changer d'onglet et revenir doit reposer la lecture LA OU ON L AVAIT
// LAISSEE. Sur un fichier de cinq lignes, tout scroll vaut zero et le controle ne dit
// rien.
fs.writeFileSync(path.join(projet, 'src', 'long.c'),
  '#include <stdio.h>\n'
  + Array.from({ length: 400 }, (_, i) => 'int ligne_' + i + '(void) { return ' + i + '; }').join('\n')
  + '\n');
fs.writeFileSync(path.join(projet, 'src', 'boot.asm'), 'section .text\nglobal _start\n_start:\n');
fs.writeFileSync(path.join(projet, 'src', 'gen.s'), '  .text\n  .globl main\n');
// LE PROGRAMME 68000 DU BANC. Syntaxe Motorola — celle qu'on apprend, celle que vasm
// lit et que `m68k-linux-gnu-as` refuse. Il fait une somme (392), affiche une chaine par
// TRAP #15 et s'arrete : de quoi verifier la carte des lignes, le pas-a-pas, un point
// d'arret, la sortie et l'arret propre.
fs.writeFileSync(path.join(projet, 'src', 'somme.s'), [
  '        ORG     $1000',
  'START:  MOVE.W  #7,D0',
  '        LEA     TABLE,A0',
  '        CLR.L   D1',
  'LOOP:   ADD.W   (A0)+,D1',
  '        DBRA    D0,LOOP',
  '        MOVE.L  D1,TOTAL',
  '        LEA     FINI,A1',
  '        MOVE.B  #14,D0',
  '        TRAP    #15',
  '        SIMHALT',
  'TABLE:  DC.W    3,14,15,92,65,35,89,79',
  'TOTAL:  DS.L    1',
  "FINI:   DC.B    'somme faite',0",
  '        END     START',
  '',
].join('\n'));
fs.writeFileSync(path.join(projet, 'tools', 'plot.py'), 'print("bonjour")\n');
fs.writeFileSync(path.join(projet, 'README.md'), '# projet du banc\n');
/* DES FICHIERS CACHES. Ils sont du TRAVAIL — on les ouvre, on les corrige — et l'arbre
 * les passait sous silence. `.git`, lui, reste ecarte : c'est une machine qui le
 * remplit, et le deplier coute des milliers d'entrees qu'on ne lit jamais. */
fs.writeFileSync(path.join(projet, '.env'), 'CLE=1\n');
fs.writeFileSync(path.join(projet, '.gitignore'), 'node_modules\n');
fs.mkdirSync(path.join(projet, '.git'), { recursive: true });
fs.writeFileSync(path.join(projet, '.git', 'HEAD'), 'ref: refs/heads/main\n');
fs.mkdirSync(path.join(projet, '.github'), { recursive: true });
fs.writeFileSync(path.join(projet, '.github', 'ci.yml'), 'on: push\n');
// LE FICHIER OU LE CURSEUR DERIVE. Trois pieges, tous rencontres dans un vrai depot :
// une indentation a la TABULATION (le code colore et le champ ne comptaient pas la
// tabulation pareil), une ligne PLUS LARGE que la colonne (le champ defilait sous le
// code au lieu de defiler avec lui), et un commentaire accentue avec une fleche (une
// ligne plus haute d'un cheveu decale tout ce qui suit).
fs.writeFileSync(path.join(projet, 'src', 'derive.c'), [
  '#include <stdio.h>',
  '/* une ligne accentuee : entree → sortie, etape n°3 */',
  'int main(void) {',
  '\tint compte = 0;',
  '\t\tcompte += 1;',
  '  const char *longue = "' + 'x'.repeat(240) + '";',
].concat(Array.from({ length: 50 }, (_, i) => '  compte += ' + i + ';'))
  .concat(['  return compte;', '}', '']).join('\n'));
// Une VRAIE image : l'editeur ne savait ouvrir que du texte, et l'on ne verifie pas une
// visionneuse avec un fichier qui n'en est pas une. 8x8 rouge, 74 octets.
fs.writeFileSync(path.join(projet, 'logo.png'), Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4YWODFTEMLQkAZZlQAVIPr1MAAAAASUVORK5CYII=',
  'base64'));

// UN VRAI PDF, de deux pages. Un polycopie est la moitie de ce qu'on ouvre dans un
// depot d'ecole, et l'editeur repondait « fichier binaire ». On l'ecrit a la main —
// objets, flux de dessin, table de renvois — plutot que d'ajouter une dependance : un
// grand rectangle noir sur la premiere page, un petit sur la seconde, de quoi verifier
// que le canvas a VRAIMENT ete peint et pas seulement dimensionne.
fs.writeFileSync(path.join(projet, 'poly.pdf'), pdfDeuxPages());
function pdfDeuxPages() {
  const dessin = (r) => '0 0 0 rg\n' + r + ' re\nf\n';
  const a = dessin('20 20 160 260');
  const b = dessin('50 50 100 100');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Contents 4 0 R >>',
    '<< /Length ' + a.length + ' >>\nstream\n' + a + 'endstream',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Contents 6 0 R >>',
    '<< /Length ' + b.length + ' >>\nstream\n' + b + 'endstream',
  ];
  let out = '%PDF-1.4\n';
  const pos = [];
  objs.forEach((o, i) => {
    pos.push(out.length);
    out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n';
  });
  const xref = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n'
    + pos.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')
    + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(out, 'latin1');
}

// Un vrai depot, avec un commit et un fichier modifie par-dessus : le panneau git n'a
// rien a dire d'un dossier nu. L'identite est posee LOCALEMENT — le banc ne doit pas
// dependre de la configuration git de la machine, ni la modifier.
const g = (...a) => spawnSync('git', a, { cwd: projet, stdio: 'ignore' });
g('init', '-b', 'main');
g('config', 'user.email', 'banc@exemple.test');
g('config', 'user.name', 'Banc');
g('add', '-A');
g('commit', '-m', 'premier jet');
// Un distant qui ne s'appelle PAS `origin` : c'est le cas de `~/pd-cloud` lui-meme
// (`headmaster`), et l'atelier annoncait « aucun depot distant » en proposant d'en
// creer un second. Le distant pointe un dossier local : rien ne sort de la machine.
g('remote', 'add', 'headmaster', path.join(tmp, 'ailleurs.git'));
// ... et ce distant EXISTE : sans depot au bout, « RECUPERER » n'aurait rien a
// recuperer et le fetch ne se verifierait pas. Une avance est faite AILLEURS, dans un
// second clone, exactement comme quand quelqu'un pousse pendant qu'on travaille.
spawnSync('git', ['init', '--bare', '-b', 'main', path.join(tmp, 'ailleurs.git')], { stdio: 'ignore' });
g('push', 'headmaster', 'main');
const autre = path.join(tmp, 'autre');
spawnSync('git', ['clone', '-b', 'main', path.join(tmp, 'ailleurs.git'), autre], { stdio: 'ignore' });
const ga = (...a) => spawnSync('git', a, { cwd: autre, stdio: 'ignore' });
ga('config', 'user.email', 'banc@exemple.test');
ga('config', 'user.name', 'Banc');
// elle touche README.md — LE fichier que l'on modifie ici sans l'enregistrer : c'est le
// refus qu'Antoine a rencontre, et il doit se lire comme une marche a suivre
fs.appendFileSync(path.join(autre, 'README.md'), '\nvenu d ailleurs\n');
ga('add', '-A');
ga('commit', '-m', 'une avance faite ailleurs');
ga('push', 'origin', 'main');
// ... et une branche qui n'existe QUE sur le distant : c'est le cas de tout depot qu'on
// vient de cloner, et le choix de branche n'en proposait jamais rien.
ga('checkout', '-b', 'venue-d-ailleurs');
fs.appendFileSync(path.join(autre, 'README.md'), '\nsur une branche\n');
fs.writeFileSync(path.join(autre, 'sur-la-branche.txt'), 'ce fichier n existe que la\n');
ga('add', '-A');
ga('commit', '-m', 'un travail sur une branche');
ga('push', 'origin', 'venue-d-ailleurs');

// LE REFSPEC RESTREINT, celui que pose `git clone --depth` (qui implique
// `--single-branch`) : le depot n'apprend jamais l'existence des autres branches. C'est
// ce qui rendait le depot OCR d'Antoine muet sur ses 4 autres branches.
g('remote', 'set-branches', 'headmaster', 'main');

fs.appendFileSync(path.join(projet, 'README.md'), '\nune ligne de plus\n');
fs.writeFileSync(path.join(projet, 'tools', 'neuf.py'), 'print(1)\n');

const vasmDuBanc = [process.env.PD_VASM,
  path.join(os.homedir(), '.local', 'bin', 'vasmm68k_mot'),
  '/usr/local/bin/vasmm68k_mot', '/opt/homebrew/bin/vasmm68k_mot',
].find((c) => c && fs.existsSync(c)) || '';

const PORT_API = 8960 + Math.floor(Math.random() * 30);
const PORT_PAGE = PORT_API + 1;
const srvApi = spawn(process.execPath, [path.join(RACINE, 'server.js'),
  '--port', String(PORT_API), '--http', '--cwd', projet, '--no-watch'],
{ env: { ...process.env, HOME: tmp, PD_NOTES_DIR: path.join(tmp, 'notes'),
  // vasm vit dans le VRAI home ; le serveur du banc, lui, tourne avec un HOME jetable et
  // ne l'y trouverait jamais. Sans ce relais, la colonne machine se verifierait toujours
  // dans sa branche « assembleur absent » — c'est-a-dire nulle part.
  ...(vasmDuBanc ? { PD_VASM: vasmDuBanc } : {}) }, stdio: 'ignore' });

let fini = false;
const bilan = (code) => {
  if (fini) return;
  fini = true;
  try { srvApi.kill('SIGKILL'); } catch {}
  try { srvPage.close(); } catch {}
  try { if (chrome) chrome.kill('SIGKILL'); } catch {}
  process.exit(code);
};

let passage = 0;

/**
 * TOUTES LES INJECTIONS PASSENT PAR UNE FONCTION DE REMPLACEMENT, et ce n'est pas une
 * coquetterie : dans `a.replace(x, b)`, la chaine `b` est un MOTIF. Un `$'` qui s'y
 * trouve — et il s'en trouve des qu'un controle affiche une adresse 68000 en hexa
 * (`'... $' + adresse`) — est remplace par tout ce qui SUIT la correspondance, ici la
 * fin du document. Le fichier injecte devient alors du charabia, le navigateur repond
 * « Uncaught SyntaxError » a une ligne parfaitement valide sur le disque, et rien ne
 * remonte : le banc attend 180 s puis declare « aucun resultat ». Une fonction de
 * remplacement n'interprete rien.
 */
const srvPage = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/resultats') {
    let corps = '';
    req.on('data', (d) => { corps += d; });
    req.on('end', () => {
      res.writeHead(200); res.end('ok');
      corps.split(' @@ ').forEach((l) => {
        const b = l.split(' ~ ');
        dis(b[1], b[2], b[0] === 'OK');
      });
      passage += 1;
      // Second passage, en fenetre de telephone. La mise en page etroite n'est pas une
      // variante cosmetique : l'arbre y sort du flux de la grille, et tout ce qui suit
      // se decale d'une colonne. Ca ne se voit sur aucun ecran d'ordinateur.
      if (passage === 1) return void relance('430,860', '/?etroit=1');
      // Troisieme passage : l'APP, avec l'atelier dans son cadre. Les deux moities sont
      // verifiees separement plus haut ; ici on verifie ce qui les relie.
      if (passage === 2) return void relance('1400,900', '/?app=1');
      bilan(ko ? 1 : 0);
    });
    return;
  }
  // pdf.js est vendorise et servi par le VRAI serveur : le banc le relaie, sinon la
  // visionneuse de PDF ne se verifie pas (elle dirait « pdf.js injoignable »).
  if (req.url.startsWith('/api/') || req.url.startsWith('/vendor/')) {
    const r = http.request({ host: '127.0.0.1', port: PORT_API, path: req.url,
      method: req.method, headers: req.headers },
    (x) => { res.writeHead(x.statusCode, x.headers); x.pipe(res); });
    req.pipe(r);
    r.on('error', () => { res.writeHead(500); res.end('{}'); });
    return;
  }
  // L'ATELIER NU, celui que l'app charge dans son cadre. Sans controles injectes : ils
  // renverraient leurs resultats une seconde fois et fausseraient le compte.
  if (req.url.startsWith('/code.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(page.replace('<body class="sansterm">',
      () => '<body class="sansterm" data-projet="' + projet + '">'));
  }

  // LA CONSOLE, que l'app charge au demarrage dans sa fenetre. Meme raison que
  // l'atelier ci-dessus, et le meme piege deja paye deux fois : sans cette route, son
  // cadre tombe sur le repli du bas qui rend l'APP ENTIERE, controles compris. Cette
  // copie renvoyait ses propres resultats et prenait le curseur — deux controles de la
  // bibliotheque de l'atelier echouaient alors sans aucun rapport avec ce qu'ils
  // mesurent. Le defaut etait ici, pas dans l'app.
  if (req.url.startsWith('/arcade.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(RACINE, 'public', 'arcade.html')));
  }

  // LA VRAIE APP, avec l'atelier dans son cadre : c'est le seul endroit ou le pont est
  // verifie de bout en bout.
  if (/app=1/.test(req.url)) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(appPage.replace('<body>', () => '<body data-projet="' + projet + '">')
      .replace('</body>', () => appChecks + '</body>'));
  }

  // le chemin du projet voyage par le corps : la page ne peut pas le deviner. `etroit`
  // dit quel jeu de controles jouer — la mise en page du telephone n'est pas celle de
  // l'ordinateur, et c'est justement la que les colonnes se decalaient.
  const etroit = /etroit=1/.test(req.url) ? '1' : '';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page.replace('<body class="sansterm">',
    () => '<body class="sansterm" data-projet="' + projet + '" data-etroit="' + etroit + '">')
    .replace('</body>', () => checks + '</body>'));
});

let chrome = null;
function relance(taille, chemin) {
  try { if (chrome) chrome.kill('SIGKILL'); } catch {}
  chrome = spawn(nav, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--window-size=' + taille, `http://127.0.0.1:${PORT_PAGE}${chemin}`], { stdio: 'ignore' });
}

srvPage.listen(PORT_PAGE, '127.0.0.1', () => {
  setTimeout(() => relance(process.env.PD_WIN || '1400,900', '/'), 2500);
  setTimeout(() => { console.log('  ECHEC  aucun resultat en 180 s'); bilan(1); }, 180000);
});
