'use strict';
/* ============================================================================
 * DONJON MYSTERE — L'ECRAN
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

/* `djJoueur` a rejoint `donjon-regles.js` : `djPartenaire` l'appelle, et l'arbitre du
 * jeu a deux (`lib/duo.js`) charge les regles SANS l'ecran — la fonction manquait donc
 * la-bas, et le salon mourait au premier coequipier tenu par la machine. */

/* ---------------------------------------------------------------- les panneaux ---*/


/* LES DEUX ACCROCHES DE LA PLAQUE. `djAttaquesRend` vit dans `donjon-rendu.js` et sert
 * les DEUX ecrans — celui-ci et celui de l'ami (`duo-client.js`). Ce qui change d'un
 * ecran a l'autre, c'est seulement : qui n'est pas jouable ici, et ou part un choix.
 * Chaque ecran redefinit donc ces deux fonctions ; le dernier script charge gagne,
 * comme pour `djCadence`. */
/* `djAllieIA` est une REGLE : le Pokemon reveille dans le donjon n'a personne pour le
 * jouer, sur aucun des deux ecrans. Le coequipier, lui, ne l'est que quand on joue seul. */
function djTenuParIA(a) { return djAllieIA(a) || !!(DJ_SOLO && a && a.joueur === 2); }
function djPoseChoix(a, choix) { djChoisit(a, choix); }
/* LA TROISIEME ACCROCHE DE LA PLAQUE. Ranger ses attaques ne passe pas par un choix de
 * tour : ici on ecrit dans la partie qu'on a sous la main, en ligne on le demande au
 * salon (`duo-client.js` definit la meme fonction autrement). */
function djMovEnvoie(d) {
  if (!DJ || !d) return;
  var a = djJoueur(d.j);
  if (d.quoi === 'oubli') djOubliRepond(DJ, d.j, d.i);
  else if (d.quoi === 'ordre') djMoveEchange(a, d.i, d.k);
  else if (d.quoi === 'coupe') djMoveCoupe(a, d.i, d.on);
  /* LA QUESTION REPONDUE REFERME LA FENETRE. On ne l'avait pas demandee : elle s'est
   * imposee, le monde arrete — y rester ouvert sur le mode RANGEMENT, c'est deux gestes
   * pour celui qui vient d'en faire un, et un donjon qu'on ne voit plus alors qu'il
   * tourne a nouveau. En ligne c'est `djMovVeille` qui la referme, au bulletin suivant.
   */
  if (DJ_MOV_Q && !DJ.oubli) djMovFerme();
  else djMovRend();
  djRendBas();
}

/* LA PLAQUE DU BAS EST DANS `donjon-rendu.js`, et elle y est ECRITE UNE FOIS : l'ecran de
 * l'ami affiche la meme (`djPlaqueRend`). Ce qui restait ici en etait une copie, qui a
 * diverge trois fois — la version distante n'avait ni la barre d'experience, ni les
 * couleurs de la jauge de vie, ni le rang de la plaque. Il ne reste donc que le MOT DE
 * DROITE, qui dit quelles touches tiennent ce Pokemon : c'est la seule chose que les deux
 * ecrans ne disent pas pareil, puisque c'est la que passent les entrees. */
function djRendBas() { djPlaqueRend(); }

/**
 * QUI TIENT CE POKEMON, EN UN MOT — la version arcade. Ici il y a un stylet, un clavier,
 * et parfois personne du tout derriere le deuxieme.
 *
 * LA MENTION SE RACCOURCIT AVANT DE DEBORDER : « IA · COÉQUIPIER » sortait du panneau de
 * 85 px sur une fenetre etroite, coupe en plein mot. D'ou le rang, que la plaque mesure.
 *
 * A UN JOUEUR, LE DEUXIEME N'EST JAMAIS « PRÊT » : son choix est pose par la machine a
 * chaque tour, et l'afficher voudrait dire « on t'attend » alors que personne n'attend.
 */
function djMotPlaque(n, a, rang) {
  var large = rang >= 2;
  var ia = large ? 'IA · COÉQUIPIER' : 'IA';
  var machine = !!(DJ_SOLO && n === 2);
  return {
    mot: n === 1 ? 'stylet' : (DJ_SOLO ? ia : (large ? 'clavier · ZQSD · 1-4' : 'clavier')),
    pret: !!(a && a.pv > 0 && a.choix && !machine),
    ia: machine,
  };
}








/* LE BANDEAU DU HAUT EST DANS `donjon-rendu.js` (`djHautRend`) : mini-carte, jeton du
 * troisieme, entete de l'etage, journal. C'etait deux fonctions pour le meme travail, et
 * ici le comportement par defaut suffit — le mot de droite (`djMotEtat`) n'a rien de plus
 * a dire quand il n'y a pas de reseau pour sauter un tour. */
function djRendHaut() { djHautRend(); }

/* ------------------------------------------------------------------- les gestes ---*/

/**
 * UN CHOIX. Il ne part pas tout de suite : il attend l'autre joueur. Tant que le tour
 * n'est pas resolu on peut changer d'avis — c'est ce qui evite qu'un doigt trop rapide
 * condamne le tour d'en face.
 */
/** Deux intentions identiques ? La pointe maintenue repose la meme vingt fois par
 *  seconde, et rien ne sert de redessiner ce qui ne change pas. */
function djMemeChoix(x, y) {
  if (!x || !y) return false;
  return x.t === y.t && x.i === y.i && x.dx === y.dx && x.dy === y.dy;
}

function djChoisit(a, choix) {
  if (!DJ || DJ.fini || !a || a.pv <= 0) return;
  // PENDANT LA CEREMONIE, les boutons et le stylet ne posent rien : le tour ne partira
  // pas de toute facon (`djPas` est gele), et une intention gardee la traverserait pour
  // partir toute seule a la reprise.
  if (djGele(DJ)) return;
  var avant = a.choix;
  a.choix = choix;
  // A UN JOUEUR, le coequipier decide MAINTENANT, sur l'etat d'avant le tour — comme le
  // ferait un second joueur. Le faire decider apres coup lui donnerait de voir le coup
  // du heros avant de jouer le sien, ce qu'aucun joueur humain ne peut faire.
  //
  // EN LIVE, il decide AU BATTEMENT et non ici : rien ne change entre les deux instants
  // — aucun tour ne se resout pendant l'attente —, il ne voit donc pas davantage, et on
  // s'epargne un parcours en largeur a chaque fois que la pointe bouge, soit vingt fois
  // par seconde stylet maintenu.
  if (!DJ_LIVE && DJ_SOLO && a.joueur === 1) {
    var co = djJoueur(2);
    if (co && co.pv > 0) co.choix = djPartenaire(DJ, co);
  }
  /* AU VILLAGE, LE PAS PART TOUT DE SUITE — et il le FAUT depuis que le bourg n'a plus de
   * battement (point 10 : son temps n'est pas celui du donjon). En live, c'est l'horloge
   * qui resolvait les tours ; en la coupant au village, plus rien ne les resolvait et
   * l'on ne pouvait plus marcher du tout. Signale en jouant, dans l'heure.
   *
   * Ce n'est pas un rattrapage : c'est ce qu'on veut. Une place ou l'on attend un
   * battement pour avancer d'une case n'est pas une place, c'est une file. Le coequipier
   * decide dans la foulee — il n'y a personne a surprendre. */
  if (DJ.ville) {
    var co2 = djJoueur(a.joueur === 1 ? 2 : 1);
    if (co2 && co2.pv > 0 && !co2.choix) co2.choix = djPartenaire(DJ, co2);
    /* MAIS PAS PLUS VITE QUE LA CADENCE DU BOURG (`djVilleDu`, 400 ms). Le tour partait
     * SUR-LE-CHAMP : au clavier ou au tap, on traversait la place en quelques dixiemes de
     * seconde et aucune animation n'avait le temps de se jouer. Un choix pose trop tot
     * n'est pas perdu — il attend, et `djVilleVeille` le fait partir a l'heure. */
    if (djVilleDu(DJ, Date.now())) djResout();
    return;
  }
  // EN LIVE, C'EST L'HORLOGE QUI TRANCHE : le choix est note, rien de plus. On peut en
  // changer jusqu'au battement, et c'est tout l'interet du mode.
  if (!DJ_LIVE && djPret(DJ)) djResout();
  // RIEN N'A CHANGE, RIEN A REDESSINER. En live, le stylet maintenu repose la meme
  // intention a chaque battement d'horloge du minuteur : reconstruire les huit cases de
  // la plaque pour un rendu identique, c'est vingt fois par seconde pour rien.
  else if (DJ_LIVE && djMemeChoix(avant, choix)) return;
  djRendBas();
  djRendHaut();
  if (DJ.fini) djFinRend();
}

/**
 * RESOUDRE LE TOUR — le seul endroit ou le monde avance. Les deux modes y arrivent par
 * des chemins differents : le tour par tour quand TOUT LE MONDE a choisi, le live quand
 * le battement tombe. Le reste (descendre, boucler, tomber) est identique, et c'est
 * pourquoi il vit ici et non dans l'un des deux.
 */
function djResout() {
  if (!DJ || DJ.fini) return;
  djPas(DJ);
  // LE BATTEMENT REPART D'ICI, en mode live : de la resolution, et non de l'instant ou
  // l'on a choisi. Sans ca, un tour resolu tard rognerait le suivant.
  DJ.bat = Date.now();
  // LE DONJON A UNE FIN : franchir les marches du DERNIER etage le boucle. Le gardien
  // les barre tant qu'il est debout — mais il arrive qu'aucune case ne puisse
  // l'accueillir, et sans ce garde-fou la descente continuait alors sans fin.
  if (DJ.descend && DJ.dernier && DJ.etage >= DJ.dernier) {
    DJ.fini = 'gagne';
    djDit(DJ, 'Vous remontez à l\'air libre : le donjon est bouclé !', 'bien');
    djSolde(DJ, true);
  } else if (DJ.descend) djPose(DJ, DJ.etage + 1);
  if (DJ.fini === 'perdu') djDit(DJ, 'Votre équipe est tombée.', 'mal');
}

/**
 * OU VA-T-ON, QUAND LE STYLET EST LA ? Le heros est le centre, la pointe donne la
 * direction : c'est un manche a balai pose sur le personnage, et non une case a viser.
 *
 * La regle d'avant prenait le SIGNE de l'ecart en cases (`Math.sign(tx - a.x)`), ce qui
 * rendait une diagonale des que la pointe n'etait pas parfaitement alignee : montrer un
 * point cinq cases a droite et une case en bas faisait marcher en biais alors qu'on
 * demandait visiblement « a droite ». On decoupe donc le tour en HUIT SECTEURS de
 * quarante-cinq degres et on prend celui ou tombe la pointe — au-dessus, c'est le haut ;
 * au-dessus et un peu a droite, c'est encore le haut, jusqu'a vingt-deux degres et demi.
 *
 * `dx` et `dy` sont en pixels, du heros vers la pointe ; l'axe Y descend, comme partout
 * dans un canvas.
 */

/* `djDirVers` et `DJ_MORT` ont rejoint `donjon-regles.js` : viser avec le doigt n'est
 * pas propre a cet ecran-la — la page de l'ami (`duo-client.js`) vise pareil, et les
 * deux doivent se comporter au degre pres. */

/**
 * LE STYLET. Tant que la pointe est sur l'ecran du haut, le heros MARCHE VERS ELLE —
 * n'importe ou, pas seulement sur une case voisine. Un doigt sur une carte veut aller la
 * ou il pointe ; lui demander de viser une croix directionnelle serait lui retirer le
 * seul avantage qu'il a sur le clavier.
 */
function djVise(cx, cy) {
  var a = djJoueur(1);
  var cv = $('#djVue');
  if (!DJ || !a || a.pv <= 0 || !cv || !cv.getBoundingClientRect) return;
  // MENU OUVERT SUR LA PLAQUE, ON NE JOUE PLUS. La vue reste visible — c'est tout
  // l'interet d'une fenetre qui ne couvre que le bas — mais un doigt qui la touche
  // pendant qu'on lit une fiche est un doigt qui a rate le panneau, pas un ordre.
  if (djMenuCouvre()) return;
  var r = cv.getBoundingClientRect();
  var W = r.width, H = r.height;
  var px = cx - r.left, py = cy - r.top;
  var t, ox, oy;
  if (!DJ.coupe) {
    var js = DJ.acteurs.filter(function (k) { return k.k === 'joueur'; });
    var b = js[1] && js[1].pv > 0 ? js[1] : a;
    t = djTuileTaille(W, H, false);
    ox = W / 2 - ((a.x + b.x) / 2) * t - t / 2;
    oy = H / 2 - ((a.y + b.y) / 2) * t - t / 2;
  } else {
    var lv = Math.floor(W / 2);
    if (px > lv) return;                       // la moitie droite appartient au joueur 2
    t = djTuileTaille(W, H, true);
    ox = (lv - 1) / 2 - a.x * t - t / 2;
    oy = H / 2 - a.y * t - t / 2;
  }
  // le heros a l'ecran, et le vecteur qui va de lui a la pointe
  var hx = ox + a.x * t + t / 2, hy = oy + a.y * t + t / 2;
  var vx2 = px - hx, vy2 = py - hy;
  if (Math.abs(vx2) < t * DJ_MORT && Math.abs(vy2) < t * DJ_MORT) {
    return djChoisit(a, { t: 'attend' });
  }
  var d = djDirVers(vx2, vy2);
  djChoisit(a, { t: 'pas', dx: d[0], dy: d[1] });
}

/* -------------------------------------------------------------- ouvrir, fermer ---*/

/* Le CHOIX DES HEROS — `DJ_CHOIX`, la grille, les dix starters — a demenage dans
 * `donjon-rendu.js` : le jeu a deux en ligne montre exactement le meme ecran, et une
 * deuxieme liste des especes jouables aurait diverge au premier Pokemon ajoute. Ce
 * fichier-ci n'en garde que les quatre accroches propres a l'ecran local, plus bas.
 */

/* ================================================== LE CARNET DE MARCHE ======
 * DEUX MODES, UNE SEULE CARTOUCHE DEDOUBLEE. « Storyline » est l'aventure ecrite ;
 * « Dungeon Crawler » est la descente sans fin, celle qui avance ici. Les deux lancent
 * le meme moteur. Il y a eu un second MODE (`DJ_MODE`, valeurs « crawler » et
 * « histoire ») le temps d'une matinee : il est parti le 5 octobre 2026, avec la
 * cartouche qui le portait. L'histoire n'est pas un autre jeu, c'est ce qu'on fait dans
 * celui-la — et un mode a part coupait la progression en deux.
 *
 * CE QUI SE GARDE, EN CRAWLER. Un donjon fini leve le PALIER : le suivant commence plus
 * BAS, donc avec des ennemis plus hauts (leur niveau suit l'equipe ET l'etage). Ce qui
 * se garde avec, c'est l'EQUIPE — chaque espece qu'on possede, au niveau ou on l'a
 * laissee. Un donjon perdu ne garde RIEN : ni les niveaux pris, ni les recrues. C'est ce
 * qui fait qu'on hesite a descendre un etage de plus, et sans ce risque la progression
 * n'en serait pas une.
 */
var DJ_SAUVE = null;
/* `DJ_DEPART` est le NIVEAU de depart, et il vit dans les regles (10). Une liste des
 * deux especes de depart portait le meme nom ici — donc l'ecrasait, ce fichier etant
 * charge apres : les cartes annoncaient « NIV. pikachu,kubfu » des qu'un starter
 * n'avait pas de niveau garde, et `djTotalEquipe` comparait un tableau a un nombre. */
/* `DJ_RECRUE` a demenage dans les regles : le salon du jeu a deux ne charge pas ce
 * fichier-ci, et chaque ennemi abattu y cassait le tour. */

function djSauveNeuve() {
  return {
    palier: 1, finis: 0,
    /* TROIS DANS LA POCHE AU DEPART — Wushours, Carapuce, Goinfrex (2 octobre 2026).
     * Le reste se gagne en descendant : un Pokemon devient jouable apres l'avoir
     * endormi, reveille et ramene en BOUCLANT le donjon.
     *
     * PIKACHU EN EST SORTI, et ce n'est pas une punition : il etait le visage de la
     * serie, pas un profil. Goinfrex etait deja jouable comme espece du troisieme
     * joueur : il entre maintenant dans la poche de depart.
     *
     * CE QUE LES CHIFFRES DISENT, AU NIVEAU 5 (mesure le 2 octobre 2026) : Wushours
     * frappe a 15 avec 60 PV, Carapuce a 8,6 avec 80, Goinfrex a 15,1 avec 80 — et les
     * trois ont la MEME vitesse. Goinfrex n'est donc pas un troisieme profil, c'est le
     * meilleur des trois a tous les postes ; Carapuce ne tient que par ses PV. Le jour
     * ou l'on equilibre, c'est ici qu'il faut revenir : trois cartes dont une domine ne
     * font pas un choix, elles font une bonne reponse et deux mauvaises. */
    equipe: { kubfu: { n: 5, xp: 0 }, squirtle: { n: 5, xp: 0 }, munchlax: { n: 5, xp: 0 } },
    /* LES TROIS CHOIX, le troisieme compris : la place du renfort se retient meme quand
     * personne ne vient, et un champ absent de la sauvegarde neuve est un champ qu'on
     * oublie de relire. */
    choix: { 1: 'kubfu', 2: 'squirtle', 3: 'munchlax' },
    /* LES TROIS CHAMPS DU HUB, ecrits ici meme vides : `argent` et `sac` existaient deja
     * (`djSolde` les pose), mais ne figuraient dans AUCUNE des deux fonctions de
     * sauvegarde — donc `djSauveLit` les jetait, et une descente bouclee avec 900 P
     * rendait un hub a zero au premier rechargement de la page. Un champ qui n'est pas
     * dans la sauvegarde neuve est un champ qu'on oublie de relire. */
    argent: 0, sac: [], stock: [],
    /* LES DEUX CHAMPS DES MISSIONS (objectif 8). `missions` est le CARNET — ce qu'on a
     * accepte, et qui survit a une descente ratee ; `descentes` compte les retours, gagnes
     * comme rates, et c'est lui qui renouvelle le tableau du hub. Ecrits ici parce que la
     * lecon de l'objectif 9 vaut a la lettre : un champ absent de la sauvegarde neuve est
     * un champ qu'on oublie de relire. */
    missions: [], descentes: 0,
    /* ET LE REPERE, ecrit ici meme a vide : la lecon vaut a la lettre depuis l'objectif 9
     * — un champ absent de la sauvegarde neuve est un champ qu'on oublie de relire. */
    repere: null,
    /* L'HEURE DU VILLAGE ET LE RITUEL — deux champs de rien du tout, declares ici parce
     * qu'un champ absent de la sauvegarde neuve est un champ qu'on oublie de relire. */
    heure: 'jour', rituel: -1,
    /* LA BOITE AUX LETTRES, et le compte de retours de la derniere tournee. `poste: -1`
     * et non 0 : a zero, la premiere arrivee au bourg ne declencherait rien (on n'a pas
     * encore descendu) et la poste s'ouvrirait vide le jour ou on la decouvre. */
    lettres: [], poste: -1,
    /* LA PROGRESSION DE L'HISTOIRE, et c'est UNE SEULE variable (point 6 des vingt-neuf,
     * `docs/histoire/README.md`) : tout en decoule — ce que disent les habitants, les
     * lieux ouverts, les donjons accessibles. Rien ne se debloque separement.
     *   `chapitre: 0` = l'histoire n'a pas commence. 1 = on joue le premier.
     *   `chapPas` n'est PAS une seconde progression : c'est le curseur de REPRISE a
     *   l'interieur du chapitre en cours (quelle scene a deja ete jouee), pour qu'une
     *   console refermee au milieu d'une scene ne rejoue pas le briefing du matin.
     * Les deux traversent `sauvePropre` (`lib/duo.js`) : un champ que le salon ne relit
     * pas est un champ qu'il EFFACE au premier bulletin — la lecon est payee quatre fois
     * (missions, sac, heure, lettres), elle ne se repaiera pas une cinquieme. */
    chapitre: 0, chapPas: 0,
  };
}

/** LE REPERTOIRE RELU DU DISQUE — la FORME seule. Les identifiants sont verifies plus
 *  tard, contre le tableau d'apprentissage de l'espece (`djMovesReprend`) : ici on ne
 *  connait ni l'espece ni ce qu'elle apprend, on borne donc a quatre cases et a des
 *  identifiants d'allure raisonnable. */
function djMovesRelus(v) {
  if (!Array.isArray(v)) return [];
  var l = [];
  v.forEach(function (g) {
    var id = g && typeof g === 'object' ? g.i : g;
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id) || l.length >= 4) return;
    l.push(g && g.off ? { i: id, off: 1 } : { i: id });
  });
  return l;
}

/** UN OBJET RELU DU DISQUE. C'est du localStorage : n'importe quoi a pu l'ecrire, et un
 *  identifiant inconnu ne doit pas arriver jusqu'au rendu, qui afficherait « ? ». */
function djObjetRelu(o) {
  if (!o || typeof o !== 'object') return null;
  var t = String(o.t || '');
  if (!DJ_OBJETS[t]) return null;
  var c = { t: t };
  if (o.ty) c.ty = String(o.ty);
  return c;
}

/** Une liste d'objets relue, bornee a ses cases. */
function djObjetsRelus(v, max) {
  if (!Array.isArray(v)) return [];
  var l = [];
  v.forEach(function (o) {
    var c = djObjetRelu(o);
    if (c && l.length < max) l.push(c);
  });
  return l;
}

/* ================= UNE SEULE PROGRESSION, POUR LES DEUX JEUX ===================
 *
 * L'arcade et le salon en ligne sont LE MEME JEU : la descente faite sur l'iPad et celle
 * faite avec un ami avancent la meme equipe, le meme palier, le meme sac. Il y avait
 * pourtant DEUX sauvegardes qui ne se voyaient pas — ce `localStorage` d'un cote, un
 * fichier du VPS de l'autre —, et l'on bouclait un donjon a deux pour retrouver son
 * equipe au niveau 5 en rouvrant la cartouche.
 *
 * LA VERITE EST LE FICHIER (`donjon-sauve.json`, sur la machine), et cette page y accede
 * par `GET/POST /api/dj/sauve`. Le `localStorage` reste, mais il change de role : c'est un
 * MIROIR. Il sert a deux choses, et a rien d'autre :
 *
 *   — la cartouche du rayon affiche « palier 3 · 7 Pokemon » SANS ATTENDRE une requete.
 *     Elle est dessinee avant toute descente, dans une fonction qui n'est pas asynchrone ;
 *   — si l'app ne repond pas, on joue quand meme avec ce qu'on avait.
 *
 * La regle qui evite les deux verites : **on relit le serveur avant chaque descente**
 * (`djSauveCharge`, appelee par `djOuvre` et par `djLance`), et on ecrit aux deux endroits
 * a chaque fois que la progression bouge. Le salon fait exactement la meme chose de son
 * cote (`relis()` dans `bin/duo.js`).
 */

/** Relire la sauvegarde en se mefiant d'elle : fichier ou `localStorage`, c'est du texte
 *  que n'importe quoi a pu ecrire. Tout champ douteux retombe sur le neuf. */
function djSauveDe(v) {
  var s = djSauveNeuve();
  if (v && typeof v === 'object') {
    if (+v.palier > 0) s.palier = Math.min(60, Math.round(+v.palier));
    if (+v.finis > 0) s.finis = Math.round(+v.finis);
    if (v.equipe && typeof v.equipe === 'object') {
      Object.keys(v.equipe).forEach(function (id) {
        var m = v.equipe[id] || {};
        var n = Math.round(+m.n || 0);
        if (!(n > 0)) return;
        // `s` : le chromatique, relu comme le niveau. Sans lui, un Pokemon decroche
        // chromatique redevenait ordinaire au premier rechargement de la page.
        s.equipe[String(id)] = { n: Math.min(100, n), xp: Math.max(0, Math.round(+m.xp || 0)),
          s: m.s ? 1 : 0, m: djMovesRelus(m.m) };
      });
    }
    if (v.choix && v.choix[1] && v.choix[2]) s.choix = { 1: String(v.choix[1]), 2: String(v.choix[2]) };
    /* L'ARGENT, LE SAC ET LE STOCKAGE. Les deux premiers etaient ECRITS par `djSolde` et
     * jamais relus : la sauvegarde du disque les portait, cette fonction les jetait en
     * repartant de `djSauveNeuve`, et l'on retrouvait un sac vide et zero Poke a chaque
     * ouverture de l'onglet. Le hub rend ce trou visible — il n'aurait rien a montrer. */
    if (+v.argent > 0) s.argent = Math.round(+v.argent);
    s.sac = djObjetsRelus(v.sac, DJ_SAC_CASES);
    s.stock = djObjetsRelus(v.stock, DJ_STOCK_CASES);
    /* LE CARNET DE MISSIONS, relu avec la meme mefiance que le sac : une forme inconnue ou
     * un objet retire du catalogue rendrait une mission impossible a remplir, qui
     * occuperait une des trois places pour toujours. `djMissionRelue` la jette. */
    if (Array.isArray(v.missions)) {
      v.missions.forEach(function (m) {
        var c = djMissionRelue(m);
        if (c && s.missions.length < DJ_MISSION_PORTE) s.missions.push(c);
      });
    }
    if (+v.descentes > 0) s.descentes = Math.round(+v.descentes);
    /* LE REPERE SE RELIT, sinon il n'existe que le temps d'une session — c'est-a-dire
     * jamais, puisque tout son objet est de survivre a la fermeture de la console.
     * `djRepereRelu` le jette s'il ne porte pas de quoi refabriquer une partie. */
    var rep = (typeof djRepereRelu === 'function') ? djRepereRelu(v.repere) : null;
    if (rep) s.repere = rep;
    // L'HEURE DU VILLAGE : trois valeurs, rien d'autre n'est accepte — c'est elle qui
    // decide de la lumiere et de qui est dehors.
    if (typeof DJ_VILLE_HEURES !== 'undefined' && DJ_VILLE_HEURES.indexOf(v.heure) >= 0) {
      s.heure = v.heure;
    }
    if (+v.rituel >= 0) s.rituel = Math.round(+v.rituel);
    /* LE CHAPITRE, borne au dernier ecrit : une sauvegarde qui annonce le chapitre 400
     * ouvrirait un `DJ_CHAPITRES[400]` qui n'existe pas, et l'histoire se tairait sans
     * qu'on sache pourquoi. `djChapMax` dit combien on en a ecrit. */
    if (+v.chapitre > 0) s.chapitre = Math.min(djChapMax(), Math.round(+v.chapitre));
    if (+v.chapPas > 0) s.chapPas = Math.min(999, Math.round(+v.chapPas));
  }
  return s;
}

/** Le miroir, tel qu'il est sur cette machine-ci. */
function djSauveMiroir() {
  var v = null;
  try { v = JSON.parse(localStorage.getItem('pd_dj_crawler') || 'null'); } catch (e) {}
  return v;
}

/** Relire le miroir. C'est ce que lisent les fonctions SYNCHRONES — la cartouche du rayon,
 *  la poche — avant que le serveur ait repondu. */
function djSauveLit() {
  DJ_SAUVE = djSauveDe(djSauveMiroir());
  return DJ_SAUVE;
}

/**
 * ALLER CHERCHER LA VERITE, puis la refleter. A appeler avant toute descente : c'est le
 * seul moment ou l'on a besoin d'etre juste, et le seul ou l'on peut attendre.
 *
 * LA REPRISE DE L'ANCIENNE PROGRESSION se fait ici, une fois pour toutes : si le serveur
 * n'a PAS ENCORE de fichier (`existe: false`) et que le miroir porte une partie commencee,
 * c'est celle de l'iPad d'avant ce changement — on la POUSSE, et elle devient la
 * progression commune. Sans ca, partager la sauvegarde aurait voulu dire repartir de zero.
 */
async function djSauveCharge() {
  var recu = null;
  try {
    recu = await fetch(api('/api/dj/sauve')).then(function (r) { return r.json(); });
  } catch (e) { recu = null; }
  if (!recu) { djSauveLit(); return DJ_SAUVE; }
  var loin = djSauveDe(recu);
  if (recu.existe === false) {
    var ici = djSauveDe(djSauveMiroir());
    if (djSauveCommencee(ici)) {
      DJ_SAUVE = ici;
      djSauveEcrit();
      return DJ_SAUVE;
    }
  }
  DJ_SAUVE = loin;
  djSauveMiroirEcrit();
  return DJ_SAUVE;
}

/** Une progression a-t-elle commence ? Le palier, les donjons boucles, une recrue, une
 *  piece — n'importe lequel des quatre suffit a dire « il y a quelque chose a garder ». */
function djSauveCommencee(s) {
  if (!s) return false;
  /* « PLUS QUE CE QU'ON A AU DEPART », ET NON « PLUS DE DEUX ». Le nombre etait fige, et
   * la poche de depart a grossi le jour ou Carapuce y est entre : toute partie neuve se
   * serait declaree commencee, donc poussee au serveur — un fichier ecrit pour dire qu'il
   * n'y a rien a dire, et qui ECRASE celui d'un autre appareil. On lit donc la poche
   * neuve, qui est la seule verite sur ce qu'on possede sans avoir joue. */
  var depart = Object.keys(djSauveNeuve().equipe || {}).length;
  return (s.palier || 1) > 1 || (s.finis || 0) > 0
    || Object.keys(s.equipe || {}).length > depart || (s.argent || 0) > 0;
}

function djSauveMiroirEcrit() {
  try { localStorage.setItem('pd_dj_crawler', JSON.stringify(DJ_SAUVE)); } catch (e) {}
}

/**
 * ECRIRE LA PROGRESSION — AUX DEUX ENDROITS. Le fichier d'abord (c'est la verite, et c'est
 * lui que le salon relira), le miroir ensuite (pour la cartouche et pour le jour ou l'app
 * ne repond pas). L'envoi ne se fait pas attendre : `djSolde` est appele au milieu d'un
 * tour, et l'on ne suspend pas un tour de jeu pour un aller-retour reseau.
 */
function djSauveEcrit() {
  djSauveMiroirEcrit();
  try {
    fetch(api('/api/dj/sauve'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(DJ_SAUVE),
    }).catch(function () {});
  } catch (e) {}
}

/* La forme du donjon au palier p — `djLongueur` et `djProfondeur` — a rejoint
 * `donjon-regles.js` : elle decrit le DONJON, pas l'ecran, et l'arbitre du jeu a
 * deux (`lib/duo.js`) charge les regles seules. */

/** Ce qu'on possede : les deux de depart plus tout ce qu'on a recrute. */
function djPoche() {
  var s = DJ_SAUVE || djSauveLit();
  return s.equipe || {};
}
function djPossede(id) { return !!djPoche()[id]; }

function djChoixLit() {
  try {
    var v = JSON.parse(localStorage.getItem('pd_dj_heros') || 'null');
    /* LE TROISIEME EST FACULTATIF DANS CE QUI EST DEJA ECRIT : une cartouche d'avant la
     * troisieme vedette n'en a pas, et jeter l'ensemble pour ca ferait reprendre les deux
     * premiers au hasard. On retombe sur Goinfrex. */
    if (v && v[1] && v[2]) {
      DJ_CHOIX = { 1: String(v[1]), 2: String(v[2]), 3: String(v[3] || DJ_TROIS) };
    }
  } catch (e) {}
}
function djChoixGarde() {
  try { localStorage.setItem('pd_dj_heros', JSON.stringify(DJ_CHOIX)); } catch (e) {}
}

/* ------------------------------------------ LES QUATRE ACCROCHES DE L'ECRAN ---
 * `djChoixRend` ne sait pas sur quel ecran elle dessine. En local, ce qu'on possede
 * vient du localStorage, le choix s'y retient, et les deux joueurs partagent une
 * tablette : le premier vise au stylet, le second aux fleches. En ligne,
 * `duo-client.js` redefinit les quatre autrement — le dernier script charge gagne,
 * comme pour `djCadence`. */
function djChoixQui(n) {
  if (n === 1) return DJ_SOLO ? 'TOI · STYLET' : 'JOUEUR 1 · STYLET';
  /* LA TROISIEME PLACE NE SE JOUE PAS SUR CETTE TABLETTE : elle arrive par un lien, et
   * elle est souvent vide. Son libelle le DIT — « EN RÉSERVE » — sinon on chercherait
   * comment la prendre en main, et la reponse serait « on ne peut pas ». Le choix, lui,
   * sert : il est pret quand quelqu'un se connecte. */
  if (n === 3) return 'JOUEUR 3 · EN RÉSERVE';
  return DJ_SOLO ? 'COÉQUIPIER · IA' : 'JOUEUR 2 · FLÈCHES';
}

/* LA CINQUIEME ACCROCHE — le hub. Il n'existe qu'ici : en ligne on entre directement dans
 * la descente, et le salon n'a ni argent ni stockage a garder. `djHubSauve` rend `null`
 * dans `donjon-rendu.js`, donc la rangee et la fenetre restent absentes chez l'ami sans
 * qu'une seule ligne y teste le nom de l'ecran. */
function djHubSauve() { return DJ_SAUVE || djSauveLit(); }

function djPalierInfo() {
  var sv = DJ_SAUVE || djSauveLit();
  var f0 = djProfondeur(sv.palier);
  return {
    palier: sv.palier, premier: f0, dernier: f0 + djLongueur(sv.palier) - 1,
    combien: Object.keys(djPoche()).length,
  };
}

async function djOuvre() {
  // LE MIROIR D'ABORD, pour que l'ecran de choix ait quelque chose a montrer tout de
  // suite ; la VERITE ensuite, avant qu'on puisse descendre (plus bas, apres le monde).
  djSauveLit();
  $('#rayon').classList.add('off');
  $('#dj').classList.add('on');
  var fin = $('#djFin');
  if (fin) fin.classList.remove('on');
  if (!DJ_MONDE) {
    DJ_MONDE = await fetch(api('/api/pmd/monde')).then(function (r) { return r.json(); })
      .catch(function () { return null; });
  }
  /* LE RELEVE DU COURRIER, a cote du monde et SANS attendre : la poste du bourg peut
   * rester muette une seconde, le donjon ne doit pas. Il ne se demande qu'une fois par
   * ouverture de la cartouche (50 ko, cache un jour cote serveur). */
  if (!DJ_COURRIER) {
    fetch(api('/api/pmd/courrier')).then(function (r) { return r.json(); })
      .then(function (c) { DJ_COURRIER = c || null; })
      .catch(function () {});
  }
  if (!DJ_MONDE || !DJ_MONDE.especes || !Object.keys(DJ_MONDE.especes).length) {
    DJ = null;
    var j = $('#djJournal');
    if (j) j.textContent = 'le donjon est injoignable — le simulateur ne répond pas';
    return;
  }
  /* LA PROGRESSION COMMUNE, relue sur la machine : c'est peut-etre une descente faite a
   * deux qui a leve le palier, et c'est ici qu'on doit le savoir — l'ecran de choix montre
   * les niveaux et le palier, et c'est lui qui lance la descente. */
  await djSauveCharge();
  djChoixLit();
  // Un choix garde qu'on ne POSSEDE plus — sauvegarde effacee, casting change — ne doit
  // pas rester affiche : on ne pourrait plus le reprendre apres en avoir change.
  var a = djJouables();
  DJ_PLACES.forEach(function (n) {
    if (a.indexOf(DJ_CHOIX[n]) < 0) DJ_CHOIX[n] = a[n - 1] || a[0];
  });
  $('#djChoix').classList.add('on');
  djChoixRend();
}

/**
 * POSER L'EQUIPAGE IMPOSE SUR LES TROIS PLACES, et l'INSCRIRE dans la poche au besoin.
 *
 * ON NE L'IMPOSE QU'AU MOMENT DE PARTIR EN MISSION, jamais a l'ouverture du jeu : on
 * compose son equipe comme d'habitude, on va au bourg avec elle, et c'est en tapant
 * PARTIR sur la ligne du chapitre qu'elle cede la place aux trois heros. C'est la
 * formulation exacte de la decision du 2 octobre : « ce n'est pas le donjon qui est
 * ferme, c'est la MISSION qui impose son equipage ».
 *
 * Les trois sont la poche de depart de toute sauvegarde (`djSauveNeuve`), mais une partie
 * a pu etre jouee longtemps : rien ne garantit qu'ils y soient encore. On n'ajoute que ce
 * qui MANQUE, et on ne les ramene pas a 5 — une equipe montee garde ses niveaux, c'est la
 * meme poche et c'est le meme jeu.
 */
function djHistoireCasting() {
  var sv = DJ_SAUVE || djSauveLit();
  // L'INSCRIPTION DANS LA POCHE VIT DANS LES REGLES D'HISTOIRE (`djHistoirePoche`), pas
  // ici : le salon en a besoin aussi, et deux versions auraient donne deux niveaux de
  // depart pour le meme Pokemon sur la meme sauvegarde.
  if (djHistoirePoche(sv) && typeof djSauveEcrit === 'function') djSauveEcrit();
  djHistoireEquipe().forEach(function (id, i) { DJ_CHOIX[i + 1] = id; });
  djChoixGarde();
}

/**
 * DESCENDRE : c'est ici que la partie commence vraiment.
 *
 * Les heros ne naissent plus au niveau 5 mais AU NIVEAU OU LA SAUVEGARDE LES A LAISSES,
 * et le donjon ne commence plus au premier etage mais a la profondeur du palier. C'est
 * la meme phrase dite deux fois : on reprend la ou on s'etait arrete.
 */
/**
 * LA REPONSE AU REPERE, ENCAISSEE PAR L'ECRAN.
 *
 * Les regles posent la question (`djPose` → `djBullePose`) et deposent la reponse dans
 * `e.bulleRep` ; ECRIRE la sauvegarde, en revanche, n'appartient qu'a l'ecran — le salon
 * n'a pas de `DJ_SAUVE`, et c'est la meme frontiere que partout ailleurs.
 *
 * `repereVu` est pose QUOI QU'ON REPONDE : la question ne se repose pas, meme si l'on a
 * dit non. On ne la revoit qu'a la descente suivante.
 */
function djRepereVeille() {
  if (!DJ || !DJ.bulleRep) return;
  /* LA REPRISE : on garde la partie telle quelle, ou l'on abandonne — et abandonner se
   * solde comme une chute, par les regles qui savent deja le faire. Le repere part dans
   * les deux cas : repris, il a servi ; abandonne, il n'a plus d'objet. */
  if (DJ.bulleRep.id === 'reprise') {
    var abandon = DJ.bulleRep.i !== 0;
    DJ.bulleRep = null;
    if (DJ_SAUVE) DJ_SAUVE.repere = null;
    if (!abandon) {
      djDit(DJ, 'On repart d’ici.', 'bien');
      if (typeof djSauveEcrit === 'function') djSauveEcrit();
      return;
    }
    /* `djSolde(e, false)` fait tout : la facture, l'encaissement sur la sauvegarde et le
     * compteur de retours. On passe par lui et non par `djPerteEncaisse` a la main — c'est
     * la meme sortie que n'importe quelle descente perdue, et elle n'a aucune raison
     * d'avoir deux chemins. */
    djSolde(DJ, false);
    DJ.fini = 'perdu';
    djFinRend();
    return;
  }
  if (DJ.bulleRep.id !== 'repere') return;
  var i = DJ.bulleRep.i;
  DJ.bulleRep = null;
  DJ.repereVu = 1;
  if (i !== 0) { djDit(DJ, 'Pas de repère : la descente se joue d’une traite.', ''); return; }
  if (!DJ_SAUVE) return;
  DJ_SAUVE.repere = djRepereDe(DJ);
  djSauveEcrit();
  djDit(DJ, 'Repère posé. Tu peux fermer la console : on reprendra d’ici.', 'bien');
}

async function djLance(palier, hist) {
  /* UNE DESCENTE QUI SERT UN CHAPITRE IMPOSE SON EQUIPAGE, et elle l'impose ICI — au
   * moment de partir, pas a l'ouverture du jeu. On compose son equipe normalement, on
   * arrive au bourg avec elle, et c'est le bouton PARTIR de la ligne du chapitre qui
   * appelle les trois heros. Ce qu'on avait choisi n'est pas perdu : `djChoixGarde` a
   * ecrit le trio courant avant qu'on le remplace, et `sv.choix` le rend au retour. */
  var mission = hist && typeof djHistoireDescente === 'function'
    ? djHistoireDescente(DJ_SAUVE || djSauveLit()) : null;
  if (mission) djHistoireCasting();
  var un = DJ_CHOIX[1], deux = DJ_CHOIX[2];
  djChoixGarde();
  // LE COMPTOIR NE SURVIT PAS AU DEPART : reste ouvert, il se retrouverait par-dessus le
  // donjon au premier tour (meme faute que le menu de pause laisse ouvert sous la carte de fin).
  djVilleFerme();
  $('#djChoix').classList.remove('on');
  var fin = $('#djFin');
  if (fin) fin.classList.remove('on');
  // Les listes d'apprentissage AVANT de fabriquer les heros : sans elles, ils naitraient
  // sans une seule attaque et les quatre boutons seraient vides.
  await Promise.all([djApprendCharge(un), djApprendCharge(deux)]);
  /* ET LA PROGRESSION UNE DERNIERE FOIS, a l'instant du depart. L'ecran de choix peut etre
   * reste ouvert une heure, et le donjon a deux avoir tourne pendant ce temps-la : c'est
   * le NIVEAU des heros et le PALIER qui se decident ici, on ne les prend pas dans une
   * copie qui a vieilli. Deux cents octets, une fois par descente. */
  await djSauveCharge();
  var sv = DJ_SAUVE || djSauveLit();
  /* LE DONJON SE CHOISIT A LA GUILDE. Avant le bourg il n'y en avait qu'un — celui du
   * palier — et ce parametre n'existait pas. On peut desormais redescendre dans un
   * donjon deja boucle ; il est borne au palier atteint, parce que la liste vient de
   * l'ecran et que l'ecran n'est pas une source sure. */
  var cible = Math.max(1, Math.min(Math.round(+palier || sv.palier), Math.max(1, sv.palier)));
  /* LE CHAPITRE CHOISIT SON DONJON, ET SA LONGUEUR (point 7 des vingt-neuf). Meme
   * generateur, meme biome, meme gardien au fond — mais longueur FIXE et ecrite dans le
   * chapitre, parce qu'un donjon d'histoire n'est pas un donjon : c'est UN des quatre
   * temps d'un chapitre, et le premier fait trois etages. Rendu a `djLongueur`, il en
   * aurait fait cinq au palier 1 et trente-quatre au palier 30 — on aurait oublie pourquoi
   * on descendait.
   *
   * Et son palier n'est PAS borne par celui de la sauvegarde : c'est le chapitre qui le
   * nomme, pas l'ecran. La liste du comptoir reste bornee, elle (`djDonjonsOuverts`) ;
   * celle-ci ne vient pas d'un tap sur un bouton mais d'une table ecrite a la main — et
   * c'est aussi pourquoi le geste ne porte PAS de palier quand il porte `hist`. */
  if (mission) cible = Math.max(1, Math.round(mission.palier || 1));
  var f0 = djProfondeur(cible);
  var long = mission ? Math.max(1, Math.round(mission.etages || 3)) : djLongueur(cible);
  var h1 = djActeur(un, djNiveauDe(un) || DJ_DEPART, 'joueur', 1);
  var h2 = djActeur(deux, djNiveauDe(deux) || DJ_DEPART, 'joueur', 2);
  // LA COULEUR VIENT DE LA POCHE, pas d'un tirage : un chromatique decroche le reste.
  h1.shiny = djShinyDe(un); h2.shiny = djShinyDe(deux);
  h1.xp = (sv.equipe[un] && sv.equipe[un].xp) || 0;
  h2.xp = (sv.equipe[deux] && sv.equipe[deux].xp) || 0;
  /* ET LE REPERTOIRE QU'ON AVAIT CHOISI. Les attaques sont refabriquees au niveau du jour
   * par `djActeur` ; on remet ensuite celles qu'on avait gardees, dans l'ordre, avec
   * leurs coupures. Les PP, eux, repartent pleins : le bourg est le repos. */
  djMovesReprend(h1, (sv.equipe[un] || {}).m);
  djMovesReprend(h2, (sv.equipe[deux] || {}).m);
  DJ = {
    graine: (Date.now() & 0xffff) || 7, etage: f0, tour: 0, journal: [], flottants: [],
    types: DJ_MONDE.types || {}, coupe: false, fini: '', descend: false,
    palier: cible, dernier: f0 + long - 1, recrues: {}, solde: '',
    acteurs: [h1, h2],
    /* LE DRAPEAU DE LA DESCENTE, et il ne vaut que pour celle-ci : « cette descente-ci
     * sert un chapitre ». Trois choses le lisent, et rien d'autre — le dormeur (qui ne
     * nait pas), `djBoss` (qui prend le gardien nomme), et `djSolde` (qui franchit le pas
     * du chapitre). Un chapitre boucle, la meme descente repart sans lui. */
    histoire: mission ? 1 : 0,
    gardien: (mission && mission.gardien) || null,
    /* LE SAC REPART D'OU IL S'EST ARRETE. Il est garde par `djSolde` a la seule
     * condition d'avoir BOUCLE la descente — tomber le perd. C'est l'ecran qui le
     * ressert, parce que c'est l'ecran qui tient la sauvegarde : le salon, lui, n'a ni
     * `DJ_SAUVE` ni rien a ressortir, et ses parties en ligne partent le sac vide. */
    sac: (sv.sac || []).slice(0, DJ_SAC_CASES),
    argent: Math.max(0, Math.round(sv.argent || 0)),
  };
  /* LES MISSIONS PRISES DESCENDENT AVEC L'EQUIPE (objectif 8), et AVANT `djPose` : c'est
   * lui qui seme l'objet a rapporter et couche le Pokemon perdu, et il le fait des le
   * premier etage si c'est la que la mission les attend. */
  djMissionsPose(DJ, sv.missions || []);
  djPose(DJ, f0);
  djDit(DJ, djDonjonNom(cible) + ' — ' + long + ' étages, le gardien attend au '
    + DJ.dernier + 'e.', 'bien');
  // Les sprites sont l'oeuvre de la communaute PMDCollab, sous CC BY-NC : le credit se
  // porte, il ne se cache pas dans un commentaire du code.
  djDit(DJ, 'Sprites : PMDCollab / SpriteCollab — CC BY-NC.', '');
  djRendBas();
  djRendHaut();
  // LE BATTEMENT PART AVEC LA PARTIE, s'il est demande : pose ici, il compte a partir de
  // l'instant ou l'etage s'affiche et non de celui ou le bouton a ete tape.
  djLiveMaj();
  djBoucle();
}

/**
 * LA CARTE DE FIN. Elle dit ce qui a ete GARDE, et c'est tout ce qui compte : une
 * descente gagnee ecrit les niveaux, les recrues et le palier suivant ; une descente
 * perdue n'ecrit rien, et il faut le lire noir sur blanc plutot que de le deviner en
 * retrouvant son equipe au niveau d'avant.
 *
 * ET DEPUIS L'OBJECTIF 10, ELLE DIT CE QU'ON A PAYE : l'argent porte et chaque objet
 * perdu, poste par poste (`djPerteLignes`, dans `donjon-rendu.js` — l'ecran de l'ami
 * affiche la meme facture). Une punition qu'on ne lit pas n'en est pas une : on retrouvait
 * son sac vide au hub sans savoir a quel moment il s'etait vide.
 */
function djFinRend() {
  // LA CARTE DE FIN PASSE DEVANT TOUT : un menu reste ouvert dessous se retrouverait
  // a l'ecran au premier retour, sur une partie qui n'existe plus.
  djMenuFerme();
  var d = $('#djFin'), c = $('#djFinIn');
  if (!d || !c || !DJ) return;
  var gagne = DJ.fini === 'gagne';
  var g = DJ.gains || { niveaux: [], recrues: [], palier: 0 };
  d.classList.toggle('perdu', !gagne);
  c.textContent = '';
  var h = document.createElement('h3');
  h.textContent = gagne ? 'DONJON BOUCLÉ' : 'ÉQUIPE À TERRE';
  var p = document.createElement('p');
  p.textContent = gagne
    ? 'Le gardien du ' + DJ.etage + 'e étage est tombé. Progression enregistrée — le prochain donjon '
      + 'commence à l\'étage ' + djProfondeur(g.palier || 1) + '.'
    : 'Tombés à l\'étage ' + DJ.etage + '. L\'argent porté et le sac sont perdus ; rien n\'est '
      + 'gardé de cette descente, ni les niveaux pris, ni les recrues. On repart du palier '
      + ((DJ_SAUVE && DJ_SAUVE.palier) || 1) + '.';
  c.append(h, p);
  var lignes = [];
  g.niveaux.forEach(function (x) {
    lignes.push({ t: x.nom, v: 'niv. ' + (x.avant || '?') + ' → ' + x.n, neuf: false });
  });
  g.recrues.forEach(function (x) {
    lignes.push({ t: x.nom + (x.neuf ? ' rejoint l\'équipe' : ''), v: 'niv. ' + x.n, neuf: x.neuf });
  });
  // CE QUE LES MISSIONS ONT PAYE (objectif 8). Les lignes viennent de `donjon-rendu.js` :
  // l'ecran de l'ami lit les memes, comme pour la facture de la defaite.
  djMissionsLignes(g).forEach(function (x) {
    lignes.push({ t: x.t, v: x.v, neuf: true });
  });
  // LA FACTURE DE LA CHUTE prend la place des gains, qui sont vides par construction sur
  // une descente perdue. Les lignes viennent de `donjon-rendu.js` : l'ami lit les memes.
  if (!gagne) {
    djPerteLignes(g).forEach(function (x) {
      lignes.push({ t: x.t, v: x.v, mal: x.c === 'mal', neuf: x.c === 'bien' });
    });
  }
  if (lignes.length) {
    var ul = document.createElement('ul');
    lignes.forEach(function (x) {
      var li = document.createElement('li');
      if (x.neuf) li.className = 'neuf';
      else if (x.mal) li.className = 'mal';
      var s1 = document.createElement('span');
      s1.textContent = x.t;
      var s2 = document.createElement('i');
      s2.textContent = x.v;
      li.append(s1, s2);
      ul.appendChild(li);
    });
    c.appendChild(ul);
  }
  var b = document.createElement('div');
  b.className = 'b';
  var suite = document.createElement('button');
  suite.textContent = gagne ? 'DONJON SUIVANT' : 'REPARTIR';
  suite.onclick = function () { djRejoue(); };
  var sortir = document.createElement('button');
  sortir.className = 'gris';
  sortir.textContent = 'quitter';
  sortir.onclick = djFerme;
  b.append(suite, sortir);
  c.appendChild(b);
  d.classList.add('on');
  suite.focus && suite.focus();
}

/**
 * ENTRER AU BOURG. C'est desormais la maison : on y arrive apres avoir choisi son
 * equipe, on y revient apres chaque descente, et c'est de la guilde qu'on repart.
 *
 * LA VILLE EST UNE PARTIE COMME UNE AUTRE — meme `DJ`, meme boucle, meme plaque du bas,
 * meme battement. Les deux seules differences tiennent dans `djVillePose` : il n'y a ni
 * ennemis ni escalier. Tout le reste (camera, pas, ecran scinde, mini-carte, bulles)
 * marche parce qu'il n'a rien a apprendre.
 */
async function djVilleEntre() {
  var un = DJ_CHOIX[1], deux = DJ_CHOIX[2];
  djChoixGarde();
  djVilleFerme();
  $('#djChoix').classList.remove('on');
  var fin0 = $('#djFin');
  if (fin0) fin0.classList.remove('on');
  await Promise.all([djApprendCharge(un), djApprendCharge(deux)]);
  await djSauveCharge();
  var sv = DJ_SAUVE || djSauveLit();
  var h1 = djActeur(un, djNiveauDe(un) || DJ_DEPART, 'joueur', 1);
  var h2 = djActeur(deux, djNiveauDe(deux) || DJ_DEPART, 'joueur', 2);
  h1.shiny = djShinyDe(un); h2.shiny = djShinyDe(deux);
  h1.xp = (sv.equipe[un] && sv.equipe[un].xp) || 0;
  h2.xp = (sv.equipe[deux] && sv.equipe[deux].xp) || 0;
  // LE REPERTOIRE CHOISI SE VOIT DES LE BOURG : la plaque du bas y montre les quatre
  // attaques, et elle doit montrer celles qu'on a gardees, pas celles du tableau.
  djMovesReprend(h1, (sv.equipe[un] || {}).m);
  djMovesReprend(h2, (sv.equipe[deux] || {}).m);
  DJ = {
    graine: 7, etage: 0, tour: 0, journal: [], flottants: [], coups: [], traits: [],
    types: DJ_MONDE.types || {}, coupe: false, fini: '', descend: false,
    palier: sv.palier, recrues: {}, solde: '', acteurs: [h1, h2],
  };
  /* ON RENTRE PAR LA PLACE, TOUJOURS. Le village a plusieurs lieux depuis le 2 octobre
   * 2026 ; rentrer dans celui qu'on avait quitte serait se reveiller dans la guilde apres
   * une descente, sans savoir comment on y est arrive. */
  djVillePose(DJ, sv, 'place');
  djDit(DJ, 'Marchez dans quelqu’un pour lui parler, dans une porte pour entrer.', '');
  djRendBas();
  djRendHaut();
  djLiveMaj();
  djBoucle();
}

/** CHANGER D'EQUIPE. Le seul chemin du bourg vers l'ecran de choix : sans lui, on ne
 *  pourrait plus jamais changer de Pokemon sans fermer la cartouche. */
function djVilleEquipe() {
  djVilleFerme();
  DJ = null;
  $('#djChoix').classList.add('on');
  djChoixRend();
}

/** Repartir : on rentre au BOURG, et non a l'ecran de choix. */
function djRejoue() {
  djDoigtArrete();
  djBatArrete();
  DJ = null;
  $('#djFin').classList.remove('on');
  /* ON REDESCEND SUR LA PROGRESSION A JOUR : la descente qu'on vient de finir a ete
   * ECRITE (`djSolde`), et l'ami a peut-etre joue entre-temps. L'ecran s'affiche avec le
   * miroir et se corrige quand la verite arrive — REDESCENDRE ne doit pas attendre. */
  djSauveLit();
  djSauveCharge().then(function () { if ($('#djChoix').classList.contains('on')) djChoixRend(); });
  var a = djJouables();
  DJ_PLACES.forEach(function (n) {
    if (a.indexOf(DJ_CHOIX[n]) < 0) DJ_CHOIX[n] = a[n - 1] || a[0];
  });
  // ON RENTRE AU BOURG, et non a l'ecran de choix : c'est ce qu'un hub veut dire —
  // entre deux descentes, on est quelque part, et on y retrouve ses marchands.
  djVilleEntre();
}

function djFerme() {
  djMenuFerme();
  djVilleFerme();
  djDoigtArrete();
  djBatArrete();
  DJ = null;
  $('#djChoix').classList.remove('on');
  $('#djFin').classList.remove('on');
  $('#dj').classList.remove('on');
  $('#rayon').classList.remove('off');
}

/**
 * La boucle de dessin. Elle ne tourne QUE fenetre ouverte : un `requestAnimationFrame`
 * qui continue derriere le rayon, c'est une batterie qui se vide pour un canvas que
 * personne ne regarde.
 */
function djBoucle() {
  if (typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(function () {
    if (!DJ || !$('#dj').classList.contains('on')) return;
    DJ_ANIM++;
    /* LA SCENE D'EVOLUTION AVANCE AVEC LE TEMPS, pas avec le dessin — mais c'est ici
     * qu'on lui donne l'heure en local. Elle rend `true` au moment de la bascule et a la
     * fin : c'est le seul instant ou la plaque du bas change de Pokemon. */
    if (djEvoAvance(DJ, Date.now())) { djRendBas(); djRendHaut(); }
    // SANS REPONSE, LE MONDE REPART. C'est la contrepartie du gel : ici l'horloge est
    // celle de la page, en ligne c'est celle du salon.
    if (djOubliAvance(DJ, Date.now())) { djRendBas(); djRendHaut(); }
    // ... ET LA BULLE AUSSI. Meme contrepartie, meme horloge : un dialogue dont personne
    // ne tourne la page arrete le donjon pour de bon, et le gel n'est acceptable que
    // parce qu'il finit tout seul.
    if (djBulleAvance(DJ, Date.now())) { djRendBas(); djRendHaut(); }
    // ET LA REPONSE AU REPERE S'ENCAISSE ICI : ecrire la sauvegarde appartient a l'ECRAN,
    // les regles ne font que poser la question et deposer la reponse.
    djRepereVeille();
    // LE VILLAGE VIT MEME QUAND ON NE BOUGE PAS. Son horloge est ici, dans la boucle de
    // dessin : elle ne tourne donc que fenetre ouverte, comme le reste.
    djVilleVeille();
    djDessine();
    // LE SON SUIT LE DESSIN, et pour la meme raison : en ligne, les decisions sont
    // prises sur le VPS — seul l'ecran voit ce qui arrive, seul lui peut le sonner.
    if (typeof djSonVeille === 'function') djSonVeille(DJ);
    djBatRend();
    djBoucle();
  });
}

/* L'HORLOGE DU VILLAGE, COTE ARCADE.
 *
 * Le village n'a pas de battement — le tour n'y tombe que si l'on marche —, et les
 * badauds marchaient au tour : des qu'on s'arretait pour lire une pancarte, quatre
 * Pokemon se figeaient au milieu de la place. Un village ou rien ne bouge quand on
 * s'arrete est un decor.
 *
 * Elle ne tourne QUE dans cette page : `donjon-ecran.js` n'est pas charge par le salon
 * (`duo.html` prend `duo-client.js` a la place), et c'est ce qui garantit qu'une seule
 * horloge pousse les badauds — en ligne, c'est l'arbitre qui s'en charge et qui diffuse.
 *
 * UN CRAN TOUTES LES `DJ_PAS_CALME` : la meme cadence qu'un pas de heros, donc le
 * rapport de trois contre un (`DJ_VILLE_PAS`) vaut aussi bien quand on marche que quand
 * on regarde. */
function djVilleVeille() {
  if (!DJ || !DJ.ville || DJ.fini) return;
  // CE QUI ARRETE LE MONDE L'ARRETE POUR TOUT LE MONDE : une ceremonie, la fenetre
  // repliee. Des badauds qui continuent leur ronde derriere une evolution donneraient
  // l'impression que la scene n'a pas pris la main.
  if (typeof djGele === 'function' && djGele(DJ)) return;
  if (typeof djEnPause === 'function' && djEnPause()) return;
  /* LE PAS EN ATTENTE PART A L'HEURE. C'est l'autre moitie de la cadence du bourg : le
   * choix est pose par `djChoisit`, et si la cadence n'etait pas echue il reste la.
   * Personne d'autre ne le ferait partir — il n'y a pas de battement au village. */
  if (djVilleDu(DJ, Date.now())) djResout();
  // la cadence vit dans les regles (`djVilleVie`), pas ici : le salon appelle la meme
  djVilleVie(DJ, Date.now());
  /* ET L'HISTOIRE AVANCE ICI, dans la meme veille et pour la meme raison : UNE SEULE
   * horloge tourne a la fois, et c'est la structure qui le garantit — cette fonction vit
   * dans `donjon-ecran.js`, que le salon ne charge pas. Deux horloges sur la meme scene la
   * joueraient deux fois, et le joueur verrait chaque replique en double.
   *
   * APRES `djVilleVie`, jamais avant : un pas en attente part au tour qui vient, et une
   * scene posee avant lui arreterait le monde sur un pas que le joueur a deja choisi. */
  if (typeof djHistoireTic === 'function') djHistoireTic(DJ, DJ_SAUVE || djSauveLit());
}

/**
 * LA CARTOUCHE DU DONJON — UNE SEULE, et c'est la correction du 5 octobre 2026.
 *
 * Il y en a eu DEUX pendant une matinee : « Dungeon Crawler » et « Storyline », deux
 * modes, deux ids, deux couleurs. C'etait une erreur, et la raison est simple : les deux
 * menaient au MEME bourg, avec la MEME equipe et la MEME sauvegarde. Un rayon qui demande
 * de choisir entre deux portes avant de savoir ce qu'il y a derriere ne propose pas deux
 * parties ; et surtout, deux cartouches laissaient croire a deux progressions, alors
 * qu'il n'y en a qu'une — le palier et le chapitre vivent dans le meme fichier.
 *
 * L'HISTOIRE EST DONC DANS LE JEU, pas a cote : on ouvre la cartouche, on compose son
 * equipe, on arrive au bourg, et la mission du chapitre est la premiere ligne du comptoir
 * de la guilde (`djDepartHistoire`). C'est exactement ou l'on va chercher « qu'est-ce que
 * je fais maintenant ».
 *
 * SON PIED PORTE LES DEUX PROGRESSIONS : le chapitre ou l'on en est, et le palier. Ce
 * sont les deux seules choses qu'on veuille savoir avant de reprendre.
 */
function carteDonjon() {
  var b = document.createElement('button');
  b.className = 'rom';
  b.id = 'romDonjon';
  var vig = document.createElement('span');
  vig.className = 'vig'; vig.style.background = '#2f9e6e';
  var nom = document.createElement('span');
  nom.className = 'nom';
  nom.textContent = 'Donjon Mystère';
  var pied = document.createElement('small');
  pied.className = 'pied';
  var sv = DJ_SAUVE || djSauveLit();
  var h = (typeof djHistoireEtat === 'function') ? djHistoireEtat(sv) : null;
  // « Chapitre 1 » tout seul ne dit pas si l'on a joue — le titre, si : on le reconnait,
  // ou on ne l'a jamais vu.
  var ch = h && !h.fini
    ? 'chapitre ' + h.n + ' · ' + h.ch.titre + (sv.chapitre ? '' : ' · à commencer')
    : 'histoire terminée';
  pied.textContent = ch + '  ·  palier ' + sv.palier + ' · '
    + Object.keys(sv.equipe).length + ' Pokémon';
  nom.appendChild(pied);
  var go = document.createElement('span');
  go.className = 'go'; go.textContent = '▶';
  b.append(vig, nom, go);
  b.onclick = function () { djOuvre(); };
  return b;
}

if ($('#djQuitte')) $('#djQuitte').onclick = djFerme;
if ($('#djSacX')) $('#djSacX').onclick = djSacFerme;
if ($('#djMovX')) $('#djMovX').onclick = djMovBouton;

/* ====================================== LE MENU DE PAUSE, COTE ARCADE (obj. 38) ===
 * Le dessin est dans `donjon-rendu.js` — l'ami doit voir la meme fiche et la meme carte.
 * Ce qui reste ici est ce qui n'appartient qu'a cet ecran : la LISTE des reglages, et ce
 * qu'il faut arreter chez soi quand la plaque se couvre.
 */

/** LES CINQ BOUTONS DU COIN, DEVENUS CINQ LIGNES. Ils disent enfin leur ETAT : « ✦ BEAU »
 *  laissait deviner si c'etait beau ou si l'on allait le rendre beau. */
function djReglages() {
  return [
    { nom: 'RYTHME',
      val: DJ_LIVE ? 'live — le tour part tout seul' : 'tour par tour',
      fait: function () { djLiveBascule(); } },
    { nom: 'JOUEURS',
      val: DJ_SOLO ? '1 — la machine tient le coéquipier' : '2 — stylet + clavier',
      fait: function () { djSoloBascule(); } },
    { nom: 'SON',
      val: (typeof DJ_SON !== 'undefined' && DJ_SON) ? 'allumé' : 'coupé',
      fait: function () { if (typeof djSonCoupe === 'function') djSonCoupe(); } },
    { nom: 'IMAGE',
      val: DJ_EFFETS ? 'beau — halos et bloom' : 'rapide',
      fait: function () { djBeauBascule(); } },
    /* QUITTER N'EST PAS UN REGLAGE : il DETRUIT la descente en cours, d'ou la ligne
     * rouge. Pas de confirmation — c'est deja la regle du jeu a deux, et le palier n'est
     * credite qu'a l'arrivee (`djSolde`) : abandonner ne perd rien de ce qui est acquis. */
    { nom: 'QUITTER LE DONJON', val: '→ le rayon', rouge: true,
      fait: function () { djMenuFerme(); djFerme(); } },
  ];
}

/**
 * CE QU'ON ARRETE CHEZ SOI. La pause n'est pas `djGele` (voir le rendu) : c'est a
 * l'ecran de tirer les consequences de ce qu'il vient de couvrir.
 *
 *   — LE STYLET MAINTENU SE LACHE. C'est une intention qui se rejoue toute seule toutes
 *     les 400 ms : sans ca on continue de marcher — et de tomber sur un piege — pendant
 *     qu'on lit une fiche ;
 *   — LE BATTEMENT REPART DE ZERO en sortant. Il est suspendu tant que la plaque est
 *     couverte (`djBatTic`), et sans ce recalage le tour partirait dans la milliseconde
 *     qui suit la fermeture : un coup vole.
 */
/* IL Y AVAIT ICI UN BOUTON « 3 JOUEURS », ET IL A ETE SUPPRIME (5 octobre 2026).
 *
 * CE QU'IL FAISAIT : `djFerme()` puis `duoOuvre()` — il DETRUISAIT la descente en cours et
 * chargeait `duo.html` dans un cadre, c'est-a-dire une AUTRE PAGE, avec son propre menu,
 * ses propres reglages et son propre chemin de retour. Le libelle annoncait bien le prix
 * (« la descente en cours s'arrete »), mais pas la nature de ce qu'on trouvait derriere.
 *
 * CE QU'ANTOINE EN A DIT, et il a raison : « un bouton qui recharge la page et entre dans
 * un mode different du 2 joueurs, avec plein de problemes… Je pensais que le mode 3
 * joueurs standalone etait supprime et juste un ajout d'un joueur au mode 2 joueurs, pas
 * charger une page differente avec des fonctionnalites differentes. »
 *
 * CE QU'IL Y A A LA PLACE : rien, et c'est le point. Une cartouche = un jeu, et aucune ne
 * se transforme en une autre au milieu d'une partie. Le jeu LOCAL se joue a un ou deux sur
 * un ecran (stylet + clavier) et c'est tout ce qu'il sait faire — il n'a pas de serveur,
 * donc une troisieme personne ne peut pas l'atteindre. Le jeu du SALON (cartouche
 * « Final », deja dans le rayon, « seul, a deux ou a trois ») se joue a un, deux ou trois :
 * le troisieme s'assied par son lien, sans mode a ouvrir et sans recharger les deux
 * autres. Qui veut jouer a trois prend cette cartouche DES LE DEPART.
 */

function djMenuChange() {
  djDoigtArrete();
  if (DJ && !djMenuCouvre()) DJ.bat = Date.now();
}

if ($('#djMenuB')) $('#djMenuB').onclick = function () { djMenuBascule(); };

/**
 * `m` OUVRE ET FERME, echap ferme. La touche est lue sur `ev.key` et non sur `ev.code` :
 * sur un clavier francais, le M physique est le `Semicolon` d'un QWERTY, et se caler sur
 * la position rendrait la touche introuvable a l'endroit ou elle est ecrite.
 */
addEventListener('keydown', function (ev) {
  if (!DJ || !$('#dj') || !$('#dj').classList.contains('on')) return;
  var ou = ev.target && ev.target.tagName;
  if (ou === 'INPUT' || ou === 'TEXTAREA') return;
  if ($('#djChoix') && $('#djChoix').classList.contains('on')) return;
  var k = String(ev.key || '').toLowerCase();
  if (k === 'm' || ev.code === 'KeyM') { ev.preventDefault(); return djMenuBascule(); }
  if (djMenuOuvert() && (ev.code === 'Escape' || k === 'escape')) {
    ev.preventDefault();
    djMenuFerme();
  }
});

/* ON COMMENCE SEUL, ET LE REGLAGE RELU NE DOIT PAS L'EMPORTER SUR RIEN. La ligne lisait
 * `=== '1'`, donc une cartouche jamais reglee (clef absente, `null`) repassait a DEUX —
 * exactement le defaut qu'on vient de retirer. On ne quitte le solo que si quelqu'un l'a
 * EXPLICITEMENT demande une fois. */
try {
  var sv0 = localStorage.getItem('pd_dj_solo');
  if (sv0 !== null) DJ_SOLO = sv0 === '1';
} catch (err) {}
function djSoloMaj() {
  var b = $('#djSolo');
  // Des points, pas des emoji : la silhouette 👤 se dessine en carre vide sur tout ce
  // qui n'embarque pas la police d'emoji, et le bouton le plus visible de l'ecran ne
  // peut pas dependre de ca.
  if (b) b.textContent = DJ_SOLO ? '● 1 JOUEUR' : '●● 2 JOUEURS';
  document.body.classList.toggle('djsolo', DJ_SOLO);
  // La mention du joueur 2 est desormais rendue par `djRendBas`, qui sait aussi dire
  // l'etat : on le laisse faire plutot que d'ecrire le texte a deux endroits.
  var c = $('#djC2');
  if (c && !DJ) c.textContent = DJ_SOLO ? 'IA · COÉQUIPIER' : 'clavier · ZQSD · 1-4';
  if (DJ_MONDE) djChoixRend();
  if (DJ) djRendBas();
}
/** CETTE TOUCHE EST-ELLE UNE TOUCHE DE JEU ? Une direction ou une case d'attaque, et
 *  rien d'autre : `tab`, `echap` ou une lettre perdue ne doivent pas faire asseoir
 *  quelqu'un a la table. */
function djClavierJoue(code, touche) {
  if (/^Digit[1-4]$/.test(code) || /^[1-4]$/.test(touche)) return true;
  var d = djTouche(code);
  return !!d;
}

/** PASSER A DEUX PARCE QUE QUELQU'UN A PRIS LE CLAVIER. Meme bascule que le reglage, le
 *  mot en plus : sans lui, le coequipier cesse d'avancer tout seul et l'on ne sait pas
 *  pourquoi. */
function djDeuxJoueurs() {
  if (!DJ_SOLO) return false;
  djSoloBascule();
  if (DJ) djDit(DJ, 'Clavier détecté — deuxième joueur en place.', 'bien');
  return true;
}

/* DEUX PLACES EN LOCAL, ET PAS TROIS. `DJ_PLACES` vaut `[1, 2, 3]` dans
 * `donjon-rendu.js` — c'est juste pour le SALON, ou la troisieme vedette se choisit avant
 * que son occupant arrive. Ici elle n'avait aucun sens : la partie vit dans cette page,
 * personne d'autre ne peut l'atteindre, et l'on proposait donc de composer une place que
 * rien ne pouvait tenir. Ce fichier est charge APRES le rendu : l'affectation gagne, comme
 * pour les autres accroches de l'ecran. */
DJ_PLACES = [1, 2];

function djSoloBascule() {
  DJ_SOLO = !DJ_SOLO;
  try { localStorage.setItem('pd_dj_solo', DJ_SOLO ? '1' : '0'); } catch (err) {}
  djSoloMaj();
  // Le coequipier vient de changer de main EN PLEINE PARTIE : s'il bloquait le tour
  // en attendant une consigne qui ne viendra plus, il joue tout de suite.
  if (DJ && DJ_SOLO) {
    var co = djJoueur(2), chef = djJoueur(1);
    if (co && co.pv > 0 && chef && chef.choix) djChoisit(chef, chef.choix);
  }
}
djSoloMaj();
// LE BOUTON DE L'ECRAN DE CHOIX MENE AU BOURG, et non plus droit dans le donjon : on
// choisit son equipe, on rentre chez soi, et c'est a la guilde qu'on decide ou aller.
if ($('#djGo')) $('#djGo').onclick = function () { djVilleEntre(); };

/* LA PLAQUE SE REMESURE QUAND LA FENETRE CHANGE DE TAILLE. L'arcade a quatre crans et
 * se deplace : sa largeur change SANS que la fenetre du navigateur bouge, un
 * `resize` ne suffit donc pas. `ResizeObserver` regarde la plaque elle-meme ; la ou il
 * manque, on retombe sur `resize`, qui couvre au moins la rotation de l'iPad. */
(function () {
  var remesure = function () { if (DJ) djRendBas(); };
  if (typeof ResizeObserver === 'function' && $('#djBas')) {
    new ResizeObserver(remesure).observe($('#djBas'));
  } else if (typeof addEventListener === 'function') {
    addEventListener('resize', remesure);
  }
}());

/**
 * LE CLAVIER DE L'ECRAN DE CHOIX. Il ne vit que tant que l'ecran est la : ensuite les
 * memes fleches appartiennent au donjon. Entree descend — quand on a choisi, on veut
 * partir sans aller chercher un bouton.
 */
addEventListener('keydown', function (ev) {
  if (!$('#djChoix') || !$('#djChoix').classList.contains('on')) return;
  /* UN COMPTOIR OUVERT PREND LE CLAVIER, et c'est la premiere chose a regler : sans cette
   * garde, entree DESCENDAIT depuis la boutique — la partie partait derriere une fenetre
   * d'achat, et l'on perdait l'argent qu'on etait en train de depenser. Echap ferme. */
  if (typeof djVilleOuvert === 'function' && djVilleOuvert()) {
    if (ev.code === 'Escape' || String(ev.key || '').toLowerCase() === 'escape') {
      ev.preventDefault();
      djVilleFerme();
    }
    return;
  }
  var par = djParRangee();
  var t = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1],
  }[ev.code];
  if (t) { ev.preventDefault(); return djChoixFleche(t[0], t[1], par); }
  if (ev.code === 'Enter' || ev.code === 'NumpadEnter' || ev.code === 'Space') {
    ev.preventDefault();
    djVilleEntre();
  }
});
/**
 * BEAU / RAPIDE. Les trois passes plein ecran (bloom, bascule, etalonnage) et les
 * halos chauds sont ce qui coute ; le reste du decor ne bouge pas. Le reglage tient
 * entre deux parties — une tablette qui tire la langue ne doit pas avoir a le
 * redemander a chaque fois qu'on ouvre la cartouche.
 */
try { DJ_EFFETS = localStorage.getItem('pd_dj_effets') !== '0'; } catch (err) {}
function djBeauMaj() {
  var b = $('#djBeau');
  if (b) b.textContent = DJ_EFFETS ? '✦ BEAU' : '▪ RAPIDE';
}
function djBeauBascule() {
  DJ_EFFETS = !DJ_EFFETS;
  try { localStorage.setItem('pd_dj_effets', DJ_EFFETS ? '1' : '0'); } catch (err) {}
  djBeauMaj();
}
djBeauMaj();
/* PLUS DE BOUTON « ATTENDRE » — et rien n'est perdu : passer son tour se fait deja sans
 * lui. Au stylet, on tape SA PROPRE case ; au clavier, la barre d'espace — le S descend
 * desormais, comme le veulent ZQSD et WASD. Un bouton
 * qui double un geste existant coûtait une rangee entiere, prise au donjon. */
/* ============================================== LE STYLET QU'ON MAINTIENT ===
 * Tapoter case apres case pour traverser une salle est epuisant. On pose le stylet et on
 * le GARDE : le heros avance vers l'endroit montre, et il suit la pointe quand elle se
 * deplace. Lacher arrete.
 *
 * DEUX CONDITIONS, ET ELLES NE DISENT PAS LA MEME CHOSE.
 *
 * 1. LE TOUR PRECEDENT DOIT ETRE RESOLU (`a.choix` rendu a `null` par `djPas`). Sans
 *    cette condition on ecraserait dix fois la meme intention pendant qu'un tour s'anime,
 *    et a deux joueurs on ferait la queue tout seul en attendant l'autre.
 *
 * 2. UNE CADENCE MINIMALE. Le tour resolu en 130 ms, le heros traversait la salle a la
 *    vitesse ou le moteur sait la calculer — on lachait le stylet trois cases trop loin,
 *    et on marchait sur un piege sans avoir eu le temps de le voir. Un pas maintenu
 *    prend donc 0,4 s, et **une seconde des qu'un ennemi est sous les yeux** : c'est la
 *    que chaque case compte, et c'est la qu'on doit pouvoir changer d'avis — lacher,
 *    viser ailleurs, frapper.
 *
 * Le minuteur ne fait que reposer la question, et il la repose souvent (50 ms) : c'est
 * ce qui rend la cadence juste a un vingtieme de seconde pres, et c'est ce qui permet a
 * un ennemi qui SURGIT pendant l'attente de l'allonger avant meme le pas suivant.
 */
var DJ_DOIGT = null;
/* `DJ_PAS_CALME`, `DJ_PAS_COMBAT` et `djPlancher` ont rejoint `donjon-regles.js` :
 * c'est la vitesse a laquelle le jeu avance quand on le pousse, et le salon du jeu a
 * deux s'en sert pour ne pas etre plus lent que la meme partie jouee ici. */

/** Un pas de plus est-il permis maintenant ? */
function djDoigtPeut(e, a) {
  if (!e || e.fini || !a || a.pv <= 0) return false;
  if (djGele(e)) return false;              // une evolution se regarde, elle ne se joue pas
  if (djMenuCouvre()) return false;         // ni une fiche : on ne marche pas en lisant
  if (a.dort > 0) return false;
  // EN LIVE, L'INTENTION SE REECRIT jusqu'au battement : la pointe qui glisse doit
  // pouvoir changer la direction d'un tour deja pose — c'est l'horloge qui la consomme,
  // pas le fait de l'avoir posee. En tour par tour, un choix rendu attend l'autre
  // joueur, et l'ecraser vingt fois par seconde ne servirait qu'a faire la queue.
  if (DJ_LIVE) return true;
  return !a.choix;
}

/* `DJ_ALERTE` et `djEnnemiProche` ont rejoint `donjon-regles.js` : ils decident de la
 * CADENCE, et le salon du jeu a deux (`lib/duo.js`) en a besoin sans charger cet
 * ecran-la. Le battement doit battre pareil des deux cotes. */


/**
 * AU VILLAGE, LE MODE LIVE N'EXISTE PAS — il n'y a pas de battement a y suivre.
 *
 * C'est la cause d'un « on va beaucoup trop vite dans le hub » signale le 2 octobre
 * 2026, et elle ne se devine pas en lisant une seule fonction. Trois morceaux justes
 * pris separement donnent, ensemble, vingt cases par seconde :
 *   — le stylet maintenu est une horloge qui tourne toutes les **50 ms**
 *     (`djDoigtPas`), et ne pose un pas que si `djDoigtDelai` est ecoule ;
 *   — EN LIVE ce delai vaut **zero**, parce que c'est le battement qui donne la
 *     cadence et que deux horloges l'une sur l'autre se marcheraient dessus ;
 *   — mais depuis que le village RESOUT TOUT DE SUITE (`djChoisit`, le bourg n'ayant
 *     plus de battement), plus rien ne retient ces pas : chaque tic du minuteur devient
 *     une case.
 * Le village reprend donc la cadence du stylet, battement ou pas : c'est la seule
 * horloge qui lui reste.
 */
function djVilleLive(e) { return typeof djEnVille === 'function' && djEnVille(e); }

/** Le temps que doit durer un tour, stylet maintenu. EN LIVE il n'y en a pas, HORS
 *  VILLE : le battement donne la cadence, la pointe ne fait plus que viser. Deux
 *  horloges l'une sur l'autre donneraient un pas tous les 0,9 s la ou le mode en promet
 *  un toutes les 0,5 s. */
function djDoigtDelai(e) { return (DJ_LIVE && !djVilleLive(e)) ? 0 : djPlancher(e); }

/**
 * COMBIEN DE TEMPS DURE LE TOUR EN COURS — la seule chose que le rendu a besoin de
 * savoir pour donner au deplacement la bonne duree (`djGlisse`).
 *
 * En live c'est le battement ; stylet maintenu, c'est l'attente entre deux pas ; et
 * c'est ZERO quand chaque tour est demande a la main, parce qu'il n'y a alors aucune
 * cadence a suivre — le pas suivant viendra quand il viendra, le glissement prend son
 * plancher et s'arrete.
 */
function djCadence(e) {
  // au village, pas de battement : la cadence est celle du stylet, comme hors live
  var live = typeof DJ_LIVE !== 'undefined' && DJ_LIVE && !djVilleLive(e);
  if (live) return djLiveDelai(e);
  if (DJ_DOIGT) return djDoigtDelai(e);
  /* AU VILLAGE IL RESTE UNE HORLOGE meme quand personne ne touche l'ecran : celle des
   * badauds (`djVilleVeille`). Sans cette ligne leur pas se jouait au plancher du
   * glissement — un saut sec entre deux cases, la ou tout le reste du jeu glisse. */
  if (djVilleLive(e)) return djPlancher(e);
  return 0;
}

/** Le pas suivant est-il du ? `depuis` = l'instant ou le precedent a ete demande. */
function djDoigtDu(e, a, maintenant, depuis) {
  if (!djDoigtPeut(e, a)) return false;
  return (maintenant - (depuis || 0)) >= djDoigtDelai(e);
}

/**
 * LE JEU EST-IL EN PAUSE ? Repliee sur sa poignee, la fenetre de l'arcade reste a
 * l'ecran mais on ne la regarde plus — et son cadre, lui, n'est pas vide : seule la
 * FERMETURE coupe la page. En mode live le tour part tout seul toutes les deux
 * secondes ; sans cette garde, replier revenait a laisser l'equipe descendre seule.
 *
 * C'est la page de l'arcade qui tient la reponse (`window.arcadePliee`, pose a la
 * reception du message de l'app) : le jeu n'a rien a savoir de la fenetre qui le
 * porte, et ouvert SEUL — `/arcade.html` dans un onglet — il n'y a pas de fenetre du
 * tout, donc jamais de pause.
 */
function djEnPause() {
  return typeof arcadePliee === 'function' && !!arcadePliee();
}

function djDoigtArrete() {
  if (DJ_DOIGT && DJ_DOIGT.minuteur) clearInterval(DJ_DOIGT.minuteur);
  DJ_DOIGT = null;
}

function djDoigtPas() {
  if (!DJ_DOIGT) return;
  if (!DJ || !$('#dj').classList.contains('on')) return djDoigtArrete();
  // LE STYLET EST UNE HORLOGE LUI AUSSI — il pose un pas toutes les `djDoigtDelai`. On
  // ne le relache pas (le doigt est peut-etre encore sur la vitre), on cesse d'avancer.
  if (djEnPause()) return;
  var t = Date.now();
  if (!djDoigtDu(DJ, djJoueur(1), t, DJ_DOIGT.dernier)) return;
  DJ_DOIGT.dernier = t;
  djVise(DJ_DOIGT.x, DJ_DOIGT.y);
}

if ($('#djVue') && $('#djVue').addEventListener) {
  var cvDj = $('#djVue');
  cvDj.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    // un doigt pose pendant la ceremonie la PASSE (apres l'avertissement), il ne marche
    // pas. `djTapScene` est partagee : l'ami fait le meme geste, avec le meme effet.
    if (djTapScene()) return;
    // La CAPTURE : sans elle, une pointe qui sort du canevas cesse d'etre suivie et le
    // heros s'arrete au milieu du geste, sans que rien ne l'explique.
    if (cvDj.setPointerCapture) { try { cvDj.setPointerCapture(ev.pointerId); } catch (e) {} }
    djDoigtArrete();
    // LE PREMIER PAS PART TOUT DE SUITE : poser le stylet est un ordre, pas une
    // demande. C'est le SUIVANT qui attend la cadence.
    DJ_DOIGT = { x: ev.clientX, y: ev.clientY, minuteur: 0, dernier: Date.now() };
    djVise(ev.clientX, ev.clientY);
    if (typeof setInterval === 'function') DJ_DOIGT.minuteur = setInterval(djDoigtPas, 50);
  });
  cvDj.addEventListener('pointermove', function (ev) {
    if (!DJ_DOIGT) return;                 // rien de pose : on ne suit pas un survol
    DJ_DOIGT.x = ev.clientX;
    DJ_DOIGT.y = ev.clientY;
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (nom) {
    cvDj.addEventListener(nom, function () { djDoigtArrete(); });
  });
}

/* ======================================================= LE TOUR QUI N'ATTEND PAS ===
 * DEUX FACONS DE JOUER LE MEME DONJON, et un bouton en haut a droite pour passer de
 * l'une a l'autre.
 *
 * TOUR PAR TOUR (par defaut) : le monde ne bouge que lorsque tout le monde a choisi.
 * C'est la regle d'un roguelike, et c'est ce qui permet de reflechir trois minutes
 * devant une salle monstre.
 *
 * LIVE : le tour part TOUT SEUL au bout d'un battement — DEUX SECONDES quand un ennemi
 * est a l'ecran, UNE DEMI-SECONDE sinon. On a le temps de choisir, ou on ne l'a pas
 * pris : le donjon avance quand meme, avec ce qui etait pose a cet instant (rien = on
 * attend, ce qui est un choix comme un autre).
 *
 * Trois decisions, et ce sont elles qui font le mode :
 *
 * 1. LE BATTEMENT EST LA SEULE HORLOGE. Meme les deux joueurs prets n'avancent pas le
 *    tour : sinon le mode live se resumerait au tour par tour plus une avance forcee, et
 *    surtout la cadence dependrait de la vitesse des doigts — exactement ce qu'on vient
 *    retirer. Le tempo est une regle du monde, pas une consequence du jeu.
 *
 * 2. DEUX SECONDES QUAND ON VOIT QUELQU'UN, et pas une constante. Une demi-seconde en
 *    combat ne laisse pas lire quatre attaques, et deux secondes dans un couloir vide
 *    transforment la traversee d'un etage en salle d'attente. C'est le meme partage que
 *    la cadence du stylet, pour la meme raison : la ou chaque case compte, on doit
 *    pouvoir changer d'avis.
 *
 * 3. ON PEUT CHANGER D'AVIS JUSQU'AU BATTEMENT. Le choix n'est pas un engagement, c'est
 *    une intention posee ; la derniere vaut. Sans ca, un doigt trop rapide condamnerait
 *    les deux secondes qui restent.
 *
 * Le minuteur ne fait que reposer la question, toutes les 50 ms : c'est ce qui rend le
 * battement juste a un vingtieme de seconde pres, et c'est ce qui permet a un ennemi qui
 * SURGIT pendant l'attente de l'allonger avant meme que le tour parte.
 */
var DJ_LIVE = false;            // le tour part a l'horloge, et non a la decision
var DJ_BAT = null;              // le minuteur du battement

/** Le temps d'un battement — la meme lecture d'ecran que la cadence du stylet. */

/** Le tour doit-il partir maintenant ? */
function djLiveDu(e, maintenant) {
  if (!DJ_LIVE || !e || e.fini) return false;
  return (maintenant - (e.bat || 0)) >= djLiveDelai(e);
}

/** Ou en est le battement, de 0 a 1 — c'est ce que remplit le filet du haut. */
function djLivePart(e, maintenant) {
  if (!DJ_LIVE || !e) return 0;
  var d = djLiveDelai(e);
  return Math.max(0, Math.min(1, (maintenant - (e.bat || 0)) / Math.max(1, d)));
}

/**
 * LE TOUR PART. Ce qui n'a pas ete choisi devient une ATTENTE — ne rien faire est un
 * choix, et c'est celui qu'on a fait en ne touchant a rien. Seul le coequipier tenu par
 * la machine fait exception : il n'a pas de doigts, il ne peut pas etre en retard.
 */
function djTourForce() {
  if (!DJ || DJ.fini) return;
  DJ.acteurs.forEach(function (a) {
    if (a.k !== 'joueur' || a.pv <= 0 || a.choix) return;
    // LA RECRUE N'EST JAMAIS EN RETARD, elle non plus : lui poser une attente ici la
    // figeait pour toute la descente — `djPas` ne comble que ce qui est encore vide, et
    // ce choix-la etait deja pose.
    a.choix = djTenuParIA(a) ? djPartenaire(DJ, a) : { t: 'attend' };
  });
  djResout();
  djRendBas();
  djRendHaut();
  if (DJ.fini) djFinRend();
}

function djBatArrete() {
  if (DJ_BAT !== null && typeof clearInterval === 'function') clearInterval(DJ_BAT);
  DJ_BAT = null;
}

function djBatTic() {
  if (!DJ_LIVE || !DJ || DJ.fini) return djBatArrete();
  if (!$('#dj') || !$('#dj').classList.contains('on')) return djBatArrete();
  // L'ECRAN DE CHOIX SUSPEND LE BATTEMENT : on y descend une equipe, on n'y joue pas de
  // tour. Sans ca, le premier tour partait avant qu'on ait vu l'etage.
  if ($('#djChoix') && $('#djChoix').classList.contains('on')) { DJ.bat = Date.now(); return; }
  // UNE EVOLUTION ARRETE LE MONDE, donc l'horloge aussi — et son battement REPART a zero
  // en sortant : sans ca, le tour suivant part dans la milliseconde qui suit la
  // ceremonie, ce qui se lit comme un coup vole.
  if (djGele(DJ)) { DJ.bat = Date.now(); return; }
  /* LE MENU SUSPEND LE BATTEMENT — mais seulement quand il COUVRE LA PLAQUE. Carte
   * ouverte, on peut encore frapper, donc le temps doit continuer de passer : le
   * suspendre la reviendrait a offrir une pause gratuite a qui laisse un plan affiche.
   * Le `bat` repousse a chaque tic, donc la jauge repart de zero en sortant. */
  if (djMenuCouvre()) { DJ.bat = Date.now(); return; }
  // ET LE VILLAGE N'A PAS DE TOUR QUI TOMBE : on y fait des pas, pas des tours. Sans ca,
  // rester plante devant une vitrine faisait avancer les badauds tout seuls.
  if (DJ.ville) { DJ.bat = Date.now(); return; }
  /* ET LA FENETRE REPLIEE, pour la meme raison et de la meme facon : on repousse le
   * battement au lieu d'arreter le minuteur, donc la jauge repart de zero au depli et
   * rien n'a besoin d'etre redemarre. Arreter `DJ_BAT` demanderait de savoir le
   * relancer, et depuis quel etat. */
  if (djEnPause()) { DJ.bat = Date.now(); return; }
  if (!djLiveDu(DJ, Date.now())) return;
  djTourForce();
}

/** Le filet du haut : il se remplit entre deux tours, et vire a l'ambre en combat. */
/** LE BATTEMENT, VU DE L'ARCADE : l'horloge est ici, dans la page (`DJ.bat`), et le delai
 *  se recalcule a chaque image parce qu'il DOUBLE des qu'un ennemi approche. Le dessin de
 *  la jauge, lui, est dans `donjon-rendu.js` — l'ami montre la meme. */
/**
 * LE MONDE EST-IL ARRETE ? Trois choses l'arretent, et elles repoussaient toutes `DJ.bat`
 * a chaque tic (50 ms) : l'ecran de choix, une ceremonie (`djGele` : evolution, question
 * « laquelle oublier », bulle) et le menu quand il COUVRE la plaque.
 *
 * Repousser suffit a suspendre le TOUR, pas a arreter la JAUGE : dessinee soixante fois
 * par seconde entre deux tics, elle montrait les cinquante millisecondes ecoulees depuis
 * le dernier — elle se remplissait, retombait a zero, se remplissait. Une barre qui bat
 * en pause dit exactement le contraire de ce qui se passe.
 */
function djBatGele() {
  if (!DJ) return false;
  /* LE TEMPS DU VILLAGE N'EST PAS CELUI DU DONJON. Pas de tour qui tombe, pas de jauge qui
   * court : on marche, on s'arrete, on lit. Le bourg tournait encore sur l'horloge du
   * donjon — c'est ce qui faisait qu'on s'y sentait EN PAUSE plutot que QUELQUE PART. */
  if (DJ.ville) return true;
  if ($('#djChoix') && $('#djChoix').classList.contains('on')) return true;
  if (typeof djGele === 'function' && djGele(DJ)) return true;
  /* IL N'Y A PLUS QU'UNE PAUSE, et c'est celle-ci : la console de l'app REPLIEE. Il y en
   * avait deux portant le meme nom — `djEnPause` existait aussi dans les regles, ou elle
   * lisait `e.pause`, la pause que posait la troisieme place le temps qu'on nous rejoigne.
   * Le dernier fichier charge gagnait, donc il fallait lire le champ a la main pour l'une
   * et appeler la fonction sans argument pour l'autre. La pause des regles est partie le
   * 5 octobre 2026 avec le mode qui la posait, et la collision de noms avec elle. */
  if (typeof djEnPause === 'function' && djEnPause()) return true;
  return typeof djMenuCouvre === 'function' && djMenuCouvre();
}

function djBattement() {
  return {
    on: !!(DJ_LIVE && DJ && !DJ.fini),
    // ARRETEE, ELLE RESTE A ZERO — et c'est la verite : en sortant de pause le battement
    // repart du debut (`DJ.bat` repousse a chaque tic), donc il ne reste rien a montrer.
    part: djBatGele() ? 0 : djLivePart(DJ, Date.now()),
    chaud: !!(DJ && djDanger(DJ)),
  };
}

/** Poser le mode : le bouton, le battement, et le filet. Un seul endroit. */
function djLiveMaj() {
  var b = $('#djLive');
  // Des points et des triangles, pas des emoji : une horloge ⏱ se dessine en carre vide
  // sur tout ce qui n'embarque pas la police d'emoji — voir le bouton « 1 / 2 joueurs ».
  if (b) {
    b.textContent = DJ_LIVE ? '▶ LIVE' : '▪ TOUR PAR TOUR';
    if (b.classList) b.classList.toggle('on', DJ_LIVE);
  }
  if (document.body && document.body.classList) document.body.classList.toggle('djlive', DJ_LIVE);
  djBatArrete();
  if (DJ_LIVE && DJ && !DJ.fini) {
    DJ.bat = Date.now();
    if (typeof setInterval === 'function') DJ_BAT = setInterval(djBatTic, 50);
  }
  djBatRend();
}

try { DJ_LIVE = localStorage.getItem('pd_dj_live') === '1'; } catch (err) {}
function djLiveBascule() {
  DJ_LIVE = !DJ_LIVE;
  try { localStorage.setItem('pd_dj_live', DJ_LIVE ? '1' : '0'); } catch (err) {}
  djLiveMaj();
  // ON VENAIT PEUT-ETRE D'ETEINDRE L'HORLOGE sur un tour que tout le monde avait
  // choisi : en tour par tour il resterait suspendu jusqu'au prochain geste.
  if (!DJ_LIVE && DJ && !DJ.fini && djPret(DJ)) {
    djResout(); djRendBas(); djRendHaut();
    if (DJ.fini) djFinRend();
  }
}
djLiveMaj();

/**
 * LE CLAVIER DU JOUEUR 2. Les chiffres sont lus en POSITION (`Digit1`…) autant qu'en
 * caractere : sur un clavier francais, « 1 » demande maj, et reclamer maj pour lancer
 * une attaque serait un geste de trop au milieu d'un combat.
 */
window.addEventListener('keydown', function (ev) {
  if (!DJ || !$('#dj').classList.contains('on')) return;
  // ON NE JOUE PAS EN TAPANT. Le joueur 2 cherche son Pokemon au clavier : sans cette
  // sortie, chaque lettre de « Wushours » partait aussi comme une direction.
  var ou = ev.target && ev.target.tagName;
  if (ou === 'INPUT' || ou === 'TEXTAREA') return;
  /* UNE TOUCHE PASSE LA SCENE — mais jamais l'avertissement, qui est ce qui l'explique
   * (`djEvoPasse` s'en charge). Cinq evolutions dans une descente, et la ceremonie
   * deviendrait une punition. Rien d'autre ne se joue pendant ce temps-la. */
  if (djGele(DJ)) {
    ev.preventDefault();
    // UNE QUESTION MANGE LE CLAVIER tant qu'on n'y a pas repondu : fleches pour viser,
    // entree pour repondre, et surtout pas le tour de page qui la congedierait.
    if (!djBulleTouche(ev.code || '')) djScenePasse();
    return;
  }
  // ON NE JOUE PAS EN LISANT SA FICHE. La carte, elle, laisse la plaque libre : les
  // touches y restent vivantes, comme les cases d'attaque.
  if (djMenuCouvre()) return;
  /* LE CLAVIER FAIT BASCULER A DEUX, TOUT SEUL. Il « suivait le stylet » a un joueur —
   * les fleches commandaient le heros 1, par confort. C'etait une impasse : quelqu'un qui
   * s'asseyait a cote et prenait le clavier ne jouait PAS, il doublait les commandes du
   * premier, et il fallait aller chercher un reglage pour comprendre pourquoi.
   *
   * La touche dit maintenant ce qu'elle veut dire : quelqu'un est la. On passe a deux, et
   * c'est ce meme appui qui commande le second Pokemon — pas le suivant. */
  if (DJ_SOLO && djClavierJoue(ev.code || '', ev.key || '')) djDeuxJoueurs();
  var a = djJoueur(DJ_SOLO ? 1 : 2);
  if (!a) return;
  var chiffre = /^Digit([1-4])$/.exec(ev.code || '');
  if (!chiffre && /^[1-4]$/.test(ev.key || '')) chiffre = [null, ev.key];
  if (chiffre) {
    ev.preventDefault();
    return djChoisit(a, { t: 'attaque', i: +chiffre[1] - 1 });
  }
  var d = djTouche(ev.code || '');
  if (!d) return;
  ev.preventDefault();
  if (!d[0] && !d[1]) return djChoisit(a, { t: 'attend' });
  djChoisit(a, { t: 'pas', dx: d[0], dy: d[1] });
});

