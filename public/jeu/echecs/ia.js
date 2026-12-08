'use strict';
/* L'ADVERSAIRE, ET L'OEIL QUI NOTE LES COUPS.
 *
 * Un seul fichier pour les deux, parce que c'est le MEME calcul : jouer, c'est chercher
 * le meilleur coup ; noter un coup joue, c'est chercher le meilleur coup a sa place et
 * comparer. Le debrief ne coute donc pas une deuxieme machine.
 *
 * AUCUN DOM ICI, comme dans `regles.js` : ce fichier tourne dans un Web Worker (donc
 * sans `document`) et dans Node pour le banc. Ce qui s'y ecrit se prouve.
 *
 * CE QUI FAIT QU'UNE IA D'ECHECS JOUE MAL, dans l'ordre ou on se fait avoir :
 *   — PAS DE QUIESCENCE. On s'arrete a profondeur fixe, parfois au milieu d'un echange :
 *     le moteur « gagne » une dame qu'il rendra au coup suivant et construit tout son
 *     plan dessus. C'est l'erreur qui fait qu'une recherche profonde joue comme un
 *     debutant, et elle ne se voit pas dans les chiffres — seulement sur l'echiquier ;
 *   — PAS D'ORDRE DE COUPS. L'elagage alpha-beta ne coupe que si le bon coup passe en
 *     premier : sans tri, on explore dix fois plus de positions pour le meme resultat ;
 *   — UNE PROFONDEUR FIXE. Une position ouverte a trois fois plus de coups qu'une
 *     finale : la meme profondeur y coute dix fois plus longtemps. On cherche donc par
 *     approfondissements successifs, borne par le TEMPS, et l'on garde le resultat de la
 *     derniere profondeur TERMINEE ;
 *   — AUCUN HASARD A L'OUVERTURE. Deterministe, elle rejoue la meme partie a
 *     l'identique, on l'apprend par coeur, et le jeu meurt au troisieme soir.
 */

/* Dans Node (banc de test), on importe regles.js — dans le navigateur il est
 * charge avant, toutes ses fonctions sont globales. */
if (typeof module === 'object' && module.exports && typeof require === 'function') {
  var R = require('./regles.js');
  var ecCouleur = R.ecCouleur, ecNom = R.ecNom, ecNotation = R.ecNotation;
  var ecPseudo = R.ecPseudo, ecLegaux = R.ecLegaux, ecJoue = R.ecJoue;
  var ecApplique = R.ecApplique, ecLitFen = R.ecLitFen, ecCle = R.ecCle;
  var ecCase = R.ecCase, ecRang = R.ecRang, ecCol = R.ecCol;
  var ecIdx = R.ecIdx, ecEnEchec = R.ecEnEchec, ecCoups = R.ecCoups;
  var ecCoupsDe = R.ecCoupsDe, ecAttaquee = R.ecAttaquee, ecRoi = R.ecRoi;
  var ecDans = R.ecDans, ecPiece = R.ecPiece, ecVersFen = R.ecVersFen;
  var ecDepart = R.ecDepart, ecIssue = R.ecIssue;
  // `ecApplique` n'existe pas dans regles.js — c'est `ecJoue` qui applique un coup
  var ecApplique = R.ecJoue;
}

/* Les valeurs sont en CENTIEMES DE PION — l'unite de tout le fichier, y compris des
 * seuils du debrief. Le roi vaut une montagne : il n'est jamais pris, mais la valeur
 * sert aux echanges ou il apparait dans une variante. */
var EC_IA_VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };

/* LES TABLES DE POSITION, du point de vue des BLANCS et ecrites rangee 8 en premier —
 * c'est a dire dans l'ordre des index de `regles.js`. Un cavalier au centre vaut mieux
 * qu'un cavalier dans un coin, un pion avance vaut mieux qu'un pion au depart : sans
 * elles, le moteur deplace ses pieces au hasard tant que rien n'est a prendre.
 * Pour une piece noire, on lit la table a la case MIROIR (`i ^ 56`). */
var EC_IA_TAB = {
  P: [0, 0, 0, 0, 0, 0, 0, 0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
      5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0,
      5, -5, -10, 0, 0, -10, -5, 5,
      5, 10, 10, -20, -20, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0],
  N: [-50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50],
  B: [-20, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -20, -10, -10, -10, -10, -10, -10, -20],
  R: [0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, 10, 10, 10, 10, 5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      0, 0, 0, 5, 5, 0, 0, 0],
  Q: [-20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5,
      -10, 5, 5, 5, 5, 5, 0, -10,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20],
  /* DEUX TABLES POUR LE ROI, et c'est la seule piece qui en demande deux : au milieu de
   * la partie il se cache derriere ses pions, en finale il doit MARCHER vers le centre —
   * un roi reste au coin ne gagne pas une finale de pions gagnee. */
  K: [-30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20,
      -10, -20, -20, -20, -20, -20, -20, -10,
      20, 20, 0, 0, 0, 0, 20, 20,
      20, 30, 10, 0, 0, 10, 30, 20],
  Kfin: [-50, -40, -30, -20, -20, -30, -40, -50,
      -30, -20, -10, 0, 0, -10, -20, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -30, 0, 0, 0, 0, -30, -30,
      -50, -30, -30, -30, -30, -30, -30, -50],
};

var EC_IA_MAT = 100000;      // un mat, moins le nombre de coups pour y arriver
var EC_IA_INF = 1000000;

/* L'EVALUATION, TOUJOURS DU POINT DE VUE DES BLANCS. Positif = les blancs sont mieux.
 * C'est la convention de tout le fichier et du debrief : un seul sens evite les
 * inversions de signe, qui sont ici le bug le plus cher a trouver. */
function ecIaEval(e) {
  var s = 0, k, p, t, grosses = 0;
  for (k = 0; k < 64; k++) {
    p = e.plateau[k];
    if (!p || p.toUpperCase() === 'K' || p.toUpperCase() === 'P') continue;
    grosses += EC_IA_VAL[p.toUpperCase()];
  }
  var finale = grosses < 2600;      // il reste moins que deux tours + deux fous par camp
  for (k = 0; k < 64; k++) {
    p = e.plateau[k];
    if (!p) continue;
    t = p.toUpperCase();
    var blanc = p < 'a';
    var tab = EC_IA_TAB[t === 'K' && finale ? 'Kfin' : t];
    var pos = tab[blanc ? k : k ^ 56];
    s += (blanc ? 1 : -1) * (EC_IA_VAL[t] + pos);
  }
  return s;
}

/* L'ORDRE DES COUPS — c'est lui qui fait tout le travail de l'elagage. Une prise se
 * juge a la piece PRISE d'abord (prendre une dame avec un pion est presque toujours le
 * bon coup a essayer en premier), la piece qui prend ensuite. */
function ecIaTri(e, coups, dabord) {
  var cle = {};
  for (var k = 0; k < coups.length; k++) {
    var c = coups[k], v = 0;
    if (dabord && c.de === dabord.de && c.vers === dabord.vers && c.promo === dabord.promo) v = 1e6;
    else {
      if (c.prise) v = 10 * EC_IA_VAL[c.prise.toUpperCase()] - EC_IA_VAL[e.plateau[c.de].toUpperCase()];
      if (c.promo) v += EC_IA_VAL[c.promo] * 8;
    }
    cle[k] = v;
  }
  var ordre = coups.map(function (c, i) { return i; });
  ordre.sort(function (a, b) { return cle[b] - cle[a]; });
  return ordre.map(function (i) { return coups[i]; });
}

/* LA QUIESCENCE : on ne s'arrete JAMAIS au milieu d'un echange. Arrive au bout de la
 * profondeur, on continue tant qu'il reste des PRISES, et on s'arrete sur une position
 * calme. `debout` (stand pat) est l'evaluation de la position telle quelle : on ne force
 * personne a prendre, un camp a toujours le droit de ne rien faire. */
/* LES PRISES SEULES, ET SANS PASSER PAR `ecCoups`. La quiescence represente la grosse
 * moitie des positions visitees : lui faire generer TOUS les coups legaux pour n'en
 * garder que les prises coutait huit fois le prix: `ecCoups` verifie la legalite de
 * chaque coup tranquille (un clone de plateau chacun) avant qu'on les jette. On genere
 * donc les pseudo-coups, on garde les prises, et on ne verifie la legalite que de
 * celles-la. */
function ecIaPrises(e) {
  var tous = ecPseudo(e), out = [];
  for (var k = 0; k < tous.length; k++) {
    var c = tous[k];
    if (!c.prise && !c.promo) continue;
    if (!ecEnEchec(ecJoue(e, c), e.trait)) out.push(c);
  }
  return out;
}

function ecIaCalme(e, alpha, beta, ctx) {
  ctx.noeuds++;
  var sens = e.trait === 'blanc' ? 1 : -1;
  var debout = sens * ecIaEval(e);
  if (debout >= beta) return beta;
  if (debout > alpha) alpha = debout;
  var prises = ecIaTri(e, ecIaPrises(e), null);
  for (var j = 0; j < prises.length; j++) {
    var v = -ecIaCalme(ecJoue(e, prises[j]), -beta, -alpha, ctx);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function ecIaCherche(e, prof, alpha, beta, ctx, ply) {
  if ((ctx.noeuds & 1023) === 0 && Date.now() > ctx.fin) { ctx.coupe = true; return 0; }
  ctx.noeuds++;
  var coups = ecCoups(e);
  if (!coups.length) {
    /* MAT OU PAT, et la nuance vaut la partie : un mat est la pire chose qui puisse
     * arriver, un pat vaut exactement zero. Le mat est minore par la PROFONDEUR, sans
     * quoi le moteur, trouvant plusieurs mats, choisit au hasard celui en six coups. */
    return ecEnEchec(e) ? -(EC_IA_MAT - ply) : 0;
  }
  /* LA NULLE PAR REPETITION N'EST PAS CONNUE DE LA RECHERCHE : elle demanderait la
   * liste des positions jouees. Le compteur des 50 coups, lui, est dans la position. */
  if (e.demi >= 100) return 0;
  if (prof <= 0) return ecIaCalme(e, alpha, beta, ctx);
  coups = ecIaTri(e, coups, ply === 0 ? ctx.pv : null);
  for (var k = 0; k < coups.length; k++) {
    var v = -ecIaCherche(ecJoue(e, coups[k]), prof - 1, -beta, -alpha, ctx, ply + 1);
    if (ctx.coupe) return 0;
    if (v >= beta) return beta;
    if (v > alpha) { alpha = v; if (ply === 0) ctx.meilleur = coups[k]; }
  }
  return alpha;
}

/* CHERCHER UN COUP — borne par le TEMPS, et non par la profondeur.
 *
 * `ms` est un budget, pas une promesse : on lance des profondeurs successives et on
 * garde la derniere TERMINEE. Une profondeur interrompue en cours de route est jetee —
 * son « meilleur coup » n'a ete compare qu'aux premiers coups de la liste.
 */
function ecIaCoup(e, ms, alea, profMax) {
  var ctx = { fin: Date.now() + (ms || 500), noeuds: 0, coupe: false, meilleur: null, pv: null };
  var coups = ecCoups(e);
  if (!coups.length) return { coup: null, score: 0, prof: 0, noeuds: 0 };
  var garde = coups[0], score = 0, prof = 0;
  /* LA PROFONDEUR SE BRIDE AUSSI, et c'est ce qui fait les NIVEAUX. Brider par le temps
   * seul ne donne pas un adversaire plus faible, il donne le meme adversaire sur une
   * machine plus lente — et sur un telephone recent il reste trop fort. Deux plis, c'est
   * un joueur qui voit la riposte immediate et rien de plus : exactement le debutant
   * qu'on veut en face au niveau le plus bas. */
  for (var d = 1; d <= (profMax || 24); d++) {
    ctx.meilleur = null;
    var v = ecIaCherche(e, d, -EC_IA_INF, EC_IA_INF, ctx, 0);
    if (ctx.coupe) break;
    if (ctx.meilleur) { garde = ctx.meilleur; ctx.pv = ctx.meilleur; }
    score = v; prof = d;
    if (Math.abs(v) > EC_IA_MAT - 100) break;     // mat trouve : inutile de creuser
    if (Date.now() > ctx.fin) break;
  }
  /* LE HASARD DES PREMIERS COUPS. Au-dela du troisieme coup, plus rien n'est tire au
   * sort : on ne joue pas un coup moins bon « pour varier » dans une vraie position. */
  if (alea && e.coup <= 3) {
    var proches = [];
    for (var k = 0; k < coups.length; k++) {
      var apres = -ecIaCalme(ecJoue(e, coups[k]), -EC_IA_INF, EC_IA_INF,
        { noeuds: 0, fin: Date.now() + 50, coupe: false });
      if (apres >= score - 35) proches.push(coups[k]);
    }
    if (proches.length) garde = proches[Math.floor(Math.random() * proches.length)];
  }
  return { coup: garde, score: score, prof: prof, noeuds: ctx.noeuds };
}

/* ================================================================
 * LA RECHERCHE A LA RACINE — le score de CHAQUE coup, pas du meilleur.
 *
 * `ecIaCoup` rend un coup et un score ; la note d'un coup demande autre chose : ce que
 * valait le coup REELLEMENT JOUE, compare au meilleur, MESURE PAR LA MEME RECHERCHE.
 * L'ancien debrief soustrayait deux appels separes — l'evaluation avant le coup et
 * l'evaluation apres — et c'est faux de deux facons qu'on ne voit qu'en lisant des
 * parties : les deux recherches ne finissent pas a la meme profondeur (le budget tombe
 * ou il veut), et une position plus calme se creuse plus loin. Le meme coup correct
 * ressortait « imprecision » une fois sur quatre, et c'est le genre d'erreur qui detruit
 * la confiance dans tout le debrief.
 *
 * ICI, UNE SEULE RECHERCHE DONNE TOUT : chaque coup de la racine est evalue a la MEME
 * profondeur, dans la MEME fenetre, et les scores se comparent donc entre eux. On en
 * tire la perte du coup joue (score du meilleur moins le sien), l'ecart entre le
 * premier et le deuxieme (c'est lui qui dit « un seul coup tenait la position », la
 * TROUVAILLE de chess.com), et la liste des solutions de rechange a montrer.
 *
 * LE PRIX : la fenetre est PLEINE a chaque coup de la racine (`-INF, +INF`), donc aucune
 * coupe beta n'y joue — compter deux a trois fois les noeuds d'une recherche ordinaire.
 * C'est le prix du score exact : avec une fenetre reduite, les coups suivants ne
 * ressortent qu'en « pas mieux que le premier », et une borne ne se soustrait pas.
 *
 * Les scores sont rendus du point de vue de CELUI QUI JOUE, triés du meilleur au pire.
 */
function ecIaRacine(e, ms, profMax) {
  var coups = ecCoups(e);
  if (!coups.length) return { coups: [], prof: 0, noeuds: 0 };
  var ctx = { fin: Date.now() + (ms || 600), noeuds: 0, coupe: false, meilleur: null, pv: null };
  var notes = [], prof = 0, pv = null;
  for (var d = 1; d <= (profMax || 24); d++) {
    var ordre = ecIaTri(e, coups, pv), tour = [], coupe = false;
    for (var k = 0; k < ordre.length; k++) {
      var v = -ecIaCherche(ecJoue(e, ordre[k]), d - 1, -EC_IA_INF, EC_IA_INF, ctx, 1);
      /* UNE PROFONDEUR INTERROMPUE EST JETEE EN ENTIER, comme dans `ecIaCoup` : les
       * coups deja mesures a cette profondeur-la ne se comparent pas a ceux qui ne
       * l'ont pas ete, et un classement mi-figue donnerait des pertes inventees. */
      if (ctx.coupe) { coupe = true; break; }
      tour.push({ coup: ordre[k], score: v });
    }
    if (coupe) break;
    tour.sort(function (a, b) { return b.score - a.score; });
    notes = tour; prof = d; pv = tour[0].coup;
    if (Math.abs(tour[0].score) > EC_IA_MAT - 100) break;   // un mat suffit
    if (Date.now() > ctx.fin) break;
  }
  return { coups: notes, prof: prof, noeuds: ctx.noeuds };
}

/* LE MATERIEL D'UN CAMP, en centiemes de pion et SIGNE (le sien moins celui d'en face).
 * Le roi en est exclu : il ne se prend pas, et sa valeur de montagne (20 000) noierait
 * tout le reste. Il sert a reconnaitre un SACRIFICE — la seule chose qui separe un coup
 * brillant d'un bon coup chez chess.com. */
function ecIaMateriel(e, camp) {
  var m = 0;
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (!p || p.toUpperCase() === 'K') continue;
    var v = EC_IA_VAL[p.toUpperCase()] || 0;
    m += (ecCouleur(p) === camp ? v : -v);
  }
  return m;
}

/* COMBIEN CE COUP DONNE-T-IL DE MATERIEL ? On joue le coup, on laisse l'adversaire
 * repondre son MEILLEUR coup, et on recompte. Un rendu POSITIF est du materiel perdu.
 *
 * POURQUOI LA RIPOSTE EST OBLIGATOIRE DANS LE CALCUL : poser sa dame sur une case
 * attaquee ne donne rien tant que personne ne l'a prise, et un echange ordinaire
 * (je prends, il reprend) ne donne rien non plus. Seule la position APRES la reponse
 * d'en face dit qui a paye. Sans ce coup-la, toute prise passait pour un sacrifice. */
function ecIaSacrifie(e, coup, ms) {
  var camp = e.trait;
  var avant = ecIaMateriel(e, camp);
  var apres = ecJoue(e, coup);
  var riposte = ecIaCoup(apres, ms || 150, false, 3);
  var fin = riposte.coup ? ecJoue(apres, riposte.coup) : apres;
  return { donne: avant - ecIaMateriel(fin, camp), riposte: riposte.coup };
}

/* ================================================================
 * LES NIVEAUX, EN ELO — demande d'Antoine le 7 decembre 2026 :
 * « de 200 a 2500, toutes les tranches de 300 ».
 *
 * CE QUE CES CHIFFRES SONT, ET CE QU'ILS NE SONT PAS. Ce sont des CIBLES, pas des Elo
 * mesures : personne n'a fait jouer ce moteur cinquante parties contre des joueurs
 * classes pour le calibrer, et annoncer « 1400 Elo » comme un fait serait une invention.
 * Ce qui EST verifie (`test/echecs-ia.js`) : l'ORDRE. Un palier joue strictement mieux
 * que celui d'en dessous, mesure sur des positions tactiques ou le bon coup est connu.
 * C'est un cadran que le joueur comprend, pas un classement FIDE.
 *
 * DEUX BOUTONS, ET LE SECOND EST LE PLUS IMPORTANT :
 *   — la PROFONDEUR et le TEMPS font la force brute. Seuls, ils ne suffisent pas : meme
 *     a un pli, le moteur ne pend jamais une piece en un coup, et il joue deja comme un
 *     club. On ne descend pas a 400 Elo en reflechissant moins ;
 *   — la FAUTE le fait jouer autre chose que son meilleur coup. `fautes` est la
 *     probabilite de se tromper, `fenetre` dit de combien (en centiemes de pion) le coup
 *     choisi peut etre moins bon. C'est ce qui donne un adversaire qui PEND une piece de
 *     temps en temps, ce que fait un debutant et qu'aucune reduction de profondeur ne
 *     reproduit.
 *
 * `ecIaRacine` rend deja le score de CHAQUE coup : la faute ne coute donc aucune
 * recherche de plus, on choisit simplement une autre ligne de la liste qu'on a.
 */
/* LES NEUF PALIERS. La colonne qui separe vraiment deux voisins est `fautes`, PAS la
 * profondeur : un premier reglage montait la profondeur par paliers de deux (1,1,2,2,
 * 3,3,4,5,6) et les niveaux marchaient par PAIRES — 200 et 500 rendaient la meme perte
 * moyenne (1,50 et 1,57 pion), 800 et 1100 aussi. Pire, 500 jouait tres legerement moins
 * bien que 200. La profondeur domine tout le reste des qu'elle change, et ne fait rien
 * quand elle ne change pas : c'est la faute qui doit porter l'echelle entre deux
 * profondeurs egales. */
var EC_ELO = [
  { elo: 200,  ms: 50,   prof: 1, fautes: 0.80, fenetre: 2000 },
  { elo: 500,  ms: 70,   prof: 1, fautes: 0.60, fenetre: 1200 },
  { elo: 800,  ms: 110,  prof: 2, fautes: 0.45, fenetre: 800 },
  { elo: 1100, ms: 180,  prof: 2, fautes: 0.32, fenetre: 500 },
  { elo: 1400, ms: 300,  prof: 3, fautes: 0.22, fenetre: 320 },
  { elo: 1700, ms: 500,  prof: 3, fautes: 0.13, fenetre: 190 },
  { elo: 2000, ms: 800,  prof: 4, fautes: 0.07, fenetre: 110 },
  { elo: 2300, ms: 1400, prof: 5, fautes: 0.025, fenetre: 55 },
  { elo: 2500, ms: 2200, prof: 6, fautes: 0,    fenetre: 0 },
];

/* LES CHIFFRES A AFFICHER, tires de la table : une seule liste a tenir a jour. */
var EC_ELO_LISTE = EC_ELO.map(function (n) { return n.elo; });

/* LE PALIER D'UN ELO DEMANDE — le plus proche, et jamais `undefined`. Un niveau inconnu
 * (une vieille sauvegarde, une faute de frappe dans un script) doit donner un adversaire
 * jouable, pas un plantage au premier coup. */
function ecIaNiveau(elo) {
  var garde = EC_ELO[4], ecart = Infinity;
  for (var k = 0; k < EC_ELO.length; k++) {
    var d = Math.abs(EC_ELO[k].elo - (elo || 0));
    if (d < ecart) { ecart = d; garde = EC_ELO[k]; }
  }
  return garde;
}

/* LE COUP DE L'ADVERSAIRE A UN NIVEAU DONNE.
 *
 * L'OUVERTURE RESTE TIREE AU SORT MEME AU PLUS HAUT NIVEAU (les trois premiers coups,
 * fenetre de 40 centiemes). Sans ca, le palier 2500 rejoue la meme partie a l'identique
 * et on l'apprend par coeur en trois soirees — ce qui est une facon de perdre un
 * adversaire sans rien gagner en force. */
function ecIaCoupElo(e, elo) {
  var n = ecIaNiveau(elo);
  var r = ecIaRacine(e, n.ms, n.prof);
  if (!r.coups.length) return { coup: null, score: 0, prof: 0, niveau: n.elo };
  var top = r.coups[0];
  var fenetre = n.fenetre, fautes = n.fautes;
  if (e.coup <= 3) { fenetre = Math.max(fenetre, 40); fautes = Math.max(fautes, 0.75); }

  var choisi = top;
  if (fautes > 0 && Math.random() < fautes) {
    /* LES CANDIDATS SONT CEUX QUI TIENNENT DANS LA FENETRE. On tire parmi EUX, le
     * meilleur compris : exclure le premier forcerait la faute a chaque fois qu'elle
     * tombe, et un debutant joue quand meme le bon coup la plupart du temps.
     *
     * LES SCORES SONT BORNES A ±20 PIONS AVANT D'ETRE COMPARES, et c'est la ligne qui
     * fait la difference entre un debutant credible et un debutant qui mate toujours.
     * Un mat vaut 99 999 : aucune fenetre, meme de dix pions, n'y laisse entrer un coup
     * qui ne mate pas — le palier 200 Elo trouvait donc TOUS les mats en un, mesure a
     * 50 % de coups parfaits la ou on en voulait 20. Borner ramene le mat a +20 pions,
     * et un debutant peut de nouveau passer a cote. */
    var cands = [], borne = function (v) { return Math.max(-2000, Math.min(2000, v)); };
    var haut = borne(top.score);
    for (var k = 0; k < r.coups.length; k++) {
      if (borne(r.coups[k].score) >= haut - fenetre) cands.push(r.coups[k]);
    }
    if (cands.length) choisi = cands[Math.floor(Math.random() * cands.length)];
  }
  return {
    coup: choisi.coup, score: choisi.score, prof: r.prof,
    noeuds: r.noeuds, niveau: n.elo,
  };
}

/* ANALYSER UNE POSITION : le meme calcul, sans hasard, et c'est le SCORE qui interesse
 * le debrief autant que le coup. Il est rendu du point de vue des BLANCS (la convention
 * du fichier), alors que la recherche travaille du point de vue du trait. */
function ecIaAnalyse(e, ms) {
  var r = ecIaCoup(e, ms || 300, false, 0);
  return {
    coup: r.coup, prof: r.prof, noeuds: r.noeuds,
    score: (e.trait === 'blanc' ? 1 : -1) * r.score,
  };
}

/* ANALYSE DETAILEE POUR LE BOUTON INFOS - détecte les menaces et risques */
function ecIaAnalyseDetaillee(e) {
  var menaces = [];
  var piecesNonProteger = [];
  var piecesAttaquees = [];
  var piecesAttaquant = [];
  var camp = e.trait;
  var adversaire = camp === 'blanc' ? 'noir' : 'blanc';
  
  // Parcourir toutes les cases
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (!p) continue;
    
    var couleur = ecCouleur(p);
    var type = p.toUpperCase();
    
    // Vérifier si la pièce est attaquée par l'adversaire
    var estAttaquee = ecIaCaseAttaquee(e, i, adversaire);
    
    if (couleur === camp) {
      // Pièces du camp au trait
      if (estAttaquee) {
        piecesAttaquees.push({case: i, piece: p, nom: ecNom(i)});
        
        // Vérifier si la pièce est protégée
        var estProteger = ecIaCaseProteger(e, i, camp);
        if (!estProteger) {
          piecesNonProteger.push({case: i, piece: p, nom: ecNom(i), valeur: EC_IA_VAL[type]});
        }
      }
      
      // Vérifier si la pièce attaque des pièces adverses
      var tousCoups = ecPseudo(e, i);
      for (var j = 0; j < tousCoups.length; j++) {
        if (tousCoups[j].prise) {
          piecesAttaquant.push({
            case: i, 
            piece: p, 
            nom: ecNom(i),
            attaque: tousCoups[j].vers,
            prise: tousCoups[j].prise,
            nomPrise: ecNom(tousCoups[j].vers)
          });
        }
      }
    }
  }
  
  // Détecter les menaces spécifiques
  // 1. Pièces non protégées (en prise)
  if (piecesNonProteger.length > 0) {
    menaces.push({
      type: 'pieceNonProteger',
      titre: 'Pièces en prise non protégées',
      details: piecesNonProteger.map(function(p) {
        return ecNom(p.case) + ' (' + (p.piece < 'a' ? p.piece.toUpperCase() : p.piece.toUpperCase()) + ') - valeur: ' + (p.valeur/100) + ' pion';
      })
    });
  }
  
  // 2. Pièces attaquées
  if (piecesAttaquees.length > 0) {
    menaces.push({
      type: 'pieceAttaquee',
      titre: 'Pièces attaquées',
      details: piecesAttaquees.map(function(p) {
        return ecNom(p.case) + ' (' + (p.piece < 'a' ? p.piece.toUpperCase() : p.piece.toUpperCase()) + ')';
      })
    });
  }
  
  // 3. Pièces qui attaquent
  if (piecesAttaquant.length > 0) {
    menaces.push({
      type: 'pieceAttaquant',
      titre: 'Pièces qui attaquent',
      details: piecesAttaquant.map(function(p) {
        return ecNom(p.case) + ' (' + (p.piece < 'a' ? p.piece.toUpperCase() : p.piece.toUpperCase()) + ') → ' + ecNom(p.attaque);
      })
    });
  }
  
  // 4. Détecter les fourchettes potentielles
  var fourchettes = ecIaDetecterFourchettes(e, camp);
  if (fourchettes.length > 0) {
    menaces.push({
      type: 'fourchette',
      titre: 'Fourchettes possibles',
      details: fourchettes
    });
  }
  
  // 5. Détecter les clouages
  var clouages = ecIaDetecterClouages(e, camp);
  if (clouages.length > 0) {
    menaces.push({
      type: 'clouage',
      titre: 'Pièces clouées',
      details: clouages
    });
  }
  
  // 6. Détecter les menaces de mat
  var menacesMat = ecIaMenaceMat(e, camp);
  if (menacesMat.length > 0) {
    menaces.push({
      type: 'menaceMat',
      titre: 'Menaces de mat',
      details: menacesMat
    });
  }
  
  // 7. Évaluer la sécurité du roi
  var securiteRoi = ecIaSecuriteRoi(e, camp);
  if (securiteRoi) {
    menaces.push({
      type: 'securiteRoi',
      titre: 'Sécurité du roi',
      details: [securiteRoi]
    });
  }
  
  return {
    menaces: menaces,
    piecesNonProteger: piecesNonProteger,
    piecesAttaquees: piecesAttaquees,
    piecesAttaquant: piecesAttaquant,
    score: ecIaEval(e)
  };
}

/* Vérifier si une case est attaquée par un camp */
function ecIaCaseAttaquee(e, caseIdx, parCamp) {
  // Méthode simple : vérifier si une pièce adverse peut capturer sur cette case
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (!p || ecCouleur(p) !== parCamp) continue;
    
    var coups = ecPseudo(e, i);
    for (var j = 0; j < coups.length; j++) {
      if (coups[j].vers === caseIdx) {
        return true;
      }
    }
  }
  
  return false;
}

/* Vérifier si une case est protégée par un camp */
function ecIaCaseProteger(e, caseIdx, parCamp) {
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (!p || ecCouleur(p) !== parCamp) continue;
    
    var coups = ecCoupsDe(e, i);
    for (var j = 0; j < coups.length; j++) {
      if (coups[j].vers === caseIdx) {
        return true;
      }
    }
  }
  return false;
}

/* Détecter les fourchettes */
function ecIaDetecterFourchettes(e, camp) {
  var fourchettes = [];
  var adversaire = camp === 'blanc' ? 'noir' : 'blanc';
  
  // Parcourir les cavaliers et les pions (qui peuvent faire des fourchettes)
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (!p || ecCouleur(p) !== camp) continue;
    
    var type = p.toUpperCase();
    if (type !== 'N' && type !== 'P') continue;
    
    var tousCoups = ecPseudo(e, i);
    var piecesAttaquees = [];
    
    for (var j = 0; j < tousCoups.length; j++) {
      if (tousCoups[j].prise && e.plateau[tousCoups[j].vers]) {
        piecesAttaquees.push({
          case: tousCoups[j].vers,
          piece: e.plateau[tousCoups[j].vers]
        });
      }
    }
    
    // Si on attaque au moins 2 pièces, c'est une fourchette potentielle
    if (piecesAttaquees.length >= 2) {
      fourchettes.push(ecNom(i) + ' (' + (p < 'a' ? p.toUpperCase() : p.toUpperCase()) + ') menace ' + 
        piecesAttaquees.map(function(p) { return ecNom(p.case); }).join(' et '));
    }
  }
  
  return fourchettes;
}

/* Détecter les clouages */
function ecIaDetecterClouages(e, camp) {
  var clouages = [];
  var adversaire = camp === 'blanc' ? 'noir' : 'blanc';
  
  // Trouver le roi
  var roiCase = -1;
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (p && p.toUpperCase() === 'K' && ecCouleur(p) === camp) {
      roiCase = i;
      break;
    }
  }
  
  if (roiCase === -1) return clouages;
  
  // Pour chaque pièce du camp, vérifier si elle est clouée
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (!p || ecCouleur(p) !== camp || i === roiCase) continue;
    
    // Vérifier si la pièce est sur la même ligne/diagonale que le roi
    var roiRang = ecRang(roiCase);
    var roiCol = ecCol(roiCase);
    var pieceRang = ecRang(i);
    var pieceCol = ecCol(i);
    
    var memeLigne = roiRang === pieceRang;
    var memeColonne = roiCol === pieceCol;
    var memeDiagonale = Math.abs(roiRang - pieceRang) === Math.abs(roiCol - pieceCol);
    
    if (memeLigne || memeColonne || memeDiagonale) {
      // Vérifier s'il y a une pièce adverse entre le roi et cette pièce
      var entre = ecIaCasesEntre(roiCase, i);
      var pieceClouante = null;
      
      for (var j = 0; j < entre.length; j++) {
        var pEntre = e.plateau[entre[j]];
        if (pEntre && ecCouleur(pEntre) === adversaire) {
          pieceClouante = pEntre;
          break;
        }
      }
      
      if (pieceClouante) {
        // Vérifier si la pièce adverse peut capturer notre pièce
        var tousCoupsAdversaire = ecPseudo(e, entre[0]); // Simplification
        for (var k = 0; k < tousCoupsAdversaire.length; k++) {
          if (tousCoupsAdversaire[k].vers === i) {
            clouages.push(ecNom(i) + ' (' + (p < 'a' ? p.toUpperCase() : p.toUpperCase()) + ') est clouée par ' + 
              ecNom(entre[0]) + ' (' + (pieceClouante < 'a' ? pieceClouante.toUpperCase() : pieceClouante.toUpperCase()) + ')');
            break;
          }
        }
      }
    }
  }
  
  return clouages;
}

/* Trouver les cases entre deux cases */
function ecIaCasesEntre(de, vers) {
  var cases = [];
  var dr = ecRang(vers) - ecRang(de);
  var dc = ecCol(vers) - ecCol(de);
  
  var pasR = dr === 0 ? 0 : (dr > 0 ? 1 : -1);
  var pasC = dc === 0 ? 0 : (dc > 0 ? 1 : -1);
  
  var r = ecRang(de) + pasR;
  var c = ecCol(de) + pasC;
  
  while (r !== ecRang(vers) || c !== ecCol(vers)) {
    cases.push(ecIdx(r, c));
    r += pasR;
    c += pasC;
  }
  
  return cases;
}

/* Détecter les menaces de mat */
function ecIaMenaceMat(e, camp) {
  var menaces = [];
  var adversaire = camp === 'blanc' ? 'noir' : 'blanc';
  
  // Vérifier si l'adversaire peut mater en un coup
  var coupsAdversaire = ecCoups(e);
  for (var i = 0; i < coupsAdversaire.length; i++) {
    var c = coupsAdversaire[i];
    if (ecCouleur(e.plateau[c.de]) !== adversaire) continue;
    
    var etatApres = ecJoue(e, c);
    if (ecEnEchec(etatApres) && !ecCoups(etatApres).length) {
      menaces.push('Mat en 1 coup: ' + ecNom(c.de) + ' → ' + ecNom(c.vers));
    }
  }
  
  return menaces;
}

/* Évaluer la sécurité du roi */
function ecIaSecuriteRoi(e, camp) {
  var roiCase = -1;
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (p && p.toUpperCase() === 'K' && ecCouleur(p) === camp) {
      roiCase = i;
      break;
    }
  }
  
  if (roiCase === -1) return null;
  
  // Vérifier si le roi est attaqué
  var enEchec = ecEnEchec(e);
  if (enEchec) {
    return 'Roi en ÉCHEC - doit parer immédiatement';
  }
  
  // Compter les cases de fuite
  var casesFuite = 0;
  var tousCoupsRoi = ecPseudo(e, roiCase);
  for (var i = 0; i < tousCoupsRoi.length; i++) {
    var c = tousCoupsRoi[i];
    var testEtat = ecJoue(e, c);
    if (!ecEnEchec(testEtat)) {
      casesFuite++;
    }
  }
  
  if (casesFuite === 0) {
    return 'Roi sans case de fuite - attention au mat';
  } else if (casesFuite <= 2) {
    return 'Roi avec peu de cases de fuite (' + casesFuite + ')';
  } else {
    return 'Roi en sécurité avec ' + casesFuite + ' cases de fuite';
  }
}

/* LA NOTE D'UN COUP. `perte` est en centiemes de pion, du point de vue de CELUI QUI A
 * JOUE : la difference entre ce que valait la position avant son coup et ce qu'elle vaut
 * apres. Les seuils sont ceux qu'on lit partout, et ils ont une logique : un demi-pion
 * perdu est une imprecision, un pion et demi une erreur, trois pions une piece donnee.
 *
 * `memeCoup` passe avant tout le reste : si c'est exactement le coup que le moteur avait
 * choisi, la perte est nulle par construction et dire « excellent » serait tiede. */
function ecIaClasse(perte, memeCoup) {
  if (memeCoup) return 'meilleur';
  if (perte < 20) return 'excellent';
  if (perte < 50) return 'bon';
  if (perte < 120) return 'imprecision';
  if (perte < 300) return 'erreur';
  return 'gaffe';
}

/* LES TROIS NIVEAUX, et ce qu'ils valent vraiment : deux plis ne voient que la riposte
 * immediate (il pend ses pieces des que la menace est en deux temps), quatre plis
 * punissent toutes les fautes grossieres, six plis gagnent contre la plupart des
 * joueurs du dimanche. Le temps est un plafond, pas une duree : en finale, la recherche
 * finit avant. */
var EC_IA_NIVEAUX = {
  facile: { ms: 200, prof: 2, alea: true },
  normal: { ms: 700, prof: 4, alea: true },
  fort: { ms: 2500, prof: 6, alea: false },
};

var EC_IA_MOTS = {
  meilleur: 'le meilleur coup', excellent: 'excellent', bon: 'bon',
  imprecision: 'imprécision', erreur: 'erreur', gaffe: 'gaffe',
};

/* ================================================================
 * LE COACH — analyse la position et explique en francais pourquoi
 * un coup peut etre ameliore, et comment.
 *
 * `ecIaCoach(etatAvant, coupJoue, meilleurCoup, perte)` recoit la
 * position AVANT le coup de l'humain, le coup qu'il a joue, le
 * meilleur coup trouve par le moteur, et la perte en centiemes de
 * pion. Il rend un objet avec cinq champs, tous en texte clair :
 *
 *   bilan       — une phrase qui resume le coup
 *   forces      — tableau de points forts de la position
 *   faiblesses  — tableau de points faibles
 *   explication — pourquoi le meilleur coup est meilleur
 *   conseil     — une recommandation pour la suite
 *
 * L'analyse porte sur des criteres simples et explicables : le
 * controle du centre, le developpement des pieces, la securite du
 * roi, l'activite des pieces, et les menaces materielles. Rien de
 * technique — des phrases qu'un joueur comprend.
 * ================================================================ */

/* LES NOMS DES PIECES EN FRANCAIS, pour les phrases du coach. */
var EC_IA_NOMS_FR = {
  P: 'pion', N: 'cavalier', B: 'fou', R: 'tour', Q: 'dame', K: 'roi',
};

/* Le centre : les quatre cases centrales, plus les cases autour. */
var EC_IA_CENTRE = [27, 28, 35, 36];  // d4, e4, d5, e5 (index 0-63, rang 0 = rang 8)
var EC_IA_CENTRE_ETENDU = [19, 20, 21, 22, 27, 28, 29, 30, 35, 36, 37, 38, 43, 44, 45, 46];

/* Verifier si une case est dans le centre. */
function ecIaEstCentre(i) {
  return EC_IA_CENTRE.indexOf(i) >= 0;
}

/* Compter combien de cases du centre sont controlees par un camp.
 * « Controler » = une piece de ce camp peut aller sur cette case. */
function ecIaControleCentre(e, camp) {
  var controle = 0;
  var coups = ecPseudo(e, camp);
  var casesAtteintes = {};
  for (var i = 0; i < coups.length; i++) {
    casesAtteintes[coups[i].vers] = true;
  }
  for (var j = 0; j < EC_IA_CENTRE.length; j++) {
    if (casesAtteintes[EC_IA_CENTRE[j]]) controle++;
  }
  return controle;
}

/* Compter les pieces developpees (cavaliers et fous sortis de leur case de depart).
 * Index des cases : a1=56, b1=57, c1=58, d1=59, e1=60, f1=61, g1=62, h1=63
 *                   a8=0,  b8=1,  c8=2,  d8=3,  e8=4,  f8=5,  g8=6,  h8=7 */
function ecIaPiecesDeveloppees(e, camp) {
  var dev = 0;
  var casesDepart = camp === 'blanc'
    ? { N: [57, 62], B: [58, 61] }   // b1, g1, c1, f1
    : { N: [1, 6], B: [2, 5] };     // b8, g8, c8, f8
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (!p || ecCouleur(p) !== camp) continue;
    var t = p.toUpperCase();
    if (t === 'N' || t === 'B') {
      var estDepart = false;
      var cases = casesDepart[t];
      for (var j = 0; j < cases.length; j++) {
        if (cases[j] === i) { estDepart = true; break; }
      }
      if (!estDepart) dev++;
    }
  }
  return dev;
}

/* Verifier si le roi a roque (se trouve sur g1/c1 ou g8/c8). */
function ecIaARoque(e, camp) {
  var posRoi = -1;
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (p && p.toUpperCase() === 'K' && ecCouleur(p) === camp) { posRoi = i; break; }
  }
  if (posRoi < 0) return false;
  // g1=6, c1=2, g8=62, c8=58
  return posRoi === 6 || posRoi === 2 || posRoi === 62 || posRoi === 58;
}

/* Compter les pions du camp qui sont sur leur rangée de depart (non avances). */
function ecIaPionsNonAvances(e, camp) {
  var nb = 0;
  var rangDepart = camp === 'blanc' ? 1 : 6; // rang 1 (index) = rang 7, rang 6 = rang 2
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (p && p.toUpperCase() === 'P' && ecCouleur(p) === camp) {
      var rang = Math.floor(i / 8);
      if (rang === rangDepart) nb++;
    }
  }
  return nb;
}

/* Detecter les pions isoles (sans pion ami sur les colonnes voisines). */
function ecIaPionsIsoles(e, camp) {
  var isoles = [];
  for (var i = 0; i < 64; i++) {
    var p = e.plateau[i];
    if (!p || p.toUpperCase() !== 'P' || ecCouleur(p) !== camp) continue;
    var col = i % 8;
    var aVoisin = false;
    // Chercher un pion ami sur les colonnes voisines
    for (var j = 0; j < 64; j++) {
      var p2 = e.plateau[j];
      if (!p2 || p2.toUpperCase() !== 'P' || ecCouleur(p2) !== camp) continue;
      var col2 = j % 8;
      if (Math.abs(col2 - col) === 1) { aVoisin = true; break; }
    }
    if (!aVoisin) isoles.push(ecNom(i));
  }
  return isoles;
}

/* Compter les pieces actives (qui ont au moins un coup possible). */
function ecIaPiecesActives(e, camp) {
  var actives = 0;
  var coups = ecPseudo(e, camp);
  var piecesAvecCoups = {};
  for (var i = 0; i < coups.length; i++) {
    piecesAvecCoups[coups[i].de] = true;
  }
  for (var k in piecesAvecCoups) actives++;
  return actives;
}

/* FONCTION PRINCIPALE DU COACH. */
function ecIaCoach(etatAvant, coupJoue, meilleurCoup, perte, campHumain) {
  var coach = {
    bilan: '',
    forces: [],
    faiblesses: [],
    explication: '',
    conseil: '',
  };

  var adv = campHumain === 'blanc' ? 'noir' : 'blanc';
  var notationJoue = coupJoue ? ecNotation(etatAvant, coupJoue) : '?';
  var notationMeilleure = meilleurCoup ? ecNotation(etatAvant, meilleurCoup) : '?';

  // --- 1. BILAN DU COUP ---
  var pertePions = (perte / 100).toFixed(2).replace('.', ',');
  if (perte <= 0) {
    coach.bilan = 'Tu as joué ' + notationJoue + ' — un bon coup, tu ne perds rien.';
  } else if (perte < 50) {
    coach.bilan = 'Tu as joué ' + notationJoue + ' — un coup correct, tu perds ' + pertePions + ' pion.';
  } else if (perte < 120) {
    coach.bilan = 'Tu as joué ' + notationJoue + ' — une imprécision, tu perds ' + pertePions + ' pion.';
  } else if (perte < 300) {
    coach.bilan = 'Tu as joué ' + notationJoue + ' — une erreur, tu perds ' + pertePions + ' pion.';
  } else {
    coach.bilan = 'Tu as joué ' + notationJoue + ' — une gaffe, tu perds ' + pertePions + ' pion !';
  }

  // --- 2. FORCES DE LA POSITION ---
  var controleCentre = ecIaControleCentre(etatAvant, campHumain);
  if (controleCentre >= 3) {
    coach.forces.push('Tu contrôles bien le centre (' + controleCentre + '/4 cases)');
  } else if (controleCentre >= 2) {
    coach.forces.push('Tu as une présence au centre (' + controleCentre + '/4 cases)');
  }

  var piecesDev = ecIaPiecesDeveloppees(etatAvant, campHumain);
  if (piecesDev >= 3) {
    coach.forces.push('Tes pièces sont bien développées (' + piecesDev + '/4 sorties)');
  } else if (piecesDev >= 2) {
    coach.forces.push('Tu as développé ' + piecesDev + ' pièces sur 4');
  }

  if (ecIaARoque(etatAvant, campHumain)) {
    coach.forces.push('Ton roi est en sécurité (tu as roqué)');
  }

  var piecesActives = ecIaPiecesActives(etatAvant, campHumain);
  if (piecesActives >= 10) {
    coach.forces.push('Tes pièces sont actives (' + piecesActives + ' peuvent bouger)');
  }

  // Avantage matériel
  var evalMat = ecIaEval(etatAvant);
  var scoreAbs = Math.abs(evalMat);
  if (scoreAbs > 100) {
    var campAvantage = (evalMat > 0) === (campHumain === 'blanc') ? 'toi' : "l'adversaire";
    coach.forces.push(campAvantage === 'toi'
      ? 'Tu as un avantage matériel (' + (scoreAbs / 100).toFixed(1).replace('.', ',') + ' pion)'
      : "L'adversaire a un avantage matériel (" + (scoreAbs / 100).toFixed(1).replace('.', ',') + ' pion)');
  }

  // --- 3. FAIBLESSES DE LA POSITION ---
  var analyse = ecIaAnalyseDetaillee(etatAvant);

  // Pièces en prise non protégées
  if (analyse.piecesNonProteger && analyse.piecesNonProteger.length > 0) {
    var pnp = analyse.piecesNonProteger[0];
    var nomPiece = EC_IA_NOMS_FR[pnp.piece.toUpperCase()] || 'pièce';
    coach.faiblesses.push('Ton ' + nomPiece + ' en ' + pnp.nom + ' est en prise et non défendu');
  }

  // Pièces attaquées
  if (analyse.piecesAttaquees && analyse.piecesAttaquees.length > 0) {
    var pa = analyse.piecesAttaquees[0];
    var nomPiece2 = EC_IA_NOMS_FR[pa.piece.toUpperCase()] || 'pièce';
    coach.faiblesses.push('Ton ' + nomPiece2 + ' en ' + pa.nom + ' est attaqué');
  }

  // Pions non avancés (développement lent)
  var pionsNonAvances = ecIaPionsNonAvances(etatAvant, campHumain);
  if (pionsNonAvances >= 6 && etatAvant.coup > 10) {
    coach.faiblesses.push('Tu as encore ' + pionsNonAvances + ' pions sur leur case de départ');
  }

  // Pions isolés
  var isoles = ecIaPionsIsoles(etatAvant, campHumain);
  if (isoles.length > 0) {
    coach.faiblesses.push('Tu as ' + isoles.length + ' pion(s) isolé(s) en ' + isoles.join(', '));
  }

  // Roi non roqué en milieu de partie
  if (!ecIaARoque(etatAvant, campHumain) && etatAvant.coup > 8 && etatAvant.coup < 30) {
    coach.faiblesses.push('Ton roi n\'a pas encore roqué, il est exposé au centre');
  }

  // Pièces non développées
  if (piecesDev < 2 && etatAvant.coup > 6) {
    coach.faiblesses.push('Tes cavaliers et fous ne sont pas encore sortis');
  }

  // --- 4. EXPLICATION : pourquoi le meilleur coup est meilleur ---
  if (meilleurCoup && coupJoue && meilleurCoup.de === coupJoue.de && meilleurCoup.vers === coupJoue.vers) {
    coach.explication = 'C\'est exactement le coup que je recommandais — rien à redire !';
  } else if (meilleurCoup) {
    // Analyser ce que fait le meilleur coup
    var pieceJouee = etatAvant.plateau[meilleurCoup.de];
    var typePiece = pieceJouee ? pieceJouee.toUpperCase() : '?';
    var nomPieceM = EC_IA_NOMS_FR[typePiece] || 'pièce';
    var caseArrivee = ecNom(meilleurCoup.vers);
    var caseDepart = ecNom(meilleurCoup.de);

    var explications = [];

    // Le meilleur coup prend une pièce ?
    if (meilleurCoup.prise) {
      var piecePrise = etatAvant.plateau[meilleurCoup.vers];
      var nomPrise = EC_IA_NOMS_FR[piecePrise ? piecePrise.toUpperCase() : '?'] || 'pièce';
      explications.push('il capture ton ' + nomPrise + ' en ' + caseArrivee);
    }

    // Le meilleur coup va au centre ?
    if (ecIaEstCentre(meilleurCoup.vers)) {
      explications.push('il renforce ton contrôle du centre en ' + caseArrivee);
    }

    // Le meilleur coup développe une pièce ?
    if ((typePiece === 'N' || typePiece === 'B') &&
        ((campHumain === 'blanc' && meilleurCoup.de >= 0 && meilleurCoup.de <= 7) ||
         (campHumain === 'noir' && meilleurCoup.de >= 56 && meilleurCoup.de <= 63))) {
      explications.push('il développe ton ' + nomPieceM + ' de ' + caseDepart);
    }

    // Le meilleur coup attaque une pièce adverse ?
    var coupsApres = ecPseudo(etatAvant, adv);
    var attaque = false;
    for (var i = 0; i < coupsApres.length; i++) {
      if (coupsApres[i].de === meilleurCoup.vers) { attaque = true; break; }
    }
    // Vérifier si le meilleur coup attaque quelque chose
    var etatApresMeilleur = ecApplique(etatAvant, meilleurCoup);
    var coupsAdvApres = ecPseudo(etatApresMeilleur, adv);
    var menaceTrouvee = false;
    for (var j = 0; j < coupsAdvApres.length; j++) {
      var cible = etatApresMeilleur.plateau[coupsAdvApres[j].vers];
      if (cible && ecCouleur(cible) === campHumain) { menaceTrouvee = true; break; }
    }
    // En fait, on veut savoir si NOTRE meilleur coup crée une menace
    var etatApres = ecApplique(etatAvant, meilleurCoup);
    var nosCoups = ecPseudo(etatApres, campHumain);
    for (var k = 0; k < nosCoups.length; k++) {
      if (nosCoups[k].prise) {
        explications.push('il menace de prendre en ' + ecNom(nosCoups[k].vers));
        break;
      }
    }

    if (explications.length > 0) {
      // Retirer le "il" au début de chaque explication pour éviter "parce qu'il il"
      var explNettoyees = explications.map(function(ex) {
        return ex.replace(/^il /, '');
      });
      coach.explication = notationMeilleure + ' est meilleur parce qu\'il ' + explNettoyees.join(' et ') + '.';
    } else {
      coach.explication = notationMeilleure + ' est meilleur : il améliore ta position plus efficacement que ' + notationJoue + '.';
    }
  } else {
    coach.explication = 'Continue comme ça, ce coup est solide.';
  }

  // --- 5. CONSEIL POUR LA SUITE ---
  var conseils = [];

  if (!ecIaARoque(etatAvant, campHumain) && etatAvant.coup < 20) {
    conseils.push('Pense à roquer pour mettre ton roi en sécurité');
  }

  if (piecesDev < 3 && etatAvant.coup < 15) {
    conseils.push('Développe tes cavaliers et fous, ils sont encore sur leur case de départ');
  }

  if (controleCentre < 2) {
    conseils.push('Occupe le centre avec tes pions (d4, e4, d5, e5)');
  }

  if (analyse.piecesNonProteger && analyse.piecesNonProteger.length > 0) {
    conseils.push('Protège tes pièces en prise ou déplace-les');
  }

  if (isoles.length > 0) {
    conseils.push('Évite les pions isolés, ils sont difficiles à défendre');
  }

  // Conseil par défaut selon la phase de jeu
  if (etatAvant.coup < 10) {
    conseils.push('En ouverture : contrôle le centre, développe tes pièces, roque rapidement');
  } else if (etatAvant.coup < 30) {
    conseils.push('En milieu de jeu : améliore tes pièces, crée des menaces, protège ton roi');
  } else {
    conseils.push('En finale : active ton roi, pousse tes pions passés, centralise tes pièces');
  }

  coach.conseil = conseils.slice(0, 2).join('. ') + '.';

  return coach;
}

/* ANALYSE COMPLETE — les trois angles demandés par Antoine, en une fois :
 *   1. TACTIQUE    — le POURQUOI immédiat (menace, clouage, pièce en prise)
 *   2. STRATEGIQUE — le PLAN (centre, développement, attaque d'aile)
 *   3. VARIANTE    — le « et si » sur 2-3 coups (meilleur coup + réponse adverse)
 *
 * Retourne { tactique, strategique, variante } — trois phrases, une par angle.
 */
function ecIaAnalyseComplete(etatAvant, coupJoue, meilleurCoup, perte, campHumain) {
  var adv = campHumain === 'blanc' ? 'noir' : 'blanc';
  var out = { tactique: '', strategique: '', variante: '' };

  if (!coupJoue) { out.tactique = 'Aucun coup joué.'; return out; }

  var etatApres = ecJoue(etatAvant, coupJoue);
  var notCoup = ecNotation(etatAvant, coupJoue);
  var notMeilleur = meilleurCoup ? ecNotation(etatAvant, meilleurCoup) : null;

  // --- 1. TACTIQUE : qu'est-ce qui se passe MAINTENANT sur l'échiquier ? ---
  var tactiqueParts = [];

  // Pièces du camp humain attaquées et non défendues après le coup
  var analyseApres = ecIaAnalyseDetaillee(etatApres);
  if (analyseApres.piecesNonProteger && analyseApres.piecesNonProteger.length > 0) {
    var pnp = analyseApres.piecesNonProteger[0];
    var nomPnp = EC_IA_NOMS_FR[pnp.piece.toUpperCase()] || 'pièce';
    tactiqueParts.push('ton ' + nomPnp + ' en ' + pnp.nom + ' est en prise et non défendu');
  }

  // Menaces créées par le coup joué (notre pièce attaque quelque chose)
  var nosCoups = ecPseudo(etatApres, campHumain);
  var menaces = [];
  for (var i = 0; i < nosCoups.length; i++) {
    if (nosCoups[i].prise) {
      var cible = etatApres.plateau[nosCoups[i].vers];
      if (cible) {
        var nomCible = EC_IA_NOMS_FR[cible.toUpperCase()] || 'pièce';
        menaces.push(nomCible + ' en ' + ecNom(nosCoups[i].vers));
      }
    }
  }
  if (menaces.length > 0) {
    tactiqueParts.push('tu menaces ' + menaces.slice(0, 2).join(' et '));
  }

  // Le coup laisse le roi en échec ?
  if (ecEnEchec(etatApres)) {
    tactiqueParts.push('ton roi est en échec');
  }

  // Manque une prise évidente ?
  var coupsAvant = ecCoups(etatAvant);
  var prisesManquees = [];
  for (var k = 0; k < coupsAvant.length; k++) {
    if (coupsAvant[k].prise && coupsAvant[k].de !== coupJoue.de) {
      var piecePrise = etatAvant.plateau[coupsAvant[k].vers];
      if (piecePrise) {
        var valPrise = EC_IA_VAL[piecePrise.toUpperCase()] || 0;
        if (valPrise >= 300) {  // au moins un cavalier/fou
          var nomPriseM = EC_IA_NOMS_FR[piecePrise.toUpperCase()] || 'pièce';
          prisesManquees.push(nomPriseM + ' en ' + ecNom(coupsAvant[k].vers));
        }
      }
    }
  }
  if (prisesManquees.length > 0 && !coupJoue.prise) {
    tactiqueParts.push('tu aurais pu prendre ' + prisesManquees[0]);
  }

  if (tactiqueParts.length > 0) {
    out.tactique = 'Après ' + notCoup + ', ' + tactiqueParts.join(', ') + '.';
  } else {
    out.tactique = 'Après ' + notCoup + ', aucune menace immédiate — le coup est solide tactiquement.';
  }

  // --- 2. STRATEGIQUE : à quoi sert ce coup dans le PLAN ? ---
  var stratParts = [];
  var pieceJouee = etatAvant.plateau[coupJoue.de];
  var typePiece = pieceJouee ? pieceJouee.toUpperCase() : '?';

  // Contrôle du centre
  if (ecIaEstCentre(coupJoue.vers)) {
    stratParts.push('occuper le centre (' + ecNom(coupJoue.vers) + ')');
  }

  // Développement
  if ((typePiece === 'N' || typePiece === 'B') &&
      ((campHumain === 'blanc' && coupJoue.de >= 48 && coupJoue.de <= 63) ||
       (campHumain === 'noir' && coupJoue.de >= 0 && coupJoue.de <= 15))) {
    stratParts.push('développer ton ' + (EC_IA_NOMS_FR[typePiece] || 'pièce'));
  }

  // Avance de pion central
  if (typePiece === 'P' && (ecCol(coupJoue.vers) === 3 || ecCol(coupJoue.vers) === 4)) {
    stratParts.push('pousser un pion central pour ouvrir le jeu');
  }

  // Rook
  if (typePiece === 'K' && Math.abs(coupJoue.vers - coupJoue.de) === 2) {
    stratParts.push('mettre ton roi en sécurité (roque)');
  }

  // Préparation d'attaque sur l'aile roi
  if (campHumain === 'blanc' && ecRang(coupJoue.vers) >= 5 && ecCol(coupJoue.vers) >= 4) {
    stratParts.push("se rapprocher de l'aile roi adverse");
  }
  if (campHumain === 'noir' && ecRang(coupJoue.vers) <= 2 && ecCol(coupJoue.vers) >= 4) {
    stratParts.push("se rapprocher de l'aile roi adverse");
  }

  if (stratParts.length > 0) {
    out.strategique = notCoup + ' sert à ' + stratParts.join(' et à ') + '.';
  } else {
    out.strategique = notCoup + ' améliore la position sans plan particulier — un coup de consolidation.';
  }

  // --- 3. VARIANTE : le « et si » sur 2-3 coups ---
  if (meilleurCoup && (meilleurCoup.de !== coupJoue.de || meilleurCoup.vers !== coupJoue.vers)) {
    var etatApresMeilleur = ecJoue(etatAvant, meilleurCoup);
    // Réponse de l'adversaire (son meilleur coup)
    var reponseAdv = ecIaCoup(etatApresMeilleur, 200, false, 2);
    if (reponseAdv && reponseAdv.coup) {
      var etatApresReponse = ecJoue(etatApresMeilleur, reponseAdv.coup);
      var notReponse = ecNotation(etatApresMeilleur, reponseAdv.coup);
      // Évaluer la position résultante
      var evalApres = ecIaEval(etatApresReponse);
      var evalActuelle = ecIaEval(etatApres);
      var diff = (campHumain === 'blanc' ? 1 : -1) * (evalApres - evalActuelle);

      var avantage = diff > 30 ? 'tu gagnes un avantage' :
                      diff > 0 ? 'tu gardes un léger avantage' :
                      diff > -30 ? 'la position reste équilibrée' :
                      'tu perds un peu';

      out.variante = 'Si tu avais joué ' + notMeilleur + ', l\'adversaire aurait répondu ' +
        notReponse + ' — ' + avantage + ' (' + (diff / 100).toFixed(1).replace('.', ',') + ' pion).';
    } else {
      out.variante = 'Si tu avais joué ' + notMeilleur + ', tu aurais gardé l\'initiative.';
    }
  } else {
    out.variante = notCoup + ' était le meilleur coup — aucune variante ne fait mieux.';
  }

  return out;
}

// Rendre les constantes et fonctions accessibles globalement pour index.html
if (typeof window !== 'undefined') {
  window.EC_IA_MOTS = EC_IA_MOTS;
  window.EC_IA_NIVEAUX = EC_IA_NIVEAUX;
  window.EC_IA_VAL = EC_IA_VAL;
  window.EC_IA_MAT = EC_IA_MAT;
  window.ecIaCoup = ecIaCoup;
  window.ecIaAnalyse = ecIaAnalyse;
  window.ecIaClasse = ecIaClasse;
  window.ecIaAnalyseDetaillee = ecIaAnalyseDetaillee;
  window.ecIaCoach = ecIaCoach;
  window.ecIaAnalyseComplete = ecIaAnalyseComplete;
}

if (typeof module === 'object' && module.exports) {
  module.exports = {
    ecIaEval: ecIaEval, ecIaCoup: ecIaCoup, ecIaAnalyse: ecIaAnalyse,
    ecIaClasse: ecIaClasse, ecIaCalme: ecIaCalme, EC_IA_MAT: EC_IA_MAT,
    EC_IA_NIVEAUX: EC_IA_NIVEAUX,
    EC_IA_MOTS: EC_IA_MOTS, EC_IA_VAL: EC_IA_VAL,
    ecIaCoach: ecIaCoach, ecIaAnalyseDetaillee: ecIaAnalyseDetaillee,
    ecIaAnalyseComplete: ecIaAnalyseComplete,
    ecIaRacine: ecIaRacine, ecIaMateriel: ecIaMateriel, ecIaSacrifie: ecIaSacrifie,
    EC_ELO: EC_ELO, EC_ELO_LISTE: EC_ELO_LISTE,
    ecIaNiveau: ecIaNiveau, ecIaCoupElo: ecIaCoupElo,
  };
}
