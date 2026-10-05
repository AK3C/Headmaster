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
  const BONUS_CLASSE = { unclassified: 1.5, tertiary: 1.25, secondary: 0.75, primary: 0.45 };

  /* ---------- la note d'une PORTION ----------
   *
   * Noter une route entiere ne marche pas : une departementale de 12 km est souvent plate
   * sur 9 km et magnifique sur 3. Notee en bloc elle perd contre une petite route moyenne
   * mais homogene, et quand on la retient le routeur n'a aucune raison d'emprunter le bon
   * troisieme. On fait donc glisser une fenetre le long de la route et on note CHAQUE
   * fenetre ; ce qu'on retient, ce sont ses deux bouts a elle.
   *
   * Quatre facteurs, et c'est leur PRODUIT qui decide — un seul a zero suffit a jeter la
   * portion, ce qui est voulu : de beaux virages en ville ne sont pas de beaux virages.
   *
   *  severite  les metres en courbe ponderes par le serrage au carre (la `qualite` du
   *            moteur de mesure), ramenes au kilometre ;
   *  rythme    l'enchainement. C'est la demande centrale : des virages serres QUI SE
   *            SUIVENT. On mesure l'ecart moyen entre virages consecutifs — sous 150 m
   *            on enchaine vraiment, au-dela de 700 m ce sont des virages isoles relies
   *            par des lignes droites, et ca ne vaut pas le detour ;
   *  classe    la communale devant la departementale devant la nationale ;
   *  campagne  (1 - urbanite). Un virage en ville est un angle de rue entre deux feux.
   *            Un petit village traverse, lui, ne coute rien et rapporte meme un peu :
   *            c'est exactement le genre de route qu'on cherche.
   */
  const FEN = 2500;        // m : longueur de la fenetre glissante
  const FEN_PAS = 600;     // m : de combien elle avance
  const ECART_BON = 150;   // m : en dessous, les virages s'enchainent
  const ECART_NUL = 700;   // m : au-dela, virages isoles

  function rythmeDe(turns) {
    if (turns.length < 2) return 0.25;
    let somme = 0;
    for (let i = 1; i < turns.length; i++) somme += turns[i].at - turns[i - 1].at;
    const moyen = somme / (turns.length - 1);
    if (moyen <= ECART_BON) return 1;
    if (moyen >= ECART_NUL) return 0.15;
    return 1 - 0.85 * ((moyen - ECART_BON) / (ECART_NUL - ECART_BON));
  }

  /* Urbanite moyenne de la portion, relevee tous les 400 m. On echantillonne au lieu de
   * prendre le milieu : une route qui sort d'une ville a un milieu trompeur. */
  function urbaniteDe(pts, cum, a, b, urb) {
    if (!urb) return 0;
    let somme = 0, n = 0;
    for (let d = a; d <= b; d += 400) {
      let i = 0;
      while (i < cum.length - 1 && cum[i + 1] < d) i++;
      somme += urb(pts[i][0], pts[i][1]); n++;
    }
    return n ? somme / n : 0;
  }

  /* Classe les portions de route du couloir.
   *
   * On jette les virages mediocres : une portion dont le virage le plus serre depasse
   * 110 m de rayon ne se parcourt pas, elle se subit. Mieux vaut filer droit et vite
   * jusqu'a la suivante — c'est la regle du mode. */
  function candidats(elements, opts) {
    const o = opts || {};
    const lenMin = o.lenMin || 900, viragesMin = o.viragesMin || 4;
    const rayonMax = o.rayonMax || 110;
    const urb = o.urbanite || null;
    const urbMax = o.urbMax === undefined ? 0.55 : o.urbMax;
    const out = [];
    for (const c of fusionne(elements)) {
      const len = S.lineLength(c.pts);
      if (len < lenMin) continue;
      const r = S.sinuosite(c.pts);
      if (r.turns.length < viragesMin) continue;
      const P = r.pts;
      const cum = [0];
      for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + S.dist(P[i - 1], P[i]));
      const bonus = BONUS_CLASSE[c.classe] || 1;

      // Fenetre glissante. Une route plus courte que la fenetre n'en fait qu'une.
      const fen = Math.min(FEN, len);
      let best = null;
      for (let a = 0; a <= Math.max(0, len - fen) + 1; a += FEN_PAS) {
        const b = Math.min(len, a + fen);
        const dedans = r.turns.filter((t) => t.at >= a && t.at <= b);
        if (dedans.length < viragesMin) continue;
        const rmin = Math.min.apply(null, dedans.map((t) => t.rmin));
        if (rmin > rayonMax) continue;
        const sev = dedans.reduce((acc, t) => {
          const s2 = 1 - Math.min(t.rmin, 180) / 180;
          return acc + t.len * s2 * s2;
        }, 0);
        const km = Math.max((b - a) / 1000, 0.3);
        const u = urbaniteDe(P, cum, a, b, urb);
        if (u > urbMax) continue;                  // en pleine ville, rien ne rachete
        const note = (sev / km) * rythmeDe(dedans) * bonus * (1 - u) * (1 - u);
        if (!best || note > best.note) {
          let i0 = 0; while (i0 < cum.length - 1 && cum[i0 + 1] < a) i0++;
          let i1 = i0; while (i1 < cum.length - 1 && cum[i1 + 1] < b) i1++;
          best = { note: note, a: a, b: b, i0: i0, i1: i1, turns: dedans, rmin: rmin,
                   sev: sev, urb: u, rythme: rythmeDe(dedans) };
        }
      }
      if (!best) continue;
      const enVirage = best.turns.reduce((acc, t) => acc + t.len, 0);
      out.push({ n: c.nom, ref: c.ref || null, classe: c.classe || null, anonyme: !!c.anonyme,
                 score: +r.score.toFixed(2), virages: best.turns.length,
                 epingles: best.turns.filter((t) => t.hairpin).length,
                 len: Math.round(best.b - best.a), lenRoute: Math.round(len),
                 enVirage: Math.round(enVirage), rayonMin: Math.round(best.rmin),
                 rythme: +best.rythme.toFixed(2), urb: +best.urb.toFixed(2),
                 note: Math.round(best.note),
                 qualite: Math.round(best.sev * bonus),   // compatibilite avec l'ancien tri
                 mid: P[Math.round((best.i0 + best.i1) / 2)],
                 debut: P[best.i0], fin: P[best.i1] });
    }
    out.sort((a, b) => b.note - a.note);
    return out;
  }

  const api = { fusionne, candidats };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Fusion = api;
})(typeof self !== 'undefined' ? self : this);
