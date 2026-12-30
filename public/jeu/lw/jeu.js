'use strict';
/* ============================================== LIGHT WARS — le telephone d'un joueur ===
 *
 * Trois choses se passent ici, et une seule est vraiment delicate.
 *
 * 1. L'ENTREE. Prenom, equipe, puis TROIS PRISES DE SA PROPRE TETE : c'est ce qui permet
 *    aux autres telephones de nommer qui est dans leur viseur. Les descripteurs partent
 *    au salon, qui les redistribue — aucune IMAGE ne quitte le telephone, seulement 1024
 *    nombres par prise.
 *
 * 2. LA VISEE. Une boucle qui cherche les tetes, `description` COUPEE. C'est le point
 *    qu'Antoine a senti tout de suite en essayant le banc : le descripteur de visage
 *    coute le double de la simple detection (mesure : 1,8 s contre 3,9 s sur le
 *    processeur du serveur, meme rapport sur un telephone). Le calculer a chaque image
 *    pour afficher un cercle vert, c'est payer soixante fois par seconde une reponse
 *    dont on n'a besoin qu'une fois : quand le doigt appuie.
 *
 * 3. LE TIR. La, et la seulement, on fige l'image, on rallume `description`, et on
 *    demande UN descripteur. On le compare a TOUS les joueurs enregistres — y compris
 *    ses propres coequipiers : c'est ce qui permet de repondre « ce n'est personne »
 *    plutot que de coller a un inconnu le nom de l'adversaire le plus ressemblant. Le
 *    nom part au salon, qui arbitre : lui seul retire des vies.
 */

const $ = (s) => document.querySelector(s);
/* Le dernier segment du chemin est le lien de la partie — sauf quand il n'y en a pas :
   `/lw/` rend « lw », qui n'est le secret de personne. */
const SECRET = (() => {
  const bouts = location.pathname.split('/').filter(Boolean);
  const dernier = decodeURIComponent(bouts.pop() || '');
  return dernier === 'lw' ? '' : dernier;
})();

/* SANS LIEN, ON REBONDIT SUR CELUI QU'ON CONNAIT. Une app installee peut s'ouvrir sur
   `/lw/` : si ce telephone a deja joue, son lien est encore la. (Sur iOS, une app posee
   sur l'ecran d'accueil a son PROPRE stockage, separe de Safari — ce rebond ne vaut donc
   que pour elle-meme, d'ou le manifeste qui porte le secret de son cote.) */
if (!SECRET) {
  const garde = localStorage.getItem('lw_lien');
  if (garde && garde.startsWith('/lw/') && garde !== location.pathname) location.replace(garde);
}
/* LE PLUS RESSEMBLANT L'EMPORTE, ET LE SEUIL EST BAS (24 decembre 2026). Il valait 0,55
   avec une marge de 0,12 sur le second : Antoine s'est vu refuser a **0,54** — un
   centieme — sous le nom qui etait pourtant le sien. Entre le scan et la partie, la
   lumiere change, et une ressemblance de vetement ne tient pas les memes chiffres qu'en
   laboratoire (0,96 sur deux cadrages de la MEME image).
   Le reglage voulu par Antoine, et c'est le bon arbitrage pour un jeu de famille :
   **on prend celui qui ressemble le plus**, du moment qu'il depasse 0,10. Mieux vaut se
   tromper de cible de temps en temps que de ne jamais pouvoir toucher personne. */
let SEUIL_COUL = 0.10, MARGE_COUL = 0;

/* LES CAMPS, EN UN SEUL ENDROIT. Le jeu en a eu deux pendant des semaines, et « l'autre
   equipe » s'etait ecrit partout — dans le score, dans les couleurs, dans le bouton qui
   change de camp. A trois, chacune de ces formules devient fausse. Tout ce qui compte
   les equipes parcourt cette table, et le salon en tient la liste de son cote. */
const EQ = {
  rouge: { nom: 'ROUGE', cle: 'r', coul: '#e0483c', clair: '#ff7a70' },
  bleu: { nom: 'BLEU', cle: 'b', coul: '#3a7bf0', clair: '#7fa9ff' },
  /* Ni vert ni ambre : le vert dit « cible valide » dans le viseur et l'ambre annonce un
     danger. Une troisieme equipe dans ces teintes se lirait comme un etat du jeu. */
  violet: { nom: 'VIOLET', coul: '#9b6cf0', cle: 'v', clair: '#c3a4ff' },
};
const LES_EQUIPES = () => (VUE && VUE.equipes) || Object.keys(EQ);
const eqDe = (nom) => EQ[nom] || EQ.rouge;

let human = null, VUE = null, GENS = [], fluxSSE = null;
/* On reprend son identite apres un rechargement — Safari recharge la page des que le
   telephone se verrouille, et un joueur qui redevient un inconnu perdrait ses vies au
   milieu de la partie. */
let MOI = localStorage.getItem('lw_moi') || null;
/* OU L'ON EN EST, ici. Sans ca, un message du salon (« la partie commence ») faisait
   sauter l'ecran de scan : on se retrouvait en jeu sans avoir pose sa tete, donc
   intirable et incapable de viser juste. L'etape locale commande l'ecran ; l'etat du
   salon ne fait que proposer. */
let ETAPE = 'entree';
let camJeu = null, camSelfie = null, equipe = 'rouge';
/* LE ZOOM N'EST PAS QU'UN EFFET : il change la correspondance entre l'ecran et l'image.
   Toute la visee passe par `echelleVideo`, qui en tient compte — sans quoi le reticule
   designerait un point et le tir en toucherait un autre, le bug meme de decembre. */
let ZOOM = 1;
const ZOOM_VISE = 2;
let viseur = null;        /* la derniere tete vue dans le cercle */
let occupe = false;       /* une detection tourne : on n'en lance pas deux */
let enTir = false;
let audio = null;

const cfg = {
  backend: 'webgl',
  modelBasePath: 'v/',
  cacheSensitivity: 0,
  warmup: 'none',
  filter: { enabled: false },
  /* PLUS DE VISAGE DU TOUT (24 decembre 2026). Chacun tient son telephone devant soi
     pour viser : le visage d'un adversaire est donc cache par son propre appareil la
     plupart du temps, et un identifiant invisible n'est pas un identifiant. On ne charge
     meme plus les modeles — 9 Mo de moins a telecharger, et une detection au lieu de
     deux a chaque tir. */
  face: { enabled: false },
  body: { enabled: true, modelPath: 'movenet-multipose.json', maxDetected: 6, minConfidence: 0.12 },
  hand: { enabled: false }, object: { enabled: false },
  gesture: { enabled: false }, segmentation: { enabled: false },
};

/* ------------------------------------------------------------------ le salon, en JSON */
async function envoie(route, donnees) {
  const r = await fetch('api/' + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(Object.assign({ secret: SECRET, id: MOI }, donnees || {})),
  });
  const d = await r.json().catch(() => ({ ko: 'reponse illisible' }));
  if (d.ko) throw new Error(d.ko);
  return d;
}

const ETAPES = { ecrEntree: 'entree', ecrNom: 'entree', ecrHaut: 'haut',
  ecrSalon: 'salon', ecrJeu: 'jeu', ecrFin: 'fin' };

function ecran(nom) {
  ETAPE = ETAPES[nom] || ETAPE;
  for (const e of document.querySelectorAll('.ecran')) e.classList.toggle('on', e.id === nom);
}

/* Tant qu'on n'a pas pose sa tete, rien ne nous deplace. */
const occupeAScanner = () => ETAPE === 'entree' || ETAPE === 'haut';

/* ============================================================== LES BRUITS ===
 * Tout est fabrique a la volee : un fichier serait un telechargement de plus, et un
 * telephone en mode silencieux les coupe de toute facon. Un tir, c'est une hauteur qui
 * S'EFFONDRE plus un souffle — un bip de hauteur fixe sonne comme une alarme de micro-
 * ondes, c'est ce qu'il y avait avant.
 */
function sonOn() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === 'suspended') audio.resume();
  return audio;
}

function bip(freq, duree, type, vol) {
  try {
    const a = sonOn();
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.14, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + duree);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + duree);
  } catch { /* le son n'est pas une raison de ne pas jouer */ }
}

/* un souffle : du bruit blanc passe dans un filtre qui se referme */
function souffle(duree, coupe, vol) {
  try {
    const a = sonOn();
    const n = Math.floor(a.sampleRate * duree);
    const tampon = a.createBuffer(1, n, a.sampleRate);
    const d = tampon.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = a.createBufferSource(); src.buffer = tampon;
    const f = a.createBiquadFilter(); f.type = 'bandpass';
    f.frequency.setValueAtTime(coupe, a.currentTime);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, coupe / 6), a.currentTime + duree);
    const g = a.createGain(); g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + duree);
    src.connect(f); f.connect(g); g.connect(a.destination);
    src.start();
  } catch { /* idem */ }
}

/* une hauteur qui glisse : c'est ce qui fait « pyew » plutot que « bip » */
function glisse(de, vers, duree, type, vol) {
  try {
    const a = sonOn();
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sawtooth';
    o.frequency.setValueAtTime(de, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, vers), a.currentTime + duree);
    g.gain.setValueAtTime(vol || 0.16, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + duree);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + duree);
  } catch { /* idem */ }
}

const sonTir = () => { glisse(1150, 170, 0.16, 'sawtooth', 0.17); souffle(0.09, 2600, 0.1); };
const sonTouche = () => { bip(880, 0.06); setTimeout(() => bip(1480, 0.12, 'square', 0.12), 60); };
const sonRecu = () => { glisse(300, 70, 0.32, 'sawtooth', 0.2); souffle(0.22, 700, 0.12); };
/* Deux notes alternees, fort : on l'entend en courant, dos a l'ecran. */
const sonAlarme = () => {
  for (let k = 0; k < 3; k++) {
    setTimeout(() => { bip(1046, 0.12, 'square', 0.16); }, k * 320);
    setTimeout(() => { bip(784, 0.12, 'square', 0.16); }, k * 320 + 160);
  }
};
const sonVide = () => { souffle(0.05, 3800, 0.09); setTimeout(() => souffle(0.04, 2600, 0.07), 70); };
const sonCharge = () => {
  souffle(0.05, 1500, 0.1);
  setTimeout(() => souffle(0.05, 900, 0.09), 180);
  setTimeout(() => bip(620, 0.07, 'square', 0.1), RECHARGE_VUE - 120);
};

/* ------------------------------------------------------------------------ la camera */
async function camera(video, cote) {
  /* La camera avant sert a cadrer UN VISAGE : on la demande en portrait, ce qui met
     plus de pixels sur la tete. L'arriere sert au jeu, ou le champ compte plus. */
  const taille = cote === 'user'
    ? { width: { ideal: 720 }, height: { ideal: 960 } }
    : { width: { ideal: 640 }, height: { ideal: 480 } };
  const flux = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: Object.assign({ facingMode: cote }, taille),
  });
  video.srcObject = flux;
  await video.play();
  /* L'APERCU PREND LE FORMAT DE CE QUE REND LA CAMERA. Il etait fige par la place
     disponible — presque carre-portrait sur un telephone — pendant que la camera rendait
     du paysage : `object-fit: cover` en rognait plus de la MOITIE en largeur, et l'on ne
     voyait qu'un bout de la tete. Aucune constante ne pouvait regler ca, puisque chaque
     telephone rend un format different : on le lit. */
  if (video.id === 'vHaut') {
    const pose = () => {
      if (!video.videoWidth) return;
      $('#apercuH').style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
    };
    pose();
    video.addEventListener('loadedmetadata', pose, { once: true });
  }
  return flux;
}
const coupe = (flux) => { if (flux) flux.getTracks().forEach((t) => t.stop()); };

/* --------------------------------------------------- reconnaitre : la seule vraie regle */
/* ====================================================== LA COULEUR D'UN TORSE ===
 * De dos, il n'y a pas de visage — et c'est pourtant de dos qu'on se fait avoir dans un
 * jeu de tir. Ce qui reste visible sous tous les angles, c'est le VETEMENT : un pull
 * bleu est bleu devant comme derriere. On en garde une signature de couleurs (un
 * histogramme), prise au moment du scan, et elle nomme les dos.
 *
 * Ce n'est volontairement pas un modele : quelques milliers de pixels lus a la main
 * coutent une fraction de milliseconde, la ou tout reseau couterait plus que la
 * detection elle-meme.
 */
/* LA CLARTE COMPTE AUSSI POUR LES COULEURS, et pas seulement pour les gris. Mesure du
   30 decembre : un rouge vif et un bordeaux rendaient la MEME signature — 1,00 — parce
   que seule leur teinte etait retenue. C'est le cas qu'Antoine decrit (« ca hesite entre
   Capou et Fk, 50 % chacun ») : deux t-shirts de meme famille, l'un clair l'autre
   sombre, etaient litteralement indistinguables.
   Elle reste RELATIVE A LA SCENE, comme pour les gris : un pull sombre reste sombre a
   l'ombre comme au soleil, puisque toute la piece s'assombrit avec lui. */
const TEINTES = 12, SATS = 2, CLARTES = 3, GRIS = 3;
const COUL_N = TEINTES * SATS * CLARTES + GRIS;

/* ============================== LA LUMIERE DE LA PIECE, MESUREE A PART ===
 * Un pull rouge au soleil et le meme pull a l'ombre ne rendent pas les memes nombres :
 * tout est multiplie par l'eclairage, et la teinte elle-meme derive si la lumiere est
 * chaude ou froide. On mesure donc la lumiere AMBIANTE sur l'image entiere (la moyenne
 * de la scene, dite « monde gris ») et on divise chaque pixel par elle. Ce qui reste,
 * c'est la couleur du vetement RELATIVEMENT a sa scene — et ca, ca ne bouge plus quand
 * on passe de l'ombre au soleil.
 *
 * La moyenne se prend sur TOUTE l'image, jamais sur le torse seul : un torse uni est sa
 * propre moyenne, le normaliser par lui-meme rendrait du gris a tous les coups.
 */
function refLumiere(ctx) {
  const c = ctx.canvas;
  if (!c || !c.width || !c.height) return [1, 1, 1];
  let px;
  try { px = ctx.getImageData(0, 0, c.width, c.height).data; } catch { return [1, 1, 1]; }
  let r = 0, v = 0, b = 0, n = 0;
  const pas = Math.max(4, Math.round(Math.sqrt((c.width * c.height) / 4000))) * 4;
  for (let i = 0; i < px.length; i += pas) { r += px[i]; v += px[i + 1]; b += px[i + 2]; n++; }
  if (!n) return [1, 1, 1];
  const moy = [r / n, v / n, b / n];
  const gris = (moy[0] + moy[1] + moy[2]) / 3 || 1;
  /* On ramene la moyenne a 1 : seules les PROPORTIONS entre canaux nous interessent,
     pas le niveau general — sinon on effacerait aussi le clair et le sombre. Le niveau,
     lui, est rendu a part : il sert de reference pour dire si un vetement est clair ou
     sombre DANS SA SCENE. */
  /* CORRECTION PARTIELLE (exposant < 1). A pleine force, une image qui ne contient QUE
     le vetement — un adversaire colle a l'objectif — est sa propre reference : on la
     ramene au gris et toutes les couleurs se valent (mesure : bleu et rouge a 1,00).
     Aux trois quarts, l'eclairage est compense sans que la couleur s'efface. */
  const FORCE = 0.75;
  const prop = moy.map((x) => Math.pow(Math.max(0.25, Math.min(4, (x || gris) / gris)), FORCE));
  prop.lum = Math.max(0.04, gris / 255);
  return prop;
}

function signatureCouleur(ctx, rect, ref) {
  /* LA ZONE DOIT ETRE DANS L'IMAGE, et pas qu'un peu. Mesure du 24 decembre : en selfie
     serre, la zone calculee sous le menton commencait a y=638 sur un cadre de 640 — donc
     dehors. `getImageData` rendait deux pixels de bordure, et deux selfies pris devant
     des murs de couleurs differentes donnaient la MEME signature : elle ne contenait ni
     le mur ni le vetement. On la borne, et on refuse ce qui depasse trop. */
  const toile = ctx.canvas || { width: 0, height: 0 };
  const demande = Math.round(rect[2]) * Math.round(rect[3]);
  const x = Math.max(0, Math.round(rect[0])), y = Math.max(0, Math.round(rect[1]));
  const l = Math.min(Math.round(rect[2]), toile.width - x);
  const h = Math.min(Math.round(rect[3]), toile.height - y);
  if (l < 6 || h < 6) return null;
  if (demande > 0 && (l * h) / demande < 0.5) return null;   /* plus de moitie dehors */
  let px;
  try { px = ctx.getImageData(x, y, l, h).data; } catch { return null; }
  const amb = ref || refLumiere(ctx);
  const bac = new Array(COUL_N).fill(0);
  let n = 0, somme = 0;
  const pas = Math.max(1, Math.round(Math.sqrt((l * h) / 1800)));   /* ~1800 pixels suffisent */
  const vus = [];
  for (let j = 0; j < h; j += pas) {
    for (let i = 0; i < l; i += pas) {
      const k = (j * l + i) * 4;
      /* chaque canal divise par la lumiere ambiante : c'est la correction d'eclairage */
      const r = px[k] / 255 / amb[0], v = px[k + 1] / 255 / amb[1], b = px[k + 2] / 255 / amb[2];
      const max = Math.max(r, v, b), min = Math.min(r, v, b), d = max - min;
      let t = 0;
      if (d > 0.0001) {
        if (max === r) t = ((v - b) / d + 6) % 6;
        else if (max === v) t = (b - r) / d + 2;
        else t = (r - v) / d + 4;
        t /= 6;
      }
      const sat = max ? d / max : 0;
      vus.push([t, sat, max]);
      somme += max;
      n++;
    }
  }
  if (n < 40) return null;
  /* LA CLARTE SE MESURE CONTRE LA SCENE, PAS CONTRE LE VETEMENT. Premiere version : la
     moyenne de la ZONE — or un vetement uni est sa propre moyenne, tous ses pixels
     valaient donc 1, et **toutes les couleurs peu saturees tombaient dans la meme
     case**. Mesure : un gris-bleu et un kaki rendaient la meme signature (1,00). Contre
     la moyenne de l'IMAGE, un pull sombre reste sombre et un pull clair reste clair —
     y compris a l'ombre, puisque toute la scene s'assombrit avec lui. */
  const moyClair = amb.lum || (somme / n) || 1;
  for (const [t, sat, max] of vus) {
    /* PAS DE BASCULE FRANCHE ENTRE « COULEUR » ET « GRIS ». Avec un seuil, un gris-bleu
       photographie au soleil tombait du cote couleur et le MEME a l'ombre du cote gris —
       zero ressemblance, mesure a l'appui. La cause n'est pas le reglage : dans les tons
       sombres, les trois canaux se rapprochent (8 bits, l'arrondi mange les ecarts) et
       la saturation chute mecaniquement. On repartit donc chaque pixel ENTRE les deux
       selon sa saturation : a 0,19 il est couleur aux trois quarts, a 0,12 a moitie, et
       deux photos du meme vetement restent voisines au lieu de s'opposer. */
    const chroma = Math.max(0, Math.min(1, (sat - 0.05) / 0.2));
    if (chroma < 1) {
      /* la clarte, elle aussi, s'etale sur deux cases : la frontiere entre « sombre » et
         « moyen » ne doit pas valoir une difference de personne */
      const clair = max / moyClair;
      const pos = Math.max(0, Math.min(GRIS - 1.001, (clair - 0.4) / 0.6));
      const bas = Math.floor(pos), part = pos - bas;
      bac[TEINTES * SATS * CLARTES + bas] += (1 - chroma) * (1 - part);
      bac[TEINTES * SATS * CLARTES + Math.min(GRIS - 1, bas + 1)] += (1 - chroma) * part;
    }
    if (chroma > 0) {
      /* ON ETALE SUR LES CASES VOISINES. Deux photos de la meme chemise tombent souvent
         de part et d'autre d'une frontiere de case ; sans cet etalement, deux couleurs a
         un degre l'une de l'autre ne se ressemblent pas du tout. La clarte s'etale de
         meme, et pour la meme raison : une frontiere nette fabriquerait le probleme
         qu'on vient de corriger ailleurs. */
      const it = Math.min(TEINTES - 1, Math.floor(t * TEINTES));
      const is = sat < 0.55 ? 0 : 1;
      /* L'ECHELLE EST LOGARITHMIQUE, et ce n'est pas un raffinement : en lineaire, tout
         ce qui est plus lumineux que la piece tombait dans la meme case, et un rouge vif
         restait a 0,92 d'un bordeaux. En doublements de luminosite — moitie moins,
         autant, deux fois plus — les deux se separent enfin. Une division par deux de
         TOUTE la scene ne change rien au rapport, donc l'ombre reste sans effet. */
      const pos = Math.max(0, Math.min(CLARTES - 1.001,
        Math.log2(Math.max(0.05, max / moyClair)) + 1));
      const bas = Math.floor(pos), part = pos - bas;
      const g = (dt, ds, poids) => {
        const tt = (it + dt + TEINTES) % TEINTES;
        const ss = Math.max(0, Math.min(SATS - 1, is + ds));
        const base = (tt * SATS + ss) * CLARTES;
        bac[base + bas] += chroma * poids * (1 - part);
        bac[base + Math.min(CLARTES - 1, bas + 1)] += chroma * poids * part;
      };
      g(0, 0, 0.6); g(-1, 0, 0.14); g(1, 0, 0.14); g(0, -1, 0.06); g(0, 1, 0.06);
    }
  }
  const total = bac.reduce((a, b) => a + b, 0) || 1;
  return bac.map((c) => +(c / total).toFixed(4));
}

/* Intersection d'histogrammes : 1 = les memes couleurs dans les memes proportions. */
function ressemblanceCouleur(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.min(a[i], b[i]);
  return s;
}

/* ========================= OU L'ON EST, ET QUI ON PEUT VISER ===
 * Un filtre GROSSIER, et il faut le dire d'emblee : ces capteurs ne departagent pas deux
 * personnes cote a cote. La boussole derive de 20 a 40 degres en interieur — 1,5 m
 * d'ecart a quatre metres, soit la distance meme entre deux joueurs — et le GPS annonce
 * 3 a 5 m en plein ciel, 10 a 20 sous un toit. Leur seul emploi honnete est d'ecarter
 * l'ABSURDE : on ne touche pas quelqu'un qui est a l'autre bout du jardin, ou derriere
 * soi, meme si son t-shirt ressemble.
 *
 * REGLE DE CONDUITE : quand on ne sait pas, on n'ecarte rien. Position trop vieille,
 * absente, trop imprecise pour la distance en jeu — le filtre se tait. Un capteur qui
 * doute ne doit jamais empecher de jouer.
 */
const PORTEE_M = 30;       /* au-dela, on ne vise plus personne : large pour un jardin */
const CONE_DEG = 75;       /* demi-angle accepte : champ de la camera + derive de boussole */
const OU_FRAIS = 30000;    /* une position plus vieille que ca ne dit plus rien */

const rad = (d) => (d * Math.PI) / 180;

function distanceM(a, b) {
  const R = 6371000;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const x = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

function capVers(a, b) {
  const dLon = rad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat))
    - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

const ecartCap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/* Rend `true` des qu'un doute subsiste : c'est un filtre d'exclusion, pas une preuve. */
function visable(moi, autre, maintenant) {
  if (!moi || !autre || !moi.ou || !autre.ou) return true;
  const t = maintenant || Date.now();
  if (t - moi.ou.quand > OU_FRAIS || t - autre.ou.quand > OU_FRAIS) return true;
  const d = distanceM(moi.ou, autre.ou);
  const marge = (moi.ou.prec || 100) + (autre.ou.prec || 100);
  /* TROP LOIN, meme en lui pretant toute la marge d'erreur des deux telephones. */
  if (d - marge > PORTEE_M) return false;
  /* L'ANGLE NE VAUT QUE SI LA POSITION EST PLUS FINE QUE LA DISTANCE. A deux metres avec
     dix metres d'incertitude, la direction est un tirage au sort : on se tait. */
  if (typeof moi.ou.cap !== 'number' || !(d > marge)) return true;
  const flou = Math.atan2(marge, Math.max(1, d)) * 180 / Math.PI;
  if (flou > 50) return true;
  return ecartCap(moi.ou.cap, capVers(moi.ou, autre.ou)) <= CONE_DEG + flou;
}

/* ============== UN NOM NE PEUT DESIGNER QU'UN SEUL CORPS ===
 * Chaque corps etait nomme dans son coin : deux personnes a l'ecran pouvaient donc
 * revendiquer le meme joueur, et c'est exactement la que la reconnaissance se trompe —
 * celui qu'on vise ressemble a Lea a 0,50, le voisin lui ressemble a 0,80, et c'est
 * pourtant le premier qui recoit le nom.
 *
 * On resout donc les corps ENSEMBLE : on classe toutes les paires (corps, joueur) par
 * ressemblance et on sert la meilleure d'abord, en retirant au fur et a mesure le corps
 * et le joueur deja pris. Celui qu'on vise herite alors de son MEILLEUR choix encore
 * libre — pas d'un nom que son voisin porte mieux que lui.
 *
 * Antoine proposait un controle par GPS et boussole. Les chiffres s'y opposent : la
 * boussole derive de 20 degres en interieur, ce qui deplace la visee de 1,5 m a quatre
 * metres — la distance meme entre deux joueurs cote a cote —, et le GPS les place tous
 * au meme endroit (3 a 5 m en plein ciel, 10 a 20 sous un toit). Le capteur ne
 * trancherait donc pas le cas a trancher. L'exclusivite, elle, ne coute rien et porte
 * precisement sur ce cas.
 */
/* L'ANGLE DEPARTAGE, IL NE TRANCHE PAS. Quand deux vetements se ressemblent — « ca
 * hesite entre Capou et Fk, 50 % chacun » — la direction ou l'on vise est ce qui reste.
 * Elle entre donc comme un BONUS, jamais comme un filtre : au mieux douze centiemes,
 * de quoi separer deux candidats a egalite, pas de quoi renverser un ecart franc. Et
 * elle ne compte que si la position est plus fine que la distance en jeu — sinon elle
 * vaut zero pour tout le monde, ce qui ne change rien. */
function bonusAngle(moi, autre) {
  if (!moi?.ou || !autre?.ou || typeof moi.ou.cap !== 'number') return 0;
  const d = distanceM(moi.ou, autre.ou);
  const marge = (moi.ou.prec || 100) + (autre.ou.prec || 100);
  if (!(d > marge)) return 0;
  const flou = Math.atan2(marge, Math.max(1, d)) * 180 / Math.PI;
  if (flou > 50) return 0;
  const ec = ecartCap(moi.ou.cap, capVers(moi.ou, autre.ou));
  return 0.12 * Math.max(0, 1 - ec / (CONE_DEG + flou));
}

function affecteCouleurs(sigs, gens, moi) {
  const paires = [];
  for (let i = 0; i < sigs.length; i++) {
    if (!sigs[i]) continue;
    for (const g of gens) {
      if (!g.couleur) continue;
      const brut = ressemblanceCouleur(sigs[i], g.couleur);
      if (brut < SEUIL_COUL) continue;
      const vu = (VUE?.joueurs || []).find((j) => j.id === g.id);
      paires.push({ i, g, s: brut + (moi ? bonusAngle(moi, vu) : 0), brut });
    }
  }
  paires.sort((a, b) => b.s - a.s);
  const parCorps = new Array(sigs.length).fill(null);
  const prisCorps = new Set(), prisGens = new Set();
  for (const p of paires) {
    if (prisCorps.has(p.i) || prisGens.has(p.g.id)) continue;
    prisCorps.add(p.i); prisGens.add(p.g.id);
    parCorps[p.i] = { id: p.g.id, nom: p.g.nom, s: p.brut, sur: true };
  }
  return parCorps;
}

function nommeParCouleur(sig) {
  if (!sig) return null;
  /* ON NE COMPARE QU'AUX JOUEURS ENCORE LA. La liste des couleurs est chargee une fois
     et relue quand le salon le signale ; entre deux, elle peut contenir des partis. Or
     un parti reste un CANDIDAT : quelqu'un qui a essaye plusieurs pseudos se retrouve
     present cinq fois avec le meme t-shirt, ses doubles se volent la marge, et plus
     personne ne peut le toucher. `VUE.joueurs` est, lui, toujours a jour. */
  const ici = new Set((VUE?.joueurs || []).map((j) => j.id));
  const notes = GENS.filter((g) => g.couleur && (!ici.size || ici.has(g.id))).map((g) => ({
    id: g.id, nom: g.nom, s: ressemblanceCouleur(sig, g.couleur),
  })).sort((a, b) => b.s - a.s);
  const [un, deux] = notes;
  if (!un) return null;
  return { id: un.id, nom: un.nom, s: un.s, second: deux ? deux.s : 0,
    sur: un.s >= SEUIL_COUL && (!MARGE_COUL || !deux || un.s - deux.s >= MARGE_COUL) };
}

/* Le torse d'un corps detecte : entre les epaules et les hanches quand on les voit,
   sinon la tranche haute de la boite. On RETRECIT de part et d'autre — les bords d'une
   boite contiennent le decor, et le decor est le meme pour tout le monde. */
function torseDuCorps(corps) {
  const pt = (nom) => (corps.keypoints || []).find((k) => k.part === nom);
  const eg = pt('leftShoulder'), ed = pt('rightShoulder'), hg = pt('leftHip'), hd = pt('rightHip');
  const bon = (k) => k && k.score > 0.25;
  if (bon(eg) && bon(ed)) {
    const xs = [eg.position[0], ed.position[0]], ys = [eg.position[1], ed.position[1]];
    const haut = Math.min(...ys);
    const bas = (bon(hg) || bon(hd))
      ? Math.max(bon(hg) ? hg.position[1] : 0, bon(hd) ? hd.position[1] : 0)
      : haut + Math.abs(xs[0] - xs[1]) * 1.4;
    const g = Math.min(...xs), d = Math.max(...xs), large = d - g;
    return [g + large * 0.18, haut + (bas - haut) * 0.1, large * 0.64, (bas - haut) * 0.8];
  }
  const [bx, by, bl, bh] = corps.box;
  return [bx + bl * 0.25, by + bh * 0.22, bl * 0.5, bh * 0.3];
}

let RECHARGE_VUE = 2200;  /* le salon dit la vraie duree ; valeur d'attente en attendant */

/* ================================================== CE QUE LE RETICULE DESIGNE ===
 * Le cercle de visee est au CENTRE DE L'ECRAN, les boites sont en pixels video, et
 * `object-fit: cover` recadre : il faut convertir, sinon la hitbox est decalee — le bug
 * meme de l'original.
 *
 * ET LA DISTANCE SE MESURE A LA BOITE, PAS A SON CENTRE. Premiere version : le reticule
 * « touchait » une tete des qu'il etait a moins de `r + la moitie de sa largeur` de son
 * centre — soit 120 px pour une tete proche. Deux personnes dans l'image etaient donc
 * TOUTES LES DEUX dans le viseur, et comme on prenait ensuite la plus GROSSE, viser
 * quelqu'un tirait sur son voisin. C'est ce qu'Antoine a vu : « viser un inconnu touche
 * l'autre equipe ». On exige maintenant que le reticule soit POSE SUR la tete. */
function echelleVideo(video, canvas) {
  /* `cover` agrandit par le plus grand des deux rapports ; prendre la hauteur seule
     donnait un rayon faux des que la video etait rognee en largeur. Le zoom de visee
     s'y multiplie : a x2, un pixel d'image occupe deux pixels d'ecran, donc le cercle
     de visee couvre deux fois moins d'image — c'est tout l'interet. */
  const l = video.clientWidth || canvas.width, h = video.clientHeight || canvas.height;
  return (Math.max(l / canvas.width, h / canvas.height) || 1) * ZOOM;
}

function ecartAuReticule(box, video, canvas) {
  const cx = canvas.width / 2, cy = canvas.height / 2;
  const dx = Math.max(box[0] - cx, 0, cx - (box[0] + box[2]));
  const dy = Math.max(box[1] - cy, 0, cy - (box[1] + box[3]));
  return Math.hypot(dx, dy);           /* 0 = le reticule est SUR la tete */
}

function sousLeViseur(box, video, canvas) {
  const r = 39 / echelleVideo(video, canvas);   /* les 39 px du cercle, en pixels video */
  return ecartAuReticule(box, video, canvas) <= r;
}

function distanceAuCentre(box, canvas) {
  const cx = canvas.width / 2, cy = canvas.height / 2;
  return Math.hypot(box[0] + box[2] / 2 - cx, box[1] + box[3] / 2 - cy);
}

/* Et quand plusieurs tetes passent quand meme : la PLUS PROCHE DU RETICULE, jamais la
   plus grosse — une personne plus pres de la camera n'est pas celle qu'on vise.
   DEUX CLES, et la seconde n'est pas un detail : une tete large peut CONTENIR le
   reticule (ecart nul) alors qu'on visait la petite tete juste derriere, elle aussi a
   ecart nul. On departage alors par le centre, qui dit laquelle on regarde vraiment. */
function laVisee(faces, video, canvas) {
  const dans = faces.filter((f) => sousLeViseur(f.box, video, canvas));
  dans.sort((a, b) => (ecartAuReticule(a.box, video, canvas) - ecartAuReticule(b.box, video, canvas))
    || (distanceAuCentre(a.box, canvas) - distanceAuCentre(b.box, canvas)));
  return dans[0] || null;
}



/* ---------------------------------------------------------------- la boucle de visee */
async function boucle() {
  const V = $('#vJeu'), C = $('#marques');
  /* LE SOLO NE DETECTE RIEN : pas de corps a trouver, pas de visage a nommer. La boucle
     ne fait plus que dessiner, et le jeu va a la vitesse de l'ecran. */
  if (typeof ROBO !== 'undefined' && ROBO.on) {
    const l = Math.round(V.clientWidth || C.width), h = Math.round(V.clientHeight || C.height);
    if (C.width !== l || C.height !== h) { C.width = l; C.height = h; }
    const t = performance.now();
    roboSansCapteurs(Math.min(0.05, (t - (ROBO.dernier || t)) / 1000));
    roboTic(t);
    roboDessine(C.getContext('2d'), l, h);
    $('#croix').classList.toggle('vise', !!roboVise(l, h));
    requestAnimationFrame(boucle);
    return;
  }
  if (!camJeu || !human || VUE?.phase !== 'partie') { requestAnimationFrame(boucle); return; }
  if (occupe || enTir) { requestAnimationFrame(boucle); return; }
  if (!V.videoWidth) { requestAnimationFrame(boucle); return; }
  if (C.width !== V.videoWidth) { C.width = V.videoWidth; C.height = V.videoHeight; }

  occupe = true;
  let r = null;
  try { r = await human.detect(V); } catch { /* une image sautee n'est pas une panne */ }
  occupe = false;

  const X = C.getContext('2d');
  X.clearRect(0, 0, C.width, C.height);
  const corps = r?.body || [];
  const vise = laVisee(corps, V, C);
  viseur = vise;
  /* LA VIE DES AUTRES SE LIT EN CONTINU, et c'est la couleur qui le permet : nommer par
     le vetement, c'est lire quelques milliers de pixels — une fraction de milliseconde,
     la ou un descripteur de visage couterait 1,8 s par image. Le visage reste pour le
     TIR, ou il faut etre sur ; ici il ne s'agit que d'ecrire un nom au-dessus d'un dos. */
  const px = pixelsDe(V);
  /* Les etiquettes aussi passent par l'affectation exclusive : voir deux fois le meme
     prenom au-dessus de deux personnes, c'est le symptome visible de l'erreur qu'on
     vient de corriger au tir. */
  let noms = [];
  let sigs = [];
  let gens = [];
  if (px) {
    const ici = new Set((VUE?.joueurs || []).map((j) => j.id));
    gens = GENS.filter((g) => g.couleur && (!ici.size || ici.has(g.id)));
    const amb = refLumiere(px);
    sigs = corps.map((b) => signatureCouleur(px, torseDuCorps(b), amb));
    noms = affecteCouleurs(sigs, gens, VUE?.joueurs.find((j) => j.id === MOI));
  }
  corps.forEach((b, i) => {
    const dedans = b === vise;
    X.lineWidth = dedans ? 4 : 2;
    X.strokeStyle = dedans ? '#36c08a' : '#ffffff33';
    X.strokeRect(b.box[0], b.box[1], b.box[2], b.box[3]);
    b.qui = noms[i] || null;
    if (DIAG) diagnostique(X, b, sigs[i], gens);
  });
  if (DIAG) panneauDiag(sigs, gens, vise ? corps.indexOf(vise) : -1);
  etiquettes(corps, V, C);
  $('#croix').classList.toggle('vise', !!viseur);
  requestAnimationFrame(boucle);
}

/* Un canvas de travail, garde d'une image a l'autre : en creer un par tour de boucle
   ferait travailler le ramasse-miettes soixante fois par seconde. */
let PIX = null;
function pixelsDe(video) {
  if (!video.videoWidth) return null;
  if (!PIX) PIX = document.createElement('canvas');
  if (PIX.width !== video.videoWidth) { PIX.width = video.videoWidth; PIX.height = video.videoHeight; }
  const x = PIX.getContext('2d', { willReadFrequently: true });
  x.drawImage(video, 0, 0);
  return x;
}

/* Les boites sont en pixels video, les etiquettes en pixels d'ecran : `cover` agrandit
   par le plus grand des deux rapports et CENTRE le reste. */
function versEcran(x, y, video, canvas) {
  const l = video.clientWidth || canvas.width, h = video.clientHeight || canvas.height;
  const e = Math.max(l / canvas.width, h / canvas.height) || 1;
  return [x * e + (l - canvas.width * e) / 2, y * e + (h - canvas.height * e) / 2];
}

function etiquettes(corps, video, canvas) {
  const hote = $('#etiquettes');
  const vivants = [];
  for (const b of corps) {
    if (!b.qui || !b.qui.sur) continue;
    const j = VUE?.joueurs.find((p) => p.id === b.qui.id);
    if (!j || j.id === MOI) continue;
    const [ex, ey] = versEcran(b.box[0] + b.box[2] / 2, b.box[1], video, canvas);
    vivants.push({ j, ex, ey });
  }
  /* on reconstruit, mais seulement quand la liste CHANGE : reecrire le HTML a chaque
     image ferait clignoter le texte. */
  const cle = vivants.map((v) => v.j.id + v.j.vies + (v.j.vivant ? 1 : 0)).join('|');
  if (cle !== hote.dataset.cle) {
    hote.dataset.cle = cle;
    hote.innerHTML = vivants.map((v) => `<div class="eti ${eqDe(v.j.equipe).cle}${v.j.vivant ? '' : ' mort'}" data-id="${v.j.id}">
      <b>${v.j.nom}</b><span>${Array.from({ length: VUE.vies }, (_, i) => `<i class="${i < v.j.vies ? 'plein' : ''}"></i>`).join('')}</span></div>`).join('');
  }
  /* `cover` ROGNE les cotes : un corps vu au bord de l'image video tombe hors de l'ecran,
     et son etiquette avec lui. On la retient au bord plutot que de la laisser partir —
     une vie a moitie lisible vaut mieux qu'une vie invisible. */
  const large = video.clientWidth || canvas.width, haut = video.clientHeight || canvas.height;
  for (const v of vivants) {
    const e = hote.querySelector(`[data-id="${v.j.id}"]`);
    if (!e) continue;
    e.style.left = Math.round(Math.min(Math.max(v.ex, 44), large - 44)) + 'px';
    e.style.top = Math.round(Math.min(Math.max(v.ey - 6, 30), haut - 40)) + 'px';
  }
}

/* ======================================== VOIR CE QUE LE TELEPHONE VOIT ===
 * « Les personnes detectees sont toujours mauvaises » ne se corrige pas en devinant. Ce
 * mode montre les trois choses qui peuvent clocher, et elles demandent des reponses
 * differentes :
 *   — LA ZONE lue (rectangle jaune) : si elle tombe sur le mur ou le pantalon, c'est le
 *     reperage du torse qu'il faut revoir, pas les couleurs ;
 *   — LA COULEUR lue (la pastille), comparee a celle qu'on voit du vetement ;
 *   — LES DEUX MEILLEURS candidats avec leurs scores : s'ils sont a 0,40 et 0,38, deux
 *     joueurs se ressemblent trop ; si le bon est a 0,15, c'est la prise qui est ratee.
 */
let DIAG = false;

function diagnostique(X, corps, sig, gens) {
  const z = torseDuCorps(corps);
  X.setLineDash([6, 4]);
  X.lineWidth = 2;
  X.strokeStyle = '#ffd27a';
  X.strokeRect(z[0], z[1], z[2], z[3]);
  X.setLineDash([]);
  if (!sig) return;
  const notes = gens.map((g) => ({ nom: g.nom, s: ressemblanceCouleur(sig, g.couleur) }))
    .sort((a, b) => b.s - a.s).slice(0, 2);
  X.fillStyle = '#ffd27a';
  X.font = '600 20px sans-serif';
  const texte = notes.map((n) => `${n.nom} ${n.s.toFixed(2)}`).join(' · ') || 'personne';
  X.fillText(texte, corps.box[0], corps.box[1] + corps.box[3] + 24);
  /* la couleur lue, en gros : on la compare d'un coup d'oeil au vrai vetement */
  const i = sig.indexOf(Math.max(...sig));
  X.fillStyle = teinteLue(i);
  X.fillRect(corps.box[0], corps.box[1] + corps.box[3] + 32, 26, 26);
}

/* LE PANNEAU. Trois lignes, trois questions auxquelles un rate peut repondre :
 *   — le VETEMENT ressemble-t-il, et de combien (en %, le meilleur et le suivant) ;
 *   — le filtre d'ANGLE a-t-il ecarte quelqu'un, ou s'est-il tu faute de precision ;
 *   — le filtre de POSITION a-t-il ecarte quelqu'un, et a quelle distance.
 * Chacune renvoie a une correction differente — c'est pour ca qu'elles sont separees.
 */
function panneauDiag(sigs, gens, iVise) {
  const moi = VUE?.joueurs.find((j) => j.id === MOI);
  const lignes = [];
  const pc = (x) => Math.round(x * 100) + '%';

  /* OU JE SUIS, EN TETE. Tout le reste en decoule — distances aux mines, filtre de
     position, filtre d'angle — et quand ces trois-la se comportent bizarrement, la
     premiere chose a regarder est la ligne du dessus : des coordonnees figees, une
     marge de vingt metres ou un cap absent expliquent la moitie des surprises. */
  if (moi?.ou) {
    /* L'AGE SE CALCULE ENTRE DEUX HEURES DU SALON (`maintenant` et `quand`) : melanger
       l'horloge du telephone a celle du serveur donnait un age faux de plusieurs
       secondes, voire negatif. */
    const age = Math.max(0, Math.round(((VUE.maintenant || 0) - moi.ou.quand) / 1000));
    const depuis = ouDernier ? Math.round((Date.now() - ouDernier) / 1000) : null;
    /* LES QUATRE DERNIERS CHIFFRES, ET RIEN D'AUTRE. Les premiers ne changent jamais
       — on joue dans une cour, pas sur un continent — et ils rendaient illisible le
       seul endroit ou il se passe quelque chose : la fin du nombre. Une unite du
       dernier chiffre vaut onze centimetres. */
    const court = (v) => v.toFixed(6).slice(-4);
    lignes.push(`<b>gps</b> …${court(moi.ou.lat)}, …${court(moi.ou.lon)}`
      + ` <span class="mou">±${Math.round(moi.ou.prec)} m`
      + `${typeof moi.ou.cap === 'number' ? ` · cap ${Math.round(moi.ou.cap)}°` : ' · sans cap'}</span>`
      /* LE BRUIT MESURE, pas celui que le telephone annonce : l'ecart reel entre ses
         dernieres mesures. C'est lui qui dit si une distance veut dire quelque chose —
         immobile, un telephone oscille couramment de cinq metres. */
      + `${moi.bruit === null || moi.bruit === undefined ? ''
        : ` <span class="${moi.bruit > 4 ? 'non' : 'mou'}">bouge de ${moi.bruit} m sur place</span>`}`
      /* LA MEDIANE A SA LIGNE : c'est elle qui sert a toutes les distances, et la voir
         a cote de la brute montre d'un coup d'oeil ce que le lissage absorbe. */
      + `<br><b>médiane</b> ${moi.lisse
        ? `…${court(moi.lisse.lat)}, …${court(moi.lisse.lon)}`
        : '<span class="mou">pas encore</span>'}`
      /* Une ligne courte, avec son propre libelle : enchainee a la precedente, elle
         passait a la ligne et le « suivi arrete » flottait au-dessus du reste. */
      + `<br><b>mesures</b> ${ouPoints}`
      + ` <span class="mou">· reçue ${depuis === null ? '—' : depuis + ' s'}</span>`
      + ` <span class="${age > 10 ? 'non' : 'mou'}">· envoyée ${age} s</span>`
      + `${ouSuivi ? '' : ' <span class="non">· arrêté</span>'}`
      + `${ouErreur ? ` <span class="non">· ${ouErreur}</span>` : ''}`);
  } else {
    lignes.push(`<b>gps</b> <span class="non">aucune position</span>`
      + ` <span class="mou">· suivi ${ouSuivi ? 'actif' : '<b class="non">arrêté</b>'}`
      + `${ouErreur ? ' · ' + ouErreur : ''}</span>`
      + (MON_OU && typeof MON_OU.cap === 'number' ? ` <span class="mou">(cap ${Math.round(MON_OU.cap)}°)</span>` : ''));
  }

  const sig = iVise >= 0 ? sigs[iVise] : null;
  if (sig && gens.length) {
    const notes = gens.map((g) => ({ nom: g.nom, s: ressemblanceCouleur(sig, g.couleur) }))
      .sort((a, b) => b.s - a.s);
    const un = notes[0], deux = notes[1];
    const classe = un.s >= SEUIL_COUL ? 'oui' : 'non';
    lignes.push(`<b>vêtement</b> <span class="${classe}">${un.nom} ${pc(un.s)}</span>`
      + (deux ? ` · ${deux.nom} ${pc(deux.s)}` : '')
      + `  <span class="mou">(seuil ${pc(SEUIL_COUL)})</span>`);
  } else {
    lignes.push(`<b>vêtement</b> <span class="mou">${sigs.length ? 'rien dans le viseur' : 'aucun corps vu'}</span>`);
  }

  /* On detaille sur l'adversaire le plus proche : c'est celui qu'on essaie de toucher. */
  const autres = (VUE?.joueurs || []).filter((j) => j.id !== MOI && j.ou && moi?.ou);
  const avec = autres.map((j) => ({ j, d: distanceM(moi.ou, j.ou) })).sort((a, b) => a.d - b.d)[0];
  if (!moi?.ou) {
    lignes.push('<b>position</b> <span class="mou">pas de GPS — aucun filtre</span>');
    lignes.push('<b>angle</b> <span class="mou">—</span>');
  } else if (!avec) {
    lignes.push(`<b>position</b> <span class="mou">personne d'autre n'a de position</span>`);
    lignes.push(`<b>angle</b> <span class="mou">—</span> <span class="mou">±${Math.round(moi.ou.prec)} m</span>`);
  } else {
    const marge = (moi.ou.prec || 100) + (avec.j.ou.prec || 100);
    const garde = visable(moi, avec.j);
    lignes.push(`<b>position</b> <span class="${garde ? 'oui' : 'non'}">${avec.j.nom} à ${Math.round(avec.d)} m`
      + ` ±${Math.round(marge)} m</span> ${garde ? 'gardé' : 'écarté'} <span class="mou">(max ${PORTEE_M} m)</span>`);
    const flou = Math.atan2(marge, Math.max(1, avec.d)) * 180 / Math.PI;
    if (typeof moi.ou.cap !== 'number') lignes.push('<b>angle</b> <span class="mou">pas de boussole</span>');
    else if (!(avec.d > marge) || flou > 50) {
      lignes.push(`<b>angle</b> <span class="mou">trop flou (±${Math.round(flou)}°) — filtre inactif</span>`);
    } else {
      const ec = Math.round(ecartCap(moi.ou.cap, capVers(moi.ou, avec.j.ou)));
      lignes.push(`<b>angle</b> <span class="${ec <= CONE_DEG + flou ? 'oui' : 'non'}">${ec}°</span>`
        + ` <span class="mou">(cône ${Math.round(CONE_DEG + flou)}°)</span>`);
    }
  }
  /* LES MINES, EN DIRECT. Une ligne par mine posee : a quelle distance on en est, si
     elle dort ou si elle est amorcee, et — quand elle ne peut pas partir — POURQUOI.
     C'est le salon qui calcule la distance : lui seul a les positions, et envoyer les
     coordonnees donnerait la carte des pieges adverses. */
  for (const m of (moi?.mines || [])) {
    const etat = m.amorcee ? '<span class="non">amorcée</span>'
      : (m.pourquoi === 'prête' ? '<span class="oui">prête</span>' : `<span class="mou">${m.pourquoi}</span>`);
    /* le nom sort du libelle : « mine Capou » dans une colonne de 74 px passait a la
       ligne, et une liste de mines qui se dedouble ne se lit plus */
    lignes.push(`<b>mine</b> ${m.de} · ${m.d === null ? '—' : m.d + ' m'} · ${etat}`);
  }
  if (!(moi?.mines || []).length) lignes.push('<b>mines</b> <span class="mou">aucune posée</span>');
  $('#panDiag').innerHTML = lignes.join('<br>');
}

/* Meme traduction que celle du salon pour les pastilles du vestiaire : case dominante de
   l'histogramme vers une couleur qu'on peut regarder. */
function teinteLue(i) {
  const chroma = TEINTES * SATS * CLARTES;
  if (i >= chroma) { const v = [40, 130, 225][i - chroma]; return `rgb(${v},${v},${v})`; }
  const clair = i % CLARTES;
  const j = Math.floor(i / CLARTES);
  const t = Math.floor(j / SATS) / TEINTES, sat = (j % SATS) ? 0.85 : 0.45;
  const l = [0.3, 0.52, 0.74][clair], amp = sat * Math.min(l, 1 - l);
  const k = (n) => {
    const a = (n + t * 12) % 12;
    return Math.max(0, Math.min(255, Math.round(255 * (l - amp * Math.max(-1, Math.min(a - 3, 9 - a, 1))))));
  };
  return `rgb(${k(0)},${k(8)},${k(4)})`;
}

/* ------------------------------------------------------------------------- le tir */
function annonce(texte, couleur) {
  const m = $('#mot');
  m.textContent = texte;
  m.style.color = couleur || '#fff';
  m.classList.remove('on'); void m.offsetWidth; m.classList.add('on');
}

async function tire() {
  if (typeof ROBO !== 'undefined' && ROBO.on) {
    const C = $('#marques');
    roboTir(C.width, C.height);
    return;
  }
  if (enTir || VUE?.phase !== 'partie') return;
  const moi = VUE.joueurs.find((j) => j.id === MOI);
  if (!moi || !moi.vivant) return;
  enTir = true;
  $('#croix').classList.add('feu');
  const arme = $('#arme');
  arme.classList.remove('tire'); void arme.offsetWidth; arme.classList.add('tire');
  $('#flash').classList.remove('on'); void $('#flash').offsetWidth; $('#flash').classList.add('on');
  sonArme(moi.arme || 'pistolet');
  if (navigator.vibrate) navigator.vibrate(18);

  let cible = '';
  let rate = '';
  let ecartes = 0;      /* joueurs retires par la position : trop loin, ou dans le dos */
  try {
    if (viseur) {
      /* on FIGE l'image : la cible a deja bouge quand la reponse arrive */
      const V = $('#vJeu');
      const c = document.createElement('canvas');
      c.width = V.videoWidth; c.height = V.videoHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(V, 0, 0);
      const r = await human.detect(c);

      const tous = r?.body || [];
      const corps = laVisee(tous, V, c);
      if (corps) {
        /* On nomme TOUS les corps de l'image d'un coup, pas seulement celui qu'on vise :
           c'est ce qui permet a un voisin de reclamer le nom qui lui va mieux, et donc
           a notre cible de recevoir le sien. */
        const tousIds = (VUE?.joueurs || []);
        const gardes = tousIds.filter((j) => j.id === MOI || visable(moi, j));
        ecartes = tousIds.length - gardes.length;
        const ici = new Set(gardes.map((j) => j.id));
        const gens = GENS.filter((g) => g.couleur && (!ici.size || ici.has(g.id)));
        const amb = refLumiere(ctx);
        const sigs = tous.map((b) => signatureCouleur(ctx, torseDuCorps(b), amb));
        const id = affecteCouleurs(sigs, gens, moi)[tous.indexOf(corps)];
        if (id && id.sur) {
          const vu = VUE.joueurs.find((j) => j.id === id.id);
          if (vu && vu.equipe !== moi.equipe && vu.vivant) cible = id.id;
          else if (vu && vu.equipe === moi.equipe) annonce(vu.nom + ' est avec toi', '#e0a33a');
        } else {
          /* ON DIT POURQUOI. « Rate » ne distingue pas « je n'ai vu personne » de « je
             l'ai vu mais je ne sais pas qui c'est » — or la deuxieme veut dire qu'une
             couleur a ete mal enregistree, et c'est la seule chose qu'on puisse
             corriger. Le meilleur score s'affiche : au-dessous de 0,55 il manque la
             ressemblance, au-dessus sans marge c'est que deux joueurs se ressemblent. */
          /* Si des joueurs ont ete retires par la position, c'est l'explication la plus
             probable du rate — et la seule que le tireur puisse corriger en bougeant. */
          rate = id ? `inconnu (${id.nom} ${id.s.toFixed(2)})`
            : (ecartes ? 'trop loin, ou pas dans cette direction' : 'personne d\'enregistré');
        }
      }
    }
  } catch { /* si la reconnaissance echoue, le tir part quand meme : ce sera un rate */ }

  try {
    const d = await envoie('tir', { cible });
    if (d.touche) { sonTouche(); annonce('TOUCHÉ ' + d.cible.toUpperCase(), '#36c08a'); }
    else if (d.ami) annonce('un ami !', '#e0a33a');
    else if (!cible) annonce(rate || 'raté', '#8b97a8');
  } catch (e) {
    if (e.message === 'chargeur vide' || e.message === 'tu recharges') sonVide();
    else if (e.message !== 'cadence') annonce(e.message, '#8b97a8');
  }
  $('#croix').classList.remove('feu');
  enTir = false;
}

/* --------------------------------------------------------------- l'ecran de la partie */
let viesVues = null;
let dangerVu = false;
let rechargeVue = 0;

/* L'ANIMATION DE RECHARGE EST LOCALE. Le salon n'envoie un etat qu'au changement et une
 * fois par seconde : une jauge pilotee par ces messages avancerait par a-coups. On lui
 * donne donc la DUREE QUI RESTE (`rechargeA` moins l'heure du salon, qui voyage avec le
 * message) et une transition CSS s'occupe du reste, image par image. */
function rechargeEnCours(moi) {
  const boite = $('#chargeur'), jauge = $('#chargeurJauge'), arme = $('#arme');
  if (moi.rechargeA && moi.rechargeA !== rechargeVue) {
    rechargeVue = moi.rechargeA;
    RECHARGE_VUE = Math.max(250, moi.rechargeA - (VUE.maintenant || Date.now()));
    boite.classList.add('on');
    if (arme) arme.classList.add('vide');
    jauge.style.transition = 'none';
    jauge.style.width = '0%';
    void jauge.offsetWidth;                       /* sans ca, les deux largeurs sont posees au meme instant */
    jauge.style.transition = `width ${RECHARGE_VUE}ms linear`;
    jauge.style.width = '100%';
    sonCharge();
  } else if (!moi.rechargeA && rechargeVue) {
    rechargeVue = 0;
    boite.classList.remove('on');
    if (arme) arme.classList.remove('vide');
  }
}

function dessineJeu() {
  const moi = VUE.joueurs.find((j) => j.id === MOI);
  if (!moi) return;
  /* On n'affiche que les camps QUI ONT DU MONDE : trois nombres en haut d'ecran alors
     qu'on joue a deux, c'est une colonne de plus a lire pour rien. */
  const joues = LES_EQUIPES().filter((e) => VUE.joueurs.some((j) => j.equipe === e));
  $('#scores').innerHTML = (joues.length ? joues : LES_EQUIPES().slice(0, 2))
    .map((e) => `<span class="sc" style="color:${eqDe(e).coul}">${VUE.score[e] || 0}</span>`)
    .join('<span class="tiret">—</span>');
  const s = Math.ceil(VUE.reste / 1000);
  $('#chrono').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  const vies = $('#vies');
  if (vies.children.length !== VUE.vies) {
    vies.innerHTML = Array.from({ length: VUE.vies }, () => '<i></i>').join('');
  }
  [...vies.children].forEach((e, i) => e.classList.toggle('plein', i < moi.vies));
  const aupire = moi.vivant && moi.vies === 1;
  $('#basJeu').classList.toggle('danger', aupire);
  $('#peril').classList.toggle('on', aupire);
  $('#perdu').classList.toggle('on', aupire);
  if (viesVues !== null && moi.vies < viesVues) {
    sonRecu();
    if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    /* le meme flash que le tir, mais rouge : on SAIT qu'on vient d'etre touche */
    const f = $('#flash');
    f.classList.add('mal'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
    setTimeout(() => f.classList.remove('mal'), 200);
    annonce('TOUCHÉ', '#e0483c');
  }
  viesVues = moi.vies;

  const A = (VUE.armes && VUE.armes[moi.arme]) || { chargeur: VUE.chargeur, nom: 'PISTOLET' };
  poseArme(moi.arme || 'pistolet');
  $('#balles').textContent = moi.renaitA ? '—' : moi.munitions;
  $('#ballesMax').textContent = '/ ' + A.chargeur;
  $('#muns').classList.toggle('sec', moi.munitions <= Math.ceil(A.chargeur / 4));
  $('#feu').disabled = !moi.vivant || moi.munitions <= 0;
  rechargeEnCours(moi);
  /* L'ALERTE DE MINE vient du salon : lui seul connait toutes les positions, et le
     compte a rebours doit etre le meme pour tout le monde. */
  const bM = $('#mine');
  if (bM) {
    bM.classList.toggle('posee', !!moi.mine);
    /* `sansGps` ne desactive pas le bouton : il le grise. Appuyer dessus reste le moyen
       de LANCER la recherche de position, et un bouton eteint ne s'appuie pas. */
    bM.classList.toggle('sansGps', !moi.ou);
    bM.disabled = !moi.vivant;
  }
  /* LE PANNEAU SE REFAIT A CHAQUE ETAT RECU, pas seulement apres une detection. Il
     n'etait redessine que dans la boucle de vision, donc au mieux une fois toutes les
     deux secondes — et jamais du tout si la camera ou la detection s'arretait. Des
     coordonnees qui ne bougent pas peuvent n'etre qu'un affichage qui ne se refait
     plus : il faut eliminer cette possibilite-la pour pouvoir lire les deux autres. */
  if (DIAG) panneauDiag([], GENS, -1);
  const alerte = $('#alerteMine');
  if (alerte) {
    const danger = moi.danger || 0;
    alerte.classList.toggle('on', danger > 0 && moi.vivant);
    if (danger > 0) {
      $('#mineTemps').textContent = Math.max(1, Math.ceil(danger / 1000));
      if (!dangerVu) { sonAlarme(); if (navigator.vibrate) navigator.vibrate([120, 80, 120, 80, 200]); }
    }
    dangerVu = danger > 0;
  }
  const bR = $('#recharger');
  if (bR) {
    const plein = moi.munitions >= A.chargeur;
    const bas = moi.munitions <= Math.ceil(A.chargeur / 3);
    bR.disabled = !moi.vivant || plein || !!moi.rechargeA;
    bR.classList.toggle('pleine', plein || !!moi.rechargeA);
    bR.classList.toggle('besoin', !plein && bas && !moi.rechargeA);
  }
  const temoin = $('#armeTemoin');    /* il vit dans le SVG qu'on vient de poser */
  if (temoin) temoin.setAttribute('fill', !moi.vivant ? '#6b7682' : moi.rechargeA ? '#e0a33a' : '#36c08a');
  $('#mort').classList.toggle('on', !moi.vivant);
  if (!moi.vivant) dessineChoixArmes(moi.arme || 'pistolet');
  const arme2 = $('#arme');
  if (arme2) arme2.style.opacity = moi.vivant ? '' : '.25';
  if (!moi.vivant && moi.renaitA) {
    $('#renait').textContent = 'retour dans ' + Math.max(0, Math.ceil((moi.renaitA - Date.now()) / 1000)) + ' s';
  }
  $('#journal').innerHTML = VUE.journal.slice(-4).map((l) => {
    const c = l.equipe ? eqDe(l.equipe).coul : '#8b97a8';
    return `<div style="color:${c}">${l.texte}</div>`;
  }).join('');
}

function dessineSalon() {
  /* Un joueur qui vient de fermer son onglet s'affiche GRISE le temps du delai de grace
     plutot que de disparaitre d'un coup : on comprend ce qui se passe, et s'il revient
     (il rechargeait) il reprend sa place sans que la liste ait saute. */
  /* La PASTILLE montre la couleur enregistree. C'est le seul endroit ou l'on peut
     verifier son propre scan avant de jouer : une pastille grise quand on porte un pull
     rouge, c'est qu'on a photographie le mur — et en jeu, plus personne ne nous touche
     sans qu'on sache pourquoi. */
  const carte = (j) => `<li class="${j.absent ? 'absent' : ''}">
      ${j.teinte ? `<i class="pot" style="background:${j.teinte}"></i>` : ''}
      <span>${j.nom}</span>${j.id === MOI ? '<span style="color:#8b97a8;font-size:12px">toi</span>' : ''}
      <span class="${j.absent ? 'pas' : (j.pret ? 'pret' : 'pas')}">${j.absent ? 'parti' : (j.pret ? '✓' : '…')}</span></li>`;
  $('#camps').innerHTML = LES_EQUIPES().map((e) => {
    const gens = VUE.joueurs.filter((j) => j.equipe === e);
    return `<div class="camp ${eqDe(e).cle}"><h2>${eqDe(e).nom} <em>${gens.length}</em></h2>
      <ul class="gens">${gens.map(carte).join('')}</ul></div>`;
  }).join('');
  /* un parti ne compte pas comme pret : sinon deux fantomes suffiraient a lancer */
  const prets = VUE.joueurs.filter((j) => j.pret && !j.absent).length;
  const moi = VUE.joueurs.find((j) => j.id === MOI);
  $('#sousSalon').textContent = prets < 2 ? 'il faut au moins deux joueurs prêts'
    : `${prets} joueurs prêts — l'un de vous lance`;
  $('#bLancer').disabled = prets < 2;
  /* A trois camps, « passer chez les autres » ne veut plus rien dire : le bouton
     annonce donc CELUI OU L'ON VA, et on tourne. */
  if (moi) $('#bCamp').textContent = 'PASSER CHEZ LES ' + eqDe(campSuivant(moi.equipe)).nom + 'S';
}

function campSuivant(actuel) {
  const l = LES_EQUIPES();
  return l[(Math.max(0, l.indexOf(actuel)) + 1) % l.length];
}

/* CHANGER DE CAMP SANS RESCANNER : le salon ne jette la couleur que si le PRENOM change
   (c'est lui qui designe la personne), pas l'equipe. */
$('#bCamp').onclick = async () => {
  const moi = VUE?.joueurs.find((j) => j.id === MOI);
  if (!moi) return;
  equipe = campSuivant(moi.equipe);
  try { await envoie('entre', { nom: moi.nom, equipe }); } catch (e) { $('#errSalon').textContent = e.message; }
};

/* INVITER : la famille n'est pas sur Tailscale et personne ne retape un lien a secret
   au clavier d'un telephone. `navigator.share` ouvre les messages ; sinon on copie. */
$('#bPartage').onclick = async () => {
  const lien = location.origin + location.pathname;
  try {
    if (navigator.share) { await navigator.share({ title: 'Light Wars', text: 'Viens jouer', url: lien }); return; }
    await navigator.clipboard.writeText(lien);
    $('#errSalon').style.color = '#36c08a';
    $('#errSalon').textContent = 'lien copié';
    setTimeout(() => { $('#errSalon').textContent = ''; $('#errSalon').style.color = ''; }, 1800);
  } catch { /* refus de partage : on ne derange pas davantage */ }
};

$('#bQuitter').onclick = async () => {
  try { await envoie('sors'); } catch { /* deja parti */ }
  if (fluxSSE) { fluxSSE.close(); fluxSSE = null; }
  MOI = null;
  localStorage.removeItem('lw_moi');
  ecran('ecrEntree');
};

function dessineFin() {
  const solo = typeof ROBO !== 'undefined' && ROBO.finie;
  $('#bEncore').style.display = solo ? '' : 'none';
  $('#bRejouer').textContent = solo ? 'RETOUR AU DÉBUT' : 'RETOUR AU SALON';
  if (solo) return;
  const joues = LES_EQUIPES().filter((e) => VUE.joueurs.some((j) => j.equipe === e));
  const classe = (joues.length ? joues : LES_EQUIPES())
    .map((e) => ({ e, pts: VUE.score[e] || 0 })).sort((a, b) => b.pts - a.pts);
  const exaequo = classe.length > 1 && classe[0].pts === classe[1].pts;
  $('#titreFin').textContent = exaequo ? 'Égalité' : `Les ${eqDe(classe[0].e).nom.toLowerCase()}s gagnent`;
  $('#sousFin').innerHTML = classe
    .map((c) => `<span style="color:${eqDe(c.e).coul}">${c.pts}</span>`).join(' — ');
  $('#listeFin').innerHTML = [...VUE.joueurs].sort((a, b2) => b2.touches - a.touches).map((j) => `
    <li class="${eqDe(j.equipe).cle}"><span>${j.nom}</span>
    <span class="pret">${j.touches} touches</span></li>`).join('');
}

/* ------------------------------------------------------------- l'etat vient du salon */
let revVisages = -1;

async function surEtat(v) {
  const avant = VUE?.phase;
  const avantRev = VUE?.visagesRev;
  VUE = v;
  /* LE SUIVI DE POSITION DEMARRE DES QUE LA PARTIE TOURNE, par quelque chemin qu'on y
     arrive. Il n'etait lance que par `rejoinsLaPartie` — donc jamais quand la partie
     etait lancee DEPUIS LE SALON, qui est le cas normal. Les seules coordonnees venaient
     alors du bouton mine, qui prend un point unique : d'ou des coordonnees qui ne
     changeaient « absolument jamais ». La fonction se garde elle-meme d'un second
     demarrage. */
  if (v.phase === 'partie' && MOI) suisMaPosition();
  /* Les signatures changent quand quelqu'un (re)fait son haut : sans ce rappel, chaque
     telephone resterait sur la liste du debut. */
  /* PAS DE `&& GENS.length` ICI. Cette condition a coute une partie entiere : un
     telephone qui avait charge la liste AVANT que les autres ne posent leur couleur
     restait sur une liste VIDE — et comme elle etait vide, il ne la rechargeait jamais.
     Il voyait donc les corps sans pouvoir nommer personne, pendant que les autres le
     touchaient sans probleme. */
  if (v.phase === 'partie' && v.visagesRev !== avantRev && v.visagesRev !== revVisages) {
    revVisages = v.visagesRev;
    envoie('visages').then((d) => { GENS = d.gens; }).catch(() => { /* on garde l'ancienne */ });
  }
  if (occupeAScanner()) return;      /* le scan passe avant tout le reste */
  if (v.phase === 'partie' && avant !== 'partie') {
    /* on entre en partie : c'est MAINTENANT qu'on a besoin des visages des autres */
    try { GENS = (await envoie('visages')).gens; } catch { GENS = []; }
    viesVues = null;
    ecran('ecrJeu');
    if (!camJeu) { try { camJeu = await camera($('#vJeu'), 'environment'); } catch (e) { annonce('caméra : ' + e.message); } }
  }
  if (v.phase === 'salon' && avant === 'partie') { ecran('ecrSalon'); }
  if (v.phase === 'fin' && avant !== 'fin') { coupe(camJeu); camJeu = null; ecran('ecrFin'); }

  if (v.phase === 'partie') dessineJeu();
  else if (v.phase === 'fin') dessineFin();
  else if (document.querySelector('#ecrSalon').classList.contains('on')) dessineSalon();
}

/* On arrive — ou on revient — : on se range sur ce que le salon est en train de faire.
   Une partie peut avoir commence pendant qu'on posait sa tete. */
async function rejoinsLaPartie(v) {
  if (v) VUE = v;
  if (VUE?.phase === 'partie') {
    suisMaPosition();
    try { GENS = (await envoie('visages')).gens; } catch { GENS = []; }
    viesVues = null;
    ecran('ecrJeu');
    if (!camJeu) { try { camJeu = await camera($('#vJeu'), 'environment'); } catch (e) { annonce('caméra : ' + e.message); } }
    dessineJeu();
  } else if (VUE?.phase === 'fin') { ecran('ecrFin'); dessineFin(); }
  else { ecran('ecrSalon'); dessineSalon(); }
}

function ecoute() {
  if (fluxSSE) fluxSSE.close();
  fluxSSE = new EventSource(`api/flux?s=${encodeURIComponent(SECRET)}&j=${encodeURIComponent(MOI)}`);
  fluxSSE.onmessage = (e) => { try { surEtat(JSON.parse(e.data)); } catch { /* bruit */ } };
  fluxSSE.onerror = () => { /* EventSource se rebranche tout seul */ };
}

/* ====================================== LES CAPTEURS, EN FOND ===
 * On ne les demande qu'une fois la partie commencee, et leur refus ne change rien au
 * jeu : sans eux, `visable()` laisse tout passer. Le cap vient de la boussole ABSOLUE
 * (iOS la donne a l'envers, d'ou la soustraction), la position d'un `watchPosition` peu
 * gourmand — on n'a pas besoin du metre pres, seulement de l'ordre de grandeur.
 */
let MON_OU = null, ouEnvoye = 0, ouSuivi = null;
/* De quoi distinguer « le GPS ne bouge pas » de « on ne recoit plus rien » : sans ce
   compteur, les deux donnent le meme ecran — des coordonnees figees. */
let ouPoints = 0, ouDernier = 0, ouErreur = '';

function surCap(e) {
  const brut = typeof e.webkitCompassHeading === 'number'
    ? e.webkitCompassHeading
    : (e.absolute && typeof e.alpha === 'number' ? (360 - e.alpha) % 360 : null);
  if (brut === null) return;
  if (!MON_OU) MON_OU = {};
  MON_OU.cap = brut;
}

/* LA BOUSSOLE SE DEMANDE SUR UN GESTE, et c'est pour ca qu'elle n'arrivait jamais :
   iOS refuse `requestPermission()` appele tout seul — silencieusement, l'ecran de
   diagnostic affichait « pas de boussole » sans qu'on sache pourquoi. On attend donc le
   premier contact avec l'ecran de jeu, qui en est un. */
let capDemande = false;
async function demandeBoussole() {
  if (capDemande) return;
  capDemande = true;
  try {
    const D = window.DeviceOrientationEvent;
    if (D && typeof D.requestPermission === 'function') {
      const rep = await D.requestPermission();
      if (rep !== 'granted') return;
    }
    window.addEventListener('deviceorientationabsolute', surCap, true);
    window.addEventListener('deviceorientation', surCap, true);
  } catch { /* sans boussole, on ne filtre que sur la distance */ }
}

async function suisMaPosition() {
  if (ouSuivi) return;
  /* le premier appui sur l'ecran de jeu vaut geste : c'est la que la demande part */
  document.addEventListener('pointerdown', demandeBoussole, { once: true, capture: true });
  if (!navigator.geolocation) return;

  /* ON VA CHERCHER LA POSITION, ON NE L'ATTEND PAS. `watchPosition` ne rappelle son
     callback que si la position change ASSEZ : en interieur elle fige, le telephone se
     tait, et le salon garde indefiniment le dernier point — « les coordonnees ne
     changent absolument jamais ». On demande donc une mesure FRAICHE toutes les trois
     secondes (`maximumAge: 0`, sinon le navigateur ressert son cache), en gardant le
     watch pour les cas ou il parle de lui-meme. */
  /* UN REFUS DOIT SE VOIR. Les deux rappels d'erreur etaient vides : permission
     refusee, position indisponible ou delai depasse donnaient le meme ecran muet — des
     coordonnees figees, sans rien pour distinguer les trois. */
  const rate = (e) => {
    ouErreur = e && e.code === 1 ? 'refusé'
      : e && e.code === 2 ? 'position indisponible'
        : e && e.code === 3 ? 'délai dépassé' : 'erreur';
  };
  ouSuivi = navigator.geolocation.watchPosition(recoitPoint, rate,
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  setInterval(() => {
    if (!SECRET || !MOI) return;
    navigator.geolocation.getCurrentPosition(recoitPoint, rate,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 });
  }, 3000);
}

function recoitPoint(p) {
  MON_OU = Object.assign(MON_OU || {}, {
    lat: p.coords.latitude, lon: p.coords.longitude,
    prec: Math.max(1, p.coords.accuracy || 100),
  });
  ouPoints++;
  ouDernier = Date.now();
  ouErreur = '';
  const t = Date.now();
  /* une fois toutes les deux secondes et demie : la position d'un joueur qui court ne
     change pas assez vite pour justifier davantage, et le salon n'est pas une balise */
  if (t - ouEnvoye < 2500 || !SECRET || !MOI) return;
  ouEnvoye = t;
  envoie('ou', MON_OU).catch(() => { /* le filtre se taira, c'est tout */ });
}

/* ====================================================================== les ecrans === */
/* « A plusieurs » OUVRE SON ECRAN. Deplie sous les cartes, le formulaire poussait son
   bouton hors de la fenetre des que le clavier montait. */
$('#bDuo').onclick = () => {
  if (!SECRET) {
    $('#errEntree').textContent = "il faut le lien de la partie — demande-le à quelqu'un qui joue";
    return;
  }
  ecran('ecrNom');
  setTimeout(() => $('#iNom').focus(), 150);
};
$('#bRetour').onclick = () => { $('#iNom').blur(); ecran('ecrEntree'); };

/* Les boutons de camp sont fabriques depuis la table : en ajouter un quatrieme un jour
   ne demandera pas d'y revenir. */
function dessineCamps() {
  const hote = $('#equipes');
  hote.innerHTML = Object.keys(EQ)
    .map((e) => `<button class="${EQ[e].cle}${e === equipe ? ' sel' : ''}" data-eq="${e}">${EQ[e].nom}</button>`)
    .join('');
}
$('#equipes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-eq]');
  if (!b) return;
  equipe = b.dataset.eq;
  dessineCamps();
});
dessineCamps();

$('#bEntrer').onclick = async () => {
  const nom = $('#iNom').value.trim();
  if (!nom) { $('#errNom').textContent = 'ton prénom d\'abord'; return; }
  bip(660, 0.05);   /* debloque le son : iOS ne le permet que sur un geste */
  try {
    const d = await envoie('entre', { nom, equipe });
    MOI = d.id;
    localStorage.setItem('lw_moi', MOI);
    localStorage.setItem('lw_nom', nom);
    localStorage.setItem('lw_equipe', equipe);
    ecoute();
    /* `pret` vient du salon : il ne vaut `true` que si CE joueur a deja pose sa tete
       SOUS CE PRENOM — en changer la jette, cote serveur. */
    if (d.pret) { rejoinsLaPartie(d.vue); return; }
    /* UNE SEULE ETAPE : le haut. L'ecran « Ta tete » et ses trois prises ont disparu —
       le visage d'un joueur est cache par le telephone qu'il tient pour viser. */
    await ouvreLeHaut();
  } catch (e) { $('#errNom').textContent = e.message; }
};

/* ============================================ LE HAUT, EN UNE PRISE ===
 * Pas de guidage. Il y en a eu un, par articulations, et il a echoue pour deux raisons
 * qui ne se corrigeaient pas : chaque mesure coute 2,4 s (movenet redimensionne lui-meme
 * l'image, la reduire ne change rien), et une fois recule assez loin pour qu'on voie le
 * buste, **le bouton n'est plus a portee de main**. Une consigne qu'on lit une fois —
 * bras tendu, tete en haut — et un seul declic.
 *
 * C'est au MOMENT DU DECLIC qu'on paie la bonne mesure : une detection complete, corps
 * et visage. Si movenet voit un corps, le torse est lu entre les epaules et les hanches,
 * exactement comme le jeu le lira sur un adversaire ; sinon il est pris sous le menton.
 */
async function ouvreLeHaut() {
  /* NE JAMAIS RALLUMER LE VISAGE : ses modeles ne sont plus livres. Cette ligne a
     survecu au retrait du 24 decembre, et `human.detect` restait bloque a tenter de
     telecharger un fichier absent — l'ecran affichait « on regarde… » sans fin. */
  human.config.body.enabled = true;
  $('#errHaut').textContent = '';
  ecran('ecrHaut');
  try { camSelfie = await camera($('#vHaut'), 'user'); } catch (e) { $('#errHaut').textContent = e.message; }
}

$('#bPriseH').onclick = async () => {
  const V = $('#vHaut');
  $('#bPriseH').disabled = true;
  $('#errHaut').textContent = 'on regarde…';
  for (let k = 0; occupe && k < 80; k++) await new Promise((r) => setTimeout(r, 25));
  occupe = true;
  try {
    if (!V.videoWidth) throw new Error('caméra pas prête');
    const c = document.createElement('canvas');
    c.width = V.videoWidth; c.height = V.videoHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(V, 0, 0);
    /* UNE DETECTION QUI PEND NE DOIT PAS FIGER L'ECRAN. On ne saura jamais prevoir tout
       ce qui peut manquer a un modele ; on sait, en revanche, borner l'attente. */
    const r = await Promise.race([
      human.detect(c),
      new Promise((_, non) => setTimeout(() => non(new Error('la caméra n\'a rien rendu — réessaie')), 20000)),
    ]);
    const corps = (r?.body || []).sort((a, b) => b.box[2] - a.box[2])[0];
    let sig = corps ? signatureCouleur(ctx, torseDuCorps(corps)) : null;
    /* A DEFAUT DE CORPS, LE CADRE QU'ON A DESSINE. L'utilisateur a mis son t-shirt
       dedans — c'est le contrat de l'ecran — donc cette zone-la vaut mieux que rien.
       Les proportions sont celles de `#cadreBuste` : l'apercu prend le format de la
       camera, il n'y a donc pas de recadrage a compenser. */
    if (!sig) sig = signatureCouleur(ctx, [c.width * 0.14, c.height * 0.42, c.width * 0.72, c.height * 0.40]);
    if (!sig) throw new Error('on ne voit pas ton haut — recule et remets ta tête en haut');
    const rep = await envoie('visage', { couleur: sig });
    bip(880, 0.07);
    coupe(camSelfie); camSelfie = null;
    if (rep.sosie) annonce(rep.sosie + ' est habillé pareil', '#e0a33a');
    rejoinsLaPartie(VUE);
  } catch (e) { $('#errHaut').textContent = e.message; }
  occupe = false;
  $('#bPriseH').disabled = false;
};

/* Revenir au prenom : il n'y a plus d'etape entre les deux. */
$('#bRefaireH').onclick = () => {
  coupe(camSelfie); camSelfie = null;
  ecran('ecrNom');
};

$('#bSolo').onclick = async () => {
  bip(660, 0.05);              /* le meme geste debloque le son */
  try { await roboDemarre(); } catch (e) { $('#errEntree').textContent = e.message; }
};
$('#bEncore').onclick = async () => { try { await roboDemarre(); } catch { /* rien */ } };

$('#bLancer').onclick = async () => {
  try { await envoie('lance'); } catch (e) { $('#errSalon').textContent = e.message; }
};
$('#bRejouer').onclick = async () => {
  if (typeof ROBO !== 'undefined') ROBO.on = false;
  if (!MOI || MOI === 'solo') { ecran('ecrEntree'); return; }   /* on n'etait pas dans un salon */
  try { await envoie('salon'); ecran('ecrSalon'); } catch { /* rien */ }
};

/* le tir : `pointerdown` et pas `click` — un jeu ne se joue pas au relachement */
$('#feu').addEventListener('pointerdown', (e) => { e.preventDefault(); tire(); });
$('#recharger').addEventListener('pointerdown', (e) => { e.preventDefault(); recharge(); });
$('#viser').addEventListener('pointerdown', (e) => { e.preventDefault(); vise(); });
$('#mine').addEventListener('pointerdown', (e) => { e.preventDefault(); poseMine(); });

/* UN BOUTON, PAS UN GESTE SECRET. Le diagnostic etait cache derriere un appui long sur
   les munitions : personne ne l'a trouve. Un outil qu'on sort quand ca se passe mal doit
   etre sous les yeux. */
function basculeDiag() {
  DIAG = !DIAG;
  $('#diag').classList.toggle('on', DIAG);
  $('#panDiag').classList.toggle('on', DIAG);
  bip(DIAG ? 900 : 500, 0.05, 'square', 0.1);
}
$('#diag').addEventListener('pointerdown', (e) => { e.preventDefault(); basculeDiag(); });

/* On pose la mine ou l'on se trouve : c'est le salon qui le sait, puisque c'est lui qui
   recoit nos positions. Sans position, pas de mine — et il le dit. */
async function poseMine() {
  if (typeof ROBO !== 'undefined' && ROBO.on) return;     /* pas de mines contre les robots */
  /* SANS POSITION, ON LA DEMANDE AU LIEU DE REFUSER. Le suivi de position tourne en
     fond, mais il peut n'avoir encore rien trouve — en interieur, un premier point GPS
     demande parfois une dizaine de secondes. Le bouton declenche donc une recherche, le
     dit, et pose la mine des qu'elle arrive. */
  if (!MON_OU || typeof MON_OU.lat !== 'number') {
    annonce('on cherche ta position…', '#e0a33a');
    const eu = await unPoint();
    if (!eu) { annonce('pas de GPS ici — pas de mine', '#8b97a8'); return; }
  }
  try {
    const r = await envoie('mine');
    if (r.ignore) return;
    bip(300, 0.08, 'square', 0.12);
    annonce(r.amorcee ? 'MINE AMORCÉE' : 'mine posée', '#e0a33a');
  } catch (e) { annonce(e.message, '#8b97a8'); }
}

/* Un point, tout de suite, et on l'envoie : c'est aussi ce qui declenche la demande
   d'autorisation si elle n'a jamais ete posee. */
function unPoint() {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok(false);
    navigator.geolocation.getCurrentPosition(async (p) => {
      MON_OU = Object.assign(MON_OU || {}, {
        lat: p.coords.latitude, lon: p.coords.longitude,
        prec: Math.max(1, p.coords.accuracy || 100),
      });
      try { await envoie('ou', MON_OU); ok(true); } catch { ok(false); }
    }, () => ok(false), { enableHighAccuracy: true, maximumAge: 10000, timeout: 12000 });
  });
}

/* Le zoom est NUMERIQUE : on agrandit l'image recue, on ne demande rien a l'objectif.
   La detection, elle, continue de travailler sur l'image ENTIERE — ce qui est hors du
   cadre reste vu, et un adversaire qui sort du zoom n'a pas disparu pour autant. */
function vise(forcer) {
  ZOOM = forcer === undefined ? (ZOOM === 1 ? ZOOM_VISE : 1) : (forcer ? ZOOM_VISE : 1);
  const on = ZOOM !== 1;
  $('#vue').classList.toggle('zoom', on);
  $('#vue').style.setProperty('--zoom', ZOOM);
  $('#lunette').classList.toggle('on', on);
  $('#viser').classList.toggle('on', on);
  bip(on ? 760 : 520, 0.04, 'square', 0.08);
}

/* Delegation : les cartes sont redessinees a chaque rendu, un `onclick` pose sur
   chacune disparaitrait avec elles. */
$('#choixArmes').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-arme]');
  if (!b) return;
  e.preventDefault();
  changeArme(b.dataset.arme);
});

async function changeArme(quoi) {
  bip(760, 0.05, 'square', 0.1);
  if (typeof ROBO !== 'undefined' && ROBO.on) { roboArme(quoi); return; }
  try { await envoie('arme', { arme: quoi }); } catch { /* le salon a dit non */ }
}

/* RECHARGER QUAND ON VEUT. Le salon arme deja la recharge tout seul a zero balle, mais
   attendre d'etre a sec revient a se faire toucher pendant qu'on attend. */
async function recharge() {
  if (typeof ROBO !== 'undefined' && ROBO.on) {
    const A = statsArme(ROBO.arme);
    if (ROBO.rechargeA || ROBO.munitions >= A.chargeur || ROBO.mortA) return;
    ROBO.rechargeA = performance.now() + A.recharge;
    roboEtat();
    return;
  }
  const moi = VUE?.joueurs.find((j) => j.id === MOI);
  if (!moi || !moi.vivant || moi.rechargeA || moi.munitions >= VUE.chargeur) return;
  try { await envoie('recharge'); } catch { /* le salon dira non, ce n'est pas grave */ }
}
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); tire(); }
  if (e.code === 'KeyR') { e.preventDefault(); recharge(); }
  if (e.code === 'KeyV') { e.preventDefault(); vise(); }
  if (e.code === 'KeyD') { e.preventDefault(); basculeDiag(); }
});

/* ========================================================================= demarrage === */
/* L'INSTALLATION SUR L'ECRAN D'ACCUEIL demande deux choses : un manifeste (il est dans
   la page) et un service worker qui repond. Il garde aussi les 18 Mo de modeles d'une
   partie a l'autre — sans quoi le Wi-Fi du salon les retelecharge a chaque Noel. */
/* Le manifeste porte le lien de la partie, et le serveur ne l'y met que si on le lui
   montre : c'est pour ca qu'on recolle le secret ici, avant toute installation. */
{
  const lien = document.querySelector('link[rel="manifest"]');
  if (lien && SECRET) lien.href = 'app.webmanifest?s=' + encodeURIComponent(SECRET);
  /* ON RETIENT NOTRE PROPRE ADRESSE. Une app installee sur l'ecran d'accueil peut
     s'ouvrir sur `/lw/` au lieu du lien de la partie — iOS ne suit pas toujours le
     `start_url` d'un manifeste, et le lien porte un secret. `/lw/` relit cette valeur
     et y renvoie aussitot. */
  if (SECRET) localStorage.setItem('lw_lien', location.pathname);
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* http, ou refus : on joue quand meme */ });
}

(async () => {
  /* Safari recharge la page des qu'on verrouille le telephone : retaper son prenom au
     milieu d'une partie, c'est du temps perdu a quatre pattes derriere un canape. */
  const dernier = localStorage.getItem('lw_nom');
  if (dernier) $('#iNom').value = dernier;
  const dernierCamp = localStorage.getItem('lw_equipe');
  if (dernierCamp && EQ[dernierCamp]) { equipe = dernierCamp; dessineCamps(); }
  try {
    human = new Human.Human(cfg);
    await human.load();
    /* ON CHAUFFE LE MODELE TOUT DE SUITE. La toute premiere detection compile ses
       programmes graphiques et coute des secondes — mesure sur le processeur du
       serveur : 14 s la premiere, 2,4 s les suivantes. La payer a l'accueil, pendant
       qu'on lit l'ecran, vaut mieux que la payer au declic de la photo ou au premier
       coup de feu. */
    (async () => {
      try {
        const c = document.createElement('canvas'); c.width = 128; c.height = 96;
        c.getContext('2d').fillRect(0, 0, 128, 96);
        await human.detect(c);
      } catch { /* si elle echoue, la premiere vraie detection la refera */ }
    })();
    $('#chargeEntree').textContent = '';
    $('#bEntrer').disabled = false;
    $('#bSolo').disabled = false;
    $('#bDuo').disabled = false;
    /* le solo ne demande rien a personne : il marche meme sans lien de partie */
    if (!SECRET) $('#bDuo').classList.add('sansLien');
    requestAnimationFrame(boucle);
  } catch (e) {
    $('#chargeEntree').textContent = '';
    $('#errEntree').textContent = 'modèles : ' + e.message;
  }
})();
