'use strict';
/* ECHECS — LES REGLES, ET PAS UNE LIGNE DE DOM.
 *
 * Le jeu est coupe en deux comme le donjon : ce fichier calcule, `index.html` dessine.
 * C'est la seule facon de PROUVER les regles : un banc (`test/echecs.js`) rejoue ici les
 * positions de reference et compte les coups (perft), ce qu'aucune capture d'ecran ne
 * saura dire. Un roque qui traverse une case attaquee, une prise en passant oubliee, un
 * clouage ignore : ca ne se voit pas en jouant, ca se voit en comptant.
 *
 * LES LETTRES SONT CELLES DE LA FEN (`PNBRQK` blanc, minuscules noir) et la position
 * s'ecrit en FEN : on peut coller une position d'ailleurs dans le banc sans traduction.
 * LES COULEURS, elles, s'ecrivent EN ENTIER (`'blanc'` / `'noir'`) — la FEN appelle les
 * noirs `b`, et un `b` qui veut dire « blanc » dans un fichier et « black » dans l'autre
 * est une inversion qui attend son heure.
 *
 * LES CASES SONT NUMEROTEES DEPUIS a8 (0) JUSQU'A h1 (63), comme la FEN se lit. Donc un
 * pion blanc va vers les index qui DIMINUENT. Les deplacements sont calcules en
 * (rang, colonne) et jamais en + / - sur l'index : un cavalier en a1 qui saute de `-15`
 * reapparait de l'autre cote du plateau, et ce bug-la ne se voit qu'une fois sur vingt
 * parties.
 */

var EC_ADV = { blanc: 'noir', noir: 'blanc' };
var EC_DEPART = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/* [dr, dc]. Le cavalier et le roi SAUTENT, la dame/tour/fou GLISSENT. */
var EC_CAV = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
var EC_DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
var EC_LIGNE = [[-1, 0], [1, 0], [0, -1], [0, 1]];
var EC_TOUT = EC_DIAG.concat(EC_LIGNE);

/* LES QUATRE COINS, et le droit de roque qui meurt avec eux. Une seule table pour les
 * deux cas : la tour QUI PART (c.de) et la tour QU'ON PREND (c.vers). Le second se
 * oublie une fois sur deux — on roque alors avec une tour qui n'est plus la. */
var EC_COINS = { 0: ['noir', 'dame'], 7: ['noir', 'roi'], 56: ['blanc', 'dame'], 63: ['blanc', 'roi'] };

var EC_LETTRES = 'abcdefgh';
/* La notation est FRANCAISE : Roi, Dame, Tour, Fou, Cavalier. */
var EC_NOTE = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };

function ecCouleur(p) { return !p ? null : (p < 'a' ? 'blanc' : 'noir'); }
function ecRang(i) { return i >> 3; }
function ecCol(i) { return i & 7; }
function ecIdx(r, c) { return r * 8 + c; }
function ecDans(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
function ecNom(i) { return EC_LETTRES[ecCol(i)] + (8 - ecRang(i)); }
function ecCase(n) { return EC_LETTRES.indexOf(n[0]) + (8 - Number(n[1])) * 8; }
/* La piece du bon camp : `ecPiece('Q','noir')` rend `'q'`. */
function ecPiece(t, camp) { return camp === 'blanc' ? t.toUpperCase() : t.toLowerCase(); }

/* ------------------------------------------------------------------ positions */

function ecLitFen(fen) {
  var m = String(fen || EC_DEPART).trim().split(/\s+/);
  var plateau = new Array(64);
  for (var k = 0; k < 64; k++) plateau[k] = '';
  var i = 0;
  for (var j = 0; j < m[0].length; j++) {
    var c = m[0][j];
    if (c === '/') continue;
    if (c >= '1' && c <= '9') i += Number(c);
    else plateau[i++] = c;
  }
  var roq = m[2] || '-';
  return {
    plateau: plateau,
    trait: m[1] === 'b' ? 'noir' : 'blanc',
    roques: {
      blanc: { roi: roq.indexOf('K') >= 0, dame: roq.indexOf('Q') >= 0 },
      noir: { roi: roq.indexOf('k') >= 0, dame: roq.indexOf('q') >= 0 },
    },
    ep: m[3] && m[3] !== '-' ? ecCase(m[3]) : null,
    demi: m[4] ? Number(m[4]) : 0,
    coup: m[5] ? Number(m[5]) : 1,
  };
}

function ecVersFen(e) {
  var lignes = [];
  for (var r = 0; r < 8; r++) {
    var s = '', vide = 0;
    for (var c = 0; c < 8; c++) {
      var p = e.plateau[ecIdx(r, c)];
      if (!p) { vide++; continue; }
      if (vide) { s += vide; vide = 0; }
      s += p;
    }
    if (vide) s += vide;
    lignes.push(s);
  }
  var roq = (e.roques.blanc.roi ? 'K' : '') + (e.roques.blanc.dame ? 'Q' : '')
    + (e.roques.noir.roi ? 'k' : '') + (e.roques.noir.dame ? 'q' : '');
  return lignes.join('/') + ' ' + (e.trait === 'blanc' ? 'w' : 'b') + ' ' + (roq || '-')
    + ' ' + (e.ep == null ? '-' : ecNom(e.ep)) + ' ' + e.demi + ' ' + e.coup;
}

function ecDepart() { return ecLitFen(EC_DEPART); }

/* LA CLE D'UNE POSITION — pour la nulle par repetition. Elle porte le plateau, le trait,
 * les droits de roque ET la case de prise en passant : deux plateaux identiques ou l'un
 * permet une prise en passant ne sont PAS la meme position (regle FIDE).
 *
 * LES CASES VIDES S'ECRIVENT `.`, ET C'EST TOUTE L'HISTOIRE D'UN BUG (7 decembre 2026).
 * `plateau` porte une chaine VIDE pour une case vide, et `['', '', 'P'].join('')` rend
 * `'P'` : les vides s'evaporaient, et la clef ne gardait que la SUITE des pieces, sans
 * leurs cases. Deux positions qui se lisent dans le meme ordre avaient donc la meme
 * clef — un pion en a3 et un pion en b3 rendaient exactement la meme chaine. Mesure sur
 * 18 000 positions tirees au hasard : UNE CLEF SUR DIX mentait.
 *
 * Ce qu'Antoine voyait : « partie nulle par repetition » au troisieme coup d'une partie
 * neuve, sans qu'aucune position ne se soit repetee. C'est la panne la plus difficile a
 * soupconner qui soit — la regle etait juste, le compteur etait juste, et c'est ce qu'on
 * comptait qui etait faux.
 *
 * Un point a connaitre : la forme de la clef CHANGE avec cette correction. Les clefs
 * gardees dans le navigateur (`pd_echecs`) par une partie d'avant ne correspondront plus
 * aux neuves — sans consequence, la detection repart simplement de cette partie-la. */
function ecCle(e) {
  var r = e.roques, plat = '';
  for (var k = 0; k < 64; k++) plat += e.plateau[k] || '.';
  return plat + '|' + e.trait + '|'
    + (r.blanc.roi ? 'K' : '') + (r.blanc.dame ? 'Q' : '')
    + (r.noir.roi ? 'k' : '') + (r.noir.dame ? 'q' : '') + '|' + (e.ep == null ? '-' : e.ep);
}

/* ------------------------------------------------------- qui attaque quoi */

/* `par` ATTAQUE-T-IL la case `i` ? On remonte depuis la case plutot que de generer tous
 * les coups de l'adversaire : c'est appele a chaque coup teste, deux fois par roque. */
function ecAttaquee(plateau, i, par) {
  var r = ecRang(i), c = ecCol(i), k, rr, cc, p;
  /* LES PIONS. Un pion blanc mange vers les rangs qui diminuent : il attaque `i` depuis
   * `r + 1`. Le signe s'inverse une fois sur deux quand on l'ecrit de tete. */
  var dr = par === 'blanc' ? 1 : -1;
  var pion = ecPiece('P', par);
  for (k = -1; k <= 1; k += 2) {
    rr = r + dr; cc = c + k;
    if (ecDans(rr, cc) && plateau[ecIdx(rr, cc)] === pion) return true;
  }
  var cav = ecPiece('N', par);
  for (k = 0; k < EC_CAV.length; k++) {
    rr = r + EC_CAV[k][0]; cc = c + EC_CAV[k][1];
    if (ecDans(rr, cc) && plateau[ecIdx(rr, cc)] === cav) return true;
  }
  var roi = ecPiece('K', par);
  for (k = 0; k < EC_TOUT.length; k++) {
    rr = r + EC_TOUT[k][0]; cc = c + EC_TOUT[k][1];
    if (ecDans(rr, cc) && plateau[ecIdx(rr, cc)] === roi) return true;
  }
  for (k = 0; k < EC_TOUT.length; k++) {
    var diag = k < 4;
    rr = r; cc = c;
    for (;;) {
      rr += EC_TOUT[k][0]; cc += EC_TOUT[k][1];
      if (!ecDans(rr, cc)) break;
      p = plateau[ecIdx(rr, cc)];
      if (!p) continue;
      if (ecCouleur(p) === par) {
        var t = p.toUpperCase();
        if (t === 'Q' || (diag ? t === 'B' : t === 'R')) return true;
      }
      break;
    }
  }
  return false;
}

function ecRoi(plateau, camp) { return plateau.indexOf(ecPiece('K', camp)); }

function ecEnEchec(e, camp) {
  camp = camp || e.trait;
  var k = ecRoi(e.plateau, camp);
  return k >= 0 && ecAttaquee(e.plateau, k, EC_ADV[camp]);
}

/* ------------------------------------------------------------- les coups */

function ecCoup(de, vers, prise, extra) {
  var c = { de: de, vers: vers, prise: prise || null, promo: null, roque: null, ep: false, double: false };
  if (extra) for (var k in extra) c[k] = extra[k];
  return c;
}

/* UN COUP DE PION QUI ARRIVE AU BOUT EN FAIT QUATRE. On les genere tous les quatre :
 * c'est le joueur qui choisit, et une promotion forcee en dame perd des finales. */
function ecPosePion(out, de, vers, prise, promeut) {
  if (!promeut) { out.push(ecCoup(de, vers, prise)); return; }
  var choix = ['Q', 'R', 'B', 'N'];
  for (var k = 0; k < choix.length; k++) out.push(ecCoup(de, vers, prise, { promo: choix[k] }));
}

function ecPion(e, i, moi, out) {
  var dr = moi === 'blanc' ? -1 : 1;
  var r = ecRang(i), c = ecCol(i);
  var bout = moi === 'blanc' ? 0 : 7;
  var depart = moi === 'blanc' ? 6 : 1;
  if (ecDans(r + dr, c) && !e.plateau[ecIdx(r + dr, c)]) {
    ecPosePion(out, i, ecIdx(r + dr, c), null, r + dr === bout);
    if (r === depart && !e.plateau[ecIdx(r + 2 * dr, c)]) {
      out.push(ecCoup(i, ecIdx(r + 2 * dr, c), null, { double: true }));
    }
  }
  for (var k = -1; k <= 1; k += 2) {
    var rr = r + dr, cc = c + k;
    if (!ecDans(rr, cc)) continue;
    var j = ecIdx(rr, cc), cible = e.plateau[j];
    if (cible && ecCouleur(cible) !== moi) ecPosePion(out, i, j, cible, rr === bout);
    else if (!cible && e.ep === j) out.push(ecCoup(i, j, ecPiece('P', EC_ADV[moi]), { ep: true }));
  }
}

function ecSauts(e, i, moi, dirs, out) {
  var r = ecRang(i), c = ecCol(i);
  for (var k = 0; k < dirs.length; k++) {
    var rr = r + dirs[k][0], cc = c + dirs[k][1];
    if (!ecDans(rr, cc)) continue;
    var j = ecIdx(rr, cc), p = e.plateau[j];
    if (!p) out.push(ecCoup(i, j, null));
    else if (ecCouleur(p) !== moi) out.push(ecCoup(i, j, p));
  }
}

function ecGlisse(e, i, moi, dirs, out) {
  var r0 = ecRang(i), c0 = ecCol(i);
  for (var k = 0; k < dirs.length; k++) {
    var rr = r0, cc = c0;
    for (;;) {
      rr += dirs[k][0]; cc += dirs[k][1];
      if (!ecDans(rr, cc)) break;
      var j = ecIdx(rr, cc), p = e.plateau[j];
      if (!p) { out.push(ecCoup(i, j, null)); continue; }
      if (ecCouleur(p) !== moi) out.push(ecCoup(i, j, p));
      break;
    }
  }
}

/* LE ROQUE, ET SES TROIS CONDITIONS QU'ON OUBLIE. Les cases traversees doivent etre
 * VIDES, le roi ne doit pas etre en echec AU DEPART, et la case qu'il TRAVERSE ne doit
 * pas etre attaquee. La case d'ARRIVEE, elle, est controlee par le filtre general — tout
 * coup qui laisse son roi en echec est jete. */
function ecRoques(e, moi, out) {
  var dr = e.roques[moi];
  if (!dr || (!dr.roi && !dr.dame)) return;
  var roiCase = moi === 'blanc' ? 60 : 4;
  if (e.plateau[roiCase] !== ecPiece('K', moi)) return;
  var adv = EC_ADV[moi], tour = ecPiece('R', moi);
  if (ecAttaquee(e.plateau, roiCase, adv)) return;
  if (dr.roi && !e.plateau[roiCase + 1] && !e.plateau[roiCase + 2]
      && e.plateau[roiCase + 3] === tour && !ecAttaquee(e.plateau, roiCase + 1, adv)) {
    out.push(ecCoup(roiCase, roiCase + 2, null, { roque: 'roi' }));
  }
  if (dr.dame && !e.plateau[roiCase - 1] && !e.plateau[roiCase - 2] && !e.plateau[roiCase - 3]
      && e.plateau[roiCase - 4] === tour && !ecAttaquee(e.plateau, roiCase - 1, adv)) {
    out.push(ecCoup(roiCase, roiCase - 2, null, { roque: 'dame' }));
  }
}

/* Les coups SANS le filtre d'echec — personne n'appelle ca de l'exterieur. */
function ecPseudo(e, moi) {
  moi = moi || e.trait;
  var out = [];
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (!p || ecCouleur(p) !== moi) continue;
    var t = p.toUpperCase();
    if (t === 'P') ecPion(e, i, moi, out);
    else if (t === 'N') ecSauts(e, i, moi, EC_CAV, out);
    else if (t === 'K') ecSauts(e, i, moi, EC_TOUT, out);
    else ecGlisse(e, i, moi, t === 'B' ? EC_DIAG : t === 'R' ? EC_LIGNE : EC_TOUT, out);
  }
  ecRoques(e, moi, out);
  return out;
}

/* JOUER REND UNE NOUVELLE POSITION, l'ancienne n'est pas touchee : c'est ce qui rend
 * « annuler » gratuit (on garde la pile) et le filtre d'echec sans effet de bord. */
function ecJoue(e, c) {
  var n = {
    plateau: e.plateau.slice(),
    trait: EC_ADV[e.trait],
    roques: {
      blanc: { roi: e.roques.blanc.roi, dame: e.roques.blanc.dame },
      noir: { roi: e.roques.noir.roi, dame: e.roques.noir.dame },
    },
    ep: null,
    demi: e.demi + 1,
    coup: e.coup + (e.trait === 'noir' ? 1 : 0),
  };
  var p = e.plateau[c.de], moi = ecCouleur(p), t = p ? p.toUpperCase() : '';
  n.plateau[c.de] = '';
  n.plateau[c.vers] = c.promo ? ecPiece(c.promo, moi) : p;
  /* LA PRISE EN PASSANT NE MANGE PAS LA CASE OU L'ON ARRIVE : le pion pris est a COTE,
   * sur le rang de depart du mangeur. */
  if (c.ep) n.plateau[ecIdx(ecRang(c.de), ecCol(c.vers))] = '';
  if (c.roque) {
    var tr = ecPiece('R', moi);
    if (c.roque === 'roi') { n.plateau[c.de + 3] = ''; n.plateau[c.de + 1] = tr; }
    else { n.plateau[c.de - 4] = ''; n.plateau[c.de - 1] = tr; }
  }
  if (c.double) n.ep = ecIdx((ecRang(c.de) + ecRang(c.vers)) / 2, ecCol(c.de));
  if (t === 'P' || c.prise) n.demi = 0;
  if (t === 'K') n.roques[moi] = { roi: false, dame: false };
  var perd = EC_COINS[c.de] || null;
  if (perd) n.roques[perd[0]][perd[1]] = false;
  perd = EC_COINS[c.vers] || null;
  if (perd) n.roques[perd[0]][perd[1]] = false;
  return n;
}

/* LES COUPS LEGAUX — c'est la seule liste que l'interface a le droit de lire. */
function ecCoups(e, moi) {
  moi = moi || e.trait;
  var out = [], pseudo = ecPseudo(e, moi);
  for (var k = 0; k < pseudo.length; k++) {
    if (!ecEnEchec(ecJoue(e, pseudo[k]), moi)) out.push(pseudo[k]);
  }
  return out;
}

/* CE QUE L'INTERFACE DEMANDE QUAND ON TAPE UNE PIECE : ses destinations, a elle. */
function ecCoupsDe(e, de) {
  var tous = ecCoups(e), out = [];
  for (var k = 0; k < tous.length; k++) if (tous[k].de === de) out.push(tous[k]);
  return out;
}

/* ------------------------------------------------------------- l'issue */

function ecRepetition(cles) {
  if (!cles || !cles.length) return false;
  var der = cles[cles.length - 1], n = 0;
  for (var k = 0; k < cles.length; k++) if (cles[k] === der) n++;
  return n >= 3;
}

/* MATERIEL MORT : roi seul contre roi seul, ou roi + un fou / un cavalier, ou fou contre
 * fou de MEME couleur de case. On ne va pas plus loin — au-dela, c'est de la technique de
 * finale, pas une regle d'arret. */
function ecMaterielPauvre(plateau) {
  var petits = [], k, p;
  for (k = 0; k < 64; k++) {
    p = plateau[k];
    if (!p) continue;
    var t = p.toUpperCase();
    if (t === 'K') continue;
    if (t === 'B' || t === 'N') petits.push({ t: t, c: ecCouleur(p), noire: (ecRang(k) + ecCol(k)) % 2 === 1 });
    else return false;
  }
  if (petits.length <= 1) return true;
  if (petits.length === 2 && petits[0].t === 'B' && petits[1].t === 'B'
      && petits[0].c !== petits[1].c && petits[0].noire === petits[1].noire) return true;
  return false;
}

function ecIssue(e, cles) {
  if (!ecCoups(e).length) return ecEnEchec(e) ? 'mat' : 'pat';
  if (e.demi >= 100) return 'nulle-50';
  if (ecRepetition(cles)) return 'nulle-repetition';
  if (ecMaterielPauvre(e.plateau)) return 'nulle-materiel';
  return 'jeu';
}

/* ------------------------------------------------------- la notation */

/* NOTATION FRANCAISE, avec la desambiguisation qu'on oublie : deux cavaliers qui vont
 * sur la meme case s'ecrivent `Cbd2` / `Cfd2`, et a defaut par le rang. */
function ecNotation(e, c) {
  if (c.roque) return c.roque === 'roi' ? '0-0' : '0-0-0';
  var p = e.plateau[c.de], t = p.toUpperCase(), s;
  if (t === 'P') {
    s = c.prise ? EC_LETTRES[ecCol(c.de)] + 'x' + ecNom(c.vers) : ecNom(c.vers);
    if (c.promo) s += '=' + EC_NOTE[c.promo];
  } else {
    var tous = ecCoups(e), autres = [];
    for (var k = 0; k < tous.length; k++) {
      if (tous[k].vers === c.vers && tous[k].de !== c.de && e.plateau[tous[k].de] === p) autres.push(tous[k]);
    }
    var d = '';
    if (autres.length) {
      var memeCol = false, memeRang = false;
      for (var j = 0; j < autres.length; j++) {
        if (ecCol(autres[j].de) === ecCol(c.de)) memeCol = true;
        if (ecRang(autres[j].de) === ecRang(c.de)) memeRang = true;
      }
      if (!memeCol) d = EC_LETTRES[ecCol(c.de)];
      else if (!memeRang) d = String(8 - ecRang(c.de));
      else d = ecNom(c.de);
    }
    s = EC_NOTE[t] + d + (c.prise ? 'x' : '') + ecNom(c.vers);
  }
  var apres = ecJoue(e, c);
  if (ecEnEchec(apres)) s += ecCoups(apres).length ? '+' : '#';
  return s;
}

if (typeof module === 'object' && module.exports) {
  module.exports = {
    EC_DEPART: EC_DEPART, ecDepart: ecDepart, ecLitFen: ecLitFen, ecVersFen: ecVersFen,
    ecCle: ecCle, ecCouleur: ecCouleur, ecNom: ecNom, ecCase: ecCase, ecPiece: ecPiece,
    ecRang: ecRang, ecCol: ecCol, ecIdx: ecIdx, ecAttaquee: ecAttaquee, ecEnEchec: ecEnEchec,
    ecPseudo: ecPseudo, ecCoups: ecCoups, ecCoupsDe: ecCoupsDe, ecJoue: ecJoue,
    ecIssue: ecIssue, ecRepetition: ecRepetition, ecMaterielPauvre: ecMaterielPauvre,
    ecNotation: ecNotation,
  };
}
