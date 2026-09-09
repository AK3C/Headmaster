#!/usr/bin/env node
// phone_director — hook PostToolUse.
//
// Apres chaque commande, repere les graphes que CET agent vient de produire et les
// signale au serveur, qui les affiche dans le flux du telephone. Ne bloque jamais, ne
// repond rien : purement observateur.
//
// Un graphe n'est remonte que s'il porte la marque d'auteur `<image>.by` posee par
// `pd_chart.finish()` et qu'elle nomme cet agent. Sans cela le hook remontait tout ce
// qui trainait de frais dans le dossier : les images d'un autre agent, celles de
// `pd test`, et les memes une deuxieme fois apres un rechargement du serveur (qui perd
// la liste des graphes deja pousses). La marque est effacee des que le serveur a pris
// l'image : elle vaut pour un seul envoi, definitivement.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');

const STATE_DIR = path.join(os.homedir(), '.claude', 'phone_director');
const CHARTS_DIR = path.join(STATE_DIR, 'charts');
const SERVER_FILE = path.join(STATE_DIR, 'server.json');
const IMG = /\.(png|jpe?g|webp|gif)$/i;
const WINDOW_MS = 5 * 60 * 1000;   // on ne remonte pas plus loin que 5 minutes

const done = () => process.exit(0);

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let input = {};
  try { input = JSON.parse(raw); } catch {}

  const mine = process.env.PHONE_DIRECTOR_AGENT_ID || '';
  if (!mine) return done();          // hors agent (pd test, script a la main) : rien ne remonte

  let files;
  try {
    const now = Date.now();
    files = fs.readdirSync(CHARTS_DIR)
      .filter((f) => IMG.test(f))
      .map((f) => path.join(CHARTS_DIR, f))
      .filter((p) => {
        try {
          if (now - fs.statSync(p).mtimeMs >= WINDOW_MS) return false;
          return fs.readFileSync(p + '.by', 'utf8').trim() === mine;
        } catch { return false; }    // pas de marque, ou plus de marque : deja pousse
      });
  } catch { return done(); }
  if (!files.length) return done();

  // La marque tombe des que le serveur a repondu : l'image est prise, elle ne
  // reviendra pas au prochain appel d'outil ni apres un rechargement du serveur.
  const claim = () => {
    for (const f of files) { try { fs.unlinkSync(f + '.by'); } catch {} }
    done();
  };

  let srv;
  try { srv = JSON.parse(fs.readFileSync(SERVER_FILE, 'utf8')); } catch { return done(); }

  const body = JSON.stringify({
    sessionId: input.session_id || '',
    agentId: mine,
    files,
  });
  const mod = srv.scheme === 'http' ? http : https;
  const req = mod.request({
    host: '127.0.0.1', port: srv.port, path: '/api/chart', method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
    rejectUnauthorized: false,
  }, (res) => { res.resume(); res.on('end', claim); });
  req.on('error', done);            // serveur injoignable : la marque reste, on reessaiera
  req.write(body);
  req.end();
  setTimeout(done, 4000);
});
