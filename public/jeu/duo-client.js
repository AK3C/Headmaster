/* =========================================================== LE CLIENT DISTANT ===
 * L'ecran de l'ami, et rien de plus.
 *
 * Il ne decide RIEN : pas un degat, pas un pas, pas un tirage. Il recoit un bulletin
 * par tour, le pose dans `DJ`, et laisse `donjon-rendu.js` dessiner — le meme code que
 * chez Antoine. En face, le clavier ne fait qu'envoyer une intention : trois nombres,
 * une trentaine d'octets.
 *
 * C'est le pendant de `donjon-ecran.js`, qui lui tient la partie LOCALE. Les deux ne
 * cohabitent jamais dans la meme page : `duo.html` charge celui-ci, `arcade.html`
 * charge l'autre.
 *
 * Trois choses qu'on ne devine pas :
 *
 *  — `mur` et `vu` arrivent en base64. Ce sont des `Uint8Array` de 1 564 octets : en
 *    JSON nu, chacun ferait quarante kilo-octets d'objet `{"0":1,"1":1,…}` a chaque
 *    tour. Il faut donc les relire ici, et `liquide` redevient un `Set` — le decor
 *    l'interroge par `.has('x,y')`, et un tableau lui aurait rendu une mare invisible
 *    sur laquelle on marche.
 *
 *  — `djGlisse` demande `djCadence(DJ)` pour savoir sur combien de temps etaler un pas.
 *    En local, c'est le battement ou l'attente du stylet ; ici c'est le RESEAU qui
 *    donne le rythme, et on le MESURE (le temps entre deux bulletins) plutot que de le
 *    fixer : un tour peut durer deux secondes comme dix, selon la vitesse de l'autre.
 *
 *  — la page ne demande jamais l'etat. Tout arrive par le flux ; un ecran qui
 *    interrogerait le serveur verrait toujours le tour d'avant.
 * =========================================================================== */

var DJ_DISTANT = true;
var DUO_PLACE = 2;              // la page de l'ami EST le joueur 2
var DUO_FLUX = null;
var DUO_DERNIER = 0;            // l'heure du dernier bulletin
var DUO_ECART = 900;            // ce qui separe deux tours, mesure
var DUO_PARTIE = false;
var DUO_LIVE = true;            // le tour part a l'horloge — c'est le mode par defaut
var DUO_BAT = 0;                // l'instant, chez NOUS, ou le battement courant est parti
var DUO_DELAI = 0;              // et sa duree, telle que le salon l'annonce
var DUO_DURE = 0;               // ce qu'a VRAIMENT dure le dernier tour, mesure la-bas
var DUO_FIN_T = 0;              // le minuteur de l'ecran de fin
var DUO_SOUCI = 0;              // l'instant du dernier tour saute, s'il y en a eu un

/* LE TEMPS QU'ON LAISSE AU DERNIER COUP. L'ecran de fin arrivait avec le bulletin qui
 * portait le coup fatal : il le recouvrait dans la meme image. On voyait donc « votre
 * equipe est tombee » sans avoir vu QUI avait frappe, ni combien on avait pris — le
 * dernier tour du jeu etait le seul qu'on ne regardait jamais.
 *
 * Deux secondes et demie : l'elan du coup (420 ms), les degats qui montent (1 s) et le
 * temps de lire les deux lignes du journal. C'est long pour une transition, et c'est
 * exactement ce qu'on veut ici — c'est la fin d'une descente de vingt minutes. */
var DUO_FIN_ATTENTE = 2500;

(function () {
  var q = new URLSearchParams(location.search);
  if (q.get('j') === '1') DUO_PLACE = 1;
}());

/* ------------------------------------------------------------------ l'arrivee ---- */

/** Un `Uint8Array` depuis le base64 du salon. */
function duoOctets(b64) {
  if (!b64) return null;
  var bin = atob(b64);
  var u = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

/**
 * LE BULLETIN DEVIENT LA PARTIE. On ne fusionne pas finement : a chaque tour, l'etat
 * qui arrive EST la verite. Recopier champ par champ aurait demande de savoir lesquels
 * peuvent changer — et la reponse est « tous ».
 *
 * Seule la carte est conservee d'un tour a l'autre : elle n'est envoyee qu'a l'arrivee
 * d'un etage, et c'est tout l'interet du bulletin en deux temps.
 */
function duoApplique(b, complet) {
  if (!b) return;
  var avant = DJ;
  var e = {};
  for (var k in b) if (Object.prototype.hasOwnProperty.call(b, k)) e[k] = b[k];

  if (complet && b.carte) {
    e.carte = { w: b.carte.w, h: b.carte.h, salles: b.carte.salles, mur: duoOctets(b.carte.mur) };
    e.liquide = new Set(b.liquide || []);
    e.pieges = b.pieges || {};
    e.feux = b.feux || [];
  } else if (avant) {
    e.carte = avant.carte;
    e.liquide = avant.liquide;
    e.pieges = avant.pieges;
    e.feux = avant.feux;
  }
  e.vu = duoOctets(b.vu) || (avant && avant.vu) || null;
  // LA COUPURE EST A NOUS. `djDessine` la decide a chaque image, d'apres la largeur de
  // CET ecran, et `djSepare` s'appuie sur la valeur precedente pour ne pas clignoter a
  // la limite. Repartir de zero a chaque bulletin, c'est effacer cette memoire vingt
  // fois par minute — et c'est ce qui empechait l'ecran de l'ami de rester separe.
  e.coupe = !!(avant && avant.coupe);
  e.types = (typeof DJ_MONDE !== 'undefined' && DJ_MONDE && DJ_MONDE.types) || (avant && avant.types) || {};

  // LES INSTANTS SE REPOSENT SUR NOTRE HORLOGE. Le salon n'envoie que des AGES — « ce
  // pas a commence il y a 120 ms » — parce que son horloge n'est pas la notre. Sans
  // cette ligne, `djOu` compare `Date.now()` a un temps venu d'une autre machine : le
  // personnage se teleporte a l'arrivee, revient au depart quand notre horloge rattrape
  // l'instant annonce, et le glissement ne se joue qu'apres. Trois mouvements pour un
  // pas, et c'est exactement ce qu'on voyait.
  var ici = Date.now();
  e.flottants = duoDate(b.flottants, ici);
  e.coups = duoDate(b.coups, ici);
  e.traits = duoDate(b.traits, ici);

  // LES SPRITES NE SE RECHARGENT PAS A CHAQUE TOUR. `djImage` garde ses planches dans
  // `DJ_IMAGES` : on se contente de les demander pour tout acteur qu'on voit passer,
  // et la deuxieme demande rend celle d'avant.
  (e.acteurs || []).forEach(function (a) {
    a.at = a.atAge === null || a.atAge === undefined ? 0 : ici - a.atAge;
    a.touche = a.toucheAge === null || a.toucheAge === undefined ? 0 : ici - a.toucheAge;
    if (typeof djImage === 'function') djImage(a.num, a.forme);
    // L'animation du pas a besoin d'une phase propre a chaque acteur, sinon tous les
    // Pokemon clignent des yeux ensemble. Elle ne voyage pas sur le reseau : c'est du
    // dessin, elle se tire ici.
    a.phase = (avant && duoMeme(avant, a) && duoMeme(avant, a).phase) || Math.random();
  });

  DJ = e;
  DUO_PARTIE = true;
  var t = Date.now();
  if (DUO_DERNIER) {
    // on lisse : un aller-retour un peu long ne doit pas faire patiner le pas suivant
    var ecart = Math.max(250, Math.min(6000, t - DUO_DERNIER));
    DUO_ECART = Math.round(DUO_ECART * 0.6 + ecart * 0.4);
  }
  DUO_DERNIER = t;
  // LE RYTHME ARRIVE EN TEMPS RESTANT, pas en heure de depart : les deux horloges ne
  // sont pas a la meme heure, et une minute d'ecart aurait rempli la jauge d'un coup.
  // On la recale donc sur NOTRE horloge a chaque bulletin.
  if (typeof b.live === 'boolean') DUO_LIVE = b.live;
  DUO_DELAI = b.delai || 0;
  // La duree REELLE du dernier tour : le battement n'est qu'un plafond, et quand les
  // deux joueurs vont vite le tour part au plancher. Un glissement calcule sur le
  // battement deborderait alors sur le tour suivant.
  if (b.dure) DUO_DURE = Math.round(DUO_DURE ? DUO_DURE * 0.5 + b.dure * 0.5 : b.dure);
  DUO_BAT = DUO_LIVE && DUO_DELAI ? t - Math.max(0, DUO_DELAI - (b.reste || 0)) : 0;
  duoLiveMaj();
  // La jauge est posee ICI en plus de la boucle : un onglet en arriere-plan n'anime
  // rien (le navigateur suspend `requestAnimationFrame`), et au retour on veut voir le
  // battement juste plutot qu'une jauge figee sur l'etat d'il y a dix minutes.
  duoBatRend();
  duoEcran();
  if (typeof djRendHautDuo === 'function') djRendHautDuo();
  // UNE DESCENTE A UNE FIN, et il faut la dire — mais PAS TOUT DE SUITE. Le bulletin
  // qui l'annonce est aussi celui qui porte le coup fatal : le recouvrir a l'instant ou
  // il arrive, c'est cacher la seule chose qu'on veut voir.
  if (e.fini) duoFinBientot(e.fini); else duoFinAnnule();
}

/** Les animations du bulletin, redatees sur notre horloge. */
function duoDate(liste, ici) {
  return (liste || []).map(function (o) {
    var c = {};
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) c[k] = o[k];
    c.t0 = (typeof o.age === 'number') ? ici - o.age : ici;
    return c;
  });
}

/** Le meme acteur dans l'etat precedent — par place pour un heros, par position pour
 *  le reste : un ennemi n'a pas d'identite stable d'un tour a l'autre. */
function duoMeme(avant, a) {
  var l = avant.acteurs || [];
  for (var i = 0; i < l.length; i++) {
    var b = l[i];
    if (a.joueur && b.joueur === a.joueur) return b;
    if (!a.joueur && b.espece === a.espece && b.x === a.x && b.y === a.y) return b;
  }
  return null;
}

/* ------------------------------------------------------------------- le rythme --- */

/**
 * Ce que `djGlisse` demande : sur combien de temps etaler un pas.
 *
 * En LIVE, c'est le battement — il est connu d'avance et c'est lui qui fait la duree du
 * tour ; l'ecart mesure, lui, contiendrait aussi l'aller-retour reseau et ferait
 * marcher le personnage un peu trop lentement a chaque pas.
 *
 * En tour par tour, rien n'est connu d'avance : un tour dure ce que l'autre joueur met
 * a se decider. On retombe alors sur l'ecart MESURE entre deux bulletins.
 */
function djCadence() {
  if (!DUO_LIVE) return DUO_ECART;
  // Le plus court des deux : le tour qu'on vient de vivre, et le battement annonce. Un
  // tour parti au plancher dure moins que le battement — s'etaler sur le battement
  // ferait marcher le personnage par-dessus le tour suivant.
  var d = DUO_DURE && DUO_DELAI ? Math.min(DUO_DURE, DUO_DELAI) : (DUO_DURE || DUO_DELAI);
  return d || DUO_ECART;
}

/* -------------------------------------------------------------------- le live ---- */

/** Ou en est le battement, de 0 a 1. Il court sur NOTRE horloge entre deux bulletins :
 *  le salon n'en envoie un que par tour, et une jauge qui n'avancerait qu'a ce
 *  moment-la sauterait de zero a plein sans rien montrer. */
function duoLivePart() {
  if (!DUO_LIVE || !DUO_DELAI || !DUO_BAT) return 0;
  return Math.max(0, Math.min(1, (Date.now() - DUO_BAT) / DUO_DELAI));
}

/** La jauge, redessinee a chaque image — c'est la seule chose de l'ecran qui bouge
 *  entre deux tours, et c'est elle qui dit combien de temps il reste pour choisir. */
function duoBatRend() {
  var b = $('#djBat');
  if (!b || !b.classList) return;
  var on = !!(DUO_LIVE && DJ && !DJ.fini && DUO_PARTIE);
  b.classList.toggle('on', on);
  if (!on) return;
  // L'ambre dit « un ennemi est la » : c'est la meme lecture qu'en local, et c'est aussi
  // le moment ou le battement passe de 500 ms a deux secondes.
  b.classList.toggle('chaud', DUO_DELAI >= 1000);
  var i = b.children && b.children[0];
  if (i && i.style) i.style.width = Math.round(duoLivePart() * 100) + '%';
}

function duoLiveMaj() {
  var b = $('#duoLive');
  if (!b) return;
  b.textContent = DUO_LIVE ? '▶ LIVE' : '▪ TOUR PAR TOUR';
  if (b.classList) b.classList.toggle('on', DUO_LIVE);
}

/** On demande le changement, on ne l'applique pas : c'est le salon qui tient le rythme,
 *  et les deux ecrans doivent le recevoir ensemble. */
function duoLiveBascule() {
  fetch(DUO_BASE + '/api/live', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ on: !DUO_LIVE }),
  }).then(function (r) { return r.json(); }).then(function (d) {
    if (d && typeof d.live === 'boolean') { DUO_LIVE = d.live; duoLiveMaj(); }
  }).catch(function () {});
}

/* -------------------------------------------------------------------- l'ecran ---- */

function duoTexte(id, t) { var n = $(id); if (n) n.textContent = t; }

/** Le bandeau du haut et le journal : c'est `djRendHaut` de l'ecran local, en plus
 *  court — la mini-carte, l'etage, les quatre dernieres lignes. */
function djRendHautDuo() {
  if (!DJ) return;
  if (typeof djMiniRend === 'function') djMiniRend(DJ);
  duoTexte('#djEtage', 'ÉTAGE ' + DJ.etage
    + (DJ.boss && DJ.boss.pv > 0 ? ' · ' + String(DJ.boss.nom).toUpperCase() : ''));
  // Le mot du haut dit d'abord l'incident (six secondes), sinon l'ecran separe.
  var souci = DUO_SOUCI && (Date.now() - DUO_SOUCI) < 6000;
  duoTexte('#djEtat', souci ? 'un tour a sauté' : (DJ.coupe ? 'écran séparé' : ''));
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

/**
 * LA PLAQUE DU BAS. Les deux heros, leurs PV, et les attaques — celles de l'ami sont
 * des BOUTONS, celles d'Antoine ne le sont pas : on ne joue pas le Pokemon de l'autre.
 * On garde les classes de `donjon.css` pour que ce soit, au pixel, la meme plaque que
 * sur l'iPad.
 */
function duoEcran() {
  if (!DJ) return;
  [1, 2].forEach(function (n) {
    var a = (DJ.acteurs || []).filter(function (x) { return x.k === 'joueur' && x.joueur === n; })[0];
    var p = $('#djP' + n);
    if (!a || !p) return;
    duoTexte('#djN' + n, a.nom);
    duoTexte('#djL' + n, 'Niv.' + a.niveau);
    var pc = Math.max(0, Math.min(1, a.pv / (a.pvMax || 1)));
    var barre = $('#djPv' + n + ' i');
    if (barre) barre.style.width = (pc * 100).toFixed(1) + '%';
    duoTexte('#djPvn' + n, a.pv + '/' + a.pvMax);
    var im = $('#djIm' + n);
    if (im && typeof djPortrait === 'function') {
      var src = djPortrait(a.num, a.forme);
      if (im.getAttribute('src') !== src) im.setAttribute('src', src);
    }
    // CELUI QUI A DEJA CHOISI SE VOIT. C'est la seule chose qui dise « on t'attend » —
    // sans elle, chacun croit que l'autre reflechit encore.
    if (p.classList) p.classList.toggle('pret', !!a.choix);
    duoTexte('#djC' + n, n === DUO_PLACE ? 'toi' : 'en face');
    duoBoutons(n, a, n === DUO_PLACE);
  });
}

function duoBoutons(n, a, sien) {
  var boite = $('#djA' + n);
  if (!boite) return;
  boite.textContent = '';
  (a.moves || []).forEach(function (m, i) {
    var b = document.createElement('button');
    b.className = 'mv';
    // LES ATTAQUES DE L'AUTRE SE LISENT, ELLES NE SE TAPENT PAS. On ne les grise pas
    // pour autant : `disabled` pose les rayures du bouton epuise, et son Pokemon
    // aurait l'air a court de PP alors qu'il va tres bien.
    if (!sien) b.style.pointerEvents = 'none';
    b.disabled = sien && (m.reste <= 0 || a.pv <= 0 || !!DJ.fini);
    b.style.setProperty('--t', typeof djCouleurTypeDuo === 'function' ? djCouleurTypeDuo(m.type) : '#243244');
    b.innerHTML = '<span class="mn">' + (sien ? (i + 1) + '. ' : '') + m.nom + '</span>'
      + '<span class="mp">' + m.reste + '/' + m.pp + '</span>';
    if (sien) b.onclick = function () { duoEnvoie({ t: 'attaque', i: i }); };
    boite.appendChild(b);
  });
}

/** Les couleurs de type, reprises de l'ecran local : la plaque doit se lire pareil des
 *  deux cotes, et un bouton gris ne dit pas si l'attaque est efficace. */
function djCouleurTypeDuo(t) {
  var c = {
    Normal: '#9098a1', Fire: '#e8663d', Water: '#4f8fd6', Electric: '#e0c020',
    Grass: '#5fbd58', Ice: '#74cec0', Fighting: '#ce4069', Poison: '#a864c8',
    Ground: '#d97845', Flying: '#8fa9de', Psychic: '#f76f88', Bug: '#93c12e',
    Rock: '#c7b78b', Ghost: '#5269ac', Dragon: '#0a6dc4', Dark: '#5a5465',
    Steel: '#5a8ea1', Fairy: '#ec8fe6',
  };
  return c[t] || '#141c28';
}

/** L'ecran de fin, dans deux secondes et demie — le temps de voir le coup qui nous a
 *  tues. Une seule fois : les bulletins suivants portent le meme `fini`. */
function duoFinBientot(fini) {
  if (DUO_FIN_T) return;
  DUO_FIN_T = setTimeout(function () { DUO_FIN_T = 0; duoFin(fini); }, DUO_FIN_ATTENTE);
}

/** Une nouvelle descente pendant l'attente annule l'ecran de fin : sans ca, il tombait
 *  par-dessus l'etage qu'on venait de rouvrir. */
function duoFinAnnule() {
  if (!DUO_FIN_T) return;
  clearTimeout(DUO_FIN_T);
  DUO_FIN_T = 0;
}

/**
 * CE QUI NOUS A TUES. Le journal le dit deja — « Nidoran♂ utilise Double-Dard. −9 PV. »
 * puis « Pikachu est K.O. ! » — mais il est en bas de l'ecran du donjon, que l'ecran de
 * fin recouvre. On remonte donc jusqu'au dernier K.O. et on emporte le coup qui l'a
 * porte : deux lignes, et l'on sait.
 */
function duoCause() {
  var j = (DJ && DJ.journal) || [];
  var i = -1;
  for (var k = j.length - 1; k >= 0; k--) {
    if (/K\.?O\.?/.test(j[k].t || '')) { i = k; break; }
  }
  // DEUX LIGNES, pas trois : le coup, puis le K.O. La troisieme ramenait l'annonce de
  // l'etage ou une ligne de niveau, qui ne disent rien de ce qui vient d'arriver.
  if (i < 0) return j.slice(-2);
  return j.slice(Math.max(0, i - 1), i + 1);
}

/** Les lignes du journal, posees sur l'ecran de fin. Vide = on n'affiche rien. */
function duoLignes(l) {
  var b = $('#attJ');
  if (!b) return;
  b.textContent = '';
  (l || []).forEach(function (x) {
    var d = document.createElement('div');
    d.className = x.c || '';
    d.textContent = x.t;
    b.appendChild(d);
  });
  if (b.style) b.style.display = (l && l.length) ? '' : 'none';
}

/** LA FIN. On reprend l'ecran d'attente plutot que d'en dessiner un autre : c'est le
 *  meme moment du jeu — on ne joue pas, on decide de recommencer. Le bouton n'est la
 *  que pour le joueur 1, qui commande la descente. */
function duoFin(fini) {
  DUO_PARTIE = false;
  var gagne = fini === 'gagne';
  var etage = (DJ && DJ.etage) || 0;
  duoAttente(true,
    gagne ? 'Le donjon est bouclé !' : 'Votre équipe est tombée',
    gagne ? 'Vous êtes remontés à l\'air libre.'
      : 'Tombés à l\'étage ' + etage + ' — les niveaux gagnés ne sont pas gardés.');
  // ... et ON DIT CE QUI S'EST PASSE : le coup, puis le K.O.
  duoLignes(gagne ? [] : duoCause());
  var b = $('#attGo');
  if (b) b.textContent = 'REDESCENDRE';
}

/* ------------------------------------------------------------------ l'intention -- */

var DUO_ENVOI = 0;

/**
 * ON ENVOIE UNE INTENTION, PAS UN COUP. Le serveur la note et attend l'autre : tant
 * que le tour n'est pas parti, on peut changer d'avis — c'est la regle du jeu local,
 * et elle vaut ici aussi.
 *
 * Le garde-fou : une touche maintenue repose la meme intention vingt fois par seconde.
 * Inutile d'inonder le reseau pour redire la meme chose.
 */
function duoEnvoie(choix) {
  if (!DJ || DJ.fini || !DUO_PARTIE) return;
  var t = Date.now();
  if (t - DUO_ENVOI < 60) return;
  DUO_ENVOI = t;
  fetch(DUO_BASE + '/api/choix', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ j: DUO_PLACE, choix: choix }),
  }).catch(function () {});
}

/* ---------------------------------------------------------------- le stylet ----- */

/**
 * VISER AVEC LE DOIGT. L'iPad n'a pas de clavier : sans ca, le joueur 1 qui ouvre ce
 * lien sur sa tablette ne peut pas faire un pas. C'est `djVise` de l'ecran local, pour
 * le heros de CETTE page — meme geometrie, donc meme geste : on pointe ou l'on veut
 * aller, le personnage marche vers la pointe, et viser le personnage lui-meme fait
 * passer le tour.
 */
function duoVise(cx, cy) {
  var a = duoMoi();
  var cv = $('#djVue');
  if (!DJ || !a || a.pv <= 0 || !cv || !cv.getBoundingClientRect) return;
  var r = cv.getBoundingClientRect();
  var W = r.width, H = r.height;
  var px = cx - r.left, py = cy - r.top;
  var t, ox, oy;
  if (!DJ.coupe) {
    var js = (DJ.acteurs || []).filter(function (k) { return k.k === 'joueur'; });
    var b = js[1] && js[1].pv > 0 ? js[1] : js[0];
    t = djTuileTaille(W, H, false);
    ox = W / 2 - ((js[0].x + b.x) / 2) * t - t / 2;
    oy = H / 2 - ((js[0].y + b.y) / 2) * t - t / 2;
  } else {
    // ECRAN COUPE : chacun sa moitie, et on ne vise que dans la sienne. Pointer chez
    // l'autre ferait partir son propre heros dans une direction tiree d'une camera qui
    // n'est pas la sienne.
    var lv = Math.floor(W / 2);
    var mienne = DUO_PLACE === 1 ? px <= lv : px > lv;
    if (!mienne) return;
    t = djTuileTaille(W, H, true);
    ox = (DUO_PLACE === 1 ? (lv - 1) / 2 : lv + 1 + (W - lv - 1) / 2) - a.x * t - t / 2;
    oy = H / 2 - a.y * t - t / 2;
  }
  var hx = ox + a.x * t + t / 2, hy = oy + a.y * t + t / 2;
  var vx = px - hx, vy = py - hy;
  if (Math.abs(vx) < t * DJ_MORT && Math.abs(vy) < t * DJ_MORT) return duoEnvoie({ t: 'attend' });
  var d = djDirVers(vx, vy);
  duoEnvoie({ t: 'pas', dx: d[0], dy: d[1] });
}

/** Le heros de cette page. */
function duoMoi() {
  return (DJ && DJ.acteurs || []).filter(function (x) {
    return x.k === 'joueur' && x.joueur === DUO_PLACE;
  })[0] || null;
}

(function () {
  var cv = $('#djVue');
  if (!cv || !cv.addEventListener) return;
  var pose = null;
  // LE DOIGT MAINTENU CONTINUE DE MARCHER. Le tour ne part que lorsque l'autre a
  // choisi : sans cette repetition, un doigt pose sans bouger ne redonnerait jamais son
  // intention et le heros s'arreterait au premier tour resolu.
  //
  // 150 ms et non 300 : le salon fait partir le tour des que TOUT LE MONDE a choisi et
  // que le plancher est passe (400 ms au calme). Une intention reposee toutes les
  // 300 ms arrivait parfois apres ce plancher — le tour attendait alors le battement,
  // 500 ms, et le jeu paraissait trainer sans raison. A 150 ms, elle est toujours la
  // avant. Trente octets, deux fois plus souvent : ca ne se voit nulle part ailleurs.
  var rythme = setInterval(function () {
    if (pose && DJ && !DJ.fini) duoVise(pose.x, pose.y);
  }, 150);
  cv.addEventListener('pointerdown', function (ev) {
    if (ev.target && ev.target.closest && ev.target.closest('button')) return;
    pose = { x: ev.clientX, y: ev.clientY };
    if (cv.setPointerCapture && ev.pointerId !== undefined) {
      try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
    }
    duoVise(ev.clientX, ev.clientY);
    ev.preventDefault();
  });
  cv.addEventListener('pointermove', function (ev) {
    if (!pose) return;
    pose = { x: ev.clientX, y: ev.clientY };
    duoVise(ev.clientX, ev.clientY);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) {
    cv.addEventListener(n, function () { pose = null; });
  });
  if (typeof window !== 'undefined') window.addEventListener('blur', function () { pose = null; });
  void rythme;
}());

window.addEventListener('keydown', function (ev) {
  if (!DJ || !DUO_PARTIE) return;
  var ou = ev.target && ev.target.tagName;
  if (ou === 'INPUT' || ou === 'TEXTAREA') return;
  var chiffre = /^Digit([1-4])$/.exec(ev.code || '');
  if (!chiffre && /^[1-4]$/.test(ev.key || '')) chiffre = [null, ev.key];
  if (chiffre) { ev.preventDefault(); return duoEnvoie({ t: 'attaque', i: +chiffre[1] - 1 }); }
  // `djTouche` vit dans les regles : les memes touches ici et sur l'iPad, y compris le
  // pave numerique et les diagonales.
  var d = typeof djTouche === 'function' ? djTouche(ev.code || '') : null;
  if (!d) return;
  ev.preventDefault();
  if (!d[0] && !d[1]) return duoEnvoie({ t: 'attend' });
  duoEnvoie({ t: 'pas', dx: d[0], dy: d[1] });
});

/* --------------------------------------------------------------------- le flux --- */

function duoAttente(on, titre, texte) {
  var a = $('#att');
  if (!a) return;
  // les lignes de « ce qui nous a tues » n'appartiennent qu'a l'ecran de fin : toute
  // autre ouverture (l'attente, la partie arretee) repart sans elles
  duoLignes([]);
  if (on) a.classList.remove('off'); else a.classList.add('off');
  if (titre) duoTexte('#attT', titre);
  if (texte) duoTexte('#attP', texte);
  // Le joueur 1 ne PATIENTE pas : c'est lui qui lance. On lui montre son equipe et le
  // bouton, et on eteint la roue — rien n'arrive tant qu'il n'a pas descendu.
  var l = $('#lance'), o = $('#attO');
  var commande = on && DUO_PLACE === 1;
  if (l) l.hidden = !commande;
  if (o) o.style.display = commande ? 'none' : '';
}

/* ------------------------------------------------------------------ le depart ---- */

/** LES DEUX EQUIPES, choisies une fois puis gardees. Une liste de mille quatre cents
 *  especes ne se parcourt pas : le champ natif du navigateur se cherche au clavier, et
 *  c'est exactement ce qu'il faut ici — on tape « pika », on descend. */
function duoRemplit() {
  var m = (typeof DJ_MONDE !== 'undefined' && DJ_MONDE && DJ_MONDE.especes) || null;
  if (!m || DUO_PLACE !== 1) return;
  var noms = Object.keys(m).map(function (id) { return { id: id, nom: m[id].m || id }; })
    .sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
  [['#selUn', 'pd_duo_un', 'pikachu'], ['#selDeux', 'pd_duo_deux', 'kubfu']].forEach(function (c) {
    var sel = $(c[0]);
    if (!sel || sel.options.length) return;
    var garde = '';
    try { garde = localStorage.getItem(c[1]) || ''; } catch (e) {}
    noms.forEach(function (n) {
      var o = document.createElement('option');
      o.value = n.id; o.textContent = n.nom;
      sel.appendChild(o);
    });
    sel.value = (garde && m[garde]) ? garde : c[2];
    sel.onchange = function () { try { localStorage.setItem(c[1], sel.value); } catch (e) {} };
  });
}

/** DESCENDRE. Le bouton n'existe que chez le joueur 1 ; le salon refuse de toute facon
 *  de fabriquer une partie par-dessus une autre sans qu'on l'ait arretee. */
function duoDescend() {
  var b = $('#attGo');
  if (b) { b.disabled = true; b.textContent = 'ON DESCEND…'; }
  fetch(DUO_BASE + '/api/partie', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      un: ($('#selUn') || {}).value || 'pikachu',
      deux: ($('#selDeux') || {}).value || 'kubfu',
      palier: 1,
    }),
  }).then(function (r) { return r.json(); }).then(function (d) {
    if (b) { b.disabled = false; b.textContent = 'DESCENDRE'; }
    if (d && d.error) duoTexte('#attP', 'Le donjon n\'a pas voulu : ' + d.error);
  }).catch(function () {
    if (b) { b.disabled = false; b.textContent = 'DESCENDRE'; }
    duoTexte('#attP', 'Le salon ne répond pas.');
  });
}

function duoBranche() {
  if (DUO_FLUX) { try { DUO_FLUX.close(); } catch (e) {} }
  DUO_FLUX = new EventSource(DUO_BASE + '/api/flux?j=' + DUO_PLACE);

  DUO_FLUX.addEventListener('bonjour', function (m) {
    var d = JSON.parse(m.data || '{}');
    if (typeof d.live === 'boolean') { DUO_LIVE = d.live; duoLiveMaj(); }
    if (!d.partie) {
      DUO_PARTIE = false;
      if (DUO_PLACE === 1) {
        duoAttente(true, 'À toi de descendre',
          'Choisis vos deux Pokémon. Ton ami rejoint tout seul dès que la descente commence.');
      } else {
        duoAttente(true, 'On attend la partie…',
          'La descente n\'est pas commencée. Laisse cet onglet ouvert : il se réveillera tout seul.');
      }
    }
  });

  DUO_FLUX.addEventListener('etage', function (m) {
    duoApplique(JSON.parse(m.data), true);
    duoAttente(false);
  });

  DUO_FLUX.addEventListener('tour', function (m) {
    duoApplique(JSON.parse(m.data), false);
    duoAttente(false);
  });

  /* LA FIN ANNONCEE PAR LE SALON — l'arret demande, ou la partie qui casse. Ce n'est
   * pas la meme chose qu'une equipe tombee, et ca ne doit pas se dire pareil : ici, il
   * n'y a rien a voir derriere, donc pas d'attente.
   *
   * On compare sur « casse » et non sur la phrase entiere : le salon ecrit ses raisons
   * sans accent, la page les testait AVEC (« a cassé ») — la comparaison etait donc
   * toujours fausse, et un donjon qui venait de casser s'annoncait « on attend la
   * suivante ». C'est exactement le « il arrive sans raison » : la raison existait,
   * elle n'etait jamais affichee. */
  DUO_FLUX.addEventListener('fin', function (m) {
    var d = JSON.parse(m.data || '{}');
    DUO_PARTIE = false;
    duoFinAnnule();
    var casse = String(d.raison || '').indexOf('casse') >= 0;
    duoAttente(true,
      casse ? 'Le donjon s\'est arrêté' : 'La partie est terminée',
      casse ? ('Une règle a cassé en chemin' + (d.detail ? ' (' + d.detail + ')' : '')
        + ' — la descente est perdue, mais le salon tient toujours.')
        : 'On attend la suivante.');
    var b = $('#attGo');
    if (b) b.textContent = 'REDESCENDRE';
  });

  /* UN TOUR SAUTE N'EST PLUS UNE FIN DE PARTIE. Le salon reessaie, et nous dit qu'il y
   * a eu un trou : sans ce mot, le donjon semble bégayer sans raison. */
  DUO_FLUX.addEventListener('souci', function () {
    DUO_SOUCI = Date.now();
    if (typeof djRendHautDuo === 'function') djRendHautDuo();
  });

  // EventSource se rebranche tout seul, mais pas quand le salon a redemarre pendant la
  // coupure : on redemande alors l'etat complet en rouvrant le flux.
  DUO_FLUX.onerror = function () {
    if (DUO_FLUX.readyState === 2) setTimeout(duoBranche, 2000);
  };
}

/* ------------------------------------------------------------------ la boucle ---- */

/** Soixante images par seconde, pour un jeu ou rien ne bouge entre deux tours : c'est
 *  le glissement du pas, la respiration des sprites et la lumiere qui vivent la. */
function duoBoucle() {
  DJ_ANIM = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  if (DJ && typeof djDessine === 'function') djDessine();
  duoBatRend();
  requestAnimationFrame(duoBoucle);
}

/* ---------------------------------------------------------------- au demarrage --- */

(function () {
  // Le monde sert aux types et aux noms ; il n'est pas indispensable pour dessiner,
  // donc on ne bloque pas dessus.
  fetch(api('/api/pmd/monde')).then(function (r) { return r.json(); })
    .then(function (m) { DJ_MONDE = m; duoRemplit(); })
    .catch(function () {});
  var go = $('#attGo');
  if (go) go.onclick = duoDescend;
  var lv = $('#duoLive');
  if (lv) lv.onclick = duoLiveBascule;
  duoLiveMaj();
  if (DUO_PLACE === 1) {
    duoAttente(true, 'À toi de descendre',
      'Choisis vos deux Pokémon. Ton ami rejoint tout seul dès que la descente commence.');
  }
  duoBranche();
  requestAnimationFrame(duoBoucle);
}());
