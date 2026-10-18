'use strict';
/* ============================================================================
 * DONJON MYSTERE — LE SON
 *
 * Quatrieme fichier du jeu, charge apres les trois autres et par LES DEUX PAGES —
 * `arcade.html` et `duo.html`. Comme eux : scripts ordinaires, une seule portee, `var`
 * et `function` au premier niveau. Le salon (`lib/duo.js`) ne le charge PAS : il
 * n'arbitre pas du bruit, et un `AudioContext` dans un `vm` n'existe pas.
 *
 * TROIS DECISIONS PORTENT TOUT LE RESTE.
 *
 * 1. LE SON EST DECLENCHE PAR L'ECRAN, JAMAIS PAR LES REGLES. En ligne, `djFrappe`
 *    tourne sur le VPS : un `djSon('coup')` pose dedans ne ferait de bruit sur AUCUN des
 *    deux ecrans. On OBSERVE donc la partie a chaque image (`djSonVeille`) — les coups
 *    qui apparaissent, les PV qui tombent a zero, l'etage qui change, le niveau qui
 *    monte — et l'on sonne ce qui est neuf. Le meme code marche en local et en ligne,
 *    parce que les deux recoivent les memes tableaux.
 *
 * 2. RIEN N'EST TELECHARGE POUR LES BRUITAGES. Un coup, un K.O., un etage : quelques
 *    oscillateurs et une enveloppe. Zero fichier a heberger, zero droit a demander,
 *    zero octet dans le depot — et ca demarre a la milliseconde ou on en a besoin.
 *    Seuls les CRIS sont de vrais fichiers, et ils sont relayes comme les sprites
 *    (`/api/pmd/cri/<espece>.mp3`).
 *
 * 3. iOS NE LAISSE SORTIR AUCUN SON AVANT UN GESTE. L'`AudioContext` nait `suspended`
 *    et le reste tant que l'utilisateur n'a rien touche : on le cree donc au PREMIER
 *    contact (`djSonReveille`, branche sur `pointerdown` et `keydown`), pas au
 *    chargement de la page. Sans ca, tout se joue dans le vide et l'on cherche pendant
 *    une heure un bug qui n'existe pas.
 * =========================================================================== */

var DJ_SON = false;           // l'interrupteur, garde d'une partie a l'autre
var DJ_AUDIO = null;          // l'AudioContext, cree au premier geste
var DJ_SON_BRUIT = null;      // le tampon de bruit blanc, fabrique une fois
var DJ_CRIS = {};             // les cris deja demandes : un `Audio` par espece

/* MUET PAR DEFAUT (18 octobre 2026). Le jeu vit dans une console posee sur un ecran de
 * travail, ouverte au demarrage de l'app : le premier doigt pose dedans reveillait le
 * son, et `audioSession.type = 'playback'` arrete la musique du systeme. On touche
 * cette fenetre pour la deplacer cent fois plus souvent qu'on ne lance une partie. Le
 * bouton ♪ rend le son, et le choix tient d'une partie a l'autre. */
try { DJ_SON = localStorage.getItem('pd_dj_son') === '1'; } catch (e) {}

/**
 * LE CONTEXTE NAIT AU PREMIER GESTE. Appele par les ecouteurs poses plus bas, et par
 * n'importe quel ecran qui veut s'assurer qu'on peut parler.
 */
function djSonReveille() {
  if (!DJ_SON) return null;
  try {
    var A = window.AudioContext || window.webkitAudioContext;
    if (!A) return null;
    /* LE BOUTON SILENCIEUX DE L'IPAD COUPE LE WEB AUDIO, et rien ne le dit : la page
     * tourne, le contexte est `running`, les oscillateurs partent, et il ne sort RIEN.
     * C'est la panne la plus courante du son sur iOS, et on la cherche dans le code
     * pendant une heure. Depuis iOS 16.4 une page peut declarer ce qu'elle joue :
     * « playback » veut dire « c'est du contenu, pas une notification », et le systeme
     * cesse alors d'obeir a l'interrupteur lateral. Une ligne, ignoree partout
     * ailleurs. */
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
      try { navigator.audioSession.type = 'playback'; } catch (e2) {}
    }
    if (!DJ_AUDIO) DJ_AUDIO = new A();
    if (DJ_AUDIO.state === 'suspended' && DJ_AUDIO.resume) DJ_AUDIO.resume();
    return DJ_AUDIO;
  } catch (e) { return null; }
}

/** Couper le son, ou le rendre. L'etat tient d'une session a l'autre : un jeu qui se met
 *  a parler sans qu'on puisse le taire se ferme. */
function djSonCoupe(on) {
  DJ_SON = on === undefined ? !DJ_SON : !!on;
  try { localStorage.setItem('pd_dj_son', DJ_SON ? '1' : '0'); } catch (e) {}
  if (!DJ_SON && DJ_AUDIO && DJ_AUDIO.suspend) { try { DJ_AUDIO.suspend(); } catch (e) {} }
  /* RENDRE LE SON SE PROUVE TOUT DE SUITE. « Le son ne marche pas » est une phrase qu'on
   * ne peut pas verifier : rien ne distingue un jeu silencieux d'un jeu qui n'a rien a
   * dire a cet instant. Une note au moment ou l'on rallume, et la question est reglee —
   * c'est aussi le seul test possible du bouton silencieux de l'iPad. */
  if (DJ_SON) { djSonReveille(); djSon('ramasse'); }
  djSonBouton();
  return DJ_SON;
}

function djSonBouton() {
  var b = (typeof $ === 'function') ? $('#djSon') : null;
  if (!b) return;
  // Des signes, pas des emoji : le haut-parleur barre se dessine en carre vide sur tout
  // ce qui n'embarque pas la police d'emoji, et c'est le bouton qu'on cherche en
  // priorite quand on veut le silence.
  b.textContent = DJ_SON ? '♪ SON' : '♪̸ MUET';
  if (b.classList) b.classList.toggle('off', !DJ_SON);
}

/* ------------------------------------------------------------ les bruitages ---- */

/** Une note : deux frequences (depart, arrivee), une duree, une forme d'onde. */
function djBip(f0, f1, duree, forme, vol, retard) {
  var c = DJ_AUDIO;
  if (!c || !DJ_SON) return;
  try {
    var t = c.currentTime + (retard || 0);
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = forme || 'square';
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + duree);
    // UNE ENVELOPPE, TOUJOURS. Un oscillateur qu'on coupe net claque — c'est le `clic`
    // qu'on entend dans les bricolages WebAudio, et il s'entend plus que la note.
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.12), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + duree + 0.02);
  } catch (e) {}
}

/** Un souffle : du bruit blanc filtre, pour ce qui frappe ou s'ecroule. */
function djSouffle(duree, coupe, vol, retard) {
  var c = DJ_AUDIO;
  if (!c || !DJ_SON) return;
  try {
    if (!DJ_SON_BRUIT) {
      var n = Math.floor(c.sampleRate * 0.5);
      DJ_SON_BRUIT = c.createBuffer(1, n, c.sampleRate);
      var d = DJ_SON_BRUIT.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    var t = c.currentTime + (retard || 0);
    var s = c.createBufferSource();
    s.buffer = DJ_SON_BRUIT;
    var f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(coupe || 900, t);
    var g = c.createGain();
    g.gain.setValueAtTime(vol || 0.1, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    s.connect(f); f.connect(g); g.connect(c.destination);
    s.start(t); s.stop(t + duree + 0.02);
  } catch (e) {}
}

/**
 * LE CATALOGUE. Un nom, un bruit — et c'est tout ce que le reste du jeu connait du son.
 * Les noms qui ne servent pas encore (`critique`, `rate`) sont ecrits : ils appartiennent
 * a des objectifs pris par d'autres, et le jour ou ils tombent il n'y aura qu'a appeler.
 */
function djSon(nom) {
  if (!DJ_SON || !DJ_AUDIO) return;
  switch (nom) {
    case 'coup':                              // un coup ordinaire : un choc mat
      djSouffle(0.09, 1100, 0.10);
      djBip(190, 90, 0.09, 'square', 0.06);
      break;
    case 'fort':                              // super efficace : le meme, plus haut et double
      djSouffle(0.10, 2200, 0.12);
      djBip(420, 180, 0.10, 'square', 0.08);
      djBip(700, 300, 0.09, 'triangle', 0.05, 0.05);
      break;
    case 'critique':
      djSouffle(0.12, 3000, 0.14);
      djBip(900, 220, 0.14, 'sawtooth', 0.09);
      break;
    case 'rate':                              // un souffle court : le coup passe a cote
      djSouffle(0.13, 700, 0.05);
      break;
    case 'ko':                                // quelque chose tombe
      djBip(300, 60, 0.42, 'sawtooth', 0.09);
      djSouffle(0.30, 500, 0.07, 0.04);
      break;
    case 'etage':                             // trois notes qui montent : on descend d'un cran
      djBip(330, 330, 0.10, 'triangle', 0.07);
      djBip(440, 440, 0.10, 'triangle', 0.07, 0.10);
      djBip(660, 660, 0.16, 'triangle', 0.08, 0.20);
      break;
    case 'niveau':                            // quatre notes, plus brillantes
      djBip(523, 523, 0.08, 'square', 0.06);
      djBip(659, 659, 0.08, 'square', 0.06, 0.08);
      djBip(784, 784, 0.08, 'square', 0.06, 0.16);
      djBip(1046, 1046, 0.20, 'square', 0.07, 0.24);
      break;
    /* ------------------------------- LE BOURG AVAIT ZERO SON ----------------------
     *
     * La veille ne surveillait que l'etage, les coups, les K.O., les montees de niveau et
     * l'evolution. Or au village `e.etage` vaut 0 et ne change JAMAIS : aucun de ces
     * cinq evenements n'arrive, et le bourg etait donc entierement muet — pas une porte,
     * pas une cloche, rien en dormant. Trois timbres pour les trois choses qu'on y fait,
     * et aucun n'est une musique : le reste du jeu n'en a pas non plus. */
    case 'porte':                             // on change de lieu : deux notes basses, un grincement
      djSouffle(0.16, 900, 0.07);
      djBip(196, 147, 0.18, 'triangle', 0.06);
      djBip(147, 110, 0.22, 'triangle', 0.05, 0.10);
      break;
    case 'comptoir':                           // on aborde un tenancier : une clochette d'etal
      djBip(1046, 1046, 0.07, 'triangle', 0.05);
      djBip(1318, 1318, 0.16, 'triangle', 0.05, 0.06);
      break;
    case 'dort':                               // l'heure passe : un souffle long qui descend
      djBip(392, 196, 1.1, 'sine', 0.05);
      djSouffle(0.9, 400, 0.04, 0.05);
      break;
    case 'evoDebut':                          // l'avertissement : une note qui monte, longue
      djBip(220, 660, 1.6, 'triangle', 0.05);
      break;
    case 'evoEclat':                          // l'eclat : un accord large
      djBip(523, 1046, 0.7, 'triangle', 0.09);
      djBip(659, 1318, 0.7, 'triangle', 0.06, 0.02);
      djSouffle(0.5, 4000, 0.06);
      break;
    case 'piege':                             // deux notes fausses, vers le bas
      djBip(160, 120, 0.18, 'sawtooth', 0.09);
      djBip(110, 80, 0.22, 'sawtooth', 0.07, 0.08);
      break;
    case 'ramasse':
      djBip(880, 1320, 0.09, 'triangle', 0.07);
      break;
    default: break;
  }
}

/* ----------------------------------------------------------------- les cris ---- */

/**
 * LE CRI D'UNE ESPECE, relaye par nous (`/api/pmd/cri/<espece>.mp3`) et garde par le
 * navigateur. On passe par `Audio` et non par le contexte : c'est un fichier, il n'y a
 * rien a synthetiser, et un `<audio>` se debrouille seul du decodage.
 *
 * Un cri absent n'est pas une panne — beaucoup de formes n'en ont pas, le serveur
 * retombe deja sur l'espece de base et rend 404 s'il n'y a vraiment rien. On ne
 * redemande pas : l'objet reste en cache avec sa source morte.
 */
function djCri(espece) {
  if (!DJ_SON || !espece || typeof Audio !== 'function') return;
  try {
    var id = String(espece).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!id) return;
    if (!DJ_CRIS[id]) {
      DJ_CRIS[id] = new Audio(api('/api/pmd/cri/' + id + '.mp3'));
      DJ_CRIS[id].volume = 0.45;
    }
    var a = DJ_CRIS[id];
    a.currentTime = 0;
    var p = a.play();
    if (p && p.catch) p.catch(function () {});
  } catch (e) {}
}

/* --------------------------------------------------------------- la veille ---- */

/* CE QU'ON A DEJA SONNE. La memoire est remise a plat quand la partie change d'etage ou
 * qu'elle disparait : sans ca, revenir sur un etage rejouerait tout ce qui s'y etait
 * passe, et un bulletin complet du duo sonnerait l'etage entier d'un coup. */
/* `lieu`, `heure` ET `comptoir` SONT A `null` ET NON A `''` : la regle de cette veille est
 * « INCONNU, on note sans sonner ; CONNU, on sonne la difference », et `''` est une valeur
 * connue — la premiere arrivee au bourg aurait fait grincer une porte qu'on n'a pas
 * franchie. */
var DJ_SON_ETAT = { coup: 0, etage: -1, pv: {}, niveau: {}, evo: '', partie: null,
  lieu: null, heure: null, comptoir: null };

function djSonOublie() {
  DJ_SON_ETAT = { coup: 0, etage: -1, pv: {}, niveau: {}, evo: '', partie: null,
    lieu: null, heure: null, comptoir: null };
}

/**
 * LA VEILLE — appelee a chaque image par les deux ecrans. Elle ne connait rien du jeu :
 * elle regarde ce qui a CHANGE depuis l'image d'avant et sonne ce qui est neuf. C'est ce
 * qui la rend valable en ligne, ou toutes les decisions sont prises ailleurs.
 */
function djSonVeille(e) {
  if (!DJ_SON || !DJ_AUDIO || !e) { if (!e) djSonOublie(); return; }
  /* ============================ POURQUOI IL N'Y A PAS DE « EST-CE LA MEME PARTIE ? » ==
   *
   * Il y en avait un, et il rendait le jeu A DEUX ENTIEREMENT MUET. La veille comparait
   * `DJ_SON_ETAT.partie !== e` — l'OBJET — pour decider d'oublier ce qu'elle savait. A
   * l'arcade `DJ` est fabrique une fois par descente et ne bouge plus : la garde ne
   * servait qu'au depart. En ligne, `duoApplique` fabrique un objet NEUF a chaque
   * bulletin (c'est sa regle : « le bulletin qui arrive EST la partie ») — donc a chaque
   * TOUR. La veille se croyait donc devant une partie neuve a chaque tour, recopiait
   * l'etat sans un bruit, et sortait : jamais un coup, jamais un K.O., jamais une montee
   * de niveau, jamais l'arrivee a l'etage suivant. Le son marchait a l'arcade et nulle
   * part ailleurs, et rien dans le code ne le disait.
   *
   * ON NE DEMANDE PLUS « QUELLE PARTIE ? », ON DEMANDE « QU'EST-CE QUE JE SAVAIS DEJA ? ».
   * Chaque mesure porte sa propre memoire et la meme regle : INCONNUE, on la note sans
   * sonner ; CONNUE, on sonne la difference. Les PV le faisaient deja (`avant !==
   * undefined`), les coups aussi (on compare une LONGUEUR, et celle d'une partie neuve
   * repart a zero). Il ne manquait que l'etage, d'ou le `-1`. Une descente neuve ne peut
   * donc plus sonner les K.O. de la precedente : un K.O. n'est pas un etat, c'est un
   * PASSAGE a zero, et personne ne repasse a zero en naissant.
   *
   * `djSonOublie()` reste, pour l'ecran qui veut vraiment faire silence.
   * ================================================================================= */
  DJ_SON_ETAT.partie = e;

  /* ------------------------------ LE BOURG -----------------------------------
   *
   * Trois mesures, et la MEME regle que partout ici : inconnue, on la note sans sonner ;
   * connue, on sonne la difference. Elles valent en ligne sans une ligne de plus — `lieu`,
   * `heure` et `comptoir` sont trois champs du bulletin, donc l'ami entend la meme porte
   * que nous au meme instant. */
  if (e.ville) {
    var lieu0 = e.lieu || 'place';
    if (DJ_SON_ETAT.lieu !== null && DJ_SON_ETAT.lieu !== lieu0) djSon('porte');
    DJ_SON_ETAT.lieu = lieu0;
    var h0 = e.heure || 'jour';
    if (DJ_SON_ETAT.heure !== null && DJ_SON_ETAT.heure !== h0) djSon('dort');
    DJ_SON_ETAT.heure = h0;
    // LE COMPTOIR : on sonne l'OUVERTURE et non la fermeture — une clochette quand on
    // repart serait un adieu, et l'on referme dix fois pour une fois qu'on entre.
    var cq = (e.comptoir && e.comptoir.quoi) || '';
    if (DJ_SON_ETAT.comptoir !== null && DJ_SON_ETAT.comptoir !== cq && cq) djSon('comptoir');
    DJ_SON_ETAT.comptoir = cq;
  } else {
    // HORS VILLE, ON OUBLIE : revenir au bourg apres une descente ne doit pas faire
    // grincer la porte du lieu qu'on avait quitte avant de descendre.
    DJ_SON_ETAT.lieu = null; DJ_SON_ETAT.heure = null; DJ_SON_ETAT.comptoir = null;
  }

  // L'ETAGE : trois notes, et le cri du premier heros. On ne crie qu'ICI et a
  // l'evolution — un cri par coup rendrait le donjon invivable.
  if (e.etage !== DJ_SON_ETAT.etage) {
    // ETAGE INCONNU (`-1`, l'ardoise vide) : on le note, on ne sonne pas. C'est la seule
    // difference entre « on vient de changer d'etage » et « on vient d'allumer ».
    var premier = DJ_SON_ETAT.etage === -1;
    DJ_SON_ETAT.etage = e.etage;
    DJ_SON_ETAT.coup = (e.coups || []).length;
    if (premier) return;
    djSon('etage');
    var chef = (e.acteurs || []).filter(function (a) { return a.k === 'joueur' && a.pv > 0; })[0];
    if (chef) setTimeout(function () { djCri(chef.espece); }, 420);
  }

  // LES COUPS. `e.coups` ne fait que grandir pendant un tour et se vide au suivant : on
  // compare la LONGUEUR, pas les instants — un `t0` peut etre dans le futur (les coups
  // d'un tour sont echelonnes) et l'on sonnerait avant que le coup soit parti.
  var n = (e.coups || []).length;
  if (n > DJ_SON_ETAT.coup) {
    for (var i = DJ_SON_ETAT.coup; i < n; i++) {
      var c = e.coups[i];
      /* ON NE SONNE QUE CE QUI ARRIVE. Depuis les sept gestes, `e.coups` porte aussi ce
       * qui PART — le cone, le rayon, l'onde d'une attaque de zone —, pose une fois par
       * attaque sur la case du lanceur. Sans ce filtre, chaque tir et chaque Seisme
       * jouait un coup de PLUS que le nombre de Pokemon frappes, et ce coup-la sonnait
       * avant les autres, sur une case ou il ne se passait rien. */
      if (c && djGesteDepart(c.g)) continue;
      var retard = Math.max(0, ((c && c.t0) || 0) - Date.now()) / 1000;
      // le son suit l'IMPACT, pas la decision : les coups d'un tour se suivent a
      // l'ecran, ils doivent se suivre a l'oreille.
      setTimeout(function () { djSon('coup'); }, Math.min(2000, retard * 1000));
    }
  }
  DJ_SON_ETAT.coup = n;

  (e.acteurs || []).forEach(function (a) {
    var cle = djSonCle(a);
    var avant = DJ_SON_ETAT.pv[cle];
    // QUELQUE CHOSE TOMBE : un acteur qui passe a zero, qu'il soit a nous ou en face.
    if (avant !== undefined && avant > 0 && a.pv <= 0) djSon('ko');
    DJ_SON_ETAT.pv[cle] = a.pv;
    if (a.joueur) {
      var nv = DJ_SON_ETAT.niveau[a.joueur];
      if (nv !== undefined && a.niveau > nv) djSon('niveau');
      DJ_SON_ETAT.niveau[a.joueur] = a.niveau;
    }
  });

  /* L'EVOLUTION a deux sons : la note longue qui monte pendant l'avertissement, et
   * l'accord de l'eclat — suivi du CRI DE LA NOUVELLE ESPECE, qui est la recompense. */
  var evoCle = e.evo ? (e.evo.joueur + ':' + e.evo.nom1 + ':' + e.evo.t0) : '';
  if (evoCle && evoCle !== DJ_SON_ETAT.evo) {
    DJ_SON_ETAT.evo = evoCle;
    DJ_SON_ETAT.eclat = false;
    djSon('evoDebut');
  }
  if (e.evo && !DJ_SON_ETAT.eclat && typeof djEvoPhase === 'function') {
    var ph = djEvoPhase(e, Date.now());
    if (ph && ph.acte === 'eclat') {
      DJ_SON_ETAT.eclat = true;
      djSon('evoEclat');
      var neuf = e.evo.espece1 || '';
      setTimeout(function () { djCri(neuf); }, 500);
    }
  }
  if (!e.evo) DJ_SON_ETAT.evo = '';
}

/** De quoi reconnaitre un acteur d'une image a l'autre. Un heros a sa place ; un ennemi
 *  n'a pas d'identite stable en ligne — son espece et sa case suffisent a ne pas sonner
 *  deux fois le meme K.O. */
function djSonCle(a) {
  return a.joueur ? ('j' + a.joueur) : (a.espece + '@' + a.x + ',' + a.y);
}

/* ------------------------------------------------------------- le branchement -- */

(function () {
  if (typeof document === 'undefined' || !document.addEventListener) return;
  // LE PREMIER GESTE OUVRE LE SON. En capture, et sur les deux evenements : sur un iPad
  // il n'y a pas de clavier, sur un ordinateur on peut jouer sans toucher l'ecran.
  var ouvre = function () { djSonReveille(); };
  document.addEventListener('pointerdown', ouvre, true);
  document.addEventListener('keydown', ouvre, true);
  var b = (typeof $ === 'function') ? $('#djSon') : null;
  if (b) { b.onclick = function () { djSonCoupe(); }; djSonBouton(); }
}());
