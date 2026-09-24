#!/usr/bin/env node
/**
 * LES MOVESETS DE DONJON MYSTERE, tires de la feuille de calcul d'Antoine :
 * https://docs.google.com/spreadsheets/d/174eVFVjkIeMEB8dljkUpt42fvOuFKP2Ag80_m68jvRI
 *
 * Elle donne, pour les quarante-trois Pokemon jouables de Donjon Mystere, les attaques
 * apprises et LE NIVEAU auquel chaque stade d'evolution les apprend. C'est cette
 * progression-la qu'on veut : celle du jeu d'origine, et non les listes de Showdown, qui
 * sont celles des jeux principaux et n'ont pas le meme rythme.
 *
 * CE SCRIPT NE TOURNE PAS EN JEU. Il produit `lib/moveset-pmd.json`, qui est commite :
 * le serveur ne depend donc pas de Google, et la table se relit dans le depot. Le
 * relancer apres une modification de la feuille :
 *
 *   curl -sL "https://docs.google.com/spreadsheets/d/<id>/export?format=csv&gid=0" \
 *     -o /tmp/moves.csv && node bin/moveset-pmd.js /tmp/moves.csv
 *
 * TROIS CHOSES QUE LA FEUILLE NE DIT PAS et qu'il faut reconstituer :
 *
 *   1. OU COMMENCE UNE LIGNEE. Les noms en premiere colonne ne sont que des titres de
 *      section ; ce sont les colonnes « Stage 1/2/3 » qui portent le sens. Une lignee
 *      commence a une espece SANS PRE-EVOLUTION (`prevo` du dex de Showdown).
 *   2. CE QU'UN EVOLUE SAIT DEJA. La feuille ne donne au stade 2 que les coups appris
 *      APRES l'evolution : un Raichu n'y a qu'une ligne. Tout ce que le stade precedent
 *      avait appris lui est donc donne AU NIVEAU 1 — c'est ce qui se passe quand on
 *      evolue, on ne desapprend rien.
 *   3. LES COUPS SANS DEGATS SONT ECARTES. Le donjon n'a ni statuts ni protections :
 *      « Grognement » y serait un bouton qui ne fait rien. On garde la PROGRESSION (les
 *      niveaux), pas les coups qu'on ne saurait pas jouer.
 */
const fs = require('fs');
const path = require('path');

const CSV = process.argv[2] || '/tmp/moves.csv';
const DEX = process.env.PD_PS_DIR || path.join(process.env.HOME, 'showdown');
const dex = (f) => {
  const m = require(path.join(DEX, 'dist', 'data', f + '.js'));
  return m[Object.keys(m).find((k) => k !== 'default' && typeof m[k] === 'object')] || m.default || m;
};
const poke = dex('pokedex');
const moves = dex('moves');
const id = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const lignes = fs.readFileSync(CSV, 'utf8').split('\n');
let lignee = null;
const brut = {};                      // espece -> { moveId: niveau }
const rang = {};                      // espece -> son rang dans sa lignee
const chaines = [];                   // les lignees, en ordre

for (const l of lignes.slice(1)) {
  const c = l.replace(/\r$/, '').split(',').map((x) => (x || '').trim());
  const nom = c[0], coup = c[1];
  if (nom && poke[id(nom)]) {
    const p = poke[id(nom)];
    if (!p.prevo || !lignee || !lignee.includes(id(p.prevo))) {
      lignee = [id(nom)];
      chaines.push(lignee);
    } else if (!lignee.includes(id(nom))) {
      lignee.push(id(nom));
    }
  }
  if (!lignee || !coup) continue;
  const mid = id(coup);
  if (!moves[mid]) continue;
  for (let st = 0; st < 3; st++) {
    const niv = c[2 + st];
    if (!/^\d+$/.test(niv || '')) continue;
    const esp = lignee[st];
    if (!esp) continue;
    brut[esp] = brut[esp] || {};
    if (brut[esp][mid] === undefined) brut[esp][mid] = +niv;
    rang[esp] = st;
  }
}

/* CE QU'UN EVOLUE SAIT DEJA : tout ce que les stades precedents avaient appris, au
 * niveau 1. Sans ca, un Raichu n'aurait qu'une seule attaque — la feuille ne lui donne
 * que ce qu'il apprend APRES l'evolution. */
const table = {};
chaines.forEach((chaine) => {
  chaine.forEach((esp, st) => {
    const a = Object.assign({}, brut[esp] || {});
    for (let av = 0; av < st; av++) {
      Object.keys(brut[chaine[av]] || {}).forEach((mid) => {
        if (a[mid] === undefined) a[mid] = 1;
      });
    }
    const liste = Object.keys(a)
      .filter((mid) => (moves[mid].basePower || 0) >= 10)     // le donjon ne joue que les degats
      .map((mid) => ({ i: mid, n: a[mid] }))
      .sort((x, y) => x.n - y.n || x.i.localeCompare(y.i));
    if (liste.length) table[esp] = liste;
  });
});

/* L'ECHELLE, mesuree sur les especes de base de la feuille : a quel niveau tombe le
 * n-ieme coup offensif. C'est elle qu'on appliquera aux especes que la feuille ne
 * couvre pas — le rythme de Donjon Mystere, avec les attaques de chacun. */
const echelle = [];
chaines.map((c) => c[0]).forEach((k) => {
  (table[k] || []).forEach((x, i) => { (echelle[i] = echelle[i] || []).push(x.n); });
});
const medianes = echelle.map((l) => {
  l.sort((a, b) => a - b);
  return l[Math.floor(l.length / 2)];
});

const sortie = { source: 'docs.google.com/spreadsheets/d/174eVFVjkIeMEB8dljkUpt42fvOuFKP2Ag80_m68jvRI',
  echelle: medianes, table };
fs.writeFileSync(path.join(__dirname, '..', 'lib', 'moveset-pmd.json'),
  JSON.stringify(sortie, null, 1) + '\n');
console.log(Object.keys(table).length, 'especes ecrites |  echelle mesuree :', medianes.join(', '));
