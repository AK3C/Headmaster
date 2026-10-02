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

/**
 * LE REPERTOIRE DE LA ROM, ET C'EST DESORMAIS LA PREMIERE SOURCE (2 octobre 2026).
 *
 * `moveset-pmd.json` etait une feuille ecrite a la main pour QUARANTE especes ; celle-ci
 * sort des fiches du wiki de la ROM (`bin/stats-pmd.js`) et en couvre CINQ CENT TRENTE,
 * avec les niveaux exacts du jeu. L'ecart n'est pas cosmetique : la feuille donnait a
 * Pikachu cinq coups (Vive-Attaque au 11, Tonnerre au 41), la ROM lui en donne treize —
 * Rugissement et Mimi-Queue des le debut, Cage-Eclair au 10, Tonnerre au 45. C'est ce
 * rythme-la qui fait le jeu : on apprend souvent, et rarement une arme.
 */
let ROM = null;
function romTable() {
  if (ROM) return ROM;
  try { ROM = require(path.join(__dirname, 'stats-pmd.json')).table || {}; }
  catch (e) { ROM = {}; }
  return ROM;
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
/* ================================= LES CRANS DE STATS ========================
 * LA MOITIE DU REPERTOIRE NE FAIT AUCUN DEGAT. Danse-Lames, Rugissement, Toile,
 * Grimace : elles ne tapent pas, elles changent les forces en presence — et elles
 * n'existaient tout simplement pas ici. Deux verrous les tenaient dehors, et il faut
 * les deux pour comprendre :
 *
 *   — `basePower < 10` les jetait toutes. Une attaque de statut vaut ZERO de puissance
 *     chez Showdown, donc elle n'entrait jamais dans le repertoire ;
 *   — et celles qui seraient passees auraient ete rangees en SPECIALES (`'phy' : 'spe'`
 *     n'a que deux branches), donc frappees comme les autres avec une puissance de zero.
 *
 * D'ou la troisieme valeur, `'sta'` : `djFrappe` s'en sert pour ne poser QUE l'effet.
 *
 * ON N'EN PREND QUE LES CRANS DE STATS, et sur CINQ stats — Attaque, Defense, Attaque
 * Spe, Defense Spe, Vitesse. La precision et l'esquive sont dehors : elles ont leur
 * propre objectif (12) et leur propre tirage, et les melanger ferait deux sources pour
 * un meme chiffre. Les cinquante effets exotiques — protection, substitut, copie —
 * restent dehors aussi : ils demandent chacun leur regle, pas un cran.
 */
const CRANS_OK = ['atk', 'def', 'spa', 'spd', 'spe'];
const CRAN_BORNE = 3;              // de −3 a +3, comme dans les regles

/**
 * CE QU'UNE ATTAQUE DE STATUT FAIT AUX CRANS, ou `null` si elle ne nous interesse pas.
 *
 * ON REFUSE LES SIGNES MELANGES. Une attaque qui monterait une stat en baissant une
 * autre demande une decision qu'on n'a pas a prendre ici — sur qui la lancer ? — et
 * c'est justement le signe qui nous dit ou elle va (voir `cranPortee`). Mieux vaut une
 * attaque de moins qu'une attaque qui buffe l'ennemi.
 */
function cransDe(m) {
  if (!m || !m.boosts) return null;
  const out = {};
  let signe = 0;
  for (const k of CRANS_OK) {
    const v = m.boosts[k];
    if (!v) continue;
    if (signe && Math.sign(v) !== signe) return null;
    signe = Math.sign(v);
    out[k] = Math.max(-CRAN_BORNE, Math.min(CRAN_BORNE, v));
  }
  return signe ? out : null;
}

/**
 * OU VA UNE ATTAQUE DE STATUT : c'est LE SIGNE qui le dit, pas le champ `target` de
 * Showdown. Un cran qui monte va sur SOI, un cran qui baisse sur l'en face — et de
 * cette facon-la il est impossible d'ecrire par megarde une Danse-Lames qui renforce
 * l'adversaire, ce que `target: 'allies'` (Grondement) aurait fait tout seul.
 *
 * Reste a savoir COMBIEN d'ennemis : la ou Showdown dit « tous les adjacents »
 * (Rugissement, Mimi-Queue), on prend les huit voisins ; sinon la case d'en face.
 */
function cranPortee(m, crans) {
  const monte = CRANS_OK.some((k) => crans[k] > 0);
  if (monte) return 9;                                        // DJ_P_MOI
  return /allAdjacent/.test((m && m.target) || '') ? 5 : 1;    // DJ_P_VOISINS : DJ_P_DEVANT
}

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
 * LE REPERTOIRE BRUT D'UNE ESPECE CHEZ SHOWDOWN, avec le repli sur l'espece MERE.
 *
 * Les formes n'ont pas de table a elles : Mega-Dracaufeu X, Arceus Insecte et les
 * Gigamax — deux cent soixante-onze entrees du dex — sortaient SANS UNE SEULE ATTAQUE,
 * donc incapables de se battre. Le `.learnset` se teste DES LE PREMIER TERME : Arceus
 * Insecte a bien une entree chez eux, mais VIDE, et un `||` qui ne regarde que l'entree
 * s'y arrete sans jamais demander a la mere.
 */
function litLearnset(id, dex) {
  const learn = dex('learnsets');
  const pokedex = dex('pokedex');
  const mere = pokedex && pokedex[id] && pokedex[id].baseSpecies;
  const e = (learn && learn[id] && learn[id].learnset ? learn[id] : null)
    || (mere && learn && learn[idDe(mere)]);
  return (e && e.learnset) || null;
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
    if (!m || !m.type) return null;
    /* LES ATTAQUES DE STATUT ENTRENT PAR ICI, et pas par la porte des autres : elles
     * n'ont AUCUNE puissance (`basePower` a zero), donc le filtre a dix les jetait
     * toutes, et `puissance()` leur aurait invente un point de degat en les ramenant a
     * l'echelle de Donjon Mystere. Leur puissance est zero, et c'est exact. */
    const cr = (m.category === 'Status') ? cransDe(m) : null;
    if (!cr && (!m.basePower || m.basePower < 10)) return null;
    const f = cr ? { p: 0, pt: cranPortee(m, cr) } : puissance(mid, m);
    const fiche = {
      i: mid, m: (noms && noms.attaques && noms.attaques[m.name]) || m.name, t: m.type,
      c: cr ? 'sta' : (m.category === 'Physical' ? 'phy' : 'spe'),
      p: f.p, pp: m.pp || 10, pt: f.pt, pr: precision(mid, m),
      n: Math.max(1, niveau),
    };
    if (cr) fiche.b = cr;                    // ce qu'elle bouge, et de combien de crans
    if (f.t) fiche.tt = 1;                   // elle touche aussi les allies
    if (f.y) fiche.y = f.y;                  // elle partage ses degats
    const st = statutDe(m);
    if (st) fiche.s = st;                    // ce qu'elle peut poser : brulure, poison…
    return fiche;
  };

  /* LES ATTAQUES DE STATUT ONT LEUR PROPRE ECHELLE, et il fallait qu'elles l'aient.
   * `ECHELLE` est la mediane, mesuree sur la feuille d'Antoine, du niveau ou tombe le
   * n-ieme coup OFFENSIF : les glisser dans cette file-la aurait repousse d'un cran
   * toutes les vraies armes de mille quatre cents especes — Pikachu aurait recu
   * Fatal-Foudre dix niveaux plus tard parce qu'il connait Rugissement.
   *
   * DEUX AU PLUS. Une plaque a QUATRE cases : a trois Danse-Lames et un Charge, il ne
   * reste plus rien pour frapper, et `djMovesDe` n'a aucun moyen de deviner lesquelles
   * jeter. Deux, c'est un cran qui monte et un cran qui baisse — de quoi jouer la
   * regle sans que le repertoire y passe.
   */
  const CRANS_MAX = 2;
  const statuts = (learnset) => {
    if (!learnset) return [];
    const brut = [];
    for (const mid of Object.keys(learnset)) {
      const m = moves[mid];
      if (!m || m.category !== 'Status' || !cransDe(m)) continue;
      let niveau = 0, gen = -1;
      (learnset[mid] || []).forEach((c) => {
        const g = /^(\d)L(\d+)$/.exec(c);
        if (!g) return;
        if (+g[1] > gen) { gen = +g[1]; niveau = +g[2] || 1; }
      });
      if (gen < 0) continue;
      brut.push({ mid, niveau: Math.max(1, niveau) });
    }
    brut.sort((a, b) => a.niveau - b.niveau || (a.mid < b.mid ? -1 : 1));
    return brut.slice(0, CRANS_MAX).map((x, i) => fiche(x.mid, echelon(i))).filter(Boolean);
  };

  /* 1. LA ROM, quand elle connait l'espece : ses attaques et SES niveaux, tels quels.
   *
   * Ce qu'elle donne et que notre moteur ne sait pas jouer est ecarte par `fiche()` —
   * une attaque de statut qui ne bouge aucun cran (Cage-Eclair, Rugissement de peur) n'a
   * rien a declencher chez nous. On ne les remplace PAS par autre chose : le repertoire
   * est celui de la ROM, moins ce qui n'existe pas ici, et c'est plus honnete qu'un
   * repertoire complete au jugé. */
  const rom = romTable()[id];
  if (rom && rom.ap && rom.ap.length) {
    const out = rom.ap.map((x) => fiche(x.i, x.n)).filter(Boolean);
    if (out.length) return out.sort((a, b) => a.n - b.n || a.p - b.p);
  }

  // 2. LA FEUILLE, quand elle connait l'espece : ses niveaux a elle, tels quels.
  const dela = table()[id];
  if (dela && dela.length) {
    /* LA FEUILLE NE LISTE QUE DES COUPS QUI FRAPPENT — c'est tout son objet : le rythme
     * des vraies armes, stade par stade. Les quarante especes jouables n'auraient donc
     * eu AUCUNE attaque de statut, et l'objectif serait reste invisible pour qui joue
     * un starter, c'est-a-dire pour tout le monde. On complete donc par leurs deux
     * attaques de statut, prises au learnset et posees sur leur echelle a elles ; la
     * feuille reste seule maitre de ce qui fait des degats. */
    const out = dela.map((x) => fiche(x.i, x.n)).filter(Boolean)
      .concat(statuts(litLearnset(id, dex)));
    // A EGALITE DE NIVEAU, LA PUISSANCE. Un stade evolue herite de tout au niveau 1 —
    // Raichu connait ses cinq coups des sa naissance — et le jeu n'en garde que les
    // quatre DERNIERS (`djMovesDe`). Sans ce departage, le coup jete serait tire de
    // l'ordre alphabetique : Raichu perdrait Fatal-Foudre et garderait Vive-Attaque.
    if (out.length) return out.sort((a, b) => a.n - b.n || a.p - b.p);
  }

  // LES FORMES N'ONT PAS DE TABLE A ELLES : `litLearnset` retombe sur leur espece mere.
  const appris = litLearnset(id, dex);
  if (!appris) return [];

  // 3. SINON : ses attaques a elle, l'echelle de la feuille. On garde l'ORDRE que
  //    Showdown leur donne — ce qu'une espece apprend en dernier reste en dernier —
  //    et on ne remplace que les niveaux.
  const brut = [];
  for (const mid of Object.keys(appris)) {
    const m = moves[mid];
    // les attaques de statut ne passent pas par cette file : elles ont leur echelle
    if (!m || !m.basePower || m.basePower < 10 || !m.type) continue;
    let niveau = 0, gen = -1;
    (appris[mid] || []).forEach((c) => {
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
  const frappe = brut.map((x, i) => fiche(x.mid, echelon(i))).filter(Boolean);
  const out = frappe.concat(statuts(appris));
  /* ON TESTE `frappe`, PAS `out` — et c'est exactement le piege que les crans viennent
   * de tendre. Chrysacier n'apprend QUE Armure et Rempart, deux attaques de statut :
   * depuis qu'elles entrent dans le repertoire, `out.length` est vrai, le secours du
   * point 3 ne partait plus, et Chrysacier descendait dans le donjon avec deux boutons
   * qui ne font aucun degat — incapable de tuer quoi que ce soit. Un Pokemon a toujours
   * de quoi FRAPPER ; les crans viennent en plus, jamais a la place. */
  if (frappe.length) return out.sort((a, b) => a.n - b.n || a.p - b.p);

  // 4. RIEN QUI FRAPPE. Chrysacier n'apprend que Armure et Rempart : aucune attaque
  //    OFFENSIVE en montant de niveau, donc pas un seul bouton qui fasse des degats. On
  //    lui rend la plus faible de ses attaques APPRISES AUTREMENT (CT, oeuf), au
  //    niveau 1 — dans Donjon Mystere on tape toujours avec quelque chose.
  const secours = Object.keys(appris)
    .filter((mid) => moves[mid] && moves[mid].basePower >= 10 && moves[mid].type)
    .sort((x, y) => moves[x].basePower - moves[y].basePower)[0];
  const f = secours && fiche(secours, 1);
  // ... et ses crans avec, s'il en a : c'est le seul bouton qu'on lui retire pas.
  return f ? [f].concat(out.filter((x) => x.c === 'sta')).sort((a, b) => a.n - b.n) : [];
}

module.exports = { ECHELLE, PAS, echelon, table, idDe, apprend, coups, puissance, precision };
