'use strict';
/* ========================================== LIGHT WARS — LES ROBOTS (mode solo) ===
 *
 * Jouer seul, sans personne a reconnaitre. Et c'est ce qui change tout : il n'y a plus
 * de corps a detecter ni de visage a nommer, donc **aucun modele ne tourne** — le mode
 * solo va a la vitesse de l'ecran, la ou une partie a plusieurs paie 2,3 s de detection
 * par image sur un petit processeur.
 *
 * LES ROBOTS SONT ANCRES PAR L'ORIENTATION DU TELEPHONE, pas par la position. Chacun
 * occupe un AZIMUT et une ELEVATION ; quand on tourne sur soi, il reste ou il est, et il
 * faut aller le chercher. C'est exactement ce qui etait impossible avec de vrais joueurs
 * (voir docs : le GPS place les cinq membres d'une famille au meme endroit, la boussole
 * derive de 20 a 40 degres en interieur) — mais un robot n'a pas de position VRAIE. S'il
 * derive, personne ne peut s'en apercevoir. Le capteur qui etait faux pour nommer des
 * gens est le bon pour poser des fantomes.
 *
 * Si le telephone refuse ses capteurs, on ne refuse pas la partie : les robots se
 * deplacent alors d'eux-memes en travers de l'ecran.
 */

const ROBO = {
  on: false,
  vague: 0,
  robots: [],
  score: 0,
  vies: 3,
  munitions: 12,
  rechargeA: 0,
  mortA: 0,
  arme: 'pistolet',
  aTerre: 0,            /* fin de la courte mise a terre, ou l'on change d'arme */
  capteurs: false,
  yaw: 0, pitch: 0,       /* la ou on regarde, en degres, relatif au depart */
  yaw0: null, pitch0: null,
  fov: 62,                /* champ horizontal d'une camera arriere ordinaire */
  dernier: 0,
  finie: false,
};

const ROBO_VIES = 3;
/* Les chiffres viennent de la MEME table que le jeu a plusieurs (`armes.js`) : une arme
   ne doit pas se comporter autrement parce qu'on joue seul. */
const roboArmeStats = () => statsArme(ROBO.arme);
const ROBO_CHARGEUR_DEF = 12;
let roboDernierTir = 0;

/* ------------------------------------------------------------------- l'orientation */
const ecartAngle = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;

function surOrientation(e) {
  /* `webkitCompassHeading` (iOS) tourne dans l'autre sens qu'`alpha` : on s'en moque, on
     ne travaille qu'en ECART avec le point de depart. */
  const brut = typeof e.webkitCompassHeading === 'number' ? 360 - e.webkitCompassHeading : e.alpha;
  if (brut === null || brut === undefined) return;
  const beta = typeof e.beta === 'number' ? e.beta : 90;
  if (ROBO.yaw0 === null) { ROBO.yaw0 = brut; ROBO.pitch0 = beta; }
  ROBO.capteurs = true;
  ROBO.yaw = ecartAngle(brut, ROBO.yaw0);
  /* en portrait, `beta` vaut 90 quand on regarde droit devant */
  ROBO.pitch = Math.max(-60, Math.min(60, (beta - ROBO.pitch0)));
}

async function roboCapteurs() {
  try {
    const D = window.DeviceOrientationEvent;
    if (D && typeof D.requestPermission === 'function') {
      /* iOS : la demande DOIT partir d'un geste, d'ou l'appel depuis le bouton. */
      const rep = await D.requestPermission();
      if (rep !== 'granted') return false;
    }
    window.addEventListener('deviceorientationabsolute', surOrientation, true);
    window.addEventListener('deviceorientation', surOrientation, true);
    return true;
  } catch { return false; }
}

/* ------------------------------------------------------------------- la projection */
/* Un robot vu a `az` degres a notre droite se dessine a tant de pixels du centre. On
   garde la MEME echelle horizontale et verticale : un pixel est un pixel. */
function roboProjette(r, large, haut) {
  const pxParDegre = large / ROBO.fov;
  const dx = ecartAngle(r.az, ROBO.yaw) * pxParDegre;
  const dy = (ROBO.pitch - r.el) * pxParDegre;
  /* Un robot colle a l'ecran masquerait tout le reste : on le borne a 45 % de la
     largeur, ce qui le rend menacant sans rendre le jeu aveugle. */
  const taille = Math.min(large * 0.45, Math.max(26, (large * 0.22) / Math.max(0.18, r.dist)));
  return { x: large / 2 + dx, y: haut / 2 + dy, taille, dedans: Math.abs(dx) < large / 2 + taille && Math.abs(dy) < haut / 2 + taille };
}

/* ------------------------------------------------------------------------ la vague */
function roboVague() {
  ROBO.vague++;
  const n = Math.min(6, 1 + ROBO.vague);
  const vie = 1 + Math.floor((ROBO.vague - 1) / 3);
  for (let i = 0; i < n; i++) {
    /* repartis tout autour : il FAUT se retourner, sinon autant jouer a un jeu de tir
       ordinaire sur un ecran. */
    const az = -180 + (360 / n) * i + (Math.random() * 40 - 20);
    ROBO.robots.push({
      az, el: Math.random() * 24 - 10, dist: 1 + Math.random() * 0.5,
      vie, vieMax: vie, prochainTir: 0, touche: 0, mort: 0,
      vitesse: 0.055 + ROBO.vague * 0.012 + Math.random() * 0.02,
      balance: Math.random() * 6.28,
    });
  }
  annonce('VAGUE ' + ROBO.vague, '#e0a33a');
  bip(520, 0.09, 'square', 0.12);
  setTimeout(() => bip(780, 0.12, 'square', 0.12), 120);
}

/* ------------------------------------------------------------------------- le temps */
function roboTic(ms) {
  if (!ROBO.on || ROBO.finie) return;
  const dt = Math.min(0.05, (ms - (ROBO.dernier || ms)) / 1000);
  ROBO.dernier = ms;
  const t = ms;

  if (ROBO.rechargeA && t >= ROBO.rechargeA) { ROBO.munitions = roboArmeStats().chargeur; ROBO.rechargeA = 0; roboEtat(); }
  if (ROBO.mortA) { if (t >= ROBO.mortA) roboFin(); return; }
  /* A TERRE : quelques secondes d'arret ou l'on choisit son arme, comme a plusieurs. On
     ne tire pas et les robots ne nous touchent pas. */
  if (ROBO.aTerre) { if (t >= ROBO.aTerre) { ROBO.aTerre = 0; roboEtat(); } else { roboEtat(); return; } }

  for (const r of ROBO.robots) {
    if (r.mort) { r.mort += dt; continue; }
    r.dist = Math.max(0.3, r.dist - r.vitesse * dt);
    /* ils ondulent un peu : une cible qui ne bouge pas se tire les yeux fermes */
    r.balance += dt * 1.6;
    r.az += Math.sin(r.balance) * dt * 6;
    r.el = r.el + Math.sin(r.balance * 0.7) * dt * 3;
    if (r.dist <= 0.52) {
      if (!r.prochainTir) r.prochainTir = t + 1400;
      else if (t >= r.prochainTir) {
        r.prochainTir = t + 2200 + Math.random() * 900;
        roboNousTire(r);
      }
    }
  }
  ROBO.robots = ROBO.robots.filter((r) => r.mort < 0.6);
  if (!ROBO.robots.length) roboVague();
}

function roboNousTire(r) {
  if (ROBO.aTerre) return;          /* a terre, on ne prend plus de coups */
  r.feu = 1;
  ROBO.vies--;
  sonRecu();
  if (navigator.vibrate) navigator.vibrate([70, 50, 70]);
  const f = $('#flash');
  f.classList.add('mal'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  setTimeout(() => f.classList.remove('mal'), 200);
  if (ROBO.vies <= 0) { ROBO.vies = 0; ROBO.mortA = performance.now() + 1500; annonce('DÉTRUIT', '#e0483c'); }
  else ROBO.aTerre = performance.now() + 3000;
  roboEtat();
}

/* --------------------------------------------------------------------- le dessin */
function roboDessineUn(X, p, r) {
  const { x, y, taille } = p;
  const d = taille / 2;
  X.save();
  X.translate(x, y);
  if (r.mort) { const k = 1 + r.mort * 2.2; X.globalAlpha = Math.max(0, 1 - r.mort / 0.6); X.scale(k, k); }
  /* la carcasse */
  X.beginPath();
  X.moveTo(0, -d); X.lineTo(d * 0.82, -d * 0.4); X.lineTo(d * 0.82, d * 0.45);
  X.lineTo(0, d); X.lineTo(-d * 0.82, d * 0.45); X.lineTo(-d * 0.82, -d * 0.4);
  X.closePath();
  const g = X.createLinearGradient(0, -d, 0, d);
  g.addColorStop(0, '#5c6876');
  g.addColorStop(1, '#1b212a');
  X.fillStyle = g; X.fill();
  X.lineWidth = Math.max(1.5, d * 0.07); X.strokeStyle = r.feu ? '#ffb36a' : '#0c1016'; X.stroke();
  /* l'oeil : c'est lui qu'on voit de loin, et il s'allume quand le robot va tirer */
  const pret = r.prochainTir && performance.now() > r.prochainTir - 500;
  X.beginPath(); X.arc(0, -d * 0.05, d * 0.3, 0, 6.2832);
  X.fillStyle = pret ? '#ffd27a' : '#e0483c'; X.fill();
  X.beginPath(); X.arc(0, -d * 0.05, d * 0.13, 0, 6.2832);
  X.fillStyle = '#fff'; X.fill();
  /* la vie, au-dessus */
  if (!r.mort && r.vieMax > 1) {
    const l = d * 1.2, h = Math.max(3, d * 0.1);
    X.fillStyle = '#ffffff33'; X.fillRect(-l / 2, -d * 1.35, l, h);
    X.fillStyle = '#e0483c'; X.fillRect(-l / 2, -d * 1.35, l * (r.vie / r.vieMax), h);
  }
  X.restore();
  if (r.feu) { r.feu = 0; }
}

/* UNE FLECHE AU BORD POUR CEUX QU'ON NE VOIT PAS. Sans elle, on tourne sur soi-meme en
   cherchant d'ou vient le tir, et un jeu ou l'on cherche sans indice n'est pas un jeu. */
function roboFleche(X, p, large, haut) {
  const cx = large / 2, cy = haut / 2;
  const a = Math.atan2(p.y - cy, p.x - cx);
  const rx = large / 2 - 26, ry = haut / 2 - 26;
  const k = Math.min(Math.abs(rx / Math.cos(a)) || 1e9, Math.abs(ry / Math.sin(a)) || 1e9);
  const x = cx + Math.cos(a) * k, y = cy + Math.sin(a) * k;
  X.save(); X.translate(x, y); X.rotate(a);
  X.beginPath(); X.moveTo(14, 0); X.lineTo(-10, 9); X.lineTo(-10, -9); X.closePath();
  X.fillStyle = '#e0483c'; X.globalAlpha = 0.85; X.fill();
  X.restore();
}

function roboDessine(X, large, haut) {
  X.clearRect(0, 0, large, haut);
  for (const r of ROBO.robots) {
    const p = roboProjette(r, large, haut);
    if (p.dedans) roboDessineUn(X, p, r);
    else if (!r.mort) roboFleche(X, p, large, haut);
  }
}

/* ----------------------------------------------------------------------- le tir */
/* En solo, viser c'est de la geometrie : pas de modele, pas d'attente. */
function roboVise(large, haut) {
  let meilleur = null, mieux = 1e9;
  for (const r of ROBO.robots) {
    if (r.mort) continue;
    const p = roboProjette(r, large, haut);
    if (!p.dedans) continue;
    const d = Math.hypot(p.x - large / 2, p.y - haut / 2);
    if (d < p.taille * 0.55 && d < mieux) { mieux = d; meilleur = r; }
  }
  return meilleur;
}

function roboTir(large, haut) {
  const t = performance.now();
  const A = roboArmeStats();
  if (ROBO.mortA || ROBO.finie || ROBO.aTerre) return;
  if (t - roboDernierTir < A.cadence) return;
  if (ROBO.rechargeA) { sonVide(); return; }
  if (ROBO.munitions <= 0) { ROBO.rechargeA = t + A.recharge; sonVide(); roboEtat(); return; }
  roboDernierTir = t;
  ROBO.munitions--;
  if (ROBO.munitions === 0) ROBO.rechargeA = t + A.recharge;
  sonArme(ROBO.arme);
  if (navigator.vibrate) navigator.vibrate(18);
  const arme = $('#arme');
  arme.classList.remove('tire'); void arme.offsetWidth; arme.classList.add('tire');
  const f = $('#flash');
  f.classList.remove('mal'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');

  const cible = roboVise(large, haut);
  if (cible) {
    cible.vie -= A.degats;
    cible.touche = t;
    if (cible.vie <= 0) {
      cible.mort = 0.0001;
      ROBO.score += 10;
      sonTouche();
      annonce('+10', '#36c08a');
    } else { bip(1200, 0.05, 'square', 0.1); }
  }
  roboEtat();
}

/* ------------------------------------------------------- le HUD, celui de la partie */
/* On fabrique l'etat qu'un salon aurait envoye : tout l'affichage (vies, chargeur, arme,
   jauge de recharge, cadre rouge) est alors celui du jeu a plusieurs, sans une ligne de
   plus. Un deuxieme HUD aurait diverge du premier des la semaine suivante. */
function roboEtat() {
  MOI = 'solo';
  VUE = {
    phase: 'partie', vies: ROBO_VIES, chargeur: roboArmeStats().chargeur,
    recharge: roboArmeStats().recharge, armes: {},
    maintenant: performance.now(), reste: 0, score: { rouge: ROBO.score, bleu: 0 },
    journal: [],
    joueurs: [{
      id: 'solo', nom: 'Moi', equipe: 'rouge', vies: ROBO.vies,
      vivant: !ROBO.mortA && !ROBO.aTerre,
      touches: ROBO.score, recu: 0, munitions: ROBO.munitions, arme: ROBO.arme,
      renaitA: ROBO.aTerre ? Date.now() + Math.max(0, ROBO.aTerre - performance.now()) : 0,
      rechargeA: ROBO.rechargeA, pret: true,
    }],
  };
  /* la table des armes vient de la page, pas d'un salon : en solo il n'y a personne a
     qui demander, et ce sont les memes chiffres. */
  for (const k of Object.keys(ARMES_VUE)) VUE.armes[k] = ARMES_VUE[k].stats;
  dessineJeu();
  /* Le bandeau du haut est celui de la partie a plusieurs : il affiche un score par
     EQUIPE presente, et en solo il n'y en a qu'une. Les robots encore debout se
     comptent donc a cote de la vague, la ou on lit le temps a plusieurs. */
  const debout = ROBO.robots.filter((r) => !r.mort).length;
  $('#chrono').textContent = `vague ${ROBO.vague} · ${debout}`;
}

async function roboDemarre() {
  Object.assign(ROBO, {
    on: true, vague: 0, robots: [], score: 0, vies: ROBO_VIES,
    munitions: statsArme(ROBO.arme).chargeur, aTerre: 0,
    rechargeA: 0, mortA: 0, yaw0: null, pitch0: null, yaw: 0, pitch: 0, dernier: 0, finie: false,
  });
  ecran('ecrJeu');
  $('#etiquettes').innerHTML = '';
  $('#etiquettes').dataset.cle = '';
  if (!camJeu) { try { camJeu = await camera($('#vJeu'), 'environment'); } catch (e) { annonce('caméra : ' + e.message); } }
  await roboCapteurs();
  roboEtat();
  roboVague();
  if (!ROBO.capteurs) setTimeout(() => { if (!ROBO.capteurs) annonce('sans boussole : ils viennent à toi', '#8b97a8'); }, 1500);
}

function roboFin() {
  ROBO.finie = true;
  ROBO.on = false;
  coupe(camJeu); camJeu = null;
  VUE = { phase: 'fin', vies: ROBO_VIES, chargeur: ROBO_CHARGEUR_DEF, reste: 0,
    score: { rouge: ROBO.score, bleu: 0 }, journal: [],
    joueurs: [{ id: 'solo', nom: 'Moi', equipe: 'rouge', vies: 0, vivant: false, touches: ROBO.score, recu: 0 }] };
  ecran('ecrFin');
  $('#titreFin').textContent = 'Vague ' + ROBO.vague;
  $('#sousFin').textContent = ROBO.score + ' points';
  $('#listeFin').innerHTML = `<li class="r"><span>robots détruits</span><span class="pret">${ROBO.score / 10}</span></li>`;
}

/* Sans capteurs, ce sont les robots qui bougent : on ne laisse pas un telephone sans
   boussole devant une partie injouable. */
function roboSansCapteurs(dt) {
  if (ROBO.capteurs) return;
  for (const r of ROBO.robots) if (!r.mort) r.az += (r.az > 0 ? -1 : 1) * dt * 14;
}

/* Changer d'arme en solo : seulement a terre, comme a plusieurs — sinon on passerait au
   sniper a l'instant precis ou un robot arrive. */
function roboArme(quoi) {
  if (!statsArme(quoi) || (!ROBO.aTerre && ROBO.vague > 0 && ROBO.robots.length)) return;
  ROBO.arme = quoi;
  ROBO.munitions = statsArme(quoi).chargeur;
  ROBO.rechargeA = 0;
  roboEtat();
}
