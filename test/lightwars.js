/* LIGHT WARS — le banc de la visee.
 *
 * Celui-ci a besoin d'un VRAI navigateur, pas d'un faux DOM : tout ce qu'il verifie
 * tourne sur le GPU (blazeface et faceres, par WebGL). Il lance donc le salon sur un
 * port a lui, ouvre la page d'essai dans Chrome par `bin/clic.js`, et mesure les trois
 * chiffres dont depend le jeu entier :
 *
 *   1. les deux modeles se chargent et rendent un descripteur de 1024 nombres ;
 *   2. la MEME tete, vue a deux tailles, se ressemble (il faut la reconnaitre de loin) ;
 *   3. DEUX tetes differentes ne se ressemblent pas (il ne faut pas tirer sur le mauvais).
 *
 * Le 3 est le chiffre qui decide : s'il remonte vers le 2, nommer la cible par son
 * visage ne tient plus, et c'est l'approche qu'il faut changer — pas un reglage.
 * Compter une quarantaine de secondes (9 Mo de modeles a charger).
 */
const { spawn, spawnSync } = require('child_process');
const path = require('path');

const PORT = 8893;
const RACINE = path.join(__dirname, '..');
let n = 0, rates = 0;
const ok = (titre, dit, va) => {
  n++;
  if (dit === va || (typeof va === 'function' && va(dit))) return;
  rates++;
  console.log(`  ECHEC  ${titre}\n         dit ${JSON.stringify(dit)}`);
};

const salon = spawn('node', [path.join(RACINE, 'bin', 'lightwars.js'), '--port', String(PORT), '--http'],
  { stdio: 'ignore' });

const EXPR = `(async()=>{
  const H = new Human.Human(human_cfg); await H.load();
  const charge = Object.keys(H.models.models || {}).sort().join(',');
  const lis = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
  const deux = await lis('banc/deux-visages.jpg');
  const Rd = await H.detect(deux);
  /* la meme tete, dessinee grande puis petite : c'est la distance dans une piece */
  const a = await lis('banc/personne-a.jpg'), b = await lis('banc/personne-b.jpg');
  const sur = async (img, large) => {
    const c = document.createElement('canvas'); c.width = 960; c.height = 720;
    const x = c.getContext('2d'); x.fillStyle = '#444'; x.fillRect(0, 0, 960, 720);
    x.drawImage(img, 380, 240, large, large * img.naturalHeight / img.naturalWidth);
    const R = await H.detect(c);
    return R.face[0] || null;
  };
  const gA = await sur(a, 320), pA = await sur(a, 110), gB = await sur(b, 320);
  return JSON.stringify({
    charge,
    tetes: Rd.face.length,
    taille: Rd.face[0] && Rd.face[0].embedding ? Rd.face[0].embedding.length : 0,
    petiteVue: !!(pA && pA.embedding),
    pxPetite: pA ? Math.round(pA.box[2]) : 0,
    meme: gA && pA ? +H.match.similarity(gA.embedding, pA.embedding, { order: 2 }).toFixed(3) : -1,
    autre: gA && gB ? +H.match.similarity(gA.embedding, gB.embedding, { order: 2 }).toFixed(3) : -1,
  });
})()`;

setTimeout(() => {
  const r = spawnSync('node', [path.join(RACINE, 'bin', 'clic.js'),
    `http://127.0.0.1:${PORT}/lw/essai.html`, JSON.stringify([1200, EXPR])],
    { encoding: 'utf8', timeout: 300000 });
  salon.kill();
  const brut = (r.stdout || '') + (r.stderr || '');
  const m = brut.match(/=>\s+"(\{.*\})"\s*$/m);
  if (!m) {
    console.log('  ECHEC  la page n\'a rien rendu — Chrome ou les modeles\n' + brut.slice(-700));
    process.exit(1);
  }
  const d = JSON.parse(JSON.parse('"' + m[1] + '"'));

  ok('les deux modeles se chargent', d.charge, 'blazeface,faceres');
  ok('deux tetes sur la photo a deux tetes', d.tetes, (v) => v >= 2);
  ok('le descripteur fait 1024 nombres', d.taille, 1024);
  ok('une tete de loin est vue', d.petiteVue, true);
  ok('une tete de loin fait au moins 60 px', d.pxPetite, (v) => v >= 60);
  // La meme tete doit se reconnaitre d'une taille a l'autre, et le seuil du jeu est 0.45.
  ok('la meme tete se ressemble (> 0.6)', d.meme, (v) => v > 0.6);
  // Et surtout : deux tetes differentes doivent rester LOIN du seuil.
  /* MESURE DU 21 DECEMBRE 2026 : meme tete 0.83, deux tetes differentes 0.36. La marge
     existe mais elle est PLUS ETROITE qu'elle n'en a l'air sur deux inconnus — une
     famille partage des traits. D'ou le seuil du jeu a 0.55 ET une marge exigee avec le
     deuxieme meilleur, et surtout : on ne compare qu'aux ADVERSAIRES VIVANTS (deux ou
     trois personnes), jamais aux cinq. */
  ok('deux tetes differentes ne se ressemblent pas (< 0.45)', d.autre, (v) => v >= 0 && v < 0.45);

  console.log(`${n - rates}/${n} controles — meme tete ${d.meme}, autre tete ${d.autre}, de loin ${d.pxPetite} px`);
  process.exit(rates ? 1 : 0);
}, 900);
