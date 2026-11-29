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

/* --- 2. trouver la phrase dans la memoire du jeu ------------------------ */

/* CE QUI JUSTIFIE CES CONTROLES : le heap du coeur contient AUSSI la ROM entiere, donc
 * toutes les tables de pointeurs du jeu. Un balayage naif rend des centaines de milliers
 * de candidats, tous valides, et aucun moyen de choisir. Ce raisonnement se verifie sur un
 * faux heap de 64 octets ; dans un vrai navigateur il faudrait une partie en cours, une
 * boite de dialogue et un oeil — autant dire jamais.
 *
 * LE CONTROLE QUI COMPTE LE PLUS est le deuxieme : une adresse qui tombe AU MILIEU d'une
 * phrase doit etre reconnue. C'est ce qui manquait au premier essai, et c'est ce qui a
 * fait echouer le discours du professeur Birch — le champ du text printer pointe sur le
 * caractere EN COURS, donc presque jamais sur un debut. */
{
  /* Des PAIRES (adresse, longueur), triees par adresse. */
  const paires = new Uint32Array([0x08231925, 40, 0x0828a66b, 30, 0x085e49df, 12]);
  const h = new Uint8Array(64);
  const pose = (o, v) => {
    h[o] = v & 255; h[o + 1] = (v >> 8) & 255; h[o + 2] = (v >> 16) & 255; h[o + 3] = (v >>> 24) & 255;
  };
  pose(8, 0x08231925);          // une table de la ROM : elle ne bougera jamais
  pose(20, 0x08231925 + 12);    // le champ du text printer, au milieu de sa phrase
  pose(40, 0x12345678);         // un nombre qui n'est pas un pointeur
  pose(48, 0x08999999);         // un pointeur plausible, hors de toute phrase connue

  ok('un entier qui n est pas un pointeur GBA est ecarte',
    [0x12345678, 0x08231925, 0x02001000, 0x03001000].map((v) => (EC.estPointeur(v) ? 'oui' : 'non')).join(' '),
    !EC.estPointeur(0x12345678) && EC.estPointeur(0x08231925)
      && EC.estPointeur(0x02001000) && EC.estPointeur(0x03001000));

  /* LE POINTEUR TOMBE DANS LA PHRASE, PAS SUR SON DEBUT. Ne reconnaitre que les debuts
   * eliminait le seul bon candidat a chaque relecture : le balayage ne convergeait jamais
   * (discours du professeur Birch, 26 novembre 2026). */
  ok('une adresse AU MILIEU d une phrase est reconnue',
    [0, 12, 39, 40].map((d) => d + ':' + EC.dansPhrase(paires, 0x08231925 + d)).join(' '),
    EC.dansPhrase(paires, 0x08231925) === 0 && EC.dansPhrase(paires, 0x08231925 + 12) === 0
      && EC.dansPhrase(paires, 0x08231925 + 39) === 0
      && EC.dansPhrase(paires, 0x08231925 + 40) === -1);

  const ens = EC.balayeT(h, paires, 0);
  ok('le balayage ne garde que ce qui tombe dans une phrase',
    [...ens.offs].join(','), ens.n === 2 && ens.offs[0] === 8 && ens.offs[1] === 20);

  /* L'AVANCEE DE QUELQUES OCTETS DANS LA MEME PHRASE, voila la signature d'un text
   * printer — et rien d'autre ne la produit. */
  pose(20, 0x08231925 + 18);                  // le texte continue de s'ecrire
  const suite = EC.avancesT(ens, h, paires, 80);
  ok('seul ce qui AVANCE dans sa phrase est garde',
    suite.n + ' candidat(s) : ' + [...suite.offs].join(','),
    suite.n === 1 && suite.offs[0] === 20);

  ok('un pointeur qui saute dans une AUTRE phrase ne compte pas',
    String(EC.avance(0x08231925 + 10, 0x0828a66b, paires)),
    EC.avance(0x08231925 + 10, 0x0828a66b, paires) === false);
  ok('un pointeur qui RECULE ne compte pas',
    String(EC.avance(0x08231925 + 18, 0x08231925 + 10, paires)),
    EC.avance(0x08231925 + 18, 0x08231925 + 10, paires) === false);
  /* UNE BOITE FINIE N'AVANCE PLUS : c'est le cas ou l'on ne peut rien conclure, et la
   * page le dit — « appuie PENDANT que le texte s'ecrit ». */
  ok('une boite finie d ecrire ne rend aucun candidat',
    EC.avancesT(suite, h, paires, 80).n + ' candidat(s)',
    EC.avancesT(suite, h, paires, 80).n === 0);

  /* ECARTER LA COPIE DE LA ROM — le filtre qui manquait, et le journal l'a prouve avant
   * qu'on l'ecrive : l'emulateur tournait (94 images en 400 ms), la memoire etait la
   * bonne, et pourtant 1 candidat sur 29 800 changeait. Les autres etaient dans les tables
   * de pointeurs de la cartouche, constantes par nature.
   *
   * CE QUI DISTINGUE LA ROM : elle est DENSE et CONTIGUE — 16 Mo d'un bloc portant des
   * milliers de pointeurs — alors que la RAM emulee n'en porte qu'une poignee. */
  {
    const offs = [], vals = [];
    for (let i = 0; i < 1000; i++) { offs.push(3 * EC.TRANCHE + i * 37); vals.push(0x8231925); }
    for (const o of [12345, 70 * EC.TRANCHE + 8]) { offs.push(o); vals.push(0x8231930); }
    const ens = { offs: Uint32Array.from(offs), vals: Uint32Array.from(vals), n: offs.length };
    const denses = EC.tranchesDenses(ens, 200);
    const dehors = EC.horsDenses(ens, denses);
    ok('la tranche surpeuplee est reconnue comme la ROM',
      [...denses].join(',') + ' (1 Mo chacune)',
      denses.size === 1 && denses.has(3));
    ok('…et ce qui vit ailleurs est ce qu on cherche',
      dehors.n + ' candidat(s) : ' + [...dehors.offs].join(','),
      dehors.n === 2 && dehors.offs[0] === 12345);
  }

  /* SUIVRE LES CANDIDATS DANS LE TEMPS. Apres avoir ecarte la ROM il en restait 920 : le
   * choix du premier venu a donne une phrase fausse, et la MEME pendant tous les dialogues
   * (27 novembre 2026). Ce qui distingue le champ du text printer, c'est qu'il saute d'une
   * phrase connue a une AUTRE quand la boite change — et ca ne se voit pas sur une image,
   * ca se compte dans le temps. */
  {
    const h2 = new Uint8Array(64);
    const p2 = (o, v) => {
      h2[o] = v & 255; h2[o + 1] = (v >> 8) & 255; h2[o + 2] = (v >> 16) & 255; h2[o + 3] = (v >>> 24) & 255;
    };
    const paires2 = new Uint32Array([0x8231925, 40, 0x828a66b, 30, 0x85e49df, 12]);
    p2(8, 0x8231925); p2(20, 0x828a66b); p2(28, 0x85e49df);
    const su = EC.suivreInit({
      offs: Uint32Array.from([8, 20, 28]),
      vals: Uint32Array.from([0x8231925, 0x828a66b, 0x85e49df]), n: 3,
    });
    p2(20, 0x85e49df); EC.suivreMaj(su, h2, paires2);           // il saute de phrase
    p2(20, 0x8231925); p2(28, 0x12345678); EC.suivreMaj(su, h2, paires2);
    /* « CA CHANGE » ET « CA CHANGE VERS DU TEXTE » NE SONT PAS LA MEME CHOSE. Un mot qui
     * s'agite sans jamais viser une phrase est du bruit ; le champ du text printer, lui,
     * atterrit dans le corpus. On a passe trois essais a confondre les deux. */
    ok('un mot qui s agite sans viser de texte est compte a part',
      'tot=' + su.tot[2] + ' chg=' + su.chg[2],
      su.tot[2] === 1 && su.chg[2] === 0);
    ok('…et on sait dire qui vise une phrase en ce moment',
      EC.dansCorpus(su, paires2).join(','),
      EC.dansCorpus(su, paires2).join(',') === '0,1');
    ok('celui qui saute de phrase en phrase prend la tete',
      [...su.chg].join(',') + ' → ' + EC.classement(su).join(','),
      su.chg[1] === 2 && EC.classement(su)[0] === 1);
    /* UN MOT QUI PART VERS N'IMPORTE QUOI N'EST PAS UN POINTEUR DE TEXTE : il sort du
     * classement, sinon le bruit finit par le gagner. */
    ok('…et celui qui quitte le corpus est remis a zero',
      'chg=' + su.chg[2], su.chg[2] === 0);
  }

  /* TROUVER LA MEMOIRE VIVE AVANT DE LA FOUILLER. La sonde du 27 novembre 2026 : sur
   * 32 768 echantillons pris dans les 128 Mo du coeur, 22 changeaient en 400 ms, et
   * presque tous dans UNE tranche vers 38 Mo. Les 937 candidats suivis, eux, vivaient
   * vers 0,4 Mo. On fouillait un cimetiere. */
  {
    const h3 = new Uint8Array(3 * EC.TRANCHE);
    const p3 = (o, v) => {
      h3[o] = v & 255; h3[o + 1] = (v >> 8) & 255; h3[o + 2] = (v >> 16) & 255; h3[o + 3] = (v >>> 24) & 255;
    };
    p3(4096 * 3, 0x08231925);              // un mot fige, dans la tranche 0
    p3(2 * EC.TRANCHE + 4096 * 5, 0x1111); // un mot qui va changer, dans la tranche 2
    const ech = EC.echantillonne(h3, 4096);
    p3(2 * EC.TRANCHE + 4096 * 5, 0x2222);
    const vives = EC.tranchesVives(ech, h3, 4096);
    ok('la tranche ou quelque chose bouge est trouvee, avec ses voisines',
      [...vives].sort((a, b) => a - b).join(','),
      vives.has(2) && vives.has(1) && !vives.has(0));

    /* ET LE BALAYAGE N'EXIGE PLUS QUE LA VALEUR VISE DEJA UNE PHRASE CONNUE : au moment ou
     * l'on regarde, le champ peut pointer une chaine que le corpus ignore. Ce qui le
     * trahira, c'est qu'il visera une phrase connue plus tard. */
    p3(2 * EC.TRANCHE + 64, 0x08999999);   // un pointeur de ROM hors corpus
    const ens3 = EC.balayeVives(h3, vives, 0);
    ok('…et il garde tout ce qui ressemble a un pointeur de cartouche',
      ens3.n + ' candidat(s)',
      ens3.n >= 1 && [...ens3.vals].includes(0x08999999));
  }

  /* LIRE LE TEXTE DANS LA MEMOIRE, SANS AUCUN POINTEUR. C'est la quatrieme approche, et
   * la seule qui ne depende d'aucune hypothese sur la carte memoire du coeur : le jeu
   * encode ses chaines avec sa propre table et les termine par 0xFF. */
  {
    const { CM, VAR } = require('../lib/pasta-charmap.js');
    const code = (ch) => {
      for (const k in CM) if (CM[k] === ch) return +k;
      return 0x00;
    };
    const octets = [];
    for (const ch of 'Ciao! Scusa se ti ho') octets.push(ch === ' ' ? 0x00 : code(ch));
    octets.push(0xfe);                                  // le saut de ligne du jeu
    for (const ch of 'fatto attendere') octets.push(ch === ' ' ? 0x00 : code(ch));
    octets.push(0xff);                                  // la fin
    const mem = new Uint8Array(400);
    for (let i = 0; i < 40; i++) mem[i] = 0x7f;         // du bruit qui n'est pas du texte
    mem.set(octets, 40);

    const blocs = EC.blocsTexte(mem, 0, mem.length, 15);
    ok('un bloc de texte du jeu est repere dans la memoire',
      blocs.length + ' bloc(s), le premier a ' + (blocs[0] && blocs[0].off),
      blocs.length === 1 && blocs[0].off === 40);
    ok('…et se decode avec la table du jeu, saut de ligne compris',
      JSON.stringify(EC.decodeTexte(mem, blocs[0].off, blocs[0].len, CM, VAR).slice(0, 30)),
      EC.decodeTexte(mem, blocs[0].off, blocs[0].len, CM, VAR)
        === 'Ciao! Scusa se ti ho\nfatto attendere');
    /* ET DE LA DONNEE GRAPHIQUE N'EST PAS DU TEXTE, meme si elle se decode. Elle rend des
     * suites de capitales accentuees — « Ì É Ò Ë Ì È Ì Ì Î É » — et comme ces blocs-la
     * changent a chaque image, la veille les prenait pour la phrase a l'ecran. Compter les
     * lettres ne suffit pas : il faut regarder LESQUELLES (27 novembre 2026). */
    ok('un bloc de capitales accentuees n est pas du texte credible',
      'charabia ' + EC.texteCredible('Ì É Ò Ë Ì È Ì Ì Î É')
        + ' / italien ' + EC.texteCredible('Il viaggio sul camion dei traslochi'),
      !EC.texteCredible('Ì É Ò Ë Ì È Ì Ì Î É')
        && EC.texteCredible('Il viaggio sul camion dei traslochi')
        && !EC.texteCredible('Ciao!'));

    /* UNE PLAGE D'OCTETS NULS N'EST PAS DU TEXTE, et la memoire en est pleine : `0x00`
     * est l'espace du jeu, donc lisible — sans l'exigence de vraies LETTRES, 128 Mo de
     * zeros passeraient pour des phrases. */
    ok('une plage de zeros ne passe pas pour du texte',
      EC.blocsTexte(new Uint8Array(500), 0, 500, 15).length + ' bloc(s)',
      EC.blocsTexte(new Uint8Array(500), 0, 500, 15).length === 0);
  }

  /* LES DEUX COPIES DE LA REGLE DOIVENT ETRE D'ACCORD. `lib/pasta-texte.js` sert au
   * serveur et a l'extraction ; `ecran.js` en porte une copie, parce qu'un fichier charge
   * par `<script>` ne peut pas faire `require`. C'est ce controle qui les empeche de
   * diverger — et la regle a ete durcie quatre fois en une journee. */
  {
    const { credible } = require('../lib/pasta-texte.js');
    const cas = [
      ['Il viaggio sul camion dei traslochi', true],
      ['MAMMA: {JOUEUR}, sono qui, tesoro!', true],
      ['Ciao! Scusa se ti ho fatto attendere.', true],
      ['TxA      Ô   l   RwAAzQBw DAQ lDw  lÓ zwDAzDAAAAAwDwAÓlÓz', false],
      ['      iiiiiiiiiiiiZhi{?}hiÔ:S{?} U{?} :Ô', false],
      ['Ì É Ò Ë Ì È Ì Ì Î É', false],
      ['Ciao!', false],
    ];
    const dit = cas.map(([t, att]) => (credible(t) === att && EC.texteCredible(t) === att ? '.' : 'X')).join('');
    ok('la regle « est-ce de la langue ? » est la meme des deux cotes',
      dit + ' (' + cas.length + ' cas)',
      !dit.includes('X'));
  }

  /* LIRE UNE PARTIE DANS UN ETAT SAUVEGARDE. On ne peut pas verifier ca sur la partie
   * d'Antoine — il n'a pas encore d'equipe —, alors on FABRIQUE un Pokemon exactement
   * comme le jeu l'ecrit : personnalite, numero de dresseur, quatre sous-structures
   * chiffrees par un XOR, et la somme de controle qui va avec. C'est cette somme qui rend
   * la lecture sure : sans elle, un balayage de 500 ko rendrait n'importe quoi. */
  {
    const SAV = require('../lib/pasta-sav.js');
    const pers = 0x12345678, otId = 0x0000abcd, espece = 282, niveau = 37;
    const mon = Buffer.alloc(100, 0);
    mon.writeUInt32LE(pers, 0);
    mon.writeUInt32LE(otId, 4);
    mon[8] = 0xff;                                    // pas de surnom
    mon[0x54] = niveau;
    const clair = Buffer.alloc(48, 0);
    const ordre = ['GAEM', 'GAME', 'GEAM', 'GEMA', 'GMAE', 'GMEA', 'AGEM', 'AGME',
      'AEGM', 'AEMG', 'AMGE', 'AMEG', 'EGAM', 'EGMA', 'EAGM', 'EAMG', 'EMGA', 'EMAG',
      'MGAE', 'MGEA', 'MAGE', 'MAEG', 'MEGA', 'MEAG'][pers % 24];
    clair.writeUInt16LE(espece, ordre.indexOf('G') * 12);
    let somme = 0;
    for (let i = 0; i < 48; i += 2) somme = (somme + clair.readUInt16LE(i)) & 0xffff;
    mon.writeUInt16LE(somme, 0x1c);
    const cle = (otId ^ pers) >>> 0;
    for (let i = 0; i < 48; i += 4) {
      mon.writeUInt32LE((clair.readUInt32LE(i) ^ cle) >>> 0, 0x20 + i);
    }
    /* Noye dans du bruit, comme dans un vrai etat de 500 ko. */
    const faux = Buffer.alloc(4096);
    for (let i = 0; i < faux.length; i++) faux[i] = (i * 37 + 11) & 0xff;
    mon.copy(faux, 1024);

    const lu = SAV.litPokemon(faux, 1024, null);
    ok('un Pokemon se lit dans un etat, somme de controle a l appui',
      lu ? 'espece ' + lu.espece + ', niveau ' + lu.niveau : 'rien',
      !!lu && lu.espece === espece && lu.niveau === niveau);
    /* ET UN OCTET DE TRAVERS SUFFIT A LE REJETER : c'est tout l'interet de la somme. */
    const casse = Buffer.from(faux);
    casse[1024 + 0x22] ^= 0x01;
    ok('…et un octet modifie le fait rejeter', String(SAV.litPokemon(casse, 1024, null)),
      SAV.litPokemon(casse, 1024, null) === null);

    /* LE TEMPS DE JEU : on le trouve par le numero de dresseur, qui est la seule ancre
     * sure — le bloc commence dix octets avant lui. */
    const bloc = Buffer.alloc(512, 0);
    bloc[0] = 0xbb; bloc[1] = 0xd6; bloc[2] = 0xe8; bloc[3] = 0xff;   // « ANt » puis fin
    bloc.writeUInt32LE(otId, 0x0a);
    bloc.writeUInt16LE(42, 0x0e); bloc[0x10] = 17; bloc[0x11] = 5;
    const t = SAV.tempsDeJeu(bloc, otId);
    ok('le temps de jeu se lit par l ancre du numero de dresseur',
      t ? t.h + ' h ' + t.m + ' (' + t.dresseur + ')' : 'rien',
      !!t && t.h === 42 && t.m === 17);
  }

  /* LES MOTS CLIQUABLES. Les variables du jeu s'affichent en clair — c'est la
   * specification — mais ne s'apprennent pas : « {JOUEUR} » n'est pas un mot italien. */
  const bouts = EC.decoupe('Ciao, {JOUEUR}! Come stai?');
  ok('les variables du jeu ne sont pas des mots a apprendre',
    bouts.filter((x) => x.mot).map((x) => x.cle).join(' '),
    bouts.filter((x) => x.mot).map((x) => x.cle).join(' ') === 'ciao come stai');
  /* ET LA PONCTUATION RESTE A L'ECRAN tout en sortant du mot cherche : « POKéMON, » se
   * tape comme « pokémon », sinon le dictionnaire ne le trouve pas. */
  const virgule = EC.decoupe('POKéMON, ciao').find((x) => x.mot);
  ok('un mot garde sa ponctuation a l ecran, pas dans la recherche',
    JSON.stringify([virgule.t, virgule.cle]),
    virgule.t === 'POKéMON' && virgule.cle === 'pokémon');
}

/* --- 3. les routes, sur une instance d'essai ---------------------------- */

(async () => {
  const maison = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-pasta-'));
  const pasta = path.join(maison, 'faux-pasta');
  fs.mkdirSync(path.join(pasta, 'rom'), { recursive: true });
  fs.mkdirSync(path.join(pasta, 'textes'), { recursive: true });
  // Une « ROM » de 64 octets : le banc verifie des en-tetes, pas un emulateur.
  fs.writeFileSync(path.join(pasta, 'rom', 'Faux - Smeraldo (Italy).gba'), Buffer.alloc(64, 7));
  /* LE FAUX CORPUS EST FAIT POUR LE TIRAGE AU HASARD : une seule phrase est a la fois
   * traduite ET lisible, les trois autres sont ce que la vraie ROM contient vraiment —
   * du charabia de tuiles decode comme du texte, une phrase sans traduction, et un reste
   * de la version americaine. Cinq tirages doivent donc rendre cinq fois la meme. */
  fs.writeFileSync(path.join(pasta, 'textes', 'dialogues.jsonl'),
    /* LES ADRESSES SONT ESPACEES, comme dans la vraie ROM : une phrase occupe ses
     * octets, et la suivante commence apres. Les coller (925, 926, 927) faisait que la
     * phrase 1 « contenait » le debut des deux autres, et une adresse au milieu de la
     * premiere se resolvait sur la troisieme — un faux probleme, mais qui ressemblait
     * exactement au vrai. */
    '{"id":1,"adr":"0x8231925","lang":"it","it":"Ciao! Questi POKéMON sono il massimo."}\n'
    + '{"id":2,"adr":"0x8232000","lang":"it","it":"♂ÉêÒêÑêûêÉ:u"}\n'
    + '{"id":3,"adr":"0x8233000","lang":"it","it":"Buongiorno, come stai oggi?"}\n'
    + '{"id":4,"adr":"0x8234000","lang":"en","it":"Hello there, trainer!"}\n');
  fs.writeFileSync(path.join(pasta, 'textes', 'traductions.jsonl'),
    '{"id":1,"fr":"Salut ! Ces POKéMON sont parfaits."}\n'
    + '{"id":2,"fr":"(charabia)"}\n{"id":4,"fr":"Bonjour, dresseur !"}\n');
  /* LES CHAINES COURTES SONT DANS LE MEME INDEX, et celle-ci est traduite ET lisible :
   * c'est exactement le piege. Elle doit se resoudre par son adresse (une boite de menu
   * s'affiche en jouant) et ne JAMAIS sortir au tirage au hasard — « MAISON de LINO »
   * n'a ni verbe ni contexte, elle n'apprend rien. */
  fs.writeFileSync(path.join(pasta, 'textes', 'courtes.jsonl'),
    '{"id":201,"adr":"0x85e49df","lang":"it","it":"NUOVO GIOCO"}\n'
    + '{"id":302,"adr":"0x8000001","lang":"it","it":"  vô"}\n');
  fs.writeFileSync(path.join(pasta, 'textes', 'courtes-fr.jsonl'), '{"id":201,"fr":"NOUVELLE PARTIE"}\n');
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

  /* LA MOITIE GAUCHE EST VIDE AU REPOS (demande d'Antoine, 26 novembre 2026) : « soit
   * rien si je n'ai pas appuye sur traduire, soit la phrase traduite ». Le tirage au
   * hasard qui servait de bouche-trou est parti — il affichait une phrase qui n'etait pas
   * celle du jeu, ce qui se lit comme une traduction fausse. */
  const pageHtml = fs.readFileSync(path.join(RACINE, 'public', 'jeu', 'pasta', 'index.html'), 'utf8');
  /* ELLE NE VERROUILLE PAS LE PREMIER CANDIDAT : elle demande au serveur ce qu'il y a a
   * l'adresse, et retient le premier qui rend une phrase. Et deux lectures a vide de
   * suite lachent l'offset — sinon la cartouche repond « hors du corpus » indefiniment
   * sans jamais rien reessayer. */
  /* LA PAGE REFUSE UN FORMAT QU'ELLE NE COMPREND PAS. Le serveur se recharge a chaud mais
   * jamais pendant qu'un agent travaille ; la page, elle, est servie du disque et donc a
   * jour tout de suite. Une page neuve lisant des paires face a un serveur qui envoie
   * encore des adresses seules prend une adresse pour une longueur : fenetre de 137
   * millions d'octets, 260 391 candidats, et aucun qui resout (vecu le 26 novembre 2026).
   * Rien dans les symptomes ne disait « versions decalees » — d'ou ce garde-fou. */
  ok('la cartouche refuse des adresses sans longueur plausible',
    /serveur pas à jour/.test(pageHtml) ? 'elle le dit' : 'elle le gobe',
    /a\[i\] > 4096/.test(pageHtml) && /serveur pas à jour/.test(pageHtml));

  /* LA CARTOUCHE LIT LE TEXTE, PLUS SON ADRESSE (27 novembre 2026). Quatre approches par
   * pointeur ont echoue, et le journal les a toutes enterrees : 259 681 pointeurs de ROM
   * (596 visant du texte, aucun n'ayant jamais bouge) et 237 094 de RAM (65 agites, tous
   * des adresses de pile). Elle decode donc les octets du jeu dans la memoire vive et fait
   * reconnaitre la phrase par le serveur. */
  ok('la cartouche lit le TEXTE dans la memoire, pas un pointeur',
    /blocsTexte/.test(pageHtml) ? 'oui' : 'non',
    /E\.blocsTexte\(/.test(pageHtml) && /E\.decodeTexte\(/.test(pageHtml)
      && /\/api\/pasta\/reconnait/.test(pageHtml));
  /* ET ELLE NE RELIT PAS LA ROM : elle contient TOUT le texte du jeu, donc y chercher du
   * texte vivant rendrait les 9 567 phrases a la fois. */
  ok('…en sautant la copie de la ROM, qui contient tout le corpus',
    /zoneRom/.test(pageHtml) ? 'oui' : 'non',
    /function zoneRom/.test(pageHtml) && /if \(rom\.has\(t\)\) continue;/.test(pageHtml));
  /* ET ELLE RETIENT OU ELLE A LU : le tampon d'une boite ne change pas d'adresse d'un
   * dialogue a l'autre, donc la pression suivante est instantanee. */
  ok('…et elle retient le bloc, pour que la fois d apres soit immediate',
    /BLOC !== null/.test(pageHtml) ? 'oui' : 'non',
    /BLOC !== null/.test(pageHtml) && /relecture du bloc/.test(pageHtml));

  ok('la cartouche refuse des adresses sans longueur plausible',
    /serveur pas à jour/.test(pageHtml) ? 'elle le dit' : 'elle le gobe',
    /a\[i\] > 4096/.test(pageHtml) && /serveur pas à jour/.test(pageHtml));

  /* LA MOITIE GAUCHE EST VIDE AU REPOS (demande d'Antoine, 26 novembre 2026) : « soit
   * rien si je n'ai pas appuye sur traduire, soit la phrase traduite ». Le tirage au
   * hasard qui servait de bouche-trou est parti — il affichait une phrase qui n'etait pas
   * celle du jeu, ce qui se lit comme une traduction fausse. */
  ok('plus aucun tirage au hasard dans la cartouche',
    /suivante\(\)/.test(pageHtml) ? 'il en reste' : 'parti',
    !/suivante\(\)/.test(pageHtml) && /bTrad/.test(pageHtml));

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

  /* --- 4. la phrase, par adresse, par id, au hasard --------------------- */

  const tirages = [];
  for (let i = 0; i < 5; i++) {
    const r = await demande('/api/pasta/phrase');
    try { tirages.push(JSON.parse(r.corps).id); } catch { tirages.push('?'); }
  }
  /* UNE PHRASE TIREE AU HASARD NE DOIT JAMAIS ETRE DU CHARABIA : un pointeur sur six de
   * la ROM vise des donnees qui ne sont pas du texte, et la phrase decodee ressemble a
   * « ♂ÉêÒêÑêûêÉ:u ». Elle a une adresse, elle peut s'afficher en jouant — mais elle n'a
   * rien a apprendre. Ni une phrase sans traduction (le bouton FRANÇAIS devoilerait du
   * vide), ni un reste de la version americaine. */
  ok('le tirage ne rend que du lisible et du traduit', tirages.join(','),
    tirages.length === 5 && tirages.every((x) => x === 1));

  const parId = await demande('/api/pasta/phrase?id=3');
  let p3 = {};
  try { p3 = JSON.parse(parId.corps); } catch {}
  ok('une phrase se demande par son id', (p3.it || '').slice(0, 20),
    p3.id === 3 && /Buongiorno/.test(p3.it || '') && p3.fr === null);

  /* C'EST L'ADRESSE QUI COMPTE : c'est ce nombre que la memoire du coeur rendra en
   * jouant (le pointeur du text printer), donc c'est par la que l'etape 4 viendra. */
  const parAdr = await demande('/api/pasta/phrase?adr=0X8231925');
  let pa = {};
  try { pa = JSON.parse(parAdr.corps); } catch {}
  ok('…et par son adresse GBA, la casse ne comptant pas', pa.id + ' ' + (pa.fr || '').slice(0, 12),
    pa.id === 1 && /Salut/.test(pa.fr || ''));

  /* « NUOVO GIOCO » — l'ecran d'accueil du jeu. C'est CETTE chaine qui a fait changer la
   * specification le 26 novembre 2026 : les courtes etaient hors champ (« ce n'est pas de
   * l'italien a apprendre »), et ne pas pouvoir lire le premier ecran du jeu se voit tout
   * de suite. */
  const menu = await demande('/api/pasta/phrase?adr=0x85e49df');
  let pm = {};
  try { pm = JSON.parse(menu.corps); } catch {}
  ok('une entree de menu se resout aussi, et se dit courte',
    (pm.it || '') + ' → ' + (pm.fr || '') + (pm.court ? ' (courte)' : ''),
    pm.id === 201 && pm.fr === 'NOUVELLE PARTIE' && pm.court === true);

  ok('…mais une courte ne sort jamais au hasard', tirages.join(','),
    tirages.every((x) => x !== 201));

  const perdue = await demande('/api/pasta/phrase?adr=0x8999999');
  ok('une adresse inconnue le dit', perdue.code, perdue.code === 404);

  const etat = await demande('/api/pasta/etat');
  let e = {};
  try { e = JSON.parse(etat.corps); } catch {}
  ok('l etat compte les lignes des deux corpus',
    `${e.phrasesFr}/${e.phrases} phrases, ${e.motsFr}/${e.mots} mots`,
    e.rom === true && e.phrases === 4 && e.phrasesFr === 3 && e.mots === 3 && e.motsFr === 1);

  /* LES ADRESSES EN BINAIRE : c'est la moitie serveur du balayage. Quatre octets par
   * adresse, triees — la page les cherche par dichotomie, des centaines de milliers de
   * fois par balayage. En JSON, c'etait 120 ko et un `JSON.parse` a chaque ouverture. */
  const bin = await demande('/api/pasta/adresses.bin');
  const u32 = new Uint32Array(bin.octets.buffer, bin.octets.byteOffset, bin.octets.length / 4);
  let triees = true;
  for (let i = 2; i < u32.length; i += 2) if (u32[i] < u32[i - 2]) { triees = false; break; }
  const longueurs = [];
  for (let i = 1; i < u32.length; i += 2) longueurs.push(u32[i]);
  ok('les adresses arrivent par PAIRES (adresse, longueur), triees',
    (u32.length / 2) + ' phrases, ' + bin.octets.length + ' octets',
    /* CINQ ET NON SIX : le faux corpus a quatre dialogues et deux courtes, mais l'un des
     * dialogues est un reste de la version americaine (`lang:"en"`) — il ne doit pas
     * entrer dans l'index, donc son adresse ne doit pas en sortir. */
    /* TROIS ET NON CINQ : sur les cinq entrees italiennes du faux corpus, le charabia
     * (« ♂ÉêÒê… ») et la courte « vô » n'ont rien d'affichable et sortent de l'index. */
    bin.code === 200 && u32.length === 6 && triees
      && u32[0] === 0x8231925 && longueurs.every((l) => l >= 2));

  /* UNE ADRESSE AU MILIEU D'UNE PHRASE SE RESOUT, cote serveur aussi : c'est la demande
   * normale pendant que la boite s'ecrit. La refuser, c'etait refuser presque toujours. */
  /* LE CHARABIA NE DOIT PAS ENTRER DANS L'INDEX D'ADRESSES. Une entree « ♂ÉêÒê… » fait
   * quelques octets d'etendue, et il y en a des centaines eparpillees dans les zones de
   * donnees de la ROM : n'importe quel pointeur de graphismes ou de musique qui avance de
   * deux octets a l'interieur ressemble alors a un text printer. C'est ce qui a fait
   * verrouiller le balayage sur une adresse perdue dans un trou de 216 ko (26 novembre
   * 2026). Son id reste consultable, son adresse non. */
  const charabia = await demande('/api/pasta/phrase?adr=0x8232000');
  const charabiaId = await demande('/api/pasta/phrase?id=2');
  ok('le charabia sort de l index d ADRESSES, pas de celui des ids',
    'par adresse ' + charabia.code + ', par id ' + charabiaId.code,
    charabia.code === 404 && charabiaId.code === 200);

  const dedans = await demande('/api/pasta/phrase?adr=0x823192b');   // 0x8231925 + 6
  let pd2 = {};
  try { pd2 = JSON.parse(dedans.corps); } catch {}
  ok('le serveur remonte au debut de la phrase qui contient l adresse',
    pd2.id + ' · ' + (pd2.it || '').slice(0, 18) + ' · dans+' + pd2.dans,
    dedans.code === 200 && pd2.id === 1 && pd2.dans === 6);

  const mot = await demande('/api/pasta/mot?mot=' + encodeURIComponent('Ciao,'));
  let mo = {};
  try { mo = JSON.parse(mot.corps); } catch {}
  /* UN MOT TAPE DANS UNE PHRASE ARRIVE AVEC SA PONCTUATION COLLEE. Chercher « ciao, »
   * dans le dictionnaire ne rend rien, et on conclurait « le mot n'est pas traduit ». */
  ok('un mot se trouve malgre sa ponctuation', mo.mot + ' → ' + mo.fr,
    mot.code === 200 && mo.mot === 'ciao' && mo.fr === 'salut');

  const inconnu = await demande('/api/pasta/mot?mot=zzzz');
  ok('un mot pas encore traduit le DIT (la passe tourne des heures)', inconnu.code,
    inconnu.code === 404 && /pas encore traduit/.test(inconnu.corps));

  /* LA BIBLIOTHEQUE GARDE LA PHRASE OU LE MOT A ETE RENCONTRE : « tu l'as vu chez
   * l'infirmiere du centre POKéMON » vaut dix definitions. */
  const pose2 = await demande('/api/pasta/biblio', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ mot: 'Ciao!', phrase: 'Ciao! Questi POKéMON…', phraseFr: 'Salut !' }),
  });
  const biblio = await demande('/api/pasta/biblio');
  let bi = {};
  try { bi = JSON.parse(biblio.corps); } catch {}
  ok('un mot appris garde sa fiche ET sa phrase',
    (bi.mots && bi.mots[0] ? bi.mots[0].mot + ' « ' + bi.mots[0].phrase + ' »' : 'rien'),
    pose2.code === 200 && bi.mots && bi.mots.length === 1
      && bi.mots[0].mot === 'ciao' && bi.mots[0].fr === 'salut'
      && /POKéMON/.test(bi.mots[0].phrase || ''));

  /* LE JOURNAL DE MISE AU POINT. Le balayage tourne dans le navigateur d'Antoine : sans
   * ce carnet, chaque essai se diagnostique sur une phrase recopiee a la main depuis
   * l'ecran — et trois symptomes differents cachaient trois causes differentes, aucune
   * nommee. */
  const jecrit = await demande('/api/pasta/journal', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ quoi: 'balayage', candidats: 7 }),
  });
  const jlu = await demande('/api/pasta/journal?n=5');
  let jo = {};
  try { jo = JSON.parse(jlu.corps); } catch {}
  ok('la cartouche peut ecrire son journal, et on le relit ici',
    (jo.lignes && jo.lignes[0] ? jo.lignes[0].quoi + ' ' + jo.lignes[0].candidats : 'rien'),
    jecrit.code === 200 && jo.lignes && jo.lignes.length === 1
      && jo.lignes[0].quoi === 'balayage' && jo.lignes[0].candidats === 7
      && typeof jo.lignes[0].t === 'string');

  /* IL NE DOIT JAMAIS FAIRE ECHOUER CE QU'IL MESURE : pas d'attente, et tout dans un
   * `try` — un journal qui casse le balayage qu'il observe est pire que pas de journal. */
  const pageJ = fs.readFileSync(path.join(RACINE, 'public', 'jeu', 'pasta', 'index.html'), 'utf8');
  ok('…et il n est jamais attendu par la page',
    /function note\(/.test(pageJ) ? 'sans await' : 'absent',
    /function note\(quoi, det\) \{\n  try \{/.test(pageJ)
      && !/await fetch\('\/api\/pasta\/journal'/.test(pageJ));

  /* LA TABLE DE CARACTERES EST SERVIE A LA PAGE : sans elle, la cartouche ne peut pas
   * decoder ce qu'elle lit en memoire. Elle est partagee avec l'extraction
   * (`lib/pasta-charmap.js`) — deux copies auraient diverge. */
  const cmr = await demande('/api/pasta/charmap.json');
  let cmo = {};
  try { cmo = JSON.parse(cmr.corps); } catch {}
  ok('la table de caracteres du jeu est servie',
    Object.keys(cmo.cm || {}).length + ' caractères, ' + Object.keys(cmo.vars || {}).length + ' variables',
    cmr.code === 200 && cmo.cm && cmo.cm['187'] === 'A' && cmo.vars && cmo.vars['1'] === '{JOUEUR}');

  /* ET LE SERVEUR RECONNAIT UNE PHRASE LUE EN MEMOIRE. On compare LETTRE A LETTRE : les
   * sauts de ligne d'une boite ne sont pas ceux du corpus, et une phrase a substitution
   * porte le nom du joueur la ou le corpus porte « {JOUEUR} ». C'est ce qu'aucune
   * approche par adresse n'aurait su faire. */
  const rec = await demande('/api/pasta/reconnait', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ textes: ['du bruit', 'Ciao! Questi\nPOKéMON sono il massimo.'] }),
  });
  let ro = {};
  try { ro = JSON.parse(rec.corps); } catch {}
  ok('le serveur reconnait une phrase lue en memoire, mise en page comprise',
    ro.trouve ? ro.trouve.id + ' · ' + (ro.trouve.fr || '').slice(0, 20) : 'rien',
    rec.code === 200 && ro.trouve && ro.trouve.id === 1 && /Salut/.test(ro.trouve.fr || ''));

  /* LES PHRASES COURTES COMPTENT AUSSI. « Tutti a bordo! », « sale di molto! » sont de
   * vrais dialogues : avec le crible de LECTURE applique aussi a l'index, elles n'etaient
   * jamais reconnues — trop courtes, ou deux mots au lieu de trois. L'index est donc plus
   * large que la lecture (`indexable`), et la mesure sur 600 phrases du jeu est passee de
   * 515 a 555 reconnues, sans un seul faux positif sur le charabia (27 novembre 2026). */
  const recCourt = await demande('/api/pasta/reconnait', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ textes: ['Buongiorno, come stai'] }),
  });
  let rc2 = {};
  try { rc2 = JSON.parse(recCourt.corps); } catch {}
  ok('une phrase courte est reconnue elle aussi',
    rc2.trouve ? rc2.trouve.id + ' · ' + rc2.trouve.it.slice(0, 28) : 'rien',
    recCourt.code === 200 && rc2.trouve && rc2.trouve.id === 3);

  /* ET IL EN RECONNAIT UNE PARMI DES MILLIERS DE BLOCS DE CHARABIA. C'est le cas reel :
   * la memoire vive rend 6 000 blocs, dont les plus LONGS sont des donnees graphiques
   * decodees en motifs repetitifs. Ne garder que les plus longs noyait le vrai dialogue —
   * d'ou l'index par les douze premieres lettres, qui rend six mille blocs gratuits. */
  const foule = [];
  for (let i = 0; i < 3000; i++) foule.push('ŒŒŒ¿¿¿ŒŒŒ¿¿¿ŒŒŒ¿¿¿ŒŒŒ¿¿¿ŒŒŒ¿¿¿ ' + i);
  foule.push('Ciao! Questi\nPOKéMON sono il massimo.');
  const recFoule = await demande('/api/pasta/reconnait', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ textes: foule }),
  });
  let rf = {};
  try { rf = JSON.parse(recFoule.corps); } catch {}
  ok('…et il la trouve noyee dans trois mille blocs de charabia',
    rf.trouve ? rf.trouve.id + ' sur ' + rf.essayes + ' blocs' : 'rien',
    recFoule.code === 200 && rf.trouve && rf.trouve.id === 1 && rf.essayes === 3001);

  /* DU CHARABIA NE DOIT PAS RECONNAITRE DU CHARABIA. Le corpus en contient — les memes
   * zones graphiques de la ROM qui remplissent la memoire vive —, et ils se sont reconnus
   * entre eux : la cartouche affichait « Œ  ¿Œ  ¿… » pendant que le professeur disait
   * « Ma per tutti sono BIRCH » (27 novembre 2026). */
  /* UN FRAGMENT DU MILIEU D'UN DISCOURS DOIT ETRE RECONNU. Une entree du corpus n'est pas
   * une boite : celle du professeur Birch porte tout son discours, que le jeu affiche en
   * quatre boites. Ce qu'on lit a l'ecran est donc un fragment du milieu — un index par
   * DEBUT de phrase ne pouvait pas le voir (27 novembre 2026). */
  const recMilieu = await demande('/api/pasta/reconnait', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ textes: ['POKéMON sono il massimo.'] }),
  });
  let rm = {};
  try { rm = JSON.parse(recMilieu.corps); } catch {}
  ok('un fragment du MILIEU d une phrase est reconnu',
    rm.trouve ? rm.trouve.id + ' (' + rm.trouve.lettres + ' lettres)' : 'rien',
    recMilieu.code === 200 && rm.trouve && rm.trouve.id === 1);

  /* UN FRAGMENT TRES COURT, ET QUI COMMENCE AU MILIEU D'UN MOT. C'est ce que le jeu
   * laisse parfois en memoire : « ci, non è bello qua? » pour « Cosa ne dici, non è bello
   * qua? » (27 novembre 2026). Quatorze lettres : au pas de quatre, l'index n'en contient
   * pas forcement une fenetre, d'ou le filet qui repasse le corpus quand la page ne
   * demande que pour une poignee de textes. */
  const recBout = await demande('/api/pasta/reconnait', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ textes: ['OKéMON sono il massi'] }),
  });
  let rbo = {};
  try { rbo = JSON.parse(recBout.corps); } catch {}
  ok('un fragment court, commence au milieu d un mot, est reconnu',
    rbo.trouve ? rbo.trouve.id + ' (' + rbo.trouve.lettres + ' lettres)' : 'rien',
    recBout.code === 200 && rbo.trouve && rbo.trouve.id === 1);

  const recCharabia = await demande('/api/pasta/reconnait', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ textes: ['♂ÉêÒêÑêûêÉ:u♂ÉêÒêÑêûêÉ:u'] }),
  });
  let rc = {};
  try { rc = JSON.parse(recCharabia.corps); } catch {}
  ok('du charabia ne reconnait pas le charabia du corpus', String(rc.trouve), rc.trouve === null);

  const rec2 = await demande('/api/pasta/reconnait', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    corps: JSON.stringify({ textes: ['zzz rien a voir avec le corpus'] }),
  });
  let ro2 = {};
  try { ro2 = JSON.parse(rec2.corps); } catch {}
  ok('…et il ne reconnait pas n importe quoi', String(ro2.trouve), ro2.trouve === null);

  /* PRENDRE LA BONNE LIGNE AU BON MOMENT. Six essais ont bute sur le meme mur : la memoire
   * porte des tampons FIGES, indiscernables d'un tampon vivant **sur un instant**. Ce qui
   * les separe est la duree — donc la cartouche surveille ses blocs DES L'OUVERTURE et
   * retient le dernier qui a change. */
  ok('la veille commence avec la console, pas a la premiere pression',
    /function veille\(/.test(pageHtml) ? 'oui' : 'non',
    /veille\(await prendCharmap\(\)\)/.test(pageHtml) && /DERNIER = \{/.test(pageHtml)
      && /setInterval/.test(pageHtml));
  /* ET ELLE LES SURVEILLE TOUS. Les blocs sortent du balayage dans l'ordre des adresses :
   * n'en garder que les premiers, c'est ne garder que le bas du tas — les tampons morts.
   * Le tampon vivant du jeu est a onze mega-octets, il n'etait jamais regarde, et la
   * veille ne voyait donc JAMAIS rien changer (27 novembre 2026). */
  /* ET ELLE NE RETIENT QUE DU TEXTE CREDIBLE : un bloc graphique change a chaque image,
   * donc il gagne toujours la course du « dernier qui a change ». */
  ok('…et elle ne retient qu un bloc qui ressemble a de l italien',
    /E\.texteCredible\(t\)/.test(pageHtml) ? 'oui' : 'non',
    /E\.texteCredible\(t\)/.test(pageHtml) && /E\.texteCredible\(txt\)/.test(pageHtml));

  ok('…et elle les surveille TOUS, pas les premiers venus',
    (pageHtml.match(/bouts\.slice\(0, (\d+)\)/) || [])[1] || 'aucun',
    /bouts\.slice\(0, 8000\)/.test(pageHtml) && !/bouts\.slice\(0, 400\)/.test(pageHtml));
  /* ELLE NE CHOISIT PLUS UNE BOITE : elle les montre TOUTES, numerotees, dans l'ordre
   * (decision d'Antoine, 27 novembre 2026). Savoir laquelle est a l'ecran n'est inscrit
   * nulle part en memoire — le tampon porte tout le discours, ecrit une seule fois. Au
   * pire on a de l'avance sur l'ecran ; jamais un contresens. */
  ok('elle montre TOUTES les parties, numerotees, dans l ordre',
    /function parties\(/.test(pageHtml) ? 'oui' : 'non',
    /function parties\(/.test(pageHtml) && !/boiteDe/.test(pageHtml)
      && /leRepli\(part, i, pts\.length/.test(pageHtml)
      && /num\.textContent = \(i \+ 1\) \+ '\/' \+ n;/.test(pageHtml));

  /* LA BOITE DU JEU (direction retenue le 29 novembre 2026) : une SEULE partie est
   * ouverte, dans le cadre de la cartouche ; les autres se replient sur une ligne, et un
   * appui sur l'une d'elles l'ouvre — le compte des appuis derive des qu'on marche ou
   * qu'on ouvre le sac, la main doit pouvoir le rattraper. */
  ok('une seule boite ouverte, et un appui ouvre les autres',
    /function laBoite\(/.test(pageHtml) ? 'oui' : 'non',
    /function laBoite\(/.test(pageHtml) && /function leRepli\(/.test(pageHtml)
      && /d\.onclick = \(\) => \{ BOITE = i \+ 1; poseEnCours\(\); \};/.test(pageHtml)
      && /\.boite\{border:2px solid var\(--cadre\)/.test(pageHtml));

  /* ET L'ITALIEN S'AFFICHE TOUT SEUL : le francais, lui, attend un clic. */
  ok('l italien s affiche tout seul, le francais attend un clic',
    /RECO = true/.test(pageHtml) ? 'oui' : 'non',
    /RECO = true/.test(pageHtml) && /bloc\.classList\.toggle\('vu'\)/.test(pageHtml)
      && /body\.sens-it \.slip\{display:none\}/.test(pageHtml));

  const page = await demande('/jeu/pasta/');
  ok('la cartouche est servie a son adresse',
    page.code + (page.corps.includes('ecran.js') ? ' (charge ecran.js)' : ''),
    page.code === 200 && page.corps.includes('EJS_core') && page.corps.includes('/jeu/pasta/ecran.js'));

  /* LES REGLAGES DE LA CONSOLE, et le piege qui ne se voit pas : `setFastForwardRatio`
   * fixe le rapport mais n'accelere RIEN tant que `toggleFastForward(1)` n'a pas ete
   * appele. Poser le rapport seul laisse le jeu a sa vitesse, et on cherche ailleurs. */
  const pageTxt = fs.readFileSync(path.join(RACINE, 'public', 'jeu', 'pasta', 'index.html'), 'utf8');
  /* LA MUSIQUE NE PEUT PAS RESTER A SA VITESSE : elle sort de la puce sonore EMULEE, donc
   * elle va quatre fois plus vite quand la console va quatre fois plus vite. Il n'y a pas
   * de reglage a trouver. Ce qu'on fait a la place : couper le son en accelere, et le
   * rendre a ×1 (demande d'Antoine, 27 novembre 2026). */
  ok('le son est coupe en accelere, et rendu a ×1',
    /setVolume\(v > 1 \? 0 : 1\)/.test(pageHtml) ? 'oui' : 'non',
    /setVolume\(v > 1 \? 0 : 1\)/.test(pageHtml));

  /* ET LA BOITE AFFICHEE EST LA PLUS RECEMMENT REECRITE, pas la plus longue : l'etat
   * porte deux ou trois tampons — la boite courante et celle d'avant ou d'apres —, d'ou
   * une phrase decalee d'un cran quand on prenait la plus longue. */
  /* ET ON REPERE UN BLOC PAR SON TEXTE, PAS PAR SA POSITION : dans l'etat du coeur les
   * offsets BOUGENT d'une capture a l'autre, donc une veille qui compare par position ne
   * voit jamais rien changer — c'est ce qui donnait « frais: 0 » pour tout le monde sur
   * l'appareil d'Antoine, et donc la boite d'avant. */
  ok('la boite retenue est la plus recemment APPARUE, reperee par son texte',
    /QUAND\.get\(b\.txt\)/.test(pageHtml) ? 'oui' : 'non',
    /QUAND\.set\(b\.txt, Date\.now\(\)\)/.test(pageHtml)
      && /\(QUAND\.get\(b\.txt\) \|\| 0\) - \(QUAND\.get\(a\.txt\) \|\| 0\)/.test(pageHtml)
      && /ETATVU = new Set/.test(pageHtml));

  /* OU EN EST-ON DANS LE DISCOURS ? Le tampon de la memoire porte TOUT le discours, ecrit
   * une seule fois quand il commence — le journal l'a montre, le meme bloc retenu seize
   * secondes de suite, d'ou « 2/6 tout le long ». Le texte ne dit pas ou l'on en est ; les
   * APPUIS si : une boite avance d'un cran par pression sur A, et ces touches passent par
   * la page avant d'aller au coeur. */
  /* LA VOIX SUIT LE SURLIGNAGE : des que la ligne en cours change, elle est lue. C'est
   * tout l'interet du dispositif — l'oreille apprend la ou l'oeil reconnait. Et on garde
   * ce qu'on vient de lire : le compte des appuis bouge aussi quand on marche, il ne faut
   * pas relire la meme ligne a chaque pas. */
  ok('la voix lit la ligne surlignee des qu elle change',
    /LUE/.test(pageHtml) ? 'oui' : 'non',
    /texte !== LUE/.test(pageHtml) && /LUE = texte; parle\(texte\)/.test(pageHtml)
      && /if \(neuf\) LUE = '';/.test(pageHtml));

  /* ET LES BOUTONS A ET B DE LA MANETTE COMPTENT COMME `z` : ce sont eux qui passent au
   * dialogue suivant, manette en main. Le compte doit suivre le geste qui fait avancer le
   * texte, d'ou qu'il vienne — sinon la ligne surlignee et celle de l'ecran se separent
   * des qu'on lache le clavier. */
  ok('…et A ou B a la manette font avancer comme z',
    /bouton === 8 \|\| bouton === 0/.test(pageHtml) ? 'oui' : 'non',
    /if \(on && \(bouton === 8 \|\| bouton === 0\)\) \{ BOITE\+\+; poseEnCours\(\); \}/.test(pageHtml));

  /* Depuis la boite du jeu (29 novembre 2026), le rang decide quelle partie est OUVERTE
   * et non plus laquelle est surlignee. L'invariant tient quand meme : les autres restent
   * a l'ecran, repliees sur une ligne, et un appui en ouvre une autre — un compte faux
   * coute un geste, jamais un contresens. */
  ok('le rang de la boite se deduit des appuis, et n ouvre qu une boite',
    /poseEnCours/.test(pageHtml) ? 'oui' : 'non',
    /const TOUCHES_A = \['z', 'Z'\]/.test(pageHtml)
      && /BOITE\+\+;\s*\n?\s*poseEnCours\(\)/.test(pageHtml)
      && /function poseEnCours/.test(pageHtml)
      && /i === k \? laBoite\(part, i, pts\.length\)/.test(pageHtml)
      /* ET RIEN D'AUTRE NE FAIT AVANCER : ni les cinq autres touches d'avant, ni un tap
       * dans la moitie du jeu — un tap sert aussi a viser ou a fermer un menu. */
      && !/\$\('#jeu'\)\.addEventListener\('pointerdown', \(\) => \{ BOITE\+\+/.test(pageHtml));

  /* LA TOUCHE @ QUITTE LE JEU. Quand une cartouche tourne, c'est son CADRE qui a le
   * clavier : l'app mere ne voit plus rien, donc ni tab ni echap ne peuvent la ramener.
   * La sortie part donc de la cartouche et remonte par `postMessage` — arcade, puis app,
   * qui range la console et reprend le clavier. */
  /* LA TOUCHE @ SORT DE N'IMPORTE QUEL JEU, et le code ne vit qu'a un endroit
   * (`/jeu/sortie.js`) : quand un jeu tourne c'est SON cadre qui a le clavier, l'app mere
   * ne voit plus rien, et la sortie doit donc partir de la page du jeu. Chaque cartouche
   * charge ce fichier ; celles qui ont quelque chose a deposer avant de partir posent
   * `avantDeQuitter`. */
  {
    const sortie = fs.readFileSync(path.join(RACINE, 'public', 'jeu', 'sortie.js'), 'utf8');
    const arc = fs.readFileSync(path.join(RACINE, 'public', 'arcade.html'), 'utf8');
    const app = fs.readFileSync(path.join(RACINE, 'public', 'index.html'), 'utf8');
    const jeux = ['pasta', 'echecs', 'virages']
      .map((j) => fs.readFileSync(path.join(RACINE, 'public', 'jeu', j, 'index.html'), 'utf8'));
    /* LE CLAVIER APPARTIENT AU JEU, TOUJOURS. Un clic dans la moitie gauche fait perdre le
   * focus au cadre : `z` continuait alors de faire avancer le surlignage — notre ecouteur
   * est sur la fenetre — mais n'arrivait plus au coeur, donc le dialogue ne bougeait plus.
   * Les deux se desynchronisaient, et c'est le pire des deux mondes. */
  ok('un clic a gauche rend le clavier au jeu',
    /rendsLeClavierAuJeu/.test(pageHtml) ? 'oui' : 'non',
    /function rendsLeClavierAuJeu/.test(pageHtml)
      && /\$\('#app'\)\.addEventListener\('click'/.test(pageHtml)
      && /preventScroll: true/.test(pageHtml));

  /* LA TOUCHE TAB SORT DU JEU sur un clavier francais `@` s'obtient par une combinaison et les
     * jeux lisent le code BRUT de la touche — ce qui arrivait n'etait donc pas `@`, et la
     * sortie ne marchait nulle part. */
    ok('la touche tab sort du jeu, et le code ne vit qu a un endroit',
      /'Tab'/.test(sortie) ? 'partage' : 'absent',
      /e\.key !== 'Tab'/.test(sortie) && /postMessage\(\{ pd: 'quitterJeu' \}/.test(sortie)
        && /avantDeQuitter/.test(sortie));
    /* ET A LA MANETTE : select + start ensemble. Le lanceur lit deja cette combinaison,
     * mais seulement pour les jeux qu'il a ouverts lui-meme — une cartouche ouverte par
     * l'arcade lui est inconnue, et il n'y avait alors aucune sortie sans clavier. */
    ok('…et la manette sort aussi, select + start ensemble',
      /getGamepads/.test(sortie) ? 'oui' : 'non',
      /b\[8\] && b\[9\]/.test(sortie) && /ARME/.test(sortie) && /sors\(\)/.test(sortie));

    ok('…chaque jeu la charge', jeux.filter((j) => /jeu\/sortie\.js/.test(j)).length + '/3',
      jeux.every((j) => /jeu\/sortie\.js/.test(j))
        && /window\.avantDeQuitter/.test(pageHtml));
    /* ET LE DONJON N'A PAS DE CADRE : il tourne DANS l'arcade, donc sa touche se capte
     * la-bas. Sans ca, le seul jeu ecrit ici n'aurait pas de sortie. */
    const jx = fs.readFileSync(path.join(RACINE, 'public', 'jeux.html'), 'utf8');
    ok('…et les etages au-dessus la relaient, donjon et lanceur compris',
      (/function sortDuJeu/.test(arc) ? 'arcade ' : '') + (/quitterJeu/.test(jx) ? 'lanceur ' : '')
        + (/quitterJeu/.test(app) ? 'app' : ''),
      /function sortDuJeu/.test(arc) && /e\.key !== 'Tab'/.test(arc)
        && /pastaFerme\(\)/.test(arc) && /vgFerme\(\)/.test(arc)
        && /quitterJeu'\) \{ quitteJeu\(\); return; \}/.test(jx)
        && /arcMontre\(false\)/.test(app));
  }

  /* LA MANETTE N'ARRIVE PAS DANS UN CADRE QUI NE LA DEMANDE PAS. C'est une permission,
   * pas du code : `navigator.getGamepads()` rend des trous dans un iframe sans
   * `allow="gamepad"` (Permissions Policy, defaut `self`), et le defaut se propage a tout
   * ce qui vit dessous. Le cadre de l'arcade ne la demandait pas : aucune cartouche ne
   * pouvait voir la manette, pas meme pour choisir sa partie (27 novembre 2026). */
  {
    const app = fs.readFileSync(path.join(RACINE, 'public', 'index.html'), 'utf8');
    const arc = fs.readFileSync(path.join(RACINE, 'public', 'arcade.html'), 'utf8');
    const cadres = (arc.match(/<iframe[^>]*id="(pastaCadre|vgCadre|echCadre|duoCadre)"[^>]*>/gs) || []);
    ok('la manette traverse les cadres jusqu au jeu',
      cadres.filter((c) => /gamepad/.test(c)).length + '/4 cadres, arcade '
        + (/arcadeFrame[\s\S]{0,120}gamepad/.test(app) ? 'oui' : 'non'),
      /arcadeFrame[\s\S]{0,120}gamepad/.test(app)
        && cadres.length === 4 && cadres.every((c) => /gamepad/.test(c)));
  }

  /* LA MANETTE EST BRANCHEE DIRECTEMENT SUR L'ENTREE DU COEUR. Mesure du 27 novembre
   * 2026, fausse manette posee dans la page : EmulatorJS la voit, ses correspondances
   * existent, ses evenements partent — et le jeu ne bouge pas. La derniere marche, entre
   * son gestionnaire et le coeur, ne passe pas. On la contourne par `simulateInput`, qui
   * est l'API du coeur et que le banc du jeu utilise deja pour jouer l'intro. */
  ok('la manette joue, branchee sur l entree du coeur',
    /PAD_VERS_GBA/.test(pageHtml) ? 'oui' : 'non',
    /const PAD_VERS_GBA/.test(pageHtml) && /g\.simulateInput\(0, bouton, on \? 1 : 0\)/.test(pageHtml)
      /* SOIXANTE FOIS PAR SECONDE : lue moins souvent, elle rate les pressions breves. */
      && /setInterval\(manetteJoue, 16\)/.test(pageHtml)
      /* ON N'ENVOIE QUE LES CHANGEMENTS : repousser un bouton deja pose a chaque image
       * noierait le coeur sous des entrees identiques. */
      && /PAD_ETAT\[bouton\] === on/.test(pageHtml));

  /* LA MANETTE JOUE, BRANCHEE DIRECTEMENT SUR L'ENTREE DU COEUR. Mesure du 27 novembre
   * 2026, fausse manette posee dans la page : EmulatorJS la voit, ses correspondances
   * existent, ses evenements partent — et le jeu ne bouge pas. La derniere marche, entre
   * son gestionnaire et le coeur, ne passe pas. On contourne : `simulateInput` est l'API
   * du coeur, c'est deja ce que le banc du jeu utilise, et elle marche. */
  ok('la manette joue, par simulateInput',
    /PAD_VERS_GBA/.test(pageHtml) ? 'oui' : 'non',
    /const PAD_VERS_GBA/.test(pageHtml) && /g\.simulateInput\(0, bouton, on \? 1 : 0\)/.test(pageHtml)
      /* SOIXANTE FOIS PAR SECONDE : lue moins souvent, elle rate les pressions breves. */
      && /setInterval\(manetteJoue, 16\)/.test(pageHtml)
      /* ET ON N'ENVOIE QUE LES CHANGEMENTS : repeter « appuye » soixante fois par seconde
       * noierait le coeur sous des evenements qui ne disent rien de neuf. */
      && /PAD_ETAT\[bouton\] === on/.test(pageHtml));

  /* ET LA MANETTE CHOISIT AUSSI. Le pont manette de l'app mere ne voit pas cet ecran — il
   * vit deux cadres plus haut et se tait des qu'une console a le clavier —, alors que
   * c'est ici qu'on choisit sa partie, manette en main, avant meme que le jeu demarre.
   * Elle est relachee des que le choix est fait : apres, elle appartient au jeu. */
  ok('la manette choisit la partie, et la rend au jeu ensuite',
    /manetteChoix/.test(pageHtml) ? 'oui' : 'non',
    /function manetteChoix/.test(pageHtml) && /presse\(12\) \|\| ay < -0\.6/.test(pageHtml)
      && /clearInterval\(PAD_CHOIX\)/.test(pageHtml));

  /* LES FLECHES CHOISISSENT LA PARTIE, entree valide, et un chiffre va droit au but. */
  ok('l ecran de choix se pilote au clavier',
    /poseVise/.test(pageHtml) ? 'oui' : 'non',
    /ArrowDown/.test(pageHtml) && /poseVise\(VISE \+ 1\)/.test(pageHtml)
      && /\^\[123\]\$/.test(pageHtml));

  ok('la vitesse passe par les DEUX appels du coeur',
    /setFastForwardRatio/.test(pageTxt) && /toggleFastForward/.test(pageTxt) ? 'les deux' : 'un seul',
    /g\.setFastForwardRatio\(v\)/.test(pageTxt) && /g\.toggleFastForward\(v > 1 \? 1 : 0\)/.test(pageTxt));
  /* LES ETATS VONT AU SERVEUR, pas dans le navigateur : c'est une cartouche qu'on reprend
   * sur un autre appareil, une sauvegarde rangee dans Safari ne suivrait pas. */
  ok('les etats sont poses et repris sur le serveur',
    (pageTxt.match(/\/api\/pasta\/save\?quoi=' \+ n/g) || []).length + ' appels',
    /getState\(\)/.test(pageTxt) && /loadState\(new Uint8Array/.test(pageTxt)
      && (pageTxt.match(/\/api\/pasta\/save\?quoi=' \+ n/g) || []).length >= 2);

  /* LE SENS DE LECTURE PAR DEFAUT EST LE FRANÇAIS (demande d'Antoine, 26 novembre 2026).
   * Ca retourne la pedagogie du depart — « on essaie de comprendre, PUIS on verifie » —
   * donc le mode d'origine doit rester atteignable : c'est le bouton ⇄, et le choix est
   * garde d'une ouverture a l'autre. */
  ok('la moitie gauche s ouvre en FRANÇAIS, l italien dessous',
    (pageTxt.match(/let SENS = '(\w+)'/) || [])[1] || 'rien',
    /let SENS = 'fr'/.test(pageTxt) && /body\.sens-fr #bFr\{display:none\}/.test(pageTxt));
  ok('…et le sens inverse reste a un bouton, garde d une fois sur l autre',
    /pasta_sens/.test(pageTxt) ? 'garde' : 'oublie',
    /bSens/.test(pageTxt) && /localStorage\.setItem\('pasta_sens'/.test(pageTxt)
      && /body\.sens-it \.slip\{display:none\}/.test(pageTxt));

  /* LE BAS DE L'ECRAN NE PORTE PLUS QUE LA VOIX (29 novembre 2026) : TRADUIRE et ⇄ sont
   * passes dans le panneau ⚙ — le premier n'est qu'un secours depuis que la veille
   * reconnait la boite toute seule, le second se regle une fois pour toutes. Ils doivent
   * rester ATTEIGNABLES : une reconnaissance a la main qui disparait, c'est la cartouche
   * muette sans recours le jour ou la veille ne voit rien. */
  ok('la barre du pouce ne porte que la voix, le reste est dans ⚙',
    (pageTxt.match(/<div id="gestes">[\s\S]*?<\/div>/) || [''])[0].split('<button').length - 1
      + ' boutons en bas',
    /<div class="rang"><button id="bTrad">/.test(pageTxt)
      && /<div class="rang"><button id="bSens">/.test(pageTxt)
      && (pageTxt.match(/<div id="gestes">[\s\S]*?<\/div>/) || [''])[0].split('<button').length - 1 === 2);

  /* ET LE HAUT-PARLEUR EST UN INTERRUPTEUR, pas un geste : il coupe et rend la lecture
   * automatique, et son etat tient d'une ouverture a l'autre. Rallumer lit la boite
   * ouverte SUR LE CHAMP — sinon l'interrupteur ne prouve rien jusqu'a la suivante. */
  ok('le haut-parleur coupe et rend la lecture automatique',
    /pasta_auto/.test(pageTxt) ? 'garde' : 'oublie',
    /let AUTO = true/.test(pageTxt)
      && /localStorage\.getItem\('pasta_auto'\) !== 'non'/.test(pageTxt)
      && /if \(AUTO && texte && texte !== LUE\)/.test(pageTxt)
      && /poseAuto\(!AUTO\)/.test(pageTxt)
      && /if \(AUTO\) \{ LUE = boiteOuverte\(\); parle\(LUE\); \}/.test(pageTxt));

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
