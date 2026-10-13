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
/* LES PLACES TENUES PAR QUELQU'UN, telles que le salon les voit. Sert a decider qui mene
 * le deuxieme Pokemon : personne a la place 2, c'est la machine — ou le CLAVIER de cet
 * ecran-ci, si quelqu'un s'y pose (`DUO_CLAVIER2`). */
var DUO_TENUES = [];
/* QUELQU'UN A PRIS LE CLAVIER ICI. Meme idee qu'a l'arcade : on part a un joueur, et la
 * premiere touche de jeu fait asseoir le second — sauf si un vrai joueur 2 est deja
 * connecte, auquel cas le clavier n'a rien a commander. */
var DUO_CLAVIER2 = false;

/** La place 2 est-elle tenue par un VRAI joueur ? */
function duoDeuxEnLigne() { return DUO_TENUES.indexOf(2) >= 0; }

/** Cet ecran mene-t-il aussi le deuxieme Pokemon ? Seulement le joueur 1, seulement si
 *  personne ne tient la place 2, et seulement si quelqu'un a pris le clavier. */
function duoTientDeux() {
  return DUO_PLACE === 1 && !duoDeuxEnLigne() && DUO_CLAVIER2;
}
var DUO_FLUX = null;
var DUO_DERNIER = 0;            // l'heure du dernier bulletin
var DUO_ECART = 900;            // ce qui separe deux tours, mesure
var DUO_PARTIE = false;
var DUO_LIVE = true;            // le tour part a l'horloge — c'est le mode par defaut
var DUO_BAT = 0;                // l'instant, chez NOUS, ou le battement courant est parti
var DUO_DELAI = 0;              // et sa duree, telle que le salon l'annonce
var DUO_DURE = 0;               // ce qu'a VRAIMENT dure le dernier tour, mesure la-bas
var DUO_SAUVE = null;           // ou l'on en est : palier, equipe, niveaux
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
  // LA TROISIEME PLACE : le renfort tient la RECRUE, celle que la machine menait jusqu'ici.
  // Le salon refuse `j=3` tant qu'elle n'est pas ouverte, et sert alors la place 1.
  else if (q.get('j') === '3') DUO_PLACE = 3;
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
/** Les pieges qu'on connaissait, plus ceux que le tour vient de reveler. */
function duoPieges(avant, neufs) {
  var out = {};
  var k;
  for (k in (avant || {})) if (Object.prototype.hasOwnProperty.call(avant, k)) out[k] = avant[k];
  for (k in (neufs || {})) if (Object.prototype.hasOwnProperty.call(neufs, k)) out[k] = neufs[k];
  return out;
}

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
    /* LE DECOR DU BOURG — la terre battue, les panneaux, les portes, les lits, le
     * tableau, les maisons. Il arrive en UN champ et se deballe par la fonction des
     * REGLES (`djVilleDeballe`), celle-la meme qui l'a emballe : c'est ce qui fait que le
     * village d'ici est le village de l'arcade, et non une copie a maintenir.
     * Sans paquet, on efface — on vient d'arriver dans un donjon. */
    if (typeof djVilleDeballe === 'function') djVilleDeballe(e, b.villePaquet || null);
  } else if (avant) {
    e.carte = avant.carte;
    e.liquide = avant.liquide;
    /* LES PIEGES DECOUVERTS ARRIVENT EN COURS D'ETAGE. La liste entiere vient avec la
     * carte, mais un piege ne se DESSINE qu'une fois declenche (`vu === 2`), et ca se
     * passe toujours apres : le bulletin de tour porte donc ceux qu'on vient de prendre,
     * et on les POSE sur ceux qu'on avait. Reprendre `avant.pieges` tel quel effacait
     * exactement la nouvelle qu'on venait de recevoir. */
    e.pieges = duoPieges(avant.pieges, b.pieges);
    e.feux = avant.feux;
    // ... et la METEO, qui ne part qu'avec l'etage : sans cette ligne, il pleuvait le
    // temps d'un tour et le ciel se degageait au bulletin suivant.
    e.meteo = avant.meteo;
    /* ... et LE DECOR DU BOURG, pour la meme raison exactement : il voyage avec la carte,
     * donc le bulletin d'un tour n'en dit rien et `e` serait nu. On le reprend tel qu'on
     * l'avait — un village ne change pas entre deux pas. */
    if (typeof djVilleDeballe === 'function') djVilleDeballe(e, avant.villePaquet || null);
  }
  /* LE BULDIZORBE ABAT LES MURS EN PLEIN ETAGE, et la carte ne voyage qu'a l'arrivee :
   * seul le drapeau `murTombe` arrive, et on refait la demolition ICI. `djMursTombent`
   * est idempotente — la rejouer a chaque tour ne change plus rien une fois les murs a
   * terre —, et c'est ce qui permet au bulletin de n'en dire qu'un booleen. Elle doit
   * tomber APRES la reprise de `avant.carte` : c'est cette carte-la qu'elle reecrit. */
  if (b.murTombe && e.carte && typeof djMursTombent === 'function') djMursTombent(e);

  /* LA CARTE DECOUVERTE EST A NOUS, comme la coupure. `e.vu` n'est rempli que par le
   * dessin (`djVueRend`), et le salon ne dessine pas : il n'a rien a en dire. On garde
   * donc la notre d'un tour a l'autre — sinon l'exploration s'effaçait a chaque
   * bulletin et la mini-carte restait desesperement noire.
   *
   * Un ETAGE NEUF repart a zero : c'est un autre donjon, on ne connait rien de lui. Le
   * bulletin complet est justement ce qui dit qu'on vient d'arriver quelque part. */
  if (complet && e.carte) {
    var memeEtage = avant && avant.vu && avant.etage === b.etage
      && avant.carte && avant.carte.w === e.carte.w && avant.carte.h === e.carte.h;
    e.vu = memeEtage ? avant.vu : new Uint8Array(e.carte.w * e.carte.h);
  } else {
    e.vu = (avant && avant.vu) || (e.carte ? new Uint8Array(e.carte.w * e.carte.h) : null);
  }
  /* L'ARENE DU GARDIEN EST ECLAIREE D'UN COUP, ICI COMME A L'ARCADE. Le brouillard
   * (`e.vu`) ne traverse JAMAIS le reseau — chacun decouvre ce qu'il affiche —, donc
   * l'arbitre a beau l'allumer chez lui, l'ami serait entre dans le noir et aurait
   * cherche le gardien a la lampe de poche pendant que l'autre le voyait deja. C'est le
   * seul endroit du jeu ou les deux ecrans doivent montrer la MEME chose sans l'avoir
   * explore, et c'est `arene` qui le dit. Meme chose pour le bourg, qu'on habite. */
  if (e.vu && (b.arene || b.ville)) e.vu.fill(1);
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
  // LA SCENE D'EVOLUTION SE REPOSE SUR NOTRE HORLOGE, comme les coups et les traits :
  // le salon n'envoie que son AGE. Sans cette ligne, elle commencerait au milieu — ou
  // ne commencerait jamais.
  if (b.evo) { e.evo = b.evo; e.evo.t0 = ici - (b.evo.age || 0); } else e.evo = null;
  /* LA QUESTION « LAQUELLE OUBLIER ? » — meme traitement, meme raison : c'est un AGE
   * qui voyage, pas un instant, et le compte a rebours se lit sur l'horloge d'ici. Sans
   * cette ligne, le monde serait gele chez le joueur concerne sans que rien ne s'ouvre
   * pour le degeler. */
  if (b.oubli) { e.oubli = b.oubli; e.oubli.t0 = ici - (b.oubli.age || 0); } else e.oubli = null;
  /* LE DIALOGUE — meme traitement encore. Son `t0` ne sert qu'au delai de secours (le
   * texte avance seul si personne ne tape) ; la machine a ecrire, elle, est datee
   * LOCALEMENT par `djBulleRend`, et c'est voulu : une page arrivee avec deux secondes
   * d'horloge en travers s'afficherait deja ecrite en entier, ou jamais. */
  if (b.bulle) { e.bulle = b.bulle; e.bulle.t0 = ici - (b.bulle.age || 0); } else e.bulle = null;
  /* LE BOURG. Deux drapeaux, et le reste du bulletin fait le travail : la place est un
   * etage comme un autre. Le COMPTOIR voyage avec son age, comme tout instant — c'est lui
   * que `djVilleSuit` lit pour lever la fenetre, et il ne doit se lever qu'une fois (la
   * signature contient `t0`). */
  e.ville = b.ville ? 1 : 0;
  // LE LIEU ET L'HEURE : l'ami est dans la meme piece que nous, et au meme moment de la
  // journee. Le rendu lit `dehors` et `heure` pour la lumiere, `lieuNom` pour le bandeau.
  e.lieu = b.lieu || '';
  e.lieuNom = b.lieuNom || '';
  e.dehors = b.dehors ? 1 : 0;
  e.heure = b.heure || 'jour';
  // L'ARENE ET SON COFFRE : deux champs, et le reste du bulletin fait le travail — la
  // salle du gardien est une carte comme une autre, c'est bien tout l'interet.
  // LA TROISIEME PLACE ET LA PAUSE : deux drapeaux, et sans eux l'ecran continuerait de
  // proposer ses quatre attaques sur un monde arrete.
  // QUI TIENT QUELLE PLACE. Le client s'en sert pour UNE chose : savoir s'il doit tenir
  // le deuxieme Pokemon (place 2 libre = la machine, ou le clavier de cet ecran-ci).
  if (Array.isArray(b.tenues)) {
    var avantDeux = duoDeuxEnLigne();
    DUO_TENUES = b.tenues;
    /* UN VRAI JOUEUR 2 REPREND SON POKEMON, ET CA SE DIT. Le clavier de cet ecran-ci
     * menait le deuxieme ; il le lache — `duoTientDeux()` le fait deja tout seul — mais
     * SANS UN MOT, quatre cases de la plaque s'eteignent d'un coup et l'on croit a une
     * panne. On le dit donc, et l'on repose le siege : s'il repart, la premiere touche
     * fera rasseoir le clavier, comme au debut. */
    if (!avantDeux && duoDeuxEnLigne() && DUO_CLAVIER2) {
      DUO_CLAVIER2 = false;
      if (typeof djDit === 'function' && DJ) {
        djDit(DJ, 'Un deuxième joueur est en ligne : il reprend son Pokémon.', 'bien');
      }
    }
    // ... ET QUAND IL PART, LE CLAVIER NE REPREND PAS TOUT SEUL : la machine mene, et la
    // premiere touche de jeu rasseoit quelqu'un. C'est l'etat du depart, et il est juste.
    if (avantDeux && !duoDeuxEnLigne() && typeof djDit === 'function' && DJ) {
      djDit(DJ, 'Le deuxième joueur a quitté — la machine reprend son Pokémon.', '');
    }
  }
  e.arene = b.arene ? 1 : 0;
  e.coffre = b.coffre || null;
  if (b.comptoir) { e.comptoir = b.comptoir; e.comptoir.t0 = ici - (b.comptoir.age || 0); }
  else e.comptoir = null;
  e.flottants = duoDate(b.flottants, ici);
  e.coups = duoDate(b.coups, ici);
  e.traits = duoDate(b.traits, ici);

  // LES SPRITES NE SE RECHARGENT PAS A CHAQUE TOUR. `djImage` garde ses planches dans
  // `DJ_IMAGES` : on se contente de les demander pour tout acteur qu'on voit passer,
  // et la deuxieme demande rend celle d'avant.
  (e.acteurs || []).forEach(function (a) {
    a.at = a.atAge === null || a.atAge === undefined ? 0 : ici - a.atAge;
    a.touche = a.toucheAge === null || a.toucheAge === undefined ? 0 : ici - a.toucheAge;
    // L'ELAN DU COUP, meme traitement : un instant, donc un age, et il peut etre a venir.
    a.frappeT = a.frappeAge === null || a.frappeAge === undefined ? 0 : ici - a.frappeAge;
    if (typeof djImage === 'function') djImage(a.num, a.forme, a.shiny);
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
  if (b.sauve) duoSauveRecoit(b.sauve);
  if (typeof b.live === 'boolean') DUO_LIVE = b.live;
  DUO_DELAI = b.delai || 0;
  // La duree REELLE du dernier tour : le battement n'est qu'un plafond, et quand les
  // deux joueurs vont vite le tour part au plancher. Un glissement calcule sur le
  // battement deborderait alors sur le tour suivant.
  if (b.dure) DUO_DURE = Math.round(DUO_DURE ? DUO_DURE * 0.5 + b.dure * 0.5 : b.dure);
  DUO_BAT = DUO_LIVE && DUO_DELAI ? t - Math.max(0, DUO_DELAI - (b.reste || 0)) : 0;
  duoMenuMaj();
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

/** LE BATTEMENT, VU DE L'AMI : l'horloge est celle du SALON, et les deux ne sont pas a la
 *  meme heure — il envoie donc le temps RESTANT a chaque bulletin, qu'on recale sur la
 *  notre (`DUO_BAT`) et qu'on anime entre deux. L'ambre se lit sur le delai annonce : c'est
 *  au moment ou il passe de 500 ms a deux secondes qu'un ennemi est la. Le dessin est
 *  partage (`djBatRend`, dans `donjon-rendu.js`). */
function djBattement() {
  /* ARRETEE, ELLE RESTE A ZERO — meme regle qu'a l'arcade. Il y avait une pause de plus
   * ici, celle que posait la troisieme place le temps qu'on nous rejoigne : elle a disparu
   * le 5 octobre 2026 avec le mode qui la posait. */
  var gel = !!(DJ && ((typeof djGele === 'function' && djGele(DJ))
    || (typeof djMenuCouvre === 'function' && djMenuCouvre())));
  return {
    on: !!(DUO_LIVE && DJ && !DJ.fini && DUO_PARTIE),
    part: gel ? 0 : duoLivePart(),
    chaud: DUO_DELAI >= 1000,
  };
}

function duoBatRend() { djBatRend(); }

function duoMenuMaj() {
  if (typeof djMenuOuvert === 'function' && djMenuOuvert()) djMenuRend();
}

/**
 * QUITTER : ABANDONNER LA DESCENTE ET REVENIR AU CHOIX DES POKEMON.
 *
 * Il n'y avait aucun moyen de sortir d'une descente en ligne. En local, « quitter »
 * referme le jeu et rend le rayon ; ici la page EST le jeu, il n'y a pas de rayon
 * derriere — sortir, c'est donc revenir au debut, l'ecran ou l'on choisit ses deux
 * Pokemon. Une equipe engagee dans un mauvais etage restait sinon engagee jusqu'a ce
 * qu'elle tombe.
 *
 * SEUL LE JOUEUR 1 L'A, et ce n'est pas une hierarchie : c'est lui qui possede
 * l'equipe, lui seul qui peut LANCER une descente (`duoDescend`), et l'ecran de choix
 * n'existe que chez lui. Donner le bouton a l'ami, ce serait lui donner le pouvoir de
 * mettre fin a la partie de l'autre sans pouvoir en relancer une.
 *
 * Pas de confirmation : c'est le geste de l'arcade locale, et une descente abandonnee
 * ne coute rien — le palier n'est credite qu'a l'arrivee (`djSolde`), donc abandonner
 * ne perd pas de progression deja gagnee.
 */
function duoQuitte() {
  if (DUO_PLACE !== 1) return;
  fetch(DUO_BASE + '/api/stop', { method: 'POST' }).catch(function () {});
}

/** On demande le changement, on ne l'applique pas : c'est le salon qui tient le rythme,
 *  et les deux ecrans doivent le recevoir ensemble. */
/** PASSER LA SCENE — l'accroche de `donjon-rendu.js`, cote reseau. C'est l'arbitre qui
 *  tient la scene, donc c'est lui qui la fait avancer, et le bulletin qui suit la termine
 *  chez les deux. Rien a faire de la reponse : le flux dit deja ce qui a change. */
function djScenePasse() {
  if (!DUO_PARTIE || !DJ) return false;
  /* LA BULLE PASSE EN DEUX TEMPS, ici comme a l'arcade : le premier tap ACHEVE la page,
   * le second la tourne. L'achevement est LOCAL — il ne regarde que cet ecran-la, la
   * frappe etant dessinee par la page et non par l'arbitre — et c'est heureux : sans ca
   * un doigt impatient ferait sauter la page que l'autre n'a pas encore lue. */
  if (DJ.bulle) {
    if (!djBulleFinie(DJ.bulle)) { djBulleAcheve(); return true; }
    fetch(DUO_BASE + '/api/bulle', { method: 'POST' }).catch(function () {});
    return true;
  }
  if (!DJ.evo) return false;
  fetch(DUO_BASE + '/api/evo', { method: 'POST' }).catch(function () {});
  return true;
}

/* LES TROIS ACCROCHES DE LA BULLE, cote reseau. La page comme la reponse appartiennent a
 * l'arbitre : la page se tourne pour les DEUX (c'est un seul monde qui repart, comme la
 * ceremonie), et la reponse porte la place de celui qui l'envoie — `djBulleRepond` la
 * reverifie contre la question, sans quoi un client bavard trancherait l'histoire de
 * l'autre. Rien a faire des reponses HTTP : le bulletin qui suit dit ce qui a change. */
function djBullePasseIci() {
  if (!DUO_PARTIE) return false;
  fetch(DUO_BASE + '/api/bulle', { method: 'POST' }).catch(function () {});
  return true;
}

function djBullePoseRep(joueur, i) {
  if (!DUO_PARTIE) return false;
  duoBulle({ rep: 1, i: i });
  return true;
}

function djBullePoseVise(joueur, i) {
  if (!DUO_PARTIE) return false;
  duoBulle({ vise: 1, i: i });
  return true;
}

/* ===================================================== LE BOURG, CHEZ L'AMI ====
 * TROIS ACCROCHES, ET LE HUB EXISTE EN LIGNE (objectif 44). Tous les panneaux vivaient
 * deja dans `donjon-rendu.js` — boutique, stockage, missions, guilde —, l'ami les avait
 * GRATUITEMENT ; ce qui manquait, c'etait de quoi les remplir et de quoi agir.
 *
 *   — `djHubSauve` rendait `null` par defaut, et toute la rangee s'eteignait par cette
 *     seule ligne. Elle rend desormais le resume du salon, qui porte depuis aujourd'hui
 *     l'argent, le sac, le stockage et le carnet ;
 *   — `djVilleGeste` : chaque bouton ECRIT. En local dans un `localStorage`, ici dans la
 *     sauvegarde du VPS que deux ecrans partagent — d'ou une route, et la MEME regle
 *     appelee de l'autre cote ;
 *   — `djVilleAMoi` : la fenetre n'appartient qu'a celui qui a marche dans le comptoir.
 *     A l'arcade les deux joueurs sont devant le meme ecran, donc elle rend toujours
 *     vrai ; ici, chacun n'ouvre que la sienne — sinon acheter une baie leverait une
 *     fenetre sur la partie de l'autre.
 */
function djHubSauve() { return DUO_SAUVE || null; }

var DUO_SAUVE_SRC = '';   // la signature de la sauvegarde deja dessinee

/**
 * LA SAUVEGARDE ARRIVE, ET LES COMPTOIRS LA LISENT.
 *
 * Elle etait posee dans `DUO_SAUVE` et plus rien ne bougeait : la rangee du hub et la
 * fenetre du comptoir continuaient d'afficher celle d'avant. Le symptome, signale le
 * 7 octobre 2026 : « les boutons dans les commerces sur la place et sur le tableau des
 * missions ne font rien ». Ils faisaient tout — le VPS rangeait l'objet, prenait la
 * mission, debitait l'argent — mais l'ecran montrait l'etat d'avant le clic, et c'est
 * indistinguable d'un bouton mort.
 *
 * ON NE REDESSINE QUE SI ELLE A CHANGE, et c'est la precaution qui compte : au bourg le
 * salon diffuse toutes les 400 ms, et reconstruire les boutons a ce rythme les rendrait
 * intapables — un bouton rebati sous le doigt n'attrape pas le clic. C'est la meme lecon
 * que la signature de `djVilleSuit`, payee une premiere fois sur `t0`. Une sauvegarde ne
 * change que lorsqu'on agit dessus : la comparaison suffit, et elle est franche.
 */
function duoSauveRecoit(sv) {
  if (!sv) return;
  DUO_SAUVE = sv;
  duoPalierRend();
  var sig = '';
  try { sig = JSON.stringify(sv); } catch (e) { sig = ''; }
  if (sig && sig === DUO_SAUVE_SRC) return;
  if (typeof djHubRend === 'function') djHubRend();
  if (typeof djVilleOuvert === 'function' && djVilleOuvert()
    && typeof djVilleRend === 'function') djVilleRend();
  /* LA SIGNATURE S'APPOSE APRES LE DESSIN, et ce n'est pas un detail : les comptoirs
   * COMPLETENT la sauvegarde qu'ils lisent — la poste y pose une boite aux lettres vide
   * si elle n'en trouve pas. Prise avant, la signature ne collait donc jamais avec celle
   * du bulletin suivant, et le panneau se reconstruisait a chaque battement : les boutons
   * redevenaient intapables, la panne qu'on vient de corriger, a l'envers. */
  try { DUO_SAUVE_SRC = JSON.stringify(sv); } catch (e) { DUO_SAUVE_SRC = sig; }
}

function djVilleAMoi(c) { return !!c && +c.joueur === +DUO_PLACE; }

function djVilleGeste(d) {
  if (!DUO_PARTIE || !d) return;
  fetch(DUO_BASE + '/api/hub', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(Object.assign({ j: DUO_PLACE }, d)),
  }).then(function (r) { return r.json(); }).then(function (r) {
    /* LE MOT DU COMPTOIR, ET LUI SEUL. A l'arcade `djHubFait` le pose en meme temps
     * qu'il ecrit ; ici il revient de la route, parce que c'est la-bas que la regle a
     * tourne. Sans lui, un refus — sac plein, pas assez d'argent — ne laissait AUCUNE
     * trace a l'ecran. L'etat, lui, n'est pas applique ici : il arrive par le bulletin
     * complet, sinon la copie locale divergerait le temps d'un aller-retour. */
    if (!r || typeof DJ_VILLE_DIT === 'undefined') return;
    /* ET LE REFUS DE LA ROUTE COMPTE AUTANT QUE CELUI DE LA REGLE. `dit` vient des
     * regles (« Il manque 20 P. »), `error` du salon (« pas de partie », « la partie a
     * casse ») — et il etait jete. Le siege 3 qui tapait PARTIR recevait
     * `403 le depart est au joueur 1` et ne voyait rien du tout : un bouton muet se lit
     * comme un bouton mort, et c'est deux fois de suite qu'on l'a paye aujourd'hui. */
    DJ_VILLE_DIT = r.dit || r.error || '';
    if (typeof djVilleOuvert === 'function' && djVilleOuvert()
      && typeof djVilleRend === 'function') djVilleRend();
  }).catch(function () {});
}

function duoBulle(d) {
  fetch(DUO_BASE + '/api/bulle', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(Object.assign({ j: DUO_PLACE }, d)),
  }).catch(function () {});
}

/** L'ADRESSE DE CETTE PAGE POUR UNE AUTRE PLACE. Toujours la meme : c'est le salon ou
 *  l'on est deja, avec `?j=<n>`. On la fabrique depuis `location` plutot que de la
 *  demander — la page est SERVIE par le salon, elle connait donc son adresse mieux que
 *  quiconque. */
function duoLienDe(n) { return duoLien3().replace(/\?j=3$/, '?j=' + n); }

function duoLienCopie(n) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(duoLienDe(n)).catch(function () {});
  }
}

function duoLien3() {
  /* TOLERANTE A UN `location` INCOMPLET : le faux DOM des bancs n'en a pas de vrai, et
   * une fonction de l'ecran qui jette emporte la liste des reglages avec elle. On
   * retombe alors sur le chemin du salon, qui est la meme adresse a l'origine pres. */
  var l = (typeof location !== 'undefined' && location) || {};
  var base = String(l.origin || '') + String(l.pathname || '').replace(/\/$/, '');
  return (base || DUO_BASE || '') + '?j=3';
}

/** TAPER LA LIGNE COPIE LE LIEN. Rien a dire en retour : il est DEJA sous les yeux,
 *  c'est la valeur de la ligne qu'on vient de taper. Un message qui repete ce qu'on lit
 *  est du bruit, et sur un refus du presse-papier (Safari hors geste direct) le lien
 *  reste de toute facon affiche — il se recopie a la main. */
function duoLien3Copie() {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(duoLien3()).catch(function () {});
  }
}

function duoLiveBascule() {
  fetch(DUO_BASE + '/api/live', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ on: !DUO_LIVE }),
  }).then(function (r) { return r.json(); }).then(function (d) {
    if (d && typeof d.live === 'boolean') { DUO_LIVE = d.live; duoMenuMaj(); }
  }).catch(function () {});
}

/* -------------------------------------------------------------------- l'ecran ---- */

function duoTexte(id, t) { var n = $(id); if (n) n.textContent = t; }

/** Le bandeau du haut et le journal : c'est `djRendHaut` de l'ecran local, en plus
 *  court — la mini-carte, l'etage, les quatre dernieres lignes. */
function djRendHautDuo() { djHautRend(); }

/** LE MOT DU BANDEAU, cote reseau : un tour saute est la seule chose que l'arcade ne peut
 *  pas vivre, et c'est ce qui explique un donjon qui begaye. Il passe devant l'ecran
 *  separe pendant six secondes — un incident se lit d'abord, une mise en page ensuite. */
function djMotEtat() {
  if (DUO_SOUCI && (Date.now() - DUO_SOUCI) < 6000) return 'un tour a sauté';
  return (DJ && DJ.coupe) ? 'écran séparé' : '';
}

/* LA PLAQUE DU BAS EST DANS `donjon-rendu.js` (`djPlaqueRend`), et c'est la MEME qu'a
 * l'arcade — nom, niveau, experience, jauge de vie et ses couleurs, portrait et son anneau
 * de type, statut, crans, objet tenu, et les quatre attaques. Ce qui vivait ici en etait
 * une copie, et elle a diverge trois fois de suite : c'est comme ca que l'ami a joue un an
 * sans barre d'experience. Il ne reste que le MOT DE DROITE. */
function duoEcran() { djPlaqueRend(); }

/** QUI TIENT CE POKEMON, EN UN MOT — la version en ligne. Il n'y a ni stylet ni clavier a
 *  nommer : il y a moi et il y a l'autre, et c'est tout ce qu'on a besoin de savoir.
 *  `PRÊT` est la seule chose qui dise « on t'attend » quand l'autre a choisi avant nous. */
function djMotPlaque(n, a) {
  return {
    mot: djPlaqueQui(n) === DUO_PLACE ? 'toi' : 'en face',
    pret: !!(a && a.pv > 0 && a.choix),
    ia: false,
  };
}

/**
 * A LA TROISIEME PLACE, LE DEUXIEME PANNEAU EST LE SIEN.
 *
 * La plaque du bas montre deux Pokemon : le panneau 1 pour le joueur 1, le 2 pour le
 * joueur 2 — partout, et c'etait vrai tant qu'il n'y avait que deux places. Le renfort
 * voyait donc les quatre attaques du joueur 2 : un repertoire qu'il ne peut pas lancer,
 * et pas le sien. Il garde le panneau 1 (le chef de l'equipe, qu'on suit des yeux) et
 * reprend le second pour GOINFREX.
 *
 * Tout ce qui part d'un numero de PANNEAU passe par la (`djPlaqueRend`, `djSacOuvre`,
 * `djMovOuvre`) : sans quoi le sac s'ouvrirait au nom du Pokemon d'a cote.
 */
function djPlaqueQui(n) { return (DUO_PLACE === 3 && n === 2) ? 3 : n; }

/**
 * OU L'ON EN EST, en une ligne — la meme qu'en solo, et pour la meme raison : c'est la
 * seule chose qui relie deux descentes. Sans elle, on ne sait pas qu'il y a une suite,
 * et boucler un donjon n'a pas l'air de compter.
 */
function duoPalierRend() {
  var p = $('#attPal');
  if (!p) return;
  p.textContent = '';
  if (!DUO_SAUVE) { if (p.style) p.style.display = 'none'; return; }
  if (p.style) p.style.display = '';
  var b = document.createElement('b');
  b.textContent = 'PALIER ' + DUO_SAUVE.palier;
  var d = document.createElement('span');
  d.textContent = '· étages ' + DUO_SAUVE.premier + ' à ' + DUO_SAUVE.dernier
    + ', gardien au ' + DUO_SAUVE.dernier + 'e';
  var e = document.createElement('span');
  e.textContent = '· ' + DUO_SAUVE.combien + (DUO_SAUVE.combien > 1 ? ' Pokémon' : ' Pokémon');
  p.appendChild(b); p.appendChild(d); p.appendChild(e);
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
  djMenuFerme();
  DUO_PARTIE = false;
  var gagne = fini === 'gagne';
  var etage = (DJ && DJ.etage) || 0;
  var g = (DJ && DJ.gains) || { niveaux: [], recrues: [], palier: 0 };
  duoAttente(true,
    gagne ? 'Le donjon est bouclé !' : 'Votre équipe est tombée',
    gagne ? ('Le gardien du ' + etage + 'e étage est tombé. Progression enregistrée'
      // `djProfondeur` est une REGLE et elle est chargee ici : la recopier a la main en
      // ferait une deuxieme verite, fausse le jour ou les paliers changent de forme.
      + (g.palier && typeof djProfondeur === 'function'
        ? ' — la prochaine descente commence à l\'étage ' + djProfondeur(g.palier) + '.' : '.'))
      : 'Tombés à l\'étage ' + etage + ' — l\'argent porté et le sac sont perdus, '
        + 'et les niveaux gagnés ne sont pas gardés.');
  // GAGNE, ON DIT CE QUI A ETE GARDE ; PERDU, CE QUI NOUS A TUES. Dans les deux cas
  // c'est la meme question du joueur : « et alors ? »
  duoLignes(gagne ? duoGains(g) : duoCause().concat(duoPerte(g)));
  duoPalierRend();
  var b = $('#attGo');
  if (b) b.textContent = 'RETOUR AU BOURG';
  // L'equipe a change : niveaux pris, recrues. La grille du choix doit s'en apercevoir
  // avant qu'on la rouvre.
  duoChoixLit();
}

/**
 * CE QUE LA CHUTE A COUTE, mis a la forme du journal. Le TEXTE vient de `djPerteLignes`
 * (`donjon-rendu.js`) : ici on ne fait que coller la valeur derriere l'intitule, parce que
 * ce panneau n'a pas de colonne de droite. Recopier la facture aurait donne deux verites,
 * et c'est exactement le defaut qui avait coute trois bugs sur la plaque du bas.
 */
function duoPerte(g) {
  return (typeof djPerteLignes === 'function' ? djPerteLignes(g) : []).map(function (x) {
    return { t: x.t + (x.v ? ' — ' + x.v : ''), c: x.c || '' };
  });
}

/** Ce que la descente a ecrit, en lignes lisibles : les niveaux pris, les recrues. */
function duoGains(g) {
  var l = [];
  (g.niveaux || []).forEach(function (x) {
    l.push({ t: x.nom + ' — niv. ' + (x.avant || '?') + ' → ' + x.n, c: 'bien' });
  });
  (g.recrues || []).forEach(function (x) {
    l.push({ t: x.nom + (x.neuf ? ' rejoint l\'équipe' : ' progresse') + ' — niv. ' + x.n, c: 'bien' });
  });
  // LES MISSIONS PAYEES, du meme texte que la carte de fin de l'arcade (`djMissionsLignes`,
  // dans `donjon-rendu.js`) : recopier la liste en ferait une deuxieme verite. Il n'y a pas
  // de hub en ligne, donc elle est vide aujourd'hui — et le jour ou il y en aura un, il n'y
  // aura rien a ajouter ici.
  (typeof djMissionsLignes === 'function' ? djMissionsLignes(g) : []).forEach(function (x) {
    l.push({ t: x.t + (x.v ? ' — ' + x.v : ''), c: x.c || 'bien' });
  });
  if (!l.length) l.push({ t: 'Rien de neuf à garder : l\'équipe était déjà au-dessus.', c: '' });
  return l;
}

/* LES DEUX ACCROCHES DE LA PLAQUE PARTAGEE. `djAttaquesRend` ne sait pas sur quel
 * ecran elle dessine : on lui dit ici qui n'est pas jouable (le Pokemon d'en face) et
 * ou part un choix (sur le reseau). En local, `donjon-ecran.js` definit les memes deux
 * fonctions autrement — le dernier script charge gagne, comme pour `djCadence`. */
/* CE POKEMON EST-IL TENU PAR LA MACHINE *DE CE POINT DE VUE* ? C'est l'accroche qui dit
 * a la plaque du bas lesquelles de ses cases sont vivantes. Le sien, toujours ; et le
 * SECOND quand on a pris le clavier et que personne ne tient la place 2 — c'est le jeu a
 * deux en local, mais sur la partie du salon. */
function djTenuParIA(a) {
  if (!a) return true;
  if (a.joueur === DUO_PLACE) return false;
  return !(a.joueur === 2 && duoTientDeux());
}

/**
 * ET QUI EST ASSIS, TOUTES PLACES CONFONDUES (9 octobre 2026). Autre question que
 * `djTenuParIA` juste au-dessus, qui repond « puis-je le jouer, MOI » : celle-ci repond
 * « quelqu'un le joue-t-il ». La camera a besoin de la seconde — sans quoi, depuis l'ecran
 * du joueur 1, le joueur 3 passait pour une recrue et perdait son incrustation.
 *
 * `DUO_TENUES` est la liste des places tenues, et le bulletin la porte deja (`b.tenues`,
 * pose par le salon qui seul connait les connexions). On y ajoute la place 2 quand c'est
 * CE clavier qui la tient : elle n'a pas de client a elle, et pourtant une personne la joue.
 */
function djSiegeTenu(n) {
  var v = +n;
  if (v === 2 && duoTientDeux()) return true;
  return (DUO_TENUES || []).indexOf(v) >= 0;
}
function djPoseChoix(a, choix) {
  if (!a) return;
  /* ON REPOND POUR LE SIEN — ET POUR LE SECOND quand cet ecran le tient (deux joueurs sur
   * le meme clavier, sur la partie du salon). Sans cette seconde moitie, les quatre cases
   * du deuxieme Pokemon s'allumaient (`djTenuParIA` les declare vivantes) et ne
   * lancaient rien : une plaque qui repond au doigt et ne fait rien. */
  if (a.joueur === DUO_PLACE) return duoEnvoie(choix);
  if (a.joueur === 2 && duoTientDeux()) return duoEnvoie(choix, 2);
}

/* RANGER SES ATTAQUES PASSE PAR L'ARBITRE, comme tout le reste. La plaque est
 * redessinee a partir du bulletin : ecrire dans `DJ` ici se ferait ecraser au tour
 * suivant, et l'ordre choisi ne vaudrait rien pour la machine qui tient le coequipier.
 * On ne repond que pour SOI — le salon le reverifie, un client n'est pas une autorite. */
function djMovEnvoie(d) {
  if (!d || +d.j !== DUO_PLACE) return;
  fetch(DUO_BASE + '/api/attaques', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(Object.assign({ j: DUO_PLACE }, d)),
  }).catch(function () {});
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

/** BEAU OU RAPIDE, garde par navigateur — comme a l'arcade, et sous la meme cle : c'est
 *  le meme reglage pour le meme oeil, et les deux pages vivent sur le meme hote. */
try { DJ_EFFETS = localStorage.getItem('pd_dj_effets') !== '0'; } catch (err) {}
function duoBeauBascule() {
  DJ_EFFETS = !DJ_EFFETS;
  try { localStorage.setItem('pd_dj_effets', DJ_EFFETS ? '1' : '0'); } catch (err) {}
}

/* ======================================== LE MENU DE PAUSE, COTE AMI (obj. 38) ===
 * Le dessin vient de `donjon-rendu.js` : meme fiche, meme carte, meme rangee d'onglets
 * qu'a l'arcade. Ce qui differe, et c'est le seul panneau dans ce cas, c'est la LISTE
 * des reglages — ici il n'y a ni « beau / rapide » (la page ne pilote pas la machine de
 * l'autre) ni « 1 / 2 joueurs » (on est deux, c'est le sujet).
 */
function djReglages() {
  var l = [
    { nom: 'SON',
      val: (typeof DJ_SON !== 'undefined' && DJ_SON) ? 'allumé' : 'coupé',
      fait: function () { if (typeof djSonCoupe === 'function') djSonCoupe(); } },
    { nom: 'RYTHME',
      val: DUO_LIVE ? 'live — le tour part tout seul' : 'tour par tour',
      fait: function () { duoLiveBascule(); } },
    /* BEAU / RAPIDE EST UN REGLAGE D'ECRAN, ET L'ECRAN EST ICI. Il avait ete laisse de
     * cote au motif que « la page ne pilote pas la machine de l'autre » — mais
     * `DJ_EFFETS` ne pilote rien a distance : halos, rayons et particules sont dessines
     * par CE navigateur, sur CE canvas. L'ami etait donc le seul a ne pas pouvoir les
     * couper, c'est-a-dire celui dont on ne connait pas la machine. */
    { nom: 'IMAGE',
      val: (typeof DJ_EFFETS !== 'undefined' && DJ_EFFETS) ? 'beau — halos et bloom' : 'rapide',
      fait: function () { duoBeauBascule(); } },
  ];
  /* LA TROISIEME PLACE. N'IMPORTE LAQUELLE DES DEUX PEUT INVITER — ce n'est pas une
   * decision de chef, c'est inviter quelqu'un. La troisieme, elle, ne se voit pas la
   * ligne : elle se leverait de table en emportant la chaise (le salon rend 403, mais un
   * bouton qu'on ne peut pas presser n'a pas a etre affiche).
   *
   * LE LIEN EST TOUJOURS LE MEME — c'est l'adresse du salon avec `?j=3`. Il ne s'active
   * pas, il devient VALIDE : le salon refuse la place 3 tant qu'elle n'est pas ouverte,
   * et sert alors la place 1. C'est la meme idee que les deux autres liens. */
  /* LES LIENS DES AUTRES PLACES. Ce n'est plus un interrupteur : la place s'ouvre TOUTE
   * SEULE quand quelqu'un arrive par son lien (le salon verifie qu'il a le droit avant
   * de servir le jeu, `refus()`). Il ne reste donc qu'a donner l'adresse — et a dire
   * dans quel ordre : la troisieme n'existe que lorsqu'un deuxieme joueur est la.
   *
   * ON LA MONTRE AUSSI A LA PLACE 2 : c'est souvent elle qui a quelqu'un a cote. Pas a la
   * 3, qui n'a plus personne a inviter. */
  if (DUO_PLACE !== 3) {
    l.push({ nom: 'LIEN DU 2e JOUEUR', val: duoLienDe(2),
      fait: function () { duoLienCopie(2); } });
    /* LE TROISIEME LIEN S'OUVRE TOUT LE TEMPS depuis le 5 octobre 2026. Il disait « dès
     * qu'un 2e joueur est là » : la place avait une condition d'ouverture, et un mode a
     * declarer. Les trois sieges se valent — on copie le lien, on l'envoie, la personne
     * arrive et joue. */
    l.push({ nom: 'LIEN DU 3e JOUEUR', val: duoLienDe(3),
      fait: function () { duoLienCopie(3); } });
  }
  /* QUITTER N'APPARTIENT QU'AU JOUEUR 1, et seulement pendant une descente : lui seul
   * possede l'equipe, lui seul peut en relancer une, et l'ecran de choix n'existe que
   * chez lui. Le donner a l'ami serait lui donner le pouvoir de finir la partie de
   * l'autre sans pouvoir en rouvrir une. */
  if (DUO_PLACE === 1 && DUO_PARTIE && DJ && !DJ.fini) {
    l.push({ nom: 'QUITTER LA DESCENTE', val: '→ le choix des Pokémon', rouge: true,
      fait: function () { djMenuFerme(); duoQuitte(); } });
  }
  return l;
}

/** Ici il n'y a pas de battement a recaler — c'est le salon qui tient l'horloge, et il
 *  ne s'arrete pour personne : en ligne le donjon CONTINUE pendant qu'on lit sa fiche,
 *  et c'est voulu. Il reste le doigt pose, qui rejouerait son intention tout seul. */
function djMenuChange() {
  if (typeof duoDoigtArrete === 'function') duoDoigtArrete();
}

/**
 * UNE INTENTION PART AU SALON. `place` dit POUR QUI : la sienne par defaut, et la DEUXIEME
 * quand cet ecran tient aussi le second Pokemon (deux joueurs sur le meme clavier, sur la
 * partie du salon). Sans ce parametre, le clavier du joueur 1 commandait son propre
 * heros — deux commandes pour un Pokemon et aucune pour l'autre.
 *
 * LE GARDE-FOU DES 60 ms EST PAR PLACE. Il etait global : a deux sur le meme ecran, le
 * stylet et le clavier se mangeaient l'un l'autre — celui qui jouait le second dans la
 * meme demi-seconde voyait son intention disparaitre sans rien a l'ecran pour le dire.
 */
var DUO_ENVOIS = {};
function duoEnvoie(choix, place) {
  if (!DJ || DJ.fini || !DUO_PARTIE) return;
  var j = place || DUO_PLACE;
  var t = Date.now();
  if (t - (DUO_ENVOIS[j] || 0) < 60) return;
  DUO_ENVOIS[j] = t;
  DUO_ENVOI = t;
  fetch(DUO_BASE + '/api/choix', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ j: j, choix: choix }),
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
  // MENU OUVERT SUR LA PLAQUE, ON NE JOUE PLUS — meme regle qu'a l'arcade. La carte,
  // elle, laisse la plaque libre : on peut encore frapper en lisant le plan.
  if (typeof djMenuCouvre === 'function' && djMenuCouvre()) return;
  /* UNE EVOLUTION SE REGARDE, ELLE NE SE JOUE PAS — c'est le mot de `djDoigtPeut` a
   * l'arcade, et il manquait ici. Le monde est arrete pour les deux joueurs (l'arbitre
   * ne resout plus rien tant que la scene tourne, ni tant qu'une question attend), mais
   * le doigt continuait d'envoyer son intention toutes les 150 ms : elle etait NOTEE, et
   * partait d'un coup a la seconde ou la scene se terminait. On marchait donc sans
   * l'avoir voulu, parfois dans un piege, cinq secondes apres avoir pose le doigt. */
  if (typeof djGele === 'function' && djGele(DJ)) return;
  var a = duoMoi();
  var cv = $('#djVue');
  if (!DJ || !a || a.pv <= 0 || !cv || !cv.getBoundingClientRect) return;
  var r = cv.getBoundingClientRect();
  /* LA CAMERA DU DOIGT EST CELLE DU DESSIN. Toute la formule vivait ici — taille de case,
   * moitie gauche ou droite, centre entre les deux heros — et elle a menti trois fois :
   * a trois colonnes (elle supposait deux moities), a la place 3 (elle a garde un jour la
   * formule d'une vue pleine qu'on venait de retirer du dessin), et elle n'aurait eu aucun
   * moyen d'eviter une incrustation posee par-dessus. `djDessine` note ce qu'il dessine,
   * `djViseVers` le lit, et c'est tout. */
  var c = djViseVers(a, cx - r.left, cy - r.top);
  if (c) duoEnvoie(c);
}

/* LA TROISIEME PLACE REGARDE SON PROPRE POKEMON, en vue pleine : l'ecran se coupe entre
 * les deux HEROS, et le renfort tient la recrue — il n'a pas de cote. L'accroche vit dans
 * `donjon-rendu.js` et rend `null` partout ailleurs. */

/** Le heros de cette page. */
/* MON POKEMON, DU POINT DE VUE DE CET ECRAN. C'est elle qui fait basculer le rendu en
 * « vue pleine + incrustations » : un ecran du salon appartient a UNE personne, donc sa
 * vue lui appartient. L'arcade ne la redefinit pas — un seul ecran y sert deux joueurs,
 * et elle y garde ses colonnes. */
function djVueMoi() { return duoMoi(); }

function duoMoi() {
  return (DJ && DJ.acteurs || []).filter(function (x) {
    return x.k === 'joueur' && x.joueur === DUO_PLACE;
  })[0] || null;
}

/** LE DOIGT POSE VIT AU PREMIER NIVEAU, et non dans la fermeture du branchement : le
 *  menu de pause doit pouvoir le lacher (`djMenuChange`), sinon on continue de marcher
 *  pendant qu'on lit une fiche — l'intention se rejoue toute seule toutes les 150 ms. */
var DUO_POSE = null;
function duoDoigtArrete() { DUO_POSE = null; }

(function () {
  var cv = $('#djVue');
  if (!cv || !cv.addEventListener) return;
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
    if (DUO_POSE && DJ && !DJ.fini) duoVise(DUO_POSE.x, DUO_POSE.y);
  }, 150);
  cv.addEventListener('pointerdown', function (ev) {
    if (ev.target && ev.target.closest && ev.target.closest('button')) return;
    /* UN DOIGT POSE PENDANT LA CEREMONIE LA PASSE, comme a l'arcade — et c'est la
     * derniere chose que le premier joueur savait faire et pas le second. Le geste est
     * pris ICI et non dans `duoVise` : la pointe maintenue rejoue son intention toutes
     * les 150 ms, et le passage serait demande sept fois par seconde au salon. Un tap,
     * une demande. */
    if (typeof djTapScene === 'function' && djTapScene()) return;
    DUO_POSE = { x: ev.clientX, y: ev.clientY };
    if (cv.setPointerCapture && ev.pointerId !== undefined) {
      try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
    }
    duoVise(ev.clientX, ev.clientY);
    ev.preventDefault();
  });
  cv.addEventListener('pointermove', function (ev) {
    if (!DUO_POSE) return;
    DUO_POSE = { x: ev.clientX, y: ev.clientY };
    duoVise(ev.clientX, ev.clientY);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) {
    cv.addEventListener(n, function () { DUO_POSE = null; });
  });
  if (typeof window !== 'undefined') window.addEventListener('blur', function () { DUO_POSE = null; });
  void rythme;
}());

/**
 * LE CLAVIER DE L'ECRAN DE CHOIX, le meme que dans l'arcade : les fleches deplacent la
 * marque du joueur 2, entree descend. Il passe AVANT celui du donjon — tant que l'ecran
 * est la, les fleches lui appartiennent.
 */
window.addEventListener('keydown', function (ev) {
  if (!duoChoixOuvert()) return;
  var t = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1],
  }[ev.code];
  if (t) { ev.preventDefault(); return djChoixFleche(t[0], t[1], djParRangee()); }
  if (ev.code === 'Enter' || ev.code === 'NumpadEnter' || ev.code === 'Space') {
    ev.preventDefault();
    duoDescend();
  }
});

/** `m` OUVRE ET FERME LE MENU, echap ferme — la meme touche qu'a l'arcade. Elle est lue
 *  sur `ev.key` : sur un clavier francais, le M physique est le `Semicolon` d'un QWERTY,
 *  et se caler sur la position rendrait la touche introuvable la ou elle est ecrite. Ce
 *  listener passe AVANT celui du donjon : il doit pouvoir refermer un menu qui, lui,
 *  bloque justement les touches de jeu. */
window.addEventListener('keydown', function (ev) {
  if (!DJ || !DUO_PARTIE || duoChoixOuvert()) return;
  var ou = ev.target && ev.target.tagName;
  if (ou === 'INPUT' || ou === 'TEXTAREA') return;
  var k = String(ev.key || '').toLowerCase();
  if (k === 'm' || ev.code === 'KeyM') { ev.preventDefault(); return djMenuBascule(); }
  if (djMenuOuvert() && (ev.code === 'Escape' || k === 'escape')) {
    ev.preventDefault();
    djMenuFerme();
  }
});

window.addEventListener('keydown', function (ev) {
  if (!DJ || !DUO_PARTIE) return;
  var ou = ev.target && ev.target.tagName;
  if (ou === 'INPUT' || ou === 'TEXTAREA') return;
  /* UNE TOUCHE PASSE LA SCENE D'EVOLUTION, comme a l'arcade — jamais l'avertissement,
   * qui est ce qui l'explique (`djEvoPasse` s'en charge). Elle dure cinq secondes et
   * demie et le monde est arrete pour les DEUX joueurs : cinq evolutions dans une
   * descente, et la ceremonie devient une punition. Ici la scene appartient a l'arbitre,
   * donc la touche le lui demande — et la reponse arrive aux deux ecrans, ce qui est
   * juste : c'est le meme monde qui repart.
   *
   * Et rien d'autre ne se joue pendant ce temps-la : sans cette sortie, les touches
   * continuaient de poser des intentions que le salon NOTAIT, et qui partaient d'un coup
   * a la fin de la scene. */
  if (typeof djGele === 'function' && djGele(DJ)) {
    ev.preventDefault();
    // UNE QUESTION MANGE LE CLAVIER tant qu'on n'y a pas repondu — meme fonction qu'a
    // l'arcade, elle vit dans `donjon-rendu.js` comme tout ce que les deux ecrans
    // partagent.
    if (typeof djBulleTouche === 'function' && djBulleTouche(ev.code || '')) return;
    djTapScene();
    return;
  }
  if (typeof djMenuCouvre === 'function' && djMenuCouvre()) return;
  var chiffre = /^Digit([1-4])$/.exec(ev.code || '');
  if (!chiffre && /^[1-4]$/.test(ev.key || '')) chiffre = [null, ev.key];
  var d = typeof djTouche === 'function' ? djTouche(ev.code || '') : null;
  if (!chiffre && !d) return;
  /* LE CLAVIER FAIT ASSEOIR LE DEUXIEME JOUEUR, ici comme a l'arcade. On part a un, le
   * second Pokemon est mene par la machine, et la premiere touche de JEU dit que
   * quelqu'un est la. Tant qu'un vrai joueur 2 est connecte, le clavier n'a rien a
   * commander : c'est lui qui tient ce Pokemon-la. */
  if (DUO_PLACE === 1 && !duoDeuxEnLigne() && !DUO_CLAVIER2) {
    DUO_CLAVIER2 = true;
    if (typeof djDit === 'function' && DJ) {
      djDit(DJ, 'Deuxième joueur au clavier — il mène le second Pokémon.', 'bien');
    }
    if (typeof djRendBas === 'function') djRendBas();
  }
  // POUR QUI PART CETTE TOUCHE : le second Pokemon si cet ecran le tient, le sien sinon.
  var pour = duoTientDeux() ? 2 : DUO_PLACE;
  ev.preventDefault();
  if (chiffre) return duoEnvoie({ t: 'attaque', i: +chiffre[1] - 1 }, pour);
  if (!d[0] && !d[1]) return duoEnvoie({ t: 'attend' }, pour);
  duoEnvoie({ t: 'pas', dx: d[0], dy: d[1] }, pour);
});

/* --------------------------------------------------------------------- le flux --- */

function duoAttente(on, titre, texte, depart) {
  var a = $('#att');
  if (!a) return;
  // plus de descente en cours : le bouton d'abandon n'a plus d'objet
  if (on) { DUO_PARTIE = false; duoMenuMaj(); }
  // les lignes de « ce qui nous a tues » n'appartiennent qu'a l'ecran de fin : toute
  // autre ouverture (l'attente, la partie arretee) repart sans elles
  duoLignes([]);
  // LE JOUEUR 1 NE PATIENTE PAS, il CHOISIT : au depart, l'ecran d'attente EST l'ecran
  // de choix des heros — celui de l'arcade, avec l'equipe qu'on possede. Le laisser
  // derriere un message et un bouton aurait fait deux ecrans pour un seul geste.
  if (on && depart && DUO_PLACE === 1) return duoChoixOuvre();
  duoChoixFerme();
  if (on) a.classList.remove('off'); else a.classList.add('off');
  if (titre) duoTexte('#attT', titre);
  if (texte) duoTexte('#attP', texte);
  // ... mais apres une descente, il y a quelque chose a lire avant de repartir : ce qui
  // nous a tues, ou ce qui a ete garde. Le bouton renvoie alors a l'ecran de choix.
  var b = $('#attGo'), o = $('#attO');
  var commande = on && DUO_PLACE === 1;
  if (b) b.hidden = !commande;
  if (o) o.style.display = commande ? 'none' : '';
}

/* ------------------------------------------------------- l'ecran de choix -------- */

/**
 * LE MEME ECRAN QU'EN LOCAL, et c'est tout l'objet de ces quatre accroches.
 * `djChoixRend` vit dans `donjon-rendu.js` ; elle ne sait pas sur quel ecran elle
 * dessine, alors on lui dit ici ou trouver l'equipe (la sauvegarde du SALON, pas le
 * localStorage de l'ami), ou retenir le choix, et ce qui est ecrit sous chaque portrait.
 *
 * Avant, on choisissait dans deux menus deroulants remplis des mille cent trente-neuf
 * especes du casting : on partait donc avec un Pokemon qu'on n'avait jamais debloque, et
 * le palier ne racontait plus rien.
 */
function djPoche() { return (DUO_SAUVE && DUO_SAUVE.equipe) || {}; }

function djChoixQui(n) {
  if (n === 1) return 'TOI · DOIGT';
  /* LA TROISIEME PLACE ARRIVE PAR SON LIEN, et elle est souvent vide : son libelle le dit
   * plutot que de laisser chercher comment la prendre en main. Le choix sert quand meme —
   * il est pret au moment ou quelqu'un se connecte. */
  if (n === 3) return 'JOUEUR 3 · SON LIEN';
  return 'TON AMI · CLAVIER';
}

function djPalierInfo() {
  if (!DUO_SAUVE) return null;
  return {
    palier: DUO_SAUVE.palier, premier: DUO_SAUVE.premier, dernier: DUO_SAUVE.dernier,
    combien: DUO_SAUVE.combien,
  };
}

/* LE CHOIX SE RETIENT DEUX FOIS, et il faut les deux : le salon garde celui de la
 * derniere descente (c'est lui qui sait avec qui l'on est parti), le navigateur garde
 * celui qu'on est en train de faire — sans quoi changer d'avis puis recharger la page
 * ramenerait l'equipe de la descente d'avant. */
function djChoixGarde() {
  try { localStorage.setItem('pd_duo_heros', JSON.stringify(DJ_CHOIX)); } catch (e) {}
}

function duoChoixLit() {
  var v = null;
  try { v = JSON.parse(localStorage.getItem('pd_duo_heros') || 'null'); } catch (e) {}
  if (!v || !v[1] || !v[2]) v = (DUO_SAUVE && DUO_SAUVE.choix) || null;
  /* LE TROISIEME EST FACULTATIF DANS CE QUI EST DEJA GARDE : rien de ce qui a ete ecrit
   * avant la troisieme vedette n'en a, et jeter l'ensemble ferait reprendre les deux
   * premiers au hasard. */
  if (v && v[1] && v[2]) {
    DJ_CHOIX = { 1: String(v[1]), 2: String(v[2]), 3: String(v[3] || DJ_TROIS) };
  }
  // Un choix qu'on ne POSSEDE plus — descente perdue, sauvegarde repartie de zero — ne
  // doit pas rester affiche : on ne pourrait plus le reprendre apres en avoir change.
  var a = djJouables();
  if (!a.length) return;
  DJ_PLACES.forEach(function (n) {
    if (a.indexOf(DJ_CHOIX[n]) < 0) DJ_CHOIX[n] = a[n - 1] || a[0];
  });
}

function duoChoixOuvre() {
  var a = $('#att'), c = $('#djChoix');
  duoChoixLit();
  if (a) a.classList.add('off');
  if (c) c.classList.add('on');
  // LE RAPPEL DES TOUCHES ET LE BOUTON DU RYTHME NE SERVENT PAS ICI, et ils sont en
  // absolu par-dessus la page : dans l'arcade ils vivent DANS le donjon, donc l'ecran de
  // choix les recouvre — ici ils sont a cote, et rien ne les cachait.
  duoBarre(false);
  djChoixRend();
}

function duoChoixFerme() {
  var c = $('#djChoix');
  if (!c || !c.classList || !c.classList.contains('on')) return;
  c.classList.remove('on');
  duoBarre(true);
}

function duoBarre(on) {
  var b = $('#barre');
  if (b && b.style) b.style.display = on ? '' : 'none';
}

/** Le choix est ouvert ? Le clavier et les rendus s'y arretent. */
function duoChoixOuvert() {
  var c = $('#djChoix');
  return !!(c && c.classList && c.classList.contains('on'));
}

/** La grille se refait quand la sauvegarde arrive : les niveaux ont change, et une
 *  recrue de la descente precedente doit y etre jouable. */
function duoRemplit() {
  if (DUO_PLACE !== 1 || !duoChoixOuvert()) return;
  duoChoixLit();
  djChoixRend();
}

/* ------------------------------------------------------------------ le depart ---- */

/** DESCENDRE. Le bouton n'existe que chez le joueur 1 ; le salon refuse de toute facon
 *  de fabriquer une partie par-dessus une autre sans qu'on l'ait arretee. */
function duoDescend() {
  var b = $('#djGo');
  if (b) { b.disabled = true; b.textContent = 'ON DESCEND…'; }
  fetch(DUO_BASE + '/api/partie', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // Le palier et les niveaux ne partent PAS d'ici : ils sont dans la sauvegarde du
    // salon, qui seul peut dire ou l'on en est. Un ecran qui les enverrait pourrait
    // s'offrir le palier 60 en une requete.
    /* LES TROIS CHOIX PARTENT ENSEMBLE. Le troisieme ne sert peut-etre a personne — la
     * place peut rester vide toute la descente —, mais il faut que le salon l'ait AVANT :
     * le renfort s'assied au milieu d'un etage, et son Pokemon se fabrique sur-le-champ,
     * sans pouvoir attendre un aller-retour. */
    body: JSON.stringify({ un: DJ_CHOIX[1], deux: DJ_CHOIX[2], trois: DJ_CHOIX[3] }),
  }).then(function (r) { return r.json(); }).then(function (d) {
    if (b) { b.disabled = false; b.textContent = 'AU BOURG'; }
    // Le refus s'affiche sur l'ecran d'attente, qui est derriere le choix : on y
    // revient, sinon le message serait ecrit sous une grille qui le recouvre.
    if (d && d.error) duoAttente(true, 'Le donjon n\'a pas voulu', d.error);
  }).catch(function () {
    if (b) { b.disabled = false; b.textContent = 'AU BOURG'; }
    duoAttente(true, 'Le salon ne répond pas', 'Réessaie dans un instant.');
  });
}

function duoBranche() {
  if (DUO_FLUX) { try { DUO_FLUX.close(); } catch (e) {} }
  DUO_FLUX = new EventSource(DUO_BASE + '/api/flux?j=' + DUO_PLACE);

  DUO_FLUX.addEventListener('bonjour', function (m) {
    var d = JSON.parse(m.data || '{}');
    if (typeof d.live === 'boolean') { DUO_LIVE = d.live; duoMenuMaj(); }
    if (d.sauve) { duoSauveRecoit(d.sauve); duoRemplit(); }
    if (!d.partie) {
      DUO_PARTIE = false;
      if (DUO_PLACE === 1) {
        duoAttente(true, 'À toi de descendre',
          'Choisis vos deux Pokémon. Ton ami rejoint tout seul dès que la descente commence.',
          true);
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
    /* UN ARRET DEMANDE REVIENT DROIT AU CHOIX. On a tape « quitter » pour repartir :
     * poser un ecran « la partie est terminee » avec un bouton REDESCENDRE, c'est
     * deux gestes pour celui qui en a demande un. L'ami, lui, n'a pas d'ecran de
     * choix — il recoit le message, comme pour toute autre fin. */
    if (String(d.raison || '') === 'arretee' && DUO_PLACE === 1) {
      DUO_PARTIE = false;
      duoMenuMaj();
      return duoChoixOuvre();
    }
    duoAttente(true,
      casse ? 'Le donjon s\'est arrêté' : 'La partie est terminée',
      casse ? ('Une règle a cassé en chemin' + (d.detail ? ' (' + d.detail + ')' : '')
        + ' — la descente est perdue, mais le salon tient toujours.')
        : 'On attend la suivante.');
    var b = $('#attGo');
    if (b) b.textContent = 'RETOUR AU BOURG';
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
  if (typeof djSonVeille === 'function') djSonVeille(DJ);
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
  /* ET LE RELEVE DU COURRIER, pour la meme raison que le monde : l'ami peut marcher dans
   * Bequipan, et c'est SON ecran qui dessine la lettre. Sans le relevé il ouvrirait des
   * enveloppes vides. */
  fetch(api('/api/pmd/courrier')).then(function (r) { return r.json(); })
    .then(function (c) { DJ_COURRIER = c || null; })
    .catch(function () {});
  // DEUX BOUTONS, DEUX GESTES. Celui de l'ecran d'attente — apres une descente — rouvre
  // le choix des heros ; celui du choix lance la partie.
  var go = $('#attGo');
  if (go) go.onclick = duoChoixOuvre;
  var gd = $('#djGo');
  if (gd) gd.onclick = duoDescend;
  var lv = $('#duoLive');
  if (lv) lv.onclick = duoLiveBascule;
  var qt = $('#duoQuitte');
  if (qt) qt.onclick = duoQuitte;
  var sx = $('#djSacX');
  if (sx) sx.onclick = djSacFerme;
  var mx = $('#djMovX');
  if (mx) mx.onclick = djMovBouton;
  var mb = $('#djMenuB');
  if (mb) mb.onclick = function () { djMenuBascule(); };
  duoMenuMaj();
  if (DUO_PLACE === 1) {
    duoAttente(true, 'À toi de descendre',
      'Choisis vos deux Pokémon. Ton ami rejoint tout seul dès que la descente commence.', true);
  }
  duoBranche();
  requestAnimationFrame(duoBoucle);
}());
