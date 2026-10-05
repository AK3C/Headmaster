/* Le moteur de mesure, isole du reste : c'est le coeur de l'app, et c'est la seule
 * partie qu'on peut eprouver hors navigateur (voir test-sinuosite.js).
 *
 * Principe : un routeur ne connait pas la notion de virage. On lui demande donc
 * seulement d'eviter les voies rapides, puis on MESURE le trace rendu — rayon de
 * courbure point par point, a pas constant. */
(function (root) {
  'use strict';

  const R_EARTH = 6371008.8;

  function dist(a, b) {                       // metres, entre [lon,lat]
    const dLat = (b[1] - a[1]) * Math.PI / 180;
    const dLon = (b[0] - a[0]) * Math.PI / 180;
    const la = a[1] * Math.PI / 180, lb = b[1] * Math.PI / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dLon / 2) ** 2;
    return 2 * R_EARTH * Math.asin(Math.sqrt(h));
  }

  function lineLength(pts) {
    let s = 0;
    for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
    return s;
  }

  /* Reechantillonner AVANT de mesurer, sinon on mesure la qualite du leve OSM et non
   * la route : la geometrie est dense dans les virages, pauvre en ligne droite. */
  function resample(pts, step) {
    if (pts.length < 2) return pts.slice();
    const out = [pts[0]];
    let a = pts[0], i = 1, reste = step;
    while (i < pts.length) {
      const b = pts[i], d = dist(a, b);
      if (d >= reste) {
        const t = reste / d;
        const np = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        out.push(np); a = np; reste = step;
      } else { reste -= d; a = b; i++; }
    }
    const last = pts[pts.length - 1];
    if (dist(out[out.length - 1], last) > 1) out.push(last);
    return out;
  }

  /* Rayon du cercle circonscrit a trois points consecutifs = rayon de courbure local.
   * On repasse en metres autour du point central : a cette echelle, l'approximation
   * plane coute moins qu'un metre et evite toute trigonometrie spherique. */
  function circumRadius(a, b, c) {
    const k = Math.cos(b[1] * Math.PI / 180) * 111320, m = 110540;
    const ax = (a[0] - b[0]) * k, ay = (a[1] - b[1]) * m;
    const cx = (c[0] - b[0]) * k, cy = (c[1] - b[1]) * m;
    const A = Math.hypot(ax, ay), C = Math.hypot(cx, cy);
    const B = Math.hypot(cx - ax, cy - ay);
    const aire2 = Math.abs(ax * cy - ay * cx);
    if (aire2 < 1e-9 || A === 0 || C === 0) return Infinity;
    return (A * B * C) / (2 * aire2);
  }

  const SEUIL_VIRAGE = 150;   // m : en-deca, on est dans un virage
  const SEUIL_SORTIE = 260;   // m : il faut VRAIMENT se redresser pour en sortir
  const TOLERANCE = 2;        // echantillons droits admis au milieu d'un virage
  const SEUIL_EPINGLE = 38;   // m : epingle
  const PAS = 15;             // m : pas de reechantillonnage
  const ARC_MIN = 18;         // m : en-deca, c'est un angle de rue, pas un virage

  /* `exclure` : les points de manoeuvre rendus par le routeur (tourner a droite,
   * rond-point, bretelle). Sans ce filtre, une sortie de lotissement et un giratoire
   * comptent comme des epingles, et une traversee de banlieue ressort plus sinueuse
   * qu'un col. Un virage de route n'est JAMAIS une manoeuvre : c'est exactement ce qui
   * les distingue. */
  function sinuosite(pts, exclure) {
    const P = resample(pts, PAS);
    const len = lineLength(pts);
    const radii = new Array(P.length).fill(Infinity);
    for (let i = 1; i < P.length - 1; i++) radii[i] = circumRadius(P[i - 1], P[i], P[i + 1]);

    const cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + dist(P[i - 1], P[i]));

    // Un virage = une SUITE de points courbes, pas un point isole : sans ce
    // regroupement, une epingle unique compterait pour dix virages.
    /* Hysteresis. Sans elle, un seul echantillon un peu plus ouvert au milieu d'une
     * epingle la coupe en deux virages — et un enchainement de courbes serrees ressort
     * compte double. On entre dans un virage sous 150 m de rayon, on n'en sort qu'apres
     * deux echantillons franchement redresses. */
    const turns = [];
    let cur = null, droits = 0;
    for (let i = 1; i < P.length - 1; i++) {
      if (radii[i] < SEUIL_VIRAGE) {
        droits = 0;
        if (!cur) cur = { i0: i, i1: i, rmin: radii[i] };
        else { cur.i1 = i; cur.rmin = Math.min(cur.rmin, radii[i]); }
      } else if (cur) {
        if (radii[i] < SEUIL_SORTIE && droits < TOLERANCE) { droits++; cur.i1 = i; }
        else { turns.push(cur); cur = null; droits = 0; }
      }
    }
    if (cur) turns.push(cur);

    // on jette les angles trop courts pour etre des virages...
    let gardes = turns.filter((t) => (cum[t.i1] - cum[t.i0]) >= ARC_MIN);
    // ...puis ceux qui tombent sur une manoeuvre (carrefour, giratoire, bretelle).
    if (exclure && exclure.length) {
      gardes = gardes.filter((t) => {
        const mid = P[Math.round((t.i0 + t.i1) / 2)];
        return !exclure.some((m) => dist(m, mid) < 40);
      });
    }
    turns.length = 0; gardes.forEach((t) => turns.push(t));

    turns.forEach((t) => {
      const mid = Math.round((t.i0 + t.i1) / 2);
      t.at = cum[mid]; t.pt = P[mid];
      t.len = cum[t.i1] - cum[t.i0];
      t.hairpin = t.rmin < SEUIL_EPINGLE;
      // vitesse d'equilibre pour ~0,55 g de deport lateral, bornee au raisonnable
      t.kmh = Math.round(Math.max(25, Math.min(90, Math.sqrt(t.rmin * 9.81 * 0.55) * 3.6)));
    });

    const km = Math.max(len / 1000, 0.2);
    const densite = turns.length / km;
    const serre = turns.length
      ? turns.reduce((s, t) => s + (1 - Math.min(t.rmin, 180) / 180), 0) / turns.length : 0;
    const score = Math.max(0, Math.min(10,
      10 * (0.55 * Math.min(densite / 10, 1) + 0.45 * serre)));

    const nb = Math.min(10, Math.max(4, Math.round(km)));
    const prof = new Array(nb).fill(0);
    turns.forEach((t) => { prof[Math.min(nb - 1, Math.floor((t.at / Math.max(len, 1)) * nb))]++; });

    /* Deux mesures, et il ne faut pas les confondre.
     *  - `enVirage` : combien de metres de route sont en courbe. Utile a afficher.
     *  - `qualite`  : les memes metres, ponderes par la SEVERITE du virage (au carre).
     *    C'est elle qui sert a decider : dix kilometres de courbes molles ne valent pas
     *    un kilometre d'epingles, et c'est pourtant ce que `enVirage` laissait croire. */
    const enVirage = turns.reduce((a, t) => a + t.len, 0);
    const qualite = turns.reduce((a, t) => {
      const severite = 1 - Math.min(t.rmin, 180) / 180;
      return a + t.len * severite * severite;
    }, 0);
    const meilleurRayon = turns.length ? Math.min.apply(null, turns.map((t) => t.rmin)) : Infinity;

    return { len, turns, score, densite, prof, pts: P, enVirage, qualite, meilleurRayon,
             hairpins: turns.filter((t) => t.hairpin) };
  }

  // Valhalla encode en precision 6, pas 5 : se tromper envoie l'itineraire en Afrique.
  function decodePolyline(str, precision) {
    const factor = Math.pow(10, precision === undefined ? 6 : precision);
    let index = 0, lat = 0, lon = 0;
    const out = [];
    while (index < str.length) {
      let result = 1, shift = 0, b;
      do { b = str.charCodeAt(index++) - 63 - 1; result += b << shift; shift += 5; } while (b >= 0x1f);
      lat += (result & 1) ? ~(result >> 1) : (result >> 1);
      result = 1; shift = 0;
      do { b = str.charCodeAt(index++) - 63 - 1; result += b << shift; shift += 5; } while (b >= 0x1f);
      lon += (result & 1) ? ~(result >> 1) : (result >> 1);
      out.push([lon / factor, lat / factor]);
    }
    return out;
  }

  const api = { dist, lineLength, resample, circumRadius, sinuosite, decodePolyline,
                SEUIL_VIRAGE, SEUIL_EPINGLE, PAS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sin = api;
})(typeof self !== 'undefined' ? self : this);
