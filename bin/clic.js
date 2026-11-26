#!/usr/bin/env node
'use strict';
/* ===================================================== CLIQUER POUR DE VRAI ===
 * Les quatre bancs navigateur CAPTURENT et MESURENT, aucun ne CLIQUE : ils chargent une
 * page, lisent des positions, rendent leur verdict. Or « le bouton n'est pas la » se
 * verifie en tapant dessus et en regardant ou l'on arrive — et une capture ne le dit
 * pas. C'est ce qui a manque trois fois de suite sur le bouton « quitter » du jeu a
 * deux : il existait, il marchait, et personne n'avait mesure qu'il faisait 75 px de
 * large dans un coin derriere un rappel de touches.
 *
 * Ce n'est pas un banc : c'est un OUTIL, a lancer a la main pendant qu'on travaille.
 *
 *   node bin/clic.js <url> '["expression", 1500, "autre expression", "png:/tmp/x.png"]'
 *
 * Une chaine est evaluee dans la page et son resultat affiche ; un NOMBRE est une
 * attente en millisecondes ; une chaine `png:<chemin>` PHOTOGRAPHIE la page a cet
 * instant precis — un `--screenshot` de chrome ne sait photographier qu'une adresse
 * qu'on vient d'ouvrir, jamais un ecran qu'il a fallu ATTEINDRE (un menu traverse, un
 * bouton tape). C'est par la qu'on tire l'icone d'un jeu de son propre plateau. Tout ce qu'on veut savoir se dit donc en JavaScript :
 *
 *   node bin/clic.js "http://127.0.0.1:8796/duo/xxx/?j=1" '[4000,
 *     "document.querySelector(\"#duoQuitte\").click(); \"clic\"", 1500,
 *     "document.querySelector(\"#djChoix\").classList.contains(\"on\")"]'
 *
 * Trois choses qui ne se devinent pas :
 *   — `/json/new` n'accepte que **PUT** depuis Chrome 111 ; en GET il rend une phrase
 *     d'erreur en texte brut, et `JSON.parse` meurt dessus ;
 *   — le navigateur veut `--no-sandbox` ici, sinon « Trace/breakpoint trap » ;
 *   — `WebSocket` est un GLOBAL de Node depuis la 22 : aucune dependance a installer.
 * =========================================================================== */

const { spawn, spawnSync } = require('child_process');
const http = require('http');
const fs = require('fs');

const PORT = +(process.env.PD_CLIC_PORT || 9223);

function navigateur() {
  if (process.env.PD_CHROME && fs.existsSync(process.env.PD_CHROME)) return process.env.PD_CHROME;
  for (const nom of ['chs', 'chrome-headless-shell', 'chromium', 'google-chrome']) {
    const r = spawnSync('which', [nom], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

const url = process.argv[2];
let etapes;
try { etapes = JSON.parse(process.argv[3] || '[]'); } catch (e) { etapes = null; }
if (!url || !Array.isArray(etapes)) {
  console.log('usage : node bin/clic.js <url> \'["expression", 1500, "expression"]\'');
  process.exit(2);
}
const nav = navigateur();
if (!nav) {
  console.log('(navigateur absent — voir bin/clic.js)');
  process.exit(0);
}

const dors = (ms) => new Promise((r) => setTimeout(r, ms));
const demande = (chemin, methode) => new Promise((res, rej) => {
  const r = http.request({ host: '127.0.0.1', port: PORT, path: chemin, method: methode }, (u) => {
    let t = '';
    u.on('data', (d) => { t += d; });
    u.on('end', () => { try { res(JSON.parse(t)); } catch (e) { rej(new Error(t.slice(0, 120))); } });
  });
  r.on('error', rej);
  r.end();
});

(async function () {
  const chrome = spawn(nav, ['--no-sandbox', '--headless', '--remote-debugging-port=' + PORT,
    '--force-prefers-reduced-motion',
    /* L'APP DE CETTE MACHINE EST EN HTTPS AVEC SON PROPRE CERTIFICAT : sans ce drapeau,
     * la page ne charge PAS et l'outil rend des `null` qu'on prend pour des boutons
     * manquants. C'est notre certificat et notre boucle locale, il n'y a rien a
     * verifier — et l'outil ne sert qu'a la main, sur cette machine. */
    '--ignore-certificate-errors',
    '--window-size=' + (process.env.PD_CLIC_TAILLE || '900,700'),
    /* DES DRAPEAUX EN PLUS, SEPARES PAR DES ESPACES (`PD_CLIC_FLAGS`). Ajoute pour une
     * raison qui revient : certaines choses ne se mesurent pas dans un navigateur
     * d'essai TANT QU'UNE POLITIQUE S'Y OPPOSE — un `AudioContext` reste `suspended`
     * sans geste de l'utilisateur, donc on ne peut prouver ni qu'on coupe le son ni
     * qu'on le rend (`--autoplay-policy=no-user-gesture-required`). */
    ...String(process.env.PD_CLIC_FLAGS || '').split(/\s+/).filter(Boolean),
    'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore'] });
  const fin = (code) => { try { chrome.kill(); } catch (e) {} process.exit(code); };
  try {
    for (let i = 0; i < 60; i++) {
      try { await demande('/json/version', 'GET'); break; } catch (e) { await dors(250); }
    }
    // PUT, et non GET : depuis Chrome 111 le GET rend une phrase d'erreur en texte brut.
    const cible = await demande('/json/new?' + encodeURIComponent(url), 'PUT');
    const ws = new WebSocket(cible.webSocketDebuggerUrl);
    let n = 0;
    const attend = new Map();
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (attend.has(d.id)) { attend.get(d.id)(d); attend.delete(d.id); }
    };
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    const envoie = (method, params) => new Promise((r) => {
      n++; attend.set(n, r); ws.send(JSON.stringify({ id: n, method, params }));
    });
    await envoie('Runtime.enable', {});
    await envoie('Page.enable', {});
    let rate = 0;
    for (const e of etapes) {
      if (typeof e === 'number') { await dors(e); continue; }
      if (typeof e === 'string' && e.startsWith('png:')) {
        const r = await envoie('Page.captureScreenshot', { format: 'png' });
        const b = r.result && r.result.data;
        if (b) { fs.writeFileSync(e.slice(4), Buffer.from(b, 'base64')); console.log('> ' + e); }
        else { console.log('> ' + e + '   ECHEC (rien rendu)'); rate++; }
        continue;
      }
      const r = await envoie('Runtime.evaluate',
        { expression: e, awaitPromise: true, returnByValue: true });
      const v = (r.result && r.result.result) || {};
      const faute = r.result && r.result.exceptionDetails;
      if (faute) rate++;
      console.log('> ' + e.replace(/\s+/g, ' ').slice(0, 64)
        + '  =>  ' + JSON.stringify('value' in v ? v.value : v)
        + (faute ? '   ECHEC ' + faute.text : ''));
    }
    ws.close();
    fin(rate ? 1 : 0);
  } catch (err) {
    console.log('pilote : ' + err.message);
    fin(1);
  }
}());
