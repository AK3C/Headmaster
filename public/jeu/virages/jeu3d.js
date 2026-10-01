/* VIRAGES — la boucle du jeu.
   Le pilotage n'a pas change en passant a la 3D : la moto avance toute seule, et il
   faut MAINTENIR la fleche du bon cote pendant toute la duree du virage. Ce qui a
   change, c'est ce qu'on voit — et donc la camera. */
import * as THREE from 'three';
import { CIRCUITS } from './circuits.js';
import { construirePiste } from './piste.js';
import { trace3d } from './trace3d.js';
import { construireMonde } from './monde.js';
import { construireCockpit } from './cockpit3d.js';

const $ = (s) => document.querySelector(s);
const G = 9.81, MU = 1.15;
const ACC = 3.2, FREIN = 6.5;
const ANTICIP = 18;                 // m : le virage est annonce avant qu'on y entre
const SEUIL = 0.75;                 // part du virage a tenir pour le valider

/* ------------------------------------------------------------------ rendu */
const cv = $('#vue');
const rendu = new THREE.WebGLRenderer({ antialias: true, canvas: cv, powerPreference: 'high-performance' });
rendu.setPixelRatio(Math.min(2, devicePixelRatio || 1));
rendu.toneMapping = THREE.ACESFilmicToneMapping;
rendu.toneMappingExposure = 0.66;
rendu.outputColorSpace = THREE.SRGBColorSpace;

const camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.12, 3000);
let scene = null, cockpit = null;

const mc = $('#mini'), mx = mc.getContext('2d');

/* ------------------------------------------------------------------ etat */
let piste = null, T = null, cle = null;
let s, v, vBase, lean, ecart, enJeu = false;
let serie, tour, tTour, best, tOk, tVir, virCourant, fautesTour;
const touche = { g: false, d: false };
const AV = new THREE.Vector3(), DR = new THREE.Vector3(), UP = new THREE.Vector3(), CIB = new THREE.Vector3();

function charger(k) {
  cle = k;
  piste = construirePiste(CIRCUITS[k]);
  T = trace3d(piste);

  if (scene) {
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
  }
  scene = new THREE.Scene();
  scene.add(camera);
  construireMonde(scene, T, {}, rendu);
  if (!cockpit) { cockpit = construireCockpit(camera); cockpit.reglerCamera(camera); }

  $('#nom').textContent = piste.nom;
  $('#lieu').textContent = piste.lieu;
  [...$('#circuits').children].forEach((b) => b.classList.toggle('on', b.dataset.k === k));
  reset();
}

function reset() {
  s = 0; v = 22; vBase = 30; lean = 0; ecart = 0;
  serie = 0; tour = 1; tTour = 0; best = null; tOk = 0; tVir = 0;
  virCourant = null; fautesTour = 0;
  piste.virages.forEach((x) => (x._st = null));
}

/* ------------------------------------------------------------------ pilotage */
function sortie(txt) {
  v = Math.max(9, v * 0.5);
  serie = 0; fautesTour++;
  const f = $('#flash'), m = $('#msg');
  m.textContent = txt; f.classList.add('on'); m.classList.add('on');
  clearTimeout(sortie._t1); clearTimeout(sortie._t2);
  sortie._t1 = setTimeout(() => f.classList.remove('on'), 110);
  sortie._t2 = setTimeout(() => m.classList.remove('on'), 650);
}

function cloturer(vir) {
  if (!vir._st || vir._st.juge) return;
  vir._st.juge = true;
  const t = vir._st.ok + vir._st.ko;
  if (t > 0 && vir._st.ok / t >= SEUIL) serie++;
  else if (!vir._st.sorti) sortie('TROP TÔT RELÂCHÉ');
}

function majPilotage(dt, auto) {
  const vir = piste.virageEn(s, ANTICIP);
  if (vir !== virCourant) {
    if (virCourant) cloturer(virCourant);
    if (vir) vir._st = { ok: 0, ko: 0, juge: false, sorti: false };
    virCourant = vir;
  }

  let g = touche.g, d = touche.d;
  if (auto) { g = !!(vir && vir.dir < 0); d = !!(vir && vir.dir > 0); }

  let tenu = false;
  if (vir) {
    const dedans = s >= vir.s0 && s <= vir.s1;
    const bon = vir.dir > 0 ? d : g, faux = vir.dir > 0 ? g : d;
    tenu = bon && !faux;
    if (dedans) {
      tVir += dt;
      if (tenu) { vir._st.ok += dt; tOk += dt; } else vir._st.ko += dt;
      if (faux && !bon && !vir._st.sorti) { vir._st.sorti = true; vir._st.juge = true; sortie('MAUVAIS CÔTÉ'); }
    }
  }

  let vMax = vBase;
  for (let d2 = 0; d2 < 120; d2 += 6) {
    const p = piste.virageEn(s + d2, 0);
    if (!p) continue;
    const lim = Math.sqrt(MU * G * p.r);
    vMax = Math.min(vMax, Math.sqrt(lim * lim + 2 * FREIN * d2));
  }
  v += (v < vMax ? ACC : -FREIN * 1.6) * dt;
  v = Math.max(7, Math.min(v, vMax + 0.5));

  const c = piste.courbure(s);
  let cible = 0;
  if (c !== 0 && tenu) cible = Math.sign(c) * Math.min(52, Math.atan((v * v) * Math.abs(c) / G) / Math.PI * 180);
  lean += (cible - lean) * Math.min(1, 7 * dt);

  /* La TRAJECTOIRE : on vise la corde quand on tient le virage, on part a l'exterieur
     quand on le rate. C'est la seule chose qui distingue visuellement un virage reussi
     d'un virage subi — le chiffre de la serie ne se regarde pas en roulant. */
  const rate = c !== 0 && !tenu && s >= (virCourant ? virCourant.s0 : 0);
  const eCible = c !== 0 ? (rate ? -Math.sign(c) * 6.5 : Math.sign(c) * 2.1) : 0;
  ecart += (eCible - ecart) * Math.min(1, (rate ? 2.2 : 1.3) * dt);

  s += v * dt; tTour += dt;
  if (s >= piste.len) {
    s -= piste.len;
    if (fautesTour === 0) { vBase = Math.min(62, vBase + 2); best = best == null ? tTour : Math.min(best, tTour); }
    tour++; tTour = 0; fautesTour = 0;
    piste.virages.forEach((x) => (x._st = null));
    virCourant = null;
  }
}

/* ------------------------------------------------------------------ camera */
let secousse = 0;
function placerCamera(dt) {
  const p = T.at(s);
  AV.set(Math.sin(p.cap), p.pente, -Math.cos(p.cap)).normalize();
  DR.set(Math.cos(p.cap), 0, Math.sin(p.cap));
  const rad = lean * Math.PI / 180;

  secousse += dt * (6 + v * 0.35);
  const tremble = Math.min(1, v / 40) * 0.006;

  camera.position.set(
    p.x + DR.x * ecart + Math.sin(secousse * 3.1) * tremble,
    p.y + 1.30 + p.dev * ecart + Math.sin(secousse * 5.7) * tremble * 1.6,
    p.z + DR.z * ecart + Math.cos(secousse * 2.7) * tremble);

  /* Le roulis de la camera ne suit qu'une PART de l'angle : un pilote garde la tete
     plus droite que sa moto, et un ecran qui bascule a 50° est illisible.
     LE SENS : pencher a droite incline la tete a droite, donc l'horizon MONTE a
     droite. La rotation se fait autour de l'axe AVANT, qui s'eloigne de nous —
     le signe y est donc l'inverse de celui qu'on ecrit spontanement. */
  UP.set(0, 1, 0).applyAxisAngle(AV, rad * 0.34);
  camera.up.copy(UP);

  const q = T.at(s + 30);
  CIB.set(q.x + DR.x * ecart * 0.6, q.y + 1.9, q.z + DR.z * ecart * 0.6);
  camera.lookAt(CIB);

  // le champ s'ouvre avec la vitesse : c'est ce qui fait « ca va vite », pas le compteur
  const fov = 62 + Math.min(22, v * 0.42);
  if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

/* ------------------------------------------------------------------ minimap et HUD */
function minimap() {
  const W = mc.clientWidth || 300, H = mc.clientHeight || 170;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (mc.width !== W * dpr) { mc.width = W * dpr; mc.height = H * dpr; }
  mx.setTransform(dpr, 0, 0, dpr, 0, 0);
  mx.clearRect(0, 0, W, H);
  const R = Math.min(W, H) - 26, cx = W / 2, cy = H / 2;
  const P = (p) => [cx + p.x * R, cy + p.y * R];

  mx.lineJoin = mx.lineCap = 'round';
  mx.strokeStyle = '#2d3946'; mx.lineWidth = 9;
  mx.beginPath();
  piste.points.forEach((p, i) => { const [a, b] = P(p); i ? mx.lineTo(a, b) : mx.moveTo(a, b); });
  mx.closePath(); mx.stroke();

  const vir = piste.virageEn(s, ANTICIP);
  if (vir) {
    mx.strokeStyle = '#ff6a2b'; mx.lineWidth = 9;
    mx.beginPath();
    let d = false;
    for (const p of piste.points) {
      if (p.s < vir.s0 || p.s > vir.s1) continue;
      const [a, b] = P(p); d ? mx.lineTo(a, b) : (mx.moveTo(a, b), d = true);
    }
    mx.stroke();
  }
  const [a, b] = P(piste.posSur(s));
  mx.fillStyle = 'rgba(255,106,43,.22)';
  mx.beginPath(); mx.arc(a, b, 9, 0, 7); mx.fill();
  mx.fillStyle = '#ff6a2b';
  mx.beginPath(); mx.arc(a, b, 4.5, 0, 7); mx.fill();
  const [c0, d0] = P(piste.posSur(0));
  mx.fillStyle = '#e6edf3'; mx.fillRect(c0 - 4, d0 - 4, 8, 8);
}

function hud() {
  const vir = piste.virageEn(s, ANTICIP);
  const suiv = piste.virages.find((x) => x.s0 > (vir ? vir.s1 : s)) || piste.virages[0];
  let ordre = null;
  if (vir) {
    const fleche = vir.dir > 0 ? '▶' : '◀';
    if (s < vir.s0) {
      $('#hOrdreT').textContent = 'PRÉPARE ' + fleche;
      $('#hOrdre').textContent = ((vir.s0 - s) / Math.max(v, 1)).toFixed(1) + ' s';
      ordre = { texte: fleche, couleur: '#8b97a8' };
    } else {
      $('#hOrdreT').textContent = 'MAINTIENS ' + fleche;
      $('#hOrdre').textContent = ((vir.s1 - s) / Math.max(v, 1)).toFixed(1) + ' s';
      ordre = { texte: fleche, couleur: '#ff6a2b' };
    }
  } else { $('#hOrdreT').textContent = 'LIGNE DROITE'; $('#hOrdre').textContent = '—'; }

  $('#hSuiv').textContent = suiv ? (suiv.dir > 0 ? '▶ droite' : '◀ gauche') : '—';
  $('#hAngle').textContent = Math.abs(lean).toFixed(0) + '°';
  $('#hJauge').style.width = Math.min(100, Math.abs(lean) / 52 * 78) + '%';
  $('#sTour').textContent = tour;
  $('#sSerie').textContent = '×' + serie;
  $('#sPrec').textContent = tVir > 1 ? (tOk / tVir * 100).toFixed(0) + ' %' : '—';
  $('#sBest').textContent = best == null ? '—'
    : Math.floor(best / 60) + ':' + (best % 60).toFixed(1).padStart(4, '0');

  // la vitesse ne s'ecrit PAS sur l'ecran : elle est sur le compteur, comme en vrai
  cockpit.majCadran(v * 3.6, Math.min(1, v / 52), ordre);
}

/* ------------------------------------------------------------------ boucle */
function taille() {
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  rendu.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

let tPrec = 0;
function boucle(t) {
  const dt = Math.min(0.05, (t - tPrec) / 1000 || 0.016); tPrec = t;
  taille();
  majPilotage(dt, !enJeu);        // hors jeu : tour de demonstration en pilotage auto
  placerCamera(dt);
  minimap(); hud();
  rendu.render(scene, camera);
  requestAnimationFrame(boucle);
}

/* ------------------------------------------------------------------ entrees */
addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') { touche.g = true; e.preventDefault(); }
  if (e.key === 'ArrowRight') { touche.d = true; e.preventDefault(); }
  if (e.key === 'Escape') { enJeu = false; $('#accueil').classList.remove('off'); }
  if (e.key === ' ' && !enJeu) $('#go').click();
});
addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft') touche.g = false;
  if (e.key === 'ArrowRight') touche.d = false;
});

/* Au doigt : la moitie gauche ou droite de la vue vaut la fleche du meme cote, en
   MAINTIEN. Les doigts sont suivis par leur `pointerId` — lever le second ne doit pas
   relacher le premier. */
{
  const zone = $('#scene');
  const doigts = new Map();
  const relire = () => {
    touche.g = [...doigts.values()].includes('g');
    touche.d = [...doigts.values()].includes('d');
  };
  const poser = (e) => {
    if (!enJeu) return;
    const r = zone.getBoundingClientRect();
    doigts.set(e.pointerId, e.clientX < r.left + r.width / 2 ? 'g' : 'd');
    relire(); e.preventDefault();
  };
  const lever = (e) => { doigts.delete(e.pointerId); relire(); };
  zone.addEventListener('pointerdown', poser);
  zone.addEventListener('pointerup', lever);
  zone.addEventListener('pointercancel', lever);
  zone.addEventListener('pointerleave', lever);
}

$('#go').onclick = () => { reset(); enJeu = true; $('#accueil').classList.add('off'); };

for (const k of Object.keys(CIRCUITS)) {
  const b = document.createElement('button');
  b.textContent = CIRCUITS[k].nom; b.dataset.k = k;
  b.onclick = () => { charger(k); enJeu = false; $('#accueil').classList.remove('off'); };
  $('#circuits').appendChild(b);
}

const qs = new URLSearchParams(location.search);
charger(CIRCUITS[qs.get('c')] ? qs.get('c') : 'ecuyers');
if (qs.has('auto')) { enJeu = false; $('#accueil').classList.add('off'); }
if (qs.has('s')) { s = +qs.get('s'); v = +(qs.get('v') || 28); }
requestAnimationFrame(boucle);
