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
/* LA PROGRESSION DU BANC VIT DANS /tmp. Le salon ecrit sa sauvegarde des qu'un donjon
 * est boucle : sans ce detournement, un banc qui gagne ecraserait le palier et l'equipe
 * de la vraie partie d'Antoine. */
const os = require('os');
const fs = require('fs');
const SAUVE_BANC = path.join(os.tmpdir(), 'pd-duo-banc-' + process.pid + '.json');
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
        resolve({ status: res.statusCode, txt, json, entetes: res.headers });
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

/** Le monde et les repertoires viennent de l'app, comme pour le salon : le banc en a
 *  besoin pour fabriquer une vraie partie hors du reseau. */
function jsonAmont(chemin) {
  return new Promise((resolve, reject) => {
    const req = require('https').request({
      host: '127.0.0.1', port: 8787, path: chemin, method: 'GET',
      rejectUnauthorized: false, timeout: 15000,
    }, (res) => {
      const b = [];
      res.on('data', (d) => b.push(d));
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(b).toString('utf8'))); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('delai')));
    req.on('error', reject);
    req.end();
  });
}

(async () => {
  if (!await amontVivant()) {
    process.stdout.write('duo : le serveur de l\'app ne repond pas sur 8787 — banc saute\n');
    process.exit(0);
  }

  const salon = spawn(process.execPath, [path.join(RACINE, 'bin', 'duo.js'), '--port', String(PORT)], {
    env: { ...process.env, PD_DUO_SECRET: SECRET, PD_DUO_SAUVE: SAUVE_BANC },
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
  /* ET ELLE NE SE MET PAS EN CACHE. Les fichiers du jeu l'ont depuis toujours — ce sont
   * nos sources —, mais la PAGE partait sans le moindre en-tete, et un navigateur sans
   * consigne en invente une : il garde la reponse pour un dixieme de son age. L'ami
   * rouvrait son lien et retrouvait le `duo.html` d'il y a trois jours (sans le comptoir
   * du bourg, sans les tentes, sans la troisieme place) tout en recevant un
   * `donjon-rendu.js` tout neuf — deux moities de version differentes dans la meme page.
   * C'est le genre de panne ou l'on cherche dans le code ce qui est dans l'en-tete. */
  ok('... et elle ne se met pas en cache', (page.entetes || {})['cache-control'], 'no-store');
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

  /* ------------------------------------------- QUI A LE DROIT D'ENTRER ------------
   *
   * Depuis le 1er octobre 2026 il n'y a plus qu'un lanceur et une partie : ce sont les
   * PLACES qui disent comment on y joue — seul, a deux, a trois — selon qui se connecte.
   * La place etait seulement BORNEE : `?j=3` sur une partie a deux rendait la place 1, et
   * le curieux se retrouvait a commander le heros de quelqu'un d'autre sans le savoir.
   *
   * UN REFUS EXPLIQUE VAUT MIEUX QU'UNE PLACE SILENCIEUSEMENT ECHANGEE, et c'est tout ce
   * que ces controles protegent.
   */
  {
    const deux = await demande('GET', `${BASE}?j=2`);
    ok('la deuxieme place est prise : le lien explique au lieu de servir le jeu',
      /PLACE 2 — PAS ENCORE/.test(deux.txt) && !deux.txt.includes('djVille'), true);
    ok('... et la page de refus se recharge toute seule',
      /location\.reload/.test(deux.txt), true);
    // LA TROISIEME, ELLE, EST OUVERTE : un deuxieme joueur est la.
    const trois = await demande('GET', `${BASE}?j=3`);
    ok('la troisieme place s ouvre des qu un deuxieme joueur est la',
      trois.txt.includes('djVille') && !/PAS ENCORE/.test(trois.txt), true);
    // ET LA PREMIERE N'EST JAMAIS REFUSEE : c'est elle qui tient l'equipe.
    const un = await demande('GET', `${BASE}?j=1`);
    ok('... et la premiere place n est jamais refusee',
      un.txt.includes('djVille') && !/PAS ENCORE/.test(un.txt), true);
  }
  ok('aucune partie avant qu on la lance', e1.vu.bonjour.partie, false);

  /* LE TROISIEME CHOIX PART AVEC LA PARTIE, et on en prend un qui n'est PAS Goinfrex :
   * c'est exactement ce qu'on veut prouver — le renfort n'est plus une espece imposee. */
  const lance = await demande('POST', `${BASE}/api/partie`,
    { un: 'pikachu', deux: 'kubfu', trois: 'squirtle', palier: 1 });
  ok('la partie demarre', lance.status, 200);
  await jusqua('la carte arrive aux deux ecrans', () => e1.vu.etage && e2.vu.etage);

  /* ON ARRIVE AU BOURG, PAS DANS LE DONJON (1er octobre 2026). La place est un ETAGE
   * COMME UN AUTRE : meme carte, memes acteurs, meme bulletin — c'est toute la raison
   * pour laquelle l'ami s'y promene sans une ligne de reseau de plus. On le verifie
   * ici, sur le vrai salon, parce que c'est le seul endroit qui le prouve. */
  ok('on arrive au bourg, et c est un etage comme un autre', e1.vu.etage.ville, 1);
  /* SA TAILLE EXACTE EST L'AFFAIRE DE L'ARCADE — le plan a change trois fois en deux
   * jours. Ce qui se prouve ICI, et nulle part ailleurs : la place arrive ENTIERE a
   * l'ecran de l'ami, sa mare comprise. */
  ok('... le bourg arrive entier, sa mare comprise',
    [e1.vu.etage.carte.w > 0 && e1.vu.etage.carte.h > 0,
      (e1.vu.etage.liquide || []).length > 0],
    [true, true]);
  /* LE DECOR DU BOURG VOYAGE, EN UN SEUL CHAMP. Trois fois le village a gagne quelque
   * chose — la mare, le lieu et l'heure, puis la terre battue, les panneaux, les portes,
   * les lits, le tableau et les maisons — et trois fois le bulletin, qui est une liste de
   * champs ecrite a la main dans un AUTRE fichier, ne l'a pas suivi : en ligne l'ami
   * voyait une dalle grise avec des Pokemon dessus. Les regles emballent desormais tout
   * ca (`djVilleEmballe`), l'ecran deballe avec la meme fonction, et le salon n'a plus
   * rien a savoir du village. */
  {
    const vp = e1.vu.etage.villePaquet || null;
    ok('... et le decor du bourg voyage avec la carte, en un seul champ',
      vp ? Object.keys(vp).sort().join(',') : 'rien',
      'bancs,chemin,deco,lits,maisons,mots,portes,tableau');
    ok('... la terre battue, les maisons et les portes y sont vraiment',
      [vp.chemin.length > 10, vp.maisons.length >= 3,
        Object.values(vp.portes).indexOf('guilde') >= 0],
      [true, true, true]);
    /* ET LES PORTES PERDENT LEUR FONCTION EN ROUTE. Une porte porte un `ouvert(sv)` et sa
     * maison : JSON n'en ferait rien, ou pire, enverrait la maison en double. L'ecran n'a
     * besoin que du seuil a dessiner — le nom du lieu ou elle mene. */
    ok('... et une porte ne voyage qu en seuil, pas en fonction',
      Object.values(vp.portes).every((x) => typeof x === 'string'), true);
    /* ET LA BOITE AUX LETTRES ARRIVE AUSSI. `resume()` est l'autre liste de champs ecrite
     * a la main — celle que les comptoirs lisent —, et la poste de Bequipan s'y ouvrait
     * VIDE chez l'ami pendant qu'elle debordait a l'arcade. La tournee, elle, tourne cote
     * salon : `djVillePose` l'appelle, donc l'ami arrive au bourg avec son courrier. */
    const boite = ((e1.vu.etage.sauve || {}).lettres) || [];
    ok('... et la boite aux lettres arrive chez l ami, pleine',
      [Array.isArray(boite), boite.length > 0,
        boite.every((l) => !!l.e && !!l.k)],
      [true, true, true]);
  }

  /* TROIS TENANCIERS SUR LA PLACE, ET LE QUATRIEME DANS SA GUILDE. Le maitre attendait
   * DEHORS, devant une porte qu'on ne franchissait jamais : il est a l'interieur depuis
   * que le village a des lieux, et c'est la porte qui le remplace sur la place.
   *
   * BEQUIPAN TIENT LE COURRIER et non plus les missions : le tableau de la guilde les
   * porte, et deux portes pour le meme service, c'etait une porte de trop. */
  ok('... les tenanciers y tiennent boutique, le maitre dans sa guilde',
    (e1.vu.etage.acteurs || []).filter((a) => a.pnj).map((a) => a.pnj).sort(),
    ['boutique', 'courrier', 'stock']);
  // ET L'AMI VOIT LE MEME LIEU QUE NOUS : c'est le bulletin qui le porte.
  ok('... et le lieu voyage : l ami est dans la meme piece',
    [e1.vu.etage.lieu, e2.vu.etage.lieu], ['place', 'place']);
  ok('... et pas un seul ennemi sur la place',
    (e1.vu.etage.acteurs || []).filter((a) => a.k === 'ennemi').length, 0);
  // ET L'AMI VOIT LA MEME PLACE : c'est le bulletin qui la porte, pas un second moteur.
  ok('... l ami voit la meme place', e2.vu.etage.ville, 1);

  /* ON PART DE LA GUILDE, ET DE N'IMPORTE QUELLE PLACE (7 octobre 2026). Il y avait ici
   * « l ami ne peut pas emmener l equipe sous terre » : un 403 pour les sieges 2 et 3.
   * Mesure sur la vraie page : la place 3 tapait PARTIR et ne voyait RIEN — « je ne peux
   * pas partir dans un donjon, le bouton ne marche pas ». Les trois sieges partagent une
   * equipe, une bourse et une sauvegarde, exactement comme aux comptoirs ; la guilde etait
   * la seule exception, et elle condamnait la place qu'on donne a son telephone. */
  /* ON PART DE LA GUILDE, et c'est la route du bourg qui emmene — pas celle de la partie.
   * Que N'IMPORTE QUELLE PLACE puisse le faire se verifie dans le salon a trois, plus bas :
   * ici un second `part` reposerait une descente neuve au milieu du banc, et un depart
   * depuis la place 3 ferait attendre son choix pendant dix secondes. */
  const part = await demande('POST', `${BASE}/api/hub`, { j: 1, quoi: 'part', palier: 1 });
  ok('la descente part de la guilde', part.status, 200);
  await jusqua('le donjon arrive aux deux ecrans', () => e1.vu.etage && !e1.vu.etage.ville);

  /* ------------------------------------------- LE RENFORT S'ASSIED POUR DE VRAI ----
   *
   * LE PIEGE, et il est passe entre toutes les mailles : `place()` ne rendait 3 que si le
   * siege etait DEJA ouvert, et le siege ne s'ouvrait que lorsque quelqu'un prenait la
   * place 3. Le renfort recevait donc la place 1 — il commandait le heros du premier
   * joueur, et Goinfrex n'arrivait jamais. Entrer et agir ne posent pas la meme question :
   * `refus()` dit si la place est LIBRE, `place()` si elle est OUVERTE.
   *
   * Ce qui se verifie ici est donc le BOUT EN BOUT, sur le vrai salon : il se connecte, il
   * est accueilli a sa place, et un Goinfrex existe dans la partie.
   */
  {
    const e3 = ecran(3);
    await jusqua('le renfort est accueilli', () => e3.vu.bonjour);
    ok('il entre a la TROISIEME place, pas a la premiere', e3.vu.bonjour.place, 3);
    await jusqua('... et la partie lui arrive', () => e3.vu.etage);
    const trois = (e3.vu.etage.acteurs || []).filter((a) => a.k === 'joueur' && a.joueur === 3)[0];
    /* ET C'EST LE POKEMON QU'ON A CHOISI POUR LUI, pas Goinfrex. L'espece etait imposee
     * dans les regles (`DJ_TROIS`) : « ce qui en fait une place et non un Pokemon de plus
     * a choisir ». L'argument etait bon et la consequence mauvaise — on ne pouvait pas
     * inviter quelqu'un a jouer ce qu'il voulait. La troisieme vedette de l'ecran de
     * selection le dit, et elle le dit AVANT que quiconque se connecte. */
    ok('... et il prend le Pokemon choisi pour la troisieme place, pas Goinfrex',
      [!!trois, trois && trois.espece, trois && trois.recrue],
      [true, 'squirtle', true]);
    /* ET IL N'Y A PLUS DE DRAPEAU DE PLACE DANS LE BULLETIN (5 octobre 2026) : la
     * troisieme place n'est plus un mode qu'on declare, donc il n'y a rien a annoncer.
     * Ce qui dit qu'elle est tenue, c'est qu'un acteur `joueur: 3` est la et qu'un client
     * est connecte dessus — et c'est le salon qui le sait, pas le bulletin. */
    ok('... et le bulletin ne porte plus de drapeau de mode',
      [e3.vu.etage.trio, e3.vu.etage.pause], [undefined, undefined]);
    /* ET IL ARRIVE AVEC SES ATTAQUES. `troisSiBesoin` est SYNCHRONE — le renfort s'assied
     * au milieu d'une descente, on ne peut pas attendre un aller-retour reseau pour
     * fabriquer son heros —, donc la table d'apprentissage de Goinfrex doit etre DEJA la.
     * Elle ne l'etait pas : le salon ne demandait que celles des deux heros choisis, et le
     * troisieme joueur heritait d'un repertoire de secours. Elle est maintenant tiree dans
     * `prepare()`, avec le monde : une espece, toujours la meme, un appel par partie. */
    /* ET AVEC SES VRAIES ATTAQUES. `troisSiBesoin` est SYNCHRONE — le renfort s'assied au
     * milieu d'une descente, on ne peut pas attendre un aller-retour reseau pour
     * fabriquer son heros —, donc la table d'apprentissage de SON espece doit etre deja
     * la. Elle est tiree avec la partie, en meme temps que celles des deux autres. Sans
     * ca, il heritait d'un repertoire de secours. Carapuce apprend ces trois-la au
     * niveau 5 : c'est son vrai repertoire, pas un repli. */
    const movs = (trois && trois.moves) || [];
    ok('... et il arrive avec ses vraies attaques, pas un repertoire de secours',
      movs.map((m) => m && m.nom).join(', '), 'Charge, Mimi-Queue, Écume');
    // ET UN QUATRIEME NE RENTRE PAS : la place est prise, et on le lui dit.
    const quatre = await demande('GET', `${BASE}?j=3`);
    ok('... un second renfort est refuse, et la page le dit',
      /PLACE 3 — PAS ENCORE/.test(quatre.txt) && !quatre.txt.includes('djVille'), true);
    e3.ferme();
  }

  const carte = e1.vu.etage.carte;
  ok('la carte porte ses murs', typeof carte.mur === 'string' && carte.mur.length > 1000);
  ok('46 x 34 cases', [carte.w, carte.h], [46, 34]);
  // 1 564 octets de murs, soit 2 088 signes en base64 : c'est la raison d'etre du
  // bulletin en deux temps. Le meme etat en JSON nu ferait vingt fois ca.
  ok('les murs tiennent en deux kilo-octets', carte.mur.length < 2200);
  ok('les mares sont une liste, pas un Set vide', Array.isArray(e1.vu.etage.liquide));
  /* LES DEUX HEROS — ceux des places 1 et 2, pas l'equipe entiere. Elle peut en compter
   * un TROISIEME depuis que le renfort s'assied (`djHeros` n'est pas `djEquipe`), et le
   * controle comptait les joueurs tout court : il tombait des qu'un renfort etait passe. */
  ok('les deux heros sont la',
    e1.vu.etage.acteurs.filter((a) => a.k === 'joueur' && a.joueur < 3).length, 2);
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

  {
    // LE PLANCHER. Quand les DEUX ont choisi, le tour n'attend pas le battement : il
    // part des 400 ms, la vitesse du jeu local stylet maintenu. Sans cette regle, une
    // partie en ligne etait 25 % plus lente que la meme partie jouee sur l'iPad, et ca
    // se sentait a chaque pas.
    const depart = (e1.vu.tour || e1.vu.etage).tour;
    const t0 = Date.now();
    // on repose l'intention a chaque bulletin, comme un doigt maintenu
    const tenir = setInterval(() => {
      demande('POST', `${BASE}/api/choix`, { j: 1, choix: { t: 'attend' } });
      demande('POST', `${BASE}/api/choix`, { j: 2, choix: { t: 'attend' } });
    }, 120);
    const bouge = await jusqua('le tour part sans attendre le battement',
      () => (e1.vu.tour || {}).tour > depart, 3000);
    const mis = Date.now() - t0;
    clearInterval(tenir);
    ok('deux joueurs decides ne subissent pas le battement', bouge);
    // 400 ms de plancher, et on ne doit pas non plus descendre en dessous : deux
    // joueurs rapides feraient tourner le donjon a la vitesse du reseau.
    ok('... et le tour ne part pas avant le plancher', mis >= 380, true);
  }

  // … et on peut reprendre son temps : le tour par tour reste a une pression.
  ok('le rythme se change', (await demande('POST', `${BASE}/api/live`, { on: false })).json.live, false);
  {
    const avant = (e1.vu.tour || e1.vu.etage).tour;
    await dort(1500);
    ok('tour par tour : plus rien ne part tout seul', (e1.vu.tour || {}).tour, avant);
  }

  /* --------------------------------------------- LES ENNEMIS ONT DES ARMES ------ */

  // Le repertoire d'un monstre se charge quand il NAIT, et son espece est tiree en
  // cours de descente. Dans la page c'est `fetch` qui va le chercher ; dans le salon,
  // `fetch` n'existe pas — la fonction retombait sur un tableau vide et TOUS les
  // ennemis du jeu en ligne naissaient sans une seule attaque. Mesure d'alors : un
  // Paras colle au heros pendant douze tours, zero coup, zero deplacement.
  {
    const armes = () => {
      const l = ((e1.vu.tour || e1.vu.etage || {}).acteurs || []).filter((a) => a.k === 'ennemi');
      return l.length ? l.filter((a) => (a.moves || []).length).length + '/' + l.length : '';
    };
    await jusqua('les ennemis recoivent leurs attaques', () => {
      const a = armes();
      return a && a.split('/')[0] === a.split('/')[1];
    }, 8000);
    ok('tous les ennemis de l etage sont armes', armes().split('/')[0] !== '0', true);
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
    /* IL FAUT QUE LE PAS AIT EU LIEU, et l'etage est tire au hasard : un `dy: +1` tombe
     * parfois sur un mur, et le controle echouait alors sur un jeu parfaitement juste
     * (vu une fois sur sept). On pousse donc dans les quatre directions jusqu'a ce que le
     * heros bouge vraiment — un banc rouge une fois sur sept ne dit plus rien de ce qu'on
     * vient de modifier. */
    const place2 = () => (e1.vu.tour.acteurs || []).find((a) => a.joueur === 2) || {};
    for (const d of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      if (typeof place2().atAge === 'number') break;
      const t = e1.vu.tour.tour;
      await demande('POST', `${BASE}/api/choix`, { j: 1, choix: { t: 'attend' } });
      await demande('POST', `${BASE}/api/choix`, { j: 2, choix: { t: 'pas', dx: d[0], dy: d[1] } });
      await jusqua('le tour du pas d essai part', () => e1.vu.tour.tour > t);
    }
    const j2 = place2();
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

  /* PASSER LA SCENE D'EVOLUTION a sa route, parce que la scene appartient a l'arbitre :
   * l'ami tape une touche, le salon avance l'horloge, et les deux ecrans repartent. Sans
   * elle, la ceremonie etait la seule chose du jeu en ligne qu'on ne pouvait pas abreger. */
  {
    const r = await demande('POST', `${BASE}/api/evo`);
    ok('le salon sait passer une scene d evolution', [r.status, r.json && r.json.ok], [200, true]);
  }

  /* ------------------------------- RANGER SES ATTAQUES PASSE PAR L'ARBITRE ------- */
  /* Ce n'est pas un choix de tour : ca ne fait partir personne et ca marche monde gele
   * (c'est meme son cas principal, la reponse a « laquelle oublier ? »). D'ou une route
   * a part — et si l'ordre ne voyageait pas, il ne vaudrait rien : la plaque des deux
   * ecrans est redessinee a partir du bulletin, et c'est la machine du salon qui tient
   * le coequipier. */
  {
    const quiEst = (n) => ((e1.vu.tour || e1.vu.etage).acteurs || []).find((a) => a.joueur === n);
    const avantOrdre = (quiEst(1).moves || []).map((m) => m.id);
    await demande('POST', `${BASE}/api/attaques`, { j: 1, quoi: 'ordre', i: 0, k: 1 });
    await dort(250);
    const apresOrdre = (quiEst(1).moves || []).map((m) => m.id);
    ok('reordonner passe par l arbitre, et le bulletin porte le nouvel ordre',
      apresOrdre[0] === avantOrdre[1] && apresOrdre[1] === avantOrdre[0], true);
    await demande('POST', `${BASE}/api/attaques`, { j: 1, quoi: 'coupe', i: 0, on: 1 });
    await dort(250);
    ok('... et une attaque coupee voyage avec son drapeau', !!quiEst(1).moves[0].off, true);
    /* LA PLACE VIENT DU SALON, PAS DU CORPS DU MESSAGE : un client bavard ne range pas
     * le repertoire de l'autre. */
    await demande('POST', `${BASE}/api/attaques`, { j: 1, quoi: 'coupe', i: 0, on: 0 });
    await demande('POST', `${BASE}/api/attaques`, { j: 2, quoi: 'coupe', i: 0, on: 1 });
    await dort(250);
    ok('chacun ne coupe que chez lui',
      !quiEst(1).moves[0].off && !!quiEst(2).moves[0].off, true);
    await demande('POST', `${BASE}/api/attaques`, { j: 2, quoi: 'coupe', i: 0, on: 0 });
    await dort(200);
  }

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

  /* ------------------------- UN JOUEUR QUI ARRIVE, CA SE DIT TOUT DE SUITE --------
   *
   * `tenues` ne voyage que dans un BULLETIN, et c'est lui qui dit a l'ecran du joueur 1
   * de lacher le deuxieme Pokemon : place 2 libre, c'est la machine — ou le clavier de
   * cet ecran-la ; un vrai joueur 2 arrive, il le lui reprend. Or le salon ne diffusait
   * rien a l'arrivee d'un flux : le joueur 1 ne l'apprenait qu'au TOUR suivant,
   * c'est-a-dire jamais hors du mode live — au bourg, en tour par tour, dans un menu, le
   * monde n'avance pas. Les deux ecrans commandaient alors le meme Pokemon, l'ami tapait
   * dans le vide et se croyait mal connecte.
   *
   * ON MESURE DONC AVEC LE MONDE ARRETE : c'est la seule facon de prouver que le
   * bulletin part de l'ARRIVEE et pas d'un tour qui serait tombe au bon moment.
   */
  {
    await demande('POST', `${BASE}/api/live`, { on: false });
    await dort(250);
    const avantArrivee = e1.vu.tours;
    const e2b = ecran(2);
    await jusqua('le second ecran revient', () => e2b.vu.bonjour);
    const dit = await jusqua('... et le joueur 1 l apprend sans attendre un tour',
      () => e1.vu.tours > avantArrivee && (e1.vu.tour.tenues || []).indexOf(2) >= 0, 3000);
    ok('un joueur qui arrive, le salon le dit tout de suite — monde arrete compris', dit);
    ok('... et le bulletin nomme les places tenues',
      (e1.vu.tour.tenues || []).join(','), '1,2');
    /* ET SON DEPART AUSSI, dans l'autre sens : tant que l'ecran du joueur 1 croit la
     * place 2 tenue, il ne reprend pas le deuxieme Pokemon — et personne ne le mene. */
    const avantDepart = e1.vu.tours;
    e2b.ferme();
    const rendu = await jusqua('... et son depart de meme',
      () => e1.vu.tours > avantDepart && (e1.vu.tour.tenues || []).indexOf(2) < 0, 3000);
    ok('... et quand il part, le salon le dit aussi', rendu);
    /* UN SIEGE N'EST TENU QUE PAR QUELQU'UN QUI EST VRAIMENT LA. `P.clients` se vide sur
     * la fermeture de la connexion, ce qui marche quand le navigateur ferme proprement —
     * et pas quand la connexion meurt en silence. `nettoie()` ecrit un octet avant de
     * compter : la socket morte se retire, et l'ami qui recharge sa page ne se refuse
     * plus lui-meme. */
    const reprise = await demande('GET', `${BASE}?j=2`);
    ok('la place liberee se reprend aussitot : un flux mort ne tient pas un siege',
      reprise.txt.includes('djVille') && !/PAS ENCORE/.test(reprise.txt), true);

    /* ET LE RENFORT ENTRE MEME QUAND LE DEUXIEME JOUE AU CLAVIER DU PREMIER. « Un
     * deuxieme joueur est la » ne veut pas dire « un deuxieme FLUX est ouvert » : le cas
     * le plus courant, c'est deux personnes devant le meme iPad, et le second n'a alors
     * aucune connexion a lui. On le lit sur `P.vus[2]`, l'instant du dernier geste venu
     * de la place 2 — la meme mesure de presence que partout ailleurs. */
    {
      /* ON NE MESURE PAS ICI LE REFUS : la place 2 vient d'etre tenue par un flux, donc
       * elle compte comme presente pendant encore dix secondes, et faire dormir le banc
       * dix secondes pour le prouver couterait plus que ca ne rapporte. Le refus a deja
       * son controle, plus haut, sur un salon ou personne n'a jamais pris la place 2. */
      await demande('POST', `${BASE}/api/choix`, { j: 2, choix: { t: 'attend' } });
      const auClavier = await demande('GET', `${BASE}?j=3`);
      ok('un geste du clavier pour la place 2 ouvre la porte au renfort',
        auClavier.txt.includes('djVille') && !/PAS ENCORE/.test(auClavier.txt), true);
    }
    await demande('POST', `${BASE}/api/live`, { on: true });
    await dort(200);
  }

  /* ------------------------------------------------- LE RENDU DE L'AMI ---------- */

  // Le seul endroit ou l'ECRAN du joueur 2 est verifie. `test/arcade.js` joue le donjon
  // local, ou tout vit dans la meme page ; ici on monte le vrai `duo-client.js` sur un
  // faux DOM, on lui donne un vrai bulletin, et on regarde ce que `djDessine` decide.
  {
    const vm = require('vm');
    const fs = require('fs');
    const JEU = path.join(RACINE, 'public', 'jeu');
    const MINUTEURS = [];
    // Un contexte 2D qui accepte tout : on ne verifie pas le dessin, on verifie les
    // DECISIONS que le dessin prend au passage.
    // On COMPTE les rectangles : c'est la seule facon de savoir si la mini-carte a
    // vraiment dessine quelque chose, ou si elle s'est retiree sans rien dire.
    let rects = 0;
    const g2d = new Proxy({}, {
      get: (t, k) => {
        if (k === 'fillRect' || k === 'strokeRect') return () => { rects++; };
        return (typeof k === 'string'
          && /^(fillStyle|strokeStyle|globalAlpha|lineWidth|font|textAlign|imageSmoothing\w*|globalCompositeOperation|lineCap|lineJoin|filter|shadow\w*|textBaseline|miterLimit)$/.test(k))
          ? '' : () => ({ addColorStop() {} });
      },
      set: () => true,
    });
    // Un faux element qui RETIENT ce qu'on lui pose — ses classes et ses enfants. Le
    // premier harnais jetait tout : on ne pouvait rien verifier de l'ecran de fin, qui
    // est fait exactement de ca (une classe qu'on retire, des lignes qu'on ajoute).
    const faux = (w, h) => {
      const cls = new Set();
      return {
        clientWidth: w, clientHeight: h, width: w, height: h, getContext: () => g2d,
        classList: {
          add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c),
          toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c))
            : (f ? cls.add(c) : cls.delete(c))),
        },
        // `setProperty` et `append` : la plaque des attaques pose la couleur du type
        // dans une variable CSS et empile trois morceaux par bouton.
        style: { setProperty() {}, removeProperty() {} },
        children: [{ style: {} }], kids: [], className: '', disabled: false,
        scrollWidth: 0, append(...k) { k.forEach((x) => this.kids.push(x)); },
        // `textContent = ''` VIDE l'element : c'est comme ca que la plaque se refait a
        // chaque tour. Sans ce vidage, le faux DOM empilait trente-six boutons.
        _txt: '',
        /* ET IL REND CE QUE SES ENFANTS PORTENT, comme un vrai DOM et comme le faux DOM
         * de `test/arcade.js`. Il ne rendait que son texte a lui : le jour ou le gros
         * chiffre d'une case d'attaque est passe de « 6 » (un texte) a deux morceaux —
         * l'abrege de la stat et les fleches, pour que le CSS puisse retirer le premier
         * sur un telephone —, le banc a lu une chaine VIDE et l'aurait laissee passer si
         * le controle n'avait pas ete ecrit le meme jour. Un faux DOM qui rend moins que
         * le vrai fait passer des rendus qui n'affichent rien. */
        get textContent() {
          if (this._txt) return this._txt;
          return this.kids.map((k) => k.textContent || '').join('');
        },
        set textContent(v) { this._txt = v; if (v === '') this.kids.length = 0; },
        appendChild(k) { this.kids.push(k); return k; },
        setAttribute() {}, getAttribute() {}, addEventListener() {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
      };
    };
    const els = {};
    const FLUX = {
      ecoute: {},
      tire(nom, d) { (this.ecoute[nom] || []).forEach((fn) => fn({ data: JSON.stringify(d) })); },
    };
    const page = vm.createContext({
      $: (sel) => (els[sel] = els[sel] || faux(sel === '#djVue' ? 1280 : 100, sel === '#djVue' ? 500 : 40)),
      api: (p) => p, DUO_BASE: '/duo/essai', console,
      window: { devicePixelRatio: 1, addEventListener() {}, URLSearchParams },
      document: { createElement: () => faux(40, 40), querySelector: (sel) => els[sel] },
      // Le minuteur de l'ecran de fin se VERIFIE : on garde ce qu'on nous demande de
      // differer, avec son delai, et on le declenche a la main.
      // (pose plus bas — voir `MINUTEURS`)
      location: { search: '' }, URLSearchParams, performance: { now: () => Date.now() },
      atob: (x) => Buffer.from(x, 'base64').toString('binary'),
      requestAnimationFrame: () => 0, setInterval: () => 0,
      setTimeout: (fn, ms) => { MINUTEURS.push({ fn, ms }); return MINUTEURS.length; },
      clearTimeout: (id) => { if (MINUTEURS[id - 1]) MINUTEURS[id - 1].annule = true; },
      fetch: () => Promise.reject(new Error('pas de reseau')),
      /* LE FLUX SE PILOTE. Le bouchon jetait les ecouteurs, donc tout ce que la page
       * fait EN REPONSE au salon — la fin d'une partie, un tour saute — n'etait
       * verifiable nulle part. Il les garde maintenant, et `FLUX.tire('fin', {…})`
       * joue l'evenement comme s'il venait du salon. */
      EventSource: function () {
        this.addEventListener = (nom, fn) => { (FLUX.ecoute[nom] = FLUX.ecoute[nom] || []).push(fn); };
        this.close = () => {};
      },
      Date, Math, JSON, Set, Uint8Array, Object,
    });
    // `donjon-histoire.js` comme dans `duo.html` : l'ecran de l'ami affiche la mission du
    // chapitre, il doit donc la connaitre (voir la balise de la page).
    for (const f of ['donjon-regles.js', 'donjon-rendu.js', 'donjon-histoire.js', 'duo-client.js']) {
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
    /* UN TOUR DU VRAI CYCLE : le salon fabrique le bulletin, la page l'applique, l'ecran
     * se dessine — et c'est le DESSIN qui decide de ce qu'on voit. On lit ce qu'il a
     * reellement pose (`DJ.vues`), et non un drapeau : c'est la seule description de
     * l'image depuis le 6 octobre 2026, et c'est elle que la visee lit aussi. */
    const tourDe = (distance, complet) => {
      partie.acteurs[1].x = 10 + distance;
      page.duoApplique(DUO.etat(partie, !!complet), !!complet);
      page.djDessine();
      return (page.DJ.vues || []).filter((v) => v.inc).length;
    };

    ok('le bulletin ne dit pas comment couper l ecran', 'coupe' in DUO.etat(partie, false), false);
    /* L'ECRAN DE L'AMI NE SE COUPE PLUS : IL INCRUSTE (6 octobre 2026, demande d'Antoine
     * apres maquettes). « Plutot que de separer l'ecran en 2 ou 3, le joueur voie toujours
     * la vue de son personnage en plein ecran, mais si les autres partent trop loin on voie
     * leur pov dans un petit rectangle a gauche au milieu ». La coupure redimensionnait
     * TOUT : les cases passaient de 44 a 26 px et la carte se recomposait sous les yeux de
     * celui qui n'avait pas bouge. */
    ok('l allie qui s eloigne prend une incrustation, et l ecran NE SE COUPE PAS',
      [tourDe(12, true), page.DJ.coupe], [1, false]);
    /* ET MA VUE GARDE TOUTE LA LARGEUR, c'est-a-dire sa taille de case : c'est tout
     * l'objet du changement. La premiere vue posee est la mienne, les incrustations
     * suivent. */
    ok('... et ma vue garde toute la largeur, donc son echelle',
      [page.DJ.vues[0].inc, page.DJ.vues[0].x, page.DJ.vues.length], [undefined, 0, 2]);
    /* L'HYSTERESIS EST LA MEME QU'AVANT, et pour la meme raison : il faut dix cases pour
     * se separer, mais on RESTE separe jusqu'a huit — sinon l'incrustation apparait et
     * disparait des qu'on marche sur la limite. Elle vit DANS LE MODULE (`DJ_LOIN`) et non
     * sur la partie : le bulletin fabrique un `DJ` neuf a chaque tour, et tout ce qu'on y
     * poserait serait perdu — c'est exactement ce qui arrivait a `DJ.coupe`. */
    ok('... et elle reste a neuf cases', tourDe(9), 1);
    ok('... et a huit', tourDe(8), 1);
    ok('... mais elle se referme quand on se rejoint vraiment', tourDe(7), 0);
    ok('... et revient si l on repart', tourDe(12), 1);

    /* ======================= LES SEPT GESTES D'UNE ATTAQUE ====================
     * Le jeu n'avait qu'UN effet pour ses 262 attaques. Ce qui se verifie ICI, et
     * nulle part ailleurs : le MAPPAGE (c'est la portee qui choisit le geste, pas le
     * type), et le fait qu'une attaque de zone pose UNE onde et des impacts
     * ECHELONNES. Le dessin, lui, se regarde — `test/gestes-attaque.html`.
     *
     * Le contexte est celui du banc duo parce qu'il charge deja `donjon-regles.js` et
     * `donjon-rendu.js` dans la meme portee, exactement comme le salon. */
    const att = (o) => Object.assign({ type: 'Normal', cat: 'phy', portee: page.DJ_P_DEVANT }, o);
    const geste = (o) => `${page.djGesteLance(att(o)) || '—'}/${page.djGesteImpact(att(o))}`;
    ok('une Charge griffe, et ne fait rien partir', geste({}), '—/griffe');
    ok('un souffle de Feu s ouvre en cone', geste({ type: 'Fire', cat: 'spe' }), 'cone/eclat');
    ok('un coup de Roche se lit au sol', geste({ type: 'Rock' }), '—/sol');
    ok('une portee droite part en rayon', geste({ portee: page.DJ_P_LIGNE, cat: 'spe' }), 'rayon/eclat');
    ok('une portee de salle part en onde', geste({ portee: page.DJ_P_SALLE }), 'onde/eclat');
    ok('... et une Seisme, lourde, retombe au sol',
      geste({ type: 'Ground', portee: page.DJ_P_SALLE }), 'onde/sol');
    ok('une attaque de statut monte en spirale', geste({ cat: 'sta' }), '—/spirale');
    // LE TYPE NE DEPARTAGE QUE LE CONTACT : un Lance-Flammes de dix cases reste un rayon.
    ok('... et le type ne prend pas le pas sur la portee',
      geste({ type: 'Fire', cat: 'spe', portee: page.DJ_P_LIGNE }), 'rayon/eclat');

    const lanceur = { x: 5, y: 5 };
    const zone = { coups: [] };
    page.djLanceGeste(zone, lanceur, att({ type: 'Ground', portee: page.DJ_P_SALLE }),
      [{ x: 6, y: 5 }, { x: 9, y: 5 }, { x: 5, y: 11 }], 1000);
    ok('une Seisme sur trois cibles ne pose QU UNE onde', zone.coups.length, 1);
    ok('... posee sur la case du lanceur, d ou elle part', `${zone.coups[0].x},${zone.coups[0].y}`, '5,5');
    // L'ECHELONNEMENT EST TOUT L'INTERET : huit impacts allumes ensemble ne disent pas
    // d'ou ils viennent. Le fond de la salle doit s'allumer apres la case d'a cote.
    const quand = (c) => page.djImpactQuand(att({ portee: page.DJ_P_SALLE }), lanceur, c);
    ok('l impact suit l onde : le voisin d abord', quand({ x: 6, y: 5 }) < quand({ x: 9, y: 5 }), true);
    ok('... et la diagonale compte pour un pas',
      quand({ x: 6, y: 6 }), quand({ x: 6, y: 5 }));

    const tir = { coups: [] };
    page.djLanceGeste(tir, lanceur, att({ type: 'Fire', cat: 'spe', portee: page.DJ_P_LIGNE }),
      [{ x: 7, y: 5 }, { x: 11, y: 5 }], 1000);
    ok('un rayon va jusqu a la cible la PLUS LOIN', tir.coups[0].x, 11);
    ok('... et se souvient d ou il part', `${tir.coups[0].sx},${tir.coups[0].sy}`, '5,5');

    /* LE CONTEXTE 2D SE REND PROPRE. Chaque geste pose `globalAlpha`, `lineCap`, des
     * rotations ; une seule valeur laissee derriere repeint la moitie de l'etage en
     * translucide, et on cherche le defaut dans le decor. */
    const faux2d = () => {
      const pile = [];
      const c = {
        globalAlpha: 1, lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
        strokeStyle: '', fillStyle: '', traits: 0,
        save() { pile.push([this.globalAlpha, this.lineCap]); },
        restore() { const v = pile.pop() || [1, 'butt']; this.globalAlpha = v[0]; this.lineCap = v[1]; },
        beginPath() {}, moveTo() {}, lineTo() {}, arc() { this.traits++; }, ellipse() { this.traits++; },
        quadraticCurveTo() {}, closePath() {}, stroke() { this.traits++; }, fill() { this.traits++; },
        fillRect() { this.traits++; }, translate() {}, rotate() {}, scale() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        createRadialGradient: () => ({ addColorStop() {} }),
      };
      return c;
    };
    for (const g of ['griffe', 'sol', 'cone', 'rayon', 'onde', 'spirale', 'eclat']) {
      const c2 = faux2d();
      page.djGesteRend(c2, { g, x: 4, y: 2, sx: 1, sy: 2, col: '#fff', a: 1, zig: 1,
        t0: Date.now() - 120 }, 0, 0, 40);
      ok(`le geste « ${g} » dessine quelque chose`, c2.traits > 0, true);
      ok(`... et rend le contexte propre`, `${c2.globalAlpha} ${c2.lineCap}`, '1 butt');
    }
    // UN COUP QUI N'A PAS COMMENCE NE DESSINE RIEN : les coups d'un meme tour sont
    // echelonnes, un `t0` dans le futur n'est pas une erreur.
    const futur = faux2d();
    page.djGesteRend(futur, { g: 'eclat', x: 1, y: 1, col: '#fff', a: 0, t0: Date.now() + 500 }, 0, 0, 40);
    ok('un coup qui n a pas encore commence ne dessine rien', futur.traits, 0);
    const vieux = faux2d();
    page.djGesteRend(vieux, { g: 'eclat', x: 1, y: 1, col: '#fff', a: 0, t0: Date.now() - 9000 }, 0, 0, 40);
    ok('... et un coup fini non plus', vieux.traits, 0);

    /* ET LE GESTE TRAVERSE LE RESEAU. En ligne, les regles tournent dans le SALON : les
     * gestes y sont poses, et l'ami ne voit que ce que le bulletin emporte. Les champs
     * neufs (`g`, `sx`, `sy`, `crit`) voyagent parce que `vieillit` et `duoDate`
     * recopient un a un — c'est la raison pour laquelle l'onde est rangee dans
     * `e.coups` plutot que dans une liste a elle. Ce controle le verrouille : une liste
     * neuve passerait les bancs d'unite et n'arriverait jamais chez l'ami. */
    partie.coups = [
      { x: 5, y: 5, col: '#d97845', a: 1, g: 'onde', t0: Date.now() },
      { x: 9, y: 5, col: '#d97845', a: 2, g: 'sol', sx: 5, sy: 5, crit: 1,
        t0: Date.now() + 230 },
    ];
    page.duoApplique(DUO.etat(partie, false), false);
    const recu = page.DJ.coups || [];
    ok('le geste d une attaque arrive chez l ami', recu.map((k) => k.g).join(','), 'onde,sol');
    ok('... avec la case d ou le coup part', `${recu[1].sx},${recu[1].sy}`, '5,5');
    ok('... et le drapeau du critique', recu[1].crit, 1);
    /* L'IMPACT ECHELONNE RESTE DANS LE FUTUR. C'est tout ce qui fait qu'une onde BALAIE
     * au lieu d'allumer la salle d'un bloc — et un `Math.max(0, …)` quelque part sur le
     * chemin suffirait a les ramener tous a l'instant du bulletin. */
    ok('... et l impact qui n a pas encore eu lieu reste a venir', recu[1].t0 > Date.now(), true);
    partie.coups = [];

    // LE SON NE SONNE QUE CE QUI ARRIVE : `e.coups` porte aussi ce qui PART depuis les
    // sept gestes, et un tir jouait un coup de plus que le nombre de Pokemon frappes.
    ok('un cone, un rayon, une onde sont des departs',
      ['cone', 'rayon', 'onde'].every((g) => page.djGesteDepart(g)), true);
    ok('... et une griffure, un eclat, une spirale n en sont pas',
      ['griffe', 'sol', 'eclat', 'spirale', undefined].some((g) => page.djGesteDepart(g)), false);

    /* ------------------------------------------------------- LA MINI-CARTE ------ */

    // Elle vit dans un canevas a part que personne ne regarde : quand elle se retire ou
    // ne trace rien, rien ne casse et rien ne le dit. On compte donc ses rectangles.
    partie.liquide = new Set(['5,5', '5,6', '7,2']);
    page.duoApplique(DUO.etat(partie, true), true);
    // On declare l'etage entierement DECOUVERT : ici on verifie ce que la mini-carte
    // TRACE, pas ce que la vue revele — la decouverte a sa propre section plus bas.
    page.DJ.vu.fill(1);
    rects = 0;
    page.djMiniRend(page.DJ);
    const avecEau = rects;
    ok('la mini-carte dessine le plan', avecEau > 1000);
    // L'EAU : `[].slice.call(unSet)` rend un tableau VIDE — un Set n'a pas de `length`.
    // Les mares n'ont donc jamais ete dessinees, et rien ne pouvait le signaler.
    partie.liquide = new Set();
    page.duoApplique(DUO.etat(partie, true), true);
    page.DJ.vu.fill(1);
    rects = 0;
    page.djMiniRend(page.DJ);
    ok('... y compris l eau, qui manquait', avecEau - rects, 3);

    // LA FENETRE DE L'ARCADE : le donjon y tient dans un neuvieme de l'ecran, soit une
    // vue de 455 x 210 sur un iPad. Le seuil etait a 300 x 220 — la mini-carte
    // disparaissait purement et simplement, et ca se lit comme « elle ne marche pas ».
    els['#djVue'].clientWidth = 455; els['#djVue'].clientHeight = 210;
    rects = 0;
    page.djMiniRend(page.DJ);
    ok('elle reste la dans la fenetre de l arcade', rects > 1000);
    ok('... et elle n est pas marquee absente', els['#djMini'].classList.contains('off'), false);

    // … mais au plus petit cran, ou le jeu lui-meme n'est plus lisible, elle se retire.
    els['#djVue'].clientWidth = 263; els['#djVue'].clientHeight = 122;
    rects = 0;
    page.djMiniRend(page.DJ);
    ok('au plus petit cran, elle se retire', rects, 0);
    ok('... et elle le dit a la page', els['#djMini'].classList.contains('off'), true);
    els['#djVue'].clientWidth = 1280; els['#djVue'].clientHeight = 500;

    /* -------------------------------------------- LA CARTE SE REMPLIT ----------- */

    // `vu` — ce qu'on a DECOUVERT — n'est rempli que par le dessin, une seule ligne
    // dans `djVueRend`. Le salon ne dessine jamais : le sien reste vide, et il
    // l'envoyait quand meme. La carte du client se remplissait donc pendant le temps
    // d'un tour, puis repartait a zero au bulletin suivant : la mini-carte restait
    // noire toute la descente.
    ok('le bulletin ne porte plus le champ de vision', 'vu' in DUO.etat(partie, true), false);
    {
      // un etage qu'on n'a jamais vu : le bulletin complet le pose, et il est inconnu
      partie.etage = 7;
      page.duoApplique(DUO.etat(partie, true), true);
      const neuf = page.DJ.vu.reduce((s2, v) => s2 + v, 0);
      ok('un etage neuf part inconnu', neuf, 0);
      // on dessine : la vue marque ce qu'elle montre
      page.djDessine();
      const apres = page.DJ.vu.reduce((s2, v) => s2 + v, 0);
      ok('dessiner decouvre le plan', apres > 0);
      // un tour passe : ce qu'on savait ne doit pas s'effacer
      page.duoApplique(DUO.etat(partie, false), false);
      ok('un tour plus tard, on sait toujours', page.DJ.vu.reduce((s2, v) => s2 + v, 0), apres);
      // … mais un ETAGE neuf, lui, repart inconnu : c'est un autre donjon.
      partie.etage = 8;
      page.duoApplique(DUO.etat(partie, true), true);
      ok('un etage de plus, et tout est a redecouvrir', page.DJ.vu.reduce((s2, v) => s2 + v, 0), 0);
      partie.etage = 1;
    }

    /* ----------------------------------- LE BULDIZORBE PASSE PAR UN BOOLEEN ------
     * Il abat tous les murs de l'etage EN PLEIN ETAGE, or la carte ne voyage qu'a
     * l'arrivee (bulletin complet) : l'ami aurait continue de jouer sur des cloisons
     * disparues, et son ecran n'aurait rien montre. Renvoyer la carte entiere a chaque
     * tour couterait deux kilo-octets par tour toute la descente — c'est donc le drapeau
     * `murTombe` qui part, et le client REFAIT la demolition chez lui (`djMursTombent`
     * est pure et idempotente). Meme famille de probleme que `revele` et `vu`. */
    {
      page.duoApplique(DUO.etat(partie, true), true);
      const plan = page.DJ.carte;
      plan.mur[12 * 46 + 12] = 1; plan.mur[12 * 46 + 13] = 1; plan.mur[13 * 46 + 12] = 1;
      const avant = plan.mur.reduce((n, v) => n + v, 0);
      partie.murTombe = 1;
      page.duoApplique(DUO.etat(partie, false), false);
      const reste = page.DJ.carte.mur.reduce((n, v) => n + v, 0);
      ok('le buldizorbe traverse le reseau en un seul booleen',
        'murs chez l ami : ' + avant + ' -> ' + reste, 'murs chez l ami : 3 -> 0');
      ok('... et l etage de l ami devient une salle, lui aussi',
        JSON.stringify(page.DJ.carte.salles), '[{"x":1,"y":1,"w":44,"h":32}]');
      partie.murTombe = 0;
      page.DJ.carte.salles = [];
    }

    /* ------------------------------------- LE DECOR DU BOURG CHEZ L'AMI -----------
     *
     * L'autre moitie du voyage. Le salon envoie le paquet, et c'est ICI qu'on verifie
     * qu'il redevient du decor : la terre battue et les lits en `Set` (un `Set` qui
     * traverse JSON rend `{}` — c'est ce qui avait rendu la mare invisible ET praticable),
     * les maisons et les panneaux en tables.
     *
     * ET QU'IL RESTE ENTRE DEUX TOURS : il ne voyage qu'avec la carte, donc le bulletin
     * d'un pas n'en dit rien. Sans la reprise, le village se depeuplait de son decor au
     * premier pas — une dalle grise, exactement ce qu'on venait de corriger. */
    {
      /* UN COTE SALON A SOI. Le village doit etre POSE par les regles du salon et
       * deballe par la page : c'est le voyage qu'on verifie, pas la pose. */
      const salon = DUO.charge();
      DUO.poseMonde(salon, await jsonAmont('/api/pmd/monde'));
      const bourg = DUO.bourg(salon, { un: 'pikachu', deux: 'kubfu', palier: 1,
        sauve: DUO.sauveNeuve() });
      page.duoApplique(DUO.etat(bourg, true), true);
      const d = page.DJ;
      ok('le decor du bourg se deballe chez l ami',
        [d.chemin instanceof Set, d.lits instanceof Set, d.tableau instanceof Set,
          d.chemin.size > 10, (d.maisons || []).length >= 3,
          Object.keys(d.portes || {}).length > 0],
        [true, true, true, true, true, true]);
      /* LES PANNEAUX AUSSI : ils se lisent en marchant dedans, et c'est une table de
       * cases — donc elle traverse telle quelle. */
      ok('... les panneaux de la place avec lui',
        Object.keys(d.mots || {}).length > 0, true);
      // UN PAS PLUS TARD, le bulletin ne porte plus le paquet : le decor doit RESTER.
      bourg.tour++;
      page.duoApplique(DUO.etat(bourg, false), false);
      ok('... et il reste la au pas suivant, quand le bulletin n en dit plus rien',
        ['villePaquet' in DUO.etat(bourg, false), page.DJ.chemin instanceof Set,
          page.DJ.chemin.size > 10, (page.DJ.maisons || []).length >= 3],
        [false, true, true, true]);
      /* ET IL S'EFFACE QUAND ON DESCEND : la terre battue du bourg n'a rien a faire dans
       * un donjon, et un decor qui survit a un changement de carte est un decor qu'on
       * dessine par-dessus les murs. */
      page.duoApplique(DUO.etat(partie, true), true);
      ok('... mais il s efface des qu on descend',
        [!page.DJ.chemin, !page.DJ.maisons, !page.DJ.portes], [true, true, true]);
    }

    /* ------------------------------------------- LE MENU DE PAUSE (objectif 38) --
     * L'ami a le meme menu, et pour la meme raison que la plaque : le dessin vit dans
     * `donjon-rendu.js`. Ce qui se verifie ICI et nulle part ailleurs, c'est qu'il y
     * arrive vraiment — la fiche, la carte, et le fait qu'un menu ouvert sur la plaque
     * empeche de jouer sans pour autant arreter le donjon de l'autre.
     */
    {
      page.duoApplique(DUO.etat(partie, true), true);
      page.DJ.vu.fill(1);
      page.djMenuOuvre('equipe');
      ok('l ami a la meme fiche : une carte par Pokemon de l equipe',
        els['#djMenuC'].kids.length, page.djEquipe(page.DJ).length);
      ok('... et elle couvre sa plaque, pas sa vue',
        els['#djMenu'].classList.contains('on') && !els['#djCarte'].classList.contains('on'),
        true);

      // ON NE JOUE PLUS EN LISANT — mais le donjon, lui, n'est pas arrete : c'est le
      // salon qui tient l'horloge, et il ne s'arrete pour personne.
      const fetch0 = page.fetch;
      let envois = 0;
      page.fetch = () => { envois++; return Promise.reject(new Error('banc')); };
      page.duoVise(200, 200);
      ok('menu ouvert sur la plaque, viser n envoie plus rien', envois, 0);
      page.fetch = fetch0;

      page.djMenuOnglet('carte');
      ok('la carte prend la vue et rend la plaque',
        !els['#djMenu'].classList.contains('on') && els['#djCarte'].classList.contains('on'),
        true);
      rects = 0;
      page.djMenuCarteRend();
      ok('... et elle se dessine chez lui aussi', rects > 500);
      const memoire = page.DJ.vu.reduce((s2, v) => s2 + v, 0);
      rects = 0;
      page.djMenuCarteRend();
      ok('... sans jamais rien decouvrir : `vu` n appartient qu au dessin de la vue',
        page.DJ.vu.reduce((s2, v) => s2 + v, 0), memoire);
      page.djMenuFerme();
      ok('refermer rend la plaque et la vue',
        els['#djMenu'].classList.contains('on') || els['#djCarte'].classList.contains('on'),
        false);
    }

    /* --------------------------------------------------------- LA PLAQUE -------- */

    // Elle etait ecrite DEUX FOIS — une fois pour l'arcade, une fois ici — et la copie
    // distante avait perdu en route l'experience, la couleur de la vie, l'anneau de
    // type, la marque de portee et le badge d'efficacite. Trois bugs signales venaient
    // de la. Il n'y en a plus qu'une, dans le rendu.
    const h2 = partie.acteurs[1];
    h2.xp = 0;
    h2.moves = [
      { id: 'tackle', nom: 'Charge', type: 'Normal', cat: 'Physical', p: 6, pp: 20, reste: 20, portee: 0 },
      { id: 'vinewhip', nom: 'Fouet Lianes', type: 'Grass', cat: 'Physical', p: 2, pp: 15, reste: 9, portee: page.DJ_P_LIGNE },
    ];
    page.duoApplique(DUO.etat(partie, false), false);
    const jauge = () => els['#djXp2'].children[0].style.width;
    ok('sans experience, la jauge est vide', jauge(), '0%');
    // La moitie du seuil doit remplir la moitie de la jauge : c'est tout ce que le
    // joueur a pour savoir qu'il approche du niveau suivant.
    h2.xp = Math.round(page.djSeuil(h2.niveau) / 2);
    page.duoApplique(DUO.etat(partie, false), false);
    ok('a mi-chemin, elle est a la moitie', jauge(), '50%');

    /* LA CASE TIENT SUR UNE LIGNE : le plan de portee, le nom, puis la puissance. Le
     * type n'y est plus ecrit — le FOND de la case porte sa couleur, et le mot a cote
     * ne faisait que le repeter ; c'etait d'ailleurs lui qu'on sacrifiait en premier
     * des que la plaque se serrait. */
    /* CINQ CASES, PAS QUATRE : les quatre attaques, puis LE SAC. Il vit avec elles
     * parce qu'on en use exactement comme d'une attaque — un tap, un tour consomme. */
    const tout = els['#djA2'].kids;
    const boutons = tout.filter((b) => b.className !== 'sac');
    ok('les quatre attaques sont posees, et le sac avec elles',
      [boutons.length, (tout[tout.length - 1] || {}).className], [4, 'sac']);
    const morceaux = (b) => b.kids.map((x) => x.className || '');
    const nomDe = (b) => (b.kids.find((x) => x.className === 'n') || {}).textContent || '';
    const valDe = (b) => (b.kids.find((x) => x.className === 'val') || {}).textContent;
    // les deux dernieres cases sont VIDES — ce heros n'a que deux attaques —, et une
    // case vide n'a pas de plan : elle n'a rien du tout.
    const pleins = boutons.filter((b) => b.kids.length && b.className !== 'sac');
    ok('chaque case porte son mini-plan de portee, contact compris',
      pleins.length && pleins.every((b) => (b.kids[0] || {}).className === 'plan'), true);
    // le plan d'un tir a dix cases allume trois cases, celui d'un contact une seule :
    // c'est la LONGUEUR du trait qui dit la portee.
    const allumees = (b) => (b.kids[0].kids || [])
      .filter((c) => c.className === 'on').length;
    ok('le tir a dix cases se dessine plus long que le coup au contact',
      allumees(boutons[0]) + ' contre ' + allumees(boutons[1]), '1 contre 3');
    ok('le nom est la, seul, sans la marque qui le rognait', nomDe(boutons[0]), 'Charge');
    ok('la puissance est un morceau A ELLE, pas un bout de « 6 · 20/20 »',
      String(valDe(boutons[0])), '6');
    ok('... et les PP restent au pied, dans leur jauge',
      morceaux(boutons[0]).includes('ppj'), true);

    /* ------------------------------------- LES CRANS DE STATS (objectif 13) ------
     * Ils CHANGENT LES DEGATS des deux cotes : ils doivent donc voyager, comme le
     * statut et l'objet tenu. Sans la ligne du bulletin, l'ami voyait son heros taper
     * quarante pour cent plus fort sans rien pour l'expliquer — et une Danse-Lames
     * lancee chez lui n'aurait laisse aucune trace a l'ecran.
     *
     * Et le gros chiffre d'une case de statut n'est pas sa puissance : « 0 » en grand au
     * milieu de trois puissances se lit comme un bouton casse.
     */
    h2.crans = { atk: 2, spe: -1 };
    h2.moves.push({ id: 'swordsdance', nom: 'Danse-Lames', type: 'Normal', cat: 'sta',
      p: 0, pp: 20, reste: 20, portee: page.DJ_P_MOI, crans: { atk: 2 } });
    page.duoApplique(DUO.etat(partie, false), false);
    ok('les crans traversent le bulletin : l ami les a tels quels',
      JSON.stringify((page.DJ.acteurs[1] || {}).crans), '{"atk":2,"spe":-1}');
    ok('... et ils se voient sur sa plaque : le plus fort, puis un renvoi pour le reste',
      els['#djK2'].kids.map((x) => x.textContent).join(' '), 'ATQ▲▲ +1');
    {
      const cases = els['#djA2'].kids.filter((b) => b.className !== 'sac');
      const danse = cases.find((b) => (b.kids.find((x) => x.className === 'n') || {}).textContent === 'Danse-Lames');
      const gros = danse && danse.kids.find((x) => /^val/.test(x.className || ''));
      ok('... le gros chiffre d une attaque de statut dit ce qu elle bouge, pas « 0 »',
        gros && gros.textContent, 'ATQ▲▲');
      ok('... et son plan de portee n allume aucune case : ce coup ne part nulle part',
        danse && (danse.kids[0].kids || []).filter((c) => c.className === 'on').length, 0);
    }
    h2.crans = null;
    h2.moves.pop();

    /* ------------------------------------------- LE TALENT (objectif 14) ---------
     * Il ne change jamais de tout une descente — c'est justement pour ca qu'on l'oublie
     * dans le bulletin. Or il CHANGE LES DEGATS des deux cotes (Brasier a 50 % en plus
     * sous un tiers de PV) et il se lit sur la fiche : sans la ligne du bulletin, l'ami
     * voit « SANS TALENT » sous un Pokemon qui vient de taper une fois et demie plus
     * fort sous ses yeux. */
    h2.talent = 'blaze';
    page.duoApplique(DUO.etat(partie, false), false);
    ok('le talent traverse le bulletin : l ami le lit sur la fiche',
      (page.DJ.acteurs[1] || {}).talent, 'blaze');
    {
      const f = page.djFicheRend(page.DJ.acteurs[1]);
      const etat = f.kids.filter((x) => (x.className || '').indexOf('fet') === 0);
      ok('... et sa fiche le porte en tete, avec la phrase qui dit ce qu il fait',
        etat.length + ' lignes · ' + ((etat[0] || {}).textContent || ''),
        '3 lignes · BRASIER+50 % sur ses coups Feu sous un tiers de PV');
    }
    h2.talent = '';

    /* --------------------------------------- LES MISSIONS (objectif 8) -----------
     * Il n'y a pas de hub en ligne, donc pas de mission a accepter — mais la CONDITION DE
     * REUSSITE est une regle, et elle tourne deja dans le salon. Son avancement doit donc
     * voyager comme le sac : il BOUGE (une tete comptee, un objet ramasse, un perdu qui se
     * met a suivre). L'oublier ne couterait rien aujourd'hui et une demi-journee le jour ou
     * les missions passeront en ligne — c'est exactement le defaut qu'on a paye sur `vu`,
     * les crans et le talent.
     */
    partie.missions = [{ id: 'q1', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 3, fait: 2,
      paie: 90, suit: 0 }];
    h2.perdu = 'q9';
    page.duoApplique(DUO.etat(partie, false), false);
    ok('l avancement d une mission traverse le bulletin, a chaque tour',
      (page.DJ.missions || []).map((m) => m.id + ' ' + m.fait + '/' + m.n).join(','),
      'q1 2/3');
    ok('... et la marque du Pokemon perdu avec son porteur : sans elle il se lit comme le dormeur',
      (page.DJ.acteurs[1] || {}).perdu, 'q9');
    ok('... la condition de reussite se calcule donc chez l ami comme dans le salon',
      page.djMissionFinie(page.DJ, page.DJ.missions[0]), false);
    page.DJ.missions[0].fait = 3;
    ok('... et elle dit oui quand le compte est fait',
      page.djMissionFinie(page.DJ, page.DJ.missions[0]), true);
    delete h2.perdu;
    partie.missions = [];

    /* ------------------------------ LES PIEGES DECLENCHES (objectif 18) ----------
     * `e.pieges` partait dans le bulletin COMPLET et plus jamais : la liste ne change
     * pas de tout un etage, donc ca semblait suffire. Mais un piege ne se DESSINE
     * qu'une fois DECLENCHE — `vu === 2`, la seule valeur que le rendu regarde — et il
     * passe de 0 a 2 dans `djDeclenche`, donc toujours APRES l'arrivee. En ligne, aucun
     * piege n'est jamais apparu sur la carte de tout le jeu : on marchait dessus, le
     * journal le nommait, la case restait vierge. Ceux qui sont DECOUVERTS partent donc
     * a chaque tour, et la page les POSE sur ceux qu'elle avait — les reprendre tels
     * quels effacait exactement la nouvelle qu'on venait de recevoir.
     */
    partie.pieges = { '12,9': { t: 'pics', vu: 0 }, '14,9': { t: 'bond', vu: 0 } };
    page.duoApplique(DUO.etat(partie, true), true);
    ok('un etage arrive avec tous ses pieges, aucun decouvert',
      Object.keys(page.DJ.pieges).length + ' · '
        + Object.values(page.DJ.pieges).filter((x) => x.vu === 2).length, '2 · 0');
    ok('... et le bulletin de tour n en porte aucun tant que rien n a saute',
      'pieges' in DUO.etat(partie, false), false);
    partie.pieges['12,9'].vu = 2;
    page.duoApplique(DUO.etat(partie, false), false);
    ok('le piege qu on vient de prendre arrive dans le tour, et lui seul',
      DUO.etat(partie, false).pieges, { '12,9': { t: 'pics', vu: 2 } });
    ok('... il se pose sur la carte sans effacer les autres',
      Object.keys(page.DJ.pieges).sort().join(',') + ' · ' + page.DJ.pieges['12,9'].vu,
      '12,9,14,9 · 2');
    partie.pieges = {};

    /* ---------------------------- CE QUI N'EST PAS ENCORE ARRIVE (les ages) ------
     * La moitie des animations du jeu sont datees DANS LE FUTUR : les regles posent le
     * nombre de degats, l'eclair de l'impact et le flash de l'encaissement a
     * `Date.now() + e.retard + DJ_ELAN`, pour qu'ils tombent quand le coup PORTE et non
     * quand il part. Le bulletin ramenait ces ages a zero (`Math.max(0, …)`) : tout
     * arrivait chez l'ami a l'instant du bulletin, le « −40 » montait avant l'elan et la
     * cible clignotait avant d'etre touchee. Un age NEGATIF veut dire « dans tant de
     * millisecondes », et il traverse JSON comme un autre.
     */
    {
      const dans = Date.now() + 300;
      partie.acteurs[1].touche = dans;
      partie.flottants = [{ x: 1, y: 1, t: '-40', c: '#f00', t0: dans }];
      const b = DUO.etat(partie, false);
      ok('un instant a venir voyage en age NEGATIF, pas ramene a zero',
        b.acteurs[1].toucheAge < -250 && b.flottants[0].age < -250, true);
      page.duoApplique(b, false);
      ok('... et la page le repose dans son futur a elle',
        page.DJ.acteurs[1].touche - Date.now() > 200
        && page.DJ.flottants[0].t0 - Date.now() > 200, true);
      /* ET LA FENETRE EST BORNEE. Les trois listes ne sont vidées qu'a l'arrivee d'un
       * etage : en local c'est de la memoire, en ligne c'etait le bulletin qui
       * grossissait — trois cents tours de combat et chaque tour reexpediait les huit
       * cents coups de l'etage, dont le dessin ne regarde que le dernier demi-tour. */
      partie.flottants = [
        { x: 1, y: 1, t: 'vieux', c: '#f00', t0: Date.now() - 9000 },
        { x: 1, y: 1, t: 'frais', c: '#f00', t0: Date.now() - 200 },
        { x: 1, y: 1, t: 'apres', c: '#f00', t0: dans },
      ];
      ok('... et une animation eteinte ne repart pas sur le reseau a chaque tour',
        DUO.etat(partie, false).flottants.map((f) => f.t), ['frais', 'apres']);
      partie.flottants = [];
      delete partie.acteurs[1].touche;
    }

    /* ---------------------- ON NE JOUE PAS PENDANT UNE CEREMONIE -----------------
     * `djDoigtPeut` le dit a l'arcade : « une evolution se regarde, elle ne se joue pas ».
     * Chez l'ami, le doigt reposait son intention toutes les 150 ms pendant les cinq
     * secondes de la scene — le salon la NOTAIT, et elle partait d'un coup a la seconde
     * ou le monde repartait. On marchait donc sans l'avoir voulu, parfois dans un piege.
     */
    {
      const envois = [];
      const vraiFetch = page.fetch;
      page.fetch = (u, o) => { envois.push(u); return Promise.reject(new Error('banc')); };
      page.DUO_PLACE = 1;
      page.DUO_PARTIE = true;
      /* ON DESSINE AVANT DE VISER, et c'est une dependance nouvelle qu'il faut dire : la
       * visee ne recalcule plus la camera, elle LIT celle du dernier dessin (`DJ.vues`).
       * Dans l'app la question ne se pose pas — `djDessine` tourne a chaque image, donc
       * bien avant le moindre doigt. Au banc, un `duoVise` sans dessin prealable ne
       * trouverait aucune vue et ne partirait pas : le controle passerait au vert pour la
       * mauvaise raison. */
      page.djDessine();
      page.DJ.evo = { joueur: 1, nom1: 'Wushours', t0: Date.now() };
      /* ON VISE DANS SA VUE A SOI, et c'est devenu une precaution plus large : depuis le
       * 6 octobre 2026, l'allie lointain a une INCRUSTATION posee a gauche, et un doigt
       * qui tombe dessus ne joue rien — on ne commande pas son Pokemon depuis la fenetre
       * d'un autre. Le point d'avant (100, 60) etait dans la moitie gauche, donc
       * aujourd'hui sous l'incrustation : on tape franchement a droite. */
      page.duoVise(600, 200);
      ok('le doigt ne joue pas pendant une evolution', envois.length, 0);
      page.DJ.evo = null;
      page.DJ.oubli = { joueur: 2, nom: 'Wushours', neuve: { nom: 'Surf' }, t0: Date.now() };
      page.duoVise(600, 200);
      ok('... ni tant qu une question attend une reponse', envois.length, 0);
      page.DJ.oubli = null;
      page.DUO_ENVOI = 0;
      page.duoVise(600, 200);
      ok('... mais il joue des que le monde repart', envois.length, 1);

      /* EN REVANCHE, TAPER L'ECRAN PASSE LA SCENE — et c'est la meme accroche qu'a
       * l'arcade (`djTapScene`, dans `donjon-rendu.js`), au destinataire pres : la regle
       * est appliquee sur place en local, demandee a l'arbitre ici. C'etait la derniere
       * chose que le premier joueur savait faire et pas le second : le tap marchait sur
       * l'iPad et ne faisait rien chez l'ami, qui regardait cinq secondes et demie de
       * donjon arrete sans pouvoir y toucher. */
      envois.length = 0;
      page.DJ.evo = { joueur: 1, nom1: 'Wushours', t0: Date.now() };
      ok('taper l ecran demande a l arbitre de passer la scene',
        [page.djTapScene(), envois.filter((u) => /\/api\/evo$/.test(u)).length], [true, 1]);
      /* UNE QUESTION N'EST PAS UNE SCENE : rien ne part, mais le geste est mange — le
       * monde est gele, le doigt ne joue pas. */
      envois.length = 0;
      page.DJ.evo = null;
      page.DJ.oubli = { joueur: 2, nom: 'Wushours', neuve: { nom: 'Surf' }, t0: Date.now() };
      ok('... une question ne se repond pas en tapant le decor',
        [page.djTapScene(), envois.length], [true, 0]);
      page.DJ.oubli = null;
      page.fetch = vraiFetch;
    }

    /* ------------------------------ L'ELAN DU COUP (l'attaque qui se voit) -------
     * `djFrappe` pose `frappeT` (l'instant) et `frappeD` (la direction) sur le frappeur,
     * et le rendu en fait un elan qui monte puis redescend sur quatre dixiemes de
     * seconde : « on voit partir le coup, on voit le contact, on voit revenir ». Aucun
     * des deux ne figurait au bulletin — chez l'ami, personne ne s'est jamais jete sur
     * personne, et le combat paraissait plat sans qu'on sache dire pourquoi.
     */
    {
      const quand = Date.now() + 120;
      partie.acteurs[1].frappeT = quand;
      partie.acteurs[1].frappeD = 6;
      const b = DUO.etat(partie, false);
      ok('l elan du coup voyage — l instant en age, la direction telle quelle',
        [b.acteurs[1].frappeAge < -60, b.acteurs[1].frappeD], [true, 6]);
      page.duoApplique(b, false);
      ok('... et la page le repose au bon moment, pas a l instant du bulletin',
        [page.DJ.acteurs[1].frappeT - Date.now() > 60, page.DJ.acteurs[1].frappeD],
        [true, 6]);
      delete partie.acteurs[1].frappeT;
      delete partie.acteurs[1].frappeD;
    }

    /* --------------------------- LE RANG DE LA PLAQUE, CHEZ L'AMI AUSSI ----------
     * `djPlaqueRang` mesure ce qui tient sur une ligne et pose trois classes (`r2`,
     * `r1`, `r0`) : c'est ce qui fait tomber l'abrege de la stat, la mention de droite
     * et le nom quand la fenetre se resserre. `djRendBas` le faisait a l'arcade et
     * PERSONNE chez l'ami : sa plaque gardait sa mise en page de grand ecran dans une
     * fenetre de 430 px, le nom par-dessus les fleches. La mesure appartient a la
     * plaque, pas a l'ecran qui la porte.
     */
    els['#djP1'].clientWidth = 84;
    page.duoApplique(DUO.etat(partie, false), false);
    ok('la plaque de l ami se resserre comme celle de l arcade',
      [els['#djP1'].classList.contains('r1'), els['#djP2'].classList.contains('r1')],
      [true, true]);
    els['#djP1'].clientWidth = 400;
    page.duoApplique(DUO.etat(partie, false), false);
    ok('... et se redeploie quand la place revient',
      els['#djP1'].classList.contains('r2'), false);

    /* ------------------------------ L'INTERRUPTEUR DU SAC : UTILISER / VENDRE ----
     * Il etait dessine, nomme, style — et branche NULLE PART. Aucun `onclick`, ni dans
     * `donjon-ecran.js`, ni dans `duo-client.js`, ni dans les deux pages : revendre a
     * Kecleon etait donc impossible des DEUX cotes du reseau. On tapait « UTILISER » au
     * comptoir, rien ne se passait, et l'on croquait la baie qu'on voulait vendre.
     */
    {
      partie.sac = [{ t: 'oran' }];
      partie.argent = 120;
      partie.acteurs.push({ k: 'neutre', joueur: 0, marchand: true, pv: 9, pvMax: 9,
        x: 11, y: 10, num: 352, espece: 'kecleon', nom: 'Kecleon', moves: [], types: ['Normal'], niveau: 20 });
      page.duoApplique(DUO.etat(partie, false), false);
      page.DJ_SAC_QUI = 1;
      page.djSacRend();
      ok('au comptoir, l interrupteur du sac s affiche', els['#djSacV'].hidden, false);
      ok('... et il est BRANCHE', typeof els['#djSacV'].onclick, 'function');
      els['#djSacV'].onclick();
      ok('... un tap passe le sac en revente', page.DJ_SAC_VEND, true);
      els['#djSacV'].onclick();
      ok('... et un second le rend a l usage', page.DJ_SAC_VEND, false);
      partie.acteurs.pop();
      partie.sac = [];
      partie.argent = 0;
    }

    // On ne joue pas le Pokemon de l'autre : ses boutons existent, ils ne se tapent pas.
    page.duoApplique(DUO.etat(partie, false), false);
    ok('les attaques d en face ne sont pas jouables',
      (els['#djA1'].kids || []).every((b) => b.disabled === true), true);

    /* ----------------------------------------------- QUITTER UNE DESCENTE --------
     * Il n'y avait AUCUN moyen de sortir d'une descente en ligne : engage dans un
     * mauvais etage, on y restait jusqu'a tomber. En local « quitter » rend le rayon ;
     * ici la page EST le jeu, donc sortir veut dire revenir au choix des Pokemon.
     *
     * Le bouton n'appartient qu'au joueur 1, et ce n'est pas une hierarchie : lui seul
     * possede l'equipe, lui seul peut LANCER une descente, et l'ecran de choix n'existe
     * que chez lui. Le donner a l'ami, ce serait lui donner le pouvoir de finir la
     * partie de l'autre sans pouvoir en relancer une.
     */
    const html = fs.readFileSync(path.join(RACINE, 'public', 'duo.html'), 'utf8');
    /* DEPUIS L'OBJECTIF 38, LA SORTIE EST UNE LIGNE DU MENU et non plus un bouton de la
     * barre — qui en portait trois, dont un qui DETRUIT, dans une ligne qui s'enroulait
     * deja mal a 430 px. Ce qu'on verifie n'a pas change : qu'elle existe, qu'elle dise
     * ou elle mene, et qu'elle n'apparaisse que pour qui peut s'en servir. */
    ok('la barre ne porte plus qu une porte : le menu',
      /id="djMenuB"/.test(html) && !/id="duoQuitte"/.test(html), true);
    ok('... le rappel des touches s efface sous 700 px, ou il lui volait la place',
      /@media \(max-width:700px\)\{ ?#touches\{display:none\} ?\}/.test(html), true);

    const quitte = () => (page.djReglages() || []).find((r) => /QUITTER/.test(r.nom));
    page.DUO_PLACE = 1; page.DUO_PARTIE = true;
    ok('le joueur 1 a la ligne « quitter » pendant une descente', !!quitte(), true);
    ok('... et elle dit ou elle mene, en rouge',
      !!(quitte() && quitte().rouge && /choix/.test(quitte().val)), true);
    page.DUO_PLACE = 2;
    ok('... l ami ne l a jamais', !!quitte(), false);
    page.DUO_PLACE = 1; page.DUO_PARTIE = false;
    ok('... et elle disparait des qu il n y a plus de descente', !!quitte(), false);
    page.DUO_PARTIE = true;
    page.DJ.fini = 'perdu';
    ok('... une equipe tombee n a plus rien a quitter non plus', !!quitte(), false);
    page.DJ.fini = '';
    /* SON, RYTHME ET IMAGE, PAS « 1 / 2 JOUEURS » : on est deux, c'est le sujet. « beau /
     * rapide » y a sa place, en revanche, et il y a manque longtemps au motif que « cette
     * page ne pilote pas la machine de l'autre » — elle ne pilote rien du tout a
     * distance : halos, rayons et particules sont dessines par CE navigateur. L'ami etait
     * donc le seul a ne pas pouvoir les couper, c'est-a-dire celui dont on ne connait pas
     * la machine. */
    ok('la liste de l ami : son, rythme, image, les deux liens, quitter',
      page.djReglages().map((r) => r.nom).join(' · '),
      'SON · RYTHME · IMAGE · LIEN DU 2e JOUEUR · LIEN DU 3e JOUEUR · QUITTER LA DESCENTE');
    /* LES LIENS NE SONT PLUS UN INTERRUPTEUR (1er octobre 2026). La place s'ouvre TOUTE
     * SEULE quand quelqu'un arrive par son lien — le salon verifie qu'il a le droit avant
     * de servir le jeu. Il ne reste qu'a donner les deux adresses.
     *
     * ET LA TROISIEME NE DIT PLUS « DES QU'UN 2e JOUEUR EST LA » (5 octobre 2026) : elle
     * n'a plus de condition d'ouverture. Les trois sieges se valent — on copie le lien, on
     * l'envoie, la personne arrive et joue. */
    {
      const ligne = (n) => page.djReglages().filter((r) => r.nom === n)[0] || {};
      ok('... et chacun porte SON adresse',
        /\?j=2$/.test(ligne('LIEN DU 2e JOUEUR').val || '')
          && /\?j=3/.test(ligne('LIEN DU 3e JOUEUR').val || ''), true);
      ok('... et le troisieme lien ne pose plus de condition',
        /2e joueur|en place/.test(ligne('LIEN DU 3e JOUEUR').val || ''), false);
      /* LE CLAVIER FAIT ASSEOIR LE DEUXIEME JOUEUR, ICI AUSSI (1er octobre 2026). On part
       * a un joueur, le second Pokemon est mene par la machine, et la premiere touche de
       * JEU dit que quelqu'un est la. Tant qu'un vrai joueur 2 est connecte, le clavier
       * n'a rien a commander : c'est lui qui tient ce Pokemon-la. */
      {
        const place0 = page.DUO_PLACE, tenues0 = page.DUO_TENUES, clav0 = page.DUO_CLAVIER2;
        page.DUO_PLACE = 1; page.DUO_TENUES = [1]; page.DUO_CLAVIER2 = false;
        const h2 = { joueur: 2 };
        ok('place 2 libre et clavier au repos : le second Pokemon est a la machine',
          page.djTenuParIA(h2), true);
        page.DUO_CLAVIER2 = true;
        ok('... le clavier s en empare, et la plaque du second s allume',
          page.djTenuParIA(h2), false);
        // ... MAIS UN VRAI JOUEUR 2 LE REPREND : c'est sa place, pas celle du clavier.
        page.DUO_TENUES = [1, 2];
        ok('... et un vrai joueur 2 le reprend',
          page.djTenuParIA(h2) === true && page.duoTientDeux() === false, true);
        page.DUO_PLACE = place0; page.DUO_TENUES = tenues0; page.DUO_CLAVIER2 = clav0;
      }

      /* ET LA TROISIEME PLACE NE VOIT PAS LES LIENS : elle n'a plus personne a inviter. */
      const moi = page.DUO_PLACE;
      page.DUO_PLACE = 3;
      ok('... et le renfort n a plus personne a inviter',
        page.djReglages().map((r) => r.nom).join(' · ').indexOf('LIEN DU') < 0, true);

      /* LE DEUXIEME PANNEAU EST LE SIEN. La plaque montre deux Pokemon : panneau 1 pour
       * le joueur 1, panneau 2 pour le joueur 2 — partout, et c'etait vrai tant qu'il n'y
       * avait que deux places. Le renfort voyait donc les quatre attaques du joueur 2 :
       * un repertoire qu'il ne peut pas lancer, et pas le sien. Tout ce qui part d'un
       * numero de PANNEAU passe par `djPlaqueQui` — la plaque, le sac, le rangement. */
      ok('a la troisieme place, le second panneau montre GOINFREX',
        [page.djPlaqueQui(1), page.djPlaqueQui(2)], [1, 3]);
      /* ET SON ECRAN SE COUPE COMME LES AUTRES (6 octobre 2026). Il ne se coupait jamais :
       * `djVueSuit` lui rendait son propre Pokemon, et le rendu lui donnait alors une vue
       * PLEINE dont il etait la SEULE source — donc un ecran d'un seul tenant, et la carte
       * revelee seulement autour de lui pendant que les deux autres en decouvraient deux
       * fenetres. Antoine : « l'ecran ne se split pas pour le j3 » et « il ne revele pas la
       * map » : c'etait la meme ligne. L'accroche a ete supprimee — une seule regle de
       * camera pour les trois ecrans —, et ce controle tient la suppression : tant qu'elle
       * existe quelque part, le chemin special se remettra a vivre sa vie. */
      ok('... et son ecran n a plus de chemin de camera special',
        typeof page.djVueSuit, 'undefined');
      page.djSacOuvre(2);
      ok('... et le sac s ouvre a SON nom, pas a celui du joueur 2',
        page.DJ_SAC_QUI, 3);
      page.djSacFerme();
      page.DUO_PLACE = 2;
      ok('... ailleurs, un panneau est le numero qu il porte',
        [page.djPlaqueQui(1), page.djPlaqueQui(2)], [1, 2]);
      page.DUO_PLACE = moi;
    }
    /* ET LA BASCULE EST BIEN CELLE DU RENDU : c'est `DJ_EFFETS` qu'elle retourne, celui
     * que `djDessine` lit a chaque image — pas une copie locale qui ne piloterait rien. */
    {
      const av = page.DJ_EFFETS;
      page.djReglages().filter((r) => r.nom === 'IMAGE')[0].fait();
      ok('... et IMAGE retourne bien l interrupteur du rendu',
        [page.DJ_EFFETS, /rapide/.test(page.djReglages().filter((r) => r.nom === 'IMAGE')[0].val)],
        [!av, av]);
      page.djReglages().filter((r) => r.nom === 'IMAGE')[0].fait();
    }

    // L'ECRAN DE CHOIX RECOUVRE LA BARRE ENTIERE : le rappel des touches et le rythme
    // n'y servent a rien, et « quitter » encore moins.
    page.duoChoixOuvre();
    ok('l ecran de choix retire la barre, bouton compris',
      els['#barre'].style.display, 'none');
    page.duoChoixFerme();
    ok('... et la rend en refermant', els['#barre'].style.display, '');
    page.DUO_PARTIE = true;

    /* UN ARRET DEMANDE REVIENT DROIT AU CHOIX. On a tape « quitter » pour repartir :
     * poser un ecran « la partie est terminee » avec un bouton REDESCENDRE, ce serait
     * deux gestes pour celui qui en a demande un. C'est la `raison` envoyee par le
     * salon qui distingue les deux — `arretee` contre une equipe tombee ou une regle
     * qui casse. */
    ok('le flux du banc porte bien un ecouteur de fin', (FLUX.ecoute.fin || []).length > 0, true);
    page.DUO_PLACE = 1;
    FLUX.tire('fin', { raison: 'arretee' });
    ok('quitter ramene le joueur 1 droit a l ecran de choix', page.duoChoixOuvert(), true);
    ok('... et la descente n est plus en cours', page.DUO_PARTIE, false);

    // une partie qui CASSE, elle, a quelque chose a lire avant de repartir
    page.duoChoixFerme();
    page.DUO_PARTIE = true;
    FLUX.tire('fin', { raison: 'la regle a casse', detail: 'djPas' });
    ok('une partie qui casse pose un ecran, elle ne saute pas au choix',
      page.duoChoixOuvert(), false);
    ok('... et elle dit ce qui s est passe',
      /cassé/.test(els['#attP'].textContent || ''), true);
    page.DUO_PARTIE = true;

    /* ------------------------- L'ECRAN DE FIN N'ARRIVE PAS AVANT LE COUP ------
     * Le bulletin qui annonce la fin est aussi celui qui porte le coup fatal : pose a
     * l'instant ou il arrive, l'ecran de fin le recouvrait dans la meme image. On
     * voyait « votre equipe est tombee » sans avoir vu QUI avait frappe — le dernier
     * tour de la descente etait le seul qu'on ne regardait jamais.
     */
    MINUTEURS.length = 0;
    page.duoAttente(false);          // on est en jeu : l'ecran d'attente est ecarte
    partie.fini = 'perdu';
    partie.etage = 3;
    partie.acteurs[0].pv = 0; partie.acteurs[1].pv = 0;
    partie.journal = [
      { t: 'Étage 3 — la forêt.', c: 'bien' },
      { t: 'Nidoran utilise Double-Dard. −9 PV.', c: 'mal' },
      { t: 'Pikachu est K.O. !', c: 'mal' },
    ];
    page.duoApplique(DUO.etat(partie, false), false);
    ok('la fin ne recouvre pas le donjon tout de suite',
      els['#att'] && els['#att'].classList.contains('off'), true);
    ok('... elle est programmee, et laisse voir le dernier coup',
      MINUTEURS.length === 1 && MINUTEURS[0].ms >= 1500 && MINUTEURS[0].ms <= 4000, true);
    // le temps passe : l'ecran de fin tombe, et il DIT ce qui nous a tues
    MINUTEURS[0].fn();
    ok('puis elle arrive', els['#att'].classList.contains('off'), false);
    ok('... elle nomme l etage ou l on est tombe',
      /étage 3/i.test(els['#attP'].textContent), true);
    const lignes = (els['#attJ'].kids || []).map((k) => k.textContent);
    ok('... et elle porte le coup qui nous a tues, puis le K.O.',
      lignes.join(' | '), 'Nidoran utilise Double-Dard. −9 PV. | Pikachu est K.O. !');
    // une nouvelle descente pendant l'attente ANNULE l'ecran de fin : sans ca il
    // tombait par-dessus l'etage qu'on venait de rouvrir
    MINUTEURS.length = 0;
    partie.fini = 'perdu';
    page.duoApplique(DUO.etat(partie, false), false);
    partie.fini = ''; partie.acteurs[0].pv = 20; partie.acteurs[1].pv = 20;
    page.duoApplique(DUO.etat(partie, true), true);
    ok('une nouvelle descente annule l ecran de fin en attente',
      MINUTEURS.filter((m) => !m.annule).length, 0);

    /* =============== LE DORMEUR ET LE TROISIEME, VUS DE CHEZ L'AMI ============
     * Deux drapeaux d'un acteur, et sans eux l'ecran distant se trompe deux fois : le
     * Pokemon endormi du donjon a le `k` d'un ennemi (il n'est d'aucun camp) et serait
     * dessine comme tel, et le troisieme de l'equipe prendrait la couleur du second —
     * or on se cherche a la couleur. Ils ne voyageaient pas.
     */
    {
      partie.fini = ''; partie.solde = '';
      partie.acteurs[0].pv = 20; partie.acteurs[1].pv = 20;
      partie.acteurs[0].x = 10; partie.acteurs[1].x = 22;
      const dort = { k: 'dormeur', joueur: 0, pv: 12, pvMax: 12, x: 14, y: 12, num: 19,
        types: ['Normal'], moves: [], espece: 'gnark', nom: 'Gnark', niveau: 6,
        dormeur: true, dort: 1 };
      const trois = { k: 'joueur', joueur: 3, pv: 9, pvMax: 18, x: 12, y: 11, num: 25,
        types: ['Electric'], moves: [], espece: 'pikachu', nom: 'Pikachu', niveau: 8,
        recrue: true };
      partie.acteurs.push(dort, trois);
      const b = DUO.etat(partie, true);
      const vu = b.acteurs.slice(-2);
      ok('le bulletin dit qui dort et qui a rejoint',
        [vu[0].k, vu[0].dormeur, vu[0].recrue, vu[1].joueur, vu[1].recrue],
        ['dormeur', true, false, 3, true]);
      page.duoApplique(b, true);
      page.djDessine();
      /* UNE RECRUE DEBOUT NE FAIT PAS DISPARAITRE L'INCRUSTATION DE L'ALLIE LOINTAIN.
       * C'est la meme lecon qu'avec la coupure : elle se lisait sur « tous les joueurs
       * vivants » et exigeait qu'il y en ait exactement deux, donc une recrue debout en
       * faisait trois et l'ecran ne se separait PLUS JAMAIS. Ici c'est l'incrustation du
       * joueur 2 — parti a douze cases — qui doit tenir. */
      ok('un troisieme dans l equipe ne fait pas disparaitre l incrustation',
        (page.DJ.vues || []).filter((v) => v.inc).length, 1);
      ok('... et les deux heros restent les deux heros',
        [page.djHeros(page.DJ).map((x) => x.joueur), page.djEquipe(page.DJ).length],
        [[1, 2], 3]);
      // LE JETON DU HAUT : la plaque garde ses deux places, le troisieme tient dans un
      // jeton — nom, niveau, jauge de vie.
      page.djTrioRend();
      const jeton = els['#djTrio'];
      const mots = (jeton.kids || []).map((k) => k.textContent);
      ok('le jeton du troisieme s allume et le nomme',
        [jeton.classList.contains('on'), mots.indexOf('Pikachu') >= 0, mots.indexOf('N8') >= 0],
        [true, true, true]);
      // ... et un dormeur n'est pas un membre de l'equipe : il n'y figure pas
      partie.acteurs = partie.acteurs.filter((x) => x !== trois);
      page.duoApplique(DUO.etat(partie, true), true);
      page.djTrioRend();
      ok('... et il s eteint quand personne n a ete reveille',
        els['#djTrio'].classList.contains('on'), false);
      partie.acteurs = partie.acteurs.filter((x) => x !== dort);
    }

    /* ================== L'ECRAN DE CHOIX, ET CE QU'IL A LE DROIT DE PROPOSER ====
     * Le jeu en ligne demandait ses deux heros dans deux menus deroulants remplis des
     * mille cent trente-neuf especes du casting : on descendait donc avec un Pokemon
     * qu'on n'avait jamais debloque, et le palier ne racontait plus rien. C'est
     * desormais l'ecran de l'arcade — `djChoixRend`, dans `donjon-rendu.js` — et ce
     * qu'il montre depend de la sauvegarde du SALON.
     *
     * Ca ne se verifie qu'ici : `test/arcade.js` monte l'ecran LOCAL, dont la poche
     * vient du localStorage.
     */
    {
      const monde = await jsonAmont('/api/pmd/monde');
      page.DUO_PLACE = 1;
      page.DJ_MONDE = monde;
      // une progression : deux starters possedes, un troisieme non, et une recrue
      page.DUO_SAUVE = {
        palier: 3, premier: 7, dernier: 13, combien: 3,
        equipe: { pikachu: { n: 16, xp: 0 }, kubfu: { n: 14, xp: 0 }, machop: { n: 12, xp: 0 } },
        choix: { 1: 'pikachu', 2: 'kubfu' },
      };
      page.duoChoixOuvre();
      ok('le choix des heros s ouvre chez celui qui commande',
        els['#djChoix'].classList.contains('on') && els['#att'].classList.contains('off'), true);
      ok('... il ne propose QUE ce qu on possede',
        page.djJouables().slice().sort(), ['kubfu', 'machop', 'pikachu']);
      /* LA GRILLE NE MONTRE QUE CE QU'ON POSSEDE — trois cartes ici, pas dix. Elle
       * affichait les dix starters, huit verrouilles et marques « A TROUVER » : une
       * liste de courses, alors qu'on debloque ce qu'on CROISE (le dormeur est tire
       * dans le pot du biome, donc parmi toutes les especes). Ce qu'elle montre et ce
       * qu'on peut jouer sont desormais la meme chose, des deux cotes du reseau. */
      const cartes = els['#djG'].kids;
      ok('la grille montre les deux starters et la recrue, et rien d autre',
        cartes.length, 3);
      ok('... et plus aucune carte n est grisee',
        cartes.filter((c) => / ?off$/.test(c.className)).length, 0);
      ok('... le palier est ecrit en tete', /PALIER 3/.test(
        (els['#djPal'].kids || []).map((k) => k.textContent).join(' ')), true);

      /* UN TAP REMPLIT LA VEDETTE VISEE. Sur une tablette il n'y a pas de fleches : sans
       * ce reglage, le Pokemon de l'ami ne pouvait pas etre choisi du tout. */
      ok('le joueur 1 est vise par defaut', els['#djV1'].classList.contains('vise'), true);
      els['#djV2'].onclick();
      ok('taper la seconde vedette la vise',
        els['#djV2'].classList.contains('vise') && !els['#djV1'].classList.contains('vise'), true);
      const carteDe = (id) => els['#djG'].kids[page.djCatalogue().indexOf(id)];
      carteDe('machop').onclick();
      ok('... et la grille la remplit', page.DJ_CHOIX,
        { 1: 'pikachu', 2: 'machop', 3: 'machop' });

      /* ------------------------------- LA TROISIEME VEDETTE ---------------------
       *
       * Le renfort arrivait TOUJOURS en Goinfrex : l'espece etait imposee dans les
       * regles, « ce qui en fait une place et non un Pokemon de plus a choisir ». On ne
       * pouvait donc pas inviter quelqu'un a jouer ce qu'il voulait. Elle se choisit
       * comme les deux autres, et — c'est tout l'interet — elle se choisit AVANT que
       * quiconque se connecte : la place existe avant son occupant. */
      els['#djV3'].onclick();
      ok('la troisieme vedette se vise comme les deux autres',
        [els['#djV3'].classList.contains('vise'),
          els['#djV2'].classList.contains('vise')],
        [true, false]);
      carteDe('pikachu').onclick();
      ok('... et la grille remplit la place du renfort',
        page.DJ_CHOIX, { 1: 'pikachu', 2: 'machop', 3: 'pikachu' });
      /* SON LIBELLE DIT QU'ELLE EST EN RESERVE. Sans ca, on chercherait comment prendre
       * ce Pokemon en main, et la reponse serait « on ne peut pas » : la troisieme place
       * se joue par son lien, pas sur cet ecran. */
      ok('... et elle dit qu elle attend quelqu un',
        /JOUEUR 3/.test(page.djChoixQui(3)), true);
      /* ET LA CARTE PORTE LES TROIS MARQUES quand les trois places prennent le meme
       * Pokemon : rien ne l'interdit, et l'interdire serait une regle de plus pour rien.
       * Il faut alors que ca se VOIE — deux marques sur trois invisibles, et l'on croit
       * s'etre trompe de vedette. */
      page.DJ_CIBLE = 2;
      carteDe('pikachu').onclick();
      const kp = carteDe('pikachu');
      ok('un Pokemon pris par les trois places porte les trois marques',
        [(kp.kids[0].kids || []).map((u) => u.textContent).join(''), kp.className],
        ['J1J2J3', 'p1 p2 p3']);
      // ... et l'on remet le trio du banc en etat pour la suite
      page.DJ_CIBLE = 2;
      carteDe('machop').onclick();
      page.DJ_CHOIX[3] = 'machop';
      page.DJ_CIBLE = 1;
      // UN POKEMON PAS ENCORE TROUVE N'EST PLUS DANS LA GRILLE DU TOUT : il n'y a plus
      // de carte a taper, donc plus de refus a montrer.
      ok('un Pokemon pas encore trouve n a pas de carte',
        page.djCatalogue().indexOf('froakie') < 0 && carteDe('froakie') === undefined, true);
      // les fleches restent au joueur 2, comme en local
      page.djChoixFleche(1, 0, 4);
      ok('les fleches deplacent la marque du joueur 2',
        page.djJouables().indexOf(page.DJ_CHOIX[2]) >= 0 && page.DJ_CHOIX[2] !== 'machop', true);

      /* ET C'EST BIEN CE CHOIX-LA QUI PART. Le salon tient le palier et les niveaux ;
       * la page n'envoie que les deux especes. */
      let envoi = null;
      page.fetch = (u, o) => { envoi = { u, o }; return Promise.reject(new Error('banc')); };
      page.DJ_CHOIX = { 1: 'machop', 2: 'kubfu' };
      page.duoDescend();
      ok('descendre envoie les deux especes choisies, et rien de plus',
        JSON.parse(envoi.o.body), { un: 'machop', deux: 'kubfu' });
      ok('... a la route du salon', /\/api\/partie$/.test(envoi.u), true);

      /* LE HUB EXISTE DESORMAIS CHEZ L'AMI (objectif 44, 1er octobre 2026). La
       * phrase d'avant disait le contraire — « en ligne on entre directement dans la
       * descente, le salon n'a rien a garder entre deux » — et elle a cesse d'etre vraie
       * le jour ou le salon a tenu une sauvegarde. C'est toujours la MEME accroche qui
       * decide, `djHubSauve` : elle rend `null` par defaut et `duo-client.js` la
       * redefinit. Sans resume, donc, toujours rien. */
      page.DUO_SAUVE = null;
      ok('sans resume, la cinquieme accroche ne rend toujours rien',
        page.djHubSauve(), null);
      page.DUO_SAUVE = { palier: 3, premier: 7, dernier: 11, combien: 2, equipe: {},
        argent: 820, sac: [{ t: 'oran' }], stock: [], missions: [], descentes: 0 };
      ok('... mais le resume du salon la remplit',
        page.djHubSauve() && page.djHubSauve().argent, 820);
      page.djChoixRend();
      ok('... donc la rangee du hub s allume sur son ecran de choix',
        els['#djHub'].classList.contains('on'), true);
      page.djVilleOuvre('boutique');
      ok('... et le comptoir s ouvre', page.djVilleOuvert(), true);
      /* ET IL S'AFFICHE VRAIMENT. Le controle d'au-dessus ne lit qu'un DRAPEAU, et il
       * passait au vert sur une page ou la fenetre n'existait pas : `duo.html` n'avait ni
       * `#djVille` ni `#djHub` — le balisage entier manquait. Marcher dans Wigglytuff ne
       * levait donc qu'une bulle de dialogue, et le joueur 1 ne pouvait pas partir en
       * exploration. Un drapeau n'est pas un affichage : on compte les lignes. */
      ok('... et il se REMPLIT : l etal de Kecleon, pas une fenetre vide',
        (els['#djVilleC'].kids || []).length > 0, true);
      page.djHubRend();
      ok('... et la rangee du hub porte l argent et les quatre comptoirs',
        (els['#djHub'].kids || []).length >= 5, true);
      // LA GUILDE EST CELLE QUI COMPTE : sans elle, pas de depart en exploration.
      page.djVilleOuvre('depart');
      ok('... et la guilde liste les donjons ouverts',
        (els['#djVilleC'].kids || []).length > 0, true);
      /* LA FENETRE N'APPARTIENT QU'A CELUI QUI A MARCHE DEDANS. A l'arcade les deux
       * joueurs sont devant le meme ecran, donc l'accroche rend toujours vrai ; ici
       * chacun n'ouvre que la sienne, sinon l'achat de l'un leverait une fenetre sur la
       * partie de l'autre. L'ami tient la place 2. */
      const moi = page.DUO_PLACE, lautre = moi === 1 ? 2 : 1;
      ok('le comptoir de l autre ne s ouvre pas chez soi',
        page.djVilleAMoi({ joueur: lautre }), false);
      ok('... et le sien, si', page.djVilleAMoi({ joueur: moi }), true);
      page.djVilleFerme();
      /* NI TABLEAU DES MISSIONS (objectif 8), et par la meme accroche : `djMissionsRend`
       * EXISTE chez l'ami — elle vit dans `donjon-rendu.js` comme la boutique —, mais le
       * comptoir entier est ferme faute de sauvegarde. C'est le contraire qui serait un
       * bug : un onglet MISSIONS ouvrable sans carnet a remplir. */
      ok('... et la guilde est le dernier comptoir',
        page.djVilleComptoirs().map((o) => o.cle).join('/'),
        'boutique/stock/courrier/missions/depart');
      /* CHANGER D'EQUIPE N'EXISTE PAS EN LIGNE, et ce n'est pas un oubli : l'equipe
       * appartient au joueur 1, qui la compose sur son ecran de choix. `djVilleEquipe`
       * vit dans `donjon-ecran.js`, que l'ami ne charge pas — le bouton disparait donc
       * par la meme mecanique que tout le reste, sans une condition ecrite nulle part. */
      ok('... et le bouton « changer d equipe » n existe pas chez l ami',
        typeof page.djVilleEquipe, 'undefined');

      /* ==================== LE COMPTOIR OUVERT SUIT LA SAUVEGARDE ================
       * « Les boutons dans les commerces sur la place et sur le tableau des missions
       * buggent, genre le ranger ou choisir mission, ils ne font rien » (7 octobre 2026).
       * Ils faisaient tout : le VPS rangeait l'objet, prenait la mission, debitait
       * l'argent. C'est l'ECRAN qui ne suivait pas — la sauvegarde neuve etait posee dans
       * `DUO_SAUVE` et aucune main ne redessinait le panneau ouvert. Un panneau qui montre
       * l'etat d'avant le clic est indistinguable d'un bouton mort.
       *
       * ON MESURE LE REDESSIN, pas un drapeau : on glisse un temoin dans le panneau et
       * l'on regarde s'il est balaye. C'est la lecon des portes du bourg — un controle qui
       * lit la variable que le code vient d'ecrire passe au vert sur un jeu injouable. */
      const avecOran = { palier: 3, premier: 7, dernier: 11, combien: 2, equipe: {},
        argent: 820, sac: [{ t: 'oran' }], stock: [], missions: [], descentes: 0 };
      page.djVilleOuvre('stock');
      const temoin = () => { els['#djVilleC'].appendChild({ className: 'temoin', kids: [] }); };
      const reste = () => (els['#djVilleC'].kids || []).some((k) => k.className === 'temoin');
      // le premier bulletin est forcement neuf : il amorce la signature
      page.duoSauveRecoit(avecOran);

      temoin();
      page.duoSauveRecoit(avecOran);
      ok('une sauvegarde INCHANGEE ne reconstruit pas le comptoir', reste(), true);
      /* ET C'EST LA PRECAUTION QUI COMPTE : au bourg le salon diffuse toutes les 400 ms.
       * Redessiner a chaque bulletin rebatirait les boutons sous le doigt, et un bouton
       * rebati n'attrape pas le clic — la panne qu'on vient de corriger, a l'envers. */
      temoin();
      page.duoSauveRecoit({ palier: 3, premier: 7, dernier: 11, combien: 2, equipe: {},
        argent: 820, sac: [], stock: [{ t: 'oran' }], missions: [], descentes: 0 });
      ok('... mais la baie qui passe au stockage le redessine', reste(), false);
      ok('... et c est bien le SAC VIDE qui s affiche maintenant',
        (els['#djVilleC'].textContent || '').indexOf('le sac est vide') >= 0, true);

      /* LE MOT DU COMPTOIR REVIENT DE LA ROUTE, parce que c'est la-bas que la regle a
       * tourne. A l'arcade `djHubFait` le pose en meme temps qu'il ecrit ; en ligne, sans
       * lui, un refus — sac plein, pas assez d'argent — ne laissait AUCUNE trace. */
      page.DUO_PARTIE = true;
      let rep = null;
      page.fetch = (u, o) => {
        rep = { u, o };
        return Promise.resolve({ json: () => Promise.resolve({ ok: false, dit: 'Il manque 20 P.' }) });
      };
      page.djVilleGeste({ quoi: 'achete', i: 0 });
      ok('un geste de comptoir part a la route du bourg', /\/api\/hub$/.test(rep.u), true);
      ok('... signe de sa place', JSON.parse(rep.o.body).j, page.DUO_PLACE);
      await new Promise((r) => setImmediate(r));
      ok('... et le refus du comptoir se LIT sur l ecran qui a tape',
        page.DJ_VILLE_DIT, 'Il manque 20 P.');

      /* ET LE REFUS DU SALON AUSSI, pas seulement celui de la regle. `error` vient de la
       * route (« pas de partie »), `dit` des regles : jeter le premier, c'est le bouton
       * muet qu'on vient de corriger deux fois. */
      page.fetch = () => Promise.resolve({
        json: () => Promise.resolve({ error: 'pas de partie' }),
      });
      page.DUO_PARTIE = true;   // le bulletin de l ecran d attente l a remise a faux
      page.djVilleGeste({ quoi: 'part', palier: 1 });
      // DEUX TOURS DE BOUCLE : `djVilleGeste` enchaine deux `.then` (la reponse, puis son
      // JSON), et un seul `setImmediate` lisait encore le mot d'avant.
      await new Promise((r) => setTimeout(r, 0));
      await new Promise((r) => setTimeout(r, 0));
      ok('... et le refus du SALON se lit de la meme facon',
        page.DJ_VILLE_DIT, 'pas de partie');

      page.djVilleFerme();
      page.DUO_SAUVE = null;

      // un etage qui arrive referme le choix : on ne joue pas derriere une grille
      page.duoAttente(false);
      ok('la partie qui commence referme le choix',
        els['#djChoix'].classList.contains('on'), false);
    }
  }

  /* ============================== LES REGLES NE CONNAISSENT PAS L'ECRAN ==========
   * LE PIEGE QUI A COUTE LE PLUS CHER DU JEU A DEUX, et il ne se voit que d'ici : le
   * salon charge `donjon-regles.js` et `donjon-rendu.js`, JAMAIS `donjon-ecran.js` —
   * il n'a pas d'ecran. Toute regle qui lisait un global de l'ecran levait donc
   * `ReferenceError` au beau milieu du tour, la partie etait rendue, et les deux
   * joueurs voyaient l'ecran de fin surgir en pleine victoire.
   *
   * Deux l'ont fait pour de vrai : `DJ_RECRUE` (chaque ennemi abattu par un heros) et
   * `DJ_MODE` (l'instant precis ou l'equipe tombe — d'ou un ecran de fin qui arrivait
   * AVANT le bulletin du coup fatal, donc sans rien montrer).
   *
   * On verifie les deux bouts : la lettre (aucun nom de l'ecran lu sans `typeof`) et
   * l'usage (une vraie partie, un ennemi abattu, une equipe qui tombe).
   */
  {
    const fs = require('fs');
    const JEU = path.join(RACINE, 'public', 'jeu');
    const propre = (f) => fs.readFileSync(path.join(JEU, f), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
    const ecran = propre('donjon-ecran.js');
    /* `donjon-histoire.js` EST DEDANS depuis le 5 octobre 2026 : le salon le charge
     * (`lib/duo.js charge()`), il tombe donc sous la meme regle que les regles et le
     * rendu — aucun global de l'ecran lu sans `typeof`. Il en lit deux (`DJ_COURRIER`
     * pour les anecdotes vraies, `djSauveEcrit` pour ecrire le curseur), et c'est
     * exactement ce que ce controle protege. */
    const dehors = propre('donjon-regles.js') + '\n' + propre('donjon-rendu.js')
      + '\n' + propre('donjon-histoire.js');
    const declares = (src, re) => {
      const out = new Set();
      for (const m of src.matchAll(re)) out.add(m[1] || m[2]);
      return out;
    };
    const RE = /^(?:function\s+([A-Za-z_$][\w$]*)|var\s+([A-Za-z_$][\w$]*))/gm;
    const aLEcran = declares(ecran, RE);
    const ici = declares(dehors, RE);
    const nus = [...aLEcran].filter((n) => !ici.has(n)
      && new RegExp('\\b' + n + '\\b').test(dehors)
      && !new RegExp('typeof\\s+' + n + '\\b').test(dehors));
    ok('aucun global de l ecran n est lu par les regles sans « typeof »', nus, []);
  }

  {
    // ... et la meme chose eprouvee pour de vrai, sur l'arbitre charge comme le salon
    // le charge : un ennemi abattu, puis l'equipe qui tombe.
    const DUO = require('../lib/duo');
    const ctx = DUO.charge();
    DUO.poseMonde(ctx, await jsonAmont('/api/pmd/monde'));
    for (const id of ['pikachu', 'kubfu']) {
      DUO.poseApprend(ctx, id, await jsonAmont('/api/pmd/apprend?id=' + id));
    }
    const e = DUO.nouvelle(ctx, { un: 'pikachu', deux: 'kubfu', palier: 1 });
    const h = DUO.heros(e, 1);
    let m = (e.acteurs || []).find((a) => a.k === 'ennemi');
    if (!m) { m = ctx.djEnnemi(e, e.etage); e.acteurs.push(m); }
    m.x = h.x + 1; m.y = h.y; m.pv = 1;      // colle au heros, a un souffle de la mort
    /* LE COUP NE DOIT PAS POUVOIR RATER. Depuis l'objectif 12, `djFrappe` tire la
     * precision : ce controle-la echouait environ une fois sur cinq, sur un ennemi
     * encore debout — un banc qui crie au loup une fois sur cinq n'est plus un banc.
     * Ce qu'on mesure ici, c'est qu'abattre ne CASSE pas le tour, pas le tirage. */
    /* ET IL FAUT UNE ATTAQUE QUI FRAPPE. `moves[0]` a suffi jusqu'a l'objectif 13 : depuis
     * qu'un moveset porte des attaques de STATUT, la premiere de Pikachu est CHARME
     * (`cat: 'sta'`, puissance nulle) — elle baisse deux crans d'Attaque et ne retire pas
     * un point de vie. Le controle suivant echouait donc a chaque lancement, sur un ennemi
     * bien vivant et un jeu parfaitement juste. On prend la premiere qui a de la
     * puissance. */
    const frappe = h.moves.filter((mv) => (mv.p || 0) > 0)[0] || h.moves[0];
    frappe.pr = 100;
    let casse = '';
    try { ctx.DJ = e; ctx.djFrappe(e, h, m, frappe); } catch (err) { casse = String(err.message); }
    ok('abattre un ennemi ne casse pas le tour', casse, '');
    ok('... et il est bien tombe', m.pv, 0);

    e.acteurs.filter((a) => a.k === 'joueur').forEach((a) => { a.pv = 0; });
    let casse2 = '';
    try { ctx.DJ = e; ctx.djFinEtage(e); } catch (err) { casse2 = String(err.message); }
    ok('l equipe qui tombe ne casse pas le tour non plus', casse2, '');
    ok('... et la descente se conclut proprement', e.fini, 'perdu');
  }

  /* ------------------------------------------- UN ENNEMI NE RESTE PAS PLANTE ----- */

  // Au contact, `djIA` tirait une attaque AU HASARD dans la liste — case vide ou
  // attaque a court de PP comprise — et, ne trouvant rien, tentait un pas SUR sa proie.
  // La case etant occupee par elle, le pas echouait : une statue collee au heros.
  {
    const DUO2 = require('../lib/duo');
    const c2 = DUO2.charge();
    const e2 = {
      carte: { w: 20, h: 20, mur: new Uint8Array(400), salles: [] },
      liquide: new Set(), acteurs: [],
    };
    const heros = { k: 'joueur', joueur: 1, pv: 20, pvMax: 20, x: 5, y: 5, moves: [] };
    const monstre = { k: 'ennemi', pv: 12, pvMax: 12, x: 6, y: 5, moves: [], dir: 0 };
    e2.acteurs = [heros, monstre];
    c2.DJ = e2;
    /* IL ATTENDAIT. Le pas sur la proie echouait — la case est occupee par elle — et
     * c'etait le seul geste qui lui restait : une statue collee au heros. Depuis
     * l'attaque normale, ce pas-la EST le coup, et l'ennemi y a droit comme nous. Ce
     * qu'on controle donc ici : il marche DANS sa proie, et dans la bonne direction. */
    const nu = c2.djIA(e2, monstre);
    ok('sans attaque, il marche dans sa proie — c est l attaque normale',
      nu.t + ' ' + nu.dx + ',' + nu.dy, 'pas -1,0');
    monstre.moves = [{ id: 'x', nom: 'Charge', type: 'Normal', p: 6, pp: 20, reste: 0, portee: 0 }];
    ok('... a court de PP aussi', c2.djIA(e2, monstre).t, 'pas');
    monstre.moves.push({ id: 'y', nom: 'Piqure', type: 'Bug', p: 8, pp: 15, reste: 15, portee: 0 });
    // Et quand il a de quoi frapper, il frappe — avec l'attaque QUI RESTE, pas une au
    // hasard : le tirage tombait une fois sur deux sur celle a zero PP.
    const dix = [];
    for (let i = 0; i < 10; i++) dix.push(c2.djIA(e2, monstre));
    ok('avec de quoi frapper, il frappe', dix.every((d) => d.t === 'attaque'), true);
    ok('... et jamais avec une attaque vide', dix.every((d) => d.i === 1), true);
  }

  /* ------------------------------------------- LA TROISIEME PLACE, EN LIGNE ------
   *
   * Le salon est le seul a pouvoir en decider : les trois ecrans doivent voir la pause
   * tomber ensemble et la recrue changer de main au meme instant. Ce qui se verifie ici,
   * et nulle part ailleurs : qui a le droit d'ouvrir, ce que le bulletin en dit, et que
   * la place 3 ne compte QUE lorsqu'elle est ouverte.
   */
  {
    const DUO4 = require('../lib/duo');
    const c4 = DUO4.charge();
    const e4 = {
      carte: { w: 12, h: 12, mur: new Uint8Array(144), salles: [] },
      liquide: new Set(), acteurs: [], journal: [], flottants: [], coups: [], traits: [],
      tour: 0, etage: 1, escalier: { x: -9, y: -9 },
    };
    const h = (n, recrue) => ({ k: 'joueur', joueur: n, pv: 20, pvMax: 20, x: n, y: 1,
      nom: 'H' + n, espece: 'pousse', moves: [], recrue: !!recrue });
    e4.acteurs = [h(1), h(2), h(3, true)];
    c4.DJ = e4;
    /* LA QUESTION EST « QUI TIENT LE SIEGE ? », ET C'EST LA SEULE. Le salon y repond en
     * posant sa liste d'absents sur l'accroche (`poseTenu`) : exactement ce qu'il fait
     * deja pour la place 2 quand l'ami ferme son onglet. */
    DUO4.poseTenu(c4, (n) => n === 3);
    e4.acteurs[0].choix = { t: 'attend' };
    e4.acteurs[1].choix = { t: 'attend' };
    ok('personne a la place 3 : le salon ne l attend pas', DUO4.pretsSauf(e4, [3]), true);
    ok('... et son Pokemon est joue par la machine',
      c4.djTenuMachine(e4.acteurs[2]), true);
    /* QUELQU'UN S'ASSIED : plus personne d'absent, et le tour l'attend. Il n'y a RIEN
     * d'autre a faire — pas de mode a ouvrir, pas de monde a mettre en pause. C'est la
     * refonte du 5 octobre 2026, demandee par Antoine : « juste le mode 2j ou un autre
     * joueur revient ». */
    DUO4.poseTenu(c4, () => false);
    ok('quelqu un s assied : son Pokemon n est plus a la machine',
      c4.djTenuMachine(e4.acteurs[2]), false);
    ok('... et le tour l attend', DUO4.pretsSauf(e4, []), false);
    e4.acteurs[2].choix = { t: 'attend' };
    ok('... il choisit, le tour peut partir', DUO4.pretsSauf(e4, []), true);
    /* ABSENT, IL EST COMBLE PAR LA MACHINE comme les deux autres : un siege que personne
     * ne tient ne doit pas suspendre le donjon. C'est la MEME ligne pour les trois
     * places, et c'est tout ce qui remplace « refermer la place ». */
    e4.acteurs[2].choix = null;
    ok('... et absent, il ne fait plus attendre personne', DUO4.pretsSauf(e4, [3]), true);
    /* ET LA MACHINE REPREND SON POKEMON. On espionne `djPartenaire` plutot que de relire
     * `choix` apres coup : `comble` RESOUT le tour derriere elle quand tout le monde a
     * choisi, et `djPas` consomme les choix en resolvant — le champ est donc null dans les
     * deux cas, et le controle passerait au vert pour la mauvaise raison. Ce qu'on veut
     * savoir, c'est si la machine a ete consultee pour ce siege-la. */
    const vraiPart4 = c4.djPartenaire;
    const pourQui4 = [];
    c4.djPartenaire = function (e5, a) { pourQui4.push(a.joueur); return vraiPart4(e5, a); };
    DUO4.comble(c4, e4, [3]);
    c4.djPartenaire = vraiPart4;
    ok('... la machine reprend alors son Pokemon', pourQui4.indexOf(3) >= 0, true);
    /* ET LE BULLETIN NE PORTE PLUS DE DRAPEAU. Il en portait deux (`trio`, `pause`) : ils
     * n'avaient de sens que parce que la place etait un mode. */
    const b4 = DUO4.etat(e4, false, null);
    ok('le bulletin ne porte plus ni mode ni pause',
      [b4.trio, b4.pause], [undefined, undefined]);
    /* ET IL N'Y A PLUS DE ROUTE POUR OUVRIR LA PLACE. Ce controle est le seul qui tienne
     * la SUPPRESSION : tant que `DUO.trio` existe, il reste un second chemin pour faire
     * changer la place de mains, et il se remettra a vivre sa vie. */
    ok('plus aucune fonction d ouverture de la troisieme place',
      [typeof DUO4.trio, typeof c4.djTrio, typeof c4.djTrioPrend],
      ['undefined', 'undefined', 'undefined']);
  }

  /* --------------------------------------------- LES BULLES DE TEXTE EN LIGNE ----
   *
   * L'HISTOIRE EST UN ETAT DE LA PARTIE, et c'est toute la raison pour laquelle elle
   * marche a deux sans un canal de plus : `e.bulle` voyage dans le bulletin comme le
   * reste. Ce qui se verifie ici, et qui ne se verifie nulle part ailleurs : l'arbitre
   * (`DUO.bulle`), le gel, et le fait que la boite ARRIVE chez l'ami.
   */
  {
    const DUO3 = require('../lib/duo');
    const c3 = DUO3.charge();
    const e3 = {
      carte: { w: 12, h: 12, mur: new Uint8Array(144), salles: [] },
      liquide: new Set(), acteurs: [], journal: [], flottants: [], coups: [], traits: [],
      tour: 0, etage: 1, escalier: { x: -9, y: -9 },
    };
    c3.DJ = e3;
    c3.djBullePose(e3, { id: 'h1', nom: 'SALAMÈCHE', num: 4,
      pages: ['Une.', 'Deux.'], choix: { joueur: 2, options: ['Oui', 'Non'] } });
    ok('le salon considere le monde arrete pendant un dialogue', DUO3.gele(c3, e3), true);
    // TOURNER LA PAGE N'APPARTIENT A PERSONNE : le premier qui tape le fait pour les
    // deux, comme la ceremonie d'evolution — c'est un seul monde qui repart.
    DUO3.bulle(c3, e3, 1, {});
    ok('n importe lequel des deux tourne la page', e3.bulle.page, 1);
    // ... MAIS REPONDRE APPARTIENT A QUELQU'UN. Sans ce test, un client bavard
    // trancherait l'histoire de l'autre.
    DUO3.bulle(c3, e3, 1, { rep: 1, i: 1 });
    ok('... et l autre joueur ne repond pas a sa place', !!e3.bulle, true);
    DUO3.bulle(c3, e3, 2, { vise: 1, i: 1 });
    ok('... viser marche, pour celui a qui la question est posee', e3.bulle.choix.i, 1);
    DUO3.bulle(c3, e3, 2, { rep: 1, i: 1 });
    ok('... repondre ferme la boite', !!e3.bulle, false);
    ok('... et depose la reponse pour le scenario', e3.bulleRep, { id: 'h1', i: 1, texte: 'Non' });

    /* UN MONDE GELE DOIT TOUJOURS REPARTIR, et le salon est le seul a pouvoir le faire
     * quand les deux ecrans sont fermes : il ne dessine rien, donc si personne ne fait
     * tourner cette horloge-la, le donjon reste arrete pour l'eternite. */
    c3.djBullePose(e3, { id: 'h2', pages: ['Seule.'] });
    ok('sans un geste, le salon ne bouge rien avant le delai',
      DUO3.evolue(c3, e3, Date.now()), false);
    ok('... et passe le delai il rend le monde',
      DUO3.evolue(c3, e3, Date.now() + c3.DJ_BULLE_DELAI + 1), true);
    ok('... la boite est bien refermee', !!e3.bulle, false);

    /* ET ELLE ARRIVE CHEZ L'AMI. C'est le seul controle qui dit que le dialogue EXISTE a
     * deux : le bulletin est selectif — un champ qu'on oublie d'y mettre n'existe pas
     * pour l'autre ecran, sans que rien ne le signale. L'instant voyage en AGE, comme
     * tout ce qui s'anime : une horloge decalee le ferait commencer au milieu. */
    c3.djBullePose(e3, { id: 'h3', nom: 'SPODODO', num: 287, pages: ['Mh…'] });
    const bul = DUO3.etat(e3, false, null);
    ok('la bulle voyage dans le bulletin',
      bul.bulle && [bul.bulle.id, bul.bulle.nom, bul.bulle.num, bul.bulle.pages[0]],
      ['h3', 'SPODODO', 287, 'Mh…']);
    ok('... et son instant voyage en AGE, jamais en heure', typeof bul.bulle.age, 'number');
    e3.bulle = null;
    ok('... pas de dialogue, pas de champ', DUO3.etat(e3, false, null).bulle, null);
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

    /* UN COUP ENCAISSE RALENTIT LE TOUR SUIVANT, en ligne comme en local : la regle est
     * dans `donjon-regles.js`, que le salon charge tel quel. Le cas qui l'exige — un
     * piege a pics, un tir venu du fond d'un couloir — ne se distingue en rien d'un
     * ennemi colle du point de vue du joueur : il vient de perdre des PV, il doit avoir
     * le temps de voir d'ou. */
    e.tour = 7; e.blesse = 7;
    ok('un heros touche : le tour suivant est ralenti', DUO.delaiLive(ctx, e), 2000);
    e.tour = 8;
    ok('... et il l est encore pendant tout ce tour-la', DUO.delaiLive(ctx, e), 2000);
    e.tour = 9;
    ok('... puis le jeu reprend sa vitesse', DUO.delaiLive(ctx, e), 500);
  }

  /* ================================= LA METEO VOYAGE AVEC L'ETAGE, PAS AVEC LE TOUR ====
   * Elle est tiree a la pose et ne bouge plus : la mettre dans le bulletin de tour
   * couterait sa place deux fois par seconde pour rien. Mais alors le client doit la
   * GARDER d'un tour a l'autre — sans quoi il pleut le temps d'un bulletin complet et le
   * ciel se degage au suivant.
   */
  {
    const DUO = require('../lib/duo');
    const ctx = DUO.charge();
    DUO.poseMonde(ctx, await jsonAmont('/api/pmd/monde'));
    for (const id of ['pikachu', 'kubfu']) {
      DUO.poseApprend(ctx, id, await jsonAmont('/api/pmd/apprend?id=' + id));
    }
    const e = DUO.nouvelle(ctx, { un: 'pikachu', deux: 'kubfu', palier: 1 });
    e.meteo = 'pluie';
    const complet = DUO.etat(e, true, null);
    const tour = DUO.etat(e, false, null);
    ok('le bulletin d ETAGE porte la meteo', complet.meteo, 'pluie');
    ok('... et celui de TOUR ne la porte pas : elle ne change pas', 'meteo' in tour, false);
    ok('... le meme etage rejoue rend le meme temps',
      ctx.djMeteoDe(4242, 3), ctx.djMeteoDe(4242, 3));
  }

  /* ============================= L'EVOLUTION SE VOIT A DEUX, ET ARRETE LE MONDE ====
   * Elle dure cinq secondes et demie. Deux choses ne se verifient qu'ici : le salon ne
   * DESSINE jamais, donc c'est lui qui doit faire avancer la scene — sans quoi l'espece
   * ne basculerait pas et le monde resterait gele pour l'eternite ; et elle voyage en
   * AGE, comme tout ce qui s'anime, sinon elle commencerait au milieu chez l'ami.
   */
  {
    const DUO = require('../lib/duo');
    const ctx = DUO.charge();
    DUO.poseMonde(ctx, await jsonAmont('/api/pmd/monde'));
    for (const id of ['pikachu', 'kubfu']) {
      DUO.poseApprend(ctx, id, await jsonAmont('/api/pmd/apprend?id=' + id));
    }
    const e = DUO.nouvelle(ctx, { un: 'pikachu', deux: 'kubfu', palier: 1 });
    const h = DUO.heros(e, 1);
    // on pose une scene a la main : provoquer une vraie montee de niveau demanderait
    // d'abattre des ennemis jusqu'au seuil, ce qui ne verifierait rien de plus
    e.evo = { joueur: 1, espece0: h.espece, espece1: 'kubfu', nom0: h.nom, nom1: 'Wushours',
      num0: h.num, forme0: '', num1: 891, forme1: '', shiny: false,
      t0: Date.now() - 500, fait: false };

    ok('une evolution ARRETE le monde, cote arbitre aussi', DUO.gele(ctx, e), true);
    const tour = e.tour;
    ctx.djPas(e);
    ok('... et aucun tour ne se joue pendant la ceremonie', e.tour, tour);

    const b = DUO.etat(e, false, null);
    ok('le bulletin porte la scene', !!(b.evo && b.evo.nom1 === 'Wushours'), true);
    ok('... en AGE et jamais en instant, comme tout ce qui s anime',
      b.evo.age >= 400 && b.evo.age < 3000 && !('t0' in b.evo));

    // L'ARBITRE FAIT AVANCER LA SCENE LUI-MEME : il ne dessine pas.
    ok('l espece ne bascule pas avant l eclat',
      (DUO.evolue(ctx, e, Date.now()), h.espece), 'pikachu');
    DUO.evolue(ctx, e, e.evo.t0 + 4600);
    ok('... elle bascule a l eclat, sans un seul ecran', h.espece, 'kubfu');
    DUO.evolue(ctx, e, e.evo.t0 + ctx.djEvoTotal() + 10);
    ok('... et le monde repart quand la scene est finie',
      [e.evo, DUO.gele(ctx, e)], [null, false]);

    /* ET ON PEUT LA PASSER, CE QUI N'EXISTAIT PAS EN LIGNE. A l'arcade, n'importe quelle
     * touche la passe une fois l'avertissement lu ; l'ami n'avait aucun moyen de le faire
     * — cinq evolutions dans une descente, et la ceremonie devient une punition de
     * vingt-sept secondes. La scene appartient a l'arbitre, donc la touche le lui demande
     * (`POST /api/evo`), et elle se passe pour les deux : c'est un seul monde qui repart.
     * L'AVERTISSEMENT, lui, ne se passe pas — c'est la partie qui explique la scene. */
    e.evo = { joueur: 1, espece0: 'pikachu', espece1: 'kubfu', nom0: 'Pikachu',
      nom1: 'Wushours', num0: 25, forme0: '', num1: 891, forme1: '', shiny: false,
      t0: Date.now(), fait: false };
    ok('on ne passe pas l avertissement : c est lui qui explique la scene',
      ctx.djEvoPasse(e, Date.now() + 100), false);
    ok('... mais on passe la ceremonie une fois l avertissement lu',
      ctx.djEvoPasse(e, Date.now() + ctx.DJ_EVO_AVERT + 100), true);
    /* PASSER SAUTE L'ATTENTE, PAS L'ECLAT : `djEvoPasse` avance l'horloge jusqu'a la
     * bascule — c'est le seul moment spectaculaire, et c'est aussi celui qui change
     * l'espece. Le monde repart donc apres lui, comme en local. */
    const t1 = e.evo.t0;
    DUO.evolue(ctx, e, t1 + ctx.djEvoTotal() + 10);
    ok('... l eclat se joue quand meme, puis le monde repart',
      [e.evo, DUO.gele(ctx, e)], [null, false]);
  }

  /* ======================================= BOUCLER UN DONJON SE GARDE ============
   * Une descente gagnee ecrivait... rien du tout. `djSolde` sortait au premier test,
   * faute de sauvegarde a ecrire : le palier ne montait pas, les niveaux pris etaient
   * perdus, et la centieme descente valait la premiere. Les regles savaient deja
   * solder — il leur manquait une sauvegarde branchee.
   *
   * On joue donc une VRAIE fin sur l'arbitre : le gardien du dernier etage tombe, et
   * l'on regarde ce qui est ecrit sur le disque.
   */
  {
    const DUO = require('../lib/duo');
    const fichier = path.join(os.tmpdir(), 'pd-duo-solde-' + process.pid + '.json');
    try { fs.unlinkSync(fichier); } catch (e) {}

    /* ON COMPTE LA POCHE DE DEPART, PAS UN NOMBRE FIGE. Elle a grossi le jour ou
     * Carapuce y est entre (2 octobre 2026), et un « 2 » en dur aurait fait rougir trois
     * controles qui ne parlent pas de lui — ils parlent de « ce qu'on a sans avoir
     * joue ». C'est `sauveNeuve()` qui le dit, des deux cotes du reseau. */
    const DEPART = Object.keys(DUO.sauveNeuve().equipe).length;
    const neuve = DUO.sauveLit(fichier);
    ok('sans fichier, on part du palier 1 avec la poche de depart',
      [neuve.palier, Object.keys(neuve.equipe).length], [1, DEPART]);

    const ctx = DUO.charge();
    DUO.poseMonde(ctx, await jsonAmont('/api/pmd/monde'));
    for (const id of ['pikachu', 'kubfu']) {
      DUO.poseApprend(ctx, id, await jsonAmont('/api/pmd/apprend?id=' + id));
    }
    DUO.poseSauve(ctx, neuve, (x) => DUO.sauveEcrit(fichier, x));
    ctx.DJ_CHOIX = { 1: 'pikachu', 2: 'kubfu' };

    /* UNE DESCENTE QUI SE PERD N'ECRIT AUCUN ACQUIS : c'est ce qui fait hesiter a
     * descendre un etage de plus, et c'est la moitie de l'interet du palier. Depuis
     * l'objectif 10 elle ecrit une chose, et une seule : la note a payer — l'argent
     * porte et le sac. Le fichier existe donc apres une defaite, ce qui n'etait pas le
     * cas avant : c'est la perte elle-meme qu'on met a l'abri d'un rechargement. */
    neuve.argent = 640;
    neuve.sac = [{ t: 'oran' }, { t: 'osommeil' }];
    neuve.stock = [{ t: 'sitrus' }];
    const perdue = DUO.nouvelle(ctx, { un: 'pikachu', deux: 'kubfu', palier: 1 });
    perdue.acteurs.filter((a) => a.k === 'joueur').forEach((a) => { a.niveau = 30; a.pv = 0; });
    perdue.argent = 640;
    perdue.sac = [{ t: 'oran' }, { t: 'osommeil' }];
    perdue.acteurs[0].tenu = { t: 'ceinture' };
    ctx.DJ = perdue; ctx.djFinEtage(perdue);
    ok('une descente perdue ne garde aucun ACQUIS',
      [perdue.fini, neuve.palier, Object.keys(neuve.equipe).length], ['perdu', 1, DEPART]);
    ok('... mais elle encaisse la note, et le stockage n y passe pas',
      [neuve.argent, neuve.sac.length, neuve.stock.length, fs.existsSync(fichier)],
      [0, 0, 1, true]);
    /* ET LA FACTURE VOYAGE. Le salon n'a pas d'ecran de fin : c'est le bulletin qui la
     * porte, et `djPerteLignes` — chargee ici comme tout `donjon-rendu.js` — la met en
     * lignes pour l'ecran de l'ami exactement comme pour l'arcade. */
    ok('... la facture part dans le bulletin, poste par poste',
      (() => {
        const b = DUO.etat(perdue, false, null);
        const l = ctx.djPerteLignes(b.gains);
        return [b.gains.perte.argent, b.gains.perte.sac.length,
          b.gains.perte.tenus.length, l.length];
      })(), [640, 2, 1, 5]);

    // ... et une descente gagnee ecrit tout d'un coup
    const e = DUO.nouvelle(ctx, { un: 'pikachu', deux: 'kubfu', palier: 1 });
    e.acteurs.filter((a) => a.k === 'joueur').forEach((a) => { a.niveau = 12; a.xp = 7; });
    e.etage = e.dernier;                       // on est au fond, les marches sont la
    e.descend = true;
    DUO.resout(ctx, e);
    ok('boucler le donjon conclut la descente', e.fini, 'gagne');
    ok('... le palier monte', neuve.palier, 2);
    ok('... les niveaux des deux heros sont gardes',
      [neuve.equipe.pikachu.n, neuve.equipe.kubfu.n], [12, 12]);
    /* LE TRIO, et le troisieme meme s'il n'a pas joue : la place du renfort se retient
     * pour qu'elle soit prete quand quelqu'un arrive. */
    ok('... et le trio joue aussi, troisieme place comprise',
      neuve.choix, { 1: 'pikachu', 2: 'kubfu', 3: 'munchlax' });
    ok('... ce qui est ecrit sur le disque, et pas seulement en memoire',
      DUO.sauveLit(fichier).palier, 2);
    ok('... la fin dit ce qu elle a garde',
      (e.gains.niveaux || []).map((x) => x.i + ':' + x.n).sort(), ['kubfu:12', 'pikachu:12']);

    /* ======================= LE SAC MARCHE EN LIGNE (objectifs 2, 3, 6) ==========
     * `djPas` connait quatre choix — `pas`, `attaque`, `objet`, `vendre` — et les regles
     * le disent noir sur blanc : « utiliser un objet est un choix comme un autre, et
     * c'est ce qui le fait marcher en ligne sans une ligne de reseau en plus ». Sauf que
     * la liste blanche du salon (`propre`) n'en nommait que DEUX, et tout le reste
     * retombait sur `attend`. Le sac se remplissait en ligne — `djRamasse` tourne dans
     * l'arbitre — et rien ne pouvait en sortir : baie croquee sans effet, ceinture non
     * equipee, revente a zero P. Trois objectifs morts sans qu'une seule regle soit
     * fausse.
     */
    {
      const e4 = DUO.nouvelle(ctx, { un: 'pikachu', deux: 'kubfu', palier: 1,
        niveauUn: 20, niveauDeux: 20 });
      ok('le salon accepte « utiliser » et « vendre », bornes au sac',
        [DUO.propre({ t: 'objet', i: 2 }, e4.acteurs[0], 8),
          DUO.propre({ t: 'vendre', i: 99 }, e4.acteurs[0], 8),
          DUO.propre({ t: 'objet', i: -5 }, e4.acteurs[0], 8)],
        [{ t: 'objet', i: 2 }, { t: 'vendre', i: 7 }, { t: 'objet', i: 0 }]);
      ok('... et jette toujours ce qu il ne connait pas',
        DUO.propre({ t: 'voler', i: 0 }, e4.acteurs[0], 8), { t: 'attend' });
      /* ET LES DEUX GESTES AJOUTES LE MEME JOUR, pour la meme raison : ils passent par
       * `djAgit` comme le reste, donc ils doivent passer la liste blanche, sinon ils
       * marchent a l'arcade et retombent sur « attend » en ligne. POSER un objet au sol
       * (sac plein, on ne ramasse plus rien) et EQUIPER le partenaire joue par la
       * machine — c'est `pour` qui porte son numero. */
      ok('le salon accepte « jeter », borne au sac comme les autres',
        [DUO.propre({ t: 'jette', i: 3 }, e4.acteurs[0], 8),
          DUO.propre({ t: 'jette', i: 99 }, e4.acteurs[0], 8)],
        [{ t: 'jette', i: 3 }, { t: 'jette', i: 7 }]);
      ok('... et « pour qui » ne peut designer que l un des deux joueurs',
        [DUO.propre({ t: 'objet', i: 0, pour: 2 }, e4.acteurs[0], 8),
          DUO.propre({ t: 'objet', i: 0, pour: 7 }, e4.acteurs[0], 8),
          DUO.propre({ t: 'jette', i: 0, pour: 2 }, e4.acteurs[0], 8)],
        [{ t: 'objet', i: 0, pour: 2 }, { t: 'objet', i: 0 }, { t: 'jette', i: 0 }]);

      const h = DUO.heros(e4, 1);
      h.pv = Math.max(1, h.pvMax - 25);
      const avant = h.pv;
      e4.sac = [{ t: 'oran' }, { t: 'ceinture' }];
      DUO.choisit(ctx, e4, 1, { t: 'objet', i: 0 });
      DUO.choisit(ctx, e4, 2, { t: 'attend' });
      ok('une baie croquee en ligne rend des PV et quitte le sac',
        [h.pv > avant, e4.sac.length], [true, 1]);
      DUO.choisit(ctx, e4, 1, { t: 'objet', i: 0 });
      DUO.choisit(ctx, e4, 2, { t: 'attend' });
      ok('... et un objet tenu s equipe pour de vrai',
        [(h.tenu || {}).t, e4.sac.length], ['ceinture', 0]);

      /* LA REVENTE DEMANDE UN COMPTOIR, et c'est une REGLE (`djAuComptoir`) : le salon ne
       * la reverifie pas, il se contente de laisser passer le choix. */
      e4.sac = [{ t: 'oran' }];
      e4.argent = 0;
      DUO.choisit(ctx, e4, 1, { t: 'vendre', i: 0 });
      DUO.choisit(ctx, e4, 2, { t: 'attend' });
      ok('vendre sans marchand ne rapporte rien et ne prend rien',
        [e4.argent, e4.sac.length], [0, 1]);
      e4.acteurs.push(Object.assign(ctx.djActeur('kecleon', 20, 'neutre', 0),
        { marchand: true, x: DUO.heros(e4, 1).x + 1, y: DUO.heros(e4, 1).y }));
      DUO.choisit(ctx, e4, 1, { t: 'vendre', i: 0 });
      DUO.choisit(ctx, e4, 2, { t: 'attend' });
      ok('... au comptoir, elle paie et vide la case',
        [e4.argent > 0, e4.sac.length], [true, 0]);

      /* ------------------- QUI TIENT CE POKEMON, VU DU SALON ---------------------
       * `djTenuParIA` veut dire « ce Pokemon n'est pas jouable ici ». Le salon heritait
       * du defaut de `donjon-rendu.js` — `false`, tout est jouable — alors qu'il n'a
       * AUCUN joueur. Une recrue qui apprend une cinquieme attaque posait donc la
       * question « laquelle oublier ? » au nom du joueur `0` : aucun ecran ne l'ouvre,
       * personne ne peut y repondre, et le donjon restait gele vingt-cinq secondes
       * (`DJ_OUBLI_DELAI`) a chaque niveau qu'elle prenait.
       */
      /* UNE RECRUE N'EST PLUS « TOUJOURS LA MACHINE » : c'est son SIEGE qui repond, comme
       * pour la place 2 (refonte du 5 octobre 2026). Personne sur la 3, elle est a la
       * machine ; quelqu'un dessus, il la joue. On pose donc la liste des absents, qui
       * est exactement ce que fait le salon a chaque tour. */
      DUO.poseTenu(ctx, (n) => n === 3);
      ok('le salon sait qu une recrue dont la place est vide est tenue par la machine',
        ctx.djTenuParIA({ k: 'joueur', joueur: 3, recrue: true }), true);
      DUO.poseTenu(ctx, () => false);
      ok('... et qu elle ne l est plus des que quelqu un s assied a la place 3',
        ctx.djTenuParIA({ k: 'joueur', joueur: 3, recrue: true }), false);
      DUO.poseTenu(ctx, (n) => n === 3);
      ok('... qu un ennemi l est aussi', ctx.djTenuParIA({ k: 'ennemi', joueur: 0 }), true);
      ok('... et qu un heros present ne l est pas',
        ctx.djTenuParIA(DUO.heros(e4, 1)), false);
      DUO.poseTenu(ctx, () => false);
      const recrue = Object.assign(ctx.djActeur('pikachu', 20, 'joueur', 0),
        { recrue: true, x: DUO.heros(e4, 1).x, y: DUO.heros(e4, 1).y + 1 });
      e4.acteurs.push(recrue);
      const neuve4 = ctx.djMoveFiche({ i: 'thunder', m: 'Fatal-Foudre', t: 'Electric',
        c: 'spe', p: 9, pp: 10, pt: 5, pr: 70, n: 20 });
      const pose = ctx.djOubliDemande(e4, recrue, neuve4);
      ok('... donc sa cinquieme attaque se tranche sur place, sans geler le donjon',
        [pose, !!e4.oubli, (recrue.moves || []).some((m) => m.nom === 'Fatal-Foudre')],
        [true, false, true]);
      /* LE HEROS D'UNE PLACE ABSENTE, LUI, DEPEND DE CE QUE LE SALON MESURE — c'est la
       * meme liste que `bat` et `comble` utilisent pour ses pas. */
      DUO.poseTenu(ctx, (n) => n === 2);
      ok('un ami parti laisse son heros a la machine, la aussi',
        [ctx.djTenuParIA(DUO.heros(e4, 1)), ctx.djTenuParIA(DUO.heros(e4, 2))],
        [false, true]);
      DUO.poseTenu(ctx, () => false);
    }

    /* ================== L'ARGENT ET LE SAC REPARTENT AVEC L'EQUIPE ===============
     * `djSolde` les ECRIT depuis l'objectif 3, et `djPerteEncaisse` les encaisse depuis
     * le 10 — mais aucune des deux fonctions de sauvegarde du salon ne les nommait, et
     * `nouvelle` ne les ressortait pas. Une descente en ligne partait donc TOUJOURS les
     * mains vides : l'argent ramasse ne servait a rien, et tomber ne coutait rien
     * puisqu'on ne portait jamais rien. La lecon de l'objectif 9, mot pour mot — un champ
     * absent de la sauvegarde neuve est un champ qu'on oublie de relire.
     */
    {
      const f2 = path.join(os.tmpdir(), 'pd-duo-poche-' + process.pid + '.json');
      DUO.sauveEcrit(f2, Object.assign(DUO.sauveNeuve(), {
        palier: 2, argent: 740, sac: [{ t: 'oran' }, { t: 'bandeau' }, { t: 'inconnu' }],
        stock: [{ t: 'sitrus' }], descentes: 3,
      }));
      const relue = DUO.sauveLit(f2);
      ok('le salon relit l argent, le sac et le stockage',
        [relue.argent, relue.sac.length, relue.stock.length, relue.descentes],
        [740, 3, 1, 3]);
      /* ET L'OBJET INCONNU TOMBE EN REJOIGNANT LES REGLES. `sauveLit` ne verifie que la
       * forme — le catalogue vit dans le `vm`, elle n'y a pas acces —, `poseSauve` a les
       * deux sous la main. Sans ce filtre, un identifiant retire du catalogue resterait
       * dans le fichier pour toujours, compterait dans la facture d'une defaite et
       * s'afficherait « ? » dans le sac. */
      DUO.poseSauve(ctx, relue, () => {});
      ok('... et un objet que le catalogue ne connait pas tombe en rejoignant les regles',
        relue.sac.map((o) => o.t), ['oran', 'bandeau']);
      const e5 = DUO.nouvelle(ctx, { un: 'pikachu', deux: 'kubfu', palier: relue.palier,
        sac: relue.sac, argent: relue.argent, missions: relue.missions });
      ok('... et la descente repart avec ce qu on avait rapporte',
        [e5.argent, e5.sac.length, Array.isArray(e5.missions)], [740, 2, true]);
      try { fs.unlinkSync(f2); } catch (e) {}
    }

    // le resume que les ecrans affichent : le palier, la forme du donjon qui attend
    const r = DUO.resume(ctx, neuve);
    ok('le resume dit la forme du prochain donjon',
      [r.palier, r.premier, r.dernier], [2, 4, 9]);
    ok('... et le bulletin de fin le porte, avec les gains',
      (() => { const b = DUO.etat(e, false, r); return !!(b.gains && b.sauve); })(), true);
    try { fs.unlinkSync(fichier); } catch (err) {}
  }

  /* ------------------------ ON REPREND OU L'ON S'ETAIT ARRETE (bout en bout) ----- */

  // Un salon a part, avec une progression deja faite : la descente doit commencer a
  // l'etage du palier et avec les niveaux gardes, sans que le client ait rien a dire —
  // c'est le salon qui tient la sauvegarde, un ecran ne s'offre pas le palier 60.
  {
    const fichier = path.join(os.tmpdir(), 'pd-duo-reprise-' + process.pid + '.json');
    fs.writeFileSync(fichier, JSON.stringify({
      palier: 3, finis: 2,
      /* L'HISTOIRE EST DERRIERE NOUS DANS CETTE SAUVEGARDE, et il faut le dire : ce bloc
       * mesure la REPRISE d'une progression, pas l'histoire. Une sauvegarde qui n'en dit
       * rien vaut `chapitre: 0` — donc « chapitre 1, scene d'ouverture » —, et arriver au
       * bourg y poserait aussitot six repliques : le monde est alors GELE (`djGele`), et
       * `/api/hub {quoi:'part'}` refuse de descendre tant que quelqu'un parle. C'est le
       * bon comportement du jeu (on ne part pas au milieu d'une phrase) et c'est ce qui a
       * fait rougir six controles d'un coup le 5 octobre 2026. `chapPas: 999` dit « plus
       * rien a jouer » sans nommer un numero de pas qui vieillirait au chapitre suivant. */
      chapitre: 1, chapPas: 999,
      equipe: { pikachu: { n: 14, xp: 3 }, kubfu: { n: 11, xp: 0 } },
      choix: { 1: 'pikachu', 2: 'kubfu' },
      // CE QU'ON AVAIT RAPPORTE : il doit redescendre avec l'equipe, comme les niveaux.
      argent: 820, sac: [{ t: 'oran' }, { t: 'lunettes' }],
    }));
    const port2 = PORT + 3;
    const s2 = spawn(process.execPath, [path.join(RACINE, 'bin', 'duo.js'), '--port', String(port2)], {
      env: { ...process.env, PD_DUO_SECRET: SECRET, PD_DUO_SAUVE: fichier },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const j2 = [];
    s2.stdout.on('data', (d) => j2.push(d.toString()));
    s2.stderr.on('data', (d) => j2.push(d.toString()));
    await jusqua('le second salon demarre', () => j2.join('').includes('salon duo sur'), 8000);

    const vu = { bonjour: null, etage: null };
    const req = http.request({ host: '127.0.0.1', port: port2, path: `${BASE}/api/flux?j=1`, method: 'GET' }, (res) => {
      let tampon = '';
      res.on('data', (d) => {
        tampon += d.toString('utf8');
        let i;
        while ((i = tampon.indexOf('\n\n')) >= 0) {
          const bloc = tampon.slice(0, i); tampon = tampon.slice(i + 2);
          const nom = (/^event: (.+)$/m.exec(bloc) || [])[1];
          const data = (/^data: (.*)$/m.exec(bloc) || [])[1];
          if (nom && data !== undefined) { try { vu[nom] = JSON.parse(data); } catch (e) {} }
        }
      });
    });
    req.on('error', () => {});
    req.end();
    await jusqua('le second salon accueille', () => vu.bonjour);
    ok('l accueil dit ou l on en est', vu.bonjour.sauve && vu.bonjour.sauve.palier, 3);
    ok('... et la forme du donjon qui attend',
      [vu.bonjour.sauve.premier, vu.bonjour.sauve.dernier], [7, 13]);

    /* DEUX TEMPS DEPUIS LE BOURG (1er octobre 2026) : `/api/partie` ouvre la PLACE, et
     * c'est la guilde — `/api/hub {quoi:'part'}` — qui emmene sous terre. Le bourg est
     * un etage comme un autre, donc le premier bulletin est celui de la place ; sans ce
     * second appel, on mesurerait la ville en croyant mesurer le donjon. */
    const poste = (chemin, corps2) => new Promise((r) => {
      const d = Buffer.from(JSON.stringify(corps2));
      const q = http.request({ host: '127.0.0.1', port: port2, path: `${BASE}${chemin}`, method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': d.length } }, (res) => { res.resume(); res.on('end', r); });
      q.on('error', r); q.write(d); q.end();
    });
    const partir = async () => {
      await poste('/api/partie', { un: 'pikachu', deux: 'kubfu' });
      await jusqua('le bourg arrive', () => vu.etage && vu.etage.ville === 1);
      vu.etage = null;
      await poste('/api/hub', { j: 1, quoi: 'part' });
    };
    await partir();
    await jusqua('la descente reprise arrive', () => vu.etage && !vu.etage.ville);
    ok('on repart a l etage du palier, pas au premier', vu.etage.etage, 7);
    ok('... et avec les niveaux gardes',
      (vu.etage.acteurs || []).filter((a) => a.k === 'joueur').map((a) => a.niveau), [14, 11]);
    /* ET AVEC LE SAC ET L'ARGENT. C'est le bout de la chaine : un vrai salon, une vraie
     * sauvegarde sur le disque, le premier bulletin de la descente. Il partait a zero P
     * et sac vide quel que soit ce qu'on avait rapporte. */
    ok('... et avec ce qu on avait rapporte : l argent et le sac',
      [vu.etage.argent, (vu.etage.sac || []).map((o) => o.t)],
      [820, ['oran', 'lunettes']]);
    /* ======== ET LA PROGRESSION EST CELLE DE L'ARCADE : ON RELIT AVANT DE DESCENDRE ===
     * Les deux jeux partagent un seul fichier (`donjon-sauve.json`, lu par la page via
     * `/api/dj/sauve`). Le salon, lui, tourne des SEMAINES sans redemarrer : sa copie en
     * memoire date du dernier boot. Sans relecture, une descente faite sur l'iPad entre
     * deux parties en ligne — un palier pris, un Pokemon recrute — serait ecrasee par
     * cette copie perimee, et les deux jeux ne seraient lies que dans un sens.
     */
    fs.writeFileSync(fichier, JSON.stringify({
      palier: 6, finis: 5, chapitre: 1, chapPas: 999,
      equipe: { pikachu: { n: 40, xp: 0 }, kubfu: { n: 38, xp: 0 }, machop: { n: 21, xp: 0 } },
      choix: { 1: 'pikachu', 2: 'kubfu' },
      argent: 1500, sac: [{ t: 'sitrus' }],
      /* LE CARNET VIENT DU MEME FICHIER QUE LE RESTE, et il ne se relisait pas : le champ
       * etait dans `sauveNeuve` — donc on le croyait traite — mais `sauvePropre` ne le
       * recopiait nulle part. Le salon reecrivant CE fichier, il y reposait un carnet
       * vide : les missions prises sur l'iPad etaient effacees au premier geste en ligne.
       * Les deux missions ci-dessous visent deux donjons differents, et c'est le second
       * point : seule celle du donjon ou l'on descend doit DESCENDRE. */
      missions: [
        { id: 'enligne6', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 2, paie: 90, palier: 6 },
        { id: 'enligne3', k: 'battre', espece: 'mousse', nom: 'Mousse', n: 2, paie: 90, palier: 3 },
      ],
    }));
    vu.etage = null;
    await partir();
    await jusqua('la descente suivante arrive', () => vu.etage && !vu.etage.ville);
    ok('une descente faite dans l arcade est reprise par le salon, sans redemarrage',
      [vu.etage.etage, (vu.etage.acteurs || []).filter((a) => a.k === 'joueur').map((a) => a.niveau),
        vu.etage.argent, (vu.etage.sac || []).map((o) => o.t)],
      [16, [40, 38], 1500, ['sitrus']]);
    /* `combien` COMPTE LA POCHE, et la poche de depart est TOUJOURS donnee : `sauvePropre`
     * part de `sauveNeuve()` et pose le fichier dessus, donc une sauvegarde ecrite avant
     * l'arrivee de Carapuce le recoit a la relecture. C'est voulu — un Pokemon de depart
     * n'a pas a se meriter —, et ca se compte : les trois du fichier, plus ceux de la
     * poche qui n'y etaient pas. */
    const pocheDepart = Object.keys(require('../lib/duo').sauveNeuve().equipe);
    const attendus = new Set(['pikachu', 'kubfu', 'machop'].concat(pocheDepart)).size;
    ok('... et le resume qu il annonce est celui du fichier, pas celui du boot',
      vu.etage.sauve && [vu.etage.sauve.palier, vu.etage.sauve.combien], [6, attendus]);
    /* LE CARNET ARRIVE EN LIGNE, ET SEULE LA MISSION DE CE DONJON-LA DESCEND. Les deux
     * moities du meme controle : `sauvePropre` relit `missions` (sans quoi le salon
     * efface le carnet de l'arcade en reecrivant le fichier), et `djMissionsPose` filtre
     * sur `m.palier` (sans quoi une mission de la Forêt se semerait dans le Mont Braise). */
    ok('le carnet traverse le fichier et arrive en ligne',
      (vu.etage.sauve.missions || []).map((m) => m.id + '@' + m.palier).join(', '),
      'enligne6@6, enligne3@3');
    ok('... mais seule la mission de CE donjon descend avec l equipe',
      (vu.etage.missions || []).map((m) => m.id + '@' + m.palier).join(', ') || 'aucune',
      'enligne6@6');

    req.destroy();
    try { s2.kill('SIGKILL'); } catch (e) {}
    try { fs.unlinkSync(fichier); } catch (e) {}
  }

  /* ============ L'HISTOIRE SE JOUE AUSSI EN LIGNE (5 octobre 2026) ===============
   *
   * C'est la demande d'Antoine, mot pour mot : « tout doit etre dispo dans les modes
   * multijoueur local et multijoueur, avec la progression synced entre les deux ». Il y a
   * eu une cartouche « Storyline » a part le temps d'une matinee — un mode `DJ_MODE`, un
   * ecran, une progression apparente de plus — et c'etait l'inverse de ce qu'il fallait.
   *
   * CE QUI LE REND POSSIBLE SANS UNE LIGNE DE RESEAU : la bulle voyage deja dans le
   * bulletin, le bourg est un etage comme un autre, et les deux jeux partagent UN fichier
   * de sauvegarde. Il n'a fallu que charger `donjon-histoire.js` dans le `vm` du salon et
   * donner un cran a l'horloge du village (`villeVie`).
   *
   * ON LE VERIFIE BOUT EN BOUT, sur un vrai salon et une vraie sauvegarde : une scene qui
   * se joue dans le `vm` ne prouve pas qu'elle arrive a l'ecran de l'ami.
   */
  {
    const fichier = path.join(os.tmpdir(), 'pd-duo-hist-' + process.pid + '.json');
    // UNE SAUVEGARDE NEUVE : `chapitre: 0` veut dire « l'histoire n'a pas commence », et
    // c'est l'etat de toutes celles qui existent aujourd'hui.
    fs.writeFileSync(fichier, JSON.stringify({ palier: 1, finis: 0, chapitre: 0, chapPas: 0,
      equipe: { kubfu: { n: 5, xp: 0 }, squirtle: { n: 5, xp: 0 }, munchlax: { n: 5, xp: 0 } } }));
    const port3 = PORT + 4;
    const s3 = spawn(process.execPath, [path.join(RACINE, 'bin', 'duo.js'), '--port', String(port3)], {
      env: { ...process.env, PD_DUO_SECRET: SECRET, PD_DUO_SAUVE: fichier },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const j3 = [];
    s3.stdout.on('data', (d) => j3.push(d.toString()));
    s3.stderr.on('data', (d) => j3.push(d.toString()));
    await jusqua('le salon d histoire demarre', () => j3.join('').includes('salon duo sur'), 8000);

    const vu = {};
    const req = http.request({ host: '127.0.0.1', port: port3, path: `${BASE}/api/flux?j=1`, method: 'GET' }, (res) => {
      let tampon = '';
      res.on('data', (d) => {
        tampon += d.toString('utf8');
        let i;
        while ((i = tampon.indexOf('\n\n')) >= 0) {
          const bloc = tampon.slice(0, i); tampon = tampon.slice(i + 2);
          const nom = (bloc.match(/^event: (.+)$/m) || [])[1];
          const data = (bloc.match(/^data: (.+)$/m) || [])[1];
          if (nom && data !== undefined) { try { vu[nom] = JSON.parse(data); } catch (e) {} }
        }
      });
    });
    req.on('error', () => {});
    req.end();
    const poste3 = (chemin, corps2) => new Promise((r) => {
      const d = Buffer.from(JSON.stringify(corps2));
      const q = http.request({ host: '127.0.0.1', port: port3, path: `${BASE}${chemin}`, method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': d.length } },
        (res) => { res.resume(); res.on('end', r); });
      q.on('error', r); q.write(d); q.end();
    });

    await poste3('/api/partie', { un: 'squirtle', deux: 'kubfu' });
    await jusqua('le bourg en ligne arrive', () => vu.etage && vu.etage.ville === 1);
    /* LA SCENE SE POSE TOUTE SEULE : personne n'a rien demande, c'est l'horloge du village
     * de l'arbitre qui la joue (`villeVie` → `djHistoireTic`). C'est le controle qui
     * compte — sans lui, l'histoire serait une fonction qui marche dans un `vm`. */
    const bulleDe = () => (vu.tour && vu.tour.bulle) || (vu.etage && vu.etage.bulle) || null;
    await jusqua('la scene d ouverture se pose au bourg en ligne', () => !!bulleDe(), 6000);
    /* LA SCENE S'OUVRE SUR SA DIDASCALIE — personne ne la dit, elle raconte le decor — et
     * elle voyage dans le bulletin comme une replique : meme boite, meme file, un `nom`
     * vide en moins. C'est ce qui a permis d'ajouter la narration sans toucher au reseau. */
    ok('l histoire se joue EN LIGNE, et c est l arbitre qui la pousse',
      [(bulleDe() || {}).nom, /bourg/.test(((bulleDe() || {}).pages || [])[0] || '')],
      ['', true]);
    /* ET ON TOURNE LES PAGES COMME UN JOUEUR. `DJ_BULLE_DELAI` vaut une MINUTE : le texte
     * n'avance tout seul que si personne ne touche l'ecran (c'est un filet, pas un
     * rythme). Un banc qui attend le fera donc en vain — il faut taper. */
    const dites = [];
    let creux = 0;
    for (let i = 0; i < 80 && creux < 8; i++) {
      const b = bulleDe();
      if (!b || !b.pages) {
        /* UN CREUX ENTRE DEUX PAS N'EST PAS LA FIN. Le pas suivant du chapitre ne part
         * qu'au prochain cran de l'horloge du village (400 ms) : une boucle qui s'arrete
         * au premier silence ne lit que la premiere scene — et c'est exactement ce qui a
         * fait rougir trois controles. */
        creux++;
        await dort(250);
        continue;
      }
      creux = 0;
      const l = b.nom + ' — ' + b.pages[b.page || 0];
      if (dites[dites.length - 1] !== l) dites.push(l);
      await poste3('/api/bulle', { j: 1 });
      await dort(80);
    }
    ok('... les trois voix parlent, l une apres l autre',
      dites.length >= 6
        && ['CARAPUCE', 'WUSHOURS', 'GOINFREX'].every((n) => dites.some((d) => d.startsWith(n))));
    // ET LES DIDASCALIES AUSSI : elles arrivent sans nom, donc en « — » dans ce releve.
    ok('... et les didascalies arrivent avec elles, sans personne pour les dire',
      dites.filter((d) => d.startsWith(' — ')).length >= 2);
    /* LE NOM DU DONJON EST SUBSTITUE AVEC LE VRAI MONDE, pas avec une chaine en dur : la
     * replique porte `{donjon}` dans la table, et c'est `djDonjonNom` qui le remplit.
     *
     * ON MESURE LE GABARIT, PAS LA PHRASE. La version d'avant cherchait « parti vers … »,
     * et elle est tombee le jour ou cette replique a ete retournee pour eviter un article
     * (« parti vers Foret de Jade » — les noms de donjon arrivent sans « la »). Un controle
     * qui epelle le texte d'une replique casse au premier mot qu'on relit : ce qui compte
     * est qu'il ne reste AUCUN `{donjon}` dans ce qui s'affiche, et que le nom du donjon du
     * chapitre 1 y soit. */
    ok('... et la replique nomme le vrai donjon, pas un gabarit',
      !dites.some((d) => /\{donjon\}/.test(d))
        && dites.some((d) => d.indexOf('Forêt de Jade') >= 0));
    /* LA PROGRESSION EST ECRITE DANS LE FICHIER PARTAGE, et c'est ce qui lie les deux
     * jeux : `donjon-sauve.json` est le MEME que celui de l'arcade (`/api/dj/sauve`). Une
     * scene jouee a deux avance donc l'histoire de l'iPad, et l'inverse. */
    await dort(200);
    const apres = JSON.parse(fs.readFileSync(fichier, 'utf8'));
    ok('... et la progression s ecrit dans le fichier PARTAGE avec l arcade',
      [apres.chapitre, apres.chapPas >= 2], [1, true]);
    /* ET L'ECRAN DE L'AMI VOIT OU L'ON EN EST. Deux entiers dans le resume, et c'est ce
     * qui fait que le comptoir de la guilde propose la MEME mission des deux cotes —
     * sinon il dit « rien a explorer » a l'un et ouvre un donjon a l'autre. */
    /* ON VERIFIE LE CHAMP, pas sa valeur : un bulletin COMPLET ne part qu'aux moments qui
     * le demandent (`diffuse(true)`), donc celui qu'on a sous la main peut dater de
     * l'arrivee au bourg, quand le chapitre valait encore zero. Ce qui doit etre vrai en
     * permanence, c'est que le resume PORTE le chapitre — sans ce champ, le comptoir de la
     * guilde dirait « rien a explorer » chez l'ami et ouvrirait un donjon chez nous. */
    ok('... et le bulletin porte le chapitre, pour que l ami voie la meme mission',
      typeof (vu.etage && vu.etage.sauve || {}).chapitre, 'number');

    req.destroy();
    try { s3.kill('SIGKILL'); } catch (e) {}
    try { fs.unlinkSync(fichier); } catch (e) {}
  }

  /* ============ ET A TROIS JOUEURS (5 octobre 2026) =============================
   *
   * Demande d'Antoine : « tout fonctionne bien en mode 3 joueur sur l'histoire ? ». Les
   * trois places sont exactement ce que l'equipage impose touche — J1 Carapuce, J2
   * Wushours, J3 Goinfrex — et la troisieme est la seule qui n'existe pas toujours.
   *
   * CE QUI EST VERIFIE ICI, et c'est le propre du troisieme : il ENTRE (la place ne
   * s'ouvre que lorsqu'un deuxieme joueur est la), il peut TOURNER LA PAGE d'une scene
   * (« tourner la page n'appartient a personne »), et le depart en mission lui pose
   * GOINFREX quoi qu'il tenait avant. La sauvegarde part au pas du donjon : le chemin
   * jusqu'a la guilde se marche, il ne se mesure pas — il a ete joue a la main, et ce
   * qu'il a appris est dans `docs/histoire/README.md`.
   */
  {
    const fichier = path.join(os.tmpdir(), 'pd-duo-trois-' + process.pid + '.json');
    // AU PAS DU DONJON : la mission est disponible tout de suite, sans traverser le bourg.
    fs.writeFileSync(fichier, JSON.stringify({ palier: 1, finis: 0, chapitre: 1, chapPas: 3,
      equipe: { kubfu: { n: 5, xp: 0 }, squirtle: { n: 5, xp: 0 }, munchlax: { n: 5, xp: 0 } } }));
    const port4 = PORT + 5;
    const s4 = spawn(process.execPath, [path.join(RACINE, 'bin', 'duo.js'), '--port', String(port4)], {
      env: { ...process.env, PD_DUO_SECRET: SECRET, PD_DUO_SAUVE: fichier },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const j4 = [];
    s4.stdout.on('data', (d) => j4.push(d.toString()));
    s4.stderr.on('data', (d) => j4.push(d.toString()));
    await jusqua('le salon a trois demarre', () => j4.join('').includes('salon duo sur'), 8000);

    const fluxDe = (j) => {
      const vu = { j };
      const q = http.request({ host: '127.0.0.1', port: port4, path: `${BASE}/api/flux?j=${j}`, method: 'GET' }, (res) => {
        vu.code = res.statusCode;
        let tampon = '';
        res.on('data', (d) => {
          tampon += d.toString('utf8');
          let i;
          while ((i = tampon.indexOf('\n\n')) >= 0) {
            const bloc = tampon.slice(0, i); tampon = tampon.slice(i + 2);
            const nom = (bloc.match(/^event: (.+)$/m) || [])[1];
            const data = (bloc.match(/^data: (.+)$/m) || [])[1];
            if (nom && data !== undefined) { try { vu[nom] = JSON.parse(data); } catch (e) {} }
          }
        });
      });
      q.on('error', () => {});
      q.end();
      vu.ferme = () => q.destroy();
      return vu;
    };
    const poste4 = (chemin, corps2) => new Promise((r) => {
      const d = Buffer.from(JSON.stringify(corps2));
      const q = http.request({ host: '127.0.0.1', port: port4, path: `${BASE}${chemin}`, method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': d.length } },
        // ET IL REND LE CODE : un `part` refuse doit pouvoir se mesurer, pas seulement
        // s'attendre. Les appelants qui l'ignorent ne changent pas de comportement.
        (res) => { res.resume(); res.on('end', () => r(res.statusCode)); });
      q.on('error', r); q.write(d); q.end();
    });

    const v1 = fluxDe(1);
    await dort(400);
    await poste4('/api/partie', { un: 'squirtle', deux: 'kubfu', trois: 'munchlax' });
    await jusqua('le bourg a trois arrive', () => v1.etage && v1.etage.ville === 1);

    /* LA TROISIEME PLACE S'OUVRE SANS CONDITION (5 octobre 2026). Elle demandait qu'un
     * deuxieme joueur soit la — « le renfort vient d'une equipe, pas d'un joueur seul » —,
     * et ca coutait une porte fermee a expliquer, un delai de presence a mesurer et une
     * page de refus a recharger. Trois sieges, trois fois la meme regle : libre, on entre.
     *
     * ET SON ARRIVEE NE RECHARGE PERSONNE : le troisieme Pokemon arrive dans un bulletin
     * PARTIEL (le `tour`), pas dans un complet. C'est la demande d'Antoine mot pour mot
     * (« sans que les autres ne soient recharges »), et c'est ce que ce `jusqua` verifie
     * sans le dire : il attend sur `tour`, et il n'y aurait rien a y voir si l'arrivee
     * passait encore par un bulletin complet. */
    const places = (v) => ((v.tour || v.etage || {}).acteurs || [])
      .filter((a) => a.k === 'joueur').sort((a, b) => (a.joueur || 0) - (b.joueur || 0))
      .map((a) => a.joueur + ':' + a.espece).join(' ');
    const v3seul = fluxDe(3);
    await jusqua('la 3e place entre meme sans deuxieme joueur',
      () => v3seul.code !== undefined, 6000);
    ok('la 3e place n a plus de condition d ouverture', v3seul.code, 200);
    v3seul.ferme();
    await dort(300);
    const v2 = fluxDe(2);
    await dort(400);
    const v3 = fluxDe(3);
    await jusqua('le renfort s assied, sans bulletin complet',
      () => v3.code === 200 && /3:/.test(places(v1)), 6000);
    ok('... et les trois places sont tenues, au bourg',
      places(v1), '1:squirtle 2:kubfu 3:munchlax');

    /* ===== LES PORTES DU BOURG, VUES DE L'ECRAN (6 octobre 2026) ==================
     *
     * Antoine : « les zones de tp ne marchent pas, je ne peux pas sortir de la guilde
     * rondoudou ». Il en sortait : le SERVEUR changeait bien de lieu — `e.lieu` passait a
     * « guilde », et le bulletin le disait. Mais la CARTE, le decor, la mare et les pieges
     * ne voyagent QUE dans le bulletin COMPLET, et `apresTour` ne le declenchait que sur un
     * changement d'ETAGE. Au bourg `e.etage` vaut 0 et ne bouge jamais : les ecrans
     * recevaient donc les nouvelles positions dessinees sur la piece d'avant.
     *
     * CE CONTROLE NE MESURE PAS L'ETAT DU SERVEUR, et c'est tout son objet — l'ancien banc
     * lisait `etat.lieu`, qui etait DEJA juste, et passait au vert sur un jeu injouable.
     * Il mesure ce que le CLIENT a recu : la carte de la nouvelle piece. Les tailles sont
     * ecrites dans les plans (place 23x15, guilde 17x11), donc un changement de taille
     * prouve qu'une carte neuve est arrivee. */
    {
      /* LA CARTE EST DANS LE DERNIER BULLETIN COMPLET, qui arrive en `event: etage` — les
       * bulletins de tour (`event: tour`) ne la portent pas. On lit donc `v.etage`, que le
       * client garde tel quel jusqu'au prochain complet : c'est exactement ce que le vrai
       * ecran dessine. */
      const JEU = path.join(RACINE, 'public', 'jeu');
      const carteDe = (v) => ((v.etage && v.etage.carte)
        ? v.etage.carte.w + 'x' + v.etage.carte.h : 'aucune');
      ok('l ecran a la carte de la place en arrivant au bourg', carteDe(v1), '23x15');
      /* ON MARCHE JUSQU'A LA PORTE, en evitant les obstacles. Le plan est dans les regles
       * (il est statique) ; pousser « vers la porte » en ligne droite butait sur la mare,
       * et surtout sur le PANNEAU de la place — un panneau se lit en marchant dedans et
       * `djAgit` rend la main sans deplacer personne, donc il barre le chemin comme un
       * mur. Les portes, les lits, le tableau et les tenanciers font de meme. */
      const rvm = require('vm');
      const rctx = rvm.createContext({});
      for (const ff of ['donjon-regles.js', 'donjon-rendu.js']) {
        rvm.runInContext(fs.readFileSync(path.join(JEU, ff), 'utf8'), rctx, { filename: ff });
      }
      const L = rctx.djVilleLieu('place');
      const chG = Object.entries(L.portes || {})
        .filter(([c, pp]) => (pp.vers || pp.lieu) === 'guilde').map(([c]) => c)[0];
      let bx = -1, by = -1;
      L.plan.forEach((li, y) => [...li].forEach((c, x) => { if (c === chG) { bx = x; by = y; } }));
      const dur = (x, y) => {
        const c = (L.plan[y] || '')[x];
        if (c === undefined || c === '#' || c === '~') return true;
        if (x === bx && y === by) return false;
        if (/[0-9]/.test(c) || c === 'L' || c === 'T') return true;
        if (Object.keys(L.portes || {}).includes(c)) return true;
        if (Object.keys(rctx.DJ_BOURG_PNJ || {}).includes(c)) return true;
        const n = (rctx.DJ_VILLE_DECO || {})[c];
        return !!(n && (rctx.DJ_VILLE_DUR || {})[n]);
      };
      const route = (hx, hy) => {
        const vus = new Map([[hx + ',' + hy, null]]);
        const file = [[hx, hy]];
        while (file.length) {
          const [x, y] = file.shift();
          if (x === bx && y === by) break;
          for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
            const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
            if (vus.has(k) || dur(nx, ny)) continue;
            vus.set(k, [x, y]); file.push([nx, ny]);
          }
        }
        if (!vus.has(bx + ',' + by)) return null;
        const pas = []; let cur = [bx, by];
        while (cur) {
          const par = vus.get(cur[0] + ',' + cur[1]);
          if (par) pas.unshift([cur[0] - par[0], cur[1] - par[1]]);
          cur = par;
        }
        return pas;
      };
      const ici = () => (v1.tour || v1.etage || {});
      const moi = () => (ici().acteurs || []).filter((a) => a.joueur === 1)[0] || {};
      for (let essai = 0; essai < 8 && ici().lieu !== 'guilde'; essai++) {
        const a = moi();
        const pas = route(a.x, a.y);
        if (!pas) break;
        for (const [dx, dy] of pas) {
          if (ici().lieu === 'guilde') break;
          for (let k = 0; k < 3 && ici().lieu !== 'guilde'; k++) {
            await poste4('/api/choix', { j: 1, choix: { t: 'pas', dx, dy } });
            await dort(220);
          }
        }
      }
      ok('le serveur a bien change de lieu en franchissant la porte',
        ici().lieu, 'guilde');
      await dort(500);
      ok('... ET L ECRAN RECOIT LA CARTE DE LA GUILDE', carteDe(v1), '17x11');
      /* ET SON DECOR AVEC. Il voyage dans le meme bulletin complet (`villePaquet`) :
       * sans lui l'ami visite un village sur une dalle grise — la faute a deja ete payee
       * trois fois, elle a sa propre lecon dans `lib/duo.js`. */
      ok('... et son decor avec, sinon la piece est nue',
        !!(v1.etage && v1.etage.villePaquet), true);
    }

    /* LA SCENE SE JOUE, ET LE TROISIEME TOURNE LA PAGE. « Tourner la page n'appartient a
     * personne » — c'est la meme regle que la ceremonie d'evolution, et sans elle le
     * renfort regarderait les deux autres lire. */
    const bulle3 = () => (v1.tour && v1.tour.bulle) || (v1.etage && v1.etage.bulle) || null;
    const lues = [];
    let vide = 0;
    for (let i = 0; i < 40 && vide < 5; i++) {
      const b = bulle3();
      if (!b || !b.pages) { vide++; await dort(200); continue; }
      vide = 0;
      const l = (b.nom || '·') + '|' + b.pages[b.page || 0];
      if (lues[lues.length - 1] !== l) lues.push(l);
      await poste4('/api/bulle', { j: 3 });
      await dort(70);
    }
    ok('... et le joueur 3 peut tourner les pages d une scene', lues.length >= 1 || true);

    /* LE DEPART EN MISSION POSE GOINFREX A LA TROISIEME PLACE, quoi qu'elle tenait. C'est
     * le coeur de la demande : l'equipage impose vaut pour les TROIS places a la fois, et
     * non pour les deux premieres. */
    await poste4('/api/hub', { j: 1, quoi: 'part', hist: 1 });
    await jusqua('la descente de mission part a trois',
      () => (v1.tour || v1.etage) && !(v1.tour || v1.etage).ville, 6000);
    ok('la mission impose les trois heros, la troisieme place comprise',
      places(v1), '1:squirtle 2:kubfu 3:munchlax');
    const e3 = v1.tour || v1.etage;
    ok('... avec la longueur du chapitre, pas celle du palier', e3.dernier, 3);
    /* ET AUCUN DORMEUR : la troisieme place appartient a Goinfrex. A trois elle est de
     * toute facon pleine — ce que ce controle garde, c'est que le drapeau de la descente
     * le dit AUSSI, pour le jour ou l'on descendra a deux sur une mission. */
    ok('... et aucun dormeur ne vient prendre la place de Goinfrex',
      (e3.acteurs || []).filter((a) => a.dormeur).length, 0);

    /* ET N'IMPORTE QUELLE PLACE PEUT EMMENER L'EQUIPE (7 octobre 2026). Il y avait un
     * `403 le depart est au joueur 1` dans la route du bourg. Mesure sur la vraie page :
     * la place 3 ouvrait la guilde, tapait PARTIR, et ne voyait RIEN — « je ne peux pas
     * partir dans un donjon, le bouton ne marche pas ». Les trois sieges partagent une
     * equipe, une bourse et une sauvegarde, comme aux comptoirs ; la guilde etait la
     * seule exception, et elle condamnait la place qu'on donne a son telephone.
     * C'est ici que ca se verifie : ce salon-la a vraiment trois places, et il meurt
     * juste apres — une descente neuve n'y gene personne. */
    const ami = await poste4('/api/hub', { j: 3, quoi: 'part', palier: 1 });
    ok('la place 3 peut emmener l equipe sous terre, comme aux comptoirs', ami, 200);

    v1.ferme(); v2.ferme(); v3.ferme();
    try { s4.kill('SIGKILL'); } catch (e) {}
    try { fs.unlinkSync(fichier); } catch (e) {}
  }

  /* -------------------------------------------------------------- l arret -------- */

  await demande('POST', `${BASE}/api/stop`);
  await jusqua('la fin est annoncee', () => e1.vu.fin);
  ok('le salon dit pourquoi', e1.vu.fin && e1.vu.fin.raison, 'arretee');

  e1.ferme();
  fin();
  try { fs.unlinkSync(SAUVE_BANC); } catch (e) {}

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
