#!/usr/bin/env node
/**
 * L'EQUIPE DE NUIT — donner du travail aux agents quand personne ne regarde.
 *
 * La machine, elle, ne dort pas : ce VPS tourne depuis dix-huit jours sans qu'aucun
 * utilisateur soit connecte, et `pd.service` est `enabled` — la deconnexion d'Antoine
 * n'arrete rien du tout. Ce qui s'arrete la nuit, c'est la seule chose qu'un agent
 * Claude ne sait pas faire seul : recevoir une consigne. Un agent finit son tour et
 * attend, indefiniment.
 *
 * Ce script est donc le contremaitre. Toutes les quinze minutes (timer systemd), il
 * regarde s'il y a de la place, prend le prochain objectif LIBRE de
 * `OBJECTIFS-DONJON.md`, cree un agent, ECRIT SON NOM SUR LA LIGNE — la regle de prise
 * vaut pour lui comme pour les autres — et lui donne sa consigne.
 *
 *   node bin/nuit.js          un tour de contremaitre (ce que fait le timer)
 *   node bin/nuit.js etat     ce qu'il ferait, sans rien faire
 *   node bin/nuit.js essai    la plomberie de bout en bout (agent jetable)
 *   node bin/nuit.js on|off   l'interrupteur
 *
 * Reglages dans `~/.claude/phone_director/nuit.json` :
 *   on     l'interrupteur (false = le contremaitre ne fait rien)
 *   max    combien d'agents de ~/pd-cloud peuvent travailler EN MEME TEMPS. C'est le
 *          reglage qui compte : les agents tournent sur le jeton d'abonnement, dont les
 *          fenetres d'usage se vident. Trois agents toute la nuit, et la matinee
 *          d'Antoine est bloquee. Defaut : 1.
 *   debut  l'heure ou la nuit commence (22), fin l'heure ou elle finit (7). Le
 *          contremaitre ne prend rien en dehors : la journee appartient a Antoine, qui
 *          lance ses agents lui-meme.
 *   file   les numeros d'objectifs a prendre, DANS L'ORDRE. Vide = le premier LIBRE
 *          venu. La file existe parce que l'ordre de marche compte — 43 apres 42, 10
 *          apres 9 — et que ce choix-la n'est pas celui d'un script.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');
const { execFileSync } = require('child_process');

const DEPOT = path.resolve(__dirname, '..');
const FEUILLE = path.join(DEPOT, 'OBJECTIFS-DONJON.md');
const STATE_DIR = path.join(os.homedir(), '.claude', 'phone_director');
const CONF = path.join(STATE_DIR, 'nuit.json');
const LOCK = path.join(STATE_DIR, 'nuit.lock');
const JOURNAL = path.join(STATE_DIR, 'nuit.log');
const SERVEUR = path.join(STATE_DIR, 'server.json');

const DEFAUT = { on: true, max: 1, debut: 22, fin: 7, file: [] };

function conf() {
  let c = {};
  try { c = JSON.parse(fs.readFileSync(CONF, 'utf8')); } catch {}
  return Object.assign({}, DEFAUT, c);
}
function ecritConf(c) { fs.writeFileSync(CONF, JSON.stringify(c, null, 2) + '\n'); }

function dit(ligne) {
  const t = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const s = `[${t}] ${ligne}\n`;
  try { fs.appendFileSync(JOURNAL, s); } catch {}
  process.stdout.write(s);
}

/** L'heure est-elle dans la nuit ? La fenetre passe minuit, d'ou le `||`. */
function dansLaNuit(c, h) {
  if (c.debut === c.fin) return true;                 // 0/0 : tout le temps
  return c.debut < c.fin ? (h >= c.debut && h < c.fin) : (h >= c.debut || h < c.fin);
}

/* --------------------------------------------------------------- le serveur --- */

function appel(methode, route, corps) {
  const s = JSON.parse(fs.readFileSync(SERVEUR, 'utf8'));
  const mod = s.scheme === 'http' ? http : https;
  const data = corps ? JSON.stringify(corps) : null;
  return new Promise((ok, non) => {
    const req = mod.request({
      host: '127.0.0.1', port: s.port, path: route, method: methode,
      rejectUnauthorized: false,                      // certificat au nom .ts.net
      headers: data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {},
    }, (res) => {
      let t = '';
      res.on('data', (c) => { t += c; });
      res.on('end', () => {
        if (res.statusCode >= 300) return non(new Error(`${route} → ${res.statusCode} ${t.slice(0, 200)}`));
        try { ok(t ? JSON.parse(t) : {}); } catch (e) { non(e); }
      });
    });
    req.on('error', non);
    if (data) req.write(data);
    req.end();
  });
}

/* ---------------------------------------------------------------- la feuille --- */

const LIGNE = /^## (\d+) — (.+?)  ·  (COURT|LONG)  ·  (LIBRE|PRIS — .+|FAIT — .+)$/;

function objectifs() {
  const out = [];
  fs.readFileSync(FEUILLE, 'utf8').split('\n').forEach((l, i) => {
    const m = LIGNE.exec(l);
    if (m) out.push({ n: +m[1], titre: m[2], effort: m[3], etat: m[4], i });
  });
  return out;
}

/** Le prochain a prendre : la file d'abord, le premier LIBRE ensuite. */
function prochain(c, liste) {
  const libres = liste.filter((o) => o.etat === 'LIBRE');
  for (const n of c.file || []) {
    const o = libres.find((x) => x.n === n);
    if (o) return o;
  }
  return (c.file || []).length ? null : libres[0] || null;
}

/** Poser son nom sur la ligne, et ne commiter QUE cette ligne. */
function prend(o, nom) {
  const lignes = fs.readFileSync(FEUILLE, 'utf8').split('\n');
  const d = new Date();
  const q = (x) => String(x).padStart(2, '0');
  const quand = `${q(d.getDate())}/${q(d.getMonth() + 1)} ${q(d.getHours())}:${q(d.getMinutes())}`;
  lignes[o.i] = lignes[o.i].replace(/LIBRE$/, `PRIS — ${nom} ${quand} (nuit)`);
  fs.writeFileSync(FEUILLE, lignes.join('\n'));
  const git = (...a) => execFileSync('git', a, { cwd: DEPOT, stdio: 'pipe' });
  try {
    // `commit -- <chemin>` et non `add -A` : quatre agents travaillent peut-etre dans
    // le meme dossier, et leur travail en cours n'a rien a faire dans ce commit.
    git('commit', '-q', '-m', `Objectifs : ${nom} prend (${o.n}) — equipe de nuit`, '--', 'OBJECTIFS-DONJON.md');
    git('push', '-q', 'headmaster', 'main');
  } catch (e) { dit('git : ' + String(e.message || e).slice(0, 200)); }
}

/* --------------------------------------------------------------- la consigne --- */

function consigne(o) {
  return `Tu travailles la nuit, SEUL : personne ne peut te repondre avant demain matin.

Prends l'objectif ${o.n} — « ${o.titre} » — de OBJECTIFS-DONJON.md. Ta ligne est deja
marquee PRIS a ton nom, tu n'as pas a la reprendre.

1. Lis la section ${o.n} de OBJECTIFS-DONJON.md en entier, puis la fiche du domaine que
   la table de CLAUDE.md t'indique (docs/donjon.md, docs/duo.md...). Ne lis AUCUN gros
   fichier en entier : grep -n pour trouver, sed -n pour lire la fonction.
2. Ecris le code. Ce que la section appelle « fait quand » est ta recette.
3. Ajoute tes controles au banc concerne, lance les bancs, et mets a jour le nombre
   annonce dans CLAUDE.md s'il change.
4. Ecris la lecon dans la fiche du domaine (docs/...), pas dans CLAUDE.md.
5. Passe ta ligne a FAIT — <hash du commit>, commite, pousse.

SI TU ES BLOQUE par une question de conception — un choix qu'Antoine seul peut trancher,
pas une difficulte technique : n'invente pas. Ecris la question dans la section de
l'objectif, remets la ligne a LIBRE, commite, et arrete-toi la. Une nuit perdue vaut
mieux qu'un chantier a refaire.`;
}

/* ------------------------------------------------------------------ le tour --- */

async function tour(forPrint, essai) {
  const c = conf();
  const liste = objectifs();
  const h = new Date().getHours();
  const etat = { on: c.on, heure: h, nuit: dansLaNuit(c, h), max: c.max };

  const st = await appel('GET', '/api/state');
  const miens = (st.agents || []).filter((a) => a.cwd === DEPOT);
  const occupes = miens.filter((a) => a.status === 'busy' || a.status === 'awaiting');
  etat.occupes = occupes.map((a) => a.name);
  const o = prochain(c, liste);
  etat.prochain = o ? `${o.n} — ${o.titre}` : null;
  etat.libres = liste.filter((x) => x.etat === 'LIBRE').map((x) => x.n);

  if (forPrint) { console.log(JSON.stringify(etat, null, 2)); return; }
  /* L'ESSAI passe par le MEME chemin — creer l'agent, lui parler — mais sur un objectif
   * qui n'existe pas et avec une consigne d'une ligne, puis il efface l'agent. C'est la
   * seule facon de savoir que la plomberie marche sans attendre 22 h pour l'apprendre,
   * et sans engager un vrai chantier. */
  if (essai) {
    const a = await appel('POST', '/api/agents', { cwd: DEPOT });
    await appel('POST', `/api/agents/${a.id}/prompt`, {
      text: 'Essai du contremaitre de nuit : reponds exactement OK, il n y a rien a faire.',
    });
    dit(`essai : ${a.name} cree et prompte`);
    await new Promise((r) => setTimeout(r, 4000));
    const apres = await appel('GET', '/api/state');
    const v = (apres.agents || []).find((x) => x.id === a.id);
    dit(`essai : ${a.name} est ${v ? v.status : 'introuvable'} — on l'efface`);
    await appel('POST', `/api/agents/${a.id}/delete`, {});
    return;
  }
  if (!c.on) return;
  if (!etat.nuit) return;
  if (occupes.length >= c.max) return dit(`plein : ${occupes.length} agent(s) au travail (max ${c.max})`);
  if (!o) return dit('rien a prendre : aucun objectif LIBRE dans la file');

  const agent = await appel('POST', '/api/agents', { cwd: DEPOT });
  prend(o, agent.name);
  await appel('POST', `/api/agents/${agent.id}/prompt`, { text: consigne(o) });
  dit(`${agent.name} prend l'objectif ${o.n} — ${o.titre}`);
}

/* ------------------------------------------------------------------ l'entree --- */

const cmd = process.argv[2] || '';
if (cmd === 'on' || cmd === 'off') {
  const c = conf(); c.on = cmd === 'on'; ecritConf(c);
  dit('equipe de nuit : ' + (c.on ? 'ON' : 'OFF'));
  process.exit(0);
}
// Un verrou : le timer ne doit pas se doubler si un tour traine (creation d'agent, git).
try {
  const st = fs.statSync(LOCK);
  if (Date.now() - st.mtimeMs < 120000) process.exit(0);
} catch {}
try { fs.writeFileSync(LOCK, String(process.pid)); } catch {}

tour(cmd === 'etat', cmd === 'essai')
  .catch((e) => dit('erreur : ' + String(e.message || e).slice(0, 300)))
  .finally(() => { try { fs.unlinkSync(LOCK); } catch {} });
