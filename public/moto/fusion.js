/* Recoller les routes avant de les mesurer.
 *
 * OSM decoupe une voie en troncons des que change un attribut : une departementale de
 * 7 km ressort en vingt morceaux de 400 m. Mesuree morceau par morceau, la plus belle
 * route de la region ne montre que « deux virages sur 400 m » et disparait du classement.
 * On recolle donc par numero (`ref`) ou par nom, bout a bout, avant toute mesure.
 */
(function (root) {
  'use strict';
  const S = (typeof module !== 'undefined' && module.exports)
    ? require('./sinuosite.js') : root.Sin;

  function fusionne(elements) {
    const groupes = new Map();
    for (const w of elements) {
      if (!w.geometry || w.geometry.length < 2) continue;
      const t = w.tags || {};
      /* Beaucoup de voies communales n'ont ni numero ni nom. Les ecarter — ce que
       * faisait la premiere version — revenait a supprimer du classement precisement
       * les routes qu'on cherche. On les recolle donc par CONNEXITE, dans un groupe a
       * part, quitte a enjamber un carrefour de temps en temps. */
      const cle = t.ref || t.name || ('@' + (t.highway || 'x'));
      if (!groupes.has(cle)) groupes.set(cle, []);
      groupes.get(cle).push({ nom: t.name || t.ref || null, ref: t.ref, classe: t.highway,
                              pts: w.geometry.map((g) => [g.lon, g.lat]) });
    }
    const chaines = [];
    for (const [cle, segs] of groupes) {
      const libres = segs.slice();
      while (libres.length) {
        const base = libres.shift();
        let chaine = base.pts.slice();
        let bouge = true;
        while (bouge) {
          bouge = false;
          for (let i = 0; i < libres.length; i++) {
            const p = libres[i].pts;
            const a = chaine[0], b = chaine[chaine.length - 1];
            if (S.dist(b, p[0]) < 35) chaine = chaine.concat(p.slice(1));
            else if (S.dist(b, p[p.length - 1]) < 35) chaine = chaine.concat(p.slice().reverse().slice(1));
            else if (S.dist(a, p[p.length - 1]) < 35) chaine = p.slice(0, -1).concat(chaine);
            else if (S.dist(a, p[0]) < 35) chaine = p.slice().reverse().slice(0, -1).concat(chaine);
            else continue;
            libres.splice(i, 1); bouge = true; break;
          }
        }
        chaines.push({ nom: base.nom || 'Route communale', ref: base.ref,
                       classe: base.classe, anonyme: !base.nom, cle: cle, pts: chaine });
      }
    }
    return chaines;
  }

  /* Les petites routes d'abord. Une communale (`unclassified` : la route sans numero,
   * celle qui relie deux hameaux) vaut mieux qu'une departementale large et roulante,
   * meme a sinuosite egale — moins de trafic, moins de camions, et c'est la qu'on
   * trouve les vrais virages. */
  const BONUS_CLASSE = { unclassified: 1.45, tertiary: 1.15, secondary: 0.8 };

  /* Classe les routes du couloir.
   *
   * Le critere n'est ni le score moyen (sur 40 km de banlieue il ne bouge pas), ni la
   * simple longueur en virage (dix kilometres de courbes molles la font gagner contre
   * un kilometre d'epingles). C'est la QUALITE : les metres en courbe ponderes par la
   * severite du virage, au carre, puis par la classe de la route.
   *
   * Et on jette les routes mediocres : une voie dont le virage le plus serre depasse
   * 110 m de rayon ne se parcourt pas, elle se subit. Mieux vaut filer droit et vite
   * jusqu'a la suivante. */
  function candidats(elements, opts) {
    const o = opts || {};
    const lenMin = o.lenMin || 1000, viragesMin = o.viragesMin || 4;
    const rayonMax = o.rayonMax || 110;
    const out = [];
    for (const c of fusionne(elements)) {
      const len = S.lineLength(c.pts);
      if (len < lenMin) continue;
      const r = S.sinuosite(c.pts);
      if (r.turns.length < viragesMin) continue;
      if (r.meilleurRayon > rayonMax) continue;          // virages mediocres : sans interet
      const bonus = BONUS_CLASSE[c.classe] || 1;
      out.push({ n: c.nom, ref: c.ref || null, classe: c.classe || null, anonyme: !!c.anonyme,
                 score: +r.score.toFixed(2), virages: r.turns.length,
                 epingles: r.hairpins.length, len: Math.round(len),
                 enVirage: Math.round(r.enVirage), rayonMin: Math.round(r.meilleurRayon),
                 qualite: Math.round(r.qualite * bonus),
                 mid: r.pts[Math.floor(r.pts.length / 2)],
                 debut: c.pts[0], fin: c.pts[c.pts.length - 1] });
    }
    out.sort((a, b) => b.qualite - a.qualite);
    return out;
  }

  const api = { fusionne, candidats };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Fusion = api;
})(typeof self !== 'undefined' ? self : this);
