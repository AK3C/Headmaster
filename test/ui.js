// Harnais minimal : execute le script de l'interface avec un faux DOM pour
// verifier qu'il se charge sans erreur et que le filtrage "un seul agent" tient.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* UNE SECTION QUI TOMBE N'EMPORTE PLUS LE BANC. Les controles sont des `setTimeout`
   poses les uns apres les autres : une exception dans l'un d'eux tuait le process, et
   TOUT CE QUI SUIVAIT ne tournait plus — en silence, puisqu'un banc mort ne compte pas
   ses KO. C'est ainsi qu'une methode manquante du faux DOM a pu cacher la moitie des
   controles pendant des semaines. L'exception se dit maintenant comme un echec parmi
   les autres (c'est deja ce que fait `test/layout.js`) et la suite s'execute. */
/* ET LE BANC DIT SON COMPTE. Sans total, un banc de 400 lignes se lit en diagonale et
   une poignee de KO passe inapercue — c'est l'autre moitie de la meme lecon. */
let OKN = 0, KON = 0;
const dire = console.log.bind(console);
console.log = (...a) => {
  const l = a.join(' ');
  if (/\bKO\b/.test(l)) KON++; else if (/\bOK\b/.test(l)) OKN++;
  dire(...a);
};
process.on('exit', () => dire('\n— ' + OKN + ' OK, ' + KON + ' KO —'));

process.on('uncaughtException', (e) => {
  console.log('EXCEPTION hors controle : ' + ((e && e.message) || e), 'KO');
});

const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const code = html.match(/<script>([\s\S]*)<\/script>/)[1];

class El {
  constructor(tag = 'div') {
    this.tagName = tag; this.children = []; this.dataset = {}; this.style = {};
    /* `setProperty` EXISTE VRAIMENT : les variables CSS posees par le script
       (`--clavH`, et tout ce qui suivra) passent par la, pas par une affectation —
       sans ces trois lignes le code les pose dans le vide et le harnais ne peut pas
       relire ce qu'il vient d'ecrire. */
    this.style.setProperty = (k, v) => { this.style[k] = String(v); };
    this.style.removeProperty = (k) => { delete this.style[k]; };
    this.style.getPropertyValue = (k) => this.style[k] || '';
    this._cls = new Set(); this.hidden = false; this.value = ''; this.textContent = '';
    this.classList = {
      add: (c) => this._cls.add(c), remove: (c) => this._cls.delete(c),
      contains: (c) => this._cls.has(c),
      toggle: (c, f) => (f === undefined ? (this._cls.has(c) ? this._cls.delete(c) : this._cls.add(c))
        : (f ? this._cls.add(c) : this._cls.delete(c))),
    };
  }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this._cls].join(' '); }
  set innerHTML(v) { this._html = v; if (v === '') this.children = []; }
  get innerHTML() { return this._html || ''; }
  // un noeud n'est qu'a un seul endroit : l'ajouter ailleurs le retire de son parent,
  // c'est ce dont depend le va-et-vient des flux entre la grille et la reserve
  appendChild(c) {
    if (c.parentNode) c.parentNode.children = c.parentNode.children.filter((x) => x !== c);
    c.parentNode = this;
    this.children.push(c);
    return c;
  }
  removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; }
  /* `append`, QUI MANQUAIT — et le harnais mourait dessus. La page pose ses boutons
     OUI/NON d'une seule main (`row.append(yes, no)`), et faute de cette methode le banc
     jetait une exception au 61e controle : TOUT CE QUI SUIT ne tournait plus, fenetres
     comprises. Un banc qui s'arrete en silence au milieu ne dit plus rien de la moitie
     qu'il couvre. Elle prend plusieurs noeuds, et une chaine devient du texte. */
  append(...noeuds) {
    for (const n of noeuds) {
      if (n === null || n === undefined) continue;
      if (typeof n === 'string') this.textContent += n;
      else this.appendChild(n);
    }
  }
  /* LES ATTRIBUTS, qui manquaient. Un graphe du flux dort avec son adresse en reserve et
     n'est charge qu'a son niveau (`imgSomnole`) : cela se dit en `setAttribute('src')` /
     `removeAttribute('src')`, la seule facon de RETIRER une source — `src = ''` fait
     redemander la page elle-meme a certains navigateurs. Sans ces trois lignes, le code
     de la page jetait une exception ici et la regle n'etait couverte nulle part. */
  setAttribute(k, v) {
    this._attrs = this._attrs || {};
    this._attrs[k] = String(v);
    if (k === 'src') this.src = String(v);
  }
  getAttribute(k) {
    if (this._attrs && k in this._attrs) return this._attrs[k];
    return k === 'src' ? (this.src || null) : (this[k] === undefined ? null : this[k]);
  }
  removeAttribute(k) {
    if (this._attrs) delete this._attrs[k];
    if (k === 'src') this.src = '';
  }
  insertBefore(node, ref) {
    if (node.parentNode) node.parentNode.children = node.parentNode.children.filter((x) => x !== node);
    node.parentNode = this;
    const i = this.children.indexOf(ref);
    if (i < 0) this.children.push(node); else this.children.splice(i, 0, node);
    return node;
  }
  // les depouilles d'agents supprimes sont des copies : le harnais doit savoir cloner
  cloneNode() {
    const c = new El(this.tagName);
    c._cls = new Set(this._cls); c.dataset = { ...this.dataset };
    c.textContent = this.textContent; c._html = this._html;
    return c;
  }
  get firstChild() { return this.children[0]; }
  // un meme selecteur rend toujours le meme noeud : les tests peuvent relire ce que le
  // code a ecrit dedans (la barre de progression d'une consigne, par exemple)
  querySelector(sel) {
    this._q = this._q || {};
    return this._q[sel] || (this._q[sel] = new El());
  }
  // pose du HTML sans le parser (comme innerHTML) : ce qui compte pour les tests, c'est
  // que le code puisse ecrire dedans sans planter
  insertAdjacentHTML(where, html) { this._html = (where === 'afterbegin' ? html + (this._html || '') : (this._html || '') + html); }
  scrollIntoView() {}
  getBoundingClientRect() {
    return this._rect || { top: this._top || 0, left: 0, width: 0, height: 0,
      bottom: this._top || 0, right: 0 };
  }
  addEventListener(type, fn) { (this._on || (this._on = {}))[type] = [...(this._on[type] || []), fn]; }
  removeEventListener(type, fn) { if (this._on && this._on[type]) this._on[type] = this._on[type].filter((f) => f !== fn); }
  dispatch(type, ev) { for (const fn of ((this._on || {})[type] || [])) fn(ev); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  click() {}
  focus() { this._focused = true; }
  blur() { this._focused = false; }
  // l'editeur pose le curseur lui-meme (barre tactile, recherche, clic dans la marge) :
  // sans ces deux-la, rien de ce qui touche a la selection n'est verifiable ici
  setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
}

const byId = {};
for (const id of ['conn', 'hint', 'btnFilter', 'agents', 'feed', 'empty', 'thumbs', 'txt',
  'btnSend', 'btnPhoto', 'btnMic', 'btnRelance', 'btnStop', 'file', 'toast', 'dlgNew', 'dlgAgent', 'aTitle',
  'nSub', 'nProjects', 'nSkills', 'nCancel', 'nCreate', 'btnBell', 'btnScreens',
  'dlgProject', 'pTitle', 'pPath', 'pSkills', 'pSave', 'pRemove',
  'dlgFolder', 'fPath', 'fCrumbs', 'fList', 'fCancel', 'fAdd', 'fNext', 'fBack',
  'dlgFolderSkills', 'fsPath', 'stash', 'dlgConfirm', 'cTitle', 'cSub', 'cYes', 'cNo',
  'btnProjects', 'dlgProjects', 'allProjects', 'allClose', 'pSearch', 'fSearch', 'fSkills', 'pColors',
  // la rangee du bas s'eteint pendant une partie : le banc relit sa classe
  'composer',
  'drop', 'dlgTerm', 'tOut', 'tCmd', 'tCwd', 'tHint', 'tSug', 'nEngines',
  'dlgRam', 'rPct', 'rGo', 'rSeg', 'rKeys', 'rGraph', 'rHint',
  'v2', 'wsrail', 'wsitems', 'wschip', 'wsscrim', 'wsaway', 'wtools', 'treeFoot', 'botbar', 'toolsDrawer', 'toolsTab', 'toolsRow', 'wtTerm', 'tree', 'treeHead', 'treeName', 'treeMeta', 'treeBody',
  'editor', 'edTabs', 'edBody', 'right', 'others', 'wtTerm', 'wtSearch',
  'web', 'webHead', 'webHost', 'webUrl', 'webTabs', 'webBody', 'webFrame', 'webCard',
  'webRel', 'webOut', 'webClose', 'wtWeb', 'webGrid', 'webBack',
  // la colonne videos : le lecteur et la liste doivent etre STABLES eux aussi, sinon
  // `ouvreVid` pose sa `src` dans une copie que le controle ne relit jamais
  'vids', 'vidsStep', 'vidsRel', 'vidsClose', 'vidPlayer', 'vidFrame', 'vidName', 'vidList', 'wtVid',
  // l'editeur : ces noeuds-la doivent etre STABLES d'un querySelector a l'autre,
  // sinon le code ecrit dans une copie et le test relit une autre
  'editor', 'edTabs', 'edTools', 'edBody', 'edCode', 'edPre', 'edGut', 'edText',
  // l'univers carnet : la couche, son cadre, et l'interrupteur du stylet
  'notes', 'notesFrame',
  // l'univers code : la couche de l'atelier et son cadre
  'code', 'codeFrame',
  // l'univers agenda : la semaine, fenetre et cadre depuis le 18 octobre 2026
  'agenda', 'agendaFrame',
  // l'univers gaming : le lanceur, fenetre et cadre depuis le 26 novembre 2026. Les
  // deux doivent etre STABLES d'un `querySelector` a l'autre — un id absent de cette
  // liste rend un noeud NEUF a chaque appel, donc le code ecrit sa `src` et sa place
  // dans une copie que le controle ne relit jamais.
  'jeux', 'jeuxFrame',
  // le clavier de l'app : la zone de touches depliee du bas de la fenetre des agents,
  // et le bouton qui l'ouvre dans les commandes
  'clav', 'btnClav',
  // LA CONSOLE : elle n'est pas un espace de travail, mais elle est TOUJOURS dans la
  // page — c'est tout l'ecart avec les deux univers, qu'on ouvre et qu'on ferme.
  'arcade', 'arcHead', 'arcMin', 'arcGrip', 'arcSon', 'arcadeFrame',
  'safeTop']) byId[id] = new El();

// Les deux cadres parlent a leur page par `postMessage`. Le harnais garde ce qui part :
// c'est la seule facon de verifier que la mere dit bien a l'atelier quel projet
// regarder — rien de ce message n'est visible autrement.
for (const id of Object.keys(byId)) byId[id].id = id;

const ENVOYE = { notes: [], code: [] };
for (const [id, boite] of [['notesFrame', 'notes'], ['codeFrame', 'code']]) {
  byId[id].contentWindow = {
    postMessage: (m) => ENVOYE[boite].push(m),
    focus() {}, blur() {},
  };
}
// La console, elle, ne recoit aucun message : on ne compte que les prises de clavier.
// Prendre et rendre ne passent pas par le meme objet — on prend le clavier en donnant le
// focus a la FENETRE du cadre (`contentWindow.focus()`), on le rend en floutant le CADRE
// lui-meme. Compter les deux au meme endroit ferait passer pour muet un code qui parle.
const ARCFOCUS = { pris: 0, rendu: 0 };
const ARCSON = [];   // ce que la poignee dit au cadre
byId.arcadeFrame.contentWindow = {
  focus: () => ARCFOCUS.pris++,
  postMessage: (m) => ARCSON.push(m),
};
byId.arcadeFrame.blur = () => ARCFOCUS.rendu++;
// la console est un arbre, pas une liste de noeuds : c'est en remontant les parents
// qu'elle reconnait un doigt tombe chez elle
for (const id of ['arcHead', 'arcMin', 'arcGrip', 'arcadeFrame']) byId[id].parentNode = byId.arcade;

const docListeners = {};
const document = {
  // ce qu'on regarde : l'app choisit sa facon de prevenir selon cette valeur
  visibilityState: 'visible',
  // `<body>` : un seul code y touche, le plein ecran de Gaming (`body.jeuxplein`), et
  // sans ce noeud son effet n'etait pas mesurable — l'ecriture partait dans un
  // `try/catch` et personne ne voyait rien.
  body: new El('body'),
  // `dialog[open]` doit repondre null quand aucune modale n'est ouverte, sinon la
  // navigation clavier se croit toujours bloquee par une modale
  //
  // `#id .classe` et `#id .classe:not(.autre)` sont resolus en DESCENDANT, pas comme un
  // identifiant : la console mesure un vrai panneau d'agent (`#feed .pane:not(.ghost)`)
  // pour son plus grand cran, et un noeud fictif de largeur nulle lui aurait fait croire
  // qu'il n'y a aucun agent a l'ecran — soit exactement l'inverse de ce qu'on teste.
  querySelector: (s) => {
    const m = /^#([\w-]+)\s+\.([\w-]+)(?::not\(\.([\w-]+)\))?$/.exec(String(s));
    if (m) {
      const root = byId[m[1]];
      if (!root) return null;
      let vu = null;
      (function walk(n) {
        for (const c of n.children) {
          if (!vu && c._cls.has(m[2]) && !(m[3] && c._cls.has(m[3]))) vu = c;
          walk(c);
        }
      })(root);
      return vu;
    }
    return s.startsWith('#') ? (byId[s.slice(1)] || new El()) : null;
  },
  // `#id .classe` seulement : c'est tout ce que le code demande, et ca suffit a relire
  // ce qu'un rendu a pose (les pastilles du rail d'agents, par exemple)
  querySelectorAll: (sel) => {
    const m = /^#([\w-]+)\s+\.([\w-]+)$/.exec(String(sel));
    if (!m) return [];
    const root = byId[m[1]];
    if (!root) return [];
    const out = [];
    (function walk(n) { for (const c of n.children) { if (c._cls.has(m[2])) out.push(c); walk(c); } })(root);
    return out;
  },
  createElement: (t) => new El(t),
  addEventListener: (t, fn) => { docListeners[t] = [...(docListeners[t] || []), fn]; },
  // la garde du stylet se LEVE aussi (console repliee ou fermee) : sans ce retrait, le
  // banc verrait un ecouteur encore branche la ou le vrai navigateur n'en a plus
  removeEventListener: (t, fn) => {
    docListeners[t] = (docListeners[t] || []).filter((f) => f !== fn);
  },
};

/* L'OBSERVATEUR D'ENTREE DANS L'ECRAN. Les graphes du flux ne se chargent qu'a leur
   niveau et rendent leurs pixels quand on les laisse loin derriere : sans cette classe,
   le banc exercait le repli « pas d'observateur, on charge comme avant » et ne voyait
   jamais la regle. `joue` fait ce que fait le navigateur quand un element entre a
   l'ecran, ou en sort. */
class FakeIO {
  constructor(fn, opt) { this.fn = fn; this.opt = opt || {}; this.vus = []; FakeIO.tous.push(this); }
  observe(el) { this.vus.push(el); }
  unobserve(el) { this.vus = this.vus.filter((x) => x !== el); }
  disconnect() { this.vus = []; }
  joue(el, dedans) { this.fn([{ target: el, isIntersecting: dedans }]); }
}
FakeIO.tous = [];

const listeners = {};
class FakeES {
  constructor(url) { this.url = url; this.readyState = 1; FakeES.last = this; }
  addEventListener(t, fn) { listeners[t] = fn; }
  close() {}
}

const ctx = {
  document, console,
  location: { search: '', pathname: '/' },
  history: { replaceState() {} },
  localStorage: { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = v; }, removeItem(k) { delete this._d[k]; } },
  navigator: { userAgent: 'iPhone', clipboard: { writeText: async () => {} } },
  // la notification systeme du navigateur : on compte les fois ou elle est construite
  Notification: function (t, o) { ctx.NOTIFS.push(String(t)); },
  NOTIFS: [],
  window: { SpeechRecognition: null, webkitSpeechRecognition: null, addEventListener() {} },
  EventSource: FakeES,
  IntersectionObserver: FakeIO,
  // deux projets pour la modale « nouvel agent » ; tout le reste repond comme avant
  fetch: async (u) => ({ json: async () => {
    const s = String(u);
    // la fiche d'un lien : une fiche produit pour Amazon, une page ordinaire sinon
    if (s.includes('/api/link')) {
      const url = decodeURIComponent(s.split('url=')[1] || '');
      // une page morte, un mur anti-robot, une fiche produit, une page ordinaire
      // une page locale : le serveur la relaie, elle est donc toujours encadrable
      if (/localhost|127\.0\.0\.1/.test(url)) return { url, host: 'localhost:3000', title: 'dev',
        frameable: true, local: true, proxy: '/api/local/http/localhost:3000/' };
      if (url.includes('/mort')) return { url, host: 'omegaracer.com', status: 404, dead: true, title: '', frameable: false };
      if (url.includes('/cloud')) return { url, host: 'saharaseats.com', status: 403, blocked: true, title: '', frameable: false };
      return url.includes('amazon')
        ? { url, host: 'amazon.fr', title: 'Embouts de guidon Puig', frameable: false,
            image: 'https://m.media-amazon.com/images/I/41d.jpg', price: '20,99 €',
            delivery: 'mardi 25 aout' }
        : { url, host: 'fr.wikipedia.org', title: 'Triumph', frameable: true };
    }
    if (s.includes('/api/projects')) {
      return { projects: [{ cwd: '/p/alpha', skills: [], color: 'bleu' }, { cwd: '/p/beta', skills: ['x'], color: 'rose' }] };
    }
    // `notes` : le dossier des carnets, celui dont l'espace CARNETS tient lieu
    return { agents: [], defaults: { cwd: '/x', notes: '/x/notes' } };
  } }),
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
  requestAnimationFrame: () => 0,
  URLSearchParams, Image: class { set src(_) {} },
  URL: { createObjectURL: () => 'blob:', revokeObjectURL() {} },
  prompt: () => '', confirm: () => true, alert: () => {},
};
ctx.window = Object.assign(ctx.window, ctx);
ctx.Notification.permission = 'granted';
vm.createContext(ctx);
vm.runInContext(code, ctx);
console.log('1. script charge sans erreur                      OK');

// --- deux agents arrivent ---
listeners.agents({ data: JSON.stringify([
  { id: 'a1', name: 'agent-1', status: 'idle', activity: '', queued: 0, turns: 1, costUsd: 0.1, model: 'opus' },
  { id: 'a2', name: 'agent-2', status: 'busy', activity: 'Bash: pytest', queued: 2, turns: 0, costUsd: 0, model: 'opus' },
])});
// Le bandeau est fait d'une liste par cote ; les cartes sont dedans.
const rails = () => byId.agents.children;
// une depouille (`ghost`) n'est plus une carte : elle ne repond a rien
const cards = () => rails().flatMap((r) => r.children)
  .filter((c) => !c._cls.has('add') && !c._cls.has('ghost'));
const ghosts = () => rails().flatMap((r) => r.children).filter((c) => c._cls.has('ghost'));
const adds = () => rails().flatMap((r) => r.children).filter((c) => c._cls.has('add'));
const cardOf = (id) => cards().find((c) => c.dataset.agent === id);
const railOf = (id) => rails().findIndex((r) => r.children.some((c) => c.dataset.agent === id));
console.log('2. cartes rendues :', cards().length, cards().length === 2 ? 'OK' : 'KO');
console.log('3. aucune selection au depart, vue vide          ',
  byId.empty.hidden === false && byId.btnFilter.textContent === 'AUCUN' ? 'OK' : 'KO');

// --- snapshot d'historique melange ---
listeners.snapshot({ data: JSON.stringify([
  { agent: 'a1', agentName: 'agent-1', seq: 1, ts: '2026-07-28T10:00:00Z', kind: 'prompt', text: 'salut', images: [] },
  { agent: 'a2', agentName: 'agent-2', seq: 1, ts: '2026-07-28T10:00:05Z', kind: 'text', text: 'reponse 2' },
  { agent: 'a1', agentName: 'agent-1', seq: 2, ts: '2026-07-28T10:00:09Z', kind: 'text', text: 'reponse 1' },
])});
// La grille : #feed contient des colonnes, chaque colonne des panneaux, chaque
// panneau [entete, flux]. Les lignes visibles sont celles des flux poses dans la grille.
const panes = () => byId.feed.children.flatMap((col) => col.children.filter((p) => p.dataset.agent));
const paneOf = (id) => panes().find((p) => p.dataset.agent === id);
const flux = (p) => (p.children[1] ? p.children[1].children.length : 0);
const shown = () => panes().reduce((n, p) => n + flux(p), 0);
console.log('4. rien affiche tant qu aucun agent choisi :', shown(), shown() === 0 ? 'OK' : 'KO');

// --- on ouvre agent-1 ---
cards()[0].onclick();
console.log('5. agent-1 ouvert -> ses 2 lignes seulement :', shown(), shown() === 2 ? 'OK' : 'KO');
console.log('6. bandeau =', byId.btnFilter.textContent, byId.btnFilter.textContent === 'agent-1' ? 'OK' : 'KO');
/* La console d'arcade est OUVERTE par defaut, et deployee elle eteint le champ des
   consignes : dans sa fenetre les touches jouent. Tout ce qui suit parle a un agent,
   on la replie donc une fois pour toutes — le bloc 72 la mesure plus tard, et le 76 la
   deploie lui-meme. Replier est aussi ce qu'Antoine fait pour ecrire : l'etat teste
   est le vrai. */
ctx.arcReplie(true);
console.log('7. zone vide masquee, champ actif               ',
  byId.empty.hidden === true && byId.txt.disabled === false ? 'OK' : 'KO');

// --- on tape agent-2 : il PREND LA PLACE d'agent-1, l'ecran ne se scinde pas ---
cards()[1].onclick();
console.log('8. agent-2 remplace agent-1 -> 1 panneau, sa seule ligne :',
  panes().length + ' panneau / ' + shown() + ' ligne',
  panes().length === 1 && shown() === 1 ? 'OK' : 'KO');
console.log('9. un seul actif, un seul ouvert, un seul bandeau :',
  cards().filter((c) => c._cls.has('sel')).length + ' actif / '
  + cards().filter((c) => c._cls.has('open')).length + ' ouvert / ' + rails().length + ' liste',
  cards().filter((c) => c._cls.has('sel')).length === 1
  && cards().filter((c) => c._cls.has('open')).length === 1
  && rails().length === 1 ? 'OK' : 'KO');

// --- retaper l'agent actif vide son cote ---
cards()[1].onclick();
console.log('10a. reclic sur l actif vide son cote :', panes().length + ' panneau / ' + shown(),
  panes().length === 0 && shown() === 0 && byId.empty.hidden === false ? 'OK' : 'KO');

// --- le bouton du haut referme tout ---
cards()[0].onclick();
byId.btnFilter.onclick();
console.log('10. tout referme -> vue vide :', shown(),
  shown() === 0 && byId.empty.hidden === false ? 'OK' : 'KO');

// --- evenement live pour un agent non selectionne ---
listeners.event({ data: JSON.stringify({ agent: 'a1', agentName: 'agent-1', seq: 3, ts: '2026-07-28T10:01:00Z', kind: 'text', text: 'plus tard' }) });
console.log('11. evenement live masque hors selection :', shown(), shown() === 0 ? 'OK' : 'KO');
cards()[0].onclick();
console.log('12. il reapparait quand on rouvre agent-1 :', shown(), shown() === 3 ? 'OK' : 'KO');

// --- suppression de l agent courant ---
listeners.agents({ data: JSON.stringify([{ id: 'a2', name: 'agent-2', status: 'idle', activity: '', queued: 0, turns: 0, costUsd: 0, model: 'opus' }]) });
console.log('13. agent supprime -> carte retiree, vue vide :', cards().length,
  cards().length === 1 && byId.empty.hidden === false ? 'OK' : 'KO');
console.log('13b. il laisse une depouille le temps de s effacer :', ghosts().length,
  ghosts().length === 1 && ghosts()[0].dataset.agent === '' ? 'OK' : 'KO');

// --- historique des consignes : fleche haut / bas, facon terminal ---
(async () => {
  cards()[0].onclick();                       // il faut un agent ouvert pour envoyer
  const send = async (t) => { byId.txt.value = t; await byId.btnSend.onclick(); };
  const up = () => byId.txt.dispatch('keydown', { key: 'ArrowUp', preventDefault() {} });
  const down = () => byId.txt.dispatch('keydown', { key: 'ArrowDown', preventDefault() {} });

  await send('premiere consigne');
  await send('deuxieme consigne');
  console.log('14. champ vide apres envoi                       ', byId.txt.value === '' ? 'OK' : 'KO');

  byId.txt.value = 'brouillon';               // ce qu'on ecrivait avant de remonter
  up();
  const a = byId.txt.value;
  up();
  const b = byId.txt.value;
  console.log('15. fleche haut remonte du plus recent au plus ancien :',
    JSON.stringify([a, b]),
    a === 'deuxieme consigne' && b === 'premiere consigne' ? 'OK' : 'KO');

  down(); down();
  console.log('16. fleche bas redescend et rend le brouillon :', JSON.stringify(byId.txt.value),
    byId.txt.value === 'brouillon' ? 'OK' : 'KO');

  await send('deuxieme consigne');            // deja presente : elle remonte, pas de doublon
  up();
  const c = byId.txt.value;
  up();
  const d = byId.txt.value;
  console.log('17. pas de doublon dans l historique :', JSON.stringify([c, d]),
    c === 'deuxieme consigne' && d === 'premiere consigne' ? 'OK' : 'KO');

  // --- fleches hors du champ : d'une consigne a l'autre, calee en haut de l'ecran ---
  // trois consignes a 0, 500 et 1200 px, separees par de la sortie d'outils
  // de quoi remplir le flux de l'agent ouvert : trois consignes et leurs reponses
  for (const s of [10, 11, 12, 13]) {
    listeners.event({ data: JSON.stringify({ agent: 'a2', agentName: 'agent-2', seq: s, ts: '2026-07-28T10:02:00Z', kind: 'text', text: 'ligne ' + s }) });
  }
  const feed = paneOf('a2').children[1];        // le flux du panneau actif
  feed._top = 0; feed.scrollTop = 0; feed.scrollHeight = 2000;
  feed.children.forEach((c) => { c.hidden = false; c._cls.delete('prompt'); });
  const at = [0, 500, 1200];
  // une consigne a la position `at[i]` dans le flux : a l'ecran elle remonte quand on defile
  feed.children.slice(0, 3).forEach((c, i) => {
    c._cls.add('prompt');
    c.getBoundingClientRect = () => ({ top: at[i] - feed.scrollTop });
  });
  const key = (k) => docListeners.keydown.forEach((fn) => fn({ key: k, target: { tagName: 'BODY' }, preventDefault() {} }));
  const keyShift = (k) => docListeners.keydown.forEach((fn) => fn({ key: k, shiftKey: true, target: { tagName: 'BODY' }, preventDefault() {} }));

  feed.scrollTop = 1900;                      // on est en bas du flux
  key('ArrowUp');
  const p1 = feed.scrollTop;
  key('ArrowUp');
  const p2 = feed.scrollTop;
  console.log('18. fleche haut cale la consigne precedente en haut :', JSON.stringify([p1, p2]),
    p1 === 1200 && p2 === 500 ? 'OK' : 'KO');

  key('ArrowDown');
  console.log('19. fleche bas repart vers la consigne suivante :', feed.scrollTop,
    feed.scrollTop === 1200 ? 'OK' : 'KO');

  // --- redimensionner la fenetre ne doit pas faire deriver la lecture ---
  // Agrandir la fenetre raccourcit le flux (moins de retours a la ligne) : la hauteur
  // totale change, `scrollTop` non, et la conversation « remonte » toute seule.
  feed.clientHeight = 100;
  feed.scrollHeight = 2000; feed.scrollTop = 1900;   // cale en bas
  ctx.onScroll('a2', feed);
  feed.scrollHeight = 3000;                          // le flux a change de hauteur
  ctx.recalerFlux();
  // --- double-clic sur une carte : la meme boite que `suppr` au clavier ---
  {
    // la carte vit dans le bandeau des agents ; `#agents` (l'ancien rail) est toujours
    // rendu, c'est le plus simple a atteindre depuis un test
    const cartes = byId.agents.children.concat(byId.others ? byId.others.children : []);
    const carte = cartes.find((c) => c && typeof c.ondblclick === 'function');
    byId.cTitle.textContent = '';
    if (carte) carte.ondblclick({ preventDefault() {} });
    console.log('19l. double-clic sur une carte : la confirmation s ouvre :',
      JSON.stringify(byId.cTitle.textContent),
      byId.cTitle.textContent === 'SUPPRIMER L AGENT' ? 'OK' : 'KO');
    byId.dlgConfirm.open = false;
  }

  // --- la relance : visible seulement quand l'agent affiche ne travaille pas ---
  ctx.majRelance({ id: 'a2', status: 'idle', awaiting: false });
  console.log('19h. agent a l arret : la relance s affiche :', byId.btnRelance.hidden === false ? 'OK' : 'KO');
  ctx.majRelance({ id: 'a2', status: 'busy', awaiting: false });
  console.log('19i. agent au travail : elle disparait :', byId.btnRelance.hidden === true ? 'OK' : 'KO');
  ctx.majRelance({ id: 'a2', status: 'idle', awaiting: true });
  console.log('19j. agent qui attend un accord : elle reste cachee :', byId.btnRelance.hidden === true ? 'OK' : 'KO');
  ctx.majRelance(null);
  console.log('19k. aucun agent actif : elle reste cachee :', byId.btnRelance.hidden === true ? 'OK' : 'KO');

  // --- l'arret : l'inverse exact, la meme case. Jamais les deux a la fois ---
  ctx.majRelance({ id: 'a2', status: 'busy', awaiting: false });
  console.log('19m. agent au travail : l arret s affiche :',
    byId.btnStop.hidden === false && byId.btnRelance.hidden === true ? 'OK' : 'KO');
  ctx.majRelance({ id: 'a2', status: 'idle', awaiting: true });
  console.log('19n. agent qui attend un accord : l arret reste la :', byId.btnStop.hidden === false ? 'OK' : 'KO');
  ctx.majRelance({ id: 'a2', status: 'idle', awaiting: false });
  console.log('19o. agent a l arret : l arret disparait :', byId.btnStop.hidden === true ? 'OK' : 'KO');
  ctx.majRelance(null);
  console.log('19p. aucun agent actif : aucune des deux :',
    byId.btnStop.hidden === true && byId.btnRelance.hidden === true ? 'OK' : 'KO');

  // --- la fiche d'une demande de push : ce qu'on lit avant de dire oui ---
  console.log('19d. le diff est resume lisiblement :',
    JSON.stringify(ctx.diffCourt(' 7 files changed, 212 insertions(+), 48 deletions(-)')),
    ctx.diffCourt(' 7 files changed, 212 insertions(+), 48 deletions(-)') === '7 fichiers, +212, \u221248' ? 'OK' : 'KO');
  {
    const partagee = ctx.ficheHtml({ depot: 'hu-vi/ASSET_01', branche: 'main', force: true, commits: ['fix: x'] });
    const mienne = ctx.ficheHtml({ depot: 'hu-vi/ASSET_01', branche: 'Antoine/selle', commits: ['fix: x'] });
    console.log('19e. une branche partagee et un --force sont signales en rouge :',
      partagee.includes('class="part">partagee') && partagee.includes('reecrit l historique') ? 'OK' : 'KO');
    console.log('19f. une branche a soi ne crie pas :',
      mienne.includes('class="moi">a toi') && !mienne.includes('class="part"') ? 'OK' : 'KO');
    console.log('19g. pas de fiche = pas de bloc :', JSON.stringify(ctx.ficheHtml(null)),
      ctx.ficheHtml(null) === '' ? 'OK' : 'KO');
  }

  console.log('19b. cale en bas, on y reste apres redimensionnement :', feed.scrollTop,
    feed.scrollTop === 3000 ? 'OK' : 'KO');

  // au milieu : c'est l'evenement qu'on avait sous les yeux qu'on remet en tete,
  // pas une hauteur en pixels — elle ne veut plus rien dire apres reflux.
  feed._top = 0;
  feed.children.forEach((c, i) => {
    c.getBoundingClientRect = () => ({ top: 400 * i - feed.scrollTop, bottom: 400 * i + 380 - feed.scrollTop });
  });
  feed.scrollTop = 800; feed.scrollHeight = 2000;
  ctx.onScroll('a2', feed);        // 2000-800-100 = 1100 > 120 : pas en bas
  ctx.saveScroll('a2');            // capture l'ancre : l'evenement d'indice 2
  feed.scrollHeight = 3000;
  ctx.recalerFlux();
  console.log('19c. au milieu, l evenement lu revient en tete :', feed.scrollTop,
    feed.scrollTop === 800 ? 'OK' : 'KO');

  /* --- CHANGER D'ESPACE DE TRAVAIL NE DOIT PAS DECOLLER LA LECTURE DU BAS ---
     Quitter un espace deplace le bloc du flux (il part en reserve), ce qui remet son
     `scrollTop` a zero et fait partir un evenement `scroll` — le meme qu'un doigt. Le
     flux en concluait qu'Antoine avait remonte la conversation, le retenait, et revenir
     le reposait en haut. Il veut l'inverse : toujours en bas, SAUF s'il est remonte
     lui-meme. */
  {
    const f = paneOf('a2').children[1];
    f.clientHeight = 100;
    f.scrollHeight = 2000;
    f.scrollTop = 1900;                        // un vrai geste : on descend en bas
    ctx.onScroll('a2', f);
    f.scrollHeight = 2600;
    ctx.recalerFlux();
    console.log('19d. un geste qui descend en bas y colle la lecture :', f.scrollTop,
      f.scrollTop === 2600 ? 'OK' : 'KO');

    // LE BLOC PART EN RESERVE : plus de hauteur, `scrollTop` retombe a zero, et un
    // evenement part. Ce n'est pas Antoine qui a remonte.
    f.clientHeight = 0; f.scrollTop = 0; f.scrollHeight = 0;
    ctx.onScroll('a2', f);
    ctx.saveScroll('a2');
    f.clientHeight = 100; f.scrollHeight = 2600; f.scrollTop = 0;   // il revient
    ctx.recalerFlux();
    console.log('19e. un flux mis en reserve ne se croit pas remonte :', f.scrollTop,
      f.scrollTop === 2600 ? 'OK' : 'KO');

    // ... et le recalage qu'on vient d'ecrire ne compte pas non plus comme un geste
    ctx.poseScroll(f, 2600);
    ctx.onScroll('a2', f);
    f.scrollHeight = 3200;
    ctx.recalerFlux();
    console.log('19f. une pose de l app n est pas un geste d Antoine :', f.scrollTop,
      f.scrollTop === 3200 ? 'OK' : 'KO');

    // ... alors qu'un VRAI geste, lui, decolle bien la lecture
    f.scrollTop = 300;
    ctx.onScroll('a2', f);
    f.scrollHeight = 5000;
    ctx.recalerFlux();
    console.log('19g. remonter a la main tient contre le bas :', f.scrollTop,
      f.scrollTop !== 5000 ? 'OK' : 'KO');
    f.scrollTop = 4900; ctx.onScroll('a2', f);       // on repart en bas pour la suite
  }

  // --- un seul ecran : Shift + fleche reordonne la file, elle ne scinde plus rien ---
  listeners.agents({ data: JSON.stringify([
    { id: 'a2', name: 'agent-2', status: 'idle', activity: '', queued: 0, turns: 0, costUsd: 0, model: 'opus' },
    { id: 'a3', name: 'agent-3', status: 'idle', activity: '', queued: 0, turns: 0, costUsd: 0, model: 'opus' },
  ])});
  const cols = () => byId.feed.children;
  const idIn = (c) => {
    const p = cols()[c] && cols()[c].children.find((x) => x.dataset.agent);
    return p ? p.dataset.agent : null;
  };
  const order = () => cards().map((c) => c.dataset.agent).join(',');

  console.log('20. un seul panneau, un seul bandeau :', cols().length + '/' + rails().length,
    cols().length === 1 && rails().length === 1 && idIn(0) === 'a2' ? 'OK' : 'KO');

  keyShift('ArrowRight');
  console.log('20b. shift+droite decale la carte dans la file :', order(),
    order() === 'a3,a2' && cols().length === 1 ? 'OK' : 'KO');

  // au bord : plus de traversee, l'ecran ne se scinde jamais
  keyShift('ArrowRight');
  console.log('21. au bord de la file, shift+droite ne scinde rien :',
    order() + ' cotes=' + cols().length,
    order() === 'a3,a2' && cols().length === 1 && idIn(0) === 'a2' ? 'OK' : 'KO');

  keyShift('ArrowLeft');
  console.log('21b. et shift+gauche le remonte :', order(),
    order() === 'a2,a3' ? 'OK' : 'KO');

  console.log('21c. un seul « + » : il n y a qu un bandeau :', adds().length,
    adds().length === 1 ? 'OK' : 'KO');

  // fleche nue : on passe d'un onglet a l'autre, puis on deselectionne au bout.
  // (a2 est deja l'agent affiche ici — le retaper le refermerait.)
  key('ArrowRight');
  console.log('22. fleche droite ouvre l onglet suivant :',
    'actif=' + byId.btnFilter.textContent + ' ecran=' + idIn(0),
    byId.btnFilter.textContent === 'agent-3' && idIn(0) === 'a3' ? 'OK' : 'KO');

  key('ArrowRight');
  console.log('23. au bout de la file, le cote se vide :',
    'actif=' + byId.btnFilter.textContent + ' ecran=' + idIn(0),
    byId.btnFilter.textContent === 'AUCUN' && idIn(0) === null ? 'OK' : 'KO');

  // vue vide : la fleche gauche entre par la droite — a3 actif pour la suite des tests
  key('ArrowLeft');
  console.log('24. vue vide : fleche gauche prend la derniere carte :',
    'actif=' + byId.btnFilter.textContent + ' ecran=' + idIn(0),
    byId.btnFilter.textContent === 'agent-3' && idIn(0) === 'a3' ? 'OK' : 'KO');

  // --- suppression de l agent affiche : carte ET panneau s effacent ---
  await new Promise((r) => setTimeout(r, 340));   // les depouilles d'avant sont parties
  listeners.agents({ data: JSON.stringify([
    { id: 'a2', name: 'agent-2', status: 'idle', activity: '', queued: 0, turns: 0, costUsd: 0, model: 'opus' },
  ])});
  const ghostPanes = () => cols().flatMap((c) => c.children).filter((p) => p._cls.has('ghost'));
  console.log('30. l agent affiche laisse sa carte ET son panneau :',
    ghosts().length + ' carte / ' + ghostPanes().length + ' panneau',
    ghosts().length === 1 && ghostPanes().length === 1 && idIn(0) === null ? 'OK' : 'KO');

  await new Promise((r) => setTimeout(r, 340));
  console.log('31. les depouilles sont retirees apres l animation :',
    ghosts().length + '/' + ghostPanes().length,
    ghosts().length === 0 && ghostPanes().length === 0 && cards().length === 1 ? 'OK' : 'KO');

  // --- une carte du MILIEU s efface : elle doit garder sa place, et un rendu qui
  //     tombe pendant l animation ne doit pas la relancer depuis le debut ---
  const three = [
    { id: 'a2', name: 'agent-2', status: 'idle', activity: '', queued: 0, turns: 0, costUsd: 0, model: 'opus' },
    { id: 'a4', name: 'agent-4', status: 'idle', activity: '', queued: 0, turns: 0, costUsd: 0, model: 'opus' },
    { id: 'a5', name: 'agent-5', status: 'idle', activity: '', queued: 0, turns: 0, costUsd: 0, model: 'opus' },
  ];
  listeners.agents({ data: JSON.stringify(three) });
  listeners.agents({ data: JSON.stringify([three[0], three[2]]) });   // a4, celle du milieu, s en va
  const railKids = () => rails()[0].children;
  const posGhost = () => railKids().findIndex((c) => c._cls.has('ghost'));
  console.log('32. la depouille du milieu reste entre ses deux voisines :',
    railKids().map((c) => c.dataset.agent || (c._cls.has('ghost') ? 'ghost' : '+')).join(','),
    posGhost() === 1 && cards().length === 2 ? 'OK' : 'KO');

  const delai = () => parseFloat(ghosts()[0].style.animationDelay);
  const avant = delai();
  await new Promise((r) => setTimeout(r, 60));
  listeners.agents({ data: JSON.stringify([three[0], three[2]]) });   // un rendu de plus
  console.log('33. un rendu pendant l effacement le reprend au lieu de le relancer :',
    avant + ' -> ' + delai() + ' ms',
    posGhost() === 1 && delai() < avant && delai() < 0 ? 'OK' : 'KO');

  // --- raccourcis d une touche, hors du champ : `a` pour ecrire, `z` pour dicter ---
  const letter = (k, mods) => docListeners.keydown.forEach((fn) =>
    fn(Object.assign({ key: k, target: { tagName: 'BODY' }, preventDefault() { fn._d = true; } }, mods)));
  cardOf('a2').onclick();          // un agent actif : le champ est utilisable
  byId.txt._focused = false;
  letter('a');
  console.log('34a. « a » hors du champ ouvre le champ du bas :', byId.txt._focused === true ? 'OK' : 'KO');

  byId.txt._focused = false;
  letter('a', { metaKey: true });   // Cmd+A reste au navigateur (tout selectionner)
  console.log('34b. avec une touche de commande, la lettre rend la main :',
    byId.txt._focused === false ? 'OK' : 'KO');

  byId.toast.textContent = '';
  letter('z');                      // la dictee part (ici sans moteur : elle le dit)
  console.log('34c. « z » lance la dictee :', JSON.stringify(byId.toast.textContent),
    /dictee/.test(byId.toast.textContent) ? 'OK' : 'KO');

  byId.txt._focused = false;
  docListeners.keydown.forEach((fn) => fn({ key: 'a', target: { tagName: 'TEXTAREA' }, preventDefault() {} }));
  console.log('34d. dans le champ, « a » reste une lettre :', byId.txt._focused === false ? 'OK' : 'KO');

  byId.txt._focused = true; byId.txt.value = 'consigne en cours';
  byId.txt.dispatch('keydown', { key: 'Escape', preventDefault() {} });
  console.log('34e. echap ressort du champ sans perdre le texte :',
    JSON.stringify(byId.txt.value),
    byId.txt._focused === false && byId.txt.value === 'consigne en cours' ? 'OK' : 'KO');
  byId.txt.value = '';

  // « q » coupe le tour en cours de l agent actif — et rien d autre : ni suppression,
  // ni changement de disposition. Le faux serveur rend la meme liste d agents.
  const vus = [];
  const vrai = ctx.fetch;
  ctx.fetch = async (u, o) => {
    vus.push(String(u).split('?')[0] + ':' + ((o && o.method) || 'GET'));
    return { json: async () => ({ agents: [three[0], three[2]] }) };
  };
  letter('q');                      // a2 est actif depuis le test 34a
  await new Promise((r) => setTimeout(r, 10));
  console.log('34f. « q » interrompt l agent actif :', JSON.stringify(vus),
    vus.includes('/api/agents/a2/interrupt:POST') && cards().length === 2 ? 'OK' : 'KO');

  vus.length = 0;
  cardOf('a2').onclick();           // retape : plus d agent actif, rien a interrompre
  letter('q');
  await new Promise((r) => setTimeout(r, 10));
  console.log('34g. sans agent actif, « q » ne fait rien :', JSON.stringify(vus),
    vus.length === 0 ? 'OK' : 'KO');
  ctx.fetch = vrai;
  cardOf('a2').onclick();

  await new Promise((r) => setTimeout(r, 340));
  console.log('34. et la depouille du milieu part comme les autres :',
    ghosts().length + ' depouille, ' + cards().length + ' cartes',
    ghosts().length === 0 && cards().length === 2 ? 'OK' : 'KO');

  // --- « e » ouvre la modale nouvel agent, qui se pilote aux fleches et a entree ---
  letter('e');
  await new Promise((r) => setTimeout(r, 0));   // les projets se chargent
  const tiles = () => byId.nProjects.children;
  const selTile = () => tiles().findIndex((c) => c._cls.has('sel'));
  console.log('35a. « e » ouvre la modale nouvel agent :',
    byId.dlgNew.open === true && tiles().length === 3 ? 'OK' : 'KO');

  console.log('35b. le premier projet est selectionne d entree :', selTile(),
    selTile() === 0 ? 'OK' : 'KO');

  key('ArrowRight');
  console.log('35c. fleche droite passe au projet suivant :', selTile(),
    selTile() === 1 && !tiles()[1]._cls.has('add') ? 'OK' : 'KO');

  key('ArrowRight');
  console.log('35d. encore a droite : la selection arrive sur le carre « + » :',
    selTile() + '/' + (tiles().length - 1),
    selTile() === 2 && tiles()[2]._cls.has('add') ? 'OK' : 'KO');

  key('ArrowRight');
  console.log('35e. au bout de la grille, la fleche ne fait plus rien :', selTile(),
    selTile() === 2 ? 'OK' : 'KO');

  docListeners.keydown.forEach((fn) => fn({ key: 'Enter', target: { tagName: 'BODY' }, preventDefault() {} }));
  await new Promise((r) => setTimeout(r, 0));
  console.log('35f. entree sur le « + » ouvre l explorateur de dossiers :',
    byId.dlgFolder.open === true ? 'OK' : 'KO');

  key('ArrowLeft');   // la modale de dossier est ouverte : plus rien ne bouge derriere
  console.log('35g. l explorateur ouvert, la grille ne bouge plus :', selTile(),
    selTile() === 2 ? 'OK' : 'KO');

  byId.dlgFolder.close(); byId.dlgNew.close();
  letter('e');
  await new Promise((r) => setTimeout(r, 0));
  byId.toast.textContent = '';
  docListeners.keydown.forEach((fn) => fn({ key: 'Enter', target: { tagName: 'BODY' }, preventDefault() {} }));
  await new Promise((r) => setTimeout(r, 0));
  console.log('35h. entree sur un projet cree l agent et referme la modale :',
    JSON.stringify(byId.toast.textContent) + ' ouverte=' + byId.dlgNew.open,
    byId.dlgNew.open === false && /beta/.test(byId.toast.textContent) ? 'OK' : 'KO');

  // --- retour arriere : supprimer l agent actif, apres confirmation ---
  listeners.agents({ data: JSON.stringify([
    { id: 'a9', name: 'agent-9', status: 'idle', activity: '', queued: 0, turns: 0, costUsd: 0, model: 'opus' },
  ])});
  byId.toast.textContent = '';
  letter('Backspace');            // aucun agent actif : rien ne part
  await new Promise((r) => setTimeout(r, 0));
  console.log('36a. sans agent actif, retour arriere ne supprime rien :',
    JSON.stringify(byId.toast.textContent),
    byId.toast.textContent === '' ? 'OK' : 'KO');

  cardOf('a9').onclick();
  letter('Backspace');
  await new Promise((r) => setTimeout(r, 0));
  console.log('36b. retour arriere ouvre la confirmation maison, pas celle du navigateur :',
    JSON.stringify(byId.cSub.innerHTML) + ' focus=' + byId.cYes._focused,
    byId.dlgConfirm.open === true && /agent-9/.test(byId.cSub.innerHTML)
    && byId.cYes._focused === true ? 'OK' : 'KO');

  byId.cNo.onclick();             // annuler : l'agent reste
  await new Promise((r) => setTimeout(r, 0));
  console.log('36c. annuler ne supprime rien :',
    JSON.stringify(byId.toast.textContent) + ' cartes=' + cards().length,
    byId.dlgConfirm.open === false && byId.toast.textContent === ''
    && cards().length === 1 ? 'OK' : 'KO');

  letter('Backspace');
  await new Promise((r) => setTimeout(r, 0));
  byId.cYes.onclick();
  await new Promise((r) => setTimeout(r, 0));
  console.log('36d. confirmer supprime l agent actif :',
    JSON.stringify(byId.toast.textContent),
    byId.dlgConfirm.open === false && /delete ok/.test(byId.toast.textContent) ? 'OK' : 'KO');

  // --- barre de progression d une consigne ---
  listeners.agents({ data: JSON.stringify([
    { id: 'p1', name: 'agent-p', status: 'busy', activity: '', queued: 0, turns: 0, costUsd: 0, model: 'opus' },
  ])});
  cards()[0].onclick();
  listeners.event({ data: JSON.stringify({
    agent: 'p1', agentName: 'agent-p', seq: 1, ts: '2026-07-29T10:00:00Z', kind: 'prompt', text: 'fais un truc', images: [] })});
  const consigne = () => paneOf('p1').children[1].children.find((c) => c._cls.has('prompt'));
  const barre = () => consigne().querySelector('.prog i');
  console.log('37. la consigne porte une barre de progression :',
    JSON.stringify(consigne().innerHTML.match(/class="prog"/) ? 'prog' : 'absente'),
    /class="prog"/.test(consigne().innerHTML) ? 'OK' : 'KO');

  listeners.event({ data: JSON.stringify({
    agent: 'p1', agentName: 'agent-p', seq: 2, ts: '2026-07-29T10:00:30Z', kind: 'result',
    ok: true, durationMs: 30000, costUsd: 0.02 })});
  console.log('38. le resultat la remplit :', JSON.stringify(barre().style.width),
    barre().style.width === '100%' ? 'OK' : 'KO');

  // Le serveur annonce la consigne AVANT de la pousser dans le process : au premier
  // instant l'agent est encore `idle`. La barre ne doit pas se croire finie pour autant.
  listeners.agents({ data: JSON.stringify([
    { id: 'p1', name: 'agent-p', status: 'idle', activity: '', queued: 1, turns: 1, costUsd: 0, model: 'opus' },
  ])});
  listeners.event({ data: JSON.stringify({
    agent: 'p1', agentName: 'agent-p', seq: 3, ts: new Date().toISOString(), kind: 'prompt', text: 'et un autre', images: [] })});
  const barre2 = () => paneOf('p1').children[1].children.filter((c) => c._cls.has('prompt')).pop().querySelector('.prog i');
  console.log('39. une consigne a peine envoyee ne s affiche pas deja finie :',
    JSON.stringify(barre2().style.width),
    barre2().style.width !== '100%' ? 'OK' : 'KO');

  // --- la loi de la barre : la part des tours passes plus courts que le temps ecoule ---
  const pct = (t, d) => ctx.progPct(t, d);
  const dix = [10000, 20000, 30000, 40000, 50000, 60000, 70000, 80000, 90000, 100000];
  console.log('40. a la mediane des tours passes, la barre est a la moitie :',
    pct(50000, dix).toFixed(1) + '%',
    Math.abs(pct(50000, dix) - 46) < 6 ? 'OK' : 'KO');
  console.log('41. elle croit avec le temps ecoule :',
    [1, 25, 50, 75, 99].map((s) => Math.round(pct(s * 1000, dix))).join(' < '),
    [1, 25, 50, 75, 99].every((s, i, a) => !i || pct(s * 1000, dix) > pct(a[i - 1] * 1000, dix)) ? 'OK' : 'KO');
  console.log('42. un tour deja plus long que tous les precedents n atteint pas le bout :',
    pct(600000, dix).toFixed(1) + '%',
    pct(600000, dix) > 92 && pct(600000, dix) < 100 ? 'OK' : 'KO');
  console.log('43. sans historique, elle part de zero et s essouffle :',
    [0, 22500, 45000, 180000].map((t) => Math.round(pct(t, []))).join(' -> '),
    pct(0, []) === 0 && Math.round(pct(45000, [])) === 58 && pct(180000, []) < 92 ? 'OK' : 'KO');
  console.log('44. deux mesures ne font pas une loi : 58 % a leur moyenne, pas 100 :',
    Math.round(pct(20000, [10000, 30000])) + '%',
    Math.round(pct(20000, [10000, 30000])) === 58 ? 'OK' : 'KO');

  // --- les durees sont gardees, sans recompter un tour deja vu ---
  const durs = () => JSON.parse(ctx.localStorage.getItem('pd_durs') || '{}');
  console.log('45. le tour fini est retenu pour la prochaine fois :',
    JSON.stringify(durs().p1),
    (durs().p1 || []).length === 1 && durs().p1[0][1] === 30000 ? 'OK' : 'KO');

  ctx.noteTurn('p1', 2, 30000);   // comme apres un rechargement : l historique est relu
  ctx.noteTurn('p1', 2, 30000);
  console.log('46. l historique relu ne recompte pas le meme tour :',
    JSON.stringify(durs().p1),
    (durs().p1 || []).length === 1 ? 'OK' : 'KO');

  console.log('47. le fonds commun sert les agents sans historique a eux :',
    JSON.stringify(durs()['*']),
    (durs()['*'] || []).length === 1 && durs()['*'][0][0] === 'p1#2' ? 'OK' : 'KO');

  // --- c'est le debut du tour cote serveur qui compte, pas l'heure de la consigne ---
  const ilYA = (s) => new Date(Date.now() - s * 1000).toISOString();
  const poser = (id, tour, consigneIlYA) => {
    listeners.agents({ data: JSON.stringify([{ id, name: id, status: 'busy', activity: '',
      queued: 0, turns: 1, costUsd: 0, model: 'opus', turnStartedAt: tour }]) });
    cards()[0].onclick();
    listeners.event({ data: JSON.stringify({ agent: id, agentName: id, seq: 1,
      ts: ilYA(consigneIlYA), kind: 'prompt', text: 'x', images: [] }) });
    return parseFloat(paneOf(id).children[1].children
      .find((c) => c._cls.has('prompt')).querySelector('.prog i').style.width);
  };
  const enFile = poser('p2', Date.now() - 120000, 60);   // le tour en cours n est pas le sien
  console.log('48. une consigne encore en file ne court pas :', enFile + '%',
    enFile <= 6 ? 'OK' : 'KO');

  const demarre = poser('p3', Date.now() - 1000, 60);    // son tour vient de commencer
  console.log('49. le depart vient du serveur, pas de l heure de la consigne :', demarre + '%',
    demarre < 20 ? 'OK' : 'KO');

  // Entree envoie et rend la main au clavier de la page : on enchaine sur un autre agent.
  byId.txt._focused = true; byId.txt.value = 'une consigne';
  byId.txt.dispatch('keydown', { key: 'Enter', preventDefault() {} });
  await new Promise((r) => setTimeout(r, 0));
  console.log('50. entree envoie puis ressort du champ :',
    'focus=' + byId.txt._focused + ' texte=' + JSON.stringify(byId.txt.value),
    byId.txt._focused === false && byId.txt.value === '' ? 'OK' : 'KO');

  // --- le terminal : `t` l'ouvre, echap arrete puis ferme ---
  letter('t');
  console.log('51. « t » ouvre le terminal :', 'open=' + byId.dlgTerm.open,
    byId.dlgTerm.open === true && byId.tCmd._focused === true ? 'OK' : 'KO');

  listeners.shell({ data: JSON.stringify({ kind: 'start', cmd: 'ls', cwd: '/tmp' }) });
  listeners.shell({ data: JSON.stringify({ kind: 'out', text: 'un-fichier\n' }) });
  // la sortie d'une commande vit dans son propre bloc (celui qu'on peut mettre en
  // colonnes) : le texte affiche est donc celui des enfants ET de leurs enfants
  const txtDe = (n) => (n.children.length ? n.children.map(txtDe).join('') : (n.textContent || ''));
  const sortie = () => byId.tOut.children.map(txtDe).join('');
  console.log('52. la sortie arrive en direct :', JSON.stringify(sortie()),
    /\$ ls/.test(sortie()) && /un-fichier/.test(sortie()) ? 'OK' : 'KO');

  // echap ferme, et la commande continue de tourner : on rouvre, elle est toujours la
  byId.tCmd.dispatch('keydown', { key: 'Escape', preventDefault() {}, target: byId.tCmd });
  console.log('53. echap ferme sans tuer la commande :',
    'open=' + byId.dlgTerm.open + ' hint=' + JSON.stringify(byId.tHint.textContent),
    byId.dlgTerm.open === false && /continue/.test(byId.tHint.textContent) ? 'OK' : 'KO');

  listeners.shell({ data: JSON.stringify({ kind: 'out', text: 'toujours vivant\n' }) });
  letter('t');
  await new Promise((r) => setTimeout(r, 0));
  console.log('54. on rouvre et on retrouve tout, la commande comprise :',
    JSON.stringify(sortie().slice(-40)),
    byId.dlgTerm.open === true && /toujours vivant/.test(sortie()) ? 'OK' : 'KO');

  listeners.shell({ data: JSON.stringify({ kind: 'end', code: null, signal: 'SIGKILL', cwd: '/tmp' }) });
  console.log('55. la fin remet le terminal au repos :',
    'cwd=' + byId.tCwd.textContent + ' hint=' + JSON.stringify(byId.tHint.textContent),
    byId.tCwd.textContent === '/tmp' && !/continue/.test(byId.tHint.textContent) ? 'OK' : 'KO');

  // --- une liste de noms courts se remet en colonnes a la fin de la commande ---
  const bloc = () => byId.tOut.children.filter((c) => c._cls.has('tblk')).pop();
  listeners.shell({ data: JSON.stringify({ kind: 'start', cmd: 'ls', cwd: '/tmp' }) });
  listeners.shell({ data: JSON.stringify({
    kind: 'out', text: Array.from({ length: 12 }, (_, i) => 'fichier-' + i).join('\n') + '\n' }) });
  console.log('55i. pendant la commande, la sortie reste telle quelle :',
    'cols=' + bloc()._cls.has('cols'),
    bloc()._cls.has('cols') === false ? 'OK' : 'KO');

  listeners.shell({ data: JSON.stringify({ kind: 'end', code: 0, signal: null, cwd: '/tmp', ms: 5 }) });
  const colonnes = bloc();
  console.log('55j. finie, une liste de 12 noms courts passe en colonnes :',
    'lignes=' + colonnes.children.length + ' largeur=' + colonnes.style.columnWidth,
    colonnes._cls.has('cols') && colonnes.children.length === 12
    && colonnes.style.columnWidth === '12ch' ? 'OK' : 'KO');

  listeners.shell({ data: JSON.stringify({ kind: 'start', cmd: 'cat long', cwd: '/tmp' }) });
  listeners.shell({ data: JSON.stringify({
    kind: 'out', text: Array.from({ length: 12 }, () => 'une ligne de prose bien trop longue pour une colonne').join('\n') }) });
  listeners.shell({ data: JSON.stringify({ kind: 'end', code: 0, signal: null, cwd: '/tmp', ms: 5 }) });
  console.log('55k. du texte long reste en pleine largeur :', 'cols=' + bloc()._cls.has('cols'),
    bloc()._cls.has('cols') === false ? 'OK' : 'KO');

  // --- ce qui depasse la case, et ce qui depasse l'ecran ---
  console.log('55k1. un nom trop long est coupe, un nom court intact :',
    JSON.stringify([ctx.termCoupe('abcdef', 30), ctx.termCoupe('x'.repeat(40), 30)]),
    ctx.termCoupe('abcdef', 30) === 'abcdef'
    && ctx.termCoupe('x'.repeat(40), 30) === 'x'.repeat(29) + '…' ? 'OK' : 'KO');
  console.log('55k2. la mediane ignore les quelques lignes interminables :',
    ctx.termMediane([3, 4, 5, 6, 900]) + ' / ' + ctx.termMediane([]),
    ctx.termMediane([3, 4, 5, 6, 900]) === 5 && ctx.termMediane([]) === 0 ? 'OK' : 'KO');
  console.log('55k3. largeur inconnue = aucune coupe, sinon colonnes x 14 lignes :',
    ctx.termCapacite(0, 12) + ' / ' + ctx.termCapacite(600, 12),
    ctx.termCapacite(0, 12) === 0 && ctx.termCapacite(600, 12) === 70 ? 'OK' : 'KO');

  // deux chemins interminables au milieu de noms courts : la liste reste en colonnes
  listeners.shell({ data: JSON.stringify({ kind: 'start', cmd: 'ls', cwd: '/tmp' }) });
  listeners.shell({ data: JSON.stringify({ kind: 'out',
    text: Array.from({ length: 10 }, (_, i) => 'court-' + i).join('\n')
      + '\n' + '/un/chemin/vraiment/interminable/comme-en-rend-un-ls-de-bureau.png\n' }) });
  listeners.shell({ data: JSON.stringify({ kind: 'end', code: 0, signal: null, cwd: '/tmp', ms: 5 }) });
  const coupe = bloc();
  const derniere = coupe.children[coupe.children.length - 1].children[0].textContent;
  console.log('55k4. quelques noms longs ne cassent plus les colonnes, ils sont coupes :',
    'cols=' + coupe._cls.has('cols') + ' ' + JSON.stringify(derniere),
    coupe._cls.has('cols') && coupe.style.columnWidth === '32ch'
    && derniere.length === 30 && derniere.endsWith('…') ? 'OK' : 'KO');

  // trop de noms pour l'ecran : on remplit, et la derniere case dit qu'il y en a d'autres
  listeners.shell({ data: JSON.stringify({ kind: 'start', cmd: 'ls', cwd: '/tmp' }) });
  bloc().clientWidth = 600;   // 6 colonnes de 12ch => 84 cases
  listeners.shell({ data: JSON.stringify({ kind: 'out',
    text: Array.from({ length: 200 }, (_, i) => 'n' + i).join('\n') + '\n' }) });
  listeners.shell({ data: JSON.stringify({ kind: 'end', code: 0, signal: null, cwd: '/tmp', ms: 5 }) });
  const plein = bloc();
  console.log('55k5. trop long pour l ecran : on remplit et la derniere case porte le … :',
    'cases=' + plein.children.length,
    plein.children.length === ctx.termCapacite(600, 6)
    && plein.children[plein.children.length - 1].children[0].textContent === '…' ? 'OK' : 'KO');

  console.log('55k6. la commande dit quand sa sortie est une liste de noms :',
    JSON.stringify([ctx.termListeCmd('ls -a | head'), ctx.termListeCmd('git branch -a'),
      ctx.termListeCmd('cat long.txt'), ctx.termListeCmd('git log')]),
    ctx.termListeCmd('ls -a | head') && ctx.termListeCmd('git branch -a')
    && !ctx.termListeCmd('cat long.txt') && !ctx.termListeCmd('git log') ? 'OK' : 'KO');

  // un Bureau de noms a rallonge : mediane de 37 caracteres, et pourtant c'est un `ls`
  listeners.shell({ data: JSON.stringify({ kind: 'start', cmd: 'ls', cwd: '/tmp' }) });
  listeners.shell({ data: JSON.stringify({ kind: 'out',
    text: Array.from({ length: 12 }, (_, i) => 'un-nom-de-fichier-bien-long-' + i + '.png').join('\n') + '\n' }) });
  listeners.shell({ data: JSON.stringify({ kind: 'end', code: 0, signal: null, cwd: '/tmp', ms: 5 }) });
  console.log('55k7. un `ls` de noms longs passe en colonnes coupees, pas en pile :',
    'cols=' + bloc()._cls.has('cols') + ' largeur=' + bloc().style.columnWidth,
    bloc()._cls.has('cols') && bloc().style.columnWidth === '32ch' ? 'OK' : 'KO');

  // les dossiers (le `/` de `ls -F`) remontent en tete, l'ordre alphabetique garde
  listeners.shell({ data: JSON.stringify({ kind: 'start', cmd: 'ls', cwd: '/tmp' }) });
  listeners.shell({ data: JSON.stringify({ kind: 'out',
    text: ['a.py', 'bin/', 'c.txt', 'docs/', 'e.md', 'f.md', 'g.md', 'h.md', 'i.md'].join('\n') + '\n' }) });
  listeners.shell({ data: JSON.stringify({ kind: 'end', code: 0, signal: null, cwd: '/tmp', ms: 5 }) });
  const tri = bloc().children.map((d) => d.children.map((s) => s.textContent).join(''));
  console.log('55k8. les dossiers sont remontes en tete, le reste dans l ordre :',
    JSON.stringify(tri.slice(0, 4)),
    tri.join(',') === 'bin/,docs/,a.py,c.txt,e.md,f.md,g.md,h.md,i.md' ? 'OK' : 'KO');
  console.log('55k9. un dossier coupe garde son / :',
    JSON.stringify(ctx.termDossier('bin/') + '' + ctx.termDossier('bin')),
    ctx.termDossier('bin/') === true && ctx.termDossier('bin') === false ? 'OK' : 'KO');

  // --- tabulation : quel mot completer, et jusqu ou ---
  const mot = (ligne) => ctx.termWord(ligne, ligne.length);
  console.log('55a. le premier mot est une commande, les suivants des fichiers :',
    JSON.stringify([mot('gre').first, mot('grep alp').first, mot('ls | gre').first]),
    mot('gre').first === true && mot('grep alp').first === false
    && mot('ls | gre').first === true ? 'OK' : 'KO');
  console.log('55b. on ne complete que le mot sous le curseur :',
    JSON.stringify(mot('grep -n alp')),
    mot('grep -n alp').mot === 'alp' && mot('grep -n alp').debut === 8 ? 'OK' : 'KO');
  console.log('55c. plusieurs candidats : on avance jusqu au debut commun :',
    JSON.stringify(ctx.termCommun(['alpha.txt', 'alphabet.txt'])),
    ctx.termCommun(['alpha.txt', 'alphabet.txt']) === 'alpha' ? 'OK' : 'KO');

  // --- la liste des propositions : lisible, tapable, et pilotable au clavier ---
  byId.dlgTerm.showModal();
  const vraiFetch = ctx.fetch;
  let demande = null;
  ctx.fetch = async (u, o) => {
    demande = JSON.parse((o && o.body) || '{}');
    return { json: async () => ({ items: [
      { v: '--color', desc: 'quand colorer' }, { v: '--count', desc: 'compter' }] }) };
  };
  byId.tCmd.value = 'grep --c';
  await ctx.termTab();
  ctx.fetch = vraiFetch;
  console.log('55e2. la tabulation demande les options de la commande tapee :',
    JSON.stringify(demande),
    demande.cmd === 'grep' && demande.word === '--c' && demande.first === false ? 'OK' : 'KO');
  console.log('55e3. elle avance jusqu au debut commun :', JSON.stringify(byId.tCmd.value),
    byId.tCmd.value === 'grep --co' ? 'OK' : 'KO');
  console.log('55f. les propositions s affichent avec leur resume :',
    'n=' + byId.tSug.children.length + ' hidden=' + byId.tSug.hidden,
    byId.tSug.children.length === 2 && byId.tSug.hidden === false
    && /quand colorer/.test(byId.tSug.children[0].innerHTML) ? 'OK' : 'KO');

  byId.tCmd.dispatch('keydown', { key: 'ArrowDown', preventDefault() {}, target: byId.tCmd });
  console.log('55g. les fleches descendent dans la liste :',
    byId.tSug.children.map((c) => (c._cls.has('on') ? '>' : ' ')).join(''),
    byId.tSug.children[0]._cls.has('on') ? 'OK' : 'KO');

  byId.tCmd.dispatch('keydown', { key: 'Enter', preventDefault() {}, target: byId.tCmd });
  console.log('55h. entree prend la proposition au lieu de lancer :',
    JSON.stringify(byId.tCmd.value),
    byId.tCmd.value === 'grep --color ' && byId.tSug.hidden === true ? 'OK' : 'KO');
  byId.tCmd.value = '';

  // --- les couleurs demandees par la commande elle-meme ---
  const av = byId.tOut.children.length;
  ctx.termWriteAnsi('\x1b[32mvert\x1b[0m nu');
  const neufs = byId.tOut.children.slice(av);
  console.log('55d. une sequence ANSI devient une couleur, pas du texte :',
    JSON.stringify(neufs.map((c) => c.textContent + '/' + (c.style.color || '-'))),
    neufs.some((c) => c.textContent === 'vert' && c.style.color === '#91cd6b')
    && !neufs.some((c) => /\x1b/.test(c.textContent)) ? 'OK' : 'KO');

  const av2 = byId.tOut.children.length;
  ctx.termWriteAnsi('erreur\n', '#ff7b72');
  console.log('55e. ce qui sort de stderr est rouge :',
    JSON.stringify(byId.tOut.children.slice(av2).map((c) => c.style.color)),
    byId.tOut.children.slice(av2).every((c) => c.style.color === '#ff7b72') ? 'OK' : 'KO');

  byId.tCmd.dispatch('keydown', { key: 'Escape', preventDefault() {}, target: byId.tCmd });

  // --- la file d attente vit en pied de flux, pas dans la conversation ---
  listeners.agents({ data: JSON.stringify([
    { id: 'q1', name: 'agent-q', status: 'busy', activity: '', queued: 1, turns: 0, costUsd: 0, model: 'opus' },
  ])});
  cards()[0].onclick();
  const fluxQ = () => paneOf('q1').children[1].children;
  const enAttente = () => fluxQ().filter((c) => c._cls.has('pend'));
  const consignes = () => fluxQ().filter((c) => c._cls.has('prompt'));
  listeners.event({ data: JSON.stringify({ agent: 'q1', agentName: 'agent-q', seq: 1,
    ts: '2026-07-30T10:00:00Z', kind: 'queued', qid: 'q1-1', text: 'plus tard', images: [] }) });
  console.log('56a. une consigne en file n entre pas dans la conversation :',
    'pend=' + enAttente().length + ' prompt=' + consignes().length,
    enAttente().length === 1 && consignes().length === 0 ? 'OK' : 'KO');

  listeners.event({ data: JSON.stringify({ agent: 'q1', agentName: 'agent-q', seq: 2,
    ts: '2026-07-30T10:00:01Z', kind: 'tool', name: 'Bash', summary: 'ls' }) });
  console.log('56b. elle reste sous la derniere ligne :',
    'dernier=' + (fluxQ()[fluxQ().length - 1]._cls.has('pend') ? 'pend' : 'autre'),
    fluxQ()[fluxQ().length - 1]._cls.has('pend') ? 'OK' : 'KO');

  listeners.event({ data: JSON.stringify({ agent: 'q1', agentName: 'agent-q', seq: 3,
    ts: '2026-07-30T10:00:02Z', kind: 'prompt', qid: 'q1-1', text: 'plus tard', images: [] }) });
  console.log('56c. poussee dans le process, elle s ecrit dans la conversation :',
    'pend=' + enAttente().length + ' prompt=' + consignes().length,
    enAttente().length === 0 && consignes().length === 1 ? 'OK' : 'KO');

  listeners.event({ data: JSON.stringify({ agent: 'q1', agentName: 'agent-q', seq: 4,
    ts: '2026-07-30T10:00:03Z', kind: 'queued', qid: 'q1-2', text: 'annulee', images: [] }) });
  listeners.event({ data: JSON.stringify({ agent: 'q1', agentName: 'agent-q', seq: 5,
    ts: '2026-07-30T10:00:04Z', kind: 'unqueue', qids: ['q1-2'] }) });
  console.log('56d. interrompre vide le pied de flux :', 'pend=' + enAttente().length,
    enAttente().length === 0 && consignes().length === 1 ? 'OK' : 'KO');
})();

// --- moteur d'un agent : claude (en ligne) ou modele local par ollama ---
// Le moteur n'est pas un detail d'implementation : il change ce que l'agent sait
// faire et ce qu'il coute. Une carte doit le dire, et le choix doit tenir.
// Ce bloc arrive apres tous les autres (il repeuple la liste des agents) : d'ou le
// timer, les tests qui precedent finissant sur des `await`.
setTimeout(() => {
  console.log('57a. le modele local est raccourci sur la carte :',
    ctx.modelLabel({ engine: 'ollama', model: 'qwen2.5-coder:7b' }),
    ctx.modelLabel({ engine: 'ollama', model: 'qwen2.5-coder:7b' }) === 'qwen2.5-coder' ? 'OK' : 'KO');

  const off = ctx.costCell({ engine: 'ollama', model: 'qwen2.5-coder:7b', costUsd: 0 });
  const on = ctx.costCell({ engine: 'claude', model: 'opus', costUsd: 0.1 });
  console.log('57b. en local, le cout laisse la place a « hors ligne » :',
    off.includes('HORS LIGNE') && on.includes('$0.100') ? 'OK' : 'KO');

  ctx.renderEngines();
  const tiles = () => byId.nEngines.children;
  const marked = () => tiles().filter((t) => t._cls.has('on'));
  console.log('57c. trois moteurs proposes, claude par defaut :',
    tiles().length + ' tuiles, ' + marked().length + ' marquee',
    tiles().length === 3 && marked().length === 1 && tiles()[0]._cls.has('on') ? 'OK' : 'KO');

  tiles()[1].onclick();
  console.log('57d. taper le moteur vibe code le marque, et lui seul :',
    marked().length === 1 && tiles()[1]._cls.has('on') ? 'OK' : 'KO');
  console.log('57e. le choix est garde pour le prochain agent :',
    ctx.localStorage.getItem('pd_engine'),
    ctx.localStorage.getItem('pd_engine') === 'vibe-code' ? 'OK' : 'KO');

  tiles()[2].onclick();
  console.log('57f. taper le moteur gemini le marque, et lui seul :',
    marked().length === 1 && tiles()[2]._cls.has('on')
    && ctx.localStorage.getItem('pd_engine') === 'gemini' ? 'OK' : 'KO');

  listeners.agents({ data: JSON.stringify([
    { id: 'o1', name: 'agent-local', status: 'idle', activity: '', queued: 0, turns: 0,
      costUsd: 0, model: 'qwen2.5-coder:7b', engine: 'ollama' },
  ])});
  const card = cards().find((c) => c.dataset.agent === 'o1');
  console.log('57f. la carte d un agent local porte le repere :',
    card && card.innerHTML.includes('HORS LIGNE') ? 'OK' : 'KO');
}, 1500);

// --- le moteur se choisit aussi au clavier, dans la modale « nouvel agent » ---
setTimeout(async () => {
  const tiles = () => byId.nEngines.children;
  ctx.pickEngine('claude');
  byId.dlgNew.open = true;                    // la modale a le clavier
  const key = (k) => docListeners.keydown.forEach((fn) => fn({ key: k, preventDefault() {}, target: {} }));
  key('2');
  // 2 = vibe-code depuis que l'ordre est claude, vibe-code, gemini
  console.log('58a. la touche 2 prend vibe code :', ctx.localStorage.getItem('pd_engine'),
    ctx.localStorage.getItem('pd_engine') === 'vibe-code' && tiles()[1]._cls.has('on') ? 'OK' : 'KO');
  key('1');
  console.log('58b. la touche 1 revient a claude :', ctx.localStorage.getItem('pd_engine'),
    ctx.localStorage.getItem('pd_engine') === 'claude' && tiles()[0]._cls.has('on') ? 'OK' : 'KO');
  key('3');
  console.log('58h. la touche 3 prend gemini :', ctx.localStorage.getItem('pd_engine'),
    ctx.localStorage.getItem('pd_engine') === 'gemini' && tiles()[2]._cls.has('on') ? 'OK' : 'KO');
  key('1');
  console.log('58c. le chiffre est ecrit sur la tuile :',
    tiles()[0].innerHTML.includes('>1<') && tiles()[1].innerHTML.includes('>2<')
    && tiles()[2].innerHTML.includes('>3<') ? 'OK' : 'KO');

  // AZERTY : la meme touche physique donne `&` et `é`. Demander shift pour choisir
  // entre deux tuiles serait un geste de trop.
  const azerty = (k) => docListeners.keydown.forEach((fn) => fn({ key: k, preventDefault() {}, target: {} }));
  azerty('é');
  console.log('58d. sur AZERTY, é prend le deuxieme moteur sans shift :',
    ctx.localStorage.getItem('pd_engine') === 'vibe-code' ? 'OK' : 'KO');
  azerty('"');
  console.log('58i. sur AZERTY, " prend le troisieme moteur (gemini) sans shift :',
    ctx.localStorage.getItem('pd_engine') === 'gemini' ? 'OK' : 'KO');
  azerty('&');
  console.log('58e. et & revient a claude :',
    ctx.localStorage.getItem('pd_engine') === 'claude' ? 'OK' : 'KO');

  // un clavier qui renseigne `code` est lu la, quelle que soit sa disposition
  docListeners.keydown.forEach((fn) => fn({ key: 'Dead', code: 'Digit2', preventDefault() {}, target: {} }));
  console.log('58f. le code physique suffit, quelle que soit la disposition :',
    ctx.localStorage.getItem('pd_engine') === 'vibe-code' ? 'OK' : 'KO');
  console.log('58g. une touche modifiee ne change rien :',
    ctx.engineKey({ key: '1', metaKey: true }) === '' && ctx.engineKey({ key: 'x' }) === '' ? 'OK' : 'KO');

  // A l'ouverture, `showModal()` donne le clavier a la premiere tuile : elle se
  // retrouvait cerclee a cote de celle qui etait vraiment choisie — deux moteurs
  // selectionnes a l'oeil. Le dialogue garde le focus pour lui.
  ctx.pickEngine('vibe-code');
  byId.dlgNew._focused = false;
  await ctx.openNew(0);
  console.log('58l. a l ouverture, le focus reste au dialogue :',
    byId.dlgNew._focused === true ? 'OK' : 'KO');
  console.log('58m. et une seule tuile moteur est marquee :',
    tiles().filter((t) => t._cls.has('on')).length === 1 ? 'OK' : 'KO');
  ctx.pickEngine('claude');
  byId.dlgNew.open = false;

  // --- la memoire du Mac : `y` l'ouvre, elle ne sonde que fenetre ouverte ---
  const Go = 1024 ** 3;
  let sondes = 0;
  const vraiF = ctx.fetch;
  ctx.fetch = async (u, o) => {
    if (String(u).includes('/api/ram')) {
      sondes++;
      return { json: async () => ({
        total: 8 * Go, used: 6 * Go, app: 2 * Go, wired: 3 * Go, comp: 1 * Go,
        cache: 0.5 * Go, swap: 1.5 * Go, swapTotal: 3 * Go, pct: 0.75, load: 2.5, cpus: 8 }) };
    }
    return vraiF(u, o);
  };
  azerty('y');
  await new Promise((r) => setTimeout(r, 0));
  console.log('59a. « y » ouvre la fenetre memoire :', 'open=' + byId.dlgRam.open,
    byId.dlgRam.open === true && sondes === 1 ? 'OK' : 'KO');
  console.log('59b. le chiffre de tete est le pourcentage pris :',
    JSON.stringify(byId.rPct.textContent),
    byId.rPct.textContent === '75 %' ? 'OK' : 'KO');
  console.log('59c. les gigaoctets sont dits en francais :',
    JSON.stringify(byId.rGo.innerHTML),
    /<b>6,0<\/b> \/ 8,0 Go/.test(byId.rGo.innerHTML)
      && /swap <b>1,5 Go<\/b>/.test(byId.rGo.innerHTML) ? 'OK' : 'KO');
  console.log('59d. chaque part est nommee avec sa taille :',
    /apps <b>2,0 Go<\/b>/.test(byId.rKeys.innerHTML)
      && /compressee <b>1,0 Go<\/b>/.test(byId.rKeys.innerHTML) ? 'OK' : 'KO');
  // trois paliers, pas un degrade : 75 % previent, 90 % alerte
  console.log('59e. le chiffre change de couleur quand ca serre :',
    'cls=' + byId.rPct.className, byId.rPct.className === 'warn' ? 'OK' : 'KO');
  ctx.ramRender({ total: 8 * Go, used: 7.5 * Go, app: 7.5 * Go, wired: 0, comp: 0,
    cache: 0, swap: 0, swapTotal: 0, pct: 0.94, load: 1 });
  console.log('59f. au-dela de 90 % il passe au rouge, et le swap nul se tait :',
    'cls=' + byId.rPct.className,
    byId.rPct.className === 'hot' && !/swap/.test(byId.rGo.innerHTML) ? 'OK' : 'KO');
  // fermer arrete le sondage : un telephone pose sur la table ne reveille pas le Mac
  byId.dlgRam.dispatch('keydown', { key: 'Escape', preventDefault() {} });
  const avant = sondes;
  await new Promise((r) => setTimeout(r, 1100));
  console.log('59g. echap ferme et coupe le sondage :',
    'open=' + byId.dlgRam.open + ' sondes=' + sondes,
    byId.dlgRam.open === false && sondes === avant ? 'OK' : 'KO');
  // --- `r` relance l'agent actif, sans toucher au brouillon en cours ---
  let envoi = null;
  ctx.fetch = async (u, o) => {
    if (String(u).includes('/api/prompt')) {
      envoi = JSON.parse(o.body);
      return { json: async () => ({ ok: true }) };
    }
    return vraiF(u, o);
  };
  cards()[0].onclick();                       // il faut un agent actif pour relancer
  byId.txt.value = 'un brouillon a moitie ecrit';
  azerty('r');
  await new Promise((r) => setTimeout(r, 0));
  console.log('60a. « r » envoie la relance a l agent actif :', JSON.stringify(envoi && envoi.text),
    envoi && envoi.text === 'continue, refait' && envoi.targets.length === 1 ? 'OK' : 'KO');
  console.log('60b. le brouillon en cours n est pas touche :', JSON.stringify(byId.txt.value),
    byId.txt.value === 'un brouillon a moitie ecrit' ? 'OK' : 'KO');
  console.log('60c. la relance entre dans l historique des consignes :',
    (ctx.localStorage.getItem('pd_history') || '').includes('continue, refait') ? 'OK' : 'KO');
  envoi = null;
  // dans le champ, `r` reste une lettre : c'est le tagName de la cible qui le dit
  docListeners.keydown.forEach((fn) => fn({ key: 'r', preventDefault() {}, target: { tagName: 'TEXTAREA' } }));
  await new Promise((r) => setTimeout(r, 0));
  console.log('60d. dans le champ, r s ecrit au lieu de relancer :',
    envoi === null ? 'OK' : 'KO');
  byId.txt._focused = false;
  byId.txt.value = '';
  ctx.fetch = vraiF;

}, 1600);

// --- l'agent se nomme lui-meme : le titre remplace le nom Pokemon ---
setTimeout(() => {
  // le nom affiche se lit dans la rangee des agents (`<b>` de chaque pastille)
  // le nom vit dans `.nm` de la carte : les `<b>` de la colonne portent maintenant
  // le nom des PROJETS (un en-tete par section), pas celui des agents
  const noms = () => byId.others.children
    .map((c) => (String(c.innerHTML).match(/<div class="nm">([^<]*)<\/div>/) || [])[1])
    .filter(Boolean).join(',');
  listeners.agents({ data: JSON.stringify([
    { id: 't1', name: 'Absol', title: 'bandeau workspaces', status: 'idle', queued: 0,
      turns: 1, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
    { id: 't2', name: 'Gengar', status: 'idle', queued: 0, turns: 0, costUsd: 0,
      model: 'opus', cwd: '/p/alpha' },
  ])});
  ctx.applyWs('/p/alpha');
  console.log('62x. le titre remplace le nom Pokemon :', noms(),
    noms().includes('bandeau workspaces') ? 'OK' : 'KO');
  console.log('62x2. sans titre, le nom Pokemon reste :', noms(),
    noms().includes('Gengar') ? 'OK' : 'KO');
}, 3400);

// --- les commandes de l'app : au pied de l'arbre, sinon sous le champ de saisie ---
// Elles vivent tout en bas a gauche de l'ecran. Mais l'arbre s'efface sur un telephone
// et sur un workspace sans le moindre fichier : une colonne masquee ne peut pas porter
// des boutons qu'on doit pouvoir taper.
setTimeout(() => {
  byId.v2._cls.delete('solo');
  ctx.placeTools();
  console.log('62y. arbre visible : les outils sont a son pied :',
    byId.treeFoot.children.includes(byId.wtools) ? 'treeFoot' : 'ailleurs',
    byId.treeFoot.children.includes(byId.wtools) ? 'OK' : 'KO');
  console.log('62y1. arbre visible : pas de languette, elle ne servirait a rien :',
    byId.toolsTab.hidden === true ? 'OK' : 'KO');
  byId.v2._cls.add('solo');
  ctx.placeTools();
  console.log('62y2. workspace sans fichier : ils passent dans le tiroir :',
    byId.toolsRow.children.includes(byId.wtools) ? 'toolsRow' : 'ailleurs',
    byId.toolsRow.children.includes(byId.wtools) && !byId.treeFoot.children.includes(byId.wtools)
    ? 'OK' : 'KO');
  console.log('62y3. la languette apparait, le tiroir est replie :',
    byId.toolsTab.hidden === false && byId.toolsRow.style.height === '0px' ? 'OK' : 'KO');
  ctx.bascOutils();
  console.log('62y4. on l ouvre : il prend enfin de la place :',
    byId.toolsRow.style.height !== '0px' && byId.toolsDrawer._cls.has('on') ? 'OK' : 'KO');
  ctx.bascOutils();
  console.log('62y5. on le referme : il ne coute plus rien :',
    byId.toolsRow.style.height === '0px' && !byId.toolsDrawer._cls.has('on') ? 'OK' : 'KO');
  byId.v2._cls.delete('solo');
  ctx.placeTools();
}, 3450);

// --- une ligne d'etat identique ne se repete pas ---
// Chaque redemarrage du serveur pose un « reprise apres redemarrage » : dix relances
// d'affilee et le flux s'ouvrait sur dix lignes jumelles. Une seule reste ; il faut
// qu'il se soit passe autre chose entre-temps pour la revoir.
setTimeout(() => {
  const flux = () => ctx.feedOf('s1');
  const etats = () => (flux().children || [])
    .filter((c) => String(c.textContent || '').includes('reprise apres redemarrage')).length;
  listeners.agents({ data: JSON.stringify([
    { id: 's1', name: 'Absol', status: 'idle', queued: 0, turns: 0, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
  ])});
  ctx.select('s1');
  const st = (seq) => listeners.event({ data: JSON.stringify({
    agent: 's1', agentName: 'Absol', seq, ts: Date.now(), kind: 'status',
    status: 'stopped', note: 'reprise apres redemarrage' }) });
  st(1); st(2); st(3);
  console.log('62z. trois reprises identiques ne font qu une ligne :', etats(),
    etats() === 1 ? 'OK' : 'KO');
  // une autre ligne au milieu, et la suivante s'affiche de nouveau
  listeners.event({ data: JSON.stringify({
    agent: 's1', agentName: 'Absol', seq: 4, ts: Date.now(), kind: 'status', status: 'idle' }) });
  st(5);
  console.log('62z2. avec une ligne au milieu, elle revient :', etats(),
    etats() === 2 ? 'OK' : 'KO');
}, 3500);

// --- tab : le bandeau des workspaces ---
// Tab OUVRE le bandeau et ne change rien d'autre : on vise avec les fleches (ou tab),
// on valide avec entree, un chiffre saute droit au projet, esc referme. Le projet
// affiche derriere ne bouge pas tant qu'on n'a pas valide.
// Rien ne DEPLACE personne : les cotes et l'ordre des cartes doivent survivre au filtre.
setTimeout(async () => {
  const rails = () => byId.agents.children;
  const cards = () => rails().flatMap((r) => r.children)
    .filter((c) => !c._cls.has('add') && !c._cls.has('ghost'));
  const railOf = (id) => rails().findIndex((r) => r.children.some((c) => c.dataset.agent === id));
  const cols = () => byId.feed.children;
  const idIn = (c) => {
    const p = cols()[c] && cols()[c].children.find((x) => x.dataset.agent);
    return p ? p.dataset.agent : null;
  };
  const noms = () => cards().map((c) => c.dataset.agent).join(',');
  const key = (k, shift) => docListeners.keydown.forEach((fn) => fn(
    { key: k, shiftKey: !!shift, target: { tagName: 'BODY' }, preventDefault() {} }));

  ctx.applyWs(null);
  listeners.agents({ data: JSON.stringify([
    { id: 'g1', name: 'alpha-1', status: 'idle', queued: 0, turns: 0, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
    { id: 'g2', name: 'beta-1', status: 'idle', queued: 0, turns: 0, costUsd: 0, model: 'opus', cwd: '/p/beta' },
    { id: 'g3', name: 'alpha-2', status: 'idle', queued: 0, turns: 0, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
    { id: 'g4', name: 'gamma-1', status: 'idle', queued: 0, turns: 0, costUsd: 0, model: 'opus', cwd: '/p/gamma' },
  ])});
  console.log('62a. les espaces suivent l ordre des projets, l intrus a la fin :',
    ctx.workspaces().join(' '),
    ctx.workspaces().join(' ') === '/p/alpha /p/beta /p/gamma' ? 'OK' : 'KO');
  console.log('62b. sans groupement, tous les agents sont la :', noms(),
    cards().length === 4 ? 'OK' : 'KO');

  // g3 affiche : c'est cette place que le filtre ne doit pas defaire
  cards().find((c) => c.dataset.agent === 'g3').onclick();

  // La roulette des apps (tab) remplace le bandeau des workspaces supprimé.
  // On verifie que tab ouvre la roulette via l'API exposée par apps.js.
  ctx.window.ouvreArcClavier = ctx.window.ouvreArcClavier || function () { ctx.window.__arcOuvert = true; return true; };
  ctx.window.fermeArcClavier = ctx.window.fermeArcClavier || function () { ctx.window.__arcOuvert = false; return true; };
  ctx.window.arcClavierOuvert = ctx.window.arcClavierOuvert || function () { return !!ctx.window.__arcOuvert; };
  ctx.window.navigueArcClavier = ctx.window.navigueArcClavier || function () { return true; };

  key('Tab');
  console.log('62c. tab ouvre la roulette des apps :',
    ctx.window.arcClavierOuvert(),
    ctx.window.arcClavierOuvert() ? 'OK' : 'KO');

  key('ArrowDown');
  console.log('62d. la fleche bas navigue dans la roulette :',
    ctx.window.arcClavierOuvert(),
    ctx.window.arcClavierOuvert() ? 'OK' : 'KO');

  key('Enter');
  console.log('62e. entree valide et referme la roulette :',
    !ctx.window.arcClavierOuvert(),
    !ctx.window.arcClavierOuvert() ? 'OK' : 'KO');

  key('Tab'); key('Escape');
  console.log('62f. echap annule et referme la roulette :',
    !ctx.window.arcClavierOuvert(),
    !ctx.window.arcClavierOuvert() ? 'OK' : 'KO');

  // la pastille ouvre aussi la roulette
  byId.wschip.onclick();
  console.log('62g. la pastille ouvre la roulette :',
    ctx.window.arcClavierOuvert(),
    ctx.window.arcClavierOuvert() ? 'OK' : 'KO');
  byId.wschip.onclick();
  console.log('62h. re-taper la pastille referme la roulette :',
    !ctx.window.arcClavierOuvert(),
    !ctx.window.arcClavierOuvert() ? 'OK' : 'KO');

  // le bandeau des workspaces est supprimé : plus de #wsrail, plus de #wsscrim
  console.log('62i. le bandeau des workspaces est supprimé :',
    !byId.wsrail && !byId.wsscrim,
    !byId.wsrail && !byId.wsscrim ? 'OK' : 'KO');

  // on remet les quatre agents pour la suite
  listeners.agents({ data: JSON.stringify([
    { id: 'g1', name: 'alpha-1', status: 'idle', queued: 0, turns: 0, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
    { id: 'g2', name: 'beta-1', status: 'idle', queued: 0, turns: 0, costUsd: 0, model: 'opus', cwd: '/p/beta' },
    { id: 'g3', name: 'alpha-2', status: 'idle', queued: 0, turns: 0, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
    { id: 'g4', name: 'gamma-1', status: 'idle', queued: 0, turns: 0, costUsd: 0, model: 'opus', cwd: '/p/gamma' },
  ])});
  ctx.applyWs(null);
}, 3600);

/* ---- 62z. LA CARTE D'UN AGENT QUI ATTEND PORTE SA COMMANDE ET SES DEUX BOUTONS ----
 *
 * Rien ne couvrait cet endroit, et il etait mort DEUX FOIS (vu le 6 novembre 2026) :
 *
 *   — la demande se cherchait par `x.agentId`, un champ que `pendingList()` n'emet pas
 *     (c'est `agent`) : le `find` rendait toujours `undefined`, donc la carte ne
 *     portait jamais ni commande ni boutons ;
 *   — et les boutons appelaient `answer(id, true/false)`, alors que `answer` ECRIT le
 *     verdict dans l'URL et que la route n'accepte que `allow` ou `deny`. Un POST sur
 *     `/api/permission/<id>/true` ne decide rien : l'agent restait gele neuf minutes.
 *
 * On ne s'en apercevait pas parce que le bandeau `#asks` du haut, lui, marche — d'ou
 * « ca ne s'affiche que dans l'app agents ». Le controle verifie donc les deux bouts :
 * ce que la carte PORTE, et ce que le bouton POSTE.
 * ------------------------------------------------------------------------------- */
setTimeout(() => {
  const cartes = () => byId.agents.children.flatMap((r) => r.children)
    .filter((c) => !c._cls.has('add') && !c._cls.has('ghost'));
  const carteDe = (id) => cartes().find((x) => x.dataset.agent === id);
  const vraiF = ctx.fetch;
  const poses = [];
  ctx.fetch = async (u, o) => {
    if (o && o.method === 'POST' && String(u).includes('/api/permission/')) poses.push(String(u));
    return vraiF(u, o);
  };
  ctx.setAgents([
    { id: 'ask1', name: 'Gengar', cwd: '/p/alpha', status: 'idle', turns: 1, costUsd: 0,
      awaiting: true },
  ]);
  ctx.applyWs('/p/alpha');
  // LE CHAMP S'APPELLE `agent` — c'est ce que le serveur emet
  ctx.setAsks([{ id: 'q9', agent: 'ask1', agentName: 'Gengar', tool: 'Bash',
    label: 'rm -rf', command: 'rm -rf /tmp/x', cwd: '/p/alpha', createdAt: '' }]);
  const c = carteDe('ask1');
  const cmd = c && c.children.find((x) => x._cls.has('cmdw'));
  console.log('62z1. la carte d un agent qui attend porte sa commande :',
    cmd ? '« ' + cmd.textContent + ' »' : 'AUCUNE',
    !!cmd && cmd.textContent === 'rm -rf' ? 'OK' : 'KO');
  const row = c && c.children.find((x) => x._cls.has('wbtn'));
  const btns = row ? row.children.map((b) => b.textContent) : [];
  console.log('62z2. ... et ses deux boutons :', btns.join(' / ') || 'AUCUN',
    btns.includes('AUTORISER') && btns.includes('REFUSER') ? 'OK' : 'KO');
  // CE QUE LE BOUTON POSTE : la route ne connait que `allow` et `deny`
  if (row) row.children.find((b) => b.textContent === 'AUTORISER').onclick({ stopPropagation() {} });
  setTimeout(() => {
    console.log('62z3. AUTORISER poste un verdict que la route reconnait :',
      poses.join(' ') || 'RIEN',
      poses.length === 1 && /\/api\/permission\/q9\/allow$/.test(poses[0]) ? 'OK' : 'KO');
    poses.length = 0;
    ctx.setAsks([{ id: 'q8', agent: 'ask1', agentName: 'Gengar', tool: 'Bash',
      label: 'git push', command: 'git push', cwd: '/p/alpha', createdAt: '' }]);
    const r2 = (carteDe('ask1') || { children: [] }).children.find((x) => x._cls.has('wbtn'));
    if (r2) r2.children.find((b) => b.textContent === 'REFUSER').onclick({ stopPropagation() {} });
    setTimeout(() => {
      console.log('62z4. ... et REFUSER aussi :', poses.join(' ') || 'RIEN',
        poses.length === 1 && /\/api\/permission\/q8\/deny$/.test(poses[0]) ? 'OK' : 'KO');
      // UNE DEMANDE D'UN AUTRE AGENT NE S'AFFICHE PAS SUR CETTE CARTE
      ctx.setAsks([{ id: 'q7', agent: 'autre', agentName: 'Lucario', tool: 'Bash',
        label: 'npm publish', command: 'npm publish', cwd: '/p/alpha', createdAt: '' }]);
      const c3 = carteDe('ask1');
      const cmd3 = c3 && c3.children.find((x) => x._cls.has('cmdw'));
      console.log('62z5. la demande d un AUTRE agent ne s affiche pas sur sa carte :',
        cmd3 ? '« ' + cmd3.textContent + 
 '»' : 'aucune commande', !cmd3 ? 'OK' : 'KO');
      ctx.setAsks([]);
      ctx.fetch = vraiF;
    }, 10);
  }, 10);
}, 3380);

// ---- 63. les rails parlent : nom du projet a gauche, trois mots par agent a droite ----
setTimeout(() => {
  const cards = () => byId.agents.children.flatMap((r) => r.children)
    .filter((c) => !c._cls.has('add') && !c._cls.has('ghost'));
  const sumOf = (id) => {
    const c = cards().find((x) => x.dataset.agent === id);
    return ((String(c && c.innerHTML).match(/<div class="sum">([^<]*)<\/div>/) || [])[1] || '');
  };

  const trois = ctx.sumWords(['regarde le fichier server.js', 'corrige le hook server.js',
    'le hook des autorisations refuse tout']);
  console.log('63a. trois mots tires des dernieres consignes :', trois.join(' · '),
    trois.length === 3 && trois.includes('hook') && trois.includes('server.js') ? 'OK' : 'KO');

  console.log('63b. les mots vides et les nombres ne comptent pas :',
    JSON.stringify(ctx.sumWords(['il faut que tu fasses 12 fois la meme chose avec ollama'])),
    ctx.sumWords(['il faut que tu fasses 12 fois la meme chose avec ollama'])
      .join(' ') === 'faut fasses fois' ? 'OK' : 'KO');

  // la plus recente pese le plus : deux mots vus une fois ne se valent pas
  const recent = ctx.sumWords(['tailscale', 'matplotlib'], 1);
  console.log('63c. la consigne la plus recente pese le plus :', recent.join(' · '),
    recent.join('') === 'matplotlib' ? 'OK' : 'KO');

  // un accent ne fabrique pas un deuxieme mot
  console.log('63d. accents replies :', JSON.stringify(ctx.sumWords(['réseau du reseau'], 1)),
    ctx.sumWords(['réseau du reseau'], 1).join('') === 'réseau' ? 'OK' : 'KO');

  ctx.notePrompt('s1', 'refais le graphe des couts');
  console.log('63e. une consigne relue de l historique ne compte pas deux fois :',
    ctx.notePrompt('s1', 'refais le graphe des couts') === false ? 'OK' : 'KO');

  listeners.agents({ data: JSON.stringify([
    { id: 's1', name: 'Gengar', status: 'busy', queued: 0, turns: 1, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
  ])});
  console.log('63f. la carte du rail porte les trois mots :', sumOf('s1'),
    sumOf('s1') === 'graphe · couts' ? 'OK' : 'KO');

  // les icones de workspace vivent dans `#wsitems` : le rail lui-meme porte en plus les
  // boutons de l'app (projets, ecrans, cloche), qui ne sont pas redessines
  const noms = byId.wsitems.children.map((w) => (String(w.innerHTML).match(/class="wn">([^<]*)</) || [])[1])
    .filter(Boolean);
  // (le faux DOM ne vide pas les enfants quand on lui pose du HTML : on ne lit que la tete)
  console.log('63g. et le rail des workspaces porte le nom du dossier :', noms.slice(0, 3).join(' '),
    noms.includes('alpha') ? 'OK' : 'KO');
}, 3900);

// --- la colonne navigateur : ce dont l'agent parle s'ouvre a droite ---
setTimeout(() => {
  /* 64z. ELLE NE FAIT AUCUN BRUIT, et ce controle garde une journee entiere.
   *
   * La politique d'autoplay est HERITEE de la page qui encadre : l'app autorisant le
   * son, toute page ouverte dans cette colonne pouvait demarrer sa musique toute seule.
   * C'est arrive le 22 novembre 2026 — un agent (moi) cite une adresse locale dans une
   * reponse, la colonne l'encadre (`linkPrive` accepte `.ts.net` et `127.`, et
   * `/api/local/` retire le CSP), et c'etait le relais de PolyTrack : la musique du jeu
   * jouait dans l'app en continu, console FERMEE, et `WEBMEM` la rouvrait a chaque
   * demarrage. On ne regarde pas une page citee pour l'entendre. */
  const srcUi = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const balise = (/<iframe id="webFrame"[\s\S]{0,400}?>/.exec(srcUi) || [''])[0];
  console.log('64z. la colonne navigateur est muette :',
    (/allow="[^"]*"/.exec(balise) || ['(pas d allow)'])[0],
    /allow="autoplay 'none'/.test(balise) ? 'OK' : 'KO');

  console.log('64a. la ponctuation ne fait pas partie du lien :',
    ctx.trimUrl('https://a.fr/x.'), ctx.trimUrl('https://a.fr/x.') === 'https://a.fr/x'
    && ctx.trimUrl('https://fr.wikipedia.org/wiki/Moto_(film)') === 'https://fr.wikipedia.org/wiki/Moto_(film)'
      ? 'OK' : 'KO');

  // le cas qui cassait tout : un lien markdown EN GRAS, `)**` colle a l'adresse
  console.log('64a2. le gras markdown ne fait pas partie du lien :',
    ctx.trimUrl('https://triumph-avenue.com/product/selle-confort-speed-400/)**'),
    ctx.trimUrl('https://triumph-avenue.com/product/selle-confort-speed-400/)**')
      === 'https://triumph-avenue.com/product/selle-confort-speed-400/' ? 'OK' : 'KO');

  const l = ctx.linksIn('vois [B0BQ7G957M](https://www.amazon.fr/dp/B0BQ7G957M) et https://puig.tv/a?b=1&c=2, voila');
  console.log('64b. les liens d une reponse, markdown compris :', l.join(' '),
    l.length === 2 && l[0] === 'https://www.amazon.fr/dp/B0BQ7G957M'
    && l[1] === 'https://puig.tv/a?b=1&c=2' ? 'OK' : 'KO');

  const gras = ctx.linksIn('la **[Selle Confort](https://triumph-avenue.com/product/selle-confort-speed-400/)** a 249 €');
  console.log('64b2. un lien en gras rend une adresse propre :', gras.join(' '),
    gras.length === 1 && gras[0] === 'https://triumph-avenue.com/product/selle-confort-speed-400/'
      ? 'OK' : 'KO');

  console.log('64c. le nom du site, sans le www :', ctx.hostOf('https://www.amazon.fr/dp/X'),
    ctx.hostOf('https://www.amazon.fr/dp/X') === 'amazon.fr' ? 'OK' : 'KO');

  // l'adresse est echappee dans le flux (`&` devient `&amp;`) : c'est cette forme-la
  // qu'il faut retrouver, sinon le lien n'est jamais rendu tapable
  const t = 'va voir https://a.fr/x?b=1&c=2 tiens';
  const h = ctx.withLinks(ctx.esc(t), t);
  console.log('64d. les adresses du flux deviennent tapables :',
    /<a class="lk" data-u="https:\/\/a\.fr\/x\?b=1&amp;c=2">/.test(h) ? 'OK' : 'KO');

  listeners.agents({ data: JSON.stringify([
    { id: 'w1', name: 'Heracross', status: 'idle', queued: 0, turns: 1, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
  ])});
  ctx.select('w1');
  const dit = (seq, texte) => listeners.event({ data: JSON.stringify({ agent: 'w1',
    agentName: 'Heracross', seq, ts: '2026-08-23T10:00:00Z', kind: 'text', text: texte }) });

  // une seule page citee : une grille d'une carte ne compare rien, on l'ouvre
  dit(90, 'regarde https://www.amazon.fr/dp/B0BQ7G957M');
  console.log('64e. une seule page citee : elle s ouvre en grand :',
    byId.v2._cls.has('web') && byId.web._cls.has('detail')
    && byId.webHost.textContent === 'amazon.fr' ? 'OK' : 'KO');

  // une deuxieme : on repasse sur la grille, c'est la comparaison qui compte
  dit(91, 'ou alors https://www.amazon.fr/dp/B07LG3H9DG');
  console.log('64f. une deuxieme : retour a la grille des pages :',
    byId.web._cls.has('detail') === false && byId.webHost.textContent === '2 pages citees'
      ? 'OK' : 'KO');

  setTimeout(() => {
    const cartes = () => byId.webGrid.children.filter((c) => c._cls.has('pcard'));
    const prix = cartes().map((c) => (String(c.innerHTML).match(/class="p">([^<]*)/) || [])[1]);
    console.log('64g. les deux fiches produit, prix compris :', prix.join(' · '),
      cartes().length === 2 && prix.every((p) => p === '20,99 €') ? 'OK' : 'KO');

    // une page sans prix n'est pas un produit : les deux familles se separent
    dit(92, 'le principe est la https://fr.wikipedia.org/wiki/Guidon');
    setTimeout(() => {
      const onglets = byId.webTabs.children.map((o) => o.textContent);
      console.log('64h. produits et pages se separent en deux onglets :', onglets.join(' | '),
        onglets.join('|') === 'produits 2|pages 1' ? 'OK' : 'KO');
      console.log('64i. la grille montre les produits, pas la page :',
        byId.webGrid.children.filter((c) => c._cls.has('pcard')).length === 2 ? 'OK' : 'KO');

      // taper une carte ouvre la page en grand ; la fleche revient a la grille
      byId.webGrid.children.filter((c) => c._cls.has('pcard'))[0].onclick();
      const ouvert = byId.web._cls.has('detail');
      byId.webBack.onclick();
      console.log('64j. taper une carte ouvre la page, la fleche revient :',
        ouvert && byId.web._cls.has('detail') === false ? 'OK' : 'KO');

      // relire l'historique ne doit RIEN ouvrir : le rejeu passe par les memes evenements
      byId.webClose.onclick();
      listeners.snapshot({ data: JSON.stringify([
        { agent: 'w1', agentName: 'Heracross', seq: 93, ts: '2026-08-23T10:01:00Z',
          kind: 'text', text: 'et aussi https://puig.tv/21013N' },
      ])});
      console.log('64k. l historique rejoue n ouvre aucune page :',
        byId.v2._cls.has('web') === false ? 'OK' : 'KO');
    }, 200);
  }, 200);
}, 4000);

// --- les pages qui ne repondent pas ce qu'on croit ---
setTimeout(() => {
  console.log('65a. une adresse dit de quoi elle parle quand la page se tait :',
    ctx.slugTitle('https://saharaseats.com/triumph-speed-400-low-rider-complete-seat/'),
    ctx.slugTitle('https://saharaseats.com/triumph-speed-400-low-rider-complete-seat/')
      === 'Triumph speed 400 low rider complete seat' ? 'OK' : 'KO');
  console.log('65b. le numero d un fil de forum n apprend rien :',
    ctx.slugTitle('https://www.triumph400forum.com/threads/sahara-seat.376/'),
    ctx.slugTitle('https://www.triumph400forum.com/threads/sahara-seat.376/') === 'Sahara seat' ? 'OK' : 'KO');

  listeners.agents({ data: JSON.stringify([
    { id: 'w2', name: 'Pidgeot', status: 'idle', queued: 0, turns: 1, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
  ])});
  ctx.select('w2');
  listeners.event({ data: JSON.stringify({ agent: 'w2', agentName: 'Pidgeot', seq: 80,
    ts: '2026-08-23T22:00:00Z', kind: 'text',
    text: 'trois selles : https://omegaracer.com/mort/selle-brat400 '
      + 'https://saharaseats.com/cloud/triumph-speed-400-low-rider-seat '
      + 'https://fr.wikipedia.org/wiki/Selle' }) });
  setTimeout(() => {
    const cartes = () => byId.webGrid.children.filter((c) => c._cls.has('pcard'));
    console.log('65c. ce qui repond passe devant, le bancal suit :',
      cartes().map((c) => (c._cls.has('bancal') ? 'bancal' : 'ok')).join(' '),
      cartes().length === 3 && !cartes()[0]._cls.has('bancal')
      && cartes()[1]._cls.has('bancal') && cartes()[2]._cls.has('bancal') ? 'OK' : 'KO');
    const html = cartes().map((c) => String(c.innerHTML)).join('');
    console.log('65d. la page morte et le mur anti-robot sont nommes :',
      /bg mort">404</.test(html) && /bg bloq">ACCES BLOQUE</.test(html) ? 'OK' : 'KO');
    console.log('65e. et la carte sans image se replie sur son titre :',
      cartes().every((c) => c._cls.has('plain'))
      && /Triumph speed 400 low rider seat/.test(html) ? 'OK' : 'KO');
  }, 200);
}, 5200);

// --- 66. le navigateur appartient a son espace de travail -------------------
// On peut laisser une page ouverte dans un projet, passer dans un autre pour en
// ouvrir une autre, et retrouver chacune a sa place. La colonne d'un projet ne
// doit jamais s'afficher par-dessus celui qu'on regarde.
setTimeout(() => {
  const mem = () => { try { return JSON.parse(ctx.localStorage.getItem('pd_webmem')) || {}; } catch { return {}; } };
  const ouvert = () => byId.v2._cls.has('web');
  listeners.agents({ data: JSON.stringify([
    { id: 'x1', name: 'Alpha', status: 'idle', queued: 0, turns: 1, costUsd: 0, model: 'opus', cwd: '/p/alpha' },
    { id: 'x2', name: 'Beta', status: 'idle', queued: 0, turns: 1, costUsd: 0, model: 'opus', cwd: '/p/beta' },
  ])});
  ctx.applyWs('/p/alpha');
  ctx.select('x1');
  ctx.openWeb('https://fr.wikipedia.org/wiki/Selle');
  setTimeout(() => {
    console.log('66a. la page ouverte est notee dans SON espace :',
      (mem()['/p/alpha'] || {}).url,
      ouvert() && (mem()['/p/alpha'] || {}).url === 'https://fr.wikipedia.org/wiki/Selle' ? 'OK' : 'KO');

    ctx.applyWs('/p/beta');
    console.log('66b. changer d espace replie la colonne du precedent :',
      'ouvert=' + ouvert(), !ouvert() ? 'OK' : 'KO');

    ctx.select('x2');
    ctx.openWeb('https://fr.wikipedia.org/wiki/Guidon');
    setTimeout(() => {
      console.log('66c. et chaque espace garde SA page :',
        (mem()['/p/alpha'] || {}).url + ' | ' + (mem()['/p/beta'] || {}).url,
        (mem()['/p/alpha'] || {}).url === 'https://fr.wikipedia.org/wiki/Selle'
        && (mem()['/p/beta'] || {}).url === 'https://fr.wikipedia.org/wiki/Guidon' ? 'OK' : 'KO');

      ctx.applyWs('/p/alpha');
      setTimeout(() => {
        console.log('66d. revenir rouvre celle qu on y lisait :',
          'ouvert=' + ouvert() + ' ' + byId.webFrame.src,
          ouvert() && /wiki\/Selle/.test(String(byId.webFrame.src || '')) ? 'OK' : 'KO');
        // Une page locale ne s'encadre pas telle quelle : le « localhost » du telephone
        // est le sien, pas celui du Mac. Le cadre doit pointer sur le RELAIS.
        ctx.openWeb('http://localhost:3000/');
        setTimeout(() => {
          console.log('66e. une page locale passe par le relais du serveur :',
            String(byId.webFrame.src),
            /^\/api\/local\/http\/localhost:3000\//.test(String(byId.webFrame.src || '')) ? 'OK' : 'KO');
        }, 120);
      }, 120);
    }, 120);
  }, 120);
}, 5600);


// ---------------------------------------------------------------------------
// 67. L'editeur refait : la peau selon l'extension, le curseur pose a la main,
//     et la barre tactile. Ce sont les regles qui n'ont pas de mise en page —
//     donc les seules que ce harnais peut trancher.
setTimeout(() => {
  console.log('67a. la peau se lit dans l extension :',
    [ctx.peauDe('/a/cours.pdf'), ctx.peauDe('/a/notes.md'), ctx.peauDe('/a/server.js'), ctx.peauDe('/a/Makefile')].join(' '),
    ctx.peauDe('/a/cours.pdf') === 'page' && ctx.peauDe('/a/notes.md') === 'notes'
      && ctx.peauDe('/a/server.js') === 'code' && ctx.peauDe('/a/Makefile') === 'code' ? 'OK' : 'KO');

  // « ab\ncdef\ngh » : le debut de la 2e ligne est a l'index 3, sa colonne 2 a l'index 5
  const L = ['ab', 'cdef', 'gh'];
  console.log('67b. index depuis ligne/colonne :', ctx.indexOfLineCol(L, 1, 2),
    ctx.indexOfLineCol(L, 1, 2) === 5 ? 'OK' : 'KO');
  console.log('67c. une colonne au-dela de la ligne s arrete a sa fin :', ctx.indexOfLineCol(L, 1, 99),
    ctx.indexOfLineCol(L, 1, 99) === 7 ? 'OK' : 'KO');
  console.log('67d. sous la derniere ligne : la fin du texte :', ctx.indexOfLineCol(L, 9, 0),
    ctx.indexOfLineCol(L, 9, 0) === 8 ? 'OK' : 'KO');

  // un titre markdown perd ses dieses et devient un titre ; le texte reste echappe
  const h = ctx.colorNote('## Second <principe>');
  console.log('67e. un titre de note est un titre, pas des dieses :', h,
    /class="h2"/.test(h) && h.includes('&lt;principe&gt;') && !h.includes('##') ? 'OK' : 'KO');

  // la barre tactile : « gras » ENTOURE la selection au lieu de l'ecraser
  const ta = ctx.document.querySelector('#edText');
  ta.value = 'un mot ici';
  ta.selectionStart = 3; ta.selectionEnd = 6;
  ctx.edTool('b');
  console.log('67f. gras entoure la selection :', ta.value,
    ta.value === 'un **mot** ici' ? 'OK' : 'KO');

  // « liste » vaut pour la LIGNE : la puce se pose au debut, pas sous le curseur
  ta.value = 'premiere\nseconde';
  ta.selectionStart = 12; ta.selectionEnd = 12;
  ctx.edTool('li');
  console.log('67g. la puce se pose en debut de ligne :', JSON.stringify(ta.value),
    ta.value === 'premiere\n- seconde' ? 'OK' : 'KO');
}, 6400);

// ---------------------------------------------------------------------------
// 68. La peau page est une VISIONNEUSE : plus de stylo, plus de lasso. Ce qui
//     reste de verifiable sans mise en page, c'est qu'un PDF prend bien cette
//     peau-la et que rien du stylo ne traine.
setTimeout(() => {
  console.log('68a. un PDF prend la peau page :', ctx.peauDe('/p/cours.pdf'),
    ctx.peauDe('/p/cours.pdf') === 'page' ? 'OK' : 'KO');
  console.log('68b. une image aussi :', ctx.peauDe('/p/schema.png'),
    ctx.peauDe('/p/schema.png') === 'page' ? 'OK' : 'KO');
  const parti = ['pointInPoly', 'bboxOf', 'dessine', 'inkPathOf', 'drawInk', 'askAbout']
    .filter((n) => typeof ctx[n] === 'function');
  console.log('68c. plus rien du stylo ne traine :', parti.length ? parti.join(' ') : 'rien',
    parti.length === 0 ? 'OK' : 'KO');
}, 6600);

// ---------------------------------------------------------------------------
// 69. Rien ne s'enregistre tout seul : taper ne doit RIEN ecrire sur le disque,
//     c'est le bouton (ou ⌘S) qui declenche l'ecriture.
setTimeout(() => {
  const vraiFetch = ctx.fetch;
  let ecrits = 0;
  ctx.fetch = async (u, o) => {
    if (o && o.method === 'POST' && String(u).includes('/api/file')) ecrits += 1;
    return vraiFetch(u, o);
  };
  ctx.openFile('/p/essai.js').then(() => {
    const ta = ctx.document.querySelector('#edText');
    ta.value = 'une ligne tapee a la main';
    ctx.onEdInput();
    // largement plus que l'ancien delai d'ecriture automatique (900 ms)
    setTimeout(() => {
      console.log('69a. taper n ecrit rien sur le disque :', ecrits + ' ecriture(s)',
        ecrits === 0 ? 'OK' : 'KO');
      const et = ctx.saveLabel();
      console.log('69b. le bandeau propose d enregistrer :', et.cls + ' « ' + et.txt + ' »',
        et.cls === 'save' && /ENREGISTRER/.test(et.txt) ? 'OK' : 'KO');
      ctx.saveFile(false).then(() => setTimeout(() => {
        console.log('69c. le bouton, lui, ecrit :', ecrits + ' ecriture(s)',
          ecrits === 1 ? 'OK' : 'KO');
        ctx.fetch = vraiFetch;
      }, 40));
    }, 1400);
  });
}, 6800);

// ---------------------------------------------------------------------------
// 70. L'univers carnet : un espace de travail de plus. Ce qui se verifie sans
//     mise en page — sa place dans la file, la touche, et le stylet.
setTimeout(() => {
  // `key` est local a chaque bloc de controles : on refait le notre
  const key = (k) => docListeners.keydown.forEach((fn) => fn(
    { key: k, target: { tagName: 'BODY' }, preventDefault() {}, shiftKey: false }));
  const ws = () => ctx.localStorage.getItem('pd_ws');
  const affiche = () => byId.notes.hidden === false;
  const liste = ctx.wsList();
  // Le dossier des carnets n'est pas un espace de plus : la vignette CARNETS le
  // represente deja, et son agent lui appartient. Sans cela, le tuteur faisait naitre
  // un projet « notes » a cote d'elle, pour le meme dossier.
  ctx.refreshAgents();
  // le chemin est garde : au prochain chargement, la vignette est juste des la premiere
  // image, sans attendre la reponse du serveur
  console.log('70a00. le dossier des carnets est retenu :',
    ctx.localStorage.getItem('pd_notesdir'),
    ctx.localStorage.getItem('pd_notesdir') === '/x/notes' ? 'OK' : 'KO');
  console.log('70a0. l agent des carnets appartient a l espace CARNETS :',
    ctx.wsKeyDe('/x/notes'), ctx.wsKeyDe('/x/notes') === 'carnets:' ? 'OK' : 'KO');
  console.log('70a1. et le dossier ne fait pas une vignette de plus :',
    ctx.wsList().filter((c) => c === '/x/notes').length + ' fois dans la liste',
    ctx.wsList().every((c) => c !== '/x/notes') ? 'OK' : 'KO');
  // LE GRAS DES REPONSES : les agents ecrivent en markdown, on voyait les etoiles.
  // La fonction travaille sur du HTML deja echappe et deja lie : chaque motif doit donc
  // refuser `<` et `>`, sinon une etoile perdue dans une adresse coupe une balise.
  {
    const r = ctx.riche;
    console.log('69g. deux etoiles font du gras :', r('un **mot** gras'),
      r('un **mot** gras') === 'un <b>mot</b> gras' ? 'OK' : 'KO');
    console.log('69h. une etoile fait de l italique :', r('un *mot* penche'),
      r('un *mot* penche') === 'un <i>mot</i> penche' ? 'OK' : 'KO');
    console.log('69i. les accents graves font du code :', r('tape `ls -l` ici'),
      r('tape `ls -l` ici') === 'tape <code>ls -l</code> ici' ? 'OK' : 'KO');
    console.log('69j. une etoile DANS du code reste un caractere :', r('`a*b*c`'),
      r('`a*b*c`') === '<code>a*b*c</code>' ? 'OK' : 'KO');
    const lie = 'voir <a class="lk" data-u="http://x/a*b">http://x/a*b</a> **ici**';
    console.log('69k. une balise deja posee n est pas coupee :', r(lie),
      r(lie) === 'voir <a class="lk" data-u="http://x/a*b">http://x/a*b</a> <b>ici</b>'
        ? 'OK' : 'KO');
    console.log('69l. une etoile seule ne fait rien :', r('3 * 4 = 12'),
      r('3 * 4 = 12') === '3 * 4 = 12' ? 'OK' : 'KO');
  }

  // LE CODE QUE L'AGENT DONNE. `riche` ne connait que l'accent grave SIMPLE : une
  // cloture a trois accents lui laissait ses accents a l'ecran et noyait la fonction
  // entiere dans un seul `<code>`. Elle devient un BLOC, comme dans l'atelier.
  {
    const f = '```';
    const c = ctx.corps;
    const un = c('Et le tri :\n\n' + f + 'c\nvoid tri(int *t)\n{\n  return;\n}\n' + f + '\n');
    console.log('69o. une cloture devient un bloc :',
      (/<div class="bloc"[^>]*>/.exec(un) || ['aucun'])[0],
      /<div class="bloc" data-bloc="\d+">/.test(un) ? 'OK' : 'KO');
    console.log('69p. ... les trois accents ne sont plus a l ecran :',
      un.indexOf(f) < 0 ? 'aucun' : 'encore la', un.indexOf(f) < 0 ? 'OK' : 'KO');
    console.log('69q. ... la langue titre le bloc :', /<em>c<\/em>/.test(un) ? 'c' : '?',
      /<em>c<\/em>/.test(un) ? 'OK' : 'KO');
    console.log('69r. ... le code est colore comme dans l editeur :',
      /<span class="k">void<\/span>/.test(un) ? 'mots-cles' : 'brut',
      /<span class="k">void<\/span>/.test(un) ? 'OK' : 'KO');
    console.log('69s. ... et le texte autour reste du texte :',
      /^Et le tri :/.test(un) ? 'garde' : 'perdu', /^Et le tri :/.test(un) ? 'OK' : 'KO');
    // `.ev.text` est en pre-wrap : le saut de ligne qui precede la cloture est deja
    // rendu par le bloc. Sans ce rognage, chaque bloc traine une ligne vide au-dessus.
    console.log('69t. ... sans ligne vide collee au bloc :',
      /:\n<div class="bloc"/.test(un) ? 'une seule' : 'deux',
      /:\n<div class="bloc"/.test(un) ? 'OK' : 'KO');
    // ce qu'on copie doit etre EXACTEMENT ce que l'agent a ecrit
    const brut = ctx.blocBrut(/data-bloc="(\d+)"/.exec(un)[1]);
    console.log('69u. le code brut est garde pour la copie :', JSON.stringify(brut.slice(0, 16)),
      brut === 'void tri(int *t)\n{\n  return;\n}' ? 'OK' : 'KO');
    // une reponse coupee en plein bloc ne doit pas revenir au defaut qu'on corrige
    const coupe = c('voici :\n' + f + 'py\nx = 1\ny = 2\n');
    console.log('69v. une cloture jamais fermee fait un bloc quand meme :',
      /<div class="bloc"/.test(coupe) && coupe.indexOf(f) < 0 ? 'bloc' : 'texte',
      /<div class="bloc"/.test(coupe) && coupe.indexOf(f) < 0 ? 'OK' : 'KO');
    // sans langue, le bandeau dit « code » plutot que rien
    const nu = c(f + '\nls -l\n' + f);
    console.log('69w. sans langue, le bandeau dit code :', /<em>code<\/em>/.test(nu) ? 'code' : '?',
      /<em>code<\/em>/.test(nu) ? 'OK' : 'KO');
    // un accent grave SIMPLE reste du code en ligne : on n'a rien casse
    console.log('69x. le code en ligne n a pas bouge :', c('tape `ls -l` ici'),
      c('tape `ls -l` ici') === 'tape <code>ls -l</code> ici' ? 'OK' : 'KO');
    // une consigne (`.ev.prompt`) n'est pas en pre-wrap : ses sauts de ligne sont des <br>
    const consigne = c('deux\nlignes', true);
    console.log('69y. une consigne garde ses sauts de ligne :', consigne,
      consigne === 'deux<br>lignes' ? 'OK' : 'KO');
    // le chevron d'un code C ne doit pas pouvoir ouvrir une balise
    const sr = c(f + 'c\n#include <stdio.h>\n' + f);
    console.log('69z. le code est echappe :', /&lt;stdio.h&gt;/.test(sr) ? 'echappe' : 'brut',
      /&lt;stdio.h&gt;/.test(sr) && !/<stdio/.test(sr) ? 'OK' : 'KO');
  }

  // UNE ALERTE, UNE SEULE NOTIFICATION. Il y en avait trois pour un meme tour fini : la
  // bulle de l'app, la notification systeme du navigateur, le push ntfy. Chacune a sa
  // raison d'etre, mais pas en meme temps.
  {
    ctx.NOTIFS.length = 0;
    document.visibilityState = 'visible';
    listeners.notify({ data: JSON.stringify({ title: 'Gengar a fini', message: 'tour termine', kind: 'done' }) });
    console.log('69m. app sous les yeux : la bulle suffit :', ctx.NOTIFS.length + ' notification(s) systeme',
      ctx.NOTIFS.length === 0 ? 'OK' : 'KO');
    document.visibilityState = 'hidden';
    listeners.notify({ data: JSON.stringify({ title: 'Gengar a fini', message: 'tour termine', kind: 'done' }) });
    console.log('69n. app en arriere-plan : le systeme prend le relais :',
      ctx.NOTIFS.join(' / ') || 'aucune', ctx.NOTIFS.length === 1 ? 'OK' : 'KO');
    document.visibilityState = 'visible';
  }

  console.log('70a. le carnet ferme toujours la file :', liste[liste.length - 1],
    liste[liste.length - 1] === 'carnets:' && liste.filter((x) => x === 'carnets:').length === 1
      ? 'OK' : 'KO');

  ctx.applyWs('/p/alpha');
  key('n');
  console.log('70b. « n » ouvre le carnet :', 'ws=' + ws() + ' couche=' + (affiche() ? 'affichee' : 'cachee'),
    ws() === 'carnets:' && affiche() ? 'OK' : 'KO');
  key('n');
  console.log('70c. « n » ramene d ou l on venait :', 'ws=' + ws() + ' couche=' + (affiche() ? 'affichee' : 'cachee'),
    ws() === '/p/alpha' && !affiche() ? 'OK' : 'KO');

  // le stylet pose sur la conversation ouvre le carnet ; le doigt, jamais
  const pointe = (type, w, h) => byId.feed.dispatch('pointerdown',
    { pointerType: type, width: w == null ? 1 : w, height: h == null ? 1 : h,
      isPrimary: true, target: byId.feed, preventDefault() {} });
  pointe('touch', 34, 30);
  console.log('70d. le doigt ne bascule rien :', 'ws=' + ws(), ws() === '/p/alpha' ? 'OK' : 'KO');
  // et un contact LARGE annonce comme un stylet n'en est pas un : une mine touche
  // l'ecran sur un point, une pulpe de doigt sur trois centimetres carres
  pointe('pen', 32, 28);
  console.log('70d2. un contact large ne passe pas, meme annonce « pen » :', 'ws=' + ws(),
    ws() === '/p/alpha' ? 'OK' : 'KO');
  // une paume posee a cote de la mine n'est pas le contact principal
  byId.feed.dispatch('pointerdown', { pointerType: 'pen', width: 2, height: 2,
    isPrimary: false, target: byId.feed, preventDefault() {} });
  console.log('70d3. un contact secondaire non plus :', 'ws=' + ws(),
    ws() === '/p/alpha' ? 'OK' : 'KO');
  pointe('pen', 2, 2);
  console.log('70e. le stylet ouvre le carnet :', 'ws=' + ws() + ' couche=' + (affiche() ? 'affichee' : 'cachee'),
    ws() === 'carnets:' && affiche() ? 'OK' : 'KO');

  // ... y compris pose SUR UNE LIGNE de la conversation. Passe quelques tours elles
  // couvrent tout l'ecran : exiger un pixel de vide, c'est un mecanisme qui a l'air
  // mort. Une ligne ne repond rien d'autre a une mine posee dessus.
  key('n');
  const ligne = { className: 'ev prompt',
    closest(sel) { return /\.ev/.test(sel) ? this : null } };
  byId.feed.dispatch('pointerdown', { pointerType: 'pen', width: 2, height: 2,
    isPrimary: true, target: ligne, preventDefault() {} });
  console.log('70e2. le stylet pose sur une ligne du flux ouvre aussi le carnet :',
    'ws=' + ws(), ws() === 'carnets:' ? 'OK' : 'KO');
  // UNE MINE QUI ANNONCE PLUS DE 2 px RESTE UNE MINE. Le seuil etait a 8 : un iPad
  // n'annonce `pen` que pour un vrai stylet, mais rien ne garantit la taille qu'il
  // rapporte — un Pencil Pro peut en annoncer davantage, et tout mourait en silence.
  key('n');
  pointe('pen', 12, 12);
  console.log('70e4. une mine qui annonce 12 px passe encore :', 'ws=' + ws(),
    ws() === 'carnets:' ? 'OK' : 'KO');
  // ... et un contact refuse ne l'est plus EN SILENCE : c'est ce qui a fait passer le
  // mecanisme pour mort
  key('n');
  byId.toast.textContent = '';
  pointe('pen', 34, 30);
  console.log('70e5. un contact refuse dit pourquoi :', '« ' + byId.toast.textContent + ' »',
    /stylet ignore/.test(byId.toast.textContent) && ws() === '/p/alpha' ? 'OK' : 'KO');

  // ... mais une piece jointe ou un bouton gardent leur geste
  ctx.applyWs('/p/alpha');
  const vignette = { className: 'thumb',
    closest(sel) { return /\.thumb/.test(sel) ? this : null } };
  byId.feed.dispatch('pointerdown', { pointerType: 'pen', width: 2, height: 2,
    isPrimary: true, target: vignette, preventDefault() {} });
  console.log('70e3. une vignette garde son geste :', 'ws=' + ws(),
    ws() === '/p/alpha' ? 'OK' : 'KO');
  ctx.applyWs('carnets:');

  key('n');       // on ressort du carnet pour la suite

  // Depuis un espace SANS agent, la fleche ne doit rien sauter : c'est ce qui
  // enfermait dans le carnet, ou il n'y a par nature aucun agent.
  key('n');
  key('Tab'); key('ArrowRight');
  // Le cran suivant est l'ATELIER : on n'est pas enferme, et la couche du carnet se
  // referme derriere nous — un seul univers a l'ecran.
  console.log('70g. la fleche fait sortir du carnet :',
    'carnet=' + (byId.notes.hidden ? 'cachee' : 'affichee')
    + ' atelier=' + (byId.code.hidden ? 'cachee' : 'affichee'),
    byId.notes.hidden === true && byId.code.hidden === false ? 'OK' : 'KO');
  key('ArrowUp');   // la verticale rend les projets : l'horizontale tourne en bas
  console.log('70g2. ... et la verticale rend un vrai projet :', 'ws=' + ws(),
    ws() !== 'carnets:' && byId.code.hidden === true ? 'OK' : 'KO');
  key('Escape');

  /* ------------------------------------------------- l'univers code : l'atelier ---
   * L'atelier n'est PAS un espace de plus : c'est une VUE du projet qu'on regarde. Ces
   * controles tiennent a cette difference — `c` ne doit jamais changer de workspace, et
   * l'atelier doit suivre celui qu'on choisit ailleurs.
   */
  const codeAffiche = () => byId.code.hidden === false;
  const dernierProjet = () => {
    const m = ENVOYE.code.filter((x) => x && x.pd === 'projet');
    return m.length ? m[m.length - 1].cwd : null;
  };

  ctx.setAgents([
    { id: 'a1', name: 'Lucario', cwd: '/p/alpha', status: 'idle', turns: 0, costUsd: 0 },
    { id: 'a2', name: 'Gengar', cwd: '/p/beta', status: 'idle', turns: 0, costUsd: 0 },
  ]);
  ctx.applyWs('/p/alpha');
  ENVOYE.code.length = 0;
  key('c');
  console.log('71a. « c » ouvre l atelier :', 'couche=' + (codeAffiche() ? 'affichee' : 'cachee')
    + ' ws=' + ws(), codeAffiche() && ws() === '/p/alpha' ? 'OK' : 'KO');
  // `ditProjetAuCode` ne repete pas un projet deja annonce — c'est voulu. On force donc
  // l'envoi pour le lire, plutot que de dependre de ce qu'un controle precedent a laisse.
  ctx.ditProjetAuCode(true);
  console.log('71b. ... et il dit quel projet regarder :', dernierProjet(),
    dernierProjet() === '/p/alpha' ? 'OK' : 'KO');

  // CHOISIR UN ESPACE, C'EST PARTIR AILLEURS : la couche se retire. Elle restait posee,
  // et depuis l'atelier taper la vignette du projet ou l'on etait DEJA ne changeait rien
  // (`cwd === WS`) — sans clavier, on n'en sortait plus.
  ctx.applyWs('/p/beta');
  console.log('71c. changer d espace fait sortir de l atelier :',
    'ws=' + ws() + ' couche=' + (codeAffiche() ? 'affichee' : 'cachee'),
    ws() === '/p/beta' && !codeAffiche() ? 'OK' : 'KO');

  key('c');
  console.log('71c1. ... et il sait toujours quel projet regarder :', dernierProjet(),
    dernierProjet() === '/p/beta' ? 'OK' : 'KO');

  // le cas qui enfermait : la vignette de l'espace COURANT, tapee depuis l'atelier
  ctx.pickWs('/p/beta');
  console.log('71c2. la vignette de l espace courant en fait sortir aussi :',
    'ws=' + ws() + ' couche=' + (codeAffiche() ? 'affichee' : 'cachee'),
    ws() === '/p/beta' && !codeAffiche() ? 'OK' : 'KO');

  key('c');
  key('c');
  console.log('71d. « c » referme l atelier :', 'couche=' + (codeAffiche() ? 'affichee' : 'cachee')
    + ' ws=' + ws(), !codeAffiche() && ws() === '/p/beta' ? 'OK' : 'KO');

  /* ON REVIENT DANS L ATELIER APRES UN RECHARGEMENT. L'univers regarde vivait en
   * memoire seule : recharger la page depuis l'atelier retombait dans le flux des
   * agents, alors que l'espace de travail, lui, est garde depuis toujours (`pd_ws`).
   * C'est l'app qui retient l'univers ; l'atelier, lui, retrouve ses fichiers. */
  key('c');
  console.log('71d1. entrer dans l atelier laisse la trace du prochain chargement :',
    'pd_code=' + ctx.localStorage.getItem('pd_code'),
    ctx.localStorage.getItem('pd_code') === 'on' && codeAffiche() ? 'OK' : 'KO');
  key('c');
  console.log('71d2. ... et en sortir l efface :',
    'pd_code=' + ctx.localStorage.getItem('pd_code'),
    ctx.localStorage.getItem('pd_code') === null ? 'OK' : 'KO');
  // Le carnet referme l'atelier — un seul univers a l'ecran. La trace doit tomber avec
  // lui, sinon le chargement suivant reposerait l'atelier PAR-DESSUS le carnet.
  key('c');
  ctx.showNotes(true);
  console.log('71d3. passer au carnet efface la trace de l atelier :',
    'pd_code=' + ctx.localStorage.getItem('pd_code')
      + ' atelier=' + (codeAffiche() ? 'affiche' : 'cache'),
    ctx.localStorage.getItem('pd_code') === null && !codeAffiche() ? 'OK' : 'KO');
  ctx.showNotes(false);

  /* TAB N'APPELLE PLUS LES ESPACES DEPUIS L'ATELIER. La-bas c'est une touche
   * d'EDITEUR — elle pose un retrait, elle complete — et le curseur y passe la journee
   * dans du code : la reprendre pour partir ailleurs est un depart qu'on ne demande
   * jamais. Le bandeau a donc son raccourci a lui, `alt+tab`, qui vaut des DEUX cotes de
   * l'iframe : sans quoi la regle dependrait de l'endroit ou le curseur se trouve,
   * c'est-a-dire de rien qu'on voie. */
  const keyAlt = (k) => docListeners.keydown.forEach((fn) => fn(
    { key: k, altKey: true, target: { tagName: 'BODY' }, preventDefault() {}, shiftKey: false }));
  const bandeau = () => byId.v2._cls.has('wsopen');
  key('c');
  key('Tab');
  console.log('71d4. tab seul n ouvre pas les espaces depuis l atelier :',
    'atelier=' + (codeAffiche() ? 'affiche' : 'cache') + ' bandeau=' + (bandeau() ? 'ouvert' : 'ferme'),
    codeAffiche() && !bandeau() ? 'OK' : 'KO');
  keyAlt('Tab');
  console.log('71d5. ... mais alt+tab les ouvre :', 'bandeau=' + (bandeau() ? 'ouvert' : 'ferme'),
    bandeau() ? 'OK' : 'KO');
  keyAlt('Tab');
  console.log('71d6. ... et le referme, comme un interrupteur :',
    'bandeau=' + (bandeau() ? 'ouvert' : 'ferme'), !bandeau() ? 'OK' : 'KO');
  /* CTRL+TAB : L ONGLET VOISIN. Il ne vivait que dans l'iframe, donc il ne marchait que
   * le clavier dedans — et il n'y est pas toujours : au retour d'un rechargement, le
   * cadre recoit sa source et le `focus()` part dans la foulee, sur une page pas encore
   * chargee. `alt+tab` s'en sortait, etant pose des deux cotes ; celui-ci n'avait qu'une
   * moitie. `ctrl+alt+fleche` fait le meme travail, la ou le navigateur garde `ctrl+tab`
   * pour ses propres onglets. */
  const keyMod = (k, mods) => docListeners.keydown.forEach((fn) => fn(
    Object.assign({ key: k, target: { tagName: 'BODY' }, preventDefault() {}, shiftKey: false }, mods)));
  const versAtelier = () => {
    const m = ENVOYE.code.filter((x) => x && x.pd === 'onglet');
    return m.length ? m[m.length - 1].pas : null;
  };
  ENVOYE.code.length = 0;
  keyMod('Tab', { ctrlKey: true });
  console.log('71d8. ctrl+tab demande l onglet suivant a l atelier :',
    'envoye=' + versAtelier(), versAtelier() === 1 ? 'OK' : 'KO');
  keyMod('Tab', { ctrlKey: true, shiftKey: true });
  console.log('71d9. ... et ctrl+maj+tab le precedent :', 'envoye=' + versAtelier(),
    versAtelier() === -1 ? 'OK' : 'KO');
  ENVOYE.code.length = 0;
  keyMod('ArrowRight', { ctrlKey: true, altKey: true });
  console.log('71d10. ctrl+alt+fleche fait le meme travail :', 'envoye=' + versAtelier(),
    versAtelier() === 1 ? 'OK' : 'KO');
  key('c');                                   // on ressort de l'atelier
  ENVOYE.code.length = 0;
  keyMod('Tab', { ctrlKey: true });
  console.log('71d11. hors de l atelier, ctrl+tab ne demande rien :',
    'envoye=' + versAtelier(), versAtelier() === null ? 'OK' : 'KO');
  key('Tab');
  console.log('71d7. hors de l atelier, tab garde son role :',
    'bandeau=' + (bandeau() ? 'ouvert' : 'ferme'), bandeau() ? 'OK' : 'KO');
  key('Tab');

  // L'ATELIER EST UN UNIVERS A PART : il a ses propres chantiers, et l'on y entre de
  // n'importe ou — depuis un carnet comme depuis un espace vide. Il ouvrait autrefois le
  // projet regarde, et refusait donc de s'ouvrir la ou il n'y en avait pas.
  ctx.applyWs('carnets:');
  key('c');
  console.log('71e. l atelier s ouvre meme depuis les carnets :',
    'couche=' + (codeAffiche() ? 'affichee' : 'cachee'), codeAffiche() ? 'OK' : 'KO');
  key('c');   // et l'on en ressort

  // AU DOIGT : `c` demande un clavier, et l'iPad n'en a pas toujours un. Le bandeau des
  // espaces porte donc une vignette ATELIER, en bout de rangee comme CARNETS. Elle
  // n'est PAS un espace : elle ne doit changer ni `WS`, ni les agents affiches.
  {
    const avant = ws();
    ctx.renderWs();
    const tuile = byId.wsitems.children.find((el) => el._cls.has('atelier'));
    console.log('71e1. le bandeau porte une vignette ATELIER :',
      tuile ? tuile.innerHTML.replace(/<[^>]*>/g, ' ').trim() : 'absente',
      tuile && /ATELIER/.test(tuile.innerHTML) ? 'OK' : 'KO');
    if (tuile && tuile.onclick) tuile.onclick();
    console.log('71e2. et la taper ouvre l atelier sans changer d espace :',
      'couche=' + (codeAffiche() ? 'affichee' : 'cachee') + ' ws=' + ws(),
      codeAffiche() && ws() === avant ? 'OK' : 'KO');
    ctx.renderWs();
    const rallumee = byId.wsitems.children.find((el) => el._cls.has('atelier'));
    console.log('71e3. la vignette s allume quand l atelier est ouvert :',
      rallumee ? rallumee.className : 'absente',
      rallumee && rallumee._cls.has('on') ? 'OK' : 'KO');
    // ... et le PROJET, lui, s eteint : le laisser allume faisait croire qu on etait
    // encore dans son espace, donc que le taper ne servait a rien.
    // ni l'ATELIER ni l'ARCADE ne sont des projets : la premiere s'allume parce qu'on y
    // est, la seconde parce que la console TOURNE — aucune des deux ne dit un espace.
    const projets = byId.wsitems.children
      .filter((el) => !el._cls.has('atelier') && !el._cls.has('arcade'));
    console.log('71e4. ... et aucun projet ne reste selectionne :',
      projets.filter((el) => el._cls.has('on')).length + ' allume(s)',
      projets.every((el) => !el._cls.has('on')) ? 'OK' : 'KO');
    key('c');   // et l'on en ressort
  }

  // Les deux univers sont des couches posees sur la meme app. Elles ne peuvent pas etre
  // a l'ecran ensemble : l'une cacherait l'autre sans qu'on sache laquelle on pilote.
  // Le carnet est un ESPACE, donc y aller emmene ailleurs — et l'atelier, qui suit le
  // projet regarde, doit se retirer de lui-meme.
  ctx.applyWs('/p/alpha');
  key('c');
  key('n');
  console.log('71f. aller au carnet retire l atelier :',
    'carnet=' + (affiche() ? 'affiche' : 'cache') + ' atelier=' + (codeAffiche() ? 'affiche' : 'cache'),
    affiche() && !codeAffiche() ? 'OK' : 'KO');
  key('n');       // retour au projet

  // Ce que l'agent du PROJET repond arrive dans l'atelier ; ce qu'un agent d'un autre
  // projet dit n'y a rien a faire. C'est le projet qui decide, et non l'identifiant
  // retenu au moment de la question : un agent recree changeait d'id et l'atelier
  // devenait sourd.
  key('c');
  // UN ROBOT PAR PROJET DE CODE, ET IL N'EST PAS D'ICI. Il porte `atelier: true` : pas
  // de carte, pas d'espace de travail en plus. C'est la demande — utiliser l'assistant
  // de l'atelier ne doit rien faire apparaitre dans l'app.
  {
    const avant = ctx.wsList().length;
    ctx.setAgents([
      { id: 'a1', name: 'Lucario', cwd: '/p/alpha', status: 'idle', turns: 0, costUsd: 0 },
      { id: 'a2', name: 'Gengar', cwd: '/p/beta', status: 'idle', turns: 0, costUsd: 0 },
      { id: 'rb', name: 'Scizor', cwd: '/p/gamma', status: 'idle', turns: 0, costUsd: 0, atelier: true },
    ]);
    const vues = cards().map((c) => c.dataset.agent);
    console.log('71f1. le robot de l atelier n a pas de carte dans l app :',
      vues.join(' ') || 'aucune', !vues.includes('rb') ? 'OK' : 'KO');
    console.log('71f2. ... et il n ajoute pas d espace de travail :',
      ctx.wsList().length + ' espace(s), avant ' + avant,
      ctx.wsList().length === avant && !ctx.wsList().includes('/p/gamma') ? 'OK' : 'KO');
  }

  // UNE SEULE SOURCE. L'app renvoyait les reponses de ses agents vers l'atelier ; c'est
  // fini, l'atelier a SON robot (un par projet) et ecoute le flux lui-meme. Deux sources
  // pour une meme colonne, c'etait la cause de « je ne vois pas toujours les reponses » :
  // ce qui arrivait avant que le pont soit pret n'existait nulle part.
  ENVOYE.code.length = 0;
  ctx.addEvent({ agent: 'a1', kind: 'text', text: 'voila pourquoi' });
  ctx.addEvent({ agent: 'a2', kind: 'text', text: 'moi je parle d autre chose' });
  const recu = ENVOYE.code.filter((m) => m.pd === 'reponse' || m.pd === 'etape');
  console.log('71g. l app ne renvoie plus de reponse a l atelier :',
    recu.length + ' message(s)', recu.length === 0 ? 'OK' : 'KO');

  // Une chose continue de passer, et elle ne concerne pas la conversation : un fichier
  // vient d'etre ecrit, l'arbre de l'atelier doit se relire.
  ENVOYE.code.length = 0;
  ctx.addEvent({ agent: 'a1', kind: 'tool', name: 'Write', summary: '/p/alpha/src/neuf.c' });
  const ecrit = ENVOYE.code.filter((m) => m.pd === 'ecrit');
  console.log('71h. ... mais une ecriture rouvre son arbre :', ecrit.length + ' signal(s)',
    ecrit.length === 1 ? 'OK' : 'KO');

  key('c');       // on referme : les controles suivants regardent l'app

  // Un agent QUI TRAVAILLE dans les carnets ne doit pas ajouter une seconde vignette :
  // la liste d'origine ajoute l'espace de chaque agent, et le sien EST deja le
  // sentinelle des carnets. En dernier, parce que ce controle remplace la liste des
  // agents et que les precedents en ont besoin.
  ctx.setAgents([{ id: 'tut', name: 'Tuteur', cwd: '/x/notes', status: 'idle', turns: 0, costUsd: 0 }]);
  const combien = ctx.wsList().filter((c) => c === 'carnets:').length;
  console.log('70h. l agent des carnets n ajoute pas une seconde vignette :',
    combien + ' fois « carnets: »', combien === 1 ? 'OK' : 'KO');
  /* ======================================================================
   *  LA CONSOLE — la fenetre des jeux, posee par-dessus l'app.
   *
   *  Elle n'est pas un espace de travail : rien de ce qui precede ne la
   *  concerne, elle n'entre dans aucune file et ne referme rien. Ce qu'il faut
   *  verifier tient en deux points — elle est TOUJOURS la, et elle ne prend le
   *  clavier que lorsqu'on le lui donne.
   * =================================================================== */
  // le banc l'a repliee pour pouvoir parler aux agents (voir le controle 7) : on la
  // deplie le temps de la mesurer, et on la replie en sortant
  ctx.arcReplie(false);
  console.log('72a. la console est dans la page des le chargement :',
    String(byId.arcadeFrame.src).split('?')[0],
    /^\/arcade\.html/.test(String(byId.arcadeFrame.src)) ? 'OK' : 'KO');

  const px = (v) => parseFloat(v) || 0;
  const surface = () => px(byId.arcade.style.width) * px(byId.arcade.style.height);

  ctx.window.innerWidth = 1280; ctx.window.innerHeight = 900;
  ctx.arcPlace({ x: null, y: null, w: null });
  // en bas a droite : 1280 - 282 - 18 = 980, et 900 - (282*1,5 + 30) - 18 = 429
  console.log('72b. sans souvenir, elle se pose en bas a droite :',
    byId.arcade.style.left + ' / ' + byId.arcade.style.top,
    byId.arcade.style.left === '980px' && byId.arcade.style.top === '429px' ? 'OK' : 'KO');

  // Un NEUVIEME de l'ecran : c'est une SURFACE qu'on vise, pas une largeur — c'est elle
  // qu'on voit. La largeur qui la rend depend donc de la forme de l'ecran.
  console.log('72c. elle occupe un neuvieme de l ecran :',
    'un ' + (1280 * 900 / surface()).toFixed(1) + 'eme de l ecran',
    Math.abs(1280 * 900 / surface() - 9) < 0.3 ? 'OK' : 'KO');
  console.log('72d. sa hauteur suit sa largeur : deux ecrans DS font du 2:3 :',
    byId.arcade.style.width + ' → ' + byId.arcade.style.height,
    byId.arcade.style.height === (282 * 1.5 + 30) + 'px' ? 'OK' : 'KO');

  // Une fenetre poussee hors de l'ecran ne se rattrape plus : on la borne a chaque pose,
  // et pas seulement au deplacement — passer d'un grand ecran au telephone suffit.
  ctx.arcPlace({ x: 99999, y: 99999 });
  console.log('72e. elle ne peut pas sortir de l ecran :',
    byId.arcade.style.left + ' / ' + byId.arcade.style.top,
    byId.arcade.style.left === (1280 - 282) + 'px'
    && byId.arcade.style.top === (900 - 30 - 4) + 'px' ? 'OK' : 'KO');

  // SUR UN TELEPHONE AUSSI c'est une fenetre. Elle s'y amarrait en bas, pleine largeur :
  // elle prenait la moitie de l'ecran et ne se deplacait plus, ce qui est exactement ce
  // qu'on ne veut pas d'une console — on la pousse la ou elle ne gene pas.
  ctx.window.innerWidth = 430; ctx.window.innerHeight = 900;
  ctx.arcPlace({ x: null, y: null, w: null });
  console.log('72f. sur un telephone, elle reste un neuvieme :',
    byId.arcade.style.width + ' x ' + byId.arcade.style.height
    + ' — un ' + (430 * 900 / surface()).toFixed(1) + 'eme',
    Math.abs(430 * 900 / surface() - 9) < 0.3 && byId.arcade.style.width !== 'auto' ? 'OK' : 'KO');
  ctx.arcPlace({ x: 12, y: 12 });
  console.log('72g. ... et elle s y deplace comme ailleurs :',
    byId.arcade.style.left + ' / ' + byId.arcade.style.top,
    byId.arcade.style.left === '12px' && byId.arcade.style.top === '12px' ? 'OK' : 'KO');
  ctx.window.innerWidth = 1280;
  ctx.arcPlace({ x: null, y: null });

  /* UNE SEULE TAILLE IMPOSEE : LA PLUS PETITE, celle ou la console s'ouvre.
   *
   * Elle avait quatre crans et TROIS facons d'en changer — un bouton dans la poignee,
   * maj+J, deux doigts poses dessus — pour un reglage qu'on touche une fois par
   * semaine, et un bouton de plus dans une poignee de trente pixels. Il ne reste que la
   * poignee du coin bas-droit, qui agrandit librement, et un PLANCHER : la fenetre ne
   * descend jamais sous la taille ou elle s'est ouverte.
   *
   * Le faux DOM ne mesure rien tout seul : on lui donne un rectangle qui suit le style
   * pose, sinon le glissement de la poignee lirait une largeur de zero et le banc
   * validerait n'importe quoi. */
  byId.arcade.getBoundingClientRect = () => ({
    left: px(byId.arcade.style.left), top: px(byId.arcade.style.top),
    width: px(byId.arcade.style.width), height: px(byId.arcade.style.height),
  });
  ctx.arcPlace({ x: null, y: null, w: null });
  const petite = px(byId.arcade.style.width);
  const tire = (dx) => {
    byId.arcGrip.dispatch('pointerdown', { pointerId: 9, clientX: 700, clientY: 700,
      target: byId.arcGrip, currentTarget: byId.arcGrip, preventDefault() {} });
    byId.arcGrip.dispatch('pointermove', { pointerId: 9, clientX: 700 + dx, clientY: 700,
      target: byId.arcGrip, currentTarget: byId.arcGrip, preventDefault() {} });
    byId.arcGrip.dispatch('pointerup', { pointerId: 9, clientX: 700 + dx, clientY: 700,
      target: byId.arcGrip, currentTarget: byId.arcGrip, preventDefault() {} });
  };
  tire(200);
  console.log('72g1. la poignee du coin agrandit la fenetre :',
    petite + 'px → ' + byId.arcade.style.width,
    Math.abs(px(byId.arcade.style.width) - (petite + 200)) <= 1 ? 'OK' : 'KO');
  // ... et la hauteur suit, comme toujours : deux ecrans DS empiles font du 2:3
  console.log('72g2. ... et la hauteur suit la largeur :',
    byId.arcade.style.width + ' → ' + byId.arcade.style.height,
    byId.arcade.style.height === ((petite + 200) * 1.5 + 30) + 'px' ? 'OK' : 'KO');

  // LE PLANCHER. C'est toute la demande : on peut etendre, jamais retrecir en dessous
  // de la taille d'ouverture — sinon la console finit en timbre-poste illisible.
  tire(-1000);
  console.log('72g3. ... mais elle ne descend jamais sous sa taille d ouverture :',
    byId.arcade.style.width + ' pour un plancher de ' + petite + 'px',
    px(byId.arcade.style.width) === petite ? 'OK' : 'KO');

  // Une largeur plus petite RANGEE (vieille sauvegarde, ecran qui retrecit) remonte
  // d'elle-meme : le plancher est applique a chaque pose, pas seulement au glissement.
  ctx.arcPlace({ w: 40 });
  console.log('72g4. une largeur trop petite deja rangee remonte au plancher :',
    byId.arcade.style.width, px(byId.arcade.style.width) === petite ? 'OK' : 'KO');

  /* PLUS DE BOUTON DE TAILLE dans la poignee, et plus de raccourci : la poignee du coin
   * est la seule a redimensionner. On verifie que la page ne demande meme plus
   * `#arcZoom` — dans ce faux DOM, un `querySelector` CREE le noeud, donc son absence
   * du registre prouve que personne ne l'a cherche. */
  console.log('72g5. la poignee ne porte plus de bouton de taille :',
    Object.prototype.hasOwnProperty.call(byId, 'arcZoom') ? 'encore la' : 'parti',
    !Object.prototype.hasOwnProperty.call(byId, 'arcZoom') ? 'OK' : 'KO');
  const majJ = () => docListeners.keydown.forEach((fn) => fn({
    key: 'J', shiftKey: true, target: { tagName: 'BODY' }, preventDefault() {},
  }));
  const avantMajJ = byId.arcade.style.width;
  majJ();
  console.log('72g6. ... ni maj+J, ni le pincement a deux doigts :',
    'largeur ' + byId.arcade.style.width + ', arcPince=' + typeof ctx.arcPince,
    byId.arcade.style.width === avantMajJ && typeof ctx.arcPince === 'undefined' ? 'OK' : 'KO');
  ctx.arcPlace({ w: null, x: null, y: null });

  // `j` donne le clavier : dans cette fenetre les touches JOUENT, il ne peut donc pas
  // lui etre laisse en permanence — on commanderait des agents en appuyant sur A.
  ARCFOCUS.pris = 0; ARCFOCUS.rendu = 0;
  key('j');
  console.log('72h. « j » donne le clavier a la console :',
    'pris ' + ARCFOCUS.pris + ' fois, liseré=' + (byId.arcade._cls.has('clav') ? 'allume' : 'eteint'),
    ARCFOCUS.pris === 1 && byId.arcade._cls.has('clav') ? 'OK' : 'KO');
  key('j');
  console.log('72i. ... et « j » le rend :',
    'rendu ' + ARCFOCUS.rendu + ' fois, liseré=' + (byId.arcade._cls.has('clav') ? 'allume' : 'eteint'),
    ARCFOCUS.rendu === 1 && !byId.arcade._cls.has('clav') ? 'OK' : 'KO');

  // Un doigt pose DANS la fenetre le prend, pose AILLEURS le rend. Sans ce second
  // geste, on repartait travailler avec le clavier reste dans le jeu.
  const doigt = (cible) => docListeners.pointerdown.forEach((fn) => fn({ target: cible }));
  doigt(byId.arcHead);
  console.log('72j. un doigt dans la console prend le clavier :',
    byId.arcade._cls.has('clav') ? 'pris' : 'pas pris',
    byId.arcade._cls.has('clav') ? 'OK' : 'KO');
  doigt(byId.txt);
  console.log('72k. ... et un doigt dans l app le rend :',
    byId.arcade._cls.has('clav') ? 'toujours au jeu' : 'rendu',
    !byId.arcade._cls.has('clav') ? 'OK' : 'KO');

  // Repliee, la console RESTE a l'ecran : c'est ce qui la distingue d'une couche qu'on
  // ferme — on sait toujours qu'elle est la, et ou la reprendre.
  ctx.arcReplie(true);
  console.log('72l. repliee, elle garde sa poignee a l ecran :',
    'classe=' + byId.arcade.className + ' hauteur=« ' + byId.arcade.style.height + ' »',
    byId.arcade._cls.has('min') && byId.arcade.style.height === '' ? 'OK' : 'KO');
  console.log('72m. ... et sa place est retenue :',
    ctx.localStorage.getItem('pd_arcade'),
    /"min":true/.test(String(ctx.localStorage.getItem('pd_arcade'))) ? 'OK' : 'KO');

  /* REPLIER MET LE JEU EN PAUSE, et c'est le CADRE qui doit l'apprendre : repliee, la
   * console reste a l'ecran et sa page continue de tourner — en mode live le donjon
   * jouait ses tours derriere une poignee de trente pixels, et on le retrouvait deux
   * etages plus bas, l'equipe a terre. Seule la FERMETURE vide le cadre ; le repli, lui,
   * se dit. */
  ARCSON.length = 0;
  ctx.arcReplie(false);
  console.log('72m2. deplier le dit au cadre :',
    'dit : ' + JSON.stringify(ARCSON[ARCSON.length - 1] || null),
    ARCSON.some((m) => m.pd === 'plie' && m.on === false) ? 'OK' : 'KO');
  ARCSON.length = 0;
  ctx.arcReplie(true);
  console.log('72m3. ... et replier aussi, c est la pause :',
    'dit : ' + JSON.stringify(ARCSON[ARCSON.length - 1] || null),
    ARCSON.some((m) => m.pd === 'plie' && m.on === true) ? 'OK' : 'KO');

  /* REPLIEE, ELLE LE RESTE. Un seul geste plie et deplie : le bouton du repli.
   *
   * Tout le reste la laissait s'ouvrir toute seule, et c'est le DEPLACEMENT qui en
   * souffrait : on prend la console par sa poignee, donc on pose un doigt dessus, donc
   * elle prenait le clavier, donc elle se depliait. On la bouge justement parce qu'elle
   * gene la ou elle est — la derouler a ce moment-la est le contraire de ce qu'on veut.
   */
  key('j');
  console.log('72n. « j » ne la deplie pas :',
    byId.arcade._cls.has('min') ? 'toujours repliee' : 'depliee',
    byId.arcade._cls.has('min') ? 'OK' : 'KO');
  doigt(byId.arcHead);
  console.log('72o. ... un doigt sur sa poignee non plus — c est par la qu on la deplace :',
    byId.arcade._cls.has('min') ? 'toujours repliee' : 'depliee',
    byId.arcade._cls.has('min') ? 'OK' : 'KO');
  byId.arcMin.onclick();
  console.log('72q. seul le bouton du repli la deplie :',
    byId.arcade._cls.has('min') ? 'toujours repliee' : 'depliee',
    !byId.arcade._cls.has('min') ? 'OK' : 'KO');

  /* Et DEPLACER n'est pas REDIMENSIONNER : la largeur rangee a chaque fin de glissement
   * figeait la largeur calculee du cran, et la fenetre se detachait de son zoom pour
   * avoir ete poussee de trois pixels. */
  ctx.arcPlace({ z: 1, w: null, x: null, y: null });
  const large = byId.arcade.style.width;
  byId.arcHead.dispatch('pointerdown', { pointerId: 5, clientX: 500, clientY: 500, target: byId.arcHead });
  byId.arcHead.dispatch('pointerup', { pointerId: 5, clientX: 540, clientY: 520, target: byId.arcHead });
  ctx.arcPose();
  console.log('72r. deplacer ne fige pas la largeur du cran :',
    'avant ' + large + ', apres ' + byId.arcade.style.width,
    byId.arcade.style.width === large ? 'OK' : 'KO');
  doigt(byId.txt);

  /* LE SON. La fenetre est posee sur un ecran de travail : un jeu qui chante pendant
   * qu'on lit un agent est la premiere chose qu'on veut taire, et on ne veut pas ouvrir
   * la pause pour ca — d'ou un bouton dans la poignee, a cote du zoom et du repli.
   * Le volume, lui, vit dans le CADRE : la poignee ne fait que le lui dire. */
  /* LA POIGNEE DOIT RESTER ATTRAPABLE. Bornee a zero, elle passait sous la barre
   * d'etat d'une tablette : la fenetre montee trop haut ne pouvait plus etre
   * redescendue, faute de quoi que ce soit a saisir. Le plancher est desormais
   * l'encoche (mesuree sur une sonde, `env()` n'existant qu'en CSS), et le plafond
   * laisse toujours la poignee entiere au-dessus du bord bas. */
  /* LE PLAFOND EST CELUI DES FENETRES (`fenHaut`), soit 80 % de la reserve — on en a
     rendu un cinquieme le 18 octobre 2026, et la bande noire `#fenHaut` occupe le
     reste. Une encoche de 24 px donne une reserve de 32 (24 + le doigt) et un plafond
     de 26. La console s'arretait a 32, plus bas que les apps, pour une marge que plus
     rien n'occupait. */
  byId.safeTop._rect = { top: 0, left: 0, width: 0, height: 24 };   // une encoche de 24 px
  ctx.arcPlace({ x: 100, y: -200 });
  console.log('72z. une fenetre poussee vers le haut s arrete sous la bande noire :',
    byId.arcade.style.top + ' (reserve ' + ctx.arcHaut() + ', plafond ' + ctx.fenHaut() + ')',
    byId.arcade.style.top === ctx.fenHaut() + 'px' ? 'OK' : 'KO');
  ctx.arcPlace({ y: 99999 });
  console.log('72z2. ... et sa poignee ne passe jamais sous le bord bas :',
    byId.arcade.style.top + ' pour un ecran de 900px',
    parseFloat(byId.arcade.style.top) <= 900 - 30 - 4 ? 'OK' : 'KO');
  ctx.arcPlace({ x: null, y: null });

  /* LA CONSOLE NAIT MUETTE (18 octobre 2026). Elle est ouverte au demarrage de l'app,
     et le premier doigt pose dedans reveillait son `AudioContext`, qui declare
     `audioSession.type = 'playback'` : iOS arrete alors la musique en cours. On deplace
     cette fenetre bien plus souvent qu'on ne joue. Le bouton part donc du silence, et
     le premier appui REND le son au lieu de le couper. */
  ARCSON.length = 0;
  // on lit la POIGNEE et ce qui est range : `ARC` est un `let`, donc hors de portee
  // du harnais (voir docs/bancs.md)
  console.log('72s0. la console nait muette :',
    'poignee ' + (byId.arcade._cls.has('muet') ? 'barree' : 'vive')
      + ', range ' + ctx.localStorage.getItem('pd_arcade'),
    byId.arcade._cls.has('muet') ? 'OK' : 'KO');
  byId.arcSon.onclick();
  console.log('72s. le bouton rend le son :',
    'dit au cadre : ' + JSON.stringify(ARCSON[ARCSON.length - 1] || null),
    ARCSON.length === 1 && ARCSON[0].pd === 'son' && ARCSON[0].on === true
    && !byId.arcade._cls.has('muet') ? 'OK' : 'KO');
  console.log('72t. ... et le choix est retenu :', ctx.localStorage.getItem('pd_arcade'),
    /"son":true/.test(String(ctx.localStorage.getItem('pd_arcade'))) ? 'OK' : 'KO');
  byId.arcSon.onclick();
  console.log('72u. ... et le bouton le coupe de nouveau :',
    'dit au cadre : ' + JSON.stringify(ARCSON[ARCSON.length - 1] || null),
    ARCSON[ARCSON.length - 1].on === false && byId.arcade._cls.has('muet') ? 'OK' : 'KO');

  /* ------------------------------------ OUVRIR ET FERMER LA CONSOLE ---
   * La console etait chargee au demarrage de l'app et tournait pour toute la session :
   * coeur melonDS, boucle de rendu du donjon, sockets de Showdown, pour un jeu auquel
   * on ne jouait pas. La vignette ARCADE du bandeau l'ouvre et la FERME — fermer veut
   * dire vider le cadre, puisqu'on ne met pas en pause le script d'un autre document.
   */

  ctx.arcReplie(true);   // on rend le champ des consignes a la suite du banc
  {
    /* LA VIGNETTE A DISPARU AVEC LE BANDEAU DES ESPACES — `tab` ouvre la roulette des
       apps, et c'est son interrupteur qui montre et cache la console (voir `test/arc.js`,
       qui le joue au doigt). Ces controles-ci passaient par la vignette : ils
       mesuraient donc une tuile qui n'existe plus, `tuiles.find(...)` rendait
       `undefined`, et le banc MOURAIT sur `arc.onclick()` — toutes les sections
       suivantes, 78 comprise, ne tournaient plus du tout sans qu'une ligne le dise.
       Ce qui compte n'etait pas la vignette mais ce qu'elle declenchait, et ca se
       verifie directement : fermer veut dire VIDER LE CADRE, puisqu'on ne met pas en
       pause le script d'un autre document. */
    const avantWs = ws();
    ARCSON.length = 0;
    ctx.arcMontre(true);
    console.log('73a. la console montree tourne, et devant :',
      'cachee=' + !!byId.arcade.hidden + ' z=' + (ctx.arcZ() || '30 (CSS)'),
      byId.arcade.hidden === false && ctx.arcZ() === '' ? 'OK' : 'KO');
    console.log('73b. le bandeau des espaces, lui, n existe plus :',
      'wsitems=' + (byId.wsitems ? byId.wsitems.children.length + ' tuiles' : 'absent'),
      (!byId.wsitems || byId.wsitems.children.length === 0) ? 'OK' : 'KO');
    ctx.arcMontre(false);
    console.log('73c. « cacher » la retire, et demande a ranger :',
      'cachee=' + !!byId.arcade.hidden + ' dit=' + JSON.stringify(ARCSON[ARCSON.length - 1] || null)
        + ' ws=' + ws(),
      byId.arcade.hidden === true && ARCSON.some((m) => m.pd === 'ferme')
        && ws() === avantWs ? 'OK' : 'KO');
    // LE CADRE N'EST PAS VIDE TOUT DE SUITE : la cartouche depose sa sauvegarde sur le
    // serveur toutes les deux minutes, et vider entre deux depots perdrait la partie.
    console.log('73d. ... mais elle ne coupe pas avant que la sauvegarde soit posee :',
      'cadre=' + byId.arcadeFrame.src + ' attend=' + ctx.arcAttendFermeture(),
      ctx.arcAttendFermeture() === true && byId.arcadeFrame.src !== 'about:blank' ? 'OK' : 'KO');
    ctx.arcVideCadre();        // la console repond « c'est range »
    console.log('73e. ... et sa reponse vide le cadre : elle cesse de tourner :',
      'cadre=' + byId.arcadeFrame.src, byId.arcadeFrame.src === 'about:blank' ? 'OK' : 'KO');
    console.log('73g. ... et l etat est retenu d une session a l autre :',
      String(ctx.localStorage.getItem('pd_arcade')),
      /"ouvert":false/.test(String(ctx.localStorage.getItem('pd_arcade'))) ? 'OK' : 'KO');

    // FERMEE, « j » ne peut plus se contenter de donner le clavier : il n'y a plus de
    // page a qui le donner. Il rouvre.
    key('j');
    console.log('73h. « j » rouvre une console fermee et recharge sa page :',
      'cachee=' + !!byId.arcade.hidden + ' cadre=' + byId.arcadeFrame.src,
      byId.arcade.hidden === false && /^\/arcade\.html\?v=/.test(String(byId.arcadeFrame.src))
        ? 'OK' : 'KO');
    key('j');   // on rend le clavier a l'app
  }

  /* ======================================================================
   *  LES GESTES DU DOIGT — sur une tablette, changer d'agent et voir les
   *  espaces sans remonter au bandeau du haut.
   *
   *  TOUT SE FAIT A DEUX DOIGTS. Un doigt ne sert plus qu'a lire et a taper :
   *  c'est le geste le plus frequent de l'ecran, et le lui reprendre faisait
   *  tourner la page a qui voulait seulement defiler.
   *
   *  Le glisse emprunte `focusSide` a la fleche du clavier, MOINS son dernier
   *  cran : la fleche finit sur un « VIDE » qu'on vise, le doigt tomberait
   *  dessus en voulant seulement tourner une page.
   * =================================================================== */
  {
    ctx.setAgents([
      { id: 'd1', name: 'doigt-1', cwd: '/p/alpha', status: 'idle', turns: 0, costUsd: 0 },
      { id: 'd2', name: 'doigt-2', cwd: '/p/alpha', status: 'idle', turns: 0, costUsd: 0 },
      { id: 'd3', name: 'doigt-3', cwd: '/p/alpha', status: 'idle', turns: 0, costUsd: 0 },
      // un agent ailleurs : sans lui le bandeau n'a aucun espace voisin a viser
      { id: 'd4', name: 'doigt-4', cwd: '/p/beta', status: 'idle', turns: 0, costUsd: 0 },
    ]);
    ctx.applyWs('/p/alpha');
    const actif = () => byId.btnFilter.textContent;
    const vise = () => byId.wsitems.children.findIndex((w) => w._cls.has('pick'));
    const dt = (x, y) => ({ clientX: x, clientY: y });
    // une cible qui ne repond a rien et ne deborde pas : le fond de la conversation
    const fond = { closest: () => null, scrollWidth: 0, clientWidth: 0, parentNode: null };
    // le pincement zoomerait la page si on le laissait faire : le harnais compte les
    // fois ou le code retient le navigateur
    let retenus = 0;
    const pd = () => { retenus++; };

    /* DEUX DOIGTS : c'est le CENTRE qui glisse. `touchend` ne porte plus que le doigt
       leve, donc le dernier `touchmove` est seul a dire ou le geste a fini. */
    const duo = (dx, dy = 0, cible = fond) => {
      const bouge = [dt(360 + dx, 300 + dy), dt(440 + dx, 300 + dy)];
      byId.v2.dispatch('touchstart', { touches: [dt(360, 300), dt(440, 300)], target: cible, preventDefault: pd });
      byId.v2.dispatch('touchmove', { touches: bouge, target: cible, preventDefault: pd });
      byId.v2.dispatch('touchend', { touches: [bouge[1]], changedTouches: [bouge[0]], preventDefault: pd });
      byId.v2.dispatch('touchend', { touches: [], changedTouches: [bouge[1]], preventDefault: pd });
    };
    const solo = (dx, dy = 0, cible = fond) => {
      byId.v2.dispatch('touchstart', { touches: [dt(400, 300)], target: cible, preventDefault: pd });
      byId.v2.dispatch('touchmove', { touches: [dt(400 + dx, 300 + dy)], target: cible, preventDefault: pd });
      byId.v2.dispatch('touchend', { touches: [], changedTouches: [dt(400 + dx, 300 + dy)], preventDefault: pd });
    };
    const pince = (r) => {
      byId.v2.dispatch('touchstart', { touches: [dt(300, 300), dt(500, 300)], target: fond, preventDefault: pd });
      byId.v2.dispatch('touchmove', { touches: [dt(400 - 100 * r, 300), dt(400 + 100 * r, 300)], target: fond, preventDefault: pd });
      byId.v2.dispatch('touchend', { touches: [dt(400, 300)], changedTouches: [dt(400, 300)], preventDefault: pd });
      byId.v2.dispatch('touchend', { touches: [], changedTouches: [dt(400, 300)], preventDefault: pd });
    };

    ctx.select('d1');
    duo(-120);
    console.log('74a. deux doigts vers la gauche : l agent suivant :', actif(),
      actif() === 'doigt-2' ? 'OK' : 'KO');
    duo(120);
    console.log('74b. ... et vers la droite, le precedent :', actif(),
      actif() === 'doigt-1' ? 'OK' : 'KO');

    // UN SEUL DOIGT NE FAIT PLUS RIEN : c'est la lecture et le tap, rien d'autre
    duo(-120);
    solo(-120);
    console.log('74c. un seul doigt ne change plus d agent :', actif(),
      actif() === 'doigt-2' ? 'OK' : 'KO');
    duo(120);

    // LE BOUT DE LA FILE. La fleche y deselectionne — c'est un cran qu'on vise au
    // clavier ; le doigt, lui, ne doit pas rendre un ecran blanc a qui tournait une page.
    duo(120);
    console.log('74d. au bout de la file, le glisse ne vide pas l ecran :', actif(),
      actif() === 'doigt-1' ? 'OK' : 'KO');
    ctx.focusSide(-1);
    console.log('74e. ... alors que la fleche, elle, y deselectionne :', actif(),
      actif() === 'AUCUN' ? 'OK' : 'KO');
    // et depuis la vue vide le geste rattrape un bout de la file, comme la fleche
    duo(-120);
    console.log('74f. depuis la vue vide, le glisse rattrape un agent :', actif(),
      actif() === 'doigt-1' ? 'OK' : 'KO');

    duo(-40);
    console.log('74g. un glisse trop court ne change rien :', actif(),
      actif() === 'doigt-1' ? 'OK' : 'KO');
    // vers le HAUT, deux doigts ne disent rien : ni agent, ni bandeau
    duo(-70, -200);
    console.log('74h. un geste surtout vertical ne change pas d agent :',
      actif() + ' ouvert=' + byId.v2._cls.has('wsopen'),
      actif() === 'doigt-1' && !byId.v2._cls.has('wsopen') ? 'OK' : 'KO');
    // un bloc de code qui deborde defile lui aussi a l'horizontale : c'est lui qu'on
    // bouge quand on pose les doigts dessus
    duo(-120, 0, { closest: () => null, scrollWidth: 900, clientWidth: 300, parentNode: null });
    console.log('74i. ... et un bloc de code qui deborde garde son defilement :', actif(),
      actif() === 'doigt-1' ? 'OK' : 'KO');
    duo(-120, 0, { closest: (s2) => (/button/.test(s2) ? {} : null), parentNode: null });
    console.log('74j. ... un bouton aussi garde son geste :', actif(),
      actif() === 'doigt-1' ? 'OK' : 'KO');

    // TIRER LE BANDEAU VERS LE BAS, a deux doigts : le geste dit ce qu'il fait
    retenus = 0;
    duo(0, 90);
    console.log('74k. deux doigts vers le bas ouvrent les espaces :',
      'ouvert=' + byId.v2._cls.has('wsopen'), byId.v2._cls.has('wsopen') ? 'OK' : 'KO');
    // ... ET LA PAGE NE DESCEND PAS AVEC EUX. Deux doigts font defiler comme un sur
    // iOS : sans ce refus, la conversation glissait sous le bandeau qu'on ouvrait.
    console.log('74k2. ... et le defilement est retenu pendant le geste :',
      retenus + ' fois retenu', retenus > 0 ? 'OK' : 'KO');
    // en revanche un doigt seul ne doit RIEN se faire retenir : c'est la lecture
    ctx.closeWsBar();
    retenus = 0;
    solo(0, 120);
    console.log('74k3. ... alors qu un doigt seul defile librement :',
      retenus + ' fois retenu', retenus === 0 ? 'OK' : 'KO');
    key('Tab');
    // bandeau descendu, le glisse appartient aux espaces : changer d'agent SOUS lui
    // reviendrait a deplacer ce qu'on est en train de choisir
    const vise0 = vise();
    duo(-120);
    console.log('74l. bandeau ouvert, le glisse alterne entre les espaces :',
      'vise ' + vise0 + ' puis ' + vise() + ', agent ' + actif(),
      vise() !== vise0 && byId.v2._cls.has('wsopen') ? 'OK' : 'KO');
    console.log('74m. ... et il ne zoome pas la page au passage :',
      retenus + ' fois retenu', retenus > 0 ? 'OK' : 'KO');
    // TAPER HORS DU BANDEAU VALIDE : le glisse a deja emmene la ou l'on regarde, et
    // c'est bien cet espace-la qu'on voulait — un tap n'est pas un echap
    byId.wsscrim.onclick();
    console.log('74n. taper hors du bandeau valide l espace ou l on est :',
      'ws=' + ctx.localStorage.getItem('pd_ws') + ' ouvert=' + byId.v2._cls.has('wsopen'),
      !byId.v2._cls.has('wsopen') && ctx.localStorage.getItem('pd_ws') === '/p/beta'
        ? 'OK' : 'KO');
    // ... et echap, lui, annule toujours. Le glisse doit avoir VRAIMENT bouge entre
    // les deux, sinon le controle serait vrai sans rien prouver.
    key('Tab'); duo(-120);
    const passe = ctx.localStorage.getItem('pd_ws');
    key('Escape');
    console.log('74n2. ... alors qu echap ramene d ou l on venait :',
      'passe par ' + passe + ', fini a ' + ctx.localStorage.getItem('pd_ws'),
      passe !== '/p/beta' && ctx.localStorage.getItem('pd_ws') === '/p/beta' ? 'OK' : 'KO');
    ctx.applyWs('/p/alpha');   // on rend l'espace de depart aux sections suivantes

    /* LES TROIS UNIVERS SE PRENNENT PAR LE BAS. Ils ferment la file : les atteindre a la
       fleche demandait de traverser tous les projets — sept pressions pour un carnet. */
    const viseNom = () => {
      const el = byId.wsitems.children.find((w) => w._cls.has('pick'));
      const w = el && el.dataset ? el.dataset.ws : null;
      return w === 'carnets:' ? 'carnet' : w === 'atelier:' ? 'atelier'
        : w === 'arcade:' ? 'arcade' : (w || 'aucune');
    };
    key('Tab');
    duo(0, 90);
    console.log('74q. bandeau ouvert, deux doigts vers le bas visent le carnet :',
      viseNom(), viseNom() === 'carnet' ? 'OK' : 'KO');
    duo(0, 90);
    console.log('74q2. ... un cran de plus : l atelier :',
      viseNom(), viseNom() === 'atelier' ? 'OK' : 'KO');
    const arcAv = byId.arcade.hidden;
    duo(0, 90);
    console.log('74q3. ... puis l arcade, visee sans etre ouverte :',
      viseNom() + ' console=' + (byId.arcade.hidden ? 'fermee' : 'ouverte'),
      viseNom() === 'arcade' && byId.arcade.hidden === arcAv ? 'OK' : 'KO');
    // et le geste inverse remonte aux projets : descendre ne doit pas etre une voie sans
    // retour, on tient le geste pour regarder
    duo(0, -90);
    console.log('74q4. ... et vers le haut on remonte aux projets :',
      viseNom() + ' ws=' + ctx.localStorage.getItem('pd_ws'),
      viseNom() === '/p/alpha' && ctx.localStorage.getItem('pd_ws') === '/p/alpha'
        ? 'OK' : 'KO');
    // APRES UN ALLER-RETOUR VERTICAL, gauche et droite gardent leur sens : le curseur
    // doit viser la MEME vignette qu'avec un glisse direct, sans detour par le bas.
    duo(-120);
    const apresAR = viseNom();
    key('Escape'); key('Tab');
    duo(-120);
    const direct = viseNom();
    console.log('74q5. ... et le sens de gauche/droite ne s inverse pas au passage :',
      'avec detour : ' + apresAR + ', sans : ' + direct,
      apresAR === direct ? 'OK' : 'KO');
    /* EN BAS, L'HORIZONTALE RESTE EN BAS, et dans le sens de l'ecran : la rangee est
       carnet | atelier | arcade, de gauche a droite. Glisser vers la GAUCHE pousse donc
       vers l'atelier. Une file unique faisait boucler l'horizontale d'un bout de l'ecran
       a l'autre — c'est ce qui se lisait comme « les controles sont inverses ». */
    key('Escape'); key('Tab');
    duo(0, 90);
    duo(-120);
    const bas1 = viseNom();
    duo(120);
    const bas2 = viseNom();
    console.log('74q6. en bas, l horizontale suit l ecran et n en sort pas :',
      'a gauche → ' + bas1 + ', retour → ' + bas2,
      bas1 === 'atelier' && bas2 === 'carnet' ? 'OK' : 'KO');
    key('Escape');
    // ... et un pincement ouvre toujours : le geste du multitache etait deja la
    pince(1.3);
    console.log('74o. ecarter deux doigts n ouvre pas le bandeau :',
      'ouvert=' + byId.v2._cls.has('wsopen'), !byId.v2._cls.has('wsopen') ? 'OK' : 'KO');
    pince(0.5);
    console.log('74p. pincer pour dezoomer l ouvre encore, comme tab :',
      'ouvert=' + byId.v2._cls.has('wsopen'), byId.v2._cls.has('wsopen') ? 'OK' : 'KO');
    ctx.closeWsBar();
  }
}, 8600);

// --- 75. COUCHER LE CRAYON RANGE LA CONSOLE ---
// Le meme geste que dans le carnet (ou il gomme) : passe 70 degres, le contact ne joue
// plus, il replie la fenetre de l'arcade — donc il met le jeu en pause.
setTimeout(() => {
  const dernierPli = () => {
    for (let i = ARCSON.length - 1; i >= 0; i--) if (ARCSON[i] && ARCSON[i].pd === 'plie') return ARCSON[i];
    return null;
  };
  // le banc garde la console repliee pour pouvoir parler aux agents : ici on teste
  // justement le geste qui la REPLIE, elle doit donc etre deployee
  ctx.arcReplie(false);
  ARCSON.length = 0;

  const mine = (t) => ({ pointerType: 'pen', tiltX: t, tiltY: 0 });
  console.log('75a. mine droite : la console ne bouge pas :',
    ctx.arcCoucheIci(mine(10)) + ', ' + ARCSON.length + ' message(s)',
    ctx.arcCoucheIci(mine(10)) === false && !dernierPli() ? 'OK' : 'KO');

  console.log('75b. un doigt ne range rien non plus :',
    ctx.arcCoucheIci({ pointerType: 'touch' }),
    ctx.arcCoucheIci({ pointerType: 'touch' }) === false ? 'OK' : 'KO');

  const pris = ctx.arcCoucheIci(mine(75));
  console.log('75c. crayon couche a 75 deg : la console se replie :',
    'avale=' + pris + ', ' + JSON.stringify(dernierPli()),
    pris === true && dernierPli() && dernierPli().on === true ? 'OK' : 'KO');

  // la page du jeu, elle, n'envoie pas de contact : elle DEMANDE, par postMessage
  ctx.arcReplie(false);
  ARCSON.length = 0;
  ctx.arcPliDemande();
  console.log('75d. le cadre peut le demander depuis sa page :', JSON.stringify(dernierPli()),
    dernierPli() && dernierPli().on === true ? 'OK' : 'KO');

  // elle REPLIE, elle ne bascule pas : un second crayon couche ne doit pas rouvrir
  ARCSON.length = 0;
  ctx.arcPliDemande();
  console.log('75e. ... et un second geste ne la rouvre pas :',
    (dernierPli() ? JSON.stringify(dernierPli()) : 'aucun message'),
    !dernierPli() ? 'OK' : 'KO');
  ctx.arcReplie(false);

  // le seuil, aux deux bords
  console.log('75f. le seuil est a 70 degres :',
    '69 -> ' + ctx.arcCoucheIci(mine(69)) + ', 71 -> ' + ctx.arcCoucheIci(mine(71)),
    ctx.arcCoucheIci(mine(69)) === false && ctx.arcCoucheIci(mine(71)) === true ? 'OK' : 'KO');
  ctx.arcReplie(false);
}, 8700);

// --- 76. CONSOLE DEPLOYEE : LE STYLET N'EXISTE QUE DEDANS ---
// On joue au Pencil et la console ne couvre qu'un neuvieme de l'ecran : une mine posee
// a cote ouvrait le carnet ou tapait une carte d'agent.
setTimeout(() => {
  const garde = () => (docListeners.pointerdown || []).includes(ctx.arcAvale);
  const touche = (type) => ({ changedTouches: [{ touchType: type }] });

  console.log('76a. un PointerEvent de stylet est reconnu :',
    ctx.vientDuStylet({ pointerType: 'pen' }) + ' / doigt ' + ctx.vientDuStylet({ pointerType: 'touch' }),
    ctx.vientDuStylet({ pointerType: 'pen' }) === true
      && ctx.vientDuStylet({ pointerType: 'touch' }) === false ? 'OK' : 'KO');
  // un contact Pencil emet AUSSI des TouchEvents, et ce sont eux que lisent les gestes
  console.log('76b. ... le Touch de WebKit aussi :',
    ctx.vientDuStylet(touche('stylus')) + ' / doigt ' + ctx.vientDuStylet(touche('direct')),
    ctx.vientDuStylet(touche('stylus')) === true
      && ctx.vientDuStylet(touche('direct')) === false ? 'OK' : 'KO');
  // un clic venu du CLAVIER n'a pas de pointerType : il ne doit pas etre pris pour une mine
  console.log('76c. ... un clic clavier n est pas un stylet :',
    ctx.vientDuStylet({ pointerType: '' }),
    ctx.vientDuStylet({ pointerType: '' }) === false ? 'OK' : 'KO');

  // la garde suit l'etat VISIBLE de la console
  ctx.arcMontre(false);
  console.log('76d. console fermee : aucun ecouteur sur le document :', 'garde=' + garde(),
    garde() === false ? 'OK' : 'KO');
  ctx.arcMontre(true);
  console.log('76e. console deployee : la garde est posee :', 'garde=' + garde(),
    garde() === true ? 'OK' : 'KO');
  /* ... MAIS LE CHAMP DES CONSIGNES RESTE VIF. Il s'eteignait des que la console etait
   * depliee, ce qui obligeait a ranger le jeu pour envoyer une consigne (« replie-la
   * pour ecrire »). La console est une fenetre parmi les autres : c'est le CLAVIER qui
   * decide, et il change de main d'un tap. La raison d'origine tient pour ce cas-la —
   * dans cette fenetre les touches JOUENT, un champ qui garde le focus les avale, et
   * sur une tablette il fait monter le clavier virtuel par-dessus le jeu. */
  // On lit le LIBELLE et la rangee, pas `disabled` : sans agent actif le champ reste
  // eteint pour une tout autre raison (controle 7), et `CURRENT` n'est pas atteignable
  // d'ici — c'est un `let` (voir docs/bancs.md).
  console.log('76e1. ... mais la rangee du bas reste allumee :',
    '« ' + byId.txt.placeholder + ' », rangee '
      + (byId.composer._cls.has('off') ? 'eteinte' : 'allumee'),
    !/clavier|replie/.test(byId.txt.placeholder) && !byId.composer._cls.has('off') ? 'OK' : 'KO');
  ctx.arcClavier(true);
  console.log('76e1b. ... elle ne s eteint QUE quand la console a le clavier :',
    '« ' + byId.txt.placeholder + ' », rangee '
      + (byId.composer._cls.has('off') ? 'eteinte' : 'allumee'),
    /clavier/.test(byId.txt.placeholder) && byId.composer._cls.has('off') ? 'OK' : 'KO');
  ctx.arcClavier(false);
  console.log('76e1c. ... et elle revient des qu elle le rend, console toujours ouverte :',
    '« ' + byId.txt.placeholder + ' », ouverte=' + (byId.arcade.hidden === false),
    !/clavier/.test(byId.txt.placeholder) && !byId.composer._cls.has('off')
      && byId.arcade.hidden === false ? 'OK' : 'KO');
  ctx.arcReplie(true);
  // (sans agent actif le champ reste eteint pour une TOUTE AUTRE raison — c'est le
  //  controle 7 qui couvre celle-la. Ici on verifie que la console l'a bien lache.)
  console.log('76e2. ... repliee, elle rend la rangee du bas :',
    '« ' + byId.txt.placeholder + ' », rangee '
      + (byId.composer._cls.has('off') ? 'eteinte' : 'allumee'),
    !/replie/.test(byId.txt.placeholder) && !byId.composer._cls.has('off') ? 'OK' : 'KO');
  ctx.arcReplie(false);

  let stop = 0;
  const ev = (cible, type) => ({ target: cible, pointerType: type, cancelable: true,
    stopPropagation: () => { stop++; }, preventDefault: () => {} });

  stop = 0;
  const horsJeu = ctx.arcAvale(ev(byId.feed, 'pen'));
  console.log('76f. la mine posee sur la conversation est avalee :',
    'avale=' + horsJeu + ', stopPropagation x' + stop,
    horsJeu === true && stop === 1 ? 'OK' : 'KO');

  stop = 0;
  const dedans = ctx.arcAvale(ev(byId.arcHead, 'pen'));
  console.log('76g. ... mais pas celle posee DANS la console :',
    'avale=' + dedans + ', stopPropagation x' + stop,
    dedans === false && stop === 0 ? 'OK' : 'KO');

  stop = 0;
  const doigt = ctx.arcAvale(ev(byId.feed, 'touch'));
  console.log('76h. le doigt passe toujours — c est la sortie de secours :',
    'avale=' + doigt, doigt === false && stop === 0 ? 'OK' : 'KO');

  // REPLIEE, la console rend le crayon : le jeu est en pause, l'app redevient l'app
  ctx.arcReplie(true);
  console.log('76i. repliee, elle rend le crayon a l app :', 'garde=' + garde(),
    garde() === false ? 'OK' : 'KO');
  ctx.arcReplie(false);
  console.log('76j. ... et le reprend au depli :', 'garde=' + garde(),
    garde() === true ? 'OK' : 'KO');
  /* LE CLAVIER NE DOIT PAS CHANGER DE MAIN non plus. C'est le seul effet qui survivait
   * a la garde : deux ecouteurs de capture vivent sur le document, et `stopPropagation`
   * n'arrete pas son voisin. Une mine posee a cote de la fenetre reprenait donc le
   * clavier au jeu. */
  ctx.arcMontre(true);
  ctx.arcClavier(true);
  const posee = (cible, type) => {
    for (const fn of (docListeners.pointerdown || [])) {
      fn({ target: cible, pointerType: type, cancelable: true,
        stopPropagation() {}, stopImmediatePropagation() {}, preventDefault() {} });
    }
  };
  posee(byId.feed, 'pen');
  console.log('76l. la mine posee a cote ne vole pas le clavier au jeu :',
    'clavier=' + byId.arcade._cls.has('clav'), byId.arcade._cls.has('clav') ? 'OK' : 'KO');
  // le DOIGT, lui, le rend : c'est la sortie de secours, et elle doit marcher
  posee(byId.feed, 'touch');
  console.log('76m. ... le doigt pose a cote le rend :',
    'clavier=' + byId.arcade._cls.has('clav'), !byId.arcade._cls.has('clav') ? 'OK' : 'KO');

  ctx.arcMontre(false);
  console.log('76k. fermee, plus rien ne reste branche :', 'garde=' + garde(),
    garde() === false ? 'OK' : 'KO');
}, 8800);

/* ====================================================================== 77 ===
 * RUN SUR UN `.html` : LA PAGE VA DANS LA CONSOLE.
 *
 * Ce qui se verifie ici est le DECALAGE, et lui seul : quand on lance, la console est
 * le plus souvent FERMEE — `arcMontre(true)` ne fait que poser la `src`, et la page du
 * cadre n'existe pas encore. L'intention doit donc attendre son `onload` (`ARC_PAGE`),
 * puis ne valoir QU'UNE FOIS : la console nait plusieurs fois dans une session, et une
 * intention qui resterait posee rouvrirait l'apercu a chaque reouverture.
 * ========================================================================== */
setTimeout(() => {
  ctx.arcMontre(false);
  // La fermeture attend que la console ait range sa sauvegarde (1,5 s au pire) : sans
  // ce coup de balai, le cadre compte encore comme CHARGE et le decalage qu'on teste
  // ici n'aurait pas lieu.
  ctx.arcVideCadre();
  ctx.arcOuvrePage();
  console.log('77a. console fermee : l intention attend le chargement du cadre :',
    'ARC_PAGE=' + ctx.ARC_PAGE, ctx.ARC_PAGE === true ? 'OK' : 'KO');
  ctx.arcDisEtat();                      // c'est ce que fait l'`onload` du cadre
  console.log('77b. ... et le chargement la consomme :',
    'ARC_PAGE=' + ctx.ARC_PAGE, ctx.ARC_PAGE === false ? 'OK' : 'KO');
  ctx.arcDisEtat();
  console.log('77c. ... une seule fois : la console rouverte ne rouvre pas l apercu :',
    'ARC_PAGE=' + ctx.ARC_PAGE, ctx.ARC_PAGE === false ? 'OK' : 'KO');
  // DEJA CHARGEE : rien a attendre, on parle au cadre tout de suite
  ctx.arcOuvrePage();
  console.log('77d. console deja chargee : rien ne reste en attente :',
    'ARC_PAGE=' + ctx.ARC_PAGE, ctx.ARC_PAGE === false ? 'OK' : 'KO');
  // REPLIEE, on deplie : on vient de demander a VOIR quelque chose
  ctx.arcReplie(true);
  ctx.arcOuvrePage();
  console.log('77e. repliee, lancer la deplie :',
    byId.arcade._cls.has('min') ? 'toujours repliee' : 'depliee',
    !byId.arcade._cls.has('min') ? 'OK' : 'KO');
  console.log('77f. ... et la console est bien a l ecran :',
    'cachee=' + byId.arcade.hidden, byId.arcade.hidden === false ? 'OK' : 'KO');
}, 9000);

/* ====================================================================== 78 ===
 * QUI EST DEVANT — ET IL N Y A PLUS DE QUESTION (4 novembre 2026).
 *
 * Il y avait deux etats : taper une app faisait passer la console derriere (z 15), la
 * retaper la ramenait (z 30). Antoine le retire — « si l arcade est activee elle doit
 * etre toujours par-dessus l app active meme si je clique sur l app ». Ce qui se
 * verifie ici, c est donc l absence de l ancien geste : `appDevant` ne range plus
 * rien, les portes des univers non plus, et la console garde son plan tant qu elle est
 * montree. Pour la ranger on la CACHE, et c est la roulette qui le fait.
 *
 * Le seul cran qui subsiste est `arcadeSous` : la roulette vit dans un iframe (z 20),
 * la console doit passer sous lui LE TEMPS DU GESTE, sinon elle cache le demi-cercle
 * qu on vise. C est un repli d une seconde, pas un etat — et refermee, elle rend bien
 * le plan de devant.
 *
 * `arcZ()` est une fonction PURE declaree au premier niveau, et c est pour ca : le
 * `let` (`ARC_ROULETTE`) n existe pas sur le contexte du harnais.
 * ========================================================================== */
setTimeout(() => {
  ctx.arcMontre(true);
  console.log('78a. la console montree est devant l app :', 'z=' + (ctx.arcZ() || '30 (CSS)'),
    ctx.arcZ() === '' ? 'OK' : 'KO');
  ctx.appDevant();
  console.log('78b. taper une app ne la range PLUS derriere :',
    'z=' + (ctx.arcZ() || '30 (CSS)') + ' pose=' + (byId.arcade.style.zIndex || '(vide)'),
    (ctx.arcZ() === '' && !byId.arcade.style.zIndex) ? 'OK' : 'KO');
  console.log('78c. ... et elle reste OUVERTE, le jeu tourne toujours :',
    'cachee=' + byId.arcade.hidden, byId.arcade.hidden === false ? 'OK' : 'KO');
  ctx.arcadeSous();
  console.log('78d. la roulette seule la descend, le temps du geste :', 'z=' + ctx.arcZ(),
    ctx.arcZ() === '10' ? 'OK' : 'KO');
  ctx.arcadeDessus();
  console.log('78e. ... refermee, elle rend le plan de devant :',
    'z=' + (ctx.arcZ() || '30 (CSS)'), ctx.arcZ() === '' ? 'OK' : 'KO');
  // ON LA RANGE EN LA CACHANT — le geste qui remplace l ancien « passer derriere »
  ctx.arcMontre(false);
  console.log('78f. « cacher » la retire pour de bon :', 'cachee=' + byId.arcade.hidden,
    byId.arcade.hidden === true ? 'OK' : 'KO');
  ctx.arcMontre(true);
  console.log('78g. ... et « montrer » la rend, devant :',
    'cachee=' + byId.arcade.hidden + ' z=' + (ctx.arcZ() || '30 (CSS)'),
    (byId.arcade.hidden === false && ctx.arcZ() === '') ? 'OK' : 'KO');
  // LES PORTES DES UNIVERS NE DECIDENT PLUS DE LA PILE. La primitive ne prouve rien
  // toute seule : c est leur branchement qu on verifie, et il doit etre coupe.
  ctx.showNotes(true);
  console.log('78h. ouvrir le carnet ne la range plus :', 'z=' + (ctx.arcZ() || '30 (CSS)'),
    ctx.arcZ() === '' ? 'OK' : 'KO');
  ctx.showNotes(false);
  ctx.showAgenda(true);
  console.log('78i. l agenda non plus :', 'z=' + (ctx.arcZ() || '30 (CSS)'),
    ctx.arcZ() === '' ? 'OK' : 'KO');
  console.log('78j. ... et il couvre toujours l app agents :',
    'univ=' + byId.v2._cls.has('univ'), byId.v2._cls.has('univ') ? 'OK' : 'KO');
  ctx.showAgenda(false);
  console.log('78k. ... referme, l app agents reparait :',
    'univ=' + byId.v2._cls.has('univ'), !byId.v2._cls.has('univ') ? 'OK' : 'KO');
}, 9200);

/* ====================================================================== 79 ===
 * UNE FENETRE NE SORT PLUS DE L ECRAN — par aucun bord (18 octobre 2026). Elle avait
 * le droit de deborder sur les cotes, on n'en gardait que 48 px attrapables ; Antoine
 * le retire. L'ordre compte et c'est tout ce qui se verifie ici : la TAILLE d'abord,
 * la POSITION ensuite — borner `y` avant de connaitre `h` laisse une fenetre haute
 * sortir par le bas, et c'est exactement ce que faisait l'ancien `fenY`.
 * ========================================================================== */
setTimeout(() => {
  const W = 1000, H = 800, plafond = ctx.fenHaut();
  const b1 = ctx.fenBornes({ x: -500, y: 300, w: 400, h: 300 }, W, H);
  console.log('79a. poussee a gauche, elle s arrete au bord :', 'x=' + b1.x,
    b1.x === 0 ? 'OK' : 'KO');
  const b2 = ctx.fenBornes({ x: 5000, y: 300, w: 400, h: 300 }, W, H);
  console.log('79b. poussee a droite, elle rentre entiere :', 'x=' + b2.x + ' +w=' + (b2.x + b2.w),
    b2.x + b2.w === W ? 'OK' : 'KO');
  const b3 = ctx.fenBornes({ x: 10, y: 5000, w: 400, h: 300 }, W, H);
  console.log('79c. poussee en bas, son BAS s arrete au bord, pas sa barre de titre :',
    'y=' + b3.y + ' +h=' + (b3.y + b3.h), b3.y + b3.h === H ? 'OK' : 'KO');
  const b4 = ctx.fenBornes({ x: 10, y: -500, w: 400, h: 300 }, W, H);
  console.log('79d. ... et le plafond reste l encoche :', 'y=' + b4.y + ' plafond=' + plafond,
    b4.y === plafond ? 'OK' : 'KO');
  const b5 = ctx.fenBornes({ x: 10, y: 10, w: 9000, h: 9000 }, W, H);
  console.log('79e. plus grande que l ecran, elle y rentre quand meme :',
    'w=' + b5.w + ' h=' + b5.h + ' bas=' + (b5.y + b5.h),
    b5.w <= W && b5.y + b5.h <= H ? 'OK' : 'KO');

  /* ARRIVER SUR UNE APP LA REPOSE (22 octobre 2026). `fenetrePose` BORNE a l'ecran du
     moment sans toucher a la place rangee : une seule pose faite sur un ecran etroit —
     la largeur intermediaire qu'iOS annonce en tournant la tablette — laissait donc la
     fenetre collee a gauche pour le reste de la session, et le premier pixel de
     glissement la rendait d'un coup. C'est le symptome rapporte par Antoine, et il ne
     pouvait pas se corriger seul : aucune porte d'univers ne reposait sa fenetre. */
  const large = ctx.window.innerWidth, haut = ctx.window.innerHeight;
  const vu = (id) => {
    const n = ctx.document.querySelector('#' + id);
    return n && n.style ? String(n.style.width || '') : '';
  };
  ctx.window.innerWidth = 600; ctx.window.innerHeight = 900;
  ctx.showNotes(true);
  const etroit = vu('notes');
  console.log('79f. arrive sur une app, sa fenetre est posee a l ecran du moment :',
    'w=' + etroit, etroit === '588px' ? 'OK' : 'KO');
  ctx.showNotes(false);
  ctx.window.innerWidth = 1280;
  ctx.showNotes(true);
  const rendu = vu('notes');
  console.log('79g. ... et l ecran a change pendant qu elle dormait : elle le reprend :',
    'w=' + rendu, rendu === '1254px' ? 'OK' : 'KO');
  ctx.showNotes(false);
  ctx.window.innerWidth = large; ctx.window.innerHeight = haut;
}, 9400);

/* ====================================================================== 80 ===
 * LE CLAVIER DE L APP. Ce qui se verifie ici est la REGLE, pas le dessin : ce qu'une
 * touche fait du texte (`clavApplique`, pure, donc lisible sans navigateur), et le
 * fait que la zone depliee pose son rembourrage sur `#v2` — sans quoi elle recouvrirait
 * le champ qu'on est en train de remplir, ce qui est precisement le defaut du clavier
 * d'iOS qu'elle remplace.
 * ========================================================================== */
setTimeout(() => {
  const c1 = ctx.clavApplique('bonjou', 6, 6, 'r');
  console.log('80a. une lettre s insere au curseur :', JSON.stringify(c1),
    c1.val === 'bonjour' && c1.caret === 7 ? 'OK' : 'KO');
  const c2 = ctx.clavApplique('bonjour', 3, 3, 'X');
  console.log('80b. ... au curseur, pas a la fin :', JSON.stringify(c2),
    c2.val === 'bonXjour' && c2.caret === 4 ? 'OK' : 'KO');
  const c3 = ctx.clavApplique('bonjour', 7, 7, 'eff');
  console.log('80c. effacer retire le caractere d avant :', JSON.stringify(c3),
    c3.val === 'bonjou' && c3.caret === 6 ? 'OK' : 'KO');
  const c4 = ctx.clavApplique('bonjour', 0, 3, 'eff');
  console.log('80d. ... mais la SELECTION quand il y en a une :', JSON.stringify(c4),
    c4.val === 'jour' && c4.caret === 0 ? 'OK' : 'KO');
  const c5 = ctx.clavApplique('', 0, 0, 'eff');
  console.log('80e. ... et rien du tout sur un champ vide :', JSON.stringify(c5),
    c5.val === '' && c5.caret === 0 ? 'OK' : 'KO');
  const c6 = ctx.clavApplique('un', 2, 2, 'esp');
  console.log('80f. la barre d espace ecrit UNE ESPACE, pas son nom :', JSON.stringify(c6),
    c6.val === 'un ' ? 'OK' : 'KO');
  const c7 = ctx.clavApplique('bonjour', 99, 99, '!');
  console.log('80g. un curseur hors du texte ne casse rien :', JSON.stringify(c7),
    c7.val === 'bonjour!' ? 'OK' : 'KO');
  // LA ZONE POUSSE LE CONTENU, elle ne le recouvre pas : c'est tout l'ecart avec celui
  // du systeme, et ca se lit sur le rembourrage de `#v2`.
  ctx.clavMontre(true);
  console.log('80h. depliee, elle est marquee sur la fenetre :',
    'clav=' + byId.v2._cls.has('clav'), byId.v2._cls.has('clav') ? 'OK' : 'KO');
  console.log('80i. ... et sa hauteur est posee par le script, pas par le CSS :',
    'var=' + JSON.stringify(byId.v2.style['--clavH']),
    /px$/.test(String(byId.v2.style['--clavH'] || '')) ? 'OK' : 'KO');
  console.log('80j. ... bornee des deux cotes, une fenetre basse n est pas mangee :',
    'courte=' + ctx.clavHauteur(200) + ' haute=' + ctx.clavHauteur(2000),
    ctx.clavHauteur(200) >= 132 && ctx.clavHauteur(2000) <= 248 ? 'OK' : 'KO');
  ctx.clavMontre(false);
  console.log('80k. repliee, la fenetre reprend toute sa place :',
    'clav=' + byId.v2._cls.has('clav'), !byId.v2._cls.has('clav') ? 'OK' : 'KO');

  /* UN VRAI CLAVIER A LA MAIN. Notre zone n'emet aucun `keydown` et celui du systeme ne
   * monte plus (`inputmode="none"`) : une touche qui arrive au champ vient donc
   * forcement d'un clavier Bluetooth. Elle replie nos touches — un tiers de la fenetre
   * pris pour rien — et les empeche de revenir, le temps de la session. */
  const doigtDansLeChamp = () => {
    for (const fn of ((byId.txt._on || {}).pointerdown || [])) fn({});
  };
  ctx.clavMontre(false);
  byId.txt.disabled = false;
  // Le bouton des commandes de l'app : la porte visible de la zone, et la seule facon
  // de revenir en arriere une fois qu'un vrai clavier a parle. Les controles qui
  // precedent ont tape dans le champ, donc on en est deja la.
  byId.btnClav.onclick();
  console.log('80l. le bouton des commandes deplie la zone :',
    'clav=' + byId.v2._cls.has('clav'), byId.v2._cls.has('clav') ? 'OK' : 'KO');
  ctx.clavVraiClavier({ key: 'Shift' });
  console.log('80m. un modificateur seul n est pas une frappe :',
    'clav=' + byId.v2._cls.has('clav'), byId.v2._cls.has('clav') ? 'OK' : 'KO');
  ctx.clavVraiClavier({ key: 'a' });
  console.log('80n. ... une vraie touche, si : la zone se range :',
    'clav=' + byId.v2._cls.has('clav'), !byId.v2._cls.has('clav') ? 'OK' : 'KO');
  doigtDansLeChamp();
  console.log('80o. ... et le doigt dans le champ ne la ramene plus :',
    'clav=' + byId.v2._cls.has('clav'), !byId.v2._cls.has('clav') ? 'OK' : 'KO');
  byId.btnClav.onclick();
  console.log('80p. ... seul le bouton la ramene — le Bluetooth a pu etre debranche :',
    'clav=' + byId.v2._cls.has('clav'), byId.v2._cls.has('clav') ? 'OK' : 'KO');
  ctx.clavMontre(false);
}, 9600);

/* ====================================================================== 81 ===
 * TENIR UNE TOUCHE LA REPETE — et surtout celle qui efface : vider une consigne de
 * deux lignes demandait quarante appuis. Deux regles se verifient ici, et ce sont les
 * deux seules qui comptent.
 *
 * QUI a le droit de se repeter : celles qui ECRIVENT, aucune de celles qui DECIDENT.
 * `go` tenu une seconde enverrait vingt fois la meme consigne a l'agent — vingt tours
 * factures —, `sym` et `maj` feraient clignoter la disposition sous le doigt.
 *
 * ET CE QU'EFFACER DEVIENT quand on insiste : apres 1,6 s on passe au MOT entier.
 * A dix-huit caracteres par seconde, vider deux cents signes prend onze secondes — on
 * relache et on recommence avant la fin. Par mots, deux.
 * ========================================================================== */
setTimeout(() => {
  const rep = (k) => ctx.clavRepetable(k);
  console.log('81a. les touches qui ECRIVENT se repetent :',
    'a=' + rep('a') + ' eff=' + rep('eff') + ' esp=' + rep('esp'),
    rep('a') && rep('eff') && rep('esp') ? 'OK' : 'KO');
  console.log('81b. ... celles qui DECIDENT, jamais — « go » tenu enverrait vingt fois :',
    'go=' + rep('go') + ' maj=' + rep('maj') + ' sym=' + rep('sym') + ' pli=' + rep('pli')
      + ' sys=' + rep('sys'),
    !rep('go') && !rep('maj') && !rep('sym') && !rep('pli') && !rep('sys') ? 'OK' : 'KO');

  const m1 = ctx.clavApplique('bonjour le monde', 16, 16, 'effmot');
  console.log('81c. effacer par mots emporte le mot entier :', JSON.stringify(m1),
    m1.val === 'bonjour le ' && m1.caret === 11 ? 'OK' : 'KO');
  const m2 = ctx.clavApplique(m1.val, m1.caret, m1.caret, 'effmot');
  console.log('81d. ... et l espace qui le precede AVEC, pas au coup d apres :',
    JSON.stringify(m2), m2.val === 'bonjour ' && m2.caret === 8 ? 'OK' : 'KO');
  const m3 = ctx.clavApplique('', 0, 0, 'effmot');
  console.log('81e. ... rien a effacer, rien ne bouge :', JSON.stringify(m3),
    m3.val === '' && m3.caret === 0 ? 'OK' : 'KO');
  const m4 = ctx.clavApplique('abcdef', 2, 5, 'effmot');
  console.log('81f. ... et une SELECTION l emporte sur le mot :', JSON.stringify(m4),
    m4.val === 'abf' && m4.caret === 2 ? 'OK' : 'KO');

  byId.txt.disabled = false;
  byId.txt.value = '';
  ctx.clavTient('a');
  console.log('81g. tenir une touche ecrit tout de suite, et arme la boucle :',
    'val=' + JSON.stringify(byId.txt.value) + ' boucle=' + ctx.clavEnBoucle(),
    byId.txt.value === 'a' && ctx.clavEnBoucle() === true ? 'OK' : 'KO');
  ctx.clavLache();
  console.log('81h. ... relacher l arrete :', 'boucle=' + ctx.clavEnBoucle(),
    ctx.clavEnBoucle() === false ? 'OK' : 'KO');
  ctx.clavTient('maj');
  console.log('81i. ... et une touche d etat n arme rien du tout :',
    'boucle=' + ctx.clavEnBoucle(), ctx.clavEnBoucle() === false ? 'OK' : 'KO');
  ctx.clavTient('z');
  ctx.clavMontre(false);
  console.log('81j. replier la zone coupe la boucle en vol :',
    'boucle=' + ctx.clavEnBoucle(), ctx.clavEnBoucle() === false ? 'OK' : 'KO');
  ctx.clavLache();
}, 9800);

/* ====================== LES GRAPHES DU FLUX NE SE CHARGENT QU'A LEUR NIVEAU =====
 * Trois regles, et chacune a coute des carres noirs sur l'iPad : une image qu'on n'a
 * pas atteinte n'est pas telechargee, celle qu'on a laissee loin derriere rend ses
 * pixels, et c'est la VERSION DU FLUX qui est demandee — pas le plein format, qui pese
 * dix megaoctets decodes pour quatre cents pixels a l'ecran.
 */
setTimeout(() => {
  listeners.agents({ data: JSON.stringify([
    { id: 'g1', name: 'Snorlax', status: 'idle', queued: 0, turns: 1, costUsd: 0,
      model: 'opus', cwd: '/p/alpha' },
  ])});
  ctx.select('g1');
  listeners.event({ data: JSON.stringify({ agent: 'g1', agentName: 'Snorlax', seq: 400,
    ts: '2026-10-20T10:00:00Z', kind: 'image', name: 'commits-par-jour.png' })});

  const flux = ctx.feedOf('g1');
  const bloque = flux.children[flux.children.length - 1];
  // `createElement('a')` garde la casse donnee ici, le vrai DOM repond en majuscules
  const tag = (c) => String(c.tagName || '').toLowerCase();
  const lien = bloque.children.find((c) => tag(c) === 'a');
  const img = lien && lien.children.find((c) => tag(c) === 'img');
  console.log('82a. un graphe arrive ENDORMI : son adresse en reserve, aucune source :',
    'data-src=' + String(img && img.dataset.src).slice(-24) + ' src=' + JSON.stringify(img && img.getAttribute('src')),
    img && /flux=1$/.test(img.dataset.src) && !img.getAttribute('src') ? 'OK' : 'KO');
  console.log('82b. ... et le tap ouvre le PLEIN format, pas la vignette :',
    !/flux=1/.test(String(lien && lien.href)) ? 'OK' : 'KO');

  // les deux observateurs, dans l'ordre ou la page les cree : charger, puis rendre
  const oCharge = FakeIO.tous.find((o) => o.opt.rootMargin === '300px' && o.vus.includes(img));
  const oRend = FakeIO.tous.find((o) => o.opt.rootMargin === '1800px' && o.vus.includes(img));
  oCharge.joue(img, true);
  console.log('82c. ... on arrive a son niveau, elle se charge :',
    String(img.getAttribute('src')).slice(-6),
    /flux=1/.test(String(img.getAttribute('src'))) ? 'OK' : 'KO');

  // sa boite n'est pas encore connue : retirer la source ferait sauter la lecture
  oRend.joue(img, false);
  console.log('82d. ... sa boite inconnue, on ne retire rien :',
    img.getAttribute('src') ? 'OK' : 'KO');

  img.naturalWidth = 2100; img.naturalHeight = 1280;
  img.onload();
  console.log('82e. ... chargee, elle garde sa proportion :', img.style.aspectRatio,
    img.style.aspectRatio === '2100 / 1280' ? 'OK' : 'KO');

  oRend.joue(img, false);
  console.log('82f. ... et loin derriere, elle rend ses pixels :',
    JSON.stringify(img.getAttribute('src')),
    !img.getAttribute('src') && /flux=1$/.test(img.dataset.src) ? 'OK' : 'KO');

  oCharge.joue(img, true);
  console.log('82g. ... on y revient, elle repart de sa reserve :',
    /flux=1/.test(String(img.getAttribute('src'))) ? 'OK' : 'KO');

  /* L'INSTANTANE NE VIDE QUE LES CONVERSATIONS QU'IL RAPPORTE. Il ne porte plus que les
   * vivantes : tout vider effacerait celles qu'on est alle chercher a la carte, et il
   * faudrait les redemander a chaque retour dans l'app. */
  const avant = ctx.feedOf('g1').children.length;
  listeners.snapshot({ data: JSON.stringify([
    { agent: 'g2', agentName: 'Munchlax', seq: 1, ts: '2026-10-20T10:05:00Z',
      kind: 'text', text: 'une autre conversation' },
  ])});
  console.log('82h. l instantane ne vide que ce qu il rapporte :',
    'g1=' + ctx.feedOf('g1').children.length + ' (avant ' + avant + ')',
    ctx.feedOf('g1').children.length === avant ? 'OK' : 'KO');
  console.log('82i. ... et ce qu il rapporte, il le repose :',
    ctx.feedOf('g2').children.length === 1 ? 'OK' : 'KO');
}, 9850);

/* ====================================================================== 83 ===
 * UNE POSE FAITE PENDANT UNE TRANSITION NE DURE PAS (16 novembre 2026).
 *
 * Antoine : « quand je quitte et reviens sur cette app, la fenetre active se reduit
 * souvent a la moitie gauche de l'ecran, et des que je la resize un peu elle reprend
 * sa taille entiere ». `fenetrePose` borne a l'ecran du MOMENT sans toucher a la
 * memoire : poser sur la largeur de transition qu'iOS annonce au retour d'arriere-plan
 * laissait la fenetre rabotee pour le reste de la session, puisque plus rien ne
 * reposait avant le prochain `resize`. On ne devine pas quelle mesure ment — on revient
 * voir, et on repose si l'ecran a bouge depuis. Ce qui se verifie ici est justement ce
 * que l'ancien code ne faisait pas : la fenetre se rend SANS qu'aucun `resize` n'ait
 * ete envoye.
 * ========================================================================== */
setTimeout(() => {
  const vu = (id) => {
    const n = ctx.document.querySelector('#' + id);
    return n && n.style ? String(n.style.width || '') : '';
  };
  const large = ctx.window.innerWidth, haut = ctx.window.innerHeight;
  /* Le rattrapage se tait tant que les places rangees n'ont pas ete relues (`FEN_PRET`,
     pose par `rendFenetre`) : sans ca il reposerait des tailles de depart. La page le
     fait sur `load`, que le harnais n'envoie pas — on le fait donc ici. */
  ctx.rendFenetre('notes');
  ctx.window.innerWidth = 640; ctx.window.innerHeight = 900;
  ctx.showNotes(true);            // on arrive pendant la transition
  const transitoire = vu('notes');
  ctx.window.innerWidth = 1280;   // l'ecran dit enfin vrai, et SANS evenement `resize`
  console.log('83a. posee sur l ecran de transition, elle est rabotee :',
    'w=' + transitoire, transitoire === '628px' ? 'OK' : 'KO');
  setTimeout(() => {
    const rendue = vu('notes');
    console.log('83b. ... on revient voir, et elle reprend sa taille entiere :',
      'w=' + rendue, rendue === '1254px' ? 'OK' : 'KO');
    ctx.showNotes(false);
    ctx.window.innerWidth = large; ctx.window.innerHeight = haut;
  }, 420);
}, 10100);

/* ====================================================================== 84 ===
 * L'UNIVERS GAMING — LE LANCEUR (26 novembre 2026).
 *
 * Une fenetre de plus, et c'est tout ce qu'elle doit etre : meme place que les autres
 * (98 % de l'ecran, ce que rend `fenDefaut`), meme regle du seul univers a l'ecran.
 * Ce qui lui est propre tient en une ligne de logique, et c'est elle qu'on mesure
 * ici : UNE MANETTE QUI SE REVEILLE AMENE DESSUS, sauf si la console a le clavier —
 * dans cet etat un jeu tourne dedans, et c'est a lui qu'on vient d'appuyer.
 *
 * Le verrou n'est PAS « la console est-elle ouverte » : elle l'est le plus souvent
 * (son etat est memorise), donc ce verrou-la aurait eteint la bascule pour de bon.
 * ========================================================================== */
setTimeout(() => {
  const n = (id) => ctx.document.querySelector('#' + id);
  const cache = (id) => { const e = n(id); return !e || e.hidden !== false; };

  ctx.rendFenetre('jeux');            // ses places relues, comme la page le fait au load
  ctx.showNotes(true);                // une app est a l'ecran avant qu'on arrive
  ctx.ouvrirJeux();
  console.log('84a. le lanceur s ouvre, et son cadre recoit sa page :',
    'ouvert=' + ctx.JEUX_ON + ' src=' + String((n('jeuxFrame') || {}).src || ''),
    ctx.JEUX_ON === true && /jeux\.html/.test(String((n('jeuxFrame') || {}).src || '')) ? 'OK' : 'KO');
  console.log('84b. ... et il range l app qui y etait : un seul univers a l ecran :',
    'carnet=' + (cache('notes') ? 'ferme' : 'affiche'), cache('notes') ? 'OK' : 'KO');
  // VRAIMENT PLEIN ECRAN : il n'a plus de place de fenetre du tout (pas d'entree dans
  // `FENETRES`, donc `fenetrePose` sort des la premiere ligne), et la bande noire du
  // haut s'efface tant qu'il est la — sinon « plein ecran » s'arrete sous l'encoche.
  console.log('84c. plein ecran : aucune place de fenetre a poser :',
    'FENETRES.jeux=' + (ctx.FENETRES && ctx.FENETRES.jeux),
    'w=' + String((n('jeux') || { style: {} }).style.width || '(aucune)'),
    (!ctx.FENETRES || ctx.FENETRES.jeux === undefined) ? 'OK' : 'KO');
  console.log('84c2. ... et la bande noire du haut s efface :',
    ctx.document.body._cls.has('jeuxplein') ? 'OK' : 'KO');

  // LA MANETTE. On y est deja : elle ne doit rien faire — sinon chaque appui de bouton
  // rejouerait l'ouverture, et le lanceur se rechargerait sous les doigts.
  console.log('84d. on y est deja : la manette ne rejoue rien :',
    ctx.jeuxManette() === false ? 'OK' : 'KO');
  ctx.showJeux(false);
  console.log('84e. ailleurs, le premier appui sur la manette amene ici :',
    'rendu=' + ctx.jeuxManette() + ' ouvert=' + ctx.JEUX_ON,
    ctx.JEUX_ON === true ? 'OK' : 'KO');

  // LA CONSOLE QUI A LE CLAVIER GARDE LA MANETTE.
  ctx.showJeux(false);
  let garde = null;
  try { ctx.arcMontre(true); ctx.arcClavier(true); garde = ctx.jeuxManette(); } catch (e) { garde = 'EX ' + e.message; }
  console.log('84f. la console qui a le clavier garde la manette :',
    'rendu=' + garde + ' ouvert=' + ctx.JEUX_ON,
    garde === false && ctx.JEUX_ON === false ? 'OK' : 'KO');
  let rendu = null;
  try { ctx.arcClavier(false); rendu = ctx.jeuxManette(); } catch (e) { rendu = 'EX ' + e.message; }
  console.log('84g. ... le clavier rendu a l app, elle ramene au lanceur :',
    'rendu=' + rendu + ' ouvert=' + ctx.JEUX_ON,
    rendu === true && ctx.JEUX_ON === true ? 'OK' : 'KO');

  // LES JEUX D'ICI NE PASSENT PLUS PAR LA CONSOLE : Gaming les encadre lui-meme, en
  // plein ecran dans sa page. Le message n'existe plus, et il ne doit rien declencher.
  try { ctx.arcMontre(false); } catch (e) {}
  console.log('84h. une cartouche n est plus une affaire de console :',
    ctx.jeuxMessage({ pd: 'jeux-cartouche', id: 'poly' }) === false ? 'OK' : 'KO');
  console.log('84j. un message qui n est pas pour lui ne le concerne pas :',
    ctx.jeuxMessage({ pd: 'autre-chose' }) === false ? 'OK' : 'KO');

  /* LA CROIX DEFAIT L'ENTREE. On ouvrait Gaming depuis le carnet et l'on retombait sur
     les agents : `showJeux(false)` seul ne rend que ce qui reste. La sortie doit
     ramener a l'univers RECOUVERT, et c'est l'entree qui le note. */
  ctx.showJeux(false);
  ctx.showNotes(true);                       // on est dans le carnet
  ctx.ouvrirJeux();
  console.log('84k. il retient l univers qu il recouvre :',
    'depuis=' + ctx.JEUX_DEPUIS, ctx.JEUX_DEPUIS === 'notes' ? 'OK' : 'KO');
  ctx.jeuxMessage({ pd: 'jeux-ferme' });     // la croix, ou B a la manette
  console.log('84l. ... et sa croix y ramene, au lieu de rendre les agents :',
    'jeux=' + (cache('jeux') ? 'ferme' : 'ouvert')
    + ' carnet=' + (cache('notes') ? 'ferme' : 'affiche'),
    cache('jeux') && !cache('notes') ? 'OK' : 'KO');
  console.log('84m. ... et la bande noire du haut revient :',
    !ctx.document.body._cls.has('jeuxplein') ? 'OK' : 'KO');
  ctx.showNotes(false);
  ctx.showJeux(false);
}, 10400);

/* ====================================================================== 85 ===
 * LE DEFILEMENT DE LA LISTE DES AGENTS SURVIT AU RECHARGEMENT (26 novembre 2026).
 *
 * Antoine : « si je scrolle dans la liste des agents a gauche puis que je reload, ca me
 * ramene en haut ». Il tenait d'un rendu a l'autre depuis le 25 octobre, pas d'une PAGE
 * a l'autre — et sur cette app on recharge souvent, c'est ce qui prend le code neuf.
 *
 * Ce qui se verifie ici est la seule partie qui ne va pas de soi : la position relue
 * est reposee au PREMIER RENDU QUI PEUT LA PRENDRE, et pas une fois pour toutes au
 * chargement — a cet instant la liste est vide, et le navigateur borne `scrollTop` a la
 * hauteur du moment.
 * ========================================================================== */
setTimeout(() => {
  const box = ctx.document.querySelector('#others');
  box.scrollTop = 0;
  ctx.OTHERS_REPRISE = 420;          // ce que la session precedente avait laisse
  ctx.renderOthers();
  console.log('85a. la position de la session precedente est reposee au rendu :',
    'scrollTop=' + box.scrollTop, box.scrollTop === 420 ? 'OK' : 'KO');
  console.log('85b. ... et la consigne est consommee, pas rejouee a chaque rendu :',
    'reprise=' + ctx.OTHERS_REPRISE, ctx.OTHERS_REPRISE === 0 ? 'OK' : 'KO');

  box.scrollTop = 128;               // l'utilisateur defile
  ctx.renderOthers();                // un agent travaille : la liste se redessine
  console.log('85c. un rendu ordinaire garde ce que l utilisateur a defile :',
    'scrollTop=' + box.scrollTop, box.scrollTop === 128 ? 'OK' : 'KO');

  ctx.othersNote(300);
  console.log('85d. et la position part dans la memoire du navigateur :',
    'pd_others_scroll=' + ctx.localStorage.getItem('pd_others_scroll'),
    ctx.localStorage.getItem('pd_others_scroll') === '300' ? 'OK' : 'KO');
  ctx.othersNote(-5);
  console.log('85e. ... jamais negative, et toujours entiere :',
    ctx.localStorage.getItem('pd_others_scroll') === '0' ? 'OK' : 'KO');
}, 10700);

/* ====================================================================== 86 ===
 * MOINS + PLUS RAMENENT AU LANCEUR (27 novembre 2026).
 *
 * Antoine : « quand je pars de l'app gaming avec + et -, je n'arrive plus a y
 * retourner en utilisant les boutons de la manette ». `gamepadconnected` ne part
 * qu'UNE FOIS, a la premiere pression apres le branchement : sorti du lanceur, la
 * manette est toujours branchee, donc plus aucun evenement et plus aucune porte.
 * L'API des manettes se LIT, elle ne previent de rien — on guette.
 *
 * Ce qui se verifie ici : le FRONT (une combinaison tenue n'ouvre pas dix fois), et le
 * verrou pose en sortant — sans lui, le lanceur se refermait et se rouvrait dans la
 * meme pression, le cadre lisant la combinaison a son premier `rAF` et la veille a son
 * tic suivant.
 * ========================================================================== */
setTimeout(() => {
  const pad = (...presses) => [{ buttons: Array.from({ length: 17 },
    (_, i) => ({ pressed: presses.includes(i) })), axes: [0, 0] }];

  console.log('86a. moins seul ne ferme ni n ouvre rien :',
    ctx.padSortiePressee(pad(8)) === false ? 'OK' : 'KO');
  console.log('86b. ... plus seul non plus :',
    ctx.padSortiePressee(pad(9)) === false ? 'OK' : 'KO');
  console.log('86c. ... les deux ensemble, oui :',
    ctx.padSortiePressee(pad(8, 9)) === true ? 'OK' : 'KO');
  console.log('86d. une manette absente ne presse rien :',
    ctx.padSortiePressee([]) === false ? 'OK' : 'KO');

  /* LA MANETTE PILOTE L'APP. On ne reecrit aucune logique : la croix fabrique un
   * `keydown` et le laisse suivre le chemin du clavier — tout ce qui marche a la main
   * marche alors a la manette, y compris ce qui sera ajoute demain. C'est `padTouches`
   * qui decide, et elle est pure : c'est elle qu'on verifie ici. */
  const stick = (x, y) => [{ buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    axes: [0, 0, x, y] }];
  console.log('86e. la croix donne les fleches du clavier :',
    ctx.padTouches(pad(15), {}).touches.join() === 'ArrowRight'
      && ctx.padTouches(pad(12), {}).touches.join() === 'ArrowUp' ? 'OK' : 'KO');
  console.log('86f. ... A valide, B annule :',
    ctx.padTouches(pad(0), {}).touches.join() === 'Enter'
      && ctx.padTouches(pad(1), {}).touches.join() === 'Escape' ? 'OK' : 'KO');
  /* UN BOUTON MAINTENU NE VAUT QU'UNE PRESSION : sans ce front, un pouce pose une
   * seconde traverserait huit agents. */
  console.log('86g. ... un bouton maintenu ne compte qu une fois :',
    ctx.padTouches(pad(15), ctx.padTouches(pad(15), {}).etat).touches.length === 0 ? 'OK' : 'KO');
  console.log('86h. le stick droit pousse la roulette, pas les fleches :',
    ctx.padTouches(stick(0.9, 0), {}).roulette === 'ArrowRight'
      && ctx.padTouches(stick(0.9, 0), {}).touches.length === 0 ? 'OK' : 'KO');
  console.log('86i. ... au repos il ne demande rien :',
    ctx.padTouches(stick(0, 0), {}).roulette === undefined ? 'OK' : 'KO');

  /* N'IMPORTE QUEL BOUTON OUVRE GAMING, et c'est le geste d'origine : on attrape la
   * manette, on appuie, l'univers s'ouvre. Il tenait a `gamepadconnected`, qui ne part
   * qu'UNE FOIS — a la premiere pression apres le branchement ; une fois la manette
   * connue du navigateur, plus rien ne l'ouvrait sauf « moins + plus ». */
  console.log('86e. n importe quel bouton compte, pas seulement la combinaison :',
    ctx.padUnBouton(pad(2)) === true && ctx.padUnBouton(pad(8, 9)) === true ? 'OK' : 'KO');
  console.log('86f. ... un stick pousse aussi (sur certaines manettes la croix est un axe) :',
    ctx.padUnBouton([{ buttons: [], axes: [0, -0.9] }]) === true ? 'OK' : 'KO');
  console.log('86g. ... une manette au repos, non :',
    ctx.padUnBouton(pad()) === false && ctx.padUnBouton([]) === false ? 'OK' : 'KO');

  ctx.showJeux(false);
  ctx.PAD_SORTIE_PREC = false;
  const ouvre = ctx.padVeilleTic(pad(8, 9));
  console.log('86e. la combinaison ramene au lanceur :',
    'rendu=' + ouvre + ' ouvert=' + ctx.JEUX_ON,
    ouvre === true && ctx.JEUX_ON === true ? 'OK' : 'KO');
  console.log('86f. ... tenue, elle ne le rouvre pas en boucle :',
    ctx.padVeilleTic(pad(8, 9)) === false ? 'OK' : 'KO');

  // LE VERROU DE SORTIE : on quitte par la combinaison, le pouce est encore dessus.
  ctx.fermerJeux();
  console.log('86g. en sortant, la combinaison est marquee comme deja vue :',
    'verrou=' + ctx.PAD_SORTIE_PREC, ctx.PAD_SORTIE_PREC === true ? 'OK' : 'KO');
  console.log('86h. ... donc le meme appui ne rouvre pas ce qu il vient de fermer :',
    'rendu=' + ctx.padVeilleTic(pad(8, 9)) + ' ouvert=' + ctx.JEUX_ON,
    ctx.JEUX_ON === false ? 'OK' : 'KO');
  console.log('86i. relachee puis repressee, elle ramene :',
    (ctx.padVeilleTic(pad()), ctx.padVeilleTic(pad(8, 9))) === true
      && ctx.JEUX_ON === true ? 'OK' : 'KO');
  ctx.showJeux(false);
}, 10900);

/* ==========================================================================
 * 87. LA COLONNE VIDEOS
 *
 * Ce qu'un agent fabrique se regarde dans l'app. Deux choses se verifient ici et
 * nulle part ailleurs : le NOM affiche — `final.mp4` ne dit rien, c'est le dossier
 * qui porte le sujet — et l'exclusion des trois colonnes de droite, qui n'ont qu'une
 * piste de grille pour elles trois.
 * ========================================================================== */
setTimeout(() => {
  console.log('87a. un nom creux rend le dossier :',
    ctx.vidNom('social/sorties/2026-12-06-mallemort-bonnieux/final.mp4')
      === '2026-12-06-mallemort-bonnieux' ? 'OK' : 'KO');
  console.log('87b. ... un vrai nom de fichier est garde, sans son extension :',
    ctx.vidNom('rushes/col-de-la-bonette.mp4') === 'col-de-la-bonette' ? 'OK' : 'KO');
  console.log('87c. ... un fichier creux a la racine garde son nom :',
    ctx.vidNom('final.mp4') === 'final' ? 'OK' : 'KO');
  console.log('87d. la taille se lit en Mo au-dela du mega :',
    ctx.vidTaille(20004619) === '19 Mo' && ctx.vidTaille(4096) === '4 ko' ? 'OK' : 'KO');
  console.log('87e. l age se compte avant de devenir une date :',
    ctx.vidQuand(Date.now() - 600000) === 'il y a 10 min'
      && ctx.vidQuand(0) === '' ? 'OK' : 'KO');

  ctx.vidsIf(true);
  console.log('87f. la colonne s ouvre sur la grille :',
    ctx.document.querySelector('#v2').classList.contains('vids') === true ? 'OK' : 'KO');
  ctx.webIf(true);
  console.log('87g. ... et le navigateur la chasse : une seule troisieme colonne :',
    ctx.document.querySelector('#v2').classList.contains('vids') === false
      && ctx.document.querySelector('#v2').classList.contains('web') === true ? 'OK' : 'KO');
  ctx.vidsIf(true);
  console.log('87h. ... l inverse aussi :',
    ctx.document.querySelector('#v2').classList.contains('web') === false
      && ctx.document.querySelector('#v2').classList.contains('vids') === true ? 'OK' : 'KO');
  ctx.ouvreVid({ path: '/tmp/x.mp4', rel: 'x.mp4', name: 'x.mp4' });
  console.log('87i. ouvrir une video arme le lecteur :',
    byId.vids.classList.contains('playing') === true
      && /x\.mp4/.test(byId.vidFrame.src || '') ? 'OK' : 'KO');
  ctx.closeVids();
  /* FERMER ARRETE LA LECTURE. Sans ca, le son d'une video continuait colonne fermee —
     exactement le defaut deja paye par le cadre du navigateur (voir `#webFrame`). */
  console.log('87j. fermer replie la colonne et vide le lecteur :',
    ctx.document.querySelector('#v2').classList.contains('vids') === false
      && !byId.vidFrame.src
      && byId.vids.classList.contains('playing') === false
      ? 'OK' : 'KO');
}, 11000);

/* ===========================================================================
 * 88. LE TELEPHONE, ET LUI SEUL (24 decembre 2026)
 *
 * Trois regles qui ne valent qu'en dessous de 540 px, et dont le piege est toujours le
 * meme : le palier historique de la page est 900 px, or un iPad en portrait fait 820 px
 * et tombe dedans. Ce qui est verifie ici, c'est donc autant ce qui CHANGE sur un
 * telephone que ce qui NE CHANGE PAS sur une tablette.
 *
 * Le faux DOM n'a pas `matchMedia` : `estTel()` se rabat sur `innerWidth`, et c'est ce
 * repli que le banc exerce.
 * ========================================================================== */
setTimeout(() => {
  const large = ctx.window.innerWidth, haut = ctx.window.innerHeight;
  const tel = () => { ctx.window.innerWidth = 390; ctx.window.innerHeight = 844; };
  const pad = () => { ctx.window.innerWidth = 820; ctx.window.innerHeight = 1180; };

  tel();
  const t1 = ctx.estTel();
  pad();
  const t2 = ctx.estTel();
  ctx.window.innerWidth = 1280;
  const t3 = ctx.estTel();
  console.log('88a. 390 px est un telephone, 820 (iPad portrait) et 1280 non :',
    t1 === true && t2 === false && t3 === false ? 'OK' : 'KO');

  /* LA LISTE. `derniereFois` lit `lastPromptAt`, que le serveur pose desormais sur
     chaque agent : sans lui, l'ordre dependrait de l'historique rejoue — plafonne, donc
     muet des la vingtaine d'agents. */
  const h = 3600 * 1000;
  const T = 1766000000000;
  const quand = (ms) => new Date(T - ms).toISOString();
  const liste = [
    { id: 'vieux1', lastPromptAt: quand(30 * 24 * h) },
    { id: 'hier', lastPromptAt: quand(20 * h) },
    { id: 'vieux2', lastPromptAt: quand(60 * 24 * h) },
    { id: 'tantot', lastPromptAt: quand(2 * h) },
    { id: 'vieux3', lastPromptAt: quand(9 * 24 * h) },
    { id: 'vieux4', lastPromptAt: quand(11 * 24 * h) },
    { id: 'vieux5', lastPromptAt: quand(12 * 24 * h) },
    { id: 'travaille', status: 'busy', lastPromptAt: quand(100 * 24 * h) },
    { id: 'attend', awaiting: true, lastPromptAt: quand(99 * 24 * h) },
  ];
  const r = ctx.telListe(liste, T, false);
  const ids = r.montres.map((a) => a.id);
  console.log('88b. ce qui attend un accord passe devant ce qui tourne :',
    ids[0] === 'attend' && ids[1] === 'travaille' ? 'OK' : 'KO');
  console.log('88c. puis le plus recemment utilise :',
    ids[2] === 'tantot' && ids[3] === 'hier' ? 'OK' : 'KO');
  /* LE PLANCHER DE SIX. Au reveil, plus personne n'est frais : une liste vide ne dirait
     rien et n'offrirait pas une porte d'entree. On garde toujours les six derniers. */
  console.log('88d. six au minimum, meme vieux, et le reste est COMPTE :',
    r.montres.length === 6 && r.caches === 3 ? 'OK' : 'KO');
  console.log('88e. ... et ce sont les six premiers de l ordre, pas six au hasard :',
    ids[4] === 'vieux3' && ids[5] === 'vieux4' ? 'OK' : 'KO');
  const d = ctx.telListe(liste, T, true);
  console.log('88f. deplie : tout le monde, plus rien dessous :',
    d.montres.length === 9 && d.caches === 0 ? 'OK' : 'KO');
  /* VINGT-QUATRE HEURES, ET PAS QUATRE (`fresh`) : l'app rouverte le lendemain matin ne
     doit pas avoir oublie la soiree de la veille. */
  const veille = ctx.telListe([
    { id: 'a', lastPromptAt: quand(20 * h) }, { id: 'b', lastPromptAt: quand(23 * h) },
    { id: 'c', lastPromptAt: quand(25 * h) }, { id: 'd', lastPromptAt: quand(40 * h) },
    { id: 'e', lastPromptAt: quand(50 * h) }, { id: 'f', lastPromptAt: quand(60 * h) },
    { id: 'g', lastPromptAt: quand(70 * h) }, { id: 'h', lastPromptAt: quand(80 * h) },
  ], T, false);
  console.log('88g. hier soir compte encore, avant-hier non (hors plancher) :',
    veille.montres.length === 6 && veille.caches === 2 ? 'OK' : 'KO');

  /* LA FENETRE. L'app agents prend tout l'ecran d'un telephone ; les carnets gardent
     leur barre de titre, et une tablette ne change pas d'un pixel. */
  tel();
  const pv = ctx.fenPlace('v2', { x: null, y: null, w: null, h: null }, 390, 844);
  const pn = ctx.fenPlace('notes', { x: null, y: null, w: null, h: null }, 390, 844);
  pad();
  const pp = ctx.fenPlace('v2', { x: null, y: null, w: null, h: null }, 820, 1180);
  console.log('88h. l app agents prend l ecran du telephone :',
    pv.x === 0 && pv.y === 0 && pv.w === 390 && pv.h === 844 ? 'OK' : 'KO');
  console.log('88i. ... les carnets gardent leur marge, l iPad aussi :',
    pn.x > 0 && pp.x > 0 ? 'OK' : 'KO');

  /* LE CLAVIER. `inputmode="none"` est ce qui empeche celui d'iOS de monter : sur un
     telephone, c'est lui qu'on veut, donc le champ demande `text`. */
  tel();
  ctx.clavAccorde();
  const m1 = byId.txt.getAttribute('inputmode');
  pad();
  ctx.clavAccorde();
  const m2 = byId.txt.getAttribute('inputmode');
  console.log('88j. le telephone demande le clavier du systeme, l iPad les notres :',
    m1 === 'text' && m2 === 'none' ? 'OK' : 'KO');
  /* ET LE DOIGT DANS LE CHAMP N'OUVRE PLUS LES NOTRES. C'est le geste qui les depliait ;
     sur un telephone il ne doit plus rien faire, sinon les deux claviers se superposent. */
  tel();
  ctx.clavMontre(false);
  byId.txt.dispatch('pointerdown', {});
  const ouvert = ctx.document.querySelector('#v2').classList.contains('clav');
  console.log('88k. ... et le doigt dans le champ ne deplie plus nos touches :',
    ouvert === false ? 'OK' : 'KO');
  /* ... mais le bouton ⌨, lui, les rend : c'est la sortie de secours, elle doit
     exister sur un telephone aussi. */
  ctx.clavBascule();
  console.log('88l. ... le bouton clavier les rend quand meme :',
    ctx.document.querySelector('#v2').classList.contains('clav') === true
      && byId.txt.getAttribute('inputmode') === 'none' ? 'OK' : 'KO');
  ctx.clavMontre(false);

  /* LA CONSOLE ARCADE NE SE POSE PLUS SUR LA BARRE DE SAISIE. Elle s'ouvre seule et se
     range en bas a droite : sur 390 x 844 cela tombait exactement sur la moitie droite
     du composeur, `z-index` 30 contre 20 — le champ etait sous une autre fenetre, et
     l'on croyait qu'il ne repondait pas. */
  byId.composer._rect = { top: 760, bottom: 844, height: 84, left: 86, right: 390, width: 304 };
  pad();
  const g = ctx.arcPlancher(1180);
  tel();
  const t = ctx.arcPlancher(844);
  console.log('88m. sur un grand ecran, la console descend jusqu au bas de l ecran :',
    g === 1180 ? 'OK' : 'KO');
  console.log('88n. sur un telephone, elle s arrete au-dessus du composeur :',
    t === 754 ? 'OK' : 'KO');
  /* UNE AUTRE APP A L ECRAN MASQUE LE COMPOSEUR : sa mesure vaut zero, et s'en servir
     remonterait la console tout en haut pour rien. */
  byId.composer._rect = { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0 };
  console.log('88o. ... mais un composeur masque ne la remonte pas :',
    ctx.arcPlancher(844) === 844 ? 'OK' : 'KO');
  byId.composer._rect = null;

  /* L'AGENT DU CARNET N'EST PAS DANS L'APP AGENTS (24 decembre 2026). Il appartient a
     l'univers CARNETS — on lui parle au stylet, en entourant un passage — et sa section
     coutait une ligne d'en-tete plus une carte pour un agent qu'on n'ouvre jamais de ce
     cote. Les deux colonnes sont concernees, celle du telephone comme l'autre. */
  /* La reconnaissance tient a l'espace de l'agent, et l'espace du carnet est un
     sentinelle (`carnets:`) que `wsKeyDe` rend pour le dossier des notes comme pour
     tout projet marque `cache`. C'est CETTE comparaison qui est verifiable ici — le
     dossier des notes arrive du serveur dans un `let`, que le harnais ne peut pas
     poser. Le reste s'est verifie dans un vrai navigateur : `wsGroups()` ne rend plus
     aucune section `carnets:` alors que le tuteur, lui, a bien cet espace. */
  console.log('88p. l espace du carnet est reconnu, un dossier de projet non :',
    ctx.estCarnetWs('carnets:') === true
      && ctx.estCarnetWs('/home/ubuntu/pd-cloud') === false
      && ctx.estCarnetWs('') === false ? 'OK' : 'KO');
  console.log('88q. ... et un agent y est rattache par son espace, pas par son nom :',
    ctx.estAgentCarnet({ id: 'x', cwd: '/home/ubuntu/pd-cloud' }) === false ? 'OK' : 'KO');

  ctx.window.innerWidth = large; ctx.window.innerHeight = haut;
}, 11500);
