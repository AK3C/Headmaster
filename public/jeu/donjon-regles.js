'use strict';
/* ============================================================================
 * DONJON MYSTERE — LES REGLES
 *
 * Le jeu vit dans `public/jeu/`, a cote de la page qui l'accueille et non dedans :
 * `arcade.html` est le RAYON (la bibliotheque de cartouches, le coeur melonDS, le
 * client Showdown) et n'a rien a voir avec un roguelike. Les trois fichiers se
 * chargent DANS CET ORDRE et partagent la meme portee globale — ce sont des
 * `<script>` ordinaires, pas des modules :
 *
 *   donjon-regles.js  la carte, le tour, le combat, les niveaux, le peuplement
 *   donjon-rendu.js   les planches de sprites, les biomes, les tuiles, la lumiere
 *   donjon-ecran.js   la plaque du bas, le choix des heros, la sauvegarde, le stylet
 *
 * Tout y est declare en `var` et en `function` : un `const` au premier niveau
 * appartiendrait au SCRIPT et non a la page, et les deux autres fichiers ne le
 * verraient pas. C'est la seule contrainte de la decoupe, et elle est stricte.
 * =========================================================================== */

/* ========================================================== DONJON MYSTERE ===
 * Un roguelike au tour par tour, A DEUX SUR UN SEUL ECRAN : l'un au stylet, l'autre au
 * clavier. Trois decisions portent tout le reste.
 *
 * 1. LE TOUR EST PARTAGE. Le monde n'avance que lorsque LES DEUX ont joue. Ce n'est pas
 *    une contrainte technique, c'est ce qui rend le jeu a deux jouable : personne
 *    n'attend les reflexes de l'autre — c'est du tour par tour, pas de l'adresse — et
 *    surtout les deux heros restent a la MEME hauteur de temps, donc a portee d'un meme
 *    ecran. Avec deux horloges libres, ils seraient a deux etages l'un de l'autre au
 *    bout d'une minute.
 *
 * 2. L'ECRAN SE COUPE QUAND ILS S'ELOIGNENT, et se recolle tout seul quand ils se
 *    retrouvent. C'est la reponse a « on est trop loin » : ni laisse invisible qui
 *    interdirait d'explorer chacun de son cote, ni camera qui dezoome jusqu'a ce que les
 *    heros fassent deux pixels. Chaque moitie suit son joueur, et une fleche au bord dit
 *    ou est l'autre et a combien de cases. La coupure a de l'HYSTERESIS (on separe a
 *    une distance, on recolle deux cases plus tot) : sans elle, marcher sur la limite
 *    ferait clignoter l'ecran a chaque pas.
 *
 * 3. LES CHIFFRES SONT VRAIS. Especes, types, statistiques et attaques viennent du dex
 *    du simulateur qu'on heberge (`/api/pmd/monde`) ; les images, de SpriteCollab
 *    (`/api/pmd/f/...`). Rien n'est invente ici — et rien n'est bloquant : sans images,
 *    on joue avec des pastilles de couleur.
 */

var DJ = null;                 // la partie en cours, ou `null`
var DJ_MONDE = null;           // especes, attaques, table des types — tire une fois
var DJ_IMAGES = {};            // num -> { img, l, h, n }  (planche de marche)
var DJ_ANIM = 0;               // l'horloge du rendu

/* ONZE CASES DE LARGE, ET NON QUINZE. La case gagne un bon tiers, et le sprite avec :
 * une planche PMD fait 32x40 pixels, dessinee sur une case de 54 px elle rendait un
 * personnage haut comme un pouce. On voit moins de sol — c'est le prix, et il est juste :
 * un donjon se decouvre, il ne se lit pas comme une carte. */
var DJ_VUE = 11;               // largeur visee, en cases, pour une vue pleine
var DJ_PORTEE = 8;             // a quelle distance un ENNEMI repere sa proie, en cases
/* ON VOIT TOUT L'ETAGE. Le brouillard de ligne de vue donnait une bulle de torche au
 * milieu du noir sur un ecran qui montre onze cases de large. La carte est dessinee, elle
 * se lit — et ce qu'on y gagne en lisibilite, on ne le perd nulle part : les pieges
 * restent invisibles tant qu'on n'a pas marche dessus, et un ennemi ne voit toujours que
 * ce que `djVoit` lui laisse voir. Mettre a `false` rend la lampe-torche. */
var DJ_TOUT_VU = true;
var DJ_SEUIL = 9;              // au-dela, l'ecran se coupe

/* ------------------------------------------------------------------ le hasard ---
 * Reproductible : la meme graine rend le meme etage. C'est ce qui permet au banc de
 * verifier une carte, et a nous de rejouer un etage qui s'est mal passe. */
function djGraine(n) {
  var a = (n >>> 0) || 1;
  return function () {
    a ^= a << 13; a >>>= 0;
    a ^= a >>> 17;
    a ^= a << 5; a >>>= 0;
    return a / 4294967296;
  };
}

/* -------------------------------------------------------------------- la carte ---
 * Des salles, puis des couloirs en L entre leurs centres. Le couloir part TOUJOURS du
 * centre de la salle precedente vers celui de la suivante : c'est ce qui garantit que
 * tout se tient d'un seul tenant. Une carte ou une salle est injoignable est une partie
 * perdue d'avance — le banc verifie ce point par remplissage. */
function djCarte(graine, w, h) {
  var alea = djGraine(graine);
  var mur = new Uint8Array(w * h);
  mur.fill(1);
  var salles = [];
  for (var essai = 0; essai < 120 && salles.length < 7; essai++) {
    var sw = 4 + Math.floor(alea() * 5);
    var sh = 4 + Math.floor(alea() * 4);
    var sx = 1 + Math.floor(alea() * (w - sw - 2));
    var sy = 1 + Math.floor(alea() * (h - sh - 2));
    var cogne = false;
    for (var i = 0; i < salles.length; i++) {
      var s = salles[i];
      if (sx < s.x + s.w + 1 && sx + sw + 1 > s.x && sy < s.y + s.h + 1 && sy + sh + 1 > s.y) {
        cogne = true; break;
      }
    }
    if (cogne) continue;
    salles.push({ x: sx, y: sy, w: sw, h: sh });
  }
  var creuse = function (x, y) {
    if (x > 0 && y > 0 && x < w - 1 && y < h - 1) mur[y * w + x] = 0;
  };
  salles.forEach(function (s) {
    for (var y = s.y; y < s.y + s.h; y++) for (var x = s.x; x < s.x + s.w; x++) creuse(x, y);
  });
  for (var k = 1; k < salles.length; k++) {
    var a = djCentre(salles[k - 1]), b = djCentre(salles[k]);
    var dabord = alea() < 0.5;
    var x1 = a.x, y1 = a.y;
    if (dabord) {
      for (; x1 !== b.x; x1 += (b.x > x1 ? 1 : -1)) creuse(x1, y1);
      for (; y1 !== b.y; y1 += (b.y > y1 ? 1 : -1)) creuse(x1, y1);
    } else {
      for (; y1 !== b.y; y1 += (b.y > y1 ? 1 : -1)) creuse(x1, y1);
      for (; x1 !== b.x; x1 += (b.x > x1 ? 1 : -1)) creuse(x1, y1);
    }
    creuse(b.x, b.y);
  }
  return { w: w, h: h, mur: mur, salles: salles };
}

function djCentre(s) {
  return { x: Math.floor(s.x + s.w / 2), y: Math.floor(s.y + s.h / 2) };
}

/** Le CARRE de la distance entre deux cases. Le carre suffit pour comparer deux
 *  distances, et il evite une racine dans une boucle qui balaie une salle. */
function djD2(ax, ay, bx, by) { return (ax - bx) * (ax - bx) + (ay - by) * (ay - by); }

/**
 * QUI NAGE. Les types Eau, et eux seuls (8 octobre 2026, demande d'Antoine : « les types
 * eau doivent etre les seuls a pouvoir aller sur l'eau »).
 *
 * `types` EST EN ANGLAIS : il vient du releve du monde (`suite.t`), comme la table des
 * types et le STAB. Ecrire « Eau » ici aurait rendu faux pour tout le monde, en silence —
 * et un predicat qui rend toujours faux ressemble a une mare ordinaire.
 *
 * ET ON REGARDE LES DEUX TYPES, pas seulement le premier. Un Eau/Vol nage ; `djSuperFiche`
 * ne lit que `types[0]` parce qu'un objet Super s'equipe selon le type PRINCIPAL, ce qui
 * est une autre question. Ici c'est la meme regle que le STAB : le type est present ou il
 * ne l'est pas.
 */
function djNage(a) { return !!a && (a.types || []).indexOf('Water') >= 0; }

function djLibre(c, x, y) {
  if (!c || x < 0 || y < 0 || x >= c.w || y >= c.h) return false;
  return c.mur[y * c.w + x] === 0;
}

/** Les cases libres autour d'une case, diagonales comprises. */
function djAutour(c, x, y) {
  var out = [];
  for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    if (djLibre(c, x + dx, y + dy)) out.push({ x: x + dx, y: y + dy });
  }
  return out;
}

/* --------------------------------------------------------------- les directions ---
 * L'ordre des lignes d'une planche SpriteCollab : Sud, Sud-Est, Est, Nord-Est, Nord,
 * Nord-Ouest, Ouest, Sud-Ouest. Ce n'est pas un detail d'affichage — se tromper d'ordre
 * fait marcher le heros de dos quand il descend. */
function djLigne(dx, dy) {
  var t = { '0,1': 0, '1,1': 1, '1,0': 2, '1,-1': 3, '0,-1': 4, '-1,-1': 5, '-1,0': 6, '-1,1': 7 };
  var v = t[dx + ',' + dy];
  return v === undefined ? 0 : v;
}

/**
 * LE CLAVIER — lu en positions PHYSIQUES (`e.code`), jamais en lettres. Le bloc de neuf
 * touches en haut a gauche donne les huit directions, exactement comme le pave
 * numerique d'un roguelike. Sur un clavier francais ces touches portent
 * A Z E / Q S D / W X C ; sur un anglais, Q W E / A S D / Z X C. Lire `e.key` aurait
 * donne deux jeux de commandes differents selon le clavier branche.
 *
 * LA TOUCHE DU MILIEU DESCEND, elle n'attend plus. C'est la seule qui ne suivait pas
 * les deux conventions que TOUT LE MONDE a dans les doigts — ZQSD sur un clavier
 * francais, WASD sur un anglais — et ce sont les memes positions physiques dans les
 * deux cas (`KeyW` `KeyA` `KeyS` `KeyD`). La plaque du bas annoncait « clavier · ZQSD »
 * pendant que le S passait le tour : on appuyait pour descendre et le heros ne bougeait
 * pas, ce qui se lit comme un jeu qui ne repond pas.
 *
 * ON N'A RIEN PERDU : attendre se fait a la BARRE D'ESPACE, et au stylet en visant sa
 * propre case. Le bloc garde ses huit directions, X descend toujours comme le 2 du pave
 * numerique, et les fleches marchent partout.
 */
/** LA DIRECTION QUE DESIGNE UN VECTEUR — huit secteurs de 45 degres. Le doigt pointe
 *  n'importe ou sur la carte ; le heros, lui, ne connait que huit directions. */
function djDirVers(dx, dy) {
  var secteurs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  var k = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return secteurs[((k % 8) + 8) % 8];
}

/** LE POINT MORT, en part de case. La pointe posee SUR le heros ne le fait pas partir au
 *  hasard : elle passe le tour — c'est la seule facon d'attendre au stylet depuis que la
 *  rangee de boutons a ete rendue au donjon. Un tiers de case : il faut viser le
 *  personnage pour l'obtenir, on ne tombe pas dedans par accident. */
var DJ_MORT = 0.33;

function djTouche(code) {
  var t = {
    KeyQ: [-1, -1], KeyW: [0, -1], KeyE: [1, -1],
    KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0],
    KeyZ: [-1, 1], KeyX: [0, 1], KeyC: [1, 1],
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    Space: [0, 0],
  };
  return t[code] || null;
}

/* ------------------------------------------------------------------ les regles ---*/

function djPvMax(stats) { return Math.round((stats && stats.hp ? stats.hp : 50) * 1.4 + 20); }

/** Le produit des multiplicateurs de type. Deux types se cumulent, c'est la regle. */
function djEff(chart, typeAtt, typesDef) {
  var l = (chart && chart[typeAtt]) || {};
  var m = 1;
  for (var i = 0; i < (typesDef || []).length; i++) {
    if (l[typesDef[i]] !== undefined) m *= l[typesDef[i]];
  }
  return m;
}

/* LA CONSTANTE DE LA ROM : 39168/65536, soit 0,5977. C'est une fraction en virgule
 * fixe sur seize bits — la machine de la DS ne divisait pas —, on la garde telle quelle
 * pour que les nombres soient exactement ceux du jeu. */
var DJ_K = 39168 / 65536;
var DJ_STAB = 1.5;          // meme type que son lanceur, comme dans Explorers of Sky

/**
 * LES DEGATS, A LA FORMULE DE DONJON MYSTERE. Celle d'Explorers of Sky, telle que la
 * rendent les demonteurs de la ROM :
 *
 *   DMG = (A + P) x 39168/65536 − D/2 + 50 x ln(((A − D)/8 + L + 50) x 10) − 311
 *
 * Elle ne ressemble a celle des jeux principaux sur aucun des points qui comptent — et
 * ce sont precisement ces points-la qui faisaient qu'on mourait au premier coup :
 *
 * - l'attaque et la PUISSANCE s'ADDITIONNENT au lieu de se multiplier. Un gros coup ne
 *   se fait donc pas multiplier par une grosse attaque, et la courbe n'explose pas ;
 * - la defense SE SOUSTRAIT, a moitie, en points fixes. Ce n'est pas un diviseur qu'un
 *   `+ 20` finit par noyer : au niveau 50, une defense de 65 retire 32 points, soit la
 *   moitie du coup ;
 * - le NIVEAU porte les degats, par un logarithme. Tout le bloc `50 x ln(…) − 311` vaut
 *   `50 x ln(1 + (L + (A−D)/8) / 50)` : 5 points au niveau 5, 24 au niveau 30, 35 au
 *   niveau 50. C'est la principale source de croissance, et c'est exactement ce que
 *   l'ancienne formule n'avait pas — des degats PLATS du niveau 5 au niveau 50 pendant
 *   que la vie sextuplait, donc un heros de niveau 5 tue et tue en un coup.
 *
 * Les puissances suivent la meme echelle : celles de Donjon Mystere (1 a 60, Charge
 * vaut 6) et non celles de Showdown (40 a 120). Voir `lib/moves-pmd.json`. Verser les
 * secondes dans cette formule, ou la puissance s'AJOUTE en points de degats, c'est
 * frapper cinq fois trop fort.
 *
 * Mesure : un echange tient en deux ou trois coups DU NIVEAU 5 AU NIVEAU 50, au lieu de
 * 0,7 au debut et 2,5 a la fin.
 */
/* ============================================== LES STATUTS, ATTENUES ======
 * Le vrai jeu en a une dizaine, et un statut mal tombe termine une descente : on subit
 * la brulure jusqu'a la sortie, la paralysie mange un tour sur deux, le gel cinq
 * d'affilee. Ici il y en a QUATRE, et chacun est divise par deux :
 *
 *   — brulure et poison : 1/16 des PV max par tour, la ou ils en prennent 1/8 ;
 *   — paralysie : un tour sur TROIS, la ou c'est un sur deux ;
 *   — confusion : une frappe sur QUATRE a cote, la ou c'est une sur deux ;
 *   — la chance de poser est de 15 % (la moitie de leur ~30 %), la duree TOUJOURS de
 *     trois a six tours, et le gardien n'en prend que la moitie.
 *
 * NI GEL NI SOMMEIL PAR ATTAQUE : le sommeil reste ce qu'il est ici — le piege
 * soporifique et le dormeur du donjon — et le gel n'existe pas.
 *
 * DEUX REGLES QUI NE SE NEGOCIENT PAS.
 *   1. UN STATUT NE TUE JAMAIS. Les degats de fin de tour s'arretent a 1 PV, comme les
 *      pics : mourir d'une brulure posee douze tours plus tot, sans avoir croise
 *      personne, n'apprend rien et ne se voit meme pas venir.
 *   2. IL SE VOIT. Une pastille de couleur sur le portrait — sinon on subit sans
 *      comprendre, et « je perds des PV tout seul » est un bug pour celui qui joue.
 */
var DJ_STATUTS = {
  brulure: { nom: 'Brûlure', col: '#e8663d', signe: '🔥', use: 1, dit: 'est brûlé' },
  poison:  { nom: 'Poison', col: '#a864c8', signe: '☣', use: 1, dit: 'est empoisonné' },
  para:    { nom: 'Paralysie', col: '#e0c020', signe: '⚡', use: 0, dit: 'est paralysé' },
  confus:  { nom: 'Confusion', col: '#f76f88', signe: '✳', use: 0, dit: 'est confus' },
};
var DJ_STATUT_CHANCE = 0.15;   // la moitie de leur ~30 %
var DJ_STATUT_MIN = 3;         // toujours de trois...
var DJ_STATUT_MAX = 6;         // ... a six tours
var DJ_STATUT_USE = 16;        // 1/16 des PV max par tour, la ou ils prennent 1/8
var DJ_PARA_SUR = 3;           // un tour sur trois perdu, la ou c'est un sur deux
var DJ_CONFUS_SUR = 4;         // une frappe sur quatre a cote, la ou c'est une sur deux

/**
 * POSER UN STATUT. Appele par `djFrappe` quand l'attaque en porte un (`mv.statut`, qui
 * vient de la table de Showdown par `lib/moveset.js`).
 *
 * ON N'EN CUMULE PAS DEUX, et on ne remplace pas : le second serait invisible — une
 * seule pastille tient sur un portrait — et deux usures a la fois tuent une equipe sans
 * qu'elle ait rien vu venir.
 */
function djStatutPose(e, c, quoi, r) {
  if (!c || c.pv <= 0 || !DJ_STATUTS[quoi] || c.statut) return false;
  if ((r === undefined ? Math.random() : r) >= DJ_STATUT_CHANCE) return false;
  var duree = DJ_STATUT_MIN
    + Math.floor(Math.random() * (DJ_STATUT_MAX - DJ_STATUT_MIN + 1));
  // LE GARDIEN N'EN PREND QUE LA MOITIE : un boss paralyse six tours n'est plus un
  // combat, c'est une execution — et c'est le seul moment du donjon qui doit tenir.
  if (c.boss) duree = Math.max(1, Math.round(duree / 2));
  c.statut = { t: quoi, reste: duree };
  djDit(e, c.nom + ' ' + DJ_STATUTS[quoi].dit + ' !', c.k === 'joueur' ? 'mal' : '');
  return true;
}

/** Le statut d'un acteur, ou '' — lu partout ailleurs sans avoir a tester deux niveaux. */
function djStatut(a) { return (a && a.statut && a.statut.t) || ''; }

/**
 * CE QUI SE PAIE EN FIN DE TOUR : la brulure et le poison, un point sur seize, et le
 * compteur qui descend pour tout le monde. Jamais en dessous d'UN point de vie.
 */
function djStatutUse(e, a) {
  var s = a && a.statut;
  if (!s || a.pv <= 0) return;
  var d = DJ_STATUTS[s.t];
  if (d && d.use) {
    var perte = Math.max(1, Math.round(a.pvMax / DJ_STATUT_USE));
    // LE PLANCHER EST A UN : un statut ne tue jamais. Meme regle que les pics.
    var avant = a.pv;
    a.pv = Math.max(1, a.pv - perte);
    if (a.pv < avant) djFlotte(e, a, '−' + (avant - a.pv), d.col);
  }
  s.reste--;
  if (s.reste <= 0) {
    djDit(e, a.nom + ' se remet de sa ' + d.nom.toLowerCase() + '.', '');
    a.statut = null;
  }
}

/** LA PARALYSIE MANGE UN TOUR SUR TROIS. Rendue a part pour etre mesurable au banc :
 *  c'est un chiffre d'equilibre, il doit se lire sans fabriquer une partie. */
function djStatutBloque(a, r) {
  if (djStatut(a) !== 'para') return false;
  return (r === undefined ? Math.random() : r) < 1 / DJ_PARA_SUR;
}

/** LA CONFUSION ENVOIE UNE FRAPPE SUR QUATRE A COTE. */
function djStatutRate(a, r) {
  if (djStatut(a) !== 'confus') return false;
  return (r === undefined ? Math.random() : r) < 1 / DJ_CONFUS_SUR;
}

/* ================================================ LA PRECISION =============
 * Chaque attaque a une chance de toucher, et elle vaut pour TOUT LE MONDE — un rate
 * reserve au joueur serait une difficulte deguisee, un rate reserve a l'ennemi une
 * facilite. La chance vient de la table de la ROM (`lib/moves-pmd.json`), avec un
 * plancher a 70 % pose dans le tuyau (`lib/moveset.js`) : Danse-Fleurs est a 34 % chez
 * eux, et un tour sur trois perdu dans un donjon sans soin ne se paie pas comme dans un
 * combat classique ou l'on recommence.
 *
 * DEUX CHOSES QUI NE SE NEGOCIENT PAS. Un coup manque **consomme le tour et le PP** —
 * sinon rater ne coute rien et la precision n'est qu'une animation ; c'est deja vrai de
 * la confusion, et c'est la meme raison. Et les LUNETTES l'annulent : c'est l'objet tenu
 * qu'on avait ecrit sans le distribuer en livrant le sac, faute d'un rate a empecher.
 */
function djAtteint(a, mv, r) {
  if (a && a.tenu && a.tenu.t === 'lunettes') return true;
  var pr = (mv && mv.pr) || 100;
  if (pr >= 100) return true;
  return (r === undefined ? Math.random() * 100 : r) < pr;
}

/* =========================================== LES CRANS DE STATS ==============
 * LA MOITIE DU REPERTOIRE NE FAIT AUCUN DEGAT. Danse-Lames, Rugissement, Toile,
 * Grimace : elles changent les forces en presence, et c'est la moitie du vrai jeu. On
 * n'en prend QUE les crans de stats — les cinquante effets exotiques (protection,
 * substitut, copie) demandent chacun leur regle, pas un cran.
 *
 * CINQ STATS, ET ELLES SEULES : Attaque, Defense, Attaque Spe, Defense Spe, Vitesse. La
 * precision et l'esquive sont dehors — elles ont leur objectif a elles (12) et leur
 * tirage a elles (`djAtteint`), et les melanger ferait deux sources pour un meme chiffre.
 *
 * QUATRE DECISIONS QUI NE SE DEVINENT PAS.
 *
 *   1. UN CRAN VAUT ±20 %, ET L'ON VA DE −3 A +3. C'est LINEAIRE et non multiplicatif
 *      comme chez eux (x1,5 / x2 / x2,5) : +3 vaut 1,6 fois l'attaque, pas 2,5 fois.
 *      Trois Danse-Lames dans une formule qui ADDITIONNE la puissance a l'attaque
 *      (`(A + P) x 0,6`, voir `djDegats`) transformeraient un heros en arme absolue.
 *   2. CA DURE JUSQU'A LA FIN DE L'ETAGE, pas de la descente. Tout est remis a plat
 *      dans `djPose`, comme les statuts : l'escalier est le seul repos du donjon, et
 *      l'on ne traine pas une Danse-Lames pendant vingt minutes.
 *   3. LES CRANS NE VIVENT PAS DANS `a.stats`. `djStats` recalcule ce tableau a chaque
 *      niveau et a chaque evolution : un cran ecrit dedans serait effacé par un passage
 *      de niveau, ou — pire — fige dans la base. Ils vivent a part (`a.crans`) et se
 *      lisent AU MOMENT de s'en servir : `djStatAvec`, appele par `djDegats` et par
 *      `djOrdre`.
 *   4. LA VITESSE NE FAIT QU'UNE CHOSE : changer l'ordre du tour, que `djOrdre` lit
 *      deja. Personne ne joue deux fois — un cran de vitesse n'est pas un tour de plus.
 *
 * ET CA SE VOIT : de petites fleches sur le portrait, une par cran (`djCransRend`, dans
 * le RENDU — la tete de la plaque est dessinee des deux cotes du reseau).
 */
var DJ_CRANS = {
  atk: { nom: 'Attaque', court: 'ATQ' },
  def: { nom: 'Défense', court: 'DÉF' },
  spa: { nom: 'Attaque Spé.', court: 'ATS' },
  spd: { nom: 'Défense Spé.', court: 'DFS' },
  spe: { nom: 'Vitesse', court: 'VIT' },
};
var DJ_CRAN_PART = 0.2;      // un cran vaut vingt pour cent
var DJ_CRAN_MAX = 3;         // et l'on va de −3 a +3
var DJ_CRAN_IA = 0.5;        // ce qu'un cran vaut pour la machine — sous le plus faible des coups

/** Le cran d'une stat, ou zero. Lu partout ailleurs sans avoir a tester deux niveaux. */
function djCran(a, quoi) {
  var n = (a && a.crans && a.crans[quoi]) || 0;
  return Math.max(-DJ_CRAN_MAX, Math.min(DJ_CRAN_MAX, n));
}

/** CE QUE LES CRANS FONT A UNE STAT. Pure, comme `djMeteoMult` : elle ne connait qu'un
 *  nombre de crans, et c'est ce qui la rend mesurable au banc. */
function djCranMult(crans) {
  return Math.max(0.1, 1 + DJ_CRAN_PART * Math.max(-DJ_CRAN_MAX, Math.min(DJ_CRAN_MAX, crans || 0)));
}

/**
 * LA STAT TELLE QU'ELLE COMPTE MAINTENANT — base du niveau, fois ses crans. C'est le
 * SEUL point d'entree : `djDegats` et `djOrdre` passent par ici, et rien d'autre ne lit
 * `a.stats[quoi]` pour se battre. Un deuxieme endroit qui lirait la stat nue, c'est une
 * Danse-Lames qui ne se voit pas la ou l'on regarde.
 */
function djStatAvec(a, quoi) {
  var brut = (a && a.stats && a.stats[quoi]) || 0;
  return brut * djCranMult(djCran(a, quoi));
}

/**
 * POSER DES CRANS. Rend le nombre de crans REELLEMENT poses — zero quand on est deja au
 * bout, et c'est ce qui permet de le DIRE : « l'Attaque de X ne peut pas monter plus
 * haut » vaut mieux qu'un tour perdu sans un mot.
 *
 * Le journal nomme la stat en entier. « ATQ ▲▲ » est bon pour un portrait de quarante
 * pixels, pas pour une ligne qu'on lit une fois.
 */
function djCranPose(e, a, quoi, delta) {
  if (!a || a.pv <= 0 || !DJ_CRANS[quoi] || !delta) return 0;
  /* CORPS SAIN REFUSE TOUT CE QUI BAISSE (objectif 14). Le test est ICI et non chez les
   * appelants : une attaque, un piege, l'Intimidation d'en face passent tous par cette
   * fonction, et un seul oubli ferait un talent qui marche « sauf contre les pieges ». */
  if (delta < 0 && djTalentRefuse(a)) {
    djDit(e, djTalentFiche(a).nom + ' de ' + a.nom + ' empêche la baisse.',
      a.k === 'joueur' ? 'bien' : 'mal');
    return 0;
  }
  a.crans = a.crans || {};
  var avant = djCran(a, quoi);
  var apres = Math.max(-DJ_CRAN_MAX, Math.min(DJ_CRAN_MAX, avant + delta));
  if (apres === avant) {
    djDit(e, DJ_CRANS[quoi].nom + ' de ' + a.nom + ' ne peut plus '
      + (delta > 0 ? 'monter' : 'baisser') + '.', '');
    return 0;
  }
  a.crans[quoi] = apres;
  var bouge = apres - avant;
  var fleches = djCranFleches(bouge);
  djDit(e, DJ_CRANS[quoi].nom + ' de ' + a.nom + ' ' + (bouge > 0 ? 'monte' : 'baisse')
    + (Math.abs(bouge) === 1 ? " d'un cran" : ' de ' + Math.abs(bouge) + ' crans') + ' ' + fleches,
    a.k === 'joueur' ? (bouge > 0 ? 'bien' : 'mal') : (bouge > 0 ? 'mal' : 'bien'));
  return bouge;
}

/** Les fleches d'un nombre de crans : `▲▲`, `▼`, ou rien. Le rendu s'en sert aussi —
 *  elle vit ici parce que le JOURNAL les porte, et le journal est une REGLE. */
function djCranFleches(n) {
  var k = Math.min(DJ_CRAN_MAX, Math.abs(n || 0));
  if (!k) return '';
  return new Array(k + 1).join(n > 0 ? '▲' : '▼');
}

/** UN ETAGE NEUF REMET LES CRANS A PLAT — meme regle que les statuts, meme raison :
 *  l'escalier est le seul repos du donjon. */
function djCransRaz(a) { if (a) a.crans = null; }

/** A-T-IL ENCORE QUELQUE CHOSE A GAGNER DE CETTE ATTAQUE ? Lu par la machine
 *  (`djMeilleure`) : relancer Danse-Lames a +3 est un tour jete. */
function djCranUtile(a, mv) {
  if (!mv || !mv.crans) return false;
  for (var k in mv.crans) {
    if (!DJ_CRANS[k] || !mv.crans[k]) continue;
    var d = mv.crans[k];
    /* `a` EST LE LANCEUR, et c'est tout ce qu'on a ici. Un cran qui MONTE va sur lui
     * (voir `cranPortee` dans `lib/moveset.js`) : on sait donc exactement s'il a encore
     * de la place. Un cran qui BAISSE va sur l'en face, qu'on ne connait pas au moment
     * de choisir — on dit oui, et la pire consequence est un Rugissement de trop sur un
     * ennemi deja a −3. Aller chercher la cible ici, c'est reecrire `djCibles`. */
    if (d > 0 && djCran(a, k) < DJ_CRAN_MAX) return true;
    if (d < 0) return true;
  }
  return false;
}

/* ==================================================== LES TALENTS (14) ======
 * CE QUI DONNE UNE PERSONNALITE A UNE ESPECE AU-DELA DE SES CHIFFRES. Deux Pokemon aux
 * memes stats ne se jouent pas pareil si l'un intimide ce qui l'approche et l'autre
 * boit les coups d'eau.
 *
 * LA REGLE QUI EVITE LE SEUL PIEGE GRAVE : **une espece ne recoit un talent que s'il est
 * dans cette table**. Afficher « Tempo Perso » sous un portrait alors que rien dans le
 * code ne le connait est PIRE que de ne rien afficher — on joue avec, on compte dessus,
 * et il ne se passe rien. `DJ_TALENTS` est donc la SEULE liste de ce qui existe, des
 * deux cotes du reseau : le serveur ne fait voyager que ces identifiants-la
 * (`PMD_TALENTS` dans `server.js`, et le banc compare les deux listes caractere pour
 * caractere — une divergence ne se verrait pas autrement, elle eteindrait un talent en
 * silence).
 *
 * L'IDENTIFIANT EST CELUI DE SHOWDOWN, en minuscules et sans espace (`voltabsorb`) : le
 * dex nomme les talents en anglais et en clair (« Volt Absorb »), c'est le serveur qui
 * normalise. Le nom francais, lui, ne sert qu'a l'afficher.
 *
 * QUATRE CHOSES QUI NE SE DEVINENT PAS.
 *   1. UN TALENT APPARTIENT A L'ESPECE, pas au Pokemon : il est pose par `djActeur` et
 *      REPOSE a l'evolution (`djEvoApplique`). Chenipan (Ecran Poudre, qu'on n'a pas)
 *      devient Papilusion, et rien n'aurait change sans cette ligne.
 *   2. LE CHOIX EST LE PREMIER IMPLEMENTE, dans l'ordre des emplacements du dex, et
 *      jamais un tirage : un Salameche doit avoir Brasier a chaque descente. Une
 *      personnalite qui change d'une partie a l'autre n'est pas une personnalite.
 *   3. IL PASSE PAR LES REGLES DEJA ECRITES et n'en double aucune. Les crans passent par
 *      `djCranPose` (donc Corps Sain refuse aussi l'Intimidation, comme chez eux), les
 *      statuts par `djStatutPose` (donc ses 15 % et l'interdiction d'en cumuler deux),
 *      les degats par la meme chaine de multiplications que la meteo et l'objet tenu.
 *   4. IL SE VOIT SUR LA FICHE, une ligne d'etat comme l'objet tenu et le statut
 *      (`djFicheRend`, dans le RENDU : les deux ecrans l'ont). Pas sur la plaque — la
 *      ligne du nom a 118 px et le talent ne change pas d'un tour a l'autre, il n'a rien
 *      a y faire (lecon mesuree des crans de stats).
 */
var DJ_TALENTS = {
  intimidate: {
    nom: 'Intimidation', col: '#e8934d', intimide: 1,
    dit: "l'ennemi qui arrive à son contact perd un cran d'Attaque",
  },
  blaze: { nom: 'Brasier', col: '#e8663d', type: 'Fire', dit: '+50 % sur ses coups Feu sous un tiers de PV' },
  torrent: { nom: 'Torrent', col: '#4cc2ff', type: 'Water', dit: '+50 % sur ses coups Eau sous un tiers de PV' },
  overgrow: { nom: 'Engrais', col: '#6fbf5a', type: 'Grass', dit: '+50 % sur ses coups Plante sous un tiers de PV' },
  swarm: { nom: 'Essaim', col: '#a8b820', type: 'Bug', dit: '+50 % sur ses coups Insecte sous un tiers de PV' },
  static: { nom: 'Statik', col: '#e0c020', contact: 'para', dit: 'un coup au contact peut paralyser celui qui le porte' },
  flamebody: { nom: 'Corps Ardent', col: '#e8663d', contact: 'brulure', dit: 'un coup au contact peut brûler celui qui le porte' },
  poisonpoint: { nom: 'Point Poison', col: '#a864c8', contact: 'poison', dit: 'un coup au contact peut empoisonner celui qui le porte' },
  voltabsorb: { nom: 'Absorb-Volt', col: '#e0c020', absorbe: 'Electric', dit: 'les coups Électrik le soignent au lieu de le blesser' },
  waterabsorb: { nom: 'Absorb-Eau', col: '#4cc2ff', absorbe: 'Water', dit: 'les coups Eau le soignent au lieu de le blesser' },
  /* CRAN, LE VRAI : celui du jeu (`guts`) monte l'Attaque de moitie quand on porte un
   * statut. La feuille d'Antoine appelait « Cran » le talent qui REFUSE les crans
   * negatifs — ce n'est pas lui, c'est Corps Sain (`clearbody`), et les deux sont ecrits
   * plutot que confondus : un talent qui ne fait pas ce que son nom dit se joue faux. */
  guts: { nom: 'Cran', col: '#ff9d8a', cranStatut: 1, dit: '+50 % en Attaque tant qu’il porte un statut' },
  clearbody: { nom: 'Corps Sain', col: '#9aa7ba', refuse: 1, dit: 'ses crans de stats ne baissent jamais' },
  whitesmoke: { nom: 'Écran Fumée', col: '#c8d0dc', refuse: 1, dit: 'ses crans de stats ne baissent jamais' },
  fullmetalbody: { nom: 'Corps Métal', col: '#8a94a6', refuse: 1, dit: 'ses crans de stats ne baissent jamais' },
  /* LEVITATION NE DONNE PAS D'IMMUNITE AU SOL — nos types n'en ont aucune, la lecture
   * n'aurait pas de sens ici. Elle fait la seule chose qui en garde un dans un donjon :
   * on ne pose pas le pied, donc les pieges qui se declenchent SOUS le pied ne partent
   * pas. Le gaz, la nuee, l'alarme et le courant d'air, eux, n'ont rien a voir avec le
   * sol : ils attrapent un Pokemon qui flotte comme les autres. */
  levitate: {
    nom: 'Lévitation', col: '#b78ae0', vole: ['pics', 'bond', 'explosion', 'pp'],
    dit: 'flotte : les pièges du sol ne se déclenchent pas',
  },
};
var DJ_TALENT_PART = 0.5;      // ce que porte un talent de degats : la moitie en plus
var DJ_TALENT_BAS = 1 / 3;     // « sous un tiers de PV », le seuil est le leur
var DJ_TALENT_SOIN = 4;        // absorbe : un quart des PV max rendus

/**
 * LE TALENT D'UNE ESPECE. `f.a` est la liste que le serveur fait voyager — deja reduite
 * a ce que cette table connait —, et l'on prend le PREMIER : l'ordre est celui des
 * emplacements du dex, donc le talent ordinaire avant le talent cache.
 *
 * Le filtre est REFAIT ici, et ce n'est pas une precaution pour rien : le banc pose son
 * propre monde a la main, et un jour ou l'autre quelqu'un ecrira une espece avec un
 * talent qu'il n'a pas encore implemente.
 */
function djTalentDe(id) {
  var f = djFiche(id);
  var l = (f && f.a) || [];
  for (var i = 0; i < l.length; i++) if (DJ_TALENTS[l[i]]) return l[i];
  return '';
}

/** Le talent d'un acteur, ou '' — lu partout ailleurs sans avoir a tester deux niveaux. */
function djTalent(a) { return (a && a.talent && DJ_TALENTS[a.talent]) ? a.talent : ''; }

/** Sa fiche, ou `null`. C'est par elle que passent tous les effets : un talent sans
 *  ligne dans la table n'existe pas, et ne peut donc rien faire. */
function djTalentFiche(a) { return DJ_TALENTS[djTalent(a)] || null; }

/** UN ETAGE NEUF REMET L'INTIMIDATION A PLAT — meme regle que les statuts et les crans,
 *  meme raison : l'escalier est le seul repos du donjon. Les ennemis, eux, naissent avec
 *  l'etage ; c'est l'equipe qui traine sa memoire d'un etage a l'autre. */
function djTalentRaz(a) { if (a) a.intimide = 0; }

/**
 * CE QUE SON TALENT AJOUTE A SES DEGATS. Un facteur, comme la meteo et l'objet tenu — et
 * pour la meme raison : additionner pesserait beaucoup sur un petit coup et rien sur un
 * gros. Pure, comme `djMeteoMult` et `djCranMult` : elle ne lit que l'acteur et l'attaque.
 *
 * CRAN NE PORTE QUE LE PHYSIQUE, comme chez eux : c'est la force de celui qui serre les
 * dents, pas sa concentration.
 */
function djTalentDegats(att, mv) {
  var f = djTalentFiche(att);
  if (!f || !mv) return 1;
  var m = 1;
  if (f.type && mv.type === f.type && att.pvMax && att.pv <= att.pvMax * DJ_TALENT_BAS) {
    m *= 1 + DJ_TALENT_PART;
  }
  if (f.cranStatut && mv.cat === 'phy' && djStatut(att)) m *= 1 + DJ_TALENT_PART;
  return m;
}

/** CE COUP-LA, IL LE BOIT ? Rendu a part pour rester mesurable : c'est un zero de degats
 *  et un soin, soit le renversement le plus brutal du jeu. */
function djTalentAbsorbe(c, mv) {
  var f = djTalentFiche(c);
  return !!(f && mv && f.absorbe && f.absorbe === mv.type && mv.cat !== 'sta');
}

/** REFUSE-T-IL CE QUI BAISSE ? Lu par `djCranPose`, donc par TOUT ce qui pose un cran —
 *  une attaque, un piege a boue, l'Intimidation d'en face. */
function djTalentRefuse(a) { var f = djTalentFiche(a); return !!(f && f.refuse); }

/** FLOTTE-T-IL AU-DESSUS DE CE PIEGE-LA ? La liste est dans la table : un piege qui
 *  n'attrape pas par le sol (le gaz, l'alarme) n'y est pas. */
function djTalentVole(a, quoi) {
  var f = djTalentFiche(a);
  return !!(f && f.vole && quoi && f.vole.indexOf(quoi) >= 0);
}

/**
 * EST-CE UN COUP AU CONTACT ? Showdown porte un drapeau `contact` qu'on n'a pas : la
 * table de la ROM ne connait que des PORTEES. On lit donc les deux seules choses qui
 * soient vraies ici — une portee de melee, et une cible effectivement collee. Un
 * lance-flammes tire a six cases n'est pas un contact, meme si la case d'a cote brule.
 */
function djAuContact(a, c, mv) {
  if (!a || !c || !mv) return false;
  if (mv.portee !== DJ_P_DEVANT && mv.portee !== DJ_P_COIN
    && mv.portee !== DJ_P_VOISINS && mv.portee !== DJ_P_FLANCS) return false;
  return Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) <= 1;
}

/**
 * STATIK, CORPS ARDENT, POINT POISON : le contact se paie. C'est le PORTEUR du talent
 * qui pose le statut a celui qui l'a frappe — l'inverse de tout le reste du combat, et
 * c'est pour ca que la fonction nomme ses deux acteurs dans cet ordre.
 *
 * La chance est celle de `djStatutPose` (15 %) et non une deuxieme : deux sources pour un
 * meme chiffre en font deux le jour ou l'on regle la difficulte.
 */
function djTalentContact(e, porteur, frappeur, mv) {
  var f = djTalentFiche(porteur);
  if (!f || !f.contact || !frappeur || frappeur.pv <= 0) return false;
  if (!djAuContact(frappeur, porteur, mv)) return false;
  return djStatutPose(e, frappeur, f.contact);
}

/**
 * L'INTIMIDATION. Chez eux elle part quand le Pokemon ENTRE sur le terrain ; ici il n'y
 * a pas d'entree — on se croise dans un couloir. Elle part donc quand quelqu'un ARRIVE A
 * SON CONTACT, et une seule fois par etage et par victime (`a.intimide`) : sans cette
 * memoire, rester colle a un Intimidation tomberait a −3 en trois tours, ce qui n'est
 * plus un talent mais une arme.
 *
 * ELLE PASSE PAR `djCranPose`, et c'est tout l'interet : la borne a −3 est deja la, le
 * journal nomme la stat, et Corps Sain la refuse sans qu'on ait rien a ecrire ici.
 *
 * Rend le nombre de Pokemon intimides — le banc s'en sert, et une fonction qui rend ce
 * qu'elle a fait se mesure sans fabriquer un journal.
 */
function djIntimide(e) {
  if (!e || !e.acteurs) return 0;
  var combien = 0;
  e.acteurs.forEach(function (a) {
    if (a.pv <= 0 || !djTalentFiche(a) || !djTalentFiche(a).intimide) return;
    e.acteurs.forEach(function (c) {
      if (c === a || c.pv <= 0 || c.k === a.k || c.intimide || djNeutre(c)) return;
      if (Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) !== 1) return;
      c.intimide = 1;
      djDit(e, a.nom + ' intimide ' + c.nom + ' !', a.k === 'joueur' ? 'bien' : 'mal');
      var bouge = djCranPose(e, c, 'atk', -1);
      if (!bouge) return;
      djFlotte(e, c, djCranFleches(bouge) + ' ' + DJ_CRANS.atk.court, DJ_CRAN_BAS);
      combien++;
    });
  });
  return combien;
}

/* ============================================== LES COUPS CRITIQUES ======
 * Un coup sur huit passe en critique dans les jeux principaux et frappe une fois et
 * demie plus fort. On prend exactement ca — 12 % et x1,5 —, POUR TOUT LE MONDE : un
 * critique reserve au joueur serait une difficulte deguisee, et un critique reserve a
 * l'ennemi une punition.
 *
 * LE TIRAGE N'APPARTIENT PAS A `djDegats`. Elle est PURE : elle recoit son hasard en
 * argument, et c'est ce qui permet au banc de mesurer la formule sans fabriquer une
 * partie ni tomber sur un resultat different a chaque lancement. Le critique se tire
 * donc au meme endroit que le reste (`djFrappe`) et lui arrive tout tire.
 */
var DJ_CRIT = 0.12;        // douze pour cent, comme chez eux
var DJ_CRIT_MULT = 1.5;    // et une fois et demie les degats
/* LA GRIFFE RASOIR DOUBLE, ELLE N'AJOUTE PAS. Un objet tenu qui ajouterait cinq points
 * ferait passer de 12 a 17 % : trois descentes pour s'apercevoir de quoi que ce soit, et
 * aucune facon de le VOIR arriver. Double, c'est un coup sur quatre au lieu d'un sur
 * huit — ca se remarque dans le combat ou on l'equipe, et c'est la condition pour qu'un
 * objet tenu existe. Meme raison que les 10 % du bandeau, dans l'autre sens. */
var DJ_CRIT_GRIFFE = 2;

/** La chance de critique de CELUI QUI FRAPPE. C'est le seul endroit ou un objet tenu
 *  touche au hasard et non aux degats : la griffe ne tape pas plus fort, elle tombe
 *  plus souvent sur le coup qui tape plus fort. */
function djCritChance(a) {
  return DJ_CRIT * ((a && a.tenu && a.tenu.t === 'griffe') ? DJ_CRIT_GRIFFE : 1);
}

/** Ce coup-la est-il critique ? Rendu a part pour rester mesurable. */
function djCritique(r, a) { return (r === undefined ? Math.random() : r) < djCritChance(a); }

/* ============================================== LA METEO, ATTENUEE ======
 * Dans Explorers of Sky, la meteo change les degats d'un type ENTIER (x1,5 / x0,5),
 * grignote les PV a chaque tour et occupe des etages entiers en permanence. Trois
 * facons de perdre une equipe sans l'avoir vue venir — et c'est pour ca qu'elle est
 * demandee ATTENUEE :
 *
 *   — UN ETAGE SUR QUATRE, et pas un de plus. Une meteo permanente n'est plus un
 *     evenement, c'est un decor ; celle-ci doit se remarquer quand elle tombe ;
 *   — ±20 %, la ou le vrai jeu fait +50 % / −50 %. On sent la difference sans que
 *     l'attaque du jour devienne obligatoire ;
 *   — AUCUN DEGAT DE FIN DE TOUR. La grele et le sable grignotent chez eux ; ici non.
 *     C'est exactement le genre d'usure invisible qui tue une equipe qu'on croyait
 *     tranquille, et le donjon n'a pas de soin a lui opposer.
 *
 * ELLE SE TIRE SUR LA GRAINE, comme le reste de l'etage : le meme etage rejoue donne la
 * meme meteo, le banc peut la mesurer, et les DEUX ecrans du jeu a deux tombent d'accord
 * sans qu'elle ait besoin de voyager a chaque tour.
 *
 * Les quatre. La pluie et le soleil sont ceux que la feuille nomme ; la grele et le
 * sable ne portent RIEN dans le vrai jeu une fois les degats de fin de tour retires, il
 * a donc fallu leur donner un sens : le froid etouffe le feu, le sable gene ceux qui
 * volent et favorise la roche. Un type monte, un type descend, toujours — une meteo qui
 * ne ferait que monter serait un bonus, pas un temps qu'il faut.
 */
var DJ_METEOS = {
  pluie:  { nom: 'Pluie', plus: 'Water', moins: 'Fire',
            dit: 'Il pleut — l\'eau porte, le feu s\'essouffle.', teinte: [90, 150, 210] },
  soleil: { nom: 'Grand soleil', plus: 'Fire', moins: 'Water',
            dit: 'Grand soleil — le feu redouble, l\'eau s\'evapore.', teinte: [255, 205, 130] },
  grele:  { nom: 'Grêle', plus: 'Ice', moins: 'Fire',
            dit: 'Il grêle — la glace mord, le feu peine.', teinte: [190, 225, 245] },
  sable:  { nom: 'Tempête de sable', plus: 'Rock', moins: 'Flying',
            dit: 'Tempête de sable — la roche domine, les ailes sont clouées.',
            teinte: [214, 180, 120] },
};
var DJ_METEO_PART = 0.20;     // ±20 %, la ou le vrai jeu fait la moitie ou une fois et demie

/**
 * QUELLE METEO A CET ETAGE — un sur quatre, tire sur la graine de la descente. La
 * division est faite sur un hachage et non sur `etage % 4` : un etage sur quatre
 * REGULIER se devine au bout de deux descentes, et l'on ne descendrait plus qu'en
 * comptant.
 */
function djMeteoDe(graine, etage) {
  var h = djH2((graine || 7) + 911, etage);
  if ((h % 4) !== 0) return '';
  var noms = Object.keys(DJ_METEOS);
  return noms[(h >>> 2) % noms.length];
}

/**
 * CE QUE LA METEO FAIT A UN COUP. Elle est PURE et ne connait que le nom du temps et
 * celui du type — `djDegats` doit rester mesurable au banc sans fabriquer une partie.
 */
function djMeteoMult(meteo, type) {
  var m = DJ_METEOS[meteo];
  if (!m || !type) return 1;
  if (type === m.plus) return 1 + DJ_METEO_PART;
  if (type === m.moins) return 1 - DJ_METEO_PART;
  return 1;
}

function djDegats(att, def, mv, chart, r, meteo, crit) {
  /* LES CRANS ENTRENT ICI, ET NULLE PART AILLEURS. `djStatAvec` rend la stat telle
   * qu'elle compte MAINTENANT — base du niveau fois ses crans — parce que `a.stats` est
   * refait a chaque niveau par `djStats` : un cran ecrit dedans serait perdu au premier
   * passage de niveau. Danse-Lames pousse `a`, Rugissement le tire, et c'est le meme
   * chemin pour l'ennemi. */
  var a = mv.cat === 'phy' ? djStatAvec(att, 'atk') : djStatAvec(att, 'spa');
  var d = mv.cat === 'phy' ? djStatAvec(def, 'def') : djStatAvec(def, 'spd');
  var l = att.niveau || 1;
  // l'argument du logarithme est borne comme dans la ROM : un ecart de stats enorme ne
  // doit pas le faire passer sous 1, ou `ln` rendrait un nombre negatif.
  var dedans = Math.max(1, ((a - d) / 8 + l + 50) * 10);
  var base = (a + mv.p) * DJ_K - d / 2 + 50 * Math.log(dedans) - 311;
  var eff = djEff(chart, mv.type, def.types);
  var stab = (att.types || []).indexOf(mv.type) >= 0 ? DJ_STAB : 1;
  // `Y` de la ROM : une attaque qui arrose plusieurs cases partage ses degats. Sans ca,
  // une attaque de salle vaudrait un coup plein sur chacun de ceux qu'elle touche.
  var y = mv.y || 1;
  // LA METEO PORTE OU ETOUFFE. Elle multiplie comme le type et le STAB — pas d'addition
  // a part, sinon elle vaudrait beaucoup sur un petit coup et rien sur un gros.
  var ciel = djMeteoMult(meteo, mv.type);
  // CE QUE LES DEUX PORTENT. Bandeau et echarpe poussent le coup, ceinture l'amortit :
  // deux facteurs de plus dans la meme chaine, pour ne pas peser plus sur un petit coup
  // que sur un gros.
  var tenuA = (typeof djTenuAttaque === 'function') ? djTenuAttaque(att, mv) : 1;
  var tenuD = (typeof djTenuDefense === 'function') ? djTenuDefense(def) : 1;
  // LE CRITIQUE ARRIVE DEJA TIRE : `djDegats` ne tire rien elle-meme, c'est ce qui la
  // rend mesurable au banc. Il multiplie comme le type, le STAB et la meteo.
  var cc = crit ? DJ_CRIT_MULT : 1;
  // CE QUE SON TALENT PORTE (objectif 14) : Brasier, Torrent, Engrais, Essaim sous un
  // tiers de PV, et Cran tant qu'il porte un statut. Un facteur de plus dans la meme
  // chaine — pas une addition a part, sinon il vaudrait beaucoup sur un petit coup.
  var don = djTalentDegats(att, mv);
  /* L'ATTAQUE NORMALE NE VAUT QU'UNE FRACTION. Elle ne coute pas de PP et on l'a
   * toujours : a puissance seule elle aurait tape aux quatre cinquiemes d'une Charge,
   * la puissance s'AJOUTANT ici au lieu de multiplier. Un facteur, donc, dans la meme
   * chaine que le type et la meteo — et non un rabais sur la puissance, qui ne rabat
   * rien. */
  var nu = mv.deBase ? DJ_COUP_PART : 1;
  var pts = Math.round(base * eff * stab * ciel * tenuA * tenuD * cc * don * nu / y
    * (0.9 + 0.2 * (r === undefined ? 0.5 : r)));
  // un coup fait toujours AU MOINS un point, comme chez eux : un adversaire trop
  // blinde se combat lentement, il ne devient jamais invulnerable.
  return { pts: eff === 0 ? 0 : Math.max(1, pts), eff: eff, crit: !!crit };
}

/* ------------------------------------------------------- la coupure de l'ecran ---
 * `demi` est la demi-largeur visible, en cases. On coupe quand les deux heros ne
 * tiennent plus ensemble, on recolle DEUX CASES PLUS TOT — sans cette hysteresis,
 * marcher sur la limite ferait clignoter l'ecran a chaque pas. */
function djSepare(ax, ay, bx, by, demi, deja) {
  var d = Math.max(Math.abs(ax - bx), Math.abs(ay - by));
  return deja ? d > demi - 2 : d > demi;
}

/* ---------------------------------------------------------------- le tour partage ---*/

/** LE HEROS D'UN JOUEUR, ou `null`. Vit ici et non dans l'ecran parce que les REGLES
 *  s'en servent : `djPartenaire` demande qui est le chef pour le suivre. */
function djJoueur(n) {
  if (!DJ) return null;
  return DJ.acteurs.filter(function (a) { return a.k === 'joueur' && a.joueur === n; })[0] || null;
}

/* ================================ DEUX HEROS, ET PARFOIS UN TROISIEME ========
 * L'EQUIPE N'EST PLUS FORCEMENT LA PAIRE DE DEPART. Un Pokemon endormi reveille dans le
 * donjon (`djReveille`) rejoint la descente comme JOUEUR 3, tenu par la machine. D'ou
 * deux notions qu'il ne faut jamais confondre :
 *
 *   — `djHeros(e)` : les deux Pokemon CHOISIS, les seuls qui aient des doigts derriere
 *     eux. Ce sont eux qui decident du tour, de la coupure de l'ecran, de la descente
 *     des marches et de la defaite. Une recrue qui traine derriere ne doit ni bloquer
 *     l'escalier, ni sauver une equipe tombee.
 *   — `djEquipe(e)` : tout le monde de notre cote — eux plus la recrue. C'est ce que les
 *     ennemis visent, ce qui gagne de l'experience et ce que l'escalier emmene.
 *
 * `djAllieIA(a)` dit le reste : cet allie-la n'a personne pour le jouer, quel que soit
 * l'ecran. `djPret` ne l'attend donc pas, et `djPas` decide pour lui.
 */
function djEquipe(e) {
  return ((e && e.acteurs) || []).filter(function (a) { return a.k === 'joueur'; });
}
function djHeros(e) {
  return djEquipe(e).filter(function (a) { return a.joueur === 1 || a.joueur === 2; });
}

/**
 * LES POKEMON QU'UNE PERSONNE TIENT — les deux heros, PLUS la troisieme place quand
 * quelqu'un y est assis (6 octobre 2026).
 *
 * `djHeros` ne compte que les sieges 1 et 2, et c'est juste pour ce qu'elle sert : la
 * CAMERA et la DIFFICULTE se calent sur la paire de depart (voir `djNiveauEquipe`, qui ne
 * doit surtout pas compter une recrue arrivee au tiers du donjon — elle ferait baisser la
 * moyenne, donc les ennemis, juste apres qu'on se soit renforce).
 *
 * MAIS ELLE SERVAIT AUSSI A DECIDER CE QU'UN JOUEUR A LE DROIT DE FAIRE, et la c'etait
 * faux. Antoine : « le j3 a plein de possibilites en moins par rapport aux autres : il ne
 * revele pas la map, ne peut pas valider un escalier, ni echanger sa place avec un des
 * autres joueurs. » Les trois sortaient du meme filtre.
 *
 * Le critere n'est pas le NUMERO du siege, c'est de savoir si quelqu'un le tient —
 * exactement la question que `djTenuMachine` pose deja. Une recrue que la machine mene ne
 * valide pas un escalier et ne barre pas les marches (c'etait la raison du filtre
 * d'origine, et elle reste vraie) ; un joueur assis a la place 3, si.
 */
function djJoues(e) {
  return djEquipe(e).filter(function (a) { return !djTenuMachine(a); });
}
function djAllieIA(a) { return !!(a && a.recrue); }

/* ================================================= LA TROISIEME PLACE ========
 * A TROIS, ET SANS MODE A PART (refait le 5 octobre 2026, a la demande d'Antoine : « je
 * voudrais supprimer le mode 3j, et que le mode 3j ne soit plus separe, juste le mode 2j
 * ou un autre joueur revient »).
 *
 * CE QU'IL Y AVAIT, ET POURQUOI C'ETAIT TROP : un drapeau de partie (`e.trio`), une PAUSE
 * du monde entier (`e.pause`) le temps que le renfort ouvre son lien, une route pour
 * ouvrir et refermer la place (`/api/trio`), un bouton sur l'ecran, et un bulletin COMPLET
 * diffuse a son arrivee — donc les deux autres ecrans rebatis pendant qu'ils jouaient. La
 * troisieme place etait un MODE qu'on declarait, avec sa ceremonie.
 *
 * CE QU'IL Y A MAINTENANT : un SIEGE, exactement comme le deuxieme. L'equipe a toujours eu
 * trois places — deux heros et le Pokemon reveille dans le donjon (`djEquipe` n'est pas
 * `djHeros`) —, et la seule question qui vaille est celle qu'on se pose deja pour la place
 * 2 : **est-ce que quelqu'un la tient ?** Personne, c'est la machine qui joue
 * (`djPartenaire`) ; quelqu'un, il joue. Cette question a deja son accroche, redefinie par
 * chaque ecran et par l'arbitre : `djTenuParIA`. Il n'y a donc plus rien a declarer, rien
 * a mettre en pause, et rien a recharger — on arrive, on s'assied, on joue.
 *
 * CE QUE CA CORRIGE AU PASSAGE : la pause et le bulletin complet etaient ce qui faisait
 * que « entrer dans la guilde ne fonctionne pas » a trois. Le monde s'arretait a
 * l'ouverture de la place, et le rechargement des deux autres ecrans tombait au milieu de
 * leurs pas.
 */
/** L'ESPECE PAR DEFAUT DU TROISIEME JOUEUR — et ce n'est qu'un DEFAUT. Elle etait imposee :
 *  le renfort arrivait toujours en Goinfrex, ce qui en faisait une place et non un Pokemon.
 *  On choisit desormais les trois heros a l'ecran de selection (`DJ_CHOIX[3]`), et celle-ci
 *  ne sert plus qu'a remplir la troisieme vedette la premiere fois. Elle reste nommee dans
 *  les REGLES parce que `djSolde` et la grille la demandent avant qu'un ecran ait pu dire
 *  quoi que ce soit. */
var DJ_TROIS = 'munchlax';      // Goinfrex, par defaut

/**
 * CE HEROS EST-IL JOUE PAR LA MACHINE ? Une seule question, et une seule reponse pour les
 * TROIS places : celle de `djTenuParIA`, l'accroche que chaque ecran redefinit — l'arcade
 * y met `DJ_SOLO` (la place 2 au clavier), le salon y met la liste des absents, et l'ecran
 * de l'ami ne tient que la sienne.
 *
 * ELLE LISAIT `e.trio` AVANT, et c'est tout ce qui faisait de la troisieme place un mode :
 * la recrue etait « toujours la machine » sauf si un drapeau de partie disait le
 * contraire. Le drapeau est parti ; le siege repond pour lui-meme, comme le deuxieme.
 *
 * `djAllieIA` reste le repli pour qui n'a pas d'ecran du tout (un banc, un calcul nu) :
 * sans personne pour tenir quoi que ce soit, une recrue est jouee par la machine.
 */
function djTenuMachine(a) {
  /* LE GARDE-FOU D'ABORD, ET IL COMPTE : seuls les sieges « EN PLUS » peuvent tomber a la
   * machine du point de vue des REGLES — la recrue, c'est-a-dire la troisieme place.
   * Sans lui, `djTenuParIA` de l'arcade aurait repondu « machine » pour la place 2 des
   * qu'on joue en solo (`DJ_SOLO`), et `djPret` aurait cesse d'attendre le deuxieme
   * joueur : le tour partait sur le seul choix du premier. Ce n'est pas la question qu'on
   * pose ici — « qui tient ce siege » ne doit changer que la TROISIEME place. */
  if (!djAllieIA(a)) return false;
  if (typeof djTenuParIA === 'function') return !!djTenuParIA(a);
  return true;
}

/**
 * LE HEROS DU TROISIEME JOUEUR — CELUI QU'ON A CHOISI POUR LUI. C'etait toujours Goinfrex,
 * « ce qui en fait une place et non un Pokemon de plus a choisir » : l'argument etait bon
 * et la consequence mauvaise — on ne pouvait pas inviter quelqu'un a jouer le Pokemon
 * qu'il voulait. L'espece se choisit donc a l'ecran de selection, comme les deux autres,
 * et elle se RETIENT meme quand personne ne vient : la troisieme place existe avant son
 * occupant, et c'est ce qui permet de l'avoir prete quand il arrive.
 *
 * L'ESPECE ARRIVE EN PARAMETRE, et ce n'est pas un detail : `DJ_CHOIX` appartient a
 * l'ECRAN (la page en local, le salon en ligne), et les regles ne lisent pas l'ecran.
 * L'appelant la passe ; sans elle, on retombe sur `DJ_TROIS`.
 *
 * S'IL Y A DEJA UN TROISIEME MEMBRE, ON LE LUI DONNE. L'equipe peut en compter un — le
 * dormeur reveille dans le donjon —, et lui en ajouter un quatrieme ferait une equipe que
 * le jeu n'a jamais eue. Le renfort prend donc les commandes de celui qui est la, et son
 * Pokemon n'est fabrique que si la place est vide.
 *
 * ON LE POSE A COTE DU PREMIER HEROS, pas au milieu de la carte : il « arrive » au sens
 * du jeu, et une case libre collee a l'equipe est la seule qui ne le fasse pas naitre
 * dans un mur ou de l'autre cote d'un couloir.
 */
function djTroisPose(e, niveau, espece) {
  if (!e) return null;
  var deja = djEquipe(e).filter(function (a) { return a.joueur === 3; })[0];
  if (deja) return deja;
  var chef = djEquipe(e).filter(function (a) { return a.joueur === 1; })[0] || djEquipe(e)[0];
  var niv = Math.max(1, Math.round(niveau || (chef ? chef.niveau : DJ_DEPART) || DJ_DEPART));
  /* UNE ESPECE QUE LE DEX NE CONNAIT PAS RETOMBE SUR GOINFREX, et le test se fait ICI :
   * `djActeur` ne rend jamais `null` — elle fabrique un Pokemon de secours (Pikachu,
   * 50 partout) sous le nom demande. Un `trois` forge dans la requete aurait donc donne
   * un acteur nomme « nexistepas » avec des statistiques qui ne sont celles de personne.
   * On interroge donc le dex, puisque c'est lui qui sait. */
  var id = (espece && djFiche(espece)) ? espece : DJ_TROIS;
  var a = djActeur(id, niv, 'joueur', 3);
  if (!a) return null;
  a.recrue = true;
  var p = null;
  if (chef) {
    var tour = djAutour(e.carte, chef.x, chef.y).filter(function (q) {
      return djPassable(e, q.x, q.y) && !djActeurEn(e, q.x, q.y);
    });
    p = tour[0] || null;
  }
  if (!p) p = chef ? { x: chef.x, y: chef.y } : { x: 1, y: 1 };
  a.x = p.x; a.y = p.y; a.ax = p.x; a.ay = p.y;
  a.pv = a.pvMax;
  e.acteurs.push(a);
  djDit(e, a.nom + ' rejoint l\'équipe — le troisième joueur est là.', 'bien');
  return a;
}

/** A QUELLE DISTANCE UN ENNEMI MET LE JEU AU RALENTI. Quatre cases : c'est la portee
 *  d'un pas de fuite et d'un coup a la fois, donc le moment exact ou chaque case compte.
 *  Au-dela, le ralenti ne protege de rien et ne fait qu'allonger la marche. */
var DJ_ALERTE = 4;

/**
 * UN ENNEMI EST-IL ASSEZ PRES POUR QU'ON RALENTISSE ? C'est une question de DISTANCE et
 * de rien d'autre : ni ligne de vue — on voit tout l'etage, un adversaire a trois cases
 * derriere une haie est dessine et on sait qu'il est la —, ni « dans le cadre » — le
 * cadre montre onze cases de large, et un ennemi a neuf cases ne menace personne.
 *
 * Elle regle les DEUX cadences, et c'est voulu : le stylet maintenu en tour par tour
 * (`djDoigtDelai`) et le battement du mode LIVE (`djLiveDelai`). Ce qui ralentit le jeu
 * doit etre la meme chose dans les deux, sans quoi passer de l'un a l'autre changerait
 * les regles du danger.
 */
function djEnnemiProche(e) {
  if (!e || !e.acteurs) return false;
  var js = e.acteurs.filter(function (a) { return a.k === 'joueur' && a.pv > 0; });
  if (!js.length) return false;
  return e.acteurs.some(function (m) {
    if (m.k !== 'ennemi' || m.pv <= 0) return false;
    return js.some(function (h) {
      return Math.max(Math.abs(h.x - m.x), Math.abs(h.y - m.y)) <= DJ_ALERTE;
    });
  });
}

/* ===================================== UN COUP ENCAISSE RALENTIT LE TOUR SUIVANT ===
 * Ce qui met le jeu au ralenti, c'etait la DISTANCE et rien d'autre. Or on se prend des
 * degats de choses qui ne sont pas a quatre cases : un piege a pics sous le pied, un
 * rayon tire du fond d'un couloir, une attaque de salle. Le tour d'apres repartait donc
 * a la vitesse de la promenade — une demi-seconde, quatre dixiemes stylet maintenu —
 * alors qu'on vient justement d'apprendre qu'il se passe quelque chose. On perdait des
 * points de vie sans avoir le temps de regarder d'ou ils venaient.
 *
 * Prendre un coup vaut donc ennemi proche, et pour UN tour : celui qui suit
 * immediatement. C'est le temps qu'il faut pour lire le journal, voir le nombre rouge
 * monter, et decider si l'on recule ou si l'on frappe.
 *
 * On le compte en TOURS et non en millisecondes : le jeu est au tour par tour, une
 * horloge se decalerait du premier ralentissement qu'elle provoque. `e.blesse` retient
 * le numero du tour ou le coup est tombe ; `djPas` incremente `e.tour` a la fin, donc
 * l'ecart vaut 1 pendant tout le tour suivant, et 2 apres — c'est exactement la fenetre
 * demandee.
 */
function djBlesse(e) { if (e) e.blesse = e.tour || 0; }

/** A-t-on encaisse quelque chose au tour qui vient de se jouer ? */
function djCoupRecent(e) {
  if (!e || typeof e.blesse !== 'number') return false;
  return ((e.tour || 0) - e.blesse) <= 1;
}

/**
 * LE JEU DOIT-IL RALENTIR, ICI ET MAINTENANT ? Un ennemi a portee, ou un coup qu'on
 * vient de prendre. C'est le seul point d'entree des deux cadences — le plancher du
 * tour par tour et le battement du live —, pour que le danger veuille dire la meme
 * chose dans les deux modes.
 */
function djDanger(e) { return djEnnemiProche(e) || djCoupRecent(e); }

/* LE BATTEMENT DU MODE LIVE. Une demi-seconde quand la voie est libre — c'est la
 * vitesse a laquelle on traverse un couloir sans y penser — et DEUX SECONDES des qu'un
 * ennemi approche : le moment ou l'on veut regarder avant de bouger. Les memes valeurs
 * ici et en ligne, sinon le jeu a deux ne serait pas le meme jeu. */
var DJ_LIVE_CALME = 500;        // le battement quand personne n'est en vue
var DJ_LIVE_COMBAT = 2000;      // ... et quand un ennemi est a l'ecran

/* LA VITESSE MAXIMALE DU JEU — ce qu'un tour dure quand on POUSSE, stylet maintenu ou
 * les deux joueurs deja decides. C'est un PLANCHER et non une cadence : rien n'oblige a
 * aller si vite, mais rien ne doit aller plus vite. */
var DJ_PAS_CALME = 400;      // un tour, quand personne n'est en vue
/* UN TOUR DE COMBAT DOIT CONTENIR SES COUPS. Il valait une seconde tout rond, ce qui
 * suffisait quand deux coups d'un meme tour se chevauchaient. Depuis qu'ils se SUIVENT
 * (`DJ_CADENCE`), le dernier d'une melee a quatre se termine vers 1,3 s : a une seconde
 * par tour, le tour suivant repartait par-dessus la fin du precedent et l'on revoyait
 * le meme empilement qu'on venait de defaire. */
var DJ_PAS_COMBAT = 1500;    // un tour quand un ennemi est a portee

/* LE BOURG VA A LA VITESSE DU DONJON AU CALME — et il a eu, du 1er au 2 octobre 2026,
 * une cadence a lui, deux fois plus rapide (`DJ_VILLE_PART = 0.5`). L'idee se tenait sur
 * le papier : il ne s'y passe rien, donc le temps d'un tour y est du temps d'attente.
 * A l'usage, non — on traverse la place en courant, le pas glissant sur un tour deux
 * fois plus court, et un lieu ou l'on flane se parcourait plus vite qu'un couloir
 * sombre. Antoine l'a demandee ralentie le 2 octobre 2026 : UNE SEULE allure pour se
 * deplacer, le danger seul la change.
 *
 * Ce qu'il faut retenir si l'envie revient : ce serait un PLANCHER qu'on abaisse, pas
 * une animation qu'on accelere (le pas glisse sur la duree du tour, `djGlisse` lit
 * `djCadence`) — et surtout pas `DJ_GLISSE_PART`, qui donnerait un personnage arrivant
 * avant son tour. Et le bourg reste couvert par la branche `djDanger` ci-dessous : le
 * jour ou il s'y passera quelque chose, la cadence de combat s'y appliquera d'elle-meme,
 * sans qu'on ait une ligne a ecrire pour la ville. */

/* LE JOUEUR MARCHE PARTOUT A LA MEME ALLURE, village compris : 400 ms par pas.
 *
 * Le village a eu deux fois cette vitesse (1er octobre), puis la moitie (2 octobre au
 * soir, pour allonger l'animation d'un pas) — et les deux ont ete jouees avant d'etre
 * rendues. Ce qui reste de l'essai : **l'animation ne s'allonge pas toute seule**, le
 * pas glisse sur la duree du tour et un glissement plus long que le tour deborde sur le
 * suivant. Ralentir le pas du joueur pour allonger son animation, c'est donc payer en
 * confort de marche ce qu'on gagne en douceur — et le confort gagne.
 *
 * CE QUI RESTE LENT, C'EST LE VILLAGE AUTOUR (`DJ_VILLE_TIC`) : les badauds ont leur
 * horloge, independante de celle du joueur. C'etait tout l'enjeu. */

/** Le plus court qu'un tour puisse durer, ici et maintenant. */
function djPlancher(e) {
  return djDanger(e) ? DJ_PAS_COMBAT : DJ_PAS_CALME;
}

/** Le temps d'un battement, ici et maintenant. */
function djLiveDelai(e) {
  return djDanger(e) ? DJ_LIVE_COMBAT : DJ_LIVE_CALME;
}

/** Le monde n'avance que lorsque tous les joueurs DEBOUT ont choisi. */
function djPret(e) {
  if (!e || !e.acteurs) return false;
  /* ON N'ATTEND QUE CEUX QUI ONT DES DOIGTS, et c'est vrai des TROIS places depuis le
   * 5 octobre 2026 : un siege que personne ne tient est joue par la machine (`djPas` le
   * fait, a l'instant ou le tour part), donc l'attendre ici suspendrait le tour pour
   * toujours. Il n'y a plus de pause a tester : la troisieme place n'arrete plus le monde
   * en s'ouvrant, elle n'a plus rien a ouvrir. */
  var vivants = e.acteurs.filter(function (a) {
    return a.k === 'joueur' && a.pv > 0 && !djTenuMachine(a);
  });
  if (!vivants.length) return false;
  return vivants.every(function (a) { return !!a.choix; });
}

function djActeurEn(e, x, y) {
  for (var i = 0; i < e.acteurs.length; i++) {
    var a = e.acteurs[i];
    if (a.pv > 0 && a.x === x && a.y === y) return a;
  }
  return null;
}

/** La ligne de vue, facon Bresenham : un mur coupe le regard. */
function djVoit(c, x0, y0, x1, y1) {
  var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  var err = dx - dy, x = x0, y = y0, garde = 0;
  while (garde++ < 200) {
    if (x === x1 && y === y1) return true;
    var e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (!djLibre(c, x, y)) return (x === x1 && y === y1);
  }
  return false;
}

/**
 * UN TOUR. Les joueurs agissent d'abord, dans l'ordre, puis les ennemis. Un seul point
 * merite qu'on s'y arrete : les deux choix sont pris AVANT d'etre appliques, donc le
 * joueur 2 ne decide pas en sachant ce que le joueur 1 vient de faire. Sur un ecran
 * partage, c'est la seule facon d'etre a egalite.
 */
/**
 * ECHANGER DE PLACE AVEC SON ALLIE. Marcher dans son coequipier ne faisait RIEN : dans un
 * couloir d'une case de large, celui qui etait devant bloquait l'autre, et il fallait
 * reculer en file indienne pour se croiser.
 *
 * Qui a le droit de le decider n'est pas le meme selon le nombre de joueurs, et c'est
 * volontaire :
 *
 *   — A UN JOUEUR, le heros decide SEUL : le second Pokemon est tenu par la machine, lui
 *     demander son accord reviendrait a le demander a personne. L'IA, elle, n'a pas ce
 *     droit — un coequipier qui pousse le joueur hors de sa case lui prendrait la main.
 *   — A DEUX, IL FAUT LES DEUX. Un joueur qui deplacerait l'autre sans son accord
 *     deciderait a sa place, et sur un ecran partage c'est la premiere source de
 *     dispute. Les deux doivent avoir choisi d'aller sur la case de l'autre : l'echange
 *     est alors ce que tout le monde a demande.
 *
 * L'echange consomme les deux tours — c'est un deplacement, pas un tour gratuit.
 */
function djEchange(e) {
  /* N'IMPORTE QUELLE PAIRE DE JOUEURS, et non les deux premiers (6 octobre 2026). Le
   * filtre etait `djHeros` + « exactement deux », donc la troisieme place ne pouvait
   * echanger avec personne : dans un couloir d'une case, le joueur 3 restait derriere
   * sans rien pour se croiser. C'etait l'une des trois choses qu'il ne pouvait pas faire.
   *
   * LA REGLE DU CONSENTEMENT NE BOUGE PAS, et c'est elle qui compte : les DEUX doivent
   * avoir choisi d'aller sur la case de l'autre. On cherche donc la premiere paire qui se
   * vise mutuellement — a deux il n'y en a qu'une, a trois il y en a trois possibles, et
   * deux paires ne peuvent pas se viser en meme temps sans qu'un des deux soit dans les
   * deux (il ne peut viser qu'une case).
   *
   * La recrue menee par la machine reste dehors : un coequipier qui pousse le joueur hors
   * de sa case lui prendrait la main. */
  var js = djJoues(e).filter(function (a) { return a.pv > 0; });
  if (js.length < 2) return false;
  var vers = function (a, b) {
    return a.choix && a.choix.t === 'pas'
      && a.x + a.choix.dx === b.x && a.y + a.choix.dy === b.y;
  };
  var un = null, deux = null;
  /* A UN JOUEUR, LE CHEF DECIDE SEUL : le second Pokemon est tenu par la machine, lui
   * demander son accord reviendrait a le demander a personne. Il n'est donc PAS dans
   * `djJoues` — on le cherche dans l'equipe entiere, et c'est le seul cas ou l'on echange
   * avec quelqu'un qui n'a pas consenti.
   *
   * Le chef se cherche DANS CET ETAGE et non par `djJoueur`, qui lit la partie en cours :
   * le banc fait tourner des etats qui ne sont pas la partie globale. */
  if (DJ_SOLO) {
    var chef = js.filter(function (a) { return a.joueur === 1; })[0];
    var autres = djEquipe(e).filter(function (a) { return a.pv > 0 && a !== chef; });
    for (var k = 0; k < autres.length && !un; k++) {
      if (chef && vers(chef, autres[k])) { un = chef; deux = autres[k]; }
    }
  } else {
    for (var i = 0; i < js.length && !un; i++) {
      for (var j = i + 1; j < js.length; j++) {
        if (vers(js[i], js[j]) && vers(js[j], js[i])) { un = js[i]; deux = js[j]; break; }
      }
    }
  }
  if (!un || !deux) return false;
  /* ON NE POUSSE PERSONNE A L'EAU (8 octobre 2026). Depuis que les types Eau nagent,
   * l'echange etait la seule porte derobee de l'etage : un nageur au milieu de la mare,
   * son coequipier au bord, les deux se visent — et le second se retrouvait sur l'eau sans
   * savoir nager, sur une case dont il ne pourrait plus sortir que par un second echange.
   *
   * ET ON NE REDEMANDE QUE LE LIQUIDE, pas tout `djPassable`. Les deux sont DEJA DEBOUT
   * sur ces cases : les murs et le decor sont donc deja tranches, et les reinterroger
   * refusait des echanges parfaitement legitimes — cinq controles du banc sont tombes
   * dessus, sur des etats ou la carte n'est pas celle qui a pose les heros. Le seul risque
   * que la nage introduit est le liquide ; c'est le seul qu'on verifie. */
  var noie = function (qui, ou) {
    return typeof djLiquide === 'function' && djLiquide(e, ou.x, ou.y) && !djNage(qui);
  };
  if (noie(un, deux) || noie(deux, un)) return false;
  [un, deux].forEach(function (a) { a.ax = a.x; a.ay = a.y; a.at = Date.now(); });
  var tx = un.x, ty = un.y;
  un.x = deux.x; un.y = deux.y;
  deux.x = tx; deux.y = ty;
  un.dir = djLigne(Math.sign(un.x - un.ax), Math.sign(un.y - un.ay));
  deux.dir = djLigne(Math.sign(deux.x - deux.ax), Math.sign(deux.y - deux.ay));
  un.choix = null; deux.choix = null;
  /* UN ALLIE ENDORMI SE POUSSE QUAND MEME — c'est meme la situation ou l'on en a le plus
   * besoin, un dormeur en travers d'un couloir. Son tour est consomme par l'echange, on
   * descend donc son compteur : sans ca on le deplacerait gratuitement et il dormirait
   * plus longtemps que prevu. */
  [un, deux].forEach(function (a) {
    if (a.dort > 0) {
      a.dort--;
      if (a.dort === 0) djDit(e, a.nom + ' se réveille.', '');
    }
  });
  // les deux ont bouge : ce qu'il y a sous leurs pieds compte
  djDeclenche(e, un, un.x, un.y);
  djDeclenche(e, deux, deux.x, deux.y);
  return true;
}

/**
 * QUI AGIT EN PREMIER DANS UN TOUR : LE PLUS RAPIDE. Les heros jouaient tous, puis les
 * ennemis, chacun dans l'ordre du tableau — la VITESSE ne servait qu'a calculer des
 * degats. Un Rattata et un Ronflex avancaient donc a la meme cadence, et la stat la plus
 * lisible du jeu n'avait aucun effet sur ce qu'on voit.
 *
 * L'ordre est donc refait a chaque tour sur `stats.spe`, heros et ennemis MELANGES : un
 * adversaire plus rapide frappe AVANT qu'on ait bouge, un plus lent subit le deplacement
 * qu'on vient de faire. C'est ce qui rend une fuite possible — et ce qui rend un ennemi
 * rapide reellement dangereux.
 *
 * A VITESSE EGALE, LES HEROS PASSENT DEVANT. Le tour est parti de leur choix, et un
 * tirage au sort se lirait comme une injustice sur un ecran partage. Le tri est STABLE
 * (c'est garanti par le langage) : a egalite parfaite, l'ordre du tableau est conserve,
 * donc le joueur 1 avant le joueur 2, toujours le meme.
 */
function djOrdre(e) {
  return e.acteurs.filter(function (a) { return a.pv > 0; }).slice().sort(function (a, b) {
    // LA VITESSE AVEC SES CRANS — c'est la SEULE chose qu'un cran de vitesse fait :
    // changer l'ordre du tour. Personne ne joue deux fois.
    var va = djStatAvec(a, 'spe'), vb = djStatAvec(b, 'spe');
    if (vb !== va) return vb - va;
    var ja = a.k === 'joueur', jb = b.k === 'joueur';
    if (ja !== jb) return ja ? -1 : 1;
    return 0;
  });
}

function djPas(e) {
  // LE MONDE S'ARRETE PENDANT UNE EVOLUTION. Coupe ICI et pas chez les appelants : les
  // deux ecrans et le salon passent tous par ce tour-la, et un seul oubli ferait jouer
  // les ennemis pendant la ceremonie — en live, six secondes valent douze tours.
  if (djGele(e)) return e;
  var joueurs = e.acteurs.filter(function (a) { return a.k === 'joueur' && a.pv > 0; });
  /* LA RECRUE DECIDE ICI, a l'instant ou le tour part. C'est le seul endroit qui vaille
   * pour les deux ecrans et pour le salon : `djPret` ne l'attend pas, personne ne lui
   * pose de choix, et sans cette ligne elle passerait la descente immobile. Elle decide
   * sur l'etat d'AVANT le tour, comme un second joueur — pas apres avoir vu jouer le
   * heros. */
  joueurs.forEach(function (a) {
    if (a.choix || !djTenuMachine(a)) return;
    a.choix = djPartenaire(e, a);
  });
  djEchange(e);
  /* LES BADAUDS FONT UN PAS, ET C'EST TOUT CE QU'ILS FONT. Ils marchent au TOUR comme
   * tout le monde : un badaud qui bougerait a l'horloge de l'ecran avancerait chez l'un
   * et pas chez l'autre, et les deux moities d'une partie a deux ne montreraient plus la
   * meme place. Ils ne traversent ni l'eau, ni une porte, ni un lit — ils tournent chez
   * eux —, et un badaud sur deux reste ou il est : une place ou tout le monde marche en
   * permanence est un manege, pas un village. */
  /* LE TOUR NE LES FAIT PLUS AVANCER : le village a son horloge (`djVilleBadauds`), et
   * deux horloges sur le meme pas donneraient un badaud qui saute deux cases chaque fois
   * qu'on marche. */
  /* L'ordre est fige AU DEBUT du tour : un ennemi qu'une alarme fait accourir en plein
   * tour ne joue pas le tour ou il arrive, et un acteur tombe entre-temps ne joue plus —
   * d'ou le `pv > 0` relu au moment d'agir. */
  /* LES COUPS SE JOUENT L'UN APRES L'AUTRE. Ils partaient tous au meme instant : a
   * quatre combattants, quatre elans et quatre nombres de degats se superposaient en un
   * dixieme de seconde et l'on ne savait plus qui avait frappe qui. Seuls les COUPS sont
   * echelonnes — un deplacement se comprend tout seul —, et l'attente est bornee.
   *
   * `DJ_CADENCE` etait de 170 ms, soit MOINS DE LA MOITIE de l'elan qu'il separe : deux
   * coups se chevauchaient aux deux tiers et le second partait avant que le premier ait
   * touche. A 280 ms ils se suivent au lieu de se superposer — on voit le premier finir
   * son arc pendant que le second s'elance. Le prix est en bout de chaine : a quatre
   * combattants, le dernier coup se termine 1,3 s apres le debut du tour, et c'est
   * pourquoi `DJ_PAS_COMBAT` a du suivre. */
  var rangCoup = 0;
  djOrdre(e).forEach(function (a) {
    if (a.pv <= 0) return;
    e.retard = Math.min(DJ_ATTENTE, rangCoup * DJ_CADENCE);
    var avant = a.frappeT;
    if (a.k === 'joueur') {
      var c = a.choix;
      a.choix = null;
      djAgit(e, a, c);
    } else if (a.k === 'ennemi') {
      djAgit(e, a, djIA(e, a));
      /* DEUX ACTIONS, ET C'EST KECLEON QUI LES A. La vitesse ne donne pas d'action en
       * plus dans ce jeu — un tour est un tour pour tout le monde —, donc le champ est
       * porte par l'acteur. On relit `pv` et `fini` entre les deux : un ennemi tombe
       * entre ses deux coups ne joue pas le second, et une equipe a terre ne recoit pas
       * le coup de grace d'un tour deja gagne. */
      for (var na = 1; na < (a.actions || 1); na++) {
        if (a.pv <= 0 || e.fini) break;
        rangCoup++;
        e.retard = Math.min(DJ_ATTENTE, rangCoup * DJ_CADENCE);
        djAgit(e, a, djIA(e, a));
      }
    }
    // UN DORMEUR NE JOUE PAS, et il ne se defend pas non plus : il dort. Le faire passer
    // par `djIA` en aurait fait un ennemi de plus, chasseur et immobile a la fois.
    if (a.frappeT !== avant) rangCoup++;
  });
  e.retard = 0;
  // un heros tombe avant son tour garde son choix en main : on le lui reprend
  joueurs.forEach(function (a) { a.choix = null; });
  e.acteurs = e.acteurs.filter(function (a) { return a.pv > 0 || a.k === 'joueur'; });
  /* L'INTIMIDATION SE CONSTATE ICI, une fois tout le monde arrive a sa place — et non
   * dans `djAgit` : elle part quand deux Pokemon se TROUVENT au contact, que ce soit
   * celui qui intimide ou l'autre qui ait fait le pas. Apres le menage des tombes, pour
   * ne pas intimider un mort. */
  djIntimide(e);
  e.tour++;
  /* AUCUN PV NE REVIENT AVEC LE TEMPS. Un point tous les douze tours, c'etait un soin
   * qu'on obtenait en ATTENDANT : la bonne reponse a une equipe entamee etait de se
   * planter dans un couloir vide et de passer le tour trente fois. Ca ne se joue pas,
   * et ca retirait tout son sens au sac — baies, Grelot, boutique. Le repos est
   * desormais l'ESCALIER et lui seul (`djRepos`, appele par `djPose`) : on se refait en
   * DESCENDANT, pas en patientant. */
  /* LES STATUTS S'USENT ICI, pour TOUT LE MONDE — un
   * ennemi empoisonne doit perdre ses PV comme nous, sinon le poison est un bouton
   * « gagner » reserve au joueur. Jamais en dessous d'un point de vie. */
  e.acteurs.forEach(function (a) { if (a.statut) djStatutUse(e, a); });
  // LES CAPACITES QUI DURENT, au meme endroit et pour la meme raison : c'est le TOUR qui
  // les use, pas l'horloge de l'ecran.
  djSupPlanteTic(e);
  djSupTic(e);
  e.acteurs.forEach(function (a) { if (a.charme > 0 && --a.charme <= 0) {
    djDit(e, a.nom + ' reprend ses esprits.', 'mal');
  } });
  // LE VOL SE CONSTATE ICI, et pas au pas : un heros peut etre pousse hors de la
  // boutique par une trappe ou un Orbe de Rappel, et c'est un vol quand meme.
  djVole(e);
  djFinEtage(e);
  return e;
}

function djAgit(e, a, choix) {
  if (!choix || a.pv <= 0) return;
  // ENDORMI, ON NE JOUE PAS. Le tour est consomme, le compteur descend : c'est la seule
  // facon qu'un piege coute quelque chose sans jamais tuer.
  if (a.dort > 0) {
    a.dort--;
    if (a.dort === 0) djDit(e, a.nom + ' se réveille.', '');
    return;
  }
  // LA PARALYSIE MANGE UN TOUR SUR TROIS — ici, en tete, comme le sommeil : le tour est
  // consomme, et le compteur du statut descendra en fin de tour comme celui des autres.
  if (djStatutBloque(a)) {
    djDit(e, a.nom + ' est paralysé — il ne peut pas bouger.', a.k === 'joueur' ? 'mal' : '');
    return;
  }
  /* CLOUE AU SOL (Super Sol) : le tour est consomme et rien ne part — meme forme que le
   * sommeil, et le compteur descend en fin de tour avec les autres. */
  if (a.bloque > 0) {
    a.bloque--;
    if (a.bloque <= 0) djDit(e, a.nom + ' s’arrache du sol.', '');
    return;
  }
  if (choix.t === 'attend') return;
  if (choix.t === 'pas') {
    var nx = a.x + choix.dx, ny = a.y + choix.dy;
    if (choix.dx || choix.dy) { a.dir = djLigne(choix.dx, choix.dy); }
    /* `djPassable` et non `djLibre` : on voit par-dessus une mare, on ne marche pas
     * dedans. Sans cette distinction, les heros traversaient la lave.
     *
     * ET ON LUI DIT QUI MARCHE : un type Eau entre dans la mare, les autres la contournent
     * (`djNage`). C'est le seul endroit ou le pas du JOUEUR est decide — l'equivalent pour
     * la machine est dans `djIA`, et les deux doivent passer l'acteur, sinon le coequipier
     * reste au bord d'une eau ou son chef vient d'entrer. */
    if (!djPassable(e, nx, ny, a)) return;
    /* LE COFFRE S'OUVRE EN MARCHANT DEDANS, comme tout le reste du jeu — le dormeur,
     * Kecleon, les comptoirs du bourg, l'attaque normale. Il n'est pas un acteur, d'ou ce
     * test a part, et il passe AVANT celui des acteurs : rien ne se tient dessus, mais
     * l'ordre dit ce qui compte. */
    if (e.coffre && !e.coffre.pris && e.coffre.x === nx && e.coffre.y === ny) {
      djCoffreOuvre(e, a);
      return;
    }
    /* LE DECOR DANS LEQUEL ON MARCHE : une porte, un lit, le tableau des missions. Rien
     * ne se tient dessus — ce ne sont pas des acteurs —, donc le test passe AVANT celui
     * des acteurs, comme le coffre. C'est le meme geste que tout le reste du jeu : on
     * avance dedans. */
    if (e.ville) {
      /* ET TOUT CECI EST UN GESTE DE JOUEUR, PAS DE MACHINE (6 octobre 2026).
       *
       * La regle existait pour les PNJ trente lignes plus bas — « parler est une
       * intention : seul un siege tenu par une personne en a une » — et elle valait
       * exactement autant pour le reste du village, ou on n'avait pas pense a la poser.
       * Le coequipier tenu par la machine colle au heros ; dans un bourg serre il bute
       * sans arret dans le decor, et chaque bute DECLENCHAIT :
       *   — une PORTE : il emmenait l'equipe entiere dans une autre piece. C'est ce
       *     qu'Antoine a vu — « l'IA de l'allie ne doit pas pouvoir utiliser les tp » ;
       *   — un LIT : il faisait DORMIR tout le monde, donc passer l'heure. Celle-la est
       *     la pire des quatre et ne se voyait pas : l'heure est la seule chose qui ouvre
       *     la scene du soir d'un chapitre, et le seul geste qui la fasse avancer etait
       *     cense etre un choix ;
       *   — un PANNEAU : il remplissait le journal d'ecriteaux que personne n'avait lus ;
       *   — le TABLEAU des missions : un comptoir s'ouvrait sur l'ecran sans qu'on l'ait
       *     demande.
       *
       * UN SEUL GARDE EN TETE DU BLOC, et non quatre : tout ce qui est ici est du decor
       * qu'on utilise EN MARCHANT DEDANS, donc tout ce qui est ici demande une intention.
       * Le pas est consomme et personne ne bouge — exactement ce que fait deja la bute
       * dans un tenancier. */
      if (choix.ia) return;
      var pt = e.portes && e.portes[nx + ',' + ny];
      if (pt) { djVilleVa(e, pt); return; }
      if (e.lits && e.lits.has(nx + ',' + ny)) { djVilleDort(e); return; }
      if (e.mots && e.mots[nx + ',' + ny]) {
        /* UN PANNEAU SE LIT EN MARCHANT DEDANS. Meme geste que le tableau des missions,
         * que le comptoir et que le dormeur : le village entier s'utilise au pas. */
        djDit(e, e.mots[nx + ',' + ny], '');
        return;
      }
      if (e.tableau && e.tableau.has(nx + ',' + ny)) {
        e.comptoir = { quoi: 'missions', joueur: a.joueur || 1, nom: 'TABLEAU DES MISSIONS',
          num: 0, t0: Date.now() };
        djDit(e, 'Le tableau des missions. Des gens ont besoin d’aide.', '');
        return;
      }
    }
    var la = djActeurEn(e, nx, ny);
    if (la) {
      // MARCHER DANS UN DORMEUR LE REVEILLE, et c'est le seul geste pour le faire : on
      // pousse le museau contre lui, comme dans Donjon Mystere. Le test passe AVANT
      // celui du camp, sinon `la.k !== a.k` en ferait un ennemi qu'on frappe.
      if (la.dormeur) { djReveille(e, a, la); return; }
      // ON PAIE EN MARCHANT DEDANS, comme on reveille un dormeur : le donjon entier se
      // joue au pas, un ecran de caisse serait la seule chose qui n'en soit pas.
      if (la.marchand) { djPaie(e, a); return; }
      /* ET C'EST LE MEME GESTE AU BOURG. Kecleon, Kangaskhan, Pelipper et Wigglytuff
       * s'abordent en marchant dedans — pas en visant un bouton qui flotterait au-dessus
       * de leur tete. Quatrieme usage de la meme regle ; c'est ce qui fait qu'elle se
       * devine sans qu'on l'explique. */
      if (la.pnj || la.badaud) {
        /* ET C'EST UN GESTE DE JOUEUR, PAS DE MACHINE. Le coequipier tenu par l'IA suit
         * le heros de pres ; dans une place peuplee il bute sans arret dans quelqu'un,
         * et chaque bute ouvrait une bulle que PERSONNE n'avait demandee — on lisait le
         * bonjour de Keunotor parce que la machine avait vise la case d'a cote. Parler
         * est une intention : seul un siege tenu par une personne en a une. */
        if (choix.ia) return;
        djVilleAborde(e, a, la);
        return;
      }
      /* ON NE TRAVERSE PAS : marcher dans un ennemi, c'est le frapper — de l'ATTAQUE
       * NORMALE, celle qui ne coute pas de PP et qu'on garde jusqu'au bout de la
       * descente. C'etait `a.moves[0]` : la premiere case de la plaque partait donc
       * GRATUITEMENT a chaque pas dans un ennemi, PP a zero comprise et attaque coupee
       * comprise — un bouton « frapper sans payer » que personne n'avait demande, et
       * qui tirait au hasard Charme ou un rayon de dix cases selon l'espece.
       *
       * L'ELAN PART AUSSI (`frappeT`), et il ne partait pas : le coup enlevait des
       * points de vie sans que le sprite bouge, et `djPas` ne comptait pas ce coup-la
       * dans l'echelonnement — deux coups du meme tour se superposaient des qu'un des
       * deux etait un pas dans l'ennemi. */
      if (la.k !== a.k) {
        a.frappeT = Date.now() + (e.retard || 0); a.frappeD = a.dir;
        djFrappe(e, a, la, djCoupDeBase(a));
      }
      return;
    }
    a.ax = a.x; a.ay = a.y; a.at = Date.now();
    a.x = nx; a.y = ny;
    if (a.k === 'joueur') {
      // ON RAMASSE AVANT DE DECLENCHER : un piege peut teleporter, et l'objet de la
      // case qu'on vient de quitter serait alors perdu sans qu'on l'ait vu.
      // ... MAIS CE QUI EST A VENDRE SE DEMANDE D'ABORD (voir `djEtalDemande`).
      if (!djEtalDemande(e, a, nx, ny, choix)) djRamasse(e, a, nx, ny);
      djRamasseSous(e, a, nx, ny);
      djDeclenche(e, a, nx, ny);
      if (e.salleMonstre && !e.salleMonstre.vue) {
        var sm = e.salleMonstre;
        if (a.x >= sm.x && a.x < sm.x + sm.w && a.y >= sm.y && a.y < sm.y + sm.h) {
          sm.vue = true;
          djDit(e, 'SALLE MONSTRE ! ' + sm.combien + ' ennemis vous encerclent.', 'mal');
        }
      }
    }
    return;
  }
  /* UTILISER UN OBJET EST UN CHOIX COMME UN AUTRE, et c'est ce qui le fait marcher en
   * ligne sans une ligne de reseau en plus : il part par `/api/choix`, l'arbitre le
   * joue, et les deux ecrans voient le resultat dans le meme bulletin. */
  if (choix.t === 'super') { djSuper(e, a, choix); return; }
  if (choix.t === 'objet') { djUtilise(e, a, choix.i, choix.pour); return; }
  // JETER EST UN CHOIX COMME UTILISER : meme tuyau, meme tour depense, et l'ami voit
  // l'objet apparaitre au sol dans le meme bulletin.
  if (choix.t === 'jette') { djJette(e, a, choix.i); return; }
  // VENDRE est un choix comme utiliser : il coute le tour, et il part par le meme
  // tuyau — le salon n'a rien a apprendre de plus pour que la boutique marche a deux.
  if (choix.t === 'vendre') { if (djAuComptoir(e, a)) djVend(e, a, choix.i); return; }
  if (choix.t === 'attaque') {
    var mv = a.moves[choix.i];
    // COUPEE, ELLE NE PART PAS — de la case grisee comme du reseau. La machine la saute
    // deja (`djMeilleure`) ; ici c'est le garde-fou du salon, qui recoit des numeros de
    // case sans savoir d'ou ils viennent.
    if (!mv || mv.reste <= 0 || mv.off) return;
    var cibles = djCibles(e, a, mv);
    if (!cibles.length) {
      djDit(e, a.nom + ' frappe dans le vide.', ''); mv.reste--; djPlusDePP(e, a); return;
    }
    mv.reste--;
    /* LE MOT QUI EVITE L'IMPASSE. Quand la derniere case se vide, la plaque n'a plus que
     * quatre boutons gris (`b.disabled` sur `reste <= 0`) et RIEN ne dit qu'il reste un
     * geste. Il tombe ici, a l'instant exact ou ca arrive, et une seule fois : la case
     * suivante ne partira plus, `reste <= 0` la renvoie en tete de branche. */
    djPlusDePP(e, a);
    /* ON SE TOURNE VERS SA CIBLE. L'elan partait dans la direction ou le Pokemon
     * REGARDAIT — celle de son dernier pas —, et le sprite montrait cette direction-la.
     * On pouvait donc frapper l'ennemi qui est a l'est en se jetant vers le nord, dos
     * a lui : a l'ecran, un coup dans le vide qui enleve quand meme des points de vie.
     *
     * Le pivot est pose AVANT `frappeD`, sinon l'elan garderait l'ancienne direction ;
     * et pour une attaque de zone, c'est la premiere cible qui l'oriente — il faut bien
     * regarder quelque part, autant que ce soit quelqu'un. */
    var vise = cibles[0];
    // ON NE PIVOTE QUE VERS UN VOISIN. Pour un tir, la direction EST la visee : le
    // rayon vient d'en partir, se « tourner vers la cible » avec deux signes ferait
    // regarder en diagonale une cible alignee a six cases, et le tir suivant partirait
    // de travers.
    if (vise && Math.max(Math.abs(vise.x - a.x), Math.abs(vise.y - a.y)) === 1) {
      a.dir = djLigne(Math.sign(vise.x - a.x), Math.sign(vise.y - a.y));
    }
    a.frappeT = Date.now() + (e.retard || 0); a.frappeD = a.dir;
    // CE QUI PART, UNE FOIS POUR TOUTE L'ATTAQUE : ici, et pas dans `djFrappe`, parce
    // que c'est le seul endroit qui connait TOUTES les cibles — un souffle doit aller
    // jusqu'a la plus loin, et une onde de salle ne se pose qu'une fois.
    djLanceGeste(e, a, mv, cibles, a.frappeT);
    cibles.forEach(function (c) { djFrappe(e, a, c, mv); });
  }
}

/* ----------------------------------------------------------------- LES PORTEES ---
 *
 * Donjon Mystere ne connait pas « une attaque = la case d'en face ». Il a HUIT portees,
 * et c'est la portee qui explique la puissance : Tranch'Herbe vaut 2 parce qu'il balaie
 * dix cases, Seisme 5 parce qu'il nettoie la salle entiere. Les trente-trois attaques a
 * dix cases et les douze a deux cases tapaient au contact comme les autres — donc la
 * puissance basse d'un tir long sans le tir long, soit 1,8 fois moins pour rien.
 *
 * Elles viennent de la table de la ROM (`lib/moves-pmd.json`), y compris QUI elles
 * touchent : elle ecrit « Enemy in front » mais « **Pokemon** within a 10 tile range »
 * et « Enemies **and allies** in the room ». C'est la, dans le nom, la regle du tir ami.
 */
var DJ_P_DEVANT = 1;        // la case d'en face
var DJ_P_COIN = 2;          // la meme, meme a travers un coin de mur
var DJ_P_LIGNE = 3;         // tout droit, jusqu'au premier Pokemon ou au premier mur
var DJ_P_DEUX = 4;          // tout droit, mais deux cases
var DJ_P_VOISINS = 5;       // les huit cases autour
var DJ_P_SALLE = 6;         // toute la salle
var DJ_P_SALLETOUS = 7;     // toute la salle, allies compris
var DJ_P_FLANCS = 8;        // la case d'en face et ses deux flancs
/* SOI-MEME. La neuvieme n'est pas de la ROM : elle vient des crans de stats. Danse-Lames
 * ne vise personne — et `djCibles` ne rendait JAMAIS le lanceur, ce qui en aurait fait
 * une attaque qui « frappe dans le vide » a chaque fois. C'est le SIGNE du cran qui
 * l'attribue (`cranPortee` dans `lib/moveset.js`) : ce qui monte va sur soi, ce qui
 * baisse sur l'en face — de cette facon-la, aucune attaque ne peut renforcer l'ennemi. */
var DJ_P_MOI = 9;
var DJ_LIGNE_MAX = 10;      // « within a 10 tile range », le chiffre est le leur

/** Les huit cases autour d'un acteur, en commencant par celle qu'il regarde. */
/* `tous` A DISPARU DE CETTE SIGNATURE (8 octobre 2026) : il ne voulait dire qu'une chose —
 * « les allies comptent comme des cibles » —, jamais « combien de cibles ». Les huit cases
 * sont balayees dans tous les cas, et c'est le FILTRE qui changeait. Le tir allie etant
 * retire, il ne restait rien a commander. */
function djAutourDe(e, a) {
  var out = [];
  for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    var la = djActeurEn(e, a.x + dx, a.y + dy);
    // UN DORMEUR NE SE VISE PAS. Il n'est ni de notre cote ni de l'autre : c'est un
    // Pokemon roule en boule par terre, et le frapper en passant serait le seul moyen
    // de perdre la recrue du donjon sans l'avoir voulu.
    if (la && djNeutre(la)) continue;
    if (la && la.pv > 0 && la.k !== a.k) out.push(la);
  }
  return out;
}

/** La salle ou se tient un acteur — rien s'il est dans un couloir. */
function djSalleDe(e, a) {
  var s = (e.carte && e.carte.salles) || [];
  for (var i = 0; i < s.length; i++) {
    if (a.x >= s[i].x && a.x < s[i].x + s[i].w && a.y >= s[i].y && a.y < s[i].y + s[i].h) return s[i];
  }
  return null;
}

/**
 * LE RAYON. Il part de la case d'en face et avance tout droit ; il s'arrete au premier
 * MUR — une mare ne l'arrete pas, on tire par-dessus — et au premier ADVERSAIRE, qu'il
 * touche.
 *
 * UN ALLIE EST TRANSPARENT (8 octobre 2026). Antoine : « enleve le tir allie
 * completement, les projectiles que j'envoie doivent traverser mes allies sans les
 * toucher ». Il y avait DEUX comportements et les deux sont partis :
 *
 *   — `tous` rendait l'allie CIBLE (`if (tous) return [la]`) : c'etait la regle de la ROM,
 *     qui le dit dans le nom de ses portees — « **Pokemon** within a 10 tile range ». Elle
 *     est abandonnee a la demande d'Antoine, et il a raison sur le fond : a trois sur un
 *     telephone, on ne lit pas un petit plan de portee avant chaque coup ;
 *   — et sans `tous`, l'allie ARRETAIT le tir sans le prendre (`return []`). C'etait la
 *     moitie la plus agacante : le coequipier colle au chef eteignait toutes ses attaques
 *     a distance sans que rien ne le dise. Le projectile lui passe desormais au travers,
 *     exactement comme au-dessus d'un dormeur.
 *
 * Il s'arrete toujours au premier adversaire : ce n'est pas un rayon qui PERCE, c'est un
 * rayon qui ignore les siens. Deux questions differentes, et la seconde n'a pas ete posee.
 */
function djRayon(e, a, max) {
  var d = djDelta(a.dir);
  if (!d[0] && !d[1]) return [];
  for (var i = 1; i <= max; i++) {
    var x = a.x + d[0] * i, y = a.y + d[1] * i;
    if (!djLibre(e.carte, x, y)) return [];
    var la = djActeurEn(e, x, y);
    if (!la || la.pv <= 0) continue;
    // le rayon PASSE au-dessus d'un dormeur : ni cible, ni obstacle — sinon un Pokemon
    // endormi au milieu d'un couloir eteindrait toutes les attaques a distance
    if (djNeutre(la)) continue;
    // ... ET AU-DESSUS DES SIENS, pour la meme raison et depuis le 8 octobre 2026.
    if (la.k === a.k) continue;
    return [la];
  }
  return [];
}

/**
 * QUI L'ATTAQUE TOUCHE, SELON SA PORTEE — ET JAMAIS LES SIENS (8 octobre 2026).
 *
 * `mv.tous` n'est plus lu ici. Il ne voulait dire qu'une chose — « les allies comptent
 * comme des cibles » — et le tir allie a ete retire a la demande d'Antoine. Le champ reste
 * dans les donnees du repertoire : c'est le releve de la ROM, qui note ainsi ses attaques
 * de zone, et on ne reecrit pas un releve parce qu'on a change une regle. Il ne commande
 * simplement plus rien.
 *
 * UNE SEULE LIGNE DIT TOUT, ET ELLE EST REPETEE CINQ FOIS : `c.k !== a.k`. Elle vaut pour
 * les deux camps — un ennemi ne ramasse pas ses congeneres dans un Seisme non plus. C'est
 * la meme regle pour tout le monde, ce qui est la seule facon de ne pas avoir a l'expliquer.
 */
function djCibles(e, a, mv) {
  var portee = (mv && mv.portee) || DJ_P_DEVANT;
  var d = djDelta(a.dir);

  // SOI-MEME : le lanceur, et lui seul. Rendu avant tout le reste — un buff n'a pas de
  // direction, et le chercher « devant » le ferait rater contre un mur.
  if (portee === DJ_P_MOI) return a.pv > 0 ? [a] : [];

  if (portee === DJ_P_LIGNE) return djRayon(e, a, DJ_LIGNE_MAX);
  if (portee === DJ_P_DEUX) return djRayon(e, a, 2);

  if (portee === DJ_P_VOISINS) return djAutourDe(e, a);

  if (portee === DJ_P_SALLE || portee === DJ_P_SALLETOUS) {
    var s = djSalleDe(e, a);
    // DANS UN COULOIR, une attaque de salle ne porte que sur ses voisins : il n'y a pas
    // de salle a nettoyer, et elle ne doit pas se transformer en coup dans le vide.
    if (!s) return djAutourDe(e, a);
    /* ET LA SALLE NE RAMASSE PLUS LES SIENS. `DJ_P_SALLETOUS` disait « tout ce qui est
     * dans la piece, allies compris » ; les deux portees de salle ne se distinguent plus
     * que par leur DESSIN dans le bouton. C'etaient les attaques les plus dangereuses de
     * cette regle — un Seisme ramassait l'equipe entiere. */
    return e.acteurs.filter(function (c) {
      if (c === a || c.pv <= 0) return false;
      if (djNeutre(c)) return false;
      if (c.k === a.k) return false;
      return c.x >= s.x && c.x < s.x + s.w && c.y >= s.y && c.y < s.y + s.h;
    });
  }

  if (portee === DJ_P_FLANCS) {
    // la case d'en face et les deux qui la flanquent : on tourne le vecteur d'un cran
    // de chaque cote plutot que de coder neuf cas a la main.
    var l = djLigne(d[0], d[1]);
    return [l, (l + 7) % 8, (l + 1) % 8].map(function (dir) {
      var q = djDelta(dir);
      return djActeurEn(e, a.x + q[0], a.y + q[1]);
    }).filter(function (c) {
      return c && c.pv > 0 && !djNeutre(c) && c.k !== a.k;
    });
  }

  // DEVANT, et « devant meme a travers un coin ». Les deux se confondent ici : nos
  // heros se deplacent deja en diagonale sans se soucier des coins, refuser le coup
  // la ou l'on accepte le pas serait incoherent.
  var devant = djActeurEn(e, a.x + d[0], a.y + d[1]);
  if (devant && djNeutre(devant)) return [];
  if (devant && devant.pv > 0 && devant.k !== a.k) return [devant];
  // sinon le premier venu au contact : dans un donjon on est presque toujours colle, et
  // viser demanderait un geste de plus a chaque coup.
  var colles = djAutourDe(e, a);
  return colles.length ? [colles[0]] : [];
}

function djDelta(ligne) {
  var t = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
  return t[ligne] || [0, 1];
}

/* ==================================================== L'ATTAQUE NORMALE ======
 * CE QU'ON FAIT QUAND ON N'A PLUS RIEN. Les quatre cases de la plaque se vident — vingt
 * PP par attaque, une descente de neuf etages — et il ne restait alors RIEN : quatre
 * boutons gris, un ennemi colle, et pas un geste qui enleve un point de vie. C'est le
 * trou que Donjon Mystere bouche avec l'attaque du bouton A, qui ne coute pas de PP et
 * qu'on garde jusqu'au bout.
 *
 * ELLE NE SE LANCE PAS PAR UN BOUTON : ON MARCHE DANS L'ENNEMI. C'est deja le geste du
 * jeu d'origine, et c'est le seul qui n'ajoute pas une cinquieme case a une plaque qui
 * se dispute deja ses deux cents pixels. Elle part donc QU'IL RESTE DES PP OU NON — un
 * pas vers un voisin hostile est toujours un coup, jamais une traversee.
 *
 * TROIS DECISIONS QUI NE SE DEVINENT PAS.
 *
 *   1. ELLE VAUT MOINS D'UN TIERS D'UNE VRAIE ATTAQUE (`DJ_COUP_PART`), et la puissance
 *      ne suffisait pas a l'obtenir. Dans la formule de Donjon Mystere la puissance
 *      s'AJOUTE (`(A + P) x 0,6`) au lieu de multiplier : entre une puissance de 1 et
 *      les 6 de Charge il n'y a que trois points d'ecart, le gros du degat venant du
 *      terme de niveau. Une attaque normale a puissance 1 aurait donc tape aux quatre
 *      cinquiemes de Charge, gratuitement et sans fin — les PP n'auraient plus servi a
 *      rien. C'est une FRACTION qu'il faut, pas une petite puissance.
 *   2. ELLE NE RATE JAMAIS (`pr: 100`). C'est le dernier recours : un dernier recours
 *      qui echoue une fois sur vingt rend des tours ou il n'existe litteralement aucun
 *      geste utile. Tout le reste du tirage de precision lui passe dessus (confusion
 *      comprise : celle-la est un statut, pas un defaut de l'attaque).
 *   3. ELLE EST DE TYPE NORMAL, donc elle porte le STAB de ceux qui le sont et se fait
 *      renvoyer par la roche et l'acier. Sans type, l'impact serait dessine en
 *      `#141c28` — la couleur des inconnus, soit un eclat noir sur un fond noir — et
 *      elle echapperait a la table des types, la seule chose que le joueur lit pour
 *      choisir ou frapper.
 *
 * Elle n'a pas de PP et personne ne les depense : `reste` est la parce que tout le reste
 * du code lit ce champ, pas parce qu'il descend.
 */
// MESURE, sur un heros contre un ennemi de son etage : dix coups de base au premier
// palier, vingt-deux au dernier, la ou Charge — la plus faible des vraies attaques — en
// demande trois puis sept. Soit UN TIERS d'elle, partout. Assez pour achever un blesse
// et se replier vers l'escalier, jamais assez pour que les PP cessent d'etre un budget.
var DJ_COUP_PART = 0.35;

var DJ_COUP = {
  id: 'coup', nom: 'Attaque normale', type: 'Normal', cat: 'phy', p: 1,
  pp: 1, reste: 1, niv: 0, portee: DJ_P_DEVANT, tous: 0, y: 1,
  statut: '', crans: null, pr: 100, off: 0,
  // LE DRAPEAU QUE LIT `djDegats`, et le seul endroit ou l'attaque normale differe d'une
  // autre : un facteur de plus dans la meme chaine que le type, le STAB et la meteo.
  deBase: 1,
};

/** L'attaque qu'on a toujours, celle du pas dans l'ennemi. */
function djCoupDeBase(a) { return DJ_COUP; }

/** Plus une seule attaque a lancer : c'est le moment ou l'attaque normale devient tout. */
function djSansPP(a) {
  var m = (a && a.moves) || [];
  for (var i = 0; i < m.length; i++) { if (m[i] && m[i].reste > 0) return false; }
  return true;
}

/** ... et le mot qu'il faut a cet instant-la : on n'est pas desarme, on marche dedans. */
function djPlusDePP(e, a) {
  if (!a || a.k !== 'joueur' || !djSansPP(a)) return;
  djDit(e, a.nom + " n'a plus de PP — marche dans un ennemi pour le frapper.", 'mal');
}

function djFrappe(e, a, c, mv) {
  if (!mv) return;
  /* LA CONFUSION ENVOIE UNE FRAPPE SUR QUATRE A COTE — et le tour est bel et bien
   * consomme, comme le PP : rater sans rien perdre ne serait pas un statut, ce serait
   * une animation. */
  if (djStatutRate(a)) {
    djDit(e, a.nom + ' est confus — son coup part à côté.', a.k === 'joueur' ? 'mal' : '');
    return;
  }
  /* LE RATE SE TIRE PAR CIBLE et non par attaque : une attaque de salle qui
   * toucherait tout ou rien sur un seul jet rendrait la precision binaire la ou elle
   * doit etre une usure. Et il se VOIT au-dessus de la tete — le journal defile, et
   * c'est justement quand il ne se passe rien qu'on a besoin de savoir pourquoi. */
  if (!djAtteint(a, mv)) {
    c.touche = Date.now() + (e.retard || 0);
    djFlotte(e, c, 'raté', '#9aa7ba', c.touche);
    djDit(e, a.nom + ' rate ' + c.nom + '.', a.k === 'joueur' ? 'mal' : '');
    return;
  }
  /* UNE ATTAQUE DE STATUT NE FAIT AUCUN DEGAT, et c'est tout le trou qu'il fallait
   * boucher : la categorie n'avait que deux valeurs (`'phy' : 'spe'`), donc Danse-Lames
   * etait rangee en SPECIALE et frappait comme les autres — avec une puissance de zero,
   * ce qui donnait le coup le plus faible du jeu au lieu d'un buff. La troisieme valeur
   * (`'sta'`, posee par `lib/moveset.js`) sort ICI, avant le moindre calcul de degats :
   * pas de nombre rouge, pas de « super efficace », pas de K.O. possible.
   *
   * Le rate et la confusion, eux, sont AU-DESSUS : une Danse-Lames peut partir a cote
   * comme n'importe quoi d'autre, et Toile a 95 % de precision chez eux. */
  if (mv.cat === 'sta') { djFrappeCrans(e, a, c, mv); return; }
  /* ABSORB-VOLT / ABSORB-EAU : LE COUP SOIGNE AU LIEU DE BLESSER (objectif 14). Il sort
   * ICI, au meme endroit que l'attaque de statut et pour la meme raison : pas de nombre
   * rouge, pas de « super efficace », pas de K.O. possible — et le PP du tireur est
   * quand meme consomme, il a bien lance son coup.
   *
   * Le vert est celui des PV qu'on regagne (`djUtilise`, la baie) : c'est la meme chose
   * qui arrive, il n'y a aucune raison d'en changer. */
  if (djTalentAbsorbe(c, mv)) {
    var quandA = Date.now() + (e.retard || 0);
    var gainA = Math.max(1, Math.round(c.pvMax / DJ_TALENT_SOIN));
    var avantA = c.pv;
    c.pv = Math.min(c.pvMax, c.pv + gainA);
    djDit(e, a.nom + ' utilise ' + mv.nom + ' — ' + c.nom + ' l’absorbe !',
      c.k === 'joueur' ? 'bien' : 'mal');
    if (c.pv > avantA) djFlotte(e, c, '+' + (c.pv - avantA), '#7ee07a', quandA);
    return;
  }
  var crit = djCritique(undefined, a);
  var r = djDegats(a, c, mv, e.types, Math.random(), e.meteo, crit);
  /* CE QUE LES SUPER CAPACITES CHANGENT, en un seul endroit (`djSupDegats`) : l'intangible
   * et l'immunite au feu rendent zero, la carapace divise, le feu et le combat multiplient.
   * Pose ICI et non dans `djDegats` : la formule des types est deja un empilement delicat,
   * et ces cas-la ne viennent pas des types. */
  r.pts = djSupDegats(e, a, c, mv, r.pts);
  c.pv = Math.max(0, c.pv - r.pts);
  djSupFeuDeborde(e, a, c, r.pts);
  // UN HEROS QUI ENCAISSE RALENTIT LE TOUR SUIVANT, meme si le tireur est a six cases
  // ou deja mort : ce qui compte est qu'il vienne de nous arriver quelque chose.
  if (c.k === 'joueur' && r.pts > 0) djBlesse(e);
  /* LE COUP SE VOIT AVANT DE SE LIRE. Tout partait au meme instant : l'elan, le
   * clignotement de la cible et le nombre de degats se superposaient en un dixieme de
   * seconde, et avec plusieurs combattants dans le tour on ne savait plus qui avait
   * frappe qui. `e.retard`, pose par `djPas`, echelonne les coups d'un tour ; et le
   * nombre, lui, n'apparait qu'une fois l'elan arrive au contact. */
  var quand = Date.now() + (e.retard || 0);
  var col = (typeof djCouleurType === 'function' ? djCouleurType(mv.type) : '#fff');
  // AU-DELA D'UNE CASE, on montre le trajet avant l'impact : l'impact s'ouvre alors au
  // bout du trajet, et non de nulle part. Le rayon, le cone et l'onde le montrent deja
  // (`djLanceGeste`) ; le trait nu ne sert plus qu'a ce qu'aucun d'eux ne couvre.
  var loin = djEcart(a, c) > 1;
  if (loin && !djGesteLance(mv)) djTrait(e, a, c, col, quand);
  // LE CLIGNOTEMENT DE LA CIBLE SUIT L'IMPACT, et non le depart du coup : sous une onde
  // de salle, le fond de la piece encaissait un quart de seconde avant que l'onde ne
  // l'atteigne.
  var tImp = quand + djImpactQuand(mv, a, c);
  c.touche = tImp;
  djCoup(e, c, col, tImp, { g: djGesteImpact(mv), sx: a.x, sy: a.y,
    crit: (r.crit && r.pts > 0) ? 1 : 0 });
  var dit = r.eff === 0 ? 'Ça ne lui fait rien.'
    : r.eff > 1 ? "C'est super efficace !" : r.eff < 1 ? "Ce n'est pas très efficace…" : '';
  // UN CRITIQUE INVISIBLE N'EST QU'UN DEGAT QUI VARIE : il se DIT, et le nombre qui
  // monte au-dessus de la tete change de couleur et de taille.
  if (r.crit && r.pts > 0) dit = 'Coup critique ! ' + dit;
  djDit(e, a.nom + ' utilise ' + mv.nom + '. ' + (r.pts ? '−' + r.pts + ' PV. ' : '') + dit,
    a.k === 'joueur' ? 'j' + a.joueur : 'mal');
  /* LE NOMBRE DIT LE CRITIQUE : un `!` devant, du jaune vif, et un tiers plus gros. La
   * couleur seule ne suffisait pas — le « super efficace » est deja dore, et deux ors
   * voisins ne se distinguent pas au-dessus d'une tete de quarante pixels. */
  djFlotte(e, c, (r.crit ? '!' : '') + '−' + r.pts,
    r.crit ? '#fff3a0' : (r.eff > 1 ? '#ffd166' : '#ff9d8a'),
    tImp + DJ_ELAN * 0.06, 0, r.crit ? 1 : 0);
  /* LE STATUT SE POSE APRES LES DEGATS, et seulement sur qui tient encore debout :
   * empoisonner un Pokemon qui vient de tomber n'a pas de sens, et la ligne de journal
   * arriverait apres celle du K.O. */
  if (mv.statut && c.pv > 0) djStatutPose(e, c, mv.statut);
  /* STATIK, CORPS ARDENT, POINT POISON : LE CONTACT SE PAIE (objectif 14). Il vient
   * APRES le statut de l'attaque — on n'en cumule jamais deux, et c'est celui du coup qui
   * doit gagner — et seulement si le PORTEUR tient encore debout : un talent de peau ne
   * pique plus quand son proprietaire est tombe. */
  if (c.pv > 0) djTalentContact(e, c, a, mv);
  if (c.pv <= 0) {
    /* ON NE RECRUTE PLUS EN TUANT — mais on gagne TOUJOURS de l'experience, et il faut
     * que ca SE VOIE. Le journal disait « Spododo est vaincu. » et rien d'autre : la
     * jauge d'experience est un liseré de deux pixels en pied de plaque, et il faut dix
     * ennemis pour la remplir. Abattre un monstre ne rapportait donc visiblement RIEN,
     * et la premiere conclusion — la bonne, vu ce qu'on voit — a ete que le recrutement
     * avait emporte l'experience avec lui. Le nombre est desormais sur la ligne du K.O.
     * et monte au-dessus de chaque heros qui l'encaisse.
     *
     * Le gain est CALCULE avant d'etre distribue (`djGain` est pure) : `djXp` peut faire
     * monter d'un niveau, et `djMonte` ecrit alors dans le journal. Appele avant la ligne
     * du K.O., on lirait « passe au niveau 13 ! » puis « est vaincu. ». */
    var recolte = (c.k === 'ennemi' && a.k === 'joueur') ? djGain(c.niveau) : 0;
    djDit(e, c.nom + (c.k === 'joueur' ? ' est K.O. !' : ' est vaincu.')
      + (recolte ? ' +' + recolte + ' Exp.' : ''),
      c.k === 'joueur' ? 'mal' : 'bien');
    if (recolte) djXp(e, a, c);
    // LA REANIGRAINE REPOND ICI, et c'est le seul endroit ou un heros peut tomber : les
    // pieges et les statuts s'arretent a 1 PV, l'Explograine ne touche pas les siens.
    if (c.k === 'joueur') djReanime(e, c);
    // ET LA MISSION COMPTE SA TETE (objectif 8). Ici, avec l'experience : c'est le seul
    // endroit ou un ennemi tombe sous un coup de l'equipe, des deux cotes du reseau.
    if (recolte) djMissionTue(e, c);
    if (c.boss) {
      /* IL TOMBE, ET LA DESCENTE N'EST PAS FINIE. Elle l'etait dans la seconde : l'ecran
       * de fin surgissait sur le dernier coup, et le tresor du donjon n'existait pas. Un
       * coffre s'ouvre maintenant la ou il se tenait, et c'est LUI la sortie — on repart
       * avec ce qu'on etait venu chercher, ou l'on reste souffler dans la salle. */
      djDit(e, 'Le gardien de l\'étage est tombé !', 'bien');
      djCoffrePose(e, c);
    }
  }
}

/**
 * LE COUP QUI NE FAIT PAS DE DEGAT : il pose des crans, et rien d'autre.
 *
 * TROIS CHOSES QUI NE SE DEVINENT PAS.
 *
 *   — IL FAUT QUE CA SE VOIE. Sans un nombre au-dessus de la tete, une Danse-Lames est
 *     un tour ou il ne se passe RIEN : la ligne de journal defile, la plaque n'a qu'un
 *     portrait de quarante pixels, et l'on conclut que le bouton est casse. D'ou les
 *     fleches qui montent (`▲▲ ATQ`), a la place du « −12 » des autres coups.
 *   — L'ELAN PART QUAND MEME. Meme pour un buff sur soi : c'est le seul signe, a
 *     l'ecran, que le tour a bien ete consomme par ce bouton-la.
 *   — LE VERT EST PRIS. C'est celui des PV qu'on regagne (`djSoigne`) ; un cran qui
 *     monte est en OR, un cran qui baisse en rouge pale, comme les degats — c'est bien
 *     quelque chose qu'on perd.
 */
var DJ_CRAN_HAUT = '#ffd166';    // un cran qui monte : l'or
var DJ_CRAN_BAS = '#ff9d8a';     // un cran qui baisse : le rouge pale des degats

function djFrappeCrans(e, a, c, mv) {
  var quand = Date.now() + (e.retard || 0);
  var col = (typeof djCouleurType === 'function' ? djCouleurType(mv.type) : '#fff');
  djDit(e, a.nom + ' utilise ' + mv.nom + '.', a.k === 'joueur' ? 'j' + a.joueur : 'mal');
  /* LA SPIRALE SE JOUE MEME SUR SOI — c'est tout l'interet : une Danse-Lames est un
   * tour ou il ne se passait RIEN a l'ecran, et le `djCoup` d'avant etait saute sur sa
   * propre case parce qu'un impact sur soi se lit comme un coup encaisse. Une spirale,
   * elle, ne ressemble pas a un coup : elle monte (or) ou elle descend (rouge pale),
   * comme les fleches qui partent juste apres. Le CLIGNOTEMENT, lui, reste reserve a ce
   * qu'on encaisse. */
  var somme = 0, nb = 0;
  for (var kc in (mv.crans || {})) { if (!DJ_CRANS[kc]) continue; somme += mv.crans[kc]; nb++; }
  var monte = nb ? somme > 0 : false;
  var tImp = quand + djImpactQuand(mv, a, c);
  if (c !== a) {
    c.touche = tImp;
    if (djEcart(a, c) > 1 && !djGesteLance(mv)) djTrait(e, a, c, col, quand);
  }
  djCoup(e, c, nb ? (monte ? DJ_CRAN_HAUT : DJ_CRAN_BAS) : col, tImp,
    { g: DJ_G_SPIRALE, bas: monte ? 0 : 1 });
  var rang = 0;
  for (var k in (mv.crans || {})) {
    if (!DJ_CRANS[k]) continue;
    var bouge = djCranPose(e, c, k, mv.crans[k]);
    if (!bouge) continue;
    // ECHELONNES QUAND IL Y EN A DEUX (Calme-Mental monte ATS et DFS) : deux nombres au
    // meme instant sur la meme case ne se lisent pas.
    djFlotte(e, c, djCranFleches(bouge) + ' ' + DJ_CRANS[k].court,
      bouge > 0 ? DJ_CRAN_HAUT : DJ_CRAN_BAS,
      tImp + DJ_ELAN * 0.06 + rang * 220);
    rang++;
  }
  /* ET LE STATUT S'IL EN PORTE UN. Rien dans la table n'interdit a une attaque de statut
   * d'empoisonner aussi ; le test est le meme que pour un coup ordinaire, et il vient
   * APRES les crans pour que les lignes de journal arrivent dans l'ordre ou l'on agit. */
  if (mv.statut && c.pv > 0) djStatutPose(e, c, mv.statut);
}

/**
 * UNE DE SES ATTAQUES ATTEINT-ELLE LA PROIE D'ICI ? Rend son rang, ou −1.
 *
 * On l'essaie pour de vrai : on oriente l'acteur vers la proie et on demande a
 * `djCibles` ce que le coup toucherait. C'est la seule facon de ne pas reecrire les
 * huit portees une deuxieme fois — et donc de ne pas les voir diverger au premier
 * changement.
 */
function djTirPossible(e, a, proie) {
  var garde = a.dir;
  for (var i = 0; i < a.moves.length; i++) {
    var mv = a.moves[i];
    if (!mv || mv.reste <= 0 || mv.off) continue;
    if (mv.portee === DJ_P_DEVANT || mv.portee === DJ_P_COIN) continue;
    // une portee droite se vise : on ne peut tirer que si la proie est SUR un des huit axes
    if (mv.portee === DJ_P_LIGNE || mv.portee === DJ_P_DEUX || mv.portee === DJ_P_FLANCS) {
      var dx = proie.x - a.x, dy = proie.y - a.y;
      if (dx !== 0 && dy !== 0 && Math.abs(dx) !== Math.abs(dy)) continue;
      a.dir = djLigne(Math.sign(dx), Math.sign(dy));
    }
    var vise = djCibles(e, a, mv);
    if (vise.indexOf(proie) >= 0) return i;
    a.dir = garde;
  }
  a.dir = garde;
  return -1;
}

/**
 * L'ENNEMI. Il ne calcule pas de chemin : il voit, il vient, il frappe. Un donjon ou
 * chaque ennemi resout un plus court chemin donne des adversaires qui ne se trompent
 * jamais — ce n'est ni amusant ni credible a ce nombre de cases.
 */
function djIA(e, a) {
  /* LE GARDIEN BRISE SON SUPER, une fois, quand il a encaisse. Avant tout le reste : c'est
   * une decision de tour comme une autre, et elle remplace son attaque. */
  var sup = djSuperIA(e, a);
  if (sup) return sup;
  /* LES TENEBRES REDUISENT SA VUE A UNE CASE, jusqu'au bout de l'etage. Et un CHARME lui
   * fait chercher les siens : il ne change pas de camp (le retourner casserait le ciblage,
   * le compte des K.O. et le solde), il change de PROIE. */
  var portee = (e.supFin && e.supFin.tenebres) ? 1 : DJ_PORTEE;
  var chasse = a.charme > 0 ? 'ennemi' : 'joueur';
  var proie = null, mieux = 1e9;
  e.acteurs.forEach(function (j) {
    if (j.k !== chasse || j.pv <= 0 || j === a) return;
    // INVISIBLE : on ne le vise plus. Il reste dessine — on doit savoir ou l'on est — et
    // il ne traverse pas les murs : c'est une capacite de fuite, pas un passe-muraille.
    if (chasse === 'joueur' && djSupActif(e, 'kecleon') && djSupQui(e, 'kecleon') === j.joueur) return;
    var d = Math.max(Math.abs(j.x - a.x), Math.abs(j.y - a.y));
    if (d < mieux && d <= portee && djVoit(e.carte, a.x, a.y, j.x, j.y)) { mieux = d; proie = j; }
  });
  if (!proie) {
    var libres = djAutour(e.carte, a.x, a.y).filter(function (p) {
      return djPassable(e, p.x, p.y, a) && !djActeurEn(e, p.x, p.y);
    });
    if (!libres.length || Math.random() < 0.4) return { t: 'attend' };
    var p = libres[Math.floor(Math.random() * libres.length)];
    return { t: 'pas', dx: p.x - a.x, dy: p.y - a.y };
  }
  if (mieux === 1) {
    a.dir = djLigne(Math.sign(proie.x - a.x), Math.sign(proie.y - a.y));
    /* AU CONTACT, ON CHERCHE UNE ATTAQUE QUI RESTE — pas une au hasard. Le tirage
     * tombait sur une case vide ou sur une attaque a court de PP, et l'ennemi
     * renoncait : il tentait alors un pas SUR sa proie, qui echoue puisqu'elle occupe
     * la case. Resultat, une statue collee au heros, tour apres tour. Le hasard reste —
     * on ne veut pas d'un ennemi qui joue toujours la meme — mais parmi ce qu'il peut
     * VRAIMENT lancer. */
    var pretes = [];
    for (var k = 0; k < (a.moves || []).length; k++) {
      if (a.moves[k] && a.moves[k].reste > 0) pretes.push(k);
    }
    if (pretes.length) return { t: 'attaque', i: pretes[Math.floor(Math.random() * pretes.length)] };
    /* PLUS RIEN A LANCER : IL MARCHE DEDANS. C'etait un tour d'ATTENTE — le pas sur la
     * proie echouait, la case etant occupee par elle, et un pas rate est malhonnete.
     * Depuis l'attaque normale ce pas-la n'echoue plus : c'est le coup qu'on a toujours,
     * et l'ennemi y a droit comme nous. Sans ca, un adversaire a court de PP redevenait
     * la statue collee au heros — la meme qu'on avait chassee, par l'autre bout. */
    var px = Math.sign(proie.x - a.x), py = Math.sign(proie.y - a.y);
    if (!djPassable(e, a.x + px, a.y + py, a)) return { t: 'attend' };
    return { t: 'pas', dx: px, dy: py };
  }
  /* IL TIRE, S'IL SAIT TIRER. Sans ca la portee serait un bouton « gagner » reserve au
   * joueur : lui canarderait a six cases, l'ennemi passerait son tour a marcher sous le
   * feu. On ne cherche pas la meilleure attaque — un ennemi n'est pas un solveur —, on
   * prend la premiere de ses quatre qui atteint vraiment la proie depuis ou il est. */
  var tir = djTirPossible(e, a, proie);
  if (tir >= 0) return { t: 'attaque', i: tir };
  var dx = Math.sign(proie.x - a.x), dy = Math.sign(proie.y - a.y);
  if (!djPassable(e, a.x + dx, a.y + dy, a) || djActeurEn(e, a.x + dx, a.y + dy)) {
    if (djPassable(e, a.x + dx, a.y, a) && !djActeurEn(e, a.x + dx, a.y)) dy = 0;
    else if (djPassable(e, a.x, a.y + dy, a) && !djActeurEn(e, a.x, a.y + dy)) dx = 0;
    else return { t: 'attend' };
  }
  return { t: 'pas', dx: dx, dy: dy };
}

/* ======================================================= LE COEQUIPIER ===
 * A UN SEUL JOUEUR, le second Pokemon est tenu par la machine. Ce n'est pas un ennemi
 * retourne : un ennemi fonce et frappe, un coequipier doit SUIVRE — sans quoi on le perd
 * au deuxieme couloir, l'ecran se coupe, et l'escalier devient inatteignable puisqu'il
 * faut y etre a deux.
 *
 * D'ou l'ordre des priorites, qui est tout le comportement :
 *   1. le heros est sur l'escalier  -> on l'y rejoint. Sans cette regle en PREMIER, on
 *      ne descend jamais : le coequipier partirait toujours taper l'ennemi d'a cote.
 *   2. un ennemi est colle          -> on frappe, avec la meilleure attaque disponible.
 *   3. un ennemi est en vue ET le heros n'est pas loin -> on va au contact.
 *   4. sinon                        -> on colle au heros.
 */
/**
 * LE PREMIER PAS D'UN VRAI CHEMIN. Un ENNEMI ne calcule rien — il voit, il vient, il
 * frappe, et c'est voulu : un adversaire qui ne se trompe jamais n'est ni amusant ni
 * credible. LE COEQUIPIER, lui, n'a pas ce droit : il doit pouvoir REJOINDRE. Sans
 * chemin, il suivait la ligne droite et deux replis d'axe — une seule case de roche en
 * travers et il attendait indefiniment. En solo, le heros montait sur les marches et le
 * donjon n'avait plus de sortie : personne ne venait se coller a lui.
 *
 * Un parcours en largeur sur la carte, arrete des qu'on touche le but. Quinze cents
 * cases au pire, une fois par tour et seulement en solo : ca ne se mesure pas.
 */
/* `a` EST FACULTATIF, ET C'EST VOULU. Un chemin demande POUR QUELQU'UN passe par l'eau si
 * celui-la nage ; un chemin demande sans personne reste pessimiste, et c'est exactement ce
 * qu'il faut a la garantie « le mur d'acier ne scelle jamais l'etage » (`djSupMurPose`) :
 * elle doit valoir pour celui qui ne nage pas, sinon elle ne garantit rien. */
function djChemin(e, ax, ay, bx, by, a) {
  var c = e.carte, w = c.w, h = c.h;
  if (!djPassable(e, bx, by, a) && !(bx === ax && by === ay)) {
    // le but est occupe ou infranchissable : on vise ses abords
  }
  var vus = new Uint8Array(w * h);
  var pere = new Int32Array(w * h).fill(-1);
  var file = [ay * w + ax];
  vus[ay * w + ax] = 1;
  var but = -1;
  for (var t = 0; t < file.length && but < 0; t++) {
    var i = file[t], x = i % w, y = (i - x) / w;
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        var nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        var j = ny * w + nx;
        if (vus[j]) continue;
        if (nx === bx && ny === by) { pere[j] = i; but = j; dy = 2; break; }
        // UN ALLIE N'EST PAS UN MUR. Le compter comme tel fermait des couloirs entiers :
        // l'escalier au bout d'un boyau, le chef pose dessus, et le coequipier ne
        // trouvait plus AUCUN chemin — il attendait la fin des temps a dix cases de la.
        // Un ami finit toujours par bouger ; un ennemi, lui, barre vraiment.
        var occ = djActeurEn(e, nx, ny);
        /* UN MUR D'ACIER BARRE VRAIMENT (Super Métal, objectif 46). Il est un ACTEUR pour
         * pouvoir etre casse, mais pour un chemin c'est un mur : sans cette ligne, la
         * garantie « il ne scelle jamais l'etage » ne verifiait rien du tout — elle
         * demandait la route a une fonction qui traversait le mur. */
        if (!djPassable(e, nx, ny, a) || (occ && (occ.k === 'ennemi' || occ.mur))) continue;
        vus[j] = 1; pere[j] = i; file.push(j);
      }
    }
  }
  if (but < 0) return null;
  // on remonte jusqu'a la case juste apres le depart
  var q = but, depart = ay * w + ax;
  while (pere[q] !== depart && pere[q] >= 0) q = pere[q];
  if (pere[q] !== depart) return null;
  var qx = q % w, qy = (q - qx) / w;
  return { dx: qx - ax, dy: qy - ay };
}

/**
 * CE QUE LA MACHINE DECIDE PORTE SA MARQUE (`choix.ia`).
 *
 * « L'IA ne doit pas lancer une conversation en marchant vers un PNJ » : la question
 * n'est pas QUI marche, c'est QUI A DECIDE le pas. Le critere « cet acteur est-il tenu
 * par la machine ? » (`djTenuMachine`) passait par la RECRUE — en solo, le partenaire
 * de la place 2 est pilote lui aussi, et c'est justement celui qui colle au heros dans
 * une place peuplee. On marque donc la decision a la source : tout ce qui sort d'ici
 * est de la machine, ou que ce soit assis.
 */
function djPartenaire(e, a) {
  var c = djPartenaireVeut(e, a);
  if (c) c.ia = 1;
  return c;
}

function djPartenaireVeut(e, a) {
  /* LE CHEF SE CHERCHE DANS CET ETAGE-LA. Il se demandait a `djJoueur(1)`, qui lit la
   * partie GLOBALE : l'arbitre du jeu a deux doit donc reposer `ctx.DJ` avant chaque
   * appel, et un banc qui fait tourner deux etats a la fois suivait le mauvais heros.
   * Le parametre est deja la, autant s'en servir. */
  var chef = djHeros(e).filter(function (h) { return h.joueur === 1; })[0] || djJoueur(1);
  if (!chef || chef.pv <= 0) return { t: 'attend' };
  /* ALLER LA-BAS. La ligne droite tant qu'elle passe — c'est gratuit et c'est ce qu'on
   * fait nous-memes —, un VRAI CHEMIN des qu'elle ne passe plus.
   *
   * Il y avait ici deux « replis d'axe » : si la diagonale etait bouchee, on essayait
   * d'avancer en x seul, puis en y seul. Ce n'est pas un contournement, c'est un pas de
   * cote — et il peut tres bien ELOIGNER du but. Resultat, le coequipier faisait la
   * navette entre deux cases pendant que le heros attendait sur les marches, et le
   * donjon restait sans sortie. Le chemin, lui, ne se trompe pas ; les replis sont
   * partis avec le probleme.
   */
  var versCase = function (x, y) {
    var dx = Math.sign(x - a.x), dy = Math.sign(y - a.y);
    if (!dx && !dy) return { t: 'attend' };
    /* LE CHEMIN D'ABORD, TOUJOURS. La ligne droite etait prise des qu'elle etait libre —
     * c'etait l'economie evidente, et c'est elle qui bloquait : un pas droit peut etre
     * libre ET entrer dans un cul-de-sac. Le tour suivant, le pas droit depuis le
     * cul-de-sac est libre lui aussi, dans l'autre sens, et le coequipier fait la
     * navette entre deux cases pendant que le heros l'attend sur les marches. Un
     * parcours en largeur ne se trompe pas de porte ; il coute quinze cents cases une
     * fois par tour, et seulement quand la machine tient le second Pokemon. */
    var p = djChemin(e, a.x, a.y, x, y, a);
    if (p) return { t: 'pas', dx: p.dx, dy: p.dy };
    // aucun chemin (le but est mure) : on tente quand meme le pas droit
    if (djPassable(e, a.x + dx, a.y + dy) && !djActeurEn(e, a.x + dx, a.y + dy)) {
      return { t: 'pas', dx: dx, dy: dy };
    }
    return { t: 'attend' };
  };

  // 1. L'ESCALIER, des que le heros y est. Il suffit d'etre COLLE aux marches — la case
  // elle-meme est occupee par le chef, y marcher est impossible. Arrive a cote, on
  // s'arrete : sans ca il tournait autour en cherchant une case qu'il n'aurait jamais.
  if (e.escalier && chef.x === e.escalier.x && chef.y === e.escalier.y) {
    if (Math.max(Math.abs(a.x - e.escalier.x), Math.abs(a.y - e.escalier.y)) <= 1) {
      return { t: 'attend' };
    }
    return versCase(e.escalier.x, e.escalier.y);
  }

  // 2. au contact : la meilleure attaque, pas la premiere venue
  var colle = null;
  for (var dy2 = -1; dy2 <= 1 && !colle; dy2++) {
    for (var dx2 = -1; dx2 <= 1 && !colle; dx2++) {
      if (!dx2 && !dy2) continue;
      var la = djActeurEn(e, a.x + dx2, a.y + dy2);
      if (la && la.k === 'ennemi' && la.pv > 0) colle = la;
    }
  }
  if (colle) {
    var i = djMeilleure(e, a, colle);
    a.dir = djLigne(Math.sign(colle.x - a.x), Math.sign(colle.y - a.y));
    if (i >= 0) return { t: 'attaque', i: i };
    return { t: 'pas', dx: Math.sign(colle.x - a.x), dy: Math.sign(colle.y - a.y) };
  }

  // 3. un ennemi en vue — mais pas au prix de lacher le heros
  var loinDuChef = Math.max(Math.abs(chef.x - a.x), Math.abs(chef.y - a.y));
  if (loinDuChef <= 4) {
    var proie = null, mieux = 1e9;
    e.acteurs.forEach(function (m) {
      if (m.k !== 'ennemi' || m.pv <= 0) return;
      var d = Math.max(Math.abs(m.x - a.x), Math.abs(m.y - a.y));
      if (d < mieux && d <= DJ_PORTEE && djVoit(e.carte, a.x, a.y, m.x, m.y)) { mieux = d; proie = m; }
    });
    if (proie) return versCase(proie.x, proie.y);
  }

  // 4. coller au heros — a une case, pas dessus
  if (loinDuChef <= 1) return { t: 'attend' };
  return versCase(chef.x, chef.y);
}

/** L'indice de l'attaque qui fera le plus mal a cette cible, ou -1 s'il n'en reste aucune. */
function djMeilleure(e, a, cible) {
  var best = -1, score = 0;
  (a.moves || []).forEach(function (m, i) {
    // COUPEE, ELLE N'EXISTE PLUS POUR LA MACHINE — c'est tout l'objet du drapeau : on
    // coupe Seisme pour que le coequipier cesse d'arroser l'equipe avec.
    if (!m || m.reste <= 0 || m.off) return;
    /* UNE ATTAQUE DE STATUT NE SE NOTE PAS A SA PUISSANCE — elle vaut zero, donc la
     * machine ne l'aurait JAMAIS jouee, et le coequipier passerait la descente a ne pas
     * se servir de la moitie de son repertoire. Elle vaut un peu MOINS que le plus
     * faible des vrais coups (puissance 1, efficacite 0,7) : on frappe quand on peut,
     * on se prepare quand on n'a plus que ca. Et zero si le cran est deja au bout —
     * relancer Danse-Lames a +3 est un tour jete. */
    var v;
    if (m.cat === 'sta') v = djCranUtile(a, m) ? DJ_CRAN_IA : 0;
    else {
      var eff = djEff(e.types, m.type, cible.types);
      var stab = (a.types || []).indexOf(m.type) >= 0 ? 1.4 : 1;
      v = m.p * eff * stab;
    }
    if (v > score) { score = v; best = i; }
  });
  return best;
}

/** L'escalier : l'un DESSUS, l'autre COLLE. On descend en equipe ou pas du tout. */
function djFinEtage(e) {
  /* LES SIEGES QU'UNE PERSONNE TIENT, et non la paire de depart. La recrue menee par la
   * MACHINE est toujours exclue, et pour les deux raisons d'origine : elle ne sauve pas
   * une equipe tombee — ce serait une descente qui continue sans personne pour la jouer —
   * et elle ne barre pas les marches, `djPose` l'emmenant a l'etage suivant ou qu'elle se
   * trouve. Mais un JOUEUR assis a la troisieme place valide l'escalier comme les deux
   * autres : il ne pouvait pas, et c'etait l'une des trois choses qu'il ne pouvait pas. */
  var joueurs = djJoues(e);
  if (joueurs.every(function (a) { return a.pv <= 0; })) { e.fini = 'perdu'; djSolde(e, false); return; }
  // LE GARDIEN BARRE L'ESCALIER. Sans cela, l'etage du boss se contournait en marchant
  // droit vers les marches — et le donjon n'avait pas de fin, donc pas de palier gagne.
  if (e.boss && e.boss.pv > 0) return;
  /* ON DESCEND EN EQUIPE — mais pas sur la meme case, ce qui etait tout simplement
   * IMPOSSIBLE. La regle exigeait que TOUS les heros vivants se tiennent sur la case de
   * l'escalier ; or deux acteurs ne partagent jamais une case (`djAgit` refuse le pas
   * sur un occupant). A deux heros debout, l'escalier etait donc inatteignable et le
   * donjon n'avait pas de sortie.
   *
   * La regle juste : UN heros sur les marches, les autres COLLES a elles. C'est la meme
   * intention — on ne laisse personne derriere — et elle se joue en deux pas.
   */
  var pres = function (a) {
    return Math.max(Math.abs(a.x - e.escalier.x), Math.abs(a.y - e.escalier.y)) <= 1;
  };
  var debout = joueurs.filter(function (a) { return a.pv > 0; });
  var dessus = debout.filter(function (a) { return a.x === e.escalier.x && a.y === e.escalier.y; });
  if (dessus.length && debout.every(pres)) e.descend = true;
}

/* ============================================== LE REPOS DE L'ESCALIER =====
 * LE SEUL ENDROIT OU L'ON SE REFAIT. Il n'y a plus un point de vie qui revienne avec
 * les tours : descendre un etage rend **10 % de la vie max** — 20 % au porteur du
 * Grelot de Soin, qui double cette part — et **20 % des PP de CHAQUE attaque**
 * (`DJ_REPOS_PV`, `DJ_REPOS_PP`, `djTenuRepos`). Trois choses que ca change, et
 * c'est pour elles qu'on l'a fait :
 *   - le soin se MERITE. On ne l'obtient plus en se plantant dans un couloir vide a
 *     passer le tour trente fois, mais en descendant — c'est-a-dire en prenant le
 *     risque que le donjon devienne plus dur ;
 *   - les PP redeviennent un budget d'ETAGE et non de descente. Un repertoire vide ne
 *     se traine plus jusqu'au gardien, et l'on peut depenser sa grosse attaque sur un
 *     etage sans la regretter pendant les huit suivants ;
 *   - un donjon LONG n'est plus une mort lente. Dix etages sans soin, c'etaient dix
 *     etages ou la seule courbe possible descendait.
 *
 * TROIS PIEGES, tous payes une fois :
 *   - ON NE SOIGNE PAS UN MORT. Un heros tombe remonte a 30 % (plus bas dans `djPose`)
 *     parce qu'il est K.O. ; lui ajouter sa part AVANT le ferait passer a `pv > 0` et il
 *     perdrait sa reprise — soit un K.O. moins bien traite qu'une egratignure. Le repos
 *     ne regarde que ceux qui tiennent debout.
 *   - LE PREMIER ETAGE N'EST PAS UN REPOS. `djPose` fabrique aussi l'etage d'ARRIVEE,
 *     ou l'on debarque soigne : le plancher a `pv < pvMax` suffit a s'en taire, mais le
 *     journal, lui, ne doit rien dire du tout — d'ou le `etage > 1`. Une ligne « +0 PV »
 *     a l'entree d'un donjon ne raconte rien.
 *   - LE PP SE COMPTE SUR LE MAXIMUM DE L'ATTAQUE, PAS SUR CE QUI MANQUE. 20 % de ce
 *     qui manque rendrait beaucoup a une attaque vide et rien a une attaque entamee,
 *     exactement l'inverse de ce qu'on veut ; et l'arrondi monte a **1 au minimum**,
 *     sinon une attaque a 5 PP (Seisme, Ultralaser) ne reprendrait JAMAIS rien.
 */
function djRepos(e, etage) {
  var bruit = etage > 1;
  djEquipe(e).forEach(function (a) {
    /* LE TOMBE SE RELEVE, ET C'EST TOUT CE QU'IL RECOIT. Les deux regles sont
     * EXCLUSIVES, et vivent ici cote a cote pour qu'on ne puisse plus les appliquer
     * toutes les deux : 30 % est deja plus que le repos, et cumuler rendrait un K.O.
     * plus avantageux qu'une egratignure. */
    if (a.pv <= 0) { a.pv = Math.max(1, Math.round(a.pvMax * 0.3)); return; }
    var part = (typeof djTenuRepos === 'function') ? djTenuRepos(a) : DJ_REPOS_PV;
    var avant = a.pv;
    if (a.pv < a.pvMax) a.pv = Math.min(a.pvMax, a.pv + Math.max(1, Math.round(a.pvMax * part)));
    var pp = 0;
    (a.moves || []).forEach(function (m) {
      if (!m || !m.pp) return;
      var rend = Math.min(m.pp - (m.reste || 0), Math.max(1, Math.round(m.pp * DJ_REPOS_PP)));
      if (rend > 0) { m.reste = (m.reste || 0) + rend; pp += rend; }
    });
    if (!bruit) return;
    if (a.pv > avant) djFlotte(e, a, '+' + (a.pv - avant), '#7ee07a');
    if (a.pv > avant || pp > 0) {
      djDit(e, a.nom + ' souffle dans l’escalier.'
        + (a.pv > avant ? ' +' + (a.pv - avant) + ' PV.' : '')
        + (pp > 0 ? ' +' + pp + ' PP.' : ''), 'bien');
    }
  });
}

function djDit(e, texte, classe) {
  /* UNE REGLE NE CASSE PAS SUR UN ETAT FABRIQUE A LA MAIN. Les bancs montent des parties
   * minimales — une carte, deux acteurs — et toute regle qui se met a PARLER tombait
   * alors sur `e.journal` absent, en emportant le banc entier avec elle (`djMissionsPose`
   * l'a fait le 1er octobre 2026 : plus un seul des 868 controles ne s'executait, pour
   * une ligne de journal dans un etat qui n'en avait pas). Le journal se cree, il ne se
   * suppose pas. */
  if (!e) return;
  if (!e.journal) e.journal = [];
  e.journal.push({ t: texte, c: classe || '' });
  if (e.journal.length > 40) e.journal.shift();
}

/* `dy` EST EN CASES, ET IL EXISTE POUR UNE RAISON PRECISE. Deux nombres naissent au
 * meme endroit a la meme seconde : les degats sur l'ennemi qu'on vient d'abattre, et
 * l'experience sur le heros qui l'a abattu — or on tue toujours ce qui est COLLE a soi.
 * A une case d'ecart et a la meme hauteur, « +58 » et « −12 » se lisaient « +58−12 ».
 * Les echelonner dans le temps ne suffit pas : un nombre monte de six pixels par
 * dixieme de seconde, il faudrait une seconde entiere pour les separer. On leve donc
 * l'experience d'une demi-case. */
function djFlotte(e, a, texte, couleur, quand, dy, gros) {
  e.flottants.push({ x: a.x, y: a.y, t: texte, c: couleur, t0: quand || Date.now(),
    dy: dy || 0, gros: gros ? 1 : 0 });
  if (e.flottants.length > 20) e.flottants.shift();
}

/* ============================================ LE COUP QUI SE VOIT ==========
 * Une attaque n'avait qu'un elan de deux dixiemes de seconde vers la cible : a l'ecran,
 * un sursaut. On ajoute au POINT D'IMPACT un anneau qui s'ouvre et quelques eclats, A LA
 * COULEUR DU TYPE — c'est la meme couleur que le bouton qu'on vient de presser, et c'est
 * ce qui fait comprendre CE QUI a frappe sans lire le journal.
 *
 * `quand` peut etre dans le futur : c'est ainsi que les coups d'un meme tour se jouent
 * l'un apres l'autre au lieu de tous ensemble.
 */
/* L'ESCALIER REND 10 % DE LA VIE MAX — et 20 % au porteur du Grelot, qui DOUBLE cette
 * part (`djTenuRepos`). C'etait 20 % a l'ecriture du repos (1er octobre 2026), ramene a
 * 10 le meme jour : a 20 %, cinq etages rendaient une barre de vie entiere et l'on
 * arrivait au gardien plein a chaque fois — le repos effacait l'etage qu'on venait de
 * jouer au lieu de l'adoucir. A 10 %, un donjon de dix etages rend neuf fois 10 % : de
 * quoi encaisser la longueur sans annuler les degats pris.
 * LES PP RESTENT A 20 % : ce n'est pas la meme monnaie. La vie se rachete au sac
 * (baies, boutique), les PP ne se rechargent que par la Baie Lechi, qui est rare — un
 * repertoire vide est une impasse, pas une blessure. */
var DJ_REPOS_PV = 0.10;     // l'escalier rend 10 % de la vie max, 20 % avec le Grelot
var DJ_REPOS_PP = 0.20;     // ... et 20 % des PP de CHAQUE attaque
var DJ_ELAN = 420;          // la duree d'un coup, en millisecondes
var DJ_CADENCE = 280;       // ce qui separe deux coups d'un meme tour
var DJ_ATTENTE = 900;       // ... et ce qu'on ne depasse jamais, quel que soit le nombre

/**
 * LE TRAIT D'UN TIR. Un coup a six cases n'a rien a montrer : l'elan du lanceur est
 * invisible a cette distance et l'impact eclot tout seul a l'autre bout de l'ecran,
 * sans qu'on sache d'ou il vient. On pose donc un trait qui PART du tireur et court
 * jusqu'a sa cible, a la couleur du type.
 */
function djTrait(e, a, c, couleur, quand) {
  e.traits = e.traits || [];
  e.traits.push({ x0: a.x, y0: a.y, x1: c.x, y1: c.y, col: couleur || '#fff',
    t0: quand || Date.now() });
  if (e.traits.length > 8) e.traits.shift();
}

/* ================================= LE GESTE D'UNE ATTAQUE ====================
 * Les 262 attaques partageaient UN effet : un anneau qui s'ouvre et six eclats, a la
 * couleur du type. Charge, Lance-Flammes, Seisme et Danse-Lames se jouaient donc tous
 * de la meme facon — la couleur changeait, le geste jamais. On ne voyait pas la
 * difference entre un coup de griffe et un souffle de six cases, et la seule chose qui
 * la disait etait la ligne de journal, qui defile.
 *
 * CE QUI DECIDE DU GESTE, C'EST LA PORTEE, pas le type. Elle est deja dans la table
 * (`mv.portee`), elle est deja ce qui explique la puissance d'une attaque, et c'est
 * elle qu'on lit a l'ecran : un coup de salle ne RESSEMBLE pas a un coup d'en face. Le
 * type ne departage que les coups au contact, ou il ne reste rien d'autre pour le
 * faire. Le mappage est donc gratuit : aucune donnee a saisir sur 262 lignes.
 *
 * DEUX COUCHES, et c'est ce qui evite de dessiner huit fois la meme chose. CE QUI PART
 * est pose UNE FOIS par attaque (`djLanceGeste`, depuis `djAgit` qui connait toutes
 * les cibles) : le cone, le rayon, l'onde. CE QUI ARRIVE est pose par cible, dans
 * `djFrappe` : la griffure, l'onde au sol, l'eclat, la spirale d'un cran. Une Seisme a
 * donc UNE onde et cinq impacts, et non cinq ondes superposees.
 *
 * Tout voyage en ligne sans qu'on touche a `lib/duo.js` : `e.coups` est deja diffuse,
 * et `vieillit`/`duoDate` recopient les champs un a un — un geste ajoute ici arrive
 * chez l'ami tel quel. C'est la raison pour laquelle l'onde est rangee dans `e.coups`
 * (sur la case du LANCEUR) au lieu d'avoir sa propre liste.
 */
var DJ_G_CONE = 'cone', DJ_G_RAYON = 'rayon', DJ_G_ONDE = 'onde';       // ce qui part
var DJ_G_GRIFFE = 'griffe', DJ_G_SOL = 'sol', DJ_G_ECLAT = 'eclat',     // ce qui arrive
  DJ_G_SPIRALE = 'spirale';
// Les types qui SOUFFLENT : leur coup au contact s'ouvre en cone au lieu de griffer.
var DJ_SOUFFLE = { Fire: 1, Ice: 1, Poison: 1, Water: 1, Dragon: 1, Fairy: 1, Ghost: 1 };
// Les types LOURDS : leur impact se lit au sol, pas en l'air.
var DJ_LOURD = { Rock: 1, Ground: 1, Steel: 1 };
var DJ_ONDE_PAS = 58;        // ms par case : la vitesse de l'onde d'une attaque de zone
var DJ_ONDE_PORTEE = 7;      // jusqu'ou elle court avant de s'eteindre

/** L'ecart en cases, a la facon du donjon : la diagonale vaut un pas. */
function djEcart(a, c) { return Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)); }

/** CE QUI PART DU LANCEUR — '' quand il n'y a rien a montrer (un coup au contact : son
 *  elan suffit, et un effet de depart sur la case d'a cote ferait double emploi). */
function djGesteLance(mv) {
  if (!mv) return '';
  var p = mv.portee || DJ_P_DEVANT;
  if (p === DJ_P_MOI) return '';
  if (p === DJ_P_SALLE || p === DJ_P_SALLETOUS || p === DJ_P_VOISINS) return DJ_G_ONDE;
  if (p === DJ_P_LIGNE || p === DJ_P_DEUX) return DJ_G_RAYON;
  if (p === DJ_P_FLANCS) return DJ_G_CONE;
  return DJ_SOUFFLE[mv.type] ? DJ_G_CONE : '';
}

/** CE QUI ARRIVE SUR LA CIBLE. L'eclat — l'effet d'avant — reste le defaut : il va a
 *  tout ce qui n'est ni un coup de patte, ni un coup lourd, ni un cran de stat. */
function djGesteImpact(mv) {
  if (!mv) return DJ_G_ECLAT;
  if (mv.cat === 'sta') return DJ_G_SPIRALE;
  if (DJ_LOURD[mv.type]) return DJ_G_SOL;
  var p = mv.portee || DJ_P_DEVANT;
  var pres = p === DJ_P_DEVANT || p === DJ_P_COIN || p === DJ_P_VOISINS || p === DJ_P_FLANCS;
  return (pres && mv.cat === 'phy') ? DJ_G_GRIFFE : DJ_G_ECLAT;
}

/** QUAND L'IMPACT S'OUVRE, compte depuis le depart du coup. Une onde de salle BALAIE :
 *  la cible collee au lanceur s'allume tout de suite, celle du fond de la salle quand
 *  l'onde lui arrive dessus. C'est tout ce qui distingue un balayage de huit impacts
 *  simultanes — et avec huit impacts simultanes, on ne voit pas d'ou ca vient. */
function djImpactQuand(mv, a, c) {
  if (djGesteLance(mv) === DJ_G_ONDE) return djEcart(a, c) * DJ_ONDE_PAS;
  return DJ_ELAN * (djEcart(a, c) > 1 ? 0.62 : 0.45);
}

/** CE QUI PART, pose une fois pour toute l'attaque. */
/* LE NOM NE PEUT PAS ETRE `djLance` : `donjon-ecran.js` en a deja une — celle qui
 * DEMARRE LA PARTIE —, les trois scripts partagent une seule portee globale, et c'est
 * l'ecran qui est charge en DERNIER. Chaque tir, chaque Seisme appelait donc le
 * lanceur de partie au lieu de poser son geste : rien ne partait a l'ecran en local
 * (en ligne ca marchait, le salon ne chargeant jamais `donjon-ecran.js`). */
function djLanceGeste(e, a, mv, cibles, quand) {
  var g = djGesteLance(mv);
  if (!g) return;
  var col = (typeof djCouleurType === 'function' ? djCouleurType(mv.type) : '#fff');
  if (g === DJ_G_ONDE) { djCoup(e, a, col, quand, { g: g }); return; }
  // LE CONE ET LE RAYON VONT JUSQU'A LA CIBLE LA PLUS LOIN : s'arreter a la premiere
  // montrerait un souffle plus court que ce qu'il vient de bruler.
  var loin = null;
  (cibles || []).forEach(function (c) {
    if (!loin || djEcart(a, c) > djEcart(a, loin)) loin = c;
  });
  if (!loin || loin === a) return;
  djCoup(e, loin, col, quand, { g: g, sx: a.x, sy: a.y, zig: mv.type === 'Electric' ? 1 : 0 });
}

/** CE GESTE EST-IL UN DEPART ? Le son ne sonne que ce qui ARRIVE, et le dessin a besoin
 *  de la meme reponse pour choisir sa duree : un depart vit le temps de son trajet, un
 *  impact vit `DJ_ELAN`. Elle est ici, et pas dupliquee de part et d'autre. */
function djGesteDepart(g) {
  return g === DJ_G_CONE || g === DJ_G_RAYON || g === DJ_G_ONDE;
}

function djCoup(e, c, couleur, quand, opt) {
  e.coups = e.coups || [];
  var k = { x: c.x, y: c.y, col: couleur || '#fff', t0: quand || Date.now(),
    a: Math.random() * 6.28 };
  if (opt) for (var o in opt) if (opt[o] !== undefined && opt[o] !== '') k[o] = opt[o];
  e.coups.push(k);
  // SEIZE ET NON DOUZE : une attaque de salle pose une onde et jusqu'a neuf impacts, et
  // deux coups peuvent se chevaucher dans un meme tour. A douze, l'onde du second
  // chassait les impacts du premier — des cibles qui clignotent sans que rien ne les
  // touche.
  if (e.coups.length > 16) e.coups.shift();
}

/* ------------------------------------------------------------- fabriquer un etage ---*/

/* ===================================================== NIVEAUX ET EXPERIENCE ===
 * Un Pokemon n'est plus une fiche figee : il a un NIVEAU, et ce niveau decide de tout —
 * ses statistiques, et surtout les quatre attaques qu'il connait. Ce sont les vraies
 * listes d'apprentissage du jeu : a un niveau donne, on connait les quatre DERNIERES
 * attaques apprises. C'est ce qui fait qu'un Salameche de niveau 7 ne lance pas
 * Deflagration.
 */
var DJ_APPRIS = {};            // espece -> tableau d'apprentissage, demande une fois

function djFiche(id) { return (DJ_MONDE && DJ_MONDE.especes && DJ_MONDE.especes[id]) || null; }

/* ================ LA CROISSANCE, A L'ECHELLE DE DONJON MYSTERE (2 octobre 2026) ===
 *
 * Les statistiques ne sont plus celles de Showdown mais celles de la ROM (`server.js`,
 * `pmdStatsDe`) : Pikachu nait avec 3 d'attaque et 20 de vie, pas 55 et 35. L'ancienne
 * formule — `base x niveau / 40 + 4` — etait reglee sur des bases de 50 a 150 ; appliquee
 * a des bases de 3 a 25, elle rendait un Pikachu de niveau 40 a 7 d'attaque.
 *
 * ON POUSSE DONC EN DEUX MORCEAUX, et c'est tout le sujet : une part FIXE, la meme pour
 * tout le monde, et une part PROPORTIONNELLE a ce qu'on est. La part fixe est ce qui
 * rapproche les especes a mesure qu'on monte — c'est exactement ce que fait Donjon
 * Mystere, et c'est pour ca qu'un Ronflex n'y ecrase pas un Pikachu : l'ecart de depart
 * (x1,7) se dilue dans quarante niveaux de croissance commune et tombe a x1,3.
 *
 * MESURE, avec le vrai tirage d'ennemis et les vrais repertoires : il faut 5 a 6 coups
 * pour abattre un ennemi de son etage et il en faut 6 a 7 pour nous abattre, du niveau 5
 * au niveau 40 — soit, au coup pres, ce que rendait l'ancienne echelle. Le jeu n'a pas
 * change de rythme, il a change d'echelle. Et Pikachu contre Ronflex passe de x8,5 a
 * x1,7.
 */
var DJ_POUSSE = 0.41;        // ce que tout le monde prend par niveau
var DJ_POUSSE_PART = 0.082;  // ... plus cette part de ce qu'on vaut deja
var DJ_PV_PAS = 1.84;        // la vie, meme principe
var DJ_PV_PART = 0.061;

/** Les statistiques a un niveau donne. */
function djStat(base, niveau) {
  var n = Math.max(1, niveau || 1);
  return Math.max(1, Math.round(base + (n - 1) * (DJ_POUSSE + base * DJ_POUSSE_PART)));
}

/**
 * LA VIE VAUT PRESQUE LE DOUBLE DE CE QU'ELLE DISAIT, et c'est ce qui rend un echange
 * survivable. Les degats de Donjon Mystere ne dependent PAS des PV — ils tiennent a
 * l'attaque, a la defense et au niveau —, donc la reserve de vie est le seul reglage qui
 * allonge un combat sans deformer la formule ni l'equilibre des types.
 *
 * Mesure avant : sur de vrais etages, un ennemi ordinaire tuait le heros en **1,7 a 2,5
 * coups** du niveau 5 au niveau 50, pendant qu'il en fallait 2,4 a 3,9 pour l'abattre.
 * L'echange etait donc DEFAVORABLE a l'equipe, a tous les niveaux, avec quatre ennemis
 * par etage et aucun soin — d'ou « on meurt toujours en un coup », qui etait presque
 * litteralement vrai a deux adversaires colles.
 * Apres : **3,7 a 4,3 coups encaisses**, l'ennemi tombant en 3,4 a 4,6.
 *
 * Le banc arcade mesurait 3,4 coups et ne mentait pas : il rejoue un duel a ARMES
 * EGALES — meme espece, meme niveau — alors qu'une vraie rencontre oppose le heros a un
 * ennemi choisi pour etre au-dessus de lui. C'est la vraie rencontre qu'il mesure
 * desormais.
 */
var DJ_VIE = 1.8;
function djPvMax(base, niveau) {
  var h = (base && base.hp) ? base.hp : 25;
  var n = Math.max(1, niveau || 1);
  return Math.max(5, Math.round((h + (n - 1) * (DJ_PV_PAS + h * DJ_PV_PART)) * DJ_VIE));
}
/** Ce qu'il faut d'experience pour passer au niveau suivant. */
function djSeuil(niveau) { return Math.round(12 * Math.pow(Math.max(1, niveau), 1.55)); }
/** Ce que rapporte une victime. */
function djGain(niveau) { return Math.round(6 * Math.max(1, niveau) + 4); }

/**
 * LES QUATRE ATTAQUES A CE NIVEAU : les quatre dernieres apprises.
 *
 * AVEC UN PLANCHER DE TROIS, et c'est une vraie decision. Les premiers niveaux d'un
 * Pokemon sont surtout des capacites de STATUT — Rugissement, Mimi-Queue — que ce moteur
 * ne joue pas : au niveau 5, la plupart des especes n'avaient donc qu'UN bouton, et le
 * combat se resumait a taper la meme chose. On complete avec les attaques SUIVANTES,
 * dans l'ordre ou elles s'apprennent, et jamais au-dela de quinze niveaux d'avance. La
 * regle « le niveau decide » tient toujours : on recoit ses attaques les plus PRECOCES,
 * pas les plus fortes. Un Salameche de niveau 7 n'aura jamais Deflagration.
 */
/* ============================== CE QU'ON GARDE DES ATTAQUES ==================
 * LE REPERTOIRE ETAIT REFABRIQUE A CHAQUE DESCENTE, et rien de ce qu'on en faisait ne
 * survivait : l'ordre choisi (objectif 15), les cases COUPEES, et surtout la reponse a
 * « laquelle oublier ? » — on sacrifiait une attaque pour en apprendre une autre, on
 * bouclait le donjon, et le Pokemon repartait avec les quatre que `djMovesDe` tire du
 * tableau d'apprentissage. La seule decision durable du jeu de combat etait effacee par
 * l'ecran de fin.
 *
 * CE QU'ON GARDE EST UNE LISTE D'IDENTIFIANTS, PAS DES FICHES. Les attaques sont
 * refabriquees au niveau du JOUR (puissance, PP, precision viennent de la table) : garder
 * la fiche entiere, c'est figer dans la sauvegarde des chiffres qu'on rectifiera un jour
 * dans `lib/moves-pmd.json`, et les retrouver six mois plus tard sans savoir d'ou ils
 * sortent.
 *
 * LES PP, EUX, NE SE GARDENT PAS, et c'est voulu : le bourg est le REPOS. On y rentre,
 * on y dort, on repart avec ses quatre attaques pleines — c'est ce que fait `djVillePose`
 * (`m.reste = m.pp`) et c'est ce que fait le jeu d'origine. Les PP sont une ressource de
 * DESCENTE, que l'escalier ne rend qu'au cinquieme (`DJ_REPOS_PP`) ; les porter d'un
 * donjon a l'autre reviendrait a punir deux fois la meme depense.
 */

/** CE QU'ON ECRIT : l'identifiant de chaque attaque, DANS L'ORDRE, et les coupees. */
function djMovesGarde(a) {
  var l = [];
  ((a && a.moves) || []).forEach(function (m) {
    if (m && m.id) l.push(m.off ? { i: m.id, off: 1 } : { i: m.id });
  });
  return l;
}

/** ... ET CE QU'ON EN REPREND. On ne restaure pas une liste figee : on REFABRIQUE chaque
 *  attaque depuis le tableau d'apprentissage (donc aux chiffres du jour) en suivant
 *  l'ordre garde, et l'on y repose les coupures.
 *
 *  UNE ATTAQUE GARDEE QUE L'ESPECE NE CONNAIT PLUS EST SAUTEE — le tableau peut changer —
 *  et si rien ne subsiste on rend le repertoire du jour plutot qu'un Pokemon sans un
 *  seul coup. C'est la meme mefiance que pour le sac et le carnet : la sauvegarde est un
 *  fichier, n'importe quoi a pu l'ecrire. */
function djMovesReprend(a, garde, tout) {
  if (!a || !Array.isArray(garde) || !garde.length) return a;
  var table = tout || DJ_APPRIS[a.espece] || [];
  var par = {};
  table.forEach(function (m) { if (m && m.i) par[m.i] = m; });
  var l = [];
  garde.forEach(function (g) {
    var id = g && (g.i || g);
    if (!id || !par[id] || l.length >= 4) return;
    if (l.filter(function (m) { return m.id === id; }).length) return;
    var f = djMoveFiche(par[id]);
    if (g && g.off) f.off = 1;
    l.push(f);
  });
  if (l.length) a.moves = l;
  return a;
}

function djMovesDe(id, niveau) {
  var tout = DJ_APPRIS[id] || [];
  var dispo = tout.filter(function (m) { return m.n <= niveau; });
  if (dispo.length < 3) {
    tout.forEach(function (m) {
      if (dispo.length >= 3 || m.n <= niveau || m.n > niveau + 15) return;
      dispo.push(m);
    });
  }
  if (!dispo.length) dispo = tout.slice(0, 1);
  return djMovesFrappe(djMovesCran(dispo.slice(-4), dispo), tout).map(djMoveFiche);
}

/**
 * UN CRAN RESTE DANS LA PLAQUE — sinon l'objectif 13 s'eteint tout seul au milieu du jeu.
 *
 * MESURE, sur quatre cents especes : `dispo.slice(-4)` garde les quatre attaques les plus
 * RECENTES, et les attaques de statut tombent tot (`echelon(0)` et `echelon(1)`, soit les
 * niveaux 1 et 10). Au niveau 20, neuf especes sur dix ont donc un cran sous les doigts ;
 * au niveau 50, **une sur onze**. Or la sauvegarde ne garde que le niveau et
 * l'experience, pas les attaques : un heros repris au palier 40 est FABRIQUE au niveau
 * 50, et la moitie du repertoire du vrai jeu aurait disparu de la partie au moment ou
 * elle devient interessante.
 *
 * On echange donc la PREMIERE case — la plus ancienne des quatre, donc la plus faible —
 * contre le meilleur cran qu'il connaisse : un cran qui MONTE d'abord (c'est ce qu'on
 * joue, et Danse-Lames vaut mieux que Rugissement), le plus fort ensuite. Ce n'est pas
 * une case perdue : l'appui long ouvre le rangement (objectif 15) et l'on coupe la case
 * en deux gestes si l'on veut ses quatre coups.
 */
function djMovesCran(quatre, dispo) {
  for (var i = 0; i < quatre.length; i++) if (quatre[i].c === 'sta') return quatre;
  var poids = function (m) {
    var s2 = 0, monte = 0;
    for (var k in (m.b || {})) { s2 += Math.abs(m.b[k]); if (m.b[k] > 0) monte = 1; }
    return monte * 100 + s2;
  };
  var cran = null;
  for (var j = 0; j < dispo.length; j++) {
    if (dispo[j].c !== 'sta') continue;
    if (!cran || poids(dispo[j]) > poids(cran)) cran = dispo[j];
  }
  if (!cran) return quatre;                      // il n'en connait aucun : rien a poser
  var out = quatre.slice();
  if (out.length >= 4) out[0] = cran; else out.unshift(cran);
  return out;
}

/**
 * UN POKEMON A TOUJOURS DE QUOI FRAPPER. Depuis que les attaques de statut entrent dans
 * le repertoire (objectif 13), quatre cases pouvaient sortir SANS UNE SEULE attaque
 * offensive — Chrysacier n'apprend qu'Armure et Rempart, et un bas niveau dont les
 * vraies armes tombent au-dela de quinze niveaux d'avance est dans le meme cas. Le
 * resultat serait un heros qui ne peut tuer personne : pas une difficulte, une impasse.
 *
 * On echange donc la PREMIERE case contre le coup offensif le plus precoce qu'il
 * connaisse. La premiere, et pas la derniere : les cases sont rangees par niveau, la
 * derniere est la plus recente, et c'est celle qu'on veut garder.
 */
function djMovesFrappe(quatre, tout) {
  for (var i = 0; i < quatre.length; i++) if (quatre[i].c !== 'sta') return quatre;
  var arme = null;
  for (var k = 0; k < tout.length; k++) {
    if (tout[k].c !== 'sta') { arme = tout[k]; break; }
  }
  if (!arme) return quatre;                       // il n'en a aucune : rien a echanger
  var out = quatre.slice();
  if (out.length) out[0] = arme; else out.push(arme);
  return out;
}

/** LA FICHE DE COMBAT D'UNE ATTAQUE, a partir de sa ligne du repertoire. Elle etait
 *  ecrite dans `djMovesDe` et n'en sortait jamais : depuis qu'on choisit ce qu'on
 *  oublie (objectif 15), une attaque apprise arrive SEULE, sans qu'on refasse la
 *  liste des quatre. */
function djMoveFiche(m) {
  return { id: m.i, nom: m.m, type: m.t, cat: m.c, p: m.p, pp: m.pp, reste: m.pp, niv: m.n,
    portee: m.pt || DJ_P_DEVANT, tous: m.tt ? 1 : 0, y: m.y || 1,
    // ce que l'attaque peut poser : le champ vient de la table de Showdown par
    // `lib/moveset.js`, et sans cette ligne il s'arretait au repertoire.
    statut: m.s || '',
    /* LES CRANS QU'ELLE BOUGE — `{ atk: 2 }` pour Danse-Lames. Un objet nu, sans
     * fonction ni `Set` : il voyage tel quel dans le bulletin du duo (`lib/duo.js`).
     * Absent pour les 1 400 attaques qui frappent, et c'est `mv.cat === 'sta'` qui
     * decide, pas la presence du champ : une attaque de statut dont on n'aurait retenu
     * aucun cran ne doit pas se mettre a faire des degats. */
    crans: m.b || null,
    // et sa chance de toucher. 100 par defaut : une fiche fabriquee a la main — le
    // banc, un essai — ne doit pas rater faute d'avoir declare un champ.
    pr: m.pr === undefined ? 100 : m.pr,
    // DESACTIVEE : on la garde, on ne la lance plus. C'est le drapeau que le coequipier
    // tenu par la machine respecte (`djMeilleure`, `djTirPossible`).
    off: 0 };
}

/** Le tableau d'apprentissage d'une espece, tire une fois puis garde. */
function djApprendCharge(id) {
  if (DJ_APPRIS[id]) return Promise.resolve(DJ_APPRIS[id]);
  if (typeof fetch !== 'function') { DJ_APPRIS[id] = []; return Promise.resolve([]); }
  return fetch(api('/api/pmd/apprend?id=' + encodeURIComponent(id)))
    .then(function (r) { return r.json(); })
    .then(function (t) { DJ_APPRIS[id] = Array.isArray(t) ? t : []; return DJ_APPRIS[id]; })
    .catch(function () { DJ_APPRIS[id] = []; return []; });
}

/* ====================================================== LES CHROMATIQUES ======
 * UN POKEMON SUR QUATRE MILLE QUATRE-VINGT-SEIZE est chromatique. C'est le taux des
 * jeux recents, et il est volontairement intenable : croiser un shiny doit rester une
 * histoire qu'on raconte, pas une case a cocher. Sur une descente de neuf etages a une
 * dizaine d'ennemis, ca fait environ une chance sur quarante-cinq d'en voir un une fois
 * dans sa vie de joueur — c'est exactement ce qu'on veut.
 *
 * LE DORMEUR, LUI, EST A UN SUR TRENTE-SIX. C'est le taux d'un Pokemon qu'on cherche
 * (chaine de captures, Masuda) et c'est la meme idee : il y en a UN par descente, on
 * fait un detour pour le trouver, et il rejoint l'equipe. A 1/4096 on n'en verrait
 * jamais ; a 1/36 il arrive, et le donjon a quelque chose a raconter ce jour-la.
 *
 * Ce n'est pas qu'une couleur : SpriteCollab a des planches chromatiques completes
 * (`sprite/<num>/<forme>/0001/`), donc c'est le vrai sprite qui change, marche et
 * attente comprises. Un scintillement tourne autour de lui, sinon un joueur qui ne
 * connait pas l'espece par coeur ne verrait rien.
 */
var DJ_SHINY = 1 / 4096;          // un ennemi sur 4096
var DJ_SHINY_DORMEUR = 1 / 36;    // le dormeur qu'on peut recruter : un sur 36

function djActeur(id, niveau, k, joueur) {
  var f = djFiche(id) || { n: 25, t: ['Normal'], s: { hp: 50, atk: 50, def: 50, spa: 50, spd: 50, spe: 50 }, m: id, f: '' };
  var a = {
    k: k, joueur: joueur || 0, espece: id, nom: f.m, num: f.n, forme: f.f || '',
    types: f.t || ['Normal'], base: f.s, niveau: niveau || DJ_DEPART, xp: 0,
    moves: djMovesDe(id, niveau || DJ_DEPART),
    // LE TALENT APPARTIENT A L'ESPECE (objectif 14) : pose ici, et REPOSE a l'evolution.
    // Le premier de la liste que `DJ_TALENTS` connait, jamais un tirage.
    talent: djTalentDe(id),
    x: 0, y: 0, dir: 0, choix: null, touche: 0, at: 0, ax: 0, ay: 0, dort: 0,
    // LE DECALAGE DE SON ATTENTE. Tire une fois, garde a vie : recalcule a chaque image
    // il ferait trembler le personnage, et commun a tous il les ferait cligner ensemble.
    phase: Math.random(),
    // LE TIRAGE N'A LIEU QUE POUR CE QUI NAIT DANS LE DONJON. Les heros viennent de la
    // sauvegarde — leur couleur y est deja ecrite, et la retirer au sort a chaque
    // descente ferait clignoter un chromatique d'un donjon a l'autre.
    shiny: k === 'ennemi' ? (Math.random() < DJ_SHINY) : false,
  };
  djStats(a);
  a.pv = a.pvMax;
  return a;
}

/** Recalcule ce qui depend du niveau. Appele a la naissance, a chaque niveau et a
 *  chaque evolution — les trois seuls moments ou ca change. */
function djStats(a) {
  var b = a.base || { hp: 50, atk: 50, def: 50, spa: 50, spd: 50, spe: 50 };
  a.stats = {
    hp: b.hp, atk: djStat(b.atk, a.niveau), def: djStat(b.def, a.niveau),
    spa: djStat(b.spa, a.niveau), spd: djStat(b.spd, a.niveau), spe: djStat(b.spe, a.niveau),
  };
  a.pvMax = djPvMax(b, a.niveau);
}

/**
 * GAGNER DE L'EXPERIENCE. Les deux heros en recoivent, pas seulement celui qui a porte le
 * coup : a deux sur un ecran, faire diverger les niveaux serait condamner celui qui a eu
 * la malchance d'arriver second. Celui qui frappe en prend un peu plus.
 */
function djXp(e, tueur, victime) {
  var gain = djGain(victime.niveau);
  /* IL MONTE AU-DESSUS DE CELUI QUI L'ENCAISSE, comme les degats — et un peu APRES eux,
   * sinon les deux nombres se superposent sur la meme case au meme dixieme de seconde.
   * Un par heros, echelonnes : a trois dans l'equipe, trois nombres au meme instant ne
   * se lisent pas.
   *
   * BLEU, ET PLUS VERT. Le vert etait pris — c'est celui des PV qu'on regagne (une baie,
   * `djSoigne`), et deux « +12 » et « +58 » de la meme teinte au-dessus de la meme tete
   * ne se distinguent pas. Il reste donc au SOIN, qui touche la jauge de vie ; l'or et
   * le saumon vont aux degats ; l'experience prend le bleu, qu'aucun nombre n'occupe. */
  var rang = 0;
  e.acteurs.forEach(function (a) {
    if (a.k !== 'joueur' || a.pv <= 0) return;
    var part = (a === tueur) ? gain : Math.round(gain * 0.6);
    a.xp += part;
    djFlotte(e, a, '+' + part, '#7ec8ff',
      Date.now() + (e.retard || 0) + DJ_ELAN * 0.9 + rang * 130, -0.6);
    rang++;
    while (a.xp >= djSeuil(a.niveau) && a.niveau < 100) {
      a.xp -= djSeuil(a.niveau);
      djMonte(e, a);
    }
  });
}

function djMonte(e, a) {
  a.niveau++;
  var avant = a.pvMax;
  djStats(a);
  a.pv = Math.min(a.pvMax, a.pv + (a.pvMax - avant));
  djDit(e, a.nom + ' passe au niveau ' + a.niveau + ' !', 'bien');
  /* LES NOUVELLES ATTAQUES. Elles passaient par `djMovesDe`, qui REFAIT la liste des
   * quatre dernieres apprises : la cinquieme entrait, la plus ancienne sautait, et
   * personne n'etait consulte — on decouvrait vingt tours plus tard qu'on avait perdu
   * Tranch'Herbe. Pire depuis qu'on range ses cases : refaire la liste effacait l'ordre
   * choisi et les attaques coupees. On ajoute donc une attaque A LA FOIS, et quand les
   * quatre cases sont prises, ON DEMANDE (objectif 15). */
  var neuves = (DJ_APPRIS[a.espece] || []).filter(function (m) { return m.n === a.niveau; });
  neuves.forEach(function (m) {
    var mv = djMoveFiche(m);
    a.moves = a.moves || [];
    if (a.moves.length < 4) {
      a.moves.push(mv);
      djDit(e, a.nom + ' apprend ' + mv.nom + ' !', 'bien');
      return;
    }
    djOubliDemande(e, a, mv);
  });
  djEvolue(e, a);
}

/* =============================================== GERER SES ATTAQUES (15) ======
 * TROIS GESTES, ET UN SEUL EST UNE QUESTION.
 *
 * REORDONNER et COUPER ne coutent rien : ce sont des cases qu'on range, le tour ne part
 * pas, et la partie ne s'arrete pas. Couper sert a UNE chose et c'est pour elle qu'on
 * l'a ecrit — le coequipier tenu par la machine cesse de lancer Seisme, qui arrose
 * l'equipe autant que l'ennemi (`djMeilleure`, `djTirPossible`).
 *
 * CHOISIR CE QU'ON OUBLIE, c'est autre chose : ca arrive au milieu d'une descente, et
 * LE MONDE S'ARRETE — comme pour l'evolution, et par la meme fonction (`djGele`). C'est
 * un choix demande par Antoine contre ce que la feuille proposait (« l'arbitre ne
 * l'attend pas »), et il a raison sur le fond : en live, une question qui laisse le
 * donjon tourner se repond en se faisant mordre, donc ne se repond pas — on tape la
 * premiere case pour revenir au jeu, ce qui est le contraire de choisir.
 *
 * MAIS UN MONDE GELE DOIT TOUJOURS REPARTIR. A deux, la question ne s'affiche que chez
 * le joueur concerne : si c'est lui qui a pose sa tablette, l'autre regarderait un
 * donjon immobile sans rien pouvoir y faire. D'ou `DJ_OUBLI_DELAI` — passe ce delai on
 * applique le defaut d'avant (la plus ancienne saute) et la partie reprend. Ce n'est
 * pas une commodite, c'est la condition pour qu'on ait le droit de geler.
 */
var DJ_OUBLI_DELAI = 25000;

/** L'acteur qui doit repondre, ou rien. */
function djOubliQui(e) {
  if (!e || !e.oubli) return null;
  return djEquipe(e).filter(function (x) { return x.joueur === e.oubli.joueur; })[0] || null;
}

/** LA PLUS ANCIENNE APPRISE — le defaut, et c'est exactement ce que faisait `djMovesDe`
 *  avant qu'on demande quoi que ce soit : elle garde les quatre DERNIERES. */
function djOubliVieille(a) {
  var best = 0, niv = 1e9;
  (a.moves || []).forEach(function (m, i) {
    if (m && (m.niv || 0) < niv) { niv = m.niv || 0; best = i; }
  });
  return best;
}

/** POSER LA QUESTION — ou la trancher tout de suite quand personne n'est la pour y
 *  repondre : une recrue tenue par la machine ne gele pas la partie. */
function djOubliDemande(e, a, mv) {
  var machine = (typeof djTenuParIA === 'function') ? djTenuParIA(a) : djAllieIA(a);
  if (machine) return djOubliEchange(e, a, mv, djOubliVieille(a));
  var q = { joueur: a.joueur, nom: a.nom, neuve: mv, t0: Date.now() };
  // DEUX DANS LE MEME TOUR FONT LA QUEUE, comme les evolutions : deux fenetres l'une
  // sur l'autre, on repond a la mauvaise.
  if (e.oubli) { e.oubliFile = e.oubliFile || []; e.oubliFile.push(q); return false; }
  e.oubli = q;
  djDit(e, a.nom + ' veut apprendre ' + mv.nom + ' — mais il connaît déjà quatre attaques.', 'bien');
  return true;
}

/** L'ECHANGE LUI-MEME. LA NEUVE PREND LA CASE DE CELLE QU'ON JETTE : la ranger a la fin
 *  redefaire l'ordre qu'on vient de choisir, et la case qu'on visait au doigt ne serait
 *  plus la meme au tour suivant. */
function djOubliEchange(e, a, mv, i) {
  if (!a || !a.moves || i < 0 || i >= a.moves.length) return false;
  var vieux = a.moves[i];
  // une attaque coupee qu'on remplace rend sa case ALLUMEE : on n'herite pas du reglage
  // de celle qu'on vient de jeter, c'est une autre attaque.
  a.moves[i] = mv;
  djDit(e, a.nom + ' oublie ' + vieux.nom + ' et apprend ' + mv.nom + ' !', 'bien');
  return true;
}

/** La suivante de la file, s'il y en avait deux. */
function djOubliSuivant(e) {
  e.oubli = null;
  if (e.oubliFile && e.oubliFile.length) {
    e.oubli = e.oubliFile.shift();
    e.oubli.t0 = Date.now();
    djDit(e, e.oubli.nom + ' veut aussi apprendre ' + e.oubli.neuve.nom + '.', 'bien');
  }
}

/**
 * LA REPONSE. `i` vaut la case qu'on sacrifie, ou -1 pour renoncer a la neuve — le
 * deuxieme choix existe parce qu'il est parfois le bon : quatre attaques bien choisies
 * valent mieux qu'une cinquieme qu'on n'a pas demandee.
 *
 * `joueur` est verifie : a deux, chacun repond POUR SOI. Sans ce test, un client
 * bavard pourrait trancher le repertoire de l'autre.
 */
function djOubliRepond(e, joueur, i) {
  if (!e || !e.oubli) return false;
  if (joueur !== undefined && joueur !== null && +joueur !== +e.oubli.joueur) return false;
  var a = djOubliQui(e);
  var mv = e.oubli.neuve;
  if (!a) { djOubliSuivant(e); return true; }
  if (i >= 0) djOubliEchange(e, a, mv, i);
  else djDit(e, a.nom + ' renonce à apprendre ' + mv.nom + '.', '');
  djOubliSuivant(e);
  return true;
}

/** PERSONNE N'A REPONDU. On retombe sur le comportement d'avant l'objectif, et le monde
 *  repart — c'est ce qui autorise a l'avoir arrete. */
function djOubliAvance(e, maintenant) {
  if (!e || !e.oubli) return false;
  var t = maintenant || Date.now();
  if (t - (e.oubli.t0 || 0) < DJ_OUBLI_DELAI) return false;
  var a = djOubliQui(e);
  if (a) {
    djDit(e, 'Sans réponse, ' + a.nom + ' oublie sa plus ancienne attaque.', '');
    djOubliEchange(e, a, e.oubli.neuve, djOubliVieille(a));
  }
  djOubliSuivant(e);
  return true;
}

/** REORDONNER : deux cases qui s'echangent. Un `splice` ferait glisser les autres d'un
 *  cran — a quatre cases, on veut voir bouger CE qu'on a pris, pas tout le reste. */
function djMoveEchange(a, i, j) {
  if (!a || !a.moves) return false;
  if (i < 0 || j < 0 || i >= a.moves.length || j >= a.moves.length || i === j) return false;
  var m = a.moves[i]; a.moves[i] = a.moves[j]; a.moves[j] = m;
  return true;
}

/** COUPER / RALLUMER. On garde l'attaque, on cesse de la lancer. */
function djMoveCoupe(a, i, on) {
  if (!a || !a.moves || !a.moves[i]) return false;
  a.moves[i].off = on ? 1 : 0;
  return true;
}

/* ================================================== L'EVOLUTION, LA SCENE ======
 * Elle se faisait en UNE LIGNE DE JOURNAL : le Pokemon changeait d'espece entre deux
 * images, et l'on s'apercevait vingt tours plus tard qu'on ne jouait plus le meme. Le
 * moment le plus rare d'une descente passait inapercu.
 *
 * C'est donc une SCENE, et le monde s'arrete pendant qu'elle se joue — sans ca, en mode
 * live, six secondes valent trois a douze tours : on se ferait manger pendant la
 * ceremonie. `djGele` coupe `djPas` a la racine, ce qui vaut pour les deux ecrans ET
 * pour le salon, qui appellent tous le meme tour.
 *
 * TROIS ACTES, et chacun repond a une demande precise :
 *   — L'AVERTISSEMENT (2 s). Le jeu se fige, un anneau se resserre sur le heros,
 *     l'etage s'assombrit par les bords et une jauge se remplit. C'est ce qui fait
 *     qu'on COMPREND : sans lui, l'ecran blanchirait sans prevenir.
 *   — LA MUE (2,5 s). Silhouette blanche qui bat, de plus en plus vite, en alternant
 *     l'ANCIENNE et la NOUVELLE forme. Les deux planches existent deja, c'est ce qui
 *     rend l'effet gratuit — et c'est exactement celui des jeux.
 *   — L'ECLAT (1 s). Le flash s'ouvre, se retire sur le nouveau sprite en couleurs, et
 *     une couronne d'etoiles s'envole.
 *
 * L'ESPECE NE BASCULE QU'A L'ECLAT (`djEvoApplique`), pas au debut : pendant la mue, la
 * plaque du bas doit encore montrer l'ancien. Et la bascule est portee par le TEMPS, pas
 * par le dessin — le salon ne dessine jamais, il faut bien que son Pokemon evolue quand
 * meme.
 *
 * DEUX EVOLUTIONS DANS LE MEME TOUR font la queue (`e.evoFile`) : deux ceremonies l'une
 * sur l'autre ne se lisent pas.
 */
var DJ_EVO_AVERT = 2000;     // l'avertissement : deux secondes pour comprendre
var DJ_EVO_MUE = 2500;       // la silhouette qui bat
var DJ_EVO_ECLAT = 1000;     // le flash et la revelation
function djEvoTotal() { return DJ_EVO_AVERT + DJ_EVO_MUE + DJ_EVO_ECLAT; }

/* ===================================================== L'HISTOIRE ============
 * LES BULLES DE TEXTE. Le donjon savait dire des choses — le journal, en bas de la vue,
 * trois lignes grises qui defilent — mais il ne savait pas faire PARLER quelqu'un. Un
 * dialogue, ce n'est pas une ligne de plus qui glisse : c'est un portrait, un nom, et
 * le monde qui s'arrete le temps qu'on lise.
 *
 * LE CADRE EST CELUI D'« EXPLORERS OF SKY » : double lisere creme, portrait a cheval
 * sur le coin, languette de nom, ▼ ambre quand il reste une page. Il prend TOUTE la
 * largeur de la vue — a deux, l'ecran se coupe en son milieu (`DJ.coupe`), et une boite
 * par moitie donnerait deux colonnes de quarante caracteres ou aucune phrase ne tient.
 * Une seule boite, un seul texte, et c'est le meme pour les deux : l'histoire est un
 * etat de la PARTIE, pas un affichage.
 *
 * CINQ DECISIONS QUI NE SE DEVINENT PAS.
 *
 *   1. ELLE VIT DANS LES REGLES (`e.bulle`), pas dans l'ecran. C'est la condition pour
 *      qu'elle marche en ligne sans une ligne de reseau en plus : `e` voyage deja dans
 *      le bulletin a chaque tour, donc l'ami voit la meme page que nous. Ecrite dans la
 *      page, il aurait fallu un deuxieme canal et deux verites a tenir d'accord.
 *   2. LE MONDE S'ARRETE (`djGele`), comme pour la ceremonie d'evolution et pour
 *      « laquelle oublier ? ». En live un tour tombe toutes les 500 ms : sans le gel,
 *      une repartie de deux pages se lirait sous quatre attaques d'un Carabaffe.
 *   3. PASSER UNE PAGE N'APPARTIENT A PERSONNE, repondre appartient a quelqu'un. Le
 *      premier qui tape fait avancer le texte pour les deux — c'est exactement ce qu'on
 *      a decide pour la ceremonie, et pour la meme raison : c'est un seul monde qui
 *      repart. Une QUESTION, elle, porte le numero de son joueur, parce que deux doigts
 *      qui repondent le contraire sur le meme tour ne sont pas un choix.
 *   4. LA QUESTION NE S'OUVRE QU'A LA DERNIERE PAGE. Posee des la premiere, on repond
 *      avant d'avoir lu ce qu'on nous demande.
 *   5. UN MONDE GELE DOIT TOUJOURS REPARTIR (`DJ_BULLE_DELAI`). C'est la lecon deja
 *      payee sur « laquelle oublier ? » : si celui qui doit repondre a pose sa tablette,
 *      l'autre regarde un donjon arrete pour de bon. Passe le delai, la page suivante
 *      tombe toute seule et la question prend sa premiere option.
 *
 * CE QUE L'HISTOIRE LIRA : `djBullePose` prend un `id`, et la reponse se depose dans
 * `e.bulleRep` (`{ id, i }`). Pas de fonction de rappel : une fonction ne traverse pas
 * le JSON du bulletin, elle serait perdue en ligne et marcherait en local — soit le
 * genre de difference qu'on ne decouvre qu'a deux, un soir, sans savoir pourquoi.
 */
var DJ_BULLE_DELAI = 60000;   // une minute sans un geste, et le texte avance tout seul
var DJ_BULLE_MAX = 3;         // jamais plus de trois options : la fenetre tient sur la vue

/**
 * POSER UN DIALOGUE. `d` = `{ id, nom, num, forme, shiny, pages: [...], choix }`,
 * `choix` = `{ joueur, options: [...] }`. Sans `num`, pas de portrait — c'est alors un
 * bandeau de narration, et c'est voulu : personne ne parle.
 *
 * DEUX DANS LE MEME TOUR FONT LA QUEUE, comme les evolutions et les questions : deux
 * boites l'une sur l'autre, on lit la mauvaise et on repond a l'autre.
 */
function djBullePose(e, d) {
  if (!e || !d) return false;
  var pages = [];
  (d.pages || (d.texte ? [d.texte] : [])).forEach(function (t) {
    if (t && String(t).trim()) pages.push(String(t));
  });
  if (!pages.length) return false;
  var b = {
    id: d.id || '', nom: d.nom || '', num: +d.num || 0, forme: d.forme || '',
    shiny: d.shiny ? 1 : 0, pages: pages, page: 0, t0: Date.now(), choix: null,
  };
  if (d.choix && d.choix.options && d.choix.options.length) {
    b.choix = {
      joueur: +d.choix.joueur || 1,
      options: d.choix.options.slice(0, DJ_BULLE_MAX).map(function (o) { return String(o); }),
      i: 0,
    };
  }
  if (e.bulle) { e.bulleFile = (e.bulleFile || []).concat([b]); return true; }
  e.bulle = b;
  return true;
}

/** LA QUESTION EN COURS, ou rien. Elle ne s'ouvre qu'a la DERNIERE page : posee avant,
 *  on repondrait sans avoir lu ce qu'on nous demande. */
function djBulleQuestion(e) {
  var b = e && e.bulle;
  if (!b || !b.choix) return null;
  return b.page >= b.pages.length - 1 ? b.choix : null;
}

/** La suivante de la file, s'il y en avait deux. Rend celle qui vient de se fermer. */
function djBulleSuivante(e) {
  var fin = e.bulle;
  e.bulle = null;
  if (e.bulleFile && e.bulleFile.length) {
    e.bulle = e.bulleFile.shift();
    e.bulle.t0 = Date.now();
  }
  return fin;
}

/**
 * PASSER LA PAGE — n'importe qui, des deux cotes du reseau. Rend `false` quand il n'y a
 * rien a passer : la derniere page d'un dialogue qui pose une QUESTION attend une
 * reponse, elle ne se congedie pas d'un doigt sur le decor.
 */
function djBullePasse(e) {
  var b = e && e.bulle;
  if (!b) return false;
  if (b.page < b.pages.length - 1) { b.page++; b.t0 = Date.now(); return true; }
  if (djBulleQuestion(e)) return false;
  djBulleSuivante(e);
  return true;
}

/** VISER une option sans encore repondre : les fleches, le doigt qui effleure. */
function djBulleVise(e, joueur, i) {
  var q = djBulleQuestion(e);
  if (!q) return false;
  if (joueur !== undefined && joueur !== null && +joueur !== +q.joueur) return false;
  var k = Math.max(0, Math.min(q.options.length - 1, +i || 0));
  if (k === q.i) return false;
  q.i = k;
  e.bulle.t0 = Date.now();
  return true;
}

/**
 * REPONDRE. `joueur` est verifie contre la question : a deux, chacun repond pour soi —
 * sans ce test, un client bavard trancherait l'histoire de l'autre. La reponse se depose
 * dans `e.bulleRep` ; c'est la que le scenario ira la lire.
 */
function djBulleRepond(e, joueur, i) {
  var q = djBulleQuestion(e);
  if (!q) return false;
  if (joueur !== undefined && joueur !== null && +joueur !== +q.joueur) return false;
  var k = Math.max(0, Math.min(q.options.length - 1, i === undefined || i === null ? q.i : +i));
  var qui = q.joueur;
  var b = djBulleSuivante(e);
  e.bulleRep = { id: b.id || '', i: k, texte: q.options[k] };
  djDit(e, '▸ ' + q.options[k], 'j' + q.joueur);
  /* ET LA REPONSE AGIT. C'est le seul endroit ou une reponse se fabrique, et il tourne des
   * deux cotes du reseau : un lecteur pose ailleurs aurait demande une accroche dans
   * chacune des deux boucles, et l'une des deux aurait fini par l'oublier. */
  djBulleAgit(e, b.id || '', qui, k);
  return true;
}

/** PERSONNE N'A TAPE. Le texte avance seul, la question prend ce qui est vise, et le
 *  monde repart — c'est ce qui autorise a l'avoir arrete. */
function djBulleAvance(e, maintenant) {
  if (!e || !e.bulle) return false;
  var t = maintenant || Date.now();
  if (t - (e.bulle.t0 || 0) < DJ_BULLE_DELAI) return false;
  var q = djBulleQuestion(e);
  if (q) return djBulleRepond(e, q.joueur, q.i);
  return djBullePasse(e);
}

/** LE MONDE EST-IL ARRETE ? Une scene d'evolution, une question, un dialogue : rien
 *  d'autre ne se joue tant que l'un des trois dure. */
function djGele(e) { return !!(e && (e.evo || e.oubli || e.bulle)); }

/** Ou en est la scene : son acte, et sa part accomplie (0 a 1). */
function djEvoPhase(e, maintenant) {
  if (!e || !e.evo) return null;
  var age = Math.max(0, (maintenant || Date.now()) - (e.evo.t0 || 0));
  if (age < DJ_EVO_AVERT) return { acte: 'avert', part: age / DJ_EVO_AVERT, age: age };
  if (age < DJ_EVO_AVERT + DJ_EVO_MUE) {
    return { acte: 'mue', part: (age - DJ_EVO_AVERT) / DJ_EVO_MUE, age: age };
  }
  return {
    acte: 'eclat', age: age,
    part: Math.min(1, (age - DJ_EVO_AVERT - DJ_EVO_MUE) / DJ_EVO_ECLAT),
  };
}

/**
 * LA SCENE AVANCE TOUTE SEULE. Appelee par les boucles de dessin ET par l'horloge du
 * salon : c'est le TEMPS qui la fait avancer, jamais une image. Rend `true` quand
 * quelque chose a change — le salon s'en sert pour diffuser un bulletin.
 */
function djEvoAvance(e, maintenant) {
  if (!e || !e.evo) return false;
  var t = maintenant || Date.now();
  /* UNE QUESTION EN ATTENTE ARRETE LA CEREMONIE. Monter d'un niveau peut faire les deux
   * a la fois — apprendre une cinquieme attaque ET evoluer — et `djMonte` pose la
   * question AVANT d'annoncer l'evolution. Sans cette ligne, la scene se jouerait
   * derriere la fenetre du choix, et l'on raterait le seul moment spectaculaire du
   * donjon en lisant quatre noms d'attaques. Elle repart de zero a la reponse. */
  if (e.oubli) { e.evo.t0 = t; return false; }
  var age = t - (e.evo.t0 || 0);
  var bouge = false;
  // la bascule se fait A L'ECLAT : pendant la mue, la plaque montre encore l'ancien
  if (!e.evo.fait && age >= DJ_EVO_AVERT + DJ_EVO_MUE) {
    djEvoApplique(e, e.evo);
    e.evo.fait = true;
    bouge = true;
  }
  if (age >= djEvoTotal()) {
    e.evo = null;
    // la suivante, s'il y en avait deux dans le meme tour
    if (e.evoFile && e.evoFile.length) {
      e.evo = e.evoFile.shift();
      e.evo.t0 = t;
    }
    bouge = true;
  }
  return bouge;
}

/**
 * PASSER LA SCENE. Cinq evolutions dans une descente et la ceremonie devient une
 * punition : un doigt, une touche, et l'on saute a l'eclat. JAMAIS pendant
 * l'avertissement — c'est lui qui explique ce qui arrive, le sauter n'aurait aucun sens.
 *
 * EN LIGNE AUSSI, ET C'EST UN CHANGEMENT D'AVIS ASSUME (29 septembre 2026). La regle etait
 * « personne ne passe » : la scene est partagee, et couper celle de l'autre au milieu
 * serait le priver du seul moment spectaculaire du donjon. Ce qu'on a mesure en jouant est
 * plus fort que cet argument : le monde est ARRETE pour les deux pendant cinq secondes et
 * demie, l'ami n'avait AUCUN moyen de le relancer, et cinq evolutions font vingt-sept
 * secondes a regarder sans rien pouvoir faire. Le deuxieme joueur doit avoir les memes
 * commandes que le premier — c'est la regle de la maison depuis que les deux jeux sont
 * lies : le meme code, aux entrees pres.
 *
 * Elle se passe donc POUR TOUT LE MONDE (`POST /api/evo`), exactement comme le rythme se
 * change pour tout le monde : c'est un seul monde qui repart, et l'avertissement — la
 * partie qu'on ne peut pas passer — a deja ete lu des deux cotes.
 */
function djEvoPasse(e, maintenant) {
  if (!e || !e.evo) return false;
  var t = maintenant || Date.now();
  if (t - (e.evo.t0 || 0) < DJ_EVO_AVERT) return false;
  if (t - (e.evo.t0 || 0) >= DJ_EVO_AVERT + DJ_EVO_MUE) return false;   // deja a l'eclat
  e.evo.t0 = t - (DJ_EVO_AVERT + DJ_EVO_MUE);
  return true;
}

/**
 * L'EVOLUTION ELLE-MEME — ce qui etait fait d'un bloc et qui ne l'est plus qu'a
 * l'eclat. Elle garde le niveau, l'experience et la part de vie : on ne soigne pas en
 * evoluant, et on ne repart pas de zero.
 */
function djEvoApplique(e, evo) {
  var a = djEquipe(e).filter(function (x) { return x.joueur === evo.joueur; })[0];
  var suite = djFiche(evo.espece1);
  if (!a || !suite) return false;
  var part = a.pv / a.pvMax;
  a.espece = evo.espece1; a.nom = suite.m; a.num = suite.n; a.forme = suite.f || '';
  a.types = suite.t; a.base = suite.s;
  // LE TALENT EST CELUI DE L'ESPECE, donc il change avec elle : Chenipan n'a rien qu'on
  // ait ecrit, Papilusion si. Sans cette ligne, on garderait celui d'avant a vie.
  a.talent = djTalentDe(a.espece);
  djStats(a);
  a.pv = Math.max(1, Math.round(a.pvMax * part));
  djApprendCharge(a.espece).then(function () {
    var garde = {};
    // LES PP ET LES ATTAQUES COUPEES SURVIVENT A L'EVOLUTION : on change d'espece, pas
    // de joueur, et retrouver Seisme rallumee apres une ceremonie serait une surprise.
    a.moves.forEach(function (m) { garde[m.id] = { reste: m.reste, off: m.off || 0 }; });
    a.moves = djMovesDe(a.espece, a.niveau);
    a.moves.forEach(function (m) {
      if (garde[m.id] === undefined) return;
      m.reste = garde[m.id].reste; m.off = garde[m.id].off;
    });
    // la plaque du bas est a l'ecran ; en ligne, c'est le bulletin qui la porte. Et
    // comme on est dans une promesse, un `ReferenceError` ici ne casserait pas le tour
    // mais le PROCESSUS du salon (Node tue sur rejet non traite).
    if (typeof djRendBas === 'function') djRendBas();
  });
  djDit(e, evo.nom0 + ' évolue en ' + a.nom + ' !', 'bien');
  return true;
}

/**
 * ON N'EVOLUE PLUS SUR PLACE : on ANNONCE la scene. Seules les evolutions PAR NIVEAU
 * existent ici — une pierre ou un echange n'ont pas de sens dans un donjon.
 */
function djEvolue(e, a) {
  var f = djFiche(a.espece);
  if (!f || !f.e || !f.e.n || a.niveau < f.e.n) return;
  var suite = djFiche(f.e.i);
  if (!suite) return;
  var evo = {
    joueur: a.joueur, espece0: a.espece, espece1: f.e.i,
    nom0: a.nom, nom1: suite.m,
    num0: a.num, forme0: a.forme || '', num1: suite.n, forme1: suite.f || '',
    shiny: !!a.shiny, t0: Date.now(), fait: false,
  };
  // DEUX DANS LE MEME TOUR FONT LA QUEUE : deux ceremonies l'une sur l'autre ne se
  // lisent pas, et la seconde volerait la revelation de la premiere.
  if (e.evo) { e.evoFile = e.evoFile || []; e.evoFile.push(evo); return; }
  e.evo = evo;
  djDit(e, a.nom + ' est enveloppé de lumière…', 'bien');
}

/* ============================================ LE DORMEUR DU DONJON, PUIS SOLDER ===
 * ON NE RECRUTE PLUS EN TUANT. Un ennemi battu demandait a suivre une fois sur cinq
 * (`djRecrute`, `DJ_RECRUE`) : c'etait la regle des jeux principaux plaquee sur un
 * roguelike, et elle disait le contraire de ce qu'on voulait — le seul moyen d'agrandir
 * l'equipe etait de vider l'etage, donc de jouer exactement comme si on ne recrutait
 * pas. On ne gagnait rien a choisir sa proie, et la recrue arrivait sans qu'on l'ait
 * cherchee.
 *
 * A LA PLACE, UN POKEMON DORT DANS LE DONJON. Un seul par descente — pas par etage —,
 * roule en boule quelque part dans une salle, et c'est un Pokemon qu'on AURAIT PU
 * croiser en ennemi ici : meme biome, meme bande de force, meme niveau
 * (`djEspeceHasard`, `djNiveauCible`). Le trouver est un detour qu'on decide de faire ;
 * le reveiller est un pas contre lui, comme dans Donjon Mystere.
 *
 * Reveille, il devient le JOUEUR 3 : tenu par la machine (`djAllieIA`), il suit le chef,
 * se bat, gagne de l'experience et monte de niveau comme les autres. Trois Pokemon a
 * l'ecran, pas quatre — la plaque du bas en montre deux et le troisieme tient dans un
 * jeton du bandeau ; au-dela on ne voit plus qui fait quoi.
 *
 * ET IL NE SE GARDE QU'EN BOUCLANT LE DONJON. C'est `djSolde` qui l'inscrit dans la
 * liste des jouables, au niveau ou il en sort. Tomber en chemin, c'est le perdre — sans
 * ce risque, remonter l'escalier plutot que mourir sur place ne voudrait rien dire.
 */

/** L'ETAGE OU IL DORT. Un par DESCENTE, tire sur la graine : tous les etages d'un meme
 *  donjon posent donc le meme, et l'etage du gardien n'en a jamais — on y entre pour se
 *  battre, pas pour fouiller. */
function djDormeurEtage(e) {
  var haut = djProfondeur((e && e.palier) || 1);
  var fond = djFond(e);
  if (!(fond > haut)) return haut;
  var alea = djGraine(((e && e.graine) || 7) + 4241);
  return haut + Math.floor(alea() * (fond - haut));
}

/** LE DORMEUR LUI-MEME : un ennemi de cet etage, mais endormi. C'est tout l'interet de
 *  passer par `djEnnemi` — il n'y a rien a inventer, et ce qu'on reveille est bien ce
 *  qu'on aurait pu rencontrer. */
/**
 * LES NEUTRES : ceux qui sont sur la carte sans etre d'un camp. Le dormeur qu'on vient
 * chercher, et le marchand de la boutique. Ils ne sont la cible de personne, un rayon
 * leur passe par-dessus, et marcher dedans fait autre chose que frapper.
 *
 * C'etait `!c.dormeur` ecrit HUIT fois, et le marchand aurait donc demande huit
 * corrections dont une oubliee — celle-la meme qu'on aurait mis une heure a trouver,
 * puisqu'un marchand qu'on abat ne dit rien : il tombe, et la boutique n'existe plus.
 */
/** NI CIBLE NI OBSTACLE : on ne frappe pas un neutre, on marche dedans. Les PNJ du
 *  bourg en sont — sans cette ligne, marcher vers Kecleon pour acheter une baie lui
 *  mettrait un coup de museau, `la.k !== a.k` en faisant un ennemi. */
function djNeutre(c) { return !!(c && (c.dormeur || c.marchand || c.pnj)); }

function djDormeur(e, etage) {
  var m = djEnnemi(e, etage);
  if (!m) return null;
  m.k = 'dormeur';
  m.dormeur = true;
  // IL REJOUE SA CHANCE, et bien plus haut : il y en a UN par descente, on le cherche,
  // et c'est lui qu'on emmene. Le tirage d'ennemi ordinaire (1/4096) ne s'applique pas a
  // un Pokemon qu'on vient chercher.
  m.shiny = Math.random() < DJ_SHINY_DORMEUR;
  m.dort = 1;             // il dort jusqu'a ce qu'on le pousse : `djPas` ne le joue pas
  return m;
}

/* ============================== QUATRE, ET LE QUATRIEME EST A LA MACHINE =========
 * Antoine, le 9 octobre 2026 : « vu qu'on est deja 3 a jouer, on ne peut plus recruter
 * dans les donjons… il faut qu'on puisse recruter et avoir un 4e joueur IA ».
 *
 * LE PLAFOND ETAIT TROIS, ET IL DATAIT DU TEMPS OU LA TROISIEME PLACE ETAIT « LA
 * RECRUE ». Depuis qu'elle est un SIEGE que quelqu'un peut tenir, une partie a trois
 * personnes remplit l'equipe avant d'avoir croise un seul dormeur : le geste central d'un
 * Donjon Mystere — reveiller un Pokemon et l'emmener — devenait injouable precisement
 * dans la configuration qu'Antoine joue.
 *
 * LE QUATRIEME SIEGE N'EST PAS CONNECTABLE, ET C'EST CE QUI LE REND SIMPLE : `place()`
 * dans `bin/duo.js` borne les places a 1, 2 ou 3. Personne ne peut donc s'y asseoir, donc
 * `djTenuParIA` y rend toujours vrai, donc `djTenuMachine` aussi — il est mene par la
 * machine sans qu'une seule ligne ne le dise, par la meme mecanique qui mene deja une
 * recrue tant que personne n'est assis a la place 3.
 */
var DJ_EQUIPE_MAX = 4;

/** Y a-t-il de la place pour un de plus ? */
function djPlaceLibre(e) { return djEquipe(e).length < DJ_EQUIPE_MAX; }

/** LE PREMIER SIEGE DE RENFORT LIBRE — 3, puis 4 —, ou 0 s'il n'y en a plus.
 *
 *  ON REGARDE LES ACTEURS, PAS LES CONNEXIONS, et ca suffit : un joueur qui ouvre son lien
 *  recoit son Pokemon sur-le-champ (`troisSiBesoin`). Quand trois personnes jouent, le
 *  siege 3 porte donc deja un acteur et le dormeur reveille prend le 4 — sans que les
 *  regles aient a savoir combien de monde est connecte, ce qu'elles n'ont pas a savoir. */
function djSiegeRenfort(e) {
  for (var n = 3; n <= DJ_EQUIPE_MAX; n++) {
    if (!djEquipe(e).some(function (a) { return a.joueur === n; })) return n;
  }
  return 0;
}

/**
 * LE REVEILLER. Un pas contre lui, et il se leve de notre cote pour le reste de la
 * descente. Le tour du heros est consomme par le geste — c'est un pas, pas un cadeau.
 */
/** LE PLAFOND, EN LETTRES. Il etait ecrit « trois » dans la phrase du refus, et il y est
 *  reste le jour ou l'equipe est passee a quatre : un message qui compte a la place du code
 *  finit toujours par mentir. */
function djEquipeMot() {
  return DJ_EQUIPE_MAX === 4 ? 'quatre' : DJ_EQUIPE_MAX === 3 ? 'trois' : String(DJ_EQUIPE_MAX);
}

function djReveille(e, qui, d) {
  if (!e || !d || !d.dormeur) return false;
  if (!djPlaceLibre(e)) {
    djDit(e, d.perdu ? d.nom + ' ne peut pas suivre — l\'équipe est déjà à ' + djEquipeMot() + '.'
      : d.nom + ' dort profondément — l\'équipe est déjà à ' + djEquipeMot() + '.', '');
    return false;
  }
  d.dormeur = false;
  d.dort = 0;
  d.k = 'joueur';
  /* LE SIEGE N'EST PLUS LE 3 EN DUR (9 octobre 2026) : il etait le seul renfort possible.
   * A trois personnes il est deja pris, et la recrue l'ecrasait — elle prenait le Pokemon
   * du troisieme joueur, ou plus exactement elle lui donnait le sien. */
  d.joueur = djSiegeRenfort(e) || 3;
  d.recrue = true;
  /* LE PERDU D'UNE MISSION N'EST PAS LE DORMEUR (objectif 8), et les deux se croisent dans
   * cette fonction parce qu'ils se reveillent du meme geste — un pas contre eux. Deux
   * differences qui comptent : il ne consomme PAS `e.dormeurPris` (le dormeur de la
   * descente reste a trouver, s'il y a encore une place), et ce qui se joue en ressortant
   * est ecrit sur lui (`a.garde`, pose par `djPerdu`) et non sur l'equipe. */
  if (d.perdu) {
    var m = djMissionDe(e, d.perdu);
    if (m) m.suit = 1;
    djDit(e, (d.shiny ? '✦ ' : '') + d.nom + ' (niv. ' + d.niveau + ') est retrouvé'
      + ' — ressortez du donjon avec lui.', 'bien');
  } else {
    // UN SEUL PAR DONJON, et c'est ce drapeau qui le dit : `djPlaceLibre` ne suffirait pas
    // — une recrue tombee reste dans l'equipe, mais un etage repose (le banc) en rendrait
    // un deuxieme si l'on ne notait pas que celui-la est passe.
    e.dormeurPris = true;
    djDit(e, (d.shiny ? '✦ ' : '') + d.nom + ' (niv. ' + d.niveau + ')'
      + (d.shiny ? ' — CHROMATIQUE —' : '') + ' se réveille et suit l\'équipe !', 'bien');
  }
  /* ET ON LUI DONNE UN VISAGE. C'est le premier dialogue du jeu, et il n'invente rien :
   * la boite porte le texte qui partait deja dans le journal, avec le portrait de celui
   * dont il parle. Trois lignes grises qui defilent en bas de la vue ne disent pas
   * qu'un Pokemon vient de rejoindre l'equipe — c'est le genre d'instant pour lequel la
   * boite existe. Le scenario posera les siennes par le meme appel. */
  djBullePose(e, {
    id: 'reveil:' + (d.espece || d.nom), nom: d.nom, num: d.num, forme: d.forme,
    shiny: d.shiny, pages: [d.perdu
      ? d.nom + ' est retrouvé. Il reste près de vous — il faudra ressortir du donjon avec lui.'
      : d.nom + ' se réveille et rejoint l\'équipe.'],
  });
  d.choix = null;
  d.at = 0;
  d.ax = d.x; d.ay = d.y;
  return true;
}

/* ========================================================== LE BOURG ==========
 * UNE PLACE OU L'ON MARCHE, ET NON UN MENU. Le hub existait deja — une rangee de
 * boutons sous l'ecran de choix, une fenetre par comptoir — et il disait tout ce qu'il
 * fallait sans jamais donner l'impression d'un LIEU. Or le bourg de Donjon Mystere n'est
 * pas une page de reglages : c'est une place qu'on traverse, des marchands qu'on va
 * voir, une guilde d'ou l'on part. C'est entre deux descentes que le jeu respire.
 *
 * LA DECISION QUI PORTE TOUT : LA VILLE EST UN ETAGE COMME UN AUTRE. Meme `e.carte`,
 * meme rendu, meme camera, meme pas, meme ecran scinde, meme mini-carte — et donc, en
 * ligne, meme bulletin. Il n'y a pas une ligne de reseau a ecrire pour que l'ami voie la
 * place et s'y promene : `e` voyage deja a chaque tour. Une ville dessinee a part aurait
 * demande un second moteur, une seconde camera et un second canal, pour un resultat
 * moins bon.
 *
 * ET LES BOUTIQUES SONT DES PNJ DANS LESQUELS ON MARCHE. C'est la grammaire du jeu,
 * ecrite trois fois deja : on reveille le dormeur en poussant le museau contre lui, on
 * paie Kecleon en marchant dedans, on frappe en marchant dans un ennemi. « Le donjon
 * entier se joue au pas, un ecran de caisse serait la seule chose qui n'en soit pas. »
 * Un bouton flottant au-dessus d'une tete aurait ete une quatrieme facon de faire.
 *
 * QUATRE COMPTOIRS, PRIS CHEZ EUX :
 *   — KECLEON tient la boutique, comme dans le donjon et comme a la Place Pokemon ;
 *   — KANGASKHAN garde le stockage, c'est son role dans toute la serie ;
 *   — PELIPPER apporte le courrier, donc le tableau des missions (Poste Pelipper) ;
 *   — WIGGLYTUFF tient la guilde, donc le DEPART : c'est lui qui envoie en exploration.
 *
 * LE PLAN EST ECRIT A LA MAIN, et ce n'est pas un renoncement : un bourg genere au
 * hasard serait un etage de plus. On veut que la place soit LA MEME a chaque retour —
 * qu'on sache ou est Kecleon sans regarder. C'est tout ce qui distingue un lieu d'un
 * decor.
 */
/* LE PLAN — UNE GRAND-RUE, PAS QUATRE CARRES AUTOUR D'UN TROU. La premiere version
 * posait quatre blocs identiques aux quatre coins d'une pelouse : on y marchait, et ca ne
 * ressemblait a rien. Trois plans ont ete dessines et photographies cote a cote (la
 * croisee, la place en anneau, la grand-rue) ; c'est la troisieme qui se lit comme un
 * village, et pour une raison qu'on ne voit qu'en les comparant : **une rue qu'on
 * REMONTE raconte quelque chose, un carrefour non**. Les trois boutiques s'alignent du
 * meme cote, on passe devant l'une pour aller a l'autre, et la guilde est AU BOUT —
 * c'est la forme du bourg Tresor.
 *
 * Ce qui fait un village n'est ni le nombre de batiments ni leur taille, ce sont trois
 * choses, et elles sont toutes ici :
 *
 *   — UNE RUE. Deux voies de terre battue (`=`) qui traversent le bourg, et une allee
 *     qui monte de chaque porte jusqu'a elles. On ne traverse plus une prairie en
 *     diagonale : on SUIT un chemin, et le chemin dit ou sont les maisons avant qu'on
 *     les ait vues.
 *   — UNE MAISON PAR TENANCIER, et chacune a SA PORTE : le PNJ se tient devant, le dos
 *     a sa facade. Les quatre blocs d'avant n'appartenaient a personne — on entrait
 *     dans le premier venu, ce qui est exactement ce qu'on vient de corriger cote
 *     comptoir.
 *   — DES TAILLES DIFFERENTES. La guilde fait HUIT cases de large sur TROIS de haut
 *     contre cinq sur deux aux boutiques, et elle est seule de son cote de la rue :
 *     c'est le batiment ou l'on part a l'aventure, il doit se voir du bout du village.
 *     Quatre rectangles identiques se lisent comme un plan de masse.
 *
 * ET LA MARE EST EN CONTREBAS, de l'autre cote de la rue : elle occupe le coin que
 * personne n'habite et donne au village un dehors — sans elle, la moitie basse du plan
 * n'etait qu'une pelouse qu'on traverse.
 *
 *   #  mur (facade, cloture)      =  terre battue (la rue)      ~  l'eau
 *   .  herbe                      @  la ou l'equipe arrive
 *   k g p w  les quatre tenanciers (voir DJ_BOURG_PNJ)
 */
/* ====================================== LE BOURG : PLUSIEURS LIEUX ================
 *
 * Il y avait UNE place de 31 x 17 avec quatre batiments, une mare et personne d'autre.
 * Les vrais jeux n'ont jamais une place : ils ont un RESEAU de lieux — carrefour, place,
 * guilde, plage, la chambre ou l'on dort — qu'on relie par les BORDS, chacun avec une
 * fonction et une ambiance. Vouloir tout tenir sur un ecran est ce qui aplatissait le
 * notre : on voyait les quatre portes d'un coup, donc il n'y avait rien a decouvrir.
 *
 * TROIS CHOSES QUI TIENNENT TOUT LE RESTE.
 *
 *   1. UN LIEU EST UN PLAN, exactement comme un etage est une carte : `djVillePose` le
 *      pose au lieu de poser « le bourg ». Changer de lieu, c'est reposer. Les acteurs du
 *      lieu (tenanciers, badauds) naissent avec lui et meurent avec lui — personne ne
 *      traverse une porte, sauf l'equipe.
 *   2. ON PASSE PAR UNE PORTE, EN MARCHANT DEDANS. Meme geste que tout le reste du jeu —
 *      le dormeur, le coffre, les comptoirs. Une porte est une case du plan (`>`), et la
 *      table du lieu dit ou elle mene et par ou l'on arrive.
 *   3. LE LIEU VOYAGE DANS LA PARTIE (`e.lieu`). En ligne, l'ami doit se retrouver dans la
 *      meme piece que nous : c'est l'arbitre qui pose le lieu, et le bulletin complet
 *      porte la carte — rien de neuf a envoyer.
 */
var DJ_VILLE_PLACE = [
  '#######################',
  '#,",,,,,,,,;,,,,,,,",,#',
  '#,,####,,,####,,,####,#',
  '#,,####,,,####,,,####,#',
  '#...k......g......p...#',
  '#,,,=,,,,,,=,,,,,,=,,,#',
  '#=====================#',
  '#,,@,,1,,,=,,,,=!,,,,,#',
  '#,~~_~~,!,=,,,,=,,,,t,#',
  '#,~~_~~,,,G3,,,=,,,,,,#',
  '#,~~_~~#######,=,,,,;,#',
  '#,,,,C,#######,=,,,t,,#',
  '#,oOo,,#######,=======P',
  '#4tK,;,,,,,,,,,,2,,",,#',
  '#######################',
];

/* LA GUILDE, EN DEDANS. C'est le coeur du village dans les vrais jeux, et chez nous
 * Wigglytuff attendait DEHORS, devant une porte qu'on ne franchissait jamais. On entre
 * maintenant : le tableau des missions est cloue au mur a gauche (`T`), le maitre attend
 * au fond (`w`), Cornebre fait les cent pas, et l'escalier descend au dortoir (`v`). */
var DJ_VILLE_GUILDE = [
  '#################',
  '#E.............E#',
  '#.CT1.......w.C.#',
  '#..=..uuuuu.=...#',
  '#..==========...#',
  '#.b....=....b..!#',
  '#..v...=...R....#',
  '#.b....=....b...#',
  '#!.....S.......C#',
  '#...uu.....uu...#',
  '#################',
];

/* LE DORTOIR. Deux lits de paille, une table, et rien a y faire — c'est tout l'interet :
 * un endroit sans fonction de jeu est un endroit ou l'on EST. Dormir dans son lit fait
 * passer l'heure, et c'est la seule facon de la faire passer. */
var DJ_VILLE_DORTOIR = [
  '#############',
  '#F....!....E#',
  '#.LL.C.LL..b#',
  '#.LL...LL...#',
  '#....uuu....#',
  '#.b.=====.C.#',
  '#!.^.......b#',
  '#############',
];

/* LE REFECTOIRE — le deuxieme etage de la guilde, et c'est le point 2 des vrais villages :
 * « la guilde est un interieur, et il a des etages ». On n'y achete rien, on n'y prend
 * aucune mission : on y mange, et c'est tout ce qu'on lui demande. Un endroit sans
 * fonction de jeu est un endroit ou l'on EST. */
var DJ_VILLE_REFECTOIRE = [
  '###############',
  '#M...!.....E.E#',
  '#.b.........b.#',
  '#..uuuuuuuuu..#',
  '#.b....n....b.#',
  '#..uuuuuuuuu..#',
  '#.b....U....b.#',
  '#C....!......C#',
  '###############',
];

/* LE CAFE — ET IL N'OUVRE QU'APRES TROIS DONJONS BOUCLES. C'est le point 9, celui qui
 * manquait encore : le village ne grandissait QU'UNE FOIS (la plage, apres le premier
 * donjon), et un village qui grandit une seule fois n'a pas grandi, il a ete livre en
 * deux morceaux. Un lieu qui apparait vaut dix lignes de dialogue — on VOIT qu'on a
 * avance — et il en faut donc plusieurs, echelonnes. */
var DJ_VILLE_CAFE = [
  '#############',
  '#E.........E#',
  '#..uuuuuuu..#',
  '#.b..c....b.#',
  '#..uuuuuuu..#',
  '#.b.......b.#',
  '#F..!...!..C#',
  '#.....A.....#',
  '#############',
];

/* LA PLAGE. Elle ne sert a RIEN, et elle s'ouvre quand on a boucle un donjon : un lieu
 * qui apparait vaut dix lignes de dialogue — on VOIT qu'on a avance. */
var DJ_VILLE_PLAGE = [
  '###################',
  'S,1,,,,,,,,,,,,t,,#',
  '#,,,,,,,ooo,,,,,,,#',
  '#,,,bt,,,,,,b,,,;,#',
  '#,,o,,,,,,,,oo,,,,#',
  '#~~~~~~~~~~~~~~~~~#',
  '#~~~~~~~~~~~~~~~~~#',
  '###################',
];

/**
 * LES LIEUX, ET CE QUI LES RELIE. Chaque porte dit vers OU elle mene et sur quelle case
 * d'arrivee elle depose — la case est nommee, jamais calculee : une porte qui deposerait
 * « au centre » mettrait l'equipe dans la mare le jour ou l'on deplace un batiment.
 *
 * `ouvert` dit quand le lieu existe. C'est le point 9 des vrais villages, en une ligne :
 * la plage s'ouvre quand on a boucle un donjon, et jusque-la le chemin se termine sur
 * rien. On ne l'annonce pas — on la trouve.
 */
/* LE VOCABULAIRE DU DECOR (2 octobre 2026). Une carte de village est un tableau de
 * caracteres : chaque signe de plus est un motif de plus, pose a la main, sans toucher
 * au moteur. C'est ce qui separe quatre batiments poses sur une dalle grise d'un endroit
 * ou l'on a envie de trainer — et dans les vrais jeux, c'est 90 % de ce qu'on voit.
 *
 * DEUX FAMILLES, et la difference n'est pas decorative :
 *   — on MARCHE DESSUS : herbe, fleurs, galets, planches de pont. Elles ne changent rien
 *     au jeu, seulement a l'oeil ;
 *   — on les CONTOURNE : arbre, buisson, lanterne, puits, caisses (`DJ_VILLE_DUR`).
 *     Elles ne sont PAS des murs — `djBlocDe` suit la pierre de proche en proche pour
 *     trouver les batiments, et un arbre isole pris pour une maison lui ferait peindre
 *     un toit dessus. Elles passent donc par `djPassable`, comme l'eau.
 *
 * Les PANNEAUX sont a part : ils s'ecrivent `1` a `9` dans le plan et leur texte vit
 * dans `mots` du lieu. Ils sont PASSABLES — on les lit en marchant dedans, comme le
 * tableau des missions, et `djAgit` teste la passabilite avant le decor. */
var DJ_VILLE_DECO = {
  ',': 'herbe', '"': 'fleurs', 'o': 'galets', '_': 'pont',
  't': 'arbre', ';': 'buisson', '!': 'lanterne', 'O': 'puits', 'C': 'caisses',
  /* LE MOBILIER DES INTERIEURS (3 octobre 2026). La guilde et le dortoir etaient DEUX
   * CAISSES pour cent soixante cases de sol nu, quand la place en portait cent
   * cinquante-deux : deux pieces vides au milieu d'un village meuble. Un interieur se
   * reconnait a ses meubles, pas a ses murs — ils sont tous en pierre.
   *
   * `b` ETAIT DEJA DANS LES PLANS ET NE DESSINAIT RIEN : `djVillePose` ramassait les
   * bancs dans une variable locale qui n'etait jamais posee sur l'etat, et personne ne
   * les lisait. Quatre cases (deux dans la guilde, deux sur la plage) ou l'on marchait
   * sur un banc invisible. Il entre ici, ou il aurait du etre depuis le debut. */
  b: 'banc', u: 'tapis', E: 'etagere', F: 'foyer', M: 'marmite',
};
/* CE DECOR-LA BARRE LE PASSAGE — sans etre un mur, qui en ferait une maison. Le BANC et le
 * TAPIS n'y sont pas : on s'assied sur l'un et l'on marche sur l'autre. */
var DJ_VILLE_DUR = { arbre: 1, buisson: 1, lanterne: 1, puits: 1, caisses: 1,
  etagere: 1, foyer: 1, marmite: 1 };

/** Ce decor-la barre le passage — sans etre un mur, qui ferait de lui une maison. */
function djDecoDur(e, x, y) {
  var d = e && e.deco && e.deco[x + ',' + y];
  return !!(d && DJ_VILLE_DUR[d]);
}

var DJ_VILLE_LIEUX = {
  place: {
    nom: 'la place', plan: DJ_VILLE_PLACE, biome: 'bourg', dehors: 1,
    /* CE QUE DISENT LES PANNEAUX. Le plan ne porte qu'un chiffre : une table de
     * coordonnees mentirait des qu'on redessine une carte, et l'on redessine. */
    mots: ['↑ BAZAR · DÉPÔT · POSTE — les comptoirs sont en haut de la place',
      'PLAGE → (elle n’ouvre qu’après un premier donjon bouclé)',
      'GUILDE DE WIGGLYTUFF — entrez, c’est ouvert',
      'CAFÉ → (il n’ouvre qu’après trois donjons bouclés)'],
    portes: {
      /* LA GUILDE A GARDE SA MAISON, et c'est une porte qu'on FRANCHIT desormais au lieu
       * d'un tenancier plante devant. `maison` dit comment la peindre : sans elle, le plus
       * gros batiment de la place serait le seul bloc de pierre anonyme. */
      G: { vers: 'guilde', ou: 'S',
        maison: { quoi: 'depart', forme: 'guilde', mot: 'GUILDE', col: '#d4557f',
          toit: '#e08aa8', facade: '#f2d7de', id: 'wigglytuff' } },
      P: { vers: 'plage', ou: 'S', ouvert: function (sv) { return (sv && sv.finis > 0); } },
      /* LE CAFE OUVRE AU TROISIEME DONJON BOUCLE. Le village ne grandissait qu'UNE fois
       * — la plage, au premier — et grandir une seule fois n'est pas grandir, c'est etre
       * livre en deux morceaux. Un deuxieme palier, plus loin, pour qu'on retrouve la
       * sensation une seconde fois. */
      K: { vers: 'cafe', ou: 'A',
        ouvert: function (sv) { return !!(sv && sv.finis >= DJ_VILLE_CAFE_FINIS); } },
    },
  },
  guilde: {
    nom: 'la guilde', plan: DJ_VILLE_GUILDE, biome: 'bourg', dehors: 0,
    mots: ['TABLEAU DES MISSIONS — prenez ce que vous pouvez porter'],
    /* TROIS PORTES : la place, le dortoir, et le REFECTOIRE. « La guilde est un interieur,
     * et il a des etages » — elle n'en avait qu'un et demi. */
    portes: { S: { vers: 'place', ou: 'G' }, v: { vers: 'dortoir', ou: '^' },
      R: { vers: 'refectoire', ou: 'U' } },
  },
  dortoir: {
    nom: 'le dortoir', plan: DJ_VILLE_DORTOIR, biome: 'bourg', dehors: 0,
    mots: ['DORTOIR DES APPRENTIS — on dort dans son lit, et l’heure passe'],
    portes: { '^': { vers: 'guilde', ou: 'v' } },
  },
  refectoire: {
    nom: 'le réfectoire', plan: DJ_VILLE_REFECTOIRE, biome: 'bourg', dehors: 0,
    mots: ['RÉFECTOIRE — la marmite tourne toute la journée'],
    portes: { U: { vers: 'guilde', ou: 'R' } },
  },
  cafe: {
    nom: 'le café', plan: DJ_VILLE_CAFE, biome: 'bourg', dehors: 0,
    mots: ['CAFÉ DU BOURG — ouvert depuis que les explorateurs reviennent'],
    portes: { A: { vers: 'place', ou: 'K' } },
  },
  plage: {
    nom: 'la plage', plan: DJ_VILLE_PLAGE, biome: 'lac', dehors: 1,
    mots: ['LA PLAGE — on dit que les bulles de Krabby brillent au crépuscule'],
    portes: { S: { vers: 'place', ou: 'P' } },
  },
};

/* COMBIEN DE DONJONS BOUCLES OUVRENT LE CAFE. Trois : la plage arrive au premier, et deux
 * ouvertures coup sur coup se liraient comme une seule. */
var DJ_VILLE_CAFE_FINIS = 3;

/**
 * LES HABITANTS A POSTE FIXE — ceux qui ne vendent rien et ne bougent pas. Le tenancier du
 * cafe derriere son comptoir, la cuisiniere devant sa marmite. Ils ne sont NI des
 * tenanciers (pas de comptoir : on ne leur achete rien) NI des badauds (ils ne deambulent
 * pas) : ils sont la, a leur place, et ils repondent quand on marche dedans.
 *
 * C'est le point 3 des vrais villages pousse d'un cran : « des habitants qui ne servent a
 * rien » — ceux-la ont en plus un ENDROIT, ce qui est la moitie de ce qui fait un lieu.
 * Techniquement ce sont des badauds immobiles (`badaud: 1`, pas de route), ce qui leur
 * donne la bulle et la phrase sans une ligne de code de plus.
 */
/* DEUX ESPECES QUI NE SONT PAS DEJA DANS LA RUE. Le cafe avait Pijako et le refectoire
 * Heliatronc — deux especes qui sont AUSSI des badauds : on tombait sur deux Heliatronc
 * dans la meme piece, l'une qui deambule et l'autre a son poste, et l'on cherchait
 * laquelle etait la vraie. Celles-ci sont par ailleurs les bonnes : c'est Spinda qui tient
 * le cafe dans *Explorateurs*, et Carillon qui s'occupe de la table. */
var DJ_VILLE_HOTES = {
  c: { id: 'spinda', dit: 'Un café ? Asseyez-vous, je raconte les donjons à qui écoute.' },
  n: { id: 'chimecho', dit: 'La marmite est chaude ! Mangez avant de redescendre.' },
};

/* QUI TIENT QUOI. `dit` est ce qu'il dit quand on l'aborde : une bulle, pas une ligne de
 * journal — on vient de marcher vers quelqu'un, il repond. */
/* ET CHACUN A UNE MAISON A SON IMAGE. C'est ce que font les vrais jeux, et ce n'est pas
 * de la decoration : au bourg Tresor on reconnait l'etal de Kecleon a son auvent raye et
 * la guilde a la TETE de Wigglytuff qui sert de porche, avant d'avoir lu un seul mot.
 * Quatre facades de pierre identiques avec une pancarte dessus, c'est une rue de
 * bureaux — on y va parce qu'on a lu, pas parce qu'on a reconnu.
 *
 *   `toit`    la couleur du toit, et c'est elle qu'on voit de loin ;
 *   `facade`  le mur du rez-de-chaussee, sous l'auvent ;
 *   `forme`   ce qui le rend reconnaissable, et il y en a quatre (voir `djMaisonRend`) :
 *             `etal` l'auvent raye et ses cageots, `depot` la porte en arche et ses
 *             soupiraux, `poste` les casiers a lettres et le fanion, `guilde` la grande
 *             tete au-dessus de l'entree.
 */
var DJ_BOURG_PNJ = {
  k: { quoi: 'boutique', id: 'kecleon', col: '#4caf50', mot: 'BAZAR', forme: 'etal',
    toit: '#3f9b55', facade: '#e8dcc0',
    dit: 'Bienvenue ! Tout ce qui est sur l’étal est à vendre.' },
  g: { quoi: 'stock', id: 'kangaskhan', col: '#c98b3a', mot: 'DÉPÔT', forme: 'depot',
    toit: '#9c6b3a', facade: '#b9a98c',
    dit: 'Confie-moi ce que tu ne veux pas risquer en bas.' },
  /* BEQUIPAN NE TIENT PLUS LES MISSIONS — le tableau de la guilde les porte depuis que la
   * guilde existe, et deux endroits pour le meme service, c'est un endroit de trop. Il
   * fait ce que fait un Pokemon facteur : il distribue le COURRIER. */
  p: { quoi: 'courrier', id: 'pelipper', col: '#4a8fd6', mot: 'POSTE', forme: 'poste',
    toit: '#3f6fa8', facade: '#dfe6ee',
    dit: 'La tournée est faite ! Voyons ce qu’il y a pour vous.' },
  w: { quoi: 'depart', id: 'wigglytuff', col: '#d4557f', mot: 'GUILDE', forme: 'guilde',
    toit: '#e08aa8', facade: '#f2d7de',
    dit: 'Alors ? Où est-ce qu’on explore, aujourd’hui ?' },
};

/* LES BADAUDS. Ils ne vendent rien, ne donnent aucune quete, et c'est exactement pour ca
 * qu'ils sont la : dans les vrais villages, les trois quarts des Pokemon qu'on croise ne
 * servent a RIEN. Ils deambulent, ils disent une phrase, et c'est ce qui fait qu'un decor
 * devient un endroit. Le jour, ils sont dehors ; la nuit, ils rentrent.
 *
 * ILS MARCHENT AU TOUR, comme tout le monde. Pas de minuteur a part : le bourg a des tours
 * puisqu'on y fait des pas, et un badaud qui bougerait a l'horloge de l'ecran avancerait
 * chez l'un et pas chez l'autre. */
/**
 * ET ILS PARLENT DE L'ENDROIT OU ILS SONT. Chaque badaud n'avait qu'UNE phrase, et la
 * liste etait tiree sans regarder le lieu : Ecrapince disait « Y a du monde sur la place
 * aujourd'hui » depuis le dortoir, Taupiqueur « Je surveille l'entree » depuis la plage.
 * Une phrase qui ne colle pas a l'endroit est pire qu'un silence — elle dit que personne
 * n'habite ici.
 *
 * `dit` est le defaut (la place, et tout ce qu'on ajoutera) ; `ou` porte la phrase des
 * lieux ou elle differe. `djVilleMot` choisit, et retombe sur `dit`.
 */
var DJ_VILLE_BADAUDS = [
  { id: 'bidoof', dit: 'Hein ? Oh, bonjour ! Je m’entraîne, moi aussi.',
    ou: { dortoir: 'Je dormais… enfin, je faisais semblant. Bonjour !',
      refectoire: 'J’ai repris trois fois de la soupe. Ne le dites pas à Cornèbre.',
      guilde: 'J’attends mon tour pour le tableau. Après vous, après vous !',
      cafe: 'Je ne bois pas de café. Mais j’aime bien l’odeur.',
      plage: 'Les vagues, ça fait du bruit, hein ? J’aime bien.' } },
  { id: 'sunflora', dit: 'Oh mon dieu ! Vous revenez d’en bas ?',
    ou: { dortoir: 'Oh mon dieu, il est déjà cette heure-ci ?',
      refectoire: 'Oh mon dieu, ça sent BON ! Vous avez faim aussi ?',
      guilde: 'Oh mon dieu ! Vous avez vu le tableau de ce matin ?',
      cafe: 'Oh mon dieu, un vrai café ! Au bourg ! Vous imaginez ?',
      plage: 'Oh mon dieu, le coucher de soleil… je viens tous les soirs.' } },
  { id: 'loudred', dit: 'JE CRIE PAS ! JE PARLE FORT !',
    ou: { dortoir: 'JE CHUCHOTE ! ÇA S’ENTEND PAS, HEIN ?',
      refectoire: 'LA SOUPE EST CHAUDE ! JE PRÉVIENS, C’EST TOUT !',
      guilde: 'LE TABLEAU EST LÀ ! JUSTE LÀ ! JE MONTRE !',
      cafe: 'DEUX CAFÉS ! NON, UN ! J’HÉSITE !',
      plage: 'LA MER EST PLUS BRUYANTE QUE MOI ! VOILÀ !' } },
  { id: 'corphish', dit: 'Hé hé ! Y a du monde sur la place aujourd’hui.',
    ou: { dortoir: 'Hé hé ! J’ai pris le lit du fond. Le meilleur.',
      refectoire: 'Hé hé ! Je passe en cuisine, moi. On me donne les restes.',
      guilde: 'Hé hé ! Les missions du matin partent vite, vous savez.',
      cafe: 'Hé hé ! On raconte de bonnes histoires, ici.',
      plage: 'Hé hé ! Chez moi, ça. Enfin, presque.' } },
  { id: 'diglett', dit: 'Je surveille l’entrée. On ne passe pas sans que je le dise.',
    ou: { dortoir: 'Je monte la garde. D’ici. Sous la paille.',
      refectoire: 'Je surveille la marmite. C’est un poste de confiance.',
      guilde: 'Je surveille l’entrée. Vous, vous pouvez passer.',
      cafe: 'Je surveille la porte. Et je bois mon café. Les deux.',
      plage: 'Je surveille le sable. Il y a des choses, dessous.' } },
  { id: 'chatot', dit: 'Un explorateur se lève TÔT. Notez-le quelque part.',
    ou: { dortoir: 'Extinction des feux dans un instant ! Enfin… quand je le dirai.',
      refectoire: 'On mange, puis on travaille. Dans cet ordre. Notez-le.',
      guilde: 'Le tableau ! L’appel ! La devise ! Dans cet ordre, toujours.',
      cafe: 'Je viens pour le calme. Et pour entendre ce qui se dit.',
      plage: 'Un explorateur se repose aussi. Mais pas longtemps.' } },
];

/** CE QU'UN HABITANT DIT ICI. Sa phrase du lieu s'il en a une, la sienne sinon : une
 *  phrase qui ne colle pas a l'endroit dit que personne n'habite la. */
function djVilleMot(f, lieu) {
  if (!f) return '…';
  return (f.ou && lieu && f.ou[lieu]) || f.dit || '…';
}

/* RACAILLOU, ET IL EST TOUJOURS LA. Les quatre badauds sont tires au sort a chaque
 * arrivee ; lui est une FIGURE du bourg — on le reconnait, on sait ou le trouver, et
 * c'est la difference entre « des gens » et « des habitants ».
 *
 * IL EST SOCIABLE, ET CA NE SE DIT PAS DANS UNE BULLE : ca se VOIT. Un badaud ordinaire
 * suit un trace pose a la naissance du lieu ; lui choisit un habitant, va le voir,
 * s'arrete le temps d'une conversation, puis repart vers QUELQU'UN D'AUTRE. Sa
 * destination est toujours quelqu'un — c'est tout ce qu'il faut, et ca ne coute ni
 * animation ni bulle au-dessus de la tete. */
var DJ_VILLE_SOCIABLE = {
  id: 'geodude',
  dit: 'Salut, toi ! Je fais le tour, je dis bonjour à tout le monde.',
  seul: 'Y a personne dehors… Bon ! Tu tombes bien, alors.',
  cause: 'Je disais justement à %s que c’est une belle journée.',
};
var DJ_VILLE_CAUSE = 3;      // ce qu'il reste plante a discuter avant de repartir

/** CE QUE DIT L'HORLOGE DU VILLAGE. Trois moments, pas vingt-quatre heures : c'est ce
 *  qu'on peut DESSINER et ce qu'on peut jouer. Il est pose sur la PARTIE et non lu a
 *  chaque image — sinon les deux ecrans d'une partie a deux ne seraient pas au meme
 *  moment de la journee. */
var DJ_VILLE_HEURES = ['jour', 'soir', 'nuit'];

function djVilleHeureDe(sv) {
  var h = (sv && sv.heure) || '';
  return DJ_VILLE_HEURES.indexOf(h) >= 0 ? h : 'jour';
}

/** DORMIR FAIT PASSER L'HEURE, et c'est la SEULE facon de la faire passer. Lire l'horloge
 *  de la machine aurait rendu le village impraticable a qui joue le soir — et surtout, ca
 *  ne se decide pas : ici, on choisit d'aller se coucher. */
function djVilleHeureSuivante(h) {
  var i = DJ_VILLE_HEURES.indexOf(h);
  return DJ_VILLE_HEURES[(i < 0 ? 0 : i + 1) % DJ_VILLE_HEURES.length];
}

/**
 * LE BATIMENT D'UN TENANCIER — le bloc de mur sur lequel donne sa porte. On le trouve en
 * partant de la case de facade et en suivant la pierre de proche en proche, puis on en
 * prend la boite : c'est ce rectangle-la que le rendu repeint aux couleurs de la maison.
 *
 * ON NE SORT PAS DU BLOC, et c'est tout l'interet de le CHERCHER plutot que de l'ecrire a
 * cote du plan : les maisons sont des ilots separes de la cloture, donc le parcours
 * s'arrete tout seul. Une liste ecrite a la main se serait desynchronisee du plan au
 * premier batiment qu'on agrandit — et le plan, lui, se relit d'un coup d'oeil.
 */
function djBlocDe(e, x, y) {
  var c = e.carte, w = c.w, h = c.h;
  if (djLibre(c, x, y)) return null;
  var vus = {}, file = [[x, y]], x0 = x, x1 = x, y0 = y, y1 = y, garde = 0;
  vus[x + ',' + y] = 1;
  while (file.length && garde++ < 400) {
    var p = file.shift();
    if (p[0] < x0) x0 = p[0];
    if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[1] > y1) y1 = p[1];
    var vois = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var i = 0; i < 4; i++) {
      var nx = p[0] + vois[i][0], ny = p[1] + vois[i][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (djLibre(c, nx, ny) || vus[nx + ',' + ny]) continue;
      vus[nx + ',' + ny] = 1;
      file.push([nx, ny]);
    }
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Les quatre comptoirs, dans l'ordre ou le bourg les presente. */
function djBourgQuoi(c) { return (DJ_BOURG_PNJ[c] || {}).quoi || ''; }

/**
 * POSER LE BOURG. Il remplace l'etage : meme forme d'etat, donc tout ce qui lit `e`
 * continue de marcher — y compris le bulletin du salon, qui n'a pas une ligne a changer.
 *
 * CE QU'IL N'A PAS, ET C'EST LA MOITIE DU TRAVAIL : pas d'escalier (on ne descend pas
 * d'une place), pas de pieges, pas d'objets au sol, pas de tas de Poke, pas de meteo,
 * pas de gardien, et surtout AUCUN ennemi. Les oublier aurait donne un donjon avec des
 * marchands dedans.
 */
/** LE LIEU D'UN NOM, et le repli sur la place : un nom inconnu — une sauvegarde d'avant
 *  les lieux, un bulletin abime — ne doit pas rendre un village vide. */
function djVilleLieu(nom) {
  return DJ_VILLE_LIEUX[nom] || DJ_VILLE_LIEUX.place;
}

/**
 * CE LIEU EST-IL OUVERT ? Le village GRANDIT : la plage s'ouvre au premier donjon boucle,
 * le cafe au troisieme. Un lieu ferme n'est pas annonce — sa porte ne mene nulle part.
 *
 * ELLE S'APPELAIT `djVilleOuvert`, ET ELLE ETAIT MORTE. Le rendu declare une fonction du
 * MEME NOM qui repond a une tout autre question — « une fenetre de comptoir est-elle
 * ouverte ? » — et il est charge APRES les regles : celle-ci etait donc masquee, des deux
 * cotes du reseau, et inappelable. Personne ne l'appelait (le verrou de la plage passe
 * par le `ouvert(sv)` de la porte), mais qui l'aurait appelee aurait recu la reponse a
 * l'autre question, sans rien pour le lui dire. Un nom par question.
 */
function djLieuOuvert(nom, sv) {
  var l = DJ_VILLE_LIEUX[nom];
  if (!l) return false;
  var portes = DJ_VILLE_LIEUX;
  var fermee = false;
  Object.keys(portes).forEach(function (k) {
    Object.keys(portes[k].portes || {}).forEach(function (c) {
      var pt = portes[k].portes[c];
      if (pt.vers === nom && typeof pt.ouvert === 'function' && !pt.ouvert(sv)) fermee = true;
    });
  });
  return !fermee;
}

function djVillePose(e, sv, nom, arrivee) {
  var lieu = djVilleLieu(nom || 'place');
  var plan = lieu.plan;
  var w = plan[0].length, h = plan.length;
  var mur = new Uint8Array(w * h);
  var liquide = new Set();
  // LA TERRE BATTUE. Elle ne change RIEN au jeu — on y marche comme sur l'herbe —, elle
  // ne change que ce qu'on voit. C'est tout ce qu'on lui demande : une rue se suit des
  // yeux, et c'est elle qui transforme quatre batiments en village.
  var chemin = new Set();
  var pnjs = [], depart = { x: 2, y: 2 };
  var portes = {}, lits = new Set(), tableau = new Set(), bancs = [];
  var deco = {}, mots = {}, hotes = [];
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var c = plan[y][x];
      mur[y * w + x] = c === '#' ? 1 : 0;
      if (c === '=') chemin.add(x + ',' + y);
      // L'EAU EST DU DECOR QU'ON NE TRAVERSE PAS : `djPassable` la refuse deja, et le
      // biome la dessine. Une fontaine au milieu de la place pour rien de plus — mais
      // c'est elle qui fait qu'on voit une PLACE et non une cour.
      if (c === '~') liquide.add(x + ',' + y);
      if (c === '@') depart = { x: x, y: y };
      if (DJ_BOURG_PNJ[c]) pnjs.push({ c: c, x: x, y: y });
      // LES PORTES, LES LITS, LE TABLEAU : trois choses du DECOR dans lesquelles on
      // marche, comme on marche dans un dormeur ou dans un coffre. Elles ne sont pas des
      // acteurs — rien ne se tient dessus — d'ou ces trois tables a part.
      if (lieu.portes && lieu.portes[c]) portes[x + ',' + y] = lieu.portes[c];
      if (c === 'L') lits.add(x + ',' + y);
      if (c === 'T') tableau.add(x + ',' + y);
      /* LES BANCS SONT DU DECOR *ET* UNE LISTE. Du decor parce qu'ils se dessinent — ils
       * ne se dessinaient pas, et l'on marchait sur quatre bancs invisibles —, et une
       * liste parce qu'un habitant qui passe dessus s'y ASSIED : c'est la seule chose au
       * village qui donne a une promenade une raison de s'arreter quelque part. */
      if (c === 'b') bancs.push(x + ',' + y);
      /* ET LES HOTES, ceux qui ne vendent rien et ne bougent pas : le tenancier du cafe,
       * la cuisiniere du refectoire. Techniquement des badauds immobiles — ils ont la
       * bulle et la phrase sans une ligne de plus. */
      if (DJ_VILLE_HOTES[c]) hotes.push({ c: c, x: x, y: y });
      if (DJ_VILLE_DECO[c]) deco[x + ',' + y] = DJ_VILLE_DECO[c];
      // UN PANNEAU DIT OU L'ON VA : son texte vit dans le lieu, le plan ne porte que son
      // numero. Sans ca il faudrait une table de coordonnees, qui ment des qu'on
      // redessine une carte.
      if (c >= '1' && c <= '9') {
        deco[x + ',' + y] = 'panneau';
        mots[x + ',' + y] = (lieu.mots || [])[+c - 1] || '';
      }
      if (arrivee && c === arrivee) depart = { x: x, y: y };
    }
  }
  e.carte = { w: w, h: h, mur: mur, salles: [{ x: 1, y: 1, w: w - 2, h: h - 2 }] };
  e.liquide = liquide;
  e.chemin = chemin;
  e.lieu = lieu === DJ_VILLE_LIEUX.place ? 'place' : (nom || 'place');
  e.lieuNom = lieu.nom;
  e.dehors = lieu.dehors ? 1 : 0;
  e.portes = portes;
  e.lits = lits;
  e.tableau = tableau;
  e.deco = deco;
  e.mots = mots;
  // LES BANCS, en Set : `djVilleBadauds` demande « y a-t-il un banc ici ? » a chaque pas.
  e.bancs = new Set(bancs);
  /* L'HEURE APPARTIENT A LA SAUVEGARDE, PAS A LA MACHINE. Elle ne bouge qu'en dormant —
   * c'est le seul geste qui la fasse avancer —, et elle voyage avec la partie pour que
   * les deux ecrans d'un jeu a deux soient au meme moment de la journee. */
  e.heure = djVilleHeureDe(sv);
  e.vu = new Uint8Array(w * h);
  /* LA PLACE EST ECLAIREE D'UN COUP, et c'est le seul endroit du jeu ou ce soit vrai :
   * on ne DECOUVRE pas le bourg, on y habite. Sans ca, on arriverait chez soi dans le
   * noir avec une lampe de poche. */
  e.vu.fill(1);
  e.ville = 1;
  // LE BIOME EST CELUI DU LIEU : la place et la guilde sont du bourg, la plage emprunte
  // la palette du lac. Un interieur ne se peint pas comme une place.
  e.biome = lieu.biome || 'bourg';
  e.meteo = '';
  e.etage = 0;
  e.escalier = { x: -9, y: -9 };
  e.descend = false;
  e.fini = '';
  e.dernier = 0;
  e.boss = null;
  e.salleMonstre = null;
  e.pieges = {};
  e.feux = [];
  e.sol = {};
  e.sous = {};
  e.boutique = null;
  e.flottants = []; e.coups = []; e.traits = [];
  e.comptoir = null;
  e.revele = true;
  e.tour = 0;
  // CE QU'ON PORTE RESTE A LA MAISON : le sac et l'argent du bourg sont ceux de la
  // SAUVEGARDE, pas d'une descente. On ne se promene pas sur la place avec l'inventaire
  // d'un etage qu'on vient de quitter.
  e.sac = [];
  e.argent = 0;
  e.sauveVille = sv || null;

  /* TOUS LES JOUEURS SUIVENT, RECRUE COMPRISE — ET C'EST UNE CORRECTION.
   *
   * Ce filtre ecartait les recrues (`!a.recrue`), ce qui etait juste tant qu'une recrue
   * etait un dormeur reveille au fond d'un donjon : il n'a rien a faire sur la place, il
   * rejoint l'equipe a la fin de la descente. Mais le TROISIEME JOUEUR est une recrue lui
   * aussi — `djTroisPose` pose `recrue: true`, et un dormeur reveille prend la meme place
   * (`joueur: 3`) : les deux ont exactement la meme forme.
   *
   * Consequence, signalee le 3 octobre 2026 : franchir n'importe quelle porte du bourg
   * effaçait le heros du joueur 3. Son ecran se retrouvait sans personnage, et le monde
   * cessait meme de l'attendre — « entrer dans la guilde ne fonctionne pas en mode 3j ».
   *
   * ET LE CAS QUE LE FILTRE PROTEGEAIT NE PEUT PAS ARRIVER : on n'entre jamais au bourg
   * depuis un etage. Les deux chemins (`djVilleEntre` a l'arcade, `bourg()` au salon)
   * fabriquent un etat NEUF avec les deux heros, et `djVillePose` ne revoit ensuite que
   * les acteurs qu'elle a elle-meme poses. La seule recrue qui puisse etre la au moment
   * d'un changement de lieu est donc le troisieme joueur — ou son Pokemon rendu a la
   * machine quand il s'en va, qui reste dans l'equipe et doit rester sur la place avec
   * elle. */
  var joueurs = e.acteurs.filter(function (a) { return a.k === 'joueur'; });
  e.acteurs = joueurs;
  joueurs.forEach(function (a, i) {
    var places = [{ x: depart.x, y: depart.y }]
      .concat(djAutour(e.carte, depart.x, depart.y).filter(function (q) {
        return djPassable(e, q.x, q.y);
      }));
    var p = places[Math.min(i, places.length - 1)];
    a.x = p.x; a.y = p.y; a.ax = p.x; a.ay = p.y; a.at = 0; a.choix = null;
    // ON RENTRE SOIGNE. Le bourg est le repos : revenir d'une descente a trois points de
    // vie et devoir y retourner ainsi serait une punition de plus apres celle qu'on a
    // deja prise.
    a.pv = a.pvMax;
    a.statut = null;
    djCransRaz(a); djTalentRaz(a);
    (a.moves || []).forEach(function (m) { if (m) m.reste = m.pp; });
  });
  /* ET CHACUN A SA TENTE. Quatre facades identiques ne disent pas chez qui l'on entre :
   * il fallait marcher dans quelqu'un pour l'apprendre, ce qui est le contraire d'une
   * rue qu'on lit. Le batiment est trouve a partir de la case de FACADE qui touche la
   * porte — au-dessus du tenancier s'il regarde vers le bas, en dessous s'il regarde
   * vers le haut — et c'est le rendu qui en fait une toile rayee coiffee de sa TETE. */
  e.maisons = [];
  /* LES MAISONS SANS TENANCIER — la guilde, et tout ce qu'on ajoutera. Meme traitement
   * que les autres : on part de la case de FACADE qui touche la porte et l'on prend le
   * bloc de pierre. */
  Object.keys(portes).forEach(function (cle) {
    var pt = portes[cle];
    if (!pt.maison) return;
    var xy = cle.split(','), px = +xy[0], py = +xy[1];
    var fy2 = !djLibre(e.carte, px, py - 1) ? py - 1 : py + 1;
    if (djLibre(e.carte, px, fy2)) return;
    var bm = djBlocDe(e, px, fy2);
    if (!bm) return;
    bm.quoi = pt.maison.quoi; bm.forme = pt.maison.forme; bm.toit = pt.maison.toit;
    bm.facade = pt.maison.facade; bm.col = pt.maison.col; bm.mot = pt.maison.mot;
    bm.porte = px;
    // MEME CHEMIN QUE LES AUTRES pour le visage du toit : `num` et `forme2`, le rendu ira
    // chercher le portrait avec. Deux noms de champs pour la meme chose seraient deux
    // facons de se tromper.
    /* MEME REPLI QUE `djActeur` : une espece que le dex n'a pas (le banc, un monde qui
     * n'a pas fini d'arriver) doit quand meme donner une maison — sans visage plutot que
     * sans maison. Le plus gros batiment de la place ne peut pas dependre d'une fiche. */
    var fm = (pt.maison.id && djFiche(pt.maison.id)) || { n: 25, f: '' };
    bm.num = fm.n; bm.forme2 = fm.f || '';
    bm.bas = fy2 < py ? 1 : 0;
    e.maisons.push(bm);
  });
  pnjs.forEach(function (p) {
    var f = DJ_BOURG_PNJ[p.c];
    /* LA NUIT, LES BOUTIQUES FERMENT POUR DE BON — et les tenanciers rentrent chez eux.
     *
     * Elles le DISAIENT deja (« L'étal est rangé… », « Repassez au matin ») et servaient
     * quand meme : trois Pokemon debout a leur etal a trois heures du matin, et un
     * comptoir qui s'ouvrait pendant qu'il annonçait sa fermeture. C'est le point 5 des
     * vrais villages — « les habitants rentrent, certaines boutiques ferment » — et c'est
     * le seul qui fasse sentir la nuit : sans lui, l'heure ne changeait qu'une teinte.
     *
     * LE MAITRE DE GUILDE RESTE : c'est par lui qu'on part en exploration, et une nuit ou
     * l'on ne peut plus descendre serait une nuit ou l'on ne peut rien faire — on
     * dormirait pour la passer, ce qui n'est pas un choix. Kangaskhan reste aussi : un
     * depot est un coffre, pas un commerce. */
    if (!djVilleTenancierLa(f.quoi, e.heure)) return;
    var a = djActeur(f.id, 20, 'pnj', 0);
    if (!a) return;
    a.pnj = f.quoi;
    a.dit = f.dit;
    a.x = p.x; a.y = p.y; a.ax = p.x; a.ay = p.y;
    // IL REGARDE SA RUE, dos a sa facade : la maison est au-dessus ou en dessous de lui,
    // et c'est de ce cote-la qu'on ne vient pas.
    var hautMur = !djLibre(e.carte, p.x, p.y - 1);
    a.dir = hautMur ? 0 : 4;
    a.pv = a.pvMax;
    e.acteurs.push(a);
    var fy = hautMur ? p.y - 1 : p.y + 1;
    if (!djLibre(e.carte, p.x, fy)) {
      var b = djBlocDe(e, p.x, fy);
      if (b) {
        b.quoi = f.quoi; b.forme = f.forme; b.toit = f.toit;
        b.facade = f.facade; b.col = f.col; b.mot = f.mot;
        // CE QU'IL FAUT POUR POSER SA TETE SUR LE TOIT : l'espece et sa forme, le
        // rendu ira chercher le portrait avec. C'est le meme chemin que la bulle de
        // dialogue — on ne fabrique pas une deuxieme facon de demander un visage.
        b.num = a.num; b.forme2 = a.forme || '';
        // DE QUEL COTE ON LA VOIT : la facade est en bas quand on l'aborde par le bas.
        b.bas = hautMur ? 1 : 0;
        b.porte = p.x;
        e.maisons.push(b);
      }
    }
  });
  /* LES BADAUDS, ET LE RITUEL. Deux choses que le village n'avait pas, et qui sont 80 %
   * de ce qui le rend vivant : des gens qui n'ont rien a vendre, et une chose qui se
   * repete. Ils ne sortent que DEHORS et de JOUR — la nuit, le village est a nous. */
  /* ET LA NUIT, LA GUILDE DORT. Dedans, c'etait DEUX badauds quelle que soit l'heure :
   * la guilde ne dormait jamais, et deux apprentis faisaient les cent pas au refectoire a
   * trois heures du matin. Dehors de jour quatre, dehors la nuit un (le veilleur), dedans
   * de jour deux, dedans la nuit personne. */
  var nuitLa = e.heure === 'nuit';
  var combien = lieu.dehors ? (e.heure === 'jour' ? 4 : 1) : (nuitLa ? 0 : 2);
  var libres = [];
  for (var by = 1; by < h - 1; by++) {
    for (var bx = 1; bx < w - 1; bx++) {
      if (!djVilleMarchable(e, bx, by) || djActeurEn(e, bx, by)) continue;
      if (Math.abs(bx - depart.x) + Math.abs(by - depart.y) < 3) continue;
      libres.push({ x: bx, y: by });
    }
  }
  var alea = djGraine((sv && sv.descentes ? sv.descentes : 0) * 7919 + w * 31 + h);
  /* LE SOCIABLE EN PREMIER, ET IL N'EST PAS TIRE AU SORT. Il ne compte pas non plus dans
   * les quatre : c'est un habitant de plus, pas un habitant a la place d'un autre. La
   * nuit il est encore dehors — celui qui parle a tout le monde est le dernier a rentrer. */
  if (lieu.dehors && libres.length) {
    var qs = libres.splice(Math.floor(alea() * libres.length), 1)[0];
    var rb = djActeur(DJ_VILLE_SOCIABLE.id, 15, 'pnj', 0);
    if (rb) {
      rb.badaud = 1; rb.social = 1;
      rb.dit = DJ_VILLE_SOCIABLE.dit;
      rb.x = qs.x; rb.y = qs.y; rb.ax = qs.x; rb.ay = qs.y;
      rb.pv = rb.pvMax;
      rb.etape = 0; rb.sens = 1; rb.halte = 0; rb.bloque = 0; rb.phase = 0;
      e.acteurs.push(rb);
    }
  }
  for (var k = 0; k < combien && libres.length; k++) {
    var q = libres.splice(Math.floor(alea() * libres.length), 1)[0];
    var f = DJ_VILLE_BADAUDS[(k + Math.floor(alea() * DJ_VILLE_BADAUDS.length))
      % DJ_VILLE_BADAUDS.length];
    var bb = djActeur(f.id, 15, 'pnj', 0);
    if (!bb) continue;
    bb.badaud = 1;
    bb.dit = djVilleMot(f, e.lieu);
    bb.x = q.x; bb.y = q.y; bb.ax = q.x; bb.ay = q.y;
    bb.pv = bb.pvMax;
    // sa route, tracee une fois pour toutes, et son pied de depart
    bb.route = djVilleRoute(e, q, alea);
    bb.etape = 0; bb.sens = 1; bb.halte = 0; bb.bloque = 0;
    bb.phase = k % DJ_VILLE_PAS;
    e.acteurs.push(bb);
  }
  /* ET L'ON EMBALLE LE DECOR POUR LE RESEAU, ICI, au bout de la fonction qui le pose.
   * C'est la seule place ou l'on puisse y penser — voir `djVilleEmballe`. */
  e.villePaquet = djVilleEmballe(e);
  /* LES HOTES, POSES APRES LES BADAUDS pour qu'aucun promeneur ne naisse sur leur case.
   * Ils n'ont NI route NI envie de parler a quelqu'un (`social`) : ils tiennent un poste,
   * et c'est justement ce qui les distingue de ceux qui deambulent. */
  hotes.forEach(function (p) {
    var f = DJ_VILLE_HOTES[p.c];
    var a = djActeur(f.id, 20, 'pnj', 0);
    if (!a) return;
    a.badaud = 1;
    a.hote = 1;
    a.dit = f.dit;
    a.x = p.x; a.y = p.y; a.ax = p.x; a.ay = p.y;
    a.pv = a.pvMax;
    e.acteurs = e.acteurs.filter(function (q) { return !(q.badaud && q.x === p.x && q.y === p.y); });
    e.acteurs.push(a);
  });
  djDit(e, djVilleArrivee(e), '');
  djVilleRituel(e, sv);
  /* LA TOURNEE DE BEQUIPAN. Elle ne depose rien si l'on n'a pas descendu depuis la
   * derniere fois (`sv.poste`), donc l'appeler a chaque pose de lieu ne coute rien et
   * garantit qu'une lettre attend des qu'on rentre, par quelle porte qu'on entre. */
  if (sv) djCourrierTournee(sv);
  return e;
}

/**
 * L'HORLOGE DU VILLAGE AVANCE D'UN CRAN. Rend `true` si quelque chose a bouge — c'est ce
 * qui dit au salon s'il faut diffuser, et a l'ecran s'il faut repeindre.
 *
 * Elle vit dans les REGLES et non dans l'ecran : le salon n'a pas d'ecran, et c'est lui
 * qui tient le monde quand on joue a deux. Une vie de village ecrite dans la page aurait
 * donne une place animee chez soi et morte chez l'ami.
 */
function djVilleVie(e, maintenant) {
  if (!e || !e.ville || e.fini) return false;
  /* L'HORLOGE EST ICI, PAS CHEZ L'APPELANT. L'ecran l'appelle a chaque image, l'arbitre
   * toutes les 400 ms : si chacun portait sa cadence, le village irait a deux vitesses
   * selon qu'on joue seul ou a deux, et la changer demanderait de penser aux deux. */
  var t = maintenant || Date.now();
  if (t - (e.villeT || 0) < DJ_VILLE_TIC) return false;
  e.villeT = t;
  var avant = (e.acteurs || []).map(function (a) { return a.badaud ? a.x + ',' + a.y : ''; }).join('|');
  e.villeTic = (e.villeTic || 0) + 1;
  djVilleBadauds(e);
  return (e.acteurs || []).map(function (a) { return a.badaud ? a.x + ',' + a.y : ''; }).join('|') !== avant;
}

/**
 * LE DECOR DU VILLAGE, EMBALLE POUR LE RESEAU — ET C'EST LA REPONSE A UNE ERREUR QUI S'EST
 * REPETEE TROIS FOIS.
 *
 * Le bulletin du salon (`etat`, dans `lib/duo.js`) est une LISTE DE CHAMPS ecrite a la
 * main. Chaque fois que le bourg a gagne quelque chose, il a fallu penser a l'ajouter la,
 * dans un autre fichier, et trois fois on n'y a pas pense : la mare (`liquide`), puis le
 * lieu et l'heure, puis la terre battue, les panneaux, les portes, les lits, le tableau
 * et les MAISONS. Resultat, en ligne l'ami voyait une dalle grise avec des Pokemon
 * dessus, pendant qu'a l'arcade on se promenait dans un village. « Tout s'est mis en
 * local mais pas en ligne. »
 *
 * La liste vit donc ICI, a trois lignes de `djVillePose` qui la remplit, et elle voyage
 * en UN champ (`e.villePaquet`). Le salon n'a plus rien a savoir du village — il envoie
 * le paquet —, et l'ecran de l'ami le deballe avec la MEME fonction. Ajouter du decor au
 * bourg, c'est ajouter une ligne a `djVillePose` et une a celle-ci, dans le meme ecran.
 *
 * TROIS FORMES, parce que JSON n'en connait qu'une : les `Set` de cases deviennent des
 * tableaux (un `Set` serialise rend `{}` — c'est exactement ce qui avait rendu la mare
 * invisible et praticable), les tables de cases partent telles quelles, et les PORTES
 * perdent leur fonction `ouvert` et leur maison : l'ecran n'en dessine que le seuil.
 */
function djVilleEmballe(e) {
  if (!e || !e.ville) return null;
  var p = { chemin: [], lits: [], tableau: [], bancs: [], portes: {},
    deco: e.deco || {}, mots: e.mots || {}, maisons: e.maisons || [] };
  if (e.chemin) e.chemin.forEach(function (c) { p.chemin.push(c); });
  if (e.lits) e.lits.forEach(function (c) { p.lits.push(c); });
  if (e.tableau) e.tableau.forEach(function (c) { p.tableau.push(c); });
  if (e.bancs) e.bancs.forEach(function (c) { p.bancs.push(c); });
  Object.keys(e.portes || {}).forEach(function (c) {
    p.portes[c] = (e.portes[c] && e.portes[c].vers) || '';
  });
  return p;
}

/** DEBALLER LE DECOR DU VILLAGE sur un etat qui arrive du reseau. L'inverse exact de
 *  `djVilleEmballe`, et au meme endroit que lui : deux fonctions qui doivent se suivre ne
 *  vivent pas dans deux fichiers. Sans paquet, on efface — on vient d'arriver dans un
 *  donjon, et la terre battue du bourg n'y a rien a faire. */
function djVilleDeballe(e, p) {
  if (!e) return false;
  e.villePaquet = p || null;
  if (!p) {
    e.chemin = null; e.lits = null; e.tableau = null; e.bancs = null;
    e.portes = null; e.deco = null; e.mots = null; e.maisons = null;
    return false;
  }
  e.chemin = new Set(p.chemin || []);
  e.lits = new Set(p.lits || []);
  e.tableau = new Set(p.tableau || []);
  e.bancs = new Set(p.bancs || []);
  e.deco = p.deco || {};
  e.mots = p.mots || {};
  e.maisons = p.maisons || [];
  e.portes = {};
  Object.keys(p.portes || {}).forEach(function (c) {
    e.portes[c] = { vers: p.portes[c] || '' };
  });
  return true;
}

/**
 * CE TENANCIER EST-IL A SON POSTE A CETTE HEURE ? La nuit, le BAZAR et la POSTE ferment —
 * le marchand et le facteur rentrent chez eux, et leur case redevient du sol. Le DEPOT
 * reste (c'est un coffre, pas un commerce) et le MAITRE DE GUILDE reste (c'est par lui
 * qu'on part : une nuit sans depart serait une nuit sans rien a faire).
 *
 * C'est la seule porte d'entree de la question : `djVillePose` ne pose pas l'acteur, et
 * `djVilleDit` n'a donc personne a faire parler. Fermer pour de bon vaut mieux que
 * d'annoncer une fermeture et servir quand meme.
 */
var DJ_VILLE_NUIT_FERME = { boutique: 1, courrier: 1 };

function djVilleTenancierLa(quoi, heure) {
  if (heure !== 'nuit') return true;
  return !DJ_VILLE_NUIT_FERME[quoi];
}

/** Est-on au bourg ? Une seule question, posee de partout. */
function djEnVille(e) { return !!(e && e.ville); }

/* UNE ROUTE, PAS UNE ERRANCE — ET ON LA SUIT LENTEMENT (2 octobre 2026).
 *
 * Les badauds tiraient une direction au hasard a chaque tour, une case sur deux. Vu de
 * l'ecran, ca ne donne pas des habitants qui vaquent : ca donne des billes qui tremblent
 * sur place. Personne ne marche au hasard dans son village — on va QUELQUE PART, et l'on
 * en revient.
 *
 * Chacun recoit donc une route a la pose du lieu : une suite de cases, tracee UNE FOIS,
 * qu'il parcourt en aller-retour sans fin. Et il avance d'une case tous les TROIS tours,
 * avec une halte a chaque bout — le heros marche trois fois plus vite qu'eux, ce qui est
 * le rapport qu'on voit dans les vrais villages du jeu : on traverse la place pendant
 * qu'un Pokemon fait deux pas.
 *
 * Tout reste AU TOUR, rien a l'horloge : les deux ecrans d'une partie a deux voient la
 * meme place bouger pareil, et c'est deja ce qui avait fait choisir le tour. */
/* UN PAS DE BADAUD TOUTES LES QUATRE SECONDES. C'etait un cran sur trois (1,2 s) et
 * c'etait encore une fourmiliere : dans les vrais villages, on croise des Pokemon qui
 * font deux pas pendant qu'on traverse la place, pas des promeneurs pressés. Cinq crans
 * de village, soit 4 s — et le heros, qui marche a 800 ms, en fait cinq dans le meme
 * temps. */
var DJ_VILLE_PAS = 5;        // un pas de badaud tous les cinq crans de village
/* LE CRAN DU VILLAGE, EN MILLISECONDES — et il ne suit PAS le pas du joueur. Les deux
 * ont ete lies un moment, et le jour ou l'on a rendu au joueur ses 400 ms, les badauds
 * auraient repris les leurs avec : or c'est l'inverse qu'on voulait. Cinq crans de
 * 800 ms font un pas de badaud toutes les quatre secondes, et les phases les decalent
 * de 800 ms les uns des autres — quatre Pokemon qui avancent au meme instant font un
 * defile, pas une place. */
var DJ_VILLE_TIC = 800;      // le temps d'un cran de village
var DJ_VILLE_HALTE = 4;      // ce qu'il reste plante au bout de sa route avant de repartir
/* ET CE QU'IL RESTE ASSIS SUR UN BANC — plus longtemps qu'une halte de bout de route :
 * on s'assied pour rester, pas pour reprendre son souffle. Huit crans de badaud, soit une
 * trentaine de secondes. */
var DJ_VILLE_ASSIS = 8;
var DJ_VILLE_ROUTE = 7;      // la longueur visee d'une route, en cases

/* LE PAS DU JOUEUR AU BOURG — 400 ms, et c'est a la fois SA CADENCE et SA DUREE.
 *
 * Le bourg n'a plus de battement (son temps n'est pas celui du donjon) et le tour y part
 * des qu'on choisit. Ce qui a disparu avec le battement, c'est la seule chose qui BORNAIT
 * la vitesse : un appui clavier, un tap, et le tour se resolvait sur-le-champ — on
 * traversait la place en quatre dixiemes de seconde, sans qu'aucune animation ait le
 * temps de se jouer. « On va beaucoup trop vite dans le bourg. »
 *
 * Le pas du bourg a donc sa propre cadence, portee par les REGLES et non par un ecran :
 * `djVilleDu` dit si le prochain tour est du, et les deux cotes la posent la meme question
 * (l'arcade a chaque image, l'arbitre toutes les 400 ms). Un choix pose trop tot n'est pas
 * perdu — il attend son tour.
 *
 * ET LA DUREE DU GLISSEMENT EST CELLE DU PAS : 400 ms pleines, pas les 82 % qu'un tour de
 * donjon concede pour laisser respirer le suivant (`djGlisse`). Au bourg rien ne se
 * presse derriere. */
var DJ_VILLE_TOUR = 400;     // un pas de joueur au bourg : la cadence, et l'animation
/* ET CELUI DES HABITANTS EST PLUS LONG — 600 ms. Ils ne marchent pas a notre vitesse :
 * un pas pose vaut mieux qu'un pas vif pour quelqu'un qui n'a nulle part a aller, et
 * c'est ce decalage qui fait qu'on se sent pressé au milieu de gens qui ne le sont pas.
 * Il tient largement dans les quatre secondes qui separent deux pas de badaud. */
var DJ_VILLE_GLISSE = 600;   // l'animation d'un pas d'habitant

/**
 * LE PROCHAIN PAS DU BOURG EST-IL DU ? C'est la cadence du village, et elle est ICI pour
 * que les deux cotes jouent la meme : l'arcade le demande a chaque image, l'arbitre
 * toutes les 400 ms. Sans elle, le bourg n'avait plus aucune limite de vitesse depuis
 * qu'on y a coupe le battement.
 *
 * `e.bat` est l'instant du dernier tour, pose par `djResout` d'un cote et par `resout` de
 * l'autre : on ne fabrique pas une deuxieme horloge pour la meme chose.
 */
function djVilleDu(e, maintenant) {
  if (!e || !e.ville || e.fini) return false;
  // CE QUI ARRETE LE MONDE L'ARRETE AUSSI ICI : une ceremonie, une question, la pause.
  if (typeof djGele === 'function' && djGele(e)) return false;
  var quelquun = (e.acteurs || []).some(function (a) {
    return a && a.k === 'joueur' && a.pv > 0 && a.choix;
  });
  if (!quelquun) return false;
  return ((maintenant || Date.now()) - (e.bat || 0)) >= DJ_VILLE_TOUR;
}

/** Une case ou un habitant a le droit de poser le pied : ni l'eau, ni une porte, ni un
 *  lit, ni le tableau des missions. Les acteurs, eux, se testent au moment du pas —
 *  ils bougent, la route ne bouge pas. */
function djVilleMarchable(e, x, y) {
  if (!djPassable(e, x, y)) return false;
  var k = x + ',' + y;
  if (e.portes && e.portes[k]) return false;
  if (e.lits && e.lits.has && e.lits.has(k)) return false;
  if (e.tableau && e.tableau.has && e.tableau.has(k)) return false;
  return true;
}

/**
 * TRACER UNE ROUTE depuis une case, une fois pour toutes.
 *
 * On marche DROIT — les diagonales de `djDelta` (indices impairs) sont ecartees : une
 * route en escalier se lit comme une erreur de calcul, pas comme une promenade. On
 * tourne quand ca ne passe plus, et l'on ne repasse pas sur ses propres cases, sinon la
 * route se referme en boucle de trois cases autour d'un coin de mur.
 */
function djVilleRoute(e, depart, alea) {
  var route = [[depart.x, depart.y]];
  var vus = {};
  vus[depart.x + ',' + depart.y] = 1;
  var x = depart.x, y = depart.y;
  var dir = Math.floor(alea() * 4) * 2;      // 0 2 4 6 : bas, droite, haut, gauche
  for (var n = 0; n < DJ_VILLE_ROUTE; n++) {
    var pose = false;
    // tout droit d'abord, puis a droite, puis a gauche — jamais le demi-tour, qui
    // repasserait sur la case d'ou l'on vient
    for (var essai = 0; essai < 3 && !pose; essai++) {
      var nd = (dir + [0, 2, 6][essai]) % 8;
      var d = djDelta(nd);
      var nx = x + d[0], ny = y + d[1];
      if (vus[nx + ',' + ny] || !djVilleMarchable(e, nx, ny)) continue;
      dir = nd; x = nx; y = ny;
      vus[x + ',' + y] = 1;
      route.push([x, y]);
      pose = true;
    }
    if (!pose) break;      // cul-de-sac : la route s'arrete la, l'aller-retour suffit
  }
  return route;
}

/**
 * UN PAS DE BADAUD — le long de SA route, et un tic sur trois.
 *
 * ILS SUIVENT L'HORLOGE DU VILLAGE, PLUS LE TOUR DU HEROS (2 octobre 2026). Ils
 * marchaient au tour, pour que les deux ecrans d'une partie a deux voient la meme place
 * bouger pareil. Mais le village n'a pas de battement — le tour n'y tombe que si l'on
 * marche —, donc des qu'on s'arretait pour lire, TOUT s'arretait : quatre Pokemon
 * immobiles au milieu d'une place, et c'est l'inverse de ce qu'on cherche. Un village ou
 * rien ne bouge quand on s'arrete est un decor.
 *
 * `e.villeTic` est donc l'horloge du lieu, poussee par l'ecran (`djVilleVie`, arcade) ou
 * par l'arbitre (`bin/duo.js`, salon) — jamais par les deux : la page du salon ne charge
 * pas `donjon-ecran.js`, c'est ce qui garantit qu'une seule horloge tourne.
 */
function djVilleBadauds(e) {
  var tour = e.villeTic || 0;
  (e.acteurs || []).forEach(function (a) {
    if (!a || !a.badaud) return;
    // UN HOTE TIENT UN POSTE : il ne deambule pas, c'est ce qui en fait un habitant du
    // LIEU et non du village.
    if (a.hote) return;
    /* IL VA DOUCEMENT, ET CHACUN SUR SON PIED : sans la phase, les quatre badauds de la
     * place avancent au meme tour, tous ensemble — un defile, pas une place. */
    if (((tour + (a.phase || 0)) % DJ_VILLE_PAS) !== 0) return;
    if (a.halte > 0) { a.halte--; return; }
    /* LE SOCIABLE N'A PAS DE ROUTE — il a des gens (`djVilleSocial`). Ce garde-la vivait
     * sur la meme ligne que `badaud`, donc il le rejetait avant meme d'arriver ici. */
    if (a.social) { djVilleSocial(e, a); return; }
    if (!a.route || a.route.length < 2) return;
    var i = (a.etape || 0) + (a.sens || 1);
    if (i < 0 || i >= a.route.length) {
      /* AU BOUT, ON SE RETOURNE ET ON SOUFFLE. Sans la halte, le badaud rebondit sur
       * l'extremite comme une bille — exactement ce qu'on venait de defaire. */
      a.sens = -(a.sens || 1);
      a.halte = DJ_VILLE_HALTE;
      return;
    }
    var c = a.route[i];
    if (!djVilleMarchable(e, c[0], c[1]) || djActeurEn(e, c[0], c[1])) {
      /* QUELQU'UN LUI BARRE LA ROUTE — le heros plante au milieu, le plus souvent. Il
       * attend deux fois, puis fait demi-tour : sans ca, un joueur qui se gare sur une
       * route immobilise son habitant pour le reste de la visite. */
      a.bloque = (a.bloque || 0) + 1;
      if (a.bloque >= 2) { a.sens = -(a.sens || 1); a.bloque = 0; }
      return;
    }
    a.bloque = 0;
    a.ax = a.x; a.ay = a.y; a.at = Date.now();
    a.dir = djLigne(c[0] - a.x, c[1] - a.y);
    a.x = c[0]; a.y = c[1];
    a.etape = i;
    /* ET S'IL TOMBE SUR UN BANC, IL S'Y ASSIED. C'est la seule chose au village qui donne
     * a une promenade une RAISON de s'arreter quelque part : sans elle, un banc n'est
     * qu'un motif de plus sur le sol. Le banc etait d'ailleurs invisible et inerte —
     * ramasse par `djVillePose` dans une variable que personne ne lisait. */
    if (e.bancs && e.bancs.has(a.x + ',' + a.y)) a.halte = DJ_VILLE_ASSIS;
  });
}

/**
 * QUI IL VA VOIR — le plus proche des habitants, SAUF celui qu'il vient de quitter.
 *
 * L'exclusion n'est pas un detail : sans elle, Racaillou fait l'aller-retour entre les
 * deux memes voisins et l'on voit une bille, pas un bavard. Mais s'il ne reste QUE
 * celui-la, on y retourne — un sociable immobile au milieu de la place serait pire que
 * deux habitants qui se reparlent.
 */
function djVilleCauseur(e, a) {
  var cherche = function (sauf) {
    var mieux = null, d0 = Infinity;
    (e.acteurs || []).forEach(function (q) {
      if (!q || q === a || (!q.badaud && !q.pnj)) return;
      if (sauf && q.espece === sauf) return;
      var d = Math.abs(q.x - a.x) + Math.abs(q.y - a.y);
      if (d < d0) { d0 = d; mieux = q; }
    });
    return mieux;
  };
  return cherche(a.cause) || cherche(null);
}

/**
 * UN PAS DE RACAILLOU — vers quelqu'un, jamais le long d'un trace.
 *
 * Arrive a cote de son interlocuteur, il s'arrete le temps d'une conversation
 * (`DJ_VILLE_CAUSE`), et sa phrase NOMME celui a qui il vient de parler : c'est ce qui
 * fait croire a une conversation qu'on n'a pas ecrite. Puis il repart vers un autre.
 *
 * ON NE CHERCHE PAS DE CHEMIN. Une place est ouverte ; un habitant qui contournerait une
 * maison en quatre coups calcules se lirait comme un calcul. Il pousse sur l'axe ou
 * l'ecart est le plus grand, prend l'autre axe quand c'est bouche, et change
 * d'interlocuteur quand les deux le sont.
 */
function djVilleSocial(e, a) {
  var cible = djVilleCauseur(e, a);
  if (!cible) { a.dit = DJ_VILLE_SOCIABLE.seul; return; }
  var sg = function (n) { return n > 0 ? 1 : (n < 0 ? -1 : 0); };
  var dx = cible.x - a.x, dy = cible.y - a.y;
  if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
    a.dir = djLigne(dx, dy);
    a.halte = DJ_VILLE_CAUSE;
    a.cause = cible.espece;
    a.dit = DJ_VILLE_SOCIABLE.cause.replace('%s', cible.nom || 'quelqu’un');
    return;
  }
  var essais = Math.abs(dx) >= Math.abs(dy)
    ? [[sg(dx), 0], [0, sg(dy)]]
    : [[0, sg(dy)], [sg(dx), 0]];
  for (var i = 0; i < essais.length; i++) {
    var ex = essais[i][0], ey = essais[i][1];
    if (!ex && !ey) continue;
    var nx = a.x + ex, ny = a.y + ey;
    if (!djVilleMarchable(e, nx, ny) || djActeurEn(e, nx, ny)) continue;
    a.ax = a.x; a.ay = a.y; a.at = Date.now();
    a.dir = djLigne(ex, ey);
    a.x = nx; a.y = ny;
    a.dit = DJ_VILLE_SOCIABLE.dit;
    return;
  }
  a.cause = cible.espece;      // bouche des deux cotes : il ira voir quelqu'un d'autre
}

/**
 * LE RITUEL DU MATIN. Tout le monde se range, Cornebre fait l'appel, on crie la devise, et
 * chacun part travailler. C'est la REPETITION qui est l'effet recherche : ce n'est pas une
 * scene, c'est une habitude — et une habitude est ce qui fait exister les journees.
 *
 * UNE FOIS PAR RETOUR DE DESCENTE, et seulement de JOUR : `sv.rituel` retient le compteur
 * de retours (`descentes`) auquel on l'a deja entendu. Sans ce garde-fou, il repartirait a
 * chaque fois qu'on passe la porte — et une habitude qu'on subit dix fois d'affilee cesse
 * d'etre une habitude, elle devient un peage.
 */
function djVilleRituel(e, sv) {
  if (!e || e.lieu !== 'guilde' || e.heure !== 'jour' || !sv) return false;
  var n = Math.max(0, Math.round(sv.descentes || 0));
  if (sv.rituel === n) return false;
  sv.rituel = n;
  /* ET ON L'ECRIT, pour la meme raison que l'heure : `sv.rituel` retient le retour auquel
   * on a deja entendu l'appel du matin, et il n'etait ecrit que par accident. On rechargeait
   * la page et l'appel rejouait — une habitude qu'on subit deux fois cesse d'etre une
   * habitude. */
  if (typeof djSauveEcrit === 'function') djSauveEcrit();
  if (typeof djBullePose !== 'function') return false;
  djBullePose(e, {
    id: 'rituel', nom: 'CORNÈBRE', num: (djFiche('chatot') || {}).n || 441,
    pages: [
      'Tout le monde en rang ! L’appel du matin !',
      'Un ! Ne fuis jamais ! Deux ! Travaille dur ! Trois ! Reste calme !',
      'Bien ! Au travail, les apprentis !',
    ],
  });
  return true;
}

/** CE QU'ON LIT EN ARRIVANT QUELQUE PART — le nom du lieu et le moment de la journee.
 *  Une ligne, et c'est elle qui dit qu'on a change d'endroit : sans elle, deux plans se
 *  ressemblent assez pour qu'on se demande si la porte a marche. */
function djVilleArrivee(e) {
  var quand = e.heure === 'nuit' ? ', la nuit'
    : e.heure === 'soir' ? ', le soir' : '';
  return (e.lieuNom || 'le bourg') + quand + '.';
}

/**
 * FRANCHIR UNE PORTE. On repose le lieu d'en face et l'on depose l'equipe sur la case
 * NOMMEE par la porte (`ou`) — jamais une case calculee : « au centre » mettrait tout le
 * monde dans la mare le jour ou l'on deplace un batiment.
 *
 * LA SAUVEGARDE SUIT, parce que `djVillePose` en a besoin pour savoir ce qui est ouvert et
 * quelle heure il est. Elle est gardee sur la partie depuis le premier jour du bourg
 * (`e.sauveVille`) : le salon n'a pas de `DJ_SAUVE`, et c'est ce qui fait marcher le
 * village en ligne.
 */
function djVilleVa(e, porte) {
  if (!e || !porte || !porte.vers) return false;
  var sv = e.sauveVille || null;
  if (typeof porte.ouvert === 'function' && !porte.ouvert(sv)) {
    djDit(e, 'Le chemin ne mène nulle part pour l’instant.', '');
    return false;
  }
  e.comptoir = null;
  djVillePose(e, sv, porte.vers, porte.ou || '');
  return true;
}

/**
 * DORMIR. Le seul geste qui fasse passer l'heure, et il n'a aucune autre consequence :
 * c'est un endroit ou l'on EST, pas une mecanique. Le village au matin n'est pas le
 * village du soir — qui est dehors, ce qu'il dit, la lumiere — et c'est tout ce qu'on
 * demande a une journee.
 */
function djVilleDort(e) {
  if (!e || !e.ville) return false;
  var sv = e.sauveVille || null;
  var apres = djVilleHeureSuivante(e.heure);
  if (sv) sv.heure = apres;
  e.heure = apres;
  /* ET ON L'ECRIT. L'heure vivait dans la sauvegarde EN MEMOIRE et n'etait ecrite que par
   * accident — au prochain achat, ou a la fin d'une descente. Dormir puis fermer la page,
   * et il faisait jour a nouveau : la seule chose qui fasse passer l'heure ne survivait
   * pas a la console qu'on referme. Meme accroche que `djSolde` et la tournee du
   * courrier — `djSauveEcrit` appartient a l'ecran, et le salon la pose aussi. */
  if (sv && typeof djSauveEcrit === 'function') djSauveEcrit();
  djVillePose(e, sv, e.lieu, '^');
  djDit(e, apres === 'jour' ? 'On a dormi jusqu’au matin.'
    : apres === 'soir' ? 'La journée passe. Le soir tombe.'
      : 'La nuit tombe sur le bourg.', 'bien');
  return true;
}

/**
 * ABORDER UN COMPTOIR — en marchant dedans, comme on reveille un dormeur. Il POSE l'etat
 * (`e.comptoir`) et ne dessine rien : c'est ce qui le fait marcher en ligne, l'ecran de
 * chacun ouvrant sa fenetre en lisant le bulletin.
 *
 * LA FENETRE APPARTIENT A CELUI QUI A MARCHE. A deux, l'autre continue de se promener :
 * le bourg n'est pas gele — on n'arrete pas le monde parce que quelqu'un fait ses
 * courses, et c'est la difference avec un dialogue d'histoire.
 */
/* ======================================================= LE COURRIER ===
 *
 * Bequipan tenait les missions. Le tableau de la guilde les tient depuis que la guilde
 * existe, et deux portes pour le meme service, c'est une porte de trop : il distribue
 * donc le COURRIER — ce que fait un Pokemon facteur.
 *
 * UNE LETTRE N'EST PAS UN TEXTE QU'ON INVENTE. Les anecdotes de `lib/courrier.json` sont
 * de vraies fiches : l'entree officielle d'un jeu NOMME, l'etymologie du nom, la
 * difference entre le male et la femelle, la taille au decimetre et le poids a
 * l'hectogramme. Elles sont relevees par `bin/courrier.js` sur Poképédia et le Pokedex
 * officiel, et pas un mot n'en est reecrit. C'est tout l'interet : ce qu'on apprend par
 * la poste est VRAI, et verifiable a la source.
 *
 * ELLE ARRIVE QUAND ON RENTRE — une par retour de descente, `sv.poste` retenant le
 * compte de retours de la derniere tournee. Le courrier est une raison de repasser a la
 * poste, pas un distributeur qu'on secoue : rouvrir la fenetre dix fois ne fait rien
 * venir. Et une lettre sur six porte un COLIS, parce qu'un cadeau qu'on attend n'est
 * plus un cadeau.
 *
 * LE TIRAGE VIENT DU COMPTE DE RETOURS, jamais de l'heure : les deux ecrans d'une partie
 * a deux doivent recevoir la meme lettre, du meme expediteur, avec le meme colis.
 */
var DJ_COURRIER = null;         // les fiches, servies par `/api/pmd/courrier`
var DJ_POSTE_BOITE = 12;        // la boite garde les douze dernieres lettres
var DJ_POSTE_COLIS = 6;         // une lettre sur six porte un colis
/* CE QUE PEUT CONTENIR UN COLIS : de quoi se depanner, jamais de quoi se passer de la
 * boutique. Un courrier qui rendrait Kecleon inutile ferait fermer un comptoir. */
var DJ_POSTE_DONS = ['oran', 'pecha', 'sitrus', 'reveil', 'lechi', 'griffe'];

function djCourrierPret() {
  return !!(DJ_COURRIER && Object.keys(DJ_COURRIER).length);
}

/** Les especes dont la poste sait quelque chose. */
function djCourrierClefs() {
  return djCourrierPret() ? Object.keys(DJ_COURRIER) : [];
}

/** La fiche d'une espece, ou `null` — une sauvegarde peut citer une espece retiree du
 *  relevé, et une lettre vide vaut mieux qu'une page blanche. */
function djLettreFiche(l) {
  return (l && DJ_COURRIER && DJ_COURRIER[l.e]) || null;
}

/**
 * TOUTES LES LETTRES QU'UNE ESPECE PEUT DONNER. Quatre sortes, et elles ne se ressemblent
 * pas : trois entrees de Pokedex (chacune de son jeu), l'etymologie du nom, la difference
 * male/femelle quand il y en a une, et la fiche chiffree. Une espece en rend donc cinq ou
 * six — soixante-dix especes font plus de quatre cents lettres, qu'on ne reverra jamais
 * deux fois.
 */
function djLettresDe(id) {
  var f = DJ_COURRIER && DJ_COURRIER[id];
  if (!f) return [];
  var l = [];
  (f.d || []).forEach(function (x, j) { l.push({ e: id, k: 'dex', j: j }); });
  if (f.e) l.push({ e: id, k: 'ety', j: 0 });
  if (f.s) l.push({ e: id, k: 'sexe', j: 0 });
  l.push({ e: id, k: 'fiche', j: 0 });
  return l;
}

/** L'identite d'une lettre. Elle sert a ne pas livrer deux fois la meme. */
function djLettreCle(l) { return l ? l.e + ':' + l.k + ':' + l.j : ''; }

/** La boite aux lettres de la sauvegarde, creee a la demande : une partie d'avant la
 *  poste n'a pas le champ. */
function djCourrierBoite(sv) {
  if (!sv) return [];
  if (!Array.isArray(sv.lettres)) sv.lettres = [];
  return sv.lettres;
}

/** Combien de lettres pas encore ouvertes — le chiffre sur le bouton de la poste. */
function djCourrierNeufs(sv) {
  return djCourrierBoite(sv).filter(function (l) { return !l.lu; }).length;
}

/**
 * LA TOURNEE. Appelee en arrivant au bourg, elle ne depose quelque chose que si l'on a
 * descendu depuis la derniere fois. Deux lettres au tout premier passage : une boite
 * vide le jour ou l'on decouvre la poste ne donne aucune raison d'y revenir.
 */
function djCourrierTournee(sv) {
  if (!sv || !djCourrierPret()) return 0;
  var n = Math.max(0, Math.round(sv.descentes || 0));
  if (sv.poste === n) return 0;
  var premier = (typeof sv.poste !== 'number' || sv.poste < 0);
  sv.poste = n;
  var boite = djCourrierBoite(sv);
  var vus = {};
  boite.forEach(function (l) { vus[djLettreCle(l)] = 1; });
  var pool = [];
  var clefs = djCourrierClefs();
  clefs.forEach(function (id) {
    djLettresDe(id).forEach(function (l) { if (!vus[djLettreCle(l)]) pool.push(l); });
  });
  if (!pool.length) return 0;
  var alea = djGraine(n * 104173 + 7);
  var combien = premier ? 2 : 1, mis = 0;
  for (var i = 0; i < combien && pool.length; i++) {
    var l = pool.splice(Math.floor(alea() * pool.length), 1)[0];
    l.lu = 0;
    /* ET QUELQU'UN L'A ECRITE. Un expediteur tire au sort parmi les memes especes —
     * jamais celle dont la lettre parle : « Pikachu vous ecrit au sujet de Pikachu » se
     * lit comme un bug, meme quand c'en est un de notre part. */
    for (var t = 0; t < 8; t++) {
      l.de = clefs[Math.floor(alea() * clefs.length)];
      if (l.de !== l.e) break;
    }
    if (Math.floor(alea() * DJ_POSTE_COLIS) === 0) {
      l.don = DJ_POSTE_DONS[Math.floor(alea() * DJ_POSTE_DONS.length)];
    }
    boite.unshift(l);
    mis++;
  }
  while (boite.length > DJ_POSTE_BOITE) boite.pop();
  /* ET ON L'ECRIT TOUT DE SUITE. Sans ca, recharger la page relivrait la meme tournee
   * (le tirage vient du compte de retours, il est stable) mais perdrait `lu` et `pris` :
   * un colis deja pris redeviendrait a prendre, autant de fois qu'on recharge. Meme
   * accroche que `djSolde` — `djSauveEcrit` appartient a l'ecran, et le salon la pose
   * aussi (`poseSauve`), donc les deux cotes gardent la tournee. */
  if (mis && typeof djSauveEcrit === 'function') djSauveEcrit();
  return mis;
}

/** 0.4 → « 0,4 ». Une taille en metres s'ecrit avec une virgule, et c'est le genre de
 *  detail qui fait lire « vraie fiche » ou « donnee brute ». */
function djVirgule(x) {
  return String(Math.round(Number(x) * 10) / 10).replace('.', ',');
}

function djLettreNom(l) {
  var f = djLettreFiche(l);
  return (f && f.m) || (l && l.e) || '';
}

/** Qui l'a ecrite, en clair. */
function djLettreDe(l) {
  var f = DJ_COURRIER && DJ_COURRIER[l && l.de];
  return (f && f.m) || 'Un correspondant';
}

/** LE SUJET — ce qu'on lit dans la boite sans ouvrir l'enveloppe. */
function djLettreSujet(l) {
  if (!l) return '';
  var n = djLettreNom(l);
  return l.k === 'ety' ? 'D’où vient le nom de ' + n
    : l.k === 'sexe' ? n + ' : mâle ou femelle ?'
      : l.k === 'fiche' ? 'La fiche de ' + n
        : 'À propos de ' + n;
}

/** CE QU'ELLE DIT. Pas un mot de nous, sauf la mise en phrase de la fiche chiffree. */
function djLettreTexte(l) {
  var f = djLettreFiche(l);
  if (!f || !l) return '';
  if (l.k === 'ety') return f.e || '';
  if (l.k === 'sexe') return f.s || '';
  if (l.k === 'fiche') {
    return f.m + ', n° ' + f.n + (f.g ? ' — ' + f.g : '') + '. '
      + djVirgule(f.t) + ' m pour ' + djVirgule(f.p) + ' kg. '
      + 'Taux de capture ' + f.c + ', ' + f.o + ' cycles d’éclosion.';
  }
  var d = (f.d || [])[l.j || 0];
  return d ? d[1] : '';
}

/** D'OU ELLE LE TIENT. Une anecdote sans source est une rumeur — et celles-la ont une
 *  source, c'est leur seul interet par rapport a du texte qu'on aurait ecrit. */
function djLettreSource(l) {
  var f = djLettreFiche(l);
  if (!f || !l) return '';
  if (l.k === 'dex') {
    var d = (f.d || [])[l.j || 0];
    return d ? 'Pokédex · ' + d[0] : '';
  }
  if (l.k === 'ety') return 'Bureau des noms de la guilde';
  if (l.k === 'sexe') return 'Carnet d’observation';
  return 'Pokédex n° ' + f.n;
}

/** OUVRIR UNE LETTRE. Rien de plus : elle cesse d'etre neuve. */
function djLettreOuvre(sv, i) {
  var b = djCourrierBoite(sv);
  if (!b[i] || b[i].lu) return false;
  b[i].lu = 1;
  return true;
}

/**
 * PRENDRE LE COLIS. Il va au DEPOT et non dans le sac : on est au bourg, le sac est
 * celui de la descente, et un cadeau pose dans un sac qu'on videra avant de partir est un
 * cadeau perdu. Le depot plein, on le dit — le colis reste dans la lettre.
 */
function djColisPrend(sv, i) {
  var b = djCourrierBoite(sv);
  var l = b[i];
  if (!l || !l.don || l.pris) return { ok: false, dit: '' };
  var st = djHubStock(sv);
  if (st.length >= DJ_STOCK_CASES) {
    return { ok: false, dit: 'Le dépôt est plein — faites une place chez Kangaskhan.' };
  }
  var o = djObjetNeuf(l.don, djGraine(i * 7919 + 3));
  st.push(o);
  l.pris = 1;
  return { ok: true, dit: djObjetNom(o) + ' rejoint le dépôt.' };
}

/**
 * CE QU'UN TENANCIER DIT AUJOURD'HUI. Une boutique n'est pas un panneau : elle repond a
 * CE QU'ON APPORTE. Kecleon voit le sac plein, Kangaskhan sait qu'on ne lui a jamais rien
 * confie, la poste n'a rien a donner la nuit — et le maitre de guilde regarde le palier.
 *
 * Trois lignes par tenancier au plus : ce qui change doit se remarquer, et dix variantes
 * qu'on lit une fois chacune ne se remarquent pas.
 */
function djVilleDit(e, p) {
  var sv = (e && e.sauveVille) || null;
  var nuit = e && e.heure === 'nuit';
  /* LES DEUX BRANCHES « NUIT » DU BAZAR ET DE LA POSTE ONT DISPARU D'ICI, et c'est le
   * point : elles disaient « l'etal est rangé » et « la tournee est finie », puis le
   * comptoir s'ouvrait et l'on achetait quand meme. Ces deux-la FERMENT maintenant pour de
   * bon — `djVilleTenancierLa` ne pose plus leur tenancier la nuit —, donc il n'y a plus
   * personne a faire parler : annoncer une fermeture et servir quand meme etait la pire
   * des deux reponses. */
  if (p.pnj === 'boutique') {
    if (sv && (sv.sac || []).length >= (typeof DJ_SAC_CASES === 'number' ? DJ_SAC_CASES : 8)) {
      return 'Votre sac déborde ! Videz-le chez Kangaskhan avant de descendre.';
    }
    if (sv && djHubArgent(sv) < 100) return 'Pas grand-chose en poche ? Je fais crédit à personne.';
    return p.dit;
  }
  if (p.pnj === 'stock') {
    // ET CELUI-LA RESTE LA NUIT : un depot est un coffre, pas un commerce. Il le dit.
    if (nuit) return 'Le dépôt ne ferme jamais. Posez, reprenez, à n’importe quelle heure.';
    if (sv && !(sv.stock || []).length) return 'Vous ne m’avez encore rien confié. Ça viendra.';
    if (sv && (sv.stock || []).length) {
      return 'J’ai ' + sv.stock.length + ' chose(s) à vous. Tout est là, rien n’a bougé.';
    }
    return p.dit;
  }
  if (p.pnj === 'courrier') {
    /* IL DIT CE QU'IL A, et c'est la seule chose qu'on veut savoir en marchant vers lui.
     * « Du courrier pour vous ! » sur une boite vide est un mensonge, et on l'ouvre pour
     * rien. */
    var neufs = sv ? djCourrierNeufs(sv) : 0;
    if (neufs) return neufs + ' lettre(s) qui n’attendent que vous !';
    if (sv && djCourrierBoite(sv).length) return 'Rien de neuf. Mais relisez donc.';
    return p.dit;
  }
  if (p.pnj === 'depart') {
    /* ET LE MAITRE RESTE LA NUIT, parce que c'est par lui qu'on part : une nuit ou l'on ne
     * pourrait plus descendre serait une nuit ou l'on n'a rien a faire — on dormirait pour
     * la passer, ce qui n'est pas un choix. */
    if (nuit) return 'La guilde dort… mais un donjon, ça n’attend pas. On y va ?';
    if (sv && sv.palier > 1) return 'Déjà ' + sv.palier + ' donjons ouverts. On y retourne ?';
    return p.dit;
  }
  return p.dit;
}

function djVilleAborde(e, a, p) {
  /* UN BADAUD N'A PAS DE `pnj` — il n'a que `badaud`. Ce garde-la les rejetait donc
   * TOUS, avant meme d'atteindre leur bloc trois lignes plus bas : on marchait dans un
   * habitant, il ne disait rien, et les quatre Pokemon cense faire « 80 % de la vie du
   * village » etaient muets depuis qu'ils existent. */
  if (!e || !a || !p || (!p.pnj && !p.badaud)) return false;
  /* UN BADAUD N'OUVRE PAS DE COMPTOIR. Il n'a rien a vendre : il dit sa phrase et l'on
   * passe son chemin. C'est la moitie de ce qui fait un village — des gens a qui l'on
   * parle pour rien. */
  if (p.badaud) {
    if (typeof djBullePose === 'function') {
      djBullePose(e, { id: 'badaud:' + p.espece, nom: p.nom, num: p.num, forme: p.forme,
        pages: [p.dit || '…'] });
    }
    return true;
  }
  if (!p.pnj) return false;
  e.comptoir = { quoi: p.pnj, joueur: a.joueur || 1, nom: p.nom, num: p.num, t0: Date.now() };
  // IL PARLE. La bulle est deja la, elle sait poser un portrait et un nom : un comptoir
  // qui s'ouvre en silence serait le seul endroit du jeu ou personne ne dit bonjour.
  if (typeof djBullePose === 'function') {
    djBullePose(e, { id: 'bourg:' + p.pnj, nom: p.nom, num: p.num, forme: p.forme,
      pages: [djVilleDit(e, p)] });
  }
  return true;
}

/** Refermer le comptoir. C'est un geste comme un autre — donc il passe par l'arbitre en
 *  ligne, sinon la fenetre resterait ouverte chez l'autre. */
function djVilleQuitte(e, joueur) {
  if (!e || !e.comptoir) return false;
  if (joueur !== undefined && joueur !== null && +joueur !== +e.comptoir.joueur) return false;
  e.comptoir = null;
  return true;
}

/**
 * LES DONJONS OUVERTS. Un par palier atteint, et le palier courant au bout — c'est lui
 * qu'on n'a pas encore boucle. On peut donc REDESCENDRE dans un donjon deja fait : c'est
 * ce que Donjon Mystere a toujours permis, et c'est la seule facon de se refaire une
 * equipe ou un sac sans buter sur le palier d'apres.
 *
 * Le nom vient du biome, et il est fixe : « Forêt de Jade », pas « donjon 1 ». On y
 * retourne parce qu'on s'en souvient.
 */
var DJ_BOURG_NOMS = {
  foret: 'Forêt de Jade', prairie: 'Plaines de Vertu', marais: 'Marais de Vastaquatre',
  grotte: 'Mont Sélénite', lac: 'Grotte Azurée', ruines: 'Ruines d’Alpha',
  congere: 'Antre Glacial', centrale: 'Centrale Abandonnée', volcan: 'Mont Braise',
  pilier: 'Pilier Céleste',
};

function djDonjonNom(palier) {
  var b = (typeof djBiome === 'function') ? djBiome(palier) : 'grotte';
  var n = DJ_BOURG_NOMS[b] || 'Donjon';
  /* LE TOUR DE ROUE SE DIT. Dix donjons, puis la roue recommence : au palier 11 on
   * retourne dans la foret, et deux lignes identiques dans la liste ne se distingueraient
   * pas. « Forêt de Jade II » dit a la fois ou l'on va et qu'on y est deja alle. */
  var tour = Math.floor((Math.max(1, Math.round(palier || 1)) - 1) / 10);
  return tour ? n + ' ' + ['', 'II', 'III', 'IV', 'V', 'VI'][Math.min(5, tour)] : n;
}

function djDonjonsOuverts(sv) {
  var haut = Math.max(1, Math.round((sv && sv.palier) || 1));
  var l = [];
  for (var p = 1; p <= haut; p++) {
    l.push({ palier: p, biome: djBiome(p), nom: djDonjonNom(p),
      profond: djProfondeur(p), long: djLongueur(p), neuf: p === haut });
  }
  // LE DERNIER EN TETE : c'est celui qu'on vient ouvrir, et la liste s'allonge a chaque
  // descente — a trente paliers, le donjon du jour serait en bas d'un rouleau.
  return l.reverse();
}

/* ================================================ LA DEFAITE QUI COUTE ===
 *
 * Tomber, ca coute : l'ARGENT PORTE et le SAC ENTIER. Ce qui dort au stockage du hub est
 * intact, et c'est toute la manoeuvre a apprendre — la meme que dans le vrai jeu : on ne
 * descend pas avec tout ce qu'on possede. Il n'y a NI lettre de detresse NI ami qui vient
 * chercher nos affaires : c'est du multi asynchrone, et on n'en a pas.
 *
 * DEUX FONCTIONS ET NON UNE, parce qu'elles ne parlent pas a la meme chose :
 *  - `djPerte(e)` dresse la FACTURE sur la partie. Elle ne touche a rien, ne lit aucun
 *    global, et c'est pour ca qu'elle vaut aussi en ligne : le salon n'a pas de
 *    sauvegarde, mais il a une equipe, un sac et une ardoise, donc il sait dire ce que la
 *    chute a coute. La facture voyage dans `e.gains` (`lib/duo.js`) et l'ecran de l'ami
 *    la lit comme l'arcade.
 *  - `djPerteEncaisse(sv)` l'ENCAISSE sur la sauvegarde, et reste une regle a qui l'on
 *    PASSE la sauvegarde — comme les gestes du hub, et pour la meme raison : ca se
 *    verifie sur un objet nu, sans faux DOM.
 *
 * CE QU'ELLE NE TOUCHE PAS, et il faut le dire parce que c'est une tentation : les
 * NIVEAUX. Une descente perdue n'ecrit deja rien dans `DJ_SAUVE.equipe`, donc l'equipe
 * ressort au niveau ou la derniere descente BOUCLEE l'avait laissee — rien n'est rembobine,
 * et rien n'est credite non plus. Le palier n'avance pas, il n'a jamais avance.
 */

/** LA FACTURE. Poste par poste, parce qu'une punition qu'on ne lit pas n'en est pas une :
 *  l'argent porte, chaque objet du sac, chaque objet TENU (il etait dans la descente, il
 *  part avec son porteur). Un identifiant que le catalogue ne connait plus est saute —
 *  le sac voyage en JSON et un vieux bulletin peut porter un nom qu'on ne sert plus. */
function djPerte(e) {
  var p = { argent: Math.max(0, Math.round((e && e.argent) || 0)), sac: [], tenus: [] };
  ((e && e.sac) || []).forEach(function (o) {
    if (djObjet(o)) p.sac.push({ t: o.t, nom: djObjetNom(o) });
  });
  djEquipe(e).forEach(function (a) {
    if (a && a.tenu && djObjet(a.tenu)) {
      p.tenus.push({ qui: a.nom, t: a.tenu.t, nom: djObjetNom(a.tenu) });
    }
  });
  return p;
}

/** L'ENCAISSER : le sac a zero, l'ardoise a zero, `sv.stock` PAS TOUCHE. Elle rend ce
 *  qu'elle a pris — c'est ce qui permet au banc de verifier qu'elle a bien pris. */
function djPerteEncaisse(sv) {
  if (!sv) return null;
  var pris = { argent: djHubArgent(sv), sac: djHubSac(sv).length };
  sv.sac = [];
  sv.argent = 0;
  return pris;
}

/**
 * SOLDER UNE DESCENTE. Gagnee, elle ecrit tout d'un coup : les niveaux pris par les deux
 * heros, les recrues de la descente, le sac, l'argent et le palier suivant. Perdue, elle
 * n'ecrit AUCUN acquis — ni niveau, ni recrue, ni palier — mais elle ENCAISSE le prix de
 * la chute (objectif 10) : le sac et l'ardoise tombent a zero, le stockage reste. C'est la
 * seule chose qu'une defaite ecrit, et elle l'ecrit sur le DISQUE : sans
 * `djSauveEcrit`, on rechargeait la page et le sac perdu etait revenu.
 * Un seul passage : `solde` garde contre le boss abattu deux fois
 * par la meme volee et contre l'equipe qui tombe apres lui.
 */
function djSolde(e, gagne) {
  if (!e || e.solde) return null;
  e.solde = gagne ? 'gagne' : 'perdu';
  e.gains = { niveaux: [], recrues: [], palier: 0, missions: [] };
  /* LA FACTURE SE DRESSE AVANT TOUTE LECTURE DE LA SAUVEGARDE, et c'est la seule facon
   * qu'elle arrive aussi chez l'ami : les trois `return` qui suivent sont justement ceux
   * que prend le salon quand il n'a pas de sauvegarde branchee. Ecrite plus bas, la punition
   * n'aurait existe qu'en solo. */
  if (!gagne) e.gains.perte = djPerte(e);
  /* LES MISSIONS REMPLIES SE DRESSENT ICI, pour la meme raison que la facture juste
   * au-dessus : au-dessus des trois `return` que prend le salon. Perdue, la descente ne
   * paie rien — la liste reste vide, et c'est justement ce qu'on veut dire. */
  else e.gains.missions = djMissionsFaites(e);
  /* LA SAUVEGARDE APPARTIENT A L'ECRAN. `DJ_SAUVE` et `DJ_CHOIX` sont
   * declares dans `donjon-ecran.js` : en ligne, il n'y a ni ecran ni sauvegarde, et
   * lire ces globals levait `ReferenceError: DJ_SAUVE is not defined` a l'instant
   * precis ou l'equipe tombait. Le dernier bulletin — le coup fatal, le « K.O. »,
   * la ligne du journal — ne partait donc JAMAIS : l'ecran de fin surgissait sur
   * l'avant-dernier tour, sans qu'on ait vu ce qui nous avait tues.
   * Le `typeof` d'abord : il est le seul a ne pas jeter sur un nom inconnu. */
  if (typeof DJ_SAUVE === 'undefined' || !DJ_SAUVE) return e.gains;
  /* IL Y AVAIT UN TEST DE MODE ICI (`DJ_MODE !== 'crawler'`), et il faisait qu'une
   * descente d'histoire ne gardait RIEN — ni niveaux, ni recrues, ni argent, ni sac. Le
   * mode a disparu le 5 octobre 2026 avec la cartouche qui le portait, et la question
   * laissee ouverte dans `docs/histoire/README.md` (« l'histoire doit-elle faire monter
   * l'equipe ? ») se repond d'elle-meme : il n'y a qu'un jeu, donc qu'une progression.
   * Les quatre vrais jeux disent la meme chose — c'est dans l'histoire qu'on prend ses
   * premiers niveaux, le tableau des missions ne servant qu'a monter ENTRE deux
   * chapitres (point 9 des vingt-neuf). */
  /* LA DESCENTE EST FINIE, LE REPERE AUSSI — gagnee ou perdue. C'est ce qui l'empeche
   * d'etre une seconde vie : mourir au vingtieme etage ne renvoie pas au quinzieme, ca
   * renvoie au bourg, les mains vides. Le repere sert a FERMER LA CONSOLE, pas a
   * recommencer. */
  DJ_SAUVE.repere = null;
  /* PERDU : rien de ce qu'on a gagne, mais la note a payer. Le stockage n'est pas
   * touche — `djPerteEncaisse` ne connait que `sac` et `argent`. */
  if (!gagne) {
    djPerteEncaisse(DJ_SAUVE);
    /* UNE DESCENTE RATEE EST UN RETOUR, et le tableau des missions se renouvelle a chaque
     * retour (objectif 8). C'est la raison d'etre de ce compteur-la : `finis` ne monte que
     * sur une descente gagnee, donc tomber trois fois de suite rendait trois fois le meme
     * tableau. Les missions PRISES, elles, ne bougent pas — elles survivent a une descente
     * ratee, c'est la feuille d'objectifs qui le demande. */
    DJ_SAUVE.descentes = djMissionDescentes(DJ_SAUVE) + 1;
    if (typeof djSauveEcrit === 'function') djSauveEcrit();
    return e.gains;
  }
  var eq = DJ_SAUVE.equipe;
  djEquipe(e).forEach(function (a) {
    var av = eq[a.espece];
    // LA COULEUR SE GARDE MEME QUAND LE NIVEAU NE MONTE PAS : on ne repasse pas un
    // chromatique en Pokemon ordinaire parce qu'on en possedait deja un plus haut.
    if (a.shiny && av) av.s = 1;
    /* UN POKEMON RETROUVE NE REJOINT PAS L'EQUIPE PAR DEFAUT (objectif 8) : il nous a
     * suivis jusqu'a la sortie, ce n'est pas la meme chose que devenir jouable. Une
     * mission « retrouver » sur deux le rend recrutable, et c'est `djPerdu` qui l'ecrit
     * sur lui — cette boucle-la n'a pas la mission sous la main. */
    if (a.perdu && !a.garde) return;
    /* L'EXPERIENCE SE GARDE MEME QUAND LE NIVEAU N'A PAS BOUGE, et c'est un trou qu'on
     * ne voyait pas : la condition etait `av.n >= a.niveau`, donc une descente entiere
     * bouclee SANS passer de niveau n'ecrivait RIEN — ni le niveau (le meme), ni les
     * deux cents points d'experience gagnes en chemin. Plus on monte, plus les paliers
     * sont longs (`djSeuil` est en puissance 1,55) et plus ce cas devient le cas
     * ORDINAIRE : au niveau 30 on peut boucler deux donjons sans voir le compteur
     * changer, et l'on repartait a chaque fois de l'experience d'avant.
     *
     * On n'ecrase donc que ce qui est MOINS AVANCE : un niveau plus haut gagne, et a
     * niveau egal c'est l'experience qui tranche. Un Pokemon repris plus bas (on peut
     * redescendre un vieux donjon depuis le bourg) ne redescend jamais. */
    if (av && (av.n > a.niveau
      || (av.n === a.niveau && (av.xp || 0) >= (a.xp || 0)))) return;
    var monte = !av || a.niveau > av.n;
    /* ET LE REPERTOIRE AVEC. C'est la seule decision durable du jeu de combat — l'ordre
     * choisi, les cases coupees, et la reponse a « laquelle oublier ? » — et elle etait
     * effacee par l'ecran de fin : `djMovesDe` refabriquait les quatre attaques du
     * tableau d'apprentissage au depart suivant. */
    eq[a.espece] = { n: a.niveau, xp: a.xp || 0, s: (a.shiny || (av && av.s)) ? 1 : 0,
      m: djMovesGarde(a) };
    /* LE DORMEUR REVEILLE S'INSCRIT ICI, et pas ailleurs : c'est le seul moment ou l'on
     * sait que le donjon est boucle. Il est annonce comme une RECRUE et non comme un
     * niveau pris — « rejoint l'équipe » et « niv. 12 → 14 » ne se lisent pas pareil, et
     * c'est la ligne qu'on cherche sur la carte de fin. */
    if (a.recrue) e.gains.recrues.push({ i: a.espece, nom: a.nom, n: a.niveau, neuf: !av });
    // LA CARTE DE FIN NE LISTE QUE CE QUI A MONTE : une ligne « niv. 14 → 14 » pour dire
    // qu'on a garde son experience serait du bruit sur l'ecran qu'on lit le plus.
    else if (monte) {
      e.gains.niveaux.push({ i: a.espece, nom: a.nom, n: a.niveau, avant: av ? av.n : 0 });
    }
  });
  /* LE SAC SE GARDE QUAND ON BOUCLE — et il est VIDE quand on tombe, `djPerteEncaisse`
   * s'en etant charge dans la branche du dessus. Jusqu'a l'objectif 10 cette ligne n'etait
   * simplement pas atteinte sur une descente perdue, ce qui laissait `DJ_SAUVE.sac` tel
   * que la derniere descente GAGNEE l'avait laisse : on ne perdait donc que ce qu'on avait
   * ramasse, et pas le sac avec lequel on etait descendu. */
  DJ_SAUVE.sac = (e.sac || []).slice(0, DJ_SAC_CASES);
  // L'ARGENT SUIT LE SAC : garde en bouclant, perdu en tombant. Ce qui reste du
  // (`o.du`) ne part pas avec — on ne rentre pas chez soi avec la marchandise volee.
  // `o.m` PART AVEC `o.du` : la marque d'un objet de mission n'a plus rien a dire une fois
  // la mission payee, et un identifiant qui traine dans la sauvegarde se relit un jour.
  DJ_SAUVE.sac.forEach(function (o) { delete o.du; delete o.m; });
  DJ_SAUVE.argent = Math.max(0, Math.round(e.argent || 0));
  /* ON EST PAYE AU RETOUR (objectif 8), et APRES l'argent porte : la prime s'ajoute a ce
   * qu'on rapporte, elle ne le remplace pas. Elle retire du meme coup la mission du
   * carnet — payee deux fois, ce serait une machine a sous. `e.gains.argent` est donc lu
   * ensuite : c'est le total qu'on lira sur la carte de fin. */
  djMissionsPaie(DJ_SAUVE, e.gains.missions);
  e.gains.argent = DJ_SAUVE.argent;
  /* LE PALIER N'AVANCE QUE SUR LA FRONTIERE. Depuis qu'on choisit son donjon au bourg,
   * on peut redescendre dans un donjon deja boucle — pour se refaire une equipe, un sac,
   * ou simplement parce qu'on l'aimait bien. Sans ce test, finir la Forêt de Jade au
   * palier 7 aurait pousse la sauvegarde au palier 8 : on debloquerait la suite en
   * rejouant le plus facile. */
  /* LA DESCENTE D'UN CHAPITRE POUSSE LE PALIER COMME LES AUTRES, et c'est la consequence
   * directe du jeu unique : un seul fichier, une seule progression. Elle a ete gardee a
   * part pendant une matinee — le temps d'un mode `histoire` — et c'etait deja l'erreur
   * en petit : on aurait debloque la suite d'un mode en jouant l'autre. Dans les vrais
   * jeux, les donjons de l'histoire SONT la progression. */
  if ((e.palier || 1) >= DJ_SAUVE.palier) DJ_SAUVE.palier = Math.min(60, DJ_SAUVE.palier + 1);
  DJ_SAUVE.finis++;
  /* LE PAS DU CHAPITRE EST FRANCHI ICI, et seulement sur une descente GAGNEE : echouer ne
   * fait pas reculer l'histoire (point 8), mais ne la fait pas avancer non plus — on perd
   * l'argent et le sac, on rentre au village, le chapitre reste au meme pas. C'est le seul
   * endroit du code qui sache qu'un donjon de chapitre est bel et bien fini, et il vaut
   * pour les DEUX cartouches : `djSolde` tourne aussi dans le salon, qui a sa sauvegarde
   * branchee (`poseSauve`). */
  if (e.histoire && typeof djHistoireAvance === 'function') djHistoireAvance(DJ_SAUVE);
  DJ_SAUVE.descentes = djMissionDescentes(DJ_SAUVE) + 1;
  // Les deux derniers noms de l'ecran, gardes comme les autres : la regle « aucun
  // global de l'ecran ne se lit sans `typeof` » doit valoir a la LIGNE pres, sinon elle
  // ne se controle pas a la machine (`test/duo.js`).
  /* LES TROIS CHOIX, et le troisieme meme si personne ne l'a joue : c'est tout l'interet
   * de le retenir — la place est prete quand quelqu'un arrive. */
  if (typeof DJ_CHOIX !== 'undefined') {
    DJ_SAUVE.choix = { 1: DJ_CHOIX[1], 2: DJ_CHOIX[2], 3: DJ_CHOIX[3] || DJ_TROIS };
  }
  e.gains.palier = DJ_SAUVE.palier;
  if (typeof djSauveEcrit === 'function') djSauveEcrit();
  return e.gains;
}

/* ====================================================== LE SAC ET LES OBJETS ===
 *
 * Huit cases, partagees par l'equipe. Pas seize ni quarante-huit comme dans Explorers :
 * un sac qu'on ne lit plus est un sac qu'on n'ouvre plus, et l'ecran fait la moitie
 * d'une DS. Quatre familles, vingt-deux objets — au-dela, c'est un menu.
 *
 * PLUS AUCUN ABSENT. Deux objets tenus ont ete ecrits ici sans etre distribues, faute
 * d'une mecanique a laquelle s'accrocher — les LUNETTES (« ne rate plus jamais »)
 * attendaient qu'un rate existe, la PIECE PORTE-BONHEUR qu'il y ait de l'argent a
 * ramasser. La precision (objectif 12) et la boutique (objectif 3) les ont fait entrer
 * le meme jour. La regle qui les tenait dehors vaut pour la suite : un objet qu'on
 * equipe et qui ne fait RIEN est pire que pas d'objet du tout.
 *
 * LE SEIZIEME EST LE PREMIER QUI RENDE DES PP. Rien n'en rendait : les PP d'une descente
 * etaient le stock du depart, et le seul amortisseur l'attaque normale. La BAIE LECHI
 * est donc entree RARE — un jeton sur dix-huit, comme un orbe — parce que l'attaque
 * normale doit rester le vrai fond de sac : une baie a PP qu'on a toujours en poche
 * rendrait le budget de PP decoratif, et c'est ce budget qui fait choisir ses coups.
 *
 * LES TROIS DERNIERS BRANCHENT CHACUN UNE MECANIQUE QUI EXISTAIT DEJA, et c'est la seule
 * facon d'ajouter un objet sans ajouter une regle : la GRIFFE RASOIR double la chance de
 * critique (`djCritChance`, douze pour cent qui en font vingt-quatre), la PETRIGRAINE
 * pose une paralysie a coup sur sur la case d'en face (`djStatutPose`, le meme geste que
 * l'Explograine), et la REANIGRAINE releve le heros qui tombe (`djReanime`) — le seul
 * objet du jeu qui parte sans qu'on le choisisse. Au passage, la Graine Bombe a repris
 * son nom de chez eux : EXPLOGRAINE. Son identifiant, lui, ne bouge pas — il est ecrit
 * dans les sauvegardes.
 *
 * LES TROIS ORBES NEUFS SUIVENT LA MEME DISCIPLINE, et ils tiennent a la convention de
 * salle rendue a part (`djOrbeDans`) : le BULDIZORBE repousse les ennemis contre les
 * murs — c'est l'orbe de repli, il ne blesse personne —, l'ORBE DE PANIQUE pose la
 * confusion a coup sur, et l'ORBE DE DEMINAGE marque les pieges de la salle comme VUS,
 * ce qui les desamorce : `djDeclenche` sortait deja sur `p.vu === 2`, l'orbe ne fait que
 * le faire d'un coup. Celui-la garde son nom de chez eux, les trois premiers le leur.
 */
var DJ_SAC_CASES = 8;

var DJ_OBJETS = {
  // LES BAIES : on se soigne, on se guerit.
  oran: { f: 'baie', nom: 'Baie Oran', col: '#6fbf5a', d: 'rend 30 % des PV' },
  sitrus: { f: 'baie', nom: 'Baie Sitrus', col: '#3f9a34', d: 'rend 60 % des PV' },
  pecha: { f: 'baie', nom: 'Baie Pecha', col: '#e88ab5', d: 'réveille et guérit' },
  // la seule qui rende des PP, et la seule baie qui se paie comme un orbe.
  lechi: { f: 'baie', nom: 'Baie Léchi', col: '#d94f6a', d: 'rend 10 PP à l’attaque la plus vide' },
  // LES GRAINES : un effet, tout de suite, sur celui qui croque ou sur ce qu'il vise.
  // EXPLOGRAINE, son nom de chez eux : c'est la Blast Seed, elle l'a toujours ete, et
  // « Graine Bombe » etait une traduction de plus pour un objet qui en avait deja une.
  // L'identifiant ne bouge PAS (`bombe`) : il est ecrit dans les sauvegardes.
  bombe: { f: 'graine', nom: 'Explograine', col: '#d0603a', d: 'frappe la case d’en face' },
  petri: { f: 'graine', nom: 'Pétrigraine', col: '#8a98a8', d: 'paralyse la case d’en face' },
  reani: { f: 'graine', nom: 'Réanigraine', col: '#2fd0b0', d: 'relève celui qui tombe' },
  reveil: { f: 'graine', nom: 'Graine Réveil', col: '#e0c24a', d: 'réveille l’équipe' },
  vol: { f: 'graine', nom: 'Graine de Vol', col: '#7fc7e8', d: 'l’équipe rejoint l’escalier' },
  // LES ORBES : un effet de SALLE, et c'est pour ca qu'ils sont rares.
  osommeil: { f: 'orbe', nom: 'Orbe de Sommeil', col: '#8a7ad6', d: 'endort la salle' },
  orappel: { f: 'orbe', nom: 'Orbe de Rappel', col: '#bc8cff', d: 'rappelle l’équipe à soi' },
  ovision: { f: 'orbe', nom: 'Orbe de Vision', col: '#d9d2b0', d: 'révèle l’étage' },
  // LE BULDIZORBE GARDE SON NOM DE CHEZ EUX, les trois premiers le leur : on ne renomme
  // pas trois orbes pour l'harmonie d'une liste que personne ne lit en entier.
  obuldi: { f: 'orbe', nom: 'Buldizorbe', col: '#4cc2ff', d: 'abat tous les murs de l’étage' },
  // SA COULEUR EST CELLE DE LA CONFUSION (`DJ_STATUTS.confus`), comme la griffe porte
  // celle du nombre critique : l'orbe dit ce qu'il pose avant qu'on le ramasse.
  opanique: { f: 'orbe', nom: 'Orbe de Panique', col: '#f76f88', d: 'rend la salle confuse' },
  odemine: { f: 'orbe', nom: 'Orbe de Déminage', col: '#5fa8b0', d: 'désamorce les pièges de la salle' },
  // LES OBJETS TENUS : un par heros, pris dans le sac, et ils ne s'empilent pas.
  bandeau: { f: 'tenu', nom: 'Bandeau de Puissance', col: '#c0433a', d: '+10 % de dégâts donnés' },
  ceinture: { f: 'tenu', nom: 'Ceinture de Défense', col: '#4a7fb5', d: '−10 % de dégâts reçus' },
  echarpe: { f: 'tenu', nom: 'Écharpe', col: '#d29922', d: '+20 % sur un type' },
  grelot: { f: 'tenu', nom: 'Grelot de Soin', col: '#8fbf8a', d: '20 % de PV à l’escalier au lieu de 10' },
  // SA COULEUR EST CELLE DU NOMBRE CRITIQUE (`#fff3a0`, dans `djFrappe`) : on reconnait
  // l'objet au ras du sol a ce qu'il fait, sans avoir a marcher dessus pour le lire.
  griffe: { f: 'tenu', nom: 'Griffe Rasoir', col: '#fff3a0', d: 'deux fois plus de critiques' },
  // ecrites en livrant le sac, distribuees le jour ou un raté a existe (objectif 12) :
  lunettes: { f: 'tenu', nom: 'Lunettes de Visée', col: '#c9c2d8', d: 'ne rate plus jamais' },
  // et celle-ci avec l'argent (objectif 3) : la derniere des deux qui attendaient.
  piece: { f: 'tenu', nom: 'Pièce Porte-Bonheur', col: '#e0c24a', d: '+50 % d’argent ramassé' },
};

/** La fiche d'un objet, ou rien. Un identifiant inconnu ne doit jamais jeter : le sac
 *  voyage en JSON, et un vieux bulletin peut porter un nom qu'on ne sert plus. */
function djObjet(o) { return (o && DJ_OBJETS[o.t]) || null; }

/** Son nom lisible — l'echarpe porte le type qu'elle pousse, sinon elle ne dit rien. */
function djObjetNom(o) {
  var f = djObjet(o);
  if (!f) return '?';
  return (o.t === 'echarpe' && o.ty) ? ('Écharpe ' + o.ty) : f.nom;
}

/* CE QU'ON TROUVE, ET A QUELLE FREQUENCE. Les baies portent la moitie du tirage parce
 * qu'elles sont la seule reponse aux degats qu'on prend : sans soin, un donjon sans
 * ventre n'a plus aucune ressource a gerer. Les orbes sont rares parce qu'un effet de
 * salle qu'on a toujours en poche cesse d'etre un moment — et la LECHI l'est pour la
 * meme raison, un jeton comme eux : elle est la seule reponse aux PP, et une reponse
 * qu'on a toujours sous la main n'est plus une ressource, c'est un bouton. */
var DJ_TIRAGE = [
  'oran', 'oran', 'oran', 'sitrus', 'pecha', 'lechi',
  'bombe', 'petri', 'reveil', 'vol', 'reani',
  'bandeau', 'ceinture', 'echarpe', 'grelot', 'lunettes', 'piece', 'griffe',
  'osommeil', 'orappel', 'ovision', 'obuldi', 'opanique', 'odemine',
];

/** Un objet neuf. L'echarpe tire son type ici : il est fige a la fabrication, sinon
 *  l'objet changerait d'effet entre deux regards. */
function djObjetNeuf(id, alea) {
  var r = (typeof alea === 'function') ? alea : Math.random;
  var o = { t: id };
  if (id === 'echarpe') {
    var types = Object.keys((DJ_MONDE && DJ_MONDE.types) || {});
    o.ty = types.length ? types[Math.floor(r() * types.length)] : 'Normal';
  }
  return o;
}

/** LES OBJETS POSES SUR L'ETAGE. Trois ou quatre, jamais sur l'escalier ni sur le
 *  depart — un objet ramasse sans avoir marche ne se ramasse pas. */
function djObjetPose(e, etage, alea) {
  e.sol = {};
  var r = (typeof alea === 'function') ? alea : Math.random;
  var salles = (e.carte && e.carte.salles) || [];
  if (!salles.length) return;
  var combien = 3 + Math.floor(r() * 2);
  for (var i = 0; i < combien * 8 && Object.keys(e.sol).length < combien; i++) {
    var s = salles[Math.floor(r() * salles.length)];
    if (!s) break;
    var x = s.x + Math.floor(r() * s.w), y = s.y + Math.floor(r() * s.h);
    if (!djPassable(e, x, y)) continue;
    if (x === e.escalier.x && y === e.escalier.y) continue;
    if (djActeurEn(e, x, y)) continue;
    var cle = x + ',' + y;
    if (e.sol[cle]) continue;
    e.sol[cle] = djObjetNeuf(DJ_TIRAGE[Math.floor(r() * DJ_TIRAGE.length)], r);
  }
}

function djSolEn(e, x, y) { return (e.sol && e.sol[x + ',' + y]) || null; }

/**
 * RAMASSER, EN MARCHANT DESSUS — il n'y a pas d'autre geste, comme pour les pieges.
 * Sac plein : on ne ramasse pas et le journal le DIT. Un objet qui disparait en
 * silence parce qu'on n'avait plus de place, c'est un objet qu'on croit avoir pris.
 */
function djRamasse(e, a, x, y) {
  var o = djSolEn(e, x, y);
  if (!o) return false;
  e.sac = e.sac || [];
  if (e.sac.length >= DJ_SAC_CASES) {
    djDit(e, 'Le sac est plein — ' + djObjetNom(o) + ' reste au sol.', '');
    return false;
  }
  delete e.sol[x + ',' + y];
  /* UN OBJET DU TAPIS SE RAMASSE COMME LES AUTRES — et c'est voulu : c'est ce qui
   * rend le vol possible. Il part simplement avec son ardoise, et `djVole` la lit
   * a la fin de chaque tour. */
  if (o.prix) { o.du = o.prix; delete o.prix; }
  e.sac.push(o);
  djDit(e, a.nom + ' ramasse ' + djObjetNom(o)
    + (o.du ? ' — ' + o.du + ' P à payer.' : '.'), 'bien');
  /* L'OBJET D'UNE MISSION LE DIT (objectif 8). Sans cette ligne, il se ramasse comme
   * n'importe quelle baie : on ne sait pas qu'on vient de remplir le contrat, et l'on
   * continue a fouiller l'etage en le cherchant. */
  if (o.m) djDit(e, 'Mission : ' + djObjetNom(o) + ' est en poche — ressortez avec.', 'bien');
  return true;
}

/**
 * CE QUI EST SUR LE TAPIS DE KECLEON NE SE RAMASSE PAS EN MARCHANT DESSUS (6 octobre
 * 2026). Antoine : « marcher sur un objet des boutiques kecleon des donjon ne doit pas le
 * prendre direct, il faut un hud avec le nom de l'objet, le prix et un bouton pour le
 * prendre. »
 *
 * Il avait raison, et pas seulement pour le confort : ramasser un objet de la boutique
 * pose une ARDOISE (`o.du`), et sortir de la salle sans payer rend Kecleon hostile pour le
 * reste de la descente. On s'endettait donc en traversant une pièce, sans avoir rien
 * demandé et sans savoir combien.
 *
 * LE PANNEAU EST UNE BULLE A CHOIX, et c'est tout ce qu'il fallait : la boite de dialogue
 * sait deja le portrait, le nom, le texte et les options, elle VOYAGE dans le bulletin, et
 * son `choix.joueur` fait que seul celui qui a marche dessus repond — a trois, c'est
 * exactement ce qu'on veut. Zero ligne de rendu, zero ligne de reseau.
 *
 * ELLE ARRETE LE MONDE le temps qu'on reponde (`djGele`), et c'est juste : acheter est une
 * decision, pas un reflexe. Et le gel finit tout seul — au bout d'une minute
 * (`DJ_BULLE_DELAI`), `djBulleAvance` repond l'option VISEE pour qui a pose sa tablette, et
 * l'option visee au depart est la PREMIERE. D'ou l'ordre : **LAISSER d'abord**, parce que
 * c'est la reponse sans consequence. Mettre PRENDRE en tete aurait voulu dire qu'une
 * partie oubliee s'endette toute seule aupres de Kecleon.
 *
 * LA MACHINE NE DECLENCHE RIEN DU TOUT — ni le panneau, ni l'achat. Meme regle que le
 * decor du bourg : acheter est une intention, et un coequipier qui nous endette aupres de
 * Kecleon en nous suivant serait la pire des surprises. Il marche sur le tapis, il ne
 * prend rien, et le panneau ne s'ouvre pas (personne ne l'a demande).
 *
 * Rend `true` quand elle a pris la main — l'appelant ne ramasse alors pas.
 */
function djEtalDemande(e, a, x, y, choix) {
  var o = djSolEn(e, x, y);
  if (!o || !o.prix) return false;        // rien a vendre ici : ramassage ordinaire
  if (choix && choix.ia) return true;     // la machine passe dessus sans rien prendre
  if (e.bulle) return true;               // une bulle est deja ouverte : on ne la double pas
  djBullePose(e, {
    id: 'etal:' + x + ',' + y,
    nom: 'KECLEON',
    num: (djFiche('kecleon') || {}).n || 0,
    forme: (djFiche('kecleon') || {}).f || '',
    pages: [djObjetNom(o) + ' — ' + o.prix + ' P.'],
    choix: { joueur: a.joueur || 1, options: ['LAISSER', 'PRENDRE'] },
  });
  return true;
}

/**
 * CE QU'UNE REPONSE DECLENCHE. `djBulleRepond` depose la reponse dans `e.bulleRep` depuis
 * le premier jour (« c'est la que le scenario ira la lire ») et PERSONNE n'allait la lire :
 * c'est le premier lecteur.
 *
 * IL EST APPELE PAR `djBulleRepond` ELLE-MEME, et c'est voulu : elle est le SEUL endroit
 * ou une reponse se fabrique, et elle tourne des deux cotes du reseau — l'arcade par son
 * clavier, l'arbitre par `/api/bulle`. Un lecteur pose ailleurs aurait demande une
 * accroche dans chacune des deux boucles, et l'une des deux aurait fini par l'oublier.
 *
 * L'identifiant porte ce qu'il faut pour agir (`etal:x,y`) : il n'y a pas d'etat a garder
 * entre la question et la reponse, donc rien a desynchroniser.
 */
function djBulleAgit(e, id, joueur, i) {
  if (!id || id.indexOf('etal:') !== 0) return false;
  if (i !== 1) return false;                        // LAISSER, ou n'importe quoi d'autre
  var xy = id.slice(5).split(',');
  var x = +xy[0], y = +xy[1];
  var qui = djEquipe(e).filter(function (c) { return c.joueur === joueur; })[0];
  /* IL DOIT TOUJOURS ETRE DESSUS. Entre la question et la reponse, un piege a pu le
   * teleporter, un allie a pu echanger sa place, un orbe a pu rappeler l'equipe — et
   * ramasser de loin serait un bras de dix cases. */
  if (!qui || qui.pv <= 0 || qui.x !== x || qui.y !== y) return false;
  return djRamasse(e, qui, x, y);
}

/** LA PORTEE D'UN ORBE, EN UNE SEULE CONVENTION : la salle de celui qui l'utilise, ou
 *  ses huit voisins s'il est dans un couloir — la meme que les attaques de salle. Elle
 *  est rendue a part depuis que l'Orbe de Deminage vise des CASES et non des acteurs :
 *  deux ecritures de la meme regle finissent toujours par diverger d'une case. */
function djOrbeDans(e, a, x, y) {
  var s = (typeof djSalleDe === 'function') ? djSalleDe(e, a) : null;
  if (!s) return Math.max(Math.abs(x - a.x), Math.abs(y - a.y)) <= 1;
  return x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
}

/** Ceux qu'un orbe attrape dans cette portee-la. */
function djOrbeCibles(e, a, ennemisSeuls) {
  return (e.acteurs || []).filter(function (c) {
    if (c === a || c.pv <= 0 || djNeutre(c)) return false;
    if (ennemisSeuls && c.k !== 'ennemi') return false;
    if (!ennemisSeuls && c.k !== a.k) return false;
    return djOrbeDans(e, a, c.x, c.y);
  });
}

/** Reposer un acteur ailleurs SANS qu'il glisse. Le meme piege que le teleporteur :
 *  `djOu` interpole entre `ax/ay` et `x/y`, donc un saut de vingt cases se jouerait
 *  comme une traversee de la carte en quatre dixiemes de seconde. */
function djTeleporte(a, x, y) {
  a.x = x; a.y = y; a.ax = x; a.ay = y; a.at = 0;
}

/**
 * LA REANIGRAINE, LE SEUL OBJET QUI PART SANS QU'ON LE DEMANDE.
 *
 * C'est l'objet de Donjon Mystere, celui qui fait qu'on ose descendre un etage de plus :
 * il attend dans le sac et n'existe qu'a l'instant exact ou un heros tombe. Trois choses
 * s'enchainent ici et nulle part ailleurs.
 *
 *   1. ELLE NE SAUVE QUE L'EQUIPE (`k === 'joueur'`). Le sac est a nous ; un ennemi qui
 *      se releverait avec notre graine serait une punition pour l'avoir ramassee.
 *   2. ELLE RELEVE A PLEINE VIE, et efface le statut avec. Relever a trois points de vie
 *      rendrait le tour suivant identique au precedent — on retombe, la graine est
 *      partie, et on n'a rien gagne qu'une ligne de journal.
 *   3. ELLE PART APRES LA LIGNE DU K.O., pas avant : « est K.O. ! » puis « se releve ! »
 *      se lit dans l'ordre ou ca arrive. L'inverse donnerait un mort qui ressuscite
 *      avant d'etre tombe.
 */
function djReanime(e, c) {
  if (!e || !c || c.k !== 'joueur' || c.pv > 0) return false;
  var sac = e.sac || [];
  for (var i = 0; i < sac.length; i++) {
    if (!sac[i] || sac[i].t !== 'reani') continue;
    sac.splice(i, 1);
    c.pv = c.pvMax;
    c.dort = 0;
    c.statut = null;
    djFlotte(e, c, '+' + c.pvMax, '#2fd0b0');
    djDit(e, 'La Réanigraine éclate — ' + c.nom + ' se relève !', 'bien');
    return true;
  }
  return false;
}

/**
 * LE BULDIZORBE : L'ETAGE ENTIER DEVIENT UNE SEULE SALLE.
 *
 * C'est l'orbe de chez eux, et c'est le plus brutal du jeu : plus un mur, donc plus un
 * couloir ou s'embusquer, plus un detour pour atteindre l'escalier — et plus un endroit
 * ou se cacher non plus, puisque tout le monde se voit. On le prend ENTIER, parce qu'un
 * orbe qui abattrait « quelques murs » ne serait plus un evenement, juste du bruit.
 *
 * TROIS CHOSES QUI NE SE DEVINENT PAS.
 *
 *   1. LE POURTOUR RESTE. On abat l'interieur (1..w-2, 1..h-2) : la bordure est ce qui
 *      tient l'etage dans son tableau, et un acteur pousse dehors sortirait de `mur`.
 *   2. `carte.salles` EST REECRIT. Ce n'est pas de la decoration : `djSalleDe` lit ce
 *      tableau, et tout ce qui parle de SALLE en depend — la portee des orbes, la salle
 *      monstre, le champ des attaques de salle. Abattre les murs sans le dire laisserait
 *      un etage ouvert ou les orbes continueraient de s'arreter a des cloisons qui
 *      n'existent plus.
 *   3. ELLE EST IDEMPOTENTE, et c'est ce qui la rend reseau-compatible : la carte ne
 *      voyage qu'a l'arrivee d'un etage (bulletin complet), donc en ligne c'est un simple
 *      BOOLEEN qui part (`murTombe`) et chacun refait la meme demolition chez soi. La
 *      rejouer dix fois doit rendre exactement le meme etage. Meme famille de probleme
 *      que `e.revele` et `e.vu`.
 */
function djMursTombent(e) {
  var c = e && e.carte;
  if (!c || !c.mur) return 0;
  var n = 0;
  for (var y = 1; y < c.h - 1; y++) {
    for (var x = 1; x < c.w - 1; x++) {
      var i = y * c.w + x;
      if (!c.mur[i]) continue;
      c.mur[i] = 0;
      n++;
    }
  }
  c.salles = [{ x: 1, y: 1, w: c.w - 2, h: c.h - 2 }];
  e.murTombe = 1;
  return n;
}

var DJ_LECHI_PP = 10;   // la moitie d'une attaque, qui en porte une vingtaine

/**
 * LA BAIE LECHI VISE TOUTE SEULE, et c'est la decision de conception.
 *
 * Utiliser un objet est deja UN choix (`{t:'objet', i}`) ; demander ensuite LAQUELLE des
 * quatre cases recharger serait le seul geste du donjon qui en demande deux, et il
 * faudrait un sous-menu sur une plaque qui se dispute deja ses deux cents pixels. Elle
 * prend donc LA PLUS ENTAMEE — le plus gros manque, a egalite la premiere de la plaque.
 *
 * ELLE SAUTE LES ATTAQUES COUPEES (`off`). Celles-la, le joueur les a grisees lui-meme :
 * y verser dix PP, c'est perdre la baie sur la seule case dont il a dit qu'il ne s'en
 * servirait pas — et il ne le verrait meme pas, la case restant grise.
 */
function djLechiCase(a) {
  var m = (a && a.moves) || [], choisie = null, pire = 0;
  for (var i = 0; i < m.length; i++) {
    if (!m[i] || m[i].off) continue;
    var manque = (m[i].pp || 0) - (m[i].reste || 0);
    if (manque > pire) { pire = manque; choisie = m[i]; }
  }
  return choisie;
}

/**
 * UTILISER UNE CASE DU SAC. Le geste coute le tour, comme une attaque — c'est ce qui
 * fait qu'on choisit entre frapper et se soigner au lieu de faire les deux.
 *
 * Un objet TENU ne se consomme pas : il s'equipe, et celui qu'on portait retourne dans
 * la case qu'on vient de liberer. Un heros porte un objet, pas trois.
 */
/**
 * JETER UNE CASE DU SAC PAR TERRE. Huit cases, et rien pour en liberer une : on finissait
 * une descente avec trois Écharpes d'un type qu'on ne joue pas, et le sac plein, on ne
 * ramassait plus rien (`djRamasse` dit « le sac est plein » et laisse l'objet au sol).
 *
 * ON POSE, ON NE DETRUIT PAS. L'objet va au sol, sur sa case ou juste a cote, et il se
 * reprend en marchant dessus comme n'importe quel objet d'etage — c'est la regle de chez
 * eux, et c'est aussi ce qui rend le geste sans danger : on peut se raviser tant qu'on
 * n'a pas pris l'escalier.
 *
 * DEUX CAS QUI NE SE DEVINENT PAS.
 *   1. UN OBJET NON PAYE REDEVIENT UN OBJET A VENDRE (`o.du` → `o.prix`). Sans cette
 *      ligne, le poser dans la boutique l'effaçait de l'ardoise (`djDoit` ne lit que le
 *      SAC) : on sortait sans payer ET sans l'objet, c'est-a-dire un vol qui ne profite a
 *      personne. Repose, il retourne simplement a l'etalage.
 *   2. L'OBJET D'UNE MISSION LE DIT. Il garde sa marque (`o.m`), donc il remplit encore
 *      le contrat si on le reprend — mais quitter l'etage sans lui, c'est la mission
 *      perdue pour cette descente, et ca ne doit pas se decouvrir a la sortie.
 */
function djJette(e, a, i) {
  e.sac = e.sac || [];
  var o = e.sac[i];
  if (!o || !a || a.pv <= 0) return false;
  var q = djPlaceAuSol(e, a);
  if (!q) {
    djDit(e, 'Pas un pouce de libre au sol pour poser ' + djObjetNom(o) + '.', 'mal');
    return false;
  }
  e.sac.splice(i, 1);
  if (o.du) { o.prix = o.du; delete o.du; }
  e.sol = e.sol || {};
  e.sol[q.x + ',' + q.y] = o;
  djDit(e, a.nom + ' pose ' + djObjetNom(o) + ' au sol.', '');
  if (o.m) {
    djDit(e, 'Mission : ' + djObjetNom(o)
      + ' est au sol — quitter l’étage sans lui, c’est la mission perdue.', 'mal');
  }
  return true;
}

/** OU POSER : sa propre case d'abord — on pose a ses pieds —, les huit voisines ensuite.
 *  Jamais sur l'escalier (on le perdrait de vue sous l'objet) ni sur une case deja prise. */
function djPlaceAuSol(e, a) {
  var cases = [{ x: a.x, y: a.y }].concat(djAutour(e.carte, a.x, a.y));
  for (var i = 0; i < cases.length; i++) {
    var q = cases[i];
    if (!djPassable(e, q.x, q.y)) continue;
    if (e.escalier && q.x === e.escalier.x && q.y === e.escalier.y) continue;
    if (djSolEn(e, q.x, q.y)) continue;
    return q;
  }
  return null;
}

/**
 * POUR QUI ON OUVRE LE SAC. Le sac est d'EQUIPE : un objet tenu n'a de sens que sur
 * quelqu'un, et quand le partenaire est joue par la machine il n'a personne pour
 * s'equiper lui-meme — son Bandeau de Puissance restait donc dans le sac jusqu'a la
 * sortie. On peut desormais viser l'autre heros (`pour`, son numero de joueur).
 *
 * LE TOUR EST CELUI DE CELUI QUI OUVRE, l'effet est pour l'autre : c'est un geste, il se
 * paie comme les autres. Et seuls les objets qui visent QUELQU'UN suivent — un orbe part
 * de celui qui le casse, une graine de la case qu'il regarde ; les rediriger n'aurait
 * aucun sens, et on perdrait l'orbe a essayer.
 */
function djPourQui(e, a, pour) {
  var n = Math.round(+pour || 0);
  if (!n || !e) return a;
  var l = (typeof djHeros === 'function') ? djHeros(e) : (e.acteurs || []);
  for (var i = 0; i < l.length; i++) {
    if (l[i] && l[i].k === 'joueur' && +l[i].joueur === n && l[i].pv > 0) return l[i];
  }
  return a;
}

function djUtilise(e, a, i, pour) {
  e.sac = e.sac || [];
  var o = e.sac[i];
  var f = djObjet(o);
  if (!f || !a || a.pv <= 0) return false;
  // CELUI QU'ON SOIGNE OU QU'ON EQUIPE. Par defaut c'est celui qui ouvre le sac.
  var c = djPourQui(e, a, pour);
  /* LA REANIGRAINE EST LE SEUL OBJET QU'ON NE CHOISIT PAS. Elle agit toute seule, depuis
   * le sac, a l'instant ou quelqu'un tombe (`djReanime`). La donner a manger a un vivant
   * la perdrait pour rien — on refuse donc le geste AVANT de la sortir du sac, et on le
   * dit : un objet qui part en silence sans rien faire se lit comme un bug. */
  if (o.t === 'reani') {
    djDit(e, 'La Réanigraine agit toute seule — elle attend dans le sac.', '');
    return false;
  }
  e.sac.splice(i, 1);

  /* UN SUPER NE S'EQUIPE QUE SUR QUI PEUT S'EN SERVIR — son type, ou son espece quand un
   * Super porte son nom. Et jamais sur un Pokemon tenu par la MACHINE : elle ne l'utilisera
   * pas (c'est une intention), donc l'objet serait perdu. On refuse AVANT de le sortir du
   * sac — il est deja retire ci-dessus, on le remet. */
  if (f.f === 'super') {
    if (!djSuperPeut(c, o)) {
      e.sac.splice(i, 0, o);
      djDit(e, c.nom + ' ne peut pas porter ' + f.nom + ' — ce n’est ni son type ni le sien.', '');
      return false;
    }
    if (typeof djTenuMachine === 'function' && djTenuMachine(c)) {
      e.sac.splice(i, 0, o);
      djDit(e, c.nom + ' est mené par la machine — elle ne s’en servirait jamais.', '');
      return false;
    }
  }

  if (f.f === 'tenu' || f.f === 'super') {
    var avant = c.tenu;
    c.tenu = o;
    if (avant) e.sac.push(avant);
    djDit(e, c === a ? (a.nom + ' s’équipe de ' + djObjetNom(o) + '.')
      : (a.nom + ' équipe ' + c.nom + ' de ' + djObjetNom(o) + '.'), 'bien');
    return true;
  }

  if (o.t === 'oran' || o.t === 'sitrus') {
    var part = o.t === 'oran' ? 0.3 : 0.6;
    var gain = Math.max(1, Math.round(c.pvMax * part));
    var avantPv = c.pv;
    c.pv = Math.min(c.pvMax, c.pv + gain);
    djFlotte(e, c, '+' + (c.pv - avantPv), '#7ee07a');
    djDit(e, (c === a ? (a.nom + ' croque ' + f.nom)
      : (a.nom + ' donne ' + f.nom + ' à ' + c.nom))
      + '. +' + (c.pv - avantPv) + ' PV.', 'bien');
  } else if (o.t === 'lechi') {
    /* RIEN A RECHARGER ET ON LA CROQUE QUAND MEME : c'est deja la regle de la Graine
     * Bombe qui eclate dans le vide. Un objet qui refuse de partir laisserait croire au
     * tour perdu, et les PP se lisent sur la plaque — personne ne la gaspille a l'aveugle. */
    var vide = djLechiCase(c);
    if (vide) {
      var rend = Math.min(DJ_LECHI_PP, vide.pp - vide.reste);
      vide.reste += rend;
      djFlotte(e, c, '+' + rend + ' PP', f.col);
      djDit(e, (c === a ? (a.nom + ' croque ' + f.nom)
        : (a.nom + ' donne ' + f.nom + ' à ' + c.nom))
        + '. ' + vide.nom + ' retrouve ' + rend + ' PP.', 'bien');
    } else {
      djDit(e, a.nom + ' croque ' + f.nom + ' — rien à recharger.', '');
    }
  } else if (o.t === 'pecha') {
    c.dort = 0;
    // l'objectif 4 posera `a.statut` : la baie le guerira sans qu'on y revienne
    if (c.statut) c.statut = null;
    djDit(e, (c === a ? (a.nom + ' croque ' + f.nom)
      : (a.nom + ' donne ' + f.nom + ' à ' + c.nom))
      + ' et retrouve ses esprits.', 'bien');
  } else if (o.t === 'reveil') {
    djEquipe(e).forEach(function (h) { h.dort = 0; if (h.statut) h.statut = null; });
    djDit(e, 'La Graine Réveil secoue toute l’équipe.', 'bien');
  } else if (o.t === 'petri') {
    /* LE PENDANT HOSTILE DE L'EXPLOGRAINE : meme geste, meme case, un statut au lieu des
     * degats. Elle pose a COUP SUR (le zero passe a `djStatutPose`) — les 15 % sont le
     * tirage d'une ATTAQUE, et une graine qu'on depense ne se rate pas, sinon on la perd
     * sans rien a en apprendre. C'est deja la regle du piege a nuee. */
    var dP = djDelta(a.dir);
    var cP = djActeurEn(e, a.x + dP[0], a.y + dP[1]);
    if (cP && cP.pv > 0 && cP.k !== a.k && !djNeutre(cP)) {
      djCoup(e, cP, f.col, Date.now());
      // ON N'EN CUMULE JAMAIS DEUX : sur un ennemi deja marque, elle ne fait rien — et
      // c'est a dire, sinon le joueur croit a une graine qui ne marche pas.
      if (!djStatutPose(e, cP, 'para', 0)) {
        djDit(e, f.nom + ' éclate sur ' + cP.nom + ', sans rien y changer.', '');
      }
    } else {
      djDit(e, f.nom + ' éclate dans le vide.', '');
    }
  } else if (o.t === 'bombe') {
    var d = djDelta(a.dir);
    var c = djActeurEn(e, a.x + d[0], a.y + d[1]);
    if (c && c.pv > 0 && c.k !== a.k && !djNeutre(c)) {
      var pts = Math.max(8, Math.round(c.pvMax * 0.35));
      c.pv = Math.max(0, c.pv - pts);
      c.touche = Date.now();
      djCoup(e, c, f.col, Date.now());
      djFlotte(e, c, '-' + pts, '#ff9d8a');
      djDit(e, f.nom + ' éclate sur ' + c.nom + '. -' + pts + ' PV.', 'bien');
      if (c.pv <= 0) {
        djDit(e, c.nom + ' est vaincu.', 'bien');
        if (c.k === 'ennemi' && a.k === 'joueur') djXp(e, a, c);
      }
    } else {
      djDit(e, f.nom + ' éclate dans le vide.', '');
    }
  } else if (o.t === 'vol') {
    var places = [{ x: e.escalier.x, y: e.escalier.y }]
      .concat(djAutour(e.carte, e.escalier.x, e.escalier.y)
        .filter(function (q) { return djPassable(e, q.x, q.y); }));
    djEquipe(e).forEach(function (h, k) {
      var q = places[Math.min(k, places.length - 1)];
      if (q) djTeleporte(h, q.x, q.y);
    });
    djDit(e, 'La Graine de Vol emporte l’équipe jusqu’à l’escalier.', 'bien');
  } else if (o.t === 'osommeil') {
    var vise = djOrbeCibles(e, a, true);
    vise.forEach(function (c) { c.dort = 4; });
    djDit(e, 'L’Orbe de Sommeil endort ' + (vise.length || 'aucun') + ' ennemi(s).', 'bien');
  } else if (o.t === 'obuldi') {
    /* IL NE TOUCHE A PERSONNE, il change le TERRAIN — et c'est pour ca qu'il vaut une
     * case de sac : les ennemis sont toujours la, mais l'etage n'a plus de couloir ou
     * l'on se fait coincer, ni de detour entre nous et l'escalier. La contrepartie est
     * entiere : eux non plus n'ont plus de mur, et les orbes d'apres portent desormais
     * sur TOUT l'etage, qui n'est plus qu'une salle. */
    var abattus = djMursTombent(e);
    djDit(e, abattus
      ? ('Le Buldizorbe pulvérise ' + abattus + ' murs — l’étage n’est plus qu’une salle.')
      : 'Le Buldizorbe gronde : il ne reste plus un mur à abattre.', abattus ? 'bien' : '');
  } else if (o.t === 'opanique') {
    /* A COUP SUR, comme la Petrigraine : les 15 % de `DJ_STATUT_CHANCE` sont le tirage
     * d'une ATTAQUE. Un orbe a 260 P qui affole une salle une fois sur sept serait une
     * case de sac perdue sans rien a en apprendre. `djStatutPose` refuse ceux qui
     * portent deja un statut — on n'en cumule jamais deux —, d'ou le compte. */
    var fous = 0;
    djOrbeCibles(e, a, true).forEach(function (c) {
      if (djStatutPose(e, c, 'confus', 0)) fous++;
    });
    djDit(e, 'L’Orbe de Panique affole ' + (fous || 'aucun') + ' ennemi(s).', 'bien');
  } else if (o.t === 'odemine') {
    /* DECOUVRIR UN PIEGE, C'EST LE DESAMORCER — la regle existait deja : `djDeclenche`
     * sort tout de suite sur `p.vu === 2`, et c'est ce qui fait qu'on ne retombe jamais
     * deux fois dans le meme. L'orbe ne fait donc rien de neuf, il le fait d'un coup et
     * SUR LA SALLE : sur l'etage entier il remplacerait la prudence par un achat. */
    var vus = 0;
    var pieges = e.pieges || {};
    Object.keys(pieges).forEach(function (cle) {
      var b = cle.split(',');
      if (!djOrbeDans(e, a, +b[0], +b[1])) return;
      if (pieges[cle].vu === 2) return;
      pieges[cle].vu = 2;
      vus++;
    });
    djDit(e, vus
      ? ('L’Orbe de Déminage découvre ' + vus + ' piège(s) — ils ne partiront plus.')
      : 'L’Orbe de Déminage ne trouve aucun piège ici.', vus ? 'bien' : '');
  } else if (o.t === 'orappel') {
    var libres = djAutour(e.carte, a.x, a.y).filter(function (q) {
      return djPassable(e, q.x, q.y) && !djActeurEn(e, q.x, q.y);
    });
    var n = 0;
    djOrbeCibles(e, a, false).concat(
      (e.acteurs || []).filter(function (c) {
        return c !== a && c.k === a.k && c.pv > 0 && !djNeutre(c);
      })
    ).forEach(function (c) {
      if (n >= libres.length) return;
      if (Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) <= 1) return;
      djTeleporte(c, libres[n].x, libres[n].y); n++;
    });
    djDit(e, 'L’Orbe de Rappel ramène ' + (n || 'personne') + ' à vos côtés.', 'bien');
  } else if (o.t === 'ovision') {
    /* LE DRAPEAU, PAS `e.vu`. Le champ de vision n'est rempli que par le DESSIN et ne
     * traverse jamais le reseau (voir `etat()` dans `lib/duo.js`) : un orbe qui
     * ecrirait dedans ne revelerait rien chez l'ami. `e.revele` voyage, lui, et le
     * rendu le lit comme « tout est decouvert ». */
    e.revele = true;
    djDit(e, 'L’Orbe de Vision dévoile l’étage entier.', 'bien');
  }
  return true;
}

/* ------------------------------------------------------ CE QU'UN OBJET TENU CHANGE ---
 * Un objet, un effet, lisible en une ligne — ni empilement ni ruse. Ils multiplient,
 * comme le type et la meteo : additionner vaudrait beaucoup sur un petit coup et rien
 * sur un gros.
 */
function djTenuAttaque(a, mv) {
  var o = a && a.tenu;
  if (!o) return 1;
  if (o.t === 'bandeau') return 1.1;
  if (o.t === 'echarpe' && mv && o.ty === mv.type) return 1.2;
  return 1;
}
function djTenuDefense(c) {
  var o = c && c.tenu;
  return (o && o.t === 'ceinture') ? 0.9 : 1;
}
/* QUELLE PART DE SA VIE MAX L'ESCALIER REND A CE HEROS. Le GRELOT DE SOIN la DOUBLE —
 * c'est le seul objet tenu qui agisse ailleurs que dans les degats, et il tenait son
 * sens de la regeneration au tour, qui n'existe plus. Le porter revient donc a descendre
 * un etage de plus par palier, ce qui est exactement ce qu'il valait avant. */
function djTenuRepos(a) {
  return (a && a.tenu && a.tenu.t === 'grelot') ? DJ_REPOS_PV * 2 : DJ_REPOS_PV;
}

/* ================================================ L'ARGENT ET LA BOUTIQUE ===
 *
 * Des Poke au sol, un marchand par descente, et LA REGLE QUI FAIT TOUTE L'HISTOIRE :
 * sortir de sa salle avec un objet non paye le rend hostile. On la prend entiere — c'est
 * l'ame du truc, et elle coute trois lignes — parce qu'un magasin ou l'on ne PEUT pas
 * voler n'est pas un magasin, c'est un distributeur.
 *
 * L'argent est porte pendant la descente et se solde a l'arrivee, comme les niveaux.
 * Tomber le perd : c'est deja la regle du sac, et ce sera celle de l'objectif 10.
 */
var DJ_SOUS_MIN = 18;       // le plus petit tas qu'on ramasse
var DJ_SOUS_MAX = 90;       // le plus gros
var DJ_BOUTIQUE_OBJETS = 5; // ce que le marchand etale sur son tapis
/* KECLEON EST AU NIVEAU 99, ET IL L'EST DES LE COMPTOIR (2 octobre 2026).
 *
 * Il valait le niveau de l'equipe au comptoir, et ce niveau PLUS CINQ une fois fache :
 * mesure a l'equipe de depart, ca donnait 36 points de vie et six d'attaque — il
 * tombait en deux coups de Wushours. Une punition qu'on encaisse en deux tours n'est
 * pas une punition, c'est un peage.
 *
 * C'est aussi ce que fait la ROM : le marchand y est au niveau 99 en permanence, et la
 * table de Donjon Mystere le dit a sa facon — sa fiche porte des stats de base a UN
 * (hp, atk, def, spa, spd), seule avec celle de son petit frere sur 530. Le jeu ne les
 * utilise pas : ce sont des PNJ, leurs chiffres viennent d'ailleurs. Chez nous la
 * formule de niveau ajoute une constante par cran, donc 99 rend 337 points de vie et
 * 49 d'attaque meme sur une base de 1 — l'echelle est bonne sans toucher aux donnees.
 *
 * Trois choses vont ensemble et ne se separent pas : le niveau, la POURSUITE d'un etage
 * a l'autre (`e.kecleonSuit`) et les DEUX ACTIONS par tour (`a.actions`). Voler devient
 * une decision, et c'est tout ce qu'on lui demande. */
var DJ_KECLEON_NIV = 99;    // au comptoir comme en colere : il ne monte pas, il EST la
var DJ_KECLEON_ACTIONS = 2; // ce qu'il joue par tour une fois fache
var DJ_REVENTE = 0.5;       // ce qu'il rachete : la moitie, comme partout

/** Le prix d'un objet, tire de sa famille : une baie se remplace, un orbe se trouve. */
function djPrix(o) {
  var f = djObjet(o);
  if (!f) return 0;
  // LA LECHI EST UNE BAIE PAR LA FAMILLE, PAS PAR LE PRIX : elle est la seule chose qui
  // rende des PP, et un etal ou l'on s'en paie quatre pour le prix d'un orbe ferait du
  // budget de PP une formalite. Elle se paie donc comme un orbe, moins le quart.
  // UN SUPER COUTE UNE DESCENTE D'ECONOMIES, et c'est voulu : il y en a UN par descente,
  // et le prendre doit se decider — on repart sans baies si on l'achete.
  if (f.f === 'super') return DJ_SUPER_PRIX;
  if (f.f === 'baie') return o.t === 'lechi' ? 200 : (o.t === 'sitrus' ? 120 : 60);
  /* LA REANIGRAINE SE PAIE SEPAREMENT DE SA FAMILLE, comme la Lechi : c'est une
   * descente sauvee, pas un effet de tour. A 90 P on en garderait trois en permanence
   * et tomber ne voudrait plus rien dire — or c'est la chute qui donne son prix au
   * reste (`djPerte` : le sac entier, et l'argent avec). */
  if (f.f === 'graine') return o.t === 'reani' ? 400 : 90;
  if (f.f === 'orbe') return 260;
  return 350;                                   // un objet tenu se garde, il se paie
}

/** L'etage ou le marchand s'installe — un seul par descente, jamais celui du gardien.
 *  Tire sur la GRAINE, donc identique des deux cotes du reseau et rejouable au banc. */
/* ====================================== LES SUPER CAPACITES (objectif 46) =======
 *
 * Le cahier des charges est dans `docs/capacites.md` — les 22 capacites, les cinq
 * arbitrages d'Antoine et les contraintes mesurees. Ce qui suit l'applique.
 *
 * LA DECISION DE BASE : L'OBJET EST LA CONDITION. Pas de jauge, rien a remplir — on a
 * l'objet equipe, on peut ; on ne l'a pas, on ne peut pas. C'est la version la plus
 * simple qui tienne, et elle a une consequence heureuse : il n'y a qu'UNE boutique par
 * descente (`djBoutiqueEtage`), donc a peu pres une capacite par descente.
 *
 * IL PREND LA CASE DE L'OBJET TENU, et c'est le cout du systeme : il n'y a qu'une case
 * (`a.tenu`), deja disputee par sept objets. L'equiper, c'est renoncer a son bonus passif
 * de toute la descente pour un seul coup.
 */
var DJ_SUPER_TOURS = 5;        // la duree par defaut, partout ou Antoine n'a pas fixe
var DJ_SUPER_BOSS_PART = 0.30; // ce que Shifours enleve au plus a un gardien
var DJ_SUPER_BOSS_DES = 3;     // le gardien porte et utilise le sien a partir de ce palier
var DJ_SUPER_PRIX = 900;       // un par descente, et il coute une descente d'economies

/* LES 22. Dix-huit types et quatre nommes. `ty` dit le type qui l'ouvre, `esp` les
 * especes — Shifours se joue sous sa forme de base (`kubfu`) et garde son Super s'il
 * evolue. */
var DJ_SUPER = {
  'super-normal': { ty: 'Normal', nom: 'Super Normal', d: 'un coup enorme sur la case d’en face' },
  'super-feu': { ty: 'Fire', nom: 'Super Feu', d: '5 tours : +50 % de degats, et ils debordent sur les voisins' },
  'super-eau': { ty: 'Water', nom: 'Super Eau', d: '5 tours : l’equipe est immunisee au feu' },
  'super-electrique': { ty: 'Electric', nom: 'Super Électrique', d: 'paralyse tous les ennemis de l’etage' },
  'super-plante': { ty: 'Grass', nom: 'Super Plante', d: '5 tours : vole la vie des ennemis colles' },
  'super-glace': { ty: 'Ice', nom: 'Super Glace', d: 'la Vitesse de tous les ennemis de l’etage tombe de deux crans' },
  'super-combat': { ty: 'Fighting', nom: 'Super Combat', d: '5 tours : les attaques physiques de l’equipe frappent deux fois plus fort' },
  'super-poison': { ty: 'Poison', nom: 'Super Poison', d: 'empoisonne tous les ennemis de l’etage' },
  'super-sol': { ty: 'Ground', nom: 'Super Sol', d: 'les ennemis a 6 cases ne bougent plus pendant 5 tours' },
  'super-vol': { ty: 'Flying', nom: 'Super Vol', d: 'se teleporte ailleurs dans l’etage' },
  'super-psy': { ty: 'Psychic', nom: 'Super Psy', d: 'contrôle un ennemi pendant 6 tours' },
  'super-insecte': { ty: 'Bug', nom: 'Super Insecte', d: 'secretion : la Vitesse de l’etage entier tombe de deux crans' },
  'super-roche': { ty: 'Rock', nom: 'Super Roche', d: '6 tours : une fois sur deux, un seul degat' },
  'super-spectre': { ty: 'Ghost', nom: 'Super Spectre', d: '5 tours : intangible, plus rien ne le touche' },
  'super-dragon': { ty: 'Dragon', nom: 'Super Dragon', d: 'toutes ses stats montent de deux crans' },
  'super-tenebres': { ty: 'Dark', nom: 'Super Ténèbres', d: 'les ennemis ne voient plus qu’a une case, jusqu’au bout de l’etage' },
  'super-metal': { ty: 'Steel', nom: 'Super Métal', d: 'dresse un mur d’acier devant soi' },
  'super-fee': { ty: 'Fairy', nom: 'Super Fée', d: 'soigne toute l’equipe' },
  'super-shifours': { esp: ['kubfu', 'urshifu'], nom: 'Super Shifours', d: 'un close combat super efficace, critique et confus' },
  'super-carapuce': { esp: ['squirtle', 'wartortle', 'blastoise'], nom: 'Super Carapuce', d: 'une attaque d’eau de plus pour tous les allies' },
  'super-goinfrex': { esp: ['munchlax', 'snorlax'], nom: 'Super Goinfrex', d: 'des baies plein le sol, et l’equipe soignee' },
  'super-kecleon': { esp: ['kecleon'], nom: 'Super Kecleon', d: '5 tours : invisible, les ennemis ne le visent plus' },
};

/* ILS ENTRENT DANS LE CATALOGUE PAR BOUCLE, et non en vingt-deux lignes recopiees : le
 * nom et la description vivent dans `DJ_SUPER`, qui est la seule table a tenir. Tout ce
 * qui lit `DJ_OBJETS` — le sac, l'etal, le rangement, le prix — les voit alors sans une
 * ligne de plus. L'OR pour tous : c'est une famille, et la couleur dit « rare » avant
 * qu'on ait lu le nom. */
Object.keys(DJ_SUPER).forEach(function (id) {
  DJ_OBJETS[id] = { f: 'super', nom: DJ_SUPER[id].nom, col: '#e0c24a', d: DJ_SUPER[id].d };
});

/** La fiche d'un Super, ou rien. */
function djSuperFiche(o) { return (o && DJ_SUPER[o.t]) || null; }

/**
 * CE POKEMON PEUT-IL PORTER CE SUPER ? Son TYPE, ou son ESPECE si un Super porte son nom.
 * Carapuce est donc eligible a deux (`super-eau` et `super-carapuce`) — mais il n'en porte
 * qu'un a la fois, c'est une case unique. Pour un double type, c'est le PREMIER qui compte.
 */
function djSuperPeut(a, o) {
  var f = djSuperFiche(o);
  if (!f || !a) return false;
  if (f.esp) return f.esp.indexOf(a.espece) >= 0;
  return ((a.types || [])[0] || '') === f.ty;
}

/**
 * LE GARDIEN EST ARME (tranche par Antoine le 7 octobre 2026). Il n'a PAS d'immunite — sa
 * vie (x1,6 a x2,2), ses niveaux (+2 a +6) et son escorte suffisent, et les statuts ne
 * durent deja que la moitie sur lui. En echange, **il porte toujours le Super de son type
 * et il s'en sert, a partir du troisieme palier**.
 *
 * C'est ce qui empeche la capacite d'etre un jouet de joueur : passe le troisieme gardien,
 * on sait qu'en face aussi quelque chose peut tomber. Et c'est l'outil qui manquait a
 * l'echelle des mechants — il marque la marche sans etre un chiffre de plus.
 */
function djSuperArme(e, b) {
  if (!b || (e && e.palier && e.palier < DJ_SUPER_BOSS_DES)) return false;
  var id = djSuperDeType((b.types || [])[0]);
  if (!id) return false;
  b.tenu = { t: id };
  return true;
}

/** Le Super qu'un ennemi porterait : celui de son premier type. Sert au gardien arme. */
function djSuperDeType(ty) {
  var ids = Object.keys(DJ_SUPER);
  for (var i = 0; i < ids.length; i++) if (DJ_SUPER[ids[i]].ty === ty) return ids[i];
  return null;
}

/* ------------------------------------------- LES EFFETS QUI DURENT -------------
 * `e.sup` compte les tours restants par effet, `e.supFin` ceux qui tiennent jusqu'a la
 * fin de l'etage (donc remis a zero par `djPose`). Un seul compteur par effet : deux
 * Super Feu a la fois ne cumulent pas, le second REPOSE la duree — c'est la regle des
 * statuts, et pour la meme raison (deux usures invisibles l'une sur l'autre).
 */
function djSupPose(e, cle, tours, qui) {
  if (!e) return false;
  e.sup = e.sup || {};
  e.sup[cle] = { t: Math.max(1, Math.round(tours || DJ_SUPER_TOURS)), qui: qui || 0 };
  return true;
}
function djSupActif(e, cle) { return !!(e && e.sup && e.sup[cle] && e.sup[cle].t > 0); }
function djSupQui(e, cle) { return (e && e.sup && e.sup[cle] && e.sup[cle].qui) || 0; }

/**
 * LE DRAIN DE LA PLANTE, a chaque tour tant qu'elle dure : les ennemis COLLES au lanceur
 * perdent un peu de vie, et il la prend. C'est le seul effet qui travaille au tour plutot
 * que de poser quelque chose une fois — d'ou sa propre fonction.
 */
function djSupPlanteTic(e) {
  if (!djSupActif(e, 'plante')) return;
  var qui = djSupQui(e, 'plante');
  var a = (e.acteurs || []).filter(function (c) {
    return c.k === 'joueur' && c.joueur === qui && c.pv > 0;
  })[0];
  if (!a) return;
  var pris = 0;
  djSupColles(e, a).forEach(function (c) {
    var pts = Math.max(1, Math.round(c.pvMax * 0.08));
    c.pv = Math.max(1, c.pv - pts);            // le drain ne TUE pas : il use
    pris += pts;
  });
  if (!pris) return;
  var avant = a.pv;
  a.pv = Math.min(a.pvMax, a.pv + pris);
  if (a.pv > avant) djFlotte(e, a, '+' + (a.pv - avant), '#5fbd58');
}

/**
 * CE QUE LES CAPACITES CHANGENT AUX DEGATS. Une seule fonction, appelee une fois dans
 * `djFrappe`, plutot que cinq tests semes dans la formule : les multiplicateurs de
 * `djDegats` sont deja un empilement delicat, et y ajouter des cas qui ne viennent pas des
 * types rendrait les deux illisibles.
 *
 * Rend le nombre de points a appliquer — zero quand le coup ne passe pas du tout.
 */
function djSupDegats(e, a, c, mv, pts) {
  // INTANGIBLE : plus rien ne le touche. C'est la capacite la plus forte du lot, et la
  // plus courte.
  if (c.k === 'joueur' && djSupActif(e, 'spectre') && djSupQui(e, 'spectre') === c.joueur) {
    djDit(e, c.nom + ' est intangible — le coup passe au travers.', 'bien');
    return 0;
  }
  // IMMUNISE AU FEU : l'equipe entiere, tant que le voile tient.
  if (c.k === 'joueur' && djSupActif(e, 'eau') && mv && mv.type === 'Fire') {
    djDit(e, 'Le voile d’eau éteint ' + mv.nom + '.', 'bien');
    return 0;
  }
  // LA CARAPACE DE PIERRE : une fois sur deux un seul degat, sinon la moitie.
  if (c.k === 'joueur' && djSupActif(e, 'roche') && djSupQui(e, 'roche') === c.joueur) {
    pts = Math.random() < 0.5 ? 1 : Math.max(1, Math.round(pts / 2));
  }
  if (a.k === 'joueur') {
    if (djSupActif(e, 'feu')) pts = Math.round(pts * 1.5);
    if (djSupActif(e, 'combat') && mv && mv.cat === 'phy') pts = Math.round(pts * 2);
  }
  return pts;
}

/**
 * ET LE DEBORDEMENT DU FEU : le coup eclabousse les huit voisins de la cible, pour un
 * tiers. Il est a part parce qu'il ne change pas un nombre, il en frappe d'AUTRES — et il
 * ne touche jamais les notres, sinon la capacite serait un piege a soi-meme.
 */
function djSupFeuDeborde(e, a, c, pts) {
  if (!djSupActif(e, 'feu') || a.k !== 'joueur' || pts <= 0) return;
  var part = Math.max(1, Math.round(pts / 3));
  djSupEnnemis(e).forEach(function (q) {
    if (q === c) return;
    if (Math.max(Math.abs(q.x - c.x), Math.abs(q.y - c.y)) > 1) return;
    djSupBlesse(e, a, q, part, '#e8663d');
  });
}

/** UN TOUR PASSE. Appelee par `djPas`, au meme endroit que l'usure des statuts. */
function djSupTic(e) {
  if (!e || !e.sup) return;
  Object.keys(e.sup).forEach(function (k) {
    e.sup[k].t--;
    if (e.sup[k].t <= 0) {
      delete e.sup[k];
      djDit(e, DJ_SUP_FIN[k] || 'L’effet se dissipe.', '');
    }
  });
}
var DJ_SUP_FIN = {
  feu: 'Les flammes retombent.',
  eau: 'Le voile d’eau se dissipe.',
  combat: 'La fougue retombe.',
  roche: 'La carapace de pierre s’effrite.',
  spectre: 'Le corps redevient solide.',
  kecleon: 'On le revoit.',
  plante: 'Les racines se retirent.',
};

/* ------------------------------------------- LE CONTRAT COMMUN -----------------
 * Cinq conditions, et elles valent pour les 22. Elle NE CONSOMME RIEN : refuser est
 * gratuit, c'est tout le propos — perdre l'unique capacite de la descente sur un doigt
 * mal pose est ce qu'on ne pardonne pas.
 */
function djSuperPret(e, a, choix) {
  if (!e || !a || a.pv <= 0) return false;
  if (e.ville || e.fini) return false;                 // le bourg n'est pas un champ de bataille
  if (typeof djGele === 'function' && djGele(e)) return false;
  if (choix && choix.ia) return false;                 // une ultime est une INTENTION
  if (a.dort > 0 || djStatutBloque(a)) return false;
  return !!djSuperFiche(a.tenu);
}

/**
 * UTILISER. Le contrat d'abord, l'effet ensuite, la consommation en dernier — et dans cet
 * ordre : un effet qui ne peut rien faire rend `false` et l'objet RESTE equipe.
 */
function djSuper(e, a, choix) {
  if (!djSuperPret(e, a, choix)) return false;
  var o = a.tenu, f = djSuperFiche(o);
  var fait = DJ_SUPER_FAIT[o.t];
  if (!fait) return false;
  djDit(e, a.nom + ' brise ' + f.nom + ' !', a.k === 'joueur' ? 'bien' : 'mal');
  if (!fait(e, a)) return false;                       // refuse, pas depense
  a.tenu = null;
  return true;
}

/* ------------------------------------------- DE QUOI SE SERVENT LES EFFETS ----- */

/**
 * QUAND LE GARDIEN S'EN SERT : une seule fois, et seulement quand il a ENCAISSE. Au
 * premier tour, le joueur n'aurait rien vu venir et ne pourrait rien y faire ; a la
 * moitie de sa vie, c'est un deuxieme souffle, et c'est le moment ou un combat de boss
 * doit changer de visage.
 *
 * Elle est appelee par `djPartenaire`/`djIA` — la decision d'un ennemi passe par la, et
 * c'est le seul endroit qui vaille pour les deux ecrans et pour le salon.
 */
function djSuperIA(e, a) {
  if (!a || !a.boss || !djSuperFiche(a.tenu)) return null;
  if (a.pv > a.pvMax * 0.55) return null;
  return { t: 'super' };
}

/** Les ennemis DEBOUT de l'etage. Un gardien en est un comme les autres. */
function djSupEnnemis(e) {
  return (e.acteurs || []).filter(function (c) { return c.k === 'ennemi' && c.pv > 0; });
}
/** Mes allies debout, moi compris. */
function djSupAllies(e) {
  return (typeof djEquipe === 'function' ? djEquipe(e) : [])
    .filter(function (c) { return c.pv > 0; });
}
/** LE VECTEUR D'UNE DIRECTION — l'inverse de `djLigne`, dans le meme ordre. */
var DJ_SUP_DIRS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];

/**
 * BLESSER, ET CONCLURE SI CA TUE. Les degats d'une capacite ne passent pas par `djFrappe`
 * — il n'y a ni attaque, ni type, ni precision — mais ce qui suit un K.O. doit etre le
 * MEME : la ligne du journal, l'experience, le compte d'une mission. C'est ici, une fois,
 * plutot que recopie dans les quatre effets qui frappent.
 */
function djSupBlesse(e, a, c, pts, col, gros) {
  c.pv = Math.max(0, c.pv - pts);
  c.touche = Date.now() + (e.retard || 0);
  djFlotte(e, c, '-' + pts, col || '#ff5a4e', c.touche, 0, !!gros);
  if (c.pv > 0) return false;
  var recolte = (c.k === 'ennemi' && a.k === 'joueur') ? djGain(c.niveau) : 0;
  djDit(e, c.nom + ' est vaincu.' + (recolte ? ' +' + recolte + ' Exp.' : ''), 'bien');
  if (recolte) { djXp(e, a, c); djMissionTue(e, c); }
  return true;
}

/** Les ennemis colles a une case. */
function djSupColles(e, a) {
  return djSupEnnemis(e).filter(function (c) {
    return Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) <= 1;
  });
}

/* ------------------------------------------- LES 22 EFFETS -------------------- */
var DJ_SUPER_FAIT = {

  /* SHIFOURS — cran 1 de l'echelle, et le seul qui ait un plafond nomme par Antoine : sur
   * un gardien, 30 % de ses PV max et pas un point de plus. Sans lui, une capacite qui
   * frappe « toujours super efficace, en critique » abattrait un boss en deux coups. */
  'super-shifours': function (e, a) {
    var cibles = djSupColles(e, a);
    if (!cibles.length) {
      djDit(e, 'Personne à portée — le coup ne part pas.', '');
      return false;
    }
    var c = cibles[0];
    var pts = Math.round(djTotalDe(a.base, a.niveau) * 0.55);
    if (c.boss) pts = Math.min(pts, Math.round(c.pvMax * DJ_SUPER_BOSS_PART));
    djDit(e, a.nom + ' enchaîne ' + c.nom + ' — ' + pts + ' dégâts, et il titube.',
      a.k === 'joueur' ? 'bien' : 'mal');
    if (!djSupBlesse(e, a, c, pts, '#ce4069', true)) djStatutPose(e, c, 'confus', 0);
    return true;
  },

  /* CARAPUCE — une attaque d'eau de plus POUR TOUS LES ALLIES. Elle frappe la case d'en
   * face de chacun : c'est un coup offert a l'equipe, pas une zone. */
  'super-carapuce': function (e, a) {
    var n = 0;
    djSupAllies(e).forEach(function (h) {
      var cibles = djSupColles(e, h);
      if (!cibles.length) return;
      var c = cibles[0];
      var pts = Math.max(1, Math.round(djTotalDe(h.base, h.niveau) * 0.22));
      djSupBlesse(e, h, c, pts, '#4f8fd6');
      n++;
    });
    djDit(e, n ? ('Une vague part de chaque allié — ' + n + ' coup' + (n > 1 ? 's' : '') + '.')
      : 'La vague part dans le vide.', n ? 'bien' : '');
    return true;
  },

  /* GOINFREX — des baies au sol autour de lui, et l'equipe soignee. Au SOL et non dans le
   * sac : on est en pleine descente, le sac fait huit cases, et un cadeau qui le remplit
   * d'un coup fait perdre ce qu'on portait. */
  'super-goinfrex': function (e, a) {
    var pose = 0;
    for (var dy = -2; dy <= 2; dy++) {
      for (var dx = -2; dx <= 2; dx++) {
        var x = a.x + dx, y = a.y + dy;
        if (!dx && !dy) continue;
        if (!djPassable(e, x, y) || djActeurEn(e, x, y)) continue;
        if (e.sol && e.sol[x + ',' + y]) continue;
        e.sol = e.sol || {};
        e.sol[x + ',' + y] = djObjetNeuf(Math.random() < 0.5 ? 'oran' : 'sitrus');
        pose++;
      }
    }
    var soin = 0;
    djSupAllies(e).forEach(function (h) {
      var avant = h.pv;
      h.pv = Math.min(h.pvMax, h.pv + Math.round(h.pvMax * 0.4));
      if (h.pv > avant) { djFlotte(e, h, '+' + (h.pv - avant), '#7ee07a'); soin++; }
    });
    djDit(e, 'Les baies roulent partout — ' + pose + ' au sol, l’équipe se refait.', 'bien');
    return pose > 0 || soin > 0;
  },

  /* KECLEON — invisible : les ennemis ne le VISENT plus. Il reste dessine (on doit savoir
   * ou l'on est) et il ne traverse pas les murs : c'est une capacite de fuite, pas un
   * passe-muraille. */
  'super-kecleon': function (e, a) {
    djSupPose(e, 'kecleon', DJ_SUPER_TOURS, a.joueur || 0);
    djDit(e, a.nom + ' se fond dans le décor.', 'bien');
    return true;
  },

  'super-eau': function (e, a) {
    djSupPose(e, 'eau', DJ_SUPER_TOURS, a.joueur || 0);
    djDit(e, 'Un voile d’eau couvre l’équipe — le feu ne l’atteint plus.', 'bien');
    return true;
  },

  'super-feu': function (e, a) {
    djSupPose(e, 'feu', DJ_SUPER_TOURS, a.joueur || 0);
    djDit(e, 'L’air s’embrase : les coups frappent plus fort et débordent.', 'bien');
    return true;
  },

  'super-combat': function (e, a) {
    djSupPose(e, 'combat', DJ_SUPER_TOURS, a.joueur || 0);
    djDit(e, 'L’équipe se cale — les coups physiques vont faire mal.', 'bien');
    return true;
  },

  'super-roche': function (e, a) {
    djSupPose(e, 'roche', 6, a.joueur || 0);
    djDit(e, a.nom + ' se couvre de pierre.', 'bien');
    return true;
  },

  'super-spectre': function (e, a) {
    djSupPose(e, 'spectre', DJ_SUPER_TOURS, a.joueur || 0);
    djDit(e, a.nom + ' devient intangible.', 'bien');
    return true;
  },

  /* PLANTE — il ne pose rien sur les ennemis : c'est LUI qui draine, a chaque tour, ceux
   * qui sont colles. D'ou un effet qui dure et un tour qui travaille (`djSupPlanteTic`). */
  'super-plante': function (e, a) {
    djSupPose(e, 'plante', DJ_SUPER_TOURS, a.joueur || 0);
    djDit(e, 'Des racines sortent du sol autour de ' + a.nom + '.', 'bien');
    return true;
  },

  'super-fee': function (e, a) {
    var n = 0;
    djSupAllies(e).forEach(function (h) {
      var avant = h.pv;
      h.pv = h.pvMax;
      if (h.statut) { h.statut = null; }
      if (h.pv > avant) { djFlotte(e, h, '+' + (h.pv - avant), '#ec8fe6'); n++; }
    });
    djDit(e, 'Une lumière passe — l’équipe est remise sur pied.', 'bien');
    return true;
  },

  'super-dragon': function (e, a) {
    ['atk', 'def', 'spa', 'spd', 'spe'].forEach(function (q) { djCranPose(e, a, q, 2); });
    djDit(e, a.nom + ' rugit — tout monte d’un coup.', 'bien');
    return true;
  },

  'super-normal': function (e, a) {
    var cibles = djSupColles(e, a);
    if (!cibles.length) { djDit(e, 'Personne à portée — le coup ne part pas.', ''); return false; }
    var c = cibles[0];
    var pts = Math.round(djTotalDe(a.base, a.niveau) * 0.7);
    djDit(e, a.nom + ' frappe ' + c.nom + ' de toutes ses forces — ' + pts + ' dégâts.',
      a.k === 'joueur' ? 'bien' : 'mal');
    djSupBlesse(e, a, c, pts, '#e8edf5', true);
    return true;
  },

  /* LES TROIS QUI PRENNENT L'ETAGE ENTIER. Le gardien n'y echappe PAS : Antoine a tranche
   * qu'il n'avait pas besoin d'immunite — sa vie, ses niveaux et son escorte suffisent —
   * et qu'en echange il porterait son propre Super. */
  'super-poison': function (e, a) {
    var n = 0;
    djSupEnnemis(e).forEach(function (c) { if (djStatutPose(e, c, 'poison', 0)) n++; });
    djDit(e, n ? ('Une brume verte prend l’étage — ' + n + ' empoisonné' + (n > 1 ? 's' : '') + '.')
      : 'La brume se lève sur un étage vide.', n ? 'bien' : '');
    return n > 0;
  },
  'super-electrique': function (e, a) {
    var n = 0;
    djSupEnnemis(e).forEach(function (c) { if (djStatutPose(e, c, 'para', 0)) n++; });
    djDit(e, n ? ('L’étage crépite — ' + n + ' paralysé' + (n > 1 ? 's' : '') + '.')
      : 'L’éclair part dans le vide.', n ? 'bien' : '');
    return n > 0;
  },
  /* INSECTE — la secretion, c'est la VITESSE qui tombe, et le jeu sait deja faire ca
   * (`djCranPose`). Ecrire un cinquieme statut pour dire la meme chose aurait ajoute une
   * pastille, une usure et une regle de cumul pour rien. */
  'super-insecte': function (e, a) {
    var n = 0;
    djSupEnnemis(e).forEach(function (c) { if (djCranPose(e, c, 'spe', -2)) n++; });
    djDit(e, n ? ('Des fils collants couvrent l’étage — ' + n + ' ralenti' + (n > 1 ? 's' : '') + '.')
      : 'Les fils retombent dans le vide.', n ? 'bien' : '');
    return n > 0;
  },
  /* GLACE — le type que la liste d'Antoine n'avait pas. Elle fait ce que la glace fait
   * dans ces jeux : elle RALENTIT, et sur l'etage entier comme ses voisines de famille.
   * A confirmer avec lui (voir `docs/capacites.md`). */
  'super-glace': function (e, a) {
    var n = 0;
    djSupEnnemis(e).forEach(function (c) { if (djCranPose(e, c, 'spe', -2)) n++; });
    djDit(e, n ? ('Le sol gèle — ' + n + ' ennemi' + (n > 1 ? 's' : '') + ' pris dans la glace.')
      : 'Le gel se répand sur un étage vide.', n ? 'bien' : '');
    return n > 0;
  },

  /* SOL — six cases autour, cinq tours sans bouger ni agir. `c.bloque` est lu par
   * `djAgit` : un ennemi bloque consomme son tour et ne fait rien, exactement comme un
   * dormeur. */
  'super-sol': function (e, a) {
    var n = 0;
    djSupEnnemis(e).forEach(function (c) {
      if (Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) > 6) return;
      c.bloque = DJ_SUPER_TOURS;
      n++;
    });
    if (!n) { djDit(e, 'Le sol tremble pour personne.', ''); return false; }
    djDit(e, 'Le sol se referme — ' + n + ' ennemi' + (n > 1 ? 's' : '') + ' cloué sur place.', 'bien');
    return true;
  },

  /* TENEBRES — jusqu'a la fin de l'etage, et c'est pour ca que ca vit dans `e.supFin` :
   * `djPose` le remet a zero en posant l'etage suivant. La portee de vue des ennemis
   * tombe a une case (`djIA`). */
  'super-tenebres': function (e, a) {
    e.supFin = e.supFin || {};
    e.supFin.tenebres = 1;
    djDit(e, 'La lumière s’éteint — ils ne voient plus à un pas.', 'bien');
    return true;
  },

  /* VOL — se poser ailleurs dans l'etage. LA DESTINATION N'EST PAS CHOISIE : viser une
   * case demanderait un pointeur de case, qui n'existe pas (et la carte decouverte ne
   * traverse pas le reseau — voir `docs/capacites.md`). On tire donc une case libre
   * LOIN, dans une autre salle : c'est « ailleurs dans l'etage », sans l'ecran qu'il
   * faudrait pour le dire. */
  'super-vol': function (e, a) {
    var salles = (e.carte && e.carte.salles) || [];
    var cases = [];
    salles.forEach(function (s) {
      for (var y = s.y; y < s.y + s.h; y++) {
        for (var x = s.x; x < s.x + s.w; x++) {
          if (Math.max(Math.abs(x - a.x), Math.abs(y - a.y)) < 8) continue;
          if (!djPassable(e, x, y) || djActeurEn(e, x, y)) continue;
          cases.push({ x: x, y: y });
        }
      }
    });
    if (!cases.length) { djDit(e, 'Nulle part où se poser.', ''); return false; }
    var p = cases[Math.floor(Math.random() * cases.length)];
    djTeleporte(a, p.x, p.y);
    djDit(e, a.nom + ' s’envole et se repose plus loin.', 'bien');
    return true;
  },

  /* PSY — l'ennemi passe de notre cote pour six tours. Il garde son camp (`k`) : le
   * retourner casserait le ciblage de tout le monde, le comptage des K.O. et le solde.
   * C'est `c.charme` que lit `djIA` — il attaque alors les siens. */
  'super-psy': function (e, a) {
    var cibles = djSupEnnemis(e).filter(function (c) { return !c.boss && !c.charme; });
    if (!cibles.length) { djDit(e, 'Aucun esprit à prendre.', ''); return false; }
    cibles.sort(function (u, v) {
      return (Math.abs(u.x - a.x) + Math.abs(u.y - a.y)) - (Math.abs(v.x - a.x) + Math.abs(v.y - a.y));
    });
    var c = cibles[0];
    c.charme = 6;
    djDit(e, c.nom + ' se retourne contre les siens.', 'bien');
    return true;
  },

  /* METAL — un mur d'acier sur la case d'en face. Il est un ACTEUR : il occupe la case,
   * donc `djPassable` le refuse deja par `djActeurEn`, et il tombe quand on le casse.
   *
   * IL NE DOIT JAMAIS SCELLER L'ETAGE. On le pose, on verifie que l'escalier reste
   * joignable depuis chaque heros (`djChemin`), et on le retire sinon : un donjon dont la
   * sortie se mure est une partie perdue sans qu'on ait rien fait de mal. */
  'super-metal': function (e, a) {
    var d = DJ_SUP_DIRS[a.dir] || [0, 1];
    var x = a.x + d[0], y = a.y + d[1];
    if (!djPassable(e, x, y) || djActeurEn(e, x, y)) {
      djDit(e, 'Pas la place de dresser un mur ici.', '');
      return false;
    }
    var pv = Math.max(60, Math.round(djTotalDe(a.base, a.niveau) * 1.6));
    var mur = { k: 'mur', mur: true, joueur: 0, nom: 'Mur d’acier', espece: 'mur',
      num: 0, forme: '', niveau: a.niveau, pv: pv, pvMax: pv, moves: [],
      types: ['Steel'], base: a.base, x: x, y: y, ax: x, ay: y, dir: 0 };
    e.acteurs.push(mur);
    var bouche = djSupAllies(e).some(function (h) {
      return h !== mur && e.escalier && !djChemin(e, h.x, h.y, e.escalier.x, e.escalier.y);
    });
    if (bouche) {
      e.acteurs.splice(e.acteurs.indexOf(mur), 1);
      djDit(e, 'Le mur fermerait le seul passage — il ne tient pas.', '');
      return false;
    }
    djDit(e, 'Un mur d’acier sort du sol — ' + pv + ' PV.', 'bien');
    return true;
  },
};

function djBoutiqueEtage(e) {
  var haut = djProfondeur((e && e.palier) || 1);
  var fond = djFond(e);
  if (!(fond > haut)) return -1;
  var alea = djGraine(((e && e.graine) || 7) + 8677);
  return haut + Math.floor(alea() * (fond - haut));
}

/** LE MARCHAND. Un Kecleon, comme chez eux — et un NEUTRE : on ne le frappe pas, on
 *  marche dedans pour payer. */
function djMarchand(e, x, y) {
  if (!DJ_MONDE || !DJ_MONDE.especes || !DJ_MONDE.especes.kecleon) return null;
  var m = djActeur('kecleon', DJ_KECLEON_NIV, 'marchand', 0);
  if (!m) return null;
  m.marchand = true;
  m.x = x; m.y = y; m.ax = x; m.ay = y;
  return m;
}

/**
 * IL NOUS SUIT. Pose a chaque etage tant que `e.kecleonSuit` tient — c'est-a-dire
 * jusqu'a la fin de la descente : rien ne l'eteint, ni l'escalier, ni sa mort.
 *
 * POURQUOI MEME S'IL EST TOMBE : on l'abat a l'etage sept, on prend les marches, et
 * l'etage huit en remet un. C'est voulu — ce n'est pas un ennemi, c'est une consequence.
 * Chez eux non plus on ne « gagne » pas contre Kecleon : on fuit le donjon ou l'on paie.
 *
 * Il arrive dans la salle la PLUS LOIN de nous : sur les marches memes, il frapperait
 * avant qu'on ait vu l'etage, et deux actions par tour sur une equipe qui n'a pas encore
 * la main n'est plus une punition, c'est une embuscade.
 */
function djKecleonSuit(e) {
  if (!e || !e.kecleonSuit || !DJ_MONDE || !DJ_MONDE.especes || !DJ_MONDE.especes.kecleon) return null;
  var h = djHeros(e)[0];
  var salles = (e.carte && e.carte.salles) || [];
  var k = djActeur('kecleon', DJ_KECLEON_NIV, 'ennemi', 0);
  if (!k) return null;
  k.actions = DJ_KECLEON_ACTIONS;
  k.pv = k.pvMax;
  djApprendCharge('kecleon').then(function () { k.moves = djMovesDe('kecleon', k.niveau); });
  /* LA SALLE LA PLUS LOIN, et non « la premiere a six cases ou plus ». Le seuil etait
   * une condition : sur une carte ou aucune salle ne l'atteint, il ne venait PAS — une
   * poursuite qui s'evanouit en silence selon la forme de l'etage. On prend donc le
   * maximum de ce qui existe, avec deux cases pour plancher : colle au heros, il
   * frapperait deux fois avant qu'on ait vu l'etage. */
  var mieux = null, loin = -1;
  for (var i = 0; i < salles.length; i++) {
    var c = djCentre(salles[i]);
    if (!djPassable(e, c.x, c.y) || djActeurEn(e, c.x, c.y)) continue;
    var d = h ? Math.abs(c.x - h.x) + Math.abs(c.y - h.y) : 99;
    if (d > loin) { loin = d; mieux = c; }
  }
  if (!mieux || loin < 2) return null;
  k.x = mieux.x; k.y = mieux.y; k.ax = mieux.x; k.ay = mieux.y;
  e.acteurs.push(k);
  djDit(e, 'KECLEON vous a suivis jusqu’ici.', 'mal');
  return k;
}

/** Ce qu'on doit au marchand, tout compris. */
function djDoit(e) {
  return (e.sac || []).reduce(function (n, o) { return n + (o.du || 0); }, 0);
}

/** Est-on DANS la salle de la boutique ? */
function djDansBoutique(e, a) {
  var b = e && e.boutique;
  if (!b || !a) return false;
  return a.x >= b.x && a.x < b.x + b.w && a.y >= b.y && a.y < b.y + b.h;
}

/**
 * PAYER. On marche dans le marchand, il fait ses comptes. Pas de menu : le geste est
 * le meme que pour tout le reste du donjon, et un ecran de caisse a ouvrir serait la
 * seule chose du jeu qui ne se joue pas en marchant.
 */
function djPaie(e, a) {
  var du = djDoit(e);
  if (!du) {
    djDit(e, 'Kecleon vous salue. Rien à payer.', '');
    return;
  }
  if ((e.argent || 0) < du) {
    djDit(e, 'Kecleon secoue la tête : il manque ' + (du - (e.argent || 0)) + ' P.', 'mal');
    return;
  }
  e.argent -= du;
  (e.sac || []).forEach(function (o) { delete o.du; });
  djDit(e, a.nom + ' paie ' + du + ' P. Kecleon s’incline.', 'bien');
}

/** REVENDRE une case du sac — a la moitie du prix, et seulement au comptoir. */
function djVend(e, a, i) {
  var o = (e.sac || [])[i];
  if (!o || !djObjet(o)) return false;
  if (o.du) { djDit(e, 'Celui-là n’est pas encore payé.', 'mal'); return false; }
  var gain = Math.max(1, Math.round(djPrix(o) * DJ_REVENTE));
  e.sac.splice(i, 1);
  e.argent = (e.argent || 0) + gain;
  djDit(e, a.nom + ' vend ' + djObjetNom(o) + ' — +' + gain + ' P.', 'bien');
  return true;
}

/** Le marchand est-il a portee de comptoir ? C'est ce qui ouvre la revente. */
function djAuComptoir(e, a) {
  if (!e || !a) return false;
  return (e.acteurs || []).some(function (c) {
    return c.marchand && c.pv > 0
      && Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) <= 1;
  });
}

/**
 * LE VOL. Sortir de la salle avec un objet non paye, et Kecleon devient un ennemi de
 * niveau equipe + 5 qui frappe fort. On ne le verifie pas au pas mais A LA FIN DU TOUR
 * (`djPas`) : un heros peut etre pousse dehors par une trappe ou un Orbe de Rappel, et
 * c'est un vol quand meme — c'est la regle de chez eux, et elle est plus simple.
 */
function djVole(e) {
  if (!e.boutique || e.boutique.fache || !djDoit(e)) return false;
  var dehors = djEquipe(e).some(function (h) {
    return h.pv > 0 && !djDansBoutique(e, h);
  });
  if (!dehors) return false;
  e.boutique.fache = true;
  (e.acteurs || []).forEach(function (c) {
    if (!c.marchand) return;
    /* IL NE MEURT PAS ET NE RENAIT PAS : c'est le MEME acteur qui change de camp.
     * En faire naitre un second laisserait le premier au comptoir, et l'on paierait
     * tranquillement le vol qu'on est en train de commettre. */
    c.marchand = false;
    c.k = 'ennemi';
    c.niveau = DJ_KECLEON_NIV;
    // IL JOUE DEUX FOIS PAR TOUR. Dans la ROM il est si rapide qu'on ne le distance
    // pas ; ici la vitesse ne donne pas d'action en plus, c'est donc un champ a lui que
    // la boucle du tour relit (`djPas`).
    c.actions = DJ_KECLEON_ACTIONS;
    djStats(c);
    c.pv = c.pvMax;
    djApprendCharge(c.espece).then(function () { c.moves = djMovesDe(c.espece, c.niveau); });
  });
  /* ET IL SUIT A L'ETAGE SUIVANT. Prendre l'escalier etait la parade : on volait, on
   * courait aux marches, et la dette disparaissait avec l'etage. `e.kecleonSuit` vit sur
   * la DESCENTE — pas sur l'etage —, donc il repart avec nous a chaque fois
   * (`djKecleonSuit`, pose par `djPose`). */
  e.kecleonSuit = 1;
  djDit(e, 'KECLEON A TOUT VU ! Il se jette sur vous.', 'mal');
  return true;
}

/** LES TAS DE POKE poses sur l'etage. */
function djSousPose(e, etage, alea) {
  e.sous = {};
  var r = (typeof alea === 'function') ? alea : Math.random;
  var salles = (e.carte && e.carte.salles) || [];
  if (!salles.length) return;
  var combien = 3 + Math.floor(r() * 3);
  for (var i = 0; i < combien * 8 && Object.keys(e.sous).length < combien; i++) {
    var s = salles[Math.floor(r() * salles.length)];
    if (!s) break;
    var x = s.x + Math.floor(r() * s.w), y = s.y + Math.floor(r() * s.h);
    if (!djPassable(e, x, y) || djActeurEn(e, x, y)) continue;
    if (x === e.escalier.x && y === e.escalier.y) continue;
    if (e.sol[x + ',' + y] || e.sous[x + ',' + y]) continue;
    if (djDansBoutique(e, { x: x, y: y })) continue;   // on ne seme pas chez le marchand
    e.sous[x + ',' + y] = DJ_SOUS_MIN
      + Math.floor(r() * (DJ_SOUS_MAX - DJ_SOUS_MIN + 1)) + etage * 4;
  }
}

/** Ramasser un tas. La PIECE PORTE-BONHEUR se lit ici, et nulle part ailleurs. */
function djRamasseSous(e, a, x, y) {
  var cle = x + ',' + y;
  var somme = e.sous && e.sous[cle];
  if (!somme) return false;
  delete e.sous[cle];
  if (a.tenu && a.tenu.t === 'piece') somme = Math.round(somme * 1.5);
  e.argent = (e.argent || 0) + somme;
  djFlotte(e, a, '+' + somme + ' P', '#e0c24a');
  djDit(e, a.nom + ' ramasse ' + somme + ' P.', 'bien');
  return true;
}

/** LA BOUTIQUE : une salle, un marchand, un tapis d'objets a vendre. */
function djBoutiquePose(e, etage, alea) {
  e.boutique = null;
  if (etage !== djBoutiqueEtage(e)) return;
  var salles = (e.carte && e.carte.salles) || [];
  var r = (typeof alea === 'function') ? alea : Math.random;
  // ni la salle du depart — on tomberait dessus sans avoir marche — ni celle de
  // l'escalier, ou le tapis barrerait les marches.
  var choix = [];
  for (var i = 1; i < salles.length; i++) {
    var sa = salles[i];
    if (e.escalier.x >= sa.x && e.escalier.x < sa.x + sa.w
      && e.escalier.y >= sa.y && e.escalier.y < sa.y + sa.h) continue;
    if (sa.w >= 4 && sa.h >= 3) choix.push(sa);
  }
  if (!choix.length) return;
  var sal = choix[Math.floor(r() * choix.length)];
  e.boutique = { x: sal.x, y: sal.y, w: sal.w, h: sal.h, fache: false };
  var cx = sal.x + Math.floor(sal.w / 2), cy = sal.y + Math.floor(sal.h / 2);
  var m = djMarchand(e, cx, cy);
  if (!m) { e.boutique = null; return; }
  e.acteurs.push(m);
  /* UNE PLACE GARANTIE POUR UN SUPER (objectif 46). Il n'est PAS dans `DJ_TIRAGE` : au
   * tirage il y en aurait zero ou cinq, et l'equilibre de la capacite tient a ce qu'il y
   * en ait exactement un par descente — il n'y a qu'une boutique (`djBoutiqueEtage`).
   *
   * LE TIRAGE EST VRAIMENT ALEATOIRE parmi les 22 (tranche par Antoine : « pas grave »).
   * Une equipe de trois est eligible a six identifiants sur vingt-deux : sept boutiques sur
   * dix offriront un Super que personne ne peut porter. C'est assume — c'est ce qui le rend
   * precieux, et il reste revendable. */
  var ids = Object.keys(DJ_SUPER);
  for (var ks = 0; ks < 40; ks++) {
    var sx = sal.x + Math.floor(r() * sal.w), sy = sal.y + Math.floor(r() * sal.h);
    if (!djPassable(e, sx, sy) || djActeurEn(e, sx, sy) || e.sol[sx + ',' + sy]) continue;
    var su = djObjetNeuf(ids[Math.floor(r() * ids.length)], r);
    su.prix = djPrix(su);
    e.sol[sx + ',' + sy] = su;
    break;
  }
  var poses = 0;
  for (var k = 0; k < 40 && poses < DJ_BOUTIQUE_OBJETS; k++) {
    var x = sal.x + Math.floor(r() * sal.w), y = sal.y + Math.floor(r() * sal.h);
    if (!djPassable(e, x, y) || djActeurEn(e, x, y)) continue;
    if (e.sol[x + ',' + y]) continue;
    var o = djObjetNeuf(DJ_TIRAGE[Math.floor(r() * DJ_TIRAGE.length)], r);
    o.prix = djPrix(o);
    e.sol[x + ',' + y] = o;
    poses++;
  }
  djDit(e, 'Une boutique ! Kecleon tient le comptoir.', 'bien');
}

/* ============================================ LE HUB ENTRE DEUX DESCENTES ===
 *
 * Ce qui se passe QUAND ON REMONTE : on depense l'argent rapporte, on range ce qu'on ne
 * veut pas risquer, on repart. La Place Pokemon d'Explorers tient en trois comptoirs et
 * un bouton, et c'est tout ce qu'on en prend — ni histoire, ni ami-zones : le palier
 * reste le fil.
 *
 * TOUT EST ICI ET RIEN N'EST DANS L'ECRAN. Les gestes du hub sont des REGLES — un prix,
 * une capacite, ce que le marchand etale — et la maison veut qu'elles vivent dans ce
 * fichier meme quand le salon ne les appelle pas (il n'y a pas de hub en ligne : on
 * entre directement dans la descente). La raison est le BANC : une regle ecrite dans
 * `donjon-ecran.js` ne se verifie qu'a travers un faux DOM, celles-ci se verifient sur
 * un objet nu.
 *
 * ELLES NE LISENT AUCUN GLOBAL. Chacune recoit la sauvegarde (`sv`) en argument plutot
 * que d'aller chercher `DJ_SAUVE`, qui appartient a l'ecran : c'est la meme precaution
 * que le `typeof` de `djSolde`, en plus solide — on ne peut pas oublier un argument.
 */
var DJ_STOCK_CASES = 32;   // le stockage : quatre sacs. Il ne se perd pas quand on tombe.
var DJ_HUB_ETAL = 6;       // ce que la boutique du hub etale : trois fixes, trois tournants

/* LE FOND DE COMMERCE. Les trois baies sont TOUJOURS sur l'etal, et c'est un choix, pas
 * une commodite : le soin est la seule reponse aux degats qu'on prend, et une boutique
 * qui n'en aurait pas ce jour-la renverrait le joueur dans le donjon les mains vides —
 * il ne le lirait pas comme un tirage, mais comme un hub inutile. Le reste tourne avec le
 * palier : c'est ce qui donne envie de remonter voir. */
var DJ_HUB_FOND = ['oran', 'sitrus', 'pecha'];

/** Le sac garde par la sauvegarde. Il est cree a la demande : une sauvegarde d'avant le
 *  sac (ou effacee a la main) n'a ni l'un ni l'autre de ces deux champs. */
function djHubSac(sv) {
  if (!sv) return [];
  if (!Array.isArray(sv.sac)) sv.sac = [];
  return sv.sac;
}

/** Le STOCKAGE. C'est lui qui rend la defaite supportable (objectif 10) : le sac descend
 *  avec l'equipe et se perd avec elle, le stockage reste a la maison. */
function djHubStock(sv) {
  if (!sv) return [];
  if (!Array.isArray(sv.stock)) sv.stock = [];
  return sv.stock;
}

function djHubArgent(sv) { return Math.max(0, Math.round((sv && sv.argent) || 0)); }

/** Une copie d'objet, et rien de plus : le type de l'echarpe suit, l'ardoise de Kecleon
 *  (`o.du`) ne suit PAS — on n'achete pas au hub une dette contractee dans le donjon. */
function djObjetCopie(o) {
  var c = { t: o.t };
  if (o.ty) c.ty = o.ty;
  return c;
}

/**
 * CE QUE LA BOUTIQUE ETALE, tire sur le PALIER et non sur l'heure : deux ouvertures du
 * hub dans la meme soiree doivent montrer le meme etal, sinon on ferme et on rouvre
 * jusqu'a tomber sur l'orbe qu'on voulait. Il change quand le palier change — c'est le
 * seul moment ou l'on a merite de voir autre chose.
 */
function djHubEtal(sv) {
  var p = Math.max(1, Math.round((sv && sv.palier) || 1));
  var alea = djGraine(p * 7919 + 13);
  var l = [], vus = {};
  DJ_HUB_FOND.forEach(function (id) {
    if (!DJ_OBJETS[id]) return;
    vus[id] = 1;
    l.push(djObjetNeuf(id, alea));
  });
  for (var i = 0; i < DJ_TIRAGE.length * 8 && l.length < DJ_HUB_ETAL; i++) {
    var id2 = DJ_TIRAGE[Math.floor(alea() * DJ_TIRAGE.length)];
    if (vus[id2]) continue;
    vus[id2] = 1;
    l.push(djObjetNeuf(id2, alea));
  }
  return l;
}

/** Ou peut aller un objet de plus : le sac d'abord — c'est avec lui qu'on descend. */
function djHubPlace(sv) {
  if (djHubSac(sv).length < DJ_SAC_CASES) return 'sac';
  if (djHubStock(sv).length < DJ_STOCK_CASES) return 'stock';
  return '';
}

function djHubListe(sv, ou) { return ou === 'stock' ? djHubStock(sv) : djHubSac(sv); }

/**
 * ACHETER. L'etal ne se vide PAS : on peut prendre deux fois la meme baie sur la meme
 * ligne. C'est une boutique et non un tapis de donjon — un stock a tenir dans la
 * sauvegarde ferait de chaque achat une raison de plus de rouvrir le hub, sans rien
 * ajouter au choix.
 *
 * Elle rend `{ok, dit}` : le refus doit se LIRE. « Il manque 40 P » est une information,
 * un bouton qui ne reagit pas est un bug.
 */
function djHubAchete(sv, o) {
  var f = djObjet(o);
  if (!sv || !f) return { ok: false, dit: '' };
  var prix = djPrix(o);
  if (djHubArgent(sv) < prix) {
    return { ok: false, dit: 'Il manque ' + (prix - djHubArgent(sv)) + ' P.' };
  }
  var ou = djHubPlace(sv);
  if (!ou) return { ok: false, dit: 'Le sac et le stockage sont pleins.' };
  sv.argent = djHubArgent(sv) - prix;
  djHubListe(sv, ou).push(djObjetCopie(o));
  return { ok: true, dit: djObjetNom(o) + ' — ' + prix + ' P'
    + (ou === 'stock' ? ', rangé au stockage (sac plein).' : '.') };
}

/** REVENDRE, du sac ou du stockage, a la moitie du prix — `DJ_REVENTE`, le meme taux
 *  qu'au comptoir de Kecleon : deux moities differentes pour le meme objet selon
 *  l'endroit ou l'on se trouve, personne ne le retiendrait. */
function djHubVend(sv, ou, i) {
  var l = djHubListe(sv, ou), o = l[i];
  if (!o || !djObjet(o)) return { ok: false, dit: '' };
  var gain = Math.max(1, Math.round(djPrix(o) * DJ_REVENTE));
  l.splice(i, 1);
  sv.argent = djHubArgent(sv) + gain;
  return { ok: true, dit: djObjetNom(o) + ' vendu — +' + gain + ' P.' };
}

/** RANGER et RESSORTIR, un seul verbe : l'objet va la ou il n'est pas. Le refus dit
 *  LEQUEL des deux est plein — « ça ne marche pas » n'apprend rien. */
function djHubBouge(sv, ou, i) {
  var de = djHubListe(sv, ou), o = de[i];
  if (!o || !djObjet(o)) return { ok: false, dit: '' };
  var vers = ou === 'stock' ? 'sac' : 'stock';
  var a = djHubListe(sv, vers);
  var max = vers === 'stock' ? DJ_STOCK_CASES : DJ_SAC_CASES;
  if (a.length >= max) {
    return { ok: false, dit: vers === 'stock' ? 'Le stockage est plein.' : 'Le sac est plein.' };
  }
  de.splice(i, 1);
  a.push(o);
  return { ok: true, dit: djObjetNom(o) + (vers === 'stock' ? ' rangé au stockage.' : ' dans le sac.') };
}

/* ============================================= LES MISSIONS (objectif 8) ===
 *
 * Un tableau de TROIS missions au hub, renouvele a chaque retour de descente, et trois
 * formes seulement : ABATTRE N Pokemon d'une espece, RAPPORTER un objet nomme pose dans
 * les etages, RETROUVER un Pokemon perdu qui attend a un etage et qu'il faut ramener a la
 * sortie. Pas de Wonder Mail : on ne les echange avec personne, donc rien a coder ni a
 * lire.
 *
 * OU ELLES VIVENT, ET POURQUOI ICI. Le TABLEAU est un ecran (`djMissionsRend`, dans
 * `donjon-rendu.js`) mais la CONDITION DE REUSSITE est une regle, et elle vient donc dans
 * ce fichier : `lib/duo.js` charge `donjon-regles.js` tel quel, et le jour ou l'on
 * voudrait des missions en ligne il n'y aura rien a deplacer. C'est la meme raison que
 * les gestes du hub — et la meme forme : chaque geste recoit la SAUVEGARDE en argument
 * (`djMissionPrend(sv, m)`) plutot que d'aller chercher `DJ_SAUVE`, qui appartient a
 * l'ecran. On ne peut pas oublier un argument.
 *
 * TROIS CHOSES QUI NE SE DEVINENT PAS.
 *
 *  — LE TABLEAU EST TIRE SUR LE PALIER **ET** SUR LE NOMBRE DE DESCENTES
 *    (`sv.descentes`), exactement comme l'etal de la boutique est tire sur le palier : on
 *    ne doit pas pouvoir fermer et rouvrir le hub jusqu'a tomber sur la mission qu'on
 *    voulait. Il fallait un second compteur parce que `finis` ne monte QUE sur une
 *    descente gagnee : sans lui, tomber trois fois de suite rendait trois fois le meme
 *    tableau, et « renouvelees a chaque retour de descente » devenait faux precisement
 *    quand on avait besoin d'autre chose.
 *  — CE QU'ON A PRIS SURVIT A UNE DESCENTE RATEE (`sv.missions`), et c'est la feuille
 *    d'objectifs qui le demande. L'AVANCEMENT, lui, ne survit pas : il vit sur la partie
 *    (`e.missions`, pose par `djMissionsPose`), et une descente perdue le laisse tomber
 *    avec le sac. La mission se reprend au tour suivant, elle ne se re-accepte pas.
 *  — UNE SEULE « RETROUVER » A LA FOIS, et ce n'est pas un plafond arbitraire : l'equipe
 *    plafonne a trois (`djPlaceLibre`), donc il n'y a qu'UNE place pour un suiveur. En
 *    accepter deux serait promettre une mission qu'aucune regle ne permet de remplir.
 */

var DJ_MISSIONS = 6;          // ce que le tableau affiche
var DJ_MISSION_PORTE = 3;     // ... et ce qu'on emporte au plus, tableau apres tableau
/* UNE SUR DEUX EST UN SAUVETAGE. C'est la seule forme qui RAMENE quelqu'un — le perdu
 * suit, ressort avec l'equipe et devient jouable une fois sur deux —, donc la seule qui
 * fasse grandir le rayon. A une offre sur trois tirée au hasard, on pouvait ouvrir le
 * tableau trois fois de suite sans en voir une.
 *
 * ET C'EST POSSIBLE DEPUIS QU'UNE MISSION APPARTIENT A UN DONJON. La regle d'avant — une
 * seule « retrouver » au carnet — venait de la place de suiveur, qui est UNIQUE : deux
 * perdus a escorter dans la meme descente, c'est une promesse qu'aucune regle ne peut
 * tenir. Mais deux perdus dans DEUX donjons differents ne se croisent jamais, puisque
 * seules les missions du donjon ou l'on descend descendent (`djMissionsPose`). Le plafond
 * porte donc sur le DONJON, pas sur le carnet. */
var DJ_MISSION_SAUVE = 0.5;   // la part du tableau reservee aux sauvetages

/* LES TROIS FORMES. La couleur est celle de la pastille du rang, et elle est reprise a
 * ce qui existe : le saumon des ennemis pour ABATTRE, le vert des baies pour RAPPORTER,
 * le violet du dormeur pour RETROUVER — qui est litteralement un neutre qu'on va
 * chercher. Une quatrieme teinte n'aurait rien appris. */
var DJ_MISSION_FORMES = {
  battre: { nom: 'ABATTRE', col: '#ff8a7a' },
  rapporter: { nom: 'RAPPORTER', col: '#6fbf5a' },
  retrouver: { nom: 'RETROUVER', col: '#8a7ad6' },
};

/* CE QUE CA PAIE. La base monte avec le palier — une mission de palier 10 se joue dix
 * etages plus bas, sur des ennemis dix niveaux plus hauts — et la forme la module :
 * ABATTRE paie au nombre de tetes, RETROUVER paie le plus parce que c'est le seul detour
 * qui demande de RESSORTIR avec quelque chose. L'ordre de grandeur est celui des tas de
 * Poke au sol (18 a 90) multiplie par une poignee : une mission doit valoir plusieurs
 * fouilles d'etage, sinon on ne la prend pas. */
var DJ_MISSION_PAIE = 70;      // au palier 1
var DJ_MISSION_PALIER = 30;    // ... et par palier de plus
var DJ_MISSION_PRIME = 0.34;   // « parfois un objet » : une mission sur trois
var DJ_MISSION_RECRUTE = 0.5;  // une « retrouver » sur deux rend le Pokemon recrutable

function djMissionPaie(k, n, palier) {
  var base = DJ_MISSION_PAIE + DJ_MISSION_PALIER * (Math.max(1, Math.round(palier || 1)) - 1);
  if (k === 'battre') return Math.round(base * (0.6 + 0.3 * Math.max(1, n || 1)));
  if (k === 'rapporter') return Math.round(base * 1.1);
  return Math.round(base * 1.6);
}

/** Les especes qu'on peut CROISER au palier p — le pot du biome, filtre sur ce que le dex
 *  connait vraiment. Une mission qui nommerait une espece absente du donjon serait
 *  impossible a remplir, et rien ne le dirait. */
function djMissionEspeces(palier) {
  var b = (typeof djBiome === 'function') ? djBiome(palier) : 'grotte';
  var pool = (DJ_MONDE && DJ_MONDE.biomes && DJ_MONDE.biomes[b]) || [];
  return pool.filter(function (id) { return !!djFiche(id); });
}

/** Le nom lisible d'une espece, ou son identifiant a defaut. */
function djEspeceNom(id) { var f = djFiche(id); return (f && f.m) || id || '?'; }

/** La liste des missions PRISES, creee a la demande : une sauvegarde d'avant l'objectif 8
 *  n'a pas ce champ, et une relecture du disque a pu le rendre douteux. */
function djMissionsPrises(sv) {
  if (!sv) return [];
  if (!Array.isArray(sv.missions)) sv.missions = [];
  return sv.missions;
}

function djMissionDescentes(sv) { return Math.max(0, Math.round((sv && sv.descentes) || 0)); }

/** Une copie, champ par champ — elle part dans `localStorage` et revient dans une partie :
 *  recopier l'objet entier ferait voyager l'avancement d'une descente dans la sauvegarde. */
function djMissionCopie(m) {
  var c = { id: String(m.id), k: m.k, nom: m.nom || '', paie: Math.max(0, Math.round(m.paie || 0)) };
  if (m.espece) c.espece = m.espece;
  if (m.objet) c.objet = m.objet;
  if (m.oty) c.oty = m.oty;
  if (m.n) c.n = Math.max(1, Math.round(m.n));
  if (m.rang) c.rang = Math.max(1, Math.round(m.rang));
  // LE DONJON FAIT PARTIE DE LA MISSION, au meme titre que l'espece ou l'objet : sans lui
  // elle se remplirait n'importe ou, et c'est precisement ce qu'on vient de retirer.
  if (m.palier) c.palier = Math.max(1, Math.round(m.palier));
  if (m.prime) c.prime = m.prime;
  if (m.recrute) c.recrute = 1;
  return c;
}

/** Relue du disque, en se mefiant d'elle comme du sac : c'est du `localStorage`. Une
 *  forme inconnue, une espece que le dex ne connait plus, un objet retire du catalogue —
 *  la mission est jetee plutot que de rester au carnet sans pouvoir se remplir. */
function djMissionRelue(m) {
  if (!m || typeof m !== 'object' || !DJ_MISSION_FORMES[m.k] || !m.id) return null;
  if (m.k === 'rapporter' && !DJ_OBJETS[m.objet]) return null;
  /* ET SANS DONJON, ELLE NE VA NULLE PART. Les missions d'avant le bourg n'en portaient
   * pas — elles se remplissaient dans la premiere descente venue. Les garder voudrait
   * dire les rattacher au hasard a un donjon qu'on n'a pas choisi ; le tableau se
   * renouvelle a chaque retour, on les jette. */
  if (!m.palier) return null;
  if (m.prime && !DJ_OBJETS[m.prime]) return null;
  return djMissionCopie(m);
}

/**
 * LE TABLEAU. Trois offres, tirees sur le palier et le nombre de descentes — donc stables
 * tant qu'on n'est pas redescendu, et differentes des qu'on remonte.
 *
 * Elle est PURE et rend des objets neufs a chaque appel : le rendu la rappelle a chaque
 * dessin, et rendre le meme tableau que la fois d'avant permet de comparer les
 * identifiants pour savoir ce qui est deja pris.
 */
function djMissionsEtal(sv) {
  var p = Math.max(1, Math.round((sv && sv.palier) || 1));
  var d = djMissionDescentes(sv);
  var alea = djGraine(p * 7919 + d * 104729 + 29);
  var l = [], formes = ['battre', 'rapporter', 'retrouver'];
  /* LES DONJONS QUI ONT DEJA LEUR SAUVETAGE. Un par donjon : deux offres de sauvetage
   * dans le meme donjon ne pourraient pas se prendre ensemble, et deux lignes qu'on ne
   * peut pas accepter toutes les deux se lisent comme un bug. */
  var sauves = {};
  var combienSauve = Math.round(DJ_MISSIONS * DJ_MISSION_SAUVE);
  for (var i = 0; i < DJ_MISSIONS; i++) {
    /* CHAQUE OFFRE EST CELLE D'UN DONJON, ET D'UN SEUL — tire parmi les OUVERTS, jamais
     * au-dela : une mission dans un donjon qu'on ne peut pas atteindre est une ligne
     * qu'on lit trois fois avant de comprendre qu'elle ne se prendra jamais.
     *
     * LA PREMIERE EST TOUJOURS CELLE DU DONJON DU JOUR. Au palier 20, un tirage uniforme
     * donnerait une chance sur vingt de proposer quelque chose a faire la ou l'on va
     * justement descendre — on repartirait du bourg le carnet vide. Les deux autres
     * invitent a redescendre ailleurs, ce qui est tout l'interet d'avoir rouvert les
     * anciens donjons. */
    var mp = i === 0 ? p : 1 + Math.floor(alea() * p);
    /* LE SAUVETAGE PASSE AVANT LE TIRAGE pour les premieres offres — et seulement si ce
     * donjon-la n'a pas deja le sien. Au tout debut, un seul donjon est ouvert : il n'y
     * aura donc qu'un sauvetage, et c'est juste — il n'y a qu'une place de suiveur. */
    var veutSauver = Object.keys(sauves).length < combienSauve && !sauves[mp];
    /* ET TOUT LE RESTE SE LIT SUR CE DONJON-LA : l'espece vient du pot de SON biome, le
     * rang de SA longueur, la paie de SON palier. C'est ce qui fait disparaitre le
     * « hors de ce donjon » qu'on affichait sur une mission devenue infaisable — elle ne
     * peut plus l'etre, puisqu'elle ne descend que la ou elle a ete ecrite. */
    var especes = djMissionEspeces(mp);
    var long = Math.max(2, djLongueur(mp));
    var k = veutSauver ? 'retrouver' : formes[Math.floor(alea() * formes.length)];
    // UN SEUL SAUVETAGE PAR DONJON : il n'y a qu'une place de suiveur, et deux offres
    // qu'on ne peut pas prendre ensemble se lisent comme un bug.
    if (k === 'retrouver' && sauves[mp]) k = alea() < 0.5 ? 'battre' : 'rapporter';
    // SANS DEX, PAS D'ESPECE A NOMMER : on retombe sur la seule forme qui n'en demande
    // pas. C'est le cas du banc, et celui d'un monde qui n'a pas fini d'arriver.
    if ((k === 'battre' || k === 'retrouver') && !especes.length) k = 'rapporter';
    if (k === 'retrouver') sauves[mp] = 1;
    var m = { id: 'm' + p + '.' + d + '.' + i, k: k, palier: mp };
    if (k === 'battre') {
      m.espece = especes[Math.floor(alea() * especes.length)];
      m.nom = djEspeceNom(m.espece);
      m.n = 2 + Math.floor(alea() * 3);          // deux a quatre tetes
    } else if (k === 'rapporter') {
      /* L'OBJET EST FABRIQUE ENTIER ICI, sur le tirage du tableau — pas seulement son
       * identifiant. L'ECHARPE est le seul du catalogue dont le nom depend d'un sous-type
       * (`o.ty`, fige a la fabrication) : une mission qui demanderait « une Écharpe » et un
       * etage qui poserait « une Écharpe Feu » ne se liraient pas comme la meme chose, et
       * l'on chercherait la premiere en marchant sur la seconde. */
      var o = djObjetNeuf(DJ_TIRAGE[Math.floor(alea() * DJ_TIRAGE.length)], alea);
      m.objet = o.t;
      if (o.ty) m.oty = o.ty;
      m.nom = djObjetNom(o);
      m.rang = 1 + Math.floor(alea() * (long - 1));
    } else {
      m.espece = especes[Math.floor(alea() * especes.length)];
      m.nom = djEspeceNom(m.espece);
      m.rang = 1 + Math.floor(alea() * (long - 1));
      if (alea() < DJ_MISSION_RECRUTE) m.recrute = 1;
    }
    m.paie = djMissionPaie(k, m.n, mp);
    // « PARFOIS UN OBJET » : une fois sur trois, et le tirage ordinaire du donjon — il n'y
    // a pas de recompense que la boutique ne vendrait pas, c'est le donjon qu'on paie.
    if (alea() < DJ_MISSION_PRIME) m.prime = DJ_TIRAGE[Math.floor(alea() * DJ_TIRAGE.length)];
    l.push(m);
  }
  return l;
}

/** L'ETAGE d'une mission, dit en clair AVANT de descendre — comme un Wonder Mail annonce
 *  « B7F ». Il est garde en RANG dans le donjon (`m.rang`) et non en numero d'etage : le
 *  palier avance, la profondeur avec lui, et un numero fige designerait un etage qu'on ne
 *  traverse plus. */
function djMissionEtageDe(palier, m) {
  if (!m || !m.rang) return 0;
  return djProfondeur(Math.max(1, Math.round(palier || 1))) + m.rang - 1;
}

/** Ce qu'une mission demande, en une ligne — le meme texte au tableau, au journal et sur
 *  la carte de fin. Ecrit ici et pas dans le rendu : le journal est une regle. */
function djMissionTitre(m) {
  if (!m) return '';
  var quoi = m.k === 'battre' ? ('Abattre ' + (m.n || 1) + ' ' + (m.nom || '?'))
    : m.k === 'rapporter' ? ('Rapporter ' + (m.nom || '?'))
      : ('Retrouver ' + (m.nom || '?'));
  /* ET LE DONJON EST DANS L'ENONCE, pas dans une ligne a cote. Depuis le bourg on choisit
   * ou l'on descend : une mission qui ne dit pas DANS QUEL donjon elle se remplit ne se
   * lit plus — on la prend, on part ailleurs, et rien n'arrive. Le nom est recalcule a
   * l'affichage (`djDonjonNom`) et non garde dans la mission : c'est une fonction du
   * palier, le stocker ferait deux verites pour une seule chose. */
  var ou = m.palier && typeof djDonjonNom === 'function' ? djDonjonNom(m.palier) : '';
  return ou ? (quoi + '  ·  ' + ou) : quoi;
}

/* ------------------------------------------------- PRENDRE, LACHER --------- */

function djMissionPrise(sv, id) {
  return djMissionsPrises(sv).some(function (m) { return m.id === id; });
}

/**
 * PRENDRE UNE MISSION. Comme les gestes du hub, elle rend `{ok, dit}` : un refus doit se
 * LIRE — « une seule a retrouver » est une information, un bouton qui ne reagit pas est
 * un bug.
 */
function djMissionPrend(sv, m) {
  if (!sv || !m || !DJ_MISSION_FORMES[m.k]) return { ok: false, dit: '' };
  var l = djMissionsPrises(sv);
  if (djMissionPrise(sv, m.id)) return { ok: false, dit: 'Celle-là est déjà au carnet.' };
  if (l.length >= DJ_MISSION_PORTE) {
    return { ok: false, dit: DJ_MISSION_PORTE + ' missions à la fois, pas plus.' };
  }
  /* UN SEUL SAUVETAGE PAR DONJON, et non plus un seul en tout. La place de suiveur est
   * unique, mais elle ne l'est que PENDANT une descente : deux perdus dans deux donjons
   * differents ne se croisent jamais, puisque seules les missions du donjon ou l'on
   * descend descendent. Le carnet peut donc en porter plusieurs — un par donjon. */
  if (m.k === 'retrouver' && l.some(function (x) {
    return x.k === 'retrouver' && +x.palier === +m.palier;
  })) {
    return { ok: false,
      dit: 'Un seul à retrouver par donjon : il n’y a qu’une place dans l’équipe.' };
  }
  l.push(djMissionCopie(m));
  return { ok: true, dit: djMissionTitre(m) + ' — acceptée.' };
}

/** LACHER. Sans elle, une mission qu'on n'arrive pas a remplir occupe une des trois places
 *  pour toujours — et le tableau se renouvelant a chaque descente, on ne pourrait meme plus
 *  la retrouver pour comprendre pourquoi. */
function djMissionLache(sv, id) {
  var l = djMissionsPrises(sv);
  for (var i = 0; i < l.length; i++) {
    if (l[i].id !== id) continue;
    var m = l.splice(i, 1)[0];
    return { ok: true, dit: djMissionTitre(m) + ' — abandonnée.' };
  }
  return { ok: false, dit: '' };
}

/* ------------------------------------- LA DESCENTE : POSER, COMPTER -------- */

/**
 * LES MISSIONS PRISES, RECOPIEES DANS LA PARTIE. C'est l'ECRAN qui appelle cette
 * fonction (`djLance`), parce que c'est lui qui tient la sauvegarde — le salon, lui,
 * n'a rien a recopier et ses parties en ligne descendent sans mission, comme elles
 * descendent sans sac.
 *
 * SEULES DESCENDENT LES MISSIONS DE CE DONJON-LA (`m.palier`). Le carnet en porte trois,
 * prises dans trois donjons differents : les poser toutes sèmerait l'objet d'une mission
 * de la Forêt dans le Mont Braise, et compterait les tetes d'un contrat qu'on n'est pas
 * venu remplir. Les autres ne bougent pas du carnet — on y redescendra.
 *
 * Une mission SANS donjon ne descend donc nulle part. Il n'en existe plus : l'etal les lie
 * toutes, et `djMissionRelue` jette celles d'avant le bourg.
 *
 * L'etage est RECALCULE ici depuis le rang et le palier DE LA MISSION. Jamais celui du
 * gardien — on y entre pour se battre, pas pour fouiller —, c'est la meme borne que le
 * dormeur.
 */
function djMissionsPose(e, liste) {
  if (!e) return [];
  var ici = Math.max(1, Math.round(e.palier || 1));
  var haut = djProfondeur(ici);
  var fond = djFond(e);
  var plafond = fond > haut ? fond - 1 : haut;
  /* ET UN SEUL SAUVETAGE DESCEND, quoi qu'il arrive. Le tableau n'en offre qu'un par
   * donjon et `djMissionPrend` refuse le second, donc le cas ne devrait pas exister —
   * mais le carnet vient du disque, et il a pu etre ecrit par une version d'avant. Deux
   * perdus a escorter dans la meme descente, c'est une promesse qu'aucune regle ne peut
   * tenir : il n'y a qu'UNE place de suiveur. */
  var sauve = 0;
  e.missions = (liste || []).filter(function (m) {
    if (!m || !m.palier || Math.max(1, Math.round(m.palier)) !== ici) return false;
    if (m.k !== 'retrouver') return true;
    if (sauve) return false;
    sauve = 1;
    return true;
  }).map(function (m) {
    var c = djMissionCopie(m);
    c.fait = 0;
    c.suit = 0;
    if (c.rang) c.etage = Math.max(haut, Math.min(plafond, djMissionEtageDe(ici, c)));
    return c;
  });
  djMissionsDit(e, (liste || []).length);
  return e.missions;
}

/**
 * LE CARNET S'ANNONCE EN ARRIVANT, ET C'EST UN GARDE-FOU, PAS UN CONFORT.
 *
 * Tant que TOUTES les missions descendaient, le silence n'existait pas : on finissait
 * toujours par tomber sur la ligne « X attend a cet etage ». Depuis qu'une mission
 * appartient a un donjon, ne rien voir de toute une descente est un etat NORMAL — celui
 * ou l'on porte trois contrats pour trois autres donjons — et il se lit exactement comme
 * une panne. Antoine l'a signale le jour meme : mission acceptee, descente entiere, pas
 * un mot.
 *
 * On le dit donc des la premiere seconde : ce qui descend avec nous et a quel etage, et
 * combien de contrats attendent ailleurs. Ecrit dans les REGLES, donc au journal des deux
 * ecrans, et pas dans un coin de l'arcade.
 */
function djMissionsDit(e, combien) {
  var ici = (e.missions || []).length;
  var ailleurs = Math.max(0, Math.round(combien || 0) - ici);
  if (!ici && !ailleurs) return;
  if (ici) {
    (e.missions || []).forEach(function (m) {
      djDit(e, 'Carnet : ' + djMissionTitre(m)
        + (m.etage ? ' — étage ' + m.etage + '.' : '.'), 'bien');
    });
  } else {
    /* LE CAS QUI SE LIT COMME UN BUG, et le seul qui ait besoin d'une phrase entiere :
     * on porte des missions, on descend, et rien n'arrivera. Il faut dire POURQUOI, sinon
     * on fouille neuf etages pour quelque chose qui n'y est pas. */
    djDit(e, 'Carnet : aucune mission dans ce donjon — ' + ailleurs
      + ' en attente ailleurs.', 'mal');
    return;
  }
  if (ailleurs) {
    djDit(e, '... et ' + ailleurs + ' autre(s) au carnet, pour d’autres donjons.', '');
  }
}

function djMissionDe(e, id) {
  var l = (e && e.missions) || [];
  for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
  return null;
}

/** Une case libre pour ce qu'une mission depose : jamais la premiere salle — on le
 *  trouverait sans avoir marche —, jamais les marches, jamais une case deja prise. La
 *  meme regle que le dormeur, et le meme balayage. */
function djMissionPlace(e, r) {
  var c = e.carte;
  var salles = (c && c.salles) || [];
  var places = [];
  for (var si = 1; si < salles.length; si++) {
    var s = salles[si];
    for (var y = s.y; y < s.y + s.h; y++) {
      for (var x = s.x; x < s.x + s.w; x++) {
        if (x === e.escalier.x && y === e.escalier.y) continue;
        if (!djPassable(e, x, y) || djActeurEn(e, x, y)) continue;
        if (djSolEn(e, x, y)) continue;
        places.push({ x: x, y: y });
      }
    }
  }
  if (!places.length) return null;
  return places[Math.floor(r() * places.length)];
}

/** LE POKEMON PERDU. Il est un NEUTRE comme le dormeur (`djNeutre` le lit par `dormeur`) :
 *  personne ne le vise, un rayon lui passe par-dessus, `djPas` ne le joue pas, et marcher
 *  dedans le fait suivre au lieu de le frapper. Il ne DORT pas, lui : il attend. */
function djPerdu(e, m, etage) {
  if (!m || !m.espece) return null;
  var niv = Math.max(2, djNiveauCible(e, etage));
  var a = djActeur(m.espece, niv, 'dormeur', 0);
  djApprendCharge(m.espece).then(function () { a.moves = djMovesDe(m.espece, a.niveau); });
  a.dormeur = true;
  a.dort = 0;
  a.perdu = m.id;
  // CE QU'IL DEVIENT EN RESSORTANT, decide ici et non au solde : `djSolde` parcourt
  // l'equipe et n'a pas la mission sous la main. Sans mission recrutable, il rentre chez
  // lui — il nous a suivis, il ne nous appartient pas.
  a.garde = !!m.recrute;
  return a;
}

/** CE QUE LES MISSIONS SEMENT DANS UN ETAGE. Appelee par `djPose`, APRES `djObjetPose`
 *  (qui refait `e.sol` de zero) et apres le dormeur : l'objet d'une mission ne doit pas
 *  etre efface par le semis ordinaire, et le perdu ne doit pas naitre sur ses pieds. */
function djMissionsSeme(e, etage, alea) {
  var r = (typeof alea === 'function') ? alea : Math.random;
  (e.missions || []).forEach(function (m) {
    if (m.etage !== etage) return;
    if (m.k === 'rapporter') {
      var q = djMissionPlace(e, r);
      if (!q) return;
      var pose = { t: m.objet, m: m.id };
      if (m.oty) pose.ty = m.oty;
      e.sol[q.x + ',' + q.y] = pose;
      djDit(e, 'Mission : ' + djObjetNom(pose) + ' est quelque part à cet étage.', 'bien');
    } else if (m.k === 'retrouver' && !m.suit) {
      /* ET S'IL N'Y A NI PLACE NI POKEMON, ON LE DIT. Les deux sorties etaient MUETTES :
       * un etage sans case libre dans ses salles secondaires, ou une espece que le dex
       * ne sert pas, et la mission de la descente n'existait tout simplement pas — on
       * fouillait l'etage annonce de bout en bout. */
      var p = djMissionPlace(e, r);
      var a = p ? djPerdu(e, m, etage) : null;
      if (!p || !a) {
        djDit(e, 'Mission : ' + (m.nom || 'le perdu')
          + ' était attendu ici, et il est introuvable. Le carnet le garde.', 'mal');
        return;
      }
      a.x = p.x; a.y = p.y; a.ax = p.x; a.ay = p.y;
      e.acteurs.push(a);
      djDit(e, 'Mission : ' + a.nom + ' attend à cet étage. Un pas contre lui et il suit.', 'bien');
    }
  });
}

/** UN ENNEMI ABATTU, COMPTE. Appelee depuis `djFrappe`, la ou l'experience se distribue :
 *  c'est le seul endroit qui vaille des deux cotes du reseau. Et ca SE DIT — un compteur
 *  qui monte sans une ligne de journal, on ne sait pas qu'il existe. */
function djMissionTue(e, victime) {
  if (!e || !victime) return;
  (e.missions || []).forEach(function (m) {
    if (m.k !== 'battre' || m.espece !== victime.espece) return;
    if ((m.fait || 0) >= (m.n || 1)) return;
    m.fait = (m.fait || 0) + 1;
    djDit(e, 'Mission : ' + m.fait + '/' + m.n + ' ' + m.nom
      + (m.fait >= m.n ? ' — remplie !' : '.'), 'bien');
  });
}

/**
 * LA CONDITION DE REUSSITE — c'est ELLE que la feuille d'objectifs voulait dans les
 * regles, et elle ne lit que la partie : rien de `DJ_SAUVE`, rien d'un ecran.
 *
 * RAPPORTER se lit sur la MARQUE de l'objet (`o.m`), pas sur son type : sans ca, une Baie
 * Sitrus achetee au hub avant de descendre remplirait une mission « rapporter une Baie
 * Sitrus » sans avoir fouille un seul etage. `djObjetCopie` ne recopie que `t` et `ty`,
 * donc un achat ne peut PAS porter cette marque.
 */
function djMissionFinie(e, m) {
  if (!e || !m) return false;
  if (m.k === 'battre') return (m.fait || 0) >= (m.n || 1);
  if (m.k === 'rapporter') {
    return ((e.sac || []).some(function (o) { return !!o && o.m === m.id; }));
  }
  if (m.k === 'retrouver') {
    // IL SUFFIT QU'IL SOIT LA. Un suiveur K.O. redescend avec l'equipe et repart a 30 %
    // des PV a l'etage suivant (`djPose`) : exiger qu'il soit debout a la seconde ou le
    // gardien tombe punirait un coup de Seisme au mauvais moment.
    return djEquipe(e).some(function (a) { return !!a && a.perdu === m.id; });
  }
  return false;
}

/** LES MISSIONS REMPLIES, en clair, AVANT toute lecture de la sauvegarde : c'est la meme
 *  precaution que la facture de la defaite (`djPerte`), et pour la meme raison — elle doit
 *  pouvoir arriver chez l'ami, qui n'a pas de `DJ_SAUVE`. */
function djMissionsFaites(e) {
  var l = [];
  ((e && e.missions) || []).forEach(function (m) {
    if (!djMissionFinie(e, m)) return;
    l.push({ id: m.id, k: m.k, titre: djMissionTitre(m), paie: Math.max(0, Math.round(m.paie || 0)),
      prime: m.prime || '', recrute: (m.k === 'retrouver' && m.recrute) ? 1 : 0 });
  });
  return l;
}

/** ETRE PAYE AU RETOUR — sur la sauvegarde qu'on lui PASSE, comme les gestes du hub. Elle
 *  credite l'argent, range la prime la ou il y a de la place (le sac d'abord, c'est avec
 *  lui qu'on redescend) et RETIRE la mission du carnet : une mission payee deux fois
 *  serait une machine a sous. */
function djMissionsPaie(sv, faites) {
  if (!sv) return null;
  var bilan = { argent: 0, objets: [] };
  (faites || []).forEach(function (f) {
    if (!f) return;
    sv.argent = djHubArgent(sv) + Math.max(0, Math.round(f.paie || 0));
    bilan.argent += Math.max(0, Math.round(f.paie || 0));
    if (f.prime && DJ_OBJETS[f.prime]) {
      var ou = djHubPlace(sv);
      if (ou) {
        djHubListe(sv, ou).push(djObjetNeuf(f.prime));
        bilan.objets.push(f.prime);
      }
    }
    var l = djMissionsPrises(sv);
    for (var i = l.length - 1; i >= 0; i--) if (l[i].id === f.id) l.splice(i, 1);
  });
  return bilan;
}

/* ============================================================== LES PIEGES ===
 * Ils sont INVISIBLES tant qu'on n'a pas marche dessus — c'est ce qui en fait des pieges
 * et pas des obstacles. Une fois declenches ils restent affiches : on ne refait pas deux
 * fois la meme erreur au meme endroit, et c'est une information qui se partage a deux.
 */
var DJ_PIEGES = {
  pics: { nom: 'pics', col: '#c0433a' },
  sommeil: { nom: 'gaz soporifique', col: '#8a7ad6' },
  bond: { nom: 'trappe', col: '#4cc2ff' },
  alarme: { nom: 'alarme', col: '#d29922' },
  /* LES QUATRE AJOUTES (objectif 18). Deux de la liste n'ont PAS ete ecrits, et c'est
   * volontaire : le « teleporteur » est deja la sous le nom de TRAPPE (elle repose le
   * heros ailleurs sur l'etage, ce qui est exactement un teleporteur), et
   * l'« invocation » sous celui d'ALARME (deux ennemis naissent autour de la case). Les
   * ecrire aurait donne deux paires de jumeaux qu'aucun joueur n'aurait distinguees. La
   * « boue » attend l'objectif 13 : elle retire un cran d'Attaque, et les crans de stats
   * n'existent pas encore. */
  explosion: { nom: 'explosion', col: '#ff7a3d' },
  pp: { nom: 'piège à PP', col: '#5b6b83' },
  nuee: { nom: 'nuée de spores', col: '#8fbf8a' },
  vent: { nom: 'courant d\'air', col: '#7ec8ff' },
};

function djPiege(e, x, y) { return (e.pieges && e.pieges[x + ',' + y]) || null; }

/** Ce qu'un piege fait. Aucun ne tue : perdre une partie a deux sur une case invisible
 *  serait une punition, pas une surprise. */
function djDeclenche(e, a, x, y) {
  var p = djPiege(e, x, y);
  if (!p || p.vu === 2) return;
  /* LEVITATION NE POSE PAS LE PIED (objectif 14). Le piege est quand meme MARQUE : il
   * apparait sur la carte et il est consomme, comme celui sur lequel on marche. Le
   * cacher aurait fait un talent qui ne se voit pas — et le laisser arme en aurait fait
   * un talent qui ne sert qu'a soi, le coequipier tombant dedans au tour suivant. */
  if (djTalentVole(a, p.t)) {
    p.vu = 2;
    djDit(e, a.nom + ' lévite : le piège ne se déclenche pas.', '');
    return;
  }
  p.vu = 2;
  if (p.t === 'pics') {
    var d = Math.max(2, Math.round(a.pvMax * 0.12));
    a.pv = Math.max(1, a.pv - d);
    a.touche = Date.now();
    // le cas type : personne a l'horizon, et pourtant on vient de perdre des PV
    djBlesse(e);
    djFlotte(e, a, '−' + d, '#ff9d8a');
    djDit(e, a.nom + ' marche sur des pics. −' + d + ' PV.', 'mal');
  } else if (p.t === 'sommeil') {
    a.dort = 3;
    djDit(e, a.nom + ' respire un gaz soporifique et s\'endort.', 'mal');
  } else if (p.t === 'bond') {
    var libres = [];
    for (var yy = 0; yy < e.carte.h; yy++) for (var xx = 0; xx < e.carte.w; xx++) {
      if (djPassable(e, xx, yy) && !djActeurEn(e, xx, yy)) libres.push([xx, yy]);
    }
    if (libres.length) {
      var c = libres[Math.floor(Math.random() * libres.length)];
      a.x = c[0]; a.y = c[1]; a.ax = c[0]; a.ay = c[1];
      djDit(e, a.nom + ' tombe dans une trappe et atterrit plus loin !', 'mal');
    }
  } else if (p.t === 'explosion') {
    /* LE SEUL PIEGE QUI TOUCHE LES VOISINS — et c'est tout son interet : marcher dessus
     * colle a son coequipier, c'est le blesser aussi. Le plancher a 1 PV vaut pour
     * CHACUN de ceux qu'il attrape, pas seulement pour celui qui a marche : la regle est
     * qu'aucun piege ne tue, pas qu'aucun piege ne tue son declencheur. */
    var autour = [{ x: x, y: y }].concat(djAutour(e.carte, x, y));
    var pris = 0;
    autour.forEach(function (q) {
      var v = djActeurEn(e, q.x, q.y);
      if (!v || v.pv <= 0) return;
      var dd = Math.max(2, Math.round(v.pvMax * 0.15));
      v.pv = Math.max(1, v.pv - dd);
      v.touche = Date.now() + (e.retard || 0);
      djFlotte(e, v, '−' + dd, '#ff9d8a', v.touche);
      pris++;
    });
    djBlesse(e);
    djDit(e, 'Un piège explose sous ' + a.nom + ' — ' + pris + ' Pokémon touché(s).', 'mal');
  } else if (p.t === 'pp') {
    /* IL NE COUTE PAS UN POINT DE VIE, et c'est ce qui le rend interessant : on ne
     * s'apercoit de rien jusqu'au combat suivant, ou le bouton qu'on visait est vide. On
     * ne vide donc qu'UNE attaque — les quatre d'un coup desarmeraient pour l'etage. */
    var chargees = (a.moves || []).filter(function (m) { return m && m.reste > 0; });
    if (chargees.length) {
      var vide = chargees[Math.floor(Math.random() * chargees.length)];
      vide.reste = 0;
      djDit(e, a.nom + ' marche sur un piège à PP — ' + vide.nom + ' est épuisée.', 'mal');
    } else {
      djDit(e, a.nom + ' marche sur un piège à PP, sans effet.', '');
    }
  } else if (p.t === 'nuee') {
    /* LE TIRAGE EST CERTAIN. `djStatutPose` porte les 15 % d'une ATTAQUE ; un piege, on
     * ne le rate pas, on marche dessus — d'ou le zero passe en dernier argument. Il rend
     * `false` quand l'acteur porte deja un statut (on n'en cumule jamais deux), et c'est
     * la seule facon d'en ressortir indemne. */
    var quoi = Object.keys(DJ_STATUTS);
    djDit(e, a.nom + ' dérange une nuée de spores !', 'mal');
    if (!djStatutPose(e, a, quoi[Math.floor(Math.random() * quoi.length)], 0)) {
      djDit(e, 'Elle retombe sans rien y faire.', '');
    }
  } else if (p.t === 'vent') {
    /* IL SEPARE L'EQUIPE, ce qu'aucun autre ne fait : trois ou quatre cases suffisent a
     * couper l'ecran en deux et a laisser le coequipier seul face a ce qui arrive. Il
     * s'arrete au premier mur ou au premier Pokemon — on est souffle, pas passe-muraille
     * — et il NE GLISSE PAS (`djTeleporte`) : `djOu` interpolerait la traversee. */
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    var d2 = dirs[Math.floor(Math.random() * dirs.length)];
    var bx = a.x, by = a.y;
    for (var s2 = 0; s2 < 4; s2++) {
      var nx2 = bx + d2[0], ny2 = by + d2[1];
      if (!djPassable(e, nx2, ny2) || djActeurEn(e, nx2, ny2)) break;
      bx = nx2; by = ny2;
    }
    if (bx !== a.x || by !== a.y) {
      djTeleporte(a, bx, by);
      djDit(e, 'Un courant d\'air emporte ' + a.nom + ' plus loin.', 'mal');
    } else {
      djDit(e, 'Un courant d\'air souffle sur ' + a.nom + ', sans l\'emporter.', '');
    }
  } else if (p.t === 'alarme') {
    var n = 0;
    djAutour(e.carte, a.x, a.y).forEach(function (q) {
      if (n >= 2 || !djPassable(e, q.x, q.y) || djActeurEn(e, q.x, q.y)) return;
      var m = djEnnemi(e, e.etage);
      if (!m) return;
      m.x = q.x; m.y = q.y; m.ax = q.x; m.ay = q.y;
      e.acteurs.push(m); n++;
    });
    djDit(e, 'Une alarme retentit — ' + (n || 'aucun') + ' ennemi(s) accourent !', 'mal');
  }
}

/* ========================================================= PEUPLER UN ETAGE ===
 * CE QU'ON CROISE SE CALE SUR L'EQUIPE, PAS SUR L'ETAGE. Le numero de l'etage ne dit rien
 * de la force du joueur : deux parties arrivees au meme etage n'ont pas le meme niveau
 * selon qu'on a nettoye chaque salle ou couru aux escaliers. Cale sur l'etage seul, le
 * donjon etait donc tour a tour injouable (on descend vite, les ennemis ont huit niveaux
 * d'avance) et sans enjeu (on prend son temps, ils deviennent des sacs de frappe).
 */

/** LE NIVEAU DE L'EQUIPE : la moyenne des deux heros, K.O. compris — ils remontent a
 *  l'etage suivant, ils comptent donc encore. */
function djNiveauEquipe(e) {
  var somme = 0, combien = 0;
  /* LES DEUX HEROS SEULS, et c'est une precaution mesurable : toute la difficulte est
   * reglee sur une equipe de DEUX (voir `DJ_SOUS_HAUT`, `DJ_MARGE`). Une recrue
   * reveillee au tiers du donjon arrive sous leur niveau ; la compter ferait BAISSER la
   * moyenne, donc les ennemis d'apres, alors que l'equipe vient de se renforcer. */
  djHeros(e).forEach(function (a) {
    somme += a.niveau || DJ_DEPART; combien++;
  });
  return combien ? somme / combien : DJ_DEPART;
}

/** LE DERNIER ETAGE D'UNE DESCENTE. Douze par defaut ; un crawler peut en dire un autre. */
function djFond(e) { return (e && e.dernier) || 12; }

/**
 * LE NIVEAU DES ENNEMIS : BIEN SOUS L'EQUIPE EN HAUT, A SA HAUTEUR TOUT EN BAS.
 *
 * C'est la regle de Donjon Mystere, relevee dans le vrai jeu plutot que devinee. Dans
 * Explorers of Sky, le deuxieme donjon (Falaise Trempee) est conseille a l'equipe de
 * **niveau 9** et ses habitants sont de **niveau 3 a 5** — la moitie. La Tour du Temps
 * est conseillee au **niveau 39** et ses habitants sont **38 a 40** — a hauteur. Et la
 * Fleche du Temps qui la prolonge monte a 42-46, au-dessus.
 *
 * L'ecart ne se creuse donc pas, il se REFERME : on entre dans un donjon en le dominant
 * et l'on en sort a egalite. C'est ce qui donne a une descente sa forme — les premiers
 * etages se traversent, les derniers se disputent — et c'est exactement ce qu'un ennemi
 * cale au niveau de l'equipe, a tous les etages, ne pouvait pas donner.
 *
 * Ici les niveaux des ennemis ne peuvent pas etre une table figee par donjon, puisque
 * l'equipe monte librement pendant la descente : on prend donc la meme courbe en PART du
 * niveau de l'equipe, de 55 % au premier etage a 95 % au dernier.
 *
 * Attention au piege qui annulerait tout : le filtre d'espece (`djEspeceHasard`) compare
 * l'ennemi A SON NIVEAU. Si on le comparait a l'equipe au niveau de L'EQUIPE, il
 * choisirait une espece d'autant plus grosse que le niveau est bas — et rendrait
 * exactement la difficulte qu'on vient de retirer. Dans le vrai jeu, les premiers donjons
 * ont des especes faibles ET de bas niveau : les deux vont ensemble.
 */
var DJ_SOUS_HAUT = 0.55;   // premier etage : l'ennemi vaut 55 % du niveau de l'equipe
var DJ_SOUS_FOND = 0.95;   // dernier etage : il l'a presque rattrapee
function djNiveauCible(e, etage) {
  var fond = djFond(e);
  var avance = fond > 1 ? Math.min(1, Math.max(0, ((etage || 1) - 1) / (fond - 1))) : 1;
  var part = DJ_SOUS_HAUT + (DJ_SOUS_FOND - DJ_SOUS_HAUT) * avance;
  return Math.max(2, Math.round(djNiveauEquipe(e) * part));
}

/**
 * LE TOTAL DES STATS, A UN NIVEAU DONNE. C'est CE nombre qui se bat, et c'est lui qu'on
 * avait oublie : le niveau ne dit rien de la force d'une espece. A niveau egal contre un
 * Pikachu, un Roucool vaut −14 % et un Dracolosse +67 %. Les annoncer tous les deux
 * comme « au niveau du joueur » etait une mesure fausse, pas une difficulte.
 *
 * Les PV comptent pour ce qu'ils sont (`djPvMax`) et non pour leur base : c'est la
 * reserve reelle, et elle pese autant que le reste dans l'issue d'un combat.
 */
function djTotalDe(base, niveau) {
  if (!base) return 0;
  var n = Math.max(1, niveau || 1);
  return djPvMax(base, n) + djStat(base.atk, n) + djStat(base.def, n)
    + djStat(base.spa, n) + djStat(base.spd, n) + djStat(base.spe, n);
}

/**
 * Le total moyen de l'equipe — K.O. compris, ils remontent a l'etage suivant.
 *
 * `niveau` la mesure A CE NIVEAU-LA au lieu du sien, et ce n'est pas un raffinement :
 * c'est ce qui permet de comparer une ESPECE a une espece. Les ennemis sont desormais
 * plusieurs niveaux sous l'equipe (`djNiveauCible`) ; les juger contre une equipe
 * mesuree a SON niveau ferait choisir des especes d'autant plus grosses que l'ecart est
 * grand, et rendrait par l'espece la difficulte qu'on vient de retirer par le niveau.
 */
function djTotalEquipe(e, niveau) {
  var somme = 0, combien = 0;
  // Meme raison que `djNiveauEquipe` : la bande des especes est calee sur la paire de
  // depart, et une recrue de passage n'a pas a la deplacer.
  djHeros(e).forEach(function (a) {
    somme += djTotalDe(a.base, niveau || a.niveau); combien++;
  });
  return combien ? somme / combien : 0;
}

/**
 * DANS QUELLE BANDE SE TIENT UN ENNEMI ORDINAIRE. Entre 82 % et 95 % du total de stats
 * de l'equipe, au niveau de l'equipe : il est un peu en dessous, jamais au-dessus.
 *
 * Ce n'est pas de la mansuetude, c'est une consequence du reste du jeu. Le heros affronte
 * QUATRE de ces ennemis par etage, l'un apres l'autre, sans rien pour se soigner EN
 * COURS D'ETAGE — le repos est l'escalier, pas le temps — et douze etages d'affilee. Un ennemi
 * de couloir a sa force egale ou superieure ne serait pas « difficile », il serait fatal
 * au deuxieme. La profondeur se paie en NOMBRE d'ennemis, en salles monstres et en
 * pieges ; elle ne s'est jamais payee en adversaires plus forts que soi.
 *
 * Le GARDIEN, lui, garde son propre plafond (`DJ_MARGE_BOSS`) : c'est un combat qu'on
 * voit venir, unique, dans une salle ou l'on entre en connaissance de cause.
 */
/* UN ENNEMI ORDINAIRE EST UN POIL EN DESSOUS DE L'EQUIPE, plus au-dessus. Il l'etait
 * de dix pour cent, et cumule a l'avance d'un niveau ca faisait de CHAQUE rencontre de
 * couloir un combat perdu d'avance : mesure sur de vrais etages, l'equipe encaissait
 * 1,7 coup et en rendait 2,4. Un donjon se defend par le NOMBRE — quatre ennemis par
 * etage, des salles monstres, des pieges — pas en rendant chaque monstre superieur au
 * heros qui les affronte tous l'un apres l'autre, sans soin d'ici la sortie. */
/* LE NIVEAU OU L'ON COMMENCE. Dix, et non cinq : c'est le niveau auquel on entre dans
 * le deuxieme donjon d'Explorers of Sky, celui ou le jeu commence vraiment — quatre
 * attaques apprises plutot qu'une ou deux, de quoi choisir. A cinq, la plaque du bas
 * etait a moitie vide et l'on tapait faute de mieux. */
/* LE NIVEAU DE DEPART EST CELUI DE CHEZ EUX : CINQ. On partait au 10 parce que les
 * statistiques de Showdown ne donnaient rien d'utilisable plus bas — quatre attaques
 * apprises et des degats de deux points. Avec la table de la ROM, le niveau 5 est
 * exactement ce qu'il est dans Explorateurs du Ciel : le heros et son partenaire y
 * commencent la, et les premiers etages sont calibres pour ca. */
var DJ_DEPART = 5;

var DJ_MARGE = 0.95;        // un ennemi ordinaire : jamais plus fort que l'equipe
var DJ_PLANCHER = 0.82;     // ... et pas plus de dix-huit pour cent en dessous : pas un sac de frappe
/* LE GARDIEN A LE DROIT D'ETRE UN MUR, PAS UN MUR INFRANCHISSABLE — et il l'etait, ce
 * qui ne se voyait pas faute de l'avoir mesure. A +35 % de stats, +3 niveaux et deux fois
 * la vie, il fallait de 15 a 456 coups pour l'abattre pendant qu'il en mettait 2,5 a nous
 * tuer : aucune fin de descente n'etait gagnable. A +5 % et une fois et demie la vie,
 * c'est 8 a 10 coups contre 2,3 a 3,9 — quatre ou cinq tours a deux joueurs, ce qui est
 * un combat. Il reste reconnaissable : personne d'autre dans le donjon n'a sa vie. */
var DJ_MARGE_BOSS = 1.05;      // au premier palier
/* ET PAS AU-DELA. La formule de Donjon Mystere SOUSTRAIT la defense : passe un certain
 * ecart de stats, la defense du gardien depasse notre attaque et chacun de nos coups
 * retombe au plancher d'un point. A +35 % c'est ce qui arrivait — 37 coups pour
 * l'abattre a haut niveau, mesure —, et ce n'est pas de la difficulte, c'est une
 * saturation. Sa durete de fin d'aventure vient donc d'ailleurs : de ses GARDES. */
var DJ_MARGE_BOSS_FIN = 1.12;  // ... et a partir du vingtieme

/**
 * L'ESPECE suit le BIOME — un Pokemon de feu dans un lac souterrain est une faute qui se
 * voit tout de suite — et surtout LE TOTAL DE SES STATS au niveau vise. Le filtre par
 * rang d'evolution qui tenait ce role est retire : il ecartait un Roucoups (BST 349)
 * aussi bien qu'un Dracolosse (600) alors que le premier est un adversaire correct, et
 * il laissait passer une premiere evolution deja trop forte. Le total, lui, ne se trompe
 * pas d'un cas.
 *
 * IL Y A AUSSI UN PLANCHER. Avec le seul plafond, on tirait au hasard dans tout ce qui
 * passait dessous — donc regulierement une espece bien plus FAIBLE que l'equipe,
 * c'est-a-dire un sac de frappe. On vise donc la bande (entre −18 % et −5 %) et on ne
 * descend plus bas que si elle est vide : c'est encore des dizaines d'especes dans un
 * vrai biome, et elles ne se ressemblent pas.
 *
 * Si RIEN ne tient sous le plafond — un biome ou tout est trop fort pour une equipe
 * jeune —, on prend le moins fort plutot que de renoncer : un etage sans ennemi ne
 * serait pas un donjon.
 */
function djEspeceHasard(e, etage, niveau, marge) {
  var pool = (DJ_MONDE && DJ_MONDE.biomes && DJ_MONDE.biomes[e.biome]) || [];
  if (!pool.length) return null;
  var n = niveau || djNiveauCible(e, etage);
  var ref = djTotalEquipe(e, n);          // ... a SON niveau : on compare des especes
  var plafond = ref * (marge || DJ_MARGE), plancher = ref * DJ_PLANCHER;
  var bande = [], dessous = [], moinsFort = null, mini = Infinity;
  pool.forEach(function (id) {
    var f = djFiche(id);
    if (!f || !f.s) return;
    var t = djTotalDe(f.s, n);
    if (t <= plafond) (t >= plancher ? bande : dessous).push(id);
    if (t < mini) { mini = t; moinsFort = id; }
  });
  var liste = bande.length ? bande : dessous;
  if (liste.length) return liste[Math.floor(Math.random() * liste.length)];
  return moinsFort || pool[Math.floor(Math.random() * pool.length)];
}

/**
 * UN ENNEMI ORDINAIRE : au niveau de l'equipe, et une espece dont le total de stats A CE
 * NIVEAU se tient entre 82 % et 95 % du sien.
 *
 * L'ecart de niveau au hasard (±1) a disparu depuis longtemps ; l'avance systematique
 * d'un cran vient de partir aussi, pour la raison ecrite sur `DJ_MARGE`. La variete ne
 * vient donc plus du niveau mais de l'ESPECE — a treize points de pourcentage pres, le
 * biome en offre des dizaines, et elles ne se ressemblent pas.
 */
function djEnnemi(e, etage, niveauBonus) {
  var niv = Math.max(2, djNiveauCible(e, etage) + (niveauBonus || 0));
  var id = djEspeceHasard(e, etage, niv);
  if (!id) return null;
  var m = djActeur(id, niv, 'ennemi', 0);
  djApprendCharge(id).then(function () { m.moves = djMovesDe(id, m.niveau); });
  return m;
}

/**
 * CE QUE LE GARDIEN GAGNE EN AVANCANT DANS L'AVENTURE.
 *
 * Dans Donjon Mystere, les boss ne sont pas une difficulte constante : ils racontent la
 * progression. Skuntank et ses deux Smogogo se battent tot et se battent bien ; Dusknoir
 * arrive accompagne ; Primal Dialga ecrase ; et le post-game (Darkrai, Manaphy) remet
 * une couche au-dessus de la fin de l'histoire. Trois choses montent ensemble chez eux,
 * et ce sont les trois qu'on fait monter ici :
 *   — le NIVEAU d'avance sur l'equipe : de deux crans a six ;
 *   — les STATS : de +5 % a +12 % du total de l'equipe, et pas plus (voir `DJ_MARGE_BOSS_FIN`) ;
 *   — la VIE : de une fois et demie a deux fois celle d'un Pokemon de son niveau.
 * Plus le quatrieme, qui est le plus fidele, le plus interessant, et le SEUL qui monte
 * sans buter sur la formule : il finit par ne plus venir SEUL. Un garde tous les quatre
 * paliers, jusqu'a quatre. C'est Team Skull et ses deux Smogogo, puis Dusknoir et ses
 * QUATRE Sableye en haut de la Tour du Temps — et ca transforme un echange de coups en
 * un probleme de placement, ce qu'aucune statistique ne sait faire.
 *
 * Pleine force au palier 20. Au-dela, il n'enfle plus : l'equipe, elle, continue de
 * monter, et c'est ce qui rend les derniers paliers gagnables.
 *
 * La borne basse n'est pas un choix de confort : a +35 % de stats, +3 niveaux et deux
 * fois la vie — ce qu'il valait a TOUS les paliers —, il fallait de 15 a 456 coups pour
 * l'abattre pendant qu'il en mettait 2,5 a nous tuer. Aucune fin de descente n'etait
 * gagnable, et personne ne s'en etait apercu faute d'avoir compte les coups.
 */
function djBossForce(palier) {
  var p = Math.min(1, Math.max(0, ((palier || 1) - 1) / 19));
  return {
    niveau: Math.round(2 + 4 * p),
    marge: DJ_MARGE_BOSS + (DJ_MARGE_BOSS_FIN - DJ_MARGE_BOSS) * p,
    vie: 1.6 + 0.6 * p,
    gardes: Math.max(0, Math.min(4, Math.floor((palier || 1) / 4)))
  };
}

/**
 * LE BOSS. Un au bout de chaque descente, et le SEUL du donjon a depasser l'equipe. Dans
 * Explorers of Sky, la Fleche du Temps se grimpe au niveau 39 contre des habitants de 42
 * a 46 : la marche de fin est un vrai mur, apres une descente qu'on dominait.
 *
 * C'est de la VIE qu'il tient d'abord sa stature, plus que des stats — personne d'autre
 * dans le donjon n'en a autant — et `djBossForce` dit ce que le palier y ajoute.
 *
 * Il ne bouge pas de sa salle — un boss qui poursuit dans les couloirs se combat a un
 * contre un dans un goulet, ce qui est exactement le contraire de ce qu'on veut a deux.
 */
function djBoss(e, etage) {
  /* LE CHAPITRE PEUT DIRE QUI ATTEND (objectif 45). C'etait la SEULE piece qui manquait a
   * l'echelle des mechants : tout le reste existait deja — `djBossForce` monte le niveau,
   * la vie et l'escorte du palier 1 au palier 20 —, mais le gardien, lui, etait toujours
   * « le plus fort du pot du biome qui tienne sous le plafond ». Un gardien choisi par sa
   * fiche de stats ne raconte rien : il monte AVEC nous, et une histoire a besoin que
   * certains mechants soient LARGEMENT en dessous de ce qu'on sait faire (le chapardeur
   * d'ouverture est au niveau 3, face a une equipe de 5).
   *
   * Le niveau reste RELATIF a l'equipe (`djHistoireGardien` l'applique) : un niveau absolu
   * aurait ete juste au chapitre 1 et faux des qu'on redescend le meme donjon plus tard.
   * Et la vie passe par le meme `djBossForce` que les autres — c'est de la VIE qu'un
   * gardien tient sa stature, imposé ou pas. */
  var impose = (typeof djHistoireGardien === 'function') ? djHistoireGardien(e) : null;
  var pool = (DJ_MONDE && DJ_MONDE.boss && DJ_MONDE.boss[e.biome]) || [];
  if (impose && djFiche(impose.espece)) {
    var fi = djBossForce(e.palier);
    var bi = djActeur(impose.espece, impose.niveau, 'ennemi', 0);
    djApprendCharge(impose.espece).then(function () {
      bi.moves = djMovesDe(impose.espece, bi.niveau);
    });
    bi.boss = true;
    if (impose.nom) bi.nom = impose.nom;
    djSuperArme(e, bi);
    bi.pvMax = Math.round(bi.pvMax * fi.vie);
    bi.pv = bi.pvMax;
    return bi;
  }
  if (!pool.length) return null;
  var f = djBossForce(e.palier);
  // Cale sur `djNiveauCible`, qui vaut desormais une PART de l'equipe, il serait retombe
  // a sa hauteur — c'est donc l'equipe elle-meme qu'on lit.
  var niv = Math.max(2, Math.round(djNiveauEquipe(e)) + f.niveau);
  var plafond = djTotalEquipe(e, niv) * f.marge;
  // LE PLUS FORT QUI TIENNE SOUS LE PLAFOND : un gardien tire au hasard dans le pot
  // rendait la fin de donjon tantot impossible, tantot decevante.
  var choisi = function (liste) {
    var id = null, mieux = -1;
    (liste || []).forEach(function (q) {
      var f = djFiche(q);
      if (!f || !f.s) return;
      var t = djTotalDe(f.s, niv);
      if (t <= plafond && t > mieux) { mieux = t; id = q; }
    });
    return id;
  };
  // LE POT DES GARDIENS NE CONTIENT QUE DES ESPECES QUI NE S'EVOLUENT PLUS — donc, face
  // a une equipe de starters, QUE des especes hors de portee : le repli sur « le moins
  // fort du pot » rendait un gardien a +57 % de stats. On retombe alors sur le biome
  // ORDINAIRE et on y prend le plus fort qui tienne : il reste de la meme foret, il est
  // le plus dur qu'on ait croise, et il est battable.
  var id = choisi(pool) || choisi((DJ_MONDE && DJ_MONDE.biomes && DJ_MONDE.biomes[e.biome]) || []);
  if (!id) {
    var mini = Infinity;
    pool.forEach(function (q) {
      var f = djFiche(q);
      if (!f || !f.s) return;
      var t = djTotalDe(f.s, niv);
      if (t < mini) { mini = t; id = q; }
    });
  }
  id = id || pool[0];
  var b = djActeur(id, niv, 'ennemi', 0);
  djApprendCharge(id).then(function () { b.moves = djMovesDe(id, b.niveau); });
  b.boss = true;
  djSuperArme(e, b);
  b.pvMax = Math.round(b.pvMax * f.vie);
  b.pv = b.pvMax;
  return b;
}

/**
 * LA SALLE MONSTRE. Une salle pleine, qui ne se voit qu'en y entrant. C'est le moment de
 * Donjon Mystere ou l'on choisit entre fuir et lacher une attaque de zone — donc la seule
 * raison d'avoir des attaques de zone. A partir du troisieme etage, une chance sur trois.
 */
function djSalleMonstre(e, etage) {
  if (etage < 3 || !e.carte.salles || e.carte.salles.length < 3) return;
  if ((djH2(e.graine, etage) % 3) !== 0) return;
  var s = e.carte.salles[1 + (djH2(etage, e.graine) % (e.carte.salles.length - 1))];
  if (!s) return;
  var combien = 5 + (djH2(s.x, s.y) % 5);
  var poses = 0;
  for (var essai = 0; essai < 60 && poses < combien; essai++) {
    var x = s.x + (djH2(essai, s.x) % s.w), y = s.y + (djH2(essai + 7, s.y) % s.h);
    if (!djPassable(e, x, y) || djActeurEn(e, x, y)) continue;
    if (x === e.escalier.x && y === e.escalier.y) continue;
    var m = djEnnemi(e, etage);
    if (!m) break;
    m.x = x; m.y = y; m.ax = x; m.ay = y;
    e.acteurs.push(m);
    poses++;
  }
  if (poses) e.salleMonstre = { x: s.x, y: s.y, w: s.w, h: s.h, vue: false, combien: poses };
}

/** Les pieges : quelques-uns par etage, jamais sur l'escalier ni au depart. */
function djPieges(e, etage, depart) {
  e.pieges = {};
  var noms = Object.keys(DJ_PIEGES);
  var combien = Math.min(3 + Math.floor(etage / 2), 10);
  var salles = e.carte.salles || [];
  for (var i = 0; i < combien * 6 && Object.keys(e.pieges).length < combien; i++) {
    var s = salles[djH2(i, etage) % Math.max(1, salles.length)];
    if (!s) break;
    var x = s.x + (djH2(i * 3, s.x) % s.w), y = s.y + (djH2(i * 5, s.y) % s.h);
    if (!djPassable(e, x, y)) continue;
    if (x === e.escalier.x && y === e.escalier.y) continue;
    if (Math.abs(x - depart.x) <= 2 && Math.abs(y - depart.y) <= 2) continue;
    if (e.pieges[x + ',' + y]) continue;
    e.pieges[x + ',' + y] = { t: noms[djH2(i, x + y) % noms.length], vu: 0 };
  }
}

/**
 * Un etage. Les deux heros naissent COTE A COTE dans la premiere salle — commencer
 * separes serait commencer par se chercher —, l'escalier est dans la derniere, et les
 * ennemis sont semes partout sauf dans la salle de depart : se faire mordre avant
 * d'avoir touche une touche n'apprend rien.
 */
/**
 * LES MARES — et la seule regle qui compte : ON NE DOIT JAMAIS ENFERMER PERSONNE.
 *
 * Le liquide est infranchissable (c'est ce qui rend un etage different d'un autre :
 * il faut contourner). Une mare mal placee coupe donc un couloir, et l'escalier devient
 * inatteignable — la partie est perdue d'avance, sans que rien ne le dise. Chaque mare
 * est par consequent creusee A L'ESSAI : on la pose, on verifie que TOUT le sol reste
 * joignable depuis le depart, et on la retire entierement si ce n'est plus le cas.
 * Retirer quelques cases au hasard ne suffirait pas — on ne saurait pas lesquelles.
 */
function djMares(e, alea, depart) {
  var c = e.carte;
  e.liquide = new Set();
  /* IL N'Y A PAS DE MARE A MILLE METRES. Le Pilier celeste est le seul biome sans
   * liquide (`sansLiquide` dans sa palette) : ce qui borde la plate-forme, c'est le
   * vide, et l'on n'y tombe pas davantage. Poser une flaque en haut d'une tour aurait
   * defait tout ce que le decor raconte. */
  if (typeof djPalette === 'function' && djPalette(e).sansLiquide) return;
  var salles = c.salles || [];
  for (var i = 1; i < salles.length; i++) {
    if (i % 2) continue;                       // une salle sur deux, pas plus
    var s = salles[i];
    var cx = s.x + s.w / 2, cy = s.y + s.h / 2;
    var rx = Math.max(1.2, s.w * 0.30), ry = Math.max(1.2, s.h * 0.30);
    var ajoutees = [];
    for (var y = s.y; y < s.y + s.h; y++) {
      for (var x = s.x; x < s.x + s.w; x++) {
        if (x === e.escalier.x && y === e.escalier.y) continue;
        if (Math.abs(x - depart.x) <= 2 && Math.abs(y - depart.y) <= 2) continue;
        var d = Math.pow((x - cx + 0.5) / rx, 2) + Math.pow((y - cy + 0.5) / ry, 2);
        if (d < 1 && (djH2(x, y) % 10) > 1) { e.liquide.add(x + ',' + y); ajoutees.push(x + ',' + y); }
      }
    }
    // Une case d'eau toute seule n'est pas une mare, c'est un accident du bruit : elle
    // se dessine comme une boite lumineuse posee sur le sol. On la retire.
    ajoutees.slice().forEach(function (k) {
      var b = k.split(','), x2 = +b[0], y2 = +b[1];
      var voisine = e.liquide.has((x2 + 1) + ',' + y2) || e.liquide.has((x2 - 1) + ',' + y2)
        || e.liquide.has(x2 + ',' + (y2 + 1)) || e.liquide.has(x2 + ',' + (y2 - 1));
      if (!voisine) { e.liquide.delete(k); ajoutees.splice(ajoutees.indexOf(k), 1); }
    });
    if (ajoutees.length && !djToutJoignable(e, depart)) {
      ajoutees.forEach(function (k) { e.liquide.delete(k); });
    }
  }
  return e.liquide;
}

/** Tout le sol praticable se rejoint-il depuis le depart ? */
function djToutJoignable(e, depart) {
  var c = e.carte, vus = new Uint8Array(c.w * c.h), file = [depart.x + ',' + depart.y];
  if (!djPassable(e, depart.x, depart.y)) return false;
  vus[depart.y * c.w + depart.x] = 1;
  var n = 1;
  while (file.length) {
    var b = file.shift().split(','), x = +b[0], y = +b[1];
    var d4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var i = 0; i < 4; i++) {
      var nx = x + d4[i][0], ny = y + d4[i][1];
      if (nx < 0 || ny < 0 || nx >= c.w || ny >= c.h) continue;
      if (vus[ny * c.w + nx] || !djPassable(e, nx, ny)) continue;
      vus[ny * c.w + nx] = 1; n++;
      file.push(nx + ',' + ny);
    }
  }
  var total = 0;
  for (var y2 = 0; y2 < c.h; y2++) for (var x2 = 0; x2 < c.w; x2++) {
    if (djPassable(e, x2, y2)) total++;
  }
  return n === total;
}

/** LA FORME DU DONJON AU PALIER p : combien d'etages, et a quelle profondeur il
 *  commence. Les paliers se CHEVAUCHENT — le deuxieme donjon reprend au quatrieme etage
 *  quand le premier s'arretait au cinquieme : on ne recommence pas de zero, mais on ne
 *  saute pas non plus dans le vide.
 *
 *  LE PLAFOND EST A TRENTE depuis le 2 octobre 2026, et il etait a DIX pour une seule
 *  raison : « au-dela, une descente demande plus d'une heure et la sauvegarde ne tient
 *  qu'a la fin ». C'est le REPERE qui leve cet obstacle (`DJ_REPERE`) — on pose un point
 *  de reprise au quinzieme etage, on ferme la console, on revient. Les vrais donjons de
 *  fin de jeu font vingt a cinquante etages ; a dix, aucun n'avait de ventre. */
function djLongueur(palier) { return Math.min(4 + Math.max(1, palier || 1), 30); }
function djProfondeur(palier) { return 1 + (Math.max(1, palier || 1) - 1) * 3; }

/* ====================================== LE REPERE : FERMER, ET REVENIR ============
 *
 * Trente etages, c'est une heure et demie. Personne ne joue une heure et demie d'affilee
 * sur un iPad, et jusqu'ici une descente ne s'ecrivait qu'a l'ARRIVEE : fermer la console
 * au vingtieme, c'etait tout perdre. Le donjon ne pouvait donc pas s'allonger.
 *
 * ON POSE DONC UN REPERE AU QUINZIEME ETAGE. C'est le « quicksave » de chez eux, et il en
 * garde la regle essentielle : ce n'est pas une seconde vie. On le pose, on ferme ; en
 * revenant, on REPREND a cet etage-la, ou l'on ABANDONNE — et abandonner coute ce que
 * coute une chute (`djPerte` : l'argent porte et le sac entier). Mourir pour de vrai
 * l'efface : sans ca, le repere transformerait chaque mort en reessai, et la descente
 * n'aurait plus d'enjeu.
 *
 * CE QU'IL GARDE SE REFABRIQUE, il ne se photographie pas. La carte d'un etage est une
 * fonction de la GRAINE et du NUMERO d'etage (`djPose`) : garder la graine suffit a
 * retrouver le meme etage, au mur pres. On ne garde donc que ce qui ne se recalcule pas —
 * qui est la, dans quel etat, avec quoi dans le sac — et l'etage se refait tout seul. Deux
 * cents octets au lieu de trente kilos.
 */
var DJ_REPERE = 15;          // le RANG de l'etage ou l'on peut poser un repere

/** LE RANG DE L'ETAGE DANS LA DESCENTE : 1 au premier, quel que soit le palier. Les
 *  etages sont numerotes en profondeur absolue (B16 au palier 6), le repere compte en
 *  rang — « le quinzieme qu'on traverse », pas « le quinzieme sous terre ». */
function djRang(e) {
  return Math.max(1, (e && e.etage ? e.etage : 1) - djProfondeur((e && e.palier) || 1) + 1);
}

/** EST-ON SUR L'ETAGE DU REPERE ? Une seule fois par descente : `e.repereVu` est pose des
 *  qu'on a repondu, et il voyage avec la partie. */
function djRepereIci(e) {
  return !!e && !e.repereVu && !e.ville && djRang(e) === DJ_REPERE;
}

/** CE QU'ON GARDE D'UN HEROS : son etat, pas son sprite. Les attaques gardent leurs PP et
 *  leurs cases coupees — reprendre avec un repertoire plein serait un soin deguise. */
function djRepereActeur(a) {
  return {
    espece: a.espece, joueur: a.joueur || 0, niveau: a.niveau, xp: a.xp || 0,
    pv: Math.max(0, a.pv), tenu: a.tenu ? djObjetCopie(a.tenu) : null,
    recrue: a.recrue ? 1 : 0, garde: a.garde ? 1 : 0, perdu: a.perdu || '',
    moves: (a.moves || []).map(function (m) {
      return { i: m.id, reste: Math.max(0, m.reste || 0), off: m.off ? 1 : 0 };
    }),
  };
}

/** LE REPERE D'UNE PARTIE — de quoi la refabriquer a cet etage. */
function djRepereDe(e) {
  if (!e) return null;
  return {
    palier: e.palier || 1, etage: e.etage || 1, graine: e.graine || 7,
    argent: Math.max(0, Math.round(e.argent || 0)),
    sac: (e.sac || []).map(djObjetCopie),
    missions: (e.missions || []).map(function (m) {
      var c = djMissionCopie(m);
      c.fait = m.fait || 0; c.suit = m.suit || 0;
      if (m.etage) c.etage = m.etage;
      return c;
    }),
    recrues: e.recrues || {},
    dormeurPris: e.dormeurPris ? 1 : 0,
    equipe: djEquipe(e).map(djRepereActeur),
    quand: Date.now(),
  };
}

/** UN REPERE RELU, en se mefiant de lui comme du sac : c'est du `localStorage`. Il doit
 *  au moins porter un palier, un etage et quelqu'un pour le jouer. */
function djRepereRelu(v) {
  if (!v || typeof v !== 'object') return null;
  var eq = Array.isArray(v.equipe) ? v.equipe.filter(function (a) {
    return a && typeof a.espece === 'string' && djFiche(a.espece);
  }) : [];
  if (!eq.length || !(+v.palier > 0) || !(+v.etage > 0)) return null;
  return v;
}

/**
 * REFABRIQUER LA PARTIE DEPUIS LE REPERE. C'est `djLance` en plus court : les acteurs
 * renaissent de leur espece et de leur niveau, on leur repose ce que le repere avait
 * garde, et `djPose` refait l'etage — identique, puisque la graine est la meme.
 */
function djRepereOuvre(v) {
  var r = djRepereRelu(v);
  if (!r) return null;
  var e = {
    graine: r.graine, etage: r.etage, tour: 0, journal: [], flottants: [], coups: [],
    traits: [], types: (DJ_MONDE && DJ_MONDE.types) || {}, coupe: false, fini: '',
    descend: false, palier: r.palier,
    dernier: djProfondeur(r.palier) + djLongueur(r.palier) - 1,
    recrues: r.recrues || {}, solde: '', acteurs: [],
    sac: (r.sac || []).slice(0, DJ_SAC_CASES), argent: r.argent || 0,
    dormeurPris: r.dormeurPris ? 1 : 0,
    // ON NE REPOSE PAS LE REPERE AU MEME ENDROIT : il a deja servi, et le quinzieme etage
    // est derriere nous. Sans ce drapeau, revenir le reproposerait a chaque reprise.
    repereVu: 1,
    // ON NE SE REPOSE PAS EN REVENANT : `djPose` lirait l'arrivee comme un franchissement
    // d'escalier et rendrait 10 % de la vie. Le drapeau ne sert qu'a cet instant-la.
    reprise: 1,
  };
  (r.equipe || []).forEach(function (a) {
    var h = djActeur(a.espece, a.niveau, a.joueur ? 'joueur' : 'dormeur', a.joueur || 0);
    if (!h) return;
    h.xp = a.xp || 0;
    h.pv = Math.max(0, Math.min(h.pvMax, a.pv));
    if (a.tenu) h.tenu = a.tenu;
    if (a.recrue) h.recrue = true;
    if (a.garde) h.garde = true;
    if (a.perdu) h.perdu = a.perdu;
    /* LES PP ET LES CASES COUPEES SE REPOSENT quand le repertoire arrive : il est charge
     * en differe (`djApprendCharge`), donc on ne peut pas le faire maintenant. Meme
     * mecanique que l'evolution, qui garde ses PP a travers un changement d'espece. */
    var garde = {};
    (a.moves || []).forEach(function (m) { garde[m.i] = m; });
    djApprendCharge(a.espece).then(function () {
      h.moves = djMovesDe(a.espece, h.niveau);
      h.moves.forEach(function (m) {
        var g = garde[m.id];
        if (!g) return;
        m.reste = Math.min(m.pp, g.reste);
        m.off = g.off ? 1 : 0;
      });
    });
    e.acteurs.push(h);
  });
  if (!e.acteurs.length) return null;
  e.missions = (r.missions || []).map(function (m) { return m; });
  djPose(e, r.etage);
  delete e.reprise;
  djDit(e, 'On reprend au ' + r.etage + 'e étage — le repère tient.', 'bien');
  return e;
}

/* ============================================= L'ARENE DU GARDIEN ============
 * L'ETAGE DU GARDIEN N'EST PAS UN ETAGE. Il etait fabrique comme les autres — sept
 * salles, des couloirs, neuf habitants, des pieges, un marchand — et le gardien attendait
 * quelque part dedans : on arrivait au bout d'un donjon de dix etages pour refaire une
 * onzieme fois la meme chose, chercher la derniere salle, et tomber sur le boss par
 * hasard au detour d'un couloir. Dans les vrais jeux, la derniere porte donne sur UNE
 * SALLE, et il est en face.
 *
 * CE QU'ELLE N'A PAS, et c'est la moitie de ce qui la fait : pas de couloirs, pas de
 * pieges, pas d'objets au sol, pas de tas de Poke, pas de marchand, pas de dormeur, pas
 * de salle monstre, pas d'escalier — et **aucun habitant** en dehors du gardien et de
 * ses sbires. Un seul de ces oublis et l'arene redevient un etage ou le boss habite.
 *
 * ELLE EST ECLAIREE D'UN COUP (`e.vu.fill(1)`). On n'explore pas une arene : on y entre,
 * on le voit, on sait ce qu'on a a faire. Le brouillard aurait rendu les trois premiers
 * tours a chercher ou il se tient — exactement ce qu'on vient de supprimer.
 *
 * ET LA SORTIE EST LE COFFRE, pas un escalier : on ne quitte pas la salle du gardien par
 * une trappe, on repart avec ce qu'on est venu chercher (`djCoffre*`).
 */
var DJ_ARENE_L = 15;       // la salle, en cases, murs non compris
var DJ_ARENE_H = 11;

/** CET ETAGE EST-IL CELUI DU GARDIEN ? La question etait ecrite en toutes lettres a
 *  l'endroit ou l'on posait le boss ; elle se pose maintenant AVANT de fabriquer la
 *  carte, donc elle a besoin d'un nom. */
function djEstBoss(e, etage) {
  if (!e) return false;
  return e.dernier ? etage >= e.dernier : (etage % 12 === 0);
}

function djArene(e, etage) {
  var graine = e.graine + etage * 7919;
  var l = DJ_ARENE_L, h = DJ_ARENE_H, w = l + 4, ht = h + 4;
  var mur = new Uint8Array(w * ht);
  mur.fill(1);
  var sx = 2, sy = 2;
  for (var y = sy; y < sy + h; y++) {
    for (var x = sx; x < sx + l; x++) mur[y * w + x] = 0;
  }
  e.carte = { w: w, h: ht, mur: mur, salles: [{ x: sx, y: sy, w: l, h: h }] };
  e.vu = new Uint8Array(w * ht);
  e.vu.fill(1);
  e.etage = etage;
  e.descend = false;
  e.arene = 1;
  e.flottants = []; e.coups = []; e.traits = [];
  e.biome = djBiome(e.palier || 1);
  e.meteo = djMeteoDe(e.graine, etage);
  e.liquide = new Set();
  e.pieges = {};
  e.sol = {};
  e.sous = {};
  e.boutique = null;
  e.salleMonstre = null;
  e.coffre = null;
  e.murTombe = 0;
  e.revele = true;
  // PAS D'ESCALIER : la sortie est le coffre. Hors de la carte, donc `djFinEtage` ne
  // trouvera jamais personne dessus — c'est lui qui fait descendre, et on ne descend plus.
  e.escalier = { x: -9, y: -9 };
  djEquipe(e).forEach(function (a) { a.statut = null; djCransRaz(a); djTalentRaz(a); });
  djFeux(e);
  var joueurs = e.acteurs.filter(function (a) { return a.k === 'joueur'; });
  e.acteurs = joueurs;
  // L'EQUIPE ENTRE PAR LE BAS, le gardien attend EN HAUT : on se fait face, et la
  // distance qui les separe est la seule chose qu'on ait a parcourir.
  var ex = sx + Math.floor(l / 2), ey = sy + h - 1;
  joueurs.forEach(function (a, i) {
    var places = [{ x: ex, y: ey }]
      .concat(djAutour(e.carte, ex, ey).filter(function (q) { return djPassable(e, q.x, q.y); }));
    var p = places[Math.min(i, places.length - 1)];
    a.x = p.x; a.y = p.y; a.ax = p.x; a.ay = p.y; a.choix = null;
  });
  djRepos(e, etage);
  e.sac = e.sac || [];
  e.argent = e.argent || 0;
  /* CE QUI TENAIT « JUSQU'A LA FIN DE L'ETAGE » S'ARRETE ICI — les Tenebres, et rien
   * d'autre pour l'instant. Les effets qui se comptent en TOURS (`e.sup`), eux, suivent :
   * cinq tours restent cinq tours quand on prend les marches. */
  e.supFin = null;
  e.boss = null;
  var b = djBoss(e, etage);
  if (b) {
    b.x = ex; b.y = sy + 1; b.ax = b.x; b.ay = b.y;
    b.dir = 0;                       // il regarde la porte par ou l'on arrive
    e.acteurs.push(b);
    e.boss = b;
    /* SES SBIRES, un de plus tous les quatre paliers — et c'est la SEULE exception a
     * « il est seul ». Ils se posent en demi-cercle devant lui : dans un couloir on les
     * prenait un par un, dans une arene il faut que leur position dise qu'ils le
     * protegent, sinon ce sont des ennemis de plus poses au hasard. */
    /* L'ESCORTE AUSSI VIENT DU CHAPITRE quand il en impose une. C'est le seul outil
     * mecanique qui marque vraiment une marche dans l'echelle — un dieu ne se fabrique pas
     * avec des points —, donc c'est le seul chiffre que le chapitre a besoin de regler a
     * la main. Sans gardien impose, c'est le palier qui decide, comme avant. */
    var gi = (typeof djHistoireGardien === 'function') ? djHistoireGardien(e) : null;
    var gardes = gi ? gi.gardes : djBossForce(e.palier).gardes;
    var places2 = [];
    for (var gy = sy; gy < sy + h; gy++) {
      for (var gx = sx; gx < sx + l; gx++) {
        if (!djPassable(e, gx, gy) || djActeurEn(e, gx, gy)) continue;
        if (gy > b.y + 3) continue;             // devant lui, pas au fond de la salle
        places2.push({ x: gx, y: gy, d: djD2(gx, gy, b.x, b.y) });
      }
    }
    places2.sort(function (u, v) { return u.d - v.d; });
    places2.forEach(function (q) {
      if (gardes <= 0 || djActeurEn(e, q.x, q.y)) return;
      var g = djEnnemi(e, 1);        // a hauteur du PREMIER etage : ce sont des sbires
      if (!g) { gardes = 0; return; }
      g.x = q.x; g.y = q.y; g.ax = q.x; g.ay = q.y;
      g.garde = true;
      e.acteurs.push(g); gardes--;
    });
  } else {
    /* PAS DE GARDIEN, MAIS UNE SORTIE QUAND MEME — et c'est un FILET, pas une regle de
     * jeu. L'arene n'a pas d'escalier : la sortie est le coffre, et le coffre n'apparait
     * que lorsque le gardien tombe. Le jour ou le pot des gardiens d'un biome s'est
     * retrouve vide (les seuils en points n'ont pas survecu au passage des statistiques a
     * l'echelle de la ROM), `djBoss` a rendu `null` et la salle du fond n'avait plus
     * aucune issue : on arrivait au bout d'une descente de vingt etages et l'on y restait.
     *
     * Un coffre VIDE s'y pose donc : on ne repart pas avec un tresor qu'aucun gardien n'a
     * garde, mais on repart. Si ce filet se declenche, c'est que le monde est mal
     * fabrique — il ne doit jamais couter une descente a celui qui joue. */
    djCoffrePose(e, { x: ex, y: sy + 1 });
    if (e.coffre) e.coffre.vide = 1;
    djDit(e, 'La salle est vide : un coffre sans rien dedans marque la sortie.', '');
  }
  return e;
}

/* ================================================ LE COFFRE DU GARDIEN =======
 * ON NE REPART PAS LES MAINS VIDES. Le gardien tombait et la descente se concluait dans
 * la seconde : l'ecran de fin surgissait sur le dernier coup, et le tresor du donjon
 * n'existait pas — on rentrait avec ce qu'on avait ramasse en chemin, exactement comme
 * si l'on avait pris l'escalier. Dans les vrais jeux, la salle du gardien garde quelque
 * chose, et c'est ce qu'on etait venu chercher.
 *
 * LE COFFRE EST LA SORTIE. Il apparait la ou le gardien se tenait, on marche dedans —
 * comme on reveille un dormeur, comme on paie Kecleon, comme on aborde un comptoir : le
 * donjon entier se joue au pas —, et c'est CE geste-la qui boucle la descente. Tant
 * qu'on ne l'a pas pris, la salle reste ouverte : on peut ramasser ce qui traine et
 * souffler.
 */
var DJ_COFFRE_BASE = 180;      // ce que rapporte le coffre au palier 1
var DJ_COFFRE_PALIER = 70;     // ... et par palier de plus
var DJ_COFFRE_OBJETS = 2;      // combien d'objets il contient

/** CE QU'IL Y A DEDANS. Tire sur la graine de la descente, donc identique des deux cotes
 *  du reseau — un coffre qui ne rendrait pas la meme chose aux deux joueurs serait la
 *  pire des pannes, celle ou les deux ecrans ne racontent plus la meme partie. */
function djCoffreTresor(e) {
  var p = Math.max(1, Math.round((e && e.palier) || 1));
  var alea = djGraine(((e && e.graine) || 7) + 60013 + p);
  var objets = [];
  for (var i = 0; i < DJ_COFFRE_OBJETS; i++) {
    objets.push(DJ_TIRAGE[Math.floor(alea() * DJ_TIRAGE.length)]);
  }
  return { argent: DJ_COFFRE_BASE + DJ_COFFRE_PALIER * (p - 1), objets: objets };
}

/** LE COFFRE S'OUVRE A LA PLACE DU GARDIEN, a l'instant ou il tombe. */
function djCoffrePose(e, b) {
  if (!e || e.coffre) return false;
  var x = b ? b.x : 0, y = b ? b.y : 0;
  if (!djPassable(e, x, y)) {
    var s = (e.carte.salles && e.carte.salles[0]) || { x: 1, y: 1, w: 1, h: 1 };
    var c = djCentre(s);
    x = c.x; y = c.y;
  }
  e.coffre = { x: x, y: y, t0: Date.now() };
  djDit(e, 'Un coffre est apparu là où il se tenait.', 'bien');
  return true;
}

/**
 * ON L'OUVRE EN MARCHANT DEDANS, et ca conclut la descente. L'argent et les objets
 * entrent AVANT `djSolde` : c'est lui qui recopie le sac et l'argent dans la sauvegarde,
 * poses apres, le tresor serait reste dans la partie qu'on vient de quitter.
 */
function djCoffreOuvre(e, a) {
  if (!e || !e.coffre || e.coffre.pris) return false;
  e.coffre.pris = 1;
  /* LE COFFRE VIDE NE REND RIEN, et c'est tout ce qui le distingue : il n'est la que pour
   * qu'une arene sans gardien ait une sortie (voir `djArene`). Lui donner le tresor
   * reviendrait a payer le prix d'un combat qui n'a pas eu lieu. */
  if (e.coffre.vide) {
    djDit(e, 'Le coffre est vide. On rentre au bourg.', '');
    e.fini = 'gagne';
    djSolde(e, true);
    return true;
  }
  var t = djCoffreTresor(e);
  e.argent = Math.max(0, Math.round(e.argent || 0)) + t.argent;
  var noms = [];
  t.objets.forEach(function (id) {
    var o = djObjetNeuf(id);
    if (!o) return;
    // SAC PLEIN, L'OBJET N'EST PAS PERDU : il n'y a plus d'etage apres celui-ci, le
    // laisser au sol reviendrait a le jeter. Il part au stockage avec le reste.
    if ((e.sac || []).length < DJ_SAC_CASES) { e.sac.push(o); noms.push(djObjetNom(o)); }
    else { e.horsSac = (e.horsSac || []).concat([o]); noms.push(djObjetNom(o) + ' (gardé)'); }
  });
  djDit(e, 'Le trésor du donjon : ' + t.argent + ' P'
    + (noms.length ? ' et ' + noms.join(', ') : '') + '.', 'bien');
  if (a) djFlotte(e, a, '+' + t.argent + ' P', '#ffd166', Date.now(), -0.4, 1);
  e.fini = 'gagne';
  djDit(e, 'Le donjon est bouclé — retour au bourg.', 'bien');
  djSolde(e, true);
  return true;
}

function djPose(e, etage) {
  // L'ETAGE DU GARDIEN N'EST PAS UN ETAGE : il a sa salle, et rien d'autre dedans.
  if (djEstBoss(e, etage)) return djArene(e, etage);
  var graine = e.graine + etage * 7919;
  var c = djCarte(graine, 46, 34);
  e.carte = c;
  e.vu = new Uint8Array(c.w * c.h);
  e.etage = etage;
  e.descend = false;
  e.flottants = [];
  e.coups = [];
  e.traits = [];
  var alea = djGraine(graine + 13);
  var depart = djCentre(c.salles[0]);
  // LE DECOR APPARTIENT A LA DESCENTE, PAS A L'ETAGE : tous les etages d'un meme donjon
  // partagent son biome. Sans palier — un etage fabrique a la main, le banc —, c'est le
  // premier de la roue.
  e.biome = djBiome(e.palier || 1);
  // LA METEO APPARTIENT A L'ETAGE, pas a la descente : c'est ce qui en fait un
  // evenement. Tiree sur la graine, donc identique des deux cotes du reseau.
  e.meteo = djMeteoDe(e.graine, etage);
  // UN ETAGE NEUF REMET LES STATUTS A PLAT. Traîner une brulure sur quatre etages, sans
  // baie, ce serait l'usure invisible qu'on vient justement de retirer — et l'escalier
  // est le seul repos du donjon.
  // ... ET LES CRANS AVEC, meme regle et meme raison : on ne traine pas une Danse-Lames
  // pendant vingt minutes, et un etage nettoye remet tout le monde a plat.
  djEquipe(e).forEach(function (a) { a.statut = null; djCransRaz(a); djTalentRaz(a); });
  var derniere0 = c.salles[c.salles.length - 1] || c.salles[0];
  e.escalier = djCentre(derniere0);
  djMares(e, alea, depart);
  djFeux(e);
  var joueurs = e.acteurs.filter(function (a) { return a.k === 'joueur'; });
  e.acteurs = joueurs;
  joueurs.forEach(function (a, i) {
    var places = [{ x: depart.x, y: depart.y }]
      .concat(djAutour(c, depart.x, depart.y).filter(function (q) { return djPassable(e, q.x, q.y); }));
    var p = places[Math.min(i, places.length - 1)];
    a.x = p.x; a.y = p.y; a.ax = p.x; a.ay = p.y; a.choix = null;
  });
  /* ET MAINTENANT LE REPOS — relever les tombes, rendre vie et PP a ceux qui tiennent
   * debout. APRES le placement, et c'est tout l'interet de l'ordre : `djRepos` fait
   * MONTER un nombre au-dessus de chaque heros soigne (`djFlotte`, qui lit `a.x`/`a.y`),
   * et avant cette boucle ces coordonnees sont encore celles de l'ESCALIER DE L'ETAGE
   * QU'ON VIENT DE QUITTER. Le « +28 » serait parti d'une case au hasard de la carte
   * neuve, loin de l'equipe. */
  /* REPRENDRE N'EST PAS DESCENDRE. `djPose` refabrique l'etage aussi bien quand on
   * franchit les marches que quand on rouvre un repere — mais le repos de l'escalier
   * (10 % de la vie, 20 % des PP) recompense le FRANCHISSEMENT. Donne a la reprise, il
   * rendrait l'etat de celui qui ferme la console meilleur que celui qu'il a quitte : on
   * poserait un repere a trois points de vie, on fermerait, et l'on reviendrait soigne. */
  if (!e.reprise) djRepos(e, etage);
  djPieges(e, etage, depart);
  /* LE SAC APPARTIENT A LA DESCENTE, LES OBJETS AU SOL A L'ETAGE. D'ou le `|| []` : il
   * se pose au premier etage et se garde jusqu'au dernier, alors que `e.sol` se refait
   * a chaque fois. Ca vaut aussi pour les deux endroits ou nait une partie — la page
   * et le salon — qui n'ont ainsi rien a declarer. */
  e.sac = e.sac || [];
  e.argent = e.argent || 0;
  e.revele = false;
  /* ET LE DRAPEAU DU BULDIZORBE AVEC — meme ligne, meme raison. Il voyage a chaque tour
   * (`etat()` dans `lib/duo.js`) et le client REFAIT la demolition chez lui : laisse a 1,
   * il aurait abattu l'etage SUIVANT des l'arrivee, chez l'ami seulement. Soit un etage
   * ouvert d'un cote et cloisonne de l'autre — la pire des pannes de jeu en reseau,
   * celle ou les deux ecrans ne racontent plus la meme partie. */
  e.murTombe = 0;
  djObjetPose(e, etage, alea);
  // DANS CET ORDRE : le tapis se pose dans `e.sol`, et les tas de Poke evitent la
  // salle du marchand — on ne seme pas d'argent chez celui a qui l'on en doit.
  djBoutiquePose(e, etage, alea);
  djSousPose(e, etage, alea);
  e.salleMonstre = null;
  e.boss = null;
  /* LE GARDIEN N'EST PLUS POSE ICI. Il l'etait, au fond de la derniere salle d'un etage
   * ordinaire — avec ses pieges, son marchand et ses neuf habitants autour. Depuis le
   * 1er octobre 2026 son etage est une ARENE (`djArene`), fabriquee avant celui-ci :
   * `djPose` lui rend la main en tete de fonction, et tout ce qui suit ne tourne donc que
   * sur un etage ordinaire. */
  e.boss = null;
  var combien = Math.min(3 + etage, 9);
  for (var i = 0; i < combien && DJ_MONDE; i++) {
    var salle = c.salles[1 + Math.floor(alea() * Math.max(1, c.salles.length - 1))];
    if (!salle) break;
    var m = djEnnemi(e, etage);
    if (!m) break;
    m.x = salle.x + Math.floor(alea() * salle.w);
    m.y = salle.y + Math.floor(alea() * salle.h);
    m.ax = m.x; m.ay = m.y;
    if (!djPassable(e, m.x, m.y) || djActeurEn(e, m.x, m.y)) continue;
    e.acteurs.push(m);
  }
  djKecleonSuit(e);
  djSalleMonstre(e, etage);
  /* LE DORMEUR DE LA DESCENTE. Un seul, sur un seul etage, et seulement si l'equipe a
   * encore une place et n'en a pas deja reveille un (`e.dormeurPris`, pose par
   * `djReveille` — et un etage qu'on repose, cas du banc, ne doit pas en rendre un
   * deuxieme). Il se couche dans une salle qui n'est NI celle du depart — on le
   * trouverait sans avoir marche — ni sur les marches. */
  var dormeur = null;
  /* PAS DE DORMEUR DANS UNE DESCENTE QUI SERT UN CHAPITRE (decide le 2 octobre 2026). Il
   * occuperait la TROISIEME PLACE, qui appartient a Goinfrex : l'equipage d'histoire est
   * impose pour les trois places a la fois, et un Pokemon reveille en chemin le defairait
   * au milieu du donjon. Le critere est `e.histoire` — le drapeau de la DESCENTE — et non
   * le mode : une fois le chapitre boucle on redescend le meme donjon librement, en mode
   * histoire, et le dormeur y revient. */
  if (!e.dormeurPris && !e.histoire && djPlaceLibre(e) && etage === djDormeurEtage(e) && DJ_MONDE) {
    var d = djDormeur(e, etage);
    if (d) {
      var places = [];
      for (var si = 1; si < c.salles.length; si++) {
        var sd = c.salles[si];
        for (var dy = sd.y; dy < sd.y + sd.h; dy++) {
          for (var dx = sd.x; dx < sd.x + sd.w; dx++) {
            if (dx === e.escalier.x && dy === e.escalier.y) continue;
            if (!djPassable(e, dx, dy) || djActeurEn(e, dx, dy)) continue;
            places.push({ x: dx, y: dy });
          }
        }
      }
      if (places.length) {
        var q = places[Math.floor(alea() * places.length)];
        d.x = q.x; d.y = q.y; d.ax = q.x; d.ay = q.y;
        e.acteurs.push(d);
        dormeur = d;
      }
    }
  }
  djDit(e, 'Étage ' + etage + ' — ' + djPalette(e).nom
    + (e.boss ? '. ' + e.boss.nom + ' vous attend.'
      : '. L\'escalier : l\'un dessus, l\'autre à côté.'), 'bien');
  if (dormeur) {
    djDit(e, 'Quelqu\'un dort à cet étage. Un pas contre lui le réveille.', '');
  }
  /* CE QUE LES MISSIONS ONT A SEMER ICI (objectif 8). En DERNIER, et pas ailleurs :
   * `djObjetPose` refait `e.sol` de zero — un objet de mission pose avant lui serait
   * efface sans un mot — et le dormeur doit avoir choisi sa case avant que le Pokemon
   * perdu cherche la sienne. */
  djMissionsSeme(e, etage, alea);
  /* LE REPERE SE PROPOSE EN ARRIVANT, et c'est un CHOIX — pas un enregistrement
   * automatique. Un jeu qui ecrit tout seul au quinzieme etage ferait de la descente une
   * suite de tronçons ; celui qui demande laisse decider : on pose si l'on sent qu'on va
   * s'arreter. La question passe par la bulle, donc par le meme tuyau que tout le reste
   * et sans une ligne de reseau de plus — l'ami la voit, et c'est le joueur 1 qui repond
   * (c'est lui qui tient la sauvegarde). */
  if (djRepereIci(e)) {
    djBullePose(e, {
      id: 'repere',
      nom: 'REPÈRE',
      pages: ['Quinzième étage. On peut poser un repère ici : la console fermée, '
        + 'on reprendra d’ici — ou l’on abandonnera le donjon.'],
      choix: { joueur: 1, options: ['Poser un repère', 'Continuer sans'] },
    });
  }
  // ELLE S'ANNONCE. Une meteo qu'on ne lit nulle part est un bug de degats : on tape,
  // ca ne rend pas ce que ca devrait, et rien ne l'explique.
  if (e.meteo && DJ_METEOS[e.meteo]) djDit(e, DJ_METEOS[e.meteo].dit, 'bien');
  return e;
}

/**
 * LES FEUX — torches sur les murs, et la LAVE ELLE-MEME au volcan. C'est le lien entre
 * le decor et l'eclairage : une mare de lave qui n'eclaire pas est une image chaude
 * posee sur un sol froid, et ca se voit immediatement.
 */
function djFeux(e) {
  var P = djPalette(e);
  e.feux = [];
  /* DEHORS, LA LUMIERE TOMBE DU CIEL. Pas de torche accrochee a un mur — une trouee dans
   * la canopee, au milieu de la clairiere, large et pale. Accrocher du feu a un buisson
   * aurait ramene la grotte par la fenetre, et c'est exactement le piege qu'evite aussi
   * la congere : une neige eclairee a la torche redevient un souterrain bleu.
   *
   * C'est donc `ciel` qui decide et non plus le style : cinq biomes sur dix sont dehors
   * (foret, prairie, marais, congere, pilier) et trois d'entre eux ne sont pas de la
   * famille « foret ». */
  if (P.ciel || P.style === 'foret') {
    (e.carte.salles || []).forEach(function (s) {
      var c = djCentre(s);
      e.feux.push({ x: c.x, y: c.y, r: Math.max(5, Math.min(s.w, s.h) * 1.1), col: P.torche });
    });
    return;
  }
  (e.carte.salles || []).forEach(function (s) {
    for (var k = 0; k < 2; k++) {
      var tx = s.x + 1 + ((djH2(s.x + k, s.y) % Math.max(1, s.w - 2)));
      if (!djLibre(e.carte, tx, s.y - 1) && djLibre(e.carte, tx, s.y)) {
        e.feux.push({ x: tx, y: s.y - 0.65, r: 3.1, col: P.torche });
      }
    }
  });
  if (e.biome === 'volcan') {
    var n = 0;
    e.liquide.forEach(function (cle) {
      if (n++ % 4) return;
      var b = cle.split(',');
      e.feux.push({ x: +b[0], y: +b[1], r: 2.6, col: 'rgba(255,110,30,.40)' });
    });
  }
}

