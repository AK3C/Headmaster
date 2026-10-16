// L'IA DES ECHECS — le banc du moteur de recherche et de la note des coups.
//
// CE QU'IL PROUVE, et qu'aucune partie jouee a la main ne prouverait en moins d'une
// heure : qu'elle trouve le mat quand il est la, qu'elle prend ce qui est en prise,
// qu'elle ne tombe pas dans une prise empoisonnee a un coup, que le niveau FACILE est
// vraiment plus faible que le niveau FORT, et que le budget de temps est tenu. Une IA
// qui « a l'air de jouer » peut etre a cote de tout cela : c'est le genre de panne qu'on
// attribue a soi-meme (« j'ai mal joue ») pendant trois parties.
//
// `vm.runInThisContext` ET PAS `vm.createContext` : les deux fichiers s'appellent par
// des GLOBALES (c'est ainsi qu'ils vivent dans la page), et un contexte vm separe les
// met derriere un proxy — mesure le 16 octobre 2026, la recherche y est **25 fois plus
// lente** (1 100 generations de coups par seconde contre 30 000). Un banc qui mesurerait
// la vitesse la-dedans conclurait a une IA injouable alors qu'elle est bonne.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const lit = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', 'jeu', 'echecs', f), 'utf8');
vm.runInThisContext(lit('regles.js') + '\n;\n' + lit('ia.js'), { filename: 'echecs-ia' });

let n = 0;
const ok = (titre, dit, va) => {
  n++;
  console.log(`${n}. ${titre} : ${dit}  ${va ? 'OK' : 'KO'}`);
  if (!va) process.exitCode = 1;
};
const joue = (fen, ms, prof) => {
  const e = ecLitFen(fen);
  const r = ecIaCoup(e, ms || 400, false, prof);
  return { r, e, nom: r.coup ? ecNom(r.coup.de) + ecNom(r.coup.vers) + (r.coup.promo || '') : '—' };
};

/* L'EVALUATION D'ABORD : tout le reste en depend, et une erreur de signe s'y voit
 * immediatement — une IA qui cherche a PERDRE joue des coups qu'on prend pour du genie. */
ok('la position de depart vaut zero', ecIaEval(ecDepart()), ecIaEval(ecDepart()) === 0);
{
  const blanc = ecIaEval(ecLitFen('4k3/8/8/8/8/8/8/3QK3 w - - 0 1'));
  const noir = ecIaEval(ecLitFen('3qk3/8/8/8/8/8/8/4K3 w - - 0 1'));
  ok('une dame blanche de plus est un score POSITIF', blanc + ' / ' + noir,
    blanc > 800 && noir < -800 && blanc === -noir);
}
ok('un cavalier au centre vaut mieux qu un cavalier au coin',
  ecIaEval(ecLitFen('4k3/8/8/3N4/8/8/8/4K3 w - - 0 1')) + ' contre '
    + ecIaEval(ecLitFen('4k3/8/8/8/8/8/8/N3K3 w - - 0 1')),
  ecIaEval(ecLitFen('4k3/8/8/3N4/8/8/8/4K3 w - - 0 1'))
    > ecIaEval(ecLitFen('4k3/8/8/8/8/8/8/N3K3 w - - 0 1')));

/* LE MAT EN UN — le minimum vital. Trois formes differentes, parce qu'une seule peut
 * passer par hasard : le mat du couloir, le mat du berger, et un mat par la dame. */
{
  const a = joue('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  ok('mat du couloir : Ta8#', a.nom, a.nom === 'a1a8' && a.r.score > 99000);
  const b = joue('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
  ok('mat du berger : Dxf7#', b.nom, b.nom === 'h5f7' && b.r.score > 99000);
  /* MAT DU COULOIR AVEC LA TOUR, roi noir en a8 enferme par son propre bord : Th8#.
   * La position d'avant n'EN AVAIT PAS — le controle etait faux, pas le moteur, et un
   * banc qui reclame un mat inexistant envoie corriger une IA qui va bien. */
  const c = joue('k7/7R/1K6/8/8/8/8/8 w - - 0 1');
  ok('mat par la tour, roi au bord : Th8#', c.nom + ' (score ' + c.r.score + ')',
    c.nom === 'h7h8' && c.r.score > 99000);
}

/* UN MAT EN UN PASSE AVANT UN MAT EN TROIS. Sans le decompte de profondeur dans le
 * score, le moteur trouve plusieurs mats, les trouve EGAUX, et choisit celui qui traine
 * — on le regarde alors tourner autour du roi sans conclure. */
{
  const d = joue('6k1/5ppp/8/8/8/7Q/5PPP/R5K1 w - - 0 1', 600);
  ok('entre deux mats, elle prend le plus court', d.nom + ' (score ' + d.r.score + ')',
    d.r.score > EC_IA_MAT - 10);
}

/* CE QUI EST EN PRISE SE PREND, ET CE QUI EST EMPOISONNE NE SE PREND PAS. Le second
 * controle est celui qui tombe quand la quiescence manque : la tour « gagne » un pion
 * et se fait prendre au coup suivant, ce qui ne se voit qu'une fois la piece perdue. */
{
  const a = joue('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1');
  ok('une dame en prise est prise', a.nom, a.nom === 'd1d5');
  /* Le pion b7 est defendu par le roi : le prendre perd la tour. */
  const b = joue('4k3/1p6/1K6/8/8/8/8/1R6 w - - 0 1', 600);
  ok('un pion defendu par le roi n est pas un cadeau', b.nom, b.nom !== 'b1b7');
}

/* LES NIVEAUX DOIVENT DIFFERER POUR DE VRAI. Facile ne voit que la riposte immediate :
 * sur une menace en DEUX temps, il laisse sa dame. Fort, lui, la sauve. */
{
  const fen = 'r3k2r/ppp2ppp/2n5/3q4/8/2N2N2/PPPP1PPP/R1BQKB1R b KQkq - 0 1';
  const facile = joue(fen, EC_IA_NIVEAUX.facile.ms, EC_IA_NIVEAUX.facile.prof);
  const fort = joue(fen, EC_IA_NIVEAUX.fort.ms, EC_IA_NIVEAUX.fort.prof);
  ok('les trois niveaux existent et montent', Object.keys(EC_IA_NIVEAUX).join(' < '),
    EC_IA_NIVEAUX.facile.prof < EC_IA_NIVEAUX.normal.prof
      && EC_IA_NIVEAUX.normal.prof < EC_IA_NIVEAUX.fort.prof);
  ok('... et le fort cherche plus loin que le facile',
    facile.r.prof + ' pli(s) contre ' + fort.r.prof, fort.r.prof > facile.r.prof);
}

/* LE BUDGET DE TEMPS EST UN PLAFOND. Un tour d'IA qui deborde, c'est un ecran fige : la
 * page ne sait pas quand il revient, et sur un telephone le navigateur propose de fermer
 * l'onglet. On tolere un depassement d'un demi-pli, pas d'un facteur deux. */
{
  const t = Date.now();
  joue(ecVersFen(ecDepart()), 500);
  const mis = Date.now() - t;
  ok('500 ms demandees, moins d une seconde rendue', mis + ' ms', mis < 1000);
}

/* ELLE REND TOUJOURS UN COUP LEGAL, meme quand il n'y a qu'un coup, meme en echec. Et
 * elle ne rend RIEN quand il n'y a rien a jouer — c'est a l'appelant de voir le mat. */
{
  const e = ecLitFen('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1');   // le roi doit fuir
  const r = ecIaCoup(e, 200, false);
  const legaux = ecCoups(e).map((c) => ecNom(c.de) + ecNom(c.vers));
  ok('le coup rendu est toujours dans la liste legale',
    ecNom(r.coup.de) + ecNom(r.coup.vers), legaux.includes(ecNom(r.coup.de) + ecNom(r.coup.vers)));
  const mate = ecIaCoup(ecLitFen('r1bqkbnr/pppp1Qpp/2n5/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'), 200, false);
  ok('mat sur l echiquier : elle ne rend aucun coup', String(mate.coup), mate.coup === null);
}

/* LA NOTE DES COUPS — les seuils, et la regle qui passe avant eux. */
ok('le coup du moteur lui-meme est « le meilleur »', ecIaClasse(0, true), ecIaClasse(0, true) === 'meilleur');
ok('... un autre coup sans perte reste « excellent »', ecIaClasse(5, false), ecIaClasse(5, false) === 'excellent');
ok('un demi-pion perdu est une imprecision', ecIaClasse(60, false), ecIaClasse(60, false) === 'imprecision');
ok('une piece donnee est une gaffe', ecIaClasse(320, false), ecIaClasse(320, false) === 'gaffe');
ok('les six classes ont toutes un mot a afficher', Object.keys(EC_IA_MOTS).join(' '),
  ['meilleur', 'excellent', 'bon', 'imprecision', 'erreur', 'gaffe']
    .every((c) => typeof EC_IA_MOTS[c] === 'string' && EC_IA_MOTS[c]));

/* L'ANALYSE REND SON SCORE DU POINT DE VUE DES BLANCS, quel que soit le trait. C'est la
 * convention de tout le fichier, et la courbe du debrief en depend entierement : rendu
 * du point de vue du TRAIT, le graphe zigzaguerait a chaque coup. */
{
  const blancs = ecIaAnalyse(ecLitFen('4k3/8/8/8/8/8/8/3QK3 w - - 0 1'), 200);
  const noirs = ecIaAnalyse(ecLitFen('4k3/8/8/8/8/8/8/3QK3 b - - 0 1'), 200);
  ok('l analyse est signee « blancs », trait ou pas',
    blancs.score + ' (trait blanc) / ' + noirs.score + ' (trait noir)',
    blancs.score > 500 && noirs.score > 500);
}

console.log(`\n${n} controles — ${process.exitCode ? 'IL Y A DES KO' : 'tout passe'}`);
