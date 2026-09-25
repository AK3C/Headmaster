/* LES ATTAQUES D'UNE ESPECE, AU RYTHME DE DONJON MYSTERE.
 *
 * Elles venaient de Showdown, c'est-a-dire des JEUX PRINCIPAUX, et ce rythme-la n'est
 * pas le notre : des especes qui apprennent tout au niveau 1, d'autres rien avant 40,
 * et un heros de donjon qui passe vingt etages avec Charge.
 *
 * La feuille d'Antoine donne le vrai rythme pour les quarante Pokemon jouables de
 * Donjon Mystere, stade d'evolution par stade d'evolution. `bin/moveset-pmd.js` la lit
 * une fois pour toutes et ecrit `lib/moveset-pmd.json` : le serveur ne depend pas de
 * Google, et la table se relit dans le depot.
 *
 * POUR LES AUTRES — mille quatre cents especes et formes —, on garde LEURS attaques
 * mais on leur donne L'ECHELLE de la feuille : la mediane, mesuree sur ses quatorze
 * especes de base, du niveau ou tombe leur n-ieme coup offensif. C'est ce qui donne a
 * chacune le meme souffle : quelque chose de neuf toutes les dix minutes de jeu, et la
 * derniere arme vers la cinquantaine.
 */
'use strict';
const path = require('path');

const ECHELLE = [1, 10, 19, 28, 36, 43, 49];
const PAS = 7;                       // le cran, une fois l'echelle epuisee
let TABLE = null;
let COUPS = null;

/* LA PUISSANCE EST CELLE DE DONJON MYSTERE, PAS CELLE DES JEUX PRINCIPAUX, et c'est
 * une autre echelle : 1 a 60 au lieu de 40 a 120. Charge vaut 6, Lance-Flammes 18,
 * Ultralaser 30 ; Giga Impact, le plus fort du jeu, plafonne a 60.
 *
 * Ce n'est pas cosmetique. La formule d'Explorers of Sky ADDITIONNE la puissance a
 * l'attaque (`(A + P) x 0,6`) au lieu de les multiplier : la puissance y pese donc
 * directement en points de degats, et y verser les nombres de Showdown revient a
 * frapper cinq fois trop fort — au niveau 5, ou un heros a une trentaine de PV, c'est
 * la mort au premier coup.
 *
 * `bin/moves-pmd.js` lit la table de la ROM et la fige dans `lib/moves-pmd.json`. Les
 * 376 attaques que Donjon Mystere ne connait pas — elles sont nees apres lui — sont
 * converties par le rapport MEDIAN mesure sur les 177 attaques a cible unique que les
 * deux jeux partagent. */
function coups() {
  if (COUPS) return COUPS;
  try { COUPS = require(path.join(__dirname, 'moves-pmd.json')); }
  catch (e) { COUPS = { facteur: 5.5, table: {} }; }
  return COUPS;
}

/**
 * La puissance d'une attaque a l'echelle de Donjon Mystere, ET SA PORTEE — les deux ne
 * se separent pas. Tranch'Herbe vaut 2 parce qu'il balaie dix cases, Seisme 5 parce
 * qu'il nettoie la salle : prendre leur puissance sans leur portee, c'est garder le
 * prix sans la marchandise, et c'est ce qu'on faisait.
 *
 * `pt` = la portee (voir `bin/moves-pmd.js`), `t` = elle touche aussi les allies,
 * `y` = le diviseur de degats quand le coup arrose plusieurs cases.
 */
/* LA PRECISION, QUI N'EXISTAIT NULLE PART. La fiche d'une attaque portait son type,
 * sa puissance, sa portee, son statut — et pas la moindre chance de rater : tout
 * touchait, toujours, des deux cotes. C'est d'abord un travail de TUYAU, et c'est ce
 * qui rend l'objectif moins trivial qu'il n'en a l'air — il faut faire voyager un champ
 * de plus depuis la table jusqu'a `a.moves`.
 *
 * LE PLANCHER EST A 70 %, et c'est l'attenuation qu'on se donne. Danse-Fleurs est a
 * 34 % dans la ROM : un tour sur trois qui part, dans un roguelike ou l'on n'a aucun
 * soin en dehors des baies, ne se paie pas comme dans un combat classique ou l'on peut
 * recommencer.
 */
var PR_PLANCHER = 70;

/** La chance de toucher, en pourcentage. */
function precision(mid, m) {
  const su = coups().table[mid];
  if (su && su.pr) return Math.max(PR_PLANCHER, su.pr);
  // Nee apres Donjon Mystere : c'est Showdown qui la donne, et chez eux `true` veut
  // dire « ne rate jamais » — un booleen la ou les autres ont un nombre.
  const a = m && m.accuracy;
  if (a === true || a === undefined || a === null) return 100;
  return Math.max(PR_PLANCHER, Math.min(100, Math.round(a)));
}

function puissance(mid, m) {
  const c = coups();
  const su = c.table[mid];
  if (su) {
    const f = { p: su.p, pt: su.pt || 1 };
    if (su.t) f.t = 1;
    if (su.y) f.y = su.y;
    return f;
  }
  // Nee apres Donjon Mystere : on la ramene a son echelle, et on ne lui prete pas de
  // portee qu'on ne connait pas — devant soi, sauf si Showdown la dit tous azimuts.
  const zone = /allAdjacent/.test(m.target || '');
  return {
    p: Math.max(1, Math.round(Math.min(m.basePower, 150) / (c.facteur || 5.5))),
    pt: zone ? 5 : 1,
    y: zone ? 2 : undefined,
  };
}

/** Le niveau du n-ieme coup (rang 0 = le premier). */
function echelon(rang) {
  if (!(rang >= 0)) return 1;
  return rang < ECHELLE.length ? ECHELLE[rang]
    : ECHELLE[ECHELLE.length - 1] + (rang - ECHELLE.length + 1) * PAS;
}

/** La table de la feuille, lue une fois. Absente, on ne s'en prive pas : on continue. */
function table() {
  if (TABLE) return TABLE;
  try { TABLE = require(path.join(__dirname, 'moveset-pmd.json')).table || {}; }
  catch (e) { TABLE = {}; }
  return TABLE;
}

/** L'identifiant Showdown d'un nom d'espece : « Mr. Mime » → `mrmime`. */
function idDe(nom) {
  return String(nom || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * CE QU'UNE ATTAQUE PEUT POSER. Le donjon ne garde QUATRE statuts sur la dizaine du
 * vrai jeu — brulure, poison, paralysie, confusion — et laisse dehors le gel et le
 * sommeil : le sommeil reste ce qu'il est ici (le piege soporifique et le dormeur), et
 * un gel qui fait perdre cinq tours d'affilee termine une descente a lui tout seul.
 *
 * Showdown range la meme idee a deux endroits, et il faut lire les deux : `status` pour
 * ce qui est l'effet PRINCIPAL, `secondary`/`secondaries` pour ce qui arrive parfois en
 * plus des degats. La confusion, elle, n'est pas un `status` mais un `volatileStatus` —
 * une attaque qui embrouille sans empoisonner n'aurait rien pose sans cette lecture.
 *
 * On ne rapporte PAS la chance de Showdown (10 %, 30 %, 100 %…) : la feuille demande un
 * taux unique et attenue, et il vit dans les regles (`DJ_STATUT_CHANCE`). Deux sources
 * pour un meme chiffre, c'est deux chiffres le jour ou l'on regle la difficulte.
 */
const STATUTS_PS = { brn: 'brulure', psn: 'poison', tox: 'poison', par: 'para' };

function statutDe(m) {
  if (!m) return '';
  if (m.status && STATUTS_PS[m.status]) return STATUTS_PS[m.status];
  const secs = m.secondaries || (m.secondary ? [m.secondary] : []);
  for (const sec of secs) {
    if (!sec) continue;
    if (sec.status && STATUTS_PS[sec.status]) return STATUTS_PS[sec.status];
    if (sec.volatileStatus === 'confusion') return 'confus';
  }
  if (m.volatileStatus === 'confusion') return 'confus';
  return '';
}

/**
 * `apprend('pikachu', noms, dex)` → `[{ i, m, t, c, p, pp, z, n }, …]`, du plus tot
 * au plus tard. `dex(fichier)` rend une table de Showdown, `noms.attaques` traduit.
 */
function apprend(id, noms, dex) {
  const moves = dex('moves');
  if (!moves) return [];
  const fiche = (mid, niveau) => {
    const m = moves[mid];
    if (!m || !m.basePower || m.basePower < 10 || !m.type) return null;
    const f = puissance(mid, m);
    const fiche = {
      i: mid, m: (noms && noms.attaques && noms.attaques[m.name]) || m.name, t: m.type,
      c: m.category === 'Physical' ? 'phy' : 'spe',
      p: f.p, pp: m.pp || 10, pt: f.pt, pr: precision(mid, m),
      n: Math.max(1, niveau),
    };
    if (f.t) fiche.tt = 1;                   // elle touche aussi les allies
    if (f.y) fiche.y = f.y;                  // elle partage ses degats
    const st = statutDe(m);
    if (st) fiche.s = st;                    // ce qu'elle peut poser : brulure, poison…
    return fiche;
  };

  // 1. LA FEUILLE, quand elle connait l'espece : ses niveaux a elle, tels quels.
  const dela = table()[id];
  if (dela && dela.length) {
    const out = dela.map((x) => fiche(x.i, x.n)).filter(Boolean);
    // A EGALITE DE NIVEAU, LA PUISSANCE. Un stade evolue herite de tout au niveau 1 —
    // Raichu connait ses cinq coups des sa naissance — et le jeu n'en garde que les
    // quatre DERNIERS (`djMovesDe`). Sans ce departage, le coup jete serait tire de
    // l'ordre alphabetique : Raichu perdrait Fatal-Foudre et garderait Vive-Attaque.
    if (out.length) return out.sort((a, b) => a.n - b.n || a.p - b.p);
  }

  // LES FORMES N'ONT PAS DE TABLE A ELLES. Showdown ne range le repertoire que sous
  // l'espece de base : Mega-Dracaufeu X, Arceus Insecte et les Gigamax — deux cent
  // soixante-onze entrees du dex — sortaient SANS UNE SEULE ATTAQUE, donc incapables
  // de se battre. On retombe sur le repertoire de leur espece mere. Le `.learnset` se
  // teste DES LE PREMIER TERME : Arceus Insecte a bien une entree chez eux, mais vide,
  // et un `||` qui ne regarde que l'entree s'y arrete sans jamais demander a la mere.
  const learn = dex('learnsets');
  const pokedex = dex('pokedex');
  const mere = pokedex && pokedex[id] && pokedex[id].baseSpecies;
  const e = (learn && learn[id] && learn[id].learnset ? learn[id] : null)
    || (mere && learn && learn[idDe(mere)]);
  if (!e || !e.learnset) return [];

  // 2. SINON : ses attaques a elle, l'echelle de la feuille. On garde l'ORDRE que
  //    Showdown leur donne — ce qu'une espece apprend en dernier reste en dernier —
  //    et on ne remplace que les niveaux.
  const brut = [];
  for (const mid of Object.keys(e.learnset)) {
    const m = moves[mid];
    if (!m || !m.basePower || m.basePower < 10 || !m.type) continue;
    let niveau = 0, gen = -1;
    (e.learnset[mid] || []).forEach((c) => {
      const g = /^(\d)L(\d+)$/.exec(c);
      if (!g) return;
      if (+g[1] > gen) { gen = +g[1]; niveau = +g[2] || 1; }
    });
    if (gen < 0) continue;
    brut.push({ mid, niveau: Math.max(1, niveau), p: m.basePower });
  }
  // a egalite de niveau — et Showdown en met beaucoup a 1 —, c'est la PUISSANCE qui
  // departage : on n'apprend pas Ultralaser avant Charge.
  brut.sort((a, b) => a.niveau - b.niveau || a.p - b.p);
  const out = brut.map((x, i) => fiche(x.mid, echelon(i))).filter(Boolean);
  if (out.length) return out.sort((a, b) => a.n - b.n);

  // 3. RIEN. Chrysacier n'apprend que Armure et Rempart : aucune attaque en montant de
  //    niveau, donc pas un seul bouton et un Pokemon qui ne peut pas se battre. On lui
  //    rend la plus faible de ses attaques APPRISES AUTREMENT (CT, oeuf), au niveau 1 —
  //    dans Donjon Mystere on tape toujours avec quelque chose.
  const secours = Object.keys(e.learnset)
    .filter((mid) => moves[mid] && moves[mid].basePower >= 10 && moves[mid].type)
    .sort((x, y) => moves[x].basePower - moves[y].basePower)[0];
  const f = secours && fiche(secours, 1);
  return f ? [f] : [];
}

module.exports = { ECHELLE, PAS, echelon, table, idDe, apprend, coups, puissance, precision };
