'use strict';
/**
 * LE BANC DU SALON — une partie a deux, jouee pour de vrai, sans navigateur.
 *
 * Ce qui se verifie ici ne se verifie nulle part ailleurs : deux ecrans qui parlent au
 * meme arbitre. Les bancs de l'arcade jouent le donjon LOCAL, ou tout est dans la meme
 * page ; ici la question est autre — est-ce que le tour part quand les deux ont choisi
 * et seulement alors, est-ce qu'un ami parti se faire un cafe bloque la descente, et
 * est-ce qu'un ecran distant peut casser la partie de l'autre en envoyant n'importe
 * quoi.
 *
 * Il a besoin du serveur de l'app sur 127.0.0.1:8787 — c'est lui qui detient les
 * especes et les repertoires d'attaques. Sans lui, le banc sort en 0 sans rien
 * verifier, comme les bancs navigateur quand le navigateur manque : un banc qui ne peut
 * pas mesurer ne doit pas dire que tout va bien, mais il ne doit pas hurler non plus.
 */

const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

const PORT = 8791;
const SECRET = 'test-salon-duo';
const BASE = `/duo/${SECRET}`;
const RACINE = path.join(__dirname, '..');

let passes = 0;
const ratees = [];

function ok(quoi, a, b) {
  const bon = b === undefined ? !!a : JSON.stringify(a) === JSON.stringify(b);
  if (bon) { passes++; return; }
  ratees.push(`${quoi}\n     attendu ${JSON.stringify(b)}\n     obtenu  ${JSON.stringify(a)}`);
}

function demande(methode, chemin, corps) {
  return new Promise((resolve, reject) => {
    const donnees = corps === undefined ? null : Buffer.from(JSON.stringify(corps));
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: chemin, method: methode,
      headers: donnees ? { 'content-type': 'application/json', 'content-length': donnees.length } : {},
    }, (res) => {
      const bouts = [];
      res.on('data', (d) => bouts.push(d));
      res.on('end', () => {
        const txt = Buffer.concat(bouts).toString('utf8');
        let json = null;
        try { json = JSON.parse(txt); } catch (e) {}
        resolve({ status: res.statusCode, txt, json });
      });
    });
    req.on('error', reject);
    if (donnees) req.write(donnees);
    req.end();
  });
}

/** Un ecran : il ouvre le flux et garde le dernier bulletin de chaque sorte. */
function ecran(place) {
  const vu = { bonjour: null, etage: null, tour: null, fin: null, tours: 0, etages: 0 };
  const req = http.request({
    host: '127.0.0.1', port: PORT, path: `${BASE}/api/flux?j=${place}`, method: 'GET',
  }, (res) => {
    let tampon = '';
    res.on('data', (d) => {
      tampon += d.toString('utf8');
      let i;
      while ((i = tampon.indexOf('\n\n')) >= 0) {
        const bloc = tampon.slice(0, i); tampon = tampon.slice(i + 2);
        const nom = (/^event: (.+)$/m.exec(bloc) || [])[1];
        const data = (/^data: (.*)$/m.exec(bloc) || [])[1];
        if (!nom || data === undefined) continue;
        try {
          vu[nom] = JSON.parse(data);
          if (nom === 'tour') vu.tours++;
          if (nom === 'etage') vu.etages++;
        } catch (e) {}
      }
    });
  });
  req.on('error', () => {});
  req.end();
  return { vu, ferme: () => req.destroy() };
}

const dort = (ms) => new Promise((r) => setTimeout(r, ms));

/** On attend un fait, pas une duree : les bancs qui dorment « assez longtemps » sont
 *  ceux qui echouent un jour sur une machine chargee. */
async function jusqua(dit, cond, max = 6000) {
  const fin = Date.now() + max;
  while (Date.now() < fin) {
    if (cond()) return true;
    await dort(50);
  }
  ratees.push(`${dit} — jamais arrive en ${max} ms`);
  return false;
}

async function amontVivant() {
  try {
    const r = await new Promise((resolve, reject) => {
      // GET et non HEAD : `server.js` ne repond qu'aux methodes qu'il connait, et une
      // sonde HEAD y rend 404 — on croirait l'app morte alors qu'elle sert la page.
      // On coupe des les en-tetes : le monde fait deux megaoctets, on n'en veut rien.
      const req = require('https').request({
        host: '127.0.0.1', port: 8787, path: '/api/pmd/monde', method: 'GET',
        rejectUnauthorized: false, timeout: 4000,
      }, (res) => { resolve(res.statusCode); res.destroy(); });
      req.on('timeout', () => req.destroy(new Error('delai')));
      req.on('error', reject);
      req.end();
    });
    return r === 200;
  } catch (e) { return false; }
}

(async () => {
  if (!await amontVivant()) {
    process.stdout.write('duo : le serveur de l\'app ne repond pas sur 8787 — banc saute\n');
    process.exit(0);
  }

  const salon = spawn(process.execPath, [path.join(RACINE, 'bin', 'duo.js'), '--port', String(PORT)], {
    env: { ...process.env, PD_DUO_SECRET: SECRET },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const journal = [];
  salon.stdout.on('data', (d) => journal.push(d.toString()));
  salon.stderr.on('data', (d) => journal.push(d.toString()));
  // Un salon qui meurt en cours de route rend toutes les requetes suivantes
  // incomprehensibles (« connexion refusee ») : on dit tout de suite ce qui s'est
  // passe, avec son journal.
  let mort = '';
  salon.on('exit', (c, sig) => { mort = `le salon est mort (code ${c}${sig ? ', ' + sig : ''})\n${journal.join('')}`; });
  const fin = () => { try { salon.kill('SIGKILL'); } catch (e) {} };
  process.on('exit', fin);

  const demarre = await jusqua('le salon demarre', () => journal.join('').includes('salon duo sur'), 8000);
  if (!demarre) {
    process.stdout.write('duo : le salon n a pas demarre —\n' + journal.join('') + '\n');
    fin(); process.exit(1);
  }

  /* --------------------------------------------------- ce qui n'existe pas ------- */

  // Sans le secret, la machine doit avoir l'air vide : pas de page d'accueil, pas de
  // redirection, aucun indice qu'il y ait quoi que ce soit ici.
  ok('sans le secret, rien', (await demande('GET', '/')).status, 404);
  ok('un autre secret, rien', (await demande('GET', '/duo/autre-chose')).status, 404);
  ok('le flux sans le secret, rien', (await demande('GET', '/duo/x/api/flux')).status, 404);
  // Et le salon ne sert pas de fichiers : il ne connait que public/jeu.
  ok('pas de remontee de dossier', (await demande('GET', `${BASE}/jeu/../../server.js`)).status, 404);
  ok('pas de fichier hors jeu', (await demande('GET', `${BASE}/jeu/secrets.txt`)).status, 404);
  ok('les regles du jeu, oui', (await demande('GET', `${BASE}/jeu/donjon-regles.js`)).status, 200);

  /* --------------------------------------------------------------- la page ------- */

  // La page de l'ami n'est pas un fichier fige : le salon y ecrit son adresse. Si le
  // remplacement rate, tous les liens pointent vers `__BASE__/...` et la page reste
  // noire sans rien dire.
  const page = await demande('GET', BASE);
  ok('la page repond', page.status, 200);
  ok('plus aucun gabarit dans la page', page.txt.includes('__BASE__'), false);
  ok('les scripts du jeu sont adresses au salon',
    page.txt.includes(`${BASE}/jeu/donjon-regles.js`) && page.txt.includes(`${BASE}/jeu/duo-client.js`));
  ok('le style du donjon aussi', page.txt.includes(`${BASE}/jeu/donjon.css`));
  // Le client distant ne doit JAMAIS embarquer l'ecran local : les deux tiendraient la
  // meme partie, l'un en local et l'autre en reseau.
  ok('l ecran local n est pas charge', page.txt.includes('donjon-ecran.js'), false);

  /* ------------------------------------------------------------- la partie ------- */

  const e1 = ecran(1);
  const e2 = ecran(2);
  await jusqua('les deux ecrans sont accueillis', () => e1.vu.bonjour && e2.vu.bonjour);
  ok('chacun sait quelle place il tient', [e1.vu.bonjour.place, e2.vu.bonjour.place], [1, 2]);
  ok('aucune partie avant qu on la lance', e1.vu.bonjour.partie, false);

  const lance = await demande('POST', `${BASE}/api/partie`, { un: 'pikachu', deux: 'kubfu', palier: 1 });
  ok('la descente demarre', lance.status, 200);
  await jusqua('la carte arrive aux deux ecrans', () => e1.vu.etage && e2.vu.etage);

  const carte = e1.vu.etage.carte;
  ok('la carte porte ses murs', typeof carte.mur === 'string' && carte.mur.length > 1000);
  ok('46 x 34 cases', [carte.w, carte.h], [46, 34]);
  // 1 564 octets de murs, soit 2 088 signes en base64 : c'est la raison d'etre du
  // bulletin en deux temps. Le meme etat en JSON nu ferait vingt fois ca.
  ok('les murs tiennent en deux kilo-octets', carte.mur.length < 2200);
  ok('les mares sont une liste, pas un Set vide', Array.isArray(e1.vu.etage.liquide));
  ok('les deux heros sont la', e1.vu.etage.acteurs.filter((a) => a.k === 'joueur').length, 2);
  ok('le joueur 2 a ses attaques', e1.vu.etage.acteurs.find((a) => a.joueur === 2).moves.length > 0);

  /* ------------------------------------------------------------- le rythme ------- */

  // LE LIVE EST LE MODE PAR DEFAUT EN LIGNE : a deux ecrans, le tour par tour strict
  // donne a chacun le pouvoir d'arreter le jeu de l'autre.
  ok('on descend en live', e1.vu.bonjour.live, true);
  ok('le bulletin porte le battement', e1.vu.etage.delai > 0 && e1.vu.etage.live === true);

  {
    // Personne ne touche a rien : le tour doit partir SEUL. C'est toute la difference
    // avec le tour par tour, et c'est ce qui ne se verifie qu'ici — le banc de l'arcade
    // joue le donjon local, ou l'horloge est celle de la page.
    const avant = (e1.vu.tour || e1.vu.etage).tour;
    const parti = await jusqua('le tour part tout seul au bout du battement',
      () => (e1.vu.tour || {}).tour > avant, 4000);
    ok('le monde avance pendant qu on reflechit', parti);
  }

  // … et on peut reprendre son temps : le tour par tour reste a une pression.
  ok('le rythme se change', (await demande('POST', `${BASE}/api/live`, { on: false })).json.live, false);
  {
    const avant = (e1.vu.tour || e1.vu.etage).tour;
    await dort(1500);
    ok('tour par tour : plus rien ne part tout seul', (e1.vu.tour || {}).tour, avant);
  }

  /* ------------------------------------------------- un tour part a DEUX --------- */

  const tour0 = (e1.vu.tour || e1.vu.etage).tour;
  await demande('POST', `${BASE}/api/choix`, { j: 1, choix: { t: 'pas', dx: 1, dy: 0 } });
  await dort(250);
  ok('un seul joueur ne fait pas avancer le monde', (e1.vu.tour || e1.vu.etage).tour, tour0);
  // … mais l'autre ecran voit que le premier a choisi : c'est ce qui dit « on attend
  // toi ». Sans ce signal, chacun croit que l'autre reflechit encore.
  const j1 = ((e2.vu.tour || e2.vu.etage).acteurs || []).find((a) => a.joueur === 1);
  ok('l attente se voit chez l autre', !!(j1 && j1.choix));

  await demande('POST', `${BASE}/api/choix`, { j: 2, choix: { t: 'pas', dx: 0, dy: 1 } });
  await jusqua('le tour part quand les deux ont choisi', () => e1.vu.tour && e1.vu.tour.tour === tour0 + 1);
  ok('les deux ecrans recoivent le meme tour', e2.vu.tour && e2.vu.tour.tour, tour0 + 1);
  ok('le bulletin de tour ne repasse pas la carte', 'carte' in e1.vu.tour, false);

  /* --------------------------------------------- AUCUN INSTANT NE TRAVERSE ------- */

  // Le piege le plus cher du jeu a deux : les regles datent chaque animation sur
  // l'horloge de la machine qui les execute. Envoyes tels quels, ces instants arrivent
  // sur une horloge qui n'est pas la meme — et le joueur 2 voyait son Pokemon se
  // teleporter a l'arrivee, revenir au depart, puis glisser. Trois mouvements pour un
  // pas. Le bulletin ne porte donc que des AGES.
  {
    const j2 = (e1.vu.tour.acteurs || []).find((a) => a.joueur === 2) || {};
    ok('un acteur ne porte plus d instant', ['at', 'touche'].filter((k) => k in j2), []);
    ok('il porte son age', typeof j2.atAge, 'number');
    // Le tour vient d'etre resolu : le pas a quelques millisecondes, pas une heure.
    ok('et cet age est celui du pas qu on vient de faire', j2.atAge < 500, true);
    ok('la case de depart voyage, elle, telle quelle',
      j2.ax !== undefined && (j2.ax !== j2.x || j2.ay !== j2.y), true);
    ok('les animations aussi sont datees en age',
      (e1.vu.tour.coups || []).every((c) => !('t0' in c)), true);
    // Les traits manquaient : un tir de six cases eclosait sans qu'on sache d'ou.
    ok('les traits de tir font partie du bulletin', Array.isArray(e1.vu.tour.traits), true);
  }

  /* --------------------------------------------- ce qu un client peut envoyer ---- */

  // Un ecran distant est un inconnu. Aucune de ces trois-la ne doit tuer la partie —
  // et c'est bien la partie des DEUX qui tomberait, pas seulement celle du fautif.
  const avant = e1.vu.tour.tour;
  await demande('POST', `${BASE}/api/choix`, { j: 2, choix: { t: 'attaque', i: 99 } });
  await demande('POST', `${BASE}/api/choix`, { j: 1, choix: { t: 'pas', dx: 7, dy: -9 } });
  await jusqua('un choix absurde ne casse rien', () => e1.vu.tour.tour === avant + 1);
  await demande('POST', `${BASE}/api/choix`, { j: 2, choix: { t: 'sorcellerie' } });
  await demande('POST', `${BASE}/api/choix`, { j: 1, choix: null });
  await jusqua('un choix inconnu vaut « attendre »', () => e1.vu.tour.tour === avant + 2);
  ok('la partie est toujours vivante', e1.vu.tour.fini, '');

  /* ------------------------------------------------------- l ami s absente ------- */

  // Il ferme son couvercle : son flux tombe. Au bout du delai, son heros repasse a la
  // machine — c'est ce que le jeu fait deja en solo — et la descente continue.
  const avantAbsence = e1.vu.tour.tour;
  e2.ferme();
  await dort(300);
  await demande('POST', `${BASE}/api/choix`, { j: 1, choix: { t: 'pas', dx: 1, dy: 0 } });
  await dort(400);
  ok('tant que l absence est fraiche, on attend', e1.vu.tour.tour, avantAbsence);
  const parti = await jusqua('l absent est remplace par la machine', () => e1.vu.tour.tour > avantAbsence, 14000);
  ok('la descente reprend sans lui', parti);

  /* ------------------------------------------------- LE RENDU DE L'AMI ---------- */

  // Le seul endroit ou l'ECRAN du joueur 2 est verifie. `test/arcade.js` joue le donjon
  // local, ou tout vit dans la meme page ; ici on monte le vrai `duo-client.js` sur un
  // faux DOM, on lui donne un vrai bulletin, et on regarde ce que `djDessine` decide.
  {
    const vm = require('vm');
    const fs = require('fs');
    const JEU = path.join(RACINE, 'public', 'jeu');
    // Un contexte 2D qui accepte tout : on ne verifie pas le dessin, on verifie les
    // DECISIONS que le dessin prend au passage.
    const g2d = new Proxy({}, {
      get: (t, k) => (typeof k === 'string'
        && /^(fillStyle|strokeStyle|globalAlpha|lineWidth|font|textAlign|imageSmoothing\w*|globalCompositeOperation|lineCap|lineJoin|filter|shadow\w*|textBaseline|miterLimit)$/.test(k)
        ? '' : () => ({ addColorStop() {} })),
      set: () => true,
    });
    const faux = (w, h) => ({
      clientWidth: w, clientHeight: h, width: w, height: h, getContext: () => g2d,
      classList: { add() {}, remove() {}, toggle() {} }, style: {}, children: [{ style: {} }],
      textContent: '', appendChild() {}, setAttribute() {}, getAttribute() {}, addEventListener() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
    });
    const els = {};
    const page = vm.createContext({
      $: (sel) => (els[sel] = els[sel] || faux(sel === '#djVue' ? 1280 : 100, sel === '#djVue' ? 500 : 40)),
      api: (p) => p, DUO_BASE: '/duo/essai', console,
      window: { devicePixelRatio: 1, addEventListener() {}, URLSearchParams },
      document: { createElement: () => faux(40, 40), querySelector: (sel) => els[sel] },
      location: { search: '' }, URLSearchParams, performance: { now: () => Date.now() },
      atob: (x) => Buffer.from(x, 'base64').toString('binary'),
      requestAnimationFrame: () => 0, setInterval: () => 0, setTimeout: () => 0,
      fetch: () => Promise.reject(new Error('pas de reseau')),
      EventSource: function () { this.addEventListener = () => {}; this.close = () => {}; },
      Date, Math, JSON, Set, Uint8Array, Object,
    });
    for (const f of ['donjon-regles.js', 'donjon-rendu.js', 'duo-client.js']) {
      vm.runInContext(fs.readFileSync(path.join(JEU, f), 'utf8'), page, { filename: f });
    }

    const DUO = require('../lib/duo');
    const partie = {
      graine: 7, etage: 1, tour: 3, journal: [], flottants: [], coups: [], traits: [],
      types: {}, coupe: false, fini: '', descend: false, palier: 1, dernier: 5,
      recrues: {}, solde: '', biome: 'foret', escalier: { x: 40, y: 30 },
      carte: { w: 46, h: 34, mur: new Uint8Array(46 * 34), salles: [] },
      vu: new Uint8Array(46 * 34).fill(1), liquide: new Set(), feux: [], pieges: {},
      acteurs: [
        { k: 'joueur', joueur: 1, pv: 20, pvMax: 20, x: 10, y: 10, num: 25, moves: [], types: ['Electric'], espece: 'pikachu', nom: 'Pikachu', niveau: 5 },
        { k: 'joueur', joueur: 2, pv: 20, pvMax: 20, x: 22, y: 10, num: 891, moves: [], types: ['Fighting'], espece: 'kubfu', nom: 'Wushours', niveau: 5 },
      ],
    };
    // Un tour du vrai cycle : le salon fabrique le bulletin, la page l'applique, l'ecran
    // se dessine — et c'est le dessin qui decide de la coupure.
    const tourDe = (distance, complet) => {
      partie.acteurs[1].x = 10 + distance;
      page.duoApplique(DUO.etat(partie, !!complet), !!complet);
      page.djDessine();
      return page.DJ.coupe;
    };

    ok('le bulletin ne dit pas comment couper l ecran', 'coupe' in DUO.etat(partie, false), false);
    ok('l ecran de l ami se coupe quand les heros s eloignent', tourDe(12, true), true);
    // L'HYSTERESIS : il faut dix cases pour couper, mais on RESTE coupe jusqu'a huit —
    // sinon l'ecran clignote des qu'on marche sur la limite. Elle vit dans la valeur
    // precedente : le bulletin la remettait a zero a chaque tour, et l'ecran de l'ami
    // revenait en vue unique la ou celui du joueur 1 restait separe.
    ok('... et il RESTE coupe a neuf cases', tourDe(9), true);
    ok('... et a huit', tourDe(8), true);
    ok('... mais se recolle quand on se rejoint vraiment', tourDe(7), false);
    ok('... et se recoupe si l on repart', tourDe(12), true);
  }

  /* ------------------------------------------------- le battement RALENTIT ------- */

  // Le battement n'est pas une constante : une demi-seconde quand la voie est libre,
  // DEUX SECONDES des qu'un ennemi approche — c'est le moment ou l'on veut regarder
  // avant de bouger. Ca se verifie sur les regles elles-memes : provoquer une rencontre
  // par le reseau prendrait dix minutes et dependrait du hasard.
  {
    const DUO = require('../lib/duo');
    const ctx = DUO.charge();
    const e = { acteurs: [
      { k: 'joueur', joueur: 1, pv: 20, x: 5, y: 5 },
      { k: 'ennemi', pv: 12, x: 20, y: 20 },
    ] };
    ok('la voie est libre : le battement est court', DUO.delaiLive(ctx, e), 500);
    e.acteurs[1].x = 7; e.acteurs[1].y = 6;
    ok('un ennemi approche : le jeu ralentit', DUO.delaiLive(ctx, e), 2000);
    e.acteurs[1].pv = 0;
    ok('... mais un ennemi a terre ne ralentit plus rien', DUO.delaiLive(ctx, e), 500);
  }

  /* -------------------------------------------------------------- l arret -------- */

  await demande('POST', `${BASE}/api/stop`);
  await jusqua('la fin est annoncee', () => e1.vu.fin);
  ok('le salon dit pourquoi', e1.vu.fin && e1.vu.fin.raison, 'arretee');

  e1.ferme();
  fin();

  /* -------------------------------------------------------------- le compte ------ */

  if (mort) ratees.push(mort);
  if (ratees.length) {
    process.stdout.write(`duo : ${passes} ok, ${ratees.length} RATEES\n`);
    ratees.forEach((r) => process.stdout.write(`  ✗ ${r}\n`));
    process.exit(1);
  }
  process.stdout.write(`duo : ${passes} controles, tout passe\n`);
  process.exit(0);
})().catch((e) => {
  process.stdout.write(`duo : le banc lui-meme a casse — ${e.stack}\n`);
  process.exit(1);
});
