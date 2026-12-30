/* LIGHT WARS — le banc de la visee.
 *
 * Celui-ci a besoin d'un VRAI navigateur, pas d'un faux DOM : tout ce qu'il verifie
 * tourne sur le GPU (blazeface et faceres, par WebGL). Il lance donc le salon sur un
 * port a lui, ouvre la page d'essai dans Chrome par `bin/clic.js`, et mesure les trois
 * chiffres dont depend le jeu entier :
 *
 *   1. le modele de corps se charge et trouve les personnes ;
 *   2. le MEME torse, vu a deux tailles, garde sa couleur ;
 *   3. le torse du voisin ne lui ressemble pas.
 *
 * Le 3 est le chiffre qui decide : s'il remonte vers le 2, nommer la cible par son
 * vetement ne tient plus, et c'est l'approche qu'il faut changer — pas un reglage.
 * (Le visage a ete essaye puis abandonne : 0,46 contre 0,35, et il est de toute facon
 * cache par le telephone qu'on tient pour viser. Voir docs/lightwars.md.)
 */
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PORT = 8893;
const RACINE = path.join(__dirname, '..');
let n = 0, rates = 0;
const ok = (titre, dit, va) => {
  n++;
  if (dit === va || (typeof va === 'function' && va(dit))) return;
  rates++;
  console.log(`  ECHEC  ${titre}\n         dit ${JSON.stringify(dit)}`);
};

/* ETAT A PART (`PD_LW_ETAT`) : le salon d'essai tourne pendant que le vrai joue, et les
 * deux ecrivent la memoire des visages. Sans ce deplacement, lancer le banc effacerait
 * les tetes d'une partie en cours. */
const ETAT_ESSAI = path.join(os.tmpdir(), 'lw-banc.json');
try { fs.unlinkSync(ETAT_ESSAI); } catch { /* premier passage */ }

/* UN BANC INTERROMPU LAISSE SON SALON EN VIE, et c'est une panne qui ment : le nouveau
 * salon ne peut pas prendre le port, meurt — mais il a DEJA ecrit son secret dans le
 * fichier d'etat. Le banc parle alors a l'ancien salon avec le secret du nouveau, et
 * recoit « lien invalide » sur des routes qui marchent tres bien. On fait donc place
 * nette avant de demarrer. */
try { require('child_process').execSync(`fuser -k ${PORT}/tcp`, { stdio: 'ignore' }); } catch { /* rien n'ecoutait */ }
const t0 = Date.now(); while (Date.now() - t0 < 400) { /* le port met un instant a se liberer */ }
const salon = spawn('node', [path.join(RACINE, 'bin', 'lightwars.js'), '--port', String(PORT), '--http'],
  { stdio: 'ignore', env: Object.assign({}, process.env, { PD_LW_ETAT: ETAT_ESSAI }) });

/* Le salon d'essai tire SON propre secret dans SON fichier : on le lui laisse ecrire,
 * puis on le relit. */
function secretDuBanc() {
  for (let k = 0; k < 60; k++) {
    try { const v = JSON.parse(fs.readFileSync(ETAT_ESSAI, 'utf8')).secret; if (v) return v; } catch { /* pas encore */ }
    const t = Date.now() + 50; while (Date.now() < t) { /* le banc n'a pas d'await ici */ }
  }
  throw new Error('le salon d\'essai n\'a pas ecrit son secret');
}
let SECRET = '';
const poste = (route, d) => new Promise((ok) => {
  const corps = JSON.stringify(Object.assign({ secret: SECRET }, d));
  const r = require('http').request(
    { host: '127.0.0.1', port: PORT, path: `/lw/api/${route}`, method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(corps) } },
    (rep) => { let t = ''; rep.on('data', (b) => (t += b)); rep.on('end', () => { try { ok(JSON.parse(t)); } catch { ok({ ko: 'illisible' }); } }); });
  r.on('error', (e) => ok({ ko: e.message }));
  r.end(corps);
});

/* ---- L'ARBITRAGE, en HTTP pur : c'est le serveur qui retire les vies, pas le telephone,
   et c'est la seule raison pour laquelle un client malhonnete ne peut rien faire. ---- */
async function arbitrage() {
  /* UNE SIGNATURE DE COULEUR, pas un descripteur de visage : depuis le 24 decembre le
     vetement est le SEUL identifiant — un visage est cache par le telephone qu'on tient
     devant soi pour viser. */
  /* 12 teintes x 2 saturations x 3 clartes, plus 3 gris : la CLARTE est entree dans les
     cases chromatiques le 30 decembre, un rouge vif et un bordeaux rendant jusque-la la
     meme signature. */
  const teinte = Array.from({ length: 75 }, (_, i) => (i === 3 ? 1 : 0));
  const a = await poste('entre', { nom: 'BancA', equipe: 'rouge' });
  const b = await poste('entre', { nom: 'BancB', equipe: 'bleu' });
  const c = await poste('entre', { nom: 'BancC', equipe: 'rouge' });
  ok('un joueur entre et recoit un identifiant', typeof a.id, 'string');
  ok('le mauvais lien est refuse', (await poste('tir', { secret: 'faux', id: a.id, cible: b.id })).ko, 'lien invalide');
  ok('un haut sans couleur est refuse', (await poste('visage', { id: a.id })).ko, 'couleur invalide');
  ok('une couleur est gardee', (await poste('visage', { id: a.id, couleur: teinte })).ok, true);
  ok('on ne tire pas avant le depart', (await poste('tir', { id: a.id, cible: b.id })).ko, 'la partie n\'a pas commence');
  /* LE SCAN SE REDEMANDE DES QU'ON CHANGE DE PRENOM : le telephone se passe de main en
     main, garder les prises du precedent reviendrait a tirer sur le nom d'avant. */
  ok('un joueur neuf n\'est pas pret', a.pret, false);
  ok('le meme prenom garde sa couleur', (await poste('entre', { id: a.id, nom: 'BancA', equipe: 'rouge' })).pret, true);

  /* ON REDEMANDE LA PHOTO, MEME A UN PRENOM CONNU. Une couleur n'est pas un visage :
     on se change, et le salon designerait quelqu'un par un t-shirt qu'il ne porte plus.
     Seule exception, etroite : le MEME appareil revenu tout de suite — telephone
     verrouille, onglet recharge, reseau coupe en pleine partie. */
  const m1 = await poste('entre', { nom: 'Memo', equipe: 'rouge' });
  await poste('visage', { id: m1.id, couleur: teinte });
  await poste('sors', { id: m1.id });
  ok('le meme appareil revenu tout de suite reprend sa couleur',
    (await poste('entre', { id: m1.id, nom: 'Memo', equipe: 'bleu' })).pret, true);
  await poste('sors', { id: m1.id });
  ok('un AUTRE appareil, meme prenom, refait sa photo',
    (await poste('entre', { nom: 'Memo', equipe: 'bleu' })).pret, false);
  ok('un prenom jamais vu, aussi', (await poste('entre', { nom: 'Inconnu', equipe: 'bleu' })).pret, false);

  /* LA COULEUR ENREGISTREE SE VOIT DANS LE SALON. C'est le seul moment ou l'on peut
     reperer un scan rate — une pastille grise quand on porte un pull rouge veut dire
     qu'on a photographie le mur, et en jeu plus personne ne nous touche sans qu'on
     sache pourquoi. */
  const caseRouge = Array.from({ length: 75 }, (_, i) => (i === 1 ? 1 : 0));
  const caseGrise = Array.from({ length: 75 }, (_, i) => (i === 73 ? 1 : 0));
  const teint = await poste('entre', { nom: 'Teinte', equipe: 'rouge' });
  await poste('visage', { id: teint.id, couleur: caseRouge });
  const vuRouge = await premierEtat('');
  const jr = (vuRouge.joueurs || []).find((j) => j.id === teint.id);
  ok('une couleur franche donne une pastille franche', jr && jr.teinte, 'rgb(188,78,78)');
  await poste('visage', { id: teint.id, couleur: caseGrise });
  const vuGris = await premierEtat('');
  const jg = (vuGris.joueurs || []).find((j) => j.id === teint.id);
  ok('un scan du mur donne une pastille grise', jg && jg.teinte, 'rgb(130,130,130)');
  const jn = (vuGris.joueurs || []).find((j) => j.nom === 'Inconnu');
  ok('sans couleur, pas de pastille', jn ? jn.teinte : 'absent', null);
  await poste('sors', { id: teint.id });
  ok('un autre prenom la perd', (await poste('entre', { id: a.id, nom: 'BancZ', equipe: 'rouge' })).pret, false);
  await poste('visage', { id: a.id, couleur: teinte });
  await poste('lance', { id: a.id });
  const t1 = await poste('tir', { id: a.id, cible: b.id });
  ok('une touche enleve une vie', t1.touche, true);
  ok('deux tirs colles : le second ne part pas', (await poste('tir', { id: a.id, cible: b.id })).ko, 'cadence');
  await new Promise((r) => setTimeout(r, 450));
  ok('un coequipier n\'est pas une cible', (await poste('tir', { id: a.id, cible: c.id })).ami, 'BancC');
  await new Promise((r) => setTimeout(r, 450));
  /* on vide le chargeur : il en restait 10 apres deux tirs partis */
  let vide = null;
  for (let k = 0; k < 11; k++) { vide = await poste('tir', { id: a.id, cible: b.id }); await new Promise((r) => setTimeout(r, 420)); }
  /* LES ARMES SONT ARBITREES PAR LE SALON. Un telephone ne choisit pas ses degats. */
  const etat = await premierEtat(a.id);
  ARMES_SALON = etat && etat.armes;
  ok('le salon publie sa table d\'armes', ARMES_SALON ? Object.keys(ARMES_SALON).sort().join(',') : '',
    'fusil,pistolet,sniper');
  ok('une arme inconnue est refusee', (await poste('arme', { id: a.id, arme: 'bazooka' })).ko, 'arme inconnue');
  /* a est vivant et la partie tourne : on ne change pas d'arme en pleine fusillade */
  ok('on ne change pas d\'arme debout', (await poste('arme', { id: a.id, arme: 'sniper' })).ignore, 'seulement a terre');
  /* b est a terre (elimine plus haut) : lui peut */
  ok('a terre, on choisit', (await poste('arme', { id: b.id, arme: 'sniper' })).arme, 'sniper');

  /* UNE POSITION RECUE DOIT ETRE DIFFUSEE. La route l'enregistrait sans jamais la
     pousser dans le flux : le salon avait bien quinze positions toutes differentes (le
     journal le montrait), mais aucun ecran ne les voyait — « les coordonnees ne changent
     pas » etait exact, et le capteur n'y etait pour rien. */
  await poste('ou', { id: a.id, lat: 43.6, lon: 5.1, prec: 7 });
  await new Promise((r) => setTimeout(r, 500));
  const vuA = ((await premierEtat('')).joueurs || []).find((j) => j.id === a.id) || {};
  await poste('ou', { id: a.id, lat: 43.60004, lon: 5.1, prec: 7 });
  await new Promise((r) => setTimeout(r, 500));
  const vuB = ((await premierEtat('')).joueurs || []).find((j) => j.id === a.id) || {};
  ok('le flux porte la position', vuA.ou && +vuA.ou.lat.toFixed(5), 43.6);
  ok('et la suivante y arrive aussi', vuB.ou && +vuB.ou.lat.toFixed(5), 43.60004);

  /* IMMOBILE, UN TELEPHONE BOUGE QUAND MEME. Mesure du 30 decembre sur le terrain : les
     deux dernieres decimales passent de 03 a 45, soit pres de CINQ METRES d'oscillation
     sur place. Le salon travaille donc sur la MEDIANE des trois dernieres mesures, et
     n'appelle « approche » qu'au-dela de cinq metres — sinon une mine saute sur
     quelqu'un qui n'a pas quitte sa chaise. */
  const tremble = await poste('entre', { nom: 'Tremble', equipe: 'bleu' });
  await poste('visage', { id: tremble.id, couleur: teinte });
  const secousses = [0.000020, -0.000018, 0.000021, -0.000019, 0.000017, -0.000022];
  for (const dz of secousses.slice(0, 3)) {
    await poste('ou', { id: tremble.id, lat: 43.9 + dz, lon: 5.2 + dz, prec: 8 });
  }
  await poste('ou', { id: a.id, lat: 43.9, lon: 5.2, prec: 8 });
  await poste('mine', { id: a.id });
  for (const dz of secousses.slice(3)) {
    await poste('ou', { id: tremble.id, lat: 43.9 + dz, lon: 5.2 + dz, prec: 8 });
    await new Promise((r) => setTimeout(r, 300));
  }
  const secoue = await premierEtat('');
  const vuT = (e, nom) => (e.joueurs || []).find((j) => j.nom === nom) || {};
  ok('le bruit du GPS est mesure et affiche', vuT(secoue, 'Tremble').bruit, (v) => v > 1);
  ok('et celui qui tremble sur place ne declenche rien',
    (vuT(secoue, 'Tremble').mines || []).every((m) => !m.amorcee), true);
  await new Promise((r) => setTimeout(r, 3600));
  ok('il est toujours vivant', vuT(await premierEtat(''), 'Tremble').vivant, true);
  await poste('sors', { id: tremble.id });

  /* LES MINES — teste ICI, partie en cours : le salon les refuse ailleurs, et c'est
     voulu (on ne mine pas un salon). Une par joueur ; en poser une seconde AMORCE la
     premiere, trois secondes de sursis, puis tout ce qui est dans trois metres meurt
     d'un coup. Le GPS n'a pas cette precision — d'ou une alerte LARGE (on retranche la
     marge du telephone) et une explosion qui, elle, ne prete de marge a personne.
     LE POSEUR EST UN JOUEUR A PART : il saute sur sa propre mine, c'est le jeu, mais
     un mort ne peut plus tirer et les controles suivants s'en trouveraient fausses. */
  const mineur = await poste('entre', { nom: 'Mineur', equipe: 'rouge' });
  const pres = await poste('entre', { nom: 'Pres', equipe: 'bleu' });
  const loin = await poste('entre', { nom: 'Loin', equipe: 'bleu' });
  for (const j of [mineur, pres, loin]) await poste('visage', { id: j.id, couleur: teinte });
  ok('sans position, pas de mine', (await poste('mine', { id: mineur.id })).ko, 'sans position, pas de mine');
  await poste('ou', { id: mineur.id, lat: 43.7, lon: 5.18, prec: 2 });
  /* « Pres » commence LOIN : une mine ne saute que sur qui s'est APPROCHE. Sans ce
     depart, le GPS d'interieur la ferait exploser sur quelqu'un qui n'a pas bouge —
     c'est ce qui arrivait d'un bout a l'autre d'une piece. Il se rapprochera une fois
     les mines posees : l'approche se mesure a partir de la pose. */
  await poste('ou', { id: pres.id, lat: 43.70025, lon: 5.18, prec: 2 });    /* ~28 m */
  await poste('ou', { id: loin.id, lat: 43.7005, lon: 5.18, prec: 2 });     /* ~55 m */
  ok('la premiere mine se pose', (await poste('mine', { id: mineur.id })).amorcee, false);
  ok('la seconde amorce la premiere', (await poste('mine', { id: mineur.id })).amorcee, true);
  /* UNE MINE EST UN PIEGE : elle s'amorce toute seule quand un ADVERSAIRE approche. La
     premiere version n'explosait que si le poseur en posait une autre — une grenade a
     retardement, pas une mine (« elles ne se declenchent pas quand quelqu'un passe
     proche »). */
  /* AVANT toute approche : la seconde mine dort encore. Verifie ici et pas plus bas —
     des que quelqu'un s'approche, les deux s'amorcent, et le poseur n'a plus de mine
     dormante. */
  const posees = await premierEtat('');
  ok('le poseur garde sa seconde mine',
    ((posees.joueurs || []).find((j) => j.nom === 'Mineur') || {}).mine, true);
  await new Promise((r) => setTimeout(r, 400));
  await poste('ou', { id: pres.id, lat: 43.700012, lon: 5.18, prec: 2 });   /* il arrive : ~1,3 m */
  await new Promise((r) => setTimeout(r, 500));
  const sursis = await premierEtat('');
  const vu = (e, nom) => (e.joueurs || []).find((j) => j.nom === nom) || {};
  ok('celui qui est dessus est prevenu', vu(sursis, 'Pres').danger, (v) => v > 1500 && v <= 3000);
  ok('celui d\'en face, non', vu(sursis, 'Loin').danger, 0);

  await new Promise((r) => setTimeout(r, 3600));
  const apres = await premierEtat('');
  ok('passe le sursis, il saute', vu(apres, 'Pres').vivant, false);
  ok('toutes ses vies d\'un coup, pas une', vu(apres, 'Pres').vies, 0);
  ok('celui d\'en face est indemne', vu(apres, 'Loin').vivant, true);
  /* UN PIEGE N'EST PAS DANGEREUX POUR CELUI QUI LE TEND. La mine tuait son poseur des
     qu'il en posait une seconde sans s'eloigner — l'arme en devenait inutilisable. */
  ok('le poseur ne saute pas sur sa propre mine', vu(apres, 'Mineur').vivant, true);
  for (const j of [mineur, pres, loin]) await poste('sors', { id: j.id });

  /* ET SURTOUT : CE QUI SAUVE. Une mine posee dans une maison tuait tout le monde —
     avec dix metres d'incertitude, chacun est a « zero metre » de chacun. Deux regles
     l'empechent, et il faut les verifier separement :
       — un telephone qui ne sait pas ou il est a trois metres pres ne peut etre declare
         « dessus » (sauf le poseur, qui l'est par construction) ;
       — avoir BOUGE sauve, et c'est ce qu'on annonce aux joueurs. Le deplacement d'un
         meme telephone est bien plus fiable que sa position absolue. */
  /* LE SALON EST PLEIN A HUIT, et le banc en a cree davantage au fil de ses controles :
     le dernier entrant se voyait refuser l'entree, son identifiant restait vide, et le
     controle echouait sur un joueur qui n'existait pas. On fait donc place nette. */
  const encore = await premierEtat('');
  for (const j of (encore.joueurs || [])) {
    if (![a.id, b.id, c.id].includes(j.id)) await poste('sors', { id: j.id });
  }
  const zap = await poste('entre', { nom: 'Zap', equipe: 'rouge' });
  const flou = await poste('entre', { nom: 'Flou', equipe: 'bleu' });
  const court = await poste('entre', { nom: 'Court', equipe: 'bleu' });
  const reste = await poste('entre', { nom: 'Reste', equipe: 'bleu' });
  for (const j of [zap, flou, court, reste]) await poste('visage', { id: j.id, couleur: teinte });
  await poste('ou', { id: zap.id, lat: 43.71, lon: 5.18, prec: 4 });
  /* tous arrivent de loin : c'est la condition d'une mine qui saute */
  for (const j of [flou, court, reste]) {
    await poste('ou', { id: j.id, lat: 43.71025, lon: 5.18, prec: j === flou ? 40 : 4 });
  }
  await poste('mine', { id: zap.id });
  await new Promise((r) => setTimeout(r, 400));
  await poste('ou', { id: flou.id, lat: 43.710009, lon: 5.18, prec: 40 });   /* 1 m, GPS perdu */
  await poste('ou', { id: court.id, lat: 43.710009, lon: 5.18, prec: 4 });
  await poste('ou', { id: reste.id, lat: 43.710009, lon: 5.18, prec: 4 });
  await new Promise((r) => setTimeout(r, 700));
  await poste('ou', { id: court.id, lat: 43.710072, lon: 5.18, prec: 4 });   /* il s'enfuit */
  await new Promise((r) => setTimeout(r, 3200));
  const bilan = await premierEtat('');
  ok('un GPS qui s\'avoue perdu ne declare personne « dessus »', vu(bilan, 'Flou').vivant, true);
  ok('le poseur est intouchable par sa mine', vu(bilan, 'Zap').vivant, true);
  ok('celui qui a couru s\'en sort', vu(bilan, 'Court').vivant, true);
  ok('celui qui n\'a pas bouge, non', vu(bilan, 'Reste').vivant, false);
  /* on libere la place : le salon n'accepte que huit joueurs */
  for (const j of [zap, flou, court, reste]) await poste('sors', { id: j.id });

  /* ET LE DECLENCHEMENT LUI-MEME : un adversaire qui approche d'une mine DORMANTE
     l'amorce, sans que son poseur ait a faire quoi que ce soit. */
  const guet = await poste('entre', { nom: 'Guet', equipe: 'rouge' });
  const passe = await poste('entre', { nom: 'Passe', equipe: 'bleu' });
  for (const j of [guet, passe]) await poste('visage', { id: j.id, couleur: teinte });
  await poste('ou', { id: guet.id, lat: 43.72, lon: 5.18, prec: 5 });
  await poste('ou', { id: passe.id, lat: 43.7206, lon: 5.18, prec: 5 });   /* 66 m */
  await poste('mine', { id: guet.id });
  await new Promise((r) => setTimeout(r, 600));
  const dort = await premierEtat('');
  ok('personne a proximite : la mine dort', vu(dort, 'Passe').danger, 0);
  /* LE DEBOGUEUR MONTRE TOUTES LES MINES, A TOUT LE MONDE, avec SA distance a chacune
     et ce qui l'empeche d'y sauter : c'est la seule facon de comprendre pourquoi une
     mine ne part pas — et la reponse la plus frequente sera « ton camp ». */
  /* on lit LA mine de Guet : d'autres ont pu etre posees plus haut dans le banc. */
  const deGuet = (j) => (vu(dort, j).mines || []).find((m) => m.de === 'Guet') || {};
  const mPasse = deGuet('Passe');
  const mGuet = deGuet('Guet');
  ok('chacun voit la mine, nommee par son poseur', `${mPasse.de}/${mGuet.de}`, 'Guet/Guet');
  ok('avec SA distance', mPasse.d > 50 && mGuet.d < 2, true);
  ok('et ce qui la retient : son camp pour le poseur', mGuet.pourquoi, 'ton camp');
  ok('la distance pour celui d\'en face', mPasse.pourquoi, 'trop loin');
  ok('et son poseur reste dessus sans rien craindre', vu(dort, 'Guet').danger, 0);
  await poste('ou', { id: passe.id, lat: 43.720012, lon: 5.18, prec: 5 });  /* il approche */
  await new Promise((r) => setTimeout(r, 700));
  const sonne = await premierEtat('');
  ok('un adversaire qui approche l\'amorce tout seul', vu(sonne, 'Passe').danger, (v) => v > 0);
  await new Promise((r) => setTimeout(r, 3000));
  const fin = await premierEtat('');
  ok('et il saute s\'il ne bouge pas', vu(fin, 'Passe').vivant, false);
  ok('le poseur, lui, est toujours la', vu(fin, 'Guet').vivant, true);
  for (const j of [guet, passe]) await poste('sors', { id: j.id });


  /* On peut aussi recharger AVANT d'etre a sec : le tir suivant est alors refuse. Il
     faut avoir tire au moins une fois — un chargeur plein n'a rien a recharger. */
  await new Promise((r) => setTimeout(r, 450));
  await poste('tir', { id: c.id, cible: b.id });
  await new Promise((r) => setTimeout(r, 450));      /* la cadence vaut pour tout le monde */
  await poste('recharge', { id: c.id });
  ok('le salon accepte une recharge volontaire',
    (await poste('tir', { id: c.id, cible: b.id })).ko, 'tu recharges');

  /* A zero balle, le serveur arme la recharge TOUT SEUL : le refus qu'on voit alors est
     « tu recharges », pas « chargeur vide » — ce dernier n'est qu'un filet. */
  ok('le chargeur se vide', vide.ko, (v) => v === 'tu recharges' || v === 'chargeur vide');
  await new Promise((r) => setTimeout(r, 2400));
  ok('et il se remplit tout seul', (await poste('tir', { id: a.id, cible: b.id })).tir, true);
  /* ET ON RANGE LE SALON — dans cet ordre. On sortait les joueurs AVANT de demander le
     retour au salon : la route exige un joueur connu, elle repondait « entre d'abord »,
     et la partie restait ouverte. Le banc croyait ranger et ne rangeait rien. */
  await poste('salon', { id: a.id });
  for (const j of [a, b, c]) await poste('sors', { id: j.id });

  /* UN ONGLET FERME SORT DES EQUIPES. Teste ICI, salon rendu : le delai de grace est
     court dans le salon et long en partie — un trou de reseau en pleine fusillade ne
     doit pas faire disparaitre un joueur de l'ecran des autres. Le depart se voit a la seconde — c'est le flux qui
     se coupe — mais on laisse un delai de grace : recharger la page ferme et rouvre le
     flux, et on n'efface pas quelqu'un qui rafraichit. */
  const f1 = await poste('entre', { nom: 'Fantome', equipe: 'rouge' });
  await new Promise((ok2) => {
    const r = require('http').get(
      { host: '127.0.0.1', port: PORT, path: `/lw/api/flux?s=${encodeURIComponent(SECRET)}&j=${f1.id}` },
      (rep) => { rep.on('data', () => { rep.destroy(); setTimeout(ok2, 150); }); });
    r.on('error', () => ok2());
  });
  const apresFermeture = await premierEtat('');
  const fant = (apresFermeture.joueurs || []).find((j) => j.id === f1.id);
  ok('un onglet ferme est marque parti tout de suite', fant ? fant.absent : null, true);
  ok('mais il est encore la, le temps de revenir', !!fant, true);
  await new Promise((r) => setTimeout(r, 10500));
  const plusTard = await premierEtat('');
  ok('passe le delai, il quitte les equipes',
    (plusTard.joueurs || []).some((j) => j.id === f1.id), false);


}

/* LA GEOMETRIE DU RETICULE se verifie dans la PAGE DU JEU, pas dans un faux DOM : ce
 * sont des fonctions pures, mais elles vivent dans `jeu.js` et c'est celui qui tourne
 * qu'on veut mesurer. Faux objets `video` et `canvas`, aucune camera necessaire. */
const VISEE = `(() => {
  const V = { clientWidth: 390, clientHeight: 844 }, C = { width: 640, height: 480 };
  const centree = { box: [300, 220, 40, 40] };     /* petite tete, pile sous le reticule */
  const grosse  = { box: [200, 100, 200, 200] };   /* grande tete a cote, qui CONTIENT le reticule */
  const loin    = { box: [520, 60, 120, 120] };    /* une tete franchement ailleurs */
  return JSON.stringify({
    rayon: +(39 / echelleVideo(V, C)).toFixed(1),
    centree: sousLeViseur(centree.box, V, C),
    loin: sousLeViseur(loin.box, V, C),
    choix: laVisee([grosse, centree], V, C) === centree,
    choixInverse: laVisee([centree, grosse], V, C) === centree,
    rien: laVisee([loin], V, C) === null,
    teteMin: Math.round(640 * 0.07),
    ...hud(),
    ...etapes(),
    ...essaiCouleurs(),
    ...essaiEtiquettes(),
    ...essaiRobots(),
    ...essaiMenus(),
  });
})()`;

/* L'ECRAN DE SCAN NE SE FAIT PAS DOUBLER. Une partie lancee par quelqu'un d'autre
 * pendant qu'on pose sa tete envoyait tout le monde en jeu — y compris ceux qui n'avaient
 * pas fini, donc intirables et incapables de viser. L'etape locale commande. */
const ETAPES_T = `function etapes() {
  ecran('ecrHaut');
  surEtat({ phase: 'partie', vies: 3, chargeur: 12, reste: 1000, score: { rouge: 0, bleu: 0 },
            journal: [], joueurs: [] });
  const reste = document.querySelector('#ecrHaut').classList.contains('on');
  ecran('ecrSalon');
  return { resteAuScan: reste, etapeApres: ETAPE };
}`;

/* LA COULEUR DU VETEMENT — ce qui nomme un joueur vu de DOS. Deux aplats peints a la
 * main suffisent a verifier la mecanique : meme couleur = 1, couleurs opposees = 0. La
 * mesure sur de vraies personnes est plus bas (`CORPS`). */
let ARMES_SALON = null;

/* Le premier message du flux porte l'etat complet : c'est la qu'on lit la table des
   armes du SALON, celle qui fait foi. */
function premierEtat(idJoueur) {
  return new Promise((ok) => {
    let fini = false;
    const fin = (v, pourquoi) => {
      if (fini) return;
      fini = true;
      if (!v) console.log(`         (premierEtat : ${pourquoi})`);
      ok(v);
    };
    const r = require('http').get(
      { host: '127.0.0.1', port: PORT, path: `/lw/api/flux?s=${encodeURIComponent(SECRET)}&j=${idJoueur || ''}` },
      (rep) => {
        if (rep.statusCode !== 200) { rep.resume(); fin(null, `code ${rep.statusCode} (secret ${SECRET}, j=${idJoueur || 'vide'})`); return; }
        let t = '';
        rep.on('data', (b) => {
          t += b;
          /* On attend la ligne ENTIERE : un `data:` coupe en deux paquets ne se parse
             pas, et l'etat est devenu assez gros pour arriver en morceaux. */
          const m = t.match(/data: (\{[\s\S]*\})\r?\n\r?\n/);
          if (!m) return;
          rep.destroy();
          try { fin(JSON.parse(m[1])); } catch (e) { fin(null, 'JSON : ' + e.message); }
        });
        rep.on('end', () => fin(null, 'flux ferme sans etat'));
      });
    r.on('error', (e) => fin(null, e.message));
    setTimeout(() => { r.destroy(); fin(null, 'pas de reponse en 6 s'); }, 6000);
  });
}

/* L'APP S'INSTALLE, OU ELLE NE S'INSTALLE PAS. Trois choses s'y verifient en HTTP, et la
 * premiere est celle qui s'est deja trompee : `start_url` doit mener a la PARTIE, pas a
 * `/lw/` qui sert le banc d'essai. */
async function installable() {
  const lis = (chemin) => new Promise((ok) => {
    require('http').get({ host: '127.0.0.1', port: PORT, path: chemin }, (r) => {
      let t = ''; r.on('data', (b) => (t += b));
      r.on('end', () => ok({ code: r.statusCode, type: r.headers['content-type'] || '', corps: t }));
    }).on('error', () => ok({ code: 0, type: '', corps: '' }));
  });
  const sw = await lis('/lw/sw.js');
  ok('le service worker est servi', sw.code, 200);
  ok('et il repond aux requetes (sinon : pas d\'installation)', /addEventListener\('fetch'/.test(sw.corps), true);
  const nu = await lis('/lw/app.webmanifest');
  const avec = await lis(`/lw/app.webmanifest?s=${encodeURIComponent(SECRET)}`);
  ok('le manifeste a le bon type', /application\/manifest\+json/.test(nu.type), true);
  /* SANS LE LIEN, PAS DE `start_url` DU TOUT. Il valait `/lw/`, et le telephone posait
     donc une app qui s'ouvrait ailleurs que sur la partie. Absent, c'est l'adresse
     d'installation qui fait foi — celle qu'on avait sous les yeux. */
  ok('sans le lien, aucune adresse de depart n\'est imposee',
    Object.prototype.hasOwnProperty.call(JSON.parse(nu.corps), 'start_url'), false);
  ok('avec le lien, il ouvre la partie', JSON.parse(avec.corps).start_url, `/lw/${SECRET}`);
  const ic = JSON.parse(nu.corps).icons;
  /* Piege iOS deja paye ailleurs : une taille annoncee qui ne correspond pas au fichier
     fait ecarter l'icone, et le telephone dessine une lettre sur fond noir a la place. */
  ok('une entree d\'icone par taille, et pas de maskable',
    ic.map((i) => i.sizes).join(',') + '|' + ic.some((i) => i.purpose === 'maskable'), '180x180,512x512|false');
  for (const i of ic) ok(`l'icone ${i.sizes} existe`, (await lis('/lw/' + i.src)).code, 200);
  /* LE SECRET EST DANS LE HTML SERVI, pas pose en JavaScript : iOS lit le document tel
     qu'il arrive pour decider quoi installer. */
  const page = await lis(`/lw/${SECRET}`);
  ok('la page porte son manifeste avec le lien',
    /rel="manifest" href="app\.webmanifest\?s=/.test(page.corps), true);
  /* ET `/lw/` SERT LE MENU, pas une explication : une app installee peut atterrir la,
     et une phrase a la place du jeu se lit comme une panne. */
  const racine = await lis('/lw/');
  ok("/lw/ sert le menu du jeu", /id="bSolo"/.test(racine.corps), true);
}

const COULEUR_T = `function essaiCouleurs() {
  const c = document.createElement('canvas'); c.width = 200; c.height = 200;
  const x = c.getContext('2d', { willReadFrequently: true });
  /* UN VETEMENT DANS UNE PIECE, jamais un aplat plein cadre : la correction d'eclairage
     prend la scene pour reference, et une image qui ne contient que le vetement est sa
     propre reference — tout y devient neutre. C'est une limite reelle (un adversaire
     colle a l'objectif), attenuee mais pas supprimee, et le banc doit mesurer le cas
     courant, pas le cas degenere. */
  const peins = (coul, gain) => {
    x.fillStyle = '#5b5f55'; x.fillRect(0, 0, 200, 200);        /* les murs */
    x.fillStyle = coul; x.fillRect(40, 40, 120, 120);           /* le haut */
    if (gain && gain !== 1) {
      const d = x.getImageData(0, 0, 200, 200);
      for (let k = 0; k < d.data.length; k += 4) {
        d.data[k] *= gain; d.data[k + 1] *= gain; d.data[k + 2] *= gain;
      }
      x.putImageData(d, 0, 0);
    }
    return signatureCouleur(x, [50, 50, 100, 100]);
  };
  const bleu = peins('#2f5fd0'), bleu2 = peins('#2f5fd0'), rouge = peins('#d03a2f');
  const noir = peins('#141414'), gris = peins('#8d8d8d');
  /* LE MEME HAUT A L'OMBRE. Avant la correction d'eclairage, un ton peu sature pris au
     soleil puis a l'ombre ne se ressemblait PAS DU TOUT (mesure : 0,00) — il basculait
     du cote « couleur » puis du cote « gris ». */
  const terne = peins('#8e9bb0'), terneOmbre = peins('#8e9bb0', 0.3);
  const kakiOmbre = peins('#7d7a5a', 0.3);
  return {
    taille: bleu.length,
    memeCouleur: +ressemblanceCouleur(bleu, bleu2).toFixed(2),
    memeALOmbre: +ressemblanceCouleur(terne, terneOmbre).toFixed(2),
    autreALOmbre: +ressemblanceCouleur(terne, kakiOmbre).toFixed(2),
    bleuRouge: +ressemblanceCouleur(bleu, rouge).toFixed(2),
    noirGris: +ressemblanceCouleur(noir, gris).toFixed(2),
    somme: +bleu.reduce((a, b) => a + b, 0).toFixed(2),
    /* LE GARDE-FOU DU 24 DECEMBRE : une zone qui tombe hors de l'image ne doit PAS rendre
       de signature. En selfie serre, la zone calculee sous le menton commencait apres le
       bas du cadre ; la lecture rendait deux pixels de bordure, et deux selfies pris
       devant des murs differents donnaient la meme signature. */
    horsCadre: signatureCouleur(x, [20, 190, 160, 160]) === null,
    auBord: signatureCouleur(x, [20, 150, 160, 60]) !== null,
    torse: JSON.stringify(torseDuCorps({ box: [0, 0, 100, 400], keypoints: [
      { part: 'leftShoulder', position: [80, 100], score: 0.8 },
      { part: 'rightShoulder', position: [20, 100], score: 0.8 },
      { part: 'leftHip', position: [70, 200], score: 0.8 },
      { part: 'rightHip', position: [30, 200], score: 0.8 }] }).map(Math.round)),
    /* UN JOUEUR PARTI N'EST PLUS UN CANDIDAT. Antoine avait essaye plusieurs pseudos :
       il figurait cinq fois dans la liste des couleurs, avec le meme t-shirt a chaque
       fois. Ses doubles se volaient la marge, « pas sur » l'emportait, et plus personne
       ne pouvait le toucher — alors que lui touchait tout le monde. */
    doubles: (() => {
      /* Les anciens pseudos portent le MEME t-shirt, et la prise d'alors colle meme un
         peu mieux a ce qu'on voit : sans le filtre des presents, c'est un joueur PARTI
         qui serait designe — et le tir ne toucherait personne. */
      const vu = Array.from({ length: 75 }, (_, i) => (i === 1 ? 1 : 0));
      const presque = Array.from({ length: 75 }, (_, i) => (i === 1 ? 0.9 : (i === 2 ? 0.1 : 0)));
      const avant = GENS, vAvant = VUE;
      GENS = [{ id: 'vieux1', nom: 'A2a', couleur: vu },
              { id: 'ici', nom: 'Antoine', couleur: presque }];
      VUE = { joueurs: [{ id: 'ici', nom: 'Antoine' }] };
      const r = nommeParCouleur(vu);
      VUE = { joueurs: [] };
      const sans = nommeParCouleur(vu);
      GENS = avant; VUE = vAvant;
      return { nomme: r && r.sur ? r.nom : null, sansFiltre: sans && sans.sur ? sans.nom : null };
    })(),
    /* LE FILTRE DE POSITION. Grossier par construction : il n'a pas la precision de
       departager deux voisins (boussole a 20-40 deg pres, GPS a 3-20 m), seulement
       celle d'ecarter l'absurde. Sa regle de conduite est la partie a verifier : **dans
       le doute, il laisse passer** — un capteur qui hesite ne doit pas empecher de
       jouer. */
    position: (() => {
      const t = Date.now();
      const ici = { ou: { lat: 43.7, lon: 5.18, prec: 5, cap: 0, quand: t } };
      const la = (dlat, prec, age) => ({ ou: { lat: 43.7 + dlat, lon: 5.18, prec: prec || 5,
        quand: t - (age || 0) } });
      return {
        metres: Math.round(distanceM(ici.ou, la(0.00045).ou)),       /* ~50 m */
        devant: visable(ici, la(0.00009)),                            /* 10 m, dans l'axe */
        tresLoin: visable(ici, la(0.0009)),                           /* 100 m */
        dansLeDos: visable(ici, la(-0.0005)),                         /* 55 m derriere */
        dosMaisFlou: visable(ici, la(-0.0005, 60)),                   /* idem, GPS a 60 m */
        procheDerriere: visable(ici, la(-0.00004)),                   /* 4 m : angle indecidable */
        vieux: visable(ici, la(0.0009, 60000)),                       /* position d'il y a une minute */
        sansRien: visable(ici, {}),
      };
    })(),
    /* LE MODE DIAGNOSTIC. Il existe parce qu'« on ne reconnait pas les bonnes
       personnes » ne se corrige pas en devinant : il montre la ZONE lue, la COULEUR
       lue et les deux meilleurs scores, et chacune de ces trois choses appelle une
       correction differente. */
    diagEteintParDefaut: DIAG === false,
    diagBascule: (() => { basculeDiag(); const on = DIAG; basculeDiag(); return on && !DIAG; })(),
    /* la traduction case -> couleur doit etre la MEME que celle des pastilles du salon,
       sans quoi le diagnostic montrerait autre chose que ce que le vestiaire affiche */
    /* 12 teintes x 2 saturations x 3 clartes, puis 3 gris : case 1 = rouge moyen,
       49 = bleu moyen, 73 = gris moyen. */
    diagTeintes: [teinteLue(1), teinteLue(49), teinteLue(73)].join(' '),
    /* LE BOUTON EST VISIBLE ET DESSINE. Il a d'abord ete un appui long sur les
       munitions — introuvable — puis un caractere « ⓘ » que bien des polices n'ont
       pas : un carre vide ne se tape pas. */
    diagBouton: (() => {
      const b = document.querySelector('#diag');
      return !!b && !!b.querySelector('svg') && getComputedStyle(b).display !== 'none';
    })(),
    /* LE PANNEAU DIT LES TROIS CHOSES, meme sans corps detecte : sinon il se tait
       exactement quand on en a besoin. */
    diagPanneau: (() => {
      const vAvant = VUE, gAvant = GENS;
      const t = Date.now();
      MOI = 'm';
      VUE = { phase: 'partie', joueurs: [
        { id: 'm', nom: 'Moi', equipe: 'rouge', ou: { lat: 43.7, lon: 5.18, prec: 6, cap: 0, quand: t },
          lisse: { lat: 43.700002, lon: 5.180001 }, bruit: 1.2 },
        { id: 'b', nom: 'Lea', equipe: 'bleu', ou: { lat: 43.70009, lon: 5.18, prec: 6, quand: t } }] };
      GENS = [{ id: 'b', nom: 'Lea', couleur: Array.from({ length: 27 }, (_, i) => (i === 1 ? 1 : 0)) }];
      panneauDiag([], GENS, -1);
      const sansCorps = document.querySelector('#panDiag').textContent;
      /* LE GPS EN TETE : tout le reste en decoule — distances aux mines, filtre de
         position, filtre d'angle. Des coordonnees figees ou une marge de vingt metres
         expliquent la moitie des surprises, encore faut-il les voir. */
      const gpsEnTete = /^gps/i.test(document.querySelector('#panDiag').textContent.trim());
      /* ON VA CHERCHER LA POSITION. Le suivi passif ne rappelle son callback que si
         elle change assez, donc en interieur elle fige et le salon garde indefiniment
         le dernier point. Une mesure fraiche est demandee toutes les trois secondes, et
         le panneau COMPTE les mesures — sans ce compteur, « le GPS ne bouge pas » et
         « on ne recoit plus rien » donnent le meme ecran. */
      /* DEUX ANTISLASHS : ce controle vit dans un template literal, ou un antislash
         suivi de « s » est un echappement inconnu — il devient un simple « s », et la
         regex ne matche plus rien. Le banc disait « faux » sur un code juste. */
      const gpsActif = /maximumAge:\\s*0/.test(suisMaPosition.toString())
        && /getCurrentPosition/.test(suisMaPosition.toString());
      VUE = vAvant; GENS = gAvant;
      /* La MEDIANE a sa ligne : c'est elle qui sert a toutes les distances, et la voir
         a cote de la brute montre ce que le lissage absorbe. Et les coordonnees sont
         coupees aux QUATRE DERNIERS chiffres — les premiers ne changent jamais et
         rendaient illisible le seul endroit ou il se passe quelque chose. */
      /* quatre antislashs : on est dans un template literal, qui en mange un (voir
         docs/bancs.md — le piege a deja coute un banc qui mentait) */
      const coupe = /…\\d{4}, …\\d{4}/.test(sansCorps);
      return gpsEnTete && gpsActif && coupe
        && ['gps', 'médiane', 'mesures', 'vêtement', 'position', 'angle']
          .every((m) => sansCorps.includes(m));
    })(),
    /* LA CLARTE SEPARE DEUX TONS DE LA MEME FAMILLE. Avant qu'elle n'entre dans les
       cases chromatiques, un rouge vif et un bordeaux rendaient la MEME signature
       (1,00) : c'est le « ca hesite entre Capou et Fk, 50 % chacun ». L'echelle est
       LOGARITHMIQUE — en lineaire, tout ce qui est plus clair que la piece tombait
       encore dans la meme case (0,92). */
    clarte: (() => {
      const c2 = document.createElement('canvas'); c2.width = 300; c2.height = 300;
      const x2 = c2.getContext('2d', { willReadFrequently: true });
      const haut = (coul, gain) => {
        x2.fillStyle = '#5b5f55'; x2.fillRect(0, 0, 300, 300);
        x2.fillStyle = coul; x2.fillRect(100, 100, 100, 100);
        if (gain) {
          const d2 = x2.getImageData(0, 0, 300, 300);
          for (let k = 0; k < d2.data.length; k += 4) {
            d2.data[k] *= gain; d2.data[k + 1] *= gain; d2.data[k + 2] *= gain;
          }
          x2.putImageData(d2, 0, 0);
        }
        return signatureCouleur(x2, [104, 104, 92, 92]);
      };
      const vif = haut('#d03a2f'), bordeaux = haut('#6e1f18'), vifOmbre = haut('#d03a2f', 0.4);
      return {
        deuxRouges: +ressemblanceCouleur(vif, bordeaux).toFixed(2),
        memeRougeALOmbre: +ressemblanceCouleur(vif, vifOmbre).toFixed(2),
      };
    })(),
    /* L'ANGLE DEPARTAGE SANS TRANCHER : un bonus, plafonne, qui separe deux candidats a
       egalite mais ne renverse pas un ecart franc. */
    angle: (() => {
      const t = Date.now();
      const moi = { ou: { lat: 43.7, lon: 5.18, prec: 3, cap: 0, quand: t } };
      const devant = { id: 'd', ou: { lat: 43.7004, lon: 5.18, prec: 3, quand: t } };
      const cote = { id: 'c', ou: { lat: 43.7, lon: 5.1805, prec: 3, quand: t } };
      /* DEUX CANDIDATS A EGALITE — c'est le cas d'Antoine, « 50 % chacun ». L'angle doit
         les departager ; sur un ecart franc, il ne doit RIEN renverser, et le controle
         suivant le verifie. */
      const sig = Array.from({ length: 75 }, (_, i) => (i === 2 ? 1 : 0));
      const aEgalite = (part) => Array.from({ length: 75 },
        (_, i) => (i === 2 ? part : (i === 5 ? 1 - part : 0)));
      const vAvant = VUE;
      VUE = { joueurs: [devant, cote] };
      const gens = [{ id: 'c', nom: 'Cote', couleur: aEgalite(0.55) },
                    { id: 'd', nom: 'Devant', couleur: aEgalite(0.50) }];
      const sans = affecteCouleurs([sig], gens)[0];
      const avec = affecteCouleurs([sig], gens, moi)[0];
      VUE = vAvant;
      return {
        bonusDevant: +bonusAngle(moi, devant).toFixed(2),
        bonusCote: +bonusAngle(moi, cote).toFixed(2),
        sans: sans && sans.nom, avec: avec && avec.nom,
        /* et sur un ecart FRANC, l'angle ne renverse rien */
        franc: (() => {
          const net = [{ id: 'c', nom: 'Cote', couleur: sig },
                       { id: 'd', nom: 'Devant', couleur: aEgalite(0.5) }];
          const r = affecteCouleurs([sig], net, moi)[0];
          return r && r.nom;
        })(),
      };
    })(),
    /* UN NOM POUR UN SEUL CORPS. Nomme chacun dans son coin, deux personnes a l'ecran
       revendiquent le meme joueur — et c'est la que la reconnaissance se trompe : celui
       qu'on vise lui ressemble a 0,55, le voisin a 0,95, et c'est pourtant le premier
       qui recoit le nom. Resolus ENSEMBLE, le nom va au mieux place et l'autre prend ce
       qui lui reste. */
    exclusif: (() => {
      const rouge = Array.from({ length: 75 }, (_, i) => (i === 1 ? 1 : 0));
      const presque = Array.from({ length: 75 }, (_, i) => (i === 1 ? 0.6 : (i === 2 ? 0.4 : 0)));
      const bleu = Array.from({ length: 75 }, (_, i) => (i === 50 ? 1 : 0));
      const gens = [{ id: 'lea', nom: 'Lea', couleur: rouge }, { id: 'tom', nom: 'Tom', couleur: bleu }];
      const avant = GENS, vAvant = VUE;
      GENS = gens; VUE = { joueurs: gens.map((g) => ({ id: g.id })) };
      const chacun = [nommeParCouleur(presque), nommeParCouleur(rouge)]
        .map((x) => (x && x.sur ? x.nom : null)).join(',');
      const ensemble = affecteCouleurs([presque, rouge], gens).map((x) => (x ? x.nom : null)).join(',');
      /* et un corps qui ne ressemble a personne d'autre garde bien son propre nom */
      const deuxJoueurs = affecteCouleurs([bleu, rouge], gens).map((x) => (x ? x.nom : null)).join(',');
      GENS = avant; VUE = vAvant;
      return { chacun, ensemble, deuxJoueurs };
    })(),
    /* PLUS AUCUN VISAGE DANS LA CHAINE : ni modele charge, ni fonction pour en deduire
       un torse. Le banc le verifie, parce que c'est la tentation evidente au prochain
       bug de reconnaissance — et qu'un visage est cache par le telephone qu'on tient. */
    sansVisage: typeof torseSousLaTete === 'undefined' && typeof nomme === 'undefined'
      && cfg.face.enabled === false,
  };
}`;

/* ET SUR DE VRAIES PERSONNES : deux promeneurs, le meme torse vu a deux tailles contre
 * celui du voisin. C'est le chiffre qui decide si un dos est nommable. */
const CORPS = `(async () => {
  const H = new Human.Human(cfg); await H.load(); H.config.face.enabled = false;
  const i = new Image(); i.src = 'banc/corps.jpg'; await i.decode();
  const fais = async (w, h) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#222'; x.fillRect(0, 0, w, h);
    const e = Math.min(w / i.naturalWidth, h / i.naturalHeight);
    x.drawImage(i, (w - i.naturalWidth * e) / 2, (h - i.naturalHeight * e) / 2, i.naturalWidth * e, i.naturalHeight * e);
    const R = await H.detect(c);
    const corps = (R.body || []).slice().sort((a, b) => a.box[0] - b.box[0]);
    return { n: corps.length, sig: corps.map((b) => signatureCouleur(x, torseDuCorps(b))) };
  };
  const g = await fais(640, 480), p = await fais(480, 360);
  return JSON.stringify({
    corps: g.n,
    memeTorse: g.sig[0] && p.sig[0] ? +ressemblanceCouleur(g.sig[0], p.sig[0]).toFixed(2) : -1,
    autreTorse: g.sig[0] && g.sig[1] ? +ressemblanceCouleur(g.sig[0], g.sig[1]).toFixed(2) : -1,
  });
})()`;

/* LES ETIQUETTES DES ADVERSAIRES : nom et vies poses au-dessus de chaque corps reconnu.
 * Elles existent parce que nommer par la COULEUR est bon marche — un descripteur de
 * visage a chaque image serait hors de prix. */
const ETIQ_T = `function essaiEtiquettes() {
  MOI = 'moi';
  VUE = { phase: 'partie', vies: 3, chargeur: 12, reste: 1000, score: { rouge: 0, bleu: 0 }, journal: [],
    joueurs: [{ id: 'moi', nom: 'Moi', equipe: 'rouge', vies: 3, vivant: true, munitions: 5, renaitA: 0 },
              { id: 'lea', nom: 'Lea', equipe: 'bleu', vies: 2, vivant: true, munitions: 5, renaitA: 0 }] };
  const V = { clientWidth: 390, clientHeight: 844 }, C = { width: 640, height: 480 };
  etiquettes([{ box: [100, 100, 80, 300], qui: { id: 'lea', sur: true } },
              { box: [300, 100, 80, 300], qui: { id: 'moi', sur: true } },
              { box: [500, 100, 80, 300], qui: null }], V, C);
  const e = document.querySelectorAll('#etiquettes .eti');
  const un = e[0];
  return {
    etiN: e.length,
    etiNom: un ? un.querySelector('b').textContent : '',
    etiPleins: un ? un.querySelectorAll('i.plein').length : -1,
    etiEquipe: un ? un.className.trim() : '',
    etiPosee: un ? (parseFloat(un.style.left) > 0 && parseFloat(un.style.top) > 0) : false,
  };
}`;

/* LES MENUS. Ce qui s'y verifie n'est pas l'allure — c'est le CHEMIN : un joueur qui
 * veut jouer seul ne doit pas tomber sur un formulaire, et un salon doit dire qui est
 * avec qui sans qu'on ait a lire la couleur de chaque liseré. */
const MENUS_T = `function essaiMenus() {
  ecran('ecrEntree');
  const repliAvant = !document.querySelector('#ecrNom').classList.contains('on');
  document.querySelector('#bDuo').click();
  const ouvertApres = document.querySelector('#ecrNom').classList.contains('on')
    && !document.querySelector('#ecrEntree').classList.contains('on');
  /* LE POINT QU'ANTOINE A VU : un bouton hors de la fenetre, dans un ecran qui ne
     defile pas, est un bouton qui n'existe pas. On verifie donc que les menus defilent
     et que l'ecran du jeu, lui, reste fige. */
  const defile = getComputedStyle(document.querySelector('#ecrNom')).overflowY;
  const jeuFige = getComputedStyle(document.querySelector('#ecrJeu')).overflowY;
  const boutonChezLui = document.querySelector('#ecrNom').contains(document.querySelector('#bEntrer'));
  document.querySelector('#bRetour').click();
  const retour = document.querySelector('#ecrEntree').classList.contains('on');
  MOI = 'm';
  VUE = { phase: 'salon', vies: 3, chargeur: 12, score: { rouge: 0, bleu: 0 }, journal: [],
    joueurs: [{ id: 'm', nom: 'Antoine', equipe: 'rouge', pret: true },
              { id: 'b', nom: 'Lea', equipe: 'bleu', pret: true },
              { id: 'c', nom: 'Tom', equipe: 'bleu', pret: false, teinte: 'rgb(238,43,43)' },
              { id: 'd', nom: 'Jo', equipe: 'violet', pret: true }],
    equipes: ['rouge', 'bleu', 'violet'] };
  ecran('ecrSalon'); dessineSalon();
  return {
    meRepli: repliAvant,
    meOuvert: ouvertApres,
    meDefile: defile,
    meJeuFige: jeuFige,
    meBoutonChezLui: boutonChezLui,
    meRetour: retour,
    armesPage: Object.keys(ARMES_VUE).sort().reduce((o, k) => { o[k] = ARMES_VUE[k].stats; return o; }, {}),
    armePosee: (poseArme('sniper'), ARME_POSEE),
    armeDessin: !!document.querySelector('#arme svg'),
    armeNom: document.querySelector('#armeNom').textContent,
    armeCartes: (dessineChoixArmes('fusil'), document.querySelectorAll('#choixArmes .carteArme').length),
    armeChoisie: document.querySelector('#choixArmes .sel').dataset.arme,
    meSoloSansForm: repliAvant && !document.querySelector('#bSolo').disabled,
    /* TROIS CAMPS. Le salon les fabrique depuis la liste du serveur : on compte donc
       les colonnes, pas des identifiants ecrits en dur. */
    meCamps: document.querySelectorAll('#camps .camp').length,
    meRouges: document.querySelectorAll('#camps .camp.r li').length,
    meBleus: document.querySelectorAll('#camps .camp.b li').length,
    meViolets: document.querySelectorAll('#camps .camp.v li').length,
    meCompteur: document.querySelector('#camps .camp.b em').textContent,
    meCamp: document.querySelector('#bCamp').textContent,
    meBoutons: [...document.querySelectorAll('#equipes button')].map((b) => b.textContent).join(','),
    meLancer: document.querySelector('#bLancer').disabled,
    mePastille: !!document.querySelector('#camps .camp.b .pot'),
  };
}`;

/* LE MODE SOLO. Tout s'y verifie sans camera ni capteurs : les robots sont de la
 * geometrie, pas de la reconnaissance — c'est precisement ce qui le rend fluide. */
const ROBO_T = `function essaiRobots() {
  const L = 390, H = 844;
  const neuf = (az, el, dist, vie) => ({ az, el, dist, vie, vieMax: vie, prochainTir: 0,
    touche: 0, mort: 0, vitesse: 0.06, balance: 0 });
  ROBO.on = true; ROBO.yaw = 0; ROBO.pitch = 0; ROBO.score = 0; ROBO.vies = 3;
  ROBO.munitions = 12; ROBO.rechargeA = 0; ROBO.mortA = 0; ROBO.finie = false; ROBO.vague = 1;
  ROBO.robots = [neuf(0, 0, 1, 1), neuf(90, 0, 0.8, 2)];
  const centre = roboProjette(ROBO.robots[0], L, H);
  const cote = roboProjette(ROBO.robots[1], L, H);
  /* on se tourne de 90 degres : celui qui etait sur le cote passe au centre */
  ROBO.yaw = 90;
  const tourne = roboProjette(ROBO.robots[1], L, H);
  ROBO.yaw = 0;
  const viseCentre = roboVise(L, H) === ROBO.robots[0];
  /* un tir qui tue : +10 et une balle en moins */
  roboTir(L, H);
  const apres = { score: ROBO.score, mun: ROBO.munitions, mort: ROBO.robots[0].mort > 0 };
  /* deux tirs colles : le second ne part pas */
  roboTir(L, H);
  const cadence = ROBO.munitions;
  /* RECHARGER QUAND ON VEUT, sans attendre d'etre a sec. */
  ROBO.munitions = 7; ROBO.rechargeA = 0; roboEtat();
  const avantPlein = document.querySelector('#recharger').disabled;
  recharge();
  const apresDemande = ROBO.rechargeA > 0;
  ROBO.rechargeA = 0; ROBO.munitions = statsArme(ROBO.arme).chargeur; roboEtat();
  const pleinBloque = document.querySelector('#recharger').disabled;
  recharge();
  const pleinIgnore = ROBO.rechargeA === 0;
  ROBO.munitions = 2; roboEtat();
  const besoin = document.querySelector('#recharger').classList.contains('besoin');

  /* la derniere balle arme la recharge toute seule. On remet le chronometre de cadence
     a zero : sans ca le tir precedent bloque celui-ci et le controle ne mesure rien. */
  ROBO.munitions = 1;
  roboDernierTir = 0;
  const t0 = performance.now();
  roboTir(L, H);
  const rechargeArmee = ROBO.munitions === 0 && ROBO.rechargeA > t0;
  /* une vague repartit les robots TOUT AUTOUR : il faut se retourner */
  ROBO.robots = [];
  roboVague();
  const az = ROBO.robots.map(function (r) { return r.az; });
  const etendue = Math.round(Math.max.apply(null, az) - Math.min.apply(null, az));
  roboEtat();
  return {
    roCentre: Math.round(centre.x) + ',' + (centre.dedans ? 'dedans' : 'dehors'),
    roCote: cote.dedans,
    roTourne: Math.abs(tourne.x - L / 2) < 2,
    roVise: viseCentre,
    roScore: apres.score, roMun: apres.mun, roMort: apres.mort,
    roCadence: cadence,
    roRecharge: rechargeArmee,
    roEtendue: etendue,
    roRechargeDemandee: apresDemande,
    roRechargeLibre: avantPlein === false,
    roPleinBloque: pleinBloque,
    roPleinIgnore: pleinIgnore,
    roBesoin: besoin,
    roVies: document.querySelectorAll('#vies i.plein').length,
    roChrono: document.querySelector('#chrono').textContent,
  };
}`;

/* LA BARRE DE VIE, mesuree a l'ecran. Elle existait deja quand Antoine a dit « elle doit
 * s'afficher » : elle faisait 26 x 7 px dans un coin, sous le bouton de tir. « Present
 * dans le DOM » et « visible en courant » sont deux choses differentes, et seule la
 * seconde compte — d'ou un controle sur la TAILLE, pas sur l'existence. */
const HUD = `function hud() {
  MOI = 'x1';
  const etat = (vies) => ({ phase: 'partie', vies: 3, chargeur: 12, reste: 120000,
    score: { rouge: 0, bleu: 0 }, journal: [],
    joueurs: [{ id: 'x1', nom: 'Paul', equipe: 'rouge', vies, vivant: true, touches: 0, recu: 0,
                munitions: 7, renaitA: 0 }] });
  ecran('ecrJeu');
  VUE = etat(3); dessineJeu();
  const seg = document.querySelector('#vies').children[0].getBoundingClientRect();
  const calme = document.querySelector('#peril').classList.contains('on');
  VUE = etat(1); dessineJeu();
  const peril = document.querySelector('#peril').classList.contains('on');
  return { segHaut: Math.round(seg.height), segLarge: Math.round(seg.width), calme, peril };
}`;

function dansLaPage(url, exprs, attente) {
  const liste = [].concat(exprs);
  const r = spawnSync('node', [path.join(RACINE, 'bin', 'clic.js'), url, JSON.stringify([attente, ...liste])],
    { encoding: 'utf8', timeout: 400000 });
  const brut = (r.stdout || '') + (r.stderr || '');
  const tous = [...brut.matchAll(/=>\s+"(\{.*\})"/g)].map((m) => JSON.parse(JSON.parse('"' + m[1] + '"')));
  if (tous.length < liste.length) {
    console.log(`  ECHEC  ${url} n'a pas tout rendu — Chrome ou les modeles\n` + brut.slice(-700));
    return null;
  }
  return tous;
}

/* LA PAGE NE DOIT PLUS JAMAIS RALLUMER LE VISAGE. Ses modeles ne sont plus livres : une
 * seule ligne oubliee (`face.enabled = true`, restee apres le retrait) suffisait a figer
 * l'ecran de la photo sur « on regarde… », parce que `human` attendait un fichier
 * absent. Ca se verifie dans le TEXTE du fichier — c'est la seule facon d'attraper une
 * ligne qui ne s'execute que sur un ecran precis. */
/* `font: 700 13px/1.3 inherit` EST INVALIDE, et silencieusement. Dans le raccourci
 * `font`, la derniere valeur est une FAMILLE de police : `inherit` n'en est pas une, et
 * le navigateur jette alors la declaration ENTIERE — poids, taille, interligne compris.
 * Vingt-six regles de la page etaient dans ce cas ; ca ne s'est vu que le jour ou l'une
 * d'elles demandait 64 px (le compte a rebours d'une mine, affiche en 16). */
function cssSansRaccourciInvalide() {
  const t = fs.readFileSync(path.join(RACINE, 'public', 'jeu', 'lw', 'jeu.html'), 'utf8');
  const mauvaises = (t.match(/font:[^;{}]*inherit\s*;/g) || []).length;
  ok('aucun raccourci `font` ne finit par `inherit`', mauvaises, 0);
}

/* LE SUIVI DE POSITION DOIT DEMARRER SUR LE CHEMIN NORMAL. Il n'etait lance que par
 * `rejoinsLaPartie`, donc jamais quand la partie partait DU SALON — ou l'on arrive par
 * `surEtat`. Les seules coordonnees venaient alors du bouton mine, qui prend un point
 * unique : « les coordonnees ne changent absolument jamais ». Ca ne se voit pas a
 * l'execution sans deux telephones et une vraie partie ; ca se lit dans le texte. */
function suiviDemarreEnPartie() {
  const t = fs.readFileSync(path.join(RACINE, 'public', 'jeu', 'lw', 'jeu.js'), 'utf8');
  const surEtat = t.slice(t.indexOf('async function surEtat('), t.indexOf('function ecoute('));
  ok('surEtat lance le suivi de position', /suisMaPosition\(\)/.test(surEtat), true);
}

function sourceSansVisage() {
  for (const f of ['jeu.js', 'robots.js', 'armes.js']) {
    const t = fs.readFileSync(path.join(RACINE, 'public', 'jeu', 'lw', f), 'utf8');
    const lignes = t.split('\n').filter((l) => /face\.(enabled|description)\s*=\s*true/.test(l));
    ok(`${f} ne rallume aucun modele de visage`, lignes.length, 0);
  }
}

setTimeout(async () => {
  SECRET = secretDuBanc();
  sourceSansVisage();
  cssSansRaccourciInvalide();
  suiviDemarreEnPartie();
  await arbitrage();
  await installable();

  const pages = dansLaPage(`http://127.0.0.1:${PORT}/lw/${SECRET}`,
    [`${HUD}; ${ETAPES_T}; ${COULEUR_T}; ${ETIQ_T}; ${ROBO_T}; ${MENUS_T}; ${VISEE}`, CORPS], 3000);
  if (!pages) { salon.kill(); process.exit(1); }
  const [g, cps] = pages;
  ok('le rayon du viseur suit le recadrage de la video', g.rayon, (v) => v > 15 && v < 30);
  ok('une tete sous le reticule est visee', g.centree, true);
  ok('une tete a cote ne l\'est pas', g.loin, false);
  /* LE BUG DU 21 DECEMBRE : on prenait la tete la plus GROSSE du viseur. Viser quelqu'un
     tirait donc sur son voisin — « viser un inconnu touche l'autre equipe ». */
  ok('entre deux tetes, c\'est celle du reticule qui est visee', g.choix, true);
  ok('et l\'ordre de detection n\'y change rien', g.choixInverse, true);
  ok('aucune tete sous le reticule : on ne vise rien', g.rien, true);
  ok('la barre de vie est epaisse', g.segHaut, (v) => v >= 12);
  ok('et elle prend la largeur', g.segLarge, (v) => v > 120);
  ok('a trois vies, pas de cadre rouge', g.calme, false);
  ok('a la derniere vie, le cadre rouge', g.peril, true);
  ok('une partie qui demarre ne sort pas de l\'ecran de scan', g.resteAuScan, true);
  ok('et l\'etape suit l\'ecran', g.etapeApres, 'salon');

  /* ---- la couleur du vetement : ce qui nomme un dos ---- */
  ok('la signature a 75 cases et somme a 1', `${g.taille}/${g.somme}`, '75/1');
  ok('deux fois la meme couleur se ressemblent', g.memeCouleur, 1);
  ok('bleu et rouge ne se ressemblent pas', g.bleuRouge, (v) => v < 0.1);
  ok('le noir et le gris se distinguent', g.noirGris, (v) => v < 0.25);
  /* L'INVARIANCE A LA LUMIERE, le chiffre qui decide : un meme haut passe a l'ombre
     doit rester reconnaissable, sans que deux hauts differents se confondent pour
     autant. Avant la correction : 0,00 et 1,00 — exactement a l'envers. */
  ok('le meme haut passe a l\'ombre reste le meme', g.memeALOmbre, (v) => v > 0.8);
  ok('et un autre haut a l\'ombre reste un autre', g.autreALOmbre, (v) => v < 0.4);
  ok('une zone tombee hors de l\'image ne rend rien', g.horsCadre, true);
  ok('une zone a cheval sur le bord, si', g.auBord, true);
  ok('le torse se prend entre les epaules et les hanches', g.torse, '[31,110,38,80]');
  /* La reference se prend desormais AVEC LA MEME FONCTION que le jeu : il ne reste
     aucune seconde facon de viser un torse, donc aucun ecart possible entre les deux. */
  ok('plus rien ne depend d\'un visage', g.sansVisage, true);
  /* ---- le filtre de position ---- */
  ok('les distances sont justes', g.position.metres, (v) => v >= 48 && v <= 52);
  ok('quelqu\'un dans l\'axe, a dix metres, reste visable', g.position.devant, true);
  ok('a cent metres, non', g.position.tresLoin, false);
  ok('dans le dos a cinquante metres, non plus', g.position.dansLeDos, false);
  /* LES TROIS SUIVANTS SONT LE COEUR DE LA REGLE : dans le doute, on laisse passer. */
  ok('mais avec un GPS a soixante metres, on ne tranche pas', g.position.dosMaisFlou, true);
  ok('ni a quatre metres, ou la direction est indecidable', g.position.procheDerriere, true);
  ok('une position d\'il y a une minute ne dit plus rien', g.position.vieux, true);
  ok('et sans capteurs, on joue comme avant', g.position.sansRien, true);
  /* ---- la clarte, et l'angle en depart ---- */
  ok('un rouge vif et un bordeaux ne se confondent plus', g.clarte.deuxRouges, (v) => v < 0.6);
  ok('et le meme rouge a l\'ombre reste le meme', g.clarte.memeRougeALOmbre, (v) => v > 0.85);
  ok('l\'angle donne un bonus a qui est dans l\'axe', g.angle.bonusDevant, 0.12);
  ok('et rien a qui est a quatre-vingt-dix degres', g.angle.bonusCote, 0);
  /* Sans l'angle, la couleur seule donne le mauvais : c'est le cas « 50 % chacun ». */
  ok('sans l\'angle, c\'est la couleur seule qui tranche', g.angle.sans, 'Cote');
  ok('avec, celui qu\'on vise l\'emporte', g.angle.avec, 'Devant');
  ok('mais sur un ecart franc, l\'angle ne renverse rien', g.angle.franc, 'Cote');
  ok('le diagnostic est eteint par defaut', g.diagEteintParDefaut, true);
  ok('son bouton est visible et dessine', g.diagBouton, true);
  ok('le panneau s\'ouvre sur le GPS, puis vetement, position et angle', g.diagPanneau, true);
  ok('et il se bascule', g.diagBascule, true);
  ok('ses couleurs sont celles des pastilles du salon', g.diagTeintes,
    'rgb(188,78,78) rgb(78,78,188) rgb(130,130,130)');
  ok('nommes chacun dans son coin, deux corps revendiquent le meme joueur',
    g.exclusif.chacun, 'Lea,Lea');
  ok('resolus ensemble, le nom va au mieux place', g.exclusif.ensemble, ',Lea');
  ok('et deux personnes distinctes gardent chacune la leur', g.exclusif.deuxJoueurs, 'Tom,Lea');
  ok('les anciens pseudos ne volent plus l\'identification', g.doubles.nomme, 'Antoine');
  /* et sans le filtre, c'est bien un PARTI qui gagnait — le controle du dessus ne
     prouverait rien si le cas d'avant passait deja. */
  ok('sans ce filtre, c\'est un joueur parti qui etait designe', g.doubles.sansFiltre, 'A2a');
  ok('les deux promeneurs sont vus', cps.corps, 2);
  /* MESURE : meme torse a deux tailles 0,96 ; le torse du voisin 0,26. La couleur separe
     mieux que le visage (0,83 contre 0,36) — tant que deux joueurs ne s'habillent pas
     pareil, ce que le salon signale a l'enregistrement. */
  ok('le meme torse se reconnait d\'une taille a l\'autre', cps.memeTorse, (v) => v > 0.8);
  ok('celui du voisin, non', cps.autreTorse, (v) => v >= 0 && v < 0.5);

  /* ---- ce qu'on voit a l'ecran pendant la partie ---- */
  ok('une etiquette par adversaire reconnu, et une seule', g.etiN, 1);
  ok('elle porte son prenom', g.etiNom, 'Lea');
  ok('et ses vies restantes', g.etiPleins, 2);
  ok('aux couleurs de son equipe', g.etiEquipe, 'eti b');
  ok('posee au-dessus de lui', g.etiPosee, true);

  /* ---- le mode solo : des robots, et pas un modele qui tourne ---- */
  ok('un robot droit devant est au centre', g.roCentre, '195,dedans');
  ok('un robot a 90 degres n\'est pas a l\'ecran', g.roCote, false);
  ok('on se tourne, il arrive au centre', g.roTourne, true);
  ok('le reticule designe celui du centre', g.roVise, true);
  ok('un robot abattu rapporte 10', g.roScore, 10);
  ok('et coute une balle', g.roMun, 11);
  ok('il part en morceaux', g.roMort, true);
  ok('deux tirs colles : le second ne part pas', g.roCadence, 11);
  ok('la derniere balle arme la recharge', g.roRecharge, true);
  /* une vague posee d'un seul cote se jouerait sans bouger : ce n'est pas le jeu. */
  ok('une vague entoure le joueur', g.roEtendue, (v) => v > 180);
  ok('le bouton recharger est actif chargeur entame', g.roRechargeLibre, true);
  ok('il arme la recharge quand on y touche', g.roRechargeDemandee, true);
  ok('chargeur plein, il est eteint', g.roPleinBloque, true);
  ok('et il ne fait rien si on insiste', g.roPleinIgnore, true);
  ok('chargeur presque vide, il se signale', g.roBesoin, true);
  ok('le HUD du solo est celui de la partie', g.roVies, 3);
  /* en solo le bandeau du haut n'a qu'un score (une seule equipe) : les robots encore
     debout se comptent a cote de la vague, la ou on lit le temps a plusieurs */
  ok('et le chrono compte les vagues et les robots', g.roChrono, (v) => /^vague \d+ · \d+$/.test(v));

  /* ---- les menus : le chemin, pas l'allure ---- */
  ok('l\'accueil n\'affiche pas de formulaire', g.meRepli, true);
  ok('on peut partir en solo sans rien remplir', g.meSoloSansForm, true);
  ok('« a plusieurs » ouvre son propre ecran', g.meOuvert, true);
  ok('le bouton CONTINUER vit dans cet ecran', g.meBoutonChezLui, true);
  ok('les menus defilent (sinon un bouton hors champ est perdu)', g.meDefile, 'auto');
  ok('l\'ecran de jeu, lui, ne bouge pas', g.meJeuFige, 'hidden');
  ok('et l\'on revient en arriere', g.meRetour, true);

  /* ---- les armes ---- */
  /* DEUX TABLES, UNE SEULE VERITE : le salon arbitre a plusieurs, la page arbitre en
     solo. Si elles divergent, la meme arme ne fait pas la meme chose selon le mode —
     et rien ne le dirait. */
  /* On compare les CHIFFRES, pas les objets : le salon porte en plus un nom d'affichage,
     et l'ordre des cles n'a rien a dire. */
  const chiffres = (t) => Object.keys(t || {}).sort().map((k) => {
    const a2 = t[k];
    return `${k}:${a2.chargeur},${a2.cadence},${a2.recharge},${a2.degats}`;
  }).join(' | ');
  ok('les armes de la page sont celles du salon', chiffres(g.armesPage), chiffres(ARMES_SALON));
  ok('le dessin suit l\'arme portee', `${g.armePosee}/${g.armeDessin}/${g.armeNom}`, 'sniper/true/SNIPER');
  ok('trois armes au choix quand on est a terre', g.armeCartes, 3);
  ok('et celle qu\'on porte est marquee', g.armeChoisie, 'fusil');
  ok('le salon montre les trois camps', g.meCamps, 3);
  ok('et y range chacun', `${g.meRouges}/${g.meBleus}/${g.meViolets}`, '1/2/1');
  ok('chaque camp compte les siens', g.meCompteur, '2');
  /* A trois camps, « l'autre equipe » ne veut plus rien dire : le bouton annonce celui
     ou l'on VA, et on tourne. */
  ok('le bouton annonce le camp suivant', g.meCamp, 'PASSER CHEZ LES BLEUS');
  ok('on choisit son camp parmi trois', g.meBoutons, 'ROUGE,BLEU,VIOLET');
  ok('deux joueurs prets suffisent a lancer', g.meLancer, false);
  ok('la couleur enregistree se voit dans le salon', g.mePastille, true);

  salon.kill();

  console.log(`${n - rates}/${n} controles — meme torse ${cps.memeTorse}, celui du voisin ${cps.autreTorse}`);
  process.exit(rates ? 1 : 0);
}, 900);
