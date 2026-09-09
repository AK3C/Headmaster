#!/usr/bin/env node
// phone_director — fenetre de suivi d'un agent (une fenetre Ghostty par agent).
// Lit en continu ~/.claude/phone_director/runs/<agentId>/events.jsonl.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');

const agentId = process.argv[2];
if (!agentId) {
  process.stderr.write('usage: viewer.js <agentId>\n');
  process.exit(1);
}

const STATE_DIR = path.join(os.homedir(), '.claude', 'phone_director');
const LOG = path.join(STATE_DIR, 'runs', agentId, 'events.jsonl');

const C = {
  reset: '\x1b[0m', dim: '\x1b[2m', bold: '\x1b[1m',
  grey: '\x1b[38;5;245m', blue: '\x1b[38;5;75m', green: '\x1b[38;5;114m',
  yellow: '\x1b[38;5;179m', red: '\x1b[38;5;203m', magenta: '\x1b[38;5;176m',
  cyan: '\x1b[38;5;80m', white: '\x1b[38;5;253m',
};

function agentName() {
  try {
    const st = JSON.parse(fs.readFileSync(path.join(STATE_DIR, 'state.json'), 'utf8'));
    const a = (st.agents || []).find((x) => x.id === agentId);
    return a ? a.name : agentId;
  } catch { return agentId; }
}

const NAME = agentName();
process.stdout.write(`\x1b]0;${NAME}\x07`);
process.stdout.write(`${C.bold}${C.cyan}┌─ ${NAME} ${C.dim}(${agentId})${C.reset}\n`);
process.stdout.write(`${C.dim}└─ suivi en direct — [O]/[N] pour repondre a une demande d'autorisation${C.reset}\n\n`);

function hhmm(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function wrap(text, indent) {
  const width = Math.max(40, (process.stdout.columns || 100) - indent);
  const pad = ' '.repeat(indent);
  return String(text).split('\n').flatMap((line) => {
    const out = [];
    while (line.length > width) {
      let cut = line.lastIndexOf(' ', width);
      if (cut < width * 0.6) cut = width;
      out.push(line.slice(0, cut));
      line = line.slice(cut).trimStart();
    }
    out.push(line);
    return out;
  }).join('\n' + pad);
}

function render(ev) {
  const t = `${C.dim}${hhmm(ev.ts)}${C.reset} `;
  switch (ev.kind) {
    case 'prompt': {
      const imgs = (ev.images || []).length ? `\n${C.dim}   + ${ev.images.length} image(s)${C.reset}` : '';
      return `\n${t}${C.bold}${C.magenta}▌ TOI${C.reset}  ${C.white}${wrap(ev.text, 8)}${C.reset}${imgs}\n`;
    }
    case 'thinking':
      return `${t}${C.grey}· ${wrap(ev.text.slice(0, 400), 11)}${C.reset}\n`;
    case 'tool':
      return `${t}${C.blue}▸ ${C.bold}${ev.name}${C.reset}${C.blue}${ev.summary ? '  ' + wrap(ev.summary, 11) : ''}${C.reset}\n`;
    case 'tool_result':
      return `${t}${ev.ok ? C.dim : C.red}  ${ev.ok ? '↳' : '✗'} ${wrap(ev.preview || '', 13)}${C.reset}\n`;
    case 'text':
      return `${t}${C.green}◆ ${C.white}${wrap(ev.text, 11)}${C.reset}\n`;
    case 'result': {
      const secs = ev.durationMs ? ` ${(ev.durationMs / 1000).toFixed(1)}s` : '';
      const cost = typeof ev.costUsd === 'number' ? ` · $${ev.costUsd.toFixed(4)}` : '';
      return `${t}${ev.ok ? C.green : C.red}${ev.ok ? '✓ tour termine' : '✗ echec'}${secs}${cost}${C.reset}\n`;
    }
    case 'status':
      return `${t}${C.yellow}● ${ev.status}${ev.note ? ' — ' + ev.note : ''}${C.reset}\n`;
    case 'error':
      return `${t}${C.red}✗ ${wrap(ev.message, 11)}${C.reset}\n`;
    case 'stderr':
      return `${t}${C.dim}stderr: ${wrap(ev.text, 11)}${C.reset}\n`;
    case 'image':
      return `${t}${C.cyan}▣ graphe : ${C.bold}${ev.name}${C.reset}\n`;
    case 'permission': {
      if (ev.answered) {
        PENDING = null;
        return `${t}${ev.allowed ? C.green : C.red}${ev.allowed ? '✓ autorise' : '✗ refuse'} : ${ev.label}${C.reset}\n`;
      }
      PENDING = ev.pendingId;   // une demande deja en cours reste repondable ici
      const bar = '─'.repeat(Math.max(20, Math.min(70, (process.stdout.columns || 80) - 4)));
      return `\n${C.yellow}${C.bold}┌${bar}\n│ AUTORISATION DEMANDEE : ${ev.label}${C.reset}\n`
        + `${C.yellow}│${C.reset} ${C.dim}${wrap(ev.command || '', 2)}${C.reset}\n`
        + `${C.yellow}${C.bold}│ [O] autoriser    [N] refuser${C.reset}   ${C.dim}(ou depuis le telephone)${C.reset}\n`
        + `${C.yellow}${C.bold}└${bar}${C.reset}\n`;
    }
    case 'close':
      return `${t}${C.yellow}● ${ev.reason || 'fenetre fermee'}${C.reset}\n`;
    default:
      return '';
  }
}

let offset = 0;
let buf = '';
let live = false;      // le rattrapage initial ne doit pas declencher la fermeture
let PENDING = null;    // id de la demande d'autorisation en cours pour cet agent

function drain() {
  let stat;
  try { stat = fs.statSync(LOG); } catch { return; }
  if (stat.size < offset) { offset = 0; buf = ''; } // fichier tronque
  if (stat.size === offset) return;
  const fd = fs.openSync(LOG, 'r');
  const len = stat.size - offset;
  const chunk = Buffer.alloc(len);
  fs.readSync(fd, chunk, 0, len, offset);
  fs.closeSync(fd);
  offset = stat.size;
  buf += chunk.toString('utf8');
  let nl;
  while ((nl = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    let ev;
    try { ev = JSON.parse(line); } catch { continue; }
    try { process.stdout.write(render(ev)); } catch {}
    // L'agent a ete arrete ou supprime depuis le telephone : on ferme la fenetre.
    if (live && ev.kind === 'close') {
      setTimeout(() => process.exit(0), 900);
      return;
    }
  }
}

// --- repondre a une demande d'autorisation directement depuis cette fenetre ---

function answer(id, verdict) {
  let srv;
  try { srv = JSON.parse(fs.readFileSync(path.join(STATE_DIR, 'server.json'), 'utf8')); } catch {
    process.stdout.write(`${C.red}serveur injoignable${C.reset}\n`); return;
  }
  const mod = srv.scheme === 'http' ? http : https;
  const req = mod.request({
    host: '127.0.0.1', port: srv.port, path: `/api/permission/${id}/${verdict}`,
    method: 'POST', headers: { 'content-type': 'application/json', 'content-length': 2 },
    rejectUnauthorized: false,
  }, (res) => { res.resume(); });
  req.on('error', () => process.stdout.write(`${C.red}echec de la reponse${C.reset}\n`));
  req.end('{}');
  PENDING = null;
  process.stdout.write(`${C.dim}   → ${verdict === 'allow' ? 'autorise' : 'refuse'} depuis cette fenetre${C.reset}\n`);
}

drain();
live = true;
setInterval(drain, 250);

if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (key) => {
    if (key === '\u0003') process.exit(0);          // Ctrl-C
    if (!PENDING) return;
    const k = key.toLowerCase();
    if (k === 'o' || k === 'y') answer(PENDING, 'allow');
    else if (k === 'n') answer(PENDING, 'deny');
  });
}
process.stdin.resume();
