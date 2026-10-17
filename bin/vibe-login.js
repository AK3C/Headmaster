#!/usr/bin/env node
/* CONNEXION « VIBE CODE » DU CLI MISTRAL, SANS NAVIGATEUR SUR LA MACHINE.
 *
 * Pourquoi : la cle posee dans `~/.vibe/.env` est une cle Studio ordinaire. Le
 * `/whoami` de la console la rend `plan_type: API, plan_name: FREE` — tout ce que
 * les agents mistral consomment tombe donc dans l'enveloppe « Included API usage »
 * (25,50 €/mois), pendant que l'enveloppe « Included Vibe Code usage » (255 €/mois)
 * reste a zero. Ce n'est pas le MODELE qui decide de l'enveloppe, c'est la CLE.
 *
 * Ce script rejoue le flux PKCE que `vibe` fait normalement en ouvrant un
 * navigateur (`vibe/setup/auth/browser_sign_in.py`) : il cree le processus, affiche
 * l'adresse — a ouvrir sur le telephone —, attend la connexion, echange le jeton
 * contre une cle, puis demande son plan au /whoami et l'ecrit a cote de l'etat du
 * serveur. La cle ne va JAMAIS dans le depot : il est prive mais pousse sur GitHub.
 *
 *   node bin/vibe-login.js          connexion complete
 *   node bin/vibe-login.js etat     dit quelle cle est en place et son plan
 */
'use strict';
const https = require('https');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CONSOLE = 'https://console.mistral.ai';
const API = `${CONSOLE}/api`;
const OUT = path.join(os.homedir(), '.claude', 'phone_director', 'vibe-code.json');
/* L'ESSAI EN COURS, SUR LE DISQUE. La fenetre de connexion dure cinq a dix minutes
 * et le verificateur PKCE ne vit qu'en memoire : si l'attente meurt entre-temps,
 * une connexion faite au telephone n'a plus personne pour l'echanger. Gardee ici,
 * elle se rattrape avec `node bin/vibe-login.js reprends`. */
const ESSAI = path.join(os.homedir(), '.claude', 'phone_director', 'vibe-code-essai.json');

function req(method, url, body, token) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = body ? JSON.stringify(body) : null;
    const r = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method,
      headers: {
        ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        'user-agent': 'phone-director/vibe-login',
      },
    }, (res) => {
      let buf = '';
      res.on('data', (c) => { buf += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(buf); } catch {}
        resolve({ status: res.statusCode, json, body: buf });
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Le plan tel que la console le voit. C'est la SEULE preuve que la bascule a eu
 * lieu : une cle Studio rend `API/FREE`, la cle de Vibe Code rend autre chose. */
async function whoami(key) {
  const r = await req('GET', `${API}/vibe/whoami`, null, key);
  return r.status === 200 ? r.json : null;
}

function lisible(w) {
  if (!w) return 'plan inconnu (whoami injoignable ou cle refusee)';
  const t = String(w.plan_type || '').toLowerCase();
  const enveloppe = t === 'api' ? 'enveloppe API (25,50 €)' : 'enveloppe VIBE CODE (255 €)';
  return `${w.plan_type}/${w.plan_name} → ${enveloppe}`;
}

async function etat() {
  const env = path.join(os.homedir(), '.vibe', '.env');
  let cleEnv = null;
  try { cleEnv = (fs.readFileSync(env, 'utf8').match(/^\s*MISTRAL_API_KEY\s*=\s*(\S+)/m) || [])[1] || null; } catch {}
  if (cleEnv) console.log(`~/.vibe/.env       : ${cleEnv.slice(0, 10)}… — ${lisible(await whoami(cleEnv))}`);
  else console.log('~/.vibe/.env       : aucune cle');
  let vc = null;
  try { vc = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
  if (vc && vc.key) console.log(`cle « vibe code »  : ${vc.key.slice(0, 10)}… — ${lisible(await whoami(vc.key))}`);
  else console.log('cle « vibe code »  : absente — lance `node bin/vibe-login.js`');
}

/* L'ATTENTE ET L'ECHANGE, A PART DE LA CREATION. C'est ce qui rend la reprise
 * possible : l'essai est deja sur le disque, on reprend a l'attente sans redemander
 * une adresse a la console — qui en profiterait pour rendre un 429. */
async function attendreEtEchanger({ process_id, poll_url, expires_at, verifier }) {
  const fin = new Date(expires_at);

  /* LE SONDAGE EST LIMITE PAR LA CONSOLE. A trois secondes d'intervalle elle rend des
   * 429, et compter un 429 comme une panne faisait abandonner l'attente au bout de
   * neuf secondes — bien avant que qui que ce soit ait eu le temps d'ouvrir l'adresse
   * sur son telephone. Un 429 n'est pas un echec, c'est « moins vite ». */
  let jeton = null;
  let echecs = 0;
  let pause = 5000;
  while (Date.now() < fin.getTime()) {
    await sleep(pause);
    const p = await req('GET', poll_url);
    if (p.status === 429) { pause = Math.min(pause * 2, 20000); continue; }
    if (p.status !== 200 || !p.json) {
      if (++echecs >= 5) throw new Error(`attente interrompue (${p.status})`);
      continue;
    }
    echecs = 0;
    pause = 5000;
    const s = p.json.status;
    if (s === 'completed') { jeton = p.json.exchange_token; break; }
    if (s === 'expired') throw new Error('connexion expiree — relance le script');
    if (s === 'denied') throw new Error('connexion refusee');
    if (s === 'error') throw new Error(p.json.message || 'erreur cote Mistral');
  }
  if (!jeton) throw new Error('delai depasse — relance le script');

  const ex = await req('POST', `${API}/vibe/sign-in/${process_id}/exchange`,
    { exchange_token: jeton, code_verifier: verifier });
  if (ex.status !== 200 || !ex.json || !ex.json.api_key) {
    throw new Error(`echange refuse (${ex.status}) ${ex.body.slice(0, 300)}`);
  }
  const key = ex.json.api_key;
  const w = await whoami(key);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ key, whoami: w, at: Date.now() }, null, 2));
  fs.chmodSync(OUT, 0o600);
  try { fs.unlinkSync(ESSAI); } catch {}

  console.log(`\nCle obtenue : ${key.slice(0, 10)}…`);
  console.log(`Plan        : ${lisible(w)}`);
  console.log(`Ecrite dans : ${OUT}`);
  console.log('\nRedemarre les agents « MISTRALE VIBE CODE » pour qu ils la prennent.\n');
}

async function login() {
  const verifier = crypto.randomBytes(64).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');

  const start = await req('POST', `${API}/vibe/sign-in`,
    { code_challenge: challenge, code_challenge_method: 'S256' });
  if (start.status !== 200 || !start.json) {
    throw new Error(`demarrage refuse (${start.status}) ${start.body.slice(0, 200)}`);
  }
  const { process_id, sign_in_url, poll_url, expires_at } = start.json;

  const essai = { process_id, poll_url, expires_at, verifier };
  fs.mkdirSync(path.dirname(ESSAI), { recursive: true });
  fs.writeFileSync(ESSAI, JSON.stringify({ ...essai, sign_in_url }, null, 2));
  fs.chmodSync(ESSAI, 0o600);

  console.log('\nOUVRE CETTE ADRESSE ET CONNECTE-TOI AVEC LE COMPTE QUI PORTE L ABONNEMENT :\n');
  console.log(`  ${sign_in_url}\n`);
  console.log(`(valable jusqu'a ${new Date(expires_at).toLocaleTimeString('fr-FR')} UTC+0 — j'attends ici)\n`);

  await attendreEtEchanger(essai);
}

/** Rattrape un essai en cours : l'adresse est deja ouverte quelque part. */
async function reprends() {
  let essai = null;
  try { essai = JSON.parse(fs.readFileSync(ESSAI, 'utf8')); } catch {}
  if (!essai || !essai.verifier) throw new Error('aucun essai en cours — lance `node bin/vibe-login.js`');
  if (essai.sign_in_url) console.log(`\nAdresse de l essai en cours :\n\n  ${essai.sign_in_url}\n`);
  await attendreEtEchanger(essai);
}

const quoi = process.argv[2];
(quoi === 'etat' ? etat() : quoi === 'reprends' ? reprends() : login())
  .catch((e) => { console.error(`\nEchec : ${e.message}\n`); process.exit(1); });
