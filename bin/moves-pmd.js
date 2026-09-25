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

/* LES PORTEES, telles que la ROM les nomme. Elles ne sont pas decoratives : c'est la
 * PORTEE qui explique la puissance. Tranch'Herbe vaut 2 parce qu'il balaie dix cases,
 * Seisme 5 parce qu'il nettoie la salle entiere. Les prendre sans prendre la portee,
 * c'est garder le prix sans la marchandise.
 *
 * Et le NOM de la portee dit aussi QUI est touche : la ROM ecrit « Enemy in front »
 * mais « **Pokemon** within a 10 tile range » et « Enemies **and allies** in the room ».
 * C'est la, noir sur blanc, la regle du tir ami — un rayon s'arrete sur le premier
 * Pokemon de la ligne, allie compris, et c'est pour ca qu'on se place dans ces jeux.
 *
 * `p` = portee, `t` = touche tout le monde (allies compris), `y` = le diviseur de
 * degats de la formule quand un coup arrose plusieurs cases.
 */
const PORTEES = [
  [/^Enemy in front, cuts corners/,           { p: 2 }],
  [/^Enemy in front/,                         { p: 1 }],
  [/^Pok..?mon within a 10 tile range/,       { p: 3, t: 1 }],
  [/^Enemy within 2 tiles/,                   { p: 4 }],
  [/^Enemies and allies in the room/,         { p: 7, t: 1, y: 2 }],
  [/^Enemies in the room/,                    { p: 6, y: 2 }],
  [/^All enemies within a 1-tile range/,      { p: 5, y: 2 }],
  [/^Adjacent Pok/,                           { p: 5, t: 1, y: 2 }],
  [/^Facing tile and 2 flanking tiles/,       { p: 8, y: 2 }],
];
const porteeDe = (nom) => {
  for (const [re, v] of PORTEES) if (re.test(nom)) return v;
  return { p: 1 };                              // « User », « Special » : rien a viser
};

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
    // ID | anglais | japonais | (vide) | PP | portee | categorie | puissance |
    //   Acc.1 | Acc.2 | precision totale (M) | precision totale (F)
    if (c.length < 8 || !/^\d+$/.test(c[0]) || !/^\d+$/.test(c[7])) continue;
    const p = +c[7];
    if (p <= 0) continue;                       // les capacites de statut n'ont pas de degats
    const id = idDe(c[1]);
    if (!id) continue;
    const q = porteeDe(c[5]);
    /* LA PRECISION EST CELLE QU'ILS CALCULENT, pas une des deux brutes. La ROM garde
     * DEUX nombres par attaque (« Acc. 1 » et « Acc. 2 ») dont l'un depasse cent —
     * Acide est a 125 —, et c'est la colonne « Total Acc. (M) » qui en tire le vrai
     * pourcentage : 88 % pour Acide comme pour Vol-Vie. Prendre une brute aurait donne
     * des attaques qui ne ratent jamais et d'autres qui ratent deux fois trop. */
    const acc = /^([\d.]+)%/.exec(c[10] || '');
    table[id] = { p, pt: q.p };
    if (acc) table[id].pr = Math.max(1, Math.min(100, Math.round(+acc[1])));
    if (q.t) table[id].t = 1;
    if (q.y) table[id].y = q.y;
  }
  const n = Object.keys(table).length;
  if (n < 200) throw new Error('seulement ' + n + ' attaques lues — la page a change de forme');

  const vals = Object.values(table).map((x) => x.p).sort((a, b) => a - b);
  const parPortee = {};
  Object.values(table).forEach((x) => { parPortee[x.pt] = (parPortee[x.pt] || 0) + 1; });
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
    + vals[vals.length >> 1] + ', max ' + vals[vals.length - 1]);
  const prs = Object.values(table).map((x) => x.pr).filter((v) => v).sort((a, b) => a - b);
  console.log('precision : ' + prs.length + ' attaques la portent, de ' + prs[0]
    + ' % a ' + prs[prs.length - 1] + ' %, mediane ' + prs[prs.length >> 1] + ' %');
  console.log('portees (1 devant · 2 au coin · 3 ligne · 4 deux cases · 5 voisins · '
    + '6 salle · 7 salle+allies · 8 flancs) : '
    + Object.keys(parPortee).sort().map((k) => k + '→' + parPortee[k]).join('  ')
    + '  |  tir ami : ' + Object.values(table).filter((x) => x.t).length);
})().catch((e) => { console.error(e.message); process.exit(1); });
