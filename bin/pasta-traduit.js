#!/usr/bin/env node
/* pasta-traduit.js — traduire le texte d'Emerald Pasta, en resistant a tout.
 *
 * Les 9 583 phrases sortent de `pasta-extrait.js` ; celui-ci les fait traduire par
 * `claude -p`, par lots, et **ecrit chaque lot des qu'il arrive**. C'est la seule chose
 * qui compte dans ce fichier : le travail dure une heure, il tourne sur la fenetre
 * d'usage de l'abonnement, et il peut etre coupe a n'importe quelle seconde — fenetre
 * epuisee, session fermee, machine relancee. Rien de ce qui est traduit ne doit etre a
 * refaire.
 *
 *   node bin/pasta-traduit.js            les phrases
 *   node bin/pasta-traduit.js mots       les mots (traduction + nature + conjugaison)
 *   node bin/pasta-traduit.js etat       ou on en est, sans rien lancer
 *
 * Relancer la commande REPREND ou elle s'etait arretee : ce qui est deja dans
 * `traductions.jsonl` n'est jamais redemande. Voir docs/emerald-pasta.md.
 */
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');

const DOS = process.env.PASTA_DIR
  || path.join(os.homedir(), '.claude', 'phone_director', 'emerald-pasta');
const T = path.join(DOS, 'textes');
const MODE = (process.argv[2] || 'phrases').toLowerCase();
const MODELE = process.env.PASTA_MODELE || 'sonnet';
const LOT = +(process.env.PASTA_LOT
  || (MODE === 'mots' ? 25 : MODE === 'courtes' ? 60 : 30));   // les courtes tiennent a 60
const FRONTS = +(process.env.PASTA_FRONTS || 2);     // combien de lots en meme temps

/* --- ce qu'on demande ------------------------------------------------------
 * Trois consignes qui ne sont pas du style mais de la MECANIQUE : les trous du jeu
 * (`{JOUEUR}`) doivent ressortir identiques — ils seront remplis a l'execution —, les
 * sauts de ligne sont l'affichage du jeu, et une phrase rendue sans son id est une
 * phrase perdue. */
const CONSIGNE_PHRASES = `Tu traduis les dialogues de Pokemon Emeraude (version italienne) vers le francais.

Rends UNIQUEMENT du JSONL : une ligne par phrase, {"id":<l'id recu>,"fr":"<la traduction>"}.
Pas un mot avant, pas un mot apres, pas de bloc de code.

- garde les variables entre accolades a l'identique : {JOUEUR}, {VAR1}, {RIVAL}, {VERSION}...
- garde les sauts de ligne \\n la ou ils sont : c'est la mise en page des boites du jeu
- garde en MAJUSCULES ce qui l'est (noms de lieux, d'objets, POKéMON) et traduis-les
- tutoie, parle comme le jeu : court, direct, naturel. Pas de francais guinde
- une phrase coupee au debut ou sans fin, tu la traduis telle quelle, sans la completer`;

const CONSIGNE_MOTS = `Tu fais des fiches de vocabulaire italien pour un francophone qui joue a Pokemon Emeraude en italien.

Rends UNIQUEMENT du JSONL : une ligne par mot recu, pas un mot avant ni apres.
{"mot":"<le mot recu>","fr":"<traductions, 1 a 3, separees par une virgule>","nat":"<nom|verbe|adj|adv|prep|pron|art|conj|interj|nom propre>","base":"<la forme du dictionnaire>","conj":{"presente":[6 formes],"imperfetto":[...],"futuro":[...],"condizionale":[...],"congiuntivo":[...],"passato remoto":[...]}}

- "conj" UNIQUEMENT si le mot est un verbe : les temps SIMPLES, six personnes dans l'ordre io/tu/lui/noi/voi/loro. Jamais de temps composes.
- "base" : l'infinitif pour un verbe, le masculin singulier pour un nom ou un adjectif, le mot lui-meme sinon.
- un nom propre du jeu (POKéMON, ARANCIA, nom de ville) : nat "nom propre", fr le nom francais s'il existe, sinon le mot.`;

/* LES CHAINES COURTES — noms de lieux, d'objets, entrees de menu. Elles etaient hors
 * champ au depart (« ce n'est pas de l'italien a apprendre ») ; Antoine a tranche l'autre
 * sens le 26 novembre 2026 : TOUT doit etre traduisible. C'est « NUOVO GIOCO » qui l'a
 * decide — l'ecran d'accueil du jeu, qu'on ne pouvait pas lire.
 *
 * Elles ne se traduisent pas comme des phrases : il n'y a pas de contexte, la casse est
 * de l'affichage (une boite de menu est en capitales), et la longueur compte — une entree
 * de menu qui double de largeur sort de sa boite. */
const CONSIGNE_COURTES = `Tu traduis les TEXTES COURTS de Pokemon Emeraude (version italienne) vers le francais : entrees de menu, noms de lieux, noms d'objets, bouts de phrases.

Rends UNIQUEMENT du JSONL : une ligne par texte, {"id":<l'id recu>,"fr":"<la traduction>"}.
Pas un mot avant, pas un mot apres, pas de bloc de code.

- garde la CASSE a l'identique : « NUOVO GIOCO » devient « NOUVELLE PARTIE », pas « Nouvelle partie »
- reste AUSSI COURT que l'original : c'est une boite de menu, un texte qui double sort de sa boite
- garde les variables entre accolades ({JOUEUR}, {VAR1}) et les sauts de ligne \\n a l'identique
- un nom de lieu ou de personnage du jeu se traduit s'il a un nom francais connu, sinon on le laisse
- un bout de texte sans debut ni fin se traduit tel quel, sans le completer
- si le texte n'est pas de l'italien lisible (symboles, charabia), rends-le a l'identique`;

/* --- l'etat, ecrit au fil de l'eau ----------------------------------------- */
const FICH = MODE === 'mots'
  ? { source: 'mots.jsonl', sortie: 'mots-fr.jsonl', cle: 'mot', etat: 'traduction-mots.json' }
  : MODE === 'courtes'
    ? { source: 'courtes.jsonl', sortie: 'courtes-fr.jsonl', cle: 'id', etat: 'traduction-courtes.json' }
    : { source: 'dialogues.jsonl', sortie: 'traductions.jsonl', cle: 'id', etat: 'traduction-etat.json' };
const SORTIE = path.join(T, FICH.sortie);
const ETAT = path.join(T, FICH.etat);
const ECHECS = path.join(T, MODE === 'mots' ? 'mots-echecs.jsonl'
  : MODE === 'courtes' ? 'courtes-echecs.jsonl' : 'traduction-echecs.jsonl');

const lisJsonl = (f) => {
  try {
    return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    }).filter(Boolean);
  } catch { return []; }
};

const source = lisJsonl(path.join(T, FICH.source));
/* UNE CHAINE COURTE SUR QUATRE N'EST PAS DU TEXTE. Un pointeur de la ROM qui vise des
 * donnees rend « vô » ou «   vô » : ca porte une adresse, ca peut s'afficher, mais le
 * faire traduire coute du quota pour rien. Le crible est celui du serveur
 * (`pastaLisible`) : quatre lettres sur cinq doivent etre de l'ASCII, l'italien du jeu
 * n'accentuant qu'en minuscules. 2 285 chaines sur 3 072 passent. */
function courteLisible(t) {
  const txt = String(t || '');
  const lettres = (txt.match(/\p{L}/gu) || []).length;
  if (lettres < 3) return false;
  const ascii = (txt.match(/[A-Za-z]/g) || []).length;
  return ascii / lettres >= 0.8;
}

const aFaire = MODE === 'mots'
  ? source.filter((m) => m.n >= +(process.env.PASTA_MIN || 1))
  : MODE === 'courtes'
    ? source.filter((p) => p.lang !== 'en' && courteLisible(p.it))
    : source.filter((p) => p.lang !== 'en');

/* CE QUI EST DEJA FAIT N'EST JAMAIS REDEMANDE. C'est la reprise : le fichier de sortie
 * est la memoire du travail, pas un journal qu'on relit a la fin. */
const faits = new Set(lisJsonl(SORTIE).map((x) => x[FICH.cle]));
const reste = aFaire.filter((x) => !faits.has(x[FICH.cle]));

let etat = {
  mode: MODE, modele: MODELE, total: aFaire.length, faits: faits.size,
  restants: reste.length, lots_ok: 0, lots_rates: 0, attente_quota: 0,
  debut: new Date().toISOString(), dernier: null, fini: false,
};
const direEtat = () => {
  etat.faits = faits.size; etat.restants = etat.total - faits.size;
  etat.dernier = new Date().toISOString();
  try { fs.writeFileSync(ETAT, JSON.stringify(etat, null, 2) + '\n'); } catch {}
};

if (MODE === 'etat' || process.argv[2] === 'etat') {
  for (const f of ['traduction-etat.json', 'traduction-mots.json']) {
    try { console.log(f, fs.readFileSync(path.join(T, f), 'utf8')); } catch {}
  }
  process.exit(0);
}
if (!source.length) { console.error('rien a traduire : ' + path.join(T, FICH.source)); process.exit(1); }

/* --- un lot ---------------------------------------------------------------- */
const sommeil = (ms) => new Promise((r) => setTimeout(r, ms));

/** Appeler claude en mode non interactif. Son stdin doit etre FERME (sinon il attend),
 *  et on lui coupe toute envie d'aller lire le disque : `--max-turns 1`. */
function demande(texte) {
  return new Promise((ok, non) => {
    const p = spawn('claude', ['-p', '--model', MODELE, '--max-turns', '1'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ...jeton() },
    });
    let sortie = '', err = '';
    p.stdout.on('data', (d) => { sortie += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', non);
    p.on('close', (code) => (code === 0 ? ok(sortie) : non(new Error((err || sortie).slice(0, 300)))));
    p.stdin.end(texte);
  });
}

/** Le jeton d'abonnement vit dans ~/.pd-env — JAMAIS une cle API : l'usage reel vaut
 *  des milliers de dollars au tarif API (voir CLAUDE.md). */
function jeton() {
  const e = {};
  try {
    for (const l of fs.readFileSync(path.join(os.homedir(), '.pd-env'), 'utf8').split('\n')) {
      const m = l.match(/^\s*(?:export\s+)?([A-Z0-9_]+)=(.*)$/);
      if (m) e[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
  return e;
}

/** Les lignes JSONL de la reponse, le bavardage ecarte. Un modele qui prefixe son JSON
 *  d'une phrase de politesse ne doit pas faire perdre le lot. */
function lignes(txt) {
  const out = [];
  for (const l of txt.split('\n')) {
    const t = l.trim().replace(/^```(json)?|```$/g, '').trim();
    if (!t.startsWith('{')) continue;
    try { out.push(JSON.parse(t)); } catch {}
  }
  return out;
}

/* CE QUI VEUT DIRE « REVIENS PLUS TARD ». Le 24 novembre 2026, la phrase exacte etait
 * « You've hit your session limit · resets 9:40pm (UTC) » — et comme elle ne figurait pas
 * ici, les 306 lots suivants ont echoue d'affilee en trois essais chacun, en deux minutes,
 * la ou il fallait attendre. Une limite n'est pas une erreur : c'est une heure. */
const QUOTA = /session limit|usage limit|hit your limit|rate.?limit|too many requests|overloaded|resets? (at )?\d|529|429/i;

/** Jusqu'a quand dormir. Le message PORTE l'heure du reset (« resets 9:40pm (UTC) ») :
 *  s'en servir evite de reessayer dans le vide pendant des heures, ou de dormir une heure
 *  de trop apres que la fenetre a rouvert. */
function attenteQuota(msg) {
  const m = String(msg).match(/resets?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return 15 * 60 * 1000;
  let h = +m[1] % 12; const min = +(m[2] || 0);
  if (/pm/i.test(m[3] || '')) h += 12;
  const d = new Date(); const cible = new Date(d);
  cible.setUTCHours(h, min, 30, 0);
  if (cible <= d) cible.setUTCDate(cible.getUTCDate() + 1);
  return Math.min(cible - d + 60000, 6 * 3600 * 1000);
}

/** Traiter un lot, l'ecrire, et rendre ce qui manque. Une phrase sans traduction n'est
 *  pas perdue : elle repart dans la file. */
async function traiteLot(lot, essai = 1) {
  const consigne = MODE === 'mots' ? CONSIGNE_MOTS
    : MODE === 'courtes' ? CONSIGNE_COURTES : CONSIGNE_PHRASES;
  const corps = lot.map((x) => (MODE === 'mots'
    ? JSON.stringify({ mot: x.mot })
    : JSON.stringify({ id: x.id, it: x.it }))).join('\n');
  let rep;
  try {
    rep = await demande(consigne + '\n\n' + corps);
  } catch (e) {
    if (QUOTA.test(String(e.message))) {
      /* LA FENETRE D'USAGE EST PLEINE. On ne sort pas : on attend et on reprend. Un
       * travail d'une heure traverse forcement un creux, et tout ce qui precede est deja
       * sur le disque. */
      const ms = attenteQuota(e.message);
      etat.attente_quota++; etat.reprise = new Date(Date.now() + ms).toISOString(); direEtat();
      console.error(`fenetre pleine — reprise dans ${Math.round(ms / 60000)} min (${e.message.trim().slice(0, 80)})`);
      await sommeil(ms);
      etat.reprise = null;
      return traiteLot(lot, essai);
    }
    if (essai < 3) { await sommeil(4000 * essai); return traiteLot(lot, essai + 1); }
    etat.lots_rates++;
    try { fs.appendFileSync(ECHECS, lot.map((x) => JSON.stringify({ [FICH.cle]: x[FICH.cle], err: String(e.message).slice(0, 200) })).join('\n') + '\n'); } catch {}
    return [];
  }

  const attendus = new Map(lot.map((x) => [x[FICH.cle], x]));
  const bons = [];
  for (const r of lignes(rep)) {
    const cle = r[FICH.cle];
    if (!attendus.has(cle) || faits.has(cle)) continue;
    if (MODE !== 'mots' && (typeof r.fr !== 'string' || !r.fr.trim())) continue;
    bons.push(r); faits.add(cle); attendus.delete(cle);
  }
  /* ECRITURE IMMEDIATE, en ajout : c'est ici que le travail devient irreversible. */
  if (bons.length) fs.appendFileSync(SORTIE, bons.map((b) => JSON.stringify(b)).join('\n') + '\n');
  etat.lots_ok++; direEtat();

  const manque = [...attendus.values()];
  if (manque.length && essai < 3) return traiteLot(manque, essai + 1);
  if (manque.length) {
    etat.lots_rates++;
    try { fs.appendFileSync(ECHECS, manque.map((x) => JSON.stringify({ [FICH.cle]: x[FICH.cle], err: 'absent de la reponse' })).join('\n') + '\n'); } catch {}
  }
  return manque;
}

/* --- la boucle ------------------------------------------------------------- */
(async () => {
  const lots = [];
  for (let i = 0; i < reste.length; i += LOT) lots.push(reste.slice(i, i + LOT));
  /* De quoi essayer sans engager l'heure entiere — et de quoi borner la depense quand la
   * fenetre d'usage est deja bien entamee. */
  if (process.env.PASTA_LOTS_MAX) lots.length = Math.min(lots.length, +process.env.PASTA_LOTS_MAX);
  console.log(`${MODE} : ${faits.size} deja faits, ${reste.length} a faire, ${lots.length} lots de ${LOT} (${FRONTS} de front, modele ${MODELE})`);
  direEtat();

  let suivant = 0;
  const t0 = Date.now(), depart = faits.size;
  const front = async () => {
    while (suivant < lots.length) {
      const n = suivant++;
      await traiteLot(lots[n]);
      /* Le traducteur mange la MEME fenetre d'usage que les agents d'Antoine. Une pause
       * entre les lots etale la depense au lieu de la prendre d'un bloc — c'est ce qui
       * permet de piloter un agent pendant que la cartouche se traduit. */
      if (+process.env.PASTA_PAUSE) await sommeil(+process.env.PASTA_PAUSE * 1000);
      /* Le rythme se mesure sur CE QU'ON A FAIT DEPUIS LE DEPART, pas depuis le debut du
       * corpus : relancer apres une coupure repart avec des milliers de lignes deja la. */
      const fait = faits.size, ecoule = (Date.now() - t0) / 1000;
      const parSec = (fait - depart) / Math.max(ecoule, 1);
      const minutes = parSec > 0 ? Math.round((etat.total - fait) / parSec / 60) : '?';
      console.log(`lot ${n + 1}/${lots.length} — ${fait}/${etat.total} (~${minutes} min restantes)`);
    }
  };
  await Promise.all(Array.from({ length: FRONTS }, front));

  etat.fini = etat.restants === 0; direEtat();
  console.log(`fini : ${faits.size}/${etat.total}, ${etat.lots_rates} lots en echec`);

  /* ENCHAINER SANS PERSONNE. Les phrases finissent au milieu de la nuit ; si la passe
   * des mots attend qu'un humain la lance, elle attend jusqu'au matin. `PASTA_PUIS=mots`
   * la demarre a la suite, detachee comme celle-ci. */
  if (process.env.PASTA_PUIS && etat.fini && MODE !== process.env.PASTA_PUIS) {
    const suite = spawn(process.execPath, [__filename, process.env.PASTA_PUIS], {
      detached: true, stdio: 'ignore', env: { ...process.env, PASTA_PUIS: '' },
    });
    suite.unref();
    console.log('passe suivante lancee : ' + process.env.PASTA_PUIS);
  }
})();

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { direEtat(); process.exit(0); });
