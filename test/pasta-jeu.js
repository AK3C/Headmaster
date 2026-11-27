// EMERALD PASTA — LE BANC QUI JOUE AU JEU.
//
// CE QUI JUSTIFIE CE BANC, et il a ete ecrit trop tard : la reconnaissance de la phrase
// affichee a demande QUINZE allers-retours avec Antoine — « ca affiche la mauvaise
// phrase », « ca me dit de passer au suivant », « lettres etranges ». Chacun coutait son
// temps, et chaque diagnostic se faisait sur une phrase recopiee a la main depuis l'ecran.
// Tout cela etait automatisable : il suffisait de faire tourner le jeu ici.
//
// CE QU'ON CROYAIT IMPOSSIBLE, ET QUI NE L'EST PAS. `docs/bancs.md` dit que
// `requestAnimationFrame` ne s'execute jamais dans `chrome-headless-shell` — c'est vrai, et
// c'est pour ca qu'on a cru que le coeur ne pouvait pas tourner ici. Mais la machine a
// aussi un **Chrome complet** (`/usr/bin/google-chrome`), ou le mode headless moderne
// execute rAF. Il manquait une seule chose : `--autoplay-policy=no-user-gesture-required`,
// sans quoi le coeur rend QUATRE IMAGES et se bloque en attendant son tampon audio — le
// symptome exact documente dans `arcade.html`, et on le prenait pour « headless ne sait pas
// emuler ».
//
//   node test/pasta-jeu.js          joue l'intro et verifie la reconnaissance
//   node test/pasta-jeu.js --voir   garde les captures dans /tmp/pasta-jeu/
//
// Il dure une minute et demie : il n'est PAS dans `pd test`, on le lance quand on touche
// a la lecture de la memoire.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 8886;
const RACINE = path.join(__dirname, '..');
const PASTA = process.env.PASTA_DIR
  || path.join(process.env.HOME, '.claude', 'phone_director', 'emerald-pasta');
const PHOTOS = '/tmp/pasta-jeu';
const CHROME = process.env.PD_CHROME || '/usr/bin/google-chrome';

let n = 0;
const ok = (titre, dit, va) => {
  n++;
  console.log(`${n}. ${titre} : ${dit}  ${va ? 'OK' : 'KO'}`);
  if (!va) process.exitCode = 1;
};

/* Le jeu se pilote par `simulateInput(joueur, bouton, valeur)` — l'API du coeur, et non
 * des evenements clavier : EmulatorJS lit `keyCode`, qu'un `KeyboardEvent` fabrique ne
 * porte pas. Les numeros sont ceux de libretro : 0 = B, 3 = Start, 8 = A. */
const presse = (bouton, fois = 1, apres = 600) => `(async () => {
  const g = EJS_emulator.gameManager;
  const d = (m) => new Promise((r) => setTimeout(r, m));
  for (let i = 0; i < ${fois}; i++) {
    g.simulateInput(0, ${bouton}, 1); await d(130);
    g.simulateInput(0, ${bouton}, 0); await d(${apres});
  }
  return g.functions.getFrameNum();
})()`;

/* ON CHERCHE UN DIALOGUE, ON N'ESPERE PAS EN CROISER UN. Selon le rythme des pressions,
 * on tombe tantot sur une boite, tantot sur un menu ou un ecran de transition : un banc
 * qui appuie trois fois et regarde ce qu'il y a est un banc qui change d'avis d'une fois
 * sur l'autre. Celui-ci appuie et DEMANDE jusqu'a ce que la cartouche reconnaisse quelque
 * chose, en gardant la trace de ce qu'elle a repondu a chaque tour.
 *
 * On appelle la VRAIE fonction de la cartouche (`traduire`), pas une copie : c'est elle
 * qu'on teste. */
const chasse = `(async () => {
  const g = EJS_emulator.gameManager;
  const d = (m) => new Promise((r) => setTimeout(r, m));
  const trace = [];
  for (let k = 0; k < 14; k++) {
    g.simulateInput(0, 8, 1); await d(130); g.simulateInput(0, 8, 0); await d(700);
    await traduire();
    /* LE FRANÇAIS NE VIENT QU'AU CLIC (decision d'Antoine, 27 novembre 2026) : on clique
     * donc la partie surlignee, et on lit sa traduction la ou elle apparait. */
    const pt = document.querySelector('#phrase .pt.encours') || document.querySelector('#phrase .pt');
    if (pt) pt.click();
    const t = {
      tour: k,
      haut: (pt ? pt.querySelector('.lng-it').textContent : '').replace(/\\n/g, ' ').slice(0, 70),
      bas: (pt && pt.classList.contains('vu') ? pt.querySelector('.ptfr').textContent : '')
        .replace(/\\n/g, ' ').slice(0, 70),
      parties: document.querySelectorAll('#phrase .pt').length,
      source: $('#source').textContent || '',
    };
    trace.push(t);
    if (t.haut.length > 15) break;
  }
  return trace;
})()`;

function lance(etapes) {
  return new Promise((res) => {
    const c = spawn('node', ['bin/clic.js', `http://127.0.0.1:${PORT}/jeu/pasta/`, JSON.stringify(etapes)],
      { cwd: RACINE, env: { ...process.env, PD_CHROME: CHROME,
        PD_CLIC_FLAGS: '--autoplay-policy=no-user-gesture-required --mute-audio --enable-unsafe-swiftshader' } });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    c.on('exit', () => res(out));
  });
}

/* Les resultats sortent de `clic.js` en « > expression  =>  valeur » : on ne garde que les
 * valeurs JSON, dans l'ordre. */
function valeurs(sortie) {
  const v = [];
  for (const l of sortie.split('\n')) {
    const i = l.indexOf('  =>  ');
    if (i < 0) continue;
    try { v.push(JSON.parse(l.slice(i + 6).replace(/\s+ECHEC .*$/, ''))); } catch { v.push(null); }
  }
  return v;
}

(async () => {
  if (!fs.existsSync(CHROME)) {
    console.log('Chrome complet absent (' + CHROME + ') — rien a verifier');
    return;
  }
  if (!fs.existsSync(path.join(PASTA, 'rom'))) {
    console.log('pas de ROM dans ' + PASTA + ' — rien a verifier');
    return;
  }
  fs.mkdirSync(PHOTOS, { recursive: true });
  const maison = fs.mkdtempSync('/tmp/pd-pasta-jeu-');
  const pd = spawn(process.execPath, ['server.js', '--port', String(PORT), '--http', '--no-watch'],
    { cwd: RACINE, stdio: 'ignore', env: { ...process.env, HOME: maison, PASTA_DIR: PASTA } });
  await new Promise((r) => setTimeout(r, 9000));

  const sortie = await lance([
    6000,
    /* L'ECRAN DE CHOIX S'OUVRE AVANT LE JEU : trois emplacements, et c'est le tap sur
     * l'un d'eux qui lance le coeur (et debloque son audio au passage). Le banc choisit
     * le premier — vide, donc une partie neuve. Le bouton « TOUCHER POUR JOUER »
     * d'EmulatorJS, lui, ne doit plus exister. */
    '(document.querySelectorAll("#choixListe .slot").length + " emplacement(s)")',
    'png:' + PHOTOS + '/0-choix.png',
    '(document.querySelectorAll("#choixListe .slot")[0]||{click(){}}).click(); '
      + '(document.querySelector(".ejs_start_button") ? "bouton present" : "aucun bouton")',
    /* L'INTRO DU JEU DURE UNE DEMI-MINUTE : logos, puis la demonstration qui tourne en
     * boucle. Start la coupe, A ouvre le menu, A lance NUOVO GIOCO. */
    26000, presse(3, 1), 2000, presse(8, 2), 3000,
    `png:${PHOTOS}/1-menu.png`,
    presse(8, 1), 6000,                      // NUOVO GIOCO : le professeur commence
    `png:${PHOTOS}/2-birch.png`,
    chasse,
    `png:${PHOTOS}/3-suite.png`,
  ]);

  const v = valeurs(sortie);
  const trace = v.find((x) => Array.isArray(x)) || [];
  const lus = trace.filter((x) => x && typeof x === 'object' && 'haut' in x);
  const dit = lus.map((x) => (x.haut || '(vide)').slice(0, 40));

  ok('l ecran de choix propose les trois emplacements',
    v.find((x) => typeof x === 'string' && /emplacement/.test(x)) || 'aucun',
    v.some((x) => typeof x === 'string' && /^3 emplacement/.test(x)));

  ok('…et le tap sur l un d eux lance le jeu, sans bouton d EmulatorJS',
    v.find((x) => typeof x === 'string' && /bouton/.test(x)) || '?',
    v.includes('aucun bouton'));

  ok('le coeur tourne vraiment (le jeu avance en images)',
    (v.find((x) => typeof x === 'number') || 0) + ' images',
    v.some((x) => typeof x === 'number' && x > 600));

  ok('le discours s affiche en plusieurs parties numerotees',
    (lus.find((x) => x.parties > 1) || {}).parties + ' parties',
    lus.some((x) => x.parties > 1));

  ok('la cartouche rend une phrase pendant le discours du professeur',
    (lus.length ? lus.length + ' tour(s) — ' : '') + (dit.slice(-3).join(' | ') || 'rien'),
    lus.some((x) => x.haut && x.haut.length > 15));

  /* LA PHRASE DOIT VENIR DU JEU, pas d'un vieux tampon. On ne cherche pas un mot precis —
   * le point ou l'on arrive depend du rythme des pressions, et le discours d'ouverture a
   * plusieurs boites : « Ciao! Scusa… », « Ti trovi nel mondo… », « Bene, vuoi iniziare? »
   * On verifie donc que c'est une PHRASE DU DEBUT DU JEU, laquelle que ce soit. */
  const INTRO = /POK|BIRCH|mondo|monde|iniziare|commencer|avventura|aventure|attendere|attendre/i;
  ok('…et c est bien une phrase du debut du jeu',
    (lus.find((x) => INTRO.test(x.haut + x.bas)) || {}).haut || 'aucune',
    lus.some((x) => INTRO.test(x.haut + x.bas)));

  ok('…avec sa traduction francaise',
    (lus.find((x) => x.bas) || {}).bas || 'aucune',
    lus.some((x) => x.bas && x.bas.length > 10 && !/pas encore traduite/.test(x.bas)));

  ok('la ligne grise dit d ou vient la phrase',
    lus.map((x) => x.source).find(Boolean) || 'rien',
    lus.some((x) => /dialogue|boîte|discours/.test(x.source)));

  pd.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 300));
  try { fs.rmSync(maison, { recursive: true, force: true }); } catch {}
  if (!process.argv.includes('--voir')) {
    console.log(`\ncaptures dans ${PHOTOS}/ (1-menu, 2-birch, 3-suite)`);
  }
  console.log(`\n${n} controles — ${process.exitCode ? 'KO' : 'tout passe'}`);
})();
