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

/* ================================================================ LES NIVEAUX
 * L'ECHELLE EN ELO (demande d'Antoine le 7 decembre 2026 : 200 a 2500, par 300).
 *
 * CE QUE CE BANC PROUVE, ET CE QU'IL NE PROUVE PAS. Il ne prouve PAS que le palier
 * « 1400 » vaut 1400 Elo FIDE : personne n'a fait jouer ce moteur contre des joueurs
 * classes, et ces chiffres sont des CIBLES, pas des mesures. Ce qu'il prouve, et qui
 * est la seule promesse faite au joueur : l'ECHELLE EST DANS LE BON SENS — un palier
 * joue mieux que celui d'en dessous, et le bas de l'echelle joue vraiment mal.
 *
 * LA MESURE EST LA PERTE MOYENNE PAR COUP contre une reference profonde, c'est-a-dire
 * exactement ce que le debrief montre au joueur. Un palier qui lache 1,2 pion par coup
 * pend des pieces ; un palier a 0,1 joue juste.
 *
 * `Math.random` EST REMPLACE PAR UN TIRAGE A GRAINE FIXE. `ecIaCoupElo` se trompe
 * volontairement, donc au hasard : sans graine, ce banc passerait un jour et echouerait
 * le lendemain sans qu'on ait touche a une ligne. On le remet en place apres. */
{
  const vraiHasard = Math.random;
  let g = 20261207;
  Math.random = () => { g = (g * 1103515245 + 12345) & 0x7fffffff; return g / 0x7fffffff; };

  const uci = (c) => ecNom(c.de) + ecNom(c.vers) + (c.promo || '');
  /* DES POSITIONS DE MILIEU DE PARTIE, tirees a graine fixe elles aussi. La position de
   * depart ne separerait rien : tous les premiers coups s'y valent a peu pres. */
  const refs = [];
  {
    let e = ecDepart();
    for (let i = 0; i < 22; i++) {
      const cs = ecCoups(e);
      if (!cs.length) break;
      e = ecJoue(e, cs[Math.floor(Math.random() * cs.length)]);
      if (i >= 6 && i % 4 === 0) {
        const r = ecIaRacine(e, 350, 4);
        if (r.coups.length > 4) refs.push({ fen: ecVersFen(e), r });
      }
    }
  }

  const perte = (elo) => {
    let somme = 0, nb = 0;
    for (const { fen, r: ref } of refs) {
      const e = ecLitFen(fen);
      for (let i = 0; i < 3; i++) {
        const r = ecIaCoupElo(e, elo);
        if (!r.coup) continue;
        const m = ref.coups.find((c) => uci(c.coup) === uci(r.coup));
        if (!m) continue;
        somme += Math.max(0, Math.min(1500, ref.coups[0].score - m.score));
        nb++;
      }
    }
    return nb ? somme / nb : 0;
  };

  ok('les neuf paliers vont de 200 a 2500 par tranches de 300',
    EC_ELO_LISTE.join(' '),
    EC_ELO_LISTE[0] === 200 && EC_ELO_LISTE[EC_ELO_LISTE.length - 1] === 2500
      && EC_ELO_LISTE.length === 9
      && EC_ELO_LISTE.slice(1, 8).every((v, i) => v - EC_ELO_LISTE[i] === 300));

  ok('un niveau inconnu retombe sur le palier le plus proche',
    ecIaNiveau(1234).elo + ' / ' + ecIaNiveau(99999).elo + ' / ' + ecIaNiveau(0).elo,
    ecIaNiveau(1234).elo === 1100 && ecIaNiveau(99999).elo === 2500
      && ecIaNiveau(0).elo === 200);

  ok('chaque palier rend un coup LEGAL',
    'les ' + EC_ELO_LISTE.length + ' paliers',
    EC_ELO_LISTE.every((elo) => {
      const e = ecLitFen(refs[0].fen);
      const r = ecIaCoupElo(e, elo);
      return r.coup && ecCoups(e).some((c) => uci(c) === uci(r.coup));
    }));

  /* ON COMPARE DES PALIERS ECARTES, PAS DES VOISINS. Deux paliers voisins se tiennent a
   * quelques centiemes de pion et le tirage au sort peut les inverser sur un echantillon
   * de cette taille — un banc qui l'exigerait serait un banc qui clignote. Trois crans
   * d'ecart, en revanche, doivent se voir. */
  const bas = perte(200), milieu = perte(1100), haut = perte(2000);
  ok('le bas de l echelle joue vraiment mal (plus d un demi-pion lache par coup)',
    (bas / 100).toFixed(2) + ' pion', bas > 50);
  ok('... le milieu fait nettement mieux que le bas',
    (milieu / 100).toFixed(2) + ' contre ' + (bas / 100).toFixed(2), milieu < bas * 0.7);
  ok('... et le haut fait nettement mieux que le milieu',
    (haut / 100).toFixed(2) + ' contre ' + (milieu / 100).toFixed(2), haut < milieu * 0.7);

  Math.random = vraiHasard;
}

console.log(`\n${n} controles — ${process.exitCode ? 'IL Y A DES KO' : 'tout passe'}`);
