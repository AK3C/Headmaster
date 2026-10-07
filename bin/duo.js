#!/usr/bin/env node
'use strict';
/**
 * LE SALON — le seul programme de cette machine ouvert sur l'exterieur.
 *
 * Il sert a une chose et une seule : faire jouer une partie de donjon a deux, dont un
 * joueur qui n'a rien d'autre qu'un navigateur. Il ne sait ni lancer un agent, ni lire
 * un fichier hors de `public/jeu`, ni executer une commande. C'est volontaire et c'est
 * tout le raisonnement : le port 8787 porte l'app entiere et `/api/shell`, qui est un
 * terminal — on ne l'expose pas. Celui-ci ne porte qu'un jeu.
 *
 * L'ADRESSE NE CHANGE JAMAIS. Le chemin contient un secret tire une fois et garde dans
 * `~/.claude/phone_director/duo.json` : c'est le meme principe que le sujet ntfy, le
 * lien EST le mot de passe. On l'envoie une fois a l'ami, il le met en favori, et il
 * n'y a plus rien a renvoyer — ni code du jour, ni session, ni invitation.
 *
 * Hors partie, l'adresse repond quand meme : une page d'attente qui se reveille toute
 * seule quand une descente commence. Un ami qui ouvre le lien avant nous ne doit pas
 * tomber sur une erreur.
 *
 *   node bin/duo.js [--port 8790] [--http]
 */

const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const crypto = require('crypto');

const DUO = require('../lib/duo');

const RACINE = path.join(__dirname, '..');
const JEU = path.join(RACINE, 'public', 'jeu');
const ETAT = path.join(process.env.HOME, '.claude', 'phone_director');
const FICHIER = path.join(ETAT, 'duo.json');
/* LA PROGRESSION — ET C'EST LA MEME QUE CELLE DE L'ARCADE.
 *
 * `donjon-sauve.json`, pas `duo-sauve.json` : les deux jeux sont LE MEME jeu, et il n'y a
 * qu'une equipe. Une descente faite a deux avance le palier qu'on retrouve sur l'iPad, et
 * l'inverse. Avant le 29 septembre 2026 il y en avait deux qui ne se voyaient pas — le
 * `localStorage` du navigateur d'un cote, un fichier du VPS de l'autre — et l'on bouclait
 * un donjon a deux pour retrouver son equipe au niveau 5 dans l'arcade.
 *
 * Le fichier est la VERITE, et la page y accede par `GET/POST /api/dj/sauve` (dans
 * `server.js`). `duo.json`, lui, ne porte que le secret et le nom public du salon : on n'y
 * melange pas une equipe de quarante Pokemon. `PD_DUO_SAUVE` deplace la progression, ce
 * dont le banc se sert pour ne pas ecrire par-dessus la vraie partie. */
const SAUVE = process.env.PD_DUO_SAUVE || path.join(ETAT, 'donjon-sauve.json');

const args = process.argv.slice(2);
const PORT = +(val('--port') || process.env.PD_DUO_PORT || 8790);
/** L'app tourne en HTTPS avec un certificat auto-signe : on ne le verifie pas pour
 *  parler a 127.0.0.1, ou il n'y a ni reseau ni tiers a tromper. */
const LOCAL = process.env.PD_DUO_AMONT || 'https://127.0.0.1:8787';

function val(nom) {
  const i = args.indexOf(nom);
  return i >= 0 ? args[i + 1] : null;
}

/* ------------------------------------------------------------------ le secret ---- */

/**
 * Le secret vit sur le disque, pas dans le code : on le veut STABLE d'un redemarrage a
 * l'autre (sinon le lien change et la promesse tombe) et hors du depot, qui part sur
 * GitHub. Trois mots et quatre chiffres se lisent au telephone et se dictent — un
 * jeton hexadecimal de 32 signes ne se relit pas a voix haute.
 */
const MOTS = ['renard', 'braise', 'givre', 'orage', 'silex', 'menthe', 'cobalt', 'ambre',
  'bruyere', 'lichen', 'dune', 'ecume', 'granit', 'saule', 'zephyr', 'cendre'];

function secret() {
  try {
    const d = JSON.parse(fs.readFileSync(FICHIER, 'utf8'));
    if (d && typeof d.secret === 'string' && d.secret.length >= 8) return d.secret;
  } catch (e) {}
  const n = crypto.randomInt(1000, 9999);
  const a = MOTS[crypto.randomInt(0, MOTS.length)];
  let b = a;
  while (b === a) b = MOTS[crypto.randomInt(0, MOTS.length)];
  const s = `${n}-${a}-${b}`;
  ecris({ secret: s, depuis: new Date().toISOString() });
  return s;
}

/**
 * CE QUE L'APP DOIT SAVOIR DU SALON : son secret et son nom public. Elle lit ce fichier
 * pour composer le lien (`GET /api/duo`) — la cartouche « a deux » de l'arcade ouvre
 * exactement cette adresse-la. Le salon est le seul a connaitre les deux, il les ecrit
 * donc lui-meme plutot que de laisser l'app les deviner.
 */
function ecris(bouts) {
  let d = {};
  try { d = JSON.parse(fs.readFileSync(FICHIER, 'utf8')) || {}; } catch (e) {}
  Object.assign(d, bouts);
  try {
    fs.mkdirSync(ETAT, { recursive: true });
    fs.writeFileSync(FICHIER, JSON.stringify(d, null, 2));
  } catch (e) {}
}

const SECRET = process.env.PD_DUO_SECRET || secret();
const BASE = '/duo/' + SECRET;

/* ------------------------------------------------------------------- la partie --- */

/**
 * UNE partie a la fois, et c'est assez : ce salon existe pour qu'Antoine joue avec un
 * ami, pas pour heberger un service. Deux places, numerotees comme dans le jeu — 1 et
 * 2 —, et chacune est prise par le premier ecran qui la demande.
 */
const P = {
  ctx: null,          // le contexte des regles, charge une fois
  e: null,            // la partie en cours, ou null
  clients: new Set(), // les flux SSE ouverts
  /* LE DERNIER GESTE DE CHAQUE PLACE, et RIEN d'autre (precise le 5 octobre 2026). Ce
   * n'est pas « la derniere fois qu'on a eu des nouvelles » : ouvrir un flux ou le fermer
   * n'ecrit plus ici. Seuls les gestes le font — `/api/choix`, `/api/hub`, `/api/bulle`,
   * `/api/attaques` —, et c'est ce qui rend la mesure utilisable pour les TROIS places :
   *   — un siege qui a joue recemment est attendu, meme si son flux vient de tomber
   *     (c'est le delai de grace : une coupure de deux secondes ne rend pas son Pokemon
   *     a la machine) ;
   *   — un siege qui n'a JAMAIS joue n'est pas attendu, meme si son flux est ouvert. Et
   *     c'est le cas normal du troisieme joueur : il ouvre son lien et il s'installe.
   *     Tant que la connexion comptait comme une presence, il figeait le tour pour
   *     toujours — « entrer dans la guilde ne fonctionne pas en mode 3j ». */
  vus: { 1: 0, 2: 0, 3: 0 },
  monde: null,
  courrier: null,
  appris: new Set(),
  // LIVE PAR DEFAUT EN LIGNE. Le tour par tour strict donne a chacun le pouvoir
  // d'arreter le jeu de l'autre : une hesitation en face, et l'on regarde un donjon
  // immobile. Avec le battement, le monde avance pendant qu'on reflechit — c'est le
  // rythme des jeux dont celui-ci vient. Le bouton de la barre permet de revenir au
  // tour par tour quand on veut prendre son temps a deux.
  live: true,
  dernierTour: 0,     // l'instant du dernier tour resolu, pour en mesurer la duree
  // CE QUE LES DESCENTES LAISSENT : le palier, l'equipe et ses niveaux. Relue au
  // demarrage, reecrite par `djSolde` a chaque donjon boucle.
  sauve: DUO.sauveLit(SAUVE),
};

/** L'ABSENCE SE MESURE, elle ne se declare pas. Un joueur dont plus aucun flux n'est
 *  ouvert depuis dix secondes ne fait pas attendre l'autre : son heros repasse a la
 *  machine (`djPartenaire`), exactement comme en solo, et il reprend la main des qu'il
 *  revient. Sans ce delai, une partie s'arretait des qu'un ami fermait son couvercle. */
const ABSENT = 10000;

/**
 * BALAYER LES FLUX MORTS, AVANT DE COMPTER LES PLACES.
 *
 * Un siege n'est tenu que par quelqu'un qui est VRAIMENT la. `P.clients` se vide sur
 * `req.on('close')`, ce qui marche quand le navigateur ferme proprement — et pas quand
 * la connexion meurt en silence : telephone qui change de reseau, couvercle rabattu,
 * relais qui coupe. Le flux reste alors dans la liste jusqu'au battement suivant, VINGT
 * SECONDES plus tard, et pendant ces vingt secondes le salon repond a l'ami « quelqu'un
 * tient deja la deuxieme place » — en parlant de lui-meme, qui vient de recharger.
 *
 * On ecrit donc un octet avant de compter : une ligne de commentaire SSE, invisible du
 * client, qui echoue sur une socket morte et nous la fait retirer. C'est la seule facon
 * de savoir si quelqu'un est encore au bout, et ca ne coute que les octets qu'on ecrit
 * deja toutes les vingt secondes.
 */
function nettoie() {
  for (const c of [...P.clients]) {
    if (!c.res || c.res.destroyed || c.res.writableEnded) { P.clients.delete(c); continue; }
    try { c.res.write(': .\n\n'); } catch (e) { P.clients.delete(c); }
  }
}

/* IL Y A TROIS PLACES, TOUJOURS. La troisieme ne comptait que « lorsqu'elle etait
 * OUVERTE » (`e.trio`), et c'est ce mode-la qu'on a supprime le 5 octobre 2026 : un siege
 * que personne ne tient est dans `absents()`, donc il ne fait attendre personne — et s'il
 * n'y a pas encore de heros a cette place, `pretsSauf` repond pour lui. */
function quelles() {
  return [1, 2, 3];
}

/**
 * LA PLACE D'UN CORPS DE REQUETE. Trois places, et la troisieme ne demande plus qu'un mode
 * soit ouvert : elle est servie telle quelle, comme la deuxieme. C'est `refus()` qui dit a
 * l'ARRIVEE si le siege est libre ; ici on ne fait que borner un nombre venu du reseau.
 */
function place(v) {
  const n = Math.round(+v || 0);
  return (n === 2 || n === 3) ? n : 1;
}

/**
 * LE RENFORT S'ASSIED. Plus de ceremonie : on fabrique son Pokemon s'il n'y en a pas deja
 * un a la troisieme place, et c'est tout — pas de mode a declarer, pas de monde a mettre
 * en pause, pas de bulletin complet a diffuser. Appele a deux endroits, et il faut les
 * deux : quand la place 3 se connecte (partie en cours), et quand une partie NAIT alors
 * qu'elle est deja connectee — sinon quelqu'un qui attend sur son lien avant le depart ne
 * recevrait jamais de Pokemon.
 *
 * S'IL Y A DEJA UN TROISIEME MEMBRE, ON NE FAIT RIEN : `djTroisPose` le rend tel quel, et
 * le nouveau venu en prend les commandes du seul fait d'etre assis (`djTenuParIA` lit la
 * liste des connectes). C'est le cas du dormeur reveille dans le donjon.
 */
function troisSiBesoin() {
  if (!P.e) return false;
  if (![...P.clients].some((c) => c.j === 3)) return false;
  P.ctx.DJ = P.e;
  /* L'ESPECE DU RENFORT EST CELLE QU'ON A CHOISIE POUR LUI (troisieme vedette de l'ecran
   * de selection), et non plus Goinfrex impose. Elle arrive avec la partie et vit dans
   * `P.duo.trois` ; sa table d'apprentissage a ete tiree au meme moment, ce qui est la
   * condition pour qu'il naisse avec ses attaques — cette fonction est SYNCHRONE. */
  const trois = (P.duo && P.duo.trois) || P.ctx.DJ_TROIS;
  const deja = (P.e.acteurs || []).some((a) => a.k === 'joueur' && a.joueur === 3);
  if (deja) return false;
  P.ctx.djTroisPose(P.e, DUO.niveauDe(P.sauve, trois) || 0, trois);
  P.e.bat = Date.now();
  return true;
}

/**
 * QUI A LE DROIT D'ENTRER, ET POURQUOI PAS. C'est le coeur de la refonte du 1er octobre
 * 2026 : il n'y a plus qu'un lanceur et une partie, et ce sont les PLACES qui disent
 * comment on y joue — seul, a deux, a trois — selon qui se connecte.
 *
 *   — la place 1 est toujours ouverte : c'est elle qui tient l'equipe et lance ;
 *   — la place 2 remplace l'IA, et une seule personne peut la tenir ;
 *   — la place 3 n'existe QUE si un deuxieme joueur est la. A deux on est deux ; le
 *     troisieme vient en renfort d'une equipe, pas d'un joueur seul.
 *
 * ET LE REFUS S'EXPLIQUE. Un lien qui ouvre une page noire, ou pire qui donne SILENCIEUSEMENT
 * une autre place que celle demandee, est la pire des reponses : on croit jouer et l'on
 * double les commandes de quelqu'un d'autre. Rend `''` quand c'est bon, sinon la raison.
 */
function refus(n) {
  // ON BALAYE D'ABORD : un siege tenu par une socket morte n'est pas tenu.
  nettoie();
  if (n === 2) {
    const tenue = [...P.clients].some((c) => c.j === 2);
    if (tenue) return 'quelqu’un tient déjà la deuxième place.';
    return '';
  }
  if (n === 3) {
    /* UNE SEULE QUESTION, LA MEME QUE POUR LA DEUXIEME : le siege est-il libre ? Il y
     * avait une condition de plus — « la troisieme place n'ouvre que lorsqu'un deuxieme
     * joueur est la » —, et elle a disparu avec le mode le 5 octobre 2026. Elle etait
     * defendable (« le renfort vient d'une equipe, pas d'un joueur seul ») et elle coutait
     * une porte fermee a expliquer, un delai de presence a mesurer, et une page de refus a
     * recharger. Trois sieges, trois fois la meme regle. */
    const trois = [...P.clients].some((c) => c.j === 3);
    if (trois) return 'quelqu’un tient déjà la troisième place.';
    return '';
  }
  return '';
}

/** LA PAGE QUI EXPLIQUE. Meme encre que le jeu, et elle se RECHARGE toute seule : la
 *  raison du refus est presque toujours temporaire — le deuxieme joueur arrive, le
 *  troisieme se deconnecte — et demander a quelqu'un de rafraichir une page pour savoir
 *  si c'est son tour, c'est lui demander de deviner. */
function pageRefus(n, pourquoi) {
  return `<!doctype html><html lang=fr><meta charset=utf-8>
<meta name=viewport content="width=device-width,initial-scale=1">
<title>Place ${n} — pas encore</title>
<style>
html,body{margin:0;height:100%;background:#05070c;color:#dfe7f2;display:grid;place-items:center;
  font:16px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
.b{max-width:30rem;padding:2rem;text-align:center}
h1{font:800 1.05rem/1.3 ui-monospace,monospace;letter-spacing:.12em;color:#d29922;margin:0 0 1rem}
p{margin:0 0 1rem;color:#aab6c8}
code{font:0.85rem ui-monospace,monospace;color:#4cc2ff}
.a{margin-top:1.5rem;font-size:.85rem;color:#55627a}
</style>
<div class=b>
<h1>PLACE ${n} — PAS ENCORE</h1>
<p>${pourquoi}</p>
<p>Cette page se recharge toute seule : laisse-la ouverte, elle entrera dans la partie
dès que la place sera libre.</p>
<p class=a>Place&nbsp;1 : <code>?j=1</code> — elle tient l’équipe et lance la descente.<br>
Place&nbsp;2 : <code>?j=2</code> — elle remplace la machine.<br>
Place&nbsp;3 : <code>?j=3</code> — elle joue Goinfrex, une fois les deux autres en place.</p>
</div>
<script>setTimeout(function(){location.reload();},4000);</script>`;
}

function absents() {
  const t = Date.now();
  /* « ABSENT » SE MESURE AU DERNIER GESTE, PAS A LA CONNEXION (5 octobre 2026).
   *
   * Il y avait `!ici.has(n) &&` en tete : une place dont le flux etait OUVERT n'etait
   * jamais absente, quoi qu'elle fasse. Un troisieme joueur qui ouvre son lien et
   * REGARDE — le cas normal, on invite quelqu'un et il s'installe — bloquait donc le
   * tour pour toujours : `pretsSauf` attendait son choix, personne ne le posait, et plus
   * rien ne bougeait ni au donjon ni au bourg. C'est exactement ce qu'Antoine decrivait
   * (« entrer dans la guilde ne fonctionne pas en mode 3j ») : on poussait vers la porte
   * et le village restait figé.
   *
   * Ca ne se voyait pas a deux parce que la place 2 a un SECOND conducteur — le clavier
   * de l'ecran du joueur 1 — qui donne des gestes pendant ce temps-la. La place 3 n'en a
   * pas.
   *
   * Le dernier geste suffit a tout dire, et il dit la meme chose pour les trois places :
   *   — on joue : `P.vus[n]` est frais, on est attendu ;
   *   — on regarde depuis dix secondes : la machine prend le relais, et l'on reprend la
   *     main au geste suivant (`choisit` reecrit `P.vus[n]`) ;
   *   — le flux tombe apres un vrai geste : le delai de grace joue, comme avant.
   * Elle lisait la liste des flux ouverts ; plus personne n'en a besoin, et la fonction
   * qui la rendait est partie avec. Qui est connecte se demande la ou ca compte vraiment
   * — `refus()` pour savoir si un siege est libre, et nulle part ailleurs. */
  return quelles().filter((n) => t - (P.vus[n] || 0) > ABSENT);
}

/* -------------------------------------------------------------------- le monde --- */

/**
 * Les especes, les types et les repertoires d'attaques viennent de `server.js` par
 * 127.0.0.1 : c'est LA meme source que l'ecran, donc les memes attaques aux memes
 * niveaux. Les recopier ici en donnerait deux, qui divergeraient un jour.
 */
function amont(chemin) {
  return new Promise((resolve, reject) => {
    const u = new URL(LOCAL + chemin);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, { rejectUnauthorized: false, timeout: 8000 }, (res) => {
      const bouts = [];
      res.on('data', (d) => bouts.push(d));
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] || '', corps: Buffer.concat(bouts) }));
    });
    req.on('timeout', () => req.destroy(new Error('delai depasse')));
    req.on('error', reject);
    req.end();
  });
}

/* LES REGLES SONT CHARGEES DES LE DEMARRAGE, pas a la premiere partie. Deux fichiers a
 * lire, dix millisecondes — et en echange l'ecran d'attente peut dire des l'accueil
 * quelle forme a le donjon qui attend (`djProfondeur`, `djLongueur`, qui sont des
 * REGLES). Chargees a la premiere descente seulement, `resume` repondait « etages 1 a
 * 5 » quel que soit le palier, ce qui est faux et se voit.
 *
 * La SAUVEGARDE se branche dans la foulee : c'est `djSolde` qui ecrira, exactement
 * comme en solo — les memes niveaux, les memes recrues, le meme palier. */
P.ctx = DUO.charge();
DUO.poseSauve(P.ctx, P.sauve, (s) => DUO.sauveEcrit(SAUVE, s));

/** RELIRE LE FICHIER ET LE REBRANCHER SUR LES REGLES. `poseSauve` pose la reference que
 *  `djSolde` ecrira : il faut donc reposer la NOUVELLE, sinon les regles continueraient
 *  d'ecrire dans l'objet qu'on vient d'abandonner. */
function relis() {
  P.sauve = DUO.sauveLit(SAUVE);
  DUO.poseSauve(P.ctx, P.sauve, (s) => DUO.sauveEcrit(SAUVE, s));
  return P.sauve;
}

/* LES ENNEMIS ONT DES ATTAQUES, EUX AUSSI. Leur espece est tiree en cours de descente :
 * les regles demandent alors leur repertoire a `djApprendCharge`, qui dans la page
 * passe par `fetch`. Ici il faut le lui donner — sans quoi TOUS les monstres du jeu en
 * ligne naissent sans une seule attaque. Mesure avant correction : un Paras colle au
 * heros pendant douze tours, zero coup, zero deplacement. */
DUO.poseChargeur(P.ctx, async (id) => {
  const r = await amont('/api/pmd/apprend?id=' + encodeURIComponent(id));
  return JSON.parse(r.corps.toString('utf8'));
});

/* QUI TIENT CHAQUE POKEMON. Le salon n'a pas d'ecran, donc `djTenuParIA` y rendait
 * `false` pour tout le monde (le defaut de `donjon-rendu.js`) : une recrue qui apprend
 * une cinquieme attaque posait la question « laquelle oublier ? » a un joueur qui
 * n'existe pas, et le donjon restait gele vingt-cinq secondes. La reponse, c'est ce que
 * le salon sait deja : une recrue est a la machine, et le heros d'une place absente
 * aussi — la meme liste que `bat` et `comble` utilisent pour ses pas. */
DUO.poseTenu(P.ctx, (n) => absents().indexOf(n) >= 0);

/** Le MONDE, lui, se demande a l'app et peut attendre la premiere descente : deux
 *  megaoctets qu'on ne va pas chercher pour afficher un palier. */
async function prepare() {
  if (!P.monde) {
    const r = await amont('/api/pmd/monde');
    P.monde = JSON.parse(r.corps.toString('utf8'));
    DUO.poseMonde(P.ctx, P.monde);
  }
  /* ET LE RELEVE DU COURRIER (50 ko), demande au meme endroit : c'est la REGLE qui
   * choisit la lettre d'une tournee, donc le salon en a besoin pour que l'ami arrive au
   * bourg avec le meme courrier que nous. Un echec ne coute qu'une poste muette — on ne
   * prive personne de descente pour une lettre. */
  if (!P.courrier) {
    try {
      const c = await amont('/api/pmd/courrier');
      P.courrier = JSON.parse(c.corps.toString('utf8'));
      DUO.poseCourrier(P.ctx, P.courrier);
    } catch (e) { P.courrier = null; }
  }
  return P.ctx;
}

async function apprend(id) {
  if (P.appris.has(id)) return;
  const r = await amont('/api/pmd/apprend?id=' + encodeURIComponent(id));
  DUO.poseApprend(P.ctx, id, JSON.parse(r.corps.toString('utf8')));
  P.appris.add(id);
}

/* ------------------------------------------------------------------ diffusions --- */

function envoie(c, nom, donnees) {
  try {
    c.res.write(`event: ${nom}\ndata: ${JSON.stringify(donnees)}\n\n`);
  } catch (e) { P.clients.delete(c); }
}

/** Le bulletin d'un tour part a tout le monde ; la carte ne part qu'a l'arrivee d'un
 *  etage, ou a un ecran qui vient d'ouvrir le lien. */
function diffuse(complet) {
  const b = DUO.etat(P.e, !!complet, DUO.resume(P.ctx, P.sauve));
  /* QUI TIENT QUELLE PLACE. Ca ne vient pas de `etat()` — les regles ne connaissent pas
   * les connexions —, mais le client en a besoin pour UNE chose precise : savoir s'il
   * doit tenir le deuxieme Pokemon. Place 2 libre, c'est la machine qui le mene ; un
   * clavier s'y pose, c'est l'ecran du joueur 1 qui le prend ; un vrai joueur 2 arrive,
   * il le lui reprend. Sans ce champ, chacun devrait le deviner. */
  if (b) b.tenues = [...P.clients].map((c) => c.j).filter((v, i, t) => t.indexOf(v) === i).sort();
  for (const c of P.clients) envoie(c, complet ? 'etage' : 'tour', b);
}

let etagePrecedent = -1;
/* ET LE LIEU DU BOURG, a cote de l'etage (6 octobre 2026). Les deux repondent a la MEME
 * question — « la carte a-t-elle change ? » —, et seule la premiere etait posee : au bourg
 * `e.etage` vaut 0 et ne bouge JAMAIS, donc franchir une porte ne declenchait aucun
 * bulletin complet. Or la carte, le decor, la mare et les pieges ne voyagent QUE dans le
 * bulletin complet. Le serveur reposait bien le nouveau lieu, les ecrans recevaient les
 * nouvelles positions… et continuaient de dessiner la piece d'avant. Antoine : « les zones
 * de tp ne marchent pas, je ne peux pas sortir de la guilde rondoudou » — il en sortait,
 * son ecran ne le suivait pas. */
let lieuPrecedent = '';

/** Un tour vient d'etre resolu : si l'on a change d'etage, la carte n'est plus la meme
 *  et il faut la renvoyer entiere. C'est le seul moment ou elle repart. */
/**
 * LA CARTE A-T-ELLE CHANGE ? C'est la seule question qui decide d'un bulletin COMPLET, et
 * elle a deux reponses possibles : on a change d'ETAGE (le donjon) ou on a change de LIEU
 * (le bourg). La seconde manquait, et c'est tout le defaut des portes du village.
 *
 * Elle met les deux memoires a jour au passage : l'appeler deux fois pour le meme tour
 * rendrait `false` la seconde fois, ce qui est exactement ce qu'on veut.
 */
function carteNeuve() {
  const etage = P.e ? P.e.etage : -1;
  const lieu = P.e ? (P.e.lieu || '') : '';
  const neuf = etage !== etagePrecedent || lieu !== lieuPrecedent;
  etagePrecedent = etage;
  lieuPrecedent = lieu;
  return neuf;
}

function apresTour() {
  CASSES = 0;                       // un tour abouti efface l'ardoise
  const neuf = !!P.e && carteNeuve();
  if (P.e) {
    P.e.duoDure = P.dernierTour ? Date.now() - P.dernierTour : 0;
    P.dernierTour = Date.now();
  }
  rythme();
  diffuse(neuf);
}

/**
 * UN TOUR QUI CASSE NE REND PLUS LA PARTIE DU PREMIER COUP.
 *
 * Une exception dans les regles rendait la descente sur-le-champ : `P.e = null`, un
 * `fin` aux deux ecrans, et vingt minutes de jeu perdues — pour un seul tour rate, au
 * milieu d'un combat qu'on gagnait. Vu de la tablette, l'ecran de fin arrivait « sans
 * raison » : le mot envoye ne s'affichait meme pas (voir `duo-client.js`).
 *
 * On garde donc la partie et l'on REESSAIE : le tour est perdu, le battement repart, et
 * les joueurs voient passer « un tour a sauté ». Trois de suite, en revanche, veulent
 * dire que la partie est vraiment cassee — on la rend alors, en DISANT ce qui s'est
 * passe. Le compteur retombe a zero des qu'un tour aboutit.
 */
let CASSES = 0;
const CASSE_MAX = 3;

function casse(ou, err) {
  CASSES++;
  process.stderr.write(`duo : ${ou} a casse (${CASSES}/${CASSE_MAX}) — ${err.stack}\n`);
  // le message, pas la pile : l'ecran d'en face est un navigateur d'ami, pas un journal
  const detail = String((err && err.message) || '').slice(0, 120);
  if (CASSES < CASSE_MAX && P.e) {
    P.e.bat = Date.now();                       // on rend son battement entier au tour suivant
    for (const c of P.clients) envoie(c, 'souci', { detail });
    diffuse(false);
    return false;
  }
  for (const c of P.clients) envoie(c, 'fin', { raison: 'la partie a casse', detail });
  P.e = null; etagePrecedent = -1; lieuPrecedent = ''; CASSES = 0;
  return true;
}

/** Le battement qui vient : on le RECALCULE a chaque tour, parce qu'un ennemi qui
 *  s'approche doit ralentir le jeu tout de suite et non au tour d'apres. */
function rythme() {
  if (!P.e) return;
  P.e.duoLive = P.live;
  P.e.duoDelai = P.live ? DUO.delaiLive(P.ctx, P.e) : 0;
}

/* ---------------------------------------------------------------------- routes --- */

function envoieJson(res, code, obj) {
  const corps = Buffer.from(JSON.stringify(obj));
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': corps.length });
  res.end(corps);
}

function corps(req) {
  return new Promise((resolve) => {
    const bouts = [];
    let taille = 0;
    req.on('data', (d) => {
      taille += d.length;
      // Un client distant peut tout envoyer : une intention fait trente octets, on
      // coupe bien avant qu'un flux nourri ne remplisse la memoire.
      if (taille > 64 * 1024) { req.destroy(); return; }
      bouts.push(d);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(bouts).toString('utf8') || '{}')); }
      catch (e) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

const TYPES = { '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

/** Un journal, seulement quand on le demande (`PD_DUO_VERBEUX=1`). Un service ouvert
 *  sur l'exterieur qu'on ne peut pas regarder travailler est un service qu'on debogue a
 *  l'aveugle — mais on n'ecrit pas une ligne par sprite en temps normal. */
const VERBEUX = process.env.PD_DUO_VERBEUX === '1';

async function route(req, res) {
  const u = new URL(req.url, 'http://x');
  if (VERBEUX) process.stdout.write(`${req.method} ${req.url}\n`);
  let p = u.pathname;

  // TOUT CE QUI N'EST PAS LE SALON N'EXISTE PAS. Pas de page d'accueil, pas de
  // redirection, pas d'indice : une adresse publique sans le secret doit ressembler a
  // une machine vide.
  if (p !== BASE && !p.startsWith(BASE + '/')) { res.writeHead(404); return res.end('404'); }
  p = p.slice(BASE.length) || '/';

  if (req.method === 'GET' && (p === '/' || p === '')) {
    /* LA PLACE SE VERIFIE AVANT DE SERVIR LE JEU. Elle etait seulement BORNEE : `?j=3`
     * sur une partie a deux rendait la place 1, et le curieux se retrouvait a commander
     * le heros de quelqu'un d'autre sans le savoir. Un refus explique vaut mieux qu'une
     * place silencieusement echangee. */
    const veut = Math.round(+u.searchParams.get('j') || 1);
    const pourquoi = (veut === 2 || veut === 3) ? refus(veut) : '';
    if (pourquoi) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(pageRefus(veut, pourquoi));
    }
    const html = fs.readFileSync(path.join(RACINE, 'public', 'duo.html'), 'utf8')
      .replace(/__BASE__/g, BASE);
    /* `no-store`, ET IL MANQUAIT. Les fichiers du jeu l'ont depuis toujours — ce sont nos
     * sources, pas une bibliotheque de `/vendor/` — mais la PAGE partait sans le moindre
     * en-tete de cache, et un navigateur sans consigne en invente une : il garde la
     * reponse pour un dixieme de son age. L'ami rouvrait donc son lien et retrouvait le
     * `duo.html` d'il y a trois jours, c'est-a-dire sans le comptoir du bourg, sans les
     * tentes et sans la troisieme place — tout en recevant, lui, un `donjon-rendu.js`
     * tout neuf. Deux moities de version differentes dans la meme page : le genre de
     * panne ou l'on cherche dans le code ce qui est dans l'en-tete.
     *
     * Le salon relit le fichier a CHAQUE requete (`readFileSync` juste au-dessus) : le
     * cout d'un `no-store` est donc nul, et il n'a jamais rien eu a cacher. */
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(html);
  }

  // les fichiers du jeu : les memes qu'a l'ecran d'Antoine, servis tels quels
  if (req.method === 'GET' && p.startsWith('/jeu/')) {
    const nom = path.basename(p);
    const ext = path.extname(nom);
    if (!TYPES[ext] || nom.includes('..')) { res.writeHead(404); return res.end('404'); }
    const f = path.join(JEU, nom);
    if (!f.startsWith(JEU) || !fs.existsSync(f)) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'content-type': TYPES[ext], 'cache-control': 'no-store' });
    return res.end(fs.readFileSync(f));
  }

  // les sprites et le monde : on repasse le plat de `server.js`, en lecture seule.
  // DEPUIS QUE CE PORT EST PUBLIC, le chemin est verifie caractere par caractere : un
  // `..` encode (`%2e%2e`) traverse `new URL` sans etre resolu, et serait transmis tel
  // quel a l'app — qui, elle, porte `/api/shell`. On n'accepte donc que ce qui
  // ressemble a un sprite, et rien d'autre.
  if (req.method === 'GET' && p.startsWith('/api/pmd/')) {
    if (!/^\/api\/pmd\/[A-Za-z0-9/_.-]*$/.test(p) || p.includes('..')) {
      res.writeHead(404); return res.end('404');
    }
    try {
      const r = await amont(p + (u.search || ''));
      if (VERBEUX) process.stdout.write(`   -> ${r.status} ${r.type} ${r.corps.length}o\n`);
      res.writeHead(r.status, { 'content-type': r.type, 'cache-control': 'public, max-age=3600' });
      return res.end(r.corps);
    } catch (e) {
      if (VERBEUX) process.stdout.write(`   -> ECHEC ${e.message}\n`);
      res.writeHead(502); return res.end('amont injoignable');
    }
  }

  // LE FLUX. C'est par la que l'ecran apprend tout : l'etat a l'ouverture, puis un
  // bulletin par tour. Un SSE plutot qu'un WebSocket parce qu'il n'y a rien a ecrire
  // cote serveur — Node le parle nativement — et que le sens montant, une intention
  // toutes les quelques secondes, tient largement dans un POST.
  if (req.method === 'GET' && p === '/api/flux') {
    /* ON ENTRE PAR `refus()`, PAS PAR `place()`. La place demandee est servie telle
     * quelle si elle est LIBRE — c'est la meme question que pour la page, et c'est la
     * seule qui vaille a l'arrivee. Refusee, on le dit (409) au lieu d'en donner une
     * autre en silence : un client qui croit tenir le troisieme Pokemon et commande en
     * fait le premier est la pire des reponses, et c'est exactement ce qui arrivait. */
    const veut = Math.round(+u.searchParams.get('j') || 1);
    const pourquoi = (veut === 2 || veut === 3) ? refus(veut) : '';
    if (pourquoi) return envoieJson(res, 409, { error: pourquoi });
    const j = (veut === 2 || veut === 3) ? veut : 1;
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    const c = { res, j };
    P.clients.add(c);
    /* OUVRIR UN FLUX N'EST PAS UN GESTE. On ecrivait `P.vus[j]` ici, donc une place
     * fraichement connectee passait pour en train de jouer : le tour l'attendait, et
     * personne ne posait jamais son choix. Elle le sera au premier geste. */
    /* LE RENFORT ARRIVE, ET IL S'ASSIED TOUT SEUL. On ouvrait la place par un reglage et
     * le monde attendait en pause : c'etait une ceremonie de trop. Le lien suffit — s'il
     * est servi, c'est que `refus()` a dit oui, donc que le siege etait libre. On fabrique
     * son Pokemon s'il n'y en a pas, et l'on repart.
     *
     * ET ON DIFFUSE UN BULLETIN PARTIEL, PAS UN COMPLET (5 octobre 2026). C'etait
     * `diffuse(true)` : les deux autres ecrans se rebatissaient entierement — carte,
     * acteurs, bandeau — au milieu de leurs pas, et c'est ce qu'Antoine a vu (« sans que
     * les autres ne soient recharges »). Le bulletin partiel porte DEJA les acteurs
     * (`etat()` les envoie a chaque tour), donc le troisieme Pokemon arrive a l'ecran sans
     * que rien d'autre ne bouge. */
    if (j === 3 && troisSiBesoin()) { rythme(); diffuse(false); }
    // L'ecran d'attente doit savoir OU L'ON EN EST avant meme qu'une descente commence :
    // le palier, la forme du donjon qui attend, et l'equipe qu'on a decrochee.
    /* L'ECRAN D'ATTENTE DIT OU L'ON EN EST — donc il doit le relire. Entre deux parties en
     * ligne, la progression a pu avancer sur l'iPad : annoncer le palier de la derniere
     * fois qu'on a redemarre le salon serait mentir a celui qui vient jouer. Jamais
     * pendant une descente : les regles tiennent l'objet et l'ecriront a l'arrivee. */
    if (!P.e) relis();
    envoie(c, 'bonjour', {
      place: j, partie: !!P.e, live: P.live, sauve: DUO.resume(P.ctx, P.sauve),
    });
    if (P.e) envoie(c, 'etage', DUO.etat(P.e, true, DUO.resume(P.ctx, P.sauve)));
    /* UN JOUEUR QUI ARRIVE, CA SE DIT AUX AUTRES — tout de suite, et pas au prochain
     * tour. `tenues` ne voyage que dans un bulletin, et c'est LUI qui dit a l'ecran du
     * joueur 1 de lacher le deuxieme Pokemon : place 2 libre, c'est la machine ou le
     * clavier de cet ecran-la ; un vrai joueur 2 arrive, il le lui reprend. Sans ce
     * bulletin, l'ecran du joueur 1 ne l'apprenait qu'au tour suivant — c'est-a-dire
     * JAMAIS hors du mode live : au bourg, en tour par tour ou dans un menu, le monde
     * n'avance pas, aucun bulletin ne part, et les deux ecrans continuaient de commander
     * le meme Pokemon. L'ami tapait dans le vide et se croyait mal connecte.
     *
     * APRES `bonjour` ET `etage`, JAMAIS AVANT : un bulletin de tour n'emporte pas la
     * carte (elle ne part qu'a l'arrivee d'un etage), et l'ecran qui le recevrait en
     * premier dessinerait une partie sans decor.
     *
     * ET ON ANNULE L'INTENTION DEJA POSEE POUR SA PLACE. Le clavier du joueur 1 a pu
     * repondre pour le deuxieme il y a une seconde : resoudre le tour avec ce choix-la,
     * c'est jouer a la place de celui qui vient de s'asseoir, et pour lui c'est un tour
     * qui part sans qu'il ait rien touche. */
    if (j === 2 || j === 3) {
      const sien = P.e ? DUO.heros(P.e, j) : null;
      if (sien) sien.choix = null;
      diffuse(false);
    }
    const battement = setInterval(() => { try { res.write(': .\n\n'); } catch (e) {} }, 20000);
    req.on('close', () => {
      clearInterval(battement);
      P.clients.delete(c);
      /* FERMER N'EST PAS UN GESTE NON PLUS — et surtout pas un signe de vie. On ecrivait
       * `P.vus[j] = Date.now()` ICI, au moment ou le client s'en va : la place restait
       * donc « presente » les dix secondes suivantes et le monde l'attendait, figé, pour
       * quelqu'un qui venait de partir.
       *
       * LE DELAI DE GRACE SURVIT QUAND MEME, et c'est le point : il se mesure maintenant
       * sur le dernier GESTE du joueur. Celui qui jouait et dont le flux tombe garde sa
       * place quelques secondes — une coupure de reseau ne rend pas son Pokemon a la
       * machine. Celui qui n'avait rien touche n'a rien a garder. */
      /* UN SIEGE QUI SE LIBERE SE DIT TOUT DE SUITE, et c'est la MEME ligne pour les deux
       * places depuis qu'il n'y a plus de mode a refermer. Tant que l'ecran du joueur 1
       * croit la place tenue, il ne reprend pas ce Pokemon-la — et personne ne le mene.
       * Le Pokemon reste dans l'equipe et repasse a la machine : c'est exactement ce
       * qu'il etait avant qu'on s'y asseye, et `djTenuParIA` le sait du seul fait que la
       * place a cesse d'etre connectee. */
      if (j === 2 || j === 3) diffuse(false);
    });
    return undefined;
  }

  /* FABRIQUER LA DESCENTE. Extraite de `/api/partie` le 1er octobre 2026 : ce n'est plus
   * ce bouton-la qui descend — il mene au BOURG — mais la guilde, par `/api/hub`. Les
   * deux chemins doivent fabriquer la MEME descente, sinon celle du bourg repartirait
   * sans le sac ou sans le carnet. */
  function descente(un, deux, palier, mission) {
    return DUO.nouvelle(P.ctx, {
      un, deux, palier,
      /* LA MISSION D'UN CHAPITRE, quand c'est elle qui envoie : longueur fixe, gardien
       * nomme, et le drapeau que lisent le dormeur et `djSolde`. Elle vient de la TABLE
       * DES CHAPITRES relue ici (`djHistoireDescente`), jamais du client — un palier
       * envoye par un ecran s'offrirait le palier 60, et c'est deja la raison pour
       * laquelle la ligne d'a cote est bornee. */
      etages: mission ? mission.etages : 0,
      gardien: mission ? mission.gardien : null,
      histoire: mission ? 1 : 0,
      niveauUn: DUO.niveauDe(P.sauve, un) || 10,
      niveauDeux: DUO.niveauDe(P.sauve, deux) || 10,
      xpUn: DUO.xpDe(P.sauve, un), xpDeux: DUO.xpDe(P.sauve, deux),
      // LE REPERTOIRE CHOISI redescend avec l equipe, comme les niveaux et le sac.
      movesUn: DUO.movesDe(P.sauve, un), movesDeux: DUO.movesDe(P.sauve, deux),
      shinyUn: DUO.shinyDe(P.sauve, un), shinyDeux: DUO.shinyDe(P.sauve, deux),
      /* ON REPART AVEC CE QU'ON AVAIT RAPPORTE : le sac, l'argent, le carnet. Ils sont
       * dans la sauvegarde du salon comme les niveaux, et pour la meme raison — sans
       * eux, la descente en ligne recommencait les mains vides et une defaite ne coutait
       * rien (objectifs 3 et 10). */
      sac: P.sauve.sac, argent: P.sauve.argent, missions: P.sauve.missions,
    });
  }

  // ON ENTRE AU BOURG. C'est le joueur 1 qui ouvre la partie — il a la sauvegarde, les
  // niveaux et le palier ; le second rejoint une place qui existe deja.
  if (req.method === 'POST' && p === '/api/partie') {
    const d = await corps(req);
    try {
      await prepare();
      /* ON RELIT LA SAUVEGARDE AVANT DE DESCENDRE, et c'est la condition pour que les deux
       * jeux soient vraiment lies. Le salon tourne des semaines sans redemarrer : sa copie
       * en memoire date du dernier boot, et une descente faite entre-temps sur l'iPad —
       * un palier pris, un Pokemon recrute, de l'argent depense au hub — serait ECRASEE
       * par cette copie perimee a la premiere victoire en ligne. On relit, on joue, on
       * ecrit : c'est la meme discipline que la page (`djSauveCharge` avant `djLance`). */
      relis();
      const un = espece(d.un) || 'pikachu';
      const deux = espece(d.deux) || 'kubfu';
      /* ET LE TROISIEME, meme si personne ne tient la place : c'est tout l'interet de le
       * retenir. Sa table d'apprentissage est tiree ICI parce que `troisSiBesoin` est
       * SYNCHRONE — le renfort s'assied au milieu d'un etage et son Pokemon se fabrique
       * sur-le-champ. Sans ce `apprend`, il naissait avec un repertoire de secours. */
      const trois = espece(d.trois) || P.ctx.DJ_TROIS;
      await apprend(un); await apprend(deux); await apprend(trois);
      /* ON REPREND OU L'ON S'ETAIT ARRETE. Le palier et les niveaux ne viennent PAS du
       * client : ils sont dans la sauvegarde, et c'est le salon qui la tient. Un ecran
       * qui les enverrait pourrait s'offrir le palier 60 en une requete. */
      // `djSolde` garde le dernier trio joue — le troisieme compris, qu'il ait servi ou non
      P.ctx.DJ_CHOIX = { 1: un, 2: deux, 3: trois };
      P.duo = { un, deux, trois };
      /* ON ARRIVE AU BOURG, PAS DANS LE DONJON. C'est la meme bascule qu'a l'arcade le
       * 1er octobre 2026 : on choisit son equipe, on rentre chez soi, et c'est a la
       * guilde qu'on decide ou aller. L'ami s'y promene avec nous — la place est un etage
       * comme un autre, elle voyage dans le bulletin sans une ligne de reseau de plus. */
      P.e = DUO.bourg(P.ctx, {
        un, deux, palier: P.sauve.palier, sauve: P.sauve,
        niveauUn: DUO.niveauDe(P.sauve, un) || 10,
        niveauDeux: DUO.niveauDe(P.sauve, deux) || 10,
        xpUn: DUO.xpDe(P.sauve, un), xpDeux: DUO.xpDe(P.sauve, deux),
        // LE REPERTOIRE CHOISI redescend avec l'equipe, comme les niveaux et le sac.
        movesUn: DUO.movesDe(P.sauve, un), movesDeux: DUO.movesDe(P.sauve, deux),
        shinyUn: DUO.shinyDe(P.sauve, un), shinyDeux: DUO.shinyDe(P.sauve, deux),
      });
      // SI LE RENFORT ATTEND DEJA SUR SON LIEN, il s'assied avec la partie : sans ca,
      // quelqu'un connecte AVANT le depart n'aurait jamais de Pokemon.
      troisSiBesoin();
      carteNeuve();          // on vient de poser une carte neuve : on la note
      P.e.bat = Date.now();
      rythme();
      diffuse(true);
      return envoieJson(res, 200, { ok: true, etage: P.e.etage, ville: 1 });
    } catch (e) {
      return envoieJson(res, 500, { error: String(e.message || e) });
    }
  }

  /* LE BOURG : les comptoirs et le depart. Comme `/api/attaques` et `/api/bulle`, ce
   * n'est pas une intention de tour — ca n'avance rien, ca ecrit dans la SAUVEGARDE, et
   * ca marche pendant qu'on se promene. La regle appelee est la MEME qu'a l'arcade
   * (`djHubAchete`, `djHubVend`, `djMissionPrend`) : elles prennent la sauvegarde en
   * parametre et ne lisent aucun global, c'est tout ce qu'il fallait pour qu'elles
   * servent des deux cotes. */
  if (req.method === 'POST' && p === '/api/hub') {
    if (!P.e) return envoieJson(res, 409, { error: 'pas de partie' });
    const d = await corps(req);
    const j = place(d.j);
    P.vus[j] = Date.now();
    try {
      if (d.quoi === 'part') {
        /* LE DEPART EST A TOUT LE MONDE, comme les comptoirs (7 octobre 2026).
         *
         * Il y avait ici `if (j !== 1) return 403` — « donner a l'ami le pouvoir
         * d'emmener l'equipe de l'autre sous terre serait un cadeau douteux ». Mesure sur
         * la vraie page : le siege 3 ouvre la guilde, tape PARTIR, recoit
         * `403 le depart est au joueur 1`, et RIEN ne s'affiche. Antoine, qui tenait la
         * place 3 sur son telephone : « je ne peux pas partir dans un donjon, le bouton
         * ne marche pas ».
         *
         * Le raisonnement d'origine visait un ami de passage. Mais les trois sieges
         * partagent UNE equipe, UNE bourse et UNE sauvegarde — c'est deja la raison pour
         * laquelle les comptoirs sont a tout le monde (« c'est une equipe, une bourse,
         * et celui qui a marche dans Kecleon est celui qui achete »). La guilde etait la
         * seule exception, et elle rendait le bourg inutilisable depuis la place qu'on
         * donne a son telephone. L'equipe qui descend reste celle que la place 1 a
         * composee : `P.duo` ne vient pas du client. */
        if (!DUO.gele(P.ctx, P.e)) {
          /* PARTIR EN MISSION, OU PARTIR EXPLORER. Le client n'envoie qu'un drapeau
           * (`hist`) : tout le reste — le donjon, sa longueur, le gardien — est relu dans
           * la table des chapitres par le salon lui-meme. C'est la meme discipline que le
           * palier juste en dessous, et pour la meme raison. */
          const mission = (d.hist && typeof P.ctx.djHistoireDescente === 'function')
            ? P.ctx.djHistoireDescente(P.sauve) : null;
          let un2 = (P.duo && P.duo.un) || 'pikachu';
          let deux2 = (P.duo && P.duo.deux) || 'kubfu';
          /* L'EQUIPAGE EST IMPOSE PAR LA MISSION, pas par le donjon : « ce n'est pas le
           * donjon qui est ferme, c'est la mission qui impose son equipage » (decide le
           * 2 octobre 2026). Les trois heros prennent les trois places, et leurs tables
           * d'apprentissage sont tirees AVANT la descente — sans ca ils naissent avec un
           * repertoire de secours, `descente` etant synchrone. */
          if (mission && typeof P.ctx.djHistoireEquipe === 'function') {
            const trio = P.ctx.djHistoireEquipe();
            un2 = trio[0] || un2;
            deux2 = trio[1] || deux2;
            await apprend(un2); await apprend(deux2); await apprend(trio[2]);
            /* ET ILS ENTRENT DANS LA POCHE S'ILS N'Y SONT PAS, par la MEME fonction que
             * l'arcade (`djHistoirePoche`, dans les regles d'histoire) : sans elle ils
             * naitraient au niveau 10 par defaut en ligne et au niveau 5 en local, sur la
             * meme sauvegarde. */
            if (P.ctx.djHistoirePoche && P.ctx.djHistoirePoche(P.sauve)) {
              DUO.sauveEcrit(SAUVE, P.sauve);
            }
            P.duo = { un: un2, deux: deux2, trois: trio[2] };
            P.ctx.DJ_CHOIX = { 1: un2, 2: deux2, 3: trio[2] };
          }
          // LE PALIER VIENT DU CLIENT, DONC IL EST BORNE : la guilde ne propose que des
          // donjons ouverts, mais une requete forgee s'offrirait le palier 60.
          const cible = mission
            ? Math.max(1, Math.round(mission.palier || 1))
            : Math.max(1, Math.min(Math.round(+d.palier || P.sauve.palier),
              Math.max(1, P.sauve.palier)));
          P.e = descente(un2, deux2, cible, mission);
          // SI LE RENFORT ATTEND DEJA SUR SON LIEN, il s'assied avec la partie : sans ca,
      // quelqu'un connecte AVANT le depart n'aurait jamais de Pokemon.
      troisSiBesoin();
      carteNeuve();          // on vient de poser une carte neuve : on la note
          P.e.bat = Date.now();
          rythme();
          diffuse(true);
          return envoieJson(res, 200, { ok: true, etage: P.e.etage });
        }
        return envoieJson(res, 200, { ok: true, saute: true });
      }
      const r = DUO.hub(P.ctx, P.e, P.sauve, j, d);
      if (r.ok) {
        DUO.sauveEcrit(SAUVE, P.sauve);
        /* ET UN BULLETIN COMPLET, c'est tout le bug (7 octobre 2026). Le comptoir ouvert
         * LIT la sauvegarde — `djHubSauve()` chez l'ami rend le resume du bulletin — et
         * seul le bulletin COMPLET porte `sauve`. Avec `diffuse(false)`, RANGER rangeait
         * vraiment l'objet sur le VPS et le panneau continuait de l'afficher dans le
         * sac : « les boutons dans les commerces ne font rien ». Un geste de comptoir est
         * rare (on ne range pas trente fois par seconde), le bulletin complet est donc
         * sans effet sur le rythme. */
        diffuse(true);
      } else diffuse(false);
      // ET LE MOT DU COMPTOIR REMONTE : un refus doit se LIRE sur l'ecran qui a tape.
      return envoieJson(res, 200, { ok: r.ok, dit: r.dit });
    } catch (e) {
      const rendue = casse('le bourg', e);
      return envoieJson(res, rendue ? 500 : 200, rendue ? { error: 'la partie a casse' } : { ok: true, saute: true });
    }
  }


  // UNE INTENTION. Le tour part quand les deux places ont choisi — ou quand la place
  // vide est comblee par la machine, plus bas.
  if (req.method === 'POST' && p === '/api/choix') {
    const d = await corps(req);
    const j = place(d.j);
    P.vus[j] = Date.now();
    if (!P.e) return envoieJson(res, 409, { error: 'pas de partie' });
    try {
      const parti = DUO.choisit(P.ctx, P.e, j, d.choix);
      if (parti) apresTour(); else diffuse(false);
    } catch (e) {
      const rendue = casse('le tour', e);
      return envoieJson(res, rendue ? 500 : 200, rendue ? { error: 'la partie a casse' } : { ok: true, saute: true });
    }
    return envoieJson(res, 200, { ok: true, tour: P.e.tour });
  }

  /* RANGER SES ATTAQUES (objectif 15). Ce n'est pas une intention de tour : ca ne fait
   * partir personne et ca marche MONDE GELE — c'est meme son cas principal, la reponse
   * a « laquelle oublier ? ». D'ou une route a part de `/api/choix`. On diffuse tout de
   * suite : la plaque de l'autre doit voir l'ordre changer, et la fenetre de celui qui
   * vient de repondre doit se refermer. */
  if (req.method === 'POST' && p === '/api/attaques') {
    const d = await corps(req);
    const j = place(d.j);
    P.vus[j] = Date.now();
    if (!P.e) return envoieJson(res, 409, { error: 'pas de partie' });
    try {
      DUO.attaques(P.ctx, P.e, j, d);
      diffuse(false);
    } catch (e) {
      const rendue = casse('les attaques', e);
      return envoieJson(res, rendue ? 500 : 200, rendue ? { error: 'la partie a casse' } : { ok: true, saute: true });
    }
    return envoieJson(res, 200, { ok: true });
  }

  /* PASSER LA SCENE D'EVOLUTION. Elle dure cinq secondes et demie et ARRETE LE MONDE
   * pour les deux joueurs : a l'arcade, n'importe quelle touche la passe une fois
   * l'avertissement lu (`djEvoPasse`), et l'ami n'avait AUCUN moyen de le faire — cinq
   * evolutions dans une descente, et la ceremonie devient une punition.
   *
   * Elle se passe pour TOUT LE MONDE, comme le rythme : c'est un seul monde qui repart,
   * et l'avertissement — la partie qu'on ne peut pas passer — a deja ete lu des deux
   * cotes. On diffuse tout de suite, sans quoi l'ecran de celui qui a tape resterait sur
   * la scene jusqu'au tour suivant. */
  if (req.method === 'POST' && p === '/api/evo') {
    if (!P.e) return envoieJson(res, 409, { error: 'pas de partie' });
    try {
      if (P.ctx.djEvoPasse && P.ctx.djEvoPasse(P.e, Date.now())) diffuse(false);
    } catch (e) {
      const rendue = casse('la scene', e);
      return envoieJson(res, rendue ? 500 : 200, rendue ? { error: 'la partie a casse' } : { ok: true, saute: true });
    }
    return envoieJson(res, 200, { ok: true });
  }

  /* LE DIALOGUE. Comme `/api/evo` : ce n'est pas une intention de tour, ca marche MONDE
   * GELE, et on diffuse tout de suite — l'ecran de celui qui vient de taper resterait
   * sinon sur la meme page jusqu'au tour suivant, c'est-a-dire pour toujours, le monde
   * etant arrete.
   *
   * SANS CORPS, C'EST LA PAGE SUIVANTE, et elle tourne pour les DEUX. Avec `vise` ou
   * `rep`, c'est la question : la PLACE vient du corps et `djBulleRepond` la reverifie
   * contre la question en cours — un client bavard ne repond pas a la place de l'autre. */
  if (req.method === 'POST' && p === '/api/bulle') {
    if (!P.e) return envoieJson(res, 409, { error: 'pas de partie' });
    let d = {};
    try { d = await corps(req); } catch (e) { d = {}; }
    const j = place(d.j);
    P.vus[j] = Date.now();
    try {
      if (DUO.bulle(P.ctx, P.e, j, d)) diffuse(false);
    } catch (e) {
      const rendue = casse('le dialogue', e);
      return envoieJson(res, rendue ? 500 : 200, rendue ? { error: 'la partie a casse' } : { ok: true, saute: true });
    }
    return envoieJson(res, 200, { ok: true });
  }

  // LE RYTHME SE CHANGE A DEUX. N'importe lequel des deux ecrans peut repasser en tour
  // par tour : c'est une partie entre amis, pas un match — celui qui veut souffler doit
  // pouvoir le demander sans passer par l'autre.
  if (req.method === 'POST' && p === '/api/live') {
    const d = await corps(req);
    P.live = !!d.on;
    if (P.e) {
      // On repart d'un battement PLEIN : basculer en plein milieu ferait partir le tour
      // suivant dans les cent millisecondes, ce qui se lit comme un coup vole.
      P.e.bat = Date.now();
      rythme();
      diffuse(false);
    }
    return envoieJson(res, 200, { ok: true, live: P.live });
  }

  if (req.method === 'POST' && p === '/api/stop') {
    P.e = null; etagePrecedent = -1; lieuPrecedent = '';
    for (const c of P.clients) envoie(c, 'fin', { raison: 'arretee' });
    return envoieJson(res, 200, { ok: true });
  }

  res.writeHead(404); return res.end('404');
}

/** Une espece telle que le jeu la nomme : minuscules, lettres et chiffres. Tout le
 *  reste est refuse plutot que corrige — un identifiant fabrique ne doit pas servir a
 *  fouiller le dossier des sprites. */
function espece(v) {
  const s = String(v || '').toLowerCase();
  return /^[a-z0-9]{1,40}$/.test(s) ? s : null;
}

/* ----------------------------------------------------------------- la surveille -- */

/** Le seul minuteur du salon : il regarde si quelqu'un manque a l'appel et, le cas
 *  echeant, joue pour lui. Une seconde suffit — un tour de donjon n'est jamais plus
 *  rapide que ca. */
/**
 * L'HORLOGE DU LIVE — et les DEUX regles qui font partir un tour.
 *
 *   1. tout le monde a choisi et le PLANCHER est passe (400 ms au calme, 1 500 en
 *      combat) : on part. C'est la vitesse du jeu local quand on maintient le stylet,
 *      et il n'y a aucune raison qu'une partie en ligne soit plus lente que la meme
 *      partie jouee ici.
 *   2. sinon, le BATTEMENT (500 ms / 2 s) : quelqu'un hesite, mais le monde avance.
 *
 * Le plancher n'est pas une coquetterie : sans lui, deux joueurs rapides feraient
 * tourner le donjon a la vitesse du reseau — dix tours par seconde, et des animations
 * qui se marchent dessus.
 *
 * Quarante millisecondes de tick : un plancher de 400 ms ne se decoupe pas en dixiemes,
 * et l'arrondi se payait en 10 % de lenteur a chaque pas.
 */
setInterval(() => {
  if (!P.live || !P.e || P.e.fini || !P.e.bat) return;
  // PERSONNE NE REGARDE, RIEN NE BOUGE. Sans ce garde-fou, une partie oubliee continue
  // de tourner a deux tours par seconde : les heros se font manger par les ennemis
  // pendant que les deux onglets sont fermes, et l'on retrouve une equipe a terre sans
  // avoir joue. La partie est simplement GELEE, et elle repart au retour du premier.
  if (!P.clients.size) { P.e.bat = Date.now(); return; }
  /* UNE EVOLUTION ARRETE LE MONDE, ici comme a l'ecran. On la fait avancer nous-memes —
   * le salon ne dessine jamais — et l'on diffuse a la bascule, qui est l'instant ou le
   * Pokemon change d'espece. Le battement repart a zero en sortant, sinon le tour
   * suivant part dans la milliseconde qui suit la ceremonie. */
  if (DUO.gele(P.ctx, P.e)) {
    try { if (DUO.evolue(P.ctx, P.e, Date.now())) diffuse(false); }
    catch (e) { casse('l evolution', e); }
    P.e.bat = Date.now();
    return;
  }
  const ecoule = Date.now() - P.e.bat;
  const vides = absents();
  const tousPrets = DUO.pretsSauf(P.e, vides);
  const plancher = DUO.plancher(P.ctx, P.e);
  const assez = ecoule >= plancher;
  if (!(tousPrets && assez) && ecoule < (P.e.duoDelai || 0)) return;
  if (VERBEUX) {
    process.stdout.write(`   tour apres ${ecoule} ms — ${tousPrets && assez ? 'plancher' : 'battement'}`
      + ` (plancher ${plancher}, battement ${P.e.duoDelai}, prets ${tousPrets})\n`);
  }
  try {
    if (DUO.bat(P.ctx, P.e, vides)) apresTour();
  } catch (e) {
    casse('le battement', e);
  }
}, 40);

setInterval(() => {
  if (!P.e || P.e.fini) return;
  // EN LIVE, L'HORLOGE DU BATTEMENT FAIT DEJA CE TRAVAIL : elle comble les absents au
  // moment ou elle fait partir le tour. Laisser celle-ci resoudre en plus, c'est deux
  // horloges qui se marchent dessus — un tour partait parfois 160 ms apres le
  // precedent, soit sous le plancher, et le jeu avait des a-coups.
  /* LE MONDE GELE AVANCE DANS LES DEUX MODES. Cette horloge-ci est la seule qui tourne
   * en tour par tour : sans elle, une scene d'evolution — ou une question « laquelle
   * oublier ? » — restait figee POUR TOUJOURS des que le live etait coupe et que les
   * deux joueurs etaient la (l'autre tick s'arrete a `P.live`, celui-ci sortait sur
   * `vides.length`). Une seconde de grain suffit : la scene dure cinq secondes et demie,
   * le compte a rebours de la question vingt-cinq. */
  if (DUO.gele(P.ctx, P.e)) {
    try { if (DUO.evolue(P.ctx, P.e, Date.now())) diffuse(false); }
    catch (e) { casse('la scene', e); }
    P.e.bat = Date.now();
    return;
  }
  if (P.live) return;
  const vides = absents();
  if (!vides.length) return;
  // UNE PARTIE QUI CASSE NE DOIT PAS EMPORTER LE SALON. Sans ce filet, une exception
  // dans les regles tuait le processus entier, et les deux joueurs se retrouvaient
  // devant une adresse morte sans savoir pourquoi — au lieu d'une descente perdue.
  try {
    if (DUO.comble(P.ctx, P.e, vides)) apresTour();
  } catch (e) {
    casse('le tour de l absent', e);
  }
}, 1000);

/* LE VILLAGE VIT MEME QUAND PERSONNE NE MARCHE.
 *
 * Son horloge est a part des deux autres : le battement du live ne tourne pas au
 * village (il n'y en a pas), et la boucle d'une seconde est faite pour les absents.
 * Celle-ci ne fait qu'une chose — pousser les badauds d'un cran — et ne diffuse que si
 * quelque chose a bouge : une place animee ne doit pas couter un bulletin toutes les
 * 400 ms quand tout le monde est a l'arret.
 *
 * PERSONNE NE REGARDE, RIEN NE BOUGE : meme garde-fou que le battement, et pour la meme
 * raison — une partie oubliee ne doit pas tourner dans le vide. */
setInterval(() => {
  if (!P.e || P.e.fini || !P.e.ville) return;
  if (!P.clients.size) return;
  if (DUO.gele(P.ctx, P.e)) return;
  /* ET ELLE PEUT FAIRE FRANCHIR UNE PORTE. Cette horloge-ci fait partir le pas en attente
   * (`djVilleDu` → `resout`), donc le changement de lieu tombe aussi ICI — pas seulement
   * dans `/api/choix`. Un `diffuse(false)` code en dur laissait donc les ecrans sur la
   * piece d'avant une fois sur deux, selon qui avait fait partir le tour. */
  try { if (DUO.villeVie(P.ctx, P.e)) diffuse(carteNeuve()); }
  catch (e) { casse('la vie du village', e); }
}, 400);

/**
 * TLS QUAND IL Y A UN CERTIFICAT, ET PAS AVANT.
 *
 * Tant que le salon n'est joignable que par Tailscale, le clair suffit : le tunnel est
 * deja chiffre et rien ne sort de la machine. Le jour ou l'adresse devient publique, le
 * clair n'est plus acceptable — le chemin secret EST le mot de passe, et il passerait
 * en clair devant chaque routeur du trajet.
 *
 * On ne choisit donc pas entre deux modes : on regarde s'il y a un certificat. Ainsi la
 * bascule ne demande pas de toucher au code, et un certificat renouvele s'applique au
 * redemarrage du service.
 */
const CERT = val('--cert') || process.env.PD_DUO_CERT || '';
const CLE = val('--key') || process.env.PD_DUO_KEY || '';

function ecoute() {
  const demande = (req, res) => {
    route(req, res).catch((e) => {
      try { res.writeHead(500); res.end(String(e.message || e)); } catch (x) {}
    });
  };
  if (CERT && CLE) {
    try {
      const opts = { cert: fs.readFileSync(CERT), key: fs.readFileSync(CLE) };
      return { s: https.createServer(opts, demande), schema: 'https' };
    } catch (e) {
      // Mieux vaut un salon en clair qu'un salon mort : on le DIT, et fort.
      process.stderr.write(`duo : certificat illisible (${e.message}) — on repart en clair\n`);
    }
  }
  return { s: http.createServer(demande), schema: 'http' };
}

const { s: serveur, schema } = ecoute();

const HOTE = process.env.PD_DUO_HOTE || '';

serveur.listen(PORT, () => {
  // Le nom public et le port sont RELUS a chaque demarrage : changer le service suffit,
  // il n'y a pas de fichier a editer a la main derriere.
  if (HOTE) ecris({ hote: HOTE, port: PORT, schema });
  const adresse = HOTE ? `${schema}://${HOTE}${PORT === 443 ? '' : ':' + PORT}${BASE}`
    : `${schema}://0.0.0.0:${PORT}${BASE}`;
  process.stdout.write(`salon duo sur ${adresse}\n`);
});

module.exports = { P, BASE, SECRET };
