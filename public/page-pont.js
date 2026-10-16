/* =============================================================================
 *  LE PONT DE LA PAGE LANCEE — « comme si je la lançais depuis la VM »
 * =============================================================================
 *
 *  Une page posee dans l'arcade est servie par phone_director, en `https`, depuis son
 *  nom Tailscale. Tout ce qu'elle demande a `http://localhost:3000` echoue donc DEUX
 *  fois, et aucune des deux ne se corrige dans la page :
 *
 *    — le `localhost` de l'iPad est CELUI DE L'IPAD. Le serveur de dev tourne sur la
 *      VM, a l'autre bout du tailnet ;
 *    — une requete `http` partie d'une page `https` est refusee par le navigateur
 *      (contenu mixte), meme vers une adresse qui existerait.
 *
 *  Ce fichier est injecte EN TETE de chaque page servie par `/page/` et par `/vm/`. Il
 *  detourne ce qui part de la page — `fetch`, `XMLHttpRequest`, `WebSocket`,
 *  `EventSource`, `sendBeacon` — vers le relais `/vm/`, qui va frapper a la porte de
 *  `localhost` DEPUIS la VM. Du point de vue du code de la page, rien ne change : il
 *  continue d'ecrire `http://localhost:3000/api/etat`.
 *
 *  POURQUOI UN SHIM ET PAS SEULEMENT UNE REECRITURE DU HTML : le serveur reecrit bien
 *  les adresses qu'il VOIT (`src=`, `href=`, et le texte des scripts en ligne), mais il
 *  ne peut rien contre une adresse FABRIQUEE a l'execution — `'http://localhost:' + port`,
 *  une variable de configuration, un `io()` de socket.io. Les deux se completent :
 *  l'un attrape ce qui est ecrit, l'autre ce qui est calcule.
 *
 *  CE QUI N'EST PAS COUVERT, et il faut le savoir : un `Worker` ou un service worker a
 *  son propre contexte global et n'herite pas de ces correctifs.
 * ========================================================================== */
(function () {
  'use strict';
  if (window.__pdPont) return;                 // injecte deux fois : une page dans une page
  window.__pdPont = true;

  var moi = document.currentScript;
  var TOK = (moi && moi.getAttribute('data-tok')) || '';

  /* NOTRE BASE. Deux situations, et elles ne se devinent pas l'une l'autre :
   *   `/page/…`              le fichier est servi depuis son DOSSIER sur le disque. Une
   *                          adresse a la racine (`/css/x.css`) veut dire « la racine du
   *                          dossier » — c'est ce que ferait `express.static` ;
   *   `/vm/http/hote:port/…` la page vient d'un vrai serveur. Une adresse a la racine
   *                          veut dire « la racine de CE serveur », donc le relais. */
  var M = /^\/vm\/(https?)\/([^/]+)/.exec(location.pathname);
  var BASE = M ? '/vm/' + M[1] + '/' + M[2] : '/page';
  var HOTE = M ? M[2] : '';                    // l'hote d'amont, quand on en a un

  // Ce qui designe la machine elle-meme. `0.0.0.0` en fait partie : on le lit tous les
  // jours dans un journal de serveur de dev, et colle dans un navigateur il « marche ».
  var LOCAL = /^(localhost|0\.0\.0\.0|\[::1\]|::1|127(\.\d{1,3}){3})$/i;

  function tok(c) {
    if (!TOK) return c;
    return c + (c.indexOf('?') >= 0 ? '&' : '?') + 'token=' + encodeURIComponent(TOK);
  }

  /** L'adresse a demander a notre place, ou `u` telle quelle si elle ne nous regarde pas. */
  function pont(u) {
    if (u === null || u === undefined) return u;
    var s = String(u);
    if (!s || s.charAt(0) === '#') return u;
    // `data:`, `blob:`, `javascript:` — rien a relayer, et `new URL` les accepte
    if (/^(data|blob|javascript|mailto|tel):/i.test(s)) return u;
    var a;
    try { a = new URL(s, location.href); } catch (e) { return u; }
    if (a.protocol !== 'http:' && a.protocol !== 'https:') return u;
    /* NOTRE PROPRE ORIGINE D'ABORD, ET L'ORDRE N'EST PAS UN DETAIL : l'app elle-meme
     * s'ouvre parfois sur `http://127.0.0.1:8787`, qui est une adresse locale comme une
     * autre. Teste apres `LOCAL`, un `/css/x.css` de la page repartait alors dans le
     * relais vers NOTRE port au lieu de retomber dans sa base — une boucle qui ne se
     * voit qu'en ouvrant l'app par son adresse de bouclage.
     *
     * Ce cas-ci est une adresse A LA RACINE que le navigateur vient de resoudre contre
     * nous (`fetch('/api/etat')`). Elle appartient a la page, pas a phone_director : la
     * laisser passer ferait repondre NOTRE API a sa place, ce qui est bien pire qu'une
     * erreur reseau — la page recoit un JSON parfaitement valide qui ne parle pas
     * d'elle. */
    if (a.origin === location.origin) {
      /* CE QUI EST DEJA PASSE PAR LE RELAIS N'Y REPASSE PAS. Le serveur a reecrit ce
       * qu'il voyait AVANT de nous poser : la page demande donc `/vm/http/localhost:3000/…`,
       * qui est bien une adresse a la racine de notre origine — et sans cette ligne on
       * la rebasait en `/page/vm/http/localhost:3000/…`, c'est-a-dire un FICHIER a
       * chercher sur le disque. La page recevait alors `{"error":"piece absente"}` :
       * un JSON parfaitement valide, qui ne parle pas d'elle. C'est exactement le
       * piege de `localReecrit` — prefixer deux fois —, vu de l'autre cote. */
      if (a.pathname.indexOf('/vm/') === 0) return u;
      if (a.pathname === '/page-pont.js') return u;
      if (a.pathname === BASE || a.pathname.indexOf(BASE + '/') === 0) return u;
      return tok(BASE + a.pathname + a.search + a.hash);
    }
    if (LOCAL.test(a.hostname)) {
      return tok('/vm/' + a.protocol.slice(0, -1) + '/' + a.host + a.pathname + a.search + a.hash);
    }
    return u;
  }

  /** Le meme travail pour une websocket : le relais a son propre chemin (`/vm/ws/`). */
  function pontWs(u) {
    var s = String(u || '');
    var a;
    try { a = new URL(s, location.href); } catch (e) { return u; }
    var mien = (location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host;
    if ((a.protocol === 'ws:' || a.protocol === 'wss:') && LOCAL.test(a.hostname)) {
      return mien + tok('/vm/ws/' + a.host + a.pathname + a.search);
    }
    /* socket.io sans adresse se branche sur `location.origin` : depuis une page relayee,
     * c'est phone_director qu'il appellerait. On le renvoie vers l'hote d'amont — mais
     * seulement si on en connait un (`/page/` sert un FICHIER, il n'y a pas de serveur
     * derriere a qui parler). */
    if ((a.protocol === 'ws:' || a.protocol === 'wss:') && a.host === location.host
        && HOTE && a.pathname.indexOf('/vm/') !== 0) {
      return mien + tok('/vm/ws/' + HOTE + a.pathname + a.search);
    }
    return u;
  }

  /* --- fetch ---------------------------------------------------------------
   * Le premier argument est une chaine, une `URL`, ou une `Request` DEJA CONSTRUITE —
   * et dans ce dernier cas son `url` est en lecture seule : il faut en refaire une. */
  var fetchNu = window.fetch;
  if (fetchNu) {
    window.fetch = function (entree, init) {
      try {
        if (entree && typeof entree === 'object' && typeof entree.url === 'string' && !(entree instanceof URL)) {
          var neuf = pont(entree.url);
          if (neuf !== entree.url) return fetchNu.call(this, new Request(neuf, entree), init);
          return fetchNu.call(this, entree, init);
        }
        return fetchNu.call(this, pont(entree), init);
      } catch (e) { return fetchNu.call(this, entree, init); }
    };
  }

  /* --- XMLHttpRequest ------------------------------------------------------ */
  var ouvreNu = window.XMLHttpRequest && XMLHttpRequest.prototype.open;
  if (ouvreNu) {
    XMLHttpRequest.prototype.open = function (methode, u) {
      var reste = Array.prototype.slice.call(arguments, 2);
      return ouvreNu.apply(this, [methode, pont(u)].concat(reste));
    };
  }

  /* --- WebSocket -----------------------------------------------------------
   * On garde le prototype et les constantes de l'original : du code qui teste
   * `ws.readyState === WebSocket.OPEN` sur notre enveloppe doit continuer de marcher. */
  var WSNu = window.WebSocket;
  if (WSNu) {
    var WS = function (u, protos) {
      return protos === undefined ? new WSNu(pontWs(u)) : new WSNu(pontWs(u), protos);
    };
    WS.prototype = WSNu.prototype;
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k, i) { WS[k] = i; });
    window.WebSocket = WS;
  }

  /* --- EventSource (SSE) --------------------------------------------------- */
  var ESNu = window.EventSource;
  if (ESNu) {
    var ES = function (u, conf) { return new ESNu(pont(u), conf); };
    ES.prototype = ESNu.prototype;
    ['CONNECTING', 'OPEN', 'CLOSED'].forEach(function (k, i) { ES[k] = i; });
    window.EventSource = ES;
  }

  /* --- sendBeacon ---------------------------------------------------------- */
  if (navigator.sendBeacon) {
    var beaconNu = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (u, data) { return beaconNu(pont(u), data); };
  }

  /* --- ce que la page FABRIQUE apres coup ----------------------------------
   * `img.src = 'http://localhost:3000/piece.png'`, un `<script>` ajoute a la volee, un
   * formulaire monte en JavaScript : le serveur ne les a jamais vus passer. L'observateur
   * les rattrape — la requete d'origine est deja partie et aura echoue, mais celle que
   * la reecriture declenche aboutit, et c'est la seule qu'on verra a l'ecran.
   *
   * Il ne touche QU'AUX adresses absolues vers la machine : tout le reste est laisse
   * tranquille, sans quoi on bouclerait sur nos propres reecritures. */
  var ATTRS = ['src', 'href', 'action', 'poster', 'data-src'];
  function rattrape(el) {
    if (!el || el.nodeType !== 1 || !el.getAttribute) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var v = el.getAttribute(ATTRS[i]);
      if (!v || !/^https?:\/\//i.test(v)) continue;
      var n = pont(v);
      if (n !== v) el.setAttribute(ATTRS[i], n);
    }
  }
  if (window.MutationObserver) {
    new MutationObserver(function (lots) {
      for (var i = 0; i < lots.length; i++) {
        var l = lots[i];
        if (l.type === 'attributes') { rattrape(l.target); continue; }
        for (var j = 0; j < l.addedNodes.length; j++) {
          var n = l.addedNodes[j];
          rattrape(n);
          if (n.querySelectorAll) {
            var sous = n.querySelectorAll('[src],[href],[action],[poster],[data-src]');
            for (var k = 0; k < sous.length; k++) rattrape(sous[k]);
          }
        }
      }
    }).observe(document.documentElement, {
      childList: true, subtree: true, attributes: true, attributeFilter: ATTRS,
    });
  }

  // Publie pour le banc, et pour qui veut relayer une adresse a la main.
  window.__pdPontUrl = pont;
  window.__pdPontWs = pontWs;
}());
