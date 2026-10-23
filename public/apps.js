/* L'ARC — passer d'un univers a l'autre au pouce, de n'importe lequel d'entre eux.
 *
 * Le geste : un doigt tenu 1 s dans une bande INVISIBLE du bord droit (1/8 de la
 * largeur, 1/3 de la hauteur, centree) ouvre un demi-cercle d'icones ; l'univers
 * courant y est A HAUTEUR DU DOIGT, les autres au-dessus et en dessous. On glisse
 * verticalement sans lever, on relache, on y est. Glisser vers le CENTRE annule.
 *
 * Pourquoi ce fichier plutot qu'un bout de code dans chaque page : les quatre univers
 * sont des documents distincts (`index.html` et, dans ses iframes, `code.html` et
 * `notes.html`). Un calque pose dans la page mere ne recevrait RIEN tant qu'un iframe
 * couvre l'ecran — les evenements d'un cadre ne remontent pas. Chaque document ecoute
 * donc pour lui-meme, et celui qui n'est pas la page mere lui passe la consigne par
 * `postMessage`.
 *
 * Et pourquoi aucune des apps n'est modifiee : la bascule emprunte les portes qui
 * existent deja (`showCode`, `showNotes`, `toggleNotes`, toutes globales), et l'univers
 * courant se lit a l'adresse du document qui a recu le doigt. Les pages n'ont qu'une
 * balise <script> de plus.
 */
(function () {
  'use strict';

  /* Les univers, dans l'ordre de haut en bas. `bientot` = annonce mais pas encore la :
     on la montre quand meme (elle dit ce qui vient) sans pouvoir s'y rendre. */
  var APPS = [
    { id: 'home',   nom: 'Accueil', ico: 'home',   col: '#e8edf3' },
    { id: 'agents', nom: 'Agents',  ico: 'agents', col: '#4cc2ff' },
    { id: 'code',   nom: 'Atelier', ico: 'code',   col: '#3fb950' },
    { id: 'notes',  nom: 'Carnet',  ico: 'notes',  col: '#d29922' },
    { id: 'agenda', nom: 'Agenda',  ico: 'agenda', col: '#bc8cff' }
  ];

  var TENUE = 700;     // l'appui qui ouvre l'arc
  var BOUGE = 14;      // au-dela, avant l'ouverture, ce n'etait pas un appui tenu
  var PAS = 52;        // un cran = 52 px de glissement vertical
  /* Le rayon du demi-cercle s'adapte au nombre d'univers : avec 5 apps, l'ecart
     entre la premiere et la derniere vaut 4 x 52 = 208 px — un rayon fixe de 172
     cachait l'agenda quand on etait sur home (et inversement). On prend le max
     entre le rayon historique et ce que le nombre d'apps exige, plus une marge. */
  var RAYON = Math.max(172, (APPS.length - 1) * PAS + 30);
  var GRACE = 20;      // tolerance avant que « vers le centre » compte comme une sortie

  /* QUEL UNIVERS SOMMES-NOUS ? Le document qui recoit le doigt le dit tout seul : un
     iframe couvre l'ecran quand il est affiche, donc le doigt tombe forcement dans la
     page de l'univers qu'on regarde. Pas d'etat a synchroniser entre les cadres. */
  var MOI = (function () {
    var p = String(location.pathname || '');
    if (p.indexOf('home') >= 0) return 'home';
    if (p.indexOf('notes') >= 0) return 'notes';
    if (p.indexOf('code') >= 0) return 'code';
    if (p.indexOf('agenda') >= 0) return 'agenda';
    return 'agents';
  })();
  var DANS_CADRE = (function () { try { return window.parent !== window; } catch (e) { return false; } })();

  /* --- la bascule, cote page mere : rien que des portes qui existent deja --- */
  function va(id) {
    if (DANS_CADRE) {
      try { window.parent.postMessage({ pd: 'arc', to: id }, '*'); } catch (e) {}
      return;
    }
    appliqueIci(id);
  }

  function visible(sel) {
    var n = document.getElementById(sel);
    if (!n || n.hidden !== false) return false;
    // `#home` EST TOUJOURS LA : c'est le fond d'ecran des quatre univers, pose sous
    // les fenetres 98 % (z-index 10). Seule la classe `plein` dit qu'il est a l'ecran
    // en tant qu'APP. Sans cette distinction, `visible('home')` repondait oui en
    // permanence : chaque bascule commencait par `showHome(false)` — qui cachait alors
    // le fond pour de bon — et `MOI_MERE()` croyait qu'on etait sur l'accueil quoi
    // qu'on regarde, donc l'arc centrait la mauvaise icone sous le doigt.
    if (sel === 'home') return !!(n.classList && n.classList.contains('plein'));
    return true;
  }

  function appliqueIci(id) {
    /* CHOISIR UNE APP LA FAIT PASSER DEVANT LA CONSOLE, et c'est pose AVANT le depart
       a vide : viser l'univers qu'on regarde deja ne change pas d'app, mais c'est
       justement le geste qui le ramene au-dessus du jeu. */
    try { if (window.appDevant) window.appDevant(); } catch (e) {}
    if (id === MOI_MERE()) return;
    try {
      // Toute bascule vers une autre app ferme l'agenda : c'est une fenetre comme les
      // autres depuis le 18 octobre 2026, un seul univers reste a l'ecran.
      if (id !== 'agenda' && visible('agenda') && window.showAgenda) window.showAgenda(false);
      if (id === 'home') {
        if (visible('code') && window.showCode) window.showCode(false);
        if (visible('notes') && window.fermeNotes) window.fermeNotes();
        if (window.showHome) window.showHome(true);
        return;
      }
      if (id === 'code') {
        if (visible('home') && window.showHome) window.showHome(false);
        if (visible('notes') && window.fermeNotes) window.fermeNotes();
        if (window.showCode) window.showCode(true);
        return;
      }
      if (id === 'notes') {
        if (visible('home') && window.showHome) window.showHome(false);
        if (visible('code') && window.showCode) window.showCode(false);
        if (!visible('notes') && window.toggleNotes) window.toggleNotes();
        return;
      }
      if (id === 'agenda') {
        // L'agenda est une FENETRE, pas une modale : on l'ouvre comme les autres, et
        // c'est `showAgenda` qui range celles qui etaient a l'ecran.
        if (window.ouvrirCal) window.ouvrirCal();
        return;
      }
      if (id === 'agents') {
        if (visible('home') && window.showHome) window.showHome(false);
        if (visible('code') && window.showCode) window.showCode(false);
        if (visible('notes') && window.fermeNotes) window.fermeNotes();
      }
    } catch (e) {}
  }

  /** Vu de la page mere, l'univers a l'ecran se lit sur les sections. */
  function MOI_MERE() {
    if (visible('home')) return 'home';
    if (visible('code')) return 'code';
    if (visible('notes')) return 'notes';
    if (visible('agenda')) return 'agenda';
    return 'agents';
  }

  /* UN DOIGT POSE DANS UN CADRE RAMENE SON APP DEVANT LA CONSOLE.
   *
   * La page mere ne peut pas le voir — les evenements d'un iframe ne remontent pas —
   * et c'est le meme mur que pour l'arcade, qui le resout de la meme facon. Comme ce
   * fichier est charge par TOUS les univers, une seule ligne couvre le carnet,
   * l'atelier, l'accueil et l'agenda ; la page mere, elle, a son propre ecouteur
   * (`dedans ? arcDevant() : appDevant()`). On n'avale rien : le contact fait aussi ce
   * pour quoi il etait pose. */
  document.addEventListener('pointerdown', function () {
    if (DANS_CADRE) {
      try { window.parent.postMessage({ pd: 'appDevant' }, '*'); } catch (e) {}
    }
  }, true);

  if (!DANS_CADRE) {
    window.addEventListener('message', function (e) {
      var d = e && e.data;
      if (!d) return;
      // l'arc s'ouvre dans un cadre : l'arcade (z-index 30) passerait par-dessus
      // l'iframe (z-index 20) et cacherait la roulette — on la passe SOUS l'iframe
      // le temps du geste, sans la fermer (le jeu continue de tourner)
      if (d.pd === 'arcOuvre') { if (window.arcadeSous) window.arcadeSous(); return; }
      if (d.pd === 'arcFerme') { if (window.arcadeDessus) window.arcadeDessus(); return; }
      if (d.pd !== 'arc' || typeof d.to !== 'string') return;
      appliqueIci(d.to);
    });
  }

  /* --------------------------------- le dessin --------------------------------- */

  var CSS = ''
    /* AU REPOS, IL NE DOIT RIEN PEINDRE DU TOUT — pas meme transparent.
       Laisser un calque plein ecran en permanence avec `opacity:0` (et, pire,
       `contain:strict`) donne sur Safari une COUCHE DE COMPOSITION qui se
       voyait : une bande sombre a l'endroit de la zone, dans certaines apps.
       `display:none` tant qu'il est ferme, et le probleme ne peut plus exister.
       Le fondu marche quand meme : on affiche d'abord, on pose `.on` au tour
       de boucle suivant (`setTimeout`, pas `rAF` — il ne tourne pas dans le
       navigateur des bancs, voir docs/bancs.md). */
    + '#pdArc{position:fixed;inset:0;z-index:2147483000;pointer-events:none;'
    + 'display:none;opacity:0;transition:opacity .16s ease}'
    + '#pdArc.la{display:block}'
    + '#pdArc.on{opacity:1}'
    + '#pdArc .voile{position:absolute;inset:0;background:radial-gradient('
    + 'circle at var(--fx) var(--fy),rgba(8,11,15,.72),rgba(8,11,15,.30) 55%,rgba(8,11,15,0) 78%)}'
    /* UNE COULEUR PAR UNIVERS, et l'encre du picto SOMBRE par-dessus : la teinte
       est posee en ligne (`--c`), pas en CSS, pour que la liste des univers reste
       le seul endroit ou on les declare. Les pastilles etaient grises au depart —
       quatre ronds identiques, ou seule la forme du picto distinguait. */
    + '#pdArc .cr{position:absolute;width:52px;height:52px;margin:-26px 0 0 -26px;'
    + 'border-radius:50%;display:flex;align-items:center;justify-content:center;'
    + 'background:var(--c,#1b2430);color:#10151b;border:0;opacity:.46;'
    + 'transition:transform .17s cubic-bezier(.2,.9,.3,1.3),opacity .14s,box-shadow .14s;'
    + 'transform:scale(.55)}'
    + '#pdArc.on .cr{transform:scale(1)}'
    /* le cran vise : pleine teinte, un peu plus gros, cercle blanc autour */
    + '#pdArc .cr.sel{transform:scale(1.22);opacity:1;box-shadow:0 0 0 2px #fff}'
    + '#pdArc .cr.off{opacity:.22}'
    + '#pdArc .cr svg{width:24px;height:24px;display:block}'
    + '#pdArc .nom{position:absolute;transform:translate(-100%,-50%);white-space:nowrap;'
    + 'font:700 14px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;'
    + 'color:#e8edf3;text-shadow:0 1px 3px rgba(0,0,0,.9);padding-right:14px;'
    + 'transition:opacity .14s}'
    + '#pdArc .nom em{font-style:normal;opacity:.55;font-weight:500}'
    + '#pdArc.horsjeu .cr.sel{transform:scale(1);opacity:.46;box-shadow:none}'
    + '#pdArc.horsjeu .nom{opacity:.25}'
    + '@media (prefers-reduced-motion:reduce){#pdArc,#pdArc .cr{transition:none}}'
    /* LE DOIGT POSE NE DOIT RIEN SELECTIONNER. iOS decide de la selection de
       texte vers 500 ms d'appui — AVANT notre seconde : sans cela, l'arc
       s'ouvre sur un mot surligne et la loupe de Safari par-dessus. La regle
       est posee des que le doigt tombe dans la bande, et retiree au relachement. */
    + 'html.pdnosel,html.pdnosel *{-webkit-user-select:none!important;'
    + 'user-select:none!important;-webkit-touch-callout:none!important}';

  /* Les quatre pictos, choisis sur maquette A TAILLE REELLE (52 px de pastille,
     24 px de picto) : c'est la seule taille qui decide. Les versions agrandies
     mentaient — « trois pastilles empilees » pour les agents devenait un `⋮`,
     soit le pictogramme d'un menu « plus d'options ». */
  var SVG = {
    // la MAISON : un toit pointu sur un carre, avec une porte. Le picto le plus
    // universel qui soit — il se reconnait meme a 12 px.
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
      + 'stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M4 11.5L12 4.5l8 7"/>'
      + '<path d="M6 10v9.5h12V10"/>'
      + '<path d="M10 19.5v-5h4v5"/></svg>',
    // un ROBOT : tete carree, deux yeux, antenne. Deux yeux suffisent a faire un
    // visage, et c'est ce qui survit a la reduction la ou les arcs d'un halo se
    // collent en une tache.
    agents: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
      + 'stroke-linecap="round" stroke-linejoin="round">'
      + '<circle cx="12" cy="4.1" r="1.15" fill="currentColor" stroke="none"/>'
      + '<path d="M12 5.1v2.8"/>'
      + '<rect x="4.6" y="7.9" width="14.8" height="11.6" rx="3"/>'
      + '<circle cx="9.2" cy="13.1" r="1.45" fill="currentColor" stroke="none"/>'
      + '<circle cx="14.8" cy="13.1" r="1.45" fill="currentColor" stroke="none"/>'
      + '<path d="M9.6 16.7h4.8"/></svg>',
    // l'INVITE DE TERMINAL : un chevron et un curseur dans un cadre
    code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
      + 'stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="4.2" y="5.7" width="15.6" height="12.6" rx="2.5"/>'
      + '<path d="M7.6 9.5L10.7 12l-3.1 2.5"/><path d="M12.4 14.7h4"/></svg>',
    // la PAGE ECRITE : deux lignes reglees et un trait d'encre
    notes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
      + 'stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="5.2" y="3.6" width="13.6" height="16.8" rx="1.8"/>'
      + '<path d="M8.3 8.3h7.4M8.3 11.8h7.4"/>'
      + '<path d="M8.3 16.4q1.2-2 2.4 0t2.4 0t2.4 0"/></svg>',
    // le CALENDRIER : le seul des trois essais a survivre a la reduction
    agenda: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
      + 'stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5.5" width="17" height="15" rx="2.5"/>'
      + '<path d="M8 3.2v4M16 3.2v4M3.5 10.5h17"/><rect x="7" y="13.5" width="3.4" height="3.2" rx=".7" '
      + 'fill="currentColor" stroke="none"/></svg>'
  };

  var racine = null, crans = [], etiq = null;

  function batis() {
    if (racine) return;
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    racine = document.createElement('div');
    racine.id = 'pdArc';
    racine.setAttribute('aria-hidden', 'true');
    var voile = document.createElement('div');
    voile.className = 'voile';
    racine.appendChild(voile);
    crans = APPS.map(function (a) {
      var d = document.createElement('div');
      d.className = 'cr' + (a.bientot ? ' off' : '');
      if (a.col) d.style.setProperty('--c', a.col);
      d.innerHTML = SVG[a.ico] || '';
      racine.appendChild(d);
      return d;
    });
    etiq = document.createElement('div');
    etiq.className = 'nom';
    racine.appendChild(etiq);
    document.body.appendChild(racine);
  }

  /* Le demi-cercle. Les crans sont a PAS fixe en VERTICAL — c'est ce qui rend le
     glissement regulier, un cran valant toujours le meme centimetre de doigt — et c'est
     leur ABSCISSE qui suit le cercle. Prendre les deux sur l'arc donnerait des ecarts
     verticaux de 49, 41 puis 25 px : le meme geste ne vaudrait plus le meme cran. */
  function pose(fx, fy, cur) {
    for (var k = 0; k < crans.length; k++) {
      var dy = (k - cur) * PAS;
      var dedans = Math.abs(dy) < RAYON;
      var dx = dedans ? Math.sqrt(RAYON * RAYON - dy * dy) : 0;
      crans[k].style.left = (fx - dx) + 'px';
      crans[k].style.top = (fy + dy) + 'px';
      crans[k].style.display = dedans ? '' : 'none';
    }
  }

  function montre(sel, cur, fx, fy) {
    for (var k = 0; k < crans.length; k++) crans[k].classList.toggle('sel', k === sel);
    var a = APPS[sel];
    var dy = (sel - cur) * PAS;
    var dx = Math.abs(dy) < RAYON ? Math.sqrt(RAYON * RAYON - dy * dy) : 0;
    etiq.style.left = (fx - dx - 30) + 'px';
    etiq.style.top = (fy + dy) + 'px';
    etiq.innerHTML = a.bientot
      ? a.nom + ' <em>— a venir</em>'
      : (a.id === APPS[cur].id ? a.nom + ' <em>— ici</em>' : a.nom);
  }

  /* ---------------------------------- le geste ---------------------------------- */

  var ETAT = null;   // { id, x0, y0, cur, ouvert, mort, sel, horsjeu }

  /**
   * LA ZONE EST CELLE DE L'ECRAN, PAS CELLE DU CADRE.
   *
   * Chaque document ecoute pour lui-meme (un iframe affiche avale les evenements de la
   * page mere), et chacun mesurait la bande sur SON `innerWidth` : la zone suivait donc
   * la fenetre. Tant que les apps occupaient 98 % de l'ecran, les deux se confondaient.
   * Depuis qu'on les deplace, non : une fenetre poussee vers la droite emportait sa
   * bande avec elle — l'arc s'ouvrait en plein milieu du carnet, et le bord droit de
   * l'ecran, lui, ne repondait plus. Antoine, 18 octobre 2026 : « si je deplace une
   * fenetre trop a droite elle devient incliquable ».
   *
   * La bande est donc UNE SEULE, posee sur le bord droit de l'ecran. Dans un cadre, on
   * la calcule dans le repere de la page mere : les documents sont de la meme origine,
   * donc `frameElement` donne l'ecart et `parent` les dimensions. Hors cadre, l'ecart
   * est nul et c'est la mesure d'avant.
   */
  function ecran() {
    if (DANS_CADRE) {
      try {
        var f = window.frameElement;
        var r = f && f.getBoundingClientRect ? f.getBoundingClientRect() : null;
        var pw = window.parent.innerWidth, ph = window.parent.innerHeight;
        if (r && pw && ph) return { w: pw, h: ph, dx: r.left, dy: r.top };
      } catch (e) {}   // cadre d'une autre origine : on retombe sur le cadre lui-meme
    }
    return { w: window.innerWidth, h: window.innerHeight, dx: 0, dy: 0 };
  }

  /** La bande, dans le repere du DOCUMENT COURANT — c'est la que tombent les doigts. */
  function zone() {
    var e = ecran();
    return { x: e.w - e.w / 8 - e.dx, y: (e.h - e.h / 3) / 2 - e.dy, h: e.h / 3, w: e.w / 8 };
  }

  function dansZone(x, y) {
    var z = zone();
    return x >= z.x && y >= z.y && y <= z.y + z.h;
  }

  function nosel(on) {
    try { document.documentElement.classList.toggle('pdnosel', !!on); } catch (e) {}
  }

  var EFFACE = null;
  function ferme() {
    if (ETAT && ETAT.mort) clearTimeout(ETAT.mort);
    if (racine) {
      racine.classList.remove('on');
      racine.classList.remove('horsjeu');
      // on le retire de la peinture APRES le fondu — sinon il disparaitrait d'un coup
      if (EFFACE) clearTimeout(EFFACE);
      EFFACE = setTimeout(function () {
        if (!ETAT || !ETAT.ouvert) racine.classList.remove('la');
      }, 200);
    }
    // on rend l'arcade a la page mere (elle l'avait repliee pour nous laisser voir)
    if (DANS_CADRE) {
      try { window.parent.postMessage({ pd: 'arcFerme' }, '*'); } catch (e) {}
    }
    nosel(false);
    ETAT = null;
  }

  function ouvre() {
    batis();
    // L'univers courant : dans la page mere, on le lit sur les sections (qui
    // voit si l'agenda est ouvert) ; dans un cadre, c'est le chemin qui le dit.
    var moi = DANS_CADRE ? MOI : MOI_MERE();
    var cur = 0;
    for (var k = 0; k < APPS.length; k++) if (APPS[k].id === moi) cur = k;
    ETAT.cur = cur;
    ETAT.sel = cur;
    ETAT.ouvert = true;
    racine.style.setProperty('--fx', ETAT.x0 + 'px');
    racine.style.setProperty('--fy', ETAT.y0 + 'px');
    pose(ETAT.x0, ETAT.y0, cur);
    montre(cur, cur, ETAT.x0, ETAT.y0);
    racine.classList.add('la');
    setTimeout(function () { if (ETAT && ETAT.ouvert) racine.classList.add('on'); }, 0);
    // DANS UN CADRE, l'arc vit dans l'iframe : la page mere ne le voit pas, et
    // l'arcade (z-index 30) passerait PAR-DESSUS l'iframe (z-index 20) — la
    // roulette serait cachee derriere la console. On previent la page mere :
    // elle replie l'arcade le temps du geste.
    if (DANS_CADRE) {
      try { window.parent.postMessage({ pd: 'arcOuvre' }, '*'); } catch (e) {}
    }
    // ceinture et bretelles : si une selection a tout de meme eu lieu (la regle CSS
    // n'annule pas celle qui est deja faite), on la defait en ouvrant
    try {
      var sel = window.getSelection();
      if (sel && sel.removeAllRanges) sel.removeAllRanges();
    } catch (e) {}
    // un retour haptique si la plateforme en a un ; iOS Safari n'en a pas, tant pis
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
  }

  function debut(ev) {
    if (ETAT) return;
    if (ev.pointerType === 'pen') return;            // le stylet dessine, il n'ouvre rien
    if (ev.isPrimary === false) return;
    if (!dansZone(ev.clientX, ev.clientY)) return;
    ETAT = {
      id: ev.pointerId, x0: ev.clientX, y0: ev.clientY,
      cur: 0, sel: 0, ouvert: false, horsjeu: false, mort: null
    };
    batis();        // la regle « rien ne se selectionne » doit exister AVANT l'appui
    nosel(true);
    ETAT.mort = setTimeout(function () { if (ETAT && !ETAT.ouvert) ouvre(); }, TENUE);
  }

  function bouge(ev) {
    if (!ETAT || ev.pointerId !== ETAT.id) return;
    var dx = ev.clientX - ETAT.x0, dy = ev.clientY - ETAT.y0;
    if (!ETAT.ouvert) {
      // avant l'ouverture, un doigt qui part n'etait pas un appui tenu : on rend la
      // main a la page sans avoir rien avale
      if (Math.abs(dx) > BOUGE || Math.abs(dy) > BOUGE) ferme();
      return;
    }
    // ON NE CONTINUE QUE TANT QUE LE DOIGT EST DANS LE BORD. Parti vers le centre, le
    // geste est abandonne — mais l'arc reste a l'ecran, en retrait : revenir dans la
    // bande le reprend, et lever le doigt dehors ne mene nulle part.
    var z = zone();
    ETAT.horsjeu = ev.clientX < z.x - GRACE;
    racine.classList.toggle('horsjeu', ETAT.horsjeu);
    var sel = ETAT.cur + Math.round(dy / PAS);
    if (sel < 0) sel = 0;
    if (sel > APPS.length - 1) sel = APPS.length - 1;   // pas de boucle : on bute
    if (sel !== ETAT.sel) {
      ETAT.sel = sel;
      montre(sel, ETAT.cur, ETAT.x0, ETAT.y0);
    }
  }

  function fin(ev) {
    if (!ETAT || (ev && ev.pointerId !== ETAT.id)) return;
    var ouvert = ETAT.ouvert, sel = ETAT.sel, horsjeu = ETAT.horsjeu;
    ferme();
    if (!ouvert || horsjeu) return;
    var a = APPS[sel];
    if (!a || a.bientot) return;
    va(a.id);
  }

  window.addEventListener('pointerdown', debut, true);
  window.addEventListener('pointermove', bouge, true);
  window.addEventListener('pointerup', fin, true);
  window.addEventListener('pointercancel', function (ev) {
    if (ETAT && ev.pointerId === ETAT.id) ferme();
  }, true);

  /* L'arc OUVERT, le doigt ne doit plus faire defiler la page qui est dessous. On ne
     peut le retenir que par un ecouteur NON PASSIF, et Safari decide du caractere
     passif a la premiere pose : il est donc branche en permanence, et il en sort sur
     une comparaison tant que l'arc est ferme. */
  window.addEventListener('touchmove', function (ev) {
    if (ETAT && ETAT.ouvert && ev.cancelable) ev.preventDefault();
  }, { passive: false, capture: true });

  // La regle CSS ne suffit pas partout : certains navigateurs lancent la selection
  // malgre elle. On refuse donc aussi l'evenement lui-meme, tant que le doigt est pose.
  window.addEventListener('selectstart', function (ev) {
    if (ETAT && ev.cancelable) ev.preventDefault();
  }, true);

  window.addEventListener('blur', function () { if (ETAT) ferme(); });

  /* ---------------------------------- le clavier ---------------------------------- */

  /* L'arc au CLAVIER : `tab` l'ouvre, les fleches haut/bas changent d'app,
     `entree` valide, `echap` annule. C'est la meme roulette que le geste du
     bord droit, ouverte au centre de l'ecran. */
  var CLAVIER = null;   // { sel, cur } quand l'arc est ouvert au clavier

  function ouvreClavier() {
    if (CLAVIER || ETAT) return false;
    batis();
    var moi = DANS_CADRE ? MOI : MOI_MERE();
    var cur = 0;
    for (var k = 0; k < APPS.length; k++) if (APPS[k].id === moi) cur = k;
    var e = ecran();
    var fx = e.w / 2, fy = e.h / 2;
    CLAVIER = { sel: cur, cur: cur };
    racine.style.setProperty('--fx', fx + 'px');
    racine.style.setProperty('--fy', fy + 'px');
    pose(fx, fy, cur);
    montre(cur, cur, fx, fy);
    racine.classList.add('la');
    setTimeout(function () { if (CLAVIER) racine.classList.add('on'); }, 0);
    if (DANS_CADRE) {
      try { window.parent.postMessage({ pd: 'arcOuvre' }, '*'); } catch (e) {}
    }
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
    return true;
  }

  function fermeClavier(valide) {
    if (!CLAVIER) return false;
    var sel = CLAVIER.sel;
    var cur = CLAVIER.cur;
    CLAVIER = null;
    if (racine) {
      racine.classList.remove('on');
      racine.classList.remove('horsjeu');
      if (EFFACE) clearTimeout(EFFACE);
      EFFACE = setTimeout(function () {
        if (!CLAVIER && (!ETAT || !ETAT.ouvert)) racine.classList.remove('la');
      }, 200);
    }
    if (DANS_CADRE) {
      try { window.parent.postMessage({ pd: 'arcFerme' }, '*'); } catch (e) {}
    }
    if (valide) {
      var a = APPS[sel];
      if (a && !a.bientot && a.id !== APPS[cur].id) va(a.id);
    }
    return true;
  }

  function navigueClavier(dir) {
    if (!CLAVIER) return false;
    var sel = CLAVIER.sel + dir;
    if (sel < 0) sel = 0;
    if (sel > APPS.length - 1) sel = APPS.length - 1;
    if (sel === CLAVIER.sel) return false;
    CLAVIER.sel = sel;
    var e = ecran();
    montre(sel, CLAVIER.cur, e.w / 2, e.h / 2);
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {}
    return true;
  }

  /* Expose sur window pour la page mere (index.html) : l'arc y est charge aussi,
     et c'est elle qui recoit le clavier quand on est dans l'app agents. */
  if (!DANS_CADRE) {
    window.ouvreArcClavier = ouvreClavier;
    window.fermeArcClavier = function (valide) { return fermeClavier(!!valide); };
    window.navigueArcClavier = navigueClavier;
    window.arcClavierOuvert = function () { return !!CLAVIER; };
  }

  /* Pour les bancs : la geometrie et le choix doivent se verifier sans doigt. */
  window.__pdArc = {
    // `ecran` avec le reste : la bande se mesure desormais sur L'ECRAN, pas sur le
    // document qui ecoute, et un banc qui lirait son propre `innerWidth` verifierait
    // le contrat d'avant (voir `ecran()`).
    apps: APPS, zone: zone, dansZone: dansZone, ecran: ecran,
    cran: function (dy, cur) {
      var s = cur + Math.round(dy / PAS);
      return s < 0 ? 0 : (s > APPS.length - 1 ? APPS.length - 1 : s);
    },
    moi: function () { return MOI; },
    etat: function () { return ETAT; },
    clavier: function () { return CLAVIER; },
    ouvreClavier: ouvreClavier,
    fermeClavier: fermeClavier,
    navigueClavier: navigueClavier
  };
})();
