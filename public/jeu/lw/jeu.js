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
const SEUIL = 0.55;   /* en dessous : personne. Mieux vaut un rate qu'un faux nom. */
const MARGE = 0.08;   /* et il faut devancer le deuxieme d'autant — une famille se ressemble. */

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
  body: { enabled: false }, hand: { enabled: false }, object: { enabled: false },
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

const ETAPES = { ecrEntree: 'entree', ecrVisage: 'visage', ecrSalon: 'salon', ecrJeu: 'jeu', ecrFin: 'fin' };

function ecran(nom) {
  ETAPE = ETAPES[nom] || ETAPE;
  for (const e of document.querySelectorAll('.ecran')) e.classList.toggle('on', e.id === nom);
}

/* Tant qu'on n'a pas pose sa tete, rien ne nous deplace. */
const occupeAScanner = () => ETAPE === 'entree' || ETAPE === 'visage';

/* --------------------------------------------------------------------------- le son */
function bip(freq, duree, type) {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.14, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duree);
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + duree);
  } catch { /* le son n'est pas une raison de ne pas jouer */ }
}
const sonTir = () => bip(240, 0.09, 'square');
const sonTouche = () => { bip(880, 0.07); setTimeout(() => bip(1320, 0.1), 70); };
const sonRecu = () => bip(120, 0.3, 'sawtooth');

/* ------------------------------------------------------------------------ la camera */
async function camera(video, cote) {
  const flux = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: cote, width: { ideal: 640 }, height: { ideal: 480 } },
  });
  video.srcObject = flux;
  await video.play();
  return flux;
}
const coupe = (flux) => { if (flux) flux.getTracks().forEach((t) => t.stop()); };

/* --------------------------------------------------- reconnaitre : la seule vraie regle */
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
  const vise = laVisee(r?.face || [], V, C);
  viseur = null;
  for (const f of (r?.face || [])) {
    const dedans = f === vise;
    X.lineWidth = dedans ? 4 : 2;
    X.strokeStyle = dedans ? '#36c08a' : '#ffffff40';
    X.strokeRect(f.box[0], f.box[1], f.box[2], f.box[3]);
    if (dedans) viseur = f;
  }
  $('#croix').classList.toggle('vise', !!viseur);
  requestAnimationFrame(boucle);
}

/* ------------------------------------------------------------------------- le tir */
function annonce(texte, couleur) {
  const m = $('#mot');
  m.textContent = texte;
  m.style.color = couleur || '#fff';
  m.classList.remove('on'); void m.offsetWidth; m.classList.add('on');
}

async function tire() {
  if (enTir || VUE?.phase !== 'partie') return;
  const moi = VUE.joueurs.find((j) => j.id === MOI);
  if (!moi || !moi.vivant) return;
  enTir = true;
  $('#croix').classList.add('feu');
  $('#flash').classList.remove('on'); void $('#flash').offsetWidth; $('#flash').classList.add('on');
  sonTir();
  if (navigator.vibrate) navigator.vibrate(18);

  let cible = '';
  try {
    if (viseur) {
      /* on FIGE l'image : la tete du viseur a deja bouge quand le descripteur arrive */
      const V = $('#vJeu');
      const c = document.createElement('canvas');
      c.width = V.videoWidth; c.height = V.videoHeight;
      c.getContext('2d').drawImage(V, 0, 0);
      human.config.face.description.enabled = true;
      const r = await human.detect(c);
      human.config.face.description.enabled = false;
      /* parmi les tetes de l'image figee, celle que le reticule designe */
      const f = laVisee(r?.face || [], V, c);
      /* ON COMPARE A TOUT LE MONDE, pas aux seuls adversaires. Restreindre aux
         adversaires semblait reduire le bruit ; en realite ca FABRIQUE le faux positif —
         un inconnu, ou un coequipier, n'ayant que des adversaires a qui ressembler,
         devenait l'un d'eux des qu'il passait le seuil. On nomme d'abord, on decide
         ensuite si ce nom est une cible. */
      const id = f && f.box[2] >= teteMin(c) ? nomme(f.embedding) : null;
      if (id && id.sur) {
        const vu = VUE.joueurs.find((j) => j.id === id.id);
        if (vu && vu.equipe !== moi.equipe && vu.vivant) cible = id.id;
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
    if (e.message === 'chargeur vide') annonce('RECHARGE', '#e0a33a');
    else if (e.message !== 'cadence') annonce(e.message, '#8b97a8');
  }
  $('#croix').classList.remove('feu');
  enTir = false;
}

/* --------------------------------------------------------------- l'ecran de la partie */
let viesVues = null;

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

  $('#balles').textContent = moi.renaitA ? '—' : `${moi.munitions} / ${VUE.chargeur}`;
  $('#feu').disabled = !moi.vivant || moi.munitions <= 0;
  $('#mort').classList.toggle('on', !moi.vivant);
  if (!moi.vivant && moi.renaitA) {
    $('#renait').textContent = 'retour dans ' + Math.max(0, Math.ceil((moi.renaitA - Date.now()) / 1000)) + ' s';
  }
  $('#journal').innerHTML = VUE.journal.slice(-4).map((l) => {
    const c = l.equipe === 'bleu' ? '#3a7bf0' : l.equipe === 'rouge' ? '#e0483c' : '#8b97a8';
    return `<div style="color:${c}">${l.texte}</div>`;
  }).join('');
}

function dessineSalon() {
  $('#listeGens').innerHTML = VUE.joueurs.map((j) => `<li class="${j.equipe === 'bleu' ? 'b' : 'r'}">
      <span>${j.nom}</span>${j.id === MOI ? '<span style="color:#8b97a8;font-size:12px">(toi)</span>' : ''}
      <span class="${j.pret ? 'pret' : 'pas'}">${j.pret ? 'prêt' : 'scanne sa tête…'}</span></li>`).join('');
  const prets = VUE.joueurs.filter((j) => j.pret).length;
  $('#sousSalon').textContent = prets < 2 ? 'il faut au moins deux joueurs prêts'
    : `${prets} joueurs prêts — l'un de vous lance`;
  $('#bLancer').disabled = prets < 2;
}

function dessineFin() {
  const r = VUE.score.rouge, b = VUE.score.bleu;
  $('#titreFin').textContent = r === b ? 'Égalité' : (r > b ? 'Les rouges gagnent' : 'Les bleus gagnent');
  $('#sousFin').textContent = `${r} — ${b}`;
  $('#listeFin').innerHTML = [...VUE.joueurs].sort((a, b2) => b2.touches - a.touches).map((j) => `
    <li class="${j.equipe === 'bleu' ? 'b' : 'r'}"><span>${j.nom}</span>
    <span class="pret">${j.touches} touches</span></li>`).join('');
}

/* ------------------------------------------------------------- l'etat vient du salon */
async function surEtat(v) {
  const avant = VUE?.phase;
  VUE = v;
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
$('#bR').onclick = () => { equipe = 'rouge'; $('#bR').classList.add('sel'); $('#bB').classList.remove('sel'); };
$('#bB').onclick = () => { equipe = 'bleu'; $('#bB').classList.add('sel'); $('#bR').classList.remove('sel'); };

$('#bEntrer').onclick = async () => {
  const nom = $('#iNom').value.trim();
  if (!nom) { $('#errEntree').textContent = 'ton prénom d\'abord'; return; }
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
    ecran('ecrVisage');
    camSelfie = await camera($('#vSelfie'), 'user');
    guideLaPrise();
  } catch (e) { $('#errEntree').textContent = e.message; }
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
  try {
    const c = document.createElement('canvas');
    c.width = V.videoWidth; c.height = V.videoHeight;
    c.getContext('2d').drawImage(V, 0, 0);
    human.config.face.description.enabled = true;
    const r = await human.detect(c);
    human.config.face.description.enabled = false;
    const f = (r?.face || []).sort((a, b) => b.box[2] - a.box[2])[0];
    if (!f || !f.embedding) throw new Error('tête non vue — recommence');
    prises.push(Array.from(f.embedding));
    bip(880, 0.06);
    $('#p' + (prises.length - 1)).classList.add('plein');
    if (prises.length >= 3) {
      await envoie('visage', { descripteurs: prises });
      coupe(camSelfie); camSelfie = null;
      rejoinsLaPartie(VUE);
    }
  } catch (e) { $('#errVisage').textContent = e.message; }
  $('#bPrise').disabled = false;
};

$('#bRefaire').onclick = () => {
  prises = [];
  for (let i = 0; i < 3; i++) $('#p' + i).classList.remove('plein');
  guideLaPrise();
};

$('#bLancer').onclick = async () => {
  try { await envoie('lance'); } catch (e) { $('#errSalon').textContent = e.message; }
};
$('#bRejouer').onclick = async () => { try { await envoie('salon'); ecran('ecrSalon'); } catch { /* rien */ } };

/* le tir : `pointerdown` et pas `click` — un jeu ne se joue pas au relachement */
$('#feu').addEventListener('pointerdown', (e) => { e.preventDefault(); tire(); });
document.addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); tire(); } });

/* ========================================================================= demarrage === */
(async () => {
  /* Safari recharge la page des qu'on verrouille le telephone : retaper son prenom au
     milieu d'une partie, c'est du temps perdu a quatre pattes derriere un canape. */
  const dernier = localStorage.getItem('lw_nom');
  if (dernier) $('#iNom').value = dernier;
  if (localStorage.getItem('lw_equipe') === 'bleu') $('#bB').click();
  try {
    human = new Human.Human(cfg);
    await human.load();
    $('#chargeEntree').textContent = 'prêt';
    $('#bEntrer').disabled = false;
    requestAnimationFrame(boucle);
  } catch (e) {
    $('#chargeEntree').textContent = '';
    $('#errEntree').textContent = 'modèles : ' + e.message;
  }
})();
