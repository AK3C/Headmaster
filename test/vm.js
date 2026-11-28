// LE RELAIS `/vm/` — le banc de la page lancee qui voit le `localhost` DE LA VM.
//
// CE QUI JUSTIFIE CE BANC : ici, tout est de la PLOMBERIE. Il n'y a pas une regle a
// prouver, il y a des octets qui doivent traverser — une methode POST et son corps, une
// poignee de main websocket, un en-tete `x-frame-options` qui doit disparaitre. Rien de
// tout cela ne se lit dans le code : ca se constate en branchant les deux bouts.
//
// On monte donc les DEUX cotes pour de vrai : une instance d'essai de phone_director
// (`HOME` deplace, le `STATE_DIR` etant code en dur — voir CLAUDE.md), et un petit
// serveur qui joue le role du serveur de dev d'Antoine, HTTP et websocket. Aucun
// navigateur : ce que le navigateur apporterait — le pont injecte — se verifie a part,
// `test/code.js` chargeant la vraie page.
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT_PD = 8896;            // l'instance d'essai
const PORT_DEV = 8897;           // le « serveur d'Antoine »
const PORT_MORT = 8898;          // personne, jamais : c'est le cas le plus frequent
const PORT_MUET = 8895;          // une prise qui accepte et ne dit rien : ni page, ni refus
const RACINE = path.join(__dirname, '..');

let n = 0;
const ok = (titre, dit, va) => {
  n++;
  console.log(`${n}. ${titre} : ${dit}  ${va ? 'OK' : 'KO'}`);
  if (!va) process.exitCode = 1;
};

const dors = (ms) => new Promise((r) => setTimeout(r, ms));

function demande(chemin, opt = {}) {
  return new Promise((res) => {
    const q = http.request({ host: '127.0.0.1', port: PORT_PD, path: chemin,
      method: opt.method || 'GET', headers: opt.headers || {} }, (r) => {
      let b = '';
      r.on('data', (d) => { b += d; });
      r.on('end', () => res({ code: r.statusCode, tetes: r.headers, corps: b }));
    });
    q.on('error', (e) => res({ code: 0, tetes: {}, corps: String(e.message) }));
    q.end(opt.corps);
  });
}

/**
 * Une mise a niveau websocket brute : on veut la LIGNE DE STATUT, pas une bibliotheque.
 *
 * Deux phases, et les melanger est le piege : la poignee de main est du TEXTE qui finit
 * par une ligne vide, la trame qui suit est du BINAIRE. Chercher `\r\n\r\n` dans la
 * seconde ne rend jamais rien, et le banc conclut a un echec sur un echo parfaitement
 * arrive.
 */
function monte(chemin, message) {
  return new Promise((res) => {
    const s = net.connect(PORT_PD, '127.0.0.1', () => {
      s.write(`GET ${chemin} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n`
        + 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n');
    });
    let brut = Buffer.alloc(0);
    let ligne = '';
    let phase = 'tete';
    let rendu = false;
    const fin = (quoi) => { if (rendu) return; rendu = true; s.destroy(); res(quoi); };
    s.on('data', (d) => {
      brut = Buffer.concat([brut, d]);
      if (phase === 'tete') {
        const coupe = brut.indexOf('\r\n\r\n', 0, 'latin1');
        if (coupe < 0) return;
        ligne = brut.slice(0, coupe).toString('latin1').split('\r\n')[0];
        if (!message || !/101/.test(ligne)) return fin({ ligne, echo: '' });
        // la poignee de main est passee : on envoie une trame texte MASQUEE, comme un
        // navigateur, et on lit ce qui revient
        const p = Buffer.from(message);
        const m = crypto.randomBytes(4);
        const x = Buffer.from(p); for (let i = 0; i < x.length; i++) x[i] ^= m[i % 4];
        s.write(Buffer.concat([Buffer.from([0x81, 0x80 | p.length]), m, x]));
        brut = brut.slice(coupe + 4);
        phase = 'corps';
      }
      // une trame serveur : deux octets d'en-tete, puis la charge, non masquee
      if (phase === 'corps' && brut.length > 2) fin({ ligne, echo: brut.slice(2).toString('utf8') });
    });
    s.on('close', () => fin({ ligne: ligne || '(ferme sans reponse)', echo: '' }));
    s.on('error', () => fin({ ligne: ligne || '(erreur)', echo: '' }));
    setTimeout(() => fin({ ligne: ligne || '(toujours ouverte)', echo: '' }), 2500);
  });
}

/** Le « serveur de dev d'Antoine » : trois routes et une websocket qui fait l'echo. */
function serveurDev() {
  const srv = http.createServer((q, r) => {
    if (q.url === '/api/etat') {
      // `x-frame-options` : un serveur de dev en pose souvent un, et c'est exactement
      // ce qui rendrait la page inaffichable dans le cadre de la console.
      r.writeHead(200, { 'content-type': 'application/json', 'x-frame-options': 'DENY' });
      return r.end(JSON.stringify({ tour: 1 }));
    }
    if (q.url === '/api/action' && q.method === 'POST') {
      let b = '';
      q.on('data', (d) => { b += d; });
      return q.on('end', () => {
        r.writeHead(200, { 'content-type': 'application/json' });
        r.end(JSON.stringify({ recu: b }));
      });
    }
    if (q.url === '/') {
      r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'SAMEORIGIN' });
      return r.end('<!DOCTYPE html><html><head><title>Dev</title>'
        + '<link rel="stylesheet" href="/style.css"></head><body>'
        + '<a href="http://localhost:' + PORT_DEV + '/suite">suite</a></body></html>');
    }
    r.writeHead(404); r.end('non');
  });
  srv.on('upgrade', (req, sock) => {
    const k = req.headers['sec-websocket-key'];
    const a = crypto.createHash('sha1').update(k + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
      + 'Sec-WebSocket-Accept: ' + a + '\r\n\r\n');
    sock.on('data', (b) => {
      const len = b[1] & 127; let o = len === 126 ? 4 : len === 127 ? 10 : 2;
      const m = b.slice(o, o + 4); o += 4;
      const p = Buffer.from(b.slice(o)); for (let i = 0; i < p.length; i++) p[i] ^= m[i % 4];
      const out = Buffer.from('echo:' + p.toString('utf8'));
      sock.write(Buffer.concat([Buffer.from([0x81, out.length]), out]));
    });
  });
  return new Promise((r) => srv.listen(PORT_DEV, '127.0.0.1', () => r(srv)));
}

(async () => {
  const maison = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-banc-vm-'));
  const projet = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-banc-page-'));
  fs.writeFileSync(path.join(projet, 'index.html'),
    '<!DOCTYPE html><html><head><title>Lancee</title>'
    + '<link rel="stylesheet" href="/style.css"></head><body>'
    + '<script>fetch("http://localhost:' + PORT_DEV + '/api/etat");</script>'
    + '</body></html>');
  fs.writeFileSync(path.join(projet, 'style.css'), 'body{color:red}');

  const dev = await serveurDev();
  const pd = spawn(process.execPath, ['server.js', '--port', String(PORT_PD), '--http', '--no-watch'],
    { cwd: RACINE, env: { ...process.env, HOME: maison }, stdio: 'ignore' });

  // le serveur met une seconde a se poser (certificat, projets, agents restaures)
  for (let i = 0; i < 40; i++) {
    const r = await demande('/api/page');
    if (r.code) break;
    await dors(250);
  }

  await demande('/api/page', { method: 'POST',
    headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ path: path.join(projet, 'index.html') }) });

  const page = await demande('/page/');
  ok('le pont est pose en tete de la page lancee',
    (page.corps.match(/<script src="\/page-pont\.js"><\/script>/) || ['absent'])[0],
    /<head[^>]*><script src="\/page-pont\.js">/.test(page.corps));
  ok('une adresse a la racine retombe dans le dossier servi',
    (page.corps.match(/href="[^"]*style\.css"/) || [''])[0],
    page.corps.includes('href="/page/style.css"'));
  ok('une adresse absolue vers la machine part dans le relais',
    (page.corps.match(/fetch\("[^"]*"\)/) || [''])[0],
    page.corps.includes('fetch("/vm/http/localhost:' + PORT_DEV + '/api/etat")'));

  const pont = await demande('/page-pont.js');
  ok('le pont lui-meme est servi', pont.code + ' ' + (pont.tetes['content-type'] || ''),
    pont.code === 200 && /javascript/.test(pont.tetes['content-type'] || ''));

  const etat = await demande('/vm/http/localhost:' + PORT_DEV + '/api/etat');
  ok('le relais atteint le serveur de dev', etat.code + ' ' + etat.corps,
    etat.code === 200 && JSON.parse(etat.corps).tour === 1);
  /* L'EN-TETE QUI REFUSE LE CADRE DOIT TOMBER. C'est le point qu'on ne voit pas : il
   * passe inapercu en `curl` et rend la console BLANCHE, sans message. */
  ok('... et l en-tete qui refuse le cadre est retire',
    'x-frame-options=' + (etat.tetes['x-frame-options'] || 'absent'),
    !etat.tetes['x-frame-options']);

  const post = await demande('/vm/http/localhost:' + PORT_DEV + '/api/action',
    { method: 'POST', headers: { 'content-type': 'application/json' }, corps: '{"x":4}' });
  ok('le POST passe, son corps compris', post.code + ' ' + post.corps,
    post.code === 200 && JSON.parse(post.corps).recu === '{"x":4}');

  const html = await demande('/vm/http/localhost:' + PORT_DEV + '/');
  const base = '/vm/http/localhost:' + PORT_DEV;
  ok('une page relayee recoit le pont a son tour', html.code + '',
    html.corps.includes('<script src="/page-pont.js"></script>'));
  ok('... et ses adresses a la racine restent DANS le relais',
    (html.corps.match(/href="[^"]*style\.css"/) || [''])[0],
    html.corps.includes('href="' + base + '/style.css"'));

  const mort = await demande('/vm/http/localhost:' + PORT_MORT + '/x');
  ok('un serveur eteint le dit en clair', mort.code + ' ' + mort.corps,
    mort.code === 502 && /ton serveur est-il lance/.test(mort.corps));

  const dehors = await demande('/vm/http/example.com/');
  ok('le relais refuse ce qui n est pas local', dehors.code + ' ' + dehors.corps,
    dehors.code === 403);

  const ws = await monte('/vm/ws/localhost:' + PORT_DEV + '/partie', 'e2e4');
  ok('la websocket traverse le relais', ws.ligne + ' ' + ws.echo,
    /101/.test(ws.ligne) && ws.echo === 'echo:e2e4');

  const wsDehors = await monte('/vm/ws/example.com/x');
  ok('... et refuse elle aussi ce qui n est pas local', wsDehors.ligne,
    /403/.test(wsDehors.ligne));

  /* PERSONNE NE DOIT GARDER UNE PRISE DONT IL N'A PAS VOULU. Les deux relais `upgrade`
   * s'ignorent l'un l'autre (Node appelle TOUS les ecouteurs) : c'est `brancheReste`
   * qui ferme a la fin, et sans lui un chemin inconnu laissait la prise ouverte. */
  const inconnu = await monte('/pas-un-relais');
  ok('une mise a niveau inconnue est fermee', inconnu.ligne,
    /ferme sans reponse/.test(inconnu.ligne));

  /* =====================================================================
   *  `/api/ports` — SAVOIR QUI ECOUTE
   * =====================================================================
   *
   *  Le relais sait aller frapper ; cette route dit OU. Elle ne se verifie qu'ici :
   *  elle lit `ss`, elle SONDE chaque port, et aucune des deux choses ne se lit dans
   *  le code. On a justement les deux cas sous la main — le serveur de dev de ce banc,
   *  et une prise qui accepte sans jamais repondre.
   */
  const muet = net.createServer(() => {});        // accepte, ne dit rien, ne ferme pas
  await new Promise((r) => muet.listen(PORT_MUET, '127.0.0.1', r));
  const pts = JSON.parse((await demande('/api/ports')).corps || '{}');
  const liste = pts.ports || [];
  const vu = liste.find((x) => x.port === PORT_DEV);
  ok('la liste trouve le serveur de dev, avec le titre de sa page',
    vu ? vu.port + ' « ' + vu.titre + ' » ' + vu.cmd : 'absent',
    !!vu && vu.web === true && vu.titre === 'Dev');
  /* UN PORT QUI ECOUTE N'EST PAS UNE PAGE, et c'est la sonde qui le dit : une base de
   * donnees et un serveur de dev ecoutent de la meme facon. */
  const sourd = liste.find((x) => x.port === PORT_MUET);
  ok('... distingue un port qui ecoute sans parler HTTP',
    sourd ? sourd.port + ' — ' + (sourd.quoi || 'repond') : 'absent',
    !!sourd && sourd.web === false);
  ok('... et nomme la machine dont elle parle', pts.hote || 'anonyme',
    !!pts.hote && pts.hote === require('os').hostname());
  /* NOTRE PROPRE PORT S'EFFACE : l'ouvrir afficherait l'app DANS l'app, a l'infini. */
  ok('... et s efface elle-meme de la liste',
    liste.some((x) => x.port === PORT_PD) ? 'notre port y est encore' : 'absente',
    !liste.some((x) => x.port === PORT_PD));
  muet.close();

  /* =====================================================================
   *  LE PONT, SANS NAVIGATEUR
   * =====================================================================
   *
   *  `page-pont.js` n'a besoin que de trois choses pour decider : `location`, `URL` et
   *  le prefixe de sa base. On le charge donc dans un faux global et on lui pose les
   *  questions une par une — c'est la ou vit la logique, et c'est la seule facon de
   *  couvrir les DEUX bases (`/page` et `/vm/…`) dans le meme banc.
   *
   *  CE QUI A RENDU CE BLOC NECESSAIRE : le pont rebasait une adresse DEJA relayee
   *  (`/vm/http/localhost:3000/api/etat` → `/page/vm/http/…`), et la page recevait
   *  `{"error":"piece absente"}` — un JSON valide qui ne parle pas d'elle. Les
   *  controles cote serveur passaient tous : la reecriture du HTML etait juste, c'est
   *  ce que le navigateur en faisait ENSUITE qui ne l'etait pas.
   */
  function pontDe(href) {
    const code = fs.readFileSync(path.join(RACINE, 'public', 'page-pont.js'), 'utf8');
    const loc = new URL(href);
    const faux = {
      URL, Request: function () {}, location: loc, navigator: {}, MutationObserver: null,
      document: { currentScript: { getAttribute: () => null }, documentElement: {} },
    };
    faux.window = faux;
    require('vm').createContext(faux);
    require('vm').runInContext(code, faux);
    return { url: faux.__pdPontUrl, ws: faux.__pdPontWs };
  }

  const pageP = pontDe('https://pd.ts.net:8787/page/');
  ok('le pont relaie une adresse absolue vers la machine',
    pageP.url('http://localhost:3000/api/etat'),
    pageP.url('http://localhost:3000/api/etat') === '/vm/http/localhost:3000/api/etat');
  ok('... rebase une adresse a la racine sur le dossier servi',
    pageP.url('/css/x.css'), pageP.url('/css/x.css') === '/page/css/x.css');
  ok('... NE REBASE PAS ce qui est deja dans le relais',
    pageP.url('/vm/http/localhost:3000/api/etat'),
    pageP.url('/vm/http/localhost:3000/api/etat') === '/vm/http/localhost:3000/api/etat');
  ok('... et laisse Internet tranquille',
    pageP.url('https://exemple.fr/a.png'), pageP.url('https://exemple.fr/a.png') === 'https://exemple.fr/a.png');

  /* L'APP OUVERTE PAR SON ADRESSE DE BOUCLAGE : `127.0.0.1` est une adresse locale
   * comme une autre, et le pont doit reconnaitre NOTRE origine avant de relayer. */
  const boucle = pontDe('http://127.0.0.1:8787/page/');
  ok('ouverte sur 127.0.0.1, notre propre origine passe avant le relais',
    boucle.url('/css/x.css'), boucle.url('/css/x.css') === '/page/css/x.css');

  const relaye = pontDe('https://pd.ts.net:8787/vm/http/localhost:3000/jeu.html');
  ok('page relayee : une adresse a la racine reste sur SON serveur',
    relaye.url('/api/etat'), relaye.url('/api/etat') === '/vm/http/localhost:3000/api/etat');
  ok('page relayee : une websocket sans hote repart vers son serveur',
    relaye.ws('wss://pd.ts.net:8787/socket.io/'),
    relaye.ws('wss://pd.ts.net:8787/socket.io/') === 'wss://pd.ts.net:8787/vm/ws/localhost:3000/socket.io/');
  ok('une websocket vers la machine passe par le relais',
    pageP.ws('ws://localhost:3000/partie'),
    pageP.ws('ws://localhost:3000/partie') === 'wss://pd.ts.net:8787/vm/ws/localhost:3000/partie');

  /* ======================================================================
   *  LE PONT DE POLYTRACK — il doit au moins COMPILER
   * ======================================================================
   *
   * `POLY_PONT` est du JavaScript ecrit dans une chaine, elle-meme dans un fichier
   * JavaScript : deux niveaux d'echappement, et le 22 novembre 2026 un guillemet est
   * sorti nu (une liste de touches AZERTY, `& e-aigu " ' (`). Le script injecte ne
   * compilait plus — donc plus de son, plus de pause en arriere-plan, plus de touches —
   * et RIEN ne le disait : la page s'affiche parfaitement, le jeu tourne, seule la
   * ligne `<script>` est morte. C'est exactement ce qu'un banc doit attraper.
   *
   * On ne l'execute pas (il parle a `window`), on le COMPILE : `new Function` suffit a
   * prouver qu'il n'y a pas de chaine ouverte. */
  {
    const src = fs.readFileSync(path.join(RACINE, 'server.js'), 'utf8');
    const m = /const POLY_PONT = ([\s\S]*?);\n\nfunction polyInjecte/.exec(src);
    let pont = '';
    try { pont = m ? eval(m[1]) : ''; } catch (e) { pont = ''; }    // eslint-disable-line no-eval
    let compile = false;
    try { new Function(pont); compile = true; } catch (e) { compile = String(e.message); }
    ok('le pont de PolyTrack compile', compile === true ? pont.length + ' caracteres' : compile,
      compile === true && pont.length > 400);
    ok('... et il porte les trois choses qu on lui demande',
      ['__pdSon', 'visibilitychange', 'poly-car'].filter((x) => pont.includes(x)).join(' + '),
      pont.includes('__pdSon') && pont.includes('visibilitychange')
        && pont.includes('poly-car') && pont.includes('polytrackModConfiguration') === false);
  }

  /* LE PONT DE SEA OF PIRATES — meme piege, meme banc (27 novembre 2026).
   *
   * C'est la partie SON de `POLY_PONT`, recopiee pour ce jeu-la : deux niveaux
   * d'echappement, donc la meme facon de mourir en silence — la page s'affiche, le jeu
   * tourne, seule la ligne `<script>` est morte, et avec elle le bouton son de la
   * fenetre et le silence du pli. On le compile sans l'executer.
   *
   * ET IL NE PORTE PAS DE TOUCHES : les chiffres de PolyTrack changent de voiture, ce
   * jeu-ci n'a rien de tel, et un pont qui avale des touches dans un jeu qui s'en sert
   * serait un defaut qu'on chercherait longtemps. */
  {
    const src = fs.readFileSync(path.join(RACINE, 'server.js'), 'utf8');
    const m = /const SOP_PONT = ([\s\S]*?);\n\n[\s\S]*?function sopInjecte/.exec(src);
    let pont = '';
    try { pont = m ? eval(m[1]) : ''; } catch (e) { pont = ''; }    // eslint-disable-line no-eval
    let compile = false;
    try { new Function(pont); compile = true; } catch (e) { compile = String(e.message); }
    ok('le pont de Sea of Pirates compile', compile === true ? pont.length + ' caracteres' : compile,
      compile === true && pont.length > 400);
    ok('... il coupe le son et suit l onglet, sans toucher au clavier',
      ['__pdSon', 'visibilitychange'].filter((x) => pont.includes(x)).join(' + '),
      pont.includes('__pdSon') && pont.includes('visibilitychange')
        && !pont.includes('keydown'));
  }

  /* LE PONT DE LA MANETTE DE SEA OF PIRATES (27 novembre 2026).
   *
   * Celui-la, LUI, est fait de touches : le jeu n'a aucune Gamepad API (zero
   * `getGamepads` dans les 1 070 ko du bundle), donc la manette n'existe pour lui que
   * si on la traduit en clavier et en souris. Meme piege que les deux ponts du son —
   * du JavaScript dans une chaine, dans un fichier : une coquille ne se voit nulle
   * part, la page s'affiche et le jeu tourne, seule la manette reste muette. On le
   * compile sans l'executer, et on verifie qu'il porte bien les trois sources
   * d'evenements que le jeu ecoute. */
  {
    const src = fs.readFileSync(path.join(RACINE, 'server.js'), 'utf8');
    const m = /const SOP_MANETTE = ([\s\S]*?);\n\n/.exec(src);
    let pont = '';
    try { pont = m ? eval(m[1]) : ''; } catch (e) { pont = ''; }    // eslint-disable-line no-eval
    let compile = false;
    try { new Function(pont); compile = true; } catch (e) { compile = String(e.message); }
    ok('le pont manette de Sea of Pirates compile',
      compile === true ? pont.length + ' caracteres' : compile,
      compile === true && pont.length > 800);
    ok('... il imite clavier, boutons de souris et mouvement',
      ['keydown', 'mousedown', 'movementX'].filter((x) => pont.includes(x)).join(' + '),
      pont.includes('keydown') && pont.includes('keyup') && pont.includes('mousedown')
        && pont.includes('movementX') && pont.includes('getGamepads'));
    ok('... il feint la capture de souris, sans deviner le canvas',
      /contextmenu/.test(pont) && /pointerLockElement/.test(pont)
        ? 'sonde contextmenu, vrai verrou prioritaire' : 'absent',
      pont.includes('pointerLockElement') && pont.includes('pointerlockchange')
        && pont.includes('contextmenu') && pont.includes('isTrusted'));
    /* LE PIEGE PAYE LE 27 NOVEMBRE AU SOIR : la premiere version cherchait l element
     * en envoyant un APPUI FANTOME de bouton 0, pour que le jeu appelle
     * `requestPointerLock`. Sur un ecran tactile il met `lockFirst` a faux, ne l appelle
     * jamais — et le meme appui part alors DIRECTEMENT au tir. Le jeu tirait en boucle
     * toutes les deux secondes. Le pont ne doit plus jamais fabriquer un appui pour
     * poser une question : la sonde `contextmenu` ne declenche rien. */
    ok('... et il ne fabrique AUCUN appui pour trouver cet element',
      /setTimeout\(function\(\)\{M\(0/.test(pont) ? 'appui fantome present' : 'aucun',
      !/M\(0,true\);setTimeout/.test(pont));
    /* LES MENUS. Ils sont en HTML, donc parcourus au focus. Le point qui compte et
     * qu'on ne peut pas deviner : ce jeu laisse ses couches EN PLACE et les fait
     * seulement disparaitre, donc `offsetParent` et `elementFromPoint` disent oui sur
     * un ecran de titre efface. Sans la remontee des opacites (`opq`), la manette
     * croirait a un menu en pleine mer et lacherait la barre. */
    ok('... il parcourt les menus HTML au focus',
      ['pd-vise', 'elementFromPoint', '.click()'].filter((x) => pont.includes(x)).join(' + '),
      pont.includes('pd-vise') && pont.includes('elementFromPoint')
        && pont.includes('.click()'));
    /* LE PIEGE PAYE LE 27 NOVEMBRE : la detection des menus EXCLUAIT `.cp-hud`. Or
     * c'est justement la couche que ce jeu laisse cachee — ses commandes a l'ecran
     * vivent dans `k-zone`, `cpt-dock`, `cpx`. Sur un ecran tactile elles sont toutes
     * affichees : le pont se croyait en menu en permanence et la manette ne pilotait
     * plus rien. On NOMME les menus, on n'exclut pas le HUD. */
    ok('... et il NOMME les menus au lieu d exclure le HUD',
      /MENUS=/.test(pont) && !/cp-hud/.test(pont) ? 'liste de menus reconnus' : 'exclusion',
      pont.includes('.kit-sheet') && pont.includes('.cp-pause-box')
        && pont.includes('closest(MENUS)') && !pont.includes('cp-hud'));
    /* LE MODE MENU NE SE DEVINE PLUS. Trois auto-detections, trois fois la manette
     * morte en jeu : « hors `.cp-hud` » (le HUD tactile vit ailleurs), puis une liste
     * de couches nommees (le panneau d equipage est un `.cpl-root`), puis « la couche
     * doit barrer l ecran » (l icone de messagerie passait encore). Le faux positif
     * coute la barre du joueur, le faux negatif coute un appui : c est donc `+` qui
     * decide, et rien d autre. Ce controle garde la lecon — toute regle qui REDEVINE
     * (une liste de selecteurs de menu) le ferait echouer. */
    ok('... et le mode menu se TIENT a la main, il ne se devine pas',
      /app\(4\)&&app\(5\)/.test(pont) && !/MENUS/.test(pont)
        ? 'L+R maintenus, aucune heuristique' : 'devine',
      pont.includes('var lr=app(4)&&app(5)') && pont.includes('MODE&&MENU.length')
        && !pont.includes('MENUS') && !pont.includes('bloque('));
    /* L ET R SERVENT DEUX FOIS, et c'est volontaire : seuls ils changent d'arme,
     * ensemble ils tiennent le mode menu. Il faut donc que le maintien N'EMETTE PAS
     * de cran de molette, sinon on change d'arme chaque fois qu'on ouvre un menu. */
    ok('... et le maintien L+R n emet aucun cran de molette',
      /!lr&&app\(w2\)/.test(pont) ? 'arme inchangee a l ouverture' : 'molette emise',
      pont.includes('if(!lr&&app(w2))'));
    /* LE PREMIER VISIBLE, PAS LE PREMIER DU DOCUMENT. Le HUD de ce jeu s'efface et se
     * refait : `querySelector('.cpn-map-btn')` rendait obstinement un bouton cache
     * pendant qu'un autre, identique, etait a l'ecran — le `-` ne faisait rien, et
     * rien ne le disait. */
    ok('... - ouvre la carte, en visant le bouton VISIBLE',
      /cpn-map-btn/.test(pont) ? 'Sea chart, premier visible' : 'absent',
      pont.includes('cpn-map-btn') && pont.includes('function premier(sel)')
        && pont.includes('if(!s8)carte()') && !pont.includes('document.querySelector(".kit-close")'));
    ok('... et B fait courir, le clic du stick gauche est libre',
      /1:"ShiftLeft"/.test(pont) ? 'B = ShiftLeft' : 'absent',
      pont.includes('1:"ShiftLeft"') && !pont.includes('10:"ShiftLeft"'));
    ok('... start seul ouvre le panneau du jeu, ou le referme',
      /reglages/.test(pont) ? 'au relachement, si select n a pas suivi' : 'absent',
      pont.includes('cp-menu-btn') && pont.includes('reglages()')
        && pont.includes('if(ouvert())ferme();else reglages()'));
    /* SORTIR DU MENU, C'EST REFERMER SON PANNEAU. `Escape` ne ferme rien dans ce jeu
     * (mesure faite) : le panneau restait ouvert, le jeu restait « modal », et on
     * retrouvait le bateau sans barre NI camera. On reclique donc la fermeture. */
    ok('... sortir du menu referme vraiment le panneau du jeu',
      /function ferme/.test(pont) ? 'kit-close, puis le bouton du HUD' : 'absent',
      pont.includes('kit-close') && pont.includes('ferme()')
        && pont.includes('ouvert()') && pont.includes('blur'));
    /* On ne peut plus rester coince : le mode ne dure que le maintien. Et tant qu'il
     * n'y a rien a viser, le maintien ne fige pas la barre — on retombe sur les
     * commandes du jeu au lieu d'immobiliser le bateau. */
    ok('... et un maintien sans rien a viser ne fige pas la barre',
      /MODE&&MENU.length/.test(pont) ? 'retour aux commandes du jeu' : 'absent',
      pont.includes('if(MODE&&MENU.length){lache();menu(')
        && pont.includes("if(!lr&&MODE)"));
    ok('... L et R font -1 et +1 dans la liste, par la molette du jeu',
      /WheelEvent/.test(pont) ? 'un cran par appui, signe' : 'absent',
      pont.includes('WheelEvent') && pont.includes('deltaY')
        && pont.includes('{4:-1,5:1}'));
    ok('... et une couche effacee ne passe pas pour un menu',
      /opacity/.test(pont) ? 'opacites remontees jusqu au corps' : 'opacite non lue',
      pont.includes('opacity') && pont.includes('parentElement')
        && pont.includes('visibility'));
    ok('... il porte la carte lue dans le bundle, et select+start pour sortir',
      /KeyW/.test(pont) && /Space/.test(pont) ? 'ZQSD + actions + quitterJeu' : 'carte absente',
      ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'ShiftLeft', 'KeyF', 'quitterJeu']
        .every((x) => pont.includes(x)));
  }

  console.log(`\n${n} controles`);
  pd.kill('SIGTERM');
  dev.close();
  setTimeout(() => process.exit(process.exitCode || 0), 300);
})();
