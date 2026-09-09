#!/usr/bin/env node
// phone_director — hook PreToolUse.
//
// Intercepte les commandes sensibles (git push en tete) avant qu'elles ne partent,
// demande l'accord sur le telephone et attend la reponse. Tout le reste passe
// immediatement : le hook doit rester invisible sur les 99 % d'appels anodins.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');
const http = require('http');

const STATE_DIR = path.join(os.homedir(), '.claude', 'phone_director');
const SKILL_DIR = path.dirname(__dirname);          // le hook vit dans <skill>/bin/
const RULES_FILE = path.join(STATE_DIR, 'ask-rules.json');
const SERVER_FILE = path.join(STATE_DIR, 'server.json');

const ALLOW = (reason) => out('allow', reason);
const DENY = (reason) => out('deny', reason);
function out(permissionDecision, permissionDecisionReason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason },
  }));
  process.exit(0);
}

// Regles par defaut : ce qui sort du poste ou detruit des choses.
const DEFAULT_RULES = [
  { re: '\\bgit\\s+push\\b', label: 'git push' },
  { re: '\\bgit\\s+reset\\s+--hard\\b', label: 'git reset --hard' },
  { re: '\\bgit\\s+clean\\s+-[a-z]*f', label: 'git clean -f' },
  { re: '\\bgh\\s+pr\\s+(merge|create)\\b', label: 'pull request' },
  { re: '\\bgh\\s+release\\b', label: 'release GitHub' },
  { re: '\\bnpm\\s+publish\\b', label: 'npm publish' },
  { re: '\\brm\\s+-[a-z]*r[a-z]*f|\\brm\\s+-[a-z]*f[a-z]*r', label: 'rm -rf', ok: 'rm-chez-soi' },
  { re: '\\brender\\b.*\\bdeploy\\b|\\btrigger_deploy\\b', label: 'deploiement' },
];

function rules() {
  try { return JSON.parse(fs.readFileSync(RULES_FILE, 'utf8')).rules; } catch { return DEFAULT_RULES; }
}

/**
 * Le corps d'un heredoc n'est pas une commande : c'est du texte qu'on ecrit dans un
 * fichier. Un script qui contient la CHAINE « git push » (une donnee d'essai, un
 * message, un bout de documentation) se faisait intercepter comme s'il poussait.
 */
function stripHeredocs(text) {
  const lines = String(text).split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const m = /<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(lines[i]);
    if (!m) continue;
    const fin = m[2];
    while (++i < lines.length && lines[i].trim() !== fin) { /* le corps ne compte pas */ }
    if (i < lines.length) out.push(lines[i]);
  }
  return out.join('\n');
}

/**
 * Une occurrence ne compte que si elle est en POSITION DE COMMANDE : ce qui la precede,
 * depuis le dernier separateur (`;`, `&&`, `|`, un saut de ligne, une sous-commande),
 * ne doit contenir ni guillemet ni diese. Sans ca, `attend:'git push'` — une donnee
 * dans un script — declenchait la demande d'autorisation au meme titre qu'un vrai envoi,
 * et l'agent recevait un refus pour une commande qu'il n'avait jamais lancee.
 */
const SEP = /[;\n|&()`]|\$\(/g;
function estCommande(text, at) {
  SEP.lastIndex = 0;
  let debut = 0;
  let m;
  while ((m = SEP.exec(text)) && m.index < at) debut = m.index + m[0].length;
  const avant = text.slice(debut, at);
  return !/['"#]/.test(avant);
}

/**
 * Le contexte git de la demande, lu dans le depot au moment ou elle part.
 *
 * On ne demande PAS a l'agent de se justifier : il ecrirait un recit sur son propre
 * travail. Ces chiffres-la sont des faits — la branche visee, ce qu'elle emporte, et
 * si la commande reecrit l'historique. C'est ce qui permet de distinguer d'un coup
 * d'oeil un push sur sa propre branche d'un push sur `main`.
 *
 * Tout est borne et silencieux : un depot absent, un remote manquant ou une branche
 * sans amont rendent simplement moins de champs. Le hook doit rester invisible.
 */
function gitFiche(cwd, commande) {
  const git = (...a) => {
    try {
      return execFileSync('git', ['-C', cwd, ...a],
        { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch { return ''; }
  };
  if (!cwd || !git('rev-parse', '--is-inside-work-tree')) return null;

  const f = { force: /\s--force\b|\s-f\b|--force-with-lease/.test(commande) };

  // « git@github.com:hu-vi/ASSET_01.git » comme « https://github.com/hu-vi/ASSET_01 »
  const url = git('remote', 'get-url', 'origin');
  const m = url.match(/[:/]([^/:]+\/[^/]+?)(?:\.git)?$/);
  f.depot = m ? m[1] : (url || '');

  // la branche visee est celle nommee dans la commande, sinon la branche courante
  const arg = commande.match(/git\s+push\b[^\n;&|]*/);
  const mots = arg ? arg[0].split(/\s+/).slice(2).filter((w) => !w.startsWith('-')) : [];
  f.branche = mots[1] || git('rev-parse', '--abbrev-ref', 'HEAD');

  // ce que le push emporte : par rapport a l'etat connu du distant, sinon aux 5 derniers
  const base = git('rev-parse', '--verify', '--quiet', `origin/${f.branche}`)
    ? `origin/${f.branche}..HEAD` : '';
  f.commits = (base ? git('log', '--format=%s', '-n', '6', base) : git('log', '--format=%s', '-n', '3'))
    .split('\n').filter(Boolean);
  f.rattrape = !base;                     // pas d'amont : la branche est neuve
  const stat = base ? git('diff', '--shortstat', base) : '';
  f.diff = stat || '';
  return f;
}

/** La premiere regle qui touche une VRAIE commande, ou rien. */
/* ------------------------------------------------------------ le rm -rf ---
 *
 * `rm -rf` ne demandait rien de plus que sa presence, et c'etait trop bete : effacer
 * `node_modules` ou un dossier de build dans SON projet est un geste ordinaire, qu'on
 * fait dix fois par jour, et qui reclamait un accord a chaque fois. Ce qui merite une
 * question, c'est ce qui sort du projet.
 *
 * La regle : on autorise si TOUTES les cibles tombent **dans le workspace de l'agent**
 * ou **dans le dossier du skill**, sans etre l'un de ces dossiers eux-memes — effacer
 * son propre projet en entier reste une chose qu'on confirme. Tout le reste demande :
 * une adresse absolue ailleurs, un `..` qui sort, un `sudo`, une variable ou une etoile
 * qu'on ne peut pas resoudre sans executer la commande. **Dans le doute, on demande** :
 * c'est la seule facon d'ecrire un garde-fou qui ne se retourne pas contre celui qu'il
 * protege.
 */

/** Les separateurs qui terminent une commande : chaque morceau est une commande a part. */
function segments(texte) {
  return String(texte).split(/\n|;|&&|\|\||\||\(|\)/g).map((x) => x.trim()).filter(Boolean);
}

/** Les mots d'un segment, guillemets retires — sans jamais rien executer. */
function motsDe(seg) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(seg))) out.push(m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]));
  return out;
}

/** Ce qu'un `rm` va effacer, ou `null` si on ne peut pas le savoir sans l'executer. */
function ciblesRm(seg) {
  const mots = motsDe(seg);
  if (mots[0] === 'sudo') return null;              // en root, meme chez soi, on demande
  if (mots[0] !== 'rm') return [];                  // ce segment n'efface rien
  const cibles = [];
  for (const w of mots.slice(1)) {
    if (w === '--') continue;
    if (w.startsWith('-')) continue;                // une option, pas un chemin
    if (/[$`*?[\]{}~]/.test(w)) return null;         // variable, joker, tilde : indecidable
    cibles.push(w);
  }
  return cibles;
}

/**
 * Le `rm -rf` de cette commande reste-t-il chez lui ? Fonction pure : `cwd` est le
 * workspace de l'agent, `skill` le dossier de phone_director.
 */
function rmChezSoi(commande, cwd, skill) {
  if (!cwd) return false;                           // sans workspace, on ne sait rien
  let vu = 0;
  // Le dossier courant SUIT les `cd` : « cd /tmp && rm -rf node_modules » n'efface pas
  // dans le projet, et resoudre la cible sur le cwd de l'agent l'aurait laisse passer.
  let courant = cwd;
  for (const seg of segments(stripHeredocs(commande))) {
    const mots = motsDe(seg);
    if (mots[0] === 'cd') {
      const cible = mots[1];
      // `cd` tout court ramene a la maison, une variable ou un joker est indecidable
      if (!cible || /[$`*?[\]{}~]/.test(cible)) return false;
      courant = path.resolve(courant, cible);
      continue;
    }
    const cibles = ciblesRm(seg);
    if (cibles === null) return false;              // un seul segment indecidable suffit
    for (const c of cibles) {
      vu += 1;
      const abs = path.resolve(courant, c).replace(/\/+$/, '');
      const dedans = [cwd, skill].filter(Boolean).some((d) => {
        const b = String(d).replace(/\/+$/, '');
        return abs !== b && abs.startsWith(b + '/');   // DANS, et pas le dossier lui-meme
      });
      if (!dedans) return false;
    }
  }
  return vu > 0;
}

/** Les gardes qu'une regle peut nommer par son champ `ok` : elles ANNULENT la demande. */
const GARDES = {
  'rm-chez-soi': (commande, cwd) => rmChezSoi(commande, cwd, SKILL_DIR),
};

/**
 * Un dossier est-il DANS un autre ? Comparaison de chemins, pas de chaines : sans le
 * `/` final, « /home/ubuntu/pd » passerait pour un parent de « /home/ubuntu/pd-cloud ».
 */
function dansDossier(cwd, dir) {
  const a = String(cwd || '').replace(/\/+$/, '');
  const b = String(dir || '').replace(/\/+$/, '');
  return !!b && (a === b || a.startsWith(b + '/'));
}

/**
 * La premiere regle qui touche une VRAIE commande, ou rien.
 *
 * Une regle peut porter `sauf: ["<dossier>"]` : elle ne s'applique pas aux agents qui
 * travaillent la. C'est ainsi qu'un workspace est autorise a pousser sans rien demander
 * — par le DOSSIER, pas par la forme de la commande. La premiere version exemptait
 * `git push headmaster` par une regex : un simple `-q` glisse entre les deux mots la
 * faisait retomber dans la demande, et l'agent attendait neuf minutes pour rien.
 */
function hitOf(text, list, cwd) {
  const net = stripHeredocs(text);
  for (const r of (list || rules())) {
    if ((r.sauf || []).some((d) => dansDossier(cwd, d))) continue;
    let re;
    try { re = new RegExp(r.re, 'gi'); } catch { continue; }
    let m;
    while ((m = re.exec(net))) {
      if (estCommande(net, m.index)) {
        // la regle a touche une vraie commande — sauf si son garde dit que celle-ci
        // reste inoffensive (un `rm -rf` qui ne sort pas du projet, par exemple)
        if (r.ok && GARDES[r.ok] && GARDES[r.ok](text, cwd)) break;
        return r;
      }
      if (m.index === re.lastIndex) re.lastIndex++;   // une regle qui peut matcher a vide
    }
  }
  return null;
}

// lu comme module par le test : on n'attend stdin que lance en direct par le hook
if (require.main !== module) { module.exports = { hitOf, stripHeredocs, estCommande, dansDossier, ciblesRm, rmChezSoi, DEFAULT_RULES }; return; }

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let input;
  try { input = JSON.parse(raw); } catch { return ALLOW('entree illisible'); }

  const tool = input.tool_name || '';
  const ti = input.tool_input || {};
  const text = tool === 'Bash' ? String(ti.command || '') : '';
  if (!text) return ALLOW('');

  const hit = hitOf(text, null, input.cwd || '');
  if (!hit) return ALLOW('');

  // Commande sensible : on demande au telephone et on attend.
  let srv;
  try { srv = JSON.parse(fs.readFileSync(SERVER_FILE, 'utf8')); } catch {
    return DENY('phone_director n\'est pas joignable : demande a Antoine de valider a la main');
  }

  const body = JSON.stringify({
    sessionId: input.session_id || '',
    agentId: process.env.PHONE_DIRECTOR_AGENT_ID || '',
    agentName: process.env.PHONE_DIRECTOR_AGENT || '',
    tool, command: text, label: hit.label, cwd: input.cwd || '',
    // la fiche ne part QUE vers l'interface : `notify` cote serveur n'en tient pas
    // compte, la notification garde le nom de l'agent et le label, rien de plus.
    fiche: /\bgit\s+push\b/.test(text) ? gitFiche(input.cwd || '', text) : null,
  });

  const mod = srv.scheme === 'http' ? http : https;
  const req = mod.request({
    host: '127.0.0.1', port: srv.port, path: '/api/permission', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
    rejectUnauthorized: false,
    timeout: 0,
  }, (res) => {
    let data = '';
    res.setEncoding('utf8');
    res.on('data', (c) => { data += c; });
    res.on('end', () => {
      let d;
      try { d = JSON.parse(data); } catch { return DENY('reponse illisible du serveur'); }
      if (d.allow) return ALLOW(`autorise depuis le telephone (${hit.label})`);
      return DENY(d.reason || `refuse depuis le telephone (${hit.label}). N'insiste pas, demande autrement.`);
    });
  });
  req.on('error', () => DENY('phone_director injoignable : je ne peux pas valider ' + hit.label));
  req.write(body);
  req.end();
});
