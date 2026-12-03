// LES PASTILLES DES ECHECS — le banc de la note d'un coup.
//
// CE QU'IL PROUVE, et qu'aucune partie jouee a la main ne prouverait : que la pastille
// posee a cote d'un coup dit la VERITE. C'est tout l'interet de la chose — une analyse
// qui crie « gaffe » sur un coup correct, ou qui felicite une piece donnee, est pire
// qu'une absence d'analyse : on la croit, et on apprend de travers.
//
// IL Y A DEUX COUCHES ICI, ET ELLES NE SE VERIFIENT PAS PAREIL :
//   — LA REGLE (`ecNoteClasse`) est une fonction pure de sept nombres. Elle se verifie
//     en lui donnant les sept nombres : pas de position, pas de moteur, pas d'attente.
//     C'est la couche ou vivent les decisions (la theorie passe avant tout, un sacrifice
//     sain est brillant, un mat est toujours le meilleur coup) ;
//   — LA MESURE (`ecIaRacine`) est une recherche. Elle se verifie sur de VRAIES
//     positions, en regardant si le coup qu'un joueur appellerait une gaffe ressort
//     comme une gaffe. C'est plus lent, et c'est la seule facon de savoir si les seuils
//     sont a la bonne place.
//
// `vm.runInThisContext` ET PAS `vm.createContext` : les fichiers s'appellent par des
// GLOBALES (c'est ainsi qu'ils vivent dans la page), et un contexte vm separe les met
// derriere un proxy — la recherche y est 25 fois plus lente (mesure le 16 octobre 2026).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const lit = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', 'jeu', 'echecs', f), 'utf8');
vm.runInThisContext(lit('regles.js') + '\n;\n' + lit('ia.js') + '\n;\n' + lit('notes.js'),
  { filename: 'echecs-notes' });

let n = 0;
const ok = (titre, dit, va) => {
  n++;
  console.log(`${n}. ${titre} : ${dit}  ${va ? 'OK' : 'KO'}`);
  if (!va) process.exitCode = 1;
};

/* ================================================================ LA REGLE
 * Sept nombres entrent, une classe sort. Chaque controle ici fixe une DECISION de
 * `notes.js` : les deplacer casse le banc, ce qui est exactement ce qu'on veut — on ne
 * change pas un seuil de notation par distraction. */

ok('un coup du livre est de la THEORIE, quoi qu\'en dise le moteur',
  ecNoteClasse({ ouverture: 'Partie espagnole', perte: 95, memeCoup: false }),
  ecNoteClasse({ ouverture: 'Partie espagnole', perte: 95, memeCoup: false }) === 'theorie');

ok('la theorie passe AVANT le mat et avant le sacrifice',
  ecNoteClasse({ ouverture: 'Gambit du roi', perte: 0, sacrifie: 400, apres: 99999 }),
  ecNoteClasse({ ouverture: 'Gambit du roi', perte: 0, sacrifie: 400, apres: 99999 }) === 'theorie');

ok('un coup qui MATE est le meilleur, meme si le moteur en voyait un autre',
  ecNoteClasse({ perte: 250, apres: 99995, memeCoup: false }),
  ecNoteClasse({ perte: 250, apres: 99995, memeCoup: false }) === 'meilleur');

ok('un mat donne par un sacrifice est BRILLANT',
  ecNoteClasse({ perte: 0, apres: 99997, sacrifie: 900, memeCoup: true }),
  ecNoteClasse({ perte: 0, apres: 99997, sacrifie: 900, memeCoup: true }) === 'brillant');

ok('un sacrifice SAIN est brillant',
  ecNoteClasse({ perte: 10, sacrifie: 300, avant: 50, memeCoup: true }),
  ecNoteClasse({ perte: 10, sacrifie: 300, avant: 50, memeCoup: true }) === 'brillant');

/* LE POINT QUI SEPARE UN COUP BRILLANT D'UNE GAFFE : le MEME don de materiel, et seul
 * le verdict du moteur change. Sans ce controle, « brillant » finirait par recompenser
 * toute piece donnee — ce qui est la faute inverse de celle qu'on corrige. */
ok('le MEME sacrifice, mais mauvais, est une gaffe',
  ecNoteClasse({ perte: 320, sacrifie: 300, avant: 50 }),
  ecNoteClasse({ perte: 320, sacrifie: 300, avant: 50 }) === 'gaffe');

ok('un petit sacrifice (un pion) n\'est PAS brillant — c\'est un gambit',
  ecNoteClasse({ perte: 5, sacrifie: 100, avant: 0, memeCoup: true }),
  ecNoteClasse({ perte: 5, sacrifie: 100, avant: 0, memeCoup: true }) === 'meilleur');

ok('rendre du materiel quand on gagne deja largement n\'est pas brillant',
  ecNoteClasse({ perte: 0, sacrifie: 500, avant: 900, memeCoup: true }),
  ecNoteClasse({ perte: 0, sacrifie: 500, avant: 900, memeCoup: true }) === 'meilleur');

ok('le seul coup qui tenait est une TROUVAILLE',
  ecNoteClasse({ perte: 0, memeCoup: true, ecart2: 200, avant: 40 }),
  ecNoteClasse({ perte: 0, memeCoup: true, ecart2: 200, avant: 40 }) === 'trouvaille');

ok('un coup unique dans une partie deja decidee n\'est pas une trouvaille',
  ecNoteClasse({ perte: 0, memeCoup: true, ecart2: 200, avant: 900 }),
  ecNoteClasse({ perte: 0, memeCoup: true, ecart2: 200, avant: 900 }) === 'meilleur');

ok('un coup unique SANS ecart avec le deuxieme n\'est que le meilleur coup',
  ecNoteClasse({ perte: 0, memeCoup: true, ecart2: 10, avant: 0 }),
  ecNoteClasse({ perte: 0, memeCoup: true, ecart2: 10, avant: 0 }) === 'meilleur');

/* LES QUATRE SEUILS, pris de part et d'autre : un seuil se verifie a ses BORDS, pas en
 * son milieu — une inegalite retournee passe inapercue au centre d'un intervalle. */
[[0, 'excellent'], [19, 'excellent'], [20, 'bon'], [49, 'bon'],
 [50, 'imprecision'], [119, 'imprecision'], [120, 'erreur'], [299, 'erreur'],
 [300, 'gaffe'], [900, 'gaffe']].forEach(([perte, attendu]) => {
  ok(`une perte de ${perte} centiemes vaut « ${attendu} »`,
    ecNoteClasse({ perte, memeCoup: false }),
    ecNoteClasse({ perte, memeCoup: false }) === attendu);
});

ok('une perte NEGATIVE (la position s\'ameliore) reste un excellent coup',
  ecNoteClasse({ perte: -80, memeCoup: false }),
  ecNoteClasse({ perte: -80, memeCoup: false }) === 'excellent');

/* L'OCCASION MANQUEE : gagnee avant, plus gagnee apres, et rien de donne. */
ok('lacher une partie gagnee sans rien donner est une OCCASION MANQUEE',
  ecNoteClasse({ perte: 200, avant: 400, apres: 20 }),
  ecNoteClasse({ perte: 200, avant: 400, apres: 20 }) === 'manquee');

ok('la meme perte depuis une position EGALE est une erreur, pas une occasion manquee',
  ecNoteClasse({ perte: 200, avant: 10, apres: -190 }),
  ecNoteClasse({ perte: 200, avant: 10, apres: -190 }) === 'erreur');

ok('passer de gagnant a PERDANT est une gaffe, pas une occasion manquee',
  ecNoteClasse({ perte: 700, avant: 400, apres: -300 }),
  ecNoteClasse({ perte: 700, avant: 400, apres: -300 }) === 'gaffe');

ok('les dix classes ont toutes une couleur et un symbole',
  Object.keys(EC_CL).length,
  Object.keys(EC_CL).length === 10 &&
  Object.keys(EC_CL).every((k) => EC_CL[k].coul && EC_CL[k].sym && EC_CL[k].mot));

ok('l\'ordre d\'affichage va du brillant a la gaffe',
  EC_CL_ORDRE.join(' '),
  EC_CL_ORDRE[0] === 'brillant' && EC_CL_ORDRE[EC_CL_ORDRE.length - 1] === 'gaffe');

/* ================================================================ LE LIVRE */

ok('la suite 1.e4 e5 2.Cf3 Cc6 3.Fb5 est l\'espagnole',
  ecNoteOuverture(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']),
  ecNoteOuverture(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']) === 'Partie espagnole');

ok('1.e4 c5 est la sicilienne',
  ecNoteOuverture(['e2e4', 'c7c5']),
  ecNoteOuverture(['e2e4', 'c7c5']) === 'Défense sicilienne');

ok('une suite inconnue sort du livre',
  String(ecNoteOuverture(['e2e4', 'e7e5', 'h2h4'])),
  ecNoteOuverture(['e2e4', 'e7e5', 'h2h4']) === null);

ok('une suite vide n\'est pas une ouverture',
  String(ecNoteOuverture([])), ecNoteOuverture([]) === null);

/* LE LIVRE EST INDEXE EN COORDONNEES, ET IL FAUT QUE CES COORDONNEES EXISTENT. Une
 * faute de frappe dans une entree (`e2e5`) ne se verrait jamais a l'usage : l'entree ne
 * serait simplement jamais atteinte, et l'ouverture ne serait plus nommee. On rejoue
 * donc CHAQUE suite du livre sur un vrai plateau. */
{
  let mauvaises = [];
  for (const suite of Object.keys(EC_LIVRE)) {
    let e = ecDepart();
    for (const u of suite.split(' ')) {
      const c = ecCoups(e).find((x) => ecNoteUci(x) === u);
      if (!c) { mauvaises.push(suite + ' → ' + u); break; }
      e = ecJoue(e, c);
    }
  }
  ok('les ' + Object.keys(EC_LIVRE).length + ' suites du livre sont toutes jouables',
    mauvaises.length ? mauvaises.join(' / ') : 'aucune faute', mauvaises.length === 0);
}

/* ================================================================ LES TEXTES */

ok('un score se lit en pions, avec son signe',
  ecNotePions(125) + ' ' + ecNotePions(-80) + ' ' + ecNotePions(0),
  ecNotePions(125) === '+1,25' && ecNotePions(-80) === '−0,80' && ecNotePions(0) === '0,00');

ok('au-dela du seuil de mat, on annonce le mat et non un nombre',
  ecNotePions(99995) + ' / ' + ecNotePions(-99995),
  ecNotePions(99995) === 'mat' && ecNotePions(-99995) === 'maté');

ok('l\'avantage se dit en toutes lettres, du point de vue annonce',
  ecNoteAvantage(300, 'blanc') + ' | ' + ecNoteAvantage(-300, 'blanc'),
  ecNoteAvantage(300, 'blanc').includes('les blancs')
  && ecNoteAvantage(-300, 'blanc').includes('les noirs')
  && ecNoteAvantage(5, 'blanc').includes('égale'));

ok('chaque classe a sa phrase ET son conseil',
  Object.keys(EC_CL).filter((k) => !EC_NOTE_PHRASE[k] || !EC_NOTE_CONSEIL[k]).join(',') || 'toutes',
  Object.keys(EC_CL).every((k) => EC_NOTE_PHRASE[k] && EC_NOTE_CONSEIL[k]));

/* ================================================================ LA MESURE
 * Ici on sort du papier : de vraies positions, la vraie recherche, et la question qui
 * compte — est-ce que la pastille dit ce qu'un joueur dirait ? */

/* UNE FONCTION QUI FAIT TOUT LE CHEMIN, comme la page : recherche a la racine, perte du
 * coup joue, sacrifice, puis classe. C'est la chaine entiere qu'on verifie — une erreur
 * de signe entre les deux bouts est exactement ce qui ne se voit pas en les testant
 * separement. */
const note = (fen, coupTexte, ms = 900) => {
  const e = ecLitFen(fen);
  const r = ecIaRacine(e, ms, 4);
  const coup = ecCoups(e).find((c) => ecNoteUci(c) === coupTexte);
  if (!coup) throw new Error('coup illegal dans le banc : ' + coupTexte + ' sur ' + fen);
  const top = r.coups[0];
  const moi = r.coups.find((c) => ecNoteUci(c.coup) === coupTexte);
  const d = {
    avant: top.score, apres: moi.score, perte: top.score - moi.score,
    memeCoup: ecNoteUci(top.coup) === coupTexte,
    ecart2: r.coups.length > 1 ? top.score - r.coups[1].score : 0,
    sacrifie: ecIaSacrifie(e, coup, 200).donne,
    ouverture: null,
  };
  d.classe = ecNoteClasse(d);
  d.racine = r;
  d.coup = coup;
  d.fen = fen;
  return d;
};

/* LE MAT EN UN. Si la chaine entiere ne reconnait pas ca, rien d'autre n'a de sens. */
{
  const d = note('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'a1a8');
  ok('le mat en un est le meilleur coup', d.classe + ' (perte ' + d.perte + ')',
    d.classe === 'meilleur' || d.classe === 'brillant');
}

/* LA DAME DONNEE POUR RIEN. C'est LE coup que tout le monde appelle une gaffe, et le
 * minimum qu'une analyse doive reconnaitre. Da6 arrive sur une case tenue par le pion
 * b7 et ne menace rien : la dame tombe au coup suivant. */
{
  const d = note('rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPQPPP/RNB1KBNR w KQkq - 0 1', 'e2a6');
  ok('poser sa dame en prise est une gaffe', d.classe + ' (perte ' + d.perte + ')',
    d.classe === 'gaffe');
}

/* UNE REPRISE FORCEE. Quand il n'y a qu'un coup raisonnable, la note ne doit pas etre
 * une imprecision : c'est le seul coup, et le joueur n'a rien a se reprocher. */
{
  const d = note('rnbqkbnr/ppp1pppp/8/8/4p3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1', 'd2d3');
  ok('reprendre au centre n\'est pas une faute',
    d.classe + ' (perte ' + d.perte + ')',
    ['meilleur', 'excellent', 'bon', 'brillant', 'trouvaille'].includes(d.classe));
}

/* LE DEBUT DE PARTIE. Les quatre premiers coups de l'espagnole doivent etre de la
 * THEORIE et non une suite d'imprecisions — c'est la panne que le livre corrige, et
 * c'est elle qui rend un debrief incroyable des le troisieme coup. */
{
  const suite = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'];
  let e = ecDepart(), classes = [], jouee = [];
  for (const u of suite) {
    jouee.push(u);
    const ouverture = ecNoteOuverture(jouee);
    classes.push(ecNoteClasse({ perte: 150, memeCoup: false, ouverture }));
    e = ecJoue(e, ecCoups(e).find((c) => ecNoteUci(c) === u));
  }
  ok('les cinq coups de l\'espagnole sont tous de la theorie', classes.join(' '),
    classes.every((c) => c === 'theorie'));
}

/* LA PERTE SE LIT SUR UNE SEULE RECHERCHE — c'est la decision qui a motive `ecIaRacine`.
 * Le controle : le MEILLEUR coup d'une position a forcement une perte NULLE. Avec deux
 * recherches separees (l'ancienne methode), ce n'etait vrai qu'une fois sur deux, et
 * c'est ce bruit-la qui faisait passer de bons coups pour des imprecisions. */
{
  const fens = [
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 1',
    '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
  ];
  let faux = [];
  for (const f of fens) {
    const e = ecLitFen(f);
    const r = ecIaRacine(e, 700, 3);
    const d = note(f, ecNoteUci(r.coups[0].coup), 700);
    if (d.perte !== 0) faux.push(f + ' → perte ' + d.perte);
  }
  ok('le meilleur coup a toujours une perte nulle',
    faux.length ? faux.join(' / ') : 'les 3 positions', faux.length === 0);
}

/* LA RECHERCHE A LA RACINE TIENT SON BUDGET. Une analyse qui deborde bloque la file et
 * les pastilles arrivent apres la fin de la partie. */
{
  const t = Date.now();
  ecIaRacine(ecDepart(), 400, 6);
  const mis = Date.now() - t;
  ok('une recherche a la racine tient son budget de temps', mis + ' ms pour 400 demandes',
    mis < 1600);
}

/* LES SCORES DE LA RACINE SONT TRIES ET DU POINT DE VUE DU TRAIT. Une inversion de
 * signe ici donnerait une IA qui cherche a perdre et des pastilles exactement a
 * l'envers — et ca se lit comme « le moteur est nul », pas comme un bug. */
{
  const e = ecLitFen('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2');
  const r = ecIaRacine(e, 500, 3);
  const trie = r.coups.every((c, i) => i === 0 || r.coups[i - 1].score >= c.score);
  const prise = r.coups.find((c) => ecNoteUci(c.coup) === 'e4d5');
  ok('les coups de la racine sont tries du meilleur au pire', trie ? 'triés' : 'en désordre', trie);
  ok('prendre un pion gratuit a un score positif pour le trait',
    'exd5 = ' + prise.score, prise.score > 0);
}

/* ================================================================ LE BILAN */
{
  const analyses = [
    { classe: 'meilleur', perte: 0, camp: 'blanc' },
    { classe: 'bon', perte: 30, camp: 'blanc' },
    { classe: 'gaffe', perte: 500, camp: 'noir' },
    { classe: 'theorie', perte: 400, camp: 'noir' },
  ];
  const b = ecNoteBilan(analyses, 'blanc');
  const nr = ecNoteBilan(analyses, 'noir');
  ok('le bilan compte les pastilles d\'un seul camp',
    JSON.stringify(b.compte), b.coups === 2 && b.compte.meilleur === 1 && b.compte.bon === 1);
  ok('la precision baisse avec la perte moyenne',
    b.precision + '% contre ' + nr.precision + '%', b.precision > nr.precision);
  ok('un coup de theorie ne coute rien a la precision',
    'theorie comptee a 0', ecNoteBilan([{ classe: 'theorie', perte: 900, camp: 'blanc' }],
      'blanc').precision === 100);
  ok('un camp sans coup n\'a pas de precision',
    String(ecNoteBilan([], 'blanc').precision), ecNoteBilan([], 'blanc').precision === null);
}

/* ================================================================ L'EXPLICATION
 * Le texte detaille est ce qui s'affiche quand Antoine tape une pastille. On ne verifie
 * pas sa prose — on verifie qu'il EXISTE, qu'il est complet, et qu'il ne tombe pas sur
 * les deux cas qui le cassaient : un roque et une prise en passant, dont les coups
 * portent des drapeaux qu'une reconstruction `{de, vers}` perd en route. */
{
  const d = note('rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPQPPP/RNB1KBNR w KQkq - 0 1', 'e2a6');
  const x = ecNoteExplique(d);
  ok('l\'explication porte un titre, un resume et des blocs',
    x.titre + ' / ' + x.blocs.length + ' blocs',
    !!x.titre && !!x.resume && x.blocs.length >= 3);
  ok('elle nomme le meilleur coup et montre une variante',
    x.meilleur.notation + ' → ' + x.suite, !!x.meilleur && !!x.suite);
  ok('le coup joue figure toujours parmi les autres coups',
    x.autres.map((a) => a.notation + (a.joue ? '*' : '')).join(' '),
    x.autres.some((a) => a.joue));
  ok('aucun bloc n\'est vide', x.blocs.map((b) => b.titre).join(' / '),
    x.blocs.every((b) => b.texte || (b.liste && b.liste.length)));
}

/* DU MATERIEL DONNE SUR UN MAUVAIS COUP NE DOIT PAS ETRE RACONTE COMME UN SACRIFICE.
 * Da6 lache la dame et vaut une gaffe : le panneau ne doit pas y ecrire que « le moteur
 * garde ta position pour meilleure », ce qu'il faisait sous une pastille rouge. */
{
  const d = note('rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPQPPP/RNB1KBNR w KQkq - 0 1', 'e2a6');
  const x = ecNoteExplique(d);
  const bloc = x.blocs.find((b) => b.titre === 'Pourquoi cette pastille');
  const dit = (bloc.liste || []).join(' ');
  ok('une gaffe qui donne du materiel n\'est pas racontee comme un sacrifice',
    dit.slice(0, 90),
    dit.includes('laisse prendre') && !dit.includes('garde ta position'));
}
{
  const d = ecNoteExplique({ classe: 'brillant', sacrifie: 400, perte: 0, avant: 0, apres: 0,
    notation: 'Dxh7+' });
  const bloc = d.blocs.find((b) => b.titre === 'Pourquoi cette pastille');
  ok('un coup brillant, lui, dit bien que le moteur approuve',
    (bloc.liste || []).join(' ').slice(0, 70),
    (bloc.liste || []).join(' ').includes('garde ta position'));
}

/* LE ROQUE ET LA PRISE EN PASSANT — les deux coups qui ne se reconstruisent pas. */
{
  const d = note('rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', 'e1g1');
  const x = ecNoteExplique(d);
  ok('un ROQUE s\'explique sans casser (il deplace deux pieces)',
    x.titre, x.notation === '0-0' && x.blocs.length >= 3);
}
{
  const d = note('rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', 'e5f6');
  const x = ecNoteExplique(d);
  ok('une PRISE EN PASSANT s\'explique sans casser (elle mange a cote)',
    x.titre, x.notation.includes('f6') && x.blocs.length >= 3);
}

/* UNE PASTILLE SANS ANALYSE NE DOIT PAS FAIRE TOMBER LE PANNEAU : sur un appareil qui
 * refuse les workers, `racine` est absent et le reste doit tenir. */
{
  const x = ecNoteExplique({ classe: 'bon', perte: 40, avant: 0, apres: -40, notation: 'Cf3' });
  ok('une explication sans recherche reste lisible',
    x.titre + ' / ' + x.blocs.length + ' blocs',
    x.titre === 'Cf3 — Bon' && x.blocs.length >= 3 && !x.meilleur);
}

console.log(`\n${n} contrôles.`);
