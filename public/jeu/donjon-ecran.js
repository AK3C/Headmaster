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

/* ================================================== CE QUE LA PLAQUE MONTRE ======
 * L'ARCADE EST UNE FENETRE, pas un ecran : elle a quatre crans de taille et se pose
 * aussi bien sur un iPad que sur un tiers de dalle. La plaque du bas etait dessinee pour
 * la pleine largeur — en dessous d'environ 300 px de panneau, la ligne « type +
 * puissance · PP » demandait 90 px et n'en avait que 53. La pastille de type etait alors
 * ecrasee a UNE LETTRE et les chiffres SORTAIENT de la case, coupes net par son bord.
 *
 * On RETIRE par paliers au lieu de retrecir sans fin, et dans l'ordre de ce qui sert le
 * moins : la pastille de type d'abord — le fond de la case porte deja la couleur du
 * type, c'est la meme information deux fois —, puis on serre les chiffres, puis on
 * abandonne la ligne entiere : il reste le nom et la jauge de PP au pied de la case, qui
 * dit l'essentiel sans un caractere.
 *
 * Les seuils sont en largeur de PANNEAU (une case vaut a peu pres la moitie). Largeur
 * inconnue — le faux DOM du banc n'en a pas — : on montre tout, c'est l'etat d'avant.
 */
function djPlaqueRang(largeur) {
  if (!(largeur > 0)) return 3;
  if (largeur >= 300) return 3;   // tout : pastille, chiffres, mention longue
  if (largeur >= 248) return 2;   // sans pastille de type
  if (largeur >= 190) return 1;   // chiffres serres, mention courte
  return 0;                       // le nom seul ; la jauge de PP dit le reste
}

function djRendBas() {
  var pan1 = $('#djP1');
  var rang = djPlaqueRang(pan1 && pan1.clientWidth);
  [1, 2].forEach(function (n) {
    var p = $('#djP' + n);
    if (p && p.classList) {
      p.classList.toggle('r2', rang <= 2);
      p.classList.toggle('r1', rang <= 1);
      p.classList.toggle('r0', rang <= 0);
    }
  });
  [1, 2].forEach(function (n) {
    var a = djJoueur(n);
    var pan = $('#djP' + n);
    if (pan) pan.classList.toggle('ko', !a || a.pv <= 0);
    var nom = $('#djN' + n);
    if (nom) nom.textContent = a ? a.nom : '—';
    var niv = $('#djL' + n);
    if (niv) niv.textContent = a ? 'Niv.' + a.niveau : '';
    var xp = $('#djXp' + n);
    if (xp && a && xp.children && xp.children[0]) {
      xp.children[0].style.width = Math.round(100 * Math.min(1, a.xp / djSeuil(a.niveau))) + '%';
    }
    var im = $('#djIm' + n);
    var cleIm = String(a && a.num) + '/' + ((a && a.forme) || '');
    if (im && a && im.getAttribute('data-num') !== cleIm) {
      im.setAttribute('data-num', cleIm);
      im.src = djPortrait(a.num, a.forme);
    }
    // L'ANNEAU DU PORTRAIT PORTE LE TYPE. Un cadre bleu nuit identique pour tout le
    // monde ne disait rien ; la couleur du premier type se reconnait avant le nom.
    if (im && im.style && a) im.style.borderColor = djCouleurType((a.types || [])[0]);
    var pv = $('#djPv' + n);
    if (pv && a) {
      var part = a.pv / a.pvMax;
      pv.classList.toggle('moyen', part <= 0.5 && part > 0.2);
      pv.classList.toggle('bas', part <= 0.2);
      if (pv.children && pv.children[0]) pv.children[0].style.width = Math.round(part * 100) + '%';
    }
    var pvn = $('#djPvn' + n);
    if (pvn) pvn.textContent = a ? a.pv + '/' + a.pvMax : '';
    /* LE MOT DE DROITE dit ce qui compte MAINTENANT : l'etat du Pokemon quand il y en
     * a un a dire (K.O., il dort, l'IA le tient, il a joue), et sinon la commande —
     * qu'on oublie de toute facon apres la premiere minute. */
    var c = $('#djC' + n);
    if (c) {
      // LA MENTION SE RACCOURCIT AVANT DE DEBORDER. « IA · COÉQUIPIER » sortait du
      // panneau de 85 px sur une fenetre etroite — il etait coupe en plein mot.
      var large = rang >= 2;
      var ia = large ? 'IA · COÉQUIPIER' : 'IA';
      var commande = n === 1 ? 'stylet'
        : (DJ_SOLO ? ia : (large ? 'clavier · ZQSD · 1-4' : 'clavier'));
      var dit = !a ? commande
        : a.pv <= 0 ? 'K.O.'
          : a.dort > 0 ? 'dort'
            : (DJ_SOLO && n === 2) ? ia
              : a.choix ? 'PRÊT' : commande;
      c.textContent = dit;
      c.classList.toggle('pret', !!(a && a.pv > 0 && a.choix && !(DJ_SOLO && n === 2)));
      c.classList.toggle('ia', !!(DJ_SOLO && n === 2));
    }
    djAttaquesRend(n, a);
  });
}

/**
 * LA MARQUE DE PORTEE, devant le nom de l'attaque.
 *
 * Sans elle la portee n'existe pas : on ne peut pas choisir de tirer a six cases si
 * rien ne dit que ce bouton-la tire. Un signe, pas un mot — la plaque fait 380 px sur
 * un telephone et le nom mange deja la ligne.
 *
 *   →  tout droit, loin      ⇢  tout droit, deux cases
 *   ◎  les huit voisins      ⦿  toute la salle          ⋔  devant et ses flancs
 *
 * La case d'en face n'a pas de marque : c'est le cas ordinaire, le marquer reviendrait
 * a marquer les trois quarts des boutons.
 */
function djPorteeMarque(mv) {
  var p = mv && mv.portee;
  if (p === DJ_P_LIGNE) return '→ ';
  if (p === DJ_P_DEUX) return '⇢ ';
  if (p === DJ_P_VOISINS) return '◎ ';
  if (p === DJ_P_SALLE || p === DJ_P_SALLETOUS) return '⦿ ';
  if (p === DJ_P_FLANCS) return '⋔ ';
  return '';
}

function djAttaquesRend(n, a) {
  var boite = $('#djA' + n);
  if (!boite) return;
  boite.textContent = '';
  if (!a) return;
  var jetons = [];
  for (var i = 0; i < 4; i++) {
    var mv = a.moves[i];
    var b = document.createElement('button');
    if (!mv) { b.disabled = true; b.className = 'vide'; boite.appendChild(b); continue; }
    var t = document.createElement('span');
    // LA MARQUE DE PORTEE APPARTIENT A L'ATTAQUE, pas a son type : mise dans la
    // pastille elle lui prenait deux caracteres, et « ◎ ÉLECTRIK » finissait en
    // « ◎ ÉLE… » meme en pleine largeur. Elle se lit aussi bien devant le nom.
    t.className = 'n'; t.textContent = djPorteeMarque(mv) + mv.nom;
    var d = document.createElement('span');
    d.className = 'd';
    // LA PASTILLE DE TYPE d'abord : c'est elle qu'on lit, et souvent la seule chose.
    var tp = document.createElement('span');
    tp.className = 'tp';
    tp.textContent = djTypeFr(mv.type);
    d.appendChild(tp);
    jetons.push(tp);
    /* LA TABLE DES TYPES, LA OU ELLE SERT. Elle etait appliquee dans les degats mais
     * invisible : on choisissait au hasard, puis on lisait « c'est super efficace » une
     * fois le coup parti. Quand un ennemi est colle, chaque bouton dit ce qu'il vaut
     * CONTRE LUI. */
    var e2 = djEffCible(a, mv);
    if (e2) {
      var badge = document.createElement('span');
      badge.className = 'eff ' + (e2.m === 0 ? 'nul' : e2.m > 1 ? 'sup' : 'inf');
      badge.textContent = e2.txt;
      d.appendChild(badge);
    }
    var pp = document.createElement('span');
    pp.className = 'pp';
    pp.textContent = mv.p + ' · ' + mv.reste + '/' + mv.pp;
    d.appendChild(pp);
    var jauge = document.createElement('span');
    jauge.className = 'ppj';
    var dedans = document.createElement('i');
    dedans.style.width = Math.round(100 * (mv.reste / Math.max(1, mv.pp))) + '%';
    jauge.appendChild(dedans);
    b.append(t, d, jauge);
    // A un joueur, les quatre cases du coequipier ne sont plus des boutons : c'est la
    // machine qui choisit, et les laisser tapables promettrait une main qu'on n'a pas.
    b.disabled = mv.reste <= 0 || a.pv <= 0 || (DJ_SOLO && a.joueur === 2);
    b.classList.toggle('arme', !!(a.choix && a.choix.t === 'attaque' && a.choix.i === i));
    // LA COULEUR PASSE PAR UNE VARIABLE : le fond n'est plus un aplat mais un degrade
    // construit dessus, avec son liseré clair en haut et son ombre en bas. Une case
    // plate se lit comme un rectangle colore ; celle-ci se lit comme un bouton.
    var col = djCouleurType(mv.type);
    b.style.setProperty('--t', col);
    b.classList.add(djEncreSur(col));
    (function (idx) {
      b.onclick = function () { djChoisit(a, { t: 'attaque', i: idx }); };
    }(i));
    boite.appendChild(b);
  }
  /* UN JETON DE TYPE NE S'ECRIT PAS A MOITIE. Il se laisse rogner par le flex quand la
   * place manque, et « ÉLECTRIK » devenait « ÉLE… » : un mot coupe est plus laid qu'un
   * mot absent, d'autant que le FOND de la case porte deja la couleur du type. Les
   * paliers de `djPlaqueRang` sont un garde-fou grossier — la largeur d'un mot depend de
   * la police du telephone, qu'on ne connait pas d'ici. On MESURE donc, apres coup : ce
   * qui ne tient pas entier ne s'affiche pas.
   *
   * Toutes les lectures AVANT toutes les ecritures : lire une largeur apres avoir cache
   * un voisin forcerait un recalcul de mise en page par jeton. Et pas d'oscillation
   * possible — la rangee est reconstruite a neuf a chaque rendu, le jeton repart donc
   * toujours visible avant d'etre mesure. */
  var trop = jetons.map(function (j) { return j.scrollWidth > j.clientWidth + 1; });
  jetons.forEach(function (j, k) { if (trop[k] && j.style) j.style.display = 'none'; });
}

/** Ce que vaut une attaque contre l'ennemi le plus proche — rien s'il n'y en a pas. */
function djEffCible(a, mv) {
  if (!DJ || !a || a.pv <= 0) return null;
  var c = djCibles(DJ, a, mv)[0];
  if (!c) return null;
  var m = djEff(DJ.types, mv.type, c.types);
  if (m === 1) return null;
  return { m: m, txt: m === 0 ? '✕' : m >= 4 ? '×4' : m === 2 ? '×2' : m <= 0.25 ? '×¼' : '×½' };
}

/* LES VRAIES COULEURS DE TYPE, celles des jeux. Les teintes sourdes qu'on avait ici
 * etaient lisibles mais muettes : un joueur de Pokemon reconnait le rouge du feu et le
 * vert de la plante avant d'avoir lu un mot, et c'est exactement le raccourci qu'on veut
 * a deux sur un ecran. Le texte est blanc avec une ombre portee — c'est ce qui permet de
 * tenir sur le jaune electrik comme sur le bleu dragon. */
/**
 * LE NOM FRANCAIS D'UN TYPE. Le dex du simulateur ne parle qu'anglais, et « FIGHTING »
 * au milieu de « Éclate-Roc · 40 · 15/15 » est la derniere chose qui trahissait la
 * traduction. Accessoirement ils sont PLUS COURTS — « COMBAT » tient ou « FIGHTING »
 * se faisait rogner.
 */
function djTypeFr(t) {
  var n = {
    Normal: 'NORMAL', Fire: 'FEU', Water: 'EAU', Electric: 'ÉLECTRIK', Grass: 'PLANTE',
    Ice: 'GLACE', Fighting: 'COMBAT', Poison: 'POISON', Ground: 'SOL', Flying: 'VOL',
    Psychic: 'PSY', Bug: 'INSECTE', Rock: 'ROCHE', Ghost: 'SPECTRE', Dragon: 'DRAGON',
    Dark: 'TÉNÈBRES', Steel: 'ACIER', Fairy: 'FÉE',
  };
  return n[t] || String(t || '').toUpperCase();
}

/**
 * QUELLE ENCRE SE LIT SUR CE FOND. Les quatre cases portent la couleur de leur type, et
 * le texte y etait en encre sombre QUOI QU'IL ARRIVE : « Vole-Vie » en bleu nuit sur le
 * violet de Spectre, et les chiffres — deja en gris-bleu — disparaissaient completement.
 * Un bouton qu'on ne peut pas lire n'est pas un bouton.
 *
 * On mesure donc la luminance du fond (Rec. 709 : le vert pese sept fois le bleu, c'est
 * ce qui fait qu'un jaune electrique est CLAIR et qu'un bleu dragon est SOMBRE) et on
 * rend le nom de la classe d'encre a poser. Le reste est du CSS : une variable par
 * classe, et toute la case suit.
 */
function djEncreSur(hex) {
  var c = String(hex || '').replace('#', '');
  if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  if (c.length < 6) return 'clair';
  var r = parseInt(c.slice(0, 2), 16), v = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
  if (isNaN(r) || isNaN(v) || isNaN(b)) return 'clair';
  return (0.2126 * r + 0.7152 * v + 0.0722 * b) > 150 ? 'sombre' : 'clair';
}

function djCouleurType(t) {
  var c = {
    Normal: '#9098a1', Fire: '#e8663d', Water: '#4f8fd6', Electric: '#e0c020',
    Grass: '#5fbd58', Ice: '#74cec0', Fighting: '#ce4069', Poison: '#a864c8',
    Ground: '#d97845', Flying: '#8fa9de', Psychic: '#f76f88', Bug: '#93c12e',
    Rock: '#c7b78b', Ghost: '#5269ac', Dragon: '#0a6dc4', Dark: '#5a5465',
    Steel: '#5a8ea1', Fairy: '#ec8fe6',
  };
  return c[t] || '#141c28';
}

function djRendHaut() {
  // LA MINI-CARTE SE REFAIT ICI et non dans la boucle de dessin : elle ne change qu'au
  // tour, la vue change soixante fois par seconde.
  if (DJ) djMiniRend(DJ);
  var e = $('#djEtage');
  if (e) {
    e.textContent = DJ ? 'ÉTAGE ' + DJ.etage
      + (DJ.boss && DJ.boss.pv > 0 ? ' · ' + String(DJ.boss.nom).toUpperCase() : '') : '';
  }
  var et = $('#djEtat');
  if (et) et.textContent = DJ && DJ.coupe ? 'écran séparé' : '';
  var j = $('#djJournal');
  if (j && DJ) {
    j.textContent = '';
    DJ.journal.slice(-4).forEach(function (l) {
      var d = document.createElement('div');
      d.className = l.c;
      d.textContent = l.t;
      j.appendChild(d);
    });
  }
}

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

/* ====================================================== LE CHOIX DES HEROS ===
 * On ne tire plus les deux heros au sort. Mille cent trente-neuf especes sont
 * disponibles, chacune avec son nom francais, ses types et ses attaques : imposer le
 * hasard, c'est jeter tout ce travail. Chaque joueur cherche dans SA colonne — a deux
 * sur un ecran, un seul champ voudrait dire attendre son tour pour choisir son Pokemon.
 *
 * Le choix TIENT d'une partie a l'autre : on retrouve son Pokemon sans le rechercher.
 */
var DJ_CHOIX = { 1: 'pikachu', 2: 'kubfu' };

/* ================================================== LE CARNET DE MARCHE ======
 * DEUX MODES, UNE SEULE CARTOUCHE DEDOUBLEE. « Storyline » est l'aventure ecrite ;
 * « Dungeon Crawler » est la descente sans fin, celle qui avance ici. Les deux lancent
 * le meme moteur : ce qui change tient dans DJ_MODE et dans ce qui est garde entre deux
 * parties.
 *
 * CE QUI SE GARDE, EN CRAWLER. Un donjon fini leve le PALIER : le suivant commence plus
 * BAS, donc avec des ennemis plus hauts (leur niveau suit l'equipe ET l'etage). Ce qui
 * se garde avec, c'est l'EQUIPE — chaque espece qu'on possede, au niveau ou on l'a
 * laissee. Un donjon perdu ne garde RIEN : ni les niveaux pris, ni les recrues. C'est ce
 * qui fait qu'on hesite a descendre un etage de plus, et sans ce risque la progression
 * n'en serait pas une.
 */
var DJ_MODE = 'crawler';
var DJ_SAUVE = null;
var DJ_DEPART = ['pikachu', 'kubfu'];   // les deux qu'on a des le premier jour
var DJ_RECRUE = 0.18;                   // un ennemi battu sur cinq demande a suivre

function djSauveNeuve() {
  return {
    palier: 1, finis: 0,
    equipe: { pikachu: { n: 5, xp: 0 }, kubfu: { n: 5, xp: 0 } },
    choix: { 1: 'pikachu', 2: 'kubfu' },
  };
}

/** Relire la sauvegarde en se mefiant d'elle : c'est du localStorage, donc du texte que
 *  n'importe quoi a pu ecrire. Tout champ douteux retombe sur le neuf. */
function djSauveLit() {
  var v = null;
  try { v = JSON.parse(localStorage.getItem('pd_dj_crawler') || 'null'); } catch (e) {}
  var s = djSauveNeuve();
  if (v && typeof v === 'object') {
    if (+v.palier > 0) s.palier = Math.min(60, Math.round(+v.palier));
    if (+v.finis > 0) s.finis = Math.round(+v.finis);
    if (v.equipe && typeof v.equipe === 'object') {
      Object.keys(v.equipe).forEach(function (id) {
        var m = v.equipe[id] || {};
        var n = Math.round(+m.n || 0);
        if (!(n > 0)) return;
        s.equipe[String(id)] = { n: Math.min(100, n), xp: Math.max(0, Math.round(+m.xp || 0)) };
      });
    }
    if (v.choix && v.choix[1] && v.choix[2]) s.choix = { 1: String(v.choix[1]), 2: String(v.choix[2]) };
  }
  DJ_SAUVE = s;
  return s;
}

function djSauveEcrit() {
  try { localStorage.setItem('pd_dj_crawler', JSON.stringify(DJ_SAUVE)); } catch (e) {}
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
function djNiveauDe(id) {
  var m = djPoche()[id];
  return m ? m.n : 0;
}

/**
 * DIX, ET PAS MILLE. Le casting entier est disponible — mille cent trente-neuf especes —
 * mais le proposer en bloc transformait le depart en catalogue : on cherchait dix
 * minutes avant de descendre. Dix cartes se lisent d'un coup d'oeil, et a deux sur un
 * ecran c'est ce qui compte : on choisit en meme temps que l'autre, pas a tour de role.
 *
 * Un starter par generation, celui que les joueurs citent en premier — et la generation
 * 8 est representee par Wushours, qui n'est pas un starter mais qui est demande. Les
 * types sont repartis autant que les favoris le permettent : Feu, Eau et Plante
 * reviennent, l'Electrik et le Combat sont les deux imposes.
 */
var DJ_STARTERS = [
  'pikachu',     // le visage de la serie
  'charmander',  // G1 — Salameche
  'totodile',    // G2 — Kaiminus
  'treecko',     // G3 — Arcko
  'chimchar',    // G4 — Ouisticram
  'oshawott',    // G5 — Moustillon
  'froakie',     // G6 — Grenousse
  'rowlet',      // G7 — Brindibou
  'kubfu',       // G8 — Wushours
  'sprigatito',  // G9 — Poussacha
];

function djChoixLit() {
  try {
    var v = JSON.parse(localStorage.getItem('pd_dj_heros') || 'null');
    if (v && v[1] && v[2]) DJ_CHOIX = { 1: String(v[1]), 2: String(v[2]) };
  } catch (e) {}
}
function djChoixGarde() {
  try { localStorage.setItem('pd_dj_heros', JSON.stringify(DJ_CHOIX)); } catch (e) {}
}

/** Les dix, moins celles que le casting n'a pas dessinees. */
function djStarters() {
  if (!DJ_MONDE || !DJ_MONDE.especes) return [];
  return DJ_STARTERS.filter(function (id) { return !!DJ_MONDE.especes[id]; });
}

/**
 * CE QU'ON PEUT JOUER, et c'est le nerf du mode crawler : les huit autres starters sont
 * VISIBLES MAIS GRISES. On commence avec Pikachu et Wushours, et le reste se gagne en
 * descendant — un Pokemon ne devient jouable qu'apres l'avoir croise et recrute. Une
 * liste ou tout est ouvert des le premier jour n'a rien a raconter.
 *
 * Hors crawler (l'aventure ecrite, plus tard), les dix sont ouverts d'emblee.
 */
function djJouables() {
  if (!DJ_MONDE || !DJ_MONDE.especes) return [];
  if (DJ_MODE !== 'crawler') return djStarters();
  var poche = djPoche();
  var l = djStarters().filter(function (id) { return !!poche[id]; });
  Object.keys(poche).forEach(function (id) {
    if (l.indexOf(id) < 0 && DJ_MONDE.especes[id]) l.push(id);
  });
  if (!l.length) return djStarters();
  return l;
}

/**
 * CE QUE LA GRILLE MONTRE : les dix starters — pour qu'on voie ce qu'il reste a
 * decrocher — puis les recrues, rangees par numero de Pokedex. Cacher ce qu'on ne
 * possede pas rendrait la grille muette : on ne saurait pas qu'il y a autre chose.
 */
function djCatalogue() {
  if (!DJ_MONDE || !DJ_MONDE.especes) return [];
  var l = djStarters();
  if (DJ_MODE !== 'crawler') return l;
  var sup = Object.keys(djPoche()).filter(function (id) {
    return l.indexOf(id) < 0 && DJ_MONDE.especes[id];
  });
  sup.sort(function (a, b) {
    return (DJ_MONDE.especes[a].n || 0) - (DJ_MONDE.especes[b].n || 0);
  });
  return l.concat(sup);
}

/**
 * LES FLECHES DEPLACENT LE CURSEUR DU JOUEUR 2 dans la liste, et elles tournent en rond :
 * dix cartes, on en fait le tour en dix pressions, et jamais de bout ou l'on se cogne.
 * Haut et bas sautent d'une rangee — mais le nombre de cartes par rangee depend de la
 * largeur, alors on le MESURE sur le rendu au lieu de le supposer.
 */
function djChoixFleche(dx, dy, parRangee) {
  var l = djJouables();
  if (!l.length) return;
  var i = l.indexOf(DJ_CHOIX[2]);
  if (i < 0) i = 0;
  var par = Math.max(1, parRangee || 1);
  var pas = (dx || 0) + (dy || 0) * par;
  if (!pas) return;
  DJ_CHOIX[2] = l[((i + pas) % l.length + l.length) % l.length];
  djChoixGarde();
  djChoixRend();
}

/** Combien de cartes tiennent sur une rangee, mesure sur le rendu. */
function djParRangee() {
  var g = $('#djG');
  if (!g || !g.children || !g.children.length) return 1;
  var haut = null, n = 0;
  for (var i = 0; i < g.children.length; i++) {
    var e = g.children[i];
    if (!e.getBoundingClientRect) return g.children.length;
    var r = e.getBoundingClientRect();
    if (haut === null) haut = r.top;
    if (Math.abs(r.top - haut) > 2) break;
    n++;
  }
  return Math.max(1, n);
}

function djChoixRend() {
  djPalierRend();
  [1, 2].forEach(function (n) {
    var f = djFiche(DJ_CHOIX[n]);
    var v = $('#djV' + n);
    if (!v) return;
    v.textContent = '';
    if (!f) return;
    var im = document.createElement('img');
    im.src = djPortrait(f.n, f.f);
    var bloc = document.createElement('span');
    bloc.className = 'bloc';
    var qui = document.createElement('span');
    qui.className = 'qui';
    qui.textContent = n === 1 ? (DJ_SOLO ? 'TOI · STYLET' : 'JOUEUR 1 · STYLET')
      : (DJ_SOLO ? 'COÉQUIPIER · IA' : 'JOUEUR 2 · FLÈCHES');
    var nom = document.createElement('span');
    nom.className = 'n'; nom.textContent = f.m;
    var niv = djNiveauDe(DJ_CHOIX[n]);
    if (niv) {
      var sn = document.createElement('span');
      sn.className = 'niv'; sn.textContent = 'NIV. ' + niv;
      nom.appendChild(sn);
    }
    var types = document.createElement('span');
    types.className = 't';
    (f.t || []).forEach(function (t) {
      var p = document.createElement('span');
      p.className = 'tp'; p.textContent = djTypeFr(t);
      p.style.background = djCouleurType(t);
      types.appendChild(p);
    });
    bloc.append(qui, nom, types);
    var de = document.createElement('button');
    de.className = 'de'; de.textContent = 'AU HASARD';
    de.onclick = function () {
      var l = djJouables();
      if (!l.length) return;
      DJ_CHOIX[n] = l[Math.floor(Math.random() * l.length)];
      djChoixGarde();
      djChoixRend();
    };
    v.append(im, bloc, de);
  });

  var g = $('#djG');
  if (!g) return;
  g.textContent = '';
  var libres = djJouables();
  djCatalogue().forEach(function (id) {
    var fi = DJ_MONDE.especes[id];
    var b = document.createElement('b');
    var p1 = id === DJ_CHOIX[1], p2 = id === DJ_CHOIX[2];
    var libre = libres.indexOf(id) >= 0;
    b.className = (p1 ? 'p1' : '') + (p2 ? ' p2' : '') + (libre ? '' : ' off');
    var marques = document.createElement('span');
    marques.className = 'marques';
    if (p1) { var u1 = document.createElement('u'); u1.className = 'a'; u1.textContent = 'J1'; marques.appendChild(u1); }
    if (p2) { var u2 = document.createElement('u'); u2.className = 'b'; u2.textContent = 'J2'; marques.appendChild(u2); }
    var im2 = document.createElement('img');
    im2.loading = 'lazy';
    im2.src = djPortrait(fi.n, fi.f);
    var s2 = document.createElement('s');
    s2.textContent = fi.m;
    var t2 = document.createElement('span');
    t2.className = 'tt';
    (fi.t || []).forEach(function (t) {
      var p = document.createElement('i');
      p.textContent = djTypeFr(t);
      p.style.background = djCouleurType(t);
      t2.appendChild(p);
    });
    // LE NIVEAU EST SUR LA CARTE. C'est la seule chose qui distingue une recrue croisee
    // au quinzieme etage d'un starter laisse au niveau 5 — et c'est ce qui decide.
    var em = document.createElement('em');
    em.textContent = libre ? 'NIV. ' + (djNiveauDe(id) || 5) : 'À TROUVER';
    b.append(marques, im2, s2, t2, em);
    // LE STYLET POSE LA MARQUE DU JOUEUR 1, et lui seul : les fleches sont a l'autre.
    b.onclick = function () {
      if (!libre) {
        bulle(fi.m + ' — croise-le dans le donjon et recrute-le pour le jouer.');
        return;
      }
      DJ_CHOIX[1] = id; djChoixGarde(); djChoixRend();
    };
    g.appendChild(b);
  });
}

/** OU L'ON EN EST, en une ligne : le palier, la forme du donjon, ce qu'on possede. */
function djPalierRend() {
  var p = $('#djPal');
  if (!p) return;
  p.textContent = '';
  if (DJ_MODE !== 'crawler') { p.textContent = 'AVENTURE'; return; }
  var sv = DJ_SAUVE || djSauveLit();
  var f0 = djProfondeur(sv.palier), l = djLongueur(sv.palier);
  var b = document.createElement('b');
  b.textContent = 'PALIER ' + sv.palier;
  var d = document.createElement('span');
  d.textContent = '· étages ' + f0 + ' à ' + (f0 + l - 1) + ', gardien au ' + (f0 + l - 1) + 'e';
  var e = document.createElement('span');
  var combien = Object.keys(djPoche()).length;
  e.textContent = '· ' + combien + (combien > 1 ? ' Pokémon jouables' : ' Pokémon jouable');
  p.append(b, d, e);
}

async function djOuvre(mode) {
  DJ_MODE = mode === 'histoire' ? 'histoire' : 'crawler';
  djSauveLit();
  $('#rayon').classList.add('off');
  $('#dj').classList.add('on');
  var fin = $('#djFin');
  if (fin) fin.classList.remove('on');
  if (!DJ_MONDE) {
    DJ_MONDE = await fetch(api('/api/pmd/monde')).then(function (r) { return r.json(); })
      .catch(function () { return null; });
  }
  if (!DJ_MONDE || !DJ_MONDE.especes || !Object.keys(DJ_MONDE.especes).length) {
    DJ = null;
    var j = $('#djJournal');
    if (j) j.textContent = 'le donjon est injoignable — le simulateur ne répond pas';
    return;
  }
  djChoixLit();
  // Un choix garde qu'on ne POSSEDE plus — sauvegarde effacee, casting change — ne doit
  // pas rester affiche : on ne pourrait plus le reprendre apres en avoir change.
  var a = djJouables();
  [1, 2].forEach(function (n) {
    if (a.indexOf(DJ_CHOIX[n]) < 0) DJ_CHOIX[n] = a[n - 1] || a[0];
  });
  $('#djChoix').classList.add('on');
  djChoixRend();
}

/**
 * DESCENDRE : c'est ici que la partie commence vraiment.
 *
 * Les heros ne naissent plus au niveau 5 mais AU NIVEAU OU LA SAUVEGARDE LES A LAISSES,
 * et le donjon ne commence plus au premier etage mais a la profondeur du palier. C'est
 * la meme phrase dite deux fois : on reprend la ou on s'etait arrete.
 */
async function djLance() {
  var un = DJ_CHOIX[1], deux = DJ_CHOIX[2];
  djChoixGarde();
  $('#djChoix').classList.remove('on');
  var fin = $('#djFin');
  if (fin) fin.classList.remove('on');
  // Les listes d'apprentissage AVANT de fabriquer les heros : sans elles, ils naitraient
  // sans une seule attaque et les quatre boutons seraient vides.
  await Promise.all([djApprendCharge(un), djApprendCharge(deux)]);
  var sv = DJ_SAUVE || djSauveLit();
  var f0 = djProfondeur(sv.palier);
  var h1 = djActeur(un, djNiveauDe(un) || 5, 'joueur', 1);
  var h2 = djActeur(deux, djNiveauDe(deux) || 5, 'joueur', 2);
  h1.xp = (sv.equipe[un] && sv.equipe[un].xp) || 0;
  h2.xp = (sv.equipe[deux] && sv.equipe[deux].xp) || 0;
  DJ = {
    graine: (Date.now() & 0xffff) || 7, etage: f0, tour: 0, journal: [], flottants: [],
    types: DJ_MONDE.types || {}, coupe: false, fini: '', descend: false,
    palier: sv.palier, dernier: f0 + djLongueur(sv.palier) - 1, recrues: {}, solde: '',
    acteurs: [h1, h2],
  };
  djPose(DJ, f0);
  djDit(DJ, 'Palier ' + sv.palier + ' — ' + djLongueur(sv.palier) + ' étages, le gardien attend au '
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
 */
function djFinRend() {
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
    : 'Tombés à l\'étage ' + DJ.etage + '. Rien n\'est gardé de cette descente : ni les niveaux '
      + 'pris, ni les recrues. On repart du palier ' + ((DJ_SAUVE && DJ_SAUVE.palier) || 1) + '.';
  c.append(h, p);
  var lignes = [];
  g.niveaux.forEach(function (x) {
    lignes.push({ t: x.nom, v: 'niv. ' + (x.avant || '?') + ' → ' + x.n, neuf: false });
  });
  g.recrues.forEach(function (x) {
    lignes.push({ t: x.nom + (x.neuf ? ' rejoint l\'équipe' : ''), v: 'niv. ' + x.n, neuf: x.neuf });
  });
  if (lignes.length) {
    var ul = document.createElement('ul');
    lignes.forEach(function (x) {
      var li = document.createElement('li');
      if (x.neuf) li.className = 'neuf';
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

/** Repartir : on rend la main a l'ecran de choix, avec l'equipe telle qu'elle est
 *  desormais — une recrue faite a la descente precedente doit y etre jouable. */
function djRejoue() {
  djDoigtArrete();
  djBatArrete();
  DJ = null;
  $('#djFin').classList.remove('on');
  djSauveLit();
  var a = djJouables();
  [1, 2].forEach(function (n) {
    if (a.indexOf(DJ_CHOIX[n]) < 0) DJ_CHOIX[n] = a[n - 1] || a[0];
  });
  $('#djChoix').classList.add('on');
  djChoixRend();
}

function djFerme() {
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
    djDessine();
    djBatRend();
    djBoucle();
  });
}

/**
 * LES DEUX CARTOUCHES DU DONJON — meme moteur, deux modes, et donc deux cartouches
 * plutot qu'un reglage a l'interieur. Ce qu'on choisit dans un rayon, c'est une partie :
 * « je reprends ma descente » et « je reprends l'histoire » ne sont pas la meme chose et
 * ne doivent pas se ressembler.
 *
 * STORYLINE est posee mais EN CHANTIER : la montrer eteinte dit ce qui arrive, la cacher
 * ne dirait rien. Elle ne lance pas de partie a moitie faite.
 */
function carteDonjon(mode) {
  var histoire = mode === 'histoire';
  var b = document.createElement('button');
  b.className = 'rom' + (histoire ? ' bientot' : '');
  b.id = histoire ? 'romDonjonHistoire' : 'romDonjon';
  var vig = document.createElement('span');
  vig.className = 'vig'; vig.style.background = histoire ? '#8a6bbf' : '#2f9e6e';
  var nom = document.createElement('span');
  nom.className = 'nom';
  nom.textContent = histoire ? 'Donjon Mystère — Storyline' : 'Donjon Mystère — Dungeon Crawler';
  var pied = document.createElement('small');
  pied.className = 'pied';
  if (histoire) {
    pied.textContent = 'l\'aventure, chapitre par chapitre · en chantier';
  } else {
    var sv = DJ_SAUVE || djSauveLit();
    pied.textContent = 'palier ' + sv.palier + ' · ' + Object.keys(sv.equipe).length
      + ' Pokémon · à deux sur un écran · stylet + clavier';
  }
  nom.appendChild(pied);
  var go = document.createElement('span');
  go.className = 'go'; go.textContent = histoire ? '·' : '▶';
  b.append(vig, nom, go);
  b.onclick = function () {
    if (histoire) {
      bulle('Storyline — en chantier. Le mode Dungeon Crawler, lui, est jouable.', 2600);
      return;
    }
    djOuvre('crawler');
  };
  return b;
}

if ($('#djQuitte')) $('#djQuitte').onclick = djFerme;
try { DJ_SOLO = localStorage.getItem('pd_dj_solo') === '1'; } catch (err) {}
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
if ($('#djSolo')) {
  $('#djSolo').onclick = function () {
    DJ_SOLO = !DJ_SOLO;
    try { localStorage.setItem('pd_dj_solo', DJ_SOLO ? '1' : '0'); } catch (err) {}
    djSoloMaj();
    // Le coequipier vient de changer de main EN PLEINE PARTIE : s'il bloquait le tour
    // en attendant une consigne qui ne viendra plus, il joue tout de suite.
    if (DJ && DJ_SOLO) {
      var co = djJoueur(2), chef = djJoueur(1);
      if (co && co.pv > 0 && chef && chef.choix) djChoisit(chef, chef.choix);
    }
  };
  djSoloMaj();
}
if ($('#djGo')) $('#djGo').onclick = function () { djLance(); };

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
  var par = djParRangee();
  var t = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1],
  }[ev.code];
  if (t) { ev.preventDefault(); return djChoixFleche(t[0], t[1], par); }
  if (ev.code === 'Enter' || ev.code === 'NumpadEnter' || ev.code === 'Space') {
    ev.preventDefault();
    djLance();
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
if ($('#djBeau')) {
  $('#djBeau').onclick = function () {
    DJ_EFFETS = !DJ_EFFETS;
    try { localStorage.setItem('pd_dj_effets', DJ_EFFETS ? '1' : '0'); } catch (err) {}
    djBeauMaj();
  };
  djBeauMaj();
}
/* PLUS DE BOUTON « ATTENDRE » — et rien n'est perdu : passer son tour se fait deja sans
 * lui. Au stylet, on tape SA PROPRE case ; au clavier, S ou la barre d'espace. Un bouton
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
var DJ_PAS_CALME = 400;      // un tour, stylet maintenu, personne en vue
/* UN TOUR DE COMBAT DOIT CONTENIR SES COUPS. Il valait une seconde tout rond, ce qui
 * suffisait quand deux coups d'un meme tour se chevauchaient. Depuis qu'ils se SUIVENT
 * (`DJ_CADENCE`), le dernier d'une melee a quatre se termine vers 1,3 s : a une seconde
 * par tour, le tour suivant repartait par-dessus la fin du precedent et l'on revoyait
 * le meme empilement qu'on venait de defaire. */
var DJ_PAS_COMBAT = 1500;    // un tour quand un ennemi est a portee

/** Un pas de plus est-il permis maintenant ? */
function djDoigtPeut(e, a) {
  if (!e || e.fini || !a || a.pv <= 0) return false;
  if (a.dort > 0) return false;
  // EN LIVE, L'INTENTION SE REECRIT jusqu'au battement : la pointe qui glisse doit
  // pouvoir changer la direction d'un tour deja pose — c'est l'horloge qui la consomme,
  // pas le fait de l'avoir posee. En tour par tour, un choix rendu attend l'autre
  // joueur, et l'ecraser vingt fois par seconde ne servirait qu'a faire la queue.
  if (DJ_LIVE) return true;
  return !a.choix;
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


/** Le temps que doit durer un tour, stylet maintenu. EN LIVE il n'y en a pas : le
 *  battement donne la cadence, la pointe ne fait plus que viser. Deux horloges l'une
 *  sur l'autre donneraient un pas tous les 0,9 s la ou le mode en promet un toutes les
 *  0,5 s. */
function djDoigtDelai(e) { return DJ_LIVE ? 0 : (djEnnemiProche(e) ? DJ_PAS_COMBAT : DJ_PAS_CALME); }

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
  if (typeof DJ_LIVE !== 'undefined' && DJ_LIVE) return djLiveDelai(e);
  if (DJ_DOIGT) return djDoigtDelai(e);
  return 0;
}

/** Le pas suivant est-il du ? `depuis` = l'instant ou le precedent a ete demande. */
function djDoigtDu(e, a, maintenant, depuis) {
  if (!djDoigtPeut(e, a)) return false;
  return (maintenant - (depuis || 0)) >= djDoigtDelai(e);
}

function djDoigtArrete() {
  if (DJ_DOIGT && DJ_DOIGT.minuteur) clearInterval(DJ_DOIGT.minuteur);
  DJ_DOIGT = null;
}

function djDoigtPas() {
  if (!DJ_DOIGT) return;
  if (!DJ || !$('#dj').classList.contains('on')) return djDoigtArrete();
  var t = Date.now();
  if (!djDoigtDu(DJ, djJoueur(1), t, DJ_DOIGT.dernier)) return;
  DJ_DOIGT.dernier = t;
  djVise(DJ_DOIGT.x, DJ_DOIGT.y);
}

if ($('#djVue') && $('#djVue').addEventListener) {
  var cvDj = $('#djVue');
  cvDj.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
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
var DJ_LIVE_CALME = 500;        // le battement quand personne n'est en vue
var DJ_LIVE_COMBAT = 2000;      // ... et quand un ennemi est a l'ecran
var DJ_BAT = null;              // le minuteur du battement

/** Le temps d'un battement — la meme lecture d'ecran que la cadence du stylet. */
function djLiveDelai(e) { return djEnnemiProche(e) ? DJ_LIVE_COMBAT : DJ_LIVE_CALME; }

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
    a.choix = (DJ_SOLO && a.joueur === 2) ? djPartenaire(DJ, a) : { t: 'attend' };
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
  if (!djLiveDu(DJ, Date.now())) return;
  djTourForce();
}

/** Le filet du haut : il se remplit entre deux tours, et vire a l'ambre en combat. */
function djBatRend() {
  var b = $('#djBat');
  if (!b || !b.classList) return;
  var on = !!(DJ_LIVE && DJ && !DJ.fini);
  b.classList.toggle('on', on);
  if (!on) return;
  b.classList.toggle('chaud', djEnnemiProche(DJ));
  var i = b.children && b.children[0];
  if (i && i.style) i.style.width = Math.round(djLivePart(DJ, Date.now()) * 100) + '%';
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
if ($('#djLive')) {
  $('#djLive').onclick = function () {
    DJ_LIVE = !DJ_LIVE;
    try { localStorage.setItem('pd_dj_live', DJ_LIVE ? '1' : '0'); } catch (err) {}
    djLiveMaj();
    // ON VENAIT PEUT-ETRE D'ETEINDRE L'HORLOGE sur un tour que tout le monde avait
    // choisi : en tour par tour il resterait suspendu jusqu'au prochain geste.
    if (!DJ_LIVE && DJ && !DJ.fini && djPret(DJ)) {
      djResout(); djRendBas(); djRendHaut();
      if (DJ.fini) djFinRend();
    }
  };
  djLiveMaj();
}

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
  // A UN JOUEUR, LE CLAVIER SUIT LE STYLET. Il n'y a personne a commander de l'autre
  // cote : laisser les fleches mortes serait perdre un confort pour rien.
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

