/* ======================================================================================
 * L'HISTOIRE — LES VOIX, LES CHAPITRES, ET LE MOTEUR QUI LES JOUE   (objectif 45)
 *
 * Le plan entier est dans `docs/histoire/` : les vingt-neuf points qui disent comment une
 * histoire de Donjon Mystere est montee, l'echelle des mechants relevee sur les quatre
 * jeux, et les trois voix. Ce fichier est la premiere ligne de code de ce plan — il ne le
 * resume pas, il l'applique. Lire la fiche avant d'y toucher.
 *
 * POURQUOI UN FICHIER A PART, et pourquoi des DONNEES (point 10 des vingt-neuf). Un
 * chapitre est une LISTE DE PAS, pas une fonction : « parler, aller a la guilde, ouvrir
 * tel donjon, attendre la victoire, parler ». Ecrit comme ca, on en ajoute dix sans
 * toucher au moteur, et le jour ou le chapitre 7 a besoin d'autre chose, c'est un verbe
 * de plus ici et nulle part ailleurs. Les trois autres fichiers du donjon font deja
 * 180 a 200 ko chacun : une histoire de vingt chapitres n'a rien a y faire.
 *
 * CE QUE LE MOTEUR N'A PAS A FAIRE, parce que c'est deja ecrit :
 *   — la boite de dialogue (`djBullePose`) sait les pages, le portrait, le nom, et
 *     `choix.joueur` qui dit QUI repond. C'etait le point dur du jeu a deux, il est
 *     resolu, et la bulle VOYAGE deja dans le bulletin ;
 *   — le village et ses six lieux (`djVillePose`) sont le theatre (point 3) ;
 *   — la regle de chute (objectif 10) fait rentrer les mains vides sans faire reculer
 *     l'histoire (point 8) : un chapitre rate reste au meme pas.
 *
 * LE PAS ATTEND SON LIEU, et c'est toute l'astuce : un pas porte `ou: 'guilde'` et ne se
 * joue que lorsqu'on y est. « Va voir le maitre » n'a donc besoin d'aucune fleche, d'aucun
 * marqueur et d'aucune quete — c'est le joueur qui marche, et la scene est la quand il
 * arrive. Un pas sans `ou` se joue n'importe ou.
 * ===================================================================================== */

/* ====================================== LES TROIS VOIX ============================
 *
 * « Un personnage n'est pas une description, c'est une VOIX » (`personnages.md`).
 * « Carapuce est joyeux » ne s'ecrit nulle part et ne se voit jamais ; ce qui se voit,
 * c'est qu'il ramene la conversation aux courses pour la troisieme fois en dix minutes.
 *
 * POURQUOI UNE DOUZAINE DE REPLIQUES CHACUN ET PAS TROIS : avec trois, on les connait en
 * une visite et le personnage meurt. La fiche en demande une vingtaine ; celles marquees
 * d'un commentaire sont celles qu'elle ecrit mot pour mot, les autres sont dans la meme
 * voix. On en ajoute ici, jamais ailleurs.
 *
 * REGLE DE L'ECRAN, et elle est dure : une replique = une bulle = UNE idee, deux lignes
 * au plus. `djBullePose` pagine, et trois pages pour une blague tuent la blague. */
var DJ_VOIX = {
  /* CARAPUCE — LE PILOTE. Sujet unique : les courses a dos de Motorizard. Il se vante, il
   * est heureux en permanence, et sa vantardise est gentille : il ne rabaisse personne, il
   * se grandit lui-meme. Jamais de plainte — meme a trois points de vie, la journee est
   * bonne. Quatre choses lui appartiennent : une saison de reference (celle du podium),
   * un circuit fetiche (la Corniche), un rival, et un record personnel. */
  squirtle: {
    nom: 'CARAPUCE', place: 1,
    repliques: [
      'Ce couloir ? C’est le virage 4 de la Corniche, en plus facile.',
      'J’ai fait 1\'02"3 sur ce tracé. Enfin, l’équivalent.',
      'Un jour je t’emmène. Tu verras, à 120 à l’heure, le vent…',
      'Les gens croient qu’on dirige un Motorizard. On le RÉCHAUFFE, nuance.',
      'Belle journée ! Franchement. Belle journée.',
      'Mon record tient toujours, au fait. Je dis ça, je dis rien.',
      'La saison du podium, c’était cette année-là. Tu étais né ?',
      'Freine tard, sors large. Ça marche aussi dans les couloirs.',
      'Trois dixièmes. J’ai perdu le championnat sur trois dixièmes.',
      'Chaleur du passager, énergie de la monture. C’est de la physique.',
      'Mon rival disait pareil. Il disait ça juste avant de se planter.',
      'On reprend ? J’ai une ligne droite à finir.',
    ],
  },
  /* WUSHOURS — CELUI QUI SAIT. Antoine le veut autiste, et ca ne se joue pas en lui
   * donnant des tics : ca se joue en lui donnant RAISON. Il connait des choses d'une
   * precision inutile — jusqu'au jour ou c'est exactement ce qu'il fallait savoir. Il
   * parle a plat, il termine son information meme quand le moment est mal choisi, il
   * prend les expressions au pied de la lettre, et il est TRES GENTIL : jamais un mot
   * dur, jamais d'ironie. Il embete Carapuce en permanence, et c'est de la taquinerie.
   *
   * SES ANECDOTES SONT VRAIES, et ce n'est pas un detail : elles se tirent de
   * `lib/courrier.json` (vraies fiches de Pokedex — categorie, taille, poids, cycles
   * d'eclosion, taux de capture, entree officielle d'un jeu nomme). Une anecdote inventee
   * serait une anecdote FAUSSE, et c'est tout ce qu'on ne veut pas de lui. Les repliques
   * ci-dessous ne portent donc aucun chiffre qui ne soit verifiable : celles qui en
   * demandent un passent par `djVoixFiche`, qui va le chercher dans le relevé. */
  kubfu: {
    nom: 'WUSHOURS', place: 2,
    repliques: [
      'Techniquement, non. Mais c’était presque ça.',
      'Tu avais dit 1\'02"3 la dernière fois. Hier c’était 1\'01"9. L’un des deux est faux.',
      'Touche. Vas-y, touche. Trois couches. Les gens sous-estiment.',
      'Je ne me moque pas. Je rectifie. Ce n’est pas pareil.',
      'C’est écrit. Je peux te montrer.',
      'Ma fourrure tient chaud. Ça se remarque peu. C’est dommage.',
      'Tu as dit « deux secondes ». Il y en a eu quarante.',
      'Ce n’est pas un raccourci. C’est le même chemin, dans l’autre sens.',
      'J’ai fini ma phrase. Tu peux répondre.',
      'On dit « jeter un œil ». Personne ne jette rien.',
      'Je retiens les chiffres. Pas exprès. Ils restent.',
      'Tu as raison sur le fond. Le détail est faux.',
    ],
  },
  /* GOINFREX — CELUI QUI CALME. Il parle de nous trois et de rien d'autre : adorable avec
   * les deux premiers, froid avec tout le monde — et il le DIT, souvent, devant les
   * interesses. Ce n'est pas un secret, c'est une position. Lent, court, detendu ; aucune
   * exclamation, jamais de panique. Des que la tension monte, c'est lui qui pose la phrase
   * qui fait redescendre tout le monde. Il arbitre sans jamais prendre parti. */
  munchlax: {
    nom: 'GOINFREX', place: 3,
    repliques: [
      'Ça va aller. Respire.',
      'Vous deux, c’est bon. On s’assoit cinq minutes.',
      'Je suis sympa avec vous deux. Pas avec les autres. Fallait pas me demander.',
      'On a le temps. On a toujours eu le temps.',
      'Lui ? Je le connais pas. Toi oui.',
      'Personne n’a raison. On y va.',
      'C’est pas grave. Vraiment pas.',
      'Je mange. Parle, j’écoute.',
      'Tu lui en veux pas. Je le vois.',
      'Assieds-toi. Après tu décides.',
    ],
  },
};

/** LA VOIX D'UNE ESPECE, ou rien. Les autres habitants du bourg ont leur propre phrase
 *  (`djVilleMot`) : ces trois-la sont l'equipage de l'histoire, et eux seuls. */
function djVoix(espece) { return (espece && DJ_VOIX[espece]) || null; }

/**
 * LE PORTRAIT ET LE NOM, pour la bulle. Le nom vient de la VOIX et non du relevé : la
 * bulle de Carapuce doit dire « CARAPUCE » meme le jour ou le relevé du monde est muet,
 * et une scene d'histoire sans nom au-dessus du texte ne se lit pas.
 *
 * Le numero et la forme, eux, viennent du relevé (`djFiche`) : c'est lui qui sait quel
 * sprite dessiner. Relevé absent — le banc, l'ecran de l'ami avant son premier
 * bulletin —, on rend un portrait vide plutot que de ne rien rendre : le texte passe,
 * et c'est le texte qui porte la scene.
 */
function djVoixPortrait(espece) {
  var v = djVoix(espece);
  var f = (typeof djFiche === 'function') ? djFiche(espece) : null;
  return {
    nom: (v && v.nom) || (f && f.m) || '',
    num: (f && f.n) || 0,
    forme: (f && f.f) || '',
  };
}

/**
 * UNE REPLIQUE, TIREE SANS HASARD. `n` est un compteur du jeu — le tour, le nombre de
 * retours, l'etage : la meme entree rend la meme replique, et c'est ce qui permet aux DEUX
 * ecrans d'une partie a deux d'entendre la meme chose. Un `Math.random()` ici ferait dire
 * a Carapuce deux phrases differentes dans la meme bulle, chez l'un et chez l'autre.
 */
function djVoixReplique(espece, n) {
  var v = djVoix(espece);
  if (!v || !v.repliques.length) return '';
  var i = Math.abs(Math.round(+n || 0)) % v.repliques.length;
  return v.repliques[i];
}

/**
 * L'ANECDOTE DE WUSHOURS, et elle est VRAIE. Elle se tire du relevé du courrier
 * (`lib/courrier.json`, pose sur `DJ_COURRIER` par l'ecran) : l'entree officielle d'un jeu
 * nomme, ou la fiche chiffree. Rien n'est reecrit — c'est tout ce qui separe une anecdote
 * d'une rumeur, et c'est la raison d'etre du personnage.
 *
 * Relevé absent, on rend une chaine VIDE et l'appelant se tait. Inventer un chiffre pour
 * meubler serait exactement la faute que ce personnage ne doit pas commettre.
 */
function djVoixFiche(espece, n) {
  var c = (typeof DJ_COURRIER !== 'undefined' && DJ_COURRIER) || null;
  var l = c && c.especes && c.especes[espece];
  if (!l || !l.length) return '';
  var e = l[Math.abs(Math.round(+n || 0)) % l.length];
  return (e && (e.texte || e.t)) ? String(e.texte || e.t) : '';
}

/* ====================================== LES CHAPITRES =============================
 *
 * VINGT CHAPITRES, un post-game, des Episodes Speciaux : c'est le repere que donne la
 * structure reelle (`docs/histoire/README.md`). On en ecrit UN, entier, et la table
 * grandit par le bas — `djChapMax` dit combien existent, et la sauvegarde est bornee la.
 *
 * LA FORME D'UN CHAPITRE :
 *   titre   le nom qu'on lit a l'ecran
 *   pas[]   la liste, jouee dans l'ordre. Chaque pas porte :
 *             ou       le lieu ou il se joue ('place', 'guilde', 'dortoir'…), ou rien
 *             dit[]    les repliques : { qui: <espece|pnj>, texte: '…' | ['…','…'] }
 *             donjon   une descente imposee (voir plus bas) — le pas s'acheve a la VICTOIRE
 *             heure    l'heure qu'il faut pour que le pas se joue ('nuit' : la scene du soir)
 *             fin      le dernier pas : le chapitre est boucle, le suivant s'ouvre
 *
 * UN DONJON D'HISTOIRE (point 7) : meme generateur, mais longueur FIXE, gardien IMPOSE,
 * equipe imposee et pas de recrutement. `{ palier, etages, gardien: { espece, niveau,
 * gardes } }` — `niveau` est un ECART sur l'equipe, pas un niveau absolu : un chiffre
 * absolu serait juste au chapitre 1 et faux pour toujours.
 *
 * LE PREMIER CHAPITRE EST LEGER, ET C'EST UNE REGLE (point 29) : les WiiWare tiennent
 * toute une histoire sur une dispute autour d'un chocolat, et les gros jeux ouvrent sur
 * des querelles de village. C'est ce contraste qui rend la suite grave. Ne pas commencer
 * serieux.
 *
 * ET LE PREMIER MECHANT N'EST PAS UN MUR (cran 1 de l'echelle) : au deuxieme ecran des
 * vrais jeux, deux petits voleurs de niveau 3 et 6 prennent un objet — soit la force d'un
 * ennemi ordinaire du premier etage. « On ne perd pas un combat, on perd un OBJET », et
 * on le reprend dans les cinq minutes. D'ou `niveau: -1` : le gardien du chapitre 1 est
 * EN DESSOUS de l'equipe, ce qu'aucune descente ordinaire ne fait jamais.
 *
 * L'OBJET DU PREMIER CHAPITRE OUVRIRA LE DERNIER DONJON (point 24) : la plaque de course
 * de Carapuce est posee ici, elle coute une ligne, et elle paiera vingt chapitres plus
 * tard. C'est la seule chose de ce chapitre qu'il ne faut pas changer sans y penser. */
var DJ_CHAPITRES = [
  null,
  {
    titre: 'La plaque numéro 14',
    pas: [
      /* 1 — LA SCENE D'OUVERTURE. Elle ne demande rien au joueur : elle fait entendre les
       * trois voix l'une apres l'autre, dans leur ordre naturel — Carapuce se vante,
       * Wushours rectifie, Goinfrex desamorce. Si l'on ne comprend pas qui est qui au bout
       * de ces bulles, le reste du chapitre ne rattrapera rien.
       *
       * ET ELLE MONTRE L'OBJET AVANT QU'ON LE PERDE. La plaque doit etre VUE — en main,
       * brandie, nommee — sinon le vol du pas suivant ne vole rien : on ne peut pas
       * regretter un objet dont on ignorait l'existence. */
      { ou: 'place', dit: [
        { scene: 'Le bourg s’éveille. Sur la place, Carapuce brandit une plaque de métal.' },
        { qui: 'squirtle', texte: 'Belle journée ! Franchement. Belle journée.' },
        { qui: 'squirtle', texte: 'Et j’ai la plaque. Tu l’as vue, la plaque ?' },
        { scene: 'Il la tend à bout de pattes. C’est la quatrième fois depuis le matin.' },
        { qui: 'kubfu', texte: 'Tu l’as montrée trois fois depuis le pont.' },
        { qui: 'kubfu', texte: 'Quatre. Celle du puits compte.' },
        { qui: 'munchlax', texte: 'Elle est bien, ta plaque. On avance ?' },
        { qui: 'squirtle', texte: 'Numéro 14. La saison du podium. Je dis ça, je dis rien.' },
        { scene: 'Gravé dans le métal : un 14, et une éraflure en travers.' },
      ] },
      /* 2 — LE VOL, et c'est le premier combat du jeu sans qu'un seul coup soit echange.
       *
       * TROIS DIDASCALIES AVANT LA PREMIERE REPLIQUE, et c'est le defaut qu'elles
       * corrigent (signale par Antoine le 5 octobre 2026) : la scene s'ouvrait sur
       * « Merci ! » et il fallait DEVINER qu'un Rattata venait de prendre la plaque.
       * L'ombre, la patte vide, la fuite : le vol se raconte en trois temps, et le
       * « Merci ! » n'arrive qu'apres, comme une insulte.
       *
       * RATTATA : une espece qui n'est le gardien de RIEN dans la saga. La regle vient de
       * `docs/histoire/jeux.md` — Antoine ne veut pas connaitre les boss des vrais jeux,
       * et ca vaut aussi pour les notres : on ne nomme jamais une espece qui en soit un
       * quelque part. La substitution est deja celle employee pour le chapardeur
       * d'ouverture, elle se garde. */
      { ou: 'place', dit: [
        { scene: 'Une ombre violette file au ras du sol, entre leurs pattes.' },
        { scene: 'Carapuce baisse les yeux. Sa patte est vide.' },
        { qui: 'rattata', nom: 'RATTATA', texte: 'Merci !' },
        { scene: 'Le Rattata détale vers la sortie du bourg, la plaque entre les dents.' },
        { qui: 'squirtle', texte: '…' },
        { qui: 'squirtle', texte: 'LA PLAQUE.' },
        { qui: 'munchlax', texte: 'Respire.' },
        { qui: 'kubfu', texte: 'Techniquement, il a dit merci.' },
        { qui: 'squirtle', texte: 'JE SAIS CE QU’IL A DIT.' },
        { qui: 'munchlax', texte: 'Il est parti vers {donjon}. Je l’ai vu.' },
        { qui: 'munchlax', texte: 'On va la chercher. Va voir le maître d’abord.' },
        /* ET ON DIT OU ALLER. C'est la deuxieme raison d'etre des didascalies : le pas
         * suivant attend la GUILDE, et rien sur la carte ne dit lequel des quatre
         * batiments c'est. Une phrase de decor vaut mieux qu'une fleche — on la lit comme
         * un indice, pas comme une consigne. */
        { scene: 'La guilde, c’est le grand bâtiment rose, de l’autre côté de la place.' },
      ] },
      /* 3 — LA GUILDE. Le pas attend son lieu : rien n'indique le chemin, rien ne presse,
       * et la scene est la quand on arrive. Le maitre n'est pas un donneur de quete — il
       * est le decor narratif (point 3), et il ne change que ce qu'il DIT. */
      { ou: 'guilde', dit: [
        { scene: 'Dans la guilde, Wigglytuff lève le nez de son registre.' },
        { qui: 'wigglytuff', nom: 'WIGGLYTUFF', texte: 'Une plaque volée ! Voilà une vraie première mission.' },
        { qui: 'wigglytuff', nom: 'WIGGLYTUFF', texte: 'Vous trois. Pas de renfort. C’est votre affaire.' },
        { qui: 'kubfu', texte: 'Nous sommes trois. C’est exact.' },
        { qui: 'squirtle', texte: 'On y va MAINTENANT ?' },
        { qui: 'munchlax', texte: 'On y va maintenant.' },
        { scene: 'Le comptoir des départs est ici même : la mission est en tête de liste.' },
      ] },
      /* 4 — LA DESCENTE. Trois etages : c'est court, et c'est voulu. Le donjon n'est qu'un
       * des quatre temps du chapitre (point 1), et une premiere descente de dix etages
       * ferait oublier pourquoi on descend. */
      { donjon: { palier: 1, etages: 3,
        gardien: { espece: 'rattata', nom: 'RATTATA', niveau: -1, gardes: 1 } } },
      /* 5 — LE RETOUR. Il se joue sur la place, donc au retour de la descente : on rentre
       * toujours par la place (`djVilleEntre`), la scene y est. La premiere didascalie dit
       * ce qui s'est passe au fond du donjon — on a gagne, mais le jeu ne raconte pas ce
       * que le combat a change. */
      { ou: 'place', dit: [
        { scene: 'Le chapardeur a lâché la plaque et filé. Retour sur la place du bourg.' },
        { qui: 'squirtle', texte: 'La plaque. LA PLAQUE.' },
        { qui: 'squirtle', texte: 'Elle est rayée. C’est encore mieux.' },
        { qui: 'kubfu', texte: 'Elle était déjà rayée hier.' },
        { qui: 'squirtle', texte: 'Pas là. Regarde.' },
        { qui: 'munchlax', texte: 'Elle est bien. On rentre.' },
        { scene: 'Le dortoir est dans la guilde, en bas. On y dort, et l’heure passe.' },
      ] },
      /* 6 — LA SCENE DU SOIR, au dortoir (point 4 : la nuit porte toujours une scene
       * courte, le partenaire doute, le heros reve). C'est aussi la que la LEGENDE se
       * raconte avant d'etre vecue (point 22) : on apprend la prophetie au tiers du jeu
       * et on la traverse a la fin — le plaisir n'est pas la surprise, c'est la
       * RECONNAISSANCE. Deux lignes, pas plus : une legende expliquee ne se reconnait pas.
       *
       * `heure: 'nuit'` : le pas attend que l'heure soit tombee, et la seule chose qui la
       * fasse tomber est de DORMIR (`djVilleDort`). Le joueur ferme donc son chapitre en
       * allant se coucher, ce que la didascalie du pas precedent lui a dit. */
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit est tombée. Trois lits de paille, une lucarne, et le vent.' },
        { qui: 'kubfu', texte: 'Il ne l’a pas volée pour la vendre. Elle ne vaut rien.' },
        { qui: 'squirtle', texte: 'Elle vaut quelque chose.' },
        { qui: 'kubfu', texte: 'Pour toi. Pas pour lui. C’est ça qui est bizarre.' },
        { qui: 'munchlax', texte: 'On verra demain. Dors.' },
        { scene: 'Carapuce s’endort la plaque serrée contre lui.' },
        { qui: 'kubfu', texte: 'Les vieux du bourg disent qu’on rend ce qu’on prend, ici.' },
        { qui: 'kubfu', texte: 'Un jour ou l’autre.' },
        { scene: 'Personne ne répond. Fin du premier chapitre.' },
      ] },
      { fin: 1 },
    ],
  },
];

/** COMBIEN DE CHAPITRES SONT ECRITS. La sauvegarde est bornee la (`djSauveDe`) : une
 *  progression qui annonce le chapitre 400 ouvrirait un chapitre inexistant, et l'histoire
 *  se tairait sans qu'on sache pourquoi. */
function djChapMax() { return DJ_CHAPITRES.length - 1; }

/** LE CHAPITRE N, ou rien. `0` n'est pas un chapitre : c'est « l'histoire n'a pas
 *  commence », et c'est l'etat de depart de toute sauvegarde. */
function djChapitre(n) {
  var i = Math.round(+n || 0);
  return (i > 0 && DJ_CHAPITRES[i]) || null;
}

/**
 * OU EN EST L'HISTOIRE : le chapitre en cours et le pas en cours.
 *
 * LE CHAPITRE 1 S'OUVRE TOUT SEUL. `chapitre: 0` veut dire « jamais joue », et il n'y a
 * aucune raison de demander la permission : on a choisi la cartouche Storyline, c'est
 * cette permission-la. Rien n'est ecrit dans la sauvegarde pour autant — c'est le premier
 * pas JOUE qui l'ecrit, sinon ouvrir la cartouche pour la refermer aurait commence une
 * histoire qu'on n'a pas lue.
 */
function djHistoireEtat(sv) {
  var n = Math.max(1, Math.round((sv && sv.chapitre) || 0) || 1);
  var ch = djChapitre(n);
  if (!ch) return null;
  var i = Math.max(0, Math.round((sv && sv.chapPas) || 0));
  return { n: n, ch: ch, i: i, pas: ch.pas[i] || null, fini: i >= ch.pas.length };
}

/**
 * CE QU'ON DOIT FAIRE, EN UNE PHRASE (7 octobre 2026).
 *
 * Antoine : « code dans les settings un endroit pour voir la mission histoire en cours et
 * ce qu'on doit faire si on a oublie ». Le probleme est reel et il n'avait aucune reponse :
 * le chapitre attend qu'on se rende QUELQUE PART, parfois A UNE HEURE, et la seule trace
 * de cette attente etait une ligne au comptoir de la guilde — qu'il faut traverser le
 * bourg pour lire, et qui ne dit rien quand le pas en cours n'est pas une descente
 * (« Rien a explorer pour l'instant »). On reposait la console deux jours, on revenait, et
 * plus rien ne disait pourquoi la place etait muette.
 *
 * TROIS SORTES DE PAS, TROIS CONSIGNES, et c'est tout le contenu de cette fonction :
 * une SCENE attend un lieu (et parfois la nuit), une DESCENTE attend qu'on parte de la
 * guilde, un `fin` attend qu'on rentre. Le quatrieme cas est le chapitre termine.
 *
 * ELLE NE DESSINE RIEN et ne lit aucun global : on lui donne la sauvegarde, elle rend des
 * chaines. C'est ce qui la rend mesurable au banc, et c'est la regle de la maison pour
 * tout ce qui est une REGLE — `djHubAchete`, `djMissionPrend`, toutes prennent la
 * sauvegarde en parametre.
 *
 * `quoi` dit ou aller, `rappel` dit ce qui vient de se passer. Le second est la moitie de
 * la demande (« si on a oublie ») : c'est la derniere DIDASCALIE deja jouee, celle qui
 * raconte l'etat du monde, et non une replique — « Le chapardeur a lache la plaque et
 * file » remet en memoire, « Elle est rayee. C'est encore mieux. » ne remet rien.
 */
function djHistoireConsigne(sv) {
  var h = djHistoireEtat(sv);
  if (!h) return null;
  var total = h.ch.pas.length;
  var c = {
    n: h.n, titre: h.ch.titre, total: total,
    pas: Math.min(Math.max(1, h.i + 1), total),
    quoi: '', rappel: djHistoireRappel(h),
  };
  if (h.fini) {
    c.pas = total;
    c.quoi = 'Chapitre terminé. La suite n’est pas encore écrite.';
    return c;
  }
  var p = h.pas || {};
  if (p.fin) { c.quoi = 'Le chapitre se termine : rentre au bourg.'; return c; }
  if (p.donjon) {
    var nom = (typeof djDonjonNom === 'function') ? djDonjonNom(p.donjon.palier) : 'le donjon';
    c.quoi = 'Descends dans ' + nom + ' — ' + Math.max(1, Math.round(p.donjon.etages || 3))
      + ' étages. Le départ se prend à la guilde, et l’équipage est imposé.';
    return c;
  }
  /* LE LIEU SE DIT AVEC SON ARTICLE, et il vient de `djVilleLieu` : une deuxieme table de
   * noms divergerait au premier lieu ajoute — la meme precaution que `djLieuDit`. */
  var l = (typeof djVilleLieu === 'function') ? djVilleLieu(p.ou || 'place') : null;
  c.quoi = 'Va ' + (l ? (l.dehors ? 'sur ' : 'dans ') + l.nom : 'au bourg')
    + ' : la scène s’y joue.';
  /* ET L'HEURE, QUI EST UN PIEGE SI ON NE LA DIT PAS. Un pas qui attend la nuit ne se
   * declenche pas en plein jour, et rien a l'ecran ne l'explique : on fait trois fois le
   * tour du dortoir en croyant que le jeu est casse. DORMIR est la SEULE chose qui fasse
   * passer l'heure (`djVilleDort`), donc on le dit, et on dit COMBIEN de fois. */
  if (p.heure) {
    var reste = djHistoireNuits(sv, p.heure);
    c.quoi += reste > 0
      ? ' Il faut qu’il fasse ' + p.heure + ' : '
        + (reste > 1 ? 'dors ' + reste + ' fois' : 'dors une fois') + ' dans un lit.'
      : ' Il fait ' + p.heure + ' : c’est le moment.';
  }
  return c;
}

/** COMBIEN DE NUITS DE SOMMEIL AVANT L'HEURE DEMANDEE. Dormir avance d'un cran dans
 *  `DJ_VILLE_HEURES` et boucle : la distance est donc un modulo, jamais une soustraction
 *  (de « nuit » a « soir » il reste deux sommeils, pas moins un). */
function djHistoireNuits(sv, veut) {
  var t = (typeof DJ_VILLE_HEURES !== 'undefined' && DJ_VILLE_HEURES) || ['jour', 'soir', 'nuit'];
  var ici = t.indexOf((sv && sv.heure) || 'jour');
  var la = t.indexOf(veut);
  if (ici < 0 || la < 0) return 0;
  return (la - ici + t.length) % t.length;
}

/** LA DERNIERE DIDASCALIE DEJA JOUEE. On remonte les pas franchis — seuls ceux-la ont ete
 *  lus — et dans chacun la derniere `{scene}`. Une replique ne fait pas un rappel : c'est
 *  la didascalie qui porte l'etat du monde. Rien de joue, rien a rappeler. */
function djHistoireRappel(h) {
  if (!h || !h.ch) return '';
  for (var i = Math.min(h.i, h.ch.pas.length) - 1; i >= 0; i--) {
    var dit = (h.ch.pas[i] || {}).dit || [];
    for (var j = dit.length - 1; j >= 0; j--) {
      if (dit[j] && dit[j].scene) return String(dit[j].scene);
    }
  }
  return '';
}

/**
 * LE PAS EN COURS EST-IL JOUABLE ICI ET MAINTENANT ?
 *
 * Trois conditions, et aucune n'est une quete : le LIEU (`ou`), l'HEURE (`heure`), et que
 * le monde ne soit pas deja arrete par autre chose. La troisieme est la plus importante et
 * la moins visible : poser une scene par-dessus une ceremonie d'evolution, une question
 * d'attaque ou un comptoir ouvert, c'est faire parler trois Pokemon derriere une fenetre
 * que personne ne regarde. `djGele` sait deja repondre a cette question pour tout le reste
 * du jeu — on lui demande.
 */
function djHistoirePret(e, sv) {
  if (!e || !e.ville) return false;                 // une scene de village ne se joue qu'au village
  if (e.fini || e.comptoir) return false;
  if (typeof djGele === 'function' && djGele(e)) return false;
  var h = djHistoireEtat(sv);
  if (!h || !h.pas || h.pas.donjon || h.pas.fin) return false;
  if (h.pas.ou && h.pas.ou !== (e.lieu || 'place')) return false;
  if (h.pas.heure && h.pas.heure !== (e.heure || 'jour')) return false;
  return true;
}

/**
 * LE TEXTE D'UNE REPLIQUE, avec ses substitutions. UNE seule pour l'instant, `{donjon}`,
 * et elle a une raison : le nom du donjon d'un palier vient du BIOME (`djDonjonNom`), et
 * les biomes se sont deja reordonnes une fois. Un nom recopie en dur dans une replique
 * aurait menti au premier remaniement, dans un texte que personne ne relit.
 */
function djHistoireTexte(t, ch, pas) {
  var s = String(t == null ? '' : t);
  if (s.indexOf('{donjon}') < 0) return s;
  var p = (pas && pas.donjon && pas.donjon.palier) || djHistoirePalier(ch) || 1;
  var nom = (typeof djDonjonNom === 'function') ? djDonjonNom(p) : 'le donjon';
  return s.split('{donjon}').join(nom);
}

/** LE PALIER DU CHAPITRE : celui de sa descente. Une replique posee AVANT le pas du
 *  donjon doit pouvoir nommer l'endroit ou l'on va — c'est tout l'objet de la scene. */
function djHistoirePalier(ch) {
  var p = 0;
  (ch && ch.pas || []).forEach(function (x) {
    if (!p && x && x.donjon) p = Math.max(1, Math.round(x.donjon.palier || 1));
  });
  return p;
}

/**
 * JOUER LE PAS EN COURS. Toutes les repliques partent d'un coup dans la bulle : elle a une
 * FILE (`e.bulleFile`), elle les sert l'une apres l'autre, et c'est le joueur qui avance
 * au rythme de sa lecture. Le pas est donc consomme tout de suite — on n'attend pas la fin
 * de la lecture pour avancer le curseur.
 *
 * ET C'EST POUR CA QUE LE CURSEUR S'ECRIT IMMEDIATEMENT (`djSauveEcrit`) : une console
 * refermee au milieu d'une scene ne doit pas rejouer le briefing du matin. C'est la lecon
 * de la tournee du courrier, mot pour mot — ce qui n'est pas ecrit tout de suite n'est pas
 * ecrit du tout.
 */
function djHistoireJoue(e, sv) {
  if (!djHistoirePret(e, sv)) return false;
  var h = djHistoireEtat(sv);
  var pose = 0;
  (h.pas.dit || []).forEach(function (l) {
    if (!l) return;
    /* DEUX SORTES DE LIGNES, ET UNE SEULE BOITE. `{ qui, texte }` est une REPLIQUE — nom,
     * portrait, encre claire ; `{ scene }` est une DIDASCALIE — personne ne parle, la
     * bulle se met en italique (`.nu`, voir `donjon.css`) et raconte ce qui arrive.
     *
     * POURQUOI IL EN FALLAIT : sans narration, une scene ne peut dire que ce que les
     * personnages disent — et le vol d'ouverture, personne ne le dit. On lisait « Merci ! »
     * et il fallait deviner qu'un Rattata venait de prendre la plaque. Trois mots en
     * italique le racontent, et c'est aussi la ou l'on indique OU aller ensuite. */
    var scene = l.scene !== undefined && l.scene !== null;
    var brut = scene ? l.scene : l.texte;
    var p = scene ? { nom: '', num: 0, forme: '' } : djVoixPortrait(l.qui);
    var pages = (Array.isArray(brut) ? brut : [brut]).map(function (t) {
      return djHistoireTexte(t, h.ch, h.pas);
    });
    if (typeof djBullePose === 'function') {
      djBullePose(e, { id: 'hist:' + h.n + ':' + h.i + ':' + pose,
        nom: scene ? '' : (l.nom || p.nom), num: p.num, forme: p.forme, pages: pages });
    }
    pose++;
  });
  if (!pose) return false;
  djHistoireAvance(sv);
  return true;
}

/**
 * AVANCER D'UN PAS, et boucler le chapitre quand il n'en reste plus. Le pas `fin` n'est
 * pas une formalite : c'est lui qui pose `chapitre + 1`, et donc qui ouvre les dialogues,
 * les lieux et les donjons du chapitre suivant. UNE seule variable de progression
 * (point 6) — rien d'autre ne se debloque ailleurs.
 *
 * ARRIVE AU DERNIER CHAPITRE ECRIT, on reste dessus, fini. L'histoire s'arrete en
 * attendant la suite, elle ne redemarre pas au chapitre 1 : relancer l'ouverture serait
 * dire au joueur qu'il a tout perdu.
 */
function djHistoireAvance(sv) {
  if (!sv) return false;
  var h = djHistoireEtat(sv);
  if (!h) return false;
  var i = h.i + 1;
  var suite = h.ch.pas[i];
  if (suite && suite.fin) {
    if (h.n < djChapMax()) { sv.chapitre = h.n + 1; sv.chapPas = 0; }
    /* PLUS RIEN D'ECRIT : le curseur passe DERRIERE le dernier pas, et non dessus. Pose
     * sur le `fin` lui-meme, l'etat se declarait « pas fini » (`fini` compare le curseur a
     * la longueur) et le comptoir de depart aurait cherche indefiniment une scene a
     * jouer. Le chapitre est fini quand il ne reste rien, pas quand il reste sa derniere
     * ligne. */
    else { sv.chapitre = h.n; sv.chapPas = h.ch.pas.length; }
  } else {
    sv.chapitre = h.n;
    sv.chapPas = i;
  }
  if (typeof djSauveEcrit === 'function') djSauveEcrit();
  return true;
}

/**
 * LE BATTEMENT DE L'HISTOIRE, et il y en a UN PAR CARTOUCHE — jamais deux a la fois.
 *
 * En local c'est la veille du village qui l'appelle (`djVilleVeille`, dans
 * `donjon-ecran.js`) ; en ligne c'est l'arbitre (`villeVie` dans `lib/duo.js`, pousse
 * toutes les 400 ms par `bin/duo.js`). Les deux ne tournent jamais ensemble : l'arcade
 * ne charge pas le salon, et le salon ne charge pas `donjon-ecran.js`. C'est la MEME
 * structure qui garantit deja qu'une seule horloge fait marcher les badauds, et c'est
 * elle qui garantit ici qu'une replique ne se pose pas deux fois.
 *
 * Il n'y a plus de test de mode : il y avait un `DJ_MODE !== 'histoire'` ici le temps
 * d'une matinee, et c'est justement ce qui empechait l'histoire de se jouer dans les deux
 * cartouches.
 */
function djHistoireTic(e, sv) { return djHistoireJoue(e, sv); }

/* ====================================== CE QUE L'HISTOIRE IMPOSE ==================
 *
 * UNE DESCENTE QUI SERT UN CHAPITRE N'EST PAS UNE DESCENTE ORDINAIRE. Trois choses y
 * changent, et la decision du 2 octobre 2026 dit pourquoi :
 *
 *   — L'EQUIPAGE EST IMPOSE : Carapuce, Wushours, Goinfrex, et eux seuls. Un chapitre ne
 *     peut pas etre joue par une equipe inconnue — c'est le point 5 (le partenaire porte
 *     toute l'emotion, donc il faut savoir QUI il est), et c'est la seule facon de regler
 *     la difficulte d'un combat. On ne calibre pas contre une equipe qu'on ne connait pas.
 *   — PAS DE DORMEUR. Il occuperait la troisieme place, qui appartient a Goinfrex.
 *   — LE GARDIEN EST NOMME par le chapitre, et non tire du pot du biome.
 *
 * ET LE DECLENCHEUR N'EST PAS « LA PREMIERE FOIS QU'ON Y VA ». La question se pose
 * naturellement, et la reponse est non : on peut TOMBER au fond d'un donjon d'histoire, et
 * la regle de chute nous renvoie au bourg les mains vides. Avec « la premiere visite »
 * pour critere, la deuxieme tentative — celle qui compte, celle ou l'on a appris le donjon
 * — se ferait avec les recrues, et l'equipage impose s'evaporerait exactement au moment ou
 * il sert. Le critere est l'OBJECTIF : un donjon est un donjon d'histoire tant que le
 * chapitre qui l'a ouvert n'est pas boucle. Apres, on y redescend librement.
 * ================================================================================= */

/** LA DESCENTE QUE LE CHAPITRE ATTEND, ou rien. C'est elle qui porte le drapeau : le pas
 *  en cours est un pas `donjon`, donc cette descente-ci sert un chapitre. */
function djHistoireDescente(sv) {
  var h = djHistoireEtat(sv);
  return (h && h.pas && h.pas.donjon) ? h.pas.donjon : null;
}

/** L'EQUIPAGE IMPOSE, dans l'ordre des places. Lu par le depart, en local comme en ligne ;
 *  `DJ_VOIX` est la seule liste, et `place` y dit le rang — deux listes finiraient par se
 *  contredire. */
function djHistoireEquipe() {
  return Object.keys(DJ_VOIX).sort(function (a, b) {
    return DJ_VOIX[a].place - DJ_VOIX[b].place;
  });
}

/**
 * INSCRIRE LES TROIS HEROS DANS LA POCHE, et c'est ici plutot que dans l'ecran parce que
 * les DEUX cartouches en ont besoin : l'arcade avant `djLance`, le salon avant sa
 * descente. Ecrite une fois ailleurs, elle aurait donne un Carapuce de niveau 5 en local
 * et de niveau 10 en ligne (le defaut du salon), sur la MEME sauvegarde.
 *
 * Les trois sont la poche de depart de toute sauvegarde (`djSauveNeuve`), mais une partie
 * a pu etre jouee longtemps et relue d'un fichier qui n'en portait qu'un. On n'ajoute donc
 * que ce qui MANQUE, et on ne ramene personne a 5 : une equipe montee garde ses niveaux,
 * c'est la meme poche et c'est le meme jeu.
 *
 * Rend `true` quand elle a ecrit — c'est a l'appelant d'enregistrer, les deux cotes ne
 * sauvegardant pas de la meme facon.
 */
function djHistoirePoche(sv) {
  if (!sv) return false;
  sv.equipe = sv.equipe || {};
  var depart = (typeof DJ_DEPART !== 'undefined') ? DJ_DEPART : 5;
  var ecrit = false;
  djHistoireEquipe().forEach(function (id) {
    if (!sv.equipe[id]) { sv.equipe[id] = { n: depart, xp: 0 }; ecrit = true; }
  });
  return ecrit;
}

/**
 * LE GARDIEN IMPOSE. `niveau` est un ECART sur l'equipe et non un niveau absolu : au
 * chapitre 1 il vaut -1, donc le chapardeur est EN DESSOUS de nous, ce qu'aucune descente
 * ordinaire ne fait jamais (`djBossForce` donne +2 a +6). C'est le cran 1 de l'echelle, et
 * c'est tout le sujet du premier mechant : on ne perd pas un combat, on perd un objet.
 *
 * Un ecart absolu aurait ete juste au chapitre 1 et faux pour toujours : on redescend un
 * donjon d'histoire avec une equipe montee entre-temps, et un Rattata de niveau 4 en face
 * d'une equipe de 20 n'est plus un chapardeur, c'est un decor.
 */
function djHistoireGardien(e) {
  var g = e && e.gardien;
  if (!g || !g.espece) return null;
  var base = (typeof djNiveauEquipe === 'function') ? Math.round(djNiveauEquipe(e)) : 5;
  return {
    espece: g.espece,
    nom: g.nom || '',
    niveau: Math.max(2, base + Math.round(g.niveau || 0)),
    gardes: Math.max(0, Math.min(4, Math.round(g.gardes || 0))),
  };
}

/** UNE DESCENTE QUI SERT UN CHAPITRE. Le drapeau est pose sur l'etat au depart, et c'est
 *  lui — et non le mode — que lisent le dormeur et la grille : apres un chapitre boucle on
 *  redescend le MEME donjon librement, en mode histoire, recrues comprises. */
function djHistoireEnCours(e) { return !!(e && e.histoire); }
