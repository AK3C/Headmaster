// Construit une piste jouable à partir d'une définition de CIRCUITS :
//  - .len          longueur totale (m)
//  - .virages[]    { dir, r, s0, s1, angle }  (abscisses curvilignes)
//  - .courbure(s)  rad/m, signée (+ = droite)
//  - .points[]     polyline {x, y, s} refermée, pour la minimap
const RAD = Math.PI / 180;

export function construirePiste(def) {
  const virages = [];
  let s = 0;
  for (const seg of def.segs) {
    if (seg.d != null) { s += seg.d; continue; }
    const t = seg.t, l = t.r * t.a * RAD;
    virages.push({ dir: t.dir, r: t.r, angle: t.a, s0: s, s1: s + l });
    s += l;
  }
  const len = s;

  const courbure = (sq) => {
    let x = ((sq % len) + len) % len;
    for (const v of virages) if (x >= v.s0 && x <= v.s1) return (v.dir / v.r);
    return 0;
  };
  const virageEn = (sq, anticipation = 0) => {
    let x = ((sq % len) + len) % len;
    for (const v of virages) if (x >= v.s0 - anticipation && x <= v.s1) return v;
    return null;
  };

  // --- tracé : intégration du cap, puis fermeture douce de la boucle ---
  const pas = 3;
  const pts = [];
  let hx = 0, hy = 0, cap = 0;
  for (let d = 0; d <= len; d += pas) {
    pts.push({ x: hx, y: hy, s: d });
    const c = courbure(d + pas / 2);
    cap += c * pas;
    hx += Math.sin(cap) * pas;
    hy -= Math.cos(cap) * pas;
  }
  const dx = pts[pts.length - 1].x, dy = pts[pts.length - 1].y;
  for (const p of pts) { const k = p.s / len; p.x -= dx * k; p.y -= dy * k; }

  // --- normalisation dans un carré de 1 ---
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const ech = 1 / Math.max(maxX - minX, maxY - minY);
  const ox = (minX + maxX) / 2, oy = (minY + maxY) / 2;
  const points = pts.map((p) => ({ x: (p.x - ox) * ech, y: (p.y - oy) * ech, s: p.s }));

  const posSur = (sq) => {
    const x = ((sq % len) + len) % len;
    return points[Math.min(points.length - 1, Math.round(x / pas))];
  };

  return { ...def, len, virages, courbure, virageEn, points, posSur };
}
