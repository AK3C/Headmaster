'use strict';
/* ================================================================================
 * LA NOTE D'UN COUP — LES PASTILLES DE CHESS.COM, ET CE QU'ELLES DISENT.
 *
 * DEMANDE PAR ANTOINE (3 decembre 2026) : « pour chaque coup un icone a cote de la
 * piece jouee, style Brillant, Bon, pour savoir la qualite du coup, avec une
 * explication texte detaillee si je clique dessus ».
 *
 * CE FICHIER NE CONNAIT NI LE DOM NI LE DESSIN, et c'est volontaire : la pastille est
 * une DECISION (quelle classe pour ce coup ?) et un TEXTE (pourquoi ?), pas un rond
 * colore. Les deux se verifient alors dans Node, sans navigateur — `test/echecs-notes.js`
 * fait exactement ca. La page, elle, ne fait que poser le rond.
 *
 * TROIS CHOSES QU'IL FAUT COMPRENDRE AVANT D'Y TOUCHER :
 *
 * 1. LA PERTE SE LIT SUR UNE SEULE RECHERCHE (`ecIaRacine`), jamais sur deux. Le
 *    debrief d'avant soustrayait l'evaluation d'avant le coup et celle d'apres, chacune
 *    issue d'un appel different : les deux ne finissaient pas a la meme profondeur, et
 *    le MEME coup correct ressortait « imprecision » une fois sur quatre. Ici, tous les
 *    coups de la position sont mesures dans la meme recherche, a la meme profondeur :
 *    leurs scores se soustraient donc pour de vrai.
 *
 * 2. LA THEORIE PASSE AVANT LA MACHINE. Sur les dix premiers coups, un moteur a quatre
 *    plis prefere souvent autre chose qu'une ouverture jouee depuis deux siecles — il
 *    criait « imprecision » sur 1.e4 e5 2.Cf3 Cc6 3.Fb5, qui est l'espagnole. Un coup
 *    reconnu dans le livre est donc marque THEORIE et n'est pas note : c'est ce que fait
 *    chess.com, et c'est la seule facon de ne pas mentir au joueur.
 *
 * 3. BRILLANT N'EST PAS « TRES BON » : c'est un SACRIFICE QUI MARCHE. La difference ne
 *    se lit pas dans le score — un bon coup et un sacrifice brillant ont la meme perte
 *    nulle. Il faut compter le materiel APRES la riposte de l'adversaire
 *    (`ecIaSacrifie`) : donner une piece et garder l'avantage, c'est ca et rien d'autre.
 *    Sans ce calcul, « Brillant » devient un synonyme de « Meilleur coup » et ne veut
 *    plus rien dire.
 * ============================================================================== */

/* LES DIX CLASSES, DANS L'ORDRE DU MEILLEUR AU PIRE.
 *
 * LES COULEURS SONT CELLES DE CHESS.COM, relevees sur leur jeu de pastilles : le turquoise
 * du brillant, le bleu de la trouvaille, les trois verts qui se suivent, le brun du
 * livre, puis le jaune, l'orange et le rouge. Ce n'est pas un gout : ces dix teintes
 * sont APPRISES par quiconque a deja lu une analyse chez eux, et changer le rouge de la
 * gaffe pour un autre rouge coute une demi-seconde de lecture a chaque coup.
 *
 * `sym` est ce qui est ECRIT dans le rond. Les trois verts portent la meme coche et se
 * distinguent par la teinte et l'epaisseur (`gras`) — c'est aussi ce que fait chess.com,
 * et c'est defendable : le mot est ecrit a cote dans la liste des coups, le rond ne sert
 * qu'a reperer la ligne d'un coup d'oeil.
 *
 * `mine` dit si la classe merite qu'on s'arrete dessus : c'est elle qui decide des
 * pastilles qu'on compte dans le bilan de fin de partie et de celles qu'on souligne. */
var EC_CL = {
  brillant:    { mot: 'Brillant',          sym: '!!', coul: '#26c2a3', ordre: 1,  gras: 1, mine: 1 },
  trouvaille:  { mot: 'Trouvaille',        sym: '!',  coul: '#5c8bb6', ordre: 2,  gras: 1, mine: 1 },
  meilleur:    { mot: 'Meilleur coup',     sym: '✓',  coul: '#81b64c', ordre: 3,  gras: 1, mine: 0 },
  excellent:   { mot: 'Excellent',         sym: '✓',  coul: '#81b64c', ordre: 4,  gras: 0, mine: 0 },
  bon:         { mot: 'Bon',               sym: '✓',  coul: '#95b776', ordre: 5,  gras: 0, mine: 0 },
  theorie:     { mot: 'Théorie',           sym: '♟',  coul: '#a88865', ordre: 6,  gras: 0, mine: 0 },
  imprecision: { mot: 'Imprécision',       sym: '?!', coul: '#f7c631', ordre: 7,  gras: 0, mine: 1 },
  manquee:     { mot: 'Occasion manquée',  sym: '✗',  coul: '#ff7769', ordre: 8,  gras: 1, mine: 1 },
  erreur:      { mot: 'Erreur',            sym: '?',  coul: '#ffa459', ordre: 9,  gras: 1, mine: 1 },
  gaffe:       { mot: 'Gaffe',             sym: '??', coul: '#fa412d', ordre: 10, gras: 1, mine: 1 },
};

/* L'ORDRE D'AFFICHAGE DU BILAN, tire de la table : une seule liste a tenir a jour. */
var EC_CL_ORDRE = Object.keys(EC_CL).sort(function (a, b) {
  return EC_CL[a].ordre - EC_CL[b].ordre;
});

/* LES SEUILS, EN CENTIEMES DE PION. Ils ont une logique qu'on peut defendre devant un
 * joueur : un demi-pion lache est une imprecision, un pion et demi une erreur, trois
 * pions une piece donnee. Ce sont aussi, a peu de chose pres, ceux de chess.com.
 *
 * `sacrifice` est le materiel minimum pour qu'un sacrifice sain soit dit BRILLANT. A
 * 100 (un pion), tous les gambits d'ouverture devenaient brillants — un gambit est de
 * la theorie, pas un trait de genie. A 150, il faut au moins l'echange d'une piece
 * contre un pion, ce qui est bien l'idee. */
var EC_SEUIL = {
  excellent: 20, bon: 50, imprecision: 120, erreur: 300,
  sacrifice: 150, trouvaille: 120, gagnant: 250,
};

/* LE SCORE D'UN MAT, repris de `ia.js` : au-dela, le moteur annonce un mat et non une
 * evaluation. On ne peut pas lire `EC_IA_MAT` ici — ce fichier doit tourner seul. */
var EC_NOTE_MAT = 99000;

/* ----------------------------------------------------------------- LE LIVRE */

/* LES OUVERTURES CONNUES, en coups de case a case (`e2e4 e7e5 g1f3`).
 *
 * POURQUOI EN COORDONNEES ET PAS EN NOTATION FRANCAISE : `Cf3` depend de la position
 * (il y a parfois deux cavaliers qui peuvent y aller, et la notation gagne alors une
 * lettre), tandis que `g1f3` est le meme texte dans toutes les parties du monde. Un
 * livre indexe sur la notation rate une entree sur dix sans qu'on sache laquelle.
 *
 * CE LIVRE EST COURT EXPRES. Il ne sert pas a jouer — l'IA a son propre hasard
 * d'ouverture — mais a NOMMER ce qui se joue et a taire la note pendant ce temps. Vingt
 * lignes de theorie couvrent la quasi-totalite des parties entre amis ; au-dela, le
 * moteur a de nouveau raison. */
var EC_LIVRE = {
  /* ------------------------------------------------------------------ 1.e4 e5 */
  'e2e4': 'Ouverture du pion roi',
  'e2e4 e7e5': 'Partie ouverte',
  'e2e4 e7e5 g1f3': 'Partie du cavalier du roi',
  'e2e4 e7e5 g1f3 b8c6': 'Partie du cavalier du roi',
  'e2e4 e7e5 g1f3 b8c6 f1b5': 'Partie espagnole',
  'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6': 'Espagnole, d\u00e9fense Morphy',
  'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4': 'Espagnole, d\u00e9fense Morphy',
  'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6': 'Espagnole, variante d\u2019\u00e9change',
  'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6': 'Espagnole, d\u00e9fense berlinoise',
  'e2e4 e7e5 g1f3 b8c6 f1b5 f7f5': 'Espagnole, contre-attaque Schliemann',
  'e2e4 e7e5 g1f3 b8c6 f1c4': 'Partie italienne',
  'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5': 'Italienne, giuoco piano',
  'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3': 'Italienne, giuoco piano',
  'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4': 'Italienne, gambit Evans',
  'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6': 'D\u00e9fense des deux cavaliers',
  'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5': 'Deux cavaliers, attaque du cavalier',
  'e2e4 e7e5 g1f3 b8c6 d2d4': 'Partie \u00e9cossaise',
  'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4': '\u00c9cossaise',
  'e2e4 e7e5 g1f3 b8c6 b1c3': 'Partie des trois cavaliers',
  'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6': 'Partie des quatre cavaliers',
  'e2e4 e7e5 g1f3 b8c6 f1e2': 'Partie hongroise',
  'e2e4 e7e5 g1f3 g8f6': 'D\u00e9fense russe (Petrov)',
  'e2e4 e7e5 g1f3 d7d6': 'D\u00e9fense Philidor',
  'e2e4 e7e5 b1c3': 'Partie viennoise',
  'e2e4 e7e5 b1c3 g8f6': 'Viennoise',
  'e2e4 e7e5 f1c4': 'Partie du fou',
  'e2e4 e7e5 f2f4': 'Gambit du roi',
  'e2e4 e7e5 f2f4 e5f4': 'Gambit du roi accept\u00e9',
  'e2e4 e7e5 f2f4 f8c5': 'Gambit du roi refus\u00e9',
  'e2e4 e7e5 d2d4': 'Partie du centre',
  'e2e4 e7e5 d2d4 e5d4': 'Partie du centre',

  /* --------------------------------------------------------------- sicilienne */
  'e2e4 c7c5': 'D\u00e9fense sicilienne',
  'e2e4 c7c5 g1f3': 'Sicilienne',
  'e2e4 c7c5 g1f3 d7d6': 'Sicilienne',
  'e2e4 c7c5 g1f3 d7d6 d2d4': 'Sicilienne ouverte',
  'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3': 'Sicilienne ouverte',
  'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6': 'Sicilienne, variante Najdorf',
  'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6': 'Sicilienne, variante du dragon',
  'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 b8c6': 'Sicilienne, variante classique',
  'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e6': 'Sicilienne, variante Scheveningue',
  'e2e4 c7c5 g1f3 d7d6 f1b5': 'Sicilienne, variante Moscou',
  'e2e4 c7c5 g1f3 e7e6': 'Sicilienne',
  'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 b8c6': 'Sicilienne, variante Ta\u00efmanov',
  'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 a7a6': 'Sicilienne, variante Kan',
  'e2e4 c7c5 g1f3 b8c6': 'Sicilienne ancienne',
  'e2e4 c7c5 g1f3 b8c6 f1b5': 'Sicilienne, variante Rossolimo',
  'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g7g6': 'Sicilienne, dragon acc\u00e9l\u00e9r\u00e9',
  'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6': 'Sicilienne, variante Four Knights',
  'e2e4 c7c5 b1c3': 'Sicilienne ferm\u00e9e',
  'e2e4 c7c5 c2c3': 'Sicilienne, variante Alapine',
  'e2e4 c7c5 d2d4': 'Sicilienne, gambit Smith-Morra',
  'e2e4 c7c5 f2f4': 'Sicilienne, attaque Grand Prix',

  /* ---------------------------------------------------------------- fran\u00e7aise */
  'e2e4 e7e6': 'D\u00e9fense fran\u00e7aise',
  'e2e4 e7e6 d2d4': 'D\u00e9fense fran\u00e7aise',
  'e2e4 e7e6 d2d4 d7d5': 'Fran\u00e7aise',
  'e2e4 e7e6 d2d4 d7d5 b1c3': 'Fran\u00e7aise, variante Paulsen',
  'e2e4 e7e6 d2d4 d7d5 b1c3 f8b4': 'Fran\u00e7aise, variante Winawer',
  'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6': 'Fran\u00e7aise, variante classique',
  'e2e4 e7e6 d2d4 d7d5 b1d2': 'Fran\u00e7aise, variante Tarrasch',
  'e2e4 e7e6 d2d4 d7d5 e4e5': 'Fran\u00e7aise, variante d\u2019avance',
  'e2e4 e7e6 d2d4 d7d5 e4d5': 'Fran\u00e7aise, variante d\u2019\u00e9change',

  /* --------------------------------------------------------------- caro-kann */
  'e2e4 c7c6': 'D\u00e9fense Caro-Kann',
  'e2e4 c7c6 d2d4': 'D\u00e9fense Caro-Kann',
  'e2e4 c7c6 d2d4 d7d5': 'Caro-Kann',
  'e2e4 c7c6 d2d4 d7d5 b1c3': 'Caro-Kann, variante principale',
  'e2e4 c7c6 d2d4 d7d5 b1d2': 'Caro-Kann, variante principale',
  'e2e4 c7c6 d2d4 d7d5 e4e5': 'Caro-Kann, variante d\u2019avance',
  'e2e4 c7c6 d2d4 d7d5 e4d5': 'Caro-Kann, variante d\u2019\u00e9change',
  'e2e4 c7c6 d2d4 d7d5 f2f3': 'Caro-Kann, gambit Fantasy',

  /* ------------------------------------------------------------ autres 1.e4 */
  'e2e4 d7d5': 'D\u00e9fense scandinave',
  'e2e4 d7d5 e4d5': 'Scandinave',
  'e2e4 d7d5 e4d5 d8d5': 'Scandinave, reprise de la dame',
  'e2e4 d7d5 e4d5 g8f6': 'Scandinave, variante moderne',
  'e2e4 g8f6': 'D\u00e9fense Alekhine',
  'e2e4 d7d6': 'D\u00e9fense Pirc',
  'e2e4 d7d6 d2d4 g8f6 b1c3 g7g6': 'D\u00e9fense Pirc',
  'e2e4 g7g6': 'D\u00e9fense moderne',
  'e2e4 b7b6': 'D\u00e9fense Owen',
  'e2e4 b8c6': 'D\u00e9fense Nimzowitsch',

  /* ------------------------------------------------------------------ 1.d4 */
  'd2d4': 'Ouverture du pion dame',
  'd2d4 d7d5': 'Partie ferm\u00e9e',
  'd2d4 d7d5 c2c4': 'Gambit dame',
  'd2d4 d7d5 c2c4 e7e6': 'Gambit dame refus\u00e9',
  'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6': 'Gambit dame refus\u00e9',
  'd2d4 d7d5 c2c4 d5c4': 'Gambit dame accept\u00e9',
  'd2d4 d7d5 c2c4 c7c6': 'D\u00e9fense slave',
  'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4': 'Slave accept\u00e9e',
  'd2d4 d7d5 c2c4 b8c6': 'D\u00e9fense Tchigorine',
  'd2d4 d7d5 c2c4 e7e5': 'Contre-gambit Albin',
  'd2d4 d7d5 g1f3': 'Partie ferm\u00e9e',
  'd2d4 d7d5 c1f4': 'Syst\u00e8me Londres',
  'd2d4 d7d5 g1f3 g8f6 c1f4': 'Syst\u00e8me Londres',

  /* ------------------------------------------------------------- indiennes */
  'd2d4 g8f6': 'D\u00e9fense indienne',
  'd2d4 g8f6 c2c4': 'D\u00e9fense indienne',
  'd2d4 g8f6 c2c4 e7e6': 'D\u00e9fense indienne',
  'd2d4 g8f6 c2c4 e7e6 b1c3': 'Indienne',
  'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4': 'D\u00e9fense nimzo-indienne',
  'd2d4 g8f6 c2c4 e7e6 b1c3 d7d5': 'Gambit dame refus\u00e9',
  'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6': 'D\u00e9fense ouest-indienne',
  'd2d4 g8f6 c2c4 e7e6 g1f3 f8b4': 'D\u00e9fense Bogo-indienne',
  'd2d4 g8f6 c2c4 g7g6': 'Indienne',
  'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7': 'D\u00e9fense indienne du roi',
  'd2d4 g8f6 c2c4 g7g6 b1c3 d7d5': 'D\u00e9fense Gr\u00fcnfeld',
  'd2d4 g8f6 c2c4 c7c5': 'D\u00e9fense Benoni',
  'd2d4 g8f6 c2c4 c7c5 d4d5 b7b5': 'Gambit Benko',
  'd2d4 g8f6 c2c4 e7e5': 'Gambit Budapest',
  'd2d4 g8f6 g1f3': 'D\u00e9fense indienne',
  'd2d4 g8f6 c1g5': 'Attaque Tromp',

  /* -------------------------------------------------------- autres 1.d4 */
  'd2d4 f7f5': 'D\u00e9fense hollandaise',
  'd2d4 e7e6': 'D\u00e9but de la dame',
  'd2d4 d7d6': 'D\u00e9fense indienne ancienne',
  'd2d4 g7g6': 'D\u00e9fense moderne',

  /* ------------------------------------------------------------- les ailes */
  'g1f3': 'Ouverture R\u00e9ti',
  'g1f3 d7d5 c2c4': 'Ouverture R\u00e9ti',
  'c2c4': 'Ouverture anglaise',
  'c2c4 e7e5': 'Anglaise, sicilienne invers\u00e9e',
  'c2c4 c7c5': 'Anglaise sym\u00e9trique',
  'c2c4 g8f6': 'Anglaise',
  'f2f4': 'Ouverture Bird',
  'b2b3': 'Ouverture Larsen',
  'g2g3': 'Ouverture hongroise',
  'b1c3': 'Ouverture Dunst',
  'b2b4': 'Ouverture Sokolsky',
  'd2d3': 'Ouverture Mieses',
  'e2e3': 'Ouverture Van\u2019t Kruijs',
};

/* LE COUP, EN TEXTE DE CASE A CASE — la clef du livre. La promotion en fait partie
 * (`e7e8Q`), sans quoi deux coups differents auraient la meme clef. */
function ecNoteUci(coup) {
  if (!coup) return '';
  return ecNom(coup.de) + ecNom(coup.vers) + (coup.promo || '');
}

/* LE NOM DE L'OUVERTURE APRES CETTE SUITE DE COUPS, ou `null` si on est sorti du livre.
 * `suite` est le tableau des coups joues depuis le depart, en coordonnees. */
function ecNoteOuverture(suite) {
  if (!suite || !suite.length) return null;
  return EC_LIVRE[suite.join(' ')] || null;
}

/* ------------------------------------------------------------- LA CLASSE */

/* LA CLASSE D'UN COUP. Tout ce dont elle a besoin lui est DONNE — ce fichier ne cherche
 * rien lui-meme, il decide. C'est la page (ou l'ouvrier) qui fait les recherches ; ici
 * on ne fait que lire des nombres, et c'est pour ca que la regle est verifiable.
 *
 *   perte      centiemes de pion laches par rapport au meilleur coup (>= 0)
 *   memeCoup   le coup joue EST celui que le moteur avait choisi
 *   avant      ce que valait la position avant le coup, du point de vue du joueur
 *   apres      ce qu'elle vaut apres, du meme point de vue
 *   ecart2     de combien le meilleur coup devance le deuxieme
 *   sacrifie   materiel donne apres la meilleure riposte (>= 0 = donne)
 *   ouverture  le nom de l'ouverture si le coup est dans le livre
 *
 * L'ORDRE DES TESTS EST LA REGLE : chaque `return` est une decision prise AVANT les
 * suivantes, et les deplacer change les notes. Il se lit de haut en bas comme une
 * priorite — la theorie d'abord, le mat ensuite, le genie apres, la machine en dernier. */
function ecNoteClasse(d) {
  d = d || {};
  var perte = Math.max(0, d.perte || 0);
  var avant = d.avant || 0, apres = d.apres || 0;
  var sacrifie = d.sacrifie || 0;

  /* 1. LE LIVRE NE SE NOTE PAS. Voir l'en-tete : a quatre plis, le moteur desapprouve
   *    des ouvertures vieilles de deux siecles, et il a tort. */
  if (d.ouverture) return 'theorie';

  /* 2. UN COUP QUI MATE EST LE MEILLEUR, QUOI QU'EN DISE LA PERTE. Il y a parfois
   *    plusieurs mats et le moteur en a choisi un autre : la perte n'est alors pas
   *    nulle (le mat est minore par le nombre de coups), et sans cette ligne un mat en
   *    deux au lieu d'un mat en un ressortait « erreur ». Un mat donne par un sacrifice
   *    reste brillant — c'est meme le cas d'ecole. */
  if (apres > EC_NOTE_MAT) {
    return sacrifie >= EC_SEUIL.sacrifice ? 'brillant' : 'meilleur';
  }

  var sain = perte < EC_SEUIL.bon;

  /* 3. BRILLANT : un sacrifice qui tient. Les deux conditions comptent autant l'une que
   *    l'autre — donner du materiel sans que le moteur s'en plaigne. La borne haute sur
   *    `avant` est la pour une raison precise : quand on a deja une dame d'avance, rendre
   *    une tour n'est pas brillant, c'est du menage. */
  if (sain && sacrifie >= EC_SEUIL.sacrifice && avant < 600) return 'brillant';

  /* 4. TROUVAILLE : le seul coup qui tenait. Elle se lit sur l'ecart entre le premier et
   *    le deuxieme coup de la position, pas sur la qualite du coup joue — c'est la
   *    DIFFICULTE qu'on recompense. Dans une position deja decidee, trouver le coup qui
   *    gagne d'un pion de plus n'est pas une trouvaille : d'ou la borne sur `avant`. */
  if (sain && d.memeCoup && (d.ecart2 || 0) >= EC_SEUIL.trouvaille &&
      Math.abs(avant) < 500) return 'trouvaille';

  if (d.memeCoup) return 'meilleur';
  if (perte < EC_SEUIL.excellent) return 'excellent';
  if (perte < EC_SEUIL.bon) return 'bon';

  /* 5. OCCASION MANQUEE : la partie etait gagnee et elle ne l'est plus, sans pour autant
   *    etre perdue. C'est le « Miss » de chess.com, et il merite sa classe a lui : dire
   *    « erreur » sur un coup qui jette une victoire est en dessous de la verite, dire
   *    « gaffe » est a cote — on n'a rien donne, on a laisse passer.
   *
   *    LA BORNE DU BAS EST LE POINT QUI COMPTE : passer de +4 a −3, ce n'est PAS une
   *    occasion manquee, c'est une gaffe. Sans elle, les pires coups de la partie —
   *    ceux qui retournent une position gagnee — recevaient la pastille la plus douce
   *    des deux, et le bilan de fin de partie ne comptait aucune gaffe la ou il y en
   *    avait trois. */
  if (avant >= EC_SEUIL.gagnant && apres < 80 && apres > -100
      && perte >= EC_SEUIL.imprecision + 30) {
    return 'manquee';
  }

  if (perte < EC_SEUIL.imprecision) return 'imprecision';
  if (perte < EC_SEUIL.erreur) return 'erreur';
  return 'gaffe';
}

/* ---------------------------------------------------- LE TEXTE DETAILLE */

/* UN SCORE EN PIONS, pour etre lu par un humain. `+1,25` et non `125` : personne ne
 * pense en centiemes de pion, et le signe compte autant que le chiffre. Au-dela du seuil
 * de mat, on annonce le mat — « +99 994 » ne veut rien dire. */
function ecNotePions(cp) {
  if (cp > EC_NOTE_MAT) return 'mat';
  if (cp < -EC_NOTE_MAT) return 'maté';
  var v = cp / 100;
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2).replace('.', ',');
}

/* QUI A L'AVANTAGE, EN TOUTES LETTRES. Un score seul ne dit rien a qui n'a pas
 * l'habitude : la phrase, oui. */
function ecNoteAvantage(cp, camp) {
  var adv = camp === 'blanc' ? 'les noirs' : 'les blancs';
  var moi = camp === 'blanc' ? 'les blancs' : 'les noirs';
  var a = Math.abs(cp);
  if (cp > EC_NOTE_MAT) return moi + ' matent';
  if (cp < -EC_NOTE_MAT) return moi + ' sont matés';
  if (a < 30) return 'la position est égale';
  var force = a < 90 ? 'un petit avantage' : a < 250 ? 'un avantage net'
    : a < 600 ? 'un avantage gagnant' : 'une position gagnée';
  return (cp > 0 ? moi : adv) + ' ont ' + force;
}

/* LA PHRASE D'OUVERTURE DE CHAQUE CLASSE — celle qu'on lit en premier dans le panneau.
 * Elles sont ecrites a la DEUXIEME PERSONNE et au present : c'est un coach qui parle du
 * coup qu'on vient de jouer, pas un rapport. */
var EC_NOTE_PHRASE = {
  brillant: 'Un sacrifice qui tient. Tu donnes du matériel et la position reste à toi — '
    + 'c’est le genre de coup qu’un moteur approuve et qu’un adversaire ne voit pas venir.',
  trouvaille: 'Tu as trouvé le seul coup qui tenait. Les autres laissaient filer la '
    + 'position : celui-là la garde.',
  meilleur: 'C’est exactement le coup que le moteur avait choisi. Rien à reprendre.',
  excellent: 'Un excellent coup — le moteur voyait autre chose, mais la différence est '
    + 'si mince qu’elle ne se joue pas.',
  bon: 'Un bon coup. Il ne gâche rien, même s’il existait un peu mieux.',
  theorie: 'Un coup de théorie : il est dans le livre des ouvertures. On ne le note pas, '
    + 'il est joué depuis des générations.',
  imprecision: 'Une imprécision. Rien de grave, mais tu rends un peu de terrain sans '
    + 'rien obtenir en échange.',
  manquee: 'Tu as laissé filer la victoire. La position était gagnée avant ce coup ; '
    + 'elle ne l’est plus, et pourtant tu n’as rien donné — tu es passé à côté.',
  erreur: 'Une erreur. Ce coup coûte du matériel ou de la position, et l’adversaire a '
    + 'de quoi en profiter.',
  gaffe: 'Une gaffe. C’est le genre de coup qui change l’issue de la partie — à voir en '
    + 'premier quand tu relis tes parties.',
};

/* CE QU'IL FAUT RETENIR, PAR CLASSE : une consigne pour la prochaine fois. Un debrief
 * qui constate sans rien conseiller se lit une fois et ne sert plus. */
var EC_NOTE_CONSEIL = {
  brillant: 'Garde ce reflexe : compte ce que tu reçois en échange du matériel — des '
    + 'cases, du temps, un roi découvert — avant de refuser un sacrifice.',
  trouvaille: 'Quand une position a l’air perdue ou critique, cherche le coup unique '
    + 'avant le coup naturel : c’est souvent un échec ou une prise.',
  meilleur: 'Continue de regarder les prises et les échecs en premier : c’est ce qui '
    + 'fait tomber les meilleurs coups sous les yeux.',
  excellent: 'Rien à corriger. Avant de jouer, redemande-toi quelle pièce de l’adversaire '
    + 'est la moins bien gardée.',
  bon: 'Avant de jouer, passe en revue tes trois coups candidats plutôt que de jouer le '
    + 'premier qui vient.',
  theorie: 'Retiens le nom et l’idée de l’ouverture, pas la suite de coups : c’est le '
    + 'plan qui sert quand l’adversaire sort du livre.',
  imprecision: 'Prends une seconde de plus : demande-toi ce que l’adversaire veut jouer '
    + 'ensuite, pas seulement ce que toi tu veux faire.',
  manquee: 'Quand tu es en train de gagner, cherche le coup qui CONCLUT — un échec, une '
    + 'prise, une menace de mat — au lieu de consolider.',
  erreur: 'Avant de poser la pièce, vérifie une chose : après ce coup, qu’est-ce qui est '
    + 'en prise chez moi ?',
  gaffe: 'La règle qui évite la plupart des gaffes : après chaque coup de l’adversaire, '
    + 'demande-toi ce qu’il MENACE avant de penser à ton propre plan.',
};

/* L'EXPLICATION DETAILLEE D'UN COUP — ce qui s'affiche quand on tape la pastille.
 *
 * ELLE EST CALCULEE A LA DEMANDE, pas pendant la partie. L'analyse de fond ne garde que
 * des nombres (la classe, la perte, les scores) ; les phrases, la variante et les
 * solutions de rechange se fabriquent au moment du clic. Deux raisons : il y a quarante
 * coups dans une partie et on en ouvre trois ou quatre, et le texte peut alors se
 * permettre une recherche de plus pour montrer la SUITE du meilleur coup — ce qu'on ne
 * se serait pas autorise quarante fois en tache de fond.
 *
 * Elle rend une structure, pas du HTML : la page decide de la mise en forme, et le banc
 * peut lire chaque bloc.
 *
 *   d.fen        la position AVANT le coup
 *   d.coup       le coup joue
 *   d.racine     ce que `ecIaRacine` a rendu sur cette position (peut manquer)
 *   d.classe     la classe deja decidee
 *   d.perte / d.avant / d.apres / d.sacrifie / d.ouverture
 */
function ecNoteExplique(d) {
  d = d || {};
  var e = d.fen ? ecLitFen(d.fen) : null;
  var camp = e ? e.trait : 'blanc';
  var cl = EC_CL[d.classe] || EC_CL.bon;
  var notation = (e && d.coup) ? ecNotation(e, d.coup) : (d.notation || '?');
  var out = {
    classe: d.classe, mot: cl.mot, coul: cl.coul, sym: cl.sym,
    notation: notation, camp: camp,
    titre: notation + ' — ' + cl.mot,
    resume: EC_NOTE_PHRASE[d.classe] || '',
    blocs: [], autres: [], suite: null, meilleur: null,
  };

  /* --- CE QUE DIT LE MOTEUR : les deux scores, en pions et en francais. C'est le seul
   * bloc qui soit un RELEVE ; tout le reste est une interpretation. */
  /* LES SCORES S'AFFICHENT DU POINT DE VUE DES BLANCS, comme chez chess.com et comme la
   * jauge de la page. En interne ils sont du point de vue de CELUI QUI JOUE (c'est ce
   * qui permet de soustraire une perte sans se demander qui joue) ; les montrer tels
   * quels donnait, sur un coup des noirs, un « −0,50 » pour une position ou les noirs
   * menent — deux conventions a l'ecran en meme temps, et plus personne ne sait lire la
   * jauge. `sg` fait la conversion, et il n'y a qu'ICI qu'elle a lieu. */
  var sg = camp === 'blanc' ? 1 : -1;
  var lignes = [];
  lignes.push('Avant ton coup : ' + ecNotePions(sg * (d.avant || 0))
    + ' (' + ecNoteAvantage(sg * (d.avant || 0), 'blanc') + ').');
  lignes.push('Après ' + notation + ' : ' + ecNotePions(sg * (d.apres || 0))
    + ' (' + ecNoteAvantage(sg * (d.apres || 0), 'blanc') + ').');
  if (d.classe === 'theorie') {
    lignes.push('Coup de livre — la note est mise de côté, ' + (d.ouverture || 'c’est une ouverture connue') + '.');
  } else if ((d.perte || 0) >= 10) {
    lignes.push('Tu laisses ' + ecNotePions(d.perte || 0).replace('+', '')
      + ' pion par rapport au meilleur coup.');
  } else {
    lignes.push('Tu ne laisses rien : ce coup vaut le meilleur.');
  }
  if (d.racine && d.racine.prof) {
    lignes.push('Calculé à ' + d.racine.prof + ' coups de profondeur sur '
      + (d.racine.coups ? d.racine.coups.length : 0) + ' coups légaux.');
  }
  out.blocs.push({ titre: 'Ce que dit le moteur', liste: lignes });

  /* --- POURQUOI CETTE PASTILLE : la phrase de la classe, puis ce qui la justifie dans
   * CETTE position. La seconde partie est la seule qui apprenne quelque chose. */
  var pourquoi = [];
  /* DU MATERIEL DONNE NE SE RACONTE PAS DE LA MEME FACON SELON QUE LE COUP TIENT OU NON.
   * La phrase du sacrifice (« le moteur garde ta position pour meilleure ») etait posee
   * des que le materiel partait, classe ou pas : sur une ERREUR qui lache un fou, le
   * panneau felicitait donc le joueur deux lignes sous une pastille orange. Un debrief
   * qui se contredit dans le meme ecran ne se relit pas. */
  if (d.sacrifie >= EC_SEUIL.sacrifice) {
    var combien = (d.sacrifie / 100).toFixed(1).replace('.', ',') + ' pion';
    pourquoi.push(d.classe === 'brillant'
      ? 'Tu donnes ' + combien + ' de matériel — et le moteur garde ta position pour '
        + 'meilleure : c’est ce qui fait un sacrifice et non une perte.'
      : 'Ce coup laisse prendre ' + combien + ' de matériel, et rien ne vient le '
        + 'compenser — c’est là que la position bascule.');
  }
  if (d.classe === 'trouvaille' && d.ecart2) {
    pourquoi.push('Le deuxième meilleur coup était '
      + (d.ecart2 / 100).toFixed(2).replace('.', ',') + ' pion derrière : il n’y avait '
      + 'qu’un coup à jouer.');
  }
  if (d.classe === 'manquee') {
    pourquoi.push('La victoire ne se consolide pas, elle se conclut : cherche l’échec, '
      + 'la prise ou la menace de mat avant le coup qui « améliore » la position.');
  }
  /* LE DETAIL TACTIQUE VIENT D'`ia.js`, qui sait lire une position (pieces en prise,
   * fourchettes, clouages, roi expose). On ne le reecrit pas ici — mais on le protege :
   * une erreur dans l'analyse fine ne doit pas faire disparaitre le panneau entier. */
  var complete = null;
  if (e && d.coup && typeof ecIaAnalyseComplete === 'function') {
    try {
      var meilleurCoup = (d.racine && d.racine.coups && d.racine.coups[0])
        ? d.racine.coups[0].coup : null;
      complete = ecIaAnalyseComplete(e, d.coup, meilleurCoup, d.perte || 0, camp);
    } catch (err) { complete = null; }
  }
  if (complete && complete.tactique) pourquoi.push(complete.tactique);
  out.blocs.push({ titre: 'Pourquoi cette pastille', texte: out.resume, liste: pourquoi });

  /* --- LE MEILLEUR COUP ET SA SUITE. C'est le bloc qu'on vient chercher quand la
   * pastille est jaune ou rouge : non pas « tu as mal joue » mais « voila quoi jouer ».
   * La suite est une VRAIE variante — on rejoue les coups un par un avec le moteur. */
  if (d.racine && d.racine.coups && d.racine.coups.length && e) {
    var top = d.racine.coups[0];
    out.meilleur = { notation: ecNotation(e, top.coup), score: sg * top.score };
    var memeCoup = ecNoteUci(top.coup) === ecNoteUci(d.coup);
    if (!memeCoup) {
      out.suite = ecNoteVariante(e, top.coup, 4);
      out.blocs.push({
        titre: 'Le coup à jouer',
        texte: 'Le moteur préférait ' + out.meilleur.notation + ' ('
          + ecNotePions(sg * top.score) + ').'
          + (out.suite ? ' La suite : ' + out.suite + '.' : ''),
      });
    } else {
      out.suite = ecNoteVariante(e, top.coup, 4);
      if (out.suite) {
        out.blocs.push({ titre: 'La suite prévue', texte: out.suite + '.' });
      }
    }
    /* --- LES AUTRES POSSIBILITES : trois lignes, avec leur score. Elles repondent a la
     * question qu'on se pose vraiment devant une analyse — « et si j'avais joue ca ? ». */
    for (var k = 0; k < d.racine.coups.length && out.autres.length < 4; k++) {
      var c = d.racine.coups[k];
      out.autres.push({
        notation: ecNotation(e, c.coup),
        score: sg * c.score, texte: ecNotePions(sg * c.score),
        joue: ecNoteUci(c.coup) === ecNoteUci(d.coup),
      });
    }
    /* LE COUP JOUE FIGURE TOUJOURS DANS LA LISTE, meme s'il est quinzieme. Sans cette
     * reprise, le panneau d'une gaffe montrait quatre coups qu'on n'a pas joues et pas
     * celui qu'on a joue — on cherche d'abord le SIEN pour voir de combien il est
     * derriere. */
    var dedans = false;
    for (var q = 0; q < out.autres.length; q++) if (out.autres[q].joue) dedans = true;
    if (!dedans) {
      for (var m = 0; m < d.racine.coups.length; m++) {
        var cj = d.racine.coups[m];
        if (ecNoteUci(cj.coup) !== ecNoteUci(d.coup)) continue;
        out.autres.push({
          notation: ecNotation(e, cj.coup), score: sg * cj.score,
          texte: ecNotePions(sg * cj.score), joue: true, rang: m + 1,
        });
        break;
      }
    }
  }

  /* --- LA STRATEGIE, quand `ia.js` a quelque chose a en dire. */
  if (complete && (complete.strategique || complete.variante)) {
    var strat = [];
    if (complete.strategique) strat.push(complete.strategique);
    if (complete.variante) strat.push(complete.variante);
    out.blocs.push({ titre: 'Le plan', liste: strat });
  }

  out.blocs.push({ titre: 'À retenir', texte: EC_NOTE_CONSEIL[d.classe] || '' });
  return out;
}

/* UNE VARIANTE EN TEXTE : on joue le coup donne, puis on laisse le moteur repondre,
 * `plis` fois. Rendue en notation francaise avec les numeros de coup, comme une feuille
 * de partie — `12.Cf3 Cc6 13.Fb5`.
 *
 * LE BUDGET EST VOLONTAIREMENT MINUSCULE (80 ms par pli) : cette variante illustre, elle
 * ne demontre pas. Un demi-coup de plus calcule a une seconde ferait attendre quatre
 * secondes a l'ouverture du panneau, pour une ligne qu'on lit en diagonale. */
function ecNoteVariante(e, coup, plis) {
  if (!e || !coup) return null;
  var bouts = [], pos = e, c = coup;
  for (var k = 0; k < (plis || 4); k++) {
    var num = (pos.trait === 'blanc') ? (pos.coup + '.') : (k === 0 ? pos.coup + '...' : '');
    bouts.push(num + ecNotation(pos, c));
    pos = ecJoue(pos, c);
    if (typeof ecIaCoup !== 'function') break;
    var suite = ecIaCoup(pos, 80, false, 3);
    if (!suite || !suite.coup) break;
    c = suite.coup;
  }
  return bouts.join(' ');
}

/* LE BILAN D'UNE PARTIE : combien de chaque pastille, par camp, et la PRECISION.
 *
 * LA PRECISION EST CELLE DE CHESS.COM DANS SON ESPRIT, pas dans sa formule (la leur
 * n'est pas publiee) : on part de 100 et on retire d'autant plus que la perte moyenne
 * par coup est grande, en comptant la THEORIE comme un coup parfait et en ignorant les
 * coups qu'on n'a pas pu analyser. La courbe est volontairement indulgente en dessous
 * d'un demi-pion de perte moyenne — sinon tout le monde joue a 60 %, et un chiffre que
 * personne ne depasse ne mesure plus rien. */
function ecNoteBilan(analyses, camp) {
  var compte = {}, n = 0, somme = 0;
  for (var k = 0; k < analyses.length; k++) {
    var a = analyses[k];
    if (!a || !a.classe) continue;
    if (camp && a.camp !== camp) continue;
    compte[a.classe] = (compte[a.classe] || 0) + 1;
    n++;
    somme += (a.classe === 'theorie') ? 0 : Math.max(0, Math.min(400, a.perte || 0));
  }
  var moy = n ? somme / n : 0;
  /* 100 a perte nulle, ~87 a un quart de pion, ~75 a un demi, ~55 a un pion, ~30 a
   * trois pions. `Math.pow` plutot qu'une droite : la difference entre 0 et 0,2 pion de
   * perte moyenne compte beaucoup plus que celle entre 2 et 2,2. */
  var prec = n ? Math.max(10, Math.round(100 - 42 * Math.pow(moy / 100, 0.62))) : null;
  return { compte: compte, coups: n, perteMoyenne: Math.round(moy), precision: prec };
}

if (typeof module === 'object' && module.exports) {
  if (typeof require === 'function' && typeof ecLitFen !== 'function') {
    var R = require('./regles.js');
    for (var kk in R) if (Object.prototype.hasOwnProperty.call(R, kk)) global[kk] = R[kk];
  }
  module.exports = {
    EC_CL: EC_CL, EC_CL_ORDRE: EC_CL_ORDRE, EC_SEUIL: EC_SEUIL, EC_LIVRE: EC_LIVRE,
    EC_NOTE_PHRASE: EC_NOTE_PHRASE, EC_NOTE_CONSEIL: EC_NOTE_CONSEIL,
    ecNoteUci: ecNoteUci, ecNoteOuverture: ecNoteOuverture, ecNoteClasse: ecNoteClasse,
    ecNotePions: ecNotePions, ecNoteAvantage: ecNoteAvantage,
    ecNoteExplique: ecNoteExplique, ecNoteVariante: ecNoteVariante,
    ecNoteBilan: ecNoteBilan,
  };
}
