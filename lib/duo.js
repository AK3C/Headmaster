'use strict';
/**
 * DUO — L'ARBITRE DU DONJON, COTE SERVEUR.
 *
 * Deux joueurs, deux ecrans, une seule partie. La question n'est pas « comment
 * synchroniser » mais « qui a raison » : les regles tirent au sort a chaque coup
 * (`Math.random` dans `djFrappe`, dans l'IA, dans le peuplement) et ce tirage n'est
 * PAS reproductible. Faire tourner la simulation des deux cotes donnerait deux
 * donjons qui divergent au premier coup critique. Il y a donc UN cerveau, et les
 * ecrans ne font que dessiner ce qu'il leur dit.
 *
 * Ce cerveau est ici, et non sur l'iPad, pour une raison tres concrete : Safari
 * suspend le JavaScript d'un onglet des que la tablette se verrouille. Avec l'iPad
 * pour arbitre, la partie se figerait chaque fois qu'Antoine pose sa tablette, et
 * l'ami en face verrait le donjon s'arreter sans rien pouvoir faire.
 *
 * On ne reecrit AUCUNE regle : `public/jeu/donjon-regles.js` ne touche ni au DOM, ni
 * au canvas, ni au stockage (verifie : zero reference sur ses 1 378 lignes). On le
 * charge tel quel dans un contexte `vm`, et c'est le meme code qui arbitre ici et qui
 * dessine la-bas. Une regle corrigee d'un cote l'est des deux.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JEU = path.join(__dirname, '..', 'public', 'jeu');

/**
 * LE CONTEXTE DES REGLES. `vm` donne deja Math, Date, JSON — il ne manque que ce que
 * la page apporte : `fetch` et `api`, dont les regles ne se servent QUE dans
 * `djApprendCharge`. On les laisse absents volontairement : la fonction retombe alors
 * sur un tableau vide, et c'est nous qui remplissons `DJ_APPRIS` avec les tables du
 * serveur (meme source que `/api/pmd/apprend`, donc memes attaques qu'a l'ecran).
 */
function charge() {
  const ctx = vm.createContext({});
  // Les regles appellent le DECOR — `djBiome`, `djPassable`, les mares et les feux
  // vivent dans `donjon-rendu.js` parce qu'ils se dessinent, mais `djPose` s'en sert
  // pour savoir ou l'on marche. On charge donc les deux, dans l'ordre de la page.
  // `donjon-rendu.js` n'execute RIEN au premier niveau (que des `function` et des
  // `var`) : il se charge sans canvas et sans DOM. `donjon-ecran.js`, lui, branche des
  // boutons des la premiere ligne — il reste a la page, et les trois fonctions dont on
  // a besoin ici (`djLance`, `djResout`, la forme du donjon) sont reprises plus bas.
  /* ET `donjon-histoire.js`, depuis le 5 octobre 2026 : l'histoire se joue dans les DEUX
   * cartouches, donc l'arbitre doit la connaitre. Il n'execute rien au premier niveau
   * (que des `function` et deux `var`), il se charge donc comme les regles — sans canvas
   * et sans DOM. Sans lui, `djSolde` ne franchirait pas le pas d'un chapitre fini en
   * ligne (le `typeof djHistoireAvance` retomberait a faux en silence) et aucune scene ne
   * se jouerait au bourg partage. */
  for (const f of ['donjon-regles.js', 'donjon-rendu.js', 'donjon-histoire.js']) {
    vm.runInContext(fs.readFileSync(path.join(JEU, f), 'utf8'), ctx, { filename: f });
  }
  /* LE SALON N'A PAS DE JOUEUR, ET IL DOIT LE DIRE DES LE CHARGEMENT. `djTenuParIA` est
   * l'une des deux fonctions que chaque ecran redefinit ; celle de `donjon-rendu.js` rend
   * `false` — « tout est jouable ici » —, ce qui est vrai d'un ecran et faux d'un arbitre.
   * Pose ici plutot que laissee a l'appelant : `poseTenu` l'affine avec les places
   * absentes, mais un salon qui oublierait de l'appeler ne doit pas retomber sur un
   * defaut qui gele le donjon (voir `poseTenu`). */
  poseTenu(ctx, null);
  return ctx;
}

/* ================================================ LA PROGRESSION, EN LIGNE ======
 * BOUCLER UN DONJON A DEUX DOIT SE GARDER — sinon la centieme descente vaut la
 * premiere, et il n'y a plus de raison de descendre plutot que de mourir la ou l'on
 * est. En solo, c'est `djSolde` qui ecrit : les niveaux pris, les recrues de la
 * descente, le palier suivant. En ligne, il ne se passait RIEN — la fonction sortait au
 * premier test, faute de sauvegarde a ecrire.
 *
 * On ne reecrit donc pas la regle : on lui BRANCHE une sauvegarde. `DJ_SAUVE`,
 * `DJ_CHOIX`, `djSauveEcrit` et `djNiveauDe` sont ce que l'ecran fournit en
 * solo ; ici c'est le salon qui les fournit, et `djSolde` fait exactement le meme
 * travail des deux cotes. Une regle de progression corrigee un jour vaudra pour les
 * deux sans qu'on y pense.
 *
 * ELLE VIT SUR LE SERVEUR, et c'est la seule place possible : deux navigateurs, deux
 * `localStorage`, et l'ami n'a aucune raison de porter l'equipe d'Antoine. L'arbitre
 * tient la partie, il tient donc aussi ce qu'elle laisse.
 */
function sauveNeuve() {
  return {
    palier: 1, finis: 0,
    // LES MEMES TROIS QU'A L'ARCADE (`djSauveNeuve`) : les deux jeux partagent un seul
    // fichier, une poche de depart differente des deux cotes se verrait au premier essai.
    equipe: { kubfu: { n: 5, xp: 0 }, squirtle: { n: 5, xp: 0 }, munchlax: { n: 5, xp: 0 } },
    /* LES TROIS CHOIX, le troisieme compris : la place du renfort se retient meme quand
     * personne ne vient — c'est tout son interet —, et un champ absent de la sauvegarde
     * neuve est un champ qu'on oublie de relire. */
    choix: { 1: 'kubfu', 2: 'squirtle', 3: 'munchlax' },
    /* CE QU'ON RAPPORTE D'UNE DESCENTE. `djSolde` les ECRIVAIT deja (le sac garde en
     * bouclant, l'ardoise et le sac a zero quand on tombe — objectif 10), mais aucune
     * des deux fonctions de sauvegarde du salon ne les nommait : `sauveLit` repartait
     * de la neuve et les jetait, et `nouvelle` ne les ressortait pas. Le jeu en ligne
     * repartait donc a zero P, sac vide, a chaque descente — et une defaite ne coutait
     * RIEN, faute de quoi que ce soit a perdre. La lecon de l'objectif 9 mot pour mot :
     * un champ absent de la sauvegarde neuve est un champ qu'on oublie de relire.
     * `stock` n'a pas de hub pour s'ouvrir en ligne, mais `djMissionsPaie` y depose une
     * prime et `djPerteEncaisse` l'epargne : il se garde, sinon la prime se perd. */
    argent: 0, sac: [], stock: [],
    /* LE CARNET DE MISSIONS ET LE COMPTEUR DE RETOURS (objectif 8). Il n'y a pas encore
     * de tableau pour en prendre en ligne, mais `djSolde` ecrit `descentes` a chaque
     * retour, gagne comme rate : sans le champ, le compteur repartait de zero a chaque
     * relecture du fichier. */
    missions: [], descentes: 0,
    /* ET LE REPERE, ecrit ici meme a vide : la lecon vaut a la lettre depuis l'objectif 9
     * — un champ absent de la sauvegarde neuve est un champ qu'on oublie de relire. */
    repere: null,
    /* L'HEURE DU VILLAGE ET LE RITUEL — deux champs de rien du tout, declares ici parce
     * qu'un champ absent de la sauvegarde neuve est un champ qu'on oublie de relire. */
    heure: 'jour', rituel: -1,
    /* LA BOITE AUX LETTRES. Le salon ne distribue pas de courrier lui-meme (il n'y a pas
     * de poste en ligne), mais il REECRIT ce fichier : sans ces deux champs il effacerait
     * la boite remplie sur l'iPad — la lecon du carnet de missions, pour la quatrieme
     * fois. `poste: -1` pour que la premiere arrivee au bourg declenche la tournee. */
    lettres: [], poste: -1,
    /* LA PROGRESSION DE L'HISTOIRE (objectif 45). Le salon ne JOUE pas encore de chapitre
     * — il n'y a pas de scene en ligne —, mais il REECRIT ce fichier : sans ces deux
     * champs, la premiere partie a deux effacerait l'histoire faite sur l'iPad. C'est
     * exactement ce qui est arrive au carnet de missions, au sac, a l'heure et aux
     * lettres ; on ne le refait pas une cinquieme fois.
     * `chapitre` est la progression, `chapPas` le curseur de reprise dans le chapitre. */
    chapitre: 0, chapPas: 0,
  };
}

/** Relire la sauvegarde en se mefiant d'elle — c'est un fichier, donc du texte que
 *  n'importe quoi a pu ecrire. Tout champ douteux retombe sur le neuf. */
function sauveLit(fichier) {
  let v = null;
  try { v = JSON.parse(fs.readFileSync(fichier, 'utf8')); } catch (e) { return sauveNeuve(); }
  return sauvePropre(v);
}

/**
 * LA MEME MEFIANCE, POUR CE QUI ARRIVE PAR LE RESEAU.
 *
 * Depuis que l'arcade et le salon partagent UNE sauvegarde, elle ne vient plus seulement
 * d'un fichier : la page du donjon local l'envoie par `POST /api/dj/sauve`, et une page
 * est un inconnu au meme titre qu'un fichier que n'importe quoi a pu ecrire. Une seule
 * fonction pour les deux : un palier de 900, un Pokemon de niveau 4 000 ou un sac de
 * trois mille baies ne doivent pas pouvoir entrer par la porte qu'on vient d'ouvrir.
 */
function sauvePropre(v) {
  const s = sauveNeuve();
  if (!v || typeof v !== 'object') return s;
  if (+v.palier > 0) s.palier = Math.min(60, Math.round(+v.palier));
  if (+v.finis > 0) s.finis = Math.round(+v.finis);
  if (v.equipe && typeof v.equipe === 'object') {
    for (const id of Object.keys(v.equipe)) {
      const m = v.equipe[id] || {};
      const n = Math.round(+m.n || 0);
      if (!(n > 0) || !/^[a-z0-9]{1,40}$/.test(String(id))) continue;
      // `s` : le chromatique. Relu comme le reste — sans cette ligne, un Pokemon
      // decroche chromatique redevenait ordinaire au premier redemarrage du salon.
      s.equipe[String(id)] = { n: Math.min(100, n), xp: Math.max(0, Math.round(+m.xp || 0)),
        s: m.s ? 1 : 0, m: movesRelus(m.m) };
    }
  }
  /* LE TROISIEME CHOIX EST FACULTATIF DANS LE FICHIER : rien de ce qui a ete ecrit avant
   * la troisieme vedette n'en a. Il retombe sur le defaut plutot que de faire jeter les
   * deux autres. */
  if (v.choix && v.choix[1] && v.choix[2]) {
    s.choix = { 1: String(v.choix[1]), 2: String(v.choix[2]),
      3: String(v.choix[3] || 'munchlax') };
  }
  /* L'ARGENT, LE SAC, LE STOCKAGE — relus avec la meme mefiance que le reste : c'est un
   * fichier. Un objet dont le catalogue ne connait pas le nom est jete plutot que rendu
   * a l'ecran, qui afficherait « ? » et un prix de revente de zero. */
  // BORNE, comme le palier et les niveaux : c'est une valeur qui arrive maintenant par le
  // reseau, et les prix du jeu se comptent en centaines. Un million de Poke ne serait pas
  // une progression, ce serait la fin du jeu.
  if (+v.argent > 0) s.argent = Math.min(999999, Math.round(+v.argent));
  /* LES DEUX TAILLES SONT RECOPIEES ICI, ET C'EST ASSUME : `DJ_SAC_CASES` (8) et
   * `DJ_STOCK_CASES` (32) vivent dans les regles, donc dans le `vm` — et cette fonction
   * tourne AVANT qu'il existe (`bin/duo.js` lit la sauvegarde a l'ouverture). Ce ne sont
   * que des plafonds de relecture : la taille qui compte est celle que les regles
   * appliquent ensuite, a l'entree du donjon (`nouvelle`) et au comptoir. */
  s.sac = objetsRelus(v.sac, 8);
  s.stock = objetsRelus(v.stock, 32);
  /* LE CARNET SE RELIT AUSSI, et il ne se relisait PAS. C'est la lecon de l'objectif 9
   * une deuxieme fois, un cran plus bas : le champ etait bien dans `sauveNeuve`, donc on
   * le croyait traite — mais rien ne le recopiait du fichier. Deux degats, et le second
   * est le pire :
   *   — une mission prise au bourg EN LIGNE disparaissait a la relecture suivante
   *     (`relis()` avant chaque entree au bourg, et chaque redemarrage du salon) ;
   *   — surtout, le salon REECRIT le meme fichier que l'arcade (`donjon-sauve.json`) :
   *     il y reposait un carnet VIDE, et le premier geste en ligne effaçait donc les
   *     missions prises sur l'iPad. Les deux jeux partagent une sauvegarde — ce qu'on
   *     ne relit pas, on l'efface.
   * Comme pour le sac : ici la FORME, et le catalogue dans `poseSauve`, qui a les regles. */
  s.missions = missionsRelues(v.missions, 3);
  if (+v.descentes > 0) s.descentes = Math.round(+v.descentes);
  /* LE REPERE TRAVERSE, MEME SI LE SALON NE S'EN SERT PAS. Les deux jeux partagent un
   * fichier et le salon le REECRIT : ne pas relire ce champ, c'est effacer le repere pose
   * sur l'iPad des la premiere partie en ligne. C'est la lecon du carnet de missions, mot
   * pour mot, et elle a coute une demi-journee. On ne verifie que la FORME — les regles
   * qui savent le lire vivent dans le `vm`. */
  if (v.repere && typeof v.repere === 'object' && +v.repere.palier > 0
      && +v.repere.etage > 0 && Array.isArray(v.repere.equipe)) {
    s.repere = v.repere;
  }
  // L'HEURE DU VILLAGE ET LE RITUEL traversent pour la meme raison que le repere : le
  // salon reecrit CE fichier, et ne pas relire un champ, c'est l'effacer.
  if (['jour', 'soir', 'nuit'].indexOf(v.heure) >= 0) s.heure = v.heure;
  if (+v.rituel >= 0) s.rituel = Math.round(+v.rituel);
  /* LA BOITE AUX LETTRES, meme raison : le salon reecrit CE fichier. Ne pas relire la
   * boite, c'est renvoyer a la poste un courrier deja lu — et rendre a prendre un colis
   * deja pris. La forme seule : l'espece et la sorte sont verifiees par les regles. */
  s.lettres = lettresRelues(v.lettres);
  if (+v.poste >= 0) s.poste = Math.round(+v.poste);
  /* LE CHAPITRE. Le plafond (40) est volontairement LARGE et vit ici plutot que dans les
   * regles : `djChapMax` est dans le `vm`, et cette fonction tourne AVANT qu'il existe
   * (`bin/duo.js` relit la sauvegarde a l'ouverture, exactement comme pour les tailles
   * du sac). Ce n'est qu'un plafond de relecture — c'est l'arcade qui borne au dernier
   * chapitre reellement ECRIT, elle seule ayant la table sous la main. */
  if (+v.chapitre > 0) s.chapitre = Math.min(40, Math.round(+v.chapitre));
  if (+v.chapPas > 0) s.chapPas = Math.min(999, Math.round(+v.chapPas));
  return s;
}

/** LA BOITE AUX LETTRES RELUE DU DISQUE — la forme seule, et bornee a ce que la poste
 *  garde. Une lettre dont l'espece a disparu du relevé rendra un texte vide cote regles
 *  (`djLettreFiche`), ce qui est le bon repli : une enveloppe de trop vaut mieux qu'un
 *  plantage. */
function lettresRelues(l) {
  if (!Array.isArray(l)) return [];
  return l.filter((x) => x && typeof x === 'object'
      && /^[a-z0-9-]{1,40}$/.test(String(x.e || ''))
      && /^[a-z]{1,10}$/.test(String(x.k || '')))
    .slice(0, 12)
    .map((x) => {
      const o = { e: String(x.e), k: String(x.k), j: Math.max(0, Math.round(+x.j || 0)) };
      if (/^[a-z0-9-]{1,40}$/.test(String(x.de || ''))) o.de = String(x.de);
      if (/^[a-z]{1,20}$/.test(String(x.don || ''))) o.don = String(x.don);
      if (x.lu) o.lu = 1;
      if (x.pris) o.pris = 1;
      return o;
    });
}

/** UNE MISSION RELUE DU DISQUE — la forme seule. `djMissionRelue` vit dans les regles,
 *  donc dans le `vm` : elle passera derriere (`poseSauve`) pour jeter une forme inconnue,
 *  une espece que le dex ne connait plus ou un objet retire du catalogue.
 *
 *  LE DONJON (`palier`) EST EXIGE ICI AUSSI. Depuis le bourg, une mission se remplit dans
 *  SON donjon et nulle part ailleurs : sans lui elle ne descendrait jamais, et elle
 *  occuperait une des trois places du carnet pour toujours. */
function missionRelue(m) {
  if (!m || typeof m !== 'object') return null;
  const id = String(m.id || '');
  const k = String(m.k || '');
  const palier = Math.round(+m.palier || 0);
  if (!/^[a-z0-9.]{1,40}$/i.test(id) || !/^[a-z]{1,20}$/.test(k) || !(palier > 0)) return null;
  const c = { id, k, nom: String(m.nom || '').slice(0, 60),
    paie: Math.max(0, Math.round(+m.paie || 0)), palier: Math.min(60, palier) };
  if (m.espece) c.espece = String(m.espece).slice(0, 40);
  if (m.objet) c.objet = String(m.objet).slice(0, 40);
  if (m.oty) c.oty = String(m.oty).slice(0, 20);
  if (+m.n > 0) c.n = Math.min(99, Math.round(+m.n));
  if (+m.rang > 0) c.rang = Math.min(99, Math.round(+m.rang));
  if (m.prime) c.prime = String(m.prime).slice(0, 40);
  if (m.recrute) c.recrute = 1;
  return c;
}

function missionsRelues(v, max) {
  if (!Array.isArray(v)) return [];
  const l = [];
  v.forEach((m) => {
    const c = missionRelue(m);
    if (c && l.length < max) l.push(c);
  });
  return l;
}

/** UN OBJET RELU DU DISQUE. On ne connait pas le catalogue ici (il vit dans les regles,
 *  donc dans le `vm`) : on verifie la FORME — un identifiant court, un type facultatif —
 *  et `djObjet` jettera le reste a l'usage. */
function objetRelu(o) {
  if (!o || typeof o !== 'object') return null;
  const t = String(o.t || '');
  if (!/^[a-z]{2,16}$/.test(t)) return null;
  const c = { t };
  if (o.ty) c.ty = String(o.ty).slice(0, 16);
  if (+o.du > 0) c.du = Math.round(+o.du);
  return c;
}

function objetsRelus(v, max) {
  if (!Array.isArray(v)) return [];
  const l = [];
  v.forEach((o) => { const c = objetRelu(o); if (c && l.length < max) l.push(c); });
  return l;
}

function sauveEcrit(fichier, s) {
  try {
    fs.mkdirSync(path.dirname(fichier), { recursive: true });
    fs.writeFileSync(fichier, JSON.stringify(s, null, 2));
    return true;
  } catch (e) { return false; }
}

/**
 * BRANCHER LA SAUVEGARDE SUR LES REGLES. Ce sont les quatre noms que `donjon-ecran.js`
 * fournit en solo, et que les regles demandent par `typeof` depuis qu'elles ont cesse
 * de supposer un ecran. Poses ici, `djSolde` ecrit, et `djRecrute` sait ce qu'on
 * possede deja.
 */
function poseSauve(ctx, s, ecris) {
  /* LE CATALOGUE DES OBJETS VIT DANS LES REGLES, donc dans le `vm` — `sauveLit` n'y a pas
   * acces (elle tourne avant le contexte) et ne verifie que la FORME. C'est ici, au
   * moment ou la sauvegarde rejoint les regles, qu'un identifiant inconnu se jette : sans
   * ca il resterait dans le fichier pour toujours, compterait dans la facture d'une
   * defaite (`djHubSac`) et s'afficherait « ? » a l'ecran. */
  if (ctx.djObjet) {
    ['sac', 'stock'].forEach((quoi) => {
      if (Array.isArray(s[quoi])) s[quoi] = s[quoi].filter((o) => !!ctx.djObjet(o));
    });
  }
  /* ET LE CARNET AU MEME ENDROIT, pour la meme raison : `djMissionRelue` connait les trois
   * formes et le catalogue d'objets, `sauvePropre` non. Une mission dont la forme ou
   * l'objet n'existe plus occuperait une des trois places sans jamais pouvoir se remplir. */
  if (ctx.djMissionRelue && Array.isArray(s.missions)) {
    s.missions = s.missions.map((m) => ctx.djMissionRelue(m)).filter((m) => !!m);
  }
  ctx.DJ_SAUVE = s;
  ctx.DJ_CHOIX = Object.assign({ 1: 'kubfu', 2: 'squirtle', 3: 'munchlax' }, s.choix || {});
  ctx.djSauveEcrit = function () { try { ecris(ctx.DJ_SAUVE); } catch (e) {} };
  ctx.djNiveauDe = function (id) {
    const m = (ctx.DJ_SAUVE && ctx.DJ_SAUVE.equipe) || {};
    return m[id] ? m[id].n : 0;
  };
  return ctx;
}

/** LE REPERTOIRE RELU DU DISQUE — la FORME seule, comme le sac et le carnet. Les
 *  identifiants se verifient plus tard contre le tableau d'apprentissage de l'espece
 *  (`djMovesReprend`, dans les regles) : ici on ne connait ni l'espece ni ce qu'elle
 *  apprend. */
function movesRelus(v) {
  if (!Array.isArray(v)) return [];
  const l = [];
  for (const g of v) {
    const id = g && typeof g === 'object' ? g.i : g;
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id) || l.length >= 4) continue;
    l.push(g && g.off ? { i: id, off: 1 } : { i: id });
  }
  return l;
}

/** Les attaques gardees d'une espece — pour les reposer au depart. */
function movesDe(s, id) {
  const m = (s && s.equipe && s.equipe[id]) || null;
  return (m && Array.isArray(m.m)) ? m.m : [];
}

/** Ce qu'on possede, et a quel niveau — pour l'ecran d'attente et pour le depart. */
function niveauDe(s, id) {
  const m = (s && s.equipe && s.equipe[id]) || null;
  return m ? m.n : 0;
}
function xpDe(s, id) {
  const m = (s && s.equipe && s.equipe[id]) || null;
  return m ? (m.xp || 0) : 0;
}
/** Un Pokemon decroche CHROMATIQUE le reste — la sauvegarde le retient comme le niveau. */
function shinyDe(s, id) {
  const m = (s && s.equipe && s.equipe[id]) || null;
  return !!(m && m.s);
}

/** Le resume que les ecrans affichent : ou l'on en est, sans envoyer l'equipe entiere. */
function resume(ctx, s) {
  if (!s) return null;
  const f0 = ctx && ctx.djProfondeur ? ctx.djProfondeur(s.palier) : 1;
  const l = ctx && ctx.djLongueur ? ctx.djLongueur(s.palier) : 5;
  return {
    palier: s.palier, finis: s.finis, combien: Object.keys(s.equipe || {}).length,
    premier: f0, dernier: f0 + l - 1, choix: s.choix || null,
    /* CE QU'IL FAUT AU HUB, et c'etait le point 3 de l'objectif 44 : `djHubSauve()` ne
     * rend quelque chose chez l'ami que si quelque chose lui arrive. L'argent, le sac, le
     * stockage et le carnet sont exactement les quatre listes que les comptoirs lisent —
     * une de moins, et l'onglet correspondant s'ouvre vide sans rien expliquer.
     * Quelques centaines d'octets, une fois par bulletin complet. */
    argent: Math.max(0, Math.round(s.argent || 0)),
    sac: s.sac || [], stock: s.stock || [],
    missions: s.missions || [], descentes: s.descentes || 0,
    /* ET LA BOITE AUX LETTRES, cinquieme liste qu'un comptoir lit. Meme regle que les
     * quatre autres, et meme piege : la poste de Bequipan s'ouvrait VIDE chez l'ami —
     * « rien pour vous » — pendant qu'elle debordait a l'arcade. Ce resume est une liste
     * de champs ecrite a la main : tout ce qu'un comptoir lit doit y figurer, sinon il
     * s'ouvre vide sans rien expliquer. */
    lettres: s.lettres || [],
    // l'equipe telle quelle : quarante especes au plus, quelques centaines d'octets —
    // c'est ce qui permet au choix des heros d'afficher « niv. 12 » a cote du nom.
    equipe: s.equipe || {},
    /* ET OU L'ON EN EST DE L'HISTOIRE (5 octobre 2026). Deux entiers, et c'est ce qui fait
     * que le comptoir de la guilde affiche la MEME mission chez l'ami que chez nous :
     * `djDepartHistoire` lit `chapitre` et `chapPas` dans la sauvegarde que l'ecran a sous
     * la main, et chez l'ami cette sauvegarde est ce resume. Les oublier, c'est un
     * comptoir qui dit « rien a explorer » a l'un et propose une mission a l'autre — la
     * meme faute que la poste et le carnet, pour la cinquieme fois. */
    chapitre: s.chapitre || 0, chapPas: s.chapPas || 0,
    /* ET L'HEURE DU BOURG (7 octobre 2026), sixieme champ ajoute a ce resume pour la
     * meme raison que les cinq precedents : un panneau le LIT. La fiche de l'histoire,
     * dans les reglages, dit combien de fois il faut dormir avant le pas qui attend la
     * nuit (`djHistoireNuits`) — sans ce champ elle lisait « jour » par defaut et
     * annoncait deux sommeils a quelqu'un pour qui la nuit etait deja tombee. Un octet. */
    heure: s.heure || 'jour',
  };
}

/** Le monde (especes, types, biomes) vient du serveur : on ne le recalcule pas ici. */
function poseMonde(ctx, monde) { ctx.DJ_MONDE = monde; }

/** LE RELEVE DU COURRIER, pose comme le monde et pour la meme raison : les regles
 *  choisissent la lettre (`djCourrierTournee`), donc elles ont besoin du relevé partout
 *  ou elles tournent — ici comme dans le navigateur. Sans lui, la tournee ne depose rien
 *  et l'ami arriverait au bourg avec une poste muette. */
function poseCourrier(ctx, courrier) { ctx.DJ_COURRIER = courrier || null; }

/** Le repertoire d'une espece, tel que `/api/pmd/apprend` le rend. */
function poseApprend(ctx, id, table) { ctx.DJ_APPRIS[id] = Array.isArray(table) ? table : []; }

/**
 * LE REPERTOIRE DES ENNEMIS — et le bug qui rendait le donjon en ligne inoffensif.
 *
 * Les heros, on connait leur espece d'avance : le salon charge leurs deux tables avant
 * de lancer la descente. Les ENNEMIS, eux, naissent en cours de route, d'une espece
 * tiree au sort a chaque etage. Dans la page, `djApprendCharge` va chercher la table
 * par `fetch` au moment ou le monstre apparait, et remplit ses attaques quelques
 * millisecondes plus tard.
 *
 * Ici, `fetch` n'existe pas : la fonction retombait sur un tableau VIDE, et
 * `djMovesDe` rendait zero attaque. Consequence exacte, mesuree : un Paras colle au
 * heros pendant douze tours, zero coup, zero deplacement — `djIA` au contact tire au
 * sort dans une liste vide, ne trouve rien, et tente un pas SUR sa proie, qui echoue.
 * Tous les ennemis du jeu en ligne etaient des statues.
 *
 * On branche donc un chargeur : le salon, lui, sait parler a l'app. Les regles
 * n'apprennent rien de nouveau — c'est leur `djApprendCharge` qu'on remplit.
 */
function poseChargeur(ctx, cherche) {
  const enCours = new Map();
  ctx.djApprendCharge = function (id) {
    if (ctx.DJ_APPRIS[id]) return Promise.resolve(ctx.DJ_APPRIS[id]);
    // Un etage peut faire naitre six Paras d'un coup : une seule requete pour tous.
    if (enCours.has(id)) return enCours.get(id);
    /* UN ECHEC NE SE GRAVE PAS. Ecrire `[]` dans `DJ_APPRIS` sur une erreur reseau, c'est
     * repondre « cette espece n'a aucune attaque » A JAMAIS : le cache le rend au premier
     * test, la requete n'est plus jamais tentee, et le salon tourne des semaines sans
     * redemarrer. Un hoquet de l'app a midi rendait donc tous les Paras de la soiree
     * inoffensifs — exactement le bug des statues, en intermittent, donc bien plus dur a
     * voir. On laisse la case VIDE : le prochain de l'espece redemandera. */
    const p = Promise.resolve()
      .then(() => cherche(id))
      .then((t) => { ctx.DJ_APPRIS[id] = Array.isArray(t) ? t : []; return ctx.DJ_APPRIS[id]; })
      .catch(() => [])
      .then((t) => { enCours.delete(id); return t; });
    enCours.set(id, p);
    return p;
  };
  return ctx;
}

/**
 * QUI TIENT CE HEROS ? — ET LE DONJON GELE VINGT-CINQ SECONDES QUAND PERSONNE NE REPOND.
 *
 * `djTenuParIA(a)` veut dire « ce Pokemon n'est pas jouable ICI ». Chaque ecran la
 * redefinit (c'est l'une des deux seules fonctions dans ce cas) et `donjon-rendu.js` en
 * pose une par defaut, qui rend `false` — tout est jouable. Le salon heritait de
 * celle-la, et il n'a pourtant AUCUN joueur : les regles en concluaient qu'il y avait
 * toujours quelqu'un pour repondre.
 *
 * Une seule regle la lit (`djOubliDemande`, objectif 15), mais elle arrete le monde : au
 * lieu de trancher tout seul pour un Pokemon tenu par la machine — ce que fait le jeu
 * local —, l'arbitre POSAIT la question « laquelle oublier ? ». Pour une RECRUE, elle
 * part au nom du joueur `0` : aucun ecran ne l'ouvre, personne ne peut y repondre, et le
 * donjon reste gele jusqu'au delai de secours (`DJ_OUBLI_DELAI`, vingt-cinq secondes) a
 * chaque niveau qu'elle prend. Pour le heros d'un ami parti, c'est pareil.
 *
 * On lui donne donc la reponse : une recrue est tenue par la machine (c'est
 * `djAllieIA`), et le heros d'une place ABSENTE l'est aussi — c'est deja ce que `bat` et
 * `comble` decident pour ses pas.
 */
function poseTenu(ctx, absent) {
  ctx.djTenuParIA = function (a) {
    if (!a) return false;
    if (!a.joueur) return true;      // ni joueur ni siege : personne ne le tient
    /* C'EST LE SIEGE QUI REPOND, POUR LES TROIS PLACES. Il y avait une ligne de plus
     * au-dessus : « une recrue est toujours la machine », qui faisait que le troisieme
     * joueur ne pouvait jouer QUE si un drapeau de partie (`e.trio`) disait le contraire
     * — c'est tout ce qui faisait de la troisieme place un mode a part. Elle est partie
     * le 5 octobre 2026 : un siege que personne ne tient est joue par la machine, qu'il
     * porte le numero 2 ou le 3, et une recrue reveillee dans le donjon se joue toute
     * seule tant que personne n'est assis a la place 3. */
    return absent ? !!absent(a.joueur) : false;
  };
  return ctx;
}

/**
 * UNE PARTIE. C'est `djLance` de l'ecran, moins tout ce qui touche a l'affichage :
 * deux heros, un etage pose, le journal ouvert. La graine reste tiree sur l'horloge
 * comme dans la page — elle ne decide que du dessin des etages, pas des combats.
 */
function nouvelle(ctx, opts) {
  const o = opts || {};
  const palier = Math.max(1, o.palier || 1);
  const f0 = ctx.djProfondeur ? ctx.djProfondeur(palier) : 1;
  const h1 = ctx.djActeur(o.un || 'kubfu', o.niveauUn || ctx.DJ_DEPART || 10, 'joueur', 1);
  const h2 = ctx.djActeur(o.deux || 'kubfu', o.niveauDeux || ctx.DJ_DEPART || 10, 'joueur', 2);
  // L'EXPERIENCE AUSSI SE REPREND. Sans elle, on repart a chaque descente du bas du
  // niveau qu'on avait : la moitie du chemin refaite a chaque fois.
  h1.xp = Math.max(0, Math.round(+o.xpUn || 0));
  h2.xp = Math.max(0, Math.round(+o.xpDeux || 0));
  // la couleur vient de la sauvegarde, jamais d'un tirage : un chromatique le reste
  h1.shiny = !!o.shinyUn; h2.shiny = !!o.shinyDeux;
  /* ET LE REPERTOIRE QU'ON AVAIT CHOISI, comme a l'arcade : l'ordre, les coupures, et la
   * reponse a « laquelle oublier ? ». Les attaques sont refabriquees au niveau du jour,
   * on ne remet que le CHOIX. */
  if (ctx.djMovesReprend) {
    ctx.djMovesReprend(h1, o.movesUn);
    ctx.djMovesReprend(h2, o.movesDeux);
  }
  const e = {
    graine: (Date.now() & 0xffff) || 7, etage: f0, tour: 0, journal: [], flottants: [],
    types: (ctx.DJ_MONDE && ctx.DJ_MONDE.types) || {}, coupe: false, fini: '', descend: false,
    palier,
    /* LA LONGUEUR VIENT DU CHAPITRE QUAND C'EST LUI QUI ENVOIE, et du palier sinon. Un
     * donjon d'histoire n'est pas un donjon : c'est UN des quatre temps d'un chapitre, et
     * le premier en fait trois etages. Meme regle qu'a l'arcade (`djLance`), et il FAUT
     * qu'elle soit la meme — sinon la meme mission durerait trois etages en local et cinq
     * en ligne, sur la meme sauvegarde. */
    dernier: f0 + (+o.etages > 0 ? Math.round(+o.etages)
      : (ctx.djLongueur ? ctx.djLongueur(palier) : 5)) - 1,
    recrues: {}, solde: '', acteurs: [h1, h2],
    /* LE DRAPEAU DE LA DESCENTE, et les deux choses que l'histoire impose : pas de
     * dormeur (la troisieme place appartient a Goinfrex) et un gardien NOMME. Trois
     * regles les lisent et rien d'autre — `djPose`, `djBoss`, `djSolde` —, et ce sont les
     * memes des deux cotes du reseau : le salon n'a pas une ligne d'histoire a lui. */
    histoire: o.histoire ? 1 : 0,
    gardien: o.gardien || null,
    /* LE SAC ET L'ARGENT REPARTENT D'OU ILS S'ETAIENT ARRETES, comme les niveaux.
     * `djLance` le fait en local depuis l'objectif 9 — et son commentaire disait juste :
     * « le salon, lui, n'a ni `DJ_SAUVE` ni rien a ressortir ». Il en a un depuis qu'on
     * lui a branche la sauvegarde, et sans ces deux lignes une descente en ligne partait
     * toujours les mains vides : l'argent ramasse ne servait a rien, et tomber ne coutait
     * rien puisqu'on ne portait jamais rien. */
    sac: (o.sac || []).slice(0, ctx.DJ_SAC_CASES || 8),
    argent: Math.max(0, Math.round(+o.argent || 0)),
  };
  /* LES MISSIONS PRISES DESCENDENT AVEC L'EQUIPE (objectif 8), et AVANT `djPose` : c'est
   * lui qui seme l'objet a rapporter et couche le Pokemon perdu. Le carnet est vide tant
   * qu'aucun tableau ne s'ouvre en ligne, mais le champ EXISTE — `e.missions` valait
   * `undefined` jusqu'ici, et le bulletin envoyait donc une liste que rien n'avait
   * fabriquee. */
  if (ctx.djMissionsPose) ctx.djMissionsPose(e, o.missions || []);
  ctx.djPose(e, f0);
  ctx.djDit(e, 'Palier ' + palier + ' — la descente commence.', 'bien');
  // DANS LA PAGE, `DJ` EST LA PARTIE : certaines regles lisent le global plutot que le
  // parametre qu'on leur passe — `djPartenaire` demande `djJoueur(1)` pour savoir qui
  // suivre. On pose donc la partie a la place qu'elle occupe a l'ecran, sans quoi le
  // coequipier tenu par la machine ne trouve personne et le tour meurt.
  ctx.DJ = e;
  return e;
}

/**
 * LE BOURG, COTE SALON. Meme fabrication que `nouvelle` jusqu'aux deux heros — et c'est
 * `djVillePose` qui fait tout le reste, exactement comme a l'arcade. Le salon n'a donc
 * pas une ligne de plan de ville a lui : la place est dans les regles, elle voyage dans
 * le bulletin, et l'ami s'y promene sans que personne ait ecrit de reseau pour elle.
 *
 * ON N'Y PASSE PAS LE SAC NI L'ARGENT DE LA SAUVEGARDE : au bourg, ce qu'on possede est
 * dans la SAUVEGARDE et non dans la partie — c'est ce que les comptoirs lisent. Une
 * partie de bourg qui porterait un sac ferait deux verites pour une seule poche.
 */
function bourg(ctx, opts) {
  const o = opts || {};
  const h1 = ctx.djActeur(o.un || 'kubfu', o.niveauUn || ctx.DJ_DEPART || 10, 'joueur', 1);
  const h2 = ctx.djActeur(o.deux || 'kubfu', o.niveauDeux || ctx.DJ_DEPART || 10, 'joueur', 2);
  h1.xp = Math.max(0, Math.round(+o.xpUn || 0));
  h2.xp = Math.max(0, Math.round(+o.xpDeux || 0));
  h1.shiny = !!o.shinyUn; h2.shiny = !!o.shinyDeux;
  if (ctx.djMovesReprend) {
    ctx.djMovesReprend(h1, o.movesUn);
    ctx.djMovesReprend(h2, o.movesDeux);
  }
  const e = {
    graine: 7, etage: 0, tour: 0, journal: [], flottants: [], coups: [], traits: [],
    types: (ctx.DJ_MONDE && ctx.DJ_MONDE.types) || {}, coupe: false, fini: '',
    descend: false, palier: Math.max(1, o.palier || 1), recrues: {}, solde: '',
    acteurs: [h1, h2],
  };
  // PAR LA PLACE, comme a l'arcade : on ne se reveille pas dans la guilde.
  ctx.djVillePose(e, o.sauve || null, 'place');
  ctx.djDit(e, 'Le bourg. Marchez dans quelqu\u2019un pour lui parler.', '');
  ctx.DJ = e;
  return e;
}

/**
 * LES GESTES DU BOURG. Ce n'est pas un choix de tour — ca ne consomme rien, ca ne fait
 * partir personne — donc une operation a part, comme `attaques` et `bulle`.
 *
 * LA REGLE EST LA MEME DES DEUX COTES : `djHubAchete`, `djHubVend`, `djMissionPrend`
 * prennent la SAUVEGARDE en parametre et ne lisent aucun global. C'est ce qui permet de
 * les appeler ici sur `P.sauve` sans en reecrire une ligne — la lecon numero 1 de la
 * feuille d'objectifs.
 *
 * QUI A LE DROIT ? Les comptoirs sont a TOUT LE MONDE : c'est une equipe, une bourse, et
 * celui qui a marche dans Kecleon est celui qui achete. Le DEPART, lui, est au joueur 1 —
 * il possede l'equipe et la sauvegarde, et c'est deja lui qui lance la descente.
 */
/**
 * CE QU'UN COMPTOIR REND, et c'est une forme et non un booleen (7 octobre 2026).
 * Deux champs : `ok` dit s'il faut ecrire la sauvegarde, `dit` porte le MOT du comptoir —
 * « le sac est plein », « pas assez d'argent ». Tant que la route ne rendait qu'un
 * `{ok:true}` de politesse, un refus arrivait au client indistinguable d'une reussite :
 * on tapait PRENDRE sur un sac plein et il ne se passait rien, sans un mot. Les regles
 * rendent deja `{ok, dit}` pour la plupart ; `djLettreOuvre` et `djVilleQuitte` rendent
 * un booleen, d'ou la normalisation en un seul endroit.
 */
function rendu(r) {
  if (!r) return { ok: false, dit: '' };
  if (r === true) return { ok: true, dit: '' };
  return { ok: !!r.ok, dit: r.dit || '' };
}

function hub(ctx, e, sauve, n, d) {
  if (!d || !sauve) return rendu(false);
  ctx.DJ = e;
  /* LA PLACE 3 EST UNE PLACE. Cette ligne disait `+n === 2 ? 2 : 1` — ecrite quand le
   * salon n'avait que deux sieges — et elle survivait a la refonte du troisieme joueur :
   * tout ce que le j3 faisait au bourg etait attribue au j1. Le seul geste ou ca se
   * voyait est `quitte` (sortir du comptoir), et c'est bien le symptome qu'Antoine
   * decrivait : le j3 tapait « fermer » et sa fenetre restait collee. */
  const j = (+n === 2 || +n === 3) ? +n : 1;
  if (d.quoi === 'quitte') return rendu(e ? ctx.djVilleQuitte(e, j) : false);
  if (d.quoi === 'achete') {
    const etal = ctx.djHubEtal(sauve);
    const o = etal[Math.max(0, Math.min(etal.length - 1, +d.i || 0))];
    return rendu(o ? ctx.djHubAchete(sauve, o) : false);
  }
  // RANGER ET VENDRE NE SONT PAS LA MEME REGLE : l'un deplace entre le sac et le
  // stockage (`djHubBouge`), l'autre rend l'objet contre la moitie de son prix.
  if (d.quoi === 'range') {
    return rendu(ctx.djHubBouge(sauve, d.ou === 'stock' ? 'stock' : 'sac', +d.i || 0));
  }
  if (d.quoi === 'vend') {
    return rendu(ctx.djHubVend(sauve, d.ou === 'stock' ? 'stock' : 'sac', +d.i || 0));
  }
  // LACHER UNE MISSION PREND SON IDENTIFIANT ET NON SON RANG : le carnet se reordonne
  // des qu'on en rend une, et un rang voyage mal quand la liste bouge sous lui.
  if (d.quoi === 'lache') {
    return rendu(ctx.djMissionLache(sauve, String(d.id || '')));
  }
  /* LE COURRIER. Deux gestes, et ils sont a TOUT LE MONDE comme les comptoirs : c'est la
   * boite de l'equipe. Ouvrir une lettre ne fait qu'oter sa marque de neuve ; prendre le
   * colis le pose au DEPOT, et c'est la regle qui refuse si le depot est plein. */
  if (d.quoi === 'lettre') {
    return rendu(ctx.djLettreOuvre ? ctx.djLettreOuvre(sauve, +d.i || 0) : false);
  }
  if (d.quoi === 'colis') {
    return rendu(ctx.djColisPrend ? ctx.djColisPrend(sauve, +d.i || 0) : false);
  }
  if (d.quoi === 'mission') {
    const t = ctx.djMissionsEtal ? ctx.djMissionsEtal(sauve) : [];
    const m = t[Math.max(0, Math.min(t.length - 1, +d.i || 0))];
    return rendu(m ? ctx.djMissionPrend(sauve, m) : false);
  }
  return rendu(false);
}

/**
 * LE TOUR. `djResout` de l'ecran, mot pour mot : on resout, on franchit les marches,
 * on conclut. `e.bat` repart d'ICI et non de l'instant ou l'on a choisi : un tour resolu
 * tard rognerait le suivant, et en ligne c'est ce battement-la qui donne le rythme.
 */
function resout(ctx, e) {
  if (!e || e.fini) return;
  ctx.DJ = e;
  ctx.djPas(e);
  e.bat = Date.now();
  if (e.descend && e.dernier && e.etage >= e.dernier) {
    e.fini = 'gagne';
    ctx.djDit(e, 'Vous remontez à l\'air libre : le donjon est bouclé !', 'bien');
    ctx.djSolde(e, true);
  } else if (e.descend) ctx.djPose(e, e.etage + 1);
  if (e.fini === 'perdu') ctx.djDit(e, 'Votre équipe est tombée.', 'mal');
}

/** Le heros d'un joueur, ou `null` s'il n'est plus de ce monde. */
function heros(e, n) {
  return (e.acteurs || []).find((a) => a.k === 'joueur' && a.joueur === n) || null;
}

/**
 * UNE INTENTION. On la note, sans plus : c'est `djPret` qui decide quand le monde
 * avance, exactement comme dans la page. Un choix peut etre reecrit tant que l'autre
 * n'a pas repondu — ce n'est pas un engagement, c'est une intention.
 *
 * Rend `true` si le tour est parti, pour que l'appelant sache s'il doit diffuser.
 */
function choisit(ctx, e, n, choix) {
  if (!e || e.fini) return false;
  ctx.DJ = e;
  const a = heros(e, n);
  if (!a || a.pv <= 0) return false;
  a.choix = propre(choix, a, ctx.DJ_SAC_CASES);
  /* AU VILLAGE, LE PAS PART SANS ATTENDRE DE BATTEMENT — mais pas plus vite que la
   * CADENCE du bourg (`djVilleDu`, 400 ms). Il partait sur-le-champ, et le bourg n'avait
   * donc plus aucune limite de vitesse depuis qu'on y a coupe le battement. Un choix pose
   * trop tot n'est pas perdu : l'horloge du village (`villeVie`, toutes les 400 ms) le
   * fait partir a l'heure. */
  if (e.ville) {
    if (!ctx.djVilleDu(e, Date.now())) return false;
    resout(ctx, e);
    return true;
  }
  // EN LIVE, C'EST L'HORLOGE QUI TRANCHE — y compris quand tout le monde a choisi :
  // elle attend le plancher, sinon deux joueurs rapides feraient tourner le donjon a la
  // vitesse du reseau, soit dix tours par seconde. Voir `bin/duo.js`.
  if (e.duoLive) return false;
  if (!ctx.djPret(e)) return false;
  resout(ctx, e);
  return true;
}

/**
 * CE QU'ON ACCEPTE D'UN CLIENT. Un ecran distant est un inconnu : il envoie ce qu'il
 * veut. On ne lit donc que les formes qui existent, et l'indice d'attaque est
 * borne au repertoire reel — sans quoi `a.moves[12]` rendrait `undefined` et le tour
 * mourrait dans les regles, en emportant la partie des DEUX joueurs.
 *
 * ET CETTE LISTE BLANCHE EST CE QUI A TUE LE SAC EN LIGNE. `djPas` connait QUATRE
 * choix — `pas`, `attaque`, `objet`, `vendre` — et les regles le disent noir sur blanc
 * (« utiliser un objet est un choix comme un autre, et c'est ce qui le fait marcher en
 * ligne sans une ligne de reseau en plus »). Mais tout ce qui n'etait pas nomme ICI
 * retombait sur `attend` : le sac se REMPLISSAIT en ligne (`djRamasse` tourne dans
 * l'arbitre) et rien ne pouvait en sortir. Mesure : une Baie Oran croquee au tour 1,
 * PV inchanges, objet toujours en case 1 ; une ceinture equipee, `a.tenu` undefined ;
 * une revente au comptoir, zero P. Les objectifs 2, 3 et 6 etaient donc morts en ligne
 * sans qu'une seule regle soit fausse. Une liste blanche doit s'allonger avec ce qu'elle
 * garde.
 */
function propre(choix, a, cases) {
  const c = choix || {};
  if (c.t === 'attaque') {
    const i = Math.max(0, Math.min((a.moves || []).length - 1, Math.floor(+c.i || 0)));
    return (a.moves || []).length ? { t: 'attaque', i } : { t: 'attend' };
  }
  /* LE SAC : UTILISER, EQUIPER, VENDRE. La case est bornee au sac, comme l'attaque au
   * repertoire — `djUtilise` et `djVend` se defendent deja d'une case vide, mais un
   * indice negatif arriverait a `splice`, qui compte alors depuis la FIN et croquerait
   * la mauvaise baie. `djAuComptoir` reste le seul juge de la revente : c'est une regle,
   * elle ne se verifie pas ici. */
  if (c.t === 'objet' || c.t === 'vendre' || c.t === 'jette') {
    const haut = Math.max(0, (cases || 8) - 1);
    const d = { t: c.t, i: Math.max(0, Math.min(haut, Math.floor(+c.i || 0))) };
    /* POUR QUI : le sac est d'equipe, et un objet tenu n'a de sens que sur quelqu'un. On
     * borne a 1 ou 2 — `djPourQui` cherche ce numero parmi les heros VIVANTS et retombe
     * sur celui qui ouvre s'il ne le trouve pas, donc un numero farfelu ne peut rien
     * faire de pire que soigner le bon joueur. */
    if (c.t === 'objet' && (+c.pour === 1 || +c.pour === 2)) d.pour = +c.pour;
    return d;
  }
  /* LA SUPER CAPACITE (objectif 46). Elle ne porte RIEN — pas de case, pas de cible, pas
   * de numero : l'objet equipe dit tout, et c'est `djSuper` qui verifie le contrat. Une
   * liste blanche doit s'allonger avec ce qu'elle garde, et celle-ci a deja laisse le sac
   * mort en ligne une fois. */
  if (c.t === 'super') return { t: 'super' };
  if (c.t === 'pas') {
    const dx = Math.max(-1, Math.min(1, Math.round(+c.dx || 0)));
    const dy = Math.max(-1, Math.min(1, Math.round(+c.dy || 0)));
    if (!dx && !dy) return { t: 'attend' };
    return { t: 'pas', dx, dy };
  }
  return { t: 'attend' };
}

/**
 * LE BATTEMENT — LE MODE LIVE, COTE SERVEUR.
 *
 * En tour par tour, le monde attend que tout le monde ait choisi. En live, c'est
 * l'HORLOGE qui tranche : au bout du battement le tour part, et ce qui n'a pas ete
 * choisi devient une attente — ne rien faire est un choix, et c'est celui qu'on a fait
 * en ne touchant a rien.
 *
 * C'est le mode par defaut en ligne, et pour une raison qui n'existe qu'ici : a deux
 * ecrans, le tour par tour strict donne a chacun le pouvoir d'arreter le jeu de
 * l'autre. Une seconde d'hesitation en face, et l'on regarde un donjon immobile. Le
 * battement rend au jeu son rythme — celui des jeux dont il vient, ou le monde avance
 * pendant qu'on reflechit.
 *
 * Le delai est celui du jeu local (`djLiveDelai`) : une demi-seconde au calme, deux
 * secondes des qu'un ennemi approche.
 */
function delaiLive(ctx, e) {
  if (!e) return 500;
  ctx.DJ = e;
  return ctx.djLiveDelai(e);
}

/**
 * LE PLANCHER — ce qu'un tour dure au plus court, quand tout le monde a deja choisi.
 *
 * Le battement seul rendait le jeu en ligne plus LENT que le meme jeu joue ici : en
 * local, stylet maintenu, un tour dure 400 ms au calme (`DJ_PAS_CALME`) et part des que
 * les deux ont choisi. En ligne, il attendait le battement — 500 ms au calme, deux
 * secondes en combat — meme quand plus personne n'avait rien a decider. Vingt-cinq pour
 * cent de plus a chaque pas, et trente-trois en combat : ca se sent.
 *
 * Deux regles au lieu d'une, donc : le tour part quand TOUT LE MONDE a choisi ET que le
 * plancher est passe, ou au battement si quelqu'un hesite encore. Le plancher est celui
 * du jeu local, au millieme pres — un tour de combat doit toujours contenir ses coups
 * (`DJ_ATTENTE + DJ_ELAN <= DJ_PAS_COMBAT`).
 */
function plancher(ctx, e) {
  if (!e) return 400;
  ctx.DJ = e;
  return ctx.djPlancher(e);
}

/** Tous les joueurs PRESENTS ont-ils choisi ? Les absents ne comptent pas : leur heros
 *  est tenu par la machine, et on ne va pas attendre quelqu'un qui n'est plus la. */
function pretsSauf(e, absents) {
  if (!e) return false;
  const loin = new Set(absents || []);
  /* LES TROIS PLACES, TOUJOURS — et ce n'est pas un piege a tour bloque. Un siege que
   * personne ne tient est dans `absents` (le salon le sait : il tient la liste des
   * connectes), donc `loin.has(n)` repond pour lui ; et s'il n'y a pas de heros a cette
   * place, `!a` repond aussi. Avant, la troisieme ne comptait que si un drapeau
   * (`e.trio`) l'avait declaree ouverte, et c'est ce drapeau qu'on a supprime. */
  return [1, 2, 3].every((n) => {
    const a = heros(e, n);
    return !a || a.pv <= 0 || loin.has(n) || !!a.choix;
  });
}

/**
 * LA SCENE AVANCE MEME SANS ECRAN. Le salon ne dessine rien : si personne ne faisait
 * tourner l'horloge de l'evolution, l'espece ne basculerait jamais cote arbitre et le
 * monde resterait gele pour l'eternite. Rend `true` quand quelque chose a change — il
 * faut alors diffuser, c'est le moment ou le Pokemon change sous les yeux.
 */
function evolue(ctx, e, maintenant) {
  if (!e || (!e.evo && !e.oubli && !e.bulle)) return false;
  ctx.DJ = e;
  const t = maintenant || Date.now();
  /* LA QUESTION « LAQUELLE OUBLIER ? » A LA MEME HORLOGE, et c'est ici qu'elle doit
   * tourner : le gel n'est acceptable que parce qu'il FINIT tout seul. Si le joueur
   * concerne a pose sa tablette, l'autre regarderait sinon un donjon arrete pour de
   * bon. Les deux avancent dans le meme appel — une scene d'evolution peut attendre
   * derriere une question, `djEvoAvance` s'en occupe. */
  const q = ctx.djOubliAvance(e, t);
  const v = ctx.djEvoAvance(e, t);
  /* ET LE DIALOGUE A LA MEME HORLOGE. Un texte dont personne ne tourne la page arrete le
   * donjon pour de bon — le gel n'est acceptable que parce qu'il finit tout seul, et
   * c'est ici qu'il finit quand les deux ecrans sont fermes. */
  const d = ctx.djBulleAvance ? ctx.djBulleAvance(e, t) : false;
  return q || v || d;
}

/** Le monde est-il arrete par une ceremonie — ou par une question ? */
function gele(ctx, e) { return !!(e && (e.evo || e.oubli || e.bulle)); }

/**
 * LE DIALOGUE. Ce n'est pas un choix de tour — ca ne consomme rien, ca ne fait partir
 * personne, et ca marche precisement quand le monde est GELE.
 *
 * TOURNER LA PAGE N'APPARTIENT A PERSONNE : le premier qui tape le fait pour les deux,
 * exactement comme la ceremonie d'evolution, et pour la meme raison — c'est un seul
 * monde qui repart. REPONDRE, si : `djBulleRepond` reverifie la place contre la question,
 * et c'est la que ca compte, un client bavard ne tranche pas l'histoire de l'autre.
 */
function bulle(ctx, e, n, d) {
  if (!e) return false;
  ctx.DJ = e;
  const j = +n === 2 ? 2 : 1;
  if (d && d.vise) return ctx.djBulleVise(e, j, +d.i);
  if (d && d.rep) return ctx.djBulleRepond(e, j, +d.i);
  return ctx.djBullePasse(e);
}

/**
 * RANGER SES ATTAQUES. Ce n'est pas un choix de tour : ca ne consomme rien, ca ne fait
 * partir personne, et ca peut arriver pendant que le monde est gele — c'est meme le cas
 * de la reponse a « laquelle oublier ? ». D'ou une operation a part, et non un `choix`.
 *
 * LE NUMERO DE PLACE VIENT DU SALON, PAS DU CLIENT : `djOubliRepond` le reverifie contre
 * la question en cours, et l'ordre comme la coupure ne s'appliquent qu'au heros de cette
 * place-la. Un client bavard ne range pas le repertoire de l'autre.
 */
function attaques(ctx, e, n, d) {
  if (!e || !d) return false;
  ctx.DJ = e;
  const j = +n === 2 ? 2 : 1;
  if (d.quoi === 'oubli') return ctx.djOubliRepond(e, j, +d.i);
  const a = heros(e, j);
  if (!a) return false;
  if (d.quoi === 'ordre') return ctx.djMoveEchange(a, +d.i, +d.k);
  if (d.quoi === 'coupe') return ctx.djMoveCoupe(a, +d.i, +d.on ? 1 : 0);
  return false;
}

/**
 * Le battement tombe. Les joueurs PRESENTS qui n'ont rien choisi attendent ; les
 * ABSENTS, eux, sont tenus par la machine — c'est la meme distinction qu'en solo, ou le
 * second heros suit sans qu'on s'en occupe.
 */
function bat(ctx, e, absents) {
  if (!e || e.fini) return false;
  ctx.DJ = e;
  const loin = new Set(absents || []);
  [1, 2].forEach((n) => {
    const a = heros(e, n);
    if (!a || a.pv <= 0 || a.choix) return;
    a.choix = loin.has(n) ? ctx.djPartenaire(e, a) : { t: 'attend' };
  });
  resout(ctx, e);
  return true;
}

/**
 * LE JOUEUR ABSENT. Personne ne doit attendre un ami parti se faire un cafe : au bout
 * d'un delai, son heros repasse a la machine — et c'est exactement ce que le jeu fait
 * deja quand on joue seul (`djPartenaire`). Rien a inventer, rien a expliquer au
 * joueur : son Pokemon continue de le suivre, et il reprend la main des qu'il revient.
 */
function comble(ctx, e, absents) {
  if (!e || e.fini) return false;
  ctx.DJ = e;
  let pose = false;
  for (const n of absents) {
    const a = heros(e, n);
    if (!a || a.pv <= 0 || a.choix) continue;
    a.choix = ctx.djPartenaire(e, a);
    pose = true;
  }
  if (!pose || !ctx.djPret(e)) return false;
  resout(ctx, e);
  return true;
}

/**
 * L'ETAT QUI PART SUR LE RESEAU.
 *
 * Deux poids tres differents, d'ou deux bulletins :
 *   — la CARTE ne change pas de tout un etage. 46 x 34 cases tiennent en 1 564 octets,
 *     soit deux kilo-octets en base64 : on l'envoie a l'arrivee, et plus jamais.
 *   — le reste (qui est ou, les PV, le journal) fait quelques centaines d'octets et
 *     part a chaque tour.
 *
 * `mur` et `vu` sont des `Uint8Array` : `JSON.stringify` en ferait des objets
 * `{"0":1,"1":1,…}` de 40 ko. Base64 les rend tels quels, et le client les relit d'une
 * ligne.
 */
/** Les pieges qu'on a DECOUVERTS, ou `null` s'il n'y en a aucun — un objet vide par
 *  tour ne dirait rien et couterait sa place. */
function piegesVus(e) {
  const t = e.pieges || {};
  let out = null;
  for (const k of Object.keys(t)) {
    if (!t[k] || t[k].vu !== 2) continue;
    out = out || {};
    out[k] = { t: t[k].t, vu: 2 };
  }
  return out;
}

function etat(e, complet, sauve) {
  if (!e) return null;
  const b = {
    etage: e.etage, tour: e.tour, palier: e.palier, dernier: e.dernier,
    fini: e.fini || '', descend: !!e.descend, biome: e.biome || '',
    escalier: e.escalier, journal: (e.journal || []).slice(-40),
    // Les traits manquaient : un tir de plus d'une case pose un trait du tireur a sa
    // cible, et sans lui l'impact eclot a six cases sans qu'on sache d'ou il vient.
    flottants: vieillit(e.flottants), coups: vieillit(e.coups), traits: vieillit(e.traits),
    acteurs: (e.acteurs || []).map(acteur),
    /* LE SAC ET LE SOL PARTENT A CHAQUE TOUR, et non dans le bulletin complet. Ils
     * bougent : on ramasse, on croque, un Orbe de Rappel vide une case. Les envoyer
     * avec la carte les figerait a l'etat de l'arrivee — l'ami verrait un sac qui ne se
     * remplit jamais et des objets encore au sol sous les pieds de l'equipe.
     * Ca ne coute presque rien : huit cases et trois ou quatre objets poses. */
    sac: e.sac || [],
    sol: e.sol || {},
    // L'ARGENT ET LES TAS bougent comme le sac : on ramasse, on paie, on vole. La
    // BOUTIQUE, elle, ne change qu'une fois — quand Kecleon se fache — mais ce
    // changement-la doit arriver AU TOUR OU IL SE PRODUIT, pas au prochain etage.
    argent: e.argent || 0,
    sous: e.sous || {},
    boutique: e.boutique || null,
    /* LES MISSIONS PARTENT A CHAQUE TOUR (objectif 8) : l'avancement BOUGE — une tete
     * comptee, un objet ramasse, un perdu qui se met a suivre. Il n'y a pas de hub en
     * ligne, donc la liste est vide aujourd'hui ; elle voyage quand meme, parce que la
     * condition de reussite est une regle et qu'elle tourne DEJA dans le salon. Trois
     * petits objets : ca ne coute rien, et l'oublier couterait une demi-journee le jour
     * ou les missions passeront en ligne. */
    missions: e.missions || [],
    // `revele` est le drapeau de l'Orbe de Vision. `vu` ne traverse jamais le reseau
    // (voir plus bas) : c'est donc par ce booleen que l'etage se decouvre chez l'ami.
    revele: !!e.revele,
    /* ET `murTombe` CELUI DU BULDIZORBE, pour exactement la meme raison : la carte ne
     * part qu'avec l'etage (bulletin complet, plus bas), or cet orbe-la la REECRIT en
     * plein milieu. Renvoyer la carte entiere a chaque tour pour un orbe qu'on joue une
     * fois par descente couterait deux kilo-octets par tour toute la partie ; un booleen
     * suffit, puisque `djMursTombent` est pure et idempotente — le client refait la meme
     * demolition chez lui et tombe sur le meme etage, au mur pres. */
    murTombe: !!e.murTombe,
    // `vu` NE PART PAS. Le champ de vision n'est rempli que par le DESSIN — une seule
    // ligne, dans `djVueRend` — et le salon ne dessine jamais : le sien reste vide a
    // jamais. L'envoyer effacait, a chaque tour, la carte que le client venait de
    // decouvrir en dessinant : la mini-carte se remplissait pendant 400 ms puis
    // repartait a zero, et l'exploration ne se voyait jamais.
    //
    // C'est aussi une donnee d'ECRAN, comme la coupure : on decouvre ce qui est a
    // l'affiche, donc plus vite sur une grande dalle que dans une fenetre d'arcade.
    // Chacun garde donc la sienne. Economie au passage : deux kilo-octets par tour,
    // soit pres de la moitie du bulletin.
  };
  /* LES PIEGES SE REVELENT EN COURS D'ETAGE, ET LE BULLETIN COMPLET NE PEUT PAS LE DIRE.
   * `e.pieges` partait a l'arrivee et plus jamais — ce qui etait juste sur le papier (la
   * liste ne change pas) et faux a l'ecran : un piege ne se DESSINE qu'une fois
   * declenche (`p.vu === 2`, la seule valeur que le rendu regarde), et il passe de 0 a 2
   * dans `djDeclenche`, donc toujours APRES le bulletin complet. En ligne, aucun piege
   * n'est jamais apparu sur la carte : on marchait dessus, le journal le nommait, et la
   * case restait vierge — y compris pour celui qui l'avait pris. On envoie donc a chaque
   * tour ceux qui sont DECOUVERTS, et eux seuls : une demi-douzaine de cases par etage,
   * le prix d'une ligne de journal. */
  const revel = piegesVus(e);
  if (revel) b.pieges = revel;
  if (complet) {
    b.carte = {
      w: e.carte.w, h: e.carte.h, salles: e.carte.salles, mur: b64(e.carte.mur),
    };
    b.pieges = e.pieges || {};
    b.feux = e.feux || [];
    // `liquide` est un Set de cases « x,y » — JSON n'en fait rien du tout (`{}`), et le
    // client se retrouvait avec une mare invisible sur laquelle il marchait quand meme.
    b.liquide = e.liquide ? Array.from(e.liquide) : [];
    b.salleMonstre = e.salleMonstre || null;
    /* LA METEO VOYAGE AVEC L'ETAGE, jamais a chaque tour : elle est tiree a la pose et
     * ne bouge plus. Dans le bulletin de tour, elle couterait sa place pour rien. */
    b.meteo = e.meteo || '';
    /* ET LE DECOR DU BOURG, EN UN SEUL CHAMP. Il est pose par `djVillePose` et ne bouge
     * plus — donc il voyage avec la carte, comme la mare et la meteo.
     *
     * CE CHAMP-LA N'EST PAS UNE LISTE DE CHAMPS, ET C'EST LE POINT. Trois fois le bourg a
     * gagne du decor (la terre battue, les panneaux, les portes et les lits, puis les
     * maisons) et trois fois il a fallu y penser ICI, dans un fichier qui n'est pas celui
     * ou le decor nait — trois fois on ne l'a pas fait, et l'ami s'est promene sur une
     * dalle grise pendant qu'on visitait un village. Les regles emballent
     * (`djVilleEmballe`), l'ecran de l'ami deballe avec la meme fonction, et le salon n'a
     * plus rien a savoir du village. */
    b.villePaquet = e.villePaquet || null;
  }
  // Le boss porte le bandeau du haut : il doit partir a CHAQUE tour, sa barre de vie
  // descend pendant qu'on le frappe.
  b.boss = e.boss ? { nom: e.boss.nom, pv: e.boss.pv, pvMax: e.boss.pvMax } : null;
  // `coupe` NE PART PAS. La coupure de l'ecran est une decision du RENDU, pas de
  // l'arbitre : elle depend de la largeur de la dalle, et l'iPad du joueur 1 n'a pas la
  // meme que le PC du joueur 2 — chacun doit donc la prendre chez lui. L'envoyer avait
  // un effet plus vicieux que faux : `djSepare` garde une HYSTERESIS (il faut 10 cases
  // pour couper, mais on reste coupe jusqu'a 8), et le bulletin remettait cette memoire
  // a zero a chaque tour. Le joueur 1 restait donc coupe la ou le joueur 2 revenait en
  // vue unique, et entre neuf et sept cases son ecran clignotait.
  // LE RYTHME VOYAGE AVEC L'ETAT. Le client ne sait pas quand le battement est parti —
  // et les deux horloges ne sont pas a la meme heure. On envoie donc ce qui RESTE, en
  // millisecondes : chacun remplit sa jauge a partir de la, sans avoir a s'accorder.
  // CE QUE LA DESCENTE A LAISSE. `djSolde` le pose dans `e.gains` a la seconde ou elle
  // se conclut : les niveaux ecrits, les recrues gardees, le palier suivant. Il ne part
  // qu'a la fin — c'est le seul moment ou il existe — et l'ecran de fin en fait sa
  // liste. Une descente perdue en a un, vide : c'est justement ce qu'on veut dire.
  if (e.fini) {
    b.gains = e.gains || { niveaux: [], recrues: [], palier: 0 };
    if (sauve) b.sauve = sauve;
  } else if (complet && sauve) b.sauve = sauve;
  /* LA SCENE D'EVOLUTION VOYAGE, et en AGE comme tout ce qui s'anime : elle dure cinq
   * secondes et demie, et une horloge decalee la ferait commencer au milieu chez l'ami.
   * Il la voit meme quand c'est le Pokemon de l'autre : le monde est arrete pour tout le
   * monde, il faut bien que quelque chose l'explique. */
  b.evo = e.evo ? {
    joueur: e.evo.joueur, nom0: e.evo.nom0, nom1: e.evo.nom1,
    num0: e.evo.num0, forme0: e.evo.forme0, num1: e.evo.num1, forme1: e.evo.forme1,
    shiny: !!e.evo.shiny, age: age(e.evo.t0),
  } : null;
  /* LA QUESTION VOYAGE, EN AGE COMME TOUT LE RESTE. Elle ne s'ouvre que chez le joueur
   * concerne (`djMovVeille` le decide sur `joueur`), mais elle part aux DEUX : chez
   * l'autre, c'est ce qui explique que le donjon soit arrete, et le compte a rebours dit
   * combien de temps encore. */
  b.oubli = e.oubli ? {
    joueur: e.oubli.joueur, nom: e.oubli.nom, neuve: e.oubli.neuve, age: age(e.oubli.t0),
  } : null;
  /* LA BULLE VOYAGE EN ENTIER, et en AGE comme le reste. Elle part a chaque tour parce
   * qu'elle BOUGE — la page tourne, le curseur de la question se deplace — et aux DEUX
   * ecrans, meme quand la question n'appartient qu'a l'un : chez l'autre, c'est ce qui
   * explique que le donjon soit arrete. Les pages sont copiees telles quelles : un
   * dialogue, c'est deux ou trois phrases, pas un chapitre. */
  b.bulle = e.bulle ? {
    id: e.bulle.id, nom: e.bulle.nom, num: e.bulle.num, forme: e.bulle.forme,
    shiny: e.bulle.shiny, pages: e.bulle.pages, page: e.bulle.page,
    choix: e.bulle.choix, age: age(e.bulle.t0),
  } : null;
  /* LE BOURG VOYAGE COMME UN ETAGE, parce que c'en est un : la carte, les acteurs et le
   * decor partent deja par les champs ordinaires. Il ne reste que les deux drapeaux qui
   * le distinguent — `ville` (pas d'escalier, pas d'ennemis, donc pas de bandeau
   * « étage N ») et le COMPTOIR ouvert, qui dit a chacun s'il doit lever sa fenetre. */
  /* LA TROISIEME PLACE ET LA PAUSE. Deux drapeaux, et ils doivent partir a CHAQUE tour :
   * la place s'ouvre au milieu d'une descente, et la pause tombe a la seconde ou le
   * renfort arrive. Oublies, un ecran continuerait de proposer ses quatre attaques sur un
   * monde arrete — et l'on ne saurait pas pourquoi plus rien ne bouge. */
  b.ville = e.ville ? 1 : 0;
  /* LE LIEU ET L'HEURE VOYAGENT AVEC LA VILLE. L'ami doit se retrouver dans la MEME piece
   * que nous — la carte part deja dans le bulletin complet, mais c'est le nom du lieu qui
   * dit a son ecran ou il est (le bandeau, la lumiere du soir, le dehors). Trois champs de
   * rien du tout, et sans eux une porte franchie chez l'un laisse l'autre dans le noir. */
  b.lieu = e.lieu || '';
  b.lieuNom = e.lieuNom || '';
  b.dehors = e.dehors ? 1 : 0;
  b.heure = e.heure || 'jour';
  /* L'ARENE ET SON COFFRE. `arene` dit que l'etage n'en est pas un — une salle, un
   * gardien, pas d'escalier — et le COFFRE est la sortie : il faut qu'il parte a chaque
   * tour, puisqu'il nait au milieu d'un combat (le gardien tombe) et disparait au geste
   * suivant (on marche dedans). Oublie, l'ami aurait vu son coequipier s'arreter sur une
   * case vide et la descente se conclure sans raison. */
  b.arene = e.arene ? 1 : 0;
  b.coffre = e.coffre ? { x: e.coffre.x, y: e.coffre.y, pris: e.coffre.pris ? 1 : 0 } : null;
  b.comptoir = e.comptoir ? {
    quoi: e.comptoir.quoi, joueur: e.comptoir.joueur, nom: e.comptoir.nom,
    num: e.comptoir.num, age: age(e.comptoir.t0),
  } : null;
  b.live = !!(e.duoLive);
  b.delai = e.duoDelai || 0;
  // LA DUREE DU DERNIER TOUR, mesuree. Le battement n'est qu'un plafond : quand les deux
  // joueurs vont vite, le tour part au plancher et l'animation doit se caler sur CE
  // temps-la — un glissement de 410 ms dans un tour de 400 deborde sur le suivant.
  b.dure = e.duoDure || 0;
  // `e.bat` est pose par `resout` a chaque tour : c'est l'instant ou le battement
  // repart, et c'est deja ce que le jeu local utilise pour remplir sa jauge.
  b.reste = (e.duoLive && e.bat) ? Math.max(0, (e.bat + (e.duoDelai || 0)) - Date.now()) : 0;
  return b;
}

/**
 * AUCUN INSTANT NE TRAVERSE LE RESEAU — que des AGES.
 *
 * C'est le piege qui a coute le plus cher de tout le jeu a deux. Les regles datent
 * chaque animation sur l'horloge de la machine qui les execute : `a.at` pour le pas,
 * `a.touche` pour l'encaissement, `t0` pour les coups, les traits et les degats qui
 * montent. Envoyes tels quels, ces instants arrivent sur une horloge QUI N'EST PAS LA
 * MEME — et `djOu` compare `Date.now()` a un temps venu d'ailleurs.
 *
 * Ce que ca donnait a l'ecran du joueur 2, exactement : le personnage se TELEPORTE a
 * l'arrivee (l'age calcule tombe hors de la fenetre d'animation), puis REVIENT au
 * depart quand l'horloge locale rattrape enfin l'instant annonce, et alors seulement le
 * glissement se joue. Trois mouvements pour un pas.
 *
 * On envoie donc « il y a tant de millisecondes », et le client repose l'instant sur
 * SON horloge en arrivant. Aucune synchronisation a tenir, aucune derive a corriger.
 */
function age(t) {
  return typeof t === 'number' && t > 0 ? Date.now() - t : null;
}

/* CE QUI N'EST PAS ENCORE ARRIVE A UN AGE NEGATIF, et le `Math.max(0, …)` qui etait ici
 * l'ecrasait. La moitie des animations du jeu sont datees DANS LE FUTUR : les regles
 * posent le nombre de degats, l'eclair de l'impact et le flash de l'encaissement a
 * `Date.now() + e.retard + DJ_ELAN`, pour qu'ils tombent quand le coup porte et pas
 * quand il part (`djFlotte`, `a.touche`), et le dessin les saute tant que `age < 0`.
 * Ramenes a zero par le reseau, ils arrivaient chez l'ami TOUS EN MEME TEMPS, a
 * l'instant du bulletin : le « −40 » montait avant l'elan, la cible clignotait avant
 * d'etre touchee, et un tour de combat se lisait comme un seul paquet. Un age negatif
 * traverse `JSON` comme un autre, et `duoApplique` le repose tel quel. */

/**
 * LES ANIMATIONS D'UN TOUR, RE-DATEES EN AGES — et BORNEES A CELLES QUI VIVENT ENCORE.
 *
 * Les trois listes ne sont vidées qu'a l'arrivee d'un etage (`djPose`) : en local c'est
 * de la memoire, en ligne c'etait le bulletin qui grossissait. Trois cents tours sur un
 * etage de combat, et chaque tour reexpediait les huit cents coups, traits et nombres de
 * l'etage entier — dont le plus recent est le seul que le dessin regarde (il saute tout
 * ce qui a plus de `DJ_ELAN`, soit un demi-tour). On ne garde donc que la fenetre
 * utile : ce qui est encore a venir, et ce qui a moins de deux secondes.
 */
const ANIM_VIE = 2000;

function vieillit(liste) {
  const t = Date.now();
  const out = [];
  (liste || []).forEach((o) => {
    if (typeof o.t0 === 'number' && o.t0 > 0 && t - o.t0 > ANIM_VIE) return;
    const c = Object.assign({}, o);
    c.age = age(o.t0);
    delete c.t0;
    out.push(c);
  });
  return out;
}

/** Un acteur, sans ce qui ne regarde que le dessin local (phase, images). */
function acteur(a) {
  return {
    k: a.k, joueur: a.joueur || 0, espece: a.espece, nom: a.nom, num: a.num,
    // QUI DORT ET QUI A ETE REVEILLE. Sans ces deux drapeaux, l'ecran de l'ami dessinait
    // le dormeur du donjon comme un ennemi ordinaire (il en a le `k`) et le troisieme de
    // l'equipe a la couleur du second : `djTeinte` et `djTrioRend` les lisent tous deux.
    dormeur: !!a.dormeur, recrue: !!a.recrue, boss: !!a.boss, marchand: !!a.marchand,
    /* ET QUI TIENT UN COMPTOIR AU BOURG. Le bulletin nomme ses champs un par un : sans
     * cette ligne, Kecleon et Kangaskhan arrivaient chez l'ami comme deux Pokemon
     * ordinaires sur une place — `djNeutre` les aurait rendus frappables, et rien ne
     * disait a quoi ils servent. */
    pnj: a.pnj || '',
    // LE POKEMON PERDU D'UNE MISSION (objectif 8). Il a le `dormeur` d'un neutre, donc la
    // bonne teinte — mais c'est ce champ-la qui lui donne son « ? » au lieu des « z », et
    // `djMissionFinie` s'en sert pour savoir qu'il est ressorti avec l'equipe.
    perdu: a.perdu || '', garde: !!a.garde,
    // LA COULEUR VOYAGE. Le bulletin nomme ses champs un par un : sans cette ligne,
    // l'ecran de l'ami dessinerait la planche ordinaire d'un Pokemon chromatique — et
    // c'est justement le seul de la descente qu'il faut voir.
    forme: a.forme || '', shiny: !!a.shiny, types: a.types, niveau: a.niveau, xp: a.xp || 0,
    // LE TALENT VOYAGE (objectif 14). Il ne change jamais, mais le bulletin nomme ses
    // champs un par un : sans cette ligne la fiche de l'ami afficherait « SANS TALENT »
    // sous un Salameche qui vient de frapper 50 % plus fort sous ses yeux.
    talent: a.talent || '',
    pv: a.pv, pvMax: a.pvMax, stats: a.stats, moves: a.moves,
    // CE QU'IL TIENT. Un objet tenu se VOIT — une icone a cote du portrait — et il
    // change les degats des deux cotes : il doit donc voyager avec son porteur.
    tenu: a.tenu || null,
    x: a.x, y: a.y, dir: a.dir || 0, dort: a.dort || 0,
    /* L'ELAN DU COUP — ET IL NE PARTAIT PAS. `djFrappe` pose deux champs sur le
     * frappeur : l'instant du coup (`frappeT`) et la direction dans laquelle il se jette
     * (`frappeD`), et le rendu en fait un elan qui MONTE puis REDESCEND sur quatre
     * dixiemes de seconde — « on voit partir le coup, on voit le contact, on voit
     * revenir ». Aucun des deux ne figurait au bulletin : chez l'ami, PERSONNE ne s'est
     * jamais jete sur personne de tout le jeu en ligne. Les coups se resumaient a un
     * rond qui s'ouvre et un nombre qui monte, sur des Pokemon immobiles — le combat
     * paraissait « plat » sans qu'on sache dire pourquoi.
     *
     * `frappeT` est un INSTANT, donc un age — et un age qui peut etre NEGATIF : les
     * coups d'un meme tour sont echelonnes (`e.retard`), et le rendu le dit noir sur
     * blanc (« `fage` peut etre negatif : celui-ci n'a peut-etre pas encore commence »).
     * C'est la seconde moitie de la meme correction. */
    frappeAge: age(a.frappeT), frappeD: a.frappeD === undefined ? undefined : a.frappeD,
    // LE STATUT VOYAGE. Le bulletin nomme ses champs un par un : sans cette ligne, l'ami
    // verrait ses PV descendre a chaque tour sans la moindre pastille pour le dire.
    statut: a.statut ? { t: a.statut.t, reste: a.statut.reste } : null,
    /* LES CRANS DE STATS AUSSI, et pour une raison de plus que le statut : ils CHANGENT
     * LES DEGATS des deux cotes. Un objet nu de cinq nombres au plus — il traverse
     * `JSON.stringify` tel quel, contrairement a un `Set`. Copie et non passee par
     * reference : le bulletin ne doit pas etre une fenetre sur l'etat de l'arbitre. */
    crans: a.crans ? Object.assign({}, a.crans) : null,
    // le choix DEJA POSE se voit a l'ecran (la carte passe en « PRET ») : c'est le
    // seul moyen pour chacun de savoir que l'autre a joue et qu'on attend soi-meme.
    choix: a.choix ? { t: a.choix.t } : null,
    // `ax`/`ay` sont la case de DEPART du pas : ce sont des coordonnees, elles
    // voyagent telles quelles. `at` et `touche`, eux, sont des instants — donc des ages.
    ax: a.ax === undefined ? undefined : a.ax, ay: a.ay === undefined ? undefined : a.ay,
    atAge: age(a.at), toucheAge: age(a.touche),
  };
}

function b64(u8) {
  if (!u8) return '';
  return Buffer.from(u8.buffer ? u8 : new Uint8Array(u8)).toString('base64');
}

/**
 * L'HORLOGE DU VILLAGE, COTE SALON. Rend `true` si un badaud a bouge — l'appelant
 * diffuse alors, et seulement alors.
 *
 * Elle existe ici parce que le salon TIENT LE MONDE quand on joue a deux : une vie de
 * village ecrite dans la page donnerait une place animee chez soi et morte chez l'ami,
 * et deux pages qui la pousseraient chacune de leur cote donneraient deux places
 * differentes. Une seule horloge, celle de l'arbitre.
 */
function villeVie(ctx, e) {
  if (!ctx || typeof ctx.djVilleVie !== 'function') return false;
  ctx.DJ = e;
  /* LE PAS EN ATTENTE PART A L'HEURE — l'autre moitie de la cadence du bourg. `choisit`
   * pose le choix et refuse de resoudre si les 400 ms ne sont pas echues ; sans cette
   * ligne, ce pas-la n'aurait jamais personne pour le faire partir, le village n'ayant
   * pas de battement. Cette horloge tourne justement toutes les 400 ms. */
  var parti = false;
  if (typeof ctx.djVilleDu === 'function' && ctx.djVilleDu(e, Date.now())) {
    resout(ctx, e);
    parti = true;
  }
  var vie = !!ctx.djVilleVie(e);
  /* ET L'HISTOIRE AVANCE ICI, exactement comme dans la veille de l'arcade
   * (`djVilleVeille`) : c'est la MEME fonction des deux cotes, et il n'y en a qu'une qui
   * tourne a la fois — l'arcade ne charge pas le salon, le salon ne charge pas
   * `donjon-ecran.js`. Un chapitre commence a deux se poursuit donc tout seul, et il
   * s'ecrit dans le MEME fichier que celui de l'arcade (`donjon-sauve.json`) : c'est ce
   * qui lie les deux cartouches sans une ligne de synchronisation.
   *
   * APRES `djVilleVie`, jamais avant : un pas en attente part au tour qui vient, et une
   * scene posee avant lui arreterait le monde sur un pas que les joueurs ont deja choisi.
   *
   * `ctx.DJ_SAUVE` est la sauvegarde branchee par `poseSauve` — la meme que celle que
   * lit `djSolde`. Pas de sauvegarde, pas de chapitre : une partie qui tournerait sans
   * progression ne doit pas se mettre a parler. */
  var scene = false;
  if (typeof ctx.djHistoireTic === 'function' && ctx.DJ_SAUVE) {
    scene = !!ctx.djHistoireTic(e, ctx.DJ_SAUVE);
  }
  return vie || parti || scene;
}

module.exports = {
  sauveNeuve, sauveLit, sauvePropre, sauveEcrit, poseSauve, resume, niveauDe, xpDe, shinyDe,
  movesDe,
  evolue, gele, attaques, bulle, bourg, hub, villeVie,
  charge, poseMonde, poseCourrier, poseApprend, poseChargeur, poseTenu, nouvelle, resout, choisit, comble, heros, etat, propre,
  delaiLive, plancher, pretsSauf, bat,
};
