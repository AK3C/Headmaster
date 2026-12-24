#!/usr/bin/env node
// phone_director — serveur local pilotant plusieurs agents Claude Code
// depuis une interface web accessible au telephone (Wi-Fi local, HTTPS auto-signe).
// Zero dependance npm : uniquement les modules natifs de Node.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const MOVESET = require('./lib/moveset');
/* LES REGLES DE LA SAUVEGARDE DU DONJON vivent avec l'arbitre du jeu a deux : c'est le
 * meme fichier sur le disque, donc la meme relecture mefiante. On ne prend QUE ses
 * fonctions de sauvegarde (aucun `vm`, aucun etage charge) — voir `/api/dj/sauve`. */
const DUOSAUVE = require('./lib/duo');
const https = require('https');
const http = require('http');
const crypto = require('crypto');
const { spawn, spawnSync, execFileSync } = require('child_process');

// Le serveur tourne sur le Mac d'Antoine ET sur le VPS. Tout ce qui n'existe que
// sur l'un des deux passe par ce drapeau plutot que par un fichier separe : deux
// copies du serveur divergeraient au premier correctif.
const MAC = process.platform === 'darwin';

// ---------------------------------------------------------------- config ----

const SKILL_DIR = __dirname;
const STATE_DIR = path.join(os.homedir(), '.claude', 'phone_director');
const RUNS_DIR = path.join(STATE_DIR, 'runs');
const UPLOADS_DIR = path.join(STATE_DIR, 'uploads');
const VOICE_DIR = path.join(STATE_DIR, 'voice');
const WHISPER_BIN = path.join(os.homedir(), '.local', 'bin', 'whisper');
const WHISPER_MODEL = path.join(os.homedir(), '.local', 'share', 'whisper', 'models', 'ggml-base.bin');
const VOICE_MAX = 25 * 1024 * 1024;   // 25 Mo par vocal
const CERTS_DIR = path.join(STATE_DIR, 'certs');
const CHARTS_DIR = path.join(STATE_DIR, 'charts');
const LIB_DIR = path.join(SKILL_DIR, 'lib');
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const SERVER_FILE = path.join(STATE_DIR, 'server.json');
const PROJECTS_FILE = path.join(STATE_DIR, 'projects.json');
const VOICE_PROPOSALS_FILE = path.join(STATE_DIR, 'voice-proposals.json');
/**
 * L'ATELIER A SES PROPRES CHANTIERS.
 *
 * Il ne suit plus le projet regarde dans l'app : c'est un univers a part, comme les
 * carnets. On y ouvre et on y ferme des depots sans toucher aux espaces de travail des
 * agents — et l'on peut y CLONER un depot qui n'est pas encore sur la machine.
 *
 * `chantiers.json` ne garde que des chemins : fermer un chantier le retire de la liste,
 * jamais du disque. Les clones, eux, atterrissent dans `~/code` (ou `PD_CODE_DIR`).
 */
const CHANTIERS_FILE = path.join(STATE_DIR, 'chantiers.json');
const CODE_DIR = process.env.PD_CODE_DIR || path.join(os.homedir(), 'code');

const argv = process.argv.slice(2);
function flag(name, fallback) {
  const i = argv.indexOf('--' + name);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}

const PORT = Number(flag('port', 8787));
const DEFAULT_CWD = String(flag('cwd', process.env.PHONE_DIRECTOR_CWD || process.cwd()));
const PLAIN_HTTP = argv.includes('--http');
const GROUP_SIZE = Number(flag('group', 4));         // agents regroupes par fenetre
const LOAD_SKILL = String(flag('skill', 'hugo-assistant')); // "none" pour desactiver
const MAX_BODY = 32 * 1024 * 1024; // 32 Mo : large de quoi passer des photos
// Une piece jointe LOURDE ne passe pas par `readBody` : elle arrive en flux et tombe
// directement sur le disque (`/api/upload`). Rien n'est garde en memoire, le plafond
// n'est donc plus celui de la RAM mais celui du disque qu'on accepte de remplir.
const UPLOAD_MAX = 1024 * 1024 * 1024; // 1 Go par piece jointe
const EVENT_RING = 1200;           // evenements gardes en RAM par agent
const HOSTNAME = os.hostname();

// Le serveur peut etre relance DEPUIS un agent (`pd restart` tape au telephone) : il
// heriterait alors de son `PHONE_DIRECTOR_AGENT_ID`, le passerait a tous les agents
// qu'il lance, et chaque graphe produit serait signe — donc affiche — au nom de
// l'agent qui a fait le redemarrage. On efface l'identite des le demarrage.
delete process.env.PHONE_DIRECTOR_AGENT_ID;
delete process.env.PHONE_DIRECTOR_AGENT;

for (const d of [STATE_DIR, RUNS_DIR, UPLOADS_DIR, CERTS_DIR, CHARTS_DIR]) fs.mkdirSync(d, { recursive: true });

// ------------------------------------------------------------- utilitaires --

function lanIp() {
  const ifaces = os.networkInterfaces();
  const order = ['en0', 'en1', 'en2'];
  const names = [...order.filter((n) => ifaces[n]), ...Object.keys(ifaces).filter((n) => !order.includes(n))];
  for (const name of names) {
    for (const a of ifaces[name] || []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return '127.0.0.1';
}

/**
 * L'identite Tailscale du Mac, quand le VPN est monte : un nom qui ne bouge
 * jamais et qui repond depuis n'importe ou (4G comprise), la ou `lanIp` change
 * de Wi-Fi en Wi-Fi. Rend `null` si Tailscale n'est pas la ou pas connecte.
 */
function tailscaleId() {
  const bins = ['/Applications/Tailscale.app/Contents/MacOS/Tailscale',
                '/opt/homebrew/bin/tailscale', '/usr/local/bin/tailscale',
                '/usr/bin/tailscale', '/usr/sbin/tailscale'];
  for (const bin of bins) {
    if (!fs.existsSync(bin)) continue;
    try {
      const st = JSON.parse(execFileSync(bin, ['status', '--json'], {
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000,
      }));
      if (st.BackendState !== 'Running') return null;
      const dns = String(st.Self?.DNSName || '').replace(/\.$/, '');
      const ips = (st.Self?.TailscaleIPs || []).filter((a) => a.includes('.'));
      if (dns) return { dns, ips, bin };
    } catch {}
  }
  return null;
}

function nowIso() { return new Date().toISOString(); }
function shortId() { return crypto.randomBytes(4).toString('hex'); }
/** `~/Desktop/x` saisi au telephone doit marcher comme dans un terminal. */
function expandHome(p) {
  const s = String(p || '').trim();
  return s.startsWith('~') ? path.join(os.homedir(), s.slice(1)) : s;
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

// -------------------------------------------------------------- certificat --

/**
 * Le vrai certificat, quand le tailnet a l'option « HTTPS Certificates » : un
 * Let's Encrypt valide pour le nom `.ts.net`, donc plus d'avertissement Safari —
 * et c'est cet avertissement qui empechait iOS de tirer l'icone de l'ecran
 * d'accueil et menacait le micro. `tailscale cert` est idempotent : il rend le
 * certificat en cours et ne le renouvelle qu'a l'approche de l'echeance.
 * Rend `null` des que quelque chose manque — on retombe alors sur l'auto-signe.
 */
function tailscaleCert(ts) {
  if (!ts || !ts.bin) return null;
  const cert = path.join(CERTS_DIR, 'ts-cert.pem');
  const key = path.join(CERTS_DIR, 'ts-key.pem');
  try {
    execFileSync(ts.bin, ['cert', '--cert-file', cert, '--key-file', key, ts.dns],
      { stdio: 'ignore', timeout: 60000 });
    return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  } catch { return null; }
}

/**
 * Le certificat couvre TOUTES les facons d'atteindre le serveur — IP du Wi-Fi,
 * nom et IP Tailscale — sinon Safari alerte a nouveau des qu'on change de porte
 * d'entree, et une alerte de certificat coupe le micro.
 */
function ensureCert(ip, ts) {
  const key = path.join(CERTS_DIR, 'key.pem');
  const cert = path.join(CERTS_DIR, 'cert.pem');
  const meta = path.join(CERTS_DIR, 'meta.json');
  const san = [`IP:${ip}`, 'IP:127.0.0.1', 'DNS:localhost',
               ...(ts ? [`DNS:${ts.dns}`, ...ts.ips.map((a) => `IP:${a}`)] : [])].join(',');
  const prev = readJson(meta, {});
  if (fs.existsSync(key) && fs.existsSync(cert) && prev.san === san) {
    return { key: fs.readFileSync(key), cert: fs.readFileSync(cert), regenerated: false };
  }
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256',
    '-days', '825',
    '-keyout', key, '-out', cert,
    '-subj', '/CN=phone-director',
    '-addext', `subjectAltName=${san}`,
  ], { stdio: 'ignore' });
  fs.writeFileSync(meta, JSON.stringify({ ip, san, created: nowIso() }, null, 2));
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert), regenerated: true };
}

// ------------------------------------------------ demandes d'autorisation ---

const HOOK_TIMEOUT_S = 540;                  // le hook attend 9 min, puis on refuse
/** @type {Map<string, {id,agent,agentName,tool,command,label,cwd,createdAt,res,timer}>} */
const pending = new Map();

/** Reglages passes a chaque agent : hook d'autorisation + remontee des graphes. */
const HOOK_SETTINGS = (() => {
  const file = path.join(STATE_DIR, 'hook-settings.json');
  const node = JSON.stringify(process.execPath);
  const ask = JSON.stringify(path.join(SKILL_DIR, 'bin', 'hook-ask.js'));
  const charts = JSON.stringify(path.join(SKILL_DIR, 'bin', 'hook-charts.js'));
  const commit = JSON.stringify(path.join(SKILL_DIR, 'bin', 'hook-commit.js'));
  fs.writeFileSync(file, JSON.stringify({
    hooks: {
      PreToolUse: [{
        matcher: 'Bash',
        hooks: [{ type: 'command', command: `${node} ${ask}`, timeout: HOOK_TIMEOUT_S + 30 }],
      }],
      PostToolUse: [{
        matcher: 'Bash|Write',
        hooks: [{ type: 'command', command: `${node} ${charts}`, timeout: 15 }],
      }],
      // Fin de tour : si un fichier a change, il part en commit. Le hook ne fait rien
      // hors des depots marques `pd.autocommit=true` — voir bin/hook-commit.js.
      Stop: [{
        hooks: [{ type: 'command', command: `${node} ${commit}`, timeout: 60 }],
      }],
    },
  }, null, 2));
  return file;
})();

function pendingList() {
  return [...pending.values()].map((p) => ({
    id: p.id, agent: p.agent, agentName: p.agentName, tool: p.tool,
    command: p.command, label: p.label, cwd: p.cwd, createdAt: p.createdAt,
    fiche: p.fiche || null,
  }));
}

function decide(id, allow, reason) {
  const p = pending.get(id);
  if (!p) return false;
  clearTimeout(p.timer);
  pending.delete(id);
  // Deux sortes de demandeurs : le hook (une requete HTTP tenue ouverte) et le moteur
  // ollama, qui tourne dans ce process et attend une promesse. Meme file, meme
  // bandeau sur le telephone, deux facons de rendre la reponse.
  if (p.resolve) { try { p.resolve({ allow: !!allow, reason: reason || '' }); } catch {} }
  else { try { p.res.end(JSON.stringify({ allow: !!allow, reason: reason || '' })); } catch {} }
  const a = agents.get(p.agent);
  if (a) {
    // plus rien en attente pour cet agent ? il repasse "au travail"
    a.awaiting = [...pending.values()].some((q) => q.agent === a.id);
    a.emit('permission', { label: p.label, command: p.command, allowed: !!allow, answered: true });
    pushAgents();
  }
  broadcast('permissions', pendingList());
  return true;
}

/**
 * Les memes regles que `bin/hook-ask.js`, mais lues ici : un agent ollama tourne
 * dans ce process, il n'a pas de hook PreToolUse pour l'arreter. Le fichier
 * `ask-rules.json` reste la seule source si Antoine l'a ecrit a la main.
 */
const DEFAULT_ASK_RULES = [
  { re: '\\bgit\\s+push\\b', label: 'git push' },
  { re: '\\bgit\\s+reset\\s+--hard\\b', label: 'git reset --hard' },
  { re: '\\bgit\\s+clean\\s+-[a-z]*f', label: 'git clean -f' },
  { re: '\\bgh\\s+pr\\s+(merge|create)\\b', label: 'pull request' },
  { re: '\\bgh\\s+release\\b', label: 'release GitHub' },
  { re: '\\bnpm\\s+publish\\b', label: 'npm publish' },
  { re: '\\brm\\s+-[a-z]*r[a-z]*f|\\brm\\s+-[a-z]*f[a-z]*r', label: 'rm -rf' },
  { re: '\\brender\\b.*\\bdeploy\\b|\\btrigger_deploy\\b', label: 'deploiement' },
];

/** Le libelle de la regle declenchee par une commande, ou '' si elle est anodine. */
function askRuleFor(command) {
  let list;
  try { list = JSON.parse(fs.readFileSync(path.join(STATE_DIR, 'ask-rules.json'), 'utf8')).rules; }
  catch { list = DEFAULT_ASK_RULES; }
  const hit = (list || []).find((r) => {
    try { return new RegExp(r.re, 'i').test(command); } catch { return false; }
  });
  return hit ? hit.label : '';
}

/** Demande l'accord au telephone depuis le serveur lui-meme. Rend une promesse. */
function askPermission({ agent, tool, command, label, cwd }) {
  return new Promise((resolve) => {
    const id = shortId();
    const entry = {
      id,
      agent: agent ? agent.id : '',
      agentName: agent ? agent.name : 'agent inconnu',
      tool: tool || 'Bash',
      command: String(command || '').slice(0, 2000),
      label: label || 'commande sensible',
      cwd: cwd || '',
      createdAt: nowIso(),
      resolve,
    };
    entry.timer = setTimeout(() => decide(id, false, 'pas de reponse en 9 minutes'), HOOK_TIMEOUT_S * 1000);
    pending.set(id, entry);
    if (agent) {
      agent.awaiting = true;
      agent.awaitingSince = Date.now();
      agent.activity = `attend ton accord : ${entry.label}`;
      agent.emit('permission', { label: entry.label, command: entry.command, pendingId: id });
      pushAgents();
    }
    broadcast('permissions', pendingList());
    notify(`${entry.agentName} demande : ${entry.label}`, entry.command.slice(0, 120), 'ask');
  });
}

// -------------------------------------------------- consignes graphiques ----

/**
 * Les graphes sont regardes sur un telephone : ils doivent etre lisibles du
 * premier coup. On impose un helper plutot que d'esperer une bonne mise en page.
 */
/**
 * Le python qui sait dessiner. Le `python3` du systeme (3.9) a recu numpy 2 sans que
 * matplotlib suive : `import matplotlib` y meurt sur `numpy.core.multiarray failed to
 * import`. Un agent a qui l'on dit « n'importe quel Python 3 » tombe dessus, croit que
 * les graphes sont impossibles, et bricole autre chose (une page HTML, qui ne remonte
 * pas). On sonde donc les interpreteurs connus AU DEMARRAGE et on nomme le bon dans le
 * prompt. `PD_PYTHON` force le choix.
 */
function chartPython() {
  const cands = [process.env.PD_PYTHON,
    path.join(DEFAULT_CWD, '.venv/bin/python'),
    path.join(os.homedir(), '.venv/bin/python'),          // celui que pose install.sh
    path.join(os.homedir(), 'Desktop/Projects/ASSET_01/.venv/bin/python'),
    '/opt/homebrew/bin/python3', 'python3'].filter(Boolean);
  for (const py of cands) {
    try {
      const r = spawnSync(py, ['-c', 'import matplotlib'], { timeout: 15000, stdio: 'ignore' });
      if (r.status === 0) return py;
    } catch {}
  }
  return 'python3';
}
const CHART_PY = chartPython();

/* ================================================= LA VERSION DU FLUX D'UN GRAPHE ===
 * UN GRAPHE AFFICHE SUR 400 px NE DOIT PAS ARRIVER EN 2100x1280.
 *
 * Mesure du 20 octobre 2026 : les 53 images de l'historique courant pesent 311 Mo une
 * fois DECODEES (la plus grosse du dossier, une capture de donjon, 41 Mo a elle seule) —
 * et c'est de la memoire prise au meme process WebKit que le carnet. Quand le compte y
 * est, WebKit lache ses tuiles : grands carres noirs, et l'encre du carnet qui
 * disparait.
 *
 * `?flux=1` rend donc une version bornee en largeur ET EN AIRE : une capture tres haute
 * (1640x6540) ne gagne rien a n'etre bornee qu'en largeur. Le plein format reste servi
 * sans le parametre — c'est lui qu'ouvre le tap sur l'image.
 *
 * La vignette est gardee sur le disque, nommee avec le `mtime` de l'original : un graphe
 * reecrit sous le meme nom rend donc une nouvelle vignette, sans qu'on ait rien a purger.
 */
const VIGNETTES_DIR = path.join(STATE_DIR, 'vignettes');
const FLUX_LARGE = 1400;          // px de large, au plus
const FLUX_AIRE = 2.2e6;          // px en tout, au plus (soit ~9 Mo decodes)
const VIGNETTES = new Map();      // vignette -> le python en cours, s'il y en a un

function vignetteFlux(src) {
  let st;
  try { st = fs.statSync(src); } catch { return Promise.resolve(null); }
  const dst = path.join(VIGNETTES_DIR,
    path.basename(src).replace(/\.png$/i, '') + '-' + Math.round(st.mtimeMs).toString(36) + '.png');
  if (fs.existsSync(dst)) return Promise.resolve(dst);
  if (VIGNETTES.has(dst)) return VIGNETTES.get(dst);
  const py = [
    'from PIL import Image',
    'import sys',
    's, d, L, A = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])',
    'im = Image.open(s)',
    'w, h = im.size',
    'k = min(1.0, L / w, (A / (w * h)) ** 0.5)',
    'if k >= 0.999: sys.exit(3)',   // rien a gagner : on servira l'original
    "im = im.convert('RGBA') if im.mode in ('P', 'LA') else im",
    'im.resize((max(1, int(w * k)), max(1, int(h * k))), Image.LANCZOS).save(d, optimize=True)',
  ].join('\n');
  const promesse = new Promise((resolve) => {
    try { fs.mkdirSync(VIGNETTES_DIR, { recursive: true }); } catch {}
    const ps = spawn(CHART_PY, ['-c', py, src, dst, String(FLUX_LARGE), String(FLUX_AIRE)],
      { stdio: 'ignore' });
    const fini = () => { VIGNETTES.delete(dst); resolve(fs.existsSync(dst) ? dst : null); };
    const minuteur = setTimeout(() => { try { ps.kill(); } catch {} }, 20000);
    ps.on('error', () => { clearTimeout(minuteur); fini(); });
    ps.on('close', () => { clearTimeout(minuteur); fini(); });
  });
  VIGNETTES.set(dst, promesse);
  return promesse;
}

/** Le navigateur qui sait faire une capture, s'il y en a un. */
function chromeBin() {
  const cands = [process.env.PD_CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'];
  for (const c of cands) { if (c && fs.existsSync(c)) return c; }
  return MAC ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'chromium';
}
const CHROME_BIN = chromeBin();

const CHART_PROMPT = `# Graphiques — obligatoire

Tu es sur la machine **${HOSTNAME}**. Tes graphes s'affichent sur le telephone et sur l'ordi.
Un graphe mal cadre est un graphe rate. Quand on te demande un graphe, une courbe, un
diagramme :

1. Utilise **toujours** le helper \`pd_chart\` deja disponible via PYTHONPATH :

   ~~~python
   from pd_chart import figure, bars, label_bars, finish
   valeurs = [0, 3, 1, 0]
   fig, ax = figure(title="Commits par jour", subtitle="toutes branches",
                    hero=(sum(valeurs), "commits"), footer="derniers 4 jours")
   bars(ax, valeurs, labels=["Ven", "Sam", "Dim", "Lun"], ylabel="commits")
   label_bars(ax, valeurs)
   finish(fig, "commits-par-jour")   # enregistre + affiche
   ~~~

   **Ne cherche pas a installer pd_chart** : il est deja accessible. Lance ton script
   avec \`${CHART_PY}\` — c'est le seul interpreteur de cette machine dont matplotlib
   fonctionne. Le \`python3\` du systeme echoue sur \`numpy.core.multiarray failed to
   import\` : ce n'est pas ton script qui est faux, c'est l'interpreteur. N'essaie pas
   de le reparer, ne bascule pas sur autre chose, prends celui-la.
   \`figure()\` gere surface sombre, marges, grille, et \`bars()\` cadre les axes tout seul.
   **N'appelle jamais** \`tight_layout()\` ni \`set_ylim\` : c'est ce qui fait deborder les
   barres ou chevaucher pied de page et etiquettes. Pour une courbe :
   \`ax.plot(x, y, color=pd_chart.SERIES[0], lw=2)\` puis \`finish()\`.

2. \`finish()\` ecrit dans ~/.claude/phone_director/charts/ : c'est le **seul**
   endroit d'ou une image remonte automatiquement. Un PNG pose
   ailleurs (\`/Bureau\`, \`/tmp\`, ou dans le projet) **restera invisible**.

   **Seules les images PNG remontent.** Une page HTML, un SVG, un fichier interactif
   (carte folium, dashboard) posee dans \`charts/\` ne s'affiche PAS : Antoine ne verra
   rien. S'il te faut montrer une page, rends-la en PNG puis pose la marque :

   ~~~bash
   ${JSON.stringify(CHROME_BIN)} --headless \\
     --screenshot=~/.claude/phone_director/charts/ma-carte.png \\
     --window-size=900,1400 file:///tmp/ma-page.html
   python3 -c "import os;open(os.path.expanduser('~/.claude/phone_director/charts/ma-carte.png.by'),'w').write(os.environ['PHONE_DIRECTOR_AGENT_ID'])"
   ~~~

3. Regles que le helper ne peut pas deviner :
   - le texte reste en encre \`INK\` ou \`INK2\`, jamais dans la couleur d'une serie ;
   - une seule serie => pas de legende, on etiquette directement le point utile ;
   - jamais d'etiquette sur chaque point, jamais deux axes Y, jamais d'arc-en-ciel ;
   - couleurs categorielles dans l'ordre de \`pd_chart.SERIES\`, jamais recyclees ;
   - si la donnee tient en un chiffre, mets-le en \`hero=\` : c'est lui qu'on lit.

4. Termine ta reponse par une phrase disant ce que le graphe montre — le chemin
   du fichier ne suffit pas.

**Rappel : sur ${HOSTNAME}, les graphes doivent etre dans ~/.claude/phone_director/charts/ pour remonter.**`;

// ------------------------------------------------ consignes de reponse -----

/**
 * Les reponses sont lues sur un ecran de telephone, dans un fil etroit : le texte
 * long est saute, et toute mise en forme faite de caracteres (tableaux ASCII,
 * barres en blocs, arbres) se casse au retour a la ligne. On impose donc la
 * brievete, et l'image partout ou une representation texte serait tentante.
 */
const REPLY_PROMPT = `# Reponses — obligatoire

Tu es sur la machine **${HOSTNAME}**. Tes reponses sont lues par Antoine (telephone ou ordi).
Deux regles au-dessus de tes habitudes :

1. **Le moins de texte possible.** Reponds en quelques lignes : le resultat, et
   ce qu'il faut en retenir. Pas de preambule, pas de recapitulatif de ce que tu
   viens de faire, pas de liste d'etapes, pas de "voici ce que j'ai trouve".
   Le detail n'arrive que si Antoine le demande.

2. **Une image plutot qu'une representation texte — toujours.** Des qu'une donnee
   se compare, se repartit ou evolue (chiffres par jour, par branche, par
   personne, avant/apres, parts d'un total, chronologie), tu fais un graphe avec
   le helper \`pd_chart\` decrit plus haut, et **tu ne redonnes pas les chiffres en
   texte a cote** : le graphe les porte deja. Sur **${HOSTNAME}**, le graphe doit
   etre dans \`~/.claude/phone_director/charts/\` pour remonter.

   Sont **interdits** dans une reponse : tableaux ASCII ou markdown de chiffres,
   barres dessinees en caracteres (\`####\`, \`▇▇▇\`, \`===\`), camemberts en
   emoji, arbres ou diagrammes en art ASCII, longues listes de valeurs. Tout cela
   est illisible a l'ecran — c'est un graphe qu'il faut, pas une mise en
   page bricolee.

   Restent en texte : une valeur unique, un oui/non, un extrait de code ou de log
   court, un chemin de fichier.`;;

// ------------------------------------------------ nommage des fichiers -----

/**
 * L'interface telephone ouvre les fichiers depuis l'arbre, et c'est l'EXTENSION qui
 * dit comment les afficher (coloration, apercu, type). Un fichier sans extension —
 * `rapport`, `notes`, `plan` — arrive sans rien qui le distingue et passe inapercu :
 * Antoine ne le voit pas. La regle vaut pour tous les moteurs (claude, vibe, ollama).
 */
const FILE_PROMPT = `# Nom des fichiers — obligatoire

**Chaque fichier que tu crees porte une extension**, toujours, sans exception :
\`.md\` pour du texte ou un rapport, puis \`.py\`, \`.js\`, \`.sh\`, \`.json\`, \`.csv\`,
\`.txt\`, \`.html\`... celle qui correspond a son contenu.

Un fichier sans extension (\`rapport\`, \`notes\`, \`plan\`) est **invisible** dans
l'interface d'Antoine : c'est l'extension qui lui sert a l'ouvrir et a l'afficher.

Si tu viens de creer un fichier sans extension, renomme-le tout de suite. En
revanche ne renomme jamais un fichier deja present qui n'en a pas (\`Makefile\`,
\`LICENSE\`, un script du systeme) : la regle ne vaut que pour ce que tu crees.`;

/**
 * Faut-il remplacer le titre courant ? Oui s'il n'y en a pas, ou si l'agent a change
 * DEUX mots sur trois : une nuance de formulation ne doit pas renommer la carte.
 */
function titreChange(avant, apres) {
  if (!avant) return true;
  const fold = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/).filter(Boolean);
  const vieux = new Set(fold(avant));
  const neufs = fold(apres);
  const changes = neufs.filter((w) => !vieux.has(w)).length;
  return changes >= 2 || neufs.length === 1;
}

const TITLE_PROMPT = `# Ton titre — obligatoire

**Termine chaque reponse par une derniere ligne** de cette forme exacte, seule sur sa
ligne, apres ta reponse :

\u27E6titre\u27E7 deux ou trois mots

Ces deux ou trois mots disent **sur quoi tu travailles en ce moment** — pas ce que tu es,
pas une politesse : la matiere de la conversation (\u00ab bandeau workspaces \u00bb,
\u00ab alertes SWAP \u00bb, \u00ab selle Speed 400 \u00bb). Ils remplacent ton nom dans
l'interface d'Antoine, qui pilote plusieurs agents a la fois et doit reconnaitre le tien
d'un coup d'oeil.

Pas d'article inutile, pas de verbe, pas de ponctuation finale. Garde les memes mots tant
que le sujet ne change pas. Cette ligne n'est jamais affichee : elle est retiree de ta
reponse.`;

// ------------------------------------------------- skill charge d'office ----

const SKILLS_DIR = path.join(os.homedir(), '.claude', 'skills');

/** Les skills installes, par nom, avec leur description (frontmatter) pour l'interface. */
function listSkills() {
  let names = [];
  try {
    names = fs.readdirSync(SKILLS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(SKILLS_DIR, d.name, 'SKILL.md')))
      .map((d) => d.name).sort();
  } catch { return []; }
  return names.map((name) => {
    let desc = '';
    try {
      const head = fs.readFileSync(path.join(SKILLS_DIR, name, 'SKILL.md'), 'utf8').slice(0, 4000);
      const m = /^---\n([\s\S]*?)\n---/.exec(head);
      if (m) {
        // `description:` peut etre sur une ligne, ou en bloc YAML (`|` / `>`) sur
        // plusieurs lignes indentees : on prend tout jusqu'a la cle suivante.
        // pas de flag `m` : `$` doit valoir "fin du frontmatter", pas "fin de ligne",
        // sinon un bloc `description: |` sur plusieurs lignes ressort vide.
        const d = /(?:^|\n)description:[ \t]*([\s\S]*?)(?=\n[A-Za-z_-][\w-]*:|$)/.exec(m[1]);
        if (d) desc = d[1].replace(/^[|>][-+\d]*/, '').replace(/\s+/g, ' ').trim();
      }
    } catch {}
    return { name, description: desc.slice(0, 160) };
  });
}

/**
 * L'index d'un skill, mis tel quel dans le prompt systeme : pas besoin que l'agent
 * pense a l'invoquer, le contexte est la des le premier mot. Lu au demarrage de
 * l'agent (pas au lancement du serveur) pour que modifier un SKILL.md suffise.
 */
function skillPrompt(name) {
  if (!name || name === 'none') return '';
  const dir = path.join(SKILLS_DIR, name);
  let body;
  try { body = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'); } catch { return ''; }
  body = body.replace(/^---\n[\s\S]*?\n---\n/, '').trim();  // on retire le frontmatter
  let refs = '';
  try {
    const files = fs.readdirSync(path.join(dir, 'references')).filter((f) => f.endsWith('.md'));
    if (files.length) {
      refs = `\n\nFiches detaillees disponibles (lis celle qui correspond au besoin AVANT d'agir) :\n`
        + files.map((f) => `- ${path.join(dir, 'references', f)}`).join('\n');
    }
  } catch {}
  return `# Contexte impose — skill "${name}" (deja charge)\n\n`
    + `Tu es lance par phone_director. Le skill ci-dessous est actif d'office : applique ses `
    + `regles sans avoir a l'invoquer.\n\n${body}${refs}`;
}

/**
 * Le prompt systeme d'un agent : les skills choisis pour SON projet, puis les deux
 * blocs imposes a tout le monde (graphes, style de reponse) — eux valent meme sans
 * skill, c'est le telephone qui les impose, pas le projet.
 */
function systemPromptFor(skills) {
  return [...(skills || []).map(skillPrompt), CHART_PROMPT, REPLY_PROMPT, FILE_PROMPT, TITLE_PROMPT]
    .filter(Boolean).join('\n\n');
}

// ---------------------------------------------------------------- projets ---

/**
 * Un projet = un dossier de travail + les skills que ses agents recoivent d'office.
 * La liste vit dans projects.json : elle survit au redemarrage et vaut pour tous les
 * appareils, contrairement a un reglage garde dans le navigateur du telephone.
 */
/** Les 6 couleurs de reperage d'un projet — c'est elles qu'on lit sur les cartes. */
const PROJECT_COLORS = ['rouge', 'jaune', 'bleu', 'rose', 'blanc', 'noir'];

/** Une couleur au hasard, en evitant celles deja prises tant qu'il en reste. */
function pickColor(taken) {
  const free = PROJECT_COLORS.filter((c) => !taken.includes(c));
  const pool = free.length ? free : PROJECT_COLORS;
  return pool[Math.floor(Math.random() * pool.length)];
}

function loadProjects() {
  const raw = readJson(PROJECTS_FILE, null);
  let list = Array.isArray(raw && raw.projects) ? raw.projects : null;
  if (!list) {
    // premier demarrage : le dossier passe en ligne de commande, avec --skill
    list = [{ cwd: DEFAULT_CWD, skills: LOAD_SKILL && LOAD_SKILL !== 'none' ? [String(LOAD_SKILL)] : [] }];
  }
  const out = [];
  let dirty = false;
  for (const p of list) {
    if (!p || typeof p.cwd !== 'string' || !p.cwd) continue;
    let color = PROJECT_COLORS.includes(p.color) ? p.color : null;
    // projet d'avant les couleurs : on lui en tire une et on la fige, sinon elle
    // changerait a chaque lecture du fichier et le reperage ne servirait a rien.
    if (!color) { color = pickColor(out.map((x) => x.color)); dirty = true; }
    out.push({ cwd: p.cwd, skills: Array.isArray(p.skills) ? p.skills.map(String) : [], color });
  }
  if (dirty || !raw) saveProjects(out);
  return out;
}

function saveProjects(list) {
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify({ projects: list }, null, 2));
}

/** Les chantiers de l'atelier : une liste de dossiers, et rien d'autre. */
function loadChantiers() {
  const raw = readJson(CHANTIERS_FILE, null);
  const list = Array.isArray(raw && raw.chantiers) ? raw.chantiers : [];
  const out = [];
  for (const c of list) {
    const dir = c && typeof c.dir === 'string' ? c.dir.replace(/\/+$/, '') : '';
    if (!dir || out.some((x) => x.dir === dir)) continue;
    out.push({ dir, git: typeof c.git === 'string' ? c.git : '' });
  }
  return out;
}

function saveChantiers(list) {
  fs.writeFileSync(CHANTIERS_FILE, JSON.stringify({ chantiers: list }, null, 2));
}

/** Le nom d'un depot tire de son adresse : `…/AK3C/Headmaster.git` → `Headmaster`. */
function nomDeDepot(url) {
  const t = String(url || '').replace(/\/+$/, '').replace(/\.git$/i, '');
  const n = t.split(/[/:]/).pop() || '';
  return n.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 60) || 'depot';
}

/**
 * UNE ADRESSE DE DEPOT EST-ELLE CLONABLE ?
 *
 * Les trois formes longues (`https://`, `ssh://`, `git+ssh://`) et la forme COURTE de
 * ssh : `<utilisateur>@<hote>:<chemin>`. Cette derniere n'etait acceptee qu'ecrite
 * `git@` — c'est l'utilisateur de GitHub et de GitLab.com, mais une forge d'ecole donne
 * un compte nominatif (`antoine.kremer@git.forge.epita.fr:p/...`), que l'atelier
 * refusait alors sans rien cloner : « adresse de depot non reconnue », bouton eteint.
 */
const RE_DEPOT = /^(https?:\/\/|ssh:\/\/|git\+ssh:\/\/|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}:)/;

/**
 * LE SSH D'UN CLONE NE DOIT NI ATTENDRE NI QUESTIONNER.
 *
 * Le process est lance sans entree (`stdio: ignore`) : un ssh qui demande « host key
 * inconnue, on continue ? » ou un mot de passe reste pendu jusqu'au couperet des trois
 * minutes, et l'ecran dit « clonage en cours » tout du long. `BatchMode` transforme la
 * question en echec immediat, et `accept-new` enregistre une forge jamais vue sans la
 * poser.
 */
const ENV_GIT_SSH = {
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GIT_SSH_COMMAND: (process.env.GIT_SSH_COMMAND
    || 'ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10'),
};

/**
 * Le nom d'un projet, tel qu'il servira de DOSSIER et de DEPOT — les deux ne se separent
 * jamais. Rend '' si le nom ne peut pas servir : un `/` ou un `..` ecrirait hors de
 * `CODE_DIR`, et l'URL de l'app n'a pas de jeton.
 */
function nomProjet(v) {
  const n = String(v || '').trim().replace(/\.git$/i, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/.test(n)) return '';
  if (n === '.' || n === '..') return '';
  return n;
}

/** Le chemin impose : TOUT projet de l'atelier vit dans `CODE_DIR/<nom>`. */
const cheminProjet = (nom) => path.join(CODE_DIR, nom);

/**
 * Le jeton GitHub, lu dans `~/.git-credentials` — celui-la meme dont git se sert deja
 * (`credential.helper = store`). On ne le copie nulle part et il ne sort jamais d'ici :
 * le telephone demande « ce nom existe-t-il ? », le serveur repond oui ou non.
 */
function ghToken() {
  try {
    const raw = fs.readFileSync(path.join(os.homedir(), '.git-credentials'), 'utf8');
    for (const l of raw.split('\n')) {
      const m = /^https:\/\/([^:]+):([^@]+)@github\.com/.exec(l.trim());
      if (m) return { user: decodeURIComponent(m[1]), token: decodeURIComponent(m[2]) };
    }
  } catch {}
  return null;
}

/** Un appel a l'API GitHub. Rend `{code, json}` — jamais d'exception a rattraper ailleurs. */
function ghApi(methode, chemin, corps) {
  const id = ghToken();
  if (!id) return Promise.resolve({ code: 0, json: null, err: 'aucun jeton GitHub sur cette machine' });
  const data = corps ? JSON.stringify(corps) : null;
  return new Promise((ok) => {
    const r = https.request({
      host: 'api.github.com', path: chemin, method: methode,
      headers: {
        'authorization': 'token ' + id.token,
        'accept': 'application/vnd.github+json',
        'user-agent': 'phone-director',
        ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}),
      },
    }, (rep) => {
      let b = '';
      rep.on('data', (d) => { b += d; });
      rep.on('end', () => {
        let json = null;
        try { json = JSON.parse(b); } catch {}
        ok({ code: rep.statusCode, json });
      });
    });
    r.on('error', (e) => ok({ code: 0, json: null, err: String(e.message || e) }));
    r.setTimeout(15000, () => { try { r.destroy(); } catch {} ok({ code: 0, json: null, err: 'GitHub ne repond pas' }); });
    if (data) r.write(data);
    r.end();
  });
}

/** Le compte GitHub du jeton. Garde en memoire : c'est la meme reponse toute la journee. */
let GH_LOGIN = null;
async function ghLogin() {
  if (GH_LOGIN) return GH_LOGIN;
  const r = await ghApi('GET', '/user');
  GH_LOGIN = r.code === 200 && r.json && r.json.login ? r.json.login : '';
  return GH_LOGIN;
}

/** `git <args>` dans un dossier, borne dans le temps. Rend `{code, err}`. */
function gitFait(args, cwd, ms) {
  return new Promise((ok) => {
    const g = spawn('git', args,
      { cwd: cwd || undefined, stdio: ['ignore', 'pipe', 'pipe'], env: ENV_GIT_SSH });
    let err = '';
    g.stderr.on('data', (d) => { err += String(d); });
    const mort = setTimeout(() => { try { g.kill('SIGKILL'); } catch {} }, ms || 180000);
    g.on('close', (code) => { clearTimeout(mort); ok({ code, err }); });
    g.on('error', (e) => { clearTimeout(mort); ok({ code: 1, err: String(e.message || e) }); });
  });
}

const gitDit = (r) => (r.err || 'git a echoue').split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300);

/**
 * CE QUE L'ECRAN MONTRE D'UN CLONE RATE. Les trois dernieres lignes de git sont sa
 * politesse (« make sure you have the correct access rights ») ; la CAUSE est plus haut
 * — « Permission denied (publickey) », « Repository not found ». On remonte donc la
 * ligne qui nomme le probleme, et la politesse seulement s'il n'y en a pas.
 */
function gitClonDit(err) {
  const l = String(err || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const cause = l.find((x) => /permission denied|not found|could not resolve|authentication|timed out|refused|does not exist|acces/i.test(x));
  return (cause ? [cause].concat(l.filter((x) => x !== cause).slice(-1)) : l.slice(-3))
    .join(' ').slice(0, 300) || 'git clone a echoue';
}

/**
 * COPIER, DEPLACER, SUPPRIMER depuis l'arbre : ou a-t-on le droit de toucher ?
 *
 * Les racines connues, et elles seules : les chantiers de l'atelier, les projets des
 * agents, les carnets, `CODE_DIR`. Et STRICTEMENT dedans — on ne supprime pas la racine
 * d'un projet d'un appui long. L'URL de l'app n'a pas de jeton : sans cette borne, qui
 * est sur le tailnet effacerait n'importe quoi sur la machine.
 */
function racinesFs() {
  const r = [CODE_DIR, NOTES_DIR];
  try { for (const c of loadChantiers()) r.push(c.dir); } catch {}
  try { for (const x of loadProjects()) r.push(x.cwd); } catch {}
  return r.filter(Boolean).map((x) => path.resolve(x));
}

function dansUneRacine(f) {
  const abs = path.resolve(f);
  return racinesFs().some((r) => abs !== r && abs.startsWith(r + path.sep));
}

/** `rapport.md` pris ? `rapport-2.md`. On ne remplace jamais ce qui est deja la. */
function nomLibre(dossier, nom) {
  if (!fs.existsSync(path.join(dossier, nom))) return nom;
  const pt = nom.lastIndexOf('.');
  const base = pt > 0 ? nom.slice(0, pt) : nom;
  const ext = pt > 0 ? nom.slice(pt) : '';
  for (let i = 2; i < 999; i++) {
    const essai = `${base}-${i}${ext}`;
    if (!fs.existsSync(path.join(dossier, essai))) return essai;
  }
  return `${base}-${Date.now()}${ext}`;
}

/** Les skills d'un dossier — dossier inconnu (agent ancien) = aucun skill impose. */
function skillsForCwd(cwd) {
  const p = loadProjects().find((x) => x.cwd === cwd);
  return p ? p.skills : [];
}

// ------------------------------------------------------------------ agents --

/**
 * Un agent = un process `claude --print --input-format stream-json` maintenu en vie.
 * On lui pousse des messages utilisateur (JSON par ligne) sur stdin, il repond en
 * flux JSON sur stdout. Le session-id est fixe par nos soins : on peut donc
 * toujours reprendre la main a la main avec `claude --resume <id>`.
 */
class Agent {
  constructor(cfg) {
    this.id = cfg.id || shortId();
    this.name = cfg.name || `agent-${this.id}`;
    // le titre que l'agent se donne en fin de reponse — c'est lui que le telephone
    // affiche des qu'il existe, le nom Pokemon n'est que le point de depart
    this.title = cfg.title || '';
    this.cwd = cfg.cwd || DEFAULT_CWD;
    // UN ROBOT PAR PROJET DE CODE, et il n'appartient pas a l'app : elle ne l'affiche
    // ni en carte, ni en espace de travail. C'est l'atelier qui lui parle, directement.
    this.atelier = !!cfg.atelier;
    this.engine = 'claude';         // le moteur : `claude`, ou `ollama` (voir OllamaAgent)
    this.model = cfg.model || 'opus';
    // Un agent headless ne peut pas repondre a une demande d'autorisation du CLI :
    // en mode "prudent" les commandes composees (git commit && git push) sont
    // refusees en bloc, meme quand notre hook a dit oui. Le hook est donc le seul
    // garde-fou : tout le reste tourne en bypass.
    this.permissionMode = cfg.permissionMode === 'plan' ? 'plan' : 'bypassPermissions';
    this.sessionId = cfg.sessionId || crypto.randomUUID();
    this.createdAt = cfg.createdAt || nowIso();

    this.status = 'stopped';        // starting | idle | busy | stopped | error
    this.activity = '';             // derniere action visible (outil en cours) — Mac seulement
    this.awaiting = false;          // bloque sur une demande d'autorisation
    this.queue = [];                // prompts en attente
    this.turns = 0;
    this.costUsd = 0;
    this.turnStartedAt = null;
    // Ce qu'il faut pour les trois crans du telephone : tant qu'aucun outil n'a ete
    // appele, l'agent REFLECHIT ; des le premier, il travaille. Un tour qui ne fait
    // aucun appel passe donc du premier cran au dernier, sans etape du milieu.
    this.toolAt = null;             // premier outil du tour en cours
    this.lastMs = 0;                // duree du dernier tour termine
    this.awaitingSince = null;      // depuis quand il attend un accord
    this.lastError = null;
    this.proc = null;
    this.stdoutBuf = '';
    this.seq = 0;
    this.qseq = 0;                  // numerote les consignes en file (evenements queued/prompt)
    // Combien de fois ce tour-ci a deja ete repris apres une coupure. Remis a zero des
    // qu'un tour aboutit : c'est le garde-fou contre la boucle (voir `reprendre`).
    this.reprises = Number(cfg.reprises) || 0;
    this.events = [];               // ring memoire pour le snapshot
    /* L'HEURE DE LA DERNIERE CONSIGNE, tenue a jour plutot que recalculee.
     * Le telephone en a besoin pour TRIER ses cartes (il n'affiche que les agents
     * recents), et il ne peut pas la deduire : l'instantane ne porte que les
     * conversations vivantes, et il est plafonne — a quarante agents, l'historique
     * rejoue ne suffit plus a dire qui a servi en dernier. Le serveur, lui, la sait.
     * Elle est posee par `emit` et relue du journal par `loadHistory` : rien a
     * persister dans `state.json`, le journal fait deja foi. */
    this.lastPromptAt = null;
    this.logFile = path.join(RUNS_DIR, this.id, 'events.jsonl');
    fs.mkdirSync(path.dirname(this.logFile), { recursive: true });
    this.loadHistory();
    this.stopping = false;
    this.resumeNext = false;        // relancer avec --resume (process deja demarre une fois)
  }

  /**
   * Relit la fin du journal sur disque : l'historique affiche au telephone
   * survit a un redemarrage du serveur.
   */
  loadHistory() {
    let stat;
    try { stat = fs.statSync(this.logFile); } catch { return; }
    const MAX = 4 * 1024 * 1024;    // de quoi remplir le ring depuis le journal
    const start = Math.max(0, stat.size - MAX);
    let text;
    try {
      const fd = fs.openSync(this.logFile, 'r');
      const buf = Buffer.alloc(stat.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      fs.closeSync(fd);
      text = buf.toString('utf8');
    } catch { return; }
    if (start > 0) text = text.slice(text.indexOf('\n') + 1); // ligne coupee
    const lines = text.split('\n').filter(Boolean).slice(-EVENT_RING);
    for (const l of lines) {
      try {
        const ev = JSON.parse(l);
        this.events.push(ev);
        if (ev.seq > this.seq) this.seq = ev.seq;
      } catch {}
    }
    // La derniere consigne du journal : on remonte a rebours et on s'arrete au premier
    // `prompt` trouve. C'est ce qui donne au telephone l'ordre de ses cartes des la
    // premiere connexion, sans attendre qu'un agent reparle.
    for (let i = this.events.length - 1; i >= 0; i--) {
      if (this.events[i].kind === 'prompt') { this.lastPromptAt = this.events[i].ts; break; }
    }
    // Une reprise de plus ne s'ecrit que s'il s'est passe quelque chose depuis la
    // derniere : dix relances de suite posaient dix lignes identiques dans le flux.
    const dernier = this.events[this.events.length - 1];
    const dejaRepris = dernier && dernier.kind === 'status'
      && dernier.note === 'reprise apres redemarrage';
    if (this.events.length && !dejaRepris) {
      this.emit('status', { status: 'stopped', note: 'reprise apres redemarrage' });
    }
  }

  toJSON() {
    return {
      id: this.id, name: this.name, title: this.title || '', cwd: this.cwd,
      atelier: this.atelier || false,
      model: this.model, engine: this.engine,
      permissionMode: this.permissionMode, sessionId: this.sessionId,
      createdAt: this.createdAt, status: this.status, activity: this.activity,
      awaiting: this.awaiting,
      queued: this.queue.length, turns: this.turns, costUsd: this.costUsd,
      turnStartedAt: this.turnStartedAt, lastError: this.lastError,
      toolAt: this.toolAt, lastMs: this.lastMs, awaitingSince: this.awaitingSince,
      lastPromptAt: this.lastPromptAt,
      running: !!this.proc,
    };
  }

  emit(kind, data) {
    // L'agent se nomme lui-meme en fin de reponse : on lit sa ligne de titre, puis on
    // la RETIRE avant d'ecrire l'evenement — sans quoi elle reapparaitrait a chaque
    // relecture de l'historique, et le telephone l'afficherait telle quelle.
    if (data && typeof data.text === 'string' && (kind === 'text' || kind === 'result')) {
      data = { ...data, text: this.noteTitre(data.text) };
    }
    const ev = { seq: ++this.seq, ts: nowIso(), agent: this.id, agentName: this.name, kind, ...data };
    if (kind === 'prompt') this.lastPromptAt = ev.ts;
    this.events.push(ev);
    if (this.events.length > EVENT_RING) this.events.shift();
    fs.appendFile(this.logFile, JSON.stringify(ev) + '\n', () => {});
    broadcast('event', ev);
    return ev;
  }

  /**
   * La ligne de titre d'une reponse : on la lit, on la retire du texte, et on renomme
   * l'agent si le sujet a VRAIMENT change — deux mots sur trois. Sans ce seuil, la carte
   * se renommerait a chaque tour sous les yeux, pour une nuance de formulation.
   */
  noteTitre(text) {
    const m = /^[ \t]*\u27E6titre\u27E7[ \t]*(.+?)[ \t]*$/m.exec(text);
    if (!m) return text;
    const mots = m[1].replace(/[*_`.,;:!?]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 3);
    const titre = mots.join(' ').slice(0, 34);
    if (titre && titreChange(this.title, titre)) {
      this.title = titre;
      saveState();
      pushAgents();
    }
    return text.replace(/^[ \t]*\u27E6titre\u27E7[ \t]*.*$/m, '').replace(/\n{3,}/g, '\n\n').trim();
  }

  setStatus(status, note) {
    if (this.status === status && !note) return;
    this.status = status;
    this.emit('status', { status, note: note || '' });
    pushAgents();
  }

  start() {
    if (this.proc) return;
    this.stopping = false;
    const args = [
      '--print',
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--verbose',
      '--model', this.model,
      '--permission-mode', this.permissionMode,
      '--name', this.name,
      // Les photos envoyees du telephone vivent hors du depot : sans ceci
      // l'agent n'a pas le droit de les lire (frontiere du workspace).
      '--add-dir', UPLOADS_DIR,
      '--settings', HOOK_SETTINGS,   // hook qui demande l'accord avant un push
      // On ignore .claude/settings.local.json : ses regles "ask" (ex. Bash(git *))
      // reclament une reponse interactive que personne ne peut donner ici, et
      // bloquent l'agent meme en mode autonome. Notre hook joue ce role.
      '--setting-sources', 'user,project',
    ];
    // relu a chaque demarrage : changer les skills d'un projet suffit a les appliquer
    // au prochain agent, sans redemarrer le serveur.
    const sys = systemPromptFor(skillsForCwd(this.cwd));
    if (sys) args.push('--append-system-prompt', sys);
    // Premier demarrage : on impose notre session-id. Redemarrages : on reprend.
    if (this.resumeNext) args.push('--resume', this.sessionId);
    else args.push('--session-id', this.sessionId);

    this.setStatus('starting');
    let proc;
    try {
      proc = spawn(CLAUDE_BIN, args, {
        cwd: this.cwd,
        env: {
          ...process.env,
          PHONE_DIRECTOR_AGENT: this.name,
          PHONE_DIRECTOR_AGENT_ID: this.id,
          // pour que `import pd_chart` marche depuis n'importe quel script python
          PYTHONPATH: [LIB_DIR, process.env.PYTHONPATH].filter(Boolean).join(':'),
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.lastError = String(err.message || err);
      this.emit('error', { message: this.lastError });
      this.setStatus('error');
      return;
    }
    this.proc = proc;
    this.resumeNext = true;
    this.sawInit = false;
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => this.onStdout(chunk));
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => {
      const t = chunk.trim();
      if (t) this.emit('stderr', { text: t.slice(0, 2000) });
    });
    proc.on('exit', (code, signal) => {
      this.proc = null;
      this.turnStartedAt = null;
      if (this.stopping) {
        this.setStatus('stopped', 'arrete');
      } else if (code === 0) {
        // Fin normale (stdin ferme) : on redemarre si du travail attend.
        this.setStatus('stopped', 'process termine');
        if (this.queue.length) this.start();
      } else if (this.resumeNext && !this.sawInit && !this.resumeFallbackDone) {
        // `--resume` sur une session qui n'a jamais eu de tour : on repart a neuf
        // avec le meme identifiant, sans perdre les prompts en file.
        this.resumeFallbackDone = true;
        this.resumeNext = false;
        if (this.lastSent) this.queue.unshift(this.lastSent); // le prompt perdu repart
        this.emit('status', { status: 'starting', note: 'session vide, nouveau depart' });
        this.start();
      } else if (this.lastSent && this.reprises < REPRISES_MAX) {
        /* IL EST MORT AU MILIEU D'UN TOUR : ON LE REPREND. Le cas le plus courant est
         * le rechargement a chaud — un agent modifie le code, le serveur se relance et
         * SIGTERM tout le monde — mais un process claude tue par le systeme (memoire,
         * OOM) tombe exactement ici. Avant, l'agent passait en erreur et attendait
         * qu'un humain retape la consigne ; `lastSent` etait pourtant encore la.
         * Le compteur est le meme garde-fou que pour la reprise au demarrage : une
         * consigne qui tue le process a tous les coups ne doit pas boucler. */
        this.lastError = `process termine (code ${code}${signal ? ' ' + signal : ''})`;
        this.reprises += 1;
        this.queue.unshift(this.lastSent);
        this.lastSent = null;
        this.emit('status', { status: 'starting',
          note: `${this.lastError} — reprise du tour` });
        this.start();
      } else {
        this.lastError = `process termine (code ${code}${signal ? ' ' + signal : ''})`;
        this.emit('error', { message: this.lastError });
        this.setStatus('error', this.lastError);
      }
      pushAgents();
    });
    this.setStatus('idle');
    this.pump();
  }

  stop(hard) {
    this.stopping = true;
    if (!this.proc) { this.setStatus('stopped'); return; }
    if (hard) this.proc.kill('SIGKILL');
    else { try { this.proc.stdin.end(); } catch {} this.proc.kill('SIGTERM'); }
  }

  /** Ajoute un prompt (texte + chemins d'images) a la file. */
  enqueue({ text, images }) {
    const item = { text: String(text || '').trim(), images: images || [], at: nowIso() };
    if (!item.text && !item.images.length) return null;
    item.qid = `${this.id}-${++this.qseq}`;
    this.queue.push(item);
    // Une consigne en file n'entre PAS dans la conversation : l'agent ne l'a pas encore
    // vue. Elle est annoncee a part (`queued`), le telephone la garde en pied de flux,
    // et c'est `pump` qui l'ecrit vraiment (`prompt`) quand elle part dans le process.
    this.emit('queued', { qid: item.qid, text: item.text, images: item.images });
    pushAgents();
    if (!this.proc) this.start();
    else this.pump();
    return item;
  }

  /**
   * CE QUI RESTE A FAIRE, pour que ca survive a un redemarrage.
   *
   * Le tour en cours (`lastSent`, efface seulement quand un tour ABOUTIT) puis la file.
   * Sans ca, un rechargement a chaud — ou un `systemctl restart` — rendait un agent
   * disponible et muet : la consigne sur laquelle il travaillait etait perdue, et il
   * fallait la retaper. C'est ce que `restore()` relit au demarrage.
   */
  travauxEnCours() {
    const tout = (this.lastSent ? [this.lastSent] : []).concat(this.queue);
    if (!tout.length) return undefined;
    return tout.map((it) => ({ text: it.text, images: it.images || [], at: it.at }));
  }

  /**
   * ... ET ON LE REPREND TOUT SEUL.
   *
   * Appelee au demarrage pour chaque agent qui avait du travail en cours. Elle remet
   * les consignes en tete de file et RELANCE l'agent — un agent restaure ne repart
   * normalement qu'a la consigne suivante, ce qui veut dire : quand un humain revient.
   *
   * `REPRISES_MAX` est le garde-fou, et il n'est pas theorique : une consigne qui fait
   * tomber le serveur serait rejouee a chaque demarrage, donc en boucle, a plein tarif.
   * Au-dela, on le DIT dans le flux et on laisse la main — mieux vaut un agent arrete
   * qu'un agent qui tourne en rond toute la nuit.
   */
  reprendre(items) {
    if (!items || !items.length) return;
    if (this.reprises >= REPRISES_MAX) {
      this.reprises = 0;
      this.emit('status', { status: this.status,
        note: `tour abandonne apres ${REPRISES_MAX} reprises — relance-le toi-meme` });
      return;
    }
    this.reprises += 1;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      this.queue.unshift({ text: String(it.text || ''), images: it.images || [],
        at: it.at || nowIso(), qid: `${this.id}-r${++this.qseq}` });
    }
    this.emit('status', { status: 'starting',
      note: `reprise du tour interrompu (${this.queue.length} consigne${this.queue.length > 1 ? 's' : ''})` });
    if (!this.proc) this.start(); else this.pump();
  }

  /** Vide la file : les consignes en attente disparaissent du pied de flux. */
  dropQueue() {
    if (!this.queue.length) return;
    const qids = this.queue.map((it) => it.qid);
    this.queue.length = 0;
    this.emit('unqueue', { qids });
    pushAgents();
  }

  /** Envoie le prochain prompt si l'agent est disponible. */
  pump() {
    if (!this.proc || this.status === 'busy' || this.status === 'starting') return;
    const item = this.queue.shift();
    if (!item) return;
    let text = item.text;
    if (item.images.length) {
      const lines = item.images.map((p) => `- ${p}`).join('\n');
      text += `\n\nFichiers joints (lis-les avec l'outil Read) :\n${lines}`;
    }
    const msg = { type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } };
    try {
      this.proc.stdin.write(JSON.stringify(msg) + '\n');
    } catch (err) {
      this.queue.unshift(item);
      this.emit('error', { message: `ecriture stdin impossible: ${err.message}` });
      this.setStatus('error');
      return;
    }
    // La consigne est partie : elle quitte le pied de flux et s'ecrit dans la
    // conversation. Une seule fois — un tour rejoue apres la mort du process ne la
    // reecrit pas, elle y est deja.
    if (!item.sent) {
      item.sent = true;
      this.emit('prompt', { qid: item.qid, text: item.text, images: item.images, queued: this.queue.length });
    }
    this.lastSent = item;   // garde de quoi rejouer le tour si le process meurt
    this.turnStartedAt = Date.now();
    this.toolAt = null;
    this.activity = 'reflexion...';
    this.setStatus('busy');
  }

  onStdout(chunk) {
    this.stdoutBuf += chunk;
    let nl;
    while ((nl = this.stdoutBuf.indexOf('\n')) !== -1) {
      const line = this.stdoutBuf.slice(0, nl).trim();
      this.stdoutBuf = this.stdoutBuf.slice(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      this.onMessage(msg);
    }
  }

  onMessage(msg) {
    switch (msg.type) {
      case 'system':
        if (msg.subtype === 'init' && msg.session_id) { this.sessionId = msg.session_id; this.sawInit = true; }
        return;
      case 'assistant': {
        for (const c of (msg.message && msg.message.content) || []) {
          if (c.type === 'text' && c.text && c.text.trim()) {
            this.activity = 'redaction';
            this.emit('text', { text: c.text });
          } else if (c.type === 'thinking' && c.thinking) {
            this.activity = 'reflexion...';
            this.emit('thinking', { text: c.thinking });
          } else if (c.type === 'tool_use') {
            const summary = toolSummary(c.name, c.input);
            if (!this.toolAt) this.toolAt = Date.now();
            this.activity = summary ? `${c.name}: ${summary}` : c.name;
            this.emit('tool', { name: c.name, summary, toolId: c.id });
          }
        }
        pushAgents();
        return;
      }
      case 'user': {
        for (const c of (msg.message && msg.message.content) || []) {
          if (c.type === 'tool_result') {
            this.emit('tool_result', {
              toolId: c.tool_use_id,
              ok: !c.is_error,
              preview: previewToolResult(c.content),
            });
          }
        }
        return;
      }
      case 'result': {
        if (!msg.is_error) { this.turns += 1; this.lastSent = null; this.reprises = 0; }
        if (typeof msg.total_cost_usd === 'number') this.costUsd = msg.total_cost_usd;
        this.emit('result', {
          ok: !msg.is_error,
          subtype: msg.subtype,
          durationMs: msg.duration_ms,
          costUsd: msg.total_cost_usd,
          text: typeof msg.result === 'string' ? msg.result : '',
        });
        this.lastMs = msg.duration_ms
          || (this.turnStartedAt ? Date.now() - this.turnStartedAt : this.lastMs);
        this.turnStartedAt = null;
        this.toolAt = null;
        this.activity = '';
        this.awaiting = false;
        this.awaitingSince = null;
        this.setStatus('idle');
        // Rien d'autre en file : le travail demande est termine, on previent.
        if (!this.queue.length) {
          const txt = typeof msg.result === 'string' ? msg.result : '';
          notify(msg.is_error ? `${this.name} a echoue` : `${this.name} a fini`,
            txt || (msg.is_error ? 'tour interrompu' : 'tour termine'),
            msg.is_error ? 'error' : 'done');
        }
        this.pump();
        reloadCheck();      // rechargement en attente ? c'est le bon moment
        return;
      }
      default:
        return;
    }
  }
}

// -------------------------------------------------------- moteur ollama -----

const OLLAMA_HOST = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, '');
// `pd-coder` = qwen2.5-coder:7b + `lib/Modelfile` (echantillonnage serre, exemples
// d'appels d'outils). Il ne pese rien de plus : meme blobs, autre manifeste. S'il
// n'a pas ete cree (`ollama create pd-coder -f lib/Modelfile`), on retombe sur le
// modele nu plutot que de faire naitre tous les agents en erreur.
const OLLAMA_BASE_MODEL = 'qwen2.5-coder:7b';
const OLLAMA_MODEL = process.env.PD_OLLAMA_MODEL || 'pd-coder';
// Le meme reglage sur un 3B (`lib/Modelfile-3b`) : 1,9 Go au lieu de 5,4, donc il
// tient dans les 8 Go du Mac sans pousser le reste au swap et se recharge en
// quelques secondes. Deuxieme tuile locale de la modale « + ».
// Mistral, par son CLI `vibe` (mode programmatique, flux NDJSON).
const VIBE_BIN = process.env.PD_VIBE_BIN || path.join(os.homedir(), '.local', 'bin', 'vibe');
// L'ETIQUETTE, PAS UN REGLAGE : le serveur ne passe aucun `--model` a vibe, qui suit
// son `active_model` (par defaut `mistral-medium-3-5`). Annoncer autre chose sur la
// carte de l'agent serait un mensonge d'affichage.
const VIBE_MODEL = process.env.PD_VIBE_MODEL || 'mistral-medium-3.5';
/* L'ALIAS est ce qu'on impose a vibe (`VIBE_ACTIVE_MODEL`), le MODELE est ce qu'on
 * affiche sur la carte. L'alias doit exister dans `~/.vibe/config.toml` : sans bloc
 * `[[models]]` correspondant, vibe retombe sur son modele actif et on ne voit rien.
 *
 * CE MOTEUR TIRE SUR L'ENVELOPPE VIBE CODE — 255 €/mois contre 25,50 € pour l'API.
 * La retenue n'y a pas de sens, donc on prend le plus gros du catalogue visible
 * depuis la cle d'abonnement : `mistral-large-4`, 1 048 576 jetons de contexte (quatre
 * fois les autres), raisonnement, outils et vision, et le bloc `vibe-code-max` le
 * tient a `thinking = "max"`. Il n'apparait PAS dans le catalogue d'une cle API
 * gratuite : c'est la cle qui ouvre le modele autant qu'elle ouvre l'enveloppe. */
const VIBE_CODE_ALIAS = process.env.PD_VIBE_CODE_ALIAS || 'vibe-code-max';
const VIBE_CODE_MODEL = process.env.PD_VIBE_CODE_MODEL || 'mistral-large-4';

/* Gemini, par son CLI `gemini` (mode programmatique, flux NDJSON). Troisieme moteur
 * en ligne, apres claude et mistral : rapide (0,36 s au premier jeton), avec la
 * recherche web integree (Google Search Grounding, active par defaut). */
const GEMINI_BIN = process.env.PD_GEMINI_BIN || path.join(os.homedir(), '.local', 'bin', 'gemini');
const GEMINI_MODEL = process.env.PD_GEMINI_MODEL || 'gemini-2.5-flash';
// Un tour borne : au-dela, ce n'est plus une reponse lente, c'est une panne qu'on
// attend. Gemini sort alors en erreur et on le dit.
const GEMINI_TIME_LIMIT = Number(process.env.PD_GEMINI_TIME_LIMIT || 420);
// Gemini a un contexte large : les skills passent en entier, comme pour vibe.
const GEMINI_SKILL_BUDGET = 120000;

/**
 * LES CONSIGNES DU DEPOT — ce qu'un agent claude lit tout seul, et que Mistral ne lit
 * pas forcement.
 *
 * `vibe` a sa propre convention : il lit `AGENTS.md` a la racine du dossier de travail.
 * Un depot qui n'a qu'un `CLAUDE.md` — c'est le cas de presque tous ceux d'ici — le
 * laisse donc sans la moindre idee de ce qu'il manipule : les regles de la maison, les
 * pieges deja payes, la facon de lancer les bancs. On le lui donne alors dans son
 * premier message. Si les deux fichiers existent (ou si `AGENTS.md` pointe sur l'autre,
 * ce qui est le cas de `~/pd-cloud`), on ne dit RIEN : vibe l'a deja lu, et le
 * repeter couterait le double pour une seconde lecture du meme texte.
 */
function vibeConsignesProjet(cwd) {
  const agents = path.join(cwd, 'AGENTS.md');
  if (fs.existsSync(agents)) return '';           // vibe le lit lui-meme
  const claude = path.join(cwd, 'CLAUDE.md');
  let txt = '';
  try { txt = fs.readFileSync(claude, 'utf8'); } catch { return ''; }
  if (!txt.trim()) return '';
  // Le meme plafond que les skills : un CLAUDE.md de 400 ko ne doit pas manger le tour.
  const coupe = txt.length > 40000 ? txt.slice(0, 40000) + '\n\n[coupe ici — lis '
    + claude + ' pour la suite]' : txt;
  return `# Les consignes de ce depot (${claude})\n\n`
    + 'Elles valent pour tout ce que tu fais ici, exactement comme si tu les avais '
    + `lues toi-meme.\n\n${coupe}`;
}

/**
 * LE HARNAIS « LEGACY », ET POURQUOI ON Y TIENT.
 *
 * Depuis la 2.26, le lanceur `vibe` delegue a un harnais **Rust** qui REFUSE `-p`
 * avec `--resume` : « the argument '--prompt' cannot be used with '--resume' ». Or
 * c'est exactement notre facon de parler a Mistral — un tour = un `vibe -p`, et la
 * conversation ne tient que par `--resume`. Resultat vu par Antoine : **seul le
 * premier message d'une conversation passait**, les suivants mouraient en exit 2
 * avant d'atteindre le modele. Le harnais Python, lui, accepte les deux ensemble et
 * reprend la MEME session (verifie : il a rendu le nombre retenu au tour d'avant,
 * alors que ce tour-la avait ete joue par le harnais Rust).
 *
 * On sonde le drapeau une fois, hors ligne (`--version`), plutot que de le poser en
 * aveugle : le jour ou `--legacy-harness` disparaitra, chaque tour mourrait sur
 * « unexpected argument » et personne ne ferait le lien.
 */
let VIBE_LEGACY = null;
function vibeLegacy() {
  if (VIBE_LEGACY !== null) return VIBE_LEGACY;
  VIBE_LEGACY = false;
  try {
    const r = spawnSync(VIBE_BIN, ['--legacy-harness', '--version'],
      { encoding: 'utf8', timeout: 20000 });
    const dit = `${r.stdout || ''}${r.stderr || ''}`;
    // Le lanceur sort en 0 meme sur un drapeau inconnu : c'est le TEXTE qui tranche.
    VIBE_LEGACY = /vibe\s+\d/.test(dit) && !/unexpected argument/i.test(dit);
  } catch {}
  log(`vibe : harnais ${VIBE_LEGACY ? 'python (--legacy-harness)' : 'par defaut'}`);
  return VIBE_LEGACY;
}

/**
 * LE MODELE QUE VIBE VA VRAIMENT APPELER. Le serveur ne lui en impose aucun : vibe
 * suit l'`active_model` de son `config.toml`, et la carte de l'agent affichait donc un
 * nom choisi ici — c'est-a-dire un nom faux des qu'on touche a sa configuration.
 *
 * On lit le fichier a la main : trois lignes de TOML pour deux champs ne valent pas une
 * dependance. `active_model` nomme un ALIAS ; le vrai nom est dans le bloc `[[models]]`
 * qui porte cet alias, et a defaut l'alias lui-meme fait un nom lisible.
 */
function vibeModeleEffectif(aliasImpose) {
  const f = path.join(process.env.VIBE_HOME || path.join(os.homedir(), '.vibe'), 'config.toml');
  let t = '';
  try { t = fs.readFileSync(f, 'utf8'); } catch { return ''; }
  let alias = aliasImpose || '';
  if (!alias) {
    const actif = /^\s*active_model\s*=\s*["']([^"']+)["']/m.exec(t);
    if (!actif) return '';
    alias = actif[1];
  }
  for (const bloc of t.split(/^\s*\[\[models\]\]\s*$/m).slice(1)) {
    const corps = bloc.split(/^\s*\[/m)[0];
    const a = /^\s*alias\s*=\s*["']([^"']+)["']/m.exec(corps);
    const n = /^\s*name\s*=\s*["']([^"']+)["']/m.exec(corps);
    if (a && a[1] === alias && n) return n[1];
  }
  return alias;
}

/**
 * CE QUE VIBE A VRAIMENT RENCONTRE. Il ecrit ses deboires dans son journal, pas sur sa
 * sortie d'erreur : un tour qui echoue rendait donc « vibe a quitte (code 3) » — exact
 * et inutilisable. On relit la fin du journal pour nommer les deux cas qui arrivent
 * vraiment, et on se tait sur le reste plutot que de deviner.
 */
function vibeSouci(depuis) {
  const dossier = path.join(process.env.VIBE_HOME || path.join(os.homedir(), '.vibe'), 'logs');
  // DEUX HARNAIS, DEUX JOURNAUX : `vibe.log` est celui du harnais Python, `vibe-rs.log`
  // celui du Rust. Ne lire que le premier, c'etait ne rien lire des que le lanceur
  // deleguait — la fonction rendait alors toujours la chaine vide, sans que ca se voie.
  let fin = '';
  for (const nom of ['vibe.log', 'vibe-rs.log']) {
    const f = path.join(dossier, nom);
    try {
      const st = fs.statSync(f);
      // UN JOURNAL QUE CE TOUR N'A PAS TOUCHE N'A RIEN A EN DIRE. C'est aussi ce qui
      // protege des lignes sans horodatage : elles ne comptent que dans un fichier
      // ecrit pendant le tour.
      if (depuis && st.mtimeMs < depuis) continue;
      const fd = fs.openSync(f, 'r');
      const lu = Math.min(st.size, 20000);
      const buf = Buffer.alloc(lu);
      fs.readSync(fd, buf, 0, lu, st.size - lu);
      fs.closeSync(fd);
      fin += buf.toString('utf8') + '\n';
    } catch {}
  }
  if (!fin) return '';
  /* NE LIRE QUE CE QUI A ETE ECRIT PENDANT CE TOUR-CI. Le journal garde les deboires
   * de la semaine : sans ce filtre, un 429 d'avant-hier devient la cause de tous les
   * echecs suivants — et il masque la VRAIE erreur, qui est alors rangee derriere lui.
   * C'est arrive le jour meme ou ce code a ete ecrit. Une ligne sans horodatage
   * lisible ne compte pas : on prefere ne rien dire a dire faux. */
  if (depuis) {
    fin = fin.split('\n').filter((l) => {
      const m = /^(\d{4}-\d{2}-\d{2}T[\d:.]+(?:[+-]\d{2}:\d{2}|Z)?)/.exec(l);
      // Une ligne horodatee d'avant le tour est ecartee ; une ligne sans horodatage
      // reste, son fichier ayant deja prouve qu'il a ete ecrit pendant le tour.
      return !m || Date.parse(m[1]) >= depuis;
    }).join('\n');
  }
  if (/rate_limited|Rate limit exceeded|Status 429/.test(fin)) {
    return 'Mistral refuse les requetes (429) : le quota est epuise, ou le plan n est pas '
      + 'active sur le compte — console.mistral.ai, Billing. La cle, elle, est bonne.';
  }
  if (/Invalid API [Kk]ey|Status 401/.test(fin)) {
    return 'cle Mistral refusee (401) — remplace MISTRAL_API_KEY dans ~/.vibe/.env';
  }
  return '';
}

/**
 * LA CLE MISTRAL EST-ELLE A PORTEE ? `vibe` la lit dans son environnement ou dans
 * `~/.vibe/.env` — on regarde les deux, et dans cet ordre. Le serveur ne la LIT pas :
 * il verifie seulement qu'elle existe, pour pouvoir le dire avant le premier tour
 * plutot que de laisser l'agent repondre « Error: Missing MISTRAL_API_KEY ».
 */
function vibeClePresente() {
  if (process.env.MISTRAL_API_KEY) return true;
  const f = path.join(process.env.VIBE_HOME || path.join(os.homedir(), '.vibe'), '.env');
  try { return /^\s*MISTRAL_API_KEY\s*=\s*\S/m.test(fs.readFileSync(f, 'utf8')); } catch { return false; }
}
/**
 * LA CLE QUI TIRE SUR L'ENVELOPPE « VIBE CODE », ET POURQUOI ELLE EST A PART.
 *
 * Mistral facture deux enveloppes distinctes : « Included API usage » (25,50 €/mois)
 * et « Included Vibe Code usage » (255 €/mois). Ce n'est PAS le modele qui decide
 * laquelle est debitee — on a longtemps cru l'inverse, et le moteur « vibe-code »
 * epuisait l'enveloppe API en croyant taper dans l'autre. C'est la CLE : une cle
 * Studio ordinaire (console.mistral.ai) rend `plan_type: API` au /whoami et debite
 * l'enveloppe API, quel que soit le modele appele.
 *
 * La cle de Vibe Code s'obtient par le flux de connexion du CLI
 * (`node bin/vibe-login.js`) et vit hors du depot — qui part sur GitHub.
 */
function vibeCodeCle() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(STATE_DIR, 'vibe-code.json'), 'utf8'));
    return (j && typeof j.key === 'string' && j.key) || null;
  } catch { return null; }
}

/* CE QUE VIBE SAIT RECONNAITRE DES EXTENSIONS D'IMAGE (`vibe/utils/images.py`). Lui
 * donner le chemin d'un `.heic` ou d'un `.bmp` ne l'attacherait pas : il le prendrait
 * pour un fichier a lire. */
const VIBE_IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;
/* Huit images par message, c'est la limite de vibe. Au-dela, mieux vaut laisser les
 * surnumeraires en chemin nu — l'agent peut toujours les lire — que faire echouer le
 * tour entier sur une preparation de prompt refusee. */
const VIBE_IMAGES_MAX = 8;

/**
 * UNE PIECE JOINTE, ECRITE COMME VIBE L'ATTEND.
 *
 * Le chemin nu suffit pour un fichier texte : l'agent le lit avec `read_file`. Pour
 * une IMAGE il ne suffit pas, et c'est tout le probleme — l'outil de lecture rend des
 * octets, jamais une image, et le modele repondait « je n'ai pas de capacite de
 * vision » devant une photo que `mistral-large-4` sait pourtant regarder.
 *
 * Ce qui attache vraiment une image, c'est la MENTION `@chemin` : vibe l'analyse
 * avant le tour (`build_path_prompt_payload`), classe la cible par son extension et
 * joint les images au message comme `image_url`. Les guillemets sont la pour les noms
 * a espaces — les pieces jointes gardent leur nom d'origine, « cours.pdf · p.12.jpg »
 * compris —, et le `@` doit etre precede d'un caractere non alphanumerique, ce que le
 * « - » de la liste garantit. La mention est remplacee par le chemin nu dans le texte
 * remis au modele : il ne voit pas la syntaxe, seulement l'image.
 */
function vibeJointes(liste) {
  let images = 0;   // le quota ne compte QUE les images : huit textes d'affilee ne
                    // doivent pas priver de mention la photo qui les suit
  return (liste || []).map((p) => {
    if (VIBE_IMAGE_EXT.test(p) && images < VIBE_IMAGES_MAX) { images++; return `- @"${p}"`; }
    return `- ${p}`;
  }).join('\n');
}

// mistral n'est pas serre a 16 k comme un modele local : les skills passent en entier
const VIBE_SKILL_BUDGET = 120000;
// Un tour borne : au-dela, ce n'est plus une reponse lente, c'est une panne qu'on
// attend. Vibe sort alors en 3 et le journal dit la cause.
const VIBE_TIME_LIMIT = Number(process.env.PD_VIBE_TIME_LIMIT || 420);

/**
 * LA CLE GEMINI EST-ELLE A PORTEE ? `gemini` la lit dans son environnement ou dans
 * `~/.gemini/.env` — on regarde les deux, et dans cet ordre. Le serveur ne la LIT pas :
 * il verifie seulement qu'elle existe, pour pouvoir le dire avant le premier tour
 * plutot que de laisser l'agent repondre « Error: Missing GEMINI_API_KEY ».
 */
function geminiClePresente() {
  if (process.env.GEMINI_API_KEY) return true;
  const f = path.join(os.homedir(), '.gemini', '.env');
  try { return /^\s*GEMINI_API_KEY\s*=\s*\S/m.test(fs.readFileSync(f, 'utf8')); } catch { return false; }
}

/* CE QUE GEMINI SAIT RECONNAITRE DES EXTENSIONS D'IMAGE. Lui donner le chemin d'un
 * `.heic` ou d'un `.bmp` ne l'attacherait pas : il le prendrait pour un fichier a lire. */
const GEMINI_IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;
/* Huit images par message, c'est une limite raisonnable. Au-dela, mieux vaut laisser
 * les surnumeraires en chemin nu — l'agent peut toujours les lire — que faire echouer
 * le tour entier sur une preparation de prompt refusee. */
const GEMINI_IMAGES_MAX = 8;

/**
 * UNE PIECE JOINTE, ECRITE COMME GEMINI L'ATTEND.
 *
 * Gemini CLI accepte les mentions `@chemin` pour les images (comme vibe). Pour les
 * fichiers texte, le chemin nu suffit : l'agent le lit avec son outil de lecture.
 */
function geminiJointes(liste) {
  let images = 0;
  return (liste || []).map((p) => {
    if (GEMINI_IMAGE_EXT.test(p) && images < GEMINI_IMAGES_MAX) { images++; return `- @"${p}"`; }
    return `- ${p}`;
  }).join('\n');
}

/* Combien de fois un MEME tour est repris tout seul apres une coupure. Deux : de quoi
 * passer un rechargement a chaud suivi d'un redemarrage, pas de quoi boucler. Remis a
 * zero des qu'un tour aboutit — voir `Agent.reprendre`. */
const REPRISES_MAX = Number(process.env.PD_REPRISES_MAX || 2);

const OLLAMA_LIGHT_MODEL = process.env.PD_OLLAMA_LIGHT || 'pd-coder-3b';
const OLLAMA_LIGHT_BASE = 'qwen2.5-coder:3b';
// Troisieme tuile locale : `qwen3:4b` + `lib/Modelfile-4b`. Ce n'est pas un
// qwen2.5-coder de plus — celui-la RAISONNE avant de repondre (le gabarit qwen3 rend
// sa reflexion a part, cf. `thinking` dans chatOnce) et choisit nettement mieux ses
// appels d'outils. 2,6 Go servi : entre le 3B et le 7B.
const OLLAMA_THINK_MODEL = process.env.PD_OLLAMA_THINK || 'pd-thinker';
const OLLAMA_THINK_BASE = 'qwen3:4b';
// tuned -> nu : de quoi retomber sur ses pieds si `ollama create` n'a pas ete fait
const OLLAMA_FALLBACK = { [OLLAMA_MODEL]: OLLAMA_BASE_MODEL, [OLLAMA_LIGHT_MODEL]: OLLAMA_LIGHT_BASE,
  [OLLAMA_THINK_MODEL]: OLLAMA_THINK_BASE };
// Voir le commentaire de `chatOnce` : au-dela, le cache de contexte pousse le Mac
// au swap et un tour passe de deux a dix minutes. `PD_OLLAMA_CTX` pour un poste
// qui a la memoire de le supporter.
const OLLAMA_CTX = Number(process.env.PD_OLLAMA_CTX) || 8192;
const OLLAMA_MAX_STEPS = 12;      // garde-fou : un 7B peut tourner en rond sur ses outils
const OLLAMA_KEEP = 40;           // messages gardes d'un tour a l'autre

/**
 * Les skills du projet, tailles pour un 7B. Un agent claude recoit tous ses
 * `SKILL.md` entiers ; ici la fenetre est comptee, et un seul gros skill
 * (`phone_director` fait 56 ko) la remplirait sans rien laisser au travail.
 *
 * D'ou un budget : ce qui tient est donne tel quel, le reste est **annonce avec son
 * chemin** — l'agent a `read_file`, il ira le lire lui-meme si la tache le demande.
 * Mieux vaut un skill tronque et localisable qu'un skill absent sans le dire.
 */
const OLLAMA_SKILL_BUDGET = 12000;   // caracteres, soit ~3 500 jetons sur 16 384

function ollamaSkillPrompt(skills, budget) {
  const out = [];
  // Le budget par defaut vise les 16 k de contexte d'un modele local. Un moteur en
  // ligne (mistral) en a bien plus : on lui passe les skills en entier.
  let left = budget || OLLAMA_SKILL_BUDGET;
  for (const name of skills || []) {
    const dir = path.join(SKILLS_DIR, name);
    const file = path.join(dir, 'SKILL.md');
    let body;
    try { body = fs.readFileSync(file, 'utf8'); } catch { continue; }
    body = body.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
    // Le corps du skill cite ses fiches en `references/x.md`. Une phrase en fin de bloc
    // ne suffit pas : le modele recopie le chemin tel qu'il l'a lu et annonce des fiches
    // qui vivraient dans le projet. On les reecrit en absolu a la source.
    body = body.replace(/(^|[^\w/.-])references\/([\w.-]+\.md)/g,
      (_m, pre, f) => pre + path.join(dir, 'references', f));
    let refs = [];
    try {
      refs = fs.readdirSync(path.join(dir, 'references'))
        .filter((f) => f.endsWith('.md')).map((f) => path.join(dir, 'references', f));
    } catch {}
    // Un skill cite ses fiches en relatif (`references/x.md`) — relatif A LUI, pas au
    // projet. Sans cette phrase, l'agent les cherche dans le depot et ne trouve rien.
    const ou = `\n\nCe skill vit dans ${dir} : les chemins qu'il cite en relatif partent`
      + ` de LA, pas du dossier de travail.`;
    const fiches = ou + (refs.length
      ? `\nFiches detaillees, a lire avec read_file (chemins complets) :\n${refs.map((r) => `- ${r}`).join('\n')}`
      : '');
    // plus de place : on ne garde que l'adresse, ce qui vaut mieux qu'un silence
    if (left < 600) {
      out.push(`# Skill "${name}" — pas charge faute de place.\nLis ${file} avec read_file si la tache le demande.`);
      continue;
    }
    if (body.length <= left) {
      left -= body.length;
      out.push(`# Contexte impose — skill "${name}" (deja charge)\n\n${body}${fiches}`);
    } else {
      out.push(`# Contexte impose — skill "${name}" (DEBUT seulement)\n\n${body.slice(0, left).trim()}\n\n`
        + `[coupe ici] La suite est dans ${file} : lis-le avec read_file avant d'agir sur ce projet.${fiches}`);
      left = 0;
    }
  }
  return out.join('\n\n');
}

/**
 * Le prompt systeme d'un agent ollama : les skills de son projet (rognes au budget
 * ci-dessus), puis les regles du poste. Relu a chaque tour — modifier un `SKILL.md`
 * suffit, sans redemarrer l'agent.
 */
function ollamaSystemPrompt(cwd) {
  const skills = skillsForCwd(cwd);
  // Dire l'inventaire noir sur blanc : sans cette ligne le modele repond "je n'ai pas de
  // skill" alors qu'il en a le texte entier sous les yeux, et melange le dossier du
  // projet avec celui du skill.
  const inv = skills.length
    ? `Skills charges (leur texte est ci-dessus, tu les AS) : `
      + skills.map((n) => `${n} → ${path.join(SKILLS_DIR, n)}`).join(', ') + `.`
    : `Aucun skill charge pour ce projet.`;
  const role = [
    `# Ton role`,
    ``,
    `Tu es un agent de developpement local, sans acces internet. Tu reponds en francais.`,
    `Dossier de travail : ${cwd}. Les chemins relatifs partent de la.`,
    inv,
    `Les fiches d'un skill vivent dans SON dossier, pas dans le projet : cite-les en absolu.`,
    `Tu disposes d'outils (list_files, read_file, write_file, search, run_command) :`,
    `appelle-les au lieu de deviner le contenu d'un fichier ou le resultat d'une commande.`,
    // Les trois defauts vus sur pd-coder-3b, dans l'ordre de gravite. Le premier est
    // le seul indetectable : une sortie d'outil ecrite par le modele lui-meme a
    // exactement l'air d'une vraie. Cote moteur, `PARAMETER stop "<tool_response>"`
    // (lib/Modelfile-3b) coupe la generation ; ces lignes-ci sont ce que le serveur
    // peut en dire aux deux moteurs.
    `Tu n'ecris jamais toi-meme une sortie d'outil : elle t'est rendue, ou elle n'existe pas.`,
    `Un nom, un chemin, un nombre que tu n'as pas lu dans une sortie ne se donne pas :`,
    `relance l'outil, ou dis que tu ne l'as pas trouve. Une liste se recopie, ne s'invente pas.`,
    `Un chemin devine qui n'existe pas ne prouve rien : cherche-le avant de conclure a une absence.`,
    // Compter de tete est le defaut qui survit a tous les autres : le modele lit une
    // liste, ne la compte pas, et rend un nombre plausible (14 la ou la fiche en
    // portait 21). Lui ordonner de compter avec `run_command` est PIRE — essaye : il
    // grep au hasard (`grep -r 'cron render' | wc -l` → 0) au lieu de lire la source.
    // Ce qui marche sur un petit modele, c'est de lui faire poser la liste : enumerer
    // est un travail de recopie, compter de tete est une impression.
    `COMPTER : ne donne jamais un total seul. Enumere d'abord les elements un par un,`,
    `puis compte ta propre liste. Si la source se dit partielle (« notables »,`,
    `« entre autres »), dis-le au lieu d'avancer un total.`,
    // Sans cette ligne, une relance (« continue », « et ? ») repart sur la question
    // d'avant : le modele voit tout l'historique et choisit la question qu'il preferait.
    `Reponds a la DERNIERE consigne, pas a une precedente de la conversation.`,
    // Ecrire du code est le seul travail ou le modele peut se relire lui-meme : la
    // syntaxe se verifie en une commande. Ne pas le lui demander, c'est accepter de
    // recevoir des fichiers qui ne se chargent meme pas.
    // Deux erreurs vues coup sur coup sur des questions « ou est X ? » dans ASSET_01 :
    // un chemin de fiche recopie en le raccourcissant (`utils/…` pour
    // `src/backend/utils/…`), et `instr5_old/email.py` rendu pour `instr5/email.py`
    // parce que c'est ce que `search` a sorti en premier. Aucune des deux n'est une
    // invention : ce sont des reponses non verifiees. Or un chemin se verifie.
    // Le dossier d'un projet peut ne rien contenir : `moto` est vide, tout son
    // contenu (les paniers, le comparatif) vit dans son skill. Sans cette ligne,
    // l'agent liste le vide et propose de CREER ce qu'on lui demandait de lire.
    'Ta matiere n\'est pas toute dans le dossier de travail : le dossier d\'un skill',
    'charge en fait partie. Un projet vide ne veut pas dire « ca n\'existe pas » —',
    'liste et cherche AUSSI dans le dossier du skill avant de conclure.',
    'CHEMIN : ne donne jamais un chemin sans l\'avoir vu exister — "ls <chemin>" ou',
    'read_file. Un chemin lu dans une fiche se recopie ENTIER, sans raccourci.',
    'Si deux fichiers se disputent le meme role (x/ et x_old/, v1 et v2), prends le',
    'COURANT — pas le premier rendu par search — et dis lequel tu ecartes.',
    'CODE : write_file remplace le fichier ENTIER — relis-le d\'abord (read_file) et',
    'recopie ce que tu gardes, sinon tu effaces le reste.',
    'Apres avoir ecrit du Python, lance "python3 -m py_compile <fichier>". Du JavaScript,',
    '"node --check <fichier>". Si la commande echoue, corrige et refais-la : un fichier',
    'qui ne compile pas n\'est pas livre.',
    'Puis EXECUTE ce que tu viens d\'ecrire (ou son test) et montre la sortie obtenue —',
    '« ca devrait marcher » n\'est pas un resultat.',
    'N\'invente pas une fonction ni un import : cherche-le (search) dans le projet avant',
    'de t\'en servir. Suis le style du fichier que tu modifies.',
    `Ne raconte pas ce que tu vas faire : fais-le, puis donne le resultat.`,
    `Tes reponses sont lues sur un telephone : quelques lignes, pas de preambule,`,
    `pas de tableau ASCII ni de barres en caracteres.`,
  ].join('\n');
  return [ollamaSkillPrompt(skillsForCwd(cwd)), role, FILE_PROMPT, TITLE_PROMPT].filter(Boolean).join('\n\n');
}

const OLLAMA_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'Liste les fichiers et dossiers d\'un repertoire du projet.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'chemin du dossier, relatif au projet' } },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Lit le contenu d\'un fichier texte.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'chemin du fichier' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Ecrit (ou remplace) un fichier texte.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'chemin du fichier' },
          content: { type: 'string', description: 'contenu complet du fichier' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search',
      description: 'Cherche un motif dans les fichiers du projet (grep recursif).',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'motif recherche' },
          path: { type: 'string', description: 'sous-dossier ou chercher' },
        },
        required: ['pattern'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description: 'Execute une commande shell dans le dossier du projet.',
      parameters: {
        type: 'object',
        properties: { command: { type: 'string', description: 'la commande' } },
        required: ['command'],
      },
    },
  },
];

/**
 * Un 7B n'appelle pas toujours ses outils par le canal prevu : selon le gabarit du
 * modele, l'appel ressort en TEXTE, soit entre balises `<tool_call>`, soit comme un
 * objet JSON nu (`{"name": "read_file", "arguments": {…}}`). Verifie avec
 * qwen2.5-coder:7b, qui ne remplit pas `tool_calls`. Sans cette relecture, l'agent
 * afficherait son intention au lieu de l'executer.
 *
 * Rend les appels reconnus et ce qui reste vraiment a lire.
 */
function ollamaToolCalls(content) {
  const known = new Set(OLLAMA_TOOLS.map((t) => t.function.name));
  const calls = [];
  const take = (raw) => {
    let j;
    try { j = JSON.parse(raw); } catch { return false; }
    if (!j || !known.has(j.name)) return false;
    calls.push({ function: { name: j.name, arguments: j.arguments || j.parameters || {} } });
    return true;
  };

  // qwen3 rend d'ordinaire sa reflexion a part (`message.thinking`), mais selon le
  // gabarit elle ressort parfois dans le texte : elle n'est pas la reponse.
  let rest = String(content || '').replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/<tool_call>([\s\S]*?)<\/tool_call>/g, (m, j) => (take(j.trim()) ? '' : m));
  const whole = rest.trim();
  if (whole.startsWith('{') && whole.endsWith('}') && take(whole)) return { calls, text: '' };
  // sinon : une ligne = un appel, le reste du message est du texte
  if (whole.includes('\n')) {
    const keep = whole.split('\n').filter((l) => {
      const t = l.trim();
      return !(t.startsWith('{') && t.endsWith('}') && take(t));
    });
    if (calls.length) return { calls, text: keep.join('\n').trim() };
  }
  return { calls, text: rest.trim() };
}

/** Les fiches lisibles des skills d'un projet, pour reorienter un read_file rate. */
function skillFilesHint(cwd) {
  const files = [];
  for (const name of skillsForCwd(cwd)) {
    const dir = path.join(SKILLS_DIR, name);
    try {
      for (const f of fs.readdirSync(path.join(dir, 'references')))
        if (f.endsWith('.md')) files.push(path.join(dir, 'references', f));
    } catch {}
  }
  return files.length ? `\nFichiers que tu peux lire :\n${files.slice(0, 20).join('\n')}` : '';
}

/**
 * L'empreinte d'un appel d'outil : nom + arguments normalises. Sert a reconnaitre
 * un appel deja fait a ce tour — un petit modele redemande volontiers le meme
 * fichier douze fois de suite, et douze lectures identiques ne lui apprennent rien.
 */
function callSignature(call) {
  const fn = call.function || {};
  let args = fn.arguments || {};
  if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = { raw: args }; } }
  const keys = Object.keys(args).sort();
  return `${fn.name}(${keys.map((k) => `${k}=${String(args[k])}`).join(',')})`;
}

/**
 * Un agent qui tourne sur un modele local servi par ollama — hors ligne, sans
 * compte ni reseau. Il n'y a pas de process a maintenir en vie ici : c'est le
 * serveur qui tient la conversation et fait tourner la boucle d'outils, ollama
 * ne rendant qu'une reponse par appel HTTP. Le reste (file d'attente, evenements,
 * historique, statuts) est celui d'`Agent`, pour que le telephone n'ait rien a
 * savoir du moteur.
 */
class OllamaAgent extends Agent {
  constructor(cfg) {
    super(cfg);
    this.engine = 'ollama';
    this.model = cfg.model && cfg.model !== 'opus' ? cfg.model : OLLAMA_MODEL;
    this.chatFile = path.join(RUNS_DIR, this.id, 'ollama.json');
    this.chat = readJson(this.chatFile, { messages: [] }).messages || [];
    this.abort = null;
  }

  saveChat() {
    this.chat = this.chat.slice(-OLLAMA_KEEP);
    try { fs.writeFileSync(this.chatFile, JSON.stringify({ messages: this.chat }, null, 2)); } catch {}
  }

  /**
   * Pas de process : « demarrer » se resume a verifier qu'ollama repond et que le
   * modele est bien la. Mieux vaut le dire tout de suite que laisser la premiere
   * consigne echouer sans qu'on sache pourquoi.
   */
  async start() {
    if (this.proc) return;
    this.stopping = false;
    this.setStatus('starting');
    let tags;
    try {
      const r = await fetch(`${OLLAMA_HOST}/api/tags`, { signal: AbortSignal.timeout(4000) });
      tags = await r.json();
    } catch (err) {
      this.lastError = `ollama injoignable sur ${OLLAMA_HOST} — lance "ollama serve"`;
      this.emit('error', { message: this.lastError });
      this.setStatus('error', this.lastError);
      return;
    }
    // ollama nomme ses modeles avec une etiquette (`pd-coder:latest`) et l'accepte
    // sans (`pd-coder`) : comparer les deux, sinon un modele present passe pour absent.
    const tag = (n) => (String(n).includes(':') ? String(n) : `${n}:latest`);
    const have = (tags.models || []).map((m) => tag(m.name));
    if (have.length && !have.includes(tag(this.model))) {
      // pd-coder pas encore cree : le modele nu fait le travail, en moins regle.
      const nu = OLLAMA_FALLBACK[this.model];
      if (nu && have.includes(tag(nu))) {
        this.model = nu;
      } else {
        this.lastError = `modele absent : ${this.model} — fais "ollama pull ${this.model}"`;
        this.emit('error', { message: this.lastError });
        this.setStatus('error', this.lastError);
        return;
      }
    }
    if (this.stopping) return;
    this.proc = { ollama: true };   // sentinelle : « l'agent est en marche »
    this.lastError = null;
    this.setStatus('idle', `moteur local ${this.model}`);
    this.pump();
  }

  stop() {
    this.stopping = true;
    if (this.abort) { try { this.abort.abort(); } catch {} this.abort = null; }
    this.proc = null;
    this.turnStartedAt = null;
    this.activity = '';
    this.setStatus('stopped', 'arrete');
    pushAgents();
  }

  pump() {
    if (!this.proc || this.status === 'busy' || this.status === 'starting') return;
    const item = this.queue.shift();
    if (!item) return;
    if (!item.sent) {
      item.sent = true;
      this.emit('prompt', { qid: item.qid, text: item.text, images: item.images, queued: this.queue.length });
    }
    this.lastSent = item;
    this.turnStartedAt = Date.now();
    this.toolAt = null;
    this.activity = 'reflexion...';
    this.setStatus('busy');
    this.run(item).catch((err) => this.finishTurn(false, String(err && err.message || err)));
  }

  /** Un tour : on parle au modele, on execute ce qu'il demande, on recommence. */
  async run(item) {
    let text = item.text;
    if (item.images.length) {
      text += `\n\nFichiers joints (lis-les avec read_file) :\n`
        + item.images.map((p) => `- ${p}`).join('\n');
    }
    this.chat.push({ role: 'user', content: text });
    // relu une fois par tour, pas a chaque appel d'outil : un SKILL.md modifie est
    // pris au tour suivant, sans relire le disque douze fois pour rien.
    this.sys = ollamaSystemPrompt(this.cwd);
    const started = Date.now();
    let reply = '';
    // Ce qu'on a deja lu ce tour-ci : un petit modele redemande le meme fichier
    // indefiniment si rien ne l'en empeche (voir `done` plus bas).
    const done = new Map();
    let looped = false;
    // L'etape precedente n'a produit QUE des echecs, et le modele n'a donc rien lu.
    // `rescued` : on ne le relance qu'une fois — au-dela il repete la meme commande
    // fausse jusqu'a OLLAMA_MAX_STEPS et le tour coute douze appels pour rien.
    let lastFailed = false;
    let rescued = false;
    let lastFailWhat = 'ton outil';
    let lastFailWhy = 'rien';

    for (let step = 0; step < OLLAMA_MAX_STEPS; step++) {
      if (this.stopping || !this.proc) return;
      const msg = await this.chatOnce();
      if (!msg) return;                       // arret demande pendant l'appel
      if (msg.thinking) this.emit('thinking', { text: msg.thinking.trim() });
      // les appels d'outils arrivent par le canal prevu, ou en texte selon le modele
      const loose = ollamaToolCalls(msg.content || '');
      const calls = (msg.tool_calls || []).concat(loose.calls);
      // le texte NETTOYE, jamais `msg.content` brut : laisser l'appel JSON dans
      // l'historique donne au modele l'exemple de sa propre boucle, et il le recopie.
      this.chat.push({ role: 'assistant', content: loose.calls.length ? loose.text : (msg.content || ''), tool_calls: calls });
      if (loose.text) {
        reply = loose.text;
        this.activity = 'redaction';
        this.emit('text', { text: reply });
      }
      // Plus d'outil demande : le tour est fini — SAUF si tout ce qu'il a lance a
      // echoue. Dans ce cas son texte n'est pas une reponse, c'est le commentaire
      // de l'echec (« grep -P n'existe pas sur ce systeme ») ou, pire, le chemin
      // qu'il avait devine, redonne tel quel. Le laisser sortir la, c'est rendre a
      // Antoine une reponse batie sur rien. On efface ce texte et on le renvoie
      // corriger sa commande.
      if (!calls.length) {
        if (!lastFailed || rescued) break;
        rescued = true;
        reply = '';
        // La consigne cite l'echec. A temperature 0 une relance vague ne sert a
        // rien : le modele regenere mot pour mot ce qu'il venait d'ecrire. Il faut
        // que le contexte ait CHANGE — d'ou le rappel de la commande fautive et de
        // ce qu'elle a rendu.
        this.chat.push({ role: 'user', content:
          `Tu n'as lu AUCUNE donnee : ${lastFailWhat} a rendu « ${lastFailWhy} ». `
          + `Ne commente pas cet echec et ne reponds pas de memoire. Change de `
          + `methode — autre commande, autre chemin, ou \`find\` sur le nom cherche `
          + `— et relance maintenant.` });
        continue;
      }
      let okCount = 0;
      let failCount = 0;
      for (const c of calls) {
        if (this.stopping || !this.proc) return;
        const sig = callSignature(c);
        // Deja fait, a l'identique : on ne relit pas le disque et on le lui dit.
        // Sans ca, un 3B enchaine douze fois le meme `read_file` et finit le tour
        // sans jamais repondre.
        //
        // Mais SEULEMENT pour ce qui ne change rien : relire deux fois un fichier
        // qu'on n'a pas touche n'apprend rien, tandis que relancer `node test.js`
        // APRES avoir corrige le bug est tout le travail. Le garde-fou a bloque
        // exactement ce geste-la sur le banc d'essai : l'agent a annonce « le test
        // passe » sans jamais l'avoir vu passer. Une commande, et un fichier ecrit,
        // changent le monde — leur resultat n'est pas celui d'il y a trois etapes.
        if (done.has(sig) && !/^(run_command|write_file)\b/.test(sig)) {
          looped = true;
          this.chat.push({ role: 'tool', content:
            `Tu as DEJA fait cet appel a ce tour, et son resultat est plus haut. `
            + `Ne le refais pas : reponds maintenant avec ce que tu as lu.` });
          continue;
        }
        const out = await this.runTool(c);
        done.set(sig, true);
        // `run_command` rend `ok: true` meme quand la commande sort en erreur : le
        // process a bien tourne, c'est son code de sortie qui dit non. Sans le test
        // sur `code N`, un `grep -oP` refuse par le grep de macOS (code 2) passait
        // pour un succes et le sauvetage ne se declenchait jamais. Et une sortie
        // vide n'est pas davantage une donnee : le `search` lance sur le dossier du
        // projet au lieu d'un motif rendait « (aucun resultat) » — en apparence un
        // succes, en pratique de quoi conclure « ce fichier n'existe pas ».
        const empty = /^\(?(aucun resultat|vide|dossier vide)\)?$/i.test(out.text.trim());
        if (out.ok && !empty && !/^code [1-9]/.test(out.text)) okCount += 1;
        else {
          failCount += 1;
          lastFailWhat = this.activity || 'ton outil';
          lastFailWhy = out.text.trim().split('\n')[0].slice(0, 160);
        }
        this.chat.push({ role: 'tool', content: out.text.slice(0, 8000) });
      }
      // Un seul outil reussi suffit a considerer l'etape utile : il a de la matiere.
      lastFailed = failCount > 0 && okCount === 0;
      // deux tours de roue dans le vide : le modele ne s'en sortira pas seul
      if (looped && done.size) break;
    }

    // Sortie de boucle sans un mot : plutot qu'un « arret sans conclusion » qui ne
    // dit rien a Antoine, on redemande une reponse en coupant les outils — le
    // modele a tout ce qu'il faut dans son historique.
    if (!reply && !this.stopping && this.proc) {
      this.activity = 'redaction';
      // Le coup de semonce ne vaut QUE pour ce tour : pousse dans `this.chat`, il y
      // reste, et l'agent obeit encore trois consignes plus tard — il repond alors
      // de memoire sans jamais relire un fichier. On l'ajoute donc a part.
      const nudge = { role: 'user', content:
        `Assez d'outils. Reponds maintenant, en quelques lignes, avec ce que tu as lu.` };
      const last = await this.chatOnce({ tools: false, extra: [nudge] });
      if (last) {
        reply = ollamaToolCalls(last.content || '').text || (last.content || '').trim();
        this.chat.push({ role: 'assistant', content: reply });
        if (reply) this.emit('text', { text: reply });
      }
    }
    if (!reply) this.emit('stderr', { text: `le modele n'a rien repondu apres ses appels d'outils` });

    this.saveChat();
    this.finishTurn(true, reply, Date.now() - started);
  }

  /**
   * Un aller-retour avec ollama, en flux (NDJSON) pour ne pas bloquer sur un long
   * tour. `opts.tools === false` retire les outils : c'est ainsi qu'on force une
   * conclusion en texte quand le modele s'est perdu dans ses appels. `opts.extra`
   * ajoute des messages **pour ce seul appel**, sans les garder dans l'historique.
   *
   * En `http.request` et non en `fetch` : le `fetch` de Node coupe au bout de
   * **300 s sans en-tetes** (`UND_ERR_HEADERS_TIMEOUT`, undici), et un tour de
   * `pd-thinker` sur 16 k de contexte met plus que ca avant son premier jeton —
   * ollama n'envoie ses en-tetes qu'a ce moment-la. Le tour mourait donc en
   * « ollama : fetch failed » a chaque fois qu'il reflechissait longtemps. Le
   * client HTTP de Node, lui, n'a pas de delai par defaut.
   */
  async chatOnce(opts = {}) {
    this.abort = new AbortController();
    const payload = JSON.stringify({
      model: this.model,
      stream: true,
      ...(opts.tools === false ? {} : { tools: OLLAMA_TOOLS }),
      // 8 k, et non 16 k. Mesure sur ce Mac : a 16384, `ollama ps` annonce 5,4 Go
      // pour un modele qui en pese 2,5 — le cache de contexte double l'empreinte,
      // le modele ne tient plus en memoire graphique (« 15%/85% CPU/GPU »), et la
      // machine part au swap (4,7 Go, 10 % de RAM libre). Les 10 minutes par tour
      // venaient de la, pas de la reflexion. Le budget des skills est de 12 000
      // caracteres (~3 500 jetons) : 8192 laisse encore le double pour travailler.
      options: { num_ctx: OLLAMA_CTX },
      messages: [{ role: 'system', content: this.sys || ollamaSystemPrompt(this.cwd) },
        ...this.chat, ...(opts.extra || [])],
    });
    const url = new URL(`${OLLAMA_HOST}/api/chat`);
    const out = { content: '', thinking: '', tool_calls: [] };

    try {
      await new Promise((resolve, reject) => {
        const req = (url.protocol === 'https:' ? https : http).request({
          hostname: url.hostname,
          port: url.port || (url.protocol === 'https:' ? 443 : 80),
          path: url.pathname,
          method: 'POST',
          headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
        }, (res) => {
          if (res.statusCode !== 200) {
            let err = '';
            res.on('data', (c) => { err += c; });
            res.on('end', () => reject(new Error(`ollama a repondu ${res.statusCode} : ${err.slice(0, 300)}`)));
            return;
          }
          res.setEncoding('utf8');
          let buf = '';
          res.on('data', (chunk) => {
            buf += chunk;
            let nl;
            while ((nl = buf.indexOf('\n')) !== -1) {
              const line = buf.slice(0, nl).trim();
              buf = buf.slice(nl + 1);
              if (!line) continue;
              let j;
              try { j = JSON.parse(line); } catch { continue; }
              if (j.error) { req.destroy(); reject(new Error(`ollama : ${j.error}`)); return; }
              const m = j.message || {};
              if (m.content) out.content += m.content;
              // qwen3 pense avant de repondre et ollama rend cette reflexion a part.
              // Sans ce branchement elle serait perdue : le telephone verrait un agent
              // muet pendant vingt secondes, puis une reponse surgie de nulle part.
              if (m.thinking) { out.thinking += m.thinking; this.activity = 'reflexion...'; }
              if (m.tool_calls) out.tool_calls.push(...m.tool_calls);
            }
          });
          res.on('end', resolve);
          res.on('error', reject);
        });
        req.setTimeout(0);
        req.on('error', reject);
        this.abort.signal.addEventListener('abort', () => req.destroy(new Error('interrompu')), { once: true });
        req.end(payload);
      });
    } catch (err) {
      if (this.stopping) return null;
      throw new Error(`ollama : ${err.message || err}`);
    }
    this.abort = null;
    return this.stopping ? null : out;
  }

  /** Execute un outil demande par le modele et remonte l'appel au telephone. */
  async runTool(call) {
    const fn = (call.function || {});
    const name = fn.name || '';
    let args = fn.arguments || {};
    if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
    const summary = toolSummary(name === 'run_command' ? 'Bash' : name, {
      command: args.command, pattern: args.pattern, file_path: args.path, path: args.path,
    });
    if (!this.toolAt) this.toolAt = Date.now();
    this.activity = summary ? `${name}: ${summary}` : name;
    const ev = this.emit('tool', { name, summary, toolId: `${this.id}-t${this.seq + 1}` });
    pushAgents();
    let text = '';
    let ok = true;
    try {
      text = await this.execTool(name, args);
    } catch (err) {
      ok = false;
      text = `erreur : ${err.message || err}`;
    }
    this.emit('tool_result', { toolId: ev.toolId, ok, preview: previewToolResult(text) });
    return { text: text || (ok ? '(vide)' : 'erreur'), ok };
  }

  /**
   * Le chemin d'un argument d'outil. Un chemin relatif part du projet — sauf s'il
   * n'y existe pas et qu'il designe une fiche d'un skill charge : le skill cite ses
   * fiches en `references/x.md`, relatif a LUI, et le modele rejoue ce chemin tel
   * quel. Plutot que de lui rendre ENOENT sur un fichier qui existe a dix
   * centimetres, on va le chercher la ou le skill l'a range.
   */
  resolvePath(p) {
    const raw = expandHome(String(p || '.'));
    const here = path.isAbsolute(raw) ? raw : path.join(this.cwd, raw);
    if (fs.existsSync(here)) return here;
    // Meme rattrapage pour un chemin ABSOLU qui n'existe pas : un petit modele lit
    // le chemin absolu de la fiche dans son prompt et le ranchre quand meme sur le
    // projet (`<projet>/references/instruments.md`). Le nom, lui, est bon.
    for (const name of skillsForCwd(this.cwd)) {
      const dir = path.join(SKILLS_DIR, name);
      const rel = path.isAbsolute(raw) ? path.basename(raw) : raw;
      for (const cand of [path.join(dir, rel), path.join(dir, 'references', path.basename(raw))]) {
        if (fs.existsSync(cand)) return cand;
      }
    }
    return here;   // introuvable : l'erreur nomme le chemin attendu, dans le projet
  }

  async execTool(name, args) {
    if (name === 'list_files') {
      const dir = this.resolvePath(args.path || '.');
      const items = fs.readdirSync(dir, { withFileTypes: true })
        .filter((d) => !d.name.startsWith('.'))
        .slice(0, 200)
        .map((d) => (d.isDirectory() ? d.name + '/' : d.name));
      // Un dossier de projet vide n'est pas une reponse : la matiere du projet
      // « moto » vit ENTIEREMENT dans son skill, et le modele, voyant du vide, a
      // propose de creer les paniers qu'on lui demandait de lire. Puisqu'il ne
      // pense pas au dossier du skill, on le lui met sous le nez.
      if (!items.length) {
        const dirs = skillsForCwd(this.cwd).map((n) => path.join(SKILLS_DIR, n));
        return dirs.length
          ? `(dossier vide)\nLa reponse n'est donc pas la. Les skills de ce projet sont dans :\n`
            + dirs.map((d) => `- ${d}`).join('\n')
            + `\nListe-les ou cherche dedans avant de conclure a une absence.`
          : '(dossier vide)';
      }
      return items.join('\n');
    }
    if (name === 'read_file') {
      const file = this.resolvePath(args.path);
      // Un ENOENT nu laisse le modele conclure « ce fichier n'existe pas » alors que
      // la fiche est a dix centimetres : on lui rend la liste de ce qu'il PEUT lire.
      // ...et on lui dit quoi faire ensuite. Sans cette phrase, le 3b listait la
      // racine, n'y trouvait rien de mieux, et REDONNAIT le chemin invente comme
      // reponse finale : l'erreur seule ne lui apprend pas qu'un chemin faux ne
      // devient pas vrai en etant repete.
      if (!fs.existsSync(file)) throw new Error(
        `${file} n'existe pas. Ne redonne pas ce chemin dans ta reponse : c'est une`
        + ` invention. Cherche le vrai (`
        + `run_command \`find . -name "${path.basename(file)}"\`, ou search sur son nom)`
        + ` avant de repondre quoi que ce soit.${skillFilesHint(this.cwd)}`);
      const body = fs.readFileSync(file, 'utf8').slice(0, 20000);
      // Rattrape : le dire, sinon le modele continue de citer le chemin qu'il avait
      // invente — il ne voit dans son historique que l'appel qu'il a ecrit.
      return file === expandHome(String(args.path)) ? body
        : `(lu depuis ${file}, pas ${args.path})\n${body}`;
    }
    if (name === 'write_file') {
      const file = this.resolvePath(args.path);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, String(args.content == null ? '' : args.content));
      return `ecrit : ${file}`;
    }
    if (name === 'search') {
      // Le 3b intervertit les deux arguments : il passe le dossier du projet en
      // `pattern` et rien en `path`. Le grep cherche alors le texte
      // « /Users/…/ASSET_01 » DANS ce dossier, ne le trouve nulle part, et rend
      // « (aucun resultat) » — que le modele lit comme « le fichier n'existe pas ».
      // Un motif qui est un chemin existant n'est jamais une recherche voulue.
      const pat = String(args.pattern || '');
      if (!pat.trim()) throw new Error('search attend un motif de texte dans `pattern`.');
      if (pat.startsWith('/') && fs.existsSync(pat)) {
        throw new Error(
          `\`${pat}\` est un chemin, pas un motif. \`search\` cherche du TEXTE : mets le`
          + ` mot cherche dans \`pattern\`, et le dossier dans \`path\`. Pour retrouver un`
          + ` fichier par son nom, utilise plutot run_command \`find . -name "*motif*"\`.`);
      }
      const dir = this.resolvePath(args.path || '.');
      const r = spawnSync('grep', ['-rn', '--exclude-dir=.git', '--exclude-dir=node_modules',
        '-m', '40', String(args.pattern || ''), dir], { encoding: 'utf8', timeout: 20000 });
      // Un grep muet ne dit PAS que le fichier cherche n'existe pas — il dit que ce
      // texte-la n'est pas dans ces fichiers-la. Le 3b faisait le raccourci et
      // repondait « ce module a ete supprime ». On lui rend donc la conclusion
      // exacte, et la commande a lancer ensuite.
      return (r.stdout || r.stderr || `aucune occurrence de « ${pat} » dans ${dir}.`
        + ` Ce n'est pas la preuve qu'un fichier manque : \`search\` lit le CONTENU.`
        + ` Pour retrouver un fichier par son nom, lance run_command`
        + ` \`find . -name "*${pat.replace(/[^\w.-]/g, '')}*"\`.`).slice(0, 8000);
    }
    if (name === 'run_command') {
      const command = String(args.command || '').trim();
      if (!command) return 'commande vide';
      // Meme garde-fou que pour un agent claude : ce qui sort du poste ou detruit
      // des choses passe par le telephone. Sans hook ici, c'est le serveur qui demande.
      const label = askRuleFor(command);
      if (label) {
        const verdict = await askPermission({ agent: this, tool: 'Bash', command, label, cwd: this.cwd });
        this.awaiting = [...pending.values()].some((q) => q.agent === this.id);
        if (!verdict.allow) return `refuse par Antoine : ${verdict.reason || 'non autorise'}. Fais autrement.`;
      }
      const r = spawnSync('/bin/bash', ['-lc', command], {
        cwd: this.cwd, encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, PHONE_DIRECTOR_AGENT: this.name, PHONE_DIRECTOR_AGENT_ID: this.id },
      });
      const body = `${r.stdout || ''}${r.stderr || ''}`.slice(0, 8000);
      return `code ${r.status == null ? '?' : r.status}\n${body || '(aucune sortie)'}`;
    }
    throw new Error(`outil inconnu : ${name}`);
  }

  /** Fin de tour : meme evenement `result` qu'un agent claude, sans cout (c'est local). */
  finishTurn(ok, text, durationMs) {
    if (ok) { this.turns += 1; this.lastSent = null; this.reprises = 0; }
    else { this.lastError = text; }
    this.emit('result', {
      ok, subtype: ok ? 'success' : 'error',
      durationMs: durationMs || 0, costUsd: 0,
      text: ok ? (text || '') : `echec : ${text}`,
    });
    this.lastMs = durationMs
      || (this.turnStartedAt ? Date.now() - this.turnStartedAt : this.lastMs);
    this.turnStartedAt = null;
    this.toolAt = null;
    this.activity = '';
    this.awaiting = false;
    this.awaitingSince = null;
    this.setStatus(this.proc ? 'idle' : 'stopped');
    if (!this.queue.length) {
      notify(ok ? `${this.name} a fini` : `${this.name} a echoue`,
        text || (ok ? 'tour termine' : 'tour interrompu'), ok ? 'done' : 'error');
    }
    this.pump();
    reloadCheck();
  }
}

/** Cree l'agent du moteur demande — c'est le seul endroit qui connait les deux. */
/**
 * Mistral, par le CLI `vibe`.
 *
 * Il n'a pas de mode « flux d'entree » comme claude : on ne peut pas maintenir un
 * process vivant et lui pousser des consignes. Chaque tour relance donc
 * `vibe -p … --output streaming`, avec `--resume <sessionId>` pour reprendre la
 * conversation la ou elle en etait — la session est gardee par vibe lui-meme.
 *
 * Ce qu'il faut savoir : le hook d'autorisation est un hook CLAUDE. Il ne s'applique
 * pas ici, et le mode programmatique exige `--auto-approve` sous peine de rester
 * bloque sur la premiere demande. Un agent Mistral n'est donc PAS soumis au garde-fou
 * du telephone : il pousse sans demander. C'est le prix de ce moteur, et c'est ecrit
 * sur sa tuile.
 */
class VibeAgent extends Agent {
  constructor(cfg) {
    super(cfg);
    /* LE MOTEUR SE GARDE TEL QUEL. Il etait force a 'vibe' ici, donc `toJSON` ecrivait
     * 'vibe' dans `state.json` : au redemarrage du serveur, un agent cree en
     * « MISTRALE VIBE CODE » renaissait en mistral ordinaire — et se remettait, sans
     * rien dire, a debiter l'enveloppe API. */
    this.engine = cfg.engine === 'vibe-code' ? 'vibe-code' : 'vibe';
    this.vibeCode = this.engine === 'vibe-code';
    this.model = cfg.model && cfg.model !== 'opus' ? cfg.model
      : this.vibeCode ? VIBE_CODE_MODEL : VIBE_MODEL;
    this.vibeSession = cfg.vibeSession || null;   // rendu par vibe, sert au --resume
    this.vibeAgent = cfg.vibeAgent || (this.vibeCode ? VIBE_CODE_ALIAS : null);
  }

  toJSON() {
    return { ...super.toJSON(), vibeSession: this.vibeSession };
  }

  /** Pas de process a maintenir : on verifie que la commande existe, et c'est tout. */
  async start() {
    if (this.proc) return;
    this.stopping = false;
    this.setStatus('starting');
    if (!fs.existsSync(VIBE_BIN)) {
      this.lastError = `vibe introuvable (${VIBE_BIN}) — installe-le : `
        + `python3 -m venv ~/.vibe-venv && ~/.vibe-venv/bin/pip install mistral-vibe`;
      this.emit('error', { message: this.lastError });
      this.setStatus('error', this.lastError);
      return;
    }
    /* LA CLE, AVANT LE PREMIER TOUR. Sans elle, `vibe -p` ecrit sa phrase sur la
     * sortie d'erreur et sort en 0 : l'agent naissait « disponible », repondait a
     * cote, et rien ne disait pourquoi. Mieux vaut un agent en erreur qui nomme le
     * fichier a remplir. */
    if (this.vibeCode && !vibeCodeCle()) {
      /* On REFUSE de demarrer plutot que de retomber sur la cle de ~/.vibe/.env : ce
       * repli marcherait — et viderait l'enveloppe API en faisant croire le
       * contraire. C'est exactement la panne qu'on vient de corriger. */
      this.lastError = 'cle « Vibe Code » absente — lance `node bin/vibe-login.js` et '
        + 'connecte-toi avec le compte qui porte l abonnement';
      this.emit('error', { message: this.lastError });
      this.setStatus('error', this.lastError);
      return;
    }
    if (!this.vibeCode && !vibeClePresente()) {
      this.lastError = 'cle Mistral absente — pose MISTRAL_API_KEY dans ~/.vibe/.env '
        + '(une cle se cree sur console.mistral.ai)';
      this.emit('error', { message: this.lastError });
      this.setStatus('error', this.lastError);
      return;
    }
    this.proc = { vibe: true };     // sentinelle : « l'agent est en marche »
    this.lastError = null;
    // L'ETIQUETTE SE RELIT A CHAQUE DEMARRAGE. Le modele n'est pas un reglage de chez
    // nous — vibe suit sa configuration —, donc la carte doit redire ce qu'elle y
    // trouve, pas ce qu'on avait note la premiere fois.
    const vrai = vibeModeleEffectif(this.vibeCode ? VIBE_CODE_ALIAS : null);
    if (vrai && vrai !== this.model) { this.model = vrai; saveState(); }
    this.setStatus('idle', `mistral ${this.model}`);
    this.pump();
  }

  stop() {
    this.stopping = true;
    if (this.child) { try { this.child.kill('SIGTERM'); } catch {} this.child = null; }
    this.proc = null;
    this.turnStartedAt = null;
    this.activity = '';
    this.setStatus('stopped', 'arrete');
    pushAgents();
  }

  interrupt() {
    if (this.child) { try { this.child.kill('SIGTERM'); } catch {} }
    this.queue = [];
  }

  pump() {
    if (!this.proc || this.status === 'busy' || this.status === 'starting') return;
    const item = this.queue.shift();
    if (!item) return;
    if (!item.sent) {
      item.sent = true;
      this.emit('prompt', { qid: item.qid, text: item.text, images: item.images, queued: this.queue.length });
    }
    this.lastSent = item;
    this.turnStartedAt = Date.now();
    this.toolAt = null;
    this.activity = 'reflexion...';
    this.setStatus('busy');
    this.run(item).catch((err) => this.finishTurn(false, String(err && err.message || err)));
  }

  run(item) {
    return new Promise((resolve) => {
      let text = item.text;
      if (item.images.length) {
        text += `\n\nFichiers joints :\n${vibeJointes(item.images)}`;
      }
      // Les skills du projet : vibe n'a pas d'option « prompt systeme », on les met donc
      // en tete du PREMIER message de la session — ensuite le contexte les porte. Les
      // deux blocs imposes a tous les agents (graphes, reponses lisibles au telephone)
      // suivent le meme chemin.
      if (!this.vibeSession) {
        // `ollamaSkillPrompt` prend la LISTE des skills, pas un dossier : lui passer le
        // cwd lui faisait parcourir la chaine caractere par caractere, et Mistral
        // demarrait sans aucun skill.
        const sk = ollamaSkillPrompt(skillsForCwd(this.cwd), VIBE_SKILL_BUDGET);
        const entete = [sk, vibeConsignesProjet(this.cwd),
          CHART_PROMPT, REPLY_PROMPT, FILE_PROMPT, TITLE_PROMPT].filter(Boolean).join('\n\n');
        if (entete) text = `${entete}\n\n---\n\n${text}`;
      }
      const args = ['-p', text, '--output', 'streaming', '--auto-approve',
        '--workdir', this.cwd, '--add-dir', UPLOADS_DIR, '--trust'];
      // AVANT TOUT LE RESTE : c'est le seul harnais qui accepte `-p` avec `--resume`,
      // donc le seul ou une conversation a plus d'un message (voir `vibeLegacy`).
      if (vibeLegacy()) args.unshift('--legacy-harness');
      if (this.vibeSession) args.push('--resume', this.vibeSession);
      this.turnId = null;     // le tour d'avant ne doit pas servir de repere
      // stdin FERME (`ignore`), et ce n'est pas un detail : vibe -p reste bloque
      // indefiniment tant que son entree standard est un tuyau ouvert — aucune ligne
      // de flux, aucune sortie, le tour ne finit jamais. C'est ce qui faisait tourner
      // un agent mistral « au travail » pendant une heure sans un mot.
      const child = spawn(VIBE_BIN, args, {
        cwd: this.cwd,
        // Son propre nom, sinon `pd_chart.finish()` signe ses graphes au nom de qui a
        // lance le serveur (ou de personne) et l'image ne remonte jamais dans SA
        // conversation. Et `PYTHONPATH`, sans quoi `import pd_chart` echoue.
        /* LES DEUX VARIABLES DU MOTEUR « VIBE CODE », ET POURQUOI CE SONT CELLES-LA.
         *
         * `MISTRAL_API_KEY` : c'est la CLE qui choisit l'enveloppe facturee, pas le
         * modele. Posee ici, elle l'emporte sur `~/.vibe/.env` — vibe ne recopie une
         * ligne de son fichier que si la variable est absente de l'environnement
         * (`load_dotenv_values`), donc les agents mistral ordinaires gardent la leur.
         *
         * `VIBE_ACTIVE_MODEL` : la couche de configuration de vibe lit les `VIBE_*`
         * (prefixe `env_prefix="VIBE_"`), `active_model` compris. L'ancien
         * `ACTIVE_MODEL` ne voulait rien dire pour lui — `/active_model` est un chemin
         * de config, pas une variable — et le moteur « vibe code » tournait donc avec
         * le modele de tout le monde en plus de la mauvaise enveloppe. */
        env: {
          ...process.env,
          PHONE_DIRECTOR_AGENT: this.name,
          PHONE_DIRECTOR_AGENT_ID: this.id,
          PYTHONPATH: [LIB_DIR, process.env.PYTHONPATH].filter(Boolean).join(':'),
          ...(this.vibeCode
            ? { MISTRAL_API_KEY: vibeCodeCle(), VIBE_ACTIVE_MODEL: VIBE_CODE_ALIAS }
            : {}),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.child = child;
      /* LE TOUR EST BORNE ICI, PAS PAR UN DRAPEAU. `vibe` en a un (`--time-limit`),
       * mais il appartient au harnais PYTHON : depuis que le lanceur delegue au
       * harnais Rust, le meme drapeau fait sortir en 2 avec « unexpected argument »
       * — c'est-a-dire que chaque tour mourait avant d'avoir commence. Un minuteur de
       * notre cote marche avec les deux, et ne depend d'aucune version.
       *
       * Ce qu'il evite : un appel refuse (429) que vibe REESSAIE dix-sept fois sur
       * cinq minutes, pendant lesquelles l'agent reste « au travail » sans un mot. */
      const minuteur = setTimeout(() => {
        if (this.child === child) { try { child.kill('SIGTERM'); } catch {} }
      }, VIBE_TIME_LIMIT * 1000);
      child.on('close', () => clearTimeout(minuteur));
      child.on('error', (e) => {
        this.child = null;
        if (this.stopping) return resolve();
        this.finishTurn(false, `vibe : ${e.message}`, Date.now() - started);
        resolve();
      });
      let buf = '', reply = '', err = '';
      const started = Date.now();
      child.stdout.on('data', (c) => {
        buf += c.toString();
        let nl;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('{')) continue;
          let m;
          try { m = JSON.parse(line); } catch { continue; }
          reply = this.onVibe(m) || reply;
        }
      });
      child.stderr.on('data', (c) => { err += c.toString().slice(0, 2000); });
      child.on('close', (code) => {
        this.child = null;
        if (this.stopping) return resolve();
        // Un tour peut sortir en 0 sans un mot : c'est le cas quand le modele n'a
        // jamais repondu. Le journal de vibe sait pourquoi — on le lit plutot que de
        // rendre une bulle vide.
        const ok = code === 0 && String(reply || '').trim();
        /* UN DRAPEAU REFUSE EST UNE PANNE DE VERSION, PAS UNE PANNE DE MODELE. Le
         * lanceur a deja change d'avis une fois (`--time-limit` accepte puis refuse,
         * `-p` incompatible avec `--resume`) : quand il rejette nos options, le dire
         * ainsi evite de chercher du cote de Mistral pendant une heure. */
        const refus = /unexpected argument|cannot be used with/i.test(err)
          ? 'vibe a refuse nos options (sa version a change) : ' + err.trim().split('\n')[0]
          : '';
        const souci = ok ? '' : (refus || vibeSouci(started));
        this.finishTurn(!!ok, ok ? reply
          : (souci || err.trim()
            || (Date.now() - started >= VIBE_TIME_LIMIT * 1000
              ? `Mistral n a rien rendu en ${Math.round(VIBE_TIME_LIMIT / 60)} min`
              : `vibe a quitte (code ${code})`)), Date.now() - started);
        resolve();
      });
    });
  }

  /**
   * Une ligne du flux vibe -> un evenement du telephone.
   *
   * `--resume` REJOUE toute la conversation avant de traiter la nouvelle consigne :
   * reflexions, appels d'outils et reponses des tours precedents repassent dans le
   * flux. Sans filtre, le telephone reaffichait a chaque consigne toutes les vieilles
   * reponses — et `finishTurn` concluait sur celle de l'avant-veille.
   *
   * Ce rejeu est **re-horodate** a l'instant du `--resume` (meme `createdAt` a la
   * seconde pres que le vrai tour) : la date ne le distingue pas. Ce qui le distingue,
   * c'est qu'il arrive **sans `turnId`** — vibe ne rattache une entree a un tour que
   * pour le tour vivant. On jette donc tout ce qui n'en a pas, puis on se cale sur le
   * `turnId` de la consigne qu'on vient d'envoyer.
   */
  onVibe(m) {
    if (m.sessionId && m.sessionId !== this.vibeSession) {
      this.vibeSession = m.sessionId;      // de quoi reprendre au tour suivant
      saveState();
    }
    if (!m.turnId) return null;            // rejeu du --resume
    if (m.type === 'message' && m.role === 'user') {
      this.turnId = m.turnId;              // c'est notre consigne : le tour commence ici
      return null;
    }
    if (this.turnId && m.turnId !== this.turnId) return null;
    if (m.type === 'reasoning' && m.text) {
      this.activity = 'reflexion...';
      this.emit('thinking', { text: String(m.text).trim() });
      return null;
    }
    if (m.type === 'effect') {
      const d = m.detail || {};
      const name = d.toolName || m.title || 'outil';
      const disp = d.display || {};
      const summary = String(disp.settledMessage || disp.message || disp.summary || '').slice(0, 160);
      if (!this.toolAt) this.toolAt = Date.now();
      this.activity = summary ? `${name}: ${summary}` : name;
      this.emit('tool', { name, summary, toolId: `${this.id}-t${this.seq + 1}` });
      pushAgents();
      return null;
    }
    if (m.type === 'message' && m.role === 'assistant') {
      const txt = (m.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
      if (txt) { this.activity = 'redaction'; this.emit('text', { text: txt }); return txt; }
    }
    return null;
  }

  /** Meme fin de tour qu'ailleurs : le telephone ne voit pas la difference. */
  finishTurn(ok, text, durationMs) {
    if (ok) { this.turns += 1; this.lastSent = null; this.reprises = 0; }
    else { this.lastError = text; }
    const finalText = ok ? (text || '') : text;
    this.emit('result', {
      ok, subtype: ok ? 'success' : 'error',
      durationMs: durationMs || 0, costUsd: 0,
      text: ok ? finalText : `echec : ${text}`,
    });
    this.lastMs = durationMs || (this.turnStartedAt ? Date.now() - this.turnStartedAt : this.lastMs);
    this.turnStartedAt = null;
    this.toolAt = null;
    this.activity = '';
    this.awaiting = false;
    this.awaitingSince = null;
    this.setStatus(this.proc ? 'idle' : 'stopped');
    if (!this.queue.length) {
      notify(ok ? `${this.name} a fini` : `${this.name} a echoue`,
        (ok ? finalText : text) || (ok ? 'tour termine' : 'tour interrompu'), ok ? 'done' : 'error');
    }
    this.pump();
    reloadCheck();
  }
}

/**
 * Agent Gemini — troisieme moteur en ligne, par le CLI `gemini` de Google.
 *
 * Meme architecture que VibeAgent : pas de process a maintenir en vie, un tour = un
 * `gemini -p`, la conversation tient par `--resume`. Le flux est du NDJSON
 * (`--output-format stream-json`), parse ligne par ligne dans `onGemini`.
 *
 * Ce qui le distingue : la recherche web est INTEGREE (Google Search Grounding,
 * active par defaut) — l'agent cherche sur Google quand il en a besoin, avec
 * citations. Et il est RAPIDE : 0,36 s au premier jeton pour gemini-2.5-flash.
 *
 * Comme vibe, il n'a PAS le garde-fou : le hook d'autorisation est un hook claude,
 * et `gemini` ne le connait pas. Il pousse sans demander.
 */
class GeminiAgent extends Agent {
  constructor(cfg) {
    super(cfg);
    this.engine = 'gemini';
    this.model = cfg.model && cfg.model !== 'opus' ? cfg.model : GEMINI_MODEL;
    this.geminiSession = cfg.geminiSession || null;   // rendu par gemini, sert au --resume
  }

  toJSON() {
    return { ...super.toJSON(), geminiSession: this.geminiSession };
  }

  /** Pas de process a maintenir : on verifie que la commande existe, et c'est tout. */
  async start() {
    if (this.proc) return;
    this.stopping = false;
    this.setStatus('starting');
    if (!fs.existsSync(GEMINI_BIN)) {
      this.lastError = `gemini introuvable (${GEMINI_BIN}) — installe-le : `
        + `npm install -g @google/gemini-cli`;
      this.emit('error', { message: this.lastError });
      this.setStatus('error', this.lastError);
      return;
    }
    /* LA CLE, AVANT LE PREMIER TOUR. Sans elle, `gemini -p` ecrit sa phrase sur la
     * sortie d'erreur et sort en 0 : l'agent naissait « disponible », repondait a
     * cote, et rien ne disait pourquoi. Mieux vaut un agent en erreur qui nomme le
     * fichier a remplir. */
    if (!geminiClePresente()) {
      this.lastError = 'cle Gemini absente — pose GEMINI_API_KEY dans ~/.gemini/.env '
        + '(une cle se cree sur aistudio.google.com/apikey)';
      this.emit('error', { message: this.lastError });
      this.setStatus('error', this.lastError);
      return;
    }
    this.proc = { gemini: true };     // sentinelle : « l'agent est en marche */
    this.lastError = null;
    this.setStatus('idle', `gemini ${this.model}`);
    this.pump();
  }

  stop() {
    this.stopping = true;
    if (this.child) { try { this.child.kill('SIGTERM'); } catch {} this.child = null; }
    this.proc = null;
    this.turnStartedAt = null;
    this.activity = '';
    this.setStatus('stopped', 'arrete');
    pushAgents();
  }

  interrupt() {
    if (this.child) { try { this.child.kill('SIGTERM'); } catch {} }
    this.queue = [];
  }

  pump() {
    if (!this.proc || this.status === 'busy' || this.status === 'starting') return;
    const item = this.queue.shift();
    if (!item) return;
    if (!item.sent) {
      item.sent = true;
      this.emit('prompt', { qid: item.qid, text: item.text, images: item.images, queued: this.queue.length });
    }
    this.lastSent = item;
    this.turnStartedAt = Date.now();
    this.toolAt = null;
    this.activity = 'reflexion...';
    this.setStatus('busy');
    this.run(item).catch((err) => this.finishTurn(false, String(err && err.message || err)));
  }

  run(item) {
    return new Promise((resolve) => {
      let text = item.text;
      if (item.images.length) {
        text += `\n\nFichiers joints :\n${geminiJointes(item.images)}`;
      }
      // Les skills du projet : gemini n'a pas d'option « prompt systeme », on les met
      // donc en tete du PREMIER message de la session — ensuite le contexte les porte.
      // Les blocs imposes a tous les agents (graphes, reponses lisibles au telephone)
      // suivent le meme chemin.
      if (!this.geminiSession) {
        const sk = ollamaSkillPrompt(skillsForCwd(this.cwd), GEMINI_SKILL_BUDGET);
        const entete = [sk, vibeConsignesProjet(this.cwd),
          CHART_PROMPT, REPLY_PROMPT, FILE_PROMPT, TITLE_PROMPT].filter(Boolean).join('\n\n');
        if (entete) text = `${entete}\n\n---\n\n${text}`;
      }
      const args = ['-p', text, '--output-format', 'stream-json',
        '--model', this.model, '--yolo'];
      if (this.geminiSession) args.push('--resume', this.geminiSession);
      this.turnId = null;     // le tour d'avant ne doit pas servir de repere
      // stdin FERME (`ignore`) : gemini -p reste bloque indefiniment tant que son
      // entree standard est un tuyau ouvert — meme piege que vibe.
      const child = spawn(GEMINI_BIN, args, {
        cwd: this.cwd,
        env: {
          ...process.env,
          PHONE_DIRECTOR_AGENT: this.name,
          PHONE_DIRECTOR_AGENT_ID: this.id,
          PYTHONPATH: [LIB_DIR, process.env.PYTHONPATH].filter(Boolean).join(':'),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.child = child;
      /* LE TOUR EST BORNE ICI, PAS PAR UN DRAPEAU. Un minuteur de notre cote marche
       * avec toutes les versions, et ne depend d'aucune option du CLI. */
      const minuteur = setTimeout(() => {
        if (this.child === child) { try { child.kill('SIGTERM'); } catch {} }
      }, GEMINI_TIME_LIMIT * 1000);
      child.on('close', () => clearTimeout(minuteur));
      child.on('error', (e) => {
        this.child = null;
        if (this.stopping) return resolve();
        this.finishTurn(false, `gemini : ${e.message}`, Date.now() - started);
        resolve();
      });
      let buf = '', reply = '', err = '';
      const started = Date.now();
      child.stdout.on('data', (c) => {
        buf += c.toString();
        let nl;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('{')) continue;
          let m;
          try { m = JSON.parse(line); } catch { continue; }
          reply = this.onGemini(m) || reply;
        }
      });
      child.stderr.on('data', (c) => { err += c.toString().slice(0, 2000); });
      child.on('close', (code) => {
        this.child = null;
        if (this.stopping) return resolve();
        // Un tour peut sortir en 0 sans un mot : c'est le cas quand le modele n'a
        // jamais repondu. On rend une erreur plutot qu'une bulle vide.
        const ok = code === 0 && String(reply || '').trim();
        const souci = ok ? '' : (err.trim()
          || (Date.now() - started >= GEMINI_TIME_LIMIT * 1000
            ? `Gemini n a rien rendu en ${Math.round(GEMINI_TIME_LIMIT / 60)} min`
            : `gemini a quitte (code ${code})`));
        this.finishTurn(!!ok, ok ? reply : souci, Date.now() - started);
        resolve();
      });
    });
  }

  /**
   * Une ligne du flux gemini -> un evenement du telephone.
   *
   * `--resume` REJOUE toute la conversation avant de traiter la nouvelle consigne :
   * reflexions, appels d'outils et reponses des tours precedents repassent dans le
   * flux. Sans filtre, le telephone reaffichait a chaque consigne toutes les vieilles
   * reponses.
   *
   * Ce qui distingue le rejeu : il arrive **sans `turnId`** — gemini ne rattache une
   * entree a un tour que pour le tour vivant. On jette donc tout ce qui n'en a pas,
   * puis on se cale sur le `turnId` de la consigne qu'on vient d'envoyer.
   */
  onGemini(m) {
    // Le session_id rendu par gemini sert au --resume du tour suivant.
    if (m.session_id && m.session_id !== this.geminiSession) {
      this.geminiSession = m.session_id;
      saveState();
    }
    // Les evenements sans turn_id sont le rejeu du --resume : on les jette.
    if (!m.turn_id) return null;
    if (m.type === 'message' && m.role === 'user') {
      this.turnId = m.turn_id;              // c'est notre consigne : le tour commence ici
      return null;
    }
    if (this.turnId && m.turn_id !== this.turnId) return null;
    // Reflexion (thinking) — gemini peut emettre du raisonnement avant de repondre.
    if (m.type === 'thinking' && m.text) {
      this.activity = 'reflexion...';
      this.emit('thinking', { text: String(m.text).trim() });
      return null;
    }
    // Appel d'outil — gemini emet tool_call avec le nom et les arguments.
    if (m.type === 'tool_call' || m.type === 'tool_use') {
      const name = m.tool_name || m.name || 'outil';
      const summary = String(m.summary || m.description || '').slice(0, 160);
      if (!this.toolAt) this.toolAt = Date.now();
      this.activity = summary ? `${name}: ${summary}` : name;
      this.emit('tool', { name, summary, toolId: `${this.id}-t${this.seq + 1}` });
      pushAgents();
      return null;
    }
    // Reponse de l'assistant — le texte final du tour.
    if (m.type === 'message' && m.role === 'assistant') {
      const txt = String(m.content || m.text || '').trim();
      if (txt) { this.activity = 'redaction'; this.emit('text', { text: txt }); return txt; }
    }
    return null;
  }

  /** Meme fin de tour qu'ailleurs : le telephone ne voit pas la difference. */
  finishTurn(ok, text, durationMs) {
    if (ok) { this.turns += 1; this.lastSent = null; this.reprises = 0; }
    else { this.lastError = text; }
    const finalText = ok ? (text || '') : text;
    this.emit('result', {
      ok, subtype: ok ? 'success' : 'error',
      durationMs: durationMs || 0, costUsd: 0,
      text: ok ? finalText : `echec : ${text}`,
    });
    this.lastMs = durationMs || (this.turnStartedAt ? Date.now() - this.turnStartedAt : this.lastMs);
    this.turnStartedAt = null;
    this.toolAt = null;
    this.activity = '';
    this.awaiting = false;
    this.awaitingSince = null;
    this.setStatus(this.proc ? 'idle' : 'stopped');
    if (!this.queue.length) {
      notify(ok ? `${this.name} a fini` : `${this.name} a echoue`,
        (ok ? finalText : text) || (ok ? 'tour termine' : 'tour interrompu'), ok ? 'done' : 'error');
    }
    this.pump();
    reloadCheck();
  }
}

function makeAgent(cfg) {
  if (cfg && cfg.engine === 'ollama') return new OllamaAgent(cfg);
  if (cfg && (cfg.engine === 'vibe' || cfg.engine === 'vibe-code')) return new VibeAgent(cfg);
  if (cfg && cfg.engine === 'gemini') return new GeminiAgent(cfg);
  return new Agent(cfg);
}

function toolSummary(name, input) {
  if (!input || typeof input !== 'object') return '';
  const s = (v) => String(v).replace(/\s+/g, ' ').slice(0, 160);
  if (name === 'Bash') return s(input.command || '');
  if (name === 'Task') return s(input.description || '');
  if (name === 'Grep') return s(input.pattern || '');
  // `search` a les deux : sans cette ligne, `input.path` gagnait plus bas et le
  // suivi n'affichait que le dossier — on ne voyait pas CE qui etait cherche, donc
  // pas pourquoi la recherche ne rendait rien.
  if (name === 'search') return s([input.pattern, input.path].filter(Boolean).join(' dans '));
  if (name === 'Glob') return s(input.pattern || '');
  if (name === 'WebFetch' || name === 'WebSearch') return s(input.url || input.query || '');
  if (input.file_path) return s(input.file_path);
  if (input.path) return s(input.path);
  const keys = Object.keys(input);
  return keys.length ? s(`${keys[0]}=${JSON.stringify(input[keys[0]])}`) : '';
}

function previewToolResult(content) {
  let text = '';
  if (typeof content === 'string') text = content;
  else if (Array.isArray(content)) text = content.map((c) => (c && c.type === 'text' ? c.text : '')).join('\n');
  text = String(text).replace(/\s+/g, ' ').trim();
  return text.slice(0, 300);
}

// ------------------------------------------------------------ etat serveur --

const CLAUDE_BIN = (() => {
  const r = spawnSync('/bin/sh', ['-lc', 'command -v claude'], { encoding: 'utf8' });
  const p = (r.stdout || '').trim();
  return p || 'claude';
})();

/** @type {Map<string, Agent>} */
const agents = new Map();
const seenCharts = new Set();   // graphes deja pousses au telephone
const VOICE_PROPOSALS = new Map(); // id vocal -> { transcription, proposals, status }

/** Sauvegarde les propositions vocales sur disque (pour survivre au rechargement). */
function saveVoiceProposals() {
  try {
    const arr = [...VOICE_PROPOSALS.values()].slice(-20); // garde les 20 derniers
    fs.writeFileSync(VOICE_PROPOSALS_FILE, JSON.stringify(arr, null, 2));
  } catch {}
}

/** Recharge les propositions vocales depuis le disque au démarrage. */
function loadVoiceProposals() {
  try {
    const arr = JSON.parse(fs.readFileSync(VOICE_PROPOSALS_FILE, 'utf8'));
    if (Array.isArray(arr)) {
      for (const v of arr) {
        if (v && v.id && Array.isArray(v.proposals)) VOICE_PROPOSALS.set(v.id, v);
      }
    }
  } catch {}
}

/**
 * Les graphes des agents NON claude. Le hook `PostToolUse` est un hook claude : un
 * agent vibe ou ollama a beau poser son image et sa marque `.by` dans `charts/`, rien
 * ne la remonte — elle reste sur le disque et Antoine ne voit rien. Le serveur relit
 * donc le dossier lui-meme : toute marque nommant un agent connu devient une image
 * dans SA conversation, puis la marque tombe (un envoi, une fois). Un agent claude
 * n'est pas concerne : son hook a deja efface la marque.
 */
const CHART_IMG = /\.(png|jpe?g|webp|gif)$/i;
function chartSweep() {
  let names = [];
  try { names = fs.readdirSync(CHARTS_DIR); } catch { return; }
  for (const n of names) {
    if (!n.endsWith('.by')) continue;
    const mark = path.join(CHARTS_DIR, n);
    const img = mark.slice(0, -3);
    if (!CHART_IMG.test(img)) continue;
    let who = '';
    try { who = fs.readFileSync(mark, 'utf8').trim(); } catch { continue; }
    const agent = agents.get(who);
    if (!agent) continue;                       // marque d'un agent disparu : on la laisse
    if (agent.engine === 'claude') continue;    // son hook s'en charge
    try { if (!fs.existsSync(img)) { fs.unlinkSync(mark); continue; } } catch { continue; }
    if (!seenCharts.has(img)) {
      seenCharts.add(img);
      agent.emit('image', { file: img, name: path.basename(img) });
    }
    try { fs.unlinkSync(mark); } catch {}
  }
}
setInterval(chartSweep, 2000).unref();
/* LES TERMINAUX. Un terminal = une commande a la fois, un dossier courant qui survit
 * d'une commande a l'autre (sans quoi `cd` ne voudrait rien dire), et le deroule des
 * commandes passees — fermer la fenetre ne doit rien effacer, et une page rechargee
 * doit retrouver ce qui s'est dit.
 *
 * IL Y EN A PLUSIEURS (17 octobre 2026), et c'est le seul changement : on compilait
 * dans l'un pendant qu'un `npm run dev` tenait l'autre, et le terminal unique rendait
 * `409 — une commande tourne deja`. Le serveur en tient donc une TABLE, et chaque
 * requete dit duquel elle parle (`sh`).
 *
 * DEUX REGLES QUI NE SE DEVINENT PAS :
 *  — `1` EXISTE TOUJOURS et ne se ferme pas. C'est celui de l'app (la touche `t`), qui
 *    n'a pas d'onglets et ne sait pas en choisir un : sans `sh`, c'est lui qu'on
 *    sert, et tout ce qui a ete ecrit avant les onglets continue de marcher ;
 *  — ON NE CREE PAS UN TERMINAL EN LE DEMANDANT. Un id inconnu rend 404 plutot que
 *    d'ouvrir un shell : sinon une page rechargee, qui redemande ses vieux onglets,
 *    ressusciterait des terminaux vides a chaque fois. C'est `/api/shell/new` qui
 *    cree, et `GET /api/shells` qui dit ce qui existe vraiment.
 */
const SHELL_DEFAUT = '1';
const shells = new Map([[SHELL_DEFAUT, { id: SHELL_DEFAUT, proc: null, cwd: DEFAULT_CWD, log: [] }]]);
const SHELL_LOG_MAX = 400;      // messages gardes : de quoi relire, pas de quoi enfler

/** Le terminal designe par une requete. `null` si l'id ne correspond a rien — et c'est
 *  une reponse, pas un accident : voir la regle ci-dessus. */
function shellDe(id) {
  const k = String(id == null || id === '' ? SHELL_DEFAUT : id);
  return shells.get(k) || null;
}

/** Un terminal de plus. L'id est un numero libre : les onglets se lisent de gauche a
 *  droite, un identifiant au hasard ne dirait rien a personne. */
function shellNeuf(dir) {
  let n = 2;
  while (shells.has(String(n))) n++;
  const s = { id: String(n), proc: null, cwd: dir || DEFAULT_CWD, log: [] };
  shells.set(s.id, s);
  return s;
}

/** Ce qu'un terminal montre de lui-meme dans la liste des onglets. */
function shellVu(s) {
  return { id: s.id, cwd: s.cwd, running: !!s.proc, principal: s.id === SHELL_DEFAUT };
}

/**
 * Un `ls` nu ne dit pas ce qui est un dossier : la page ne peut donc ni les remonter en
 * tete, ni les distinguer. On ajoute `-F` — le `/` final marque le dossier, et c'est lui
 * que `termDossier` lit cote page. Seulement pour un `ls` SIMPLE : des qu'il y a un tube,
 * une redirection ou un enchainement, la sortie est relue par autre chose et un suffixe
 * ajoute dans son dos casserait ce qui suit. `-l` et `-F` sont laisses tranquilles, ils
 * disent deja ce qu'ils veulent. La commande annoncee au telephone reste celle qui a ete
 * TAPEE : on ne reecrit pas ce qu'Antoine lit.
 */
function shellLs(cmd) {
  const c = String(cmd || '').trim();
  if (/[|;&><`$(){}\n]/.test(c)) return cmd;
  const mots = c.split(/\s+/);
  if (mots[0] !== 'ls') return cmd;
  if (mots.slice(1).some((m) => /^-[^-]*[lFd]/.test(m) || m === '--classify')) return cmd;
  return 'ls -F ' + mots.slice(1).join(' ');
}

// Les options d'une commande, lues dans son aide. Garde en memoire : `--help` coute
// quelques dizaines de millisecondes qu'on ne paie qu'une fois par commande.
const shellOptCache = new Map();

/**
 * Extrait `-l`, `--long` et leur resume des premieres lignes de `<cmd> --help`.
 * Deux precautions : le nom de commande est verifie (rien qui ressemble a du shell —
 * on ne veut pas executer `rm -rf /` en croyant demander une aide), l'entree standard
 * est fermee et un delai borne l'attente (`cat --help` sans cela attendrait indefiniment).
 */
function shellOptions(cmd, dir) {
  const nom = String(cmd || '').trim();
  if (!/^[A-Za-z0-9_.+-]{1,40}$/.test(nom)) return [];
  if (shellOptCache.has(nom)) return shellOptCache.get(nom);

  // Deux sources, et il en faut deux : les outils GNU listent leurs options une par
  // ligne dans `--help`, les outils BSD de macOS n'ont qu'une ligne d'usage compacte
  // (`ls [-@ABCFGH…]`) et ne decrivent leurs options que dans la page de manuel.
  // `col -b` retire le surlignage par retour arriere, sinon `-l` s'y lit `--ll`.
  const lire = (src) => {
    try {
      return execFileSync('/bin/bash', ['-lc', src], {
        cwd: dir, encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, MANPAGER: 'cat', PAGER: 'cat', COLUMNS: '110' },
      });
    } catch (e) { return (e && e.stdout) || ''; }
  };
  const textes = [
    lire(`man ${nom} 2>/dev/null | col -b | head -400`),
    lire(`${nom} --help 2>&1 | head -200`),
  ].filter(Boolean);

  const vus = new Map();
  const pose = (v, desc) => {
    if (!/^--?[A-Za-z0-9][-A-Za-z0-9_]*$/.test(v)) return;
    const dejala = vus.get(v);
    if (dejala && (dejala.desc || !desc)) return;
    vus.set(v, { v, desc: (desc || '').slice(0, 70) });
  };

  for (const aide of textes) {
    for (const brut of aide.split('\n')) {
      const ligne = brut.replace(/\x1b\[[0-9;]*m/g, '');
      // 1. la ligne DECRIT une option : "  -n, --line-number   numerote les lignes"
      const m = /^\s{0,10}(-[A-Za-z0-9?]|--[A-Za-z0-9][-A-Za-z0-9_]*)(?=[,=\s[]|$)(.*)$/.exec(ligne);
      if (m) {
        // le resume commence apres deux espaces : avant, ce sont les autres formes de
        // l'option et son argument (`-n, --line-number[=QUAND]`)
        const desc = (m[2].split(/\s{2,}/).slice(1).join(' ') || '').trim();
        for (const o of ligne.match(/(?:^|[\s,(])(--?[A-Za-z0-9][-A-Za-z0-9_]*)/g) || []) {
          pose(o.trim().replace(/^[,(]/, '').trim(), desc);
        }
        continue;
      }
      // 2. la ligne d'usage BSD : les lettres empilees dans `[-abcXYZ]` sont autant
      //    d'options, et `[--color=when]` en est une aussi.
      for (const pack of ligne.match(/\[-[A-Za-z0-9@%,]{2,}\]/g) || []) {
        for (const lettre of pack.slice(2, -1)) {
          if (/[A-Za-z0-9]/.test(lettre)) pose('-' + lettre, '');
        }
      }
      for (const lg of ligne.match(/--[A-Za-z0-9][-A-Za-z0-9_]*/g) || []) pose(lg, '');
    }
    if (vus.size >= 200) break;
  }

  const items = [...vus.values()].sort((a, b) => a.v.localeCompare(b.v)).slice(0, 200);
  shellOptCache.set(nom, items);
  return items;
}

/** Un message du terminal : garde pour qui rouvrira, et pousse a qui regarde.
 *  LE MESSAGE PORTE SON TERMINAL (`sh`) : deux terminaux parlent dans le meme flux, et
 *  sans cette marque la sortie d'un `make` s'ecrirait dans l'onglet d'a cote. */
function shellSay(sh, msg) {
  const m = { ...msg, sh: sh.id };
  sh.log.push(m);
  if (sh.log.length > SHELL_LOG_MAX) sh.log.splice(0, sh.log.length - SHELL_LOG_MAX);
  broadcast('shell', m);
}
const sseClients = new Set();
// Pas de token par defaut : l'URL est nue, l'app s'installe sur l'ecran d'accueil.
// `--token <valeur>` (ou `--token auto`) reactive une protection si besoin.
const TOKEN = (() => {
  const t = flag('token', '');
  if (!t) return '';
  return t === true || t === 'auto' ? crypto.randomBytes(8).toString('hex') : String(t);
})();

function saveState() {
  const data = {
    agents: [...agents.values()].map((a) => ({
      id: a.id, name: a.name, title: a.title || undefined, cwd: a.cwd, model: a.model, engine: a.engine,
      atelier: a.atelier || undefined,
      permissionMode: a.permissionMode, sessionId: a.sessionId, createdAt: a.createdAt,
      // la session vibe : sans elle, un agent mistral repart de zero apres un redemarrage
      vibeSession: a.vibeSession || undefined,
      // LE TOUR EN COURS ET LA FILE. Ce qui rend la reprise automatique possible : sans
      // eux, un rechargement a chaud rendait un agent disponible et muet, la consigne
      // sur laquelle il travaillait perdue (voir `travauxEnCours` / `reprendre`).
      pending: a.travauxEnCours(),
      reprises: a.reprises || undefined,
    })),
  };
  fs.writeFileSync(STATE_FILE, JSON.stringify(data, null, 2));
}

function broadcast(type, payload) {
  const frame = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try { res.write(frame); } catch {}
  }
}

// ------------------------------------------------------------- memoire Mac --

/**
 * Ce que le Moniteur d'activite appelle « memoire utilisee » n'est pas
 * `totalmem - freemem` : sous macOS la memoire libre est toujours quasi nulle (tout
 * ce qui n'est pas pris sert de cache disque). La bonne lecture vient de `vm_stat` :
 *   utilisee = applications (pages anonymes non purgeables) + wired + compressee
 * Le reste — cache de fichiers, pages purgeables, libre — est de la place disponible.
 * `sysctl vm.swapusage` donne le swap, le seul chiffre qui dise vraiment « ca serre ».
 */
/* ====================================================================== GAMING
 *
 * L'UNIVERS GAMING — UN LANCEUR, PAS UN JEU (26 novembre 2026).
 *
 * Deux familles de tuiles, et elles n'ont rien a voir entre elles :
 *   - ce qui tourne ICI : les cartouches de l'arcade (les echecs, PolyTrack). Un tap
 *     montre la console et lui demande la cartouche — on ne duplique pas le jeu, son
 *     coeur et ses sauvegardes vivent dans `arcade.html` ;
 *   - ce qui tourne SUR L'IPAD : les apps natives (Art of Rally et compagnie).
 *
 * POURQUOI LE SERVEUR S'EN MELE. La methode Razer Cortex ne nous prete que la moitie
 * de son geste : une app NATIVE peut declarer une extension de partage et recevoir un
 * lien App Store, une app WEB ne peut pas — iOS n'implemente pas Web Share Target, ni
 * dans Safari ni pour une page posee sur l'ecran d'accueil. On copie donc l'autre
 * moitie : Antoine COLLE le lien (Partager l'app -> Copier), et c'est le serveur qui
 * en tire le nom, l'editeur, l'identifiant de paquet et l'icone. Rien a taper.
 *
 * ET POURQUOI UN RACCOURCI PLUTOT QU'UN SCHEMA. Lancer une app depuis une autre n'a
 * qu'une porte sur iOS : le SCHEMA D'URL de l'app visee (`artofrally://`). Aucune API
 * ne lance par identifiant de paquet, aucune ne liste ce qui est installe — c'est
 * exactement pourquoi le catalogue de Razer est « cure » a la main : c'est leur base de
 * schemas. La plupart des jeux n'en publient aucun (Art of Rally, `com.noodlecake.
 * artofrally`, n'en a pas de documente), donc le defaut est un RACCOURCI Shortcuts :
 * l'action « Ouvrir l'app » y marche pour n'importe quelle app installee, sans rien
 * savoir d'elle, et `shortcuts://run-shortcut?name=...` l'appelle depuis la page. Le
 * champ `scheme` reste la pour le jour ou l'on en connait un : il passe devant.
 *
 * Un piege a ne pas reinstaller : PAS de `x-success` sur l'appel du raccourci. Il part
 * quand le raccourci a FINI — c'est-a-dire une demi-seconde apres l'ouverture du jeu —
 * et nous ramenerait dans Headmaster par-dessus l'app qu'on vient de lancer.
 *
 * ET LE RETOUR N'EST ASSURE PAR RIEN (mesure le 26 novembre 2026, et ecrit ici parce
 * qu'il a ete affirme le contraire). Une app qui en ouvre une autre fait poser par iOS
 * la pastille « < <nom> » en haut a gauche ; une app WEB d'ecran d'accueil, non — essai
 * fait avec `music://` en schema direct, sans aucun detour par Raccourcis : Musique
 * s'ouvre, aucune pastille. Ce n'est donc pas le saut par Raccourcis qui la mange, et
 * le `name` du manifeste n'y peut rien. On revient par le geste systeme (glisser depuis
 * le bas), ou par un raccourci pose dans le Centre de controle.
 *
 * Corollaire pour qui voudrait « juste rajouter un bouton retour » : il n'y a pas
 * d'endroit ou le poser — rien de nous ne s'affiche pendant que le jeu tourne.
 */
const JEUX_FIC = path.join(STATE_DIR, 'jeux.json');
const JEUX_ICO = path.join(STATE_DIR, 'jeux');     // les icones rapatriees, une par app

/** La liste rangee. Un fichier illisible rend une liste vide : on ne perd pas l'app
 *  entiere pour un JSON tronque par une coupure. */
function jeuxLis() {
  try {
    const d = JSON.parse(fs.readFileSync(JEUX_FIC, 'utf8'));
    return Array.isArray(d && d.jeux) ? d.jeux : [];
  } catch { return []; }
}

function jeuxEcris(jeux) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(JEUX_FIC, JSON.stringify({ jeux }, null, 2));
  } catch {}
}

/**
 * L'identifiant App Store d'un lien colle. Trois formes acceptees, parce qu'on colle
 * ce qu'iOS a mis dans le presse-papier et qu'il n'est pas d'humeur constante :
 * `https://apps.apple.com/fr/app/art-of-rally/id6459581344`, l'`id6459581344` nu, ou
 * le nombre seul.
 */
function jeuxId(lien) {
  const s = String(lien || '');
  const m = s.match(/id(\d{5,12})/) || s.match(/\b(\d{7,12})\b/);
  return m ? m[1] : '';
}

/**
 * LES OCTETS D'UNE ADRESSE — pour l'icone, et elle seule. `linkGet` rend du TEXTE
 * (il jette le corps de tout ce qui n'est pas html/xml/text), donc il ne sait pas
 * rapatrier un PNG. On la garde courte : 2 Mo, trois redirections, 9 s.
 *
 * Et on rapatrie plutot que de pointer `mzstatic.com` depuis la page : l'app sert sous
 * notre origine, hors ligne comprise, et l'iPad n'a pas a joindre le CDN d'Apple pour
 * que le lanceur s'affiche.
 */
function jeuxOctets(cible, depth) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(cible); } catch { return resolve(null); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return resolve(null);
    const mod = u.protocol === 'https:' ? https : http;
    const r = mod.request(u, { method: 'GET', headers: { 'user-agent': LINK_UA }, timeout: 9000 }, (res) => {
      const code = res.statusCode || 0;
      const loc = res.headers.location;
      if (code >= 300 && code < 400 && loc && (depth || 0) < 3) {
        res.resume();
        let next = '';
        try { next = new URL(loc, u).toString(); } catch {}
        return resolve(next ? jeuxOctets(next, (depth || 0) + 1) : null);
      }
      if (code !== 200) { res.resume(); return resolve(null); }
      const bouts = [];
      let n = 0;
      res.on('data', (c) => { n += c.length; if (n < 2 * 1024 * 1024) bouts.push(c); else res.destroy(); });
      res.on('end', () => resolve(Buffer.concat(bouts)));
      res.on('error', () => resolve(null));
    });
    r.on('timeout', () => { r.destroy(); resolve(null); });
    r.on('error', () => resolve(null));
    r.end();
  });
}

/**
 * LE LIEN COLLE DEVIENT UNE TUILE. L'API de recherche d'Apple (`/lookup`) rend tout ce
 * qu'il faut sans compte ni cle : nom, editeur, identifiant de paquet, icone 512.
 *
 * Le `country` compte : une app absente du magasin francais rend un resultat VIDE avec
 * un 200 bien poli, et l'on croirait le lien faux. On retombe donc sur `us`.
 */
async function jeuxAjoute(lien) {
  const id = jeuxId(lien);
  if (!id) return { error: 'lien App Store illisible — colle l’adresse ou l’identifiant' };
  let fiche = null;
  for (const pays of ['fr', 'us']) {
    const r = await linkGet(`https://itunes.apple.com/lookup?id=${id}&country=${pays}`, 0);
    if (r && r.error) continue;
    try {
      const d = JSON.parse(String((r && r.body) || '{}'));
      if (d && Array.isArray(d.results) && d.results[0]) { fiche = d.results[0]; break; }
    } catch {}
  }
  if (!fiche) return { error: 'cette app est introuvable sur l’App Store' };

  const jeux = jeuxLis();
  const vieux = jeux.find((j) => j.id === id) || null;
  const jeu = {
    id,
    nom: String(fiche.trackName || 'sans nom'),
    editeur: String(fiche.sellerName || ''),
    paquet: String(fiche.bundleId || ''),
    lien: String(fiche.trackViewUrl || `https://apps.apple.com/app/id${id}`),
    // Ce qu'on ne devine pas : le schema (aucune base publique ne les recense) et le
    // nom du raccourci. Un ajout les laisse vides — le raccourci prend par defaut le
    // nom de l'app, qui est aussi celui qu'on donne au raccourci dans 9 cas sur 10.
    scheme: vieux ? (vieux.scheme || '') : '',
    raccourci: vieux ? (vieux.raccourci || '') : '',
    ajoute: vieux ? vieux.ajoute : Date.now(),
  };

  const art = fiche.artworkUrl512 || fiche.artworkUrl100 || fiche.artworkUrl60 || '';
  if (art) {
    const png = await jeuxOctets(art, 0);
    if (png && png.length > 500) {
      try {
        fs.mkdirSync(JEUX_ICO, { recursive: true });
        fs.writeFileSync(path.join(JEUX_ICO, `${id}.png`), png);
        jeu.icone = true;
      } catch {}
    }
  }

  const reste = jeux.filter((j) => j.id !== id);
  reste.push(jeu);
  jeuxEcris(reste);
  return { jeu };
}

function ramStats() {
  const total = os.totalmem();
  const out = { total, used: 0, app: 0, wired: 0, comp: 0, cache: 0, swap: 0, swapTotal: 0 };

  // Linux : meme lecture, autre source. `MemAvailable` est le seul chiffre honnete
  // — `MemFree` ignore le cache, qui est de la place disponible, et ferait croire a
  // une machine saturee des le premier `git clone`. Les valeurs de /proc sont en kio.
  if (!MAC) {
    let mi = '';
    try { mi = fs.readFileSync('/proc/meminfo', 'utf8'); } catch {}
    const ko = (k) => {
      const m = mi.match(new RegExp('^' + k + ':\\s+(\\d+)', 'm'));
      return m ? Number(m[1]) * 1024 : 0;
    };
    const dispo = ko('MemAvailable');
    out.used = dispo ? Math.max(0, total - dispo) : total - os.freemem();
    out.app = out.used;                       // pas d'equivalent wired/compressee ici
    out.cache = ko('Buffers') + ko('Cached') + ko('SReclaimable');
    out.swapTotal = ko('SwapTotal');
    out.swap = Math.max(0, out.swapTotal - ko('SwapFree'));
    out.pct = total ? out.used / total : 0;
    out.load = os.loadavg()[0];
    out.cpus = os.cpus().length;
    return out;
  }

  let raw = '';
  try {
    raw = execFileSync('/bin/sh', ['-c', 'vm_stat; sysctl -n vm.swapusage'],
      { encoding: 'utf8', timeout: 3000 });
  } catch { raw = ''; }
  const page = Number((raw.match(/page size of (\d+) bytes/) || [])[1]) || 4096;
  const pages = (label) => {
    const m = raw.match(new RegExp(label + ':\\s+(\\d+)'));
    return m ? Number(m[1]) * page : 0;
  };
  const anon = pages('Anonymous pages');
  const purge = pages('Pages purgeable');
  out.app = Math.max(0, anon - purge);
  out.wired = pages('Pages wired down');
  out.comp = pages('Pages occupied by compressor');
  out.used = out.app + out.wired + out.comp;
  out.cache = pages('File-backed pages') + purge;
  // "total = 3072.00M  used = 1024.00M  free = 2048.00M"
  const go = (s) => {
    const m = raw.match(new RegExp('\\b' + s + ' = ([\\d.]+)([KMG])'));
    if (!m) return 0;
    const mult = { K: 1024, M: 1024 ** 2, G: 1024 ** 3 }[m[2]];
    return Number(m[1]) * mult;
  };
  out.swapTotal = go('total');
  out.swap = go('used');
  // Faute de vm_stat (autre systeme), on retombe sur la lecture grossiere de Node.
  if (!out.used) { out.used = total - os.freemem(); out.app = out.used; }
  out.pct = total ? out.used / total : 0;
  out.load = os.loadavg()[0];
  out.cpus = os.cpus().length;
  return out;
}

// --- push externe (ntfy.sh) : seul moyen d'etre prevenu app fermee sur iPhone ---

const NTFY_FILE = path.join(STATE_DIR, 'ntfy.json');
const ntfy = (() => {
  const off = String(flag('ntfy', '')) === 'off';
  let cfg = readJson(NTFY_FILE, null);
  if (!cfg || !cfg.topic) {
    cfg = { server: 'https://ntfy.sh', topic: 'pd-' + crypto.randomBytes(8).toString('hex'), enabled: true };
    fs.writeFileSync(NTFY_FILE, JSON.stringify(cfg, null, 2));
  }
  const t = flag('ntfy-topic', '');
  if (t && t !== true) { cfg.topic = String(t); fs.writeFileSync(NTFY_FILE, JSON.stringify(cfg, null, 2)); }
  if (off) cfg.enabled = false;
  return cfg;
})();
let PUBLIC_URL = '';

/**
 * N'envoie que le strict necessaire hors du poste : nom de l'agent, nature de
 * l'alerte, et un extrait court. Jamais le contenu des fichiers.
 */
/* LE BUDGET QUOTIDIEN.
 *
 * ntfy.sh accorde 250 messages par 24 h et par ADRESSE IP — pas par topic. Le
 * 24 decembre 2026, Antoine signale « je ne recois rien depuis un mois » : le
 * compteur etait a zero et le restait, chaque envoi repartait en 429. Deux fautes,
 * pas une :
 *
 *   1. on envoyait sans compter, donc le quota partait en « agent a fini » et il
 *      n'en restait plus pour « un agent attend ton accord » ;
 *   2. l'echec etait AVALE (`.catch(() => {})`), donc rien ne le disait. Un mois
 *      de silence a eu exactement l'air d'un mois sans notification a envoyer.
 *
 * On garde donc une marge : au-dela de BUDGET_JOUR, seules les demandes d'accord et
 * les erreurs passent — ce sont les seules qu'on perdrait vraiment. Et le resultat
 * de chaque envoi est ecrit dans `ntfy.json`, lisible sans fouiller un journal. */
const BUDGET_JOUR = 200;        // sur les 250 d'ntfy.sh : on garde de quoi respirer
const BUDGET_URGENT = 40;       // en dessous, on ne passe plus que l'essentiel

function ntfyEtat(maj) {
  const cfg = readJson(NTFY_FILE, {}) || {};
  Object.assign(cfg, maj);
  try { fs.writeFileSync(NTFY_FILE, JSON.stringify(cfg, null, 2)); } catch {}
  return cfg;
}

/** Les envois des dernieres 24 h, l'ancien jete au passage. */
function ntfyRecents() {
  const cfg = readJson(NTFY_FILE, {}) || {};
  const seuil = Date.now() - 86400000;
  return (Array.isArray(cfg.envois) ? cfg.envois : []).filter((t) => t > seuil);
}

function ntfyPush(title, message, kind) {
  if (!ntfy.enabled) return;
  /* L'INTERRUPTEUR SE LIT A CHAQUE ENVOI, pas au demarrage. Antoine coupe les
     notifications le 24 decembre 2026 ; les rallumer ne doit pas demander de
     relancer le serveur, et les couper doit prendre effet tout de suite — un flux
     qu'on arrete, on l'arrete maintenant. `enabled: false` dans ntfy.json suffit. */
  const vivant = readJson(NTFY_FILE, {}) || {};
  if (vivant.enabled === false) return;
  const ask = kind === 'ask';
  const urgent = ask || kind === 'error';
  const envois = ntfyRecents();
  const reste = BUDGET_JOUR - envois.length;
  if (reste <= 0 || (reste < BUDGET_URGENT && !urgent)) {
    ntfyEtat({ envois, dernierRefus: { a: nowIso(), kind: kind || 'info', reste } });
    log(`ntfy : envoi retenu (${kind || 'info'}), budget restant ${Math.max(reste, 0)}`);
    return;
  }
  const body = {
    topic: ntfy.topic,
    title: String(title || 'phone_director').slice(0, 120),
    message: String(message || '').slice(0, 180),
    priority: ask ? 5 : kind === 'error' ? 4 : 3,
    tags: [ask ? 'warning' : kind === 'error' ? 'x' : 'white_check_mark'],
  };
  if (PUBLIC_URL) body.click = PUBLIC_URL;
  ntfyEtat({ envois: [...envois, Date.now()] });
  fetch(ntfy.server, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  }).then(async (r) => {
    if (r.ok) return ntfyEtat({ dernierSucces: nowIso(), dernierEchec: null });
    /* ON NE RETOMBE PAS DANS LE SILENCE : le refus est ecrit, avec le delai avant
       reouverture quand ntfy le donne. */
    const attente = Number(r.headers.get('retry-after') || 0);
    const txt = await r.text().catch(() => '');
    ntfyEtat({ dernierEchec: { a: nowIso(), http: r.status, attente, detail: txt.slice(0, 200) } });
    log(`ntfy : refus ${r.status}${attente ? ` (reouverture dans ${Math.round(attente / 60)} min)` : ''}`);
  }).catch((e) => {
    ntfyEtat({ dernierEchec: { a: nowIso(), http: 0, detail: String(e && e.message || e).slice(0, 200) } });
    log(`ntfy : injoignable (${String(e && e.message || e).slice(0, 80)})`);
  });
}

/**
 * Alerte : banniere macOS + evenement pousse au telephone (son + vibration +
 * notification systeme si l'app y a droit) + push ntfy pour l'app fermee.
 */
/**
 * Depuis quand personne ne REGARDE l'app ? La page le dit (`POST /api/ici`) au
 * chargement, a chaque changement de visibilite et toutes les quinze secondes.
 *
 * Une connexion SSE ouverte ne prouve rien : iOS gele la page en arriere-plan sans
 * fermer la connexion. C'est donc la page qui parle, et seulement quand elle est visible.
 */
let VU_A = 0;
const REGARDE_MS = 25000;

function notify(title, message, kind) {
  broadcast('notify', { title, message: String(message || '').slice(0, 300), kind: kind || 'info', ts: nowIso() });
  // TROIS NOTIFICATIONS POUR UN TOUR : la bulle de l'app, la notification systeme du
  // navigateur, le push ntfy. Chacune a sa raison d'etre, mais pas en meme temps : si
  // quelqu'un regarde l'app, elle a deja prevenu, et ntfy ferait doublon sur le meme
  // ecran. On ne pousse donc que si personne n'est devant.
  if (Date.now() - VU_A > REGARDE_MS) ntfyPush(title, message, kind);
  if (!MAC) return;   // pas de banniere sur un serveur : ntfy fait le travail
  const clean = (s) => JSON.stringify(String(s || '').replace(/[\r\n]+/g, ' ').slice(0, 200));
  try {
    spawn('osascript', ['-e',
      `display notification ${clean(message)} with title ${clean(title)} sound name "Ping"`],
      { detached: true, stdio: 'ignore' }).unref();
  } catch {}
}

let agentsPushTimer = null;
/**
 * Les 46 Pokemon capables de mega-evolution (generations VI et VII), en anglais :
 * ces noms partent dans `--name`, les titres de panneaux tmux et le journal, ou
 * l'ASCII evite toute mauvaise surprise d'encodage.
 */
const MEGA_NAMES = [
  'Venusaur', 'Charizard', 'Blastoise', 'Beedrill', 'Pidgeot', 'Alakazam', 'Slowbro',
  'Gengar', 'Kangaskhan', 'Pinsir', 'Gyarados', 'Aerodactyl', 'Mewtwo', 'Ampharos',
  'Steelix', 'Scizor', 'Heracross', 'Houndoom', 'Tyranitar', 'Sceptile', 'Blaziken',
  'Swampert', 'Gardevoir', 'Sableye', 'Mawile', 'Aggron', 'Medicham', 'Manectric',
  'Sharpedo', 'Camerupt', 'Altaria', 'Banette', 'Absol', 'Glalie', 'Salamence',
  'Metagross', 'Latias', 'Latios', 'Rayquaza', 'Lopunny', 'Garchomp', 'Lucario',
  'Abomasnow', 'Gallade', 'Audino', 'Diancie',
];

/**
 * Nom d'office d'un nouvel agent : un Pokemon mega-evolutif tire au sort parmi ceux
 * qui ne sont pas deja pris — deux "Gengar" dans le bandeau seraient indistinguables.
 * Au-dela de 46 agents simultanes, on suffixe.
 */
function nextAgentName() {
  const used = new Set([...agents.values()].map((a) => a.name));
  const free = MEGA_NAMES.filter((n) => !used.has(n));
  if (free.length) return free[Math.floor(Math.random() * free.length)];
  for (let i = 2; ; i++) {
    const pool = MEGA_NAMES.map((n) => `${n} ${i}`).filter((n) => !used.has(n));
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
  }
}

function pushAgents() {
  if (agentsPushTimer) return;
  agentsPushTimer = setTimeout(() => {
    agentsPushTimer = null;
    broadcast('agents', [...agents.values()].map((a) => a.toJSON()));
    saveState(); // l'etat sur disque suit toujours la liste reelle des agents
  }, 120);
}

// ----------------------------------------------------- fenetres viewer Mac --

const SLOTS_DIR = path.join(STATE_DIR, 'slots');
fs.mkdirSync(SLOTS_DIR, { recursive: true });

/**
 * Un "slot" = un split Ghostty deja ouvert ou tourne `pd-slot`, en attente d'un
 * agent. On remplit ces splits libres en priorite ; on n'ouvre une nouvelle
 * fenetre que quand il n'en reste aucun.
 */
function claimFreeSlot(agentId) {
  let files;
  try { files = fs.readdirSync(SLOTS_DIR).filter((f) => f.endsWith('.json')).sort(); } catch { return false; }
  for (const f of files) {
    const file = path.join(SLOTS_DIR, f);
    const j = readJson(file, null);
    if (!j || !j.pid) { try { fs.unlinkSync(file); } catch {} continue; }
    try { process.kill(j.pid, 0); } catch { try { fs.unlinkSync(file); } catch {} continue; }
    if (j.agent) continue;                       // slot deja occupe
    fs.writeFileSync(file, JSON.stringify({ pid: j.pid, agent: agentId }));
    return true;
  }
  return false;
}

/** Libere le slot occupe par un agent (sa fenetre vient de se fermer). */
function releaseSlot(agentId) {
  let files;
  try { files = fs.readdirSync(SLOTS_DIR).filter((f) => f.endsWith('.json')); } catch { return; }
  for (const f of files) {
    const file = path.join(SLOTS_DIR, f);
    const j = readJson(file, null);
    if (j && j.agent === agentId) fs.writeFileSync(file, JSON.stringify({ pid: j.pid, agent: null }));
  }
}

// --- regroupement par 4 dans une meme fenetre, via tmux (socket dedie) ------

const TMUX_BIN = (() => {
  const r = spawnSync('/bin/sh', ['-lc', 'command -v tmux'], { encoding: 'utf8' });
  return (r.stdout || '').trim();
})();
const TMUX_CONF = path.join(SKILL_DIR, 'bin', 'tmux.conf');
const TMUX_ARGS = ['-L', 'pd', '-f', TMUX_CONF];

function tmux(args) {
  return spawnSync(TMUX_BIN, [...TMUX_ARGS, ...args], { encoding: 'utf8' });
}

function tmuxList(args) {
  const r = tmux(args);
  if (r.status !== 0) return [];
  return (r.stdout || '').split('\n').map((l) => l.trim()).filter(Boolean);
}

/** Sessions existantes, triees par numero : w1, w2, ... = une fenetre Ghostty chacune. */
function tmuxSessions() {
  return tmuxList(['list-sessions', '-F', '#{session_name}\t#{session_attached}'])
    .map((l) => { const [name, att] = l.split('\t'); return { name, attached: att !== '0' }; })
    .filter((s) => /^w\d+$/.test(s.name))
    .sort((a, b) => Number(a.name.slice(1)) - Number(b.name.slice(1)));
}

function tmuxPanes(session) {
  return tmuxList(['list-panes', '-t', session, '-F', '#{pane_id}']);
}

/** Retrouve le panneau d'un agent (sa commande contient son id). */
function tmuxFindAgent(agentId) {
  for (const l of tmuxList(['list-panes', '-a', '-F', '#{session_name}\t#{pane_id}\t#{pane_start_command}'])) {
    const [session, pane, cmd] = l.split('\t');
    if (cmd && cmd.includes(agentId)) return { session, pane };
  }
  return null;
}

/**
 * Ghostty met quelques secondes a demarrer : entre le `open` et l'attache reelle,
 * tmux annonce encore la session comme non regardee. Sans cette memoire, ouvrir
 * plusieurs agents d'affilee empilerait deux fenetres sur la meme session.
 */
const attachedRecently = new Map();   // session -> horodatage du dernier `open`
const ATTACH_GRACE_MS = 20000;

function needsAttach(session, attached) {
  if (attached) return false;
  const t = attachedRecently.get(session);
  return !(t && Date.now() - t < ATTACH_GRACE_MS);
}

/** Ouvre une fenetre Ghostty attachee a la session si personne ne la regarde. */
function tmuxAttach(session) {
  // Sur le VPS il n'y a pas de bureau : la session tmux existe quand meme et se
  // regarde en SSH (`tmux -L pd attach -t <session>`), on ne cherche pas a ouvrir
  // une fenetre qui n'a nulle part ou s'afficher.
  if (!MAC) return;
  attachedRecently.set(session, Date.now());
  const cmd = `${JSON.stringify(TMUX_BIN)} -L pd -f ${JSON.stringify(TMUX_CONF)} attach -t ${JSON.stringify(session)}`;
  spawn('open', ['-na', 'Ghostty', '--args', '-e', '/bin/sh', '-c', cmd],
    { detached: true, stdio: 'ignore' }).unref();
}

function viewerCommand(agent) {
  const viewer = path.join(SKILL_DIR, 'bin', 'viewer.js');
  return `${JSON.stringify(process.execPath)} ${JSON.stringify(viewer)} ${JSON.stringify(agent.id)}`;
}

/**
 * Place un agent a l'ecran. Priorite :
 *   1. un split declare a la main avec `pd-slot`
 *   2. une fenetre tmux existante ayant moins de GROUP_SIZE panneaux
 *   3. une nouvelle fenetre Ghostty (nouvelle session tmux)
 */
function openViewerWindow(agent) {
  if (claimFreeSlot(agent.id)) {
    log(`${agent.name} → split declare a la main`);
    return 'slot';
  }

  if (TMUX_BIN) {
    // deja affiche quelque part : on se contente de ramener la fenetre
    const found = tmuxFindAgent(agent.id);
    if (found) {
      const s = tmuxSessions().find((x) => x.name === found.session);
      if (s && needsAttach(s.name, s.attached)) tmuxAttach(found.session);
      return 'tmux';
    }
    const cmd = viewerCommand(agent);
    for (const s of tmuxSessions()) {
      if (tmuxPanes(s.name).length >= GROUP_SIZE) continue;
      const r = tmux(['split-window', '-d', '-t', s.name, '-c', agent.cwd, '-P', '-F', '#{pane_id}', cmd]);
      if (r.status !== 0) continue;
      const pane = (r.stdout || '').trim();
      // 2 panneaux : cote a cote (le nouveau va a droite, pas en bas) ;
      // au-dela, la grille tiled reprend la main (3 = 2 en haut + 1 en bas, 4 = carre).
      const layout = tmuxPanes(s.name).length <= 2 ? 'even-horizontal' : 'tiled';
      tmux(['select-layout', '-t', s.name, layout]);
      if (pane) tmux(['select-pane', '-t', pane, '-T', agent.name]);
      if (needsAttach(s.name, s.attached)) tmuxAttach(s.name);
      log(`${agent.name} → fenetre ${s.name} (${tmuxPanes(s.name).length}/${GROUP_SIZE})`);
      return 'tmux';
    }
    // toutes les fenetres sont pleines : on en ouvre une nouvelle
    const used = tmuxSessions().map((s) => Number(s.name.slice(1)));
    const name = 'w' + (used.length ? Math.max(...used) + 1 : 1);
    const r = tmux(['new-session', '-d', '-s', name, '-c', agent.cwd, cmd]);
    if (r.status === 0) {
      tmux(['select-pane', '-t', name + '.1', '-T', agent.name]);
      tmuxAttach(name);
      log(`${agent.name} → nouvelle fenetre ${name}`);
      return 'tmux';
    }
    log(`tmux indisponible (${(r.stderr || '').trim()}), repli sur une fenetre simple`);
  }

  // repli : une fenetre Ghostty par agent — sans bureau, il n'y a pas de repli
  if (!MAC) return false;
  try {
    spawn('open', ['-na', 'Ghostty', '--args', '-e', '/bin/sh', '-c', viewerCommand(agent)],
      { detached: true, stdio: 'ignore' }).unref();
    return 'window';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- requetes --

/**
 * Le type d'un fichier servi. Tout etait annonce en `image/<extension>` : un tableur
 * devenait `image/xlsx`, une video `image/mov` — le navigateur ne pouvait qu'echouer.
 */
const MIMES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', heic: 'image/heic', bmp: 'image/bmp',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/mp4',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac',
  pdf: 'application/pdf', zip: 'application/zip',
  txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8', json: 'application/json',
  glb: 'model/gltf-binary', gltf: 'model/gltf+json',   // les modeles d'un mod PolyTrack
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
function mimeOf(file) {
  return MIMES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream';
}

/**
 * `Range: bytes=<a>-<b>` -> `{debut, fin}`, ou `null` si l'en-tete est absent ou
 * illisible (on sert alors le fichier entier, ce qui reste correct), ou `'invalide'`
 * si la plage tombe hors du fichier — ce cas-la doit rendre un 416, pas un fichier
 * tronque : un lecteur PDF qui recoit autre chose que ce qu'il a demande abandonne.
 *
 * Une seule plage est traitee. Les listes (`bytes=0-9,20-29`) sont rares et aucun
 * lecteur n'en depend ; les ignorer vaut mieux que d'y repondre a moitie.
 */
function rangeOf(entete, taille) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(entete || '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  let debut;
  let fin;
  if (m[1]) {
    debut = Number(m[1]);
    fin = m[2] ? Number(m[2]) : taille - 1;
  } else {
    // `bytes=-500` : les 500 DERNIERS octets, pas les 500 premiers
    debut = Math.max(0, taille - Number(m[2]));
    fin = taille - 1;
  }
  if (!(debut >= 0) || !(fin >= debut) || debut >= taille) return 'invalide';
  return { debut, fin: Math.min(fin, taille - 1) };
}

/* ---------------------------------------------------------------- carnets ---
 * `~/notes/<carnet>/` : un dossier par carnet, `carnet.json` + une page par fichier.
 * Hors du dossier de l'app exprès — ce sont les donnees d'Antoine, pas du code, et un
 * agent doit pouvoir les lire comme n'importe quel fichier.
 */
const NOTES_DIR = process.env.PD_NOTES_DIR || path.join(os.homedir(), 'notes');

const ecrit = (f, o) => fs.writeFileSync(f, JSON.stringify(o));

/** Un identifiant de carnet est un nom de DOSSIER : il ne contient que ce qu'on choisit. */
function idDepuis(titre) {
  const base = String(titre || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')     // les accents ne font pas un dossier
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return base || 'carnet';
}

/** Le meme titre deux fois ne doit pas ecraser le premier carnet. */
function idLibre(titre) {
  const base = idDepuis(titre);
  let id = base;
  for (let n = 2; fs.existsSync(path.join(NOTES_DIR, id)); n++) id = `${base}-${n}`;
  return id;
}

function lireCarnet(id) {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(NOTES_DIR, id, 'carnet.json'), 'utf8'));
    c.id = id;
    c.pages = Array.isArray(c.pages) && c.pages.length ? c.pages : ['p001'];
    // les carnets importes avant que les fonds soient nommes : chaque feuille montrait
    // alors la page du PDF de son rang, ce qui etait vrai tant qu'on n'inserait rien
    if (c.pdf && !Array.isArray(c.fonds)) c.fonds = c.pages.map((_, k) => k + 1);
    return c;
  } catch { return null; }
}

function lirePage(id, page) {
  try { return JSON.parse(fs.readFileSync(path.join(NOTES_DIR, id, page + '.json'), 'utf8')); }
  catch { return { v: 1, papier: null, traits: [] }; }   // page neuve : une page blanche
}

/** Une ecriture de page rend le carnet plus recent : c'est ce qui trie la bibliotheque. */
function touche(id) {
  const c = lireCarnet(id);
  if (!c) return;
  c.modifie = Date.now();
  try { ecrit(path.join(NOTES_DIR, id, 'carnet.json'), c); } catch {}
}

/**
 * Le dossier des carnets est un PROJET comme les autres : c'est ainsi qu'un agent y
 * nait avec le bon dossier de travail ET le bon skill. Sans cette ligne, le tuteur
 * serait un agent quelconque lance quelque part, sans rien savoir des carnets.
 */
function assureProjetNotes() {
  try {
    fs.mkdirSync(NOTES_DIR, { recursive: true });
    const l = loadProjects();
    const i = l.findIndex((p) => p.cwd === NOTES_DIR);
    // Le dossier des carnets est un projet POUR LES SKILLS (le tuteur en a besoin), mais
    // il n'est pas une vignette de plus dans le bandeau : l'espace CARNETS le represente
    // deja. `cache` le dit a l'interface — sans ca, deux espaces pointaient le meme
    // dossier, l'un nomme « notes », l'autre « CARNETS ».
    const p = { cwd: NOTES_DIR, skills: ['tuteur'], color: 'bleu', cache: true };
    if (i >= 0) {
      if (l[i].cache && (l[i].skills || []).includes('tuteur')) return;
      l[i] = Object.assign({}, l[i], p);
    } else l.push(p);
    saveProjects(l);
    log(`carnets : ${NOTES_DIR} — skill tuteur (hors bandeau)`);
  } catch {}
}

function listeCarnets() {
  let noms = [];
  try { noms = fs.readdirSync(NOTES_DIR); } catch { return []; }
  return noms
    .filter((n) => !n.startsWith('.'))            // la corbeille n'est pas un carnet
    .map((n) => lireCarnet(n))
    .filter(Boolean)
    .sort((a, b) => (b.modifie || 0) - (a.modifie || 0));
}

/**
 * Ecrire un carnet-PDF sur le disque : une feuille par page du document, le document
 * lui-meme a cote, et la fiche qui les relie. C'est le geste commun a l'import depuis le
 * telephone et au rapatriement depuis Moodle — il ne doit exister qu'a un seul endroit.
 * `extra` porte ce que le carnet sait de son origine ; le reste du code le recopie sans
 * jamais le lire.
 */
function ecritCarnetPdf(id, o) {
  const ratios = (o.ratios || []).map(Number).filter((x) => x > 0.1 && x < 10);
  const n = Math.max(1, Math.min(ratios.length || 1, 2000));
  fs.mkdirSync(path.join(NOTES_DIR, id), { recursive: true });
  const pages = [];
  for (let i = 1; i <= n; i++) {
    const nom = 'p' + String(i).padStart(3, '0');
    ecrit(path.join(NOTES_DIR, id, nom + '.json'), { v: 1, papier: null, traits: [] });
    pages.push(nom);
  }
  fs.writeFileSync(path.join(NOTES_DIR, id, 'source.pdf'), o.octets);
  const c = Object.assign({
    v: 1, titre: o.titre, papier: 'blanc', tranche: o.tranche || '#4f8be3',
    pdf: 'source.pdf', ratios: ratios.slice(0, n),
    // QUELLE page du PDF chaque feuille montre. Sans cette liste, inserer une feuille
    // decalait tous les fonds suivants d'un rang.
    fonds: pages.map((_, k) => k + 1),
    pages, cree: Date.now(), modifie: Date.now(),
  }, o.extra || {});
  ecrit(path.join(NOTES_DIR, id, 'carnet.json'), c);
  return Object.assign({}, c, { id });
}

/**
 * Remplacer le DOCUMENT d'un carnet sans toucher a l'encre (`vide` faux), ou en la
 * jetant (`vide` vrai, le bouton « version de base »).
 *
 * Le point delicat est la liste des FONDS : dans un carnet ou l'on a insere des feuilles
 * blanches, elle ne suit plus le rang des pages, et la reconstruire d'office decalerait
 * tout le polycopie d'un cran. On ne la refait donc que si elle etait restee droite —
 * sinon on se contente d'ajouter les pages qui manquent au bout.
 */
function remplaceFond(id, octets, ratios, vide) {
  const c = lireCarnet(id);
  if (!c) return null;
  const prop = (ratios || []).map(Number).filter((x) => x > 0.1 && x < 10);
  const n = Math.max(1, Math.min(prop.length || 1, 2000));
  fs.writeFileSync(path.join(NOTES_DIR, id, 'source.pdf'), octets);
  const droite = Array.isArray(c.fonds) && c.fonds.every((f, k) => f === k + 1);
  if (vide || droite) {
    const pages = [];
    for (let i = 1; i <= n; i++) {
      const nom = 'p' + String(i).padStart(3, '0');
      const f = path.join(NOTES_DIR, id, nom + '.json');
      // `vide` : la feuille repart blanche. Sinon on ne cree que ce qui manque —
      // l'encre des pages deja la n'a aucune raison de disparaitre.
      if (vide || !fs.existsSync(f)) ecrit(f, { v: 1, papier: null, traits: [] });
      pages.push(nom);
    }
    c.pages = pages;
    c.fonds = pages.map((_, k) => k + 1);
    c.ratios = prop.slice(0, n);
  } else {
    // carnet remanie a la main : on ajoute au bout les pages nouvelles du document
    for (let i = c.fonds.filter((x) => x !== null).length; i < n; i++) {
      const nom = 'p' + String(c.pages.length + 1).padStart(3, '0');
      ecrit(path.join(NOTES_DIR, id, nom + '.json'), { v: 1, papier: null, traits: [] });
      c.pages.push(nom);
      c.fonds.push(i + 1);
      c.ratios.push(prop[i] || (297 / 210));
    }
  }
  c.pdf = 'source.pdf';
  c.papier = 'blanc';
  c.modifie = Date.now();
  ecrit(path.join(NOTES_DIR, id, 'carnet.json'), c);
  return Object.assign({}, c, { id });
}

/* ---------------------------------------------------------------- moodle ---
 * Les polycopies du semestre, rapatries en carnets.
 *
 * Moodle sait tout dire de ses cours par son service web (`/webservice/rest/server.php`)
 * — a condition d'avoir un JETON. Celui-ci ne s'obtient pas par mot de passe : l'ecole
 * est en SSO Microsoft, `login/token.php` refuse toujours. Il vient du parcours de l'app
 * mobile (`admin/tool/mobile/launch.php`), se recolte UNE fois dans un navigateur, et
 * vit ensuite dans `~/.moodle-env` — hors du depot, comme `~/.pd-env`.
 *
 * Ce qui est rapatrie devient un carnet ORDINAIRE : le PDF est le fond, l'encre vit a
 * cote, page par page. Un poly remplace par le prof ne coute donc pas les annotations
 * qu'on a mises dessus — et le bouton « version de base » fait l'inverse a la demande.
 */
const MOODLE_ENV = path.join(os.homedir(), '.moodle-env');
const MOODLE_JSON = path.join(STATE_DIR, 'moodle.json');
// Une couleur par matiere, prise dans l'ordre : c'est la tranche du classeur, et celle
// de chacun de ses carnets. On ne la tire pas au hasard — deux matieres voisines dans la
// liste doivent se distinguer au premier coup d'oeil.
const MOODLE_COULEURS = ['#4f8be3', '#91cd6b', '#c0433a', '#e0a33a', '#a97bd6', '#3fb6a8', '#d9789a', '#6f8fb0'];

/** Le jeton et l'adresse, s'ils existent. Sans eux, tout l'univers Moodle est absent. */
function moodleConf() {
  const env = {};
  try {
    for (const l of String(fs.readFileSync(MOODLE_ENV, 'utf8')).split('\n')) {
      const m = /^\s*([A-Z_]+)\s*=\s*(.*)$/.exec(l);
      if (m) env[m[1]] = m[2].trim();
    }
  } catch {}
  const url = process.env.PD_MOODLE_URL || env.MOODLE_URL || '';
  const token = process.env.PD_MOODLE_TOKEN || env.MOODLE_TOKEN || '';
  const userid = Number(process.env.PD_MOODLE_USERID || env.MOODLE_USERID || 0) || 0;
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token, userid };
}

function moodleEtat() {
  try {
    const e = JSON.parse(fs.readFileSync(MOODLE_JSON, 'utf8'));
    return {
      cours: e.cours || {}, docs: e.docs || {}, maj: e.maj || 0,
      // les matieres qu'on SUIT (celles qu'on rapatrie) et celles qu'on a seulement
      // vues passer : sans les secondes, on ne pourrait pas proposer les nouvelles
      suivis: e.suivis || {}, vus: e.vus || {},
    };
  } catch { return { cours: {}, docs: {}, maj: 0, suivis: {}, vus: {} }; }
}

function moodleEcrit(e) {
  try { fs.mkdirSync(STATE_DIR, { recursive: true }); ecrit(MOODLE_JSON, e); } catch {}
}

/**
 * Une requete vers Moodle. `http.request` et pas `fetch` : undici coupe a 300 s sur les
 * en-tetes (voir les pieges du skill), et un polycopie de 10 Mo sur une 4G de salle de
 * cours met plus de temps que ca a arriver. Les redirections sont suivies : un fichier
 * servi par `pluginfile.php` repond souvent par un 303 vers lui-meme.
 */
function moodleReq(cible, opts) {
  const o = opts || {};
  const profondeur = o.depth || 0;
  return new Promise((resolve) => {
    let u;
    try { u = new URL(cible); } catch { return resolve({ error: 'adresse invalide' }); }
    const mod = u.protocol === 'https:' ? https : http;
    const entetes = { 'user-agent': 'phone_director', accept: '*/*' };
    if (o.corps) {
      entetes['content-type'] = 'application/x-www-form-urlencoded';
      entetes['content-length'] = Buffer.byteLength(o.corps);
    }
    const req = mod.request(u, { method: o.corps ? 'POST' : 'GET', headers: entetes, timeout: o.timeout || 120000 }, (res) => {
      const code = res.statusCode || 0;
      const loc = res.headers.location;
      if (code >= 300 && code < 400 && loc && profondeur < 4) {
        res.resume();
        let suite = '';
        try { suite = new URL(loc, u).toString(); } catch {}
        if (suite) return resolve(moodleReq(suite, Object.assign({}, o, { depth: profondeur + 1 })));
      }
      const bouts = [];
      let taille = 0;
      let coupe = false;
      res.on('data', (c) => {
        taille += c.length;
        // 40 Mo : un polycopie d'amphi avec ses images tient largement dedans, et une
        // page d'erreur HTML infinie ne remplira pas la memoire du serveur.
        if (taille > 40 * 1024 * 1024) { coupe = true; res.destroy(); return; }
        bouts.push(c);
      });
      let rendu = false;
      const fin = () => {
        if (rendu) return;
        rendu = true;
        if (coupe) return resolve({ error: 'fichier trop gros (plus de 40 Mo)' });
        resolve({ status: code, headers: res.headers, buf: Buffer.concat(bouts) });
      };
      res.on('end', fin);
      res.on('close', fin);
      res.on('error', fin);
    });
    req.on('timeout', () => { req.destroy(); resolve({ error: 'Moodle ne repond pas' }); });
    req.on('error', (e) => resolve({ error: String((e && e.message) || e) }));
    if (o.corps) req.write(o.corps);
    req.end();
  });
}

/**
 * Un appel de service web. Moodle ne rend JAMAIS un code HTTP d'erreur : un jeton
 * refuse, une fonction interdite, un cours qu'on ne suit pas arrivent en 200 avec un
 * champ `exception`. Le lire ici evite de croire qu'on a des donnees.
 */
async function moodleWs(conf, fonction, params) {
  const corps = new URLSearchParams(Object.assign({
    wstoken: conf.token, moodlewsrestformat: 'json', wsfunction: fonction,
  }, params || {})).toString();
  const r = await moodleReq(conf.url + '/webservice/rest/server.php', { corps, timeout: 60000 });
  if (r.error) throw new Error(r.error);
  let j;
  try { j = JSON.parse(r.buf.toString('utf8')); } catch { throw new Error('reponse illisible de Moodle'); }
  if (j && j.exception) {
    const quoi = j.errorcode === 'invalidtoken'
      ? 'jeton Moodle perime — il faut en refaire un' : (j.message || j.errorcode);
    throw new Error(String(quoi));
  }
  return j;
}

/** Le fichier lui-meme. Le jeton passe en parametre : `pluginfile.php` le reclame. */
async function moodleFichier(conf, fileurl) {
  const sep = fileurl.includes('?') ? '&' : '?';
  const r = await moodleReq(fileurl + sep + 'token=' + encodeURIComponent(conf.token));
  if (r.error) throw new Error(r.error);
  if (r.status !== 200) throw new Error('Moodle a repondu ' + r.status);
  if (r.buf.slice(0, 5).toString('latin1') !== '%PDF-') throw new Error('ce n est pas un PDF');
  return r.buf;
}

/**
 * Les proportions des pages, calculees dans un PROCESS A PART (`bin/pdf-ratios.js`) :
 * pdf.js tient la boucle d'evenements plusieurs secondes sur un gros document, et le
 * serveur ne repondrait plus a personne pendant ce temps — ni au flux des agents, ni au
 * hook d'autorisation.
 */
function ratiosPdf(fichier) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(__dirname, 'bin', 'pdf-ratios.js'), fichier],
      { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => { out += String(d); });
    const mort = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} }, 180000);
    p.on('close', () => {
      clearTimeout(mort);
      let j = null;
      try { j = JSON.parse(out); } catch {}
      if (!j || j.error || !Array.isArray(j.ratios) || !j.ratios.length) {
        return resolve({ error: (j && j.error) || 'PDF illisible' });
      }
      resolve(j);
    });
    p.on('error', (e) => { clearTimeout(mort); resolve({ error: String((e && e.message) || e) }); });
  });
}

/**
 * Le nom COMPLET d'une matiere : celui qu'on ecrit en tete de son sommaire, et sur la
 * couverture de son classeur.
 *
 * On lui retire ce que l'ecole colle devant et qui ne dit rien a personne : le code de
 * promo (« 2030_Theorie des langages ») et le module entre crochets (« [algo] », mais
 * aussi « [2526_I_INF_FISE_S02_CN_FIL] »). Ce qui reste est le nom qu'un humain a
 * ecrit — et il n'est PAS coupe : c'est la mise en page qui decide ou, pas nous.
 */
function moodleNom(c) {
  return moodleTexte(c.fullname || c.shortname)
    .replace(/^\[[^\]]*\]\s*/, '')
    .replace(/^\d{3,}[_\s-]+/, '')
    .trim()
    .slice(0, 120) || 'matiere';
}

/** Le nom affiche d'un document : son nom de fichier, sans l'extension ni le bruit. */
function moodleTitre(nom) {
  return moodleTexte(String(nom).replace(/\.pdf$/i, '').replace(/[_]+/g, ' ')).slice(0, 80) || 'document';
}

/**
 * Le texte d'un cours, d'une section ou d'un fichier, lisible par un humain.
 *
 * Le service web rend le texte BRUT : les filtres de Moodle ne sont pas appliques, et
 * une ecole bilingue ecrit ses titres avec le filtre multilangue —
 * `[algo] {mlang FR}Arbres et Recherches 2{mlang}{mlang EN}Trees and Searches 2{mlang}`.
 * Affiche tel quel, c'est illisible, et ca deborde de partout (vu en septembre 2026 sur
 * la couverture d'un classeur : « {mlang FR}Arbres et… »). On garde le francais, ou a
 * defaut la premiere langue proposee — jamais rien qui ressemble a du balisage.
 */
function moodleTexte(brut) {
  let t = String(brut || '');
  const bloc = /\{\s*mlang\s+([a-z_-]+)\s*\}([\s\S]*?)\{\s*mlang\s*\}/gi;
  if (bloc.test(t)) {
    bloc.lastIndex = 0;
    const langues = [];
    let m;
    while ((m = bloc.exec(t))) langues.push(m[1].toLowerCase());
    // le francais s'il est la, sinon la premiere langue : mieux vaut un titre anglais
    // qu'un titre vide
    const choisie = langues.find((l) => l.startsWith('fr')) || langues[0] || '';
    bloc.lastIndex = 0;
    t = t.replace(bloc, (tout, lang, dedans) => (lang.toLowerCase() === choisie ? dedans : ''));
  }
  // l'ancienne forme du meme filtre : <span lang="fr" class="multilang">…</span>
  if (/class\s*=\s*["'][^"']*multilang/i.test(t)) {
    const spans = [];
    const re = /<span[^>]*lang\s*=\s*["']([a-z_-]+)["'][^>]*>([\s\S]*?)<\/span>/gi;
    let m;
    while ((m = re.exec(t))) spans.push({ lang: m[1].toLowerCase(), texte: m[2] });
    const fr = spans.find((x) => x.lang.startsWith('fr'));
    if (spans.length) t = (fr || spans[0]).texte;
  }
  return t.replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ').trim();
}

/**
 * Le nom court d'une matiere : de quoi titrer un classeur.
 *
 * C'est le nom COMPLET qu'on prend, pas l'abrege : « 2627_I_INF_FISE_S03_PR_PSAC » ne
 * dit rien a personne, et en decouper la fin donne « PR PSAC », guere mieux. Le nom
 * complet, lui, est ecrit par un humain — il suffit de lui retirer le code de promo que
 * l'ecole colle devant, et de le couper sur un mot entier.
 */
function moodleCourt(c) {
  const t = moodleNom(c);
  if (t.length <= 30) return t;
  const coupe = t.slice(0, 30);
  const esp = coupe.lastIndexOf(' ');
  return (esp > 14 ? coupe.slice(0, esp) : coupe) + '…';
}

/** Une seule synchro a la fois : deux en parallele telechargeraient les memes fichiers. */
let MOODLE_SYNC = null;

/**
 * Ce qui fait qu'une matiere est « du semestre en cours » tant qu'on n'a rien choisi.
 *
 * Ce reglage n'est pas cosmetique : une scolarite entiere compte 37 cours et un demi-
 * millier de PDF — 315 Mo, quatre minutes de telechargement, et une bibliotheque ou les
 * TD de l'an dernier noient ceux de la semaine (essaye en septembre 2026 : 488 carnets).
 * On ne rapatrie donc QUE les matieres suivies, et au premier passage ce sont celles qui
 * viennent d'ouvrir. Les quatre cours de S3 ont moins de trois mois, le suivant — un
 * stage de l'an dernier — en a quatre : la coupure tombe juste, et se rectifie ensuite
 * d'un doigt dans la bibliotheque.
 */
const MOODLE_FRAIS = 100 * 86400 * 1000;

/**
 * Aller voir ce qui est nouveau. Deux questions en une, et c'est voulu : « quels
 * documents ont bouge dans mes matieres » ET « une matiere a-t-elle ouvert depuis la
 * derniere fois » — la seconde ne coute qu'un appel, et sans elle un cours qui commence
 * n'apparaitrait jamais.
 */
async function moodleSync() {
  const conf = moodleConf();
  if (!conf) throw new Error('aucun jeton Moodle sur cette machine (~/.moodle-env)');
  const etat = moodleEtat();
  const depart = Date.now();
  let uid = conf.userid;
  if (!uid) uid = Number((await moodleWs(conf, 'core_webservice_get_site_info', {})).userid || 0);
  if (!uid) throw new Error('Moodle ne dit pas qui je suis');
  const brut = await moodleWs(conf, 'core_enrol_get_users_courses', { userid: uid });
  const liste = Array.isArray(brut) ? brut : [];

  // 1) la liste des matieres. C'est elle qui fait apparaitre un cours qui vient d'ouvrir.
  for (const c of liste) {
    const id = String(c.id);
    etat.vus[id] = { nom: moodleNom(c), court: moodleCourt(c), debut: (c.startdate || 0) * 1000 };
  }
  // premier passage : on suit d'office les matieres du semestre en cours
  if (!Object.keys(etat.suivis).length) {
    for (const c of liste) {
      if ((c.startdate || 0) * 1000 > Date.now() - MOODLE_FRAIS) etat.suivis[String(c.id)] = true;
    }
  }
  // Proposees, pas rapatriees : une matiere fraiche dont on n'a rien dit. `suivis[id]`
  // vaut faux quand on l'a ecartee — elle ne revient pas frapper a chaque synchro.
  const neuves = liste.filter((c) => etat.suivis[String(c.id)] === undefined
    && (c.startdate || 0) * 1000 > Date.now() - MOODLE_FRAIS)
    .map((c) => ({ id: String(c.id), nom: moodleNom(c), court: moodleCourt(c) }));

  const aVoir = liste.filter((c) => etat.suivis[String(c.id)]);
  const trouves = [];
  let file = 0;
  const prends = async () => {
    while (file < aVoir.length) {
      const c = aVoir[file++];
      let secs = [];
      try { secs = await moodleWs(conf, 'core_course_get_contents', { courseid: c.id }); } catch { continue; }
      for (const s of (Array.isArray(secs) ? secs : [])) {
        for (const m of (s.modules || [])) {
          for (const f of (m.contents || [])) {
            if (f.type !== 'file' || !/\.pdf$/i.test(f.filename || '')) continue;
            trouves.push({
              cours: c, section: moodleTexte(s.name).slice(0, 120),
              nom: f.filename, url: f.fileurl, taille: f.filesize || 0,
              quand: f.timemodified || 0,
            });
          }
        }
      }
    }
  };
  // quatre a la fois : un a un, une poignee de cours prend deja une demi-minute
  await Promise.all([prends(), prends(), prends(), prends()]);

  // Le RANG dans la matiere, c'est-a-dire l'ordre du prof : sections dans l'ordre de la
  // page Moodle, fichiers dans l'ordre de leur section. C'est celui du sommaire — trier
  // un classeur par date de modification melangerait le cours, ses TD et leurs corriges.
  const rangs = {};
  for (const d of trouves) d.rang = (rangs[d.cours.id] = (rangs[d.cours.id] || 0) + 1);

  const nouveaux = [];
  const majs = [];
  const erreurs = [];
  for (const d of trouves) {
    const cle = d.cours.id + ':' + d.nom;
    const vu = etat.docs[cle];
    // Un carnet mis a la corbeille ne revient pas a la synchro suivante : on l'a retire
    // expres, le reproposer chaque fois serait se battre avec l'outil.
    if (vu && !lireCarnet(vu.carnet)) { vu.absent = true; continue; }
    if (vu && vu.quand >= d.quand) {
      // rien de neuf dans le document, mais le prof a pu le DEPLACER : le sommaire doit
      // suivre, sinon un poly range en tete de page reste au milieu du classeur
      // … et son ETIQUETTE a pu changer sans que le fichier bouge : un titre en
      // multilangue nettoye depuis, un cours renomme. Sans cette comparaison, un
      // carnet garderait « {mlang FR}Arbres et… » jusqu'a ce que le prof remplace
      // son PDF.
      const c = lireCarnet(vu.carnet);
      const cc0 = etat.cours[d.cours.id] || {};
      const veut = {
        id: String(d.cours.id), nom: moodleNom(d.cours), court: moodleCourt(d.cours),
        couleur: cc0.couleur || (c && c.matiere && c.matiere.couleur) || MOODLE_COULEURS[0],
        section: d.section, rang: d.rang,
      };
      if (c && c.matiere && Object.keys(veut).some((k) => c.matiere[k] !== veut[k])) {
        // le TITRE, lui, n'est pas retouche : il a pu etre renomme a la main, et un
        // carnet qui reprend son nom de fichier a chaque synchro serait insupportable
        c.matiere = veut;
        try { ecrit(path.join(NOTES_DIR, vu.carnet, 'carnet.json'), c); } catch {}
      }
      continue;
    }
    let octets;
    try { octets = await moodleFichier(conf, d.url); }
    catch (e) { erreurs.push(d.nom + ' — ' + e.message); continue; }
    const tmp = path.join(os.tmpdir(), 'pd-moodle-' + Date.now() + '.pdf');
    try { fs.writeFileSync(tmp, octets); } catch {}
    const r = await ratiosPdf(tmp);
    try { fs.unlinkSync(tmp); } catch {}
    if (r.error) { erreurs.push(d.nom + ' — ' + r.error); continue; }
    // la couleur de la matiere est choisie une fois, et ne bouge plus
    const cc = etat.cours[d.cours.id] || {};
    if (!cc.couleur) cc.couleur = MOODLE_COULEURS[Object.keys(etat.cours).length % MOODLE_COULEURS.length];
    cc.nom = moodleNom(d.cours);
    cc.court = moodleCourt(d.cours);
    etat.cours[d.cours.id] = cc;
    const source = {
      moodle: { cours: d.cours.id, nom: d.nom, url: d.url, section: d.section, quand: d.quand },
    };
    const matiere = {
      id: String(d.cours.id), nom: cc.nom, court: cc.court, couleur: cc.couleur,
      section: d.section, rang: d.rang,
    };
    if (vu) {
      const c = remplaceFond(vu.carnet, octets, r.ratios, false);
      if (!c) { erreurs.push(d.nom + ' — carnet introuvable'); continue; }
      c.source = source; c.matiere = matiere;
      ecrit(path.join(NOTES_DIR, vu.carnet, 'carnet.json'), c);
      vu.quand = d.quand; vu.pages = r.pages;
      majs.push({ carnet: vu.carnet, titre: c.titre, matiere: cc.court });
    } else {
      const id = idLibre(moodleTitre(d.nom));
      const c = ecritCarnetPdf(id, {
        titre: moodleTitre(d.nom), octets, ratios: r.ratios, tranche: cc.couleur,
        extra: { source, matiere },
      });
      etat.docs[cle] = { carnet: id, quand: d.quand, pages: r.pages };
      nouveaux.push({ carnet: id, titre: c.titre, matiere: cc.court });
    }
  }
  etat.maj = Date.now();
  moodleEcrit(etat);
  log(`moodle : ${aVoir.length} matieres, ${trouves.length} PDF vus, ${nouveaux.length} nouveaux, ${majs.length} mis a jour`);
  return {
    matieres: aVoir.length, vus: trouves.length, neuves,
    nouveaux, majs, erreurs, duree: Date.now() - depart, maj: etat.maj,
  };
}

/**
 * Reprendre le document du prof et jeter ce qu'on a ecrit dessus. Deux choses en une,
 * volontairement : on ne remet pas a zero un carnet pour le plaisir, on le fait quand la
 * page est devenue illisible a force de ratures, et on veut alors le poly PROPRE — donc
 * a jour, tel qu'il est sur Moodle aujourd'hui.
 */
async function moodleBase(id) {
  const c = lireCarnet(id);
  if (!c) throw new Error('carnet inconnu');
  const src = c.source && c.source.moodle;
  if (!src || !src.url) throw new Error('ce carnet ne vient pas de Moodle');
  const conf = moodleConf();
  if (!conf) throw new Error('aucun jeton Moodle sur cette machine');
  const octets = await moodleFichier(conf, src.url);
  const tmp = path.join(os.tmpdir(), 'pd-moodle-' + Date.now() + '.pdf');
  fs.writeFileSync(tmp, octets);
  const r = await ratiosPdf(tmp);
  try { fs.unlinkSync(tmp); } catch {}
  if (r.error) throw new Error(r.error);
  const neuf = remplaceFond(id, octets, r.ratios, true);
  const etat = moodleEtat();
  const cle = src.cours + ':' + src.nom;
  if (etat.docs[cle]) { etat.docs[cle].pages = r.pages; moodleEcrit(etat); }
  log(`moodle : ${id} remis a la version de base (${r.pages} pages)`);
  return neuf;
}

/** Suivre une matiere, ou cesser de la suivre. Rien n'est efface : les carnets restent. */
function moodleSuit(id, suivi) {
  const etat = moodleEtat();
  etat.suivis[String(id)] = !!suivi;
  moodleEcrit(etat);
  return moodleResume();
}

/**
 * Ce que la bibliotheque affiche en tete de ses classeurs : les matieres connues, celles
 * qu'on suit, et ce qu'on en a deja rapatrie. Lu sur le disque, donc instantane — la
 * bibliotheque ne doit pas attendre Moodle pour s'afficher.
 */
function moodleResume() {
  const etat = moodleEtat();
  const conf = moodleConf();
  const compte = {};
  for (const d of Object.values(etat.docs)) {
    const c = d.absent ? null : lireCarnet(d.carnet);
    if (!c || !c.matiere) continue;
    compte[c.matiere.id] = (compte[c.matiere.id] || 0) + 1;
  }
  const cours = Object.entries(etat.vus).map(([id, v]) => ({
    id, nom: v.nom || '', court: v.court || '', debut: v.debut || 0,
    couleur: (etat.cours[id] && etat.cours[id].couleur) || '',
    suivi: etat.suivis[id] === true, ecarte: etat.suivis[id] === false,
    docs: compte[id] || 0,
  })).sort((a, b) => (b.debut || 0) - (a.debut || 0));
  return { actif: !!conf, maj: etat.maj || 0, encours: !!MOODLE_SYNC, cours };
}

/* -------------------------------------------------------------- la regle ---
 * Les QCM en ligne du semestre, poses sur un axe de temps : ce qui est ouvert, ce
 * qui ferme bientot, ce qui est rendu.
 *
 * Moodle ne sait PAS dire « mes devoirs a faire » en un appel. Il faut croiser deux
 * choses, et le calendrier n'en porte aucune : `mod_quiz_get_quizzes_by_courses`
 * donne la fenetre (`timeopen`/`timeclose`), le chronometre (`timelimit`) et le
 * nombre d'essais ; `mod_quiz_get_user_attempts` dit si c'est fait et avec quelle
 * note. Le calendrier, lui, ne rend que des titres, en double (« s'ouvre » puis
 * « se termine ») — de quoi dessiner la grille de Moodle, pas de quoi repondre a
 * « combien de temps ca me prend » ni « l'ai-je deja fait ».
 *
 * DEUX FONCTIONS SONT INTERDITES ICI, et doivent le rester : `mod_quiz_start_attempt`
 * OUVRE une copie et `mod_quiz_process_attempt` l'ENVOIE. La plupart de ces devoirs
 * n'autorisent qu'UN essai — un appel malheureux, au rafraichissement d'une page,
 * couterait la note. Tout ce qui suit ne fait que lire, et `moodleLecture` refuse a
 * l'execution toute fonction dont le nom sent l'ecriture : le garde-fou ne doit pas
 * tenir qu'a la vigilance de celui qui ajoutera le prochain appel.
 */
const QCM_JSON = path.join(STATE_DIR, 'qcm.json');
// Le semestre utile. Au-dela, on ramasse les quiz d'entrainement de toute l'annee, qui
// n'ont ni fenetre ni enjeu : sur 248 quiz visibles, 13 seulement portent des dates.
const QCM_AVANT = 45 * 86400 * 1000, QCM_APRES = 150 * 86400 * 1000;
// Ce qu'un nom de devoir porte et qui ne s'affiche pas : Moodle repete dans le titre la
// fenetre qu'il donne deja en dates (« DM - ASN 1 (entre les 18 et 20 septembre) »), et
// l'ecole suffixe la langue du sujet.
const QCM_BRUIT = [/\s*\((?:entre le|du |a rendre|deadline)[^)]*\)\s*$/i, /\s*[-–]\s*(?:EN|FR)\s*$/];
let QCM_SYNC = null;

/** Un appel de service web dont on garantit qu'il ne modifie rien. */
function moodleLecture(conf, fonction, params) {
  if (!/^(?:core_webservice_get|core_enrol_get|mod_quiz_get)_/.test(fonction))
    throw new Error('la regle ne lit que Moodle : ' + fonction + ' est refusee');
  return moodleWs(conf, fonction, params);
}

function qcmEtat() {
  try {
    const e = JSON.parse(fs.readFileSync(QCM_JSON, 'utf8'));
    return { maj: e.maj || 0, qcm: Array.isArray(e.qcm) ? e.qcm : [] };
  } catch { return { maj: 0, qcm: [] }; }
}

/** Le titre d'un devoir : celui du prof, moins ce que la regle affiche deja ailleurs. */
function qcmNom(brut) {
  // le module entre crochets, comme pour le nom d'une matiere : la couleur de la regle
  // dit deja de quelle matiere il s'agit, « [algo DM] » ne fait que manger la colonne
  let t = moodleTexte(brut).replace(/^\[[^\]]*\]\s*/, '');
  for (const re of QCM_BRUIT) t = t.replace(re, '');
  // Le doublage anglais que l'ecole ecrit A LA MAIN, hors du filtre multilangue :
  // « Devoir 1 / Homework Assignment 1 ». On ne le reconnait qu'a son MIROIR — les deux
  // moities finissent par le meme numero —, jamais au mot « Homework » : un titre qui
  // contient vraiment une barre oblique ne doit pas perdre sa seconde moitie.
  const moities = t.split(/\s+\/\s+/);
  if (moities.length === 2) {
    const num = (s) => (/(\d+)\s*$/.exec(s) || [])[1];
    if (num(moities[0]) && num(moities[0]) === num(moities[1])) t = moities[0];
  }
  return t.trim().slice(0, 80) || 'devoir';
}

/**
 * Aller chercher les devoirs. Un seul aller-retour par cours pour le catalogue, puis un
 * par devoir retenu pour les tentatives — soit une douzaine d'appels, pas deux cents :
 * c'est pour cela qu'on filtre sur les dates AVANT de demander les tentatives.
 */
async function qcmSync() {
  const conf = moodleConf();
  if (!conf) throw new Error('aucun jeton Moodle sur cette machine (~/.moodle-env)');
  let uid = conf.userid;
  if (!uid) uid = Number((await moodleLecture(conf, 'core_webservice_get_site_info', {})).userid || 0);
  if (!uid) throw new Error('Moodle ne dit pas qui je suis');

  const cours = await moodleLecture(conf, 'core_enrol_get_users_courses', { userid: uid });
  const params = {};
  (cours || []).forEach((c, i) => { params['courseids[' + i + ']'] = c.id; });
  const cat = await moodleLecture(conf, 'mod_quiz_get_quizzes_by_courses', params);

  const nom = {};
  for (const c of cours || []) nom[String(c.id)] = moodleCourt(c);
  const etat = moodleEtat();
  const maintenant = Date.now();
  // Un devoir sans fenetre est un exercice d'entrainement : il n'a pas sa place sur un
  // axe de temps, et il y en a vingt fois plus que de vrais devoirs.
  const retenus = (cat.quizzes || []).filter((q) => (q.timeopen || q.timeclose)
    && (q.timeclose || q.timeopen) * 1000 > maintenant - QCM_AVANT
    && (q.timeopen || 0) * 1000 < maintenant + QCM_APRES);

  // La couleur d'une matiere est celle de son classeur quand il existe ; sinon elle est
  // prise dans l'ordre, comme a la synchro des carnets. Deux matieres voisines sur la
  // regle doivent se distinguer, c'est tout ce qu'on lui demande.
  const teintes = {};
  let libre = Object.keys(etat.cours).length;
  const couleurDe = (cid) => {
    if (teintes[cid]) return teintes[cid];
    const c = etat.cours[cid];
    return (teintes[cid] = (c && c.couleur) || MOODLE_COULEURS[libre++ % MOODLE_COULEURS.length]);
  };

  const qcm = [];
  for (const q of retenus) {
    const cid = String(q.course);
    let essais = [];
    // LECTURE : cette fonction LISTE les tentatives de l'eleve. Elle n'en ouvre aucune.
    try {
      const r = await moodleLecture(conf, 'mod_quiz_get_user_attempts',
        { quizid: q.id, userid: uid, status: 'all', includepreviews: 0 });
      essais = r.attempts || [];
    } catch { essais = []; }
    const fini = essais.find((a) => a.state === 'finished');
    qcm.push({
      id: String(q.id), cours: cid, matiere: nom[cid] || '', couleur: couleurDe(cid),
      nom: qcmNom(q.name),
      ouvre: (q.timeopen || 0) * 1000, ferme: (q.timeclose || 0) * 1000,
      duree: q.timelimit || 0, essais: q.attempts || 0,
      fait: !!fini, encours: essais.some((a) => a.state === 'inprogress'),
      note: fini && fini.sumgrades != null ? Number(fini.sumgrades) : null,
      sur: Number(q.sumgrades || 0),
      // L'adresse de la page du devoir. La regle la donne a OUVRIR, jamais a lancer :
      // c'est Moodle qui demandera confirmation, comme pour n'importe quel eleve.
      url: conf.url + '/mod/quiz/view.php?id=' + q.coursemodule,
    });
  }
  qcm.sort((a, b) => (a.ferme || a.ouvre) - (b.ferme || b.ouvre));
  const e = { maj: Date.now(), qcm };
  try { fs.mkdirSync(STATE_DIR, { recursive: true }); ecrit(QCM_JSON, e); } catch {}
  return e;
}


/* ---------------------------------------------------------------- zeus ---
 * L'emploi du temps de l'ecole (Zeus, ionis-it.com), rapatrie en direct.
 *
 * Zeus est un front Angular sur une API `/api/*` fermee par un SSO Microsoft : chaque
 * route reclame un `Authorization: Bearer`, qui ne vit qu'une heure. Sauf UNE : le lien
 * d'ABONNEMENT ICS (`/api/group/<id>/ics/<jeton>`), concu pour etre colle dans un agenda
 * (Apple, Google), donc servi SANS Bearer — il porte un jeton perso, long, dans son
 * chemin. C'est ce lien qu'on recolte une fois, qui vit dans `~/.zeus-env`, et que le
 * serveur relit tout seul : pas de compte, pas de cout, pas d'agent reveille.
 *
 * L'emploi du temps bouge a la derniere minute : on le rafraichit plusieurs fois par
 * jour (ZEUS_INTERVALLE) et au demarrage. La route `/api/zeus` ne touche a rien — elle
 * rend ce qu'on a vu la derniere fois, donc elle repond hors ligne.
 */
const ZEUS_ENV = path.join(os.homedir(), '.zeus-env');
const ZEUS_JSON = path.join(STATE_DIR, 'zeus.json');
const ZEUS_INTERVALLE = 3 * 3600 * 1000;   // toutes les 3 h : bien plus que "1x/jour"
let ZEUS_SYNC = null;

/** Le lien ICS, s'il existe. Sans lui, tout l'univers Zeus est absent. */
function zeusConf() {
  const env = {};
  try {
    for (const l of String(fs.readFileSync(ZEUS_ENV, 'utf8')).split('\n')) {
      const m = /^\s*([A-Z_]+)\s*=\s*(.*)$/.exec(l);
      if (m) env[m[1]] = m[2].trim();
    }
  } catch {}
  const url = process.env.PD_ZEUS_URL || env.ZEUS_ICS_URL || '';
  if (!/^https?:\/\//.test(url)) return null;
  return { url };
}

function zeusEtat() {
  try {
    const e = JSON.parse(fs.readFileSync(ZEUS_JSON, 'utf8'));
    return { maj: e.maj || 0, events: Array.isArray(e.events) ? e.events : [] };
  } catch { return { maj: 0, events: [] }; }
}

function zeusEcrit(e) {
  try { fs.mkdirSync(STATE_DIR, { recursive: true }); ecrit(ZEUS_JSON, e); } catch {}
}

/**
 * Deplier un .ics. Deux regles du format qu'on ne devine pas : une ligne trop longue est
 * COUPEE et la suite commence par une espace (ou une tabulation) — il faut recoller avant
 * de lire ; et les valeurs sont echappees (`\,` `\;` `\n` `\\`). On ne garde que les
 * VEVENT, chacun reduit a ce qu'un emploi du temps montre : debut, fin, intitule, salle.
 */
function zeusDeplie(txt) {
  const brut = String(txt).replace(/\r\n/g, '\n').split('\n');
  const lignes = [];
  for (const l of brut) {
    if ((l[0] === ' ' || l[0] === '\t') && lignes.length) lignes[lignes.length - 1] += l.slice(1);
    else lignes.push(l);
  }
  return lignes;
}

function zeusDesechappe(v) {
  return String(v).replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
}

/** `20261110T230000Z` ou `20261110` -> millisecondes. Le `Z` dit que c'est de l'UTC. */
function zeusDate(val) {
  const m = /(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/.exec(String(val));
  if (!m) return 0;
  const [, Y, Mo, D, h, mi, s, z] = m;
  const a = [Number(Y), Number(Mo) - 1, Number(D), Number(h || 0), Number(mi || 0), Number(s || 0)];
  return z || !h ? Date.UTC(...a) : new Date(...a).getTime();
}

function zeusParse(txt) {
  const lignes = zeusDeplie(txt);
  const events = [];
  let cur = null;
  for (const l of lignes) {
    if (l === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (l === 'END:VEVENT') { if (cur && cur.start) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = l.indexOf(':');
    if (i < 0) continue;
    const cle = l.slice(0, i).split(';')[0].toUpperCase();
    const val = l.slice(i + 1);
    if (cle === 'DTSTART') cur.start = zeusDate(val);
    else if (cle === 'DTEND') cur.end = zeusDate(val);
    else if (cle === 'SUMMARY') cur.summary = zeusDesechappe(val);
    else if (cle === 'LOCATION') cur.location = zeusDesechappe(val);
    else if (cle === 'UID') cur.uid = val.trim();
  }
  events.sort((a, b) => a.start - b.start);
  return events;
}

/** Aller chercher l'ICS et le ranger. Lecture pure : rien n'est envoye a l'ecole. */
async function zeusSync() {
  const conf = zeusConf();
  if (!conf) throw new Error('aucun lien ICS sur cette machine (~/.zeus-env)');
  const r = await moodleReq(conf.url, { timeout: 60000 });
  if (r.error) throw new Error(r.error);
  if (r.status !== 200) throw new Error('Zeus a repondu ' + r.status
    + (r.status === 401 ? ' — le lien ICS a change ou a ete revoque' : ''));
  const txt = r.buf.toString('utf8');
  if (!/BEGIN:VCALENDAR/.test(txt)) throw new Error('ce n est pas un calendrier ICS');
  const events = zeusParse(txt);
  const e = { maj: Date.now(), events };
  zeusEcrit(e);
  return { maj: e.maj, n: events.length };
}

/** Pour l'affichage : ce qui va arriver, borne par une fenetre de jours. */
function zeusResume(jours) {
  const e = zeusEtat();
  const maintenant = Date.now();
  const fin = maintenant + (Number(jours) || 14) * 86400000;
  const debut = maintenant - 12 * 3600 * 1000;   // on garde la journee en cours entiere
  const events = e.events
    .filter((v) => v.end >= debut && v.start <= fin)
    .sort((a, b) => a.start - b.start);
  return { actif: !!zeusConf(), maj: e.maj, encours: !!ZEUS_SYNC, total: e.events.length, events };
}

/** Rafraichir en tache de fond, sans jamais empiler deux recoltes. */
function zeusRafraichit() {
  if (ZEUS_SYNC || !zeusConf()) return;
  ZEUS_SYNC = zeusSync()
    .then((r) => log(`emploi du temps Zeus : ${r.n} cours`))
    .catch((e) => log(`emploi du temps Zeus : ${(e && e.message) || e}`))
    .finally(() => { ZEUS_SYNC = null; });
}

/* ------------------------------------------------------------------- git ---
 * Ce que l'atelier sait faire d'un depot : dire ou il en est, enregistrer, publier, et
 * creer le depot GitHub qui manque.
 *
 * Pourquoi des routes plutot que le terminal, qui existe deja : `git status` se lit a
 * l'oeil, pas au pouce. Une liste de fichiers modifies qu'on tape pour ajouter, un champ
 * de message, un bouton — c'est cela qu'on peut faire d'une main. Et surtout, la porte
 * de sortie (`push`, la creation d'un depot) doit passer par un endroit unique et
 * lisible, pas par une commande composee tapee de travers sur un clavier de telephone.
 */

/** Lancer git dans un dossier. Jamais de shell : les arguments partent en tableau. */
function git(dir, args, delai) {
  const r = spawnSync('git', args, {
    cwd: dir, encoding: 'utf8', timeout: delai || 15000,
    // `GIT_TERMINAL_PROMPT=0` : sans lui, un depot prive sans identifiants fait ATTENDRE
    // git sur une invite que personne ne verra jamais — la requete pend jusqu'au delai.
    //
    // Et `ENV_GIT_SSH` avec : `git()` est SYNCHRONE, donc un `fetch` qui attend une
    // reponse ssh bloque tout le serveur — le flux des agents compris — jusqu'au
    // couperet. Sur une forge d'ecole dont la cle n'est pas posee, `BatchMode` et
    // `ConnectTimeout` transforment une minute d'attente en un refus immediat.
    env: { ...ENV_GIT_SSH, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'echo' },
  });
  return {
    ok: r.status === 0,
    code: r.status,
    out: String(r.stdout || '').trim(),
    err: String(r.stderr || '').trim(),
  };
}

/** Le depot d'un dossier : sa racine, ou null si le dossier n'en est pas un. */
function gitRacine(dir) {
  const r = git(dir, ['rev-parse', '--show-toplevel']);
  return r.ok ? r.out : null;
}

/**
 * Le depot distant, quel que soit son nom.
 *
 * Chercher `origin` et rien d'autre etait faux des le premier essai : `~/pd-cloud`
 * pousse vers un distant nomme `headmaster`, et l'atelier annoncait « aucun depot
 * distant » en proposant d'en creer un second. On prend `origin` s'il existe — c'est la
 * convention — et sinon le premier venu.
 */
function gitDistant(racine, cfg) {
  // UNE seule lecture : `git remote` puis `git remote get-url` en faisaient deux pour
  // la meme chose, et cette fonction est appelee a chaque rafraichissement du panneau.
  // Le `config` est passe par `gitEtat` quand il l'a deja lu — zero commande de plus.
  const r = cfg !== undefined ? cfg : git(racine, ['config', '--get-regexp', '^remote\\..*\\.url']);
  const tout = {};
  for (const l of ((r && r.out) || '').split('\n')) {
    const m = /^remote\.(.+)\.url (.*)$/.exec(l.trim());
    if (m) tout[m[1]] = m[2];
  }
  const noms = Object.keys(tout);
  if (!noms.length) return null;
  const nom = noms.includes('origin') ? 'origin' : noms[0];
  return { nom, url: tout[nom] };
}

/** Le jeton de sortie du journal : un caractere qu'un message de commit ne contient pas. */
const GIT_SEP = '\x01';

/**
 * L'ETAT D'UN DEPOT EN QUATRE COMMANDES.
 *
 * Il y en avait onze — `status`, `branch`, `branch -r`, `remote`, `remote get-url`,
 * `rev-parse`, `rev-list`, `log`, `for-each-ref`, `tag --points-at`… — et cet etat est
 * relu apres CHAQUE geste et a chaque ouverture de projet. C'est beaucoup de bruit pour
 * une lecture, et sur un depot d'ecole au bout d'une liaison lente, ca se sent.
 *
 * Ce que git sait faire en un seul appel :
 *   - `status --porcelain=v1 -b` : la branche, le suivi, l'avance, le retard, et tous
 *     les fichiers, dans le meme souffle — donc un etat COHERENT, ce que onze appels
 *     separes ne garantissent pas quand un agent ecrit au milieu ;
 *   - `for-each-ref` sur TROIS prefixes a la fois : branches d'ici, branches du
 *     distant, tags, avec pour chacun son objet, sa date et son sujet. Le dernier
 *     commit et les tags poses sur la tete s'en deduisent sans rien redemander ;
 *   - `config --get-regexp` : tous les distants et leurs URL.
 *
 * `core.quotePath=false` : sans lui, `status` rend « r\303\251sume.txt » pour
 * `résumé.txt`, et le `git add` qui suit porte alors sur un fichier qui n'existe pas.
 */
/**
 * LE STATUT SEUL — une commande, et tout ce qu'il faut pour AGIR : la branche, les
 * fichiers a ranger, ce qui se contredit. Les actions (enregistrer, publier) n'ont
 * besoin que de ca ; le reste de `gitEtat` (references, distants) ne sert qu'a
 * DESSINER le panneau, et se lit une fois, apres coup.
 */
function gitStatut(racine) {
  const st = git(racine, ['-c', 'core.quotePath=false',
    'status', '--porcelain=v1', '-b', '--untracked-files=all']);
  const lignes = st.out ? st.out.split('\n') : [];
  const tete = lignes.length && lignes[0].startsWith('##') ? lignes.shift().slice(3) : '';
  const neuf = /No commits yet on (.+)/.exec(tete);
  const branche = neuf ? neuf[1].trim() : ((/^([^.\s]+)/.exec(tete) || [])[1] || '');
  const fichiers = lignes.filter(Boolean).slice(0, 300).map((l) => ({
    etat: l.slice(0, 2),
    // un renomme s'ecrit « ancien -> nouveau » : c'est le nouveau qu'on ajoute
    path: l.slice(3).replace(/^"(.*)"$/, '$1').split(' -> ').pop(),
  }));
  const CONFLIT = ['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'];
  const conflits = fichiers.filter((f) => CONFLIT.includes(f.etat)).map((f) => f.path);
  let fusion = false;
  try { fusion = fs.existsSync(path.join(racine, '.git', 'MERGE_HEAD')); } catch {}
  /**
   * DEUX ETATS QUE GIT CONFOND, ET QU'IL FAUT SEPARER.
   *
   * `status` laisse un fichier en `UU` tant qu'il n'a pas ete RANGE (`git add`), meme
   * une fois corrige : pour git, ranger EST la facon de dire « j'ai tranche ». Mais
   * personne ne tape `git add` depuis un telephone — on corrige le fichier dans
   * l'editeur, et c'est tout. On regarde donc le CONTENU : un fichier qui porte encore
   * `<<<<<<<` se contredit vraiment ; les autres sont prets, et TERMINER les rangera.
   */
  const marques = conflits.filter((p) => {
    try {
      const f = path.join(racine, p);
      if (fs.statSync(f).size > 4000000) return true;   // trop gros pour etre lu : on suppose
      return /^<{7} /m.test(fs.readFileSync(f, 'utf8'));
    } catch { return false; }
  }).slice(0, 40);
  return {
    tete,
    branche,
    vierge: !!neuf,
    files: fichiers,
    conflits,
    marques,
    fusion,
    av: /ahead (\d+)/.exec(tete),
    ar: /behind (\d+)/.exec(tete),
  };
}

/** `racineSue` : le chemin de la racine quand l'appelant vient de le lire — un
 *  `rev-parse` de moins par geste, et il y en avait un a chaque fois. */
function gitEtat(dir, racineSue) {
  const racine = racineSue || gitRacine(dir);
  if (!racine) return { repo: false, dir };
  const s0 = gitStatut(racine);
  const { tete, branche, files: fichiers, conflits, marques, fusion } = s0;

  // TOUTES LES REFERENCES EN UN APPEL : branches d'ici, branches du distant, tags.
  // `%(*objectname)` deréférence un tag annote — c'est le commit qu'il marque.
  const S = GIT_SEP;
  const refs = git(racine, ['for-each-ref', '--sort=-creatordate',
    `--format=%(refname)${S}%(objectname:short)${S}%(*objectname:short)${S}`
    + `%(creatordate:relative)${S}%(contents:subject)`,
    'refs/heads', 'refs/remotes', 'refs/tags']);
  const cfg = git(racine, ['config', '--get-regexp', '^remote\\..*\\.url']);
  const rem = gitDistant(racine, cfg);

  const branches = [];
  const distantes = [];
  const brut = [];
  for (const l of (refs.ok && refs.out ? refs.out.split('\n') : [])) {
    if (!l) continue;
    const b = l.split(S);
    const nom = b[0] || '';
    if (nom.startsWith('refs/heads/')) branches.push(nom.slice(11));
    else if (nom.startsWith('refs/remotes/')) distantes.push(nom.slice(13));
    else if (nom.startsWith('refs/tags/')) {
      brut.push({ nom: nom.slice(10), sur: b[2] || b[1] || '', quand: b[3] || '' });
    }
  }
  branches.sort();
  // le commit de la tete : c'est celui de la branche courante, deja lu ci-dessus
  const moi = (refs.ok && refs.out ? refs.out.split('\n') : [])
    .map((l) => l.split(S)).find((b) => b[0] === 'refs/heads/' + branche) || [];
  const la = TAGS_LA.has(racine) ? TAGS_LA.get(racine) : null;
  const tags = brut.slice(0, 60).map((t) => ({
    nom: t.nom, quand: t.quand,
    tete: !!moi[1] && t.sur === moi[1],
    la: la ? la.includes(t.nom) : null,
  }));

  const loin = rem ? distantes.filter((x) => x.startsWith(rem.nom + '/') && !x.endsWith('/HEAD'))
    .map((x) => x.slice(rem.nom.length + 1)).filter((x) => x && !branches.includes(x)).slice(0, 200)
    : [];

  // SANS BRANCHE DE SUIVI, `status -b` ne dit NI l'avance NI le retard : il n'a rien a
  // quoi se comparer. On ne compte a la main que dans ce cas-la — `push -u` pose le
  // suivi, donc ca n'arrive qu'une fois, sur un depot qu'on n'a jamais publie d'ici.
  let avance = s0.av ? Number(s0.av[1]) : 0;
  let retard = s0.ar ? Number(s0.ar[1]) : 0;
  if (!tete.includes('...') && rem && branche
      && distantes.includes(`${rem.nom}/${branche}`)) {
    const c = git(racine, ['rev-list', '--left-right', '--count',
      `${branche}...${rem.nom}/${branche}`]);
    const n = c.ok ? c.out.trim().split(/\s+/).map(Number) : [];
    if (n.length === 2 && !n.some(isNaN)) { avance = n[0]; retard = n[1]; }
  }

  return {
    repo: true,
    dir: racine,
    branch: branche,
    suivi: tete.includes('...'),
    ahead: avance,
    behind: retard,
    // L'URL porte le jeton (`https://user:jeton@github.com/...`) : la renvoyer telle
    // quelle mettrait le jeton d'Antoine dans le HTML d'une page servie sans token.
    remote: rem ? rem.url.replace(/\/\/[^@/]*@/, '//') : '',
    remoteNom: rem ? rem.nom : '',
    branches,
    distantes: loin,
    vierge: s0.vierge,
    files: fichiers,
    tags,
    tagsLus: la !== null,
    fusion,
    conflits,
    marques,
    last: moi.length ? { sha: moi[1], msg: moi[4] || '', when: moi[3] || '' } : null,
  };
}

/**
 * UN DEPOT QUI N'A QU'UNE BRANCHE EN VUE. `git clone --depth`, ou `--single-branch`,
 * pose un refspec restreint (`+refs/heads/main:refs/remotes/origin/main`) : les autres
 * branches du distant ne sont JAMAIS rapatriees, et le choix de branche n'en propose
 * qu'une pour toujours. On elargit le refspec avant d'aller chercher — c'est la
 * reparation documentee (`git remote set-branches <nom> '*'`), et elle est sans effet
 * sur un depot deja complet.
 */
function elargitRefspec(racine) {
  const r = gitDistant(racine);
  if (!r) return;
  const fs0 = git(racine, ['config', '--get-all', `remote.${r.nom}.fetch`]);
  const lignes = (fs0.out || '').split('\n').filter(Boolean);
  if (lignes.some((l) => l.includes('refs/heads/*'))) return;   // deja large
  git(racine, ['remote', 'set-branches', r.nom, '*']);
}

/**
 * Un nom de branche acceptable. Le premier filtre est a nous — c'est lui qui rend un
 * message lisible —, le second est celui de git (`check-ref-format`), qui connait les
 * regles qu'on oublie : pas de `..`, pas de fin en `.lock`, pas de `@{`.
 */
function brancheOk(racine, nom) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._\/-]{0,79}$/.test(nom)) return false;
  return !/\.\.|\/\/|\.lock$|\/$/.test(nom);
  // `git check-ref-format --branch` disait la meme chose en une commande de plus —
  // et elle tombait en plein PUBLIER, qui ne doit lancer QUE son push. Ce jeu de
  // caracteres exclut deja tout ce que git refuse (`@{`, `~`, `^`, `:`, l'espace).
}

/**
 * ENREGISTRER, C'EST UN `git add` PAR FICHIER MODIFIE — puis le commit.
 *
 * `git add -A` (ou `add .`) tient en une ligne mais range TOUT ce qui traine dans le
 * dossier, y compris ce qu'on n'a pas regarde : un binaire pose par un `make`, un
 * dossier de dependances. En nommant les fichiers un par un, on range exactement ce que
 * le panneau affichait — ce qu'on a vu avant de taper le bouton.
 *
 * Les chemins arrivent bruts (`core.quotePath=false` cote `status`) et partent en
 * tableau d'arguments : aucun shell, donc ni espace ni accent ne pose de probleme.
 */
function gitRange(racine, fichiers) {
  for (const f of fichiers.slice(0, 200)) {
    const r = git(racine, ['add', '--', f]);
    if (!r.ok) return { ok: false, err: (r.err || r.out || 'git add a echoue').slice(0, 300), f };
  }
  return { ok: true };
}

/**
 * UN NOM DE TAG ACCEPTABLE. Meme facon de faire que pour une branche : un premier filtre
 * a nous, qui rend un refus lisible, puis celui de git, qui connait les regles qu'on
 * oublie (`..`, `.lock`, `@{`).
 */
function tagOk(racine, nom) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._\/-]{0,79}$/.test(nom)) return false;
  return !/\.\.|\/\/|\.lock$|\/$/.test(nom);
  // `git check-ref-format` disait la meme chose en une commande de plus : ce jeu de
  // caracteres exclut deja tout ce qu'il refuse (`@{`, `~`, `^`, `:`, l'espace).
}

/**
 * LES TAGS QUI SONT DEJA SUR LE DISTANT.
 *
 * Rien dans un depot local ne distingue un tag qu'on vient de poser d'un tag deja
 * publie : les deux vivent dans `refs/tags`. Or c'est LA question — a l'EPITA, un TP
 * est ramasse sur son tag, et « il est parti ? » ne se devine pas. Seul `ls-remote`
 * repond, et c'est un appel reseau : on ne le fait qu'a l'ouverture du panneau
 * (`?fetch=1`), en meme temps que le fetch, et on garde la reponse.
 *
 * `null` (jamais demande) et `[]` (demande, aucun tag la-bas) ne veulent pas dire la
 * meme chose : l'ecran affiche « ? » dans le premier cas, et ne ment pas.
 */
const TAGS_LA = new Map();

function relitTagsDistants(racine) {
  const rem = gitDistant(racine);
  if (!rem) return;
  const r = git(racine, ['ls-remote', '--tags', rem.nom], 30000);
  if (!r.ok) return;
  const noms = (r.out || '').split('\n')
    .map((l) => (l.split('refs/tags/')[1] || '').replace(/\^\{\}$/, '').trim())
    .filter(Boolean);
  TAGS_LA.set(racine, [...new Set(noms)]);
}

/**
 * Creer le depot sur GitHub. Le jeton vit dans `~/.git-credentials` (helper `store`) et
 * ne sort JAMAIS d'ici : la page demande un nom, le serveur fait l'appel.
 */
function githubJeton() {
  try {
    const l = fs.readFileSync(path.join(os.homedir(), '.git-credentials'), 'utf8');
    const m = /https:\/\/([^:]+):([^@]+)@github\.com/.exec(l);
    return m ? { user: decodeURIComponent(m[1]), token: decodeURIComponent(m[2]) } : null;
  } catch { return null; }
}

function githubCreer(nom, prive) {
  const id = githubJeton();
  if (!id) return Promise.resolve({ error: 'aucun jeton GitHub dans ~/.git-credentials' });
  const corps = JSON.stringify({
    name: nom,
    private: prive !== false,
    description: 'cree depuis l atelier',
  });
  return new Promise((resolve) => {
    const req = https.request({
      host: 'api.github.com', path: '/user/repos', method: 'POST',
      headers: {
        authorization: 'Bearer ' + id.token,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(corps),
        'user-agent': 'phone-director',
      },
    }, (r) => {
      let t = '';
      r.on('data', (c) => { t += c; });
      r.on('end', () => {
        let j = null;
        try { j = JSON.parse(t); } catch {}
        if (r.statusCode === 201 && j && j.clone_url) {
          return resolve({ url: j.clone_url, nom: j.full_name, prive: !!j.private, user: id.user });
        }
        // 422 : le nom est deja pris. 401/403 : le jeton n'a pas la portee `repo`.
        resolve({ error: (j && (j.message
          || (j.errors && j.errors[0] && j.errors[0].message)))
          || ('GitHub a repondu ' + r.statusCode) });
      });
    });
    req.on('error', (e) => resolve({ error: String(e.message || e) }));
    req.setTimeout(20000, () => { req.destroy(); resolve({ error: 'GitHub ne repond pas' }); });
    req.end(corps);
  });
}

function send(res, code, body, headers) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, {
    'content-type': typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json' : 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(data);
}

/* ====================================================== LES PIECES STATIQUES ===
 * COMPRESSEES, ET REVALIDEES AU LIEU D'ETRE RETELECHARGEES.
 *
 * Mesure du 20 octobre 2026 : ouvrir l'app telechargeait 5,7 Mo — `index.html` (512 ko),
 * la console de l'arcade avec ses quatre fichiers de donjon (1 Mo), le fond d'ecran deux
 * fois (1,4 Mo) et l'instantane des agents (2,1 Mo) — et les retelechargeait ENTIEREMENT
 * a chaque ouverture : aucune reponse ne portait `etag` ni `content-encoding`, et les
 * cadres etaient ouverts avec `?v=Date.now()`, ce qui interdit tout cache par
 * construction. Sur un iPad en 4G c'est la moitie du temps de chargement, et chaque
 * octet retelecharge est aussi un octet a decoder dans le meme process WebKit que le
 * carnet — d'ou les carres noirs quand WebKit lache ses tuiles.
 *
 * `no-cache` n'est pas `no-store` : le navigateur GARDE la piece et demande seulement si
 * elle a change. Tant que rien n'a bouge, la reponse est un `304` de zero octet.
 *
 * Le gzip est garde en memoire par signature : recompresser 512 ko a chaque ouverture
 * couterait, sur les deux coeurs de ce VPS, plus que le reseau qu'on economise.
 */
const GZ_TEXTE = /^(?:text\/|application\/(?:javascript|json|manifest))/;
const GZ_CACHE = new Map();      // fichier+signature -> gzip

/**
 * LA SIGNATURE DE L'INTERFACE SERVIE, posee dans les pages a la place de
 * `?v=Date.now()`. Elle ne change que quand un fichier de `public/` change — et comme
 * toute modification de `public/` relance le serveur (voir `watchSources`), la calculer
 * au demarrage suffit.
 */
const PD_STAMP = (() => {
  let n = 0;
  try {
    const d = path.join(SKILL_DIR, 'public');
    for (const f of fs.readdirSync(d)) {
      if (!/\.(?:html|js|css)$/.test(f)) continue;
      const st = fs.statSync(path.join(d, f));
      if (st.mtimeMs > n) n = st.mtimeMs;
    }
  } catch {}
  return Math.round(n || Date.now()).toString(36);
})();

/**
 * Un fichier servi avec son `etag` et son gzip. `remplace` : les quelques octets a
 * reecrire au vol (la signature des cadres, dans `index.html`).
 */
function envoieStatique(req, res, file, type, remplace) {
  let st;
  try { st = fs.statSync(file); } catch { return send(res, 404, { error: 'piece absente' }); }
  const sig = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
  const tetes = { 'content-type': type, etag: sig, 'cache-control': 'no-cache' };
  if (String(req.headers['if-none-match'] || '').includes(sig)) {
    res.writeHead(304, tetes);
    return res.end();
  }
  let body = fs.readFileSync(file);
  if (remplace) body = Buffer.from(String(body).split(remplace[0]).join(remplace[1]), 'utf8');
  if (/gzip/.test(String(req.headers['accept-encoding'] || ''))
      && body.length > 1400 && GZ_TEXTE.test(type)) {
    const cle = file + sig;
    let gz = GZ_CACHE.get(cle);
    if (!gz) {
      gz = require('zlib').gzipSync(body, { level: 6 });
      if (GZ_CACHE.size > 12) GZ_CACHE.clear();   // le code a change : les vieux ne servent plus
      GZ_CACHE.set(cle, gz);
    }
    return send(res, 200, gz, { ...tetes, 'content-encoding': 'gzip', vary: 'accept-encoding' });
  }
  return send(res, 200, body, tetes);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('corps trop volumineux')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('JSON invalide')); }
    });
    req.on('error', reject);
  });
}

const EXT_BY_MIME = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
  'image/gif': 'gif', 'image/webp': 'webp', 'image/heic': 'heic',
};

/**
 * Ecrit les pieces jointes dans uploads/ et rend leurs chemins. Le nom d'origine est
 * conserve (prefixe d'un horodatage pour eviter les collisions) : un agent qui lit
 * `contrat-2026.pdf` sait de quoi il s'agit, `a3f1.bin` ne lui apprend rien.
 * Le nom est nettoye — un `/` ou un `..` venu du telephone ecrirait hors du dossier.
 */
function saveImages(images) {
  const out = [];
  for (const img of images || []) {
    const m = /^data:([^;]*);base64,(.*)$/s.exec(img.dataUrl || '');
    if (!m) continue;
    const raw = String(img.name || '').replace(/[/\\]/g, '_').replace(/^\.+/, '').slice(-90).trim();
    const ext = EXT_BY_MIME[m[1].toLowerCase()] || (raw.includes('.') ? raw.split('.').pop() : 'bin');
    // Un nom SANS extension rend l'image illisible a l'agent : `Read` la prend pour du
    // texte et lui deverse le JPEG en clair (vecu avec les recadrages du lasso, nommes
    // « cours.pdf · p.12 »). On la lui pose donc, quand le nom n'en porte pas deja une.
    // l'extension doit commencer par une LETTRE : « cours.pdf · p.12 » finit par « .12 »,
    // ce qui ressemble a une extension sans en etre une — le premier essai passait a cote
    const nomme = raw && /\.[A-Za-z][A-Za-z0-9]{0,4}$/.test(raw);
    const name = raw ? (nomme ? raw : `${raw}.${ext}`) : `${shortId()}.${ext}`;
    const file = path.join(UPLOADS_DIR, `${Date.now()}-${shortId()}-${name}`);
    fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
    out.push(file);
  }
  return out;
}

/**
 * Fichiers deja sur le disque, joints par leur chemin plutot que televerses. C'est la
 * sortie pour les gros fichiers : au-dela de quelques megaoctets, les faire transiter
 * en base64 depuis le navigateur n'a aucun sens quand ils sont deja la.
 */
function keepPaths(paths) {
  const out = [];
  for (const p of paths || []) {
    const full = path.resolve(expandHome(p));
    try { if (fs.statSync(full).isFile()) out.push(full); } catch {}
  }
  return out;
}

function targetsOf(body) {
  const ids = body.targets === 'all' || !body.targets
    ? [...agents.keys()]
    : (Array.isArray(body.targets) ? body.targets : [body.targets]);
  return ids.map((id) => agents.get(id)).filter(Boolean);
}

// ---------- l'onglet navigateur : ce dont l'agent parle, montre a cote ----------
// Un lien cite dans une reponse ne s'ouvre pas au pouce sans quitter l'app. Le serveur
// va donc chercher la page ICI, et le telephone en tire soit un cadre (si le site
// accepte d'etre encadre), soit une fiche — titre, image, resume. Ce qui decide, ce
// sont les en-tetes : Amazon et consorts refusent l'iframe, et un cadre blanc n'aurait
// rien dit de pourquoi.
const LINK_CACHE = new Map();            // url demandee -> { at, meta }
const LINK_TTL = 30 * 60 * 1000;
const LINK_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 '
  + '(KHTML, like Gecko) Version/17.4 Safari/605.1.15';

/**
 * Une adresse qui pointe sur le poste ou le reseau local. Elle n'est PAS refusee :
 * elle est relayee (`/api/local`). Le telephone ne peut pas l'atteindre lui-meme —
 * son « localhost » est le sien, pas celui du Mac — et une page `http` dans une page
 * `https` est de toute facon bloquee par le navigateur (contenu mixte). C'est donc le
 * serveur qui va la chercher et la ressert sous SA propre origine.
 */
function linkPrive(host) {
  const h = String(host || '').toLowerCase();
  return h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.ts.net')
    || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^169\.254\./.test(h);
}

/**
 * Le corps de la reponse en texte. On coupe la page a 400 ko : un flux gzip tronque
 * fait echouer `gunzipSync`, d'ou `Z_SYNC_FLUSH` — on garde ce qui a ete decode.
 */
function linkTexte(buf, encodage) {
  const enc = String(encodage || '').toLowerCase();
  const zlib = require('zlib');
  const doux = { finishFlush: zlib.constants.Z_SYNC_FLUSH };
  try {
    if (enc.includes('br')) {
      return zlib.brotliDecompressSync(buf, { finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH }).toString('utf8');
    }
    if (enc.includes('gzip')) return zlib.gunzipSync(buf, doux).toString('utf8');
    if (enc.includes('deflate')) return zlib.inflateSync(buf, doux).toString('utf8');
  } catch { return ''; }
  return buf.toString('utf8');
}

/**
 * Va chercher la page. `http.request` et pas `fetch` : undici coupe a 300 s sur les
 * en-tetes (voir les pieges du skill), et ici on veut au contraire un delai COURT —
 * une page qui ne repond pas en 9 s ne s'affichera pas.
 */
function linkGet(target, depth) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(target); } catch { return resolve({ error: 'adresse invalide' }); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return resolve({ error: 'protocole refuse' });
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, {
      method: 'GET',
      headers: {
        'user-agent': LINK_UA,
        accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        'accept-language': 'fr-FR,fr;q=0.9,en;q=0.8',
      },
      timeout: 9000,
    }, (res) => {
      const code = res.statusCode || 0;
      const loc = res.headers.location;
      if (code >= 300 && code < 400 && loc && depth < 4) {
        res.resume();
        let next;
        try { next = new URL(loc, u).toString(); } catch { next = ''; }
        if (next) return resolve(linkGet(next, depth + 1));
      }
      const type = String(res.headers['content-type'] || '');
      // un PDF, une image : il n'y a pas d'entete a lire, le lien seul fera l'affaire
      if (!/html|xml|text/i.test(type)) {
        res.resume();
        return resolve({ url: u.toString(), status: code, headers: res.headers, body: '', type });
      }
      // Les octets, pas du texte : la plupart des gros sites repondent en gzip meme
      // sans qu'on le demande (Amazon le fait), et decoder en utf8 au fil de l'eau
      // rendait une bouillie ou l'on ne trouvait ni titre ni image.
      const morceaux = [];
      let taille = 0;
      res.on('data', (c) => {
        taille += c.length;
        if (taille < 400 * 1024) morceaux.push(c);
        else res.destroy();          // l'entete d'une page tient dans ses premiers ko
      });
      let rendu = false;
      const fin = () => {
        if (rendu) return;
        rendu = true;
        resolve({
          url: u.toString(), status: code, headers: res.headers, type,
          body: linkTexte(Buffer.concat(morceaux), res.headers['content-encoding']),
        });
      };
      res.on('end', fin);
      res.on('close', fin);
      res.on('error', fin);
    });
    req.on('timeout', () => { req.destroy(); resolve({ error: 'delai depasse' }); });
    req.on('error', (e) => resolve({ error: String((e && e.message) || e) }));
    req.end();
  });
}

const HTML_ENTS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'" };
function unent(s) {
  return String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name) => {
    const k = name.toLowerCase();
    if (HTML_ENTS[k]) return HTML_ENTS[k];
    if (k[0] === '#') {
      const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return Number.isFinite(n) ? String.fromCharCode(n) : whole;
    }
    return whole;
  });
}

/** La valeur d'une balise `<meta property=… content=…>`, dans l'ordre ou on la prefere. */
function metaTag(html, noms) {
  for (const nom of noms) {
    const re = new RegExp('<meta[^>]+(?:property|name|itemprop)=["\']' + nom + '["\'][^>]*>', 'i');
    const tag = (re.exec(html) || [])[0];
    if (!tag) continue;
    const m = /content=["']([^"']*)["']/i.exec(tag);
    if (m && m[1].trim()) return unent(m[1]).trim();
  }
  return '';
}

/**
 * Le site accepte-t-il d'etre encadre ? `x-frame-options` present = non, sans nuance
 * (SAMEORIGIN vaut non depuis ici). `frame-ancestors` ne dit oui que s'il porte `*`.
 */
function linkFrameable(headers) {
  if (headers['x-frame-options']) return false;
  const csp = String(headers['content-security-policy'] || '');
  const m = /frame-ancestors([^;]*)/i.exec(csp);
  if (m) return /(^|\s)\*(\s|$)/.test(m[1]);
  return true;
}

/**
 * La photo principale d'une fiche produit. Sur Amazon — qui n'a **pas** d'`og:image` —
 * c'est la balise `id="landingImage"` : elle porte la grande version dans
 * `data-old-hires`, et sinon toutes les tailles dans `data-a-dynamic-image`, dont on
 * prend la plus large. C'est le seul moyen sur de tomber sur le produit : `image_src`
 * et la premiere `<img>` de la page rendent souvent une vignette d'a cote.
 */
function linkImageProduit(html) {
  let i = html.indexOf('id="landingImage"');
  if (i < 0) i = html.indexOf('data-a-image-name="landingImage"');
  if (i < 0) return '';
  const deb = html.lastIndexOf('<img', i);
  if (deb < 0) return '';
  // les attributs d'Amazon echappent leurs `>` (`&gt;` dans `onload`) : le premier `>`
  // apres la balise est donc bien sa fin
  const tag = html.slice(deb, html.indexOf('>', i) + 1);
  const hires = /data-old-hires=["']([^"']+)["']/i.exec(tag);
  if (hires && hires[1].trim()) return unent(hires[1]);
  const dyn = /data-a-dynamic-image=["']([^"']+)["']/i.exec(tag);
  if (dyn) {
    try {
      const tailles = JSON.parse(unent(dyn[1]));
      let mieux = '';
      let large = 0;
      for (const [u, wh] of Object.entries(tailles)) {
        const w = Array.isArray(wh) ? Number(wh[0]) || 0 : 0;
        if (w > large) { large = w; mieux = u; }
      }
      if (mieux) return mieux;
    } catch {}
  }
  const src = /\ssrc=["'](https?:[^"']+)["']/i.exec(tag);
  return src ? unent(src[1]) : '';
}

/**
 * L'image quand la page n'a pas d'`og:image` — c'est le cas des fiches produit Amazon,
 * ou la photo est justement la seule chose qu'on veuille voir au telephone. On ecarte
 * les logos, sprites et pixels de suivi : une icone de 1 px en pleine largeur serait
 * pire que pas d'image du tout.
 */
function linkImage(html) {
  const produit = linkImageProduit(html);
  if (produit) return produit;
  const hires = /data-(?:old-hires|a-hires)=["']([^"']+)["']/i.exec(html);
  if (hires) return unent(hires[1]);
  const src = /<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/i.exec(html);
  if (src) return unent(src[1]);
  const re = /<img[^>]+src=["'](https?:\/\/[^"']+\.(?:jpe?g|png|webp)(?:\?[^"']*)?)["'][^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const u = unent(m[1]);
    if (/sprite|logo|icon|pixel|avatar|1x1|blank|transparent/i.test(u)) continue;
    return u;
  }
  return '';
}

/**
 * Le prix affiche sur la page. Amazon le coupe en deux balises voisines (partie entiere
 * et centimes) ; `a-offscreen` — la version lue par les lecteurs d'ecran — sert de
 * secours, et les fiches balisees proprement portent une meta.
 */
function linkPrix(html) {
  const w = /a-price-whole["']>([\d\s.,\u00a0]{1,12})</i.exec(html);
  if (w) {
    const f = /a-price-fraction["']>(\d{1,2})</i.exec(html);
    const ent = w[1].replace(/[.,\s\u00a0]+$/, '').trim();
    if (ent) return ent + (f ? ',' + f[1] : '') + ' \u20ac';
  }
  const off = /class=["']a-offscreen["']>([^<]{2,24})</i.exec(html);
  if (off && /\d/.test(off[1])) return unent(off[1]).trim();
  const meta = metaTag(html, ['product:price:amount', 'og:price:amount', 'price']);
  if (meta && /\d/.test(meta)) {
    const dev = metaTag(html, ['product:price:currency', 'og:price:currency']).toUpperCase();
    return meta + (dev === 'EUR' ? ' \u20ac' : dev === 'USD' ? ' $' : dev ? ' ' + dev : '');
  }
  return '';
}

/** « livre mercredi 26 aout » : c'est ce qu'on regarde juste apres le prix. */
function linkLivraison(html) {
  const m = /data-csa-c-delivery-time=["']([^"']{3,60})["']/i.exec(html);
  return m ? unent(m[1]).trim() : '';
}

/**
 * Une page qui ne repond pas ce qu'on croit. Deux cas a distinguer, parce qu'ils ne se
 * corrigent pas pareil : **bloquee** (Cloudflare et consorts — la page existe, c'est
 * nous qu'on ecarte : 403, 202, « Just a moment… ») et **morte** (404). Dans les deux
 * cas le titre lu ne vaut rien — « Just a moment... », « Page Not Found » — et le
 * telephone affichera plutot le bout d'adresse, qui dit au moins de quoi parlait le lien.
 */
const BOT_TITRES = /^(just a moment|un instant|attention required|checking your browser|verify(ing)? you are human|access denied|are you a robot|error 10\d\d)/i;
const MORT_TITRES = /^(404|410|page not found|page introuvable|not found|oups|oops)\b|\b40[34] (page )?(not found|introuvable)/i;

function linkEtat(status, titre) {
  const t = String(titre || '').trim();
  const bloque = status === 202 || status === 403 || status === 429 || status === 503
    || BOT_TITRES.test(t);
  const mort = !bloque && (status === 404 || status === 410 || status >= 500
    || MORT_TITRES.test(t));
  return { bloque, mort };
}

/**
 * Le chemin du relais pour une adresse locale. On garde le schema en premier segment :
 * un serveur de dev repond en `http`, mais pas tous (certificat auto-signe compris).
 * Le CHEMIN est recopie tel quel — c'est ce qui fait que les liens relatifs de la page
 * ("assets/app.js") retombent tout seuls au bon endroit dans le relais.
 */
function localPath(u) {
  return '/api/local/' + u.protocol.replace(':', '') + '/' + u.host + u.pathname + u.search;
}

/**
 * Le token, s'il y en a un. Les adresses reecrites dans la page relayee sont demandees
 * par le navigateur lui-meme (feuille de style, image, script) : sans le token elles se
 * feraient toutes refuser en 401, et la page arriverait nue.
 */
function localTok(chemin) {
  return TOKEN ? chemin + (chemin.includes('?') ? '&' : '?') + 'token=' + TOKEN : chemin;
}

/**
 * Une page relayee est reservee dans NOTRE page : les adresses absolues du meme site
 * et surtout les adresses **a la racine** (`/style.css`) doivent repasser par le relais,
 * sinon le telephone irait les chercher chez lui. Les adresses relatives, elles, n'ont
 * besoin de rien : le chemin du relais recopie celui de la page.
 */
function localReecrit(html, u) {
  const base = '/api/local/' + u.protocol.replace(':', '') + '/' + u.host;
  const origine = new RegExp(u.protocol + '//' + u.host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  // L'ordre compte : les adresses A LA RACINE d'abord, l'origine absolue ENSUITE.
  // L'inverse prefixait deux fois — `http://localhost:8123/x` devenait
  // `/api/local/http/localhost:8123/x`, que la regle suivante reprefixait aussitot.
  return String(html)
    // href="/x"  src='/x'  action="/x" — le `//` d'une adresse sans schema est exclu
    .replace(/\b(href|src|action|poster|data-src)=(["'])\/(?!\/)/gi, (m, a, q) => a + '=' + q + base + '/')
    .replace(origine, base)
    // srcset="/a 1x, /b 2x" : plusieurs adresses dans un seul attribut
    .replace(/\bsrcset=(["'])([^"']*)\1/gi, (m, q, v) => 'srcset=' + q
      + v.split(',').map((x) => x.replace(/^(\s*)\/(?!\/)/, '$1' + base + '/')).join(',') + q)
    // le token EN DERNIER : pose plus tot, il manquerait a tout ce que les regles
    // suivantes reecrivent (c'etait le cas de `srcset`, dont les images arrivaient nues)
    .replace(new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^"\'\\s>]*', 'g'), (x) => localTok(x));
}

/** Ce que le telephone affichera du lien : titre, image, resume, et encadrable ou non. */
function linkFiche(r, demande) {
  const html = r.body || '';
  // 600 caracteres, pas 300 : un titre de fiche Amazon les depasse, et une borne trop
  // courte ne rendait AUCUN titre (la balise n'etait plus reconnue du tout).
  const titre = metaTag(html, ['og:title', 'twitter:title'])
    || unent(((/<title[^>]*>([\s\S]{0,600}?)<\/title>/i.exec(html) || [])[1] || '')).trim();
  let image = metaTag(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'image'])
    || linkImage(html);
  if (image) { try { image = new URL(image, r.url).toString(); } catch { image = ''; } }
  let host = '';
  try { host = new URL(r.url).host.replace(/^www\./, ''); } catch {}
  const etat = linkEtat(r.status || 0, titre);
  const fiche = {
    asked: demande,
    url: r.url,
    host,
    status: r.status || 0,
    blocked: etat.bloque,
    dead: etat.mort,
    // un titre de page d'erreur ou de mur anti-robot ne dit rien du lien : on le laisse
    // vide, le telephone montrera le bout d'adresse a la place
    title: (etat.bloque || etat.mort ? '' : titre || host).slice(0, 200),
    desc: metaTag(html, ['og:description', 'description', 'twitter:description']).slice(0, 400),
    image,
    site: metaTag(html, ['og:site_name']),
    price: linkPrix(html),
    delivery: linkLivraison(html),
    frameable: linkFrameable(r.headers || {}),
  };
  // Une page locale est toujours encadrable : c'est NOUS qui la resservons, sous notre
  // propre origine et en https — ni refus d'iframe, ni contenu mixte a craindre.
  try {
    const u = new URL(r.url);
    if (linkPrive(u.hostname)) { fiche.local = true; fiche.proxy = localPath(u); fiche.frameable = true; }
  } catch {}
  return fiche;
}

/* ===========================================================================
   ASSEMBLER DU 68000
   ===========================================================================
   L'atelier EXECUTE l'assembleur dans le navigateur (Musashi compile en WebAssembly,
   `public/vendor/`) : un pas d'instruction ne coute alors aucun aller-retour, et c'est
   la seule facon d'avoir un pas-a-pas vivant depuis un telephone en 4G. Le serveur ne
   fait qu'une chose ici : ASSEMBLER, parce qu'aucun assembleur 68000 serieux n'existe
   en JavaScript.

   C'est `vasm` en syntaxe Motorola, et NON le `m68k-linux-gnu-as` que propose apt :
   `as` veut la syntaxe GNU (`.org`, `%d0`, `|` pour commenter), pas celle qu'on
   apprend et qu'on ecrit — `ORG $1000`, `DC.W`, `*` pour commenter. Donner l'un pour
   l'autre, c'est refuser la premiere ligne de tous les programmes du cours.

   Le binaire de vasm n'est PAS dans le depot : c'est un ELF Linux, il n'aurait aucun
   sens du cote Mac. Il s'installe a part (voir RUNBOOK.md) ; absent, la route le dit
   en clair au lieu de rendre un echec muet. */

// Les mots d'EASy68K que vasm ne connait pas, en macros. Ce prelude est PREPENDE a la
// source : il decale donc toutes les lignes, d'ou `ASM_DECAL`, retranche de tout ce qui
/* ──────────────────────────────────────────────────────────────────────────────
 * YOUTUBE — LA RECHERCHE SE FAIT ICI, LE LECTEUR VIENT DE CHEZ EUX (27 nov. 2026)
 *
 * La cartouche `/jeu/tube/` encadre le lecteur de YouTube, et rien d'autre. Trois
 * choses decident de tout, et aucune ne se voit depuis la page :
 *
 *  1. **`youtube.com` NE S'ENCADRE PAS.** L'accueil, `/results` et `/watch` repondent
 *     `x-frame-options: SAMEORIGIN` : un cadre pose dessus reste BLANC et muet, sans
 *     une erreur ni un evenement. Seul **`/embed/<id>`** est sans cet en-tete — c'est
 *     la seule adresse qu'on donne a un iframe, et c'est pour cela que la liste,
 *     elle, doit etre a NOUS.
 *  2. **LE NAVIGATEUR NE PEUT PAS CHERCHER** : youtube.com n'autorise aucune origine
 *     en CORS. La requete part donc du VPS, par cette route.
 *  3. **ET SANS COOKIE DE CONSENTEMENT, YOUTUBE REPOND UN MUR** : 200, 1,8 Mo de page,
 *     et ZERO resultat — ce qui se lit comme « rien trouve » alors que la requete n'a
 *     jamais ete lue. `CONSENT=YES+cb` suffit (mesure : 0 video sans lui, 45 avec, sur
 *     la meme requete).
 *
 * On parle a **InnerTube**, l'API que la page de YouTube s'adresse a elle-meme, et non
 * a `/results` : la meme donnee en 700 ko de JSON structure au lieu de 1,6 Mo de HTML
 * ou il faut peigner `ytInitialData` a la regex — et ou le bloc utile commence au
 * 909e kilo-octet, donc hors de portee de la coupe a 400 ko de `linkGet`. Ni cle, ni
 * quota. Mais c'est une porte non publique : le jour ou elle change, c'est `ytVideos`
 * qu'on vient ouvrir, et le symptome sera « plus aucun resultat ».
 */
const YT_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const YT_CLIENT = { clientName: 'WEB', clientVersion: '2.20241201.00.00', hl: 'fr', gl: 'FR' };
const YT_CACHE = new Map();
const YT_TTL = 10 * 60 * 1000;

/**
 * Un POST a InnerTube. `http.request` et pas `fetch` : meme raison que `linkGet` —
 * undici a ses propres delais, et ici on veut un delai COURT et maitrise. On lit
 * jusqu'a 4 Mo : la reponse en fait 700 ko, et la coupe de `linkGet` (400 ko) rendrait
 * un JSON tronque, donc illisible — un `JSON.parse` qui echoue ne dit pas pourquoi.
 */
function ytPost(chemin, corps) {
  return new Promise((resolve) => {
    const data = Buffer.from(JSON.stringify(corps), 'utf8');
    const req = https.request({
      hostname: 'www.youtube.com', path: chemin, method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': data.length,
        'user-agent': YT_UA,
        'accept-encoding': 'gzip, deflate',
        'accept-language': 'fr-FR,fr;q=0.9',
        // Le cookie du point 3 : sans lui la requete n'est jamais lue.
        cookie: 'CONSENT=YES+cb',
        'x-youtube-client-name': '1',
        'x-youtube-client-version': YT_CLIENT.clientVersion,
      },
      timeout: 12000,
    }, (res) => {
      const bouts = [];
      let taille = 0;
      res.on('data', (c) => {
        taille += c.length;
        if (taille < 4 * 1024 * 1024) bouts.push(c);
        else res.destroy();
      });
      let rendu = false;
      const fin = () => {
        if (rendu) return;
        rendu = true;
        resolve({
          status: res.statusCode || 0,
          body: linkTexte(Buffer.concat(bouts), res.headers['content-encoding']),
        });
      };
      res.on('end', fin);
      res.on('close', fin);
      res.on('error', fin);
    });
    req.on('timeout', () => { req.destroy(); resolve({ error: 'YouTube ne repond pas' }); });
    req.on('error', (e) => resolve({ error: String((e && e.message) || e) }));
    req.end(data);
  });
}

/** Le texte d'un noeud InnerTube : tantot `simpleText`, tantot une suite de `runs`. */
function ytTexte(n) {
  if (!n || typeof n !== 'object') return '';
  if (typeof n.simpleText === 'string') return n.simpleText;
  if (Array.isArray(n.runs)) return n.runs.map((x) => (x && x.text) || '').join('');
  return '';
}

/**
 * Les videos d'une reponse InnerTube, par une marche en profondeur.
 *
 * ON NE SUIT PAS UN CHEMIN, ON CHERCHE UNE FORME : les resultats sont enfouis sous six
 * niveaux de `contents` / `sectionListRenderer` / `itemSectionRenderer`, et la pile
 * change d'une requete a l'autre — une publicite, un bandeau « les internautes
 * recherchent aussi » ou une etagere de chaine s'y intercalent. Un chemin ecrit en dur
 * marche le jour ou on l'ecrit. On ne ramasse que les `videoRenderer` : un short
 * (`reelItemRenderer`) n'a ni duree ni chaine a afficher.
 */
function ytVideos(obj, out) {
  if (!obj || typeof obj !== 'object' || out.length >= 30) return out;
  if (Array.isArray(obj)) {
    for (const v of obj) ytVideos(v, out);
    return out;
  }
  const r = obj.videoRenderer;
  if (r && typeof r.videoId === 'string') {
    out.push({
      id: r.videoId,
      titre: ytTexte(r.title),
      chaine: ytTexte(r.ownerText) || ytTexte(r.longBylineText),
      // Pas de duree = un DIRECT. C'est la seule facon de le savoir ici, et la page
      // affiche une pastille rouge au lieu d'une case vide.
      duree: ytTexte(r.lengthText),
      vues: ytTexte(r.shortViewCountText),
      quand: ytTexte(r.publishedTimeText),
    });
    return out;
  }
  for (const k of Object.keys(obj)) ytVideos(obj[k], out);
  return out;
}

/** La recherche, avec dix minutes de memoire : on retape la meme requete sans cesse. */
async function ytCherche(q) {
  const cle = q.toLowerCase();
  const hit = YT_CACHE.get(cle);
  if (hit && Date.now() - hit.at < YT_TTL) return hit.r;
  const r = await ytPost('/youtubei/v1/search?prettyPrint=false',
    { context: { client: YT_CLIENT }, query: q });
  if (r.error) return { videos: [], error: r.error };
  if (r.status !== 200) return { videos: [], error: 'YouTube a repondu ' + r.status };
  let data;
  try { data = JSON.parse(r.body); } catch { return { videos: [], error: 'reponse illisible' }; }
  const out = { videos: ytVideos(data, []) };
  YT_CACHE.set(cle, { at: Date.now(), r: out });
  if (YT_CACHE.size > 40) YT_CACHE.delete(YT_CACHE.keys().next().value);
  return out;
}

// remonte au navigateur (carte des lignes ET messages d'erreur). Sans cette
// soustraction, la fleche du pas-a-pas se poserait quatre lignes trop bas — et on
// chercherait le bug dans l'emulateur.
const ASM_PRELUDE = [
  'SIMHALT MACRO',
  '        MOVE.B  #9,D0',
  '        TRAP    #15',
  '        ENDM',
];
const ASM_DECAL = ASM_PRELUDE.length;

function vasmBin() {
  const cands = [
    process.env.PD_VASM,
    path.join(os.homedir(), '.local', 'bin', 'vasmm68k_mot'),
    '/usr/local/bin/vasmm68k_mot',
    '/opt/homebrew/bin/vasmm68k_mot',
  ].filter(Boolean);
  for (const c of cands) { try { if (fs.existsSync(c)) return c; } catch {} }
  return null;
}

/**
 * Assemble une source 68000 et rend de quoi executer ET de quoi surligner :
 * `{ base, entry, bytes (base64), lignes:[{ligne,addr}], symboles, erreurs }`.
 *
 * La carte ligne <-> adresse vient du LISTING de vasm (`-L`), pas d'une relecture du
 * binaire : c'est la seule source qui sache que huit mots de `DC.W` appartiennent a la
 * meme ligne. Trois formes s'y croisent, et les trois comptent :
 *   `00:00001000 303C0007  \t  6: START: MOVE.W #7,D0`  une ligne de code
 *   `00:0000101C 000E`                                   la SUITE d'un DC.W
 *   `00:00001014 103C0009  \t  1M    MOVE.B #9,D0`       l'INTERIEUR d'une macro
 * Les deux dernieres n'ont pas de numero de ligne utilisable : leurs octets sont donc
 * attribues a la derniere ligne reelle vue. C'est ce qui fait qu'un `SIMHALT` s'allume
 * d'un bloc au lieu de laisser la fleche disparaitre dans une macro invisible.
 */
function assemble68k(source) {
  const bin = vasmBin();
  if (!bin) {
    return { ok: false, absent: true, erreurs: [{ ligne: 0, msg: 'vasm n\'est pas installe sur ce serveur (voir RUNBOOK.md)' }] };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asm68k-'));
  const fSrc = path.join(dir, 'a.s');
  const fBin = path.join(dir, 'a.bin');
  const fLst = path.join(dir, 'a.lst');
  const propre = String(source || '').replace(/\r\n?/g, '\n');
  try {
    fs.writeFileSync(fSrc, ASM_PRELUDE.join('\n') + '\n' + propre);
    const r = spawnSync(bin, ['-Fbin', '-m68000', '-quiet', '-o', fBin, '-L', fLst, fSrc],
      { encoding: 'utf8', timeout: 15000 });
    const brut = (r.stderr || '') + (r.stdout || '');

    const erreurs = [];
    const avis = [];
    for (const m of brut.matchAll(/^(error|warning)\s+\d+\s+in line (\d+)[^:]*:\s*(.*)$/gm)) {
      (m[1] === 'error' ? erreurs : avis).push({ ligne: Math.max(0, +m[2] - ASM_DECAL), msg: m[3].trim() });
    }
    // Une erreur sans numero de ligne (fichier illisible, option refusee) ne doit pas
    // disparaitre : sans ce filet, l'atelier afficherait « assemble » sur un echec.
    if (r.status !== 0 && !erreurs.length) erreurs.push({ ligne: 0, msg: (brut.trim().split('\n')[0] || 'vasm a echoue') });

    let base = 0, lignes = [], symboles = {};
    if (fs.existsSync(fLst)) {
      const lst = fs.readFileSync(fLst, 'utf8').split('\n');
      const sec = lst.find((l) => /^\d\d: "/.test(l));
      const mS = sec && /\(([0-9A-Fa-f]+)-/.exec(sec);
      if (mS) base = parseInt(mS[1], 16);
      let courante = 0, dansSymboles = false;
      for (const l of lst) {
        if (/^Symbols by name:/.test(l)) { dansSymboles = true; continue; }
        if (/^Symbols by value:/.test(l)) { dansSymboles = false; continue; }
        if (dansSymboles) {
          const mY = /^(\S+)\s+\S+:([0-9A-Fa-f]{8})/.exec(l);
          if (mY) symboles[mY[1]] = parseInt(mY[2], 16);
          continue;
        }
        const mN = /\t\s*(\d+)(:|M)/.exec(l);
        if (mN && mN[2] === ':') courante = +mN[1] - ASM_DECAL;
        const mA = /^[0-9A-Fa-f]{2}:([0-9A-Fa-f]{8})/.exec(l);
        if (mA && courante > 0) lignes.push({ ligne: courante, addr: parseInt(mA[1], 16) });
      }
    }

    // `END START` dit par ou commencer. Sans lui, on demarre au debut de la section :
    // c'est vrai de tous les programmes du cours, ou le code precede les donnees.
    let entry = base;
    const mEnd = /^\s*END\s+([A-Za-z_.][\w.$]*)\s*$/mi.exec(propre);
    if (mEnd && symboles[mEnd[1]] !== undefined) entry = symboles[mEnd[1]];

    const octets = fs.existsSync(fBin) ? fs.readFileSync(fBin) : null;
    return {
      ok: !!octets && !erreurs.length,
      base, entry,
      taille: octets ? octets.length : 0,
      bytes: octets ? octets.toString('base64') : '',
      lignes, symboles, erreurs, avis,
    };
  } catch (e) {
    return { ok: false, erreurs: [{ ligne: 0, msg: String(e && e.message || e) }] };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

/* ------------------------------------------------------------------ arcade ---
 * L'ARCADE — les jeux DS, joues DANS le navigateur de l'iPad.
 *
 * Rien n'est emule ici. Ce VPS n'a pas de GPU, et encoder du 60 fps en x264 logiciel
 * mangerait ses deux coeurs ; surtout, un flux video ajouterait un aller-retour reseau
 * SUR UN ECRAN TACTILE — on toucherait l'ecran du bas et l'action arriverait 80 ms plus
 * tard, ce qui est injouable. C'est donc melonDS compile en WebAssembly (EmulatorJS,
 * vendorise dans `public/vendor/ejs/`) qui tourne sur la puce de l'iPad, laquelle
 * ecrase le serveur. Ici on ne fait que deux choses : servir la page, et garder les
 * cartouches et les sauvegardes.
 *
 * Les cartouches vivent HORS du depot (`~/.claude/phone_director/roms/`) : ce sont les
 * fichiers d'Antoine, ils n'ont rien a faire dans git — et `git add -A` depuis
 * `~/pd-cloud` ne peut donc pas les attraper.
 */
const ROMS_DIR = process.env.PD_ROMS_DIR || path.join(STATE_DIR, 'roms');
const ROM_MAX = 768 * 1024 * 1024;             // une cartouche DS plafonne a 512 Mo
const ROM_EXT = /\.(nds|zip|7z|rar)$/i;

/* EMERALD PASTA — sa cartouche n'est PAS un dump du rayon : elle est ecrite ici, sa ROM
 * lui appartient et ne doit pas apparaitre dans `/api/roms`, sinon on la lancerait sans
 * son ecran d'apprentissage. D'ou un dossier a elle, et des routes a elle. */
const PASTA_DIR = process.env.PASTA_DIR || path.join(STATE_DIR, 'emerald-pasta');
/* Les seuls noms de corpus servis a la page. Une liste blanche plutot qu'un chemin
 * nettoye : ce dossier contiendra aussi des journaux et des etats, qui n'ont rien a
 * faire dans un navigateur. */
const PASTA_TEXTES = new Set(['dialogues', 'traductions', 'courtes', 'mots', 'mots-fr', 'resume']);

/* La ROM, trouvee par son extension et non par son nom : « Pokemon - Versione Smeraldo
 * (Italy).gba » porte des espaces et des parentheses, et ce nom n'a pas a etre recopie
 * dans le code (il changerait avec un autre dump de la meme cartouche). */
function pastaRom() {
  try {
    const d = path.join(PASTA_DIR, 'rom');
    const f = fs.readdirSync(d).find((x) => /\.gba$/i.test(x));
    return f ? path.join(d, f) : null;
  } catch { return null; }
}

/* LE CORPUS EN MEMOIRE, UNE FOIS. 9 583 phrases et leurs traductions font 2,8 Mo de
 * texte : relire les deux fichiers a chaque demande, c'est 2,8 Mo de `JSON.parse` pour
 * rendre une ligne — et l'etape 4 va demander une phrase PAR IMAGE, en cherchant par
 * adresse GBA. L'index est donc construit au premier appel et garde.
 *
 * `lisible()` n'est pas un luxe : un pointeur sur six de la ROM vise des donnees qui ne
 * sont pas du texte, et la phrase decodee ressemble a « ♂ÉêÒêÑêûêÉ:u ». Ces lignes
 * existent dans le corpus (elles portent une adresse, elles peuvent s'afficher en
 * jouant) mais elles n'ont rien a apprendre : une phrase tiree au hasard ne doit jamais
 * tomber dessus. Le crible est TROIS MOTS de trois lettres minuscules — l'italien passe,
 * le charabia de tuiles non. */
let PASTA_INDEX = null;

function pastaLisible(t) {
  const txt = String(t || '');
  if (txt.length < 10) return false;
  /* DEUX MOTS « a l'italienne » : une capitale ou une minuscule suivie de deux minuscules
   * au moins. « Lasciami andare! » en a deux et doit passer — exiger trois mots perdait
   * 741 phrases courtes, toutes vraies. */
  const mots = txt.match(/\p{L}\p{Ll}{2,}/gu);
  if (!mots || mots.length < 2) return false;
  /* ET SURTOUT : QUATRE LETTRES SUR CINQ DOIVENT ETRE DE L'ASCII. C'est ce crible-la qui
   * ecarte le charabia, et lui seul — le decodage de donnees qui ne sont pas du texte
   * rend des suites de capitales accentuees (« ♂ÉêÒêÑêûêÉ:u ») qui, elles, forment des
   * « mots » tout a fait convaincants. L'italien du jeu n'accentue qu'en minuscules. */
  const toutes = (txt.match(/\p{L}/gu) || []).length;
  const ascii = (txt.match(/[A-Za-z]/g) || []).length;
  return toutes > 0 && ascii / toutes >= 0.8;
}

/* LA TABLE DE CARACTERES DU JEU, servie a la cartouche : depuis le 27 novembre 2026 elle
 * ne cherche plus un POINTEUR vers la phrase affichee mais LE TEXTE LUI-MEME dans la
 * memoire vive, et pour le lire il faut decoder les octets de la Gen 3. */
const { CM: PASTA_CM, VAR: PASTA_VAR } = require('./lib/pasta-charmap.js');
/* LA MEME REGLE QUE LA CARTOUCHE pour decider si des octets decodes sont de la langue. */
const { credible: pastaCredible, indexable: pastaIndexable } = require('./lib/pasta-texte.js');

/* Comparer deux textes du jeu sans se faire piéger par la mise en page : les sauts de
 * ligne d'une boite ne sont pas ceux du corpus, les variables sont remplies a l'execution
 * (« {JOUEUR} » devient « ANTOINE »), et la casse ne dit rien. On compare donc des
 * LETTRES, et rien d'autre. */
function pastaNu(t) {
  return String(t || '').toLowerCase().replace(/\{[^}]*\}/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/* CE QUI PEUT S'AFFICHER DANS UNE BOITE DU JEU — crible de l'index d'ADRESSES, plus
 * large que `pastaLisible` (qui sert au tirage au hasard et exige deux mots). Ici
 * « NUOVO GIOCO » doit passer : c'est tout en capitales, mais c'est bien du texte.
 *
 * POURQUOI CE CRIBLE EXISTE : laisser le charabia dans l'index, c'est semer des MILLIERS
 * DE PETITES FENETRES PIEGES dans les zones de donnees de la ROM. Une entree « Dç » fait
 * 6 octets d'etendue ; n'importe quel pointeur de donnees (graphismes, musique) qui
 * avance de deux octets a l'interieur ressemble alors a un text printer. C'est ce qui a
 * fait verrouiller le balayage sur 0x890b79c — une adresse situee dans un trou de 216 ko
 * sans le moindre texte (26 novembre 2026). */
function pastaAffichable(t) {
  const txt = String(t || '');
  const lettres = (txt.match(/\p{L}/gu) || []).length;
  if (lettres < 3) return false;
  const ascii = (txt.match(/[A-Za-z]/g) || []).length;
  return ascii / lettres >= 0.8;
}

/* LA LONGUEUR EXACTE, LUE DANS LA ROM. Le texte decode ne donne pas le compte d'octets :
 * les variables (`{JOUEUR}`) et les sauts de ligne sont des codes de controle, parfois
 * sur plusieurs octets, et une phrase est donc PLUS LONGUE en octets qu'en caracteres.
 * Avec une etendue trop courte, un pointeur arrive au bout d'une longue phrase tombe
 * « hors du corpus ». On lit donc jusqu'au terminateur 0xFF. */
function pastaLongueurs(entrees) {
  let rom = null;
  try { rom = fs.readFileSync(pastaRom()); } catch { rom = null; }
  for (const e of entrees) {
    const base = Math.max(2, (e.it || '').length + 4);
    if (!rom || !Number.isFinite(e.off) || e.off < 0 || e.off >= rom.length) { e.len = base; continue; }
    let n = 0;
    while (n < 1000 && e.off + n < rom.length && rom[e.off + n] !== 0xff) n++;
    // Le terminateur compte : le pointeur peut l'atteindre avant que la boite se ferme.
    e.len = Math.max(base, n + 1);
  }
}

function pastaIndex() {
  if (PASTA_INDEX) return PASTA_INDEX;
  const lis = (n) => {
    try { return fs.readFileSync(path.join(PASTA_DIR, 'textes', n), 'utf8').split('\n'); }
    catch { return []; }
  };
  const parId = new Map();
  const parAdr = new Map();
  /* LES DEUX CORPUS SONT DANS LE MEME INDEX (26 novembre 2026). Les chaines courtes —
   * entrees de menu, noms de lieux — etaient hors champ au depart : « ce n'est pas de
   * l'italien a apprendre ». Antoine a tranche l'autre sens, et c'est « NUOVO GIOCO »
   * qui l'a decide : l'ecran d'accueil du jeu affiche une chaine courte, et ne pas
   * pouvoir la lire se voit tout de suite. Elles portent `court: true` — la voix et le
   * tirage au hasard s'en servent pour ne pas traiter un nom de ville comme une phrase. */
  const charge = (src, trad, court) => {
    for (const l of lis(src)) {
      if (!l) continue;
      let o; try { o = JSON.parse(l); } catch { continue; }
      if (!o || o.lang === 'en') continue;    // les restes de la version americaine
      const e = { id: o.id, adr: o.adr, off: o.off, it: o.it, fr: null, court };
      /* UN ID N'EST UNIQUE QUE DANS SON FICHIER : les deux corpus sortent du meme
       * balayage et se partagent la numerotation. Le premier arrive garde la place — les
       * dialogues sont charges d'abord, et c'est l'ADRESSE qui compte en jouant. */
      if (!parId.has(o.id)) parId.set(o.id, e);
      /* L'INDEX PAR ADRESSE NE PREND QUE CE QUI PEUT S'AFFICHER. Le charabia garde son
       * id (il reste consultable) mais sort de la recherche par adresse : c'est lui qui
       * piegeait le balayage. */
      if (o.adr && pastaAffichable(o.it) && !parAdr.has(String(o.adr).toLowerCase())) {
        parAdr.set(String(o.adr).toLowerCase(), e);
      }
    }
    for (const l of lis(trad)) {
      if (!l) continue;
      let o; try { o = JSON.parse(l); } catch { continue; }
      const e = o && parId.get(o.id);
      if (e && e.court === court && typeof o.fr === 'string') e.fr = o.fr;
    }
  };
  charge('dialogues.jsonl', 'traductions.jsonl', false);
  charge('courtes.jsonl', 'courtes-fr.jsonl', true);
  /* Celles qu'on peut tirer au hasard : traduites, lisibles, et ce sont des PHRASES —
   * « MAISON de LINO » tiree au hasard n'apprend rien, elle n'a ni verbe ni contexte. */
  const tirables = [...parId.values()].filter((e) => e.fr && !e.court && pastaLisible(e.it));
  /* LES ADRESSES, TRIEES, EN BINAIRE — ET AVEC LEUR LONGUEUR, ce qui est tout le sujet.
   *
   * UNE ADRESSE SEULE NE SUFFIT PAS, et c'est ce qui a fait echouer le premier essai sur
   * le discours du professeur Birch (26 novembre 2026). Le champ du text printer pointe
   * sur le caractere EN COURS : pendant que les lettres tombent, il vaut
   * « debut + 37 », jamais le debut. Ne reconnaitre que les debuts, c'est eliminer le
   * seul candidat qu'on cherche a chaque relecture.
   *
   * On envoie donc des PAIRES (adresse, longueur) : la page peut dire « cet entier tombe
   * DANS telle phrase ». La longueur est celle du texte decode, et non des octets de la
   * ROM — le jeu encode un caractere par octet, plus les sauts de ligne, donc c'est la
   * meme borne a quelques octets pres, et on arrondit vers le haut. */
  /* L'INDEX PAR DEBUT DE PHRASE — c'est lui qui rend la reconnaissance instantanee.
   *
   * La page lit des MILLIERS de blocs de texte dans la memoire vive (6 004 au premier
   * essai) : les comparer un a un aux 9 567 phrases ferait 57 millions de comparaisons de
   * chaines. On range donc les phrases par leurs douze premieres LETTRES, et chaque bloc
   * ne coute qu'une recherche dans une table.
   *
   * ET C'EST CE QUI A DEBLOQUE LA CARTOUCHE (27 novembre 2026) : faute de pouvoir tout
   * envoyer, la page ne retenait que les 80 blocs les PLUS LONGS — or les plus longs sont
   * des donnees graphiques qui se decodent en charabia repetitif (« Œ  ¿Œ  ¿Œ  ¿… »), et
   * le vrai dialogue, soixante caracteres, se noyait. */
  /* L'INDEX PAR FENETRES, ET NON PAR DEBUTS — la decouverte du 27 novembre 2026.
   *
   * Une entree du corpus n'est pas une boite de dialogue : c'est TOUT un discours. Celui
   * du professeur Birch (id 209) tient en une seule ligne du corpus — « Ciao! Scusa se ti
   * ho fatto attendere… Io mi chiamo BIRCH… Ma per tutti sono il PROF. POKéMON. » — que le
   * jeu affiche en quatre boites. Ce qu'on lit a l'ecran est donc un FRAGMENT DU MILIEU, et
   * un index par debut de phrase ne peut pas le reconnaitre.
   *
   * On range donc chaque phrase par des fenetres de douze lettres prises tous les huit
   * caracteres : n'importe quel fragment d'au moins vingt lettres contient forcement une
   * de ces fenetres. 115 000 clefs pour 9 567 phrases, et une reconnaissance en une
   * recherche. */
  const parFenetre = new Map();
  const poseFenetres = (e) => {
    /* UN PAS DE QUATRE, ET NON DE HUIT. Le jeu ne donne pas toujours une boite entiere :
     * on lit parfois un fragment qui commence au milieu d'un mot — « ci, non è bello
     * qua? » pour « Cosa ne dici, non è bello qua? » (27 novembre 2026). Avec des fenetres
     * posees tous les huit caracteres, il faut vingt lettres pour etre sur d'en contenir
     * une ; ce fragment-la en fait quatorze, et tombait entre deux. Au pas de quatre,
     * seize suffisent — et l'index ne double que de taille. */
    for (let i = 0; i + 8 <= e.nu.length; i += 4) {
      const cle = e.nu.slice(i, i + 8);
      const l = parFenetre.get(cle);
      if (l) { if (l.indexOf(e) < 0) l.push(e); } else parFenetre.set(cle, [e]);
    }
  };

  const parDebut = new Map();
  for (const e of parId.values()) {
    if (!e.it) continue;
    /* DU CHARABIA RECONNAIT DU CHARABIA, et c'est exactement ce qui est arrive le
     * 27 novembre 2026 : la memoire vive rend des blocs de donnees graphiques decodes en
     * « Œ  ¿Œ  ¿Œ  ¿… », et le corpus CONTIENT les memes — ils viennent des memes zones de
     * la ROM. Ils se sont reconnus, et la cartouche a affiche du charabia pendant que le
     * professeur disait « Ma per tutti sono BIRCH ». L'index par texte ne prend donc que
     * ce qui peut vraiment s'afficher, comme l'index par adresse. */
    /* L'INDEX DE RECONNAISSANCE EST PLUS EXIGEANT QUE CELUI DES ADRESSES : ici on compare
     * a ce qu'on lit dans la memoire vive, et une entree de charabia reconnait du
     * charabia. « TxA … Ô … l » — ajoutee au corpus par le complement, puis affichee
     * comme une traduction (27 novembre 2026, trouvee par le banc du jeu). */
    /* L'INDEX ACCEPTE PLUS LARGE QUE LA LECTURE (voir `indexable` dans lib/pasta-texte.js) :
     * « Tutti a bordo! » est un vrai dialogue, et il n'etait jamais reconnu — trop court, ou
     * deux mots au lieu de trois. Le charabia reste dehors : ce sont les memes criteres de
     * langue, sans ceux qui ne mesuraient que la longueur. */
    if (!pastaIndexable(e.it)) continue;
    e.nu = pastaNu(e.it);
    if (e.nu.length < 8) continue;
    const cle = e.nu.slice(0, 12);
    const l = parDebut.get(cle);
    if (l) l.push(e); else parDebut.set(cle, [e]);
    poseFenetres(e);
  }

  pastaLongueurs([...parAdr.values()]);
  const paires = [...parAdr.entries()]
    .map(([a, e]) => [parseInt(a, 16), e.len])
    .filter(([n, l]) => Number.isFinite(n) && n > 0 && l > 0)
    .sort((x, y) => x[0] - y[0]);
  const adrs = new Uint32Array(paires.length * 2);
  paires.forEach(([a, l], i) => { adrs[i * 2] = a; adrs[i * 2 + 1] = l; });
  PASTA_INDEX = { parId, parAdr, tirables, adrs, paires, parDebut, parFenetre };
  return PASTA_INDEX;
}

/* QUELLE PHRASE CONTIENT CETTE ADRESSE. Le pointeur du jeu avance dans le texte : on
 * cherche le dernier debut de phrase situe en dessous, et on verifie qu'on est bien
 * dedans. Dichotomie sur les paires triees. */
function pastaContient(v) {
  const { paires, parAdr } = pastaIndex();
  let a = 0, b = paires.length - 1, trouve = -1;
  while (a <= b) {
    const m = (a + b) >> 1;
    if (paires[m][0] <= v) { trouve = m; a = m + 1; } else b = m - 1;
  }
  if (trouve < 0) return null;
  const [adr, len] = paires[trouve];
  if (v - adr >= len) return null;
  return { e: parAdr.get('0x' + adr.toString(16)) || null, adr, dans: v - adr };
}

/* QUELLE BOITE EST AFFICHEE, quand on sait de combien d'octets le jeu a avance dans la
 * phrase. On ne compte pas les sauts de page dans la ROM d'un cote et les lignes vides du
 * texte de l'autre : les deux ne tombent pas d'accord (cinq contre quatre — un saut en
 * fin de phrase ne cree pas de boite). On DECODE donc le meme prefixe, avec la meme table
 * que le corpus, et on regarde dans quelle partie du texte on atterrit. */
function pastaBoite(e, dans) {
  let rom = null;
  try { rom = fs.readFileSync(pastaRom()); } catch { return null; }
  let prefixe = '';
  for (let i = 0; i < dans && e.off + i < rom.length; i++) {
    const b = rom[e.off + i];
    if (b === 0xff) break;
    if (b === 0xfe) { prefixe += '\n'; continue; }
    if (b === 0xfb) { prefixe += '\n\n'; continue; }
    if (b === 0xfa) { prefixe += '\n'; continue; }
    if (b === 0xfd) { prefixe += PASTA_VAR[rom[e.off + (++i)]] || '{?}'; continue; }
    const c = PASTA_CM[b];
    if (c === undefined) break;
    prefixe += c;
  }
  /* On decoupe SANS filtrer, pour que les positions correspondent au texte d'origine. */
  const bi = String(e.it || '').split(/\n{2,}/);
  const bf = String(e.fr || '').split(/\n{2,}/);
  let reste = prefixe.length;
  let k = 0;
  while (k < bi.length && reste > bi[k].length) { reste -= bi[k].length + 2; k++; }
  if (k >= bi.length) k = bi.length - 1;
  /* LE POINTEUR TOMBE PARFOIS PILE SUR UN SAUT DE PAGE, donc sur une partie vide : c'est
   * la boite qui s'ouvre. On avance jusqu'a la prochaine vraie — sans ca, « rien » juste
   * au moment ou le jeu change de boite. */
  while (k < bi.length - 1 && !bi[k].trim()) k++;
  /* Les parties vides ne sont pas des boites : on compte le rang parmi les vraies. */
  const vraies = bi.map((x, i) => [x.trim(), i]).filter(([x]) => x);
  const rang = vraies.findIndex(([, i]) => i === k);
  if (rang < 0 || !vraies.length) return null;
  const vraiesFr = bf.map((x) => x.trim()).filter(Boolean);
  return {
    n: rang + 1, sur: vraies.length, it: vraies[rang][0],
    fr: vraiesFr.length === vraies.length ? vraiesFr[rang] : null,
  };
}

/* LES FICHES DE MOTS, indexees a part : `mots-fr.jsonl` grossit pendant qu'on joue (la
 * passe de traduction tourne des heures), donc l'index se refait quand le fichier a
 * change — c'est le `mtime` qui le dit, pas un compteur. */
let PASTA_MOTS = null;
/* Ce qu'on a deja lu des emplacements, par fichier et date : relire un etat coute 180 ms. */
const PASTA_SLOTS = new Map();

function pastaMots() {
  const f = path.join(PASTA_DIR, 'textes', 'mots-fr.jsonl');
  let mt = 0;
  try { mt = fs.statSync(f).mtimeMs; } catch { return new Map(); }
  if (PASTA_MOTS && PASTA_MOTS.mt === mt) return PASTA_MOTS.map;
  const map = new Map();
  try {
    for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!l) continue;
      let o; try { o = JSON.parse(l); } catch { continue; }
      if (o && o.mot) map.set(String(o.mot).toLowerCase(), o);
    }
  } catch {}
  PASTA_MOTS = { mt, map };
  return map;
}

/* LA BIBLIOTHEQUE — les mots qu'Antoine a tapes, avec la phrase ou il les a rencontres.
 * Elle vit sur le VPS (`emerald-pasta/biblio/`), donc la meme depuis l'iPad et le
 * telephone, et elle n'en sort pas : pas d'export, c'est ici qu'on revise. */
function pastaBiblioFichier() {
  const d = path.join(PASTA_DIR, 'biblio');
  try { fs.mkdirSync(d, { recursive: true }); } catch {}
  return path.join(d, 'mots.jsonl');
}

function pastaBiblio() {
  try {
    const m = new Map();
    for (const l of fs.readFileSync(pastaBiblioFichier(), 'utf8').split('\n')) {
      if (!l) continue;
      let o; try { o = JSON.parse(l); } catch { continue; }
      // Une ligne plus recente remplace la precedente : le fichier est un journal, pas
      // une table — on n'y reecrit jamais une ligne deja ecrite.
      if (o && o.mot) m.set(String(o.mot).toLowerCase(), o);
    }
    return m;
  } catch { return new Map(); }
}

/* Les sauvegardes vont dans `emerald-pasta/saves/`, pas dans `roms/saves/`. `quoi` vaut
 * `sav` (la sauvegarde du jeu lui-meme) ou `1`/`2`/`3` (les trois emplacements de la
 * pause, comme les autres cartouches de l'arcade). */
function pastaSave(quoi) {
  if (!/^(sav|[123])$/.test(String(quoi || ''))) return null;
  const d = path.join(PASTA_DIR, 'saves');
  try { fs.mkdirSync(d, { recursive: true }); } catch {}
  return path.join(d, quoi === 'sav' ? 'emerald.sav' : 'etat-' + quoi + '.state');
}

/* =========================================================================
 * SHOWDOWN — le simulateur tourne SUR LA VM, et on le relaie.
 *
 * Trois raisons de l'heberger plutot que de parler au serveur officiel :
 *
 *   1. l'IP de ce VPS est VERROUILLEE chez eux — « your IP is currently locked due to
 *      being a proxy », verifie en connectant une sonde depuis la machine. Toute
 *      connexion partant d'ici est refusee, et cela ne se corrige pas de notre cote ;
 *   2. le serveur officiel exige une ASSERTION du serveur de connexion, dont la route
 *      (`action.php`) ne porte aucun en-tete CORS : le navigateur ne peut pas la lire,
 *      il faudrait la faire signer ici et la repasser au telephone ;
 *   3. surtout, c'est notre simulateur : formats sur mesure, regles, Pokemon inventes,
 *      et aucune limite de cadence. C'est ce qui rend la customisation possible.
 *
 * Il ecoute sur la BOUCLE LOCALE (`showdown.service`, 127.0.0.1:8000) et n'est donc
 * joignable que par ici. Le telephone, lui, parle a `wss://<hote>:8787/api/ps` : meme
 * origine, meme certificat, rien de nouveau a ouvrir. Un `ws://` depuis une page
 * `https` serait de toute facon refuse par Safari (contenu mixte), et publier le port
 * 8000 reviendrait a offrir un serveur de jeu sans authentification a Internet.
 */
const PS_PORT = Number(process.env.PD_PS_PORT || 8000);
const PS_CHEMIN = '/api/ps';

/**
 * Le relais lui-meme : on ne parle pas WebSocket, on TRANSVASE des octets.
 *
 * Une fois la poignee de main faite, un WebSocket n'est qu'un tuyau : il suffit de
 * rejouer la requete d'ouverture vers le simulateur et de croiser les deux sockets.
 * Rien a decoder, donc rien qui puisse mal decoder — et les trames passent telles
 * quelles, y compris la compression si les deux bouts la negocient.
 *
 * `head` compte : les premiers octets de la trame d'ouverture arrivent parfois COLLES
 * a la requete HTTP, et Node les met de cote. Les oublier perd le premier message —
 * celui qui porte le `challstr`, donc la connexion entiere, une fois sur dix.
 */
/**
 * ALLER CHERCHER QUELQUE CHOSE CHEZ SHOWDOWN (une signature, un sprite).
 *
 * `http.request` et pas `fetch` : le meme piege qu'ailleurs dans ce fichier (undici
 * coupe sur les en-tetes), et ici on veut un delai court — une signature qui tarde
 * bloque une connexion, donc une partie.
 */
function psGet(cible, binaire, maxi) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(cible); } catch { return resolve({ error: 'adresse invalide' }); }
    const req = https.request(u, {
      method: 'GET',
      headers: { 'user-agent': 'phone-director-arcade', accept: '*/*' },
      timeout: 12000,
    }, (res) => {
      const code = res.statusCode || 0;
      const loc = res.headers.location;
      if (code >= 300 && code < 400 && loc) {
        res.resume();
        let suite = '';
        try { suite = new URL(loc, u).toString(); } catch {}
        if (suite) return resolve(psGet(suite, binaire, maxi));
      }
      const bouts = [];
      let taille = 0;
      res.on('data', (c) => {
        taille += c.length;
        // Le plafond protege le relais de sprites d'un fichier absurde. Le tracker de
        // SpriteCollab pese 11 Mo : sans `maxi`, il arrivait TRONQUE et `JSON.parse`
        // echouait en silence — le casting du donjon etait vide et personne ne savait
        // pourquoi.
        if (taille > (maxi || 6 * 1024 * 1024)) { res.destroy(); return; }
        bouts.push(c);
      });
      const fin = () => {
        const b = Buffer.concat(bouts);
        resolve({ status: code, headers: res.headers, body: binaire ? b : b.toString('utf8') });
      };
      res.on('end', fin); res.on('close', fin); res.on('error', fin);
    });
    req.on('timeout', () => { req.destroy(); resolve({ error: 'delai depasse' }); });
    req.on('error', (e) => resolve({ error: String((e && e.message) || e) }));
    req.end();
  });
}

/**
 * LA SIGNATURE D'IDENTITE, ET POURQUOI C'EST LE SERVEUR QUI LA DEMANDE.
 *
 * Pour jouer sur le serveur OFFICIEL, il faut presenter une assertion signee par leur
 * serveur de connexion : on lui donne le nom voulu et le `challstr` recu a l'ouverture,
 * il rend un jeton. Deux faits decident de qui appelle quoi :
 *
 *   - `action.php` ne renvoie **aucun en-tete CORS** : le navigateur peut l'appeler
 *     mais pas LIRE la reponse. Cette partie doit donc passer par ici ;
 *   - la CONNEXION, elle, doit partir du telephone : l'IP de ce VPS est classee proxy
 *     chez eux et toute connexion venue d'ici est refusee (« your IP is currently
 *     locked »). C'est pour cela que le client ne relaie PAS le jeu en ligne.
 *
 * Et c'est possible parce que l'assertion **ne porte pas d'IP** : son contenu est
 * `challstr, identifiant, ..., horodatage, serveur, ...` puis une signature — verifie en
 * en lisant une. Elle vaut donc pour la connexion du telephone, signee ici.
 *
 * Un compte enregistre marche aussi : poser `{"nom":"...","pass":"..."}` dans
 * `~/.claude/phone_director/ps.json` (hors depot). Sans ce fichier, on prend un nom
 * d'invite, ce qui suffit pour jouer.
 */
const PS_COMPTE_FILE = path.join(STATE_DIR, 'ps.json');

async function psAssertion(nom, challstr) {
  const id = String(nom || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!id) return { error: 'nom vide' };
  const compte = readJson(PS_COMPTE_FILE, {});
  const base = 'https://play.pokemonshowdown.com/action.php?';
  const url = (compte.nom && compte.pass
    && String(compte.nom).toLowerCase().replace(/[^a-z0-9]/g, '') === id)
    ? base + 'act=login&name=' + encodeURIComponent(compte.nom)
      + '&pass=' + encodeURIComponent(compte.pass) + '&challstr=' + encodeURIComponent(challstr)
    : base + 'act=getassertion&userid=' + encodeURIComponent(id)
      + '&challstr=' + encodeURIComponent(challstr);
  const r = await psGet(url, false);
  if (r.error) return { error: r.error };
  let texte = String(r.body || '').trim();
  // `act=login` rend du JSON prefixe de `]`, `getassertion` rend l'assertion nue
  if (texte.startsWith(']')) {
    try { texte = String((JSON.parse(texte.slice(1)) || {}).assertion || '').trim(); }
    catch (e) { return { error: 'reponse de connexion illisible' }; }
  }
  // Leurs refus commencent par `;` (nom reserve, mauvais mot de passe, cle invalide) :
  // les rendre tels quels, en clair. Un refus mute ressemble a une panne de reseau.
  if (!texte || texte.startsWith(';')) return { error: texte.replace(/^;+/, '') || 'refus sans motif' };
  return { assertion: texte };
}

/**
 * LES SPRITES PASSENT PAR NOUS, ET C'EST LE POINT D'ENTREE DE LA CUSTOMISATION.
 *
 * Trois raisons de ne pas pointer le telephone sur leur CDN : on peut **remplacer** un
 * sprite en posant un fichier dans le cache (c'est tout ce qu'il faut pour redessiner un
 * Pokemon), on ne depend pas d'eux a chaque image, et une partie locale marche meme si
 * le telephone n'a pas d'acces direct. Le jeu de sprites est choisi par le client :
 * `gen5ani` pour les GIF animes, `home` pour les rendus 3D.
 */
const PS_SPRITES_DIR = path.join(STATE_DIR, 'ps-sprites');
const PS_JEUX = new Set(['gen5ani', 'gen5ani-back', 'ani', 'ani-back', 'home', 'home-back',
  'dex', 'gen5', 'gen5-back', 'types', 'itemicons', 'trainers']);

async function psSprite(jeu, fichier, res) {
  if (!PS_JEUX.has(jeu) || !/^[a-z0-9][a-z0-9._-]{0,80}$/i.test(fichier) || fichier.includes('..')) {
    return send(res, 400, { error: 'sprite refuse' });
  }
  const type = fichier.endsWith('.gif') ? 'image/gif'
    : fichier.endsWith('.png') ? 'image/png'
      : fichier.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream';
  const dossier = path.join(PS_SPRITES_DIR, jeu);
  const local = path.join(dossier, fichier);
  const entete = { 'content-type': type, 'cache-control': 'public, max-age=604800' };
  if (fs.existsSync(local)) return send(res, 200, fs.readFileSync(local), entete);
  const r = await psGet('https://play.pokemonshowdown.com/sprites/' + jeu + '/' + fichier, true);
  if (r.error) return send(res, 502, { error: r.error });
  if (r.status !== 200 || !r.body || !r.body.length) {
    // Un sprite manquant n'est pas une panne : beaucoup de formes n'existent pas dans
    // tous les jeux. On le dit en 404 pour que la page se replie sur autre chose.
    return send(res, 404, { error: 'sprite absent' });
  }
  try { fs.mkdirSync(dossier, { recursive: true }); fs.writeFileSync(local, r.body); } catch (e) {}
  return send(res, 200, r.body, entete);
}

/* ================================================== LES CRIS, RELAYES ======
 * Comme les sprites, et pour les memes raisons : le fichier est chez eux
 * (`play.pokemonshowdown.com/audio/cries/<espece>.mp3`), on le sert sous NOTRE origine
 * et on le garde sur le disque. Un `<audio>` pointe droit chez eux marcherait, mais on
 * dependrait d'un tiers a chaque cri, et la page du duo est servie par le salon — qui,
 * lui, n'a le droit de parler qu'a nous.
 *
 * LES FORMES N'ONT PAS DE CRI A ELLES : `raichualola.mp3` rend 404 la ou `raichu.mp3`
 * existe. On retombe donc sur l'espece de BASE, que le dex nous donne — sans ce repli,
 * les Pokemon regionaux seraient muets, et ce sont justement ceux qu'on remarque.
 */
const PS_CRIS_DIR = path.join(STATE_DIR, 'ps-cries');

async function psCri(id, res) {
  if (!/^[a-z0-9]{1,40}$/.test(id)) return send(res, 400, { error: 'espece invalide' });
  const entete = { 'content-type': 'audio/mpeg', 'cache-control': 'public, max-age=604800' };
  const local = path.join(PS_CRIS_DIR, id + '.mp3');
  if (fs.existsSync(local)) return send(res, 200, fs.readFileSync(local), entete);
  const essaie = async (nom) => {
    const r = await psGet('https://play.pokemonshowdown.com/audio/cries/' + nom + '.mp3', true);
    return (!r.error && r.status === 200 && r.body && r.body.length > 512) ? r.body : null;
  };
  let corps = await essaie(id);
  if (!corps) {
    // la forme n'a pas de cri : on demande celui de l'espece de base
    const dex = pmdDex('pokedex') || {};
    const base = dex[id] && dex[id].baseSpecies
      ? String(dex[id].baseSpecies).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    if (base && base !== id) corps = await essaie(base);
  }
  if (!corps) return send(res, 404, { error: 'cri absent' });
  try { fs.mkdirSync(PS_CRIS_DIR, { recursive: true }); fs.writeFileSync(local, corps); } catch (e) {}
  return send(res, 200, corps, entete);
}

/**
 * LE TYPE ET LA PUISSANCE D'UNE ATTAQUE — pris dans le dex du simulateur local.
 *
 * Le protocole ne les donne pas : une requete d'action ne porte que le nom, les PP et
 * la cible. Sans le type, les quatre boutons du bas sont quatre rectangles gris, et
 * choisir une attaque demande de se souvenir de tout. Or nous HEBERGEONS le simulateur :
 * son dex est sur le disque, autant s'en servir. C'est aussi ce qui rendra visible un
 * type inedit le jour ou l'on en inventera un.
 */
const PS_DEX_DIR = process.env.PD_PS_DIR || path.join(os.homedir(), 'showdown');
let PS_MOVES = null;

function psMoves() {
  if (PS_MOVES) return PS_MOVES;
  PS_MOVES = {};
  try {
    const mod = require(path.join(PS_DEX_DIR, 'dist', 'data', 'moves.js'));
    const dex = mod.Moves || mod.default || mod;
    for (const [id, m] of Object.entries(dex)) {
      if (!m || !m.type) continue;
      PS_MOVES[id] = { t: m.type, p: m.basePower || 0, c: (m.category || '')[0] || '' };
    }
  } catch (e) { /* pas de dex : la page se rabat sur du gris, elle ne casse pas */ }
  return PS_MOVES;
}

/* ========================================================= DONJON MYSTERE ===
 * De quoi un donjon a besoin, et d'ou ca vient.
 *
 * LES CHIFFRES viennent du simulateur qu'on heberge deja : especes, types, statistiques
 * de base, listes d'attaques apprises, table des types. On ne reinvente donc aucune
 * donnee, et une attaque a ici le type et la puissance qu'elle a dans le vrai jeu.
 *
 * LES IMAGES viennent de SpriteCollab (PMDCollab) : le projet communautaire qui a
 * redessine chaque Pokemon dans le style « Explorateurs » — huit directions, marche
 * animee, portraits. C'est ce qui separe un jeu qu'on montre d'un jeu de rectangles.
 * Elles passent par NOUS, jamais en direct : la page est servie en https depuis le
 * tailnet, et un depot d'images sur un autre domaine, c'est une dependance de plus a
 * chaque partie. Mis en cache sur le disque, une image n'est donc tiree qu'une fois —
 * et poser un fichier du meme nom dans `pmd-sprites/` la REMPLACE, exactement comme
 * pour les sprites de Showdown. Licence CC BY-NC : usage prive, credits gardes.
 *
 * Rien n'est bloquant : sans reseau, `monde` rend quand meme ses chiffres et la page
 * dessine des pastilles de couleur. Un donjon sans images se joue ; un donjon sans
 * regles, non.
 */
const PMD_DIR = path.join(STATE_DIR, 'pmd-sprites');
const PMD_SOURCE = 'https://raw.githubusercontent.com/PMDCollab/SpriteCollab/master/';

/**
 * TOUT LE POKEDEX, et d'ou vient chaque chiffre.
 *
 * LES REGLES viennent du simulateur qu'on heberge (`~/showdown/dist/data`) : especes,
 * doubles types, statistiques de base, evolutions et NIVEAUX D'APPRENTISSAGE. C'est la
 * meme donnee que Pokepedia, mais lisible par une machine — une page de wiki se scrute,
 * un dex se lit.
 *
 * LES NOMS FRANCAIS viennent de PokeAPI (deux fichiers CSV, langue 5). Le simulateur ne
 * parle qu'anglais, et « Bulbasaur » dans un jeu francais, c'est un jeu a moitie traduit.
 *
 * LES IMAGES viennent de SpriteCollab, et c'est ELLE qui decide du casting : on ne garde
 * que les especes qu'elle a vraiment dessinees (962 sur 1026), et les formes regionales
 * qui ont leur propre planche (54). Proposer une espece sans sprite donnerait un jeton de
 * couleur au milieu de vrais personnages — mieux vaut ne pas la tirer du tout.
 *
 * Les trois sources sont fondues UNE FOIS dans `pmd/index.json`. Les 11 Mo du tracker et
 * les deux CSV ne sont donc telecharges qu'a la premiere partie ; ensuite tout est local.
 */
const PMD_CACHE = path.join(STATE_DIR, 'pmd');
const PMD_TRACKER = 'https://raw.githubusercontent.com/PMDCollab/SpriteCollab/master/tracker.json';
const PMD_CSV = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/';

let PMD_MONDE = null;

function pmdDex(fichier) {
  try {
    const mod = require(path.join(PS_DEX_DIR, 'dist', 'data', fichier + '.js'));
    return mod[Object.keys(mod).find((k) => k !== 'default' && typeof mod[k] === 'object')]
      || mod.default || mod;
  } catch (e) { return null; }
}

function pmdLitCache(nom) {
  try { return JSON.parse(fs.readFileSync(path.join(PMD_CACHE, nom), 'utf8')); }
  catch (e) { return null; }
}
function pmdEcritCache(nom, val) {
  try {
    fs.mkdirSync(PMD_CACHE, { recursive: true });
    fs.writeFileSync(path.join(PMD_CACHE, nom), JSON.stringify(val));
  } catch (e) {}
}

/** Les formes que SpriteCollab a dessinees : `{ "0052": { ok: 1, f: { alola: 1 } } }`. */
async function pmdFormes() {
  const garde = pmdLitCache('formes.json');
  if (garde) return garde;
  const r = await psGet(PMD_TRACKER, true, 40 * 1024 * 1024);
  if (r.error || r.status !== 200 || !r.body) return {};
  let t = null;
  try { t = JSON.parse(r.body.toString('utf8')); } catch (e) { return {}; }
  const out = {};
  for (const [num, e] of Object.entries(t)) {
    const f = {};
    for (const sg of Object.values(e.subgroups || {})) {
      if (!sg || !sg.name || !(sg.sprite_complete > 0)) continue;
      f[String(sg.name).toLowerCase()] = null;
    }
    // l'index du sous-dossier est la CLE du sous-groupe, pas son rang
    for (const [cle, sg] of Object.entries(e.subgroups || {})) {
      if (!sg || !sg.name || !(sg.sprite_complete > 0)) continue;
      f[String(sg.name).toLowerCase()] = cle;
    }
    out[num] = { ok: (e.sprite_complete > 0) ? 1 : 0, f };
  }
  pmdEcritCache('formes.json', out);
  return out;
}

/** Les noms francais. Les attaques se raccordent par leur nom ANGLAIS — le CSV n'a pas
 *  les identifiants du simulateur, mais les deux langues portent le meme `move_id`. */
async function pmdNoms() {
  const garde = pmdLitCache('noms.json');
  if (garde) return garde;
  const csv = async (f) => {
    const r = await psGet(PMD_CSV + f, true);
    return (r.error || r.status !== 200 || !r.body) ? '' : r.body.toString('utf8');
  };
  const especes = {};
  (await csv('pokemon_species_names.csv')).split('\n').forEach((l) => {
    const b = l.split(',');
    if (b[1] === '5' && b[0]) especes[b[0]] = b[2];
  });
  const parId = {};
  (await csv('move_names.csv')).split('\n').forEach((l) => {
    const b = l.split(',');
    if (!b[0] || (b[1] !== '5' && b[1] !== '9')) return;
    (parId[b[0]] || (parId[b[0]] = {}))[b[1]] = b[2];
  });
  const attaques = {};
  for (const v of Object.values(parId)) if (v['9'] && v['5']) attaques[v['9']] = v['5'];
  const out = { especes, attaques };
  if (Object.keys(especes).length) pmdEcritCache('noms.json', out);
  return out;
}

/**
 * La table des types, en MULTIPLICATEURS. Le simulateur la range a l'envers de l'usage :
 * il dit ce qu'un type SUBIT (`damageTaken`), avec un code (1 = faible, 2 = resiste,
 * 3 = immunise) qu'il faut traduire. On la retourne une fois pour toutes dans le sens ou
 * l'on s'en sert — attaquant vers defenseur.
 */
function pmdTypes() {
  const chart = pmdDex('typechart');
  const t = {};
  if (!chart) return t;
  for (const [def, d] of Object.entries(chart)) {
    const pris = (d && d.damageTaken) || {};
    for (const [att, code] of Object.entries(pris)) {
      if (!/^[A-Z]/.test(att)) continue;             // `brn`, `par`… ne sont pas des types
      /* LES MULTIPLICATEURS SONT CEUX DE DONJON MYSTERE, pas ceux des jeux principaux :
       * super efficace x1,7 (et non x2), peu efficace x0,7 (et non x0,5), et surtout
       * AUCUNE IMMUNITE — ce qui ne devrait rien faire fait quand meme la moitie.
       * Ca change le jeu bien plus que la troisieme decimale : un coup doublement
       * super efficace et du type de son lanceur valait x2 x2 x1,4 = 5,6 fois les
       * degats, il en vaut 1,7 x 1,7 x 1,5 = 4,3 — et surtout il n'y a plus de
       * rencontre ou l'on ne peut RIEN faire faute d'avoir le bon type. */
      const m = code === 1 ? 1.7 : code === 2 ? 0.7 : code === 3 ? 0.5 : 1;
      (t[att] || (t[att] = {}))[def[0].toUpperCase() + def.slice(1)] = m;
    }
  }
  return t;
}

const PMD_ID = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * QUEL BIOME POUR QUELLE ESPECE. Un Pokemon de feu dans un lac souterrain est une faute
 * de gout qui se voit tout de suite ; c'est aussi ce qui donne un sens a la descente. Le
 * type suffit a decider — et une espece qui n'entre nulle part va en grotte, qui est le
 * fourre-tout assume.
 */
/**
 * OU VIT UNE ESPECE. Dix biomes, et c'est L'ORDRE DE CETTE LISTE qui decide, pas son
 * contenu : on prend le PREMIER type qui correspond. Dracaufeu est Feu/Vol et doit aller
 * a la Cheminee, pas au Pilier ; Leviator est Eau/Vol et va au Lac. Deplacer une ligne
 * deplace des centaines d'especes d'un coup — l'ordre a ete mesure sur le dex entier
 * (1 139 especes) pour qu'aucun biome ne soit ni vide ni fourre-tout.
 *
 * Il y en avait QUATRE, et la grotte ramassait huit types sur dix-huit — Electrik et Psy
 * compris, ce qui ne veut rien dire : 432 especes dans un seul decor. Elle en garde 114,
 * et c'est enfin une grotte.
 *
 * Mesure, especes par biome : foret 174, ruines 180, centrale 136, lac 127, grotte 114,
 * pilier 103, volcan 89, marais 80, prairie 75, congere 61.
 */
const PMD_BIOMES = [
  ['Ice', 'congere'],      // la Glace d'abord : un Lokhlass est Eau/Glace, il neige
  ['Fire', 'volcan'],      // la cle reste `volcan`, le nom affiche est « Cheminée »
  ['Ghost', 'ruines'], ['Psychic', 'ruines'],
  ['Poison', 'marais'],
  ['Electric', 'centrale'], ['Steel', 'centrale'],
  ['Dragon', 'pilier'],
  ['Water', 'lac'],
  ['Grass', 'foret'], ['Bug', 'foret'], ['Fairy', 'foret'],
  ['Flying', 'pilier'],    // apres Feu, Eau et Plante : seuls les purs voleurs montent
  ['Dark', 'grotte'], ['Rock', 'grotte'], ['Ground', 'grotte'], ['Fighting', 'grotte'],
  ['Normal', 'prairie'],
];

function pmdBiomeDe(types) {
  const a = new Set(types || []);
  for (const [t, b] of PMD_BIOMES) if (a.has(t)) return b;
  return 'prairie';
}

/**
/* ============================================== LES TALENTS QUI VOYAGENT ======
 * LE DEX LES A, `djActeur` LES ATTEND — il fallait les faire voyager. Deux choses a
 * savoir, et la premiere a ete mesuree :
 *
 *   — ON NE FAIT VOYAGER QUE CE QUI EST IMPLEMENTE. Le dex connait **321 talents
 *     distincts** : les envoyer tous coute **36,5 ko** sur les 198 du monde (+18 %), pour
 *     que le client en jette 97 %. Filtres sur la table des regles, le monde passe de
 *     **198 367 a 207 118 octets** (+8,7 ko, +4,4 %) et **319 especes sur 1 139**
 *     recoivent une personnalite — un quart du dex, ce qui est la bonne densite pour une
 *     premiere fournee (Levitation 41, Intimidation 31, les trois de starter 88 a elles
 *     seules).
 *   — CETTE LISTE EST UN DOUBLE, ET C'EST LE SEUL RISQUE. `DJ_TALENTS`
 *     (`public/jeu/donjon-regles.js`) porte les EFFETS, celle-ci porte le TRANSPORT. Un
 *     identifiant present ici et pas la-bas ne coute que des octets ; l'inverse eteint un
 *     talent EN SILENCE — il est ecrit, il ne remonte jamais, et rien ne le dit. D'ou le
 *     controle du banc (`test/arcade.js`), qui compare les deux listes caractere pour
 *     caractere. Ne jamais ajouter un talent d'un seul cote.
 *
 * L'IDENTIFIANT est celui de Showdown, en minuscules et sans espace : le dex nomme ses
 * talents en anglais et en clair (« Volt Absorb »), c'est ici qu'on normalise.
 */
const PMD_TALENTS = new Set([
  'intimidate', 'blaze', 'torrent', 'overgrow', 'swarm',
  'static', 'flamebody', 'poisonpoint', 'voltabsorb', 'waterabsorb',
  'guts', 'clearbody', 'whitesmoke', 'fullmetalbody', 'levitate',
]);

/** Les talents d'une espece que le jeu connait, dans l'ordre des emplacements du dex —
 *  `djTalentDe` prend le premier, donc l'ordinaire avant le cache. */
function pmdTalentsDe(s) {
  const t = [];
  for (const cle of Object.keys((s && s.abilities) || {})) {
    const id = String(s.abilities[cle] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (PMD_TALENTS.has(id) && t.indexOf(id) < 0) t.push(id);
  }
  return t;
}

/* ============================ LES STATISTIQUES VIENNENT DE LA ROM, PAS DE SHOWDOWN ===
 *
 * On avait pris les PUISSANCES d'attaque de Donjon Mystere (`lib/moves-pmd.json` : Charge
 * vaut 6 et non 40) et garde les STATISTIQUES des jeux principaux. C'etait la moitie de la
 * conversion, et c'est ce qui rendait le casting injouable : au palier 25, Pikachu mettait
 * DIX-SEPT coups a abattre un Ronflex qui en mettait DEUX.
 *
 * Mesure : chez eux, Pikachu vaut PV 20 / Atq 3 / Def 3 et Ronflex PV 30 / Atq 5 / Def 3 —
 * une vie et demie, et la MEME defense. Chez Showdown : 35/55/40 contre 160/110/65. Ce ne
 * sont pas les memes chiffres a l'echelle pres, ce sont d'AUTRES chiffres : la correlation
 * entre les deux tables, mesuree sur les 487 especes communes, est de 0,2. Caterpie frappe
 * plus fort qu'un Ronflex chez eux. On ne pouvait donc pas « compresser » Showdown, il
 * fallait leur table.
 *
 * ET POUR LES ESPECES QU'ILS N'ONT PAS (Explorateurs du Ciel s'arrete a la generation 4,
 * soit 530 de nos 1139), ON MAPPE PAR RANG. Le 80e centile d'attaque chez Showdown recoit
 * le 80e centile d'attaque chez eux : l'ordre des especes qu'ils ne connaissent pas est
 * celui de Showdown, mais l'ECHELLE est la leur. Une regression lineaire aurait tasse
 * toute la variance (r = 0,2) ; le mapping par rang garde la forme de leur distribution,
 * donc la meme etendue, la meme mediane et les memes extremes.
 */
let PMD_STATS = null;
function pmdStatsTable() {
  if (PMD_STATS) return PMD_STATS;
  try { PMD_STATS = require('./lib/stats-pmd.json').table || {}; }
  catch (e) { PMD_STATS = {}; }
  return PMD_STATS;
}

/** Les echelles de rang, fabriquees une fois : pour chaque stat, les valeurs PMD triees. */
let PMD_ECHELLE = null;
function pmdEchelle() {
  if (PMD_ECHELLE) return PMD_ECHELLE;
  const t = pmdStatsTable();
  PMD_ECHELLE = {};
  for (const k of ['hp', 'atk', 'def', 'spa', 'spd']) {
    PMD_ECHELLE[k] = Object.values(t).map((v) => v[k] || 0).filter((v) => v > 0).sort((a, b) => a - b);
  }
  return PMD_ECHELLE;
}

/** Les valeurs Showdown triees, stat par stat — l'autre moitie du mapping par rang. */
let PS_ECHELLE = null;
function psEchelle(dex) {
  if (PS_ECHELLE) return PS_ECHELLE;
  PS_ECHELLE = {};
  const tout = Object.values(dex).filter((s) => s && s.baseStats);
  for (const k of ['hp', 'atk', 'def', 'spa', 'spd']) {
    PS_ECHELLE[k] = tout.map((s) => s.baseStats[k === 'atk' ? 'atk' : k] || 0).sort((a, b) => a - b);
  }
  return PS_ECHELLE;
}

/** Le rang d'une valeur dans une echelle triee, en fraction (0 = le plus faible). */
function pmdRang(echelle, v) {
  if (!echelle.length) return 0.5;
  let bas = 0, haut = echelle.length;
  while (bas < haut) { const m = (bas + haut) >> 1; if (echelle[m] < v) bas = m + 1; else haut = m; }
  return bas / Math.max(1, echelle.length - 1);
}

/**
 * LES STATS D'UNE ESPECE, A L'ECHELLE DE DONJON MYSTERE. Les leurs quand ils l'ont, sinon
 * les notres passees par le rang. `spe` n'existe pas chez eux — la vitesse y est une
 * facon de se deplacer, pas un nombre — mais notre tour de jeu la lit : on la laisse donc
 * telle quelle, elle ne touche ni aux degats ni a la vie.
 */
/**
 * CE QUE LE RANG NE SAIT PAS DIRE, ET QU'ON CORRIGE A LA MAIN.
 *
 * Les especes posterieures a Explorateurs du Ciel passent par le rang (`pmdStatsDe`), et
 * c'est juste en moyenne — mais faux pour les STARTERS. La ROM place les siens tout en bas
 * de sa distribution d'attaque (Pikachu, Salameche et Arcko valent 3) ; le rang, lui,
 * place une espece a son centile Showdown, et un starter de generation 8 est au milieu du
 * dex. Wushours sortait donc a 13 d'attaque contre 3 a Pikachu — trois fois plus a niveau
 * egal, sur une grille ou l'on choisit les deux au hasard.
 *
 * Une table nommee, donc, et pas une regle de plus : ce sont des cas, pas une loi.
 */
const PMD_MAIN = {
  // Wushours, le starter de la generation 8 : le profil d'un Pikachu, legerement physique.
  kubfu: { hp: 21, atk: 4, def: 3, spa: 2, spd: 2 },
};

function pmdStatsDe(id, s, dex) {
  /* LA VITESSE PASSE PAR LE RANG DANS TOUS LES CAS, et il a fallu s'en apercevoir : chez
   * eux la vitesse n'est pas un nombre — c'est une facon de se deplacer — donc leur table
   * n'en a pas. Laisser celle de Showdown (5 a 180) a cote de stats qui valent 3 a 25
   * aurait fait du TOTAL une mesure de la seule vitesse : `djTotalDe` additionne les cinq,
   * et c'est ce total qui choisit les ennemis d'un etage. On aurait trie le donjon par
   * vitesse sans jamais s'en rendre compte. Elle est donc ramenee a la meme echelle que
   * les autres — l'ordre des especes ne bouge pas, leur poids dans la somme si. */
  const rangSpe = () => {
    const e = pmdEchelle().def || [];
    const r = pmdRang(psEchelle(dex).spe || [], (s.baseStats && s.baseStats.spe) || 50);
    return e.length ? e[Math.min(e.length - 1, Math.round(r * (e.length - 1)))] : 5;
  };
  const main = PMD_MAIN[id];
  if (main) {
    return { hp: main.hp, atk: main.atk, def: main.def, spa: main.spa, spd: main.spd,
      spe: rangSpe() };
  }
  const vrai = pmdStatsTable()[id];
  if (vrai) {
    return { hp: vrai.hp, atk: vrai.atk, def: vrai.def, spa: vrai.spa, spd: vrai.spd,
      spe: rangSpe(), pmd: 1 };
  }
  const pmdE = pmdEchelle(), psE = psEchelle(dex), out = {};
  for (const k of ['hp', 'atk', 'def', 'spa', 'spd']) {
    const e = pmdE[k] || [];
    const r = pmdRang(psE[k] || [], (s.baseStats && s.baseStats[k]) || 50);
    out[k] = e.length ? e[Math.min(e.length - 1, Math.round(r * (e.length - 1)))] : 10;
  }
  out.spe = rangSpe();
  return out;
}

/* LE MONDE. Un objet compact — les cles sont courtes parce qu'il y a mille especes et
 * que ca voyage jusqu'a un iPad en 4G.
 *   n num national · f sous-dossier de forme · m nom francais · t types · s stats
 *   e evolution { i: espece, n: niveau } · b biome · r rang d'evolution (0 = base)
 */
async function pmdMonde() {
  if (PMD_MONDE) return PMD_MONDE;
  const dex = pmdDex('pokedex') || {};
  const formes = await pmdFormes();
  const noms = await pmdNoms();
  const especes = {};
  const biomes = {};
  for (const [, b] of PMD_BIOMES) biomes[b] = biomes[b] || [];
  biomes.prairie = biomes.prairie || [];
  for (const [id, s] of Object.entries(dex)) {
    if (!s || !s.num || s.num <= 0 || s.isNonstandard) continue;
    const num4 = ('0000' + s.num).slice(-4);
    const info = formes[num4];
    if (!info) continue;
    let sous = '';
    if (s.forme) {
      const cle = (info.f || {})[String(s.forme).toLowerCase()];
      if (!cle) continue;                            // forme non dessinee : on ne la tire pas
      sous = cle;
    } else if (!info.ok) continue;                   // espece de base sans planche
    const evoId = (s.evos && s.evos[0]) ? PMD_ID(s.evos[0]) : '';
    const evo = evoId && dex[evoId] ? { i: evoId, n: dex[evoId].evoLevel || 0 } : null;
    const talents = pmdTalentsDe(s);
    especes[id] = {
      n: s.num, f: sous, t: s.types || ['Normal'], s: pmdStatsDe(id, s, dex),
      // `a` N'EST POSE QUE S'IL Y A QUELQUE CHOSE : huit especes sur dix n'ont aucun
      // talent implemente, et un tableau vide leur couterait cinq octets chacune.
      ...(talents.length ? { a: talents } : {}),
      // « Miaouss de Alola » se lit mal : l'elision est la moitie du francais.
      m: (s.forme ? (noms.especes[s.num] || s.baseSpecies || s.name)
        + (/^[AEIOUYH]/i.test(s.forme) ? " d'" : ' de ') + s.forme
        : (noms.especes[s.num] || s.name)),
      e: (evo && evo.n) ? evo : null,
      r: s.prevo ? (dex[PMD_ID(s.prevo)] && dex[PMD_ID(s.prevo)].prevo ? 2 : 1) : 0,
      b: pmdBiomeDe(s.types),
    };
    biomes[especes[id].b].push(id);
  }
  /* LE BOSS : un colosse par biome, tire parmi ce qui ne s'evolue plus et frappe fort.
   * Un boss qui serait un Chenipan ne serait pas un boss.
   *
   * LE SEUIL DESCEND QUAND LE BIOME EST PAUVRE, et c'est tout ce qui a change en passant
   * a dix. A 520 points de stats fixes, mesure sur le dex : le Marais rendait **10**
   * gardiens et la Prairie **11**, contre 39 a 55 ailleurs — soit le meme gardien tous
   * les trois passages dans deux donjons sur dix, et personne pour s'en apercevoir avant
   * la dixieme descente. On relache donc de vingt en vingt jusqu'a en avoir VINGT-CINQ,
   * et jamais sous 450 : en dessous ce n'est plus un colosse. Les huit biomes fournis ne
   * bougent pas d'une espece — ils satisfont le seuil du premier coup.
   * Apres : marais 29, prairie 33, et les autres inchanges. */
  const boss = {};
  const BOSS_ASSEZ = 25, BOSS_MAX = 40;
  for (const b of Object.keys(biomes)) {
    const fixes = biomes[b].filter((id) => !especes[id].e);
    const total = (id) => Object.entries(especes[id].s)
      .reduce((a, [k, v]) => a + (k === 'pmd' ? 0 : v), 0);
    /* LE HAUT DU PANIER, ET NON UN SEUIL EN POINTS. Il y avait deux nombres ecrits en dur
     * — 520 points, 450 au plancher — et ils ont cesse de vouloir dire quelque chose le
     * jour ou les statistiques sont passees a l'echelle de la ROM : les totaux vont
     * desormais de 40 a 131, donc AUCUNE espece ne franchissait 450. Les dix pots de
     * gardiens sont devenus vides, `djBoss` a rendu `null`, et l'arene n'avait plus ni
     * gardien ni coffre — c'est-a-dire plus de sortie. Un seuil absolu ne survit pas a un
     * changement d'echelle ; un RANG, si. On prend donc les vingt-cinq plus forts de
     * chaque biome, quarante au plus. */
    boss[b] = fixes
      .map((id) => ({ id, t: total(id) }))
      .sort((x, y) => y.t - x.t)
      .slice(0, Math.min(BOSS_MAX, Math.max(BOSS_ASSEZ, Math.round(fixes.length * 0.2))))
      .map((x) => x.id);
  }
  PMD_MONDE = { types: pmdTypes(), especes, biomes, boss };
  return PMD_MONDE;
}

/**
 * CE QU'UNE ESPECE APPREND, ET A QUEL NIVEAU. C'est le coeur du systeme : a un niveau
 * donne, un Pokemon a les quatre DERNIERES attaques qu'il sait — comme dans le vrai jeu.
 *
 * Le format du simulateur n'est pas un niveau mais un code par generation : `9L28` =
 * generation 9, niveau 28 ; `9M` = capsule ; `7T` = tuteur. On ne garde que les codes de
 * NIVEAU, et le PLUS RECENT gagne : une attaque apprise au niveau 1 en gen 3 et au niveau
 * 28 en gen 9 doit s'apprendre a 28, sinon un Pikachu de niveau 5 connaitrait Fatal-Foudre.
 */
/** Les attaques d'une espece au rythme de Donjon Mystere — la regle est dans
 *  `lib/moveset.js`, avec la feuille d'Antoine et l'echelle qu'on en a tiree. */
function pmdApprend(id, noms) {
  return MOVESET.apprend(id, noms, pmdDex);
}

/**
 * Le relais d'images. Le chemin est ENFERME par une expression : `sprite/0025/Walk-Anim.png`
 * ou `portrait/0133/Normal.png`, rien d'autre. Sans ce verrou, la route serait un
 * telechargeur universel ouvert a qui est sur le tailnet — on servirait n'importe quel
 * fichier de n'importe quel depot GitHub sous notre propre origine.
 */
async function pmdFichier(sous, res) {
  // DEUX niveaux de dossier apres le numero, et pas un seul : SpriteCollab range les
  // planches CHROMATIQUES sous la forme (`sprite/0025/0000/0001/`). Avec un seul, tout
  // chromatique repartait en 400 et s'affichait en pastille de couleur.
  if (!/^(sprite|portrait)\/[0-9]{4}(\/[0-9]{4}){0,2}\/[A-Za-z][A-Za-z0-9_-]{0,40}\.(png|xml)$/.test(sous)) {
    return send(res, 400, { error: 'chemin refuse' });
  }
  const type = sous.endsWith('.xml') ? 'application/xml; charset=utf-8' : 'image/png';
  const local = path.join(PMD_DIR, sous);
  const entete = { 'content-type': type, 'cache-control': 'public, max-age=604800' };
  if (fs.existsSync(local)) return send(res, 200, fs.readFileSync(local), entete);
  const r = await psGet(PMD_SOURCE + sous, true);
  if (r.error) return send(res, 502, { error: r.error });
  // Beaucoup de formes n'ont pas de sprite : c'est un 404, pas une panne. La page se
  // replie alors sur une pastille de couleur au lieu d'attendre une image qui ne
  // viendra pas.
  if (r.status !== 200 || !r.body || !r.body.length) return send(res, 404, { error: 'absent' });
  try { fs.mkdirSync(path.dirname(local), { recursive: true }); fs.writeFileSync(local, r.body); }
  catch (e) {}
  return send(res, 200, r.body, entete);
}

function brancheShowdown(server) {
  const net = require('net');
  server.on('upgrade', (req, socket, head) => {
    let chemin = String(req.url || '');
    const q = chemin.indexOf('?');
    const requete = q < 0 ? '' : chemin.slice(q + 1);
    if (q >= 0) chemin = chemin.slice(0, q);
    /* ON NE TUE PLUS CE QUI N'EST PAS A NOUS. Node appelle TOUS les ecouteurs
     * `upgrade` : ce `destroy()` coupait la poignee de main du relais `/vm/ws/`
     * quelques microsecondes apres qu'il l'avait acceptee, et la websocket mourait
     * sans un mot cote page. Chacun ignore ce qui ne le regarde pas ; c'est
     * `brancheReste` qui ferme ce dont personne n'a voulu. */
    if (chemin !== PS_CHEMIN) return;
    socket.__pdPris = true;        // c'est a nous : `brancheReste` ne le fermera pas
    // le token, s'il y en a un : une mise a niveau n'est pas une requete ordinaire,
    // elle ne passe pas par `handle` et son controle d'acces
    if (TOKEN) {
      const t = new URLSearchParams(requete).get('token');
      if (t !== TOKEN) { socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); return; }
    }
    const amont = net.connect(PS_PORT, '127.0.0.1', () => {
      let tete = 'GET /showdown/websocket HTTP/1.1\r\n';
      for (const [k, v] of Object.entries(req.headers)) {
        if (k === 'host') continue;
        tete += `${k}: ${Array.isArray(v) ? v.join(', ') : v}\r\n`;
      }
      tete += `host: 127.0.0.1:${PS_PORT}\r\n\r\n`;
      amont.write(tete);
      if (head && head.length) amont.write(head);
      socket.pipe(amont);
      amont.pipe(socket);
    });
    amont.on('error', (e) => {
      // Le simulateur est un service a part : il peut etre arrete. Le dire en clair
      // plutot que de laisser la page attendre une poignee de main qui ne viendra pas.
      log(`showdown injoignable : ${e.message}`);
      try { socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); } catch {}
    });
    socket.on('error', () => amont.destroy());
    socket.on('close', () => amont.destroy());
    amont.on('close', () => socket.destroy());
  });
}

/**
 * LE MULTIJOUEUR DE POLYTRACK — `/poly-api/<...>/multiplayer/host|join`, en websocket.
 *
 * Le bundle le fabrique avec la MEME chaine que ses appels de classement
 * (`new WebSocket("https://vps.kodub.com/" + … )`, le navigateur acceptant le schema
 * http(s) ici) : la reecriture de `polyPatchJs` la transforme donc en adresse relative,
 * qui se resout contre notre origine et arrive ici. Sans ce branchement, `brancheReste`
 * fermerait la prise et le menu multijoueur echouerait sans un mot.
 *
 * `tls.connect` et non `net.connect` comme `brancheVm` : on sort de la machine, le
 * serveur est en 443. Le reste est identique — la poignee de main est RECOPIEE, et
 * l'`Origin` du jeu posee a la main, ce serveur verifiant l'origine comme en HTTP.
 */
function branchePoly(server) {
  const tls = require('tls');
  server.on('upgrade', (req, socket, head) => {
    let chemin = String(req.url || '');
    const q = chemin.indexOf('?');
    const requete = q < 0 ? '' : chemin.slice(q + 1);
    if (q >= 0) chemin = chemin.slice(0, q);
    if (!chemin.startsWith(POLY_API_PREFIXE)) return;
    socket.__pdPris = true;        // c'est a nous : `brancheReste` ne le fermera pas
    if (TOKEN) {
      const t = new URLSearchParams(requete).get('token');
      if (t !== TOKEN) { socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); return; }
    }
    const sous = chemin.slice(POLY_API_PREFIXE.length - 1) || '/';
    if (sous.includes('..')) { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
    const amont = tls.connect(443, POLY_API_HOTE, { servername: POLY_API_HOTE }, () => {
      let tete = `GET ${sous}${requete ? '?' + requete.replace(/(^|&)token=[^&]*/g, '').replace(/^&/, '') : ''} HTTP/1.1\r\n`;
      for (const [k, v] of Object.entries(req.headers)) {
        const n = k.toLowerCase();
        if (n === 'host' || n === 'origin' || n === 'referer' || n === 'cookie') continue;
        tete += `${k}: ${Array.isArray(v) ? v.join(', ') : v}\r\n`;
      }
      tete += `host: ${POLY_API_HOTE}\r\norigin: ${POLY_ORIGINE}\r\n\r\n`;
      amont.write(tete);
      if (head && head.length) amont.write(head);
      socket.pipe(amont);
      amont.pipe(socket);
    });
    amont.on('error', (e) => {
      log(`relais poly : ${POLY_API_HOTE} injoignable (${e.code || e.message})`);
      try { socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); } catch {}
    });
    socket.on('error', () => amont.destroy());
    socket.on('close', () => amont.destroy());
    amont.on('close', () => socket.destroy());
  });
}

/**
 * LES WEBSOCKETS DE LA PAGE LANCEE — `/vm/ws/<hote>/<chemin>`.
 *
 * Un jeu multijoueur parle en socket, et une `ws://localhost:3000` depuis une page
 * `https` est refusee deux fois, pour les deux memes raisons que le reste (le
 * `localhost` de l'iPad, le contenu mixte). On relaie donc la poignee de main telle
 * quelle : les en-tetes de mise a niveau sont recopies mot pour mot — c'est tout ce
 * qu'il y a a faire, le protocole ne nous concerne plus une fois les deux bouts
 * raccordes.
 *
 * `net.connect` et non un client websocket : il n'y a rien a comprendre dans ce qui
 * passe, et un client ajouterait une dependance pour recopier des octets.
 */
function brancheVm(server) {
  const net = require('net');
  server.on('upgrade', (req, socket, head) => {
    let chemin = String(req.url || '');
    const q = chemin.indexOf('?');
    const requete = q < 0 ? '' : chemin.slice(q + 1);
    if (q >= 0) chemin = chemin.slice(0, q);
    if (!chemin.startsWith('/vm/ws/')) return;
    socket.__pdPris = true;        // c'est a nous : `brancheReste` ne le fermera pas
    if (TOKEN) {
      const t = new URLSearchParams(requete).get('token');
      if (t !== TOKEN) { socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); return; }
    }
    const suite = chemin.slice('/vm/ws/'.length);
    const hote = suite.split('/')[0] || '';
    const sous = suite.slice(hote.length) || '/';
    let cible;
    try { cible = new URL('http://' + hote); } catch { socket.destroy(); return; }
    if (!linkPrive(cible.hostname)) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    const port = Number(cible.port || 80);
    const amont = net.connect(port, cible.hostname === 'localhost' ? '127.0.0.1' : cible.hostname, () => {
      // La requete est RECOPIEE : meme chemin cote amont (sans notre prefixe), memes
      // en-tetes, seul `host` change. Le `Sec-WebSocket-Key` doit passer intact, c'est
      // lui que le serveur signe dans sa reponse.
      let tete = `GET ${sous}${requete ? '?' + requete.replace(/(^|&)token=[^&]*/g, '').replace(/^&/, '') : ''} HTTP/1.1\r\n`;
      for (const [k, v] of Object.entries(req.headers)) {
        if (k === 'host') continue;
        tete += `${k}: ${Array.isArray(v) ? v.join(', ') : v}\r\n`;
      }
      tete += `host: ${hote}\r\n\r\n`;
      amont.write(tete);
      if (head && head.length) amont.write(head);
      socket.pipe(amont);
      amont.pipe(socket);
    });
    amont.on('error', (e) => {
      log(`relais vm : ${hote} injoignable (${e.code || e.message})`);
      try { socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); } catch {}
    });
    socket.on('error', () => amont.destroy());
    socket.on('close', () => amont.destroy());
    amont.on('close', () => socket.destroy());
  });
}

/**
 * CE DONT PERSONNE N'A VOULU. Les deux relais ci-dessus ignorent ce qui ne leur
 * appartient pas — c'est la seule facon de faire cohabiter deux ecouteurs `upgrade`,
 * Node les appelant tous. Quelqu'un doit donc fermer la porte a la fin, sinon une
 * mise a niveau vers un chemin inconnu laisse une prise ouverte pour toujours.
 *
 * Pose EN DERNIER : Node appelle les ecouteurs d'un evenement dans l'ordre ou ils ont
 * ete poses, et de facon SYNCHRONE. Celui qui prend la prise la marque
 * (`socket.__pdPris`) au moment ou il reconnait son chemin — pas au moment ou la
 * liaison aboutit, qui vient bien plus tard : on ne peut pas attendre une connexion
 * sortante pour decider si quelqu'un a repondu present.
 */
function brancheReste(server) {
  server.on('upgrade', (req, socket) => {
    if (!socket.__pdPris) socket.destroy();
  });
}

/**
 * SERVIR UNE CARTOUCHE ZIPPEE DEJA OUVERTE.
 *
 * Une DS pese 128 Mo, zippee 58. Laisser le navigateur la decompresser lui fait tenir,
 * au meme instant : les morceaux recus, le blob, l'`arraybuffer` qu'en relit EmulatorJS,
 * la sortie de la decompression, puis la copie ecrite dans le systeme de fichiers du
 * coeur. Sur un iPad, dans un iframe, ca ne passe pas — le coeur rend cinq images et
 * meurt, sans un mot (mesure sur l'appareil d'Antoine).
 *
 * On ouvre donc l'archive ICI, en flux, et l'on envoie la cartouche nue. Le navigateur
 * n'a plus qu'une seule grosse chose en main au lieu de trois, et EmulatorJS ne
 * decompresse plus rien.
 *
 * Lecture du seul en-tete local (`PK\x03\x04`) : on n'a pas besoin du catalogue, la
 * premiere entree est la bonne — ces archives ne contiennent qu'un fichier. `inflateRaw`
 * s'arrete tout seul a la fin du flux compresse, donc le drapeau « taille inconnue »
 * (bit 3, celui des archives ecrites en flux) ne gene pas.
 */
function ouvreZip(fichier, res) {
  // `zlib` n'est requis qu'au fond d'une autre fonction dans ce fichier : on le
  // reprend ici, sinon il est simplement absent de cette portee.
  const zlib = require('zlib');
  const fd = fs.openSync(fichier, 'r');
  try {
    const tete = Buffer.alloc(30);
    if (fs.readSync(fd, tete, 0, 30, 0) < 30 || tete.readUInt32LE(0) !== 0x04034b50) return null;
    const methode = tete.readUInt16LE(8);
    const lnom = tete.readUInt16LE(26), lextra = tete.readUInt16LE(28);
    const nom = Buffer.alloc(lnom);
    fs.readSync(fd, nom, 0, lnom, 30);
    const debut = 30 + lnom + lextra;
    const flux = fs.createReadStream(fichier, { start: debut });
    return { nom: nom.toString('utf8'), methode, flux, ouvre: () => zlib.createInflateRaw() };
  } finally { fs.closeSync(fd); }
}

/** Un nom de cartouche est un nom de FICHIER : ni chemin, ni `..`, ni extension libre. */
function romNom(n) {
  const base = path.basename(String(n || '')).replace(/[/\\]/g, '').replace(/^\.+/, '').slice(-120).trim();
  return ROM_EXT.test(base) ? base : '';
}

/**
 * Ou vit une sauvegarde. Deux natures, a ne pas confondre : `sav` est la PILE de la
 * cartouche — ce que le jeu ecrit lui-meme quand on sauvegarde dedans —, `s1`..`s9`
 * sont des instants pris a la volee. Perdre la premiere fait perdre la partie ; perdre
 * les seconds ne coute qu'un bout de chemin.
 */
function romSave(f, quoi) {
  if (!/^(sav|s[1-9])$/.test(String(quoi || ''))) return '';
  return path.join(ROMS_DIR, 'saves', f + '.' + quoi);
}

function romQuand(f, quoi) {
  try { return Math.round(fs.statSync(romSave(f, quoi)).mtimeMs); } catch { return 0; }
}

/* =========================================================================
 * LA PAGE LANCEE — un `.html` de l'atelier, pose dans le rayon de l'arcade
 * =========================================================================
 *
 * RUN sur un `.py` ouvre le terminal ; RUN sur un `.html` n'avait rien a ouvrir, et
 * repondait « rien a lancer pour un HTML » — alors que c'est justement le seul fichier
 * de l'atelier qui SE REGARDE. L'arcade sait deja poser une page dans un cadre et lui
 * rendre l'ecran : une page lancee y devient une cartouche de plus.
 *
 * IL N'Y EN A QU'UNE A LA FOIS, et c'est voulu : ce n'est pas une bibliotheque, c'est
 * un APERCU — « ce que je viens de lancer ». Lancer un autre `.html` remplace le
 * precedent, comme RUN remplace la commande du terminal.
 *
 * Le chemin est garde sur le disque (`page-lancee.json`) et non en memoire : le serveur
 * se recharge a chaud dix fois par jour, et la cartouche disparaitrait du rayon a chaque
 * fois sans que rien ne le dise.
 */
const PAGE_ETAT = path.join(STATE_DIR, 'page-lancee.json');

/** Ce qui est lance, ou `null`. Relu du disque : un rechargement a chaud ne l'oublie pas. */
function pageLancee() {
  let o = null;
  try { o = JSON.parse(fs.readFileSync(PAGE_ETAT, 'utf8')); } catch { return null; }
  if (!o || !o.path) return null;
  // Le fichier a pu etre supprime ou renomme depuis : une cartouche qui ouvre un cadre
  // vide est pire qu'une cartouche absente.
  try { if (!fs.statSync(o.path).isFile()) return null; } catch { return null; }
  return { path: o.path, nom: path.basename(o.path), dir: path.dirname(o.path), at: o.at || 0 };
}

function posePageLancee(f) {
  const o = { path: f, at: Date.now() };
  try { fs.writeFileSync(PAGE_ETAT, JSON.stringify(o)); } catch (e) { return { error: String(e) }; }
  return pageLancee();
}

/**
 * Les types que sert `/page/`. Plus large que `JEU_TYPES` : une page lancee depuis
 * l'atelier est un vrai dossier de travail — images, polices, sons, un `.wasm` — et un
 * type faux ne se voit pas, la page s'affiche juste sans son style.
 */
const PAGE_TYPES = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.avif': 'image/avif', '.ico': 'image/x-icon', '.bmp': 'image/bmp',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm',
};

/**
 * Les cartouches posees sur le serveur, la derniere touchee en tete. On trie sur la
 * SAUVEGARDE et non sur le fichier : une cartouche copiee une fois ne bouge plus jamais,
 * alors que ce qu'on cherche est « celle a laquelle je jouais hier soir ».
 */
function listeRoms() {
  try { fs.mkdirSync(path.join(ROMS_DIR, 'saves'), { recursive: true }); } catch {}
  let noms = [];
  try { noms = fs.readdirSync(ROMS_DIR); } catch { return []; }
  const out = [];
  for (const n of noms) {
    if (!ROM_EXT.test(n)) continue;
    let st;
    try { st = fs.statSync(path.join(ROMS_DIR, n)); } catch { continue; }
    if (!st.isFile()) continue;
    const etats = [];
    for (let i = 1; i <= 3; i++) {
      const q = romQuand(n, 's' + i);
      if (q) etats.push({ slot: i, quand: q });
    }
    const pile = romQuand(n, 'sav');
    const joue = Math.max(pile, ...etats.map((e) => e.quand), 0);
    out.push({ f: n, taille: st.size, quand: Math.round(st.mtimeMs), pile, etats, joue });
  }
  out.sort((a, b) => (b.joue - a.joue) || a.f.localeCompare(b.f));
  return out;
}

/**
 * Recevoir un fichier en FLUX. `readBody` ne convient pas : il accumule en memoire et
 * plafonne a 32 Mo, alors qu'une cartouche DS en pese jusqu'a 512. On ecrit donc a cote
 * (`.part`) et on ne renomme qu'une fois le transfert fini — une coupure de Wi-Fi au
 * milieu laisserait sinon une cartouche tronquee que le coeur refuserait sans dire
 * pourquoi.
 */
function recoitFichier(req, dest, max) {
  return new Promise((resolve) => {
    const tmp = dest + '.part';
    let taille = 0, fini = false;
    const out = fs.createWriteStream(tmp);
    const rate = (e) => {
      if (fini) return;
      fini = true;
      try { out.destroy(); } catch {}
      try { fs.unlinkSync(tmp); } catch {}
      resolve({ error: e });
    };
    req.on('data', (c) => {
      taille += c.length;
      if (taille > max) { try { req.destroy(); } catch {} rate('fichier trop gros'); }
    });
    req.on('error', () => rate('transfert interrompu'));
    out.on('error', (e) => rate(String((e && e.message) || e)));
    out.on('close', () => {
      if (fini) return;
      fini = true;
      try { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.renameSync(tmp, dest); }
      catch (e) { return resolve({ error: String((e && e.message) || e) }); }
      resolve({ ok: true, taille });
    });
    req.pipe(out);
  });
}

/**
 * Transcrit un fichier audio en texte avec whisper.cpp (installé dans
 * ~/.local/bin/whisper, modèle base dans ~/.local/share/whisper/models/).
 * Le fichier est d'abord converti en WAV 16 kHz mono par ffmpeg, que whisper
 * attend — un m4a ou un webm direct donnerait une transcription vide.
 */
function transcribeAudio(filePath) {
  return new Promise((resolve) => {
    if (!fs.existsSync(WHISPER_BIN) || !fs.existsSync(WHISPER_MODEL)) {
      return resolve({ error: 'whisper non installe — voir RUNBOOK.md § voix' });
    }
    const wav = filePath + '.wav';
    // ffmpeg : conversion en WAV 16 kHz mono, le format attendu par whisper
    const ff = spawn('ffmpeg', ['-y', '-i', filePath, '-ar', '16000', '-ac', '1', wav],
      { stdio: ['ignore', 'ignore', 'pipe'] });
    let ffErr = '';
    ff.stderr.on('data', (c) => { ffErr += c.toString(); });
    ff.on('close', (code) => {
      if (code !== 0) return resolve({ error: 'ffmpeg a echoue : ' + ffErr.slice(-200) });
      const child = spawn(WHISPER_BIN, [
        '-m', WHISPER_MODEL, '-f', wav, '-l', 'fr', '-nt', '-np',
      ], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '', err = '';
      child.stdout.on('data', (c) => { out += c.toString(); });
      child.stderr.on('data', (c) => { err += c.toString(); });
      const timer = setTimeout(() => { try { child.kill('SIGTERM'); } catch {} }, 120000);
      child.on('close', () => {
        clearTimeout(timer);
        try { fs.unlinkSync(wav); } catch {}
        const text = out.trim();
        if (!text) return resolve({ error: 'transcription vide — ' + err.slice(-200) });
        resolve({ ok: true, text });
      });
      child.on('error', (e) => { clearTimeout(timer); resolve({ error: String(e.message || e) }); });
    });
    ff.on('error', (e) => resolve({ error: 'ffmpeg introuvable : ' + e.message }));
  });
}

/**
 * Extrait les propositions d'une réponse de Vibe. On lui demande un JSON strict,
 * mais un modèle peut dévier : on cherche le premier bloc {…} contenant un
 * tableau "propositions", sinon on découpe les lignes en titres.
 */
function parseProposals(text) {
  const t = String(text || '');
  // Essaie d'abord un JSON propre
  const m = t.match(/\{[\s\S]*"propositions"[\s\S]*\}/);
  if (m) {
    try {
      const j = JSON.parse(m[0]);
      if (Array.isArray(j.propositions)) {
        return j.propositions.map((p, i) => ({
          id: 'p' + (i + 1),
          titre: String(p.titre || p.title || p.action || '').slice(0, 120),
          description: String(p.description || p.detail || p.desc || '').slice(0, 400),
        })).filter((p) => p.titre);
      }
    } catch {}
  }
  // Repli : lignes non vides, tronquées
  return t.split('\n').map((l) => l.replace(/^[-*•\d.]\s*/, '').trim())
    .filter((l) => l.length > 3 && l.length < 200)
    .slice(0, 10)
    .map((l, i) => ({ id: 'p' + (i + 1), titre: l.slice(0, 120), description: '' }));
}

/** Trouve le cwd du workspace ASSET_01 dans les projets enregistrés. */
function trouveCwdAsset() {
  const list = loadProjects();
  const p = list.find((x) => /ASSET_01/i.test(x.cwd || ''));
  return p ? p.cwd : null;
}

/**
 * Appelle `vibe -p` directement (sans passer par un agent) pour résumer un vocal.
 * Retourne le texte de la réponse, ou une chaîne vide en cas d'erreur.
 * Utilisé par le traitement des vocaux : pas besoin de garder un agent vivant
 * pour une tâche ponctuelle.
 */
function appelleVibeResume(prompt, cwd) {
  return new Promise((resolve) => {
    if (!fs.existsSync(VIBE_BIN)) return resolve('');
    const args = ['-p', prompt, '--output', 'streaming', '--auto-approve',
      '--workdir', cwd || DEFAULT_CWD, '--add-dir', UPLOADS_DIR, '--trust'];
    const child = spawn(VIBE_BIN, args, {
      cwd: cwd || DEFAULT_CWD,
      env: { ...process.env, PYTHONPATH: [LIB_DIR, process.env.PYTHONPATH].filter(Boolean).join(':') },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let buf = '', reply = '', err = '';
    child.stdout.on('data', (c) => {
      buf += c.toString();
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('{')) continue;
        try {
          const m = JSON.parse(line);
          if (m.type === 'message' && m.role === 'assistant') {
            const txt = (m.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
            if (txt) reply = txt;
          }
        } catch {}
      }
    });
    child.stderr.on('data', (c) => { err += c.toString().slice(0, 500); });
    const timer = setTimeout(() => { try { child.kill('SIGTERM'); } catch {} }, 180000);
    child.on('close', () => { clearTimeout(timer); resolve(reply || ''); });
    child.on('error', () => { clearTimeout(timer); resolve(''); });
  });
}

/**
 * Traitement complet d'un vocal : transcription (whisper) → résumé par Vibe →
 * propositions envoyées au téléphone par SSE. Appelée en arrière-plan depuis
 * la route /api/voice.
 */
async function traiteVocal(filePath) {
  const voiceId = 'v-' + shortId();
  // 1. Transcription
  broadcast('voice-status', { voiceId, step: 'transcription', file: filePath });
  const tr = await transcribeAudio(filePath);
  if (tr.error) {
    broadcast('voice-error', { voiceId, error: tr.error });
    return;
  }
  const transcription = tr.text;
  // 2. Demande à Vibe d'extraire les propositions (appel direct, pas d'agent)
  broadcast('voice-status', { voiceId, step: 'resume', transcription });
  const cwd = trouveCwdAsset() || DEFAULT_CWD;
  const prompt = `Voici la transcription d'un message vocal d'Antoine, enregistré depuis son téléphone.

Transcription :
"""
${transcription}
"""

Ta mission : extraire les demandes de modification à faire dans le projet ASSET_01 (un projet web Python/Flask).

Réponds UNIQUEMENT avec un JSON de cette forme, sans texte avant ni après :
{"propositions": [{"titre": "...", "description": "..."}]}

Règles :
- Une proposition = une modification concrète (fichier + changement).
- Maximum 8 propositions, les plus importantes d'abord.
- Si le vocal ne demande aucune modification, réponds {"propositions": []}.`;
  const reponse = await appelleVibeResume(prompt, cwd);
  // 3. Parse les propositions
  const proposals = parseProposals(reponse);
  // 4. Stocke et envoie au téléphone
  VOICE_PROPOSALS.set(voiceId, {
    id: voiceId,
    transcription,
    proposals: proposals.map((p) => ({ ...p, status: 'pending' })),
    status: 'pending',
    file: filePath,
    createdAt: nowIso(),
  });
  saveVoiceProposals();
  broadcast('voice-proposals', {
    voiceId,
    transcription,
    proposals: proposals.map((p) => ({ ...p, status: 'pending' })),
  });
  log(`vocal ${voiceId} : ${proposals.length} proposition(s) extraite(s)`);
}

/* Un magasin de moto n'est pas l'autre : une concession de marque, une enseigne
 * d'equipement et un garage de quartier ne rendent pas le meme service. Les concessions
 * portent la couleur et les initiales de leur marque — pas son logo, qui est une marque
 * deposee et serait de toute facon illisible dans vingt pixels. */
// L'ordre de cette liste ne decide rien (voir `classeMoto`) : c'est la POSITION du
// mot-cle dans le texte qui tranche.
const MARQUES_MOTO = [
  ['harley-davidson','harley'], ['harley davidson','harley'], ['harley','harley'],
  ['royal enfield','enfield'], ['enfield','enfield'],
  ['moto guzzi','guzzi'], ['guzzi','guzzi'], ['mv agusta','mv'], ['agusta','mv'],
  ['bmw motorrad','bmw'], ['motorrad','bmw'], ['bmw','bmw'],
  ['husqvarna','husqvarna'], ['kawasaki','kawasaki'], ['triumph','triumph'],
  ['yamaha','yamaha'], ['honda','honda'], ['suzuki','suzuki'], ['ducati','ducati'],
  ['aprilia','aprilia'], ['vespa','vespa'], ['piaggio','piaggio'], ['indian','indian'],
  ['benelli','benelli'], ['cf moto','cfmoto'], ['cfmoto','cfmoto'], ['zontes','zontes'],
  ['voge','voge'], ['ktm','ktm'],
];

/* Deux tiers des magasins n'ont aucun tag `brand` : la marque n'est souvent que dans le
 * nom. Et quand `brand` existe il n'est pas normalise (« Yamaha Motor France ») ni
 * unique (« KTM; Triumph »). On cherche donc le mot-cle A L'INTERIEUR des champs utiles.
 *
 * Deux regles de depart, apprises sur « KTM Joinville » (brand « KTM; Triumph »), qui
 * s'affichait en Triumph :
 *   - les champs sont lus l'un apres l'autre, `name` EN TETE : le nom est ce qui est
 *     ecrit sur la facade, il prime sur `brand` ;
 *   - a l'interieur d'un champ on retient le mot-cle le plus a GAUCHE, pas le premier
 *     de notre liste — sinon l'ordre arbitraire d'un tableau de code decidait de
 *     l'enseigne d'un magasin, et sur un multimarque il tombait au hasard. A egalite de
 *     position, le plus long gagne (« bmw motorrad » avant « bmw »).
 * Doit rester identique a `classe_moto` de `app-moto/maquette/build_lieux.py` : c'est
 * le moissonneur qui classe les lieux du fonds, celle-ci ne sert qu'au repli Overpass. */
function classeMoto(t) {
  const champs = ['name', 'brand', 'operator', 'official_name']
    .map((k) => String(t[k] || '').toLowerCase());
  if (champs.some((c) => c.includes('dafy'))) return 'dafy';
  for (const champ of champs) {
    let best = null;
    for (const [mot, cle] of MARQUES_MOTO) {
      const i = champ.indexOf(mot);
      if (i < 0) continue;
      if (!best || i < best[0] || (i === best[0] && mot.length > best[1])) best = [i, mot.length, cle];
    }
    if (best) return 'concess:' + best[2];
  }
  return 'moto';
}

/* LE FONDS LOCAL DE LIEUX.
 *
 * Interroger Overpass a chaque deplacement de carte etait lent (10 a 60 s) et fragile :
 * des zones entieres restaient vides parce que l'instance publique repondait 504 au
 * mauvais moment. On moissonne donc la France une fois pour toutes (voir
 * `app-moto/maquette/build_lieux.py`, une cellule d'un degre par fichier) et on filtre
 * ici en memoire. Plus aucun appel reseau a l'usage : l'affichage est immediat.
 *
 * Le fonds se recharge tout seul quand le moissonneur depose de nouvelles cellules. */

/* L'URBANITE D'UN POINT.
 *
 * Un virage en ville ne vaut rien : c'est un angle de rue entre deux feux. Pour pouvoir
 * le dire, il faut savoir ou est la ville. Source : les 35 000 communes de France avec
 * leur population et leur centre (`app-moto/maquette/build_communes.py`, une requete a
 * geo.api.gouv.fr). Pas Overpass : c'est deja lui qui fait attendre le mode Virages, et
 * il est en panne un jour sur deux.
 *
 * Modele : l'aire d'une agglomeration croit avec sa population, donc son rayon croit en
 * RACINE. 1 000 hab -> 300 m, 20 000 -> 1,3 km, 200 000 -> 4,2 km, Paris -> 13,7 km.
 * L'urbanite vaut 1 au centre et decroit jusqu'a 0 a deux rayons et demi.
 *
 * Les grosses villes sont balayees une par une (il y en a trois cents, c'est gratuit) :
 * leur rayon d'influence depasse la maille de l'index, une recherche par cellule les
 * raterait depuis la banlieue — exactement la ou la question se pose. */
const COMMUNES_F = path.join(SKILL_DIR, 'cache-communes.json');
const COM_CELL = 0.1;                 // ~11 km de cote
const COM_GROSSE = 30000;             // au-dela, balayage lineaire
let comGrille = null, comGrosses = null, comVu = 0;

const rayonVille = (pop) => 300 * Math.sqrt(pop / 1000);
/* Traverser un village n'est pas « etre en ville » — c'est meme ce qu'on cherche. Le
 * poids d'une commune monte donc avec sa population et n'atteint 1 qu'a 15 000 habitants :
 * un bourg de 1 000 ames ne pese que 0,07, une sous-prefecture pese plein. */
const poidsVille = (pop) => Math.min(1, pop / 15000);

function chargeCommunes() {
  if (comGrille && Date.now() - comVu < 36e5) return;
  comVu = Date.now();
  try {
    const brut = JSON.parse(fs.readFileSync(COMMUNES_F, 'utf8'));
    comGrille = new Map(); comGrosses = [];
    for (const c of brut) {
      if (c[2] >= COM_GROSSE) { comGrosses.push(c); continue; }
      const cle = Math.floor(c[1] / COM_CELL) + '_' + Math.floor(c[0] / COM_CELL);
      if (!comGrille.has(cle)) comGrille.set(cle, []);
      comGrille.get(cle).push(c);
    }
  } catch (e) { comGrille = new Map(); comGrosses = []; }
}

const metresEntre = (lon1, lat1, lon2, lat2) =>
  Math.hypot((lon2 - lon1) * 111320 * Math.cos((lat1 * Math.PI) / 180), (lat2 - lat1) * 110540);

/** 0 = pleine campagne, 1 = centre d'agglomeration. */
function urbanite(lon, lat) {
  chargeCommunes();
  let u = 0;
  for (const c of comGrosses) {
    const r = rayonVille(c[2]) * 2.5;
    const d = metresEntre(lon, lat, c[0], c[1]);
    if (d < r) u = Math.max(u, (1 - d / r) * poidsVille(c[2]));
  }
  const gy = Math.floor(lat / COM_CELL), gx = Math.floor(lon / COM_CELL);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const l = comGrille.get((gy + dy) + '_' + (gx + dx));
      if (!l) continue;
      for (const c of l) {
        const r = rayonVille(c[2]) * 2.5;
        const d = metresEntre(lon, lat, c[0], c[1]);
        if (d < r) u = Math.max(u, (1 - d / r) * poidsVille(c[2]));
      }
    }
  }
  return Math.min(1, u);
}

/** Le plus gros village (< 1 500 hab) a portee, ou null. Sert a recompenser les coins perdus. */
function villageProche(lon, lat, rayon) {
  chargeCommunes();
  const gy = Math.floor(lat / COM_CELL), gx = Math.floor(lon / COM_CELL);
  let best = null;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const l = comGrille.get((gy + dy) + '_' + (gx + dx));
      if (!l) continue;
      for (const c of l) {
        if (c[2] >= 1500) continue;
        const d = metresEntre(lon, lat, c[0], c[1]);
        if (d < rayon && (!best || d < best.d)) best = { d: d, nom: c[3], pop: c[2] };
      }
    }
  }
  return best;
}

const LIEUX_DIR = path.join(SKILL_DIR, 'cache-lieux');
const LIEUX_LAT0 = 41.0, LIEUX_LON0 = -5.5;      // origine EXACTE du moissonneur
let lieuxParCellule = null, lieuxVu = 0;

/* ATTENTION a la grille : le moissonneur part de 41,0 en latitude mais de -5,5 en
 * longitude, donc ses cellules tombent sur des demis en longitude (… 0,5 ; 1,5 ; 2,5 …).
 * Calculer la cle avec un simple `floor` des deux cotes ne tombait jamais juste : le
 * fonds n'etait jamais reconnu et chaque affichage repartait vers Overpass. */
const cleCellule = (lat, lon) =>
  (Math.floor(lat - LIEUX_LAT0) + LIEUX_LAT0).toFixed(1) + '_'
  + (Math.floor(lon - LIEUX_LON0) + LIEUX_LON0).toFixed(1);

function cellulesDuCadre(s, w, n, e) {
  const out = [];
  for (let y = Math.floor(s - LIEUX_LAT0); y <= Math.floor(n - LIEUX_LAT0); y++) {
    for (let x = Math.floor(w - LIEUX_LON0); x <= Math.floor(e - LIEUX_LON0); x++) {
      out.push((y + LIEUX_LAT0).toFixed(1) + '_' + (x + LIEUX_LON0).toFixed(1));
    }
  }
  return out;
}

/* Le fonds est indexe PAR CELLULE et non mis a plat : une requete ne lit alors que les
 * une a quatre cellules du cadre, pas les trois cent mille lieux de France. */
function chargeLieux() {
  const maintenant = Date.now();
  if (lieuxParCellule && maintenant - lieuxVu < 60000) return;
  lieuxVu = maintenant;
  const index = new Map();
  try {
    for (const f of fs.readdirSync(LIEUX_DIR)) {
      if (!f.endsWith('.json')) continue;
      try { index.set(f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(LIEUX_DIR, f), 'utf8'))); }
      catch (e) { /* cellule en cours d'ecriture */ }
    }
  } catch (e) { /* pas encore de fonds */ }
  lieuxParCellule = index;
}

/* Reprise de Pacenotes : un service lent ne doit bloquer personne.
 *
 * L'endpoint des lieux attendait jusqu'a trois minutes qu'Overpass veuille bien
 * repondre, en gardant la connexion du telephone ouverte. Mieux vaut rendre ce qu'on a
 * tout de suite : la carte s'affiche, et la prochaine requete retentera. */
function avecDelai(promesse, ms, defaut, quoi) {
  let minuteur;
  return Promise.race([
    promesse.finally(() => clearTimeout(minuteur)),
    new Promise((ok) => {
      minuteur = setTimeout(() => {
        console.warn(`${quoi} : delai de ${ms / 1000} s depasse, on s'en passe`);
        ok(defaut);
      }, ms);
    }),
  ]);
}

/* CORRECTIONS DE CONCESSIONS.
 *
 * OpenStreetMap ne sait pas tout : a Montlhery, les deux seuls magasins de moto
 * recenses portent `brand=Indian Motorcycle` pour l'un et aucun tag de marque pour
 * l'autre — les concessions Kawasaki et Triumph n'y figurent nulle part. Aucun
 * classement, aussi fin soit-il, ne peut deviner ce qui n'est pas dans la donnee.
 *
 * D'ou ce fichier de corrections, applique A LA LECTURE : rattacher une marque ou
 * ajouter un magasin ne demande pas de remoissonner, le fichier est relu chaque minute.
 * Il accepte PLUSIEURS marques par magasin — un multimarque est la regle, pas
 * l'exception : la premiere donne la pastille, les autres s'ecrivent dans le nom. */
const CORRECTIONS_FILE = path.join(SKILL_DIR, 'public', 'moto', 'corrections-marques.json');
let corrections = null, correctionsVu = 0;

function chargeCorrections() {
  if (corrections && Date.now() - correctionsVu < 60000) return corrections;
  correctionsVu = Date.now();
  try { corrections = JSON.parse(fs.readFileSync(CORRECTIONS_FILE, 'utf8')); }
  catch (e) { corrections = { corrige: [], ajoute: [] }; }
  return corrections;
}

const metres = (aLat, aLon, bLat, bLon) =>
  Math.hypot((aLat - bLat) * 111320,
             (aLon - bLon) * 111320 * Math.cos((aLat * Math.PI) / 180));

function nomMarque(cles) {
  const jolis = { honda: 'Honda', yamaha: 'Yamaha', suzuki: 'Suzuki', kawasaki: 'Kawasaki',
    bmw: 'BMW', ducati: 'Ducati', ktm: 'KTM', triumph: 'Triumph', harley: 'Harley-Davidson',
    aprilia: 'Aprilia', piaggio: 'Piaggio', guzzi: 'Moto Guzzi', enfield: 'Royal Enfield',
    husqvarna: 'Husqvarna', mv: 'MV Agusta', benelli: 'Benelli', indian: 'Indian',
    zontes: 'Zontes', cfmoto: 'CFMoto', voge: 'Voge', vespa: 'Vespa' };
  return cles.map((c) => jolis[c] || c).join(', ');
}

function appliqueCorrections(liste, s, w, n, e) {
  const c = chargeCorrections();
  const out = liste.slice();
  for (const r of c.corrige || []) {
    if (!r.marques || !r.marques.length || !r.pres) continue;
    const [la, lo] = r.pres;
    const rayon = r.rayon || 1000;
    for (const x of out) {
      if (r.nom && !String(x.n || '').toLowerCase().includes(String(r.nom).toLowerCase())) continue;
      if (metres(x.lat, x.lon, la, lo) > rayon) continue;
      x.g = 'concess';
      x.b = r.marques[0];
      x.ico = 'ico-concess-' + r.marques[0];
      x.n = String(x.n || '').replace(/\s+—.*$/, '') + ' — ' + nomMarque(r.marques);
    }
  }
  for (const a of c.ajoute || []) {
    if (!a.marques || !a.marques.length) continue;
    if (a.lat < s || a.lat > n || a.lon < w || a.lon > e) continue;
    out.push({ g: 'concess', b: a.marques[0], ico: 'ico-concess-' + a.marques[0],
               n: (a.n || nomMarque(a.marques)) + (a.marques.length > 1 ? ' — ' + nomMarque(a.marques) : ''),
               lat: a.lat, lon: a.lon, _s: 0 });
  }
  return out;
}

// On sert le fonds des qu'UNE cellule du cadre existe : exiger la couverture complete
// revenait a n'avoir rien du tout tant que les 176 cellules n'etaient pas moissonnees.
function fondsCouvre(s, w, n, e) {
  if (!lieuxParCellule || !lieuxParCellule.size) return false;
  return cellulesDuCadre(s, w, n, e).some((c) => lieuxParCellule.has(c));
}

function lieuxDuCadre(s, w, n, e) {
  const out = [];
  for (const c of cellulesDuCadre(s, w, n, e)) {
    const l = lieuxParCellule.get(c);
    if (!l) continue;
    for (const x of l) {
      if (x.lat >= s && x.lat <= n && x.lon >= w && x.lon <= e) out.push(x);
    }
  }
  return out;
}

/* LES POINTS DE VUE — comment on choisit, et pourquoi on en garde moins.
 *
 * La premiere version ne choisissait rien : tout `tourism=viewpoint` d'OSM atterrissait
 * sur la carte. Resultat, onze pastilles dans une seule vue, toutes nommees « Point de
 * vue », dont des bancs face a un etang et des trouees en foret.
 *
 * On les note donc sur ce que la base sait d'eux. Un point de vue que quelqu'un a pris la
 * peine de nommer, d'orienter, ou de relier a une fiche Wikipedia, est presque toujours
 * celui qui vaut l'arret ; un noeud nu pose sans un tag ne l'est presque jamais. */
function noteVue(t) {
  let n = 0;
  if (t.name) n += 2;                                   // quelqu'un l'a juge digne d'un nom
  if (t.wikidata || t.wikipedia) n += 2;                // il existe hors d'OSM
  if (t.viewpoint === 'panorama' || t.panorama === 'yes') n += 1.5;
  if (t.direction) n += 0.6;                            // on sait ou ca regarde
  if (t.ele) n += 0.5;                                  // altitude : souvent un belvedere
  if (t.image || t.wikimedia_commons) n += 0.8;
  if (t.tourism === 'attraction' || t.man_made === 'tower') n += 1;
  if (t.access === 'private' || t.access === 'no') n -= 3;   // inatteignable
  return n;
}

/* Deux filtres, decides sur mesure (echantillon de 200 points de vue, distance a la
 * route calculee par Valhalla) :
 *
 *  - la NOTE : au moins un tag utile. Sur 8 000 points de vue moissonnes, plus de la
 *    moitie n'en portent aucun — ni nom, ni direction, ni altitude, ni photo. Ce filtre
 *    seul enleve 62 % ;
 *  - l'ACCES : a moins de 150 m d'une route carrossable (champ `r`). Il n'enleve que
 *    18 % de plus — la mediane est a 23 m, les points de vue d'OSM sont massivement en
 *    bord de route — mais il ecarte les belvederes de randonnee, inatteignables en moto.
 *
 * Ensemble : -69 %. L'eclaircie a 400 m reste, elle supprime les doublons purs. Le
 * plafond de 35 % qui coupait entre egaux a disparu : le tri se fait desormais sur des
 * criteres, plus sur un rang.
 *
 * Un point de vue dont la distance a la route n'est pas encore mesuree est GARDE : on ne
 * cache pas ce qu'on n'a pas verifie. */
const VUE_NOTE_MIN = 0.5;
const VUE_ROUTE_MAX = 150;

const sansNote = (x) => ({ g: x.g, n: x.n, lat: x.lat, lon: x.lon,
                           ico: x.ico || ('ico-' + x.g), b: x.b || undefined });

function trieVues(liste) {
  const vues = liste.filter((x) => x.g === 'vue');
  const reste = liste.filter((x) => x.g !== 'vue');
  if (!vues.length) return liste.map(sansNote);

  const retenus = vues.filter((v) => (v._s || 0) >= VUE_NOTE_MIN
    && (v.r === undefined || v.r === null || v.r <= VUE_ROUTE_MAX));
  retenus.sort((a, b) => (b._s || 0) - (a._s || 0));

  const gardes = [];
  for (const v of retenus) {
    const proche = gardes.some((g) => {
      const dy = (g.lat - v.lat) * 111320;
      const dx = (g.lon - v.lon) * 111320 * Math.cos((v.lat * Math.PI) / 180);
      return Math.hypot(dx, dy) < 400;
    });
    if (!proche) gardes.push(v);
  }
  return reste.concat(gardes).map(sansNote);
}

const JEU_TYPES = {
  '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

/* =========================================================================
 * LE RELAIS `/vm/` — la page lancee voit le `localhost` DE LA VM
 * =========================================================================
 *
 * Une page de l'atelier qui appelle `http://localhost:3000` echouait deux fois, et
 * aucune des deux ne se corrige dans la page : le `localhost` de l'iPad est celui de
 * l'iPad, et une requete `http` partie d'une page `https` est refusee par le navigateur
 * (contenu mixte). Resultat, un serveur Express lance sur la VM etait INVISIBLE de la
 * seule fenetre depuis laquelle on voulait le voir.
 *
 * `/vm/<schema>/<hote>/<chemin>` va donc frapper a la porte DEPUIS LA VM et ressert la
 * reponse sous notre origine. Trois differences avec `/api/local/`, qui fait un travail
 * voisin pour la colonne navigateur et qu'on ne touche pas :
 *
 *   — TOUTES LES METHODES, et le corps avec. La colonne ne fait qu'afficher ; ici la
 *     page JOUE, elle poste. Un relais en lecture seule transforme chaque action en
 *     405 et l'on cherche le bug dans le jeu ;
 *   — le pont est INJECTE dans la page (`/page-pont.js`) plutot que les adresses
 *     seulement reecrites : une adresse fabriquee a l'execution (`'http://localhost:'
 *     + port`, un `io()` de socket.io) n'apparait nulle part dans le HTML ;
 *   — les WEBSOCKETS passent (`/vm/ws/<hote>/<chemin>`, via `upgrade`). Un jeu
 *     multijoueur sans socket n'est pas un jeu multijoueur.
 *
 * MEME BARRIERE QUE LE RESTE : `linkPrive` n'accepte que les adresses locales. Ce n'est
 * pas un relais vers Internet, et ce n'en sera jamais un — l'URL de l'app est sans
 * jeton.
 */
const VM_PREFIXE = '/vm/';

/** Decoupe `/vm/http/localhost:3000/api/etat` en ses trois morceaux. */
function vmCible(p) {
  const reste = p.slice(VM_PREFIXE.length);
  const coupe = reste.indexOf('/');
  if (coupe < 1) return null;
  const scheme = reste.slice(0, coupe);
  const suite = reste.slice(coupe + 1);
  if (scheme !== 'http' && scheme !== 'https') return null;
  const hote = suite.split('/')[0] || '';
  if (!hote) return null;
  return { scheme, hote, chemin: suite.slice(hote.length) || '/' };
}

/**
 * Le pont, pose EN TETE de la page. Avant tout autre script : il doit avoir remplace
 * `fetch` et `WebSocket` quand le premier script de la page s'execute, sinon le premier
 * appel — souvent celui qui charge l'etat de depart — part sans lui.
 *
 * `<head>` n'est pas garanti : un fichier d'essai commence souvent par `<h1>`. On se
 * rabat alors sur le tout debut du document, apres un eventuel `<!doctype>`.
 */
function vmInjecte(html) {
  const s = String(html);
  const balise = '<script src="' + localTok('/page-pont.js') + '"></script>';
  if (/__pdPont/.test(s)) return s;                       // deja pose
  const tete = /<head[^>]*>/i.exec(s);
  if (tete) return s.slice(0, tete.index + tete[0].length) + balise + s.slice(tete.index + tete[0].length);
  const doc = /<!doctype[^>]*>/i.exec(s);
  if (doc) return s.slice(0, doc.index + doc[0].length) + balise + s.slice(doc.index + doc[0].length);
  return balise + s;
}

// `http://localhost:3000`, `https://127.0.0.1:8080`, `http://0.0.0.0:5173` — ce qui
// designe la machine elle-meme, avec ou sans port.
const VM_ABSOLUE = /\bhttps?:\/\/(?:localhost|0\.0\.0\.0|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?/gi;

/**
 * Reecrire ce que le serveur VOIT. Le pont injecte s'occupe de ce qui est calcule a
 * l'execution ; ici on reprend ce qui est ECRIT — attributs, et texte des scripts en
 * ligne, ou une adresse en dur ne passe par aucune de nos enveloppes avant d'etre
 * posee dans un `<img>`.
 *
 * `base` est la racine de CETTE page : `/page` quand on sert un fichier du disque (une
 * adresse a la racine designe alors le dossier, comme le ferait `express.static`), et
 * `/vm/<schema>/<hote>` quand elle vient d'un vrai serveur.
 *
 * L'ORDRE COMPTE, et c'est le piege deja paye par `localReecrit` : les adresses A LA
 * RACINE d'abord, les absolues ENSUITE. L'inverse prefixe deux fois — une absolue
 * devenue `/vm/http/localhost:3000/x` se fait aussitot reprendre par la regle de la
 * racine.
 */
function vmReecrit(html, base) {
  const vers = (m) => {
    try {
      const u = new URL(m + '/');
      return '/vm/' + u.protocol.replace(':', '') + '/' + u.host;
    } catch { return m; }
  };
  return String(html)
    .replace(/\b(href|src|action|poster|data-src)=(["'])\/(?!\/)/gi, (m, a, q) => a + '=' + q + base + '/')
    .replace(/\bsrcset=(["'])([^"']*)\1/gi, (m, q, v) => 'srcset=' + q
      + v.split(',').map((x) => x.replace(/^(\s*)\/(?!\/)/, '$1' + base + '/')).join(',') + q)
    .replace(VM_ABSOLUE, vers);
}

/** Les en-tetes qu'on ne repasse pas : elles parlent du voyage, pas du contenu — et
 *  les deux premieres interdiraient precisement le cadre dans lequel on affiche. */
const VM_TETES_MUETTES = new Set(['x-frame-options', 'content-security-policy',
  'content-security-policy-report-only', 'strict-transport-security',
  'content-encoding', 'content-length', 'transfer-encoding', 'connection',
  'keep-alive', 'upgrade']);

/* ======================================================================
 *  LE RELAIS `/poly/` — POLYTRACK DANS UN CADRE A NOUS
 * ======================================================================
 *
 * Demande par Antoine « en petit comme le jeu d'echecs », puis confirme apres le releve
 * de ce qu'il faut contourner (voir `docs/arcade.md`). Trois protections de l'auteur se
 * cumulent, et aucune ne se corrige cote page. Ce relais les prend dans l'ordre ou le
 * navigateur les rencontre :
 *
 *   — `/poly/` REDIRIGE vers `/poly/<version>/`, la version etant lue dans l'iframe de
 *     `kodub.com/apps/polytrack` — qui n'est qu'une coquille autour de
 *     `app-polytrack.kodub.com/<version>/`. Elle est DANS le chemin pour deux raisons :
 *     les adresses relatives de la page la portent alors toutes seules, et le cache du
 *     navigateur se perime de lui-meme a la mise a jour du jeu. Sans cela il faudrait
 *     tout servir en `no-store`, soit 1,8 Mo de bundle plus les `.bin` a chaque
 *     ouverture — sur un iPad en 4G, c'est la difference entre jouer et attendre ;
 *   — la reponse perd son `content-security-policy` (`VM_TETES_MUETTES`, deja ecrit
 *     pour `/vm/`) : c'est lui qui nomme kodub.com et ses deux portails partenaires ;
 *   — le HTML recoit `window.polytrackModConfiguration = {unblocked:true}`. Le jeu se
 *     verifie LUI-MEME (`[/\.kodub\.com$/].some(r => r.test(location.hostname))` dans
 *     `main.bundle.js`) et renvoie sinon vers CrazyGames ; ce drapeau est la porte
 *     laissee aux versions moddees, et la poser coute un script de 60 octets la ou un
 *     patch de regex minifiee casserait a la prochaine compilation. On ne pose NI
 *     `modName` NI `author` : ces deux-la ensemble allument un bandeau « mod » qui
 *     n'aurait rien a dire ici ;
 *   — dans le bundle, `https://vps.kodub.com/` devient `/poly-api/`. Ce serveur rend
 *     **403** des que l'`Origin` n'est pas celle du jeu : la requete repart donc d'ici,
 *     avec cette origine posee a la main (`POLY_ORIGINE`). C'est le morceau qui usurpe,
 *     et c'est lui qui rend les classements.
 *
 * CE RELAIS N'EST PAS UNE PORTE VERS INTERNET : deux hotes, nommes en dur, et rien
 * d'autre n'est joignable. C'est la barriere de `linkPrive` ecrite dans l'autre sens.
 *
 * LA LIMITE A CONNAITRE, la meme que `/vm/` : avec `--token`, les sous-requetes de la
 * page — relatives, emises par le navigateur — n'ont pas le jeton et tombent en 401.
 * Ce relais ne sert donc une app qu'en acces libre, ce qui est le cas de ce VPS.
 */
const POLY_PREFIXE = '/poly/';
const POLY_API_PREFIXE = '/poly-api/';
const POLY_PAGE = 'https://www.kodub.com/apps/polytrack';
const POLY_APP = 'app-polytrack.kodub.com';
const POLY_API_HOTE = 'vps.kodub.com';
const POLY_ORIGINE = 'https://app-polytrack.kodub.com';
const POLY_VER_SECOURS = '0.6.3';
/**
 * NOTRE CSP A NOUS, pose a la place de celui qu'on vient de retirer.
 *
 * Il ne protege pas de tout et il faut le dire : servi sous notre origine, ce jeu est
 * du code tiers qui PEUT atteindre `window.parent` et nos routes — c'est le prix du
 * cadre, et l'iframe ne peut pas l'eviter (sans `allow-same-origin`, l'origine devient
 * opaque et `window.localStorage`, que le jeu lit sans garde, leve une `SecurityError` :
 * plus de sauvegarde, et sans doute plus de jeu).
 *
 * Ce qu'il ferme vraiment : **`connect-src 'self'`** — tout ce que le jeu appelle passe
 * desormais par `/poly-api/`, donc une mise a jour qui se mettrait a poster ailleurs
 * serait refusee par le navigateur. `wasm-unsafe-eval` est indispensable (la physique
 * est en WebAssembly), `unsafe-inline` aussi : son index compile porte ses styles et
 * notre drapeau en ligne.
 */
const POLY_CSP = "default-src 'self' data: blob:; "
  + "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; "
  + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; "
  + "connect-src 'self'; media-src 'self' data: blob:; worker-src 'self' blob:; "
  + "frame-ancestors 'self'";
const POLY_VER_TTL = 6 * 3600e3;
let POLY_VER = { v: '', at: 0 };

/**
 * Le numero de version du jeu, lu dans la coquille. Garde 6 h en memoire : c'est une
 * requete sortante, et le jeu ne sort pas deux fois dans la journee.
 *
 * On ne tombe JAMAIS en panne sur cette lecture — `POLY_VER_SECOURS` prend le relais si
 * kodub.com ne repond pas, et la derniere version connue passe avant lui. Une cartouche
 * qui ouvre un cadre vide est pire qu'une cartouche absente.
 */
async function polyVersion() {
  if (POLY_VER.v && Date.now() - POLY_VER.at < POLY_VER_TTL) return POLY_VER.v;
  let v = '';
  try {
    const r = await linkGet(POLY_PAGE, 0);
    const m = /app-polytrack\.kodub\.com\/([0-9][\w.-]{0,15})\//i.exec(String((r && r.body) || ''));
    if (m) v = m[1];
  } catch { v = ''; }
  if (!v) v = POLY_VER.v || POLY_VER_SECOURS;
  if (v !== POLY_VER.v) log(`relais poly : version ${v}`);
  POLY_VER = { v, at: Date.now() };
  return v;
}

/**
 * Le premier segment apres `/poly/` : la version du jeu, et la voiture avec elle.
 *
 * `0.6.3-c2` = version 0.6.3, voiture 2. **LA VOITURE EST DANS LE CHEMIN, PAS DANS UN
 * COOKIE**, et c'est la seule facon qui tienne : un cookie ne fait pas partie de
 * l'adresse, donc le CACHE DU NAVIGATEUR l'ignore. Des que la touche 1 — le jeu
 * d'origine, cacheable 24 h — avait servi une fois, son `car.glb` etait reservi pour
 * toutes les autres voitures : « les voitures ne s'affichent plus, tout reste en mode
 * 1 ». Dans le chemin, chaque voiture a ses propres adresses et la question ne se pose
 * plus — les sous-requetes du jeu sont relatives, elles le portent sans rien savoir.
 */
function polyVerOk(v) { return /^[0-9][\w.]{0,15}(-c[0-9])?$/.test(String(v || '')); }

/** `0.6.3-c2` → { ver: '0.6.3', voiture: 2 }. Sans suffixe, la voiture vaut `null`. */
function polyDecoupe(seg) {
  const m = /^(.+?)-c([0-9])$/.exec(String(seg || ''));
  return m ? { ver: m[1], voiture: Number(m[2]) } : { ver: String(seg || ''), voiture: null };
}

/* ======================================================================
 *  LES MODS — un fichier depose ici remplace celui du jeu
 * ======================================================================
 *
 * Les modeles de PolyTrack ne sont PAS dans le bundle : ce sont des glTF binaires
 * demandes un par un (`models/car.glb`, `road.glb`, `blocks.glb`, `signs.glb`…), plus
 * des images (`images/clouds.jpg`). Ils passent donc tous par ce relais, et c'est le
 * point d'entree d'un mod : **un fichier de meme nom depose dans `poly-mods/` est servi
 * a sa place**, sans toucher une ligne du bundle minifie — qui serait reecrit a la
 * prochaine version du jeu.
 *
 *   ~/.claude/phone_director/poly-mods/models/car.glb      ← remplace la voiture
 *   ~/.claude/phone_director/poly-mods/images/clouds.jpg   ← remplace le ciel
 *
 * Hors du depot, comme les ROM : ce sont des donnees, et `git add -A` n'a pas a les
 * ramasser. Retirer le fichier suffit a revenir au jeu d'origine — il n'y a rien a
 * desinstaller.
 *
 * DEUX CHOSES A NE PAS FAIRE, et la premiere n'est pas une question de gout :
 *   — **ne touche pas au maillage `Collision` de `car.glb`**, ni aux dimensions des
 *     roues. La physique est deterministe et le jeu le VERIFIE (`determinismState`) :
 *     une voiture qui ne roule plus pareil, ce sont des temps qui ne valent plus rien,
 *     et un classement fausse pour les autres. On change ce qui se VOIT ;
 *   — ne renomme pas les noeuds (`Body`, `Wheel0..11`, `Exhaust0..7`, `Suspension`) ni
 *     les materiaux (`Main`, `AirIntake`, `Metal`, `BrakeLight`, `Tire`, `Rim`) : le jeu
 *     les cherche par leur nom pour faire tourner les roues et poser les couleurs du
 *     joueur. Un modele qui les perd s'affiche immobile, ou pas du tout.
 */
const POLY_MODS = path.join(STATE_DIR, 'poly-mods');

/**
 * LE GARAGE — cinq voitures, et la touche qui dit laquelle.
 *
 * `poly-mods/voitures/<n>/` porte tout ce qui appartient a une voiture : son modele
 * (`models/car.glb`) et son moteur (`audio/engine.mp3`, `.ogg`). Un fichier pose a la
 * racine de `poly-mods/` vaut, lui, pour TOUTES — c'est la que vivent le decor et le
 * theme.
 *
 * COMMENT LE RELAIS SAIT DE QUELLE VOITURE IL S'AGIT : la console ouvre la page avec
 * `?v=<n>`, et le serveur **pose un cookie** (`pdcar`) sur cette reponse. C'est le seul
 * moyen simple : les sous-requetes du jeu (`models/car.glb`) sont emises par le
 * chargeur glTF avec une adresse qu'il construit LUI-MEME — ni la question de la page,
 * ni un en-tete a nous n'y survivent. Le cookie, si.
 */
const POLY_VOITURES = 5;

/**
 * Le numero demande : la question d'abord (on vient de taper la touche), le cookie
 * ensuite (les sous-requetes de la page, qui n'ont que lui).
 *
 * TROIS REPONSES, ET LA DIFFERENCE COMPTE : un numero de voiture (1 a 5), **`0` = LE
 * JEU D'ORIGINE** — aucun mod, ni voiture, ni decor, ni retouche du bundle : c'est la
 * touche qui permet de verifier qu'un defaut vient bien de nous —, et `null` quand rien
 * n'est demande, auquel cas les mods communs s'appliquent comme avant.
 */
function polyVoiture(req, url) {
  const brut = url && url.searchParams.get('v');
  const q = Number(brut);
  if (brut !== null && brut !== '' && q >= 0 && q <= POLY_VOITURES) return Math.floor(q);
  return null;
}

/** Le fichier de mod pour ce chemin, s'il existe. La voiture choisie d'abord, le mod
 *  commun ensuite. Rend '' sinon. */
function polyMod(sous, voiture) {
  if (voiture === 0) return '';          // le jeu d'origine : on ne sert RIEN de nous
  const rel = String(sous || '').replace(/^\/+/, '');
  if (!rel || rel.includes('..')) return '';
  const essais = [];
  if (voiture) essais.push(path.join(POLY_MODS, 'voitures', String(voiture), rel));
  essais.push(path.join(POLY_MODS, rel));
  for (const f of essais) {
    // Resolu, il doit rester DANS le dossier des mods : un nom forge ne sert pas le
    // reste du disque par le relais d'un jeu.
    if (!f.startsWith(POLY_MODS + path.sep)) continue;
    try { if (fs.statSync(f).isFile()) return f; } catch {}
  }
  return '';
}

/* Le `<head>` du jeu existe toujours (c'est un index compile par webpack), mais on se
 * rabat sur le debut du document comme `vmInjecte` : une page qu'on ne reconnait pas
 * doit arriver quand meme, et sans le drapeau elle dira elle-meme qu'elle est bloquee. */
/**
 * LE PONT DU SON — on ne commande pas le son d'un jeu qu'on n'a pas ecrit, SAUF qu'il
 * est servi sous notre origine : la console peut donc appeler une fonction DANS sa
 * page. C'est ce que ce pont expose (`__pdSon`), et il doit etre pose avant le bundle,
 * sinon le contexte audio du jeu existe deja quand on l'enveloppe.
 *
 * Ce qu'il enveloppe : la CREATION des `AudioContext`. Il n'y a pas d'autre prise — il
 * n'existe pas de « volume de la page », un `<iframe muted>` n'existe pas non plus, et
 * `display:none` (ce que fait le pli pour arreter le rendu) n'arrete PAS le son : une
 * boucle de rendu suspendue continue de jouer sa musique, et c'est exactement ce qu'on
 * entendait dans l'app, console repliee.
 *
 * Deux details qui ne se devinent pas :
 *   — **LE SILENCE EST LE DEFAUT, ET C'EST LA REGLE LA PLUS IMPORTANTE** (22 novembre
 *     2026). L'etat de depart arrive par l'ADRESSE — `?son=1`, pose par la console — et
 *     non par un message : la console pose la `src` et le premier son peut partir avant
 *     que son `onload` ne reponde. Mais surtout, **cette page s'ouvre par d'autres
 *     chemins que la console** : la colonne navigateur de l'app encadre toute adresse
 *     locale citee dans un flux d'agent (`linkPrive` accepte `.ts.net` et `127.`, et
 *     `/api/local/` retire le CSP comme nous) — il a suffi que je cite
 *     `https://127.0.0.1:8787/poly/0.6.3/` dans une reponse pour qu'Antoine ait la
 *     musique « tout le temps, meme arcade fermee », a cote d'une console vide. Toute
 *     ouverture que la console n'a pas demandee est donc MUETTE, et aucune liste de
 *     chemins a tenir a jour ;
 *   — `resume` est enveloppe lui aussi. Suspendre ne suffit pas : un jeu qui reprend
 *     son contexte au premier geste (c'est la regle d'autoplay, ils le font tous)
 *     rallumerait le son de lui-meme ;
 *   — **la VISIBILITE compte autant que le pli** (22 novembre 2026). « Des que j'ouvre
 *     l'app il y a toujours une musique » : la console reste ouverte d'une session a
 *     l'autre, l'app installee n'est pas rechargee quand on y revient, et le jeu laisse
 *     sur sa piste reprenait donc la ou on l'avait quitte — musique comprise, avant
 *     meme qu'on ait regarde la console. `visibilitychange` suspend quand la page passe
 *     en arriere-plan, et ne reprend **que si le bouton son l'autorise** (`m`) : revenir
 *     dans l'app ne rallume pas un son qu'on avait coupe.
 */
const POLY_PONT = '(function(){var C=[],m=!/(?:^|[?&])son=1/.test(location.search);'
  + 'window.__pdCtxs=C;'
  + 'var A=window.AudioContext||window.webkitAudioContext;'
  + 'if(A&&window.Reflect&&Reflect.construct){var W=function(){'
  + 'var c=Reflect.construct(A,arguments);C.push(c);'
  + 'var r=c.resume?c.resume.bind(c):null;'
  + 'if(r)c.resume=function(){return m?Promise.resolve():r();};'
  + 'if(m){try{c.suspend();}catch(e){}}return c;};'
  + 'W.prototype=A.prototype;window.AudioContext=W;window.webkitAudioContext=W;}'
  + 'function P(){var on=!m&&!document.hidden;'
  + 'for(var i=0;i<C.length;i++){try{on?C[i].resume():C[i].suspend();}catch(e){}}'
  + 'var v=document.querySelectorAll("audio,video");'
  + 'for(var j=0;j<v.length;j++){try{v[j].muted=!on;}catch(e){}}return C.length;}'
  + 'window.__pdSon=function(on){m=!on;return P();};'
  + 'document.addEventListener("visibilitychange",P);'
  // LES CHIFFRES CHANGENT DE VOITURE, ET ILS DOIVENT ETRE LUS **ICI**. Quand on joue,
  // le clavier est dans CETTE page (la console le lui donne expres, sinon les fleches
  // ne conduisent pas) — et les evenements d'un cadre ne remontent JAMAIS a son
  // parent. L'ecouteur pose cote console ne voyait donc rien de ce qu'on tapait en
  // roulant : la touche ne marchait que si l'on avait d'abord clique a cote du jeu.
  // On avale la touche au passage : PolyTrack s'en sert pour ses propres raccourcis.
  + 'window.addEventListener("keydown",function(e){'
  + 'if(e.metaKey||e.ctrlKey||e.altKey||window.parent===window)return;'
  // LES CODES PLUTOT QUE LES CARACTERES : `& e-aigu " ' (` sont les touches 1 a 5 d'un
  // AZERTY sans shift, et les ecrire ici demandait d'echapper un guillemet DANS une
  // chaine JavaScript qui vit elle-meme dans une chaine — un niveau de trop, paye
  // comptant : le guillemet est sorti nu, le script injecte ne compilait plus, et c'est
  // TOUT le pont qui tombait, le son avec.
  + 'var d=/^Digit([1-5])$/.exec(e.code||""),n=d?+d[1]:[38,233,34,39,40].indexOf((e.key||"").charCodeAt(0))+1;'
  + 'if(!(n>=1&&n<=5))return;e.preventDefault();e.stopPropagation();'
  + 'try{window.parent.postMessage({pd:"poly-car",n:n},"*");}catch(x){}'
  + '},true);})()';

function polyInjecte(html) {
  const s = String(html);
  const balise = '<script>window.polytrackModConfiguration={unblocked:true};'
    + POLY_PONT + ';</script>';
  if (/polytrackModConfiguration=\{unblocked/.test(s)) return s;
  const tete = /<head[^>]*>/i.exec(s);
  if (tete) return s.slice(0, tete.index + tete[0].length) + balise + s.slice(tete.index + tete[0].length);
  const doc = /<!doctype[^>]*>/i.exec(s);
  if (doc) return s.slice(0, doc.index + doc[0].length) + balise + s.slice(doc.index + doc[0].length);
  return balise + s;
}

/* Le bundle fait 1,8 Mo et le remplacement est le meme a chaque fois : on garde le
 * resultat par (version, chemin). Un seul jeu, une seule version a la fois — la carte
 * ne depasse pas quelques entrees, et elle part avec le rechargement a chaud. */
const POLY_CACHE = new Map();

/* Le bundle garde est celui qu'on a PATCHE : toucher `bundle.json` doit donc le jeter,
 * sinon on met une couleur au point en rechargeant une page qui ne changera jamais. */
let POLY_MOTIFS_AT = 0;
function polyCacheSuit() {
  let at = 0;
  try { at = fs.statSync(path.join(POLY_MODS, 'bundle.json')).mtimeMs; } catch { at = 0; }
  if (at !== POLY_MOTIFS_AT) { POLY_MOTIFS_AT = at; POLY_CACHE.clear(); }
}

/** `https://vps.kodub.com/` → `/poly-api/`, pour que l'appel reparte d'ici avec la
 *  bonne `Origin`. Le WebSocket du multijoueur y passe aussi : la page le fabrique avec
 *  la meme chaine, et une adresse relative se resout contre notre origine. */
function polyPatchJs(js, brut) {
  const relais = String(js).split('https://' + POLY_API_HOTE + '/').join(POLY_API_PREFIXE);
  // EN MODE BRUT, LE RELAIS RESTE (sans lui le jeu ne joint plus ses classements) mais
  // les retouches de decor sautent : c'est la difference entre « servir le jeu » et
  // « servir nos modifications ».
  return brut ? relais : polyMotifs(relais);
}

/**
 * LES RETOUCHES DU BUNDLE — pour ce qui n'est dans aucun fichier.
 *
 * Remplacer un `.glb` couvre les modeles et leurs materiaux, mais pas ce que le jeu
 * calcule lui-meme : la couleur du terrain, par exemple, est un ENTIER dans son code
 * (`#355638` l'ete, `#a8a8a8` l'hiver, `#aa7642` le desert). Un mod d'ambiance sans ca
 * laisse des collines vert pomme sous un ciel de nuit.
 *
 * `poly-mods/bundle.json` porte donc une liste de remplacements de TEXTE :
 *
 *   [{ "de": "3495480", "vers": "2111058", "quoi": "terrain ete → gris nuit" }]
 *
 * UNE SEULE REGLE, ET ELLE EST STRICTE : un motif qui n'apparait pas **exactement une
 * fois** dans le bundle est IGNORE, et le journal le dit. C'est ce qui rend la chose
 * tenable dans un code minifie qu'on ne controle pas — a la prochaine version du jeu,
 * un motif devenu ambigu ou disparu ne casse rien, il ne s'applique plus. On ne fait
 * jamais « remplace partout » ici : `3495480` ailleurs serait une duree, une graine,
 * une taille de tampon.
 */
function polyMotifs(js) {
  let regles = [];
  try {
    const f = path.join(POLY_MODS, 'bundle.json');
    if (!fs.existsSync(f)) return js;
    regles = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!Array.isArray(regles)) return js;
  } catch (e) { return js; }
  let out = js;
  for (const r of regles) {
    const de = String((r && r.de) || '');
    if (!de) continue;
    const n = out.split(de).length - 1;
    if (n !== 1) { log(`mod poly : « ${r.quoi || de} » ignore (${n} occurrence${n > 1 ? 's' : ''})`); continue; }
    out = out.replace(de, String(r.vers == null ? '' : r.vers));
    log(`mod poly : ${r.quoi || de}`);
  }
  return out;
}

/**
 * L'ALLER-RETOUR, commun aux deux routes. Ce qui les distingue tient en deux champs :
 * `cle` — ou garder le resultat patche, vide pour l'API, dont un classement change a
 * chaque course — et `origine`, l'`Origin` a poser, vide pour l'app.
 *
 * `accept-encoding: identity` comme `/vm/`, pour la meme raison : on doit pouvoir
 * relire le texte pour y ecrire, et `VM_TETES_MUETTES` retire `content-encoding` —
 * repasser un corps gzip sans son en-tete rendrait une bouillie.
 *
 * LES COOKIES NE TRAVERSENT NI DANS UN SENS NI DANS L'AUTRE. Les notres n'ont rien a
 * faire chez un tiers, et un `set-cookie` de kodub pose sur notre origine serait un
 * cookie de plus sur l'app qui porte `/api/shell`. Le jeu n'en a pas besoin : son
 * compte tient dans un jeton qu'il garde lui-meme et qu'il envoie dans ses requetes.
 */
function polyRelais(req, res, cible, opt) {
  const tetes = {};
  for (const [k, v] of Object.entries(req.headers)) {
    const n = k.toLowerCase();
    if (n === 'host' || n === 'connection' || n === 'upgrade' || n === 'accept-encoding'
      || n === 'origin' || n === 'referer' || n === 'cookie') continue;
    tetes[n] = v;
  }
  tetes.host = cible.host;
  tetes['accept-encoding'] = 'identity';
  if (opt.origine) { tetes.origin = opt.origine; tetes.referer = opt.origine + '/'; }
  const amont = https.request(cible, { method: req.method, headers: tetes, timeout: 30000 }, (r) => {
    const sortantes = {};
    for (const [k, v] of Object.entries(r.headers)) {
      const n = k.toLowerCase();
      // `access-control-*` : la reponse revient desormais de NOTRE origine, ces en-tetes
      // ne designent plus personne et un navigateur strict s'en etonnerait.
      if (VM_TETES_MUETTES.has(n) || n === 'set-cookie' || n.startsWith('access-control-')) continue;
      sortantes[n] = v;
    }
    // Le CSP du jeu est tombe avec `VM_TETES_MUETTES` ; on repose le notre a la place.
    if (opt.cle) sortantes['content-security-policy'] = POLY_CSP;
    // CE QU'ON SERT DEPEND DU COOKIE (la voiture choisie) : il faut le dire, sinon un
    // cache partage rend la reponse d'une autre voiture.
    if (opt.cle) sortantes.vary = 'Cookie';
    const type = String(r.headers['content-type'] || '');
    const html = /text\/html/i.test(type);
    const js = /javascript|ecmascript/i.test(type);
    const loc = r.headers.location;
    if ((r.statusCode || 0) >= 300 && (r.statusCode || 0) < 400 && loc) {
      r.resume();
      let vers = null;
      try { vers = new URL(loc, cible); } catch {}
      // Une redirection DANS le jeu reste dans le relais ; une redirection ailleurs
      // n'est pas suivie — ce relais ne connait que deux hotes.
      if (vers && vers.hostname === POLY_APP) {
        const m = /^\/([^/]+)(\/.*)?$/.exec(vers.pathname) || [];
        sortantes.location = localTok(POLY_PREFIXE + (m[1] || '') + (m[2] || '/') + vers.search);
      }
      res.writeHead(r.statusCode, sortantes);
      return res.end();
    }
    if (!html && !js) {
      // Les fichiers du jeu vivent sous un chemin qui porte sa version : ils sont donc
      // immuables, et c'est ce qui evite de retelecharger le `.bin` a chaque ouverture.
      //
      // SAUF CE QU'UN MOD PEUT REMPLACER (`models/`, `audio/`) : ces fichiers-la
      // dependent de la VOITURE CHOISIE, qui voyage par un cookie — et un cache HTTP
      // ne regarde pas les cookies. Des que la touche 1 (le jeu d'origine) a ete
      // utilisee une fois, son `car.glb` cacheable 24 h etait reservi pour TOUTES les
      // autres : « les voitures ne s'affichent plus, tout reste en mode 1 ». Ils
      // passent donc en `no-store`, et le reste porte `Vary: Cookie` par precaution.
      sortantes['cache-control'] = (opt.cle && !opt.perso) ? 'public, max-age=86400' : 'no-store';
      res.writeHead(r.statusCode || 200, sortantes);
      return r.pipe(res);
    }
    const bouts = [];
    let taille = 0;
    let trop = false;
    r.on('data', (ch) => { taille += ch.length; if (taille > 24e6) trop = true; else bouts.push(ch); });
    r.on('end', () => {
      if (trop) return send(res, 502, { error: 'reponse trop grosse pour le relais' });
      const brut = Buffer.concat(bouts).toString('utf8');
      const corps = html ? polyInjecte(brut) : polyPatchJs(brut, opt.brut);
      const cache = html ? 'no-store' : (opt.cle ? 'public, max-age=86400' : 'no-store');
      const ctype = html ? 'text/html; charset=utf-8' : (type || 'text/javascript; charset=utf-8');
      // On garde le JS patche : 1,8 Mo de remplacement a chaque rechargement de page,
      // c'est tout ce qu'on gagne ici, mais c'est gratuit.
      if (opt.cle && js && (r.statusCode || 200) === 200) {
        POLY_CACHE.set(opt.cle, { corps, type: ctype, cache });
      }
      send(res, r.statusCode || 200, corps, { ...sortantes, 'content-type': ctype, 'cache-control': cache });
    });
    r.on('error', () => { try { res.end(); } catch {} });
  });
  amont.on('timeout', () => amont.destroy());
  amont.on('error', (e) => {
    try { send(res, 502, { error: 'kodub injoignable : ' + String(e.code || e.message) }); } catch {}
  });
  if (req.method === 'GET' || req.method === 'HEAD') amont.end();
  else req.pipe(amont);
}

/* ======================================================================
 *  LE RELAIS `/pirates/` — SEA OF PIRATES DANS UN CADRE A NOUS
 * ======================================================================
 *
 * Demande par Antoine le 27 novembre 2026. Meme geste que `/poly/`, mais le releve est
 * TOUT AUTRE — et c'est ce qui rend ce relais trois fois plus court :
 *
 *  — LE JEU EST AUTO-HEBERGE SUR LE CDN DE CRAZYGAMES
 *    (`sea-of-pirates-wgp.game-files.crazygames.com/sea-of-pirates-wgp/<build>/`), et
 *    non chez un auteur. Le numero de build est lu dans la page du portail
 *    (`loaderConfig.url`), comme la version de PolyTrack dans sa coquille ;
 *  — LE SEUL VERROU EST UN REFERER. Sans lui le CDN rend **403**, et seulement sur le
 *    DOCUMENT : les assets passent nus. Avec `referer: crazygames.com` il rend 200 — et
 *    cette reponse-la ne porte **ni `x-frame-options` ni CSP**. Il n'y a donc rien a
 *    arracher, juste un en-tete a poser ;
 *  — LE BUNDLE NE SE VERIFIE PAS. Mesure avant d'ecrire une ligne : aucun
 *    `location.hostname`, aucun test d'iframe, aucune `ancestorOrigins`. C'etait le
 *    dernier mur de PolyTrack, celui qui a coute un patch de bundle a la volee ; ici il
 *    n'existe pas, donc **le BUNDLE n'est jamais relu** : il part en flux, compression
 *    du CDN comprise (d'ou `content-encoding` et `content-length` GARDES, au contraire
 *    de `/poly/` — un corps qu'on ne touche pas reste exact). Seul le DOCUMENT est lu,
 *    pour y poser le pont du son : 11 ko, et c'est le seul moyen de faire taire un jeu
 *    qu'on n'a pas ecrit ;
 *  — LE SERVEUR MULTIJOUEUR N'EST PAS RELAYE. `wss://crazy-pirates-eu.fly.dev` accepte
 *    n'importe quelle `Origin` (verifie : poignee de main 101 depuis une origine
 *    quelconque) et son `/health` repond `access-control-allow-origin: *`. Il suffit de
 *    le NOMMER dans notre CSP ; un relais websocket de plus n'acheterait rien.
 *
 * CE QUE LE COMPTE CRAZYGAMES DEVIENT, parce que la question se reposera : il reste
 * dehors, et ce n'est pas rattrapable ici. Leur SDK ne regarde pas le domaine — il CRIE
 * a ses fenetres parentes (`checkCrazyGamesGF` en postMessage, jusqu'a
 * l'arriere-grand-parent) et attend la confirmation de LEUR cadre-de-jeu. Personne ne
 * repond sous notre origine : au bout de 7 s l'environnement passe a `disabled`, donc
 * pas de compte, pas de pub, pas de lien d'invitation. Le jeu est ECRIT POUR CA
 * (`init()` rend `false`, tout ce qui en depend est saute) et identifie alors un invite
 * par une cle `{gid, secret}` tiree au sort et gardee en localStorage — la carriere vit
 * sur leur serveur contre cette cle. Antoine a donc ici un pirate a lui, durable,
 * multijoueur compris, qui ne fusionnera jamais avec celui de crazygames.com. L'autre
 * demanderait d'encadrer LEUR page (qui refuse le cadre) et d'y faire traverser son
 * cookie de session : du proxy d'identifiants pour un tiers servi sous notre origine.
 * Tranche le 27 novembre : on ne le fait pas, et la sortie `↗` vers le site a ete
 * retiree dans la foulee.
 *
 * CE QUE CE RELAIS COUTE, comme `/poly/` : servi sous notre origine, ce jeu est du code
 * tiers qui peut atteindre `window.parent` et nos routes, `/api/shell` comprise. Les
 * bornes sont les memes — deux hotes nommes en dur, aucun cookie qui traverse dans un
 * sens ni dans l'autre, et un CSP qui ferme `connect-src` sur le seul serveur de jeu.
 */
const SOP_PREFIXE = '/pirates/';
const SOP_PAGE = 'https://www.crazygames.com/game/sea-of-pirates-wgp';
const SOP_HOTE = 'sea-of-pirates-wgp.game-files.crazygames.com';
const SOP_JEU = 'sea-of-pirates-wgp';
const SOP_REFERER = 'https://www.crazygames.com/';
const SOP_MP = 'crazy-pirates-eu.fly.dev';
const SOP_BUILD_SECOURS = '9';

/* `script-src 'self'` SANS `sdk.crazygames.com` : le SDK est bloque EXPRES. Il ne sert
 * ici qu'a la regie publicitaire (le compte, lui, est hors de portee de toute facon),
 * et son chargeur est ecrit pour l'echec — `onerror` resout, `init()` rend `false`.
 * `wasm-unsafe-eval` et `unsafe-inline` : trois.js compile ses shaders et la page porte
 * ses styles. `connect-src` ne nomme que le serveur de parties. */
const SOP_CSP = "default-src 'self' data: blob:; "
  + "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; "
  + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
  + "font-src 'self' data:; media-src 'self' data: blob:; worker-src 'self' blob:; "
  + "connect-src 'self' https://" + SOP_MP + " wss://" + SOP_MP + "; "
  + "frame-ancestors 'self'";

/* On ne repasse pas : ce qui refuse le cadre, ce qui pose un cookie, et ce qui ne vaut
 * que pour le saut precedent. `content-encoding` et `content-length` RESTENT — le corps
 * traverse sans etre touche, les annoncer faux serait le casser. */
const SOP_TETES_MUETTES = new Set(['x-frame-options', 'content-security-policy',
  'content-security-policy-report-only', 'strict-transport-security', 'set-cookie',
  'connection', 'keep-alive', 'transfer-encoding', 'upgrade']);

const SOP_BUILD_TTL = 6 * 3600e3;
let SOP_BUILD = { v: '', at: 0 };

/**
 * LE NUMERO DE BUILD, lu dans la page du portail — il monte a chaque mise a jour du jeu
 * (9 le 27 novembre 2026, pour un jeu publie la veille : ca bouge souvent). Il est DANS
 * LE CHEMIN pour la meme raison que la version de PolyTrack : les adresses relatives du
 * jeu le portent alors toutes seules, il n'y a rien a reecrire, et le cache du
 * navigateur se perime de lui-meme a la mise a jour.
 *
 * On ne tombe JAMAIS en panne sur cette lecture : `SOP_BUILD_SECOURS` prend le relais si
 * crazygames ne repond pas, quitte a servir un build d'hier.
 */
async function sopBuild() {
  if (SOP_BUILD.v && Date.now() - SOP_BUILD.at < SOP_BUILD_TTL) return SOP_BUILD.v;
  let v = '';
  try {
    const r = await linkGet(SOP_PAGE, 0);
    const motif = new RegExp(SOP_HOTE.replace(/\./g, '\\.') + '/' + SOP_JEU + '/([0-9]{1,6})/');
    const m = motif.exec(String((r && r.body) || ''));
    if (m) v = m[1];
  } catch {}
  if (!v) v = SOP_BUILD.v || SOP_BUILD_SECOURS;
  if (v !== SOP_BUILD.v) log(`relais pirates : build ${v}`);
  SOP_BUILD = { v, at: Date.now() };
  return v;
}

/** Le premier segment apres `/pirates/` : le build, et rien d'autre. */
function sopBuildOk(v) { return /^[0-9]{1,6}$/.test(String(v || '')); }

/**
 * L'ALLER-RETOUR. Tout est en flux : aucune reponse n'est lue, donc rien n'est garde en
 * memoire et le CSP est pose sur le seul HTML — un CSP sur une image ne protege rien.
 *
 * LES COOKIES NE TRAVERSENT NI DANS UN SENS NI DANS L'AUTRE. Les notres n'ont rien a
 * faire chez un tiers, et un `set-cookie` du CDN pose sur notre origine serait un cookie
 * de plus sur l'app qui porte `/api/shell`.
 */
/**
 * LE PONT DU SON, pose dans le HTML (11 ko : c'est la SEULE chose qu'on reecrive ici,
 * le bundle n'est jamais touche).
 *
 * Il faut pouvoir couper le son d'un jeu qu'on n'a pas ecrit : il n'y a pas de volume
 * de page, pas d'`<iframe muted>`, et le `display:none` du pli arrete le RENDU mais pas
 * le son — console repliee, la musique continuait dans l'app (paye sur PolyTrack le
 * 22 novembre 2026). Ce qui rend la chose possible, c'est que ce relais sert le jeu
 * sous NOTRE origine : on peut appeler une fonction dans sa page.
 *
 * C'est la partie SON de `POLY_PONT`, recopiee et non partagee — exprès. Le banc de
 * `test/vm.js` lit chaque pont par une expression qu'il `eval`, et un bout commun
 * extrait en constante rendrait les deux illisibles pour lui. Quinze lignes contre un
 * banc aveugle : la copie gagne.
 *
 * `son=1` dans l'adresse, et rien d'autre, allume le son : le pont est MUET par defaut
 * — cette page s'ouvre aussi par des chemins que la console ne connait pas.
 */
const SOP_PONT = '(function(){var C=[],m=!/(?:^|[?&])son=1/.test(location.search);'
  + 'window.__pdCtxs=C;'
  + 'var A=window.AudioContext||window.webkitAudioContext;'
  + 'if(A&&window.Reflect&&Reflect.construct){var W=function(){'
  + 'var c=Reflect.construct(A,arguments);C.push(c);'
  + 'var r=c.resume?c.resume.bind(c):null;'
  + 'if(r)c.resume=function(){return m?Promise.resolve():r();};'
  + 'if(m){try{c.suspend();}catch(e){}}return c;};'
  + 'W.prototype=A.prototype;window.AudioContext=W;window.webkitAudioContext=W;}'
  + 'function P(){var on=!m&&!document.hidden;'
  + 'for(var i=0;i<C.length;i++){try{on?C[i].resume():C[i].suspend();}catch(e){}}'
  + 'var v=document.querySelectorAll("audio,video");'
  + 'for(var j=0;j<v.length;j++){try{v[j].muted=!on;}catch(e){}}return C.length;}'
  + 'window.__pdSon=function(on){m=!on;return P();};'
  + 'document.addEventListener("visibilitychange",P);})()';

/* ----------------------------------------------------------------------
 *  LE PONT DE LA MANETTE — parce que le jeu n'a PAS de Gamepad API
 * ----------------------------------------------------------------------
 *
 * Releve du 27 novembre 2026, avant d'ecrire une ligne : `getGamepads`,
 * `gamepadconnected`, `GamepadButton` — **zero occurrence** dans les 1 070 ko du bundle
 * (14 morceaux, tous decompresses et relus). Sea of Pirates ne regarde donc JAMAIS une
 * manette : brancher la plus belle n'y changera rien, et c'est la vraie reponse a
 * « pourquoi ca ne marche pas » — ce n'est ni le cadre, ni la Permissions Policy
 * (`allow="gamepad"` est bien la depuis le 27 novembre, verifie), c'est le jeu.
 *
 * Ce qu'il lit, en revanche, est entierement imitable, et c'est ce qui rend le pont
 * possible :
 *
 *   — `keydown`/`keyup` sur `window`, et il n'en lit que **`e.code`**. La carte du jeu
 *     est en clair dans le bundle : `{Space:jump, ShiftLeft:sprint, KeyC:crouch,
 *     KeyF/KeyE:interact, KeyQ:cancel, KeyR:reload, KeyV:view, KeyT:shotType,
 *     KeyX:centre}` et `{KeyW/ArrowUp, KeyS/ArrowDown, KeyA/ArrowLeft, KeyD/ArrowRight}`
 *     pour la barre ;
 *   — `mousedown`/`mouseup` sur `window` : bouton **0** = `primary` (on tire),
 *     bouton **2** = `aim` (on vise) ;
 *   — `mousemove`, dont il ne lit que **`movementX`/`movementY`** — bornes a ±300.
 *
 * ET AUCUN `isTrusted` NULLE PART (verifie sur les 14 morceaux) : des evenements
 * fabriques passent donc pour de vrais. C'est tout ce qu'il fallait.
 *
 * DEUX BORNES A CONNAITRE, aucune des deux corrigeable ici :
 *
 *   — LE STICK DROIT NE REGARDE QU'UNE FOIS LA SOURIS CAPTUREE. Le jeu n'accumule son
 *     `_look` que si `pointerLocked || _dragLook` ; un `mousemove` fabrique avant le
 *     premier clic est jete par le jeu lui-meme. Un clic dans le cadre suffit (c'est
 *     lui qui demande la capture), et il a de toute facon lieu : c'est comme ca qu'on
 *     entre dans la partie. La barre, les faces et les gachettes marchent sans cela ;
 *   — CHROME NE REND LES MANETTES QU'APRES UN APPUI, cadre focalise. Rien de propre a
 *     ce jeu : c'est la regle de l'API, la meme qu'ailleurs dans l'app.
 *
 * `select + start` quitte, comme `public/jeu/sortie.js` dans les jeux qu'on ecrit —
 * c'est le seul moyen de sortir d'ici sans lacher la manette, le `Tab` du lanceur ne
 * traversant pas un cadre d'origine tierce.
 */
const SOP_MANETTE = '(function(){'
  + 'if(!navigator.getGamepads)return;'
  /* La carte, lue dans le bundle. Boutons Xbox : A B X Y, LB RB, L3 R3, croix.
   * `ShiftLeft` = courir (B, demande du 28 novembre — c'etait le clic du stick
   * gauche, qui est desormais libre), `KeyF` = interagir (X), `KeyT` = type de tir
   * (Y), `KeyV` = vue premiere/troisieme personne (R3). */
  + 'var B={0:"Space",1:"ShiftLeft",2:"KeyF",3:"KeyT",'
  + '11:"KeyV",12:"KeyW",13:"KeyS",14:"KeyA",15:"KeyD"};'
  /* Les gachettes sont des BOUTONS DE SOURIS : LT vise, RT tire. */
  + 'var S={6:2,7:0};'
  /* L ET R FONT -1 ET +1 DANS LA LISTE (demande du 27 novembre). Le jeu n a pas de
   * touche « arme suivante » : ce qu il a, c est un accumulateur de MOLETTE signe
   * (`_wheelAcc` -> `wheelSteps` dans son releve d entrees), et son selecteur radial
   * s appelle d ailleurs `cpc-wheel`. Un cran de molette par appui, donc — pas de
   * repetition : une molette ne se tient pas. */
  + 'var W={4:-1,5:1};'
  + 'var ON={},TOUS=[],QUIT=0;'
  + 'for(var n in B)TOUS.push("k:"+B[n]);for(var m in S)TOUS.push("m:"+S[m]);'
  + 'for(var w0 in W)TOUS.push("w:"+W[w0]);'
  + 'function K(c,on){try{window.dispatchEvent(new KeyboardEvent(on?"keydown":"keyup",'
  + '{code:c,key:c,bubbles:true,cancelable:true}));}catch(e){}}'
  + 'function M(b,on){try{window.dispatchEvent(new MouseEvent(on?"mousedown":"mouseup",'
  + '{button:b,buttons:on?(b===2?2:1):0,bubbles:true,cancelable:true}));}catch(e){}}'
  + 'function V(x,y){try{window.dispatchEvent(new MouseEvent("mousemove",'
  + '{movementX:x,movementY:y,bubbles:true}));}catch(e){}}'
  + 'function R(n){try{window.dispatchEvent(new WheelEvent("wheel",{deltaY:n*100,'
  + 'bubbles:true,cancelable:true}));}catch(e){}}'
  + 'function agit(c,on){var t=c.charAt(0);'
  + 'if(t==="k")K(c.slice(2),on);else if(t==="m")M(+c.slice(2),on);'
  + 'else if(on)R(+c.slice(2));}'
  /* On n emet que les CHANGEMENTS : un keydown a 60 Hz mettrait `e.repeat` partout. */
  + 'function pose(c,on){on=!!on;if(!!ON[c]===on)return;ON[c]=on;agit(c,on);}'
  + 'function lache(){for(var i=0;i<TOUS.length;i++)pose(TOUS[i],false);}'
  + 'function mort(v){return Math.abs(v)<0.35?0:v;}'
  /* ---- LE VERROU FEINT ----------------------------------------------------
   * Le jeu n'accumule son `_look` que si `pointerLocked || _dragLook`, et il tient
   * `pointerLocked` de `document.pointerLockElement === this.element`. On lui rend donc
   * SON element dans ce getter, et on lui dit que ca a change. Deux precautions :
   * l'element nous arrive par le patch de `requestPointerLock` (c'est le jeu qui nous
   * le donne, on ne devine aucun canvas — il y en a deux), et un VRAI verrou passe
   * toujours avant le notre. */
  + 'var EL=null,FEINT=false,PAD=false,SOURIS=0,CHERCHE=0;'
  + 'var dp=Object.getOwnPropertyDescriptor(Document.prototype,"pointerLockElement");'
  + 'function reel(){try{return dp&&dp.get?dp.get.call(document):null;}catch(e){return null;}}'
  + 'try{Object.defineProperty(document,"pointerLockElement",{configurable:true,'
  + 'get:function(){return reel()||((FEINT&&EL)?EL:null);}});}catch(e){}'
  /* Sur un ECRAN TACTILE le jeu met `lockFirst` a faux et n'appelle jamais
   * `requestPointerLock` : ce patch-ci ne sert donc que sur un vrai ordinateur, ou il
   * donne l'element du premier coup. Le reste du temps, c'est la sonde qui le trouve. */
  + 'var RPL=Element.prototype.requestPointerLock;'
  + 'Element.prototype.requestPointerLock=function(){EL=this;'
  + 'try{return RPL.apply(this,arguments);}catch(e){}};'
  + 'function annonce(){try{document.dispatchEvent('
  + 'new Event("pointerlockchange",{bubbles:true}));}catch(e){}}'
  /* LA SONDE. `_onContextMenu` du jeu ne fait qu'une chose : `preventDefault()` si
   * `pointerLocked` (ou si la cible EST son element). Un `contextmenu` fabrique, de
   * cible `window`, est donc un ORACLE — il repond oui exactement quand le jeu se croit
   * capture. Un evenement non fiable ne declenche aucune action par defaut : rien ne
   * s'ouvre a l'ecran. */
  + 'function sonde(){try{var e=new MouseEvent("contextmenu",{bubbles:true,'
  + 'cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}catch(x){'
  + 'return false;}}'
  /* On essaie chaque canvas jusqu a ce que la sonde reponde oui — il y en a deux, et
   * deviner serait tirer a pile ou face. Si la sonde repond oui DES LE DEPART, c est
   * que quelqu un d autre annule les `contextmenu` : l oracle ne vaut rien, on prend
   * alors le plus grand canvas et on s en contente. */
  + 'function cherche(){if(sonde())return false;'
  + 'var l=[].slice.call(document.querySelectorAll("canvas"));if(!l.length)return false;'
  + 'l.sort(function(a,b){return b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight;});'
  + 'for(var i=0;i<l.length;i++){EL=l[i];FEINT=true;annonce();if(sonde())return true;}'
  + 'EL=null;FEINT=false;annonce();return false;}'
  + 'function verrou(on){on=!!on&&!!EL;if(FEINT===on)return;FEINT=on;annonce();}'
  /* ET ON FILTRE LA VRAIE SOURIS pendant qu'on feint. Le jeu croit la souris capturee :
   * sans ce filtre, promener le curseur vers la croix de fermeture ferait tourner le
   * bateau sur lui-meme. Le pont est pose en tete de `<head>`, donc AVANT le module :
   * c'est la seule fenetre ou l'on peut envelopper ce que le jeu s'apprete a inscrire.
   * `removeEventListener` suit par la table, sinon le jeu ne pourrait plus se defaire. */
  + 'var AE=window.addEventListener,RE=window.removeEventListener,MAP=new WeakMap();'
  + 'window.addEventListener=function(t,h,o){'
  + 'if(t==="mousemove"&&typeof h==="function"){var w=MAP.get(h);'
  + 'if(!w){w=function(e){if(FEINT&&!reel()&&e.isTrusted)return;return h.call(this,e);};'
  + 'MAP.set(h,w);}return AE.call(window,t,w,o);}'
  + 'return AE.apply(window,arguments);};'
  + 'window.removeEventListener=function(t,h,o){'
  + 'if(t==="mousemove"&&typeof h==="function"&&MAP.get(h))'
  + 'return RE.call(window,t,MAP.get(h),o);'
  + 'return RE.apply(window,arguments);};'
  /* La vraie souris reprend la main des qu'on clique : on se retire 3 s, le temps que le
   * jeu demande sa capture pour de bon. Sans cela un clic ne serait plus qu'un tir. */
  + 'window.addEventListener("mousedown",function(e){if(e.isTrusted){'
  + 'SOURIS=Date.now();verrou(false);}},true);'
  /* ---- LA MANETTE DANS LES MENUS -------------------------------------------
   * Les menus de ce jeu sont du HTML, pas du canvas : titre, equipage, pause,
   * reglages — ce sont des `<button>`. Le pont les parcourt donc au FOCUS, a la
   * facon d'une console : croix ou stick gauche pour viser, A pour valider, B pour
   * echap. Tant qu'un menu est a l'ecran la barre du bateau est relachee et la
   * manette ne lui parle plus — sinon on appareillerait en choisissant un reglage.
   *
   * CE QUI FAIT UN MENU : un bouton VISIBLE hors du HUD. « Visible » est plus dur
   * qu'il n'y parait ici — ce jeu laisse ses couches en place et les fait seulement
   * disparaitre (`cp-fade cp-out`), donc `offsetParent` et `elementFromPoint` disent
   * tous les deux OUI sur un ecran de titre efface : une opacite nulle reste
   * cliquable. D'ou `opq`, qui remonte les parents et multiplie les opacites. */
  + 'var MENU=[],VISE=null,SCAN=0,DIRK="",DIRT=0,REP=0,MB={};'
  + 'var ST=0,STS=0,SE=0,SES=0,MODE=0,VIDE=0;'
  + 'try{var CSS=document.createElement("style");CSS.textContent='
  + '".pd-vise{outline:3px solid #f0c674!important;outline-offset:2px!important;'
  + 'box-shadow:0 0 0 7px rgba(240,198,116,.22)!important;}";'
  + 'document.head.appendChild(CSS);}catch(e){}'
  + 'function opq(e){var o=1,n=e;while(n&&n.nodeType===1){var s=getComputedStyle(n);'
  + 'if(s.display==="none"||s.visibility==="hidden")return 0;'
  + 'o*=(s.opacity===""?1:(+s.opacity||0));if(o<0.15)return 0;n=n.parentElement;}return o;}'
  + 'function visible(e){var r=e.getBoundingClientRect();'
  + 'if(r.width<6||r.height<6)return false;'
  + 'if(r.bottom<0||r.right<0||r.top>innerHeight||r.left>innerWidth)return false;'
  + 'if(!opq(e))return false;'
  + 'var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);'
  + 'return !!t&&(t===e||e.contains(t)||t.contains(e));}'
  /* ---- LES MENUS SE PRENNENT A LA MAIN, ON NE LES DEVINE PLUS ----------------
   * TROIS versions d'auto-detection, trois fois la manette morte en jeu
   * (27-28 novembre 2026) : « tout bouton hors `.cp-hud` » (le HUD tactile vit
   * ailleurs — `k-zone`, `cpt-dock`, `cpx`), puis une liste de couches nommees (le
   * panneau d'equipage lateral est un `.cpl-root`), puis « la couche doit barrer
   * l'ecran » (l'icone de messagerie en haut a gauche passait encore). A chaque fois
   * le meme degat, et le pire qui soit : le JEU ne repond plus.
   *
   * LA LECON EST PLUS GENERALE QUE CE JEU : deviner l'intention a partir du DOM d'une
   * interface qu'on n'a pas ecrite est un pari qu'on perd, et le prix du faux positif
   * est ici enorme — on retire au joueur sa barre — alors que le faux negatif ne coute
   * qu'un appui. Donc : **la manette pilote TOUJOURS le bateau**, et c'est le joueur
   * qui donne la main aux menus avec `+`. Plus rien a deviner.
   *
   * Un filet tout de meme : si plus aucun element n'est visable, le mode menu se coupe
   * seul — on ne peut pas rester coince dans un menu qui s'est referme. */
  + 'function scan(){var l=document.querySelectorAll("button,[role=button],a[href]"),o=[];'
  + 'for(var i=0;i<l.length;i++){var e=l[i];if(e.disabled)continue;'
  + 'if(!visible(e))continue;o.push(e);}return o;}'
  /* LE + OUVRE LES REGLAGES DU JEU (demande du 27 novembre). Aucune touche ne les
   * ouvre — mesure faite sur Tab, Echap, P et M : c'est un bouton du HUD, en haut a
   * droite. On vise `cp-menu-btn`, et s'il n'est pas la, le clicable visible le plus
   * a droite de la bande du haut. */
  + 'function reglages(){var b=premier(".cp-menu-btn");'
  + 'if(!b){var l=document.querySelectorAll("button,[role=button]"),x=-1;'
  + 'b=null;for(var i=0;i<l.length;i++){var r=l[i].getBoundingClientRect();'
  + 'if(r.top>innerHeight*0.18||r.width<16)continue;if(!visible(l[i]))continue;'
  + 'if(r.right>x){x=r.right;b=l[i];}}}'
  + 'if(b)try{b.click();}catch(e){}return b;}'
  /* ET SURTOUT : REFERMER POUR DE VRAI. Envoyer `Escape` ne ferme rien dans ce jeu
   * (mesure faite) — le panneau restait donc ouvert, invisible ou non, et le jeu
   * restait dans son etat « modal » : ni barre ni camera, alors qu'on croyait etre
   * ressorti. On reclique donc le bouton de fermeture du panneau (`kit-close`), ou a
   * defaut le bouton du HUD qui l'a ouvert — un interrupteur se rend par ou on l'a
   * pris. On rend aussi le focus et on re-annonce le verrou feint : le jeu recalcule
   * alors `pointerLocked` et la camera repart. */
  + 'function ouvert(){var l=document.querySelectorAll('
  + '".kit-sheet,.cp-pause-box,.cp-modal,.cp-title,.cpl-root");'
  + 'for(var i=0;i<l.length;i++){var r=l[i].getBoundingClientRect();'
  + 'if(r.width>120&&r.height>120&&opq(l[i]))return true;}return false;}'
  /* LE - OUVRE LA CARTE (demande du 28 novembre). Le bouton du HUD porte
   * `aria-label="Sea chart"` et la classe `cpn-map-btn` — releve fait sur la bande du
   * haut, a cote du `cp-menu-btn` qui porte « Pause ». Un interrupteur : represse, il
   * referme. */
  /* On prend le premier VISIBLE, pas le premier du document : le HUD s'efface et se
   * refait, et `querySelector` rendait obstinement un bouton cache pendant qu'un
   * autre, identique, etait a l'ecran. Rien ne se passait, sans rien pour le dire. */
  + 'function premier(sel){var l=document.querySelectorAll(sel);'
  + 'for(var i=0;i<l.length;i++)if(visible(l[i]))return l[i];return null;}'
  + 'function carte(){var b=premier(\'.cpn-map-btn,[aria-label="Sea chart"]\');'
  + 'if(b)try{b.click();}catch(e){}}'
  + 'function ferme(){var c=premier(".kit-close");'
  + 'if(c){try{c.click();}catch(e){}}'
  /* Le repli sur le bouton du HUD n'a lieu QUE si un panneau est encore ouvert :
   * c'est un interrupteur, le recliquer a vide rouvrirait ce qu'on vient de fermer. */
  + 'else if(ouvert()){var b=premier(".cp-menu-btn");'
  + 'if(b)try{b.click();}catch(e){}}'
  + 'try{if(document.activeElement&&document.activeElement.blur)'
  + 'document.activeElement.blur();}catch(e){}'
  + 'annonce();}'
  + 'function vise(e){if(VISE&&VISE.classList)VISE.classList.remove("pd-vise");'
  + 'VISE=e||null;if(VISE){VISE.classList.add("pd-vise");'
  + 'try{VISE.focus({preventScroll:true});}catch(x){}'
  + 'try{VISE.scrollIntoView({block:"nearest",inline:"nearest"});}catch(x){}}}'
  /* Le plus proche DANS LA DIRECTION poussee : l'ecart de travers compte double,
   * sinon on saute a l'autre bout du panneau au lieu du voisin d'en dessous. */
  + 'function bouge(dx,dy){if(!MENU.length)return;'
  + 'var r0=VISE?VISE.getBoundingClientRect():null;'
  + 'var cx=r0?r0.left+r0.width/2:(dx>0?-1e4:1e4);'
  + 'var cy=r0?r0.top+r0.height/2:(dy>0?-1e4:1e4);'
  + 'var best=null,bd=1e12;'
  + 'for(var i=0;i<MENU.length;i++){if(MENU[i]===VISE)continue;'
  + 'var r=MENU[i].getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;'
  + 'var av=(x-cx)*dx+(y-cy)*dy,tr=Math.abs((x-cx)*dy-(y-cy)*dx);'
  + 'if(av<=4)continue;var d=av+tr*2;if(d<bd){bd=d;best=MENU[i];}}'
  + 'if(best)vise(best);}'
  + 'function bord(c,on,f){on=!!on;if(!!MB[c]===on)return;MB[c]=on;if(on)f();}'
  + 'function menu(app,hx,hy){'
  + 'var d=(app(12)||hy<-0.5)?"h":(app(13)||hy>0.5)?"b":(app(14)||hx<-0.5)?"g":'
  + '(app(15)||hx>0.5)?"d":"";'
  + 'if(!d){DIRK="";REP=0;}else{var t=Date.now();'
  + 'if(d!==DIRK){DIRK=d;DIRT=t;REP=0;}else if(t-DIRT>(REP?130:380)){DIRT=t;REP=1;}'
  + 'else d="";}'
  + 'if(d==="h")bouge(0,-1);else if(d==="b")bouge(0,1);'
  + 'else if(d==="g")bouge(-1,0);else if(d==="d")bouge(1,0);'
  + 'bord("a",app(0),function(){if(VISE)try{VISE.click();}catch(x){}});'
  + 'bord("b",app(1),function(){'
  + 'try{window.dispatchEvent(new KeyboardEvent("keydown",'
  + '{code:"Escape",key:"Escape",bubbles:true,cancelable:true}));'
  + 'window.dispatchEvent(new KeyboardEvent("keyup",'
  + '{code:"Escape",key:"Escape",bubbles:true}));}catch(x){}});}'
  + 'function tic(){var l=navigator.getGamepads()||[],p=null;'
  + 'for(var i=0;i<l.length;i++)if(l[i]&&l[i].connected){p=l[i];break;}'
  + 'if(!p){PAD=false;verrou(false);lache();return;}'
  + 'PAD=true;'
  /* On cherche l element tant qu on ne l a pas, toutes les 1,5 s : au premier essai le
   * jeu est encore dans son menu et rien n est branche. La sonde ne tire pas, ne clique
   * pas, n ouvre rien — c est tout ce qu on lui demande. */
  + 'if(Date.now()-SOURIS>3000){if(!EL)'
  + '{if(Date.now()-CHERCHE>1500){CHERCHE=Date.now();cherche();}}'
  + 'else verrou(true);}else verrou(false);'
  + 'var b=p.buttons||[],a=p.axes||[];'
  + 'var app=function(i){var x=b[i];return !!x&&(typeof x==="object"?'
  + '(x.pressed||x.value>0.4):x>0.4);};'
  /* Start SEUL ouvre le panneau de reglages du jeu, et le referme s'il est deja
   * ouvert. Il ne touche PLUS au mode menu — c'est L+R qui le tient. Au RELACHEMENT
   * seulement : `select+start` quitte, et on presse toujours l'un une image avant
   * l'autre. */
  + 'if(app(9)){ST=1;if(app(8))STS=1;}else if(ST){ST=0;'
  + 'var s9=STS;STS=0;if(!s9){if(ouvert())ferme();else reglages();}}'
  /* Select SEUL ouvre la carte, meme precaution : au relachement, et seulement si
   * start n'a pas suivi — la combinaison des deux quitte le jeu. */
  + 'if(app(8)){SE=1;if(app(9))SES=1;}else if(SE){SE=0;'
  + 'var s8=SES;SES=0;if(!s8)carte();}'
  + 'if(app(8)&&app(9)){if(!QUIT){QUIT=1;lache();'
  + 'try{window.parent.postMessage({pd:"quitterJeu"},"*");}catch(e){}}return;}QUIT=0;'
  /* Le voulu d abord, le diff ensuite : la croix ET le stick gauche mènent aux memes
   * touches, les poser l un apres l autre ferait relacher ce que l autre tient. */
  + 'var hx=mort(a[0]||0),hy=mort(a[1]||0);'
  /* Le relevé des menus coute une passe de style : 5 fois par seconde suffit pour
   * la main, et c'est 12 fois moins que le rythme du pont. */
  /* LE MODE MENU SE TIENT : L+R ensemble, et rien d'autre (demande du 28 novembre —
   * une bascule se perd, un maintien se voit). Relaches, on est sur le bateau. Et
   * tant qu'il n'y a rien a viser, le maintien ne fige pas la barre : on retombe sur
   * les commandes du jeu. */
  + 'var lr=app(4)&&app(5);'
  + 'if(lr&&!MODE){MODE=1;SCAN=0;}'
  + 'if(!lr&&MODE){MODE=0;vise(null);MENU=[];'
  + 'try{if(document.activeElement&&document.activeElement.blur)'
  + 'document.activeElement.blur();}catch(x){}annonce();}'
  + 'if(MODE&&Date.now()-SCAN>200){SCAN=Date.now();MENU=scan();'
  + 'if(MENU.length){if(!VISE||MENU.indexOf(VISE)<0)vise(MENU[0]);}else vise(null);}'
  + 'if(MODE&&MENU.length){lache();menu(app,hx,hy);return;}MB={};'
  + 'var v={};'
  + 'for(var n2 in B)if(app(n2))v["k:"+B[n2]]=1;'
  + 'for(var m2 in S)if(app(m2))v["m:"+S[m2]]=1;'
  + 'for(var w2 in W)if(!lr&&app(w2))v["w:"+W[w2]]=1;'
  + 'if(hy<0)v["k:KeyW"]=1;if(hy>0)v["k:KeyS"]=1;'
  + 'if(hx<0)v["k:KeyA"]=1;if(hx>0)v["k:KeyD"]=1;'
  + 'for(var t=0;t<TOUS.length;t++)pose(TOUS[t],v[TOUS[t]]);'
  + 'var rx=mort(a[2]||0),ry=mort(a[3]||0);'
  + 'if(rx||ry)V(Math.round(rx*18),Math.round(ry*18));}'
  + 'setInterval(tic,16);window.addEventListener("blur",lache);})()';

/** Le pont part EN TETE DE `<head>`, donc avant le module du jeu : un contexte audio
 *  cree avant lui echapperait a l'enveloppe, et ce serait le seul qui joue. */
function sopInjecte(html) {
  const s = String(html);
  if (s.includes('__pdSon')) return s;
  const balise = '<script>' + SOP_PONT + ';' + SOP_MANETTE + ';</script>';
  const tete = /<head[^>]*>/i.exec(s);
  if (tete) return s.slice(0, tete.index + tete[0].length) + balise + s.slice(tete.index + tete[0].length);
  return balise + s;
}

function sopRelais(req, res, cible) {
  const tetes = {};
  for (const [k, v] of Object.entries(req.headers)) {
    const n = k.toLowerCase();
    if (n === 'host' || n === 'connection' || n === 'upgrade' || n === 'origin'
      || n === 'referer' || n === 'cookie') continue;
    tetes[n] = v;
  }
  tetes.host = SOP_HOTE;
  // L'EN-TETE QUI FAIT TOUT : sans lui le CDN rend 403 sur le document.
  tetes.referer = SOP_REFERER;
  // LE DOCUMENT SE RECONNAIT A SON CHEMIN, et il faut le savoir AVANT de demander :
  // c'est le seul qu'on relise (pour y poser le pont du son), donc le seul qui doive
  // arriver en clair. Le reste garde la compression du CDN et traverse verbatim.
  const doc = /\.html?$/i.test(cible.pathname);
  if (doc) tetes['accept-encoding'] = 'identity';
  const amont = https.request(cible, { method: req.method, headers: tetes, timeout: 30000 }, (r) => {
    const sortantes = {};
    for (const [k, v] of Object.entries(r.headers)) {
      const n = k.toLowerCase();
      // `access-control-*` : la reponse revient de NOTRE origine, ces en-tetes ne
      // designent plus personne.
      if (SOP_TETES_MUETTES.has(n) || n.startsWith('access-control-')) continue;
      sortantes[n] = v;
    }
    const code = r.statusCode || 200;
    const loc = r.headers.location;
    if (code >= 300 && code < 400 && loc) {
      // Une redirection DANS le jeu reste dans le relais ; ailleurs, on ne suit pas.
      let vers = null;
      try { vers = new URL(loc, cible); } catch {}
      const m = vers && vers.hostname === SOP_HOTE
        ? new RegExp('^/' + SOP_JEU + '(/.*)$').exec(vers.pathname) : null;
      if (m) sortantes.location = localTok(SOP_PREFIXE.slice(0, -1) + m[1] + vers.search);
      r.resume();
      res.writeHead(code, sortantes);
      return res.end();
    }
    if (doc || /text\/html/i.test(String(r.headers['content-type'] || ''))) {
      sortantes['content-security-policy'] = SOP_CSP;
      sortantes['cache-control'] = 'no-store';
      // On REECRIT ce corps : sa longueur et son encodage d'origine ne valent plus rien.
      delete sortantes['content-length'];
      delete sortantes['content-encoding'];
      const bouts = [];
      r.on('data', (ch) => bouts.push(ch));
      r.on('end', () => {
        const brut = Buffer.concat(bouts).toString('utf8');
        send(res, code, sopInjecte(brut), { ...sortantes, 'content-type': 'text/html; charset=utf-8' });
      });
      r.on('error', () => { try { res.end(); } catch {} });
      return;
    }
    res.writeHead(code, sortantes);
    r.pipe(res);
  });
  amont.on('timeout', () => amont.destroy());
  amont.on('error', (e) => {
    try { send(res, 502, { error: 'crazygames injoignable : ' + String(e.code || e.message) }); } catch {}
  });
  amont.end();
}

/* ======================================================================
 *  LES PORTS LOCAUX — ce qui ECOUTE sur cette machine, et qui s'affiche
 * ======================================================================
 *
 * LE RELAIS `/vm/` SAIT DEJA ALLER CHERCHER `localhost:3000` ; ce qui manquait, c'est
 * de SAVOIR QUE QUELQU'UN Y ECOUTE. Un serveur lance a la main depuis un terminal — un
 * `node serveur.js`, un `vite`, un `python -m http.server` — n'annonce son port a
 * personne : il fallait le retenir, le taper, et se tromper d'un chiffre. La cartouche
 * « Local ports » de l'arcade lit donc cette liste et la montre.
 *
 * TROIS CHOSES QUE CETTE ROUTE FAIT ET QUI NE SE DEVINENT PAS :
 *
 *  — ELLE NE GARDE QUE CE QUI EST ATTEIGNABLE SUR LA BOUCLE. `ss` rend aussi les
 *    prises liees a une seule adresse exterieure (un transfert ssh sur l'adresse
 *    Tailscale, par exemple) : le relais, qui frappe sur `localhost`, n'y arriverait
 *    jamais. Une carte qui ouvre un cadre vide est pire qu'une carte absente ;
 *  — ELLE SONDE CHAQUE PORT, et c'est ce qui rend la liste lisible : une base de
 *    donnees et un serveur de dev ecoutent de la meme facon, seule la REPONSE les
 *    distingue. On recupere au passage le `<title>` de la page d'accueil — le nom du
 *    projet, donc, et non un numero ;
 *  — ELLE S'EFFACE DE LA LISTE. Notre propre port s'y trouve comme les autres, et
 *    l'ouvrir afficherait l'app DANS l'app, a l'infini. Meme raison pour le 443 :
 *    c'est `tailscale serve`, qui ne fait que nous ramener ici.
 */

// Ce qui ne sera jamais une page : ssh, le resolveur DNS, l'imprimante. Et ce qui
// ramene sur nous : notre port, et le 443 de `tailscale serve`.
const PORTS_MUETS = new Set([22, 53, 631, 443]);

/** Vrai si cette adresse d'ecoute repond quand on frappe sur la boucle locale. */
function portSurBoucle(adr) {
  const h = String(adr || '').replace(/%.*$/, '').replace(/^\[|\]$/g, '');
  return h === '0.0.0.0' || h === '*' || h === '::' || h === '::1' || /^127\./.test(h);
}

/** La commande du processus, et non le seul nom du binaire : trois `node` dans la liste
 *  ne disent rien, `node serveur.js` dit tout. Illisible pour un processus d'un autre
 *  utilisateur — on retombe alors sur ce que `ss` donne. */
function portCommande(pid) {
  try {
    const brut = fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').split('\0').filter(Boolean);
    if (!brut.length) return '';
    const bouts = [path.basename(brut[0])];
    for (const a of brut.slice(1, 3)) if (!a.startsWith('-')) bouts.push(path.basename(a));
    return bouts.join(' ').slice(0, 60);
  } catch { return ''; }
}

/** Ce qui ecoute, lu de `ss`. Un port par entree, meme s'il est lie deux fois (IPv4 et
 *  IPv6) : c'est UN serveur, il ne doit apparaitre qu'une fois. */
function portsEcoutes() {
  let brut = '';
  try {
    brut = execFileSync('ss', ['-ltnpH'], { encoding: 'utf8', timeout: 5000 });
  } catch (e) {
    return { error: 'ss est introuvable ou a echoue : ' + String(e.code || e.message) };
  }
  const vus = new Map();
  for (const ligne of brut.split('\n')) {
    const m = /^\s*LISTEN\s+\S+\s+\S+\s+(\S+)\s/.exec(ligne);
    if (!m) continue;
    const adr = m[1];
    const coupe = adr.lastIndexOf(':');
    if (coupe < 1) continue;
    const port = Number(adr.slice(coupe + 1));
    if (!port || PORTS_MUETS.has(port) || port === PORT) continue;
    if (!portSurBoucle(adr.slice(0, coupe))) continue;
    const q = /users:\(\("([^"]+)",pid=(\d+)/.exec(ligne);
    const deja = vus.get(port);
    // A egalite, on garde l'entree qui PORTE un processus : `ss` ne le donne que pour
    // nos propres processus, et l'une des deux lignes d'un meme port peut l'ignorer.
    if (deja && (deja.pid || !q)) continue;
    vus.set(port, {
      port,
      pid: q ? Number(q[2]) : 0,
      proc: q ? q[1] : '',
      cmd: q ? portCommande(Number(q[2])) : '',
    });
  }
  return { ports: [...vus.values()].sort((a, b) => a.port - b.port) };
}

/**
 * FRAPPER A LA PORTE. Un port qui ecoute n'est pas forcement une page : on demande `/`
 * et on regarde ce qui revient. `https` n'est tente que si le dialogue s'est mal passe
 * AUTREMENT qu'en refus de connexion — parler HTTP a un serveur TLS casse l'analyse de
 * la reponse, et c'est exactement la trace qu'on suit.
 */
function portSonde(port, scheme) {
  const mod = scheme === 'https' ? https : http;
  return new Promise((ok) => {
    let rendu = false;
    const fini = (q) => { if (!rendu) { rendu = true; ok(q); } };
    let q;
    try {
      q = mod.request({
        host: '127.0.0.1', port, path: '/', method: 'GET', timeout: 1200,
        rejectUnauthorized: false,
        headers: { host: 'localhost:' + port, 'user-agent': 'phone_director/ports',
          accept: 'text/html,*/*', connection: 'close' },
      }, (r) => {
        const bouts = [];
        let n = 0;
        r.on('data', (ch) => { n += ch.length; if (n <= 65536) bouts.push(ch); else r.destroy(); });
        const lu = () => {
          const txt = Buffer.concat(bouts).toString('utf8');
          const t = /<title[^>]*>([^<]{1,160})/i.exec(txt);
          fini({
            web: true, scheme, code: r.statusCode || 0,
            titre: t ? t[1].replace(/\s+/g, ' ').trim() : '',
            type: String(r.headers['content-type'] || '').split(';')[0],
          });
        };
        r.on('end', lu);
        r.on('close', lu);
        r.on('error', () => fini({ web: true, scheme, code: r.statusCode || 0, titre: '', type: '' }));
      });
    } catch { return fini({ web: false, quoi: 'adresse invalide' }); }
    q.on('timeout', () => { q.destroy(); fini({ web: false, quoi: 'ne répond pas' }); });
    q.on('error', (e) => {
      const code = String(e.code || e.message);
      if (scheme === 'http' && code !== 'ECONNREFUSED') return portSonde(port, 'https').then(fini);
      fini({ web: false, quoi: code === 'ECONNREFUSED' ? 'refuse la connexion' : 'ne parle pas HTTP' });
    });
    q.end();
  });
}

/** La liste complete, sondee en parallele : vingt ports sondes l'un apres l'autre
 *  tiendraient l'ecran une vingtaine de secondes. */
async function portsLocaux() {
  const l = portsEcoutes();
  // LE NOM DE LA MACHINE PART AVEC LA LISTE. « localhost » ne veut rien dire sur un
  // iPad : c'est le localhost de l'iPad qu'on y lit, et c'est precisement le
  // malentendu que cette cartouche doit lever — ces ports-la sont ceux de la VM.
  const hote = require('os').hostname();
  if (l.error) return { error: l.error, hote, ports: [] };
  const ports = await Promise.all(l.ports.map(async (p) => ({ ...p, ...(await portSonde(p.port, 'http')) })));
  return { hote, ports };
}

/**
 * UNE CONVERSATION VIVANTE : au travail, en attente d'un accord, ou touchee dans les
 * quatre dernieres heures. C'est la meme regle que le pied de flux de l'app (`fresh`
 * dans `index.html`) — ce que le serveur envoie et ce que l'app affiche doivent dire la
 * meme chose, sinon on reconstruit du DOM pour des cartes masquees.
 */
const FRAIS_MS = 4 * 3600 * 1000;
function estFrais(a) {
  if (!a) return false;
  if (a.status === 'busy' || a.awaiting || (a.queue && a.queue.length)) return true;
  /* C'EST LA DERNIERE CONSIGNE QUI COMPTE, PAS LE DERNIER EVENEMENT. Mesure faite en
   * ecrivant ceci : `restore()` pose un `status` « reprise apres redemarrage » dans
   * CHAQUE flux au demarrage — donc, au dernier evenement, les 51 agents venaient d'etre
   * touches et repassaient tous pour vivants. On remonte a rebours jusqu'a la premiere
   * consigne, et on s'arrete des qu'on sort de la fenetre : les evenements sont
   * chronologiques, une consigne plus ancienne ne peut plus rendre l'agent frais. */
  const evs = a.events || [];
  const limite = Date.now() - FRAIS_MS;
  for (let i = evs.length - 1; i >= 0; i--) {
    if (evs[i].kind === 'prompt') return true;
    const t = Date.parse(evs[i].ts);
    if (t && t < limite) return false;
  }
  return false;
}

async function handle(req, res, url) {
  const p = url.pathname;

  // --- statique ---
  if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'index.html'),
      'text/html; charset=utf-8', ['__PD_STAMP__', PD_STAMP]);
  }
  // L'univers CARNET, charge dans un <iframe> par la page principale. Servi avant le
  // controle du token, comme les icones : un iframe n'a pas le token sous la main, et
  // la page qu'il contient ne fait rien d'autre que dessiner — tout ce qui touche au
  // disque passe par les routes /api, qui restent protegees.
  if (req.method === 'GET' && p === '/notes.html') {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'notes.html'),
      'text/html; charset=utf-8');
  }
  // L'univers CODE — « l'atelier ». Meme regime que le carnet, et pour les memes
  // raisons : un iframe n'a pas le token sous la main, et la page ne fait que dessiner.
  if (req.method === 'GET' && p === '/code.html') {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'code.html'),
      'text/html; charset=utf-8');
  }
  // L'univers MISTRAL — Chat Mistral AI
  if (req.method === 'GET' && p === '/mistral.html') {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'mistral.html'),
      'text/html; charset=utf-8');
  }
  // L'univers AGENDA — la semaine (cours Zeus + QCM Moodle). Meme regime que les
  // autres univers charges en iframe : servi avant le controle du token, et il ne
  // dessine rien qu'il n'ait pris sur /api/zeus et /api/qcm, qui restent protegees.
  if (req.method === 'GET' && p === '/agenda.html') {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'agenda.html'),
      'text/html; charset=utf-8');
  }
  // L'univers SEJOURS — les hotels en promo autour de Paris. Meme regime que les
  // autres univers charges en iframe : servi avant le controle du token. Il ne
  // demande rien a personne — ses fiches, ses photos et sa carte sont dans la page.
  if (req.method === 'GET' && p === '/hotels.html') {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'hotels.html'),
      'text/html; charset=utf-8');
  }
  // LES LOGOS DES JEUX D'ICI — des PNG blancs sur fond transparent, dessines pour
  // cet ecran (voir `public/logos/`). Servis avant le controle du token comme les
  // autres images : ce sont des `<img>` dans un cadre, qui n'a pas de jeton sous la
  // main. L'expression interdit tout chemin — ni `/`, ni `..`.
  if (req.method === 'GET' && /^\/logos\/[a-z0-9-]+\.png$/.test(p)) {
    return envoieStatique(req, res,
      path.join(SKILL_DIR, 'public', 'logos', p.slice('/logos/'.length)), 'image/png');
  }
  // L'univers GAMING — le lanceur. Meme regime que les autres univers charges en
  // iframe : servi avant le controle du token, il ne fait que dessiner. Ce qu'il
  // range passe par /api/jeux, qui reste protegee.
  if (req.method === 'GET' && p === '/jeux.html') {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'jeux.html'),
      'text/html; charset=utf-8');
  }
  // L'icone d'une app, rapatriee de l'App Store a l'ajout. Servie comme les autres
  // images, AVANT le controle du token : c'est un `<img>` dans un cadre, il n'a pas
  // de jeton sous la main. Elle ne dit rien de plus que ce qui est public sur l'App
  // Store, et une icone absente rend 404 — la tuile retombe sur ses initiales.
  if (req.method === 'GET' && /^\/api\/jeux\/icone\/\d{1,12}\.png$/.test(p)) {
    const id = p.replace(/\D/g, '');
    return envoieStatique(req, res, path.join(JEUX_ICO, `${id}.png`), 'image/png');
  }
  // L'univers HOME — l'accueil, juste le fond d'ecran en plein ecran. Meme regime
  // que les autres univers charges en iframe : servi avant le controle du token.
  if (req.method === 'GET' && p === '/home.html') {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'home.html'),
      'text/html; charset=utf-8');
  }
  // Le fond d'ecran de l'accueil. Servi comme les icones, avant le controle du token.
  if (req.method === 'GET' && p === '/wallpaper.jpg') {
    // 1600x1200, soit 7,3 Mo une fois decode, et il est demande DEUX fois (la page mere
    // et `home.html`) : son `etag` est ce qui l'empeche de repartir a chaque ouverture.
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'wallpaper.jpg'), 'image/jpeg');
  }
  // L'ARC — le selecteur d'univers au pouce, partage par les trois pages. Servi avant
  // le controle du token comme les pages qui le chargent : il ne fait que dessiner, et
  // la bascule qu'il declenche reste dans le navigateur.
  // LA FICHE « SANS SHORTS » — les regles d'affichage a coller dans le bloqueur de
  // contenu du telephone, avec un bouton par reseau. Page de lecture seule, servie
  // comme les autres avant le controle du token : elle ne touche a rien.
  if (req.method === 'GET' && (p === '/social' || p === '/social.html')) {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'social.html'),
      'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && p === '/apps.js') {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'apps.js'),
      'text/javascript; charset=utf-8');
  }
  // L'univers ARCADE — les jeux DS. Page autonome (elle n'est pas chargee en iframe par
  // l'app : on l'ouvre a son adresse et on la pose sur l'ecran d'accueil), servie comme
  // les autres AVANT le controle du token : la page ne fait que dessiner, tout ce qui
  // touche au disque passe par les routes /api, qui restent protegees.
  if (req.method === 'GET' && (p === '/arcade.html' || p === '/arcade')) {
    return envoieStatique(req, res, path.join(SKILL_DIR, 'public', 'arcade.html'),
      'text/html; charset=utf-8');
  }
  /* LE BANC DU STYLET — une page a part, et c'est volontaire.
   *
   * Dans l'app, poser la mine sur la conversation ouvre le carnet : on ne peut donc pas
   * y mesurer ce que le Pencil raconte AU CONTACT, qui est justement la seule chose
   * qu'on cherche a savoir. Cette page-ci n'a aucun autre mecanisme : elle affiche en
   * grand tous les champs de toutes les familles d'evenements, et POSTE un echantillon
   * au serveur — sans quoi il faudrait recopier des chiffres a la main depuis l'iPad.
   */
  if (req.method === 'GET' && (p === '/stylet.html' || p === '/stylet')) {
    const html = fs.readFileSync(path.join(SKILL_DIR, 'public', 'stylet.html'));
    return send(res, 200, html, { 'content-type': 'text/html; charset=utf-8' });
  }
  if (req.method === 'POST' && p === '/api/stylet') {
    const body = await readBody(req).catch(() => ({}));
    try {
      fs.writeFileSync(path.join(STATE_DIR, 'stylet.json'),
        JSON.stringify(body).slice(0, 400000));
    } catch {}
    return send(res, 200, JSON.stringify({ ok: true }), { 'content-type': 'application/json' });
  }

  /* VIRAGES — l'app de navigation moto, servie a `/moto`. Meme regime que l'arcade :
   * une page autonome qu'on pose sur l'ecran d'accueil, servie AVANT le controle du
   * token (elle ne fait que dessiner), tout ce qui touche au reseau passant par
   * `/moto/api/`. Ces routes-la sont des PROXYS vers des services publics (Valhalla
   * pour le routage, Nominatim pour la recherche) : les passer par le serveur evite
   * trois ennuis d'un coup — le CORS, l'en-tete `User-Agent` que Nominatim exige, et
   * le fait que le service worker ne peut mettre en cache que notre propre origine. */
  const MOTO_TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.png': 'image/png', '.svg': 'image/svg+xml',
  };
  if (req.method === 'GET' && (p === '/moto' || p === '/moto/')) {
    const f = path.join(SKILL_DIR, 'public', 'moto', 'index.html');
    return send(res, 200, fs.readFileSync(f), {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache',
    });
  }
  if (req.method === 'GET' && /^\/moto\/[a-z0-9._-]+$/i.test(p) && !p.includes('..')) {
    const dossier = path.join(SKILL_DIR, 'public', 'moto');
    const f = path.join(dossier, p.slice('/moto/'.length));
    if (!f.startsWith(dossier + path.sep)) return send(res, 400, { error: 'chemin hors du dossier' });
    if (!fs.existsSync(f)) return send(res, 404, { error: 'piece absente' });
    const ext = path.extname(f).toLowerCase();
    return send(res, 200, fs.readFileSync(f), {
      'content-type': MOTO_TYPES[ext] || 'application/octet-stream',
      // maplibre ne bouge qu'a une montee de version ; nos sources changent tout le temps.
      'cache-control': /maplibre|icon-/.test(f) ? 'public, max-age=604800' : 'no-cache',
    });
  }
  if (p.startsWith('/moto/api/')) {
    const amont = {
      '/moto/api/route': 'https://valhalla1.openstreetmap.de/route',
      '/moto/api/trace': 'https://valhalla1.openstreetmap.de/trace_attributes',
    }[p];
    try {
      if (amont && req.method === 'POST') {
        // readBody rend un OBJET deja analyse : le repasser tel quel a fetch
        // enverrait la chaine « [object Object] », et Valhalla repond 400.
        const corps = await readBody(req);
        const r = await fetch(amont, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': 'virages-perso/1.0' },
          body: JSON.stringify(corps),
        });
        const txt = await r.text();
        return send(res, r.status, txt, { 'content-type': 'application/json; charset=utf-8' });
      }
      /* LE MODE VIRAGES.
       *
       * Un routeur ne sait pas chercher des virages, et le simple fait d'interdire les
       * voies rapides ne suffit pas : sur 40 km de banlieue, « sans autoroute » et
       * « sinueux » rendent le meme trace. Mesure faite, toutes les variantes laterales
       * retombaient entre 3,3 et 3,5 de sinuosite — le detour rallonge sans rien ajouter.
       *
       * Ce qu'il faut, c'est aller chercher les BONNES ROUTES du couloir et passer par
       * elles. Cette route-ci rend ce classement : Overpass dans un couloir autour du
       * trace de base, recollage des troncons OSM par numero (une departementale sort en
       * vingt morceaux), mesure, puis tri sur la longueur reellement en virage.
       * C'est long (~30 s) et lourd (plusieurs Mo) : mis en cache par trace. */
      if (p === '/moto/api/curvy' && req.method === 'POST') {
        const corps = await readBody(req);
        const pts = corps.points;            // [[lon,lat], ...] deja simplifie par le client
        if (!Array.isArray(pts) || pts.length < 2) return send(res, 400, { error: 'trace manquant' });
        const rayon = Math.min(Math.max(Number(corps.rayon) || 4000, 1000), 8000);
        /* `v2` : le classement est passe de « la route entiere » a « la meilleure portion,
         * notee aussi sur le rythme et sur l'urbanite ». Sans ce changement de version,
         * un mois de reponses a l'ancien bareme serait reservi tel quel. */
        const cle = require('crypto').createHash('md5')
          .update('v2|' + rayon + '|' + pts.map((q) => q[0].toFixed(3) + ',' + q[1].toFixed(3)).join(';'))
          .digest('hex').slice(0, 16);
        const dossier = path.join(SKILL_DIR, 'cache-poi');
        fs.mkdirSync(dossier, { recursive: true });
        const fichier = path.join(dossier, 'curvy-' + cle + '.json');
        if (fs.existsSync(fichier) && Date.now() - fs.statSync(fichier).mtimeMs < 30 * 864e5) {
          return send(res, 200, fs.readFileSync(fichier), { 'content-type': 'application/json' });
        }
        const autour = pts.map((q) => q[1].toFixed(4) + ',' + q[0].toFixed(4)).join(',');
        const q = `[out:json][timeout:120];way(around:${rayon},${autour})`
          + `["highway"~"^(secondary|tertiary|unclassified)$"];out geom;`;
        /* PIEGE : overpass.osm.ch repond vite et rend du JSON valide, mais ne sert
         * qu'un extrait SUISSE — avec lui, « aucun lieu » en France sans la moindre
         * erreur. Un miroir qui repond n'est pas un miroir qui couvre. */
        const eps = ['https://overpass.kumi.systems/api/interpreter',
                     'https://overpass-api.de/api/interpreter',
                     'https://overpass.private.coffee/api/interpreter'];
        let brut = null;
        for (const ep of eps) {
          try {
            const r = await fetch(ep, {
              method: 'POST',
              headers: { 'content-type': 'application/x-www-form-urlencoded',
                         'user-agent': 'virages-perso/1.0' },
              body: 'data=' + encodeURIComponent(q),
              /* 150 s par miroir, trois miroirs : le client pouvait attendre sept minutes
               * et demie avant d'apprendre qu'il n'y a rien. Quarante secondes suffisent —
               * un miroir en forme repond en trois. */
              signal: AbortSignal.timeout(40000),
            });
            if (r.ok) { brut = await r.json(); break; }
          } catch (e) { /* miroir suivant */ }
        }
        if (!brut) {
          if (fs.existsSync(fichier)) return send(res, 200, fs.readFileSync(fichier), { 'content-type': 'application/json' });
          return send(res, 200, []);
        }
        const Fusion = require(path.join(SKILL_DIR, 'public', 'moto', 'fusion.js'));
        const liste = Fusion.candidats(brut.elements || [], { urbanite: urbanite }).slice(0, 40);
        const json = JSON.stringify(liste);
        fs.writeFileSync(fichier, json);
        return send(res, 200, json, { 'content-type': 'application/json' });
      }

      /* Combien de kilometres d'un itineraire passent en ville, et quels villages il
       * traverse. Le client envoie son trace echantillonne ; on relit l'urbanite point par
       * point. Sert a trier les variantes dans les modes « sans voie rapide » et
       * « virages », ou l'on veut tout sauf la ville, et a l'ecrire sur la fiche. */
      if (p === '/moto/api/urbain' && req.method === 'POST') {
        const corps = await readBody(req);
        const pts = corps.points;
        if (!Array.isArray(pts) || pts.length < 2) return send(res, 400, { error: 'trace manquant' });
        const SEUIL = 0.45;              // au-dela, on est en agglomeration
        let km = 0, somme = 0, pire = 0;
        const villages = new Map();
        for (let i = 0; i < pts.length; i++) {
          const u = urbanite(pts[i][0], pts[i][1]);
          somme += u;
          if (u > pire) pire = u;
          if (i && u > SEUIL) {
            km += metresEntre(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
          }
          if (u < 0.25) {
            const v = villageProche(pts[i][0], pts[i][1], 900);
            if (v && !villages.has(v.nom)) villages.set(v.nom, v.pop);
          }
        }
        return send(res, 200, { km: Math.round(km), u: +(somme / pts.length).toFixed(3),
                                pire: +pire.toFixed(2),
                                villages: [...villages.keys()].slice(0, 12) });
      }

      /* Les lieux affiches sur la carte : points de vue, plans d'eau nommes, grands
       * ponts, garages et parkings moto, stations. Overpass est lent et partage, donc
       * la reponse est mise en cache sur disque par cadre arrondi : se promener sur la
       * carte ne doit pas declencher une requete par pixel. */
      if (p === '/moto/api/poi' && req.method === 'GET') {
        const n = (k) => Number(url.searchParams.get(k));
        const s0 = n('s'), w0 = n('w'), n0 = n('n'), e0 = n('e');
        if (![s0, w0, n0, e0].every(Number.isFinite)) return send(res, 400, { error: 'cadre invalide' });
        // (le garde-fou « cadre trop large » ne vaut que pour la requete en direct : il
        // est applique plus bas, juste avant Overpass. Sur le fonds local, lire deux
        // cellules coute une milliseconde — et c'est lui qui vidait la carte des qu'on
        // s'eloignait un peu.)
        /* Grille de ~2 km, arrondie VERS L'EXTERIEUR. Avec un simple `round`, un cadre
         * serre (zoom 15 : 0,005 deg de cote) retombait sur s == n : Overpass recevait
         * une boite vide et rendait zero lieu. On ne voyait donc aucun lieu des qu'on
         * zoomait — exactement quand ils servent. */
        /* Grille de ~11 km. Elle etait a 2 km : un cadre de telephone en couvre une
         * quinzaine, donc le moindre deplacement fabriquait une nouvelle cle et une
         * nouvelle requete. Overpass est un service communautaire — c'est ce flot qui
         * nous faisait jeter, pas le poids des requetes. Large, on prefetche le voisinage
         * et un panoramique de 10 km ne coute plus rien. */
        const bas = (x) => Math.floor(x * 10) / 10, haut = (x) => Math.ceil(x * 10) / 10;
        const r2 = (x) => x;                      // garde la lisibilite des lignes suivantes
        const S2 = bas(s0), W2 = bas(w0), N2 = haut(n0), E2 = haut(e0);
        const cle = [S2, W2, N2, E2].join('_');
        const dossier = path.join(SKILL_DIR, 'cache-poi');
        fs.mkdirSync(dossier, { recursive: true });
        const fichier = path.join(dossier, cle + '.json');
        /* D'abord le fonds local : s'il couvre le cadre, on repond sans toucher au
         * reseau — c'est ce qui rend l'affichage instantane.
         *
         * Et AVANT le cache de reponses, pas apres. Ce cache a sept jours de duree de
         * vie : place devant, il figeait autour de Paris une vieille reponse Overpass
         * d'avant le fonds — 375 lieux au lieu de 2 900, aucune concession reconnue,
         * aucun filtre de vues. On servait ce fossile pendant une semaine alors que le
         * fonds repond en dix millisecondes. Le cache ne protege donc plus que l'appel
         * reseau, qui est la seule chose couteuse. */
        chargeLieux();
        if (fondsCouvre(s0, w0, n0, e0)) {
          /* Les parkings 2RM ne sont plus affiches : les laisser dans la reponse, c'etait
           * les deux tiers du poids transmis pour rien — et c'est ce poids qui faisait
           * attendre quand on se deplace loin. */
          let dedans = lieuxDuCadre(s0, w0, n0, e0)
            .filter((x) => x.g !== 'parking')
            .map((x) => Object.assign({ _s: x.s || 0 }, x));
          /* Plafond : sur une vue large on renverrait des dizaines de milliers de points
           * que la carte jetterait de toute facon faute de place. On garde d'abord ce qui
           * se voit de loin (vues, eau, ponts, concessions), les parkings en dernier. */
          const PLAFOND = 4000;
          if (dedans.length > PLAFOND) {
            const rang = { vue: 0, eau: 1, pont: 1, concess: 2, dafy: 2, moto: 3, essence: 4 };
            dedans.sort((a, b) => (rang[a.g] ?? 9) - (rang[b.g] ?? 9) || (b._s || 0) - (a._s || 0));
            dedans = dedans.slice(0, PLAFOND);
          }
          return send(res, 200, trieVues(appliqueCorrections(dedans, s0, w0, n0, e0)),
                      { 'content-type': 'application/json' });
        }

        // Hors du fonds seulement : la reponse d'Overpass, elle, merite d'etre gardee.
        if (fs.existsSync(fichier) && Date.now() - fs.statSync(fichier).mtimeMs < 7 * 864e5) {
          return send(res, 200, fs.readFileSync(fichier), { 'content-type': 'application/json' });
        }

        // Au-dela, Overpass mettrait une minute pour un resultat illisible.
        if ((n0 - s0) > 0.7 || (e0 - w0) > 0.9) return send(res, 200, []);

        const bb = `${S2},${W2},${N2},${E2}`;
        const q = `[out:json][timeout:40];(
          nwr(${bb})["tourism"="viewpoint"];
          nwr(${bb})["shop"~"^(motorcycle|motorcycle_repair|motorcycle_parts)$"];
          nwr(${bb})["amenity"="motorcycle_parking"];
          nwr(${bb})["amenity"="fuel"]["fuel:octane_98"!="no"];
          way(${bb})["natural"="water"]["name"];
          way(${bb})["man_made"="bridge"];
        );out tags center bb 400;`;
        /* PIEGE : overpass.osm.ch repond vite et rend du JSON valide, mais ne sert
         * qu'un extrait SUISSE — avec lui, « aucun lieu » en France sans la moindre
         * erreur. Un miroir qui repond n'est pas un miroir qui couvre. */
        const eps = ['https://overpass.kumi.systems/api/interpreter',
                     'https://overpass-api.de/api/interpreter',
                     'https://overpass.private.coffee/api/interpreter'];
        let brut = null;
        for (const ep of eps) {
          try {
            // Overpass est parfois sature : sans delai de garde, l'app attendrait
            // indefiniment des lieux qui ne sont qu'un bonus.
            const r = await avecDelai(fetch(ep, {
              method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded',
                                         'user-agent': 'virages-perso/1.0' },
              body: 'data=' + encodeURIComponent(q),
              signal: AbortSignal.timeout(25000),
            }), 25000, null, 'lieux en direct');
            if (r && r.ok) { brut = await r.json(); break; }
          } catch (e) { /* on essaie le miroir suivant */ }
        }
        /* Overpass est un service communautaire : il refuse du monde aux heures pleines.
         * Plutot qu'une carte vide, on ressert le cache meme perime — des points de vue
         * vieux d'un mois valent mieux que rien, ils ne bougent pas. */
        if (!brut) {
          if (fs.existsSync(fichier)) {
            return send(res, 200, fs.readFileSync(fichier), { 'content-type': 'application/json' });
          }
          // 503 et non « zero lieu » : une carte vide par echec reseau ressemble trait
          // pour trait a une carte vide parce qu'il n'y a rien, et on cherche le bug
          // du mauvais cote pendant une heure.
          return send(res, 503, { error: 'service OSM saturé' });
        }
        const vus = new Set();
        const liste = [];
        for (const el of brut.elements || []) {
          const t = el.tags || {};
          /* Piege Overpass : demander `bb` fait disparaitre `center` de la reponse.
           * On recalcule donc le centre a partir du cadre, sans quoi toutes les surfaces
           * (lacs, ponts) sont silencieusement jetees. */
          const b = el.bounds;
          const c = el.center || (b ? { lat: (b.minlat + b.maxlat) / 2,
                                        lon: (b.minlon + b.maxlon) / 2 } : el);
          if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
          let genre = null;
          if (t.tourism === 'viewpoint') genre = 'vue';
          else if (t.natural === 'water') genre = 'eau';
          else if (t.man_made === 'bridge' || t.bridge === 'yes') genre = 'pont';
          else if (String(t.shop || '').startsWith('motorcycle')) genre = classeMoto(t);
          else if (t.amenity === 'motorcycle_parking') continue;   // non affiche
          else if (t.amenity === 'fuel') genre = 'essence';   // SP98 uniquement, filtre dans la requete
          if (!genre) continue;
          /* Taille minimale, sinon la carte se couvre de mares et de ponceaux : on veut
           * « le lac » et « le grand pont », pas chaque bassin d'orage. Le cadre rendu
           * par Overpass (`bb`) suffit a trancher — 250 m pour l'eau, 120 m pour un pont. */
          if (genre === 'eau' || genre === 'pont') {
            if (!b) continue;
            const m = (b.maxlat - b.minlat) * 111320;
            const mx = (b.maxlon - b.minlon) * 111320 * Math.cos(b.minlat * Math.PI / 180);
            const taille = Math.max(m, mx);
            if (genre === 'eau' && taille < 250) continue;
            if (genre === 'pont' && taille < 120) continue;
          }
          let marque = null;
          if (genre.startsWith('concess:')) { marque = genre.slice(8); genre = 'concess'; }
          const nom = t.name || { vue: 'Point de vue', essence: 'Station SP98',
                                  moto: 'Garage moto', pont: 'Pont', eau: 'Plan d\'eau',
                                  parking: 'Parking 2RM', dafy: 'Dafy Moto',
                                  concess: 'Concession' }[genre];
          const k = genre + '|' + nom + '|' + c.lat.toFixed(3) + '|' + c.lon.toFixed(3);
          if (vus.has(k)) continue;
          vus.add(k);
          liste.push({ g: genre, n: nom, lat: c.lat, lon: c.lon });
        }
        const json = JSON.stringify(trieVues(liste));
        // Un resultat vide n'est pas une reponse : on ne le grave pas pour sept jours.
        if (liste.length) fs.writeFileSync(fichier, json);
        return send(res, 200, json, { 'content-type': 'application/json' });
      }
      /* Nom du point touche sur la carte. La FINESSE depend du zoom : de loin, pointer
       * un pixel ne designe pas une rue mais une region — on rend donc la commune.
       * De pres, on rend la voie, parce que c'est elle qu'on vise. Sans ce reglage,
       * un appui a l'echelle d'un departement baptisait l'etape d'un nom de chemin
       * forestier tombe au hasard sous le doigt. */
      /* PHOTO D'UN POINT DE VUE.
       *
       * Les tags `image` d'OSM sont inutilisables : quatorze points de vue sur six mille
       * en portent un. Wikimedia Commons, lui, publie des photos GEOLOCALISEES, et la
       * recherche par coordonnees en trouve pour environ trois points de vue sur quatre
       * (mesure sur un echantillon de seize).
       *
       * Reserve a dire a l'utilisateur : une photo PRES du point n'est pas une photo
       * DEPUIS le point. On peut tomber sur le panneau du belvedere plutot que sur le
       * panorama — d'ou la distance affichee a cote de la source.
       *
       * Mise en cache sur disque : une photo ne bouge pas, et Commons rend des 429 des
       * qu'on insiste. */
      if (p === '/moto/api/photo' && req.method === 'GET') {
        const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return send(res, 400, { error: 'point invalide' });
        const dossier = path.join(SKILL_DIR, 'cache-photos');
        fs.mkdirSync(dossier, { recursive: true });
        const cle = lat.toFixed(4) + '_' + lon.toFixed(4) + '.json';
        const fichier = path.join(dossier, cle);
        if (fs.existsSync(fichier)) {
          return send(res, 200, fs.readFileSync(fichier), { 'content-type': 'application/json' });
        }
        const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json'
          + '&generator=geosearch&ggscoord=' + lat + '%7C' + lon
          + '&ggsradius=250&ggslimit=10&ggsnamespace=6'
          + '&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=360';
        let j = null;
        try {
          const r = await avecDelai(fetch(u, { headers: { 'user-agent': 'virages-perso/1.0 (usage personnel)' } }),
                                    12000, null, 'photo Commons');
          if (r && r.ok) j = await r.json();
        } catch (e) { /* pas de photo : ce n'est pas une erreur */ }
        const pages = Object.values((j && j.query && j.query.pages) || {});
        const bons = pages
          .filter((x) => x.imageinfo && x.imageinfo[0] && !/\.svg$/i.test(x.title))
          .sort((a, b) => (a.index || 0) - (b.index || 0));
        if (!bons.length) {
          const vide = JSON.stringify({ photo: null });
          fs.writeFileSync(fichier, vide);     // on grave aussi l'absence : inutile de redemander
          return send(res, 200, vide, { 'content-type': 'application/json' });
        }
        const ii = bons[0].imageinfo[0];
        const em = ii.extmetadata || {};
        const nettoie = (v) => String(v || '').replace(/<[^>]*>/g, '').trim().slice(0, 70);
        const rep = JSON.stringify({ photo: {
          url: ii.thumburl || ii.url,
          page: ii.descriptionurl || null,
          titre: nettoie(bons[0].title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '')),
          auteur: nettoie((em.Artist || {}).value),
          licence: nettoie((em.LicenseShortName || {}).value) || 'Wikimedia Commons',
        } });
        fs.writeFileSync(fichier, rep);
        return send(res, 200, rep, { 'content-type': 'application/json' });
      }

      if (p === '/moto/api/rev' && req.method === 'GET') {
        const lon = Number(url.searchParams.get('lon')), lat = Number(url.searchParams.get('lat'));
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) return send(res, 400, { error: 'point invalide' });
        const z = Math.min(Math.max(Number(url.searchParams.get('z')) || 16, 8), 18);
        const brut = lat.toFixed(4) + ', ' + lon.toFixed(4);
        const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=${z}`
          + `&accept-language=fr&lat=${lat}&lon=${lon}`;
        let j = null;
        try {
          const r = await fetch(u, { headers: { 'user-agent': 'virages-perso/1.0 (usage personnel)' },
                                     signal: AbortSignal.timeout(12000) });
          if (r.ok) j = await r.json();
        } catch (e) { /* on rendra les coordonnees */ }
        if (!j) return send(res, 200, { name: brut, detail: '', precis: false });
        const a = j.address || {};
        const commune = a.city || a.town || a.village || a.municipality || a.hamlet || '';
        // On rend aussi les coordonnees de l'objet trouve : quand on designe une commune,
        // le marqueur doit se poser SUR la commune, pas la ou le doigt est tombe.
        const lat2 = Number(j.lat), lon2 = Number(j.lon);
        const centre = (Number.isFinite(lat2) && Number.isFinite(lon2)) ? { lat: lat2, lon: lon2 } : null;
        if (z <= 13) {
          const nom = commune || String(j.display_name || '').split(',')[0] || brut;
          const ou = a.county || a.state || '';
          return send(res, 200, { name: nom, detail: ou && ou !== nom ? ou : '',
                                  precis: false, genre: 'commune', centre: centre });
        }
        const nom = a.road || commune || String(j.display_name || '').split(',')[0] || brut;
        return send(res, 200, { name: nom, detail: commune && commune !== nom ? commune : '',
                                precis: !!a.road, genre: a.road ? 'route' : 'lieu', centre: null });
      }
      if (p === '/moto/api/geo' && req.method === 'GET') {
        const q = (url.searchParams.get('q') || '').slice(0, 120);
        if (!q) return send(res, 400, { error: 'requete vide' });
        // `viewbox` sans `bounded` : on PRIVILEGIE les environs sans s'y enfermer.
        const lon = Number(url.searchParams.get('lon')), lat = Number(url.searchParams.get('lat'));
        const near = Number.isFinite(lon) && Number.isFinite(lat)
          ? `&viewbox=${lon - 1.2},${lat + 0.9},${lon + 1.2},${lat - 0.9}` : '';
        const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8`
          + `&accept-language=fr&countrycodes=fr&q=${encodeURIComponent(q)}${near}`;
        const r = await fetch(u, { headers: { 'user-agent': 'virages-perso/1.0 (usage personnel)' } });
        if (!r.ok) return send(res, r.status, { error: 'recherche indisponible' });
        const liste = (await r.json()).map((x) => ({
          name: String(x.display_name || '').split(',')[0],
          detail: String(x.display_name || '').split(',').slice(1, 4).join(',').trim(),
          lat: Number(x.lat), lon: Number(x.lon),
        }));
        return send(res, 200, liste);
      }
      return send(res, 404, { error: 'route inconnue' });
    } catch (e) {
      return send(res, 502, { error: String(e.message || e) });
    }
  }

  /* LE DONJON MYSTERE vit dans `public/jeu/` et non dans la page : le rayon, le coeur
   * melonDS et le client Showdown n'ont rien a voir avec un roguelike, et le jeu pesait
   * les deux tiers d'`arcade.html`. Il est servi SANS CACHE, contrairement aux
   * bibliotheques de `/vendor/` : ce sont nos sources, on les modifie dix fois par jour,
   * et une semaine de cache voudrait dire une semaine a se demander pourquoi la
   * correction n'arrive pas sur l'iPad.
   *
   * Le chemin est enferme par une expression et re-verifie apres resolution : `..` est
   * refuse deux fois plutot qu'une. */
  /* Un jeu ecrit ici peut aussi vivre dans SON dossier — `/jeu/virages/index.html` —
   * plutot qu'a plat : le donjon tient dans quatre fichiers, un jeu complet en a sa
   * page. Un seul niveau de sous-dossier, et `..` toujours refuse deux fois. */
  if (req.method === 'GET' && /^\/jeu\/(?:[a-z0-9-]+\/)?[a-z0-9._-]+\.(js|css|html)$/i.test(p) && !p.includes('..')) {
    const dossier = path.join(SKILL_DIR, 'public', 'jeu');
    const f = path.join(dossier, p.slice('/jeu/'.length));
    if (!f.startsWith(dossier + path.sep)) return send(res, 400, { error: 'chemin hors du dossier' });
    // Les quatre fichiers du donjon font 1 Mo a eux seuls, et la console se charge au
    // demarrage de l'app : sans `etag` ni gzip, c'est 1 Mo a chaque ouverture.
    return envoieStatique(req, res, f,
      JEU_TYPES[path.extname(f).toLowerCase()] || 'text/plain; charset=utf-8');
  }
  // `/jeu/virages/` : l'adresse d'un jeu a son dossier, sans nommer sa page.
  if (req.method === 'GET' && /^\/jeu\/[a-z0-9-]+\/$/.test(p)) {
    const f = path.join(SKILL_DIR, 'public', 'jeu', p.slice('/jeu/'.length), 'index.html');
    return envoieStatique(req, res, f, 'text/html; charset=utf-8');
  }
  // Le manifeste veut son propre type MIME (`application/manifest+json`) : servi en
  // `application/json`, iOS le lit sans en tirer les icones et pose a la place la
  // premiere lettre du nom sur `background_color` — le fameux « H sur fond noir ».
  // Meme raison pour `purpose: maskable`, que Safari ne sait pas rendre : une seule
  // entree par taille, la taille annoncee etant la VRAIE taille du fichier.
  if (req.method === 'GET' && p === '/manifest.webmanifest') {
    const manifest = JSON.stringify({
      name: 'Headmaster', short_name: 'Headmaster', display: 'standalone',
      background_color: '#0b0d10', theme_color: '#0b0d10',
      start_url: '/', scope: '/', orientation: 'portrait',
      icons: [
        { src: '/icon-180.png', sizes: '180x180', type: 'image/png' },
        { src: '/icon.png', sizes: '512x512', type: 'image/png' },
      ],
    });
    return send(res, 200, manifest, { 'content-type': 'application/manifest+json; charset=utf-8' });
  }
  // icon.png : l'icone de l'ecran d'accueil (fond compris) ; logo.png : le meme renard
  // sur fond transparent, pour l'ecran de demarrage.
  if (req.method === 'GET' && (p === '/icon.png' || p === '/logo.png' || p === '/icon-180.png')) {
    const img = path.join(SKILL_DIR, 'public', p.slice(1));
    if (fs.existsSync(img)) return send(res, 200, fs.readFileSync(img), { 'content-type': 'image/png' });
    return send(res, 404, { error: 'pas d icone' });
  }

  /* THREE.JS, vendorise dans `public/vendor/three/` : le jeu de circuit en a besoin
   * comme module ES (import map dans sa page). Meme regime que les autres
   * bibliotheques — servi tel quel, avec un cache long : ces fichiers ne changent
   * qu'a une montee de version, contrairement a nos sources de `/jeu/`. */
  if (req.method === 'GET' && /^\/vendor\/three\/(?:addons\/)?[a-zA-Z0-9._-]+\.js$/.test(p) && !p.includes('..')) {
    const dossier = path.join(SKILL_DIR, 'public', 'vendor', 'three');
    const f = path.join(SKILL_DIR, 'public', p.replace('/vendor/', 'vendor/'));
    if (!f.startsWith(dossier + path.sep)) return send(res, 400, { error: 'chemin hors du dossier' });
    if (!fs.existsSync(f)) return send(res, 404, { error: 'piece absente' });
    return send(res, 200, fs.readFileSync(f), {
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'public, max-age=604800',
    });
  }

  /**
   * pdf.js, pose dans `public/vendor/` : c'est la seule dependance de l'interface, et
   * elle est **vendorisee** — aucun CDN, l'app doit s'ouvrir sur un reseau ferme comme
   * elle s'ouvre a la maison. Servie AVANT le controle du token, comme les icones :
   * c'est une bibliotheque publique, et un `<script>` injecte n'a pas le token sous la
   * main. Le cache est long : ce fichier ne change qu'a une mise a jour de pdf.js.
   */
  if (req.method === 'GET' && /^\/vendor\/[a-z.]+\.js$/.test(p)) {
    const lib = path.join(SKILL_DIR, 'public', 'vendor', path.basename(p));
    if (!fs.existsSync(lib)) return send(res, 404, { error: 'bibliotheque absente' });
    return send(res, 200, fs.readFileSync(lib), {
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'public, max-age=604800',
    });
  }

  /**
   * MUSASHI — le 68000 compile en WebAssembly. Meme regime que pdf.js : vendorise,
   * servi AVANT le controle du token (un `import()` dynamique n'a pas le token sous la
   * main), cache long — ces fichiers ne bougent qu'a une mise a jour du coeur.
   *
   * Le `.wasm` veut son propre type MIME : servi en `application/octet-stream`,
   * `instantiateStreaming` le refuse et emscripten retombe en silence sur un chemin
   * lent — quand il ne casse pas. Le nom du `.wasm` n'est pas libre non plus : le
   * module va chercher `musashi-universal.out.wasm` a cote de lui.
   */
  if (req.method === 'GET' && /^\/vendor\/musashi[a-z0-9.-]*\.(mjs|wasm)$/.test(p)) {
    const lib = path.join(SKILL_DIR, 'public', 'vendor', path.basename(p));
    if (!fs.existsSync(lib)) return send(res, 404, { error: 'musashi absent' });
    return send(res, 200, fs.readFileSync(lib), {
      'content-type': p.endsWith('.wasm') ? 'application/wasm' : 'text/javascript; charset=utf-8',
      'cache-control': 'public, max-age=604800',
    });
  }

  /**
   * Les fontes d'ecriture, vendorisees pour la meme raison : une salle de cours en 4G
   * coupe ne telecharge rien, et `fonts.googleapis.com` n'a pas a savoir ce qu'on lit.
   */
  if (req.method === 'GET' && /^\/vendor\/fonts\/[a-z0-9-]+\.(woff2|css)$/.test(p)) {
    const fo = path.join(SKILL_DIR, 'public', 'vendor', 'fonts', path.basename(p));
    if (!fs.existsSync(fo)) return send(res, 404, { error: 'fonte absente' });
    return send(res, 200, fs.readFileSync(fo), {
      'content-type': p.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/woff2',
      'cache-control': 'public, max-age=31536000',
    });
  }

  /**
   * EmulatorJS et le coeur melonDS, vendorises dans `public/vendor/ejs/`. Meme regime
   * que pdf.js et musashi : aucun CDN, servi avant le controle du token (le chargeur
   * pose ses propres `<script>`, qui n'ont pas le token sous la main), cache long.
   *
   * Le `.data` d'un coeur veut `application/octet-stream` et le `.wasm` son type propre
   * — servi en `text/plain`, `instantiateStreaming` le refuse en silence. Le chemin est
   * borne a ce qui existe dans le dossier : pas de `..`, pas de remontee.
   */
  if (req.method === 'GET' && /^\/vendor\/ejs\/[a-z0-9/._-]+$/i.test(p) && !p.includes('..')) {
    const lib = path.join(SKILL_DIR, 'public', 'vendor', 'ejs', p.replace('/vendor/ejs/', ''));
    if (!lib.startsWith(path.join(SKILL_DIR, 'public', 'vendor', 'ejs') + path.sep)) {
      return send(res, 400, { error: 'chemin hors du dossier' });
    }
    if (!fs.existsSync(lib)) return send(res, 404, { error: 'piece absente' });
    const type = lib.endsWith('.js') ? 'text/javascript; charset=utf-8'
      : lib.endsWith('.css') ? 'text/css; charset=utf-8'
      : lib.endsWith('.json') ? 'application/json; charset=utf-8'
      : lib.endsWith('.wasm') ? 'application/wasm'
      : 'application/octet-stream';
    return send(res, 200, fs.readFileSync(lib), {
      'content-type': type, 'cache-control': 'public, max-age=604800',
    });
  }

  // --- auth (seulement si un token a ete demande au demarrage) ---
  if (TOKEN) {
    const token = url.searchParams.get('token') || (req.headers.authorization || '').replace(/^Bearer /, '');
    if (token !== TOKEN) return send(res, 401, { error: 'token invalide' });
  }

  /**
   * Dernier vocal avec des propositions en attente (pour restaurer le panneau
   * après un rechargement de la page). Ne renvoie que les vocaux non traités
   * (status 'pending') ou le dernier traité s'il y en a un.
   */
  if (req.method === 'GET' && p === '/api/voice/current') {
    const all = [...VOICE_PROPOSALS.values()].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const pending = all.find((v) => v.status === 'pending');
    const current = pending || all[0] || null;
    return send(res, 200, { current });
  }

  if (req.method === 'GET' && p === '/api/state') {
    return send(res, 200, {
      agents: [...agents.values()].map((a) => a.toJSON()),
      permissions: pendingList(),
      defaults: { cwd: DEFAULT_CWD, notes: NOTES_DIR },
      projects: loadProjects(),
      claudeBin: CLAUDE_BIN,
      ollama: { model: OLLAMA_MODEL, light: OLLAMA_LIGHT_MODEL, think: OLLAMA_THINK_MODEL, host: OLLAMA_HOST },
      vibe: { model: VIBE_MODEL, bin: VIBE_BIN, available: fs.existsSync(VIBE_BIN) },
      gemini: { model: GEMINI_MODEL, bin: GEMINI_BIN, available: fs.existsSync(GEMINI_BIN) },
      ntfy: { enabled: ntfy.enabled, topic: ntfy.topic },
    });
  }

  if (req.method === 'GET' && p === '/api/skills') return send(res, 200, { skills: listSkills() });

  if (req.method === 'GET' && p === '/api/projects') return send(res, 200, { projects: loadProjects() });

  // Aide au choix d'un dossier : on ne peut pas ouvrir un Finder depuis un telephone,
  // alors on liste les sous-dossiers pour qu'ils soient tapables.
  if (req.method === 'GET' && p === '/api/folders') {
    let dir = expandHome(url.searchParams.get('dir') || os.homedir());
    let st = null;
    try { st = fs.statSync(dir); } catch {}
    if (!st || !st.isDirectory()) return send(res, 200, { dir, exists: false, folders: [] });
    let folders = [];
    try {
      folders = fs.readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .map((d) => d.name).sort().slice(0, 200);
    } catch {}
    return send(res, 200, { dir, exists: true, parent: path.dirname(dir), folders });
  }

  // L'arbre de fichiers de la V2. Un seul niveau par appel : le telephone deplie a la
  // demande, et un `readdirSync` recursif sur un depot de 3 000 fichiers bloquerait la
  // boucle d'evenements pendant que des agents ecrivent dedans.
  /**
   * CE QU'ON NE MONTRE PAS, ET C'EST TOUT.
   *
   * Les fichiers qui commencent par un point sont du TRAVAIL : `.env`, `.gitignore`,
   * `.eslintrc`, `.github/` — on les ouvre, on les corrige. Les cacher revenait a dire
   * qu'ils n'existent pas, et a devoir sortir de l'atelier pour y toucher.
   *
   * Ne restent ecartes que les six dossiers qu'une MACHINE remplit : des milliers
   * d'entrees qu'on ne lit jamais a la main, et que l'arbre mettrait une seconde a
   * deplier. Ce n'est pas « commence par un point », c'est « personne n'edite ca ».
   */
  const TREE_SKIP = new Set(['.git', 'node_modules', '.venv', '__pycache__', '.next', 'dist', '.DS_Store']);
  if (req.method === 'GET' && p === '/api/tree') {
    const dir = expandHome(url.searchParams.get('dir') || '');
    let st = null;
    try { st = fs.statSync(dir); } catch {}
    if (!st || !st.isDirectory()) return send(res, 200, { dir, exists: false, entries: [] });
    // `?stat=1` : on paie en plus la date de chaque entree et le nombre de fichiers des
    // dossiers. C'est ce qui permet au telephone de deplier tout seul les dossiers ou
    // le travail a lieu — demande une seule fois, a l'ouverture d'un projet.
    const withStat = url.searchParams.get('stat') === '1';
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
        .filter((d) => !TREE_SKIP.has(d.name))
        .map((d) => {
          const e = { name: d.name, dir: d.isDirectory() };
          if (!withStat) return e;
          const full = path.join(dir, d.name);
          try { e.mtime = fs.statSync(full).mtimeMs; } catch {}
          if (e.dir) {
            try {
              const kids = fs.readdirSync(full, { withFileTypes: true })
                .filter((k) => !TREE_SKIP.has(k.name));
              e.count = kids.length;
              // la date la plus recente DANS le dossier : un dossier dont on vient de
              // modifier un fichier compte comme recent, meme si lui n'a pas bouge
              for (const k of kids.slice(0, 60)) {
                try {
                  const m = fs.statSync(path.join(full, k.name)).mtimeMs;
                  if (m > (e.mtime || 0)) e.mtime = m;
                } catch {}
              }
            } catch { e.count = 0; }
          }
          return e;
        })
        // dossiers d'abord : un arbre melange se lit deux fois moins vite
        .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1))
        .slice(0, 400);
    } catch {}
    return send(res, 200, { dir, exists: true, entries });
  }

  /* -------------------------------------------------------------- videos ---
   * Ce qu'un agent FABRIQUE se regarde dans l'app : la colonne videos liste les
   * fichiers video du workspace, le plus recent en tete, et le lecteur les joue sur
   * place. On ne sert PAS les octets ici — `/api/raw` le fait deja, et surtout il
   * repond aux requetes partielles (`Range`) : sans elles un lecteur video ne sait
   * pas se deplacer dans le fichier, il n'a que « lire depuis le debut ».
   */
  const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.m4v']);
  /* Parcours en largeur et BORNE. L'arbre, lui, ne descend que d'un niveau par appel ;
   * ici il faut traverser (une video vit au fond d'un dossier de sortie), donc la
   * borne remplace la paresse : 4 000 dossiers et 6 niveaux couvrent tout ce qu'on
   * range a la main, au-dela c'est une arborescence de machine et un `readdirSync`
   * sans fin bloquerait la boucle d'evenements pendant que des agents ecrivent dedans. */
  const videosDe = (racine, budget = 4000) => {
    const out = [];
    const file = [{ d: racine, n: 0 }];
    let vus = 0;
    while (file.length && vus < budget && out.length < 300) {
      const { d, n } = file.shift();
      vus++;
      let entries = [];
      try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (TREE_SKIP.has(e.name) || e.name.startsWith('.')) continue;
        const full = path.join(d, e.name);
        if (e.isDirectory()) { if (n < 6) file.push({ d: full, n: n + 1 }); continue; }
        if (!VIDEO_EXT.has(path.extname(e.name).toLowerCase())) continue;
        let s = null;
        try { s = fs.statSync(full); } catch { continue; }
        out.push({
          name: e.name, path: full, rel: path.relative(racine, full),
          projet: path.basename(racine), size: s.size, mtime: s.mtimeMs,
        });
      }
    }
    return out;
  };
  if (req.method === 'GET' && p === '/api/videos') {
    const dir = expandHome(url.searchParams.get('dir') || '');
    /* `tous=1` : TOUS les projets connus, pas seulement celui qu'on regarde. Le
     * workspace d'une conversation n'est pas toujours celui ou le fichier a ete
     * ecrit — un agent du projet `MotoWork` fabrique dans `moto` —, et « aucune
     * video dans ce projet » est alors un mensonge par omission. */
    if (url.searchParams.get('tous') === '1') {
      const racines = [...new Set(loadProjects().map((x) => x.cwd).concat(dir ? [dir] : []))];
      const videos = [];
      for (const r of racines) {
        let s = null;
        try { s = fs.statSync(r); } catch {}
        if (!s || !s.isDirectory()) continue;
        for (const v of videosDe(r, 1500)) videos.push(v);
      }
      videos.sort((a, b) => b.mtime - a.mtime);
      return send(res, 200, { dir, exists: true, tous: true, videos: videos.slice(0, 200) });
    }
    let st = null;
    try { st = fs.statSync(dir); } catch {}
    if (!st || !st.isDirectory()) return send(res, 200, { dir, exists: false, videos: [] });
    // la derniere fabriquee en tete : c'est celle qu'on vient de demander
    const videos = videosDe(dir).sort((a, b) => b.mtime - a.mtime);
    return send(res, 200, { dir, exists: true, videos: videos.slice(0, 200) });
  }

  /* ------------------------------------------------------------- carnets ---
   * L'univers CARNET range ses donnees comme le reste de l'app : des FICHIERS, que les
   * agents savent deja lire. Un dossier par carnet, un `carnet.json` pour ce qui le
   * decrit, et **un fichier par page**.
   *
   * Un fichier par page, et c'est le point qui decide de tout : un carnet de 150 pages
   * en un seul JSON, c'est reecrire des megaoctets a chaque trait. Une page pese
   * quelques ko, on l'ecrit a la fin de chaque trait sans y penser.
   */
  if (req.method === 'GET' && p === '/api/notes') {
    return send(res, 200, { notes: listeCarnets() });
  }
  /**
   * L'etat de Moodle : y a-t-il un jeton, quand a-t-on regarde, et quelles matieres
   * sont connues. La bibliotheque s'en sert pour titrer ses classeurs meme quand la
   * derniere synchro date d'hier.
   */
  if (req.method === 'GET' && p === '/api/moodle') {
    return send(res, 200, moodleResume());
  }
  /**
   * L'emploi du temps vu la derniere fois. Route de LECTURE : elle ne joint pas Zeus,
   * donc instantanee et valable hors ligne. `?jours=` borne la fenetre (14 par defaut).
   */
  if (req.method === 'GET' && p === '/api/zeus') {
    const jours = Number(new URL(req.url, 'http://x').searchParams.get('jours')) || 14;
    return send(res, 200, zeusResume(jours));
  }
  /**
   * La regle : les devoirs en ligne et leur etat, tels qu'on les a vus la derniere
   * fois. Route de LECTURE — elle ne touche pas a Moodle, donc elle repond
   * instantanement et marche hors ligne. C'est `/api/qcm/sync` qui va voir l'ecole.
   */
  if (req.method === 'GET' && p === '/api/qcm') {
    const e = qcmEtat();
    return send(res, 200, { actif: !!moodleConf(), maj: e.maj, encours: !!QCM_SYNC, qcm: e.qcm });
  }
  /**
   * Ce que le TUTEUR demande a la page ouverte : « va a la page 12 », « souligne
   * "automate fini" ». L'agent ne calcule aucune geometrie — il ne sait pas ou tombent
   * les mots a l'ecran ; c'est le navigateur qui a la couche texte du PDF et qui
   * execute. Le message passe par le flux SSE, comme tout le reste.
   */
  // Le PDF de fond d'un carnet importe. Route a part plutot que `/api/raw` : le
  // navigateur n'a pas a connaitre le chemin absolu des carnets sur le serveur.
  {
    const m = /^\/api\/notes\/([a-z0-9][a-z0-9-]{0,63})\/pdf$/.exec(p);
    if (m && req.method === 'GET') {
      const f = path.join(NOTES_DIR, m[1], 'source.pdf');
      let st = null;
      try { st = fs.statSync(f); } catch {}
      if (!st) return send(res, 404, { error: 'ce carnet n a pas de PDF' });
      res.writeHead(200, {
        'content-type': 'application/pdf', 'content-length': st.size,
        'content-disposition': 'inline', 'cache-control': 'no-store',
      });
      return fs.createReadStream(f).pipe(res);
    }
  }
  {
    const m = /^\/api\/notes\/([a-z0-9][a-z0-9-]{0,63})(?:\/p\/(p\d{3}))?$/.exec(p);
    if (m && req.method === 'GET') {
      const c = lireCarnet(m[1]);
      if (!c) return send(res, 404, { error: 'carnet inconnu' });
      if (!m[2]) return send(res, 200, c);
      return send(res, 200, lirePage(m[1], m[2]));
    }
    if (m && m[2] && req.method === 'PUT') {
      const corps = await readBody(req);
      const c = lireCarnet(m[1]);
      if (!c) return send(res, 404, { error: 'carnet inconnu' });
      try {
        ecrit(path.join(NOTES_DIR, m[1], m[2] + '.json'), {
          v: 1, papier: corps.papier || null, traits: Array.isArray(corps.traits) ? corps.traits : [],
        });
        touche(m[1]);
      } catch (e) { return send(res, 500, { error: String(e) }); }
      return send(res, 200, { ok: true });
    }
  }

  // Le contenu d'un fichier, pour l'editeur. Borne a 400 ko : au-dela ce n'est plus du
  // code, et le telephone n'en afficherait rien d'utile.
  /**
   * Y A-T-IL DU 68000 DANS CE CHANTIER ? — l'onglet MACHINE n'apparait qu'a cette
   * condition. Un onglet qui ne mene a rien est pire qu'un onglet absent : on le tape,
   * on tombe sur « ouvre un fichier .s », et on conclut que la chose est cassee.
   *
   * La marche est BORNEE de trois facons — profondeur, nombre d'entrees vues, et arret
   * au premier fichier trouve. `/api/tree` ne descend qu'un niveau a la fois pour ne pas
   * bloquer la boucle d'evenements sur un depot de 3 000 fichiers ; la meme prudence
   * s'applique ici, sauf qu'on n'a pas le choix de descendre : un `.s` vit dans `src/`,
   * jamais a la racine. On paie donc au plus 2 000 entrees, une seule fois par projet.
   */
  if (req.method === 'GET' && p === '/api/code/asm68') {
    const racine = expandHome(url.searchParams.get('dir') || '');
    let st = null;
    try { st = fs.statSync(racine); } catch {}
    if (!st || !st.isDirectory()) return send(res, 200, { present: false, fichier: '' });
    const estAsm = (n) => /\.(s|asm|x68|68k|a68)$/i.test(n);
    let vues = 0;
    const file = [[racine, 0]];
    while (file.length) {
      const [dir, prof] = file.shift();
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const d of entries) {
        if (++vues > 2000) return send(res, 200, { present: false, fichier: '', borne: true });
        if (d.name.startsWith('.') || TREE_SKIP.has(d.name)) continue;
        if (d.isDirectory()) { if (prof < 6) file.push([path.join(dir, d.name), prof + 1]); continue; }
        if (estAsm(d.name)) return send(res, 200, { present: true, fichier: path.join(dir, d.name) });
      }
    }
    return send(res, 200, { present: false, fichier: '' });
  }

  if (req.method === 'GET' && p === '/api/file') {
    const f = expandHome(url.searchParams.get('path') || '');
    let st = null;
    try { st = fs.statSync(f); } catch {}
    if (!st || !st.isFile()) return send(res, 404, { error: 'introuvable', path: f });
    if (st.size > 400 * 1024) return send(res, 200, { path: f, size: st.size, big: true, text: '' });
    let buf;
    try { buf = fs.readFileSync(f); } catch (e) { return send(res, 500, { error: String(e) }); }
    // un octet nul suffit a dire que ce n'est pas du texte ; inutile d'envoyer une image
    if (buf.includes(0)) return send(res, 200, { path: f, size: st.size, binary: true, text: '' });
    // `mtime` sert de garde a l'ecriture : un agent peut modifier le meme fichier
    // pendant qu'on le lit, et la derniere sauvegarde ne doit pas ecraser la sienne.
    return send(res, 200, { path: f, size: st.size, mtime: st.mtimeMs, text: buf.toString('utf8') });
  }

  /**
   * Recuperer un fichier tel quel, quel qu'il soit. L'editeur ne sait afficher que du
   * texte sous 400 ko : tout le reste — un PDF, un tableur, une archive, un gros log —
   * etait invisible depuis la tablette. Ici on ne lit rien, on **transmet** : d'ou le
   * flux plutot qu'un `readFileSync`, sinon un fichier de 300 Mo passerait par la
   * memoire du serveur avant d'atteindre le telephone.
   *
   * `Content-Disposition: attachment` est ce qui change tout sur iOS : Safari propose
   * « Enregistrer dans Fichiers » au lieu d'essayer d'afficher, et un nom de fichier
   * correct arrive de l'autre cote.
   *
   * Portee : comme `/api/file`, la route sert n'importe quel chemin lisible. Ce n'est
   * pas une ouverture nouvelle — le terminal de l'app fait deja `cat` — et la barriere
   * reste la meme : l'app n'est joignable que sur le tailnet.
   */
  if (req.method === 'GET' && p === '/api/download') {
    const f = expandHome(url.searchParams.get('path') || '');
    let st = null;
    try { st = fs.statSync(f); } catch {}
    if (!st || !st.isFile()) return send(res, 404, { error: 'introuvable', path: f });
    const nom = path.basename(f);
    // RFC 5987 : le nom passe deux fois, en ASCII degrade puis en UTF-8 encode, sinon
    // un accent ou un espace tronque le nom cote telephone.
    const ascii = nom.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    res.writeHead(200, {
      'content-type': mimeOf(f),
      'content-length': st.size,
      'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`,
      'cache-control': 'no-store',
    });
    const flux = fs.createReadStream(f);
    flux.on('error', () => res.end());
    req.on('close', () => flux.destroy());
    return flux.pipe(res);
  }

  /**
   * Le meme fichier, mais AFFICHE au lieu d'etre telecharge : c'est ce que lit la
   * visionneuse PDF de l'editeur. Deux differences avec `/api/download`, et elles
   * comptent toutes les deux :
   *
   * - `content-disposition: inline` — avec `attachment`, iOS ouvre la feuille
   *   « Enregistrer dans Fichiers » au lieu de laisser pdf.js lire les octets ;
   * - **les requetes partielles** (`Range`). pdf.js ne demande le document entier que
   *   si le serveur ne sait pas faire autrement ; avec `accept-ranges` il ne tire que
   *   les pages regardees, ce qui change tout sur un polycopie de 200 pages.
   */
  if ((req.method === 'GET' || req.method === 'HEAD') && p === '/api/raw') {
    const f = expandHome(url.searchParams.get('path') || '');
    let st = null;
    try { st = fs.statSync(f); } catch {}
    if (!st || !st.isFile()) return send(res, 404, { error: 'introuvable', path: f });
    const type = mimeOf(f);
    const base = {
      'content-type': type,
      'content-disposition': 'inline',
      'accept-ranges': 'bytes',
      // le fichier peut changer sous nous (un agent qui reecrit) : pas de cache
      'cache-control': 'no-store',
    };
    const plage = rangeOf(req.headers.range, st.size);
    if (plage === 'invalide') {
      return send(res, 416, { error: 'plage hors du fichier' }, { 'content-range': `bytes */${st.size}` });
    }
    const opts = plage ? { start: plage.debut, end: plage.fin } : {};
    res.writeHead(plage ? 206 : 200, plage ? {
      ...base,
      'content-length': plage.fin - plage.debut + 1,
      'content-range': `bytes ${plage.debut}-${plage.fin}/${st.size}`,
    } : { ...base, 'content-length': st.size });
    if (req.method === 'HEAD') return res.end();
    const flux = fs.createReadStream(f, opts);
    flux.on('error', () => res.end());
    req.on('close', () => flux.destroy());
    return flux.pipe(res);
  }

  // La fiche d'un lien : titre, image, resume, et surtout si le site accepte le cadre.
  // C'est ce qui nourrit la colonne navigateur — voir `openWeb` dans l'interface.
  /* LA RECHERCHE DE LA CARTOUCHE YOUTUBE (`/jeu/tube/`, voir `ytCherche`). Elle est
   * ici et non dans la page pour deux raisons sans appel : youtube.com n'autorise
   * aucune origine en CORS, et la requete a besoin d'un cookie de consentement que le
   * navigateur d'Antoine ne posera jamais pour un domaine qu'il ne visite pas. */
  if (req.method === 'GET' && p === '/api/yt/search') {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
    if (!q) return send(res, 200, { videos: [] });
    return send(res, 200, await ytCherche(q));
  }

  if (req.method === 'GET' && p === '/api/link') {
    const target = url.searchParams.get('url') || '';
    const hit = LINK_CACHE.get(target);
    if (hit && Date.now() - hit.at < LINK_TTL) return send(res, 200, hit.meta);
    const r = await linkGet(target, 0);
    if (r.error) return send(res, 200, { asked: target, url: target, error: r.error, frameable: false });
    const meta = linkFiche(r, target);
    LINK_CACHE.set(target, { at: Date.now(), meta });
    if (LINK_CACHE.size > 300) LINK_CACHE.delete(LINK_CACHE.keys().next().value);
    return send(res, 200, meta);
  }

  // Le relais des pages locales. Le telephone ne peut pas atteindre le `localhost` du
  // Mac — chez lui, ce nom designe le telephone — et une page `http` encadree dans une
  // page `https` est bloquee par le navigateur. On va donc la chercher ici et on la
  // ressert sous notre origine, en retirant au passage les en-tetes qui refusent le
  // cadre. Reserve aux adresses locales : ce n'est pas un relais vers Internet.
  if (req.method === 'GET' && p.startsWith('/api/local/')) {
    const reste = p.slice('/api/local/'.length);
    const coupe = reste.indexOf('/');
    const scheme = coupe === -1 ? reste : reste.slice(0, coupe);
    const suite = coupe === -1 ? '' : reste.slice(coupe + 1);
    const hote = suite.split('/')[0] || '';
    const chemin = suite.slice(hote.length) || '/';
    if (scheme !== 'http' && scheme !== 'https') return send(res, 400, { error: 'schema refuse' });
    let cible;
    try { cible = new URL(scheme + '://' + hote + chemin + (url.search || '')); }
    catch { return send(res, 400, { error: 'adresse invalide' }); }
    if (!linkPrive(cible.hostname)) return send(res, 403, { error: 'le relais ne sert que le local' });
    const mod = scheme === 'https' ? https : http;
    const amont = mod.request(cible, {
      method: 'GET',
      rejectUnauthorized: false,          // un serveur de dev signe lui-meme son certificat
      headers: { 'user-agent': req.headers['user-agent'] || LINK_UA, accept: req.headers.accept || '*/*' },
      timeout: 15000,
    }, (r) => {
      const type = String(r.headers['content-type'] || '');
      const tetes = { 'content-type': type || 'application/octet-stream', 'cache-control': 'no-store' };
      // Une redirection doit rester DANS le relais, sinon le telephone repart chez lui.
      const loc = r.headers.location;
      if (r.statusCode >= 300 && r.statusCode < 400 && loc) {
        r.resume();
        let vers;
        try { vers = new URL(loc, cible); } catch { vers = null; }
        if (vers && linkPrive(vers.hostname)) {
          res.writeHead(r.statusCode, { location: localPath(vers) });
          return res.end();
        }
      }
      if (!/text\/html/i.test(type)) {                    // image, script, feuille de style
        res.writeHead(r.statusCode || 200, tetes);
        return r.pipe(res);
      }
      const bouts = [];
      let taille = 0;
      r.on('data', (c) => { taille += c.length; if (taille <= 4e6) bouts.push(c); });
      r.on('end', () => {
        const html = linkTexte(Buffer.concat(bouts), r.headers['content-encoding']);
        const sortie = localReecrit(html, cible);
        res.writeHead(r.statusCode || 200, { ...tetes, 'content-type': 'text/html; charset=utf-8' });
        res.end(sortie);
      });
      r.on('error', () => { try { res.end(); } catch {} });
    });
    amont.on('timeout', () => amont.destroy());
    amont.on('error', (e) => send(res, 502, { error: String(e.code || e.message) }));
    amont.end();
    return;
  }

  // PROXY POUR LES SITES EXTERNES QUI BLOQUENT LES IFRAMES
  // Utilise pour afficher Mistral AI dans un iframe en contournant X-Frame-Options
  if (req.method === 'GET' && p.startsWith('/api/proxy/')) {
    const urlParam = url.searchParams.get('url');
    if (!urlParam) return send(res, 400, { error: 'URL manquante' });
    
    let targetUrl;
    try {
      targetUrl = new URL(urlParam);
    } catch {
      return send(res, 400, { error: 'URL invalide' });
    }
    
    // Sécurité : ne proxy que les sites autorisés (mistral.ai pour l'instant)
    const allowedHosts = ['mistral.ai', 'www.mistral.ai'];
    if (!allowedHosts.includes(targetUrl.hostname)) {
      return send(res, 403, { error: 'Site non autorisé' });
    }
    
    const mod = targetUrl.protocol === 'https:' ? https : http;
    const proxyReq = mod.request(targetUrl, {
      method: 'GET',
      rejectUnauthorized: false,
      headers: {
        'user-agent': req.headers['user-agent'] || LINK_UA,
        accept: req.headers.accept || '*/*',
        'accept-language': req.headers['accept-language'] || 'fr,en;q=0.9',
      },
      timeout: 15000,
    }, (proxyRes) => {
      // Filtrer les en-têtes qui bloquent les iframes
      const headers = { ...proxyRes.headers };
      delete headers['x-frame-options'];
      delete headers['content-security-policy'];
      delete headers['frame-ancestors'];
      delete headers['x-content-security-policy'];
      
      const type = String(headers['content-type'] || '');
      
      if (!/text\/html/i.test(type)) {
        // Pour les ressources non-HTML (CSS, JS, images), on pipe directement
        res.writeHead(proxyRes.statusCode || 200, headers);
        return proxyRes.pipe(res);
      }
      
      // Pour le HTML, on doit réécrire les liens pour qu'ils passent par le proxy
      const chunks = [];
      let size = 0;
      proxyRes.on('data', (chunk) => {
        size += chunk.length;
        if (size <= 10e6) chunks.push(chunk); // Limite à 10 Mo
      });
      
      proxyRes.on('end', () => {
        let html = Buffer.concat(chunks).toString('utf8');
        
        // Réécrire les liens absolus pour qu'ils passent par le proxy
        const baseUrl = targetUrl.protocol + '//' + targetUrl.hostname;
        html = html.replace(
          new RegExp(baseUrl + '/([^\"\'\s>]+)', 'g'),
          (match, path) => `/api/proxy/?url=${encodeURIComponent(baseUrl + '/' + path)}`
        );
        
        // Remplacer les src et href absolus
        html = html.replace(
          /(src|href|action)=["']https:\/\/mistral\.ai\/([^"']+)["']/g,
          (match, attr, path) => `${attr}="/api/proxy/?url=${encodeURIComponent('https://mistral.ai/' + path)}"`
        );
        
        // Remplacer les src et href relatifs à la racine
        html = html.replace(
          /(src|href|action)=["']\/([^"']+)["']/g,
          (match, attr, path) => `${attr}="/api/proxy/?url=${encodeURIComponent(baseUrl + '/' + path)}"`
        );
        
        res.writeHead(proxyRes.statusCode || 200, {
          ...headers,
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
        });
        res.end(html);
      });
      
      proxyRes.on('error', () => { try { res.end(); } catch {} });
    });
    
    proxyReq.on('timeout', () => proxyReq.destroy());
    proxyReq.on('error', (e) => send(res, 502, { error: String(e.code || e.message) }));
    proxyReq.end();
    return;
  }

  if (req.method === 'GET' && p === '/api/stream') {
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    });
    res.write('retry: 2000\n\n');
    const list = [...agents.values()];
    res.write(`event: agents\ndata: ${JSON.stringify(list.map((a) => a.toJSON()))}\n\n`);
    // Snapshot : tous les agents melanges et remis dans l'ordre chronologique.
    // Le telephone reconstruit exactement la meme vue a chaque reouverture.
    // La profondeur est PAR AGENT, pas sur le tas melange : couper les 400 dernieres
    // lignes tous agents confondus donnait a chacun 400/n lignes — a six agents, on
    // remontait a peine un tour en arriere dans chaque conversation.
    /* L'INSTANTANE NE PORTE QUE LES CONVERSATIONS VIVANTES.
     *
     * Mesure du 20 octobre 2026 : 2,12 Mo et 5 231 evenements pour 51 agents — dont DEUX
     * avaient travaille dans les dernieres 24 heures. Tout le reste etait reconstruit en
     * DOM a chaque connexion pour des cartes que l'app masque ensuite (`fresh`), et
     * `connect()` est rappele a CHAQUE retour au premier plan : on payait donc plusieurs
     * fois par jour, au moment precis ou WebKit manque de place.
     *
     * Les anciennes ne sont pas perdues : l'app va chercher celle qu'on ouvre
     * (`/api/agents/:id/log`), et ne paie que la conversation regardee.
     */
    const asked = Math.min(Number(url.searchParams.get('history') || 500), 2000);
    const vivants = list.filter(estFrais);
    // garde-fou : un instantane part en un seul morceau, il ne doit pas peser une page
    const per = Math.min(asked, Math.max(150, Math.floor(4000 / Math.max(1, vivants.length))));
    const history = vivants
      .flatMap((a) => a.events.slice(-per))
      .sort((x, y) => (x.ts < y.ts ? -1 : x.ts > y.ts ? 1 : x.seq - y.seq));
    res.write(`event: snapshot\ndata: ${JSON.stringify(history)}\n\n`);
    res.write(`event: permissions\ndata: ${JSON.stringify(pendingList())}\n\n`);
    sseClients.add(res);
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 20000);
    req.on('close', () => { clearInterval(ping); sseClients.delete(res); });
    return;
  }

  if (req.method === 'GET' && (p.startsWith('/uploads/') || p.startsWith('/charts/'))) {
    const dir = p.startsWith('/charts/') ? CHARTS_DIR : UPLOADS_DIR;
    // Les noms viennent du telephone : « Screenshot 2026-08-14 at 20.36.29.png » a des
    // espaces, donc l'URL est encodee. Sans ce decodage, le fichier n'etait jamais
    // trouve et le flux affichait une image cassee.
    let nom;
    try { nom = decodeURIComponent(path.basename(p)); } catch { nom = path.basename(p); }
    const file = path.join(dir, nom);
    if (!fs.existsSync(file)) return send(res, 404, { error: 'introuvable' });
    if (url.searchParams.get('flux') && /\.png$/i.test(nom)) {
      const v = await vignetteFlux(file);
      if (v) return envoieStatique(req, res, v, 'image/png');
    }
    return envoieStatique(req, res, file, mimeOf(file));
  }

  // La memoire du Mac, telle que la lit le Moniteur d'activite (touche `y`).
  // ------------------------------------------------------------- GAMING --
  // Le lanceur : la liste des apps de l'iPad qu'Antoine y a rangees. Voir le bloc
  // GAMING plus haut pour le pourquoi du lien colle et du raccourci.
  if (req.method === 'GET' && p === '/api/jeux') {
    return send(res, 200, { jeux: jeuxLis() });
  }
  if (req.method === 'POST' && p === '/api/jeux') {
    const body = await readBody(req);
    // SUPPRIMER. L'icone part avec : sans elle, un reajout du meme jeu reprendrait
    // une image rapatriee il y a six mois.
    if (body && body.supprime) {
      const id = String(body.id || '');
      const reste = jeuxLis().filter((j) => j.id !== id);
      jeuxEcris(reste);
      try { fs.unlinkSync(path.join(JEUX_ICO, `${id}.png`)); } catch {}
      return send(res, 200, { jeux: reste });
    }
    // REGLER le lancement d'un jeu deja range : le schema d'URL s'il en a un (il
    // passe devant), ou le nom du raccourci Shortcuts. On ne touche qu'aux champs
    // PRESENTS dans la demande — un `undefined` ne doit pas effacer l'autre.
    if (body && body.id && (body.scheme !== undefined || body.raccourci !== undefined)) {
      const jeux = jeuxLis();
      const jeu = jeux.find((j) => j.id === String(body.id));
      if (!jeu) return send(res, 404, { error: 'inconnu' });
      if (body.scheme !== undefined) jeu.scheme = String(body.scheme || '').trim();
      if (body.raccourci !== undefined) jeu.raccourci = String(body.raccourci || '').trim();
      jeuxEcris(jeux);
      return send(res, 200, { jeu, jeux });
    }
    // AJOUTER, depuis le lien colle.
    const out = await jeuxAjoute((body && (body.lien || body.url)) || '');
    if (out.error) return send(res, 400, out);
    return send(res, 200, { jeu: out.jeu, jeux: jeuxLis() });
  }

  if (req.method === 'GET' && p === '/api/ram') {
    return send(res, 200, ramStats());
  }

  // « je suis la, et je regarde » : voir `notify`. Sans cela, l'app prevenait ET ntfy
  // poussait, sur le meme ecran, pour le meme tour.
  if (req.method === 'POST' && p === '/api/ici') {
    VU_A = Date.now();
    return send(res, 200, { ok: true });
  }

  // ---------------------------------------------------------- l'atelier --
  // Ses chantiers n'ont RIEN a voir avec les espaces de travail des agents : c'est un
  // univers a part, avec sa propre liste de depots ouverts.
  /**
   * LE ROBOT DE CE PROJET DE CODE. Un par dossier, et un seul : on le retrouve, ou on
   * le fait naitre. Il porte `atelier: true`, ce qui le retire de l'app — pas de carte,
   * pas d'espace de travail en plus. L'atelier lui parle par les routes d'agent
   * ordinaires et ecoute le flux lui-meme : plus rien ne transite par la page mere, ou
   * une reponse se perdait des que le pont n'etait pas pret.
   */
  /**
   * LE ROBOT DE CE PROJET, POUR LE MOTEUR DEMANDE. Il y en a UN PAR (dossier, moteur)
   * et non un par dossier : l'atelier sait basculer sur Mistral quand le jeton Claude
   * est epuise, et les deux conversations doivent survivre a l'aller-retour — basculer
   * et revenir ne doit pas effacer ce que l'autre a dit.
   *
   * Le moteur est verifie ici : un nom inconnu ferait naitre un agent claude sous
   * l'etiquette d'un autre, et l'on chercherait longtemps pourquoi « Mistral » repond
   * comme Claude.
   */
  if (req.method === 'GET' && p === '/api/code/agent') {
    const dir = path.resolve(expandHome(url.searchParams.get('dir') || ''));
    if (!dir || !fs.existsSync(dir)) return send(res, 404, { error: 'dossier introuvable' });
    const moteur = ['claude', 'vibe', 'vibe-code', 'ollama', 'gemini'].includes(url.searchParams.get('engine'))
      ? url.searchParams.get('engine') : 'claude';
    const nu = (c) => String(c || '').replace(/\/+$/, '');
    // Les robots d'avant ce changement n'ont pas d'etiquette : un agent claude sans
    // moteur demande est celui-la, on ne lui en fabrique pas un second.
    let a = [...agents.values()].find((x) => x.atelier && nu(x.cwd) === nu(dir)
      && (x.engine || 'claude') === moteur);
    if (!a) {
      a = makeAgent({
        name: nextAgentName(), cwd: dir, atelier: true, engine: moteur,
        model: moteur === 'vibe-code' ? VIBE_CODE_MODEL : moteur === 'vibe' ? VIBE_MODEL :
                moteur === 'ollama' ? OLLAMA_MODEL : moteur === 'gemini' ? GEMINI_MODEL : 'opus',
      });
      agents.set(a.id, a);
      saveState();
      a.start();
      log(`+ robot d'atelier ${a.name} (${a.id}) — ${moteur} — pour ${dir}`);
      pushAgents();
    } else if (!a.proc && a.status !== 'busy') {
      // UN ROBOT RESTAURE DORT (le serveur a redemarre). Une consigne le reveillerait,
      // mais l'atelier affiche son etat AVANT qu'on lui parle : le laisser « arrete »
      // dans la colonne donne a croire que la bascule n'a rien fait — et ce qui
      // l'empeche de demarrer (cle absente, binaire manquant) ne se dirait qu'au
      // premier message perdu.
      a.start();
    }
    return send(res, 200, a.toJSON());
  }

  if (req.method === 'GET' && p === '/api/code/projets') {
    const list = loadChantiers().map((c) => {
      let existe = false, depot = false;
      try { existe = fs.statSync(c.dir).isDirectory(); } catch {}
      try { depot = existe && fs.existsSync(path.join(c.dir, '.git')); } catch {}
      return { dir: c.dir, git: c.git, nom: path.basename(c.dir), existe, depot };
    });
    return send(res, 200, { projets: list, base: CODE_DIR });
  }

  /**
   * « Ce nom existe-t-il chez moi sur GitHub ? » — la question de la porte du milieu.
   * Elle se pose AVANT de creer quoi que ce soit : trouve on clone, absent on cree.
   * Le jeton ne sort pas d'ici ; la reponse est un oui/non et un nom de compte.
   */
  if (req.method === 'GET' && p === '/api/code/github') {
    const nom = nomProjet(url.searchParams.get('nom') || '');
    if (!nom) return send(res, 400, { error: 'nom de projet invalide' });
    const login = await ghLogin();
    if (!login) return send(res, 200, { nom, login: '', jeton: false, existe: false });
    const r = await ghApi('GET', `/repos/${login}/${encodeURIComponent(nom)}`);
    const existe = r.code === 200 && !!r.json;
    return send(res, 200, {
      nom, login, jeton: true, existe,
      prive: existe ? !!r.json.private : null,
      url: existe ? r.json.clone_url : '',
      pris: fs.existsSync(cheminProjet(nom)),
      dir: cheminProjet(nom),
    });
  }

  if (req.method === 'POST' && p === '/api/code/projets') {
    const body = await readBody(req).catch(() => ({}));
    const list = loadChantiers();
    const ajoute = (dir, git, plus) => {
      const d = String(dir).replace(/\/+$/, '');
      if (!list.some((x) => x.dir === d)) list.push({ dir: d, git: git || '' });
      saveChantiers(list);
      return send(res, 200, { ok: true, dir: d, git: git || '', ...(plus || {}) });
    };
    // LES TROIS PORTES. Le chemin est IMPOSE dans les trois : `CODE_DIR/<nom>`, et le
    // nom vient du depot quand il y en a un — le dossier et le depot ne se separent pas.
    const mode = String((body && body.mode) || '').trim();

    // --- porte 2 : UN NOM. Present chez toi sur GitHub ? on clone. Absent ? on le cree.
    if (mode === 'github') {
      const nom = nomProjet(body && body.nom);
      if (!nom) return send(res, 400, { error: 'nom de projet invalide' });
      const dest = cheminProjet(nom);
      if (fs.existsSync(dest)) return ajoute(dest, '');   // deja la : on l'ouvre
      const login = await ghLogin();
      if (!login) return send(res, 400, { error: 'aucun jeton GitHub sur cette machine' });
      let r = await ghApi('GET', `/repos/${login}/${encodeURIComponent(nom)}`);
      let cree = false;
      if (r.code === 404) {
        // `auto_init` : GitHub pose le premier commit lui-meme. Un depot vide se clone
        // sans branche ni HEAD, et le chantier s'ouvrirait sur un git a moitie ne.
        const c = await ghApi('POST', '/user/repos',
          { name: nom, private: true, auto_init: true, description: "cree depuis l'atelier" });
        if (c.code !== 201) {
          const m = (c.json && c.json.message) || c.err || ('GitHub a repondu ' + c.code);
          return send(res, 500, { error: 'creation du depot : ' + String(m).slice(0, 200) });
        }
        cree = true;
        r = { code: 200, json: c.json };
      } else if (r.code !== 200) {
        return send(res, 500, { error: 'GitHub a repondu ' + r.code });
      }
      const url = (r.json && r.json.clone_url) || `https://github.com/${login}/${nom}.git`;
      try { fs.mkdirSync(CODE_DIR, { recursive: true }); } catch {}
      const g = await gitFait(['clone', url, dest]);
      if (g.code !== 0) return send(res, 500, { error: gitDit(g) });
      return ajoute(dest, url, { cree });
    }

    // --- porte 3 : SANS GITHUB. Un dossier a soi, aucun reseau.
    if (mode === 'dossier') {
      const nom = nomProjet(body && body.nom);
      if (!nom) return send(res, 400, { error: 'nom de dossier invalide' });
      const dest = cheminProjet(nom);
      if (!fs.existsSync(dest)) {
        try { fs.mkdirSync(dest, { recursive: true }); }
        catch (e) { return send(res, 500, { error: String(e.message || e) }); }
      }
      return ajoute(dest, '');
    }

    // --- porte 1 : UNE ADRESSE a cloner. Le nom du projet est celui du depot.
    if (body && body.git) {
      const url = String(body.git).trim();
      if (!RE_DEPOT.test(url)) {
        return send(res, 400, { error: 'adresse de depot non reconnue' });
      }
      const dest = path.join(CODE_DIR, nomDeDepot(url));
      if (fs.existsSync(dest)) return ajoute(dest, url);   // deja clone : on l'ouvre
      try { fs.mkdirSync(CODE_DIR, { recursive: true }); } catch {}
      const r = await new Promise((ok) => {
        const g = spawn('git', ['clone', url, dest],
          { stdio: ['ignore', 'pipe', 'pipe'], env: ENV_GIT_SSH });
        let err = '';
        g.stderr.on('data', (d) => { err += String(d); });
        const mort = setTimeout(() => { try { g.kill('SIGKILL'); } catch {} }, 180000);
        g.on('close', (code) => { clearTimeout(mort); ok({ code, err }); });
        g.on('error', (e) => { clearTimeout(mort); ok({ code: 1, err: String(e.message || e) }); });
      });
      if (r.code !== 0) {
        return send(res, 500, { error: gitClonDit(r.err) });
      }
      return ajoute(dest, url);
    }
    // 2. un dossier DEJA sur la machine
    const dir = String((body && body.dir) || '').replace(/^~(?=\/|$)/, os.homedir());
    if (!dir) return send(res, 400, { error: 'aucun dossier' });
    let st = null;
    try { st = fs.statSync(dir); } catch {}
    if (!st || !st.isDirectory()) {
      // il n'existe pas : on le cree si son parent est la — pas de `mkdir -p` a l'aveugle
      const parent = path.dirname(dir);
      if (!body.creer || !fs.existsSync(parent)) return send(res, 400, { error: 'dossier introuvable' });
      try { fs.mkdirSync(dir); } catch (e) { return send(res, 500, { error: String(e.message || e) }); }
    }
    return ajoute(dir, '');
  }

  if (req.method === 'POST' && p === '/api/code/projets/remove') {
    const body = await readBody(req).catch(() => ({}));
    const d = String((body && body.dir) || '').replace(/\/+$/, '');
    // fermer un chantier, c'est le retirer de la LISTE : rien n'est efface du disque
    saveChantiers(loadChantiers().filter((c) => c.dir !== d));
    return send(res, 200, { ok: true });
  }

  /**
   * LA VERSION DE L'INTERFACE SERVIE.
   *
   * Installee sur l'ecran d'accueil, l'app n'a AUCUN bouton de rechargement : iOS la
   * garde en memoire d'un jour a l'autre, et il faut la tuer depuis le multitache pour
   * qu'elle relise le disque. On a corrige cinq fois de suite un defaut du clavier sans
   * qu'aucune correction n'arrive jamais sur la tablette — c'est le genre d'heure perdue
   * qu'on ne recommence pas.
   *
   * La page demande donc « quelle version sers-tu ? », le compare a celle qu'elle a
   * chargee, et propose de se recharger quand elles diffement. La signature est la taille
   * et la date des deux fichiers de l'interface : aucune lecture de contenu.
   */
  /* --- l'arcade : cartouches et sauvegardes ------------------------------- */

  // La bibliotheque. `dir` sert a l'ecran vide : sans cartouche, la page doit pouvoir
  // dire OU les poser, sinon on cherche le dossier a l'aveugle.
  if (req.method === 'GET' && p === '/api/roms') {
    return send(res, 200, { roms: listeRoms(), dir: ROMS_DIR });
  }

  // La cartouche elle-meme. Servie en FLUX : une DS pese jusqu'a 512 Mo, les lire
  // entierement en memoire pour les recracher ferait tomber le serveur a deux joueurs.
  if (req.method === 'GET' && p === '/api/rom') {
    const f = romNom(url.searchParams.get('f'));
    if (!f) return send(res, 400, { error: 'nom de cartouche invalide' });
    let st;
    try { st = fs.statSync(path.join(ROMS_DIR, f)); } catch { return send(res, 404, { error: 'cartouche absente' }); }
    // une archive est ouverte ICI : le navigateur recoit la cartouche nue (voir `ouvreZip`)
    if (/\.zip$/i.test(f)) {
      const zlib = require('zlib');
      const z = ouvreZip(path.join(ROMS_DIR, f), res);
      if (z) {
        // pas de `content-length` : on ne connait la taille ouverte qu'a la fin. La
        // page affiche alors les octets recus au lieu d'un pourcentage — c'est tout.
        /**
         * OUVERTE ICI, MAIS RECOMPRIMEE POUR LE VOYAGE.
         *
         * Ouvrir l'archive epargne au navigateur une decompression couteuse en
         * memoire — mais la cartouche passe alors de 58 Mo a 128 sur le reseau, et
         * c'est ce qui la faisait mettre cinq minutes sur un lien lent. On la rend
         * donc en `gzip` : le fil reste aussi leger que l'archive d'origine, et c'est
         * le NAVIGATEUR qui decompresse — nativement, en flux, sans rien garder.
         */
        res.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-encoding': 'gzip',
          'cache-control': 'no-store',
        });
        log(`arcade : ${f} → ${z.nom} ouvert au vol (methode ${z.methode}), rendu gzip`);
        const gz = zlib.createGzip({ level: 1 });   // le VPS a deux coeurs : on compresse vite
        if (z.methode === 0) return z.flux.pipe(gz).pipe(res);
        if (z.methode === 8) return z.flux.pipe(z.ouvre()).pipe(gz).pipe(res);
        // methode inconnue : on rend l'archive telle quelle, le navigateur se debrouillera
      }
    }
    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': st.size,
      'cache-control': 'no-store',
    });
    return fs.createReadStream(path.join(ROMS_DIR, f)).pipe(res);
  }

  // Poser une cartouche depuis l'iPad. Corps brut, pas de multipart : le nom passe dans
  // l'adresse, ce qui evite d'avoir a decouper un formulaire de 128 Mo cote serveur.
  if (req.method === 'POST' && p === '/api/rom') {
    const f = romNom(url.searchParams.get('f'));
    if (!f) return send(res, 400, { error: 'nom de cartouche invalide (il faut .nds, .zip, .7z ou .rar)' });
    try { fs.mkdirSync(ROMS_DIR, { recursive: true }); } catch {}
    const r = await recoitFichier(req, path.join(ROMS_DIR, f), ROM_MAX);
    if (r.error) return send(res, 400, { error: r.error });
    return send(res, 200, { ok: true, f, taille: r.taille });
  }

  // Retirer une cartouche emporte ses sauvegardes : les garder derriere elle ferait
  // ressurgir une partie d'il y a six mois le jour ou on repose le meme fichier.
  if (req.method === 'POST' && p === '/api/rom/remove') {
    const b = await readBody(req).catch(() => ({}));
    const f = romNom(b.f);
    if (!f) return send(res, 400, { error: 'nom de cartouche invalide' });
    try { fs.unlinkSync(path.join(ROMS_DIR, f)); } catch {}
    for (const q of ['sav', 's1', 's2', 's3']) { try { fs.unlinkSync(romSave(f, q)); } catch {} }
    return send(res, 200, { ok: true, roms: listeRoms() });
  }

  /**
   * Les sauvegardes, montantes et descendantes. Elles vivent d'abord dans le navigateur
   * (IndexedDB) — c'est la que le coeur les ecrit —, mais un Safari qu'on vide emporte
   * une partie de quarante heures. On les depose donc AUSSI ici, ou elles survivent au
   * telephone comme au navigateur.
   */
  if ((req.method === 'GET' || req.method === 'POST') && p === '/api/rom/save') {
    const f = romNom(url.searchParams.get('f'));
    const quoi = String(url.searchParams.get('quoi') || 'sav');
    const dest = f && romSave(f, quoi);
    if (!dest) return send(res, 400, { error: 'sauvegarde invalide' });
    if (req.method === 'GET') {
      let buf;
      try { buf = fs.readFileSync(dest); } catch { return send(res, 404, { error: 'pas de sauvegarde' }); }
      return send(res, 200, buf, { 'content-type': 'application/octet-stream' });
    }
    const r = await recoitFichier(req, dest, 64 * 1024 * 1024);
    if (r.error) return send(res, 400, { error: r.error });
    return send(res, 200, { ok: true, quoi, taille: r.taille, quand: romQuand(f, quoi) });
  }

  /* --- EMERALD PASTA ------------------------------------------------------
   * La cartouche qui apprend l'italien (voir `docs/emerald-pasta.md`). Quatre routes :
   * la ROM, le corpus, les sauvegardes, et l'etat du chantier. */

  /* LA ROM EST SERVIE AVEC SON EXTENSION DANS L'ADRESSE, et ce n'est pas cosmetique :
   * EmulatorJS tire le nom du fichier de l'URL (`getBaseFileName`). Une adresse nue
   * (`/api/pasta/rom`) lui donne un nom sans extension, qui finit par servir de cle de
   * sauvegarde.
   *
   * Elle est servie en cache LONG, a l'inverse des dumps du rayon : ce fichier-la ne
   * changera jamais (md5 c3e85be7…), et 16 Mo retelecharges a chaque ouverture, sur de
   * la 4G, c'est une minute d'attente par partie. */
  if (req.method === 'GET' && p === '/api/pasta/rom.gba') {
    const f = pastaRom();
    if (!f) return send(res, 404, { error: 'la ROM italienne n est pas dans emerald-pasta/rom/' });
    let st;
    try { st = fs.statSync(f); } catch { return send(res, 404, { error: 'ROM illisible' }); }
    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': st.size,
      'cache-control': 'public, max-age=31536000, immutable',
    });
    return fs.createReadStream(f).pipe(res);
  }

  /* Le corpus. `envoieStatique` pose l'etag et le gzip : les dialogues font 1,7 Mo nus
   * et 600 ko compresses, et ils ne changent plus. */
  if (req.method === 'GET' && /^\/api\/pasta\/texte\/[a-z0-9-]+\.(jsonl|json)$/.test(p)) {
    const nom = p.replace(/^.*\//, '').replace(/\.(jsonl|json)$/, '');
    if (!PASTA_TEXTES.has(nom)) return send(res, 404, { error: 'ce texte n est pas servi' });
    const f = path.join(PASTA_DIR, 'textes', path.basename(p));
    return envoieStatique(req, res, f, /\.json$/.test(p)
      ? 'application/json; charset=utf-8' : 'application/x-ndjson; charset=utf-8');
  }

  /* Les sauvegardes, cote serveur : la partie suit l'appareil. Le `.sav` du jeu et les
   * trois emplacements de la pause passent par la meme route. */
  if ((req.method === 'GET' || req.method === 'POST') && p === '/api/pasta/save') {
    const dest = pastaSave(url.searchParams.get('quoi') || 'sav');
    if (!dest) return send(res, 400, { error: 'sauvegarde invalide' });
    if (req.method === 'GET') {
      let buf;
      try { buf = fs.readFileSync(dest); } catch { return send(res, 404, { error: 'pas de sauvegarde' }); }
      return send(res, 200, buf, { 'content-type': 'application/octet-stream' });
    }
    const r = await recoitFichier(req, dest, 16 * 1024 * 1024);
    if (r.error) return send(res, 400, { error: r.error });
    return send(res, 200, { ok: true, taille: r.taille });
  }

  /* UNE PHRASE DU JEU, PAR SON ID, PAR SON ADRESSE GBA, OU AU HASARD.
   *
   * C'est la route que l'etape 4 appellera avec l'adresse lue dans le heap du coeur ; en
   * attendant ce lien, l'ecran d'apprentissage tire une phrase au hasard — sans quoi le
   * bouton FRANÇAIS devoile un vide, ce qui se lit comme une panne (vu par Antoine le
   * 26 novembre 2026 : « appuyer sur francais fait juste crash »). */
  if (req.method === 'GET' && p === '/api/pasta/phrase') {
    const ix = pastaIndex();
    const id = url.searchParams.get('id');
    const adr = url.searchParams.get('adr');
    let e = null;
    let dans = 0;
    /* LE DEBUT, QUAND ON LE CONNAIT. Les entrees du corpus se CHEVAUCHENT — le balayage
     * direct en a ajoute qui commencent au milieu d'un discours —, donc une adresse de
     * caractere courant seule peut tomber sur la mauvaise. Le text printer, lui, donne
     * les deux : le debut de la phrase et ou il en est. On prend alors le debut comme
     * entree, sans deviner. */
    const debut = url.searchParams.get('debut');
    if (debut && adr) {
      const e0 = ix.parAdr.get(String(debut).toLowerCase());
      if (e0) {
        e = e0;
        dans = Math.max(0, parseInt(String(adr), 16) - parseInt(String(debut), 16));
      }
    }
    if (e) { /* deja resolu par le debut */ }
    else if (id) e = ix.parId.get(+id) || null;
    else if (adr) {
      const v = String(adr).toLowerCase();
      e = ix.parAdr.get(v) || null;
      /* PAS UN DEBUT ? ON CHERCHE LA PHRASE QUI LE CONTIENT. C'est le cas NORMAL quand on
       * demande pendant que la boite s'ecrit — refuser ici, c'etait refuser presque
       * toujours. */
      if (!e) {
        const c = pastaContient(parseInt(v, 16));
        if (c && c.e) { e = c.e; dans = c.dans; }
      }
    }
    else if (ix.tirables.length) e = ix.tirables[Math.floor(Math.random() * ix.tirables.length)];
    if (!e) return send(res, 404, { error: 'phrase inconnue' });
    /* QUELLE BOITE, EXACTEMENT. Quand on nous donne une adresse AU MILIEU d'une phrase —
     * c'est le cas du text printer, qui pointe le caractere en cours —, on sait dire la
     * boite affichee sans deviner : on relit les octets de la cartouche depuis le debut de
     * la phrase en comptant les sauts de page (`0xFB`) jusqu'a cette position. C'est
     * exact, contrairement a un appariement sur le texte. */
    let boite = null;
    if (dans > 0 && Number.isFinite(e.off)) boite = pastaBoite(e, dans);
    return send(res, 200, {
      id: e.id, adr: e.adr, it: e.it, fr: e.fr, court: !!e.court, dans, boite,
      tirables: ix.tirables.length,
    });
  }

  /* LES ADRESSES DU CORPUS, EN BINAIRE ET TRIEES. C'est la moitie serveur du balayage du
   * heap : la page cherche dans la memoire du coeur des entiers qui soient des adresses
   * de phrases connues. Envoyer 12 655 nombres en JSON coutait 120 ko et un `JSON.parse`
   * a chaque ouverture. */
  if (req.method === 'GET' && p === '/api/pasta/adresses.bin') {
    // Des PAIRES (adresse, longueur), triees : la page doit pouvoir dire « cet entier
    // tombe DANS telle phrase », pas seulement « c'est un debut ».
    const a = pastaIndex().adrs;
    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': a.byteLength,
      'cache-control': 'no-store',
    });
    return res.end(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
  }

  /* LA FICHE D'UN MOT. On cherche la forme exacte, puis la forme sans sa ponctuation :
   * un mot tape dans une phrase arrive avec sa virgule collee. */
  if (req.method === 'GET' && p === '/api/pasta/mot') {
    const brut = String(url.searchParams.get('mot') || '').toLowerCase();
    const nu = brut.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
    const m = pastaMots();
    const o = m.get(brut) || m.get(nu) || null;
    if (!o) return send(res, 404, { error: 'mot pas encore traduit', mot: nu, total: m.size });
    return send(res, 200, o);
  }

  /* LA BIBLIOTHEQUE : ce qu'on garde d'un mot, c'est sa fiche ET LA PHRASE OU ON L'A
   * RENCONTRE — « tu l'as vu chez l'infirmiere du centre POKéMON » vaut dix definitions. */
  if (req.method === 'GET' && p === '/api/pasta/biblio') {
    return send(res, 200, { mots: [...pastaBiblio().values()] });
  }
  if (req.method === 'POST' && p === '/api/pasta/biblio') {
    const b = await readBody(req).catch(() => ({}));
    const mot = String((b && b.mot) || '').toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
    if (!mot) return send(res, 400, { error: 'il faut un mot' });
    const fiche = pastaMots().get(mot) || { mot };
    const ligne = {
      mot, fr: fiche.fr || null, nat: fiche.nat || null, base: fiche.base || null,
      conj: fiche.conj || null,
      phrase: String((b && b.phrase) || '').slice(0, 400) || null,
      phraseFr: String((b && b.phraseFr) || '').slice(0, 400) || null,
      vu: new Date().toISOString(),
    };
    try { fs.appendFileSync(pastaBiblioFichier(), JSON.stringify(ligne) + '\n'); }
    catch (e) { return send(res, 500, { error: String(e.message || e) }); }
    return send(res, 200, { ok: true, mot: ligne, total: pastaBiblio().size });
  }

  /* LA TABLE DE CARACTERES, pour que la page decode ce qu'elle lit en memoire. */
  if (req.method === 'GET' && p === '/api/pasta/charmap.json') {
    return send(res, 200, { cm: PASTA_CM, vars: PASTA_VAR });
  }

  /* RECONNAITRE UN TEXTE LU DANS LA MEMOIRE VIVE.
   *
   * La page envoie ce qu'elle a decode dans la RAM du jeu (quelques dizaines de chaines
   * au plus) ; on rend celle qui correspond a une phrase du corpus. On compare LETTRE A
   * LETTRE, accents et ponctuation retires : les sauts de ligne d'une boite ne sont pas
   * ceux du corpus, et une phrase a substitution porte le nom du joueur la ou le corpus
   * porte « {JOUEUR} ».
   *
   * UNE SEULE PASSE SUR LE CORPUS pour toutes les chaines : 9 567 phrases contre
   * cinquante bouts de RAM, c'est 500 000 comparaisons si l'on s'y prend mal. */
  if (req.method === 'POST' && p === '/api/pasta/reconnait') {
    const b = await readBody(req).catch(() => ({}));
    const bouts = Array.isArray(b && b.textes) ? b.textes.slice(0, 6000) : [];
    const ix = pastaIndex();
    let meilleur = null;
    for (const brut of bouts) {
      const nu = pastaNu(brut);
      if (nu.length < 12) continue;
      /* DEUX SENS, parce qu'on ne sait pas lequel est tronque : la boite n'affiche parfois
       * que le debut de la phrase, et parfois la RAM porte plus que le corpus (le nom du
       * joueur est plus long que « {JOUEUR} »). On interroge donc l'index avec le debut du
       * bloc, et on verifie dans les deux sens. */
      /* ON INTERROGE L'INDEX AVEC LES FENETRES DU BLOC LU, et on accepte qu'il soit un
       * fragment du MILIEU d'un long discours — c'est le cas normal : le jeu decoupe une
       * entree du corpus en plusieurs boites. */
      const vus = new Set();
      for (let i = 0; i + 8 <= nu.length && i <= 160; i++) {
        for (const e of ix.parFenetre.get(nu.slice(i, i + 8)) || []) {
          if (vus.has(e)) continue;
          vus.add(e);
          const dedans = e.nu.includes(nu) ? nu.length
            : (nu.includes(e.nu) ? e.nu.length : 0);
          /* DOUZE LETTRES AU MINIMUM. Vingt etait trop : « Sono qui tesoro », ce que dit
           * la maman au debut du jeu, en fait TREIZE — sa phrase etait rejetee, et la
           * cartouche retombait sur un vieux tampon (27 novembre 2026). Le risque de
           * confusion est faible maintenant que le charabia est hors de l'index : ce qui
           * reste, ce sont de vraies phrases italiennes, et douze lettres consecutives
           * identiques entre deux d'entre elles est rare. */
          /* HUIT LETTRES : « Tutti a bordo! » en fait onze une fois la ponctuation
           * retiree. En dessous de huit, deux bouts de rien se ressemblent ; au-dessus,
           * c'est une vraie phrase du jeu. */
          if (dedans < 8) continue;
          if (!meilleur || dedans > meilleur.score) {
            meilleur = { e, score: dedans, lu: String(brut).slice(0, 300) };
          }
        }
      }
    }
    /* LE FILET POUR LES FRAGMENTS TRES COURTS. « Sono qui, tesoro! » ne fait que treize
     * lettres : au pas de quatre, il en faudrait quinze pour contenir a coup sur une
     * fenetre de l'index. On repasse donc le corpus en entier — mais seulement quand la
     * page demande pour UNE poignee de textes (c'est le cas de la veille, qui envoie le
     * bloc qu'elle vient de voir changer). A six mille blocs ce serait 57 millions de
     * comparaisons ; a un bloc, c'est dix millisecondes. */
    if (!meilleur && bouts.length <= 5) {
      for (let i = 0; i < bouts.length; i++) {
        const nu = pastaNu(bouts[i]);
        if (nu.length < 10) continue;
        for (const e of ix.parId.values()) {
          /* LE FILET DOIT AVOIR LES MEMES MAILLES QUE L'INDEX. Sans ce crible, il
           * repassait TOUT le corpus, charabia compris, et rendait une entree illisible
           * (« TxA … Ô … l ») que l'index, lui, n'aurait jamais proposee. Trouve par le
           * banc du jeu des sa deuxieme execution (27 novembre 2026). */
          if (!e.nu || e.nu.length < 8 || !pastaIndexable(e.it)) continue;
          const dedans = e.nu.includes(nu) ? nu.length : (nu.includes(e.nu) ? e.nu.length : 0);
          /* HUIT LETTRES : « Tutti a bordo! » en fait onze une fois la ponctuation
           * retiree. En dessous de huit, deux bouts de rien se ressemblent ; au-dessus,
           * c'est une vraie phrase du jeu. */
          if (dedans < 8) continue;
          if (!meilleur || dedans > meilleur.score) {
            meilleur = { e, score: dedans, lu: String(bouts[i]).slice(0, 300) };
          }
        }
      }
    }
    if (!meilleur) return send(res, 200, { trouve: null, essayes: bouts.length });
    const e = meilleur.e;
    return send(res, 200, {
      trouve: {
        id: e.id, adr: e.adr, it: e.it, fr: e.fr, court: !!e.court,
        lu: meilleur.lu, lettres: meilleur.score,
      },
      essayes: bouts.length,
    });
  }

  /* LES OCTETS D'UNE PHRASE, TELS QU'ILS SONT DANS LA CARTOUCHE.
   *
   * Sert a une mesure et une seule, mais elle tranche : la page cherche cette suite
   * d'octets dans les 128 Mo du coeur et compte ou elle apparait. **Une** fois, c'est la
   * copie de la ROM, et le texte affiche n'est jamais recopie en memoire vive — donc le
   * lire la est sans espoir pour une phrase sans variable. **Deux** fois, et la seconde
   * est le tampon vivant : on sait enfin ou regarder. */
  if (req.method === 'GET' && p === '/api/pasta/octets') {
    const quoi = pastaNu(url.searchParams.get('cherche') || '');
    if (quoi.length < 8) return send(res, 400, { error: 'donne au moins huit lettres' });
    const ix = pastaIndex();
    let trouve = null;
    for (const e of ix.parId.values()) {
      if (!e.it || !pastaAffichable(e.it)) continue;
      const nu = e.nu || (e.nu = pastaNu(e.it));
      if (!nu.includes(quoi)) continue;
      if (!trouve || nu.length < trouve.nu.length) trouve = e;   // la plus courte qui contient
    }
    if (!trouve) return send(res, 404, { error: 'phrase inconnue' });
    let octets = [];
    try {
      const rom = fs.readFileSync(pastaRom());
      const n = Math.min(trouve.len || 80, 120);
      octets = [...rom.subarray(trouve.off, trouve.off + n)];
    } catch {}
    return send(res, 200, {
      id: trouve.id, adr: trouve.adr, off: trouve.off, it: trouve.it, fr: trouve.fr, octets,
    });
  }

  /* LE JOURNAL DE LA CARTOUCHE — le balayage tourne dans le navigateur d'Antoine, et
   * personne ici ne voit ce qu'il trouve. Trois essais ont ete diagnostiques a l'aveugle,
   * sur une phrase recopiee a la main depuis l'ecran : « 1 candidat possible », « 260 391
   * candidat(s) ». Chacune de ces phrases cachait une cause differente, et aucune ne la
   * nommait. La page ecrit donc ce qu'elle fait, et on le relit ici.
   *
   * Le fichier est borne a 400 ko et repart du debut : c'est un journal de mise au point,
   * pas une archive. */
  if (req.method === 'POST' && p === '/api/pasta/journal') {
    const b = await readBody(req).catch(() => null);
    if (!b) return send(res, 400, { error: 'corps illisible' });
    const f = path.join(PASTA_DIR, 'journal.jsonl');
    try {
      let st = null;
      try { st = fs.statSync(f); } catch {}
      if (st && st.size > 400 * 1024) fs.writeFileSync(f, '');
      fs.appendFileSync(f, JSON.stringify({ t: new Date().toISOString(), ...b }) + '\n');
    } catch (e) { return send(res, 500, { error: String(e.message || e) }); }
    return send(res, 200, { ok: true });
  }
  if (req.method === 'GET' && p === '/api/pasta/journal') {
    const n = Math.min(400, Math.max(1, +url.searchParams.get('n') || 40));
    let l = [];
    try {
      l = fs.readFileSync(path.join(PASTA_DIR, 'journal.jsonl'), 'utf8')
        .split('\n').filter(Boolean).slice(-n);
    } catch {}
    return send(res, 200, { lignes: l.map((x) => { try { return JSON.parse(x); } catch { return { brut: x }; } }) });
  }

  /* LES TROIS EMPLACEMENTS, AVEC CE QU'IL Y A DEDANS.
   *
   * Lire une partie coute 180 ms (on balaie un etat de 500 ko en dechiffrant chaque
   * candidat), donc on garde le resultat tant que le fichier n'a pas change : l'ecran de
   * choix s'ouvre a chaque lancement, il ne va pas relire trois fois la meme chose. */
  if (req.method === 'GET' && p === '/api/pasta/slots') {
    const SAV = require('./lib/pasta-sav.js');
    const rom = pastaRom();
    const out = [];
    for (const n of [1, 2, 3]) {
      const f = pastaSave(String(n));
      let st = null;
      try { st = fs.statSync(f); } catch {}
      if (!st) { out.push({ n, vide: true }); continue; }
      const cle = f + ':' + st.mtimeMs;
      if (!PASTA_SLOTS.has(cle)) {
        PASTA_SLOTS.clear();                   // trois entrees au plus, autant repartir
        PASTA_SLOTS.set(cle, SAV.resume(f, rom));
      }
      const r = PASTA_SLOTS.get(cle) || {};
      out.push({ n, vide: false, taille: st.size, quand: new Date(st.mtimeMs).toISOString(),
        equipe: r.equipe || [], temps: r.temps || null, dresseur: r.dresseur || null });
    }
    return send(res, 200, { slots: out });
  }

  /* CE QUE LA CARTOUCHE PEUT FAIRE AUJOURD'HUI. La page le DEMANDE au lieu de le
   * supposer : la traduction des mots avance en tache de fond pendant des heures, et une
   * fiche de mot ouverte sur un corpus a 20 % est une promesse non tenue. */
  if (req.method === 'GET' && p === '/api/pasta/etat') {
    const lignes = (n) => {
      try {
        const b = fs.readFileSync(path.join(PASTA_DIR, 'textes', n), 'utf8');
        return b ? b.split('\n').filter(Boolean).length : 0;
      } catch { return 0; }
    };
    const rom = pastaRom();
    let taille = 0;
    try { taille = rom ? fs.statSync(rom).size : 0; } catch {}
    return send(res, 200, {
      rom: !!rom, romTaille: taille,
      phrases: lignes('dialogues.jsonl'), phrasesFr: lignes('traductions.jsonl'),
      mots: lignes('mots.jsonl'), motsFr: lignes('mots-fr.jsonl'),
      courtes: lignes('courtes.jsonl'), courtesFr: lignes('courtes-fr.jsonl'),
      biblio: pastaBiblio().size,
    });
  }

  /* --- la page lancee depuis l'atelier ----------------------------------- */

  // Ce que le rayon doit poser, s'il y a quelque chose. `null` et non une erreur :
  // n'avoir rien lance n'est pas une panne.
  if (req.method === 'GET' && p === '/api/page') {
    return send(res, 200, { page: pageLancee() });
  }

  // RUN sur un `.html` : la page remplace celle d'avant. UNE SEULE a la fois — c'est un
  // apercu, pas une bibliotheque.
  if (req.method === 'POST' && p === '/api/page') {
    const b = await readBody(req).catch(() => ({}));
    const f = expandHome(String(b.path || ''));
    if (!f || !path.isAbsolute(f)) return send(res, 400, { error: 'il faut un chemin absolu' });
    if (!/\.html?$/i.test(f)) return send(res, 400, { error: 'seul un .html se lance dans l arcade' });
    let st = null;
    try { st = fs.statSync(f); } catch {}
    if (!st || !st.isFile()) return send(res, 404, { error: 'introuvable', path: f });
    const r = posePageLancee(f);
    if (!r || r.error) return send(res, 500, { error: (r && r.error) || 'impossible de retenir la page' });
    log(`arcade : page lancee depuis l'atelier — ${f}`);
    return send(res, 200, { ok: true, page: r });
  }

  // La retirer du rayon. Le fichier, lui, n'est pas touche : on range la cartouche,
  // on ne brule pas le code.
  if (req.method === 'POST' && p === '/api/page/remove') {
    try { fs.unlinkSync(PAGE_ETAT); } catch {}
    return send(res, 200, { ok: true, page: null });
  }

  /**
   * SERVIR LA PAGE ET CE QUI L'ENTOURE. `/page/` rend le `.html` lance, `/page/<rel>`
   * rend un fichier a cote de lui — sa feuille de style, son script, ses images.
   *
   * C'est le chemin du DOSSIER qui fait l'enfermement, et il est verifie APRES
   * resolution : `..` est refuse deux fois, comme pour `/jeu/`. Monter le dossier plutot
   * que de lire le seul fichier est ce qui fait marcher les adresses relatives — une
   * page d'atelier a toujours un `style.css` a cote, et un `file://` recopie dans un
   * cadre ne les trouverait pas.
   */
  if (req.method === 'GET' && (p === '/page/' || p.startsWith('/page/'))) {
    const page = pageLancee();
    if (!page) return send(res, 404, { error: 'aucune page lancee' });
    const rel = decodeURIComponent(p.slice('/page/'.length));
    if (rel.includes('..')) return send(res, 400, { error: 'chemin hors du dossier' });
    const f = rel ? path.join(page.dir, rel) : page.path;
    if (f !== page.path && !f.startsWith(page.dir + path.sep)) {
      return send(res, 400, { error: 'chemin hors du dossier' });
    }
    let st = null;
    try { st = fs.statSync(f); } catch {}
    if (!st || !st.isFile()) return send(res, 404, { error: 'piece absente' });
    const type = PAGE_TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream';
    // Le fichier est en train d'etre ECRIT : c'est tout l'interet de RUN. Un cache,
    // meme d'une minute, montrerait la version d'avant la correction.
    const entete = { 'content-type': type, 'cache-control': 'no-store' };
    // LE HTML RECOIT LE PONT. Sans lui, la page voit le `localhost` de l'iPad — c'est
    // a dire rien — la ou l'on veut qu'elle voie celui de la VM.
    if (/text\/html/.test(type)) {
      const html = vmInjecte(vmReecrit(fs.readFileSync(f, 'utf8'), '/page'));
      return send(res, 200, html, entete);
    }
    return send(res, 200, fs.readFileSync(f), entete);
  }

  // Le pont, servi a part : c'est lui que `vmInjecte` pose en tete de chaque page
  // relayee. Sans cache — il change avec le reste de nos sources.
  if (req.method === 'GET' && p === '/page-pont.js') {
    const f = path.join(SKILL_DIR, 'public', 'page-pont.js');
    if (!fs.existsSync(f)) return send(res, 404, { error: 'pont absent' });
    return send(res, 200, fs.readFileSync(f), {
      'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache',
    });
  }

  /**
   * CE QUI ECOUTE SUR CETTE MACHINE. La cartouche « Local ports » de l'arcade s'en sert
   * pour dresser sa liste : un serveur de dev lance a la main n'annonce son port a
   * personne, et le relais `/vm/` ne sait pas tout seul ou frapper.
   *
   * La reponse est TOUJOURS 200, meme vide : n'avoir aucun serveur lance n'est pas une
   * panne, c'est l'etat ordinaire de la machine.
   */
  if (req.method === 'GET' && p === '/api/ports') {
    return send(res, 200, await portsLocaux());
  }

  /**
   * LE RELAIS `/vm/` : ce que la page demande a `localhost`, on va le chercher d'ici.
   *
   * Toutes les methodes, le corps transmis tel quel, la reponse rendue telle quelle —
   * sauf le HTML, dans lequel on repose le pont et on reecrit ce qui est ecrit. C'est
   * ce qui fait qu'un lien vers une autre page du serveur de dev reste DANS le relais
   * au lieu de ramener le telephone chez lui.
   */
  if (p.startsWith(VM_PREFIXE)) {
    // `/vm/ws/…` n'existe que pour la mise a niveau websocket (voir `brancheVm`). Y
    // arriver en requete ordinaire veut dire que la poignee de main a echoue : le dire.
    if (p.startsWith('/vm/ws/')) return send(res, 400, { error: 'ce chemin est une websocket' });
    const c = vmCible(p);
    if (!c) return send(res, 400, { error: 'adresse de relais invalide' });
    let cible;
    try { cible = new URL(c.scheme + '://' + c.hote + c.chemin + (url.search || '')); }
    catch { return send(res, 400, { error: 'adresse invalide' }); }
    if (!linkPrive(cible.hostname)) return send(res, 403, { error: 'le relais ne sert que le local' });
    const base = '/vm/' + c.scheme + '/' + c.hote;
    const mod = c.scheme === 'https' ? https : http;
    // On recopie les en-tetes de la page, sauf celles qui parlent de NOTRE voyage.
    // `accept-encoding: identity` : on doit pouvoir relire le HTML pour y poser le
    // pont, et un flux gzip tronque ne se relit pas (voir `linkTexte`).
    const tetes = {};
    for (const [k, v] of Object.entries(req.headers)) {
      const n = k.toLowerCase();
      if (n === 'host' || n === 'connection' || n === 'upgrade' || n === 'accept-encoding') continue;
      if (n === 'cookie' || n === 'authorization') { tetes[n] = v; continue; }
      tetes[n] = v;
    }
    tetes.host = cible.host;
    tetes['accept-encoding'] = 'identity';
    const amont = mod.request(cible, {
      method: req.method,
      rejectUnauthorized: false,          // un serveur de dev signe lui-meme son certificat
      headers: tetes,
      timeout: 30000,
    }, (r) => {
      const sortantes = {};
      for (const [k, v] of Object.entries(r.headers)) {
        if (!VM_TETES_MUETTES.has(k.toLowerCase())) sortantes[k] = v;
      }
      sortantes['cache-control'] = 'no-store';
      // Une redirection doit rester DANS le relais, sinon le telephone repart chez lui.
      const loc = r.headers.location;
      if (r.statusCode >= 300 && r.statusCode < 400 && loc) {
        r.resume();
        let vers = null;
        try { vers = new URL(loc, cible); } catch {}
        if (vers && linkPrive(vers.hostname)) {
          sortantes.location = localTok('/vm/' + vers.protocol.replace(':', '') + '/'
            + vers.host + vers.pathname + vers.search);
        }
        res.writeHead(r.statusCode, sortantes);
        return res.end();
      }
      if (!/text\/html/i.test(String(r.headers['content-type'] || ''))) {
        res.writeHead(r.statusCode || 200, sortantes);
        return r.pipe(res);
      }
      const bouts = [];
      let taille = 0;
      r.on('data', (ch) => { taille += ch.length; if (taille <= 8e6) bouts.push(ch); });
      r.on('end', () => {
        const html = vmInjecte(vmReecrit(Buffer.concat(bouts).toString('utf8'), base));
        res.writeHead(r.statusCode || 200, { ...sortantes, 'content-type': 'text/html; charset=utf-8' });
        res.end(html);
      });
      r.on('error', () => { try { res.end(); } catch {} });
    });
    amont.on('timeout', () => amont.destroy());
    // LE CAS LE PLUS FREQUENT, DE LOIN : le serveur de dev n'est pas lance. Le dire en
    // clair — une page qui attend une reponse qui ne viendra jamais ressemble a un bug
    // du jeu, et c'est la qu'on perd l'heure.
    amont.on('error', (e) => {
      const code = String(e.code || e.message);
      const quoi = code === 'ECONNREFUSED'
        ? 'rien n ecoute sur ' + cible.host + ' — ton serveur est-il lance ?' : code;
      try { send(res, 502, { error: quoi }); } catch {}
    });
    if (req.method === 'GET' || req.method === 'HEAD') amont.end();
    else req.pipe(amont);
    return;
  }

  /**
   * LE RELAIS `/poly/` — le jeu, servi sous notre origine pour qu'il tienne dans un
   * cadre de la console (voir le bloc de doc de `polyVersion`).
   *
   * `/poly/` seul redirige vers `/poly/<version>/` : c'est la seule adresse que la
   * console connaisse, la version etant lue a chaud. Tout ce qui suit est relaye tel
   * quel, sauf le HTML (qui recoit le drapeau) et le JavaScript (ou l'adresse du
   * serveur de classement est reecrite).
   */
  if (p === '/poly' || p === POLY_PREFIXE || p.startsWith(POLY_PREFIXE)) {
    const reste = p === '/poly' ? '' : p.slice(POLY_PREFIXE.length);
    const seg = reste.split('/')[0] || '';
    const coupe = polyDecoupe(seg);
    const ver = coupe.ver;
    // Pas encore de version dans l'adresse : on la resout et on y renvoie. Le cache du
    // navigateur se perime ainsi tout seul quand le jeu sort une version.
    if (!polyVerOk(seg)) {
      const v = await polyVersion();
      // LA QUESTION SUIT. C'est par elle que la console dit si le son est coupe
      // (`?muet=1`, lu par le pont) : la perdre ici, c'est un jeu qui demarre en
      // musique une fois sur deux, et la cause est introuvable depuis la page.
      // LA VOITURE PART DANS LE CHEMIN (`0.6.3-c2`). Les sous-requetes du jeu sont
      // relatives : elles la porteront sans rien savoir, et chaque voiture a ses
      // propres adresses — un cache ne peut plus les melanger.
      const n = polyVoiture(req, url);
      const vers = POLY_PREFIXE + v + (n === null ? '' : '-c' + n) + '/' + (url.search || '');
      res.writeHead(302, { location: localTok(vers), 'cache-control': 'no-store' });
      return res.end();
    }
    const sous = reste.slice(seg.length) || '/';
    if (sous.includes('..')) return send(res, 400, { error: 'chemin refuse' });
    const cible = new URL('https://' + POLY_APP + '/' + ver + sous + (url.search || ''));
    // UN MOD D'ABORD, S'IL Y EN A UN. Avant le cache et avant kodub : c'est ce fichier
    // qu'on veut voir, et il change pendant qu'on le met au point.
    const voiture = coupe.voiture;
    const mod = req.method === 'GET' ? polyMod(sous, voiture) : '';
    // `models/` et `audio/` sont ce qu'un mod remplace : leur reponse depend du cookie,
    // donc elle ne se met pas en cache (voir `polyRelais`).
    const perso = /^\/(models|audio)\//.test(sous);
    if (mod) {
      return send(res, 200, fs.readFileSync(mod), {
        'content-type': mimeOf(mod),
        'cache-control': 'no-store',          // on le remplace et on recharge, en boucle
        'x-pd-mod': '1',
      });
    }
    const cle = seg + sous;
    polyCacheSuit();
    const garde = POLY_CACHE.get(cle);
    if (garde && req.method === 'GET') {
      return send(res, 200, garde.corps, { 'content-type': garde.type, 'cache-control': garde.cache });
    }
    return polyRelais(req, res, cible, { cle, origine: '', brut: voiture === 0, perso });
  }

  /**
   * `/poly-api/` — ce que le bundle appelait chez `vps.kodub.com`, et qui en revenait
   * en **403** : ce serveur verifie l'`Origin` de la requete. Elle repart donc d'ici,
   * avec celle du jeu posee a la main. Toutes les methodes : les classements se lisent
   * en GET mais un temps se POSTe, et un relais en lecture seule rendrait un 405 qu'on
   * irait chercher dans le jeu.
   */
  if (p === '/poly-api' || p.startsWith(POLY_API_PREFIXE)) {
    const sous = p === '/poly-api' ? '/' : p.slice(POLY_API_PREFIXE.length - 1);
    if (sous.includes('..')) return send(res, 400, { error: 'chemin refuse' });
    const cible = new URL('https://' + POLY_API_HOTE + sous + (url.search || ''));
    return polyRelais(req, res, cible, { cle: '', origine: POLY_ORIGINE });
  }

  /**
   * LE RELAIS `/pirates/` — Sea of Pirates, servi sous notre origine (voir le bloc de
   * doc de `sopBuild`). `/pirates/` seul redirige vers `/pirates/<build>/` : c'est la
   * seule adresse que l'arcade et le lanceur connaissent, le numero etant lu a chaud.
   * Tout le reste passe tel quel — ce jeu ne se verifie pas, il n'y a rien a reecrire.
   */
  if (p === '/pirates' || p === SOP_PREFIXE || p.startsWith(SOP_PREFIXE)) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(res, 405, { error: 'methode refusee' });
    }
    const reste = p === '/pirates' ? '' : p.slice(SOP_PREFIXE.length);
    const seg = reste.split('/')[0] || '';
    // Pas encore de build dans l'adresse : on le resout et on y renvoie. LA QUESTION
    // SUIT — c'est par elle que la fenetre dit si le son est coupe (`?mute=1`, lu par
    // le jeu lui-meme) : la perdre ici, c'est un jeu qui demarre en musique une fois
    // sur deux et une cause introuvable depuis la page.
    if (!sopBuildOk(seg)) {
      const v = await sopBuild();
      res.writeHead(302, {
        location: localTok(SOP_PREFIXE + v + '/' + (url.search || '')),
        'cache-control': 'no-store',
      });
      return res.end();
    }
    const sous = reste.slice(seg.length) || '/';
    if (sous.includes('..')) return send(res, 400, { error: 'chemin refuse' });
    const chemin = sous === '/' ? '/index.html' : sous;
    const cible = new URL('https://' + SOP_HOTE + '/' + SOP_JEU + '/' + seg + chemin
      + (url.search || ''));
    return sopRelais(req, res, cible);
  }

  /* ------------------------------------------------------------------ SHOWDOWN */

  // La signature d'identite pour le serveur OFFICIEL. Le telephone ne peut pas la
  // demander lui-meme (`action.php` sans CORS) et nous ne pouvons pas jouer a sa place
  // (notre IP est verrouillee chez eux) : chacun fait la moitie du chemin.
  if (req.method === 'GET' && p === '/api/ps/assertion') {
    const r = await psAssertion(url.searchParams.get('nom'), url.searchParams.get('challstr') || '');
    if (r.error) return send(res, 502, { error: r.error });
    return send(res, 200, { assertion: r.assertion });
  }

  // Un sprite, garde au passage. Poser un fichier du meme nom dans
  // `~/.claude/phone_director/ps-sprites/<jeu>/` le remplace : c'est la porte d'entree
  // pour redessiner ce qu'on veut sans toucher au code.
  if (req.method === 'GET' && p.startsWith('/api/ps/sprite/')) {
    const bouts = p.slice('/api/ps/sprite/'.length).split('/');
    if (bouts.length !== 2) return send(res, 400, { error: 'sprite refuse' });
    return psSprite(bouts[0], bouts[1], res);
  }

  // Ce que la page a besoin de savoir avant d'offrir les deux modes : le simulateur
  // local repond-il, et avons-nous un compte enregistre ?
  // Le type et la puissance de chaque attaque, lus dans le dex du simulateur local.
  // --- DONJON MYSTERE ---
  /**
   * L'ADRESSE DU SALON — celle qu'on donne a l'ami, et celle qu'on ouvre soi-meme.
   *
   * Elle vit dans `duo.json`, qu'ecrit `bin/duo.js` : le secret (tire une fois, jamais
   * change) et le nom public de la machine. On ne la fabrique pas ici — ce serait une
   * deuxieme verite, et le jour ou le salon changerait de nom l'arcade ouvrirait une
   * page morte.
   *
   * Elle ne sort que par l'app, qui n'est joignable que par Tailscale : le secret ne
   * transite donc jamais sur l'Internet ouvert.
   */
  if (req.method === 'GET' && p === '/api/duo') {
    try {
      const d = JSON.parse(fs.readFileSync(path.join(STATE_DIR, 'duo.json'), 'utf8'));
      if (!d || !d.secret) return send(res, 404, { error: 'pas de salon' });
      const hote = d.hote || '';
      if (!hote) return send(res, 200, { secret: d.secret, url: '', error: 'salon sans nom public' });
      const port = d.port && +d.port !== 443 ? ':' + d.port : '';
      return send(res, 200, { url: `https://${hote}${port}/duo/${d.secret}`, hote, secret: d.secret });
    } catch (e) {
      return send(res, 404, { error: 'pas de salon' });
    }
  }

  /* ============== LA SAUVEGARDE DU DONJON — UNE SEULE, POUR LES DEUX JEUX ==========
   *
   * L'arcade et le salon en ligne sont LE MEME JEU : la descente qu'Antoine fait sur son
   * iPad et celle qu'il fait avec un ami doivent avancer la meme equipe, le meme palier,
   * le meme sac. Jusqu'au 29 septembre 2026 il y en avait DEUX, et elles ne se voyaient
   * pas : le `localStorage` du navigateur d'un cote, un fichier du VPS de l'autre. On
   * bouclait un donjon a deux, on rouvrait l'arcade, et l'equipe etait restee au niveau 5.
   *
   * La verite est donc le FICHIER, `donjon-sauve.json`, et les deux le lisent par le
   * reseau : le salon directement (il tourne sur cette machine), la page par ces deux
   * routes. Le `localStorage` ne disparait pas pour autant — il devient un MIROIR, ce qui
   * permet a la cartouche du rayon d'afficher un palier sans attendre une requete, et de
   * reprendre la progression d'avant ce changement (voir `djSauveCharge`).
   *
   * Aucun token : c'est une route de l'app, donc derriere Tailscale, comme le reste.
   */
  if (p === '/api/dj/sauve') {
    const fichier = path.join(STATE_DIR, 'donjon-sauve.json');
    if (req.method === 'GET') {
      /* `existe` DIT S'IL Y A DEJA UN FICHIER, et ce n'est pas un detail : c'est ce qui
       * permet a la page de REPRENDRE la progression de son `localStorage` le premier
       * coup — celle de l'iPad, d'avant le partage — au lieu de repartir de zero. Le
       * champ n'entre pas dans la sauvegarde : `sauvePropre` ne recopie que ce qu'elle
       * connait, et le renvoyer tel quel ne l'ecrit donc jamais. */
      const s = DUOSAUVE.sauveLit(fichier);
      s.existe = fs.existsSync(fichier);
      return send(res, 200, s, { 'cache-control': 'no-store' });
    }
    if (req.method === 'POST') {
      const recu = await readBody(req).catch(() => null);
      if (!recu) return send(res, 400, { error: 'JSON invalide' });
      /* ON NETTOIE AVANT D'ECRIRE, avec la meme fonction que pour un fichier : une page
       * est un inconnu, et un palier de 900 ou un Pokemon de niveau 4 000 ne doit pas
       * pouvoir entrer par la porte qu'on vient d'ouvrir. */
      const propre = DUOSAUVE.sauvePropre(recu);
      if (!DUOSAUVE.sauveEcrit(fichier, propre)) return send(res, 500, { error: 'ecriture impossible' });
      return send(res, 200, propre);
    }
  }

  if (req.method === 'GET' && p === '/api/pmd/monde') {
    return send(res, 200, await pmdMonde(), { 'cache-control': 'public, max-age=3600' });
  }
  /* LE COURRIER DU BOURG — le relevé d'anecdotes que distribue Bequipan. Un fichier a
   * part et non un champ du monde : 50 ko que seul le village ouvre, quand le monde part
   * a chaque descente. Fabrique par `bin/courrier.js` (Poképédia + Pokedex officiel),
   * donc servi tel quel : rien a recalculer. */
  if (req.method === 'GET' && p === '/api/pmd/courrier') {
    try {
      const j = fs.readFileSync(path.join(__dirname, 'lib', 'courrier.json'), 'utf8');
      return send(res, 200, JSON.parse(j), { 'cache-control': 'public, max-age=86400' });
    } catch (e) { return send(res, 200, {}); }
  }
  // Le tableau d'apprentissage d'UNE espece, demande a la volee : les listes completes
  // pesent deux megaoctets, et une partie n'en croise qu'une vingtaine.
  if (req.method === 'GET' && p === '/api/pmd/apprend') {
    const id = String(url.searchParams.get('id') || '').toLowerCase();
    if (!/^[a-z0-9]{1,40}$/.test(id)) return send(res, 400, { error: 'espece invalide' });
    return send(res, 200, pmdApprend(id, await pmdNoms()),
      { 'cache-control': 'public, max-age=3600' });
  }
  if (req.method === 'GET' && p.startsWith('/api/pmd/f/')) {
    return pmdFichier(decodeURIComponent(p.slice('/api/pmd/f/'.length)), res);
  }
  // LE CRI D'UNE ESPECE. Sous `/api/pmd/` comme le reste du donjon : c'est ce prefixe
  // que le salon du jeu a deux est autorise a relayer, et l'ami doit entendre aussi.
  if (req.method === 'GET' && p.startsWith('/api/pmd/cri/')) {
    return psCri(decodeURIComponent(p.slice('/api/pmd/cri/'.length)).replace(/\.mp3$/, ''), res);
  }

  if (req.method === 'GET' && p === '/api/ps/moves') {
    const m = psMoves();
    return send(res, 200, m, { 'cache-control': 'public, max-age=3600' });
  }

  if (req.method === 'GET' && p === '/api/ps/etat') {
    const net = require('net');
    const local = await new Promise((ok) => {
      const s2 = net.connect(PS_PORT, '127.0.0.1');
      const fini = (v) => { try { s2.destroy(); } catch {} ok(v); };
      s2.setTimeout(1200);
      s2.on('connect', () => fini(true));
      s2.on('timeout', () => fini(false));
      s2.on('error', () => fini(false));
    });
    const compte = readJson(PS_COMPTE_FILE, {});
    return send(res, 200, { local, relais: PS_CHEMIN, compte: compte.nom ? String(compte.nom) : '' });
  }

  if (req.method === 'GET' && p === '/api/version') {
    const bouts = [];
    for (const f of ['index.html', 'notes.html', 'code.html']) {
      try {
        const st = fs.statSync(path.join(SKILL_DIR, 'public', f));
        bouts.push(f + ':' + st.size + ':' + Math.round(st.mtimeMs));
      } catch { bouts.push(f + ':absent'); }
    }
    return send(res, 200, { v: bouts.join('|') });
  }

  // Le deroule du terminal : ce qu'il faut pour rouvrir la fenetre — ou recharger la
  // page — et retrouver les commandes passees, plus l'etat de celle qui tourne encore.
  /**
   * L'etat d'un depot. `dir` est un dossier quelconque : on remonte a sa racine, donc
   * ouvrir un fichier au fond de `src/` rend bien l'etat du depot entier.
   */
  if (req.method === 'GET' && p === '/api/git') {
    const dir = expandHome(url.searchParams.get('dir') || DEFAULT_CWD);
    if (!fs.existsSync(dir)) return send(res, 404, { error: 'dossier introuvable' });
    // `?fetch=1` : SANS LUI, « en retard » vaut toujours 0. `git status` compare a la
    // copie LOCALE du distant, qui ne bouge que quand on va la chercher — le panneau
    // annoncait donc un depot a jour pendant que GitHub avait avance. On ne le fait
    // qu'a l'ouverture du panneau : c'est un appel reseau, pas une lecture de disque.
    const racine = gitRacine(dir);
    if (racine && url.searchParams.get('fetch') === '1') {
      elargitRefspec(racine);
      const f = git(racine, ['fetch', '--all', '--prune'], 45000);
      if (!f.ok) return send(res, 200, Object.assign(gitEtat(racine, racine),
        { fetchErr: (f.err || 'git fetch a echoue').split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300) }));
      relitTagsDistants(racine);
    }
    return send(res, 200, gitEtat(dir));
  }

  if (req.method === 'GET' && p === '/api/shell') {
    const sh = shellDe(url.searchParams.get('sh'));
    if (!sh) return send(res, 404, { error: 'terminal inconnu' });
    return send(res, 200, { id: sh.id, running: !!sh.proc, cwd: sh.cwd, log: sh.log });
  }

  // LA LISTE DES TERMINAUX — c'est elle qui dresse les onglets de l'atelier. Le
  // serveur est la seule source : une page rechargee (ou un serveur redemarre) doit
  // retrouver ce qui existe VRAIMENT, pas ce que le navigateur croyait se rappeler.
  if (req.method === 'GET' && p === '/api/shells') {
    return send(res, 200, { shells: [...shells.values()].map(shellVu) });
  }

  if (req.method === 'GET' && p.startsWith('/api/agents/') && p.endsWith('/log')) {
    const id = p.split('/')[3];
    const a = agents.get(id);
    if (!a) return send(res, 404, { error: 'agent inconnu' });
    const n = Number(url.searchParams.get('n') || 200);
    return send(res, 200, { events: a.events.slice(-n) });
  }

  /**
   * UNE PIECE JOINTE LOURDE, RECUE EN FLUX. Les pieces jointes ordinaires voyagent en
   * base64 dans le JSON de la consigne : le navigateur fabrique une chaine d'un tiers
   * plus longue que le fichier, et le serveur l'accumule en memoire — d'ou un plafond
   * a 12 Mo. Ici le corps est brut et tombe directement sur le disque, comme une
   * cartouche : un PDF de 300 Mo passe sans que rien ne soit garde en RAM.
   *
   * C'est la vraie sortie pour un gros fichier. L'ancienne — `/api/locate`, qui
   * cherchait le fichier sur le disque DU SERVEUR — ne vaut que si l'on est assis
   * devant lui ; depuis un telephone, ou depuis n'importe quelle machine qui n'est pas
   * celle-ci, elle ne trouve jamais rien. Le chemin rendu se joint a la consigne par
   * `paths`, exactement comme un fichier deja present.
   */
  if (req.method === 'POST' && p === '/api/upload') {
    const brut = String(url.searchParams.get('nom') || '').replace(/[/\\]/g, '_')
      .replace(/^\.+/, '').slice(-90).trim();
    // meme regle que les pieces jointes en base64 : un nom sans extension est illisible
    // a l'agent, `Read` prend le fichier pour du texte et lui deverse le binaire en clair
    const nomme = brut && /\.[A-Za-z][A-Za-z0-9]{0,4}$/.test(brut);
    const nom = brut ? (nomme ? brut : `${brut}.bin`) : `${shortId()}.bin`;
    const dest = path.join(UPLOADS_DIR, `${Date.now()}-${shortId()}-${nom}`);
    try { fs.mkdirSync(UPLOADS_DIR, { recursive: true }); } catch {}
    const r = await recoitFichier(req, dest, UPLOAD_MAX);
    if (r.error) return send(res, 413, { error: r.error });
    log(`piece jointe recue : ${dest} (${r.taille} o)`);
    return send(res, 200, { ok: true, path: dest, nom, taille: r.taille });
  }

  /**
   * Reçoit un vocal, le transcrit (whisper.cpp), et demande à Vibe d'en extraire
   * les modifications à faire sur ASSET_01. Les propositions partent au téléphone
   * par l'événement SSE `voice-proposals` — le panneau de validation s'ouvre tout
   * seul. Le traitement est ASYNCHRONE : on répond tout de suite, le client verra
   * la progression par SSE.
   */
  if (req.method === 'POST' && p === '/api/voice') {
    const brut = String(url.searchParams.get('nom') || 'vocal').replace(/[/\\]/g, '_')
      .replace(/^\.+/, '').slice(-90).trim();
    const ext = (brut.includes('.') ? brut.split('.').pop() : 'webm').toLowerCase();
    const nom = `${Date.now()}-${shortId()}.${ext}`;
    const dest = path.join(VOICE_DIR, nom);
    try { fs.mkdirSync(VOICE_DIR, { recursive: true }); } catch {}
    const r = await recoitFichier(req, dest, VOICE_MAX);
    if (r.error) return send(res, 413, { error: r.error });
    log(`vocal recu : ${dest} (${r.taille} o)`);
    // Traitement en arrière-plan : transcription + Vibe
    traiteVocal(dest).catch((e) => log(`vocal : erreur ${e.message || e}`));
    return send(res, 200, { ok: true, path: dest, taille: r.taille });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);

    // --- le hook demande l'accord : on garde la reponse ouverte jusqu'a la decision ---
    if (p === '/api/permission') {
      const agent = agents.get(body.agentId)
        || [...agents.values()].find((a) => a.sessionId === body.sessionId);
      const id = shortId();
      const entry = {
        id,
        agent: agent ? agent.id : '',
        agentName: agent ? agent.name : (body.agentName || 'agent inconnu'),
        tool: body.tool || 'Bash',
        command: String(body.command || '').slice(0, 2000),
        label: body.label || 'commande sensible',
        cwd: body.cwd || '',
        // le contexte git calcule par le hook. Il ne sert QU'a l'interface : `notify`
        // ne le lit pas, la notification garde le nom de l'agent et le label.
        fiche: body.fiche || null,
        createdAt: nowIso(),
        res,
      };
      entry.timer = setTimeout(() => decide(id, false, 'pas de reponse en 9 minutes'), HOOK_TIMEOUT_S * 1000);
      pending.set(id, entry);
      req.on('close', () => {
        if (!pending.has(id)) return;
        clearTimeout(entry.timer);
        pending.delete(id);
        if (agent) { agent.awaiting = [...pending.values()].some((q) => q.agent === agent.id); pushAgents(); }
        broadcast('permissions', pendingList());
      });
      if (agent) {
        agent.awaiting = true;
        agent.awaitingSince = Date.now();
        agent.activity = `attend ton accord : ${entry.label}`;
        agent.emit('permission', { label: entry.label, command: entry.command, pendingId: id });
        pushAgents();
      }
      broadcast('permissions', pendingList());
      notify(`${entry.agentName} demande : ${entry.label}`, entry.command.slice(0, 120));
      return; // reponse envoyee par decide()
    }

    // --- la cloche du telephone coupe/retablit aussi le push ntfy ---
    if (p === '/api/ntfy') {
      ntfy.enabled = !!body.enabled;
      try { fs.writeFileSync(NTFY_FILE, JSON.stringify({ ...ntfy }, null, 2)); } catch {}
      log(`push ntfy ${ntfy.enabled ? 'active' : 'coupe'} depuis le telephone`);
      return send(res, 200, { enabled: ntfy.enabled, topic: ntfy.topic });
    }

    // --- le hook signale des graphes fraichement produits ---
    if (p === '/api/chart') {
      const agent = agents.get(body.agentId)
        || [...agents.values()].find((a) => a.sessionId === body.sessionId);
      const fresh = [];
      for (const f of body.files || []) {
        if (!String(f).startsWith(CHARTS_DIR) || seenCharts.has(f)) continue;
        if (!fs.existsSync(f)) continue;
        seenCharts.add(f);
        fresh.push(f);
      }
      if (agent) for (const f of fresh) agent.emit('image', { file: f, name: path.basename(f) });
      return send(res, 200, { added: fresh.length });
    }

    // --- le petit terminal de l'interface (touche `t`) ---
    // Une seule commande a la fois : c'est un depannage a une main, pas un multiplexeur.
    // La sortie part en direct par le flux SSE (`shell`), sans quoi une commande longue
    // n'afficherait rien avant sa derniere ligne. `cd` fonctionne parce qu'on repart du
    // dossier courant et qu'on renvoie le `pwd` d'arrivee.
    /**
     * Ce que l'atelier fait d'un depot. Une action par nom, toutes explicites : rien
     * ici ne part tout seul, chaque appel vient d'un bouton qu'on a tape.
     *
     * `push` et `creerRepo` sortent de la machine. Ils ne sont pas passes par le
     * garde-fou de `ask-rules.json` — celui-la intercepte les agents, pas l'interface —
     * mais l'interface, elle, demande confirmation avant de les appeler, et le terminal
     * de l'app peut deja tout faire. On n'ouvre donc aucune porte nouvelle.
     */
    if (p === '/api/git') {
      const dir = expandHome(body.dir || DEFAULT_CWD);
      if (!fs.existsSync(dir)) return send(res, 404, { error: 'dossier introuvable' });
      const action = String(body.action || '');

      if (action === 'init') {
        if (gitRacine(dir)) return send(res, 409, { error: 'c est deja un depot' });
        // `-b main` : sans lui, git nomme la branche selon sa configuration locale, et
        // GitHub attend `main`. Un depot ne doit pas naitre sur une branche orpheline.
        const r = git(dir, ['init', '-b', 'main']);
        if (!r.ok) return send(res, 500, { error: r.err || 'git init a echoue' });
        log(`git init : ${dir}`);
        return send(res, 200, gitEtat(dir));
      }

      /* ==================================================================
       * LES TROIS GESTES, ET RIEN D'AUTRE
       *
       * Enregistrer, poser un tag, publier : chacun ne lance QUE ses propres
       * commandes. Ni `rev-parse` pour trouver la racine, ni `status` pour savoir
       * quoi ranger, ni relecture apres coup pour redessiner.
       *
       * Comment c'est possible : LA PAGE SAIT DEJA. Elle affiche la racine, la
       * branche, le distant et la liste des fichiers modifies — elle vient de les
       * montrer a l'ecran. Elle les envoie donc avec la demande, au lieu de les
       * faire relire. Et apres coup, elle met son propre affichage a jour : un
       * commit qui reussit vide la liste, un push qui reussit remet l'avance a
       * zero. Aucune de ces deux choses ne demande de redemander a git.
       *
       * Ce qui reste vrai malgre tout : DES QUE CA RATE, on a le droit d'en
       * lancer davantage — c'est ce qui nourrit la popup, et elle demande avant
       * d'agir. Le panneau, lui, relit l'etat quand on l'ouvre : c'est un geste
       * a part, pas une suite de ceux-ci.
       *
       * `racineDite` : le chemin que la page affiche (`GIT.dir`). Il n'est pas plus
       * dangereux que `dir`, qui pilotait deja le dossier de travail de git — et il
       * est refuse s'il n'existe pas.
       * ================================================================== */
      const racineDite = body.racine ? path.resolve(expandHome(String(body.racine))) : '';
      const leger = racineDite && fs.existsSync(racineDite) ? racineDite : '';

      /** Les chemins viennent de la page : ils doivent rester DANS le depot. */
      const dedans = (l) => (Array.isArray(l) ? l : []).map((x) => String(x || ''))
        .filter((x) => x && !x.startsWith('/') && !x.split('/').includes('..')).slice(0, 200);

      if (action === 'commit' && leger) {
        const msg = String(body.message || '').trim();
        if (!msg) return send(res, 400, { error: 'il faut un message' });
        const add = gitRange(leger, dedans(body.fichiers));
        if (!add.ok) return send(res, 500, { error: add.err + ' (' + add.f + ')' });
        const r = git(leger, ['commit', '-m', msg]);
        // « rien a valider » n'est pas une panne : c'est une reponse, et elle doit se
        // lire comme telle plutot que comme un echec rouge
        if (!r.ok && /nothing to commit|rien a valider/i.test(r.out + r.err)) {
          return send(res, 200, { ok: true, rien: true });
        }
        if (!r.ok) return send(res, 500, { error: r.err || r.out || 'git commit a echoue' });
        log(`git commit : ${leger} — ${msg.slice(0, 60)}`);
        return send(res, 200, { ok: true, commite: msg });
      }

      if (action === 'tag' && leger) {
        const nom = String(body.tag || '').trim();
        if (!tagOk(leger, nom)) return send(res, 400, { error: 'nom de tag invalide' });
        const mot = String(body.message || '').trim() || nom;
        const r = git(leger, ['tag'].concat(body.force ? ['-f'] : [], ['-a', '-m', mot, nom]));
        if (!r.ok) {
          const dit = r.err + r.out;
          if (/already exists/i.test(dit)) {
            return send(res, 409, { error: 'ce tag existe deja — DEPLACER le posera sur ce commit', existe: true });
          }
          if (/Failed to resolve|unknown revision/i.test(dit)) {
            return send(res, 400, { error: 'aucun commit a marquer — enregistre d abord' });
          }
          return send(res, 500, { error: (r.err || r.out || 'git tag a echoue').slice(0, 300) });
        }
        log(`git tag : ${leger} ${body.force ? 'deplace' : 'pose'} ${nom}`);
        return send(res, 200, { ok: true, tag: nom, deplace: !!body.force });
      }

      if (action === 'push' && leger && body.branche) {
        const nomDistant = String(body.distant || 'origin');
        if (!/^[A-Za-z0-9._-]{1,60}$/.test(nomDistant)) return send(res, 400, { error: 'distant invalide' });
        if (!brancheOk(leger, String(body.branche))) return send(res, 400, { error: 'branche invalide' });
        let commite = '';
        const aRanger = dedans(body.fichiers);
        if (aRanger.length) {
          const msg = String(body.message || '').trim();
          if (!msg) {
            return send(res, 400, {
              error: 'il faut un message : PUBLIER enregistre aussi ce qui a change',
              besoinMessage: true,
            });
          }
          const add = gitRange(leger, aRanger);
          if (!add.ok) return send(res, 500, { error: add.err + ' (' + add.f + ')' });
          const c = git(leger, ['commit', '-m', msg], 60000);
          if (!c.ok && !/nothing to commit|rien a valider/i.test(c.out + c.err)) {
            return send(res, 500, { error: (c.err || c.out || 'git commit a echoue').slice(0, 300) });
          }
          if (c.ok) {
            commite = msg;
            log(`git commit (publier) : ${leger} — ${msg.slice(0, 60)}`);
          }
        }
        const r = git(leger, ['push', '-u', '--follow-tags', nomDistant, String(body.branche)], 90000);
        if (!r.ok) {
          const dit = ((r.err || '') + (r.out || '')).toString();
          const tagClash = /would clobber existing tag|tag already exists/i.test(dit);
          return send(res, 500, {
            error: (dit || 'git push a echoue').split('\n').filter(Boolean).slice(-3).join(' ').slice(0, 400),
            retard: !tagClash && /non-fast-forward|fetch first|behind its remote|rejected/i.test(dit),
            tagClash,
            commite,
            // LA SEULE LECTURE QU'ON S'AUTORISE, et seulement ici : le push a ete
            // refuse apres avoir peut-etre enregistre. Sans cet etat, l'ecran
            // continuerait d'afficher les fichiers comme non enregistres.
            etat: gitEtat(leger, leger),
          });
        }
        log(`git push : ${leger} -> ${body.branche} (tags suivis)`);
        TAGS_LA.delete(leger);
        return send(res, 200, { ok: true, commite, dit: (r.err || r.out || '').slice(0, 300) });
      }

      const racine = gitRacine(dir);
      if (!racine) return send(res, 400, { error: 'ce dossier n est pas un depot' });

      if (action === 'commit') {
        const msg = String(body.message || '').trim();
        if (!msg) return send(res, 400, { error: 'il faut un message' });
        const add = gitRange(racine, gitStatut(racine).files.map((f) => f.path));
        if (!add.ok) return send(res, 500, { error: add.err + ' (' + add.f + ')' });
        const r = git(racine, ['commit', '-m', msg]);
        // « rien a valider » n'est pas une panne : c'est une reponse, et elle doit se
        // lire comme telle plutot que comme un echec rouge
        if (!r.ok && /nothing to commit|rien a valider/i.test(r.out + r.err)) {
          return send(res, 200, Object.assign(gitEtat(racine, racine), { rien: true }));
        }
        if (!r.ok) return send(res, 500, { error: r.err || r.out || 'git commit a echoue' });
        log(`git commit : ${racine} — ${msg.slice(0, 60)}`);
        return send(res, 200, gitEtat(racine, racine));
      }

      /**
       * POSER UN TAG. A l'EPITA un TP est ramasse sur son tag : il vaut le rendu, et il
       * doit pouvoir se corriger avant d'etre publie — mal orthographie, pose sur le
       * mauvais commit. D'ou trois gestes et pas un seul : poser, DEPLACER (`-f`, sur
       * le commit courant), retirer.
       */
      if (action === 'tag') {
        const nom = String(body.tag || '').trim();
        if (!tagOk(racine, nom)) return send(res, 400, { error: 'nom de tag invalide' });
        // `-a -m` : UN TAG ANNOTE, ET C'EST LA CONDITION DE `--follow-tags`. PUBLIER
        // pousse en une seule ligne, et `--follow-tags` ignore les tags LEGERS — un
        // rendu pose en tag leger serait donc reste sur la machine sans que rien ne le
        // dise. Le message par defaut est le nom lui-meme : un tag doit porter quelque
        // chose, et personne ne tapera deux fois la meme chose au pouce.
        const bouge = !!body.force;
        const mot = String(body.message || '').trim() || nom;
        const r = git(racine, ['tag'].concat(bouge ? ['-f'] : [], ['-a', '-m', mot, nom]));
        if (!r.ok) {
          // « already exists » n'est pas une panne : c'est la reponse a « ou dois-je le
          // poser ? ». L'ecran propose alors de le DEPLACER ici.
          if (/already exists/i.test(r.err + r.out)) {
            return send(res, 409, { error: 'ce tag existe deja — DEPLACER le posera sur ce commit', existe: true });
          }
          // « Failed to resolve 'HEAD' » : le depot n'a pas encore de commit. On le dit
          // en francais plutot que de le verifier d'avance par une commande de plus.
          if (/fatal: Failed to resolve|unknown revision/i.test(r.err + r.out)) {
            return send(res, 400, { error: 'aucun commit a marquer — enregistre d abord' });
          }
          return send(res, 500, { error: (r.err || r.out || 'git tag a echoue').slice(0, 300) });
        }
        log(`git tag : ${racine} ${bouge ? 'deplace' : 'pose'} ${nom}`);
        return send(res, 200, Object.assign(gitEtat(racine, racine),
          { dit: (bouge ? 'deplace ici : ' : 'pose : ') + nom }));
      }

      /**
       * RETIRER UN TAG. D'ici toujours ; du distant seulement si on le demande — c'est
       * la seule action de ce panneau qui defait quelque chose de PUBLIE, et l'ecran la
       * fait confirmer a part.
       */
      if (action === 'tagRetire') {
        const nom = String(body.tag || '').trim();
        if (!tagOk(racine, nom)) return send(res, 400, { error: 'nom de tag invalide' });
        const dits = [];
        if (body.la) {
          const et0 = gitEtat(racine, racine);
          if (!et0.remote) return send(res, 400, { error: 'aucun depot distant' });
          const r = git(racine, ['push', et0.remoteNom || 'origin', ':refs/tags/' + nom], 90000);
          if (!r.ok) return send(res, 500, { error: (r.err || 'la suppression a distance a echoue').slice(0, 300) });
          TAGS_LA.delete(racine);        // le cache vient de mentir : on le jette
          relitTagsDistants(racine);
          dits.push('retire du depot distant');
          log(`git tag : ${racine} retire ${nom} du distant`);
        }
        if (body.ici !== false) {
          const r = git(racine, ['tag', '-d', nom]);
          if (r.ok) dits.push('retire d ici');
          else if (!dits.length) return send(res, 500, { error: (r.err || r.out || 'git tag -d a echoue').slice(0, 300) });
        }
        return send(res, 200, Object.assign(gitEtat(racine, racine), { dit: nom + ' : ' + dits.join(', ') }));
      }

      /**
       * PUBLIER : UNE SEULE LIGNE.
       *
       *     git push -u --follow-tags <distant> <branche>
       *
       * `--follow-tags` emporte les tags ANNOTES qui pointent sur les commits pousses —
       * c'est pour cela que `tag` les pose annotes. Une seule ligne et non deux : la
       * branche et son rendu partent ensemble ou ne partent pas, on ne peut pas se
       * retrouver avec des commits publies et le tag reste ici.
       *
       * `-u` a chaque fois : si le suivi existe deja, git ne fait que le confirmer, et
       * s'il manque (branche neuve) c'est exactement ce qu'il faut poser.
       *
       * Les deux refus qu'on rencontre vraiment sont NOMMES, parce qu'ils appellent
       * chacun une suite differente et que l'ecran doit la proposer :
       *  - `retard`   : le distant a avance, il faut recuperer ou fusionner ;
       *  - `tagClash` : un tag du meme nom existe la-bas, ailleurs.
       */
      if (action === 'push') {
        // Le STATUT et les distants, rien de plus : les branches et les tags ne servent
        // qu'a dessiner le panneau, et ils seront relus apres le push de toute facon.
        const et = gitStatut(racine);
        const rem = gitDistant(racine);
        if (!rem) return send(res, 400, { error: 'aucun depot distant — cree-le d abord' });
        if (!et.branche) return send(res, 400, { error: 'aucune branche' });
        if (et.fusion) {
          return send(res, 409, {
            error: 'une fusion est en cours — termine-la avant de publier',
            fusion: true, conflits: et.conflits,
          });
        }

        /**
         * PUBLIER ENREGISTRE AUSSI. Le geste qu'on fait vraiment, c'est « envoie ce que
         * j'ai fait » — pas « enregistre », puis « publie », deux boutons a taper dans
         * le bon ordre en se souvenant que le premier conditionne le second. On enchaine
         * donc les trois commandes, dans l'ordre ou elles ont un sens :
         *
         *     git add .   →   git commit -m "<le message>"   →   git push --follow-tags
         *
         * Rien n'est enregistre sans message : c'est ce qu'on relira dans six mois, et
         * un message vide est la seule chose qu'on ne peut pas reparer apres coup.
         * ENREGISTRER reste a cote pour enregistrer SANS publier.
         */
        let commite = '';
        if (et.files.length) {
          const msg = String(body.message || '').trim();
          if (!msg) {
            return send(res, 400, {
              error: 'il faut un message : PUBLIER enregistre aussi ce qui a change',
              besoinMessage: true,
            });
          }
          const add = gitRange(racine, et.files.map((f) => f.path));
          if (!add.ok) return send(res, 500, { error: add.err + ' (' + add.f + ')' });
          const c = git(racine, ['commit', '-m', msg], 60000);
          // « rien a valider » apres un `add .` : tout etait deja enregistre. Ce n'est
          // pas une panne, le push a toujours un sens.
          if (!c.ok && !/nothing to commit|rien a valider/i.test(c.out + c.err)) {
            return send(res, 500, { error: (c.err || c.out || 'git commit a echoue').slice(0, 300) });
          }
          if (c.ok) {
            commite = msg;
            log(`git commit (publier) : ${racine} — ${msg.slice(0, 60)}`);
          }
        }

        const args = ['push', '-u', '--follow-tags', rem.nom, et.branche];
        const r = git(racine, args, 90000);
        TAGS_LA.delete(racine);
        if (!r.ok) {
          const dit = ((r.err || '') + (r.out || '')).toString();
          const retard = /non-fast-forward|fetch first|behind its remote|rejected/i.test(dit)
            && !/would clobber existing tag|already exists/i.test(dit);
          const tagClash = /would clobber existing tag|tag already exists/i.test(dit);
          return send(res, 500, {
            error: (dit || 'git push a echoue').split('\n').filter(Boolean).slice(-3).join(' ').slice(0, 400),
            retard,
            tagClash,
            // PUBLIER a peut-etre deja ENREGISTRE avant que le push soit refuse : sans
            // ce nouvel etat, le panneau continuerait d'afficher les fichiers comme
            // non enregistres, et on les commiterait une seconde fois.
            etat: gitEtat(racine, racine),
            commite,
            // ce qui manque ici, et qu'on ira chercher : c'est ce chiffre que la modale annonce
            behind: et.behind || 0,
          });
        }
        log(`git push : ${racine} -> ${et.branche} (tags suivis)`);
        // PAS DE `ls-remote` ICI. Le push vient de reussir : les tags annotes qui
        // pointaient sur les commits pousses sont la-bas, on le SAIT. Aller le
        // redemander au serveur serait une commande reseau pour apprendre ce qu'on
        // vient de faire.
        const apres = gitEtat(racine, racine);
        const avant = TAGS_LA.get(racine) || [];
        const noms = [...new Set(avant.concat((apres.tags || []).map((t) => t.nom)))];
        TAGS_LA.set(racine, noms);
        // on repose la pastille verte sans relire quoi que ce soit : l'etat qu'on vient
        // de lire est bon, seul « ce tag est-il la-bas » vient de changer, et on le sait
        for (const t of (apres.tags || [])) t.la = true;
        apres.tagsLus = true;
        return send(res, 200, Object.assign(apres, { dit: r.err || r.out, commite }));
      }

      /**
       * REMPLACER UN TAG DEJA PUBLIE. C'est la seule facon de sortir d'un `tagClash`, et
       * c'est destructeur : le tag de la-bas — un rendu, peut-etre deja ramasse — est
       * ecrase par celui d'ici. Action a part, donc, jamais un effet de bord de PUBLIER.
       */
      if (action === 'tagRemplace') {
        const et = gitEtat(racine, racine);
        if (!et.remote) return send(res, 400, { error: 'aucun depot distant' });
        const noms = (Array.isArray(body.tags) ? body.tags : [body.tag])
          .map((x) => String(x || '').trim()).filter((x) => tagOk(racine, x)).slice(0, 40);
        if (!noms.length) return send(res, 400, { error: 'aucun tag a remplacer' });
        const r = git(racine, ['push', '--force', et.remoteNom || 'origin']
          .concat(noms.map((n) => 'refs/tags/' + n)), 90000);
        TAGS_LA.delete(racine);
        if (!r.ok) {
          return send(res, 500, { error: ((r.err || r.out || 'le remplacement a echoue'))
            .split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300) });
        }
        log(`git push --force tags : ${racine} -> ${noms.join(', ')}`);
        relitTagsDistants(racine);
        return send(res, 200, Object.assign(gitEtat(racine, racine), { dit: 'remplace : ' + noms.join(', ') }));
      }

      /**
       * FUSIONNER. C'est la sortie quand les deux cotes ont avance separement : `pull
       * --ff-only` refuse, et il faut bien joindre les deux histoires.
       *
       * Un conflit n'est PAS une panne : c'est une reponse, et elle a besoin d'etre
       * lisible — quels fichiers se contredisent. On rend donc 200 avec la liste, et
       * l'ecran demande quoi en faire.
       */
      if (action === 'fusionne') {
        const et0 = gitEtat(racine, racine);
        if (!et0.remote || !et0.branch) return send(res, 400, { error: 'aucun distant, ou aucune branche' });
        if (et0.fusion) return send(res, 409, { error: 'une fusion est deja en cours', fusion: true });
        elargitRefspec(racine);
        git(racine, ['fetch', '--all', '--prune'], 45000);
        const face = `${et0.remoteNom || 'origin'}/${et0.branch}`;
        if (!git(racine, ['rev-parse', '--verify', '--quiet', face]).ok) {
          return send(res, 400, { error: 'cette branche n existe pas sur le distant : ' + face });
        }
        const r = git(racine, ['merge', '--no-edit', face], 90000);
        const apres = gitEtat(racine, racine);
        if (!r.ok && !apres.conflits.length) {
          // un refus SANS conflit : travail non enregistre, index sale… on le rend tel quel
          return send(res, 500, {
            error: ((r.err || r.out || 'git merge a echoue')).split('\n').filter(Boolean)
              .slice(-3).join(' ').slice(0, 400),
          });
        }
        log(`git merge : ${racine} <- ${face}${apres.conflits.length ? ' (conflits)' : ''}`);
        return send(res, 200, Object.assign(apres,
          { dit: apres.conflits.length ? 'fusion en conflit' : ((r.out || 'fusionne').trim()) }));
      }

      // ABANDONNER LA FUSION : on revient exactement a avant. C'est la sortie sure, et
      // c'est pour l'avoir sous la main qu'on la propose dans la meme modale.
      if (action === 'fusionAbandon') {
        const r = git(racine, ['merge', '--abort'], 60000);
        if (!r.ok) return send(res, 500, { error: (r.err || r.out || 'git merge --abort a echoue').slice(0, 300) });
        log(`git merge --abort : ${racine}`);
        return send(res, 200, Object.assign(gitEtat(racine, racine), { dit: 'fusion abandonnee — rien n a bouge' }));
      }

      // CONCLURE LA FUSION, une fois les fichiers corriges dans l'editeur. `--no-edit`
      // garde le message que git a prepare : « Merge branch … » dit exactement ce qui
      // s'est passe, et personne ne l'ecrira mieux au pouce.
      if (action === 'fusionFinit') {
        const et0 = gitEtat(racine, racine);
        // On refuse sur ce qui se CONTREDIT ENCORE (les marques `<<<<<<<`), pas sur ce
        // que git n'a pas encore range : ranger, c'est justement ce qu'on fait ici.
        if (et0.marques.length) {
          return send(res, 409, {
            error: et0.marques.length + ' fichier(s) portent encore des marques <<<<<<< : '
              + et0.marques.slice(0, 6).join(', '),
            conflits: et0.marques,
          });
        }
        const add = git(racine, ['add', '-A']);
        if (!add.ok) return send(res, 500, { error: add.err || 'git add a echoue' });
        const r = git(racine, ['commit', '--no-edit'], 60000);
        if (!r.ok) return send(res, 500, { error: (r.err || r.out || 'git commit a echoue').slice(0, 300) });
        log(`git commit (fusion) : ${racine}`);
        return send(res, 200, Object.assign(gitEtat(racine, racine), { dit: 'fusion terminee' }));
      }

      if (action === 'pull') {
        // On va CHERCHER avant de fusionner : sans fetch prealable, un depot dont la
        // copie locale du distant est vieille repondait « deja a jour » alors que
        // GitHub avait avance.
        elargitRefspec(racine);
        git(racine, ['fetch', '--all', '--prune'], 45000);
        // On NOMME le distant et la branche : `git pull` tout court exige une branche de
        // suivi, et repond sinon « There is no tracking information » — un refus qui n'a
        // rien a voir avec ce qu'on demande, et qu'on ne peut pas corriger d'ici.
        const et0 = gitEtat(racine, racine);
        const args = ['pull', '--ff-only'];
        if (et0.remoteNom && et0.branch) args.push(et0.remoteNom, et0.branch);

        // `force` : RECUPERER QUAND MEME. Ce qui n'est pas enregistre est MIS DE COTE
        // (`git stash`), pas jete — la meme regle que la corbeille de l'arbre : ce qui
        // se perd d'un tap sur un telephone ne se rattrape jamais. Le nom de la remise
        // remonte a l'ecran pour qu'on sache ou la reprendre.
        let remise = '';
        if (body.force) {
          const quand = new Date().toISOString().slice(0, 19).replace('T', ' ');
          const st = git(racine, ['stash', 'push', '-u', '-m', 'avant RECUPERER ' + quand], 60000);
          if (!st.ok) return send(res, 500, { error: (st.err || 'git stash a echoue').slice(0, 300) });
          // « No local changes to save » : rien a mettre de cote, le pull suffira
          if (!/no local changes/i.test(st.out + st.err)) remise = 'avant RECUPERER ' + quand;
        }

        const r = git(racine, args, 90000);
        // Le pull a echoue APRES la mise de cote : on rend son travail plutot que de le
        // laisser dans une remise dont il ne sait rien.
        if (!r.ok && remise) {
          git(racine, ['stash', 'pop'], 60000);
          return send(res, 500, {
            error: ((r.err || r.out || '').split('\n').filter(Boolean).slice(-2).join(' ')
              + ' — tes modifications ont ete remises en place.').slice(0, 400),
          });
        }
        if (!r.ok) {
          // Les deux refus qu'on rencontre vraiment, et ce qu'il faut faire de chacun.
          // Les rendre tels quels laissait lire « error: Your local changes… » sans dire
          // qu'un ENREGISTRER debloque tout.
          const dit = (r.err || '') + (r.out || '');
          let aide = '';
          let sale = false;
          if (/local changes|would be overwritten|unstaged/i.test(dit)) {
            sale = true;   // l'ecran propose alors de passer outre : c'est a lui de decider
            aide = ' — enregistre d abord tes modifications (ENREGISTRER), puis reessaie.';
          } else if (/diverged|not possible to fast-forward|non-fast-forward/i.test(dit)) {
            aide = ' — les deux cotes ont avance separement : il faut fusionner a la main,'
              + ' depuis le terminal (« t »).';
          }
          return send(res, 500, {
            error: (dit || 'git pull a echoue').split('\n').filter(Boolean).slice(-3).join(' ').slice(0, 400) + aide,
            sale,
          });
        }
        log(`git pull : ${racine}${remise ? ' (apres mise de cote)' : ''}`);
        return send(res, 200, Object.assign(gitEtat(racine, racine),
          { dit: (r.out || '').trim() || 'a jour', remise }));
      }

      // CHANGER DE BRANCHE. Les modifications non enregistrees SUIVENT, c'est le
      // comportement de git ; il refuse quand elles seraient ecrasees, et son refus se
      // lit tel quel plutot que d'etre traduit en « echec ».
      if (action === 'branche') {
        const nom = String(body.branch || '').trim();
        if (!brancheOk(racine, nom)) return send(res, 400, { error: 'nom de branche invalide' });
        // Elle n'existe peut-etre que sur le distant : on en fait alors une branche
        // d'ici qui la SUIT, sinon `checkout` echoue sur un nom qu'on vient d'afficher.
        const et = gitEtat(racine, racine);
        const args = (et.branches || []).includes(nom)
          ? ['checkout', nom]
          : ['checkout', '-b', nom, '--track', `${et.remoteNom || 'origin'}/${nom}`];
        const r = git(racine, args, 30000);
        if (!r.ok) return send(res, 500, { error: (r.err || r.out || 'git checkout a echoue').slice(0, 400) });
        log(`git checkout : ${racine} -> ${nom}`);
        return send(res, 200, Object.assign(gitEtat(racine, racine), { dit: r.err || r.out }));
      }

      // UNE BRANCHE NEUVE, tiree de la ou l'on est. Elle n'existe que sur cette machine
      // tant qu'on n'a pas publie : c'est `push -u` qui la posera sur le distant.
      if (action === 'brancheNeuve') {
        const nom = String(body.branch || '').trim();
        if (!brancheOk(racine, nom)) return send(res, 400, { error: 'nom de branche invalide' });
        if ((gitEtat(racine, racine).branches || []).includes(nom)) {
          return send(res, 409, { error: 'cette branche existe deja' });
        }
        const r = git(racine, ['checkout', '-b', nom], 30000);
        if (!r.ok) return send(res, 500, { error: (r.err || r.out || 'git checkout -b a echoue').slice(0, 400) });
        log(`git branche neuve : ${racine} -> ${nom}`);
        return send(res, 200, Object.assign(gitEtat(racine, racine), { dit: r.err || r.out, neuve: nom }));
      }

      if (action === 'creerRepo') {
        const nom = String(body.name || '').trim();
        // Le nom voyage jusqu'a GitHub : on le borne ici plutot que de lui laisser
        // refuser une requete qu'on aurait pu ne pas faire.
        if (!/^[A-Za-z0-9._-]{1,90}$/.test(nom)) {
          return send(res, 400, { error: 'nom invalide (lettres, chiffres, . _ -)' });
        }
        if (gitEtat(racine, racine).remote) return send(res, 409, { error: 'ce depot a deja un distant' });
        const gh = await githubCreer(nom, body.prive !== false);
        if (gh.error) return send(res, 502, { error: gh.error });
        // L'URL est posee NUE : le jeton reste dans `~/.git-credentials`, ou le helper
        // `store` ira le chercher. L'ecrire dans `.git/config` le sortirait du seul
        // fichier ou il est cense vivre, et il finirait dans une copie du depot.
        const add = git(racine, ['remote', 'add', 'origin', gh.url]);
        if (!add.ok) return send(res, 500, { error: add.err || 'remote add a echoue' });
        log(`depot GitHub cree : ${gh.nom} (${gh.prive ? 'prive' : 'public'})`);
        return send(res, 200, Object.assign(gitEtat(racine, racine), { cree: gh.nom, prive: gh.prive }));
      }

      return send(res, 400, { error: 'action inconnue : ' + action });
    }

    // Se placer dans un dossier SANS rien lancer. L'atelier s'en sert a l'ouverture d'un
    // chantier : son terminal doit partir du projet qu'on regarde, pas du dossier par
    // defaut du serveur. Le faire en tapant `cd` polluerait le deroule d'une ligne a
    // chaque fois, et exigerait que le terminal soit libre.
    if (p === '/api/shell/cd') {
      const sh = shellDe(body.sh);
      if (!sh) return send(res, 404, { error: 'terminal inconnu' });
      if (sh.proc) return send(res, 409, { error: 'une commande tourne deja' });
      const d = path.resolve(expandHome(String(body.dir || '')));
      let st = null;
      try { st = fs.statSync(d); } catch {}
      if (!st || !st.isDirectory()) return send(res, 400, { error: 'dossier introuvable' });
      sh.cwd = d;
      return send(res, 200, { ok: true, id: sh.id, cwd: sh.cwd });
    }

    // UN TERMINAL DE PLUS. Il nait dans le dossier qu'on lui donne — celui du chantier
    // ouvert — et non dans le dossier par defaut du serveur : un onglet neuf qui tombe
    // ailleurs se paie d'un `cd` a chaque fois.
    if (p === '/api/shell/new') {
      let d = DEFAULT_CWD;
      if (body.dir) {
        const v = path.resolve(expandHome(String(body.dir)));
        try { if (fs.statSync(v).isDirectory()) d = v; } catch {}
      }
      if (shells.size >= 12) return send(res, 400, { error: '12 terminaux, c est deja beaucoup' });
      const sh = shellNeuf(d);
      return send(res, 200, { ok: true, ...shellVu(sh) });
    }

    /* FERMER UN TERMINAL. On tue ce qui y tourne — fermer l'onglet d'un `npm run dev`
     * doit arreter le serveur, sinon il reste un port pris par un terminal qui n'est
     * plus a l'ecran. Le principal ne se ferme pas : c'est celui de l'app, et il n'a
     * pas d'onglet ou se rabattre. */
    if (p === '/api/shell/close') {
      const sh = shellDe(body.sh);
      if (!sh) return send(res, 404, { error: 'terminal inconnu' });
      if (sh.id === SHELL_DEFAUT) return send(res, 400, { error: 'le terminal principal ne se ferme pas' });
      if (sh.proc) {
        try { process.kill(-sh.proc.pid, 'SIGKILL'); } catch { try { sh.proc.kill('SIGKILL'); } catch {} }
      }
      shells.delete(sh.id);
      return send(res, 200, { ok: true, ferme: sh.id });
    }

    if (p === '/api/shell') {
      const sh = shellDe(body.sh);
      if (!sh) return send(res, 404, { error: 'terminal inconnu' });
      if (sh.proc) return send(res, 409, { error: 'une commande tourne deja' });
      const cmd = String(body.cmd || '').trim();
      if (!cmd) return send(res, 400, { error: 'commande vide' });
      sh.cwd = fs.existsSync(sh.cwd) ? sh.cwd : DEFAULT_CWD;
      const wrapped = `cd ${JSON.stringify(sh.cwd)} 2>/dev/null\n${shellLs(cmd)}\n`
        + '__pd=$?\nprintf "\\n\\001%s\\002%s\\003" "$(pwd)" "$__pd"\n';
      // `detached` : la commande a son propre groupe de process, donc l'arret (echap)
      // emporte aussi ce qu'elle a lance — un `npm run dev` ne survit pas a son bash.
      const proc = spawn('/bin/bash', ['-lc', wrapped], { cwd: sh.cwd, env: process.env, detached: true });
      sh.proc = proc;
      shellSay(sh, { kind: 'start', cmd, cwd: sh.cwd });
      const onData = (err) => (buf) => {
        let s = buf.toString();
        // la queue \001<pwd>\002<code>\003 n'est pas de la sortie : c'est l'etat d'apres
        const m = /\001([^\002]*)\002([^\003]*)\003/.exec(s);
        // le saut de ligne qui precede la queue lui appartient : sans ca, chaque
        // commande laissait une ligne vide derriere elle
        if (m) { sh.cwd = m[1] || sh.cwd; s = s.replace(m[0], '').replace(/\n$/, ''); }
        // `err` distingue les deux flux : ce qui sort de stderr s'affiche en rouge, et
        // c'est souvent la seule ligne qu'on cherche dans une page de sortie.
        if (s) shellSay(sh, { kind: 'out', text: s.slice(0, 20000), err });
      };
      proc.stdout.on('data', onData(false));
      proc.stderr.on('data', onData(true));
      const t0 = Date.now();
      proc.on('close', (code, sig) => {
        sh.proc = null;
        shellSay(sh, { kind: 'end', code, signal: sig, cwd: sh.cwd, ms: Date.now() - t0 });
      });
      return send(res, 200, { started: true, id: sh.id, cwd: sh.cwd });
    }

    // --- completion (tabulation) ---
    // On ne reecrit pas les regles de bash : `compgen` EST la completion de bash. Le
    // mot a completer passe par l'environnement, jamais par la ligne de commande — un
    // mot contenant `;` ou `$(…)` s'executerait sinon.
    if (p === '/api/shell/complete') {
      const sh = shellDe(body.sh);
      if (!sh) return send(res, 404, { error: 'terminal inconnu' });
      const word = String(body.word || '');
      const dir = fs.existsSync(sh.cwd) ? sh.cwd : DEFAULT_CWD;

      // Un mot qui commence par `-` n'est ni un fichier ni une commande : c'est une
      // option, et personne ne les retient. On les lit dans l'aide de la commande —
      // ce que font zsh et fish — avec un resume tire de la meme ligne.
      if (word.startsWith('-')) {
        const items = shellOptions(String(body.cmd || ''), dir)
          .filter((o) => o.v.startsWith(word));
        return send(res, 200, { items });
      }

      // premier mot de la ligne : on propose aussi les commandes, pas seulement les
      // fichiers (`compgen -c` : tout ce que bash saurait lancer).
      const src = body.first ? 'compgen -c -- "$PD_W"; compgen -f -- "$PD_W"' : 'compgen -f -- "$PD_W"';
      let out = '';
      try {
        out = execFileSync('/bin/bash', ['-lc', src], {
          cwd: dir, encoding: 'utf8', timeout: 3000,
          env: { ...process.env, PD_W: word },
        });
      } catch (e) { out = (e && e.stdout) || ''; }   // compgen sort en 1 quand il ne trouve rien
      const seen = new Set();
      const items = [];
      for (const raw of out.split('\n')) {
        const v = raw.trim();
        if (!v || seen.has(v)) continue;
        seen.add(v);
        // un dossier se termine par `/` : on enchaine la completion sans retaper
        let dossier = false;
        try { dossier = fs.statSync(path.resolve(dir, v.replace(/^~/, os.homedir()))).isDirectory(); } catch {}
        items.push({ v, dir: dossier });
        if (items.length >= 200) break;
      }
      items.sort((a, b) => a.v.localeCompare(b.v));
      return send(res, 200, { items });
    }

    if (p === '/api/shell/kill') {
      const sh = shellDe(body.sh);
      if (!sh) return send(res, 404, { error: 'terminal inconnu' });
      if (!sh.proc) return send(res, 200, { killed: false });
      try { process.kill(-sh.proc.pid, 'SIGKILL'); } catch { try { sh.proc.kill('SIGKILL'); } catch {} }
      return send(res, 200, { killed: true });
    }

    const dec = /^\/api\/permission\/([^/]+)\/(allow|deny)$/.exec(p);
    if (dec) {
      const ok = decide(dec[1], dec[2] === 'allow', dec[2] === 'deny' ? 'refuse depuis le telephone' : '');
      return send(res, ok ? 200 : 404, ok ? { done: true } : { error: 'demande expiree' });
    }

    if (p === '/api/agents') {
      const engine = ['ollama', 'vibe', 'vibe-code', 'gemini'].includes(body.engine) ? body.engine : 'claude';
      const agent = makeAgent({
        name: (body.name || '').trim() || nextAgentName(),
        cwd: body.cwd || (loadProjects()[0] || {}).cwd || DEFAULT_CWD,
        engine,
        model: body.model
          || (engine === 'ollama' ? OLLAMA_MODEL : engine === 'vibe-code' ? VIBE_CODE_MODEL
              : engine === 'vibe' ? VIBE_MODEL : engine === 'gemini' ? GEMINI_MODEL : 'opus'),
        permissionMode: body.permissionMode || 'acceptEdits',
      });
      agents.set(agent.id, agent);
      saveState();
      agent.start();
      // Pas de fenetre a la creation : on pilote depuis le telephone, et ouvrir
      // un terminal a chaque agent vole le premier plan du Mac. Les vues se
      // demandent en bloc (bouton "ecrans" / POST /api/windows) ou une par une.
      if (body.window === true) openViewerWindow(agent);
      log(`+ agent ${agent.name} (${agent.id}) — session ${agent.sessionId}`);
      pushAgents();
      return send(res, 200, agent.toJSON());
    }

    // Ajoute un projet, ou remplace les skills d'un projet deja connu.
    if (p === '/api/projects') {
      const cwd = path.resolve(expandHome(body.cwd));
      let st = null;
      try { st = fs.statSync(cwd); } catch {}
      let createdDir = false;
      // `create` autorise a creer le dossier manquant — mais seulement si son PARENT
      // existe : un mkdir recursif sur un chemin tape au doigt reviendrait a ouvrir
      // un ecrire-ou-tu-veux sur tout le disque, depuis une URL sans token.
      if (!st && body.create) {
        const parent = path.dirname(cwd);
        let ps = null;
        try { ps = fs.statSync(parent); } catch {}
        if (!ps || !ps.isDirectory()) return send(res, 400, { error: 'dossier parent introuvable : ' + parent });
        try { fs.mkdirSync(cwd); createdDir = true; log(`dossier cree : ${cwd}`); }
        catch (e) { return send(res, 400, { error: String(e.message || e) }); }
        try { st = fs.statSync(cwd); } catch {}
      }
      if (!st || !st.isDirectory()) return send(res, 400, { error: 'dossier introuvable : ' + cwd });
      const known = new Set(listSkills().map((s) => s.name));
      const skills = (Array.isArray(body.skills) ? body.skills : []).map(String).filter((s) => known.has(s));
      const list = loadProjects();
      const i = list.findIndex((x) => x.cwd === cwd);
      const color = PROJECT_COLORS.includes(body.color) ? body.color : null;
      if (i === -1) list.push({ cwd, skills, color: color || pickColor(list.map((x) => x.color)) });
      else { list[i].skills = skills; if (color) list[i].color = color; }
      saveProjects(list);
      log(`projet ${i === -1 ? 'ajoute' : 'mis a jour'} : ${cwd} — skills : ${skills.join(', ') || 'aucun'}`);
      return send(res, 200, { projects: list, createdDir });
    }

    // Retire un projet de la liste. Le dossier n'est pas touche, et les agents qui
    // y travaillent continuent : c'est le raccourci qui disparait, pas le travail.
    if (p === '/api/projects/remove') {
      const cwd = path.resolve(expandHome(body.cwd));
      const list = loadProjects().filter((x) => x.cwd !== cwd);
      if (!list.length) return send(res, 400, { error: 'il faut garder au moins un projet' });
      saveProjects(list);
      return send(res, 200, { projects: list });
    }

    // Ouvre les vues de tous les agents d'un coup. Le regroupement habituel
    // s'applique : GROUP_SIZE (4) panneaux par fenetre Ghostty. Les agents deja
    // affiches ne sont pas dupliques, leur fenetre est juste ramenee au premier plan.
    if (p === '/api/windows') {
      const opened = [];
      for (const a of agents.values()) opened.push({ id: a.id, name: a.name, how: openViewerWindow(a) });
      log(`ecrans ouverts pour ${opened.length} agent(s)`);
      return send(res, 200, { opened });
    }

    // Rend le premier chemin qui existe vraiment, resolu (`~`, `..`, liens). Le
    // navigateur propose plusieurs endroits plausibles, le serveur tranche.
    if (p === '/api/locate') {
      const tries = body.paths || [body.path];
      const kept = keepPaths(tries);
      let size = 0;
      try { size = kept.length ? fs.statSync(kept[0]).size : 0; } catch {}
      return send(res, 200, { path: kept[0] || '', exists: !!kept.length, size });
    }

    // --- montrer un fichier dans le Finder ---
    // `open -R` ouvre le dossier parent ET selectionne le fichier : c'est exactement le
    // « reveler dans le Finder » du Mac.
    if (p === '/api/reveal') {
      if (!MAC) return send(res, 501, { error: 'pas de Finder sur ce serveur' });
      const f = expandHome(String(body.path || ''));
      if (!fs.existsSync(f)) return send(res, 404, { error: 'introuvable' });
      try { spawn('open', ['-R', f], { detached: true, stdio: 'ignore' }).unref(); }
      catch (e) { return send(res, 500, { error: String(e) }); }
      return send(res, 200, { ok: true });
    }

    // --- assembler du 68000 pour la colonne MACHINE ---
    // Le serveur assemble, le navigateur execute : voir `assemble68k`. On rend 200 meme
    // quand la source est fausse — les erreurs partent dans `erreurs`, avec leur ligne,
    // et l'atelier les pose dans la gouttiere. Un 400 les ferait disparaitre dans un
    // « echec reseau » qui ne dit rien de ce qu'il faut corriger.
    if (p === '/api/asm68k') {
      const src = String(body.source || '');
      if (src.length > 400 * 1024) return send(res, 413, { error: 'source trop longue' });
      return send(res, 200, assemble68k(src));
    }

    // --- ecrire un fichier depuis l'editeur ---
    // Deux garde-fous : le fichier doit deja exister (on ne cree rien depuis le
    // telephone), et le `mtime` lu a l'ouverture doit etre inchange — sinon un agent a
    // ecrit entre-temps et on refuse plutot que d'ecraser son travail.
    if (p === '/api/file') {
      const f = expandHome(String(body.path || ''));
      let st = null;
      try { st = fs.statSync(f); } catch {}
      // `create` : ecrire un fichier qui n'existe pas encore — une note de cours, une
      // couche d'encre a cote d'un PDF. Le DOSSIER PARENT doit exister : l'URL est sans
      // token, un `mkdir -p` sur un chemin tape au doigt serait un ecrire-ou-tu-veux sur
      // tout le disque pour qui est sur le tailnet. Meme regle que l'ajout de projet.
      // `dossier` : un nom SANS EXTENSION n'est pas un fichier, c'est un rangement. On
      // n'inventait plus une extension a sa place (`.txt`, `.md`) — ce qui donnait des
      // fichiers dont personne ne voulait la ou l'on demandait un dossier.
      if (body.dossier) {
        const parent = path.dirname(f);
        if (!fs.existsSync(parent)) return send(res, 400, { error: 'le dossier parent n existe pas' });
        if (st) {
          if (st.isDirectory()) return send(res, 200, { ok: true, dir: f, deja: true });
          return send(res, 409, { error: 'un fichier porte deja ce nom' });
        }
        try { fs.mkdirSync(f); } catch (e) { return send(res, 500, { error: String(e) }); }
        log(`dossier cree depuis l'editeur : ${f}`);
        return send(res, 200, { ok: true, dir: f });
      }
      if (!st && body.create) {
        const parent = path.dirname(f);
        if (!fs.existsSync(parent)) return send(res, 400, { error: 'le dossier parent n existe pas' });
        try { fs.writeFileSync(f, ''); } catch (e) { return send(res, 500, { error: String(e) }); }
        try { st = fs.statSync(f); } catch {}
        log(`fichier cree depuis l'editeur : ${f}`);
      }
      if (!st || !st.isFile()) return send(res, 404, { error: 'introuvable' });
      if (typeof body.text !== 'string') return send(res, 400, { error: 'texte manquant' });
      if (body.text.length > 2 * 1024 * 1024) return send(res, 413, { error: 'trop gros' });
      if (body.mtime && Math.abs(st.mtimeMs - Number(body.mtime)) > 1) {
        return send(res, 409, { error: 'le fichier a change sur le disque', mtime: st.mtimeMs });
      }
      try { fs.writeFileSync(f, body.text, 'utf8'); } catch (e) { return send(res, 500, { error: String(e) }); }
      let after = st.mtimeMs;
      try { after = fs.statSync(f).mtimeMs; } catch {}
      log(`fichier ecrit depuis l'editeur : ${f}`);
      return send(res, 200, { ok: true, mtime: after });
    }

    // --- importer un fichier DANS le projet ---
    // Les pieces jointes d'une consigne vont dans `uploads/` : c'est une boite aux
    // lettres, pas un projet. Ici le fichier atterrit dans le dossier qu'on regarde,
    // sous son nom, parce qu'il fait partie du code (une image de test, un jeu de
    // donnees) et qu'il doit partir dans le depot avec le reste.
    if (p === '/api/code/import') {
      const dir = path.resolve(expandHome(String(body.dir || '')));
      let st = null;
      try { st = fs.statSync(dir); } catch {}
      if (!st || !st.isDirectory()) return send(res, 400, { error: 'dossier introuvable' });
      if (!dansUneRacine(dir) && !racinesFs().includes(dir)) {
        return send(res, 403, { error: 'hors des projets ouverts' });
      }
      const m = /^data:([^;]*);base64,(.*)$/s.exec(String(body.dataUrl || ''));
      if (!m) return send(res, 400, { error: 'fichier illisible' });
      const octets = Buffer.from(m[2], 'base64');
      if (octets.length > 12 * 1024 * 1024) return send(res, 413, { error: 'plus de 12 Mo' });
      // le nom vient du telephone : un `/` ou un `..` ecrirait hors du dossier
      const brut = String(body.nom || '').replace(/[/\\]/g, '_').replace(/^\.+/, '').slice(-90).trim();
      const ext = EXT_BY_MIME[(m[1] || '').toLowerCase()] || 'bin';
      const nomme = brut && /\.[A-Za-z][A-Za-z0-9]{0,4}$/.test(brut);
      const nom = nomLibre(dir, brut ? (nomme ? brut : `${brut}.${ext}`) : `${shortId()}.${ext}`);
      try { fs.writeFileSync(path.join(dir, nom), octets); }
      catch (e) { return send(res, 500, { error: String(e.message || e) }); }
      log(`import dans le projet : ${path.join(dir, nom)} (${octets.length} o)`);
      return send(res, 200, { ok: true, nom, chemin: path.join(dir, nom), octets: octets.length });
    }

    // --- copier, deplacer, supprimer depuis l'arbre ---
    // SUPPRIMER, C'EST METTRE A LA CORBEILLE. Un `rm -rf` declenche d'un appui long sur
    // un telephone ne se rattrape pas ; un deplacement dans `corbeille/` se defait a la
    // main, et sur le meme disque il ne coute ni temps ni place.
    if (p === '/api/fs') {
      const action = String(body.action || '');
      const from = expandHome(String(body.from || ''));
      if (!from || !path.isAbsolute(from)) return send(res, 400, { error: 'chemin absolu attendu' });
      if (!dansUneRacine(from)) return send(res, 403, { error: 'hors des projets ouverts' });
      let st = null;
      try { st = fs.lstatSync(from); } catch {}
      if (!st) return send(res, 404, { error: 'introuvable' });

      if (action === 'supprime') {
        const bac = path.join(STATE_DIR, 'corbeille',
          new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
        try {
          fs.mkdirSync(bac, { recursive: true });
          fs.renameSync(from, path.join(bac, path.basename(from)));
        } catch (e) { return send(res, 500, { error: String(e.message || e) }); }
        log(`corbeille : ${from} → ${bac}`);
        return send(res, 200, { ok: true, corbeille: path.join(bac, path.basename(from)) });
      }

      /**
       * RENOMMER — et c'est la seule action qui ne bouge rien de place.
       *
       * `deplace` ne sait pas le faire : il prend un DOSSIER de destination et garde le
       * nom, en le rendant libre au besoin. Renommer, c'est l'inverse — meme dossier,
       * autre nom — et il n'y avait aucun chemin pour ca : il fallait un terminal.
       *
       * On refuse un nom deja pris plutot que de le rendre libre en suffixant : demander
       * `notes.md` et obtenir `notes-2.md` sans rien dire, c'est pire que d'echouer.
       */
      if (action === 'renomme') {
        const nom = String(body.nom || '').replace(/[/\\]/g, '').trim();
        if (!nom || nom === '.' || nom === '..') return send(res, 400, { error: 'nom invalide' });
        const cible = path.join(path.dirname(from), nom);
        if (path.resolve(cible) === path.resolve(from)) return send(res, 200, { ok: true, chemin: from, nom });
        if (fs.existsSync(cible)) return send(res, 409, { error: 'ce nom est deja pris' });
        try { fs.renameSync(from, cible); } catch (e) { return send(res, 500, { error: String(e.message || e) }); }
        log(`renomme : ${from} → ${cible}`);
        return send(res, 200, { ok: true, chemin: cible, nom });
      }
      if (action !== 'copie' && action !== 'deplace') {
        return send(res, 400, { error: 'action inconnue : copie | deplace | renomme | supprime' });
      }
      const vers = expandHome(String(body.vers || ''));
      if (!vers || !path.isAbsolute(vers)) return send(res, 400, { error: 'destination attendue' });
      let dst = null;
      try { dst = fs.statSync(vers); } catch {}
      if (!dst || !dst.isDirectory()) return send(res, 400, { error: 'la destination n est pas un dossier' });
      // coller un dossier DANS lui-meme copierait a l'infini
      if (st.isDirectory() && (path.resolve(vers) + path.sep).startsWith(path.resolve(from) + path.sep)) {
        return send(res, 400, { error: 'on ne colle pas un dossier dans lui-meme' });
      }
      const nom = nomLibre(vers, path.basename(from));
      const cible = path.join(vers, nom);
      try {
        if (action === 'copie') fs.cpSync(from, cible, { recursive: true });
        else fs.renameSync(from, cible);
      } catch (e) { return send(res, 500, { error: String(e.message || e) }); }
      log(`${action} : ${from} → ${cible}`);
      return send(res, 200, { ok: true, chemin: cible, nom });
    }

    // --- le tuteur agit sur la page ouverte ---
    {
      const m = /^\/api\/notes\/([a-z0-9][a-z0-9-]{0,63})\/commande$/.exec(p);
      if (m) {
        if (!lireCarnet(m[1])) return send(res, 404, { error: 'carnet inconnu' });
        const cmd = {
          carnet: m[1],
          action: String(body.action || ''),
          page: Number(body.page) || 0,
          texte: String(body.texte || '').slice(0, 300),
          couleur: String(body.couleur || ''),
        };
        if (!['va', 'souligne', 'surligne', 'entoure'].includes(cmd.action)) {
          return send(res, 400, { error: 'action inconnue : va | souligne | surligne | entoure' });
        }
        broadcast('carnet', cmd);
        log(`carnet ${m[1]} : ${cmd.action} ${cmd.texte || cmd.page}`);
        return send(res, 200, { ok: true, envoye: cmd });
      }
    }

    // --- carnets : creer, renommer, ajouter ou retirer une page ---
    /**
     * Le bouton « chercher du nouveau ». Il ne passe par AUCUN agent : c'est le serveur
     * qui parle a Moodle, ce qui le rend gratuit, previsible, et utilisable quand il n'y
     * a pas un seul agent en vie.
     */
    /** Suivre une matiere, ou l'ecarter : c'est ce qui decide de ce qu'on rapatrie. */
    if (p === '/api/moodle/cours') {
      if (!body || !body.id) return send(res, 400, { error: 'quelle matiere ?' });
      return send(res, 200, moodleSuit(body.id, body.suivi !== false));
    }
    if (p === '/api/moodle/sync') {
      if (MOODLE_SYNC) return send(res, 409, { error: 'une recherche est deja en cours' });
      MOODLE_SYNC = moodleSync().finally(() => { MOODLE_SYNC = null; });
      try { return send(res, 200, await MOODLE_SYNC); }
      catch (e) { return send(res, 502, { error: String((e && e.message) || e) }); }
    }
    /** Forcer la relecture de l'emploi du temps Zeus (le serveur le fait seul 8x/jour). */
    if (p === '/api/zeus/sync') {
      if (ZEUS_SYNC) return send(res, 409, { error: 'une relecture est deja en cours' });
      ZEUS_SYNC = zeusSync().finally(() => { ZEUS_SYNC = null; });
      try { return send(res, 200, await ZEUS_SYNC); }
      catch (e) { return send(res, 502, { error: String((e && e.message) || e) }); }
    }
    /** Relire les devoirs sur Moodle. Douze appels de lecture, aucune ecriture. */
    if (p === '/api/qcm/sync') {
      if (QCM_SYNC) return send(res, 409, { error: 'une recherche est deja en cours' });
      QCM_SYNC = qcmSync().finally(() => { QCM_SYNC = null; });
      try { return send(res, 200, await QCM_SYNC); }
      catch (e) { return send(res, 502, { error: String((e && e.message) || e) }); }
    }
    {
      const m = /^\/api\/notes\/([a-z0-9][a-z0-9-]{0,63})\/base$/.exec(p);
      if (m) {
        try { return send(res, 200, await moodleBase(m[1])); }
        catch (e) { return send(res, 502, { error: String((e && e.message) || e) }); }
      }
    }
    if (p === '/api/notes') {
      const titre = String(body.titre || '').trim() || 'Carnet';
      const id = idLibre(titre);
      // Un PDF importe devient un carnet comme un autre : ses pages sont le FOND, et
      // l'encre vit a cote, page par page. Le document reste celui du prof — on peut le
      // remplacer sans rien perdre de ce qu'on a ecrit dessus.
      //
      // C'est le CONTENU qui decide, pas le type annonce : iOS livre volontiers un
      // fichier pris dans Fichiers **sans type du tout** (`data:;base64,…`), et se fier
      // a l'etiquette rejetait un PDF parfaitement valide — le carnet naissait alors
      // vide, avec le bon titre et aucune page. Les cinq premiers octets, eux, ne
      // mentent pas.
      const brut = String((body.pdf && (body.pdf.b64 || body.pdf.dataUrl)) || '');
      let octets = null;
      try { octets = Buffer.from(brut.includes(',') ? brut.slice(brut.indexOf(',') + 1) : brut, 'base64'); } catch {}
      const pdf = !!octets && octets.length > 5 && octets.slice(0, 5).toString('latin1') === '%PDF-';
      const ratios = Array.isArray(body.ratios) ? body.ratios : [];
      try {
        // le carnet-PDF s'ecrit au meme endroit que celui de Moodle : `ecritCarnetPdf`
        if (pdf) {
          const c = ecritCarnetPdf(id, { titre, octets, ratios, tranche: body.tranche });
          log(`carnet cree : ${id} (PDF, ${c.pages.length} pages)`);
          return send(res, 200, c);
        }
        fs.mkdirSync(path.join(NOTES_DIR, id), { recursive: true });
        ecrit(path.join(NOTES_DIR, id, 'p001.json'), { v: 1, papier: null, traits: [] });
        ecrit(path.join(NOTES_DIR, id, 'carnet.json'), {
          v: 1, titre, papier: body.papier || 'quadrille5',
          tranche: body.tranche || '#4f8be3',
          pdf: null, ratios: null, fonds: null,
          pages: ['p001'], cree: Date.now(), modifie: Date.now(),
        });
      } catch (e) { return send(res, 500, { error: String(e) }); }
      log(`carnet cree : ${id}`);
      return send(res, 200, lireCarnet(id));
    }
    {
      const m = /^\/api\/notes\/([a-z0-9][a-z0-9-]{0,63})$/.exec(p);
      if (m) {
        const c = lireCarnet(m[1]);
        if (!c) return send(res, 404, { error: 'carnet inconnu' });
        // une page de plus : le fichier ET la liste, sinon la page existe sans exister
        if (body.ajoute) {
          const n = 'p' + String(c.pages.length + 1).padStart(3, '0');
          ecrit(path.join(NOTES_DIR, m[1], n + '.json'), { v: 1, papier: null, traits: [] });
          c.pages.push(n);
          // une page ajoutee au bout d'un PDF n'a pas de fond : c'est du papier, et il
          // a la proportion d'une feuille
          if (Array.isArray(c.ratios)) c.ratios.push(297 / 210);
          if (Array.isArray(c.fonds)) c.fonds.push(null);
        }
        // supprimer un carnet : on le DEPLACE dans une corbeille, on ne l'efface pas.
        // Un carnet, c'est des heures de cours ; un dossier qui change de nom se
        // recupere a la main, un dossier efface ne se recupere pas.
        if (body.supprime) {
          const corbeille = path.join(NOTES_DIR, '.corbeille');
          try {
            fs.mkdirSync(corbeille, { recursive: true });
            fs.renameSync(path.join(NOTES_DIR, m[1]), path.join(corbeille, `${m[1]}-${Date.now()}`));
          } catch (e) { return send(res, 500, { error: String(e) }); }
          log(`carnet mis a la corbeille : ${m[1]}`);
          return send(res, 200, { ok: true, supprime: m[1] });
        }
        // dupliquer une page : le fichier est copie, et la copie se pose JUSTE APRES
        // l'originale — c'est la ou l'on veut la retrouver
        // inserer une page VIERGE juste apres une autre : c'est ce que demande le
        // « continuer sur une feuille neuve » du carnet. `ajoute` met a la fin, ce qui
        // renverrait a la page 147 d'un polycopie.
        if (body.insere && c.pages.includes(body.insere)) {
          const n = 'p' + String(c.pages.length + 1).padStart(3, '0');
          ecrit(path.join(NOTES_DIR, m[1], n + '.json'), { v: 1, papier: null, traits: [] });
          const i = c.pages.indexOf(body.insere);
          c.pages.splice(i + 1, 0, n);
          if (Array.isArray(c.ratios)) c.ratios.splice(i + 1, 0, 297 / 210);
          if (Array.isArray(c.fonds)) c.fonds.splice(i + 1, 0, null);   // vierge : aucun fond
          c.neuve = n;                      // le navigateur a besoin de savoir laquelle
        }
        if (body.duplique && c.pages.includes(body.duplique)) {
          const n = 'p' + String(c.pages.length + 1).padStart(3, '0');
          try {
            fs.copyFileSync(path.join(NOTES_DIR, m[1], body.duplique + '.json'),
              path.join(NOTES_DIR, m[1], n + '.json'));
          } catch (e) { return send(res, 500, { error: String(e) }); }
          const i = c.pages.indexOf(body.duplique);
          c.pages.splice(i + 1, 0, n);
          if (Array.isArray(c.ratios)) c.ratios.splice(i + 1, 0, c.ratios[i] || (297 / 210));
          // la copie montre le MEME fond que l'originale
          if (Array.isArray(c.fonds)) c.fonds.splice(i + 1, 0, c.fonds[i] === undefined ? null : c.fonds[i]);
        }
        if (body.retire && c.pages.length > 1) {
          const i = c.pages.indexOf(body.retire);
          if (i >= 0) {
            c.pages.splice(i, 1);                 // le fichier reste : rien ne se perd
            // et sa proportion avec elle, sinon toutes les pages suivantes d'un PDF
            // prendraient la hauteur de leur voisine — de meme pour son fond
            if (Array.isArray(c.ratios)) c.ratios.splice(i, 1);
            if (Array.isArray(c.fonds)) c.fonds.splice(i, 1);
          }
        }
        if (typeof body.titre === 'string' && body.titre.trim()) c.titre = body.titre.trim().slice(0, 80);
        if (typeof body.papier === 'string') c.papier = body.papier;
        if (typeof body.tranche === 'string') c.tranche = body.tranche;
        c.modifie = Date.now();
        const neuve = c.neuve;
        delete c.neuve;                     // une reponse, pas un etat a garder sur disque
        try { ecrit(path.join(NOTES_DIR, m[1], 'carnet.json'), c); }
        catch (e) { return send(res, 500, { error: String(e) }); }
        return send(res, 200, Object.assign({}, c, neuve ? { neuve } : {}));
      }
    }

    /**
     * Validation des propositions vocales : chaque proposition acceptée crée
     * UN NOUVEL agent Claude dans ASSET_01, lancé avec sa tâche individuelle.
     * Les refusées sont marquées. Un événement SSE `voice-sent` confirme l'envoi.
     */
    if (p === '/api/voice/validate') {
      const voiceId = String(body.voiceId || '');
      const accepted = Array.isArray(body.accepted) ? body.accepted : [];
      const refused = Array.isArray(body.refused) ? body.refused : [];
      const entry = VOICE_PROPOSALS.get(voiceId);
      if (!entry) return send(res, 404, { error: 'vocal inconnu' });
      // Marque les statuts
      for (const prop of entry.proposals) {
        if (accepted.includes(prop.id)) prop.status = 'accepted';
        else if (refused.includes(prop.id)) prop.status = 'refused';
      }
      const assetCwd = trouveCwdAsset();
      if (!assetCwd) return send(res, 400, { error: 'workspace ASSET_01 introuvable' });
      // Crée UN agent Claude PAR proposition acceptée, chacun avec sa tâche
      const agentsCrees = [];
      for (const prop of entry.proposals) {
        if (prop.status !== 'accepted') continue;
        const nomTache = prop.titre.slice(0, 30);
        const agent = makeAgent({
          name: `Vocal-${nomTache}`.slice(0, 40),
          cwd: assetCwd,
          engine: 'claude',
          model: 'opus',
        });
        agents.set(agent.id, agent);
        agent.start();
        agentsCrees.push({ id: agent.id, name: agent.name, titre: prop.titre });
        log(`+ agent ${agent.name} (${agent.id}) — créé pour la tâche vocale : ${prop.titre.slice(0, 60)}`);
        // Consigne individuelle pour cet agent
        const texte = `Tâche demandée par vocal (transcription : « ${entry.transcription.slice(0, 150)}… »).\n\nÀ faire dans ASSET_01 :\n${prop.titre}${prop.description ? '\n' + prop.description : ''}`;
        agent.enqueue({ text: texte, images: [] });
      }
      saveState();
      pushAgents();
      entry.status = 'sent';
      entry.sentTo = agentsCrees.map((a) => a.id);
      saveVoiceProposals();
      broadcast('voice-sent', {
        voiceId,
        sent: accepted,
        refused,
        agents: agentsCrees,
        count: agentsCrees.length,
      });
      return send(res, 200, { ok: true, sent: accepted, agents: agentsCrees });
    }

    if (p === '/api/prompt') {
      const images = saveImages(body.images).concat(keepPaths(body.paths));
      const list = targetsOf(body);
      if (!list.length) return send(res, 400, { error: 'aucun agent cible' });
      for (const a of list) a.enqueue({ text: body.text, images });
      return send(res, 200, { sent: list.map((a) => a.id), images });
    }

    const m = /^\/api\/agents\/([^/]+)\/(prompt|stop|start|restart|window|delete|interrupt)$/.exec(p);
    if (m) {
      const a = agents.get(m[1]);
      if (!a) return send(res, 404, { error: 'agent inconnu' });
      switch (m[2]) {
        case 'prompt':
          a.enqueue({ text: body.text, images: saveImages(body.images).concat(keepPaths(body.paths)) });
          return send(res, 200, a.toJSON());
        case 'stop':
          a.stop(false);
          a.emit('close', { reason: 'agent arrete' }); // ferme sa fenetre de suivi
          releaseSlot(a.id);
          return send(res, 200, a.toJSON());
        case 'interrupt':
          a.dropQueue();
          a.stop(true);
          a.emit('status', { status: 'stopped', note: 'interrompu depuis le telephone' });
          setTimeout(() => { a.stopping = false; a.start(); }, 800);
          return send(res, 200, a.toJSON());
        case 'start':
        case 'restart':
          a.stopping = false;
          if (a.proc) a.stop(true);
          setTimeout(() => { a.stopping = false; a.start(); }, 500);
          return send(res, 200, a.toJSON());
        case 'window':
          return send(res, 200, { opened: openViewerWindow(a) });
        case 'delete':
          a.stop(true);
          a.emit('close', { reason: 'agent supprime' });
          releaseSlot(a.id);
          agents.delete(a.id);
          saveState();
          pushAgents();
          return send(res, 200, { deleted: a.id });
      }
    }
  }

  return send(res, 404, { error: 'route inconnue' });
}

// ------------------------------------------------------------------ boot ----

function log(msg) { process.stdout.write(`[phone_director] ${msg}\n`); }

// --------------------------------------------- rechargement a chaud du code -

/**
 * Quand le code du skill change, le serveur se relance tout seul (le
 * superviseur de start.sh le rattrape). On attend qu'aucun agent ne travaille :
 * un rechargement au milieu d'un tour couperait la reponse en cours.
 */
function watchSources() {
  if (argv.includes('--no-watch')) return;
  let pending = false;
  let timer = null;

  const tryReload = () => {
    const busy = [...agents.values()].some((a) => a.status === 'busy' || a.queue.length);
    if (busy) return;                       // on repassera a la fin du tour
    log('code modifie — rechargement');
    for (const a of agents.values()) a.stop(true);
    /* SAUVEGARDE A LA TOUTE FIN, pas avant les `stop`. Une consigne envoyee pendant ces
       400 ms entre bien dans la file d'un agent — qu'on s'apprete a tuer : ecrite
       avant, elle n'y serait pas, et elle disparaissait avec le process. Ce qui est sur
       le disque au moment du `exit` est exactement ce que le serveur suivant reprendra. */
    setTimeout(() => { saveState(); process.exit(75); }, 400); // 75 = « relance-moi »
  };
  reloadCheck = () => { if (pending) tryReload(); };

  const onChange = () => {
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(tryReload, 600);
  };

  // `public/jeu` est surveille comme le reste : `fs.watch` n'est pas recursif, et sans
  // cette entree une correction du donjon ne relancait pas le serveur alors qu'une
  // correction d'`arcade.html` le faisait — deux comportements pour un meme geste.
  for (const d of [SKILL_DIR, path.join(SKILL_DIR, 'public'), path.join(SKILL_DIR, 'public', 'jeu'),
    path.join(SKILL_DIR, 'lib'), path.join(SKILL_DIR, 'bin')]) {
    try {
      fs.watch(d, { persistent: false }, (_e, f) => {
        if (f && /\.(js|html|py|json|sh)$/.test(f)) onChange();
      });
    } catch {}
  }
}
let reloadCheck = () => {};

function main() {
  const ip = lanIp();
  // L'hote annonce : le nom Tailscale s'il existe (stable, joignable de partout,
  // et resolu aussi bien a la maison qu'en 4G), l'IP du Wi-Fi sinon.
  const ts = tailscaleId();
  const host = ts ? ts.dns : ip;
  const listener = (req, res) => {
    let url;
    try { url = new URL(req.url, `http://x`); } catch { return send(res, 400, { error: 'url invalide' }); }
    handle(req, res, url).catch((err) => {
      try { send(res, 500, { error: String(err.message || err) }); } catch {}
    });
  };

  let server;
  let scheme;
  if (PLAIN_HTTP) {
    server = http.createServer(listener);
    scheme = 'http';
  } else {
    let real = tailscaleCert(ts);
    let key, cert;
    if (real) {
      ({ key, cert } = real);
      log(`certificat Let's Encrypt (tailscale) pour ${ts.dns} — plus d'alerte Safari`);
    } else {
      const self = ensureCert(ip, ts);
      ({ key, cert } = self);
      if (self.regenerated) log(`certificat auto-signe genere pour ${[ip, ts && ts.dns].filter(Boolean).join(', ')}`);
    }
    server = https.createServer({ key, cert }, listener);
    // Un Let's Encrypt vit 90 jours et le serveur peut tourner plus longtemps :
    // on redemande le certificat chaque jour et on le remplace a chaud, sans
    // couper les connexions en cours.
    if (real) setInterval(() => {
      const next = tailscaleCert(ts);
      if (next && !next.cert.equals(real.cert)) {
        try {
          server.setSecureContext({ key: next.key, cert: next.cert });
          real = next;
          log('certificat renouvele');
        } catch (e) { log(`renouvellement du certificat impossible : ${e.message}`); }
      }
    }, 24 * 3600 * 1000).unref();
    scheme = 'https';
  }

  // Node coupe une requete qui met plus de 5 minutes a ARRIVER (`requestTimeout`, 300 s
  // par defaut). C'est sans effet sur une consigne, mais un gros televersement — une
  // piece jointe de 300 Mo, une cartouche — passe l'essentiel de ce temps a monter : la
  // connexion mourait au milieu, et le telephone n'en disait rien d'autre que « transfert
  // interrompu ». Une heure, et le flux SSE n'en souffre pas (il est en GET, et un GET
  // n'a pas de corps a attendre).
  server.requestTimeout = 3600 * 1000;
  server.headersTimeout = 60 * 1000;   // les EN-TETES, elles, doivent arriver vite

  /* Restauration des agents connus. Le process n'est pas relance : un agent sans
     travail en cours dort jusqu'a la consigne suivante, et ne coute rien. CEUX QUI
     TRAVAILLAIENT, EUX, REPARTENT TOUT SEULS — c'est `reprendre`, appelee une fois le
     serveur en ecoute (plus bas). Avant, un rechargement a chaud les rendait
     disponibles et muets, la consigne en cours perdue : il fallait la retaper. */
  const aReprendre = [];
  for (const cfg of (readJson(STATE_FILE, {}).agents || [])) {
    const a = makeAgent(cfg);
    a.resumeNext = true;
    agents.set(a.id, a);
    if (cfg.pending && cfg.pending.length) aReprendre.push([a, cfg.pending]);
  }
  loadVoiceProposals();   // propositions vocales en attente (pour le panneau après reload)

  brancheShowdown(server);       // wss://<hote>:8787/api/ps → le simulateur, en local
  brancheVm(server);             // wss://<hote>:8787/vm/ws/… → le localhost de la VM
  branchePoly(server);           // wss://<hote>:8787/poly-api/… → le multijoueur de PolyTrack
  brancheReste(server);          // ... et on ferme ce dont personne n'a voulu

  server.listen(PORT, '0.0.0.0', () => {
    const url = `${scheme}://${host}:${PORT}/` + (TOKEN ? `?token=${TOKEN}` : '');
    PUBLIC_URL = url;
    fs.writeFileSync(SERVER_FILE, JSON.stringify({
      url, token: TOKEN, port: PORT, scheme, ip, host, pid: process.pid, cwd: DEFAULT_CWD, startedAt: nowIso(),
    }, null, 2));
    if (ts) log(`tailscale : joignable de partout sur ${ts.dns}`);
    else log(`tailscale absent ou deconnecte — acces limite au Wi-Fi local`);
    log(`claude : ${CLAUDE_BIN}`);
    assureProjetNotes();          // les carnets sont un projet : leur agent en depend
    for (const p of loadProjects()) {
      log(`projet ${path.basename(p.cwd)} [${p.color}] — skills : ${p.skills.join(', ') || 'aucun'}`);
    }
    if (!TOKEN) log(`acces libre (pas de token) pour qui est sur le Wi-Fi${ts ? ' ou sur ton tailnet' : ''} — utilise --token auto pour proteger`);
    log(ntfy.enabled
      ? `push telephone (app fermee) : abonne-toi au sujet ntfy « ${ntfy.topic} »`
      : 'push ntfy desactive');
    watchSources();
    /* ON REPREND APRES LE `listen`, pas avant : `reprendre` relance de vrais process et
       ecrit dans le flux, et un client qui se reconnecte pendant ce temps doit trouver
       un serveur qui repond. Un petit delai en plus pour laisser le telephone se
       rebrancher — sinon la ligne « reprise du tour interrompu » n'arrive qu'a la
       relecture de l'historique, et l'on croit que rien ne s'est passe. */
    if (aReprendre.length) {
      setTimeout(() => {
        for (const [a, pending] of aReprendre) {
          log(`${a.name} : reprise du tour interrompu (${pending.length})`);
          try { a.reprendre(pending); } catch (e) { log(`${a.name} : reprise impossible — ${e.message}`); }
        }
        saveState();
      }, 1500).unref();
    }
    if (agents.size) log(`${agents.size} agent(s) restaure(s) depuis l'etat precedent`);
    // L'emploi du temps Zeus se rafraichit tout seul : au demarrage (apres 20 s, le
    // temps que le reseau soit la) puis toutes les 3 h. L'ICS change a la derniere
    // minute, et le lien d'abonnement ne coute rien a relire.
    if (zeusConf()) {
      setTimeout(zeusRafraichit, 20000).unref();
      setInterval(zeusRafraichit, ZEUS_INTERVALLE).unref();
      log('emploi du temps Zeus : lien ICS detecte, rafraichissement automatique arme');
    }
    // L'URL ne bouge plus (pas de token) : inutile de reafficher un QR a chaque
    // demarrage. On ne le signale que si l'adresse a reellement change.
    const netFile = path.join(STATE_DIR, 'network.json');
    const prev = readJson(netFile, {}).url;
    process.stdout.write(`\n    ${url}\n\n`);
    if (prev && prev !== url) {
      log(`ATTENTION : l'adresse a change (avant : ${prev}).`);
      log(`Le telephone ne trouvera plus l'ancienne — refais "pd qr" et racceptes le certificat.`);
    } else if (!prev && scheme === 'https') {
      log(`Premier acces : Safari alerte sur le certificat — "Afficher les details" > "Visiter ce site".`);
    }
    fs.writeFileSync(netFile, JSON.stringify({ url, ip, port: PORT, at: nowIso() }, null, 2));
  });

  const bye = () => {
    log('arret des agents...');
    saveState();                 // le tour en cours part sur le disque AVANT les kills
    for (const a of agents.values()) a.stop(true);
    if (TMUX_BIN) tmux(['kill-server']); // ferme les fenetres de suivi
    setTimeout(() => process.exit(0), 300);
  };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}

// `require` depuis un script d'essai ne doit pas ouvrir le port ni restaurer les
// agents : seul un lancement direct demarre le serveur.
if (require.main === module) main();

module.exports = {
  Agent, OllamaAgent, makeAgent, agents, ntfy, OLLAMA_MODEL,
  ollamaToolCalls, ollamaSystemPrompt, ollamaSkillPrompt, skillsForCwd, VibeAgent,
  GeminiAgent,
};
