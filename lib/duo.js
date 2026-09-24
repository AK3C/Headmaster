'use strict';
/**
 * DUO — L'ARBITRE DU DONJON, COTE SERVEUR.
 *
 * Deux joueurs, deux ecrans, une seule partie. La question n'est pas « comment
 * synchroniser » mais « qui a raison » : les regles tirent au sort a chaque coup
 * (`Math.random` dans `djFrappe`, dans l'IA, dans le peuplement) et ce tirage n'est
 * PAS reproductible. Faire tourner la simulation des deux cotes donnerait deux
 * donjons qui divergent au premier coup critique. Il y a donc UN cerveau, et les
 * ecrans ne font que dessiner ce qu'il leur dit.
 *
 * Ce cerveau est ici, et non sur l'iPad, pour une raison tres concrete : Safari
 * suspend le JavaScript d'un onglet des que la tablette se verrouille. Avec l'iPad
 * pour arbitre, la partie se figerait chaque fois qu'Antoine pose sa tablette, et
 * l'ami en face verrait le donjon s'arreter sans rien pouvoir faire.
 *
 * On ne reecrit AUCUNE regle : `public/jeu/donjon-regles.js` ne touche ni au DOM, ni
 * au canvas, ni au stockage (verifie : zero reference sur ses 1 378 lignes). On le
 * charge tel quel dans un contexte `vm`, et c'est le meme code qui arbitre ici et qui
 * dessine la-bas. Une regle corrigee d'un cote l'est des deux.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JEU = path.join(__dirname, '..', 'public', 'jeu');

/**
 * LE CONTEXTE DES REGLES. `vm` donne deja Math, Date, JSON — il ne manque que ce que
 * la page apporte : `fetch` et `api`, dont les regles ne se servent QUE dans
 * `djApprendCharge`. On les laisse absents volontairement : la fonction retombe alors
 * sur un tableau vide, et c'est nous qui remplissons `DJ_APPRIS` avec les tables du
 * serveur (meme source que `/api/pmd/apprend`, donc memes attaques qu'a l'ecran).
 */
function charge() {
  const ctx = vm.createContext({});
  // Les regles appellent le DECOR — `djBiome`, `djPassable`, les mares et les feux
  // vivent dans `donjon-rendu.js` parce qu'ils se dessinent, mais `djPose` s'en sert
  // pour savoir ou l'on marche. On charge donc les deux, dans l'ordre de la page.
  // `donjon-rendu.js` n'execute RIEN au premier niveau (que des `function` et des
  // `var`) : il se charge sans canvas et sans DOM. `donjon-ecran.js`, lui, branche des
  // boutons des la premiere ligne — il reste a la page, et les trois fonctions dont on
  // a besoin ici (`djLance`, `djResout`, la forme du donjon) sont reprises plus bas.
  for (const f of ['donjon-regles.js', 'donjon-rendu.js']) {
    vm.runInContext(fs.readFileSync(path.join(JEU, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

/** Le monde (especes, types, biomes) vient du serveur : on ne le recalcule pas ici. */
function poseMonde(ctx, monde) { ctx.DJ_MONDE = monde; }

/** Le repertoire d'une espece, tel que `/api/pmd/apprend` le rend. */
function poseApprend(ctx, id, table) { ctx.DJ_APPRIS[id] = Array.isArray(table) ? table : []; }

/**
 * UNE PARTIE. C'est `djLance` de l'ecran, moins tout ce qui touche a l'affichage :
 * deux heros, un etage pose, le journal ouvert. La graine reste tiree sur l'horloge
 * comme dans la page — elle ne decide que du dessin des etages, pas des combats.
 */
function nouvelle(ctx, opts) {
  const o = opts || {};
  const palier = Math.max(1, o.palier || 1);
  const f0 = ctx.djProfondeur ? ctx.djProfondeur(palier) : 1;
  const h1 = ctx.djActeur(o.un || 'pikachu', o.niveauUn || 5, 'joueur', 1);
  const h2 = ctx.djActeur(o.deux || 'kubfu', o.niveauDeux || 5, 'joueur', 2);
  const e = {
    graine: (Date.now() & 0xffff) || 7, etage: f0, tour: 0, journal: [], flottants: [],
    types: (ctx.DJ_MONDE && ctx.DJ_MONDE.types) || {}, coupe: false, fini: '', descend: false,
    palier, dernier: f0 + (ctx.djLongueur ? ctx.djLongueur(palier) : 5) - 1,
    recrues: {}, solde: '', acteurs: [h1, h2],
  };
  ctx.djPose(e, f0);
  ctx.djDit(e, 'Palier ' + palier + ' — la descente commence.', 'bien');
  // DANS LA PAGE, `DJ` EST LA PARTIE : certaines regles lisent le global plutot que le
  // parametre qu'on leur passe — `djPartenaire` demande `djJoueur(1)` pour savoir qui
  // suivre. On pose donc la partie a la place qu'elle occupe a l'ecran, sans quoi le
  // coequipier tenu par la machine ne trouve personne et le tour meurt.
  ctx.DJ = e;
  return e;
}

/**
 * LE TOUR. `djResout` de l'ecran, mot pour mot : on resout, on franchit les marches,
 * on conclut. `e.bat` repart d'ICI et non de l'instant ou l'on a choisi : un tour resolu
 * tard rognerait le suivant, et en ligne c'est ce battement-la qui donne le rythme.
 */
function resout(ctx, e) {
  if (!e || e.fini) return;
  ctx.DJ = e;
  ctx.djPas(e);
  e.bat = Date.now();
  if (e.descend && e.dernier && e.etage >= e.dernier) {
    e.fini = 'gagne';
    ctx.djDit(e, 'Vous remontez à l\'air libre : le donjon est bouclé !', 'bien');
    ctx.djSolde(e, true);
  } else if (e.descend) ctx.djPose(e, e.etage + 1);
  if (e.fini === 'perdu') ctx.djDit(e, 'Votre équipe est tombée.', 'mal');
}

/** Le heros d'un joueur, ou `null` s'il n'est plus de ce monde. */
function heros(e, n) {
  return (e.acteurs || []).find((a) => a.k === 'joueur' && a.joueur === n) || null;
}

/**
 * UNE INTENTION. On la note, sans plus : c'est `djPret` qui decide quand le monde
 * avance, exactement comme dans la page. Un choix peut etre reecrit tant que l'autre
 * n'a pas repondu — ce n'est pas un engagement, c'est une intention.
 *
 * Rend `true` si le tour est parti, pour que l'appelant sache s'il doit diffuser.
 */
function choisit(ctx, e, n, choix) {
  if (!e || e.fini) return false;
  ctx.DJ = e;
  const a = heros(e, n);
  if (!a || a.pv <= 0) return false;
  a.choix = propre(choix, a);
  // EN LIVE, C'EST L'HORLOGE QUI TRANCHE — y compris quand tout le monde a choisi :
  // elle attend le plancher, sinon deux joueurs rapides feraient tourner le donjon a la
  // vitesse du reseau, soit dix tours par seconde. Voir `bin/duo.js`.
  if (e.duoLive) return false;
  if (!ctx.djPret(e)) return false;
  resout(ctx, e);
  return true;
}

/**
 * CE QU'ON ACCEPTE D'UN CLIENT. Un ecran distant est un inconnu : il envoie ce qu'il
 * veut. On ne lit donc que les trois formes qui existent, et l'indice d'attaque est
 * borne au repertoire reel — sans quoi `a.moves[12]` rendrait `undefined` et le tour
 * mourrait dans les regles, en emportant la partie des DEUX joueurs.
 */
function propre(choix, a) {
  const c = choix || {};
  if (c.t === 'attaque') {
    const i = Math.max(0, Math.min((a.moves || []).length - 1, Math.floor(+c.i || 0)));
    return (a.moves || []).length ? { t: 'attaque', i } : { t: 'attend' };
  }
  if (c.t === 'pas') {
    const dx = Math.max(-1, Math.min(1, Math.round(+c.dx || 0)));
    const dy = Math.max(-1, Math.min(1, Math.round(+c.dy || 0)));
    if (!dx && !dy) return { t: 'attend' };
    return { t: 'pas', dx, dy };
  }
  return { t: 'attend' };
}

/**
 * LE BATTEMENT — LE MODE LIVE, COTE SERVEUR.
 *
 * En tour par tour, le monde attend que tout le monde ait choisi. En live, c'est
 * l'HORLOGE qui tranche : au bout du battement le tour part, et ce qui n'a pas ete
 * choisi devient une attente — ne rien faire est un choix, et c'est celui qu'on a fait
 * en ne touchant a rien.
 *
 * C'est le mode par defaut en ligne, et pour une raison qui n'existe qu'ici : a deux
 * ecrans, le tour par tour strict donne a chacun le pouvoir d'arreter le jeu de
 * l'autre. Une seconde d'hesitation en face, et l'on regarde un donjon immobile. Le
 * battement rend au jeu son rythme — celui des jeux dont il vient, ou le monde avance
 * pendant qu'on reflechit.
 *
 * Le delai est celui du jeu local (`djLiveDelai`) : une demi-seconde au calme, deux
 * secondes des qu'un ennemi approche.
 */
function delaiLive(ctx, e) {
  if (!e) return 500;
  ctx.DJ = e;
  return ctx.djLiveDelai(e);
}

/**
 * LE PLANCHER — ce qu'un tour dure au plus court, quand tout le monde a deja choisi.
 *
 * Le battement seul rendait le jeu en ligne plus LENT que le meme jeu joue ici : en
 * local, stylet maintenu, un tour dure 400 ms au calme (`DJ_PAS_CALME`) et part des que
 * les deux ont choisi. En ligne, il attendait le battement — 500 ms au calme, deux
 * secondes en combat — meme quand plus personne n'avait rien a decider. Vingt-cinq pour
 * cent de plus a chaque pas, et trente-trois en combat : ca se sent.
 *
 * Deux regles au lieu d'une, donc : le tour part quand TOUT LE MONDE a choisi ET que le
 * plancher est passe, ou au battement si quelqu'un hesite encore. Le plancher est celui
 * du jeu local, au millieme pres — un tour de combat doit toujours contenir ses coups
 * (`DJ_ATTENTE + DJ_ELAN <= DJ_PAS_COMBAT`).
 */
function plancher(ctx, e) {
  if (!e) return 400;
  ctx.DJ = e;
  return ctx.djPlancher(e);
}

/** Tous les joueurs PRESENTS ont-ils choisi ? Les absents ne comptent pas : leur heros
 *  est tenu par la machine, et on ne va pas attendre quelqu'un qui n'est plus la. */
function pretsSauf(e, absents) {
  if (!e) return false;
  const loin = new Set(absents || []);
  return [1, 2].every((n) => {
    const a = heros(e, n);
    return !a || a.pv <= 0 || loin.has(n) || !!a.choix;
  });
}

/**
 * Le battement tombe. Les joueurs PRESENTS qui n'ont rien choisi attendent ; les
 * ABSENTS, eux, sont tenus par la machine — c'est la meme distinction qu'en solo, ou le
 * second heros suit sans qu'on s'en occupe.
 */
function bat(ctx, e, absents) {
  if (!e || e.fini) return false;
  ctx.DJ = e;
  const loin = new Set(absents || []);
  [1, 2].forEach((n) => {
    const a = heros(e, n);
    if (!a || a.pv <= 0 || a.choix) return;
    a.choix = loin.has(n) ? ctx.djPartenaire(e, a) : { t: 'attend' };
  });
  resout(ctx, e);
  return true;
}

/**
 * LE JOUEUR ABSENT. Personne ne doit attendre un ami parti se faire un cafe : au bout
 * d'un delai, son heros repasse a la machine — et c'est exactement ce que le jeu fait
 * deja quand on joue seul (`djPartenaire`). Rien a inventer, rien a expliquer au
 * joueur : son Pokemon continue de le suivre, et il reprend la main des qu'il revient.
 */
function comble(ctx, e, absents) {
  if (!e || e.fini) return false;
  ctx.DJ = e;
  let pose = false;
  for (const n of absents) {
    const a = heros(e, n);
    if (!a || a.pv <= 0 || a.choix) continue;
    a.choix = ctx.djPartenaire(e, a);
    pose = true;
  }
  if (!pose || !ctx.djPret(e)) return false;
  resout(ctx, e);
  return true;
}

/**
 * L'ETAT QUI PART SUR LE RESEAU.
 *
 * Deux poids tres differents, d'ou deux bulletins :
 *   — la CARTE ne change pas de tout un etage. 46 x 34 cases tiennent en 1 564 octets,
 *     soit deux kilo-octets en base64 : on l'envoie a l'arrivee, et plus jamais.
 *   — le reste (qui est ou, les PV, le journal) fait quelques centaines d'octets et
 *     part a chaque tour.
 *
 * `mur` et `vu` sont des `Uint8Array` : `JSON.stringify` en ferait des objets
 * `{"0":1,"1":1,…}` de 40 ko. Base64 les rend tels quels, et le client les relit d'une
 * ligne.
 */
function etat(e, complet) {
  if (!e) return null;
  const b = {
    etage: e.etage, tour: e.tour, palier: e.palier, dernier: e.dernier,
    fini: e.fini || '', descend: !!e.descend, biome: e.biome || '',
    escalier: e.escalier, journal: (e.journal || []).slice(-40),
    // Les traits manquaient : un tir de plus d'une case pose un trait du tireur a sa
    // cible, et sans lui l'impact eclot a six cases sans qu'on sache d'ou il vient.
    flottants: vieillit(e.flottants), coups: vieillit(e.coups), traits: vieillit(e.traits),
    acteurs: (e.acteurs || []).map(acteur),
    vu: b64(e.vu),
  };
  if (complet) {
    b.carte = {
      w: e.carte.w, h: e.carte.h, salles: e.carte.salles, mur: b64(e.carte.mur),
    };
    b.pieges = e.pieges || {};
    b.feux = e.feux || [];
    // `liquide` est un Set de cases « x,y » — JSON n'en fait rien du tout (`{}`), et le
    // client se retrouvait avec une mare invisible sur laquelle il marchait quand meme.
    b.liquide = e.liquide ? Array.from(e.liquide) : [];
    b.salleMonstre = e.salleMonstre || null;
  }
  // Le boss porte le bandeau du haut : il doit partir a CHAQUE tour, sa barre de vie
  // descend pendant qu'on le frappe.
  b.boss = e.boss ? { nom: e.boss.nom, pv: e.boss.pv, pvMax: e.boss.pvMax } : null;
  // `coupe` NE PART PAS. La coupure de l'ecran est une decision du RENDU, pas de
  // l'arbitre : elle depend de la largeur de la dalle, et l'iPad du joueur 1 n'a pas la
  // meme que le PC du joueur 2 — chacun doit donc la prendre chez lui. L'envoyer avait
  // un effet plus vicieux que faux : `djSepare` garde une HYSTERESIS (il faut 10 cases
  // pour couper, mais on reste coupe jusqu'a 8), et le bulletin remettait cette memoire
  // a zero a chaque tour. Le joueur 1 restait donc coupe la ou le joueur 2 revenait en
  // vue unique, et entre neuf et sept cases son ecran clignotait.
  // LE RYTHME VOYAGE AVEC L'ETAT. Le client ne sait pas quand le battement est parti —
  // et les deux horloges ne sont pas a la meme heure. On envoie donc ce qui RESTE, en
  // millisecondes : chacun remplit sa jauge a partir de la, sans avoir a s'accorder.
  b.live = !!(e.duoLive);
  b.delai = e.duoDelai || 0;
  // LA DUREE DU DERNIER TOUR, mesuree. Le battement n'est qu'un plafond : quand les deux
  // joueurs vont vite, le tour part au plancher et l'animation doit se caler sur CE
  // temps-la — un glissement de 410 ms dans un tour de 400 deborde sur le suivant.
  b.dure = e.duoDure || 0;
  // `e.bat` est pose par `resout` a chaque tour : c'est l'instant ou le battement
  // repart, et c'est deja ce que le jeu local utilise pour remplir sa jauge.
  b.reste = (e.duoLive && e.bat) ? Math.max(0, (e.bat + (e.duoDelai || 0)) - Date.now()) : 0;
  return b;
}

/**
 * AUCUN INSTANT NE TRAVERSE LE RESEAU — que des AGES.
 *
 * C'est le piege qui a coute le plus cher de tout le jeu a deux. Les regles datent
 * chaque animation sur l'horloge de la machine qui les execute : `a.at` pour le pas,
 * `a.touche` pour l'encaissement, `t0` pour les coups, les traits et les degats qui
 * montent. Envoyes tels quels, ces instants arrivent sur une horloge QUI N'EST PAS LA
 * MEME — et `djOu` compare `Date.now()` a un temps venu d'ailleurs.
 *
 * Ce que ca donnait a l'ecran du joueur 2, exactement : le personnage se TELEPORTE a
 * l'arrivee (l'age calcule tombe hors de la fenetre d'animation), puis REVIENT au
 * depart quand l'horloge locale rattrape enfin l'instant annonce, et alors seulement le
 * glissement se joue. Trois mouvements pour un pas.
 *
 * On envoie donc « il y a tant de millisecondes », et le client repose l'instant sur
 * SON horloge en arrivant. Aucune synchronisation a tenir, aucune derive a corriger.
 */
function age(t) {
  return typeof t === 'number' && t > 0 ? Math.max(0, Date.now() - t) : null;
}

/** Les marques du temps d'une animation — coups, traits, degats flottants. */
function vieillit(liste) {
  return (liste || []).map((o) => {
    const c = Object.assign({}, o);
    c.age = age(o.t0);
    delete c.t0;
    return c;
  });
}

/** Un acteur, sans ce qui ne regarde que le dessin local (phase, images). */
function acteur(a) {
  return {
    k: a.k, joueur: a.joueur || 0, espece: a.espece, nom: a.nom, num: a.num,
    forme: a.forme || '', types: a.types, niveau: a.niveau, xp: a.xp || 0,
    pv: a.pv, pvMax: a.pvMax, stats: a.stats, moves: a.moves,
    x: a.x, y: a.y, dir: a.dir || 0, dort: a.dort || 0,
    // le choix DEJA POSE se voit a l'ecran (la carte passe en « PRET ») : c'est le
    // seul moyen pour chacun de savoir que l'autre a joue et qu'on attend soi-meme.
    choix: a.choix ? { t: a.choix.t } : null,
    // `ax`/`ay` sont la case de DEPART du pas : ce sont des coordonnees, elles
    // voyagent telles quelles. `at` et `touche`, eux, sont des instants — donc des ages.
    ax: a.ax === undefined ? undefined : a.ax, ay: a.ay === undefined ? undefined : a.ay,
    atAge: age(a.at), toucheAge: age(a.touche),
  };
}

function b64(u8) {
  if (!u8) return '';
  return Buffer.from(u8.buffer ? u8 : new Uint8Array(u8)).toString('base64');
}

module.exports = {
  charge, poseMonde, poseApprend, nouvelle, resout, choisit, comble, heros, etat, propre,
  delaiLive, plancher, pretsSauf, bat,
};
