/* MODE PACENOTES — le guidage visuel d'Antoine, porte dans Curvyroads.
 *
 * Les algorithmes viennent de son application Pacenotes (~/projects/Copilot) et sont
 * repris tels quels : notes de rallye, detection des virages sur la geometrie, paliers
 * de zoom, glissement des cartons, arrondi des angles. Ce qui change ici, c'est
 * seulement d'ou viennent les donnees — Curvyroads fournit la geometrie et la position.
 *
 * Une difference assumee : Pacenotes peint en filigrane les routes voisines tirees des
 * tuiles vectorielles. Curvyroads n'a pas ce decor, le trace est donc seul sur le noir.
 */
(function (root) {
  'use strict';

  const R = 6371008.8;
  const rad = (d) => (d * Math.PI) / 180;

  function haversine(a, b) {
    const dLat = rad(b[1] - a[1]), dLng = rad(b[0] - a[0]);
    const la1 = rad(a[1]), la2 = rad(b[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /** Projection plane locale (metres) autour d'une origine. */
  function toLocal(pt, origin) {
    const k = Math.cos(rad(origin[1]));
    return [rad(pt[0] - origin[0]) * R * k, rad(pt[1] - origin[1]) * R];
  }

  function bearing(a, b) {
    const p = toLocal(b, a);
    return Math.atan2(p[0], p[1]);       // radians, 0 = nord, horaire
  }

  /* ---------- simplification, en metres et non en pixels ----------
   * La forme ne doit pas changer quand le zoom bouge. */
  function rdpMask(pts, tol) {
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const pile = [[0, pts.length - 1]];
    while (pile.length) {
      const [a, b] = pile.pop();
      const dx = pts[b][0] - pts[a][0], dy = pts[b][1] - pts[a][1];
      const len = Math.hypot(dx, dy);
      let maxD = 0, idx = -1;
      for (let i = a + 1; i < b; i++) {
        const px = pts[i][0] - pts[a][0], py = pts[i][1] - pts[a][1];
        const d = len < 1e-6 ? Math.hypot(px, py) : Math.abs(px * dy - py * dx) / len;
        if (d > maxD) { maxD = d; idx = i; }
      }
      if (maxD > tol && idx > 0) { keep[idx] = 1; pile.push([a, idx], [idx, b]); }
    }
    return keep;
  }

  function simplifyLL(ll, tolM) {
    if (ll.length < 3) return ll.slice();
    const keep = rdpMask(ll.map((p) => toLocal(p, ll[0])), tolM);
    return ll.filter((_, i) => keep[i]);
  }

  /* ---------- notes de rallye ----------
   * 6 tres ouvert, 1 tres serre, Sq angle vif, Hp epingle. */
  const GRADES = [
    { max: 24, label: '6', angle: 19 },
    { max: 37, label: '5', angle: 32 },
    { max: 52, label: '4', angle: 46 },
    { max: 67, label: '3', angle: 60 },
    { max: 82, label: '2', angle: 74 },
    { max: 105, label: '1', angle: 92 },
    { max: 150, label: 'Sq', angle: 116 },
    { max: 999, label: 'Hp', angle: 168 },
  ];
  // En dessous de dix degres la route se deporte sans qu'on ait rien a faire, et un
  // carton y volerait la place du virage suivant.
  const MIN_TURN = 10;
  const gradeFor = (deg) => (deg < MIN_TURN ? null : GRADES.find((g) => deg < g.max));

  /**
   * Les virages, lus sur la GEOMETRIE et non sur les instructions : une departementale
   * qui tourne a 90 degres sans intersection ne produit aucune etape. Cap echantillonne
   * tous les 10 m sur une base de 60 m, lisse, variations de meme sens regroupees.
   */
  function detectTurns(g, cum) {
    const total = cum[cum.length - 1];
    const STEP = 10, BASE = 60, SMOOTH = 2, NOISE = 0.8, QUIET = 50;

    const posAt = (d) => {
      let lo = 0, hi = cum.length - 1;
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] <= d) lo = mid; else hi = mid;
      }
      const span = cum[lo + 1] - cum[lo] || 1;
      const t = Math.max(0, Math.min(1, (d - cum[lo]) / span));
      return [g[lo][0] + (g[lo + 1][0] - g[lo][0]) * t, g[lo][1] + (g[lo + 1][1] - g[lo][1]) * t];
    };
    const wrap = (d) => { while (d > 180) d -= 360; while (d < -180) d += 360; return d; };

    let h = [];
    for (let d = 0; d <= total; d += STEP) {
      const b = bearing(posAt(Math.max(0, d - BASE / 2)), posAt(Math.min(total, d + BASE / 2)));
      h.push((b * 180) / Math.PI);
    }
    // Sans ce lissage, les zigzags du trace OSM s'additionnent et fabriquent des
    // virages qui n'existent pas sur la route.
    for (let passe = 0; passe < SMOOTH; passe++) {
      const out = h.slice();
      for (let i = 1; i < h.length - 1; i++) {
        out[i] = h[i] + (wrap(h[i - 1] - h[i]) + wrap(h[i + 1] - h[i])) / 4;
      }
      h = out;
    }

    const turns = [];
    let start = null, acc = 0, sign = 0, quiet = 0;
    const flush = () => {
      if (start !== null) {
        const grade = gradeFor(Math.abs(acc));
        if (grade) turns.push({ dist: start, grade, side: acc > 0 ? 'R' : 'L' });
      }
      start = null; acc = 0;
    };
    for (let i = 1; i < h.length; i++) {
      const dv = wrap(h[i] - h[i - 1]);
      if (Math.abs(dv) < NOISE) {
        quiet += STEP;
        if (start !== null && quiet >= QUIET) flush();
        continue;
      }
      const s = Math.sign(dv);
      if (start !== null && s !== sign) flush();
      if (start === null) start = (i - 1) * STEP;   // repere a son entree
      sign = s; acc += dv; quiet = 0;
    }
    flush();
    return turns;
  }

  /* ---------- le carton ---------- */
  const rotate = (v, a) =>
    [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];

  function arrowPaths(deg) {
    const th = rad(deg), r = 17;
    const P = [50, 56], O = [P[0] + r, P[1]];
    const E1 = [O[0] + r * Math.cos(Math.PI + th), O[1] + r * Math.sin(Math.PI + th)];
    const dir = [Math.sin(th), -Math.cos(th)];
    const E = [E1[0] + dir[0] * 6, E1[1] + dir[1] * 6];
    const tip = [E1[0] + dir[0] * 21, E1[1] + dir[1] * 21];
    const w = rotate(dir, Math.PI / 2).map((v) => v * 11);
    return {
      stem: `M50,79 L${P} A${r},${r} 0 0,1 ${E1} L${E}`,
      head: `${tip} ${[E[0] + w[0], E[1] + w[1]]} ${[E[0] - w[0], E[1] - w[1]]}`,
    };
  }

  /* Le carton n'est pas droit, et sa deformation n'est pas decorative : il penche du
   * cote du virage, d'autant plus que la note est serree. La forme se lit avant la
   * fleche. */
  function plateTransform(side, idx) {
    const dir = side === 'L' ? -1 : 1;
    const rot = (dir * (1.5 + idx * 0.9)).toFixed(1);
    const skew = (-dir * (1 + idx * 0.7)).toFixed(1);
    return `translate(50 50) rotate(${rot}) skewX(${skew}) translate(-50 -50)`;
  }

  const PLATE = '<rect x="10" y="9" width="80" height="82" fill="#fff"/>';

  function turnCard(grade, side) {
    const { stem, head } = arrowPaths(grade.angle);
    const flip = side === 'L' ? ' transform="translate(100,0) scale(-1,1)"' : '';
    return '<svg viewBox="0 0 100 100">'
      + `<g transform="${plateTransform(side, GRADES.indexOf(grade))}">` + PLATE
      + `<g${flip}>`
      + `<path d="${stem}" fill="none" stroke="#000" stroke-width="9" stroke-linecap="round"/>`
      + `<polygon points="${head}" fill="#000"/>`
      + '<circle cx="50" cy="79" r="6" fill="#000"/></g>'
      // Sq et Hp tiennent sur deux caracteres : plus petits, sinon ils debordent.
      + `<text x="19" y="84" font-size="${grade.label.length > 1 ? 21 : 27}" font-weight="800"`
      + ` fill="#000">${grade.label}</text></g></svg>`;
  }

  /** Ligne droite : meme carton, d'aplomb et vide — juste la distance. */
  function straightCard(m) {
    const [val, unit] = m >= 1000 ? [(m / 1000).toFixed(1), 'km'] : [String(m), 'm'];
    return '<svg viewBox="0 0 100 100">' + PLATE
      + '<text x="50" y="52" text-anchor="middle" dominant-baseline="central"'
      + ` font-size="30" font-weight="800" fill="#000">${val}`
      + `<tspan font-size="19">${unit}</tspan></text></svg>`;
  }

  /* ---------- la serie de trois cartes ---------- */
  const cellKey = (c) => (!c ? '-' : c.kind === 'straight' ? `s${c.gap}` : `t${c.i}`);
  const cellHtml = (c, on) => {
    const cls = `card${on ? ' on' : ''}`;
    if (!c) return `<div class="${cls}"></div>`;
    return `<div class="${cls}" data-key="${cellKey(c)}">`
      + (c.kind === 'straight' ? straightCard(c.m) : turnCard(c.grade, c.side)) + '</div>';
  };

  let cells = [], sliding = false;

  function slotGeometry(track) {
    const box = track.parentElement.clientWidth;
    const first = track.firstElementChild;
    const slot = first ? first.getBoundingClientRect().width : box / 3;
    return { slot, base: (box - 3 * slot) / 2 };
  }

  function layoutTrack() {
    const track = document.getElementById('pn-track');
    if (!track || sliding || !track.children.length) return;
    track.style.transition = 'none';
    track.style.transform = `translateX(${slotGeometry(track).base}px)`;
  }

  /* Quand la serie n'avance que d'un cran, on la fait GLISSER : c'est ce glissement qui
   * donne l'impression d'une bande de virages qui defile, plutot que trois cases qui
   * changent de contenu. */
  function setCells(next) {
    const track = document.getElementById('pn-track');
    if (!track || sliding) return;

    if (cells.length === 3 && next.every((c, i) => cellKey(c) === cellKey(cells[i]))) {
      const s = next.find((c) => c && c.kind === 'straight');
      if (s) {
        const el = track.querySelector(`[data-key="${cellKey(s)}"]`);
        if (el) el.innerHTML = straightCard(s.m);
      }
      cells = next;
      return;
    }

    const avance = cells.length === 3
      && cellKey(next[0]) === cellKey(cells[1]) && cellKey(next[1]) === cellKey(cells[2]);
    const pose = (liste) => {
      track.style.transition = 'none';
      track.innerHTML = liste.map((c, i) => cellHtml(c, i === 1)).join('');
      track.style.transform = `translateX(${slotGeometry(track).base}px)`;
    };

    if (!avance) { pose(next); cells = next; return; }

    sliding = true;
    pose([cells[0], cells[1], cells[2], next[2]]);
    const { slot, base } = slotGeometry(track);
    void track.offsetWidth;
    track.style.transition = 'transform .4s cubic-bezier(.32,.72,.28,1)';
    track.style.transform = `translateX(${base - slot}px)`;
    const kids = track.children;
    kids[1].classList.remove('on');
    kids[2].classList.add('on');
    setTimeout(() => { pose(next); cells = next; sliding = false; }, 420);
  }

  // Hysteresis : une carte « ligne droite » affichee le reste jusqu'a 12 s, sinon elle
  // clignote des que la vitesse frole le seuil.
  const longGaps = new Set();
  const HAND_OVER = 2;      // s avant le virage : la droite glisse a gauche
  const HAND_OVER_M = 40;   // plancher : a l'arret, 2 s ne valent que trois metres
  let seqCache = null;

  function buildCells(periple, along, kmh) {
    const turns = periple.turns;
    if (!turns.length) return [null, null, null];

    const v = Math.max(5, kmh) / 3.6;
    const gapFrom = (i) => (i > 0 ? turns[i - 1].dist : 0);
    for (let i = 0; i < turns.length; i++) {
      const secs = (turns[i].dist - gapFrom(i)) / v;
      if (secs > 15 && !longGaps.has(i)) { longGaps.add(i); seqCache = null; }
      else if (secs < 12 && longGaps.has(i)) { longGaps.delete(i); seqCache = null; }
    }
    if (!seqCache) {
      seqCache = [];
      for (let i = 0; i < turns.length; i++) {
        if (longGaps.has(i)) {
          seqCache.push({ kind: 'straight', gap: i, full: turns[i].dist - gapFrom(i) });
        }
        seqCache.push({ kind: 'turn', i, ...turns[i] });
      }
    }
    const seq = seqCache;

    let i = 0;
    while (i < turns.length && turns[i].dist < along) i++;

    let actif;
    if (i >= turns.length) actif = seq.length - 1;
    else {
      const idx = seq.findIndex((c) => c.kind === 'turn' && c.i === i);
      const reste = turns[i].dist - along;
      const proche = reste <= Math.max(HAND_OVER_M, HAND_OVER * v);
      actif = Math.max(0, proche ? idx : idx - 1);
    }
    const cell = (k) => {
      const c = seq[k];
      if (!c || c.kind !== 'straight') return c || null;
      const m = c.gap === i ? turns[i].dist - along : c.full;
      return Object.assign({}, c, { m: Math.max(0, Math.round(m / 10) * 10) });
    };
    return [cell(actif - 1), cell(actif), cell(actif + 1)];
  }

  /* ---------- la carte filaire ---------- */
  const JOIN = 20;
  // Des paliers plutot qu'un zoom continu, pour que l'image reste posee au lieu de
  // respirer en permanence. `tol` suit `ahead` : l'ecart au trace reste sous ~2 px.
  const ZOOMS = [
    { maxKmh: 20, ahead: 250, tol: 1.5 },
    { maxKmh: 60, ahead: 600, tol: 3 },
    { maxKmh: Infinity, ahead: 1400, tol: 6 },
  ];
  const zoomLevel = (kmh) => {
    const i = ZOOMS.findIndex((z) => kmh < z.maxKmh);
    return i < 0 ? ZOOMS.length - 1 : i;
  };

  function pointAt(disp, along) {
    const d = disp.d;
    let i = 0;
    while (i < d.length - 2 && d[i + 1] < along) i++;
    const span = d[i + 1] - d[i] || 1;
    const t = Math.max(0, Math.min(1, (along - d[i]) / span));
    const a = disp.pts[i], b = disp.pts[i + 1];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  let ctx = null, cw = 0, ch = 0;

  /** Arrondit les angles retenus : un virage se lit mieux qu'une cassure. */
  function stroke(pts, color, width) {
    if (pts.length < 2) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const ax = pts[i][0] - pts[i - 1][0], ay = pts[i][1] - pts[i - 1][1];
      const bx = pts[i + 1][0] - pts[i][0], by = pts[i + 1][1] - pts[i][1];
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      // arcTo pose ses tangentes a r/tan(angle/2) du sommet : sur un demi-tour la
      // tangente part a l'infini et tracait une diagonale en travers de la carte.
      const t = la < 0.5 || lb < 0.5 ? 0
        : Math.tan(Math.acos(Math.max(-1, Math.min(1, (-ax * bx - ay * by) / (la * lb)))) / 2);
      if (t < 0.05) { ctx.lineTo(pts[i][0], pts[i][1]); continue; }
      const r = Math.min(JOIN, la / 2, lb / 2, (Math.min(la, lb) / 2) * t);
      ctx.arcTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], r);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
  }

  /** Le pilote : triangle oriente selon le cap. En navigation il pointe toujours en haut. */
  function drawRider(x, y, angle, size, hors) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(size, size);
    ctx.fillStyle = hors ? '#ff4d3d' : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(14, 12); ctx.lineTo(0, 5); ctx.lineTo(-14, 12);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  /* ---------- preparation d'un periple ---------- */
  function prepare(geometry) {
    const g = geometry;
    const cum = new Float64Array(g.length);
    for (let i = 1; i < g.length; i++) cum[i] = cum[i - 1] + haversine(g[i - 1], g[i]);
    const disps = ZOOMS.map((z) => {
      const pts = simplifyLL(g, z.tol);
      const d = new Float64Array(pts.length);
      for (let i = 1; i < pts.length; i++) d[i] = d[i - 1] + haversine(pts[i - 1], pts[i]);
      return { pts, d };
    });
    const bbox = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const p of g) {
      if (p[0] < bbox.x0) bbox.x0 = p[0];
      if (p[0] > bbox.x1) bbox.x1 = p[0];
      if (p[1] < bbox.y0) bbox.y0 = p[1];
      if (p[1] > bbox.y1) bbox.y1 = p[1];
    }
    return { pts: g, cum, total: cum[cum.length - 1], turns: detectTurns(g, cum), disps, bbox,
             etapes: [], limits: [] };
  }

  /** Projette la position sur le trace : rend l'abscisse curviligne et l'ecart. */
  function snap(periple, p) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < periple.pts.length; i++) {
      const d = haversine(periple.pts[i], p);
      if (d < bd) { bd = d; best = i; }
    }
    return { along: periple.cum[best], ecart: bd, idx: best };
  }

  /* ---------- rendu ---------- */
  let viewAhead = 0, alongVu = 0, gaugeBottom = 0;
  /* Facteur de lissage independant de la cadence : meme inertie a 1 Hz qu'a 60 fps.
   * `tau` est en SECONDES — c'est le temps que la valeur met a parcourir les deux
   * tiers de l'ecart. La version precedente divisait par une constante au lieu du pas
   * de temps reel : l'inertie changeait avec la cadence du GPS. */
  let dt = 1, dernierT = 0;
  const ease = (tau) => 1 - Math.exp(-dt / tau);

  function sizeCanvas() {
    const cv = document.getElementById('pn-map');
    if (!cv) return;
    ctx = cv.getContext('2d');
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    const r = cv.getBoundingClientRect();
    cw = r.width; ch = r.height;
    cv.width = Math.round(cw * dpr);
    cv.height = Math.round(ch * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Le compteur flotte au-dessus de la toile : l'apercu doit cadrer SOUS lui, sinon
    // il couvre la portion du periple qu'on est justement venu regarder.
    const g = document.getElementById('pn-gauge');
    const gr = g && g.getBoundingClientRect();
    gaugeBottom = gr && gr.height ? gr.bottom - r.top : 0;
  }

  function render(periple, snapped, cap, kmh, hors, routes) {
    if (!ctx || !cw || !periple) return;
    ctx.clearRect(0, 0, cw, ch);
    if (apercu) return renderApercu(periple, snapped, cap, hors);

    const zi = zoomLevel(kmh);
    const disp = periple.disps[zi];
    const want = ZOOMS[zi].ahead;
    // Resserrer se fait vite, elargir peut attendre.
    viewAhead = viewAhead ? viewAhead + (want - viewAhead) * ease(want < viewAhead ? 0.5 : 1.2) : want;

    const originY = ch * 0.74;              // position du pilote dans le cadre
    const scale = (originY - 24) / viewAhead;
    const cos = Math.cos(cap), sin = Math.sin(cap);
    const origin = pointAt(disp, snapped.along);

    // Le cap est un azimut : cette rotation envoie [sin(cap), cos(cap)] sur [0,1],
    // donc la route part vers le haut.
    const project = (p) => {
      const l = toLocal(p, origin);
      const x = l[0] * cos - l[1] * sin;
      const y = l[0] * sin + l[1] * cos;
      return [cw / 2 + x * scale, originY - y * scale];
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* Les routes voisines, en filigrane : elles situent le trajet sans le concurrencer.
     * Les grands axes passent APRES les rues et un ton au-dessus — ce sont eux qui disent
     * ou l'on est quand le cadrage s'ouvre, ils ne doivent pas se noyer. */
    if (routes && routes.length) {
      // Seules les routes dans la portee affichee sont tracees : au-dela on paierait
      // un `map` sur chaque troncon du departement pour des pixels hors cadre.
      const reach = viewAhead * 1.3;
      const dLat = reach / 110540;
      const dLng = reach / (111320 * Math.cos(rad(origin[1])));
      for (const rang of [0, 1]) {
        for (const r of routes) {
          if (r.rang !== rang) continue;
          if (r.x1 < origin[0] - dLng || r.x0 > origin[0] + dLng) continue;
          if (r.y1 < origin[1] - dLat || r.y0 > origin[1] + dLat) continue;
          stroke(r.pts.map(project), rang ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.17)',
                 rang ? 5 : 3.5);
        }
      }
    }

    // Un vrai demi-tour repart en arriere ; une correction de releve, non.
    if (snapped.along > alongVu || snapped.along < alongVu - 30) alongVu = snapped.along;
    let split = 0;
    while (split < disp.pts.length && disp.d[split] <= alongVu) split++;

    const P = disp.pts.map(project);
    if (split > 1) stroke(P.slice(0, split), 'rgba(255,255,255,0.34)', 5);
    if (split < P.length) stroke(P.slice(Math.max(0, split - 1)), '#ffffff', 7);

    drawRider(cw / 2, originY, 0, 1, hors);
  }


  /* ---------- compteur de vitesse ----------
   * Porte tel quel depuis Pacenotes, jusqu'aux cotes du viewBox.
   *
   * Demi-cadran : 0 km/h a gauche, la limite en vigueur plus dix a droite. Les
   * graduations ne sont ecrites que jusqu'a la limite ; les dix derniers km/h forment
   * une tranche rouge au bout du cadran.
   *
   * L'echelle s'arretait a la limite : l'aiguille plongeait sous le demi-cercle des le
   * premier km/h de trop, et l'on ne savait plus de combien on debordait. Les dix de rab
   * tiennent le depassement ordinaire dans le cadran, ou il se lit. */
  const GA = { cx: 88, cy: 104, r: 62 };   // repere du viewBox 176 x 150
  const GA_MARGE = 10;                      // km/h montres au-dela de la limite
  const GA_INK = '#ffffff';
  const GA_ALERT = '#ff4d3d';
  const GA_FALLBACK = 90;                   // echelle provisoire tant qu'on ignore la limite
  let gauge = null, gaLim = null, gaDrawn = '', dispKmh = 0;

  /* Trois degres d'assurance. Le cadran dit d'ou vient son chiffre en s'effacant.
   * Pacenotes avait un releve terrain (TomTom) en plus ; ici la meilleure source est
   * OpenStreetMap, lu par Valhalla — `GA_SUR` reste donc inutilise, et c'est honnete :
   * rien n'a ete mesure sur place. */
  const GA_SUR = { zone: 1, chiffre: '#5a5a5a' };
  const GA_CARTE = { zone: 0.6, chiffre: '#4a4a4a' };     // OSM seul
  const GA_PRESUME = { zone: 0.35, chiffre: '#3f3f3f' };  // deduit de la classe de route

  const gaPol = (a, r) => {
    const t = (a * Math.PI) / 180;
    return [GA.cx + r * Math.cos(t), GA.cy - r * Math.sin(t)];
  };

  function gaArc(a0, a1, r) {
    const [x0, y0] = gaPol(a0, r);
    const [x1, y1] = gaPol(a1, r);
    return `M${x0} ${y0} A${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  }

  /* Vitesse -> angle : 180 deg pour la limite plus la marge. Au-dela l'aiguille continue
   * sa course sous le cadran, sans piste dessinee — c'est le fait qu'elle ait quitte le
   * demi-cercle qui parle. Arret a -180 : au-dela elle ferait un tour complet et
   * reviendrait montrer un angle deja pris, ce qui se lirait comme une vitesse fausse. */
  const gaAngle = (v, lim) => Math.max(-180, 180 - (180 * v) / (lim + GA_MARGE));

  const svgEl = (tag, attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  };

  function buildGauge() {
    const svg = document.getElementById('pn-gauge');
    if (!svg) return;
    svg.innerHTML = '';
    const rail = svgEl('path', { d: gaArc(180, 0, GA.r), fill: 'none', stroke: '#222222',
                                 'stroke-width': 3.5, 'stroke-linecap': 'round' });
    // La marge, sous le remplissage : tant qu'on roule en dessous elle se voit au bout du
    // cadran, et des qu'on deborde le remplissage rouge la recouvre.
    const zone = svgEl('path', { fill: 'none', stroke: GA_ALERT, 'stroke-width': 3.5,
                                 'stroke-linecap': 'round' });
    const fill = svgEl('path', { fill: 'none', stroke: GA_INK, 'stroke-width': 3.5,
                                 'stroke-linecap': 'round' });
    const ticks = svgEl('g', {});
    // Gaine noire sous l'aiguille : sans elle, l'aiguille blanche se confond avec l'arc
    // blanc au moment ou elle le touche — c'est-a-dire pile quand on la lit.
    const sheath = svgEl('line', { stroke: '#000000', 'stroke-width': 8, 'stroke-linecap': 'round' });
    const needle = svgEl('line', { stroke: GA_INK, 'stroke-width': 4, 'stroke-linecap': 'round' });
    const hub = svgEl('circle', { cx: GA.cx, cy: GA.cy, r: 5, fill: '#000000',
                                  stroke: GA_INK, 'stroke-width': 2.5 });
    const val = svgEl('text', { x: GA.cx, y: GA.cy + 34, 'text-anchor': 'middle', fill: GA_INK,
                                'font-size': 30, 'font-weight': 600 });
    const sub = svgEl('text', { x: GA.cx, y: GA.cy + 45, 'text-anchor': 'middle', fill: '#5a5a5a',
                                'font-size': 9, 'letter-spacing': 1.5 });
    svg.append(rail, zone, fill, ticks, sheath, needle, hub, val, sub);
    gauge = { svg, rail, zone, fill, ticks, sheath, needle, hub, val, sub };
    gaLim = null; gaDrawn = '';
  }

  /** Graduations ecrites : cinq reperes de 0 a la limite, attenuees selon l'assurance. */
  function drawTicks(lim, ton, glisse) {
    // La tranche des dix derniers km/h suit la meme attenuation : le cadran ne doit
    // jamais faire croire a un chiffre releve quand il ne l'est pas.
    gauge.zone.setAttribute('d', gaArc(gaAngle(lim, lim), 0, GA.r));
    gauge.zone.setAttribute('opacity', ton.zone);

    gauge.ticks.innerHTML = '';
    for (let i = 0; i <= 4; i++) {
      // Les graduations ne sont pas a quarante-cinq degres : la limite ne tombe pas au
      // bout du cadran, elle laisse la marge derriere elle.
      const a = gaAngle((lim * i) / 4, lim);
      const [x1, y1] = gaPol(a, GA.r - 3);
      const [x2, y2] = gaPol(a, GA.r - 9);
      gauge.ticks.append(svgEl('line', { x1, y1, x2, y2, stroke: '#3a3a3a', 'stroke-width': 2 }));
      const [tx, ty] = gaPol(a, GA.r + 13);
      const t = svgEl('text', { x: tx, y: ty + 3.5, 'text-anchor': 'middle',
                                fill: ton.chiffre, 'font-size': 9.5 });
      // Pendant le glissement les chiffres n'ont pas a etre justes au kilometre :
      // arrondis a cinq, ils changent moins et se lisent comme approximatifs.
      const g = (lim * i) / 4;
      t.textContent = String(glisse ? Math.round(g / 5) * 5 : Math.round(g));
      gauge.ticks.append(t);
    }
  }

  /** Vitesse maximale a `along` metres du depart, ou null si le trajet n'en porte pas. */
  function limitAt(along) {
    const list = periple && periple.limits;
    if (!list || !list.length) return null;
    let lo = 0, hi = list.length - 1, found = null;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (along < list[m].from) hi = m - 1;
      else if (along > list[m].to) lo = m + 1;
      else { found = list[m]; break; }
    }
    // OSM laisse des trous : la couverture est faite de troncons, pas d'un ruban. On
    // prolonge alors la limite precedente — une limitation court jusqu'au panneau
    // suivant — mais on la marque presumee pour que les chiffres restent attenues.
    if (!found) {
      const near = list[Math.max(0, Math.min(lo - 1, list.length - 1))];
      found = Object.assign({}, near, { implied: true });
    }
    return found;
  }

  function updateGauge(along) {
    if (!gauge) return;
    const span = limitAt(along);
    const v = Math.round(dispKmh);

    // Tant que la limite est inconnue, le cadran tourne sur une echelle provisoire,
    // graduations eteintes. Un compteur sans aiguille ne se lit pas : mieux vaut une
    // echelle affichee comme incertaine que rien du tout.
    const lim = span ? span.kmh : GA_FALLBACK;
    const ton = !span || span.implied ? GA_PRESUME : span.source === 'terrain' ? GA_SUR : GA_CARTE;
    const key = lim + (span ? (span.implied ? 'i' : span.source === 'terrain' ? '' : 'c') : '?');

    // L'echelle rejoint la nouvelle limite en un peu plus d'une demi-seconde. Tout suit
    // d'un seul mouvement : les graduations se resserrent, la tranche rouge s'elargit,
    // l'aiguille balaie au lieu de sauter.
    if (gaLim == null) gaLim = lim;
    const glisse = Math.abs(gaLim - lim) > 0.3;
    gaLim = glisse ? gaLim + (lim - gaLim) * ease(0.18) : lim;
    const dessin = `${Math.round(gaLim * 4)}|${key}`;
    if (gaDrawn !== dessin) { drawTicks(gaLim, ton, glisse); gaDrawn = dessin; }

    /* Passe le bout du cadran, tout devient rouge — y compris sur une echelle provisoire.
     * Un cadran qui montre un depassement sans le dire mentirait ; c'est l'attenuation
     * des graduations qui dit que le chiffre est incertain, pas la couleur.
     * Le depassement se juge sur la VRAIE limite, pas sur l'echelle en mouvement : passer
     * de 80 a 50 en roulant a 70 met en infraction tout de suite, et le rouge n'a pas a
     * attendre la fin de l'animation. L'aiguille, elle, suit l'echelle. */
    const over = v > lim;
    const a = gaAngle(v, gaLim);
    const col = over ? GA_ALERT : GA_INK;

    // Le remplissage s'arrete au bout du demi-cercle, marge comprise : au-dela il est
    // plein et rouge, et seule l'aiguille dit de combien on deborde encore.
    gauge.fill.setAttribute('d', gaArc(180, Math.max(a, 0), GA.r));
    gauge.fill.setAttribute('stroke', col);

    const [nx, ny] = gaPol(a, GA.r - 7);
    const [bx, by] = gaPol(a + 180, 13);
    for (const el of [gauge.sheath, gauge.needle]) {
      el.setAttribute('x1', bx); el.setAttribute('y1', by);
      el.setAttribute('x2', nx); el.setAttribute('y2', ny);
    }
    gauge.needle.setAttribute('stroke', col);
    gauge.hub.setAttribute('stroke', col);

    gauge.val.textContent = v;
    gauge.val.setAttribute('fill', col);
    // Le depassement se lit sur le cadran — l'aiguille est entree dans la tranche rouge.
    // L'ecrire en chiffres sous le compteur repetait la meme chose.
    gauge.sub.textContent = 'KM/H';
    gauge.sub.setAttribute('fill', '#5a5a5a');
  }

  /* L'apercu : on sort du defilement et on regarde le periple en entier, nord en haut.
   * C'est la seule vue ou l'affichage cesse de tourner avec la moto — d'ou la rose
   * des vents, sans quoi rien ne le dirait.
   * Pas de routes voisines ici : a cette echelle elles ne feraient qu'un aplat gris. */
  function renderApercu(periple, snapped, cap, hors) {
    const b = periple.bbox;
    const mid = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const c0 = toLocal([b.x0, b.y0], mid);
    const c1 = toLocal([b.x1, b.y1], mid);
    const pad = 34;
    // Bande reservee a l'entete : en navigation elle masque un bout de trace loin
    // devant, sans consequence, mais ici elle couvrirait une portion du periple
    // qu'on est justement venu regarder. On cadre donc sous elle.
    const top = Math.max(pad, gaugeBottom + 10);
    const scale = Math.min((cw - 2 * pad) / (c1[0] - c0[0] || 1),
                           (ch - top - pad) / (c1[1] - c0[1] || 1));
    const midY = top + (ch - top - pad) / 2;
    const project = (p) => {
      const l = toLocal(p, mid);
      return [cw / 2 + l[0] * scale, midY - l[1] * scale];
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Geometrie complete, pas une version simplifiee : l'apercu sert a verifier le
    // periple, il doit montrer le trace exact.
    const past = [], ahead = [];
    for (let i = 0; i < periple.pts.length; i++) {
      (periple.cum[i] <= snapped.along ? past : ahead).push(project(periple.pts[i]));
    }
    const here = project(periple.pts[snapped.idx]);
    past.push(here);
    ahead.unshift(here);
    stroke(past, 'rgba(255,255,255,0.3)', 4);
    stroke(ahead, '#ffffff', 4);

    // Les etapes du periple, celles a venir pleines.
    for (const e of periple.etapes) {
      const p = project(e.pt);
      ctx.beginPath();
      ctx.arc(p[0], p[1], 5, 0, Math.PI * 2);
      ctx.fillStyle = e.along <= snapped.along ? '#4a4a4a' : '#ffffff';
      ctx.fill();
    }

    // Repere nord : sans lui, rien ne dit que la vue a cesse de tourner avec la moto.
    ctx.strokeStyle = '#6d6d6d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, 34); ctx.lineTo(22, 16);
    ctx.moveTo(17, 22); ctx.lineTo(22, 15); ctx.lineTo(27, 22);
    ctx.stroke();
    ctx.fillStyle = '#6d6d6d';
    ctx.font = '600 11px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 22, 48);

    drawRider(here[0], here[1], cap, 0.85, hors);
  }

  /* ---------- interface publique ---------- */
  let periple = null, apercu = false;

  /* Les limites arrivent en INDICES de la geometrie — c'est ce que rend Valhalla, et c'est
   * exact. On les convertit ici en abscisses curvilignes, la seule chose que `limitAt`
   * sait lire. Trier est indispensable : la recherche est dichotomique. */
  function poseLimites(limits) {
    periple.limits = [];
    for (const l of limits || []) {
      const i0 = Math.max(0, Math.min(l.i0 | 0, periple.pts.length - 1));
      const i1 = Math.max(0, Math.min(l.i1 | 0, periple.pts.length - 1));
      periple.limits.push({ from: periple.cum[Math.min(i0, i1)], to: periple.cum[Math.max(i0, i1)],
                            kmh: l.kmh, source: l.source, implied: !!l.implied });
    }
    periple.limits.sort((a, b) => a.from - b.from);
    gaDrawn = '';
  }

  /* Seule la toile bascule la vue. Sur tout l'ecran, un frolement de gant ou un
   * contact dans la poche retournait l'affichage sans qu'on ait rien demande. */
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', brancheToile);
    if (document.readyState !== 'loading') brancheToile();
  }
  function brancheToile() {
    const cv = document.getElementById('pn-map');
    if (!cv || cv.dataset.branche) return;
    cv.dataset.branche = '1';
    cv.addEventListener('click', () => {
      apercu = !apercu;
      if (dernier) render(periple, dernier.snapped, dernier.cap, dernier.kmh, dernier.hors, dernier.routes);
    });
  }
  let dernier = null;

  const api = {
    prepare(geometry, etapes, limits) {
      periple = prepare(geometry);
      cells = []; seqCache = null; longGaps.clear();
      viewAhead = 0; alongVu = 0; apercu = false; dernier = null;
      dispKmh = 0; gaLim = null; gaDrawn = ''; dernierT = 0;
      /* Les limites arrivent en INDICES de la geometrie — c'est ce que rend Valhalla, et
       * c'est exact. On les convertit ici en abscisses curvilignes, la seule chose que
       * `limitAt` sait lire. Trier est indispensable : la recherche est dichotomique. */
      poseLimites(limits);
      // Les etapes sont donnees en coordonnees : on les rattache au trace pour savoir
      // laquelle est deja passee.
      for (const pt of etapes || []) {
        const s = snap(periple, pt);
        periple.etapes.push({ pt: periple.pts[s.idx], along: s.along });
      }
      return periple;
    },
    /* Les limites peuvent arriver apres coup : le releve Valhalla est asynchrone, et le
     * guidage ne doit pas l'attendre. Les poser ne reinitialise rien — le defilement des
     * cartons et l'apercu continuent. */
    limites(limits) { if (periple) poseLimites(limits); },
    mesure() { brancheToile(); if (!gauge) buildGauge(); sizeCanvas(); layoutTrack();
               if (dernier) render(periple, dernier.snapped, dernier.cap, dernier.kmh, dernier.hors, dernier.routes); },
    apercu: () => apercu,
    periple: () => periple,
    /** Un relevé : position, cap (rad), vitesse (km/h). */
    maj(lonlat, cap, kmh, routes) {
      if (!periple) return null;
      const t = Date.now() / 1000;
      dt = dernierT ? Math.min(5, Math.max(0.05, t - dernierT)) : 1;
      dernierT = t;
      const snapped = snap(periple, lonlat);
      const hors = snapped.ecart > 45;
      /* Le compteur ne suit pas le lissage du cadrage : les trois secondes de montee
       * sont faites pour que la vue ne s'ouvre pas au moindre coup de gaz, et elles
       * rendraient une aiguille qui met dix secondes a rejoindre la vraie vitesse.
       * Constante courte et symetrique, juste de quoi absorber le bruit du GPS. */
      dispKmh += ((kmh || 0) - dispKmh) * ease(0.35);
      dernier = { snapped, cap, kmh, hors, routes };
      render(periple, snapped, cap, kmh, hors, routes);
      updateGauge(snapped.along);
      setCells(buildCells(periple, snapped.along, kmh));
      return { along: snapped.along, ecart: snapped.ecart, reste: periple.total - snapped.along };
    },
    // exposes pour les essais
    _detectTurns: detectTurns, _simplifyLL: simplifyLL, _GRADES: GRADES,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pacenotes = api;
})(typeof self !== 'undefined' ? self : this);
