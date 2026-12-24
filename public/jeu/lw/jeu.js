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
const SECRET = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
/* MESURE DU 21 DECEMBRE 2026, et elle a renverse l'ordre des choses. Comparer la MEME
   photo redimensionnee donnait 0,83 — un chiffre flatteur et faux. Sur trois photos
   DIFFERENTES de deux personnes, la meme personne vue de loin ne donne plus que **0,46**,
   et quelqu'un d'autre **0,35** : onze centiemes d'ecart utile. Le visage ne peut donc
   pas etre le juge, et 0,55 etait au-dessus de tout — il ne reconnaissait presque
   personne. Il descend a 0,50 et devient un SECOURS. */
const SEUIL = 0.50;
const MARGE = 0.08;
/* La couleur du vetement, elle, separe a 0,96 contre 0,26 : c'est elle qui tranche. */
let SEUIL_COUL = 0.55, MARGE_COUL = 0.12;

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
let camJeu = null, camSelfie = null, prises = [], equipe = 'rouge';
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
  face: {
    enabled: true,
    detector: { modelPath: 'blazeface.json', maxDetected: 6, minConfidence: 0.3, rotation: false, return: false },
    mesh: { enabled: false }, iris: { enabled: false }, emotion: { enabled: false },
    antispoof: { enabled: false }, liveness: { enabled: false },
    description: { enabled: false, modelPath: 'faceres.json' },
  },
  /* LE CORPS EST LA CIBLE, le visage ne sert qu'a nommer. `movenet-multipose` coute a
     peu pres ce que coute la detection de visage (2,3 s contre 1,8 s sur le processeur
     du serveur) et rend jusqu'a six personnes ENTIERES, de dos comprises — la ou
     `centernet`, essaye d'abord, demandait 11 s par image. */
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

const ETAPES = { ecrEntree: 'entree', ecrNom: 'entree', ecrVisage: 'visage', ecrHaut: 'haut',
  ecrSalon: 'salon', ecrJeu: 'jeu', ecrFin: 'fin' };

function ecran(nom) {
  ETAPE = ETAPES[nom] || ETAPE;
  for (const e of document.querySelectorAll('.ecran')) e.classList.toggle('on', e.id === nom);
}

/* Tant qu'on n'a pas pose sa tete, rien ne nous deplace. */
const occupeAScanner = () => ETAPE === 'entree' || ETAPE === 'visage' || ETAPE === 'haut';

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
  if (video.id === 'vSelfie') {
    const pose = () => {
      if (!video.videoWidth) return;
      $('#apercu').style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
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
const TEINTES = 12, SATS = 2, GRIS = 3;
const COUL_N = TEINTES * SATS + GRIS;

function signatureCouleur(ctx, rect) {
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
  const bac = new Array(COUL_N).fill(0);
  let n = 0;
  const pas = Math.max(1, Math.round(Math.sqrt((l * h) / 1800)));   /* ~1800 pixels suffisent */
  for (let j = 0; j < h; j += pas) {
    for (let i = 0; i < l; i += pas) {
      const k = (j * l + i) * 4;
      const r = px[k] / 255, v = px[k + 1] / 255, b = px[k + 2] / 255;
      const max = Math.max(r, v, b), min = Math.min(r, v, b), d = max - min;
      let t = 0;
      if (d > 0.0001) {
        if (max === r) t = ((v - b) / d + 6) % 6;
        else if (max === v) t = (b - r) / d + 2;
        else t = (r - v) / d + 4;
        t /= 6;
      }
      const sat = max ? d / max : 0;
      /* Le gris et le tres sombre n'ont pas de teinte fiable : les ranger par teinte
         ferait danser un pull noir d'un bac a l'autre selon la lumiere. */
      if (sat < 0.2 || max < 0.15) bac[TEINTES * SATS + Math.min(GRIS - 1, Math.floor(max * GRIS))]++;
      else bac[Math.min(TEINTES - 1, Math.floor(t * TEINTES)) * SATS + (sat < 0.55 ? 0 : 1)]++;
      n++;
    }
  }
  if (n < 40) return null;
  return bac.map((c) => +(c / n).toFixed(4));
}

/* Intersection d'histogrammes : 1 = les memes couleurs dans les memes proportions. */
function ressemblanceCouleur(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.min(a[i], b[i]);
  return s;
}

function nommeParCouleur(sig) {
  if (!sig) return null;
  const notes = GENS.filter((g) => g.couleur).map((g) => ({
    id: g.id, nom: g.nom, s: ressemblanceCouleur(sig, g.couleur),
  })).sort((a, b) => b.s - a.s);
  const [un, deux] = notes;
  if (!un) return null;
  return { id: un.id, nom: un.nom, s: un.s, second: deux ? deux.s : 0,
    sur: un.s >= SEUIL_COUL && (!deux || un.s - deux.s >= MARGE_COUL) };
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

/* LA REFERENCE SE PREND COMME ON LA RELIRA. Il y avait ici un `torseSousLaTete` qui
   deduisait le torse de la boite du visage, au scan : deux facons differentes de viser
   le meme vetement, et elles ne tombaient pas au meme endroit. En selfie serre, celle-la
   visait carrement hors du cadre. Le haut se prend desormais avec `torseDuCorps`, par
   les epaules et les hanches — exactement ce que fait le jeu quand il regarde un
   adversaire. */

/* TOUT LE MONDE est compare, coequipiers et joueurs tombes compris — c'est ce qui
   permet de dire « ce n'est personne » au lieu de prendre un inconnu pour l'adversaire
   le plus ressemblant. */
function nomme(embedding) {
  if (!embedding) return null;
  const notes = [];
  for (const g of GENS) {
    /* plusieurs prises par personne : on garde la MEILLEURE — de face, de trois quarts
       gauche, de trois quarts droite, c'est la meme personne. */
    let s = 0;
    for (const d of g.descripteurs) s = Math.max(s, human.match.similarity(embedding, d, { order: 2 }));
    notes.push({ id: g.id, nom: g.nom, s });
  }
  notes.sort((a, b) => b.s - a.s);
  const [un, deux] = notes;
  if (!un) return null;
  const sur = un.s >= SEUIL && (!deux || un.s - deux.s >= MARGE);
  return { id: un.id, nom: un.nom, s: un.s, sur };
}

let DERNIER_PAR = '';   /* « visage » ou « couleur » : ce qui a permis de nommer */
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
/* Une tete appartient a un corps si son centre est pose dedans : c'est ce qui relie
   « qui » a « quoi » quand plusieurs personnes sont a l'ecran. */
function dansLaBoite(box, boite) {
  const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
  return cx >= boite[0] && cx <= boite[0] + boite[2] && cy >= boite[1] && cy <= boite[1] + boite[3];
}

function echelleVideo(video, canvas) {
  /* `cover` agrandit par le plus grand des deux rapports ; prendre la hauteur seule
     donnait un rayon faux des que la video etait rognee en largeur. */
  const l = video.clientWidth || canvas.width, h = video.clientHeight || canvas.height;
  return Math.max(l / canvas.width, h / canvas.height) || 1;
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

/* MESURE DU 21 DECEMBRE 2026, sur une image de 640 de large : la meme tete se reconnait
   a 0,87 quand elle fait 150 px, 0,82 a 92 px, 0,72 a 63 px — puis 0,56 a 27 px, c'est a
   dire le seuil lui-meme, pendant qu'une AUTRE tete reste a 0,42 quoi qu'il arrive.
   Autrement dit la discrimination ne s'effondre pas d'un coup : elle se resserre jusqu'a
   disparaitre vers 30 px. En dessous de 7 % de la largeur de l'image (44 px sur 640) on
   ne nomme donc personne — et c'est ce chiffre, pas une regle de jeu, qui donne sa
   PORTEE au jeu : une tete de 44 px, c'est environ cinq metres. */
const TETE_MIN_PART = 0.07;
const teteMin = (canvas) => canvas.width * TETE_MIN_PART;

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
  for (const b of corps) {
    const dedans = b === vise;
    X.lineWidth = dedans ? 4 : 2;
    X.strokeStyle = dedans ? '#36c08a' : '#ffffff33';
    X.strokeRect(b.box[0], b.box[1], b.box[2], b.box[3]);
    b.qui = px ? nommeParCouleur(signatureCouleur(px, torseDuCorps(b))) : null;
  }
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
    hote.innerHTML = vivants.map((v) => `<div class="eti ${v.j.equipe === 'bleu' ? 'b' : 'r'}${v.j.vivant ? '' : ' mort'}" data-id="${v.j.id}">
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
  try {
    if (viseur) {
      /* on FIGE l'image : la cible a deja bouge quand la reponse arrive */
      const V = $('#vJeu');
      const c = document.createElement('canvas');
      c.width = V.videoWidth; c.height = V.videoHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(V, 0, 0);
      /* UNE SEULE passe pour les deux : le corps dit OU on tire, le visage dit QUI. */
      human.config.face.enabled = true;
      human.config.face.description.enabled = true;
      const r = await human.detect(c);
      human.config.face.enabled = false;
      human.config.face.description.enabled = false;

      const corps = laVisee(r?.body || [], V, c);
      let id = null, par = '';
      let tete = null;
      if (corps) {
        /* 1. LE VETEMENT D'ABORD. Il separe trois fois mieux que le visage (0,96 contre
           0,26, la ou le visage donne 0,46 contre 0,35 sur de vraies photos), il marche
           de dos, et il ne coute rien. C'etait le secours, c'est devenu le juge. */
        const parCouleur = nommeParCouleur(signatureCouleur(ctx, torseDuCorps(corps)));
        if (parCouleur && parCouleur.sur) { id = parCouleur; par = 'couleur'; }
        /* 2. le visage en SECOURS : deux pulls identiques, ou un torse illisible. */
        tete = (r?.face || [])
          .filter((t) => dansLaBoite(t.box, corps.box))
          .sort((a, b) => b.box[2] - a.box[2])[0];
        if ((!id || !id.sur) && tete && tete.box[2] >= teteMin(c)) {
          const parVisage = nomme(tete.embedding);
          if (parVisage && parVisage.sur) { id = parVisage; par = 'visage'; }
        }
        /* 3. ET ON APPREND. Si le vetement a nomme quelqu'un sans l'ombre d'un doute et
           qu'on voyait son visage, ce visage-la vaut mieux que celui du scan : il vient
           des conditions du JEU — l'autre camera, la bonne distance, la lumiere de la
           piece. C'est ce qui comble l'ecart mesure, et une prise de plus a
           l'enregistrement n'y aurait rien fait. */
        if (par === 'couleur' && tete && tete.embedding && tete.box[2] >= teteMin(c)) {
          envoie('apprend', { de: id.id, descripteur: Array.from(tete.embedding),
            sur: id.s, marge: id.s - (id.second || 0) }).catch(() => { /* sans importance */ });
        }
      }
      /* ON COMPARE A TOUT LE MONDE, pas aux seuls adversaires : restreindre les
         candidats ne reduit pas le bruit, ca le deguise — un inconnu n'ayant que des
         adversaires a qui ressembler devenait l'un d'eux. On nomme d'abord, on decide
         ensuite si ce nom est une cible. */
      if (id && id.sur) {
        const vu = VUE.joueurs.find((j) => j.id === id.id);
        if (vu && vu.equipe !== moi.equipe && vu.vivant) { cible = id.id; DERNIER_PAR = par; }
        else if (vu && vu.equipe === moi.equipe) annonce(vu.nom + ' est avec toi', '#e0a33a');
      }
    }
  } catch { /* si la reconnaissance echoue, le tir part quand meme : ce sera un rate */ }

  try {
    const d = await envoie('tir', { cible });
    if (d.touche) { sonTouche(); annonce('TOUCHÉ ' + d.cible.toUpperCase(), '#36c08a'); }
    else if (d.ami) annonce('un ami !', '#e0a33a');
    else if (!cible) annonce('raté', '#8b97a8');
  } catch (e) {
    if (e.message === 'chargeur vide' || e.message === 'tu recharges') sonVide();
    else if (e.message !== 'cadence') annonce(e.message, '#8b97a8');
  }
  $('#croix').classList.remove('feu');
  enTir = false;
}

/* --------------------------------------------------------------- l'ecran de la partie */
let viesVues = null;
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
  $('#scR').textContent = VUE.score.rouge;
  $('#scB').textContent = VUE.score.bleu;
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
    const c = l.equipe === 'bleu' ? '#3a7bf0' : l.equipe === 'rouge' ? '#e0483c' : '#8b97a8';
    return `<div style="color:${c}">${l.texte}</div>`;
  }).join('');
}

function dessineSalon() {
  /* Un joueur qui vient de fermer son onglet s'affiche GRISE le temps du delai de grace
     plutot que de disparaitre d'un coup : on comprend ce qui se passe, et s'il revient
     (il rechargeait) il reprend sa place sans que la liste ait saute. */
  const carte = (j) => `<li class="${j.absent ? 'absent' : ''}">
      <span>${j.nom}</span>${j.id === MOI ? '<span style="color:#8b97a8;font-size:12px">toi</span>' : ''}
      <span class="${j.absent ? 'pas' : (j.pret ? 'pret' : 'pas')}">${j.absent ? 'parti' : (j.pret ? '✓' : '…')}</span></li>`;
  const rouges = VUE.joueurs.filter((j) => j.equipe !== 'bleu');
  const bleus = VUE.joueurs.filter((j) => j.equipe === 'bleu');
  $('#listeR').innerHTML = rouges.map(carte).join('');
  $('#listeB').innerHTML = bleus.map(carte).join('');
  $('#nbR').textContent = rouges.length;
  $('#nbB').textContent = bleus.length;
  /* un parti ne compte pas comme pret : sinon deux fantomes suffiraient a lancer */
  const prets = VUE.joueurs.filter((j) => j.pret && !j.absent).length;
  const moi = VUE.joueurs.find((j) => j.id === MOI);
  $('#sousSalon').textContent = prets < 2 ? 'il faut au moins deux joueurs prêts'
    : `${prets} joueurs prêts — l'un de vous lance`;
  $('#bLancer').disabled = prets < 2;
  $('#bCamp').textContent = moi && moi.equipe === 'bleu' ? 'PASSER CHEZ LES ROUGES' : 'PASSER CHEZ LES BLEUS';
}

/* CHANGER DE CAMP SANS RESCANNER : le salon ne jette les prises que si le PRENOM change
   (c'est lui qui designe la personne), pas l'equipe. */
$('#bCamp').onclick = async () => {
  const moi = VUE?.joueurs.find((j) => j.id === MOI);
  if (!moi) return;
  equipe = moi.equipe === 'bleu' ? 'rouge' : 'bleu';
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
  const r = VUE.score.rouge, b = VUE.score.bleu;
  $('#titreFin').textContent = r === b ? 'Égalité' : (r > b ? 'Les rouges gagnent' : 'Les bleus gagnent');
  $('#sousFin').textContent = `${r} — ${b}`;
  $('#listeFin').innerHTML = [...VUE.joueurs].sort((a, b2) => b2.touches - a.touches).map((j) => `
    <li class="${j.equipe === 'bleu' ? 'b' : 'r'}"><span>${j.nom}</span>
    <span class="pret">${j.touches} touches</span></li>`).join('');
}

/* ------------------------------------------------------------- l'etat vient du salon */
let revVisages = -1;

async function surEtat(v) {
  const avant = VUE?.phase;
  const avantRev = VUE?.visagesRev;
  VUE = v;
  /* Les prises changent EN COURS DE PARTIE (chacun apprend des visages aux autres) :
     sans ce rappel, chaque telephone resterait sur la version du debut. */
  if (v.phase === 'partie' && v.visagesRev !== avantRev && v.visagesRev !== revVisages && GENS.length) {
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

/* ====================================================================== les ecrans === */
/* « A plusieurs » OUVRE SON ECRAN. Deplie sous les cartes, le formulaire poussait son
   bouton hors de la fenetre des que le clavier montait. */
$('#bDuo').onclick = () => {
  ecran('ecrNom');
  setTimeout(() => $('#iNom').focus(), 150);
};
$('#bRetour').onclick = () => { $('#iNom').blur(); ecran('ecrEntree'); };

$('#bR').onclick = () => { equipe = 'rouge'; $('#bR').classList.add('sel'); $('#bB').classList.remove('sel'); };
$('#bB').onclick = () => { equipe = 'bleu'; $('#bB').classList.add('sel'); $('#bR').classList.remove('sel'); };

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
       SOUS CE PRENOM — en changer en jette les prises, cote serveur. */
    if (d.pret) { rejoinsLaPartie(d.vue); return; }
    prises = [];
    for (let i = 0; i < 3; i++) $('#p' + i).classList.remove('plein');
    /* pendant le scan c'est l'inverse du jeu : on cherche SA tete, pas des corps */
    human.config.face.enabled = true;
    human.config.body.enabled = false;
    ecran('ecrVisage');
    camSelfie = await camera($('#vSelfie'), 'user');
    guideLaPrise();
  } catch (e) { $('#errNom').textContent = e.message; }
};

/* Pendant la prise, on cherche une tete en continu pour dire « c'est bon, appuie » —
   et la, exceptionnellement, on a besoin du descripteur a chaque fois : il n'y a qu'une
   tete, l'image est proche, et c'est l'affaire de trois appuis. */
async function guideLaPrise() {
  if (!camSelfie || prises.length >= 3) return;
  const V = $('#vSelfie');
  if (!occupe && V.videoWidth) {
    occupe = true;
    let r = null;
    try { r = await human.detect(V); } catch { /* suivant */ }
    occupe = false;
    const f = (r?.face || [])[0];
    const bon = f && f.box[2] > V.videoWidth * 0.2;
    $('#cadreTete').classList.toggle('ok', !!bon);
    $('#consigne').textContent = bon
      ? ['de face', 'tourne un peu à gauche', 'et à droite'][prises.length]
      : 'approche-toi, visage dans l\'ovale';
    $('#bPrise').disabled = !bon;
  }
  setTimeout(guideLaPrise, 120);
}

$('#bPrise').onclick = async () => {
  const V = $('#vSelfie');
  $('#bPrise').disabled = true;
  $('#errVisage').textContent = '';
  /* UN SEUL `detect` A LA FOIS. Le guidage tourne toutes les 120 ms ; appuyer pile
     pendant qu'il travaille lancait une SECONDE detection sur le meme moteur, et human
     n'est pas reentrant — la prise echouait sur « tete non vue », ou le bouton ne
     faisait rien. On attend son tour, puis on prend le verrou. */
  for (let k = 0; occupe && k < 60; k++) await new Promise((r) => setTimeout(r, 25));
  occupe = true;
  try {
    const c = document.createElement('canvas');
    c.width = V.videoWidth; c.height = V.videoHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(V, 0, 0);
    human.config.face.description.enabled = true;
    const r = await human.detect(c);
    human.config.face.description.enabled = false;
    const f = (r?.face || []).sort((a, b) => b.box[2] - a.box[2])[0];
    if (!f || !f.embedding) throw new Error('tête non vue — recommence');
    prises.push(Array.from(f.embedding));
    /* LE VETEMENT SE PREND EN MEME TEMPS QUE LE VISAGE, et sans etape en plus : il est
       juste sous le menton. C'est lui qui nommera ce joueur quand on le verra de dos. */

    bip(880, 0.06);
    $('#p' + (prises.length - 1)).classList.add('plein');
    if (prises.length >= 3) {
      /* la tete est faite ; le HAUT est l'etape qui compte, et elle se prend de loin */
      coupe(camSelfie); camSelfie = null;
      await ouvreLeHaut();
    }
  } catch (e) { $('#errVisage').textContent = e.message; }
  occupe = false;
  $('#bPrise').disabled = false;
};

/* ====================================== LE HAUT, PRIS COMME EN JEU ===
 * Le guidage ne cherche plus un visage mais un CORPS : il faut voir les deux epaules, et
 * d'assez loin pour qu'elles tiennent dans l'image. C'est la seule facon d'obtenir une
 * reference comparable a ce que le jeu lira sur un adversaire — meme detecteur, meme
 * zone, meme maniere de compter les couleurs.
 */
const EPAULES_MIN = 0.16;   /* part de la largeur d'image : en dessous, on est trop loin */
const EPAULES_MAX = 0.62;   /* au-dessus, on est colle a l'objectif et le torse sort du cadre */
let hauts = [];
let dernierCorps = null;

function largeurEpaules(corps, canvas) {
  const pt = (n) => (corps.keypoints || []).find((k) => k.part === n);
  const g = pt('leftShoulder'), d = pt('rightShoulder');
  if (!g || !d || g.score < 0.3 || d.score < 0.3) return 0;
  return Math.abs(g.position[0] - d.position[0]) / canvas.width;
}

async function guideLeHaut() {
  if (ETAPE !== 'haut' || hauts.length >= 2) return;
  const V = $('#vHaut');
  if (!occupe && V.videoWidth) {
    occupe = true;
    let r = null;
    try { r = await human.detect(V); } catch { /* image suivante */ }
    occupe = false;
    const corps = (r?.body || []).sort((a, b) => b.box[2] - a.box[2])[0];
    const part = corps ? largeurEpaules(corps, V) : 0;
    const bon = part >= EPAULES_MIN && part <= EPAULES_MAX;
    dernierCorps = bon ? corps : null;
    $('#cadreBuste').classList.toggle('ok', bon);
    $('#consigneH').textContent = !corps || !part ? 'mets-toi en face, épaules visibles'
      : part > EPAULES_MAX ? 'recule encore'
        : part < EPAULES_MIN ? 'approche un peu'
          : (hauts.length === 0 ? 'parfait — prends' : 'tourne-toi un peu, et prends');
    $('#bPriseH').disabled = !bon;
  }
  setTimeout(guideLeHaut, 130);
}

async function ouvreLeHaut() {
  hauts = [];
  for (let i = 0; i < 2; i++) $('#h' + i).classList.remove('plein');
  /* ici c'est le CORPS qu'on cherche, pas la tete : l'inverse de l'ecran d'avant */
  human.config.face.enabled = false;
  human.config.body.enabled = true;
  ecran('ecrHaut');
  try { camSelfie = await camera($('#vHaut'), 'user'); } catch (e) { $('#errHaut').textContent = e.message; }
  guideLeHaut();
}

$('#bPriseH').onclick = async () => {
  const V = $('#vHaut');
  $('#bPriseH').disabled = true;
  $('#errHaut').textContent = '';
  for (let k = 0; occupe && k < 60; k++) await new Promise((r) => setTimeout(r, 25));
  occupe = true;
  try {
    const c = document.createElement('canvas');
    c.width = V.videoWidth; c.height = V.videoHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(V, 0, 0);
    const r = await human.detect(c);
    const corps = (r?.body || []).sort((a, b) => b.box[2] - a.box[2])[0];
    if (!corps || !largeurEpaules(corps, c)) throw new Error('épaules non vues — recule un peu');
    const sig = signatureCouleur(ctx, torseDuCorps(corps));
    if (!sig) throw new Error('haut non lisible — recadre-toi');
    hauts.push(sig);
    bip(880, 0.06);
    $('#h' + (hauts.length - 1)).classList.add('plein');
    if (hauts.length >= 2) {
      /* case par case, la plus petite des deux : une tache de lumiere sur une prise
         gonfle une couleur, et c'est la plus sobre qui decrit le vetement. */
      const couleur = hauts[0].map((_, i) => Math.min(hauts[0][i], hauts[1][i]));
      const somme = couleur.reduce((a, b) => a + b, 0) || 1;
      const rep = await envoie('visage', { descripteurs: prises, couleur: couleur.map((v) => +(v / somme).toFixed(4)) });
      coupe(camSelfie); camSelfie = null;
      human.config.face.enabled = false;
      human.config.body.enabled = true;
      if (rep.sosie) annonce(rep.sosie + ' est habillé pareil', '#e0a33a');
      rejoinsLaPartie(VUE);
    }
  } catch (e) { $('#errHaut').textContent = e.message; }
  occupe = false;
  $('#bPriseH').disabled = false;
};

$('#bRefaireH').onclick = () => {
  hauts = [];
  for (let i = 0; i < 2; i++) $('#h' + i).classList.remove('plein');
  guideLeHaut();
};

$('#bRefaire').onclick = () => {
  prises = [];
  for (let i = 0; i < 3; i++) $('#p' + i).classList.remove('plein');
  guideLaPrise();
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
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* http, ou refus : on joue quand meme */ });
}

(async () => {
  /* Safari recharge la page des qu'on verrouille le telephone : retaper son prenom au
     milieu d'une partie, c'est du temps perdu a quatre pattes derriere un canape. */
  const dernier = localStorage.getItem('lw_nom');
  if (dernier) $('#iNom').value = dernier;
  if (localStorage.getItem('lw_equipe') === 'bleu') $('#bB').click();
  try {
    human = new Human.Human(cfg);
    /* LES TROIS MODELES SE CHARGENT MAINTENANT, pas au premier tir. `human` ne telecharge
       que ce que la config ALLUME au moment du `load()` : laisser `description` eteinte
       ici reportait les 7 Mo de `faceres` sur le premier coup de feu — soit une seconde
       d'attente a l'instant ou le jeu commence. */
    human.config.face.description.enabled = true;
    await human.load();
    /* Tout est charge, le visage est ETEINT : le rallumer ne retelecharge rien, mais le
       laisser tourner en boucle ajouterait 1,8 s par image aux 2,3 s du corps. */
    human.config.face.enabled = false;
    human.config.face.description.enabled = false;
    $('#chargeEntree').textContent = '';
    $('#bEntrer').disabled = false;
    $('#bSolo').disabled = false;
    $('#bDuo').disabled = false;
    requestAnimationFrame(boucle);
  } catch (e) {
    $('#chargeEntree').textContent = '';
    $('#errEntree').textContent = 'modèles : ' + e.message;
  }
})();
