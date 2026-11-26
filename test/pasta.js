// EMERALD PASTA — le banc de la cartouche : les regles d'ecran, puis la plomberie.
//
// CE QUI JUSTIFIE CE BANC. Deux choses s'y verifient, et aucune ne se lit dans le code :
//
//  - LES TROIS ETATS DE LARGEUR. Un `>=` ecrit `>` ne se voit que sur l'iPad, a la main,
//    en tirant la poignee de la fenetre de l'arcade — le plus cher des moyens de
//    constater une erreur d'un pixel. `public/jeu/pasta/ecran.js` est ecrit a part de la
//    page pour pouvoir etre charge ici comme un module, sans DOM ni navigateur.
//  - LES QUATRE ROUTES. La ROM, le corpus, les sauvegardes, l'etat. C'est de la
//    plomberie : des octets qui doivent traverser, un en-tete de cache qui doit etre la,
//    un nom de fichier qui ne doit PAS l'etre. On monte donc une instance d'essai avec
//    son `HOME` deplace (le `STATE_DIR` est code en dur, voir CLAUDE.md) et un
//    `PASTA_DIR` bidon : le banc ne lit pas la vraie ROM de 16 Mo et n'ecrit jamais dans
//    les vraies sauvegardes d'Antoine.
//
// L'INVARIANT QUI COMPTE LE PLUS est le dernier controle : la ROM italienne ne doit
// JAMAIS apparaitre dans `/api/roms`. Si elle y entre un jour, on la lancera depuis la
// liste des dumps — sans son ecran d'apprentissage, c'est-a-dire pour rien.
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 8894;
const RACINE = path.join(__dirname, '..');
const EC = require('../public/jeu/pasta/ecran.js');

let n = 0;
const ok = (titre, dit, va) => {
  n++;
  console.log(`${n}. ${titre} : ${dit}  ${va ? 'OK' : 'KO'}`);
  if (!va) process.exitCode = 1;
};
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

function demande(chemin, opt = {}) {
  return new Promise((res) => {
    const q = http.request({ host: '127.0.0.1', port: PORT, path: chemin,
      method: opt.method || 'GET', headers: opt.headers || {} }, (r) => {
      const bouts = [];
      r.on('data', (d) => bouts.push(d));
      r.on('end', () => {
        const brut = Buffer.concat(bouts);
        res({ code: r.statusCode, tetes: r.headers, corps: brut.toString('utf8'), octets: brut });
      });
    });
    q.on('error', () => res({ code: 0, tetes: {}, corps: '', octets: Buffer.alloc(0) }));
    if (opt.corps) q.write(opt.corps);
    q.end();
  });
}

/* --- 1. les trois etats, sans navigateur -------------------------------- */

ok('large : les deux moities', EC.etatEcran(1200, false), EC.etatEcran(1200, false) === 'deux');
ok('etroit : le jeu seul', EC.etatEcran(380, false), EC.etatEcran(380, false) === 'jeu');
/* LA BORNE EST INCLUSIVE, et ce n'est pas un detail : un iPad en portrait fait 768 px, et
 * c'est l'appareil sur lequel cette cartouche sera jouee. A un pixel pres il perdait sa
 * moitie gauche. */
ok('a la borne exacte, on garde les deux', EC.SEUIL + ' px → ' + EC.etatEcran(EC.SEUIL, false),
  EC.etatEcran(EC.SEUIL, false) === 'deux');
ok('un pixel en dessous, le jeu seul', (EC.SEUIL - 1) + ' px → ' + EC.etatEcran(EC.SEUIL - 1, false),
  EC.etatEcran(EC.SEUIL - 1, false) === 'jeu');
/* Le troisieme etat ne depend PAS de la largeur : enfonce, il tient aussi sur un grand
 * ecran — c'est une revision de vocabulaire, le jeu peut attendre debout. */
ok('le bouton enfonce gagne sur la largeur',
  EC.etatEcran(1600, true) + ' / ' + EC.etatEcran(320, true),
  EC.etatEcran(1600, true) === 'app' && EC.etatEcran(320, true) === 'app');

/* --- 2. les routes, sur une instance d'essai ---------------------------- */

(async () => {
  const maison = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-pasta-'));
  const pasta = path.join(maison, 'faux-pasta');
  fs.mkdirSync(path.join(pasta, 'rom'), { recursive: true });
  fs.mkdirSync(path.join(pasta, 'textes'), { recursive: true });
  // Une « ROM » de 64 octets : le banc verifie des en-tetes, pas un emulateur.
  fs.writeFileSync(path.join(pasta, 'rom', 'Faux - Smeraldo (Italy).gba'), Buffer.alloc(64, 7));
  fs.writeFileSync(path.join(pasta, 'textes', 'dialogues.jsonl'),
    '{"id":1,"it":"Ciao!"}\n{"id":2,"it":"Buongiorno"}\n');
  fs.writeFileSync(path.join(pasta, 'textes', 'traductions.jsonl'), '{"id":1,"fr":"Salut !"}\n');
  fs.writeFileSync(path.join(pasta, 'textes', 'mots.jsonl'), '{"mot":"ciao"}\n{"mot":"il"}\n{"mot":"di"}\n');
  fs.writeFileSync(path.join(pasta, 'textes', 'mots-fr.jsonl'), '{"mot":"ciao","fr":"salut"}\n');
  // Celui-la est dans le MEME dossier et ne doit pas sortir : c'est un etat de chantier.
  fs.writeFileSync(path.join(pasta, 'textes', 'traduction-etat.json'), '{"faits":1}');

  const pd = spawn(process.execPath, ['server.js', '--port', String(PORT), '--http', '--no-watch'],
    { cwd: RACINE, env: { ...process.env, HOME: maison, PASTA_DIR: pasta }, stdio: 'ignore' });

  for (let i = 0; i < 40; i++) {
    const r = await demande('/api/pasta/etat');
    if (r.code) break;
    await dors(250);
  }

  const rom = await demande('/api/pasta/rom.gba');
  ok('la ROM est servie avec sa taille',
    rom.code + ' ' + rom.tetes['content-length'] + ' o',
    rom.code === 200 && rom.octets.length === 64 && rom.tetes['content-length'] === '64');
  /* CACHE LONG, a l'inverse des dumps du rayon : ce fichier ne changera jamais, et 16 Mo
   * retelecharges a chaque ouverture sur de la 4G, c'est une minute par partie. */
  ok('…et en cache long, immutable', rom.tetes['cache-control'] || 'absent',
    /immutable/.test(rom.tetes['cache-control'] || ''));

  const dia = await demande('/api/pasta/texte/dialogues.jsonl');
  ok('le corpus est servi en ndjson', dia.code + ' ' + (dia.tetes['content-type'] || ''),
    dia.code === 200 && /ndjson/.test(dia.tetes['content-type'] || '')
      && dia.corps.includes('Buongiorno'));

  const etatJson = await demande('/api/pasta/texte/traduction-etat.json');
  ok('un fichier du meme dossier hors liste blanche est refuse', etatJson.code,
    etatJson.code === 404 && !etatJson.corps.includes('faits'));

  const sortie = await demande('/api/pasta/texte/..%2f..%2from%2fFaux%20-%20Smeraldo%20(Italy).gba');
  ok('un chemin qui remonte ne sort pas du dossier', sortie.code,
    sortie.code === 404 || sortie.code === 400);

  const corps = Buffer.from('UNE SAUVEGARDE');
  const pose = await demande('/api/pasta/save?quoi=sav', { method: 'POST', corps });
  const reprise = await demande('/api/pasta/save?quoi=sav');
  ok('la sauvegarde monte et redescend identique',
    pose.code + ' puis ' + reprise.code + ' « ' + reprise.corps + ' »',
    pose.code === 200 && reprise.code === 200 && reprise.corps === 'UNE SAUVEGARDE');

  const vide = await demande('/api/pasta/save?quoi=2');
  ok('un emplacement vide le DIT, il ne rend pas zero octet', vide.code, vide.code === 404);

  const faux = await demande('/api/pasta/save?quoi=../../pirate');
  ok('un emplacement invente est refuse', faux.code, faux.code === 400);

  const etat = await demande('/api/pasta/etat');
  let e = {};
  try { e = JSON.parse(etat.corps); } catch {}
  ok('l etat compte les lignes des deux corpus',
    `${e.phrasesFr}/${e.phrases} phrases, ${e.motsFr}/${e.mots} mots`,
    e.rom === true && e.phrases === 2 && e.phrasesFr === 1 && e.mots === 3 && e.motsFr === 1);

  const page = await demande('/jeu/pasta/');
  ok('la cartouche est servie a son adresse',
    page.code + (page.corps.includes('ecran.js') ? ' (charge ecran.js)' : ''),
    page.code === 200 && page.corps.includes('EJS_core') && page.corps.includes('/jeu/pasta/ecran.js'));

  const ecran = await demande('/jeu/pasta/ecran.js');
  ok('ses regles d ecran aussi', ecran.code + ' ' + (ecran.tetes['content-type'] || ''),
    ecran.code === 200 && /javascript/.test(ecran.tetes['content-type'] || ''));

  /* L'INVARIANT. Sa ROM lui appartient : elle n'est pas dans `roms/`, donc elle n'est pas
   * dans la liste des dumps, donc on ne peut pas la lancer sans son ecran. */
  const roms = await demande('/api/roms');
  ok('la ROM italienne n apparait PAS dans le rayon ordinaire',
    (roms.corps.match(/Smeraldo/) || ['absente'])[0],
    roms.code === 200 && !/Smeraldo/i.test(roms.corps));

  pd.kill('SIGTERM');
  await dors(200);
  try { fs.rmSync(maison, { recursive: true, force: true }); } catch {}
  console.log(`\n${n} controles — ${process.exitCode ? 'KO' : 'tout passe'}`);
})();
