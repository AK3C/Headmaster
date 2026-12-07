// LES ECHECS — le banc des REGLES. Aucun DOM, aucun navigateur : on charge
// `public/jeu/echecs/regles.js` comme un module et on compte.
//
// CE QUI JUSTIFIE CE BANC : les regles des echecs ne se verifient pas en jouant. Un
// roque qui traverse une case attaquee, une prise en passant qui decouvre son propre roi,
// un pion cloue qui bouge quand meme — ca arrive une fois sur vingt parties, et sur un
// iPad on croit s'etre trompe soi-meme. Le COMPTE DE COUPS (perft) sur les positions de
// reference tranche en une seconde : si les quatre chiffres tombent juste jusqu'a la
// profondeur 3, la generation est bonne, roque et prise en passant compris.
const EC = require('../public/jeu/echecs/regles.js');

let n = 0;
const ok = (titre, dit, va) => {
  n++;
  console.log(`${n}. ${titre} : ${dit}  ${va ? 'OK' : 'KO'}`);
  if (!va) process.exitCode = 1;
};

function perft(e, p) {
  const coups = EC.ecCoups(e);
  if (p <= 1) return coups.length;
  let t = 0;
  for (const c of coups) t += perft(EC.ecJoue(e, c), p - 1);
  return t;
}

/* LES QUATRE POSITIONS DE REFERENCE du monde des echecs — elles ne sont pas choisies au
 * hasard, chacune pietine un piege precis :
 *  - le DEPART attrape les erreurs grossieres de deplacement ;
 *  - « Kiwipete » attrape le roque (les quatre, dont ceux qui sont illegaux ici) ;
 *  - la troisieme attrape la PRISE EN PASSANT qui laisse son roi en echec sur la 5e ligne ;
 *  - la quatrieme attrape les PROMOTIONS, des deux cotes a la fois. */
const REFS = [
  ['depart', EC.EC_DEPART, [20, 400, 8902]],
  ['Kiwipete (les roques)', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['prise en passant sur la 5e', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812]],
  ['promotions des deux cotes', 'n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1', [24, 496, 9483]],
];
for (const [nom, fen, attendu] of REFS) {
  const e = EC.ecLitFen(fen);
  const vus = attendu.map((_, k) => perft(e, k + 1));
  ok('perft 1-3 — ' + nom, vus.join(' / ') + ' (attendu ' + attendu.join(' / ') + ')',
    vus.join() === attendu.join());
}

// LA FEN FAIT L'ALLER-RETOUR, sinon le banc ne prouve rien des positions qu'il monte.
ok('une FEN relue et reecrite est la meme', EC.ecVersFen(EC.ecLitFen(REFS[1][1])),
  EC.ecVersFen(EC.ecLitFen(REFS[1][1])) === REFS[1][1]);

/* UN PION CLOUE NE BOUGE PAS. Le clouage est DIAGONAL (fou noir en a5, pion blanc en d2,
 * roi blanc en e1) et non vertical : un pion cloue par une dame sur SA COLONNE avance
 * tranquillement — il ne quitte pas la ligne du clouage. C'est l'erreur qu'on ecrit en
 * premier, et elle rendrait ce controle vert avec un filtre d'echec absent. */
{
  const e = EC.ecLitFen('4k3/8/8/b7/8/8/3P4/4K3 w - - 0 1');
  ok('un pion cloue en diagonale n a aucun coup', EC.ecCoupsDe(e, EC.ecCase('d2')).length + ' coup(s)',
    EC.ecCoupsDe(e, EC.ecCase('d2')).length === 0);
  const libre = EC.ecLitFen('4q3/8/8/8/8/8/4P3/4K3 w - - 0 1');
  ok('... mais un pion cloue sur sa COLONNE avance', EC.ecCoupsDe(libre, EC.ecCase('e2')).length + ' coup(s)',
    EC.ecCoupsDe(libre, EC.ecCase('e2')).length === 2);
}

/* LE ROQUE NE TRAVERSE PAS UNE CASE ATTAQUEE. Meme position deux fois, a une tour pres :
 * tour noire en f8, le petit roque blanc disparait ; en g8, il reste (c'est la case
 * d'ARRIVEE qui est vue, et elle est traitee par le filtre general). */
{
  const vise = (fen) => EC.ecCoups(EC.ecLitFen(fen)).some((c) => c.roque === 'roi');
  ok('le petit roque tombe si f1 est attaquee', String(vise('5r2/8/8/8/8/8/8/4K2R w K - 0 1')),
    vise('5r2/8/8/8/8/8/8/4K2R w K - 0 1') === false);
  ok('... et aussi si g1 l est (case d arrivee)', String(vise('6r1/8/8/8/8/8/8/4K2R w K - 0 1')),
    vise('6r1/8/8/8/8/8/8/4K2R w K - 0 1') === false);
  ok('... mais il reste quand h1 seule est vue', String(vise('7r/8/8/8/8/8/8/4K2R w K - 0 1')),
    vise('7r/8/8/8/8/8/8/4K2R w K - 0 1') === true);
  // ET IL DEPLACE LA TOUR. Un roque qui ne bouge que le roi est un bug invisible au banc
  // de generation : les deux coups suivants restent legaux.
  const e = EC.ecLitFen('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
  const r = EC.ecJoue(e, EC.ecCoups(e).find((c) => c.roque === 'roi'));
  ok('le roque pose le roi en g1 ET la tour en f1',
    r.plateau[EC.ecCase('g1')] + r.plateau[EC.ecCase('f1')],
    r.plateau[EC.ecCase('g1')] === 'K' && r.plateau[EC.ecCase('f1')] === 'R'
      && !r.plateau[EC.ecCase('h1')] && !r.roques.blanc.roi);
}

/* LA PRISE EN PASSANT MANGE LA CASE D'A COTE. Le piege du debutant qui ecrit les regles :
 * on vide la case d'arrivee, qui etait vide, et le pion pris reste sur le plateau. */
{
  const e = EC.ecLitFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  const c = EC.ecCoups(e).find((x) => x.ep);
  const r = EC.ecJoue(e, c);
  ok('la prise en passant retire le pion d5, pas d6',
    'd5=' + (r.plateau[EC.ecCase('d5')] || 'vide') + ' d6=' + (r.plateau[EC.ecCase('d6')] || 'vide'),
    !r.plateau[EC.ecCase('d5')] && r.plateau[EC.ecCase('d6')] === 'P');
}

/* UNE PROMOTION EN FAIT QUATRE, et le joueur choisit : une promotion forcee en dame perd
 * des finales (et des mats par cavalier). */
{
  const e = EC.ecLitFen('7k/4P3/8/8/8/8/8/4K3 w - - 0 1');
  const p = EC.ecCoupsDe(e, EC.ecCase('e7')).filter((c) => c.promo);
  ok('un pion au bout propose les QUATRE pieces', p.map((c) => c.promo).join(''),
    p.length === 4 && p.map((c) => c.promo).sort().join('') === 'BNQR');
  const r = EC.ecJoue(e, p.find((c) => c.promo === 'N'));
  ok('... et promouvoir en cavalier pose un cavalier', r.plateau[EC.ecCase('e8')],
    r.plateau[EC.ecCase('e8')] === 'N');
}

/* MAT, PAT, ET LA DIFFERENCE — c'est le seul endroit ou l'interface lit un verdict. */
ok('le mat du berger est un mat', EC.ecIssue(EC.ecLitFen('r1bqkbnr/pppp1Qpp/2n5/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4')),
  EC.ecIssue(EC.ecLitFen('r1bqkbnr/pppp1Qpp/2n5/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4')) === 'mat');
ok('roi en a8 bloque par dame en b6 est un pat', EC.ecIssue(EC.ecLitFen('k7/8/1Q6/8/8/8/8/K7 b - - 0 1')),
  EC.ecIssue(EC.ecLitFen('k7/8/1Q6/8/8/8/8/K7 b - - 0 1')) === 'pat');
ok('deux rois seuls : materiel mort', EC.ecIssue(EC.ecLitFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1')),
  EC.ecIssue(EC.ecLitFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1')) === 'nulle-materiel');
ok('roi + cavalier contre roi : materiel mort aussi',
  EC.ecIssue(EC.ecLitFen('4k3/8/8/8/8/8/8/3NK3 w - - 0 1')),
  EC.ecIssue(EC.ecLitFen('4k3/8/8/8/8/8/8/3NK3 w - - 0 1')) === 'nulle-materiel');
ok('roi + tour contre roi : on joue', EC.ecIssue(EC.ecLitFen('4k3/8/8/8/8/8/8/3RK3 w - - 0 1')),
  EC.ecIssue(EC.ecLitFen('4k3/8/8/8/8/8/8/3RK3 w - - 0 1')) === 'jeu');
ok('cent demi-coups sans prise ni pion : nulle',
  EC.ecIssue(EC.ecLitFen('4k3/8/8/8/8/8/3R4/3RK3 w - - 100 60')),
  EC.ecIssue(EC.ecLitFen('4k3/8/8/8/8/8/3R4/3RK3 w - - 100 60')) === 'nulle-50');

/* LA REPETITION SE COMPTE SUR LES CLES, et la cle porte le trait : une position vue deux
 * fois avec un trait different n'est PAS la meme. */
{
  const e = EC.ecDepart();
  const cle = EC.ecCle(e);
  ok('trois fois la meme cle = nulle par repetition', String(EC.ecRepetition([cle, 'x', cle, 'y', cle])),
    EC.ecRepetition([cle, 'x', cle, 'y', cle]) === true
      && EC.ecRepetition([cle, 'x', cle, 'y']) === false);
  const apres = EC.ecJoue(e, EC.ecCoups(e).find((c) => EC.ecNom(c.vers) === 'e4'));
  ok('... et la cle change avec le trait', String(EC.ecCle(apres) !== cle), EC.ecCle(apres) !== cle);
}

/* LA CLE DOIT PORTER LES CASES VIDES, ET C'EST UN BUG DEJA PAYE (7 decembre 2026).
 * `plateau` met une chaine VIDE sur une case vide, et `['', '', 'P'].join('')` rend
 * `'P'` : les vides s'evaporaient, la cle ne gardait que la SUITE des pieces sans leurs
 * cases, et un pion en a3 rendait la meme chaine qu'un pion en b3. Antoine a vu
 * « partie nulle par repetition » au troisieme coup d'une partie neuve.
 *
 * LE PREMIER CONTROLE EST CELUI QUI AURAIT ATTRAPE LA PANNE ; le second mesure ce qu'elle
 * valait vraiment, parce qu'un cas isole ne dit pas s'il s'agit d'un hasard rare : sur
 * des parties tirees au sort, UNE CLE SUR DIX mentait. */
{
  const a3 = EC.ecLitFen('rnbqkbnr/pppppppp/8/8/8/P7/1PPPPPPP/RNBQKBNR b KQkq - 0 1');
  const b3 = EC.ecLitFen('rnbqkbnr/pppppppp/8/8/8/1P6/P1PPPPPP/RNBQKBNR b KQkq - 0 1');
  ok('un pion en a3 et un pion en b3 n ont pas la meme cle',
    EC.ecCle(a3) === EC.ecCle(b3) ? 'MEME CLE' : 'cles distinctes',
    EC.ecCle(a3) !== EC.ecCle(b3));
  ok('la cle fait 64 cases, vides comprises',
    EC.ecCle(a3).split('|')[0].length, EC.ecCle(a3).split('|')[0].length === 64);

  /* DES PARTIES AU HASARD, GRAINE FIXE : un banc qui tire au sort a chaque execution
   * passe un jour et echoue le lendemain sans qu'on ait rien change. */
  let graine = 12345;
  const tire = (n) => { graine = (graine * 1103515245 + 12345) & 0x7fffffff; return graine % n; };
  const vues = new Map();
  let menteuses = 0, total = 0;
  for (let g = 0; g < 60; g++) {
    let e = EC.ecDepart();
    for (let demi = 0; demi < 50; demi++) {
      const cs = EC.ecCoups(e);
      if (!cs.length) break;
      e = EC.ecJoue(e, cs[tire(cs.length)]);
      const k = EC.ecCle(e);
      const f = EC.ecVersFen(e).split(' ').slice(0, 4).join(' ');
      total++;
      if (vues.has(k) && vues.get(k) !== f) menteuses++;
      else vues.set(k, f);
    }
  }
  ok(`sur ${total} positions tirees au sort, aucune cle ne ment`,
    menteuses ? menteuses + ' cles pour deux positions differentes' : 'aucune collision',
    menteuses === 0);
}

/* LA NOTATION — en FRANCAIS, et desambiguisee. Les deux cavaliers blancs (b1 et f1) vont
 * tous les deux en d2 : la colonne doit apparaitre, sinon la feuille de partie est
 * fausse. Attention en montant la position : g1 ne voit PAS d2, b1 et f1 si. */
{
  const e = EC.ecLitFen('4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1');
  const c = EC.ecCoups(e).filter((x) => EC.ecNom(x.vers) === 'd2' && EC.ecNom(x.de) === 'b1')[0];
  ok('deux cavaliers sur la meme case : la colonne apparait', EC.ecNotation(e, c),
    EC.ecNotation(e, c) === 'Cbd2');
  const m = EC.ecLitFen('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
  const dxf7 = EC.ecCoups(m).find((x) => EC.ecNom(x.de) === 'h5' && EC.ecNom(x.vers) === 'f7');
  ok('le mat du berger s ecrit Dxf7#', EC.ecNotation(m, dxf7), EC.ecNotation(m, dxf7) === 'Dxf7#');
  const p = EC.ecLitFen('7k/4P3/8/8/8/8/8/4K3 w - - 0 1');
  const pq = EC.ecCoupsDe(p, EC.ecCase('e7')).find((x) => x.promo === 'Q');
  ok('une promotion en dame s ecrit e8=D+', EC.ecNotation(p, pq), EC.ecNotation(p, pq) === 'e8=D+');
}

console.log(`\n${n} controles — ${process.exitCode ? 'IL Y A DES KO' : 'tout passe'}`);
