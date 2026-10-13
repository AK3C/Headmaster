'use strict';
/* ============================================================================
 * DONJON MYSTERE — LE RENDU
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

/* ------------------------------------------------------------------- les images ---
 * DEUX PLANCHES PAR ESPECE, et c'est ce qui fait qu'un Pokemon a l'arret n'est pas une
 * image collee : `Walk-Anim.png` pour le pas, `Idle-Anim.png` pour l'attente. La
 * deuxieme existe chez PMDCollab pour a peu pres tout le casting — c'est la vraie
 * respiration du jeu d'origine, un long temps mort puis trois images rapides (un
 * clignement, un coup de queue). L'inventer en faisant flotter le sprite aurait donne
 * un ballon ; on la joue telle qu'elle est dessinee.
 *
 * Chaque planche : huit lignes (les directions), quelques colonnes (les images). Ni la
 * taille d'une image ni le nombre de colonnes ne se devinent depuis le PNG — elles sont
 * dans l'`AnimData.xml` a cote, avec la DUREE de chaque image en soixantiemes de
 * seconde. On lit le XML une fois, puis les deux planches. Tout echoue en silence : sans
 * image, `djPastille` dessine un jeton de couleur et la partie continue.
 */
/**
 * LE CHEMIN D'UNE PLANCHE. SpriteCollab range les chromatiques dans un dossier de plus,
 * SOUS la forme : `sprite/0025/0000/0001/` pour un Pikachu chromatique, `0052/0001/0001/`
 * pour un Miaouss d'Alola chromatique. La forme de base, qui s'ecrit sans dossier pour
 * un sprite ordinaire (`sprite/0025/`), doit donc reprendre son numero — `0000` — des
 * qu'on descend d'un cran.
 */
/* LE NOM NE PEUT PAS ETRE `djChemin` : les trois fichiers du jeu partagent UNE SEULE
 * portee globale, et `donjon-regles.js` y declare deja un `djChemin(e, ax, ay, bx, by)`
 * — le parcours en largeur qui fait rejoindre le coequipier. Celui-ci est charge APRES,
 * donc il l'ECRASAIT : `djPartenaire` recevait un chemin de sprite (« 0001/3/0001 ») a
 * la place d'un `{dx, dy}`, et le coequipier n'avancait plus d'un pas — ni vers les
 * marches, ni pour contourner un mur. Rien ne le disait, la partie tournait. */
function djSpriteChemin(num, forme, shiny) {
  var d4 = ('0000' + num).slice(-4);
  if (!shiny) return d4 + (forme ? '/' + forme : '');
  return d4 + '/' + (forme || '0000') + '/0001';
}

function djImage(num, forme, shiny) {
  var cle = String(num) + (forme ? '/' + forme : '') + (shiny ? '/s' : '');
  if (DJ_IMAGES[cle]) return DJ_IMAGES[cle];
  var o = {
    pret: false, l: 32, h: 40, n: 4, d: null, pieds: 0.64, img: null,
    rpret: false, rl: 32, rh: 40, rn: 4, rd: null, rpieds: 0.64, rimg: null,
  };
  DJ_IMAGES[cle] = o;
  if (typeof Image !== 'function' || typeof fetch !== 'function') return o;
  // Une forme regionale a SA planche, dans un sous-dossier : `sprite/0052/0001/`. Sans
  // ce chemin, un Miaouss d'Alola s'affichait avec le sprite du Miaouss de Kanto.
  var d4 = djSpriteChemin(num, forme, shiny);
  var lis = function (xml, nom) {
    var bloc = new RegExp('<Anim>\\s*<Name>' + nom + '</Name>[\\s\\S]*?</Anim>').exec(xml || '');
    if (!bloc) return null;
    var l = /<FrameWidth>(\d+)</.exec(bloc[0]);
    var h = /<FrameHeight>(\d+)</.exec(bloc[0]);
    if (!l || !h) return null;                    // un <CopyOf> n'a pas de taille a lui
    var d = bloc[0].match(/<Duration>(\d+)</g) || [];
    return {
      l: +l[1], h: +h[1], n: Math.max(1, d.length),
      d: d.map(function (m) { return Math.max(1, +(/(\d+)/.exec(m)[1])); }),
    };
  };
  var charge = function (nom, a, prefixe) {
    if (!a) return;
    o[prefixe + 'l'] = a.l; o[prefixe + 'h'] = a.h;
    o[prefixe + 'n'] = a.n; o[prefixe + 'd'] = a.d;
    var im = new Image();
    im.onload = function () {
      o[prefixe + 'img'] = im;
      o[prefixe + 'pieds'] = djPieds(im, a.l, a.h);
      o[prefixe + 'pret'] = true;
    };
    im.src = api('/api/pmd/f/sprite/' + d4 + '/' + nom + '-Anim.png');
  };
  /* TOUTE ESPECE N'A PAS DE PLANCHE CHROMATIQUE — SpriteCollab est l'oeuvre d'une
   * communaute, et les chromatiques sont dessines apres les autres. Sans repli, un
   * ennemi chromatique d'une espece non couverte se serait affiche en PASTILLE de
   * couleur : on aurait rendu invisible le Pokemon le plus rare du donjon. On retombe
   * donc sur la planche ordinaire, une seule fois, et le scintillement dit quand meme
   * ce qu'il est. */
  var tire = function (chemin, repli) {
    fetch(api('/api/pmd/f/sprite/' + chemin + '/AnimData.xml'))
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (xml) {
        if (!xml && repli) return tire(repli, null);
        d4 = chemin;                       // `charge` lit ce chemin-la pour ses images
        charge('Walk', lis(xml, 'Walk') || { l: 32, h: 40, n: 4, d: [8, 10, 8, 10] }, '');
        charge('Idle', lis(xml, 'Idle'), 'r');
      })
      .catch(function () {});
  };
  tire(d4, shiny ? djSpriteChemin(num, forme, false) : null);
  return o;
}

/**
 * OU SONT LES PIEDS, MESURE SUR LA PLANCHE. C'etait une constante — 0,64 de la hauteur
 * du cadre, moyenne relevee a la main sur cinq especes. Elle tenait tant qu'il n'y avait
 * qu'une planche ; l'attente a un cadre PLUS HAUT que le pas (56 contre 40 pour
 * Pikachu), et la meme fraction y met les pieds ailleurs — le personnage sautait d'un
 * demi-pouce en s'arretant. On lit donc la derniere ligne non transparente de la
 * premiere image : c'est exact, ca coute un canvas de 40x56 une fois par espece, et ca
 * vaut pour les deux planches.
 */
function djPieds(img, l, h) {
  try {
    if (typeof document.createElement !== 'function') return 0.64;
    var c = document.createElement('canvas');
    if (!c || typeof c.getContext !== 'function') return 0.64;
    c.width = l; c.height = h;
    var g = c.getContext('2d');
    if (!g) return 0.64;
    g.drawImage(img, 0, 0, l, h, 0, 0, l, h);
    var d = g.getImageData(0, 0, l, h).data;
    for (var y = h - 1; y >= 0; y--) {
      for (var x = 0; x < l; x++) {
        if (d[(y * l + x) * 4 + 3] > 24) return (y + 1) / h;
      }
    }
  } catch (e) {}
  return 0.64;
}

/**
 * QUELLE IMAGE A CET INSTANT. Les durees de l'AnimData sont en SOIXANTIEMES DE SECONDE
 * et elles ne sont pas egales : l'attente de Pikachu tient 40 tics sur la premiere image
 * puis en enchaine cinq en huit tics. Les etaler uniformement transformerait le
 * clignement en tremblement.
 *
 * `decalage` desynchronise les personnages : sans lui, tout ce qui est a l'ecran cligne
 * des yeux en meme temps, ce qui se remarque bien plus que l'immobilite.
 */
function djImageA(durees, ms, decalage) {
  if (!durees || !durees.length) return 0;
  var total = 0, i;
  for (i = 0; i < durees.length; i++) total += durees[i];
  if (!(total > 0)) return 0;
  var k = Math.floor((ms / 16.667 + (decalage || 0) * total) % total);
  if (k < 0) k += total;
  var s = 0;
  for (i = 0; i < durees.length; i++) { s += durees[i]; if (k < s) return i; }
  return durees.length - 1;
}

function djPortrait(num, forme, shiny) {
  return api('/api/pmd/f/portrait/' + djSpriteChemin(num, forme, shiny) + '/Normal.png');
}

/* ------------------------------------------------------------------- le dessin ---*/

/* LA TROISIEME TEINTE A ETE CHOISIE PAR ELIMINATION, et ce n'est pas un detail de
 * decoration : on se cherche a la couleur de son anneau. Le vert est illisible sur la
 * foret (essaye, mesure a l'ecran) ; l'ambre est deja l'anneau du gardien et la marque
 * de l'escalier ; le cyan se confond avec le bleu du joueur 1 et le rose avec le violet
 * du joueur 2 ; le saumon est celui des ennemis. Reste la CREME de la coque de la DS,
 * qui ne ressemble a rien d'autre et se detache des quatre biomes. */
var DJ_TEINTES = {
  joueur1: '#4cc2ff', joueur2: '#bc8cff', joueur3: '#fbf6e8', ennemi: '#ff8a7a',
  dormeur: '#8a7ad6',
};

/**
 * LA COULEUR D'UN ACTEUR, en un seul endroit. Elle etait ecrite quatre fois — l'anneau
 * au sol, la pastille de repli, la mini-carte, la boussole — sous la forme
 * `a.joueur === 1 ? bleu : violet`, ce qui donnait au TROISIEME Pokemon de l'equipe la
 * couleur du second. On se cherche a la couleur : deux allies de la meme teinte, c'est
 * exactement ce qu'on ne peut pas se permettre.
 */
function djTeinte(a) {
  if (!a) return DJ_TEINTES.ennemi;
  if (a.dormeur) return DJ_TEINTES.dormeur;
  if (a.k !== 'joueur') return DJ_TEINTES.ennemi;
  return a.joueur === 1 ? DJ_TEINTES.joueur1
    : a.joueur === 2 ? DJ_TEINTES.joueur2 : DJ_TEINTES.joueur3;
}

/**
 * QUI REGARDE AVEC QUI — un ecran par groupe, et c'est ce qui donne sa colonne au
 * troisieme joueur.
 *
 * L'ecran se coupait entre les DEUX heros de depart, et la troisieme place n'avait pas de
 * moitie : le renfort etait dessine comme n'importe quel acteur, donc visible seulement
 * s'il se trouvait dans la vue de quelqu'un d'autre. Des qu'il partait de son cote, il
 * disparaissait de l'ecran des deux autres — on jouait a trois en n'en voyant que deux.
 *
 * On ne coupe donc plus « en deux », on coupe PAR GROUPE : les Pokemon assez proches pour
 * tenir dans la meme vue en partagent une, et chaque groupe prend sa colonne. A deux ca
 * rend exactement ce que ca rendait (une vue, ou deux) ; a trois ca rend une, deux ou
 * trois colonnes selon qui s'eloigne de qui.
 *
 * LE SEUIL EST CELUI DE `djSepare`, hysteresis comprise : c'est lui qui empeche l'ecran de
 * clignoter quand on marche sur la limite, et il n'y a aucune raison d'en avoir deux.
 */
/* ====================== L'INCRUSTATION : SA VUE, SANS COUPER LA MIENNE ==========
 *
 * Demande d'Antoine le 6 octobre 2026, apres avoir vu les maquettes : « plutot que de
 * separer l'ecran en 2 ou 3, le joueur voie toujours la vue de son personnage en plein
 * ecran, mais si les autres partent trop loin on voie leur pov dans un petit rectangle a
 * gauche au milieu, un rectangle par allie trop loin, les uns en dessous des autres ».
 *
 * CE QUE CA CORRIGE : la coupure redimensionne TOUT. Des que quelqu'un s'eloigne, les
 * cases passent de 44 a 26 px et la carte entiere se recompose sous les yeux de celui qui
 * n'a pas bouge. L'incrustation, elle, se pose PAR-DESSUS : la vue principale ne change
 * jamais d'echelle.
 *
 * ELLE NE VAUT QUE LA OU UN ECRAN APPARTIENT A UN JOUEUR, donc dans le salon. L'arcade a
 * un seul ecran pour DEUX personnes (stylet + clavier) : « ta vue en plein ecran » n'y veut
 * rien dire, et donner le plein ecran au joueur 1 ferait jouer le joueur 2 dans une
 * vignette. C'est l'accroche `djVueMoi` qui tranche — elle rend mon Pokemon dans le salon
 * et `null` partout ailleurs, et l'arcade garde ses colonnes.
 *
 * (Il a existe une accroche voisine, `djVueSuit`, supprimee la veille : elle donnait a la
 * place 3 une vue pleine dont elle etait la SEULE source — donc un ecran qui ne se coupait
 * jamais ET qui ne revelait rien. Celle-ci fait l'inverse : la vue pleine garde pour
 * sources tous les allies PROCHES, et ceux qui sont loin ont leur propre fenetre.)
 */
var DJ_INC_W = 11;        // ce que l'incrustation montre, en cases de large
var DJ_INC_H = 7;         // ... et de haut
var DJ_INC_PART = 0.26;   // au plus un quart de l'ecran : elle informe, elle ne joue pas
var DJ_INC_MARGE = 12;    // du bord gauche, et entre deux incrustations

/* QUI EST LOIN, D'UNE IMAGE A L'AUTRE. L'hysteresis de `djSepare` a besoin de savoir si
 * l'on etait DEJA separe — sans quoi l'incrustation apparait et disparait a chaque pas sur
 * la limite, ce qui est la faute que `DJ.coupe` evite deja pour la coupure.
 *
 * ELLE VIT DANS LE MODULE ET NON SUR LA PARTIE, et c'est deliberе : dans le salon, `DJ` est
 * un objet NEUF a chaque bulletin (`DJ = e` dans `duo-client.js`), donc tout ce qu'on y
 * poserait serait perdu au tour suivant — `DJ.coupe` en souffre deja. Une table indexee par
 * numero de place survit, et c'est tout ce qu'on lui demande. */
var DJ_LOIN = {};

function djGroupes(l, demi, deja) {
  var g = (l || []).map(function (a) { return [a]; });
  var bouge = true;
  while (bouge) {
    bouge = false;
    for (var i = 0; i < g.length && !bouge; i++) {
      for (var k = i + 1; k < g.length && !bouge; k++) {
        var proche = false;
        for (var x = 0; x < g[i].length && !proche; x++) {
          for (var y = 0; y < g[k].length && !proche; y++) {
            if (!djSepare(g[i][x].x, g[i][x].y, g[k][y].x, g[k][y].y, demi, deja)) proche = true;
          }
        }
        if (!proche) continue;
        g[i] = g[i].concat(g[k]);
        g.splice(k, 1);
        bouge = true;
      }
    }
  }
  return g;
}

/** Le centre d'un groupe : la moyenne des positions INTERPOLEES, pour que la camera suive
 *  le pas et non la case. Un groupe d'un seul, c'est lui. */
function djGroupeCentre(q) {
  var sx = 0, sy = 0;
  q.forEach(function (a) { var o = djOu(a); sx += o[0]; sy += o[1]; });
  return [sx / q.length, sy / q.length];
}

function djDessine() {
  /* LA QUESTION « LAQUELLE OUBLIER ? » S'OUVRE TOUTE SEULE. Elle n'appartient a aucun
   * geste : elle nait d'une montee de niveau, donc c'est le dessin qui doit s'en
   * apercevoir. Posee ici, elle vaut pour l'arcade ET pour l'ecran de l'ami, qui
   * appellent tous deux cette fonction a chaque image. */
  djMovVeille(typeof DJ !== 'undefined' ? DJ : null);
  djMenuVeille(typeof DJ !== 'undefined' ? DJ : null);
  var cv = $('#djVue');
  if (!DJ || !cv || typeof cv.getContext !== 'function') return;
  var W = cv.clientWidth, H = cv.clientHeight;
  if (!W || !H) return;
  // PLAFONNE A 2, comme l'app, le carnet et l'atelier. Sur un telephone a dpr 3 le
  // backing store etait 2,25 fois plus gros que necessaire pour des sprites en pixels
  // qu'on ne lisse pas (`imageSmoothingEnabled = false`) : de la memoire graphique
  // brulee pour rien, et c'est elle qui manque quand WebKit se met a jeter ses tuiles.
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  var g = cv.getContext('2d');
  g.save();
  g.scale(dpr, dpr);
  g.fillStyle = '#05070c';
  g.fillRect(0, 0, W, H);
  g.imageSmoothingEnabled = false;

  /* LES DEUX HEROS, PAS L'EQUIPE. Un troisieme Pokemon reveille dans le donjon est du
   * meme cote qu'eux, mais la camera et la coupure de l'ecran se decident sur la paire
   * de depart : ce sont les deux joueurs qui regardent. Avec un filtre sur « tout notre
   * cote », `vivants.length === 2` devenait faux des qu'on avait recrute et l'ecran ne
   * se coupait PLUS JAMAIS. La recrue, elle, est dessinee comme tout le monde — elle est
   * dans `e.acteurs`, ca suffit. */
  var js = djHeros(DJ);
  var j1 = js[0], j2 = js[1];
  if (!j1) { g.restore(); return; }
  /* LA HAUTEUR DECIDE, PAS LA LARGEUR. L'ecran du donjon est large et bas : a onze
   * cases de large il resterait 74 px par case, mais le diviseur vertical n'en laissait
   * que 44 — passer `DJ_VUE` de 15 a 11 ne changeait donc presque rien. C'est ce
   * diviseur-la qu'il fallait relacher : huit rangees au lieu de dix. */
  var tPlein = djTuileTaille(W, H, false);
  var demi = Math.max(5, Math.floor(W / tPlein / 2) - 1);
  var vivants = js.filter(function (a) { return a.pv > 0; });
  /* LA TROISIEME PLACE A UNE MOITIE D'ECRAN COMME LES AUTRES (6 octobre 2026).
   *
   * Elle n'en avait pas : son ecran prenait la vue PLEINE calee sur son seul Pokemon
   * (l'accroche `djVueSuit`, redefinie par `duo-client.js`). L'intention datait du temps
   * ou le renfort etait « la recrue » et non un siege — et elle lui coutait DEUX choses,
   * pas une : son ecran ne se coupait jamais, et il ne revelait la carte qu'autour de
   * lui-meme, puisqu'il etait la seule source de vue de sa fenetre. Les deux autres, eux,
   * dessinent deux colonnes, donc decouvrent deux fois plus.
   *
   * Antoine : « le j3 a plein de possibilites en moins par rapport aux autres : il ne
   * revele pas la map… aussi l'ecran ne se split pas pour le j3 ». Une seule regle de
   * camera pour les trois ecrans, et les deux manques tombent ensemble. */
  /* LE RENFORT COMPTE DANS LE DECOUPAGE QUAND QUELQU'UN LE TIENT. Tenu par la machine, il
   * suit le chef et n'a aucune raison d'avoir sa colonne ; tenu par un JOUEUR, il part ou
   * il veut — et il disparaissait alors de l'ecran des deux autres des qu'il s'eloignait,
   * puisque l'ecran ne se coupait qu'entre les deux heros de depart. */
  /* La question n'est plus « la troisieme place est-elle OUVERTE ? » (il n'y a plus de
   * mode a ouvrir) mais « quelqu'un la TIENT-IL ? » — la meme que pour la place 2, et
   * c'est `djTenuMachine` qui y repond via l'accroche de chaque ecran. */
  /* `djSiegeTenu` ET NON `djTenuMachine` (9 octobre 2026) : la camera demande si quelqu'un
   * est ASSIS la, pas si MOI je peux le jouer. Avec la seconde question, l'ecran du joueur 1
   * declarait le joueur 3 « mene par la machine » — il n'est ni ma place ni la 2 — et son
   * incrustation n'existait pour personne sauf pour lui-meme. */
  var trois = (typeof djJoueur === 'function') ? djJoueur(3) : null;
  if (trois && typeof djSiegeTenu === 'function' && !djSiegeTenu(3)) trois = null;
  var regarde = vivants.slice();
  if (trois && trois.pv > 0 && regarde.indexOf(trois) < 0) regarde.push(trois);
  var seuil = Math.min(demi, DJ_SEUIL);
  /* CE QUE L'ON VIENT DE DESSINER, et ou. Posee sur la partie a chaque image, cette liste
   * est la SEULE verite de la camera : la visee (`djVise`, `duoVise`) et la scene
   * d'evolution la lisent au lieu de refaire le calcul dans leur coin. C'est ce qui
   * manquait — les deux visees recopiaient la formule et supposaient « deux moities »,
   * donc tapaient a cote des qu'il y avait trois colonnes ou une vue pleine. */
  DJ.vues = [];

  /* MOI, SI CET ECRAN EST LE MIEN. Il faut qu'il soit des NOTRES : un `djVueMoi` qui
   * rendrait un Pokemon absent de la partie nous ferait dessiner une vue centree sur
   * personne. */
  var moi = (typeof djVueMoi === 'function') ? djVueMoi() : null;
  if (!moi || moi.pv <= 0 || js.concat(trois ? [trois] : []).indexOf(moi) < 0) moi = null;

  if (moi) {
    /* ---------------------------------- VUE PLEINE + INCRUSTATIONS (le salon) ----
     * Ma vue prend tout l'ecran et ne change JAMAIS d'echelle. Les allies assez proches
     * pour y tenir l'eclairent avec moi ; ceux qui sont trop loin ont leur fenetre. */
    var proches = [moi], loin = [];
    var om = djOu(moi);
    /* LES TOMBES COMPTENT AUSSI, et c'est le moment ou l'incrustation sert le plus : elle
     * dit s'il faut courir le chercher. `regarde` ne garde que les debout — elle sert aux
     * COLONNES, ou une fenetre sur un Pokemon couche n'aurait rien a montrer. Ici on prend
     * les sieges tels qu'ils sont. */
    js.concat(trois ? [trois] : []).forEach(function (a) {
      if (a === moi) return;
      var oa = djOu(a);
      if (djSepare(om[0], om[1], oa[0], oa[1], seuil, !!DJ_LOIN[a.joueur])) {
        DJ_LOIN[a.joueur] = 1; loin.push(a);
      } else { DJ_LOIN[a.joueur] = 0; proches.push(a); }
    });
    DJ.coupe = false;
    djVueRend(g, 0, 0, W, H, om[0], om[1], tPlein, proches);
    DJ.vues.push({ x: 0, y: 0, w: W, h: H, t: tPlein, cx: om[0], cy: om[1],
      js: proches.map(function (a) { return a.joueur; }) });

    if (loin.length) {
      /* LA TAILLE SE DECIDE EN CASES, pas en pourcentage : ce qu'on veut savoir d'un allie
       * se compte en cases autour de lui, et deux incrustations de tailles differentes se
       * compareraient mal. Le pourcentage ne sert que de PLAFOND, pour qu'elles ne mangent
       * pas l'ecran sur une fenetre etroite. */
      var ti = Math.max(9, Math.floor(Math.min(tPlein * 0.44,
        (W * DJ_INC_PART) / DJ_INC_W, (H * 0.62) / (loin.length * DJ_INC_H))));
      var iw = DJ_INC_W * ti, ih = DJ_INC_H * ti;
      var total = loin.length * ih + (loin.length - 1) * DJ_INC_MARGE;
      var iy = Math.round((H - total) / 2);        // centrees verticalement, empilees
      loin.forEach(function (a, k) {
        var y = iy + k * (ih + DJ_INC_MARGE);
        var oa = djOu(a);
        djVueRend(g, DJ_INC_MARGE, y, iw, ih, oa[0], oa[1], ti, [a]);
        djIncCadre(g, DJ_INC_MARGE, y, iw, ih, a, moi);
        DJ.vues.push({ x: DJ_INC_MARGE, y: y, w: iw, h: ih, t: ti, cx: oa[0], cy: oa[1],
          js: [a.joueur], inc: true });
      });
    }
  } else if (regarde.length > 1 && djGroupes(regarde, seuil, DJ.coupe).length > 1) {
    /* ---------------------------------- UNE COLONNE PAR GROUPE (l'arcade) --------
     * Chacune est plus etroite que l'ecran, donc c'est la LARGEUR qui redevient la
     * contrainte — meme fonction que la vue pleine, c'est tout l'interet. */
    var groupes = djGroupes(regarde, seuil, DJ.coupe);
    DJ.coupe = true;
    var n = groupes.length;
    var t2 = djTuileTaille(W, H, n);
    var larg = Math.floor(W / n);
    groupes.forEach(function (q, i) {
      var x0 = i * larg + (i ? 1 : 0);
      var fin2 = (i === n - 1) ? W : (i + 1) * larg - 1;
      var w = Math.max(1, fin2 - x0);
      var c = djGroupeCentre(q);
      /* L'« ABSENT » EST CELUI QUE LA FLECHE DU BORD DESIGNE : quelqu'un des NOTRES qu'on
       * ne voit pas d'ici. On prend le premier du groupe voisin — a deux c'est exactement
       * ce que faisait l'ancien code (l'autre heros), a trois c'est au moins quelqu'un. */
      var voisin = groupes[(i + 1) % n][0];
      djVueRend(g, x0, 0, w, H, c[0], c[1], t2, q, voisin);
      DJ.vues.push({ x: x0, y: 0, w: w, h: H, t: t2, cx: c[0], cy: c[1],
        js: q.map(function (a) { return a.joueur; }) });
      if (i < n - 1) {
        g.fillStyle = '#1e2a3a';
        g.fillRect((i + 1) * larg - 1, 0, 2, H);
      }
    });
  } else {
    // LA CAMERA SUIT LE PAS, PAS LA CASE. `djOu` rend la position interpolee : sans
    // elle, le decor sautait d'une case a l'autre sous un personnage qui, lui, glissait.
    var seuls = regarde.length ? regarde : js;
    DJ.coupe = false;
    var c0 = djGroupeCentre(seuls);
    djVueRend(g, 0, 0, W, H, c0[0], c0[1], tPlein, seuls);
    DJ.vues.push({ x: 0, y: 0, w: W, h: H, t: tPlein, cx: c0[0], cy: c0[1],
      js: seuls.map(function (a) { return a.joueur; }) });
  }
  /* `DJ.cols` A ETE REMPLACE PAR `DJ.vues` : c'etait la meme chose en moins complet (x et
   * largeur seulement), et deux descriptions de la meme image finissent par se contredire.
   * La scene d'evolution lit la liste neuve. */

  djPasseFinale(g, cv, W, H, djPalette(DJ));
  // LA SCENE D'EVOLUTION PAR-DESSUS TOUT, et apres la passe finale : elle a ses propres
  // couleurs (le blanc du flash n'a pas a passer par l'etalonnage du biome, qui le
  // teinterait en vert au fond d'une foret).
  if (typeof djEvoRend === 'function') djEvoRend(g, W, H);
  g.restore();
  // LA BULLE EST EN DOM, DONC HORS DU CANVAS : elle se pose apres, a chaque image, et
  // c'est elle qui se retire toute seule quand il n'y a plus rien a dire.
  if (typeof djBulleRend === 'function') djBulleRend();
  // LE COMPTOIR AUSSI EST EN DOM, et il s'ouvre parce qu'on a MARCHE dedans : l'ecran
  // suit l'etat des regles au lieu d'attendre un clic.
  if (typeof djVilleSuit === 'function') djVilleSuit();
}

/* ======================================================= LA PLAQUE DU BAS ===
 * Les quatre attaques, et ce qui les explique : la portee, le type, ce que le coup
 * vaut CONTRE la cible collee, la puissance et les PP.
 *
 * Elle vit ici, dans le RENDU, et non dans l'ecran, parce qu'il y a DEUX ecrans : celui
 * de l'arcade et celui de l'ami en ligne. Ecrite deux fois, elle a diverge trois fois —
 * la version distante n'avait ni la marque de portee, ni la pastille de type, ni le
 * badge d'efficacite, et personne ne s'en apercevait avant de jouer.
 *
 * Ce qui reste propre a chaque ecran tient en deux fonctions, que chacun redefinit :
 * `djTenuParIA` (ce heros n'est pas jouable ici) et `djPoseChoix` (ou part le choix).
 * =========================================================================== */

/** Par defaut tout est jouable et rien ne part : chaque ecran redefinit ces deux-la. */
function djTenuParIA() { return false; }

/**
 * QUELQU'UN — N'IMPORTE QUI — TIENT-IL CE SIEGE ? (9 octobre 2026)
 *
 * CE N'EST PAS LA MEME QUESTION QUE `djTenuParIA`, et les confondre a coute l'incrustation
 * du troisieme joueur. Antoine : « si le j3 s'eloigne on ne voit pas son POV contrairement
 * au j2 ».
 *
 * Le meme nom repondait deux choses selon l'endroit ou il etait redefini :
 *   — cote SALON (`poseTenu`, dans `lib/duo.js`), « personne ne tient ce siege » — la
 *     question globale, celle qui decide si la machine joue ;
 *   — cote PAGE (`duo-client.js`), « je ne peux pas le jouer » — la question du POINT DE
 *     VUE, celle qui decide quelles cases de la plaque s'allument.
 *
 * La camera posait la seconde en croyant poser la premiere : depuis l'ecran du joueur 1, un
 * joueur 3 bel et bien assis repondait « tenu par la machine » (il n'est ni ma place ni la
 * 2), donc `trois` devenait `null`, donc aucune incrustation. Le joueur 2, lui, est dans
 * `djHeros` sans condition — d'ou l'asymetrie, exactement celle qu'Antoine decrit.
 *
 * D'ou une accroche a part, qui ne prend QUE le numero du siege : il n'y a pas de point de
 * vue dans « quelqu'un y est-il assis ». Par defaut, les deux premiers — a l'arcade les
 * sieges 3 et 4 sont des recrues menees par la machine, et `duo-client.js` la redefinit sur
 * la liste des places tenues que le bulletin porte deja.
 */
function djSiegeTenu(n) { return +n === 1 || +n === 2; }

/** MON POKEMON, DU POINT DE VUE DE CET ECRAN-CI — ou `null` quand l'ecran n'appartient a
 *  personne en particulier. Le salon la redefinit (`duo-client.js`) ; l'arcade non, parce
 *  qu'un seul ecran y sert DEUX joueurs. C'est elle, et elle seule, qui decide entre la
 *  vue pleine + incrustations et les colonnes. */
function djVueMoi() { return null; }
function djPoseChoix() {}

/** DE QUI CET ECRAN SUIT-IL LE PAS ? `null` = les deux heros, comme a l'arcade — c'est la
 *  reponse partout sauf a la troisieme place, qui n'a pas de moitie d'ecran et regarde
 *  donc la vue pleine calee sur son propre Pokemon. */

/**
 * TAPER L'ECRAN PENDANT UNE CEREMONIE LA PASSE — et c'est une ACCROCHE, comme les deux
 * du dessus, parce que le geste est le meme des deux cotes et que seul son destinataire
 * change. A l'arcade, la partie EST dans la page : on applique la regle ici meme. En
 * ligne, la scene appartient a l'arbitre — la page la lui demande, et elle se passe pour
 * les deux joueurs, exactement comme le rythme se change pour les deux.
 *
 * C'etait la derniere chose que le premier joueur savait faire et pas le second : le tap
 * marchait a l'arcade (`pointerdown` sur `#djVue`) et ne faisait RIEN chez l'ami, qui
 * regardait cinq secondes et demie de donjon arrete sans pouvoir y toucher.
 */
function djScenePasse() {
  if (typeof DJ === 'undefined' || !DJ) return false;
  /* LA BULLE PASSE EN DEUX TEMPS : le premier tap ACHEVE la page en cours, le second la
   * tourne. C'est le geste des jeux d'origine, et sans lui une page longue oblige a
   * regarder trois secondes de machine a ecrire sans pouvoir rien faire. L'achevement
   * est local — il ne regarde que cet ecran-la —, le tour de page appartient aux deux. */
  if (DJ.bulle) {
    if (!djBulleFinie(DJ.bulle)) { djBulleAcheve(); return true; }
    return djBullePasseIci();
  }
  if (!DJ.evo) return false;
  return djEvoPasse(DJ, Date.now());
}

/* L'ACCROCHE DU TOUR DE PAGE. A l'arcade on applique la regle ici meme ; en ligne la
 * page appartient a l'arbitre et `duo-client.js` redefinit cette fonction. */
function djBullePasseIci() {
  return djBullePasse(DJ);
}

/** LE GESTE EST-IL MANGE PAR UNE SCENE ? Rend `true` quand le monde est gele : le doigt
 *  ne joue alors pas, et s'il y a une ceremonie a passer, il la passe. Une QUESTION
 *  (« laquelle oublier ? ») ne se repond pas en tapant le decor : elle a ses boutons. */
function djTapScene() {
  if (typeof DJ === 'undefined' || !DJ || typeof djGele !== 'function' || !djGele(DJ)) return false;
  if (DJ.bulle || DJ.evo) djScenePasse();
  return true;
}

/* ======================================================= LA BULLE DE DIALOGUE ===
 * ELLE EST DESSINEE ICI, donc l'ecran de l'ami l'a sans une ligne de plus — c'est la
 * regle de la plaque, payee trois fois : ce que les deux ecrans doivent montrer pareil
 * vit dans `donjon-rendu.js`.
 *
 * EN DOM ET NON DANS LE CANVAS, contrairement a la ceremonie d'evolution. Trois raisons,
 * et la premiere suffit : le RETOUR A LA LIGNE. Une phrase de cent caracteres dans un
 * cadre dont la largeur depend de l'ecran se decoupe toute seule en CSS, et se decoupe a
 * la main en canvas — il faudrait mesurer mot a mot, a chaque image. S'ajoutent la
 * selection du texte et le fait qu'un bouton de choix est un vrai bouton.
 *
 * LA FRAPPE EST LOCALE, ET C'EST VOLONTAIRE. On aurait pu compter les lettres depuis
 * `b.t0`, qui voyage dans le bulletin — mais `t0` est pose par l'horloge du SALON et lu
 * par celle de l'iPad. Deux secondes d'ecart entre les deux, et le texte arrive deja
 * ecrit en entier, ou ne s'ecrit jamais. On date donc l'instant ou CET ecran a vu la
 * page pour la premiere fois (`DJ_BULLE_VU`), ce qui ne depend d'aucune horloge
 * partagee, et le premier tap acheve la page au lieu de la passer.
 */
var DJ_BULLE_LETTRE = 17;        // millisecondes par caractere
var DJ_BULLE_VU = { cle: '', t: 0 };

/** La cle d'une page : changer de dialogue ou de page relance la frappe. */
function djBulleCle(b) { return (b.id || b.nom || '?') + '#' + b.page; }

/** Combien de caracteres sont deja ecrits sur CET ecran. */
function djBulleEcrit(b, maintenant) {
  var cle = djBulleCle(b), t = maintenant || Date.now();
  if (DJ_BULLE_VU.cle !== cle) { DJ_BULLE_VU.cle = cle; DJ_BULLE_VU.t = t; }
  if (!DJ_BULLE_VU.t) return 1e9;
  return Math.floor((t - DJ_BULLE_VU.t) / DJ_BULLE_LETTRE);
}

/** LE PREMIER TAP ACHEVE LA PAGE, le second la passe. C'est le geste des jeux d'origine,
 *  et sans lui une page longue oblige a regarder trois secondes de machine a ecrire. */
function djBulleAcheve() {
  DJ_BULLE_VU.t = 0;
}

/** La page est-elle entierement ecrite ? */
function djBulleFinie(b, maintenant) {
  return djBulleEcrit(b, maintenant) >= (b.pages[b.page] || '').length;
}

function djBulleNoeuds() {
  var haut = typeof document !== 'undefined' && document.getElementById
    ? document.getElementById('djHaut') : null;
  if (!haut) return null;
  var b = document.getElementById('djBulle');
  if (!b) {
    b = document.createElement('div');
    b.id = 'djBulle';
    b.className = 'off';
    /* LE TEXTE ET LE CURSEUR SONT DEUX NOEUDS, et c'est ce qui evite d'avoir a echapper
     * quoi que ce soit : une replique peut contenir `<`, `&` ou une apostrophe, et une
     * page ecrite en `innerHTML` les rendrait en balises — ou pire, les executerait le
     * jour ou une replique viendra d'ailleurs que de nos fichiers. */
    b.innerHTML = '<div class="port"><img alt=""></div><div class="nom"></div>'
      + '<div class="txt"><span class="t"></span><i class="cur"></i></div>'
      + '<div class="fin"></div>'
      + '<div id="djBulleChoix" class="off"><div class="qui"></div></div>';
    haut.appendChild(b);
  }
  return b;
}

function djBulleRend() {
  var n = djBulleNoeuds();
  if (!n) return;
  var haut = n.parentNode;
  var b = (typeof DJ !== 'undefined' && DJ) ? DJ.bulle : null;
  if (!b || !b.pages || !b.pages.length) {
    n.classList.add('off');
    if (haut && haut.classList) haut.classList.remove('bulle');
    return;
  }
  n.classList.remove('off');
  if (haut && haut.classList) haut.classList.add('bulle');

  // LE PORTRAIT. Sans numero d'espece, personne ne parle : c'est un bandeau de
  // narration, et le cadre vide disparait avec le retrait qui lui etait reserve.
  var img = n.querySelector('.port img');
  var src = b.num
    ? api('/api/pmd/f/portrait/' + djSpriteChemin(b.num, b.forme, 0) + '/Normal.png') : '';
  // `nu` = PERSONNE NE PARLE (narration). `sansport` = on sait qui parle, on n'a pas son
  // visage. Les confondre faisait perdre la languette du nom a toute espece dont
  // SpriteCollab n'a pas le portrait — et quelqu'un parlait sans que rien ne dise qui.
  n.classList.toggle('nu', !b.nom);
  n.classList.toggle('sansport', !b.num);
  if (img && img.getAttribute('data-src') !== src) {
    img.setAttribute('data-src', src);
    img.onerror = function () { n.classList.add('sansport'); };
    if (src) img.src = src;
  }
  var nom = n.querySelector('.nom');
  if (nom && nom.textContent !== (b.nom || '')) nom.textContent = b.nom || '';

  var plein = b.pages[b.page] || '';
  var vus = djBulleEcrit(b);
  var fini = vus >= plein.length;
  var tn = n.querySelector('.txt .t'), cur = n.querySelector('.txt .cur');
  if (tn) {
    var dedans = fini ? plein : plein.slice(0, Math.max(0, vus));
    if (tn.textContent !== dedans) tn.textContent = dedans;
  }
  if (cur) cur.style.display = fini ? 'none' : '';
  /* ▼ TANT QU'IL RESTE UNE PAGE, ▪ SUR LA DERNIERE. Les deux ne disent pas la meme
   * chose : on tape moins vite quand on sait que c'est la fin, et sur une question il
   * ne faut SURTOUT pas de ▼ — il promettrait qu'un doigt sur le decor suffit. */
  var q = (typeof djBulleQuestion === 'function') ? djBulleQuestion(DJ) : null;
  var fin = n.querySelector('.fin');
  if (fin) {
    var mot = !fini ? '' : q ? '' : (b.page < b.pages.length - 1 ? '▼' : '▪');
    fin.className = 'fin' + (mot === '▪' ? ' rien' : '');
    if (fin.textContent !== mot) fin.textContent = mot;
  }
  djBulleChoixRend(n, q, fini);
}

/** LA FENETRE DE CHOIX. Elle n'apparait qu'une fois la derniere page ECRITE : ouverte
 *  pendant la frappe, on repond a une phrase qu'on n'a pas finie de lire. */
function djBulleChoixRend(n, q, fini) {
  var c = n.querySelector('#djBulleChoix');
  if (!c) return;
  if (!q || !fini) { c.classList.add('off'); return; }
  c.classList.remove('off');
  c.className = 'j' + (q.joueur === 2 ? 2 : 1);
  var qui = c.querySelector('.qui');
  if (qui) qui.textContent = '▸ JOUEUR ' + q.joueur + ' RÉPOND';
  var bs = c.querySelectorAll('button');
  if (bs.length !== q.options.length) {
    while (c.children.length > 1) c.removeChild(c.lastChild);
    q.options.forEach(function (o, i) {
      var bt = document.createElement('button');
      bt.innerHTML = '<span class="cu"></span><span class="et"></span>';
      bt.onclick = function (ev) {
        ev.stopPropagation();
        if (typeof djBullePoseRep === 'function') djBullePoseRep(q.joueur, i);
      };
      c.appendChild(bt);
    });
    bs = c.querySelectorAll('button');
  }
  for (var i = 0; i < bs.length; i++) {
    var on = i === (q.i || 0);
    bs[i].className = on ? 'on' : '';
    var cu = bs[i].querySelector('.cu'), et = bs[i].querySelector('.et');
    if (cu && cu.textContent !== (on ? '▶' : '')) cu.textContent = on ? '▶' : '';
    if (et && et.textContent !== q.options[i]) et.textContent = q.options[i];
  }
}

/* L'ACCROCHE DE LA REPONSE — la troisieme, a cote de `djTenuParIA` et `djPoseChoix`, et
 * pour la meme raison : le geste est le meme des deux cotes, seul son destinataire
 * change. A l'arcade la partie est dans la page, on applique ; en ligne elle appartient
 * a l'arbitre, `duo-client.js` redefinit cette fonction et la lui demande. */
function djBullePoseRep(joueur, i) {
  if (typeof DJ === 'undefined' || !DJ) return false;
  return djBulleRepond(DJ, joueur, i);
}

/** Viser une option — meme accroche, meme raison. */
function djBullePoseVise(joueur, i) {
  if (typeof DJ === 'undefined' || !DJ) return false;
  return djBulleVise(DJ, joueur, i);
}

/**
 * LES TOUCHES D'UNE QUESTION, pour les DEUX ecrans — fleches pour viser, entree pour
 * repondre. Rend `true` des qu'une question est ouverte, meme pour une touche qu'elle
 * n'utilise pas : tant qu'on n'a pas repondu, RIEN d'autre ne se joue, et surtout pas
 * le tour de page qui congedierait la question sans reponse.
 *
 * A l'arcade les deux joueurs partagent le clavier et la piece : la touche agit donc
 * pour celui a qui la question est posee. En ligne, c'est l'arbitre qui verifie la
 * place (`djBulleRepond`), et c'est la que ca compte.
 */
function djBulleTouche(code) {
  var q = (typeof DJ !== 'undefined' && DJ && typeof djBulleQuestion === 'function')
    ? djBulleQuestion(DJ) : null;
  if (!q) return false;
  var k = code || '';
  if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'KeyW' || k === 'KeyA') {
    djBullePoseVise(q.joueur, (q.i || 0) - 1);
  } else if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'KeyS' || k === 'KeyD') {
    djBullePoseVise(q.joueur, (q.i || 0) + 1);
  } else if (k === 'Enter' || k === 'Space' || k === 'NumpadEnter') {
    djBullePoseRep(q.joueur, q.i || 0);
  }
  return true;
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
/* ================================================ LE MINI-PLAN DE PORTEE ===
 *
 * La portee etait un signe devant le nom — `→ ⇢ ◎ ⦿ ⋔`. Trois defauts, tous payes :
 * il mangeait deux caracteres a la ligne la plus serree de la plaque, rien ne disait
 * que `→` porte cinq fois plus loin que `⇢`, et `⦿` s'affichait en CARRE VIDE sur un
 * telephone — la police du systeme ne l'a pas. Une portee qu'on ne peut pas lire ne
 * se joue pas.
 *
 * A la place, un plan : une grille de cinq sur cinq ou le lanceur occupe TOUJOURS la
 * meme case et ou les cases touchees s'allument. On ne lit rien, on reconnait une
 * forme — un trait qui monte, un anneau, un pave plein — et les quatre boutons se
 * comparent d'un coup d'oeil.
 *
 * DEUX DECISIONS QUI NE SE DEVINENT PAS :
 *
 * - le plan regarde TOUJOURS VERS LE HAUT, il ne tourne pas avec le personnage. C'est
 *   une legende, pas un radar : un glyphe qui pivote a chaque pas ne se reconnait
 *   jamais, et il n'apprend rien de plus — la direction, on l'a deja sous les doigts.
 * - le lanceur est en `DJ_PLAN_MOI`, a une rangee du bas et non au centre. Il reste
 *   ainsi trois rangees devant lui, donc assez de place pour que la LONGUEUR du trait
 *   dise la portee : une case pour le contact, deux pour « a deux cases », trois pour
 *   un tir. Au centre, le contact et le tir auraient eu la meme allure.
 */
var DJ_PLAN_COTE = 5;
var DJ_PLAN_MOI = 17;       // rangee 3, colonne 2 : une rangee sous le milieu
var DJ_PLANS = {};
DJ_PLANS[DJ_P_DEVANT] = [12];
DJ_PLANS[DJ_P_COIN] = [12];
DJ_PLANS[DJ_P_DEUX] = [12, 7];
DJ_PLANS[DJ_P_LIGNE] = [12, 7, 2];
DJ_PLANS[DJ_P_FLANCS] = [11, 12, 13];
DJ_PLANS[DJ_P_VOISINS] = [11, 12, 13, 16, 18, 21, 22, 23];
/* SOI-MEME : aucune case allumee, seul le lanceur. C'est le plan le plus parlant de
 * tous — il dit « ce coup ne part nulle part » sans un mot, et on le distingue du
 * contact au premier regard. */
DJ_PLANS[DJ_P_MOI] = [];

/** CE QU'UNE ATTAQUE DE STATUT BOUGE : `ATQ▲▲ ATS▲`, tout entier. Pour la fiche du
 *  rangement, qui s'ouvre en grand et a la place de tout dire. */
function djCranTexte(crans) {
  var out = [];
  for (var k in (crans || {})) {
    if (!DJ_CRANS[k] || !crans[k]) continue;
    out.push(DJ_CRANS[k].court + djCranFleches(crans[k]));
  }
  return out.join(' ');
}

/**
 * LE CRAN LE PLUS FORT, EN DEUX MORCEAUX — l'abrege de la stat d'un cote, les fleches de
 * l'autre. C'est la meme abreviation partout dans l'interface : la pastille de la plaque
 * et la case d'attaque disent la meme chose de la meme facon, et le detail vit dans la
 * bulle, la fiche du rangement et le journal.
 *
 * DEUX MORCEAUX et non une chaine, parce que la case d'attaque d'un telephone n'a la
 * place que des FLECHES : le CSS retire alors le premier (`.val.cran .q`). Mesure, a
 * 390 px de fenetre : une case fait 90 px, dont 19 de plan et 34 de plancher pour le
 * nom ; il en reste 25, et « ATQ▼ » en demande 42.
 */
/** LE CRAN LE PLUS FORT d'une attaque — celui qui explique ce qu'elle fait. A egalite,
 *  l'ordre de `DJ_CRANS`, qui est stable : deux rendus de suite ne doivent pas changer
 *  de stat sous les yeux. */
function djCranFort(crans) {
  var fort = null;
  for (var k in DJ_CRANS) {
    if (!crans || !crans[k]) continue;
    if (!fort || Math.abs(crans[k]) > Math.abs(crans[fort])) fort = k;
  }
  return fort;
}

/** Son abrege — `ATQ` — ou rien. */
function djCranStat(crans) {
  var k = djCranFort(crans);
  return k ? DJ_CRANS[k].court : '';
}

/** Ses fleches — `▲▲` — ou rien. */
function djCranSigne(crans) {
  var k = djCranFort(crans);
  return k ? djCranFleches(crans[k]) : '';
}

/** La meme chose en mots, pour la bulle : « Attaque +2 ». */
function djCranDit(crans) {
  var out = [];
  for (var k in (crans || {})) {
    if (!DJ_CRANS[k] || !crans[k]) continue;
    out.push(DJ_CRANS[k].nom + ' ' + (crans[k] > 0 ? '+' : '') + crans[k]);
  }
  return out.length ? out.join(', ') : 'aucun effet';
}

/** Le plan d'une attaque, pret a poser dans son bouton. */
function djPlanPortee(mv, a) {
  var g = document.createElement('span');
  g.className = 'plan';
  /* IL N'Y A PLUS DE TIR AMI A ANNONCER (8 octobre 2026). Ce plan virait au violet quand
   * un allie se trouvait dans la trajectoire (`djPlanTouchAmi`, partie avec la regle) :
   * c'etait un avertissement, et un avertissement n'a de sens que devant un danger. Les
   * attaques ne touchent plus les siens et les traversent, donc il n'y a plus rien a
   * hesiter. La classe `.ami` est retiree de la feuille de style avec lui — un style que
   * plus personne ne pose est un piege pour celui qui le relira. */
  var portee = (mv && mv.portee) || DJ_P_DEVANT;
  var plein = (portee === DJ_P_SALLE || portee === DJ_P_SALLETOUS);
  var cases = DJ_PLANS[portee] || DJ_PLANS[DJ_P_DEVANT];
  for (var i = 0; i < DJ_PLAN_COTE * DJ_PLAN_COTE; i++) {
    var c = document.createElement('i');
    if (i === DJ_PLAN_MOI) c.className = 'moi';
    else if (plein || cases.indexOf(i) >= 0) c.className = 'on';
    g.appendChild(c);
  }
  return g;
}

/**
 * LES QUATRE CASES D'ATTAQUE — UNE LIGNE CHACUNE.
 *
 * Elles tenaient sur deux etages : le nom au-dessus, puis une ligne de detail portant
 * la pastille de type, l'efficacite, la puissance et les PP. Deux choses n'allaient
 * pas. Le TYPE ETAIT DIT DEUX FOIS — le fond de la case porte deja sa couleur, qui est
 * l'element le plus reconnaissable de toute l'interface Pokemon, et le mot a cote ne
 * faisait que le repeter ; c'est d'ailleurs lui qu'on sacrifiait en premier des que la
 * plaque se serrait, ce qui dit assez ce qu'il valait. Et la PUISSANCE ETAIT NOYEE
 * dans « 6 · 30/30 », alors que c'est le seul nombre qu'on compare entre quatre
 * boutons.
 *
 * Une ligne, donc, et dans l'ordre ou l'on decide : QUOI (le plan de portee), SUR QUI
 * (le nom), CE QUE CA VAUT ICI (l'efficacite, quand un ennemi est colle), COMBIEN (la
 * puissance, en gros). Les PP passent au pied, dans la jauge qui y etait deja : c'est
 * un budget, pas un argument. La case y gagne un tiers de sa hauteur, rendue a la vue
 * du donjon — qui est ce qu'on regarde.
 *
 * Disparu avec la deuxieme ligne : la mesure d'apres-coup qui cachait une pastille de
 * type trop longue (`scrollWidth`). Plus de pastille, plus de mesure.
 */
function djAttaquesRend(n, a) {
  var boite = $('#djA' + n);
  if (!boite) return;
  boite.textContent = '';
  if (!a) return;
  for (var i = 0; i < 4; i++) {
    var mv = a.moves[i];
    var b = document.createElement('button');
    if (!mv) { b.disabled = true; b.className = 'vide'; boite.appendChild(b); continue; }

    var nom = document.createElement('span');
    nom.className = 'n';
    nom.textContent = mv.nom;

    /* LA TABLE DES TYPES, LA OU ELLE SERT. Elle etait appliquee dans les degats mais
     * invisible : on choisissait au hasard, puis on lisait « c'est super efficace »
     * une fois le coup parti. Quand un ennemi est colle, chaque bouton dit ce qu'il
     * vaut CONTRE LUI. */
    var e2 = djEffCible(a, mv);
    var morceaux = [djPlanPortee(mv, a), nom];
    if (e2) {
      var badge = document.createElement('span');
      badge.className = 'eff ' + (e2.m === 0 ? 'nul' : e2.m > 1 ? 'sup' : 'inf');
      badge.textContent = e2.txt;
      morceaux.push(badge);
    }
    /* LE GROS CHIFFRE, C'EST CE QU'ON COMPARE ENTRE QUATRE BOUTONS — et pour une
     * attaque de statut ce n'est pas sa puissance, qui vaut zero : c'est ce qu'elle
     * BOUGE. « 0 » en grand au milieu de trois puissances se lit comme un bouton casse.
     * `ATQ▲▲` tient dans la meme largeur et dit exactement le coup. */
    var val = document.createElement('span');
    val.className = 'val';
    if (mv.cat === 'sta') {
      /* L'ABREGE DE LA STAT EST DANS SON PROPRE `<i>`, ET C'EST LE CSS QUI LE RETIRE sur
       * une plaque de telephone. Mesure, capture a l'appui : a 390 px de fenetre une case
       * fait 90 px, dont 19 pour le plan et 34 de plancher pour le nom — il en reste 25,
       * et « ATQ▼ » en demande 42. Les FLECHES seules tiennent, et elles disent ce qu'on
       * compare entre quatre boutons : ca monte ou ca baisse, et de combien. La stat, le
       * nom de l'attaque la donne deja (« Croissance », « Rugissement »), et la bulle
       * comme la fiche du rangement la nomment en toutes lettres.
       *
       * En CSS et non en JavaScript : le rang de la plaque change avec la fenetre, et une
       * regle de rendu qui en depend se retrouve fausse a chaque redimensionnement. */
      val.className += ' cran';
      var q = document.createElement('i');
      q.className = 'q';
      q.textContent = djCranStat(mv.crans);
      var fl = document.createElement('i');
      fl.className = 'f';
      fl.textContent = djCranSigne(mv.crans);
      val.append(q, fl);
    } else {
      val.textContent = mv.p;
    }
    morceaux.push(val);

    var jauge = document.createElement('span');
    jauge.className = 'ppj';
    var dedans = document.createElement('i');
    dedans.style.width = Math.round(100 * (mv.reste / Math.max(1, mv.pp))) + '%';
    jauge.appendChild(dedans);
    morceaux.push(jauge);

    b.append.apply(b, morceaux);
    // LES PP RESTENT LISIBLES AU CHIFFRE, mais en bulle : la jauge dit « bientot vide »
    // d'un coup d'oeil, elle ne dit pas combien il en reste.
    b.setAttribute('title', mv.nom + ' — '
      + (mv.cat === 'sta' ? djCranDit(mv.crans) : 'puissance ' + mv.p)
      + ', ' + mv.reste + '/' + mv.pp + ' PP');
    // A un joueur, les quatre cases du coequipier ne sont plus des boutons : c'est la
    // machine qui choisit, et les laisser tapables promettrait une main qu'on n'a pas.
    b.disabled = mv.reste <= 0 || a.pv <= 0 || djTenuParIA(a) || !!mv.off;
    // COUPEE : elle reste a sa place, barree. La retirer de la plaque ferait croire
    // qu'on l'a oubliee, et c'est justement ce qu'on n'a PAS fait.
    b.classList.toggle('off', !!mv.off);
    b.classList.toggle('arme', !!(a.choix && a.choix.t === 'attaque' && a.choix.i === i));
    // LA COULEUR PASSE PAR UNE VARIABLE : le fond n'est plus un aplat mais un degrade
    // construit dessus, avec son liseré clair en haut et son ombre en bas. Une case
    // plate se lit comme un rectangle colore ; celle-ci se lit comme un bouton.
    var col = djCouleurType(mv.type);
    b.style.setProperty('--t', col);
    b.classList.add(djEncreSur(col));
    /* L'APPUI LONG OUVRE LE RANGEMENT. Il n'y a pas de place pour un bouton de plus
     * dans une plaque de deux cents pixels, et surtout : ce qu'on range, ce sont CES
     * cases-la. Le geste part de l'objet, pas d'un menu a cote. Un appui long ne doit
     * pas laisser partir le clic derriere lui — d'ou le drapeau, remis a zero au
     * prochain appui. */
    (function (idx) {
      b.onclick = function () {
        if (DJ_MOV_LONG) { DJ_MOV_LONG = 0; return; }
        djPoseChoix(a, { t: 'attaque', i: idx });
      };
      b.onpointerdown = function () {
        DJ_MOV_LONG = 0;
        clearTimeout(DJ_MOV_T);
        DJ_MOV_T = setTimeout(function () { DJ_MOV_LONG = 1; djMovOuvre(n); }, 450);
      };
      b.onpointerup = function () { clearTimeout(DJ_MOV_T); };
      b.onpointerleave = function () { clearTimeout(DJ_MOV_T); DJ_MOV_LONG = 0; };
      b.onpointercancel = b.onpointerleave;
    }(i));
    boite.appendChild(b);
  }

  /* LA CINQUIEME CASE : LE SAC. Il vit avec les attaques, et pas dans un coin de la
   * tete de la plaque, parce qu'on en use EXACTEMENT comme d'une attaque — un tap, un
   * tour consomme. Le mettre ailleurs aurait suggere un geste gratuit.
   *
   * Elle tient sur toute la largeur et sur une rangee basse : quatre attaques sont ce
   * qu'on compare, le sac est ce qu'on ouvre. Elles ne se valent pas, elles n'ont pas
   * a faire la meme taille.
   */
  var sac = (typeof DJ !== 'undefined' && DJ && DJ.sac) ? DJ.sac : [];
  var bs = document.createElement('button');
  bs.className = 'sac';
  var et = document.createElement('span');
  et.className = 'l';
  et.textContent = 'SAC';
  var cpt = document.createElement('span');
  cpt.className = 'c';
  cpt.textContent = sac.length + '/' + DJ_SAC_CASES;
  bs.append(et, cpt);
  // un sac vide s'ouvre sur rien : autant le dire par le bouton que par une liste vide
  bs.disabled = !sac.length || a.pv <= 0 || djTenuParIA(a);
  (function (num) {
    bs.onclick = function () { djSacOuvre(num); };
  }(n));
  boite.appendChild(bs);

  /* ET LA SUPER CAPACITE, quand il en porte une (objectif 46). Une rangee a elle, sous le
   * sac, et elle ne ressemble PAS a une attaque : pas de PP, pas de type a comparer, pas
   * de cible a viser. C'est tout ce qu'on a a dire d'elle — on la lit, on la tape, elle
   * part. Elle n'apparait que si l'objet est equipe : un bouton grise en permanence sur
   * une plaque de deux cents pixels serait une case perdue toute la descente.
   *
   * ELLE SE TAPE UNE SEULE FOIS, et l'objet disparait avec : d'ou le libelle en toutes
   * lettres plutot qu'une icone. On ne brise pas par megarde quelque chose qu'on a paye
   * neuf cents Poke. */
  var sup = (typeof djSuperFiche === 'function') ? djSuperFiche(a.tenu) : null;
  if (sup) {
    var bsu = document.createElement('button');
    bsu.className = 'sac super';
    var lsu = document.createElement('span');
    lsu.className = 'l';
    lsu.textContent = sup.nom.toUpperCase();
    var csu = document.createElement('span');
    csu.className = 'c';
    csu.textContent = 'BRISER';
    bsu.append(lsu, csu);
    bsu.setAttribute('title', sup.nom + ' — ' + sup.d);
    bsu.disabled = a.pv <= 0 || djTenuParIA(a) || a.dort > 0;
    bsu.onclick = function () { djPoseChoix(a, { t: 'super' }); };
    boite.appendChild(bsu);
  }
}

/* ============================================================ LA FENETRE DU SAC ===
 * Huit cases partagees par l'equipe, et un tap qui use. Elle est dessinee ICI et non
 * dans l'un des deux ecrans : l'ami doit voir le meme sac, avec les memes objets, et
 * la regle de cette maison est que ce qui s'affiche des deux cotes s'ecrit dans le
 * rendu (on l'a payee trois fois avec la plaque).
 *
 * `DJ_SAC_QUI` retient QUI a ouvert : le sac est commun, mais le tour depense est
 * celui d'un heros precis. Sans ce numero, croquer une baie soignerait le joueur 1
 * quel que soit celui qui a tape.
 */
var DJ_SAC_QUI = 0;
/* UTILISER OU VENDRE, et c'est un interrupteur en tete de fenetre plutot que deux
 * boutons par case. Huit cases a deux boutons, c'est seize cibles de doigt sur une
 * plaque de deux cents pixels — et la revente ne se fait qu'au comptoir, donc presque
 * jamais. L'interrupteur n'apparait meme pas ailleurs. */
var DJ_SAC_VEND = false;
/* JETER, le troisieme etat du meme interrupteur — et il manquait. Huit cases, et rien
 * pour en liberer une : on finissait une descente avec trois Écharpes d'un type qu'on ne
 * joue pas et, le sac plein, on ne ramassait plus rien. Il est a part de « vendre »
 * (qui n'existe qu'au comptoir) et ARME EN ROUGE : c'est le seul geste du sac qui laisse
 * quelque chose derriere soi. */
var DJ_SAC_JETTE = false;
/* POUR QUI. Le sac est d'EQUIPE, mais un objet tenu n'a de sens que sur quelqu'un — et
 * quand le partenaire est joue par la machine, personne ne peut l'equiper : son Bandeau
 * de Puissance restait dans le sac jusqu'a la sortie. Le bouton ne s'affiche donc QUE
 * dans ce cas-la ; a deux joueurs, chacun ouvre le sien. */
var DJ_SAC_POUR = 0;

function djSacOuvre(n) {
  // LE NUMERO DU PANNEAU N'EST PAS CELUI DU HEROS a la troisieme place : on garde le
  // HEROS, parce que tout ce qui suit (`djJoueur(DJ_SAC_QUI)`) parle de lui.
  DJ_SAC_QUI = djPlaqueQui(n);
  DJ_SAC_VEND = false;      // on rouvre toujours en mode « utiliser »
  DJ_SAC_JETTE = false;     // ... et jamais en mode « jeter », qui laisse l'objet au sol
  DJ_SAC_POUR = 0;          // ... et toujours pour soi
  djSacRend();
  var d = $('#djSac');
  if (d && d.classList) d.classList.add('on');
}

function djSacFerme() {
  var d = $('#djSac');
  if (d && d.classList) d.classList.remove('on');
}

function djSacOuvert() {
  var d = $('#djSac');
  return !!(d && d.classList && d.classList.contains('on'));
}

/** L'AUTRE HEROS, S'IL EST JOUE PAR LA MACHINE. C'est la seule condition qui ouvre le
 *  sac sur quelqu'un d'autre : a deux joueurs, chacun equipe le sien. */
function djSacPartenaire(n) {
  if (typeof djJoueur !== 'function') return null;
  var autre = djJoueur(+n === 2 ? 1 : 2);
  if (!autre || autre.pv <= 0) return null;
  if (typeof djTenuParIA !== 'function' || !djTenuParIA(autre)) return null;
  return autre;
}

function djSacRend() {
  var boite = $('#djSacC');
  if (!boite) return;
  boite.textContent = '';
  var e = (typeof DJ !== 'undefined') ? DJ : null;
  /* AU BOURG, LE SAC MONTRE CELUI DE LA SAUVEGARDE — et il ne s'y touche pas.
   *
   * `djVillePose` vide `e.sac` : ce qu'on porte reste a la maison, le sac est celui d'une
   * DESCENTE. Consequence a l'ecran : on ouvrait son sac sur la place et il annonçait
   * « le sac est vide — on descend les mains nues » alors qu'il debordait au depot. Un
   * cul-de-sac que rien n'expliquait. On montre donc ce qu'on possede vraiment, en
   * LECTURE SEULE : les gestes (ranger, vendre, utiliser) appartiennent au comptoir de
   * Kangaskhan, et c'est la ligne du haut qui le dit. */
  var ville = !!(e && e.ville);
  var svs = (ville && typeof djHubSauve === 'function') ? djHubSauve() : null;
  var sac = ville ? ((svs && typeof djHubSac === 'function') ? djHubSac(svs) : [])
    : ((e && e.sac) || []);
  var a = (typeof djJoueur === 'function') ? djJoueur(DJ_SAC_QUI) : null;
  var ami = djSacPartenaire(DJ_SAC_QUI);
  if (!ami) DJ_SAC_POUR = 0;
  var pour = (DJ_SAC_POUR && ami) ? ami : a;
  var comptoir = !!(a && typeof djAuComptoir === 'function' && djAuComptoir(e, a));
  if (!comptoir) DJ_SAC_VEND = false;
  // AU BOURG, AUCUN DES TROIS INTERRUPTEURS n'a de sens : on ne vend pas, on ne jette pas
  // par terre, et l'on n'equipe personne avant de descendre.
  if (ville) { DJ_SAC_VEND = false; DJ_SAC_JETTE = false; DJ_SAC_POUR = 0; }
  var titre = $('#djSacT');
  if (titre) {
    /* AU BOURG, LE TITRE DIT OU SONT LES GESTES. Et l'argent est celui de la SAUVEGARDE :
     * `e.argent` vaut zero au village (il appartient a la descente), et un sac qui annonce
     * « 0 P » a cote d'une bourse pleine se lit comme une perte. */
    titre.textContent = ville
      ? ('SAC AU DÉPÔT  ·  ' + djHubArgent(svs) + ' P  ·  chez Kangaskhan pour y toucher')
      : ((a ? ('SAC — ' + a.nom) : 'SAC') + '  ·  ' + Math.round((e && e.argent) || 0) + ' P');
  }
  // L'INTERRUPTEUR N'EXISTE QU'AU COMPTOIR : ailleurs, « vendre » n'aurait personne a
  // qui vendre, et un bouton qui ne fait rien est pire qu'un bouton absent.
  /* ET IL FALLAIT LE BRANCHER. L'interrupteur etait dessine, nomme, styleé — et
   * `DJ_SAC_VEND` n'etait mis a `true` par personne : aucun `onclick`, ni dans
   * `donjon-ecran.js`, ni dans `duo-client.js`, ni dans les deux pages. Revendre a
   * Kecleon etait donc impossible des DEUX cotes du reseau (objectif 3) : le bouton
   * apparaissait bien au comptoir, on tapait dessus, il ne se passait rien, et le sac
   * restait en mode « utiliser » — on croquait la baie qu'on voulait vendre. Le geste vit
   * ICI, avec le panneau qu'il retourne : la plaque du bas ne s'ecrit qu'une fois. */
  var bv = $('#djSacV');
  if (bv) {
    bv.hidden = !comptoir;
    bv.textContent = DJ_SAC_VEND ? 'VENDRE' : 'UTILISER';
    if (bv.classList) bv.classList.toggle('vend', DJ_SAC_VEND);
    bv.onclick = function () {
      DJ_SAC_VEND = !DJ_SAC_VEND;
      // LES DEUX MODES S'EXCLUENT : « vendre ce que je jette » n'est pas un etat.
      if (DJ_SAC_VEND) DJ_SAC_JETTE = false;
      djSacRend();
    };
  }
  var bj = $('#djSacJ');
  if (bj) {
    bj.textContent = DJ_SAC_JETTE ? 'JETER' : 'POSER';
    if (bj.classList) bj.classList.toggle('on', DJ_SAC_JETTE);
    bj.onclick = function () {
      DJ_SAC_JETTE = !DJ_SAC_JETTE;
      if (DJ_SAC_JETTE) DJ_SAC_VEND = false;
      djSacRend();
    };
  }
  /* LE BOUTON « POUR » N'EXISTE QUE SI QUELQU'UN NE PEUT PAS SE SERVIR LUI-MEME. Il porte
   * le NOM du partenaire plutot que « lui » : sur une plaque de deux cents pixels, c'est
   * ce nom-la qu'on cherche, et il dit du meme coup qui est joue par la machine. */
  var bp = $('#djSacP');
  if (bp) {
    bp.hidden = !ami;
    bp.textContent = DJ_SAC_POUR ? ('POUR ' + String(ami ? ami.nom : '').toUpperCase())
      : 'POUR MOI';
    if (bp.classList) bp.classList.toggle('on', !!DJ_SAC_POUR);
    bp.onclick = function () { DJ_SAC_POUR = DJ_SAC_POUR ? 0 : 1; djSacRend(); };
  }
  for (var i = 0; i < DJ_SAC_CASES; i++) {
    var o = sac[i];
    var b = document.createElement('button');
    if (!o) { b.className = 'vide'; b.disabled = true; boite.appendChild(b); continue; }
    var f = djObjet(o);
    // EN LECTURE SEULE AU BOURG : la case se voit, elle ne se tape pas. Un bouton qui ne
    // fait rien est pire qu'un bouton eteint — on tape trois fois avant de comprendre.

    var pas = document.createElement('i');
    pas.className = 'p';
    if (b.style) b.style.setProperty('--o', (f && f.col) || '#888');
    var nom = document.createElement('span');
    nom.className = 'n';
    nom.textContent = djObjetNom(o);
    var d2 = document.createElement('span');
    d2.className = 'd';
    // UN OBJET TENU NE SE CROQUE PAS, IL S'EQUIPE : le verbe change, et c'est la seule
    // chose qui distingue les deux gestes pour qui ouvre le sac.
    if (DJ_SAC_VEND) {
      d2.textContent = o.du ? 'pas encore payé'
        : ('vendre · +' + Math.max(1, Math.round(djPrix(o) * DJ_REVENTE)) + ' P');
    } else if (DJ_SAC_JETTE) {
      // ON POSE, ON NE DETRUIT PAS : il reste au sol et se reprend en marchant dessus.
      d2.textContent = o.du ? 'reposer sur l’étalage' : 'poser au sol · se reprend';
    } else if (pour !== a && f && f.f === 'tenu') {
      d2.textContent = 'équiper ' + pour.nom + ' · ' + f.d;
    } else {
      d2.textContent = (f && f.f === 'tenu') ? ('équiper · ' + f.d) : (f ? f.d : '');
    }
    /* L'ARDOISE EST SUR LA CASE. Un objet non paye ressemble a un objet paye : c'est
     * exactement ce qui fait qu'on sort de la boutique sans y penser, et qu'on se
     * retrouve poursuivi sans comprendre. */
    if (o.du) {
      var du = document.createElement('span');
      du.className = 'du';
      du.textContent = o.du + ' P';
      b.appendChild(du);
    }
    b.append(pas, nom, d2);
    /* AU BOURG, LA CASE SE VOIT ET NE SE TAPE PAS. Un bouton qui ne fait rien est pire
     * qu'un bouton eteint — on tape trois fois avant de comprendre. Le test est ICI et non
     * plus haut : cette ligne-la REECRIT `disabled`, et un `true` pose avant elle etait
     * efface sans bruit. */
    b.disabled = ville || !a || a.pv <= 0 || djTenuParIA(a) || (DJ_SAC_VEND && !!o.du);
    (function (idx) {
      b.onclick = function () {
        var h = (typeof djJoueur === 'function') ? djJoueur(DJ_SAC_QUI) : null;
        if (!h) { djSacFerme(); return; }
        /* LE TOUR EST CELUI DE CELUI QUI OUVRE, l'effet est pour celui qu'on vise : le
         * numero voyage dans le choix, donc par le meme tuyau que tout le reste et sans
         * une ligne de reseau de plus. */
        var c = { t: DJ_SAC_VEND ? 'vendre' : (DJ_SAC_JETTE ? 'jette' : 'objet'), i: idx };
        if (c.t === 'objet' && DJ_SAC_POUR && ami) c.pour = +ami.joueur;
        djPoseChoix(h, c);
        djSacFerme();
      };
    }(i));
    boite.appendChild(b);
  }
}

/**
 * CE QU'UN HEROS TIENT, a cote de son portrait. Une pastille de la couleur de l'objet
 * et ses deux premieres lettres — il n'y a pas la place pour un nom, et la couleur
 * suffit a reconnaitre celui qu'on vient d'equiper.
 *
 * Ecrite ici pour la meme raison que le sac : la tete de la plaque est dessinee DEUX
 * fois (`djRendBas` a l'arcade, `duoDessineBas` chez l'ami), et un objet tenu qui ne
 * se verrait que d'un cote serait exactement le bug qu'on a deja paye trois fois.
 */
/** Trois lettres pour un objet tenu : ce qu'il pousse, pas comment il s'appelle. */
function djTenuCourt(o) {
  if (!o) return '';
  if (o.t === 'bandeau') return 'ATQ';
  if (o.t === 'ceinture') return 'DEF';
  if (o.t === 'grelot') return 'SOIN';
  if (o.t === 'echarpe') return String(o.ty || '').slice(0, 3).toUpperCase();
  return String(o.t).slice(0, 3).toUpperCase();
}

/**
 * LE STATUT, SUR LE PORTRAIT. Une pastille de la couleur du statut et son nom court —
 * « BRÛL », « POIS », « PARA », « CONF » — plus le nombre de tours qui restent.
 *
 * Sans elle, on perd des points de vie a chaque tour sans rien pour l'expliquer : « je
 * meurs tout seul » est un bug pour celui qui joue, meme quand la regle est juste. Elle
 * vit ICI parce que la tete de la plaque est dessinee DEUX fois — a l'arcade et chez
 * l'ami — et qu'un statut visible d'un seul cote est le bug qu'on a deja paye trois fois.
 */
function djStatutCourt(t) {
  return { brulure: 'BRÛL', poison: 'POIS', para: 'PARA', confus: 'CONF' }[t] || '';
}

function djStatutRend(n, a) {
  var d = $('#djS' + n);
  if (!d) return;
  var s = a && a.statut;
  var f = s ? DJ_STATUTS[s.t] : null;
  d.textContent = f ? (djStatutCourt(s.t) + ' ' + Math.max(0, s.reste)) : '';
  if (d.style) d.style.setProperty('--s', (f && f.col) || 'transparent');
  if (d.classList) d.classList.toggle('on', !!f);
  if (d.setAttribute) {
    d.setAttribute('title', f ? (f.nom + ' — encore ' + Math.max(0, s.reste) + ' tours') : '');
  }
}

/**
 * LES CRANS, SUR LA LIGNE DES PV — et pas sur celle du nom, ou tout le monde les aurait
 * mis. C'est une mesure qui l'a decide, au navigateur, sur une plaque de telephone.
 *
 * LA LIGNE DU NOM EST DEJA PLEINE, et elle ne passe JAMAIS a la ligne (regle payee : un
 * nom long renvoyait la mention en dessous et toute la plaque descendait d'un cran, donc
 * les cases d'attaque retrecissaient pour un nom). A 390 px de fenetre, chaque plaque
 * fait 183 px et cette ligne en a 118 : avec un statut et un objet tenu, elle demande
 * deja 128 et le NOM tombe a ZERO pixel. Une seule pastille de cran de plus la portait
 * a 168, cinq a 304. Ce n'etait donc pas une question de reglage.
 *
 * Elle vont donc avec les PV, et c'est leur place : un cran dit « je tape combien et je
 * vais a quelle vitesse EN CE MOMENT ». C'est une constante vitale, pas une identite. La
 * jauge de PV est `flex:1`, elle rend la place sans que rien disparaisse.
 *
 * UNE PASTILLE, PAS CINQ. Cinq stats a la fois — c'est possible : une Croissance, une
 * Danse-Lames et deux Rugissements d'en face — feraient 150 px sur une ligne qui en a
 * 118. On montre donc LE cran le plus fort, et un `+N` pour dire qu'il y en a d'autres ;
 * le detail est dans le journal, qui les nomme un par un au moment ou ils tombent, et
 * dans la bulle. Les choisir par leur AMPLEUR et non par l'ordre des stats : c'est le
 * `+3` qui explique ce qui vient de se passer, pas le `−1` a cote.
 *
 * Elle vit ICI, dans le RENDU, comme `djStatutRend` et `djTenuRend` : la tete de la
 * plaque est dessinee DEUX fois — a l'arcade et chez l'ami — et un cran visible d'un seul
 * cote est le bug qu'on a deja paye trois fois.
 */
function djCransRend(n, a) {
  var d = $('#djK' + n);
  if (!d) return;
  d.textContent = '';
  var quoi = [];
  for (var k in DJ_CRANS) {
    var c = djCran(a, k);
    if (c) quoi.push({ k: k, c: c });
  }
  // du plus fort au plus faible ; a egalite, l'ordre des stats, qui est stable
  quoi.sort(function (x, y) { return Math.abs(y.c) - Math.abs(x.c); });
  if (d.classList) d.classList.toggle('on', quoi.length > 0);
  if (d.setAttribute) {
    d.setAttribute('title', quoi.map(function (q) {
      return DJ_CRANS[q.k].nom + ' ' + (q.c > 0 ? '+' : '') + q.c;
    }).join(' · '));
  }
  if (!quoi.length) return;
  var b = document.createElement('b');
  b.className = quoi[0].c > 0 ? 'haut' : 'bas';
  b.textContent = DJ_CRANS[quoi[0].k].court + djCranFleches(quoi[0].c);
  d.appendChild(b);
  if (quoi.length > 1) {
    var plus = document.createElement('b');
    plus.className = 'plus';
    plus.textContent = '+' + (quoi.length - 1);
    d.appendChild(plus);
  }
}

function djTenuRend(n, a) {
  var d = $('#djT' + n);
  if (!d) return;
  var o = a && a.tenu;
  var f = djObjet(o);
  // CE QU'IL FAIT, pas comment il s'appelle. Les deux premieres lettres du nom
  // donnaient « BA », « CE », « EC », « GR » : quatre abreviations qu'il faut avoir
  // apprises. Trois lettres qui disent l'effet se lisent sans rien savoir.
  d.textContent = f ? djTenuCourt(o) : '';
  if (d.style) d.style.setProperty('--o', (f && f.col) || 'transparent');
  if (d.classList) d.classList.toggle('on', !!f);
  if (d.setAttribute) d.setAttribute('title', f ? (djObjetNom(o) + ' — ' + f.d) : '');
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

/** Ce que vaut une attaque contre l'ennemi le plus proche — rien s'il n'y en a pas. */
function djEffCible(a, mv) {
  if (!DJ || !a || a.pv <= 0) return null;
  /* PAS D'EFFICACITE SUR UN COUP QUI NE FAIT PAS DE DEGAT. Pire : pour une Danse-Lames
   * la « cible » EST le lanceur (`DJ_P_MOI`), et le badge aurait donc affiche ce que le
   * Feu vaut contre le Feu — un `×½` sur son propre buff. */
  if (mv && mv.cat === 'sta') return null;
  var c = djCibles(DJ, a, mv)[0];
  if (!c) return null;
  var m = djEff(DJ.types, mv.type, c.types);
  if (m === 1) return null;
  return { m: m, txt: m === 0 ? '✕' : m >= 4 ? '×4' : m === 2 ? '×2' : m <= 0.25 ? '×¼' : '×½' };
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

/* ====================================== LA FENETRE DES ATTAQUES (objectif 15) ===
 * UNE SEULE FENETRE POUR DEUX CHOSES, et ce n'est pas une economie de code : c'est le
 * meme objet qu'on manipule. RANGER — monter une case, couper Seisme pour que le
 * coequipier cesse d'arroser l'equipe — se fait quand on veut, par un APPUI LONG sur
 * une case de la plaque. CHOISIR CE QU'ON OUBLIE s'impose, le monde arrete, quand une
 * cinquieme attaque arrive : la meme liste s'ouvre alors toute seule, avec la neuve en
 * tete et un compte a rebours.
 *
 * Elle est ecrite ICI, comme le sac et la plaque, parce que l'ami doit avoir exactement
 * la meme — c'est la regle de cette maison, et on l'a payee trois fois.
 */
var DJ_MOV_QUI = 0;      // le heros dont on range les attaques
var DJ_MOV_Q = 0;        // 1 = on repond a « laquelle oublier ? »
var DJ_MOV_SEC = -1;     // le dernier compte a rebours affiche (on ne redessine pas a 60 Hz)
var DJ_MOV_T = 0;        // le minuteur de l'appui long
var DJ_MOV_LONG = 0;     // un appui long vient de partir : le clic qui suit ne compte pas

function djMovOuvre(n) {
  if (DJ_MOV_Q) return;                     // une question en cours n'est pas un rangement
  var qui = djPlaqueQui(n);
  var a = (typeof djJoueur === 'function') ? djJoueur(qui) : null;
  if (!a || djTenuParIA(a)) return;         // on ne range pas les attaques du Pokemon d'en face
  DJ_MOV_QUI = qui;
  if (typeof djSacFerme === 'function') djSacFerme();
  djMovMontre();
}

function djMovMontre() {
  djMovRend();
  var d = $('#djMov');
  if (d && d.classList) d.classList.add('on');
}

function djMovFerme() {
  DJ_MOV_Q = 0;
  DJ_MOV_SEC = -1;
  var d = $('#djMov');
  if (d && d.classList) d.classList.remove('on');
}

function djMovOuvert() {
  var d = $('#djMov');
  return !!(d && d.classList && d.classList.contains('on'));
}

/** LA VEILLE. La question arrive au milieu d'un tour et n'appartient a personne :
 *  c'est l'ecran qui doit s'en apercevoir. Elle ne s'ouvre QUE chez le joueur concerne
 *  — chez l'autre, le donjon est simplement arrete, et le journal dit pourquoi. */
function djMovVeille(e) {
  if (!e) return;
  if (e.oubli) {
    var a = (typeof djOubliQui === 'function') ? djOubliQui(e) : null;
    if (a && !djTenuParIA(a)) {
      var sec = Math.max(0, Math.ceil((DJ_OUBLI_DELAI - (Date.now() - (e.oubli.t0 || 0))) / 1000));
      if (!DJ_MOV_Q || DJ_MOV_QUI !== a.joueur) {
        DJ_MOV_QUI = a.joueur; DJ_MOV_Q = 1; DJ_MOV_SEC = -1;
        if (typeof djSacFerme === 'function') djSacFerme();
        djMovMontre();
      }
      // le compte a rebours change une fois par seconde ; la fenetre entiere se
      // reconstruit a chaque redessin, et la refaire soixante fois par seconde volerait
      // le doigt qui vise une case.
      if (sec !== DJ_MOV_SEC) { DJ_MOV_SEC = sec; djMovRend(); }
      return;
    }
    return;
  }
  if (DJ_MOV_Q) djMovFerme();
}

/** OU PART LE RANGEMENT. `djMovEnvoie` appartient a l'ECRAN — l'arcade ecrit dans la
 *  partie qu'elle a sous la main, l'ami le demande au salon — et le salon, lui, charge
 *  ce fichier sans en avoir aucune. Le `typeof` n'est donc pas une precaution de style :
 *  c'est la regle de la maison, et le banc la verifie nom par nom. */
function djMovDit(d) { if (typeof djMovEnvoie === 'function') djMovEnvoie(d); }

function djMovRend() {
  var boite = $('#djMovC');
  if (!boite) return;
  boite.textContent = '';
  var e = (typeof DJ !== 'undefined') ? DJ : null;
  var a = (typeof djJoueur === 'function') ? djJoueur(DJ_MOV_QUI) : null;
  var q = (DJ_MOV_Q && e) ? e.oubli : null;
  var titre = $('#djMovT');
  if (titre) {
    titre.textContent = q
      ? ('APPRENDRE ' + q.neuve.nom.toUpperCase() + ' — LAQUELLE OUBLIER ? ' + Math.max(0, DJ_MOV_SEC) + ' s')
      : ('ATTAQUES — ' + ((a && a.nom) || ''));
  }
  var fermer = $('#djMovX');
  // UNE QUESTION NE SE FERME PAS D'UN COIN : on y repond, ou l'on renonce. Le bouton
  // change donc de mot au lieu de disparaitre — un bouton qui s'en va, on le cherche.
  if (fermer) fermer.textContent = q ? 'renoncer' : 'fermer';
  if (!a) return;
  var moves = a.moves || [];
  for (var i = 0; i < 4; i++) {
    var mv = moves[i];
    var rang = document.createElement('div');
    rang.className = 'rang' + (mv && mv.off ? ' off' : '');
    if (!mv) { rang.className = 'rang vide'; boite.appendChild(rang); continue; }
    var col = djCouleurType(mv.type);
    if (rang.style) rang.style.setProperty('--t', col);
    var nom = document.createElement('span');
    nom.className = 'n';
    nom.textContent = mv.nom;
    var det = document.createElement('span');
    det.className = 'd';
    det.textContent = (mv.cat === 'sta' ? djCranDit(mv.crans) : 'puiss. ' + mv.p)
      + ' · ' + mv.reste + '/' + mv.pp + ' PP'
      + (mv.off ? ' · coupée' : '');
    var gauche = document.createElement('span');
    gauche.className = 'g';
    gauche.append(nom, det);
    rang.appendChild(gauche);

    if (q) {
      /* EN MODE QUESTION, LA LIGNE ENTIERE EST LE BOUTON. Trois petits boutons dans une
       * ligne de vingt-six pixels, dont un qu'on tape sous la pression d'un compte a
       * rebours, c'est une erreur de manipulation garantie. */
      var pris = document.createElement('button');
      pris.className = 'jeter';
      pris.textContent = 'oublier';
      (function (idx) {
        pris.onclick = function () { djMovDit({ quoi: 'oubli', j: DJ_MOV_QUI, i: idx }); };
      }(i));
      rang.appendChild(pris);
    } else {
      var haut = document.createElement('button');
      haut.className = 'mv';
      haut.textContent = '↑';
      haut.disabled = i === 0;
      var bas = document.createElement('button');
      bas.className = 'mv';
      bas.textContent = '↓';
      bas.disabled = i >= moves.length - 1;
      var cut = document.createElement('button');
      cut.className = 'cut' + (mv.off ? ' on' : '');
      cut.textContent = mv.off ? 'OFF' : 'ON';
      (function (idx, coupee) {
        haut.onclick = function () { djMovDit({ quoi: 'ordre', j: DJ_MOV_QUI, i: idx, k: idx - 1 }); };
        bas.onclick = function () { djMovDit({ quoi: 'ordre', j: DJ_MOV_QUI, i: idx, k: idx + 1 }); };
        cut.onclick = function () { djMovDit({ quoi: 'coupe', j: DJ_MOV_QUI, i: idx, on: coupee ? 0 : 1 }); };
      }(i, !!mv.off));
      rang.append(haut, bas, cut);
    }
    boite.appendChild(rang);
  }
}

/** Le bouton du haut : renoncer a la neuve pendant une question, fermer le reste du
 *  temps. */
function djMovBouton() {
  if (DJ_MOV_Q) { djMovDit({ quoi: 'oubli', j: DJ_MOV_QUI, i: -1 }); return; }
  djMovFerme();
}

/* ============================================ LE MENU DE PAUSE (objectif 38) =====
 * UN BOUTON, TROIS PANNEAUX, ET UNE LIGNE ROUGE POUR SORTIR. Le donjon portait CINQ
 * boutons en permanence dans le coin de la vue — tour par tour, joueurs, son, image,
 * quitter — pour des reglages qu'on touche une fois par partie, et il n'y avait nulle
 * part ou lire ce qu'on EST : ni les types, ni les stats, ni l'experience qui reste,
 * ni le detail des quatre attaques. La plaque du bas montre ce qu'on peut LANCER.
 *
 * CE QUI DECIDE DE TOUT : LA PAUSE N'EST PAS `djGele`. `djPas` lit ce drapeau, et
 * `djPas` tourne DANS LE SALON : en ligne, un joueur qui ouvre son menu arreterait le
 * donjon de l'autre — exactement ce que le mode live a ete invente pour empecher. La
 * pause est donc un etat d'ECRAN, et chaque ecran en tire les consequences chez lui
 * (`djMenuChange`).
 *
 * CHAQUE PANNEAU A SA PLACE, et c'est le choix qui distingue ce menu du sac :
 *
 *   — EQUIPE et REGLAGES se posent SUR LA PLAQUE (`#djMenu`, dans `#djBas`), comme la
 *     fenetre du sac : le donjon reste entier au-dessus, on voit arriver l'ennemi ;
 *   — la CARTE prend la place de la VUE (`#djCarte`, dans `#djHaut`) — elle EST le
 *     donjon, et la plaque reste vivante dessous : on peut encore frapper en la lisant.
 *     Sur la plaque, « en grand » n'aurait rien voulu dire : au petit cran de l'arcade
 *     elle fait quatre-vingt-dix pixels de haut.
 *
 * D'ou `djMenuCouvre()`, qui n'est pas `djMenuOuvert()` : LE TEMPS S'ARRETE EXACTEMENT
 * QUAND ON NE PEUT PLUS JOUER. Plaque couverte, le clavier se tait et le battement du
 * live est suspendu ; carte ouverte, tout continue, puisqu'on peut agir.
 *
 * Le dessin vit ICI et non dans l'un des deux ecrans : l'ami doit avoir la meme fiche
 * et la meme carte. C'est la regle de la maison, payee trois fois avec la plaque. Seuls
 * les REGLAGES different d'un ecran a l'autre — l'arcade en a cinq, l'ami deux — et
 * c'est la liste, pas le dessin, qui vient de l'ecran (`djReglages`).
 */
var DJ_MENU = '';        // '' = ferme ; sinon l'onglet : 'equipe' | 'carte' | 'reglages'
var DJ_MENU_TOUR = -1;   // le tour deja dessine : la fiche ne se refait pas a 60 Hz

var DJ_MENU_ONGLETS = [
  { cle: 'equipe', nom: 'ÉQUIPE' },
  { cle: 'carte', nom: 'CARTE' },
  { cle: 'reglages', nom: 'RÉGLAGES' },
];

/**
 * LA LISTE DES REGLAGES VIENT DE L'ECRAN. C'est le seul panneau qui ne peut pas etre le
 * meme des deux cotes : l'arcade regle le rythme, le nombre de joueurs, le son, l'image
 * et sort vers le rayon ; l'ami n'a que le son, le rythme et l'abandon de la descente,
 * qui n'appartient qu'au joueur 1. Meme patron que `djTenuParIA` et `djPoseChoix` : on
 * declare ici, chaque ecran redefinit, le dernier script charge gagne.
 *
 * Une entree : `{ nom, val, rouge, fait }`.
 */
function djReglages() { return []; }

/** L'ECRAN EST PREVENU a chaque ouverture, changement d'onglet et fermeture : c'est lui
 *  qui lache le stylet maintenu et qui recale le battement du live. */
function djMenuChange() {}

function djMenuOuvre(onglet) {
  DJ_MENU = onglet || 'equipe';
  DJ_MENU_TOUR = -1;
  // deux fenetres ouvertes sur la meme plaque, c'est une fenetre qu'on ne voit pas ; une
  // QUESTION (« laquelle oublier ? »), elle, ne se chasse pas — on y repond.
  if (typeof djSacFerme === 'function') djSacFerme();
  if (typeof djMovOuvert === 'function' && djMovOuvert() && !DJ_MOV_Q) djMovFerme();
  djMenuRend();
  djMenuChange();
}

function djMenuFerme() {
  if (!DJ_MENU) return;
  DJ_MENU = '';
  djMenuRend();
  djMenuChange();
}

function djMenuOuvert() { return !!DJ_MENU; }

/** LA PLAQUE EST-ELLE COUVERTE ? La carte prend la vue, pas la plaque : on peut encore
 *  frapper. C'est donc ce predicat, et non `djMenuOuvert`, qui coupe le clavier et
 *  suspend le battement — le temps s'arrete quand on ne peut plus jouer, pas avant. */
function djMenuCouvre() { return !!DJ_MENU && DJ_MENU !== 'carte'; }

function djMenuBascule() { if (DJ_MENU) djMenuFerme(); else djMenuOuvre('equipe'); }

function djMenuOnglet(cle) {
  if (!cle || cle === DJ_MENU) return;
  DJ_MENU = cle;
  DJ_MENU_TOUR = -1;
  djMenuRend();
  djMenuChange();
}

/**
 * LA VEILLE. La fiche porte des PV et une experience qui changent a chaque tour, et le
 * menu reste ouvert pendant ce temps-la : il faut donc le redessiner — mais UNE FOIS
 * PAR TOUR et non a chaque image, sinon on reconstruit deux cents noeuds soixante fois
 * par seconde et l'on vole le doigt qui vise une ligne (meme raison que `DJ_MOV_SEC`).
 *
 * Et une QUESTION passe devant : on ne lit pas sa fiche pendant qu'un compte a rebours
 * tourne.
 */
function djMenuVeille(e) {
  if (!DJ_MENU) return;
  if (e && e.oubli) { djMenuFerme(); return; }
  var t = e ? (e.tour || 0) : -1;
  if (t !== DJ_MENU_TOUR) { DJ_MENU_TOUR = t; djMenuRend(); }
}

/** LA RANGEE D'ONGLETS, dessinee dans les DEUX entetes — celui de la plaque et celui de
 *  la carte. Changer d'onglet doit couter un seul tap, d'ou qu'on parte ; une carte
 *  qu'on ne peut quitter que par « fermer » demanderait deux gestes pour revenir a la
 *  fiche. */
function djMenuOnglets(boite) {
  if (!boite) return;
  boite.textContent = '';
  DJ_MENU_ONGLETS.forEach(function (o) {
    var b = document.createElement('button');
    b.textContent = o.nom;
    if (b.classList && o.cle === DJ_MENU) b.classList.add('on');
    (function (cle) { b.onclick = function () { djMenuOnglet(cle); }; }(o.cle));
    boite.appendChild(b);
  });
  var x = document.createElement('button');
  x.className = 'x';
  x.textContent = 'fermer';
  x.onclick = function () { djMenuFerme(); };
  boite.appendChild(x);
}

function djMenuRend() {
  var f = $('#djMenu'), c = $('#djCarte');
  if (f && f.classList) f.classList.toggle('on', djMenuCouvre());
  if (c && c.classList) c.classList.toggle('on', DJ_MENU === 'carte');
  if (!DJ_MENU) return;
  if (DJ_MENU === 'carte') { djMenuOnglets($('#djCarteO')); return djMenuCarteRend(); }
  djMenuOnglets($('#djMenuO'));
  var boite = $('#djMenuC');
  if (!boite) return;
  boite.textContent = '';
  if (boite.classList) {
    boite.classList.toggle('fiches', DJ_MENU === 'equipe');
    boite.classList.toggle('regl', DJ_MENU === 'reglages');
  }
  if (DJ_MENU === 'equipe') djMenuEquipe(boite);
  else djMenuReglages(boite);
}

/* ------------------------------------------------------------------ EQUIPE ----- */

/** Une jauge : le liseré et sa part, rien d'autre. */
function djFicheJauge(part, classe) {
  var j = document.createElement('span');
  j.className = 'jauge' + (classe ? ' ' + classe : '');
  var i = document.createElement('i');
  i.style.width = Math.round(Math.max(0, Math.min(1, part)) * 100) + '%';
  j.appendChild(i);
  return j;
}

/** Une ligne « intitule … valeur » au-dessus d'une jauge. */
function djFicheTitre(g, d) {
  var l = document.createElement('span');
  l.className = 'pl';
  var a = document.createElement('span'); a.textContent = g;
  var b = document.createElement('span'); b.textContent = d;
  l.append(a, b);
  return l;
}

/** Une ligne de la grille des stats. La colonne de droite reste LIBRE : les crans de
 *  stats (objectif 13) s'y poseront sans redessiner la fiche. */
function djFicheStat(nom, val, cran) {
  var s = document.createElement('span');
  s.className = 'st';
  var n = document.createElement('span'); n.textContent = nom;
  var v = document.createElement('b'); v.textContent = val;
  var c = document.createElement('u');
  c.textContent = cran ? (cran > 0 ? '+' + cran : String(cran)) : '';
  if (c.classList && cran) c.classList.add(cran > 0 ? 'plus' : 'moins');
  s.append(n, v, c);
  return s;
}

/** Une ligne d'etat : une pastille de couleur, ce que c'est, ce que ca fait. */
function djFicheEtat(col, nom, dit) {
  var l = document.createElement('span');
  /* `fet` ET NON `eq`. La page de l'arcade porte sa propre feuille de style, et celle-ci
   * declare `.eq { flex-direction: column }` SANS AUCUNE PORTEE — c'est l'equipe du
   * client Showdown. Une classe courte posee dans le donjon tombe donc dans les regles
   * du voisin : la ligne « ce qu'il tient » s'empilait sur trois etages, et rien ne le
   * signalait (mesure au navigateur : 60 px pour 12 px de contenu). Meme histoire pour
   * `mv`, qui est une case d'attaque de Showdown. Toutes les classes de la fiche sont
   * donc prefixees `f`. */
  l.className = 'fet' + (col ? '' : ' off');
  var p = document.createElement('i');
  p.className = 'pas';
  if (p.style) p.style.background = col || 'transparent';
  var n = document.createElement('span'); n.textContent = nom;
  var d = document.createElement('em'); d.textContent = dit;
  l.append(p, n, d);
  return l;
}

/**
 * LE DETAIL D'UNE ATTAQUE, et c'est ici qu'il vit — pas sur la plaque, qui n'a la place
 * que de ce qui sert a DECIDER (le plan de portee, le nom, la puissance). La fiche
 * ajoute les deux chiffres qu'on ne peut lire nulle part ailleurs : la PRECISION
 * (objectif 12 — 79 % des attaques peuvent rater, et rien ne le disait) et les PP au
 * chiffre plutot qu'en jauge.
 */
function djFicheMove(a, mv) {
  var r = document.createElement('span');
  r.className = 'fmv';
  if (!mv) { r.className = 'fmv vide'; r.textContent = '— vide —'; return r; }
  var col = djCouleurType(mv.type);
  if (r.style) r.style.setProperty('--t', col);
  if (r.classList) {
    r.classList.add(djEncreSur(col));
    if (mv.off) r.classList.add('off');
  }
  var n = document.createElement('span');
  n.className = 'n';
  n.textContent = mv.nom;
  var p = document.createElement('span');
  p.className = 'p';
  if (mv.cat === 'sta') { p.className = 'p cran'; p.textContent = djCranTexte(mv.crans); }
  else p.textContent = mv.p;
  var pr = document.createElement('span');
  pr.className = 'pr';
  pr.textContent = (mv.pr === undefined ? 100 : mv.pr) + ' %';
  var pp = document.createElement('span');
  pp.className = 'pp';
  pp.textContent = mv.reste + '/' + mv.pp;
  r.append(djPlanPortee(mv, a), n, p, pr, pp);
  r.setAttribute('title', djTypeFr(mv.type) + ' — '
    + (mv.cat === 'sta' ? djCranDit(mv.crans) : 'puissance ' + mv.p) + ', '
    + (mv.pr === undefined ? 100 : mv.pr) + ' % de precision, ' + mv.reste + '/' + mv.pp + ' PP'
    + (mv.off ? ' · coupée' : ''));
  return r;
}

/** LA FICHE D'UN POKEMON : qui il est, ce qu'il vaut, ce qu'il sait. */
function djFicheRend(a) {
  var f = document.createElement('div');
  f.className = 'h1' + (a.pv <= 0 ? ' ko' : '');

  var tete = document.createElement('div');
  tete.className = 'tete';
  var im = document.createElement('img');
  im.className = 'port';
  im.src = djPortrait(a.num, a.forme, a.shiny);
  if (im.style) im.style.borderColor = djCouleurType((a.types || [])[0]);
  var qui = document.createElement('div');
  qui.className = 'qui';

  var nom = document.createElement('div');
  nom.className = 'nm';
  // LE NOM EST UN ENFANT, pas le `textContent` du bloc : poser un texte PUIS y ajouter
  // un element marche dans un navigateur et nulle part ailleurs — le faux DOM du banc
  // ne rend alors que le texte, et le niveau disparait de la fiche sans que rien ne
  // casse. Un noeud par chose ecrite, et les deux se relisent.
  var nn = document.createElement('span');
  nn.textContent = a.nom;
  nom.appendChild(nn);
  var nv = document.createElement('span');
  nv.className = 'nv';
  nv.textContent = 'NIV. ' + a.niveau;
  nom.appendChild(nv);
  // QUI LE TIENT. A un joueur le coequipier est a la machine, et la recrue l'est
  // toujours : sans ce mot on cherche pourquoi ses attaques ne sont pas tapables.
  if (djTenuParIA(a)) {
    var ia = document.createElement('span');
    ia.className = 'ia';
    ia.textContent = 'IA';
    nom.appendChild(ia);
  }

  var tps = document.createElement('div');
  tps.className = 'tps';
  (a.types || []).forEach(function (t) {
    var p = document.createElement('span');
    p.className = 'tp ' + djEncreSur(djCouleurType(t));
    p.textContent = djTypeFr(t);
    if (p.style) p.style.background = djCouleurType(t);
    tps.appendChild(p);
  });

  var part = a.pvMax ? (a.pv / a.pvMax) : 0;
  var jpv = djFicheJauge(part, part <= 0.2 ? 'bas' : part <= 0.5 ? 'moyen' : '');
  var seuil = (typeof djSeuil === 'function') ? djSeuil(a.niveau) : 0;
  var jxp = djFicheJauge(seuil ? (a.xp / seuil) : 0, 'xp');

  qui.append(nom, tps,
    djFicheTitre('PV', a.pv + ' / ' + a.pvMax), jpv,
    djFicheTitre('EXP.', Math.round(a.xp) + ' / ' + seuil + ' → niv. ' + (a.niveau + 1)), jxp);
  tete.append(im, qui);

  /* ON LIT `a.stats`, ON NE RAPPELLE PAS `djStats` : celle-la RECALCULE et ECRIT dans
   * l'acteur. Un rendu qui mute la partie est un rendu qu'on ne peut plus appeler deux
   * fois de suite — et elle ne rend rien, elle pose. */
  var st = a.stats || {};
  var g = document.createElement('div');
  g.className = 'stg';
  /* CINQ STATS, PAS SIX : « PV MAX » est deja dans la ligne « 48 / 48 » juste au-dessus,
   * et la plaque est courte — chaque rangee rendue est une attaque qu'on voit sans
   * defiler. */
  g.append(
    djFicheStat('ATQ', st.atk, 0), djFicheStat('DÉF', st.def, 0),
    djFicheStat('ATQ SPÉ', st.spa, 0), djFicheStat('DÉF SPÉ', st.spd, 0),
    djFicheStat('VIT', st.spe, 0));

  var o = (typeof djObjet === 'function') ? djObjet(a.tenu) : null;
  var s = a.statut ? DJ_STATUTS[a.statut.t] : null;
  /* LE TALENT (objectif 14) EST EN TETE des trois lignes d'etat, et c'est sa place : il
   * dit QUI il est, l'objet tenu ce qu'il porte, le statut ce qu'il subit. Les deux
   * derniers changent en cours de descente, lui jamais. */
  var tl = (typeof djTalentFiche === 'function') ? djTalentFiche(a) : null;
  var mvs = document.createElement('div');
  mvs.className = 'fmvs';
  for (var i = 0; i < 4; i++) mvs.appendChild(djFicheMove(a, (a.moves || [])[i]));

  f.append(tete, g,
    djFicheEtat(tl && tl.col, tl ? tl.nom.toUpperCase() : 'SANS TALENT', tl ? tl.dit : '—'),
    djFicheEtat(o && o.col, o ? djObjetNom(a.tenu) : 'RIEN EN MAIN', o ? o.d : '—'),
    djFicheEtat(s && s.col, s ? s.nom.toUpperCase() : 'EN FORME',
      s ? ('encore ' + Math.max(0, a.statut.reste) + ' tours') : '—'),
    mvs);
  return f;
}

function djMenuEquipe(boite) {
  var e = (typeof DJ !== 'undefined') ? DJ : null;
  var eq = (e && typeof djEquipe === 'function') ? djEquipe(e) : [];
  if (!eq.length) {
    var v = document.createElement('div');
    v.className = 'rien';
    v.textContent = 'aucune équipe';
    boite.appendChild(v);
    return;
  }
  eq.forEach(function (a) { boite.appendChild(djFicheRend(a)); });
}

/* ---------------------------------------------------------------- REGLAGES ----- */

/**
 * OU EN EST L'HISTOIRE, EN TETE DES REGLAGES (7 octobre 2026).
 *
 * Antoine : « code dans les settings un endroit pour voir la mission histoire en cours et
 * ce qu'on doit faire si on a oublie ». La seule trace de cette attente etait une ligne au
 * comptoir de la GUILDE : il fallait traverser le bourg pour la lire, elle n'existait pas
 * pendant une descente, et quand le pas en cours n'est pas un donjon elle disait « Rien a
 * explorer pour l'instant » — soit l'inverse du renseignement qu'on venait chercher.
 *
 * POURQUOI LES REGLAGES et non un onglet de plus : c'est le seul panneau qu'on ouvre
 * quand on ne sait plus quoi faire, et les trois onglets du menu sont une rangee de
 * boutons qui tient tout juste au petit cran de l'arcade. Un quatrieme les rendrait
 * illisibles pour une fiche qu'on lit deux fois par partie.
 *
 * TROIS LIGNES, DANS L'ORDRE OU L'ON Y PENSE : le chapitre et l'etape (ou l'on en est),
 * ce qu'on doit faire, puis ce qui vient de se passer — « si on a oublie ». La phrase
 * entiere vient de `djHistoireConsigne`, qui est une REGLE : elle prend la sauvegarde et
 * rend des chaines, donc le banc la mesure sans dessiner quoi que ce soit.
 *
 * ET ELLE EST LA DES DEUX COTES sans une ligne de reseau : le dessin vit ici, et
 * `djHubSauve` rend la sauvegarde de l'arcade ou le resume du salon — qui porte
 * `chapitre` et `chapPas` depuis le 5 octobre, justement pour que la guilde dise la meme
 * chose aux deux ecrans.
 */
function djMenuHistoire(boite) {
  if (!boite || typeof djHistoireConsigne !== 'function') return;
  var sv = (typeof djHubSauve === 'function') ? djHubSauve() : null;
  if (!sv) return;
  var c = null;
  try { c = djHistoireConsigne(sv); } catch (err) { c = null; }
  if (!c) return;
  var d = document.createElement('div');
  d.className = 'quete';
  var h = document.createElement('b');
  h.textContent = 'CHAPITRE ' + c.n + ' — ' + String(c.titre || '').toUpperCase();
  var p = document.createElement('i');
  p.textContent = 'étape ' + c.pas + '/' + c.total;
  var q = document.createElement('span');
  q.className = 'q';
  q.textContent = c.quoi;
  d.append(h, p, q);
  /* LE RAPPEL N'EST PAS TOUJOURS LA — au premier pas, rien n'a encore ete joue — et une
   * ligne vide se lit comme un texte qui n'a pas charge. On ne la pose que s'il y a
   * quelque chose a rappeler. */
  if (c.rappel) {
    var r = document.createElement('span');
    r.className = 'r';
    r.textContent = '« ' + c.rappel + ' »';
    d.appendChild(r);
  }
  boite.appendChild(d);
}

function djMenuReglages(boite) {
  djMenuHistoire(boite);
  var l = [];
  try { l = djReglages() || []; } catch (err) { l = []; }
  if (!l.length) {
    /* « AUCUN REGLAGE ICI » NE SE DIT PLUS SI LA QUETE EST LA : le panneau n'est pas vide,
     * et annoncer le vide sous une fiche qu'on vient de lire se lit comme une panne. */
    if (!(boite.kids || boite.children || []).length) {
      var v = document.createElement('div');
      v.className = 'rien';
      v.textContent = 'aucun réglage ici';
      boite.appendChild(v);
    }
    return;
  }
  l.forEach(function (r) {
    var b = document.createElement('button');
    b.className = 'lig' + (r.rouge ? ' rouge' : '');
    var n = document.createElement('span'); n.textContent = r.nom;
    var d = document.createElement('span');
    d.className = 'd';
    d.textContent = r.val === undefined ? '' : String(r.val);
    b.append(n, d);
    b.onclick = function () {
      if (typeof r.fait === 'function') r.fait();
      // le reglage vient de changer SOUS le doigt : la ligne doit dire sa nouvelle
      // valeur tout de suite, sinon on tape deux fois en croyant avoir rate.
      djMenuRend();
    };
    boite.appendChild(b);
  });
}

/* ------------------------------------------------------------------- CARTE ----- */

/**
 * LA CARTE EN GRAND. C'est le MEME dessin que la mini-carte, a un pas pres : `djMiniRend`
 * a ete coupee en deux le jour ou ce panneau est arrive, et les deux appellent
 * `djCarteDessine`. Deux choses a ne pas defaire :
 *
 *   — ELLE NE DOIT RIEN ECRIRE DANS `e.vu`. Le champ de vision n'est rempli que par le
 *     dessin de la VUE (une ligne, dans `djVueRend`) et ne traverse jamais le reseau :
 *     une carte qui marquerait ce qu'elle montre revelerait l'etage entier au premier
 *     regard, et l'Orbe de Vision (objectif 2) n'aurait plus rien a devoiler ;
 *   — `pas` VIENT DE LA BOITE, pas de la fenetre : le panneau est dans `#djHaut`, dont
 *     la taille change avec le cran de l'arcade. Boite inconnue (le faux DOM du banc
 *     n'en a pas), on prend un pas moyen plutot que de ne rien dessiner du tout.
 */
function djCarteDessine(cv, e, pas, opt) {
  if (!cv || !e || !e.carte || !cv.getContext) return 0;
  opt = opt || {};
  var C = e.carte, bord = opt.bord === undefined ? 5 : opt.bord;
  var L = C.w * pas + bord * 2, Ht = C.h * pas + bord * 2;
  var dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  if (cv.width !== Math.round(L * dpr)) {
    cv.width = Math.round(L * dpr); cv.height = Math.round(Ht * dpr);
  }
  if (cv.style) { cv.style.width = L + 'px'; cv.style.height = Ht + 'px'; }
  var g = cv.getContext('2d');
  if (!g) return 0;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, L, Ht);

  // 1. LE SOL DEJA VU. Rien d'autre — le vide, c'est le mur.
  g.fillStyle = 'rgba(214,228,242,.72)';
  for (var y = 0; y < C.h; y++) {
    for (var x = 0; x < C.w; x++) {
      /* L'ORBE DE VISION SE LIT ICI, ET NULLE PART AILLEURS. La vue du donjon est deja
       * entierement eclairee (`DJ_TOUT_VU`) : « reveler l'etage » ne pouvait donc rien
       * y changer. La CARTE, elle, ne montre que ce qu'on a eu sous les yeux — c'est la
       * seule chose qu'on ignore encore d'un etage, et donc la seule que l'orbe puisse
       * devoiler. */
      if ((!e.revele && !e.vu[y * C.w + x]) || !djLibre(C, x, y)) continue;
      g.fillRect(bord + x * pas, bord + y * pas, pas, pas);
    }
  }
  // 2. L'EAU, parce qu'on ne la traverse pas : c'est un obstacle, pas un decor.
  g.fillStyle = 'rgba(90,200,220,.78)';
  // `Array.from` et non `[].slice.call` : un Set n'a pas de `length`, et la copie
  // rendait un tableau VIDE — l'eau n'a jamais ete dessinee sur la mini-carte depuis
  // qu'elle existe, sans que rien ne casse ni ne le dise.
  (e.liquide ? Array.from(e.liquide) : []).forEach(function (k) {
    var b = k.split(','), x2 = +b[0], y2 = +b[1];
    if (!e.revele && !e.vu[y2 * C.w + x2]) return;
    g.fillRect(bord + x2 * pas, bord + y2 * pas, pas, pas);
  });
  // 3. LES PIEGES DECOUVERTS. On a paye pour les connaitre ; les oublier est une
  //    punition qu'on s'inflige deux fois.
  g.fillStyle = 'rgba(224,80,56,.95)';
  Object.keys(e.pieges || {}).forEach(function (k) {
    if ((e.pieges[k] || {}).vu !== 2) return;
    var b = k.split(',');
    g.fillRect(bord + +b[0] * pas, bord + +b[1] * pas, pas, pas);
  });
  /* 4. CE QUI TRAINE PAR TERRE, la carte en grand seulement : a deux pixels par case,
   *    une pastille d'objet mange sa case et ses voisines. C'est pourtant la moitie de
   *    la raison de regarder un plan — savoir s'il reste quelque chose derriere soi. */
  if (opt.plus) {
    g.fillStyle = 'rgba(255,209,102,.95)';
    Object.keys(e.sol || {}).forEach(function (k) {
      var b = k.split(',');
      if (!e.revele && !e.vu[+b[1] * C.w + +b[0]]) return;
      g.fillRect(bord + +b[0] * pas + pas * 0.2, bord + +b[1] * pas + pas * 0.2,
        Math.max(1, pas * 0.6), Math.max(1, pas * 0.6));
    });
  }
  // 5. L'ESCALIER, en grand : c'est ce qu'on cherche.
  if (e.escalier && (e.revele || e.vu[e.escalier.y * C.w + e.escalier.x])) {
    g.fillStyle = '#fff4c4';
    g.fillRect(bord + e.escalier.x * pas - pas * 0.5, bord + e.escalier.y * pas - pas * 0.5,
      pas * 2, pas * 2);
  }
  // 6. LE CADRE DE LA VUE : sans lui on ne sait pas ou l'on regarde dans le plan.
  var vue = opt.cadre;
  if (vue && vue.clientWidth > 0) {
    var t = djTuileTaille(vue.clientWidth, vue.clientHeight, e.coupe);
    // le cadre suit la CAMERA, donc les deux heros — comme `djDessine`
    var js = djHeros(e);
    var j1 = js[0], j2 = js[1] || js[0];
    if (j1 && t > 0) {
      var cx = (j1.x + j2.x) / 2, cy = (j1.y + j2.y) / 2;
      var nx = vue.clientWidth / t, ny = vue.clientHeight / t;
      g.strokeStyle = 'rgba(255,255,255,.55)';
      g.lineWidth = 1;
      g.strokeRect(bord + (cx - nx / 2 + 0.5) * pas, bord + (cy - ny / 2 + 0.5) * pas,
        nx * pas, ny * pas);
    }
  }
  /* 7. LES ENNEMIS, la carte en grand seulement, et seulement la ou l'on VOIT : la
   *    mini-carte n'a pas la place, et un plan qui montre ce qu'on n'a pas vu n'est plus
   *    un plan, c'est un radar. */
  if (opt.plus) {
    g.fillStyle = 'rgba(224,67,58,.95)';
    ((e.acteurs) || []).forEach(function (a) {
      if (a.k !== 'ennemi' || a.pv <= 0) return;
      if (!e.vu[a.y * C.w + a.x]) return;
      g.fillRect(bord + a.x * pas - pas * 0.2, bord + a.y * pas - pas * 0.2,
        pas * 1.4, pas * 1.4);
    });
  }
  /* 8. L'EQUIPE, aux couleurs de ses anneaux : on se cherche a la couleur. Le JOUEUR 1
   *    EST DESSINE EN DERNIER — a trois pixels par case, deux pastilles de cases
   *    voisines se chevauchent, et celle du dessous devient introuvable. Celui qu'on
   *    cherche en premier doit etre celui qui gagne. Les pastilles montrent toute
   *    l'equipe, recrue comprise : c'est la seule facon de savoir ou elle a traine
   *    pendant qu'on avancait. */
  djEquipe(e).slice().reverse().forEach(function (a) {
    if (a.pv <= 0) return;
    g.fillStyle = djTeinte(a);
    var r = pas * 1.4;
    g.fillRect(bord + a.x * pas - (r - pas) / 2, bord + a.y * pas - (r - pas) / 2, r, r);
  });
  return pas;
}

/** COMBIEN DE PIXELS PAR CASE pour la carte en grand : ce que la boite permet, borne.
 *  En dessous de trois, on ne distingue plus un couloir d'une salle ; au-dessus de
 *  quatorze, une carte de 46 x 34 deborde de tous les cotes sur un iPad. */
function djCartePas(L, H, C) {
  if (!C) return 0;
  if (!(L > 0) || !(H > 0)) return 6;   // boite inconnue (le faux DOM du banc) : un pas moyen
  return Math.max(3, Math.min(14, Math.floor(Math.min((L - 14) / C.w, (H - 14) / C.h))));
}

var DJ_CARTE_LEG = [
  ['#fff4c4', 'escalier'], ['#7ec8ff', 'l’équipe'], ['#e0433a', 'ennemi vu'],
  ['#ffd166', 'objet'], ['#5ac8dc', 'eau'], ['#e05038', 'piège'],
];

function djMenuCarteRend() {
  var e = (typeof DJ !== 'undefined') ? DJ : null;
  var cv = $('#djCarteC');
  var boite = $('#djCarteP');
  if (!cv || !e || !e.carte) return;
  var pas = djCartePas(boite && boite.clientWidth, boite && boite.clientHeight, e.carte);
  djCarteDessine(cv, e, pas, { bord: 6, cadre: $('#djVue'), plus: true });
  var t = $('#djCarteT');
  if (t) {
    t.textContent = 'CARTE · ÉTAGE ' + (e.etage || 1)
      + (e.revele ? ' · RÉVÉLÉ' : '');
  }
  var l = $('#djCarteL');
  if (l && !l.children.length) {
    DJ_CARTE_LEG.forEach(function (d) {
      var s = document.createElement('span');
      var b = document.createElement('i');
      if (b.style) b.style.background = d[0];
      var n = document.createElement('span');
      n.textContent = d[1];
      s.append(b, n);
      l.appendChild(s);
    });
  }
}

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

/* ============== LE FILET DU BATTEMENT — UNE JAUGE, DEUX HORLOGES ================
 * En live, le tour part tout seul : cette jauge dit combien de temps il reste pour
 * choisir. C'est la seule chose de l'ecran qui bouge entre deux tours, et elle etait
 * dessinee deux fois. Le DESSIN est le meme ; ce qui differe, c'est l'HORLOGE — a l'arcade
 * elle est dans la page (`DJ.bat`, `djLiveDelai`), en ligne c'est celle du salon, qui
 * envoie le temps RESTANT a chaque bulletin. D'ou une accroche qui rend les trois choses
 * que le dessin demande, et rien de plus.
 */

/** Par defaut, pas de battement : un ecran qui n'en a pas ne montre pas de jauge. */
function djBattement() { return { on: false, part: 0, chaud: false }; }

function djBatRend() {
  var b = $('#djBat');
  if (!b || !b.classList) return;
  var d = djBattement() || {};
  b.classList.toggle('on', !!d.on);
  if (!d.on) return;
  // L'AMBRE DIT « on ralentit », pas « un ennemi est la » : un coup encaisse ralentit
  // aussi, et la jauge doit le montrer — sinon le battement double sans explication.
  b.classList.toggle('chaud', !!d.chaud);
  var i = b.children && b.children[0];
  if (i && i.style) i.style.width = Math.round(Math.max(0, Math.min(1, d.part)) * 100) + '%';
}

/* ============== LE BANDEAU DU HAUT — ECRIT UNE FOIS, LUI AUSSI ==================
 * La mini-carte, le jeton du troisieme de l'equipe, l'entete de l'etage et les quatre
 * dernieres lignes du journal. Rien de tout cela ne depend de l'ecran : c'etait deux
 * fonctions (`djRendHaut`, `djRendHautDuo`) pour le meme travail, et la seule difference
 * tenait a un mot — l'ami annonce en plus qu'un tour a saute, ce qui ne peut arriver que
 * sur un reseau. D'ou `djMotEtat`, dont le defaut est le cas local.
 */

/** Le mot du bandeau : ce qui n'est ni l'etage ni le journal. Par defaut, l'ecran separe. */
function djMotEtat() {
  return (typeof DJ !== 'undefined' && DJ && DJ.coupe) ? 'écran séparé' : '';
}

function djHautRend() {
  // LA MINI-CARTE SE REFAIT ICI et non dans la boucle de dessin : elle ne change qu'au
  // tour, la vue change soixante fois par seconde.
  if (typeof DJ === 'undefined' || !DJ) return;
  djMiniRend(DJ);
  if (typeof djTrioRend === 'function') djTrioRend();
  var e = $('#djEtage');
  if (e) e.textContent = djEnteteTexte(DJ);
  var et = $('#djEtat');
  if (et) et.textContent = djMotEtat();
  var j = $('#djJournal');
  if (j) {
    j.textContent = '';
    (DJ.journal || []).slice(-4).forEach(function (l) {
      var d = document.createElement('div');
      d.className = l.c;
      d.textContent = l.t;
      j.appendChild(d);
    });
  }
}

/* ================== LA PLAQUE DU BAS — ECRITE UNE FOIS, POUR LES DEUX ECRANS ====
 *
 * La regle de la maison le dit depuis l'objectif 2 : « la plaque du bas n'est ecrite
 * qu'une fois, dans `donjon-rendu.js` ». Elle l'etait pourtant DEUX fois — `djRendBas` a
 * l'arcade, `duoEcran` chez l'ami — et les deux ont diverge trois fois de suite : la
 * version distante n'a eu ni la barre d'experience, ni les couleurs de la jauge de vie,
 * ni (jusqu'au 29 septembre 2026) le RANG de la plaque, cette mesure qui fait tomber
 * l'abrege de la stat et la mention de droite quand la fenetre se resserre. A chaque fois
 * le meme scenario : on corrige l'arcade, on oublie l'ami, et personne ne le voit avant
 * de jouer a deux.
 *
 * IL N'Y A QU'UNE CHOSE QUI DIFFERE VRAIMENT : le mot de droite, celui qui dit QUI tient
 * ce Pokemon — « stylet », « clavier · ZQSD · 1-4 », « IA » a l'arcade ; « toi », « en
 * face » en ligne. C'est un seul mot, et c'est exactement la nature de la difference entre
 * les deux ecrans : les ENTREES du deuxieme joueur. D'ou une accroche, `djMotPlaque`, a
 * cote de `djTenuParIA` et `djPoseChoix` — les seules autres.
 */

/** Par defaut, le mot de droite ne dit que l'etat : chaque ecran nomme ses commandes. */
function djMotPlaque(n, a) {
  return { mot: '', pret: !!(a && a.pv > 0 && a.choix), ia: false };
}

/**
 * QUEL HEROS MONTRE LE PANNEAU `n` ? Par defaut le sien : le panneau 1 montre le joueur
 * 1, le 2 le joueur 2. C'est vrai partout sauf a la TROISIEME PLACE, ou le deuxieme
 * panneau montre GOINFREX — celui qu'on y joue. Sans cette indirection, le renfort
 * regardait les quatre attaques du joueur 2 : il voyait un repertoire qu'il ne pouvait
 * pas lancer, et pas le sien.
 *
 * C'est une accroche, comme `djTenuParIA` et `djPoseChoix` : `duo-client.js` la redefinit
 * quand il tient la place 3, et partout ailleurs elle ne fait rien. Tout ce qui part d'un
 * NUMERO DE PANNEAU doit passer par elle — la plaque, le sac, le rangement des attaques —
 * sinon l'un des trois ouvrirait le Pokemon d'a cote.
 */
function djPlaqueQui(n) { return n; }

function djPlaqueRend() {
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
    var a = (typeof djJoueur === 'function') ? djJoueur(djPlaqueQui(n)) : null;
    var pan = $('#djP' + n);
    if (pan && pan.classList) pan.classList.toggle('ko', !a || a.pv <= 0);
    var nom = $('#djN' + n);
    if (nom) nom.textContent = a ? a.nom : '—';
    var niv = $('#djL' + n);
    if (niv) niv.textContent = a ? 'Niv.' + a.niveau : '';
    // L'EXPERIENCE. Elle a manque un an chez l'ami : la barre restait vide de la premiere
    // a la derniere minute, et le passage de niveau ne se lisait que dans une ligne de
    // journal qui defile. « Le level up ne marche pas » se disait comme ca.
    var xp = $('#djXp' + n);
    if (xp && a && xp.children && xp.children[0]) {
      xp.children[0].style.width =
        Math.round(100 * Math.min(1, (a.xp || 0) / djSeuil(a.niveau))) + '%';
    }
    // CE QU'IL TIENT, SON STATUT, SES CRANS : trois pastilles a cote du portrait, et
    // trois fonctions de ce fichier — elles etaient deja partagees, ce sont elles qui ont
    // montre la voie.
    if (typeof djTenuRend === 'function') djTenuRend(n, a);
    if (typeof djStatutRend === 'function') djStatutRend(n, a);
    if (typeof djCransRend === 'function') djCransRend(n, a);
    var im = $('#djIm' + n);
    // LA COULEUR ENTRE DANS LA CLE : sans elle, un chromatique qui evolue vers une espece
    // deja vue en ordinaire garderait la planche ordinaire.
    var cleIm = String(a && a.num) + '/' + ((a && a.forme) || '') + (a && a.shiny ? '/s' : '');
    if (im && a && im.getAttribute('data-num') !== cleIm) {
      im.setAttribute('data-num', cleIm);
      im.setAttribute('src', djPortrait(a.num, a.forme, a.shiny));
    }
    // L'ANNEAU DU PORTRAIT PORTE LE TYPE. Un cadre bleu nuit identique pour tout le monde
    // ne disait rien ; la couleur du premier type se reconnait avant le nom.
    if (im && im.style && a) im.style.borderColor = djCouleurType((a.types || [])[0]);
    var pv = $('#djPv' + n);
    if (pv && a) {
      var part = a.pv / (a.pvMax || 1);
      if (pv.classList) {
        pv.classList.toggle('moyen', part <= 0.5 && part > 0.2);
        pv.classList.toggle('bas', part <= 0.2);
      }
      if (pv.children && pv.children[0]) {
        pv.children[0].style.width = Math.round(Math.max(0, Math.min(1, part)) * 100) + '%';
      }
    }
    var pvn = $('#djPvn' + n);
    if (pvn) pvn.textContent = a ? a.pv + '/' + a.pvMax : '';
    /* LE MOT DE DROITE dit ce qui compte MAINTENANT : l'etat du Pokemon quand il y en a un
     * a dire (K.O., il dort, il a joue), et sinon QUI le tient — la seule chose que les
     * deux ecrans ne disent pas pareil, puisque c'est la que passent les entrees. */
    var c = $('#djC' + n);
    if (c) {
      var d = djMotPlaque(n, a, rang) || {};
      c.textContent = !a ? (d.mot || '')
        : a.pv <= 0 ? 'K.O.'
          : a.dort > 0 ? 'dort'
            : (d.pret ? 'PRÊT' : (d.mot || ''));
      if (c.classList) {
        c.classList.toggle('pret', !!d.pret);
        c.classList.toggle('ia', !!d.ia);
      }
    }
    if (pan && pan.classList) pan.classList.toggle('pret', !!(a && a.choix));
    djAttaquesRend(n, a);
  });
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


/* =========================================== LES SEPT GESTES D'UNE ATTAQUE ===
 * Le jeu n'avait qu'UN effet pour ses 262 attaques : un anneau qui s'ouvre et six
 * eclats a la couleur du type. Charge, Lance-Flammes et Seisme se jouaient donc de la
 * meme facon, et seule la ligne de journal — qui defile — disait ce qui venait de
 * frapper. Sept gestes maintenant, choisis par la PORTEE de l'attaque (`djGesteLance`
 * et `djGesteImpact`, dans `donjon-regles.js` : c'est la que se lit le pourquoi).
 *
 * Tout tient dans `e.coups`, la liste qui existait deja et qui voyage deja jusqu'a
 * l'ecran de l'ami. Un coup porte sa case (`x`,`y`), sa couleur, son instant, et
 * desormais son geste (`g`), la case d'ou il part (`sx`,`sy`) et deux drapeaux
 * (`crit`, `bas`, `zig`). Rien d'autre n'a bouge.
 *
 * DEUX REGLES QUI NE SE DEVINENT PAS :
 *   — un `g.save()` / `g.restore()` encadre CHAQUE geste. Ils posent tous `globalAlpha`,
 *     `lineCap`, des rotations ; une seule valeur oubliee repeint la moitie de l'etage
 *     en translucide, et on cherche le defaut dans le decor ;
 *   — `k.t0` peut etre DANS LE FUTUR. Les coups d'un meme tour sont echelonnes, et
 *     l'impact d'une onde de salle attend que l'onde lui arrive dessus : un age negatif
 *     n'est pas une erreur, c'est un coup qui n'a pas encore commence.
 */
function djGesteRend(g, k, ox, oy, t) {
  var age = Date.now() - k.t0;
  if (age < 0) return;
  var vie = k.g === DJ_G_ONDE ? DJ_ONDE_PORTEE * DJ_ONDE_PAS
    : (k.g === DJ_G_CONE || k.g === DJ_G_RAYON) ? DJ_ELAN * 0.8 : DJ_ELAN;
  if (age > vie) return;
  var p = age / vie;
  var cx = ox + k.x * t + t / 2, cy = oy + k.y * t + t * 0.1;
  var sx = ox + (k.sx === undefined ? k.x : k.sx) * t + t / 2;
  var sy = oy + (k.sy === undefined ? k.y : k.sy) * t + t * 0.1;
  g.save();
  if (k.g === DJ_G_GRIFFE) djGriffeRend(g, k, cx, cy, sx, sy, t, p);
  else if (k.g === DJ_G_SOL) djSolRend(g, k, cx, cy, t, p);
  else if (k.g === DJ_G_CONE) djConeRend(g, k, cx, cy, sx, sy, t, p);
  else if (k.g === DJ_G_RAYON) djRayonRend(g, k, cx, cy, sx, sy, t, p);
  else if (k.g === DJ_G_ONDE) djOndeRend(g, k, cx, cy, t, age);
  else if (k.g === DJ_G_SPIRALE) djSpiraleRend(g, k, cx, cy, t, p);
  else djEclatRend(g, k, cx, cy, t, p);
  // LE CRITIQUE SE POSE PAR-DESSUS N'IMPORTE LEQUEL : ce n'est pas un huitieme geste,
  // c'est la meme attaque en plus fort.
  if (k.crit) djCritRend(g, cx, cy, t, p);
  g.restore();
  g.globalAlpha = 1;
}

/** L'ECLAT — l'effet d'avant, et toujours le defaut : un anneau qui s'ouvre et six
 *  eclats. Il va a tout ce qui n'est ni un coup de patte, ni un coup lourd, ni un
 *  cran de stat — les coups speciaux a distance, pour l'essentiel. */
function djEclatRend(g, k, cx, cy, t, p) {
  g.globalAlpha = (1 - p) * 0.9;
  g.strokeStyle = k.col;
  g.lineWidth = Math.max(2, t * 0.1 * (1 - p));
  g.beginPath(); g.arc(cx, cy, t * (0.12 + p * 0.5), 0, 6.3); g.stroke();
  g.fillStyle = k.col;
  for (var i = 0; i < 6; i++) {
    var a2 = k.a + i * 1.047, d2 = t * (0.1 + p * 0.62);
    g.beginPath();
    g.arc(cx + Math.cos(a2) * d2, cy + Math.sin(a2) * d2, Math.max(1, t * 0.07 * (1 - p)), 0, 6.3);
    g.fill();
  }
}

/** LA GRIFFURE — les coups physiques au contact. Trois balafres qui s'ouvrent l'une
 *  apres l'autre (40 ms d'ecart) en travers de l'axe du coup : un anneau concentrique
 *  se lit comme une explosion, une patte ne fait pas d'explosion. Chaque balafre est
 *  doublee d'un trait LARGE a la couleur du type dessous — sur le corps clair d'un
 *  Pokemon, un trait blanc seul disparait. */
function djGriffeRend(g, k, cx, cy, sx, sy, t, p) {
  var ang = (Math.abs(cx - sx) + Math.abs(cy - sy) < 0.5) ? 0 : Math.atan2(cy - sy, cx - sx);
  g.lineCap = 'round';
  // LES TROIS BALAFRES SE DECALENT PERPENDICULAIREMENT A ELLES-MEMES. Decalees le long
  // de l'axe du coup, elles se superposaient en une seule barre : une griffe a trois
  // doigts, pas un trait epais.
  var trav = ang - 1.05 + Math.PI / 2;
  for (var i = 0; i < 3; i++) {
    var q = (p - i * 0.12) / 0.55;
    if (q <= 0 || q >= 1) continue;
    var tire = Math.min(1, q * 2.4), dec = (i - 1) * t * 0.26;
    g.save();
    g.translate(cx + Math.cos(trav) * dec, cy - t * 0.06 + Math.sin(trav) * dec);
    g.rotate(ang - 1.05);
    for (var pass = 0; pass < 2; pass++) {
      g.globalAlpha = (1 - q) * (pass ? 0.95 : 0.5);
      g.strokeStyle = pass ? (i === 1 ? '#fff' : '#e7eef7') : k.col;
      g.lineWidth = Math.max(2, t * (pass ? 0.13 : 0.24) * (1 - q * 0.45));
      g.beginPath();
      g.moveTo(-t * 0.58, t * 0.4);
      g.quadraticCurveTo(-t * 0.14, 0, -t * 0.58 + t * 1.16 * tire, t * 0.4 - t * 0.8 * tire);
      g.stroke();
    }
    g.restore();
  }
}

/** L'ONDE AU SOL — Roche, Sol, Acier. Deux anneaux ECRASES poses a hauteur de l'ombre
 *  (la meme ellipse que celle qui marque la case), et des eclats qui sautent et
 *  retombent. Un coup lourd qui s'affiche en l'air ne pese rien. */
function djSolRend(g, k, cx, cy, t, p) {
  var sol = cy + t * 0.3;
  g.strokeStyle = k.col;
  for (var n = 0; n < 2; n++) {
    var q = p - n * 0.2;
    if (q <= 0) continue;
    g.globalAlpha = (1 - p) * (n ? 0.35 : 0.85);
    g.lineWidth = Math.max(1.5, t * (n ? 0.07 : 0.13) * (1 - p));
    var r = t * (0.16 + djAdouci(q) * (n ? 0.8 : 0.95));
    g.beginPath(); g.ellipse(cx, sol, r, r * 0.42, 0, 0, 6.3); g.stroke();
  }
  g.fillStyle = k.col;
  for (var i = 0; i < 8; i++) {
    var a2 = k.a + i * 0.785, d2 = t * (0.2 + p * 0.8) * (0.6 + ((i * 7) % 5) * 0.14);
    var h = Math.sin(Math.min(1, p * 1.25) * Math.PI) * t * (0.3 + ((i * 3) % 4) * 0.12);
    g.globalAlpha = 1 - p * 0.8;
    g.save();
    g.translate(cx + Math.cos(a2) * d2, sol + Math.sin(a2) * d2 * 0.42 - h);
    g.rotate(p * 7 + i);
    var s = Math.max(1.5, t * 0.08 * (1 - p * 0.4));
    g.fillRect(-s / 2, -s / 2, s, s);
    g.restore();
  }
}

/** LE SOUFFLE EN CONE — Feu, Glace, Poison, et toutes les attaques de flancs. Il
 *  s'ouvre du lanceur jusqu'a la cible la plus loin, et c'est le seul geste qui montre
 *  la PORTEE pendant qu'il frappe : on voit ce que le coup a balaye, y compris le
 *  coequipier qui etait dedans. */
function djConeRend(g, k, cx, cy, sx, sy, t, p) {
  var dx = cx - sx, dy = cy - sy;
  var dist = Math.max(t * 0.6, Math.sqrt(dx * dx + dy * dy));
  var ang = Math.atan2(dy, dx);
  var port = dist * 1.12 * djAdouci(Math.min(1, p * 1.35));
  g.translate(sx, sy); g.rotate(ang);
  var gr = g.createLinearGradient(0, 0, port, 0);
  gr.addColorStop(0, 'rgba(255,245,220,.8)');
  gr.addColorStop(0.5, k.col);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.globalAlpha = 0.34 * (1 - p * 0.5);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(port, -port * 0.36);
  g.quadraticCurveTo(port * 1.08, 0, port, port * 0.36);
  g.closePath(); g.fill();
  // ET DES BRAISES DEDANS : un cone plein est une tache, un cone qui grouille est un
  // souffle. Elles sont semees par une suite fixe — un tirage par image les ferait
  // scintiller au hasard au lieu de deriver.
  for (var i = 0; i < 20; i++) {
    var u = ((i * 37) % 19) / 19, v = (((i * 23) % 17) / 17 - 0.5) * 2;
    var av = p * 1.45 - u * 0.5;
    if (av <= 0) continue;
    var d = Math.min(port, dist * 1.12 * Math.min(1, av));
    var s = Math.max(1, t * (0.09 + ((i * 11) % 7) * 0.012) * (1 - Math.min(1, av) * 0.55));
    g.globalAlpha = Math.max(0, 0.85 - Math.min(1, av) * 0.8);
    g.fillStyle = ((i * 13) % 7) > 4 ? '#fff3d0' : k.col;
    g.beginPath(); g.arc(d, v * d * 0.33 - av * t * 0.2, s, 0, 6.3); g.fill();
  }
}

/** LE RAYON — les portees droites (dix cases, deux cases). Trois temps au lieu d'un
 *  trait qui glisse : la CHARGE devant le lanceur, la DECHARGE d'un seul tenant, puis
 *  le retrait. Un coeur clair dans un halo large a la couleur du type ; et il part en
 *  ZIGZAG quand le type est Electrik, recalcule trois fois par seconde — un eclair
 *  droit n'est pas un eclair. */
function djRayonRend(g, k, cx, cy, sx, sy, t, p) {
  var dx = cx - sx, dy = cy - sy;
  var ang = Math.atan2(dy, dx);
  var bx = sx + Math.cos(ang) * t * 0.34, by = sy + Math.sin(ang) * t * 0.34;
  if (p < 0.26) {                                  // 1. LA CHARGE
    var q = p / 0.26;
    g.fillStyle = k.col; g.globalAlpha = 0.3 + q * 0.6;
    g.beginPath(); g.arc(bx, by, t * (0.06 + q * 0.16), 0, 6.3); g.fill();
    g.strokeStyle = k.col; g.lineWidth = Math.max(1.5, t * 0.04);
    for (var n = 0; n < 3; n++) {
      g.globalAlpha = (1 - q) * 0.5;
      g.beginPath(); g.arc(bx, by, t * (0.5 - q * 0.3) + n * t * 0.13, 0, 6.3); g.stroke();
    }
    return;
  }
  var q2 = (p - 0.26) / 0.74;
  var vif = p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.45);
  var seg = k.zig ? 7 : 1, bruit = k.zig ? Math.floor(Date.now() / 90) : 0;
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (var pass = 0; pass < 2; pass++) {           // 2. LE HALO, PUIS LE COEUR
    g.strokeStyle = pass ? '#fffbe8' : k.col;
    g.lineWidth = pass ? Math.max(1.5, t * 0.07 * vif) : Math.max(3, t * 0.3 * vif);
    g.globalAlpha = pass ? vif : vif * 0.42;
    g.beginPath(); g.moveTo(bx, by);
    for (var s2 = 1; s2 <= seg; s2++) {
      var u2 = s2 / seg;
      var ec = (s2 === seg) ? 0 : (djBruit(s2 + bruit) - 0.5) * t * 0.42;
      g.lineTo(bx + (cx - bx) * u2 - Math.sin(ang) * ec, by + (cy - by) * u2 + Math.cos(ang) * ec);
    }
    g.stroke();
  }
  g.globalAlpha = vif * 0.8;                       // 3. L'ECLAT SUR LA CIBLE
  g.fillStyle = '#fffbe8';
  g.beginPath(); g.arc(cx, cy, t * (0.14 + q2 * 0.28), 0, 6.3); g.fill();
}

/** L'ONDE DE ZONE — Seisme, Vibrobscur, et tout ce qui prend la salle ou les huit
 *  cases. Elle BALAIE : un anneau ecrase qui court depuis le lanceur, et chaque cible
 *  s'allume quand il lui arrive dessus (c'est `djImpactQuand` qui echelonne les
 *  impacts, a la meme vitesse). Huit impacts allumes ensemble ne disent pas d'ou ils
 *  viennent — c'etait tout le defaut. */
function djOndeRend(g, k, cx, cy, t, age) {
  var cases = age / DJ_ONDE_PAS, p = cases / DJ_ONDE_PORTEE;
  var r = cases * t;
  g.strokeStyle = k.col;
  g.globalAlpha = (1 - p) * 0.9;
  g.lineWidth = Math.max(2, t * 0.16 * (1 - p));
  g.beginPath(); g.ellipse(cx, cy + t * 0.2, r, r * 0.5, 0, 0, 6.3); g.stroke();
  g.globalAlpha = (1 - p) * 0.1;
  g.fillStyle = k.col;
  g.beginPath(); g.ellipse(cx, cy + t * 0.2, r, r * 0.5, 0, 0, 6.3); g.fill();
}

/** LA SPIRALE — les attaques de statut, et elles seules. Trois anneaux qui MONTENT
 *  autour de la cible quand un cran monte, qui DESCENDENT quand il baisse, a la couleur
 *  du cran (l'or et le rouge pale des fleches qui partent juste apres). Aucun impact,
 *  aucun clignotement : une Danse-Lames n'est pas un coup encaisse — et avant ce geste,
 *  c'etait un tour ou il ne se passait rien a l'ecran. */
function djSpiraleRend(g, k, cx, cy, t, p) {
  var bas = k.bas ? 1 : 0;
  for (var i = 0; i < 3; i++) {
    var q = (p + i * 0.34) % 1;
    var m = bas ? 1 - q : q;                       // le sens de la montee
    var y = cy + t * 0.26 - m * t;
    var r = t * (0.2 + m * 0.22);
    g.globalAlpha = Math.sin(q * Math.PI) * 0.9;
    g.strokeStyle = k.col;
    g.lineWidth = Math.max(2, t * 0.09 * (1 - q * 0.4));
    g.beginPath(); g.ellipse(cx, y, r, r * 0.36, 0, 0, 6.3); g.stroke();
  }
  g.fillStyle = k.col;
  for (var j = 0; j < 7; j++) {
    var qq = (p * 1.3 + djBruit(j + 40)) % 1;
    var mm = bas ? 1 - qq : qq;
    g.globalAlpha = Math.sin(qq * Math.PI) * 0.8;
    var a2 = djBruit(j) * 6.28 + qq * 3;
    g.beginPath();
    g.arc(cx + Math.cos(a2) * t * 0.34, cy + t * 0.24 - mm * t * 1.05,
      Math.max(1, t * 0.05), 0, 6.3);
    g.fill();
  }
}

/** LE CRITIQUE — par-dessus le geste, quel qu'il soit. Un eclair blanc tres court sur
 *  la case, puis neuf fractures droites qui filent et s'eteignent. Le critique ne se
 *  voyait qu'a la COULEUR du nombre, et deux ors voisins (le sien, celui du « super
 *  efficace ») ne se distinguent pas au-dessus d'une tete de quarante pixels. */
function djCritRend(g, cx, cy, t, p) {
  if (p < 0.2) {
    var fl = g.createRadialGradient(cx, cy, 0, cx, cy, t * 1.6);
    fl.addColorStop(0, 'rgba(255,255,255,.85)');
    fl.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalAlpha = 1 - p / 0.2;
    g.fillStyle = fl;
    g.beginPath(); g.arc(cx, cy, t * 1.6, 0, 6.3); g.fill();
  }
  // LES FRACTURES S'ETEIGNENT VITE — plus vite que le geste qu'elles doublent. Tenues
  // jusqu'au bout, elles trainaient en longs traits pales en travers de trois cases, et
  // on les prenait pour un defaut de rendu.
  g.globalAlpha = Math.pow(Math.max(0, 1 - p), 1.8) * 0.9;
  g.strokeStyle = '#fff'; g.lineCap = 'round';
  for (var i = 0; i < 9; i++) {
    var a2 = djBruit(i + 3) * 6.28;
    var d0 = t * (0.2 + p * 0.5), d1 = t * (0.4 + djAdouci(p) * 1.3) * (0.5 + djBruit(i + 5));
    g.lineWidth = Math.max(1, t * 0.07 * (1 - p));
    g.beginPath();
    g.moveTo(cx + Math.cos(a2) * d0, cy + Math.sin(a2) * d0);
    g.lineTo(cx + Math.cos(a2) * d1, cy + Math.sin(a2) * d1);
    g.stroke();
  }
}

/** UN HASARD QUI NE BOUGE PAS. Les eclats et les fractures doivent etre DISPERSES mais
 *  STABLES d'une image a l'autre : `Math.random()` les ferait sautiller soixante fois
 *  par seconde, ce qui se lit comme un grésillement et non comme un eclat qui vole. */
function djBruit(i) {
  var v = Math.sin(i * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

/* ========================================================= LES BIOMES ===
 * Un biome n'est pas une teinte posee sur la meme pierre : c'est une ROCHE, un SOL, un
 * LIQUIDE et une LUMIERE qui vont ensemble. Trois familles, et l'etage decide.
 *
 * Le point qui fait tout tenir : le liquide du volcan EST UNE SOURCE DE LUMIERE. Il
 * entre dans la couche d'eclairage comme une torche, au lieu d'etre une image chaude
 * posee sur un sol froid — c'est la difference entre un decor et une texture.
 */
var DJ_BIOMES = {
  /* LA FORET NE SE FAIT PAS AVEC UNE PALETTE VERTE. Une grotte repeinte en vert reste
   * une grotte : des blocs de pierre, un noir d'encre perce de torches, de la poussiere.
   * Ici TOUT change de nature — le mur est du FEUILLAGE (des masses rondes, pas des
   * blocs), le sol est de l'HERBE (des brins, de la terre, des fleurs), et la lumiere
   * tombe DU CIEL par les trouees de la canopee au lieu de venir de torches. D'ou le
   * champ `style` : deux familles de tuiles, pas une teinte de plus. */
  foret: {
    nom: 'Forêt', style: 'foret',
    /* IL FAIT JOUR DANS UNE FORET, et c'est tout le sujet. La palette d'ici etait celle
     * d'une grotte repeinte en vert : un sol a 52 de rouge, une masse de feuillage a 17,
     * un fond presque noir et une vignette a 0,55 qui ecrasait les coins. On la remonte
     * franchement — le sol et la face eclairee prennent une trentaine de points, et
     * surtout du JAUNE : une feuille au soleil tire vers l'or, pas vers le sapin. */
    sol: [66, 126, 52], terre: [104, 78, 46], mur: [22, 58, 32], face: [92, 152, 62],
    /* L'EAU SE VOIT AU TRAVERS. Elle etait peinte en aplat opaque : une dalle turquoise
     * posee sur le sol, ou rien ne disait qu'il y avait un fond. On peint donc d'abord
     * le FOND (`fondEau` : du sable, des galets) et l'eau par-dessus, en transparence —
     * franche au bord, plus dense au milieu. C'est ca, une eau claire. */
    eau: [38, 158, 176], eauClair: [176, 240, 238], ecume: 'rgba(236,255,252,.8)',
    fondEau: [126, 110, 72],
    // `lueur` est le halo chaud pose SUR les heros. A 0,22 il delavait tout le sous-bois
    // du milieu de la salle : dehors on n'a pas de torche, la lumiere vient du ciel.
    lueur: 'rgba(255,248,200,.09)', eclat: 'rgba(240,255,210,.09)',
    // `nuit` : ce qu'il reste d'une case DEJA VUE mais hors de portee. A 0,34 — la
    // valeur des souterrains — la foret redevenait une grotte des qu'on s'eloignait de
    // trois cases. Dehors, ce qu'on quitte reste au jour. A 0,80 la marche d'une case a
    // l'autre devient invisible, et l'assombrissement revient au VOILE, qui est radial.
    ambiance: 'rgba(12,26,16,.18)', nuit: 0.80, torche: 'rgba(255,246,190,.22)',
    fond: '#16291c',
    // LA VIGNETTE EST UN REGLAGE DE BIOME. A 0,55 — la valeur des souterrains — les
    // quatre coins d'une clairiere tombaient dans le noir. Sous les arbres, la lumiere
    // vient de partout a la fois : on la laisse a un tiers.
    vignette: 0.34,
    voile: [[0, 'rgba(196,228,124,.20)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(40,74,32,.16)']],
    // LES RAYONS : c'est ce qui dit « dehors » avant meme qu'on regarde le sol.
    rayons: true,
  },
  grotte: {
    nom: 'Grotte', sol: [58, 72, 94], mur: [24, 31, 44], face: [70, 84, 110],
    eau: [56, 156, 188], eauClair: [176, 226, 244], ecume: 'rgba(206,242,255,.72)',
    fondEau: [96, 104, 120],
    lueur: 'rgba(120,180,255,.10)', eclat: 'rgba(255,255,255,.05)',
    ambiance: 'rgba(5,8,16,.52)', torche: 'rgba(255,164,72,.42)', fond: '#070a11',
    voile: [[0, 'rgba(40,70,120,.20)'], [0.6, 'rgba(0,0,0,0)'], [1, 'rgba(120,60,20,.14)']],
  },
  lac: {
    nom: 'Lac souterrain', sol: [66, 88, 96], mur: [26, 38, 44], face: [76, 104, 114],
    eau: [52, 166, 196], eauClair: [190, 240, 252], ecume: 'rgba(222,250,255,.78)',
    fondEau: [104, 118, 132],
    lueur: 'rgba(110,210,235,.14)', eclat: 'rgba(200,255,255,.06)',
    ambiance: 'rgba(4,12,18,.50)', torche: 'rgba(120,220,240,.34)', fond: '#04101a',
    voile: [[0, 'rgba(20,70,110,.24)'], [0.6, 'rgba(0,0,0,0)'], [1, 'rgba(60,140,160,.14)']],
  },
  volcan: {
    nom: 'Cheminée', sol: [56, 44, 44], mur: [30, 21, 22], face: [78, 56, 52],
    // LA LAVE NE SE VOIT PAS AU TRAVERS : son « fond » est sa propre braise.
    eau: [148, 38, 10], eauClair: [255, 200, 76], ecume: 'rgba(60,24,16,.85)',
    fondEau: [88, 18, 6], opaque: true,
    lueur: 'rgba(255,120,40,.16)', eclat: 'rgba(255,200,140,.06)',
    ambiance: 'rgba(14,5,4,.54)', torche: 'rgba(255,120,40,.50)', fond: '#140806',
    voile: [[0, 'rgba(90,30,10,.22)'], [0.55, 'rgba(0,0,0,0)'], [1, 'rgba(255,110,30,.14)']],
  },

  /* ================================ LES SIX QU'ON A AJOUTES (objectif 41) ======
   * Quatre biomes ne suffisaient pas : la grotte ramassait 432 especes sur 1 139 —
   * Electrik et Psy compris — et trois descentes sur quatre se ressemblaient. Dix
   * maintenant, chacun pris dans un vrai donjon des jeux.
   *
   * LA REGLE QUI DECIDE DE TOUT, et elle est deja ecrite plus haut a propos de la
   * foret : une grotte repeinte n'est pas un biome. Quatre des six changent donc de
   * FAMILLE de tuiles (`style`) et pas seulement de teinte — `ruines` a des joints,
   * `centrale` de la tole rivetee, `neige` un sol qui accroche la lumiere, `pilier` n'a
   * PAS DE ROCHE DU TOUT : ses murs sont le vide. Les deux autres — marais et prairie —
   * sont des exterieurs herbus : la famille `foret` est deja la bonne, ils n'ont besoin
   * que de leur palette. */

  /* RUINES — Ruines d'Alpha, Tour Pokemon de Lavanville. Spectre et Psy : de la pierre
   * TAILLEE (des joints, pas des blocs bruts), et surtout une lumiere qui n'est pas du
   * feu — les torches des ruines brulent en vert pale, comme les feux follets de la
   * Tour. C'est ce detail-la qui fait qu'on ne les confond pas avec la grotte. */
  ruines: {
    nom: 'Ruines', style: 'ruines',
    sol: [76, 70, 88], mur: [32, 27, 44], face: [98, 90, 116],
    eau: [62, 72, 118], eauClair: [152, 168, 214], ecume: 'rgba(196,196,255,.62)',
    fondEau: [70, 66, 92],
    lueur: 'rgba(176,150,255,.12)', eclat: 'rgba(224,214,255,.06)',
    ambiance: 'rgba(8,6,16,.54)', torche: 'rgba(150,255,208,.36)', fond: '#0a0812',
    voile: [[0, 'rgba(90,60,150,.22)'], [0.6, 'rgba(0,0,0,0)'], [1, 'rgba(60,140,110,.13)']],
  },

  /* CENTRALE — Centrale Abandonnee, Nouvelle Chrysacier. Electrik et Acier : de la tole,
   * des joints de panneaux, des rivets, et une lumiere FROIDE de neon au lieu d'une
   * flamme. Le liquide est un fluide de refroidissement, pas de l'eau de source. */
  centrale: {
    nom: 'Centrale', style: 'centrale',
    sol: [72, 80, 90], mur: [30, 36, 45], face: [100, 110, 124],
    eau: [44, 146, 154], eauClair: [168, 240, 232], ecume: 'rgba(200,255,250,.70)',
    fondEau: [72, 84, 92],
    lueur: 'rgba(140,200,255,.13)', eclat: 'rgba(210,240,255,.07)',
    ambiance: 'rgba(6,10,16,.50)', torche: 'rgba(190,230,255,.40)', fond: '#080c12',
    voile: [[0, 'rgba(40,90,140,.20)'], [0.6, 'rgba(0,0,0,0)'], [1, 'rgba(200,220,255,.10)']],
  },

  /* PILIER CELESTE — Pilier Celeste, Tour Dragospire. Dragon et Vol, et le plus gros
   * morceau des six : ce qui remplace la roche n'est pas une autre roche, c'est LE VIDE.
   * On monte sur une plate-forme de pierre pale au milieu du ciel — d'ou `fond` qui est
   * un bleu de jour et non un noir de souterrain, et `sansLiquide` : il n'y a pas de
   * mare a mille metres, ce qui fait tomber, c'est le bord. */
  pilier: {
    nom: 'Pilier céleste', style: 'pilier', ciel: true, sansLiquide: true,
    sol: [126, 130, 146], terre: [96, 98, 116], mur: [58, 64, 88], face: [156, 160, 180],
    eau: [96, 150, 210], eauClair: [200, 232, 255], ecume: 'rgba(255,255,255,.7)',
    fondEau: [110, 120, 150],
    lueur: 'rgba(255,248,214,.10)', eclat: 'rgba(255,255,255,.08)',
    ambiance: 'rgba(24,38,66,.16)', nuit: 0.78, torche: 'rgba(255,246,206,.20)',
    fond: '#3f6598', vignette: 0.30,
    voile: [[0, 'rgba(206,228,255,.22)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(70,110,170,.16)']],
    rayons: true,
  },

  /* MARAIS — Marais de Vastaquatre, Parc Safari. Poison : dehors, donc la famille de la
   * foret, mais une foret qui a mal tourne. L'eau y est OPAQUE comme la lave : on ne
   * voit pas le fond d'une vasiere, et c'est la seule chose qui distingue la boue d'une
   * mare verte. */
  marais: {
    nom: 'Marais', style: 'foret', ciel: true,
    sol: [74, 90, 54], terre: [72, 64, 42], mur: [30, 46, 30], face: [88, 106, 58],
    eau: [78, 96, 48], eauClair: [146, 164, 92], ecume: 'rgba(190,200,140,.55)',
    fondEau: [58, 62, 36], opaque: true,
    lueur: 'rgba(186,220,120,.10)', eclat: 'rgba(210,230,150,.06)',
    ambiance: 'rgba(16,22,10,.32)', nuit: 0.62, torche: 'rgba(196,224,140,.18)',
    fond: '#141c10', vignette: 0.42,
    voile: [[0, 'rgba(150,180,90,.18)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(40,52,24,.22)']],
    rayons: true,
  },

  /* PRAIRIE — la Route 1, les plaines de Sinnoh. C'est le donjon le plus CLAIR des dix,
   * et c'est voulu : il accueille le Normal et tout ce qui ne rentre nulle part, donc
   * les especes les plus banales du dex. Ce qu'on lui donne, c'est le plein jour. */
  /* LE BOURG — et c'est le seul « biome » qui ne soit pas un donjon. De l'HERBE sous les
   * pieds (on est dehors, en plein jour) et de la PIERRE autour (ce sont des maisons) :
   * c'est tout l'objet de `murStyle`, qui n'existe que pour lui. Avec le style de la
   * prairie seul, les quatre boutiques rendaient en masses de feuillage et le village
   * ressemblait a un bosquet — on ne voyait pas qu'on entrait quelque part.
   *
   * ET IL FAIT GRAND JOUR : `nuit` a 1, pas de torches, pas de vignette. Une place de
   * village eclairee a la torche redevient un donjon, ce qui est exactement ce qu'on ne
   * veut pas entre deux descentes. */
  bourg: {
    nom: 'Bourg', style: 'foret', murStyle: 'pierre', ciel: true,
    sol: [112, 176, 80], terre: [138, 106, 62], mur: [128, 112, 92], face: [206, 190, 162],
    eau: [62, 176, 208], eauClair: [200, 246, 252], ecume: 'rgba(240,255,255,.84)',
    fondEau: [142, 130, 90],
    lueur: 'rgba(255,252,214,.10)', eclat: 'rgba(255,255,226,.10)',
    ambiance: 'rgba(18,30,16,.06)', nuit: 1, torche: 'rgba(255,250,200,.10)',
    fond: '#23401f', vignette: 0.12,
    voile: [[0, 'rgba(224,244,160,.16)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(66,104,48,.10)']],
    rayons: true,
  },

  prairie: {
    nom: 'Prairie', style: 'foret', ciel: true,
    sol: [106, 168, 74], terre: [130, 100, 58], mur: [60, 110, 50], face: [138, 194, 90],
    eau: [58, 170, 200], eauClair: [196, 244, 252], ecume: 'rgba(240,255,255,.82)',
    fondEau: [136, 124, 84],
    lueur: 'rgba(255,252,210,.09)', eclat: 'rgba(255,255,220,.10)',
    ambiance: 'rgba(16,28,14,.12)', nuit: 0.86, torche: 'rgba(255,250,200,.22)',
    fond: '#1c3320', vignette: 0.26,
    voile: [[0, 'rgba(216,240,150,.20)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(58,96,44,.14)']],
    rayons: true,
  },

  /* CONGERE — Antre Glacial, Route Glacee, Mont Couronne. La Glace, et une famille de
   * tuiles a elle : un sol de NEIGE qui rend la lumiere au lieu de l'avaler, et de la
   * glace la ou les autres ont de la roche. Il y fait JOUR — une congere eclairee a la
   * torche redevient une grotte, ce qui est exactement le piege qu'on veut eviter. */
  congere: {
    nom: 'Congère', style: 'neige', ciel: true,
    sol: [208, 222, 236], terre: [168, 184, 203], mur: [124, 158, 192], face: [166, 194, 221],
    eau: [126, 196, 224], eauClair: [232, 250, 255], ecume: 'rgba(255,255,255,.86)',
    fondEau: [150, 184, 206],
    lueur: 'rgba(200,236,255,.12)', eclat: 'rgba(255,255,255,.14)',
    ambiance: 'rgba(22,34,50,.18)', nuit: 0.82, torche: 'rgba(214,242,255,.24)',
    fond: '#16222e', vignette: 0.30,
    voile: [[0, 'rgba(226,244,255,.24)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(96,136,180,.16)']],
    rayons: true,
  },
};

/**
 * Trois etages par biome, puis on reboucle : descendre doit CHANGER quelque chose. On
 * PART DE LA FORET — commencer au grand jour et s'enfoncer ensuite sous la pierre, puis
 * sous l'eau, puis dans le feu, raconte la descente. Commencer dans le noir ne raconte
 * rien.
 */
/**
 * UN DONJON, UN DECOR. Le biome changeait tous les TROIS ETAGES : une descente de cinq
 * en traversait deux, et on passait de la foret a la grotte au milieu sans que rien ne
 * l'explique. Un donjon doit avoir une identite — « la foret », « le lac » — qu'on
 * annonce et qu'on reconnait.
 *
 * Il suit donc le PALIER et non l'etage : le premier donjon est une foret, le deuxieme
 * une grotte, le troisieme un lac, le quatrieme un volcan, et la roue recommence. Le
 * joueur sait ce qui l'attend avant de descendre, et deux descentes de suite ne se
 * ressemblent pas.
 */
/* DIX DONJONS AVANT DE SE REPETER, et l'ordre RACONTE quelque chose : on part au grand
 * jour dans les herbes, on s'enfonce sous la pierre, puis sous l'eau, dans le froid et
 * dans le feu, et l'on ressort tout en haut du Pilier celeste. Ce n'est pas un detail de
 * presentation : c'est ce qui fait qu'on sait ce qui attend au palier suivant, et qu'on
 * a envie d'y aller. */
var DJ_ROUE = ['foret', 'prairie', 'marais', 'grotte', 'lac',
  'ruines', 'congere', 'centrale', 'volcan', 'pilier'];

function djBiome(palier) {
  return DJ_ROUE[(Math.max(1, Math.round(palier) || 1) - 1) % DJ_ROUE.length];
}
function djPalette(e) { return DJ_BIOMES[(e && e.biome) || 'grotte'] || DJ_BIOMES.grotte; }

/** Du liquide ici ? La question se pose des milliers de fois par image : un `Set` de clés. */
function djLiquide(e, x, y) { return !!(e && e.liquide && e.liquide.has(x + ',' + y)); }

/**
 * ON NE MARCHE PAS DANS L'EAU. `djLibre` dit « ce n'est pas de la roche » et sert a la
 * VUE — on voit par-dessus une mare —, `djPassable` dit « on peut y poser un pied » et
 * sert au DEPLACEMENT. Confondre les deux donnait soit des heros qui traversent la lave,
 * soit une mare qui bouche la ligne de mire.
 */
/* Un arbre, un puits, des caisses : du decor qu'on contourne. Ils ne sont pas des murs
 * (`djBlocDe` en ferait des maisons et leur peindrait un toit), ils se refusent ici,
 * exactement comme l'eau. */
/* ET DEPUIS LE 8 OCTOBRE 2026, ELLE SAIT QUI MARCHE. « Les types eau doivent etre les
 * seuls a pouvoir aller sur l'eau » : `a` est FACULTATIF, et son absence veut dire
 * « n'importe qui », donc la reponse la plus severe. C'est ce qui garde intactes les deux
 * garanties de pose — une mare ne scelle jamais l'etage (`djToutJoignable`), un objet ne
 * tombe jamais dans l'eau (`djPose`) : elles se demandent sans acteur, donc pour celui qui
 * ne nage pas, et laisser nager quelqu'un ne peut que les rendre plus vraies.
 *
 * LE DECOR, LUI, RESTE DUR POUR TOUT LE MONDE : un arbre n'est pas une question de type. */
function djPassable(e, x, y, a) {
  if (!djLibre(e.carte, x, y)) return false;
  if (djLiquide(e, x, y) && !(typeof djNage === 'function' && djNage(a))) return false;
  return !(typeof djDecoDur === 'function' && djDecoDur(e, x, y));
}

var DJ_EFFETS = true;          // le commutateur « beau / rapide »
/* UN OU DEUX JOUEURS, ET L'ON COMMENCE SEUL. A un joueur, le heros reste au STYLET et le
 * second Pokemon passe a la machine : c'est le mode par defaut de Donjon Mystere, et
 * c'est ce qui rend la cartouche jouable quand on est seul devant l'iPad.
 *
 * C'EST DESORMAIS LE DEPART (1er octobre 2026). On demarrait a deux, donc avec un second
 * Pokemon qui ne bougeait pas tant que personne ne touchait le clavier — un coequipier
 * plante au milieu du couloir, et rien pour dire pourquoi. On part a UN, et le clavier
 * fait basculer a deux DE LUI-MEME des qu'on l'effleure (`djClavierJoueur2`) : le reglage
 * reste, mais on n'a plus a le trouver avant de pouvoir jouer a deux. */
var DJ_SOLO = true;
var DJ_POUSSIERE = [];
var DJ_BRAISES = [];

function djH2(x, y) { return ((x * 73856093) ^ (y * 19349663) ^ 0x9e3779b9) >>> 0; }
function djRgb(c, v) {
  return 'rgb(' + Math.max(0, Math.round(c[0] + v)) + ',' + Math.max(0, Math.round(c[1] + v))
    + ',' + Math.max(0, Math.round(c[2] + v)) + ')';
}
function djRgba(c, v, a) {
  return 'rgba(' + Math.max(0, Math.round(c[0] + v)) + ',' + Math.max(0, Math.round(c[1] + v))
    + ',' + Math.max(0, Math.round(c[2] + v)) + ',' + a + ')';
}

/* ================================================== LES TACHES D'UN SOL ======
 * POURQUOI UN SOL FINIT TOUJOURS EN CARRELAGE. Tout ce qui se dessine A LA TAILLE D'UNE
 * CASE — un vert tire au sort par case, une plaque clippee dans sa case, une trouee de
 * lumiere posee en `fillRect` — recale un motif sur la grille. Il n'en faut pas deux
 * pour que l'oeil la retrouve : il voit les cases avant de voir la foret.
 *
 * LA REGLE. Une tache n'appartient pas a une case mais a un CARREAU de `pas` cases, elle
 * est PLUS GRANDE que ce carreau, et chaque case dessine le bout des taches voisines qui
 * mordent sur elle — la meme tache, au meme endroit, de la meme couleur, chez tous ses
 * voisins. Le joint disparait parce qu'il n'y a plus rien a joindre.
 *
 * `fn(cx, cy, m)` recoit le centre de la tache EN PIXELS, relatif au coin de la case, et
 * le hachage du carreau (de quoi en tirer rayon et teinte). Les carreaux trop loin sont
 * ecartes avant l'appel : sans ce tri on dessinerait neuf taches par case pour en voir
 * deux, soixante fois par seconde.
 */
function djTaches(x, y, t, pas, portee, fn) {
  var bx = Math.floor(x / pas), by = Math.floor(y / pas);
  for (var i = -1; i <= 1; i++) {
    for (var j = -1; j <= 1; j++) {
      var ox = bx + i, oy = by + j;
      var m = djH2(ox * 3 + 11, oy * 5 + 7);
      var cx = ((ox + (m % 1000) / 1000) * pas - x) * t;
      var cy = ((oy + ((m >>> 10) % 1000) / 1000) * pas - y) * t;
      if (Math.abs(cx) > portee * t || Math.abs(cy) > portee * t) continue;
      fn(cx, cy, m);
    }
  }
}
/** Le flou du pauvre, et le seul portable : on reduit, puis on regrandit. */
function djFlou(src, w, h, d) {
  var p = document.createElement('canvas');
  p.width = Math.max(1, Math.round(w / d));
  p.height = Math.max(1, Math.round(h / d));
  p.getContext('2d').drawImage(src, 0, 0, p.width, p.height);
  return p;
}

/**
 * LA TAILLE D'UNE CASE, ECRITE ICI ET NULLE PART AILLEURS.
 *
 * Le rendu et le stylet en avaient chacun leur copie. Le jour ou le diviseur vertical est
 * passe de dix a huit pour agrandir les cases, seule celle du RENDU a suivi : on
 * dessinait des cases de 55 px et on en visait de 44. Taper sur un ennemi envoyait donc
 * le heros deux cases a cote, et maintenir le stylet ne faisait plus rien du tout.
 * Deux copies d'une meme formule, c'est une seule question : laquelle va etre oubliee.
 */
/* LE BOURG SE REGARDE DE PLUS LOIN. Un donjon se decouvre case par case — onze de large,
 * c'est la fenetre qu'on veut quand un Carabaffe peut sortir d'un couloir. Une PLACE, au
 * contraire, doit se voir en entier : a onze cases sur vingt-cinq on n'en voyait pas la
 * moitie, on ne savait plus ou etait Kecleon, et le hub redevenait un labyrinthe. */
var DJ_VUE_VILLE = 19;

function djVueCases() {
  return (typeof DJ !== 'undefined' && DJ && DJ.ville) ? DJ_VUE_VILLE : DJ_VUE;
}

/* `coupe` peut etre un NOMBRE : c'est le nombre de colonnes. `true` en vaut deux — la
 * forme d'avant la troisieme place, et tout le code qui l'appelait ainsi marche encore. */
function djColonnes(coupe) { return coupe === true ? 2 : Math.max(1, Math.round(+coupe || 1)); }

function djTuileTaille(W, H, coupe) {
  var cols = djColonnes(coupe);
  /* LE DONJON N'A PAS BOUGE D'UN PIXEL, et c'est volontaire : sa fenetre de onze cases,
   * son plancher de 16 px et sa demi-largeur ont ete regles une fois sur de vrais
   * ecrans. Le bourg a sa propre branche — melanger les deux aurait change le donjon
   * pour un decor qui n'est pas lui. */
  if (djVueCases() !== DJ_VUE) {
    if (cols < 2) return Math.max(12, Math.floor(Math.min(W / DJ_VUE_VILLE, H / 11)));
    return Math.max(10, Math.floor(Math.min(Math.floor(W / cols) / 11, H / 11)));
  }
  if (cols < 2) return Math.max(16, Math.floor(Math.min(W / DJ_VUE, H / 8)));
  return Math.max(14, Math.floor(Math.min(Math.floor(W / cols) / 8, H / 8)));
}

/**
 * UNE VUE. `sources` sont les heros qui eclairent ici — les deux quand l'ecran est
 * entier, un seul quand il est coupe. `absent` est l'autre : c'est lui que la fleche du
 * bord va montrer, parce qu'un ecran coupe sans boussole, c'est deux joueurs qui
 * s'appellent a voix haute.
 */
function djVueRend(g, vx, vy, vw, vh, camx, camy, t, sources, absent) {
  var e = DJ, P = djPalette(e);
  g.save();
  g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
  var fond = g.createRadialGradient(vx + vw / 2, vy + vh / 2, 0, vx + vw / 2, vy + vh / 2,
    Math.max(vw, vh) * 0.8);
  fond.addColorStop(0, P.fond);
  fond.addColorStop(1, '#03050a');
  g.fillStyle = fond;
  g.fillRect(vx, vy, vw, vh);

  var ox = vx + vw / 2 - camx * t - t / 2;
  var oy = vy + vh / 2 - camy * t - t / 2;
  var x0 = Math.max(0, Math.floor((vx - ox) / t) - 1);
  var x1 = Math.min(e.carte.w - 1, Math.ceil((vx + vw - ox) / t) + 1);
  var y0 = Math.max(0, Math.floor((vy - oy) / t) - 2);
  var y1 = Math.min(e.carte.h - 1, Math.ceil((vy + vh - oy) / t) + 2);
  /* ON VOIT TOUT L'ETAGE. Une case n'etait eclairee que si un heros l'avait DANS SA
   * LIGNE DE VUE et a moins de huit cases : sur un ecran qui en montre onze, ca donnait
   * une bulle de torche au milieu du noir, et tout le reste en souvenir grisatre — avec
   * les marches d'escalier que fait toute limite posee case par case.
   *
   * Un donjon vu de dessus n'a pas de raison d'etre une lampe-torche : la carte est
   * dessinee, elle se lit. La ligne de vue reste en place la ou elle a un sens — c'est
   * elle qui decide de ce qu'un ENNEMI apercoit (`djIA`, `djPartenaire`), et un
   * adversaire n'a aucune raison de voir a travers la roche parce que nous, on la
   * traverse du regard.
   *
   * Reglable : `DJ_TOUT_VU` a `false` rend la lampe-torche.
   */
  var voit = function (x, y) {
    if (DJ_TOUT_VU) return true;
    for (var s = 0; s < sources.length; s++) {
      var h = sources[s];
      if (Math.max(Math.abs(h.x - x), Math.abs(h.y - y)) <= DJ_PORTEE
        && djVoit(e.carte, h.x, h.y, x, y)) return true;
    }
    return false;
  };

  // PASSE 1 : les sols. Le liquide est mis de cote — il se peint d'un seul tenant.
  var mares = [];
  for (var y = y0; y <= y1; y++) {
    for (var x = x0; x <= x1; x++) {
      var vis = voit(x, y);
      if (vis) e.vu[y * e.carte.w + x] = 1;
      if (!e.vu[y * e.carte.w + x] || !djLibre(e.carte, x, y)) continue;
      if (djLiquide(e, x, y)) { mares.push([x, y, vis]); continue; }
      djSol(g, e, P, x, y, ox + x * t, oy + y * t, t, vis);
      var pg = djPiege(e, x, y);
      if (pg && pg.vu === 2) djPiegeRend(g, pg, ox + x * t, oy + y * t, t, vis);
      // LE TAPIS D'ABORD : c'est un fond, les objets se posent dessus.
      if (e.boutique && x >= e.boutique.x && x < e.boutique.x + e.boutique.w
        && y >= e.boutique.y && y < e.boutique.y + e.boutique.h) {
        djTapisRend(g, e, ox + x * t, oy + y * t, t, vis);
      }
      var so = (e.sous && e.sous[x + ',' + y]) || 0;
      if (so) djSousRend(g, so, ox + x * t, oy + y * t, t, vis);
      var ob = (typeof djSolEn === 'function') ? djSolEn(e, x, y) : null;
      if (ob) djObjetRend(g, ob, ox + x * t, oy + y * t, t, vis);
      if (x === e.escalier.x && y === e.escalier.y) djEscalier(g, ox + x * t, oy + y * t, t, vis);
      // LE COFFRE DU GARDIEN, a la place des marches : dans l'arene il n'y en a pas, et
      // c'est lui qu'on cherche des yeux une fois le combat fini.
      if (e.coffre && !e.coffre.pris && e.coffre.x === x && e.coffre.y === y) {
        djCoffreRend(g, ox + x * t, oy + y * t, t, vis);
      }
    }
  }
  if (mares.length) djMare(g, e, P, mares, ox, oy, t);

  // PASSE 2 : murs et acteurs, RANGEE PAR RANGEE. Un mur qui a de la hauteur doit cacher
  // ce qui est derriere lui ; sans ce tri, un heros colle au mur du dessus passerait
  // par-dessus la pierre.
  for (var y2 = y0; y2 <= y1; y2++) {
    for (var x2 = x0; x2 <= x1; x2++) {
      if (djLibre(e.carte, x2, y2) || !e.vu[y2 * e.carte.w + x2]) continue;
      djMur(g, e, P, x2, y2, ox + x2 * t, oy + y2 * t, t, voit(x2, y2));
    }
    for (var i = 0; i < e.acteurs.length; i++) {
      var a = e.acteurs[i];
      if (a.pv <= 0 || a.y !== y2 || !voit(a.x, a.y)) continue;
      djActeurRend(g, a, ox, oy, t);
    }
  }

  /* LES ENSEIGNES, APRES LES MURS ET AVANT LA LUMIERE. Apres les murs parce qu'elles se
   * posent SUR la facade ; avant la lumiere parce qu'un panneau peint doit prendre le
   * jour comme le reste du village, sinon il flotte au-dessus de la scene comme un
   * element d'interface. */
  /* LES MAISONS, APRES LES MURS ET AVANT LA LUMIERE. Apres les murs parce que la toile
   * se pose PAR-DESSUS le bloc de pierre ; avant la lumiere parce qu'une tente peinte
   * doit prendre le jour comme le reste du village, sinon elle flotte au-dessus de la
   * scene comme un element d'interface.
   *
   * Le MOT est dessine avec elle (`djMaisonRend`) et non plus par case : sur une tente,
   * la case ne veut plus rien dire — le panneau se place par rapport a la PORTE. */
  if (e.maisons) djMaisonsRend(g, e, P, ox, oy, t, voit);

  djLumiere(g, e, P, ox, oy, t, sources, vx, vy, vw, vh);
  if (P.rayons && DJ_EFFETS) djRayons(g, vx, vy, vw, vh);
  if (DJ_EFFETS) djParticules(g, e, vx, vy, vw, vh);
  /* LA METEO SE DESSINE MEME EN MODE RAPIDE, et c'est la seule couche qui echappe a
   * `DJ_EFFETS`. Les autres sont du decor : les retirer coute de la beaute. Celle-ci
   * CHANGE LES DEGATS — la cacher, c'est laisser un joueur taper vingt pour cent moins
   * fort sans rien pour l'expliquer. */
  djMeteoRend(g, e, vx, vy, vw, vh);

  /* LE TRAIT DU TIR, AVANT L'IMPACT. Un coup a six cases n'avait rien a montrer :
   * l'elan du lanceur ne se voit pas a cette distance, et l'impact eclosait a l'autre
   * bout de l'ecran sans qu'on sache d'ou il venait. Le trait PART du tireur et court
   * jusqu'a la cible sur les deux tiers de l'elan — il arrive donc juste avant que
   * l'impact ne s'ouvre. */
  (e.traits || []).forEach(function (k) {
    var age = Date.now() - k.t0;
    var duree = DJ_ELAN * 0.62;
    if (age < 0 || age > duree) return;
    var p = Math.min(1, age / duree);
    var x0 = ox + k.x0 * t + t / 2, y0 = oy + k.y0 * t + t * 0.1;
    var x1 = ox + k.x1 * t + t / 2, y1 = oy + k.y1 * t + t * 0.1;
    // la TETE du trait avance, la QUEUE la suit avec du retard : c'est ce decalage qui
    // fait un projectile et non une barre qui s'allonge.
    var tete = djAdouci(p), queue = Math.max(0, djAdouci(Math.max(0, p - 0.34)) * 1.5);
    g.globalAlpha = 0.85 * (1 - p * 0.45);
    g.strokeStyle = k.col;
    g.lineCap = 'round';
    g.lineWidth = Math.max(2, t * 0.12);
    g.beginPath();
    g.moveTo(x0 + (x1 - x0) * Math.min(queue, tete), y0 + (y1 - y0) * Math.min(queue, tete));
    g.lineTo(x0 + (x1 - x0) * tete, y0 + (y1 - y0) * tete);
    g.stroke();
    g.globalAlpha = 1;
    g.lineCap = 'butt';
  });

  /* L'IMPACT, puis le NOMBRE. Dans cet ordre : on voit le coup porter, et le chiffre
   * monte de la tete du Pokemon touche. Le GESTE (`k.g`) dit lequel des sept : voir
   * `djGesteLance` / `djGesteImpact` dans `donjon-regles.js`. */
  (e.coups || []).forEach(function (k) { djGesteRend(g, k, ox, oy, t); });

  /* LE NOMBRE DE DEGATS, AU-DESSUS DE LA TETE de celui qui les prend. Il vivait neuf
   * dixiemes de seconde et montait vite : le temps de le lire, il etait parti. Une
   * seconde et demie, une montee deux fois plus lente, un bond a l'arrivee et un
   * contour noir — sur un decor clair, un chiffre sans contour se perd. */
  e.flottants.forEach(function (f) {
    var age = Date.now() - f.t0;
    if (age < 0 || age > 1500) return;
    var p = age / 1500;
    var bond = age < 160 ? (1 - age / 160) * t * 0.12 : 0;   // il jaillit, puis il monte
    g.globalAlpha = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
    // UN CRITIQUE EST PLUS GROS — d'un tiers. La couleur seule ne suffisait pas : le
    // « super efficace » est deja dore, et deux ors voisins ne se distinguent pas.
    g.font = '800 ' + Math.round(t * (f.gros ? 0.74 : 0.55)) + 'px ui-monospace,monospace';
    g.textAlign = 'center';
    var fx = ox + f.x * t + t / 2;
    var fy = oy + f.y * t - t * 0.18 - age / 60 + bond + (f.dy || 0) * t;
    g.lineWidth = Math.max(2, t * 0.05);
    g.strokeStyle = 'rgba(6,10,16,.85)';
    g.strokeText(f.t, fx, fy);
    g.fillStyle = f.c;
    g.fillText(f.t, fx, fy);
    g.globalAlpha = 1;
  });
  if (absent) djBoussole(g, vx, vy, vw, vh, sources[0], absent);
  g.restore();
}

/* ------------------------------------------------------------------- le sol ---*/
/* UN HACHAGE SE DECALE EN NON SIGNE. `djH2` rend un entier sur 32 bits ; `n >> 22` est
 * un decalage SIGNE, donc negatif des que le bit de poids fort est mis — une fois sur
 * deux. Le `% 26` qui suit rendait alors un nombre negatif, et `arc()` recevait un rayon
 * negatif : exception, rendu coupe net, ecran noir. Toujours `>>>` sur un hachage. */
/* ================================================= LES MAISONS DU BOURG ======
 * PAS DES BOITES : DES TENTES, ET LA TETE DU POKEMON DESSUS. C'est la forme du bourg
 * Tresor, et une capture du vrai jeu l'a tranchee : la banque de Skelenox est une masse
 * ronde surmontee de son MASQUE, la boutique de Kecleon est une TENTE rayee. Aucun des
 * deux n'est un rectangle avec une pancarte — et c'est exactement ce qu'on avait
 * dessine : une rue de bureaux.
 *
 * TROIS CHOSES FONT LA TENTE, et il les faut toutes les trois :
 *
 *   1. UNE SILHOUETTE QUI N'EST PAS CARREE. Une cloche : large au sol, qui se resserre
 *      en montant. C'est elle qu'on reconnait a l'autre bout de la rue, avant la
 *      couleur et bien avant le mot.
 *   2. DES RAYURES VERTICALES, calees sur la CASE et non sur la largeur du batiment —
 *      deux tentes de tailles differentes doivent avoir la meme toile, pas le meme
 *      nombre de bandes. Et un FESTON en bas : c'est ce qui dit « toile » et non
 *      « planche ».
 *   3. LA TETE, EN HAUT. Et ce n'est pas un dessin a nous : c'est le PORTRAIT du
 *      tenancier, celui-la meme que la bulle de dialogue affiche quand il parle
 *      (`/api/pmd/f/portrait/...`). Un visage redessine a la main aurait diverge du
 *      sien au premier changement d'espece, et il aurait fallu en dessiner un par
 *      tenancier a venir.
 *
 * LE MOT EST DESSINE ICI AUSSI, sur la toile au-dessus de la porte. Il vivait dans une
 * passe a part (`djEnseignesRend`), posee par case : sur une tente, la case ne veut plus
 * rien dire — le panneau doit se placer par rapport a la PORTE et a la hauteur de la
 * toile, c'est-a-dire par rapport au batiment.
 */
var DJ_PORTRAITS = {};

/** LE VISAGE D'UNE ESPECE, demande une fois puis garde. Meme route que la bulle de
 *  dialogue : un portrait absent (SpriteCollab ne les a pas tous) ne laisse pas de trou,
 *  la tente garde alors sa pointe nue. */
function djPortraitIm(num, forme) {
  var cle = String(num) + '/' + (forme || '');
  if (DJ_PORTRAITS[cle]) return DJ_PORTRAITS[cle];
  var o = { pret: false, img: null };
  DJ_PORTRAITS[cle] = o;
  if (typeof Image !== 'function' || !num) return o;
  var im = new Image();
  im.onload = function () { o.img = im; o.pret = true; };
  im.onerror = function () { o.pret = false; };
  im.src = api('/api/pmd/f/portrait/' + djSpriteChemin(num, forme, 0) + '/Normal.png');
  return o;
}

function djMaisonsRend(g, e, P, ox, oy, t, voit) {
  var hh = t * DJ_HAUT;
  (e.maisons || []).forEach(function (m) {
    if (!voit(m.x + Math.floor(m.w / 2), m.y + Math.floor(m.h / 2))) return;
    /* ON EFFACE LA PIERRE D'ABORD. Le bloc de mur est toujours la — c'est lui qui barre
     * le passage, et il doit le rester — mais une TENTE ne se pose pas sur un cube de
     * granit : la toile se resserre en montant, donc les coins hauts du bloc depassaient
     * de chaque cote, et l'on voyait quatre tentes plantees sur des caisses grises. On
     * repeint donc le SOL sous l'emprise, exactement comme ailleurs (`djSol`), et la
     * tente s'y pose comme un objet du village. */
    for (var yy = m.y; yy < m.y + m.h; yy++) {
      for (var xx = m.x; xx < m.x + m.w; xx++) {
        djSol(g, e, P, xx, yy, ox + xx * t, oy + yy * t, t, voit(xx, yy));
      }
    }
    djMaisonRend(g, m, ox, oy, t, hh);
  });
}

/**
 * UNE TENTE. Les mesures ne sont pas libres : la toile doit couvrir LE BLOC DE PIERRE
 * qu'il y a dessous (sinon on voit un coin de mur depasser et la tente a l'air posee sur
 * une caisse), donc elle part du bas du bloc et monte au-dessus de son toit.
 */
function djMaisonRend(g, m, ox, oy, t, hh) {
  var rx = ox + m.x * t, rw = m.w * t;
  var bas = oy + (m.y + m.h) * t;            // le pied de la toile, au sol
  var haut = oy + m.y * t - hh - t * 0.55;   // la pointe, au-dessus du toit du bloc
  var cx = rx + rw / 2;
  var lx = rx - t * 0.12, lw = rw + t * 0.24;   // la toile deborde un peu du bloc
  var px = ox + m.porte * t;                  // la colonne de la porte

  g.save();
  // 1. LA CLOCHE. Deux courbes qui montent du sol vers la pointe : large en bas, serree
  // en haut. Un trapeze droit aurait rendu une tente de cirque en carton.
  var toile = function () {
    g.beginPath();
    g.moveTo(lx, bas);
    g.quadraticCurveTo(lx + lw * 0.06, bas - (bas - haut) * 0.62, cx - lw * 0.1, haut + t * 0.1);
    g.quadraticCurveTo(cx, haut - t * 0.12, cx + lw * 0.1, haut + t * 0.1);
    g.quadraticCurveTo(lx + lw * 0.94, bas - (bas - haut) * 0.62, lx + lw, bas);
    g.closePath();
  };
  toile();
  g.fillStyle = m.facade;
  g.fill();
  // 2. LES RAYURES, calees sur la case. Clippees dans la toile : elles suivent donc sa
  // courbe au lieu de deborder en rectangle.
  g.save();
  toile();
  g.clip();
  var pas = t * 0.46;
  for (var b = 0; lx + b * pas < lx + lw; b++) {
    if (b & 1) continue;
    g.fillStyle = m.toit;
    g.fillRect(lx + b * pas, haut - t * 0.2, pas, bas - haut + t * 0.4);
  }
  // l'ombre du pli : la toile n'est pas plate
  var om = g.createLinearGradient(0, haut, 0, bas);
  om.addColorStop(0, 'rgba(255,255,255,.18)');
  om.addColorStop(0.55, 'rgba(0,0,0,0)');
  om.addColorStop(1, 'rgba(0,0,0,.30)');
  g.fillStyle = om;
  g.fillRect(lx, haut - t * 0.2, lw, bas - haut + t * 0.4);
  g.restore();
  g.strokeStyle = 'rgba(40,28,20,.45)';
  g.lineWidth = Math.max(1, t * 0.05);
  toile();
  g.stroke();

  // 3. LE FESTON du bas : c'est lui qui dit « toile ».
  var fr = pas * 0.5;
  g.fillStyle = m.toit;
  for (var d = 0; lx + d * pas < lx + lw; d++) {
    g.beginPath();
    g.arc(Math.min(lx + d * pas + fr, lx + lw), bas - fr * 0.2, fr, 0, Math.PI);
    g.fill();
  }

  // 4. LA PORTE : une arche sombre sous la toile, large comme une case et demie.
  g.fillStyle = 'rgba(26,18,14,.82)';
  g.beginPath();
  g.moveTo(px - t * 0.22, bas);
  g.lineTo(px - t * 0.22, bas - t * 0.52);
  g.quadraticCurveTo(px + t * 0.5, bas - t * 1.18, px + t * 1.22, bas - t * 0.52);
  g.lineTo(px + t * 1.22, bas);
  g.closePath();
  g.fill();

  // 5. LE MOT, sur la toile juste au-dessus de la porte.
  var lh = Math.max(5, t * 0.3), lw2 = Math.max(t * 1.2, (m.mot || '').length * t * 0.19);
  var my = bas - t * 1.5;
  g.fillStyle = 'rgba(0,0,0,.3)';
  g.fillRect(px + t * 0.5 - lw2 / 2, my + 2, lw2, lh);
  g.fillStyle = m.col;
  g.fillRect(px + t * 0.5 - lw2 / 2, my, lw2, lh);
  g.fillStyle = 'rgba(255,255,255,.18)';
  g.fillRect(px + t * 0.5 - lw2 / 2, my, lw2, Math.max(1, lh * 0.22));
  if (t >= 26) {
    g.fillStyle = 'rgba(255,250,235,.96)';
    g.font = '800 ' + Math.round(lh * 0.6) + 'px ui-monospace,monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(m.mot || '', px + t * 0.5, my + lh * 0.56);
  }

  // 6. LA TETE, EN HAUT — le portrait du tenancier, dans un medaillon.
  var r = t * 0.62, hy = haut - r * 0.55;
  var po = djPortraitIm(m.num, m.forme2);
  g.fillStyle = 'rgba(0,0,0,.3)';
  g.beginPath(); g.arc(cx, hy + 3, r, 0, 6.3); g.fill();
  g.fillStyle = m.toit;
  g.beginPath(); g.arc(cx, hy, r, 0, 6.3); g.fill();
  if (po && po.pret && po.img) {
    g.save();
    g.beginPath(); g.arc(cx, hy, r * 0.86, 0, 6.3); g.clip();
    g.drawImage(po.img, cx - r * 0.86, hy - r * 0.86, r * 1.72, r * 1.72);
    g.restore();
  }
  g.strokeStyle = '#f6efdc';
  g.lineWidth = Math.max(2, t * 0.08);
  g.beginPath(); g.arc(cx, hy, r * 0.9, 0, 6.3); g.stroke();

  // 7. DEUX FANIONS, aux epaules de la tente : ils disent qu'on habite ici.
  [0.1, 0.9].forEach(function (q) {
    var mx = lx + lw * q, my2 = bas - (bas - haut) * 0.72;
    g.strokeStyle = 'rgba(60,46,40,.9)';
    g.lineWidth = Math.max(1, t * 0.06);
    g.beginPath(); g.moveTo(mx, my2); g.lineTo(mx, my2 - t * 0.5); g.stroke();
    g.fillStyle = m.col;
    g.beginPath();
    g.moveTo(mx, my2 - t * 0.5);
    g.lineTo(mx + (q < 0.5 ? -1 : 1) * t * 0.38, my2 - t * 0.38);
    g.lineTo(mx, my2 - t * 0.26);
    g.closePath(); g.fill();
  });
  g.restore();
}

/**
 * LE COFFRE DU GARDIEN. Il remplace l'escalier dans l'arene — c'est la sortie —, donc il
 * doit se voir de l'autre bout de la salle et par-dessus le combat qui vient de s'y
 * dérouler : un halo doré, une caisse cerclée, un fermoir.
 *
 * IL RESPIRE. Un objet pose sur une case se confond avec le decor au bout de trois
 * secondes ; ce qu'on cherche des yeux doit BOUGER. Le battement vient de `DJ_ANIM`,
 * c'est-a-dire du dessin : aucune horloge a tenir d'accord avec le salon.
 */
function djCoffreRend(g, px, py, t, vis) {
  var b = Math.sin(DJ_ANIM * 0.08) * 0.5 + 0.5;
  var cx = px + t / 2, cy = py + t * 0.58;
  g.save();
  // LE HALO : c'est lui qu'on voit de loin, avant la caisse elle-meme.
  var h = g.createRadialGradient(cx, cy, 0, cx, cy, t * (0.75 + b * 0.12));
  h.addColorStop(0, 'rgba(255,214,110,' + (vis ? 0.4 + b * 0.18 : 0.12) + ')');
  h.addColorStop(1, 'rgba(255,190,70,0)');
  g.fillStyle = h;
  g.beginPath(); g.arc(cx, cy, t * (0.75 + b * 0.12), 0, 6.3); g.fill();
  var l = t * 0.56, ht = t * 0.4;
  var x0 = cx - l / 2, y0 = cy - ht * 0.62 - b * t * 0.03;
  // l'ombre portee : sans elle la caisse flotte
  g.fillStyle = 'rgba(0,0,0,.35)';
  g.beginPath(); g.ellipse(cx, py + t * 0.86, l * 0.5, t * 0.1, 0, 0, 6.3); g.fill();
  // le corps, puis le couvercle bombe
  g.fillStyle = vis ? '#8a5a2e' : '#4a3320';
  g.fillRect(x0, y0 + ht * 0.34, l, ht * 0.66);
  g.fillStyle = vis ? '#a06a36' : '#563b26';
  g.beginPath();
  g.moveTo(x0, y0 + ht * 0.38);
  g.quadraticCurveTo(cx, y0 - ht * 0.22, x0 + l, y0 + ht * 0.38);
  g.closePath(); g.fill();
  // LES CERCLES D'OR, et le fermoir : c'est ce qui en fait un coffre et non une caisse.
  g.fillStyle = vis ? '#e8c33c' : '#7a6726';
  g.fillRect(x0, y0 + ht * 0.3, l, Math.max(1, t * 0.05));
  g.fillRect(x0 + l * 0.42, y0 + ht * 0.12, l * 0.16, ht * 0.62);
  g.fillStyle = vis ? '#5a4a18' : '#3a3012';
  g.fillRect(x0 + l * 0.46, y0 + ht * 0.36, l * 0.08, ht * 0.14);
  g.restore();
}

/* LE MOBILIER DU VILLAGE — une porte, un lit, un tableau. Trois choses dans lesquelles
 * on MARCHE, donc trois choses qu'il faut VOIR : un lieu qui ne montre pas ses sorties
 * est un couloir ou l'on cherche le mur qui s'ouvre. Dessinees a plat sur la case, comme
 * la terre battue : ce sont des cases de sol, pas des acteurs. */
function djVilleDecor(g, e, x, y, px, py, t) {
  var cle = x + ',' + y;
  if (e.portes && e.portes[cle]) {
    // UNE PORTE : un seuil clair, borde de sombre, et une marche. On la reconnait de loin.
    g.fillStyle = '#2a1d12';
    g.fillRect(px + t * 0.12, py + t * 0.08, t * 0.76, t * 0.84);
    g.fillStyle = '#c9a227';
    g.fillRect(px + t * 0.2, py + t * 0.16, t * 0.6, t * 0.68);
    g.fillStyle = '#2a1d12';
    g.fillRect(px + t * 0.62, py + t * 0.46, Math.max(1, t * 0.08), Math.max(1, t * 0.08));
    return true;
  }
  if (e.lits && e.lits.has(cle)) {
    // UN LIT DE PAILLE : deux teintes et un coussin. On y dort, donc il doit faire envie.
    g.fillStyle = '#8a6b3a';
    g.fillRect(px + t * 0.08, py + t * 0.12, t * 0.84, t * 0.76);
    g.fillStyle = '#d9c08a';
    g.fillRect(px + t * 0.16, py + t * 0.2, t * 0.68, t * 0.6);
    g.fillStyle = '#f2e7cf';
    g.fillRect(px + t * 0.2, py + t * 0.24, t * 0.3, t * 0.22);
    return true;
  }
  /* LE DECOR DU VILLAGE. Chaque signe du plan a son motif : c'est lui qui transforme
   * quatre batiments poses sur une dalle grise en un endroit ou l'on traine.
   *
   * Tout est dessine, rien n'est une image : le reste du jeu l'est aussi, et deux styles
   * cote a cote se voient tout de suite. Les motifs sont FIXES par case (`djH2`) — un
   * buisson qui scintille d'une image a l'autre est le defaut qu'on remarque en premier.
   */
  var d = e.deco && e.deco[cle];
  if (d) {
    var nh = djH2(x, y);
    var al = ((nh >>> 3) % 100) / 100, bl = ((nh >>> 9) % 100) / 100;
    if (d === 'herbe') {
      // DES TOUFFES, pas un aplat vert : c'est le decoupage du bord qui fait l'herbe.
      g.fillStyle = '#3e6b35';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#4f8540';
      for (var i = 0; i < 5; i++) {
        var hx = px + (((nh >>> (i * 5)) % 100) / 100) * t * 0.86;
        var hy = py + (((nh >>> (i * 7 + 2)) % 100) / 100) * t * 0.8;
        var hh = t * (0.18 + (((nh >>> (i * 3)) % 40) / 100) * 0.22);
        g.fillRect(hx, hy, Math.max(1, t * 0.09), hh);
      }
      return true;
    }
    if (d === 'fleurs') {
      g.fillStyle = '#3e6b35';
      g.fillRect(px, py, t + 1, t + 1);
      // trois fleurs, trois teintes tirees de la case : un parterre n'est pas monochrome
      var tons = ['#e8d44f', '#e2718f', '#d9e3f0'];
      for (var f = 0; f < 3; f++) {
        var fx = px + t * (0.22 + ((nh >>> (f * 6)) % 55) / 100);
        var fy = py + t * (0.2 + ((nh >>> (f * 8 + 1)) % 55) / 100);
        g.fillStyle = '#4f8540';
        g.fillRect(fx, fy, Math.max(1, t * 0.06), t * 0.2);
        g.fillStyle = tons[(nh >>> (f * 4)) % 3];
        g.beginPath(); g.arc(fx + t * 0.03, fy, Math.max(1.2, t * 0.1), 0, 6.3); g.fill();
      }
      return true;
    }
    if (d === 'galets') {
      g.fillStyle = '#8d8578';
      g.fillRect(px, py, t + 1, t + 1);
      for (var q = 0; q < 6; q++) {
        var gx = px + (((nh >>> (q * 5)) % 100) / 100) * t;
        var gy = py + (((nh >>> (q * 7)) % 100) / 100) * t;
        g.fillStyle = q % 2 ? '#a79f91' : '#756e63';
        g.beginPath(); g.arc(gx, gy, Math.max(1.2, t * 0.11), 0, 6.3); g.fill();
      }
      return true;
    }
    if (d === 'pont') {
      // DES PLANCHES EN TRAVERS, et deux madriers : on voit le sens du passage.
      g.fillStyle = '#7a5733';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#6a4a2b';
      for (var pl = 0; pl < 4; pl++) {
        g.fillRect(px, py + t * (pl * 0.25 + 0.03), t + 1, Math.max(1, t * 0.05));
      }
      g.fillStyle = '#8b6540';
      g.fillRect(px + t * 0.1, py, Math.max(1, t * 0.07), t + 1);
      g.fillRect(px + t * 0.83, py, Math.max(1, t * 0.07), t + 1);
      return true;
    }
    if (d === 'arbre') {
      // LE TRONC D'ABORD, LA COURONNE PAR-DESSUS, et elle DEBORDE sur le haut de la
      // case : un arbre contenu dans son carre est un buisson.
      g.fillStyle = '#3e6b35';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#5a3f26';
      g.fillRect(px + t * 0.44, py + t * 0.5, Math.max(2, t * 0.14), t * 0.45);
      var cx2 = px + t * 0.5, cy2 = py + t * 0.38;
      g.fillStyle = '#2f5a2b';
      g.beginPath(); g.arc(cx2, cy2, t * 0.42, 0, 6.3); g.fill();
      g.fillStyle = '#3d7336';
      g.beginPath(); g.arc(cx2 - t * 0.12, cy2 - t * 0.1, t * 0.3, 0, 6.3); g.fill();
      g.fillStyle = '#4b8a3f';
      g.beginPath(); g.arc(cx2 + t * 0.1, cy2 - t * 0.16, t * 0.19, 0, 6.3); g.fill();
      return true;
    }
    if (d === 'buisson') {
      g.fillStyle = '#3e6b35';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#35632f';
      g.beginPath(); g.arc(px + t * 0.36, py + t * 0.6, t * 0.28, 0, 6.3); g.fill();
      g.beginPath(); g.arc(px + t * 0.64, py + t * 0.56, t * 0.26, 0, 6.3); g.fill();
      g.fillStyle = '#477a3c';
      g.beginPath(); g.arc(px + t * 0.5, py + t * 0.44, t * 0.26, 0, 6.3); g.fill();
      // trois baies rouges une fois sur deux : le hasard FIXE de la case, pas de l'image
      if (nh & 1) {
        g.fillStyle = '#c0433a';
        for (var ba = 0; ba < 3; ba++) {
          g.beginPath();
          g.arc(px + t * (0.3 + ba * 0.2), py + t * (0.5 + (ba % 2) * 0.14),
            Math.max(1, t * 0.06), 0, 6.3);
          g.fill();
        }
      }
      return true;
    }
    if (d === 'lanterne') {
      // ELLE S'ALLUME QUAND LE JOUR TOMBE. L'heure est deja dans l'etat : une lanterne
      // qui brille en plein midi est le genre de detail qui defait tout le reste.
      var nuit = e.heure && e.heure !== 'jour';
      g.fillStyle = '#3e6b35';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#403527';
      g.fillRect(px + t * 0.44, py + t * 0.34, Math.max(2, t * 0.12), t * 0.6);
      g.fillStyle = '#2a2219';
      g.fillRect(px + t * 0.28, py + t * 0.12, t * 0.44, t * 0.3);
      g.fillStyle = nuit ? '#ffd98a' : '#8e8c83';
      g.fillRect(px + t * 0.34, py + t * 0.17, t * 0.32, t * 0.2);
      if (nuit) {
        // le halo : il dit l'heure mieux qu'un voile de plus sur toute la carte
        var ha = g.createRadialGradient(px + t * 0.5, py + t * 0.27, t * 0.1,
          px + t * 0.5, py + t * 0.27, t * 1.1);
        ha.addColorStop(0, 'rgba(255,208,120,.34)');
        ha.addColorStop(1, 'rgba(255,208,120,0)');
        g.fillStyle = ha;
        g.fillRect(px - t, py - t, t * 3, t * 3);
      }
      return true;
    }
    if (d === 'puits') {
      g.fillStyle = '#8d8578';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#6e665b';
      g.beginPath(); g.arc(px + t * 0.5, py + t * 0.56, t * 0.38, 0, 6.3); g.fill();
      g.fillStyle = '#15202c';
      g.beginPath(); g.arc(px + t * 0.5, py + t * 0.56, t * 0.24, 0, 6.3); g.fill();
      g.fillStyle = '#5a3f26';          // les deux montants et le toit
      g.fillRect(px + t * 0.16, py + t * 0.08, Math.max(1, t * 0.08), t * 0.5);
      g.fillRect(px + t * 0.76, py + t * 0.08, Math.max(1, t * 0.08), t * 0.5);
      g.fillRect(px + t * 0.1, py + t * 0.02, t * 0.8, Math.max(2, t * 0.1));
      return true;
    }
    if (d === 'caisses') {
      g.fillStyle = '#8d8578';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#8a6b3a';
      g.fillRect(px + t * 0.08, py + t * 0.32, t * 0.48, t * 0.56);
      g.fillStyle = '#a07f48';
      g.fillRect(px + t * 0.5, py + t * 0.18, t * 0.42, t * 0.7);
      g.fillStyle = '#6b5128';
      g.fillRect(px + t * 0.08, py + t * 0.56, t * 0.48, Math.max(1, t * 0.06));
      g.fillRect(px + t * 0.5, py + t * 0.48, t * 0.42, Math.max(1, t * 0.06));
      return true;
    }
    /* ------------------------------ LE MOBILIER DES INTERIEURS ----------------
     *
     * La guilde et le dortoir etaient DEUX CAISSES pour cent soixante cases de sol nu,
     * quand la place en portait cent cinquante-deux : deux pieces vides au milieu d'un
     * village meuble. Un interieur se reconnait a ses MEUBLES — les murs sont tous en
     * pierre. Cinq motifs, le meme vocabulaire que le reste : tout est dessine, rien
     * n'est une image, et le dessin est FIXE par case (`nh`) pour qu'aucun meuble ne
     * scintille d'une image a l'autre.
     *
     * LE PLANCHER D'ABORD : a l'interieur, le biome peint une dalle de pierre. Un meuble
     * pose dessus sans fond donne l'impression de flotter, d'ou l'aplat de bois sous
     * chacun d'eux. */
    if (d === 'tapis') {
      // UN TAPIS SE MARCHE DESSUS — c'est tout ce qu'il fait, et c'est ce qui dit « on
      // mange ici » ou « on se tient ici » sans un mot.
      g.fillStyle = '#7a4a3c';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#8f5848';
      g.fillRect(px + t * 0.06, py + t * 0.06, t * 0.88, t * 0.88);
      g.fillStyle = '#c08a5c';
      g.fillRect(px + t * 0.2, py + t * 0.2, t * 0.6, t * 0.6);
      g.fillStyle = '#8f5848';
      g.fillRect(px + t * 0.36, py + t * 0.36, t * 0.28, t * 0.28);
      return true;
    }
    if (d === 'banc') {
      /* UN BANC — ET IL ETAIT INVISIBLE. Le symbole `b` etait dans les plans depuis le
       * premier jour du village (deux dans la guilde, deux sur la plage) : `djVillePose`
       * les ramassait dans une variable locale que PERSONNE ne lisait, et l'on marchait
       * sur quatre bancs qui ne se dessinaient pas. On s'y assied vraiment depuis
       * (`DJ_VILLE_ASSIS`) : un habitant qui passe dessus y reste. */
      g.fillStyle = '#6e6356';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#5a3f26';
      g.fillRect(px + t * 0.12, py + t * 0.62, Math.max(1, t * 0.1), t * 0.26);
      g.fillRect(px + t * 0.78, py + t * 0.62, Math.max(1, t * 0.1), t * 0.26);
      g.fillStyle = '#9c7340';
      g.fillRect(px + t * 0.06, py + t * 0.46, t * 0.88, t * 0.2);
      g.fillStyle = '#b98b50';
      g.fillRect(px + t * 0.06, py + t * 0.46, t * 0.88, Math.max(1, t * 0.07));
      g.fillStyle = '#7a5a30';
      g.fillRect(px + t * 0.06, py + t * 0.24, t * 0.88, t * 0.14);
      return true;
    }
    if (d === 'etagere') {
      // UNE ETAGERE CONTRE LE MUR, et ce qu'il y a dessus : c'est le desordre qui fait
      // qu'on voit un rangement et non une planche.
      g.fillStyle = '#6e6356';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#5a3f26';
      g.fillRect(px + t * 0.08, py + t * 0.1, t * 0.84, t * 0.8);
      g.fillStyle = '#8a6b3a';
      g.fillRect(px + t * 0.12, py + t * 0.14, t * 0.76, t * 0.3);
      g.fillRect(px + t * 0.12, py + t * 0.52, t * 0.76, t * 0.3);
      var nh2 = djH2(x, y);
      g.fillStyle = '#cdb98a';
      g.fillRect(px + t * 0.18 + ((nh2 % 3) * t * 0.08), py + t * 0.18, t * 0.14, t * 0.22);
      g.fillStyle = '#a7c08a';
      g.fillRect(px + t * 0.56, py + t * 0.56, t * 0.16, t * 0.22);
      return true;
    }
    if (d === 'foyer') {
      // UN FOYER QUI BRULE. La flamme ne s'anime pas — un meuble qui clignote d'une image
      // a l'autre est le defaut qu'on remarque en premier — mais sa forme est tiree de la
      // case, donc deux foyers ne brulent pas pareil.
      g.fillStyle = '#4a433a';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#3a342c';
      g.fillRect(px + t * 0.08, py + t * 0.2, t * 0.84, t * 0.7);
      g.fillStyle = '#6b5128';
      g.fillRect(px + t * 0.2, py + t * 0.6, t * 0.6, t * 0.18);
      var nh3 = djH2(x + 7, y + 3);
      var hf = t * (0.28 + ((nh3 >>> 4) % 10) / 100);
      g.fillStyle = '#e06a2a';
      g.fillRect(px + t * 0.3, py + t * 0.58 - hf, t * 0.4, hf);
      g.fillStyle = '#f2b23a';
      g.fillRect(px + t * 0.38, py + t * 0.56 - hf * 0.7, t * 0.24, hf * 0.7);
      g.fillStyle = '#fff0b0';
      g.fillRect(px + t * 0.44, py + t * 0.54 - hf * 0.35, t * 0.12, hf * 0.35);
      return true;
    }
    if (d === 'marmite') {
      // LA MARMITE DU REFECTOIRE : un chaudron, un couvercle, et la vapeur. C'est elle
      // qui dit a quoi sert la piece avant qu'on ait lu le panneau.
      g.fillStyle = '#6e6356';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#9aa3ae';
      g.fillRect(px + t * 0.3, py + t * 0.1, t * 0.08, t * 0.2);
      g.fillRect(px + t * 0.62, py + t * 0.1, t * 0.08, t * 0.2);
      g.fillStyle = '#3c4249';
      g.fillRect(px + t * 0.14, py + t * 0.34, t * 0.72, t * 0.52);
      g.fillStyle = '#596270';
      g.fillRect(px + t * 0.14, py + t * 0.34, t * 0.72, t * 0.1);
      g.fillStyle = '#d9c08a';
      g.fillRect(px + t * 0.3, py + t * 0.18, t * 0.12, t * 0.1);
      g.fillRect(px + t * 0.56, py + t * 0.14, t * 0.1, t * 0.12);
      return true;
    }
    if (d === 'panneau') {
      // UNE PLANCHE SUR UN PIQUET, et deux lignes d'ecriture suggerees. On ne peut pas
      // lire trois mots dans vingt pixels : ce qui compte est qu'on RECONNAISSE un
      // panneau de loin et qu'on aille marcher dedans.
      g.fillStyle = '#3e6b35';
      g.fillRect(px, py, t + 1, t + 1);
      g.fillStyle = '#5a3f26';
      g.fillRect(px + t * 0.46, py + t * 0.42, Math.max(2, t * 0.1), t * 0.5);
      g.fillStyle = '#9c7340';
      g.fillRect(px + t * 0.12, py + t * 0.16, t * 0.76, t * 0.34);
      g.fillStyle = '#6b4a28';
      g.fillRect(px + t * 0.12, py + t * 0.16, t * 0.76, Math.max(1, t * 0.05));
      g.fillStyle = '#4a3418';
      g.fillRect(px + t * 0.2, py + t * 0.26, t * 0.6, Math.max(1, t * 0.05));
      g.fillRect(px + t * 0.2, py + t * 0.36, t * 0.42, Math.max(1, t * 0.05));
      return true;
    }
  }
  if (e.tableau && e.tableau.has(cle)) {
    // LE TABLEAU : un panneau de bois avec ses feuilles. C'est un ENDROIT ou l'on va, pas
    // un menu qu'on ouvre — il fallait donc qu'il ait une place sur la carte.
    g.fillStyle = '#6b4a28';
    g.fillRect(px + t * 0.06, py + t * 0.1, t * 0.88, t * 0.8);
    g.fillStyle = '#efe6d2';
    g.fillRect(px + t * 0.16, py + t * 0.2, t * 0.3, t * 0.26);
    g.fillRect(px + t * 0.54, py + t * 0.22, t * 0.3, t * 0.24);
    g.fillRect(px + t * 0.2, py + t * 0.56, t * 0.3, t * 0.24);
    return true;
  }
  return false;
}

function djSol(g, e, P, x, y, px, py, t, vis) {
  // LE MOBILIER DU VILLAGE PASSE AVANT TOUT : une porte dessinee sous la terre battue ne
  // se verrait pas, et c'est elle qu'on cherche des yeux en arrivant quelque part.
  if (vis && e.ville && djVilleDecor(g, e, x, y, px, py, t)) return undefined;
  // LA TERRE BATTUE PASSE AVANT LA FAMILLE DU BIOME : une rue est une rue, qu'elle
  // traverse de l'herbe ou de la pierre. Elle n'existe qu'au bourg.
  if (e.chemin && e.chemin.has(x + ',' + y)) return djTerre(g, e, P, x, y, px, py, t, vis);
  if (P.style === 'foret') return djHerbe(g, e, P, x, y, px, py, t, vis);
  var n = djH2(x, y), v = (n % 13) - 6 + (((x + y) & 1) ? 3 : 0);
  g.fillStyle = vis ? djRgb(P.sol, v)
    : djRgb([P.sol[0] * 0.34, P.sol[1] * 0.34, P.sol[2] * 0.34], v * 0.4);
  g.fillRect(px, py, t + 1, t + 1);
  if (vis) {
    // LE GRAIN. Trois eclats FIXES par case, tires de son rang : la pierre est
    // irreguliere, mais elle ne scintille pas d'une image a l'autre.
    g.fillStyle = P.eclat;
    for (var i = 0; i < 3; i++) {
      var a = ((n >>> (i * 5)) % 100) / 100, b = ((n >>> (i * 7 + 3)) % 100) / 100;
      g.fillRect(px + a * t * 0.82, py + b * t * 0.82, Math.max(1, t * 0.07), Math.max(1, t * 0.07));
    }
    // LE MOBILIER : une case sur sept. Plus, et la salle devient un depotoir ou l'on ne
    // distingue plus un ennemi d'un caillou.
    if (DJ_EFFETS && n % 7 === 0) djDecor(g, e, x, y, px, py, t, n);
    // CE QUI FAIT LA FAMILLE DE TUILES : les joints des ruines, la tole de la centrale,
    // la neige de la congere. Pose APRES le grain et AVANT les ombres, comme une
    // matiere et non comme un calque de couleur.
    djSolTexture(g, P, x, y, px, py, t, n);
  }
  g.fillStyle = 'rgba(0,0,0,.24)';
  g.fillRect(px, py, t + 1, 1);
  g.fillRect(px, py, 1, t + 1);
  /* AU PILIER, CE QUI BORDE LE SOL N'EST PAS UN MUR MAIS LE VIDE : pas d'ombre de
   * contact — il n'y a rien au-dessus pour la porter — mais un BORD de plate-forme, un
   * liseré clair sur l'arete et l'epaisseur de la pierre qui plonge. C'est lui qui dit
   * qu'on est en hauteur, et c'est tout ce que le biome demande au sol. */
  if (P.style === 'pilier') return djBordVide(g, e, P, x, y, px, py, t, vis);
  // L'OMBRE DE CONTACT sous le mur du dessus : c'est elle qui donne le volume, bien plus
  // que la face du mur. Sans contact, un decor reste un aplat.
  if (!djLibre(e.carte, x, y - 1)) {
    var gr = g.createLinearGradient(0, py, 0, py + t * 0.6);
    gr.addColorStop(0, 'rgba(0,0,0,.58)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(px, py, t + 1, t * 0.6);
  }
}

/* ================================== LES MATIERES DES BIOMES (objectif 41) =====
 * Ce qui separe un biome d'une palette, c'est la MATIERE : une pierre taillee a des
 * joints, une tole a des rivets, la neige accroche la lumiere. Trois fonctions courtes,
 * appelees par `djSol` et `djMur`, et pas une famille de tuiles reecrite de zero — la
 * foret a paye ce prix-la parce qu'un feuillage n'est pas un bloc ; ici la pierre reste
 * de la pierre, elle est juste TRAVAILLEE.
 *
 * LA REGLE QU'ON NE PEUT PAS ENFREINDRE : un motif pose a l'echelle de la CASE fait
 * reapparaitre la grille. La foret l'a appris a ses depens (trois damiers superposes, un
 * carrelage vert). Les joints et les coutures se calent donc sur une maille de DEUX ou
 * TROIS cases, en coordonnees de monde (`x`, `y`), et ne se voient donc pas comme des
 * cases — on lit une salle dallee, pas un quadrillage.
 */
function djSolTexture(g, P, x, y, px, py, t, n) {
  var st = P.style;

  /* RUINES : de la pierre TAILLEE. Une maille de deux cases, decalee d'une demi-dalle
   * une rangee sur deux — c'est l'appareil a joints croises, et c'est lui qui se
   * reconnait, pas la couleur. Le joint est plus CLAIR que la dalle (du mortier) et non
   * plus sombre : une rainure noire se lit comme une fissure. */
  if (st === 'ruines') {
    g.fillStyle = 'rgba(214,206,236,.13)';
    var dec = (y & 2) ? 1 : 0;                 // l'appareil croise, une rangee sur deux
    if (((x + dec) & 1) === 0) g.fillRect(px, py, Math.max(1, t * 0.035), t + 1);
    if ((y & 1) === 0) g.fillRect(px, py, t + 1, Math.max(1, t * 0.035));
    // une dalle sur huit est fendue : des ruines qui n'ont rien de casse n'ont pas
    // l'air anciennes
    if (n % 8 === 0) {
      g.strokeStyle = 'rgba(12,8,22,.30)';
      g.lineWidth = Math.max(1, t * 0.03);
      g.beginPath();
      g.moveTo(px + t * 0.22, py + t * 0.28);
      g.lineTo(px + t * 0.54, py + t * 0.62);
      g.lineTo(px + t * 0.78, py + t * 0.52);
      g.stroke();
    }
    return;
  }

  /* CENTRALE : de la TOLE. Des panneaux de trois cases, une couture claire entre eux, et
   * un rivet a chaque coin de panneau. Le rivet est le detail qui fait le metal : un
   * point clair en haut, un point sombre en bas, c'est un relief de deux pixels. */
  if (st === 'centrale') {
    var mx = ((x % 3) + 3) % 3, my = ((y % 3) + 3) % 3;
    g.fillStyle = 'rgba(190,220,255,.10)';
    if (mx === 0) g.fillRect(px, py, Math.max(1, t * 0.04), t + 1);
    if (my === 0) g.fillRect(px, py, t + 1, Math.max(1, t * 0.04));
    if (mx === 0 && my === 0) {
      var r = Math.max(1, t * 0.05);
      g.fillStyle = 'rgba(224,244,255,.34)';
      g.beginPath(); g.arc(px + t * 0.12, py + t * 0.12, r, 0, 6.3); g.fill();
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.beginPath(); g.arc(px + t * 0.12, py + t * 0.12 + r * 0.6, r * 0.7, 0, 6.3); g.fill();
    }
    // la grille d'aeration : une case sur onze, trois fentes
    if (n % 11 === 0) {
      g.fillStyle = 'rgba(8,14,22,.36)';
      for (var k = 0; k < 3; k++) {
        g.fillRect(px + t * 0.28, py + t * (0.34 + k * 0.12), t * 0.44, Math.max(1, t * 0.05));
      }
    }
    return;
  }

  /* NEIGE : elle n'a ni joint ni couture — c'est une matiere SANS structure, et c'est
   * precisement ce qui la distingue. Ce qu'on dessine, c'est ce que le vent y laisse :
   * des congeres en bandes molles, plus claires que le fond, et quelques cristaux qui
   * accrochent le jour. */
  if (st === 'neige') {
    g.fillStyle = 'rgba(255,255,255,.22)';
    var o = ((n >>> 3) % 100) / 100;
    g.beginPath();
    g.ellipse(px + t * (0.2 + o * 0.6), py + t * (0.3 + ((n >>> 9) % 60) / 100),
      t * 0.42, t * 0.13, (n % 7) * 0.2, 0, 6.3);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.66)';
    for (var j = 0; j < 2; j++) {
      var a2 = ((n >>> (j * 6 + 2)) % 100) / 100, b2 = ((n >>> (j * 8 + 5)) % 100) / 100;
      g.fillRect(px + a2 * t * 0.86, py + b2 * t * 0.86,
        Math.max(1, t * 0.045), Math.max(1, t * 0.045));
    }
  }
}

/** La FACE du mur — celle qu'on voit de trois quarts. Meme matiere que le sol, mais
 *  verticale : les joints y sont horizontaux, les rivets y courent en ligne. */
function djMurTexture(g, P, x, y, px, py, t, h, n) {
  var st = P.style;
  if (st === 'ruines') {
    g.fillStyle = 'rgba(214,206,236,.12)';
    for (var i = 1; i < 3; i++) g.fillRect(px, py + h * (i / 3), t + 1, Math.max(1, t * 0.03));
    if ((x & 1) === 0) g.fillRect(px + t * 0.5, py + h / 3, Math.max(1, t * 0.03), h / 3);
    return;
  }
  if (st === 'centrale') {
    g.fillStyle = 'rgba(190,220,255,.11)';
    g.fillRect(px, py + h * 0.42, t + 1, Math.max(1, t * 0.04));
    var r = Math.max(1, t * 0.045);
    g.fillStyle = 'rgba(224,244,255,.30)';
    for (var k = 0; k < 2; k++) {
      g.beginPath();
      g.arc(px + t * (0.24 + k * 0.5), py + h * 0.2, r, 0, 6.3);
      g.fill();
    }
    // LE CABLE : une case sur neuf porte une gaine qui descend le long de la tole. C'est
    // ce qui dit « centrale » plutot que « hangar ».
    if (n % 9 === 0) {
      g.strokeStyle = 'rgba(16,22,30,.5)';
      g.lineWidth = Math.max(1, t * 0.06);
      g.beginPath();
      g.moveTo(px + t * 0.7, py);
      g.quadraticCurveTo(px + t * 0.82, py + h * 0.5, px + t * 0.66, py + h);
      g.stroke();
    }
    return;
  }
  if (st === 'neige') {
    // la glace est FEUILLETEE : deux ou trois strates claires, jamais un aplat
    g.fillStyle = 'rgba(232,248,255,.16)';
    for (var s2 = 1; s2 < 3; s2++) {
      g.fillRect(px, py + h * (s2 / 3), t + 1, Math.max(1, t * 0.045));
    }
  }
}

/**
 * LE BORD DE LA PLATE-FORME, au Pilier celeste. C'est tout ce qui remplace le mur : une
 * arete claire la ou la pierre s'arrete, et son EPAISSEUR qui plonge dans le vide du
 * cote sud — celui qu'on voit, puisque la vue est de trois quarts.
 *
 * Sans l'epaisseur, le sol flotte comme un autocollant sur le ciel : c'est la seule
 * chose qui donne de la matiere a une plate-forme suspendue.
 */
function djBordVide(g, e, P, x, y, px, py, t, vis) {
  var N = djLibre(e.carte, x, y - 1), S = djLibre(e.carte, x, y + 1);
  var E = djLibre(e.carte, x + 1, y), W = djLibre(e.carte, x - 1, y);
  if (N && S && E && W) return;                       // en plein milieu : rien a border
  var ep = Math.max(2, t * 0.28);
  if (!S) {
    var gr = g.createLinearGradient(0, py + t, 0, py + t + ep);
    gr.addColorStop(0, djRgb(P.terre || P.sol, vis ? -18 : -40));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(px, py + t, t + 1, ep);
  }
  g.fillStyle = vis ? 'rgba(255,250,224,.38)' : 'rgba(200,215,240,.12)';
  var f = Math.max(1, t * 0.06);
  if (!N) g.fillRect(px, py, t + 1, f);
  if (!S) g.fillRect(px, py + t - f, t + 1, f);
  if (!W) g.fillRect(px, py, f, t + 1);
  if (!E) g.fillRect(px + t - f, py, f, t + 1);
}

/* ------------------------------------------------------------------ l'herbe ---
 * UNE FORET N'A PAS DE CASES. Celle-ci en montrait : un vert tire au sort PAR CASE
 * (`(n % 15) - 7`), une plaque de terre clippee dans SA case, et la lumiere de la
 * canopee posee en `fillRect` sur la case entiere. Trois motifs cales sur la grille,
 * donc trois damiers superposes — d'ou le carrelage vert qu'on voyait, et les grands
 * rectangles clairs qui traversaient la salle.
 *
 * Tout passe desormais par `djTaches` : les nappes d'herbe, les plaques de terre et les
 * trouees de lumiere vivent sur des carreaux de deux a quatre cases, debordent largement
 * dessus, et se redessinent identiques chez chaque voisin. Reste par case ce qui est
 * assez petit pour ne pas faire motif : les brins et le decor.
 */
/**
 * LA TERRE BATTUE — la rue du bourg. Ce n'est pas de l'herbe plus foncee : c'est une
 * autre matiere, et c'est a ca qu'on la reconnait. Un sol LISSE (l'herbe est faite de
 * nappes qui se chevauchent), des ornieres dans le sens de la marche, et des cailloux.
 *
 * ET SES BORDS SONT RONGES PAR L'HERBE. Une rue aux aretes droites se lit comme un
 * carrelage ; ce sont les touffes qui debordent dessus qui en font un chemin que des
 * pieds ont creuse. On les pose du cote ou il y a vraiment de l'herbe, sinon le milieu
 * d'une avenue aurait des bords partout.
 */
function djTerre(g, e, P, x, y, px, py, t, vis) {
  var n = djH2(x, y);
  var f = vis ? 1 : (P.nuit || 0.34);
  var sol = [P.terre[0] * f, P.terre[1] * f, P.terre[2] * f];
  var herbe = [P.sol[0] * f, P.sol[1] * f, P.sol[2] * f];
  g.fillStyle = djRgb(sol, ((n % 9) - 4));
  g.fillRect(px, py, t + 1, t + 1);
  g.save();
  g.beginPath(); g.rect(px, py, t + 1, t + 1); g.clip();
  // 1. LES ORNIERES : deux passages plus sombres, fixes, dans le sens de la rue.
  for (var o = 0; o < 2; o++) {
    var oy2 = ((n >>> (o * 6)) % 100) / 100;
    g.fillStyle = djRgba(sol, -14, 0.5);
    g.fillRect(px, py + t * (0.18 + oy2 * 0.6), t + 1, Math.max(1, t * 0.07));
  }
  // 2. LES CAILLOUX. Fixes eux aussi : une rue ne scintille pas d'une image a l'autre.
  for (var i = 0; i < 5; i++) {
    var a = ((n >>> (i * 5)) % 100) / 100, b = ((n >>> (i * 7 + 3)) % 100) / 100;
    var r = t * (0.025 + (((n >>> (i * 3)) % 30) / 100) * 0.05);
    g.fillStyle = djRgba(sol, 16 + (i % 3) * 8, 0.55);
    g.beginPath(); g.arc(px + a * t, py + b * t, r, 0, 6.3); g.fill();
  }
  // 3. L'HERBE QUI DEBORDE, du cote ou il y en a.
  var cotes = [[0, -1, 0, 0, t, 1], [0, 1, 0, t, t, 1], [-1, 0, 0, 0, 1, t], [1, 0, t, 0, 1, t]];
  cotes.forEach(function (c, k) {
    if (e.chemin.has((x + c[0]) + ',' + (y + c[1]))) return;
    if (!djLibre(e.carte, x + c[0], y + c[1])) return;
    for (var j = 0; j < 4; j++) {
      var m = (n >>> (k * 4 + j)) % 100;
      var cx = c[4] === 1 ? c[2] : (m / 100) * t;
      var cy = c[5] === 1 ? c[3] : (m / 100) * t;
      g.fillStyle = djRgba(herbe, -6, 0.5);
      g.beginPath(); g.arc(px + cx, py + cy, t * 0.09, 0, 6.3); g.fill();
    }
  });
  g.restore();
}

function djHerbe(g, e, P, x, y, px, py, t, vis) {
  var n = djH2(x, y);
  var f = vis ? 1 : (P.nuit || 0.34);
  var sol = [P.sol[0] * f, P.sol[1] * f, P.sol[2] * f];
  var terre = [P.terre[0] * f, P.terre[1] * f, P.terre[2] * f];
  var force = vis ? 1 : 0.45;
  g.fillStyle = djRgb(sol, 0);
  g.fillRect(px, py, t + 1, t + 1);
  g.save();
  g.beginPath(); g.rect(px, py, t + 1, t + 1); g.clip();

  // 1. LES NAPPES D'HERBE. Larges, faibles, et nombreuses a se chevaucher : c'est le
  // chevauchement qui fait la douceur, pas un degrade — on en dessine des centaines par
  // image, un `createRadialGradient` par nappe couterait la fluidite.
  djTaches(x, y, t, 2, 2.9, function (cx, cy, m) {
    var r = t * (0.85 + ((m >>> 4) % 110) / 100);
    if (cx + r < 0 || cx - r > t + 1 || cy + r < 0 || cy - r > t + 1) return;
    var d = (((m >>> 15) % 15) - 7) * force;
    // la TEINTE varie comme la clarte : de l'herbe rase doree a la mousse bleu-vert.
    // Un sol d'un seul vert plus ou moins clair se lit comme du feutre de billard.
    var ch = (((m >>> 22) % 19) - 8) * force;
    g.fillStyle = djRgba([sol[0] + ch, sol[1] + ch * 0.2, sol[2] - ch * 0.6], d, 0.5);
    g.beginPath(); g.arc(px + cx, py + cy, r, 0, 6.3); g.fill();
  });

  // 2. LES PLAQUES DE TERRE. Une pelouse parfaite n'existe pas — mais une ellipse brune
  // bien opaque par case se lisait comme un galet pose la. Elles sont donc rares, molles
  // et bordees d'un halo : un sol use, pas un objet.
  djTaches(x + 97, y + 41, t, 4, 2.2, function (cx, cy, m) {
    if ((m % 5) > 1) return;
    var r = t * (0.55 + ((m >>> 6) % 80) / 100);
    if (cx + r * 1.25 < 0 || cx - r * 1.25 > t + 1) return;
    if (cy + r * 1.25 < 0 || cy - r * 1.25 > t + 1) return;
    g.fillStyle = djRgba(terre, 0, 0.16);
    g.beginPath(); g.arc(px + cx, py + cy, r * 1.25, 0, 6.3); g.fill();
    g.fillStyle = djRgba(terre, ((m >>> 12) % 11) - 5, 0.4);
    g.beginPath();
    g.ellipse(px + cx, py + cy, r, r * 0.78, (m % 7) / 2, 0, 6.3);
    g.fill();
  });

  if (vis) {
    /* 3. LES BRINS, un par un. Ils etaient six, fins et a 22 % d'opacite : sur un sol
     * clair, un voile gris. Ils sont douze, PLEINS, en deux tons — le clair et le
     * sombre se repondent et c'est ce qui donne de l'herbe plutot qu'une teinte. Assez
     * petits pour qu'on ne les compte pas : a cette taille, une repetition par case ne
     * se lit plus comme une grille. */
    g.lineWidth = Math.max(1, t * 0.03);
    g.lineCap = 'round';
    // EN MODE RAPIDE, cinq brins au lieu de douze et pas de sous-bois : depuis qu'on
    // voit tout l'etage, CHAQUE case a l'ecran dessine son detail, et c'est la que la
    // facture se fait. Le commutateur doit pouvoir la rendre.
    var brins = DJ_EFFETS ? 12 : 5;
    for (var i = 0; i < brins; i++) {
      var a = ((n >>> (i * 3)) % 100) / 100, b = ((n >>> (i * 4 + 2)) % 100) / 100;
      var bx = px + a * t * 0.92 + t * 0.04, by = py + b * t * 0.86 + t * 0.1;
      var lb = t * (0.1 + ((n >>> (i + 5)) % 9) / 100);
      g.strokeStyle = (i % 3) ? 'rgba(138,204,98,.62)' : 'rgba(64,124,54,.6)';
      g.beginPath();
      g.moveTo(bx, by);
      g.quadraticCurveTo(bx + (((n >>> i) % 5) - 2) * t * 0.025, by - lb * 0.6,
        bx + (((n >>> i) % 5) - 2) * t * 0.055, by - lb);
      g.stroke();
    }
    /* UNE CASE SUR TROIS, et non sur sept : c'est la difference entre une foret et une
     * pelouse. Le sous-bois est ce qu'on regarde quand on marche, il ne peut pas etre
     * plus rare qu'un caillou de grotte. */
    // RAPIDE garde du sous-bois, deux fois plus rare : une foret sans rien au sol n'est
    // plus une foret, c'est le retour a l'aplat vert qu'on vient de quitter.
    if (n % (DJ_EFFETS ? 3 : 6) === 0) djDecor(g, e, x, y, px, py, t, n);

    // 4. LA LUMIERE DE LA CANOPEE. Des TROUEES, pas des cases : de larges disques doux
    // poses sur un carreau de trois, qui DERIVENT lentement — comme si les feuilles
    // bougeaient au-dessus. C'est la seule chose ici qui merite un degrade : une trouee
    // a bord net serait un projecteur.
    var T = Date.now() / 1000;
    var dx = Math.sin(T * 0.06) * 2.2, dy = Math.cos(T * 0.045) * 1.6;
    djTaches(x, y, t, 3, 2.6, function (cx, cy, m) {
      if ((m % 3) !== 0) return;
      var r = t * (1.1 + ((m >>> 8) % 90) / 100);
      var ox = px + cx + dx * t, oy = py + cy + dy * t;
      if (Math.abs(ox - px) > r + t || Math.abs(oy - py) > r + t) return;
      var lum = 0.055 + ((m >>> 18) % 60) / 1000;
      var gr = g.createRadialGradient(ox, oy, 0, ox, oy, r);
      gr.addColorStop(0, 'rgba(255,248,205,' + lum.toFixed(3) + ')');
      gr.addColorStop(0.55, 'rgba(255,248,205,' + (lum * 0.5).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(255,248,205,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(ox, oy, r, 0, 6.3); g.fill();
    });
  }
  g.restore();

  // pas de joint gris : dans l'herbe, une grille se verrait comme du carrelage
  if (!djLibre(e.carte, x, y - 1)) {
    var om = g.createLinearGradient(0, py, 0, py + t * 0.7);
    om.addColorStop(0, 'rgba(6,20,10,.62)');
    om.addColorStop(1, 'rgba(6,20,10,0)');
    g.fillStyle = om;
    g.fillRect(px, py, t + 1, t * 0.7);
  }
}

/* ===================================================== LE SOUS-BOIS =========
 * CE QUI FAIT UNE FORET LUXURIANTE se joue AU SOL, et il n'y avait presque rien : trois
 * motifs minuscules, une case sur sept, dessines au trait fin. A l'ecran, un aplat vert.
 * Une foret, c'est de la MATIERE — des fougeres qui montent a mi-case, des buissons
 * touffus, des champignons, un tronc couche, des racines qui courent. Six familles, une
 * case sur trois, et assez grandes pour qu'on les voie sans chercher.
 *
 * Elles se dessinent en COULEUR PLEINE et non en trait translucide : un trait a 50 %
 * d'opacite sur un sol clair ne fait qu'un voile gris.
 */
function djDecor(g, e, x, y, px, py, t, n) {
  var b = (e && e.biome) || 'grotte';
  g.save();
  g.translate(px + t / 2, py + t / 2);
  if (b === 'foret') {
    var k = (n >>> 11) % 6;
    if (k === 0) {
      // UN BOUQUET DE FLEURS. Par cinq : une fleur seule ressemble a une poussiere.
      var teintes = ['#fff6c0', '#ffc2dd', '#cfe0ff', '#ffd9a0'];
      var tf = teintes[(n >>> 5) % 4];
      for (var f = 0; f < 5; f++) {
        var fx = (((n >>> (f * 3)) % 16) - 8) / 10 * t * 0.3;
        var fy = (((n >>> (f * 4 + 2)) % 16) - 8) / 10 * t * 0.28;
        g.fillStyle = 'rgba(46,96,40,.75)';            // la tige, sinon la fleur flotte
        g.fillRect(fx - t * 0.008, fy, Math.max(1, t * 0.016), t * 0.08);
        g.fillStyle = tf;
        g.beginPath(); g.arc(fx, fy, Math.max(1.5, t * 0.05), 0, 6.3); g.fill();
      }
    } else if (k === 1 || k === 2) {
      // UNE FOUGERE, et c'est la plante qui dit « sous-bois ». Cinq frondes en eventail,
      // de la plus sombre a la plus claire : le volume vient de la, pas du contour.
      for (var q = 0; q < 5; q++) {
        var a2 = -1.35 + q * 0.62 + (((n >>> (q * 3)) % 9) - 4) / 40;
        var lg = t * (0.3 + ((n >>> (q * 4)) % 14) / 100);
        g.strokeStyle = q % 2 ? 'rgba(126,198,86,.95)' : 'rgba(78,148,58,.95)';
        g.lineWidth = Math.max(1.5, t * 0.055);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(0, t * 0.2);
        g.quadraticCurveTo(Math.sin(a2) * lg * 0.5, t * 0.2 - lg * 0.55,
          Math.sin(a2) * lg, t * 0.2 - lg);
        g.stroke();
      }
    } else if (k === 3) {
      // UN BUISSON : trois boules pleines, la plus haute la plus claire.
      for (var bl = 0; bl < 3; bl++) {
        var bx = (bl - 1) * t * 0.17, by = t * 0.12 - (bl === 1 ? t * 0.1 : 0);
        g.fillStyle = bl === 1 ? 'rgba(96,166,72,.95)' : 'rgba(62,128,54,.95)';
        g.beginPath(); g.arc(bx, by, t * (bl === 1 ? 0.2 : 0.16), 0, 6.3); g.fill();
      }
      g.fillStyle = 'rgba(150,210,110,.55)';
      g.beginPath(); g.arc(-t * 0.04, -t * 0.04, t * 0.1, 0, 6.3); g.fill();
    } else if (k === 4) {
      // DES CHAMPIGNONS, au pied de quelque chose : pied clair, chapeau sombre.
      for (var c2 = 0; c2 < 3; c2++) {
        var mx = (c2 - 1) * t * 0.14 + (((n >>> (c2 * 5)) % 7) - 3) / 100 * t;
        var mh = t * (0.09 + ((n >>> (c2 * 3)) % 6) / 100);
        g.fillStyle = 'rgba(232,222,196,.95)';
        g.fillRect(mx - t * 0.018, t * 0.1 - mh, Math.max(1, t * 0.036), mh);
        g.fillStyle = c2 === 1 ? 'rgba(198,92,72,.95)' : 'rgba(158,110,78,.95)';
        g.beginPath();
        g.ellipse(mx, t * 0.1 - mh, t * 0.062, t * 0.042, 0, Math.PI, 0);
        g.fill();
      }
    } else {
      // UN TRONC COUCHE, avec sa mousse dessus : c'est le detail qui date une foret.
      g.fillStyle = 'rgba(94,70,46,.95)';
      g.beginPath();
      g.ellipse(0, t * 0.06, t * 0.36, t * 0.095, (((n >>> 7) % 9) - 4) / 26, 0, 6.3);
      g.fill();
      g.fillStyle = 'rgba(74,54,36,.8)';
      g.beginPath();
      g.ellipse(t * 0.3, t * 0.06, t * 0.06, t * 0.075, 0, 0, 6.3);
      g.fill();
      g.fillStyle = 'rgba(104,176,84,.85)';
      g.beginPath();
      g.ellipse(-t * 0.06, t * 0.015, t * 0.22, t * 0.04, (((n >>> 7) % 9) - 4) / 26, 0, 6.3);
      g.fill();
    }
    g.restore();
    return;
  }
  var k = (n >>> 11) % 3;
  if (b === 'volcan') {
    g.strokeStyle = 'rgba(255,120,40,.5)';
    g.lineWidth = Math.max(1, t * 0.045);
    g.beginPath();
    g.moveTo(-t * 0.26, -t * 0.08 + k * 3);
    g.lineTo(-t * 0.04, t * 0.07);
    g.lineTo(t * 0.24, -t * 0.02);
    g.stroke();
  } else if (b === 'lac') {
    g.fillStyle = 'rgba(180,215,225,.16)';
    for (var i = 0; i < 2 + k; i++) {
      g.beginPath();
      g.ellipse((((n >>> (i * 3)) % 20) - 10) / 10 * t * 0.3,
        (((n >>> (i * 4 + 1)) % 20) - 10) / 10 * t * 0.3, t * 0.09, t * 0.06, 0, 0, 6.3);
      g.fill();
    }
  } else if (k === 2) {
    g.fillStyle = 'rgba(150,190,255,.24)';
    g.beginPath(); g.arc(0, 0, t * 0.09, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(120,160,220,.5)';
    g.fillRect(-t * 0.02, 0, t * 0.04, t * 0.1);
  } else {
    g.fillStyle = 'rgba(255,255,255,.055)';
    g.beginPath();
    g.ellipse(0, 0, t * 0.16, t * 0.1, (n % 6) / 2, 0, 6.3);
    g.fill();
  }
  g.restore();
}

/** UN PIEGE NE SE DESSINE QU'UNE FOIS DECLENCHE — sinon ce n'est plus un piege. Mais il
 *  reste affiche ensuite : on ne refait pas deux fois la meme erreur au meme endroit, et
 *  a deux, l'un previent l'autre sans avoir a parler. */
/**
 * UN OBJET POSE AU SOL. Un disque a la couleur de sa famille, sur une pastille sombre
 * qui le detache du decor — une baie verte sur l'herbe d'une foret ne se voit pas, et
 * un objet qu'on ne voit pas est un objet qu'on ne ramasse jamais.
 *
 * Il PALPITE, doucement : c'est la seule chose au sol qui bouge, et c'est ce qui le
 * distingue d'un caillou du decor a la moitie d'un ecran de distance.
 */
function djObjetRend(g, o, px, py, t, vis) {
  var f = djObjet(o);
  if (!f) return;
  var bat = 0.85 + 0.15 * Math.sin(Date.now() / 340 + px * 0.05);
  g.save();
  g.globalAlpha = vis ? 1 : 0.4;
  g.fillStyle = 'rgba(6,10,16,.55)';
  g.beginPath();
  g.ellipse(px + t / 2, py + t * 0.62, t * 0.26, t * 0.12, 0, 0, 6.3);
  g.fill();
  g.fillStyle = f.col;
  g.beginPath();
  g.arc(px + t / 2, py + t * 0.46, t * 0.19 * bat, 0, 6.3);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,.72)';
  g.lineWidth = Math.max(1, t * 0.035);
  g.stroke();
  /* LE PRIX EST SUR LA CASE, pas dans un menu. On decide de ramasser en marchant :
   * si le chiffre n'est pas la au moment du pas, il arrive trop tard. */
  if (o.prix && t >= 26) {
    g.font = '700 ' + Math.round(t * 0.26) + 'px ui-monospace,Menlo,monospace';
    g.textAlign = 'center';
    g.lineWidth = Math.max(2, t * 0.06);
    g.strokeStyle = 'rgba(6,10,16,.85)';
    g.strokeText(o.prix + 'P', px + t / 2, py + t * 0.95);
    g.fillStyle = '#e8cf62';
    g.fillText(o.prix + 'P', px + t / 2, py + t * 0.95);
    g.textAlign = 'left';
  }
  g.restore();
}

/* LE TAPIS DE LA BOUTIQUE. Une salle qui change de sol : c'est le seul indice qu'on
 * entre chez quelqu'un, et il doit se voir AVANT qu'on ait ramasse quoi que ce soit.
 * Il vire au ROUGE quand Kecleon se fache — on n'est plus dans une boutique, on est
 * dans une salle avec un monstre dedans. */
function djTapisRend(g, e, px, py, t, vis) {
  var fache = !!(e.boutique && e.boutique.fache);
  g.save();
  g.globalAlpha = vis ? (fache ? 0.3 : 0.22) : 0.12;
  g.fillStyle = fache ? '#8e2f2f' : '#3f6ea8';
  g.fillRect(px, py, t + 1, t + 1);
  g.globalAlpha = vis ? 0.28 : 0.12;
  g.strokeStyle = fache ? '#d98a8a' : '#cfe2f5';
  g.lineWidth = Math.max(1, t * 0.03);
  g.beginPath();
  g.moveTo(px, py + t / 2); g.lineTo(px + t, py + t / 2);
  g.moveTo(px + t / 2, py); g.lineTo(px + t / 2, py + t);
  g.stroke();
  g.restore();
}

/** UN TAS DE POKE. Des piecettes empilees, et le tas grossit avec la somme : on voit
 *  de loin si ca vaut le detour. */
function djSousRend(g, somme, px, py, t, vis) {
  var n = Math.max(2, Math.min(5, Math.round(somme / 30) + 1));
  var bat = 0.9 + 0.1 * Math.sin(Date.now() / 420 + px * 0.04);
  g.save();
  g.globalAlpha = vis ? 1 : 0.4;
  g.fillStyle = 'rgba(6,10,16,.5)';
  g.beginPath();
  g.ellipse(px + t / 2, py + t * 0.66, t * 0.24, t * 0.1, 0, 0, 6.3);
  g.fill();
  for (var i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? '#e8cf62' : '#c9a227';
    g.beginPath();
    g.ellipse(px + t / 2 + (i % 2 ? t * 0.05 : -t * 0.04),
      py + t * 0.6 - i * t * 0.07, t * 0.15 * bat, t * 0.07 * bat, 0, 0, 6.3);
    g.fill();
  }
  g.restore();
}

function djPiegeRend(g, pg, px, py, t, vis) {
  var d = DJ_PIEGES[pg.t] || { col: '#c0433a' };
  g.save();
  g.globalAlpha = vis ? 0.85 : 0.35;
  g.strokeStyle = d.col;
  g.lineWidth = Math.max(1.5, t * 0.05);
  g.beginPath();
  g.arc(px + t / 2, py + t / 2, t * 0.3, 0, 6.3);
  g.stroke();
  g.beginPath();
  g.moveTo(px + t * 0.32, py + t * 0.32);
  g.lineTo(px + t * 0.68, py + t * 0.68);
  g.moveTo(px + t * 0.68, py + t * 0.32);
  g.lineTo(px + t * 0.32, py + t * 0.68);
  g.stroke();
  g.restore();
}

function djEscalier(g, px, py, t, vis) {
  g.fillStyle = vis ? 'rgba(210,153,34,.92)' : 'rgba(90,69,20,.7)';
  g.fillRect(px + t * 0.16, py + t * 0.16, t * 0.68, t * 0.68);
  g.fillStyle = '#05070c';
  for (var i = 0; i < 3; i++) {
    g.fillRect(px + t * 0.22, py + t * 0.26 + i * t * 0.16, t * 0.56, t * 0.07);
  }
}

/* ------------------------------------------------------------------- le mur ---*/
/**
 * UN COIN NE S'ARRONDIT QUE LA OU LA ROCHE S'ARRETE. C'est tout l'auto-tuilage : un bloc
 * isole devient un galet, une paroi continue reste droite. Sans ca, une salle est un
 * quadrillage de carres identiques et l'oeil y lit un tableur, pas un decor.
 */
function djCheminBloc(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r[0], y);
  g.lineTo(x + w - r[1], y);
  if (r[1]) g.quadraticCurveTo(x + w, y, x + w, y + r[1]); else g.lineTo(x + w, y);
  g.lineTo(x + w, y + h - r[2]);
  if (r[2]) g.quadraticCurveTo(x + w, y + h, x + w - r[2], y + h); else g.lineTo(x + w, y + h);
  g.lineTo(x + r[3], y + h);
  if (r[3]) g.quadraticCurveTo(x, y + h, x, y + h - r[3]); else g.lineTo(x, y + h);
  g.lineTo(x, y + r[0]);
  if (r[0]) g.quadraticCurveTo(x, y, x + r[0], y); else g.lineTo(x, y);
  g.closePath();
}

var DJ_HAUT = 0.48;            // la hauteur d'un mur, en part de case

/* --------------------------------------------------------------- le feuillage ---
 * UN MUR DE FORET N'EST PAS UN BLOC. Reprendre la pierre en vert donnait des cubes de
 * gazon ; la premiere correction — cinq disques clairs par case sur une masse tres
 * sombre — donnait des BULLES DE SAVON : chaque bouquet se detachait tout seul sur du
 * noir, et la ou aucun ne tombait il restait un rectangle de masse nu.
 *
 * Deux choses le reparent. D'abord les bouquets appartiennent a la GRILLE LARGE
 * (`djTaches`, trois passes decalees) : ils traversent les bords, deux cases voisines
 * dessinent le meme bouquet au meme endroit, et la haie n'a plus de couture. Ensuite
 * chacun est fait de TROIS cercles et non d'un — un liseré sombre qui le detache de son
 * voisin, le corps, puis une calotte claire vers le haut. C'est ce qui fait un bouquet
 * de feuilles plutot qu'une pastille : de la lumiere sur le dessus, de l'ombre dessous.
 *
 * La lumiere vient DU CIEL et non d'une torche : la clarte d'un bouquet se lit a sa
 * HAUTEUR dans le mur, pas a son rang dans la boucle.
 */
/**
 * JUSQU'OU LE FEUILLAGE DEBORDE SUR LA RANGEE DU DESSUS — et c'est la question qui decide si un
 * chemin se voit ou non.
 *
 * Un bouquet doit mordre sur la rangee du dessus : c'est ce qui donne la profondeur a une
 * masse d'arbres. Mais la borne etait la MEME partout (`h + 0,6 case`, soit plus d'une
 * case au-dessus du bord), y compris quand la rangee du dessus est un CHEMIN : le
 * feuillage d'un mur repeignait alors la case de sol qui le precede, centre compris, et
 * un couloir disparaissait purement et simplement. Mesure avant correction, sur huit
 * etages : jusqu'a DOUZE POUR CENT des cases de sol a l'ecran avaient leur coeur
 * repeint, certaines entierement — et le voisinage type etait `###/.../###`, c'est-a-dire
 * un couloir.
 *
 * La borne depend donc du VOISIN DU NORD. Sur de la foret, on deborde largement : ce
 * qu'on recouvre est deja du feuillage. Sur du sol, on s'arrete a la hauteur du mur, tout
 * comme un mur de pierre — et c'est la que se joue la marge : `DJ_HAUT` vaut 0,48 quand
 * le centre de la case du dessus tombe a 0,50. Deux centiemes de case, et le chemin se
 * voit. Si un jour `DJ_HAUT` passe au-dessus de 0,5, il disparaitra de nouveau.
 */
function djDebord(carte, x, y, t) {
  var h = t * DJ_HAUT;
  return djLibre(carte, x, y - 1) ? h : h + t * 0.6;
}

function djFeuillage(g, e, P, x, y, px, py, t, vis) {
  var n = djH2(x, y), v = (n % 13) - 6, h = t * DJ_HAUT;
  var S = !djLibre(e.carte, x, y + 1);
  var f = vis ? 1 : (P.nuit || 0.45) * 0.95;
  var mur = [P.mur[0] * f, P.mur[1] * f, P.mur[2] * f];
  // HORS DE VUE, LE FEUILLAGE EST UNE SILHOUETTE. Les bouquets prennent la clarte de la
  // face eclairee : appliquee telle quelle au souvenir d'une case, elle rendait la foret
  // lointaine PLUS claire que la salle ou l'on se tient. Ce qu'on a deja vu se rappelle,
  // il ne s'eclaire pas.
  var fc = vis ? 1 : (P.nuit || 0.45) * 0.62;
  var face = [P.face[0] * fc, P.face[1] * fc, P.face[2] * fc];
  var ec = vis ? 1 : 0.35;
  // 1. la masse : elle remplit la case et un peu au-dessus, sans coin arrondi — c'est
  // le remplissage, il ne doit jamais se voir. Les bouquets la recouvrent entierement.
  g.fillStyle = djRgb(mur, v * ec);
  g.fillRect(px - 1, py - h, t + 3, t + h + 2);
  g.save();
  /* JUSQU'OU LE FEUILLAGE DEBORDE : voir `djDebord`, juste au-dessus. */
  var monte = djDebord(e.carte, x, y, t);
  /* LA FRANGE DU SOUS-BOIS descend un peu sur l'herbe, quand il y en a au sud : la
   * lisiere avait sinon le bord DROIT de la case. Elle appartient au MUR et non au sol —
   * les sols sont tous peints avant les murs, une frange posee par la case d'herbe se
   * faisait recouvrir dans la foulee. Un cinquieme de case, pas plus : le coeur de la
   * case d'en dessous (de 0,3 a 0,7) doit rester du chemin. */
  var frange = S ? 0 : t * 0.2;
  g.beginPath();
  g.rect(px - 1, py - monte, t + 3, t + monte + frange + 2);
  g.clip();
  // 2. le TRONC, une case sur cinq et seulement au bord sud : un tronc au milieu d'une
  // haie ne se verrait pas, et on l'aurait paye pour rien.
  if (!S && (n % 5) === 0) {
    g.fillStyle = vis ? 'rgb(74,54,36)' : 'rgb(30,23,16)';
    var lt = Math.max(2, t * 0.13);
    g.fillRect(px + t / 2 - lt / 2, py + t * 0.25, lt, t * 0.5);
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.fillRect(px + t / 2 - lt / 2, py + t * 0.25, lt * 0.35, t * 0.5);
  }
  // 3. LES CLAIRS ET LES SOMBRES DE LA CANOPEE, a l'echelle de plusieurs cases. Sans
  // eux, tous les bouquets sortaient de la meme fourchette de vert et la haie devenait
  // un champ de billes regulier — on avait remplace un damier par un papier bulle.
  var ombres = 0;
  djTaches(x + 7, y + 3, t, 3, 3.2, function (cx, cy, m) {
    ombres += (((m >>> 9) % 21) - 10) / 40
      * Math.max(0, 1 - (Math.abs(cx) + Math.abs(cy)) / (3.2 * t));
  });

  // 4. LES BOUQUETS. Deux grilles de grosses touffes, une de petites : c'est l'ECART
  // DES TAILLES qui fait une masse de feuillage, des disques de meme rayon ne font
  // jamais qu'un motif. Chaque touffe porte son ombre portee (decalee vers le bas, pas
  // un anneau : un anneau complet redessinait un filet sur toute la haie) et sa calotte
  // claire vers le ciel.
  var bouquet = function (petit) {
    return function (cx, cy, m) {
      var r = t * (petit ? 0.17 + ((m >>> 5) % 20) / 100 : 0.72 + ((m >>> 5) % 78) / 100);
      var ox = px + cx;
      var oy = py + cy - h * (0.08 + ((m >>> 11) % 74) / 100);
      // LE REJET EXACT. `djTaches` ecarte les carreaux trop loin sans connaitre le rayon
      // de la tache ; ici on le connait, et un bouquet qui ne touche pas la bande de
      // cette case ne doit pas couter trois remplissages. Sans ce tri on en dessinait
      // onze mille par image au lieu de deux mille — un iPad n'a pas ce budget.
      if (ox + r < px - 1 || ox - r > px + t + 2) return;
      if (oy + r < py - h - t * 0.6 || oy - r > py + t + 2) return;
      var haut = Math.max(0, Math.min(1, (py + t * 0.8 - oy) / (h + t * 0.8)));
      var lum = (-14 + haut * 22 + ((m >>> 20) % 11) + ombres * 16) * ec;
      /* LA TEINTE VARIE, PAS SEULEMENT LA CLARTE. Une foret d'un seul vert eclairci et
       * assombri se lit comme du papier peint : ce qui fait une masse d'arbres, c'est
       * que les feuilles au soleil tirent vers l'OR et celles a l'ombre vers le
       * BLEU-VERT. On decale donc le rouge et le bleu en sens inverse — deux lignes,
       * et la canopee cesse d'etre monochrome. */
      var chaud = (((m >>> 24) % 25) - 9) * ec;
      var ton = [face[0] + chaud, face[1] + chaud * 0.25, face[2] - chaud * 0.7];
      // EN MODE RAPIDE, le corps SEUL. L'ombre portee et la calotte claire sont ce qui
      // fait le relief, et ce sont aussi les deux tiers de la facture : une tablette qui
      // tire la langue rend une haie plate plutot qu'une image par demi-seconde.
      if (!petit && DJ_EFFETS) {
        g.fillStyle = djRgba(mur, -10 * ec, 0.8);
        g.beginPath(); g.arc(ox + r * 0.1, oy + r * 0.18, r * 1.06, 0, 6.3); g.fill();
      }
      g.fillStyle = djRgb(ton, lum - 8);
      g.beginPath(); g.arc(ox, oy, r, 0, 6.3); g.fill();
      if (!vis || petit || !DJ_EFFETS) return;
      g.fillStyle = djRgba(ton, lum + 11, 0.5);
      g.beginPath(); g.arc(ox, oy - r * 0.26, r * 0.66, 0, 6.3); g.fill();
    };
  };
  // UNE grille de grosses touffes, UNE de petites. Deux grilles de grosses couvraient
  // la meme masse deux fois pour un gain qu'on ne voit pas, et doublaient la facture.
  /* DE VRAIES COURONNES, ET NON DES BOULETTES. Les bouquets faisaient 0,4 case et se
   * posaient un par case : a l'ecran, une bouillie reguliere ou l'on ne distinguait
   * aucun arbre. Une couronne fait maintenant UNE A UNE CASE ET DEMIE et se pose sur un
   * carreau de DEUX cases — c'est la taille d'un arbre vu de dessus, et l'ombre portee
   * de chacune creuse une separation franche avec sa voisine. La petite grille, elle,
   * ne sert plus qu'a casser les bords. */
  djTaches(x, y, t, 2, 2.6, bouquet(false));
  if (DJ_EFFETS) djTaches(x + 61, y + 44, t, 1, 1.1, bouquet(true));
  if (frange && vis) {
    for (var bf = 0; bf < 3; bf++) {
      var fx2 = px + t * (0.18 + bf * 0.32) + (((n >>> (bf * 4)) % 11) - 5) / 50 * t;
      var fr = t * (0.11 + ((n >>> (bf * 5 + 1)) % 10) / 100);
      g.fillStyle = (bf % 2) ? djRgb(mur, 16) : djRgb(face, -34);
      g.beginPath(); g.arc(fx2, py + t * 0.99, fr, 0, 6.3); g.fill();
    }
  }
  if (vis) {
    // 4. quelques feuilles attrapent le jour — des eclats, pas une teinte de plus
    g.fillStyle = 'rgba(200,245,160,.18)';
    for (var j = 0; j < 4; j++) {
      var dx = ((n >>> (j * 6)) % 100) / 100, dy = ((n >>> (j * 7 + 2)) % 100) / 100;
      g.beginPath();
      g.ellipse(px + t * (0.18 + dx * 0.64), py + t * 0.3 - h * (0.3 + dy * 0.5),
        t * 0.085, t * 0.045, (n % 7) / 3, 0, 6.3);
      g.fill();
    }
  }
  g.restore();
  // 5. l'ombre portee du feuillage sur lui-meme : sans elle la masse reste plate
  if (!S) {
    var om = g.createLinearGradient(0, py + t * 0.3, 0, py + t);
    om.addColorStop(0, 'rgba(0,0,0,0)');
    om.addColorStop(1, 'rgba(4,14,8,.55)');
    g.fillStyle = om;
    g.fillRect(px - 1, py + t * 0.3, t + 3, t * 0.7);
  }
}

function djMur(g, e, P, x, y, px, py, t, vis) {
  /* LE MUR PEUT AVOIR UNE AUTRE FAMILLE QUE LE SOL (`murStyle`), et il n'y a qu'un
   * endroit du jeu ou c'est vrai : le BOURG. On y veut de l'herbe sous les pieds et de
   * la PIERRE autour — ce sont des maisons. Avec le seul `style`, le bourg herbeux
   * rendait ses boutiques en masses de feuillage : un village qui ressemble a un
   * bosquet, et l'on ne voyait pas qu'on entrait quelque part. */
  if ((P.murStyle || P.style) === 'foret') return djFeuillage(g, e, P, x, y, px, py, t, vis);
  // AU PILIER CELESTE, LE MUR N'EXISTE PAS. Ce qui borde la plate-forme est le CIEL —
  // c'est-a-dire `P.fond`, deja peint par la vue. On ne dessine donc RIEN, et c'est le
  // seul biome dans ce cas : une roche bleue serait une grotte repeinte, un vide est un
  // vide. Le bord se dessine du cote du SOL (`djBordVide`), ou il y a de la matiere.
  if ((P.murStyle || P.style) === 'pilier') return;
  var n = djH2(x, y), v = (n % 11) - 5, h = t * DJ_HAUT;
  var N = !djLibre(e.carte, x, y - 1), S = !djLibre(e.carte, x, y + 1);
  var E = !djLibre(e.carte, x + 1, y), W = !djLibre(e.carte, x - 1, y);
  var r = Math.max(2, t * 0.26);
  var coins = [(!N && !W) ? r : 0, (!N && !E) ? r : 0, (!S && !E) ? r : 0, (!S && !W) ? r : 0];
  g.fillStyle = vis ? djRgb(P.mur, v)
    : djRgb([P.mur[0] * 0.45, P.mur[1] * 0.45, P.mur[2] * 0.45], v * 0.4);
  djCheminBloc(g, px, py - h, t + 1, t + 1, coins);
  g.fill();
  if (vis) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; g.stroke(); }
  /* LA COIFFE DE NEIGE, ET ELLE COUVRE LE BLOC ENTIER. Elle ne prenait que le HAUT de
   * chaque case (46 %) : les blocs d'un meme mur se touchant, cela faisait une bande
   * blanche par rangee et la glace apparaissait entre deux — la congere se lisait comme
   * un CODE-BARRES, des rayures horizontales en travers de la carte. Mesure a l'ecran,
   * et c'est le genre de defaut qu'aucune relecture de code ne montre.
   *
   * Sur la case entiere, un mur devient une etendue blanche d'un seul tenant, et la
   * FACE garde sa glace : la neige se pose sur le dessus, la paroi reste bleue. C'est
   * exactement ce qu'on voit d'une congere, et c'est ce qui la separe d'une grotte. */
  if (vis && P.style === 'neige') {
    /* .28 ET NON .62 : a soixante pour cent de blanc, le dessus des blocs devenait
     * AUSSI CLAIR que le sol de neige — on ne distinguait plus un mur d'un couloir, ce
     * qui est la seule chose qu'un joueur doit lire sans y penser. Un SAUPOUDRAGE : la
     * glace reste bleue sous la neige. */
    g.fillStyle = 'rgba(246,253,255,.28)';
    djCheminBloc(g, px, py - h, t + 1, t + 1, coins);
    g.fill();
  }
  if (!S) {
    var gr = g.createLinearGradient(0, py + t - h, 0, py + t);
    if (vis) {
      gr.addColorStop(0, djRgb(P.face, v));
      gr.addColorStop(0.5, djRgb(P.mur, v + 14));
      gr.addColorStop(1, djRgb(P.mur, v - 8));
    } else {
      gr.addColorStop(0, djRgb([P.mur[0] * 0.7, P.mur[1] * 0.7, P.mur[2] * 0.7], v));
      gr.addColorStop(1, djRgb([P.mur[0] * 0.4, P.mur[1] * 0.4, P.mur[2] * 0.4], v));
    }
    g.fillStyle = gr;
    djCheminBloc(g, px, py + t - h, t + 1, h + 1, [0, 0, !E ? r * 0.6 : 0, !W ? r * 0.6 : 0]);
    g.fill();
    g.fillStyle = vis ? 'rgba(200,225,255,.26)' : 'rgba(140,170,210,.07)';
    g.fillRect(px, py + t - h, t + 1, Math.max(1, t * 0.05));
    if (vis) djMurTexture(g, P, x, y, px, py + t - h, t, h, n);
    if (vis) {
      g.strokeStyle = 'rgba(0,0,0,.22)';
      g.lineWidth = Math.max(1, t * 0.03);
      for (var i = 0; i < 2; i++) {
        var a = ((n >>> (i * 6)) % 100) / 100;
        g.beginPath();
        g.moveTo(px + a * t, py + t - h + h * 0.2);
        g.lineTo(px + a * t + t * 0.1, py + t - h * 0.1);
        g.stroke();
      }
    }
  }
}

/* ----------------------------------------------------------------- l'eau ---
 * LA MARE SE PEINT D'UN SEUL TENANT, jamais case par case. Une onde calculee par case se
 * recoupe a chaque jointure : on voyait la grille a travers l'eau. Ici on decoupe la
 * forme entiere, puis on fait courir les ondes EN COORDONNEES D'ECRAN par-dessus — elles
 * traversent la mare sans savoir ou sont les cases.
 */
/* ----------------------------------------------------------------- l'eau ---
 * UNE EAU CLAIRE SE VOIT AU TRAVERS, et c'est la seule chose qui la distingue d'une
 * flaque de peinture. Celle-ci etait un APLAT : une dalle turquoise opaque, deux bandes
 * pales qui glissaient dessus en guise de vagues, et un bord qui suivait la grille au
 * pixel pres. On ne voyait ni fond, ni rive, ni profondeur.
 *
 * Quatre couches, du bas vers le haut, et chacune repond a une de ces absences :
 *
 *   1. LE FOND — du sable et des galets, peints en plein. C'est lui qu'on apercoit.
 *   2. L'EAU, en TRANSPARENCE, et plus dense au large qu'au bord : une case qui touche
 *      la terre est un haut-fond, on y voit presque le sable ; au milieu, l'eau se
 *      ferme. C'est cette difference qui fait une MARE et non une piscine.
 *   3. LES CAUSTIQUES ET LES ONDES — la lumiere qui danse au fond, et quelques rides.
 *      Les caustiques etaient a onze centiemes d'opacite : invisibles.
 *   4. LE RIVAGE — une frange claire et de l'ecume sur les cotes qui touchent la terre.
 *
 * La lave, elle, est OPAQUE (`P.opaque`) : on ne regarde pas au fond d'une coulee.
 */
function djMare(g, e, P, cases, ox, oy, t) {
  var T = Date.now() / 1000;
  var minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
  g.save();
  g.beginPath();
  cases.forEach(function (c) {
    var px = ox + c[0] * t, py = oy + c[1] * t;
    g.rect(px, py, t + 1, t + 1);
    if (px < minx) minx = px;
    if (py < miny) miny = py;
    if (px + t > maxx) maxx = px + t;
    if (py + t > maxy) maxy = py + t;
  });
  g.clip();
  var clair = cases.some(function (c) { return c[2]; });
  var f = clair ? 1 : 0.34;
  var fond = P.fondEau || [110, 112, 118];

  // 1. LE FOND. Du sable, puis des galets tires du rang de la case : ils ne bougent pas
  //    d'une image a l'autre, c'est le fond qui est fixe et l'eau qui passe dessus.
  g.fillStyle = djRgb([fond[0] * f, fond[1] * f, fond[2] * f], 0);
  g.fillRect(minx - t, miny - t, maxx - minx + t * 2, maxy - miny + t * 2);
  if (clair && !P.opaque) {
    cases.forEach(function (c) {
      var n = djH2(c[0] * 3 + 5, c[1] * 7 + 2);
      for (var k = 0; k < 3; k++) {
        var gx = ox + c[0] * t + ((n >>> (k * 5)) % 90) / 100 * t + t * 0.05;
        var gy = oy + c[1] * t + ((n >>> (k * 6 + 3)) % 90) / 100 * t + t * 0.05;
        g.fillStyle = (k % 2) ? djRgba(fond, 22, 0.55) : djRgba(fond, -20, 0.45);
        g.beginPath();
        g.ellipse(gx, gy, t * 0.055, t * 0.04, (n % 7) / 2, 0, 6.3);
        g.fill();
      }
    });
  }

  // 2. L'EAU, case par case, PLUS DENSE AU LARGE. Une case qui touche la terre est un
  //    haut-fond : on y voit le sable. Deux niveaux suffisent — le troisieme ne se
  //    verrait pas et couterait un parcours de plus.
  var bord = function (x, y) {
    return !djLiquide(e, x - 1, y) || !djLiquide(e, x + 1, y)
      || !djLiquide(e, x, y - 1) || !djLiquide(e, x, y + 1);
  };
  cases.forEach(function (c) {
    var px = ox + c[0] * t, py = oy + c[1] * t;
    var peu = bord(c[0], c[1]);
    /* 0,58 au haut-fond et non 0,42 : sous le plein jour d'une foret, a 0,42 le sable
     * reprenait le dessus et le bord de la mare virait au gris pale — on ne lisait plus
     * de l'eau. On voit encore le fond, mais c'est l'eau qui commande. */
    var a = P.opaque ? 1 : (peu ? 0.58 : 0.9);
    // le haut-fond tire vers l'eau claire, mais D'UN QUART seulement : a moitie, il
    // virait au blanc des que la lumiere du jour passait dessus.
    var col = peu ? [P.eau[0] * 0.75 + P.eauClair[0] * 0.25,
      P.eau[1] * 0.75 + P.eauClair[1] * 0.25,
      P.eau[2] * 0.75 + P.eauClair[2] * 0.25] : P.eau;
    g.fillStyle = djRgba([col[0] * f, col[1] * f, col[2] * f], 0, a);
    g.fillRect(px, py, t + 1, t + 1);
  });

  if (clair) {
    // 3. LES CAUSTIQUES : les mailles de lumiere qui dansent au fond. C'est ce qui
    //    donne sa transparence a l'eau ; a onze centiemes elles n'existaient pas.
    g.globalCompositeOperation = 'lighter';
    // douze centiemes, et fines : en mode additif, au-dela elles virent au blanc et la
    // mare devient un store venitien.
    g.strokeStyle = 'rgba(' + P.eauClair.join(',') + ',.12)';
    g.lineWidth = Math.max(1, t * 0.03);
    for (var cy = miny - t; cy <= maxy + t; cy += t * 0.62) {
      g.beginPath();
      for (var cx = minx - t; cx <= maxx + t; cx += Math.max(5, t / 5)) {
        var yy = cy + Math.sin(cx / (t * 0.8) + T * 1.7 + cy / (t * 1.6)) * t * 0.13;
        if (cx === minx - t) g.moveTo(cx, yy); else g.lineTo(cx, yy);
      }
      g.stroke();
    }
    // LES REFLETS DU CIEL : quelques eclats courts qui scintillent. Sans eux la surface
    // n'accroche jamais la lumiere, et une eau qui n'accroche rien parait mate.
    for (var s2 = 0; s2 < 14; s2++) {
      var bx = minx + ((s2 * 197) % Math.max(1, maxx - minx));
      var by = miny + ((s2 * 131) % Math.max(1, maxy - miny));
      var vif = 0.5 + 0.5 * Math.sin(T * 2.2 + s2 * 1.7);
      g.fillStyle = 'rgba(255,255,255,' + (0.04 + vif * 0.12).toFixed(3) + ')';
      g.beginPath();
      g.ellipse(bx, by + Math.sin(T + s2) * t * 0.06, t * 0.12, t * 0.022, 0, 0, 6.3);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';

    // 4. LES ONDES : deux, larges et douces. Il y en avait trois, plus opaques : a
    //    l'ecran ca faisait des bandes horizontales qui glissaient, pas des rides.
    for (var i = 0; i < 2; i++) {
      var vit = 8 + i * 6, amp = t * (0.1 + i * 0.05), ep = t * (0.12 + i * 0.05);
      g.fillStyle = 'rgba(' + P.eauClair.join(',') + ',' + (0.07 + i * 0.03) + ')';
      g.beginPath();
      var yb = miny + ((T * vit + i * 137) % (maxy - miny + t * 2)) - t;
      g.moveTo(minx - t, yb);
      for (var px2 = minx - t; px2 <= maxx + t; px2 += Math.max(6, t / 4)) {
        g.lineTo(px2, yb + Math.sin(px2 / (t * 1.6) + T * (1.1 + i * 0.3)) * amp);
      }
      g.lineTo(maxx + t, yb + ep);
      for (var px3 = maxx + t; px3 >= minx - t; px3 -= Math.max(6, t / 4)) {
        g.lineTo(px3, yb + ep + Math.sin(px3 / (t * 1.6) + T * (1.1 + i * 0.3)) * amp);
      }
      g.closePath();
      g.fill();
    }
  }
  g.restore();

  // 5. LE RIVAGE, dessine APRES le decoupage : il tient sur le bord, du cote de l'eau.
  //    Une frange claire d'abord — c'est le haut-fond qu'on voit par transparence —,
  //    l'ecume par-dessus.
  cases.forEach(function (c) {
    if (!c[2]) return;
    var x = c[0], y = c[1], px = ox + x * t, py = oy + y * t;
    var ep = Math.max(1, t * 0.05);
    var frange = 0.5 + 0.5 * Math.sin(T * 1.6 + x * 0.8 + y * 0.6);
    var terre = function (dx, dy) {
      return !djLiquide(e, x + dx, y + dy) && djLibre(e.carte, x + dx, y + dy);
    };
    /* L'OMBRE DE LA BERGE, du cote de l'eau. Sans elle la mare est POSEE sur le sol
     * comme un autocollant ; avec, elle est creusee dedans. C'est le meme role que
     * l'ombre de contact sous un mur, et ca coute quatre rectangles. */
    if (!P.opaque) {
      var ob = Math.max(2, t * 0.16);
      var gb;
      if (terre(0, -1)) {
        gb = g.createLinearGradient(0, py, 0, py + ob);
        gb.addColorStop(0, 'rgba(6,30,34,.45)'); gb.addColorStop(1, 'rgba(6,30,34,0)');
        g.fillStyle = gb; g.fillRect(px, py, t + 1, ob);
      }
      if (terre(-1, 0)) {
        gb = g.createLinearGradient(px, 0, px + ob, 0);
        gb.addColorStop(0, 'rgba(6,30,34,.38)'); gb.addColorStop(1, 'rgba(6,30,34,0)');
        g.fillStyle = gb; g.fillRect(px, py, ob, t + 1);
      }
      if (terre(1, 0)) {
        gb = g.createLinearGradient(px + t, 0, px + t - ob, 0);
        gb.addColorStop(0, 'rgba(6,30,34,.38)'); gb.addColorStop(1, 'rgba(6,30,34,0)');
        g.fillStyle = gb; g.fillRect(px + t - ob, py, ob, t + 1);
      }
    }
    g.fillStyle = P.ecume;
    // Douce, et elle respire : une ecume pleine opacite dessine un neon autour de la
    // mare et l'on ne voit plus que ce contour.
    g.globalAlpha = 0.26 + frange * 0.26;
    if (terre(0, -1)) g.fillRect(px, py, t + 1, ep);
    if (terre(0, 1)) g.fillRect(px, py + t - ep, t + 1, ep);
    if (terre(-1, 0)) g.fillRect(px, py, ep, t + 1);
    if (terre(1, 0)) g.fillRect(px + t - ep, py, ep, t + 1);
    g.globalAlpha = 1;
  });
}

/* --------------------------------------------------------------- la lumiere ---*/
function djLumiere(g, e, P, ox, oy, t, sources, vx, vy, vw, vh) {
  var l = document.createElement('canvas');
  l.width = Math.max(1, Math.round(vw));
  l.height = Math.max(1, Math.round(vh));
  var lg = l.getContext('2d');
  lg.fillStyle = P.ambiance;
  lg.fillRect(0, 0, l.width, l.height);
  lg.globalCompositeOperation = 'destination-out';
  var pose = function (px, py, r, force) {
    if (px < -r || py < -r || px > l.width + r || py > l.height + r) return;
    var gr = lg.createRadialGradient(px, py, 0, px, py, r);
    gr.addColorStop(0, 'rgba(0,0,0,' + force + ')');
    gr.addColorStop(0.55, 'rgba(0,0,0,' + force * 0.55 + ')');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    lg.fillStyle = gr;
    lg.beginPath(); lg.arc(px, py, r, 0, 6.3); lg.fill();
  };
  // LE VOILE SE RETIRE SUR TOUT CE QU'ON VOIT. A 7,5 cases de rayon il dessinait un
  // rond de lumiere au milieu d'un ecran qui en montre onze : maintenant qu'on voit tout
  // l'etage, la clarte doit aller jusqu'aux bords. Il reste une decroissance douce —
  // c'est elle qui donne du relief, pas la limite.
  var portee = DJ_TOUT_VU ? Math.max(vw, vh) / t * 1.15 : 7.5;
  sources.forEach(function (h) {
    // LA LUEUR SUIT LE PORTEUR. Posee sur la case entiere, elle restait plantee
    // derriere lui le temps du pas — un halo qui traine d'une case, tres visible depuis
    // que la camera glisse elle aussi.
    var oh = djOu(h);
    pose(ox + oh[0] * t + t / 2 - vx, oy + oh[1] * t + t / 2 - vy, t * portee, 1);
  });
  (e.feux || []).forEach(function (f) {
    var vac = 0.86 + Math.sin(Date.now() / 220 + f.x) * 0.12;
    pose(ox + f.x * t + t / 2 - vx, oy + f.y * t + t / 2 - vy, t * f.r * vac, 0.95);
  });
  g.drawImage(l, vx, vy);
  if (!DJ_EFFETS) return;
  // LE HALO CHAUD par-dessus : sans lui, une salle eclairee reste grise — on a retire du
  // noir, on n'a pas ajoute de feu.
  var c = document.createElement('canvas');
  c.width = l.width; c.height = l.height;
  var cg = c.getContext('2d');
  var halo = function (px, py, r, col) {
    if (px < -r || py < -r || px > c.width + r || py > c.height + r) return;
    var gr = cg.createRadialGradient(px, py, 0, px, py, r);
    gr.addColorStop(0, col);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    cg.fillStyle = gr;
    cg.beginPath(); cg.arc(px, py, r, 0, 6.3); cg.fill();
  };
  (e.feux || []).forEach(function (f) {
    var vac = 0.86 + Math.sin(Date.now() / 220 + f.x) * 0.12;
    halo(ox + f.x * t + t / 2 - vx, oy + f.y * t + t / 2 - vy, t * f.r * 1.1 * vac, f.col || P.torche);
  });
  sources.forEach(function (h) {
    halo(ox + h.x * t + t / 2 - vx, oy + h.y * t + t / 2 - vy, t * 3.6, P.lueur);
  });
  g.globalCompositeOperation = 'lighter';
  g.drawImage(c, vx, vy);
  g.globalCompositeOperation = 'source-over';
}

/**
 * LES RAYONS DE LA CANOPEE. C'est la chose qui dit « dehors » avant meme qu'on regarde
 * le sol : des faisceaux obliques, larges, tres pales, qui traversent l'ecran et
 * derivent d'un pas par seconde. Sans eux, un decor vert vu de haut reste une grotte
 * repeinte — on a beau y mettre des feuilles, rien ne dit qu'il y a un ciel au-dessus.
 *
 * Trois choses les rendent credibles et aucune ne coute cher : ils sont OBLIQUES (une
 * bande verticale se lirait comme un defaut d'affichage), ils ont des bords FONDUS des
 * deux cotes (un faisceau a bord net est un projecteur), et ils sont ADDITIFS — la
 * lumiere s'ajoute, elle ne repeint pas. Quatre bandes suffisent ; au-dela on obtient un
 * store venitien.
 */
function djRayons(g, vx, vy, vw, vh) {
  var T = Date.now() / 1000;
  var diag = Math.sqrt(vw * vw + vh * vh);
  g.save();
  g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
  g.globalCompositeOperation = 'lighter';
  g.translate(vx + vw / 2, vy + vh / 2);
  g.rotate(-0.52);                                   // ~30 degres : le soleil est de biais
  for (var i = 0; i < 4; i++) {
    var large = vw * (0.055 + (i % 2) * 0.045);
    // la derive : lente, et pas la meme pour chaque bande, sinon l'ensemble glisse d'un bloc
    var cx = ((T * (5 + i * 2) + i * 311) % (diag * 1.6)) - diag * 0.8;
    var force = 0.085 + 0.035 * Math.sin(T * 0.4 + i);
    var gr = g.createLinearGradient(cx - large, 0, cx + large, 0);
    gr.addColorStop(0, 'rgba(255,250,205,0)');
    gr.addColorStop(0.5, 'rgba(255,250,205,' + force.toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(255,250,205,0)');
    g.fillStyle = gr;
    g.fillRect(cx - large, -diag, large * 2, diag * 2);
  }
  g.restore();
}

function djParticules(g, e, vx, vy, vw, vh) {
  if (!DJ_POUSSIERE.length) {
    for (var i = 0; i < 70; i++) {
      DJ_POUSSIERE.push({ x: Math.random(), y: Math.random(), r: 0.4 + Math.random() * 1.4,
        v: 0.1 + Math.random() * 0.5, p: Math.random() * 6.28 });
    }
    for (var j = 0; j < 36; j++) {
      DJ_BRAISES.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.3,
        v: 0.25 + Math.random() * 0.7, p: Math.random() * 6.28 });
    }
  }
  var T = Date.now() / 1000;
  g.save();
  g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
  DJ_POUSSIERE.forEach(function (p) {
    var x = vx + ((p.x + Math.sin(T * p.v + p.p) * 0.02) % 1) * vw;
    var y = vy + ((p.y + T * p.v * 0.012) % 1) * vh;
    g.fillStyle = 'rgba(255,230,190,' + (0.05 + 0.09 * (1 + Math.sin(T * 2 + p.p)) / 2) + ')';
    g.beginPath(); g.arc(x, y, p.r, 0, 6.3); g.fill();
  });
  // LE POLLEN DERIVE, il ne tombe pas : c'est ce qui distingue une foret au soleil d'une
  // cave poussiereuse. Meme reserve de particules, autre mouvement et autre couleur.
  if (e.biome === 'foret') {
    DJ_BRAISES.forEach(function (p) {
      var x = vx + ((p.x + T * p.v * 0.014 + Math.sin(T * p.v * 0.8 + p.p) * 0.04) % 1) * vw;
      var y = vy + ((p.y + Math.sin(T * p.v * 0.5 + p.p * 2) * 0.05 + 1) % 1) * vh;
      g.fillStyle = 'rgba(255,252,205,' + (0.18 + 0.30 * (1 + Math.sin(T * 1.6 + p.p)) / 2) + ')';
      g.beginPath(); g.arc(x, y, p.r * 0.8, 0, 6.3); g.fill();
    });
  }
  // LES BRAISES MONTENT — et c'est le seul detail qui dit « chaud » sans couleur.
  if (e.biome === 'volcan') {
    DJ_BRAISES.forEach(function (p) {
      var x = vx + ((p.x + Math.sin(T * p.v * 1.5 + p.p) * 0.03) % 1) * vw;
      var y = vy + vh - (((T * p.v * 0.09 + p.y) % 1) * vh);
      g.fillStyle = 'rgba(255,' + Math.round(120 + 90 * Math.sin(T + p.p)) + ',60,'
        + (0.22 + 0.32 * (1 + Math.sin(T * 3 + p.p)) / 2) + ')';
      g.beginPath(); g.arc(x, y, p.r, 0, 6.3); g.fill();
    });
  }
  g.restore();
}

/**
 * LE TEXTE DE L'ENTETE — etage, gardien, meteo. Il vit ICI parce qu'il y a DEUX ecrans
 * qui l'affichent (l'arcade et la page de l'ami) : ecrit deux fois, il aurait diverge au
 * premier ajout, et c'est exactement ce qui vient d'arriver a la plaque du bas.
 *
 * LA METEO Y FIGURE parce que le journal DEFILE : la ligne « il pleut » est poussee par
 * trois lignes de combat, et l'on se retrouve a taper vingt pour cent moins fort sans
 * plus rien avoir sous les yeux pour l'expliquer.
 */
function djEnteteTexte(e) {
  if (!e) return '';
  var m = (e.meteo && typeof DJ_METEOS !== 'undefined') ? DJ_METEOS[e.meteo] : null;
  /* L'ARGENT EST DANS L'ENTETE et non sur la plaque du bas : il appartient a
   * l'EQUIPE, pas a un heros, et la plaque est coupee en deux moities qui portent
   * chacune un Pokemon. L'y mettre l'aurait affiche deux fois, ou pire, d'un seul cote.
   * L'ARDOISE se montre a cote, et en toutes lettres : c'est le seul chiffre du jeu
   * qui declenche un combat si on l'oublie. */
  var du = (typeof djDoit === 'function') ? djDoit(e) : 0;
  /* AU VILLAGE, L'ENTETE DIT L'ENDROIT ET L'HEURE — pas « ETAGE 0 », qui ne voulait rien
   * dire et qui etait la seule chose qu'on lisait en arrivant. Un village a plusieurs
   * lieux a besoin qu'on sache ou l'on est sans compter les portes. */
  if (e.ville) {
    var quand = e.heure === 'nuit' ? 'NUIT' : e.heure === 'soir' ? 'SOIR' : 'JOUR';
    return String(e.lieuNom || 'LE BOURG').toUpperCase() + ' · ' + quand
      + ' · ' + Math.round((e.sauveVille && e.sauveVille.argent) || e.argent || 0) + ' P';
  }
  return 'ÉTAGE ' + e.etage
    + (e.boss && e.boss.pv > 0 ? ' · ' + String(e.boss.nom).toUpperCase() : '')
    + (m ? ' · ' + m.nom.toUpperCase() : '')
    + ' · ' + Math.round(e.argent || 0) + ' P'
    + (du ? ' · ' + du + ' P DUS' : '');
}

/* ================================================== LA METEO, A L'ECRAN ======
 * Un etage sur quatre. Elle DOIT se voir, sinon c'est un bug de degats : on tape, ca ne
 * rend pas ce qu'on attend, et rien ne l'explique. Deux couches, et la seconde est celle
 * qui parle :
 *
 *   — UNE TEINTE, tres legere (6 %). Plus franche, elle se battrait avec l'etalonnage du
 *     biome, qui est deja une couleur posee sur toute la vue ;
 *   — CE QUI TOMBE. La pluie en traits obliques, la grele en petits grains, le sable en
 *     traits couches et rapides. Le soleil, lui, ne tombe pas : il ECRASE — deux bandes
 *     chaudes qui respirent, et rien d'autre.
 *
 * On reprend la reserve de particules du decor (`DJ_POUSSIERE`) : soixante-dix points
 * deja tires, il n'y a rien a allouer par image.
 */
function djMeteoRend(g, e, vx, vy, vw, vh) {
  var m = (e && e.meteo && typeof DJ_METEOS !== 'undefined') ? DJ_METEOS[e.meteo] : null;
  if (!m) return;
  var T = Date.now() / 1000;
  g.save();
  g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
  // LA TEINTE, a dix pour cent. A six, elle disparaissait sous l'etalonnage du biome —
  // une foret est deja un ecran vert, et un voile bleu plus leger qu'elle ne se voit pas.
  g.fillStyle = 'rgba(' + m.teinte[0] + ',' + m.teinte[1] + ',' + m.teinte[2] + ',0.10)';
  g.fillRect(vx, vy, vw, vh);

  if (e.meteo === 'soleil') {
    /* LE SOLEIL NE TOMBE PAS — et c'est precisement ce qui le rendait INVISIBLE. Un
     * voile chaud de dix pour cent sur une foret, qui est deja un ecran vert etalonne,
     * ne se distingue pas d'un etage sans meteo : on tapait vingt pour cent plus fort
     * (ou moins) sans rien avoir a l'ecran pour le dire.
     *
     * Il lui faut donc une FORME, pas seulement une couleur : quatre colonnes de
     * lumiere en biais, larges, qui respirent lentement — et un voile plus franc en
     * haut. C'est ce qu'on reconnait d'un plein soleil vu d'en haut. */
    var chaud = g.createLinearGradient(vx, vy, vx, vy + vh);
    var f = 0.26 + 0.05 * Math.sin(T * 0.7);
    chaud.addColorStop(0, 'rgba(255,212,132,' + f.toFixed(3) + ')');
    chaud.addColorStop(0.7, 'rgba(255,212,132,0.02)');
    g.fillStyle = chaud;
    g.fillRect(vx, vy, vw, vh);
    var diag = Math.max(vw, vh) * 1.5;
    g.save();
    g.translate(vx + vw / 2, vy + vh / 2);
    g.rotate(-0.42);
    for (var k = 0; k < 4; k++) {
      var cxk = (k - 1.5) * vw * 0.34;
      var large = vw * (0.075 + 0.025 * Math.sin(T * 0.5 + k));
      var force = 0.19 + 0.06 * Math.sin(T * 0.45 + k * 1.7);
      var gr = g.createLinearGradient(cxk - large, 0, cxk + large, 0);
      gr.addColorStop(0, 'rgba(255,238,180,0)');
      gr.addColorStop(0.5, 'rgba(255,238,180,' + force.toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(255,238,180,0)');
      g.fillStyle = gr;
      g.fillRect(cxk - large, -diag, large * 2, diag * 2);
    }
    g.restore();
    g.restore();
    return;
  }

  var pluie = e.meteo === 'pluie', sable = e.meteo === 'sable';
  var vite = sable ? 2.4 : (pluie ? 1.9 : 0.55);          // la grele tombe lentement
  var pente = sable ? 3.2 : (pluie ? 0.45 : 0.15);        // le sable file a l'horizontale
  g.strokeStyle = pluie ? 'rgba(195,225,255,0.55)'
    : sable ? 'rgba(236,212,158,0.50)' : 'rgba(240,250,255,0.72)';
  g.fillStyle = 'rgba(240,250,255,0.80)';
  g.lineWidth = sable ? 1.2 : 1.4;
  var gouttes = (typeof DJ_POUSSIERE !== 'undefined' ? DJ_POUSSIERE : []);
  /* DEUX PASSES SUR LA MEME RESERVE. Soixante-dix gouttes sur une vue de neuf cents
   * pixels, c'est une bruine qu'on ne voit pas sur un etage clair — la foret est deja un
   * ecran charge. On repasse la meme liste decalee d'un demi-tour : cent quarante traits
   * pour zero allocation, et le decalage empeche l'oeil d'y lire un motif. */
  for (var passe = 0; passe < 2; passe++) {
    var dec = passe * 0.5;
    for (var i = 0; i < gouttes.length; i++) {
      var p = gouttes[i];
      var y = vy + ((p.y + dec + T * vite * (0.5 + p.v)) % 1) * vh;
      var x = vx + ((p.x + dec * 0.37 + T * vite * pente * 0.12
        + Math.sin(T * 0.3 + p.p) * 0.02) % 1) * vw;
      if (e.meteo === 'grele') {
        // des GRAINS, pas des traits : c'est ce qui distingue la grele de la pluie d'un
        // coup d'oeil, et il en faut de VRAIS — a un pixel, il ne neige pas, il poussiere.
        g.beginPath(); g.arc(x, y, 1.6 + (i % 3) * 0.7, 0, 6.3); g.fill();
        continue;
      }
      var l = pluie ? vh * 0.055 : vw * 0.075;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - l * pente * 0.6, y + (sable ? l * 0.12 : l));
      g.stroke();
    }
  }
  g.restore();
}

/**
 * LA PASSE FINALE — bloom, bascule, etalonnage. C'est elle qui fait le « HD-2D » : la
 * BASCULE surtout, net au milieu et flou aux bords, qui transforme une carte vue de haut
 * en maquette posee sur une table. Trois passes plein ecran : c'est ce que coupe le
 * commutateur « rapide » si une tablette tire la langue.
 */
/* ============================================== LA SCENE D'EVOLUTION ======
 * Elle se dessine ICI, dans le rendu, et pas dans l'un des deux ecrans : l'ami doit la
 * voir aussi, et c'est la regle de ce fichier. Les regles (`donjon-regles.js`) tiennent
 * le TEMPS — trois actes, `djEvoPhase` —, on ne fait que peindre ce qu'elles disent.
 *
 * Elle se joue au CENTRE de la vue (ou de la moitie du joueur concerne, ecran coupe) et
 * non sur la case du heros : le sprite y est grandi huit fois, ce qu'une case de
 * cinquante pixels ne permet pas. C'est la difference entre un effet et une ceremonie.
 */
var DJ_EVO_ETOILES = 14;      // la couronne qui s'envole a la revelation

/** Un cadre de planche, repeint en BLANC PLEIN — la silhouette des jeux. On passe par
 *  un canevas de brouillon garde d'une image a l'autre : en fabriquer un par image
 *  ferait soixante allocations par seconde pour un dessin de quarante pixels. */
var DJ_EVO_BROUILLON = null;
function djSilhouette(img, l, h, k) {
  if (!img || !l || !h) return null;
  try {
    if (!DJ_EVO_BROUILLON) {
      if (typeof document.createElement !== 'function') return null;
      DJ_EVO_BROUILLON = document.createElement('canvas');
    }
    var c = DJ_EVO_BROUILLON;
    if (c.width !== l || c.height !== h) { c.width = l; c.height = h; }
    var g2 = c.getContext('2d');
    if (!g2) return null;
    g2.clearRect(0, 0, l, h);
    g2.imageSmoothingEnabled = false;
    // la ligne 0 d'une planche PMD regarde vers le SUD : c'est celle qu'on veut de face
    g2.drawImage(img, (k || 0) * l, 0, l, h, 0, 0, l, h);
    g2.globalCompositeOperation = 'source-atop';
    g2.fillStyle = '#fff';
    g2.fillRect(0, 0, l, h);
    g2.globalCompositeOperation = 'source-over';
    return c;
  } catch (err) { return null; }
}

/** Une etoile a quatre branches, la meme que celle des chromatiques. */
function djEvoEtoile(g, x, y, r, alpha) {
  g.fillStyle = 'rgba(255,248,205,' + alpha.toFixed(3) + ')';
  g.beginPath();
  g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
}

/**
 * LE BATTEMENT DE LA MUE. Sept pulsations qui ACCELERENT — trois lentes, quatre
 * rapides — parce qu'une cadence reguliere se lit comme une attente et non comme une
 * transformation. On rend le numero de la pulsation (qui decide de la forme montree) et
 * sa part, qui gonfle la silhouette.
 */
function djEvoBat(part) {
  var u = Math.max(0, Math.min(1, part));
  // le temps se resserre : u^1.6 met les premieres pulsations au large et serre les
  // dernieres, sans qu'aucune ne disparaisse
  var p = Math.pow(u, 1.6) * 7;
  var n = Math.floor(p);
  return { n: n, part: p - n, fin: u > 0.92 };
}

/**
 * LA SCENE. Dessinee par-dessus le donjon, sous la passe finale — elle doit recevoir le
 * meme etalonnage que le reste, sinon elle a l'air collee sur l'image.
 */
function djEvoRend(g, W, H) {
  var e = (typeof DJ !== 'undefined') ? DJ : null;
  if (!e || !e.evo) return;
  var ph = djEvoPhase(e, Date.now());
  if (!ph) return;
  var evo = e.evo;

  /* SUR LA MOITIE DU CONCERNE, ecran coupe : c'est SON Pokemon qui evolue, et l'autre
   * joueur continue de voir son propre bout de donjon s'assombrir a cote. Une scene
   * posee sur toute la largeur recouvrirait les deux. */
  /* LA VUE DU CONCERNE, telle que `djDessine` vient de la poser (`e.vues`). On la LIT au
   * lieu de supposer deux moities : a trois colonnes, la scene tombait a cheval sur deux
   * ecrans dont aucun n'etait le bon.
   *
   * ET JAMAIS DANS UNE INCRUSTATION. Une ceremonie dans une fenetre de onze cases est
   * illisible, et c'est l'ecran de quelqu'un d'autre qu'elle couvrirait a moitie : si
   * celui qui evolue n'a qu'une incrustation ici, la scene se joue en GRAND, sur la vue
   * pleine — c'est mon ecran, et un Pokemon de l'equipe qui evolue est un evenement de
   * l'equipe. */
  var x0 = 0, larg = W;
  var vues = (e.vues || []).filter(function (v) { return !v.inc; });
  if (vues.length > 1) {
    var col = vues.filter(function (v) {
      return (v.js || []).indexOf(evo.joueur) >= 0;
    })[0];
    if (col) { x0 = col.x; larg = col.w; }
  }
  var cx = x0 + larg / 2, cy = H / 2;
  /* LE RAYON SE MESURE SUR LE PLUS PETIT COTE, et il reste DEDANS : la fenetre de
   * l'arcade fait 455 sur 380, l'anneau de l'avertissement y debordait par le haut et
   * par le bas — on ne voyait plus qu'un arc de cercle traverser l'ecran. */
  var R = Math.min(larg, H) * 0.30;
  var haut = Math.min(H * 0.46, R * 1.7);      // la taille du sprite, bornee par la hauteur

  g.save();
  g.beginPath(); g.rect(x0, 0, larg, H); g.clip();

  /* ------------------------------------------------- ACTE 0 : L'AVERTISSEMENT ---
   * Le donjon reste VISIBLE et s'assombrit par les bords, un anneau se resserre, une
   * jauge se remplit. Deux secondes pour comprendre ce qui arrive — c'est la seule
   * partie qu'on ne peut pas passer. */
  if (ph.acte === 'avert') {
    var u = ph.part;
    var vig = g.createRadialGradient(cx, cy, R * 0.3, cx, cy, Math.max(larg, H) * 0.75);
    vig.addColorStop(0, 'rgba(255,250,220,' + (0.12 * u).toFixed(3) + ')');
    vig.addColorStop(1, 'rgba(3,5,9,' + (0.92 * u).toFixed(3) + ')');
    g.fillStyle = vig;
    g.fillRect(x0, 0, larg, H);
    // l'anneau qui se resserre : de deux fois le rayon jusqu'a lui
    var rr = R * (1.6 - 0.65 * u);
    g.strokeStyle = 'rgba(255,244,196,' + (0.25 + 0.6 * u).toFixed(3) + ')';
    g.lineWidth = 2 + 3 * u;
    g.beginPath(); g.arc(cx, cy, rr, 0, 6.3); g.stroke();
    // ... et quelques etoiles qui tombent vers le centre avec lui
    for (var i = 0; i < 6; i++) {
      var an = (i / 6) * 6.283 + u * 1.4;
      djEvoEtoile(g, cx + Math.cos(an) * rr, cy + Math.sin(an) * rr,
        Math.max(1.5, R * 0.035), 0.3 + 0.5 * u);
    }
    djEvoBandeau(g, x0, larg, H, String(evo.nom0).toUpperCase() + ' ÉVOLUE…', u, true);
    g.restore();
    return;
  }

  // a partir d'ici le donjon disparait : la scene occupe l'ecran
  g.fillStyle = 'rgba(3,5,9,' + (ph.acte === 'mue' ? 0.9 : 0.94) + ')';
  g.fillRect(x0, 0, larg, H);

  var im0 = djImage(evo.num0, evo.forme0, evo.shiny);
  var im1 = djImage(evo.num1, evo.forme1, evo.shiny);

  /* --------------------------------------------------------- ACTE 1 : LA MUE ---
   * La silhouette bat, de plus en plus vite, en alternant l'ANCIENNE et la NOUVELLE
   * forme. Les deux planches sont deja chargees — c'est ce qui rend l'effet gratuit, et
   * c'est exactement celui des jeux. */
  if (ph.acte === 'mue') {
    var b = djEvoBat(ph.part);
    var enfle = 1 + 0.16 * Math.sin(b.part * Math.PI);
    // les rayons tournent derriere, tres pales : ils donnent le mouvement quand la
    // silhouette, elle, est immobile entre deux pulsations
    djEvoRayons(g, cx, cy, Math.max(larg, H) * 0.8, Date.now() / 1600, 0.035 + 0.04 * b.part);
    var neuf = (b.n % 2) === 1;                    // une pulsation sur deux : l'apres
    var im = neuf ? im1 : im0;
    var pl = (im && im.pret && im.img) ? im : (neuf ? im0 : im1);
    djEvoSilhouette(g, pl, cx, cy, haut * enfle, 0.94);
    // PAS DE BANDEAU ICI : la silhouette qui bat EST le message, et « … » sous elle ne
    // disait rien qu'elle ne dise mieux.
    g.restore();
    return;
  }

  /* ------------------------------------------------------- ACTE 2 : L'ECLAT ---
   * Le flash s'ouvre du centre, se retire, et decouvre le nouveau sprite EN COULEURS
   * avec sa couronne d'etoiles. */
  var v = ph.part;
  djEvoRayons(g, cx, cy, Math.max(larg, H) * 0.9, Date.now() / 900, 0.09 * (1 - v));
  // le sprite neuf, en couleurs, qui arrive en grandissant un peu
  djEvoSprite(g, im1, cx, cy, haut * (0.86 + 0.14 * Math.min(1, v * 2.5)), 1);
  /* LE FLASH SE RETIRE VITE. Il tenait plein ecran un quart de la scene, puis se
   * retirait sur presque une demi-seconde : le nouveau Pokemon n'apparaissait qu'a la
   * toute fin, et c'est LUI qu'on attend depuis cinq secondes. */
  var f = v < 0.12 ? 1 : Math.max(0, 1 - (v - 0.12) / 0.33);
  if (f > 0) {
    var fl = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(larg, H) * (0.3 + v * 1.2));
    fl.addColorStop(0, 'rgba(255,255,255,' + f.toFixed(3) + ')');
    fl.addColorStop(0.7, 'rgba(255,248,214,' + (f * 0.8).toFixed(3) + ')');
    fl.addColorStop(1, 'rgba(255,248,214,0)');
    g.fillStyle = fl;
    g.fillRect(x0, 0, larg, H);
  }
  // la couronne s'envole
  for (var k = 0; k < DJ_EVO_ETOILES; k++) {
    var a2 = (k / DJ_EVO_ETOILES) * 6.283 + v * 0.8;
    var d2 = haut * (0.35 + v * 1.4);
    djEvoEtoile(g, cx + Math.cos(a2) * d2, cy + Math.sin(a2) * d2 * 0.85,
      Math.max(1.8, haut * 0.055 * (1 - v * 0.5)), Math.max(0, 0.95 - v * 0.95));
  }
  if (v > 0.35) {
    djEvoBandeau(g, x0, larg, H,
      String(evo.nom0).toUpperCase() + ' → ' + String(evo.nom1).toUpperCase(),
      Math.min(1, (v - 0.35) / 0.3));
  }
  g.restore();
}

/** Les rayons de lumiere qui tournent derriere la silhouette. */
function djEvoRayons(g, cx, cy, r, ang, alpha) {
  if (alpha <= 0) return;
  g.save();
  g.translate(cx, cy);
  g.rotate(ang);
  g.fillStyle = 'rgba(255,250,225,' + alpha.toFixed(3) + ')';
  for (var i = 0; i < 10; i++) {
    g.rotate(6.283 / 10);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(r, -r * 0.03);
    g.lineTo(r, r * 0.03);
    g.closePath();
    g.fill();
  }
  g.restore();
}

/** La silhouette blanche, centree, a la hauteur voulue. */
function djEvoSilhouette(g, im, cx, cy, haut, alpha) {
  if (!im || !im.pret || !im.img) return;
  var c = djSilhouette(im.img, im.l, im.h, 0);
  if (!c) return;
  var h = haut, w = h * (im.l / im.h);
  g.save();
  g.globalAlpha = alpha;
  // NET, comme tout le jeu. Un sprite de trente-deux pixels agrandi huit fois et LISSE
  // devient une tache blanche : c'est la silhouette qu'on doit reconnaitre, pas un halo.
  g.imageSmoothingEnabled = false;
  g.shadowColor = 'rgba(255,250,220,0.75)';
  g.shadowBlur = haut * 0.07;
  g.drawImage(c, cx - w / 2, cy - h / 2, w, h);
  g.restore();
}

/** Le sprite, en couleurs, a la meme place que la silhouette. */
function djEvoSprite(g, im, cx, cy, haut, alpha) {
  if (!im || !im.pret || !im.img) return;
  var h = haut, w = h * (im.l / im.h);
  g.save();
  g.globalAlpha = alpha;
  g.imageSmoothingEnabled = false;
  g.drawImage(im.img, 0, 0, im.l, im.h, cx - w / 2, cy - h / 2, w, h);
  g.restore();
}

/** LE BANDEAU DU BAS : ce qui se passe, en toutes lettres, plus la jauge de
 *  l'avertissement. Sans mot, une scene de six secondes est un ecran qui a plante. */
function djEvoBandeau(g, x0, larg, H, texte, u, jauge) {
  var hb = Math.max(26, H * 0.085);
  var y = H * 0.78;
  g.save();
  g.fillStyle = 'rgba(5,7,12,0.72)';
  g.fillRect(x0, y, larg, hb);
  g.fillStyle = 'rgba(255,244,196,' + (0.55 + 0.45 * u).toFixed(3) + ')';
  g.font = '700 ' + Math.round(hb * 0.42) + 'px ui-monospace,SFMono-Regular,Menlo,monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(texte, x0 + larg / 2, y + hb * 0.42);
  // LA JAUGE N'APPARTIENT QU'A L'AVERTISSEMENT : elle dit le temps qui reste avant que
  // ca commence. Posee sous la revelation, elle se lisait comme un chargement.
  if (jauge) {
    g.fillStyle = 'rgba(255,244,196,0.22)';
    g.fillRect(x0 + larg * 0.2, y + hb * 0.78, larg * 0.6, 3);
    g.fillStyle = 'rgba(255,209,102,0.95)';
    g.fillRect(x0 + larg * 0.2, y + hb * 0.78, larg * 0.6 * u, 3);
  }
  g.restore();
}

/* L'HEURE SE VOIT, SINON ELLE N'EXISTE PAS. Trois moments, trois lumieres : le plein jour
 * ne touche a rien, le soir passe un voile ambre, la nuit un bleu profond. C'est une seule
 * couche posee sur toute la vue — pas une repeinte des cases — et c'est ce qui fait que le
 * village du soir N'EST PAS celui du matin, ce qui est tout l'interet d'avoir une heure.
 *
 * ELLE NE S'APPLIQUE QU'AU VILLAGE, et seulement DEHORS : un dortoir eclaire a la bougie
 * n'a pas de ciel, et un donjon n'a pas d'heure — on n'y voit jamais le jour. */
var DJ_HEURE_VOILE = {
  soir: 'rgba(214,122,52,0.18)',
  nuit: 'rgba(22,34,78,0.42)',
};

function djHeureVoile(g, W, H) {
  var e = (typeof DJ !== 'undefined') ? DJ : null;
  if (!e || !e.ville || !e.dehors) return;
  var v = DJ_HEURE_VOILE[e.heure];
  if (!v) return;
  g.save();
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  g.restore();
}

function djPasseFinale(g, cv, W, H, P) {
  djHeureVoile(g, W, H);
  if (!DJ_EFFETS) return;
  var p = djFlou(cv, W, H, 7);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.16;
  g.drawImage(p, 0, 0, W, H);
  g.restore();

  var fl = djFlou(cv, W, H, 3), bande = H * 0.17;
  var m = g.createLinearGradient(0, 0, 0, H);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(bande / H, 'rgba(0,0,0,0)');
  m.addColorStop(1 - bande / H, 'rgba(0,0,0,0)');
  m.addColorStop(1, 'rgba(0,0,0,1)');
  var masque = document.createElement('canvas');
  masque.width = W; masque.height = H;
  var mg = masque.getContext('2d');
  mg.drawImage(fl, 0, 0, W, H);
  mg.globalCompositeOperation = 'destination-in';
  mg.fillStyle = m;
  mg.fillRect(0, 0, W, H);
  g.drawImage(masque, 0, 0);

  var voile = g.createLinearGradient(0, 0, 0, H);
  (P.voile || []).forEach(function (s) { voile.addColorStop(s[0], s[1]); });
  g.fillStyle = voile;
  g.fillRect(0, 0, W, H);
  var vig = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3,
    W / 2, H / 2, Math.max(W, H) * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  // LA VIGNETTE APPARTIENT AU BIOME. Elle tenait un souterrain — on veut y sentir le
  // poids de la roche — et noyait une clairiere dans le noir par les quatre coins.
  vig.addColorStop(1, 'rgba(0,0,0,' + (P.vignette === undefined ? 0.55 : P.vignette) + ')');
  g.fillStyle = vig;
  g.fillRect(0, 0, W, H);
}

/* ================================================== LA MINI-CARTE ==========
 * LE PLAN DE L'ETAGE, en haut a gauche, et il ne montre QUE CE QU'ON A DEJA VU. C'est la
 * seule chose qui manquait pour s'orienter : l'ecran montre onze cases de large sur une
 * carte qui en fait quarante-six, et rien ne disait d'ou l'on venait.
 *
 * DEUX PARTIS PRIS, tous deux repris des jeux de la serie :
 *
 *   — ON NE DESSINE QUE LE SOL. Les murs ne sont pas peints du tout : ce qui reste
 *     transparent EST le mur. Une carte qui dessine la roche est une carte qu'on ne lit
 *     pas, parce que les deux couleurs se disputent la lecture ; ici le regard tombe
 *     tout de suite sur le couloir.
 *   — ELLE EST DANS SON PROPRE CANEVAS. La vue se repeint soixante fois par seconde, la
 *     carte ne change qu'au tour : la dessiner dans la vue reviendrait a repeindre mille
 *     cinq cents cases par image pour une information qui bouge une fois par seconde.
 */

/** Combien de pixels par case, et ZERO quand il n'y a pas la place. Sur le plus petit
 *  cran de l'arcade, la carte occuperait le quart de l'ecran : mieux vaut pas de carte
 *  qu'une carte qui mange la vue. */
/**
 * COMBIEN DE PIXELS PAR CASE sur la mini-carte, et zero quand elle ne vaut pas la
 * peine d'etre dessinee.
 *
 * Le seuil etait a 300 x 220 : dans la FENETRE de l'arcade, ou le donjon tient dans un
 * neuvieme de l'ecran, la vue fait 455 x 210 et la mini-carte disparaissait purement et
 * simplement — « elle ne marche pas ». A deux pixels par case elle mesure 102 x 78, ce
 * qui tient tres bien dans une vue de 260 px de large : on la garde donc, et on ne la
 * retire qu'au plus petit cran, ou le jeu lui-meme n'est deja plus lisible.
 */
function djMiniPas(W, H) {
  if (!(W > 0) || !(H > 0)) return 0;
  if (W < 260 || H < 170) return 0;
  return Math.max(2, Math.min(4, Math.floor(Math.min(W * 0.3 / 46, H * 0.34 / 34))));
}

function djMiniRend(e) {
  var cv = $('#djMini');
  var vue = $('#djVue');
  if (!cv || !vue || !e || !e.carte || !cv.getContext) return;
  var pas = djMiniPas(vue.clientWidth, vue.clientHeight);
  if (!pas) { if (cv.classList) cv.classList.add('off'); return; }
  if (cv.classList) cv.classList.remove('off');
  /* LE MEME DESSIN QUE LA CARTE DU MENU, a un pas pres. Il etait ecrit ici et nulle
   * part ailleurs jusqu'au menu de pause (objectif 38) ; le recopier la-bas aurait
   * refait, en plus grand, la faute de la plaque — deux dessins pour une seule chose,
   * dont un qui perd en route ce que l'autre gagne. */
  djCarteDessine(cv, e, pas, { bord: 5, cadre: vue });
}

/* UN PAS DOIT DURER CE QUE DURE LE TOUR.
 *
 * Il glissait en 130 ms FIXES, quelle que soit la cadence. En accelere — stylet
 * maintenu, ou mode live — un tour fait quatre dixiemes de seconde : le personnage
 * arrivait donc en un huitieme de seconde puis restait plante les trois quarts du
 * temps. A l'oeil ce n'est pas de la marche, c'est une suite de sauts, et c'est
 * justement en accelere que ca sautait le plus.
 *
 * Le glissement prend maintenant la PART UTILE du tour : enchainer deux pas donne un
 * mouvement continu, sans le petit arret qui hachait tout. On ne prend pas le tour
 * ENTIER — il reste un souffle avant le suivant, sans quoi un pas mange le debut du
 * prochain des que l'horloge derape d'une image.
 */
var DJ_GLISSE_MIN = 190;     // un tour joue coup par coup n'a pas de cadence : plancher
var DJ_GLISSE_MAX = 520;     // ... et au-dela, un pas qui traine n'est plus une marche
var DJ_GLISSE_PART = 0.82;   // la part du tour qu'on donne au deplacement

/** Combien de temps dure le glissement d'un pas, ici et maintenant. */
function djGlisse(a) {
  /* AU BOURG, LA DUREE EST ECRITE : 400 ms pour un joueur, 600 pour un habitant. Elle ne
   * se deduit plus de la cadence du tour — c'est elle qui separe quelqu'un qui traverse
   * la place de quelqu'un qui y passe sa journee, et une place ou tout le monde glisse a
   * la meme vitesse n'a qu'un seul habitant repete. */
  if (typeof DJ !== 'undefined' && DJ && DJ.ville) {
    return (a && a.k === 'joueur') ? DJ_VILLE_TOUR : DJ_VILLE_GLISSE;
  }
  var d = (typeof djCadence === 'function' && typeof DJ !== 'undefined') ? djCadence(DJ) : 0;
  if (!d) return DJ_GLISSE_MIN;
  // le plancher ne doit JAMAIS depasser le tour qu'il remplit : sur une cadence tres
  // courte, un pas plus long que le tour deborde sur le suivant et le personnage
  // n'arrive jamais nulle part.
  return Math.min(d, Math.max(DJ_GLISSE_MIN, Math.min(DJ_GLISSE_MAX, d * DJ_GLISSE_PART)));
}

/** LE DEPART ET L'ARRIVEE SE POSENT, LE MILIEU FILE. Un pas parfaitement lineaire
 *  demarre et s'arrete net ; un adoucissement complet, lui, casse l'enchainement — deux
 *  pas a la suite donnent un sur-place a chaque jonction. On prend donc la moitie du
 *  chemin entre les deux : les bouts s'arrondissent, la marche reste continue. */
function djAdouci(k) {
  if (!(k > 0)) return 0;
  if (k >= 1) return 1;
  return k + (k * k * (3 - 2 * k) - k) * 0.5;
}

/**
 * OU UN ACTEUR SE TIENT VRAIMENT, en cases et en decimales : sa case pendant qu'il
 * n'avance pas, un point entre les deux pendant le pas.
 *
 * Elle existe pour etre lue DEUX FOIS — par le sprite et par la CAMERA. Elles ne
 * l'etaient pas : le personnage glissait doucement pendant que le decor, cale sur la
 * case entiere, sautait d'un coup sous ses pieds. On croyait la camera nerveuse alors
 * que c'etait le sol qui se teleportait.
 */
function djOu(a) {
  if (!a || a.ax === undefined) return [a ? a.x : 0, a ? a.y : 0];
  var gl = djGlisse(a);
  var age = Date.now() - (a.at || 0);
  if (!(age >= 0 && age < gl)) return [a.x, a.y];
  var k = djAdouci(age / gl);
  return [a.ax + (a.x - a.ax) * k, a.ay + (a.y - a.ay) * k];
}

function djActeurRend(g, a, ox, oy, t) {
  var ou = djOu(a);
  var px = ox + ou[0] * t + t / 2, py = oy + ou[1] * t + t / 2;
  var age = Date.now() - (a.at || 0);
  var gl = djGlisse(a);
  /* LE COUP : un elan vers la cible, plutot qu'une planche d'attaque par espece. Il
   * durait deux dixiemes de seconde — a l'ecran, un sursaut qu'on rate en clignant des
   * yeux. `DJ_ELAN` le porte a un peu plus de quatre, et l'elan MONTE puis REDESCEND :
   * on voit partir le coup, on voit le contact, on voit revenir.
   *
   * `fage` peut etre NEGATIF : les coups d'un meme tour sont echelonnes, et celui-ci
   * n'a peut-etre pas encore commence. */
  var fage = Date.now() - (a.frappeT || 0);
  if (fage >= 0 && fage < DJ_ELAN) {
    var d = djDelta(a.frappeD === undefined ? a.dir : a.frappeD);
    var el = Math.sin((fage / DJ_ELAN) * Math.PI) * t * 0.42;
    px += d[0] * el; py += d[1] * el;
  }
  // L'OMBRE MARQUE LA CASE, et c'est elle qui dit ou le personnage se tient vraiment :
  // une planche PMD est bien plus haute qu'une case, le sprite deborde donc vers le
  // haut. Sans ombre au sol, on ne sait plus sur quelle case on est.
  g.globalAlpha = 0.5;
  g.fillStyle = '#000';
  g.beginPath();
  g.ellipse(px, py + t * 0.22, t * 0.3, t * 0.13, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  if (a.k === 'joueur') {
    g.strokeStyle = djTeinte(a);
    g.lineWidth = Math.max(1.5, t * 0.05);
    g.beginPath();
    g.ellipse(px, py + t * 0.22, t * 0.3, t * 0.13, 0, 0, Math.PI * 2);
    g.stroke();
  }

  // LE BOSS SE VOIT DE LOIN : plus grand, et cercle d'un anneau ambre qui palpite. Un
  // boss qu'on prend pour un ennemi ordinaire n'est pas un boss.
  if (a.boss) {
    var bat = 0.5 + 0.5 * Math.sin(Date.now() / 300);
    g.strokeStyle = 'rgba(210,153,34,' + (0.35 + bat * 0.45) + ')';
    g.lineWidth = Math.max(2, t * 0.06);
    g.beginPath();
    g.ellipse(px, py + t * 0.22, t * (0.42 + bat * 0.05), t * (0.2 + bat * 0.02), 0, 0, 6.3);
    g.stroke();
  }
  var im = djImage(a.num, a.forme, a.shiny);
  /* LE SCINTILLEMENT D'UN CHROMATIQUE. La planche chromatique existe et c'est bien
   * elle qu'on dessine — mais reconnaitre un Farfuret vert d'un Farfuret bleu demande de
   * connaitre l'espece par coeur, et sur onze cases de large la difference tient en
   * quelques pixels. Trois etoiles tournent donc autour de lui, lentement : c'est le
   * signe des jeux, et il se voit du premier coup d'oeil.
   *
   * Elles tournent a des vitesses proches mais pas egales — un triangle qui tourne d'un
   * bloc se lit comme un decor, trois lumieres qui se croisent comme un scintillement. */
  if (a.shiny) {
    var ms = Date.now();
    for (var et = 0; et < 3; et++) {
      var ang = ms / (900 + et * 130) + et * 2.1;
      var ry = t * (0.42 + 0.04 * Math.sin(ms / 700 + et));
      var ex = px + Math.cos(ang) * t * 0.5;
      var ey = py - t * 0.12 + Math.sin(ang) * ry * 0.45;
      var vif = 0.45 + 0.55 * Math.abs(Math.sin(ms / 420 + et * 1.7));
      var r = Math.max(1.1, t * 0.055) * (0.7 + vif * 0.5);
      g.fillStyle = 'rgba(255,246,190,' + (0.25 + vif * 0.6).toFixed(3) + ')';
      g.beginPath();
      // une etoile a quatre branches : deux fuseaux croises, c'est ce qui se lit a
      // cette taille la ou un rond ne serait qu'une poussiere
      g.moveTo(ex, ey - r); g.quadraticCurveTo(ex, ey, ex + r, ey);
      g.quadraticCurveTo(ex, ey, ex, ey + r);
      g.quadraticCurveTo(ex, ey, ex - r, ey);
      g.quadraticCurveTo(ex, ey, ex, ey - r);
      g.fill();
    }
  }
  /* ET SUR L'ACTEUR LUI-MEME, dans le donjon : la plaque ne montre que les deux heros,
   * or le poison use aussi les ennemis — sans cette marque, on les verrait fondre sans
   * savoir pourquoi. Un point de la couleur du statut, au-dessus de la tete, qui bat
   * lentement. */
  if (a.statut && typeof DJ_STATUTS !== 'undefined' && DJ_STATUTS[a.statut.t]) {
    var bat = 0.55 + 0.45 * Math.sin(Date.now() / 260 + (a.phase || 0) * 6);
    g.fillStyle = DJ_STATUTS[a.statut.t].col;
    g.globalAlpha = 0.45 + 0.5 * bat;
    g.beginPath();
    g.arc(px + t * 0.30, py - t * 0.34, Math.max(2, t * 0.075), 0, 6.3);
    g.fill();
    g.globalAlpha = 1;
  }
  var tage = Date.now() - (a.touche || 0);
  var clignote = tage >= 0 && tage < 480 && Math.floor(Date.now() / 75) % 2 === 0;
  if (clignote) g.globalAlpha = 0.45;
  /* A L'ARRET, ON JOUE L'ATTENTE. Un personnage fige sur l'image 0 de sa marche se lit
   * comme une vignette collee sur le decor — et dans un jeu au tour par tour, l'arret
   * est l'etat normal : on le regarde plus longtemps que le pas. On bascule donc sur la
   * planche `Idle` des que le deplacement est fini, avec ses durees a elle (le long
   * temps mort puis les trois images rapides) et un decalage par personnage, sinon tout
   * l'ecran cligne des yeux en meme temps.
   *
   * L'espece qui n'a pas de planche d'attente recoit un souffle : un balancement d'un
   * centieme de case. Rien ne doit rester parfaitement immobile.
   */
  // LA PLANCHE DE MARCHE TOURNE TANT QU'ON GLISSE, plus une lampee apres l'arrivee : le
  // personnage pose son pied avant de reprendre sa respiration. Elle etait figee a
  // 260 ms alors que le glissement en durait 130 — il marchait sur place la moitie du
  // temps, et en accelere il n'avait toujours pas fini de marcher que le tour suivant
  // repartait.
  var bouge = age < gl * 1.15;
  var pl = (!bouge && im.rpret && im.rimg)
    ? { img: im.rimg, l: im.rl, h: im.rh, d: im.rd, pieds: im.rpieds, repos: true }
    : { img: im.img, l: im.l, h: im.h, d: im.d, pieds: im.pieds, repos: false };
  if (im.pret && pl.img) {
    /* OU SONT LES PIEDS DANS LA PLANCHE — la seule mesure qui fait qu'un personnage se
     * tient sur sa case au lieu de flotter au-dessus. Une image PMD n'est PAS remplie
     * jusqu'en bas : le personnage occupe le haut du cadre, le reste est vide. La
     * fraction est MESUREE par planche (`djPieds`) : un cadre d'attente est plus haut
     * qu'un cadre de marche, et une constante commune faisait sauter le personnage au
     * moment ou il s'arrete. */
    var ech = (t / 34) * (a.boss ? 1.5 : 1);
    var ll = pl.l * ech, hh = pl.h * ech;
    var souffle = (!bouge && !pl.repos)
      ? Math.sin(Date.now() / 620 + (a.phase || 0) * 6.28) * t * 0.012 : 0;
    // LES JAMBES SUIVENT LE PAS. Une image toutes les 80 ms quoi qu'il arrive, c'etait
    // un moulinet sous un corps qui avance lentement. On etale la foulee sur la duree du
    // glissement — une planche entiere par case franchie — sans descendre sous 60 ms,
    // ou l'oeil ne distingue plus les images. L'horloge reste celle du MONDE et non
    // l'age du pas : deux pas enchaines doivent prolonger la foulee, pas la redemarrer.
    var nb = Math.max(1, (pl.d && pl.d.length) || 4);
    var f = bouge ? Math.floor(Date.now() / Math.max(60, gl / nb)) % nb
      : djImageA(pl.d, Date.now(), a.phase || 0);
    g.drawImage(pl.img, f * pl.l, (a.dir || 0) * pl.h, pl.l, pl.h,
      px - ll / 2, py + t * 0.22 - hh * pl.pieds + souffle, ll, hh);
  } else {
    djPastille(g, a, px, py, t);
  }
  g.globalAlpha = 1;

  /* IL DORT, ET CA SE VOIT. Le sommeil n'etait dessine NULLE PART : ni celui du gaz
   * soporifique — on croyait a un heros qui ne repond plus — ni celui du dormeur du
   * donjon, qui aurait ete un ennemi immobile de plus. Trois « z » qui montent et
   * s'effacent, au-dessus de la tete, comme dans le jeu d'origine. */
  /* IL EST PERDU, ET IL ATTEND (objectif 8). Il porte la teinte du dormeur — c'est un
   * neutre qu'on approche, la couleur dit ca et c'est la bonne chose a dire —, mais il ne
   * dort PAS : sans un signe a lui, il se lirait comme le dormeur de la descente, dont on
   * n'a qu'un. Un « ? » qui bat au-dessus de la tete, a la place des « z ». */
  if (a.perdu && !a.dort && a.k !== 'joueur') {
    var bq = (Date.now() / 1100) % 1;
    g.globalAlpha = 0.45 + 0.5 * Math.abs(1 - 2 * bq);
    g.fillStyle = DJ_TEINTES.dormeur;
    g.font = '800 ' + Math.max(9, Math.round(t * 0.4)) + 'px ui-monospace,monospace';
    g.textAlign = 'center';
    g.fillText('?', px, py - t * 0.74 - bq * t * 0.12);
    g.globalAlpha = 1;
  }
  if (a.dort > 0) {
    var bz = (Date.now() / 900) % 1;
    g.globalAlpha = 0.35 + 0.55 * (1 - bz);
    g.fillStyle = a.dormeur ? DJ_TEINTES.dormeur : '#cfd8e6';
    g.font = '700 ' + Math.max(8, Math.round(t * 0.34)) + 'px ui-monospace,monospace';
    g.textAlign = 'center';
    g.fillText('z', px + t * 0.3 + bz * t * 0.16, py - t * 0.72 - bz * t * 0.3);
    g.globalAlpha = 0.28 + 0.4 * bz;
    g.font = '700 ' + Math.max(7, Math.round(t * 0.24)) + 'px ui-monospace,monospace';
    g.fillText('z', px + t * 0.12 + bz * t * 0.1, py - t * 0.52 - bz * t * 0.2);
    g.globalAlpha = 1;
  }

  // la barre de vie : seulement quand elle a quelque chose a dire
  if (a.pv < a.pvMax) {
    var l = t * 0.7, hh = Math.max(2, t * 0.09);
    g.fillStyle = '#05070ccc';
    g.fillRect(px - l / 2, py - t * 0.78, l, hh);
    var part = a.pv / a.pvMax;
    g.fillStyle = part > 0.5 ? '#3fb950' : part > 0.2 ? '#d29922' : '#c0433a';
    g.fillRect(px - l / 2, py - t * 0.78, l * part, hh);
  }
}

/** Le repli quand l'image n'est pas la : un jeton, la premiere lettre, et on joue. */
function djPastille(g, a, px, py, t) {
  g.fillStyle = djTeinte(a);
  g.beginPath();
  g.arc(px, py, t * 0.34, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#05070c';
  g.font = '700 ' + Math.round(t * 0.4) + 'px ui-monospace,monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText((a.nom || '?')[0], px, py);
  g.textBaseline = 'alphabetic';
}

/** La fleche du bord : ou est l'autre, et a combien de cases. */
/**
 * OU VA LE DOIGT, SELON CE QU'ON VIENT DE DESSINER.
 *
 * LES DEUX ECRANS RECOPIAIENT LA FORMULE DE LA CAMERA, chacun dans son coin
 * (`djVise` a l'arcade, `duoVise` au salon) : taille de case, moitie gauche ou droite,
 * centre entre les deux heros. Trois conséquences, et toutes ont mordu :
 *   — a TROIS colonnes, les deux visees supposaient encore « deux moities » et tapaient
 *     a cote ;
 *   — la place 3 a garde pendant un jour la formule d'une vue pleine qui n'existait plus,
 *     parce qu'on avait change le dessin sans changer la visee ;
 *   — et une incrustation posee par-dessus la vue n'aurait eu aucun moyen d'etre evitee.
 *
 * On ne recalcule donc plus rien : `djDessine` note ce qu'il a dessine (`DJ.vues`), et
 * c'est cette liste qu'on lit. La camera du doigt est la camera du dessin, par
 * construction — c'est la seule facon que ce soit vrai.
 *
 * ON CHERCHE DU DESSUS VERS LE DESSOUS : les incrustations sont posees APRES la vue
 * pleine, donc plus loin dans la liste. Un doigt sur une incrustation tombe sur elle, et
 * comme ce n'est pas ma vue, rien ne part — on ne joue pas depuis la fenetre d'un autre.
 *
 * Rend le choix a poser, ou `null` quand le doigt n'a rien a dire d'ici.
 */
function djViseVers(a, px, py) {
  if (!a || a.pv <= 0 || !DJ || !DJ.vues || !DJ.vues.length) return null;
  var v = null;
  for (var i = DJ.vues.length - 1; i >= 0 && !v; i--) {
    var q = DJ.vues[i];
    if (px >= q.x && px < q.x + q.w && py >= q.y && py < q.y + q.h) v = q;
  }
  if (!v || (v.js || []).indexOf(a.joueur) < 0) return null;
  var ox = v.x + v.w / 2 - v.cx * v.t - v.t / 2;
  var oy = v.y + v.h / 2 - v.cy * v.t - v.t / 2;
  // LA POSITION INTERPOLEE, comme la camera : pendant un glissement, la case et le
  // personnage ne sont pas au meme endroit, et c'est le personnage qu'on vise.
  var ou = djOu(a);
  var hx = ox + ou[0] * v.t + v.t / 2, hy = oy + ou[1] * v.t + v.t / 2;
  var dx = px - hx, dy = py - hy;
  if (Math.abs(dx) < v.t * DJ_MORT && Math.abs(dy) < v.t * DJ_MORT) return { t: 'attend' };
  var d = djDirVers(dx, dy);
  return { t: 'pas', dx: d[0], dy: d[1] };
}

/**
 * LE CADRE D'UNE INCRUSTATION : ce qui fait qu'elle se lit comme une fenetre sur quelqu'un
 * d'autre et non comme un morceau de la carte.
 *
 * QUATRE CHOSES, ET PAS UNE DE PLUS. Le NOM (a sa couleur, celle de son anneau : on se
 * cherche a la couleur dans ce jeu), sa VIE (c'est la seule raison pour laquelle on
 * regarde vraiment), et la DIRECTION + la DISTANCE — parce que la fenetre dit ce qui lui
 * arrive mais pas ou il est, et que l'ancienne fleche de bord (`djBoussole`) disait ou il
 * est sans dire ce qui lui arrive. Les deux ensemble, sur le meme cadre.
 *
 * ET UN LISERE OPAQUE : posee sur un donjon noir, une fenetre sans bord se lit comme un
 * trou dans la carte.
 */
function djIncCadre(g, x, y, w, h, a, moi) {
  var col = djTeinte(a);
  g.save();
  // le liseré : deux traits, le clair par-dessus le sombre, comme les boites de l'app
  g.lineWidth = 2;
  g.strokeStyle = '#05080e';
  g.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
  g.strokeStyle = col;
  g.globalAlpha = 0.85;
  g.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  g.globalAlpha = 1;

  // le bandeau du nom, en haut, sur un fond qui le detache du decor
  var hb = Math.max(13, Math.round(h * 0.17));
  g.fillStyle = 'rgba(5,8,14,.86)';
  g.fillRect(x, y, w, hb);
  g.fillStyle = col;
  g.font = '800 ' + Math.max(8, Math.round(hb * 0.58)) + 'px ui-monospace,monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText((a.nom || '').toUpperCase().slice(0, 12), x + 5, y + hb / 2);

  /* LA DIRECTION ET LA DISTANCE, a droite du meme bandeau. La distance est celle qui
   * decide si l'on peut encore se rejoindre, donc elle se lit en CASES — le meme chiffre
   * que la boussole donnait. */
  if (moi) {
    var dx = a.x - moi.x, dy = a.y - moi.y;
    var d = Math.max(Math.abs(dx), Math.abs(dy));
    var fl = ['↖', '↑', '↗', '←', '', '→', '↙', '↓', '↘'][
      (Math.sign(dy) + 1) * 3 + (Math.sign(dx) + 1)];
    g.fillStyle = '#8593a8';
    g.textAlign = 'right';
    g.fillText(fl + ' ' + d, x + w - 5, y + hb / 2);
  }

  // LA VIE, EN BAS, SUR TOUTE LA LARGEUR : c'est la chose qu'on cherche des yeux.
  var hv = Math.max(3, Math.round(h * 0.045));
  var part = Math.max(0, Math.min(1, a.pvMax ? a.pv / a.pvMax : 0));
  g.fillStyle = '#121a26';
  g.fillRect(x, y + h - hv, w, hv);
  g.fillStyle = part > 0.5 ? '#3fb950' : (part > 0.22 ? '#d29922' : '#c0433a');
  g.fillRect(x, y + h - hv, w * part, hv);

  /* A TERRE, ON LE DIT EN TOUTES LETTRES ET L'ON ETEINT LA FENETRE. C'est le moment ou
   * l'incrustation sert le plus — elle dit s'il faut courir le chercher — et un Pokemon
   * couche se distingue mal d'un Pokemon debout a cette taille. */
  if (a.pv <= 0) {
    g.fillStyle = 'rgba(5,8,14,.62)';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#c0433a';
    g.font = '800 ' + Math.max(10, Math.round(h * 0.16)) + 'px ui-monospace,monospace';
    g.textAlign = 'center';
    g.fillText('À TERRE', x + w / 2, y + h / 2);
  }
  g.restore();
}

function djBoussole(g, vx, vy, vw, vh, moi, autre) {
  if (!moi || !autre) return;
  var dx = autre.x - moi.x, dy = autre.y - moi.y;
  var d = Math.max(Math.abs(dx), Math.abs(dy));
  var ang = Math.atan2(dy, dx);
  var cx = vx + vw / 2 + Math.cos(ang) * (vw / 2 - 26);
  var cy = vy + vh / 2 + Math.sin(ang) * (vh / 2 - 26);
  g.save();
  g.translate(cx, cy);
  g.fillStyle = djTeinte(autre);
  g.globalAlpha = 0.9;
  g.rotate(ang);
  g.beginPath();
  g.moveTo(11, 0); g.lineTo(-7, 7); g.lineTo(-7, -7);
  g.closePath();
  g.fill();
  g.restore();
  g.fillStyle = '#cfd8e6';
  g.font = '700 10px ui-monospace,monospace';
  g.textAlign = 'center';
  g.fillText(d + '', cx, cy + 20);
}


/* ================================== LE JETON DU TROISIEME DE L'EQUIPE =========
 * Le Pokemon reveille dans le donjon est tenu par la machine : on ne lui donne pas
 * d'ordres, donc il n'a pas besoin de la plaque du bas et de ses quatre boutons. Ce
 * qu'on veut savoir de lui tient en trois choses — qui c'est, a quel niveau, et s'il
 * tient encore debout.
 *
 * Il vit ICI et non dans l'un des deux ecrans, pour la meme raison que la plaque : il y
 * a deux ecrans (l'arcade et la page de l'ami) et une plaque ecrite deux fois a diverge
 * trois fois.
 */
function djTrioRend() {
  var b = $('#djTrio');
  if (!b) return;
  var a = (DJ ? djEquipe(DJ) : []).filter(function (x) { return x.recrue; })[0] || null;
  if (b.classList) {
    b.classList.toggle('on', !!a);
    b.classList.toggle('ko', !!(a && a.pv <= 0));
    b.classList.toggle('bas', !!(a && a.pv > 0 && a.pv / a.pvMax <= 0.25));
  }
  b.textContent = '';
  if (!a) return;
  var im = document.createElement('img');
  im.src = djPortrait(a.num, a.forme, a.shiny);
  var nom = document.createElement('span');
  nom.textContent = a.pv <= 0 ? a.nom + ' K.O.' : a.nom;
  var niv = document.createElement('span');
  niv.className = 'niv';
  niv.textContent = 'N' + a.niveau;
  var pv = document.createElement('span');
  pv.className = 'pv';
  var i = document.createElement('i');
  i.style.width = Math.round(100 * Math.max(0, a.pv) / Math.max(1, a.pvMax)) + '%';
  pv.appendChild(i);
  b.append(im, nom, niv, pv);
}

/* ============================================ L'ECRAN DE CHOIX DES HEROS ======
 * IL EST LE MEME DES DEUX COTES, et c'est la raison de sa presence ici plutot que dans
 * `donjon-ecran.js`. Le jeu a deux EN LIGNE demandait ses deux heros dans deux menus
 * deroulants, l'un derriere l'autre, remplis des mille cent trente-neuf especes du
 * casting — donc de tout ce qu'on ne POSSEDE pas. On choisissait un Pokemon qu'on
 * n'avait pas debloque, et le palier ne voulait plus rien dire.
 *
 * C'est le meme moment du jeu qu'en local : on regarde ce qu'on a decroche, et on
 * descend avec. Le code qui le dessine est donc partage, exactement comme la plaque du
 * bas — voir `djAttaquesRend`. Ce qui reste propre a chaque ecran tient en quatre
 * fonctions que chacun redefinit (le dernier script charge gagne) :
 *
 *   djPoche()       ce qu'on possede, et a quel niveau — le localStorage en local,
 *                   la sauvegarde du salon en ligne
 *   djChoixGarde()  ou le choix se retient d'une partie a l'autre
 *   djChoixQui(n)   ce qui est ecrit sous le portrait (« JOUEUR 2 · FLECHES », « TON AMI »)
 *   djPalierInfo()  ou l'on en est : palier, premier et dernier etage, especes possedees
 */
/* LES TROIS CHOIX. Le troisieme est celui du renfort, et il se garde meme quand personne
 * ne vient : la place existe avant son occupant, et c'est ce qui permet de l'avoir prete
 * — on invite quelqu'un en sachant deja avec quel Pokemon il jouera. */
var DJ_CHOIX = { 1: 'kubfu', 2: 'squirtle', 3: 'munchlax' };

/** Les trois vedettes, dans l'ordre ou l'on les remplit. Une seule liste, lue par le
 *  rendu, les fleches et les marques de la grille : trois endroits qui ne doivent pas
 *  pouvoir se contredire. */
var DJ_PLACES = [1, 2, 3];

/* LA VEDETTE QUE REMPLIT UN TAP SUR LA GRILLE. Elle vaut 1 par defaut — le stylet pose
 * la marque du joueur 1, les fleches celle du joueur 2, c'est le partage d'origine. Mais
 * sur une tablette il n'y a PAS de fleches : sans ce reglage, le second Pokemon ne
 * pouvait pas etre choisi du tout (ni le coequipier de l'IA en solo, ni celui de l'ami
 * en ligne). Taper une vedette la vise, et la grille la remplit. */
var DJ_CIBLE = 1;

/* Les quatre accroches, avec une valeur par defaut : un ecran qui n'en redefinit aucune
 * affiche une grille vide plutot que de casser. */
function djPoche() { return {}; }
function djNiveauDe(id) {
  var m = djPoche()[id];
  return m ? m.n : 0;
}
/** Le chromatique se garde dans la poche, comme le niveau : un Pokemon decroche
 *  chromatique le reste, et on le voit AVANT de descendre. */
function djShinyDe(id) {
  var m = djPoche()[id];
  return !!(m && m.s);
}
function djChoixGarde() {}
function djChoixQui(n) { return 'JOUEUR ' + n; }
function djPalierInfo() { return null; }

/**
 * ONZE, ET PAS MILLE. Le casting entier est disponible — mille cent trente-neuf especes —
 * mais le proposer en bloc transformait le depart en catalogue : on cherchait dix
 * minutes avant de descendre. Une poignee de cartes se lit d'un coup d'oeil, et a deux
 * sur un ecran c'est ce qui compte : on choisit en meme temps que l'autre, pas a tour de
 * role.
 *
 * Un starter par generation, celui que les joueurs citent en premier — et la generation
 * 8 est representee par Wushours, qui n'est pas un starter mais qui est demande. La
 * premiere en a DEUX : Pikachu est le visage de la serie, et Carapuce est demande. Les
 * types sont repartis autant que les favoris le permettent : Feu, Eau et Plante
 * reviennent, l'Electrik et le Combat sont les deux imposes.
 */
/* PIKACHU N'EST PLUS DE LA LISTE (2 octobre 2026) : il etait le visage de la serie, pas
 * un profil de jeu — et une grille de depart doit faire CHOISIR. Les trois de la poche
 * neuve sont desormais trois profils : un cogneur rapide, un encaisseur, un mur. */
var DJ_STARTERS = [
  'charmander',  // G1 — Salameche
  'squirtle',    // G1 — Carapuce
  'totodile',    // G2 — Kaiminus
  'treecko',     // G3 — Arcko
  'chimchar',    // G4 — Ouisticram
  'oshawott',    // G5 — Moustillon
  'froakie',     // G6 — Grenousse
  'rowlet',      // G7 — Brindibou
  'kubfu',       // G8 — Wushours
  'sprigatito',  // G9 — Poussacha
  /* GOINFREX, ET IL N'EST PAS LA PAR GOUT. C'est le Pokemon du TROISIEME joueur : il
   * rejoint par son lien (`?j=3`) et prend cette espece-la, toujours la meme. Il doit
   * donc etre jouable comme les dix autres — c'est-a-dire figurer dans la grille et,
   * surtout, voir son niveau ECRIT par `djSolde` quand on boucle. Un Pokemon qu'on joue
   * et dont la progression ne se garde pas est un Pokemon qu'on ne joue qu'une fois. */
  DJ_TROIS,      // Goinfrex — la place du troisieme joueur, nommee dans les REGLES
];


/** Les dix, moins celles que le casting n'a pas dessinees. */
function djStarters() {
  if (!DJ_MONDE || !DJ_MONDE.especes) return [];
  return DJ_STARTERS.filter(function (id) { return !!DJ_MONDE.especes[id]; });
}

/**
 * CE QU'ON PEUT JOUER, et c'est le nerf du mode crawler : on commence avec Pikachu et
 * Wushours, et le reste se gagne en descendant — un Pokemon ne devient jouable qu'apres
 * l'avoir endormi, reveille, et ramene en BOUCLANT le donjon (`djSolde`). Une liste ou
 * tout est ouvert des le premier jour n'a rien a raconter.
 *
 * N'IMPORTE QUELLE ESPECE, et pas seulement les dix starters : le dormeur passe par
 * `djEnnemi`, donc par le pot du biome, et `djSolde` ecrit `equipe[espece]` sans rien
 * demander a personne. La liste s'ouvre sur les mille cent trente-neuf.
 */
function djJouables() {
  if (!DJ_MONDE || !DJ_MONDE.especes) return [];
  var poche = djPoche();
  var l = djStarters().filter(function (id) { return !!poche[id]; });
  Object.keys(poche).forEach(function (id) {
    if (l.indexOf(id) < 0 && DJ_MONDE.especes[id]) l.push(id);
  });
  if (!l.length) return djStarters();
  return l;
}

/**
 * CE QUE LA GRILLE MONTRE : CE QU'ON POSSEDE, et rien d'autre.
 *
 * Elle montrait les dix starters quoi qu'il arrive, huit d'entre eux grises et marques
 * « A TROUVER » — une liste de courses. Mais on ne debloque pas une liste : on debloque
 * ce qu'on CROISE, et le dormeur d'une descente est tire dans le pot du biome, donc
 * parmi les mille cent trente-neuf especes. Les huit cartes grisees promettaient donc
 * neuf places la ou il y en a mille, et elles les promettaient a l'envers : on ne
 * « decroche » pas Grenousse, on tombe sur qui dort a l'etage sept.
 *
 * Les starters possedes gardent leur ordre (c'est l'ordre des generations, et on les
 * connait par coeur) ; les recrues suivent, rangees par numero de Pokedex.
 */
function djCatalogue() {
  if (!DJ_MONDE || !DJ_MONDE.especes) return [];
  var poche = djPoche();
  var l = djStarters().filter(function (id) { return !!poche[id]; });
  var sup = Object.keys(poche).filter(function (id) {
    return l.indexOf(id) < 0 && DJ_MONDE.especes[id];
  });
  sup.sort(function (a, b) {
    return (DJ_MONDE.especes[a].n || 0) - (DJ_MONDE.especes[b].n || 0);
  });
  l = l.concat(sup);
  // SAUVEGARDE VIDE OU ILLISIBLE : on retombe sur les starters, comme `djJouables`. Une
  // grille vide n'est pas un etat du jeu, c'est un ecran casse.
  return l.length ? l : djStarters();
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
  // LE HUB S'ENROULE AUTOUR DE CET ECRAN, il ne le remplace pas : la rangee se redessine
  // avec la grille, et reste absente la ou `djHubSauve()` ne rend rien (chez l'ami).
  djHubRend();
  DJ_PLACES.forEach(function (n) {
    var f = djFiche(DJ_CHOIX[n]);
    var v = $('#djV' + n);
    if (!v) return;
    v.textContent = '';
    // LA VEDETTE VISEE se voit, sinon taper la grille poserait la marque au hasard.
    if (v.classList) v.classList.toggle('vise', DJ_CIBLE === n);
    v.onclick = function () {
      if (DJ_CIBLE === n) return;
      DJ_CIBLE = n;
      djChoixRend();
    };
    if (!f) return;
    var im = document.createElement('img');
    im.src = djPortrait(f.n, f.f, djShinyDe(DJ_CHOIX[n]));
    var bloc = document.createElement('span');
    bloc.className = 'bloc';
    var qui = document.createElement('span');
    qui.className = 'qui';
    qui.textContent = djChoixQui(n);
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
    de.onclick = function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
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
  /* PLUS AUCUNE CARTE GRISEE : la grille ne montre que ce qu'on possede (`djCatalogue`),
   * donc tout ce qui s'y trouve se choisit. Le `off`, le « A TROUVER » et la bulle de
   * refus sont partis avec les huit starters verrouilles. */
  djCatalogue().forEach(function (id) {
    var fi = DJ_MONDE.especes[id];
    var b = document.createElement('b');
    /* LES TROIS MARQUES. Une carte peut en porter plusieurs — rien n'interdit que les
     * trois joueurs prennent le meme Pokemon, et l'interdire serait une regle de plus
     * pour rien. */
    var pris = DJ_PLACES.filter(function (n) { return id === DJ_CHOIX[n]; });
    b.className = pris.map(function (n) { return 'p' + n; }).join(' ');
    var marques = document.createElement('span');
    marques.className = 'marques';
    pris.forEach(function (n) {
      var u = document.createElement('u');
      u.className = ['a', 'b', 'c'][n - 1] || 'a';
      u.textContent = 'J' + n;
      marques.appendChild(u);
    });
    var im2 = document.createElement('img');
    im2.loading = 'lazy';
    im2.src = djPortrait(fi.n, fi.f, djShinyDe(id));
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
    em.textContent = (djShinyDe(id) ? '✦ ' : '') + 'NIV. ' + (djNiveauDe(id) || DJ_DEPART);
    b.append(marques, im2, s2, t2, em);
    // UN TAP REMPLIT LA VEDETTE VISEE — celle du joueur 1 par defaut, celle du joueur 2
    // si on l'a tapee. Les fleches, elles, restent a l'autre joueur.
    b.onclick = function () {
      DJ_CHOIX[DJ_CIBLE] = id; djChoixGarde(); djChoixRend();
    };
    g.appendChild(b);
  });
}

/** OU L'ON EN EST, en une ligne : le palier, la forme du donjon, ce qu'on possede. */
function djPalierRend() {
  var p = $('#djPal');
  if (!p) return;
  p.textContent = '';
  var i = djPalierInfo();
  if (!i) return;
  var b = document.createElement('b');
  b.textContent = 'PALIER ' + i.palier;
  var d = document.createElement('span');
  d.textContent = '· étages ' + i.premier + ' à ' + i.dernier + ', gardien au ' + i.dernier + 'e';
  var e = document.createElement('span');
  e.textContent = '· ' + i.combien + (i.combien > 1 ? ' Pokémon jouables' : ' Pokémon jouable');
  p.append(b, d, e);
}

/* ============================================ LE HUB ENTRE DEUX DESCENTES ===
 *
 * IL ENVELOPPE L'ECRAN DE CHOIX, il ne le remplace pas. C'etait la condition posee : on
 * veut voir son equipe pendant qu'on depense, parce que c'est elle qui decide de ce qu'on
 * achete. D'ou une RANGEE (`#djHub`) sous le palier — l'argent, puis les comptoirs — et
 * une fenetre (`#djVille`) qui se pose par-dessus le temps d'un achat. Le bouton
 * DESCENDRE, lui, n'a pas bouge : il etait deja la quatrieme chose.
 *
 * DESSINE ICI ET PAS DANS L'ECRAN, comme la plaque et le sac : `djChoixRend` vit dans ce
 * fichier et les deux ecrans l'appellent. Le hub n'existe qu'en local — en ligne on entre
 * directement dans la descente —, et c'est la CINQUIEME ACCROCHE qui le dit :
 * `djHubSauve()` rend `null` par defaut, donc la rangee reste absente chez l'ami sans
 * qu'une seule condition soit ecrite sur le nom de l'ecran.
 */
function djHubSauve() { return null; }

var DJ_VILLE = '';        // '' = ferme ; sinon l'onglet : 'boutique' | 'stock'
var DJ_VILLE_DIT = '';    // le dernier mot du comptoir — un refus doit se LIRE
var DJ_VILLE_VEND = false; // dans le stockage : ranger, ou vendre
var DJ_LETTRE = -1;       // a la poste : la lettre ouverte, -1 = la boite

/** LES COMPTOIRS. Le tableau des missions (objectif 8) s'ajoutera ici et nulle part
 *  ailleurs : `djVilleOnglets` et `djVilleRend` lisent cette liste, et le panneau
 *  apparaitra le jour ou `djMissionsRend` existera — pas avant, un onglet vide etant une
 *  promesse qu'on ne tient pas. */
/**
 * LES QUATRE COMPTOIRS DU BOURG. Ce n'est plus une barre d'onglets : c'est la TABLE des
 * comptoirs, et chacun ne s'ouvre qu'en marchant dans son tenancier.
 *
 * La fenetre les montrait tous, quel que soit celui qu'on venait d'aborder : on marchait
 * jusqu'a Kecleon et l'on pouvait partir en exploration depuis son etal, prendre une
 * mission chez Kangaskhan, vendre chez Pelipper. Les quatre maisons du bourg ne servaient
 * alors a rien — on entrait dans la premiere venue. Dans les vrais jeux, chaque porte
 * ouvre sur un seul service, et c'est ce qui donne au village sa geographie : on SAIT ou
 * l'on va, et le chemin fait partie du geste.
 */
function djVilleComptoirs() {
  var l = [{ cle: 'boutique', nom: 'BOUTIQUE' }, { cle: 'stock', nom: 'STOCKAGE' }];
  /* LA POSTE. Elle a pris la place des missions chez Bequipan — le tableau de la guilde
   * les porte —, et elle garde le meme rang dans la table : c'est la meme maison. */
  l.push({ cle: 'courrier', nom: 'COURRIER' });
  if (typeof djMissionsRend === 'function') l.push({ cle: 'missions', nom: 'MISSIONS' });
  // LA GUILDE EN DERNIER, parce qu'elle est la SORTIE : on fait ses courses, on prend
  // ses missions, puis on part.
  l.push({ cle: 'depart', nom: 'GUILDE' });
  return l;
}

/** Qui tient ce comptoir, en clair — « Kecleon », « Wigglytuff ». Lu dans la table des
 *  PNJ du bourg (`DJ_BOURG_PNJ`, cote regles) : il n'y a qu'un endroit ou l'on decide
 *  qui tient quoi, et le jour ou Marill remplacera Pelipper, la fenetre suivra. */
function djVilleTenancier(cle) {
  if (typeof DJ_BOURG_PNJ === 'undefined') return '';
  for (var k in DJ_BOURG_PNJ) {
    if (DJ_BOURG_PNJ[k].quoi !== cle) continue;
    var id = DJ_BOURG_PNJ[k].id;
    return (typeof djEspeceNom === 'function') ? djEspeceNom(id) : id;
  }
  return '';
}

/** Le titre de la fenetre : le service et celui qui le rend. */
function djVilleTitre(cle) {
  var nom = '';
  djVilleComptoirs().forEach(function (o) { if (o.cle === cle) nom = o.nom; });
  var qui = djVilleTenancier(cle);
  return qui ? nom + ' DE ' + qui.toUpperCase() : (nom || 'COMPTOIR');
}

function djVilleOuvert() { return !!DJ_VILLE; }

function djVilleOuvre(cle) {
  if (!djHubSauve()) return;
  DJ_VILLE = cle || 'boutique';
  DJ_VILLE_DIT = '';
  DJ_VILLE_VEND = false;
  // ON ENTRE SUR LA BOITE, pas sur la derniere lettre lue : rouvrir la poste et tomber
  // sur une enveloppe deja decachetee donne l'impression qu'il n'y a rien d'autre.
  DJ_LETTRE = -1;
  djVilleRend();
}

function djVilleFerme() {
  if (!DJ_VILLE) return;
  DJ_VILLE = '';
  DJ_VILLE_SRC = '';
  DJ_LETTRE = -1;
  /* REFERMER EST UN GESTE, pas un etat d'ecran — des lors qu'on a marche dans un
   * comptoir pour l'ouvrir. Sans ca, `e.comptoir` resterait pose cote regles : la
   * fenetre se rouvrirait a l'image suivante (`djVilleSuit` la retrouve), et en ligne
   * l'autre ecran continuerait de voir quelqu'un au comptoir. */
  if (typeof DJ !== 'undefined' && DJ && DJ.comptoir) {
    djVilleGeste({ quoi: 'quitte', joueur: DJ.comptoir.joueur });
  }
  djVilleRend();
  djHubRend();
}

/** POSER LE COMPTOIR AFFICHE. Ce n'etait un changement d'ONGLET que tant que la fenetre
 *  les montrait tous ; elle n'en montre plus qu'un, celui dans lequel on a marche. La
 *  fonction reste — les bancs s'en servent pour se placer sans traverser la place — mais
 *  plus aucun bouton ne l'appelle. */
function djVilleOnglet(cle) {
  if (!cle || cle === DJ_VILLE) return;
  DJ_VILLE = cle;
  DJ_VILLE_DIT = '';
  DJ_VILLE_VEND = false;
  djVilleRend();
}

/** Un geste du comptoir : la regle a deja tout fait, il reste a ECRIRE la sauvegarde et
 *  a redessiner. `djSauveEcrit` appartient a l'ecran, d'ou le `typeof` — la meme
 *  precaution qu'au bout de `djSolde`. */
function djHubFait(r) {
  if (!r) return;
  DJ_VILLE_DIT = r.dit || '';
  if (r.ok && typeof djSauveEcrit === 'function') djSauveEcrit();
  djVilleRend();
  djHubRend();
}

/**
 * LA RANGEE DU HUB. L'argent d'abord, en toutes lettres : c'est lui qui decide de tout ce
 * qu'on peut faire ici, et il n'apparaissait nulle part entre deux descentes — on
 * redescendait sans savoir qu'on avait de quoi s'equiper. Puis un bouton par comptoir,
 * avec ce qu'il contient : « STOCKAGE 4/32 » se lit sans l'ouvrir.
 */
function djHubRend() {
  var d = $('#djHub');
  if (!d) return;
  var sv = djHubSauve();
  if (d.classList) d.classList.toggle('on', !!sv);
  d.textContent = '';
  if (!sv) return;
  var p = document.createElement('b');
  p.textContent = djHubArgent(sv) + ' P';
  d.appendChild(p);
  djVilleComptoirs().forEach(function (o) {
    var b = document.createElement('button');
    // Le compte est SUR le bouton du stockage : « STOCKAGE 4/32 » se lit sans l'ouvrir,
    // et c'est la seule des deux listes qu'on oublie (le sac, on vient de s'en servir).
    var n = o.cle === 'stock' ? (djHubStock(sv).length + '/' + DJ_STOCK_CASES)
      // ... et celui du carnet sur le bouton MISSIONS, meme raison : « MISSIONS 2/3 » dit
      // qu'il reste une place sans qu'on ouvre le comptoir pour le decouvrir.
      : o.cle === 'missions' ? (djMissionsPrises(sv).length + '/' + DJ_MISSION_PORTE)
        /* ET LE NOMBRE DE LETTRES NON OUVERTES sur le bouton COURRIER. C'est le seul
         * chiffre qui donne envie d'ouvrir une fenetre : rien a signaler, rien a lire. */
        : o.cle === 'courrier' ? (djCourrierNeufs(sv) ? String(djCourrierNeufs(sv)) : '') : '';
    b.textContent = o.nom;
    if (n) {
      var i = document.createElement('i');
      i.textContent = n;
      b.appendChild(i);
    }
    (function (cle) { b.onclick = function () { djVilleOuvre(cle); }; }(o.cle));
    d.appendChild(b);
  });
}

/** UNE LIGNE PAR OBJET, et le meme dessin partout : pastille de couleur, nom, ce qu'il
 *  fait, puis les boutons du comptoir. C'est la grammaire de la fenetre des attaques
 *  (`#djMov .rang`) : on ne fabrique pas une quatrieme facon de lister des objets. */
function djVilleRang(o, droite) {
  var f = djObjet(o);
  var r = document.createElement('div');
  r.className = 'rang';
  if (r.style) r.style.setProperty('--o', (f && f.col) || '#888');
  var g = document.createElement('div');
  g.className = 'g';
  var n = document.createElement('span');
  n.className = 'n';
  n.textContent = djObjetNom(o);
  var s = document.createElement('span');
  s.className = 'd';
  s.textContent = (f && f.d) || '';
  g.append(n, s);
  r.appendChild(g);
  (droite || []).forEach(function (b) { r.appendChild(b); });
  return r;
}

/**
 * UN GESTE DE COMPTOIR, DES DEUX COTES (objectif 44). Chaque bouton du hub ECRIT : en
 * local dans un `localStorage`, en ligne dans la sauvegarde du VPS que les deux ecrans
 * partagent. Le rendu ne doit pas savoir lequel des deux — c'est exactement ce que
 * `djPoseChoix` fait pour les choix de tour, et il n'en faut qu'un.
 *
 * LE TEST EST `djSauveEcrit` ET NON LE NOM DE L'ECRAN : c'est la sixieme fois que le jeu
 * s'en sert, et c'est ce qui evite une condition ecrite sur « sommes-nous chez l'ami ».
 * En ligne, on n'applique RIEN ici : appliquer sur la copie locale du resume la ferait
 * diverger de la sauvegarde du salon jusqu'au bulletin suivant, et l'on verrait son
 * argent descendre puis remonter.
 */
function djHubAgit(d, faire) {
  if (typeof djSauveEcrit === 'function') { djHubFait(faire()); return; }
  djVilleGeste(d);
}

function djVilleBouton(txt, classe, fait, coupe) {
  var b = document.createElement('button');
  b.textContent = txt;
  if (classe) b.className = classe;
  b.disabled = !!coupe;
  b.onclick = fait;
  return b;
}

/** LA BOUTIQUE. Six lignes, le prix sur le bouton — un prix ecrit ailleurs que sur ce
 *  qu'on tape se lit une fois et s'oublie. L'etal ne se vide pas : deux baies se prennent
 *  sur la meme ligne, ce qui est exactement le geste de la recette. */
function djVilleBoutique(boite, sv) {
  djHubEtal(sv).forEach(function (o, i) {
    var prix = djPrix(o);
    var cher = djHubArgent(sv) < prix;
    boite.appendChild(djVilleRang(o, [djVilleBouton(prix + ' P', 'achat' + (cher ? ' cher' : ''),
      (function (k, obj) {
        return function () {
          djHubAgit({ quoi: 'achete', i: k }, function () { return djHubAchete(sv, obj); });
        };
      }(i, o)))]));
  });
}

/**
 * LE STOCKAGE, ET LE SAC AVEC LUI. Les deux listes sont dans le MEME panneau : ranger est
 * un mouvement entre elles, et un ecran qui n'en montrerait qu'une obligerait a se
 * souvenir de l'autre. Le sac est en tete — c'est lui qui descend.
 */
function djVilleStock(boite, sv) {
  var vend = DJ_VILLE_VEND;
  [['SAC', 'sac', DJ_SAC_CASES], ['STOCKAGE', 'stock', DJ_STOCK_CASES]].forEach(function (bloc) {
    var t = document.createElement('div');
    t.className = 't';
    t.textContent = bloc[0] + '  ·  ' + djHubListe(sv, bloc[1]).length + '/' + bloc[2];
    boite.appendChild(t);
    var l = djHubListe(sv, bloc[1]);
    if (!l.length) {
      var rien = document.createElement('div');
      rien.className = 'rien';
      rien.textContent = bloc[1] === 'sac' ? 'le sac est vide — on descend les mains nues'
        : 'rien au stockage — ce qu on y range ne se perd pas';
      boite.appendChild(rien);
    }
    l.forEach(function (o, i) {
      var boutons = [];
      if (vend) {
        boutons.push(djVilleBouton('+' + Math.max(1, Math.round(djPrix(o) * DJ_REVENTE)) + ' P',
          'vendre', (function (ou, k) {
            return function () {
              djHubAgit({ quoi: 'vend', ou: ou, i: k },
                function () { return djHubVend(sv, ou, k); });
            };
          }(bloc[1], i))));
      } else {
        boutons.push(djVilleBouton(bloc[1] === 'sac' ? 'RANGER' : 'PRENDRE', 'bouge',
          (function (ou, k) {
            return function () {
              djHubAgit({ quoi: 'range', ou: ou, i: k },
                function () { return djHubBouge(sv, ou, k); });
            };
          }(bloc[1], i))));
      }
      boite.appendChild(djVilleRang(o, boutons));
    });
  });
}

/* ===================================================== LE BOURG, A L'ECRAN ====
 * LA FENETRE DU COMPTOIR S'OUVRE PARCE QU'ON A MARCHE DEDANS, et non parce qu'on a tape
 * un bouton : l'etat est dans les regles (`e.comptoir`), l'ecran le SUIT. C'est ce qui
 * la fait s'ouvrir en ligne sans une ligne de reseau — le bulletin porte deja `e`.
 *
 * ELLE N'APPARTIENT QU'A CELUI QUI A MARCHE. A deux, l'autre continue de se promener sur
 * la place : on n'arrete pas le monde parce que quelqu'un fait ses courses. D'ou
 * `djVilleAMoi` — la sixieme accroche, et la derniere : a l'arcade les deux joueurs sont
 * devant le meme ecran, donc elle rend toujours vrai ; en ligne, chacun n'ouvre que la
 * sienne.
 */
function djVilleAMoi(c) { return !!c; }

var DJ_VILLE_SRC = '';   // la signature du comptoir deja applique

/** SUIVRE L'ETAT. Appelee a chaque image, elle ne fait quelque chose que lorsque
 *  `e.comptoir` CHANGE : redessiner la fenetre soixante fois par seconde la rendrait
 *  intapable — un bouton reconstruit sous le doigt ne recoit pas le clic. */
function djVilleSuit() {
  if (typeof DJ === 'undefined' || !DJ) return;
  var c = DJ.comptoir;
  /* LA SIGNATURE NE PORTE PAS L'INSTANT, et c'est une correction : `t0` voyage en AGE et
   * le client le repose sur SON horloge a chaque bulletin, donc il bougeait d'une
   * milliseconde ou deux a chaque tour. La fenetre se reconstruisait alors sous le doigt
   * tous les quatre cents millisecondes — un bouton rebati n'attrape pas le clic. Le
   * comptoir est remis a `null` entre deux visites : `quoi#joueur` suffit a distinguer
   * deux ouvertures. */
  var sig = c && djVilleAMoi(c) ? (c.quoi + '#' + c.joueur) : '';
  if (sig === DJ_VILLE_SRC) return;
  DJ_VILLE_SRC = sig;
  if (!sig) { if (DJ_VILLE) djVilleFerme(); return; }
  djVilleOuvre(c.quoi);
}

/* L'ACCROCHE DES GESTES DU BOURG. Chaque comptoir ECRIT — dans la sauvegarde pour un
 * achat, dans la partie pour un depart — et ces deux choses ne vivent pas au meme endroit
 * selon l'ecran : en local la sauvegarde est un `localStorage` et la partie est dans la
 * page ; en ligne les deux sont sur le VPS. C'est le seul endroit ou l'on a le droit de
 * diverger, et il n'en faut qu'un — exactement comme `djPoseChoix` pour les choix de
 * tour. `duo-client.js` redefinit ces trois fonctions, et rien d'autre.
 */
function djVilleGeste(d) {
  if (!d) return;
  if (d.quoi === 'quitte') {
    if (typeof DJ !== 'undefined' && DJ) djVilleQuitte(DJ, d.joueur);
    return;
  }
  if (d.quoi === 'part') { if (typeof djLance === 'function') djLance(d.palier, d.hist); }
}

/** PARTIR EN EXPLORATION. Le bouton de la guilde — et le seul endroit du jeu ou l'on
 *  choisit SON donjon. */
function djVillePart(palier, hist) {
  djVilleGeste({ quoi: 'part', palier: palier, hist: hist ? 1 : 0 });
}

/**
 * LA GUILDE — LE TABLEAU DES DEPARTS. Un donjon par palier atteint, le plus recent en
 * tete, et l'on peut redescendre dans un donjon deja boucle : c'est ce que Donjon Mystere
 * a toujours permis, et c'est la seule facon de se refaire une equipe ou un sac sans
 * buter sur le palier d'apres. `djSolde` sait depuis qu'il ne faut alors pas creder le
 * palier.
 *
 * CE QUE CHAQUE LIGNE DIT, et pourquoi : le NOM (on y retourne parce qu'on s'en
 * souvient), les ETAGES (ce que ca va couter en temps), et la PROFONDEUR de depart —
 * c'est le seul chiffre qui dit la difficulte, les habitants montant avec elle.
 */
function djDepartRend(boite, sv) {
  if (!boite || !sv) return;
  /* LA MISSION DU CHAPITRE PASSE EN TETE, et les explorations ouvertes restent dessous
   * (5 octobre 2026). Il y a eu une cartouche « Storyline » a part pendant quelques
   * heures : c'etait une erreur, et Antoine l'a dite tout de suite — l'histoire n'est pas
   * un autre jeu, c'est ce qu'on fait DANS celui-la. Un rayon a deux cartouches qui
   * mènent au meme bourg demande de choisir avant de savoir, et surtout il coupe la
   * progression en deux.
   *
   * Le comptoir porte donc les deux, dans l'ordre ou l'on y pense : ce que l'histoire
   * attend de nous, puis les donjons qu'on refait pour monter — « Les missions
   * optionnelles vivent A COTE » (point 9 des vingt-neuf), elles ne se melangent pas,
   * mais elles sont au meme comptoir. */
  djDepartHistoire(boite, sv);
  var t = document.createElement('div');
  t.className = 't';
  t.textContent = 'EXPLORATIONS OUVERTES';
  boite.appendChild(t);
  djDonjonsOuverts(sv).forEach(function (d) {
    var r = document.createElement('div');
    r.className = 'rang';
    // LA PASTILLE PREND LA COULEUR DU DONJON — celle de ses murs eclaires. Le vert de
    // la foret, le bleu du lac : on reconnait la ligne avant d'en lire le nom.
    var pal = DJ_BIOMES[d.biome] || null;
    if (r.style) r.style.setProperty('--o', pal ? djRgb(pal.face, 30) : '#8fb3ff');
    var g = document.createElement('div');
    g.className = 'g';
    var n = document.createElement('span');
    n.className = 'n';
    // LE DONJON NEUF SE VOIT. Sur quinze lignes identiques, celui qu'on n'a jamais
    // boucle est le seul qui compte — et c'est lui qui fait avancer le palier.
    n.textContent = (d.neuf ? '★ ' : '') + d.nom;
    var s = document.createElement('span');
    s.className = 'd';
    s.textContent = (pal ? pal.nom + '  ·  ' : '') + d.long + ' étages  ·  à partir du B'
      + d.profond + (d.neuf ? '  ·  jamais bouclé' : '');
    g.append(n, s);
    r.appendChild(g);
    (function (p) {
      r.appendChild(djVilleBouton('PARTIR', d.neuf ? 'go neuf' : 'go', function () {
        djVillePart(p);
      }));
    }(d.palier));
    boite.appendChild(r);
  });
  /* CHANGER D'EQUIPE SE FAIT ICI, et seulement ici. C'est la guilde qui compose les
   * equipes d'exploration, et c'est surtout le SEUL chemin du bourg vers l'ecran de
   * choix : sans lui, on ne pourrait plus jamais changer de Pokemon sans fermer la
   * cartouche. Il n'existe que la ou il veut dire quelque chose — chez l'ami, l'equipe
   * appartient au joueur 1, et `djVilleEquipe` n'y est pas definie. */
  if (typeof djVilleEquipe === 'function') {
    var q = document.createElement('div');
    q.className = 'rang';
    var qg = document.createElement('div');
    qg.className = 'g';
    var qn = document.createElement('span');
    qn.className = 'n';
    qn.textContent = 'Composer l’équipe';
    var qd = document.createElement('span');
    qd.className = 'd';
    qd.textContent = 'retourner au tableau des explorateurs';
    qg.append(qn, qd);
    q.appendChild(qg);
    q.appendChild(djVilleBouton('CHANGER', '', function () { djVilleEquipe(); }));
    boite.appendChild(q);
  }
}

/**
 * LA MISSION DU CHAPITRE, en tete du comptoir de depart. Une seule ligne, et c'est le
 * chapitre qui la dicte : son titre, le donjon ou il envoie, sa longueur.
 *
 * TROIS ETATS, ET LE TROISIEME EST LE PLUS IMPORTANT :
 *   — le chapitre attend une descente : on part, et l'equipage est impose ;
 *   — le chapitre attend une SCENE (aller parler a quelqu'un, quelque part) : la ligne dit
 *     OU, et ne propose rien. C'est la seule aide a la navigation de toute l'histoire, et
 *     elle est volontairement maigre : un marqueur sur la carte ferait du village une
 *     liste de taches, alors que c'est un endroit ou l'on habite ;
 *   — il n'y a plus de chapitre ecrit : la section disparait entierement. Une histoire qui
 *     s'arrete ne doit pas laisser une ligne morte en tete du comptoir qu'on ouvre a
 *     chaque descente.
 *
 * ELLE S'AFFICHE DANS LES DEUX CARTOUCHES, et c'est tout l'objet du 5 octobre : le bourg
 * est le meme, le comptoir est le meme (`djDepartRend` vit dans les regles d'affichage,
 * pas dans l'ecran), donc l'ami voit la mission en cours comme nous.
 */
function djDepartHistoire(boite, sv) {
  /* L'ETAT VU, PAS L'ETAT BRUT (8 octobre 2026). Avec `djHistoireEtat`, un chapitre
   * boucle faisait disparaitre cette section entiere — « je suis bloque a fini l'histoire ».
   * `djHistoireVu` resout le basculement en lecture, donc la mission du chapitre suivant
   * est la AVANT que le battement du bourg l'ait ecrite sur le disque. Et c'est la MEME
   * lecture que `djHistoireDescente`, celle que le bouton PARTIR declenche : les deux
   * doivent s'accorder, sinon le bouton s'affiche et ne fait rien. */
  var h = (typeof djHistoireVu === 'function') ? djHistoireVu(sv) : null;
  if (!h || h.fini) return;
  var t = document.createElement('div');
  t.className = 't';
  t.textContent = 'CHAPITRE ' + h.n + ' — ' + h.ch.titre.toUpperCase();
  boite.appendChild(t);
  var r = document.createElement('div');
  r.className = 'rang';
  var g = document.createElement('div');
  g.className = 'g';
  var n = document.createElement('span');
  n.className = 'n';
  var d = document.createElement('span');
  d.className = 'd';
  var mission = h.pas && h.pas.donjon;
  if (mission) {
    var pal = DJ_BIOMES[djBiome(mission.palier)] || null;
    if (r.style) r.style.setProperty('--o', pal ? djRgb(pal.face, 30) : '#8a6bbf');
    n.textContent = '★ ' + djDonjonNom(mission.palier);
    d.textContent = (pal ? pal.nom + '  ·  ' : '') + (mission.etages || 3)
      + ' étages  ·  l’équipage est imposé';
    g.append(n, d);
    r.appendChild(g);
    /* LE PALIER N'EST PAS DANS LE GESTE, et c'est voulu : `hist: 1` suffit. Le donjon de
     * la mission est ecrit dans la table des chapitres, donc l'arbitre le relit lui-meme
     * — un palier qui viendrait du client s'offrirait le palier 60 en une requete, et
     * c'est deja la raison pour laquelle la ligne d'a cote est bornee. */
    r.appendChild(djVilleBouton('PARTIR', 'go neuf', function () { djVillePart(0, 1); }));
  } else {
    n.textContent = 'Rien à explorer pour l’instant';
    d.textContent = (h.pas && h.pas.ou)
      ? 'le chapitre continue — ' + djLieuDit(h.pas.ou)
        + (h.pas.heure === 'nuit' ? ', la nuit' : '')
      : 'le chapitre continue au bourg';
    g.append(n, d);
    r.appendChild(g);
  }
  boite.appendChild(r);
}

/** LE NOM D'UN LIEU, dit comme on le dirait a quelqu'un. `djVilleLieu` porte deja le nom
 *  avec son article (« la guilde ») — on ne le refabrique pas ici, une deuxieme table de
 *  noms divergerait au premier lieu ajoute. */
function djLieuDit(ou) {
  var l = (typeof djVilleLieu === 'function') ? djVilleLieu(ou) : null;
  return l ? 'rendez-vous ' + (l.dehors ? 'sur ' : 'dans ') + l.nom : 'au bourg';
}

function djVilleRend() {
  var d = $('#djVille');
  if (d && d.classList) d.classList.toggle('on', !!DJ_VILLE);
  if (!DJ_VILLE) return;
  var sv = djHubSauve();
  if (!sv) return;
  var ong = $('#djVilleO');
  if (ong) {
    ong.textContent = '';
    /* ON EST CHEZ QUELQU'UN, ET CHEZ LUI SEUL. La barre portait les quatre comptoirs :
     * on entrait chez Kecleon et l'on repartait en exploration depuis son etal. Elle
     * porte maintenant le NOM de la maison ou l'on vient d'entrer — c'est ce que dit un
     * village : une porte, un service. */
    var qui = document.createElement('b');
    qui.className = 'qui';
    qui.textContent = djVilleTitre(DJ_VILLE);
    ong.appendChild(qui);
    // L'INTERRUPTEUR VENDRE N'EXISTE QU'AU STOCKAGE, comme celui du sac n'existe qu'au
    // comptoir de Kecleon : ailleurs il n'aurait personne a qui vendre.
    if (DJ_VILLE === 'stock') {
      var v = document.createElement('button');
      v.className = 'v' + (DJ_VILLE_VEND ? ' vend' : '');
      v.textContent = DJ_VILLE_VEND ? 'VENDRE' : 'RANGER';
      v.onclick = function () { DJ_VILLE_VEND = !DJ_VILLE_VEND; djVilleRend(); };
      ong.appendChild(v);
    }
    var x = document.createElement('button');
    x.className = 'x';
    x.textContent = 'fermer';
    x.onclick = function () { djVilleFerme(); };
    ong.appendChild(x);
  }
  // LE PALIER ET L'ARGENT EN TETE : la fenetre recouvre la rangee du hub, et un comptoir
  // ou l'on ne voit plus ce qu'on possede fait acheter a l'aveugle.
  var t = $('#djVilleT');
  if (t) t.textContent = 'PALIER ' + Math.max(1, Math.round(sv.palier || 1))
    + '  ·  ' + djHubArgent(sv) + ' P';
  var boite = $('#djVilleC');
  if (boite) {
    boite.textContent = '';
    if (DJ_VILLE === 'boutique') djVilleBoutique(boite, sv);
    else if (DJ_VILLE === 'stock') djVilleStock(boite, sv);
    else if (DJ_VILLE === 'courrier') djCourrierRend(boite, sv);
    else if (DJ_VILLE === 'depart') djDepartRend(boite, sv);
    else if (typeof djMissionsRend === 'function') djMissionsRend(boite, sv);
  }
  var dit = $('#djVilleD');
  if (dit) {
    dit.textContent = DJ_VILLE_DIT;
    if (dit.classList) dit.classList.toggle('on', !!DJ_VILLE_DIT);
  }
}

/* ========================================================= LA POSTE ===
 *
 * Le comptoir de Bequipan. Il tenait les missions ; le tableau de la guilde les tient, et
 * lui distribue le courrier — une anecdote VRAIE sur un Pokemon, parfois un colis.
 *
 * DEUX ECRANS DANS LE MEME PANNEAU, et c'est une boite aux lettres : la BOITE (une ligne
 * par enveloppe, l'expediteur et le sujet) puis, quand on en tape une, LA LETTRE en
 * entier. Pas deux fenetres — on reste chez le facteur, on repose l'enveloppe et l'on
 * prend la suivante.
 *
 * LE TEXTE N'EST PAS DE NOUS : il vient de `lib/courrier.json`, releve sur Poképédia et
 * le Pokedex officiel, et la SOURCE est ecrite sous la lettre. C'est tout ce qui separe
 * une anecdote d'une rumeur, et c'est pour ca qu'elle y est.
 */
function djCourrierRend(boite, sv) {
  if (!boite || !sv) return;
  var lettres = djCourrierBoite(sv);
  /* LA POSTE PEUT ETRE MUETTE UNE SECONDE : le relevé se demande en meme temps que le
   * monde et sans bloquer (50 ko). Le dire valait mieux qu'une boite vide, qu'on aurait
   * lue comme « rien pour moi ». */
  if (!djCourrierPret()) {
    var att = document.createElement('div');
    att.className = 'rien';
    att.textContent = 'la tournée arrive…';
    boite.appendChild(att);
    return;
  }
  if (DJ_LETTRE >= 0 && lettres[DJ_LETTRE]) { djLettreRend(boite, sv, DJ_LETTRE); return; }
  var neufs = djCourrierNeufs(sv);
  var titre = document.createElement('div');
  titre.className = 't';
  titre.textContent = 'BOÎTE  ·  ' + (neufs ? neufs + ' NON LUE(S)' : 'TOUT EST LU');
  boite.appendChild(titre);
  if (!lettres.length) {
    var rien = document.createElement('div');
    rien.className = 'rien';
    rien.textContent = 'rien pour vous — la tournée passe après chaque descente';
    boite.appendChild(rien);
    return;
  }
  lettres.forEach(function (l, i) {
    var r = document.createElement('div');
    r.className = 'rang';
    if (r.style) r.style.setProperty('--o', DJ_LETTRE_COL[l.k] || '#4a8fd6');
    var g = document.createElement('div');
    g.className = 'g';
    var n = document.createElement('span');
    n.className = 'n';
    n.textContent = 'De ' + djLettreDe(l);
    var d = document.createElement('span');
    d.className = 'd';
    d.textContent = djLettreSujet(l);
    g.append(n, d);
    r.appendChild(g);
    /* UN COLIS SE VOIT DE LA BOITE. Sans cette pastille, un cadeau attendrait au fond
     * d'une lettre qu'on n'ouvrira pas — on ne relit pas son courrier. */
    if (l.don && !l.pris) {
      var c = document.createElement('i');
      c.className = 'p fait';
      c.textContent = 'COLIS';
      r.appendChild(c);
    }
    if (!l.lu) {
      var p = document.createElement('i');
      p.className = 'p neuf';
      p.textContent = 'NEUF';
      r.appendChild(p);
    }
    r.appendChild(djVilleBouton(l.lu ? 'RELIRE' : 'OUVRIR', l.lu ? '' : 'achat',
      (function (k) {
        return function () {
          DJ_LETTRE = k;
          /* OUVRIR EST UN GESTE DE LA REGLE — donc il passe par l'arbitre en ligne, comme
           * un achat : la boite appartient a l'equipe, et l'ami doit voir que la lettre
           * est lue. */
          djHubAgit({ quoi: 'lettre', i: k }, function () {
            return { ok: djLettreOuvre(sv, k), dit: '' };
          });
          djVilleRend();
        };
      }(i))));
    boite.appendChild(r);
  });
}

/** LA COULEUR D'UNE SORTE DE LETTRE. Quatre sortes, quatre liserés : on reconnait une
 *  fiche chiffree d'une etymologie sans lire le sujet. */
var DJ_LETTRE_COL = { dex: '#4a8fd6', ety: '#c9a227', sexe: '#d4557f', fiche: '#6fbf5a' };

/** UNE LETTRE OUVERTE. L'expediteur avec son portrait, le texte EN ENTIER — c'est la
 *  seule chose qu'on vient lire, donc elle ne se tronque pas —, la source dessous, et le
 *  colis s'il y en a un. */
function djLettreRend(boite, sv, i) {
  var l = djCourrierBoite(sv)[i];
  if (!l) { DJ_LETTRE = -1; return; }
  var t = document.createElement('div');
  t.className = 't';
  t.textContent = 'LETTRE  ·  ' + (i + 1) + '/' + djCourrierBoite(sv).length;
  boite.appendChild(t);
  var d = document.createElement('div');
  d.className = 'lettre';
  if (d.style) d.style.setProperty('--o', DJ_LETTRE_COL[l.k] || '#4a8fd6');
  /* LE VISAGE DE L'EXPEDITEUR. Le dex du monde donne le numero et le dossier de forme
   * (`djFiche`), le relevé du courrier ne porte que le numero : c'est la meme route de
   * portrait que partout ailleurs, on n'en fabrique pas une deuxieme. */
  var f = (typeof djFiche === 'function' && l.de) ? djFiche(l.de) : null;
  if (f && f.n) {
    var im = document.createElement('img');
    im.className = 'face';
    im.alt = '';
    im.src = djPortrait(f.n, f.f, 0);
    im.onerror = function () { im.remove(); };
    d.appendChild(im);
  }
  var de = document.createElement('b');
  de.className = 'de';
  de.textContent = 'De ' + djLettreDe(l);
  d.appendChild(de);
  var su = document.createElement('i');
  su.className = 'su';
  su.textContent = djLettreSujet(l);
  d.appendChild(su);
  var co = document.createElement('p');
  co.className = 'txt';
  co.textContent = djLettreTexte(l);
  d.appendChild(co);
  var sr = document.createElement('i');
  sr.className = 'src';
  sr.textContent = djLettreSource(l);
  d.appendChild(sr);
  boite.appendChild(d);
  if (l.don && !l.pris) {
    var o = { t: l.don };
    boite.appendChild(djVilleRang(o, [djVilleBouton('PRENDRE', 'achat', function () {
      djHubAgit({ quoi: 'colis', i: i }, function () { return djColisPrend(sv, i); });
      djVilleRend();
    })]));
  }
  var r = document.createElement('div');
  r.className = 'rang';
  if (r.style) r.style.setProperty('--o', '#5b6b83');
  var g2 = document.createElement('div');
  g2.className = 'g';
  var n2 = document.createElement('span');
  n2.className = 'n';
  n2.textContent = 'Reposer l’enveloppe';
  g2.appendChild(n2);
  r.appendChild(g2);
  r.appendChild(djVilleBouton('BOÎTE', '', function () { DJ_LETTRE = -1; djVilleRend(); }));
  boite.appendChild(r);
}

/* ================================================ LE TABLEAU DES MISSIONS ===
 *
 * Le troisieme comptoir du hub (objectif 8). Il n'apparait que parce que cette fonction
 * existe : `djVilleComptoirs` la cherche par `typeof`, et l'onglet reste absent tant
 * qu'elle n'est pas ecrite — un onglet vide est une promesse qu'on ne tient pas.
 *
 * DEUX LISTES DANS LE MEME PANNEAU, comme le stockage montre le sac ET le stockage : le
 * CARNET (ce qu'on porte, avec son avancement) puis le TABLEAU (les trois offres). Le
 * carnet est en tete — c'est lui qui descend. Un tableau seul obligerait a se souvenir de
 * ce qu'on a deja accepte, et les identifiants changent a chaque retour de descente.
 *
 * Il est ici et non dans `donjon-ecran.js` pour la meme raison que la boutique : c'est la
 * grammaire de `#djVille .rang`, et ca se verifie au banc sans navigateur.
 */
function djMissionsRend(boite, sv) {
  if (!boite || !sv) return;
  var pal = Math.max(1, Math.round(sv.palier || 1));
  var pris = djMissionsPrises(sv);
  var titre = document.createElement('div');
  titre.className = 't';
  titre.textContent = 'CARNET  ·  ' + pris.length + '/' + DJ_MISSION_PORTE;
  boite.appendChild(titre);
  if (!pris.length) {
    var rien = document.createElement('div');
    rien.className = 'rien';
    rien.textContent = 'aucune mission en cours — on descend pour soi';
    boite.appendChild(rien);
  }
  pris.forEach(function (m) {
    boite.appendChild(djMissionRang(m, pal, [djVilleBouton('LÂCHER', 'vendre', function () {
      djHubAgit({ quoi: 'lache', id: m.id }, function () { return djMissionLache(sv, m.id); });
    })], true));
  });
  var t2 = document.createElement('div');
  t2.className = 't';
  // LE TABLEAU N'EST PLUS CELUI D'UN PALIER : chaque offre porte SON donjon, et il y en
  // a pour les anciens comme pour celui du jour. Afficher « PALIER 7 » en tete ferait
  // croire que les trois s'y remplissent.
  t2.textContent = 'TABLEAU  ·  LES DONJONS OUVERTS';
  boite.appendChild(t2);
  djMissionsEtal(sv).forEach(function (m, i) {
    var deja = djMissionPrise(sv, m.id);
    /* UNE OFFRE DEJA PRISE GARDE SON BOUTON, eteint. La retirer du tableau ferait
     * disparaitre une ligne sous le doigt au moment ou l'on tape, et l'on ne saurait plus
     * laquelle des trois on vient d'accepter. */
    boite.appendChild(djMissionRang(m, pal, [djVilleBouton(deja ? 'PRISE' : 'PRENDRE',
      deja ? 'bouge' : 'achat', (function (k, mis) {
        return function () {
          djHubAgit({ quoi: 'mission', i: k }, function () { return djMissionPrend(sv, mis); });
        };
      }(i, m)), deja)]));
  });
}

/** UNE LIGNE DE MISSION, a la grammaire de `djVilleRang` : pastille de la forme, l'intitule,
 *  ce que ca demande et ce que ca paie, le bouton a droite. Elle ne peut pas passer par
 *  `djVilleRang`, qui lit un OBJET du catalogue (`djObjet`) — mais elle lui ressemble au
 *  pixel pres, parce que c'est le meme panneau. */
function djMissionRang(m, palier, droite, avance) {
  var f = DJ_MISSION_FORMES[m.k] || { col: '#888' };
  var r = document.createElement('div');
  r.className = 'rang';
  if (r.style) r.style.setProperty('--o', f.col);
  var g = document.createElement('div');
  g.className = 'g';
  var n = document.createElement('span');
  n.className = 'n';
  n.textContent = djMissionTitre(m);
  var d = document.createElement('span');
  d.className = 'd';
  d.textContent = djMissionLigne(m, palier);
  g.append(n, d);
  r.appendChild(g);
  /* L'AVANCEMENT EST UNE PASTILLE A DROITE, pas un mot dans la description : c'est le seul
   * chiffre qu'on vient lire ici, et il doit se trouver sans lire la ligne. Une mission
   * remplie porte une coche — on ferme le panneau et l'on descend chercher l'escalier.
   * AU TABLEAU, PAS DE PASTILLE : un « 0/3 » a cote de PRENDRE se lit comme un avancement
   * qui n'a pas commence, alors que l'intitule dit deja « Abattre 3 ». */
  var p = avance ? djMissionAvance(m) : null;
  if (p) {
    var i = document.createElement('i');
    i.className = 'p' + (p.fait ? ' fait' : '');
    i.textContent = p.dit;
    r.appendChild(i);
  }
  (droite || []).forEach(function (b) { r.appendChild(b); });
  return r;
}

/** CE QUE LA MISSION DEMANDE ET CE QU'ELLE PAIE, en une ligne. L'etage est dit AVANT de
 *  descendre — comme un Wonder Mail annonce « B7F » : sans lui, « rapporter une Baie
 *  Sitrus » se lit comme une fouille au hasard de tout le donjon. */
function djMissionLigne(m, palier) {
  var l = [];
  // L'ETAGE SE LIT DANS LE DONJON DE LA MISSION, pas dans celui ou l'on se trouve : les
  // deux ne sont plus le meme depuis que le bourg laisse choisir ou l'on descend, et la
  // profondeur de depart change avec le palier.
  var et = djMissionEtageDe(m.palier || palier, m);
  if (et) l.push('étage ' + et);
  l.push('+' + Math.max(0, Math.round(m.paie || 0)) + ' P');
  if (m.prime && DJ_OBJETS[m.prime]) l.push('+ ' + djObjetNom({ t: m.prime }));
  if (m.k === 'retrouver') l.push(m.recrute ? 'recrutable' : 'il repart chez lui');
  /* IL Y AVAIT ICI UN « HORS DE CE DONJON » : l'espece nommee venait du biome du palier OU
   * L'ON AVAIT PRIS la mission, boucler une descente changeait de biome, et une « abattre
   * Chenipan » prise en foret n'avait plus personne a abattre dans la congere. L'avis a
   * disparu avec la cause — une mission ne descend plus que dans SON donjon, et son espece
   * vient du pot de ce donjon-la. */
  return l.join('  ·  ');
}

/** L'AVANCEMENT D'UNE MISSION PRISE, ou rien du tout au tableau (elle n'a pas commence).
 *  `fait` n'existe que sur la copie de la partie — au hub, une « battre » affiche donc son
 *  compte a zero, ce qui est exactement sa consigne. */
function djMissionAvance(m) {
  if (!m) return null;
  if (m.k === 'battre') {
    var n = Math.max(1, m.n || 1), f = Math.min(n, m.fait || 0);
    return { dit: f + '/' + n, fait: f >= n };
  }
  if (m.suit) return { dit: '✓', fait: true };
  return null;
}

/**
 * CE QUE LES MISSIONS ONT RAPPORTE, en lignes lisibles. Ici et non dans l'ecran, comme la
 * facture de la defaite (`djPerteLignes`) : les DEUX cartes de fin les affichent —
 * `djFinRend` (l'arcade) et `duoFin` (l'ami). Ce qui est partage c'est le TEXTE, pas le
 * balisage.
 */
function djMissionsLignes(g) {
  var l = [];
  ((g && g.missions) || []).forEach(function (m) {
    var v = '+' + Math.max(0, Math.round(m.paie || 0)) + ' P';
    if (m.prime && DJ_OBJETS[m.prime]) v += ' + ' + djObjetNom({ t: m.prime });
    l.push({ t: 'Mission : ' + m.titre, v: v, c: 'bien' });
  });
  return l;
}

/* ========================================= CE QUE LA CHUTE A COUTE (objectif 10) ===
 *
 * La facture de la defaite, mise en LIGNES lisibles. Elle est ici et non dans
 * `donjon-ecran.js` parce que les DEUX ecrans de fin la montrent — celui de l'arcade
 * (`djFinRend`) et celui de l'ami (`duoFin`). C'est la regle de la maison, deja payee
 * trois fois sur la plaque du bas : ce que les deux ecrans doivent montrer se dessine
 * dans `donjon-rendu.js`, sinon la copie distante perd un morceau en route et l'on met
 * six mois a s'apercevoir que la punition ne s'affiche que d'un cote.
 *
 * Chaque ligne rend `{t, v, c}` — l'intitule, la valeur au bout, la classe. Les deux
 * ecrans n'ont pas la meme charpente (une liste `<li><span><i>` ici, des `<div>` de
 * journal la-bas) : c'est le TEXTE qui est partage, pas le balisage.
 */
function djPerteLignes(g) {
  var p = (g && g.perte) || null;
  if (!p) return [];
  var l = [];
  // L'ARGENT D'ABORD : c'est le seul poste qu'on ne peut pas mettre a l'abri, et le seul
  // chiffre de la carte de fin qu'on retient.
  if (p.argent > 0) l.push({ t: 'Argent porté', v: '−' + p.argent + ' P', c: 'mal' });
  (p.sac || []).forEach(function (o) {
    l.push({ t: o.nom, v: 'du sac', c: 'mal' });
  });
  // LES OBJETS TENUS SONT NOMMES AVEC LEUR PORTEUR. Ils ne sont plus dans le sac depuis
  // qu'on les a equipes : sans cette ligne, un Bandeau de Puissance a 350 P disparaissait
  // sans que rien ne le dise, et l'on cherchait le bug dans le sac.
  (p.tenus || []).forEach(function (o) {
    l.push({ t: o.nom, v: 'tenu par ' + o.qui, c: 'mal' });
  });
  // RIEN A PERDRE SE DIT AUSSI : descendre les mains vides est la seule facon de ne rien
  // payer, et c'est une lecon du vrai jeu. Une carte de fin muette se lirait comme un bug.
  if (!l.length) l.push({ t: 'Rien à perdre : ni argent, ni objet.', v: '', c: '' });
  // LE STOCKAGE, EN DERNIER ET EN CLAIR. C'est la manoeuvre que la defaite doit
  // enseigner ; la dire au moment ou l'on paie est le seul moment ou elle s'apprend.
  l.push({ t: 'Le stockage du hub est intact.', v: '', c: 'bien' });
  return l;
}
