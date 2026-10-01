/* LE TRACE EN 3D, en metres. `circuits.js` decrit le circuit en droites et virages ;
   ici on l'integre en une ligne centrale fermee, avec du relief et du devers.
   Rien n'est normalise : ce sont des metres, c'est le monde. */

/**
 * @param {object} piste  ce que rend `construirePiste` (courbure, len, virages)
 * @param {object} opt    {pas, relief:{amp, amp2}, devers}
 */
export function trace3d(piste, opt = {}) {
  const pas = opt.pas || 1;
  const len = piste.len;
  const n = Math.round(len / pas);

  /* Le cap accumule ne retombe jamais exactement sur un tour complet : la somme des
     angles du circuit vaut ~360°, pas 360,000°. On repartit l'ecart sur toute la
     longueur AVANT d'integrer — corriger la position apres coup laisse un decrochage
     d'orientation visible au passage de la ligne. */
  let capBrut = 0;
  for (let i = 0; i < n; i++) capBrut += piste.courbure(i * pas + pas / 2) * pas;
  const tours = Math.round(capBrut / (Math.PI * 2)) || 1;
  const corr = (capBrut - tours * Math.PI * 2) / len;

  const P = [];
  let x = 0, z = 0, cap = 0;
  const relief = opt.relief || { amp: 7, amp2: 2.6 };
  for (let i = 0; i <= n; i++) {
    const s = i * pas;
    const t = s / len * Math.PI * 2;
    const y = relief.amp * Math.sin(t * 2 + 0.7) + relief.amp2 * Math.sin(t * 5 + 2.1);
    // devers : la piste s'incline VERS l'interieur du virage, comme une vraie route
    const dev = Math.max(-0.10, Math.min(0.10, -piste.courbure(s) * (opt.devers != null ? opt.devers : 3.2)));
    P.push({ s, x, y, z, cap, dev });
    const c = piste.courbure(s + pas / 2) - corr;
    cap += c * pas;
    x += Math.sin(cap) * pas;
    z -= Math.cos(cap) * pas;
  }
  // fermeture douce : l'erreur residuelle de position, repartie le long du tour
  const dx = P[n].x, dz = P[n].z;
  for (const p of P) { const k = p.s / len; p.x -= dx * k; p.z -= dz * k; }

  const at = (s) => {
    let q = ((s % len) + len) % len;
    const i = Math.min(n - 1, Math.floor(q / pas));
    const a = P[i], b = P[i + 1], t = (q - a.s) / pas;
    // le cap s'interpole en tenant compte du saut de +-2pi
    let dc = b.cap - a.cap;
    if (dc > Math.PI) dc -= Math.PI * 2; else if (dc < -Math.PI) dc += Math.PI * 2;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      cap: a.cap + dc * t,
      dev: a.dev + (b.dev - a.dev) * t,
      pente: (b.y - a.y) / pas,
    };
  };

  return { points: P, pas, len, at };
}
