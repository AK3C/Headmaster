#!/usr/bin/env node
'use strict';

/**
 * LIGHT WARS — le salon.
 *
 * UN SERVICE A PART, exactement pour la meme raison que `duo.service` : celui-ci ne sait
 * que servir un jeu de tir en realite augmentee et tenir le score d'une partie. Ni
 * agents, ni `/api/shell`, ni fichier hors `public/jeu/lw/` — c'est la condition pour
 * qu'il soit, lui, joignable de l'exterieur sans Tailscale. Le 8787 reste ferme.
 *
 * Il sert la page, les modeles de vision, et (a venir) l'arbitrage de la partie.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');

const RACINE = path.join(__dirname, '..', 'public', 'jeu', 'lw');
const ETAT_DIR = path.join(os.homedir(), '.claude', 'phone_director');
/* UN FICHIER D'ETAT DEPLACABLE. Le banc lance une seconde instance pendant que la vraie
 * tourne : sans ca, les deux ecrivent le meme `lightwars.json` et la derniere a parler
 * efface les visages de la partie en cours. Meme piege que le `server.js` d'essai de
 * phone_director — il est note dans CLAUDE.md, il valait pour ici aussi. */
const ETAT_FICHIER = process.env.PD_LW_ETAT || path.join(ETAT_DIR, 'lightwars.json');

const val = (nom) => {
  const i = process.argv.indexOf(nom);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : '';
};

const PORT = Number(val('--port') || process.env.PD_LW_PORT || 8443);
const CERT = val('--cert') || process.env.PD_LW_CERT || '';
const CLE = val('--key') || process.env.PD_LW_KEY || '';
const HOTE = process.env.PD_LW_HOTE || '';
const BASE = '/lw';

/* ===================================================== LE LIEN EST LE MOT DE PASSE ===
 * Le 8443 est ouvert a tout Internet (c'est le prix d'un jeu qu'on rejoint sans
 * Tailscale), donc la partie vit derriere un secret tire au sort une fois pour toutes.
 * Meme contrepartie assumee qu'au salon duo : qui a le lien peut entrer. */
let SECRET = '';
try { SECRET = JSON.parse(fs.readFileSync(ETAT_FICHIER, 'utf8')).secret || ''; } catch { /* premier demarrage */ }
if (!SECRET) {
  const mots = ['renard', 'dune', 'comete', 'silex', 'braise', 'orage', 'cedre', 'faucon'];
  SECRET = `${1000 + crypto.randomInt(9000)}-${mots[crypto.randomInt(mots.length)]}-${mots[crypto.randomInt(mots.length)]}`;
  try {
    fs.mkdirSync(ETAT_DIR, { recursive: true });
    fs.writeFileSync(ETAT_FICHIER, JSON.stringify({ secret: SECRET, depuis: new Date().toISOString() }, null, 2));
  } catch (e) { process.stderr.write(`light wars : secret non garde (${e.message})\n`); }
}

/** Les modeles ne changent jamais : un an de cache, et le telephone ne les retelecharge
 *  pas a chaque partie (9 Mo). La PAGE, elle, part en `no-store` — la panne la plus
 *  trompeuse du salon duo etait un navigateur qui gardait un vieux HTML tout en
 *  recevant du JS neuf (voir docs/duo.md). */
const TYPES = {
  '.html': ['text/html; charset=utf-8', 'no-store'],
  '.js': ['text/javascript; charset=utf-8', 'no-store'],
  '.css': ['text/css; charset=utf-8', 'no-store'],
  '.json': ['application/json; charset=utf-8', 'public, max-age=31536000, immutable'],
  '.bin': ['application/octet-stream', 'public, max-age=31536000, immutable'],
  '.png': ['image/png', 'public, max-age=86400'],
  '.jpg': ['image/jpeg', 'public, max-age=86400'],
  '.webmanifest': ['application/manifest+json', 'no-store'],
};


/* ========================================================== UNE SEULE PARTIE A LA FOIS ===
 * Cinq joueurs dans la meme piece : il n'y a qu'un salon, et c'est volontaire — deux
 * parties simultanees demanderaient un code par partie pour rien.
 *
 * Le serveur est l'ARBITRE : lui seul retire des vies. Le telephone qui tire ne fait que
 * dire « j'ai vu Paul dans mon viseur » ; s'il se trompait de nom, ou s'il envoyait le
 * meme tir deux fois, c'est ici que ca s'arrete. Le client n'a pas a etre honnete.
 */
/* TROIS CAMPS. Le jeu en a longtemps eu deux, et la binarite s'etait glissee partout :
 * le score se deduisait des touches RECUES (« ce que l'un encaisse, l'autre le marque »),
 * ce qui ne veut plus rien dire des qu'un troisieme tire. La liste fait foi, ici et dans
 * la page, et tout ce qui compte les equipes la parcourt. */
const EQUIPES = ['rouge', 'bleu', 'violet'];

/* ================================================= LES MINES ===
 * Une par joueur, posee sur sa position. En poser une seconde AMORCE la premiere : trois
 * secondes de sursis pendant lesquelles ceux qui sont dans le rayon sont prevenus et
 * peuvent courir. Au bout, qui est encore dessus meurt d'un coup — pas une vie, toutes.
 *
 * LE GPS N'A PAS LA PRECISION DE CE RAYON, et c'est assume : on previent donc LARGE (si
 * l'on ne peut pas exclure d'etre dedans, on alerte) et l'on ne TUE que sur la meilleure
 * estimation. Mieux vaut courir pour rien que mourir sans avoir ete prevenu.
 */
const MINE_RAYON = 1.5;    /* metres — un pas, pas une piece */
const MINE_DELAI = 3000;   /* ms de sursis, une fois amorcee */
/* UNE POSITION PLUS FLOUE QUE CA N'EST PLUS UNE POSITION : on ne declenche ni ne tue
 * sur un telephone qui s'avoue perdu. Le seuil est LARGE — ce n'est pas lui qui protege
 * les joueurs, c'est la fuite (voir `MINE_FUITE`). Le tenir a six metres revenait a ce
 * qu'une mine n'explose jamais en interieur, et c'est ce qu'Antoine a vu : « elles ne se
 * declenchent pas quand quelqu'un passe proche ». */
const MINE_PREC_MAX = 12;
/* Et le vrai critere de survie est celui qu'on annonce aux joueurs : BOUGER. Le
 * deplacement d'un meme telephone sur trois secondes est bien plus fiable que sa
 * position absolue (le biais du GPS est commun aux deux mesures et s'annule). */
const MINE_FUITE = 2;
/* Ce qu'on retranche a la distance pour PREVENIR et pour DECLENCHER (jamais pour tuer) :
 * un GPS qui annonce vingt metres mettrait sinon toute la maison en fuite. */
const MINE_PREC_ALERTE = 1;
/* IL FAUT S'ETRE APPROCHE, et c'est la vraie protection. La distance ABSOLUE entre deux
 * telephones est inexploitable en interieur : le GPS place volontiers a « un metre »
 * quelqu'un qui est a l'autre bout de la piece, et la mine sautait sur lui sans qu'il
 * ait bouge. L'ECART de distance, lui, est fiable — le biais du GPS est lent et commun
 * aux deux mesures, donc il s'annule. On retient pour chaque joueur la distance la plus
 * grande qu'on lui ait vue depuis que la mine existe, et on exige qu'il en ait perdu au
 * moins deux metres : qui n'a jamais ete loin ne s'est jamais approche. */
/* MESURE DU 30 DECEMBRE : immobile, un telephone oscille de pres de CINQ METRES d'une
 * mesure a l'autre (les deux dernieres decimales passent de 03 a 45, soit 42 unites de
 * 11 cm). Un seuil d'approche de deux metres etait donc DANS le bruit : une mine pouvait
 * sauter sur quelqu'un qui n'avait pas quitte sa chaise. On lisse d'abord, on exige
 * ensuite d'avoir franchi plus que ce qui reste de bruit. */
const MINE_APPROCHE = 5;

/* LA MEDIANE DES TROIS DERNIERES MESURES, et pas la derniere : le bruit du GPS saute
 * d'un point a l'autre, et une mediane ecarte le saut isole sans attendre, la ou une
 * moyenne le dilue et un filtre plus long retarderait tout de plusieurs secondes.
 * L'affichage, lui, montre la mesure BRUTE — c'est elle qu'on veut pouvoir juger. */
function medianePos(journal) {
  if (!journal || !journal.length) return null;
  const trois = journal.slice(-3);
  const med = (xs) => {
    const t = xs.slice().sort((a, b) => a - b);
    return t[(t.length - 1) >> 1];
  };
  return {
    lat: med(trois.map((o) => o.lat)),
    lon: med(trois.map((o) => o.lon)),
    prec: med(trois.map((o) => o.prec)),
  };
}

/* De combien ca bouge quand on ne bouge pas : l'ecart maximal entre les dernieres
 * mesures, en metres. C'est le chiffre qui dit si l'on peut se fier a une distance. */
function bruitDe(journal) {
  if (!journal || journal.length < 2) return null;
  const trois = journal.slice(-4);
  let pire = 0;
  for (let i = 0; i < trois.length; i++) {
    for (let k = i + 1; k < trois.length; k++) {
      pire = Math.max(pire, metresEntre(trois[i], trois[k]));
    }
  }
  return Math.round(pire * 10) / 10;
}

const VIES = 3;            /* trois touches et on repart */
const RENAISSANCE = 7000;  /* ms d'attente avant de revenir, et d'invulnerabilite */
const DUREE = 6 * 60 * 1000;

/* ===================================================== LES ARMES SONT ICI, PAS LA-BAS ===
 * Degats, chargeur, cadence et recharge vivent dans le SALON. Un telephone qui
 * annoncerait « je tire au sniper » toutes les cent millisecondes ne serait pas cru : le
 * client dit seulement sur QUI il tire, l'arbitre fait le reste. C'est la meme regle que
 * pour les touches, et c'est la seule qui tienne quand le code est entre toutes les
 * mains.
 *
 * Trois armes, et trois facons de jouer : une qui pardonne, une qui arrose, une qui ne
 * laisse pas de seconde chance. Les chiffres sont volontairement tranches — deux armes
 * qui se ressemblent n'en font qu'une.
 */
const ARMES = {
  pistolet: { nom: 'PISTOLET', chargeur: 12, cadence: 340, recharge: 1600, degats: 1 },
  fusil: { nom: 'FUSIL', chargeur: 30, cadence: 110, recharge: 2600, degats: 1 },
  sniper: { nom: 'SNIPER', chargeur: 5, cadence: 1300, recharge: 3200, degats: 3 },
};
const ARME_PAR_DEFAUT = 'pistolet';
const armeDe = (j) => ARMES[j && j.arme] || ARMES[ARME_PAR_DEFAUT];
/* Gardes pour le reste du code : l'arme par defaut fait foi. */
const CHARGEUR = ARMES[ARME_PAR_DEFAUT].chargeur;
const RECHARGE = ARMES[ARME_PAR_DEFAUT].recharge;

const P = {
  phase: 'salon',          /* salon | partie | fin */
  joueurs: new Map(),      /* id -> joueur */
  debut: 0,
  fin: 0,
  flux: new Set(),
  aPousser: false,        /* une position vient d'arriver : a diffuser au prochain battement */
  mines: [],              /* { de, lat, lon, amorceeA } — au plus une dormante par joueur */
  visagesRev: 0,          /* change des qu'une tete est posee ou apprise : les telephones relisent */
  journal: [],             /* les dernieres touches, pour l'ecran de tout le monde */
};

/* ============================================ LA MEMOIRE DES VISAGES, PAR PRENOM ===
 * Les prises vivaient dans l'objet joueur — et un joueur disparait : quarante-cinq
 * secondes sans flux (telephone verrouille, app fermee) et il etait oublie, donc le meme
 * prenom repassait par le scan. « Si on reutilise un pseudo ca bug, ca ne devrait pas
 * redemander la tete » : c'est exactement ca.
 *
 * Le PRENOM est ce qui designe la personne dans ce jeu (c'est deja lui qui decide si les
 * prises sont jetees quand le telephone change de main). La memoire est donc tenue par
 * prenom, elle survit au depart du joueur ET au redemarrage du service — qui arrive a
 * chaque modification du code.
 */
const MEMOIRE = new Map();          /* prenom en minuscules -> { couleur } */
const MEM_MAX = 12;                 /* une famille, pas un annuaire */
const cle = (nom) => String(nom || '').trim().toLowerCase();

/* UNE COULEUR NE SE GARDE PAS D'UN JOUR A L'AUTRE (24 decembre 2026). Tant que
 * l'identite tenait a un visage, retrouver un prenom suffisait. Depuis qu'elle tient au
 * VETEMENT, une couleur gardee est un piege : on se change, et le salon continuerait de
 * designer quelqu'un par un t-shirt qu'il ne porte plus. **On redemande la photo.**
 *
 * Une seule exception, et elle est etroite : LE MEME APPAREIL qui revient dans les
 * minutes qui suivent. C'est le telephone qu'on verrouille, l'onglet qu'on recharge, la
 * connexion qui saute en pleine partie — et la, ressortir faire une photo serait absurde.
 */
const MEM_FRAIS = 10 * 60 * 1000;

/* Une couleur qui a passe sa fraicheur ne servira plus JAMAIS (seul le meme appareil,
 * revenu vite, la reclame) : la garder ne fait qu'evincer celles qui comptent. Douze
 * essais de pseudo un soir de mise au point suffisaient a remplir la memoire. */
function purgeMemoire() {
  /* `Date.now()` et pas `maintenant()` : cette fonction est appelee au CHARGEMENT du
     fichier, avant que la const `maintenant` existe — l'erreur partait alors dans le
     `catch` du bloc de lecture, qui est large, et la purge ne se faisait jamais sans
     que rien ne le dise. */
  const t = Date.now();
  let vire = 0;
  for (const [k, v] of MEMOIRE) if (t - (v.quand || 0) > MEM_FRAIS) { MEMOIRE.delete(k); vire++; }
  if (vire) rangeMemoire();      /* sinon le fichier garde des noms que plus rien ne lit */
}

function memoriseVisage(j) {
  purgeMemoire();
  if (!j || !j.nom || !j.couleur) return;
  MEMOIRE.delete(cle(j.nom));       /* re-poser la cle la remet en fin : les plus vieux sortent */
  MEMOIRE.set(cle(j.nom), { couleur: j.couleur, id: j.id, quand: maintenant() });
  while (MEMOIRE.size > MEM_MAX) MEMOIRE.delete(MEMOIRE.keys().next().value);
  rangeMemoire();
}

function retrouveVisage(j, nom, id) {
  const m = MEMOIRE.get(cle(nom));
  if (!m || !m.couleur) return false;
  if (m.id !== id) return false;                              /* un autre telephone : il se montre */
  if (maintenant() - (m.quand || 0) > MEM_FRAIS) return false; /* trop vieux : il s'est change */
  j.couleur = m.couleur;
  return true;
}

/* Sur le disque, a cote du secret : un redemarrage du service ne doit pas renvoyer toute
 * la famille devant la camera. L'ecriture est groupee — elle arrive a chaque prise, et
 * une partie en pose plusieurs par minute. */
let rangementPrevu = null;
function rangeMemoire() {
  if (rangementPrevu) return;
  rangementPrevu = setTimeout(() => {
    rangementPrevu = null;
    try {
      const t = {};
      for (const [k, v] of MEMOIRE) t[k] = v;
      fs.writeFileSync(ETAT_FICHIER, JSON.stringify({ secret: SECRET, depuis: DEPUIS, visages: t }));
    } catch (e) { process.stderr.write(`light wars : memoire non gardee (${e.message})\n`); }
  }, 1500);
}

let DEPUIS = new Date().toISOString();
try {
  const d = JSON.parse(fs.readFileSync(ETAT_FICHIER, 'utf8'));
  DEPUIS = d.depuis || DEPUIS;
  for (const k of Object.keys(d.visages || {})) MEMOIRE.set(k, d.visages[k]);
  purgeMemoire();          /* ce qui a dormi la nuit ne sert plus a rien */
} catch { /* premier demarrage */ }

const maintenant = () => Date.now();
const equipeDe = (j) => (j && j.equipe) || 'rouge';

/* Ce que CHAQUE telephone recoit. Les signatures de couleur n'en font pas partie : seul
 * celui qui tire en a besoin, il les demande une fois en entrant en partie
 * (`api/visages`). */
/* LA COULEUR ENREGISTREE, EN UN POINT. Le salon est le seul endroit ou l'on peut voir
 * ce que chacun a reellement enregistre — et c'est la qu'un scan rate se repere : une
 * pastille grise quand on porte un pull rouge veut dire qu'on a photographie le mur.
 * On rend la case dominante de l'histogramme, retraduite en couleur affichable. */
function teinteDe(couleur) {
  /* LE DECOUPAGE EST CELUI DE LA PAGE, et il a change : 12 teintes x 2 saturations x 3
   * clartes, puis 3 gris. Le salon n'en fabrique qu'une pastille, mais s'il reste sur
   * l'ancien compte il n'en fabrique plus AUCUNE — et le vestiaire perd le seul endroit
   * ou l'on verifie son propre scan. */
  const TEINTES = 12, SATS = 2, CLARTES = 3, GRIS = 3;
  const CHROMA = TEINTES * SATS * CLARTES;
  if (!Array.isArray(couleur) || couleur.length !== CHROMA + GRIS) return null;
  let haut = 0, iHaut = 0;
  for (let i = 0; i < couleur.length; i++) if (couleur[i] > haut) { haut = couleur[i]; iHaut = i; }
  if (iHaut >= CHROMA) {
    const v = [40, 130, 225][iHaut - CHROMA];
    return `rgb(${v},${v},${v})`;
  }
  const clair = iHaut % CLARTES;
  const j = Math.floor(iHaut / CLARTES);
  const t = Math.floor(j / SATS) / TEINTES;
  const sat = (j % SATS) ? 0.85 : 0.45;
  const l = [0.3, 0.52, 0.74][clair], amp = sat * Math.min(l, 1 - l);
  const k = (n) => {
    const a = (n + t * 12) % 12;
    const v = l - amp * Math.max(-1, Math.min(a - 3, 9 - a, 1));
    return Math.max(0, Math.min(255, Math.round(255 * v)));
  };
  return `rgb(${k(0)},${k(8)},${k(4)})`;
}

function vue() {
  const maintenantVue = maintenant();
  const joueurs = [...P.joueurs.values()].map((j) => ({
    id: j.id, nom: j.nom, equipe: j.equipe, vies: j.vies, vivant: j.vivant,
    touches: j.touches, recu: j.recu, pret: !!j.couleur,
    munitions: j.munitions, renaitA: j.renaitA || 0, rechargeA: j.rechargeA || 0, vu: j.vu,
    arme: j.arme || ARME_PAR_DEFAUT, absent: !!j.partiA, teinte: teinteDe(j.couleur),
    ou: j.ou || null,
    /* la position de TRAVAIL (mediane des trois dernieres) : c'est elle qui sert a
       toutes les distances, donc c'est elle qu'il faut pouvoir lire a cote de la brute */
    lisse: j.ouLisse ? { lat: j.ouLisse.lat, lon: j.ouLisse.lon } : null,
    bruit: j.bruit === undefined ? null : j.bruit,
    danger: dangerDe(j, maintenantVue),
    mine: P.mines.some((m) => m.de === j.id && !m.amorceeA),
    mines: minesPour(j),
  }));
  /* LE SCORE SE COMPTE SUR LES TOUCHES DONNEES, pas sur les touches recues. L'ancien
   * calcul attribuait a « l'autre equipe » ce qu'un joueur avait encaisse : avec deux
   * camps ca tombait juste par hasard, avec trois ca attribue les points au mauvais. */
  const score = {};
  for (const e of EQUIPES) score[e] = 0;
  for (const j of joueurs) score[j.equipe] = (score[j.equipe] || 0) + j.touches;
  return {
    phase: P.phase, joueurs, score, journal: P.journal.slice(-6),
    reste: P.phase === 'partie' ? Math.max(0, P.fin - maintenant()) : 0,
    vies: VIES, chargeur: CHARGEUR, recharge: RECHARGE, maintenant: maintenant(), armes: ARMES,
    equipes: EQUIPES,
    visagesRev: P.visagesRev,
  };
}

function pousse() {
  const m = `data: ${JSON.stringify(vue())}\n\n`;
  for (const res of P.flux) { try { res.write(m); } catch { P.flux.delete(res); } }
}

/* ====================================== QUI EST PARTI, ET DEPUIS COMBIEN DE TEMPS ===
 * Un joueur qui ferme l'onglet restait dans les equipes trois quarts de minute : il
 * comptait dans l'effectif, il restait une cible, et le salon paraissait plein. Le
 * depart se VOIT pourtant tout de suite — c'est le flux qui se coupe. On compte donc les
 * flux ouverts par joueur, et son absence commence a la seconde ou le dernier se ferme.
 *
 * Il faut quand meme un DELAI DE GRACE, et deux delais plutot qu'un : recharger la page
 * ferme et rouvre le flux (on ne va pas effacer quelqu'un qui rafraichit), et un trou de
 * reseau en pleine partie ne doit pas faire disparaitre un joueur de l'ecran des autres.
 * Dans le salon on nettoie vite, en partie on patiente.
 */
const GRACE_SALON = 9000;
const GRACE_PARTIE = 25000;

function oublieLesAbsents() {
  const t = maintenant();
  const grace = P.phase === 'partie' ? GRACE_PARTIE : GRACE_SALON;
  let bouge = false;
  for (const [id, j] of P.joueurs) {
    const parti = j.partiA && t - j.partiA > grace;
    /* La vieille regle reste en filet : un joueur dont on n'a plus de nouvelles du tout
       (flux jamais ouvert, client exotique) finit par sortir lui aussi. */
    const muet = j.vu < t - 60000;
    if (parti || muet) {
      memoriseVisage(j);
      P.joueurs.delete(id);
      /* UN DEPART CHANGE LA LISTE DES COULEURS, et les telephones doivent la relire.
       * Sans ca, un joueur parti restait un CANDIDAT chez les autres : Antoine, qui
       * avait essaye plusieurs pseudos, se retrouvait present cinq fois avec le meme
       * t-shirt — ses doubles se volaient l'identification et plus personne ne pouvait
       * le toucher, alors que lui touchait tout le monde. */
      if (j.couleur) P.visagesRev++;
      bouge = true;
    }
  }
  return bouge;
}

const enRad = (d) => (d * Math.PI) / 180;

function metresEntre(a, b) {
  const R = 6371000;
  const dLat = enRad(b.lat - a.lat), dLon = enRad(b.lon - a.lon);
  const x = Math.sin(dLat / 2) ** 2
    + Math.cos(enRad(a.lat)) * Math.cos(enRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

/* CE QUE CHACUN VOIT DES MINES : sa distance a chacune, et ce qui l'empeche d'y sauter.
 * Les COORDONNEES ne sortent pas du salon — les envoyer donnerait la carte des pieges
 * adverses — mais la distance, elle, ne dit rien de plus que « tu chauffes », et c'est
 * tout ce qu'il faut pour comprendre pourquoi une mine ne part pas.
 * `pourquoi` nomme le premier obstacle rencontre, dans l'ordre ou le declencheur les
 * verifie : c'est ce qu'on lit dans le debogueur quand rien n'explose. */
function minesPour(j) {
  return P.mines.map((m) => {
    const poseur = P.joueurs.get(m.de);
    const d = j.ou ? metresEntre(posDe(j), m) : null;
    let pourquoi = 'prête';
    if (!j.ou) pourquoi = 'tu n\'as pas de position';
    else if (poseur && (j.id === poseur.id || j.equipe === poseur.equipe)) pourquoi = 'ton camp';
    else if ((j.ou.prec || 100) > MINE_PREC_MAX) pourquoi = 'ton GPS est perdu';
    else if (d - Math.min(j.ou.prec || 100, MINE_PREC_ALERTE) > MINE_RAYON) pourquoi = 'trop loin';
    else if (((m.loin || {})[j.id] || d) - d < MINE_APPROCHE) pourquoi = 'tu ne t\'es pas approché';
    return {
      de: poseur ? poseur.nom : '?',
      camp: poseur ? poseur.equipe : null,
      amorcee: !!m.amorceeA,
      d: d === null ? null : Math.round(d * 10) / 10,
      /* le plus loin qu'on ait ete vu : c'est lui qui dit si l'on s'est approche */
      loin: (m.loin || {})[j.id] === undefined ? null : Math.round((m.loin || {})[j.id] * 10) / 10,
      pourquoi,
    };
  });
}

/* Le sursis de chacun : le plus court delai parmi les mines amorcees dont on ne peut
 * PAS exclure qu'on soit dedans. C'est l'alerte, donc on prend large (on retranche la
 * marge du GPS) : etre prevenu pour rien ne coute qu'une course. */
/* `posDe` : la position de TRAVAIL d'un joueur. Un seul endroit decide, sinon la moitie
 * du code mesure sur la brute et l'autre sur la lissee. */
const posDe = (j) => (j && (j.ouLisse || j.ou)) || null;

function dangerDe(j, t) {
  if (!j.ou || !j.vivant) return 0;
  let reste = 0;
  for (const m of P.mines) {
    if (!m.amorceeA) continue;
    const poseur = P.joueurs.get(m.de);
    if (poseur && (j.id === poseur.id || j.equipe === poseur.equipe)) continue;  /* son camp ne risque rien */
    /* On previent large, mais pas au point d'alerter la maison entiere : la marge prise
     * en compte est plafonnee, sinon un GPS qui annonce vingt metres mettrait tout le
     * monde en fuite a chaque mine. */
    const d = metresEntre(posDe(j), m) - Math.min(j.ou.prec || 100, MINE_PREC_ALERTE);
    if (d > MINE_RAYON) continue;
    const r = Math.max(0, m.amorceeA + MINE_DELAI - t);
    if (!reste || r < reste) reste = r;
  }
  return reste;
}

/* L'explosion, elle, ne prete aucune marge a personne : on meurt sur la meilleure
 * estimation, sinon une imprecision de dix metres tuerait toute la piece. */
function explosions() {
  const t = maintenant();
  const parties = P.mines.filter((m) => m.amorceeA && t >= m.amorceeA + MINE_DELAI);
  if (!parties.length) return false;
  P.mines = P.mines.filter((m) => !parties.includes(m));
  for (const m of parties) {
    const poseur = P.joueurs.get(m.de);
    for (const j of P.joueurs.values()) {
      if (!j.vivant || !j.ou) continue;
      /* SON CAMP NE LA PREND PAS, LUI NON PLUS. La mine tuait son poseur des qu'il en
       * posait une seconde sans s'eloigner — « elles se declenchent sur le poseur
       * direct » — ce qui rendait l'arme inutilisable. Un piege ne doit pas etre
       * dangereux pour celui qui le tend. */
      if (poseur && (j.id === poseur.id || j.equipe === poseur.equipe)) continue;
      /* 1. Etre dessus selon la meilleure estimation — sans preter de marge, sinon dix
       *    metres d'incertitude tueraient la piece entiere. */
      if (metresEntre(posDe(j), m) > MINE_RAYON) continue;
      /* 2. Que le telephone sache seulement ou il est. */
      if ((j.ou.prec || 100) > MINE_PREC_MAX) continue;
      /* 3. S'ETRE APPROCHE — la meme exigence qu'au declenchement, et pour la meme
       *    raison : sans elle, celui que le GPS place « a un metre » sans qu'il ait
       *    quitte son fauteuil saute avec les autres. C'est ce qu'Antoine a vu, d'un
       *    bout a l'autre de la piece. */
      const vuLoin = (m.loin || {})[j.id];
      if (vuLoin === undefined || vuLoin - metresEntre(posDe(j), m) < MINE_APPROCHE) continue;
      /* 4. N'avoir pas BOUGE depuis l'alerte — c'est ce qu'on annonce aux joueurs, et
       *    c'est la mesure la plus fiable dont on dispose : le deplacement d'un meme
       *    telephone, dont le biais s'annule. */
      if (j.ouAlerte && metresEntre(posDe(j), j.ouAlerte) > MINE_FUITE) continue;
      j.vies = 0;
      j.vivant = false;
      j.renaitA = t + RENAISSANCE;
      j.recu++;
      if (poseur) poseur.touches++;
      P.journal.push({
        t, equipe: poseur ? poseur.equipe : null,
        texte: `${j.nom} saute sur la mine${poseur ? ' de ' + poseur.nom : ''}`,
      });
    }
  }
  return true;
}

function finDePartie(raison) {
  P.phase = 'fin';
  P.journal.push({ t: maintenant(), texte: raison });
  pousse();
}

function tic() {
  let bouge = oublieLesAbsents();
  if (P.phase === 'partie') {
    const t = maintenant();
    for (const j of P.joueurs.values()) {
      if (!j.vivant && j.renaitA && t >= j.renaitA) {
        /* On renait avec l'arme qu'on a choisie pendant qu'on etait a terre. */
        j.vivant = true; j.vies = VIES; j.munitions = armeDe(j).chargeur; j.renaitA = 0; bouge = true;
      }
      if (j.rechargeA && t >= j.rechargeA) { j.munitions = armeDe(j).chargeur; j.rechargeA = 0; bouge = true; }
    }
    if (t >= P.fin) { finDePartie('temps ecoule'); return; }
  }
  if (bouge) pousse();
}
setInterval(tic, 1000);

/* LES MINES BATTENT PLUS VITE QUE LE RESTE. Un sursis de trois secondes verifie une fois
 * par seconde, c'est jusqu'a une seconde d'erreur sur l'explosion — un tiers du delai.
 * Ce battement-ci ne pousse que s'il se passe quelque chose. */
/* UNE MINE EST UN PIEGE : elle s'amorce quand un ADVERSAIRE s'en approche. La premiere
 * version n'explosait que si le poseur en posait une seconde — ce qui en faisait une
 * grenade a retardement, pas une mine. Son poseur et ses coequipiers passent dessus sans
 * la declencher, et ne la prennent pas : poser un piege ne doit pas etre dangereux pour
 * son camp, sinon personne n'en pose. */
function amorcePar(t) {
  let bouge = false;
  for (const m of P.mines) {
    const poseur = P.joueurs.get(m.de);
    for (const j of P.joueurs.values()) {
      if (!j.vivant || !j.ou || j.id === m.de) continue;
      if (poseur && j.equipe === poseur.equipe) continue;      /* son camp passe */
      if ((j.ou.prec || 100) > MINE_PREC_MAX) continue;
      const d = metresEntre(posDe(j), m);
      /* On retient le plus LOIN qu'on l'ait vu : c'est le point de depart de son
       * approche, et il se met a jour meme apres l'amorcage (il sert au diagnostic). */
      m.loin = m.loin || {};
      if (!(m.loin[j.id] >= d)) m.loin[j.id] = d;
      if (m.amorceeA) continue;
      if (d - Math.min(j.ou.prec || 100, MINE_PREC_ALERTE) > MINE_RAYON) continue;
      /* ET S'ETRE APPROCHE : sans ca, un GPS d'interieur qui place tout le monde au
       * meme point fait sauter la mine sur quelqu'un qui n'a pas quitte son fauteuil. */
      if (m.loin[j.id] - d < MINE_APPROCHE) continue;
      m.amorceeA = t;
      bouge = true;
      break;
    }
  }
  return bouge;
}

setInterval(() => {
  if (P.phase !== 'partie') {
    /* meme au salon, une position fraiche doit arriver aux ecrans : c'est la qu'on
       verifie son GPS avant de lancer */
    if (P.aPousser) { P.aPousser = false; pousse(); }
    return;
  }
  const t = maintenant();
  if (amorcePar(t)) pousse();
  /* On retient OU CHACUN ETAIT quand il a ete prevenu : c'est le point de depart de sa
   * fuite, et donc la seule facon de savoir s'il a bouge. */
  for (const j of P.joueurs.values()) {
    const d = dangerDe(j, t);
    if (d > 0 && !j.ouAlerte && posDe(j)) j.ouAlerte = { lat: posDe(j).lat, lon: posDe(j).lon };
    if (!d && !P.mines.some((m) => m.amorceeA)) j.ouAlerte = null;
  }
  if (explosions()) pousse();
  else if (P.mines.some((m) => m.amorceeA) || P.aPousser) pousse();
  P.aPousser = false;
}, 250);

function lanceLaPartie() {
  P.debut = maintenant();
  P.fin = P.debut + DUREE;
  P.phase = 'partie';
  P.journal = [];
  P.mines = [];
  for (const j of P.joueurs.values()) {
    j.vies = VIES; j.vivant = true; j.touches = 0; j.recu = 0;
    j.arme = j.arme || ARME_PAR_DEFAUT;
    j.munitions = armeDe(j).chargeur; j.renaitA = 0; j.rechargeA = 0; j.dernierTir = 0;
  }
  pousse();
}

/* L'ARBITRAGE D'UN TIR. Le telephone dit qui il a reconnu ; ici on verifie que ce nom
 * designe un adversaire vivant, que le tireur a une balle et le droit de tirer. */
function arbitre(tireur, cibleId) {
  if (P.phase !== 'partie') return { ko: 'la partie n\'a pas commence' };
  if (!tireur.vivant) return { ko: 'tu attends de renaitre' };
  const t = maintenant();
  const A = armeDe(tireur);
  if (t - tireur.dernierTir < A.cadence) return { ko: 'cadence' };
  if (tireur.rechargeA) return { ko: 'tu recharges' };
  if (tireur.munitions <= 0) { tireur.rechargeA = t + A.recharge; return { ko: 'chargeur vide' }; }
  tireur.dernierTir = t;
  tireur.munitions--;
  if (tireur.munitions === 0) tireur.rechargeA = t + A.recharge;

  const cible = cibleId ? P.joueurs.get(cibleId) : null;
  if (!cible) return { tir: true, touche: false };
  if (cible.equipe === tireur.equipe) return { tir: true, touche: false, ami: cible.nom };
  if (!cible.vivant) return { tir: true, touche: false };

  cible.vies -= A.degats;
  cible.recu++;
  tireur.touches++;
  const mort = cible.vies <= 0;
  if (mort) { cible.vivant = false; cible.renaitA = t + RENAISSANCE; }
  P.journal.push({ t, texte: `${tireur.nom} touche ${cible.nom}${mort ? ' — elimine' : ''}`, equipe: tireur.equipe });
  pousse();
  return { tir: true, touche: true, cible: cible.nom, mort };
}

function refus(res, code, texte) {
  res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(texte + '\n');
}

/** Un seul endroit decide quel fichier du disque une adresse designe, et il ne sort
 *  jamais de RACINE : un `..` glisse dans l'URL lirait le depot entier. */
function fichierDe(rel) {
  const propre = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  const abs = path.join(RACINE, propre);
  if (!abs.startsWith(RACINE)) return '';
  return abs;
}

function sert(res, abs, remplace) {
  let st;
  try { st = fs.statSync(abs); } catch { return refus(res, 404, 'inconnu'); }
  if (!st.isFile()) return refus(res, 404, 'inconnu');
  const [type, cache] = TYPES[path.extname(abs).toLowerCase()] || ['application/octet-stream', 'no-store'];
  /* LE SECRET EST POSE DANS LE HTML, PAS EN JAVASCRIPT. La page corrigeait l'adresse de
   * son manifeste au chargement ; iOS, lui, lit le document TEL QU'IL ARRIVE pour
   * decider quoi installer. Il recevait donc un manifeste sans secret, en deduisait une
   * adresse de depart qui ne mene a aucune partie, et l'app posee sur l'ecran d'accueil
   * s'ouvrait sur « ouvre d'abord le lien ». On reecrit donc a la source. */
  if (remplace) {
    let t;
    try { t = fs.readFileSync(abs, 'utf8'); } catch { return refus(res, 404, 'inconnu'); }
    for (const [de, vers] of remplace) t = t.split(de).join(vers);
    const corps = Buffer.from(t, 'utf8');
    res.writeHead(200, { 'content-type': type, 'cache-control': cache, 'content-length': corps.length });
    return res.end(corps);
  }
  res.writeHead(200, { 'content-type': type, 'cache-control': cache, 'content-length': st.size });
  return fs.createReadStream(abs).pipe(res);
}

function json(res, code, obj) {
  const corps = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(corps);
}

function corps(req, max = 400000) {
  return new Promise((ok, non) => {
    let n = 0; const bouts = [];
    req.on('data', (b) => { n += b.length; if (n > max) { non(new Error('trop gros')); req.destroy(); } else bouts.push(b); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(bouts).toString('utf8') || '{}')); } catch (e) { non(e); } });
    req.on('error', non);
  });
}

async function api(req, res, route, u) {
  /* Le secret voyage dans le corps ou la query ; sans lui, rien. */
  const d = req.method === 'POST' ? await corps(req).catch(() => null) : {};
  if (!d) return json(res, 400, { ko: 'corps illisible' });
  const secret = d.secret || u.searchParams.get('s') || '';
  if (secret !== SECRET) return json(res, 403, { ko: 'lien invalide' });
  const joueur = d.id ? P.joueurs.get(d.id) : (u.searchParams.get('j') ? P.joueurs.get(u.searchParams.get('j')) : null);
  if (joueur) joueur.vu = maintenant();

  if (route === 'flux') {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      connection: 'keep-alive',
    });
    res.write(`data: ${JSON.stringify(vue())}\n\n`);
    P.flux.add(res);
    if (joueur) {
      joueur.ouverts = (joueur.ouverts || 0) + 1;
      if (joueur.partiA) { joueur.partiA = 0; pousse(); }   /* il etait annonce parti : il revient */
    }
    /* LE FLUX OUVERT EST LA PREUVE DE PRESENCE. Sans ca il faudrait un ping a part, et
     * un joueur qui a ferme l'onglet resterait dans le salon — qu'on n'a aucun moyen de
     * nettoyer a la main depuis un telephone. */
    const bat = setInterval(() => {
      if (joueur) joueur.vu = maintenant();
      try { res.write(': bat\n\n'); } catch { /* ferme */ }
    }, 20000);
    req.on('close', () => {
      clearInterval(bat);
      P.flux.delete(res);
      if (!joueur) return;
      joueur.ouverts = Math.max(0, (joueur.ouverts || 1) - 1);
      /* PLUS AUCUN FLUX : il a ferme l'onglet, ou il recharge. On le marque parti tout
         de suite — les autres le voient grise — et `tic()` le retire apres le delai. */
      if (!joueur.ouverts) { joueur.partiA = maintenant(); pousse(); }
    });
    return undefined;
  }

  if (route === 'entre') {
    const nom = String(d.nom || '').trim().slice(0, 14);
    if (!nom) return json(res, 400, { ko: 'un prenom' });
    if (P.joueurs.size >= 8 && !d.id) return json(res, 400, { ko: 'salon plein' });
    /* L'IDENTIFIANT EST CELUI DE L'APPAREIL, pas une place dans le salon. On n'exigeait
     * de le connaitre que si le joueur y etait encore : apres une sortie (ou un
     * redemarrage du service), le meme telephone recevait un identifiant neuf et
     * perdait sa couleur. On accepte donc celui qu'il presente, des lors qu'il en a la
     * forme. Ce n'est pas un secret — c'est le lien de la partie qui protege l'acces. */
    const id = (typeof d.id === 'string' && /^[0-9a-f]{8}$/.test(d.id))
      ? d.id : crypto.randomUUID().slice(0, 8);
    const avant = P.joueurs.get(id);
    const j = avant || {
      id, couleur: null, vies: VIES, vivant: true, touches: 0, recu: 0,
      arme: ARME_PAR_DEFAUT, munitions: CHARGEUR, renaitA: 0, rechargeA: 0, dernierTir: 0,
    };
    /* UN AUTRE PRENOM, C'EST UNE AUTRE PERSONNE : le telephone passe de main en main, et
     * garder les prises du precedent reviendrait a tirer sur le nom d'avant. On range
     * donc les siennes sous SON prenom avant de les lacher — elles ne sont pas perdues,
     * elles sont juste a quelqu'un d'autre. */
    if (avant && avant.nom && avant.nom !== nom) {
      memoriseVisage(avant);
      j.couleur = null;
    }
    /* On ne retrouve sa couleur que si c'est le MEME appareil, revenu tout de suite :
     * telephone verrouille, onglet recharge, reseau coupe. Sinon on la redemande — un
     * vetement change, et c'est lui qui designe la personne. */
    if (!j.couleur) retrouveVisage(j, nom, id);
    j.nom = nom;
    j.equipe = EQUIPES.includes(d.equipe) ? d.equipe : EQUIPES[0];
    j.vu = maintenant();
    P.joueurs.set(id, j);
    P.visagesRev++;          /* la liste des porteurs de couleur a change */
    pousse();
    return json(res, 200, { id, pret: !!j.couleur, vue: vue() });
  }

  /* CE QUE LES TELEPHONES ONT REELLEMENT ENVOYE. Quand « les coordonnees ne changent
   * pas », il n'y a que trois possibilites — le telephone n'envoie rien, il envoie
   * toujours la meme chose, ou l'affichage ne se rafraichit pas — et aucune ne se
   * distingue depuis l'ecran. Ce journal les separe en une lecture. */
  if (route === 'journal-ou') {
    return json(res, 200, {
      joueurs: [...P.joueurs.values()].map((j) => ({
        nom: j.nom,
        recues: j.ouRecues || 0,
        dernieres: (j.ouJournal || []).map((o) => ({
          il_y_a: Math.round((maintenant() - o.t) / 100) / 10,
          lat: +o.lat.toFixed(6), lon: +o.lon.toFixed(6), prec: Math.round(o.prec),
        })),
      })),
    });
  }

  if (!joueur) return json(res, 403, { ko: 'entre d\'abord' });

  if (route === 'visage') {
    /* C'EST LE VETEMENT QUI IDENTIFIE, ET LUI SEUL (24 decembre 2026). On enregistrait
     * aussi trois prises de visage ; elles ont ete retirees pour une raison qu'aucun
     * reglage ne rattrapait : **chacun tient son telephone devant soi pour viser**, donc
     * le visage d'un adversaire est cache par son propre appareil la plupart du temps.
     * Un identifiant invisible n'est pas un identifiant. Reste la couleur du haut, qui
     * se voit de face, de dos et de trois quarts. */
    /* ON VALIDE AVANT D'ECRIRE. La premiere version assignait puis refusait : une
     * requete malformee effacait donc la couleur deja enregistree, et le joueur
     * redevenait « pas pret » sans que rien ne le dise. */
    const coul = Array.isArray(d.couleur) && d.couleur.length ? d.couleur : null;
    if (!coul) return json(res, 400, { ko: 'couleur invalide' });
    joueur.couleur = coul;
    memoriseVisage(joueur);
    P.visagesRev++;
    /* Deux pulls identiques, et deux joueurs deviennent interchangeables de dos. On ne
     * peut pas l'empecher — on le DIT, c'est au salon de voir deux signatures a la fois. */
    let sosie = null;
    if (joueur.couleur) {
      for (const autre of P.joueurs.values()) {
        if (autre.id === joueur.id || !autre.couleur) continue;
        let inter = 0;
        for (let i = 0; i < joueur.couleur.length; i++) inter += Math.min(joueur.couleur[i], autre.couleur[i]);
        if (inter > 0.8) sosie = autre.nom;
      }
    }
    pousse();
    return json(res, 200, { ok: true, sosie });
  }

  if (route === 'visages') {
    /* Ce que le tireur a besoin de savoir, et une seule fois : qui ressemble a quoi. */
    const gens = [...P.joueurs.values()].filter((j) => j.couleur).map((j) => ({
      id: j.id, nom: j.nom, equipe: j.equipe, couleur: j.couleur,
    }));
    return json(res, 200, { gens });
  }

  /* OU L'ON EST, ET VERS OU L'ON REGARDE. Le salon ne fait que redistribuer : c'est le
   * telephone qui tire qui s'en sert, pour ecarter les candidats qu'il ne peut PAS etre
   * en train de viser. Ces chiffres ne departagent jamais deux voisins — ils n'en ont
   * pas la precision — ils eliminent l'absurde : quelqu'un a l'autre bout du jardin.
   * `prec` (la marge annoncee par le telephone) voyage avec : sans elle, on ne saurait
   * pas quand se taire. */
  if (route === 'ou') {
    const n = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
    const lat = n(d.lat), lon = n(d.lon);
    if (lat === null || lon === null) return json(res, 400, { ko: 'position invalide' });
    joueur.ou = {
      lat, lon,
      prec: Math.max(1, Math.min(500, n(d.prec) || 100)),
      cap: n(d.cap),
      quand: maintenant(),
    };
    /* on garde les six dernieres, avec leur heure : c'est ce qui dit si le telephone
       repete la meme position ou s'il ne parle plus du tout */
    joueur.ouRecues = (joueur.ouRecues || 0) + 1;
    joueur.ouJournal = (joueur.ouJournal || []).concat([{ t: maintenant(), lat, lon, prec: joueur.ou.prec }]).slice(-6);
    /* ET ON LE DIT AUX AUTRES. Cette route enregistrait la position sans jamais la
     * DIFFUSER : les telephones recevaient bien leurs mesures au salon, le journal le
     * montrait — quinze positions, toutes differentes — mais aucun flux ne partait, donc
     * chaque ecran restait sur le dernier etat qu'autre chose avait declenche. « Les
     * coordonnees ne changent pas » etait exact, et le capteur n'y etait pour rien.
     * On marque, et le battement des mines diffuse : regrouper evite un envoi complet
     * par joueur et par mesure. */
    /* ON TRAVAILLE SUR LA MEDIANE, on affiche la brute. Toutes les distances — mines,
     * filtre de position, filtre d'angle — passent par `ouLisse`. */
    const lisse = medianePos(joueur.ouJournal);
    joueur.ouLisse = lisse ? Object.assign({}, joueur.ou, lisse) : joueur.ou;
    joueur.bruit = bruitDe(joueur.ouJournal);
    P.aPousser = true;
    return json(res, 200, { ok: true });
  }

  /* POSER. On ne garde qu'une mine dormante par joueur : poser la suivante amorce la
   * precedente, ce qui donne a la fois le piege et le declencheur. */
  if (route === 'mine') {
    if (P.phase !== 'partie' || !joueur.vivant) return json(res, 200, { ok: false, ignore: 'pas maintenant' });
    if (!joueur.ou) return json(res, 400, { ko: 'sans position, pas de mine' });
    const t = maintenant();
    let amorcee = false;
    for (const m of P.mines) {
      if (m.de === joueur.id && !m.amorceeA) { m.amorceeA = t; amorcee = true; }
    }
    const ou = posDe(joueur);
    P.mines.push({ de: joueur.id, lat: ou.lat, lon: ou.lon, amorceeA: 0 });
    pousse();
    return json(res, 200, { ok: true, amorcee });
  }

  if (route === 'tir') return json(res, 200, arbitre(joueur, String(d.cible || '')));

  /* ON NE CHANGE D'ARME QU'A TERRE (ou avant le depart) : pouvoir passer au sniper au
   * moment ou l'adversaire apparait reviendrait a n'avoir qu'une arme, la meilleure. Les
   * sept secondes de renaissance sont le prix du choix. */
  if (route === 'arme') {
    const quoi = String(d.arme || '');
    if (!ARMES[quoi]) return json(res, 400, { ko: 'arme inconnue' });
    if (P.phase === 'partie' && joueur.vivant) return json(res, 200, { ok: false, ignore: 'seulement a terre' });
    joueur.arme = quoi;
    joueur.munitions = ARMES[quoi].chargeur;
    joueur.rechargeA = 0;
    pousse();
    return json(res, 200, { ok: true, arme: quoi });
  }

  if (route === 'recharge') {
    const A = armeDe(joueur);
    if (!joueur.rechargeA && joueur.munitions < A.chargeur) joueur.rechargeA = maintenant() + A.recharge;
    pousse();
    return json(res, 200, { ok: true });
  }

  if (route === 'lance') { lanceLaPartie(); return json(res, 200, { ok: true }); }
  if (route === 'salon') { P.phase = 'salon'; pousse(); return json(res, 200, { ok: true }); }
  if (route === 'sors') {
    memoriseVisage(joueur);
    P.joueurs.delete(joueur.id);
    if (joueur.couleur) P.visagesRev++;
    pousse();
    return json(res, 200, { ok: true });
  }

  return json(res, 404, { ko: 'route' });
}

function demande(req, res) {
  const u = new URL(req.url, 'http://x');
  let p = u.pathname;
  if (p === '/' || p === BASE) p = BASE + '/';
  if (!p.startsWith(BASE + '/')) return refus(res, 404, 'inconnu');
  let rel = p.slice(BASE.length + 1);

  if (rel.startsWith('api/')) {
    return api(req, res, rel.slice(4), u).catch((e) => json(res, 500, { ko: e.message }));
  }
  /* Le lien de la partie : `/lw/<secret>` sert la page du jeu. Le secret n'est pas un
   * fichier — on le compare AVANT de chercher sur le disque, sinon il faudrait un
   * dossier par partie. */
  let sonSecret = false;
  if (rel.replace(/\/$/, '') === SECRET) { rel = 'jeu.html'; sonSecret = true; }
  /* `/lw/` SERT LE JEU, PAS UNE EXPLICATION. Il a d'abord rendu un 404, puis une page
     « ouvre d'abord le lien » : dans une app posee sur l'ecran d'accueil, qui atterrit
     la, ca se lit comme une panne. On sert donc le menu habituel. Sans secret, la page
     se rabat sur ce qu'elle sait faire seule — le solo — et renvoie au lien pour le
     reste. */
  if (!rel || rel === '/') rel = 'jeu.html';

  /* LE MANIFESTE EST FABRIQUE, PAS SERVI. Son `start_url` doit mener a la PARTIE
   * (`/lw/<secret>`) et non a `/lw/`, qui sert le banc d'essai : une app installee sur
   * un `start_url` fixe aurait ouvert le mauvais ecran a chaque fois. Le secret ne peut
   * donc pas etre ecrit dans un fichier statique — il est pose ici, et seulement si le
   * visiteur l'a deja (`?s=`). Sinon le manifeste existe mais ne mene nulle part. */
  if (rel.split('?')[0] === 'app.webmanifest') {
    /* PAS DE `start_url` SANS LE SECRET. Il valait `/lw/` par defaut — une adresse qui
     * ne mene nulle part — et une app posee sur l'ecran d'accueil s'ouvrait donc sur
     * « il faut le lien de la partie ». iOS ne garantit pas de relire le `href` qu'on
     * modifie en JavaScript : il faut que le defaut soit INOFFENSIF. Sans `start_url`,
     * le telephone garde l'adresse depuis laquelle on a installe, qui est la bonne. */
    const su = u.searchParams.get('s') === SECRET ? `${BASE}/${encodeURIComponent(SECRET)}` : null;
    res.writeHead(200, { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(JSON.stringify(Object.assign({
      name: 'Light Wars', short_name: 'Light Wars',
    }, su ? { start_url: su } : {}, {
      scope: `${BASE}/`,
      display: 'standalone', display_override: ['fullscreen', 'standalone'],
      orientation: 'portrait', background_color: '#06080c', theme_color: '#06080c',
      icons: [
        { src: 'icone-180.png', sizes: '180x180', type: 'image/png' },
        { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
      ],
    }), null, 2));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return refus(res, 405, 'methode');
  const abs = fichierDe(rel.replace(/^v\//, 'vendor/'));
  if (!abs) return refus(res, 400, 'chemin');
  sert(res, abs, sonSecret
    ? [['href="app.webmanifest"', `href="app.webmanifest?s=${encodeURIComponent(SECRET)}"`]]
    : null);
}

function ecoute() {
  if (CERT && CLE) {
    try {
      return { s: https.createServer({ cert: fs.readFileSync(CERT), key: fs.readFileSync(CLE) }, demande), schema: 'https' };
    } catch (e) {
      process.stderr.write(`light wars : certificat illisible (${e.message}) — on repart en clair\n`);
    }
  }
  return { s: http.createServer(demande), schema: 'http' };
}

const { s, schema } = ecoute();
s.listen(PORT, () => {
  const hote = HOTE || 'localhost';
  const port = (schema === 'https' && PORT === 443) ? '' : ':' + PORT;
  process.stdout.write(`light wars : ${schema}://${hote}${port}${BASE}/${SECRET}\n`);
});
