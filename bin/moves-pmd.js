#!/usr/bin/env node
/* LES PUISSANCES D'ATTAQUE DE DONJON MYSTERE.
 *
 * Elles ne sont PAS celles des jeux principaux, et ce n'est pas un detail de reglage :
 * c'est une autre echelle. Charge vaut 6 et non 40, Lance-Flammes 18 et non 90,
 * Ultralaser 30 et non 150 ; le plus fort du jeu entier, Giga Impact, plafonne a 60.
 * La formule d'Explorers of Sky ADDITIONNE la puissance a l'attaque au lieu de les
 * multiplier — y verser les nombres de Showdown, c'est cinq fois trop, et c'est
 * exactement pourquoi on mourait au premier coup.
 *
 * On lit donc la table de la ROM, telle que la publie le wiki de la serie, et on la
 * fige dans `lib/moves-pmd.json`. Le jeu ne depend pas du reseau ; la table se relit
 * dans le depot.
 *
 *   node bin/moves-pmd.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');

const SOURCE = 'https://mysterydungeonwiki.com/wiki/Explorers_of_Sky:List_of_Moves';
const SORTIE = path.join(__dirname, '..', 'lib', 'moves-pmd.json');

/* LES PORTEES QUI FRAPPENT PLUSIEURS CASES. Notre moteur n'a qu'un drapeau — `z` —
 * pour « ca touche tous les voisins » ; les autres portees de Donjon Mystere (une
 * ligne, dix cases, en diagonale a travers un coin) n'ont pas d'equivalent ici et
 * retombent sur la cible unique. */
const ZONE = /^(All enemies within a 1-tile range|Enemies in the room|Enemies and allies in the room|Adjacent Pok)/;

const idDe = (nom) => String(nom || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function lis(url) {
  return new Promise((ok, non) => {
    https.get(url, { headers: { 'user-agent': 'Mozilla/5.0 (pd-cloud moves-pmd)' } }, (r) => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
        r.resume(); return lis(r.headers.location).then(ok, non);
      }
      if (r.statusCode !== 200) { r.resume(); return non(new Error('HTTP ' + r.statusCode)); }
      let s = ''; r.setEncoding('utf8');
      r.on('data', (c) => { s += c; }); r.on('end', () => ok(s));
    }).on('error', non);
  });
}

const nu = (c) => c.replace(/<[^>]+>/g, '').replace(/&#160;|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

(async () => {
  const html = await lis(SOURCE);
  const table = {};
  for (const ligne of html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || []) {
    const c = (ligne.match(/<t[hd][^>]*>[\s\S]*?<\/t[hd]>/g) || []).map(nu);
    // ID | anglais | japonais | (vide) | PP | portee | categorie | puissance | precision
    if (c.length < 8 || !/^\d+$/.test(c[0]) || !/^\d+$/.test(c[7])) continue;
    const p = +c[7];
    if (p <= 0) continue;                       // les capacites de statut n'ont pas de degats
    const id = idDe(c[1]);
    if (id) table[id] = ZONE.test(c[5]) ? { p, z: 1 } : { p };
  }
  const n = Object.keys(table).length;
  if (n < 200) throw new Error('seulement ' + n + ' attaques lues — la page a change de forme');

  const vals = Object.values(table).map((x) => x.p).sort((a, b) => a - b);
  fs.writeFileSync(SORTIE, JSON.stringify({
    source: SOURCE,
    jeu: 'Pokemon Mystery Dungeon: Explorers of Sky',
    // le rapport MEDIAN entre la puissance de Showdown et celle de Donjon Mystere, mesure
    // sur les 177 attaques a cible unique que les deux jeux partagent. C'est par lui que
    // `lib/moveset.js` convertit les attaques que Donjon Mystere ne connait pas.
    facteur: 5.5,
    table,
  }, null, 0) + '\n');
  console.log(n + ' attaques ecrites  |  puissance : min ' + vals[0] + ', mediane '
    + vals[vals.length >> 1] + ', max ' + vals[vals.length - 1]
    + '  |  a effet de zone : ' + Object.values(table).filter((x) => x.z).length);
})().catch((e) => { console.error(e.message); process.exit(1); });
