#!/usr/bin/env node
'use strict';

/**
 * LIGHT WARS — le salon.
 *
 * UN SERVICE A PART, exactement pour la meme raison que `duo.service` : celui-ci ne sait
 * que servir un jeu de tir en realite augmentee et tenir le score d'une partie. Ni
 * agents, ni `/api/shell`, ni fichier hors `public/jeu/lw/` — c'est la condition pour
 * qu'il soit, lui, joignable de l'exterieur sans Tailscale. Le 8787 reste ferme.
 *
 * Il sert la page, les modeles de vision, et (a venir) l'arbitrage de la partie.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const RACINE = path.join(__dirname, '..', 'public', 'jeu', 'lw');

const val = (nom) => {
  const i = process.argv.indexOf(nom);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : '';
};

const PORT = Number(val('--port') || process.env.PD_LW_PORT || 8443);
const CERT = val('--cert') || process.env.PD_LW_CERT || '';
const CLE = val('--key') || process.env.PD_LW_KEY || '';
const HOTE = process.env.PD_LW_HOTE || '';
const BASE = '/lw';

/** Les modeles ne changent jamais : un an de cache, et le telephone ne les retelecharge
 *  pas a chaque partie (9 Mo). La PAGE, elle, part en `no-store` — la panne la plus
 *  trompeuse du salon duo etait un navigateur qui gardait un vieux HTML tout en
 *  recevant du JS neuf (voir docs/duo.md). */
const TYPES = {
  '.html': ['text/html; charset=utf-8', 'no-store'],
  '.js': ['text/javascript; charset=utf-8', 'no-store'],
  '.css': ['text/css; charset=utf-8', 'no-store'],
  '.json': ['application/json; charset=utf-8', 'public, max-age=31536000, immutable'],
  '.bin': ['application/octet-stream', 'public, max-age=31536000, immutable'],
  '.png': ['image/png', 'public, max-age=86400'],
  '.jpg': ['image/jpeg', 'public, max-age=86400'],
  '.webmanifest': ['application/manifest+json', 'no-store'],
};

function refus(res, code, texte) {
  res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(texte + '\n');
}

/** Un seul endroit decide quel fichier du disque une adresse designe, et il ne sort
 *  jamais de RACINE : un `..` glisse dans l'URL lirait le depot entier. */
function fichierDe(rel) {
  const propre = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  const abs = path.join(RACINE, propre);
  if (!abs.startsWith(RACINE)) return '';
  return abs;
}

function sert(res, abs) {
  let st;
  try { st = fs.statSync(abs); } catch { return refus(res, 404, 'inconnu'); }
  if (!st.isFile()) return refus(res, 404, 'inconnu');
  const [type, cache] = TYPES[path.extname(abs).toLowerCase()] || ['application/octet-stream', 'no-store'];
  res.writeHead(200, { 'content-type': type, 'cache-control': cache, 'content-length': st.size });
  fs.createReadStream(abs).pipe(res);
}

function demande(req, res) {
  const u = new URL(req.url, 'http://x');
  let p = u.pathname;
  if (p === '/' || p === BASE) p = BASE + '/';
  if (!p.startsWith(BASE + '/')) return refus(res, 404, 'inconnu');
  const rel = p.slice(BASE.length + 1) || 'essai.html';
  if (req.method !== 'GET' && req.method !== 'HEAD') return refus(res, 405, 'methode');
  const abs = fichierDe(rel.replace(/^v\//, 'vendor/'));
  if (!abs) return refus(res, 400, 'chemin');
  sert(res, abs);
}

function ecoute() {
  if (CERT && CLE) {
    try {
      return { s: https.createServer({ cert: fs.readFileSync(CERT), key: fs.readFileSync(CLE) }, demande), schema: 'https' };
    } catch (e) {
      process.stderr.write(`light wars : certificat illisible (${e.message}) — on repart en clair\n`);
    }
  }
  return { s: http.createServer(demande), schema: 'http' };
}

const { s, schema } = ecoute();
s.listen(PORT, () => {
  const hote = HOTE || 'localhost';
  const port = (schema === 'https' && PORT === 443) ? '' : ':' + PORT;
  process.stdout.write(`light wars : ${schema}://${hote}${port}${BASE}/\n`);
});
