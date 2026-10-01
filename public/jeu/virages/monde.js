/* LE MONDE : la piste et ce qui la borde, construits en vraie geometrie a partir du
   trace. Tout est genere au chargement — aucun modele a telecharger. */
import * as THREE from 'three';
import { Sky } from '/vendor/three/addons/Sky.js';
import * as TEX from './textures.js';

const PAS = 2;            // metres entre deux sections de piste
export const DEMI = 5.5;  // demi-largeur de la piste (11 m, comme aux Ecuyers)

/** Le repere local de la piste a l'abscisse s : point, vecteur « droite », hauteur. */
function repere(T, s) {
  const p = T.at(s);
  return { p, dx: Math.cos(p.cap), dz: Math.sin(p.cap) };
}

/**
 * Un ruban qui suit la piste entre deux offsets lateraux. C'est la brique de tout :
 * la piste, les vibreurs, les bas-cotes et le rail en sortent.
 * `haut` souleve le ruban (glissiere), `vertical` le dresse au lieu de le coucher.
 */
function ruban(T, o1, o2, opt = {}) {
  const n = Math.round(T.len / PAS);
  const pos = [], uv = [], idx = [];
  const rep = opt.repetV || 6;       // metres par repetition de texture dans la longueur
  const h1 = opt.h1 || 0, h2 = opt.h2 != null ? opt.h2 : h1;
  for (let i = 0; i <= n; i++) {
    const s = i * PAS;
    const { p, dx, dz } = repere(T, s);
    for (const [o, h, u] of [[o1, h1, 0], [o2, h2, 1]]) {
      pos.push(p.x + dx * o, p.y + o * p.dev + h, p.z + dz * o);
      uv.push(u, s / rep);
    }
    if (i < n) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Le ciel de Preetham + le soleil qui l'eclaire : les deux doivent etre d'accord,
 *  sinon la scene a deux heures differentes. */
function ciel(scene, o, renderer) {
  const sky = new Sky();
  sky.scale.setScalar(20000);
  const u = sky.material.uniforms;
  u.turbidity.value = o.turbidite;
  u.rayleigh.value = o.rayleigh;
  u.mieCoefficient.value = 0.005;
  u.mieDirectionalG.value = 0.8;
  const phi = THREE.MathUtils.degToRad(90 - o.hauteurSoleil);
  const theta = THREE.MathUtils.degToRad(o.azimutSoleil);
  const dir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
  u.sunPosition.value.copy(dir);
  scene.add(sky);

  /* L'ENVIRONNEMENT. Sans lui, tout ce qui est metallique rend NOIR : un materiau
     metallique ne fait que refleter, et il n'a rien a refleter. On cuit donc le ciel
     en carte d'environnement — la glissiere prend la couleur du jour, et toute la
     scene gagne la lumiere indirecte que deux sources ne donnent pas. */
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const cible = pmrem.fromScene(sky, 0.04);
    scene.environment = cible.texture;
    pmrem.dispose();
  }
  return dir;
}

export function construireMonde(scene, T, opt = {}, renderer = null) {
  const o = Object.assign({
    turbidite: 2.6, rayleigh: 2.8, hauteurSoleil: 34, azimutSoleil: 104,
    brouillard: 0.0010, couleurBrouillard: 0xc6d9ea,
  }, opt);

  const dirSoleil = ciel(scene, o, renderer);
  scene.fog = new THREE.FogExp2(o.couleurBrouillard, o.brouillard);

  const soleil = new THREE.DirectionalLight(0xfff2dd, 3.9);
  soleil.position.copy(dirSoleil).multiplyScalar(300);
  scene.add(soleil);
  scene.add(new THREE.HemisphereLight(0xbdd7f0, 0x4a5a38, 1.7));

  /* --- textures. Elles sont peintes une fois, puis repetees : c'est le nombre de
     repetitions qui donne l'echelle, et une echelle fausse se voit tout de suite
     (un bitume a grain de gravier, ou une moquette). */
  const bit = TEX.bitume(1024);
  bit.repeat.set(1, 1);
  const bitN = TEX.normalDepuis(bit, 2.4);
  const grass = TEX.herbe(512);
  const vib = TEX.vibreur(256);
  const met = TEX.metal(256);

  const matPiste = new THREE.MeshStandardMaterial({
    map: bit, normalMap: bitN, normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.92, metalness: 0.02, color: 0xffffff,
  });
  const gPiste = ruban(T, -DEMI, DEMI, { repetV: 11 });   // 11 m de long par repetition : le grain reste a l'echelle
  gPiste.attributes.uv.array.forEach(() => {});
  scene.add(new THREE.Mesh(gPiste, matPiste));

  // les deux lignes de bord, en geometrie et non en texture : elles doivent rester
  // nettes a cent metres, une texture les aurait brouillees
  const matLigne = new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: .8 });
  for (const k of [-1, 1]) {
    scene.add(new THREE.Mesh(ruban(T, k * (DEMI - 0.22), k * (DEMI - 0.02), { h1: .004, h2: .004 }), matLigne));
  }

  /* les traces de gomme : deux bandes sombres sur la trajectoire. C'est un detail,
     mais c'est LE detail qui dit qu'on roule la ou d'autres ont roule. */
  const matGomme = new THREE.MeshStandardMaterial({
    color: 0x2b2b30, roughness: .72, transparent: true, opacity: .32,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  for (const k of [-1, 1]) {
    scene.add(new THREE.Mesh(ruban(T, k * 1.1, k * 2.5, { h1: .003, h2: .003 }), matGomme));
  }

  // vibreurs : leur dessus, puis leur flanc — c'est le flanc qui leur donne 6 cm
  const matVib = new THREE.MeshStandardMaterial({ map: vib, roughness: .78 });
  const matVibFlanc = new THREE.MeshStandardMaterial({ color: 0x5a5148, roughness: .9 });
  for (const k of [-1, 1]) {
    scene.add(new THREE.Mesh(ruban(T, k * DEMI, k * (DEMI + 1.1), { h1: .02, h2: .075, repetV: 1.6 }), matVib));
    scene.add(new THREE.Mesh(ruban(T, k * (DEMI + 1.1), k * (DEMI + 1.12), { h1: .075, h2: -.02 }), matVibFlanc));
  }

  // bas-cotes : herbe jusqu'a 70 m, le terrain suit la piste
  const matHerbe = new THREE.MeshStandardMaterial({ map: grass, roughness: 1 });
  for (const k of [-1, 1]) {
    const g = ruban(T, k * (DEMI + 1.1), k * 70, { h1: -.03, h2: -1.6, repetV: 9 });
    scene.add(new THREE.Mesh(g, matHerbe));
  }

  /* --- glissiere : un ruban DRESSE, plus son ombre au sol. Sans elle, la piste
     flotte dans un pre ; c'est la piece qui dit « circuit ». */
  const matRail = new THREE.MeshStandardMaterial({
    map: met, roughness: .38, metalness: .55, envMapIntensity: 1.1, side: THREE.DoubleSide,
  });
  for (const k of [-1, 1]) {
    const n = Math.round(T.len / PAS);
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const s = i * PAS;
      const { p, dx, dz } = repere(T, s);
      const ox = p.x + dx * k * 10, oz = p.z + dz * k * 10, oy = p.y + k * 10 * p.dev;
      pos.push(ox, oy + 0.55, oz, ox, oy + 1.05, oz);
      uv.push(0, s / 4, 1, s / 4);
      if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, matRail));
  }

  // poteaux de glissiere : un seul maillage instancie, sinon c'est un objet tous les
  // quatre metres sur trois kilometres et demi
  const nbPoteaux = Math.floor(T.len / 4) * 2;
  const poteau = new THREE.InstancedMesh(
    new THREE.BoxGeometry(.12, 1.1, .12),
    new THREE.MeshStandardMaterial({ color: 0x8b949e, roughness: .5, metalness: .45 }),
    nbPoteaux);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), E = new THREE.Euler();
  let n2 = 0;
  for (let s = 0; s < T.len; s += 4) {
    for (const k of [-1, 1]) {
      const { p, dx, dz } = repere(T, s);
      E.set(0, -p.cap, 0);
      Q.setFromEuler(E);
      V.set(p.x + dx * k * 10, p.y + k * 10 * p.dev + .35, p.z + dz * k * 10);
      M.compose(V, Q, new THREE.Vector3(1, 1, 1));
      poteau.setMatrixAt(n2++, M);
    }
  }
  poteau.count = n2;
  scene.add(poteau);

  /* --- arbres : deux maillages instancies, poses au hasard mais TOUJOURS le meme
     hasard (le decor ne doit pas changer d'une partie a l'autre). */
  if (o.arbres !== false) {
    const nb = Math.floor(T.len / 14) * 2;
    const tronc = new THREE.InstancedMesh(new THREE.CylinderGeometry(.16, .26, 3.4, 5),
      new THREE.MeshStandardMaterial({ color: 0x5b4836, roughness: 1 }), nb);
    const feuille = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: 0x46632f, roughness: 1, flatShading: true }), nb);
    let m = 0, seed = 1;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let s = 0; s < T.len; s += 14) {
      for (const k of [-1, 1]) {
        if (rnd() > .62) continue;
        const { p, dx, dz } = repere(T, s + rnd() * 10);
        const o2 = k * (18 + rnd() * 34);
        const x = p.x + dx * o2, z = p.z + dz * o2, y = p.y - 1.4;
        const h = .8 + rnd() * .9;
        M.compose(new THREE.Vector3(x, y + 1.7 * h, z), new THREE.Quaternion(), new THREE.Vector3(h, h, h));
        tronc.setMatrixAt(m, M);
        const r = 1.9 + rnd() * 1.7;
        M.compose(new THREE.Vector3(x, y + 3.4 * h + r * .6, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(), rnd() * 3, rnd())),
          new THREE.Vector3(r, r * .82, r));
        feuille.setMatrixAt(m, M);
        m++;
      }
    }
    tronc.count = feuille.count = m;
    scene.add(tronc); scene.add(feuille);
  }

  // la ligne de depart : un damier, pose a plat
  const dam = document.createElement('canvas'); dam.width = dam.height = 64;
  const dx2 = dam.getContext('2d');
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    dx2.fillStyle = (i + j) % 2 ? '#f2f5f8' : '#1a1e24';
    dx2.fillRect(i * 8, j * 8, 8, 8);
  }
  const texDam = new THREE.CanvasTexture(dam);
  texDam.colorSpace = THREE.SRGBColorSpace;
  const gDep = ruban({ len: 1.2, at: (s) => T.at(s) }, -DEMI, DEMI, { h1: .006, h2: .006, repetV: .6 });
  scene.add(new THREE.Mesh(gDep, new THREE.MeshStandardMaterial({ map: texDam, roughness: .8 })));

  return { soleil, dirSoleil };
}
