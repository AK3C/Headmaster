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
  e.types = (typeof DJ_MONDE !== 'undefined' && DJ_MONDE && DJ_MONDE.types) || (avant && avant.types) || {};

  // LES SPRITES NE SE RECHARGENT PAS A CHAQUE TOUR. `djImage` garde ses planches dans
  // `DJ_IMAGES` : on se contente de les demander pour tout acteur qu'on voit passer,
  // et la deuxieme demande rend celle d'avant.
  (e.acteurs || []).forEach(function (a) {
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
  duoEcran();
  if (typeof djRendHautDuo === 'function') djRendHautDuo();
  // UNE DESCENTE A UNE FIN, et il faut la dire. Sans ca, le donjon se fige sur le
  // dernier tour et personne ne sait si l'on a gagne, perdu, ou si le reseau a lache.
  if (e.fini) duoFin(e.fini);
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

/** Ce que `djGlisse` demande : sur combien de temps etaler un pas. En reseau, c'est
 *  l'ecart mesure entre deux bulletins — ni plus court (le personnage arriverait et
 *  attendrait), ni plus long (il n'arriverait jamais). */
function djCadence() { return DUO_ECART; }

/* -------------------------------------------------------------------- l'ecran ---- */

function duoTexte(id, t) { var n = $(id); if (n) n.textContent = t; }

/** Le bandeau du haut et le journal : c'est `djRendHaut` de l'ecran local, en plus
 *  court — la mini-carte, l'etage, les quatre dernieres lignes. */
function djRendHautDuo() {
  if (!DJ) return;
  if (typeof djMiniRend === 'function') djMiniRend(DJ);
  duoTexte('#djEtage', 'ÉTAGE ' + DJ.etage
    + (DJ.boss && DJ.boss.pv > 0 ? ' · ' + String(DJ.boss.nom).toUpperCase() : ''));
  duoTexte('#djEtat', DJ.coupe ? 'écran séparé' : '');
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

/** LA FIN. On reprend l'ecran d'attente plutot que d'en dessiner un autre : c'est le
 *  meme moment du jeu — on ne joue pas, on decide de recommencer. Le bouton n'est la
 *  que pour le joueur 1, qui commande la descente. */
function duoFin(fini) {
  DUO_PARTIE = false;
  var gagne = fini === 'gagne';
  duoAttente(true,
    gagne ? 'Le donjon est bouclé !' : 'Votre équipe est tombée',
    gagne ? 'Vous êtes remontés à l\'air libre.'
      : 'La descente s\'arrête là — les niveaux gagnés ne sont pas gardés.');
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
  if (t - DUO_ENVOI < 80) return;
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
  var rythme = setInterval(function () {
    if (pose && DJ && !DJ.fini) duoVise(pose.x, pose.y);
  }, 300);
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

  DUO_FLUX.addEventListener('fin', function (m) {
    var d = JSON.parse(m.data || '{}');
    DUO_PARTIE = false;
    duoAttente(true, 'La partie est terminée',
      d.raison === 'la partie a cassé' ? 'Le donjon s\'est arrêté en chemin.' : 'On attend la suivante.');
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
  if (DUO_PLACE === 1) {
    duoAttente(true, 'À toi de descendre',
      'Choisis vos deux Pokémon. Ton ami rejoint tout seul dès que la descente commence.');
  }
  duoBranche();
  requestAnimationFrame(duoBoucle);
}());
