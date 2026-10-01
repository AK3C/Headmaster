/* TEXTURES PROCEDURALES. Aucune image n'est telechargee : tout est peint dans un
   canvas au demarrage, puis envoye au GPU. C'est ce qui permet un rendu « matiere »
   sans depot de 30 Mo, et ca se regle par des chiffres plutot que par Photoshop. */
import * as THREE from 'three';

/** Generateur deterministe : deux lancements doivent donner le meme bitume. */
function rng(graine) {
  let a = graine >>> 0;
  return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
}

/** Bruit de valeur lisse, echantillonne sur une grille puis interpole. */
function bruitGrille(n, graine) {
  const r = rng(graine), g = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) g[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const w = (a, b, t) => a + (b - a) * (t * t * (3 - 2 * t));
    const A = g[((yi % n) + n) % n * n + ((xi % n) + n) % n];
    const B = g[((yi % n) + n) % n * n + (((xi + 1) % n) + n) % n];
    const C = g[(((yi + 1) % n) + n) % n * n + ((xi % n) + n) % n];
    const D = g[(((yi + 1) % n) + n) % n * n + (((xi + 1) % n) + n) % n];
    return w(w(A, B, fx), w(C, D, fx), fy);
  };
}

function canvas(t) {
  const c = document.createElement('canvas');
  c.width = c.height = t;
  return c;
}

/**
 * Le bitume. Trois echelles superposees : la teinte generale (taches de reparation),
 * le granulat (ce qu'on voit a deux metres), et le grain fin. Sans les trois, on
 * obtient soit une moquette, soit un aplat.
 */
export function bitume(t = 1024) {
  const c = canvas(t), x = c.getContext('2d');
  const large = bruitGrille(8, 7), moyen = bruitGrille(64, 21), fin = bruitGrille(256, 99);
  const im = x.createImageData(t, t);
  for (let j = 0; j < t; j++) {
    for (let i = 0; i < t; i++) {
      const u = i / t, v = j / t;
      let n = 0.52 + 0.16 * (large(u * 8, v * 8) - .5)
                   + 0.30 * (moyen(u * 64, v * 64) - .5)
                   + 0.26 * (fin(u * 256, v * 256) - .5);
      n = Math.max(0, Math.min(1, n));
      const g = 46 + n * 88;
      const k = (j * t + i) * 4;
      im.data[k] = g * .98; im.data[k + 1] = g; im.data[k + 2] = g * 1.06; im.data[k + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  // granulats : les eclats clairs qui accrochent la lumiere rasante
  const r = rng(5);
  for (let i = 0; i < t * 14; i++) {
    const a = r();
    x.fillStyle = a > .5 ? `rgba(215,220,228,${.05 + a * .12})` : `rgba(12,14,18,${.06 + a * .16})`;
    x.fillRect(r() * t, r() * t, 1 + r() * 2, 1 + r() * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** La carte de relief, derivee de la luminance : le bitume doit ACCROCHER la lumiere. */
export function normalDepuis(tex, force = 2.2) {
  const src = tex.image, t = src.width;
  const sc = document.createElement('canvas'); sc.width = sc.height = t;
  const sx = sc.getContext('2d'); sx.drawImage(src, 0, 0);
  const d = sx.getImageData(0, 0, t, t).data;
  const out = sx.createImageData(t, t);
  const L = (i, j) => d[(((j + t) % t) * t + ((i + t) % t)) * 4] / 255;
  for (let j = 0; j < t; j++) {
    for (let i = 0; i < t; i++) {
      const dx = (L(i + 1, j) - L(i - 1, j)) * force;
      const dy = (L(i, j + 1) - L(i, j - 1)) * force;
      const l = Math.hypot(dx, dy, 1);
      const k = (j * t + i) * 4;
      out.data[k] = (-dx / l * .5 + .5) * 255;
      out.data[k + 1] = (-dy / l * .5 + .5) * 255;
      out.data[k + 2] = (1 / l * .5 + .5) * 255;
      out.data[k + 3] = 255;
    }
  }
  sx.putImageData(out, 0, 0);
  const n = new THREE.CanvasTexture(sc);
  n.wrapS = n.wrapT = THREE.RepeatWrapping;
  n.anisotropy = 8;
  return n;
}

/** L'herbe : un vert bruite, plus sombre par plaques. Vue de loin, c'est suffisant. */
export function herbe(t = 512) {
  const c = canvas(t), x = c.getContext('2d');
  const large = bruitGrille(16, 3), fin = bruitGrille(128, 55);
  const im = x.createImageData(t, t);
  for (let j = 0; j < t; j++) {
    for (let i = 0; i < t; i++) {
      const u = i / t, v = j / t;
      const n = .5 + .34 * (large(u * 16, v * 16) - .5) + .42 * (fin(u * 128, v * 128) - .5);
      const k = (j * t + i) * 4;
      im.data[k] = 42 + n * 46; im.data[k + 1] = 62 + n * 74; im.data[k + 2] = 30 + n * 34;
      im.data[k + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Le vibreur : rouge et blanc, sale. Les bandes courent le long de la piste. */
export function vibreur(t = 256) {
  const c = canvas(t), x = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    x.fillStyle = i % 2 ? '#e8e4dc' : '#c03028';
    x.fillRect(0, i * t / 8, t, t / 8);
  }
  const r = rng(11);
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = `rgba(30,26,24,${.05 + r() * .14})`;
    x.fillRect(r() * t, r() * t, 1 + r() * 3, 1 + r() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Le metal brosse des glissieres : une bande claire avec des rayures horizontales. */
export function metal(t = 256) {
  const c = canvas(t), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, t);
  g.addColorStop(0, '#9aa4ae'); g.addColorStop(.45, '#cfd6dd');
  g.addColorStop(.55, '#8e98a3'); g.addColorStop(1, '#b6bfc8');
  x.fillStyle = g; x.fillRect(0, 0, t, t);
  const r = rng(23);
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(${r() > .5 ? '255,255,255' : '40,46,54'},${.03 + r() * .1})`;
    x.fillRect(r() * t, r() * t, 8 + r() * 60, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
