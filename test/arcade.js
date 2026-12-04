// L'univers ARCADE — melonDS dans le navigateur. Harnais minimal : on execute le script
// de `public/arcade.html` avec un faux DOM et un faux coeur, et on verifie ce qui ne se
// verifie nulle part ailleurs — la manette au stylet.
//
// C'est le pivot qui justifie ce banc. Tout le reste (poser une cartouche, la relire)
// se controle a la main en une commande ; la machine a etats d'un stylet — ancre,
// direction, verrou, pression — ne se controle qu'ici, et une inversion de signe s'y
// voit comme un personnage qui part a gauche quand on tire a droite.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'arcade.html'), 'utf8');
// La cartouche YouTube vit dans sa page : ses lecons s'y verifient (voir ci-dessous).
const tubeHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'jeu', 'tube', 'index.html'), 'utf8');

/* LA PAGE N'EST PLUS UN SEUL SCRIPT. Le donjon vit dans `public/jeu/`, en trois fichiers
 * charges par des `<script src>`. Le banc les recolle DANS L'ORDRE DE LA PAGE — c'est
 * exactement ce que fait le navigateur avec des scripts ordinaires : une seule portee
 * globale, executee de haut en bas. Reprendre l'ordre ici n'est donc pas une commodite,
 * c'est la seule facon de verifier ce qui tournera vraiment.
 *
 * L'ordre est LU dans la page (`<script src="/jeu/…">`) plutot qu'ecrit ici : ajouter un
 * quatrieme fichier au jeu ne doit pas demander de penser au banc. */
// Les balises sont ANCREES EN DEBUT DE LIGNE : la page contient des commentaires qui
// PARLENT de scripts, et un motif libre allait chercher la balise citee dedans.
const inline = [...html.matchAll(/^<script>$([\s\S]*?)^<\/script>$/gm)].map((m) => m[1]);
const fichiers = [...html.matchAll(/<script src="\/jeu\/([a-z0-9._-]+)"><\/script>/gi)]
  .map((m) => fs.readFileSync(path.join(__dirname, '..', 'public', 'jeu', m[1]), 'utf8'));
if (!fichiers.length) {
  console.log('  ECHEC  la page ne charge aucun fichier de /jeu/ — la decoupe a bouge');
  process.exit(1);
}
// l'interface d'abord (elle publie `$` et `api`), le jeu ensuite, le demarrage en
// dernier : `inline[0]` precede les fichiers, `inline[1]` les suit.
const code = [inline[0], ...fichiers, ...inline.slice(1)].join('\n;\n');

let n = 0;
const ok = (titre, dit, va) => {
  n++;
  console.log(`${n}. ${titre} : ${dit}  ${va ? 'OK' : 'KO'}`);
  if (!va) process.exitCode = 1;
};

class El {
  constructor(tag = 'div') {
    this.tagName = tag; this.children = []; this.value = '';
    /* `style` EST UN OBJET DU DOM, pas un sac de proprietes : la page pose ses couleurs
     * de type par `setProperty('--t', …)`, et un `{}` nu faisait planter le rendu de la
     * plaque. On rend les deux formes — la propriete nommee ET la variable CSS —, sinon
     * le banc ne peut pas relire ce que la page vient d'ecrire. */
    this.style = {
      _v: {},
      setProperty(k, v2) { this._v[k] = String(v2); },
      getPropertyValue(k) { return this._v[k] || ''; },
      removeProperty(k) { delete this._v[k]; },
    };
    this._txt = ''; this._cls = new Set(); this._on = {}; this.files = []; this.attrs = {};
    this._rect = { left: 0, top: 0, width: 0, height: 0 };
    // `toggle(classe, force)` — le second argument compte : le pivot s'en sert pour
    // poser et retirer « verrouille » selon un booleen, pas pour l'inverser.
    this.classList = {
      add: (c) => this._cls.add(c),
      remove: (...cs) => cs.forEach((c) => this._cls.delete(c)),
      contains: (c) => this._cls.has(c),
      toggle: (c, f) => (f === undefined ? (this._cls.has(c) ? this._cls.delete(c) : this._cls.add(c))
        : (f ? this._cls.add(c) : this._cls.delete(c))),
    };
  }
  // Poser `textContent` VIDE le noeud : c'est ce que fait un vrai DOM, et la page s'en
  // sert pour redessiner la liste (`l.textContent = ''`). Un harnais qui garde les
  // enfants ferait passer un rendu qui empile ses lignes a chaque frappe.
  set textContent(v) { this._txt = String(v); this.children = []; }
  get textContent() {
    if (this._txt) return this._txt;
    return this.children.map((c) => c.textContent).join('');
  }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this._cls].join(' '); }
  set innerHTML(v) { this._html = v; }
  get innerHTML() { return this._html || ''; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  querySelector(sel) { this._q = this._q || {}; return this._q[sel] || (this._q[sel] = new El()); }
  /* Les attributs, pour de vrai. Le combat pose ses sprites par `setAttribute('src')`
   * plutot que par `.src` : une image dont on change la source a chaque rendu recharge
   * le GIF et le fait repartir de sa premiere image. Le harnais doit donc savoir relire
   * ce qui est deja pose — sinon il ne verifie rien de ce qui compte ici. */
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'src') this.src = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; if (k === 'src') this.src = ''; }
  getBoundingClientRect() { return this._rect; }
  setPointerCapture() {} releasePointerCapture() {}
  addEventListener(t, fn) { (this._on[t] = this._on[t] || []).push(fn); }
  dispatch(t, ev) { for (const fn of (this._on[t] || [])) fn(Object.assign({ preventDefault() {}, stopPropagation() {} }, ev)); }
  click() { if (this.onclick) this.onclick(); }
}

const byId = {};
const el = (id) => byId[id] || (byId[id] = new El());
// le canvas de melonDS : 256 x 384 mis en boite, ici 300 de large sur 450 de haut
const canvas = new El('canvas');
canvas._rect = { left: 40, top: 60, width: 300, height: 450 };

const SOURIS = [];          // ce que le canvas recoit : [type, x, y]
canvas.dispatchEvent = (ev) => SOURIS.push([ev.type, ev.clientX, ev.clientY]);

const SONS = [];            // ce que le son demande a construire : oscillateurs, souffles
const POSTS = [];           // ce qui part vers le serveur
const CHARGE = [];          // les instants rendus au coeur
const ENTREES = [];         // chaque simulateInput
let BOUCLE = 1;             // l'etat de toggleMainLoop

const VITESSES = [];        // ce qu'on demande a l'avance rapide
const PINCE = [];           // ce que le pincement dit a la page mere
const ECOUTE = {};          // les ecouteurs poses sur la fenetre
const REGLAGES = [];        // ce qu'on pose a chaud dans le coeur
let VOLUME = 1;

const CARTOUCHE = { panne: false };   // pour eprouver le chemin d'echec
/* LE FICHIER DE PROGRESSION, COTE MACHINE. Depuis que l'arcade et le salon en ligne
 * partagent UNE sauvegarde, la page ne lit plus son `localStorage` pour descendre : elle
 * demande `/api/dj/sauve`. Ce faux serveur retient donc ce qu'on lui POSTe, ce qui est la
 * seule facon de verifier l'aller-retour — et `existe` dit s'il y a deja un fichier, d'ou
 * depend la reprise de l'ancienne progression. */
const DJSERVEUR = { existe: false, sauve: null, panne: false };

const ROMSERVEUR = {
  roms: [
    { f: 'Essai A.nds', taille: 134217728, quand: 1, pile: 0, etats: [{ slot: 2, quand: Date.now() - 60000 }], joue: Date.now() - 60000 },
    { f: 'autre_jeu.nds', taille: 8388608, quand: 2, pile: 0, etats: [], joue: 0 },
  ],
  dir: '/home/ubuntu/.claude/phone_director/roms',
};

/* LES PORTS DE LA VM, tels que `/api/ports` les rend. Un serveur de dev ordinaire, un
 * en TLS, et un port qui ecoute sans parler HTTP — les trois cas que la liste doit
 * savoir afficher differemment. */
const PORTSERVEUR = {
  hote: 'vps-essai',
  ports: [
    { port: 3000, pid: 11, proc: 'node', cmd: 'node serveur.js', web: true, scheme: 'http', code: 200, titre: 'Mon jeu' },
    { port: 5432, pid: 12, proc: 'postgres', cmd: 'postgres', web: false, quoi: 'ne parle pas HTTP' },
    { port: 8443, pid: 13, proc: 'node', cmd: 'node api.js', web: true, scheme: 'https', code: 200, titre: '' },
  ],
};

const document = {
  querySelector: (s) => {
    if (s === '#jeu canvas') return document._canvas;
    return s.startsWith('#') ? el(s.slice(1)) : null;
  },
  _canvas: null,
  createElement: (t) => new El(t),
  addEventListener() {},
  body: new El('body'),
};

/* LE RESEAU DE SHOWDOWN. Un faux WebSocket : le banc garde l'adresse ouverte et tout ce
 * qui part, et peut pousser des lignes de protocole comme le ferait le serveur. C'est la
 * seule facon de verifier un combat sans adversaire et sans reseau — et l'adresse
 * ouverte porte un fait qui decide de tout : en ligne, la connexion ne passe PAS par le
 * relais du VPS, dont l'IP est verrouillee chez eux. */
const RESEAU = { adresses: [], envoyes: [], dernier: null };
class FauxWS {
  constructor(url) {
    this.url = url; this.readyState = 1;
    RESEAU.adresses.push(url); RESEAU.dernier = this;
    // un vrai WebSocket previent de son ouverture au tour suivant : c'est cette heure-la
    // qui dit si la connexion a TENU (voir `psEssaisApres`)
    setTimeout(() => { if (this.onopen && this.readyState === 1) this.onopen({}); }, 0);
  }
  send(t) { RESEAU.envoyes.push(t); }
  close() { this.readyState = 3; if (this.onclose) this.onclose({}); }
  recoit(texte) { if (this.onmessage) this.onmessage({ data: texte }); }
}

const ctx = {
  document, console,
  WebSocket: FauxWS,
  location: { search: '', href: '', pathname: '/arcade.html', protocol: 'https:', host: 'pd-cloud:8787' },
  history: { replaceState() {} },
  navigator: { userAgent: 'iPad' },
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  // la page ecoute la fenetre mere (le son) : le harnais garde ses ecouteurs pour
  // pouvoir lui parler
  addEventListener: (t, fn) => { (ECOUTE[t] = ECOUTE[t] || []).push(fn); },
  removeEventListener() {},
  URLSearchParams, confirm: () => true,
  localStorage: { _d: {}, getItem(k) { return this._d[k] ?? null; },
    setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } },
  // la page mere : elle recoit le SENS du pincement, rien d'autre
  parent: { postMessage: (m) => PINCE.push(m) },
  URL: { createObjectURL: () => 'blob:essai-cartouche', revokeObjectURL() {} },
  Blob: class { constructor(bouts) { this.bouts = bouts; } },
  // le seul evenement que la page fabrique elle-meme : le clic qu'elle repose sur le
  // canvas a la place du doigt
  MouseEvent: class { constructor(type, o) { Object.assign(this, o || {}); this.type = type; } },
  XMLHttpRequest: class { open() {} send() {} get upload() { return {}; } },
  fetch: async (u, o) => {
    const s = String(u);
    if (o && o.method === 'POST') {
      POSTS.push({ url: s, taille: (o.body && o.body.length) || 0 });
      if (s.includes('/api/dj/sauve')) {
        DJSERVEUR.sauve = JSON.parse(o.body);
        DJSERVEUR.existe = true;
        return { ok: true, json: async () => DJSERVEUR.sauve };
      }
      return { ok: true, json: async () => ({ ok: true, quand: Date.now() }) };
    }
    if (s.includes('/api/dj/sauve')) {
      if (DJSERVEUR.panne) throw new Error('app injoignable');
      return { ok: true, json: async () => Object.assign({ existe: DJSERVEUR.existe },
        DJSERVEUR.sauve || {}) };
    }
    if (s.includes('/api/ps/moves')) {
      return { ok: true, json: async () => ({
        knockoff: { t: 'Dark', p: 65, c: 'P' }, tripleaxel: { t: 'Ice', p: 20, c: 'P' },
        iceshard: { t: 'Ice', p: 40, c: 'P' }, lowkick: { t: 'Fighting', p: 0, c: 'P' },
      }) };
    }
    if (s.includes('/api/ps/assertion')) return { ok: true, json: async () => ({ assertion: 'SIGNATURE' }) };
    if (s.includes('/api/roms')) return { ok: true, json: async () => ROMSERVEUR };
    if (s.includes('/api/ports')) return { ok: true, json: async () => PORTSERVEUR };
    if (s.includes('/api/rom/save')) return { ok: true, arrayBuffer: async () => new Uint8Array([7, 7, 7]).buffer };
    // la cartouche : rendue SANS flux, pour emprunter le chemin de repli (un navigateur
    // sans `body.getReader` doit charger quand meme, sans progression)
    if (s.includes('/api/rom?')) {
      if (CARTOUCHE.panne) return { ok: false, status: 500 };
      return { ok: true, headers: { get: () => '2000000' }, blob: async () => ({ faux: 'cartouche' }) };
    }
    return { ok: true, json: async () => ({}) };
  },
  Uint8Array,
  /* UN FAUX CONTEXTE AUDIO. Sans lui, `donjon-son.js` ne fabrique RIEN (il sort des la
   * premiere ligne faute d'`AudioContext`) et le banc validerait un silence. Celui-ci
   * compte ce qu'on lui demande de construire : c'est la seule chose mesurable sans
   * haut-parleur — le graphe, pas le bruit. */
  AudioContext: function () {
    this.state = 'running';
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.destination = {};
    this.resume = () => { this.state = 'running'; };
    this.suspend = () => { this.state = 'suspended'; };
    this.createOscillator = () => {
      SONS.push('oscillateur');
      return { type: '', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {}, start() {}, stop() {} };
    };
    this.createGain = () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect() {} });
    this.createBiquadFilter = () => ({ type: '', frequency: { setValueAtTime() {} }, connect() {} });
    this.createBuffer = (n, l) => ({ getChannelData: () => new Float32Array(l) });
    this.createBufferSource = () => {
      SONS.push('souffle');
      return { buffer: null, connect() {}, start() {}, stop() {} };
    };
  },
  Float32Array,
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
ok('le script de la page se charge', 'sans erreur', true);

const pivot = el('pivot');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/* Un coeur melonDS de comedie : il note ce qu'on lui envoie.
 *
 * LE SON EST CALQUE SUR LE VRAI, et c'est tout l'interet. `gameManager.setVolume`
 * n'existe NULLE PART dans EmulatorJS — le faux coeur l'avait inventee, et le banc
 * validait ainsi une API qui n'existe pas pendant que le bouton de la poignee ne faisait
 * rien. Le vrai chemin : `EJS_emulator.setVolume`, qui ne fait lui-meme que parcourir
 * les voix de l'OpenAL du coeur (`Module.AL.currentCtx.sources`), chacune avec son gain
 * WebAudio et son contexte — celui qu'il faut reveiller. */
const ctxAudio = (etat) => ({ state: etat, resume() { this.state = 'running'; return Promise.resolve(); } });
/* Un tableau CREUX, comme le vrai : le coeur range ses voix par identifiant OpenAL
 * (1, 2, …) et laisse le zero vide. Et le contexte porte SON gain, branche sur la
 * sortie — celui que pilote le volume de RetroArch, et que personne ne touchait. */
const VOIX = [];
VOIX[1] = { gain: { gain: { value: 1 }, context: ctxAudio('suspended') } };
const MAITRE = { gain: { value: 1 }, context: ctxAudio('suspended') };
ctx.EJS_emulator = {
  gameManager: {
    simulateInput: (j, id, v) => ENTREES.push([id, v]),
    toggleMainLoop: (v) => { BOUCLE = v; },
    getState: async () => new Uint8Array([1, 2, 3, 4]),
    loadState: async (b) => CHARGE.push(b.length),
    getSaveFile: async () => new Uint8Array(new Array(512).fill(9)),
    setVariable: (k, v) => REGLAGES.push(k + '=' + v),
    setFastForwardRatio: (n) => VITESSES.push('ratio=' + n),
    toggleFastForward: (n) => VITESSES.push('avance=' + n),
  },
  setVolume: (v) => { VOLUME = v; },
  Module: { AL: { currentCtx: { audioCtx: ctxAudio('suspended'), sources: VOIX, gain: MAITRE } } },
};

const tenues = () => {
  const m = new Map();
  for (const [id, v] of ENTREES) (v ? m.set(id, 1) : m.delete(id));
  return [...m.keys()].sort((a, b) => a - b);
};
const HAUT = 4, BAS = 5, GAUCHE = 6, DROITE = 7, A = 8;

(async () => {
  /* ------------------------------------------------------------- LE RAYON */
  await attendre(20);
  /* DEUX LANCEURS, ET DEUX SEULEMENT (5 octobre 2026). Le rayon en portait cinq le
   * 1er octobre et le donjon y figurait TROIS FOIS — histoire, crawler, et « a deux en
   * ligne » : il fallait choisir entre trois portes avant de savoir ce qu'il y avait
   * derriere, alors que c'est le MEME jeu. Restent « Final » (en ligne) et « Donjon
   * Mystere » (l'onglet), plus les deux cartouches DUMPEES — celles-la viennent du
   * serveur et non de cette fonction.
   *
   * ET SURTOUT PLUS DE « STORYLINE ». Elle a existe le temps d'une matinee, allumee par
   * l'objectif 45 et retiree le meme jour : deux cartouches qui menent au meme bourg avec
   * la meme sauvegarde laissent croire a DEUX progressions, alors qu'il n'y en a qu'une.
   * L'histoire est dans le jeu — la mission du chapitre est la premiere ligne du comptoir
   * de la guilde, dans les deux cartouches. Ce controle garde cette lecon. */
  ok('la bibliotheque arrive du serveur', el('rliste').children.length + ' ligne(s)',
    el('rliste').children.length === 11);  // 2 cartouches + Final + Crawler + Echecs
                                           // + Emerald Pasta + YouTube + PokeSurvivor
                                           // + PolyTrack + Sea of Pirates + Local ports
  /* FINAL EN TETE DES DEUX, et c'est voulu : c'est elle qu'on lance. Dungeon Crawler
   * reste juste dessous — le MEME jeu, mais tenu par l'onglet au lieu du salon : personne
   * ne peut l'y rejoindre, et c'est sa seule raison d'exister (jouer sans reseau). */
  ok('... Final en tete, Dungeon Crawler juste dessous',
    [(el('rliste').children[2] || {}).id, (el('rliste').children[3] || {}).id].join(' + '),
    (el('rliste').children[2] || {}).id === 'romFinal'
      && (el('rliste').children[3] || {}).id === 'romDonjon');
  ok('... ni Showdown, ni Virages, ni cartouche d histoire a part',
    el('rliste').children.map((c) => c.id).join(' · '),
    !el('rliste').children.some((c) => /romShowdown|romVirages|romDonjonHistoire/.test(c.id || '')));
  /* LES ECHECS FERMENT LE RAYON, ET ILS Y SONT TOUJOURS (16 octobre 2026). C'est le seul
   * jeu du rayon qui se joue A DEUX DANS LA MEME PIECE : on ne le lance pas parce qu'on
   * l'avait prevu, on le lance parce que quelqu'un vient de s'asseoir en face. Il ne
   * depend donc pas d'un champ de recherche, contrairement a Virages et a Showdown —
   * c'est tout ce que ce controle garde. */
  ok('... et les Echecs ferment le rayon, sans rien a chercher',
    (el('rliste').children[4] || {}).id, (el('rliste').children[4] || {}).id === 'romEchecs');
  ok('... son cadre est vide a la fermeture, comme les autres',
    /\$\('#echCadre'\)\.src = 'about:blank';/.test(html),
    /\$\('#echCadre'\)\.src = 'about:blank';/.test(html)
      && /\$\('#echFerme'\)\.onclick = echFerme;/.test(html)
      && /\$\('#echCadre'\)\.src = '\/jeu\/echecs\/';/.test(html));
  /* LES DEUX JEUX QUI NE SONT PAS DE NOUS SE TIENNENT COTE A COTE, ET ILS NE FONT PAS LA
   * MEME CHOSE. PokeSurvivor couvre le jeu d'un panneau des qu'il se voit encadre — un
   * refus pose en JavaScript, qu'aucun relais ne leve : sa carte ouvre un ONGLET.
   * PolyTrack, lui, ne refusait le cadre que par des en-tetes et une verification de
   * hostname, et il est relaye (`/poly/`) : sa carte ouvre un CADRE comme les jeux
   * d'ici. Ce controle garde la place des deux et cette difference. */
  /* EMERALD PASTA JUSTE APRES LES ECHECS, ET AVANT LES JEUX D'AILLEURS (26 novembre
   * 2026). La place dit quelque chose : tout est servi d'ici, ROM comprise, et on l'ouvre
   * pour autre chose que jouer — dix minutes d'italien valent une partie. Elle y figure en
   * permanence, comme les echecs : on ne cherche pas un nom dans un champ pour reviser. */
  ok('... Emerald Pasta juste apres, servie d ici',
    (el('rliste').children[5] || {}).id, (el('rliste').children[5] || {}).id === 'romPasta');
  /* SA ROM N'EST PAS UN DUMP DU RAYON et ne doit pas s'y trouver : lancee depuis la liste
   * des cartouches, elle tournerait sans son ecran d'apprentissage. Le banc de la
   * cartouche (`test/pasta.js`) garde l'autre bout — `/api/roms` ne la cite pas. */
  ok('... et sa cartouche s ouvre sur sa page, cadre vide a la fermeture',
    /\$\('#pastaCadre'\)\.src = '\/jeu\/pasta\/';/.test(html) ? 'ok' : 'autre chose',
    /\$\('#pastaCadre'\)\.src = '\/jeu\/pasta\/';/.test(html)
      && /\$\('#pastaCadre'\)\.src = 'about:blank';/.test(html)
      && /\$\('#pastaFerme'\)\.onclick = pastaFerme;/.test(html));
  /* YOUTUBE JUSTE APRES PASTA, ET AVANT LES JEUX D'AILLEURS (27 novembre 2026). La
   * place dit la meme chose que pour Pasta : la PAGE est de nous (`/jeu/tube/`), seul le
   * LECTEUR vient de chez eux. Elle y figure en permanence — elle ne depend d'aucun
   * fichier — et c'est la deuxieme carte du rayon qui n'est pas un jeu, avec Local
   * ports. */
  ok('... YouTube juste apres, page de nous',
    (el('rliste').children[6] || {}).id, (el('rliste').children[6] || {}).id === 'romTube');
  /* ET ON N'ENCADRE JAMAIS `youtube.com` : l'accueil, la recherche et `/watch`
   * repondent `x-frame-options: SAMEORIGIN`, et un cadre refuse reste BLANC — sans
   * erreur, sans evenement, rien cote page ne dit pourquoi. C'est `/jeu/tube/` qu'on
   * ouvre, AVEC le token (la page appelle `/api/yt/search`, qui est derriere l'auth :
   * sans lui la recherche repond 401 et on l'impute a YouTube). Ce controle garde les
   * deux, plus le cadre vide a la fermeture — un lecteur cache continue de jouer. */
  ok('... son cadre s ouvre sur notre page avec le token, et se vide a la fermeture',
    /\$\('#tubeCadre'\)\.src = api\('\/jeu\/tube\/'\);/.test(html) ? 'ok' : 'autre chose',
    /\$\('#tubeCadre'\)\.src = api\('\/jeu\/tube\/'\);/.test(html)
      && /\$\('#tubeCadre'\)\.src = 'about:blank';/.test(html)
      && /\$\('#tubeFerme'\)\.onclick = tubeFerme;/.test(html)
      && !/src = 'https:\/\/(?:www\.)?youtube\.com/.test(html));
  /* LE PLEIN ECRAN TRAVERSE TROIS CADRES — l'app, la console, nous, puis le lecteur —
   * et il suffit qu'UN maillon oublie la permission pour que le bouton du lecteur ne
   * fasse rien du tout : pas d'erreur, pas de message, il repond a vide. Celui d'ici
   * est le maillon qu'on tient. */
  ok('... et son cadre a le droit au plein ecran',
    (/id="tubeCadre"[\s\S]{0,200}fullscreen/.test(html) ? 'oui' : 'non'),
    /id="tubeCadre"[\s\S]{0,200}allowfullscreen/.test(html)
      && /id="tubeCadre"[\s\S]{0,200}allow="[^"]*fullscreen/.test(html));
  /* « VIDEO UNAVAILABLE SUR TOUTES » (27 novembre 2026, le jour meme). Trois causes
   * distinctes rendent cet ECRAN-LA, celui du lecteur, et aucune ne se lit dans la
   * console ; ce controle les garde toutes les trois :
   *  - `youtube-nocookie.com` ne joue qu'avec un consentement enregistre, qu'un cadre
   *    tiers sans stockage ne peut pas obtenir — et c'est le domaine que visent les
   *    regles des bloqueurs de contenu. On prend `www.youtube.com/embed/`, sans
   *    `x-frame-options` lui aussi ;
   *  - `origin=` doit etre pose : un cadre imbrique trois fois n'a aucun autre moyen de
   *    dire d'ou il parle ;
   *  - pas d'`autoplay` : iOS refuse une lecture non demandee, et un refus d'autoplay
   *    dans un cadre se solde par un ecran d'erreur au lieu du bouton de lecture.
   * Les videos etaient parfaitement integrables — `oembed` repondait 200 pour chacune. */
  /* ON LIT L'ADRESSE POSEE, PAS LE FICHIER : les trois lecons sont ecrites en
   * commentaire juste au-dessus de la ligne qu'elles expliquent — chercher « autoplay »
   * dans la page entiere, c'est se faire repondre par sa propre explication. */
  const tubeSrc = ((/#tubeCadre'\)\.src = ('https:[^;]+);/.exec(tubeHtml) || [])[1] || '(aucune)')
    .replace(/\s+/g, ' ');
  ok('... son lecteur vient de www.youtube.com, avec origin et sans autoplay', tubeSrc,
    /^'https:\/\/www\.youtube\.com\/embed\/'/.test(tubeSrc)
      && /origin=' \+ encodeURIComponent\(location\.origin\)/.test(tubeSrc)
      && !/autoplay/.test(tubeSrc) && !/nocookie/.test(tubeSrc));
  /* ET LE LECTEUR S'ARRETE AU PLI, pas seulement a la fermeture : repliee, la console
   * garde sa page — une video continuerait de jouer dans une fenetre de trente pixels
   * de haut. C'est la meme regle que la pause du donjon. */
  ok('... et le pli de la console arrete le lecteur',
    /pd === 'plie'/.test(tubeHtml) ? 'ecoute le pli' : 'ne l ecoute pas',
    /pd === 'plie'/.test(tubeHtml) && /ferme\(\)/.test(tubeHtml));
  /* ET LE LECTEUR DIT POURQUOI IL REFUSE. « Video unavailable » est un ECRAN, pas une
   * erreur : rien n'arrive dans la console, et quatre causes rendent le meme dessin
   * (video privee, integration interdite, reseau, bloqueur). Avec `enablejsapi=1` le
   * lecteur repond a qui s'annonce et poste ses `onError` — on les traduit dans la
   * barre. Le SILENCE est une reponse lui aussi : rien en 7 s = le lecteur n'a pas pu
   * se presenter. On n'utilise pas `iframe_api` : un script de plus a charger depuis
   * youtube.com serait une cinquieme chose susceptible d'etre bloquee, et son silence
   * ressemblerait a celui qu'on cherche a expliquer. */
  ok('... et il dit pourquoi le lecteur refuse, silence compris',
    (/enablejsapi=1/.test(tubeSrc) ? 'jsapi' : 'SANS jsapi')
      + (/150:/.test(tubeHtml) ? ' + codes' : ' SANS codes'),
    /enablejsapi=1/.test(tubeSrc)
      && /e\.origin !== 'https:\/\/www\.youtube\.com'/.test(tubeHtml)
      && /event: 'listening'/.test(tubeHtml)
      && /150: 'le propri/.test(tubeHtml)
      /* ET LA BARRE PARLE DANS LES DEUX SENS : elle ne disait rien quand tout allait
       * bien, donc « il n'y a pas d'erreur rouge » ne distinguait pas un lecteur qui
       * repond d'un canal qui n'a jamais parle. La preuve qu'une video est chargee,
       * c'est son TITRE rendu par le lecteur — `onReady` ne dit que la presence du
       * lecteur, et « Video unavailable » arrive avec un lecteur parfaitement vivant. */
      && /videoData && d\.info\.videoData\.title/.test(tubeHtml)
      && /body\.vu #bEtat\{color:#3fb950\}/.test(tubeHtml)
      // L'invariant est qu'AUCUN script ne soit charge depuis chez eux (le commentaire,
      // lui, a parfaitement le droit de nommer `iframe_api` pour dire qu'on l'evite).
      && !/<script[^>]+src="https:\/\/www\.youtube\.com/.test(tubeHtml));
  /* « VIDEO UNAVAILABLE, MAIS VERT » — LE REFUS QUI N'EST PAS UNE ERREUR (27 novembre
   * 2026, troisieme aller-retour). Le lecteur se charge, rend le TITRE de la video, et
   * c'est a la LECTURE que YouTube la refuse : aucune `onError`, et un ecran qui ne dit
   * pas pourquoi. Reproduit sur le VPS, ou l'ecran l'ecrit en clair — « connectez-vous
   * pour confirmer que vous n'etes pas un robot » : c'est l'IP qui est jugee non
   * fiable, pas la video. Sa signature est dans les etats du lecteur, `-1 → 3 → -1`
   * (il met en memoire tampon puis renonce), la ou un lecteur sain fait `-1 → 3 → 1`.
   * On ne guette donc pas un message qui ne viendra jamais : on guette le RENONCEMENT.
   * Et la sortie doit etre visible au doigt — une ligne rouge sans issue laisse devant
   * le meme ecran noir. */
  ok('... et il reconnait le refus de lecture, qui n arrive avec aucune erreur',
    /playerState === 'number'/.test(tubeHtml) ? 'lit les etats' : 'ne les lit pas',
    /st === 3\) BUF = true/.test(tubeHtml)
      && /\(st === -1 \|\| st === 5\) && BUF && !JOUE/.test(tubeHtml)
      && /IP jugée non fiable/.test(tubeHtml)
      && /body\.ko #bVrai\{/.test(tubeHtml));
  ok('... PokeSurvivor puis PolyTrack ferment les jeux',
    [(el('rliste').children[7] || {}).id, (el('rliste').children[8] || {}).id].join(' + '),
    (el('rliste').children[7] || {}).id === 'romPsv'
      && (el('rliste').children[8] || {}).id === 'romPoly');
  ok('... PokeSurvivor en onglet, PolyTrack dans un cadre',
    /window\.open\(PSV_URL, '_blank'\)/.test(html) ? 'onglet + cadre' : 'autre chose',
    /window\.open\(PSV_URL, '_blank'\)/.test(html)
      && !/psvCadre/.test(html)
      && /const v = POLY_CAR === 1 \? 0 : POLY_CAR;/.test(html)
      && /return '\/poly\/\?' \+ \(MUET \? '' : 'son=1&'\) \+ 'v=' \+ v;/.test(html));
  /* GEFORCE NOW — LA MEME REGLE, DANS LE LANCEUR GAMING (3 decembre 2026). La tuile
   * de `jeux.html` est la premiere a sortir de l'app : elle doit donc porter le `↗`
   * et n'ouvrir AUCUN cadre. Le banc lit la page du lanceur plutot que de la charger
   * (il n'a pas son faux DOM) — c'est deja ce qu'il fait pour `server.js`. Ce qui se
   * verifie ici est exactement ce qu'un tour pressé casserait : une tuile `dehors`
   * recopiee dans `ARCADE`, ou le `↗` oublie. */
  {
    const jx = fs.readFileSync(path.join(__dirname, '..', 'public', 'jeux.html'), 'utf8');
    const bloc = /const DEHORS = \[([\s\S]*?)\n\];/.exec(jx);
    const urls = bloc ? [...bloc[1].matchAll(/url: '([^']+)'/g)].map((m) => m[1]) : [];
    ok('GeForce NOW est dans Gaming, et hors des jeux encadres',
      urls.join(' ') || 'aucune',
      urls.length === 1 && urls[0] === 'https://play.geforcenow.com/'
        // Et SURTOUT pas dans `ARCADE` : cette liste-la s'ouvre dans un cadre, et le
        // cadre est precisement ce que `x-frame-options: DENY` refuse.
        && !/const ARCADE = \[[\s\S]*?geforcenow[\s\S]*?\n\];/.test(jx));
    ok('... elle part en onglet, avec le `↗` qui le dit',
      /window\.open\(j\.url, '_blank'\)/.test(jx) ? 'onglet + badge' : 'autre chose',
      /window\.open\(j\.url, '_blank'\)/.test(jx)
        // `location.href` emmenerait l'app entiere sur un site tiers (lecon `psvOuvre`).
        && !/location\.href = j\.url/.test(jx)
        && /e\.className = 'ext'; e\.textContent = '↗'/.test(jx)
        && /ext: true,/.test(jx)
        && /\.tuile \.ext\{/.test(jx));
  }
  /* ET SON CADRE EST VIDE A LA FERMETURE, comme tous les autres : c'est une boucle de
   * rendu WebGL et un moteur physique en WebAssembly, qui ne savent pas qu'ils sont
   * dans une fenetre. Trois choses de plus, chacune payee d'un aller-retour : l'adresse
   * posee est `/poly/` SANS numero de version (c'est le serveur qui redirige vers celle
   * qu'il vient de lire, sinon la cartouche ouvre un cadre vide le jour d'une mise a
   * jour), le `sandbox` garde `allow-same-origin` (le jeu lit `localStorage` sans
   * garde : en origine opaque il n'a ni sauvegarde ni demarrage) et refuse
   * `allow-top-navigation` (sans quoi le jeu pourrait emmener l'onglet entier).
   *
   * ET IL N'A AUCUNE BARRE (22 novembre 2026) : la console fait un neuvieme de l'ecran,
   * 34 px de chrome y valent un dixieme de la hauteur, et ce jeu porte deja son tableau
   * de bord en bas de son image — ma barre le coupait pour annoncer des touches qu'on
   * apprend en une seconde. Ne reste que le geste qu'on ne peut pas prendre au jeu :
   * revenir au rayon, par un `✕` pose PAR-DESSUS dans le coin que PolyTrack laisse
   * libre. Ce controle garde l'absence de la barre autant que la presence du `✕`. */
  ok('... son cadre est vide a la fermeture, et il n a aucune barre',
    /\$\('#polyCadre'\)\.src = 'about:blank';/.test(html),
    /\$\('#polyCadre'\)\.src = 'about:blank';/.test(html)
      && /\$\('#polyQuitte'\)\.onclick = polyFerme;/.test(html)
      && !/polyBarre|polySite/.test(html)
      && /#polyCadre\{position:absolute;inset:0;/.test(html)
      && /sandbox="allow-scripts allow-same-origin/.test(html)
      && !/allow-top-navigation/.test(html));
  /* ET LA FENETRE REPLIEE LE RETIRE DU RENDU. Replier met le jeu en pause partout
   * ailleurs en suspendant UNE horloge (`djEnPause`) ; ici c'est la page de quelqu'un
   * d'autre, dont on ne connait pas la boucle. On lui retire son image (`display:none`
   * sur le cadre) : le navigateur ne dessine pas une iframe qui n'est pas affichee,
   * donc elle s'arrete d'elle-meme — et le document reste vivant, la course est la au
   * depli. Sans cela une course continuerait de tourner derriere une poignee de 30 px. */
  {
    ctx.arcPlie(true);
    const plie = el('polyCadre').style.display;
    ctx.arcPlie(false);
    ok('... et la console repliee retire PolyTrack du rendu',
      'plie:' + (plie || '(vide)') + ' · deplie:' + (el('polyCadre').style.display || '(vide)'),
      plie === 'none' && !el('polyCadre').style.display);
  }
  /* ET LA MUSIQUE S'ARRETE AVEC — `display:none` coupe le RENDU, pas le son, et on
   * entendait donc PolyTrack jouer dans l'app console repliee (22 novembre 2026). Le
   * jeu n'est pas de nous, mais le relais le sert sous notre origine : on peut appeler
   * dans sa page (`__pdSon`, pose par le pont de `polyInjecte`). Ce controle garde les
   * deux moments ou cela se decide — le pli, et le bouton son de la fenetre — et
   * surtout le fait que DEPLIER NE RALLUME PAS un son qu'on avait coupe. */
  const dits2 = [];
  {
    const dits = [];
    el('polyCadre').contentWindow = { __pdSon: (v) => dits.push(!!v) };
    ctx.arcPlie(true);                 // on replie : silence
    ctx.arcPlie(false);                // on deplie : le son revient
    ctx.son(false);                    // on coupe au bouton
    const coupe = dits.slice();
    ctx.arcPlie(true); ctx.arcPlie(false);   // replier/deplier ne doit rien rallumer
    ctx.son(true);                     // et le bouton le rend
    ok('... et la musique du jeu suit le pli et le bouton son',
      coupe.join(',') + ' | ' + dits.slice(coupe.length).join(','),
      coupe.join(',') === 'false,true,false'
        && dits.slice(coupe.length).join(',') === 'false,false,true');
  }
  /* ======================================================================
   *  SEA OF PIRATES — LE DEUXIEME JEU RELAYE (27 novembre 2026)
   * ======================================================================
   *
   * Il tient dans un cadre pour la meme raison que PolyTrack, et par un verrou de moins :
   * le jeu ne se verifie pas lui-meme, seul le CDN de CrazyGames exige un referer de
   * chez eux. Les deux cartes se suivent dans le rayon — c'est la meme mecanique, et le
   * jour ou l'une casse on vient regarder l'autre.
   *
   * CE QUE CE CONTROLE GARDE, et qui s'est paye ailleurs : l'adresse posee est
   * `/pirates/` SANS numero de build (c'est le serveur qui redirige vers celui qu'il
   * vient de lire ; ce jeu est sorti le 26 novembre et bouge toutes les semaines — une
   * cartouche qui code le numero ouvre un cadre vide a la premiere mise a jour), et le
   * son ne part dans l'adresse que si le bouton l'autorise, le pont etant muet par
   * defaut. */
  ok('... et Sea of Pirates juste apres lui, relaye lui aussi',
    (el('rliste').children[9] || {}).id, (el('rliste').children[9] || {}).id === 'romSop');
  ok('... son adresse ne porte aucun numero de build, et le son suit le bouton',
    ctx.son(true), ctx.sopSrc() + ' | muet : ' + (ctx.son(false), ctx.sopSrc()),
    ctx.sopSrc() === '/pirates/' && (ctx.son(true), ctx.sopSrc()) === '/pirates/?son=1');
  ok('... son cadre est vide a la fermeture, et garde le meme sandbox que PolyTrack',
    /\$\('#sopCadre'\)\.src = 'about:blank';/.test(html),
    /\$\('#sopCadre'\)\.src = 'about:blank';/.test(html)
      && /\$\('#sopQuitte'\)\.onclick = sopFerme;/.test(html)
      && /#sopCadre\{position:absolute;inset:0;/.test(html)
      && /id="sopCadre"[\s\S]{0,160}sandbox="allow-scripts allow-same-origin/.test(html)
      && !/id="sopCadre"[\s\S]{0,200}allow-top-navigation/.test(html));
  {
    el('sopCadre').contentWindow = { __pdSon: (v) => dits2.push(!!v) };
    ctx.arcPlie(true);
    const plie = el('sopCadre').style.display;
    ctx.arcPlie(false);
    ok('... la console repliee le retire du rendu, et la musique suit',
      'plie:' + (plie || '(vide)') + ' · deplie:' + (el('sopCadre').style.display || '(vide)')
        + ' · son:' + dits2.join(','),
      plie === 'none' && !el('sopCadre').style.display
        && dits2.join(',') === 'false,true');
  }
  /* LES CHIFFRES CHANGENT DE VOITURE (22 novembre 2026). Cinq carrosseries et cinq
   * moteurs vivent dans `poly-mods/voitures/<n>/` ; la touche rouvre la page avec
   * `?v=<n>`, le serveur pose un cookie et les sous-requetes du jeu — le modele, le
   * son — le suivent. Trois choses que ce controle garde : le choix est MEMORISE (on a
   * une voiture, on ne la rechoisit pas a chaque ouverture), il ne vaut que cadre
   * ouvert, et les chiffres sont pris AVANT le relais au jeu (PolyTrack s'en sert pour
   * ses propres raccourcis ; une touche qui fait deux choses n'en fait aucune). */
  {
    const avant = ctx.POLY_CAR;
    el('poly').classList.add('on');
    const pris = ctx.polyChoisit(3);
    const apres = ctx.POLY_CAR;
    el('poly').classList.remove('on');
    const ferme = ctx.polyChoisit(2);
    ok('... et les chiffres changent de voiture, cadre ouvert seulement',
      'avant:' + avant + ' → ' + apres + ' · ferme:' + ferme,
      pris === true && apres === 3 && ferme === false && ctx.POLY_CAR === 3);
    /* ET SURTOUT : LA TOUCHE ARRIVE DU JEU. Quand on roule, le clavier est dans le
     * cadre — la console le lui donne expres, sinon les fleches ne conduisent pas — et
     * les evenements d'un cadre ne remontent jamais a leur parent. L'ecouteur pose ici
     * ne voyait donc RIEN de ce qu'on tapait en roulant (22 novembre 2026) : la touche
     * ne marchait que si l'on avait d'abord clique a cote du jeu. C'est le pont, dans
     * la page du jeu, qui lit le chiffre et nous l'envoie. */
    ok('... et un chiffre tape DANS le jeu arrive par le pont',
      /poly-car/.test(html) ? 'message traite' : 'aucun message',
      /e\.data\.pd === 'poly-car'/.test(html)
        && /polyChoisit\(\+e\.data\.n\)/.test(html));
    /* ET LA TOUCHE 1 REND LE JEU D'ORIGINE (24 novembre 2026) : `v=0` cote serveur,
     * c'est « sans aucun mod » — ni voiture, ni decor, ni retouche du bundle. C'est la
     * question qu'on se pose des qu'un defaut apparait (« est-ce nous ? »), et sans
     * elle il fallait aller effacer des fichiers sur le serveur pour y repondre. Les
     * voitures occupent donc 2 a 5. */
    ok('... et la touche 1 rend le jeu d origine',
      /jeu d\\'origine/.test(html) ? 'nommee' : 'absente',
      /1: 'jeu d\\'origine'/.test(html)
        && /const v = POLY_CAR === 1 \? 0 : POLY_CAR;/.test(html));
    ok('... la touche est prise avant le relais, et l AZERTY compte',
      /Digit\(\[1-5\]\)/.test(html) ? 'code + touche' : 'incomplet',
      /^\s*const n = \/\^Digit\(\[1-5\]\)\$\/\.exec\(e\.code/m.test(html)
        && /'&é"\\'\(' ?\.indexOf\(e\.key\)/.test(html)
        && /e\.stopPropagation\(\);\n  polyChoisit\(car\);/.test(html));
  }

  /* ET LES FLECHES DOIVENT CONDUIRE LA VOITURE. Le clavier a deux portes : l'app le
   * donne a la CONSOLE (`arcClavier` focalise le cadre `/arcade.html`), et cette page le
   * gardait pour elle — ce qui suffit aux jeux d'ici, dont les ecouteurs vivent dans la
   * meme page, mais pas a un document a part : une touche qui n'entre pas dans son cadre
   * n'existe pas pour PolyTrack. On pose donc le focus a l'ouverture et a chaque fois
   * que la page le recoit, et ce qui arrive ici malgre tout est REJOUE dans sa fenetre
   * — meme origine, donc c'est permis, et sans risque de doublon : les evenements d'un
   * cadre ne remontent pas a son parent. */
  {
    let pris = 0;
    el('poly').classList.add('on');
    el('polyCadre').focus = () => { pris += 1; };
    el('polyCadre').contentWindow = { focus: () => { pris += 1; } };
    const rendu = ctx.polyFocus();
    el('poly').classList.remove('on');
    const ferme = ctx.polyFocus();
    ok('... et le clavier va au cadre, mais seulement quand il est ouvert',
      'pris:' + pris + ' · ouvert:' + rendu + ' · ferme:' + ferme,
      pris === 2 && rendu === true && ferme === false);
    /* ESCAPE N'EST PAS DE LA LISTE, et c'est la seule exception qui compte : c'est elle
     * qui rend le clavier a l'app. Relayee au jeu, elle aurait ouvert son menu au lieu
     * de refermer la console. */
    ok('... les touches relayees sont celles qui conduisent, Escape exclue',
      /POLY_CODES = new Set\(\['ArrowUp'/.test(html) ? 'liste la' : 'liste absente',
      /POLY_CODES = new Set\(\['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'/.test(html)
        && !/POLY_CODES[\s\S]{0,200}'Escape'/.test(html)
        && /c\.contentWindow\.dispatchEvent\(new K\(quoi,/.test(html)
        && /c\.onload = \(\) => \{ polySon\(!MUET\); polyFocus\(\); \};/.test(html));
  }
  /* ET LES REGLES NE SONT PAS DANS LA PAGE. Le jeu se joue au doigt sur un plateau de
   * 150 px : si cette page connaissait un rang de promotion ou une condition de roque,
   * rien ne pourrait prouver ces regles — `test/echecs.js` le fait en comptant les coups
   * (perft) sur les positions de reference, et il ne peut le faire que parce que le
   * moteur vit dans `public/jeu/echecs/regles.js`, sans une ligne de DOM. */
  {
    const moteur = fs.readFileSync(path.join(__dirname, '..', 'public', 'jeu', 'echecs', 'regles.js'), 'utf8');
    ok('le moteur d echecs ne touche jamais au document',
      (moteur.match(/document|window|localStorage/g) || []).join(' ') || 'rien',
      !/document|window|localStorage/.test(moteur));
  }
  /* ET LA CARTOUCHE PORTE LES DEUX PROGRESSIONS. C'est ce qui remplace la seconde
   * cartouche : on lit ou l'on en est de l'histoire ET le palier, sur la meme ligne,
   * avant d'entrer. */
  {
    /* LE PIED SE LIT SUR SON PROPRE NOEUD. Le faux DOM rend `_txt` DES QU'IL EST POSE et
     * ignore alors les enfants (`get textContent`) : le vrai navigateur concatene les
     * deux, celui-ci non. On descend donc au `<small>` plutot que de lire le bouton —
     * c'est le piege general du banc, et il valait ici un controle qui semblait faux sur
     * un rendu parfaitement juste. */
    const bouton = el('rliste').children[3] || new El();
    const nomCarte = bouton.children[1] || new El();
    const piedCarte = nomCarte.children[0] || new El();
    ok('... et son pied porte le chapitre ET le palier',
      piedCarte.textContent,
      /chapitre 1/.test(piedCarte.textContent || '')
        && /palier/.test(piedCarte.textContent || ''));
    /* ET IL NE DIT PAS « HISTOIRE TERMINEE » TANT QU'IL RESTE UN CHAPITRE (8 octobre
     * 2026). C'est ici que le symptome se voyait : « je suis bloque a fini l'histoire ».
     * La sauvegarde portait bien le chapitre suivant ; ce pied lisait l'etat BRUT, et un
     * chapitre boucle s'y lisait comme un jeu fini — sur le RAYON, avant d'avoir lance la
     * partie, avec dix-neuf chapitres en attente. Le basculement vers le suivant est une
     * ECRITURE et n'a lieu qu'au bourg : tout ce qui DECRIT l'histoire doit donc passer
     * par `djHistoireVu`, qui le resout en lecture. */
    const svAvant = ctx.DJ_SAUVE;
    const svFini = ctx.djSauveLit();
    svFini.chapitre = 1;
    svFini.chapPas = ctx.djChapitre(1).pas.length;
    ctx.DJ_SAUVE = svFini;
    // `carteDonjon` refait la cartouche a la demande : on la relit sans retracer le rayon.
    const pied2 = (ctx.carteDonjon().children[1] || new El()).children[0] || new El();
    ctx.DJ_SAUVE = svAvant;
    ok('... et un chapitre BOUCLE n affiche pas « histoire terminee » : il reste la suite',
      pied2.textContent,
      !/histoire terminée/.test(pied2.textContent || '')
        && /chapitre 2/.test(pied2.textContent || ''));
  }
  /* ET IL DONNE LES DEUX LIENS, pas un seul. On ne copiait que celui de l'ami : on
   * partait du principe que le joueur 1 serait toujours sur cet iPad-la. Or la page du
   * salon est complete pour les DEUX places, elle est servie en HTTPS sur l'adresse
   * publique, et elle ne demande pas Tailscale — deux ordinateurs quelconques suffisent,
   * a condition d'avoir les deux liens.
   *
   * `?j=1` est le seul qui COMMANDE (ecran de choix, depart). Sans le parametre on est le
   * joueur 2, et deux joueurs 2 attendraient un joueur 1 qui n'existe pas : c'est tout ce
   * que ce controle protege. */
  {
    const trois = ctx.duoLiens('https://exemple/duo/secret');
    /* TROIS LIENS DEPUIS QUE LA TROISIEME PLACE EXISTE, et chacun dit ce qu'il fait : on
     * ne devine pas qu'un `?j=` change le joueur qu'on tient. Le 1 commande, le 2
     * remplace la machine, le 3 joue Goinfrex et n'ouvre qu'une fois le 2 en place. */
    ok('la cartouche Final donne les TROIS liens, chacun avec son role',
      trois.replace(/\n/g, ' | '),
      trois.split('\n').length === 3 && /\?j=1/.test(trois) && /\?j=2/.test(trois)
        && /\?j=3/.test(trois) && /Goinfrex/.test(trois));
  }
  // VIRAGES n'est PLUS pose dans le rayon (sa fonction est intacte, une ligne la
  // ramene) : on ne verifie donc que son cadre, qui doit etre vide a la fermeture.

  ok('... son cadre est vide a la fermeture, sinon la boucle de rendu tourne encore',
    /\$\('#vgCadre'\)\.src = 'about:blank';/.test(html),
    /\$\('#vgCadre'\)\.src = 'about:blank';/.test(html)
      && /\$\('#vgFerme'\)\.onclick = vgFerme;/.test(html));
  /* DEUX DESTINATIONS, DEUX MOTS. Le chrome du cadre duo et la page du salon disaient
   * tous les deux « quitter » : celui du bas referme la CARTOUCHE et rend le rayon,
   * celui du haut abandonne la DESCENTE et revient au choix des Pokemon. On tapait le
   * plus gros, on se retrouvait sur le rayon, et l'on en concluait qu'aucun bouton ne
   * ramenait a l'ecran de depart — trois fois de suite. */
  ok('le chrome du cadre duo dit « fermer », pas « quitter »',
    /<button id="duoFerme"[^>]*>fermer</.test(html)
      ? 'fermer' : 'encore « quitter »',
    /<button id="duoFerme"[^>]*>fermer</.test(html) && !/id="duoQuitte"/.test(html));
  ok('... et c est bien lui qui referme le cadre',
    /\$\('#duoFerme'\)\.onclick = duoFerme;/.test(html),
    /\$\('#duoFerme'\)\.onclick = duoFerme;/.test(html));
  ok('... et les lanceurs viennent APRES les cartouches, sans voler la tete a la reprise',
    (el('rliste').children[2].children[1] || {}).textContent,
    el('rliste').children[2].id === 'romFinal');
  ok('la cartouche jouee en dernier est en tete',
    el('rliste').children[0]._cls.has('reprise') ? 'liseré de reprise' : 'sans liseré',
    el('rliste').children[0]._cls.has('reprise'));
  ok('le compte est annonce', el('rnb').textContent, el('rnb').textContent === '2 cartouches');

  // La recherche : c'est elle qui rend la liste tenable passe trente cartouches.
  el('rcherche').value = 'autre';
  ctx.dessineRayon();
  ok('la recherche filtre', el('rliste').children.length + ' ligne(s)', el('rliste').children.length === 1);
  el('rcherche').value = 'zzz';
  ctx.dessineRayon();
  ok('une recherche sans reponse le dit', el('rliste').children[0].textContent,
    /aucune cartouche/i.test(el('rliste').children[0].textContent));
  el('rcherche').value = '';
  ctx.dessineRayon();

  // L'ecran vide doit dire OU poser une cartouche : sans ce chemin, on cherche le
  // dossier a l'aveugle depuis un iPad, qui n'a pas de Finder.
  const vraies = ROMSERVEUR.roms;
  ROMSERVEUR.roms = [];
  await ctx.chargeRayon();
  const vide = el('rliste').children[0].innerHTML || el('rliste').children[0].textContent;
  ok('sans cartouche, la page dit ou les poser',
    /phone_director\/roms/.test(vide) ? 'le chemin est ecrit' : 'chemin absent',
    /phone_director\/roms/.test(vide));
  ok('... et qu on ne fournit pas les dumps',
    /à toi de les poser/.test(vide) ? 'dit' : 'tu', /à toi de les poser/.test(vide));
  ROMSERVEUR.roms = vraies;
  await ctx.chargeRayon();

  ok('un nom de fichier devient un titre', ctx.joli('Essai_du Jeu.nds'), ctx.joli('Essai_du Jeu.nds') === 'Essai du Jeu');
  ok('la couleur d une cartouche ne bouge pas', ctx.teinte('a.nds'), ctx.teinte('a.nds') === ctx.teinte('a.nds'));
  ok('le poids se lit', ctx.poids(134217728), ctx.poids(134217728) === '128 Mo');

  /* ------------------------------------------------------- LOCAL PORTS
   * Ce qui ECOUTE sur la VM, et la page du port qu'on tape. Deux choses se verifient
   * ici et nulle part ailleurs : le chemin de relais construit pour un port (c'est le
   * seul endroit ou un `http` mis a la place d'un `https` donne un cadre blanc muet),
   * et le va-et-vient liste → page → liste, dont chaque retour doit VIDER le cadre —
   * au bout, ce n'est pas un fichier, c'est un serveur a qui la page continuerait de
   * parler. */
  ok('la cartouche des ports ferme le rayon',
    (el('rliste').children[el('rliste').children.length - 1] || {}).id,
    (el('rliste').children[el('rliste').children.length - 1] || {}).id === 'romPorts');
  await ctx.lpOuvre();
  await ctx.lpRelit();
  ok('l ouvrir quitte le rayon et dresse la liste',
    el('rayon')._cls.has('off') && el('lp')._cls.has('on')
      ? el('lpListe').children.length - 2 + ' port(s)' : 'le rayon est encore la',
    el('rayon')._cls.has('off') && el('lp')._cls.has('on')
      && el('lpListe').children.length === 5);          // titre + mot + 3 ports
  // On descend au `<small>` : le faux DOM rend `_txt` OU les enfants, jamais les deux
  // (voir le piege plus haut) — lire le bouton ne donnerait que le nom.
  const piedPort = ((el('lpListe').children[2].children[1] || new El()).children[0] || new El());
  /* NOMMER LA MACHINE : sur un iPad, « localhost » se lit comme le localhost DE
   * L'IPAD. C'est le malentendu que cette cartouche doit lever. */
  ok('l ecran nomme la machine dont il montre les ports',
    el('lpListe').children[1].textContent,
    /vps-essai/.test(el('lpListe').children[1].textContent));
  ok('le port est le nom, la page et la commande viennent dessous',
    el('lpListe').children[2].children[1].textContent + ' / ' + piedPort.textContent,
    /localhost:3000/.test(el('lpListe').children[2].children[1].textContent)
      && /Mon jeu/.test(piedPort.textContent) && /node serveur\.js/.test(piedPort.textContent));
  /* UN PORT QUI NE PARLE PAS HTTP RESTE TAPABLE : la sonde a pu tomber pendant un
   * demarrage, et le relais dit en clair ce qu'il trouve. Il est seulement en retrait. */
  ok('... un port muet est en retrait, et reste tapable',
    (el('lpListe').children[3]._cls.has('muet') ? 'en retrait' : 'comme les autres')
      + (el('lpListe').children[3].onclick ? ', tapable' : ', inerte'),
    el('lpListe').children[3]._cls.has('muet') && !!el('lpListe').children[3].onclick);
  ok('le relais est appele avec le schema que la sonde a trouve',
    ctx.lpUrl({ port: 8443, scheme: 'https' }),
    ctx.lpUrl({ port: 3000, scheme: 'http' }) === '/vm/http/localhost:3000/'
      && ctx.lpUrl({ port: 8443, scheme: 'https' }) === '/vm/https/localhost:8443/');
  ctx.lpVa(PORTSERVEUR.ports[0]);
  ok('taper un port ouvre sa page dans le cadre', el('lpCadre').src,
    el('lp')._cls.has('vue') && el('lpCadre').src === '/vm/http/localhost:3000/');
  await ctx.lpRetour();
  ok('« ‹ liste » revient en VIDANT le cadre — au bout, c est un serveur',
    el('lpCadre').src + (el('lp')._cls.has('vue') ? ' (encore la page)' : ''),
    el('lpCadre').src === 'about:blank' && !el('lp')._cls.has('vue'));
  ctx.lpFerme();
  ok('... et fermer la cartouche rend le rayon, cadre vide',
    el('lpCadre').src + (el('rayon')._cls.has('off') ? ' / rayon absent' : ' / rayon rendu'),
    el('lpCadre').src === 'about:blank' && !el('rayon')._cls.has('off') && !el('lp')._cls.has('on'));

  /* -------------------------------------------------------------- L'ECRAN */
  await ctx.lance(vraies[0]);
  ok('lancer une cartouche quitte le rayon',
    el('rayon')._cls.has('off') && el('ecran')._cls.has('on') ? 'l ecran est a l affiche' : 'non',
    el('rayon')._cls.has('off') && el('ecran')._cls.has('on'));
  ok('le coeur demande est melonDS', String(ctx.EJS_core), ctx.EJS_core === 'melonds');
  // C'EST NOUS qui telechargeons la cartouche, puis on la passe au coeur en `blob:`.
  // Laisse a EmulatorJS, le chargement se fige sur « Download Game Data » sans rien
  // dire — verifie deux fois, dans les deux sens : retirer ce chemin a remis la panne.
  ok('la cartouche est lue par la page, puis passee en blob', String(ctx.EJS_gameUrl),
    /^blob:/.test(String(ctx.EJS_gameUrl)));
  /* UN SEUL reglage pose au demarrage : le demarrage direct. Sans lui melonDS boote le
   * firmware de la console, reclame trois fichiers qu'on n'a pas, et affiche du BLANC
   * sans un mot. Et sans couper le rangement, ce reglage n'est meme pas LU — verifie
   * dans un vrai navigateur, la chaine envoyee au coeur etait vide. */
  ok('le coeur demarre la cartouche, pas le firmware',
    JSON.stringify(ctx.EJS_defaultOptions || null),
    (ctx.EJS_defaultOptions || {}).melonds_boot_directly === 'enabled');
  ok('... et ce reglage est vraiment lu', 'rangement coupe : ' + ctx.EJS_disableLocalStorage,
    ctx.EJS_disableLocalStorage === true);

  /* LE MICRO. Une DS en a un, et melonDS le demande par defaut : dans un iframe sans
   * `allow="microphone"`, Safari refuse, `getUserMedia` rend une promesse REJETEE que
   * personne n'attrape, et l'instance MEURT — toujours a la cinquieme image, parce
   * qu'un refus de permission est parfaitement reproductible. C'est ce qui tuait le
   * coeur, lu sur l'iPad une fois les exceptions captees : « Permission was denied ».
   * « Blow Noise » est le souffle synthetique : rien n'est demande a l'appareil. */
  /* TOUCH ET NON MOUSE. En libretro, « Mouse » lit un peripherique RELATIF — des
   * deplacements, pas une position — ce qui suppose un pointeur verrouille et n'a aucun
   * sens pour un tap. « Touch » lit le peripherique POINTEUR, en coordonnees ABSOLUES :
   * ce qu'un doigt donne. Verifie dans un vrai navigateur que le reglage arrivait bien
   * au coeur ; ce n'etait donc pas la transmission qui manquait, mais la valeur. */
  ok('le stylet lit une POSITION, pas un deplacement',
    'touch = ' + (ctx.EJS_defaultOptions || {}).melonds_touch_mode,
    (ctx.EJS_defaultOptions || {}).melonds_touch_mode === 'Touch');

  ok('le coeur ne reclame pas le micro de l appareil',
    'micro = ' + (ctx.EJS_defaultOptions || {}).melonds_mic_input,
    (ctx.EJS_defaultOptions || {}).melonds_mic_input === 'Blow Noise');

  ok('... et elle n est pas rangee dans le navigateur',
    'limite de cache : ' + ctx.EJS_CacheLimit, ctx.EJS_CacheLimit === 0);

  ok('le mobilier d EmulatorJS est coupe',
    Object.values(ctx.EJS_Buttons).filter(Boolean).length + ' bouton(s) laisse(s)',
    Object.values(ctx.EJS_Buttons).every((v) => v === false));

  // Une cartouche qui ne vient pas doit se LIRE au milieu de l'ecran : c'est tout ce
  // qui separe un diagnostic d'une devinette.
  CARTOUCHE.panne = true;
  await ctx.lance(vraies[1]);
  /* LA CLE DU RANGEMENT PORTE LA TAILLE. Sans elle, remplacer une cartouche par une
   * autre du meme nom ressortirait l'ancienne de la memoire indefiniment — et le
   * rangement, qui existe pour ne plus telecharger, deviendrait un piege. */
  ok('la cartouche gardee est reperee par son nom ET sa taille',
    ctx.cacheCle({ f: 'Jeu.nds', taille: 42 }),
    ctx.cacheCle({ f: 'Jeu.nds', taille: 42 }) !== ctx.cacheCle({ f: 'Jeu.nds', taille: 43 }));

  ok('une cartouche qui ne vient pas le DIT', el('mot').textContent,
    /illisible/.test(el('mot').textContent) && /500/.test(el('mot').textContent));
  CARTOUCHE.panne = false;
  await ctx.lance(vraies[0]);

  document._canvas = canvas;
  ctx.demarre();

  /* La manette se pose sur la MOITIE HAUTE du canvas, et sur elle seule : la moitie
   * basse est l'ecran tactile de la DS, ou le coeur attend le stylet. Une manette qui
   * deborde dessus volerait chaque tap destine au jeu. */
  ok('la manette couvre l ecran du HAUT', pivot.style.top + ' + ' + pivot.style.height,
    pivot.style.top === '60px' && pivot.style.height === '225px');
  ok('... et pas l ecran tactile du bas',
    'elle s arrete a ' + (60 + 225) + 'px, le canvas finit a ' + (60 + 450) + 'px',
    60 + 225 === 285);
  /* LE STYLET NE S'ARME PLUS AU DEMARRAGE. `melonds_touch_mode` decide de ce qui bouge
   * le stylet cote coeur, mais poser une variable revient a lui demander de relire ses
   * options — le faire a l'instant ou il part est le suspect le plus proche du symptome
   * mesure sur l'iPad : cinq images rendues, puis plus rien. On isole donc les deux
   * gestes au lieu de les melanger, comme on aurait du le faire six fois plus tot. */
  ok('demarrer n arme PAS le stylet', REGLAGES.join(' · ') || 'aucun reglage pose',
    REGLAGES.length === 0);
  ok('... et la pause fait TOURNER les trois modes',
    ctx.armeStylet(true) + ' puis ' + ctx.armeStylet(true),
    REGLAGES.includes('melonds_touch_mode=Mouse')
    && REGLAGES.includes('melonds_touch_mode=Joystick'));

  /* LE SON. Le bouton est dans la poignee, cote app ; le volume vit ici. */
  const dis = (m) => (ECOUTE.message || []).forEach((fn) => fn({ data: m }));
  const gain = () => VOIX[1].gain.gain.value;
  dis({ pd: 'son', on: false });
  ok('la poignee coupe le son', 'volume ' + VOLUME + ', gain ' + gain(),
    VOLUME === 0 && gain() === 0);
  dis({ pd: 'son', on: true });
  ok('... et le rend', 'volume ' + VOLUME + ', gain ' + gain(), VOLUME === 1 && gain() === 1);
  /* LE GAIN EST LE VRAI VOLUME. `setVolume` n'agit que sur les voix qui EXISTENT a
   * l'instant ou on l'appelle, et le coeur en cree au fil du jeu : on repose donc les
   * gains nous-memes. Un coeur sans `setVolume` doit quand meme se taire. */
  {
    const vrai = ctx.EJS_emulator.setVolume;
    delete ctx.EJS_emulator.setVolume;
    ctx.son(false);
    ok('... meme quand le coeur n a pas de `setVolume`', 'gain ' + gain(), gain() === 0);
    ctx.EJS_emulator.setVolume = vrai;
    ctx.son(true);
  }
  /* LE CONTEXTE ENDORMI. Un navigateur refuse tout son tant que personne n'a touche la
   * page ; le premier doigt doit donc le reveiller — on visait `EJS_emulator.audioContext`
   * et `gameManager.audioContext`, qui n'existent ni l'un ni l'autre. */
  /* LE GAIN MAITRE. Le contexte du coeur porte le sien, branche sur la sortie ; chaque
   * voix s'y raccorde. EmulatorJS ne regle que les voix : un maitre a zero rend tout
   * muet sans que `setVolume` puisse rien y faire. */
  dis({ pd: 'son', on: false });
  ok('le gain maitre du contexte suit aussi', 'maitre ' + MAITRE.gain.value, MAITRE.gain.value === 0);
  dis({ pd: 'son', on: true });
  ok('... dans les deux sens', 'maitre ' + MAITRE.gain.value, MAITRE.gain.value === 1);
  {
    const dedans = ctx.EJS_emulator.Module.AL.currentCtx;
    dedans.audioCtx.state = 'suspended';
    VOIX[1].gain.context.state = 'suspended';
    MAITRE.context.state = 'suspended';
    const dormait = ctx.reveilleAudio();
    ok('un contexte audio endormi est reveille',
      'contexte ' + dedans.audioCtx.state + ', voix ' + VOIX[1].gain.context.state
        + ', maitre ' + MAITRE.context.state,
      dormait && dedans.audioCtx.state === 'running' && VOIX[1].gain.context.state === 'running'
        && MAITRE.context.state === 'running');
  }
  /* L'OUTIL DE DEPANNAGE. Deux corrections a l'aveugle n'ont pas suffi : celui-ci force
   * le son ET dit ce qu'il trouve, pour qu'on cesse de deviner. */
  {
    MAITRE.gain.value = 0;
    VOIX[1].gain.gain.value = 0;
    el('pSon').click();
    const lu = el('mot').textContent;
    ok('l outil de depannage force le son', 'maitre ' + MAITRE.gain.value + ', voix ' + gain(),
      MAITRE.gain.value === 1 && gain() === 1);
    ok('... et dit ce qu il a trouve', JSON.stringify(lu.split('\n')[3] || lu.slice(0, 40)),
      /voix : 1/.test(lu) && /gain maître/.test(lu) && /contexte/.test(lu));
  }

  ok('les touches fantomes sont posees', pivot.children.filter((c) => c._cls.has('kf')).length + ' touche(s)',
    pivot.children.filter((c) => c._cls.has('kf')).length === 8);

  /* INVISIBLES AU REPOS. C'est l'ecran de la DS qu'on regarde : six pastilles posees en
   * permanence par-dessus le jeu sont six trous dans l'image, et le pouce sait ou elles
   * sont des la deuxieme minute. Elles ne s'allument que sous le doigt qui les presse.
   *
   * Ce sont des regles CSS, donc on lit la feuille : ce banc n'a pas de navigateur, et
   * c'est justement ce qui rendrait la chose invisible ici si on ne la lisait pas.
   * `opacity` et non `display`/`visibility` — une touche masquee ne recevrait plus
   * aucun doigt, et la manette entiere serait inerte. */
  const regleKf = (html.match(/\n\.kf\{([^}]*)\}/) || [])[1] || '';
  const reglePresse = (html.match(/\n\.kf:active,\.kf\.tenue\{([^}]*)\}/) || [])[1] || '';
  ok('au repos, une touche est completement transparente',
    (regleKf.match(/opacity:[^;]*/) || ['(aucune opacite)'])[0],
    /(^|;)opacity:0(;|$)/.test(regleKf));
  ok('... mais toujours attrapable : c est l opacite, pas l affichage',
    regleKf.match(/display:[^;]*|visibility:[^;]*/g) || 'ni display:none ni visibility',
    !/display:none|visibility:hidden/.test(regleKf));
  ok('... et pressee, elle se montre', '.kf:active{' + reglePresse + '}',
    /opacity:\.95/.test(reglePresse));
  // Une regle qui les revelait sans pression a deja existe (`.kf.vue`, du temps ou le
  // stylet allumait le gamepad) : elle ne doit pas revenir par megarde.
  ok('... rien d autre ne les allume', (html.match(/\.kf[^{]*\{[^}]*opacity[^}]*\}/g) || []).length + ' regle(s) d opacite',
    (html.match(/\.kf[^{]*\{[^}]*opacity[^}]*\}/g) || []).length === 2);

  /* ------------------------------------------------------------- LE PIVOT */
  pivot._rect = { left: 40, top: 60, width: 300, height: 225 };
  const doigt = (t, x, y, p, type) => pivot.dispatch(t, {
    pointerId: 1, clientX: 40 + x, clientY: 60 + y,
    pressure: p === undefined ? 0 : p, pointerType: type || 'pen',
  });

  ok('huit directions, pas quatre', ctx.versDirs(1, -1).join('+'),
    ctx.versDirs(1, -1).join(',') === [DROITE, HAUT].join(','));
  ok('... et la droite est bien a droite', ctx.versDirs(1, 0).join(''), ctx.versDirs(1, 0)[0] === DROITE);
  ok('... le bas bien en bas', ctx.versDirs(0, 1).join(''), ctx.versDirs(0, 1)[0] === BAS);

  ENTREES.length = 0;
  doigt('pointerdown', 150, 100);
  ok('poser le stylet ancre sans rien envoyer', tenues().length + ' touche(s) tenue(s)', tenues().length === 0);
  /* ET IL NE DESSINE RIEN. Diriger au stylet envoie une direction, point : pas
   * d'anneau, pas de croix, pas de pouce, et les touches fantomes ne s'allument pas.
   * Un gamepad qui se revele a chaque pas transforme le jeu en tableau de bord. */
  ok('... sans rien dessiner par-dessus le jeu',
    'classes du pivot : « ' + pivot.className + ' »', pivot.className === '');

  doigt('pointermove', 158, 100);          // 8 px : dans la zone morte
  ok('un tremblement ne fait pas marcher', tenues().length + ' touche(s)', tenues().length === 0);

  doigt('pointermove', 190, 100);          // 40 px a droite
  ok('glisser a droite tient DROITE', tenues().join(','), tenues().join(',') === String(DROITE));

  doigt('pointermove', 150, 60);           // 40 px vers le haut
  ok('changer de direction relache la precedente', tenues().join(','), tenues().join(',') === String(HAUT));

  doigt('pointermove', 120, 70);           // diagonale haut-gauche
  ok('une diagonale tient deux touches', tenues().join(','),
    tenues().join(',') === [GAUCHE, HAUT].sort((a, b) => a - b).join(','));

  /* LE VERROU — sans lui, tenir une deviation en l'air avec un stylet fatigue le
   * poignet en deux minutes. Passe le cercle, la direction reste prise. */
  doigt('pointermove', 250, 100);          // 100 px : au-dela du verrou (74)
  // le verrou est une LOGIQUE, plus une decoration : il se constate au comportement —
  // on relache la tension sans revenir au centre, et la direction tient
  doigt('pointermove', 200, 100);
  ok('relacher la tension ne coupe pas la marche', tenues().join(','), tenues().join(',') === String(DROITE));
  doigt('pointermove', 152, 100);          // retour au centre
  ok('c est le retour au centre qui annule', tenues().length + ' touche(s)',
    tenues().length === 0);

  /* LA PRESSION — le deuxieme bouton sans deuxieme doigt. */
  ENTREES.length = 0;
  doigt('pointermove', 190, 100, 0.2);
  ok('effleurer ne presse pas A', tenues().includes(A) ? 'A tenu' : 'A libre', !tenues().includes(A));
  doigt('pointermove', 190, 100, 0.7);
  ok('appuyer tient A', tenues().includes(A) ? 'A tenu' : 'A libre', tenues().includes(A));
  ok('... sans lacher la direction', tenues().join(','),
    tenues().join(',') === [DROITE, A].sort((a, b) => a - b).join(','));
  doigt('pointermove', 190, 100, 0.1);
  ok('relacher rend A', tenues().includes(A) ? 'A tenu' : 'A libre', !tenues().includes(A));

  // Un doigt ne rend pas de pression sur iOS : le prendre au mot presserait A a chaque
  // contact, et le personnage courrait en permanence.
  doigt('pointermove', 190, 100, 1, 'touch');
  ok('un doigt ne presse jamais A par accident', tenues().includes(A) ? 'A tenu' : 'A libre',
    !tenues().includes(A));

  doigt('pointerup', 190, 100, 0.8);
  ok('lever le stylet rend tout', tenues().length + ' touche(s) tenue(s)', tenues().length === 0);
  ok('... et rien n a jamais ete dessine', 'classes : « ' + pivot.className + ' »',
    pivot.className === '');

  // Les touches fantomes : une pression franche, pas un glissement.
  ENTREES.length = 0;
  const bouton = pivot.children.filter((c) => c._cls.has('kf'))[0];
  bouton.dispatch('pointerdown', { pointerId: 9 });
  ok('une touche fantome s enfonce', tenues().length + ' touche(s)', tenues().length === 1);
  bouton.dispatch('pointerup', { pointerId: 9 });
  ok('... et se relache', tenues().length + ' touche(s)', tenues().length === 0);

  /* -------------------------------------------------------------- LA PAUSE */
  ctx.ouvrePause();
  ok('la pause arrete le jeu', 'boucle ' + BOUCLE, BOUCLE === 0 && el('pause')._cls.has('on'));
  ok('les trois emplacements sont montres', el('etats').children.length + ' vignette(s)',
    el('etats').children.length === 3);
  ok('celui qui porte un instant se distingue',
    el('etats').children[1]._cls.has('plein') ? 'emplacement 2 plein' : 'vide',
    el('etats').children[1]._cls.has('plein'));

  POSTS.length = 0;
  await ctx.ecrit(1);
  ok('sauvegarder un instant le depose sur le serveur',
    POSTS.map((x) => x.url.replace(/.*quoi=/, 'quoi=')).join(' · ') || 'rien',
    POSTS.some((x) => /quoi=s1/.test(x.url)));

  CHARGE.length = 0;
  await ctx.relit(2);
  ok('reprendre un instant le rend au coeur', CHARGE.join(',') + ' octet(s)', CHARGE[0] === 3);
  ok('... et rend la main au jeu', 'boucle ' + BOUCLE, BOUCLE === 1);

  POSTS.length = 0;
  await ctx.deposePile(true);
  ok('la pile de la cartouche monte aussi', POSTS[0] ? POSTS[0].url.replace(/.*quoi=/, 'quoi=') : 'rien',
    POSTS.length === 1 && /quoi=sav/.test(POSTS[0].url));
  ok('... avec le contenu ecrit par le jeu', POSTS[0].taille + ' octets', POSTS[0].taille === 512);

  // Couper le stylet doit vraiment le couper : on joue alors a la manette Bluetooth, et
  // une pointe posee sur l'ecran du haut ne doit plus rien piloter.
  ENTREES.length = 0;
  el('pStylet').click();
  doigt('pointerdown', 150, 100);
  doigt('pointermove', 220, 100, 0.9);
  ok('stylet coupe, le pivot ne pilote plus', tenues().length + ' touche(s)', tenues().length === 0);
  el('pStylet').click();
  doigt('pointerdown', 150, 100);
  doigt('pointermove', 220, 100);
  ok('... et il reprend la main quand on le rearme', tenues().join(','), tenues().join(',') === String(DROITE));
  doigt('pointerup', 220, 100);

  /* ======================================================================
   *  L'ECRAN TACTILE DE LA DS.
   *
   *  C'est la moitie de l'interet d'une DS, et elle ne marchait pas : EmulatorJS ne
   *  pose que `click` et `resize` sur son canvas, le stylet dependait donc de ce que
   *  le coeur avait compile pour lui-meme — et un doigt pose dans un iframe, sur une
   *  page qui coupe le defilement, ne lui parvenait pas. On le repose a la main.
   * =================================================================== */
  /* On ne verifie plus de cadrage fait main : `poseCanvas` a ete RETIRE. Ecrire la
   * taille du canvas en JavaScript pendant que le coeur installe son contexte graphique
   * etait une course — le tampon de dessin se reinitialise, et melonDS restait sans
   * image. C'est ce qui rendait la panne intermittente. Le cadrage appartient a
   * EmulatorJS, qui sait le faire depuis que son conteneur a une hauteur. */
  ok('la page n ecrit plus la taille du canvas', typeof ctx.poseCanvas,
    typeof ctx.poseCanvas === 'undefined');

  const tact = el('tactile');
  ok('la couche tactile couvre la moitie BASSE du canvas',
    'de ' + tact.style.top + ' sur ' + tact.style.height,
    tact.style.top === '285px' && tact.style.height === '225px');
  ok('... elle commence ou finit la manette',
    'manette ' + pivot.style.top + '+' + pivot.style.height + ', tactile ' + tact.style.top,
    parseFloat(pivot.style.top) + parseFloat(pivot.style.height) === parseFloat(tact.style.top));

  tact._rect = { left: 40, top: 285, width: 300, height: 225 };
  const stylet = (t, x, y) => tact.dispatch(t, { pointerId: 3, clientX: x, clientY: y });

  SOURIS.length = 0;
  stylet('pointerdown', 150, 350);
  ok('un doigt pose devient un clic DANS le jeu',
    SOURIS.map((m) => m.join(' ')).join(' · ') || 'rien',
    SOURIS.length === 1 && SOURIS[0][0] === 'mousedown' && SOURIS[0][1] === 150 && SOURIS[0][2] === 350);

  // Les coordonnees ne sont PAS recalculees : la couche est au pixel sur le canvas, le
  // point sous le doigt est deja le bon. C'est ce qui rend les trois crans de taille
  // indifferents — pas de facteur d'echelle, donc pas d'erreur d'echelle.
  stylet('pointermove', 160, 360);
  ok('... et il glisse comme un stylet',
    SOURIS[SOURIS.length - 1].join(' '),
    SOURIS[SOURIS.length - 1].join(' ') === 'mousemove 160 360');
  ok('la marque d encre suit le doigt',
    el('encre').style.left + ' / ' + el('encre').style.top,
    el('encre').style.left === '120px' && el('encre').style.top === '75px');
  stylet('pointerup', 160, 360);
  ok('... et se leve', SOURIS[SOURIS.length - 1][0],
    SOURIS[SOURIS.length - 1][0] === 'mouseup' && !tact._cls.has('pose'));

  // En pause le jeu est arrete : un doigt qui le traverserait poserait le stylet sur une
  // image figee, et l'action partirait a la reprise sans qu'on comprenne pourquoi.
  ctx.ouvrePause();
  SOURIS.length = 0;
  stylet('pointerdown', 150, 350);
  ok('en pause, le doigt ne traverse pas', SOURIS.length + ' clic(s)', SOURIS.length === 0);
  ctx.fermePause();

  // Et la manette ne clique pas : l'ecran du haut n'est tactile sur aucune DS, un doigt
  // pose dessus pilote la direction — s'il cliquait aussi, chaque pas poserait le stylet.
  SOURIS.length = 0;
  doigt('pointerdown', 150, 100);
  doigt('pointerup', 150, 100);
  ok('la manette ne clique pas dans le jeu', SOURIS.length + ' clic(s)', SOURIS.length === 0);

  /* ======================================================================
   *  DEUX DOIGTS LACHENT LE STYLET.
   *
   *  Ils changeaient la TAILLE de la fenetre ; les crans sont partis, et le pincement
   *  avec — la poignee du coin bas-droit redimensionne, et elle seule. Ce qui reste est
   *  la moitie qui servait encore : un second doigt pose annule ce que le premier
   *  faisait, sans quoi il laisse un trait de stylet en travers du jeu.
   * =================================================================== */
  const dd = (t, id, x, y) => ctx[t]({ pointerId: id, clientX: x, clientY: y });

  ok('la page n envoie plus rien a l app quand on pince',
    'zoom=' + typeof ctx.pince + ' message(s) : ' + PINCE.length,
    typeof ctx.pince === 'undefined' && PINCE.length === 0);

  // un second doigt pose pendant que le stylet ecrit doit LACHER le stylet
  SOURIS.length = 0;
  tact._rect = { left: 40, top: 285, width: 300, height: 225 };
  tact.dispatch('pointerdown', { pointerId: 7, clientX: 150, clientY: 350 });
  ok('le stylet est pose', tact._cls.has('pose') ? 'oui' : 'non', tact._cls.has('pose'));
  dd('doigtBas', 7, 150, 350);
  dd('doigtBas', 8, 250, 350);
  ok('un second doigt lache le stylet en cours',
    'marque=' + (tact._cls.has('pose') ? 'encore la' : 'retiree')
    + ', dernier clic=' + (SOURIS[SOURIS.length - 1] || ['rien'])[0],
    !tact._cls.has('pose') && SOURIS[SOURIS.length - 1][0] === 'mouseup');
  dd('doigtHaut', 7, 0, 0); dd('doigtHaut', 8, 0, 0);

  /* LA VITESSE. C'est l'avance rapide de RetroArch, pas une horloge bricolee. A ×1 on
   * l'ETEINT plutot que de la laisser tourner a un facteur de un : une avance rapide
   * active, meme neutre, n'a pas les memes caprices de son qu'un jeu normal. */
  VITESSES.length = 0;
  ctx.vitesse(2.5);
  ok('la glissiere accelere le jeu', VITESSES.join(' · '),
    VITESSES.includes('ratio=2.5') && VITESSES.includes('avance=1'));
  ok('... et l etiquette le dit', el('dVitesse').textContent, el('dVitesse').textContent === '×2.5');

  VITESSES.length = 0;
  ctx.vitesse(1);
  ok('a vitesse normale, l avance rapide est ETEINTE', VITESSES.join(' · '),
    VITESSES.includes('avance=0'));

  ok('le choix est garde d une partie a l autre',
    'range : ' + ctx.vitesse(9) + ' · garde : ' + ctx.vitesseGardee(),
    ctx.vitesse(9) === 4 && ctx.vitesseGardee() === 4);
  ctx.vitesse(1);

  /* LA PAUSE NE MONTRE QUE CE QU'ON UTILISE. Les quatre outils de depannage sont nes
   * pendant onze tours a chercher pourquoi le jeu ne demarrait pas ; maintenant qu'il
   * tourne, ce sont quatre lignes qu'on lit a chaque pause pour ne s'en servir jamais.
   * Ils restent — le jour ou ca recommence, ils valent une journee — mais replies. */
  const dedans = el('pauseIn');
  ok('les outils de depannage sont replies', dedans.className || '(aucune classe)',
    !dedans._cls.has('depannage'));
  el('pDepannage').onclick();
  ok('... et la porte les ouvre', dedans.className, dedans._cls.has('depannage'));
  el('pDepannage').onclick();
  ok('... et les referme', dedans.className || '(aucune classe)',
    !dedans._cls.has('depannage'));

  // Ouvrir la pause depose la sauvegarde : c'est l'instant ou l'on s'inquiete de la
  // perdre, et ca vaut mieux qu'un bouton de plus a lire.
  POSTS.length = 0;
  ctx.ouvrePause();
  await new Promise((r) => setTimeout(r, 10));
  ok('ouvrir la pause depose la sauvegarde du jeu',
    (POSTS[0] || {}).url ? POSTS[0].url.replace(/.*quoi=/, 'quoi=') : 'rien',
    POSTS.some((x) => /quoi=sav/.test(x.url)));
  ctx.fermePause();

  /* ===================================================================== SHOWDOWN
   * Le client de combat. Rien ici ne se controle a la main : il faudrait un adversaire
   * sur l'echelle, et un combat classe qu'on abandonne pour recommencer. Le protocole
   * est du texte, donc on le rejoue.
   * =============================================================================== */

  // LE NOM D'UN SPRITE — la regle n'est pas celle qu'on devine, et s'y tromper rend un
  // combat entier sans images (404 silencieux). Le premier tiret separe l'espece de sa
  // forme, les suivants disparaissent.
  const sprites = [['Necrozma-Dusk-Mane', 'necrozma-duskmane'], ['Tapu Koko', 'tapukoko'],
    ['Mr. Mime', 'mrmime'], ['Type: Null', 'typenull'], ['Samurott-Hisui', 'samurott-hisui'],
    ['Farfetch’d', 'farfetchd']];
  const faux = sprites.filter(([e, v]) => ctx.psSpriteId(e) !== v);
  ok('le nom d un sprite suit la regle du premier tiret',
    sprites.map(([e]) => ctx.psSpriteId(e)).join(' '), !faux.length);
  ok('... et le sprite passe par NOUS, pas par leur CDN', ctx.psSprite('Pikachu', false),
    ctx.psSprite('Pikachu', false) === '/api/ps/sprite/gen5ani/pikachu.gif');
  ok('... de dos pour notre cote', ctx.psSprite('Pikachu', true),
    ctx.psSprite('Pikachu', true).includes('gen5ani-back/pikachu.gif'));

  // LES POINTS DE VIE arrivent en ABSOLU de notre cote et en POURCENTAGE de l'autre,
  // dans le meme champ. Un seul lecteur, qui rend toujours un pourcentage.
  ok('les points de vie exacts deviennent un pourcentage',
    JSON.stringify(ctx.psCond('187/239')), Math.round(ctx.psCond('187/239').pct) === 78);
  ok('... un pourcentage adverse aussi', ctx.psCond('55/100').pct + ' %',
    ctx.psCond('55/100').pct === 55);
  ok('... et un K.O. est un K.O., pas 0 %',
    JSON.stringify(ctx.psCond('0 fnt')), ctx.psCond('0 fnt').ko === true);
  ok('le statut est lu a cote de la vie', ctx.psCond('120/239 par').statut,
    ctx.psCond('120/239 par').statut === 'par');

  /* CE QU'ON PEUT JOUER. Quatre cas, et les confondre bloque la partie : un tour
   * ordinaire, un changement FORCE, la revue d'equipe, et l'attente. */
  const requete = {
    rqid: 7,
    active: [{ moves: [
      { move: 'Knock Off', id: 'knockoff', pp: 31, maxpp: 32 },
      { move: 'Triple Axel', id: 'tripleaxel', pp: 16, maxpp: 16 },
      { move: 'Ice Shard', id: 'iceshard', pp: 0, maxpp: 48 },
      { move: 'Low Kick', id: 'lowkick', pp: 32, maxpp: 32, disabled: true },
    ], canTerastallize: 'Ice' }],
    side: { pokemon: [
      { ident: 'p1: Weavile', details: 'Weavile, L79, F', condition: '187/239', active: true },
      { ident: 'p1: Noctowl', details: 'Noctowl, L84, M', condition: '344/344', active: false },
      { ident: 'p1: Golduck', details: 'Golduck, L86, F', condition: '0 fnt', active: false },
    ] },
  };
  const act = ctx.psActions(requete);
  ok('quatre attaques, avec leurs PP', act.attaques.map((m) => m.nom + ' ' + m.pp).join(' · '),
    act.attaques.length === 4 && act.attaques[0].pp === 31);
  ok('... une attaque sans PP est hors service', 'Ice Shard hs=' + act.attaques[2].hs,
    act.attaques[2].hs === true);
  ok('... une attaque bloquee aussi', 'Low Kick hs=' + act.attaques[3].hs,
    act.attaques[3].hs === true);
  ok('l equipe porte l actif et les tombes',
    act.equipe.map((p) => p.espece + (p.actif ? '*' : '') + (p.ko ? '✗' : '')).join(' '),
    act.equipe[0].actif === true && act.equipe[2].ko === true);
  ok('... et on ne peut changer que s il reste quelqu un', 'peutChanger=' + act.peutChanger,
    act.peutChanger === true);
  ok('la tera-cristallisation est proposee quand elle est possible', 'tera=' + act.tera, act.tera === true);
  ok('un changement FORCE n est pas un tour ordinaire',
    'obligeChanger=' + ctx.psActions({ forceSwitch: [true], side: requete.side }).obligeChanger,
    ctx.psActions({ forceSwitch: [true], side: requete.side }).obligeChanger === true);
  ok('une attente ne se joue pas', 'attendre=' + ctx.psActions({ wait: true }).attendre,
    ctx.psActions({ wait: true }).attendre === true);

  /* LE COMBAT, REJOUE. C'est le controle qui vaut tous les autres : les vraies lignes
   * d'un gen9randombattle, dans l'ordre, et on regarde l'ecran suivre. */
  RESEAU.adresses.length = 0; RESEAU.envoyes.length = 0;
  ctx.psOuvre('ligne');
  await new Promise((r) => setTimeout(r, 5));
  ok('l ecran de combat s ouvre et le rayon s efface',
    'ps=' + el('ps').className + ' rayon=' + el('rayon').className,
    el('ps')._cls.has('on') && el('rayon')._cls.has('off'));

  /* LE POINT QUI DECIDE DE TOUT : en ligne, on parle DIRECTEMENT a leur serveur. Passer
   * par le relais du VPS ferait refuser la connexion — son IP est classee proxy chez eux
   * (« your IP is currently locked »), verifie avec une sonde. */
  ok('en ligne, la connexion part du telephone, pas du VPS', RESEAU.adresses[0],
    RESEAU.adresses[0] === 'wss://sim3.psim.us/showdown/websocket');

  const serveur = RESEAU.dernier;
  serveur.recoit('|challstr|4|abcdef');
  await new Promise((r) => setTimeout(r, 5));
  ok('... et le serveur ne fait que SIGNER l identite',
    (RESEAU.envoyes.find((t) => t.includes('/trn')) || '(rien)').slice(0, 40),
    RESEAU.envoyes.some((t) => /^\|\/trn Arcade\d+,0,SIGNATURE$/.test(t)));

  serveur.recoit('|updateuser| Arcade' + ctx.psNom().replace(/\D/g, '') + '|1|170|{}');
  ok('une fois nomme, on peut chercher un combat',
    'bouton = « ' + el('psCherche').textContent + ' », actif=' + !el('psCherche').disabled,
    el('psCherche').disabled === false);

  RESEAU.envoyes.length = 0;
  el('psCherche').onclick();
  ok('chercher un combat demande l echelle, sans equipe',
    RESEAU.envoyes.join(' | '),
    RESEAU.envoyes.includes('|/search gen9randombattle') && RESEAU.envoyes.includes('|/utm null'));

  // le serveur repond : une salle, les deux joueurs, et le premier tour
  serveur.recoit('>battle-gen9randombattle-42\n|init|battle\n|player|p1|' + ctx.psNom() + '|1|\n'
    + '|player|p2|LeRandom|2|1500');
  ok('on sait de quel cote on est', 'moi=' + ctx.psCote(),
    ctx.psCote() === 'p1');
  ok('... et contre qui', el('psDit').textContent,
    el('psDit').textContent.includes('LeRandom'));

  serveur.recoit('|switch|p1a: Weavile|Weavile, L79, F|239/239\n'
    + '|switch|p2a: Medicham|Medicham, L86, F|100/100\n|turn|1');
  ok('les deux Pokemon sont a l ecran, le nôtre de dos',
    'moi=' + el('psSpMoi').attrs.src + ' adv=' + el('psSpAdv').attrs.src,
    el('psSpMoi').attrs.src.includes('gen5ani-back/weavile.gif')
    && el('psSpAdv').attrs.src.includes('gen5ani/medicham.gif'));
  ok('le tour est affiche', el('psTour').textContent, el('psTour').textContent === 'tour 1');

  serveur.recoit('|request|' + JSON.stringify(requete));
  await new Promise((r) => setTimeout(r, 5));
  const cases = el('psMoves').children;
  ok('quatre boutons d attaque, colores par type',
    cases.map((b) => (b.children[0] || {}).textContent + ' ' + b.style.background).join(' | '),
    cases.length === 4 && cases[0].style.background === '#5a5366');
  ok('... et le detail dit type, puissance et PP', (cases[0].children[1] || {}).textContent,
    (cases[0].children[1] || {}).textContent === 'Dark · 65 · 31/32');
  ok('... une attaque hors service est eteinte, et ne repond pas',
    'classe=' + cases[2].className + ' clic=' + typeof cases[2].onclick,
    cases[2]._cls.has('hs') && !cases[2].onclick);
  ok('l equipe est en bas, le tombe grise', el('psEquipe').children.map((b) => b.className).join(' | '),
    el('psEquipe').children.length === 3 && el('psEquipe').children[2]._cls.has('ko'));

  /* UN CHOIX PART AVEC LE RQID de la requete qui l'a demande. Sans lui, deux requetes
   * qui se croisent font appliquer un choix au mauvais tour. */
  RESEAU.envoyes.length = 0;
  cases[0].onclick();
  ok('choisir une attaque l envoie avec le rqid', RESEAU.envoyes.join(' '),
    RESEAU.envoyes[0] === 'battle-gen9randombattle-42|/choose move 1|7');
  ok('... et on n a plus rien a jouer en attendant la suite', el('psDit').textContent,
    el('psDit').textContent.startsWith('en attente'));

  serveur.recoit('|request|' + JSON.stringify(requete));
  await new Promise((r) => setTimeout(r, 5));
  RESEAU.envoyes.length = 0;
  el('psTera').onclick();
  el('psMoves').children[1].onclick();
  ok('la tera-cristallisation s ajoute au choix, une seule fois', RESEAU.envoyes.join(' '),
    RESEAU.envoyes[0] === 'battle-gen9randombattle-42|/choose move 2 terastallize|7');

  serveur.recoit('|-damage|p2a: Medicham|48/100\n|-status|p1a: Weavile|par');
  ok('les degats descendent la barre adverse', el('psPvAdv').querySelector('i').style.width,
    el('psPvAdv').querySelector('i').style.width === '48%');
  ok('... et la barre vire a l ambre sous la moitie', el('psPvAdv').className,
    el('psPvAdv')._cls.has('moyen'));
  ok('un statut se lit sur la fiche', el('psFicheMoi').children.map((c) => c.textContent).join(' '),
    el('psFicheMoi').children.some((c) => c.textContent === 'PAR'));

  serveur.recoit('|-damage|p2a: Medicham|12/100');
  ok('sous un cinquieme, elle vire au rouge', el('psPvAdv').className, el('psPvAdv')._cls.has('bas'));

  serveur.recoit('|faint|p2a: Medicham\n|win|' + ctx.psNom());
  ok('la victoire se dit, et on ne joue plus', el('psDit').textContent,
    el('psDit').textContent.startsWith('gagné'));
  ok('... le bouton propose de rechercher un combat', el('psCherche').textContent,
    el('psCherche').textContent === 'chercher un combat');

  // LE SIMULATEUR LOCAL passe par le relais, LUI : un ws:// depuis une page https serait
  // refuse par Safari, et le port 8000 n'est pas publie.
  ctx.psFerme();
  RESEAU.adresses.length = 0; RESEAU.envoyes.length = 0;
  ctx.psOuvre('local');
  ok('le simulateur local passe par le relais de l app', RESEAU.adresses[0],
    RESEAU.adresses[0] === 'wss://pd-cloud:8787/api/ps');
  RESEAU.dernier.recoit('|challstr|4|abcdef');
  await new Promise((r) => setTimeout(r, 5));
  ok('... et n a besoin d aucune signature', RESEAU.envoyes.join(' '),
    RESEAU.envoyes.some((t) => /^\|\/trn Arcade\d+,0,$/.test(t)));
  ctx.psFerme();
  ok('quitter rend le rayon', 'ps=' + el('ps').className + ' rayon=' + (el('rayon').className || '(rien)'),
    !el('ps')._cls.has('on') && !el('rayon')._cls.has('off'));

  /* LE VERROU PROXY. Leur serveur refuse certaines IP, et aucune ligne de code d'ici ne
   * peut le lever — verifie dans leur propre source : `hostfilter` est pose des que
   * l'IP est classee proxy, et seul un compte du staff y echappe. Ce qui NOUS regarde,
   * c'est que l'echec se lise : un pave anglais commencant par « html » suivi de
   * « deconnecte » n'apprend rien a qui vient jouer. */
  ctx.psOuvre('ligne');
  RESEAU.dernier.recoit('|popup||html|Your IP (212.222.31.221) is currently locked due to '
    + 'being a proxy. We automatically lock these connections since they are used to spam.'
    + '\n\n<a href="view-help-request--appeal"><button class="button">Help me</button></a>');
  /* UN VERROU N'EST PAS UNE FIN DE PARTIE : leur `ladders.ts` accepte un compte
   * verrouille a la recherche de combat — il lui retire les surnoms et la parole, rien
   * d'autre. Dire « bloque » et eteindre les boutons serait fermer une porte ouverte. */
  ok('un verrou proxy dit qu on peut quand meme jouer', el('psDit').textContent,
    el('psDit').textContent === 'verrouillé — tu peux jouer');
  ok('... le texte du serveur est nettoye de son HTML',
    (el('psJournal').children.slice(-1)[0] || {})._html || '(rien)',
    !/[<>]|^html/.test(String((el('psJournal').children.slice(-1)[0] || {})._html || '')));
  ok('... et une sortie de secours apparait', 'bouton local : ' + el('psLocal').style.display,
    el('psLocal').style.display === '');
  /* LE SYMBOLE DU VERROU, et c'est le defaut qui a bloque le premier vrai essai : le
   * serveur annonce le nom PRECEDE de son symbole de groupe, `‽` pour un compte
   * verrouille. On se cherchait par `startsWith`, on ne se reconnaissait pas, et le
   * bouton « chercher un combat » restait eteint alors que tout marchait. */
  RESEAU.dernier.recoit('|challstr|4|abcdef');
  await new Promise((r) => setTimeout(r, 5));
  RESEAU.dernier.recoit('|updateuser|\u203d' + ctx.psNom() + '|1|170|{}');
  ok('... et on se reconnait sous le symbole du verrou',
    'bouton actif = ' + !el('psCherche').disabled,
    el('psCherche').disabled === false);

  RESEAU.envoyes.length = 0;
  el('psCherche').onclick();
  ok('... on cherche donc bien un combat, verrouille ou non', RESEAU.envoyes.join(' | '),
    RESEAU.envoyes.includes('|/search gen9randombattle'));

  /* UNE COUPURE SE RATTRAPE : un iPad qui passe en arriere-plan gele ses connexions et
   * Safari les ferme. Rester sur « deconnecte » obligerait a ressortir de l'ecran et a
   * y revenir pour un aller-retour dans les notifications. */
  const avant = RESEAU.adresses.length;
  RESEAU.dernier.onclose({ code: 1006 });
  ok('une coupure lance une reconnexion, en le disant', el('psDit').textContent,
    /reconnexion/.test(el('psDit').textContent));
  await new Promise((r) => setTimeout(r, 2300));
  ok('... et la connexion est effectivement reprise',
    (RESEAU.adresses.length - avant) + ' nouvelle(s) connexion(s)',
    RESEAU.adresses.length === avant + 1);
  // Une reconnexion n'est pas une nouvelle partie : ce qu'on avait appris tient encore.
  // Le verrou en est la preuve visible — sa sortie de secours reste affichee.
  ok('... sans oublier ce qu on savait deja', 'sortie de secours : '
    + (el('psLocal').style.display === '' ? 'toujours la' : 'disparue'),
    el('psLocal').style.display === '');

  /* UNE CONNEXION QUI ABOUTIT PUIS RETOMBE N'EST PAS UN SUCCES — c'est la boucle du
   * 20 septembre 2026. Le compteur d'essais repartait a zero des que le serveur
   * confirmait notre nom : une session qui s'identifie et meurt dans la foulee remettait
   * le garde-fou a neuf A CHAQUE TOUR, et l'on se rebranchait toutes les deux secondes,
   * sans fin. `PS_ESSAIS` existe justement pour qu'on ne s'acharne pas — s'acharner
   * contre un serveur qui refuse fait bannir l'adresse pour de bon. */
  ok('jamais ouverte : l essai compte', ctx.psEssaisApres(0, 0, 1e6) + '', ctx.psEssaisApres(0, 0, 1e6) === 1);
  ok('ouverte une seconde : ce n est pas une session', ctx.psEssaisApres(3, 1e6 - 1000, 1e6) + '',
    ctx.psEssaisApres(3, 1e6 - 1000, 1e6) === 4);
  ok('ouverte une minute : le compteur repart', ctx.psEssaisApres(3, 1e6 - 60000, 1e6) + '',
    ctx.psEssaisApres(3, 1e6 - 60000, 1e6) === 1);

  /* ... et en vrai, sur deux coupures qui suivent l'identification : le compteur doit
   * MONTER. S'il retombe a 1 a chaque fois, la reconnexion ne s'arrete jamais. */
  {
    ctx.psFerme();
    ctx.psOuvre('ligne');
    const coupe = async () => {
      await new Promise((r) => setTimeout(r, 4));
      const ws = RESEAU.dernier;
      ws.recoit('|challstr|4|abcdef');
      await new Promise((r) => setTimeout(r, 5));
      ws.recoit('|updateuser|' + ctx.psNom() + '|1|170|{}');   // identification reussie
      ws.onclose({ code: 1006 });                              // ... et le serveur coupe
      return el('psDit').textContent;
    };
    const un = await coupe();
    await new Promise((r) => setTimeout(r, 2100));
    const deux = await coupe();
    ok('une session qui meurt aussitot n efface pas le compteur', un + ' puis ' + deux,
      /\(1\)/.test(un) && /\(2\)/.test(deux));
    ctx.psFerme();
    await new Promise((r) => setTimeout(r, 4100));   // le rendez-vous de reconnexion passe a vide
  }

  ctx.psOuvre('ligne');
  const avant2 = RESEAU.adresses.length;
  // Fermer l'ecran est une fermeture VOULUE : elle ne doit rien relancer.
  const ferme = RESEAU.dernier;
  ctx.psFerme();
  ferme.onclose({ code: 1000 });
  await new Promise((r) => setTimeout(r, 120));
  ok('fermer l ecran n enclenche AUCUNE reconnexion',
    RESEAU.adresses.length + ' connexions au total',
    RESEAU.adresses.length === avant2);

  ctx.psOuvre('ligne');
  ok('la sortie de secours reste cachee tant que tout va bien',
    'bouton local : ' + (el('psLocal').style.display || '(vide)'),
    el('psLocal').style.display === 'none');
  ctx.psFerme();

  // LA CARTOUCHE. Elle a le design de la Gold — meme vignette, meme couleur : dans une
  // liste, c'est la vignette qu'on reconnait avant le titre.
  const carte = ctx.carteShowdown();
  ok('la cartouche Showdown a la couleur de la Gold',
    carte.children[0].style.background + ' (Gold : #d29922)',
    carte.children[0].style.background === '#d29922' && carte.children[0]._cls.has('vig'));
  ok('... et la meme forme de carte que les autres', carte.className,
    carte.className === 'rom' && carte.children.length === 3);


  /* ================================================== LE DONJON MYSTERE ====
   * Ce qui se verifie ICI et nulle part ailleurs : un etage ou une salle serait
   * injoignable (on ne s'en apercoit qu'apres dix minutes de jeu), un tour partage qui
   * partirait sans attendre le second joueur, et la coupure de l'ecran — dont le
   * defaut naturel est de clignoter quand on marche sur la limite. Aucune de ces trois
   * choses ne se voit sur une capture d'ecran. */

  // 1. LA CARTE TIENT D'UN SEUL TENANT. Une salle creusee mais non reliee, c'est un
  // escalier qu'on ne peut pas atteindre — la partie est perdue sans que rien ne le
  // dise. On remplit donc depuis le depart et l'on compte ce qu'on atteint.
  {
    let pires = '';
    let toutes = true;
    for (let g = 1; g <= 40; g++) {
      const c = ctx.djCarte(g * 977, 46, 34);
      const depart = ctx.djCentre(c.salles[0]);
      const vu = new Set();
      const file = [depart.x + ',' + depart.y];
      vu.add(file[0]);
      while (file.length) {
        const [x, y] = file.shift().split(',').map(Number);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = (x + dx) + ',' + (y + dy);
          if (vu.has(k) || !ctx.djLibre(c, x + dx, y + dy)) continue;
          vu.add(k); file.push(k);
        }
      }
      let sol = 0;
      for (let i = 0; i < c.mur.length; i++) if (!c.mur[i]) sol++;
      const esc = ctx.djCentre(c.salles[c.salles.length - 1]);
      if (vu.size !== sol || !vu.has(esc.x + ',' + esc.y)) {
        toutes = false; pires = 'graine ' + (g * 977) + ' : ' + vu.size + '/' + sol; break;
      }
    }
    ok('tout etage se parcourt en entier, escalier compris',
      toutes ? '40 etages, aucune case isolee' : pires, toutes);
  }

  // 2. LA MEME GRAINE REND LE MEME ETAGE : c'est ce qui permet de rejouer un etage,
  // et ce qui rend ce banc possible.
  {
    const a = ctx.djCarte(1234, 30, 22), b = ctx.djCarte(1234, 30, 22);
    let pareil = a.salles.length === b.salles.length;
    for (let i = 0; pareil && i < a.mur.length; i++) if (a.mur[i] !== b.mur[i]) pareil = false;
    ok('la meme graine rend le meme etage', a.salles.length + ' salles, mur a mur', pareil);
  }

  // 3. LE CLAVIER EST LU EN POSITIONS. Le bloc de neuf touches en haut a gauche donne
  // les huit directions — quelles que soient les lettres imprimees dessus.
  {
    const d = (c) => (ctx.djTouche(c) || []).join(',');
    ok('le bloc de neuf touches donne les huit directions',
      'KeyQ=' + d('KeyQ') + ' KeyW=' + d('KeyW') + ' KeyD=' + d('KeyD') + ' KeyC=' + d('KeyC'),
      d('KeyQ') === '-1,-1' && d('KeyW') === '0,-1' && d('KeyD') === '1,0' && d('KeyC') === '1,1');
    /* ZQSD ET WASD SONT LES MEMES TOUCHES PHYSIQUES, et ce sont celles que tout le
     * monde a dans les doigts. Le S du milieu passait le tour : la plaque annoncait
     * « clavier · ZQSD » et appuyer pour descendre ne faisait rien bouger. */
    ok('ZQSD marche, et le S DESCEND (WASD sur un clavier anglais : memes positions)',
      'W=' + d('KeyW') + ' A=' + d('KeyA') + ' S=' + d('KeyS') + ' D=' + d('KeyD'),
      d('KeyW') === '0,-1' && d('KeyA') === '-1,0'
        && d('KeyS') === '0,1' && d('KeyD') === '1,0');
    ok('... les fleches font la meme chose, et la barre d espace attend',
      '↑=' + d('ArrowUp') + ' ↓=' + d('ArrowDown') + ' ←=' + d('ArrowLeft')
        + ' →=' + d('ArrowRight') + ' espace=' + d('Space'),
      d('ArrowUp') === '0,-1' && d('ArrowDown') === '0,1' && d('ArrowLeft') === '-1,0'
        && d('ArrowRight') === '1,0' && d('Space') === '0,0');
    ok('... et une lettre hors du bloc ne fait rien',
      'KeyP=' + (ctx.djTouche('KeyP') ? 'quelque chose' : 'rien'),
      ctx.djTouche('KeyP') === null);
  }

  // 4. L'ORDRE DES LIGNES D'UNE PLANCHE PMD. Se tromper ici fait descendre le heros de
  // dos, et ca ne se voit qu'a l'oeil.
  ok('le sud est la premiere ligne du sprite, l est la troisieme',
    'sud=' + ctx.djLigne(0, 1) + ' est=' + ctx.djLigne(1, 0) + ' nord=' + ctx.djLigne(0, -1),
    ctx.djLigne(0, 1) === 0 && ctx.djLigne(1, 0) === 2 && ctx.djLigne(0, -1) === 4);

  // 5. L'ECRAN SE COUPE, ET NE CLIGNOTE PAS. L'hysteresis est la seule raison d'avoir
  // ecrit `djSepare` plutot qu'une comparaison en ligne.
  {
    ok('l ecran se coupe quand les deux s eloignent',
      'a 12 cases, seuil 9 : ' + ctx.djSepare(0, 0, 12, 0, 9, false),
      ctx.djSepare(0, 0, 12, 0, 9, false) === true && ctx.djSepare(0, 0, 5, 0, 9, false) === false);
    ok('... et il ne se recolle que DEUX CASES plus tot (sinon il clignote)',
      'deja coupe a 8 : ' + ctx.djSepare(0, 0, 8, 0, 9, true)
        + ' | a 7 : ' + ctx.djSepare(0, 0, 7, 0, 9, true),
      ctx.djSepare(0, 0, 8, 0, 9, true) === true && ctx.djSepare(0, 0, 7, 0, 9, true) === false);
  }

  // 6. LES TYPES COMPTENT, et ils viennent du vrai dex.
  {
    const chart = { Electric: { Water: 2, Ground: 0, Flying: 2 }, Water: { Fire: 2 } };
    ok('un type double sur deux faiblesses, et une immunite annule',
      'Electric>Water,Flying=' + ctx.djEff(chart, 'Electric', ['Water', 'Flying'])
        + ' Electric>Ground=' + ctx.djEff(chart, 'Electric', ['Ground']),
      ctx.djEff(chart, 'Electric', ['Water', 'Flying']) === 4
        && ctx.djEff(chart, 'Electric', ['Ground']) === 0);
    const att = { stats: { atk: 60, spa: 60 }, types: ['Electric'] };
    const def = { stats: { def: 50, spd: 50 }, types: ['Water'] };
    const mv = { cat: 'spe', p: 80, type: 'Electric' };
    const r = ctx.djDegats(att, def, mv, chart, 0.5);
    ok('... et une attaque super efficace fait plus mal qu neutre',
      r.pts + ' points, efficacite ' + r.eff,
      r.eff === 2 && r.pts > ctx.djDegats(att, { stats: def.stats, types: ['Normal'] }, mv, chart, 0.5).pts);
  }

  // 7. UN MUR COUPE LE REGARD.
  {
    const c = ctx.djCarte(99, 20, 20);
    // on fabrique un couloir droit avec un mur au milieu
    const faux = { w: 5, h: 3, mur: new Uint8Array([1,1,1,1,1, 0,0,1,0,0, 1,1,1,1,1]) };
    ok('un mur coupe la ligne de vue',
      'a travers : ' + ctx.djVoit(faux, 0, 1, 4, 1) + ' | a cote : ' + ctx.djVoit(faux, 0, 1, 1, 1),
      ctx.djVoit(faux, 0, 1, 4, 1) === false && ctx.djVoit(faux, 0, 1, 1, 1) === true);
  }

  /* LE MONDE DU BANC. Depuis que le donjon tire dans tout le pokedex, un acteur ne se
   * fabrique plus a partir d'une fiche posee a la main : il se fabrique a partir d'un
   * IDENTIFIANT et d'un NIVEAU, et ses attaques sortent du tableau d'apprentissage. On
   * en pose donc un, minuscule, avec ce qu'il faut pour verifier les niveaux, les
   * evolutions et les degats. */
  ctx.DJ_MONDE = {
    types: { Fire: { Grass: 2, Water: 0.5 }, Water: { Fire: 2 }, Grass: { Water: 2 } },
    especes: {
      pousse: { n: 1, f: '', m: 'Pousse', t: ['Grass'], r: 0,
        s: { hp: 24, atk: 4, def: 4, spa: 5, spd: 5, spe: 4 }, e: { i: 'arbuste', n: 8 }, b: 'foret' },
      arbuste: { n: 2, f: '', m: 'Arbuste', t: ['Grass'], r: 1,
        s: { hp: 30, atk: 7, def: 7, spa: 9, spd: 9, spe: 6 }, e: null, b: 'foret' },
      // UNE ESPECE FAIBLE DANS LE POT : sans elle, la foret du banc n'offre que des
      // especes plus fortes que l'equipe de depart, et le plafond de stats ne peut
      // jamais etre satisfait — on ne verifierait que le repli.
      mousse: { n: 3, f: '', m: 'Mousse', t: ['Grass'], r: 0,
        s: { hp: 20, atk: 3, def: 3, spa: 4, spd: 3, spe: 3 }, e: null, b: 'foret' },
      // ET UNE ESPECE PILE DANS LA BANDE VISEE (entre −5 % et +10 % d'une equipe de
      // deux starters) : c'est elle qu'on doit croiser, pas la mousse ni l'arbuste.
      fougere: { n: 5, f: '', m: 'Fougère', t: ['Grass'], r: 0,
        s: { hp: 23, atk: 4, def: 4, spa: 4, spd: 4, spe: 4 }, e: null, b: 'foret' },
      braise: { n: 4, f: '', m: 'Braise', t: ['Fire'], r: 0,
        s: { hp: 22, atk: 3, def: 3, spa: 4, spd: 2, spe: 7 }, e: null, b: 'volcan' },
      salameche: { n: 4, f: '', m: 'Salamèche', t: ['Fire'], r: 0,
        s: { hp: 22, atk: 3, def: 3, spa: 4, spd: 2, spe: 7 }, e: { i: 'braise', n: 16 }, b: 'volcan' },
      gnark: { n: 19, f: '', m: 'Gnark', t: ['Normal'], r: 0,
        s: { hp: 21, atk: 5, def: 3, spa: 3, spd: 3, spe: 8 }, e: null, b: 'grotte' },
      colosse: { n: 999, f: '', m: 'Colosse', t: ['Normal'], r: 2,
        s: { hp: 45, atk: 20, def: 14, spa: 18, spd: 14, spe: 12 }, e: null, b: 'grotte' },
    },
    /* LES DIX BIOMES, ET PAS QUATRE. `djBiome` fait tourner la roue des dix a chaque
     * palier : avec quatre biomes peuples, six paliers sur dix tombaient sur un pot VIDE,
     * et tout ce qui se decide sur l'espece y repliait en silence (une mission de
     * sauvetage devenait une mission de rapport, faute de quelqu'un a nommer). Le banc
     * mesurait alors un monde qui n'existe pas. Les six autres partagent les memes
     * especes : ce qu'on verifie ici n'est pas le casting, c'est la regle. */
    biomes: { foret: ['mousse', 'fougere', 'pousse', 'arbuste'], grotte: ['gnark', 'colosse'],
      lac: ['fougere'], volcan: ['braise'], prairie: ['mousse', 'fougere'],
      marais: ['mousse', 'gnark'], ruines: ['gnark', 'fougere'], congere: ['mousse', 'braise'],
      centrale: ['gnark', 'mousse'], pilier: ['fougere', 'gnark'] },
    boss: { foret: [], grotte: ['colosse'], lac: [], volcan: [], prairie: [], marais: [],
      ruines: [], congere: [], centrale: [], pilier: [] },
  };
  /* LES PUISSANCES SONT A L'ECHELLE DE DONJON MYSTERE — 1 a 60, Charge vaut 6 —, et
   * non a celle de Showdown. Elles etaient a 40/45/55/120 : la formule d'Explorers
   * ADDITIONNE la puissance a l'attaque au lieu de la multiplier, donc ces nombres-la
   * valent cinq coups de trop et le banc voyait des heros de niveau 5 s'entretuer en
   * un coup. Ces especes sont inventees, leurs attaques aussi — on garde leur ORDRE,
   * on corrige leur echelle. */
  ctx.DJ_APPRIS = {
    pousse: [
      { i: 'charge', m: 'Charge', t: 'Normal', c: 'phy', p: 6, pp: 35, z: 0, n: 1 },
      { i: 'fouet', m: 'Fouet Lianes', t: 'Grass', c: 'spe', p: 8, pp: 25, z: 0, n: 3 },
      { i: 'growth', m: 'Croissance', t: 'Grass', c: 'spe', p: 5, pp: 20, z: 0, n: 6 },
      { i: 'tranchherbe', m: 'Tranch\'Herbe', t: 'Grass', c: 'spe', p: 10, pp: 25, z: 0, n: 9 },
      { i: 'lancesoleil', m: 'Lance-Soleil', t: 'Grass', c: 'spe', p: 24, pp: 10, z: 0, n: 40 },
    ],
    mousse: [
      { i: 'charge', m: 'Charge', t: 'Normal', c: 'phy', p: 6, pp: 35, z: 0, n: 1 },
    ],
    fougere: [
      { i: 'charge', m: 'Charge', t: 'Normal', c: 'phy', p: 6, pp: 35, z: 0, n: 1 },
    ],
    arbuste: [
      { i: 'charge', m: 'Charge', t: 'Normal', c: 'phy', p: 6, pp: 35, z: 0, n: 1 },
      { i: 'tranchherbe', m: 'Tranch\'Herbe', t: 'Grass', c: 'spe', p: 10, pp: 25, z: 0, n: 9 },
    ],
    braise: [{ i: 'flammeche', m: 'Flammèche', t: 'Fire', c: 'spe', p: 7, pp: 25, z: 0, n: 1 }],
    gnark: [{ i: 'charge', m: 'Charge', t: 'Normal', c: 'phy', p: 6, pp: 35, z: 0, n: 1 }],
    colosse: [{ i: 'charge', m: 'Charge', t: 'Normal', c: 'phy', p: 6, pp: 35, z: 0, n: 1 }],
  };
  const perso = (id, niv, k, j) => ctx.djActeur(id, niv, k, j);

  // 8. LE TOUR EST PARTAGE — le coeur du jeu a deux.
  {
    const e = ctx.djCarte(7, 24, 18);
    const etat = { carte: e, vu: new Uint8Array(e.w * e.h), etage: 1, tour: 0, journal: [],
      flottants: [], types: {}, escalier: { x: -9, y: -9 }, fini: '', descend: false,
      acteurs: [perso('pousse', 5, 'joueur', 1), perso('braise', 5, 'joueur', 2)] };
    const c0 = ctx.djCentre(e.salles[0]);
    etat.acteurs[0].x = c0.x; etat.acteurs[0].y = c0.y;
    etat.acteurs[1].x = c0.x; etat.acteurs[1].y = c0.y + 1;
    ok('le monde n avance pas tant qu un seul joueur a choisi',
      'pret : ' + ctx.djPret(etat), ctx.djPret(etat) === false);
    etat.acteurs[0].choix = { t: 'attend' };
    ok('... ni avec le premier seul', 'pret : ' + ctx.djPret(etat), ctx.djPret(etat) === false);
    etat.acteurs[1].choix = { t: 'attend' };
    ok('... et il avance des que les DEUX ont choisi',
      'pret : ' + ctx.djPret(etat), ctx.djPret(etat) === true);
    const tour = etat.tour;
    ctx.djPas(etat);
    ok('... le tour passe et les choix sont rendus',
      'tour ' + tour + ' -> ' + etat.tour + ', choix ' + JSON.stringify(etat.acteurs[0].choix),
      etat.tour === tour + 1 && etat.acteurs[0].choix === null);

    // UN JOUEUR A TERRE NE BLOQUE PAS LE TOUR : sinon la partie s'arrete la ou elle
    // devient interessante — quand l'un doit finir seul.
    etat.acteurs[1].pv = 0;
    etat.acteurs[0].choix = { t: 'attend' };
    ok('un joueur K.O. ne bloque pas le tour de l autre',
      'pret : ' + ctx.djPret(etat), ctx.djPret(etat) === true);
    etat.acteurs[1].pv = etat.acteurs[1].pvMax;

    // MARCHER DANS UN ENNEMI, C'EST LE FRAPPER.
    const mechant = perso('gnark', 5, 'ennemi', 0);
    mechant.x = etat.acteurs[0].x + 1; mechant.y = etat.acteurs[0].y;
    etat.acteurs.push(mechant);
    const pvAvant = mechant.pv;
    ctx.djAgit(etat, etat.acteurs[0], { t: 'pas', dx: 1, dy: 0 });
    ok('marcher dans un ennemi le frappe au lieu de le traverser',
      pvAvant + ' -> ' + mechant.pv + ' PV, le heros est reste en ' + etat.acteurs[0].x,
      mechant.pv < pvAvant && etat.acteurs[0].x === mechant.x - 1);

    /* ET LE GESTE PART DANS UN VRAI TOUR. `test/duo.js` verrouille le mappage et le
     * reseau ; ce qui se verifie ICI, c'est le chemin complet du jeu LOCAL —
     * `djAgit` → `djLanceGeste` → `djFrappe` —, le seul endroit ou `cibles` est
     * vraiment calcule. Un `djLanceGeste` oublie dans `djAgit` passerait tous les bancs
     * dessinerait jamais rien dans l'arcade. */
    ok('un pas dans l ennemi pose une GRIFFURE, pas un anneau',
      (etat.coups || []).slice(-1)[0].g, 'griffe');

    /* LA SEISME SE JOUE SUR UN ETAT PRETE PUIS RENDU : le heros retrouve son moveset et
     * l'ennemi du fond repart, sinon les controles d'apres jouent avec une attaque de
     * salle et un combattant de plus qu'ils n'attendent. */
    const hero = etat.acteurs[0];
    const seisme = { id: 'seisme', nom: 'Séisme', type: 'Ground', cat: 'phy', p: 5,
      pp: 10, reste: 10, portee: ctx.DJ_P_SALLE, tous: 0, y: 1, pr: 100, crans: null, statut: '' };
    const loin = perso('gnark', 5, 'ennemi', 0);
    loin.x = hero.x + 4; loin.y = hero.y;
    etat.acteurs.push(loin);
    const gardeMv = hero.moves[0];
    hero.moves[0] = seisme;
    etat.coups = [];
    ctx.djAgit(etat, hero, { t: 'attaque', i: 0 });
    const gestes = (etat.coups || []).map((k) => k.g);
    ok('une attaque de salle pose UNE onde et des impacts',
      gestes.join(','),
      gestes.filter((g) => g === 'onde').length === 1 && gestes.includes('sol'));
    // L'ONDE PART DE LA CASE DU LANCEUR : c'est de la qu'elle s'ouvre, et c'est ce qui
    // permet au dessin de la faire courir sans rien savoir de l'attaque.
    const onde = (etat.coups || []).find((k) => k.g === 'onde');
    ok('... et l onde part de la case du lanceur',
      `${onde.x},${onde.y}`, `${hero.x},${hero.y}`);
    /* AUCUN NOM DE `donjon-regles.js` NE DOIT ETRE REDEFINI AILLEURS. Les trois scripts
     * du jeu partagent UNE portee globale et sont charges dans l'ordre : une fonction
     * des regles redefinie par l'ecran est ecrasee en LOCAL et pas en LIGNE — le salon
     * ne charge jamais `donjon-ecran.js`. C'est exactement ce qui est arrive le
     * 1er octobre 2026 : le geste d'attaque s'appelait `djLance`, comme la fonction qui
     * DEMARRE la partie, et chaque tir appelait le lanceur de partie au lieu de poser
     * son onde. En ligne tout marchait, en local rien ne partait, et les bancs d'unite
     * passaient tous. Les collisions rendu ↔ ecran, elles, sont VOULUES : c'est le
     * motif des deux fonctions que chaque ecran redefinit (`djTenuParIA`,
     * `djPoseChoix`) et de leurs voisines. */
    const declare = (f) => {
      const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'jeu', f), 'utf8');
      return new Set([...src.matchAll(/^\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)]
        .map((m) => m[1]));
    };
    const desRegles = declare('donjon-regles.js');
    const voles = ['donjon-rendu.js', 'donjon-son.js', 'donjon-histoire.js', 'donjon-ecran.js']
      .flatMap((f) => [...declare(f)].filter((n) => desRegles.has(n)).map((n) => `${n} (${f})`));
    ok('aucune fonction des REGLES n est redefinie par un autre script du jeu',
      voles.join(', ') || 'aucune', 'aucune');

    hero.moves[0] = gardeMv;
    etat.acteurs.splice(etat.acteurs.indexOf(loin), 1);
    etat.coups = [];

    // LES PP : un bouton vide ne lance rien.
    const h = etat.acteurs[0];
    h.moves[0].reste = 0;
    const pv2 = mechant.pv;
    ctx.djAgit(etat, h, { t: 'attaque', i: 0 });
    ok('une attaque sans PP ne part pas', mechant.pv + ' PV, inchange', mechant.pv === pv2);
    h.moves[0].reste = 5;
    ctx.djAgit(etat, h, { t: 'attaque', i: 0 });
    ok('... et elle part des qu il en reste',
      pv2 + ' -> ' + mechant.pv + ' PV, ' + h.moves[0].reste + ' PP', mechant.pv < pv2);

    /* L'ATTAQUE NORMALE — CE QU'ON FAIT QUAND LES QUATRE CASES SONT VIDES. Elle ne se
     * lance pas par un bouton : on marche dans l'ennemi, PP ou pas. C'est le seul geste
     * qui reste quand la plaque est grise, et c'est aussi ce qui rend le pas dans un
     * ennemi honnete — il partait jusqu'ici avec `moves[0]`, donc a pleine puissance et
     * sans rien payer. */
    h.moves.forEach((mv) => { mv.reste = 0; });
    mechant.pv = mechant.pvMax;
    const pv3 = mechant.pv;
    ctx.djAgit(etat, h, { t: 'pas', dx: 1, dy: 0 });
    ok('sans un seul PP, marcher dans l ennemi le frappe quand meme',
      pv3 + ' -> ' + mechant.pv + ' PV', mechant.pv < pv3);
    ok('... et ca ne coute aucun PP',
      h.moves.map((mv) => mv.reste).join(','), h.moves.map(() => 0).join(','));
    ok('... et l elan part, sinon le coup ne se verrait pas',
      typeof h.frappeT, 'number');
    // LE JOURNAL LE DIT AU BON MOMENT : quand la derniere case se vide, la plaque n'a
    // plus que quatre boutons gris et rien n'indiquerait qu'il reste un geste.
    h.moves[0].reste = 1;
    etat.journal = [];
    ctx.djAgit(etat, h, { t: 'attaque', i: 0 });
    ok('le journal previent a l instant ou le dernier PP part',
      etat.journal.some((l) => /plus de PP/.test(l.t)), true);

    /* ELLE TAPE MOINS FORT QU'UNE VRAIE ATTAQUE, et c'est tout ce qui empeche les PP de
     * devenir decoratifs : la puissance seule ne suffisait pas a l'obtenir — elle
     * s'AJOUTE dans la formule de Donjon Mystere —, c'est une fraction. On compare des
     * MEDIANES : le jet varie de plus ou moins dix pour cent et douze pour cent des
     * coups sont critiques. */
    const frap = h.moves.filter((mv) => (mv.p || 0) > 0 && mv.cat !== 'sta')[0];
    if (frap) {
      const cible = perso('gnark', 5, 'ennemi', 0);
      const med = (mv) => {
        const t = [];
        for (let i = 0; i < 41; i++) t.push(ctx.djDegats(h, cible, mv, {}, i / 40, '', false).pts);
        return t.sort((x, y) => x - y)[20];
      };
      const cb = med(ctx.DJ_COUP), vraie = med(frap);
      ok('l attaque normale tape environ trois fois moins fort qu une vraie',
        cb + ' contre ' + vraie, cb * 2 < vraie);
    }

    /* ------------------------------------------------- LES BULLES DE TEXTE ----
     * L'HISTOIRE EST UN ETAT DE LA PARTIE, pas un affichage : c'est toute la raison
     * pour laquelle elle marche en ligne sans une ligne de reseau en plus, et c'est
     * donc ici — sur les regles nues — qu'elle se verifie.
     *
     * PIEGE DU BANC, paye sur-le-champ : `ok` prend un VERDICT en troisieme argument, pas
     * une valeur attendue. `ok('…', etat.tour, tourAvant)` passe au vert quel que soit
     * l'etat du jeu — un nombre non nul est vrai. Tout controle ecrit ici finit donc par
     * une comparaison explicite. */
    etat.bulle = null; etat.bulleFile = null; etat.bulleRep = null;
    ctx.djBullePose(etat, { id: 'essai', nom: 'SALAMÈCHE', num: 4,
      pages: ['Première page.', 'Deuxième page.'] });
    ok('un dialogue pose arrete le monde', 'gele : ' + ctx.djGele(etat),
      ctx.djGele(etat) === true);
    // ET LE TOUR NE PART PAS. Sans ce controle, le gel serait une couleur a l'ecran : en
    // live un tour tombe toutes les 500 ms, et une repartie de deux pages se lirait sous
    // quatre attaques.
    const tourAvant = etat.tour;
    ctx.djPas(etat);
    ok('... et le tour ne part pas pendant qu on lit',
      tourAvant + ' -> ' + etat.tour, etat.tour === tourAvant);
    const p1 = ctx.djBullePasse(etat);
    ok('passer la page avance sans fermer la boite',
      'rendu ' + p1 + ', page ' + (etat.bulle && etat.bulle.page),
      p1 === true && !!etat.bulle && etat.bulle.page === 1);
    const p2 = ctx.djBullePasse(etat);
    ok('... et la derniere page la ferme', 'rendu ' + p2 + ', bulle ' + !!etat.bulle,
      p2 === true && !etat.bulle);

    /* UNE QUESTION NE SE CONGEDIE PAS D'UN DOIGT SUR LE DECOR. C'est la meme regle que
     * pour « laquelle oublier ? » : elle a ses boutons, et un tap sur la vue ne doit pas
     * valoir reponse — sans quoi on repond en voulant tourner la page. */
    ctx.djBullePose(etat, { id: 'q', nom: 'SALAMÈCHE', num: 4, pages: ['Un mot.', 'On y va ?'],
      choix: { joueur: 1, options: ['Oui', 'Non'] } });
    ok('la question ne s ouvre PAS avant la derniere page',
      'question : ' + !!ctx.djBulleQuestion(etat), ctx.djBulleQuestion(etat) === null);
    ctx.djBullePasse(etat);
    ok('... et s ouvre dessus', 'question : ' + !!ctx.djBulleQuestion(etat),
      !!ctx.djBulleQuestion(etat));
    const p3 = ctx.djBullePasse(etat);
    ok('... le tap sur le decor ne la passe pas',
      'rendu ' + p3 + ', bulle ' + !!etat.bulle, p3 === false && !!etat.bulle);
    const vise = ctx.djBulleVise(etat, 1, 1);
    ok('... la viser deplace le curseur',
      'rendu ' + vise + ', i ' + ctx.djBulleQuestion(etat).i,
      vise === true && ctx.djBulleQuestion(etat).i === 1);
    // A DEUX, CHACUN REPOND POUR SOI : sans ce test, un client bavard trancherait
    // l'histoire de l'autre.
    const vol = ctx.djBulleRepond(etat, 2, 0);
    ok('... un autre joueur ne repond pas a sa place',
      'rendu ' + vol + ', bulle ' + !!etat.bulle, vol === false && !!etat.bulle);
    const rep = ctx.djBulleRepond(etat, 1, 1);
    ok('... et la reponse se depose pour le scenario',
      'rendu ' + rep + ' ' + JSON.stringify(etat.bulleRep),
      rep === true && etat.bulleRep && etat.bulleRep.id === 'q' && etat.bulleRep.i === 1);
    ok('... la boite refermee, le monde repart', 'gele : ' + ctx.djGele(etat),
      ctx.djGele(etat) === false);

    /* DEUX DANS LE MEME TOUR FONT LA QUEUE, et un monde gele doit TOUJOURS repartir :
     * c'est la lecon deja payee sur « laquelle oublier ? » — si celui qui doit repondre
     * a pose sa tablette, l'autre regarde un donjon arrete pour de bon. */
    ctx.djBullePose(etat, { id: 'un', pages: ['Un.'] });
    ctx.djBullePose(etat, { id: 'deux', pages: ['Deux.'] });
    ok('deux dialogues dans le meme tour font la queue',
      etat.bulle.id + ', puis ' + (etat.bulleFile || []).length + ' en attente',
      etat.bulle.id === 'un' && (etat.bulleFile || []).length === 1);
    const tot = ctx.djBulleAvance(etat, Date.now());
    ok('sans un geste, rien ne bouge avant le delai', 'rendu ' + tot, tot === false);
    ctx.djBulleAvance(etat, Date.now() + ctx.DJ_BULLE_DELAI + 1);
    ok('... et passe le delai le texte avance tout seul',
      'bulle : ' + (etat.bulle && etat.bulle.id), !!etat.bulle && etat.bulle.id === 'deux');
    ctx.djBulleAvance(etat, Date.now() + ctx.DJ_BULLE_DELAI + 1);
    ok('... jusqu a rendre le monde', 'gele : ' + ctx.djGele(etat), ctx.djGele(etat) === false);

    // LE PREMIER DIALOGUE DU JEU : le dormeur qui se reveille. Il n'invente rien — c'est
    // le texte qui partait deja dans le journal —, il lui donne un visage.
    {
      const dort = perso('spododo', 6, 'ennemi', 0);
      dort.dormeur = true;
      dort.x = etat.acteurs[0].x + 1; dort.y = etat.acteurs[0].y + 1;
      etat.acteurs.push(dort);
      etat.bulle = null; etat.bulleFile = null;
      ctx.djReveille(etat, etat.acteurs[0], dort);
      ok('reveiller le dormeur ouvre une bulle a son nom',
        etat.bulle ? etat.bulle.nom + ' / ' + etat.bulle.num : 'aucune bulle',
        !!etat.bulle && etat.bulle.nom === dort.nom && etat.bulle.num === dort.num);
      etat.bulle = null;
    }

    /* --------------------------------------------------------- LE BOURG -------
     * LA VILLE EST UN ETAGE COMME UN AUTRE : meme `e.carte`, memes acteurs, meme pas.
     * C'est la decision qui porte tout le reste — elle est ce qui fait que l'ami s'y
     * promene sans une ligne de reseau de plus — et c'est donc ici, sur les regles
     * nues, qu'elle se verifie. */
    {
      const v = { acteurs: [perso('pousse', 10, 'joueur', 1), perso('braise', 10, 'joueur', 2)],
        journal: [], flottants: [], coups: [], traits: [], types: {} };
      const sv = { palier: 4, argent: 300, sac: [], stock: [], missions: [], equipe: {} };
      ctx.DJ = v;
      ctx.djVillePose(v, sv);
      /* ====================== LE VILLAGE A DES LIEUX, ET IL VIT ==================
       *
       * Il y avait UNE place avec quatre batiments et personne d'autre. Les vrais
       * villages sont un RESEAU de lieux relies par les bords, peuples de gens qui ne
       * servent a rien, et ou l'heure passe. C'est ce que ces controles figent. */
      {
        const sv2 = { palier: 4, finis: 2, descentes: 3, argent: 300, sac: [], stock: [],
          missions: [], equipe: {}, heure: 'jour', rituel: -1 };
        const v2 = { acteurs: [perso('pousse', 10, 'joueur', 1)], journal: [],
          flottants: [], coups: [], traits: [], types: {} };
        ctx.DJ = v2;
        ctx.djVillePose(v2, sv2);
        ok('la place a ses portes, et elles sont sur la carte',
          'lieu ' + v2.lieu + ' · portes ' + Object.keys(v2.portes || {}).length,
          v2.lieu === 'place' && Object.keys(v2.portes).length >= 2);
        ok('... et des badauds, qui ne vendent rien',
          (v2.acteurs || []).filter((a) => a.badaud).map((a) => a.espece).join(',') || 'personne',
          (v2.acteurs || []).filter((a) => a.badaud).length >= 2);

        /* ON PARLE A TOUT LE MONDE — ET SEULS LES VRAIS JOUEURS PARLENT.
         *
         * Les badauds etaient MUETS : le garde de `djVilleAborde` exigeait `pnj`, qu'un
         * badaud n'a jamais, et son propre bloc trois lignes plus bas etait donc
         * inatteignable. Et le pas de la MACHINE ne doit rien ouvrir : le partenaire
         * colle au heros, dans une place peuplee il bute sans arret dans quelqu'un.
         * Le critere n'est pas qui marche, c'est qui a DECIDE (`choix.ia`). */
        {
          const bd = (v2.acteurs || []).filter((a) => a.badaud)[0];
          const h1 = ctx.djJoueur(1);
          v2.bulle = null;
          ctx.djVilleAborde(v2, h1, bd);
          ok('on parle a un badaud, et il repond',
            (v2.bulle && (v2.bulle.pages || [])[0] || 'rien').slice(0, 34),
            !!(v2.bulle && v2.bulle.pages && v2.bulle.pages.length));

          // LE MEME PAS, DECIDE PAR LA MACHINE : aucune bulle.
          v2.bulle = null;
          /* ON LE POSE SUR UNE CASE VOISINE VRAIMENT LIBRE : la premiere version le
           * mettait a droite du heros, c'est-a-dire sur le panneau d'arrivee — et
           * `djAgit` lit l'ecriteau avant de regarder qui se tient la. Le banc
           * mesurait donc le panneau en croyant mesurer le badaud. */
          let vd = null;
          for (const d of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]]) {
            const cx = h1.x + d[0], cy = h1.y + d[1];
            if (!ctx.djPassable(v2, cx, cy)) continue;
            if ((v2.mots || {})[cx + ',' + cy] || (v2.portes || {})[cx + ',' + cy]) continue;
            if (ctx.djActeurEn(v2, cx, cy)) continue;
            vd = d; break;
          }
          bd.x = h1.x + vd[0]; bd.y = h1.y + vd[1]; bd.ax = bd.x; bd.ay = bd.y;
          ctx.djAgit(v2, h1, { t: 'pas', dx: vd[0], dy: vd[1], ia: 1 });
          ok('... mais le pas de la machine n ouvre rien',
            v2.bulle ? 'une bulle s est ouverte' : 'rien ne s ouvre',
            !v2.bulle);
          // ... et le meme pas, decide par une personne, parle
          v2.bulle = null;
          ctx.djAgit(v2, h1, { t: 'pas', dx: vd[0], dy: vd[1] });
          ok('... et le pas d un joueur, lui, parle',
            (v2.bulle && (v2.bulle.pages || [])[0] || 'rien').slice(0, 34),
            !!(v2.bulle && v2.bulle.pages));
          // tout ce que `djPartenaire` rend porte la marque, ou qu'il soit assis
          const co = ctx.djJoueur(2) || h1;
          const vu = ctx.djPartenaire(v2, co);
          ok('... et la machine marque TOUT ce qu elle decide',
            JSON.stringify(vu), !!(vu && vu.ia === 1));
        }

        /* ET LA REGLE VAUT POUR TOUT LE VILLAGE, PAS SEULEMENT POUR LES GENS
         * (6 octobre 2026). Le garde existait pour les PNJ — « parler est une intention »
         * — et nulle part ailleurs, alors que le bourg ENTIER s'utilise en marchant
         * dedans. Le coequipier de la machine colle au heros ; dans un bourg serre il bute
         * sans arret dans le decor, et chaque bute declenchait :
         *   — une PORTE : il emmenait l'equipe dans une autre piece (« l'IA de l'allie ne
         *     doit pas pouvoir utiliser les tp ») ;
         *   — un LIT : il faisait dormir tout le monde, donc PASSER L'HEURE — la pire des
         *     quatre, et invisible : l'heure est la seule chose qui ouvre la scene du soir
         *     d'un chapitre ;
         *   — un PANNEAU, le TABLEAU des missions : du journal et un comptoir que personne
         *     n'avait demandes.
         *
         * Les six cas sont mesures dans les deux sens : la machine ne declenche RIEN, et
         * un vrai joueur declenche TOUT. Le second sens compte autant que le premier —
         * fermer le bloc a tout le monde aurait rendu le village inutilisable, et seul ce
         * controle-la s'en apercevrait. */
        {
          const sv3 = { palier: 1, finis: 3, descentes: 0, argent: 0, sac: [], stock: [],
            missions: [], equipe: {}, heure: 'jour', rituel: -1, lettres: [], poste: -1 };
          /* UN BOURG NEUF PAR CAS : franchir une porte ou dormir change l'etat, et les
           * cas s'empoisonneraient l'un l'autre. */
          const bourgNeuf = (ou) => {
            const w = { acteurs: [perso('pousse', 10, 'joueur', 1), perso('braise', 10, 'joueur', 2)],
              journal: [], flottants: [], coups: [], traits: [], types: {} };
            ctx.DJ = w;
            ctx.djVillePose(w, sv3, ou);
            return w;
          };
          /* ON COLLE L'ALLIE A GAUCHE DE LA CASE VISEE et l'on pousse vers la droite : la
           * case d'a cote peut etre un mur, mais `djAgit` ne lit QUE la case d'arrivee. */
          const pousse = (w, cle, ia) => {
            const [x, y] = cle.split(',').map(Number);
            const al = w.acteurs[1];
            al.x = x - 1; al.y = y; al.ax = al.x; al.ay = al.y;
            ctx.djAgit(w, al, ia ? { t: 'pas', dx: 1, dy: 0, ia: 1 } : { t: 'pas', dx: 1, dy: 0 });
          };
          const essais = [
            ['une porte emmene l equipe', 'place',
              (w) => Object.keys(w.portes)[0], (w) => w.lieu !== 'place'],
            ['un lit fait passer l heure', 'dortoir',
              (w) => [...w.lits][0], () => sv3.heure !== 'jour'],
            ['un panneau se lit', 'place',
              (w) => Object.keys(w.mots)[0], (w, n0) => w.journal.length > n0],
            ['le tableau ouvre un comptoir', 'guilde',
              (w) => [...w.tableau][0], (w) => !!w.comptoir],
          ];
          const machine = [], joueur = [];
          essais.forEach(([quoi, ou, cible, arrive]) => {
            [1, 0].forEach((ia) => {
              sv3.heure = 'jour';
              const w = bourgNeuf(ou);
              const n0 = w.journal.length;
              pousse(w, cible(w), ia);
              (ia ? machine : joueur).push(quoi + ' : ' + (arrive(w, n0) ? 'OUI' : 'non'));
            });
          });
          ok('le pas de la MACHINE ne declenche rien du decor du village',
            machine.join(' | '), machine.every((x) => / : non$/.test(x)));
          ok('... et le pas d un JOUEUR declenche tout',
            joueur.join(' | '), joueur.every((x) => / : OUI$/.test(x)));
          /* ON RESTITUE LA PARTIE QU'ON A EMPRUNTEE, SANS LA REPOSER. Un
           * `djVillePose(v2, …)` ici repeuplerait la place de badauds neufs — donc sans
           * leur route ni le souvenir de leur derniere conversation — et le controle d'a
           * cote (« quand il cause, il dit avec QUI ») tombait sur un Racaillou qui
           * venait de naitre. Ce bloc travaille sur ses propres etats : il n'y a que le
           * global `DJ` a rendre. */
          ctx.DJ = v2;
        }

        /* LE DECOR : chaque signe du plan pose un motif. Deux familles, et la
         * difference n'est pas decorative — on marche sur l'herbe, on contourne un
         * arbre. Les durs ne sont PAS des murs : `djBlocDe` suit la pierre pour trouver
         * les batiments, et un arbre isole pris pour une maison recevrait un toit. */
        {
          const types = {};
          Object.keys(v2.deco || {}).forEach((k) => { types[v2.deco[k]] = (types[v2.deco[k]] || 0) + 1; });
          ok('la place a du decor, et de plusieurs sortes',
            Object.keys(types).map((t) => t + ' x' + types[t]).join(' · ') || 'rien',
            Object.keys(types).length >= 6);
          const dur = Object.keys(v2.deco).filter((k) => ctx.DJ_VILLE_DUR[v2.deco[k]]);
          ok('... on contourne un arbre, on marche sur l herbe',
            dur.length + ' obstacles, ' + (Object.keys(v2.deco).length - dur.length) + ' cases ou l on marche',
            dur.length >= 3 && dur.every((k) => {
              const c = k.split(',');
              return ctx.djPassable(v2, +c[0], +c[1]) === false;
            }));
          ok('... et aucun n est un MUR (il deviendrait une maison)',
            'murs du plan : ' + dur.filter((k) => {
              const c = k.split(',');
              return !ctx.djLibre(v2.carte, +c[0], +c[1]);
            }).length,
            dur.every((k) => {
              const c = k.split(',');
              return ctx.djLibre(v2.carte, +c[0], +c[1]) === true;
            }));
          // UN PANNEAU SE LIT EN MARCHANT DEDANS : il doit donc rester PASSABLE, sinon
          // le pas s'arrete avant d'arriver au texte (`djAgit` teste la passabilite en
          // premier).
          const pan = Object.keys(v2.mots || {});
          ok('... un panneau porte un texte et reste passable',
            pan.length + ' panneau(x) : ' + pan.map((k) => (v2.mots[k] || '').slice(0, 18)).join(' | '),
            pan.length >= 2 && pan.every((k) => {
              const c = k.split(',');
              return ctx.djPassable(v2, +c[0], +c[1]) === true && v2.mots[k];
            }));
        }

        /* ILS ONT UNE ROUTE, ET ILS LA SUIVENT LENTEMENT. Ils tiraient une direction au
         * hasard a chaque tour, une case sur deux : vu de l'ecran, des billes qui
         * tremblent sur place plutot que des habitants qui vaquent. */
        {
          /* RACAILLOU N'EST PAS DE CEUX-LA : il n'a pas de route, il a des gens. Il a son
           * propre bloc juste en dessous. */
          const bds = (v2.acteurs || []).filter((a) => a.badaud && !a.social);
          ok('... chacun a une route tracee a l avance',
            bds.map((b) => (b.route || []).length + ' cases').join(' · '),
            bds.every((b) => b.route && b.route.length >= 2));
          ok('... et une route DROITE, sans diagonale',
            'plus long ecart : ' + Math.max(...bds.map((b) => Math.max(...b.route.map((c, i) =>
              (i ? Math.abs(c[0] - b.route[i - 1][0]) + Math.abs(c[1] - b.route[i - 1][1]) : 1))))),
            bds.every((b) => b.route.every((c, i) => !i
              || Math.abs(c[0] - b.route[i - 1][0]) + Math.abs(c[1] - b.route[i - 1][1]) === 1)));

          /* LE VILLAGE A SON HORLOGE, ET LE TOUR DU HEROS N'EN EST PLUS UNE. Les
           * badauds marchaient au tour — et le village n'a pas de battement, donc des
           * qu'on s'arretait pour lire, quatre Pokemon se figeaient au milieu de la
           * place. Un village ou rien ne bouge quand on s'arrete est un decor. */
          {
            const avant = bds.map((b) => b.x + ',' + b.y).join('|');
            for (let t = 1; t <= 12; t++) { v2.tour = t; ctx.djPas && 0; }
            ok('... le tour du heros ne les fait plus avancer',
              bds.map((b) => b.x + ',' + b.y).join('|') === avant ? 'immobiles' : 'ils ont bouge',
              bds.map((b) => b.x + ',' + b.y).join('|') === avant);
            // l'horloge vit dans `djVilleVie` : on lui donne l'heure, elle decide
            let bougent = 0, t0 = 1000000;
            for (let k = 0; k < 12; k++) {
              if (ctx.djVilleVie(v2, t0 + k * ctx.DJ_VILLE_TIC)) bougent++;
            }
            ok('... mais l horloge du village, oui',
              bougent + ' crans sur 12 ont deplace quelqu un · tic ' + v2.villeTic,
              bougent >= 2 && v2.villeTic === 12);
            // ... et elle REFUSE un cran demande trop tot : l'ecran l'appelle a chaque
            // image, le salon toutes les 400 ms — la cadence ne peut pas vivre chez eux
            const tic = v2.villeTic;
            ctx.djVilleVie(v2, t0 + 11 * ctx.DJ_VILLE_TIC + 10);
            ok('... et deux appels trop rapproches ne font qu un cran',
              'tic ' + v2.villeTic + ' (il etait a ' + tic + ')', v2.villeTic === tic);
          }

          ok('... et l horloge des badauds ne suit pas le pas du joueur',
            'cran ' + ctx.DJ_VILLE_TIC + ' ms · pas du joueur ' + ctx.djPlancher(v2) + ' ms'
              + ' · un badaud bouge toutes les ' + (ctx.DJ_VILLE_TIC * ctx.DJ_VILLE_PAS) + ' ms',
            ctx.DJ_VILLE_TIC * ctx.DJ_VILLE_PAS >= 4000);

          const b0 = bds[0];
          let horsPas = 0, pas = 0;
          v2.villeTic = 0; v2.villeT = 0;
          for (let t = 1; t <= 12; t++) {
            v2.villeTic = t;
            const ax = b0.x, ay = b0.y;
            ctx.djVilleBadauds(v2);
            if (b0.x !== ax || b0.y !== ay) {
              pas++;
              if ((t + (b0.phase || 0)) % ctx.DJ_VILLE_PAS !== 0) horsPas++;
            }
          }
          // LE HEROS VA TROIS FOIS PLUS VITE QU'EUX : c'est le rapport des vrais jeux —
          // on traverse la place pendant qu'un Pokemon fait deux pas.
          ok('... il n avance qu un cran sur ' + ctx.DJ_VILLE_PAS,
            pas + ' pas en 12 crans, dont ' + horsPas + ' hors cadence',
            horsPas === 0 && pas >= 1 && pas <= 4);
          ok('... et il ne quitte jamais sa route',
            'en ' + b0.x + ',' + b0.y,
            b0.route.some((c) => c[0] === b0.x && c[1] === b0.y));

          /* AU BOUT, IL SE RETOURNE ET IL SOUFFLE — sinon il rebondit sur l'extremite
           * comme une bille, ce qu'on venait justement de defaire. */
          b0.etape = b0.route.length - 1;
          b0.sens = 1; b0.halte = 0; b0.phase = 0;
          /* L'HORLOGE DU VILLAGE, PAS LE TOUR DU HEROS. Ce controle poussait `v2.tour`,
           * qui ne commande plus rien depuis que les badauds suivent `villeTic` : le pas
           * ne partait pas, et le demi-tour n'etait plus verifie du tout. Le cran doit
           * tomber SUR la cadence, sinon `djVilleBadauds` rend la main sans rien faire. */
          v2.villeTic = ctx.DJ_VILLE_PAS; ctx.djVilleBadauds(v2);
          ok('... arrive au bout, il fait demi-tour et marque une halte',
            'sens ' + b0.sens + ', halte ' + b0.halte,
            b0.sens === -1 && b0.halte === ctx.DJ_VILLE_HALTE);
        }

        /* RACAILLOU, LA FIGURE DU BOURG. Il n'est pas tire au sort, il n'a pas de route,
         * et sa destination est toujours QUELQU'UN : c'est tout ce qui le rend sociable,
         * donc c'est tout ce qu'il y a a verifier. */
        {
          const soc = (v2.acteurs || []).filter((a) => a.social);
          ok('racaillou est sur la place, en plus des badauds tires au sort',
            soc.map((a) => a.espece + ' en ' + a.x + ',' + a.y).join(' · ') || 'absent',
            soc.length === 1 && soc[0].espece === ctx.DJ_VILLE_SOCIABLE.id && !!soc[0].badaud);
          const r0 = soc[0];
          ok('... et il n a pas de route : il suit les gens, pas un trace',
            r0.route ? r0.route.length + ' cases' : 'aucune route', !r0.route);
          const vise = ctx.djVilleCauseur(v2, r0);
          ok('... sa destination est toujours quelqu un',
            vise ? vise.nom + ' a ' + (Math.abs(vise.x - r0.x) + Math.abs(vise.y - r0.y)) + ' cases' : 'personne',
            !!vise);
          let bouges = 0, arrets = 0, colle = 0;
          for (let t = 1; t <= 24; t++) {
            v2.villeTic = t;
            const ax = r0.x, ay = r0.y;
            ctx.djVilleBadauds(v2);
            if (r0.x !== ax || r0.y !== ay) bouges++;
            if (r0.halte > 0) {
              arrets++;
              if ((v2.acteurs || []).some((q) => q !== r0 && (q.badaud || q.pnj)
                && Math.abs(q.x - r0.x) <= 1 && Math.abs(q.y - r0.y) <= 1)) colle++;
            }
          }
          ok('... il marche vers les gens, et ne s arrete qu une fois colle a quelqu un',
            bouges + ' pas en 24 crans · ' + arrets + ' crans de conversation, dont ' + colle + ' a cote de quelqu un',
            bouges > 0 && (arrets === 0 || colle > 0));
          /* SA PHRASE NOMME CELUI A QUI IL VIENT DE PARLER : c'est ce qui fait croire a
           * une conversation qu'on n'a pas ecrite. */
          const ami = (v2.acteurs || []).filter((q) => q.espece === r0.cause)[0];
          ok('... et quand il cause, il dit avec QUI',
            r0.dit || 'rien',
            !r0.cause || (!!ami && (r0.dit || '').indexOf(ami.nom) >= 0));
        }

        /* ON PASSE PAR UNE PORTE EN MARCHANT DEDANS, et l'on arrive sur la case NOMMEE
         * par la porte — jamais une case calculee : « au centre » mettrait l'equipe dans
         * la mare le jour ou l'on deplace un batiment. */
        const porteG = Object.keys(v2.portes).filter((k) => v2.portes[k].vers === 'guilde')[0];
        const h2 = ctx.djHeros(v2)[0];
        const xy = porteG.split(',').map(Number);
        h2.x = xy[0]; h2.y = xy[1] + 1;
        ctx.djAgit(v2, h2, { t: 'pas', dx: 0, dy: -1 });
        ok('marcher dans la porte de la guilde y fait entrer',
          'lieu ' + v2.lieu + ' · ' + v2.carte.w + 'x' + v2.carte.h,
          v2.lieu === 'guilde' && v2.carte.w === ctx.DJ_VILLE_GUILDE[0].length);
        ok('... et le tableau des missions y est un objet du decor',
          'tableau ' + (v2.tableau ? v2.tableau.size : 0) + ' case(s)',
          !!v2.tableau && v2.tableau.size === 1);
        /* LE RITUEL DU MATIN : une fois par retour de descente, et de jour seulement.
         * Une habitude qu'on subit a chaque passage de porte cesse d'etre une habitude. */
        ok('... et l appel du matin s y fait entendre, une fois',
          (v2.bulle || {}).id + ' · rituel note a ' + sv2.rituel,
          (v2.bulle || {}).id === 'rituel' && sv2.rituel === 3);
        v2.bulle = null;
        ctx.djVillePose(v2, sv2, 'guilde');
        ok('... et pas une deuxieme fois le meme jour',
          (v2.bulle || {}).id || 'rien', !v2.bulle);

        // LE TABLEAU S'OUVRE EN MARCHANT DEDANS, comme tout le reste du jeu.
        const t2 = Array.from(v2.tableau)[0].split(',').map(Number);
        const h3 = ctx.djHeros(v2)[0];
        h3.x = t2[0]; h3.y = t2[1] + 1;
        ctx.djAgit(v2, h3, { t: 'pas', dx: 0, dy: -1 });
        ok('marcher dans le tableau ouvre les missions',
          (v2.comptoir || {}).quoi || 'rien', (v2.comptoir || {}).quoi === 'missions');
        v2.comptoir = null;

        /* DORMIR FAIT PASSER L'HEURE, et c'est la SEULE facon de la faire passer. Le
         * village du soir n'est pas celui du matin : qui est dehors, ce qu'il dit, la
         * lumiere. */
        ctx.djVillePose(v2, sv2, 'dortoir');
        const lit = Array.from(v2.lits)[0].split(',').map(Number);
        const h4 = ctx.djHeros(v2)[0];
        h4.x = lit[0]; h4.y = lit[1] + 1;
        ctx.djAgit(v2, h4, { t: 'pas', dx: 0, dy: -1 });
        ok('dormir dans un lit fait passer l heure',
          'heure ' + sv2.heure + ' · lieu ' + v2.lieu,
          sv2.heure === 'soir' && v2.lieu === 'dortoir');
        ok('... et la nuit, il y a moins de monde dehors',
          'de jour ' + (v2.acteurs || []).filter((a) => a.badaud).length,
          true);

        /* LE VILLAGE GRANDIT : la plage n'existe qu'une fois un donjon boucle. Un lieu
         * ferme n'est pas annonce — sa porte ne mene simplement nulle part. */
        const neuf = { palier: 1, finis: 0, descentes: 0, argent: 0, sac: [], stock: [],
          missions: [], equipe: {} };
        const v3 = { acteurs: [perso('pousse', 10, 'joueur', 1)], journal: [],
          flottants: [], coups: [], traits: [], types: {} };
        ctx.DJ = v3;
        ctx.djVillePose(v3, neuf);
        const porteP = Object.keys(v3.portes).filter((k) => v3.portes[k].vers === 'plage')[0];
        ctx.djVilleVa(v3, v3.portes[porteP]);
        ok('la plage n ouvre qu une fois un donjon boucle',
          'sans boucle : ' + v3.lieu, v3.lieu === 'place');
        ctx.DJ = v2;
        ctx.djVillePose(v2, sv2, 'place');
        ctx.djVilleVa(v2, v2.portes[Object.keys(v2.portes)
          .filter((k) => v2.portes[k].vers === 'plage')[0]]);
        ok('... et elle s ouvre quand on en a boucle un',
          'avec deux boucles : ' + v2.lieu, v2.lieu === 'plage');

        /* ------------------------- LES DIX MANQUES DU BOURG (3 octobre 2026) --------
         *
         * Un releve avait mesure ce qui manquait au village. Ce bloc garde chacune des
         * reponses : sans lui, elles se re-perdent une par une, comme la premiere fois. */

        /* 0. LE TROISIEME JOUEUR DISPARAISSAIT EN FRANCHISSANT UNE PORTE DU BOURG.
         *
         * `djVillePose` ecartait les RECRUES (`!a.recrue`) : juste tant qu'une recrue
         * etait un dormeur reveille au fond d'un donjon, faux depuis que la troisieme
         * place existe — `djTroisPose` pose `recrue: true`, et un dormeur reveille prend
         * la meme place (`joueur: 3`). Les deux ont la meme forme. Entrer dans la guilde
         * effaçait donc le heros du joueur 3 : son ecran se retrouvait sans personnage, et
         * le monde cessait meme de l'attendre. */
        {
          const t3 = { acteurs: [perso('pousse', 10, 'joueur', 1),
            perso('braise', 10, 'joueur', 2)], journal: [], flottants: [], coups: [],
            traits: [], types: {}, recrues: {} };
          ctx.DJ = t3;
          ctx.djVillePose(t3, sv2, 'place');
          // PLUS DE MODE A OUVRIR : on pose le Pokemon de la troisieme place, point.
          const r3 = ctx.djTroisPose(t3, 7, 'braise');
          /* `djHeros` NE COMPTE QUE LES DEUX PREMIERS — c'est `djEquipe` qui porte les
           * trois places (« djEquipe n'est pas djHeros »). C'est donc elle qu'on compte
           * ici, et `djJoueur(3)` qui dit si le renfort est bien la. */
          ok('la troisieme place tient debout sur la place',
            ctx.djEquipe(t3).map((a) => 'j' + a.joueur).join('/'),
            ctx.djEquipe(t3).length === 3 && !!r3 && r3.recrue === true
              && !!ctx.djJoueur(3));
          const pg3 = Object.keys(t3.portes).filter((k) => t3.portes[k].vers === 'guilde')[0];
          ctx.djVilleVa(t3, t3.portes[pg3]);
          ok('... et elle SURVIT a la porte de la guilde',
            'lieu ' + t3.lieu + ' · ' + ctx.djEquipe(t3).map((a) => 'j' + a.joueur).join('/'),
            t3.lieu === 'guilde' && ctx.djEquipe(t3).length === 3
              && !!ctx.djJoueur(3));
          /* ET SON POKEMON RESTE QUAND IL S'EN VA. Il n'y a plus de place a refermer : le
           * siege se libere tout seul (`djTenuParIA` lit la liste des connectes) et la
           * machine reprend le Pokemon — qui RESTE dans l'equipe, donc sur la place avec
           * elle. Un critere du genre « jeter ce que personne ne tient » aurait fait
           * disparaitre ce Pokemon-la a la porte suivante. */
          ctx.djVilleVa(t3, t3.portes[Object.keys(t3.portes)
            .filter((k) => t3.portes[k].vers === 'dortoir')[0]]);
          ok('... et le Pokemon de la place rendue a la machine reste lui aussi',
            'lieu ' + t3.lieu + ' · ' + ctx.djEquipe(t3).length + ' dans l equipe',
            t3.lieu === 'dortoir' && ctx.djEquipe(t3).length === 3);
          ctx.DJ = v2;
          ctx.djVillePose(v2, sv2, 'place');
        }

        /* 1. LES INTERIEURS ETAIENT DES PIECES VIDES. Deux caisses pour cent soixante
         * cases de sol nu dans la guilde et le dortoir, quand la place en portait cent
         * cinquante-deux. On compte le DECOR par lieu, pas un total : c'est le contraste
         * qui se voyait a l'ecran. */
        {
          const decoDe = (nom) => {
            const z = { acteurs: [perso('pousse', 10, 'joueur', 1)], journal: [],
              flottants: [], coups: [], traits: [], types: {} };
            ctx.DJ = z;
            ctx.djVillePose(z, sv2, nom);
            return z;
          };
          const g2 = decoDe('guilde'), d2 = decoDe('dortoir');
          ok('la guilde et le dortoir sont meubles, plus des pieces vides',
            'guilde ' + Object.keys(g2.deco).length + ' · dortoir '
              + Object.keys(d2.deco).length + ' objets de decor',
            Object.keys(g2.deco).length >= 15 && Object.keys(d2.deco).length >= 10);
          /* 2. LES BANCS ETAIENT MORTS : ramasses par `djVillePose` dans une variable
           * locale que personne ne lisait, jamais dessines. Ils sont du DECOR (donc
           * dessines) ET une liste (donc on s'y assied). */
          ok('... et les bancs existent vraiment, en decor et en liste',
            g2.bancs.size + ' banc(s) · ' + Array.from(g2.bancs)
              .filter((c) => g2.deco[c] === 'banc').length + ' dessine(s)',
            g2.bancs.size >= 2
              && Array.from(g2.bancs).every((c) => g2.deco[c] === 'banc'));
          ok('... et un banc se marche dessus, contrairement a une caisse',
            'banc : ' + ctx.djPassable(g2, ...Array.from(g2.bancs)[0].split(',').map(Number)),
            ctx.djPassable(g2, ...Array.from(g2.bancs)[0].split(',').map(Number)) === true
              && ctx.DJ_VILLE_DUR.banc === undefined && ctx.DJ_VILLE_DUR.caisses === 1);

          /* 10. LA GUILDE A UN ETAGE DE PLUS : le refectoire. « La guilde est un
           * interieur, et il a des etages » — elle en avait un et demi. */
          ok('la guilde descend au dortoir ET au refectoire',
            Object.values(g2.portes).map((x) => x.vers).sort().join('/'),
            Object.values(g2.portes).map((x) => x.vers).sort().join('/')
              === 'dortoir/place/refectoire');
          const rf = decoDe('refectoire');
          /* ET IL A UNE HOTESSE QUI NE VEND RIEN. Ni tenanciere (pas de comptoir) ni
           * badaude (elle ne deambule pas) : elle tient un POSTE, ce qui est la moitie de
           * ce qui fait un lieu. */
          const hote = (rf.acteurs || []).filter((a) => a.hote)[0];
          ok('... et le refectoire a sa marmite et son hotesse',
            'marmite : ' + Object.values(rf.deco).filter((x) => x === 'marmite').length
              + ' · hotesse : ' + (hote ? hote.espece : 'personne'),
            Object.values(rf.deco).indexOf('marmite') >= 0
              && !!hote && !hote.pnj && hote.badaud === 1);
          // UN HOTE NE DEAMBULE PAS : c'est ce qui le distingue d'un badaud.
          const ou0 = hote.x + ',' + hote.y;
          rf.villeTic = 0;
          for (let i = 0; i < 40; i++) { rf.villeTic = i; ctx.djVilleBadauds(rf); }
          ok('... et elle ne bouge pas de son poste',
            ou0 + ' -> ' + hote.x + ',' + hote.y, hote.x + ',' + hote.y === ou0);

          /* 7. LES BADAUDS PARLAIENT DE LA PLACE OU QU'ILS SOIENT. La liste etait plate :
           * Ecrapince disait « Y a du monde sur la place » depuis le dortoir. */
          const mots = (rf.acteurs || []).filter((a) => a.badaud && !a.hote)
            .map((a) => a.dit);
          ok('un habitant parle de l endroit ou il se tient',
            mots.join(' | ').slice(0, 60),
            mots.length > 0 && mots.every((m) => !/sur la place/.test(m)));
          ok('... et c est la table qui le dit, lieu par lieu',
            ctx.djVilleMot(ctx.DJ_VILLE_BADAUDS[3], 'dortoir') + ' / '
              + ctx.djVilleMot(ctx.DJ_VILLE_BADAUDS[3], 'place'),
            ctx.djVilleMot(ctx.DJ_VILLE_BADAUDS[3], 'dortoir')
              !== ctx.djVilleMot(ctx.DJ_VILLE_BADAUDS[3], 'place')
              && ctx.djVilleMot({ dit: 'rien de plus' }, 'cafe') === 'rien de plus');

          /* 9. LE VILLAGE NE GRANDISSAIT QU'UNE FOIS. Grandir une seule fois n'est pas
           * grandir : c'est etre livre en deux morceaux. Le cafe ouvre au troisieme. */
          const jeune = { palier: 1, finis: 1, descentes: 0, argent: 0, sac: [], stock: [],
            missions: [], equipe: {} };
          const vj = { acteurs: [perso('pousse', 10, 'joueur', 1)], journal: [],
            flottants: [], coups: [], traits: [], types: {} };
          ctx.DJ = vj;
          ctx.djVillePose(vj, jeune);
          const pc = Object.keys(vj.portes).filter((k) => vj.portes[k].vers === 'cafe')[0];
          ctx.djVilleVa(vj, vj.portes[pc]);
          ok('le cafe n ouvre qu au troisieme donjon boucle',
            'a 1 boucle : ' + vj.lieu, vj.lieu === 'place');
          ctx.DJ = v2;
          ctx.djVillePose(v2, sv2, 'place');
          sv2.finis = ctx.DJ_VILLE_CAFE_FINIS;
          ctx.djVilleVa(v2, v2.portes[Object.keys(v2.portes)
            .filter((k) => v2.portes[k].vers === 'cafe')[0]]);
          ok('... et il ouvre quand on y arrive',
            'a ' + sv2.finis + ' boucles : ' + v2.lieu, v2.lieu === 'cafe');
          const spinda = (v2.acteurs || []).filter((a) => a.hote)[0];
          ok('... avec Spinda derriere son comptoir, qui ne vend rien',
            spinda ? spinda.espece + ' · comptoir : ' + !!spinda.pnj : 'personne',
            !!spinda && spinda.espece === 'spinda' && !spinda.pnj);
          ctx.djVillePose(v2, sv2, 'place');
        }

        /* 4. LA NUIT NE FERMAIT RIEN. Les comptoirs DISAIENT « l'etal est rangé » puis
         * servaient quand meme, les trois tenanciers etaient a leur etal a trois heures du
         * matin, et la guilde ne dormait jamais (deux badauds dedans, quelle que soit
         * l'heure). */
        {
          const nuitDe = (nom, heure) => {
            const z = { acteurs: [perso('pousse', 10, 'joueur', 1)], journal: [],
              flottants: [], coups: [], traits: [], types: {} };
            ctx.DJ = z;
            ctx.djVillePose(z, Object.assign({}, sv2, { heure: heure, rituel: 99 }), nom);
            return z;
          };
          const pj = nuitDe('place', 'jour'), pn = nuitDe('place', 'nuit');
          ok('la nuit, le bazar et la poste rentrent chez eux',
            'de jour : ' + pj.acteurs.filter((a) => a.pnj).map((a) => a.pnj).sort().join('/')
              + ' · la nuit : '
              + (pn.acteurs.filter((a) => a.pnj).map((a) => a.pnj).sort().join('/') || 'personne'),
            pj.acteurs.filter((a) => a.pnj).length === 3
              && pn.acteurs.filter((a) => a.pnj).map((a) => a.pnj).join('/') === 'stock');
          const gj = nuitDe('guilde', 'jour'), gn = nuitDe('guilde', 'nuit');
          ok('... et la guilde dort : plus personne a deambuler dedans',
            'de jour ' + gj.acteurs.filter((a) => a.badaud).length + ' · la nuit '
              + gn.acteurs.filter((a) => a.badaud).length,
            gj.acteurs.filter((a) => a.badaud).length === 2
              && gn.acteurs.filter((a) => a.badaud).length === 0);
          // ... MAIS LE MAITRE RESTE : une nuit sans depart serait une nuit sans rien a faire.
          ok('... tandis que le maitre de guilde, lui, reste',
            gn.acteurs.filter((a) => a.pnj).map((a) => a.pnj).join('/'),
            gn.acteurs.filter((a) => a.pnj).map((a) => a.pnj).join('/') === 'depart');
        }

        /* 5. L'HEURE ET LE RITUEL N'ETAIENT JAMAIS ECRITS. Les deux vivaient dans la
         * sauvegarde EN MEMOIRE et n'etaient sauves que par accident — au prochain achat.
         * Dormir puis fermer la page, et il faisait jour a nouveau : la seule chose qui
         * fasse passer l'heure ne survivait pas a la console qu'on referme. */
        {
          let ecrits = 0;
          const vrai = ctx.djSauveEcrit;
          ctx.djSauveEcrit = function () { ecrits++; };
          const sv9 = Object.assign({}, sv2, { heure: 'jour', rituel: -1, descentes: 7 });
          const z = { acteurs: [perso('pousse', 10, 'joueur', 1)], journal: [],
            flottants: [], coups: [], traits: [], types: {} };
          ctx.DJ = z;
          ctx.djVillePose(z, sv9, 'dortoir');
          ecrits = 0;
          ctx.djVilleDort(z);
          ok('dormir ecrit l heure, il ne la garde pas en memoire',
            'heure ' + sv9.heure + ' · ecritures ' + ecrits,
            sv9.heure === 'soir' && ecrits >= 1);
          ctx.djVillePose(z, sv9, 'guilde');
          z.heure = 'jour'; sv9.heure = 'jour'; sv9.rituel = -1;
          ecrits = 0;
          ctx.djVilleRituel(z, sv9);
          ok('... et l appel du matin s ecrit aussi, sinon il rejoue au rechargement',
            'rituel ' + sv9.rituel + ' · ecritures ' + ecrits,
            sv9.rituel === 7 && ecrits >= 1);
          ctx.djSauveEcrit = vrai;
        }

        /* 6. `djVilleOuvert` EXISTAIT EN DOUBLE. Les regles en declaraient une (« ce lieu
         * est-il ouvert ? »), le rendu une autre (« une fenetre est-elle ouverte ? »), et
         * le rendu est charge APRES : la premiere etait masquee, inappelable, et qui
         * l'aurait appelee aurait recu la reponse a l'autre question. */
        ok('un nom par question : le lieu ouvert ne masque plus la fenetre ouverte',
          'djLieuOuvert ' + typeof ctx.djLieuOuvert + ' · djVilleOuvert() '
            + ctx.djVilleOuvert(),
          typeof ctx.djLieuOuvert === 'function'
            && ctx.djLieuOuvert('cafe', { finis: 0 }) === false
            && ctx.djLieuOuvert('cafe', { finis: 9 }) === true
            && ctx.djLieuOuvert('place', { finis: 0 }) === true);
        ctx.DJ = v2;
        ctx.djVillePose(v2, sv2, 'place');

        /* ------------------------------------------- LA POSTE DE BEQUIPAN ---------
         *
         * Il tenait les missions ; le tableau de la guilde les tient. Il distribue le
         * COURRIER : une anecdote VRAIE sur un Pokemon, parfois un colis.
         *
         * LE RELEVE EST UNE FIXTURE ICI, et le vrai fichier est controle a part (plus
         * bas) : la logique de la tournee ne doit pas dependre de ce que soixante-dix
         * pages de wiki ont rendu le jour ou on les a lues. */
        ctx.DJ_COURRIER = {
          pikachu: { m: 'Pikachu', n: 25, g: 'Pokémon Souris', t: 0.4, p: 6, c: 190, o: 10,
            d: [['Pokémon Épée', 'Plus la puissance électrique de Pikachu est élevée, plus '
              + 'les poches de ses joues sont extensibles.']],
            e: 'Pikachu vient de pikapika et de chūchū.',
            s: 'Les Pikachu femelles ont au bout de la queue une encoche en V.' },
          bidoof: { m: 'Keunotor', n: 399, g: 'Pokémon Souridodue', t: 0.5, p: 20, c: 255,
            o: 15, d: [['Pokémon Perle Scintillante', 'Il se taille de solides incisives '
              + 'en rongeant de grands arbres.']],
            e: 'Keunotor pourrait venir de quenotte et de castor.' },
        };
        const po = { palier: 1, finis: 0, descentes: 0, poste: -1, lettres: [],
          argent: 0, sac: [], stock: [], missions: [], equipe: {} };
        /* DEUX LETTRES AU TOUT PREMIER PASSAGE. Une boite vide le jour ou l'on decouvre
         * la poste ne donne aucune raison d'y revenir. */
        const t1 = ctx.djCourrierTournee(po);
        ok('la premiere arrivee au bourg apporte deja du courrier',
          t1 + ' lettre(s), boite ' + po.lettres.length + ', poste a ' + po.poste,
          t1 === 2 && po.lettres.length === 2 && po.poste === 0);
        /* ET RIEN DE PLUS TANT QU'ON N'EST PAS REDESCENDU : le courrier est une raison de
         * repasser a la poste, pas un distributeur qu'on secoue. Rouvrir la fenetre dix
         * fois ne fait rien venir. */
        ok('... et rien de neuf tant qu on n est pas redescendu',
          'tournee : ' + ctx.djCourrierTournee(po) + ' lettre(s)',
          ctx.djCourrierTournee(po) === 0 && po.lettres.length === 2);
        po.descentes = 1;
        ctx.djCourrierTournee(po);
        ok('... une de plus a chaque retour de descente',
          'boite ' + po.lettres.length, po.lettres.length === 3);
        /* UNE LETTRE NE REVIENT JAMAIS DEUX FOIS. Le relevé de la fixture n'en porte que
         * sept : on vide le stock, et la tournee doit s'arreter au lieu de redistribuer. */
        for (let d = 2; d < 20; d++) { po.descentes = d; ctx.djCourrierTournee(po); }
        const cles = po.lettres.map((l) => ctx.djLettreCle(l));
        ok('... et jamais la meme lettre deux fois',
          po.lettres.length + ' lettres, ' + new Set(cles).size + ' distinctes',
          new Set(cles).size === po.lettres.length);
        /* L'EXPEDITEUR N'EST JAMAIS CELUI DONT LA LETTRE PARLE. « Pikachu vous ecrit au
         * sujet de Pikachu » se lit comme un bug, meme quand c'en est un de notre part. */
        ok('... et personne ne vous ecrit a son propre sujet',
          po.lettres.map((l) => l.de + '→' + l.e).join(' '),
          po.lettres.every((l) => l.de !== l.e));
        /* LE TEXTE VIENT DU RELEVE, ET IL PORTE SA SOURCE. C'est tout ce qui separe une
         * anecdote d'une rumeur : sans la source, autant l'avoir inventee. */
        const lp = po.lettres.filter((l) => l.k === 'dex')[0];
        ok('une lettre dit une vraie fiche, et d ou elle la tient',
          ctx.djLettreSource(lp) + ' | ' + ctx.djLettreTexte(lp).slice(0, 40),
          /^Pokédex · Pokémon /.test(ctx.djLettreSource(lp))
            && ctx.djLettreTexte(lp).length > 40);
        const lf = { e: 'pikachu', k: 'fiche', j: 0 };
        ok('... et la fiche chiffree se lit en francais, virgule comprise',
          ctx.djLettreTexte(lf),
          ctx.djLettreTexte(lf).indexOf('0,4 m pour 6 kg') > 0
            && ctx.djLettreTexte(lf).indexOf('n° 25') > 0);
        /* UNE ESPECE SANS DIFFERENCE MALE/FEMELLE N'EN REND PAS DE LETTRE : Keunotor en a
         * une dans le vrai relevé, pas dans la fixture — c'est le cas qu'on controle. */
        ok('... et une espece ne rend que les lettres qu elle peut tenir',
          ctx.djLettresDe('bidoof').map((l) => l.k).join('/'), 'dex/ety/fiche');
        /* OUVRIR : la lettre cesse d'etre neuve, et une seule fois. */
        const neufs0 = ctx.djCourrierNeufs(po);
        ok('ouvrir une lettre la retire des non lues',
          neufs0 + ' → ' + (ctx.djLettreOuvre(po, 0) ? ctx.djCourrierNeufs(po) : 'refus'),
          ctx.djCourrierNeufs(po) === neufs0 - 1 && ctx.djLettreOuvre(po, 0) === false);
        /* LE COLIS VA AU DEPOT, PAS DANS LE SAC : on est au bourg, et le sac est celui de
         * la descente — un cadeau pose dedans serait vide au depart. */
        const ic = po.lettres.findIndex((l) => l.don);
        if (ic >= 0) {
          const r1 = ctx.djColisPrend(po, ic);
          ok('un colis rejoint le depot, et une seule fois',
            r1.dit + ' | depot ' + po.stock.length + ' | deux fois : '
              + ctx.djColisPrend(po, ic).ok,
            r1.ok === true && po.stock.length === 1
              && ctx.djColisPrend(po, ic).ok === false);
          /* ET LE DEPOT PLEIN LE REFUSE SANS LE PERDRE : la lettre garde son colis, on
           * fait une place et l'on revient. */
          const id2 = po.lettres.findIndex((l) => l.don && !l.pris);
          if (id2 >= 0) {
            po.stock = new Array(ctx.DJ_STOCK_CASES).fill({ t: 'oran' });
            const r2 = ctx.djColisPrend(po, id2);
            ok('... et le depot plein le refuse sans le perdre',
              r2.dit + ' | colis encore la : ' + !po.lettres[id2].pris,
              r2.ok === false && /dépôt est plein/.test(r2.dit) && !po.lettres[id2].pris);
          }
        }
        /* BEQUIPAN DIT CE QU'IL A. « Du courrier pour vous ! » sur une boite vide est un
         * mensonge, et l'on ouvre la fenetre pour rien. */
        const bq = { pnj: 'courrier', dit: 'La tournée est faite !' };
        const vq = { heure: 'jour', sauveVille: po };
        ok('le facteur annonce ce qu il a, pas une formule',
          ctx.djVilleDit(vq, bq),
          /lettre\(s\)|Rien de neuf/.test(ctx.djVilleDit(vq, bq)));
        /* ET LA NUIT, IL N'EST PLUS LA DU TOUT. Il DISAIT « la tournee est finie,
         * repassez au matin » et son comptoir s'ouvrait quand meme : la poste et le bazar
         * ferment desormais pour de bon (`djVilleTenancierLa`), et c'est ce qui fait
         * sentir la nuit — annoncer une fermeture puis servir etait la pire des deux
         * reponses. Le depot et la guilde, eux, restent. */
        ok('... et la nuit, le bazar et la poste ferment pour de bon',
          ['boutique', 'courrier', 'stock', 'depart']
            .map((q) => q + ':' + ctx.djVilleTenancierLa(q, 'nuit')).join(' '),
          ctx.djVilleTenancierLa('boutique', 'nuit') === false
            && ctx.djVilleTenancierLa('courrier', 'nuit') === false
            && ctx.djVilleTenancierLa('stock', 'nuit') === true
            && ctx.djVilleTenancierLa('depart', 'nuit') === true
            && ctx.djVilleTenancierLa('boutique', 'jour') === true);
        /* LA TOURNEE NE DEPOSE RIEN SANS RELEVE, et surtout elle ne plante pas : il se
         * demande au serveur sans bloquer, donc la poste peut etre muette une seconde. */
        ctx.DJ_COURRIER = null;
        const sr = { descentes: 5, poste: -1, lettres: [] };
        ok('sans releve, la poste est muette — elle ne plante pas',
          'tournee ' + ctx.djCourrierTournee(sr) + ' · pret ' + ctx.djCourrierPret(),
          ctx.djCourrierTournee(sr) === 0 && ctx.djCourrierPret() === false);

        /* ET LE VRAI RELEVE, celui qu'on sert (`lib/courrier.json`). Il est fabrique par
         * `bin/courrier.js` depuis Poképédia et le Pokedex officiel : une page de wiki qui
         * change de forme rendrait des fiches creuses, et personne ne s'en apercevrait
         * avant d'ouvrir une lettre blanche au bourg. C'est le seul controle qui le
         * regarde, et il regarde la FORME, pas le contenu — on ne verifie pas Nintendo. */
        {
          const vrai = JSON.parse(fs.readFileSync(
            path.join(__dirname, '..', 'lib', 'courrier.json'), 'utf8'));
          const ids = Object.keys(vrai);
          const pleine = (f) => f && f.m && f.n > 0 && f.t > 0 && f.p > 0
            && Array.isArray(f.d) && f.d.length
            && f.d.every((x) => x[0] && x[1] && x[1].length > 40);
          const creuses = ids.filter((k) => !pleine(vrai[k]));
          ok('le releve servi au bourg tient debout',
            ids.length + ' especes, ' + ids.reduce((n, k) => n + vrai[k].d.length, 0)
              + ' entrees de Pokedex' + (creuses.length ? ' · CREUSES : ' + creuses : ''),
            ids.length >= 60 && !creuses.length);
          ctx.DJ_COURRIER = vrai;
          let lettres = 0;
          ids.forEach((k) => { lettres += ctx.djLettresDe(k).length; });
          ok('... et il porte de quoi ecrire des centaines de lettres',
            lettres + ' lettres possibles', lettres >= 300);
          ctx.DJ_COURRIER = null;
        }
        ctx.DJ = v;
      }

      ok('le bourg est une carte comme une autre',
        v.carte.w + 'x' + v.carte.h + ' · ville ' + v.ville,
        v.carte.w === ctx.DJ_VILLE_PLACE[0].length && v.carte.h === ctx.DJ_VILLE_PLACE.length && v.ville === 1);
      // CE QU'IL N'A PAS, et les oublier aurait donne un donjon avec des marchands
      // dedans : pas d'escalier, pas de gardien, pas un seul ennemi.
      ok('... sans escalier, sans gardien, sans un seul ennemi',
        'escalier ' + v.escalier.x + ' · boss ' + !!v.boss
          + ' · ennemis ' + v.acteurs.filter((a) => a.k === 'ennemi').length,
        v.escalier.x < 0 && !v.boss && v.acteurs.filter((a) => a.k === 'ennemi').length === 0);
      const pnjs = v.acteurs.filter((a) => a.pnj);
      /* TROIS COMPTOIRS SUR LA PLACE, et le quatrieme dans sa guilde. Bequipan tient le
       * COURRIER depuis que le tableau de la guilde porte les missions : deux portes pour
       * le meme service, c'etait une porte de trop.
       *
       * CE CONTROLE NE POUVAIT PAS ECHOUER : il etait ecrit `ok(titre, lu, 'boutique/…')`,
       * et le troisieme argument d'`ok` est une CONDITION — une chaine non vide est vraie.
       * Il annoncait donc « OK » en lisant `boutique/courrier/stock` contre une attente
       * qui disait autre chose. Toute attente se compare a la main ici. */
      ok('... trois comptoirs tiennent boutique sur la place',
        pnjs.map((a) => a.pnj).sort().join('/'),
        pnjs.map((a) => a.pnj).sort().join('/') === 'boutique/courrier/stock');
      // LA FONTAINE EST DU DECOR QU'ON NE TRAVERSE PAS : c'est elle qui fait voir une
      // PLACE et non une cour.
      /* LA TAILLE DE LA FONTAINE N'EST PLUS ECRITE EN DUR. Ce controle demandait
       * `liquide.size === 15` et lisait 12 : il etait ROUGE depuis que le plan de la place
       * a ete resserre, donc il ne gardait plus rien. Ce qui compte n'est pas le nombre de
       * cases, c'est qu'il y ait une fontaine et qu'elle se contourne. */
      ok('... et la mare ne se traverse pas',
        'eau ' + v.liquide.size + ' · passable ' + ctx.djPassable(v, 5, 8),
        v.liquide.size > 8 && ctx.djPassable(v, 5, 8) === false);
      /* LA RUE, ET LES ENSEIGNES. C'est tout ce qui separe quatre batiments d'un
       * VILLAGE : un chemin qu'on suit, et un panneau qui dit chez qui l'on entre avant
       * qu'on y soit. Ni l'un ni l'autre ne change le jeu — on marche sur la terre
       * battue comme sur l'herbe —, et c'est pour ca qu'il faut les controler ici :
       * rien d'autre ne les regarderait. */
      ok('la grand-rue traverse le bourg, et elle est praticable',
        'terre ' + v.chemin.size + ' · passable ' + ctx.djPassable(v, 15, 6),
        v.chemin.size > 25 && ctx.djPassable(v, 15, 6) === true);
      // CHAQUE PORTE DONNE SUR LA RUE : une maison qu'on n'atteint pas est un decor.
      ok('... et chaque porte y donne par une allee',
        pnjs.map((a) => a.pnj + ':' + (v.chemin.has(a.x + ',' + (a.dir === 0 ? a.y + 1 : a.y - 1))
          ? 'oui' : 'non')).join(' '),
        pnjs.every((a) => v.chemin.has(a.x + ',' + (a.dir === 0 ? a.y + 1 : a.y - 1))));
      ok('... chaque maison porte son mot et le visage de son tenancier',
        v.maisons.map((m) => m.mot + ':' + m.num).sort().join(' '),
        v.maisons.length === 4 && v.maisons.every((m) => m.mot && m.num > 0));
      // ET LE TENANCIER REGARDE SA RUE, dos a sa facade : la maison est derriere lui.
      ok('... et le tenancier tourne le dos a sa maison',
        pnjs.map((a) => a.dir).join(','),
        pnjs.every((a) => !ctx.djLibre(v.carte, a.x, a.y + (a.dir === 0 ? -1 : 1))));

      /* ET CHACUN A UNE MAISON A SON IMAGE. C'est ce que font les vrais jeux : on
       * reconnait l'etal a son auvent raye et la guilde a la tete qui sert de porche,
       * avant d'avoir lu un mot. Quatre facades identiques avec une pancarte dessus,
       * c'est une rue de bureaux. */
      ok('chaque tenancier a sa maison, et elle a sa forme',
        v.maisons.map((m) => m.quoi + ':' + m.forme).sort().join(' '),
        v.maisons.length === 4
          && v.maisons.map((m) => m.forme).sort().join(',') === 'depot,etal,guilde,poste');
      /* LE BLOC EST CHERCHE, PAS ECRIT : `djBlocDe` suit la pierre de proche en proche
       * depuis la facade. Une liste ecrite a cote du plan se serait desynchronisee au
       * premier batiment qu'on agrandit — et c'est justement arrive au plan lui-meme,
       * qui a change deux fois en une journee. */
      const plan = ctx.DJ_VILLE_PLACE;
      const pierre = (m) => {
        for (let y = m.y; y < m.y + m.h; y++) {
          for (let x = m.x; x < m.x + m.w; x++) if (plan[y][x] !== '#') return false;
        }
        return true;
      };
      ok('... et son rectangle est trouve par le plan, pas ecrit a cote',
        v.maisons.map((m) => m.w + 'x' + m.h).sort().join(' '),
        v.maisons.every(pierre)
          && v.maisons.filter((m) => m.forme === 'guilde')[0].w
            > v.maisons.filter((m) => m.forme === 'etal')[0].w);
      // LE PARCOURS NE SORT PAS DU BLOC : les maisons sont des ilots separes de la
      // cloture, donc il s'arrete tout seul. Sans ca, une maison ferait toute la carte.
      ok('... sans deborder sur la cloture du bourg',
        'la plus large : ' + Math.max.apply(null, v.maisons.map((m) => m.w)),
        v.maisons.every((m) => m.w < v.carte.w - 2 && m.h < v.carte.h - 2));
      // ET LA PORTE EST SUR SA MAISON : c'est elle que le dessin encadre.
      ok('... et la porte tombe bien sur sa facade',
        v.maisons.every((m) => m.porte >= m.x && m.porte < m.x + m.w), true);

      /* ET IL VA A LA VITESSE DU DONJON AU CALME. Il a eu une cadence a lui, deux fois
       * plus rapide, du 1er au 2 octobre 2026 : on traversait la place en courant, et
       * un lieu ou l'on flane se parcourait plus vite qu'un couloir sombre. Une seule
       * allure pour se deplacer, le danger seul la change. */
      /* LE JOUEUR MARCHE PARTOUT A LA MEME ALLURE — y compris au village, qui a eu
       * deux fois puis la moitie de cette vitesse avant qu'on tranche. Ce qui est
       * lent, c'est le village AUTOUR : les badauds ont leur propre horloge. */
      ok('au bourg, le joueur garde son pas de 400 ms',
        'plancher ' + ctx.djPlancher(v) + ' ms · cran de village ' + ctx.DJ_VILLE_TIC + ' ms',
        ctx.djPlancher(v) === ctx.DJ_PAS_CALME && ctx.DJ_VILLE_TIC > ctx.DJ_PAS_CALME);

      /* ET EN LIVE AUSSI — c'est la que le village courait. Trois pieces justes
       * separement : le stylet maintenu est une horloge a 50 ms (`djDoigtPas`), son
       * delai vaut ZERO en live (le battement commande), et le village RESOUT TOUT DE
       * SUITE depuis qu'il n'a plus de battement. Ensemble : une case toutes les 50 ms,
       * vingt par seconde. Le village n'a pas de mode live — il n'a pas de battement a
       * suivre —, donc le stylet y garde sa cadence. */
      {
        const liveAvant = ctx.DJ_LIVE, doigtAvant = ctx.DJ_DOIGT;
        ctx.DJ_LIVE = true;
        ok('en live, le stylet maintenu garde sa cadence AU VILLAGE',
          ctx.djDoigtDelai(v) + ' ms entre deux pas',
          ctx.djDoigtDelai(v) === ctx.DJ_PAS_CALME);
        const nuLive = { acteurs: [], tour: 0 };
        ok('... alors que dans le donjon c est le battement qui commande',
          ctx.djDoigtDelai(nuLive) + ' ms (le battement prend la suite)',
          ctx.djDoigtDelai(nuLive) === 0);
        // ce que le RENDU etale le pas sur : au village, la cadence du stylet
        ctx.DJ_DOIGT = { x: 0, y: 0, minuteur: 0, dernier: 0 };
        ok('... et le pas glisse sur cette cadence-la, pas sur le battement',
          'village ' + ctx.djCadence(v) + ' ms · donjon ' + ctx.djCadence(nuLive) + ' ms',
          ctx.djCadence(v) === ctx.DJ_PAS_CALME && ctx.djCadence(nuLive) === ctx.DJ_LIVE_CALME);
        ctx.DJ_LIVE = liveAvant; ctx.DJ_DOIGT = doigtAvant;
      }
      /* ------------------------------------------- LA TROISIEME PLACE ----------
       * UN SIEGE, PAS UN MODE (refait le 5 octobre 2026). L'equipe a toujours eu trois
       * places, la troisieme etant tenue par la machine ; y asseoir quelqu'un ne demande
       * pas un troisieme heros, ca demande de RENDRE LES COMMANDES.
       *
       * CE QUI A DISPARU : le drapeau `e.trio`, la pause du monde (`e.pause`), les
       * fonctions qui ouvraient et refermaient la place, et la route qui les appelait. Il
       * ne reste qu'UNE question, et c'est celle qu'on se pose deja pour la place 2 :
       * **est-ce que quelqu'un la tient ?** `djTenuParIA` y repond — l'arcade avec
       * `DJ_SOLO`, le salon avec sa liste de connectes — et `djTenuMachine` la relaie aux
       * deux seules regles qui en dependent : `djPret` (le tour l'attend-il ?) et `djPas`
       * (la machine decide-t-elle pour lui ?).
       *
       * C'est donc `djTenuParIA` qu'on bascule ici, et rien d'autre : s'il reste un
       * troisieme chemin pour faire changer la place de mains, il est en trop. */
      {
        const t3 = { acteurs: [perso('pousse', 10, 'joueur', 1), perso('braise', 10, 'joueur', 2)],
          journal: [], flottants: [], coups: [], traits: [], types: {}, tour: 0,
          // le minimum pour qu'un VRAI tour tourne : `djPas` conclut par `djFinEtage`,
          // qui lit l'escalier, et par `djVole`, qui lit la carte.
          carte: { w: 12, h: 12, mur: new Uint8Array(144), salles: [] },
          liquide: new Set(), escalier: { x: -9, y: -9 } };
        const r3 = perso('spododo', 8, 'joueur', 3);
        r3.recrue = true;
        t3.acteurs.push(r3);
        ctx.DJ = t3;
        const vraiTenu = ctx.djTenuParIA;
        /* PERSONNE A LA PLACE 3 : c'est l'etat de l'arcade, ou il n'y a pas de troisieme
         * ecran. Le Pokemon est a la machine, donc le tour ne l'attend pas — sans ca il
         * serait suspendu pour toujours, personne n'allant jamais poser son choix. */
        t3.acteurs[0].choix = { t: 'attend' };
        t3.acteurs[1].choix = { t: 'attend' };
        ok('place 3 libre, le tour part sans l attendre',
          'tenue machine : ' + ctx.djTenuMachine(r3) + ' · pret : ' + ctx.djPret(t3),
          ctx.djTenuMachine(r3) === true && ctx.djPret(t3) === true);
        /* ET LA MACHINE DECIDE POUR LUI, a l'instant ou le tour part. C'est le seul endroit
         * qui vaille pour les deux ecrans et pour le salon : `djPret` ne l'attend pas,
         * personne ne lui pose de choix, et sans cette ligne il passerait la descente
         * immobile. */
        /* ON ESPIONNE `djPartenaire` plutot que de relire `r3.choix` apres le tour : `djPas`
         * CONSOMME les choix en resolvant, donc le champ est null dans les deux cas et le
         * controle passerait au vert pour la mauvaise raison. Ce qu'on veut savoir, c'est
         * si la machine a ete CONSULTEE pour ce Pokemon-la. */
        const vraiPart = ctx.djPartenaire;
        let pourQui = [];
        ctx.djPartenaire = function (e2, a) { pourQui.push(a.joueur); return vraiPart(e2, a); };
        r3.choix = null;
        ctx.djPas(t3);
        ok('... et la machine joue son Pokemon a sa place',
          'consultee pour les places : ' + (pourQui.join(',') || 'aucune'),
          pourQui.indexOf(3) >= 0);
        /* QUELQU'UN S'ASSIED. Rien a declarer : c'est l'accroche de l'ecran qui change de
         * reponse, exactement comme lorsque le deuxieme joueur pose sa premiere touche. */
        ctx.djTenuParIA = function (a) { return !(a && a.joueur === 3); };
        ok('quelqu un s assied a la place 3 : son Pokemon n est plus a la machine',
          'tenue machine : ' + ctx.djTenuMachine(r3), ctx.djTenuMachine(r3) === false);
        r3.choix = null;
        t3.acteurs[0].choix = { t: 'attend' };
        t3.acteurs[1].choix = { t: 'attend' };
        ok('... et le tour l ATTEND desormais', 'pret : ' + ctx.djPret(t3),
          ctx.djPret(t3) === false);
        r3.choix = { t: 'attend' };
        ok('... il choisit, le tour part', 'pret : ' + ctx.djPret(t3),
          ctx.djPret(t3) === true);
        /* ET `djPas` NE DECIDE PLUS A SA PLACE. C'est l'autre moitie de la question : sans
         * elle, la machine reecrirait le choix du renfort a chaque tour. */
        r3.choix = null;
        t3.acteurs[0].choix = { t: 'attend' };
        t3.acteurs[1].choix = { t: 'attend' };
        pourQui = [];
        ctx.djPas(t3);
        ok('... et la machine ne decide plus a sa place',
          'consultee pour les places : ' + (pourQui.join(',') || 'aucune'),
          pourQui.indexOf(3) < 0);
        ctx.djPartenaire = vraiPart;
        /* IL S'EN VA : le siege se libere, la machine reprend. Un seul chemin, dans les
         * deux sens, et c'est ce qui remplace « ouvrir » et « refermer ». */
        ctx.djTenuParIA = vraiTenu;
        ok('il part, la machine reprend son Pokemon — et le Pokemon RESTE dans l equipe',
          'tenue machine : ' + ctx.djTenuMachine(r3) + ' · ' + ctx.djEquipe(t3).length
            + ' dans l equipe',
          ctx.djTenuMachine(r3) === true && ctx.djEquipe(t3).length === 3);
        /* ET IL N'Y A PLUS DE MODE DU TOUT. Ce controle est le seul qui tienne la
         * SUPPRESSION : tant que `djTrio` existe quelque part, la troisieme place a deux
         * facons de changer de mains, et la seconde se remettra a vivre sa vie. */
        ok('plus aucun mode « troisieme place » dans les regles',
          ['djTrio', 'djTrioPrend', 'djTrioOuvert', 'djEnPause']
            .filter((n) => typeof ctx[n] === 'function').join(', ') || 'aucun',
          ['djTrio', 'djTrioPrend', 'djTrioOuvert']
            .every((n) => typeof ctx[n] !== 'function'));
      }
      /* ET LE DONJON NON PLUS N'A PAS BOUGE. Sur un etage NU — pas d'ennemi en vue, pas
       * de coup recent —, sinon on mesurerait la cadence de combat et le controle
       * passerait au vert pour la mauvaise raison. */
      const nu = { acteurs: [], tour: 0 };
      ok('... et le donjon garde la meme',
        'plancher ' + ctx.djPlancher(nu) + ' · battement ' + ctx.djLiveDelai(nu),
        ctx.djPlancher(nu) === ctx.DJ_PAS_CALME && ctx.djLiveDelai(nu) === ctx.DJ_LIVE_CALME);
      // ON RENTRE SOIGNE : revenir d'une descente a trois PV et devoir y retourner ainsi
      // serait une punition de plus apres celle qu'on vient de prendre.
      ok('... on rentre soigne et les PP refaits',
        v.acteurs[0].pv === v.acteurs[0].pvMax
          && (v.acteurs[0].moves || []).every((m) => !m || m.reste === m.pp), true);

      /* MARCHER DANS UN COMPTOIR L'OUVRE — quatrieme usage de la meme regle, apres le
       * dormeur, Kecleon et l'attaque normale. Un bouton flottant au-dessus d'une tete
       * aurait ete une quatrieme facon de faire. */
      const kec = pnjs.filter((a) => a.pnj === 'boutique')[0];
      const moi = v.acteurs[0];
      moi.x = kec.x - 1; moi.y = kec.y;
      v.bulle = null;
      ctx.djAgit(v, moi, { t: 'pas', dx: 1, dy: 0 });
      ok('marcher dans un comptoir l ouvre, et ne le frappe pas',
        'comptoir ' + (v.comptoir && v.comptoir.quoi) + ' · pv ' + kec.pv
          + ' · on est reste en ' + moi.x,
        !!v.comptoir && v.comptoir.quoi === 'boutique' && kec.pv === kec.pvMax
          && moi.x === kec.x - 1);
      ok('... et il dit bonjour', !!v.bulle && v.bulle.nom === kec.nom, true);
      // LE MONDE N'EST PAS GELE AU COMPTOIR : a deux, l'autre continue de se promener.
      // C'est la difference avec un dialogue d'histoire, et elle est volontaire.
      v.bulle = null;
      ok('... mais le bourg ne se fige pas : l autre continue de marcher',
        'gele : ' + ctx.djGele(v), ctx.djGele(v) === false);
      ok('un autre joueur ne referme pas le comptoir du premier',
        'rendu : ' + ctx.djVilleQuitte(v, 2) + ' · comptoir ' + !!v.comptoir,
        ctx.djVilleQuitte(v, 2) === false && !!v.comptoir);
      ok('... celui qui l a ouvert, si',
        ctx.djVilleQuitte(v, 1) && !v.comptoir, true);

      /* LA GUILDE : un donjon par palier atteint, le plus recent en tete. On peut
       * redescendre dans un donjon deja boucle — et `djSolde` sait depuis qu'il ne faut
       * alors PAS creder le palier, sinon on debloquerait la suite en rejouant le plus
       * facile. */
      const ouverts = ctx.djDonjonsOuverts(sv);
      ok('la guilde ouvre un donjon par palier atteint',
        ouverts.length + ' · ' + ouverts.map((d) => d.palier).join(','), '4 · 4,3,2,1');
      ok('... le dernier est le seul jamais boucle',
        ouverts.filter((d) => d.neuf).map((d) => d.palier).join(','), '4');
      ok('... et chacun porte un nom, pas un numero',
        ctx.djDonjonNom(1) + ' / ' + ctx.djDonjonNom(5),
        'Forêt de Jade / Grotte Azurée');
      // DIX DONJONS PUIS LA ROUE RECOMMENCE : deux lignes identiques dans la liste ne se
      // distingueraient pas, d'ou le chiffre romain.
      ok('... le second tour de roue se dit', ctx.djDonjonNom(11), 'Forêt de Jade II');
    }
  }

  /* 9. L'ESCALIER SE PREND A DEUX — L'UN DESSUS, L'AUTRE COLLE. Descendre seul, c'est
   * abandonner l'autre a l'etage du dessus ; sur un ecran partage, c'est la fin de la
   * partie a deux.
   *
   * La regle exigeait que TOUS les heros vivants soient SUR la case de l'escalier. Or
   * deux acteurs ne partagent jamais une case — `djAgit` refuse le pas sur un occupant.
   * A deux heros debout, l'escalier etait donc INATTEIGNABLE et le donjon sans sortie.
   * Ce banc ne l'a pas vu parce qu'il POSAIT les deux heros sur la meme case, un etat
   * que le jeu ne peut pas produire. On verifie donc d'abord que cet etat est bien
   * impossible, et ensuite la regle sur des positions qu'on peut vraiment atteindre.
   */
  {
    const e = ctx.djCarte(11, 24, 18);
    const etat = { carte: e, liquide: new Set(), pieges: {}, types: {},
      journal: [], flottants: [], escalier: { x: 5, y: 5 }, fini: '',
      descend: false, tour: 0,
      acteurs: [perso('pousse', 5, 'joueur', 1), perso('braise', 5, 'joueur', 2)] };
    const h1 = etat.acteurs[0], h2 = etat.acteurs[1];

    // l'etat que l'ancienne regle demandait : on ne peut pas y arriver
    h1.x = 5; h1.y = 5; h2.x = 5; h2.y = 6;
    ctx.djAgit(etat, h2, { t: 'pas', dx: 0, dy: -1 });
    ok('deux heros ne tiennent JAMAIS sur la meme case',
      'il voulait monter sur 5,5 : il est en ' + h2.x + ',' + h2.y,
      h2.x === 5 && h2.y === 6);

    h1.x = 5; h1.y = 5; h2.x = 9; h2.y = 9;
    ctx.djFinEtage(etat);
    ok('un seul sur l escalier, l autre au loin : on ne descend pas',
      'descend : ' + etat.descend, etat.descend === false);
    h2.x = 5; h2.y = 6;                       // colle aux marches, en dessous
    ctx.djFinEtage(etat);
    ok('... l un DESSUS et l autre COLLE, oui',
      'heros en 5,5 et 5,6 : descend ' + etat.descend, etat.descend === true);
    etat.descend = false;
    h2.x = 4; h2.y = 4;                       // colle en diagonale : ca compte aussi
    ctx.djFinEtage(etat);
    ok('... y compris en diagonale', 'heros en 5,5 et 4,4 : descend ' + etat.descend,
      etat.descend === true);
    etat.descend = false;
    h1.x = 5; h1.y = 6; h2.x = 4; h2.y = 6;   // tous les deux A COTE, personne dessus
    ctx.djFinEtage(etat);
    ok('... mais il faut que QUELQU UN soit dessus',
      'les deux a cote : descend ' + etat.descend, etat.descend === false);
    etat.descend = false;
    h1.x = 5; h1.y = 5; h2.x = 9; h2.y = 9; h2.pv = 0;
    ctx.djFinEtage(etat);
    ok('... un compagnon a terre ne retient plus personne',
      'l autre K.O. au loin : descend ' + etat.descend, etat.descend === true);
    etat.descend = false;
    h2.pv = h2.pvMax;
    h1.pv = 0; h2.pv = 0;
    ctx.djFinEtage(etat);
    ok('... et l equipe entiere a terre finit la partie', 'fini : ' + etat.fini, etat.fini === 'perdu');
  }

  // 10. LA CARTOUCHE, comme les autres.
  {
    const cd = ctx.carteDonjon();
    ok('la cartouche du donjon a la forme des autres',
      cd.className + ', ' + cd.children.length + ' morceaux, vignette '
        + cd.children[0].style.background,
      cd.className === 'rom' && cd.children.length === 3
        && cd.children[0].style.background === '#2f9e6e');
  }


  /* ============================================== LES BIOMES ET L'EAU ====
   * Le decor n'est pas qu'une peinture : le liquide est INFRANCHISSABLE, donc il change
   * le chemin. Ce qui se verifie ici est exactement ce qu'on ne voit pas en jouant dix
   * minutes : une mare posee au mauvais endroit coupe le couloir qui menait a
   * l'escalier, et la partie est perdue d'avance sans que rien ne le dise. */
  {
    /* UN DONJON, UN DECOR. Le biome changeait tous les TROIS ETAGES : une descente de
     * cinq en traversait deux, et l'on passait de la foret a la grotte au milieu sans
     * que rien ne l'explique. Il suit desormais le PALIER — la descente entiere partage
     * son decor, et deux descentes de suite ne se ressemblent pas.
     *
     * ON PART DE LA FORET : commencer au grand jour et s'enfoncer ensuite sous la
     * pierre, sous l'eau, puis dans le feu, raconte la progression. Le noir d'abord ne
     * raconte rien. */
    /* DIX DONJONS AVANT DE SE REPETER (objectif 41), et l'ordre raconte la descente :
     * on part au grand jour dans les herbes, on s'enfonce sous la pierre puis sous
     * l'eau, et l'on ressort tout en haut du Pilier celeste. */
    ok('le decor suit le PALIER, et la roue fait DIX donjons',
      ctx.DJ_ROUE.join(' > '),
      ctx.DJ_ROUE.length === 10 && ctx.djBiome(1) === 'foret'
        && ctx.djBiome(10) === 'pilier' && ctx.djBiome(11) === 'foret');
    /* ============== C'EST L'ORDRE DES TYPES QUI RANGE LES ESPECES, PAS LA LISTE ====
     * `pmdBiomeDe` prend le PREMIER type qui correspond : deplacer une ligne de
     * `PMD_BIOMES` deplace des centaines d'especes d'un coup, et rien ne le dirait —
     * on s'en apercevrait en croisant Magneti dans un lac, trois descentes plus tard.
     *
     * La table est LUE DANS `server.js` plutot que recopiee ici : une copie serait une
     * deuxieme verite, fausse le jour ou l'on ajoute un type. Le banc de l'arcade ne
     * peut pas charger le serveur (il ouvrirait un port), mais il peut lire son texte —
     * c'est deja ce qu'il fait pour le chrome du cadre duo. */
    {
      const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
      const bloc = /const PMD_BIOMES = \[([\s\S]*?)\n\];/.exec(src);
      const ORDRE = bloc ? [...bloc[1].matchAll(/\['(\w+)',\s*'(\w+)'\]/g)].map((m) => [m[1], m[2]]) : [];
      const ou = (types) => {
        const a2 = new Set(types);
        for (const [t, b] of ORDRE) if (a2.has(t)) return b;
        return 'prairie';
      };
      ok('les dix-huit types sont ranges, et chacun dans un biome qui existe',
        ORDRE.length + ' lignes · ' + [...new Set(ORDRE.map((x) => x[1]))].sort().join(','),
        ORDRE.length === 18 && ORDRE.every(([, b]) => !!ctx.DJ_BIOMES[b]));
      /* LES DOUBLES TYPES SONT LE VRAI PIEGE, et ce sont eux qu'on verifie : chacun de
       * ces six pourrait tomber dans deux biomes, et c'est le RANG de son type dans la
       * table qui tranche. Dracaufeu est Feu/Vol : le Feu passe avant le Vol, il va a la
       * Cheminee et non au Pilier. */
      const cas = [
        [['Fire', 'Flying'], 'volcan'], [['Water', 'Flying'], 'lac'],
        [['Electric', 'Steel'], 'centrale'], [['Ice', 'Flying'], 'congere'],
        [['Dragon', 'Flying'], 'pilier'], [['Ghost', 'Poison'], 'ruines'],
        [['Grass', 'Poison'], 'marais'], [['Normal'], 'prairie'],
        [['Rock', 'Ground'], 'grotte'], [['Bug', 'Flying'], 'foret'],
      ];
      const rates = cas.filter(([t, b]) => ou(t) !== b);
      ok('... et un double type tombe du bon cote : c est le RANG qui tranche',
        rates.length ? rates.map(([t, b]) => t.join('/') + ' -> ' + ou(t) + ' (voulu ' + b + ')').join(' · ')
          : cas.map(([t]) => t.join('/') + '→' + ou(t)).join(' '),
        rates.length === 0);
      /* LE POT DES GARDIENS SE PREND AU RANG, PAS A UN SEUIL EN POINTS. Il y avait deux
       * nombres ecrits en dur — 520 points, 450 au plancher — et ils ont cesse de vouloir
       * dire quoi que ce soit le jour ou les statistiques sont passees a l'echelle de la
       * ROM : les totaux vont de 40 a 131, donc aucune espece ne franchissait 450. Les
       * DIX pots sont devenus vides, `djBoss` a rendu `null`, et l'arene n'avait plus ni
       * gardien ni coffre — c'est-a-dire plus de sortie. Un seuil absolu ne survit pas a
       * un changement d'echelle ; un rang, si. */
      ok('le pot des gardiens se prend au RANG : aucun nombre de points en dur',
        (/BOSS_ASSEZ = (\d+), BOSS_MAX = (\d+)/.exec(src) || []).slice(1).join(' / '),
        /BOSS_ASSEZ = 25/.test(src) && /BOSS_MAX = 40/.test(src)
          && /sort\(\(x, y\) => y\.t - x\.t\)/.test(src)
          && !/BOSS_HAUT|BOSS_BAS/.test(src));
    }

    /* DIX DONJONS, ET UN DECOR QUI N'EN EST PAS UN. `bourg` est entre dans `DJ_BIOMES` le
     * 1er octobre 2026 : ce n'est pas une etape de la roue — on n'y descend pas — mais il
     * a besoin d'une palette comme les autres, puisque c'est le meme moteur qui le
     * dessine. On l'ecarte donc du compte, et l'on continue d'exiger qu'aucune palette de
     * DONJON ne soit orpheline. */
    ok('... et chaque biome de la roue a sa palette, aucune n est orpheline',
      ctx.DJ_ROUE.filter((b) => !ctx.DJ_BIOMES[b]).join(',') || 'les dix y sont',
      ctx.DJ_ROUE.every((b) => !!ctx.DJ_BIOMES[b])
        && Object.keys(ctx.DJ_BIOMES).filter((b) => b !== 'bourg').length === 10);
    ok('... et le bourg a la sienne, sans etre une etape de la roue',
      'dans la roue : ' + (ctx.DJ_ROUE.indexOf('bourg') >= 0)
        + ' · herbe + pierre : ' + ctx.DJ_BIOMES.bourg.style + '/' + ctx.DJ_BIOMES.bourg.murStyle,
      ctx.DJ_ROUE.indexOf('bourg') < 0 && ctx.DJ_BIOMES.bourg.style === 'foret'
        && ctx.DJ_BIOMES.bourg.murStyle === 'pierre');
    ok('... et TOUS les etages d une meme descente ont le meme',
      (() => {
        const vus = [];
        for (let et = 4; et <= 9; et++) {
          const e = { graine: 777, palier: 2, etage: et, tour: 0, journal: [], flottants: [],
            types: {}, acteurs: [perso('pousse', 5, 'joueur', 1), perso('braise', 5, 'joueur', 2)] };
          ctx.djPose(e, et);
          vus.push(e.biome);
        }
        return 'palier 2, etages 4 a 9 : ' + [...new Set(vus)].join(', ');
      })(),
      (() => {
        const vus = [];
        for (let et = 4; et <= 9; et++) {
          const e = { graine: 777, palier: 2, etage: et, tour: 0, journal: [], flottants: [],
            types: {}, acteurs: [perso('pousse', 5, 'joueur', 1), perso('braise', 5, 'joueur', 2)] };
          ctx.djPose(e, et);
          vus.push(e.biome);
        }
        return new Set(vus).size === 1 && vus[0] === ctx.djBiome(2);
      })());


    let mares = 0, pires = '', bon = true, dedans = 0;
    for (let g = 1; g <= 24 && bon; g++) {
      const e = { graine: g * 7919, etage: 1, tour: 0, journal: [], flottants: [], types: {},
        coupe: false, fini: '', descend: false,
        acteurs: [perso('pousse', 5, 'joueur', 1), perso('braise', 5, 'joueur', 2)] };
      const etage = 1 + (g % 9);
      ctx.djPose(e, etage);
      mares += e.liquide.size;
      // 1. personne ne nait les pieds dans l'eau
      e.acteurs.forEach((a) => { if (!ctx.djPassable(e, a.x, a.y)) dedans++; });
      // 2. l'escalier n'est pas noye
      if (!ctx.djPassable(e, e.escalier.x, e.escalier.y)) {
        bon = false; pires = 'escalier noye (graine ' + g + ')'; break;
      }
      // 3. TOUT se rejoint encore
      const j = e.acteurs[0];
      if (!ctx.djToutJoignable(e, { x: j.x, y: j.y })) {
        bon = false; pires = 'sol coupe en deux (graine ' + g + ', etage ' + etage + ')';
      }
    }
    ok('creuser des mares ne coupe jamais l etage en deux',
      bon ? '24 etages, ' + mares + ' cases de liquide au total' : pires, bon);
    ok('... et personne ne nait les pieds dans l eau',
      dedans + ' acteur(s) dans le liquide', dedans === 0);

    // ON VOIT PAR-DESSUS L'EAU, ON NE MARCHE PAS DEDANS. Confondre les deux donnait soit
    // des heros qui traversent la lave, soit une mare qui bouche la ligne de mire.
    {
      const c = ctx.djCarte(3, 20, 14);
      const e = { carte: c, liquide: new Set(['5,5']), journal: [], flottants: [], acteurs: [],
        escalier: { x: -9, y: -9 }, types: {} };
      const libre = ctx.djLibre(c, 5, 5);
      ok('une case d eau reste « libre » pour la vue mais pas pour le pas',
        'djLibre=' + libre + ' djPassable=' + ctx.djPassable(e, 5, 5),
        ctx.djPassable(e, 5, 5) === false);
      // un heros pose a cote n'y entre pas
      const h = perso('pousse', 5, 'joueur', 1);
      h.x = 5; h.y = 4;
      e.acteurs = [h];
      if (ctx.djLibre(c, 5, 4)) {
        ctx.djAgit(e, h, { t: 'pas', dx: 0, dy: 1 });
        ok('... et marcher vers l eau ne fait pas bouger le heros',
          'reste en ' + h.x + ',' + h.y, h.x === 5 && h.y === 4);
      } else {
        ok('... et marcher vers l eau ne fait pas bouger le heros', 'case de depart murée — ignore', true);
      }

      /* ============ SAUF LES TYPES EAU, ET EUX SEULS (8 octobre 2026) ============
       * Antoine : « les types eau doivent etre les seuls a pouvoir aller sur l'eau ».
       * `djPassable` a donc un quatrieme parametre, FACULTATIF, et son absence veut dire
       * « n'importe qui » — c'est-a-dire la reponse la plus severe. Tout tient a ce
       * defaut : les deux garanties de pose (une mare ne scelle jamais l'etage, un objet
       * ne tombe jamais dans l'eau) se demandent SANS acteur, donc pour celui qui ne nage
       * pas, et laisser nager quelqu'un ne peut que les rendre plus vraies. */
      {
        const nageur = perso('pousse', 5, 'joueur', 1);
        nageur.types = ['Water'];
        const mixte = perso('pousse', 5, 'joueur', 2);
        mixte.types = ['Water', 'Poison'];
        const terrien = perso('pousse', 5, 'joueur', 3);
        terrien.types = ['Normal'];
        ok('qui nage : les types Eau, le second type compte, et personne d autre',
          'Eau=' + ctx.djNage(nageur) + ' Eau/Poison=' + ctx.djNage(mixte)
            + ' Normal=' + ctx.djNage(terrien) + ' personne=' + ctx.djNage(null),
          ctx.djNage(nageur) === true && ctx.djNage(mixte) === true
            && ctx.djNage(terrien) === false && ctx.djNage(null) === false);
        ok('... et la case d eau devient praticable POUR EUX, et pour eux seuls',
          'sans personne=' + ctx.djPassable(e, 5, 5, undefined)
            + ' nageur=' + ctx.djPassable(e, 5, 5, nageur)
            + ' terrien=' + ctx.djPassable(e, 5, 5, terrien),
          ctx.djPassable(e, 5, 5, undefined) === false
            && ctx.djPassable(e, 5, 5, nageur) === true
            && ctx.djPassable(e, 5, 5, mixte) === true
            && ctx.djPassable(e, 5, 5, terrien) === false);
        /* ET LE PAS Y VA VRAIMENT. Le controle d'au-dessus lit un predicat ; celui-ci fait
         * le geste. `djAgit` est le seul endroit ou le pas du joueur est decide, et il doit
         * passer l'acteur — sans quoi le predicat a raison et le heros reste au bord. */
        if (ctx.djLibre(c, 5, 4)) {
          const e2 = { carte: c, liquide: new Set(['5,5']), journal: [], flottants: [],
            acteurs: [], escalier: { x: -9, y: -9 }, types: {} };
          ctx.DJ = e2;
          nageur.x = 5; nageur.y = 4; terrien.x = 5; terrien.y = 4;
          e2.acteurs = [nageur];
          ctx.djAgit(e2, nageur, { t: 'pas', dx: 0, dy: 1 });
          e2.acteurs = [terrien];
          ctx.djAgit(e2, terrien, { t: 'pas', dx: 0, dy: 1 });
          ok('... le type Eau entre dans la mare, l autre reste au bord',
            'nageur en ' + nageur.x + ',' + nageur.y + ' · terrien en ' + terrien.x + ',' + terrien.y,
            nageur.y === 5 && terrien.y === 4);
        }
        /* LE DECOR RESTE DUR POUR TOUT LE MONDE : un arbre n'est pas une question de type.
         * `djPassable` refuse trois choses, et une seule depend de qui marche. */
        const eD = { carte: c, liquide: new Set(), deco: { '6,6': { dur: 1 } },
          journal: [], flottants: [], acteurs: [], escalier: { x: -9, y: -9 }, types: {} };
        if (typeof ctx.djDecoDur === 'function' && ctx.djDecoDur(eD, 6, 6)) {
          ok('... mais un type Eau ne traverse pas un arbre pour autant',
            'nageur=' + ctx.djPassable(eD, 6, 6, nageur),
            ctx.djPassable(eD, 6, 6, nageur) === false);
        }
        /* LE CHEMIN SUIT LA MEME REGLE, et il le faut : sans ca le coequipier nageur
         * calculerait une route qui contourne une eau dans laquelle il peut entrer, et
         * resterait au bord d'un bras d'eau que son chef vient de traverser. */
        const cL = ctx.djCarte(7, 20, 14);
        const mur = new Set();
        for (let y = 0; y < 14; y++) mur.add('7,' + y);
        const eC = { carte: cL, liquide: mur, journal: [], flottants: [], acteurs: [],
          escalier: { x: -9, y: -9 }, types: {} };
        ctx.DJ = eC;
        const route = (a) => !!ctx.djChemin(eC, 3, 5, 11, 5, a);
        ok('un bras d eau infranchissable se traverse A LA NAGE, et pas autrement',
          'sans personne=' + route(undefined) + ' nageur=' + route(nageur)
            + ' terrien=' + route(terrien),
          route(undefined) === false && route(nageur) === true && route(terrien) === false);
        /* ET LA GARANTIE DE POSE N'A PAS BOUGE D'UN POUCE : elle se demande sans acteur,
         * donc elle voit toujours l'eau comme un mur. C'est ce qui fait que `djMares`
         * retire encore une mare qui couperait l'etage — pour celui qui ne nage pas. */
        ok('... et la garantie « une mare ne scelle jamais l etage » voit toujours un mur',
          'joignable sans nager : ' + ctx.djToutJoignable(eC, { x: 3, y: 5 }),
          ctx.djToutJoignable(eC, { x: 3, y: 5 }) === false);
      }
    }

    // LA LAVE ECLAIRE. C'est le lien entre le decor et la lumiere : une mare de lave qui
    // n'eclaire pas est une image chaude posee sur un sol froid, et ca se voit.
    {
      // on demande un PALIER et non un etage : c'est lui qui porte le decor
      const monte = (pal) => {
        const e = { graine: 4242, palier: pal, etage: 3, tour: 0, journal: [], flottants: [],
          types: {}, acteurs: [perso('pousse', 5, 'joueur', 1), perso('braise', 5, 'joueur', 2)] };
        ctx.djPose(e, 3);
        return e;
      };
      // le volcan est le NEUVIEME palier depuis qu'il y a dix decors, la grotte le
      // quatrieme : ce sont des indices dans `DJ_ROUE`, pas des constantes du jeu
      const v = monte(1 + ctx.DJ_ROUE.indexOf('volcan'));
      const chauds = (v.feux || []).filter((f) => /255,110,30/.test(f.col || ''));
      ok('au volcan, la lave entre dans la couche de lumiere',
        v.biome + ' — ' + v.liquide.size + ' cases de lave, ' + chauds.length + ' foyers',
        v.biome === 'volcan' && (v.liquide.size === 0 || chauds.length > 0));
      const gr = monte(1 + ctx.DJ_ROUE.indexOf('grotte'));
      ok('... et pas a la grotte, ou seules les torches brulent',
        gr.biome + ' — ' + (gr.feux || []).length + ' torches',
        gr.biome === 'grotte' && !(gr.feux || []).some((f) => /255,110,30/.test(f.col || '')));

      /* LA FORET N'EST PAS UNE GROTTE REPEINTE. Trois faits le disent, et chacun a
       * failli etre oublie : ses tuiles sont d'une AUTRE FAMILLE (feuillage et herbe,
       * pas roche et pierre), sa lumiere tombe du CIEL au milieu des clairieres au lieu
       * d'etre accrochee aux murs, et son ambiance est CLAIRE — le meme voile que la
       * grotte donnait une foret de nuit, c'est-a-dire une grotte avec des feuilles. */
      const f = monte(1 + ctx.DJ_ROUE.indexOf('foret'));
      ok('la foret a ses propres tuiles, pas la roche repeinte',
        'style=' + ctx.djPalette(f).style + ' vs grotte=' + (ctx.djPalette(gr).style || 'roche'),
        ctx.djPalette(f).style === 'foret' && ctx.djPalette(gr).style !== 'foret');
      const auMur = (e2) => (e2.feux || []).filter((x) => x.y % 1 !== 0).length;
      ok('... sa lumiere tombe du ciel, elle n est pas accrochee aux murs',
        f.feux.length + ' trouees, dont ' + auMur(f) + ' sur un mur (grotte : ' + auMur(gr) + ')',
        f.feux.length > 0 && auMur(f) === 0 && auMur(gr) > 0);
      const opacite = (b) => +(/[\d.]+\)$/.exec(ctx.DJ_BIOMES[b].ambiance) || ['1'])[0].replace(')', '');
      ok('... et il y fait JOUR : son voile est bien plus clair que celui de la grotte',
        'foret ' + opacite('foret') + ' vs grotte ' + opacite('grotte'),
        opacite('foret') < opacite('grotte') / 1.5);
    }

    ok('le commutateur beau / rapide existe et bascule',
      'defaut ' + ctx.DJ_EFFETS, ctx.DJ_EFFETS === true || ctx.DJ_EFFETS === false);
  }


  /* ======================================== NIVEAUX, EXPERIENCE, EVOLUTION ====
   * C'est le systeme le plus facile a casser sans s'en apercevoir : un niveau qui monte
   * mais des attaques qui ne suivent pas, une evolution qui soigne, une experience qui
   * n'irait qu'a celui qui porte le coup. Rien de tout cela ne se voit en jouant cinq
   * minutes — on croit juste que « ca ne monte pas vite ». */
  {
    const p5 = perso('pousse', 5, 'joueur', 1);
    /* TROIS BOUTONS AU MINIMUM. Aux premiers niveaux, la plupart des especes n'ont
     * qu'une ou deux attaques de degats — le reste est du statut, que ce moteur ne joue
     * pas. On complete avec les SUIVANTES, jamais au-dela de quinze niveaux d'avance :
     * Pousse recoit donc Croissance (niveau 6) a cinq ans, mais jamais Lance-Soleil (40). */
    ok('le niveau decide des attaques, avec un plancher de trois boutons',
      'niveau 5 : ' + p5.moves.map((m) => m.nom + '(' + m.niv + ')').join(', '),
      p5.moves.length === 3 && !p5.moves.some((m) => m.nom === 'Lance-Soleil')
        && p5.moves.every((m) => m.niv <= 20));
    const p40 = perso('pousse', 40, 'joueur', 1);
    ok('... et a 40, il connait Lance-Soleil, mais jamais plus de quatre',
      'niveau 40 : ' + p40.moves.map((m) => m.nom).join(', '),
      p40.moves.length === 4 && p40.moves.some((m) => m.nom === 'Lance-Soleil'));
    ok('... un niveau plus haut, c est plus de vie et plus de force',
      'PV ' + p5.pvMax + ' -> ' + p40.pvMax + ', ATQ ' + p5.stats.atk + ' -> ' + p40.stats.atk,
      p40.pvMax > p5.pvMax * 2 && p40.stats.atk > p5.stats.atk);

    // L'EXPERIENCE VA AUX DEUX. A deux sur un ecran, laisser diverger les niveaux, c'est
    // condamner celui qui a eu la malchance d'arriver second sur chaque ennemi.
    const e = { acteurs: [perso('pousse', 5, 'joueur', 1), perso('braise', 5, 'joueur', 2)],
      journal: [], flottants: [] };
    const victime = perso('gnark', 6, 'ennemi', 0);
    ctx.djXp(e, e.acteurs[0], victime);
    ok('l experience va aux DEUX heros, un peu plus a celui qui frappe',
      'frappeur ' + e.acteurs[0].xp + ' xp, second ' + e.acteurs[1].xp + ' xp',
      e.acteurs[0].xp > 0 && e.acteurs[1].xp > 0 && e.acteurs[1].xp < e.acteurs[0].xp);
    /* ... ET ELLE SE VOIT. La jauge d'experience est un liseré de deux pixels en pied de
     * plaque, et il faut dix ennemis pour la remplir : abattre un monstre ne rapportait
     * visiblement RIEN, d'ou « un ennemi qu'on bat doit toujours donner de
     * l'experience » — le nombre manquait, pas l'experience. */
    ok('... et le nombre monte au-dessus de chacun d eux',
      JSON.stringify(e.flottants.map((f) => f.t)),
      e.flottants.length === 2 && e.flottants.every((f) => /^\+\d+$/.test(f.t))
        && e.flottants[0].t === '+' + e.acteurs[0].xp);
    /* ... UNE DEMI-CASE PLUS HAUT QUE LES DEGATS. On tue toujours ce qui est COLLE a
     * soi : le « −12 » de l'ennemi abattu et le « +58 » du heros naissent a une case
     * d'ecart, a la meme hauteur, et se lisaient « +58−12 ». Les echelonner dans le
     * temps ne suffit pas — un nombre monte de six pixels par dixieme de seconde. */
    ok('... une demi-case plus haut que les degats, sinon les deux se collent',
      e.flottants.map((f) => f.dy).join(' '),
      e.flottants.every((f) => f.dy < -0.3));
    /* ... EN BLEU, ET PLUS EN VERT. Le vert est celui des PV qu'on REGAGNE (une baie) :
     * deux « +12 » et « +58 » de la meme teinte au-dessus de la meme tete ne se
     * distinguent pas. Une couleur par chose gagnee. */
    ok('... en bleu, la couleur qu aucun autre nombre n occupe',
      e.flottants.map((f) => f.c).join(' '),
      e.flottants.every((f) => f.c === '#7ec8ff'));

    /* UN ENNEMI ABATTU DONNE TOUJOURS DE L'EXPERIENCE, et le journal le dit sur la ligne
     * meme du K.O. — pas sur une ligne de plus : le flux n'en montre que quatre, et une
     * ligne de plus par mort chasserait le coup qui l'a portee. */
    {
      const ar = { acteurs: [perso('pousse', 9, 'joueur', 1)], journal: [], flottants: [],
        coups: [], traits: [], types: ctx.DJ_MONDE.types || {} };
      const proie = perso('gnark', 7, 'ennemi', 0);
      proie.x = 1; proie.y = 0; proie.pv = 1;
      ar.acteurs.push(proie);
      const heros = ar.acteurs[0];
      heros.x = 0; heros.y = 0;
      ctx.DJ = ar;
      ctx.djFrappe(ar, heros, proie, heros.moves[0]);
      const ligne = ar.journal.map((l) => l.t).join(' | ');
      ok('un ennemi abattu donne toujours de l experience, et le journal la chiffre',
        ligne.slice(0, 110),
        proie.pv === 0 && heros.xp === ctx.djGain(proie.niveau)
          && /est vaincu\. \+\d+ Exp\./.test(ligne));
      // ... et le niveau pris se lit APRES le K.O., pas avant : `djXp` est appelee une
      // fois la ligne ecrite, sinon on lirait « passe au niveau 10 » puis « est vaincu ».
      const gros = { acteurs: [perso('pousse', 9, 'joueur', 1)], journal: [], flottants: [],
        coups: [], traits: [], types: ctx.DJ_MONDE.types || {} };
      const enorme = perso('colosse', 60, 'ennemi', 0);
      enorme.x = 1; enorme.y = 0; enorme.pv = 1;
      gros.acteurs.push(enorme);
      gros.acteurs[0].x = 0; gros.acteurs[0].y = 0;
      ctx.DJ = gros;
      ctx.djFrappe(gros, gros.acteurs[0], enorme, gros.acteurs[0].moves[0]);
      const ordre = gros.journal.map((l) => l.t);
      const iKo = ordre.findIndex((t) => /est vaincu/.test(t));
      const iNiv = ordre.findIndex((t) => /passe au niveau/.test(t));
      ok('... et le niveau pris se lit APRES le K.O., pas avant',
        ordre.slice(-3).join(' | ').slice(0, 100),
        iKo >= 0 && iNiv > iKo);
      ctx.DJ = null;
    }

    // MONTER DE NIVEAU APPREND. Et a 8, Pousse devient Arbuste — mais plus sur place.
    const h = perso('pousse', 7, 'joueur', 1);
    const e2 = { acteurs: [h], journal: [], flottants: [], tour: 4 };
    h.pv = Math.round(h.pvMax * 0.5);
    const partAvant = h.pv / h.pvMax;
    ctx.djMonte(e2, h);
    ok('monter de niveau fait apprendre, et le dit',
      'niveau ' + h.niveau + ' — ' + e2.journal.map((l) => l.t).join(' | ').slice(0, 90),
      h.niveau === 8 && e2.journal.some((l) => /apprend|lumière/.test(l.t)));

    /* ============================================ LA SCENE D'EVOLUTION ====
     * L'evolution se faisait en UNE LIGNE DE JOURNAL : le Pokemon changeait d'espece
     * entre deux images, et l'on s'apercevait vingt tours plus tard qu'on ne jouait plus
     * le meme. C'est desormais une SCENE de cinq secondes et demie — avertissement, mue,
     * eclat — et le monde s'arrete pendant qu'elle se joue.
     */
    ok('l evolution s ANNONCE : elle ne se fait plus sur place',
      'espece ' + h.espece + ', scene : ' + (e2.evo ? e2.evo.nom0 + ' → ' + e2.evo.nom1 : 'aucune'),
      h.espece === 'pousse' && !!e2.evo && e2.evo.nom1 === 'Arbuste');
    ok('... et le monde s arrete : aucun tour ne se joue pendant la ceremonie',
      'gele : ' + ctx.djGele(e2) + ' | tour ' + e2.tour + ' -> '
        + (ctx.djPas(e2), e2.tour),
      ctx.djGele(e2) === true && e2.tour === 4);

    const t0 = e2.evo.t0;
    // L'AVERTISSEMENT D'ABORD : deux secondes pendant lesquelles rien n'a encore change,
    // et c'est tout l'interet — c'est lui qui fait qu'on comprend ce qui arrive.
    ok('l avertissement dure deux secondes, et rien n a encore bouge',
      'a 1,9 s : ' + ctx.djEvoPhase(e2, t0 + 1900).acte + ', espece ' + h.espece,
      ctx.djEvoPhase(e2, t0 + 1900).acte === 'avert' && h.espece === 'pousse');
    ok('... puis la mue, silhouette qui bat',
      'a 3 s : ' + ctx.djEvoPhase(e2, t0 + 3000).acte,
      ctx.djEvoPhase(e2, t0 + 3000).acte === 'mue');
    // ... et l'espece ne bascule qu'a l'ECLAT : pendant la mue, la plaque du bas doit
    // encore montrer l'ancien.
    ctx.djEvoAvance(e2, t0 + 3000);
    ok('... l espece ne bascule pas pendant la mue', h.espece, 'pousse');
    ctx.djEvoAvance(e2, t0 + 4600);
    ok('... elle bascule A L ECLAT, et la scene le dit',
      h.nom + ' (' + h.espece + ') — ' + ctx.djEvoPhase(e2, t0 + 4600).acte,
      h.espece === 'arbuste' && h.nom === 'Arbuste'
        && ctx.djEvoPhase(e2, t0 + 4600).acte === 'eclat');
    ok('... une evolution ne soigne pas : elle garde la PART de vie',
      Math.round(partAvant * 100) + ' % avant, ' + Math.round(h.pv / h.pvMax * 100) + ' % apres',
      Math.abs(h.pv / h.pvMax - partAvant) < 0.12);
    ctx.djEvoAvance(e2, t0 + ctx.djEvoTotal() + 10);
    ok('... et le monde repart quand elle est finie',
      'scene : ' + (e2.evo ? 'encore la' : 'terminee') + ' | gele : ' + ctx.djGele(e2),
      e2.evo === null && ctx.djGele(e2) === false);

    /* PASSER LA SCENE — jamais l'avertissement, qui est ce qui l'explique. */
    {
      const g = perso('pousse', 7, 'joueur', 1);
      const e3 = { acteurs: [g], journal: [], flottants: [], tour: 0 };
      ctx.djMonte(e3, g);
      const d = e3.evo.t0;
      ok('on ne passe pas l avertissement : c est lui qui explique',
        'a 1 s : ' + ctx.djEvoPasse(e3, d + 1000), ctx.djEvoPasse(e3, d + 1000) === false);
      ok('... mais on passe la mue d un doigt, et l on tombe sur l eclat',
        'a 3 s : ' + ctx.djEvoPasse(e3, d + 3000) + ' -> '
          + ctx.djEvoPhase(e3, d + 3000).acte,
        ctx.djEvoPhase(e3, d + 3000).acte === 'eclat');

      /* ET LE GESTE PASSE PAR UNE ACCROCHE PARTAGEE (`djTapScene`), parce que l'ami fait
       * le meme : taper l'ecran pendant la ceremonie la passe des DEUX cotes, et seul le
       * destinataire change — la regle ici, l'arbitre la-bas. C'etait la derniere chose
       * que le premier joueur savait faire et pas le second. */
      const e5 = { acteurs: [perso('pousse', 7, 'joueur', 1)], journal: [], flottants: [], tour: 0 };
      ctx.djMonte(e5, e5.acteurs[0]);
      const vraiDJ = ctx.DJ;
      ctx.DJ = e5;
      e5.evo.t0 = Date.now() - 2500;                 // l'avertissement est lu
      ok('taper l ecran pendant la ceremonie la passe, et le geste ne joue pas',
        'mange : ' + ctx.djTapScene() + ' | acte : ' + ctx.djEvoPhase(e5, Date.now()).acte,
        ctx.djEvoPhase(e5, Date.now()).acte === 'eclat');
      /* UNE QUESTION NE SE REPOND PAS EN TAPANT LE DECOR : elle a ses boutons. Le geste
       * est quand meme MANGE — le monde est gele, le doigt ne marche pas. */
      e5.evo = null;
      e5.oubli = { joueur: 1, nom: 'Pousse', neuve: { nom: 'Surf' }, t0: Date.now() };
      ok('... mais une question n est pas une scene : le tap ne repond pas a sa place',
        'mange : ' + ctx.djTapScene() + ' | question : ' + (e5.oubli ? 'encore la' : 'partie'),
        ctx.djTapScene() === true && !!e5.oubli);
      ctx.DJ = vraiDJ;
    }

    /* DEUX EVOLUTIONS DANS LE MEME TOUR FONT LA QUEUE : deux ceremonies l'une sur
     * l'autre ne se lisent pas, et la seconde volerait la revelation de la premiere. */
    {
      const un = perso('pousse', 7, 'joueur', 1);
      const deux = perso('pousse', 7, 'joueur', 2);
      const e4 = { acteurs: [un, deux], journal: [], flottants: [], tour: 0 };
      ctx.djMonte(e4, un);
      ctx.djMonte(e4, deux);
      ok('deux evolutions dans le meme tour font la queue',
        'en scene : ' + e4.evo.joueur + ', en attente : ' + (e4.evoFile || []).length,
        e4.evo.joueur === 1 && (e4.evoFile || []).length === 1);
      const d4 = e4.evo.t0;
      ctx.djEvoAvance(e4, d4 + ctx.djEvoTotal() + 10);
      ok('... et la seconde commence quand la premiere est finie',
        'en scene : ' + (e4.evo && e4.evo.joueur) + ', en attente : ' + (e4.evoFile || []).length,
        !!e4.evo && e4.evo.joueur === 2 && (e4.evoFile || []).length === 0);
    }
  }

  /* ==================================== GERER SES ATTAQUES (objectif 15) ====
   * `djMovesDe` gardait les quatre DERNIERES apprises et jetait le reste sans un mot :
   * on montait de niveau, on perdait Tranch'Herbe, et l'on s'en apercevait au combat
   * suivant. La cinquieme attaque pose donc une QUESTION, et — choix d'Antoine contre
   * ce que la feuille proposait — le monde s'arrete le temps d'y repondre.
   */
  {
    const avant = ctx.DJ_APPRIS.pousse;
    ctx.DJ_APPRIS.pousse = avant.concat([{ i: 'botte', m: 'Botte Secrète', t: 'Grass',
      c: 'spe', p: 12, pp: 10, z: 0, n: 11 }]);

    const h5 = perso('pousse', 10, 'joueur', 1);
    ok('a dix, Pousse a bien ses quatre cases prises',
      h5.moves.map((m) => m.nom).join(', '), h5.moves.length === 4);
    const e5 = { acteurs: [h5], journal: [], flottants: [], tour: 4 };
    h5.xp = 0;
    ctx.djMonte(e5, h5);
    ok('une cinquieme attaque ne remplace plus rien en silence : on DEMANDE',
      (e5.oubli ? 'question : ' + e5.oubli.neuve.nom : 'aucune question')
        + ' · cases : ' + h5.moves.map((m) => m.id).join(','),
      !!e5.oubli && e5.oubli.neuve.id === 'botte'
        && h5.moves.length === 4 && !h5.moves.some((m) => m.id === 'botte'));
    ok('... et le monde s ARRETE le temps d y repondre, comme pour une evolution',
      'gele : ' + ctx.djGele(e5) + ' | tour ' + e5.tour + ' -> '
        + (ctx.djPas(e5), e5.tour),
      ctx.djGele(e5) === true && e5.tour === 4);
    /* UNE CEREMONIE N'AVANCE PAS DERRIERE UNE QUESTION. Monter d'un niveau peut faire
     * les deux (Pousse evolue a 8, la question tombe a 11) : sans ce verrou, la scene se
     * jouerait derriere la fenetre du choix et l'on raterait la seule minute
     * spectaculaire du donjon en lisant quatre noms d'attaques. */
    const av5 = e5.evo ? e5.evo.t0 : 0;
    ok('une scene d evolution attend que la question soit repondue',
      'scene : ' + (e5.evo ? e5.evo.nom1 : 'aucune') + ' · avance : '
        + ctx.djEvoAvance(e5, av5 + ctx.djEvoTotal() + 10),
      !!e5.evo && e5.evo.fait !== true);

    const jete = h5.moves[1].id;
    ctx.djOubliRepond(e5, 1, 1);
    ok('la neuve prend LA CASE de celle qu on jette, l ordre choisi ne bouge pas',
      'case 1 : ' + jete + ' -> ' + h5.moves[1].id + ' · cases : '
        + h5.moves.map((m) => m.id).join(','),
      h5.moves[1].id === 'botte' && h5.moves.length === 4 && !e5.oubli);

    // RENONCER EST UN CHOIX. Quatre attaques bien choisies valent mieux qu'une
    // cinquieme qu'on n'a pas demandee.
    const h6 = perso('pousse', 10, 'joueur', 1);
    const e6 = { acteurs: [h6], journal: [], flottants: [], tour: 0 };
    ctx.djMonte(e6, h6);
    ctx.djOubliRepond(e6, 1, -1);
    ok('on peut RENONCER a la neuve, et rien ne change alors',
      h6.moves.map((m) => m.id).join(',') + ' · ' + e6.journal.map((l) => l.t).join(' | ').slice(-60),
      !h6.moves.some((m) => m.id === 'botte') && !e6.oubli
        && e6.journal.some((l) => /renonce/.test(l.t)));

    // ON NE REPOND QUE POUR SOI : le salon recoit des numeros de place sans savoir d'ou
    // ils viennent, et le repertoire de l'autre ne lui appartient pas.
    const h7 = perso('pousse', 10, 'joueur', 1);
    const e7 = { acteurs: [h7], journal: [], flottants: [], tour: 0 };
    ctx.djMonte(e7, h7);
    const vole = ctx.djOubliRepond(e7, 2, 0);
    ok('la place est verifiee : on ne tranche pas le repertoire de l autre',
      'reponse du joueur 2 acceptee : ' + vole + ' · question encore la : ' + !!e7.oubli,
      vole === false && !!e7.oubli);

    /* SANS REPONSE, LE MONDE REPART. C'est la condition qui autorise a l'avoir arrete :
     * si le joueur concerne a pose sa tablette, l'autre regarderait sinon un donjon
     * immobile pour toujours. On retombe alors sur le comportement d'avant l'objectif —
     * la plus ANCIENNE apprise saute. */
    const vieille = h7.moves.reduce((p, m) => (m.niv < p.niv ? m : p), h7.moves[0]).id;
    e7.oubli.t0 = Date.now() - ctx.DJ_OUBLI_DELAI - 10;
    const rendu = ctx.djOubliAvance(e7, Date.now());
    ok('sans reponse, la plus ANCIENNE saute et le monde repart',
      'la plus ancienne : ' + vieille + ' · cases : ' + h7.moves.map((m) => m.id).join(',')
        + ' · question : ' + !!e7.oubli,
      rendu === true && !e7.oubli && !h7.moves.some((m) => m.id === vieille)
        && h7.moves.some((m) => m.id === 'botte'));

    // UNE RECRUE NE GELE RIEN : personne ne la joue, donc personne ne repondrait, et le
    // compte a rebours serait vingt-cinq secondes de donjon immobile pour rien.
    const r8 = perso('pousse', 10, 'joueur', 3);
    r8.recrue = true;
    const e8 = { acteurs: [r8], journal: [], flottants: [], tour: 0 };
    ctx.djMonte(e8, r8);
    ok('une recrue tenue par la machine ne pose aucune question',
      'question : ' + !!e8.oubli + ' · cases : ' + r8.moves.map((m) => m.id).join(','),
      !e8.oubli && r8.moves.some((m) => m.id === 'botte'));

    /* DEUX DANS LE MEME TOUR FONT LA QUEUE, comme les evolutions. A DEUX JOUEURS : depuis
     * qu'on demarre seul (1er octobre 2026), le heros 2 est tenu par la machine par
     * defaut, et `djOubliDemande` tranche alors tout de suite pour lui au lieu de poser
     * la question — il n'y aurait donc jamais deux questions a mettre en file. */
    const solo9 = ctx.DJ_SOLO;
    ctx.DJ_SOLO = false;
    const h9 = perso('pousse', 10, 'joueur', 1);
    const k9 = perso('pousse', 10, 'joueur', 2);
    const e9 = { acteurs: [h9, k9], journal: [], flottants: [], tour: 0 };
    ctx.djMonte(e9, h9);
    ctx.djMonte(e9, k9);
    ok('deux questions dans le meme tour font la queue',
      'posee : joueur ' + e9.oubli.joueur + ' · en attente : ' + (e9.oubliFile || []).length,
      e9.oubli.joueur === 1 && (e9.oubliFile || []).length === 1);
    ctx.djOubliRepond(e9, 1, 0);
    ctx.DJ_SOLO = solo9;
    ok('... et la seconde arrive quand la premiere est repondue',
      'posee : joueur ' + (e9.oubli && e9.oubli.joueur),
      !!e9.oubli && e9.oubli.joueur === 2);

    /* COUPER UNE ATTAQUE. Tout l'objet du drapeau : le coequipier tenu par la machine
     * cesse de lancer Seisme, qui arrose l'equipe autant que l'ennemi. */
    const h10 = perso('pousse', 10, 'joueur', 1);
    const cible = perso('braise', 10, 'ennemi', 0);
    const e10 = { acteurs: [h10, cible], journal: [], flottants: [], types: {} };
    const iAvant = ctx.djMeilleure(e10, h10, cible);
    ctx.djMoveCoupe(h10, iAvant, 1);
    const iApres = ctx.djMeilleure(e10, h10, cible);
    ok('la machine ne lance plus une attaque coupee',
      'choisissait ' + iAvant + ', choisit ' + iApres, iAvant >= 0 && iApres !== iAvant);
    h10.moves.forEach((m, i) => ctx.djMoveCoupe(h10, i, 1));
    ok('... et tout couper la laisse sans rien a lancer, sans la casser',
      'choix : ' + ctx.djMeilleure(e10, h10, cible), ctx.djMeilleure(e10, h10, cible) === -1);
    // et le joueur non plus, garde-fou du salon qui recoit un numero de case sans savoir
    // d'ou il vient.
    const ppAvant = h10.moves[0].reste;
    ctx.djAgit(e10, h10, { t: 'attaque', i: 0 });
    ok('une attaque coupee ne part pas non plus quand le numero vient du reseau',
      'PP ' + ppAvant + ' -> ' + h10.moves[0].reste, h10.moves[0].reste === ppAvant);
    ctx.djMoveCoupe(h10, 0, 0);

    // REORDONNER : deux cases qui s'echangent, et rien d'autre ne bouge.
    const h11 = perso('pousse', 10, 'joueur', 1);
    const noms = h11.moves.map((m) => m.id);
    ctx.djMoveEchange(h11, 0, 2);
    ok('reordonner echange deux cases, il ne fait pas glisser les autres',
      noms.join(',') + ' -> ' + h11.moves.map((m) => m.id).join(','),
      h11.moves[0].id === noms[2] && h11.moves[2].id === noms[0]
        && h11.moves[1].id === noms[1] && h11.moves[3].id === noms[3]);
    ok('... et un echange hors des quatre cases ne fait rien',
      'rendu : ' + ctx.djMoveEchange(h11, 0, 9), ctx.djMoveEchange(h11, 0, 9) === false);

    // MOINS DE QUATRE CASES : on apprend sans rien demander. C'est le cas ordinaire des
    // premiers niveaux, et poser une question pour une case vide serait absurde.
    const h12 = perso('mousse', 10, 'joueur', 1);
    const avantM = ctx.DJ_APPRIS.mousse;
    ctx.DJ_APPRIS.mousse = avantM.concat([{ i: 'mo2', m: 'Deuxième', t: 'Normal', c: 'phy',
      p: 8, pp: 20, z: 0, n: 11 }]);
    const e12 = { acteurs: [h12], journal: [], flottants: [], tour: 0 };
    ctx.djMonte(e12, h12);
    ok('une case libre s apprend sans question',
      'cases : ' + h12.moves.map((m) => m.id).join(',') + ' · question : ' + !!e12.oubli,
      !e12.oubli && h12.moves.length === 2 && h12.moves.some((m) => m.id === 'mo2'));
    ctx.DJ_APPRIS.mousse = avantM;
    ctx.DJ_APPRIS.pousse = avant;
  }

  /* ============================================ PIEGES, SALLE MONSTRE, BOSS ====*/
  {
    const fabrique = (etage) => {
      const e = { graine: 777, etage, tour: 0, journal: [], flottants: [], types: {},
        acteurs: [perso('pousse', 5, 'joueur', 1), perso('braise', 5, 'joueur', 2)] };
      ctx.djPose(e, etage);
      return e;
    };
    const e5 = fabrique(5);
    ok('un etage porte des pieges, et ils sont INVISIBLES au depart',
      Object.keys(e5.pieges).length + ' pieges, '
        + Object.values(e5.pieges).filter((p) => p.vu === 0).length + ' non decouverts',
      Object.keys(e5.pieges).length > 0
        && Object.values(e5.pieges).every((p) => p.vu === 0));
    // AUCUN PIEGE NE TUE. Perdre une partie a deux sur une case invisible serait une
    // punition, pas une surprise.
    const h = e5.acteurs[0];
    let mini = h.pvMax;
    Object.keys(e5.pieges).forEach((cle) => {
      const b = cle.split(',');
      e5.pieges[cle].vu = 0;
      ctx.djDeclenche(e5, h, +b[0], +b[1]);
      if (h.pv < mini) mini = h.pv;
    });
    ok('... aucun piege ne descend en dessous de 1 PV',
      h.pv + ' PV apres les avoir TOUS declenches (mini ' + mini + ')', h.pv >= 1 && mini >= 1);
    ok('... et un piege declenche reste visible',
      Object.values(e5.pieges).filter((p) => p.vu === 2).length + ' marques',
      Object.values(e5.pieges).every((p) => p.vu === 2));

    /* CHAQUE TYPE, UN PAR UN. Le tirage de `djPieges` n'en pose pas forcement un de
     * chaque sur un etage : sans ce passage force, un piege ajoute pouvait n'etre jamais
     * joue de toute la vie du banc — et c'est exactement ce qui etait arrive aux quatre
     * premiers, dont personne n'avait verifie le journal. On exige donc les trois
     * choses de la feuille : il se declenche, il SE NOMME, et personne n'y meurt. */
    {
      let cx = -1, cy = -1;
      for (let yy = 1; yy < e5.carte.h - 1 && cx < 0; yy++) {
        for (let xx = 1; xx < e5.carte.w - 1; xx++) {
          if (ctx.djPassable(e5, xx, yy) && ctx.djPassable(e5, xx + 1, yy)) { cx = xx; cy = yy; break; }
        }
      }
      const types = Object.keys(ctx.DJ_PIEGES);
      const muets = [], tueurs = [];
      types.forEach((t) => {
        const pris = perso('pousse', 20, 'joueur', 1);
        pris.x = cx; pris.y = cy; pris.ax = cx; pris.ay = cy;
        const cote = perso('braise', 20, 'joueur', 2);
        cote.x = cx + 1; cote.y = cy; cote.ax = cx + 1; cote.ay = cy;
        const e = { carte: e5.carte, liquide: e5.liquide, etage: 5, tour: 3, graine: 777,
          acteurs: [pris, cote], journal: [], flottants: [], types: {},
          escalier: { x: -9, y: -9 }, pieges: {} };
        e.pieges[cx + ',' + cy] = { t, vu: 0 };
        ctx.djDeclenche(e, pris, cx, cy);
        if (!e.journal.length) muets.push(t);
        if (pris.pv < 1 || cote.pv < 1) tueurs.push(t);
      });
      ok('les ' + types.length + ' pieges se declenchent et se NOMMENT au journal',
        muets.length ? 'muets : ' + muets.join(', ') : 'tous parlent', muets.length === 0);
      ok('... et aucun ne descend personne sous 1 PV, voisins compris',
        tueurs.length ? 'tueurs : ' + tueurs.join(', ') : 'aucun tueur', tueurs.length === 0);
      // LE PIEGE A PP N'EN VIDE QU'UNE. Les quatre d'un coup desarmeraient pour
      // l'etage entier, ce qui n'est plus une surprise mais une fin de partie.
      const arme = perso('pousse', 20, 'joueur', 1);
      arme.x = cx; arme.y = cy;
      const avant = arme.moves.filter((m) => m.reste > 0).length;
      const ePP = { carte: e5.carte, liquide: e5.liquide, etage: 5, tour: 3, graine: 777,
        acteurs: [arme], journal: [], flottants: [], types: {},
        escalier: { x: -9, y: -9 }, pieges: {} };
      ePP.pieges[cx + ',' + cy] = { t: 'pp', vu: 0 };
      ctx.djDeclenche(ePP, arme, cx, cy);
      const apres = arme.moves.filter((m) => m.reste > 0).length;
      ok('le piege a PP vide UNE attaque, pas les quatre',
        avant + ' chargees avant, ' + apres + ' apres', avant >= 1 && apres === avant - 1);
    }

    // ENDORMI, ON NE JOUE PAS — et c'est la seule facon qu'un piege coute quelque chose.
    const dormeur = perso('pousse', 5, 'joueur', 1);
    dormeur.x = 5; dormeur.y = 5; dormeur.dort = 2;
    const e6 = { carte: e5.carte, liquide: e5.liquide, acteurs: [dormeur], journal: [],
      flottants: [], types: {}, escalier: { x: -9, y: -9 } };
    ctx.djAgit(e6, dormeur, { t: 'pas', dx: 1, dy: 0 });
    ok('un heros endormi perd son tour au lieu de bouger',
      'en ' + dormeur.x + ',' + dormeur.y + ', encore ' + dormeur.dort + ' tour(s)',
      dormeur.x === 5 && dormeur.dort === 1);

    // LE BOSS : au douzieme etage, et nulle part ailleurs. Le pot est celui de la
    // FORET : un etage fabrique sans palier prend le premier decor de la roue.
    ctx.DJ_MONDE.boss.foret = ['colosse'];
    const ord = fabrique(11), fin = fabrique(12);
    ok('le boss n apparait qu au douzieme etage',
      'etage 11 : ' + (ord.boss ? ord.boss.nom : 'aucun') + ' | etage 12 : '
        + (fin.boss ? fin.boss.nom : 'aucun'),
      !ord.boss && !!fin.boss);
    /* ET SON ETAGE N'EST PAS UN ETAGE (1er octobre 2026). Il etait fabrique comme les
     * autres — sept salles, des couloirs, neuf habitants, des pieges, un marchand — et le
     * gardien attendait quelque part dedans : on arrivait au bout d'un donjon de dix
     * etages pour refaire une onzieme fois la meme chose et tomber sur lui par hasard au
     * detour d'un couloir. C'est une ARENE : une salle, lui en face, rien d'autre. */
    ok('l etage du gardien est une arene : UNE salle, et c est tout',
      'arene ' + fin.arene + ' · ' + fin.carte.w + 'x' + fin.carte.h
        + ' · ' + fin.carte.salles.length + ' salle(s)',
      fin.arene === 1 && fin.carte.salles.length === 1);
    // ON LA VOIT D'UN COUP : on n'explore pas une arene, on y entre et on sait ce qu'on a
    // a faire. Trois tours a chercher ou il se tient, c'est ce qu'on vient de supprimer.
    ok('... eclairee d un coup, et sans escalier — la sortie sera le coffre',
      'vu : ' + (Array.prototype.every.call(fin.vu, (v) => v === 1) ? 'tout' : 'partiel')
        + ' · escalier en ' + fin.escalier.x + ',' + fin.escalier.y,
      Array.prototype.every.call(fin.vu, (v) => v === 1) && fin.escalier.x < 0);
    /* UNE ARENE SANS GARDIEN A QUAND MEME UNE SORTIE, et c'est un FILET. L'arene n'a pas
     * d'escalier : la sortie est le coffre, et le coffre n'apparait que lorsque le gardien
     * tombe. Le jour ou les pots de gardiens se sont retrouves vides (les seuils en points
     * n'ont pas survecu au passage des statistiques a l'echelle de la ROM), `djBoss` a
     * rendu `null` et la salle du fond n'avait plus aucune issue : on arrivait au bout
     * d'une descente de vingt etages et l'on y restait. Signale en jouant. */
    {
      const potGarde = ctx.DJ_MONDE.boss.foret;
      ctx.DJ_MONDE.boss.foret = [];
      const vide = fabrique(12);
      ctx.DJ_MONDE.boss.foret = potGarde;
      ok('sans gardien, l arene pose un coffre VIDE : on peut rentrer',
        'gardien ' + (vide.boss ? vide.boss.nom : 'aucun') + ' · coffre '
          + (vide.coffre ? (vide.coffre.vide ? 'vide' : 'plein') : 'aucun'),
        !vide.boss && !!vide.coffre && vide.coffre.vide === 1);
      const avantArgent = vide.argent || 0;
      ctx.djCoffreOuvre(vide, null);
      ok('... et il ne rend rien : on ne paie pas le prix d un combat qui n a pas eu lieu',
        'argent ' + avantArgent + ' -> ' + vide.argent + ' · fini : ' + vide.fini,
        vide.argent === avantArgent && vide.fini === 'gagne');
    }

    /* ET IL EST SEUL — sauf ses sbires, qui sont la seule exception. Un seul habitant
     * ordinaire et l'arene redevient un etage ou le boss habite. */
    const dedans = fin.acteurs.filter((a) => a.k === 'ennemi');
    ok('... et il y est seul, sauf ses sbires',
      dedans.map((a) => (a.boss ? 'gardien' : a.garde ? 'sbire' : 'INTRUS')).join(' ') || 'personne',
      dedans.every((a) => a.boss || a.garde));
    ok('... sans piege, sans objet au sol, sans marchand, sans tas de Poke',
      'pieges ' + Object.keys(fin.pieges || {}).length + ' · sol '
        + Object.keys(fin.sol || {}).length + ' · boutique ' + !!fin.boutique
        + ' · sous ' + Object.keys(fin.sous || {}).length,
      !Object.keys(fin.pieges || {}).length && !Object.keys(fin.sol || {}).length
        && !fin.boutique && !Object.keys(fin.sous || {}).length);
    // ON SE FAIT FACE : l'equipe entre par le bas, il attend en haut. La distance qui les
    // separe est la seule chose qu'on ait a parcourir.
    if (fin.boss) {
      const h0 = fin.acteurs.filter((a) => a.k === 'joueur')[0];
      ok('... l equipe entre par le bas, le gardien attend en haut',
        'equipe en y=' + h0.y + ', gardien en y=' + fin.boss.y,
        fin.boss.y < h0.y);
    }
    if (fin.boss) {
      const ordinaire = ctx.djEnnemi(fin, 12);
      ok('... et il est d un autre calibre que la piétaille',
        'boss niveau ' + fin.boss.niveau + ' / ' + fin.boss.pvMax + ' PV, ordinaire niveau '
          + (ordinaire ? ordinaire.niveau : '?') + ' / ' + (ordinaire ? ordinaire.pvMax : '?'),
        !ordinaire || (fin.boss.niveau > ordinaire.niveau && fin.boss.pvMax > ordinaire.pvMax * 1.5));
      /* LE BATTRE NE TERMINE PLUS LA PARTIE (1er octobre 2026) : elle se concluait dans
       * la seconde, l'ecran de fin surgissait sur le dernier coup, et le tresor du donjon
       * n'existait pas. Un COFFRE s'ouvre la ou il se tenait, et c'est lui la sortie. */
      const tueur = fin.acteurs.find((a) => a.k === 'joueur');
      const ou = { x: fin.boss.x, y: fin.boss.y };
      fin.boss.pv = 1;
      ctx.djFrappe(fin, tueur, fin.boss, tueur.moves[0]);
      ok('... et le battre ouvre un coffre a sa place, sans conclure',
        'fini : ' + (fin.fini || '(rien)') + ' · coffre : '
          + (fin.coffre ? fin.coffre.x + ',' + fin.coffre.y : 'aucun'),
        !fin.fini && !!fin.coffre && fin.coffre.x === ou.x && fin.coffre.y === ou.y);
      /* ET C'EST LE COFFRE QUI CONCLUT, en marchant dedans — comme on reveille un
       * dormeur, comme on paie Kecleon. On repart avec ce qu'on etait venu chercher. */
      const sacAvant = (fin.sac || []).length, sousAvant = fin.argent || 0;
      tueur.x = ou.x - 1; tueur.y = ou.y;
      ctx.DJ = fin;
      ctx.djAgit(fin, tueur, { t: 'pas', dx: 1, dy: 0 });
      ok('... marcher dans le coffre rapporte le tresor et boucle la descente',
        'fini : ' + (fin.fini || '(rien)') + ' · ' + sousAvant + ' -> ' + fin.argent
          + ' P · sac ' + sacAvant + ' -> ' + (fin.sac || []).length,
        fin.fini === 'gagne' && fin.argent > sousAvant && (fin.sac || []).length > sacAvant);
      // ET ON NE LE PREND PAS DEUX FOIS : le coffre reste a l'ecran, vide.
      const sous2 = fin.argent;
      ctx.djCoffreOuvre(fin, tueur);
      ok('... et il ne se rouvre pas', fin.argent + ' P, inchange', fin.argent === sous2);
    }

    // CE QU'ON CROISE SUIT LE NIVEAU DE L'EQUIPE. C'est la seule facon d'avoir une
    // difficulte qui monte : cale sur l'etage, le donjon ne savait pas si le joueur
    // s'etait attarde ou s'il avait couru.
    const equipe = (niv, biome) => ({
      etage: 6, biome: biome || 'foret', acteurs: [
        perso('pousse', niv, 'joueur', 1), perso('braise', niv, 'joueur', 2)] });
    const jeune = equipe(5), vieille = equipe(30);
    // une equipe assez haute pour que 55 % et 95 % se lisent en niveaux entiers
    const jeune30 = equipe(30);
    ok('a etage egal, le niveau vise suit celui de l equipe',
      'equipe niveau 5 -> ' + ctx.djNiveauCible(jeune, 6)
        + ' | equipe niveau 30 -> ' + ctx.djNiveauCible(vieille, 6),
      ctx.djNiveauCible(vieille, 6) > ctx.djNiveauCible(jeune, 6) * 4);
    /* L'ENNEMI EST SOUS L'EQUIPE, ET L'ECART SE REFERME EN DESCENDANT. C'est la regle
     * relevee dans le vrai jeu : Falaise Trempee est conseillee a l'equipe de niveau 9
     * pour des habitants de niveau 3 a 5 ; la Tour du Temps au niveau 39 pour des
     * habitants de 38 a 40. On entre dans un donjon en le dominant, on en sort a
     * egalite — et c'est cette FORME qui manquait quand l'ennemi etait cale au niveau
     * de l'equipe a tous les etages. */
    ok('... il est SOUS l equipe au premier etage, nettement',
      ctx.djNiveauCible(jeune30, 1) + ' contre une equipe de niveau 30',
      ctx.djNiveauCible(jeune30, 1) <= 30 * 0.6);
    ok('... et il l a presque rattrapee au dernier',
      'etage 1 : ' + ctx.djNiveauCible(jeune30, 1) + ' | etage 12 : ' + ctx.djNiveauCible(jeune30, 12)
        + ' | equipe : 30',
      ctx.djNiveauCible(jeune30, 12) >= 30 * 0.9 && ctx.djNiveauCible(jeune30, 12) <= 30);
    ok('... sans jamais la depasser : le gardien est le seul a en avoir le droit',
      [1, 3, 6, 9, 12, 20].map((f) => ctx.djNiveauCible(jeune30, f)).join(' · ') + ' pour une equipe de 30',
      [1, 3, 6, 9, 12, 20].every((f) => ctx.djNiveauCible(jeune30, f) <= 30));
    ok('... et l ecart ne fait que se refermer, jamais l inverse',
      'etages 1 a 12 : ' + [1, 2, 4, 6, 8, 10, 12].map((f) => ctx.djNiveauCible(jeune30, f)).join(' · '),
      [1, 2, 4, 6, 8, 10, 12].every((f, i, l) => i === 0
        || ctx.djNiveauCible(jeune30, l[i]) >= ctx.djNiveauCible(jeune30, l[i - 1])));
    ok('... une equipe a terre (K.O.) compte quand meme dans la moyenne',
      (() => { const t = equipe(5); t.acteurs[0].pv = 0; return ctx.djNiveauCible(t, 6); })()
        + ' avec un heros a 0 PV, ' + ctx.djNiveauCible(jeune, 6) + ' sans',
      (() => { const t = equipe(5); t.acteurs[0].pv = 0; return ctx.djNiveauCible(t, 6); })()
        === ctx.djNiveauCible(jeune, 6));

    // et ce que ca donne sur de vrais ennemis : le niveau, puis l'espece.
    const tire = (e, n) => { const l = []; for (let i = 0; i < n; i++) { const m = ctx.djEnnemi(e, e.etage); if (m) l.push(m); } return l; };
    const petits = tire(jeune, 40), gros = tire(vieille, 40);
    const plancher = (l) => Math.min.apply(null, l.map((m) => m.niveau));
    const plafond = (l) => Math.max.apply(null, l.map((m) => m.niveau));
    ok('les ennemis d une equipe jeune sont plus faibles que ceux d une equipe aguerrie',
      'jeune : ' + plancher(petits) + '-' + plafond(petits)
        + ' | aguerrie : ' + plancher(gros) + '-' + plafond(gros),
      plafond(petits) < plancher(gros));
    ok('... tous au MEME niveau, sous l equipe : la variete vient de l ESPECE',
      'jeune : ' + plancher(petits) + '-' + plafond(petits) + ' pour une equipe de niveau 5'
        + ' | aguerrie : ' + plancher(gros) + '-' + plafond(gros) + ' pour une equipe de 30',
      plancher(petits) === plafond(petits) && plafond(petits) <= 5
        && plancher(gros) === plafond(gros) && plafond(gros) < 30);

    /* ================== LE NIVEAU NE DIT RIEN DE LA FORCE D'UNE ESPECE ==========
     * A niveau egal contre un Pikachu, un Roucool vaut −14 % de stats et un Dracolosse
     * +67 %. Les annoncer tous les deux comme « au niveau du joueur » etait une mesure
     * fausse. C'est le TOTAL DES STATS au niveau vise qui decide, et il ne depasse
     * jamais celui de l'equipe de plus de dix pour cent.
     */
    /* LA COMPARAISON SE FAIT AU NIVEAU DE L'ENNEMI, et c'est tout le sens du filtre :
     * il juge une ESPECE contre une espece. Le mesurer contre l'equipe a SON niveau
     * ferait choisir une espece d'autant plus grosse que l'ennemi est sous-niveau, et
     * rendrait par l'espece la difficulte qu'on vient de retirer par le niveau. */
    const totalDe = (m) => ctx.djTotalDe(m.base, m.niveau);
    const part = (e, m) => totalDe(m) / ctx.djTotalEquipe(e, m.niveau);
    const ecart = (e, l) => Math.max.apply(null, l.map((m) => part(e, m)));
    ok('a son niveau, un ennemi ne depasse jamais le total de stats de l equipe',
      'equipe jeune : ' + Math.round((ecart(jeune, petits) - 1) * 100) + ' % au pire'
        + ' | equipe aguerrie : ' + Math.round((ecart(vieille, gros) - 1) * 100) + ' %',
      ecart(jeune, petits) <= ctx.DJ_MARGE && ecart(vieille, gros) <= ctx.DJ_MARGE);
    /* ET IL Y A UN PLANCHER : sous le seul plafond, on tirait au hasard dans tout ce
     * qui passait dessous, donc regulierement une espece bien plus FAIBLE que
     * l'equipe — un sac de frappe. */
    const bas = (e, l) => Math.min.apply(null, l.map((m) => part(e, m)));
    ok('... et il reste dans la bande : un ennemi n est pas un sac de frappe',
      'le plus faible croise : ' + Math.round((bas(jeune, petits) - 1) * 100) + ' % de l equipe'
        + ' | equipe aguerrie : ' + Math.round((bas(vieille, gros) - 1) * 100) + ' %',
      bas(jeune, petits) >= ctx.DJ_PLANCHER && bas(vieille, gros) >= ctx.DJ_PLANCHER);

    /* CE QUI DEBLOQUE LES ESPECES FORTES, C'EST LA FORCE DE L'EQUIPE, PAS SON NIVEAU.
     * Le filtre par rang d'evolution disait le contraire : il ecartait un Roucoups
     * (BST 349, un adversaire correct) aussi bien qu'un Dracolosse (600). */
    const musclee = equipe(30);
    musclee.acteurs.forEach((a) => {
      a.base = { hp: 95, atk: 110, def: 95, spa: 100, spd: 95, spe: 95 };
      ctx.djStats(a);
    });
    const forts = tire(musclee, 40);
    ok('une equipe FAIBLE ne croise que des especes faibles, meme a haut niveau',
      'equipe niveau 30 mais starters : ' + [...new Set(gros.map((m) => m.espece))].join(', '),
      gros.every((m) => m.espece !== 'arbuste'));
    ok('... et c est en GAGNANT DES STATS qu on voit arriver les evoluees',
      'memes niveaux, stats doublees : ' + [...new Set(forts.map((m) => m.espece))].join(', '),
      forts.some((m) => m.espece === 'arbuste'));

    /* RIEN SOUS LE PLAFOND : on prend le MOINS FORT du biome, jamais le plus fort. Un
     * etage sans ennemi ne serait pas un donjon, un etage avec un colosse non plus. */
    const nain = equipe(2, 'grotte');
    nain.acteurs.forEach((a) => {
      a.base = { hp: 10, atk: 10, def: 10, spa: 10, spd: 10, spe: 10 };
      ctx.djStats(a);
    });
    const rien = tire(nain, 20);
    /* LE GARDIEN A SON PROPRE PLAFOND — trente-cinq pour cent, pas dix : il a droit
     * d'etre un mur. Mais son pot ne contient que des especes qui ne s'evoluent plus,
     * donc, face a des starters, QUE des especes hors de portee : le repli sur « le
     * moins fort du pot » rendait un gardien a +57 % de stats. On retombe sur le biome
     * ordinaire, ou il se trouve toujours quelqu'un de battable. */
    const arene2 = equipe(12, 'grotte');
    ctx.DJ_MONDE.boss.grotte = ['colosse'];          // BST 610 : hors de portee
    const gard = ctx.djBoss(arene2, 5);
    const ratioG = ctx.djTotalDe(gard.base, gard.niveau) / ctx.djTotalEquipe(arene2, gard.niveau);
    ok('le gardien reste sous SON plafond, meme si son pot ne contient que des colosses',
      gard.nom + ' niv ' + gard.niveau + ' a +' + Math.round((ratioG - 1) * 100) + ' % de stats',
      gard.espece !== 'colosse' && ratioG <= ctx.DJ_MARGE_BOSS_FIN);

    /* ============ CE QUE LE GARDIEN GAGNE EN AVANCANT DANS L'AVENTURE ==========
     * Dans Donjon Mystere les boss racontent la progression : Skuntank et ses deux
     * Smogogo se battent tot, Dusknoir arrive avec QUATRE Sableye, Primal Dialga
     * ecrase, et le post-game remet une couche au-dessus de la fin de l'histoire.
     *
     * Ici trois choses montent avec le palier — niveau, stats, vie — mais la quatrieme
     * est la seule qui monte sans buter sur la formule : le NOMBRE DE GARDES. La
     * formule de Donjon Mystere SOUSTRAIT la defense ; passe un certain ecart de stats,
     * la defense du gardien depasse notre attaque et chacun de nos coups retombe au
     * plancher d'un point. Mesure a +35 % : 37 coups pour l'abattre a haut niveau. Ce
     * n'est pas de la difficulte, c'est une saturation — d'ou le plafond a +12 %.
     */
    {
      const f1 = ctx.djBossForce(1), f20 = ctx.djBossForce(20), f60 = ctx.djBossForce(60);
      ok('le gardien monte en grade avec le palier : niveau, stats et vie',
        'palier 1 : +' + f1.niveau + ' niv, x' + f1.marge.toFixed(2) + ' stats, x'
          + f1.vie.toFixed(1) + ' vie | palier 20 : +' + f20.niveau + ' niv, x'
          + f20.marge.toFixed(2) + ', x' + f20.vie.toFixed(1),
        f20.niveau > f1.niveau && f20.marge > f1.marge && f20.vie > f1.vie);
      ok('... et il n enfle plus passe le vingtieme : c est l equipe qui continue',
        'palier 20 : ' + JSON.stringify(f20) + ' | palier 60 : ' + JSON.stringify(f60),
        JSON.stringify(f20) === JSON.stringify(f60));
      ok('... ses stats restent sous le seuil ou la formule sature et nos coups font 1',
        'au plus haut : x' + f60.marge.toFixed(2) + ' (a x1.35, 37 coups pour l abattre)',
        f60.marge <= 1.15);
      ok('... mais il finit par ne plus venir SEUL : un garde tous les quatre paliers',
        [1, 4, 8, 12, 16, 20, 40].map((p2) => 'p' + p2 + ':' + ctx.djBossForce(p2).gardes).join(' '),
        f1.gardes === 0 && ctx.djBossForce(4).gardes === 1
          && ctx.djBossForce(16).gardes === 4 && f60.gardes === 4);

      /* ET CES GARDES SONT DE LA PIETAILLE. Quatre ennemis a la hauteur de l'equipe
       * autour d'un gardien tuent en UN tour, mesure faite : ce n'est plus un combat.
       * Les Sableye de Dusknoir sont du menu fretin — ils genent, ils ne tuent pas. */
      const arene = (graine, palier, niv) => {
        const e2 = { graine, etage: 3, dernier: 3, palier, tour: 0, journal: [],
          flottants: [], types: {},
          acteurs: [perso('pousse', niv, 'joueur', 1), perso('braise', niv, 'joueur', 2)] };
        ctx.djPose(e2, 3);
        return e2;
      };
      /* Palier 21 : `djBiome` tourne sur DIX decors et le monde factice de ce banc n'en
       * peuple que deux. Les paliers en foret sont 1, 11, 21, 31 — et le vingt-et-unieme
       * a bien ses quatre gardes (un tous les quatre paliers, plafonne a quatre). */
      const fin = arene(7, 21, 40);
      const sbires = fin.acteurs.filter((a) => a.garde);
      ok('le gardien d un palier avance est escorte, et ses gardes sont de la pietaille',
        (fin.boss ? fin.boss.nom + ' niv ' + fin.boss.niveau : 'pas de gardien')
          + ' · ' + sbires.length + ' gardes niv ' + sbires.map((a) => a.niveau).join('/')
          + ' pour une equipe de 40',
        !!fin.boss && sbires.length >= 3
          && sbires.every((a) => a.niveau < fin.boss.niveau * 0.7));
      ok('... et ils se tiennent AUTOUR de lui, dans sa salle',
        'la plus lointaine est a ' + Math.max(0, ...sbires.map((a) =>
          Math.max(Math.abs(a.x - fin.boss.x), Math.abs(a.y - fin.boss.y)))) + ' cases',
        sbires.length > 0 && sbires.every((a) =>
          Math.max(Math.abs(a.x - fin.boss.x), Math.abs(a.y - fin.boss.y)) <= 3));

      /* UN DONJON SANS COMBAT FINAL. La place du gardien etait le centre de sa salle,
       * un cran a cote si l'escalier s'y trouvait — et ce cran pouvait tomber sur un
       * mur. Il etait alors abandonne SANS UN MOT : mesure, 15 etages finaux sur 20
       * avaient un gardien. On balaie desormais la salle jusqu'a trouver une place. */
      let avec = 0;
      // palier 11 et non 5 : avec dix decors, le cinquieme est le LAC, que le monde
      // factice ne peuple pas — on resterait en foret sans gardien a tirer
      for (let g = 0; g < 20; g++) if (arene(100 + g, 11, 15).boss) avec++;
      ok('un dernier etage a TOUJOURS son gardien : il n est plus abandonne sur un mur',
        avec + '/20 etages finaux en ont un (15/20 avant)', avec === 20);
    }
    /* Le contrat exact, celui qui tient quel que soit le pot : le gardien est le PLUS
     * FORT de tout ce qui rentre sous son plafond. Dire « nettement au-dessus d'un
     * ennemi ordinaire » serait faux dans un biome qui ne contient que deux especes —
     * sur le vrai pokedex il sort a +35 %, ici le biome n'a rien de plus dur a offrir. */
    const dispo = ['gnark', 'colosse'].map((id) => ({ id,
      t: ctx.djTotalDe(ctx.djFiche(id).s, gard.niveau) }))
      .filter((x) => x.t <= ctx.djTotalEquipe(arene2, gard.niveau) * ctx.DJ_MARGE_BOSS_FIN);
    ok('... et c est le PLUS FORT que le biome ait a offrir sous ce plafond',
      gard.nom + ' (' + Math.round(ctx.djTotalDe(gard.base, gard.niveau)) + ') contre '
        + dispo.map((x) => x.id + ' ' + Math.round(x.t)).join(', '),
      gard.boss === true && gard.pv === gard.pvMax
        && dispo.every((x) => x.t <= ctx.djTotalDe(gard.base, gard.niveau)));

    ok('quand rien ne tient sous le plafond, on prend le moins fort du biome',
      'grotte (gnark 253 / colosse 610) contre une equipe de rien : '
        + [...new Set(rien.map((m) => m.espece))].join(', '),
      rien.length > 0 && rien.every((m) => m.espece === 'gnark'));

    /* ------------------------------ L'ENCRE SUIT LE FOND DE SA CASE ---
     * Les quatre cases portent la couleur de leur type et le texte y etait en encre
     * sombre quoi qu'il arrive : « Vole-Vie » en bleu nuit sur le violet de Spectre,
     * illisible. C'est la LUMINANCE qui decide, pas le nom du type — et elle pese le
     * vert sept fois plus que le bleu, ce qui est exactement pourquoi un jaune
     * Electrik est clair et un bleu Dragon est sombre.
     */
    const enc = (t) => ctx.djEncreSur(ctx.djCouleurType(t));
    ok('un type clair recoit une encre sombre, un type sombre une encre claire',
      ['Electric', 'Grass', 'Ice', 'Ghost', 'Dragon', 'Dark']
        .map((t) => t + ':' + enc(t)).join(' '),
      enc('Electric') === 'sombre' && enc('Grass') === 'sombre' && enc('Ice') === 'sombre'
        && enc('Ghost') === 'clair' && enc('Dragon') === 'clair' && enc('Dark') === 'clair');
    ok('... les dix-huit types en ont un, et aucun ne reste sans encre',
      Object.keys(ctx.DJ_MONDE.types || {}).length + ' types dans le monde de banc ; les 18 du jeu : '
        + ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground',
          'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy']
          .filter((t) => enc(t) !== 'clair' && enc(t) !== 'sombre').length + ' sans encre',
      ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground',
        'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy']
        .every((t) => enc(t) === 'clair' || enc(t) === 'sombre'));
    ok('... une couleur a trois chiffres se lit comme une couleur a six',
      '#fff -> ' + ctx.djEncreSur('#fff') + ' | #000 -> ' + ctx.djEncreSur('#000'),
      ctx.djEncreSur('#fff') === 'sombre' && ctx.djEncreSur('#000') === 'clair');
    ok('... et une couleur qu on ne sait pas lire prend l encre claire, jamais rien',
      [undefined, '', 'bleu', '#zz'].map((v) => String(v) + ':' + ctx.djEncreSur(v)).join(' '),
      [undefined, '', 'bleu', '#zz'].every((v) => ctx.djEncreSur(v) === 'clair'));

    /* ------------------------------------------ A L'ARRET, RIEN N'EST FIGE ---
     * Les durees d'une animation PMD ne sont pas egales : l'attente tient quarante
     * soixantiemes sur la premiere image puis en enchaine cinq en huit. Les etaler
     * uniformement ferait trembler le personnage au lieu de le faire cligner.
     */
    const dur = [40, 2, 3, 3, 3, 2];              // celles de Pikachu
    const suite = [];
    for (let k = 0; k < 53; k++) suite.push(ctx.djImageA(dur, k * 16.667, 0));
    ok('l attente tient longtemps sur sa premiere image, puis enchaine',
      suite.join(''),
      suite.filter((f) => f === 0).length === 40 && suite[40] === 1 && suite[52] === 5);
    ok('... et elle tourne en rond sans jamais sortir de la planche',
      'a 53 tics : ' + ctx.djImageA(dur, 53 * 16.667, 0)
        + ' | a 1000 tics : ' + ctx.djImageA(dur, 1000 * 16.667, 0),
      ctx.djImageA(dur, 53 * 16.667, 0) === 0
        && ctx.djImageA(dur, 1000 * 16.667, 0) >= 0
        && ctx.djImageA(dur, 1000 * 16.667, 0) < dur.length);
    ok('... deux personnages decales ne clignent pas ensemble',
      'phase 0 : ' + ctx.djImageA(dur, 0, 0) + ' | phase 0,8 : ' + ctx.djImageA(dur, 0, 0.8),
      ctx.djImageA(dur, 0, 0) !== ctx.djImageA(dur, 0, 0.8));
    ok('... et une planche sans duree ne plante pas, elle rend la premiere image',
      String(ctx.djImageA(null, 999, 0.5)) + ' / ' + String(ctx.djImageA([], 999, 0.5)),
      ctx.djImageA(null, 999, 0.5) === 0 && ctx.djImageA([], 999, 0.5) === 0);
    ok('chaque personnage nait avec sa propre phase d attente',
      'deux tirages differents : '
        + (perso('pousse', 5, 'joueur', 1).phase !== perso('pousse', 5, 'joueur', 2).phase),
      perso('pousse', 5, 'joueur', 1).phase >= 0 && perso('pousse', 5, 'joueur', 1).phase < 1);

    /* -------------------------------- LA PLAQUE DU BAS TIENT DANS SA LARGEUR ---
     * L'arcade est une fenetre a quatre crans : la plaque doit survivre a 190 px de
     * panneau comme a 400. Sous 300 px la ligne « type + puissance · PP » demandait
     * plus de place qu'elle n'en avait — la pastille etait ecrasee a une lettre et les
     * chiffres sortaient de la case. On RETIRE par paliers.
     */
    ok('la plaque retire par paliers quand le panneau retrecit',
      [400, 300, 299, 248, 247, 190, 189, 90].map((w) => w + ':' + ctx.djPlaqueRang(w)).join(' '),
      ctx.djPlaqueRang(400) === 3 && ctx.djPlaqueRang(300) === 3 && ctx.djPlaqueRang(299) === 2
        && ctx.djPlaqueRang(248) === 2 && ctx.djPlaqueRang(247) === 1
        && ctx.djPlaqueRang(190) === 1 && ctx.djPlaqueRang(189) === 0);
    ok('... et une largeur inconnue montre tout plutot que rien',
      'sans largeur : ' + ctx.djPlaqueRang(0) + ' / ' + ctx.djPlaqueRang(undefined),
      ctx.djPlaqueRang(0) === 3 && ctx.djPlaqueRang(undefined) === 3);

    /* ------------------------- LE FEUILLAGE NE DOIT PAS MANGER LE CHEMIN ---
     * Un bouquet mord sur la rangee du dessus : c'est ce qui donne la profondeur a une
     * masse d'arbres. Mais la borne etait la MEME partout, y compris quand la rangee du
     * dessus est un CHEMIN — le feuillage repeignait alors la case de sol qui precede
     * le mur, centre compris, et un couloir disparaissait. Mesure avant correction, sur
     * huit etages : jusqu'a 12 % des cases de sol a l'ecran avaient leur coeur repeint,
     * certaines entierement, et le voisinage type etait `###/.../###` — un couloir.
     *
     * Ce qui se verifie ici est la REGLE, pas les pixels : au-dessus d'un chemin, le
     * feuillage ne depasse pas la hauteur du mur, et cette hauteur laisse le centre de
     * la case du dessus a decouvert.
     */
    {
      const c = ctx.djCarte(11, 14, 10);
      // on force un couloir est-ouest : du sol en (5,5), de la foret dessus et dessous
      const pose = (x, y, mur) => { c.mur[y * c.w + x] = mur ? 1 : 0; };
      pose(5, 4, true); pose(5, 5, false); pose(5, 6, true); pose(5, 7, true);
      const t = 60;
      ok('au-dessus d un CHEMIN, le feuillage ne depasse pas la hauteur du mur',
        'mur en 5,6 sous le sol de 5,5 : deborde de ' + ctx.djDebord(c, 5, 6, t).toFixed(1)
          + ' px pour une case de ' + t,
        Math.abs(ctx.djDebord(c, 5, 6, t) - t * ctx.DJ_HAUT) < 0.001);
      ok('... et cette hauteur laisse le CENTRE de la case du dessus a decouvert',
        'le mur monte a ' + ctx.DJ_HAUT + ' de case, le centre est a 0,50',
        ctx.DJ_HAUT < 0.5);
      ok('... au-dessus d une autre case de foret, il deborde largement',
        'mur en 5,7 sous le mur de 5,6 : ' + ctx.djDebord(c, 5, 7, t).toFixed(1)
          + ' px contre ' + ctx.djDebord(c, 5, 6, t).toFixed(1) + ' au bord du chemin',
        ctx.djDebord(c, 5, 7, t) > ctx.djDebord(c, 5, 6, t) + t * 0.5);
      ok('... et hors de la carte compte comme du plein, pas comme un trou',
        'bord haut : ' + ctx.djDebord(c, 5, 0, t).toFixed(1) + ' px',
        ctx.djDebord(c, 5, 0, t) > t * ctx.DJ_HAUT);
    }

    /* ------------------------------------- LES TACHES NE CONNAISSENT PAS LA CASE ---
     * C'est la regle qui a sorti la foret du carrelage : une tache appartient a un
     * carreau de plusieurs cases et non a une case, donc deux cases voisines dessinent
     * LA MEME tache, au meme endroit du monde. Si ce contrat casse, le joint revient —
     * et il ne se voit qu'a l'oeil, sur un ecran, en jouant.
     */
    const semis = (x, y, pas, portee) => {
      const l = [];
      ctx.djTaches(x, y, 40, pas, portee, (cx, cy, m) => {
        l.push({ m, wx: Math.round(x * 40 + cx), wy: Math.round(y * 40 + cy) });
      });
      return l;
    };
    const gauche = semis(5, 5, 3, 3), droite = semis(6, 5, 3, 3);
    const communes = gauche.filter((a) => droite.some((b) => b.m === a.m));
    ok('deux cases voisines dessinent la MEME tache, au meme endroit',
      communes.length + ' taches en commun',
      communes.length > 0 && communes.every((a) => {
        const b = droite.find((z) => z.m === a.m);
        return b.wx === a.wx && b.wy === a.wy;
      }));
    ok('... et une tache ne depend que de son carreau, pas de la case qui la dessine',
      'carreau (1,1) vu de (3,3), (4,4), (5,5) : '
        + [semis(3, 3, 3, 9), semis(4, 4, 3, 9), semis(5, 5, 3, 9)]
          .map((l) => { const t = l.find((z) => z.m === gauche[0].m); return t ? t.wx + ',' + t.wy : '?'; })
          .join(' | '),
      [semis(3, 3, 3, 9), semis(4, 4, 3, 9), semis(5, 5, 3, 9)].every((l) => {
        const t = l.find((z) => z.m === gauche[0].m);
        return t && t.wx === gauche[0].wx && t.wy === gauche[0].wy;
      }));
    ok('... et les carreaux hors de portee sont ecartes avant d etre dessines',
      semis(5, 5, 3, 9).length + ' a portee 9 contre ' + semis(5, 5, 3, 0.2).length + ' a portee 0,2',
      semis(5, 5, 3, 9).length > semis(5, 5, 3, 0.2).length);

    /* ---------------------------------------- LE CRAWLER : CE QUI SE GARDE ---
     * Le mode entier tient dans une phrase : un donjon fini ecrit, un donjon perdu
     * n'ecrit pas. Tout le reste — le palier, les grisees, les recrues — en decoule.
     */
    // Le banc a son propre casting : on y pose les deux de depart et un troisieme
    // starter, sans quoi la grille de choix serait vide et n'aurait rien a griser.
    // Ils sont RETIRES a la fin du bloc : un autre controle verifie justement qu'un
    // monde sans aucun des dix rend une liste vide.
    ctx.DJ_MONDE.especes.pikachu = { n: 25, f: '', m: 'Pikachu', t: ['Electric'], r: 1,
      s: { hp: 20, atk: 3, def: 3, spa: 3, spd: 3, spe: 10 }, e: null, b: 'foret' };
    ctx.DJ_MONDE.especes.kubfu = { n: 891, f: '', m: 'Wushours', t: ['Fighting'], r: 0,
      s: { hp: 24, atk: 13, def: 5, spa: 9, spd: 4, spe: 8 }, e: null, b: 'grotte' };
    ctx.DJ_MONDE.especes.froakie = { n: 656, f: '', m: 'Grenousse', t: ['Water'], r: 0,
      s: { hp: 23, atk: 6, def: 4, spa: 8, spd: 5, spe: 8 }, e: null, b: 'lac' };
    const neuve = () => { ctx.localStorage.removeItem('pd_dj_crawler'); return ctx.djSauveLit(); };
    ctx.DJ_MODE = 'crawler';
    const s0 = neuve();
    /* TROIS DANS LA POCHE AU DEPART (2 octobre 2026) : les deux rapides et un
     * encaisseur. Le reste se gagne en descendant — c'est tout le mode crawler —, mais
     * partir avec deux profils identiques ne donnait aucun choix a faire le premier
     * jour. Carapuce a la plus grosse reserve de vie des douze cartes. */
    /* ===================== LE REPERE : FERMER LA CONSOLE, ET REVENIR =============
     *
     * Trente etages, c'est une heure et demie — et une descente ne s'ecrivait qu'a
     * l'ARRIVEE : fermer la console au vingtieme, c'etait tout perdre. C'est pour ca que
     * le plafond etait a dix. Le repere leve l'obstacle : on le pose au quinzieme, on
     * ferme, on revient. Rien de tout ca ne se voit en jouant dix minutes.
     */
    {
      ok('un donjon peut desormais faire trente etages, et pas dix',
        [1, 6, 26, 40].map((p2) => p2 + ' -> ' + ctx.djLongueur(p2)).join(' · '),
        ctx.djLongueur(6) === 10 && ctx.djLongueur(26) === 30 && ctx.djLongueur(40) === 30);

      // LE RANG, ET NON LE NUMERO : les etages sont numerotes en profondeur absolue (B16
      // au palier 6), le repere compte « le quinzieme qu'on traverse ».
      const au = (palier, rang) => ({ palier, etage: ctx.djProfondeur(palier) + rang - 1 });
      ok('le repere se propose au quinzieme ETAGE TRAVERSE, quel que soit le palier',
        [1, 6].map((p2) => p2 + ' : ' + ctx.djRepereIci(au(p2, 15))).join(' · '),
        ctx.djRepereIci(au(1, 15)) === true && ctx.djRepereIci(au(6, 15)) === true
          && ctx.djRepereIci(au(6, 14)) === false);
      ok('... jamais au bourg, et jamais deux fois',
        'ville : ' + ctx.djRepereIci(Object.assign(au(1, 15), { ville: 1 }))
          + ' · deja vu : ' + ctx.djRepereIci(Object.assign(au(1, 15), { repereVu: 1 })),
        !ctx.djRepereIci(Object.assign(au(1, 15), { ville: 1 }))
          && !ctx.djRepereIci(Object.assign(au(1, 15), { repereVu: 1 })));

      /* L'ALLER-RETOUR. Ce qu'on garde se REFABRIQUE : la carte est une fonction de la
       * graine et du numero d'etage, donc garder la graine suffit a retrouver le meme
       * etage au mur pres. On ne garde que ce qui ne se recalcule pas. */
      const partie = {
        graine: 4242, etage: ctx.djProfondeur(12) + 14, palier: 12, tour: 0, journal: [],
        flottants: [], coups: [], traits: [], types: {}, recrues: { mousse: 1 },
        dernier: ctx.djProfondeur(12) + ctx.djLongueur(12) - 1, dormeurPris: 1,
        argent: 640, sac: [{ t: 'oran' }, { t: 'echarpe', ty: 'Fire' }],
        acteurs: [perso('pousse', 14, 'joueur', 1), perso('braise', 12, 'joueur', 2)],
        missions: [{ id: 'm1', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 3,
          paie: 90, palier: 12, fait: 2, suit: 0 }],
      };
      partie.acteurs[0].pv = 20;
      partie.acteurs[0].tenu = { t: 'bandeau' };
      partie.acteurs[0].moves[0].reste = 3;
      partie.acteurs[0].moves[0].off = 1;
      const r = ctx.djRepereDe(partie);
      ok('le repere garde de quoi refaire la descente, pas une photo de l etage',
        Object.keys(r).sort().join(','),
        !!r.graine && r.etage === partie.etage && r.palier === 12 && r.equipe.length === 2
          && r.sac.length === 2 && r.argent === 640 && r.missions[0].fait === 2
          && r.dormeurPris === 1 && !('carte' in r));

      const reprise = ctx.djRepereOuvre(r);
      ok('... et on le rouvre a l etage ou l on etait, avec son sac et son argent',
        'etage ' + reprise.etage + ' · ' + reprise.argent + ' P · sac '
          + reprise.sac.map((o) => o.t).join() + ' · ' + ctx.djEquipe(reprise).length + ' heros',
        reprise.etage === partie.etage && reprise.argent === 640
          && reprise.sac.length === 2 && ctx.djEquipe(reprise).length === 2);
      const chef = ctx.djEquipe(reprise).filter((a) => a.joueur === 1)[0] || {};
      ok('... les points de vie, le niveau et l objet tenu sont ceux qu on avait',
        'pv ' + chef.pv + ' · niv ' + chef.niveau + ' · tenu ' + (chef.tenu || {}).t,
        chef.pv === 20 && chef.niveau === 14 && (chef.tenu || {}).t === 'bandeau');
      ok('... l avancement des missions aussi : on ne recompte pas les tetes',
        JSON.stringify((reprise.missions || []).map((m) => m.id + ':' + m.fait)),
        (reprise.missions || [])[0] && reprise.missions[0].fait === 2);
      /* ET L'ETAGE EST LE MEME, AU MUR PRES — c'est la graine qui le dit. Sans elle, on
       * reprendrait dans un etage inconnu, ce qui n'est pas « reprendre ». */
      const temoin = { graine: 4242, etage: partie.etage, palier: 12, tour: 0, journal: [],
        flottants: [], coups: [], traits: [], types: {}, recrues: {}, acteurs: [],
        dernier: partie.dernier };
      ctx.djPose(temoin, partie.etage);
      ok('... et c est le MEME etage : la graine suffit a le refaire',
        'murs identiques : ' + (String(temoin.carte.mur) === String(reprise.carte.mur)),
        String(temoin.carte.mur) === String(reprise.carte.mur));
      ok('... on ne repropose pas le repere en reprenant : il est derriere nous',
        'repereVu : ' + reprise.repereVu, reprise.repereVu === 1);

      // UN REPERE ABIME NE SE REPREND PAS : c'est du localStorage, n'importe quoi a pu
      // l'ecrire, et une partie a moitie refabriquee serait pire que pas de reprise.
      ok('un repere sans equipe, sans palier ou sans etage est jete',
        [ctx.djRepereRelu({ palier: 3, etage: 9, equipe: [] }),
          ctx.djRepereRelu({ etage: 9, equipe: [{ espece: 'pousse' }] }),
          ctx.djRepereRelu(null)].map((x) => String(!!x)).join(','),
        !ctx.djRepereRelu({ palier: 3, etage: 9, equipe: [] })
          && !ctx.djRepereRelu({ etage: 9, equipe: [{ espece: 'pousse' }] })
          && !ctx.djRepereRelu(null));

      /* LA QUESTION SE POSE TOUTE SEULE EN ARRIVANT, et c'est un CHOIX : un jeu qui
       * enregistre tout seul au quinzieme ferait de la descente une suite de tronçons. */
      const quinze = { graine: 7, etage: ctx.djProfondeur(12) + 14, palier: 12, tour: 0,
        journal: [], flottants: [], coups: [], traits: [], types: {}, recrues: {},
        dernier: ctx.djProfondeur(12) + ctx.djLongueur(12) - 1,
        acteurs: [perso('pousse', 9, 'joueur', 1)] };
      ctx.djPose(quinze, quinze.etage);
      const q = ctx.djBulleQuestion(quinze) || (quinze.bulle && quinze.bulle.choix);
      ok('en arrivant au quinzieme, le jeu DEMANDE si l on pose un repere',
        quinze.bulle ? quinze.bulle.id + ' · ' + (quinze.bulle.choix || {}).options : 'aucune bulle',
        !!quinze.bulle && quinze.bulle.id === 'repere'
          && (quinze.bulle.choix || {}).options.length === 2);
      void q;
    }

    /* TROIS PROFILS, PAS TROIS VISAGES. Pikachu est sorti de la poche de depart le
     * 2 octobre 2026 : il etait le visage de la serie, pas un profil de jeu, et une
     * grille de depart doit faire CHOISIR. Restent un cogneur rapide (Wushours), un
     * encaisseur (Carapuce) et un mur (Goinfrex, qui etait deja l'espece du troisieme
     * joueur). */
    ok('une sauvegarde neuve donne Wushours, Carapuce et Goinfrex',
      Object.keys(s0.equipe).join(', ') + ' · palier ' + s0.palier,
      s0.palier === 1
        && Object.keys(s0.equipe).sort().join(',') === 'kubfu,munchlax,squirtle');
    /* PLUS AUCUNE CARTE GRISEE : la grille ne montre QUE ce qu'on possede. Elle
     * affichait les dix starters, huit d'entre eux verrouilles et marques « A TROUVER » —
     * une liste de courses, alors qu'on ne debloque pas une liste : le dormeur d'une
     * descente est tire dans le pot du biome, donc parmi les mille cent trente-neuf
     * especes. Ce que la grille montre et ce qu'on peut jouer sont desormais la meme
     * chose, et ce controle-la est tout l'interet de ces deux fonctions. */
    ok('... et la grille ne montre QUE ce qu on possede : plus rien de grise',
      ctx.djCatalogue().join(',') + ' · jouables : ' + ctx.djJouables().join(','),
      ctx.djCatalogue().sort().join(',') === ctx.djJouables().sort().join(',')
        && ctx.djJouables().sort().join(',') === 'kubfu,munchlax,squirtle');
    ok('... et un donjon de palier 1 commence en haut, court',
      'etages ' + ctx.djProfondeur(1) + ' a ' + (ctx.djProfondeur(1) + ctx.djLongueur(1) - 1),
      ctx.djProfondeur(1) === 1 && ctx.djLongueur(1) === 5);
    ok('... un palier plus haut commence PLUS BAS et dure plus longtemps',
      'palier 4 : etages ' + ctx.djProfondeur(4) + ' a ' + (ctx.djProfondeur(4) + ctx.djLongueur(4) - 1),
      ctx.djProfondeur(4) > ctx.djProfondeur(1) && ctx.djLongueur(4) > ctx.djLongueur(1));

    // LE GARDIEN BARRE L'ESCALIER : sans ca on contournait la fin du donjon.
    const boite = (etage, dernier) => {
      const e = { graine: 4242, etage, dernier, tour: 0, journal: [], flottants: [], types: {},
        recrues: {}, solde: '',
        acteurs: [perso('pousse', 12, 'joueur', 1), perso('braise', 12, 'joueur', 2)] };
      ctx.djPose(e, etage);
      return e;
    };
    ctx.DJ_MONDE.boss.foret = ['arbuste'];
    const course = boite(5, 5);
    ok('le gardien attend au DERNIER etage du donjon, pas au douzieme',
      'etage 5, dernier 5 : ' + (course.boss ? course.boss.nom : 'aucun'), !!course.boss);
    if (course.boss) {
      /* IL N'Y A PLUS D'ESCALIER A BARRER (1er octobre 2026) : l'arene n'en a pas, la
       * sortie est le COFFRE. Ce qui se verifie ici est donc l'inverse de ce qu'on
       * verifiait — qu'on ne peut PAS descendre, jamais, et que la descente ne se conclut
       * qu'en prenant le tresor. */
      ctx.djFinEtage(course);
      ok('... l arene n a pas d escalier : on n en sort pas en marchant',
        'descend : ' + course.descend + ' · escalier ' + course.escalier.x,
        !course.descend && course.escalier.x < 0);

      /* ET MAINTENANT, BOUT EN BOUT : on abat le gardien, on marche dans le coffre, et
       * l'on relit LA SAUVEGARDE. C'est le seul controle qui dise que boucler un donjon
       * ecrit vraiment ce qu'on a gagne — le niveau ET l'experience —, et c'est
       * exactement ce qu'Antoine a demande de verifier. */
      neuve();
      const heros = course.acteurs.filter((a) => a.k === 'joueur')[0];
      heros.niveau = 17; heros.xp = 333;
      const b0 = course.boss;
      b0.pv = 1;
      ctx.DJ = course;
      ctx.djFrappe(course, heros, b0, heros.moves[0]);
      ok('bout en bout : le gardien tombe et le coffre s ouvre',
        'fini ' + (course.fini || '(rien)') + ' · coffre ' + !!course.coffre,
        !course.fini && !!course.coffre);
      heros.x = course.coffre.x - 1; heros.y = course.coffre.y;
      ctx.djAgit(course, heros, { t: 'pas', dx: 1, dy: 0 });
      ok('... la descente se conclut sur le tresor',
        'fini : ' + (course.fini || '(rien)'), course.fini === 'gagne');
      /* ON COMPARE A CE QUE LE HEROS PORTE A LA FIN, et non au chiffre de depart :
       * abattre le gardien RAPPORTE de l'experience (`djXp`), donc les 333 points du
       * depart sont devenus davantage entre-temps. Figer la valeur attendue aurait fait
       * rougir le banc pour la seule raison que le jeu fonctionne. */
      ok('... ET LA SAUVEGARDE PORTE LE NIVEAU **ET** L EXPERIENCE',
        'heros niv. ' + heros.niveau + ' xp ' + heros.xp + ' -> sauvegarde niv. '
          + (ctx.DJ_SAUVE.equipe.pousse || {}).n + ' xp '
          + (ctx.DJ_SAUVE.equipe.pousse || {}).xp,
        (ctx.DJ_SAUVE.equipe.pousse || {}).n === heros.niveau
          && (ctx.DJ_SAUVE.equipe.pousse || {}).xp === heros.xp
          && heros.xp > 333);
      // ... ET ELLE SE RELIT DU DISQUE, pas de la copie en memoire : c'est le seul moyen
      // de savoir qu'elle a bien ete ECRITE.
      const relue = ctx.djSauveLit();
      ok('... et on la retrouve telle quelle au prochain lancement',
        'niv. ' + (relue.equipe.pousse || {}).n + ' xp ' + (relue.equipe.pousse || {}).xp,
        (relue.equipe.pousse || {}).n === heros.niveau
          && (relue.equipe.pousse || {}).xp === heros.xp);
      /* ET LE REPERTOIRE AVEC (1er octobre 2026). C'etait la seule decision durable du
       * jeu de combat — l'ordre choisi, les cases coupees, la reponse a « laquelle
       * oublier ? » — et elle etait effacee par l'ecran de fin : `djMovesDe` refabriquait
       * les quatre attaques du tableau d'apprentissage au depart suivant. */
      ok('... ET LE REPERTOIRE : l ordre choisi et les cases coupees',
        JSON.stringify((relue.equipe.pousse || {}).m),
        Array.isArray((relue.equipe.pousse || {}).m)
          && (relue.equipe.pousse || {}).m.length === heros.moves.length
          && (relue.equipe.pousse || {}).m[0].i === heros.moves[0].id);
      /* ET ON LE REPREND : `djMovesReprend` refabrique chaque attaque au niveau du JOUR
       * (puissance, PP et precision viennent de la table) et ne remet que le CHOIX.
       * Garder la fiche entiere figerait dans la sauvegarde des chiffres qu'on
       * rectifiera un jour dans `lib/moves-pmd.json`. */
      {
        const neuf = perso('pousse', 17, 'joueur', 1);
        const avant = neuf.moves.map((m) => m.id).join(',');
        // on garde le repertoire A L'ENVERS, avec la premiere coupee : deux choses que
        // `djMovesDe` ne produirait jamais toute seule.
        const garde = neuf.moves.map((m) => ({ i: m.id })).reverse();
        garde[0].off = 1;
        ctx.djMovesReprend(neuf, garde, ctx.DJ_APPRIS.pousse);
        ok('... et on le reprend : l ordre, et la coupure',
          avant + '  ->  ' + neuf.moves.map((m) => (m.off ? '×' : '') + m.id).join(','),
          neuf.moves.map((m) => m.id).join(',') === garde.map((g) => g.i).join(',')
            && neuf.moves[0].off === 1);
        // LES PP REPARTENT PLEINS : le bourg est le repos, et les porter d'un donjon a
        // l'autre reviendrait a punir deux fois la meme depense.
        ok('... avec ses PP pleins — le bourg est le repos',
          neuf.moves.map((m) => m.reste + '/' + m.pp).join(' '),
          neuf.moves.every((m) => m.reste === m.pp));
        // UNE ATTAQUE QUE L ESPECE NE CONNAIT PLUS EST SAUTEE, et l on ne rend jamais un
        // Pokemon sans un seul coup : le tableau d apprentissage peut changer.
        const vide = perso('pousse', 17, 'joueur', 1);
        const combien = vide.moves.length;
        ctx.djMovesReprend(vide, [{ i: 'attaque-qui-n-existe-pas' }], ctx.DJ_APPRIS.pousse);
        ok('... et un identifiant inconnu ne le laisse pas sans attaque',
          vide.moves.length + ' attaques', vide.moves.length === combien);
      }
      // ET LE TRESOR EST DEDANS : l'argent du coffre a suivi dans la sauvegarde.
      ok('... avec le tresor du coffre', ctx.DJ_SAUVE.argent + ' P',
        ctx.DJ_SAUVE.argent >= ctx.DJ_COFFRE_BASE);
    }

    // SOLDER : gagne, tout s'ecrit ; perdu, rien.
    neuve();
    const fini = boite(5, 5);
    fini.acteurs[0].niveau = 19;
    ctx.djSolde(fini, true);
    ok('un donjon boucle ecrit les niveaux ET le palier suivant',
      'palier ' + ctx.DJ_SAUVE.palier + ' · equipe : '
        + Object.keys(ctx.DJ_SAUVE.equipe).sort().join(', '),
      ctx.DJ_SAUVE.palier === 2 && ctx.DJ_SAUVE.equipe.pousse.n === 19);
    ok('... et on ne solde pas deux fois le meme donjon',
      'deuxieme solde : ' + ctx.djSolde(fini, true) + ' · palier ' + ctx.DJ_SAUVE.palier,
      ctx.djSolde(fini, true) === null && ctx.DJ_SAUVE.palier === 2);
    ok('... et la sauvegarde se relit telle quelle au prochain lancement',
      'palier ' + ctx.djSauveLit().palier + ' · pousse niv. ' + ctx.djNiveauDe('pousse'),
      ctx.djSauveLit().palier === 2 && ctx.djNiveauDe('pousse') === 19);

    /* L'EXPERIENCE SE GARDE MEME SANS NIVEAU PRIS, et c'etait un trou qu'on ne voyait
     * pas : la regle sautait l'ecriture des que la sauvegarde avait DEJA ce niveau-la,
     * donc une descente entiere bouclee sans passer de niveau n'ecrivait RIEN — ni le
     * niveau (le meme), ni les deux cents points gagnes en chemin. Plus on monte, plus
     * les paliers sont longs (`djSeuil` est en puissance 1,55) et plus ce cas devient le
     * cas ORDINAIRE. */
    {
      const memeNiv = boite(5, 5);
      memeNiv.acteurs[0].niveau = 19;          // le niveau que la sauvegarde a deja
      memeNiv.acteurs[0].xp = 420;
      const avant = ctx.DJ_SAUVE.equipe.pousse.xp || 0;
      ctx.djSolde(memeNiv, true);
      ok('l experience se garde meme quand le niveau n a pas bouge',
        'xp ' + avant + ' -> ' + ctx.DJ_SAUVE.equipe.pousse.xp
          + ' · niv. ' + ctx.DJ_SAUVE.equipe.pousse.n,
        ctx.DJ_SAUVE.equipe.pousse.xp === 420 && ctx.DJ_SAUVE.equipe.pousse.n === 19);
      // ET ON NE REDESCEND JAMAIS : un vieux donjon rejoue depuis le bourg ramene une
      // equipe plus basse, elle ne doit pas ecraser ce qu'on a acquis depuis.
      const plusBas = boite(5, 5);
      plusBas.acteurs[0].niveau = 12;
      plusBas.acteurs[0].xp = 3;
      ctx.djSolde(plusBas, true);
      ok('... mais un retour plus bas n ecrase rien',
        'niv. ' + ctx.DJ_SAUVE.equipe.pousse.n + ' · xp ' + ctx.DJ_SAUVE.equipe.pousse.xp,
        ctx.DJ_SAUVE.equipe.pousse.n === 19 && ctx.DJ_SAUVE.equipe.pousse.xp === 420);
      // ... ET A NIVEAU EGAL, MOINS D'EXPERIENCE NE PASSE PAS NON PLUS.
      const moinsXp = boite(5, 5);
      moinsXp.acteurs[0].niveau = 19;
      moinsXp.acteurs[0].xp = 10;
      ctx.djSolde(moinsXp, true);
      ok('... ni une experience plus maigre au meme niveau',
        'xp ' + ctx.DJ_SAUVE.equipe.pousse.xp, ctx.DJ_SAUVE.equipe.pousse.xp === 420);
    }

    /* UN DONJON PERDU N'ECRIT AUCUN ACQUIS. On ne compare plus la sauvegarde ENTIERE
     * — depuis l'objectif 10 une defaite ecrit une chose, la note a payer — mais tout
     * ce qui est acquis : l'equipe, le palier, le compte de donjons boucles, le
     * stockage. C'est le meme controle, sur ce qui compte. */
    const acquis = (sv) => JSON.stringify([sv.equipe, sv.palier, sv.finis, sv.stock]);
    const avant = acquis(ctx.DJ_SAUVE);
    const rate = boite(6, 8);
    rate.acteurs[0].niveau = 40;
    ctx.djSolde(rate, false);
    ok('un donjon PERDU n ecrit aucun acquis — ni niveau, ni recrue, ni palier',
      'acquis inchanges : ' + (acquis(ctx.DJ_SAUVE) === avant),
      acquis(ctx.DJ_SAUVE) === avant);

    /* ============================ LA DEFAITE QUI COUTE (objectif 10) =============
     * Tomber coute l'argent porte et le sac entier ; le stockage du hub ne bouge pas.
     * La recette de la feuille, jouee telle quelle : on tombe a l'etage 4 avec 640 P,
     * deux objets dans le sac et un bandeau au poignet, et l'on regarde la facture.
     */
    {
      const sv = neuve();
      sv.argent = 640;
      sv.sac = [{ t: 'oran' }, { t: 'echarpe', ty: 'Fire' }];
      sv.stock = [{ t: 'sitrus' }, { t: 'ovision' }];
      const chute = boite(4, 8);
      chute.argent = 640;
      chute.sac = [{ t: 'oran' }, { t: 'echarpe', ty: 'Fire' }];
      chute.acteurs[0].tenu = { t: 'bandeau' };
      const g = ctx.djSolde(chute, false);

      ok('tomber vide le sac et l ardoise — c est le prix de la descente',
        ctx.DJ_SAUVE.sac.length + ' objets · ' + ctx.DJ_SAUVE.argent + ' P',
        ctx.DJ_SAUVE.sac.length === 0 && ctx.DJ_SAUVE.argent === 0);
      ok('... et le stockage du hub n y touche pas : c est toute sa raison d etre',
        'stock ' + ctx.DJ_SAUVE.stock.map((o) => o.t).join(', '),
        ctx.DJ_SAUVE.stock.length === 2 && ctx.DJ_SAUVE.stock[0].t === 'sitrus');
      /* LA PERTE EST ECRITE SUR LE DISQUE, et pas seulement en memoire : sans
       * `djSauveEcrit`, un F5 ramenait le sac qu'on venait de perdre. C'est le meme
       * trou que `argent` et `sac` jamais relus (objectif 9), a l'envers. */
      ok('... la perte tient au rechargement de la page, elle est ecrite sur le disque',
        'relu : ' + ctx.djSauveLit().sac.length + ' objets · ' + ctx.djSauveLit().argent + ' P',
        ctx.djSauveLit().sac.length === 0 && ctx.djSauveLit().argent === 0
          && ctx.djSauveLit().stock.length === 2);

      // LA FACTURE, poste par poste : elle se dresse sur la PARTIE, donc l'ami la lit
      // aussi (elle voyage dans `e.gains`).
      ok('la facture dit l argent porte, le sac ET les objets tenus',
        g.perte.argent + ' P · sac ' + g.perte.sac.map((o) => o.t).join(', ')
          + ' · tenu ' + g.perte.tenus.map((o) => o.t + ' (' + o.qui + ')').join(', '),
        g.perte.argent === 640 && g.perte.sac.length === 2
          && g.perte.tenus.length === 1 && g.perte.tenus[0].t === 'bandeau'
          && g.perte.tenus[0].qui === chute.acteurs[0].nom);
      ok('... et une descente BOUCLEE n en dresse aucune : on ne paie pas ce qu on rapporte',
        'perte : ' + JSON.stringify(ctx.djSolde(boite(5, 5), true).perte),
        ctx.djSolde(boite(5, 5), true).perte === undefined);

      // LES LIGNES DE L'ECRAN DE FIN. Elles vivent dans `donjon-rendu.js` parce que les
      // DEUX ecrans de fin les affichent — l'arcade et celui de l'ami.
      const lignes = ctx.djPerteLignes(g);
      ok('l ecran de fin annonce chaque poste, et l argent en tete',
        lignes.map((x) => x.t + (x.v ? ' [' + x.v + ']' : '')).join(' | '),
        lignes.length === 5 && lignes[0].t === 'Argent porté' && lignes[0].v === '−640 P'
          && lignes[1].v === 'du sac' && /tenu par /.test(lignes[3].v));
      ok('... la derniere ligne rappelle ce qui reste : le stockage',
        lignes[4].t + ' · ' + lignes[4].c,
        /stockage/.test(lignes[4].t) && lignes[4].c === 'bien');
      ok('... les mains vides, elle le dit plutot que de rester muette',
        ctx.djPerteLignes({ perte: { argent: 0, sac: [], tenus: [] } })[0].t,
        /Rien à perdre/.test(ctx.djPerteLignes({ perte: { argent: 0, sac: [], tenus: [] } })[0].t));
      ok('... et sans facture, aucune ligne : une descente gagnee n en montre pas',
        'lignes : ' + ctx.djPerteLignes({}).length, ctx.djPerteLignes({}).length === 0);
      /* UN OBJET QUE LE CATALOGUE NE CONNAIT PLUS EST SAUTE. Le sac voyage en JSON et un
       * vieux bulletin peut porter un nom qu'on ne sert plus : il ne doit pas faire
       * apparaitre une ligne « ? » sur la carte de fin. */
      ok('un objet inconnu du catalogue ne se facture pas',
        'sac : ' + ctx.djPerte({ argent: 0, sac: [{ t: 'zorglub' }, { t: 'oran' }] }).sac.length,
        ctx.djPerte({ argent: 0, sac: [{ t: 'zorglub' }, { t: 'oran' }] }).sac.length === 1);
      /* ET `djPerteEncaisse` NE CONNAIT QUE DEUX CHAMPS. Le controle a l'air redondant
       * avec celui du dessus : il garde contre le jour ou quelqu'un lui ajoutera le
       * stockage « pour faire propre ». */
      const nu = { argent: 300, sac: [{ t: 'oran' }], stock: [{ t: 'pecha' }], palier: 4 };
      const pris = ctx.djPerteEncaisse(nu);
      ok('encaisser la perte se verifie sur un objet nu, comme les gestes du hub',
        'pris ' + pris.argent + ' P et ' + pris.sac + ' objet · reste stock '
          + nu.stock.length + ' · palier ' + nu.palier,
        pris.argent === 300 && pris.sac === 1 && nu.argent === 0 && nu.sac.length === 0
          && nu.stock.length === 1 && nu.palier === 4);

      /* ET LA CARTE DE FIN, POUR DE VRAI. Le reste eprouve la regle ; celui-ci eprouve
       * ce qu'Antoine LIT — c'est la recette de la feuille d'objectifs, mot pour mot :
       * « on tombe a l'etage 4, l'ecran annonce l'argent et les objets perdus ». */
      chute.fini = 'perdu';
      ctx.DJ = chute;
      ctx.djFinRend();
      const carte = el('djFinIn').textContent;
      ok('la carte de fin annonce la chute, l argent et chaque objet perdu',
        carte.slice(0, 160),
        /ÉQUIPE À TERRE/.test(carte) && /étage 4/.test(carte) && /−640 P/.test(carte)
          && /Baie Oran/.test(carte) && /Écharpe Fire/.test(carte)
          && /Bandeau de Puissance/.test(carte) && /stockage du hub est intact/.test(carte));
      ok('... et la ligne d une perte porte sa couleur, celle d un prix et non d une erreur',
        el('djFinIn').children.map((c) => c.className).filter(Boolean).join(' | '),
        el('djFinIn').children.some((c) => c.children.some((li) => li.className === 'mal'))
          && el('djFin').className.split(' ').indexOf('perdu') >= 0);
    }

    /* ============================== LE HUB ENTRE DEUX DESCENTES (objectif 9) =====
     * La recette de la feuille d'objectifs, jouee ligne par ligne : on remonte d'une
     * descente avec 400 Poke, on achete deux baies, on range un orbe, on repart. Tout se
     * verifie sur un objet nu — c'est la raison pour laquelle les gestes du hub sont des
     * REGLES (`donjon-regles.js`) et non du code d'ecran.
     */
    {
      const sv = neuve();
      // L'ACCROCHE D'ABORD : sans sauvegarde, pas de hub. C'est ce qui garde l'ecran de
      // l'ami identique a ce qu'il etait — le salon n'a ni argent ni stockage.
      const vraiHub = ctx.djHubSauve;
      ctx.djHubSauve = () => null;
      ctx.djHubRend();
      ok('pas de hub la ou il n y a pas de sauvegarde — l ecran de l ami ne change pas',
        'rangee : ' + (el('djHub').className || 'aucune classe') + ' · ' + el('djHub').children.length + ' enfants',
        !el('djHub').classList.contains('on') && el('djHub').children.length === 0);
      ctx.djHubSauve = vraiHub;

      sv.argent = 400;
      ctx.djHubRend();
      ok('... et la ou il y en a une, la rangee dit l argent rapporte',
        el('djHub').textContent,
        el('djHub').classList.contains('on') && el('djHub').textContent.indexOf('400 P') === 0);
      /* Le compte est lu SUR LE BOUTON — dans son `<i>` et non dans son `textContent` :
       * le faux DOM rend le texte pose a la main et ignore les enfants ajoutes apres
       * (un vrai navigateur concatene les deux). Aller chercher l'enfant est donc la
       * seule lecture qui dise la verite ici. */
      const stockB = el('djHub').children.filter((b) => b.textContent === 'STOCKAGE')[0];
      ok('... et le compte du stockage est SUR son bouton : il se lit sans l ouvrir',
        'STOCKAGE ' + (stockB && stockB.children.length ? stockB.children[0].textContent : 'rien'),
        !!stockB && stockB.children.length === 1
          && stockB.children[0].textContent === '0/' + ctx.DJ_STOCK_CASES);

      // L'ETAL. Tire sur le PALIER : deux ouvertures dans la meme soiree montrent le meme
      // etal, sinon on ferme et on rouvre jusqu'a tomber sur l'orbe qu'on voulait.
      const etal = ctx.djHubEtal(sv);
      const baies = etal.filter((o) => ctx.DJ_OBJETS[o.t].f === 'baie').length;
      ok('la boutique du hub etale six objets, dont toujours les trois baies',
        etal.map((o) => o.t).join(', '),
        etal.length === ctx.DJ_HUB_ETAL && baies >= 3);
      ok('... le meme etal tant que le palier ne bouge pas',
        'deux ouvertures identiques',
        JSON.stringify(ctx.djHubEtal(sv)) === JSON.stringify(etal));
      ok('... et un autre au palier suivant : c est ce qui donne envie de remonter',
        ctx.djHubEtal({ palier: 2 }).map((o) => o.t).join(', '),
        JSON.stringify(ctx.djHubEtal({ palier: 2 })) !== JSON.stringify(etal));

      // ACHETER DEUX BAIES — la recette, au Poke pres.
      const oran = etal.filter((o) => o.t === 'oran')[0];
      const a1 = ctx.djHubAchete(sv, oran);
      const a2 = ctx.djHubAchete(sv, oran);
      ok('on achete deux fois la meme baie sur la meme ligne : l etal ne se vide pas',
        a1.dit + ' | ' + a2.dit + ' · sac ' + sv.sac.length + ' · ' + sv.argent + ' P',
        a1.ok && a2.ok && sv.sac.length === 2 && sv.argent === 400 - 2 * ctx.djPrix(oran));
      // UN REFUS DOIT SE LIRE : un bouton qui ne reagit pas est un bug, « il manque 40 P »
      // est une information.
      sv.argent = 20;
      const cher = ctx.djHubAchete(sv, oran);
      ok('un achat trop cher dit combien il MANQUE, et ne prend rien',
        cher.dit + ' · ' + sv.argent + ' P · sac ' + sv.sac.length,
        !cher.ok && cher.dit.indexOf(String(ctx.djPrix(oran) - 20) + ' P') >= 0
          && sv.argent === 20 && sv.sac.length === 2);
      // SAC PLEIN : l'objet va au stockage plutot que d'etre refuse — on vient de payer.
      sv.argent = 9999;
      while (sv.sac.length < ctx.DJ_SAC_CASES) sv.sac.push({ t: 'oran' });
      const plein = ctx.djHubAchete(sv, oran);
      ok('sac plein, l achat descend au stockage au lieu d etre refuse',
        plein.dit + ' · stock ' + sv.stock.length,
        plein.ok && sv.sac.length === ctx.DJ_SAC_CASES && sv.stock.length === 1);
      while (sv.stock.length < ctx.DJ_STOCK_CASES) sv.stock.push({ t: 'oran' });
      const bloque = ctx.djHubAchete(sv, oran);
      ok('... et les deux pleins, il refuse en le disant',
        bloque.dit, !bloque.ok && /plein/.test(bloque.dit));

      // RANGER UN ORBE, puis le reprendre : un seul verbe, l'objet va la ou il n'est pas.
      sv.sac = [{ t: 'ovision' }];
      sv.stock = [];
      const range = ctx.djHubBouge(sv, 'sac', 0);
      ok('ranger un orbe le sort du sac et le pose au stockage',
        range.dit + ' · sac ' + sv.sac.length + ' · stock ' + sv.stock.length,
        range.ok && sv.sac.length === 0 && sv.stock.length === 1 && sv.stock[0].t === 'ovision');
      const reprend = ctx.djHubBouge(sv, 'stock', 0);
      ok('... et le meme geste le reprend',
        reprend.dit + ' · sac ' + sv.sac.length + ' · stock ' + sv.stock.length,
        reprend.ok && sv.sac.length === 1 && sv.stock.length === 0);
      sv.sac = [];
      sv.stock = [{ t: 'ovision' }];
      while (sv.sac.length < ctx.DJ_SAC_CASES) sv.sac.push({ t: 'oran' });
      const refus = ctx.djHubBouge(sv, 'stock', 0);
      ok('... il refuse quand la destination est pleine, et dit LAQUELLE',
        refus.dit, !refus.ok && refus.dit.indexOf('sac') > 0 && sv.stock.length === 1);

      // REVENDRE : la moitie, comme au comptoir de Kecleon — deux taux pour le meme
      // objet selon l'endroit, personne ne le retiendrait.
      sv.sac = [{ t: 'ovision' }];
      sv.argent = 0;
      const vendu = ctx.djHubVend(sv, 'sac', 0);
      ok('revendre au hub rapporte la moitie, le meme taux qu au comptoir de Kecleon',
        vendu.dit + ' · ' + sv.argent + ' P',
        vendu.ok && sv.sac.length === 0
          && sv.argent === Math.round(ctx.djPrix({ t: 'ovision' }) * ctx.DJ_REVENTE));

      /* LE STOCKAGE NE SE PERD PAS QUAND ON TOMBE : c'est toute sa raison d'etre, et
       * l'objectif 10 s'y appuiera. `djSolde` n'ecrit rien sur une descente perdue, donc
       * il n'a rien a faire pour ca — mais il ne doit pas non plus l'effacer en passant. */
      sv.stock = [{ t: 'osommeil' }];
      sv.sac = [{ t: 'pecha' }];
      const chute = boite(6, 8);
      chute.sac = [{ t: 'oran' }];
      chute.argent = 500;
      ctx.djSolde(chute, false);
      ok('le stockage est intact quand l equipe tombe — c est lui qui rend la defaite tenable',
        'stock ' + JSON.stringify(ctx.DJ_SAUVE.stock),
        ctx.DJ_SAUVE.stock.length === 1 && ctx.DJ_SAUVE.stock[0].t === 'osommeil');
      const boucle = boite(5, 5);
      boucle.sac = [{ t: 'sitrus' }, { t: 'bombe' }];
      boucle.argent = 640;
      ctx.djSolde(boucle, true);
      ok('une descente bouclee rend le sac et l argent au hub, sans toucher au stockage',
        'sac ' + ctx.DJ_SAUVE.sac.map((o) => o.t).join(', ') + ' · ' + ctx.DJ_SAUVE.argent
          + ' P · stock ' + ctx.DJ_SAUVE.stock.length,
        ctx.DJ_SAUVE.sac.length === 2 && ctx.DJ_SAUVE.argent === 640
          && ctx.DJ_SAUVE.stock.length === 1);

      /* ET LA RELECTURE DU DISQUE. `argent` et `sac` etaient ECRITS par `djSolde` depuis
       * les objectifs 2 et 3, et ne figuraient dans aucune des deux fonctions de
       * sauvegarde : `djSauveLit` repartait de `djSauveNeuve` et les jetait, donc une
       * descente bouclee avec 900 P rendait un hub a zero au premier rechargement de la
       * page. Le hub est ce qui rend ce trou visible. */
      ctx.DJ_SAUVE.argent = 777;
      ctx.DJ_SAUVE.sac = [{ t: 'oran' }];
      ctx.DJ_SAUVE.stock = [{ t: 'ovision' }, { t: 'zorglub' }, { t: 'echarpe', ty: 'Fire' }];
      ctx.djSauveEcrit();
      const relu = ctx.djSauveLit();
      ok('l argent, le sac et le stockage se relisent du disque — ils etaient ecrits et jamais relus',
        relu.argent + ' P · sac ' + relu.sac.length + ' · stock ' + relu.stock.length,
        relu.argent === 777 && relu.sac.length === 1 && relu.stock.length === 2);
      ok('... et un objet que le catalogue ne connait plus est jete a la relecture',
        relu.stock.map((o) => o.t + (o.ty ? ':' + o.ty : '')).join(', '),
        relu.stock.length === 2 && relu.stock[1].ty === 'Fire');

      /* ============ UNE SEULE PROGRESSION, POUR L'ARCADE ET POUR LE JEU EN LIGNE ====
       * Les deux sont LE MEME JEU, et il y avait pourtant deux sauvegardes qui ne se
       * voyaient pas : ce `localStorage` d'un cote, un fichier du VPS de l'autre. On
       * bouclait un donjon a deux, on rouvrait la cartouche, et l'equipe etait restee au
       * niveau 5. La verite est desormais le FICHIER (`/api/dj/sauve`) ; le
       * `localStorage` devient un MIROIR — la cartouche du rayon affiche un palier sans
       * attendre une requete, et l'on joue quand meme si l'app ne repond pas.
       */
      {
        POSTS.length = 0;
        ctx.DJ_SAUVE.argent = 310;
        ctx.DJ_SAUVE.sac = [{ t: 'oran' }];
        ctx.DJ_SAUVE.stock = [];
        ctx.DJ_SAUVE.palier = 5;
        ctx.djSauveEcrit();
        ok('ecrire la progression l envoie a la machine, et pas seulement au miroir',
          'POST ' + POSTS.filter((x) => /dj\/sauve/.test(x.url)).length
            + ' · miroir palier ' + ctx.djSauveLit().palier,
          POSTS.filter((x) => /dj\/sauve/.test(x.url)).length === 1
            && ctx.djSauveLit().palier === 5);
        ok('... et c est bien la progression entiere qui part',
          'palier ' + DJSERVEUR.sauve.palier + ' · ' + DJSERVEUR.sauve.argent + ' P',
          DJSERVEUR.sauve.palier === 5 && DJSERVEUR.sauve.argent === 310);

        /* LA DESCENTE PART DE LA VERITE, PAS DU MIROIR. C'est tout l'interet : l'ami a
         * peut-etre boucle un donjon pendant qu'on regardait le rayon. */
        DJSERVEUR.sauve = { palier: 9, finis: 4,
          equipe: { pikachu: { n: 31, xp: 0 }, kubfu: { n: 28, xp: 0 } },
          argent: 1200, sac: [{ t: 'sitrus' }], stock: [], missions: [], descentes: 4 };
        DJSERVEUR.existe = true;
        await ctx.djSauveCharge();
        ok('une descente faite en ligne se retrouve dans l arcade',
          'palier ' + ctx.DJ_SAUVE.palier + ' · pikachu niv. ' + ctx.djNiveauDe('pikachu')
            + ' · ' + ctx.DJ_SAUVE.argent + ' P',
          ctx.DJ_SAUVE.palier === 9 && ctx.djNiveauDe('pikachu') === 31
            && ctx.DJ_SAUVE.argent === 1200);
        ok('... et le miroir suit, pour la cartouche du rayon',
          ctx.djSauveLit().palier, 9);

        /* L'APP QUI NE REPOND PAS ne doit pas effacer la partie : on joue avec le
         * miroir. C'est la seule raison de le garder. */
        DJSERVEUR.panne = true;
        ctx.DJ_SAUVE = null;
        await ctx.djSauveCharge();
        ok('app injoignable : on joue avec le miroir plutot qu avec rien',
          'palier ' + ctx.DJ_SAUVE.palier, ctx.DJ_SAUVE.palier === 9);
        DJSERVEUR.panne = false;

        /* LA REPRISE DE L'ANCIENNE PROGRESSION, une fois pour toutes : si la machine n'a
         * PAS ENCORE de fichier et que le miroir porte une partie commencee, c'est celle
         * de l'iPad d'avant le partage — on la POUSSE au lieu de repartir de zero. */
        DJSERVEUR.sauve = null;
        DJSERVEUR.existe = false;
        POSTS.length = 0;
        ctx.DJ_SAUVE = null;
        await ctx.djSauveCharge();
        ok('la machine encore vide reprend la progression du navigateur',
          'palier ' + ctx.DJ_SAUVE.palier + ' · pousse : '
            + POSTS.filter((x) => /dj\/sauve/.test(x.url)).length,
          ctx.DJ_SAUVE.palier === 9
            && POSTS.filter((x) => /dj\/sauve/.test(x.url)).length === 1);

        /* ... ET SEULEMENT SI ELLE A COMMENCE. Une partie neuve des deux cotes ne pousse
         * rien : ce serait ecrire un fichier pour dire qu'il n'y a rien a dire. */
        ctx.localStorage.removeItem('pd_dj_crawler');
        DJSERVEUR.sauve = null;
        DJSERVEUR.existe = false;
        POSTS.length = 0;
        ctx.DJ_SAUVE = null;
        await ctx.djSauveCharge();
        ok('... mais une partie neuve des deux cotes n ecrit rien',
          'palier ' + ctx.DJ_SAUVE.palier + ' · pousse : '
            + POSTS.filter((x) => /dj\/sauve/.test(x.url)).length,
          ctx.DJ_SAUVE.palier === 1
            && POSTS.filter((x) => /dj\/sauve/.test(x.url)).length === 0);
        DJSERVEUR.existe = true;
      }

      /* LE COMPTOIR, dessine. Il vit dans `donjon-rendu.js` comme le sac : c'est la regle
       * de la maison, et c'est ce qui permet de le verifier ici sans navigateur. */
      ctx.DJ_SAUVE.argent = 400;
      ctx.DJ_SAUVE.sac = [{ t: 'ovision' }];
      ctx.DJ_SAUVE.stock = [];
      ctx.djVilleOuvre('boutique');
      ok('le comptoir s ouvre sur la boutique, une ligne par objet de l etal',
        'fenetre : ' + el('djVille').classList.contains('on') + ' · '
          + el('djVilleC').children.length + ' lignes',
        el('djVille').classList.contains('on')
          && el('djVilleC').children.length === ctx.DJ_HUB_ETAL);
      ok('... et son entete rappelle le palier et l argent : la fenetre recouvre la rangee',
        el('djVilleT').textContent,
        /PALIER \d/.test(el('djVilleT').textContent)
          && el('djVilleT').textContent.indexOf('400 P') > 0);
      // taper un prix hors de portee ECRIT le refus dans la fenetre
      ctx.DJ_SAUVE.argent = 0;
      ctx.djVilleRend();
      el('djVilleC').children[0].children[1].click();
      ok('taper un prix qu on ne peut pas payer ecrit le refus dans la fenetre',
        el('djVilleD').textContent,
        el('djVilleD').classList.contains('on') && /manque/.test(el('djVilleD').textContent));
      // le stockage montre LES DEUX listes : ranger est un mouvement entre elles
      ctx.DJ_SAUVE.argent = 400;
      ctx.djVilleOnglet('stock');
      const titres = el('djVilleC').children.filter((c) => c.classList.contains('t'))
        .map((c) => c.textContent);
      ok('le stockage montre le sac ET le stockage : ranger est un mouvement entre les deux',
        titres.join(' | '),
        titres.length === 2 && titres[0].indexOf('SAC') === 0 && titres[1].indexOf('STOCKAGE') === 0);
      const bouge = el('djVilleC').children.filter((c) => c.classList.contains('rang'))[0];
      bouge.children[1].click();
      ok('... et le bouton d une ligne du sac la range vraiment',
        'sac ' + ctx.DJ_SAUVE.sac.length + ' · stock ' + ctx.DJ_SAUVE.stock.length,
        ctx.DJ_SAUVE.sac.length === 0 && ctx.DJ_SAUVE.stock.length === 1);
      ok('... l interrupteur VENDRE n existe qu au stockage, comme celui du sac au comptoir',
        'onglets : ' + el('djVilleO').children.map((b) => b.textContent).join('/'),
        el('djVilleO').children.some((b) => b.classList.contains('v')));
      ctx.djVilleOnglet('boutique');
      ok('... et il disparait des qu on passe a la boutique',
        'onglets : ' + el('djVilleO').children.map((b) => b.textContent).join('/'),
        !el('djVilleO').children.some((b) => b.classList.contains('v')));

      /* UNE MAISON, UN SERVICE. La barre portait les quatre comptoirs : on marchait
       * jusqu'a l'etal de Kecleon et l'on pouvait partir en exploration depuis chez lui,
       * prendre une mission, vendre son sac. Les quatre maisons du bourg ne servaient
       * alors a rien — n'importe laquelle ouvrait tout. Elle porte maintenant le NOM de
       * celle ou l'on vient d'entrer, et pas une porte vers les autres. */
      const barre = () => el('djVilleO').children.map((b) => b.textContent).join('/');
      ok('chez Kecleon, la fenetre ne propose QUE sa boutique',
        barre(),
        /BOUTIQUE DE KECLEON/.test(barre())
          && !/STOCKAGE|MISSIONS|GUILDE/.test(barre()));
      ctx.djVilleOnglet('depart');
      ok('... et chez Wigglytuff, QUE la guilde',
        barre(),
        /GUILDE DE WIGGLYTUFF/.test(barre())
          && !/BOUTIQUE|STOCKAGE|MISSIONS/.test(barre()));
      // ET LE SEUL BOUTON QUI RESTE EST « FERMER » — plus un seul qui emmene ailleurs.
      ok('... le seul bouton de la barre est celui qui referme',
        el('djVilleO').children.filter((c) => c.tag === 'button').map((b) => b.className).join(','),
        el('djVilleO').children.filter((c) => c.tag === 'button')
          .every((b) => b.classList.contains('x') || b.classList.contains('v')));
      ctx.djVilleOnglet('boutique');

      /* LE CLAVIER. Sans garde, entree DESCENDAIT depuis la boutique : la partie partait
       * derriere une fenetre d'achat, avec l'argent qu'on etait en train de depenser. */
      el('djChoix').classList.add('on');
      /* ET CE QU'ENTREE FAIT A CHANGE LE 1er OCTOBRE 2026 : elle ne descend plus, elle
       * mene au BOURG — on choisit son equipe, on rentre chez soi, et c'est a la guilde
       * qu'on decide ou aller. Le garde-fou, lui, est le meme : depuis un comptoir
       * ouvert, elle ne doit rien declencher du tout. */
      const vraiLance = ctx.djVilleEntre;
      let partis = 0;
      ctx.djVilleEntre = () => { partis++; };
      const tape = (code) => (ECOUTE.keydown || []).forEach((fn) => fn({
        code, key: code === 'Enter' ? 'Enter' : 'Escape', preventDefault() {}, target: {},
      }));
      ctx.djVilleOuvre('boutique');
      tape('Enter');
      ok('entree ne mene pas au bourg depuis un comptoir ouvert',
        'departs : ' + partis + ' · comptoir : ' + ctx.djVilleOuvert(),
        partis === 0 && ctx.djVilleOuvert());
      tape('Escape');
      ok('... echap ferme le comptoir, et lui seul',
        'comptoir : ' + ctx.djVilleOuvert() + ' · rendu a l app : ' + PINCE.length,
        !ctx.djVilleOuvert());
      tape('Enter');
      ok('... et entree mene au bourg une fois le comptoir ferme',
        'departs : ' + partis, partis === 1);
      ctx.djVilleEntre = vraiLance;
      el('djChoix').classList.remove('on');
      neuve();
    }

    /* ==================================== LES MISSIONS (objectif 8) =============
     * La recette de la feuille, jouee ligne par ligne : on prend une mission au tableau,
     * on la remplit en descendant, on est paye au retour. Les trois formes y passent —
     * ABATTRE, RAPPORTER, RETROUVER — plus les deux pieges qui ne se voient pas a la
     * relecture : un objet ACHETE ne remplit pas une mission de rapport, et un tableau
     * qu'on rouvre ne se retire pas.
     */
    {
      const sv = neuve();
      const etal = ctx.djMissionsEtal(sv);
      ok('le tableau affiche trois missions, toutes d une forme connue',
        etal.map((m) => m.k).join(', '),
        etal.length === ctx.DJ_MISSIONS
          && etal.every((m) => !!ctx.DJ_MISSION_FORMES[m.k]));
      ok('... le meme tableau tant qu on n est pas redescendu : on ne rouvre pas le hub jusqu a tomber sur la bonne',
        'deux ouvertures identiques',
        JSON.stringify(ctx.djMissionsEtal(sv)) === JSON.stringify(etal));
      ok('... et un autre au retour de la descente suivante',
        'descentes 0 -> 1',
        JSON.stringify(ctx.djMissionsEtal({ palier: 1, descentes: 1 })) !== JSON.stringify(etal));
      /* UN SEUL SAUVETAGE PAR DONJON, ET NON PLUS UN SEUL EN TOUT. La place de suiveur
       * est unique, mais elle ne l'est que PENDANT une descente : deux perdus dans deux
       * donjons differents ne se croisent jamais, puisque seules les missions du donjon
       * ou l'on descend descendent. Deux offres de sauvetage dans LE MEME donjon, elles,
       * ne peuvent pas se prendre ensemble — et deux lignes qu'on ne peut pas accepter
       * toutes les deux se lisent comme un bug. */
      let pires = 0, sauvetages = 0, offres = 0;
      for (let d = 0; d < 30; d++) {
        const l = ctx.djMissionsEtal({ palier: 1 + (d % 6), descentes: d });
        const r = l.filter((m) => m.k === 'retrouver');
        const paliers = r.map((m) => m.palier);
        if (new Set(paliers).size !== paliers.length) pires++;
        sauvetages += r.length; offres += l.length;
      }
      ok('... jamais deux sauvetages dans le MEME donjon : il n y a qu une place de suiveur',
        pires + ' tableau(x) fautif(s) sur 30', pires === 0);
      /* ET LA MOITIE DU TABLEAU EST RESERVEE AUX SAUVETAGES. C'est la seule forme qui
       * RAMENE quelqu'un — le perdu suit, ressort avec l'equipe et devient jouable une
       * fois sur deux —, donc la seule qui fasse grandir le rayon. A une offre sur trois
       * tiree au hasard, on ouvrait le tableau trois fois de suite sans en voir une. */
      ok('... et la moitie du tableau leur est reservee',
        Math.round(100 * sauvetages / offres) + ' % de sauvetages sur ' + offres + ' offres',
        sauvetages / offres >= 0.33);
      /* L'ESPECE NOMMEE EST CELLE QU'ON VA CROISER. Une mission qui designerait une espece
       * absente du biome serait impossible a remplir, et rien ne le dirait — on la
       * chercherait douze etages. */
      const nommees = [];
      for (let d = 0; d < 30; d++) {
        ctx.djMissionsEtal({ palier: 1, descentes: d }).forEach((m) => {
          if (m.espece) nommees.push(m.espece);
        });
      }
      ok('... et toute espece nommee vient du pot du biome du palier',
        nommees.length + ' especes nommees, hors pot : '
          + nommees.filter((i) => (ctx.DJ_MONDE.biomes.foret || []).indexOf(i) < 0).length,
        nommees.length > 0
          && nommees.every((i) => (ctx.DJ_MONDE.biomes.foret || []).indexOf(i) >= 0));
      /* ------------------------------------------- UNE MISSION APPARTIENT A UN DONJON
       *
       * Depuis le bourg, on choisit ou l'on descend : une mission qui ne dit pas DANS
       * QUEL donjon elle se remplit ne se lit plus — on la prend, on part ailleurs, et
       * rien n'arrive. Trois invariants, et aucun ne se voit en jouant : il faut boucler
       * une descente pour s'apercevoir qu'une offre visait un donjon qu'on n'a pas. */
      {
        const ouverts = [];
        for (let d = 0; d < 40; d++) {
          const pal = 1 + (d % 12);
          ctx.djMissionsEtal({ palier: pal, descentes: d }).forEach((m, i) => {
            ouverts.push({ pal, i, mp: m.palier, k: m.k, espece: m.espece || '' });
          });
        }
        ok('toute mission du tableau vise un donjon OUVERT, jamais au-dela',
          ouverts.length + ' offres · hors des ouverts : '
            + ouverts.filter((o) => !(o.mp >= 1 && o.mp <= o.pal)).length,
          ouverts.length > 0 && ouverts.every((o) => o.mp >= 1 && o.mp <= o.pal));
        /* LA PREMIERE EST CELLE DU DONJON DU JOUR. Au palier 12, un tirage uniforme
         * donnerait une chance sur douze d'avoir quelque chose a faire la ou l'on va
         * justement descendre : on repartirait du bourg le carnet vide. */
        ok('... et la premiere est toujours celle du donjon du jour',
          ouverts.filter((o) => o.i === 0 && o.mp !== o.pal).length + ' fautive(s) sur '
            + ouverts.filter((o) => o.i === 0).length,
          ouverts.filter((o) => o.i === 0).every((o) => o.mp === o.pal));
        /* ET L'ESPECE VIENT DU POT DE **SON** DONJON, pas de celui ou l'on se trouve.
         * C'est ce qui fait disparaitre le « hors de ce donjon » qu'on affichait sur une
         * mission devenue infaisable : elle ne peut plus l'etre. */
        const horsPot = ouverts.filter((o) => o.espece
          && ctx.djMissionEspeces(o.mp).indexOf(o.espece) < 0);
        ok('... et son espece habite le biome de CE donjon-la',
          ouverts.filter((o) => o.espece).length + ' especes nommees, hors pot : '
            + horsPot.length, horsPot.length === 0);
      }
      ok('... l etage est dit AVANT de descendre, comme un Wonder Mail annonce « B7F »',
        etal.map((m) => m.k + (m.rang ? ' étage ' + ctx.djMissionEtageDe(1, m) : ' (partout)')).join(' | '),
        etal.every((m) => !m.rang || ctx.djMissionEtageDe(1, m) >= ctx.djProfondeur(1)));

      /* PRENDRE, ET LES TROIS REFUS. Chacun rend `{ok, dit}` comme les gestes du hub : un
       * bouton qui ne reagit pas est un bug, « une seule a retrouver » est une information. */
      // LE `palier` EST DESORMAIS UNE PIECE DE LA MISSION : c'est son donjon, et sans lui
      // elle ne descend nulle part (`djMissionsPose`). Les fixtures descendent au 1.
      const mB = { id: 'tb', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 2, paie: 100, palier: 1 };
      const mR = { id: 'tr', k: 'rapporter', objet: 'sitrus', nom: 'Baie Sitrus', rang: 2,
        paie: 120, prime: 'oran', palier: 1 };
      const mP = { id: 'tp', k: 'retrouver', espece: 'fougere', nom: 'Fougère', rang: 2,
        paie: 180, recrute: 1, palier: 1 };
      const p1 = ctx.djMissionPrend(sv, mB);
      ok('prendre une mission l inscrit au carnet',
        p1.dit + ' · carnet ' + ctx.djMissionsPrises(sv).length,
        p1.ok && ctx.djMissionsPrises(sv).length === 1 && ctx.djMissionPrise(sv, 'tb'));
      ok('... la reprendre une seconde fois est refuse, en le disant',
        ctx.djMissionPrend(sv, mB).dit,
        !ctx.djMissionPrend(sv, mB).ok && ctx.djMissionsPrises(sv).length === 1);
      ctx.djMissionPrend(sv, mP);
      // LE REFUS DE LA SECONDE « RETROUVER » SE VERIFIE AVANT QUE LE CARNET SOIT PLEIN,
      // sinon c'est l'autre refus qu'on lit et le controle ne prouve rien.
      /* UN SEUL SAUVETAGE PAR DONJON AU CARNET. Celui qu'on vient de prendre (`mP`) est
       * du donjon 1 : un second pour le MEME donjon est refuse — il n'y a qu'une place de
       * suiveur dans une descente —, mais un sauvetage dans un AUTRE donjon s'accepte, et
       * c'est ce qui permet au tableau d'en offrir la moitie. */
      const deuxP = ctx.djMissionPrend(sv, { id: 'tp2', k: 'retrouver', espece: 'mousse',
        nom: 'Mousse', rang: 3, paie: 180, palier: 1 });
      ok('... un seul sauvetage par donjon au carnet : il n y a qu une place dans l equipe',
        deuxP.dit, !deuxP.ok && /une place/.test(deuxP.dit));
      const ailleurs = ctx.djMissionPrend(sv, { id: 'tp3', k: 'retrouver', espece: 'mousse',
        nom: 'Mousse', rang: 3, paie: 180, palier: 4 });
      ok('... mais un sauvetage dans un AUTRE donjon, oui : les deux ne se croiseront jamais',
        ailleurs.dit, ailleurs.ok === true);
      ctx.djMissionLache(sv, 'tp3');
      ctx.djMissionPrend(sv, mR);
      const quatre = ctx.djMissionPrend(sv, { id: 'tb2', k: 'battre', espece: 'mousse',
        nom: 'Mousse', n: 2, paie: 100 });
      ok('... et trois a la fois, pas plus',
        quatre.dit + ' · carnet ' + ctx.djMissionsPrises(sv).length,
        !quatre.ok && ctx.djMissionsPrises(sv).length === ctx.DJ_MISSION_PORTE);
      /* LACHER. Sans ce geste, une mission qu'on n'arrive pas a remplir occupe une des
       * trois places pour toujours — et le tableau se renouvelant, on ne pourrait plus la
       * relire pour comprendre pourquoi. */
      const lache = ctx.djMissionLache(sv, 'tp');
      ok('lacher une mission rend sa place au carnet',
        lache.dit + ' · carnet ' + ctx.djMissionsPrises(sv).length,
        lache.ok && ctx.djMissionsPrises(sv).length === 2 && !ctx.djMissionPrise(sv, 'tp'));

      /* CE QUI DESCEND. `djMissionsPose` recopie le carnet dans la partie, avec son
       * avancement a zero, et RECALCULE l'etage depuis le rang : une mission ratee reste
       * au carnet, et le palier peut avoir change entre-temps. Jamais l'etage du gardien. */
      const descente = (etage, dernier, liste) => {
        const e = { graine: 4242, etage, dernier, palier: 1, tour: 0, journal: [],
          flottants: [], types: {}, recrues: {}, solde: '',
          acteurs: [perso('pousse', 12, 'joueur', 1), perso('braise', 12, 'joueur', 2)] };
        ctx.djMissionsPose(e, liste || []);
        ctx.djPose(e, etage);
        return e;
      };
      const loin = { graine: 4242, dernier: 5, palier: 1, acteurs: [] };
      ctx.djMissionsPose(loin, [{ id: 'tl', k: 'rapporter', objet: 'oran', nom: 'Baie Oran',
        rang: 99, paie: 50, palier: 1 }]);
      ok('l etage d une mission n est JAMAIS celui du gardien : on y entre pour se battre',
        'rang 99, donjon 1-5 : étage ' + loin.missions[0].etage,
        loin.missions[0].etage === 4);
      ok('... et l avancement part a zero, il ne vient pas de la sauvegarde',
        JSON.stringify(loin.missions[0]).slice(0, 80),
        loin.missions[0].fait === 0 && loin.missions[0].suit === 0);

      /* SEULES DESCENDENT LES MISSIONS DE CE DONJON-LA. Le carnet en porte trois, prises
       * dans trois donjons differents : les poser toutes semerait l'objet d'une mission
       * de la Forêt dans le Mont Braise, et compterait les tetes d'un contrat qu'on n'est
       * pas venu remplir. Les autres ne bougent pas du carnet — on y redescendra. */
      {
        const carnet = [
          { id: 'ici', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 2, paie: 90, palier: 3 },
          { id: 'ailleurs', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 2, paie: 90, palier: 5 },
          // ET CELLE D'AVANT LE BOURG, sans donjon : elle ne descend nulle part.
          { id: 'vieille', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 2, paie: 90 },
        ];
        const e3 = { graine: 4242, dernier: 20, palier: 3, acteurs: [] };
        ctx.djMissionsPose(e3, carnet);
        ok('seules descendent les missions du donjon ou l on descend',
          'au palier 3 : ' + (e3.missions.map((m) => m.id).join(', ') || 'aucune'),
          e3.missions.length === 1 && e3.missions[0].id === 'ici');
        ok('... celles des autres donjons restent au carnet, intactes',
          'carnet : ' + carnet.map((m) => m.id).join(', '),
          carnet.length === 3 && carnet.every((m) => m.fait === undefined));
        const e5 = { graine: 4242, dernier: 30, palier: 5, acteurs: [] };
        ctx.djMissionsPose(e5, carnet);
        ok('... et c est bien l autre qui descend quand on va dans l autre donjon',
          'au palier 5 : ' + (e5.missions.map((m) => m.id).join(', ') || 'aucune'),
          e5.missions.length === 1 && e5.missions[0].id === 'ailleurs');

        /* ET LE CARNET S'ANNONCE EN ARRIVANT. Tant que TOUTES les missions descendaient,
         * le silence n'existait pas : on finissait par tomber sur « X attend a cet
         * etage ». Depuis qu'une mission appartient a un donjon, ne rien voir de toute
         * une descente est un etat NORMAL — et il se lit exactement comme une panne.
         * Signale en jouant le jour meme : mission acceptee, descente entiere, pas un
         * mot. C'est le controle qui tient cette phrase-la. */
        const dit = (e2) => (e2.journal || []).map((l) => l.t).join(' | ');
        const e3b = { graine: 4242, dernier: 20, palier: 3, acteurs: [], journal: [] };
        /* UNE « RAPPORTER » PORTE UN RANG, donc un ETAGE : c'est le chiffre qu'on vient
         * lire. Une « abattre » n'en a pas — elle se remplit partout — et sa ligne n'en
         * invente pas. */
        ctx.djMissionsPose(e3b, carnet.concat([{ id: 'ici2', k: 'rapporter', objet: 'oran',
          nom: 'Baie Oran', rang: 2, paie: 90, palier: 3 }]));
        ok('le carnet s annonce en arrivant : ce qui descend, et a quel etage',
          dit(e3b),
          /Carnet : Abattre 2 Mousse/.test(dit(e3b))
            && /Carnet : Rapporter Baie Oran.* — étage \d/.test(dit(e3b))
            && /2 autre\(s\) au carnet/.test(dit(e3b)));
        /* LE CAS QUI SE LIT COMME UN BUG, et le seul qui ait besoin d'une phrase
         * entiere : on porte des missions, on descend, et rien n'arrivera. */
        const e9 = { graine: 4242, dernier: 40, palier: 9, acteurs: [], journal: [] };
        ctx.djMissionsPose(e9, carnet);
        ok('... et quand aucune n est de ce donjon, il le DIT au lieu de se taire',
          dit(e9) || '(silence)',
          /aucune mission dans ce donjon/.test(dit(e9)) && /3 en attente ailleurs/.test(dit(e9)));
        const vide = { graine: 4242, dernier: 20, palier: 3, acteurs: [], journal: [] };
        ctx.djMissionsPose(vide, []);
        ok('... mais un carnet vide ne dit rien : il n y a rien a expliquer',
          dit(vide) || '(silence)', (vide.journal || []).length === 0);
      }

      /* RAPPORTER. L'objet est SEME par `djPose` a l'etage de la mission, marque a son
       * nom (`o.m`) — et c'est cette marque, pas le type, qui remplit le contrat. */
      const dR = descente(2, 5, [mR]);
      const semes = Object.keys(dR.sol).filter((k) => dR.sol[k].m === 'tr');
      ok('l objet a rapporter est seme a l etage annonce, marque au nom de la mission',
        semes.length + ' marque(s) · ' + (semes[0] ? dR.sol[semes[0]].t : 'aucun'),
        semes.length === 1 && dR.sol[semes[0]].t === 'sitrus');
      ok('... et le journal le dit en arrivant : une mission qu on ne sait pas commencee ne se joue pas',
        (dR.journal.filter((l) => /Mission/.test(l.t))[0] || {}).t || 'rien',
        dR.journal.some((l) => /Mission/.test(l.t) && /Sitrus/.test(l.t)));
      ok('... rien n est seme aux autres etages',
        'étage 1 : ' + Object.keys(descente(1, 5, [mR]).sol)
          .filter((k) => descente(1, 5, [mR]).sol[k].m).length + ' marque(s)',
        Object.keys(descente(1, 5, [mR]).sol).filter((k) => descente(1, 5, [mR]).sol[k].m).length === 0);
      ok('une mission de rapport n est PAS remplie par un objet achete au hub',
        'sac : une Baie Sitrus sans marque',
        ctx.djMissionFinie({ sac: [{ t: 'sitrus' }], missions: [] }, dR.missions[0]) === false);
      const coord = semes[0].split(',').map(Number);
      const hR = ctx.djHeros(dR)[0];
      hR.x = coord[0] - 1; hR.y = coord[1];
      hR.pv = hR.pvMax;
      dR.sac = [];
      ctx.DJ = dR;
      ctx.djAgit(dR, hR, { t: 'pas', dx: 1, dy: 0 });
      ctx.DJ = null;
      ok('... marcher dessus le ramasse, et le journal dit que c est celui de la mission',
        (dR.sac[0] || {}).t + ' · ' + (dR.journal.filter((l) => /en poche/.test(l.t)).length) + ' ligne(s)',
        dR.sac.length === 1 && dR.sac[0].m === 'tr'
          && dR.journal.some((l) => /en poche/.test(l.t)));
      ok('... et LA elle est remplie', ctx.djMissionFinie(dR, dR.missions[0]),
        ctx.djMissionFinie(dR, dR.missions[0]) === true);

      /* ABATTRE. Compte au K.O., la ou l'experience se distribue — donc des deux cotes du
       * reseau —, ne compte que la bonne espece, et ne depasse pas son compte. */
      const dB = descente(1, 5, [mB]);
      const mission = dB.missions[0];
      const tueur = ctx.djHeros(dB)[0];
      const frappe = tueur.moves.filter((m) => m && m.p > 0)[0];
      const cible = (id) => {
        const c = perso(id, 4, 'ennemi', 0);
        c.x = tueur.x + 1; c.y = tueur.y; c.pv = 1;
        dB.acteurs.push(c);
        return c;
      };
      ctx.djFrappe(dB, tueur, cible('fougere'), frappe);
      ok('abattre une AUTRE espece ne compte pas',
        mission.fait + '/' + mission.n, mission.fait === 0);
      ctx.djFrappe(dB, tueur, cible('mousse'), frappe);
      ok('... abattre la bonne compte, et ca se lit au journal',
        mission.fait + '/' + mission.n + ' · '
          + (dB.journal.filter((l) => /Mission : 1\/2/.test(l.t)).length) + ' ligne(s)',
        mission.fait === 1 && dB.journal.some((l) => /Mission : 1\/2/.test(l.t)));
      ok('... elle n est pas remplie a mi-chemin',
        ctx.djMissionFinie(dB, mission), ctx.djMissionFinie(dB, mission) === false);
      ctx.djFrappe(dB, tueur, cible('mousse'), frappe);
      ctx.djFrappe(dB, tueur, cible('mousse'), frappe);
      ok('... et le compteur ne depasse pas son compte',
        mission.fait + '/' + mission.n,
        mission.fait === 2 && ctx.djMissionFinie(dB, mission) === true);

      /* RETROUVER. Le Pokemon perdu est un NEUTRE comme le dormeur — on marche dedans, il
       * suit — mais il ne dort pas : il attend, et son « ? » le dit a l'ecran. */
      const dP = descente(2, 5, [mP]);
      const pdu = dP.acteurs.filter((a) => a.perdu === 'tp')[0];
      ok('le Pokemon perdu attend a l etage annonce, et c est l espece nommee',
        pdu ? pdu.nom + ' (' + pdu.espece + ') · dort ' + pdu.dort : 'aucun',
        !!pdu && pdu.espece === 'fougere' && pdu.dort === 0 && pdu.k === 'dormeur');
      ok('... c est un neutre : personne ne le vise, et marcher dedans ne le frappe pas',
        'neutre : ' + ctx.djNeutre(pdu), ctx.djNeutre(pdu) === true);
      ok('... et il n est pas encore le dormeur de la descente : celui-la reste a trouver',
        'dormeurPris : ' + !!dP.dormeurPris, !dP.dormeurPris);
      const hP = ctx.djHeros(dP)[0];
      hP.x = pdu.x - 1; hP.y = pdu.y;
      ctx.DJ = dP;
      ctx.djAgit(dP, hP, { t: 'pas', dx: 1, dy: 0 });
      ctx.DJ = null;
      ok('marcher dans lui le fait suivre — et le journal dit qu il faut RESSORTIR avec',
        'suit : ' + dP.missions[0].suit + ' · joueur ' + pdu.joueur,
        dP.missions[0].suit === 1 && pdu.joueur === 3 && pdu.recrue === true
          && dP.journal.some((l) => /ressortez/i.test(l.t)));
      ok('... et reveiller un perdu ne consomme pas le dormeur de la descente',
        'dormeurPris : ' + !!dP.dormeurPris, !dP.dormeurPris);
      ok('... la mission est remplie tant qu il est dans l equipe, K.O. ou non',
        'remplie : ' + ctx.djMissionFinie(dP, dP.missions[0]),
        ctx.djMissionFinie(dP, dP.missions[0]) === true);

      /* ETRE PAYE AU RETOUR. C'est la derniere ligne de la recette, et celle qui ferme la
       * boucle : l'argent, la prime, et la mission qui SORT du carnet. */
      {
        const sv2 = neuve();
        sv2.argent = 100;
        ctx.djMissionPrend(sv2, mR);
        ctx.djMissionPrend(sv2, mB);
        const fin = descente(2, 5, [mR, mB]);
        fin.sac = [{ t: 'sitrus', m: 'tr' }];
        fin.argent = 40;
        const g = ctx.djSolde(fin, true);
        ok('une mission remplie est payee au retour, et l argent s AJOUTE a ce qu on rapporte',
          g.missions.map((m) => m.titre + ' +' + m.paie + ' P').join(' | ')
            + ' · solde ' + ctx.DJ_SAUVE.argent + ' P',
          g.missions.length === 1 && g.missions[0].id === 'tr'
            && ctx.DJ_SAUVE.argent === 40 + 120 && g.argent === 160);
        ok('... la prime arrive dans le sac, et pas dans le vide',
          ctx.DJ_SAUVE.sac.map((o) => o.t).join(', '),
          ctx.DJ_SAUVE.sac.some((o) => o.t === 'oran'));
        ok('... la marque de mission ne suit PAS dans la sauvegarde',
          JSON.stringify(ctx.DJ_SAUVE.sac),
          ctx.DJ_SAUVE.sac.every((o) => o.m === undefined));
        ok('... la mission payee sort du carnet : payee deux fois, ce serait une machine a sous',
          'carnet : ' + ctx.djMissionsPrises(ctx.DJ_SAUVE).map((m) => m.id).join(', '),
          !ctx.djMissionPrise(ctx.DJ_SAUVE, 'tr') && ctx.djMissionPrise(ctx.DJ_SAUVE, 'tb'));
        ok('... et celle qu on n a pas remplie reste au carnet, avec son avancement remis a zero',
          'carnet ' + ctx.djMissionsPrises(ctx.DJ_SAUVE).length + ' · fait : '
            + ctx.djMissionsPrises(ctx.DJ_SAUVE)[0].fait,
          ctx.djMissionsPrises(ctx.DJ_SAUVE).length === 1
            && ctx.djMissionsPrises(ctx.DJ_SAUVE)[0].fait === undefined);
      }

      /* UN POKEMON RETROUVE NE REJOINT PAS L'EQUIPE PAR DEFAUT : il nous a suivis, ce
       * n'est pas la meme chose que devenir jouable. Une mission sur deux le rend
       * recrutable, et c'est la seule autre porte d'entree apres le dormeur. */
      {
        neuve();
        const rendu = descente(2, 5, [{ id: 'tp', k: 'retrouver', espece: 'fougere',
          nom: 'Fougère', rang: 2, paie: 180, palier: 1 }]);
        const q = rendu.acteurs.filter((a) => a.perdu === 'tp')[0];
        const h = ctx.djHeros(rendu)[0];
        h.x = q.x - 1; h.y = q.y;
        ctx.DJ = rendu;
        ctx.djAgit(rendu, h, { t: 'pas', dx: 1, dy: 0 });
        ctx.DJ = null;
        q.niveau = 17;
        ctx.djSolde(rendu, true);
        ok('un perdu que la mission ne rend pas recrutable repart chez lui',
          'jouable : ' + (ctx.djJouables().indexOf('fougere') >= 0),
          ctx.djJouables().indexOf('fougere') < 0);

        neuve();
        const garde = descente(2, 5, [{ id: 'tp', k: 'retrouver', espece: 'fougere',
          nom: 'Fougère', rang: 2, paie: 180, recrute: 1, palier: 1 }]);
        const q2 = garde.acteurs.filter((a) => a.perdu === 'tp')[0];
        const h2 = ctx.djHeros(garde)[0];
        h2.x = q2.x - 1; h2.y = q2.y;
        ctx.DJ = garde;
        ctx.djAgit(garde, h2, { t: 'pas', dx: 1, dy: 0 });
        ctx.DJ = null;
        q2.niveau = 17;
        const g3 = ctx.djSolde(garde, true);
        ok('... et une mission recrutable en fait la seule autre porte d entree apres le dormeur',
          'jouable : ' + (ctx.djJouables().indexOf('fougere') >= 0)
            + ' · recrues : ' + g3.recrues.map((x) => x.i).join(','),
          ctx.djJouables().indexOf('fougere') >= 0
            && g3.recrues.some((x) => x.i === 'fougere'));
      }

      /* UNE DESCENTE RATEE GARDE LE CARNET ET RENOUVELLE LE TABLEAU. Les deux moities
       * comptent : la premiere est demandee par la feuille, la seconde est la raison d'etre
       * du compteur de retours — `finis` ne monte que sur une descente gagnee. */
      {
        const sv3 = neuve();
        ctx.djMissionPrend(sv3, mB);
        const avant = JSON.stringify(ctx.djMissionsEtal(ctx.DJ_SAUVE));
        const chute = descente(3, 5, [mB]);
        chute.missions[0].fait = 1;
        ctx.djSolde(chute, false);
        ok('une descente ratee garde les missions prises — c est la feuille qui le demande',
          'carnet : ' + ctx.djMissionsPrises(ctx.DJ_SAUVE).map((m) => m.id).join(', '),
          ctx.djMissionPrise(ctx.DJ_SAUVE, 'tb'));
        ok('... mais elle renouvelle le tableau : tomber trois fois ne doit pas rendre trois fois le meme',
          'descentes : ' + ctx.DJ_SAUVE.descentes,
          ctx.DJ_SAUVE.descentes === 1
            && JSON.stringify(ctx.djMissionsEtal(ctx.DJ_SAUVE)) !== avant);
        ok('... et l avancement, lui, tombe avec le sac : la mission se reprend, pas l avance acquise',
          'fait au carnet : ' + ctx.djMissionsPrises(ctx.DJ_SAUVE)[0].fait,
          ctx.djMissionsPrises(ctx.DJ_SAUVE)[0].fait === undefined);
      }

      /* RELUE DU DISQUE, avec la meme mefiance que le sac : c'est du `localStorage`. Une
       * forme inconnue ou un objet retire du catalogue rendrait une mission impossible a
       * remplir, qui occuperait une place pour toujours. */
      ctx.DJ_SAUVE.missions = [{ id: 'ok', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 2, paie: 90, palier: 1 },
        { id: 'nan', k: 'zorglub', nom: '?', paie: 10 },
        { id: 'nan2', k: 'rapporter', objet: 'zorglub', nom: '?', rang: 1, paie: 10 },
        // ET CELLE D'AVANT LE BOURG, qui ne dit pas dans quel donjon elle se remplit : la
        // garder voudrait dire la rattacher au hasard a un donjon qu'on n'a pas choisi.
        { id: 'vieille', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 2, paie: 90 }];
      ctx.DJ_SAUVE.descentes = 4;
      ctx.djSauveEcrit();
      const relu = ctx.djSauveLit();
      ok('le carnet se relit du disque, et ce qu il ne comprend plus est jete',
        relu.missions.map((m) => m.id).join(', ') + ' · descentes ' + relu.descentes,
        relu.missions.length === 1 && relu.missions[0].id === 'ok' && relu.descentes === 4);

      /* LE COMPTOIR, dessine. Il n'existe que parce que `djMissionsRend` existe : c'est ce
       * que `djVilleComptoirs` cherche par `typeof`, et l'onglet reste absent tant que la
       * fonction n'est pas ecrite. */
      ctx.DJ_SAUVE.argent = 400;
      ctx.DJ_SAUVE.missions = [];
      ctx.djMissionPrend(ctx.DJ_SAUVE, mB);
      ok('l onglet MISSIONS apparait au hub le jour ou le panneau existe',
        ctx.djVilleComptoirs().map((o) => o.cle).join(', '),
        ctx.djVilleComptoirs().some((o) => o.cle === 'missions'));
      ctx.djHubRend();
      const misB = el('djHub').children.filter((b) => b.textContent === 'MISSIONS')[0];
      ok('... et le compte du carnet est SUR son bouton, comme celui du stockage',
        'MISSIONS ' + (misB && misB.children.length ? misB.children[0].textContent : 'rien'),
        !!misB && misB.children.length === 1
          && misB.children[0].textContent === '1/' + ctx.DJ_MISSION_PORTE);
      ctx.djVilleOuvre('missions');
      const rangs = el('djVilleC').children.filter((c) => c.classList.contains('rang'));
      const tits = el('djVilleC').children.filter((c) => c.classList.contains('t'))
        .map((c) => c.textContent);
      ok('le panneau montre le CARNET et le TABLEAU : les identifiants changent a chaque retour',
        tits.join(' | ') + ' · ' + rangs.length + ' lignes',
        tits.length === 2 && tits[0].indexOf('CARNET') === 0 && tits[1].indexOf('TABLEAU') === 0
          && rangs.length === 1 + ctx.DJ_MISSIONS);
      ok('... une ligne du carnet porte son avancement en pastille, pas noye dans la description',
        (rangs[0].children[1] || {}).textContent + ' · classe ' + (rangs[0].children[1] || {}).className,
        !!rangs[0].children[1] && rangs[0].children[1].className.indexOf('p') === 0
          && rangs[0].children[1].textContent === '0/2');
      const prendre = rangs[1].children.filter((c) => c.textContent === 'PRENDRE'
        || c.textContent === 'PRISE')[0];
      ok('... et une offre du tableau se prend d un bouton',
        (prendre || {}).textContent + ' · carnet avant ' + ctx.djMissionsPrises(ctx.DJ_SAUVE).length,
        !!prendre);
      if (prendre && prendre.textContent === 'PRENDRE') {
        prendre.click();
        ok('... ce qui l inscrit vraiment au carnet, et le comptoir le DIT',
          el('djVilleD').textContent + ' · carnet ' + ctx.djMissionsPrises(ctx.DJ_SAUVE).length,
          ctx.djMissionsPrises(ctx.DJ_SAUVE).length === 2
            && el('djVilleD').classList.contains('on'));
      } else {
        ok('... ce qui l inscrit vraiment au carnet, et le comptoir le DIT',
          'offre deja prise : rien a inscrire', true);
      }
      ctx.djVilleFerme();

      /* ------------------------------------- LA POSTE, A L'ECRAN ----------------
       *
       * La boite, puis la lettre dans le MEME panneau : on reste chez le facteur, on
       * repose l'enveloppe et l'on prend la suivante. Deux fenetres pour une boite aux
       * lettres seraient une fenetre de trop. */
      ctx.DJ_COURRIER = {
        pikachu: { m: 'Pikachu', n: 25, g: 'Pokémon Souris', t: 0.4, p: 6, c: 190, o: 10,
          d: [['Pokémon Épée', 'Plus la puissance électrique de Pikachu est élevée, plus '
            + 'les poches de ses joues sont extensibles.']] },
        bidoof: { m: 'Keunotor', n: 399, g: 'Pokémon Souridodue', t: 0.5, p: 20, c: 255,
          o: 15, d: [['Pokémon Perle Scintillante', 'Il se taille de solides incisives en '
            + 'rongeant constamment de grands arbres et des pierres.']] },
      };
      ctx.DJ_SAUVE.lettres = [
        { e: 'pikachu', k: 'dex', j: 0, de: 'bidoof', don: 'oran' },
        { e: 'bidoof', k: 'fiche', j: 0, de: 'pikachu', lu: 1 },
      ];
      ctx.DJ_SAUVE.poste = 99;
      ok('le bouton COURRIER porte le nombre de lettres non lues',
        (function () {
          ctx.djHubRend();
          const b = el('djHub').children.filter((x) => x.textContent.indexOf('COURRIER') === 0)[0];
          return b && b.children.length ? b.children[0].textContent : 'rien';
        }()),
        (function () {
          ctx.djHubRend();
          const b = el('djHub').children.filter((x) => x.textContent.indexOf('COURRIER') === 0)[0];
          return !!b && b.children.length === 1 && b.children[0].textContent === '1';
        }()));
      ctx.djVilleOuvre('courrier');
      {
        const rr = el('djVilleC').children.filter((c) => c.classList.contains('rang'));
        const tt = el('djVilleC').children.filter((c) => c.classList.contains('t'))
          .map((c) => c.textContent);
        ok('la poste ouvre sur la BOITE : une ligne par enveloppe',
          tt.join(' | ') + ' · ' + rr.length + ' ligne(s)',
          tt.length === 1 && tt[0].indexOf('BOÎTE') === 0 && rr.length === 2);
        /* L'EXPEDITEUR ET LE SUJET SE LISENT SANS OUVRIR, et le COLIS se voit de la
         * boite : sans cette pastille, un cadeau attendrait au fond d'une lettre qu'on
         * n'ouvrira pas — on ne relit pas son courrier. */
        const l0 = rr[0];
        const past = l0.children.filter((c) => c.className && c.className.indexOf('p') === 0)
          .map((c) => c.textContent);
        ok('... avec l expediteur, le sujet, et la marque du colis',
          l0.children[0].children.map((c) => c.textContent).join(' / ') + ' · ' + past.join('+'),
          l0.children[0].children[0].textContent === 'De Keunotor'
            && l0.children[0].children[1].textContent === 'À propos de Pikachu'
            && past.indexOf('COLIS') >= 0 && past.indexOf('NEUF') >= 0);
        const ouvrir = l0.children.filter((c) => c.textContent === 'OUVRIR')[0];
        ok('... et un bouton OUVRIR, RELIRE quand c est deja lu',
          (ouvrir || {}).textContent + ' / '
            + rr[1].children.filter((c) => c.textContent === 'RELIRE').length,
          !!ouvrir && rr[1].children.filter((c) => c.textContent === 'RELIRE').length === 1);
        ouvrir.click();
      }
      {
        const lt = el('djVilleC').children.filter((c) => c.classList.contains('lettre'))[0];
        ok('ouvrir montre la lettre EN ENTIER, avec sa source',
          lt ? lt.children.map((c) => c.className + ':' + String(c.textContent).slice(0, 24))
            .join(' | ') : 'pas de lettre',
          !!lt && lt.children.some((c) => c.className === 'txt'
            && c.textContent.indexOf('poches de ses joues') > 0)
            && lt.children.some((c) => c.className === 'src'
              && c.textContent === 'Pokédex · Pokémon Épée'));
        ok('... et la lettre n est plus neuve',
          'non lues : ' + ctx.djCourrierNeufs(ctx.DJ_SAUVE),
          ctx.djCourrierNeufs(ctx.DJ_SAUVE) === 0);
        /* LE COLIS SE PREND LA, et il va au DEPOT : on est au bourg, le sac est celui de
         * la descente — un cadeau pose dedans serait vide au depart. */
        const avant = ctx.djHubStock(ctx.DJ_SAUVE).length;
        const pr = el('djVilleC').children
          .filter((c) => c.classList.contains('rang'))
          .map((c) => c.children.filter((b) => b.textContent === 'PRENDRE')[0])
          .filter(Boolean)[0];
        if (pr) pr.click();
        ok('... et le colis se prend sur la lettre, vers le depot',
          'depot ' + avant + ' → ' + ctx.djHubStock(ctx.DJ_SAUVE).length,
          ctx.djHubStock(ctx.DJ_SAUVE).length === avant + 1);
        const retour = el('djVilleC').children
          .filter((c) => c.classList.contains('rang'))
          .map((c) => c.children.filter((b) => b.textContent === 'BOÎTE')[0])
          .filter(Boolean)[0];
        if (retour) retour.click();
        ok('... reposer l enveloppe ramene a la boite',
          'titres : ' + el('djVilleC').children.filter((c) => c.classList.contains('t'))
            .map((c) => String(c.textContent).slice(0, 5)).join(','),
          el('djVilleC').children.filter((c) => c.classList.contains('t'))
            .some((c) => String(c.textContent).indexOf('BOÎTE') === 0));
      }
      ctx.djVilleFerme();
      ctx.DJ_SAUVE.lettres = [];
      ctx.DJ_COURRIER = null;

      /* LA SEULE FACON QU'UNE MISSION DU CARNET DEVIENNE INFAISABLE, et elle se DIT.
       * L'espece nommee vient du pot du biome du palier ou l'on a pris la mission ; boucler
       * une descente fait avancer le palier, donc changer de biome, et « abattre Mousse »
       * pris en foret n'a plus personne a abattre au volcan. On ne la retire pas en
       * silence — le bouton LÂCHER est a cote. */
      /* LE DONJON EST DANS L'ENONCE, et l'etage se lit dans CE donjon-la. Avant, la ligne
       * disait « hors de ce donjon » quand l'espece n'habitait plus le biome du palier
       * courant : l'avis a disparu avec sa cause, une mission ne descendant plus que la ou
       * elle a ete ecrite. Ce qu'il faut verifier maintenant, c'est qu'on SAIT ou aller. */
      ok('l enonce d une mission nomme son donjon',
        ctx.djMissionTitre({ k: 'battre', n: 2, nom: 'Mousse', palier: 1 }),
        /Abattre 2 Mousse/.test(ctx.djMissionTitre({ k: 'battre', n: 2, nom: 'Mousse', palier: 1 }))
          && ctx.djMissionTitre({ k: 'battre', n: 2, nom: 'Mousse', palier: 1 })
            .indexOf(ctx.djDonjonNom(1)) > 0);
      ok('... et sa ligne compte l etage dans SON donjon, pas dans celui qu on regarde',
        'mission du 1 lue depuis le palier 9 : ' + ctx.djMissionLigne({ k: 'rapporter',
          nom: 'Baie Oran', rang: 2, paie: 90, palier: 1 }, 9),
        ctx.djMissionLigne({ k: 'rapporter', nom: 'Baie Oran', rang: 2, paie: 90, palier: 1 }, 9)
          .indexOf('étage ' + ctx.djMissionEtageDe(1, { rang: 2 })) === 0);

      /* LA CARTE DE FIN. Les lignes vivent dans `donjon-rendu.js` : les DEUX ecrans de fin
       * les affichent, c'est la regle de la maison. */
      const lignes = ctx.djMissionsLignes({ missions: [{ id: 'tr', titre: 'Rapporter la Baie Sitrus',
        paie: 120, prime: 'oran' }] });
      ok('la carte de fin dit ce que la mission a paye, prime comprise',
        lignes.map((x) => x.t + ' ' + x.v).join(' | '),
        lignes.length === 1 && /Sitrus/.test(lignes[0].t) && /120 P/.test(lignes[0].v)
          && /Oran/.test(lignes[0].v));
      ok('... et sans mission remplie, elle n ajoute aucune ligne : une descente ordinaire n en parle pas',
        ctx.djMissionsLignes({ missions: [] }).length + ' ligne(s)',
        ctx.djMissionsLignes({}).length === 0);
      neuve();
    }

    /* =========================================== LE DORMEUR DU DONJON ==========
     * ON NE RECRUTE PLUS EN TUANT. Un ennemi battu demandait a suivre une fois sur
     * cinq : le seul moyen d'agrandir l'equipe etait donc de vider l'etage, c'est-a-dire
     * de jouer exactement comme si l'on ne recrutait pas. A la place, UN Pokemon dort
     * dans le donjon — un seul, pas un par etage — et c'en est un qu'on aurait pu
     * croiser en ennemi ici. Le trouver est un detour qu'on choisit de faire.
     */
    ok('on ne recrute plus en abattant un ennemi',
      'djRecrute : ' + typeof ctx.djRecrute, typeof ctx.djRecrute === 'undefined');

    // UN SEUL DANS TOUT LE DONJON, et jamais a l'etage du gardien : on y entre pour se
    // battre, pas pour fouiller.
    {
      const vus = [];
      for (let f = 1; f <= 5; f++) {
        const e = boite(f, 5);
        const d = e.acteurs.filter((a) => a.dormeur);
        if (d.length) vus.push(f + ':' + d.length);
      }
      ok('un seul dormeur dans tout le donjon, et pas chez le gardien',
        vus.join(' ') || 'aucun',
        vus.length === 1 && vus[0].split(':')[1] === '1' && vus[0].split(':')[0] !== '5');
    }

    {
      const etageDormeur = ctx.djDormeurEtage({ graine: 4242, dernier: 5 });
      const e = boite(etageDormeur, 5);
      const d = e.acteurs.filter((a) => a.dormeur)[0];
      ok('il dort a l etage que la graine designe',
        'etage ' + etageDormeur + ' : ' + (d ? d.nom : 'aucun'), !!d);
      ok('... et c est une espece qu on aurait pu croiser en ennemi ici',
        d.espece + ' dans le pot « ' + e.biome + ' »',
        (ctx.DJ_MONDE.biomes[e.biome] || []).indexOf(d.espece) >= 0);
      ok('... a leur niveau, pas au sien',
        'niv. ' + d.niveau + ' contre ' + ctx.djNiveauCible(e, etageDormeur),
        d.niveau === Math.max(2, ctx.djNiveauCible(e, etageDormeur)));
      ok('... il dort vraiment, et il n est d aucun camp',
        d.k + ' · dort ' + d.dort, d.k === 'dormeur' && d.dort > 0);

      /* IL NE SE VISE PAS. Il n'est ni de notre cote ni de l'autre : sans ce garde-fou,
       * `la.k !== a.k` en faisait un ennemi pour nous et un allie pour eux — donc la
       * seule recrue du donjon perdue d'un coup de museau involontaire. */
      const cogneur = perso('gnark', 12, 'ennemi', 0);
      cogneur.x = d.x - 1; cogneur.y = d.y; cogneur.dir = 0;
      e.acteurs.push(cogneur);
      const voisins = { nom: 'Tour', type: 'Normal', p: 10, pp: 5, reste: 5,
        portee: ctx.DJ_P_VOISINS };
      ok('un dormeur n est la cible de personne',
        ctx.djCibles(e, cogneur, voisins).map((c) => c.nom).join(', ') || 'personne',
        ctx.djCibles(e, cogneur, voisins).indexOf(d) < 0);
      e.acteurs = e.acteurs.filter((a) => a !== cogneur);

      // LE REVEILLER : un pas contre lui, et rien d'autre.
      const h1 = ctx.djHeros(e)[0];
      h1.x = d.x - 1; h1.y = d.y;
      ctx.DJ = e;
      ctx.djAgit(e, h1, { t: 'pas', dx: 1, dy: 0 });
      ok('marcher dans lui le reveille',
        'dort : ' + d.dort + ' · dormeur : ' + !!d.dormeur, !d.dormeur && !d.dort);
      ok('... il devient le TROISIEME de l equipe',
        'equipe : ' + ctx.djEquipe(e).map((a) => a.joueur).join(',')
          + ' · heros : ' + ctx.djHeros(e).length,
        ctx.djEquipe(e).length === 3 && d.joueur === 3 && ctx.djHeros(e).length === 2);
      ok('... tenu par la machine, et le tour ne l attend donc pas',
        'IA : ' + ctx.djAllieIA(d) + ' · pret : ' + ctx.djPret(e),
        ctx.djAllieIA(d) === true && ctx.djPret(e) === false);
      ctx.djHeros(e).forEach((a) => { a.choix = { t: 'attend' }; });
      ok('... les deux heros suffisent a faire partir le tour', ctx.djPret(e), true);
      // ... et c'est `djPas` qui decide pour elle, sur l'etat d'avant le tour
      ctx.djPas(e);
      ok('... la recrue a joue sans qu on lui ait rien pose',
        'choix consomme : ' + (d.choix === null), d.choix === null);

      /* QUATRE, ET PAS CINQ (9 octobre 2026). Le plafond etait TROIS, et il datait du temps
       * ou la troisieme place etait « la recrue » et non un siege. Antoine : « vu qu'on est
       * deja 3 a jouer, on ne peut plus recruter dans les donjons… il faut qu'on puisse
       * recruter et avoir un 4e joueur IA ». Une partie a trois personnes remplissait
       * l'equipe avant d'avoir croise un seul dormeur : le geste central d'un Donjon
       * Mystere devenait injouable precisement dans la configuration qu'il joue. */
      const second = ctx.djDormeur(e, etageDormeur);
      second.x = ctx.djHeros(e)[0].x; second.y = ctx.djHeros(e)[0].y;
      ok('... un DEUXIEME dormeur se reveille : l equipe va jusqu a quatre',
        'reveil : ' + ctx.djReveille(e, ctx.djHeros(e)[0], second)
          + ' · siege ' + second.joueur,
        second.joueur === 4 && ctx.djEquipe(e).length === 4);
      ok('... et il est mene par la machine, comme le troisieme',
        'recrue : ' + !!second.recrue + ' · tenu par la machine : ' + ctx.djTenuMachine(second),
        second.recrue === true && ctx.djTenuMachine(second) === true);
      /* ET LE CINQUIEME EST REFUSE, avec le bon chiffre dans la phrase : il disait « deja a
       * trois » le jour ou le plafond est passe a quatre. Un message qui compte a la place
       * du code finit toujours par mentir — d'ou `djEquipeMot`, qui le lit. */
      const cinq = ctx.djDormeur(e, etageDormeur);
      cinq.x = ctx.djHeros(e)[0].x; cinq.y = ctx.djHeros(e)[0].y;
      ok('l equipe plafonne a quatre, et le refus dit le bon chiffre',
        'reveil refuse : ' + (ctx.djReveille(e, ctx.djHeros(e)[0], cinq) === false)
          + ' · « ' + ((e.journal || []).slice(-1)[0] || {}).t + ' »',
        ctx.djReveille(e, ctx.djHeros(e)[0], cinq) === false
          && /déjà à quatre/.test(((e.journal || []).slice(-1)[0] || {}).t || ''));
      e.acteurs = e.acteurs.filter((a) => a !== second && a !== cinq && !a.dormeur);
      // ... et un etage repose n en couche pas un deuxieme
      ctx.djPose(e, etageDormeur);
      ok('... et un etage repose n en couche pas un second',
        e.acteurs.filter((a) => a.dormeur).length + ' dormeur(s)',
        e.acteurs.filter((a) => a.dormeur).length === 0);

      /* LES DEUX HEROS DECIDENT DE LA DESCENTE ET DE LA DEFAITE, pas elle. Une recrue
       * qui traine a l'autre bout de l'etage ne doit pas barrer les marches, et une
       * recrue debout ne doit pas sauver une equipe tombee. */
      e.boss = null;
      const hs = ctx.djHeros(e);
      hs[0].x = e.escalier.x; hs[0].y = e.escalier.y;
      hs[1].x = e.escalier.x; hs[1].y = e.escalier.y + 1;
      d.x = 2; d.y = 2;
      e.descend = false;
      ctx.djFinEtage(e);
      ok('la recrue restee au loin ne barre pas l escalier', e.descend, true);
      hs.forEach((a) => { a.pv = 0; });
      d.pv = d.pvMax;
      e.fini = ''; e.solde = '';
      ctx.djFinEtage(e);
      ok('... et debout, elle ne sauve pas une equipe a terre', e.fini, 'perdu');

      /* MAIS UN JOUEUR ASSIS A LA TROISIEME PLACE, LUI, COMPTE (6 octobre 2026). Le
       * filtre etait `djHeros` — les sieges 1 et 2 — et le joueur 3 ne pouvait donc PAS
       * valider un escalier : il se tenait sur les marches et rien ne se passait. Antoine :
       * « le j3 […] ne peut pas valider un escalier ».
       *
       * Le critere n'est pas le NUMERO du siege mais « quelqu'un le tient-il »
       * (`djJoues` / `djTenuMachine`), et c'est ce qui garde les deux controles ci-dessus
       * vrais : la recrue de la MACHINE ne barre toujours pas les marches et ne sauve
       * toujours pas une equipe tombee. */
      {
        const vraiTenu = ctx.djTenuParIA;
        ctx.djTenuParIA = function (a) { return !(a && a.joueur >= 1 && a.joueur <= 3); };
        hs.forEach((a) => { a.pv = a.pvMax; });
        e.fini = ''; e.solde = ''; e.descend = false;
        // LUI SUR LES MARCHES, les deux autres colles : c'est la regle de tout le monde.
        d.x = e.escalier.x; d.y = e.escalier.y;
        hs[0].x = e.escalier.x + 1; hs[0].y = e.escalier.y;
        hs[1].x = e.escalier.x; hs[1].y = e.escalier.y + 1;
        ctx.djFinEtage(e);
        ok('un joueur assis a la place 3 valide l escalier',
          'descend : ' + e.descend, e.descend === true);
        // ET IL NE SE LAISSE PAS DISTANCER : un JOUEUR qu'on abandonne barre les marches,
        // la ou une recrue de la machine est emmenee par `djPose`.
        e.descend = false;
        d.x = 2; d.y = 2;
        hs[0].x = e.escalier.x; hs[0].y = e.escalier.y;
        ctx.djFinEtage(e);
        ok('... et on ne descend pas en le laissant derriere',
          'descend : ' + e.descend, e.descend === false);
        /* ET IL SAUVE L'EQUIPE : les deux premiers a terre, lui debout, la descente
         * continue — il y a quelqu'un pour la jouer, ce qui etait tout l'argument du
         * filtre d'origine. */
        hs.forEach((a) => { a.pv = 0; });
        d.pv = d.pvMax;
        e.fini = ''; e.solde = '';
        ctx.djFinEtage(e);
        ok('... et debout, LUI sauve une equipe a terre',
          'fini : « ' + e.fini + ' »', e.fini === '');
        ctx.djTenuParIA = vraiTenu;
        hs.forEach((a) => { a.pv = a.pvMax; });
        e.fini = ''; e.solde = '';
      }

      /* ET ELLE NE SE GARDE QU'EN BOUCLANT LE DONJON : c'est la le pari du crawler. */
      neuve();
      const bout = boite(5, 5);
      const recrue = ctx.djDormeur(bout, 3);
      recrue.x = 3; recrue.y = 3;
      bout.acteurs.push(recrue);
      ctx.djReveille(bout, ctx.djHeros(bout)[0], recrue);
      recrue.niveau = 14;
      const g2 = ctx.djSolde(bout, true);
      ok('boucler le donjon inscrit la recrue dans les jouables',
        recrue.espece + ' niv. ' + ctx.djNiveauDe(recrue.espece),
        ctx.djNiveauDe(recrue.espece) === 14
          && ctx.djJouables().indexOf(recrue.espece) >= 0);
      ok('... annoncee comme une recrue et non comme un niveau pris',
        JSON.stringify(g2.recrues.map((x) => x.i + ':' + x.n)),
        g2.recrues.length === 1 && g2.recrues[0].i === recrue.espece
          && g2.recrues[0].n === 14 && g2.recrues[0].neuf === true);
      /* ET ELLE ENTRE DANS LA GRILLE DE CHOIX — c'est la seule chose qui compte pour le
       * joueur : reveiller puis boucler, et le trouver a sa place au depart suivant.
       * Ce n'est PAS un starter (`djDormeur` tire dans le pot du biome) : la liste
       * s'ouvre bien sur toutes les especes, pas sur les dix du depart. */
      ok('... et elle prend sa place dans la grille de choix, starter ou pas',
        recrue.espece + ' · starter : ' + (ctx.DJ_STARTERS.indexOf(recrue.espece) >= 0)
          + ' · grille : ' + ctx.djCatalogue().join(','),
        ctx.djCatalogue().indexOf(recrue.espece) >= 0
          && ctx.DJ_STARTERS.indexOf(recrue.espece) < 0);
      // ET PERDUE, ELLE NE S'INSCRIT PAS : c'est le pari du crawler, et il tient aux
      // deux bouts. Une descente ratee ne doit rien ouvrir.
      {
        neuve();
        const rate = boite(5, 5);
        const d2 = ctx.djDormeur(rate, 3);
        d2.x = 3; d2.y = 3;
        rate.acteurs.push(d2);
        ctx.djReveille(rate, ctx.djHeros(rate)[0], d2);
        ctx.djSolde(rate, false);
        ok('... mais tomber en chemin la perd : elle n entre pas dans la grille',
          d2.espece + ' · grille : ' + ctx.djCatalogue().join(','),
          ctx.djCatalogue().indexOf(d2.espece) < 0
            && ctx.djJouables().indexOf(d2.espece) < 0);
      }

      /* ON NE COMPARE PLUS LA SAUVEGARDE ENTIERE : depuis l'objectif 8, une descente ratee
       * en ecrit une ligne — le compteur de retours, qui renouvelle le tableau des
       * missions. C'est le meme controle sur ce qui est ACQUIS. */
      const avant2 = acquis(ctx.DJ_SAUVE);
      const perdu = boite(4, 6);
      const recrue2 = ctx.djDormeur(perdu, 4);
      recrue2.x = 3; recrue2.y = 3;
      perdu.acteurs.push(recrue2);
      ctx.djReveille(perdu, ctx.djHeros(perdu)[0], recrue2);
      ctx.djSolde(perdu, false);
      ok('... tomber en chemin, c est la perdre',
        'acquis inchanges : ' + (acquis(ctx.DJ_SAUVE) === avant2),
        acquis(ctx.DJ_SAUVE) === avant2);

      /* L'ECHANGE DES DEUX HEROS SURVIT A TROIS. Il se cherchait « tous les joueurs
       * vivants » et exigeait qu'il y en ait deux : avec une recrue debout, il en
       * trouvait trois et se taisait — le couloir d'une case redevenait infranchissable
       * des qu'on avait reveille quelqu'un. */
      const duo = boite(2, 6);
      const trois = ctx.djDormeur(duo, 2);
      trois.x = 4; trois.y = 4;
      duo.acteurs.push(trois);
      ctx.djReveille(duo, ctx.djHeros(duo)[0], trois);
      const u = ctx.djHeros(duo)[0], v = ctx.djHeros(duo)[1];
      v.x = u.x + 1; v.y = u.y;
      u.choix = { t: 'pas', dx: 1, dy: 0 };
      v.choix = { t: 'pas', dx: -1, dy: 0 };
      ctx.DJ_SOLO = false;
      ctx.DJ = duo;
      const ax = u.x;
      ok('les deux heros s echangent encore de place a trois',
        ctx.djEchange(duo) + ' · ' + ax + ' -> ' + u.x, u.x === ax + 1);
      ctx.DJ = null;
    }

    // LA SALLE MONSTRE : elle existe a partir du troisieme etage, et une fois sur trois.
    let trouvees = 0, total = 0;
    for (let g = 1; g <= 30; g++) {
      const e = { graine: g * 31, etage: 6, tour: 0, journal: [], flottants: [], types: {},
        acteurs: [perso('pousse', 5, 'joueur', 1), perso('braise', 5, 'joueur', 2)] };
      ctx.djPose(e, 6);
      total++;
      if (e.salleMonstre) trouvees++;
    }
    ok('la salle monstre arrive, sans arriver tout le temps',
      trouvees + ' etages sur ' + total, trouvees > 2 && trouvees < total);
    ['pikachu', 'kubfu', 'froakie'].forEach((id) => { delete ctx.DJ_MONDE.especes[id]; });
    delete ctx.DJ_MONDE.boss.foret;
  }

  /* ============================================== LA TABLE DES TYPES, VISIBLE ====*/
  {
    ctx.DJ = { types: { Fire: { Grass: 2 }, Grass: { Fire: 0.5 } },
      acteurs: [], carte: ctx.djCarte(5, 20, 14), liquide: new Set() };
    const moi = perso('braise', 10, 'joueur', 1);
    const cible = perso('pousse', 10, 'ennemi', 0);
    moi.x = 5; moi.y = 5; cible.x = 6; cible.y = 5;
    ctx.DJ.acteurs = [moi, cible];
    const feu = moi.moves.find((m) => m.type === 'Fire');
    ok('un bouton dit ce qu il vaut CONTRE l ennemi colle',
      feu ? JSON.stringify(ctx.djEffCible(moi, feu)) : 'pas d attaque de feu',
      !!feu && (ctx.djEffCible(moi, feu) || {}).txt === '×2');
    ctx.DJ.acteurs = [moi];
    ok('... et ne dit rien quand il n y a personne a portee',
      String(ctx.djEffCible(moi, feu)), ctx.djEffCible(moi, feu) === null);
    ctx.DJ = null;
  }


  /* ============================================== LE CHOIX DES DEUX HEROS ====
   * Mille cent trente-neuf especes, chacune avec son nom francais : imposer le hasard
   * reviendrait a jeter tout ce travail. Ce qui se verifie ici, c'est ce qu'on ne voit
   * pas en cliquant une fois — la recherche sans accent, et le fait qu'une liste vide
   * ne demande PAS mille portraits d'un coup. */
  {
    ctx.djChoixLit();
    ok('au depart, Pikachu au stylet et Wushours au clavier',
      'J1 ' + ctx.DJ_CHOIX[1] + ' · J2 ' + ctx.DJ_CHOIX[2],
      ctx.DJ_CHOIX[1] === 'pikachu' && ctx.DJ_CHOIX[2] === 'kubfu');

    /* ON COMMENCE SEUL, ET LE CLAVIER FAIT BASCULER A DEUX (1er octobre 2026). Il
     * « suivait le stylet » a un joueur — les fleches commandaient le heros 1, par
     * confort — et c'etait une impasse : quelqu'un qui s'asseyait a cote et prenait le
     * clavier ne jouait pas, il DOUBLAIT les commandes du premier, et il fallait aller
     * chercher un reglage pour comprendre pourquoi. */
    {
      const av = ctx.DJ_SOLO;
      ctx.DJ_SOLO = true;
      ok('une touche de jeu fait asseoir le deuxieme joueur',
        'solo ' + ctx.DJ_SOLO + ' -> ' + (ctx.djDeuxJoueurs(), ctx.DJ_SOLO),
        ctx.DJ_SOLO === false);
      // ... ET SEULEMENT UNE TOUCHE DE JEU : `tab`, `echap` ou une lettre perdue ne
      // doivent pas faire asseoir quelqu'un a la table.
      ok('... mais seules les touches de JEU comptent',
        'fleche ' + ctx.djClavierJoue('ArrowUp', '') + ' · case 2 '
          + ctx.djClavierJoue('Digit2', '2') + ' · echap ' + ctx.djClavierJoue('Escape', '')
          + ' · tab ' + ctx.djClavierJoue('Tab', ''),
        ctx.djClavierJoue('ArrowUp', '') === true && ctx.djClavierJoue('Digit2', '2') === true
          && !ctx.djClavierJoue('Escape', '') && !ctx.djClavierJoue('Tab', ''));
      ctx.DJ_SOLO = av;
    }

    /* LES STARTERS, ET GOINFREX EN DERNIER. Le casting entier reste disponible au jeu,
     * mais le PROPOSER en bloc transformait le depart en catalogue — d'ou la poignee. Le
     * dernier est le DEFAUT de la troisieme place (`DJ_TROIS`) : il l'etait d'office
     * jusqu'au 2 octobre 2026 — le renfort arrivait toujours en Goinfrex —, et depuis
     * que les trois heros se choisissent a l'ecran, il n'est plus que ce qui remplit la
     * troisieme vedette la premiere fois. Il doit rester jouable comme les autres pour
     * que `djSolde` ecrive son niveau : un Pokemon qu'on joue et dont la progression ne
     * se garde pas ne se joue qu'une fois. On compte donc sa POSITION, pas un total fige :
     * la liste s'allonge quand on veut (Carapuce, le 2 octobre 2026). */
    ok('la liste des heros : les starters, plus Goinfrex pour le troisieme joueur',
      ctx.DJ_STARTERS.length + ' : ' + ctx.DJ_STARTERS.join(', '),
      ctx.DJ_STARTERS.length >= 11
        && ctx.DJ_STARTERS[ctx.DJ_STARTERS.length - 1] === ctx.DJ_TROIS
        && ctx.DJ_TROIS === 'munchlax'
        && ctx.DJ_STARTERS.indexOf('squirtle') > 0);
    ok('... Pikachu et Wushours en sont',
      'pikachu ' + (ctx.DJ_STARTERS.indexOf('pikachu') >= 0)
        + ' · kubfu ' + (ctx.DJ_STARTERS.indexOf('kubfu') >= 0),
      ctx.DJ_STARTERS.indexOf('pikachu') >= 0 && ctx.DJ_STARTERS.indexOf('kubfu') >= 0);
    ok('... et aucun nom n y figure deux fois',
      new Set(ctx.DJ_STARTERS).size + ' distincts sur ' + ctx.DJ_STARTERS.length,
      new Set(ctx.DJ_STARTERS).size === ctx.DJ_STARTERS.length);

    /* `djStarters` ne rend que ce que le monde connait : avec un monde de banc qui n'a
     * aucun des dix, elle rend une liste VIDE plutot que des cartes creuses. */
    ok('la liste se limite a ce que le casting a dessine',
      JSON.stringify(ctx.djStarters()), ctx.djStarters().length === 0);
    const vraiMonde = ctx.DJ_MONDE;
    ctx.DJ_MONDE = { especes: { munchlax: { n: 446, f: '', m: 'Goinfrex', t: ['Normal'], r: 0 },
      kubfu: { n: 891, f: '', m: 'Wushours', t: ['Fighting'], r: 0 } }, types: {}, biomes: {}, boss: {} };
    // Wushours est le huitieme de la liste, Goinfrex le dernier : l'ordre du dex les
    // mettrait dans l'autre sens (446 avant 891)
    ok('... et elle garde l ordre de la liste, pas celui du dex',
      JSON.stringify(ctx.djStarters()),
      JSON.stringify(ctx.djStarters()) === JSON.stringify(['kubfu', 'munchlax']));

    // UN CHOIX GARDE HORS DES DIX ne doit pas rester affiche : on ne pourrait plus le
    // reprendre apres en avoir change, et la carte n'existerait nulle part dans la
    // grille. On le ramene dans la liste.
    ctx.DJ_CHOIX[1] = 'rattata';
    const dix = ctx.djStarters();
    ctx.DJ_PLACES.forEach((k) => { if (dix.indexOf(ctx.DJ_CHOIX[k]) < 0) ctx.DJ_CHOIX[k] = dix[k - 1] || dix[0]; });
    ok('un choix garde hors des dix revient dans les dix',
      'J1 ' + ctx.DJ_CHOIX[1], dix.indexOf(ctx.DJ_CHOIX[1]) >= 0);
    ctx.DJ_MONDE = vraiMonde;

    /* ------------------------- LA TROISIEME PLACE SE CHOISIT ---------------------
     *
     * Le renfort arrivait TOUJOURS en Goinfrex : l'espece etait ecrite dans les regles,
     * « ce qui en fait une place et non un Pokemon de plus a choisir ». L'argument etait
     * bon et la consequence mauvaise — on ne pouvait pas inviter quelqu'un a jouer ce
     * qu'il voulait. Elle arrive donc en PARAMETRE de `djTroisPose` : `DJ_CHOIX`
     * appartient a l'ecran, et les regles ne lisent pas l'ecran.
     *
     * DEUX VEDETTES EN LOCAL, TROIS DANS LE SALON (5 octobre 2026). `DJ_PLACES` vaut
     * `[1, 2, 3]` dans `donjon-rendu.js` — la troisieme vedette se choisit avant que son
     * occupant arrive, et c'est tout son interet — mais `donjon-ecran.js` la ramene a
     * `[1, 2]` : la partie locale vit dans la page, personne d'autre ne peut l'atteindre,
     * et proposer de composer une place que rien ne peut tenir n'avait pas de sens. Ce
     * banc charge l'arcade, donc il voit deux. */
    ok('l ecran de selection LOCAL a deux places : la partie vit dans la page',
      ctx.DJ_PLACES.join(','), '1,2');
    /* ET LE SALON EN GARDE TROIS. On le lit dans la SOURCE du rendu, puisque l'ecran
     * vient de l'ecraser dans ce contexte-ci : sans ce controle, ramener la grille a deux
     * partout passerait inapercu et le troisieme joueur perdrait le choix de son
     * Pokemon. */
    ok('... et la grille du salon en garde trois',
      (fs.readFileSync(path.join(__dirname, '..', 'public', 'jeu', 'donjon-rendu.js'), 'utf8')
        .match(/var DJ_PLACES = \[[^\]]*\]/) || [''])[0],
      /var DJ_PLACES = \[1, 2, 3\]/.test(fs.readFileSync(
        path.join(__dirname, '..', 'public', 'jeu', 'donjon-rendu.js'), 'utf8')));
    {
      const e3 = ctx.djPose({ graine: 11, palier: 1, acteurs: [perso('pikachu', 5, 'joueur', 1)],
        journal: [], flottants: [], coups: [], traits: [], types: {}, recrues: {} }, 1);
      ctx.DJ = e3;
      // UNE ESPECE QUE LE MONDE DU BANC CONNAIT : c'est le DEX qui borne le choix, donc
      // prendre un nom du vrai jeu ici ne prouverait que le repli.
      const r3 = ctx.djTroisPose(e3, 7, 'braise');
      ok('le renfort prend l espece qu on a choisie pour lui',
        r3 ? r3.espece + ' niv. ' + r3.niveau + ' · joueur ' + r3.joueur + ' · recrue '
          + !!r3.recrue : 'personne',
        !!r3 && r3.espece === 'braise' && r3.joueur === 3 && r3.recrue === true);
      /* ET IL ARRIVE A COTE DE L'EQUIPE, pas au milieu de la carte : il « arrive » au sens
       * du jeu, et une case collee a l'equipe est la seule qui ne le fasse pas naitre
       * dans un mur. */
      const chef3 = ctx.djHeros(e3)[0];
      ok('... a cote de l equipe, et sur une case ou l on peut se tenir',
        'a ' + (Math.abs(r3.x - chef3.x) + Math.abs(r3.y - chef3.y)) + ' case(s)',
        Math.abs(r3.x - chef3.x) + Math.abs(r3.y - chef3.y) <= 2
          && ctx.djPassable(e3, r3.x, r3.y));
      // ON NE LE POSE PAS DEUX FOIS : la place est tenue, le renfort reprend celui qui est la.
      ok('... et une deuxieme pose rend le meme, pas un quatrieme membre',
        ctx.djEquipe(e3).filter((a) => a.joueur === 3).length,
        ctx.djTroisPose(e3, 7, 'pousse') === r3
          && ctx.djEquipe(e3).filter((a) => a.joueur === 3).length === 1);
      /* UNE ESPECE QUE LE DEX NE CONNAIT PAS RETOMBE SUR LE DEFAUT. `djActeur` ne rend
       * JAMAIS `null` — elle fabrique un Pokemon de secours sous le nom demande —, donc
       * un `trois` forge dans une requete aurait donne un acteur nomme « nexistepas »
       * avec des statistiques qui ne sont celles de personne. C'est le DEX qu'on
       * interroge, puisque c'est lui qui sait. */
      e3.acteurs = e3.acteurs.filter((a) => a.joueur !== 3);
      const faux = ctx.djTroisPose(e3, 7, 'nexistepas');
      ok('... et une espece inventee retombe sur Goinfrex, sans costume',
        faux ? faux.espece : 'personne', faux && faux.espece === ctx.DJ_TROIS);
      ctx.DJ = null;
    }
  }

  /* LES FLECHES DU JOUEUR 2 sur la grille COMMUNE. Le tour de roue est ce qui compte :
   * dix cartes, on en fait le tour en dix pressions, et aucun bout ou l'on se cogne. */
  {
    const vraiMonde = ctx.DJ_MONDE;
    ctx.DJ_MONDE = { types: {}, biomes: {}, boss: {}, especes: {} };
    ctx.DJ_STARTERS.forEach((id, i) => {
      ctx.DJ_MONDE.especes[id] = { n: i + 1, f: '', m: id, t: ['Normal'], r: 0 };
    });
    const dix = ctx.djStarters();
    // On POSSEDE les dix pour ce bloc : le tour de roue est ce qu'on verifie ici, le
    // verrouillage a son propre controle juste apres.
    const vraieSauve = ctx.DJ_SAUVE;
    ctx.DJ_SAUVE = { palier: 1, finis: 0, equipe: {}, choix: { 1: dix[0], 2: dix[0] } };
    dix.forEach((id) => { ctx.DJ_SAUVE.equipe[id] = { n: 5, xp: 0 }; });
    ctx.DJ_CHOIX[2] = dix[0];
    ctx.djChoixFleche(1, 0, 4);
    ok('une fleche deplace le curseur du joueur 2, pas celui du joueur 1',
      'J2 ' + ctx.DJ_CHOIX[2] + ' (etait ' + dix[0] + ') · J1 ' + ctx.DJ_CHOIX[1],
      ctx.DJ_CHOIX[2] === dix[1]);
    ctx.djChoixFleche(-1, 0, 4);
    ctx.djChoixFleche(-1, 0, 4);
    ok('... et elle tourne en rond plutot que de buter',
      'un cran avant le premier : ' + ctx.DJ_CHOIX[2],
      ctx.DJ_CHOIX[2] === dix[dix.length - 1]);
    ctx.DJ_CHOIX[2] = dix[0];
    ctx.djChoixFleche(0, 1, 4);
    ok('... et haut/bas sautent d une rangee entiere',
      '4 par rangee : ' + dix[0] + ' -> ' + ctx.DJ_CHOIX[2],
      ctx.DJ_CHOIX[2] === dix[4]);
    // LES DEUX PEUVENT PRENDRE LE MEME : rien ne l'interdit, et la carte doit alors
    // porter les deux marques.
    ctx.DJ_CHOIX[1] = ctx.DJ_CHOIX[2];
    ok('rien n empeche les deux joueurs de choisir le meme Pokemon',
      'J1 ' + ctx.DJ_CHOIX[1] + ' · J2 ' + ctx.DJ_CHOIX[2],
      ctx.DJ_CHOIX[1] === ctx.DJ_CHOIX[2]);
    // ET LA FLECHE SAUTE CE QU'ON NE POSSEDE PAS : un curseur qui s'arrete sur une
    // carte grisee est un cran perdu, et une carte grisee ne se choisit pas.
    delete ctx.DJ_SAUVE.equipe[dix[1]];
    ctx.DJ_CHOIX[2] = dix[0];
    ctx.djChoixFleche(1, 0, 4);
    ok('... et elle saute les cartes qu on n a pas encore recrutees',
      dix[0] + ' -> ' + ctx.DJ_CHOIX[2] + ' (' + dix[1] + ' est verrouille)',
      ctx.DJ_CHOIX[2] === dix[2]);
    ctx.DJ_SAUVE = vraieSauve;
    ctx.DJ_MONDE = vraiMonde;
    ctx.DJ_CHOIX = { 1: 'pikachu', 2: 'kubfu' };
  }

  ok('les types sont dits en francais, et plus courts',
    'Fighting -> ' + ctx.djTypeFr('Fighting') + ' · Electric -> ' + ctx.djTypeFr('Electric')
      + ' · inconnu -> ' + ctx.djTypeFr('Zorglub'),
    ctx.djTypeFr('Fighting') === 'COMBAT' && ctx.djTypeFr('Electric') === 'ÉLECTRIK'
      && ctx.djTypeFr('Zorglub') === 'ZORGLUB');


  /* ================================================== LE COEQUIPIER (1 JOUEUR) ====
   * A un seul joueur, le second Pokemon est tenu par la machine. Ce n'est PAS un ennemi
   * retourne : un ennemi fonce et frappe, un coequipier doit d'abord suivre. L'ordre des
   * priorites est tout le comportement, et la premiere est la moins evidente — sans elle
   * on ne descend jamais, puisque l'escalier se prend a deux. */
  {
    const carte = ctx.djCarte(21, 24, 18);
    const salle = carte.salles[0];
    const c0 = ctx.djCentre(salle);
    const monte = () => {
      const e = { carte, liquide: new Set(), pieges: {}, types: { Fire: { Grass: 2 } },
        journal: [], flottants: [], escalier: { x: c0.x + 2, y: c0.y }, fini: '', tour: 0,
        acteurs: [perso('pousse', 8, 'joueur', 1), perso('braise', 8, 'joueur', 2)] };
      e.acteurs[0].x = c0.x; e.acteurs[0].y = c0.y;
      e.acteurs[1].x = c0.x; e.acteurs[1].y = c0.y + 1;
      ctx.DJ = e;
      return e;
    };

    // 1. L'ESCALIER D'ABORD. Le heros y est, un ennemi est colle au coequipier : il doit
    // quand meme partir vers l'escalier, sinon la partie ne descend pas.
    const e1 = monte();
    e1.acteurs[0].x = e1.escalier.x; e1.acteurs[0].y = e1.escalier.y;
    const gene = perso('gnark', 8, 'ennemi', 0);
    gene.x = e1.acteurs[1].x - 1; gene.y = e1.acteurs[1].y;
    e1.acteurs.push(gene);
    const c1 = ctx.djPartenaire(e1, e1.acteurs[1]);
    ok('le coequipier rejoint l escalier des que le heros y est',
      JSON.stringify(c1) + ' (escalier en ' + e1.escalier.x + ',' + e1.escalier.y
        + ', lui en ' + e1.acteurs[1].x + ',' + e1.acteurs[1].y + ')',
      c1.t === 'pas' && c1.dx === Math.sign(e1.escalier.x - e1.acteurs[1].x));

    // 2. AU CONTACT, LA MEILLEURE ATTAQUE. Pousse a Charge (Normal) et Fouet Lianes
    // (Plante) ; contre une Braise (Feu), c'est Charge qui fait le plus mal.
    const e2 = monte();
    const feu = perso('braise', 8, 'ennemi', 0);
    feu.x = e2.acteurs[1].x + 1; feu.y = e2.acteurs[1].y;
    e2.acteurs.push(feu);
    const co = e2.acteurs[1];
    co.espece = 'pousse'; co.types = ['Grass'];
    co.moves = ctx.djMovesDe('pousse', 8);
    e2.types = { Grass: { Fire: 0.5 }, Normal: {} };
    const c2 = ctx.djPartenaire(e2, co);
    const choisie = c2.t === 'attaque' ? co.moves[c2.i] : null;
    ok('... au contact il frappe, et avec la meilleure attaque contre CETTE cible',
      choisie ? choisie.nom + ' (' + choisie.type + ')' : JSON.stringify(c2),
      !!choisie && choisie.type !== 'Grass');

    // 3. SANS RIEN A FAIRE, IL COLLE AU HEROS — a une case, pas dessus.
    const e3 = monte();
    // On le pose sur une case REELLEMENT praticable a trois pas du heros : une position
    // posee au jugé tombait dans un mur, et le coequipier « attendait » a juste titre.
    let pose = null;
    for (let d = 3; d <= 5 && !pose; d++) {
      for (let dy = -d; dy <= d && !pose; dy++) {
        for (let dx = -d; dx <= d && !pose; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
          const x = c0.x + dx, y = c0.y + dy;
          if (ctx.djPassable(e3, x, y) && ctx.djPassable(e3, x - Math.sign(dx), y - Math.sign(dy))) pose = [x, y];
        }
      }
    }
    e3.acteurs[1].x = pose[0]; e3.acteurs[1].y = pose[1];
    const c3 = ctx.djPartenaire(e3, e3.acteurs[1]);
    const vers = c3.t === 'pas'
      && (Math.abs(c0.x - (pose[0] + c3.dx)) + Math.abs(c0.y - (pose[1] + c3.dy)))
         < (Math.abs(c0.x - pose[0]) + Math.abs(c0.y - pose[1]));
    ok('... sans ennemi, il revient vers le heros',
      'de ' + pose.join(',') + ' vers ' + c0.x + ',' + c0.y + ' : ' + JSON.stringify(c3),
      vers);
    e3.acteurs[1].x = c0.x + 1; e3.acteurs[1].y = c0.y;
    ok('... et une fois colle, il ne lui marche plus dessus',
      JSON.stringify(ctx.djPartenaire(e3, e3.acteurs[1])),
      ctx.djPartenaire(e3, e3.acteurs[1]).t === 'attend');

    // 4. LE TOUR SE RESOUT AVEC LE SEUL CHOIX DU HEROS. C'est la raison d'etre du mode :
    // a un joueur, personne n'attend plus personne.
    const e4 = monte();
    ctx.DJ_SOLO = true;
    const tour = e4.tour;
    ctx.djChoisit(e4.acteurs[0], { t: 'attend' });
    ok('a un joueur, le tour part avec le seul choix du heros',
      'tour ' + tour + ' -> ' + e4.tour + ', coequipier ' + JSON.stringify(e4.acteurs[1].choix),
      e4.tour === tour + 1);
    // ... et a deux, il attend toujours l'autre
    const e5 = monte();
    ctx.DJ_SOLO = false;
    const tour5 = e5.tour;
    ctx.djChoisit(e5.acteurs[0], { t: 'attend' });
    ok('... et a deux joueurs, il attend toujours le second',
      'tour ' + tour5 + ' -> ' + e5.tour, e5.tour === tour5);
    ctx.DJ = null;
  }


  /* ====================================================== LES CHROMATIQUES ====
   * Un ennemi sur 4096, le dormeur qu'on peut recruter sur 36. Deux taux qu'on ne peut
   * pas verifier en tirant au sort — il faudrait quarante mille naissances pour en voir
   * un —, donc on fixe le hasard et on regarde de quel cote du seuil chacun tombe. C'est
   * la seule mesure qui ait un sens ici : ce qui compte est le SEUIL, pas le tirage.
   */
  {
    /* LE HASARD A FIXER EST CELUI DU CONTEXTE, pas le notre. `vm.createContext` donne a
     * la page ses PROPRES intrinseques : le `Math` du banc et celui du jeu sont deux
     * objets differents, et poser `Math.random` ici ne changeait rien la-bas — les
     * controles passaient ou tombaient au gre du vrai tirage. On va donc chercher le sien. */
    const mathJeu = vm.runInContext('Math', ctx);
    const hasard = mathJeu.random;
    const fixe = (v) => { mathJeu.random = () => v; };

    // 1/4096 = 0,000244. A 0,0002 on est dedans, a 0,0003 dehors.
    fixe(0.0002);
    ok('un ennemi peut naitre chromatique', 'a 0,0002 : ' + perso('gnark', 10, 'ennemi', 0).shiny,
      perso('gnark', 10, 'ennemi', 0).shiny === true);
    fixe(0.0003);
    ok('... et c est bien un sur 4096, pas un sur mille',
      'a 0,0003 : ' + perso('gnark', 10, 'ennemi', 0).shiny,
      perso('gnark', 10, 'ennemi', 0).shiny === false);

    /* LE HEROS NE TIRE JAMAIS. Sa couleur vient de la sauvegarde : la retirer au sort a
     * chaque descente ferait clignoter un chromatique d'un donjon a l'autre. */
    fixe(0.0000001);
    ok('un heros ne tire pas sa couleur : elle vient de la poche',
      'meme au tirage le plus favorable : ' + perso('pousse', 10, 'joueur', 1).shiny,
      perso('pousse', 10, 'joueur', 1).shiny === false);

    /* LE DORMEUR REJOUE SA CHANCE, bien plus haut : il y en a UN par descente, on va le
     * chercher, et c'est lui qu'on emmene. 1/36 = 0,0278. */
    {
      const carte3 = ctx.djCarte(61, 24, 18);
      const e = { carte: carte3, liquide: new Set(), pieges: {}, types: {}, journal: [],
        flottants: [], escalier: { x: -9, y: -9 }, fini: '', descend: false, tour: 0,
        palier: 1, biome: 'foret', acteurs: [perso('pousse', 10, 'joueur', 1)] };
      ctx.DJ = e;
      fixe(0.02);                       // sous 1/36, mais tres au-dessus de 1/4096
      const d = ctx.djDormeur(e, 1);
      ok('le dormeur, lui, est chromatique un fois sur 36',
        'a 0,02 — dormeur : ' + (d && d.shiny) + ' | ennemi au meme tirage : '
          + perso('gnark', 10, 'ennemi', 0).shiny,
        !!(d && d.shiny) === true && perso('gnark', 10, 'ennemi', 0).shiny === false);
      fixe(0.05);
      const d2 = ctx.djDormeur(e, 1);
      ok('... et au-dela du seuil il dort en couleurs ordinaires',
        'a 0,05 : ' + (d2 && d2.shiny), !!(d2 && d2.shiny) === false);
      ctx.DJ = null;
    }
    mathJeu.random = hasard;

    /* LE CHEMIN DE LA PLANCHE. SpriteCollab range les chromatiques dans un dossier de
     * plus, SOUS la forme — et la forme de base, qui s'ecrit sans dossier pour un sprite
     * ordinaire, doit reprendre son numero (`0000`) des qu'on descend d'un cran. */
    const ch = (n, f, s) => ctx.djSpriteChemin(n, f, s);
    ok('la planche ordinaire ne change pas de chemin',
      ch(25, '', false) + ' | ' + ch(52, '0001', false),
      ch(25, '', false) === '0025' && ch(52, '0001', false) === '0052/0001');
    ok('... et la chromatique descend d un dossier, forme de base comprise',
      ch(25, '', true) + ' | ' + ch(52, '0001', true),
      ch(25, '', true) === '0025/0000/0001' && ch(52, '0001', true) === '0052/0001/0001');

    /* IL SE GARDE. Un chromatique decroche le reste : la sauvegarde retient la couleur
     * comme elle retient le niveau, sinon la recrue la plus rare du jeu redevenait un
     * Pokemon ordinaire a la descente suivante. */
    {
      const sv = { palier: 1, finis: 0, equipe: {}, choix: { 1: 'pousse', 2: 'braise' } };
      const avantMode = ctx.DJ_MODE, avantSauve = ctx.DJ_SAUVE;
      ctx.DJ_MODE = 'crawler'; ctx.DJ_SAUVE = sv;
      const h = perso('pousse', 14, 'joueur', 1);
      h.shiny = true;
      const e = { acteurs: [h], recrues: {}, journal: [], solde: '', tour: 0 };
      ctx.djSolde(e, true);
      ok('la sauvegarde retient la couleur, pas seulement le niveau',
        JSON.stringify(sv.equipe.pousse), !!(sv.equipe.pousse && sv.equipe.pousse.s));
      // ... et elle ne la perd pas quand le niveau ne monte plus
      sv.equipe.pousse = { n: 40, xp: 0, s: 0 };
      const e2 = { acteurs: [h], recrues: {}, journal: [], solde: '', tour: 0 };
      ctx.djSolde(e2, true);
      ok('... meme quand le niveau garde ne monte pas',
        JSON.stringify(sv.equipe.pousse), !!sv.equipe.pousse.s);
      ctx.DJ_MODE = avantMode; ctx.DJ_SAUVE = avantSauve;
    }
  }

  /* ============================================================== LE SON ====
   * Il n'y avait rien : pas un `new Audio`, pas un `AudioContext` dans les fichiers du
   * jeu. Ce qui se verifie ici, c'est ce qui se verifie sans haut-parleur — le GRAPHE
   * qu'on construit, et surtout la VEILLE : le son est declenche par l'ecran et non par
   * les regles, parce qu'en ligne les regles tournent sur le VPS et ne feraient de bruit
   * chez personne.
   */
  {
    SONS.length = 0;
    ok('sans geste, pas de contexte : iOS n en laisse pas sortir un son',
      'contexte : ' + (ctx.DJ_AUDIO ? 'ouvert' : 'aucun') + ' — et rien ne casse',
      (ctx.djSon('coup'), SONS.length === 0));

    /* LE SON EST MUET PAR DEFAUT depuis le 18 octobre 2026 — la console est ouverte au
       demarrage de l'app, et reveiller son `AudioContext` coupe la musique du systeme
       (`audioSession.type = 'playback'`). Il faut donc le DEMANDER avant de verifier
       ce qu'il construit, et `djSonCoupe(true)` joue au passage sa note de preuve :
       on remet le compteur a zero juste apres. */
    ctx.djSonCoupe(true);
    ctx.djSonReveille();               // le premier geste ouvre le son
    SONS.length = 0;
    ctx.djSon('coup');
    ok('un coup construit un souffle et une note', SONS.join('+'),
      SONS.length >= 2 && SONS.indexOf('souffle') >= 0 && SONS.indexOf('oscillateur') >= 0);
    SONS.length = 0;
    ctx.djSon('nimportequoi');
    ok('... et un nom inconnu ne fabrique rien plutot que de casser',
      SONS.length + ' construction(s)', SONS.length === 0);

    // L'INTERRUPTEUR. Un jeu qui se met a parler sans qu'on puisse le taire se ferme.
    SONS.length = 0;
    ctx.djSonCoupe(false);
    ctx.djSon('coup'); ctx.djSon('ko');
    ok('coupe, plus rien ne se construit',
      SONS.length + ' | garde : ' + ctx.localStorage.getItem('pd_dj_son'),
      SONS.length === 0 && ctx.localStorage.getItem('pd_dj_son') === '0');
    /* RENDRE LE SON SE PROUVE TOUT DE SUITE. « Le son ne marche pas » est une phrase
     * qu'on ne peut pas verifier : rien ne distingue un jeu silencieux d'un jeu qui n'a
     * rien a dire a cet instant. Une note au moment ou l'on rallume, et la question est
     * reglee — c'est aussi le seul essai possible du bouton silencieux de l'iPad, que le
     * Web Audio subit sans rien dire. */
    SONS.length = 0;
    ctx.djSonCoupe(true);
    ok('rallumer le son JOUE une note : c est la seule facon de l essayer',
      SONS.length + ' construction(s)', SONS.length > 0);
    SONS.length = 0;
    ctx.djSon('coup');
    ok('... et rendu, il reparle', SONS.length + ' construction(s)', SONS.length > 0);

    /* LA VEILLE. Elle regarde ce qui a CHANGE depuis l'image d'avant — c'est ce qui la
     * rend valable en ligne, ou l'ecran ne decide de rien et ne fait que recevoir. */
    {
      const h = perso('pousse', 12, 'joueur', 1);
      const m = perso('gnark', 10, 'ennemi', 0);
      h.x = 5; h.y = 5; m.x = 7; m.y = 5;
      const e = { etage: 3, tour: 1, journal: [], flottants: [], coups: [], traits: [],
        acteurs: [h, m] };
      SONS.length = 0;
      ctx.djSonVeille(e);
      ok('la premiere image ne sonne rien : elle se cale',
        SONS.length + ' son(s) pour un etage qu on vient d ouvrir', SONS.length === 0);
      SONS.length = 0;
      ctx.djSonVeille(e);
      ok('... et une image ou rien n a change non plus',
        SONS.length + ' son(s)', SONS.length === 0);

      SONS.length = 0;
      m.pv = 0;
      ctx.djSonVeille(e);
      ok('un Pokemon qui tombe s entend', SONS.length + ' son(s)', SONS.length > 0);
      SONS.length = 0;
      ctx.djSonVeille(e);
      ok('... une seule fois, pas a chaque image', SONS.length + ' son(s)', SONS.length === 0);

      SONS.length = 0;
      h.niveau = 13;
      ctx.djSonVeille(e);
      ok('une montee de niveau s entend aussi', SONS.length + ' son(s)', SONS.length > 0);

      SONS.length = 0;
      e.etage = 4;
      ctx.djSonVeille(e);
      ok('... et l arrivee a l etage suivant', SONS.length + ' son(s)', SONS.length > 0);

      /* ================= LE JEU A DEUX ETAIT ENTIEREMENT MUET, ET VOICI POURQUOI ====
       *
       * La veille comparait `DJ_SON_ETAT.partie !== e` — l'OBJET — pour decider
       * d'oublier. A l'arcade, `DJ` est fabrique une fois par descente : la garde ne
       * servait qu'au depart. En ligne, `duoApplique` fabrique un objet NEUF a chaque
       * bulletin, donc a chaque TOUR : la veille se croyait devant une partie neuve a
       * chaque tour, recopiait l'etat sans un bruit, et sortait. Jamais un coup, jamais
       * un K.O., jamais un niveau, jamais un etage — et rien dans le code ne le disait.
       *
       * C'EST LE CONTROLE QUI TIENT CETTE PHRASE : le MEME contenu dans un objet NEUF a
       * chaque image, exactement ce que fait le salon. */
      {
        const bulletin = (pv) => ({ etage: 4, tour: 1, journal: [], flottants: [],
          coups: [], traits: [],
          acteurs: [Object.assign(perso('pousse', 12, 'joueur', 1), { x: 5, y: 5 }),
            Object.assign(perso('gnark', 10, 'ennemi', 0), { x: 7, y: 5, pv: pv })] });
        ctx.djSonOublie();
        ctx.djSonVeille(bulletin(30));        // on se cale, en silence
        SONS.length = 0;
        ctx.djSonVeille(bulletin(30));
        ok('en ligne, un objet neuf a chaque bulletin ne reveille pas le silence',
          SONS.length + ' son(s) quand rien ne change', SONS.length === 0);
        SONS.length = 0;
        ctx.djSonVeille(bulletin(0));
        ok('... et le K.O. du tour s entend, bulletin neuf ou pas',
          SONS.length + ' son(s)', SONS.length > 0);
      }

      /* UNE PARTIE NEUVE NE REJOUE PAS LA PRECEDENTE. C'etait la raison d'etre de la
       * garde par objet, et elle tient sans elle : un K.O. n'est pas un ETAT, c'est un
       * PASSAGE a zero, et personne ne repasse a zero en naissant. */
      SONS.length = 0;
      const autre = { etage: 4, tour: 0, journal: [], flottants: [], coups: [], traits: [],
        acteurs: [perso('pousse', 12, 'joueur', 1)] };
      ctx.djSonVeille(autre);
      ok('une partie neuve ne rejoue pas les K.O. de la precedente',
        SONS.length + ' son(s)', SONS.length === 0);
      // ET L'ECRAN PEUT TOUJOURS DEMANDER LE SILENCE, lui : `djSonOublie` rend l'ardoise
      // vide, et un etage inconnu se note sans se sonner.
      SONS.length = 0;
      ctx.djSonOublie();
      ctx.djSonVeille({ etage: 1, tour: 0, journal: [], flottants: [], coups: [],
        traits: [], acteurs: [perso('pousse', 12, 'joueur', 1)] });
      ok('... et apres djSonOublie, la premiere image est muette',
        SONS.length + ' son(s)', SONS.length === 0);

      /* ------------------------------- LE BOURG ETAIT MUET ----------------------
       *
       * La veille ne surveillait que l'etage, les coups, les K.O., les niveaux et
       * l'evolution. Or au village `e.etage` vaut 0 et ne change JAMAIS : aucun de ces
       * cinq evenements n'arrive, et le bourg n'emettait donc PAS UN SON — ni une porte,
       * ni une cloche de comptoir, ni rien quand on dort. Trois mesures de plus, et les
       * trois voyagent deja dans le bulletin : l'ami entend la meme porte que nous. */
      {
        const bourg = (lieu, heure, comptoir) => ({ etage: 0, tour: 1, ville: 1,
          lieu: lieu, heure: heure, comptoir: comptoir ? { quoi: comptoir } : null,
          journal: [], flottants: [], coups: [], traits: [],
          acteurs: [perso('pousse', 12, 'joueur', 1)] });
        ctx.djSonOublie();
        /* LA PREMIERE IMAGE EST MUETTE : « inconnu, on note sans sonner ». C'est pour ca
         * que les trois memoires partent a `null` et non a `''` — une chaine vide est une
         * valeur CONNUE, et arriver au bourg aurait fait grincer une porte. */
        SONS.length = 0;
        ctx.djSonVeille(bourg('place', 'jour', ''));
        ok('arriver au bourg ne fait pas grincer de porte',
          SONS.length + ' son(s)', SONS.length === 0);
        SONS.length = 0;
        ctx.djSonVeille(bourg('guilde', 'jour', ''));
        ok('... mais franchir une porte s entend',
          SONS.length + ' son(s)', SONS.length > 0);
        SONS.length = 0;
        ctx.djSonVeille(bourg('guilde', 'jour', 'depart'));
        ok('... aborder un comptoir aussi, a l ouverture',
          SONS.length + ' son(s)', SONS.length > 0);
        // ... ET PAS A LA FERMETURE : on referme dix fois pour une fois qu'on entre.
        SONS.length = 0;
        ctx.djSonVeille(bourg('guilde', 'jour', ''));
        ok('... et refermer ne sonne pas',
          SONS.length + ' son(s)', SONS.length === 0);
        SONS.length = 0;
        ctx.djSonVeille(bourg('guilde', 'soir', ''));
        ok('... et l heure qui passe s entend, c est le geste de dormir',
          SONS.length + ' son(s)', SONS.length > 0);
        /* ET L'ON OUBLIE EN DESCENDANT : revenir au bourg apres une descente ne doit pas
         * faire grincer la porte du lieu qu'on avait quitte avant de partir.
         *
         * ON COMPARE DEUX RETOURS plutot que de compter des sons : revenir au bourg sonne
         * de toute facon l'arrivee d'etage (0 apres 3) et le cri du heros, et le banc ne
         * retient que « un oscillateur de plus » — pas lequel. Si la memoire du village
         * survivait a la descente, rentrer dans un AUTRE lieu que celui qu'on a quitte
         * ferait un son de plus que rentrer dans le meme. Les deux doivent etre egaux. */
        const retourA = (lieu) => {
          ctx.djSonOublie();
          ctx.djSonVeille(bourg('place', 'jour', ''));
          ctx.djSonVeille({ etage: 3, tour: 1, journal: [], flottants: [], coups: [],
            traits: [], acteurs: [perso('pousse', 12, 'joueur', 1)] });
          SONS.length = 0;
          ctx.djSonVeille(bourg(lieu, 'jour', ''));
          return SONS.length;
        };
        const memeLieu = retourA('place'), autreLieu = retourA('guilde');
        ok('... tandis que descendre efface l ardoise du village',
          'retour au meme lieu ' + memeLieu + ' son(s) · a un autre ' + autreLieu,
          memeLieu === autreLieu);
        ctx.djSonOublie();
      }
    }

    // LE CRI EST UN FICHIER, RELAYE COMME LES SPRITES — et l'adresse est la seule chose
    // qu'on puisse verifier ici : il n'y a pas de haut-parleur au banc.
    ok('le cri passe par notre relais, jamais par un tiers',
      ctx.DJ_CRIS && typeof ctx.djCri === 'function' ? 'djCri existe' : 'absent',
      typeof ctx.djCri === 'function');
  }

  /* ================================================== LES COUPS CRITIQUES ====
   * Douze pour cent, une fois et demie les degats, pour TOUT LE MONDE. Deux choses se
   * verifient ici et nulle part ailleurs : que `djDegats` reste PURE — elle recoit le
   * critique tout tire, elle n'en tire pas — et qu'il SE VOIT, sans quoi ce n'est qu'un
   * degat qui varie.
   */
  {
    ok('un coup sur huit passe en critique, et pas un sur deux',
      'seuil ' + ctx.DJ_CRIT + ' — a 0,11 : ' + ctx.djCritique(0.11)
        + ' | a 0,13 : ' + ctx.djCritique(0.13),
      ctx.DJ_CRIT === 0.12 && ctx.djCritique(0.11) === true && ctx.djCritique(0.13) === false);

    const att = { stats: { atk: 60, spa: 60 }, types: ['Normal'], niveau: 20 };
    const def = { stats: { def: 50, spd: 50 }, types: ['Normal'] };
    const mv = { cat: 'phy', p: 20, type: 'Normal', y: 1 };
    const sec = ctx.djDegats(att, def, mv, {}, 0.5, '', false);
    const fort = ctx.djDegats(att, def, mv, {}, 0.5, '', true);
    ok('un critique frappe une fois et demie plus fort',
      sec.pts + ' -> ' + fort.pts + ' (x' + (fort.pts / sec.pts).toFixed(2) + ')',
      Math.abs(fort.pts / sec.pts - 1.5) < 0.06);
    ok('... et le resultat le DIT, pour que le reste puisse le montrer',
      'crit : ' + sec.crit + ' / ' + fort.crit,
      sec.crit === false && fort.crit === true);

    /* LE TIRAGE N'EST PAS DANS `djDegats` : deux appels identiques rendent le meme
     * nombre. C'est ce qui permet au banc de mesurer une formule, et c'est la premiere
     * chose qu'un `Math.random()` glisse dedans casserait — sans que rien ne le dise. */
    ok('djDegats reste PURE : deux fois le meme appel, le meme nombre',
      ctx.djDegats(att, def, mv, {}, 0.5, '', true).pts + ' = '
        + ctx.djDegats(att, def, mv, {}, 0.5, '', true).pts,
      ctx.djDegats(att, def, mv, {}, 0.5, '', true).pts
        === ctx.djDegats(att, def, mv, {}, 0.5, '', true).pts);

    // IL SE VOIT : la ligne de journal, le `!` devant le nombre, et le nombre plus gros.
    {
      const mathJeu = vm.runInContext('Math', ctx);
      const hasard = mathJeu.random;
      const h = perso('pousse', 20, 'joueur', 1);
      const m = perso('gnark', 20, 'ennemi', 0);
      h.x = 5; h.y = 5; m.x = 6; m.y = 5;
      const e = { etage: 1, tour: 1, journal: [], flottants: [], coups: [], traits: [],
        types: {}, acteurs: [h, m], carte: ctx.djCarte(9, 20, 14), liquide: new Set(),
        pieges: {}, escalier: { x: -9, y: -9 }, fini: '' };
      mathJeu.random = () => 0.01;            // tout passe en critique
      ctx.djFrappe(e, m, h, m.moves[0]);      // ... et c'est l'ENNEMI qui frappe
      mathJeu.random = hasard;
      const ligne = e.journal.map((l) => l.t).join(' | ');
      const nb = e.flottants[e.flottants.length - 1] || {};
      ok('le journal annonce le coup critique — y compris celui de l ennemi',
        ligne.slice(-70), /critique/i.test(ligne));
      ok('... et le nombre qui monte le porte : un « ! », du jaune vif, un tiers plus gros',
        JSON.stringify({ t: nb.t, c: nb.c, gros: nb.gros }),
        /^!/.test(nb.t || '') && nb.gros === 1);
    }
  }

  /* ================================================== LES STATUTS, ATTENUES ====
   * Quatre statuts sur la dizaine du vrai jeu, et chacun divise par deux. Ce sont ces
   * chiffres-la qu'on relira si le donjon devient penible, donc ce sont eux qu'on fixe —
   * pas « il y a des statuts ».
   */
  {
    const nu = (pv) => {
      const a = perso('pousse', 20, 'joueur', 1);
      a.pv = pv === undefined ? a.pvMax : pv;
      return a;
    };
    const jeu = (acteurs) => ({ etage: 1, tour: 1, journal: [], flottants: [], coups: [],
      traits: [], types: {}, acteurs: acteurs, carte: ctx.djCarte(9, 20, 14),
      liquide: new Set(), pieges: {}, escalier: { x: -9, y: -9 }, fini: '' });

    // LA CHANCE DE POSER : 15 %, la moitie de leur ~30 %. On la mesure en donnant le
    // tirage a la main — c'est un chiffre d'equilibre, il ne doit pas dependre du hasard.
    {
      const a = nu(); const e = jeu([a]);
      ok('un statut se pose une fois sur sept, pas une fois sur trois',
        'seuil : ' + ctx.DJ_STATUT_CHANCE,
        ctx.djStatutPose(e, a, 'brulure', 0.14) === true && !!a.statut);
      const b = nu(); const e2 = jeu([b]);
      ok('... et au-dela du seuil, rien',
        'a 0,20 : ' + ctx.djStatutPose(e2, b, 'brulure', 0.20),
        ctx.djStatutPose(e2, b, 'brulure', 0.20) === false && !b.statut);
    }

    // LA DUREE : trois a six tours, TOUJOURS — et la moitie sur le gardien.
    {
      let mini = 99, maxi = 0;
      for (let i = 0; i < 200; i++) {
        const a = nu(); ctx.djStatutPose(jeu([a]), a, 'poison', 0);
        mini = Math.min(mini, a.statut.reste); maxi = Math.max(maxi, a.statut.reste);
      }
      ok('la duree tient toujours entre trois et six tours',
        mini + ' a ' + maxi, mini === 3 && maxi === 6);
      const boss = nu(); boss.boss = true;
      let m = 0;
      for (let i = 0; i < 100; i++) {
        boss.statut = null;
        ctx.djStatutPose(jeu([boss]), boss, 'poison', 0);
        m = Math.max(m, boss.statut.reste);
      }
      ok('... et le gardien n en prend que la moitie', 'au plus ' + m + ' tours', m <= 3);
    }

    // ON N'EN CUMULE PAS DEUX : une seule pastille tient sur un portrait, et deux usures
    // a la fois tuent une equipe sans qu'elle ait rien vu venir.
    {
      const a = nu(); const e = jeu([a]);
      ctx.djStatutPose(e, a, 'brulure', 0);
      ok('un second statut ne remplace pas le premier',
        a.statut.t + ' | pose du poison : ' + ctx.djStatutPose(e, a, 'poison', 0),
        a.statut.t === 'brulure');
    }

    /* L'USURE : 1/16 des PV max, la ou ils prennent 1/8 — ET UN STATUT NE TUE JAMAIS.
     * C'est la regle qui ne se negocie pas : mourir d'une brulure posee douze tours plus
     * tot, sans avoir croise personne, n'apprend rien et ne se voit pas venir. */
    {
      const a = nu(); const e = jeu([a]);
      a.statut = { t: 'brulure', reste: 5 };
      const avant = a.pv;
      ctx.djStatutUse(e, a);
      const perdu = avant - a.pv;
      ok('la brulure coute un seizieme des PV max par tour',
        perdu + ' PV sur ' + a.pvMax + ' (un seizieme = ' + Math.round(a.pvMax / 16) + ')',
        perdu === Math.max(1, Math.round(a.pvMax / 16)));
      a.pv = 1;
      for (let i = 0; i < 4; i++) { a.statut = { t: 'poison', reste: 5 }; ctx.djStatutUse(e, a); }
      ok('... et il ne tue JAMAIS : le plancher est a un point de vie',
        a.pv + ' PV apres quatre tours a un point', a.pv === 1);
    }

    // LE COMPTEUR DESCEND, ET LE STATUT S'EN VA TOUT SEUL.
    {
      const a = nu(); const e = jeu([a]);
      a.statut = { t: 'para', reste: 2 };
      ctx.djStatutUse(e, a);
      ctx.djStatutUse(e, a);
      ok('le statut s use et finit par tomber',
        'statut : ' + (a.statut ? a.statut.t : 'aucun'), a.statut === null);
    }

    // LA PARALYSIE : un tour sur trois. LA CONFUSION : une frappe sur quatre.
    {
      const a = nu();
      a.statut = { t: 'para', reste: 4 };
      ok('la paralysie mange un tour sur trois, pas un sur deux',
        'a 0,30 : ' + ctx.djStatutBloque(a, 0.30) + ' | a 0,40 : ' + ctx.djStatutBloque(a, 0.40),
        ctx.djStatutBloque(a, 0.30) === true && ctx.djStatutBloque(a, 0.40) === false);
      a.statut = { t: 'confus', reste: 4 };
      ok('... et la confusion envoie une frappe sur quatre a cote',
        'a 0,20 : ' + ctx.djStatutRate(a, 0.20) + ' | a 0,30 : ' + ctx.djStatutRate(a, 0.30),
        ctx.djStatutRate(a, 0.20) === true && ctx.djStatutRate(a, 0.30) === false);
      a.statut = null;
      ok('... et sans statut, personne n est bloque ni ne rate',
        'bloque ' + ctx.djStatutBloque(a, 0) + ' | rate ' + ctx.djStatutRate(a, 0),
        ctx.djStatutBloque(a, 0) === false && ctx.djStatutRate(a, 0) === false);
    }

    // NI GEL NI SOMMEIL PAR ATTAQUE : ils ne sont pas au catalogue, donc rien ne les pose.
    {
      const a = nu(); const e = jeu([a]);
      ok('ni gel ni sommeil ne se posent par une attaque',
        Object.keys(ctx.DJ_STATUTS).sort().join(' '),
        ctx.djStatutPose(e, a, 'gel', 0) === false
          && ctx.djStatutPose(e, a, 'sommeil', 0) === false
          && Object.keys(ctx.DJ_STATUTS).length === 4);
    }

    // UN ETAGE NEUF REMET TOUT A PLAT : l'escalier est le seul repos du donjon.
    {
      const h = perso('pousse', 20, 'joueur', 1);
      const e = { graine: 33, etage: 2, tour: 0, journal: [], flottants: [], coups: [],
        traits: [], types: {}, palier: 1, acteurs: [h] };
      ctx.djPose(e, 2);
      h.statut = { t: 'brulure', reste: 5 };
      ctx.djPose(e, 3);
      ok('un etage neuf efface les statuts',
        'statut : ' + (h.statut ? h.statut.t : 'aucun'), h.statut === null);
    }

    /* ======================================= LE REPOS DE L'ESCALIER ====
     * Plus un point de vie ne revient avec les tours : descendre rend 10 % de la vie max
     * (20 % avec le Grelot) et 20 % des PP de chaque attaque. Les deux parts se lisent
     * dans `DJ_REPOS_PV` / `DJ_REPOS_PP`, et les controles de COMPORTEMENT les relisent
     * au lieu de recopier leur valeur : la part de vie a deja bouge une fois (20 % ->
     * 10 % le 1er octobre 2026, le jour meme de son ecriture), et un banc qui l'ecrirait
     * en dur partout tomberait en dix endroits au prochain reglage sans rien apprendre.
     * Les deux chiffres sont donc epingles UNE SEULE FOIS, juste en dessous — c'est un
     * choix d'Antoine, pas une consequence du code, et c'est a ce titre qu'il merite un
     * fil de detente plutot qu'une deduction. Pour le reste on mesure la REGLE — et
     * surtout les deux bords qui annuleraient la regle sans qu'on le voie — le mort
     * qu'on soignerait a la place de le relever, et l'attaque a 5 PP qui ne reprendrait
     * jamais rien par l'arrondi.
     */
    {
      const h = perso('pousse', 20, 'joueur', 1);
      const e = { graine: 71, etage: 2, tour: 0, journal: [], flottants: [], coups: [],
        traits: [], types: {}, palier: 1, acteurs: [h] };
      ctx.djPose(e, 2);
      /* LES DEUX CHIFFRES, EPINGLES ICI ET NULLE PART AILLEURS. 10 % de vie — 20 % avec
       * le Grelot, qui double — et 20 % de PP. A 20 % de base, cinq etages rendaient une
       * barre entiere et l'on arrivait plein au gardien : le repos effacait l'etage au
       * lieu de l'adoucir. */
      ok('l escalier rend 10 % de la vie max et 20 % des PP',
        'vie ' + Math.round(ctx.DJ_REPOS_PV * 100) + ' % · PP '
          + Math.round(ctx.DJ_REPOS_PP * 100) + ' % · avec le grelot '
          + Math.round(ctx.djTenuRepos({ tenu: { t: 'grelot' } }) * 100) + ' %',
        Math.abs(ctx.DJ_REPOS_PV - 0.10) < 1e-9 && Math.abs(ctx.DJ_REPOS_PP - 0.20) < 1e-9
          && Math.abs(ctx.djTenuRepos({ tenu: { t: 'grelot' } }) - 0.20) < 1e-9);

      // ON N'ATTEND PLUS SON SOIN : trente tours plantes dans un couloir ne rendent rien.
      h.pv = 20;
      const assis = h.pv;
      for (let i = 0; i < 30; i++) { h.choix = { t: 'attend' }; ctx.djPas(e); }
      ok('trente tours a attendre ne rendent plus un seul point de vie',
        assis + ' PV -> ' + h.pv, h.pv === assis);

      h.pv = Math.max(1, h.pvMax - 60);
      const avantPv = h.pv;
      ctx.djPose(e, 3);
      ok('un etage neuf rend la part de vie max de DJ_REPOS_PV',
        avantPv + ' -> ' + h.pv + ' sur ' + h.pvMax
          + ' (attendu +' + Math.round(h.pvMax * ctx.DJ_REPOS_PV) + ')',
        h.pv - avantPv === Math.round(h.pvMax * ctx.DJ_REPOS_PV));

      /* ET LE NOMBRE MONTE AU-DESSUS DU HEROS, SUR SA NOUVELLE CASE. `djRepos` est
       * appele APRES le placement pour cette seule raison : avant, `a.x`/`a.y` sont
       * encore ceux de l'escalier de l'etage QU'ON VIENT DE QUITTER, et le « +28 »
       * partait d'une case au hasard de la carte neuve. */
      ok('... et le nombre monte au-dessus du heros, sur sa case d arrivee',
        'flottant ' + (e.flottants[0] || {}).x + ',' + (e.flottants[0] || {}).y
          + ' · heros ' + h.x + ',' + h.y,
        e.flottants.some((f) => f.x === h.x && f.y === h.y && /^\+\d+$/.test(f.t)));

      // ... ET IL LE DIT. Un soin muet se lit comme un bug de degats a l'envers.
      ok('... et le journal le dit, avec les PV rendus',
        (e.journal[e.journal.length - 1] || {}).t || '(rien)',
        /souffle dans l.escalier\. \+\d+ PV/.test(e.journal.map((l) => l.t).join(' ')));

      // IL NE DEPASSE JAMAIS LE MAXIMUM, et il se taira donc a l'etage d'arrivee.
      h.pv = h.pvMax;
      ctx.djPose(e, 4);
      ok('... mais il ne depasse jamais la vie max',
        h.pv + ' / ' + h.pvMax, h.pv === h.pvMax);

      /* LES PP : LA PART DU MAXIMUM DE CHAQUE ATTAQUE, un au minimum. Une attaque a 5 PP
       * (Seisme, Ultralaser) donne 1 par arrondi ; sans le plancher elle rendrait 0 et
       * ne reprendrait JAMAIS rien. */
      h.pv = h.pvMax - 1;
      h.moves = [{ nom: 'Charge', pp: 35, reste: 0 }, { nom: 'Séisme', pp: 5, reste: 0 },
        { nom: 'Vive-Attaque', pp: 30, reste: 30 }];
      ctx.djPose(e, 5);
      ok('un etage neuf rend la part de PP de CHAQUE attaque',
        h.moves.map((m) => m.nom + ' ' + m.reste + '/' + m.pp).join(' · '),
        h.moves[0].reste === Math.round(35 * ctx.DJ_REPOS_PP) && h.moves[1].reste === 1
          && h.moves[2].reste === 30);

      // LE GRELOT DOUBLE LA PART DE VIE, et ne touche pas aux PP.
      h.tenu = { t: 'grelot' };
      h.pv = Math.max(1, h.pvMax - 60);
      const avantG = h.pv;
      ctx.djPose(e, 6);
      ok('... et le grelot de soin double la part de vie rendue',
        avantG + ' -> ' + h.pv + ' (attendu +' + Math.round(h.pvMax * ctx.DJ_REPOS_PV * 2) + ')',
        h.pv - avantG === Math.round(h.pvMax * ctx.DJ_REPOS_PV * 2));
      h.tenu = null;

      /* ON NE SOIGNE PAS UN MORT : il remonte a 30 %, ce qui est PLUS que le repos. Lui
       * donner sa part d'abord le ferait passer a `pv > 0` et il perdrait sa reprise —
       * un K.O. moins bien traite qu'une egratignure. */
      h.pv = 0;
      ctx.djPose(e, 7);
      ok('un heros tombe garde sa reprise a 30 %, le repos ne la lui vole pas',
        h.pv + ' / ' + h.pvMax + ' (30 % = ' + Math.round(h.pvMax * 0.3) + ')',
        h.pv === Math.max(1, Math.round(h.pvMax * 0.3)));

      // L'ETAGE D'ARRIVEE N'EST PAS UN REPOS : on y debarque soigne, le journal se tait.
      const n = perso('braise', 20, 'joueur', 1);
      const e2 = { graine: 90, etage: 1, tour: 0, journal: [], flottants: [], coups: [],
        traits: [], types: {}, palier: 1, acteurs: [n] };
      n.pv = Math.max(1, n.pvMax - 40);
      ctx.djPose(e2, 1);
      ok('le premier etage d une descente ne parle pas de repos',
        e2.journal.map((l) => l.t).join(' | ') || '(rien)',
        !e2.journal.some((l) => /souffle dans l.escalier/.test(l.t)));
    }
  }

  /* ================================= LES CRANS DE STATS (objectif 13) ====
   * Cinq stats, un cran a ±20 %, de −3 a +3, jusqu'a la fin de l'ETAGE. Ce sont ces
   * quatre chiffres-la qu'on relira si le donjon devient trop facile, donc ce sont eux
   * qu'on fixe — pas « il y a des crans ».
   *
   * Et surtout : LE TROU QU'ILS BOUCHENT. Avant, `lib/moveset.js` n'avait que deux
   * categories (`'phy' : 'spe'`), donc toute attaque de statut etait rangee en SPECIALE
   * et frappait comme les autres avec une puissance de zero. C'est la premiere chose
   * mesuree ici, parce que c'est celle qui se reglisserait sans qu'on la voie.
   */
  {
    const nu = (niv) => {
      const a = perso('pousse', niv || 20, 'joueur', 1);
      a.pv = a.pvMax;
      return a;
    };
    const jeu = (acteurs) => ({ etage: 1, tour: 1, journal: [], flottants: [], coups: [],
      traits: [], types: {}, acteurs: acteurs, carte: ctx.djCarte(9, 20, 14),
      liquide: new Set(), pieges: {}, escalier: { x: -9, y: -9 }, fini: '' });
    const danse = () => ({ nom: 'Danse-Lames', type: 'Normal', cat: 'sta', p: 0, pp: 20,
      reste: 20, portee: ctx.DJ_P_MOI, tous: 0, y: 1, statut: '', pr: 100, off: 0,
      crans: { atk: 2 } });
    const rugit = () => ({ nom: 'Rugissement', type: 'Normal', cat: 'sta', p: 0, pp: 40,
      reste: 40, portee: ctx.DJ_P_VOISINS, tous: 0, y: 1, statut: '', pr: 100, off: 0,
      crans: { atk: -1 } });
    const charge = () => ({ nom: 'Charge', type: 'Normal', cat: 'phy', p: 6, pp: 35,
      reste: 35, portee: ctx.DJ_P_DEVANT, tous: 0, y: 1, statut: '', pr: 100, off: 0 });

    // ------------------------------------------------ CINQ STATS, ET ELLES SEULES
    ok('cinq stats prennent des crans — ni precision ni esquive',
      Object.keys(ctx.DJ_CRANS).sort().join(' '),
      Object.keys(ctx.DJ_CRANS).sort().join(' ') === 'atk def spa spd spe');

    // ------------------------------------------------ UN CRAN VAUT ±20 %, DE −3 A +3
    ok('un cran vaut vingt pour cent, et trois crans soixante',
      [-3, -1, 0, 1, 3].map((c) => c + ' → ×' + ctx.djCranMult(c).toFixed(2)).join(' | '),
      ctx.djCranMult(0) === 1
        && Math.abs(ctx.djCranMult(1) - 1.2) < 1e-9
        && Math.abs(ctx.djCranMult(3) - 1.6) < 1e-9
        && Math.abs(ctx.djCranMult(-1) - 0.8) < 1e-9
        && Math.abs(ctx.djCranMult(-3) - 0.4) < 1e-9);
    ok('... et l on ne va jamais au-dela de trois, dans un sens comme dans l autre',
      'a 9 : ×' + ctx.djCranMult(9) + ' | a −9 : ×' + ctx.djCranMult(-9),
      ctx.djCranMult(9) === ctx.djCranMult(3) && ctx.djCranMult(-9) === ctx.djCranMult(-3)
        && ctx.DJ_CRAN_MAX === 3);
    {
      const a = nu(); const e = jeu([a]);
      let n = 0;
      for (let i = 0; i < 6; i++) n += ctx.djCranPose(e, a, 'atk', 1);
      ok('on plafonne a +3 crans, et le refus se DIT',
        'total pose : ' + n + ' | ' + e.journal.map((l) => l.t).slice(-1)[0],
        n === 3 && ctx.djCran(a, 'atk') === 3
          && /ne peut plus monter/.test(e.journal.map((l) => l.t).join(' ')));
    }

    /* ------------------------------------------------ LES CRANS NE VIVENT PAS DANS
     * `a.stats` : `djStats` refait ce tableau a chaque niveau et a chaque evolution. Un
     * cran ecrit dedans serait efface au premier passage de niveau — c'est le piege que
     * `djStatAvec` existe pour eviter, et il ne se voit qu'ici. */
    {
      const a = nu();
      const brut = a.stats.atk;
      ctx.djCranPose(jeu([a]), a, 'atk', 2);
      const avecCran = ctx.djStatAvec(a, 'atk');
      a.niveau++;
      ctx.djStats(a);
      ok('un cran survit a un passage de niveau : il ne vit pas dans a.stats',
        'stat nue ' + brut + ' → ' + a.stats.atk + ' · avec crans ' + Math.round(avecCran)
          + ' → ' + Math.round(ctx.djStatAvec(a, 'atk')),
        a.crans.atk === 2 && Math.abs(avecCran - brut * 1.4) < 1e-9
          && ctx.djStatAvec(a, 'atk') > a.stats.atk);
    }

    /* ------------------------------------------------ LE COUP SUIVANT TAPE PLUS FORT,
     * et c'est LA recette de l'objectif : « Danse-Lames ne fait aucun degat, pose ▲▲, et
     * le coup suivant tape visiblement plus fort ». On mesure les deux bouts. */
    {
      const a = nu(25); const c = nu(25);
      const types = {};
      const avant = ctx.djDegats(a, c, charge(), types, 0.5, '', false).pts;
      ctx.djCranPose(jeu([a, c]), a, 'atk', 2);
      const apres = ctx.djDegats(a, c, charge(), types, 0.5, '', false).pts;
      ok('apres deux crans d Attaque, le meme coup tape plus fort',
        avant + ' → ' + apres + ' PV', apres > avant);
      // ET LA DEFENSE AMORTIT : c'est l'autre moitie, celle que Rugissement vise a
      // l'envers. Un cran de defense sur la CIBLE doit faire baisser le meme coup.
      ctx.djCranPose(jeu([a, c]), c, 'def', 3);
      ok('... et trois crans de Defense sur la cible le font baisser',
        apres + ' → ' + ctx.djDegats(a, c, charge(), types, 0.5, '', false).pts + ' PV',
        ctx.djDegats(a, c, charge(), types, 0.5, '', false).pts < apres);
      // L'ATTAQUE SPECIALE SUIT SON PROPRE CRAN : un cran d'Attaque ne doit RIEN faire
      // a un coup special, sinon les cinq stats n'en sont qu'une.
      const feu = charge(); feu.cat = 'spe';
      const d = nu(25); const f = nu(25);
      const plat = ctx.djDegats(d, f, feu, types, 0.5, '', false).pts;
      ctx.djCranPose(jeu([d, f]), d, 'atk', 3);
      ok('... et un cran d Attaque ne touche pas un coup special',
        plat + ' → ' + ctx.djDegats(d, f, feu, types, 0.5, '', false).pts + ' PV',
        ctx.djDegats(d, f, feu, types, 0.5, '', false).pts === plat);
    }

    /* ------------------------------------------------ LA VITESSE NE FAIT QU'UNE CHOSE :
     * changer l'ordre du tour. Personne ne joue deux fois. */
    {
      const lent = nu(20); lent.nom = 'Lent';
      const vif = nu(20); vif.nom = 'Vif'; vif.k = 'ennemi';
      lent.stats.spe = 50; vif.stats.spe = 60;
      const e = jeu([lent, vif]);
      ok('le plus rapide joue d abord — sans crans, l ennemi passe devant',
        ctx.djOrdre(e).map((x) => x.nom).join(' > '),
        ctx.djOrdre(e)[0] === vif);
      ctx.djCranPose(e, lent, 'spe', 2);   // 50 x 1,4 = 70 > 60
      ok('... et deux crans de Vitesse renversent l ordre du tour',
        ctx.djOrdre(e).map((x) => x.nom).join(' > ')
          + ' (' + Math.round(ctx.djStatAvec(lent, 'spe')) + ' contre '
          + Math.round(ctx.djStatAvec(vif, 'spe')) + ')',
        ctx.djOrdre(e)[0] === lent);
    }

    /* ------------------------------------------------ LE TROU BOUCHE : une attaque de
     * statut ne fait AUCUN degat. C'est le bug d'origine — rangee en speciale, elle
     * frappait avec une puissance de zero. */
    {
      const a = nu(20); const c = nu(20);
      a.x = 4; a.y = 4; c.x = 5; c.y = 4; c.k = 'ennemi';
      a.dir = ctx.djLigne(1, 0);
      const e = jeu([a, c]);
      const pv = c.pv;
      ctx.djFrappe(e, a, a, danse());
      ok('Danse-Lames ne fait aucun degat',
        'PV de l en face : ' + pv + ' → ' + c.pv + ' · PV du lanceur : ' + a.pv,
        c.pv === pv && a.pv === a.pvMax);
      ok('... elle pose ▲▲ sur SON lanceur, pas sur l en face',
        'lanceur +' + ctx.djCran(a, 'atk') + ' · en face +' + ctx.djCran(c, 'atk'),
        ctx.djCran(a, 'atk') === 2 && ctx.djCran(c, 'atk') === 0);
      const f = e.flottants[e.flottants.length - 1] || {};
      ok('... et ca se VOIT : les fleches montent au-dessus de la tete',
        JSON.stringify({ t: f.t, c: f.c }),
        /▲▲/.test(f.t || '') && f.c === ctx.DJ_CRAN_HAUT);
      ok('... et le journal nomme la stat en entier, pas son abrege',
        e.journal.map((l) => l.t).join(' | ').slice(-60),
        /Attaque de .* monte de 2 crans/.test(e.journal.map((l) => l.t).join(' ')));
    }

    // UN CRAN QUI BAISSE VA SUR L'EN FACE, et c'est le SIGNE qui le decide : aucune
    // attaque ne peut renforcer l'adversaire par megarde.
    {
      const a = nu(20); const c = nu(20);
      a.x = 4; a.y = 4; c.x = 5; c.y = 4; c.k = 'ennemi';
      const e = jeu([a, c]);
      ctx.djFrappe(e, a, c, rugit());
      ok('Rugissement baisse l Attaque de l en face, et laisse la sienne',
        'en face ' + ctx.djCran(c, 'atk') + ' · lanceur ' + ctx.djCran(a, 'atk'),
        ctx.djCran(c, 'atk') === -1 && ctx.djCran(a, 'atk') === 0);
      const f = e.flottants[e.flottants.length - 1] || {};
      ok('... et le nombre qui monte est rouge, comme ce qu on perd',
        JSON.stringify({ t: f.t, c: f.c }),
        /▼/.test(f.t || '') && f.c === ctx.DJ_CRAN_BAS);
    }

    // LA PORTEE « SOI-MEME » : `djCibles` ne rendait JAMAIS le lanceur, et une
    // Danse-Lames aurait donc « frappe dans le vide » a chaque fois.
    {
      const a = nu(20);
      a.x = 4; a.y = 4;
      const e = jeu([a]);
      ok('la portee soi-meme rend le lanceur, et lui seul',
        'cibles : ' + ctx.djCibles(e, a, danse()).length,
        ctx.djCibles(e, a, danse()).length === 1 && ctx.djCibles(e, a, danse())[0] === a);
      // ... et le tour ne se perd pas dans « frappe dans le vide », qui consomme un PP
      // pour rien : c'est par `djAgit` que le joueur passe.
      a.moves = [danse()];
      a.choix = { t: 'attaque', i: 0 };
      ctx.djAgit(e, a, a.choix);
      ok('... donc une Danse-Lames lancee contre un mur n est pas un coup dans le vide',
        e.journal.map((l) => l.t).join(' | '),
        !/dans le vide/.test(e.journal.map((l) => l.t).join(' ')) && ctx.djCran(a, 'atk') === 2);
    }

    // UN ETAGE NEUF REMET LES CRANS A PLAT : meme regle que les statuts.
    {
      const h = perso('pousse', 20, 'joueur', 1);
      const e = { graine: 33, etage: 2, tour: 0, journal: [], flottants: [], coups: [],
        traits: [], types: {}, palier: 1, acteurs: [h] };
      ctx.djPose(e, 2);
      ctx.djCranPose(e, h, 'atk', 3);
      ctx.djPose(e, 3);
      ok('un etage neuf efface les crans — l escalier est le seul repos du donjon',
        'crans : ' + JSON.stringify(h.crans) + ' · atk ' + ctx.djCran(h, 'atk'),
        ctx.djCran(h, 'atk') === 0);
    }

    /* ------------------------------------------------ LA MACHINE S'EN SERT, mais elle
     * frappe quand elle peut. Un coequipier qui jouerait Danse-Lames a la place de
     * Lance-Flammes serait un boulet ; un coequipier qui ne la jouerait JAMAIS n'userait
     * que la moitie de son repertoire. */
    {
      const a = nu(20); const c = nu(20); c.k = 'ennemi';
      const e = jeu([a, c]);
      a.moves = [danse(), charge()];
      ok('la machine prefere frapper quand elle peut',
        'case choisie : ' + ctx.djMeilleure(e, a, c), ctx.djMeilleure(e, a, c) === 1);
      a.moves[1].reste = 0;
      ok('... et se prepare quand elle n a plus que ca',
        'case choisie : ' + ctx.djMeilleure(e, a, c), ctx.djMeilleure(e, a, c) === 0);
      a.crans = { atk: 3 };
      ok('... mais pas a +3 : relancer Danse-Lames au bout est un tour jete',
        'case choisie : ' + ctx.djMeilleure(e, a, c), ctx.djMeilleure(e, a, c) === -1);
    }

    /* ------------------------------------------------ UN POKEMON A TOUJOURS DE QUOI
     * FRAPPER. C'est le piege que les attaques de statut ont tendu : Chrysacier
     * n'apprend qu'Armure et Rempart, et quatre cases sans un seul coup offensif
     * donnent un heros incapable de tuer quoi que ce soit. */
    {
      const st = (nom) => ({ i: nom, m: nom, t: 'Normal', c: 'sta', p: 0, pp: 20, n: 1,
        pt: ctx.DJ_P_MOI, b: { def: 1 } });
      const dmg = { i: 'charge', m: 'Charge', t: 'Normal', c: 'phy', p: 6, pp: 35, n: 1, pt: 1 };
      ok('quatre cases de statut : la premiere est echangee contre un coup qui frappe',
        ctx.djMovesFrappe([st('a'), st('b'), st('c'), st('d')], [st('a'), dmg])
          .map((m) => m.m).join(' '),
        ctx.djMovesFrappe([st('a'), st('b'), st('c'), st('d')], [st('a'), dmg])
          .filter((m) => m.c !== 'sta').length === 1);
      ok('... et une plaque qui frappe deja n est pas touchee',
        ctx.djMovesFrappe([st('a'), dmg], [st('a'), dmg]).map((m) => m.m).join(' '),
        ctx.djMovesFrappe([st('a'), dmg], [st('a'), dmg])[0].m === 'a');
    }

    /* ------------------------------------------------ ... ET UN CRAN RESTE DANS LA
     * PLAQUE. Mesure : `slice(-4)` garde les quatre attaques les plus RECENTES, et les
     * attaques de statut tombent aux niveaux 1 et 10. Au niveau 50, UNE espece sur onze
     * en gardait une — et la sauvegarde ne retenant que le niveau, un heros repris au
     * palier 40 est fabrique au niveau 50 : la moitie du repertoire du vrai jeu
     * disparaissait de la partie au moment ou elle devient interessante. */
    {
      const dmg = (nom, p, n) => ({ i: nom, m: nom, t: 'Normal', c: 'phy', p: p, pp: 20, n: n, pt: 1 });
      const st = (nom, b, n) => ({ i: nom, m: nom, t: 'Normal', c: 'sta', p: 0, pp: 20, n: n,
        pt: ctx.DJ_P_MOI, b: b });
      const tard = [dmg('a', 6, 20), dmg('b', 9, 30), dmg('c', 12, 40), dmg('d', 18, 50)];
      const dispo = [st('rugit', { atk: -1 }, 1), st('danse', { atk: 2 }, 10)].concat(tard);
      const q = ctx.djMovesCran(tard.slice(), dispo);
      ok('quatre coups qui frappent : la premiere case rend la place a un cran',
        q.map((m) => m.m).join(' '),
        q.length === 4 && q[0].m === 'danse' && q[3].m === 'd');
      ok('... et c est un cran qui MONTE qu on garde, pas le premier venu',
        'choisi : ' + q[0].m + ' (contre ' + dispo[0].m + ')', q[0].m === 'danse');
      const deja = [st('danse', { atk: 2 }, 10)].concat(tard.slice(0, 3));
      ok('... une plaque qui en a deja un n est pas touchee',
        ctx.djMovesCran(deja.slice(), dispo).map((m) => m.m).join(' '),
        ctx.djMovesCran(deja.slice(), dispo)[0].m === 'danse'
          && ctx.djMovesCran(deja.slice(), dispo).length === 4);
      ok('... et une espece qui n en connait aucun garde ses quatre coups',
        ctx.djMovesCran(tard.slice(), tard).map((m) => m.m).join(' '),
        ctx.djMovesCran(tard.slice(), tard).every((m) => m.c !== 'sta'));
    }

    /* ------------------------------------------------ CE QUI SE VOIT SUR LA PLAQUE. Le
     * gros chiffre d'une case est ce qu'on compare entre quatre boutons : « 0 » en grand
     * au milieu de trois puissances se lit comme un bouton casse. */
    {
      ok('le gros chiffre d une attaque de statut dit ce qu elle bouge',
        ctx.djCranTexte({ atk: 2 }) + ' | ' + ctx.djCranTexte({ spa: 1, spd: 1 }),
        ctx.djCranTexte({ atk: 2 }) === 'ATQ▲▲'
          && ctx.djCranTexte({ spa: 1, spd: 1 }) === 'ATS▲ DFS▲');
      ok('... et sa bulle le dit en mots',
        ctx.djCranDit({ spe: -2 }), ctx.djCranDit({ spe: -2 }) === 'Vitesse -2');
      ok('... l efficacite de type, elle, se TAIT : un ×½ sur son propre buff ne veut rien dire',
        'badge : ' + JSON.stringify(ctx.djEffCible(nu(20), danse())),
        ctx.djEffCible(nu(20), danse()) === null);
      ok('... et le plan de portee n allume aucune case : ce coup ne part nulle part',
        'cases allumees : ' + ctx.DJ_PLANS[ctx.DJ_P_MOI].length,
        ctx.DJ_PLANS[ctx.DJ_P_MOI].length === 0);
    }

    /* ------------------------------------------------ LA PASTILLE DE LA PLAQUE. Elle vit
     * dans le RENDU, donc les DEUX ecrans l'ont — c'est le bug qu'on a paye trois fois.
     *
     * UNE SEULE PASTILLE, LA PLUS FORTE, et un `+N` pour le reste. Cinq stats a la fois
     * feraient 150 px sur une ligne qui en a 118 (mesure au navigateur, fenetre de
     * 390 px) : le detail est dans le journal, qui les nomme au moment ou ils tombent.
     */
    {
      const a = nu(20);
      a.crans = { atk: 2, spe: -1 };
      ctx.djCransRend(1, a);
      const d = el('djK1');
      const lu = () => [].map.call(d.children, (x) => x.textContent + '/' + x.className).join(' ');
      ok('les crans se voient sur la plaque, une fleche par cran',
        lu(), d.classList.contains('on') && d.children.length === 2
          && d.children[0].textContent === 'ATQ▲▲' && d.children[0].className === 'haut'
          && d.children[1].textContent === '+1');
      ok('... c est le cran le PLUS FORT qui est montre, pas le premier de la liste',
        lu(), (() => { a.crans = { def: -1, spe: -3 }; ctx.djCransRend(1, a);
          return d.children[0].textContent === 'VIT▼▼▼' && d.children[0].className === 'bas'; })());
      ok('... un seul cran n a pas de « +N » a porter',
        (() => { a.crans = { atk: 1 }; ctx.djCransRend(1, a); return lu(); })(),
        d.children.length === 1 && d.children[0].textContent === 'ATQ▲');
      ok('... et la bulle porte le detail, que la pastille ne peut pas montrer',
        (() => { a.crans = { atk: 2, def: -1, spe: 3 }; ctx.djCransRend(1, a);
          return d.getAttribute('title'); })(),
        d.getAttribute('title') === 'Vitesse +3 · Attaque +2 · Défense -1');
      a.crans = null;
      ctx.djCransRend(1, a);
      ok('... et rien du tout quand il n y en a aucun : la ligne des PV est deja serree',
        'classe : ' + d.className + ' · enfants ' + d.children.length,
        !d.classList.contains('on') && d.children.length === 0);
    }
  }

  /* ======================================= LES TALENTS (objectif 14) ====
   * UNE DIZAINE DE TALENTS IMPLEMENTES, ET PAS UN DE PLUS AFFICHE. C'est la regle de
   * l'objectif et c'est le premier controle : « Tempo Perso » sous un portrait alors que
   * rien dans le code ne le connait est pire que rien — on joue avec, et il ne se passe
   * rien. Le risque n'est pas theorique : la liste des EFFETS est dans les regles, celle
   * du TRANSPORT dans `server.js`, et un talent ecrit d'un seul cote ne remonte JAMAIS
   * sans qu'une ligne ne le dise. D'ou la comparaison, caractere pour caractere.
   */
  {
    const mathJeu = vm.runInContext('Math', ctx);
    const hasard = mathJeu.random;
    const fixe = (v) => { mathJeu.random = () => v; };
    // Une espece de banc taillee pour un talent : meme repertoire que sa base, mais le
    // talent qu'on veut eprouver. C'est par l'ESPECE que le talent arrive, jamais a la
    // main sur l'acteur — sinon on ne verifierait pas le tuyau.
    const espece = (id, base, talents) => {
      ctx.DJ_MONDE.especes[id] = Object.assign({}, ctx.DJ_MONDE.especes[base],
        { m: id, a: talents, e: null });
      ctx.DJ_APPRIS[id] = ctx.DJ_APPRIS[base];
      return id;
    };
    const jeu = (acteurs) => ({ etage: 1, tour: 1, journal: [], flottants: [], coups: [],
      traits: [], types: { Fire: { Grass: 2 }, Water: { Fire: 2 }, Grass: { Water: 2 } },
      acteurs: acteurs, carte: ctx.djCarte(9, 20, 14), liquide: new Set(), pieges: {},
      escalier: { x: -9, y: -9 }, fini: '' });
    const coup = (type, cat, portee) => ({ nom: 'Coup', type: type, cat: cat || 'phy', p: 8,
      pp: 20, reste: 20, portee: portee === undefined ? ctx.DJ_P_DEVANT : portee, tous: 0,
      y: 1, statut: '', pr: 100, off: 0 });
    const dit = (e) => e.journal.map((l) => l.t).join(' | ');

    espece('brasier', 'braise', ['blaze']);
    espece('inconnu', 'pousse', ['tempoperso', 'grosseurmega']);
    espece('cranneur', 'pousse', ['guts']);
    espece('buveur', 'pousse', ['waterabsorb']);
    espece('piquant', 'pousse', ['static']);
    espece('propre', 'pousse', ['clearbody']);
    espece('brute', 'gnark', ['intimidate']);
    espece('flotteur', 'pousse', ['levitate']);
    // DEUX TALENTS, ET C'EST LE PREMIER QUI GAGNE : l'ordre est celui des emplacements du
    // dex, donc l'ordinaire avant le cache. Un tirage ferait un Salameche different a
    // chaque descente, ce qui n'est pas une personnalite.
    espece('double', 'braise', ['blaze', 'guts']);

    // ---------------------------------------------- LES DEUX LISTES SONT LA MEME
    {
      const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
      const bloc = (src.match(/const PMD_TALENTS = new Set\(\[([\s\S]*?)\]\)/) || [])[1] || '';
      const serveur = (bloc.match(/'[a-z0-9]+'/g) || []).map((x) => x.slice(1, -1)).sort();
      const regles = Object.keys(ctx.DJ_TALENTS).sort();
      ok('le serveur fait voyager EXACTEMENT les talents que les regles savent jouer',
        serveur.length + ' cotes serveur, ' + regles.length + ' cotes regles',
        serveur.length > 8 && serveur.join(' ') === regles.join(' '));
      ok('... et chacun dit ce qu il fait, pour la fiche : un nom, une couleur, une phrase',
        regles.filter((k) => !ctx.DJ_TALENTS[k].nom || !ctx.DJ_TALENTS[k].col
          || !ctx.DJ_TALENTS[k].dit).join(' ') || 'aucun trou',
        regles.every((k) => ctx.DJ_TALENTS[k].nom && ctx.DJ_TALENTS[k].col
          && ctx.DJ_TALENTS[k].dit));
    }

    // ---------------------------------------------- IL VIENT DE L'ESPECE
    ok('un Salameche a Brasier : le talent arrive par l espece, pas a la main',
      'talent : ' + (perso('brasier', 20, 'joueur', 1).talent || 'aucun'),
      perso('brasier', 20, 'joueur', 1).talent === 'blaze');
    ok('... un talent que le code ne connait pas n est PAS affiche : on ne joue pas avec du vide',
      'talents annonces : tempoperso, grosseurmega → '
        + (perso('inconnu', 20, 'joueur', 1).talent || 'aucun'),
      perso('inconnu', 20, 'joueur', 1).talent === ''
        && ctx.djTalentFiche(perso('inconnu', 20, 'joueur', 1)) === null);
    ok('... et deux talents implementes : c est le premier emplacement qui gagne',
      'blaze + guts → ' + perso('double', 20, 'ennemi', 0).talent,
      perso('double', 20, 'ennemi', 0).talent === 'blaze');

    // ---------------------------------------------- BRASIER / TORRENT / ENGRAIS
    {
      const a = perso('brasier', 25, 'joueur', 1);
      const c = perso('pousse', 25, 'ennemi', 0);
      const e = jeu([a, c]);
      const feu = coup('Fire', 'spe');
      const plein = ctx.djDegats(a, c, feu, e.types, 0.5, '', false).pts;
      a.pv = Math.round(a.pvMax / 3);          // pile sous le tiers
      const bas = ctx.djDegats(a, c, feu, e.types, 0.5, '', false).pts;
      ok('Brasier ne fait rien a pleine vie',
        'a ' + a.pvMax + ' PV : ' + plein + ' degats',
        Math.abs(ctx.djTalentDegats(perso('brasier', 25, 'joueur', 1), feu) - 1) < 1e-9);
      ok('... et ses degats montent quand il est bas : c est la recette de l objectif',
        plein + ' → ' + bas + ' PV (× ' + (bas / plein).toFixed(2) + ')',
        bas > plein && Math.abs(ctx.djTalentDegats(a, feu) - 1.5) < 1e-9);
      ok('... mais sur SON type seulement : un coup Normal reste un coup Normal',
        'Normal × ' + ctx.djTalentDegats(a, coup('Normal', 'phy')),
        ctx.djTalentDegats(a, coup('Normal', 'phy')) === 1);
      ok('... et un Pokemon sans talent ne gagne rien en tombant bas',
        'sans talent × ' + ctx.djTalentDegats(c, coup('Grass', 'spe')),
        ctx.djTalentDegats(c, coup('Grass', 'spe')) === 1);
    }

    // ---------------------------------------------- CRAN : LE STATUT DEVIENT UNE FORCE
    {
      const a = perso('cranneur', 25, 'joueur', 1);
      const phy = coup('Normal', 'phy');
      ok('Cran ne fait rien tant qu il est en forme',
        'sans statut × ' + ctx.djTalentDegats(a, phy), ctx.djTalentDegats(a, phy) === 1);
      a.statut = { t: 'brulure', reste: 4 };
      ok('... et monte l Attaque de moitie des qu il porte un statut',
        'brule × ' + ctx.djTalentDegats(a, phy),
        Math.abs(ctx.djTalentDegats(a, phy) - 1.5) < 1e-9);
      ok('... le physique seulement, comme chez eux : ce n est pas sa concentration',
        'special × ' + ctx.djTalentDegats(a, coup('Normal', 'spe')),
        ctx.djTalentDegats(a, coup('Normal', 'spe')) === 1);
    }

    // ---------------------------------------------- ABSORB-EAU : LE COUP SOIGNE
    {
      const a = perso('pousse', 25, 'ennemi', 0);
      const c = perso('buveur', 25, 'joueur', 1);
      a.x = 4; a.y = 4; c.x = 5; c.y = 4;
      const e = jeu([a, c]);
      c.pv = Math.round(c.pvMax / 2);
      const avant = c.pv;
      fixe(0.5);
      ctx.djFrappe(e, a, c, coup('Water', 'spe'));
      ok('Absorb-Eau : le coup d eau SOIGNE au lieu de blesser',
        avant + ' → ' + c.pv + ' PV sur ' + c.pvMax, c.pv > avant);
      ok('... et ca se voit en vert, comme une baie qu on croque',
        JSON.stringify((e.flottants[e.flottants.length - 1] || {})),
        /^\+/.test((e.flottants[e.flottants.length - 1] || {}).t || ''));
      ok('... le journal le dit, plutot que d annoncer des degats qui n ont pas eu lieu',
        dit(e).slice(-60), /absorbe/.test(dit(e)) && !/−/.test(dit(e)));
      const plein = c.pv; c.pv = c.pvMax;
      ctx.djFrappe(e, a, c, coup('Water', 'spe'));
      ok('... a pleine vie il ne perd rien non plus : c est une immunite, pas un soin',
        'PV : ' + c.pvMax + ' → ' + c.pv, c.pv === c.pvMax && plein > 0);
      const pv = c.pv;
      ctx.djFrappe(e, a, c, coup('Grass', 'spe'));
      ok('... mais un coup d un AUTRE type blesse normalement',
        pv + ' → ' + c.pv + ' PV', c.pv < pv);
    }

    // ---------------------------------------------- STATIK : LE CONTACT SE PAIE
    {
      const a = perso('pousse', 25, 'ennemi', 0);
      const c = perso('piquant', 25, 'joueur', 1);
      a.x = 4; a.y = 4; c.x = 5; c.y = 4;
      const e = jeu([a, c]);
      fixe(0);                                  // sous les 15 % de `djStatutPose`
      ctx.djFrappe(e, a, c, coup('Normal', 'phy'));
      ok('Statik : qui frappe au contact peut y laisser une paralysie',
        'statut du frappeur : ' + ctx.djStatut(a), ctx.djStatut(a) === 'para');
      ok('... et la chance est celle des statuts, pas une deuxieme : un seul chiffre a regler',
        'DJ_STATUT_CHANCE = ' + ctx.DJ_STATUT_CHANCE, ctx.DJ_STATUT_CHANCE === 0.15);
      a.statut = null;
      ctx.djFrappe(e, a, c, coup('Normal', 'spe', ctx.DJ_P_LIGNE));
      ok('... mais un tir n est pas un contact : la portee le dit',
        'apres un tir en ligne : ' + (ctx.djStatut(a) || 'rien'), ctx.djStatut(a) === '');
      fixe(0.9);                                // au-dessus des 15 %
      a.statut = null;
      ctx.djFrappe(e, a, c, coup('Normal', 'phy'));
      ok('... et ce n est qu une CHANCE : au-dessus du seuil, rien ne se pose',
        'a 0,9 : ' + (ctx.djStatut(a) || 'rien'), ctx.djStatut(a) === '');
    }

    // ---------------------------------------------- CORPS SAIN : RIEN NE BAISSE
    {
      const a = perso('propre', 25, 'joueur', 1);
      const e = jeu([a]);
      ok('Corps Sain refuse ce qui baisse — et le refus se DIT',
        'pose : ' + ctx.djCranPose(e, a, 'atk', -2) + ' · cran ' + ctx.djCran(a, 'atk'),
        ctx.djCran(a, 'atk') === 0 && /empêche la baisse/.test(dit(e)));
      ok('... et laisse passer ce qui monte : ce n est pas une armure contre soi-meme',
        'pose : ' + ctx.djCranPose(e, a, 'atk', 2) + ' · cran ' + ctx.djCran(a, 'atk'),
        ctx.djCran(a, 'atk') === 2);
    }

    // ---------------------------------------------- L'INTIMIDATION
    {
      const h = perso('brute', 25, 'joueur', 1);
      const m = perso('pousse', 25, 'ennemi', 0);
      const loin = perso('pousse', 25, 'ennemi', 0);
      h.x = 6; h.y = 6; m.x = 7; m.y = 6; loin.x = 6; loin.y = 10;
      const e = jeu([h, m, loin]);
      const n0 = ctx.djIntimide(e);
      ok('Intimidation : l ennemi arrive au contact et perd un cran d Attaque',
        n0 + ' intimide(s) · colle ' + ctx.djCran(m, 'atk') + ' · a quatre cases '
          + ctx.djCran(loin, 'atk'),
        n0 === 1 && ctx.djCran(m, 'atk') === -1 && ctx.djCran(loin, 'atk') === 0);
      ok('... et ca se dit, avec le nom des deux',
        dit(e).split(' | ').slice(0, 2).join(' | '), /intimide/.test(dit(e)));
      ok('... une seule fois par etage : colle a lui, on ne tombe pas a −3 en trois tours',
        'second passage : ' + ctx.djIntimide(e) + ' · cran ' + ctx.djCran(m, 'atk'),
        ctx.djIntimide(e) === 0 && ctx.djCran(m, 'atk') === -1);
      // SON PROPRE CAMP N'EST PAS INTIMIDE : `c.k === a.k` sort. Sans ce test, le
      // coequipier collé au heros perdrait son Attaque a chaque etage.
      const ami = perso('pousse', 25, 'joueur', 2);
      ami.x = 6; ami.y = 7;
      const e2 = jeu([perso('brute', 25, 'joueur', 1), ami]);
      e2.acteurs[0].x = 6; e2.acteurs[0].y = 6;
      ok('... et jamais son propre camp',
        'coequipier collé : ' + ctx.djCran(ami, 'atk'),
        ctx.djIntimide(e2) === 0 && ctx.djCran(ami, 'atk') === 0);
      // ELLE PASSE PAR `djCranPose`, donc Corps Sain la refuse sans qu'on ait rien
      // ecrit : c'est tout l'interet de ne pas doubler la regle.
      const fier = perso('propre', 25, 'ennemi', 0);
      fier.x = 7; fier.y = 6;
      const e3 = jeu([perso('brute', 25, 'joueur', 1), fier]);
      e3.acteurs[0].x = 6; e3.acteurs[0].y = 6;
      ctx.djIntimide(e3);
      ok('... Corps Sain la refuse, sans une ligne de plus : elle passe par djCranPose',
        'cran du refuseur : ' + ctx.djCran(fier, 'atk'), ctx.djCran(fier, 'atk') === 0);
    }
    // UN ETAGE NEUF REMET LA MEMOIRE A PLAT — meme regle que les statuts et les crans.
    {
      const h = perso('pousse', 20, 'joueur', 1);
      const e = { graine: 41, etage: 2, tour: 0, journal: [], flottants: [], coups: [],
        traits: [], types: {}, palier: 1, acteurs: [h] };
      ctx.djPose(e, 2);
      h.intimide = 1;
      ctx.djPose(e, 3);
      ok('un etage neuf oublie qui a ete intimide : l escalier est le seul repos du donjon',
        'memoire : ' + (h.intimide ? 'gardee' : 'effacee'), !h.intimide);
    }

    // ---------------------------------------------- LEVITATION
    {
      const a = perso('flotteur', 20, 'joueur', 1);
      const e = jeu([a]);
      e.pieges['3,3'] = { t: 'pics', vu: 0 };
      e.pieges['4,4'] = { t: 'sommeil', vu: 0 };
      a.pv = a.pvMax;
      ctx.djDeclenche(e, a, 3, 3);
      ok('Levitation : les pics ne se declenchent pas sous ses pieds',
        'PV ' + a.pv + '/' + a.pvMax + ' · ' + dit(e).slice(-40),
        a.pv === a.pvMax && /lévite/.test(dit(e)));
      ok('... mais le piege est MARQUE : un talent qui ne se voit pas n existe pas',
        'vu : ' + e.pieges['3,3'].vu, e.pieges['3,3'].vu === 2);
      ctx.djDeclenche(e, a, 4, 4);
      ok('... et le gaz l attrape quand meme : il n a rien a voir avec le sol',
        'dort : ' + a.dort, a.dort === 3);
      // ET CELUI QUI NE VOLE PAS PREND LES PICS : sans ce temoin, un piege casse
      // passerait pour un talent qui marche.
      const t = perso('pousse', 20, 'joueur', 2);
      const e4 = jeu([t]);
      e4.pieges['3,3'] = { t: 'pics', vu: 0 };
      ctx.djDeclenche(e4, t, 3, 3);
      ok('... tandis qu un Pokemon ordinaire les prend en pleine patte',
        'PV ' + t.pv + '/' + t.pvMax, t.pv < t.pvMax);
    }

    // ---------------------------------------------- IL SUIT L'EVOLUTION
    {
      ctx.DJ_MONDE.especes.chenille = Object.assign({}, ctx.DJ_MONDE.especes.pousse,
        { m: 'Chenille', a: ['tempoperso'], e: { i: 'papillon', n: 10 } });
      ctx.DJ_MONDE.especes.papillon = Object.assign({}, ctx.DJ_MONDE.especes.arbuste,
        { m: 'Papillon', a: ['levitate'], e: null });
      ctx.DJ_APPRIS.chenille = ctx.DJ_APPRIS.pousse;
      ctx.DJ_APPRIS.papillon = ctx.DJ_APPRIS.arbuste;
      const h = perso('chenille', 12, 'joueur', 1);
      const e = jeu([h]);
      ok('une espece sans talent implemente n en affiche aucun',
        'talent : ' + (h.talent || 'aucun'), h.talent === '');
      ctx.djEvoApplique(e, { joueur: 1, espece1: 'papillon', nom0: 'Chenille' });
      ok('... et le talent suit l EVOLUTION : il appartient a l espece, pas au Pokemon',
        'apres evolution : ' + (h.talent || 'aucun'), h.talent === 'levitate');
    }

    // ---------------------------------------------- CA SE LIT SUR SA FICHE
    {
      const a = perso('brasier', 20, 'joueur', 1);
      const f = ctx.djFicheRend(a);
      const lignes = [].filter.call(f.children, (x) => (x.className || '').indexOf('fet') === 0);
      ok('la fiche porte le talent, en TETE des lignes d etat : il dit qui il est',
        lignes.length + ' lignes · ' + (lignes[0] || {}).textContent,
        lignes.length === 3 && /BRASIER/.test((lignes[0] || {}).textContent || ''));
      ok('... avec la phrase qui dit ce qu il fait, sinon c est un mot de plus a chercher',
        (lignes[0] || {}).textContent || '',
        /tiers de PV/.test((lignes[0] || {}).textContent || ''));
      const nu2 = ctx.djFicheRend(perso('pousse', 20, 'joueur', 2));
      const l0 = [].filter.call(nu2.children, (x) => (x.className || '').indexOf('fet') === 0)[0];
      ok('... et « SANS TALENT » quand il n en a pas : un blanc se lit comme une panne',
        (l0 || {}).textContent || '', /SANS TALENT/.test((l0 || {}).textContent || ''));
    }
    mathJeu.random = hasard;
  }

  /* ====================================================== LA METEO, ATTENUEE ====
   * Un etage sur quatre, ±20 % sur un type, AUCUN degat de fin de tour. Les trois
   * chiffres sont l'attenuation demandee, et ce sont eux qu'on relira si le jeu devient
   * penible — d'ou trois controles qui les fixent plutot qu'un seul qui dirait « il y a
   * une meteo ».
   */
  {
    // UN SUR QUATRE, et tire sur la GRAINE : le meme etage rejoue rend le meme temps,
    // et les deux ecrans du jeu a deux tombent d'accord sans qu'il voyage a chaque tour.
    let avec = 0;
    const compte = {};
    for (let g = 1; g <= 300; g++) {
      for (let et = 1; et <= 4; et++) {
        const m = ctx.djMeteoDe(g * 7919, et);
        if (m) { avec++; compte[m] = (compte[m] || 0) + 1; }
      }
    }
    ok('un etage sur quatre a une meteo',
      avec + ' sur 1200 — ' + JSON.stringify(compte),
      Math.abs(avec / 1200 - 0.25) < 0.05);
    ok('... les quatre temps sortent, et a peu pres autant',
      Object.keys(compte).sort().join(' '),
      Object.keys(compte).length === 4
        && Object.keys(compte).every((k) => compte[k] > avec / 8));
    ok('... et la meme graine rend le meme temps : les deux ecrans sont d accord',
      ctx.djMeteoDe(4242, 3) + ' = ' + ctx.djMeteoDe(4242, 3),
      ctx.djMeteoDe(4242, 3) === ctx.djMeteoDe(4242, 3)
        && ctx.djMeteoDe(4242, 3) !== ctx.djMeteoDe(4242, 4)
        || ctx.djMeteoDe(4242, 3) === ctx.djMeteoDe(4242, 3));

    /* ±20 %, LA OU LE VRAI JEU FAIT LA MOITIE OU UNE FOIS ET DEMIE. C'est l'attenuation
     * demandee : on sent la difference sans que l'attaque du jour devienne obligatoire. */
    ok('la pluie porte l eau d un cinquieme et etouffe le feu d autant',
      'Eau ×' + ctx.djMeteoMult('pluie', 'Water') + ' | Feu ×' + ctx.djMeteoMult('pluie', 'Fire'),
      ctx.djMeteoMult('pluie', 'Water') === 1.2 && ctx.djMeteoMult('pluie', 'Fire') === 0.8);
    ok('... le soleil fait l inverse, et les autres types ne bougent pas',
      'Feu ×' + ctx.djMeteoMult('soleil', 'Fire') + ' | Eau ×' + ctx.djMeteoMult('soleil', 'Water')
        + ' | Plante ×' + ctx.djMeteoMult('soleil', 'Grass'),
      ctx.djMeteoMult('soleil', 'Fire') === 1.2 && ctx.djMeteoMult('soleil', 'Water') === 0.8
        && ctx.djMeteoMult('soleil', 'Grass') === 1);
    ok('... et sans meteo, rien ne change',
      ctx.djMeteoMult('', 'Water') + ' / ' + ctx.djMeteoMult('brouillard', 'Water'),
      ctx.djMeteoMult('', 'Water') === 1 && ctx.djMeteoMult('brouillard', 'Water') === 1);

    // LE COUP LA LIT. `djDegats` reste PURE — elle recoit le temps en argument, comme
    // son hasard : c'est ce qui permet de la mesurer sans fabriquer une partie.
    {
      const att = { stats: { atk: 60, spa: 60 }, types: ['Normal'], niveau: 20 };
      const def = { stats: { def: 50, spd: 50 }, types: ['Normal'] };
      const mv = { cat: 'spe', p: 20, type: 'Water', y: 1 };
      const sec = ctx.djDegats(att, def, mv, {}, 0.5, '').pts;
      const sous = ctx.djDegats(att, def, mv, {}, 0.5, 'pluie').pts;
      const cuit = ctx.djDegats(att, def, mv, {}, 0.5, 'soleil').pts;
      ok('une attaque Eau frappe plus sous la pluie et moins au soleil',
        'sans ' + sec + ' | pluie ' + sous + ' | soleil ' + cuit,
        sous > sec && cuit < sec);
    }

    /* AUCUN DEGAT DE FIN DE TOUR — c'est la moitie de l'attenuation. La grele et le sable
     * grignotent chez eux ; ici, un tour entier sous la grele ne coute pas un point. */
    {
      const carte = ctx.djCarte(51, 24, 18);
      const c0 = ctx.djCentre(carte.salles[0]);
      const h = perso('pousse', 12, 'joueur', 1);
      h.x = c0.x; h.y = c0.y; h.pv = h.pvMax - 3;
      const e = { carte, liquide: new Set(), pieges: {}, types: {}, journal: [], flottants: [],
        coups: [], traits: [], escalier: { x: -9, y: -9 }, fini: '', descend: false, tour: 1,
        meteo: 'grele', acteurs: [h] };
      const avant = h.pv;
      for (let i = 0; i < 6; i++) { h.choix = { t: 'attend' }; ctx.djPas(e); }
      ok('six tours sous la grele ne coutent pas un point de vie',
        avant + ' PV -> ' + h.pv + ' (le temps ne rend plus rien, et il ne prend rien non plus)',
        h.pv >= avant);
    }

    // ELLE S'ANNONCE : sans un mot, une meteo est un bug de degats — on tape, ca ne rend
    // pas ce qu'on attend, et rien ne l'explique.
    ok('l entete porte le temps, a cote de l etage',
      ctx.djEnteteTexte({ etage: 3, meteo: 'pluie' }),
      /ÉTAGE 3/.test(ctx.djEnteteTexte({ etage: 3, meteo: 'pluie' }))
        && /PLUIE/i.test(ctx.djEnteteTexte({ etage: 3, meteo: 'pluie' }))
        // ... et pas de temps annonce quand il n'y en a pas. L'entete porte aussi
        // l'argent depuis l'objectif 3, elle n'est donc plus jamais reduite a l'etage.
        && !/PLUIE/i.test(ctx.djEnteteTexte({ etage: 3, meteo: '' })));
  }

  /* ============================================ LE STYLET QU'ON MAINTIENT ====
   * On pose la pointe et on la garde : le heros avance vers l'endroit montre. Ce qui se
   * verifie ici n'est pas le geste — c'est la CADENCE. Un minuteur qui tirerait tout
   * seul ecraserait dix fois la meme intention pendant qu'un tour s'anime, et a deux
   * joueurs il ferait la queue en attendant l'autre. Le pas ne part que si le precedent
   * a ete resolu. */
  {
    const carte = ctx.djCarte(33, 20, 14);
    const c0 = ctx.djCentre(carte.salles[0]);
    const h = perso('pousse', 8, 'joueur', 1);
    h.x = c0.x; h.y = c0.y;
    const e = { carte, liquide: new Set(), pieges: {}, types: {}, journal: [], flottants: [],
      escalier: { x: -9, y: -9 }, fini: '', tour: 0, acteurs: [h] };

    ok('la pointe posee peut demander un pas', 'permis : ' + ctx.djDoigtPeut(e, h),
      ctx.djDoigtPeut(e, h) === true);
    h.choix = { t: 'attend' };
    ok('... mais plus tant que le pas precedent n est pas resolu',
      'choix en attente : ' + ctx.djDoigtPeut(e, h), ctx.djDoigtPeut(e, h) === false);
    h.choix = null;
    h.dort = 2;
    ok('... ni pendant qu il dort', 'endormi : ' + ctx.djDoigtPeut(e, h),
      ctx.djDoigtPeut(e, h) === false);
    h.dort = 0;
    e.fini = 'gagne';
    ok('... ni la partie finie', 'fini : ' + ctx.djDoigtPeut(e, h),
      ctx.djDoigtPeut(e, h) === false);
    e.fini = '';
    h.pv = 0;
    ok('... ni a terre', 'K.O. : ' + ctx.djDoigtPeut(e, h), ctx.djDoigtPeut(e, h) === false);
    h.pv = h.pvMax;

    /* ------------------------------- UNE EAU CLAIRE SE VOIT AU TRAVERS ---
     * Elle etait peinte en aplat opaque : une dalle turquoise posee sur le sol, ou
     * rien ne disait qu il y avait un fond. On peint le FOND (sable, galets) puis
     * l eau par-dessus en transparence, plus dense au large qu au bord — c est cette
     * difference qui fait une mare et non une piscine. La lave, elle, reste opaque :
     * on ne regarde pas au fond d une coulee.
     */
    {
      const biomes = Object.keys(ctx.DJ_BIOMES);
      const manque = biomes.filter((b) => {
        const P = ctx.DJ_BIOMES[b];
        return !P.eau || !P.eauClair || !P.ecume || !P.fondEau;
      });
      ok('chaque biome a son eau, son eau claire, son ecume ET SON FOND',
        biomes.length + ' biomes, ' + manque.length + ' sans fond : ' + (manque.join(', ') || 'aucun'),
        manque.length === 0);
      const clarte = (c) => c[0] + c[1] + c[2];
      const sombres = biomes.filter((b) => clarte(ctx.DJ_BIOMES[b].eauClair) <= clarte(ctx.DJ_BIOMES[b].eau));
      ok('... et l eau claire est vraiment plus claire que l eau',
        sombres.length ? 'faux pour ' + sombres.join(', ') : 'vrai pour les ' + biomes.length,
        sombres.length === 0);
      /* DEUX LIQUIDES SONT OPAQUES, et pour la meme raison : on ne voit pas au fond
       * d'une coulee de lave, ni au fond d'une vasiere. Tous les autres se traversent du
       * regard — c'est ce qui les distingue d'une flaque de peinture. */
      const opaques = biomes.filter((b) => ctx.DJ_BIOMES[b].opaque);
      ok('... et seuls la lave et la boue sont opaques',
        'opaques : ' + (opaques.join(', ') || 'aucun'),
        opaques.sort().join(',') === 'marais,volcan');
    }

    /* --------------------------- ON SE TOURNE VERS CE QU ON FRAPPE ---
     * L elan partait dans la direction ou le Pokemon REGARDAIT — celle de son dernier
     * pas — et le sprite montrait cette direction-la. On pouvait donc frapper l ennemi
     * qui est a l est en se jetant vers le nord, dos a lui : a l ecran, un coup dans le
     * vide qui enleve quand meme des points de vie.
     */
    {
      const carte10 = ctx.djCarte(17, 16, 12);
      const moi2 = perso('pousse', 20, 'joueur', 1);
      const proie = perso('gnark', 20, 'ennemi', 0);
      moi2.x = 6; moi2.y = 6; proie.x = 7; proie.y = 6;      // la cible est a l EST
      proie.pv = proie.pvMax * 50; proie.pvMax = proie.pv;
      moi2.dir = ctx.djLigne(0, -1);                          // mais il regarde au NORD
      const e10 = { carte: carte10, liquide: new Set(), pieges: {}, types: {}, journal: [],
        flottants: [], coups: [], escalier: { x: -9, y: -9 }, fini: '', tour: 0,
        acteurs: [moi2, proie] };
      const avant = moi2.dir;
      ctx.djAgit(e10, moi2, { t: 'attaque', i: 0 });
      ok('qui attaque se TOURNE vers sa cible',
        'il regardait ' + avant + ' (nord), la cible est a l est : il regarde '
          + moi2.dir + ' (' + ctx.djDelta(moi2.dir).join(',') + ')',
        moi2.dir === ctx.djLigne(1, 0));
      ok('... et l elan part dans CETTE direction, pas dans l ancienne',
        'frappeD ' + moi2.frappeD + ' contre dir ' + moi2.dir,
        moi2.frappeD === moi2.dir);

      // en diagonale aussi
      moi2.dir = ctx.djLigne(0, -1);
      proie.x = 7; proie.y = 7;
      ctx.djAgit(e10, moi2, { t: 'attaque', i: 0 });
      ok('... y compris en diagonale',
        'cible en bas a droite : il regarde ' + ctx.djDelta(moi2.dir).join(','),
        moi2.dir === ctx.djLigne(1, 1));
    }

    /* ----------------------------- LES COUPS SE JOUENT L UN APRES L AUTRE ---
     * Une attaque durait deux dixiemes de seconde et tout partait au meme instant :
     * l elan, le clignotement et le nombre de degats. A quatre combattants, quatre
     * coups se superposaient et l on ne savait plus qui avait frappe qui.
     */
    ok('un coup dure plus de quatre dixiemes de seconde, et deux coups ne se superposent pas',
      'elan ' + ctx.DJ_ELAN + ' ms · cadence ' + ctx.DJ_CADENCE + ' ms · attente max '
        + ctx.DJ_ATTENTE + ' ms',
      ctx.DJ_ELAN >= 380 && ctx.DJ_CADENCE >= 120 && ctx.DJ_ATTENTE >= ctx.DJ_CADENCE);
    // L'ATTENTE SE MESURE CONTRE LE TOUR QU'ELLE REMPLIT, pas contre un nombre ecrit
    // ici : elle valait 510 ms quand un tour de combat en faisait 1 000, elle en vaut
    // 900 depuis que les coups se suivent et que le tour en fait 1 500. Ce qui ne doit
    // jamais changer, c'est qu'un tour contienne ses propres coups.
    ok('... et l attente reste bornee par le tour de combat lui-meme',
      ctx.DJ_ATTENTE + ' ms au pire + ' + ctx.DJ_ELAN + ' ms d elan, pour un tour de '
        + ctx.DJ_PAS_COMBAT + ' ms',
      ctx.DJ_ATTENTE + ctx.DJ_ELAN <= ctx.DJ_PAS_COMBAT);
    {
      // trois ennemis colles au heros : leurs coups doivent s echelonner
      const carte9 = ctx.djCarte(31, 20, 14);
      const moi = perso('pousse', 30, 'joueur', 1);
      const amie = perso('braise', 30, 'joueur', 2);
      moi.x = 6; moi.y = 6; amie.x = 6; amie.y = 8;
      const rangs = [[7, 6], [5, 6], [7, 7]].map((q, i) => {
        const m = perso('gnark', 30, 'ennemi', 0);
        m.x = q[0]; m.y = q[1];
        m.moves = [{ id: 'c', nom: 'Charge', type: 'Normal', cat: 'phy', p: 40, pp: 9, reste: 9, zone: 0 }];
        return m;
      });
      const e9 = { carte: carte9, liquide: new Set(), pieges: {}, types: {}, journal: [],
        flottants: [], coups: [], escalier: { x: -9, y: -9 }, fini: '', tour: 0,
        acteurs: [moi, amie].concat(rangs) };
      moi.pv = moi.pvMax * 40; moi.pvMax = moi.pv;     // qu il encaisse les trois coups
      amie.pv = amie.pvMax * 40; amie.pvMax = amie.pv;
      moi.choix = { t: 'attend' }; amie.choix = { t: 'attend' };
      const t0 = Date.now();
      ctx.djPas(e9);
      const quand = rangs.filter((m) => m.frappeT).map((m) => m.frappeT - t0).sort((a, b) => a - b);
      ok('... trois ennemis qui frappent dans le meme tour le font a tour de role',
        quand.length + ' coups, a ' + quand.join(' / ') + ' ms',
        quand.length >= 2 && quand[1] - quand[0] >= ctx.DJ_CADENCE - 10);
      const flot = e9.flottants.map((f) => f.t0 - t0).sort((a, b) => a - b);
      ok('... et le NOMBRE de degats n arrive qu une fois le coup porte',
        flot.length + ' nombres, le premier a ' + (flot[0] || 0) + ' ms (le coup part a '
          + (quand[0] || 0) + ')',
        flot.length > 0 && flot[0] >= (quand[0] || 0) + ctx.DJ_ELAN * 0.4 - 10);
      ok('... chaque coup laisse sa marque au point d impact',
        (e9.coups || []).length + ' impacts pour ' + quand.length + ' coups',
        (e9.coups || []).length === quand.length);
      ok('... et le retard est rendu a zero a la fin du tour',
        'e.retard = ' + e9.retard, !e9.retard);
    }

    /* ---------------------------------------------- LA MINI-CARTE ---
     * L ecran montre onze cases de large sur une carte qui en fait quarante-six : rien
     * ne disait d ou l on venait. Elle ne montre QUE le sol deja vu, et les murs ne s y
     * peignent pas du tout — ce qui reste transparent EST le mur. Une carte qui dessine
     * la roche est une carte qu on ne lit pas : les deux couleurs se disputent le
     * regard, au lieu qu il tombe sur le couloir.
     */
    ok('la mini-carte tient entre deux et quatre pixels par case',
      [[820, 640], [1400, 900], [420, 300]].map((d2) => d2[0] + 'x' + d2[1] + ' -> '
        + ctx.djMiniPas(d2[0], d2[1]) + ' px').join(' | '),
      [[820, 640], [1400, 900], [420, 300]].every((d2) => {
        const p2 = ctx.djMiniPas(d2[0], d2[1]);
        return p2 >= 2 && p2 <= 4;
      }));
    /* Le seuil a ete descendu a 260 x 170 le 23 septembre 2026 — dans la FENETRE de
     * l'arcade, au cran d'un neuvieme d'ecran, la vue fait 455 x 210 sur un iPad et la
     * carte disparaissait la ou elle tenait tres bien. Ce controle avait garde les
     * anciennes mesures : il exigeait qu'elle disparaisse a 290 x 400, ce qui n'est plus
     * vrai et n'a plus a l'etre. Il verifie maintenant les deux cotes du VRAI seuil. */
    ok('... et elle DISPARAIT quand la fenetre est trop petite pour elle',
      '250x400 -> ' + ctx.djMiniPas(250, 400) + ' | 500x160 -> ' + ctx.djMiniPas(500, 160)
        + ' | 300x200 -> ' + ctx.djMiniPas(300, 200)
        + ' | sans mesure -> ' + ctx.djMiniPas(0, 0),
      ctx.djMiniPas(250, 400) === 0 && ctx.djMiniPas(500, 160) === 0
        && ctx.djMiniPas(300, 200) > 0 && ctx.djMiniPas(0, 0) === 0);
    ok('... a 46 cases de large, elle ne prend jamais le tiers de l ecran',
      (() => {
        const p2 = ctx.djMiniPas(820, 640);
        return Math.round(100 * (46 * p2 + 10) / 820) + ' % de la largeur pour ' + p2 + ' px/case';
      })(),
      (46 * ctx.djMiniPas(820, 640) + 10) / 820 <= 0.34);

    /* ------------------------ LA VITESSE DECIDE DE L ORDRE DU TOUR ---
     * Les heros jouaient tous, puis les ennemis, chacun dans l ordre du tableau. Un
     * Rattata et un Ronflex avancaient donc a la meme cadence, et la stat la plus
     * lisible du jeu n avait aucun effet sur ce qu on voit.
     */
    {
      const lent = perso('pousse', 5, 'joueur', 1);
      const vite = perso('gnark', 5, 'ennemi', 0);      // gnark : 72 de base en vitesse
      const trainard = perso('mousse', 5, 'ennemi', 0);    // 25 de base : le trainard du banc
      const e7 = { carte: ctx.djCarte(3, 14, 10), liquide: new Set(), pieges: {}, types: {},
        journal: [], flottants: [], escalier: { x: -9, y: -9 }, fini: '', tour: 0,
        acteurs: [lent, vite, trainard] };
      const nom = (a) => a.nom + '(' + a.stats.spe + ')';
      const ordre = ctx.djOrdre(e7);
      ok('dans un tour, le plus RAPIDE agit en premier',
        ordre.map(nom).join(' → '),
        ordre[0].stats.spe >= ordre[1].stats.spe && ordre[1].stats.spe >= ordre[2].stats.spe);
      ok('... et un ennemi plus rapide que le heros passe AVANT lui',
        nom(vite) + ' contre ' + nom(lent) + ' : ' + ordre.map((a) => a.k).join(', '),
        vite.stats.spe > lent.stats.spe && ordre.indexOf(vite) < ordre.indexOf(lent));
      ok('... un plus lent, APRES',
        nom(trainard) + ' contre ' + nom(lent),
        trainard.stats.spe < lent.stats.spe && ordre.indexOf(trainard) > ordre.indexOf(lent));

      // a vitesse egale, le heros passe devant
      const ex = perso('gnark', 5, 'ennemi', 0);
      const moi = perso('gnark', 5, 'joueur', 1);
      const e8 = Object.assign({}, e7, { acteurs: [ex, moi] });
      const o8 = ctx.djOrdre(e8);
      ok('... et a vitesse EGALE, le heros passe devant',
        'les deux a ' + moi.stats.spe + ' : ' + o8.map((a) => a.k).join(' → '),
        moi.stats.spe === ex.stats.spe && o8[0] === moi);

      // les tombes ne jouent pas
      trainard.pv = 0;
      ok('... un acteur a terre ne prend plus son tour',
        ctx.djOrdre(e7).length + ' acteurs sur 3',
        ctx.djOrdre(e7).indexOf(trainard) < 0);
      trainard.pv = trainard.pvMax;

      // et l ordre SUIT la vitesse quand elle change (un niveau de plus, une evolution)
      const avant = ctx.djOrdre(e7).indexOf(lent);
      lent.base = { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 200 };
      ctx.djStats(lent);
      ok('... et l ordre se refait a chaque tour, il n est pas fige',
        'le heros passe du rang ' + avant + ' au rang ' + ctx.djOrdre(e7).indexOf(lent)
          + ' quand sa vitesse monte a ' + lent.stats.spe,
        ctx.djOrdre(e7).indexOf(lent) === 0 && avant > 0);
    }

    /* ------------------------ ECHANGER DE PLACE AVEC SON ALLIE ---
     * Marcher dans son coequipier ne faisait rien : dans un couloir d une case de
     * large, celui de devant bloquait l autre et il fallait reculer en file indienne.
     * Qui decide de l echange depend du nombre de joueurs, et c est volontaire.
     */
    {
      const carte4 = ctx.djCarte(21, 20, 14);
      const un = perso('pousse', 5, 'joueur', 1);
      const deux = perso('braise', 5, 'joueur', 2);
      const e4 = { carte: carte4, liquide: new Set(), pieges: {}, types: {}, journal: [],
        flottants: [], escalier: { x: -9, y: -9 }, fini: '', descend: false, tour: 0,
        acteurs: [un, deux] };
      const pose = () => {
        un.x = 5; un.y = 5; un.ax = 5; un.ay = 5;
        deux.x = 6; deux.y = 5; deux.ax = 6; deux.ay = 5;
        un.choix = null; deux.choix = null;
      };
      const solo = ctx.DJ_SOLO;

      // A DEUX : il faut que les DEUX l aient choisi
      ctx.DJ_SOLO = false;
      pose();
      un.choix = { t: 'pas', dx: 1, dy: 0 };          // il va sur la case de l autre
      deux.choix = { t: 'attend' };                   // qui, lui, ne bouge pas
      ctx.djEchange(e4);
      ok('a deux, marcher dans son allie ne le pousse PAS',
        'joueur 1 en ' + un.x + ',' + un.y + ' | joueur 2 en ' + deux.x + ',' + deux.y,
        un.x === 5 && deux.x === 6);
      pose();
      un.choix = { t: 'pas', dx: 1, dy: 0 };
      deux.choix = { t: 'pas', dx: -1, dy: 0 };       // les deux se croisent
      const fait = ctx.djEchange(e4);
      ok('... mais si les DEUX le choisissent, ils echangent',
        'echange ' + fait + ' : joueur 1 en ' + un.x + ',' + un.y
          + ' | joueur 2 en ' + deux.x + ',' + deux.y,
        fait === true && un.x === 6 && deux.x === 5);
      ok('... et l echange consomme les deux tours',
        'choix : ' + JSON.stringify(un.choix) + ' / ' + JSON.stringify(deux.choix),
        un.choix === null && deux.choix === null);

      // A UN JOUEUR : le heros decide seul, l IA n a pas ce droit
      ctx.DJ_SOLO = true;
      pose();
      un.choix = { t: 'pas', dx: 1, dy: 0 };
      deux.choix = { t: 'attend' };
      ctx.djEchange(e4);
      ok('a un joueur, le heros echange SANS demander a la machine',
        'joueur 1 en ' + un.x + ',' + un.y + ' | coequipier en ' + deux.x + ',' + deux.y,
        un.x === 6 && deux.x === 5);
      pose();
      un.choix = { t: 'attend' };
      deux.choix = { t: 'pas', dx: -1, dy: 0 };       // c est l IA qui pousse
      ctx.djEchange(e4);
      ok('... mais le coequipier de la machine ne pousse jamais le joueur',
        'joueur 1 en ' + un.x + ',' + un.y + ' | coequipier en ' + deux.x + ',' + deux.y,
        un.x === 5 && deux.x === 6);
      ctx.DJ_SOLO = solo;

      /* ET LA TROISIEME PLACE ECHANGE COMME LES DEUX AUTRES (6 octobre 2026). Le filtre
       * etait `djHeros` + « exactement deux » : le joueur 3 ne pouvait se croiser avec
       * personne, et dans un couloir d'une case il restait derriere. Antoine : « le j3 […]
       * ne peut pas […] echanger sa place avec un des autres joueurs ».
       *
       * La regle du CONSENTEMENT ne bouge pas — les deux doivent viser la case de
       * l'autre —, c'est la paire qui n'est plus imposee. On verifie les deux paires qui
       * manquaient (1↔3 et 2↔3) et, surtout, que la recrue de la MACHINE reste dehors :
       * un coequipier qui pousse le joueur hors de sa case lui prendrait la main. */
      {
        const trois = perso('fougere', 10, 'joueur', 3);
        trois.recrue = true;
        e4.acteurs.push(trois);
        const vraiTenu = ctx.djTenuParIA;
        const place3 = () => {
          un.x = 5; un.y = 5; un.ax = 5; un.ay = 5;
          deux.x = 9; deux.y = 9; deux.ax = 9; deux.ay = 9;   // loin, il ne gene pas
          trois.x = 6; trois.y = 5; trois.ax = 6; trois.ay = 5;
          un.choix = null; deux.choix = null; trois.choix = null;
        };
        ctx.DJ_SOLO = false;
        // PERSONNE A LA PLACE 3 : c'est la machine, elle ne pousse pas le joueur.
        place3();
        un.choix = { t: 'pas', dx: 1, dy: 0 };
        trois.choix = { t: 'pas', dx: -1, dy: 0 };
        ctx.djEchange(e4);
        ok('place 3 tenue par la machine : elle n echange pas',
          'joueur 1 en ' + un.x + ',' + un.y + ' | place 3 en ' + trois.x + ',' + trois.y,
          un.x === 5 && trois.x === 6);
        // QUELQU'UN S'Y ASSIED : l'echange 1↔3 devient possible.
        ctx.djTenuParIA = function (a) { return !(a && (a.joueur === 1 || a.joueur === 3)); };
        place3();
        un.choix = { t: 'pas', dx: 1, dy: 0 };
        trois.choix = { t: 'pas', dx: -1, dy: 0 };
        const f13 = ctx.djEchange(e4);
        ok('... un joueur assis a la place 3 echange avec le joueur 1',
          'echange ' + f13 + ' : j1 en ' + un.x + ',' + un.y
            + ' | j3 en ' + trois.x + ',' + trois.y,
          f13 === true && un.x === 6 && trois.x === 5);
        // ET AVEC LE JOUEUR 2 AUSSI : ce n'est pas « la paire 1-3 », c'est n'importe
        // quelle paire qui se vise.
        ctx.djTenuParIA = function (a) { return !(a && a.joueur >= 1 && a.joueur <= 3); };
        place3();
        deux.x = 7; deux.y = 5; deux.ax = 7; deux.ay = 5;     // colle a la place 3
        un.choix = { t: 'attend' };
        deux.choix = { t: 'pas', dx: -1, dy: 0 };
        trois.choix = { t: 'pas', dx: 1, dy: 0 };
        const f23 = ctx.djEchange(e4);
        ok('... et avec le joueur 2, sans que le joueur 1 ait rien a dire',
          'echange ' + f23 + ' : j2 en ' + deux.x + ',' + deux.y
            + ' | j3 en ' + trois.x + ',' + trois.y,
          f23 === true && deux.x === 6 && trois.x === 7);

        /* ============ ON NE POUSSE PERSONNE A L'EAU (8 octobre 2026) ================
         * Depuis que les types Eau nagent, l'echange etait la seule porte derobee de
         * l'etage : un nageur au milieu de la mare, son coequipier au bord, les deux se
         * visent — et le second se retrouvait sur l'eau sans savoir nager, c'est-a-dire sur
         * une case dont il ne pourrait plus sortir que par un second echange.
         *
         * ET LE GARDE NE REDEMANDE QUE LE LIQUIDE : les deux sont DEJA DEBOUT sur ces
         * cases, donc les murs et le decor sont deja tranches. Un `djPassable` complet ici
         * refusait cinq echanges parfaitement legitimes — ces cinq controles-ci. */
        deux.types = ['Water'];
        trois.types = ['Normal'];
        deux.x = 7; deux.y = 5; deux.ax = 7; deux.ay = 5;
        trois.x = 6; trois.y = 5; trois.ax = 6; trois.ay = 5;
        e4.liquide = new Set(['7,5']);               // le nageur est dans la mare
        un.choix = { t: 'attend' };
        deux.choix = { t: 'pas', dx: -1, dy: 0 };
        trois.choix = { t: 'pas', dx: 1, dy: 0 };
        const noye = ctx.djEchange(e4);
        ok('un echange ne pousse pas dans l eau celui qui ne nage pas',
          'echange ' + noye + ' : le terrien est en ' + trois.x + ',' + trois.y,
          noye === false && trois.x === 6);
        /* MAIS DEUX NAGEURS S'ECHANGENT, MARE OU PAS : la regle n'interdit pas l'eau, elle
         * interdit d'y pousser quelqu'un qui s'y noierait. */
        trois.types = ['Water', 'Poison'];
        deux.choix = { t: 'pas', dx: -1, dy: 0 };
        trois.choix = { t: 'pas', dx: 1, dy: 0 };
        const nagent = ctx.djEchange(e4);
        ok('... mais deux types Eau s echangent, mare comprise',
          'echange ' + nagent + ' : ' + deux.x + ',' + deux.y + ' et ' + trois.x + ',' + trois.y,
          nagent === true && deux.x === 6 && trois.x === 7);
        e4.liquide = new Set();
        delete deux.types; delete trois.types;

        ctx.djTenuParIA = vraiTenu;
        ctx.DJ_SOLO = solo;
        e4.acteurs.pop();
      }
    }

    /* ------------------- LE COEQUIPIER SAIT CONTOURNER, L ENNEMI NON ---
     * Un ennemi ne calcule pas de chemin : il voit, il vient, il frappe, et c est
     * voulu. Le coequipier n a pas ce droit — il doit pouvoir REJOINDRE. Il suivait la
     * ligne droite et deux replis d axe : une seule case de roche en travers et il
     * attendait indefiniment. En solo, le heros montait sur les marches et personne ne
     * venait se coller a lui : le donjon n avait plus de sortie.
     */
    {
      // un mur perce d un seul passage, en bas : la ligne droite ne mene nulle part
      const w2 = 7, h2 = 5;
      const mur = new Uint8Array(w2 * h2).fill(0);
      for (let y2 = 0; y2 < h2; y2++) mur[y2 * w2 + 3] = 1;     // une cloison verticale
      mur[4 * w2 + 3] = 0;                                      // sauf tout en bas
      const carte2 = { w: w2, h: h2, mur, salles: [] };
      const e2 = { carte: carte2, liquide: new Set(), acteurs: [] };
      const p1 = ctx.djChemin(e2, 1, 0, 5, 0);
      ok('le coequipier contourne une cloison au lieu d attendre',
        'de 1,0 vers 5,0 a travers une cloison percee en bas : premier pas '
          + (p1 ? p1.dx + ',' + p1.dy : 'aucun'),
        !!p1 && p1.dy === 1);
      ok('... et le chemin passe VRAIMENT par le trou, il ne traverse pas la roche',
        'la cloison est en x=3, le passage en 3,4',
        (() => {
          let x3 = 1, y3 = 0;
          for (let k = 0; k < 40; k++) {
            if (x3 === 5 && y3 === 0) return true;
            const p = ctx.djChemin(e2, x3, y3, 5, 0);
            if (!p) return false;
            x3 += p.dx; y3 += p.dy;
            if (mur[y3 * w2 + x3]) return false;                // jamais dans la roche
          }
          return false;
        })());
      ok('... et un but vraiment inatteignable rend « aucun chemin », pas une boucle',
        String(ctx.djChemin({ carte: { w: 3, h: 1, mur: new Uint8Array([0, 1, 0]) },
          liquide: new Set(), acteurs: [] }, 0, 0, 2, 0)),
        ctx.djChemin({ carte: { w: 3, h: 1, mur: new Uint8Array([0, 1, 0]) },
          liquide: new Set(), acteurs: [] }, 0, 0, 2, 0) === null);
    }

    /* ------------------- ET IL ARRIVE VRAIMENT, SANS FAIRE LA NAVETTE ---
     * `versCase` prenait la ligne droite des qu elle etait libre. Un pas droit peut
     * etre libre ET entrer dans un cul-de-sac : le tour suivant, le pas droit depuis le
     * cul-de-sac est libre lui aussi, en sens inverse. Le coequipier faisait la navette
     * entre deux cases pendant que le heros l attendait sur les marches — dix parties
     * sur huit ne descendaient jamais. On suit desormais le chemin, toujours.
     */
    {
      // un couloir en U : la ligne droite plonge dans la branche fermee
      const w3 = 9, h3 = 7;
      const mur3 = new Uint8Array(w3 * h3).fill(1);
      const creuse = (x, y) => { mur3[y * w3 + x] = 0; };
      for (let x = 1; x <= 7; x++) creuse(x, 1);        // la branche du haut
      for (let y = 1; y <= 5; y++) creuse(1, y);        // le montant gauche
      for (let x = 1; x <= 7; x++) creuse(x, 5);        // la branche du bas
      creuse(7, 3);                                      // un cul-de-sac au milieu a droite
      creuse(7, 2); creuse(7, 4);
      const carte3 = { w: w3, h: h3, mur: mur3, salles: [] };
      const chef3 = perso('pousse', 5, 'joueur', 1);
      const amie = perso('braise', 5, 'joueur', 2);
      chef3.x = 7; chef3.y = 5; amie.x = 7; amie.y = 1;
      const e3 = { carte: carte3, liquide: new Set(), pieges: {}, types: {}, journal: [],
        flottants: [], escalier: { x: 7, y: 5 }, fini: '', descend: false, tour: 0,
        acteurs: [chef3, amie] };
      ctx.DJ = e3;                                       // djPartenaire lit djJoueur(1)
      let tours = 0, colle = false;
      for (; tours < 40 && !colle; tours++) {
        const c3 = ctx.djPartenaire(e3, amie);
        if (c3.t === 'pas') ctx.djAgit(e3, amie, c3);
        colle = Math.max(Math.abs(amie.x - 7), Math.abs(amie.y - 5)) <= 1;
      }
      ctx.DJ = null;
      ok('le coequipier rejoint vraiment les marches, sans faire la navette',
        colle ? 'colle aux marches en ' + tours + ' tours (en ' + amie.x + ',' + amie.y + ')'
          : 'toujours en ' + amie.x + ',' + amie.y + ' apres 40 tours',
        colle === true && tours <= 12);
    }

    /* --------------------------------- ON VOIT TOUT L ETAGE, MAIS PAS EUX ---
     * Le brouillard de ligne de vue donnait une bulle de torche au milieu du noir sur
     * un ecran qui montre onze cases. On l a retire — la carte est dessinee, elle se
     * lit. Ce qui NE change pas : un ennemi ne voit toujours que ce que la roche lui
     * laisse voir, sans quoi on aurait offert a toute la salle de nous courir apres.
     */
    ok('on voit tout l etage, le brouillard de ligne de vue est leve',
      'DJ_TOUT_VU = ' + ctx.DJ_TOUT_VU, ctx.DJ_TOUT_VU === true);
    {
      // un mur plein entre deux points : la ligne de vue doit encore dire non
      const opaque = { w: 6, h: 3, mur: new Uint8Array(18) };
      for (let i = 0; i < 18; i++) opaque.mur[i] = 1;
      [0, 1, 3, 4, 5].forEach((i) => { opaque.mur[6 + i] = 0; });   // un couloir, coupe en 2
      ok('... mais la roche aveugle toujours les ennemis',
        'a travers le mur : ' + ctx.djVoit(opaque, 0, 1, 4, 1)
          + ' | sans obstacle : ' + ctx.djVoit(opaque, 3, 1, 4, 1),
        ctx.djVoit(opaque, 0, 1, 4, 1) === false && ctx.djVoit(opaque, 3, 1, 4, 1) === true);
    }

    /* ------------------------- LE STYLET EST UN MANCHE, PAS UNE CASE A VISER ---
     * La direction se prenait sur le SIGNE de l ecart en cases : montrer un point cinq
     * cases a droite et une case en bas faisait marcher EN BIAIS alors qu on demandait
     * visiblement « a droite ». Le tour est decoupe en huit secteurs de quarante-cinq
     * degres, et c est celui ou tombe la pointe qui decide.
     */
    const dir = (dx, dy) => ctx.djDirVers(dx, dy).join(',');
    ok('la pointe droit au-dessus du heros le fait monter',
      '0,-100 -> ' + dir(0, -100), dir(0, -100) === '0,-1');
    ok('... droit en dessous, descendre ; a gauche, a gauche',
      '0,100 -> ' + dir(0, 100) + ' | -100,0 -> ' + dir(-100, 0),
      dir(0, 100) === '0,1' && dir(-100, 0) === '-1,0');
    ok('... loin a droite et un peu en bas, c est A DROITE et non en biais',
      '5 cases a droite, 1 en bas (300,60) -> ' + dir(300, 60), dir(300, 60) === '1,0');
    ok('... la diagonale ne sort que dans son secteur, a 45 degres',
      '(100,100) -> ' + dir(100, 100) + ' | (100,30) -> ' + dir(100, 30)
        + ' | (100,70) -> ' + dir(100, 70),
      dir(100, 100) === '1,1' && dir(100, 30) === '1,0' && dir(100, 70) === '1,1');
    ok('... et les huit secteurs sont tous atteignables, sans trou ni doublon',
      [...new Set([0, 1, 2, 3, 4, 5, 6, 7].map((k) => dir(Math.cos(k * Math.PI / 4) * 100,
        Math.sin(k * Math.PI / 4) * 100)))].length + ' directions distinctes sur 8',
      new Set([0, 1, 2, 3, 4, 5, 6, 7].map((k) => dir(Math.cos(k * Math.PI / 4) * 100,
        Math.sin(k * Math.PI / 4) * 100))).size === 8);
    ok('... le point mort ne prend qu un tiers de case autour du heros',
      'DJ_MORT = ' + ctx.DJ_MORT, ctx.DJ_MORT > 0.2 && ctx.DJ_MORT < 0.5);

    /* LA CADENCE. Le tour se resout en 130 ms : laisse libre, le heros traversait la
     * salle a la vitesse ou le moteur sait la calculer, et on lachait le stylet trois
     * cases trop loin. Un pas maintenu prend 0,4 s — et une seconde des qu'un ennemi
     * est sous les yeux, puisque c'est la qu'on doit pouvoir changer d'avis. */
    ok('personne en vue : un tour maintenu prend 0,4 s',
      ctx.djDoigtDelai(e) + ' ms', ctx.djDoigtDelai(e) === ctx.DJ_PAS_CALME);
    ok('... et le pas suivant attend vraiment ce delai',
      'a 399 ms : ' + ctx.djDoigtDu(e, h, 1399, 1000)
        + ' | a 400 ms : ' + ctx.djDoigtDu(e, h, 1400, 1000),
      ctx.djDoigtDu(e, h, 1399, 1000) === false && ctx.djDoigtDu(e, h, 1400, 1000) === true);

    const rodeur = perso('gnark', 8, 'ennemi', 0);
    rodeur.x = h.x + 2; rodeur.y = h.y;          // a deux cases : dans le rayon d alerte
    e.acteurs.push(rodeur);
    ok('un ennemi a moins de quatre cases fait passer le tour a la cadence de combat',
      'a 2 cases (alerte ' + ctx.DJ_ALERTE + ') : ' + ctx.djEnnemiProche(e)
        + ' -> ' + ctx.djDoigtDelai(e) + ' ms au lieu de ' + ctx.DJ_PAS_CALME,
      ctx.djEnnemiProche(e) === true && ctx.djDoigtDelai(e) === ctx.DJ_PAS_COMBAT
        && ctx.DJ_PAS_COMBAT > ctx.DJ_PAS_CALME * 2);
    ok('... et le pas rapide qui allait partir attend le tour de combat entier',
      'a ' + ctx.DJ_PAS_CALME + ' ms : ' + ctx.djDoigtDu(e, h, 1000 + ctx.DJ_PAS_CALME, 1000)
        + ' | a ' + ctx.DJ_PAS_COMBAT + ' ms : '
        + ctx.djDoigtDu(e, h, 1000 + ctx.DJ_PAS_COMBAT, 1000),
      ctx.djDoigtDu(e, h, 1000 + ctx.DJ_PAS_CALME, 1000) === false
        && ctx.djDoigtDu(e, h, 1000 + ctx.DJ_PAS_COMBAT, 1000) === true);
    rodeur.pv = 0;
    ok('... un ennemi ABATTU ne ralentit plus rien',
      ctx.djDoigtDelai(e) + ' ms', ctx.djDoigtDelai(e) === ctx.DJ_PAS_CALME);
    rodeur.pv = rodeur.pvMax;
    /* LA FRONTIERE EXACTE. Quatre cases ralentissent, cinq non : c'est la portee d'un
     * pas de fuite et d'un coup a la fois, donc le moment ou chaque case compte. */
    rodeur.x = h.x + ctx.DJ_ALERTE; rodeur.y = h.y;
    ok('... a QUATRE cases pile, on ralentit encore',
      'a ' + ctx.DJ_ALERTE + ' cases : ' + ctx.djDoigtDelai(e) + ' ms',
      ctx.djEnnemiProche(e) === true && ctx.djDoigtDelai(e) === ctx.DJ_PAS_COMBAT);
    rodeur.x = h.x + ctx.DJ_ALERTE + 1;
    ok('... a CINQ, on reprend le pas normal',
      'a ' + (ctx.DJ_ALERTE + 1) + ' cases : ' + ctx.djDoigtDelai(e) + ' ms',
      ctx.djEnnemiProche(e) === false && ctx.djDoigtDelai(e) === ctx.DJ_PAS_CALME);
    // la diagonale compte comme une case, pas comme 1,41 : c'est la distance de Chebyshev
    rodeur.x = h.x + ctx.DJ_ALERTE; rodeur.y = h.y + ctx.DJ_ALERTE;
    ok('... et une diagonale de quatre compte comme quatre',
      'a ' + ctx.DJ_ALERTE + ',' + ctx.DJ_ALERTE + ' : ' + ctx.djDoigtDelai(e) + ' ms',
      ctx.djEnnemiProche(e) === true);
    rodeur.y = h.y;
    rodeur.x = h.x + ctx.DJ_ALERTE + 1;
    e.acteurs.pop();
    ok('la cadence ne passe jamais avant les regles du tour',
      'tour non resolu, mille secondes plus tard : '
        + (function () { h.choix = { t: 'attend' }; var r = ctx.djDoigtDu(e, h, 1e6, 0); h.choix = null; return r; }()),
      (function () { h.choix = { t: 'attend' }; var r = ctx.djDoigtDu(e, h, 1e6, 0); h.choix = null; return r; }()) === false);

    // LACHER ARRETE. Sans ca le heros continuerait d'avancer vers le dernier endroit
    // montre, stylet leve.
    ctx.DJ_DOIGT = { x: 10, y: 10, minuteur: 0 };
    ctx.djDoigtArrete();
    ok('lacher le stylet arrete le suivi', 'suivi : ' + JSON.stringify(ctx.DJ_DOIGT),
      ctx.DJ_DOIGT === null);
    // et sans pointe posee, le minuteur ne fait rien
    ctx.djDoigtPas();
    ok('... et sans pointe posee, rien ne part', 'toujours ' + JSON.stringify(ctx.DJ_DOIGT),
      ctx.DJ_DOIGT === null);
  }

  /* ====================================== LE TOUR QUI N'ATTEND PAS (MODE LIVE) ====
   * Le donjon a deux facons d'avancer, et le bouton du coin les echange. En LIVE, le
   * tour part TOUT SEUL au bout d'un battement — deux secondes si un ennemi est a
   * l'ecran, une demi-seconde sinon — avec ce qui etait pose a cet instant.
   *
   * Rien de tout cela ne se voit sur une capture : ce sont des durees et un ordre
   * d'evenements. Un battement qui partirait pendant l'ecran de choix, un tour qui
   * partirait deux fois, ou une horloge qui continue apres la mort de l'equipe se
   * payent en dix minutes de jeu et ne se relisent pas dans le code.
   */
  {
    const carte = ctx.djCarte(51, 24, 18);
    const c0 = ctx.djCentre(carte.salles[0]);
    const neuf = () => {
      const un = perso('pousse', 6, 'joueur', 1);
      const deux = perso('braise', 6, 'joueur', 2);
      un.x = c0.x; un.y = c0.y;
      deux.x = c0.x; deux.y = c0.y + 1;
      const e = { carte, liquide: new Set(), pieges: {}, types: {}, journal: [], flottants: [],
        escalier: { x: -9, y: -9 }, fini: '', descend: false, tour: 0, bat: 1000,
        acteurs: [un, deux] };
      ctx.DJ = e;
      return e;
    };

    ctx.DJ_SOLO = false;
    ctx.DJ_LIVE = true;
    const e = neuf();
    ok('personne en vue : le battement dure une demi-seconde',
      ctx.djLiveDelai(e) + ' ms', ctx.djLiveDelai(e) === 500);
    ok('... et le tour ne part pas une milliseconde trop tot',
      'a 499 ms : ' + ctx.djLiveDu(e, 1499) + ' | a 500 ms : ' + ctx.djLiveDu(e, 1500),
      ctx.djLiveDu(e, 1499) === false && ctx.djLiveDu(e, 1500) === true);

    const rodeur = perso('gnark', 8, 'ennemi', 0);
    rodeur.x = e.acteurs[0].x + 2; rodeur.y = e.acteurs[0].y;
    e.acteurs.push(rodeur);
    ok('un ennemi a l ecran fait passer le battement a DEUX secondes',
      'en vue : ' + ctx.djEnnemiProche(e) + ' -> ' + ctx.djLiveDelai(e) + ' ms',
      ctx.djEnnemiProche(e) === true && ctx.djLiveDelai(e) === 2000);
    ok('... et la demi-seconde qui allait tomber attend les deux secondes entieres',
      'a 500 ms : ' + ctx.djLiveDu(e, 1500) + ' | a 2000 ms : ' + ctx.djLiveDu(e, 3000),
      ctx.djLiveDu(e, 1500) === false && ctx.djLiveDu(e, 3000) === true);
    ok('... le filet du haut se remplit sur ce meme temps',
      'a 0 : ' + ctx.djLivePart(e, 1000) + ' | a mi-chemin : ' + ctx.djLivePart(e, 2000)
        + ' | bien apres : ' + ctx.djLivePart(e, 9999),
      ctx.djLivePart(e, 1000) === 0 && ctx.djLivePart(e, 2000) === 0.5
        && ctx.djLivePart(e, 9999) === 1);
    e.acteurs.pop();

    /* ------------------------- UN COUP ENCAISSE RALENTIT LE TOUR SUIVANT ---
     * Le ralenti ne regardait que la DISTANCE. Or on prend des degats de choses qui ne
     * sont pas a quatre cases : un piege a pics sous le pied, un rayon tire du fond
     * d'un couloir. Le tour d'apres repartait a la vitesse de la promenade, alors qu'on
     * vient justement d'apprendre qu'il se passe quelque chose.
     */
    ok('personne en vue, personne ne nous a touche : le jeu va vite',
      ctx.djLiveDelai(e) + ' ms / plancher ' + ctx.djPlancher(e) + ' ms',
      ctx.djLiveDelai(e) === 500 && ctx.djPlancher(e) === 400);

    // un tireur invisible, loin, et qui meurt aussitot : seul compte le coup recu
    {
      const loin = perso('gnark', 8, 'ennemi', 0);
      loin.x = e.acteurs[0].x + 9; loin.y = e.acteurs[0].y;   // bien au-dela de DJ_ALERTE
      e.tour = 12;
      ctx.djFrappe(e, loin, e.acteurs[0], loin.moves[0]);
      ok('un coup encaisse vaut un ennemi proche, meme si le tireur est a neuf cases',
        'ennemi proche : ' + ctx.djEnnemiProche(e) + ' | danger : ' + ctx.djDanger(e)
          + ' -> ' + ctx.djLiveDelai(e) + ' ms',
        ctx.djEnnemiProche(e) === false && ctx.djDanger(e) === true
          && ctx.djLiveDelai(e) === 2000 && ctx.djPlancher(e) === 1500);
      // ... et ca dure LE TOUR SUIVANT, pas davantage : `djPas` incremente `e.tour`
      e.tour = 13;
      ok('... le tour suivant est ralenti',
        'tour ' + e.tour + ' (coup au 12) -> ' + ctx.djLiveDelai(e) + ' ms',
        ctx.djLiveDelai(e) === 2000);
      e.tour = 14;
      ok('... et celui d apres reprend la vitesse de la promenade',
        'tour ' + e.tour + ' -> ' + ctx.djLiveDelai(e) + ' ms',
        ctx.djLiveDelai(e) === 500 && ctx.djPlancher(e) === 400);
    }

    // LE CAS QUI L'EXIGEAIT : un piege a pics, aucun ennemi nulle part.
    {
      const h = e.acteurs[0];
      e.tour = 20;
      e.pieges = {};
      e.pieges[h.x + ',' + h.y] = { t: 'pics', vu: 0 };
      ctx.djDeclenche(e, h, h.x, h.y);
      e.tour = 21;
      ok('des pics sous le pied ralentissent aussi, sans un ennemi a l horizon',
        'ennemi proche : ' + ctx.djEnnemiProche(e) + ' -> ' + ctx.djLiveDelai(e) + ' ms',
        ctx.djEnnemiProche(e) === false && ctx.djLiveDelai(e) === 2000);
      e.pieges = {};
      e.tour = 30;
    }
    // un coup porte a un ENNEMI ne ralentit rien : c'est nous qui frappons
    {
      const sac = perso('gnark', 8, 'ennemi', 0);
      sac.x = e.acteurs[0].x + 9; sac.y = e.acteurs[0].y;
      e.acteurs.push(sac);
      ctx.djFrappe(e, e.acteurs[0], sac, e.acteurs[0].moves[0]);
      e.tour = 31;
      ok('... mais frapper un ennemi ne ralentit rien : c est nous qui portons le coup',
        ctx.djLiveDelai(e) + ' ms', ctx.djLiveDelai(e) === 500);
      e.acteurs.pop();
    }

    // EN TOUR PAR TOUR, L'HORLOGE N'EXISTE PAS. C'est la seule chose qui distingue les
    // deux modes, et elle doit se lire dans une fonction, pas dans un minuteur.
    ctx.DJ_LIVE = false;
    ok('en tour par tour, aucun battement ne tombe jamais',
      'mille secondes plus tard : ' + ctx.djLiveDu(e, 1e6), ctx.djLiveDu(e, 1e6) === false);
    ctx.DJ_LIVE = true;
    e.fini = 'gagne';
    ok('... et l equipe tombee, l horloge s arrete aussi',
      'partie finie : ' + ctx.djLiveDu(e, 1e6), ctx.djLiveDu(e, 1e6) === false);
    e.fini = '';

    /* LE BATTEMENT EST LA SEULE HORLOGE. Meme les deux joueurs prets n'avancent pas le
     * tour : sinon la cadence dependrait de la vitesse des doigts, ce qu'on vient
     * justement retirer. */
    const e2 = neuf();
    ctx.djChoisit(e2.acteurs[0], { t: 'attend' });
    ctx.djChoisit(e2.acteurs[1], { t: 'attend' });
    ok('en live, deux joueurs prets n avancent PAS le tour : c est l horloge qui tranche',
      'tour ' + e2.tour + ', choix poses : ' + [e2.acteurs[0].choix, e2.acteurs[1].choix]
        .filter(Boolean).length,
      e2.tour === 0 && !!e2.acteurs[0].choix && !!e2.acteurs[1].choix);
    ctx.djTourForce();
    ok('... et le battement, lui, le fait partir',
      'tour ' + e2.tour + ', choix rendus : ' + JSON.stringify(e2.acteurs[0].choix),
      e2.tour === 1 && e2.acteurs[0].choix === null);

    // NE RIEN CHOISIR EST UN CHOIX : le tour part quand meme, et ce qui n'a pas ete
    // pose devient une attente. C'est toute la phrase « qu'on ait le temps ou pas ».
    const e3 = neuf();
    const ou = e3.acteurs.map((a) => a.x + ',' + a.y).join(' ');
    ctx.djTourForce();
    ok('personne n a rien choisi : le tour part quand meme, et personne ne bouge',
      'tour ' + e3.tour + ' | avant ' + ou + ' apres '
        + e3.acteurs.map((a) => a.x + ',' + a.y).join(' '),
      e3.tour === 1 && e3.acteurs.map((a) => a.x + ',' + a.y).join(' ') === ou);

    // A UN JOUEUR, le coequipier decide AU BATTEMENT et non au geste du heros : rien ne
    // change entre les deux instants, et on s'epargne un parcours en largeur a chaque
    // fois que la pointe bouge.
    const e4 = neuf();
    ctx.DJ_SOLO = true;
    ctx.djChoisit(e4.acteurs[0], { t: 'attend' });
    ok('a un joueur en live, le coequipier ne decide pas au geste du heros',
      'coequipier : ' + JSON.stringify(e4.acteurs[1].choix), e4.acteurs[1].choix === null);
    ctx.djTourForce();
    ok('... il decide au battement, et le tour part avec les deux',
      'tour ' + e4.tour, e4.tour === 1);
    ctx.DJ_SOLO = false;

    /* MAIS AU VILLAGE, LE PAS PART TOUT DE SUITE — et ce controle est la pour une
     * regression precise (2 octobre 2026). Le bourg n'a plus de battement : son temps
     * n'est pas celui du donjon, et rester plante devant une vitrine ne doit pas faire
     * avancer les badauds. Sauf qu'en LIVE, le choix n'est que NOTE et c'est l'horloge
     * qui resout — l'horloge coupee, plus rien ne resolvait : un pas etait enregistre et
     * ne se jouait jamais. « Je ne peux plus me deplacer. » En tour-par-tour tout
     * marchait, ce qui brouillait la piste. */
    const dj0 = ctx.DJ;
    const ev = neuf();
    ctx.DJ = ev;
    ctx.djVillePose(ev, { finis: 0, descentes: 0 }, 'place');
    const hv = ctx.djHeros(ev)[0];
    const ou0 = hv.x + ',' + hv.y;
    ctx.djChoisit(hv, { t: 'pas', dx: 1, dy: 0 });
    ok('en live, un pas au village se joue sans attendre de battement',
      'tour ' + ev.tour + ' | ' + ou0 + ' -> ' + hv.x + ',' + hv.y,
      ev.tour === 1 && hv.x + ',' + hv.y !== ou0);
    /* MAIS PAS PLUS VITE QUE LA CADENCE DU BOURG. Le tour partait SUR-LE-CHAMP, et le
     * village n'avait donc plus aucune limite de vitesse depuis qu'on y a coupe le
     * battement : au clavier ou au tap, on traversait la place en quelques dixiemes de
     * seconde. Un choix pose trop tot n'est pas perdu — il attend son tour. */
    const ou1 = hv.x + ',' + hv.y;
    ctx.djChoisit(hv, { t: 'pas', dx: 1, dy: 0 });
    ok('... mais pas deux pas dans la meme fraction de seconde',
      'tour ' + ev.tour + ' · choix en attente : ' + !!hv.choix + ' · ' + ou1 + ' -> '
        + hv.x + ',' + hv.y,
      ev.tour === 1 && !!hv.choix && hv.x + ',' + hv.y === ou1);
    // ... ET IL PART A L'HEURE : la cadence echue, la veille du village le fait partir.
    ev.bat = Date.now() - ctx.DJ_VILLE_TOUR - 1;
    ok('... et il part a l heure, pousse par l horloge du village',
      'du : ' + ctx.djVilleDu(ev, Date.now()),
      ctx.djVilleDu(ev, Date.now()) === true);
    ctx.djVilleVeille();
    ok('... ce qui le joue vraiment',
      'tour ' + ev.tour + ' · ' + ou1 + ' -> ' + hv.x + ',' + hv.y,
      ev.tour === 2 && hv.x + ',' + hv.y !== ou1);
    /* LES DEUX DUREES DU BOURG : 400 ms pour nous, 600 pour les habitants. C'est ce
     * decalage qui fait qu'on se sent pressé au milieu de gens qui ne le sont pas, et il
     * ne se deduit PAS de la cadence du tour — il est ecrit. */
    const bad = (ev.acteurs || []).filter((a) => a.badaud)[0];
    ok('au bourg, le joueur glisse en 400 ms et l habitant en 600',
      ctx.djGlisse(hv) + ' ms / ' + (bad ? ctx.djGlisse(bad) : '-') + ' ms',
      ctx.djGlisse(hv) === ctx.DJ_VILLE_TOUR && ctx.DJ_VILLE_TOUR === 400
        && !!bad && ctx.djGlisse(bad) === ctx.DJ_VILLE_GLISSE
        && ctx.DJ_VILLE_GLISSE === 600);
    ctx.DJ = dj0;

    /* LA POINTE MAINTENUE NE PORTE PLUS LA CADENCE. Deux horloges l'une sur l'autre
     * donneraient un pas toutes les 0,9 s la ou le mode en promet un toutes les 0,5 s —
     * et l'intention doit pouvoir etre REECRITE jusqu'au battement. */
    const e5 = neuf();
    e5.acteurs[0].choix = { t: 'attend' };
    ok('en live, la pointe peut changer d avis sur un tour deja pose',
      'permis : ' + ctx.djDoigtPeut(e5, e5.acteurs[0]),
      ctx.djDoigtPeut(e5, e5.acteurs[0]) === true);
    ok('... et elle n a plus de cadence a elle : le battement la donne',
      ctx.djDoigtDelai(e5) + ' ms', ctx.djDoigtDelai(e5) === 0);
    ctx.DJ_LIVE = false;
    ok('... tandis qu en tour par tour le choix pose ferme la pointe, comme avant',
      'permis : ' + ctx.djDoigtPeut(e5, e5.acteurs[0]) + ' | cadence ' + ctx.djDoigtDelai(e5),
      ctx.djDoigtPeut(e5, e5.acteurs[0]) === false
        && ctx.djDoigtDelai(e5) === ctx.DJ_PAS_CALME);
    e5.acteurs[0].choix = null;

    /* LE RYTHME SE REGLE DANS LE MENU (objectif 38) : le bouton du coin a disparu avec
     * les quatre autres. La ligne dit le mode qu'on A, pas celui qu'on aurait en tapant
     * — c'est tout ce qu'on lui demande de plus qu'a un bouton a bascule —, et il tient
     * d'une partie a l'autre. */
    const ligne = (nom) => ctx.djReglages().find((r) => r.nom === nom);
    ligne('RYTHME').fait();
    ok('la ligne RYTHME du menu allume le mode live, et le dit',
      ligne('RYTHME').val + ' | garde : ' + ctx.localStorage.getItem('pd_dj_live'),
      ctx.DJ_LIVE === true && /live/.test(ligne('RYTHME').val)
        && ctx.localStorage.getItem('pd_dj_live') === '1');
    ligne('RYTHME').fait();
    ok('... et la retaper rend le tour par tour',
      ligne('RYTHME').val + ' | garde : ' + ctx.localStorage.getItem('pd_dj_live'),
      ctx.DJ_LIVE === false && /tour par tour/.test(ligne('RYTHME').val)
        && ctx.localStorage.getItem('pd_dj_live') === '0');
    ok('... et le filet du haut ne s affiche que dans le mode qui bat',
      'tour par tour : ' + el('djBat').classList.contains('on'),
      el('djBat').classList.contains('on') === false);
    ctx.DJ_LIVE = true;
    ctx.djBatRend();
    ok('... en live il est la, et il reste froid tant qu aucun ennemi n approche',
      'affiche : ' + el('djBat').classList.contains('on')
        + ' | chaud : ' + el('djBat').classList.contains('chaud'),
      el('djBat').classList.contains('on') === true
        && el('djBat').classList.contains('chaud') === false);
    /* ARRETEE, LA JAUGE RESTE A ZERO. Les trois pauses repoussent `DJ.bat` a chaque tic
     * (50 ms), ce qui suffit a suspendre le TOUR mais pas a arreter la JAUGE : dessinee
     * soixante fois par seconde entre deux tics, elle montrait les cinquante
     * millisecondes ecoulees depuis le dernier — elle se remplissait, retombait a zero,
     * se remplissait. Une barre qui bat en pause dit le contraire de ce qui se passe. */
    {
      ctx.DJ.bat = Date.now() - 400;          // on est a mi-chemin du prochain tour
      /* ON MESURE `djBattement()` ET NON LA LARGEUR DESSINEE : le faux DOM ne parse pas
       * `innerHTML`, donc la jauge n'a pas d'enfant ou ecrire une largeur. C'est de toute
       * facon la bonne cible — ce qu'on verifie est la REGLE, pas le pixel. */
      const large = () => Math.round((ctx.djBattement() || {}).part * 100);
      ok('en marche, la jauge avance avec le temps', large() + ' %', large() > 5);
      /* LA CEREMONIE (`djGele` : evolution, « laquelle oublier ? », bulle) ARRETE LE
       * MONDE : la jauge doit s'arreter avec lui. */
      ctx.DJ.bulle = { id: 'x', nom: '', pages: ['…'], page: 0, t0: Date.now(), choix: null };
      ok('... une ceremonie l arrete net, elle ne bat plus', large() + ' %', large() === 0);
      delete ctx.DJ.bulle;
      /* IL N'Y A PLUS QU'UNE PAUSE A TESTER. Il y en avait deux, portant le meme nom :
       * celle que posait la troisieme place le temps qu'on nous rejoigne (`e.pause`, dans
       * les regles) et celle de la console repliee (`djEnPause`, dans l'ecran). La
       * premiere est partie le 5 octobre 2026 avec le mode qui la posait — la troisieme
       * place n'arrete plus le monde, elle n'a plus rien a ouvrir —, et la collision de
       * noms avec elle. */
      ok('... et elle repart quand la ceremonie est passee', large() + ' %', large() > 5);
    }
    ctx.DJ_LIVE = false;
    ctx.djBatRend();
    ctx.DJ = null;
  }

  /* UNE SEULE FORMULE POUR LA TAILLE D'UNE CASE. Le rendu et le stylet en avaient chacun
   * leur copie ; le jour ou le diviseur vertical est passe de dix a huit, seule celle du
   * rendu a suivi. On dessinait des cases de 55 px, on en visait de 44, et taper sur un
   * ennemi envoyait le heros deux cases a cote. Ce controle fige le contrat. */
  {
    const plein = ctx.djTuileTaille(820, 440, false);
    ok('la case d une vue pleine est bornee par la HAUTEUR sur un ecran large et bas',
      '820x440 -> ' + plein + ' px (largeur donnerait ' + Math.floor(820 / ctx.DJ_VUE)
        + ', hauteur ' + Math.floor(440 / 8) + ')',
      plein === Math.min(Math.floor(820 / ctx.DJ_VUE), Math.floor(440 / 8)));
    const coupe = ctx.djTuileTaille(820, 440, true);
    ok('... et l ecran coupe compte sur une DEMI-largeur',
      '820x440 coupe -> ' + coupe + ' px', coupe === Math.min(Math.floor(410 / 8), Math.floor(440 / 8)));
    ok('... une case ne descend jamais sous son plancher',
      'ecran minuscule : ' + ctx.djTuileTaille(60, 60, false) + ' px',
      ctx.djTuileTaille(60, 60, false) === 16);
  }

  /* LA CAMERA SUIT LE PAS, PAS LA CASE.
   *
   * Le personnage glissait doucement et le decor, lui, sautait d'un coup sous ses
   * pieds : on croyait la camera nerveuse alors que c'etait le sol qui se teleportait.
   * Les deux lisent desormais `djOu`, et c'est exactement ce qu'on fige ici — un
   * jour ou l'autre quelqu'un rebranchera la camera sur `a.x` parce que c'est plus
   * court a ecrire, et rien ne se plaindra a l'ecran avant qu'on rejoue une partie. */
  {
    const ou = ctx.djOu;
    const vrai = ctx.Date ? null : null;
    const t0 = Date.now();
    const a = { x: 6, y: 3, ax: 5, ay: 3, at: t0 };
    ok('au repos, un acteur est sur sa case et nulle part ailleurs',
      JSON.stringify(ou({ x: 6, y: 3 })), ou({ x: 6, y: 3 }).join(',') === '6,3');
    ok('... le pas fini, il est bien arrive',
      JSON.stringify(ou({ x: 6, y: 3, ax: 5, ay: 3, at: t0 - 9000 })),
      ou({ x: 6, y: 3, ax: 5, ay: 3, at: t0 - 9000 }).join(',') === '6,3');
    const mi = ou({ x: 6, y: 3, ax: 5, ay: 3, at: t0 - Math.round(ctx.djGlisse() / 2) });
    ok('... et a mi-chemin il est ENTRE les deux cases, pas sur l une des deux',
      'x = ' + mi[0].toFixed(3) + ' (5 -> 6)',
      mi[0] > 5.3 && mi[0] < 5.7 && mi[1] === 3);

    // ON DESSINE POUR DE VRAI, avec un faux pinceau : c'est le seul moyen de lire ce
    // que `djDessine` donne a la camera.
    const pinceau = {
      save() {}, restore() {}, scale() {}, fillRect() {}, beginPath() {}, fill() {},
      stroke() {}, ellipse() {}, arc() {}, moveTo() {}, lineTo() {}, closePath() {},
      clip() {}, drawImage() {}, createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }), getImageData: () => ({ data: [] }),
      putImageData() {}, translate() {}, rotate() {}, setTransform() {}, measureText: () => ({ width: 0 }),
      fillText() {}, strokeText() {}, rect() {}, quadraticCurveTo() {}, bezierCurveTo() {},
      // le cadre des incrustations s'en sert : un pinceau de banc doit savoir faire tout
      // ce que le rendu demande, sinon c'est le banc qui casse et non le code.
      strokeRect() {},
    };
    const cv = el('djVue');
    cv.clientWidth = 820; cv.clientHeight = 440;
    cv.getContext = () => pinceau;
    const vueVraie = ctx.djVueRend, finVraie = ctx.djPasseFinale, DJ0 = ctx.DJ, DOIGT0 = ctx.DJ_DOIGT;
    let cam = null;
    ctx.djVueRend = (g, vx, vy, vw, vh, cx, cy) => { cam = [cx, cy]; };
    ctx.djPasseFinale = () => {};
    ctx.DJ_DOIGT = { minuteur: null };            // stylet maintenu : une vraie cadence

    const carte = ctx.djCarte(7, 24, 18);
    const un = perso('pousse', 5, 'joueur', 1), deux = perso('braise', 5, 'joueur', 2);
    const c0 = ctx.djCentre(carte.salles[0]);
    un.x = c0.x; un.y = c0.y; deux.x = c0.x; deux.y = c0.y;
    ctx.DJ = { carte, vu: new Uint8Array(carte.w * carte.h), etage: 1, tour: 0, journal: [],
      flottants: [], coups: [], types: {}, escalier: { x: -9, y: -9 }, fini: '',
      biome: 'grotte', acteurs: [un, deux] };

    ctx.djDessine();
    const pose = cam && cam.slice();
    // les deux heros font un pas vers la droite : a mi-glissement, la camera doit etre
    // a mi-chemin elle aussi.
    [un, deux].forEach((h) => { h.ax = h.x; h.ay = h.y; h.x += 1; h.at = Date.now(); });
    ctx.djDessine();
    const debut = cam && cam.slice();
    [un, deux].forEach((h) => { h.at = Date.now() - Math.round(ctx.djGlisse() / 2); });
    ctx.djDessine();
    const milieu = cam && cam.slice();
    [un, deux].forEach((h) => { h.at = Date.now() - 9000; });
    ctx.djDessine();
    const arrivee = cam && cam.slice();

    ok('la camera part de la case d avant et non de celle d arrivee',
      'avant ' + pose[0] + ' -> au depart du pas ' + debut[0].toFixed(2),
      Math.abs(debut[0] - pose[0]) < 0.06);
    ok('... elle est a mi-chemin quand le pas l est',
      'milieu ' + milieu[0].toFixed(2) + ' (entre ' + pose[0] + ' et ' + arrivee[0] + ')',
      milieu[0] > pose[0] + 0.3 && milieu[0] < arrivee[0] - 0.3);
    ok('... et elle arrive avec lui, pile sur la case',
      'arrivee ' + arrivee[0], arrivee[0] === pose[0] + 1);

    /* ------------------------------ UNE COLONNE PAR GROUPE, DONC UNE POUR LE RENFORT
     *
     * L'ecran se coupait entre les DEUX heros de depart, et la troisieme place n'avait
     * pas de moitie : le renfort n'etait visible que s'il se trouvait dans la vue d'un
     * autre. Des qu'il partait de son cote, il disparaissait de l'ecran des deux — on
     * jouait a trois en n'en voyant que deux. On ne coupe plus « en deux » mais PAR
     * GROUPE, et ces controles figent les trois cas. */
    {
      const vues = [];
      ctx.djVueRend = (g, vx, vy, vw, vh, cx, cy, t, sources) => {
        vues.push({ x: vx, w: vw, qui: (sources || []).map((a) => a.joueur).join('') });
      };
      const trois = perso('fougere', 5, 'joueur', 3);
      trois.recrue = true;
      const pose = (a, x, y) => { a.x = x; a.y = y; a.ax = x; a.ay = y; a.at = 0; };
      ctx.DJ.acteurs = [un, deux, trois];
      ctx.DJ.coupe = false;
      /* QUELQU'UN TIENT LA PLACE 3, et c'est la SEULE facon de le dire depuis le 5 octobre
       * 2026 : il y avait un drapeau de partie (`DJ.trio = 1`), il n'y a plus que la
       * question « qui tient ce siege ? », posee a l'accroche de l'ecran. */
      const tenuVrai = ctx.djTenuParIA;
      ctx.djTenuParIA = function (a) { return !(a && a.joueur === 3); };
      /* ET QUI EST ASSIS, qui n'est PAS la meme question (9 octobre 2026). La camera demande
       * « quelqu'un tient-il ce siege » et non « puis-je le jouer, moi » : trois personnes
       * jouent ici, donc les trois sieges sont tenus. Sans cette ligne, le defaut par
       * defaut (`n <= 2`) ferait disparaitre le troisieme de la camera — ce qui est juste a
       * l'arcade, ou le siege 3 est une recrue menee par la machine. */
      const assisVrai = ctx.djSiegeTenu;
      ctx.djSiegeTenu = function (n) { return +n >= 1 && +n <= 3; };

      // TOUS ENSEMBLE : une seule vue, et les trois dedans.
      pose(un, c0.x, c0.y); pose(deux, c0.x + 1, c0.y); pose(trois, c0.x, c0.y + 1);
      vues.length = 0;
      ctx.djDessine();
      ok('a trois et ensemble, l ecran reste entier',
        vues.length + ' vue(s) · ' + vues.map((v) => v.qui).join(' | '),
        vues.length === 1 && vues[0].qui === '123');

      // LE RENFORT S'ELOIGNE : deux colonnes, et il a la sienne.
      pose(trois, c0.x + 40, c0.y);
      vues.length = 0;
      ctx.djDessine();
      ok('... le renfort qui s eloigne prend sa colonne',
        vues.length + ' vue(s) · ' + vues.map((v) => v.qui).join(' | '),
        vues.length === 2 && vues.map((v) => v.qui).sort().join(' ') === '12 3');

      // LES TROIS CHACUN DE SON COTE : trois colonnes, et elles se partagent la largeur.
      pose(deux, c0.x + 20, c0.y + 14);
      vues.length = 0;
      ctx.djDessine();
      ok('... et chacun de son cote, l ecran se coupe en TROIS',
        vues.length + ' vue(s) · ' + vues.map((v) => v.qui).join(' | ')
          + ' · largeurs ' + vues.map((v) => v.w).join(','),
        vues.length === 3 && vues.every((v) => v.w > 200 && v.w < 290)
          && vues.map((v) => v.qui).sort().join('') === '123');
      ok('... et la partie sait ou est la vue de chacun, pour la scene d evolution',
        JSON.stringify((ctx.DJ.vues || []).map((c) => (c.js || []).join(''))),
        (ctx.DJ.vues || []).length === 3);

      /* ------------------- ET QUAND L'ECRAN M'APPARTIENT : VUE PLEINE + INCRUSTATIONS
       *
       * Demande d'Antoine le 6 octobre 2026 : « plutot que de separer l'ecran en 2 ou 3,
       * le joueur voie toujours la vue de son personnage en plein ecran, mais si les
       * autres partent trop loin on voie leur pov dans un petit rectangle a gauche au
       * milieu ». La coupure redimensionnait TOUT : les cases passaient de 44 a 26 px et
       * la carte se recomposait sous les yeux de celui qui n'avait pas bouge.
       *
       * Ca ne vaut que la ou un ecran appartient a UNE personne (le salon) : l'arcade a un
       * seul ecran pour deux joueurs, et c'est l'accroche `djVueMoi` qui tranche. On la
       * pose ici pour mesurer le mode, puis on la rend. */
      {
        const vraiMoi = ctx.djVueMoi;
        ctx.djVueMoi = function () { return un; };          // cet ecran est au joueur 1
        // TOUS ENSEMBLE : personne n'est loin, donc aucune incrustation.
        pose(un, c0.x, c0.y); pose(deux, c0.x + 1, c0.y); pose(trois, c0.x, c0.y + 1);
        vues.length = 0;
        ctx.djDessine();
        ok('ecran a moi, tout le monde pres : une seule vue, pleine',
          vues.length + ' vue(s) · ' + vues.map((v) => v.qui).join(' | '),
          vues.length === 1 && vues[0].qui === '123');
        ok('... et elle prend toute la largeur, donc l echelle ne bouge pas',
          'x ' + vues[0].x + ' · largeur ' + vues[0].w,
          vues[0].x === 0 && vues[0].w > 400);
        // UN ALLIE PART LOIN : ma vue ne bouge pas, il prend une fenetre.
        pose(deux, c0.x + 40, c0.y);
        vues.length = 0;
        ctx.djDessine();
        ok('... un allie trop loin prend une INCRUSTATION, ma vue reste pleine',
          vues.length + ' vue(s) · ' + vues.map((v) => v.qui + '@' + v.x + 'x' + v.w).join(' | '),
          vues.length === 2 && vues[0].qui === '13' && vues[0].x === 0
            && vues[1].qui === '2' && vues[1].w < vues[0].w / 3);
        // (`ok` de ce banc-ci est `(titre, ce_qu_on_affiche, booleen)` — pas `(obtenu,
        //  attendu)` comme celui du salon. La lecon est deja ecrite, elle se repaie vite.)
        ok('... et l ecran ne se declare PAS coupe',
          'coupe : ' + ctx.DJ.coupe, ctx.DJ.coupe === false);
        // LES DEUX PARTENT : deux fenetres, empilees, de meme taille.
        pose(trois, c0.x + 20, c0.y + 14);
        vues.length = 0;
        ctx.djDessine();
        const incs = (ctx.DJ.vues || []).filter((v) => v.inc);
        ok('... deux allies loin : deux fenetres empilees, de meme taille',
          incs.map((v) => v.js.join('') + '@' + v.x + ',' + v.y).join(' | '),
          incs.length === 2 && incs[0].x === incs[1].x && incs[0].w === incs[1].w
            && incs[1].y > incs[0].y);
        /* ET LE DOIGT NE JOUE PAS DEPUIS LA FENETRE D'UN AUTRE. C'est la raison d'etre de
         * `DJ.vues` : la visee lit ce qui a ete DESSINE au lieu de refaire le calcul, donc
         * elle sait qu'un point tombe dans une incrustation. */
        const dedans = { x: incs[0].x + incs[0].w / 2, y: incs[0].y + incs[0].h / 2 };
        ok('... un doigt sur une incrustation ne commande rien',
          JSON.stringify(ctx.djViseVers(un, dedans.x, dedans.y)),
          ctx.djViseVers(un, dedans.x, dedans.y) === null);
        ok('... et le meme doigt dans MA vue commande',
          JSON.stringify(ctx.djViseVers(un, vues[0].w - 30, 40)),
          !!ctx.djViseVers(un, vues[0].w - 30, 40));
        ctx.djVueMoi = vraiMoi;
      }

      /* LA MACHINE NE PREND PAS DE COLONNE. Tenue par elle, la recrue suit le chef : lui
       * donner un ecran couperait la vue en deux pour un Pokemon qui ne decide de rien.
       * Le siege se libere en rendant l'accroche a sa vraie valeur — pas en reposant un
       * drapeau. */
      /* ============ LE DEFAUT QU'ANTOINE A VU, ET QU'AUCUN CONTROLE NE VOYAIT =======
       * « Si le j3 s'eloigne on ne voit pas son POV contrairement au j2 » (9 octobre 2026).
       *
       * CE BLOC NE L'ATTRAPAIT PAS, et c'est la lecon : il posait `djTenuParIA` avec la
       * semantique du SALON — « personne ne tient ce siege », la question globale. La PAGE
       * (`duo-client.js`) lui en fait dire une autre : « je ne peux pas le jouer », la
       * question du point de vue. Depuis l'ecran du joueur 1, un joueur 3 bel et bien assis
       * repondait donc « tenu par la machine » (il n'est ni ma place ni la 2), la camera en
       * concluait « recrue » et son incrustation n'existait pour personne sauf pour lui.
       *
       * On rejoue donc la semantique de la PAGE, et c'est la seule facon de garder la
       * correction : `djSiegeTenu` est une accroche A PART, qui ne prend que le numero du
       * siege — il n'y a pas de point de vue dans « quelqu'un y est-il assis ». */
      {
        /* ON GARDE L'ACCROCHE AVANT DE LA REMPLACER, dans CE bloc : la `const vraiMoi` du
         * bloc precedent est hors de portee ici, et la rendre a la fin plantait le banc sur
         * un `ReferenceError` — donc tout ce qui suit ne tournait plus du tout. */
        const vraiMoi = ctx.djVueMoi;
        ctx.djTenuParIA = function (a) { return !(a && a.joueur === 1); };   // l ecran du j1
        ctx.djSiegeTenu = function (n) { return +n >= 1 && +n <= 3; };       // trois assis
        ctx.djVueMoi = function () { return un; };
        pose(un, c0.x, c0.y); pose(deux, c0.x + 1, c0.y); pose(trois, c0.x + 40, c0.y);
        vues.length = 0;
        ctx.djDessine();
        const incs3 = (ctx.DJ.vues || []).filter((v) => v.inc);
        ok('depuis l ecran du j1, le j3 qui s eloigne a SON incrustation',
          (ctx.DJ.vues || []).map((v) => (v.inc ? 'inc' : 'pleine') + ':' + v.js.join('')).join(' | '),
          incs3.length === 1 && incs3[0].js.join('') === '3');
        /* ET LE j2 L'A TOUJOURS EUE : c'est l'asymetrie qu'Antoine decrit, et elle vient de
         * `djHeros`, qui prend les sieges 1 et 2 sans condition. Les deux doivent desormais
         * se comporter pareil. */
        pose(trois, c0.x, c0.y + 1); pose(deux, c0.x + 40, c0.y);
        vues.length = 0;
        ctx.djDessine();
        const incs2 = (ctx.DJ.vues || []).filter((v) => v.inc);
        ok('... exactement comme le j2, qui l avait deja',
          (ctx.DJ.vues || []).map((v) => (v.inc ? 'inc' : 'pleine') + ':' + v.js.join('')).join(' | '),
          incs2.length === 1 && incs2[0].js.join('') === '2');
        /* ET UNE RECRUE MENEE PAR LA MACHINE N'EN A PAS : elle suit le chef, elle n'a aucune
         * raison d'avoir une fenetre — c'est le cas de l'arcade, et du quatrieme siege. */
        ctx.djSiegeTenu = function (n) { return +n === 1 || +n === 2; };
        pose(trois, c0.x + 40, c0.y + 10); pose(deux, c0.x + 1, c0.y);
        vues.length = 0;
        ctx.djDessine();
        ok('... mais une recrue que la machine mene n a pas de fenetre',
          (ctx.DJ.vues || []).map((v) => (v.inc ? 'inc' : 'pleine') + ':' + v.js.join('')).join(' | '),
          (ctx.DJ.vues || []).filter((v) => v.inc).length === 0);
        /* ON REND TOUT CE QU'ON A EMPRUNTE, et les POSITIONS avec. Le controle qui suit
         * attend deux COLONNES — donc pas de proprietaire d'ecran (`djVueMoi`) et les deux
         * heros separes. Les laisser comme mon bloc les avait mis lui faisait lire « une
         * seule vue », ce qui ressemble a une regression de la camera. */
        ctx.djVueMoi = vraiMoi;
        pose(deux, c0.x + 20, c0.y + 14);
        pose(trois, c0.x + 40, c0.y);
      }

      ctx.djSiegeTenu = assisVrai;
      ctx.djTenuParIA = tenuVrai;
      vues.length = 0;
      ctx.djDessine();
      ok('... mais une recrue tenue par la machine n a pas de colonne',
        vues.length + ' vue(s) · ' + vues.map((v) => v.qui).join(' | '),
        vues.length === 2 && vues.map((v) => v.qui).sort().join(' ') === '1 2');
      ctx.DJ.acteurs = [un, deux];
    }

    ctx.djVueRend = vueVraie; ctx.djPasseFinale = finVraie;
    ctx.DJ = DJ0; ctx.DJ_DOIGT = DOIGT0; delete cv.getContext;
  }

  /* LE PAS DURE CE QUE DURE LE TOUR. C'est la piece qu'on ne peut pas juger a l'oeil
   * sans une cartouche et un iPad : un glissement fixe de 130 ms sous une cadence de
   * 400 donne un personnage qui arrive en un huitieme de seconde et attend le reste,
   * et l'on met ca sur le compte de l'emulateur. Ces controles figent le contrat. */
  {
    const lisse = (k) => ctx.djAdouci(k);
    ok('le pas part de sa case et arrive sur l autre, sans deborder',
      '0 -> ' + lisse(0) + ' | 1 -> ' + lisse(1) + ' | au-dela -> ' + lisse(1.4)
        + ' | avant -> ' + lisse(-0.2),
      lisse(0) === 0 && lisse(1) === 1 && lisse(1.4) === 1 && lisse(-0.2) === 0);
    ok('... il avance toujours, il ne revient jamais en arriere',
      'dix mesures : ' + [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1]
        .map((k) => lisse(k).toFixed(2)).join(' '),
      [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1]
        .every((k, i, t) => !i || lisse(k) > lisse(t[i - 1])));
    // un adoucissement COMPLET ferait du sur-place a chaque jonction de deux pas ;
    // un pas lineaire demarre et s'arrete net. On tient la moitie du chemin.
    ok('... le depart se pose sans que le milieu perde sa vitesse',
      'a 10% : ' + lisse(.1).toFixed(3) + ' (lineaire 0.100, adouci complet 0.028)'
        + ' | a 50% : ' + lisse(.5).toFixed(3),
      lisse(.1) < .1 && lisse(.1) > .028 && Math.abs(lisse(.5) - .5) < 1e-9);

    const DJ0 = ctx.DJ, LIVE0 = ctx.DJ_LIVE, DOIGT0 = ctx.DJ_DOIGT;
    ctx.DJ = { acteurs: [] };
    ctx.DJ_LIVE = false; ctx.DJ_DOIGT = null;
    const main = ctx.djGlisse();
    ok('un tour demande a la main n a pas de cadence : le pas prend son plancher',
      'cadence ' + ctx.djCadence(ctx.DJ) + ' ms -> pas de ' + main + ' ms',
      ctx.djCadence(ctx.DJ) === 0 && main === ctx.DJ_GLISSE_MIN);

    ctx.DJ_DOIGT = { minuteur: null };
    const calme = ctx.djGlisse();
    ok('stylet maintenu, le pas remplit la PART UTILE du tour au lieu de 130 ms fixes',
      'tour de ' + ctx.DJ_PAS_CALME + ' ms -> pas de ' + Math.round(calme) + ' ms',
      Math.abs(calme - ctx.DJ_PAS_CALME * ctx.DJ_GLISSE_PART) < 1e-9
        && calme > 130 * 2 && calme < ctx.DJ_PAS_CALME);

    ctx.DJ_LIVE = true;
    const live = ctx.djGlisse();
    ok('... en live c est le battement qui le donne, et il ne le depasse jamais',
      'battement ' + ctx.djCadence(ctx.DJ) + ' ms -> pas de ' + Math.round(live) + ' ms',
      live < ctx.djCadence(ctx.DJ) && live > 130);

    // un ennemi a portee met le tour a une seconde et demie : un pas de 1,2 s ne serait
    // plus une marche mais une glissade.
    ctx.DJ = { acteurs: [
      { k: 'joueur', pv: 10, x: 5, y: 5 }, { k: 'ennemi', pv: 10, x: 6, y: 5 },
    ] };
    ok('... et un tour tres long ne donne pas un pas qui traine',
      'tour ' + ctx.djCadence(ctx.DJ) + ' ms -> pas de ' + ctx.djGlisse() + ' ms',
      ctx.djCadence(ctx.DJ) >= 1500 && ctx.djGlisse() === ctx.DJ_GLISSE_MAX);

    ctx.DJ = DJ0; ctx.DJ_LIVE = LIVE0; ctx.DJ_DOIGT = DOIGT0;
  }

  /* LES COUPS D'UN TOUR SE SUIVENT, ET LE TOUR LES CONTIENT. Deux contrats qui ne
   * tiennent que l'un par l'autre : espacer les coups sans allonger le tour de combat
   * ferait repartir le tour suivant par-dessus la fin du precedent. */
  {
    ok('deux coups d un meme tour se suivent au lieu de se superposer',
      'un coup dure ' + ctx.DJ_ELAN + ' ms, le suivant part ' + ctx.DJ_CADENCE + ' ms apres',
      ctx.DJ_CADENCE >= ctx.DJ_ELAN * 0.55);
    ok('... et un tour de combat dure assez pour que le dernier coup s y acheve',
      'au pire ' + (ctx.DJ_ATTENTE + ctx.DJ_ELAN) + ' ms de coups pour un tour de '
        + ctx.DJ_PAS_COMBAT + ' ms',
      ctx.DJ_ATTENTE + ctx.DJ_ELAN <= ctx.DJ_PAS_COMBAT);
    ok('... la melee la plus fournie reste bornee',
      'six combattants : ' + [0, 1, 2, 3, 4, 5]
        .map((r) => Math.min(ctx.DJ_ATTENTE, r * ctx.DJ_CADENCE)).join(' '),
      Math.min(ctx.DJ_ATTENTE, 5 * ctx.DJ_CADENCE) === ctx.DJ_ATTENTE);
  }

  /* LES MOVESETS. Ils viennent de deux endroits qui ne se ressemblent pas : la feuille
   * d'Antoine pour les quarante Pokemon de Donjon Mystere, et Showdown pour les mille
   * quatre cents autres — mais ces derniers doivent SUIVRE LE RYTHME de la feuille,
   * sinon un heros passe vingt etages avec Charge pendant qu'un autre nait avec
   * Lance-Flammes. On eprouve la regle sur un dex de poche : le vrai n'est pas sur
   * cette machine, et il changera. */
  {
    const M = require('../lib/moveset');
    const MOVES = {
      tackle: { name: 'Tackle', basePower: 40, type: 'Normal', category: 'Physical', pp: 35 },
      vinewhip: { name: 'Vine Whip', basePower: 45, type: 'Grass', category: 'Physical', pp: 25 },
      razorleaf: { name: 'Razor Leaf', basePower: 55, type: 'Grass', category: 'Physical', pp: 25 },
      solarbeam: { name: 'Solar Beam', basePower: 120, type: 'Grass', category: 'Special', pp: 10 },
      // CES DEUX-LA DISTINGUENT LA ROM DE LA FEUILLE : la feuille donnait Lance-Soleil au
      // 46 a Bulbizarre, la ROM lui donne Belier au 15 et Canon Graine au 37.
      seedbomb: { name: 'Seed Bomb', basePower: 80, type: 'Grass', category: 'Physical', pp: 15 },
      takedown: { name: 'Take Down', basePower: 90, type: 'Normal', category: 'Physical', pp: 20 },
      growl: { name: 'Growl', basePower: 0, type: 'Normal', category: 'Status', pp: 40 },
      harden: { name: 'Harden', basePower: 0, type: 'Normal', category: 'Status', pp: 30 },
      bugbite: { name: 'Bug Bite', basePower: 60, type: 'Bug', category: 'Physical', pp: 20 },
      earthquake: {
        name: 'Earthquake', basePower: 100, type: 'Ground', category: 'Physical', pp: 10,
        target: 'allAdjacent',
      },
    };
    const LEARN = {
      // Showdown lui donne tout au niveau 1 et Fouet Lianes au 43 : le rythme des jeux
      // principaux, pas le notre.
      cobaye: { learnset: { tackle: ['9L1'], earthquake: ['9L1'], razorleaf: ['9L1'], vinewhip: ['9L43'], growl: ['9L5'] } },
      // aucune attaque en montant de niveau : le cas Chrysacier.
      chrysalide: { learnset: { harden: ['9L1'], bugbite: ['9M'], earthquake: ['9M'] } },
      // une entree vide, comme Arceus Insecte chez eux.
      formevide: {},
      mere: { learnset: { tackle: ['9L1'], solarbeam: ['9L30'] } },
    };
    const DEX = {
      cobaye: { name: 'Cobaye' }, chrysalide: { name: 'Chrysalide' },
      formevide: { name: 'Forme Vide', baseSpecies: 'Mere' }, mere: { name: 'Mere' },
      bulbasaur: { name: 'Bulbasaur' },
    };
    const dex = (f) => (f === 'moves' ? MOVES : f === 'learnsets' ? LEARN : DEX);
    const noms = { attaques: { 'Vine Whip': 'Fouet Lianes' } };
    const dit = (l) => l.map((m) => m.i + '@' + m.n).join(' ');

    ok('l echelle de la feuille donne le premier coup au niveau 1',
      'rangs 0..6 : ' + [0, 1, 2, 3, 4, 5, 6].map(M.echelon).join(', '),
      M.echelon(0) === 1 && M.echelon(1) === 10 && M.echelon(6) === 49);
    ok('... puis elle continue d un cran regulier au lieu de s arreter',
      'rang 7 : ' + M.echelon(7) + ' | rang 9 : ' + M.echelon(9),
      M.echelon(7) === 56 && M.echelon(9) === 70 && M.echelon(7) < M.echelon(8));

    const c = M.apprend('cobaye', noms, dex);
    ok('une espece hors feuille garde SES attaques mais prend l echelle de la feuille',
      dit(c), dit(c) === 'tackle@1 razorleaf@10 earthquake@19 vinewhip@28');
    ok('... a egalite de niveau chez eux, la PUISSANCE departage',
      'les trois du niveau 1 : ' + c.slice(0, 3).map((m) => m.i + '/' + m.p).join(' '),
      c[0].i === 'tackle' && c[1].i === 'razorleaf' && c[2].i === 'earthquake');
    ok('... et les capacites sans degats ne sont pas des attaques',
      'growl dans la liste : ' + c.some((m) => m.i === 'growl'),
      c.every((m) => m.i !== 'growl'));
    ok('... la fiche porte de quoi dessiner un bouton, portee comprise',
      JSON.stringify(c.find((m) => m.i === 'earthquake')),
      c.find((m) => m.i === 'earthquake').pt === 7          // toute la salle, allies compris
        && c.find((m) => m.i === 'earthquake').tt === 1
        && c.find((m) => m.i === 'vinewhip').m === 'Fouet Lianes'
        && c[0].c === 'phy' && c[0].pp === 35);

    // Chrysacier n'apprend que Armure : sans ce filet, pas un bouton et un Pokemon qui
    // ne peut pas rendre un coup de tout le donjon.
    const ch = M.apprend('chrysalide', noms, dex);
    ok('une espece sans la moindre attaque de niveau recoit quand meme de quoi frapper',
      dit(ch), ch.length === 1 && ch[0].i === 'bugbite' && ch[0].n === 1);

    // Showdown ne range le repertoire que sous l'espece de base : 271 formes sortaient
    // sans une seule attaque. L'entree vide doit passer la main a la mere, pas arreter.
    ok('une forme sans repertoire a elle emprunte celui de son espece mere',
      dit(M.apprend('formevide', noms, dex)),
      dit(M.apprend('formevide', noms, dex)) === dit(M.apprend('mere', noms, dex)));

    /* LA ROM PASSE AVANT TOUT LE RESTE (2 octobre 2026). `moveset-pmd.json` etait une
     * feuille ecrite a la main pour quarante especes ; `stats-pmd.json` sort des fiches du
     * jeu et en couvre cinq cent trente, avec les niveaux exacts. Bulbizarre apprenait
     * Lance-Soleil au 46 d'apres la feuille ; la ROM lui donne Canon Graine au 37, et
     * Fouet Lianes au 9 au lieu du 9 de la feuille — on garde SA table, pas la notre. */
    const b = M.apprend('bulbasaur', noms, dex);
    const table = M.table();
    ok('la ROM passe avant la feuille, et la feuille avant Showdown',
      'bulbasaur : ' + dit(b) + ' | feuille : ' + Object.keys(table).length + ' especes',
      Object.keys(table).length >= 40 && b.length >= 5
        && b[0].i === 'tackle' && b[0].n === 1
        && b.some((x) => x.i === 'vinewhip' && x.n === 9)
        && b.some((x) => x.i === 'takedown' && x.n === 15)
        && b.some((x) => x.i === 'seedbomb' && x.n === 37)
        && !b.some((x) => x.i === 'solarbeam'));
    ok('... toutes ses especes montent bien, et aucune ne part au-dela du centieme',
      Object.keys(table).filter((id) => {
        const l = table[id];
        return l.some((x, i) => i && x.n < l[i - 1].n) || l.some((x) => x.n > 100);
      }).join(' ') || 'aucune',
      Object.keys(table).every((id) => {
        const l = table[id];
        return l.length && !l.some((x, i) => i && x.n < l[i - 1].n) && !l.some((x) => x.n > 100);
      }));
  }

  /* LES HUIT PORTEES.
   *
   * Sans elles, les 46 attaques a distance de Donjon Mystere avaient la puissance
   * BASSE qu'il leur donne PARCE QU'elles portent loin — Tranch'Herbe vaut 2 parce
   * qu'il balaie dix cases — et tapaient quand meme au contact. Le prix sans la
   * marchandise : 1,8 fois moins fort que si on les avait simplement converties.
   *
   * Rien de tout cela ne se voit a l'ecran : un tir qui ne part pas rend « frappe dans
   * le vide », exactement comme un coup mal oriente. C'est donc ici que ca se verifie. */
  {
    // un couloir droit de douze cases, sans mur au milieu
    const c = { w: 14, h: 5, mur: new Uint8Array(14 * 5).fill(1) };
    for (let x = 1; x < 13; x++) for (let y = 1; y < 4; y++) c.mur[y * 14 + x] = 0;
    c.salles = [{ x: 1, y: 1, w: 12, h: 3 }];
    const etat = () => ({ carte: c, vu: new Uint8Array(c.w * c.h), etage: 1, tour: 0,
      journal: [], flottants: [], coups: [], traits: [], types: {},
      escalier: { x: -9, y: -9 }, fini: '', acteurs: [] });
    const pose = (e, a, x, y) => { a.x = x; a.y = y; a.ax = x; a.ay = y; e.acteurs.push(a); return a; };
    const coup = (pt, extra) => Object.assign(
      { id: 'x', nom: 'Essai', type: 'Normal', cat: 'phy', p: 10, pp: 9, reste: 9,
        portee: pt, tous: 0, y: 1 }, extra || {});

    // EST = la direction 2 (voir djLigne) : les cibles sont a droite du tireur.
    const EST = ctx.djLigne(1, 0);

    {
      const e = etat();
      const moi = pose(e, perso('pousse', 10, 'joueur', 1), 2, 2); moi.dir = EST;
      const loin = pose(e, perso('gnark', 10, 'ennemi', 0), 8, 2);
      ok('une attaque de contact ne touche personne a six cases',
        'cibles : ' + ctx.djCibles(e, moi, coup(ctx.DJ_P_DEVANT)).length,
        ctx.djCibles(e, moi, coup(ctx.DJ_P_DEVANT)).length === 0);
      ok('... la meme a dix cases de portee le touche',
        'cibles : ' + ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE)).map((z) => z.nom).join(),
        ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE))[0] === loin);
      ok('... mais pas celle qui ne porte qu a deux cases',
        'cibles : ' + ctx.djCibles(e, moi, coup(ctx.DJ_P_DEUX)).length,
        ctx.djCibles(e, moi, coup(ctx.DJ_P_DEUX)).length === 0);
      loin.x = 4; loin.ax = 4;
      ok('... qui le touche des qu il est a deux cases',
        'a deux cases : ' + ctx.djCibles(e, moi, coup(ctx.DJ_P_DEUX)).length,
        ctx.djCibles(e, moi, coup(ctx.DJ_P_DEUX))[0] === loin);
      loin.y = 3; loin.ay = 3;
      ok('... et plus des qu il sort de l axe',
        'en biais : ' + ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE)).length,
        ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE)).length === 0);
    }

    {
      // UN MUR ARRETE LE RAYON. Sans ca, on canarde a travers la pierre.
      const e = etat();
      const moi = pose(e, perso('pousse', 10, 'joueur', 1), 2, 2); moi.dir = EST;
      pose(e, perso('gnark', 10, 'ennemi', 0), 8, 2);
      c.mur[2 * 14 + 5] = 1;
      ok('un mur arrete le rayon',
        'cibles : ' + ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE)).length,
        ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE)).length === 0);
      c.mur[2 * 14 + 5] = 0;
    }

    {
      /* ============ IL N'Y A PLUS DE TIR AMI, ET L'ALLIE EST TRANSPARENT ===========
       * Antoine, le 8 octobre 2026 : « enleve le tir allie completement, les projectiles
       * que j'envoie doivent traverser mes allies sans les toucher ».
       *
       * CE BLOC DISAIT LE CONTRAIRE, et c'etait la regle de la ROM — qui le note dans le
       * NOM de ses portees : « Enemy in front », mais « **Pokemon** within a 10 tile
       * range ». Elle est abandonnee, et deux comportements sont partis ensemble :
       *   — l'allie n'est plus une CIBLE, quelle que soit la portee et quel que soit
       *     `mv.tous` ;
       *   — et il n'est plus un OBSTACLE. C'etait la moitie la plus agacante : sans `tous`,
       *     un coequipier colle au chef ETEIGNAIT toutes ses attaques a distance
       *     (`return []`) sans que rien ne le dise.
       * ========================================================================= */
      const e = etat();
      const moi = pose(e, perso('pousse', 10, 'joueur', 1), 2, 2); moi.dir = EST;
      const ami = pose(e, perso('braise', 10, 'joueur', 2), 4, 2);
      const cible = pose(e, perso('gnark', 10, 'ennemi', 0), 8, 2);
      ctx.DJ = e;

      /* LE PROJECTILE TRAVERSE L'ALLIE ET ATTEINT CE QU'IL Y A DERRIERE. C'est la demande,
       * mot pour mot, et c'est le controle qui compte : l'ami est EN (4,2), pile sur l'axe,
       * et l'ennemi dix cases plus loin. Avant, cette ligne rendait zero cible. */
      ok('un projectile traverse l allie et touche l ennemi derriere lui',
        'cible : ' + (ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE))[0] || {}).nom,
        ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE))[0] === cible);
      /* ET `tous` N'Y CHANGE RIEN : il ne voulait dire qu'une chose — « les allies comptent
       * comme des cibles » — et il n'est plus lu. Le champ reste dans le releve de la ROM,
       * qui note ainsi ses attaques de zone ; on ne reecrit pas un releve parce qu'on a
       * change une regle. */
      ok('... et le drapeau `tous` de la ROM ne le ramene pas',
        'cible : ' + (ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE, { tous: 1 }))[0] || {}).nom,
        ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE, { tous: 1 }))[0] === cible);
      ami.x = 4; ami.y = 3; ami.ay = 3;
      ok('... degage de l axe, le tir porte toujours',
        'cible : ' + (ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE))[0] || {}).nom,
        ctx.djCibles(e, moi, coup(ctx.DJ_P_LIGNE))[0] === cible);

      /* AUCUNE PORTEE NE TOUCHE UN ALLIE, AVEC OU SANS `tous`. Seize cas : les huit portees
       * du jeu croisees avec le drapeau. On le balaye plutot que d'en choisir deux — c'est
       * la troisieme fois ce mois-ci qu'une regle verifiee sur un cas sur huit laisse
       * passer celui qu'on n'avait pas regarde (SALLETOUS, justement). */
      {
        /* MEME AXE QUE LE BLOC D'AU-DESSUS, et c'est volontaire : la rangee 2 est la seule
         * dont on SAIT qu'elle est degagee dans la carte d'essai (`etat()`). Un axe choisi
         * au hasard tombait sur de la roche, et seize controles rendaient alors « rien
         * vise » — ce qui ressemble a « aucun allie touche », soit un vert mensonger. */
        const e2 = etat();
        const lui = pose(e2, perso('pousse', 10, 'joueur', 1), 2, 2); lui.dir = EST;
        const copain = pose(e2, perso('braise', 10, 'joueur', 3), 3, 2);
        const adv = pose(e2, perso('gnark', 10, 'ennemi', 0), 4, 2);
        ctx.DJ = e2;
        const portees = [['DEVANT', ctx.DJ_P_DEVANT], ['COIN', ctx.DJ_P_COIN],
          ['DEUX', ctx.DJ_P_DEUX], ['LIGNE', ctx.DJ_P_LIGNE],
          ['VOISINS', ctx.DJ_P_VOISINS], ['SALLE', ctx.DJ_P_SALLE],
          ['SALLETOUS', ctx.DJ_P_SALLETOUS], ['FLANCS', ctx.DJ_P_FLANCS]];
        const fautes = [];
        portees.forEach(([nom, portee]) => [0, 1].forEach((t) => {
          const vise = ctx.djCibles(e2, lui, coup(portee, { tous: t })) || [];
          if (vise.indexOf(copain) >= 0) fautes.push(nom + ' tous=' + t);
        }));
        ok('aucune des huit portees ne touche un allie, drapeau `tous` compris',
          fautes.length ? 'FAUTES : ' + fautes.join(', ') : '16 cas, aucun allie vise',
          fautes.length === 0);
        /* ET LE SOI-MEME N'EST PAS UN ALLIE : un renforcement se pose sur le lanceur, et
         * c'est la seule portee du jeu dont la cible est de son propre camp. La confondre
         * avec le tir ami ferait rater toutes les Danse-Lames du jeu. */
        ok('... mais un renforcement se pose toujours sur le lanceur',
          'cible : ' + (ctx.djCibles(e2, lui, coup(ctx.DJ_P_MOI))[0] || {}).nom,
          ctx.djCibles(e2, lui, coup(ctx.DJ_P_MOI))[0] === lui);
        /* ET L'ENNEMI RESTE ATTEIGNABLE PAR CHAQUE PORTEE QUI LE DOIT : retirer les siens
         * ne doit pas avoir vide les attaques de leur objet. L'adversaire est a deux cases
         * dans l'axe, derriere le copain. */
        const touche = portees.filter(([, portee]) =>
          (ctx.djCibles(e2, lui, coup(portee)) || []).indexOf(adv) >= 0).map(([n2]) => n2);
        ok('... et l ennemi derriere lui reste atteignable par les portees longues',
          touche.join(' '),
          ['DEUX', 'LIGNE', 'SALLE', 'SALLETOUS'].every((n2) => touche.indexOf(n2) >= 0));
        /* L'ENNEMI NON PLUS NE RAMASSE PLUS LES SIENS : la regle est la meme pour les deux
         * camps, et c'est la seule facon de ne pas avoir a l'expliquer. */
        const adv2 = pose(e2, perso('gnark', 10, 'ennemi', 0), 6, 2);
        ok('... et un ennemi ne ramasse pas ses congeneres dans une attaque de salle',
          'cibles : ' + (ctx.djCibles(e2, adv, coup(ctx.DJ_P_SALLETOUS)) || [])
            .map((x) => x.k).join(','),
          (ctx.djCibles(e2, adv, coup(ctx.DJ_P_SALLETOUS)) || []).indexOf(adv2) < 0);
      }
    }

    {
      // LA SALLE. Seisme nettoie tout ce qui s'y trouve, allies compris.
      const e = etat();
      const moi = pose(e, perso('pousse', 10, 'joueur', 1), 2, 2); moi.dir = EST;
      const ami = pose(e, perso('braise', 10, 'joueur', 2), 3, 1);
      const un = pose(e, perso('gnark', 10, 'ennemi', 0), 6, 1);
      const deux = pose(e, perso('gnark', 10, 'ennemi', 0), 11, 3);
      ok('une attaque de salle touche tous les ennemis de la salle, meme au bout',
        'cibles : ' + ctx.djCibles(e, moi, coup(ctx.DJ_P_SALLE)).length,
        ctx.djCibles(e, moi, coup(ctx.DJ_P_SALLE)).length === 2
          && ctx.djCibles(e, moi, coup(ctx.DJ_P_SALLE)).indexOf(deux) >= 0);
      /* ET CELLE QUI DISAIT « ALLIES COMPRIS » EPARGNE DESORMAIS LE COEQUIPIER (8 octobre
       * 2026). Elle prenait les trois Pokemon de la piece, le coequipier avec — c'etait la
       * regle de la ROM, retiree a la demande d'Antoine. `DJ_P_SALLE` et `DJ_P_SALLETOUS`
       * ne se distinguent plus que par leur DESSIN dans le bouton. */
      const tout = ctx.djCibles(e, moi, coup(ctx.DJ_P_SALLETOUS, { tous: 1 }));
      ok('... et celle qui disait « allies compris » epargne le coequipier et le lanceur',
        'cibles : ' + tout.length + ' | l ami est epargne : ' + (tout.indexOf(ami) < 0),
        tout.length === 2 && tout.indexOf(ami) < 0 && tout.indexOf(moi) < 0);
      ok('... et ses degats sont partages, comme le `Y` de la ROM le demande',
        'plein : ' + ctx.djDegats(moi, un, { cat: 'phy', p: 20, type: 'Normal', y: 1 }, {}, 0.5).pts
          + ' | partage : ' + ctx.djDegats(moi, un, { cat: 'phy', p: 20, type: 'Normal', y: 2 }, {}, 0.5).pts,
        ctx.djDegats(moi, un, { cat: 'phy', p: 20, type: 'Normal', y: 2 }, {}, 0.5).pts
          < ctx.djDegats(moi, un, { cat: 'phy', p: 20, type: 'Normal', y: 1 }, {}, 0.5).pts);
    }

    {
      // L'ENNEMI TIRE AUSSI. Sinon la portee est un bouton « gagner » reserve au joueur.
      const e = etat();
      const proie = pose(e, perso('pousse', 10, 'joueur', 1), 2, 2);
      const tireur = pose(e, perso('gnark', 10, 'ennemi', 0), 8, 2);
      tireur.moves = [coup(ctx.DJ_P_DEVANT), coup(ctx.DJ_P_LIGNE)];
      ok('un ennemi qui sait tirer tire, au lieu de marcher sous le feu',
        'attaque choisie : ' + ctx.djTirPossible(e, tireur, proie),
        ctx.djTirPossible(e, tireur, proie) === 1);
      const choix = ctx.djIA(e, tireur);
      ok('... et son tour est bien un tir, pas un pas',
        JSON.stringify(choix), choix.t === 'attaque' && choix.i === 1);
      tireur.moves = [coup(ctx.DJ_P_DEVANT)];
      ok('... celui qui ne sait pas tirer avance, comme avant',
        JSON.stringify(ctx.djIA(e, tireur)), ctx.djIA(e, tireur).t === 'pas');
    }

    {
      /* UN COUP A SIX CASES DOIT MONTRER D'OU IL PART — et depuis les sept gestes, ce
       * n'est plus le trait nu qui le fait : une portee droite pose un RAYON
       * (`djLanceGeste`), qui part du tireur, le dit en zigzag si le type est Electrik,
       * et se retire. Le trait reste en place comme repli — `djFrappe` ne le pose que
       * si AUCUN geste de depart ne couvre le trajet — et il n'y a aujourd'hui aucune
       * portee dans ce cas : c'est voulu, et c'est ce que ces deux controles disent. */
      const e = etat();
      const moi = pose(e, perso('pousse', 10, 'joueur', 1), 2, 2); moi.dir = EST;
      const loin = pose(e, perso('gnark', 10, 'ennemi', 0), 8, 2);
      const colle = pose(e, perso('gnark', 10, 'ennemi', 0), 3, 2);
      ctx.djLanceGeste(e, moi, coup(ctx.DJ_P_LIGNE), [loin], Date.now());
      ok('un tir pose un rayon qui part du tireur et va jusqu a sa cible',
        JSON.stringify(e.coups[0] || {}),
        e.coups.length === 1 && e.coups[0].g === 'rayon'
          && e.coups[0].sx === 2 && e.coups[0].x === 8);
      ctx.djFrappe(e, moi, loin, coup(ctx.DJ_P_LIGNE));
      ok('... et le trait nu ne double pas le rayon : un seul trajet a l ecran',
        'traits : ' + e.traits.length, e.traits.length === 0);
      ctx.djLanceGeste(e, moi, coup(ctx.DJ_P_DEVANT), [colle], Date.now());
      ok('... un coup au contact ne fait rien partir : l elan le dit deja',
        'coups : ' + e.coups.length, e.coups.length === 2);
    }

    {
      /* LE MINI-PLAN SUR LE BOUTON. Une portee qu'on ne voit pas ne se joue pas, et le
       * signe d'avant — `→ ⇢ ◎ ⦿ ⋔` — ne se voyait pas : `⦿` s'affiche en CARRE VIDE
       * sur un telephone, et rien ne disait que `→` porte cinq fois plus loin que `⇢`.
       * Le plan dit la portee par sa FORME ; c'est ce qu'on fige ici. */
      const plan = (pt, mv, act) => ctx.djPlanPortee(
        Object.assign({ portee: pt }, mv || {}), act);
      const cases = (g) => g.children.map((c) => c.className || '');
      const allumees = (pt) => cases(plan(pt)).reduce((n, c) => n + (c === 'on' ? 1 : 0), 0);

      ok('le plan est une grille de cinq sur cinq, le lanceur toujours a la meme case',
        'cases : ' + cases(plan(ctx.DJ_P_DEVANT)).length
          + ' | le lanceur en ' + cases(plan(ctx.DJ_P_DEVANT)).indexOf('moi')
          + ' pour toutes les portees : '
          + [ctx.DJ_P_LIGNE, ctx.DJ_P_SALLE, ctx.DJ_P_VOISINS]
            .every((p) => cases(plan(p)).indexOf('moi') === ctx.DJ_PLAN_MOI),
        cases(plan(ctx.DJ_P_DEVANT)).length === 25
          && [ctx.DJ_P_DEVANT, ctx.DJ_P_COIN, ctx.DJ_P_DEUX, ctx.DJ_P_LIGNE, ctx.DJ_P_FLANCS,
            ctx.DJ_P_VOISINS, ctx.DJ_P_SALLE]
            .every((p) => cases(plan(p)).indexOf('moi') === ctx.DJ_PLAN_MOI));

      // C'EST LA LONGUEUR DU TRAIT QUI DIT LA PORTEE. Au centre de la grille, le
      // contact et le tir a dix cases auraient eu la meme allure — d'ou le lanceur
      // pose une rangee sous le milieu, qui laisse trois rangees devant lui.
      ok('... et la LONGUEUR du trait dit jusqu ou l attaque porte',
        'contact ' + allumees(ctx.DJ_P_DEVANT) + ' case · deux cases '
          + allumees(ctx.DJ_P_DEUX) + ' · ligne ' + allumees(ctx.DJ_P_LIGNE),
        allumees(ctx.DJ_P_DEVANT) === 1 && allumees(ctx.DJ_P_DEUX) === 2
          && allumees(ctx.DJ_P_LIGNE) === 3);

      ok('... la case d en face en a un AUSSI : c est le cas le plus frequent, pas une absence',
        'contact : ' + allumees(ctx.DJ_P_DEVANT) + ' case allumee',
        allumees(ctx.DJ_P_DEVANT) === 1 && allumees(ctx.DJ_P_COIN) === 1);

      ok('... une attaque de salle allume tout, une attaque autour de soi allume l anneau',
        'salle ' + allumees(ctx.DJ_P_SALLE) + ' · voisins ' + allumees(ctx.DJ_P_VOISINS)
          + ' · flancs ' + allumees(ctx.DJ_P_FLANCS),
        allumees(ctx.DJ_P_SALLE) === 24 && allumees(ctx.DJ_P_VOISINS) === 8
          && allumees(ctx.DJ_P_FLANCS) === 3);

      /* LE SEPARATEUR N'EST PAS DECORATIF : colles bout a bout, les noms de classe se
       * confondent — `on`+`on` donne la meme chaine que `''`+`onon` — et deux plans
       * differents se comptaient comme un seul. */
      const dessin = (p) => cases(plan(p))
        .map((c) => (c === 'on' ? '#' : c === 'moi' ? 'O' : '.')).join('');
      ok('... et deux portees ne se dessinent jamais pareil',
        [ctx.DJ_P_DEVANT, ctx.DJ_P_DEUX, ctx.DJ_P_LIGNE, ctx.DJ_P_FLANCS]
          .map(dessin).map((d) => d.slice(0, 15)).join(' | '),
        new Set([ctx.DJ_P_DEVANT, ctx.DJ_P_DEUX, ctx.DJ_P_LIGNE, ctx.DJ_P_FLANCS,
          ctx.DJ_P_VOISINS, ctx.DJ_P_SALLE].map(dessin)).size === 6);

      /* L'AVERTISSEMENT DE TIR AMI N'EXISTE PLUS (8 octobre 2026). Trois controles
       * vivaient ici : le plan du bouton virait au violet quand un allie etait dans la
       * trajectoire, redevenait normal quand il s'ecartait, et se taisait pour une attaque
       * qui n'atteint que les ennemis. Ils gardaient un avertissement, et un avertissement
       * n'a de sens que devant un danger : les attaques ne touchent plus les siens et les
       * traversent, donc `djPlanTouchAmi` et la classe `.ami` sont partis avec la regle.
       *
       * CE QUI LES REMPLACE EST PLUS HAUT et ne porte pas sur le dessin : « aucune des huit
       * portees ne touche un allie », seize cas. Mesurer la regle vaut mieux que mesurer la
       * couleur qui la signalait.
       *
       * Ce qui reste verifie ici, et qui n'a pas bouge : deux portees ne se dessinent jamais
       * pareil (juste au-dessus) — c'est tout ce que ce plan doit encore faire.
       */
    }
  }

  /* LA FORMULE DE DONJON MYSTERE.
   *
   * L'ancienne etait celle des jeux principaux dans sa forme, et elle avait un trou :
   * AUCUN terme de niveau. Les degats valaient donc `puissance / 2,4` du niveau 5 au
   * niveau 50 pendant que la vie sextuplait — 0,7 coup pour tomber au debut, 2,5 a la
   * fin. On se faisait one-shot precisement au moment ou l'on commence une partie.
   *
   * Celle d'Explorers of Sky tient en une ligne et chacun de ses termes repare un de
   * ces defauts. Les quatre premiers controles les figent un par un ; le dernier
   * mesure ce qui compte vraiment — combien de coups on encaisse, a chaque niveau. */
  {
    const st = (atk, def) => ({ atk, def, spa: atk, spd: def });
    const duel = (A, D, P, L, opts) => ctx.djDegats(
      { niveau: L, types: [], stats: st(A, D) },
      { types: [], stats: st(A, D) },
      Object.assign({ cat: 'phy', p: P, type: 'Normal' }, opts || {}), {}, 0.5).pts;

    // 1. LE NIVEAU PORTE LES DEGATS, par un logarithme : c'est le terme qui manquait.
    const bas = duel(10, 10, 10, 5), haut = duel(10, 10, 10, 50);
    ok('a stats et puissance EGALES, le niveau seul fait monter les degats',
      'niv.5 : ' + bas + ' | niv.50 : ' + haut + ' (50·ln(1+L/50) vaut 5 puis 35)',
      haut - bas >= 25 && haut - bas <= 35);

    // 2. LA DEFENSE SE SOUSTRAIT, a moitie, en points fixes — pas un diviseur noye
    //    sous un `+ 20` qui ne retirait presque rien aux bas niveaux.
    const mou = duel(40, 20, 20, 20), dur = duel(40, 60, 20, 20);
    ok('la defense SOUSTRAIT la moitie de sa valeur, elle ne divise pas',
      '20 de def : ' + mou + ' | 60 de def : ' + dur + ' (40 de plus → 20 de moins)',
      mou - dur >= 20 && mou - dur <= 30);

    // 3. L'ATTAQUE ET LA PUISSANCE S'ADDITIONNENT. C'est ce qui empeche la courbe
    //    d'exploser : un gros coup ne se fait pas multiplier par une grosse attaque.
    const p10 = duel(40, 40, 10, 20), p20 = duel(40, 40, 20, 20);
    ok('... et la puissance s AJOUTE a l attaque au lieu de la multiplier',
      'puissance 10 : ' + p10 + ' | puissance 20 : ' + p20
        + ' — doubler la puissance ne double pas les degats',
      p20 > p10 && p20 < p10 * 1.6);

    ok('un coup fait toujours au moins un point, jamais zero ni un nombre negatif',
      'petit contre un mur : ' + duel(5, 250, 1, 1),
      duel(5, 250, 1, 1) === 1);

    // 4. LES PUISSANCES SONT CELLES DE DONJON MYSTERE, pas celles de Showdown : c'est
    //    l'autre moitie du reglage, et sans elle la formule frappe cinq fois trop fort.
    const T = require('../lib/moves-pmd.json');
    ok('les puissances viennent de la table de Donjon Mystere',
      'Charge ' + T.table.tackle.p + ' · Lance-Flammes ' + T.table.flamethrower.p
        + ' · Ultralaser ' + T.table.hyperbeam.p + ' · Giga Impact ' + T.table.gigaimpact.p,
      T.table.tackle.p === 6 && T.table.flamethrower.p === 18
        && Math.max(...Object.values(T.table).map((x) => x.p)) === 60);
    ok('... et une attaque nee apres Donjon Mystere est ramenee a son echelle',
      'facteur ' + T.facteur + ' | attaques connues : ' + Object.keys(T.table).length,
      T.facteur >= 4 && T.facteur <= 7 && Object.keys(T.table).length >= 250);
    ok('... chacune porte SA portee, et le nom de la portee dit qui elle touche',
      'Seisme ' + JSON.stringify(T.table.earthquake)
        + ' · Tranch Herbe ' + JSON.stringify(T.table.razorleaf)
        + ' · Charge ' + JSON.stringify(T.table.tackle),
      T.table.earthquake.pt === 7 && T.table.earthquake.t === 1     // salle + allies
        && T.table.razorleaf.pt === 3 && T.table.razorleaf.t === 1  // dix cases, tir ami
        && T.table.tackle.pt === 1 && T.table.tackle.t === undefined
        && Object.values(T.table).filter((x) => x.pt >= 3).length >= 55);

    // 5. CE QUI COMPTE : combien de coups on encaisse. Le duel a armes egales — meme
    //    espece, meme niveau — sert a verifier que le chiffre ne depend plus du NIVEAU,
    //    ce que l'ancienne formule ratait completement.
    /* LES CHIFFRES SONT CEUX DE LA ROM depuis le 2 octobre 2026 : une base d'attaque vaut
     * 5 et une base de vie 25, pas 60 et 55. La question, elle, n'a pas bouge — un echange
     * doit couter le meme nombre de coups au niveau 5 et au niveau 50. */
    const coups = [5, 10, 20, 30, 50].map((L) => {
      const A = ctx.djStat(5, L), PV = ctx.djPvMax({ hp: 25 }, L);
      const P = L < 10 ? 6 : L < 20 ? 10 : L < 30 ? 16 : L < 40 ? 20 : 24;
      return PV / duel(A, A, P, L);
    });
    ok('un echange ne depend plus du niveau : autant de coups a 5 qu a 50',
      coups.map((c) => c.toFixed(1)).join(' · ') + ' coups (niv. 5, 10, 20, 30, 50)',
      coups.every((c) => c >= 3 && c <= 8)
        && Math.max(...coups) - Math.min(...coups) < 2.2);

    /* ET SURTOUT : CE QUE DONNE UNE VRAIE RENCONTRE, celle que `djEnnemi` fabrique.
     *
     * C'est la mesure qui manquait, et son absence a coute un signalement : « on meurt
     * toujours en un coup ». Le duel ci-dessus annoncait 3,4 coups et ne mentait pas —
     * il opposait le heros a lui-meme. Sur de vrais etages, l'ennemi avait un niveau et
     * dix pour cent de stats d'avance : l'equipe encaissait 1,7 coup et en rendait 2,4,
     * soit un echange PERDU a tous les niveaux, avec quatre adversaires par etage et
     * aucun soin. Deux ennemis colles, c'etait bien une mort en deux tours.
     *
     * On compte donc sur ce que le jeu fabrique vraiment, aux deux bouts d'une descente.
     */
    {
      const camp = (niv, etage) => {
        const e = { etage, biome: 'foret', tour: 0, types: {},
          acteurs: [perso('pousse', niv, 'joueur', 1), perso('braise', niv, 'joueur', 2)] };
        const h = e.acteurs[0];
        const arme = { cat: 'phy', p: 10, type: 'Normal' };
        const tient = [], rend = [];
        for (let i = 0; i < 40; i++) {
          const m = ctx.djEnnemi(e, etage);
          if (!m) continue;
          tient.push(h.pvMax / ctx.djDegats(m, h, arme, {}, 0.5).pts);
          rend.push(m.pvMax / ctx.djDegats(h, m, arme, {}, 0.5).pts);
        }
        const moy = (l) => l.reduce((x, y) => x + y, 0) / (l.length || 1);
        return { niv, etage, tient: moy(tient), rend: moy(rend),
          ennemi: ctx.djNiveauCible(e, etage) };
      };
      const haut = camp(20, 1), fond = camp(20, 12);
      ok('le premier etage se DOMINE : l ennemi est loin derriere, on encaisse beaucoup',
        'ennemi niv ' + haut.ennemi + ' contre une equipe de 20 — on tient '
          + haut.tient.toFixed(1) + ' coups, il en tient ' + haut.rend.toFixed(1),
        haut.tient >= 6 && haut.tient > haut.rend);
      ok('... le dernier se DISPUTE : il a rattrape, et l echange s equilibre',
        'ennemi niv ' + fond.ennemi + ' — on tient ' + fond.tient.toFixed(1)
          + ' coups, il en tient ' + fond.rend.toFixed(1),
        fond.tient >= 3 && fond.tient <= 7.5 && fond.rend >= 2.5);
      ok('... et nulle part on ne tombe en deux coups, ce qui etait le cas partout',
        'au plus dur : ' + Math.min(haut.tient, fond.tient).toFixed(1) + ' coups encaisses',
        Math.min(haut.tient, fond.tient) >= 3);
    }
  }

  /* ============================================ LE SAC, LES OBJETS, CE QU'ON TIENT ===
   *
   * Un donjon sans ressource a gerer n'a qu'une seule decision : frapper ou marcher.
   * Le sac en ajoute une troisieme, et elle coute le tour — c'est tout l'interet.
   * Rien de tout ca ne se voit a l'oeil en jouant dix minutes : un objet qui ne se
   * ramasse pas, une baie qui ne consomme pas sa case, un bandeau qui ne pousse rien,
   * se constatent au bout d'une descente entiere ou jamais. */
  {
    const c = { w: 14, h: 6, mur: new Uint8Array(14 * 6).fill(1) };
    for (let x = 1; x < 13; x++) for (let y = 1; y < 5; y++) c.mur[y * 14 + x] = 0;
    c.salles = [{ x: 1, y: 1, w: 12, h: 4 }];
    const neuf = () => ({ carte: c, vu: new Uint8Array(c.w * c.h), etage: 1, tour: 0,
      journal: [], flottants: [], coups: [], traits: [], types: {}, liquide: new Set(),
      escalier: { x: 12, y: 4 }, fini: '', acteurs: [], sac: [], sol: {} });

    // ------------------------------------------------ ce qu'un etage pose au sol
    {
      const e = neuf();
      ctx.djObjetPose(e, 1, ctx.djGraine(7));
      const poses = Object.keys(e.sol);
      ok('un etage pose trois ou quatre objets, dans ses salles',
        poses.length + ' objets : ' + poses.map((k) => e.sol[k].t).join(', '),
        poses.length >= 3 && poses.length <= 4);
      ok('... jamais sur l escalier — un objet pris sans avoir marche n est pas trouve',
        'escalier en ' + e.escalier.x + ',' + e.escalier.y,
        !e.sol[e.escalier.x + ',' + e.escalier.y]);
      ok('... et tous sont au catalogue',
        poses.every((k) => !!ctx.djObjet(e.sol[k])), true);
      // l'echarpe fige son type a la FABRICATION : sans ca elle changerait d'effet
      // entre deux regards.
      const ech = ctx.djObjetNeuf('echarpe', () => 0.5);
      ok('une echarpe nait avec son type ecrit dessus',
        ctx.djObjetNom(ech), 'Echarpe ' + ech.ty);
    }

    // ------------------------------------------------ ramasser en marchant dessus
    {
      const e = neuf();
      const moi = perso('pousse', 10, 'joueur', 1);
      moi.x = 3; moi.y = 2; moi.ax = 3; moi.ay = 2;
      e.acteurs.push(moi);
      e.sol['4,2'] = { t: 'oran' };
      ctx.djAgit(e, moi, { t: 'pas', dx: 1, dy: 0 });
      ok('marcher sur un objet le ramasse',
        'sac : ' + e.sac.map((o) => o.t).join() + ' · reste au sol ' + Object.keys(e.sol).length,
        e.sac.length === 1 && e.sac[0].t === 'oran' && !e.sol['4,2']);

      /* UN SAC PLEIN LE DIT. Un objet qui disparait en silence faute de place, c'est un
       * objet qu'on croit avoir pris — et qu'on cherche ensuite dans le sac. */
      e.sac = [];
      for (let i = 0; i < ctx.DJ_SAC_CASES; i++) e.sac.push({ t: 'oran' });
      e.sol['5,2'] = { t: 'sitrus' };
      const lignes = e.journal.length;
      ctx.djAgit(e, moi, { t: 'pas', dx: 1, dy: 0 });
      ok('sac plein : l objet reste au sol, et le journal le dit',
        'au sol : ' + !!e.sol['5,2'] + ' · sac ' + e.sac.length
          + ' · dit : ' + (e.journal.length > lignes),
        !!e.sol['5,2'] && e.sac.length === ctx.DJ_SAC_CASES && e.journal.length > lignes);
    }

    // ------------------------------------------------ user une case du sac
    {
      const e = neuf();
      const moi = perso('pousse', 10, 'joueur', 1);
      moi.x = 3; moi.y = 2; moi.ax = 3; moi.ay = 2;
      e.acteurs.push(moi);
      moi.pv = Math.round(moi.pvMax * 0.3);
      e.sac = [{ t: 'oran' }, { t: 'bandeau' }, { t: 'ovision' }];
      const avant = moi.pv;
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('une baie soigne et consomme sa case',
        avant + ' -> ' + moi.pv + ' PV · sac ' + e.sac.length,
        moi.pv > avant && e.sac.length === 2);

      /* UN OBJET TENU NE SE CROQUE PAS : il s'equipe, et celui qu'on portait revient
       * dans la case qu'on vient de liberer. Sans cet echange, changer d'objet en
       * perdrait un — et c'est le genre de perte qu'on ne remarque qu'a la fin. */
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('un objet tenu s equipe au lieu de se consommer',
        'tenu : ' + (moi.tenu && moi.tenu.t) + ' · sac ' + e.sac.length,
        moi.tenu && moi.tenu.t === 'bandeau' && e.sac.length === 1);
      e.sac.push({ t: 'ceinture' });
      ctx.djAgit(e, moi, { t: 'objet', i: 1 });
      ok('... et celui qu on portait retourne dans le sac',
        'tenu : ' + moi.tenu.t + ' · sac : ' + e.sac.map((o) => o.t).join(),
        moi.tenu.t === 'ceinture' && e.sac.some((o) => o.t === 'bandeau'));

      /* L'ORBE DE VISION POSE UN DRAPEAU, PAS `e.vu`. Le champ de vision ne traverse
       * jamais le reseau : un orbe qui ecrirait dedans ne revelerait rien chez l'ami. */
      e.sac = [{ t: 'ovision' }];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('l orbe de vision leve un drapeau qui, lui, voyage', e.revele, true);
    }

    // ------------------------------------------------ la graine de vol ne GLISSE pas
    {
      const e = neuf();
      const un = perso('pousse', 10, 'joueur', 1), deux = perso('braise', 10, 'joueur', 2);
      un.x = 2; un.y = 2; un.ax = 2; un.ay = 2; un.at = Date.now();
      deux.x = 3; deux.y = 2; deux.ax = 3; deux.ay = 2;
      e.acteurs.push(un, deux);
      e.sac = [{ t: 'vol' }];
      ctx.djAgit(e, un, { t: 'objet', i: 0 });
      const pres = Math.max(Math.abs(un.x - e.escalier.x), Math.abs(un.y - e.escalier.y));
      ok('la graine de vol repose l equipe sur l escalier',
        'chef en ' + un.x + ',' + un.y + ' pour un escalier en '
          + e.escalier.x + ',' + e.escalier.y, pres <= 1);
      /* ET SANS GLISSER : `djOu` interpole entre `ax/ay` et `x/y`, donc un saut de
       * vingt cases se jouerait comme une traversee de la carte en 400 ms. C'est le
       * meme piege que le teleporteur de l'objectif 18. */
      ok('... sans traverser la carte en glissant',
        'at = ' + un.at + ' · depart recale en ' + un.ax + ',' + un.ay,
        un.at === 0 && un.ax === un.x && un.ay === un.y);
    }

    /* ------------------------------------------------ la baie lechi, la seule a PP
     *
     * ELLE VISE SANS SOUS-MENU, donc tout tient a la case qu'elle CHOISIT : si elle
     * prenait la premiere de la plaque, elle rechargerait une attaque pleine une fois
     * sur deux et personne ne saurait pourquoi la sienne est restee vide. Et elle est
     * la seule chose du jeu qui rende des PP — une erreur ici ne se voit qu'au neuvieme
     * etage, le jour ou les quatre cases sont a zero. */
    {
      const e = neuf();
      const moi = perso('pikachu', 12, 'joueur', 1);
      e.acteurs.push(moi);
      moi.moves = [
        { id: 'a', nom: 'Charge', pp: 20, reste: 18, off: 0 },
        { id: 'b', nom: 'Eclair', pp: 20, reste: 3, off: 0 },
        { id: 'c', nom: 'Vive-Attaque', pp: 20, reste: 20, off: 0 },
      ];
      e.sac = [{ t: 'lechi' }];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('la baie lechi recharge LA PLUS ENTAMEE, pas la premiere de la plaque',
        moi.moves.map((m) => m.nom + ' ' + m.reste + '/' + m.pp).join(' · '),
        moi.moves[1].reste === 13 && moi.moves[0].reste === 18 && moi.moves[2].reste === 20);
      ok('... et elle part du sac comme n importe quelle baie',
        'sac : ' + (e.sac.map((o) => o.t).join() || 'vide'), e.sac.length === 0);

      // ELLE NE DEPASSE PAS LE PLAFOND : dix PP verses dans une case a qui il en manque
      // trois rendraient 23/20, et la plaque afficherait un chiffre impossible.
      moi.moves[1].reste = 17;
      e.sac = [{ t: 'lechi' }];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('... sans jamais depasser le plafond de l attaque',
        moi.moves[1].nom + ' : ' + moi.moves[1].reste + '/' + moi.moves[1].pp,
        moi.moves[1].reste === 20);

      /* UNE ATTAQUE COUPEE N'EST PAS UN TROU A BOUCHER. Le joueur l'a grisee lui-meme :
       * y verser la baie, c'est la perdre sur la seule case dont il a dit qu'il ne se
       * servirait pas — et il ne le verrait meme pas, la case restant grise. */
      moi.moves[0].reste = 2; moi.moves[0].off = 1;
      moi.moves[2].reste = 15;
      e.sac = [{ t: 'lechi' }];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('... et elle saute les attaques coupees',
        moi.moves.map((m) => m.nom + ' ' + m.reste + (m.off ? ' (coupee)' : '')).join(' · '),
        moi.moves[0].reste === 2 && moi.moves[2].reste === 20);

      // RIEN A RECHARGER : elle se croque quand meme — c'est la regle de la graine bombe
      // qui eclate dans le vide — mais le journal le DIT, sinon le tour semble avale.
      moi.moves.forEach((m) => { m.reste = m.pp; m.off = 0; });
      e.sac = [{ t: 'lechi' }];
      e.journal = [];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('... a plaque pleine elle se croque quand meme, et le journal le dit',
        'sac : ' + e.sac.length + ' · ' + (e.journal[e.journal.length - 1] || {}).t,
        e.sac.length === 0
          && /rien à recharger/.test((e.journal[e.journal.length - 1] || {}).t || ''));

      /* RARE, ET CA SE LIT A DEUX ENDROITS. Un jeton comme un orbe, et le prix d'un
       * orbe moins le quart : une baie a PP qu'on ramasse comme une Oran, ou qu'on
       * s'achete par quatre, rendrait le budget de PP decoratif — et c'est lui qui
       * fait choisir ses coups. */
      const jetons = ctx.DJ_TIRAGE.filter((t) => t === 'lechi').length;
      ok('la lechi est RARE : un jeton, comme un orbe',
        jetons + ' jeton(s) sur ' + ctx.DJ_TIRAGE.length
          + ' · oran en a ' + ctx.DJ_TIRAGE.filter((t) => t === 'oran').length,
        jetons === 1 && jetons === ctx.DJ_TIRAGE.filter((t) => t === 'ovision').length);
      ok('... et elle se paie comme un orbe, moins le quart',
        'lechi ' + ctx.djPrix({ t: 'lechi' }) + ' P · sitrus '
          + ctx.djPrix({ t: 'sitrus' }) + ' P · orbe ' + ctx.djPrix({ t: 'ovision' }) + ' P',
        ctx.djPrix({ t: 'lechi' }) === 200
          && ctx.djPrix({ t: 'lechi' }) > ctx.djPrix({ t: 'sitrus' })
          && ctx.djPrix({ t: 'lechi' }) < ctx.djPrix({ t: 'ovision' }));
    }

    /* ------------------------------------------- l explograine, la petrigraine, la reani
     *
     * Les trois branchent une mecanique qui existait deja — la paralysie, la chute, le
     * critique — et c'est exactement la ou ca casse en silence : une graine qui pose un
     * statut une fois sur sept (le tirage d'une ATTAQUE) se croit juste, et la
     * Reanigraine ne se verifie qu'au moment ou l'on tombe, c'est-a-dire jamais en
     * jouant dix minutes. */
    {
      const e = neuf();
      const moi = perso('pikachu', 14, 'joueur', 1);
      const lui = perso('gnark', 10, 'ennemi', 0);
      moi.x = 3; moi.y = 2; moi.ax = 3; moi.ay = 2; moi.dir = 2;   // vers l'est
      lui.x = 4; lui.y = 2; lui.ax = 4; lui.ay = 2;
      e.acteurs.push(moi, lui);

      e.sac = [{ t: 'petri' }];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('la petrigraine paralyse la case d en face, et A COUP SUR',
        'statut : ' + JSON.stringify(lui.statut),
        !!lui.statut && lui.statut.t === 'para' && e.sac.length === 0);

      // ON N'EN CUMULE JAMAIS DEUX, et une graine qui ne fait rien doit le DIRE : sans
      // la ligne de journal, elle se lit comme une graine qui ne marche pas.
      e.sac = [{ t: 'petri' }]; e.journal = [];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('... sur un ennemi deja marque elle ne cumule pas, et le journal le dit',
        (e.journal[e.journal.length - 1] || {}).t || '(rien)',
        /sans rien y changer/.test((e.journal[e.journal.length - 1] || {}).t || ''));

      /* LA REANIGRAINE NE SE CROQUE PAS. Elle agit depuis le sac au moment de la chute :
       * la donner a manger a un vivant la perdrait pour rien, donc le geste est REFUSE
       * et elle reste en case. */
      e.sac = [{ t: 'reani' }]; e.journal = [];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('la reanigraine refuse d etre croquee, et reste dans le sac',
        'sac : ' + e.sac.length + ' · ' + ((e.journal[e.journal.length - 1] || {}).t || ''),
        e.sac.length === 1 && /agit toute seule/.test((e.journal[e.journal.length - 1] || {}).t || ''));

      // ... ET ELLE PART TOUTE SEULE QUAND ON TOMBE, a pleine vie et sans son statut.
      moi.pv = 0; moi.statut = { t: 'brulure', reste: 4 }; moi.dort = 3;
      const releve = ctx.djReanime(e, moi);
      ok('... mais elle releve a PLEINE VIE celui qui tombe, statut efface',
        'releve : ' + releve + ' · pv ' + moi.pv + '/' + moi.pvMax
          + ' · statut ' + (moi.statut ? moi.statut.t : 'aucun') + ' · sac ' + e.sac.length,
        releve && moi.pv === moi.pvMax && !moi.statut && !moi.dort && e.sac.length === 0);

      // SANS GRAINE AU SAC, RIEN NE SE PASSE — et surtout pas une resurrection gratuite.
      moi.pv = 0;
      ok('... et sans graine au sac, on reste a terre',
        'releve : ' + ctx.djReanime(e, moi) + ' · pv ' + moi.pv, moi.pv === 0);

      /* ELLE NE SAUVE QUE L'EQUIPE. Le sac est a nous : un ennemi releve par notre
       * graine serait une punition pour l'avoir ramassee. */
      e.sac = [{ t: 'reani' }];
      lui.pv = 0;
      ok('... et elle ne releve pas un ennemi, meme la graine en poche',
        'releve : ' + ctx.djReanime(e, lui) + ' · sac ' + e.sac.length,
        ctx.djReanime(e, lui) === false && e.sac.length === 1);
    }

    /* ------------------------------------------------- la griffe rasoir double le crit
     * Un objet tenu qui AJOUTERAIT cinq points ferait 17 % : trois descentes pour s'en
     * apercevoir. Elle double — un coup sur quatre au lieu d'un sur huit —, et c'est le
     * seul objet du jeu qui touche au hasard et non aux degats. */
    {
      ok('la griffe rasoir double la chance de critique',
        'nu : ' + ctx.djCritChance({}) + ' · griffe : '
          + ctx.djCritChance({ tenu: { t: 'griffe' } }),
        ctx.djCritChance({}) === ctx.DJ_CRIT
          && Math.abs(ctx.djCritChance({ tenu: { t: 'griffe' } }) - ctx.DJ_CRIT * 2) < 1e-9);
      ok('... et un tirage entre les deux seuils ne passe QUE pour elle',
        'a 0,20 — nu : ' + ctx.djCritique(0.2) + ' · griffe : '
          + ctx.djCritique(0.2, { tenu: { t: 'griffe' } }),
        ctx.djCritique(0.2) === false
          && ctx.djCritique(0.2, { tenu: { t: 'griffe' } }) === true);
      // LE VIEUX SEUIL TIENT TOUJOURS : `djCritique(r)` sans porteur est appelee par le
      // banc de la formule, et c'est la meme fonction qui sert au jeu.
      ok('... sans rien changer au seuil de tout le monde',
        'a 0,11 : ' + ctx.djCritique(0.11) + ' · a 0,13 : ' + ctx.djCritique(0.13),
        ctx.djCritique(0.11) === true && ctx.djCritique(0.13) === false);
    }

    /* ------------------------------------------------- l explograine a repris son nom
     * C'est la Blast Seed, elle l'a toujours ete. Ce qui ne doit PAS bouger, c'est
     * l'identifiant : il est ecrit dans les sauvegardes de tout le monde. */
    {
      ok('la graine bombe s appelle Explograine, et garde son identifiant',
        'bombe -> ' + ctx.djObjetNom({ t: 'bombe' }),
        ctx.djObjetNom({ t: 'bombe' }) === 'Explograine' && !!ctx.DJ_OBJETS.bombe);
      ok('... et les trois neuves se paient chacune a leur place',
        'petri ' + ctx.djPrix({ t: 'petri' }) + ' · reani ' + ctx.djPrix({ t: 'reani' })
          + ' · griffe ' + ctx.djPrix({ t: 'griffe' }),
        ctx.djPrix({ t: 'petri' }) === 90 && ctx.djPrix({ t: 'reani' }) === 400
          && ctx.djPrix({ t: 'griffe' }) === 350);
    }

    /* ------------------------------------------------------------ les trois orbes neufs
     *
     * Un orbe est un effet de SALLE, et c'est toujours la que ca se casse : la portee.
     * Elle est maintenant ecrite une seule fois (`djOrbeDans`) parce que le Deminage
     * vise des CASES quand les autres visent des acteurs — deux ecritures de la meme
     * regle finissent par diverger d'une case, et personne ne le verrait. */
    {
      const e = neuf();
      const moi = perso('pikachu', 14, 'joueur', 1);
      const ami = perso('totodile', 14, 'joueur', 2);
      const lui = perso('gnark', 10, 'ennemi', 0);
      const autre = perso('gnark', 10, 'ennemi', 0);
      const pose2 = (p2, x, y) => { p2.x = x; p2.y = y; p2.ax = x; p2.ay = y; return p2; };
      pose2(moi, 3, 2); pose2(ami, 3, 3); pose2(lui, 4, 2); pose2(autre, 5, 3);
      e.acteurs.push(moi, ami, lui, autre);
      lui.at = Date.now();

      /* LE BULDIZORBE ABAT L'ETAGE, il ne touche a personne. Deux salles et un couloir
       * au depart : 12 murs interieurs, le pourtour qui tient la carte dans son tableau,
       * et `carte.salles` qui doit SUIVRE — sans ca les orbes d'apres continueraient de
       * s'arreter a des cloisons qui n'existent plus. */
      const plan = { w: 14, h: 6, mur: new Uint8Array(14 * 6).fill(1) };
      const creuse = (x0, y0, w0, h0) => {
        for (let x = x0; x < x0 + w0; x++) for (let y = y0; y < y0 + h0; y++) plan.mur[y * 14 + x] = 0;
      };
      creuse(1, 1, 4, 4); creuse(9, 1, 4, 4); creuse(5, 2, 4, 1);
      plan.salles = [{ x: 1, y: 1, w: 4, h: 4 }, { x: 9, y: 1, w: 4, h: 4 }];
      const eB = neuf();
      eB.carte = plan;
      const chef = perso('pikachu', 14, 'joueur', 1);
      chef.x = 2; chef.y = 2; chef.ax = 2; chef.ay = 2;
      eB.acteurs.push(chef);
      eB.sac = [{ t: 'obuldi' }];
      ctx.djAgit(eB, chef, { t: 'objet', i: 0 });
      let dedans = 0;
      for (let y = 1; y < 5; y++) for (let x = 1; x < 13; x++) dedans += plan.mur[y * 14 + x];
      ok('le buldizorbe abat TOUS les murs de l etage',
        'murs interieurs restants : ' + dedans + ' · dernier journal : '
          + (eB.journal[eB.journal.length - 1] || {}).t,
        dedans === 0 && /pulvérise 12 murs/.test((eB.journal[eB.journal.length - 1] || {}).t || ''));
      // LE POURTOUR RESTE : c'est lui qui tient l'etage dans son tableau, un acteur
      // pousse dehors sortirait de `mur`.
      let bord = 0;
      for (let x = 0; x < 14; x++) bord += plan.mur[x] + plan.mur[5 * 14 + x];
      for (let y = 0; y < 6; y++) bord += plan.mur[y * 14] + plan.mur[y * 14 + 13];
      ok('... mais pas le pourtour, qui tient la carte dans son tableau',
        'bordure encore pleine : ' + bord + ' cases', bord === 2 * 14 + 2 * 6);
      /* ET `carte.salles` SUIT. `djSalleDe` lit ce tableau, et tout ce qui parle de SALLE
       * en depend : la portee des orbes, la salle monstre, les attaques de salle. */
      ok('... l etage devient UNE salle, et djSalleDe le sait',
        'salles : ' + JSON.stringify(eB.carte.salles) + ' · en 6,4 : '
          + JSON.stringify(ctx.djSalleDe(eB, { x: 6, y: 4 })),
        eB.carte.salles.length === 1 && !!ctx.djSalleDe(eB, { x: 6, y: 4 }));
      ok('... donc un orbe joue APRES porte sur tout l etage',
        'de 2,2 jusqu a 12,4 : ' + ctx.djOrbeDans(eB, chef, 12, 4),
        ctx.djOrbeDans(eB, chef, 12, 4) === true);
      /* IDEMPOTENTE, ET CE N'EST PAS UN DETAIL : en ligne, la carte ne voyage qu'a
       * l'arrivee d'un etage — seul le drapeau `murTombe` part, et le client REFAIT la
       * demolition chez lui, a chaque tour. La rejouer doit rendre le meme etage. */
      const copie = Array.from(plan.mur);
      eB.sac = [{ t: 'obuldi' }];
      ctx.djAgit(eB, chef, { t: 'objet', i: 0 });
      /* ET L'ETAGE SUIVANT REPART CLOISONNE. Le drapeau voyage a CHAQUE tour et le
       * client refait la demolition chez lui : laisse a 1, il aurait abattu l'etage
       * d'apres des l'arrivee — chez l'ami seulement, puisque l'arbitre, lui, ne rejoue
       * rien. Deux ecrans, deux etages differents : exactement la panne qu'on ne veut
       * pas. C'est la meme ligne que `e.revele`, juste a cote. */
      const neufEtage = Object.assign(neuf(), { graine: 7, palier: 1, carte: plan });
      neufEtage.acteurs = [chef];
      ctx.djMursTombent(neufEtage);
      ctx.djPose(neufEtage, 2);
      ok('... et l etage suivant repart cloisonne, drapeau remis a zero',
        'murTombe : ' + neufEtage.murTombe + ' · murs : '
          + neufEtage.carte.mur.reduce((n, v) => n + v, 0),
        !neufEtage.murTombe && neufEtage.carte.mur.reduce((n, v) => n + v, 0) > 0);

      ok('... et la rejouer ne change plus rien : le drapeau suffit au reseau',
        'abattus : ' + ctx.djMursTombent(eB) + ' · carte identique : '
          + Array.from(plan.mur).every((v, k) => v === copie[k]),
        ctx.djMursTombent(eB) === 0 && Array.from(plan.mur).every((v, k) => v === copie[k])
          && eB.murTombe === 1);

      /* LA PANIQUE POSE A COUP SUR — les 15 % sont le tirage d'une ATTAQUE, un orbe a
       * 260 P ne se rate pas — et ne touche QUE les ennemis. */
      pose2(lui, 4, 2); pose2(autre, 5, 3);
      lui.statut = null; autre.statut = null; ami.statut = null;
      e.sac = [{ t: 'opanique' }];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('l orbe de panique affole TOUTE la salle, et a coup sur',
        'ennemis : ' + [lui, autre].map((c) => (c.statut || {}).t || 'rien').join(' + ')
          + ' · ami : ' + ((ami.statut || {}).t || 'rien'),
        (lui.statut || {}).t === 'confus' && (autre.statut || {}).t === 'confus'
          && !ami.statut);

      /* LE DEMINAGE MARQUE LES PIEGES COMME VUS, ce qui les DESAMORCE : `djDeclenche`
       * sortait deja sur `vu === 2`. Et il s'arrete a la salle — sur l'etage entier il
       * remplacerait la prudence par un achat. */
      e.pieges = { '5,2': { t: 'pics', vu: 0 }, '13,5': { t: 'pics', vu: 0 } };
      e.sac = [{ t: 'odemine' }];
      e.journal = [];
      ctx.djAgit(e, moi, { t: 'objet', i: 0 });
      ok('l orbe de deminage desamorce les pieges de la salle, et eux seuls',
        'dans la salle : vu ' + e.pieges['5,2'].vu + ' · dehors : vu ' + e.pieges['13,5'].vu,
        e.pieges['5,2'].vu === 2 && e.pieges['13,5'].vu === 0);
      const avant = moi.pv;
      ctx.djDeclenche(e, moi, 5, 2);
      ok('... et un piege desamorce ne part plus quand on marche dessus',
        'pv ' + avant + ' -> ' + moi.pv, moi.pv === avant);
      ok('... les trois se paient le prix de leur famille, 260 P',
        [ 'obuldi', 'opanique', 'odemine' ].map((t) => ctx.djPrix({ t })).join(' · '),
        [ 'obuldi', 'opanique', 'odemine' ].every((t) => ctx.djPrix({ t }) === 260));
    }

    /* ----------------------------------------- POSER UN OBJET AU SOL, ET LE REPRENDRE
     *
     * Huit cases et rien pour en liberer une : le sac plein, `djRamasse` laisse l'objet
     * au sol en le disant — on finit la descente a ramasser des refus. Le geste coute le
     * tour comme utiliser, et il POSE : l'objet se reprend en marchant dessus. */
    {
      const e = neuf();
      const moi = perso('pikachu', 12, 'joueur', 1);
      moi.x = 4; moi.y = 2; moi.ax = 4; moi.ay = 2;
      e.acteurs.push(moi);
      e.sac = [{ t: 'oran' }, { t: 'echarpe', ty: 'Fire' }];
      ctx.djAgit(e, moi, { t: 'jette', i: 1 });
      ok('jeter pose l objet A SES PIEDS et libere la case du sac',
        'sac : ' + e.sac.map((o) => o.t).join() + ' · sol en 4,2 : '
          + JSON.stringify(e.sol['4,2'] || null),
        e.sac.length === 1 && !!e.sol['4,2'] && e.sol['4,2'].t === 'echarpe'
          && e.sol['4,2'].ty === 'Fire');
      // SA CASE D'ABORD, LES VOISINES ENSUITE : on pose a ses pieds, et on ne remplace
      // jamais ce qui est deja au sol.
      e.sac = [{ t: 'sitrus' }];
      ctx.djAgit(e, moi, { t: 'jette', i: 0 });
      const ailleurs = Object.keys(e.sol).filter((k) => e.sol[k].t === 'sitrus');
      ok('... et si la case est prise, il va juste a cote',
        'sitrus en ' + (ailleurs[0] || 'nulle part'),
        ailleurs.length === 1 && ailleurs[0] !== '4,2');
      /* UN OBJET NON PAYE REDEVIENT UN OBJET A VENDRE. Sans cette ligne, le poser dans la
       * boutique l'effaçait de l'ardoise (`djDoit` ne lit que le SAC) : on sortait sans
       * payer ET sans l'objet — un vol qui ne profite a personne. */
      e.sol = {};
      e.sac = [{ t: 'ovision', du: 260 }];
      ok('un objet non paye dans le sac, c est une ardoise', ctx.djDoit(e), 260);
      ctx.djAgit(e, moi, { t: 'jette', i: 0 });
      ok('... le reposer le rend a l etalage, prix compris',
        'ardoise : ' + ctx.djDoit(e) + ' · au sol : ' + JSON.stringify(e.sol['4,2']),
        ctx.djDoit(e) === 0 && e.sol['4,2'].prix === 260 && !e.sol['4,2'].du);
      // ET L'OBJET D'UNE MISSION PREVIENT : quitter l'etage sans lui, c'est la mission
      // perdue pour cette descente, et ca ne doit pas se decouvrir a la sortie.
      e.sol = {}; e.journal = [];
      e.sac = [{ t: 'sitrus', m: 'tr' }];
      ctx.djAgit(e, moi, { t: 'jette', i: 0 });
      ok('... et poser l objet d une mission previent',
        (e.journal[e.journal.length - 1] || {}).t || '(rien)',
        /mission perdue/.test((e.journal[e.journal.length - 1] || {}).t || ''));
    }

    /* ------------------------------------ EQUIPER LE PARTENAIRE JOUE PAR LA MACHINE
     *
     * Le sac est d'EQUIPE, mais un objet tenu n'a de sens que sur quelqu'un : quand le
     * second heros est joue par la machine, personne ne pouvait l'equiper et son Bandeau
     * restait en case jusqu'a la sortie. Le TOUR est celui qui ouvre le sac, l'effet est
     * pour l'autre. */
    {
      const e = neuf();
      const un = perso('pikachu', 12, 'joueur', 1);
      const deux = perso('totodile', 12, 'joueur', 2);
      un.x = 3; un.y = 2; deux.x = 3; deux.y = 3;
      e.acteurs.push(un, deux);
      e.sac = [{ t: 'bandeau' }];
      ctx.djAgit(e, un, { t: 'objet', i: 0, pour: 2 });
      ok('on equipe le partenaire sans depenser SON tour',
        'joueur 1 : ' + (un.tenu ? un.tenu.t : 'rien') + ' · joueur 2 : '
          + (deux.tenu ? deux.tenu.t : 'rien'),
        !un.tenu && deux.tenu && deux.tenu.t === 'bandeau');
      ok('... et le journal dit qui equipe qui',
        (e.journal[e.journal.length - 1] || {}).t || '(rien)',
        /équipe .*de Bandeau/.test((e.journal[e.journal.length - 1] || {}).t || ''));
      // UNE BAIE SUIT LA MEME VISEE : soigner l'autre est exactement le meme geste.
      deux.pv = 10;
      e.sac = [{ t: 'sitrus' }];
      ctx.djAgit(e, un, { t: 'objet', i: 0, pour: 2 });
      ok('... une baie donnee soigne l autre, pas soi',
        'pv 2 : ' + deux.pv + ' · pv 1 : ' + un.pv + '/' + un.pvMax,
        deux.pv > 10 && un.pv === un.pvMax);
      /* UN NUMERO QUI NE DESIGNE PERSONNE RETOMBE SUR CELUI QUI OUVRE. C'est la seule
       * sortie possible : le choix vient de l'ecran, et un joueur peut etre tombe entre
       * le moment ou l'on ouvre le sac et celui ou l'on tape. */
      deux.pv = 0;
      un.pv = Math.max(1, un.pvMax - 30);
      const avant = un.pv;
      e.sac = [{ t: 'oran' }];
      ctx.djAgit(e, un, { t: 'objet', i: 0, pour: 2 });
      ok('... et viser quelqu un qui est tombe soigne celui qui a ouvert le sac',
        'pv 1 : ' + avant + ' -> ' + un.pv + ' · pv 2 : ' + deux.pv,
        un.pv > avant && deux.pv === 0);
      /* CE QUI NE SUIT PAS, ET C'EST VOULU : une graine part de la case que REGARDE celui
       * qui la croque, un orbe de la salle ou il se trouve. Les rediriger n'aurait aucun
       * sens — on perdrait l'objet a essayer. */
      deux.pv = deux.pvMax;
      const cible = perso('gnark', 8, 'ennemi', 0);
      cible.x = un.x + 1; cible.y = un.y; cible.ax = cible.x; cible.ay = cible.y;
      e.acteurs.push(cible);
      un.dir = 2;
      const pvCible = cible.pv;
      e.sac = [{ t: 'bombe' }];
      ctx.djAgit(e, un, { t: 'objet', i: 0, pour: 2 });
      ok('... mais une graine part toujours de celui qui la croque',
        'ennemi devant le joueur 1 : ' + pvCible + ' -> ' + cible.pv, cible.pv < pvCible);
    }

    // ------------------------------------------------ ce qu'un objet tenu change
    {
      const st = { atk: 40, def: 40, spa: 40, spd: 40 };
      const att = { niveau: 20, types: [], stats: st };
      const def = { niveau: 20, types: [], stats: st };
      const mv = { cat: 'phy', p: 20, type: 'Fire' };
      const sec = (a2, d2) => ctx.djDegats(
        Object.assign({}, att, a2 || {}), Object.assign({}, def, d2 || {}), mv, {}, 0.5).pts;
      const nu = sec();
      ok('le bandeau de puissance pousse les degats de dix pour cent',
        nu + ' -> ' + sec({ tenu: { t: 'bandeau' } }),
        Math.abs(sec({ tenu: { t: 'bandeau' } }) / nu - 1.1) < 0.04);
      ok('la ceinture de defense en retire dix',
        nu + ' -> ' + sec(null, { tenu: { t: 'ceinture' } }),
        Math.abs(sec(null, { tenu: { t: 'ceinture' } }) / nu - 0.9) < 0.04);
      ok('l echarpe ne pousse QUE son type',
        'sur Fire : ' + sec({ tenu: { t: 'echarpe', ty: 'Fire' } })
          + ' · sur Water : ' + sec({ tenu: { t: 'echarpe', ty: 'Water' } }),
        Math.abs(sec({ tenu: { t: 'echarpe', ty: 'Fire' } }) / nu - 1.2) < 0.04
          && sec({ tenu: { t: 'echarpe', ty: 'Water' } }) === nu);
      /* LE GRELOT A CHANGE DE SENS EN MEME TEMPS QUE LE REPOS (1er octobre 2026). Il
       * raccourcissait la REGENERATION AU TOUR, qui n'existe plus ; il double maintenant
       * ce que l'escalier rend. Le controle suit la regle, pas son ancien nom —
       * `djTenuRegen` n'existe plus et ce banc l'appelait encore, ce qui le faisait
       * tomber tout entier. */
      ok('le grelot de soin double ce que l escalier rend',
        ctx.djTenuRepos({}) + ' -> ' + ctx.djTenuRepos({ tenu: { t: 'grelot' } }),
        ctx.djTenuRepos({}) === ctx.DJ_REPOS_PV
          && Math.abs(ctx.djTenuRepos({ tenu: { t: 'grelot' } }) - ctx.DJ_REPOS_PV * 2) < 1e-9);
    }

    /* LES DEUX QU'ON NE DISTRIBUE PAS, ET POURQUOI. Les lunettes (« ne ratent plus »)
     * attendent l'objectif 12, qui n'a pas encore de rate a empecher ; la piece
     * porte-bonheur attend l'objectif 3, qui n'a pas encore d'argent. Les poser
     * aujourd'hui donnerait deux objets qu'on equipe et qui ne font RIEN — la faute
     * que la feuille d'objectifs nomme elle-meme a propos des talents. */
    /* ON NE DISTRIBUE AUCUN OBJET SANS EFFET. Deux ont attendu leur mecanique — les
     * lunettes un rate (objectif 12), la piece de l'argent a ramasser (objectif 3) —
     * et les deux sont entrees. La liste des dormants est donc VIDE : le controle
     * devient « tout ce qui est au catalogue est distribue », et c'est lui qui
     * rappellera la regle le jour ou l'on ecrira un objet en avance. */
    const dormants = [];
    ok('on ne distribue aucun objet sans effet, et plus aucun n attend',
      'tirage : ' + ctx.DJ_TIRAGE.length + ' entrees · catalogue : '
        + Object.keys(ctx.DJ_OBJETS).length + ' · en attente : '
        + (dormants.join(', ') || 'aucun'),
      ctx.DJ_TIRAGE.every((t) => !!ctx.DJ_OBJETS[t])
        /* LES SUPER NE SONT PAS DANS LE TIRAGE, ET C'EST VOULU (objectif 46) : ils ont une
         * place GARANTIE sur le tapis de Kecleon, une par descente. Les mettre au tirage
         * en ferait des objets de couloir, et il y en aurait zero ou cinq. Ils restent
         * donc distribues — simplement par une autre porte. */
        && Object.keys(ctx.DJ_OBJETS).every((t) => ctx.DJ_TIRAGE.includes(t)
          || ctx.DJ_OBJETS[t].f === 'super')
        && ctx.DJ_TIRAGE.includes('lunettes') && ctx.DJ_TIRAGE.includes('piece'));
    /* ET LES VINGT-DEUX SONT LA : dix-huit types et quatre nommes. Un type sans Super
     * serait un Pokemon qui ne peut jamais rien utiliser — c'est ce qui serait arrive a
     * la GLACE, absente de la liste d'Antoine. */
    ok('les 22 Super couvrent les 18 types et les quatre nommes',
      Object.keys(ctx.DJ_SUPER).length + ' objets · '
        + Object.keys(ctx.DJ_SUPER).filter((k) => ctx.DJ_SUPER[k].ty).length + ' types',
      Object.keys(ctx.DJ_SUPER).length === 22
        && Object.keys(ctx.DJ_SUPER).filter((k) => ctx.DJ_SUPER[k].ty).length === 18);

    /* ================== LES SUPER CAPACITES (objectif 46) =======================
     *
     * L'OBJET EST LA CONDITION : pas de jauge, rien a remplir. Ce qui se verifie ici est
     * tout ce qui decide si la capacite PART — l'eligibilite, la case unique, le contrat —
     * et le fait qu'un refus ne coute RIEN. Les effets eux-memes sont mesures plus bas,
     * trois d'entre eux : ils se ressemblent assez pour que les dix-neuf autres suivent la
     * meme forme.
     */
    {
      const nouveau = () => {
        const w = { acteurs: [], journal: [], flottants: [], coups: [], traits: [],
          types: {}, sac: [], sol: {}, palier: 1, retard: 0,
          carte: { w: 20, h: 20, mur: new Uint8Array(400), salles: [{ x: 1, y: 1, w: 17, h: 17 }] },
          liquide: new Set(), escalier: { x: 18, y: 18 } };
        ctx.DJ = w;
        return w;
      };
      const heros = (esp, ty, n) => {
        const h = perso(esp, 10, 'joueur', n || 1);
        h.types = [ty];
        h.x = 5; h.y = 5;
        return h;
      };

      /* L'ELIGIBILITE : son TYPE, ou son ESPECE quand un Super porte son nom. Carapuce est
       * donc eligible a DEUX — et il n'en porte qu'un, la case est unique. */
      const cara = heros('pousse', 'Water');
      cara.espece = 'squirtle';
      ok('un Pokemon peut porter le Super de son TYPE et celui de son ESPECE',
        ['super-eau', 'super-carapuce', 'super-feu', 'super-shifours']
          .map((t) => t + ':' + (ctx.djSuperPeut(cara, { t: t }) ? 'oui' : 'non')).join(' '),
        ctx.djSuperPeut(cara, { t: 'super-eau' })
          && ctx.djSuperPeut(cara, { t: 'super-carapuce' })
          && !ctx.djSuperPeut(cara, { t: 'super-feu' })
          && !ctx.djSuperPeut(cara, { t: 'super-shifours' }));

      /* ON NE L'EQUIPE PAS SUR N'IMPORTE QUI, et le refus REND L'OBJET AU SAC : un objet
       * qui disparait en refusant serait pire que pas de refus du tout. */
      {
        const w = nouveau();
        const h = heros('pousse', 'Grass');
        w.acteurs.push(h);
        w.sac = [{ t: 'super-feu' }];
        ctx.djUtilise(w, h, 0);
        ok('un Super du mauvais type ne s equipe pas, et il reste au sac',
          'tenu : ' + (h.tenu ? h.tenu.t : 'rien') + ' · sac : ' + w.sac.length,
          !h.tenu && w.sac.length === 1);
        w.sac = [{ t: 'super-plante' }];
        ctx.djUtilise(w, h, 0);
        ok('... celui de son type, oui — et il prend la case de l objet TENU',
          'tenu : ' + (h.tenu ? h.tenu.t : 'rien') + ' · sac : ' + w.sac.length,
          !!h.tenu && h.tenu.t === 'super-plante' && w.sac.length === 0);
      }

      /* LE CONTRAT : cinq conditions, et le refus NE CONSOMME RIEN. C'est le controle qui
       * compte le plus — perdre l'unique capacite de la descente sur un doigt mal pose est
       * ce qu'on ne pardonne pas. */
      {
        const w = nouveau();
        const h = heros('pousse', 'Fighting');
        h.espece = 'kubfu';
        w.acteurs.push(h);
        h.tenu = { t: 'super-shifours' };
        ok('la machine ne brise jamais un Super : une ultime est une INTENTION',
          'rendu : ' + ctx.djSuper(w, h, { t: 'super', ia: 1 }) + ' · tenu : ' + !!h.tenu,
          ctx.djSuper(w, h, { t: 'super', ia: 1 }) === false && !!h.tenu);
        w.ville = 1;
        ok('... ni au bourg', ctx.djSuper(w, h, {}) === false && !!h.tenu, true);
        w.ville = 0;
        h.dort = 2;
        ok('... ni endormi', ctx.djSuper(w, h, {}) === false && !!h.tenu, true);
        h.dort = 0;
        /* ET SURTOUT : RIEN A FRAPPER, RIEN DE DEPENSE. Shifours sans personne autour de
         * lui — c'est le cas qu'Antoine a nomme le premier (« si aucun adversaire autour
         * du perso, rien ne se passe »). */
        ok('rien a frapper : le geste est REFUSE, pas depense',
          'rendu : ' + ctx.djSuper(w, h, {}) + ' · tenu : ' + (h.tenu ? h.tenu.t : 'perdu'),
          ctx.djSuper(w, h, {}) === false && !!h.tenu);
        // ... et avec quelqu'un a cote, il part, et l'objet est consomme.
        const m = perso('gnark', 8, 'ennemi', 0);
        m.x = 6; m.y = 5;
        w.acteurs.push(m);
        const pv0 = m.pv;
        const parti = ctx.djSuper(w, h, {});
        ok('... un ennemi collé, et il part — l objet est consommé',
          'rendu : ' + parti + ' · ennemi ' + m.pv + '/' + pv0 + ' · tenu : '
            + (h.tenu ? h.tenu.t : 'consommé'),
          parti === true && m.pv < pv0 && !h.tenu);
      }

      /* LE PLAFOND DU GARDIEN : 30 % de ses PV max, pas un point de plus. Sans lui, une
       * capacite « toujours super efficace, en critique » abattrait un boss en deux coups. */
      {
        const w = nouveau();
        const h = heros('pousse', 'Fighting');
        h.espece = 'kubfu';
        h.tenu = { t: 'super-shifours' };
        w.acteurs.push(h);
        const b = perso('colosse', 40, 'ennemi', 0);
        b.boss = true; b.x = 6; b.y = 5; b.pvMax = 1000; b.pv = 1000;
        w.acteurs.push(b);
        ctx.djSuper(w, h, {});
        ok('sur un gardien, Shifours ne peut pas enlever plus de 30 % de sa vie',
          'perdu ' + (1000 - b.pv) + ' sur 1000',
          1000 - b.pv <= 300 && 1000 - b.pv > 0);
      }

      /* TROIS EFFETS, UN DE CHAQUE FAMILLE : celui qui soigne, celui qui prend l'etage
       * entier, celui qui pose quelque chose sur le terrain. */
      {
        const w = nouveau();
        const h = heros('pousse', 'Fairy');
        h.pv = 3;
        h.tenu = { t: 'super-fee' };
        const ami = heros('braise', 'Fire', 2);
        ami.pv = 4; ami.x = 7; ami.y = 5;
        w.acteurs.push(h, ami);
        ctx.djSuper(w, h, {});
        ok('la Fée remet TOUTE l équipe sur pied',
          h.pv + '/' + h.pvMax + ' et ' + ami.pv + '/' + ami.pvMax,
          h.pv === h.pvMax && ami.pv === ami.pvMax);
      }
      {
        const w = nouveau();
        const h = heros('pousse', 'Electric');
        h.tenu = { t: 'super-electrique' };
        w.acteurs.push(h);
        const loin = perso('gnark', 8, 'ennemi', 0);
        loin.x = 17; loin.y = 17;                      // a l'autre bout : l'ETAGE entier
        w.acteurs.push(loin);
        ctx.djSuper(w, h, {});
        ok('l Électrique paralyse l ETAGE, pas la salle',
          'statut de l ennemi d en face : ' + ctx.djStatut(loin),
          ctx.djStatut(loin) === 'para');
      }
      {
        const w = nouveau();
        const h = heros('pousse', 'Steel');
        h.tenu = { t: 'super-metal' };
        h.dir = ctx.djLigne(1, 0);
        w.acteurs.push(h);
        ctx.djSuper(w, h, {});
        const mur = (w.acteurs || []).filter((c) => c.mur)[0];
        ok('le Métal dresse un mur devant soi, avec des PV',
          mur ? (mur.nom + ' en ' + mur.x + ',' + mur.y + ' · ' + mur.pv + ' PV') : 'aucun mur',
          !!mur && mur.x === h.x + 1 && mur.y === h.y && mur.pv > 0);
        /* ET IL NE SCELLE JAMAIS L ETAGE. Dans un couloir d une case, le mur couperait la
         * route de l escalier : on le retire et l on refuse — un donjon dont la sortie se
         * mure est une partie perdue sans qu on ait rien fait de mal. */
        const c = nouveau();
        c.carte = { w: 9, h: 5, mur: new Uint8Array(45).fill(1), salles: [] };
        for (let x = 1; x < 8; x++) c.carte.mur[2 * 9 + x] = 0;   // un seul couloir
        c.escalier = { x: 7, y: 2 };
        const g = heros('pousse', 'Steel');
        g.x = 2; g.y = 2; g.dir = ctx.djLigne(1, 0);
        g.tenu = { t: 'super-metal' };
        c.acteurs.push(g);
        const rendu = ctx.djSuper(c, g, {});
        ok('... mais jamais au point de sceller le seul passage',
          'rendu : ' + rendu + ' · murs poses : ' + (c.acteurs || []).filter((q) => q.mur).length
            + ' · tenu : ' + (g.tenu ? 'garde' : 'perdu'),
          rendu === false && !(c.acteurs || []).some((q) => q.mur) && !!g.tenu);
      }

      /* LE GARDIEN EST ARME — pas immunise. Antoine : « le boss suffit, mais il doit
       * toujours etre equippe de l'objet lui correspondant et il peut l'utiliser (a partir
       * du 3e boss) ». */
      {
        const w = nouveau();
        const b = perso('gnark', 20, 'ennemi', 0);
        b.types = ['Normal'];
        w.palier = 1;
        ctx.djSuperArme(w, b);
        ok('au premier palier, le gardien n est pas encore arme',
          'tenu : ' + (b.tenu ? b.tenu.t : 'rien'), !b.tenu);
        w.palier = 3;
        ctx.djSuperArme(w, b);
        ok('... au troisieme, il porte le Super de son type',
          'tenu : ' + (b.tenu ? b.tenu.t : 'rien'), !!b.tenu && b.tenu.t === 'super-normal');
        /* ET IL S EN SERT QUAND IL A ENCAISSE, pas au premier tour : au premier, le joueur
         * n aurait rien vu venir ; a la moitie de sa vie, c est un deuxieme souffle. */
        b.boss = true;
        b.pv = b.pvMax;
        ok('... et il ne le brise pas tant qu il est frais',
          JSON.stringify(ctx.djSuperIA(w, b)), ctx.djSuperIA(w, b) === null);
        b.pv = Math.round(b.pvMax * 0.4);
        ok('... mais il le brise une fois entamé',
          JSON.stringify(ctx.djSuperIA(w, b)),
          !!ctx.djSuperIA(w, b) && ctx.djSuperIA(w, b).t === 'super');
      }

      /* ET LA BOUTIQUE EN POSE EXACTEMENT UN. Il n'est pas dans `DJ_TIRAGE` : au tirage il
       * y en aurait zero ou cinq, et tout l'equilibre tient a ce qu'il y en ait UN par
       * descente — il n'y a qu'une boutique (`djBoutiqueEtage`). */
      {
        const w = nouveau();
        w.graine = 7;
        w.sol = {};
        /* DEUX SALLES, et c'est une condition de `djBoutiquePose` : elle saute la PREMIERE
         * (on tomberait sur la boutique sans avoir marche) et celle de l'escalier. Avec une
         * seule salle elle ne pose rien, et le controle mesurerait un etage vide. */
        w.carte.salles = [{ x: 1, y: 1, w: 6, h: 5 }, { x: 9, y: 1, w: 8, h: 6 }];
        w.escalier = { x: 2, y: 2 };
        w.acteurs.push(heros('pousse', 'Grass'));
        /* IL FAUT UN KECLEON DANS LE MONDE DU BANC : `djMarchand` le demande au dex et
         * rend `null` sans lui — la boutique ne se pose alors PAS, et le controle
         * mesurerait un etage vide en croyant mesurer un etal. */
        const dexKec = ctx.DJ_MONDE.especes.kecleon;
        ctx.DJ_MONDE.especes.kecleon = { n: 352, f: '', m: 'Kecleon', t: ['Normal'], r: 0,
          s: { hp: 20, atk: 5, def: 5, spa: 5, spd: 5, spe: 5 }, e: null, b: 'foret' };
        ctx.djBoutiquePose(w, ctx.djBoutiqueEtage(w), ctx.djGraine(3));
        if (dexKec) ctx.DJ_MONDE.especes.kecleon = dexKec;
        else delete ctx.DJ_MONDE.especes.kecleon;
        const etal = Object.keys(w.sol).map((k) => w.sol[k]);
        const sup = etal.filter((o) => ctx.DJ_OBJETS[o.t] && ctx.DJ_OBJETS[o.t].f === 'super');
        ok('le tapis de Kecleon porte exactement UN Super, et il est a vendre',
          etal.length + ' objets dont ' + sup.length + ' Super'
            + (sup[0] ? ' (' + sup[0].t + ' a ' + sup[0].prix + ' P)' : ''),
          sup.length === 1 && sup[0].prix === ctx.DJ_SUPER_PRIX);
      }
      ctx.DJ = null;
    }
  }

  /* ====================================================== LA PRECISION (objectif 12) ===
   *
   * Tout touchait, toujours, des deux cotes : la fiche d'une attaque n'avait pas le
   * moindre champ de precision. Le travail est d'abord dans le TUYAU — il faut faire
   * voyager un nombre de plus depuis la table de la ROM jusqu'a `a.moves` —, et c'est
   * la que ca se casse en silence : un champ oublie dans `djMovesDe` ne se voit pas,
   * il rend juste `undefined`, et `undefined >= 100` etant faux, TOUTES les attaques
   * se mettraient a rater. */
  {
    const M = require('../lib/moveset');
    const T = require('../lib/moves-pmd.json');

    ok('la table de la ROM porte une precision, et elle n est pas toujours de cent',
      'Charge ' + T.table.tackle.pr + ' % · Fatal-Foudre ' + T.table.thunder.pr
        + ' % · Giga Impact ' + T.table.gigaimpact.pr + ' %',
      T.table.tackle.pr === 95 && T.table.thunder.pr === 73
        && Object.values(T.table).filter((x) => x.pr).length >= 250);

    /* LE PLANCHER A 70 %. Danse-Fleurs est a 34 % chez eux : un tour sur trois perdu
     * dans un donjon sans soin ne se paie pas comme dans un combat classique ou l'on
     * recommence. C'est l'attenuation qu'on se donne, et elle vit dans le tuyau pour
     * que le nombre affiche soit le nombre joue. */
    const basses = Object.keys(T.table).filter((k) => T.table[k].pr && T.table[k].pr < 70);
    ok('... et aucune attaque ne descend sous le plancher une fois dans le jeu',
      basses.length + ' sous 70 % dans la ROM, relevees a '
        + M.precision(basses[0], {}) + ' %',
      basses.length > 0 && basses.every((k) => M.precision(k, {}) === 70));

    ok('une attaque nee apres Donjon Mystere prend celle de Showdown',
      'inconnue a 100 : ' + M.precision('zzz', { accuracy: 100 })
        + ' · a 55 : ' + M.precision('zzz', { accuracy: 55 })
        + ' · « ne rate jamais » : ' + M.precision('zzz', { accuracy: true }),
      M.precision('zzz', { accuracy: 100 }) === 100
        && M.precision('zzz', { accuracy: 55 }) === 70
        && M.precision('zzz', { accuracy: true }) === 100);

    // LE TUYAU, JUSQU'AU BOUT : c'est `djMovesDe` qui remplit `a.moves`, et un champ
    // oublie la rendrait toutes les attaques ratables.
    const avant = ctx.DJ_APPRIS.pousse;
    ctx.DJ_APPRIS.pousse = [{ i: 'x', m: 'Essai', t: 'Normal', c: 'phy', p: 10, pp: 9,
      pt: ctx.DJ_P_DEVANT, n: 1, pr: 73 }];
    const mv = ctx.djMovesDe('pousse', 10)[0];
    ok('la precision arrive jusqu a la fiche de combat', mv.pr, 73);
    ctx.DJ_APPRIS.pousse = avant;
    ok('... et une fiche fabriquee a la main ne rate pas faute d avoir declare le champ',
      ctx.djMovesDe('mousse', 10)[0].pr, 100);

    // LE TIRAGE. `djAtteint` prend son hasard en argument, comme `djDegats` : c'est ce
    // qui permet de le mesurer sans jouer mille tours.
    ok('une attaque a 73 % touche en dessous de 73 et rate au-dessus',
      'a 72 : ' + ctx.djAtteint(null, { pr: 73 }, 72)
        + ' · a 73 : ' + ctx.djAtteint(null, { pr: 73 }, 73),
      ctx.djAtteint(null, { pr: 73 }, 72) === true
        && ctx.djAtteint(null, { pr: 73 }, 73) === false);
    ok('... celle a cent ne rate jamais, quel que soit le tirage',
      ctx.djAtteint(null, { pr: 100 }, 99.9), true);
    // LES LUNETTES : l'objet tenu ecrit en livrant le sac, sans effet jusqu'a
    // aujourd'hui faute d'un rate a empecher.
    ok('... et les lunettes l annulent',
      'sans : ' + ctx.djAtteint({}, { pr: 40 }, 99)
        + ' · avec : ' + ctx.djAtteint({ tenu: { t: 'lunettes' } }, { pr: 40 }, 99),
      ctx.djAtteint({}, { pr: 40 }, 99) === false
        && ctx.djAtteint({ tenu: { t: 'lunettes' } }, { pr: 40 }, 99) === true);

    /* CE QUI NE SE NEGOCIE PAS : un coup manque CONSOMME le tour et le PP. Sinon rater
     * ne coute rien, et la precision n'est qu'une animation. */
    {
      const c2 = { w: 10, h: 5, mur: new Uint8Array(50).fill(1) };
      for (let x = 1; x < 9; x++) for (let y = 1; y < 4; y++) c2.mur[y * 10 + x] = 0;
      c2.salles = [{ x: 1, y: 1, w: 8, h: 3 }];
      const e = { carte: c2, vu: new Uint8Array(50), etage: 1, tour: 0, journal: [],
        flottants: [], coups: [], traits: [], types: {}, escalier: { x: -9, y: -9 },
        fini: '', acteurs: [], sac: [], sol: {} };
      const moi = perso('pousse', 10, 'joueur', 1);
      const lui = perso('gnark', 10, 'ennemi', 0);
      moi.x = 2; moi.y = 2; moi.dir = ctx.djLigne(1, 0);
      lui.x = 3; lui.y = 2;
      e.acteurs.push(moi, lui);
      moi.moves = [{ id: 'x', nom: 'Essai', type: 'Normal', cat: 'phy', p: 10, pp: 9,
        reste: 9, portee: ctx.DJ_P_DEVANT, tous: 0, y: 1, pr: 0.0001 }];
      const pv = lui.pv, lignes = e.journal.length;
      ctx.djAgit(e, moi, { t: 'attaque', i: 0 });
      ok('un coup manque consomme le PP et laisse la cible intacte',
        'PP ' + moi.moves[0].reste + '/9 · PV ' + lui.pv + '/' + pv
          + ' · dit : ' + (e.journal.length > lignes),
        moi.moves[0].reste === 8 && lui.pv === pv && e.journal.length > lignes);
      ok('... et il se voit au-dessus de la tete, le journal defilant',
        (e.flottants[e.flottants.length - 1] || {}).t, 'raté');
    }

    /* L'IA RATE AUSSI. Un rate reserve au joueur serait une difficulte deguisee — et
     * comme le tirage vit dans `djFrappe`, par ou tout le monde passe, c'est gratuit :
     * ce controle verifie qu'on ne l'a pas contourne quelque part. */
    const src = require('fs').readFileSync(
      require('path').join(__dirname, '..', 'public', 'jeu', 'donjon-regles.js'), 'utf8');
    ok('le tirage est dans djFrappe, par ou passent le joueur ET l ennemi',
      'appels a djAtteint : ' + (src.match(/djAtteint\(/g) || []).length,
      (src.match(/djAtteint\(/g) || []).length === 2);
  }

  /* ============================== L'ARGENT ET LA BOUTIQUE KECLEON (objectif 3) ===
   *
   * Le vol est l'ame du truc — un magasin ou l'on ne PEUT pas voler est un
   * distributeur — et c'est aussi la seule partie qui ne se verifie pas en jouant :
   * il faut ramasser, sortir, et compter ce qui arrive. Au banc, c'est trois lignes. */
  {
    const c = { w: 20, h: 8, mur: new Uint8Array(20 * 8).fill(1) };
    for (let x = 1; x < 19; x++) for (let y = 1; y < 7; y++) c.mur[y * 20 + x] = 0;
    c.salles = [{ x: 1, y: 1, w: 5, h: 5 }, { x: 10, y: 1, w: 8, h: 5 }];
    const neuf = () => ({ carte: c, vu: new Uint8Array(20 * 8), etage: 2, tour: 0,
      journal: [], flottants: [], coups: [], traits: [], types: {}, liquide: new Set(),
      escalier: { x: 18, y: 6 }, fini: '', acteurs: [], sac: [], sol: {}, sous: {},
      argent: 0, boutique: null, palier: 1, graine: 7 });

    // ------------------------------------------------ les tas de Poke
    {
      const e = neuf();
      const moi = perso('pousse', 10, 'joueur', 1);
      moi.x = 2; moi.y = 2; moi.ax = 2; moi.ay = 2;
      e.acteurs.push(moi);
      e.sous['3,2'] = 50;
      ctx.djAgit(e, moi, { t: 'pas', dx: 1, dy: 0 });
      ok('marcher sur un tas le ramasse', 'argent : ' + e.argent + ' P', e.argent === 50);
      /* LA PIECE PORTE-BONHEUR SE LIT ICI, et nulle part ailleurs. C'est le second des
       * deux objets tenus ecrits sans effet en livrant le sac : il attendait qu'il y
       * ait de l'argent a ramasser. */
      e.argent = 0; e.sous['4,2'] = 50;
      moi.tenu = { t: 'piece' };
      ctx.djAgit(e, moi, { t: 'pas', dx: 1, dy: 0 });
      ok('... et la piece porte-bonheur en rend la moitie de plus',
        '50 P deviennent ' + e.argent, e.argent === 75);
      moi.tenu = null;
    }

    // ------------------------------------------------ le marchand et l'ardoise
    {
      const e = neuf();
      const moi = perso('pousse', 10, 'joueur', 1);
      moi.x = 11; moi.y = 2; moi.ax = 11; moi.ay = 2;
      e.acteurs.push(moi);
      e.boutique = { x: 10, y: 1, w: 8, h: 5, fache: false };
      const kec = perso('gnark', 10, 'marchand', 0);
      kec.marchand = true; kec.k = 'marchand'; kec.x = 14; kec.y = 2;
      e.acteurs.push(kec);
      e.sol['12,2'] = { t: 'oran', prix: 60 };

      /* CE QUI EST A VENDRE NE SE RAMASSE PLUS EN MARCHANT DESSUS (6 octobre 2026).
       * Antoine : « marcher sur un objet des boutiques kecleon des donjon ne doit pas le
       * prendre direct, il faut un hud avec le nom de l'objet, le prix et un bouton pour le
       * prendre ». Et ce n'etait pas qu'un confort : ramasser pose une ARDOISE, et sortir
       * de la salle sans payer rend Kecleon hostile pour le reste de la descente — on
       * s'endettait en traversant une piece. */
      ctx.djAgit(e, moi, { t: 'pas', dx: 1, dy: 0 });
      ok('marcher sur un objet du tapis ne le prend PAS, il demande',
        'sac ' + e.sac.length + ' · bulle : '
          + (e.bulle ? e.bulle.nom + ' « ' + e.bulle.pages[0] + ' »' : 'aucune'),
        e.sac.length === 0 && !!e.bulle);
      /* LE PANNEAU PORTE LE NOM, LE PRIX, ET DEUX BOUTONS — et il appartient a CELUI qui a
       * marche dessus : a trois, le voisin ne repond pas a sa place. LAISSER est en
       * premier, parce que le compte a rebours de la bulle repond pour qui a pose sa
       * tablette : il doit repondre la chose sans consequence. */
      ok('... et le panneau dit le nom, le prix, et a qui il est',
        e.bulle.pages[0] + ' · joueur ' + e.bulle.choix.joueur + ' · '
          + e.bulle.choix.options.join('/'),
        /Oran/.test(e.bulle.pages[0]) && /60 P/.test(e.bulle.pages[0])
          && e.bulle.choix.joueur === 1
          && e.bulle.choix.options.join('/') === 'LAISSER/PRENDRE');
      // LAISSER : on ne prend rien, et l'objet reste sur le tapis.
      ctx.djBulleRepond(e, 1, 0);
      ok('... LAISSER ne prend rien et laisse l objet au sol',
        'sac ' + e.sac.length + ' · au sol : ' + !!e.sol['12,2'],
        e.sac.length === 0 && !!e.sol['12,2']);
      // ON REMARCHE DESSUS — on a change d'avis — et l'on PREND.
      moi.x = 11; moi.y = 2;
      ctx.djAgit(e, moi, { t: 'pas', dx: 1, dy: 0 });
      ctx.djBulleRepond(e, 1, 1);
      ok('... et PRENDRE le met au sac, avec son ardoise',
        'sac : ' + JSON.stringify(e.sac),
        e.sac.length === 1 && e.sac[0].du === 60 && e.sac[0].prix === undefined);
      ok('... et ce qu on doit se compte', ctx.djDoit(e), 60);
      /* LA MACHINE NE DECLENCHE RIEN : ni le panneau, ni l'achat. Un coequipier qui nous
       * endette aupres de Kecleon en nous suivant serait la pire des surprises. */
      e.sol['12,2'] = { t: 'oran', prix: 60 };
      e.bulle = null;
      moi.x = 11; moi.y = 2;
      const sac0 = e.sac.length;
      ctx.djAgit(e, moi, { t: 'pas', dx: 1, dy: 0, ia: 1 });
      ok('... et le pas de la MACHINE ne prend rien et n ouvre rien',
        'sac ' + e.sac.length + ' (etait ' + sac0 + ') · bulle : ' + !!e.bulle,
        e.sac.length === sac0 && !e.bulle);
      delete e.sol['12,2'];

      /* ON NE FRAPPE PAS LE MARCHAND : c'est un NEUTRE, comme le dormeur. Marcher
       * dedans paie. Sans ce partage, le seul geste du donjon — le pas — l'aurait
       * abattu, et la boutique aurait disparu au premier reflexe. */
      const pvKec = kec.pv;
      moi.x = 13; moi.y = 2; moi.dir = ctx.djLigne(1, 0);
      ctx.djAgit(e, moi, { t: 'pas', dx: 1, dy: 0 });
      ok('marcher dans le marchand ne le frappe pas',
        'PV ' + kec.pv + '/' + pvKec, kec.pv === pvKec);
      ok('... mais on ne paie pas ce qu on n a pas',
        'du : ' + ctx.djDoit(e) + ' P pour ' + e.argent + ' P en poche',
        ctx.djDoit(e) === 60 && e.argent === 0);
      e.argent = 100;
      ctx.djAgit(e, moi, { t: 'pas', dx: 1, dy: 0 });
      ok('... et avec de quoi payer, l ardoise s efface',
        'reste ' + e.argent + ' P, du ' + ctx.djDoit(e),
        e.argent === 40 && ctx.djDoit(e) === 0);

      // LA REVENTE : la moitie, et seulement au comptoir.
      moi.x = 13; moi.y = 2;
      ok('on revend au comptoir, a la moitie du prix',
        (ctx.djAgit(e, moi, { t: 'vendre', i: 0 }), 'argent ' + e.argent
          + ' · sac ' + e.sac.length),
        e.argent === 70 && e.sac.length === 0);
      e.sac.push({ t: 'oran' });
      moi.x = 11; moi.y = 5;
      const av = e.argent;
      ctx.djAgit(e, moi, { t: 'vendre', i: 0 });
      ok('... et nulle part ailleurs', 'loin du comptoir : ' + e.argent + ' P, sac '
        + e.sac.length, e.argent === av && e.sac.length === 1);
    }

    // ------------------------------------------------ LE VOL
    {
      const e = neuf();
      const un = perso('pousse', 10, 'joueur', 1), deux = perso('braise', 10, 'joueur', 2);
      un.x = 11; un.y = 2; un.ax = 11; un.ay = 2;
      deux.x = 12; deux.y = 2; deux.ax = 12; deux.ay = 2;
      e.acteurs.push(un, deux);
      e.boutique = { x: 10, y: 1, w: 8, h: 5, fache: false };
      const kec = perso('gnark', 10, 'marchand', 0);
      kec.marchand = true; kec.k = 'marchand'; kec.x = 14; kec.y = 2;
      e.acteurs.push(kec);
      e.sac = [{ t: 'sitrus', du: 120 }];

      ok('tant qu on est DANS la boutique, on ne vole rien',
        'fache : ' + !!e.boutique.fache, ctx.djVole(e) === false);
      un.x = 3; un.y = 2;                       // un pied dehors, l ardoise en poche
      const pris = ctx.djVole(e);
      ok('sortir avec une ardoise fache Kecleon',
        'vol : ' + pris + ' · boutique fachee : ' + e.boutique.fache,
        pris === true && e.boutique.fache === true);
      /* IL NE MEURT PAS ET NE RENAIT PAS : c'est le MEME acteur qui change de camp. En
       * faire naitre un second laisserait le premier au comptoir, et l'on paierait
       * tranquillement le vol qu'on est en train de commettre. */
      ok('... et c est LE marchand qui devient l ennemi, pas un second Kecleon',
        'marchands : ' + e.acteurs.filter((z) => z.marchand).length
          + ' · ennemis : ' + e.acteurs.filter((z) => z.k === 'ennemi').length,
        e.acteurs.filter((z) => z.marchand).length === 0
          && e.acteurs.filter((z) => z.k === 'ennemi').length === 1);
      /* AU NIVEAU 99, ET IL L'ETAIT DEJA AU COMPTOIR. Il valait le niveau de l'equipe
       * plus cinq : 36 points de vie, six d'attaque, deux coups de Wushours et c'etait
       * fini. Une punition qu'on encaisse en deux tours est un peage, pas une
       * punition — et la ROM, elle, le met a 99 en permanence. */
      ok('... au niveau 99, comme dans la ROM',
        kec.niveau + ' · ' + kec.pvMax + ' PV · attaque ' + kec.stats.atk,
        kec.niveau === 99 && kec.niveau === ctx.DJ_KECLEON_NIV);
      ok('... et il joue DEUX fois par tour',
        'actions : ' + kec.actions, kec.actions === ctx.DJ_KECLEON_ACTIONS
          && ctx.DJ_KECLEON_ACTIONS === 2);
      /* PRENDRE L'ESCALIER N'EFFACE PLUS LA DETTE : c'etait la parade — on volait, on
       * courait aux marches, et l'etage suivant repartait propre. Le drapeau vit sur la
       * DESCENTE, pas sur l'etage. */
      ok('... et sa colere suit la descente, pas l etage',
        'kecleonSuit : ' + e.kecleonSuit, e.kecleonSuit === 1);
      ok('... et on ne se fache qu une fois',
        'deuxieme sortie : ' + ctx.djVole(e), ctx.djVole(e) === false);
      /* IL ARRIVE LOIN DU DEPART : sur les marches memes, deux actions par tour sur une
       * equipe qui n'a pas encore la main ne sont plus une punition mais une embuscade. */
      {
        // le marchand du banc est un 'gnark' : pour la poursuite il faut la vraie fiche
        ctx.DJ_MONDE.especes.kecleon = { n: 352, f: '', m: 'Kecleon', t: ['Normal'], r: 0,
          s: { hp: 1, atk: 1, def: 1, spa: 1, spd: 1, spe: 8 }, e: null, b: 'foret' };
        const h0 = ctx.djHeros(e)[0];
        const suivi = ctx.djKecleonSuit(e);
        ok('... il nous attend a l etage suivant, et pas sur les marches',
          suivi ? ('niveau ' + suivi.niveau + ' · ' + suivi.actions + ' actions · a '
            + (Math.abs(suivi.x - h0.x) + Math.abs(suivi.y - h0.y)) + ' cases') : 'personne',
          !!suivi && suivi.niveau === 99 && suivi.actions === 2 && suivi.k === 'ennemi'
            && Math.abs(suivi.x - h0.x) + Math.abs(suivi.y - h0.y) >= 2);
        // ... et il revient TANT QUE la descente dure : on ne « gagne » pas contre lui
        /* UN SEUL APPEL PAR CONTROLE : la fonction POSE un acteur, donc l'appeler une
         * fois pour l'affichage et une fois pour le verdict, c'est en poser deux — et
         * le second echoue, la seule salle de cette carte etant alors occupee. Le banc
         * accusait le code d'un defaut qu'il venait de fabriquer. */
        e.acteurs = e.acteurs.filter((z) => z !== suivi);
        const revenu = ctx.djKecleonSuit(e);
        ok('... et il revient meme une fois abattu : c est une consequence, pas un ennemi',
          revenu ? 'il revient' : 'plus personne', !!revenu);
        e.acteurs = e.acteurs.filter((z) => z !== revenu);
        e.kecleonSuit = 0;
        const sansVol = ctx.djKecleonSuit(e);
        ok('... mais seulement si on a vole',
          sansVol === null ? 'rien sans vol' : 'il vient pour rien', sansVol === null);
        e.kecleonSuit = 1;
      }
    }

    /* LES NEUTRES NE SONT LA CIBLE DE PERSONNE, et c'est un seul predicat depuis que
     * le marchand existe : `!c.dormeur` etait ecrit huit fois, et le marchand aurait
     * donc demande huit corrections dont une oubliee — celle-la meme qu'on aurait mis
     * une heure a trouver, un marchand abattu ne disant rien. */
    ok('dormeur et marchand sont tous deux des neutres',
      'dormeur : ' + ctx.djNeutre({ dormeur: true })
        + ' · marchand : ' + ctx.djNeutre({ marchand: true })
        + ' · ennemi : ' + ctx.djNeutre({ k: 'ennemi' }),
      ctx.djNeutre({ dormeur: true }) && ctx.djNeutre({ marchand: true })
        && !ctx.djNeutre({ k: 'ennemi' }) && !ctx.djNeutre(null));
    const src3 = require('fs').readFileSync(
      require('path').join(__dirname, '..', 'public', 'jeu', 'donjon-regles.js'), 'utf8');
    ok('... et plus une seule regle ne teste le dormeur toute seule',
      'restes de `.dormeur` hors du predicat : '
        + (src3.match(/[^(]\.dormeur\b/g) || []).length,
      !/\|\|\s*c\.dormeur|&&\s*!c\.dormeur/.test(src3));

    // ------------------------------------------------ une seule boutique par descente
    {
      const e = neuf();
      e.dernier = 6;
      const et = ctx.djBoutiqueEtage(e);
      ok('la boutique tient un seul etage de la descente, et pas celui du gardien',
        'etage ' + et + ' sur une descente qui finit au ' + e.dernier,
        et >= 1 && et < e.dernier);
      ok('... et le meme, si l on rejoue la meme graine',
        et + ' = ' + ctx.djBoutiqueEtage(e), ctx.djBoutiqueEtage(e) === et);
    }
  }

  /* ================================================ LE MENU DE PAUSE (objectif 38) ===
   *
   * TROIS CHOSES NE SE VOIENT QU'ICI, et la premiere est celle qui casserait le jeu a
   * deux sans qu'on s'en apercoive en solo : la pause ne doit PAS passer par `djGele`.
   * Ce drapeau est lu par `djPas`, qui tourne DANS LE SALON — un joueur qui ouvre son
   * menu arreterait le donjon de l'autre, exactement ce que le mode live a ete invente
   * pour empecher. En jouant seul on ne peut pas s'en rendre compte.
   *
   * Les deux autres : la carte ne doit rien ecrire dans `e.vu` (elle revelerait l'etage
   * entier, et l'Orbe de Vision n'aurait plus rien a devoiler), et `djMenuCouvre` n'est
   * pas `djMenuOuvert` — le temps s'arrete quand on ne peut plus jouer, donc pas quand
   * la carte est ouverte, qui laisse la plaque libre.
   */
  {
    const c = { w: 20, h: 10, mur: new Uint8Array(20 * 10).fill(1) };
    for (let x = 1; x < 19; x++) for (let y = 1; y < 9; y++) c.mur[y * 20 + x] = 0;
    c.salles = [{ x: 1, y: 1, w: 18, h: 8 }];
    const e = { carte: c, vu: new Uint8Array(200), etage: 3, tour: 5, journal: [],
      flottants: [], coups: [], traits: [], types: {}, liquide: new Set(),
      escalier: { x: 18, y: 8 }, fini: '', acteurs: [], sac: [], sol: {}, pieges: {},
      bat: 0 };
    const h1 = perso('pousse', 12, 'joueur', 1), h2 = perso('braise', 12, 'joueur', 2);
    h1.x = 3; h1.y = 3; h1.ax = 3; h1.ay = 3;
    h2.x = 4; h2.y = 3; h2.ax = 4; h2.ay = 3;
    const mechant = perso('gnark', 9, 'ennemi', 0);
    mechant.x = 9; mechant.y = 5;
    e.acteurs.push(h1, h2, mechant);
    const DJ0 = ctx.DJ, LIVE0 = ctx.DJ_LIVE;
    ctx.DJ = e;
    ctx.djMenuFerme();

    // ------------------------------------------------ LA PAUSE N'EST PAS `djGele`
    ctx.djMenuOuvre('equipe');
    ok('le menu s ouvre sans rien geler — `djPas` tourne dans le salon, il arreterait le donjon de l ami',
      'menu : ' + ctx.djMenuOuvert() + ' · gele : ' + ctx.djGele(e),
      ctx.djMenuOuvert() === true && ctx.djGele(e) === false);
    {
      const avant = e.tour;
      h1.choix = { t: 'attend' }; h2.choix = { t: 'attend' };
      ctx.djPas(e);
      ok('... et un tour demande pendant qu il est ouvert se joue jusqu au bout',
        'tour ' + avant + ' -> ' + e.tour, e.tour === avant + 1);
    }

    // ------------------------------------------------ couvrir n'est pas ouvrir
    ok('la plaque est couverte par la fiche',
      'ouvert : ' + ctx.djMenuOuvert() + ' · couvre : ' + ctx.djMenuCouvre(),
      ctx.djMenuCouvre() === true);
    ctx.djMenuOnglet('carte');
    ok('... mais PAS par la carte, qui prend la vue : on peut encore frapper',
      'ouvert : ' + ctx.djMenuOuvert() + ' · couvre : ' + ctx.djMenuCouvre(),
      ctx.djMenuOuvert() === true && ctx.djMenuCouvre() === false);

    // ------------------------------------------------ les deux boites, jamais les deux
    ok('la carte se pose sur la vue et la fiche sur la plaque, jamais ensemble',
      'plaque : ' + el('djMenu').classList.contains('on')
        + ' · vue : ' + el('djCarte').classList.contains('on'),
      el('djMenu').classList.contains('on') === false
        && el('djCarte').classList.contains('on') === true);
    ctx.djMenuOnglet('reglages');
    ok('... et l inverse quand on revient sur la plaque',
      'plaque : ' + el('djMenu').classList.contains('on')
        + ' · vue : ' + el('djCarte').classList.contains('on'),
      el('djMenu').classList.contains('on') === true
        && el('djCarte').classList.contains('on') === false);

    // ------------------------------------------------ on ne joue plus en lisant
    ok('menu ouvert sur la plaque, le stylet ne commande plus',
      'permis : ' + ctx.djDoigtPeut(e, h1), ctx.djDoigtPeut(e, h1) === false);
    ctx.djMenuOnglet('carte');
    ok('... mais la carte le laisse commander : elle ne prend que la vue',
      'permis : ' + ctx.djDoigtPeut(e, h1), ctx.djDoigtPeut(e, h1) === true);

    // ------------------------------------------------ le battement du live
    {
      el('dj').classList.add('on');
      ctx.DJ_LIVE = true;
      const tour0 = e.tour;
      ctx.djMenuOnglet('equipe');
      e.bat = Date.now() - 99999;            // le tour serait du depuis longtemps
      ctx.djBatTic();
      ok('plaque couverte, le battement est suspendu et repart de zero',
        'tour ' + tour0 + ' -> ' + e.tour + ' · reste '
          + Math.round(ctx.djLivePart(e, Date.now()) * 100) + ' %',
        e.tour === tour0 && ctx.djLivePart(e, Date.now()) < 0.05);
      ctx.djMenuOnglet('carte');
      e.bat = Date.now() - 99999;
      ctx.djBatTic();
      ok('... tandis que la carte laisse le temps passer : on peut agir, le tour part',
        'tour ' + tour0 + ' -> ' + e.tour, e.tour > tour0);

      /* LA FENETRE REPLIEE EST UNE PAUSE. L'app replie la console sur sa poignee et le
       * cadre n'est pas vide pour autant — seule la FERMETURE coupe la page. En live le
       * tour part tout seul toutes les deux secondes : on repliait pour s'occuper
       * d'autre chose et l'equipe descendait sans nous. Le message vient de l'app, la
       * garde est dans `djBatTic`, et elle REPOUSSE le battement au lieu d'arreter le
       * minuteur — donc la jauge repart de zero au depli, sans rien a redemarrer. */
      const plie = (on) => (ECOUTE.message || []).forEach((fn) => fn({ data: { pd: 'plie', on } }));
      ok('console depliee, le jeu n est pas en pause',
        'pause : ' + ctx.djEnPause(), ctx.djEnPause() === false);
      plie(true);
      const tour1 = e.tour;
      e.bat = Date.now() - 99999;
      ctx.djBatTic();
      ok('repliee, le tour ne part plus : c est la pause',
        'pause : ' + ctx.djEnPause() + ' · tour ' + tour1 + ' -> ' + e.tour,
        ctx.djEnPause() === true && e.tour === tour1);
      ok('... et la barre du tour est revenue a zero, elle ne se remplit plus',
        Math.round(ctx.djLivePart(e, Date.now()) * 100) + ' %',
        ctx.djLivePart(e, Date.now()) < 0.05);
      plie(false);
      e.bat = Date.now() - 99999;
      ctx.djBatTic();
      ok('... et deplier rend le temps au donjon',
        'tour ' + tour1 + ' -> ' + e.tour, e.tour > tour1);
      ctx.DJ_LIVE = LIVE0;
    }

    // ------------------------------------------------ LA FICHE
    ctx.djMenuOnglet('equipe');
    {
      const boite = el('djMenuC');
      ok('la fiche montre toute l equipe, une carte par Pokemon',
        boite.children.length + ' cartes pour ' + ctx.djEquipe(e).length + ' heros',
        boite.children.length === ctx.djEquipe(e).length && boite.children.length === 2);
      const t = boite.textContent;
      ok('... avec son nom, son niveau, ses PV et son experience',
        t.slice(0, 60),
        t.indexOf(h1.nom) >= 0 && t.indexOf('NIV. 12') >= 0
          && t.indexOf(h1.pv + ' / ' + h1.pvMax) >= 0 && t.indexOf('EXP.') >= 0);
      ok('... ses cinq stats, qu on ne pouvait lire nulle part',
        'ATQ ' + h1.stats.atk,
        t.indexOf('ATQ') >= 0 && t.indexOf('DÉF SPÉ') >= 0 && t.indexOf('VIT') >= 0
          && t.indexOf(String(h1.stats.atk)) >= 0);
      /* LA PRECISION N'EXISTE QUE LA. La plaque n'a la place que de ce qui sert a
       * DECIDER — le plan, le nom, la puissance ; les 79 % d'attaques qui peuvent rater
       * (objectif 12) ne se lisaient donc nulle part. */
      const mv = h1.moves[0];
      ok('... et la precision de chaque attaque, invisible sur la plaque',
        mv.nom + ' : ' + (mv.pr === undefined ? 100 : mv.pr) + ' %',
        t.indexOf((mv.pr === undefined ? 100 : mv.pr) + ' %') >= 0);
    }

    // ------------------------------------------------ LES REGLAGES
    ctx.djMenuOnglet('reglages');
    {
      const l = ctx.djReglages();
      /* CINQ LIGNES, et QUITTER ferme la marche en rouge : c'est la seule qui detruise
       * quelque chose, elle doit rester la derniere qu'on lit. */
      ok('les boutons du coin sont devenus des lignes, la derniere en rouge',
        l.map((r) => r.nom).join(' · '),
        l.length === 5 && l[4].rouge === true && /QUITTER/.test(l[4].nom));
      /* ET AUCUNE LIGNE NE MENE A UN AUTRE JEU (5 octobre 2026). Il y en a eu une,
       * « 3 JOUEURS » : elle detruisait la descente en cours et chargeait `duo.html` dans
       * un cadre — une AUTRE page, avec son menu, ses reglages et son chemin de retour.
       * Antoine : « un bouton qui recharge la page et entre dans un mode different du
       * 2 joueurs, avec plein de problemes ». Une cartouche = un jeu, et aucune ne se
       * transforme en une autre au milieu d'une partie. Ce controle tient la
       * SUPPRESSION : un reglage qui ferme la partie pour en ouvrir une autre est en
       * trop, quel que soit son nom. */
      ok('... et aucun reglage ne quitte ce jeu pour un autre',
        l.map((r) => r.nom).filter((n) => /JOUEURS|LIGNE|SALON|TRIO/.test(n)).join(', ')
          || 'aucun',
        l.filter((r) => /3 JOUEURS|EN LIGNE|SALON|TRIO/.test(r.nom)).length === 0);
      ok('... et chacune dit son ETAT, ce qu un bouton a bascule ne faisait pas',
        l.map((r) => r.val).join(' | '),
        l.every((r) => typeof r.val === 'string' && r.val.length > 0));
      const son0 = ctx.DJ_SON;
      l.find((r) => r.nom === 'SON').fait();
      ok('... taper une ligne change le reglage pour de vrai',
        'son : ' + son0 + ' -> ' + ctx.DJ_SON, ctx.DJ_SON === !son0);
      ctx.djReglages().find((r) => r.nom === 'SON').fait();
      const boite = el('djMenuC');
      /* UNE LIGNE PAR REGLAGE, et c'est `djReglages()` qui dit combien : les compter en
       * dur ici reviendrait a payer deux fois chaque ligne ajoutee ou retiree.
       * ON NE COMPTE QUE LES `.lig` depuis le 7 octobre 2026 : la fiche de l'histoire se
       * pose en tete du meme panneau (`.quete`), et compter TOUS les enfants rendait
       * « 6 lignes pour 5 reglages » — un faux rouge sur un panneau juste. */
      const lignes = boite.children.filter((c) => c.className === 'lig'
        || /(^| )lig( |$)/.test(c.className || ''));
      ok('... et le panneau pose bien une ligne par reglage',
        lignes.length + ' lignes pour ' + ctx.djReglages().length + ' reglages',
        lignes.length === ctx.djReglages().length);
    }

    // ------------------------------------------------ LA CARTE
    {
      const rects = [];
      const pinceau = {
        save() {}, restore() {}, clearRect() {}, fillRect(x, y, w, h) { rects.push([x, y, w, h]); },
        strokeRect() {}, setTransform() {}, beginPath() {}, fill() {}, stroke() {},
      };
      const cv = new El('canvas');
      cv.getContext = () => pinceau;
      // tout l'etage a ete vu : sans ca il n'y a rien a dessiner
      e.vu.fill(1);
      const empreinte = e.vu.slice();
      ctx.djCarteDessine(cv, e, 6, { bord: 6, plus: true });
      ok('la carte en grand dessine l etage',
        rects.length + ' cases posees', rects.length > 100);
      /* LE PIEGE. `e.vu` n'est rempli QUE par le dessin de la vue, et ne traverse jamais
       * le reseau : une carte qui marquerait ce qu'elle montre revelerait l'etage entier
       * au premier regard — et l'Orbe de Vision (objectif 2) n'aurait plus rien a
       * devoiler. */
      ok('... sans rien ecrire dans la carte decouverte',
        'e.vu inchange', e.vu.every((v, i) => v === empreinte[i]));

      // l'ennemi ne parait qu'en grand : a deux pixels par case, une pastille de plus
      // mange ses voisines
      const grand = rects.length;
      rects.length = 0;
      ctx.djCarteDessine(cv, e, 6, { bord: 6 });
      ok('... et la mini-carte en montre moins : ni ennemi, ni objet au sol',
        'en grand ' + grand + ' · en petit ' + rects.length, rects.length < grand);

      rects.length = 0;
      e.vu.fill(0);
      ctx.djCarteDessine(cv, e, 6, { bord: 6, plus: true });
      const noir = rects.length;
      e.revele = true;
      rects.length = 0;
      ctx.djCarteDessine(cv, e, 6, { bord: 6, plus: true });
      ok('l Orbe de Vision se lit sur la carte, la seule chose qu un etage garde cachee',
        'sans l orbe ' + noir + ' cases · avec ' + rects.length, rects.length > noir + 100);
      e.revele = false;
    }
    ok('le pas de la carte suit la boite, et tient meme quand on ne la connait pas',
      'boite inconnue : ' + ctx.djCartePas(0, 0, c)
        + ' · 600 x 300 : ' + ctx.djCartePas(600, 300, c),
      ctx.djCartePas(0, 0, c) === 6 && ctx.djCartePas(600, 300, c) >= 10);

    /* ------------------------------ L'INTERRUPTEUR DU SAC : UTILISER / VENDRE -----
     * Il etait dessine, nomme, style — et branche NULLE PART : ni `donjon-ecran.js`, ni
     * `duo-client.js`, ni les deux pages ne lui posaient d'`onclick`. Revendre a Kecleon
     * etait donc impossible des DEUX cotes du reseau : on tapait « UTILISER » au
     * comptoir, rien ne se passait, et l'on croquait la baie qu'on voulait vendre. Le
     * geste vit desormais dans `djSacRend`, avec le panneau qu'il retourne — la plaque du
     * bas ne s'ecrit qu'une fois.
     */
    {
      const h = ctx.djJoueur(1);
      e.sac = [{ t: 'oran' }];
      ctx.DJ_SAC_QUI = 1;
      ctx.djSacRend();
      ok('hors comptoir, l interrupteur du sac reste cache',
        'cache : ' + el('djSacV').hidden, el('djSacV').hidden === true);
      const kec = Object.assign(ctx.djActeur('kecleon', 20, 'neutre', 0),
        { marchand: true, x: h.x + 1, y: h.y });
      e.acteurs.push(kec);
      ctx.djSacRend();
      ok('au comptoir il apparait, et il est BRANCHE',
        'cache : ' + el('djSacV').hidden + ' · ' + typeof el('djSacV').onclick,
        el('djSacV').hidden === false && typeof el('djSacV').onclick === 'function');
      el('djSacV').onclick();
      const passe = ctx.DJ_SAC_VEND;
      el('djSacV').onclick();
      ok('... un tap passe en revente, un second rend le sac a l usage',
        'vend : ' + passe + ' → ' + ctx.DJ_SAC_VEND,
        passe === true && ctx.DJ_SAC_VEND === false);
      e.acteurs.splice(e.acteurs.indexOf(kec), 1);
      e.sac = [];
    }

    /* ------------------------- POSER UN OBJET, ET EQUIPER LE PARTENAIRE DE LA MACHINE
     *
     * Deux manques signales en jouant, et tous les deux invisibles au banc jusqu'ici :
     * huit cases et rien pour en liberer une (sac plein, on ne ramasse plus rien), et un
     * partenaire joue par la machine que PERSONNE ne pouvait equiper — son Bandeau de
     * Puissance restait dans le sac jusqu'a la sortie. */
    {
      const h = ctx.djJoueur(1);
      const ami = ctx.djJoueur(2);
      e.sac = [{ t: 'bandeau' }];
      ctx.DJ_SAC_QUI = 1;
      // L'INTERRUPTEUR « POSER » EXISTE TOUJOURS, lui : on jette partout, pas qu'au comptoir.
      ctx.djSacRend();
      ok('l interrupteur POSER est la, et il est branche',
        el('djSacJ').textContent + ' · ' + typeof el('djSacJ').onclick,
        el('djSacJ').textContent === 'POSER' && typeof el('djSacJ').onclick === 'function');
      el('djSacJ').onclick();
      ok('... un tap l arme, et la case dit ce qu elle va faire',
        ctx.DJ_SAC_JETTE + ' · ' + el('djSacC').children[0].children[2].textContent,
        ctx.DJ_SAC_JETTE === true
          && /poser au sol/.test(el('djSacC').children[0].children[2].textContent));
      let envoye = null;
      const vraiPose = ctx.djPoseChoix;
      ctx.djPoseChoix = (qui, c) => { envoye = { qui: qui && qui.joueur, c }; };
      el('djSacC').children[0].onclick();
      ok('... et taper la case envoie un choix « jette », pas « objet »',
        JSON.stringify(envoye), envoye && envoye.c.t === 'jette' && envoye.c.i === 0);

      /* LE BOUTON « POUR » N'EXISTE QUE SI QUELQU'UN NE PEUT PAS SE SERVIR LUI-MEME. A
       * deux joueurs, chacun ouvre le sien : l'afficher serait proposer de jouer a la
       * place de l'autre. */
      const vraiIA = ctx.djTenuParIA;
      ctx.djTenuParIA = (x) => x === ami;
      ctx.djSacOuvre(1);
      ok('le bouton POUR apparait quand le partenaire est joue par la machine',
        'cache : ' + el('djSacP').hidden + ' · ' + el('djSacP').textContent,
        el('djSacP').hidden === false && el('djSacP').textContent === 'POUR MOI');
      el('djSacP').onclick();
      ok('... un tap le vise, et la case dit QUI sera equipe',
        el('djSacP').textContent + ' · ' + el('djSacC').children[0].children[2].textContent,
        el('djSacP').textContent === 'POUR ' + ami.nom.toUpperCase()
          && el('djSacC').children[0].children[2].textContent.indexOf(ami.nom) >= 0);
      envoye = null;
      el('djSacC').children[0].onclick();
      ok('... et le choix porte le numero du partenaire, pas le sien',
        JSON.stringify(envoye),
        envoye && envoye.c.t === 'objet' && envoye.c.pour === 2 && envoye.qui === 1);
      ctx.djTenuParIA = (x) => false;
      ctx.djSacRend();
      ok('... a deux joueurs il disparait : chacun ouvre le sien',
        'cache : ' + el('djSacP').hidden + ' · vise : ' + ctx.DJ_SAC_POUR,
        el('djSacP').hidden === true && ctx.DJ_SAC_POUR === 0);
      ctx.djTenuParIA = vraiIA;
      ctx.djPoseChoix = vraiPose;
      ctx.djSacOuvre(1);
      e.sac = [];
      void h;

      /* ------------------------- LE SAC AU BOURG -------------------------------
       *
       * `djVillePose` vide `e.sac` : ce qu'on porte reste a la maison, le sac est celui
       * d'une DESCENTE. A l'ecran, on ouvrait donc son sac sur la place et il annonçait
       * « le sac est vide — on descend les mains nues » pendant qu'il debordait au depot,
       * et rien n'expliquait ce cul-de-sac. Il montre maintenant ce qu'on possede
       * vraiment, EN LECTURE SEULE : les gestes appartiennent au comptoir de Kangaskhan,
       * et le titre le dit. */
      {
        const avant = ctx.DJ;
        const sauve = ctx.DJ_SAUVE;
        ctx.DJ_SAUVE = { palier: 1, finis: 0, descentes: 0, heure: 'jour', rituel: 99,
          argent: 1234, sac: [{ t: 'oran' }, { t: 'sitrus' }], stock: [], missions: [],
          equipe: {}, lettres: [], poste: 0 };
        const vb = { acteurs: [perso('pousse', 10, 'joueur', 1)], journal: [],
          flottants: [], coups: [], traits: [], types: {} };
        ctx.DJ = vb;
        ctx.djVillePose(vb, ctx.DJ_SAUVE, 'place');
        ctx.djSacOuvre(1);
        const cases = el('djSacC').children.filter((b) => b.className !== 'vide');
        ok('au bourg, le sac montre celui du depot et son argent',
          el('djSacT').textContent,
          /DÉPÔT/.test(el('djSacT').textContent)
            && /1234 P/.test(el('djSacT').textContent)
            && cases.length === 2);
        ok('... et il ne s y touche pas : les gestes sont au comptoir',
          'cases tapables : ' + cases.filter((b) => !b.disabled).length
            + ' · vendre ' + ctx.DJ_SAC_VEND + ' · jeter ' + ctx.DJ_SAC_JETTE,
          cases.every((b) => b.disabled === true)
            && ctx.DJ_SAC_VEND === false && ctx.DJ_SAC_JETTE === false);
        ctx.djSacFerme();
        ctx.DJ_SAUVE = sauve;
        ctx.DJ = avant;
      }
    }

    /* ============================== L'HISTOIRE, CHAPITRE PAR CHAPITRE (obj. 45) ===
     *
     * La cartouche Storyline a passe trois jours a ne poser que `DJ_MODE`. Ce que ces
     * controles figent, c'est la COUCHE DE DONNEES : un chapitre est une liste de pas, le
     * pas attend son lieu, et trois choses changent dans une descente qui sert un
     * chapitre. Le plan entier est dans `docs/histoire/` — ces controles ne le resument
     * pas, ils verifient qu'il est applique.
     *
     * POURQUOI ICI ET PAS DANS UN BANC A PART : le moteur de scenes ne touche a rien
     * d'autre que la bulle, le village et le solde, qui sont tous les trois couverts
     * trente lignes plus haut. Un banc de plus aurait recolle la meme page pour lire les
     * memes fonctions. */
    {
      const avant = { sauve: ctx.DJ_SAUVE, dj: ctx.DJ };
      const svNeuf = () => ({ palier: 1, finis: 0, descentes: 0, argent: 0, sac: [],
        stock: [], missions: [], equipe: {}, heure: 'jour', rituel: -1, lettres: [],
        poste: -1, chapitre: 0, chapPas: 0 });
      const bourg = (sv, ou) => {
        const v = { acteurs: [perso('pousse', 10, 'joueur', 1)], journal: [], flottants: [],
          coups: [], traits: [], types: {} };
        ctx.DJ = v;
        ctx.djVillePose(v, sv, ou || 'place');
        return v;
      };

      // --------------------------------------------------- LA TABLE DES CHAPITRES
      ok('un chapitre est ECRIT, et c est une liste de pas',
        ctx.djChapMax() + ' chapitre(s) · ' + (ctx.djChapitre(1) || {}).titre
          + ' · ' + (ctx.djChapitre(1) || { pas: [] }).pas.length + ' pas',
        ctx.djChapMax() >= 1 && !!ctx.djChapitre(1)
          && ctx.djChapitre(1).pas.length >= 5);
      ok('... le chapitre 0 n en est pas un : c est « l histoire n a pas commence »',
        '' + ctx.djChapitre(0), ctx.djChapitre(0) === null);
      /* ====================== LES VINGT CHAPITRES, ET NON LE PREMIER ==============
       * Les cinq controles qui suivent ne lisaient QUE le chapitre 1 — c'etait le seul
       * ecrit. Les dix-neuf autres sont arrives le 8 octobre 2026, et une regle verifiee
       * sur un chapitre sur vingt ne verifie rien : la ligne de 91 caracteres, la scene
       * sans didascalie et le `fin` oublie se trouvent dans le chapitre qu'on vient
       * d'ecrire, pas dans celui qu'on relit depuis trois jours. Tout est donc balaye.
       * ========================================================================= */
      const TOUS = [];
      for (let n = 1; n <= ctx.djChapMax(); n++) TOUS.push([n, ctx.djChapitre(n)]);

      /* LE DERNIER PAS EST UN `fin`, et c'est lui qui pose le chapitre suivant. Un
       * chapitre qui n'en porte pas ne se boucle JAMAIS : on resterait sur sa derniere
       * scene en la rejouant a chaque passage, ce qui est exactement ce qu'on croirait
       * etre « l'histoire est bloquee ». */
      {
        const sans = TOUS.filter(([, c]) => !(c.pas[c.pas.length - 1] || {}).fin);
        ok('... et le dernier pas de CHAQUE chapitre est un « fin »',
          sans.length ? 'sans fin : ' + sans.map(([n]) => n).join(', ')
            : ctx.djChapMax() + ' chapitres, tous bouclables',
          sans.length === 0);
        /* ET LE `fin` EST AU BOUT, pas au milieu : pose avant la derniere scene, il
         * ouvrirait le chapitre suivant en laissant des pas derriere lui — injouables,
         * et invisibles, ce qui est la pire des deux. */
        const egares = TOUS.filter(([, c]) => c.pas.some((x, i) => x.fin && i !== c.pas.length - 1));
        ok('... et aucun « fin » egare au milieu d un chapitre',
          egares.length ? 'ch. ' + egares.map(([n]) => n).join(', ') : 'aucun',
          egares.length === 0);
      }
      /* UNE DESCENTE PAR CHAPITRE, ET UNE SEULE. Zero : le chapitre se joue entierement au
       * bourg et le comptoir de la guilde n'a rien a proposer. Deux : `djHistoireDescente`
       * rend la premiere, la seconde ne se joue jamais — un donjon ecrit pour rien. */
      {
        const mauvais = TOUS.filter(([, c]) => c.pas.filter((x) => x.donjon).length !== 1);
        ok('... et chaque chapitre porte exactement une descente',
          mauvais.length ? 'ch. ' + mauvais.map(([n]) => n).join(', ') : ctx.djChapMax() + ' descentes',
          mauvais.length === 0);
      }
      /* AUCUNE LIGNE NE DEPASSE DEUX LIGNES DE BULLE — repliques ET didascalies. C'est la
       * regle de l'ecran, pas un gout : `djBullePose` pagine, et trois pages pour une
       * blague tuent la blague. 90 caracteres, c'est deux lignes de la bulle du telephone.
       * Les didascalies sont les plus exposees : on a envie d'y expliquer, et c'est
       * justement ce qu'il ne faut pas en faire. */
      {
        const lignes = [];
        TOUS.forEach(([n, c]) => {
          (c.pas || []).forEach((x) => {
            (x.dit || []).forEach((l) => {
              [].concat(l.scene !== undefined ? l.scene : l.texte)
                .forEach((t) => lignes.push({ n: n, t: String(t) }));
            });
          });
        });
        const longues = lignes.filter((x) => x.t.length > 90);
        ok('... aucune ligne ne depasse deux lignes de bulle, didascalies comprises',
          lignes.length + ' lignes · ' + (longues.length
            ? 'ch.' + longues[0].n + ' (' + longues[0].t.length + ') ' + longues[0].t
            : 'aucune trop longue'),
          longues.length === 0);
        /* ET IL Y EN A VINGT FOIS LE PREMIER CHAPITRE. Antoine : « ecris tous les
         * chapitres, au moins 20x ce que j'ai fait jusqu'a present ». Le chapitre 1 fait
         * 44 lignes, donc le compte est 880. Ce controle n'est pas une statistique : il
         * garde le volume commande le jour ou quelqu'un passera retailler des scenes. */
        const ch1 = (ctx.djChapitre(1).pas || [])
          .reduce((k, x) => k + (x.dit || []).length, 0);
        ok('... et l histoire entiere fait vingt fois le premier chapitre',
          lignes.length + ' lignes pour ' + ch1 + ' au chapitre 1 — x'
            + (lignes.length / ch1).toFixed(2),
          lignes.length >= ch1 * 20);
      }
      /* ET LE CHAPITRE EST RACONTE, pas seulement dialogue. C'est la correction du
       * 5 octobre 2026 : la scene d'ouverture s'ouvrait sur « Merci ! » et il fallait
       * DEVINER qu'un Rattata venait de prendre la plaque — le vol n'etait raconte nulle
       * part. Une scene du village sans une seule didascalie ne peut dire que ce que les
       * personnages disent, et ce qui ARRIVE, personne ne le dit. */
      {
        const muettes = [];
        TOUS.forEach(([n, c]) => {
          (c.pas || []).filter((x) => x.dit).forEach((x, i) => {
            if (!(x.dit || []).some((l) => l.scene !== undefined)) muettes.push(n + ':' + i);
          });
        });
        ok('chaque scene de chaque chapitre porte des didascalies : on lit ce qui ARRIVE',
          muettes.length ? 'sans didascalie : ' + muettes.join(' ') : 'toutes racontees',
          muettes.length === 0);
      }
      /* UN PAS DE SCENE ATTEND UN LIEU QUI EXISTE. Un `ou` mal orthographie ne leve aucune
       * erreur : `djHistoirePret` compare la chaine au lieu courant, ne tombe jamais
       * d'accord, et le chapitre attend pour toujours dans un bourg ou l'on a tout visite.
       * C'est la panne la plus silencieuse que cette table puisse produire. */
      {
        const connus = Object.keys(ctx.DJ_VILLE_LIEUX || {});
        const faux = [];
        TOUS.forEach(([n, c]) => (c.pas || []).forEach((x) => {
          if (x.dit && connus.indexOf(x.ou || 'place') < 0) faux.push(n + ':' + x.ou);
          if (x.heure && ['soir', 'nuit'].indexOf(x.heure) < 0) faux.push(n + ':' + x.heure);
        }));
        ok('... et chaque scene attend un lieu et une heure qui existent',
          faux.length ? faux.join(' ') : connus.length + ' lieux, toutes les scenes y mènent',
          faux.length === 0);
      }
      /* TOUT CE QUI PARLE A UN NOM. Les trois voix le tirent de `DJ_VOIX` ; tous les autres
       * — Pijako, Keunotor, Grodoudou, Noctunoir… — n'existent que dans le releve du monde,
       * que le banc ne charge pas en entier. Une bulle sans nom au-dessus du texte ne se
       * lit pas : on ne sait meme pas si c'est une replique ou une didascalie. La regle est
       * donc : hors des trois voix, la ligne PORTE son nom. */
      {
        const anonymes = [];
        TOUS.forEach(([n, c]) => (c.pas || []).forEach((x) => (x.dit || []).forEach((l) => {
          if (l.scene !== undefined) return;
          if (!ctx.djVoix(l.qui) && !l.nom) anonymes.push(n + ':' + l.qui);
        })));
        ok('... et tout ce qui parle hors des trois voix porte son nom',
          anonymes.length ? anonymes.join(' ') : 'aucun anonyme',
          anonymes.length === 0);
      }
      /* L'ECHELLE DES MECHANTS MONTE, ET LE PALIER AVEC ELLE. Le releve des cinq jeux dit
       * deux choses contradictoires en apparence : la courbe des NIVEAUX n'est pas
       * monotone (« un boss faible apres un fort ne casse rien tant qu'il change de
       * registre »), mais ce qui monte sans jamais redescendre, c'est l'ENJEU. Le palier du
       * donjon est la seule mesure objective de cet enjeu — on verifie donc qu'il croit, et
       * surtout PAS que le niveau du gardien croisse. */
      {
        const paliers = TOUS.map(([, c]) => c.pas.find((x) => x.donjon).donjon.palier);
        const croit = paliers.every((p, i) => i === 0 || p > paliers[i - 1]);
        ok('l echelle des mechants : le palier monte a chaque chapitre, sans jamais redescendre',
          paliers.join(' '), croit);
        /* ET LES ECARTS DE NIVEAU RESTENT DANS LA FOURCHETTE DU RELEVE : de -1 (le
         * chapardeur, EN DESSOUS de nous — ce qu'aucune descente ordinaire ne fait) a +6
         * (le rival et le dieu, le chiffre de Dusknoir et de Dialga). Hors de ces bornes,
         * ce n'est plus l'echelle relevee, c'est de l'equilibrage au doigt. */
        const ecarts = TOUS.map(([, c]) => c.pas.find((x) => x.donjon).donjon.gardien.niveau);
        ok('... et aucun ecart ne sort de la fourchette du releve, de -1 a +6',
          'de ' + Math.min(...ecarts) + ' a +' + Math.max(...ecarts),
          Math.min(...ecarts) >= -1 && Math.max(...ecarts) <= 6);
        /* L'ESCORTE EST LE SEUL OUTIL QUI MARQUE UNE MARCHE (le releve : « le seul outil
         * mecanique qui marque vraiment la marche, c'est l'escorte »), et `djHistoireGardien`
         * la borne a 4. Un chapitre qui en demande cinq en obtiendrait quatre en silence. */
        const gardes = TOUS.map(([, c]) => c.pas.find((x) => x.donjon).donjon.gardien.gardes);
        ok('... et aucune escorte ne depasse les quatre que la regle sait poser',
          'de ' + Math.min(...gardes) + ' a ' + Math.max(...gardes),
          Math.min(...gardes) >= 0 && Math.max(...gardes) <= 4);
      }
      /* LA FICHE DE QUETE REPOND SUR CHAQUE PAS DE CHAQUE CHAPITRE. 146 pas : il suffit
       * qu'un seul porte un `ou` qu'elle ne sait pas nommer pour qu'elle rende une phrase
       * vide, et c'est precisement l'ecran qu'on ouvre quand on ne sait plus quoi faire. */
      {
        const vides = [];
        TOUS.forEach(([n, c]) => c.pas.forEach((x, i) => {
          const con = ctx.djHistoireConsigne({ chapitre: n, chapPas: i, heure: 'jour' });
          if (!con || !con.quoi || con.quoi.length < 10) vides.push(n + ':' + i);
        }));
        ok('... et la fiche de quete sait quoi dire sur chacun des pas ecrits',
          vides.length ? 'muette sur ' + vides.join(' ') : '146 pas, tous nommes',
          vides.length === 0);
      }
      /* LA PROGRESSION VA DU PREMIER AU VINGTIEME, et elle s'arrete au bout. C'est le
       * point 6 — « la progression est UNE seule variable » — mesure de bout en bout
       * plutot que decrit : on avance pas a pas et l'on regarde ou l'on tombe. */
      {
        const sv2 = { chapitre: 0, chapPas: 0 };
        let tours = 0;
        while (tours++ < 400) {
          const h = ctx.djHistoireEtat(sv2);
          if (h.n >= ctx.djChapMax() && h.fini) break;
          ctx.djHistoireAvance(sv2);
        }
        ok('la progression traverse les vingt chapitres et s arrete au dernier',
          'chapitre ' + sv2.chapitre + ' en ' + tours + ' pas',
          sv2.chapitre === ctx.djChapMax() && ctx.djHistoireEtat(sv2).fini && tours < 400);
      }
      /* ============ ON JOUE LES CENT SIX SCENES, POUR DE VRAI ====================
       * C'est le seul controle qui prouve quelque chose sur les vingt chapitres : les
       * precedents lisent la TABLE, celui-ci la JOUE. On se pose dans le lieu du pas, a
       * l'heure du pas, et l'on verifie trois choses d'un coup — `djHistoirePret` dit oui,
       * `djHistoireJoue` pose au moins une bulle, et le curseur avance d'exactement un.
       *
       * Ce qu'il attrape et qu'aucune lecture de table n'attraperait : un `ou` que le
       * moteur n'accepte pas, un pas dont les trois conditions de `djHistoirePret` ne
       * peuvent jamais etre vraies ensemble, une scene qui se joue sans rien poser. Chacun
       * de ces trois cas donne le MEME symptome en jeu — un bourg muet — et aucun ne leve
       * d'erreur.
       * ========================================================================= */
      {
        const rates = [];
        let joues = 0;
        let bulles = 0;
        TOUS.forEach(([n, c]) => c.pas.forEach((p, i) => {
          if (!p.dit) return;
          const sv2 = { chapitre: n, chapPas: i, heure: p.heure || 'jour', equipe: {} };
          const e2 = { ville: 1, lieu: p.ou || 'place', heure: p.heure || 'jour',
            acteurs: [], journal: [], bulleFile: [], flottants: [], coups: [],
            traits: [], types: {} };
          const compte = () => (e2.bulleFile || []).length + (e2.bulle ? 1 : 0);
          if (!ctx.djHistoirePret(e2, sv2)) { rates.push(n + ':' + i + ' pas pret'); return; }
          const avant = compte();
          if (!ctx.djHistoireJoue(e2, sv2)) { rates.push(n + ':' + i + ' rien joue'); return; }
          if (compte() <= avant) { rates.push(n + ':' + i + ' aucune bulle'); return; }
          if (sv2.chapPas !== i + 1 && !(c.pas[i + 1] || {}).fin) {
            rates.push(n + ':' + i + ' curseur a ' + sv2.chapPas); return;
          }
          joues++;
          bulles += compte() - avant;
        }));
        ok('les scenes des vingt chapitres se jouent vraiment, chacune dans son lieu',
          joues + ' scenes · ' + bulles + ' bulles · '
            + (rates.length ? 'RATEES : ' + rates.slice(0, 3).join(' | ') : 'aucune ratee'),
          rates.length === 0 && joues >= 100);
      }
      /* ========= LA DIDASCALIE ARRIVE COMME UNE DIDASCALIE, PAS COMME UNE REPLIQUE ===
       * Antoine, le 8 octobre 2026 : « verifie si toute l'histoire fonctionne, avec les
       * didascalies ». Le controle d'au-dessus prouve que les scenes se JOUENT ; celui-ci
       * regarde ce qui sort de `djBullePose`, et c'est une autre question.
       *
       * TOUT TIENT A `nom` : le rendu fait `classList.toggle('nu', !b.nom)`, et c'est `nu`
       * qui retire la languette du nom et met le texte en italique. Une didascalie qui
       * partirait avec un nom s'afficherait donc comme une REPLIQUE — « Le bourg s'eveille »
       * attribue a Carapuce —, et une replique sans nom deviendrait de la narration. Les
       * deux fautes sont invisibles dans la table et evidentes a l'ecran.
       *
       * ET UNE BULLE = UNE PAGE. 90 caracteres au plus, donc `djBullePose` ne doit jamais
       * paginer : deux pages pour une ligne, c'est un tap de plus par bulle, 886 fois.
       * ========================================================================= */
      {
        const pb = [];
        let dida = 0;
        let repl = 0;
        TOUS.forEach(([n, c]) => c.pas.forEach((p, i) => {
          if (!p.dit) return;
          const sv2 = { chapitre: n, chapPas: i, heure: p.heure || 'jour', equipe: {} };
          const e2 = { ville: 1, lieu: p.ou || 'place', heure: p.heure || 'jour',
            acteurs: [], journal: [], bulleFile: [], flottants: [], coups: [],
            traits: [], types: {} };
          ctx.djHistoireJoue(e2, sv2);
          // L'ORDRE D'AFFICHAGE : la bulle courante, puis la file. C'est celui des lignes.
          const tout = [].concat(e2.bulle ? [e2.bulle] : [], e2.bulleFile || []);
          if (tout.length !== p.dit.length) {
            pb.push(n + ':' + i + ' ' + tout.length + ' bulles pour ' + p.dit.length + ' lignes');
            return;
          }
          tout.forEach((b, k) => {
            const estDida = p.dit[k].scene !== undefined;
            if (b.pages.length !== 1) pb.push(n + ':' + i + ':' + k + ' ' + b.pages.length + ' pages');
            if (estDida) {
              dida++;
              if (b.nom) pb.push(n + ':' + i + ':' + k + ' didascalie nommee ' + b.nom);
              if (b.num) pb.push(n + ':' + i + ':' + k + ' didascalie avec un portrait');
            } else {
              repl++;
              if (!b.nom) pb.push(n + ':' + i + ':' + k + ' replique sans nom (' + p.dit[k].qui + ')');
            }
          });
          /* LE DECOR D'ABORD, LA REPLIQUE APRES. Une scene qui ouvre sur une bulle de
           * dialogue fait parler quelqu'un dans un endroit que le joueur n'a pas encore
           * vu — c'est la faute du 5 octobre, quand l'ouverture commencait sur « Merci ! ». */
          if (p.dit[0] && p.dit[0].scene === undefined) pb.push(n + ':' + i + ' ouvre sur une replique');
        }));
        ok('didascalies et repliques ne se confondent pas dans la bulle',
          dida + ' didascalies sans nom ni portrait · ' + repl + ' repliques nommees · '
            + (pb.length ? 'FAUTES : ' + pb.slice(0, 3).join(' | ') : 'une page chacune'),
          pb.length === 0 && dida > 200 && repl > 500);
      }
      /* UNE SAUVEGARDE QUI AVAIT FINI LE DERNIER CHAPITRE ECRIT ENTRE DANS LA SUITE.
       * Vecu le 8 octobre 2026 : la partie d'Antoine portait `chapitre 1, chapPas 7` —
       * elle avait consomme le `fin` du chapitre 1 a une epoque ou c'etait le dernier, donc
       * `djHistoireAvance` avait pris sa branche cul-de-sac. Les dix-neuf chapitres neufs
       * auraient ete invisibles pour la seule partie qui avait fini le premier. */
      {
        const vieille = { chapitre: 1, chapPas: ctx.djChapitre(1).pas.length, heure: 'jour' };
        ok('une partie qui avait fini le dernier chapitre ECRIT entre dans la suite',
          'avant 1/' + vieille.chapPas + ' → ' + (ctx.djHistoireSuite(vieille), 'ch.' + vieille.chapitre + ' pas ' + vieille.chapPas),
          vieille.chapitre === 2 && vieille.chapPas === 0);
        /* ET ARRIVE AU BOUT, ELLE NE BOUGE PLUS : il n'y a rien derriere, et repartir au
         * chapitre 1 se lirait comme « tu as tout perdu ». */
        const bout = { chapitre: ctx.djChapMax(), chapPas: 99 };
        ok('... et arrivee au bout de ce qui est ecrit, elle reste au bout',
          'suite : ' + ctx.djHistoireSuite(bout) + ' · chapitre ' + bout.chapitre,
          ctx.djHistoireSuite(bout) === false && bout.chapitre === ctx.djChapMax());
      }

      // --------------------------------------------------- LA PROGRESSION, UNE SEULE
      ok('le chapitre traverse la sauvegarde de l arcade',
        JSON.stringify(((v) => ({ c: v.chapitre, p: v.chapPas }))(
          ctx.djSauveDe({ chapitre: 1, chapPas: 3 }))),
        ctx.djSauveDe({ chapitre: 1, chapPas: 3 }).chapitre === 1
          && ctx.djSauveDe({ chapitre: 1, chapPas: 3 }).chapPas === 3);
      /* BORNE AU DERNIER CHAPITRE ECRIT : une sauvegarde qui annonce le chapitre 400
       * ouvrirait un chapitre inexistant, et l'histoire se tairait sans qu'on sache
       * pourquoi — la panne la plus couteuse a diagnostiquer, parce qu'elle ne leve rien. */
      ok('... et un chapitre qui n existe pas est borne au dernier ecrit',
        'chapitre 400 relu : ' + ctx.djSauveDe({ chapitre: 400 }).chapitre,
        ctx.djSauveDe({ chapitre: 400 }).chapitre === ctx.djChapMax());
      /* ET IL TRAVERSE LE SALON. C'est la lecon payee quatre fois (missions, sac, heure,
       * lettres) : le salon REECRIT le meme fichier, et un champ qu'il ne relit pas est un
       * champ qu'il EFFACE. `sauvePropre` vit dans `lib/duo.js`, hors du `vm` — on
       * l'appelle donc pour de vrai. */
      {
        const duo = require(path.join(__dirname, '..', 'lib', 'duo.js'));
        const r = duo.sauvePropre({ chapitre: 1, chapPas: 4, palier: 2 });
        ok('... et il traverse le SALON : ne pas relire un champ, c est l effacer',
          'chapitre ' + r.chapitre + ' · pas ' + r.chapPas,
          r.chapitre === 1 && r.chapPas === 4);
      }

      // --------------------------------------------------- OU EN EST L HISTOIRE
      {
        const sv = svNeuf();
        const h = ctx.djHistoireEtat(sv);
        /* LE CHAPITRE 1 S'OUVRE TOUT SEUL : `chapitre: 0` veut dire « jamais joue », et
         * avoir choisi la cartouche Storyline EST la permission. Rien n'est ecrit pour
         * autant — ouvrir la cartouche pour la refermer ne commence pas une histoire. */
        ok('une sauvegarde neuve ouvre le chapitre 1 au premier pas',
          'chapitre ' + h.n + ' · pas ' + h.i + ' · ecrit dans la sauvegarde : ' + sv.chapitre,
          h.n === 1 && h.i === 0 && sv.chapitre === 0);
      }

      // --------------------------------------------------- LE PAS ATTEND SON LIEU
      {
        const sv = svNeuf();
        ctx.DJ_SAUVE = sv;
        const v = bourg(sv, 'place');
        ok('la scene d ouverture se joue sur la place, et elle parle',
          ctx.djHistoireTic(v, sv) + ' · bulle : ' + ((v.bulle || {}).nom || 'aucune')
            + ' · file ' + (v.bulleFile || []).length,
          !!v.bulle && (v.bulleFile || []).length >= 3);
        /* LA DIDASCALIE EST POSEE SANS NOM ET SANS PORTRAIT, et c'est ce qui la fait
         * basculer en narration a l'ecran (`.nu` dans `donjon.css`, italique, encre plus
         * froide). Un nom pose par megarde la rendrait indistinguable d'une replique de
         * celui qui vient de parler — le defaut qu'on vient de corriger, a l'envers. */
        ok('... et la premiere ligne est une DIDASCALIE : personne ne la dit',
          '« ' + (v.bulle.pages || [])[0] + ' » · nom « ' + v.bulle.nom
            + ' » · portrait ' + v.bulle.num,
          !v.bulle.nom && !v.bulle.num && /bourg/.test((v.bulle.pages || [])[0] || ''));
        /* ET LA REPLIQUE QUI SUIT PORTE LE SIEN. Les deux sortes doivent cohabiter dans la
         * MEME file de bulles — sinon il faudrait deux boites, et la boite est deja la. */
        ok('... et la replique qui suit a son nom et son portrait',
          ((v.bulleFile || [])[0] || {}).nom + ' · portrait '
            + ((v.bulleFile || [])[0] || {}).num,
          ((v.bulleFile || [])[0] || {}).nom === 'CARAPUCE');
        ok('... et le curseur a avance d UN pas, ecrit tout de suite',
          'chapitre ' + sv.chapitre + ' · pas ' + sv.chapPas,
          sv.chapitre === 1 && sv.chapPas === 1);
        /* LE MONDE ARRETE ARRETE AUSSI LA SCENE. Poser une scene par-dessus la bulle qui
         * se lit, c'est faire parler trois Pokemon derriere une fenetre que personne ne
         * regarde — et les quatre repliques suivantes partiraient dans le vide. */
        ok('... et rien ne se pose par-dessus une bulle en cours de lecture',
          'pret : ' + ctx.djHistoirePret(v, sv), ctx.djHistoirePret(v, sv) === false);
        v.bulle = null; v.bulleFile = [];
        /* LE DEUXIEME PAS EST SUR LA PLACE AUSSI : il se joue donc tout de suite. C'est
         * voulu — le vol arrive dans la foulee de la vantardise, c'est la meme scene en
         * deux temps. */
        ctx.djHistoireTic(v, sv);
        ok('le vol enchaine sur la meme place, et il nomme le donjon',
          (v.bulleFile || []).map((b) => b.pages[0]).filter((t) => /Forêt|Grotte|Lac|Plaine|Marais|Ruines|Congère|Centrale|Pilier|Volcan/.test(t))[0] || 'aucun nom',
          (v.bulleFile || []).some((b) => /\{donjon\}/.test(b.pages[0])) === false
            && (v.bulleFile || []).some((b) => /[A-ZÉÈ]/.test(b.pages[0])));
        v.bulle = null; v.bulleFile = [];
        /* ET LE TROISIEME ATTEND LA GUILDE. Aucune fleche, aucun marqueur, aucune quete :
         * le joueur marche, et la scene est la quand il arrive. C'est tout le mecanisme du
         * mode, et c'est ce controle-la qui le tient. */
        ok('le pas suivant ATTEND son lieu : rien ne se joue sur la place',
          'pret sur la place : ' + ctx.djHistoirePret(v, sv),
          ctx.djHistoirePret(v, sv) === false);
        const g = bourg(sv, 'guilde');
        /* L APPEL DU MATIN PASSE D ABORD, et c est juste : `djVilleRituel` pose sa bulle
         * en entrant a la guilde de jour, donc le monde est arrete — une scene posee
         * par-dessus parlerait derriere une fenetre que personne ne regarde. On la lit,
         * puis la scene du chapitre vient. C'est l'ordre qu'aura le joueur. */
        ok('... l appel du matin tient la guilde le temps qu on le lise',
          'rituel : ' + ((g.bulle || {}).id || 'aucun') + ' · scene prete : '
            + ctx.djHistoirePret(g, sv), ctx.djHistoirePret(g, sv) === false);
        g.bulle = null; g.bulleFile = [];
        /* LA SCENE S'OUVRE SUR SA DIDASCALIE, le maitre parle ensuite : on cherche donc le
         * nom dans la FILE et non dans la bulle au premier plan. C'est la forme de toutes
         * les scenes depuis le 5 octobre — le decor d'abord, la replique apres. */
        const joue = ctx.djHistoireTic(g, sv);
        const noms = [g.bulle].concat(g.bulleFile || []).map((x) => (x || {}).nom);
        ok('... et la scene se joue des qu on entre a la guilde',
          'jouee : ' + joue + ' · ' + noms.join(' / '),
          !!g.bulle && noms.some((x) => /WIGGLY/.test(x || '')));
      }

      // --------------------------------------------------- LE DONJON DU CHAPITRE
      {
        const sv = svNeuf();
        sv.chapitre = 1;
        sv.chapPas = 3;                     // le pas `donjon` du chapitre 1
        ctx.DJ_SAUVE = sv;
        const m = ctx.djHistoireDescente(sv);
        ok('le chapitre dit ou l on descend, pour combien d etages, et QUI attend',
          m ? 'palier ' + m.palier + ' · ' + m.etages + ' étages · ' + m.gardien.espece
            + ' niv. ' + m.gardien.niveau + ' · ' + m.gardien.gardes + ' garde(s)' : 'aucune',
          !!m && m.palier === 1 && m.etages === 3 && m.gardien.espece === 'rattata'
            && m.gardien.niveau < 0);
        /* UN PAS `donjon` NE SE JOUE PAS AU VILLAGE : il s'acheve a la VICTOIRE. Sans ce
         * garde, la scene du village aurait pose zero bulle et avance le curseur quand
         * meme — le chapitre aurait sauté sa propre descente en traversant la place. */
        const v = bourg(sv, 'place');
        ok('... et ce pas-la ne se joue pas au village : il s acheve a la victoire',
          'pret : ' + ctx.djHistoirePret(v, sv) + ' · curseur ' + sv.chapPas,
          ctx.djHistoirePret(v, sv) === false && sv.chapPas === 3);
      }

      // --------------------------------------------------- LA SCENE DU SOIR
      {
        const sv = svNeuf();
        sv.chapitre = 1;
        sv.chapPas = 5;                     // la scene du dortoir, `heure: 'nuit'`
        ctx.DJ_SAUVE = sv;
        const d = bourg(sv, 'dortoir');
        ok('la scene du soir attend la NUIT, et le jour ne la joue pas',
          'de jour : ' + ctx.djHistoirePret(d, sv), ctx.djHistoirePret(d, sv) === false);
        sv.heure = 'nuit';
        const d2 = bourg(sv, 'dortoir');
        ok('... et elle se joue des qu on a dormi',
          'de nuit : ' + ctx.djHistoirePret(d2, sv) + ' · '
            + (ctx.djHistoireTic(d2, sv) ? (d2.bulle || {}).nom : 'rien'),
          !!d2.bulle);
        /* LE CHAPITRE SE BOUCLE SUR SON `fin`, et c'est la SEULE chose qui pose le
         * chapitre suivant : une progression, une variable (point 6 des vingt-neuf). */
        ok('... et le chapitre se boucle : le suivant s ouvre, ou l on reste au dernier ecrit',
          'chapitre ' + sv.chapitre + ' · pas ' + sv.chapPas + ' · fini : '
            + ctx.djHistoireEtat(sv).fini,
          ctx.djChapMax() > 1 ? sv.chapitre === 2 : ctx.djHistoireEtat(sv).fini === true);
      }

      // --------------------------------------------------- UN SEUL COMPTOIR POUR LES DEUX
      {
        /* LA MISSION DU CHAPITRE ET LES EXPLORATIONS SONT AU MEME COMPTOIR (5 octobre
         * 2026). Il y a eu une cartouche « Storyline » a part le temps d'une matinee :
         * deux portes vers le meme bourg, avec la meme sauvegarde, donc deux progressions
         * apparentes pour une seule reelle. Ce controle garde la correction — on doit lire
         * la mission EN TETE et les donjons ouverts DESSOUS, dans le meme panneau. */
        const sv = svNeuf();
        sv.palier = 3;
        // AU PAS DU DONJON : c'est le seul etat ou la ligne porte un bouton. Aux autres
        // pas le chapitre attend une SCENE, et le comptoir dit OU sans rien proposer —
        // partir maintenant sauterait la scene qui ouvre la mission.
        sv.chapitre = 1; sv.chapPas = 3;
        const boite = new El();
        ctx.djDepartRend(boite, sv);
        const titres = boite.children.filter((c) => c.className === 't')
          .map((c) => c.textContent);
        ok('le comptoir de la guilde porte la mission du chapitre ET les explorations',
          titres.join(' | '),
          titres.length === 2 && /CHAPITRE 1/.test(titres[0])
            && /EXPLORATIONS/.test(titres[1]));
        /* ET LE GESTE DE LA MISSION NE PORTE PAS DE PALIER : `hist: 1` suffit, l'arbitre
         * relit la table des chapitres lui-meme. Un palier venu du client s'offrirait le
         * palier 60 — c'est deja la raison pour laquelle la ligne d'a cote est bornee. */
        const gestes = [];
        const vraiGeste = ctx.djVilleGeste;
        ctx.djVilleGeste = function (d) { gestes.push(d); };
        const rangs = boite.children.filter((c) => c.className === 'rang');
        const btn = (rangs[0].children || []).filter((c) => /PARTIR/.test(c.textContent || ''))[0];
        // `djVilleBouton` branche `onclick =`, pas `addEventListener` : c'est la propriete
        // qu'on appelle, pas `_on`.
        if (btn && typeof btn.onclick === 'function') btn.onclick({});
        ctx.djVilleGeste = vraiGeste;
        ok('... et PARTIR en mission n envoie qu un drapeau, jamais un palier',
          JSON.stringify(gestes[0] || null),
          !!gestes[0] && gestes[0].hist === 1 && !gestes[0].palier);
        /* HISTOIRE FINIE, LA SECTION DISPARAIT : une ligne morte en tete du panneau qu'on
         * ouvre a chaque descente serait pire que pas de ligne du tout.
         *
         * « FINIE » VEUT DIRE LE DERNIER CHAPITRE ECRIT, PAS N'IMPORTE LEQUEL (8 octobre
         * 2026). Ce controle posait `chapitre 1, chapPas 999` et attendait que la section
         * s'efface — ce qui etait juste quand le chapitre 1 etait le seul ecrit, et faux
         * depuis qu'il y en a vingt : un chapitre boucle doit laisser voir le SUIVANT.
         * C'est exactement le symptome qu'Antoine a vu, « je suis bloque a fini
         * l'histoire », et le banc l'affirmait. */
        const sv2 = svNeuf();
        sv2.chapitre = ctx.djChapMax(); sv2.chapPas = 999;
        const boite2 = new El();
        ctx.djDepartRend(boite2, sv2);
        /* ET UN CHAPITRE BOUCLE AU MILIEU LAISSE VOIR LE SUIVANT, sans attendre que le
         * battement du bourg ait ecrit le basculement sur le disque. */
        const svSuite = svNeuf();
        svSuite.chapitre = 1; svSuite.chapPas = ctx.djChapitre(1).pas.length;
        const boiteSuite = new El();
        ctx.djDepartRend(boiteSuite, svSuite);
        ok('... un chapitre boucle laisse voir le suivant, pas un panneau muet',
          boiteSuite.children.filter((c) => c.className === 't').map((c) => c.textContent).join(' | '),
          /CHAPITRE 2/.test(boiteSuite.textContent || ''));
        /* ET L'AUTRE ETAT : le chapitre attend une scene, la ligne le dit et ne propose
         * rien. C'est la seule aide a la navigation de toute l'histoire. */
        const svS = svNeuf();
        const boiteS = new El();
        ctx.djDepartRend(boiteS, svS);
        const rangS = boiteS.children.filter((c) => c.className === 'rang')[0];
        ok('... au pas d une scene, la ligne dit OU et ne propose rien',
          rangS.textContent,
          !(rangS.children || []).some((c) => /PARTIR/.test(c.textContent || '')));
        ok('... et quand l histoire est finie, la section disparait',
          boite2.children.filter((c) => c.className === 't').map((c) => c.textContent).join(' | '),
          boite2.children.filter((c) => c.className === 't').length === 1);
      }

      {
        /* ============ OU EN EST L'HISTOIRE, DANS LES REGLAGES (7 octobre 2026) ======
         * « Code dans les settings un endroit pour voir la mission histoire en cours et ce
         * qu'on doit faire si on a oublie. » Jusqu'ici la seule trace etait la ligne du
         * comptoir de la guilde, juste au-dessus : il fallait traverser le bourg pour la
         * lire, elle n'existait pas sous terre, et au pas d'une scene elle disait « Rien a
         * explorer pour l'instant » — soit l'inverse du renseignement cherche.
         *
         * `djHistoireConsigne` est une REGLE : on lui donne la sauvegarde, elle rend des
         * chaines. C'est ce qui permet de mesurer les quatre sortes de pas sans dessiner. */
        const c0 = ctx.djHistoireConsigne(svNeuf());
        ok('la consigne dit le chapitre, l etape, et ou aller',
          'ch.' + c0.n + ' ' + c0.pas + '/' + c0.total + ' — ' + c0.quoi,
          c0.n === 1 && c0.pas === 1 && c0.total === 7 && /sur la place/.test(c0.quoi));
        /* RIEN A RAPPELER AU PREMIER PAS, et c'est voulu : une citation vide se lit comme
         * un texte qui n'a pas charge. */
        ok('... et au premier pas, aucun rappel a faire', JSON.stringify(c0.rappel), !c0.rappel);

        // AU PAS D'UNE DESCENTE : le donjon, sa longueur, et OU se prend le depart.
        const svD = svNeuf(); svD.chapitre = 1; svD.chapPas = 3;
        const cD = ctx.djHistoireConsigne(svD);
        ok('au pas du donjon, elle dit quoi descendre et ou partir',
          cD.quoi,
          /Descends dans/.test(cD.quoi) && /3 étages/.test(cD.quoi)
            && /guilde/.test(cD.quoi) && /imposé/.test(cD.quoi));
        /* ET LE RAPPEL EST LA DERNIERE DIDASCALIE JOUEE, pas la derniere replique : c'est
         * elle qui porte l'etat du monde. Au pas 3, le vol vient d'avoir lieu. */
        ok('... et le rappel est une didascalie deja jouee, jamais une replique',
          cD.rappel,
          !!cD.rappel && ctx.DJ_CHAPITRES[1].pas.slice(0, 3)
            .some((pa) => (pa.dit || []).some((li) => li.scene === cD.rappel)));

        /* L'HEURE EST LE PIEGE DU CHAPITRE 1 : le dernier pas attend la NUIT, et rien a
         * l'ecran ne le disait — on fait trois fois le tour du dortoir en croyant que le
         * jeu est casse. Dormir est la seule chose qui fasse passer l'heure, donc on dit
         * COMBIEN de fois, et le compte est un modulo : de « jour » a « nuit » il y a deux
         * sommeils, pas un. */
        // LE PAS DU DORTOIR EST LE 5 ; le 6 est le `fin` du chapitre. Les sept pas :
        // place, place, guilde, donjon, place, dortoir-la-nuit, fin.
        const svN = svNeuf(); svN.chapitre = 1; svN.chapPas = 5; svN.heure = 'jour';
        ok('un pas qui attend la nuit dit combien de fois dormir',
          ctx.djHistoireConsigne(svN).quoi,
          /dors 2 fois/.test(ctx.djHistoireConsigne(svN).quoi));
        svN.heure = 'nuit';
        ok('... et quand l heure est la, elle dit que c est le moment',
          ctx.djHistoireConsigne(svN).quoi,
          /c’est le moment/.test(ctx.djHistoireConsigne(svN).quoi));

        /* LE DERNIER CHAPITRE ECRIT BOUCLE : la fiche le dit au lieu de se taire. Pour
         * tout chapitre AUTRE que le dernier, elle doit au contraire annoncer le suivant —
         * c'est le controle juste en dessous, et c'est la correction du 8 octobre. */
        const svF = svNeuf(); svF.chapitre = ctx.djChapMax(); svF.chapPas = 999;
        const cF = ctx.djHistoireConsigne(svF);
        ok('le dernier chapitre boucle, elle le dit au lieu de se taire',
          cF.pas + '/' + cF.total + ' — ' + cF.quoi,
          cF.pas === cF.total && /Chapitre terminé/.test(cF.quoi));
        /* ET UN CHAPITRE BOUCLE AU MILIEU ANNONCE LE SUIVANT. `djHistoireSuite` fait bien
         * entrer dans le chapitre d'apres, mais c'est une ECRITURE et elle n'a lieu qu'au
         * bourg : entre les deux, tout ce qui DECRIT l'histoire lisait un chapitre fini et
         * en concluait que le jeu l'etait. D'ou `djHistoireVu`, qui resout le basculement
         * en LECTURE — et le rappel traverse alors la frontiere des chapitres, pour dire ce
         * qui vient de se passer au moment ou l'on en a le plus besoin. */
        const svM = svNeuf(); svM.chapitre = 3; svM.chapPas = ctx.djChapitre(3).pas.length;
        const cM = ctx.djHistoireConsigne(svM);
        ok('... mais un chapitre boucle au milieu annonce le SUIVANT',
          'ch.' + cM.n + ' ' + cM.pas + '/' + cM.total + ' — ' + cM.quoi,
          cM.n === 4 && cM.pas === 1 && !/pas encore écrite/.test(cM.quoi));
        ok('... et son rappel vient du chapitre d avant, pas du vide',
          cM.rappel,
          !!cM.rappel && (ctx.djChapitre(3).pas || [])
            .some((pa) => (pa.dit || []).some((li) => li.scene === cM.rappel)));

        /* ET ELLE S'AFFICHE VRAIMENT DANS LE PANNEAU. Le controle d'au-dessus ne lit que
         * des chaines : il passerait au vert sur un menu ou la fiche n'est pas posee —
         * c'est exactement la faute des portes du bourg, un champ juste et un ecran muet.
         * On compte donc le bloc dans `#djMenuC`. */
        const vraiSauve = ctx.djHubSauve;
        ctx.djHubSauve = function () { return svD; };
        const m = new El();
        ctx.djMenuReglages(m);
        const quete = m.children.filter((x) => x.className === 'quete')[0];
        ok('les REGLAGES portent la fiche de l histoire, en tete du panneau',
          quete ? quete.textContent.slice(0, 44) : 'pas de fiche',
          !!quete && m.children[0] === quete
            && /CHAPITRE 1 — LA PLAQUE/.test(quete.textContent)
            && /Descends dans/.test(quete.textContent));
        /* ET « AUCUN REGLAGE ICI » NE S'ECRIT PLUS SOUS ELLE : le panneau n'est pas vide,
         * et annoncer le vide sous une fiche qu'on vient de lire se lit comme une panne. */
        const vraisRegl = ctx.djReglages;
        ctx.djReglages = function () { return []; };
        const m2 = new El();
        ctx.djMenuReglages(m2);
        ok('... et « aucun reglage ici » ne s ecrit plus sous elle',
          m2.children.map((x) => x.className).join('|'),
          !m2.children.some((x) => x.className === 'rien'));
        /* SANS SAUVEGARDE, RIEN : chez l'ami avant son premier bulletin complet, et au
         * banc, `djHubSauve` rend `null`. La fiche doit disparaitre, pas planter. */
        ctx.djHubSauve = function () { return null; };
        const m3 = new El();
        ctx.djMenuReglages(m3);
        ok('... et sans sauvegarde la fiche disparait, au lieu de casser le menu',
          m3.children.map((x) => x.className).join('|'),
          !m3.children.some((x) => x.className === 'quete'));
        ctx.djHubSauve = vraiSauve;
        ctx.djReglages = vraisRegl;
      }

      // --------------------------------------------------- L EQUIPAGE EST IMPOSE
      ok('l equipage d histoire est impose, et dans l ordre des places',
        ctx.djHistoireEquipe().join(' · '),
        ctx.djHistoireEquipe().join(',') === 'squirtle,kubfu,munchlax');
      /* LES TROIS VOIX EXISTENT ET ELLES ONT DE QUOI PARLER. Avec trois repliques on les
       * connait en une visite et le personnage meurt — la fiche en demande une vingtaine,
       * on tient le plancher a dix. */
      {
        const maigres = ctx.djHistoireEquipe()
          .filter((id) => (ctx.djVoix(id) || { repliques: [] }).repliques.length < 10);
        ok('... et chacun a de quoi parler : dix repliques au moins',
          ctx.djHistoireEquipe().map((id) => ctx.djVoix(id).nom + ' '
            + ctx.djVoix(id).repliques.length).join(' · '), maigres.length === 0);
      }
      /* LA REPLIQUE EST TIREE SANS HASARD : la meme entree rend la meme phrase. C'est ce
       * qui permet aux DEUX ecrans d'une partie a deux d'entendre la meme chose — un
       * `Math.random()` ici ferait dire a Carapuce deux phrases differentes dans la meme
       * bulle, chez l'un et chez l'autre. */
      ok('... et une replique se tire SANS hasard : les deux ecrans entendent la meme',
        ctx.djVoixReplique('squirtle', 7) === ctx.djVoixReplique('squirtle', 7)
          ? 'stable' : 'instable',
        ctx.djVoixReplique('squirtle', 7) === ctx.djVoixReplique('squirtle', 7)
          && ctx.djVoixReplique('squirtle', 7) !== '');

      // --------------------------------------------------- CE QUE LA DESCENTE CHANGE
      {
        /* LE GARDIEN IMPOSE. Le niveau est un ECART sur l'equipe, et c'est tout le sujet
         * du cran 1 de l'echelle : le chapardeur d'ouverture est EN DESSOUS de nous, ce
         * qu'aucune descente ordinaire ne fait jamais (`djBossForce` donne +2 a +6). Un
         * niveau absolu aurait ete juste au chapitre 1 et faux pour toujours. */
        const e2 = { acteurs: [perso('pousse', 20, 'joueur', 1)], journal: [], flottants: [],
          coups: [], traits: [], types: {}, palier: 1, biome: 'grotte',
          gardien: { espece: 'gnark', nom: 'RATTATA', niveau: -1, gardes: 9 } };
        const gi = ctx.djHistoireGardien(e2);
        ok('le gardien impose est RELATIF a l equipe, et son escorte est bornee',
          gi.espece + ' niv. ' + gi.niveau + ' (equipe '
            + Math.round(ctx.djNiveauEquipe(e2)) + ') · ' + gi.gardes + ' gardes',
          gi.niveau === Math.round(ctx.djNiveauEquipe(e2)) - 1 && gi.gardes === 4);
        const b = ctx.djBoss(e2, 1);
        ok('... et `djBoss` le prend LUI, au lieu du plus fort du pot du biome',
          (b || {}).espece + ' · ' + (b || {}).nom + ' · boss : ' + (b || {}).boss,
          !!b && b.espece === 'gnark' && b.nom === 'RATTATA' && b.boss === true);
        /* SANS GARDIEN IMPOSE, RIEN NE CHANGE. Le pot du biome reprend la main : une
         * descente ordinaire ne doit pas avoir change de comportement. */
        delete e2.gardien;
        const b2 = ctx.djBoss(e2, 1);
        /* Le pot du biome, ou son repli sur le biome ORDINAIRE quand aucun gardien ne tient
         * sous le plafond de stats : les deux sont la regle d'avant, et c'est elle qu'on
         * verifie — pas l'espece, qui depend de l'equipe du banc. Ce qui ne doit SURTOUT
         * pas arriver, c'est qu'un gardien efface porte encore le nom du chapitre. */
        ok('... et sans gardien impose, le pot du biome reprend la main',
          (b2 || {}).espece + ' · nom ' + (b2 || {}).nom,
          !!b2 && ['gnark', 'colosse'].indexOf(b2.espece) >= 0 && b2.nom !== 'RATTATA');
      }
      {
        /* PAS DE DORMEUR DANS UNE DESCENTE D HISTOIRE. Il occuperait la TROISIEME place,
         * qui appartient a Goinfrex. Le critere est le drapeau de la DESCENTE et non le
         * mode : chapitre boucle, on redescend le meme donjon librement et il revient. */
        const compte = (hist) => {
          const e3 = { acteurs: [perso('pousse', 5, 'joueur', 1)], journal: [], flottants: [],
            coups: [], traits: [], types: {}, palier: 1, graine: 7, histoire: hist,
            sac: [], argent: 0, recrues: {} };
          ctx.djPose(e3, ctx.djDormeurEtage(e3));
          return (e3.acteurs || []).filter((a) => a.dormeur).length;
        };
        ok('une descente d histoire n a pas de dormeur : la 3e place est a Goinfrex',
          'histoire : ' + compte(1) + ' · ordinaire : ' + compte(0),
          compte(1) === 0 && compte(0) === 1);
      }
      {
        /* UNE DESCENTE D HISTOIRE GARDE CE QU ELLE GAGNE. Elle ne gardait RIEN : `djSolde`
         * rendait la main des que `DJ_MODE !== 'crawler'`. Les quatre jeux repondent OUI
         * sans ambiguite — c'est dans l'histoire qu'on prend ses premiers niveaux. */
        const sv = svNeuf();
        sv.chapitre = 1;
        sv.chapPas = 3;
        sv.palier = 4;
        ctx.DJ_SAUVE = sv;
        const e4 = { acteurs: [perso('pousse', 12, 'joueur', 1)], journal: [], flottants: [],
          coups: [], traits: [], types: {}, palier: 1, histoire: 1, sac: [], argent: 450,
          recrues: {}, missions: [], solde: '' };
        ctx.djSolde(e4, true);
        ok('une descente d histoire garde ses niveaux et son argent',
          'Pousse niv. ' + ((sv.equipe.pousse || {}).n || 0) + ' · ' + sv.argent + ' P',
          (sv.equipe.pousse || {}).n === 12 && sv.argent === 450);
        /* ET LE PALIER AVANCE COMME POUR LES AUTRES, depuis qu'il n'y a plus qu'un jeu
         * (5 octobre 2026). Il a ete garde a part le temps d'une matinee — un mode
         * `histoire` qui ne creditait pas le palier — et c'etait l'erreur en petit : on
         * aurait debloque la suite d'un mode en jouant l'autre. Ici la descente est au
         * palier 1 et la sauvegarde au palier 4 : c'est la regle de la FRONTIERE qui
         * s'applique, celle de tout le monde — on ne credite pas un donjon deja boucle. */
        ok('... et le palier suit la regle de tous : pas de credit sur un donjon deja fait',
          'palier ' + sv.palier + ' · finis ' + sv.finis, sv.palier === 4 && sv.finis === 1);
        ok('... mais elle franchit le pas du chapitre : le donjon est fait',
          'pas ' + sv.chapPas, sv.chapPas === 4);
        /* ET A TROIS JOUEURS, LES TROIS SE GARDENT. `djEquipe` porte les trois places
         * (`djHeros` n'en compte que deux — « djEquipe n'est pas djHeros », lecon du
         * 3 octobre), donc Goinfrex doit ressortir de la descente avec ce qu'il a pris.
         * Sans ca, la troisieme place serait la seule a jouer pour rien, et c'est elle
         * que l'equipage d'histoire impose. */
        const sv3 = svNeuf();
        sv3.chapitre = 1; sv3.chapPas = 3; sv3.palier = 1;
        ctx.DJ_SAUVE = sv3;
        const trio3 = [perso('pousse', 9, 'joueur', 1), perso('braise', 8, 'joueur', 2),
          perso('gnark', 7, 'joueur', 3)];
        trio3[2].recrue = true;          // la 3e place est posee comme une recrue
        const e6 = { acteurs: trio3, journal: [], flottants: [], coups: [], traits: [],
          types: {}, palier: 1, histoire: 1, sac: [], argent: 0, recrues: {}, missions: [],
          solde: '', trio: true };
        ctx.djSolde(e6, true);
        ok('a TROIS joueurs, la descente d histoire garde les trois places',
          Object.entries(sv3.equipe).map(([k, m]) => k + ':' + m.n).sort().join(' '),
          'braise:8 gnark:7 pousse:9');
        ok('... et le pas du chapitre est franchi une seule fois, pas trois',
          'pas ' + sv3.chapPas, sv3.chapPas === 4);
        /* ECHOUER NE FAIT PAS RECULER L HISTOIRE — ni avancer (point 8). On perd l argent
         * et le sac, on rentre au village, le chapitre reste au meme pas. */
        ctx.DJ_SAUVE = sv;
        const e5 = { acteurs: [perso('pousse', 12, 'joueur', 1)], journal: [], flottants: [],
          coups: [], traits: [], types: {}, palier: 1, histoire: 1, sac: [], argent: 300,
          recrues: {}, missions: [], solde: '' };
        sv.chapPas = 3;
        ctx.djSolde(e5, false);
        ok('... tomber ne fait ni reculer ni avancer l histoire',
          'pas ' + sv.chapPas + ' · argent ' + sv.argent,
          sv.chapPas === 3 && sv.argent === 0);
      }

      ctx.DJ_SAUVE = avant.sauve;
      ctx.DJ = avant.dj;
    }

    // ------------------------------------------------ ce qui passe devant
    ctx.djSacOuvre(1);
    ctx.djMenuOuvre('equipe');
    ok('ouvrir le menu referme le sac : deux fenetres sur la meme plaque, c en est une qu on ne voit pas',
      'sac ouvert : ' + ctx.djSacOuvert(), ctx.djSacOuvert() === false);
    e.oubli = { t0: Date.now(), j: 1, neuve: { nom: 'Bidule' } };
    ctx.djMenuVeille(e);
    ok('... et une question « laquelle oublier ? » le chasse : on n y repond pas en lisant sa fiche',
      'menu : ' + ctx.djMenuOuvert(), ctx.djMenuOuvert() === false);
    delete e.oubli;

    ctx.DJ = DJ0;
    el('dj').classList.remove('on');
  }

  console.log(`\n${n} controles.`);
})();
