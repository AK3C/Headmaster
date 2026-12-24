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
const MEMOIRE = new Map();          /* prenom en minuscules -> { descripteurs, apprises, couleur } */
const MEM_MAX = 12;                 /* une famille, pas un annuaire */
const cle = (nom) => String(nom || '').trim().toLowerCase();

function memoriseVisage(j) {
  if (!j || !j.nom || !j.descripteurs || !j.descripteurs.length) return;
  MEMOIRE.delete(cle(j.nom));       /* re-poser la cle la remet en fin : les plus vieux sortent */
  MEMOIRE.set(cle(j.nom), {
    descripteurs: j.descripteurs, apprises: j.apprises || [], couleur: j.couleur || null,
  });
  while (MEMOIRE.size > MEM_MAX) MEMOIRE.delete(MEMOIRE.keys().next().value);
  rangeMemoire();
}

function retrouveVisage(j, nom) {
  const m = MEMOIRE.get(cle(nom));
  if (!m) return false;
  j.descripteurs = m.descripteurs;
  j.apprises = m.apprises || [];
  j.couleur = m.couleur || null;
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
} catch { /* premier demarrage */ }

const maintenant = () => Date.now();
const equipeDe = (j) => (j && j.equipe) || 'rouge';

/* Ce que CHAQUE telephone recoit. Les descripteurs de visage n'en font pas partie par
 * defaut : ils pesent 8 ko par tete, et seul le tireur en a besoin — il les recoit a
 * l'entree en partie (`visages`), une fois. */
function vue() {
  const joueurs = [...P.joueurs.values()].map((j) => ({
    id: j.id, nom: j.nom, equipe: j.equipe, vies: j.vies, vivant: j.vivant,
    touches: j.touches, recu: j.recu, pret: !!j.descripteurs.length,
    munitions: j.munitions, renaitA: j.renaitA || 0, rechargeA: j.rechargeA || 0, vu: j.vu,
    arme: j.arme || ARME_PAR_DEFAUT, absent: !!j.partiA,
  }));
  const score = { rouge: 0, bleu: 0 };
  for (const j of joueurs) score[j.equipe === 'bleu' ? 'rouge' : 'bleu'] += j.recu;
  return {
    phase: P.phase, joueurs, score, journal: P.journal.slice(-6),
    reste: P.phase === 'partie' ? Math.max(0, P.fin - maintenant()) : 0,
    vies: VIES, chargeur: CHARGEUR, recharge: RECHARGE, maintenant: maintenant(), armes: ARMES,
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
    if (parti || muet) { memoriseVisage(j); P.joueurs.delete(id); bouge = true; }
  }
  return bouge;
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

function lanceLaPartie() {
  P.debut = maintenant();
  P.fin = P.debut + DUREE;
  P.phase = 'partie';
  P.journal = [];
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

function sert(res, abs) {
  let st;
  try { st = fs.statSync(abs); } catch { return refus(res, 404, 'inconnu'); }
  if (!st.isFile()) return refus(res, 404, 'inconnu');
  const [type, cache] = TYPES[path.extname(abs).toLowerCase()] || ['application/octet-stream', 'no-store'];
  res.writeHead(200, { 'content-type': type, 'cache-control': cache, 'content-length': st.size });
  fs.createReadStream(abs).pipe(res);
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
    const id = d.id && P.joueurs.has(d.id) ? d.id : crypto.randomUUID().slice(0, 8);
    const avant = P.joueurs.get(id);
    const j = avant || {
      id, descripteurs: [], vies: VIES, vivant: true, touches: 0, recu: 0,
      arme: ARME_PAR_DEFAUT, munitions: CHARGEUR, renaitA: 0, rechargeA: 0, dernierTir: 0,
    };
    /* UN AUTRE PRENOM, C'EST UNE AUTRE PERSONNE : le telephone passe de main en main, et
     * garder les prises du precedent reviendrait a tirer sur le nom d'avant. On range
     * donc les siennes sous SON prenom avant de les lacher — elles ne sont pas perdues,
     * elles sont juste a quelqu'un d'autre. */
    if (avant && avant.nom && avant.nom !== nom) {
      memoriseVisage(avant);
      j.descripteurs = [];
      j.apprises = [];
      j.couleur = null;
    }
    /* Et on retrouve celles de CE prenom, s'il est deja passe par la : c'est ce qui
     * evite de rescanner apres un telephone verrouille, un onglet ferme ou un
     * redemarrage du service. */
    if (!j.descripteurs.length) retrouveVisage(j, nom);
    j.nom = nom;
    j.equipe = d.equipe === 'bleu' ? 'bleu' : 'rouge';
    j.vu = maintenant();
    P.joueurs.set(id, j);
    pousse();
    return json(res, 200, { id, pret: j.descripteurs.length > 0, vue: vue() });
  }

  if (!joueur) return json(res, 403, { ko: 'entre d\'abord' });

  if (route === 'visage') {
    /* TROIS PRISES, PAS UNE : de face, puis un peu de chaque cote. On garde les trois et
     * la ressemblance prend la MEILLEURE — un joueur de trois quarts ne se reconnait pas
     * sur un descripteur de face, et c'est tout le temps qu'on est de trois quarts. */
    const ds = Array.isArray(d.descripteurs) ? d.descripteurs : [d.descripteur];
    const propres = ds.filter((x) => Array.isArray(x) && x.length === 1024).slice(0, 4);
    if (!propres.length) return json(res, 400, { ko: 'descripteur invalide' });
    joueur.descripteurs = propres.map((x) => x.map((v) => Math.round(v * 10000) / 10000));
    /* LA COULEUR DU VETEMENT, prise en meme temps que le visage : c'est elle qui nomme
     * un joueur vu de DOS, la ou aucun visage n'est disponible. */
    joueur.couleur = Array.isArray(d.couleur) && d.couleur.length ? d.couleur : null;
    joueur.apprises = [];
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
    return json(res, 200, { ok: true, prises: joueur.descripteurs.length, sosie });
  }

  if (route === 'visages') {
    /* Ce que le tireur a besoin de savoir, et une seule fois : qui ressemble a quoi. */
    const gens = [...P.joueurs.values()].filter((j) => j.descripteurs.length).map((j) => ({
      id: j.id, nom: j.nom, equipe: j.equipe, couleur: j.couleur || null,
      descripteurs: j.descripteurs.concat(j.apprises || []),
    }));
    return json(res, 200, { gens });
  }

  /* APPRENDRE EN JOUANT. Les prises du scan sont faites de pres, avec la camera avant,
   * dans la lumiere de l'ecran d'entree ; en partie on voit la personne de loin, avec
   * l'autre camera, de trois quarts. L'ecart est mesure et il est gros : entre deux
   * photos differentes d'une meme personne, la ressemblance tombe a 0,45 — contre 0,96
   * pour un vetement. Alors quand le VETEMENT a nomme quelqu'un avec certitude et qu'on
   * voyait son visage, on garde ce visage-la : il vient des conditions du jeu.
   * Il faut que la couleur soit tres sure (c'est elle qui etiquette), sinon on
   * apprendrait a quelqu'un le visage de son voisin. */
  if (route === 'apprend') {
    const vise = P.joueurs.get(String(d.de || ''));
    const dd = d.descripteur;
    if (!vise || !Array.isArray(dd) || dd.length !== 1024) return json(res, 400, { ko: 'prise invalide' });
    if (!(d.sur > 0.75) || !(d.marge > 0.2)) return json(res, 200, { ok: false, ignore: 'pas assez sur' });
    vise.apprises = vise.apprises || [];
    vise.apprises.push(dd.map((v) => Math.round(v * 10000) / 10000));
    /* On garde les plus RECENTES : une partie avance, la lumiere change, et de vieilles
     * prises ne valent pas mieux que celles de la minute qui vient de passer. */
    if (vise.apprises.length > 4) vise.apprises.shift();
    memoriseVisage(vise);
    P.visagesRev++;
    return json(res, 200, { ok: true, apprises: vise.apprises.length });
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
  let rel = p.slice(BASE.length + 1) || 'essai.html';

  if (rel.startsWith('api/')) {
    return api(req, res, rel.slice(4), u).catch((e) => json(res, 500, { ko: e.message }));
  }
  /* Le lien de la partie : `/lw/<secret>` sert la page du jeu. Le secret n'est pas un
   * fichier — on le compare AVANT de chercher sur le disque, sinon il faudrait un
   * dossier par partie. */
  if (rel.replace(/\/$/, '') === SECRET) rel = 'jeu.html';

  /* LE MANIFESTE EST FABRIQUE, PAS SERVI. Son `start_url` doit mener a la PARTIE
   * (`/lw/<secret>`) et non a `/lw/`, qui sert le banc d'essai : une app installee sur
   * un `start_url` fixe aurait ouvert le mauvais ecran a chaque fois. Le secret ne peut
   * donc pas etre ecrit dans un fichier statique — il est pose ici, et seulement si le
   * visiteur l'a deja (`?s=`). Sinon le manifeste existe mais ne mene nulle part. */
  if (rel.split('?')[0] === 'app.webmanifest') {
    const su = u.searchParams.get('s') === SECRET ? `${BASE}/${encodeURIComponent(SECRET)}` : `${BASE}/`;
    res.writeHead(200, { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({
      name: 'Light Wars', short_name: 'Light Wars',
      start_url: su, scope: `${BASE}/`,
      display: 'standalone', display_override: ['fullscreen', 'standalone'],
      orientation: 'portrait', background_color: '#06080c', theme_color: '#06080c',
      icons: [
        { src: 'icone-180.png', sizes: '180x180', type: 'image/png' },
        { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
      ],
    }, null, 2));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return refus(res, 405, 'methode');
  const abs = fichierDe(rel.replace(/^v\//, 'vendor/'));
  if (!abs) return refus(res, 400, 'chemin');
  sert(res, abs);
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
