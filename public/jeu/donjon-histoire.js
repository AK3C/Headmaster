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
        { qui: 'munchlax', texte: 'Il est parti. Direction {donjon}. Je l’ai vu.' },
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

  /* ============================ CHAPITRE 2 ============================= */
  /* CRAN 1 DE L'ECHELLE, DEUXIEME COUCHE : encore un vol, encore des petits — mais ils sont
   * DEUX (`gardes: 1`), et c'est la seule chose qui change. Le chapitre 1 a appris qu'on perd
   * un objet ; celui-ci apprend qu'on peut le perdre deux fois de suite.
   *
   * ET IL OUVRE UN LIEU (point 16 : la recompense d'un chapitre est un endroit, pas un objet).
   * Le refectoire existe depuis le 2 octobre et personne n'avait de raison d'y entrer.
   */
  {
    titre: 'Les provisions du réfectoire',
    pas: [
      { ou: 'refectoire', dit: [
        { scene: 'Le réfectoire, au matin. Les tables sont dressées. Les réserves, elles, sont vides.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Tout. Ils ont tout pris. Même le sel.' },
        { qui: 'squirtle', texte: 'Impossible. J’ai mangé ici hier soir, il y avait un tonneau entier.' },
        { qui: 'kubfu', texte: 'Il y avait deux tonneaux. Tu en as fini un.' },
        { qui: 'squirtle', texte: 'Je ne m’en souviens pas, donc ça n’a pas eu lieu.' },
        { qui: 'kubfu', texte: 'C’est une méthode. Ce n’est pas une bonne méthode.' },
        { qui: 'munchlax', texte: 'Ça va aller. Respire. On va les chercher.' },
        { scene: 'Keunotor pose un torchon sur une table vide et ne dit plus rien.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Dans la guilde, Trousselin punaise une feuille au tableau et l’aplatit deux fois.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Deux silhouettes. Une ronde, une qui vole. Direction les Plaines.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'C’est une mission, pas une promenade. On note les sorties.' },
        { qui: 'kubfu', texte: 'Nosferapti ne vole pas droit. Il ne voit presque rien. Il suit les odeurs.' },
        { qui: 'squirtle', texte: 'Donc on sent le sel. Parfait. On a un circuit.' },
        { qui: 'kubfu', texte: 'Tu n’as pas de circuit. Tu as une direction.' },
        { qui: 'squirtle', texte: 'Une direction, c’est un circuit qu’on n’a pas encore mesuré.' },
        { qui: 'munchlax', texte: 'Elle est bien, cette phrase. Garde-la.' },
        { scene: 'Trousselin les regarde sortir, et vérifie la punaise une troisième fois.' },
      ] },
      { donjon: { palier: 2, etages: 3,
        gardien: { espece: 'zubat', nom: 'NOSFERAPTI', niveau: -1, gardes: 1 } } },
      { ou: 'place', dit: [
        { scene: 'Retour sur la place, deux sacs sur le dos. Le sel a survécu, le reste moins.' },
        { qui: 'squirtle', texte: 'Quatorze étages en quatre minutes ! Enfin, trois. Enfin, l’équivalent.' },
        { qui: 'kubfu', texte: 'Trois étages. Pas quatorze. Et onze minutes.' },
        { qui: 'squirtle', texte: 'Tu comptes les pauses. Un vrai chrono ne compte pas les pauses.' },
        { qui: 'kubfu', texte: 'Un vrai chrono compte tout. C’est la définition d’un chrono.' },
        { qui: 'munchlax', texte: 'Il compte tout. C’est pour ça qu’on l’emmène.' },
        { scene: 'Keunotor arrive au petit trot, voit les sacs, et repart vers ses fourneaux.' },
        { scene: 'Le réfectoire sert à nouveau à partir de ce soir.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, la nouvelle est déjà là, et elle a grossi en chemin.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je disais justement à Héliatronc qu’il y en avait quinze.' },
        { qui: 'kubfu', texte: 'Deux.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Quinze, c’est mieux à raconter. Deux, c’est mieux à vivre.' },
        { qui: 'squirtle', texte: 'Les deux me vont. Mets-moi dans les quinze.' },
        { qui: 'munchlax', texte: 'Lui, je le connais. Les autres non.' },
        { scene: 'Racaillou repart vers quelqu’un d’autre, comme toujours.' },
      ] },
      { ou: 'refectoire', heure: 'soir', dit: [
        { scene: 'Le soir. Trois assiettes pleines, une quatrième que personne n’a demandée.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Celle-là, c’est pour la plaque. Elle a fait le voyage aussi.' },
        { qui: 'squirtle', texte: 'Tu entends ça ? Elle a son assiette. ELLE A SON ASSIETTE.' },
        { qui: 'kubfu', texte: 'Une plaque ne mange pas. C’est une attention, pas un repas.' },
        { qui: 'squirtle', texte: 'C’est la plus belle chose qu’on m’ait dite cette saison.' },
        { qui: 'munchlax', texte: 'Laisse-le. Il est content.' },
        { scene: 'La plaque numéro 14 est posée contre un verre, l’éraflure vers la salle.' },
        { scene: 'Sur l’envers, sous la crasse, il y a d’autres chiffres. Personne ne les voit.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 3 ============================= */
  /* CRAN 2 — LE HORS-LA-LOI LOCAL : il a un nom, une tete, et une PRIME. C'est ici que le
   * tableau des missions prend son sens narratif (point 9 : les missions vivent A COTE de
   * l'histoire, mais un avis de recherche est une affiche, pas une scene).
   *
   * Soporifik se fait passer pour un guide : c'est le Drowzee d'Explorers, releve dans
   * `jeux.md`, et la raison pour laquelle on ne suit jamais quelqu'un qui propose un
   * raccourci. Son niveau est a +2 — le premier mechant du jeu qui soit AU-DESSUS de nous.
   */
  {
    titre: 'L’affiche du marais',
    pas: [
      { ou: 'guilde', dit: [
        { scene: 'Une affiche neuve au tableau, plus grande que les autres. Un visage, et un chiffre.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Soporifik. Il propose des raccourcis aux jeunes. Trois ne sont pas rentrés.' },
        { qui: 'squirtle', texte: 'Un guide ! Moi aussi je guide. Enfin, j’emmène. C’est pareil en mieux.' },
        { qui: 'kubfu', texte: 'Ce n’est pas pareil. Lui, il emmène et il ne ramène pas.' },
        { qui: 'squirtle', texte: 'Dit comme ça.' },
        { scene: 'Le mot « prime » est écrit en rouge, et personne dans la salle ne regarde ailleurs.' },
        { qui: 'munchlax', texte: 'On y va. Pas pour la prime.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'La prime est quand même là. Je la note.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, un Taupiqueur parle vite, trop vite, et s’arrête au milieu d’une phrase.' },
        { qui: 'diglett', nom: 'TAUPIQUEUR', texte: 'Il connaît les noms. Il savait le mien. C’est pour ça qu’on le suit.' },
        { qui: 'kubfu', texte: 'Il lit les affiches de mission. Les noms y sont écrits. Ce n’est pas un don.' },
        { qui: 'squirtle', texte: 'Donc il triche. Je connais ça. On appelle ça partir avant le feu vert.' },
        { qui: 'diglett', nom: 'TAUPIQUEUR', texte: 'Il a dit qu’il connaissait ma mère. Il a dit son nom aussi.' },
        { qui: 'kubfu', texte: 'Ta mère a déposé une mission le mois dernier. Son nom est au tableau.' },
        { scene: 'Le Taupiqueur se tait. Il n’avait pas pensé à regarder le tableau.' },
        { qui: 'munchlax', texte: 'Merci. Rentre chez toi. On s’en occupe.' },
        { scene: 'Le Taupiqueur disparaît dans le sol. Son chapeau reste une seconde, puis non.' },
      ] },
      { ou: 'plage', dit: [
        { scene: 'Avant de partir, Carapuce trace deux lignes dans le sable et pose un caillou.' },
        { qui: 'squirtle', texte: 'Le marais, c’est de la boue. La boue, c’est du gras sur le bitume.' },
        { qui: 'squirtle', texte: 'On ne freine pas dans le gras. On ralentit AVANT et on passe large.' },
        { qui: 'kubfu', texte: 'C’est le premier conseil de course qui serve à quelque chose.' },
        { qui: 'squirtle', texte: 'J’en ai quatre-vingts. Tu n’en écoutes jamais aucun.' },
        { qui: 'munchlax', texte: 'Il écoute. Il les range.' },
        { scene: 'Wushours ramasse le caillou et le met dans son sac, sans explication.' },
      ] },
      { donjon: { palier: 3, etages: 4,
        gardien: { espece: 'drowzee', nom: 'SOPORIFIK', niveau: 2, gardes: 0 } } },
      { ou: 'place', dit: [
        { scene: 'La place, en fin de journée. Les trois jeunes marchent derrière, encore sonnés.' },
        { qui: 'squirtle', texte: 'Il a essayé de m’endormir. MOI. Je dors quatre heures par nuit en saison.' },
        { qui: 'kubfu', texte: 'Tu dors neuf heures. Je t’ai compté. Deux fois.' },
        { qui: 'squirtle', texte: 'Tu m’as compté ? C’est flatteur, en fait.' },
        { qui: 'munchlax', texte: 'Il t’a compté parce que tu ronfles. Moi aussi je t’ai compté.' },
        { scene: 'Trousselin décroche l’affiche et la plie en quatre, soigneusement, sans la jeter.' },
        { scene: 'La prime est versée au réfectoire. Keunotor a commandé deux tonneaux.' },
      ] },
      { ou: 'refectoire', dit: [
        { scene: 'Le soir, Keunotor sort le caillou du sac de Wushours et le pose sur la table.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Ça vient du marais, ça. Ça ne vient pas de la plage.' },
        { qui: 'kubfu', texte: 'Je l’ai pris sur la plage. Ce matin.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Alors la plage a reçu de la visite.' },
        { scene: 'Personne ne relève. On mange. Le caillou reste au milieu des assiettes.' },
        { qui: 'munchlax', texte: 'On a le temps. On a toujours eu le temps.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 4 ============================= */
  /* CRAN 2, SECONDE PRISE, ET IL FAUT QU'ELLE CHANGE DE REGISTRE — la courbe du releve le dit
   * noir sur blanc : « un cran peut redescendre en niveau s'il change de registre ». Soporifik
   * mentait ; Machopeur, lui, ne cache rien — il tient un passage et il fait payer.
   *
   * LE CHAPITRE SERT LA VOIX DE WUSHOURS, et c'est sa fiche qui l'exige : « il connait des
   * choses d'une precision inutile — jusqu'au jour ou c'est exactement ce qu'il fallait
   * savoir ». Il donne le renseignement en arrivant, personne ne l'ecoute, et c'est lui qui
   * resout le chapitre. On ne le dit pas : on le MONTRE, et il n'en tire aucune gloire.
   */
  {
    titre: 'Celui qui tenait le mont',
    pas: [
      { ou: 'plage', dit: [
        { scene: 'La plage au matin. Carapuce trace un circuit dans le sable avec sa queue.' },
        { qui: 'squirtle', texte: 'La Corniche. Virage 4. C’est là que tout le monde se plante, moi compris.' },
        { qui: 'squirtle', texte: 'Mon rival, lui, freinait trois mètres plus tard. Trois dixièmes gagnés.' },
        { qui: 'kubfu', texte: 'Trois dixièmes perdus. Il a gagné le championnat, pas toi.' },
        { qui: 'squirtle', texte: 'Il a gagné le championnat. J’ai gagné le virage. Ce n’est pas la même chose.' },
        { qui: 'kubfu', texte: 'Non. Ce n’est pas la même chose.' },
        { qui: 'munchlax', texte: 'Vous deux, c’est bon. On s’assoit cinq minutes.' },
        { scene: 'Des mineurs remontent du sentier du mont, les mains vides, et ne saluent personne.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Dans la guilde, Grodoudou écoute sans parler, puis ouvre les yeux d’un coup.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Le Mont Sélénite appartient à tout le monde. Depuis toujours.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Quelqu’un a décidé le contraire. Allez lui dire que non.' },
        { qui: 'kubfu', texte: 'Machopeur. Quatre bras, et il porte deux fois son poids toute la journée.' },
        { qui: 'kubfu', texte: 'La galerie du haut rejoint la basse au quatrième étage. C’est écrit sur le plan.' },
        { qui: 'squirtle', texte: 'Donc on ne le pousse pas. On le double.' },
        { qui: 'kubfu', texte: 'C’est un couloir. On ne double pas dans un couloir.' },
        { scene: 'Grodoudou referme les yeux. L’entretien est terminé, et il n’a pas bougé.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, les mineurs sont assis à trois tables et n’ont rien commandé.' },
        { qui: 'gurdurr', nom: 'OUVRIFIER', texte: 'Il prend la moitié. On accepte parce que la moitié vaut mieux que rien.' },
        { qui: 'squirtle', texte: 'La moitié de quoi ? La moitié de votre journée ?' },
        { qui: 'gurdurr', nom: 'OUVRIFIER', texte: 'La moitié de la pierre. Et il choisit laquelle.' },
        { qui: 'munchlax', texte: 'Je ne suis pas sympa avec les gens. Mais ça, ça ne va pas.' },
        { qui: 'kubfu', texte: 'Vous passez tous par le haut. Il n’y a qu’un seul endroit à tenir.' },
        { scene: 'Un mineur relève la tête. Personne n’avait formulé la chose comme ça.' },
      ] },
      { donjon: { palier: 4, etages: 4,
        gardien: { espece: 'machoke', nom: 'MACHOPEUR', niveau: 2, gardes: 1 } } },
      { ou: 'place', dit: [
        { scene: 'Sur la place, les mineurs repassent avec leurs sacs. Cette fois ils saluent.' },
        { qui: 'kubfu', texte: 'Il bloquait la galerie du haut. Elle rejoint la basse au quatrième étage.' },
        { qui: 'kubfu', texte: 'Je l’avais dit en arrivant. Personne n’a écouté.' },
        { qui: 'squirtle', texte: 'J’ai écouté ! J’ai juste écouté après.' },
        { qui: 'munchlax', texte: 'Il a raison. Tu avais raison. On continue.' },
        { scene: 'Wushours ne répond pas. Il lisse sa fourrure, trois couches, très lentement.' },
        { scene: 'Ouvrifier laisse une pierre plate devant la guilde. Personne ne la réclame.' },
      ] },
      { ou: 'refectoire', dit: [
        { scene: 'Le soir, la pierre plate d’Ouvrifier est posée au milieu de la table.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Elle vient du mont. Elle est taillée. On ne taille pas pour rien.' },
        { qui: 'kubfu', texte: 'Six côtés. Toutes les pierres du tracé de la Corniche ont six côtés.' },
        { qui: 'squirtle', texte: 'Comment tu sais ça, toi ?' },
        { qui: 'kubfu', texte: 'Tu m’y as emmené. Tu ne t’en souviens pas. Tu parlais.' },
        { qui: 'squirtle', texte: 'Je parlais de quoi ?' },
        { qui: 'kubfu', texte: 'De toi. Pendant deux heures. C’était très agréable.' },
        { qui: 'munchlax', texte: 'Il ne se moque pas. Il rectifie. Ce n’est pas pareil.' },
        { scene: 'Keunotor retourne la pierre. Dessous, usé jusqu’au fantôme : un chiffre.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit, au dortoir. Carapuce ne dort pas et fait semblant de dormir.' },
        { qui: 'squirtle', texte: 'Dis. Les circuits. Tu crois qu’ils existaient avant nous ?' },
        { qui: 'kubfu', texte: 'Oui. Les tracés sont plus vieux que la guilde. Les pierres sont posées à la main.' },
        { qui: 'squirtle', texte: 'À la main. Quelle main ?' },
        { qui: 'kubfu', texte: 'Je ne sais pas. C’est la première fois que je dis ça.' },
        { scene: 'Personne ne répond. Goinfrex dort déjà, ou fait très bien semblant.' },
        { scene: 'La pierre plate d’Ouvrifier est la même que les pierres du tracé de la Corniche.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 5 ============================= */
  /* CRAN 3 — LA BANDE RIVALE : « elle ne vole pas un objet, elle vole ta PLACE », et elle
   * REVIENT (point 21, et la regle du releve : un mechant qui ne revient pas n'existe pas).
   * Moufflair parait trois fois — ici, au chapitre 9 ou il perd, et au 13 ou la bande se brise.
   *
   * ET C'EST LE DONJON QU'ON DOIT PERDRE (point 26). Pas mecaniquement : le moteur ne sait pas
   * faire echouer une descente reussie, et il n'a pas a l'apprendre pour ca — `djHistoireAvance`
   * franchit le pas quand le donjon est boucle, point. On la perd DANS LE RECIT : on descend,
   * on gagne en bas, et la bande a signe le rapport pendant ce temps-la. La defaite est au
   * tableau, pas au fond. C'est la seule facon honnete de servir le point 26 sans mentir au
   * joueur sur ce qu'il vient de reussir.
   */
  {
    titre: 'La Team Moufflair',
    pas: [
      { ou: 'guilde', dit: [
        { scene: 'Trois silhouettes devant le tableau. Celle du milieu sent très fort.' },
        { qui: 'skuntank', nom: 'MOUFFLAIR', texte: 'On a lu votre mission. On l’a trouvée bien. On la prend.' },
        { qui: 'squirtle', texte: 'C’est écrit à notre nom. Il y a un nom sur la feuille.' },
        { qui: 'toxicroak', nom: 'COATOX', texte: 'Il y avait. Les feuilles, ça s’abîme.' },
        { qui: 'kubfu', texte: 'Elle ne s’est pas abîmée. Elle a été décrochée. Le trou de punaise est en haut.' },
        { qui: 'skuntank', nom: 'MOUFFLAIR', texte: 'Il compte les trous. Adorable.' },
        { qui: 'munchlax', texte: 'Laisse. On descend quand même.' },
        { scene: 'La bande sort en riant. Trousselin regarde le tableau et ne corrige rien.' },
      ] },
      { ou: 'place', dit: [
        { scene: 'Sur la place, Carapuce fait trois fois le tour de la fontaine sans s’arrêter.' },
        { qui: 'squirtle', texte: 'On part maintenant. On arrive avant eux. On gagne au chrono.' },
        { qui: 'kubfu', texte: 'Ils sont partis il y a une heure. Le chrono est déjà perdu.' },
        { qui: 'squirtle', texte: 'Alors on gagne autrement. Il y a toujours un autrement.' },
        { qui: 'kubfu', texte: 'Pas toujours. Souvent.' },
        { qui: 'munchlax', texte: 'Il n’y en a pas toujours. Mais on descend.' },
        { scene: 'La Grotte Azurée est à treize étages du bourg. Ils en ont fait quatre d’avance.' },
      ] },
      { donjon: { palier: 5, etages: 4,
        gardien: { espece: 'skuntank', nom: 'MOUFFLAIR', niveau: 3, gardes: 2 } } },
      { ou: 'guilde', dit: [
        { scene: 'Le rapport est déjà au tableau. Trois signatures, et aucune n’est la nôtre.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'C’est signé. Je ne peux rien faire contre une signature.' },
        { qui: 'squirtle', texte: 'On les a battus EN BAS. Je les ai vus partir.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Battus en bas, signé en haut. C’est le haut qui compte.' },
        { qui: 'kubfu', texte: 'Alors le tableau ne dit pas ce qui s’est passé. Il dit qui est remonté premier.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'C’est exactement ce qu’il dit. Depuis toujours.' },
        { qui: 'munchlax', texte: 'Posez ça. On mange.' },
        { scene: 'Personne ne mange. La plaque numéro 14 reste sur la table du réfectoire.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, personne ne parle de la descente. Tout le monde parle du rapport.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je disais justement à Ramboum que ça s’était déjà vu.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Il y a longtemps. Une écurie entière rayée d’un championnat.' },
        { qui: 'squirtle', texte: 'Rayée ? On ne raye pas une écurie. On la bat.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Celle-là, on l’a rayée. Numéros compris.' },
        { qui: 'kubfu', texte: 'Quels numéros ?' },
        { scene: 'Racaillou hausse ses épaules de pierre et repart vers quelqu’un d’autre.' },
        { scene: 'Sur la table du réfectoire, la plaque numéro 14 n’a pas bougé.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit. Trois lits, et personne qui dort vraiment.' },
        { qui: 'squirtle', texte: 'J’ai perdu un championnat sur trois dixièmes. Ça, c’était une course.' },
        { qui: 'squirtle', texte: 'Aujourd’hui, ce n’était pas une course.' },
        { qui: 'kubfu', texte: 'Non. Aujourd’hui, c’était un vol.' },
        { qui: 'squirtle', texte: 'Merci.' },
        { qui: 'munchlax', texte: 'Dormez. On les reverra.' },
        { scene: 'On les reverra.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 6 ============================= */
  /* POINT 22 — LA LEGENDE EST RACONTEE AVANT D'ETRE VECUE. « Le plaisir n'est pas la
   * surprise, c'est la RECONNAISSANCE » : on apprend la prophetie au tiers du jeu et on la
   * traverse a la fin. Tout ce qui se dit ici sera revu au chapitre 16, puis vecu au 20.
   *
   * ET LA FRESQUE EST LA LORE REELLE DU POKEMON, pas une invention : le Pokedex de Motorizard
   * dit qu'il « porte quelqu'un sur son dos depuis dix mille ans, des fresques l'attestent »,
   * et que « la chaleur de son passager lui donne de l'energie ». Le releve de `personnages.md`
   * appelle cette ligne la plus precieuse des trois. Le chapitre ne fait que la montrer : on
   * voit une silhouette sur le dos d'un Motorizard, et ce n'est pas un Pokemon.
   *
   * Cran 4 commence ici — la BETE DU LIEU : Spiritomb ne vole rien, il garde une salle.
   */
  {
    titre: 'La fresque d’Alpha',
    pas: [
      { ou: 'guilde', dit: [
        { scene: 'Trousselin trie des feuilles qui n’ont rien à voir avec le tableau, et vite.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Les Ruines d’Alpha. Un mur s’est effondré. Il y a une salle derrière.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'On relève, on note, on remonte. On ne lit rien. C’est la procédure.' },
        { qui: 'kubfu', texte: 'Il n’y a pas de procédure pour lire. On lit ou on ne lit pas.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Alors ne lisez pas.' },
        { qui: 'squirtle', texte: 'Pourquoi il dit ça comme ça ?' },
        { qui: 'munchlax', texte: 'Je ne sais pas. Mais il l’a dit comme ça.' },
        { scene: 'Trousselin part avant la fin de la phrase, ses feuilles serrées contre lui.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, Racaillou a déjà la nouvelle, et il a attendu quelqu’un pour la donner.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Un mur tombé aux Ruines. Ça n’était pas tombé depuis mille ans.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je disais justement à Héliatronc : les murs ne tombent pas seuls.' },
        { qui: 'kubfu', texte: 'Les murs tombent seuls. C’est leur façon la plus fréquente de tomber.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Pas ceux-là.' },
        { qui: 'squirtle', texte: 'Il y a quoi derrière ?' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Des images. C’est tout ce qu’on m’a dit. Des images.' },
        { scene: 'Il repart. Pour la première fois, il n’a pas l’air content de sa rumeur.' },
      ] },
      { donjon: { palier: 6, etages: 5,
        gardien: { espece: 'spiritomb', nom: 'SPIRITOMB', niveau: 4, gardes: 2 } } },
      { ou: 'place', dit: [
        { scene: 'On est remontés avec un relevé, et avec autre chose qu’on n’a pas noté.' },
        { scene: 'Sur le mur de la salle : un Motorizard lancé, et une silhouette sur son dos.' },
        { qui: 'kubfu', texte: 'Deux bras. Deux jambes. Pas de queue. Ce n’est pas un Pokémon.' },
        { qui: 'squirtle', texte: 'C’est un passager. C’est forcément un passager.' },
        { qui: 'squirtle', texte: '« La chaleur du passager réchauffe la monture. » On le dit encore aujourd’hui.' },
        { qui: 'kubfu', texte: 'On le dit. Personne ne sait plus de qui on le dit.' },
        { qui: 'munchlax', texte: 'Asseyez-vous. Après vous déciderez.' },
        { scene: 'Personne ne s’assoit. La fresque est vieille de dix mille ans, et elle est nette.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Trousselin prend le relevé, le lit, et ne pose aucune question sur la salle.' },
        { qui: 'squirtle', texte: 'Tu ne demandes pas ce qu’il y avait derrière le mur ?' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Vous avez relevé. J’ai noté. C’est fini.' },
        { qui: 'kubfu', texte: 'Il y avait une silhouette sur le dos d’un Motorizard. Je peux la redessiner.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Ne la redessinez pas.' },
        { scene: 'Il range le relevé dans un tiroir qu’il ferme à clé, et il n’y a qu’un tiroir.' },
        { qui: 'munchlax', texte: 'Lui, je ne le connais pas. Je croyais que si.' },
        { scene: 'Au fond de la salle, Grodoudou n’a pas ouvert les yeux une seule fois.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit. Carapuce a posé la plaque numéro 14 sur le rebord, face à la fenêtre.' },
        { qui: 'squirtle', texte: 'Quatorze. Une écurie a quatorze voitures, ou quatorze pilotes.' },
        { qui: 'squirtle', texte: 'Donc il y avait treize autres plaques. Et treize autres pilotes.' },
        { qui: 'kubfu', texte: 'Sur l’envers il y a d’autres chiffres. Je les ai vus au réfectoire.' },
        { qui: 'squirtle', texte: 'Lis-les.' },
        { qui: 'kubfu', texte: 'Pas ce soir. Il faut les nettoyer, et je ne veux pas rayer ce qui reste.' },
        { scene: 'Il la pose à plat, l’éraflure vers le haut, et souffle dessus. Rien de plus.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 7 ============================= */
  /* POINT 13, EN PLEIN : le monde est MALADE avant d'etre menace. De la neige sur les Plaines
   * de Vertu, un gel qui descend trop bas, et personne qui sache dire pourquoi. La meteo du
   * donjon (objectif 5) porte le chapitre a elle seule.
   *
   * CRAN 4 — LA BETE DU LIEU : « un proprietaire, pas un criminel ». Artikodin ne veut rien
   * voler ; il defend une montagne et il est RENDU FOU par le desordre du monde. C'est le cran
   * le plus long de l'echelle, et le plus facile a ecrire de travers : on est tente d'en faire
   * un mechant. Il n'en est pas un, et aucune replique ne doit le traiter comme tel.
   */
  {
    titre: 'Le froid qui n’était pas prévu',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Il neige sur la place. On est au milieu de la saison chaude.' },
        { qui: 'squirtle', texte: 'De la neige. Sur la ligne droite. Ça n’arrive jamais.' },
        { qui: 'kubfu', texte: 'Ça n’est jamais arrivé ici. Une fois aux Plaines, il y a soixante ans.' },
        { qui: 'squirtle', texte: 'Soixante ans. Donc une fois par vie. Donc c’est notre tour.' },
        { qui: 'kubfu', texte: 'Ce n’est pas comme ça que marchent les tours.' },
        { qui: 'munchlax', texte: 'Il fait froid. On rentre.' },
        { scene: 'Un badaud ramasse de la neige, la regarde fondre, et la ramasse encore.' },
        { scene: 'Au nord, l’Antre Glacial est visible depuis la place. Ça n’était jamais arrivé.' },
      ] },
      { ou: 'refectoire', dit: [
        { scene: 'Keunotor a sorti les réserves d’hiver. On est en été.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'J’ai tout ce qu’il faut pour deux semaines. Pas pour deux mois.' },
        { qui: 'squirtle', texte: 'Deux mois ! On ne gèle pas deux mois.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Je dis ce que je compte. Je ne dis pas ce qui arrive.' },
        { qui: 'kubfu', texte: 'C’est la bonne façon de le dire.' },
        { qui: 'munchlax', texte: 'Tu as de quoi pour nous trois ?' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Pour vous trois, toujours.' },
        { scene: 'Il remplit quatre assiettes. La quatrième est devenue une habitude.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Grodoudou se lève. C’est la première fois qu’on le voit debout.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Quelqu’un là-haut a peur. Le froid, c’est de la peur qui descend.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Allez-y. Ne le combattez pas plus qu’il ne faut.' },
        { qui: 'kubfu', texte: 'Artikodin. Il n’attaque pas en premier. C’est dans toutes les fiches.' },
        { qui: 'squirtle', texte: 'Alors on n’attaque pas en premier non plus.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'C’est un oiseau de légende. On ne monte pas voir une légende.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'On y est déjà monté. Toi, tu notais.' },
        { scene: 'Trousselin ne répond pas. Grodoudou se rassoit, et referme les yeux.' },
      ] },
      { donjon: { palier: 7, etages: 5,
        gardien: { espece: 'articuno', nom: 'ARTIKODIN', niveau: 4, gardes: 0 } } },
      { ou: 'place', dit: [
        { scene: 'La neige s’arrête dans la nuit. Au matin, la place est mouillée et c’est tout.' },
        { qui: 'squirtle', texte: 'Il ne nous a pas attaqués. Il s’est mis en travers, et il a attendu.' },
        { qui: 'kubfu', texte: 'Il gardait quelque chose. Il y avait une arche gelée derrière lui.' },
        { qui: 'squirtle', texte: 'Une arche. Comme une arrivée de course.' },
        { qui: 'kubfu', texte: 'Comme une arche. Je ne dirai pas plus que ce que j’ai vu.' },
        { qui: 'munchlax', texte: 'Ça va aller. Respire.' },
        { scene: 'Sur la fresque relevée aux Ruines, il y avait une arche. On ne l’avait pas notée.' },
        { scene: 'Le froid s’est arrêté, mais il n’est pas parti. Il est remonté.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, personne ne parle de la neige. Tout le monde parle du bruit du nord.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je disais justement à Taupiqueur : ça sonne comme une machine.' },
        { qui: 'kubfu', texte: 'Il n’y a pas de machine au nord. Il y a une centrale, et elle est éteinte.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Elle était éteinte.' },
        { qui: 'squirtle', texte: 'Elle était éteinte quand ?' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Hier.' },
        { scene: 'Racaillou ne repart pas tout de suite. Il reste, et c’est très inhabituel.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 8 ============================= */
  /* POINT 13 ENCORE, MAIS EN CHIFFRES — et c'est le chapitre de Wushours : la precision
   * inutile devient le fil de l'histoire. Les surtensions suivent un CALENDRIER, et ce
   * calendrier est celui d'une saison de courses qui n'a jamais eu lieu. C'est la premiere
   * fois que les deux sujets des deux personnages — les courses, les chiffres — se touchent.
   *
   * Cran 4 : Elecsprint garde une salle de machines qu'il ne comprend pas lui non plus.
   */
  {
    titre: 'La centrale qui s’est rallumée',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Les lampes de la place s’allument en plein jour, trois fois, à intervalle égal.' },
        { qui: 'kubfu', texte: 'Onze secondes. Onze. Onze. Ce n’est pas une panne, c’est un rythme.' },
        { qui: 'squirtle', texte: 'Onze secondes, c’est un tour de la Corniche en qualif. À peu près.' },
        { qui: 'kubfu', texte: 'À peu près, non. Exactement. C’est écrit dans ta propre histoire.' },
        { qui: 'squirtle', texte: 'Attends. Répète ce que tu viens de dire.' },
        { qui: 'kubfu', texte: 'Onze secondes est le temps d’un tour. Tu l’as dit deux cents fois.' },
        { qui: 'munchlax', texte: 'Asseyez-vous. Vous allez trop vite tous les deux.' },
        { scene: 'Les lampes s’allument une quatrième fois. Onze secondes.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Wushours a posé une feuille sur le tableau, par-dessus les missions.' },
        { qui: 'kubfu', texte: 'Trois surtensions par jour. Le matin, à midi, le soir. Comme des manches.' },
        { qui: 'kubfu', texte: 'Et une de plus tous les sept jours. Comme une finale.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Enlevez ça du tableau. Le tableau est pour les missions.' },
        { qui: 'squirtle', texte: 'C’est un calendrier de championnat. C’est EXACTEMENT un calendrier.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'C’est une coïncidence, et vous allez l’enlever.' },
        { qui: 'munchlax', texte: 'Il ne l’enlèvera pas.' },
        { scene: 'La feuille reste. Trousselin la regarde toute la journée sans rien faire.' },
      ] },
      { ou: 'plage', dit: [
        { scene: 'Sur la plage, Carapuce ne trace plus de circuit. Il compte sur ses doigts.' },
        { qui: 'squirtle', texte: 'Une saison, c’est dix-huit manches. Si ça tourne depuis le début…' },
        { qui: 'kubfu', texte: 'Depuis combien de temps tourne-t-elle ?' },
        { qui: 'squirtle', texte: 'Je ne sais pas. Je sais seulement qu’elle tourne sans personne.' },
        { qui: 'kubfu', texte: 'Une saison sans pilotes. C’est le mot le plus triste que tu aies dit.' },
        { qui: 'squirtle', texte: 'Je ne suis pas triste. Je suis en retard.' },
        { qui: 'munchlax', texte: 'Tu n’es pas en retard. Tu n’étais pas né.' },
        { scene: 'La mer est tiède. Au nord, la centrale fait un bruit régulier.' },
      ] },
      { donjon: { palier: 8, etages: 5,
        gardien: { espece: 'manectric', nom: 'ÉLECSPRINT', niveau: 4, gardes: 2 } } },
      { ou: 'place', dit: [
        { scene: 'Les lampes se sont calmées. La salle des machines, en bas, ne s’est pas arrêtée.' },
        { qui: 'kubfu', texte: 'On a coupé une dérivation. Pas la source. La source est ailleurs.' },
        { qui: 'squirtle', texte: 'Il y avait des numéros peints sur les carters. Jusqu’à treize.' },
        { qui: 'kubfu', texte: 'Jusqu’à treize. Pas quatorze.' },
        { qui: 'squirtle', texte: 'Pas quatorze.' },
        { scene: 'Personne n’ajoute rien. La plaque numéro 14 est dans le sac de Carapuce.' },
        { qui: 'munchlax', texte: 'On rentre. On mange. Après on pense.' },
        { scene: 'Élecsprint n’a pas fui. Il s’est assis devant la porte qu’on venait d’ouvrir.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit. Wushours a nettoyé l’envers de la plaque avec un peu d’eau.' },
        { qui: 'kubfu', texte: 'Il y a une ligne de chiffres. Une date, et deux mots que je ne connais pas.' },
        { qui: 'squirtle', texte: 'Lis les mots.' },
        { qui: 'kubfu', texte: '« Dernière manche. » Et un nom d’écurie que personne n’utilise plus.' },
        { qui: 'squirtle', texte: 'Lis le nom.' },
        { qui: 'kubfu', texte: 'Non. Pas comme ça, pas la nuit. Demain, devant Grodoudou.' },
        { scene: 'Carapuce ne dort pas. Pour la première fois, il ne parle pas non plus.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 9 ============================= */
  /* POINT 21 — LE RIVAL DE LA GUILDE EST UN LACHE, PAS UNE MENACE : « il revient trois ou
   * quatre fois, triche, perd, et fait rire. Sans lui, la montee vers le dieu n'a aucun palier
   * comique — et c'est ce qui la rend supportable. »
   *
   * C'EST DONC UNE RESPIRATION, ET ELLE EST VOULUE JUSTE AVANT LA CHUTE DE TON. Le niveau
   * REDESCEND (+3 apres deux +4), et le releve l'autorise explicitement : « un boss faible
   * apres un fort ne casse rien tant qu'il CHANGE DE REGISTRE — une bagarre de rue au milieu
   * d'une fuite n'est pas un combat de fin de donjon. Ce qui monte sans jamais redescendre,
   * c'est l'ENJEU, pas le niveau. » Ici, la bande perd. C'est tout ce qui se passe, et c'est
   * exactement ce qu'il faut qu'il se passe.
   */
  {
    titre: 'Le retour de Moufflair',
    pas: [
      { ou: 'guilde', dit: [
        { scene: 'La feuille des surtensions est toujours au tableau. Quelqu’un a écrit dessus.' },
        { scene: '« JOLI DESSIN » — en gros, au crayon gras, et ça sent très fort.' },
        { qui: 'squirtle', texte: 'Ils sont revenus.' },
        { qui: 'kubfu', texte: 'Ils ne sont pas revenus. Ils ne sont jamais partis. L’encre est d’hier.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Je n’ai rien vu. Je note les sorties, pas les entrées.' },
        { qui: 'munchlax', texte: 'Tu notes mal.' },
        { scene: 'Au bas de la feuille, les trois signatures de la Grotte Azurée, refaites à neuf.' },
      ] },
      { ou: 'place', dit: [
        { scene: 'Les trois attendent au milieu de la place, et ils ont apporté un public.' },
        { qui: 'skuntank', nom: 'MOUFFLAIR', texte: 'Le Mont Braise. Première équipe en bas prend le rapport.' },
        { qui: 'skuntank', nom: 'MOUFFLAIR', texte: 'Vous avez le droit de refuser. Devant tout le monde.' },
        { qui: 'squirtle', texte: 'Une course. Il me propose une course.' },
        { qui: 'kubfu', texte: 'Ce n’est pas une course. Il a déjà envoyé Cradopaud devant.' },
        { qui: 'croagunk', nom: 'CRADOPAUD', texte: 'Je suis là, moi.' },
        { qui: 'kubfu', texte: 'Tu es revenu. Tes pattes sont brûlées jusqu’au genou.' },
        { scene: 'Un silence. Moufflair regarde ailleurs. Le public, lui, regarde Moufflair.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, avant le départ, Racaillou s’assoit sans y être invité.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je disais justement à Ramboum que vous alliez accepter.' },
        { qui: 'squirtle', texte: 'Évidemment qu’on accepte.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Vous avez tort. Mais vous avez raison d’avoir tort.' },
        { qui: 'kubfu', texte: 'C’est une phrase qui ne veut rien dire.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Elle veut dire : allez-y.' },
        { qui: 'munchlax', texte: 'On y va.' },
        { scene: 'Il leur laisse sa place à table, ce qu’il ne fait jamais.' },
      ] },
      { donjon: { palier: 9, etages: 6,
        gardien: { espece: 'skuntank', nom: 'MOUFFLAIR', niveau: 3, gardes: 2 } } },
      { ou: 'place', dit: [
        { scene: 'On remonte avec le rapport. Les trois autres remontent derrière, couverts de cendre.' },
        { qui: 'squirtle', texte: 'Vingt-deux minutes. Ils en ont mis trente et une. Je garde le chiffre.' },
        { qui: 'kubfu', texte: 'Tu le gardes mal. Trente et une pour eux, vingt-trois pour nous.' },
        { qui: 'squirtle', texte: 'Vingt-deux.' },
        { qui: 'kubfu', texte: 'Vingt-trois. Mais tu as gagné, donc je te laisse vingt-deux.' },
        { qui: 'squirtle', texte: 'C’est la plus belle chose que tu m’aies dite.' },
        { qui: 'skuntank', nom: 'MOUFFLAIR', texte: 'On signera la prochaine. On signe toujours une prochaine.' },
        { scene: 'Il part en traînant la patte. Coatox le suit. Cradopaud reste une seconde de trop.' },
      ] },
      { ou: 'refectoire', heure: 'soir', dit: [
        { scene: 'Le soir, Keunotor a mis cinq assiettes. Il ne dit pas pour qui est la cinquième.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Il y a un Cradopaud dehors depuis une heure. Il ne frappe pas.' },
        { qui: 'squirtle', texte: 'Qu’il entre !' },
        { qui: 'munchlax', texte: 'Non. Qu’il reste dehors ce soir. Demain il entrera.' },
        { qui: 'kubfu', texte: 'Pourquoi demain ?' },
        { qui: 'munchlax', texte: 'Parce que ce soir, il est encore avec eux.' },
        { scene: 'La cinquième assiette est portée dehors et posée sur une marche.' },
        { scene: 'Au matin elle est vide, et retournée. C’est une façon de dire merci.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 10 ============================= */
  /* FIN DE L'ACTE II, ET LE PREMIER « ON NOUS EMPECHE » : Corboss n'est pas une bete du lieu,
   * il a ete ENVOYE. C'est le premier indice du point 12 — « le vrai coupable n'est jamais
   * celui qu'on poursuit » : quelqu'un paie pour qu'on ne monte pas, et ce quelqu'un est a la
   * guilde.
   *
   * ET L'OBJET DU PREMIER CHAPITRE SE REVEILLE (point 24 : « poser l'objet de la fin dans la
   * premiere scene coute une ligne et paye vingt heures plus tard »). La plaque numero 14 ne
   * fait rien d'utile ; elle CHAUFFE au sommet du Pilier. Dix chapitres pour qu'un bout de
   * metal se mette a tiedir, et c'est le genre de patience qu'une histoire de Donjon Mystere
   * peut se permettre.
   */
  {
    titre: 'Le sommet du Pilier',
    pas: [
      { ou: 'guilde', dit: [
        { scene: 'Le tiroir de Trousselin est ouvert, et il est vide. Le relevé des Ruines n’y est plus.' },
        { qui: 'squirtle', texte: 'Il est où ?' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Classé. Ailleurs. Les archives ne sont pas dans cette pièce.' },
        { qui: 'kubfu', texte: 'Il n’y a pas d’archives dans cette guilde. J’ai compté les pièces.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Vous comptez beaucoup de choses.' },
        { qui: 'kubfu', texte: 'Oui. C’est tout ce que je fais.' },
        { qui: 'munchlax', texte: 'Il ne mentait pas, avant. Maintenant il ment.' },
        { scene: 'Grodoudou dort, ou laisse croire qu’il dort. Il ne défend pas Trousselin.' },
      ] },
      { ou: 'plage', dit: [
        { scene: 'Sur la plage, la plaque numéro 14 est tiède. Elle n’a pas été au soleil.' },
        { qui: 'squirtle', texte: 'Touche. Elle est chaude.' },
        { qui: 'kubfu', texte: 'Touche, vas-y, touche. Trois couches. Je ne sens pas la chaleur comme toi.' },
        { qui: 'squirtle', texte: 'Ce n’est pas le moment pour ta fourrure.' },
        { qui: 'kubfu', texte: 'C’est toujours le moment pour ma fourrure. Mais tu as raison : elle est chaude.' },
        { qui: 'kubfu', texte: 'Elle chauffe depuis qu’on est revenus de la centrale. Pas avant.' },
        { qui: 'munchlax', texte: 'Alors elle chauffe quand on s’approche de quelque chose.' },
        { scene: 'Au large, le Pilier Céleste perce les nuages. Il n’a jamais paru si près.' },
      ] },
      { ou: 'place', dit: [
        { scene: 'Sur la place, un Cornèbre attend, et il ne se cache pas d’attendre.' },
        { qui: 'murkrow', nom: 'CORNÈBRE', texte: 'On vous conseille de ne pas monter. C’est un conseil payé.' },
        { qui: 'squirtle', texte: 'Payé par qui ?' },
        { qui: 'murkrow', nom: 'CORNÈBRE', texte: 'Par quelqu’un qui paie. C’est tout ce que j’achète et tout ce que je vends.' },
        { qui: 'kubfu', texte: 'Combien, pour nous dire qui paie ?' },
        { qui: 'murkrow', nom: 'CORNÈBRE', texte: 'Plus que ce que vous avez.' },
        { qui: 'munchlax', texte: 'On monte.' },
        { scene: 'Le Cornèbre s’envole vers le nord. Personne au bourg n’habite au nord.' },
      ] },
      { donjon: { palier: 10, etages: 6,
        gardien: { espece: 'honchkrow', nom: 'CORBOSS', niveau: 4, gardes: 2 } } },
      { ou: 'place', dit: [
        { scene: 'Au sommet du Pilier, la plaque brûlait trop pour être tenue. En bas, elle a tiédi.' },
        { qui: 'squirtle', texte: 'Il y avait une arche là-haut. La même qu’à l’Antre Glacial.' },
        { qui: 'kubfu', texte: 'La même. Treize piliers. Pas quatorze. Le quatorzième est tombé.' },
        { qui: 'squirtle', texte: 'Ou il n’a jamais été posé.' },
        { qui: 'kubfu', texte: 'Ou il n’a jamais été posé. Je ne sais pas laquelle des deux.' },
        { scene: 'Corboss, avant de partir, a dit un mot : « Tutétékri ». Rien d’autre.' },
        { qui: 'munchlax', texte: 'Je ne connais pas ce nom.' },
        { scene: 'Trousselin, à la guilde, a entendu le mot depuis la porte. Il est sorti par l’arrière.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit. La plaque est posée au milieu de la pièce, sur une pierre plate.' },
        { qui: 'kubfu', texte: 'Le nom de l’écurie, sur l’envers. Je le lis maintenant, si tu veux.' },
        { qui: 'squirtle', texte: 'Vas-y.' },
        { qui: 'kubfu', texte: '« Les Quatorze ». L’écurie s’appelait comme son dernier numéro.' },
        { qui: 'squirtle', texte: 'Donc le quatorzième n’était pas le dernier arrivé. C’était le seul qui restait.' },
        { qui: 'kubfu', texte: 'Oui. C’est comme ça que je l’ai lu aussi.' },
        { qui: 'munchlax', texte: 'Dormez. Demain on va au nord.' },
        { scene: 'Personne n’habite au nord. La plaque, posée sur la pierre, reste tiède jusqu’au matin.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 11 ============================= */
  /* LE RIVAL QUI A RAISON COMMENCE ICI, ET IL N'A PAS L'AIR D'UN RIVAL. Absol annonce les
   * catastrophes — c'est sa fiche de Pokedex, et c'est pour ca qu'il est hai partout. On le
   * combat parce qu'on ne comprend pas, et il nous laisse gagner. Sa phrase est la graine de
   * tout l'acte : « ne ramenez pas le passager ».
   *
   * CRAN 4, SANS ESCORTE (`gardes: 0`) : il est seul, et c'est deja une information. Les betes
   * du lieu defendent un endroit ; lui attend sur un chemin.
   */
  {
    titre: 'Celui qui annonce',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Au nord du bourg il n’y a rien. Au matin, il y a quelqu’un, assis sur la route.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Vous êtes montés au Pilier. Il ne faut plus y retourner.' },
        { qui: 'squirtle', texte: 'On y retourne quand on veut. C’est un pilier, pas une maison.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Ce n’est pas à moi qu’il faut le dire. C’est à ce que vous portez.' },
        { qui: 'kubfu', texte: 'Il parle de la plaque. Il ne l’a pas vue. Elle est dans le sac.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Elle chauffe. Je sens ce qui chauffe avant que ça brûle.' },
        { qui: 'munchlax', texte: 'Assieds-toi avec nous. On va manger.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Non. On me chasse de partout où je m’assois.' },
        { scene: 'Il se lève et part vers la Forêt de Jade. Il ne se retourne pas une fois.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, le nom d’Absol fait taire trois tables d’un coup.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Celui-là, on ne lui parle pas. Il apporte ce qu’il annonce.' },
        { qui: 'kubfu', texte: 'Non. Il annonce ce qu’il sent. Ce n’est pas la même phrase.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'C’est la même pour tout le monde ici.' },
        { qui: 'squirtle', texte: 'Il a dit « le passager ». Il a dit ce mot-là.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Alors ne le répétez pas. Pas au café.' },
        { qui: 'munchlax', texte: 'Pourquoi pas au café ?' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Parce qu’au café, tout se répète. Et je suis celui qui répète.' },
        { scene: 'Il s’en va, et pour la première fois il ne va voir personne d’autre.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Trousselin n’est pas là. Sa place est vide, et le tableau n’a pas été relevé.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Il est parti au nord. Il est revenu. Il est reparti.' },
        { qui: 'squirtle', texte: 'Tu le laisses faire ?' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Je laisse tout le monde faire. C’est comme ça qu’on voit les gens.' },
        { qui: 'kubfu', texte: 'Grodoudou. Est-ce qu’il y a eu des passagers ?' },
        { scene: 'Un long silence. Grodoudou ne ferme pas les yeux, cette fois.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Il y en a eu. Et il y a eu un jour où il n’y en a plus eu.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Ne me demandez pas lequel des deux jours est le pire.' },
        { scene: 'Il se rassoit. L’entretien est fini, et il vient de dire plus que jamais.' },
      ] },
      { donjon: { palier: 11, etages: 6,
        gardien: { espece: 'absol', nom: 'ABSOL', niveau: 4, gardes: 0 } } },
      { ou: 'place', dit: [
        { scene: 'On l’a battu. Il s’est relevé seul, et il a attendu qu’on reprenne notre souffle.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Je ne me défendais pas. Je voulais savoir si vous iriez jusqu’au bout.' },
        { qui: 'squirtle', texte: 'On y va toujours jusqu’au bout.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Je sais. C’est exactement ce qui m’inquiète.' },
        { qui: 'kubfu', texte: 'Qu’est-ce qui arrive si le passager revient ?' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Ce qui arrive quand on rallume un moteur arrêté depuis dix mille ans.' },
        { qui: 'squirtle', texte: 'Il tourne.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Il tourne. Et tout ce qui s’était arrangé autour de lui se casse.' },
        { scene: 'Il part. Dans le sac, la plaque numéro 14 est plus chaude qu’au sommet du Pilier.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit. Personne n’a sorti la plaque du sac. C’est la première fois.' },
        { qui: 'squirtle', texte: 'Il a dit « tout ce qui s’était arrangé ». Il a dit « arrangé ».' },
        { qui: 'kubfu', texte: 'Oui. Pas « construit ». Pas « gagné ». Arrangé.' },
        { qui: 'squirtle', texte: 'Donc quelqu’un a arrangé le monde pour qu’il tienne sans nous.' },
        { qui: 'kubfu', texte: 'Sans les passagers. Pas sans nous.' },
        { qui: 'squirtle', texte: 'Pour moi c’est pareil.' },
        { qui: 'munchlax', texte: 'Je sais. Dors quand même.' },
        { scene: 'Le sac est posé loin des lits. Il tiédit la pierre sous lui.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 12 ============================= */
  /* POINT 14 — « LA VILLE SE RETOURNE CONTRE LE HEROS. Au milieu du jeu on est accuse, chasse,
   * ou soupconne ; le hub ne change pas de decor, il change de TON. C'est le meilleur rendement
   * de toute la liste : les memes PNJ, aux memes places, avec d'autres phrases. »
   *
   * C'est le chapitre le plus dur a tenir, parce qu'il n'y a aucun combat a gagner contre une
   * rumeur : Chaffreux n'est pas la cause, c'est un porte-voix. Et c'est Goinfrex qui porte la
   * scene — « froid avec tout le monde, et il le DIT » : le seul des trois a qui l'hostilite du
   * bourg ne coute rien, donc le seul qui puisse rester debout dedans.
   */
  {
    titre: 'Le bourg se retourne',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Le froid est revenu, et cette fois il est tombé sur les Plaines, pas sur le nord.' },
        { scene: 'Sur la place, on s’écarte. Personne ne dit rien, et c’est ça qui s’entend.' },
        { qui: 'purugly', nom: 'CHAFFREUX', texte: 'Trois montées au Pilier. Trois catastrophes. On sait compter, ici.' },
        { qui: 'kubfu', texte: 'Deux montées. Et la neige est arrivée avant la première.' },
        { qui: 'purugly', nom: 'CHAFFREUX', texte: 'Personne ne veut tes chiffres.' },
        { qui: 'munchlax', texte: 'Moi je les veux. Continue.' },
        { qui: 'kubfu', texte: 'La neige du chapitre d’avant est tombée onze jours avant notre montée.' },
        { qui: 'purugly', nom: 'CHAFFREUX', texte: 'Onze jours, onze secondes. Vous aimez bien ce chiffre.' },
        { scene: 'Un murmure dans la foule. Le chiffre onze est désormais un mauvais chiffre.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Le tableau des missions a été vidé. Pas décroché : vidé, et rangé.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'C’est moi qui l’ai vidé. Pour vous protéger.' },
        { qui: 'squirtle', texte: 'De quoi ?' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Des gens qui liraient votre nom dessus.' },
        { qui: 'kubfu', texte: 'Tu as rangé les missions le jour où le bourg nous accuse. C’est une coïncidence.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Oui.' },
        { qui: 'kubfu', texte: 'Je ne crois plus aux coïncidences depuis la centrale.' },
        { qui: 'munchlax', texte: 'Lui, je ne le connais plus du tout.' },
        { scene: 'Grodoudou n’est pas dans la grande salle. Pour la première fois, il est sorti.' },
      ] },
      { ou: 'refectoire', dit: [
        { scene: 'Au réfectoire, Keunotor a servi trois assiettes, et la salle est vide autour.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Ils mangeront plus tard. Ils ont dit qu’ils mangeraient plus tard.' },
        { qui: 'squirtle', texte: 'Tu nous sers quand même.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Je sers qui s’assoit. C’est tout mon métier.' },
        { qui: 'kubfu', texte: 'Tu vas avoir des ennuis.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'J’en ai déjà. Je préfère ceux-là.' },
        { qui: 'munchlax', texte: 'Toi, je te connais.' },
        { scene: 'Il pose une quatrième assiette. La plaque n’est pas là, et elle y est quand même.' },
      ] },
      { ou: 'plage', dit: [
        { scene: 'Sur la plage, Carapuce ne trace rien. Il est assis, et c’est la première fois.' },
        { qui: 'squirtle', texte: 'Ils ont raison, en fait. Le froid a commencé quand on a commencé.' },
        { qui: 'kubfu', texte: 'Non. Le froid a commencé onze jours avant. Je te l’ai dit deux fois.' },
        { qui: 'squirtle', texte: 'Je sais. Mais eux, ils comptent autrement.' },
        { qui: 'kubfu', texte: 'Alors ils comptent mal. Ce n’est pas une opinion.' },
        { qui: 'munchlax', texte: 'Il ne te dit pas qu’ils ont raison. Il te dit qu’il est fatigué.' },
        { qui: 'squirtle', texte: 'Je ne suis jamais fatigué.' },
        { qui: 'munchlax', texte: 'Je sais. C’est pour ça que je l’ai dit à ta place.' },
        { scene: 'La mer est grise. Au large, le Pilier a disparu dans les nuages bas.' },
      ] },
      { donjon: { palier: 12, etages: 6,
        gardien: { espece: 'purugly', nom: 'CHAFFREUX', niveau: 4, gardes: 2 } } },
      { ou: 'place', dit: [
        { scene: 'On est remontés. Chaffreux était descendu d’abord, et il s’était perdu.' },
        { qui: 'purugly', nom: 'CHAFFREUX', texte: 'Je n’ai pas demandé qu’on vienne me chercher.' },
        { qui: 'munchlax', texte: 'On ne t’a pas cherché. Tu étais sur le chemin.' },
        { qui: 'purugly', nom: 'CHAFFREUX', texte: 'Ça ne change rien à ce que je pense de vous.' },
        { qui: 'kubfu', texte: 'Non. Ça change seulement ce que tu peux dire de nous.' },
        { scene: 'La foule, sur la place, s’écarte encore. Mais plus de la même façon.' },
        { qui: 'squirtle', texte: 'On ne nous aime pas plus qu’avant.' },
        { qui: 'munchlax', texte: 'On ne nous aime pas moins. C’est déjà quelque chose.' },
        { scene: 'Le tableau de la guilde reste vide. Trousselin n’est pas rentré ce soir-là.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 13 ============================= */
  /* LA BANDE SE BRISE, ET CELUI QUI PART EST CELUI QU'ON A NOURRI. Le point 15 dit que la
   * trahison vient d'un familier ; son revers est vrai aussi — on ne change de camp que chez
   * quelqu'un ou l'on a mange. L'assiette posee sur la marche au chapitre 9 paye ici, quatre
   * chapitres plus tard, et c'est exactement la monnaie du point 24.
   *
   * COATOX RESTE, ET IL DEVIENT DANGEREUX. Troisieme et derniere apparition de la bande : le
   * releve l'exige — « ils reviennent trois ou quatre fois, perdent, trichent, et finissent par
   * etre dangereux ». Celui-la ne fait plus rire.
   */
  {
    titre: 'Ce que Cradopaud a dit',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Un Cradopaud attend sur la place, à découvert, ce qui ne lui ressemble pas.' },
        { qui: 'croagunk', nom: 'CRADOPAUD', texte: 'Je ne viens pas vous aider. Je viens vous dire une chose, et partir.' },
        { qui: 'squirtle', texte: 'Dis la chose.' },
        { qui: 'croagunk', nom: 'CRADOPAUD', texte: 'Moufflair ne décide rien depuis six mois. Il est payé.' },
        { qui: 'kubfu', texte: 'Payé par qui ?' },
        { qui: 'croagunk', nom: 'CRADOPAUD', texte: 'Par quelqu’un qui note. Je ne dirai pas mieux que ça.' },
        { qui: 'munchlax', texte: 'Tu l’as dit assez bien.' },
        { qui: 'croagunk', nom: 'CRADOPAUD', texte: 'L’assiette, l’autre soir. Je ne l’ai pas oubliée.' },
        { scene: 'Il s’en va vers le marais. Il n’a pas demandé à entrer.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Trousselin est revenu. Il y a de la boue séchée entre ses anneaux.' },
        { qui: 'kubfu', texte: 'Le marais. Tu étais au marais cette nuit.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'J’étais où je devais être.' },
        { qui: 'squirtle', texte: 'Tu as payé Moufflair.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'J’ai payé des gens pour qu’il ne vous arrive rien de pire.' },
        { qui: 'kubfu', texte: 'Pire que se faire voler un rapport ?' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Beaucoup pire. Et je n’ai pas réussi, donc ne me remerciez pas.' },
        { qui: 'munchlax', texte: 'Je ne te remercie pas.' },
        { scene: 'Il s’assoit, et il reste là, sans trier une seule feuille, toute la journée.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, Racaillou a changé de place. Il est dos au mur, ce qui ne se voit jamais.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Coatox est passé. Il a demandé où vous dormiez.' },
        { qui: 'squirtle', texte: 'Tu lui as dit ?' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je dis tout à tout le monde. C’est mon seul défaut.' },
        { qui: 'munchlax', texte: 'Ce n’est pas un défaut. C’est utile aujourd’hui.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Comment ça, utile ?' },
        { qui: 'kubfu', texte: 'Il sait où on dort. Donc on sait où il viendra.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Ah. Je n’avais pas vu les choses comme ça.' },
        { scene: 'Il se remet face à la salle, soulagé, et recommence à parler à tout le monde.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit, au dortoir. Les trois lits sont faits, et les trois sont vides.' },
        { scene: 'On attend dans le couloir. Coatox entre, et il frappe avant de regarder.' },
        { qui: 'toxicroak', nom: 'COATOX', texte: 'Vous dormez debout, maintenant ?' },
        { qui: 'kubfu', texte: 'On ne dormait pas. Tu as frappé le lit de Goinfrex. Il n’était pas dedans.' },
        { qui: 'toxicroak', nom: 'COATOX', texte: 'C’était le lit du milieu. Je frappe toujours celui du milieu.' },
        { qui: 'munchlax', texte: 'C’est le mien. Et c’est la deuxième fois qu’on me parle comme ça cette semaine.' },
        { qui: 'squirtle', texte: 'Il est où, Moufflair ?' },
        { qui: 'toxicroak', nom: 'COATOX', texte: 'Au marais. Il attend que je rentre. Il attendra longtemps.' },
        { scene: 'Il sort par la fenêtre. On l’entend tomber dans la rue, et repartir en courant.' },
      ] },
      { ou: 'plage', dit: [
        { scene: 'Au matin, Cradopaud est sur la plage. Il n’est pas entré au bourg cette nuit.' },
        { qui: 'croagunk', nom: 'CRADOPAUD', texte: 'Coatox est passé au dortoir. Je lui avais dit de ne pas y aller.' },
        { qui: 'kubfu', texte: 'Tu lui avais dit. Donc tu savais. Donc tu nous as prévenus après lui.' },
        { qui: 'croagunk', nom: 'CRADOPAUD', texte: 'Oui. Je ne suis pas quelqu’un de bien. Je suis juste quelqu’un.' },
        { qui: 'squirtle', texte: 'Tu veux venir ?' },
        { qui: 'croagunk', nom: 'CRADOPAUD', texte: 'Non. Je veux que vous le trouviez avant qu’il recommence.' },
        { qui: 'munchlax', texte: 'Reste sur la marche ce soir. Il y aura une assiette.' },
        { qui: 'croagunk', nom: 'CRADOPAUD', texte: 'Je sais. C’est pour ça que je suis revenu.' },
        { scene: 'Il repart vers le marais, et il marche devant, pas derrière.' },
      ] },
      { donjon: { palier: 13, etages: 7,
        gardien: { espece: 'toxicroak', nom: 'COATOX', niveau: 4, gardes: 2 } } },
      { ou: 'place', dit: [
        { scene: 'On remonte du marais. Moufflair était en bas, assis, et il n’a pas combattu.' },
        { qui: 'skuntank', nom: 'MOUFFLAIR', texte: 'Il est parti sans moi. Lui, et l’autre, et tout le monde.' },
        { qui: 'squirtle', texte: 'Tu as volé notre rapport.' },
        { qui: 'skuntank', nom: 'MOUFFLAIR', texte: 'J’ai volé beaucoup de rapports. On me l’a demandé.' },
        { qui: 'kubfu', texte: 'Trousselin.' },
        { qui: 'skuntank', nom: 'MOUFFLAIR', texte: 'Je ne connais pas de Trousselin. Je connais un trousseau qui paie.' },
        { qui: 'munchlax', texte: 'Va-t’en. Pas parce que tu as volé. Parce que tu n’as rien décidé.' },
        { scene: 'Il part vers l’est, seul, et ce n’est pas la dernière fois qu’on en parlera.' },
        { scene: 'Au bourg, ce soir-là, personne ne s’écarte plus sur la place.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 14 ============================= */
  /* POINT 27 — « QUELQUE PART, LE MONDE EST FIGE. Un lieu ou le temps s'est arrete, ou tout est
   * de pierre : on y va, on en revient, et l'on sait desormais ce qu'on risque. MONTRER la fin
   * du monde une fois vaut mieux que la raconter dix fois. »
   *
   * AUCUN COUPABLE DANS CE CHAPITRE, ET C'EST LA REGLE QU'IL FAUT TENIR : Metalosse n'a rien
   * fait, le lieu n'a rien fait, et personne ne reparera rien en gagnant le combat. C'est le
   * seul chapitre du jeu dont on sort avec moins de certitudes qu'on en avait.
   */
  {
    titre: 'Le monde figé',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Un Taupiqueur remonte du Mont Sélénite en courant, et il ne peut plus parler.' },
        { scene: 'Il tend une pierre. Dedans, pris dans le gris, il y a un Keunotor en train de marcher.' },
        { qui: 'squirtle', texte: 'C’est une statue.' },
        { qui: 'kubfu', texte: 'Non. Les statues n’ont pas de pas en cours. Celui-là a un pied en l’air.' },
        { qui: 'munchlax', texte: 'Ne touche plus à ça.' },
        { qui: 'diglett', nom: 'TAUPIQUEUR', texte: 'La galerie basse. Tout le fond est comme ça. Tout le monde est comme ça.' },
        { qui: 'kubfu', texte: 'Depuis quand ?' },
        { qui: 'diglett', nom: 'TAUPIQUEUR', texte: 'Depuis onze jours.' },
        { scene: 'Personne ne commente le chiffre. Tout le monde l’a entendu.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Grodoudou est debout, et il tient la pierre à deux mains, longtemps.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Ça s’est déjà vu. Une fois. Avant la guilde.' },
        { qui: 'squirtle', texte: 'Qu’est-ce qui s’est passé, cette fois-là ?' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Ça s’est arrêté. Personne ne sait pourquoi, et tout le monde a dit merci.' },
        { qui: 'kubfu', texte: 'Ce n’est pas une réponse.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Non. C’est tout ce que j’ai.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Il faut fermer le mont. On ferme, on note, on attend.' },
        { qui: 'munchlax', texte: 'On descend.' },
        { scene: 'Trousselin ne discute pas. Il écrit la sortie sur le registre, et ses clés tintent.' },
      ] },
      { ou: 'plage', dit: [
        { scene: 'Avant de descendre, Wushours s’assoit sur le sable et ne dit rien pendant longtemps.' },
        { qui: 'squirtle', texte: 'Dis-le.' },
        { qui: 'kubfu', texte: 'Si le temps s’arrête par morceaux, alors il tourne quelque part à l’envers.' },
        { qui: 'squirtle', texte: 'Ça ne veut rien dire.' },
        { qui: 'kubfu', texte: 'Je sais. C’est la deuxième fois que je dis une chose qui ne veut rien dire.' },
        { qui: 'squirtle', texte: 'La première, c’était « à la main. Quelle main. »' },
        { qui: 'kubfu', texte: 'Tu t’en souviens.' },
        { qui: 'squirtle', texte: 'Je me souviens de tout ce que tu dis quand tu n’es pas sûr. C’est rare.' },
        { scene: 'Goinfrex, derrière eux, regarde le mont et ne les interrompt pas.' },
      ] },
      { donjon: { palier: 14, etages: 7,
        gardien: { espece: 'metagross', nom: 'MÉTALOSSE', niveau: 4, gardes: 2 } } },
      { ou: 'place', dit: [
        { scene: 'On est ressortis. Le fond de la galerie basse est toujours gris, et il l’est encore.' },
        { qui: 'squirtle', texte: 'On n’a rien réparé.' },
        { qui: 'kubfu', texte: 'Non. On a compté. Le gris avance de deux pas par jour.' },
        { qui: 'munchlax', texte: 'Deux pas par jour, c’est combien jusqu’ici ?' },
        { qui: 'kubfu', texte: 'Quatre cents jours. Peut-être trois cent quatre-vingts.' },
        { qui: 'squirtle', texte: 'Donc on a un an.' },
        { qui: 'kubfu', texte: 'On a un an, et je ne me trompe presque jamais sur les chiffres.' },
        { scene: 'Métalosse ne les a pas suivis. Il est resté devant le gris, à regarder le gris.' },
        { scene: 'Sur le mur de la galerie, il y avait une arche. La troisième.' },
      ] },
      { ou: 'refectoire', heure: 'soir', dit: [
        { scene: 'Le soir. Keunotor pose la pierre au Keunotor dedans sur une étagère, bien droite.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Je le connaissais. Il travaillait au fond. Il remontait le samedi.' },
        { qui: 'munchlax', texte: 'Tu veux qu’on l’enlève de là ?' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Non. Je veux qu’on le voie. Tant qu’on le voit, il est quelque part.' },
        { qui: 'squirtle', texte: 'On a un an.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Alors je fais à manger pendant un an.' },
        { scene: 'Il remplit les assiettes. La quatrième est posée devant la pierre.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 15 ============================= */
  /* CRAN 5 — LE RIVAL, et c'est le cran que le releve designe comme celui « qu'on oublie en
   * recopiant la liste, et c'est lui qui tient tout : sans lui on passe du voyou au dieu sans
   * transition ». On garde les CHIFFRES du releve — `niveau: 6, gardes: 4`, parce que
   * l'escorte est le seul outil mecanique qui marque vraiment une marche — et on change le
   * VISAGE : Antoine, le 8 octobre 2026, « modifie qui est le traitre et qui fait le role de
   * Noctunoir ». Le couple rival + escorte de quatre etait recopie d'Explorers trait pour
   * trait, et quiconque y a joue reconnaissait la bascule avant qu'elle arrive. Un
   * retournement devine n'en est plus un.
   *
   * ET ON LE BAT, ET ON A TORT. C'est tout le chapitre. Il ne dit pas pourquoi il nous chasse ;
   * il dira au 18 qu'il nous protegeait, et c'est la bascule du point 12 — « seulement l'ordre
   * dans lequel on apprend les choses ».
   */
  {
    titre: 'Tutétékri',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Ils sont quatre sur la place, en demi-cercle, et ils n’ont pas frappé à l’entrée.' },
        { scene: 'Derrière eux, une silhouette qui tient la plaque numéro 14 sans l’avoir prise.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Je viens chercher ceci. Vous ne le remarquerez pas tout de suite.' },
        { qui: 'squirtle', texte: 'Elle est dans mon sac.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Oui.' },
        { qui: 'kubfu', texte: 'Il ne l’a pas prise. Il montre ce qu’il va prendre. Ce n’est pas la même chose.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Celui-là compte bien. Garde-le.' },
        { qui: 'munchlax', texte: 'On ne garde personne. On est ensemble.' },
        { scene: 'Les quatre Gringolem ne bougent pas. Ils attendent, et ils n’ont pas de regard.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Trousselin est devant Tutétékri, et il ne le regarde pas. Il connaît déjà la pièce.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Je leur ai dit de ne pas monter. Trois fois. Au tableau et de vive voix.' },
        { qui: 'squirtle', texte: 'C’est à LUI que tu rends des comptes ?' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'C’est à lui que tout le monde rend des comptes depuis dix mille ans.' },
        { qui: 'kubfu', texte: 'Dix mille ans. Comme les fresques.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Comme les fresques.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Sors de ma guilde.' },
        { scene: 'Grodoudou est debout. Tutétékri sort, sans se presser, et sans rien emporter.' },
        { scene: 'Sur le seuil il dit un lieu : la Grotte Azurée. Et il dit : « seuls ».' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit. Les trois ne se couchent pas. Ils sont assis par terre, en rond.' },
        { qui: 'squirtle', texte: 'On y va.' },
        { qui: 'kubfu', texte: 'Il a dit « seuls ». C’est une condition, donc c’est un piège.' },
        { qui: 'squirtle', texte: 'Je sais.' },
        { qui: 'kubfu', texte: 'Je le dis quand même. C’est mon travail de le dire.' },
        { qui: 'munchlax', texte: 'Et c’est le mien de dire qu’on y va.' },
        { qui: 'squirtle', texte: 'Tu dis toujours de se calmer.' },
        { qui: 'munchlax', texte: 'Je dis de se calmer quand il faut se calmer. Là, il faut y aller.' },
        { scene: 'Carapuce sort la plaque du sac et la met à son cou, pour la première fois.' },
      ] },
      { donjon: { palier: 15, etages: 7,
        gardien: { espece: 'runerigus', nom: 'TUTÉTÉKRI', niveau: 6, gardes: 4 } } },
      { ou: 'place', dit: [
        { scene: 'On l’a battu. Les quatre Gringolem se sont arrêtés avant lui, un par un, sans un mot.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Vous avez gagné. Ça ne me surprend pas, et ça ne m’arrange pas.' },
        { qui: 'squirtle', texte: 'Pourquoi tu veux la plaque ?' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Pour qu’elle refroidisse. C’est tout ce que je voulais.' },
        { qui: 'kubfu', texte: 'Qu’est-ce qui chauffe, dans une plaque ?' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Ce qui attend. Demandez-le aux Ruines, puisque vous y allez.' },
        { qui: 'munchlax', texte: 'Tu sais pour le gris du mont.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Je sais surtout combien de jours il vous reste. Ce n’est pas un an.' },
        { scene: 'Il s’efface comme une peinture qu’on lave. Le registre de Trousselin reste ouvert.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Le registre, resté ouvert, porte une colonne qu’on n’avait jamais remarquée.' },
        { qui: 'kubfu', texte: 'Une date. Tous les onze jours. Depuis l’année de la guilde.' },
        { qui: 'squirtle', texte: 'Lis la dernière.' },
        { qui: 'kubfu', texte: 'Celle de ce matin. Et il y en a une d’écrite pour dans onze jours.' },
        { qui: 'squirtle', texte: 'Il écrit les dates à l’avance.' },
        { qui: 'kubfu', texte: 'Non. Il les RECOPIE. L’écriture de la colonne n’est pas la sienne.' },
        { qui: 'munchlax', texte: 'Alors quelqu’un lui donne un calendrier.' },
        { scene: 'Au bas de la page, en très petit : « manche 14 — dernière ».' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 16 ============================= */
  /* LES TROIS QUARTS DU JEU, DONC LA REVELATION (point 11). La fresque du chapitre 6 revient
   * complete, et c'est le point 22 qui paie : « le plaisir n'est pas la surprise, c'est la
   * RECONNAISSANCE ». On a vu la silhouette dix chapitres plus tot ; ici on apprend ce qu'elle
   * etait, et au 20 on la devient.
   *
   * NEITRAM GARDE L'ARCHIVE, IL NE LA CACHE PAS. Cran 4 finissant, +5 et deux gardes : il est
   * en dessous de Tutétékri, et c'est voulu — ce chapitre ne se gagne pas par la force, il se
   * gagne en lisant un mur.
   */
  {
    titre: 'Ce qu’Absol savait',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Absol attend sur la route du nord. Il a l’air d’avoir attendu plusieurs jours.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Vous l’avez battu. Donc vous allez aux Ruines. Donc je vous accompagne.' },
        { qui: 'squirtle', texte: 'Tu nous as dit de ne pas y aller.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Je vous ai dit de ne pas RAMENER. Lire n’est pas ramener.' },
        { qui: 'kubfu', texte: 'Qu’est-ce qu’il y a d’écrit sur le mur qu’on n’a pas vu ?' },
        { qui: 'absol', nom: 'ABSOL', texte: 'La moitié de droite. Le mur est tombé en deux morceaux.' },
        { qui: 'munchlax', texte: 'Et tu l’as lue, toi, cette moitié.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Non. Personne ne l’a lue. C’est pour ça que je viens.' },
        { scene: 'Il marche devant, à trois pas, et il ne se retourne pas une seule fois.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, Racaillou voit entrer Absol et se lève pour lui donner sa chaise.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Assieds-toi. J’ai dit du mal de toi pendant quarante ans.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Je sais. Je t’ai entendu deux fois.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je disais justement à Héliatronc que j’avais eu tort.' },
        { qui: 'kubfu', texte: 'Tu le disais vraiment ?' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Non. Mais je vais le dire maintenant, et ça revient au même.' },
        { qui: 'squirtle', texte: 'Ça ne revient pas au même.' },
        { qui: 'munchlax', texte: 'Pour lui, si. Laisse-le.' },
        { scene: 'Absol boit, ne dit rien, et c’est la première fois qu’il s’assoit au bourg.' },
      ] },
      { donjon: { palier: 16, etages: 7,
        gardien: { espece: 'beheeyem', nom: 'NEITRAM', niveau: 5, gardes: 2 } } },
      { ou: 'place', dit: [
        { scene: 'La moitié droite de la fresque était derrière Neitram, et elle est intacte.' },
        { scene: 'Treize Motorizard à l’arrêt. Un quatorzième lancé. Et sur son dos, la silhouette.' },
        { qui: 'kubfu', texte: 'Deux bras. Deux jambes. Elle tient quelque chose de la main gauche.' },
        { qui: 'squirtle', texte: 'Une plaque.' },
        { qui: 'kubfu', texte: 'Une plaque. Avec un quatorze dessus. Je peux redessiner le quatorze.' },
        { qui: 'squirtle', texte: 'C’était un passager. Il tenait MA plaque.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Il ne la tenait pas. Il la rendait. Regarde la main.' },
        { scene: 'La main est ouverte, paume vers le haut. Ce n’est pas un geste de prise.' },
        { qui: 'munchlax', texte: 'Il la rendait à qui ?' },
        { qui: 'absol', nom: 'ABSOL', texte: 'À celui qui court. C’est lui qui gardait les plaques, pas l’inverse.' },
      ] },
      { ou: 'plage', dit: [
        { scene: 'Sur la plage, Carapuce tient la plaque à bout de pattes, comme au premier matin.' },
        { qui: 'squirtle', texte: '« La chaleur du passager réchauffe la monture. »' },
        { qui: 'squirtle', texte: 'Je l’ai dit mille fois. Je croyais que c’était une façon de parler.' },
        { qui: 'kubfu', texte: 'Ce n’en est pas une. Les fiches le disent sans image : il tire son énergie du dos.' },
        { qui: 'squirtle', texte: 'Donc sans passager, on ne court pas. On marche.' },
        { qui: 'kubfu', texte: 'On marche. Ça fait dix mille ans qu’on marche.' },
        { qui: 'squirtle', texte: 'Et le monde s’est arrangé pour marcher. C’est ça qu’Absol voulait dire.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Oui. Et ce qui s’arrange autour d’une absence se casse quand elle finit.' },
        { qui: 'munchlax', texte: 'Asseyez-vous. Vraiment. Cinq minutes.' },
        { scene: 'Ils s’assoient tous les quatre. La mer est tiède, et la plaque brûle.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit. Pour la première fois, les trois parlent de la même chose en même temps.' },
        { qui: 'squirtle', texte: 'Si quelqu’un est monté sur un dos il y a dix mille ans, il est mort.' },
        { qui: 'kubfu', texte: 'Oui. Mais le gris du mont ne mange pas les morts. Il mange ce qui marche.' },
        { qui: 'squirtle', texte: 'Qu’est-ce que ça veut dire ?' },
        { qui: 'kubfu', texte: 'Que quelque part, quelqu’un n’a pas fini son tour.' },
        { qui: 'munchlax', texte: 'C’est la troisième fois que tu dis une chose qui ne veut rien dire.' },
        { qui: 'kubfu', texte: 'Oui. Et cette fois j’en suis sûr.' },
        { scene: 'La plaque, posée sur la pierre plate, a laissé une marque ronde dans la pierre.' },
        { scene: 'Trousselin n’est pas rentré. Son lit, au bout de la rangée, est fait depuis trois jours.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 17 ============================= */
  /* POINT 15 — « LA TRAHISON VIENT D'UN FAMILIER, JAMAIS D'UN INCONNU. Celui qui heberge, celui
   * qui guide, celui qui a confie la mission. Un monstre inconnu ne trahit personne — il faut
   * avoir dormi chez lui. »
   *
   * Trousselin donne les consignes depuis le chapitre 2, note les sorties, paie Moufflair, ferme un
   * tiroir a clé, et il dort dans la meme rangee de lits. Chaque mesquinerie des quinze
   * chapitres precedents etait une preparation ; aucune n'etait un indice gratuit.
   *
   * NOCTUNOIR REVIENT AU MEME NIVEAU (+6, quatre gardes) : « un mechant qui ne revient pas
   * n'existe pas », et un mechant qui revient PLUS FORT ne raconte qu'une inflation. Ce qui a
   * change, ce n'est pas lui, c'est ce qu'on sait de lui.
   */
  {
    titre: 'La trahison de Trousselin',
    pas: [
      { ou: 'guilde', dit: [
        { scene: 'Trousselin est à sa place, à l’heure, comme si rien. Le registre est fermé.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Vous avez lu le mur. Je l’avais rangé pour que vous ne le lisiez pas.' },
        { qui: 'squirtle', texte: 'Pourquoi ?' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Parce que celui qui lit le mur monte au Pilier. Et celui qui monte ne redescend pas.' },
        { qui: 'kubfu', texte: 'Nous sommes redescendus. Deux fois.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Oui. C’est bien ce qui m’inquiète depuis dix chapitres.' },
        { qui: 'munchlax', texte: 'Tu as payé des gens pour nous ralentir.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'J’ai payé des gens pour vous faire perdre du temps. Ce n’est pas pareil.' },
        { scene: 'Il détache la clé du tiroir de son anneau et la pose au milieu de la table.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Grodoudou prend la clé. Il ne l’utilise pas. Il la garde dans sa patte.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Dis-leur qui t’a donné le calendrier.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Vous le savez.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Oui. Mais c’est à toi de le dire.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Tutétékri. Depuis toujours. Avant moi, c’était un autre Trousselin.' },
        { qui: 'kubfu', texte: 'Combien de Trousselin ?' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Je ne sais pas. On ne nous dit pas ça.' },
        { qui: 'squirtle', texte: 'Tu nous as mis des bâtons dans les roues pendant des mois.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Oui. Et j’ai noté chacune de vos sorties pour qu’on sache où aller vous chercher.' },
      ] },
      { ou: 'place', dit: [
        { scene: 'Sur la place, personne ne s’écarte, et c’est maintenant qu’on aurait préféré.' },
        { scene: 'Les quatre Gringolem sont là. Et Trousselin est à côté d’eux, pas devant nous.' },
        { qui: 'squirtle', texte: 'Alors c’est maintenant.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'C’est maintenant. Je suis désolé, et ça ne vous sert à rien.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'L’Antre Glacial. Je vous y attends. Vous viendrez, puisque vous venez toujours.' },
        { qui: 'kubfu', texte: 'Pourquoi là-haut ?' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Parce que là-haut, la plaque refroidit. C’est le seul endroit qui marche.' },
        { qui: 'munchlax', texte: 'Alors on monte avec elle.' },
        { scene: 'Absol, derrière, n’a rien dit. Il regarde Trousselin, et Trousselin ne le regarde pas.' },
      ] },
      { ou: 'dortoir', dit: [
        { scene: 'Avant de monter, les trois passent au dortoir. Le lit de Trousselin est au bout.' },
        { qui: 'kubfu', texte: 'Il a dormi ici onze ans. À quatre lits du mien.' },
        { qui: 'squirtle', texte: 'Ça change quelque chose ?' },
        { qui: 'kubfu', texte: 'Oui. Un inconnu ne peut pas trahir. Il faut avoir dormi dans la même pièce.' },
        { qui: 'squirtle', texte: 'Je n’aime pas cette phrase.' },
        { qui: 'kubfu', texte: 'Moi non plus. C’est pour ça que je l’ai dite une seule fois.' },
        { qui: 'munchlax', texte: 'On monte. On en reparlera en bas, ou jamais.' },
        { scene: 'Le lit est fait. Les draps sont tirés au carré, comme ceux de quelqu’un qui revient.' },
      ] },
      { donjon: { palier: 17, etages: 8,
        gardien: { espece: 'runerigus', nom: 'TUTÉTÉKRI', niveau: 6, gardes: 4 } } },
      { ou: 'place', dit: [
        { scene: 'On redescend de l’Antre. La plaque n’a pas refroidi. Elle a fondu la glace autour.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Deuxième fois. Je n’ai jamais perdu deux fois contre les mêmes.' },
        { qui: 'squirtle', texte: 'Tu perdras une troisième si tu reviens.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Je ne reviendrai pas pour me battre. Je reviendrai pour parler.' },
        { qui: 'kubfu', texte: 'Parle maintenant.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Non. Maintenant vous avez gagné. On n’écoute pas quand on a gagné.' },
        { scene: 'Il s’efface. Trousselin est resté en haut, immobile au-dessus de la neige.' },
        { qui: 'munchlax', texte: 'On va le chercher ?' },
        { qui: 'squirtle', texte: 'Non. Il connaît le chemin. Il l’a noté.' },
      ] },
      { ou: 'refectoire', heure: 'soir', dit: [
        { scene: 'Le soir, la place de Trousselin au bout de la table est vide, et son assiette est servie.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Je sers qui s’assoit. S’il s’assoit, je sers.' },
        { qui: 'squirtle', texte: 'Il nous a vendus.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Je sais. Il a mangé ici onze ans. Ça compte aussi.' },
        { qui: 'kubfu', texte: 'Onze.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Onze. Je n’avais pas fait exprès.' },
        { qui: 'munchlax', texte: 'Garde l’assiette.' },
        { scene: 'L’assiette reste. Au matin, elle est vide et retournée, comme celle d’un autre soir.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 18 ============================= */
  /* LA BASCULE DU POINT 12, EN PLEIN : « celui qu'on chassait avait raison, et celui qui nous
   * aidait ment ». On l'a combattu deux histoires entieres ; il arretait le retour du passager
   * parce que le retour casse le monde arrange autour de son absence. Il avait raison, et il
   * avait tort sur un point : il ne nous avait jamais demande notre avis.
   *
   * ET LE CRAN REDESCEND UNE DERNIERE FOIS (+5, trois gardes) : celui qui tient la centrale
   * agit sans ordre, et c'est la derniere escorte du jeu. Apres, il n'y a plus que des dieux,
   * et un dieu est seul (le releve : « vie x2,2, pas d'escorte — il est seul »).
   *
   * ET C'EST L'ESCORTE EVOLUEE : les quatre automates des chapitres 15 et 17 et celui-ci
   * sont de la meme famille, le grand ayant depasse les petits. Le gardien d'alors etait un
   * Dimoret, qui n'avait aucun lien avec eux — on ne gagne rien a changer de visage si le
   * suivant ne raconte pas d'ou il sort.
   */
  {
    titre: 'Le choix de Tutétékri',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Tutétékri est au milieu de la place, en plein jour, et il n’a amené personne.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Je parle. Vous écoutez. Ensuite vous ferez ce que vous voulez.' },
        { qui: 'squirtle', texte: 'On t’écoute.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Il y a eu une dernière manche. Quatorze partants. Treize sont rentrés.' },
        { qui: 'kubfu', texte: 'Et le quatorzième ?' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Il court encore. C’est pour ça que le temps s’arrête par morceaux.' },
        { qui: 'squirtle', texte: 'Un tour qui n’a pas fini.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Un tour qui n’a pas fini. Et le monde entier attend l’arrivée.' },
        { scene: 'Wushours s’assoit par terre. Il ne s’assoit jamais au milieu d’une conversation.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Dans la guilde, Grodoudou pose la clé du tiroir sur la table, devant Tutétékri.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Tu as tenu ma guilde par un secrétaire pendant onze ans.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Oui. Et tu l’as su pendant onze ans.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Oui.' },
        { qui: 'squirtle', texte: 'QUOI ?' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Je l’ai su. Et j’ai laissé faire, parce que je ne savais pas faire mieux.' },
        { qui: 'munchlax', texte: 'Tu ne mens pas, toi. Je te garde.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Merci. C’est la seule chose qu’on m’ait dite de bien aujourd’hui.' },
        { scene: 'Personne ne touche la clé. Elle reste au milieu de la table toute la scène.' },
      ] },
      { ou: 'cafe', dit: [
        { scene: 'Au café, Racaillou s’est tu. La salle entière attend qu’il dise quelque chose.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je ne répète pas celle-là. Pour une fois, je ne la répète pas.' },
        { qui: 'squirtle', texte: 'Pourquoi ?' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Parce que si je la dis, tout le monde voudra que ça finisse. Et moi non.' },
        { qui: 'kubfu', texte: 'Tu veux que le quatorzième continue de courir ?' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je veux que mon café reste ouvert. C’est le même souhait, en plus petit.' },
        { qui: 'munchlax', texte: 'C’est honnête.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'C’est la chose la plus honnête que j’aie dite de ma vie.' },
        { scene: 'Il va voir quelqu’un d’autre. La salle, derrière lui, ne se remet pas à parler.' },
      ] },
      { donjon: { palier: 18, etages: 8,
        gardien: { espece: 'golurk', nom: 'GOLEMASTOC', niveau: 5, gardes: 3 } } },
      { ou: 'place', dit: [
        { scene: 'Golemastoc avait pris la centrale sans ordre. Tutétékri n’est pas venu l’aider.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Il croyait me servir. Je ne sers plus à ça.' },
        { qui: 'squirtle', texte: 'Et maintenant ?' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Maintenant je vous donne l’autre moitié, et je m’en vais quelque part.' },
        { scene: 'Il pose une seconde plaque dans la patte de Carapuce. Froide, et elle porte un 14.' },
        { qui: 'kubfu', texte: 'Deux plaques. Le même numéro.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Une pour la monture, une pour le dos. On ne les a jamais remises ensemble.' },
        { qui: 'squirtle', texte: 'C’est une clé.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'C’est une arrivée. Ce n’est pas la même chose, et vous allez l’apprendre.' },
        { scene: 'Les deux plaques, l’une contre l’autre, ne brûlent plus. Elles sonnent.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit. Les deux plaques sont posées côte à côte, et elles sonnent très bas.' },
        { qui: 'squirtle', texte: 'On y va demain.' },
        { qui: 'kubfu', texte: 'Il faut deux descentes. Le Mont Braise d’abord. Il y a quelque chose devant la porte.' },
        { qui: 'squirtle', texte: 'Quoi ?' },
        { qui: 'kubfu', texte: 'Je ne sais pas. Mais le gris du mont vient de là, et il remonte le temps.' },
        { qui: 'munchlax', texte: 'Dormez. Vraiment, cette fois. Dormez.' },
        { scene: 'Ils dorment. C’est la première nuit du jeu où les trois dorment pour de bon.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 19 ============================= */
  /* CRAN 6 — LE DIEU, et le releve est formel sur ce qui en fait un : « un dieu ne se fabrique
   * pas avec des points. Rayquaza ne vaut que deux niveaux de plus que Moltres ; ce qui en fait
   * un dieu, c'est le meteore derriere lui et la moitie du jeu passee a monter vers lui. »
   *
   * DONC +6 ET AUCUNE ESCORTE (`gardes: 0`) : le meme ecart que Tutétékri, et il est seul. Ce
   * qui le separe du rival n'est pas une statistique, c'est que dix-huit chapitres ont parle de
   * lui sans le nommer — le gris du mont, les onze jours, le tour qui n'a pas fini.
   *
   * POINT 25 : « tous les dieux ne se combattent pas. » Celui-la, si. Le suivant, non.
   */
  {
    titre: 'Dialga',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Au matin, le gris du Mont Sélénite est visible depuis la place. Il a doublé.' },
        { qui: 'kubfu', texte: 'Deux pas par jour, c’était avant. Cette nuit il en a fait quarante.' },
        { qui: 'squirtle', texte: 'Donc on n’a plus un an.' },
        { qui: 'kubfu', texte: 'On a onze jours. Je le dis une fois et je ne le redirai pas.' },
        { qui: 'munchlax', texte: 'Dis-le deux fois. Je veux l’entendre deux fois.' },
        { qui: 'kubfu', texte: 'On a onze jours.' },
        { scene: 'Sur l’étagère du réfectoire, la pierre où marche un Keunotor s’est éclaircie d’un ton.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Ça veut dire qu’il bouge. Ça ne veut pas dire qu’il s’en sort.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'La guilde entière est debout. Même les badauds sont entrés, et personne ne les sort.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Vous partez au Mont Braise. Je ne vous accompagne pas.' },
        { qui: 'squirtle', texte: 'Pourquoi ?' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Parce que quelqu’un doit rester pour ouvrir demain matin.' },
        { qui: 'kubfu', texte: 'Et s’il n’y a pas de demain matin ?' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'Alors j’aurai ouvert pour rien, et ça ne m’aura rien coûté.' },
        { qui: 'munchlax', texte: 'C’est la meilleure raison que j’aie entendue.' },
        { scene: 'Il leur donne la clé du tiroir. Il n’y a rien dedans, et c’est un cadeau quand même.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Je viens.' },
        { scene: 'Personne ne l’avait vu rentrer. La neige a gelé entre toutes ses clés.' },
      ] },
      { ou: 'place', dit: [
        { scene: 'Sur la place, Trousselin attend qu’on dise oui ou non. Il attend longtemps.' },
        { qui: 'squirtle', texte: 'Tu nous as vendus.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Oui. Et j’ai noté chaque sortie pendant onze ans. Je connais tous les chemins.' },
        { qui: 'kubfu', texte: 'C’est vrai. Il n’y a pas de meilleure carte que son registre.' },
        { qui: 'squirtle', texte: 'Ce n’est pas une raison de pardonner.' },
        { qui: 'munchlax', texte: 'Non. C’est une raison de l’emmener. On pardonnera après, ou jamais.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Après, ou jamais. Ça me va très bien.' },
        { scene: 'Il marche derrière, à la place qu’Absol occupait, et Absol marche devant.' },
      ] },
      { ou: 'refectoire', dit: [
        { scene: 'Keunotor a mis les quatre assiettes, et il s’assoit à table avec eux.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Je ne m’assois jamais. Aujourd’hui je m’assois.' },
        { qui: 'squirtle', texte: 'Tu nous as servis vingt fois.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Dix-neuf. Je compte aussi, à ma façon.' },
        { qui: 'kubfu', texte: 'Dix-neuf. Il a raison.' },
        { qui: 'squirtle', texte: 'Vous êtes deux, maintenant, à compter.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'On est trois. La pierre sur l’étagère compte les jours.' },
        { qui: 'munchlax', texte: 'Mange. Après on descend.' },
        { scene: 'La pierre, sur l’étagère, est plus claire que la veille. Le pied n’a pas bougé.' },
      ] },
      { donjon: { palier: 19, etages: 9,
        gardien: { espece: 'dialga', nom: 'DIALGA', niveau: 6, gardes: 0 } } },
      { ou: 'place', dit: [
        { scene: 'Le gris s’est arrêté au bord de la place. Il ne recule pas. Il ne monte plus.' },
        { qui: 'kubfu', texte: 'Il est figé. Pas réparé. Figé.' },
        { qui: 'squirtle', texte: 'On a battu un dieu et on n’a rien réparé.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Vous avez arrêté l’horloge. Ce n’est pas la même chose que la remettre.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'Il faut finir le tour. Quelqu’un doit franchir l’arche.' },
        { scene: 'Il est revenu. Personne ne lui demande depuis quand il est là.' },
        { qui: 'kubfu', texte: 'Il y a quatre arches. Antre Glacial, Pilier, Mont Sélénite, et la quatrième.' },
        { qui: 'squirtle', texte: 'La quatrième est en haut du Pilier Céleste.' },
        { qui: 'runerigus', nom: 'TUTÉTÉKRI', texte: 'La quatrième est l’arrivée. Les trois autres ne sont que des passages.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La dernière nuit. Les deux plaques sonnent assez fort pour qu’on les entende du couloir.' },
        { qui: 'squirtle', texte: 'Dis. Si quelqu’un doit monter sur un dos.' },
        { qui: 'kubfu', texte: 'Oui.' },
        { qui: 'squirtle', texte: 'Ce sera moi qui cours. Pas moi qui monte.' },
        { qui: 'kubfu', texte: 'Je sais. Je l’ai su avant toi, et je ne te l’ai pas dit.' },
        { qui: 'squirtle', texte: 'Pourquoi ?' },
        { qui: 'kubfu', texte: 'Parce que tu aurais couru plus vite, et il fallait que tu arrives entier.' },
        { qui: 'munchlax', texte: 'Il a raison. Il a toujours raison. C’est très fatigant.' },
        { scene: 'Au matin, les trois lits sont faits, et la clé du tiroir est posée sur celui du milieu.' },
      ] },
      { fin: 1 },
    ],
  },

  /* ============================ CHAPITRE 20 ============================= */
  /* LA FIN, ET ELLE SEPARE (point 17) : « les quatre jeux principaux se terminent par une
   * DISPARITION — le heros s'efface du monde qu'il vient de sauver, ou c'est le partenaire qui
   * part. Un Donjon Mystere ne finit pas sur une victoire, il finit sur une perte. »
   *
   * CELUI QUI PART, C'EST LE PASSAGER — c'est-a-dire la main qui tenait la console. C'est la
   * seule fin que ce jeu-ci pouvait avoir : le heros est muet (point 5), le partenaire parle,
   * et le seul personnage qui n'a jamais eu de bulle est celui qui joue. Carapuce lui parle
   * directement, et c'est la seule fois.
   *
   * POINT 25 — RAYQUAZA NE SE COMBAT PAS POUR ETRE VAINCU : il garde l'arche et il la rend. Et
   * POINT 18 — « l'apres-generique la defait » : la derniere didascalie dit qu'il reste quelque
   * chose a jouer. Le post-game est le batiment ; l'histoire n'etait que la porte (point 19).
   *
   * LA PLAQUE DU PREMIER MATIN OUVRE LA DERNIERE PORTE (point 24). Vingt chapitres pour que le
   * bout de metal que Carapuce brandissait quatre fois par matin serve a quelque chose : « poser
   * l'objet de la fin dans la premiere scene coute une ligne et paye vingt heures plus tard ».
   */
  {
    titre: 'Le passager',
    pas: [
      { ou: 'place', dit: [
        { scene: 'Le bourg entier est sur la place. Personne ne travaille. Keunotor a fermé.' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'J’ai mis quatre assiettes au chaud. Elles attendront ce qu’il faudra.' },
        { qui: 'squirtle', texte: 'Quatre ?' },
        { qui: 'bidoof', nom: 'KEUNOTOR', texte: 'Quatre. Vous trois, et celle de la plaque. Je ne change pas mes habitudes.' },
        { qui: 'munchlax', texte: 'Toi, je te connais depuis le début.' },
        { qui: 'geodude', nom: 'RACAILLOU', texte: 'Je ne dirai rien. Je veux juste être là quand ça se dira.' },
        { scene: 'Racaillou s’assoit au milieu de la place, et il ne va voir personne.' },
        { qui: 'wigglytuff', nom: 'GRODOUDOU', texte: 'La guilde est ouverte. Elle le sera demain. Allez-y.' },
      ] },
      { ou: 'plage', dit: [
        { scene: 'Sur la plage, Carapuce trace un dernier circuit. Ce n’est pas la Corniche.' },
        { qui: 'squirtle', texte: 'Celui-là, je ne l’ai jamais couru. Il est sur la fresque.' },
        { qui: 'kubfu', texte: 'Quatorze départs, une seule arrivée. Les treize autres sont des retours au bourg.' },
        { qui: 'squirtle', texte: 'Donc treize ont abandonné.' },
        { qui: 'kubfu', texte: 'Non. Treize sont rentrés. Il n’y a qu’un qui soit parti.' },
        { qui: 'squirtle', texte: 'Et il est encore dessus.' },
        { qui: 'absol', nom: 'ABSOL', texte: 'Depuis dix mille ans. C’est le tour le plus long qu’on ait couru.' },
        { qui: 'munchlax', texte: 'On y va.' },
        { scene: 'Les deux plaques, l’une contre l’autre, sonnent la même note que la mer.' },
      ] },
      { ou: 'guilde', dit: [
        { scene: 'Au tableau, Trousselin punaise une dernière feuille. Il l’aplatit deux fois.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Pilier Céleste. Sortie notée. Retour non noté.' },
        { qui: 'kubfu', texte: 'Pourquoi non noté ?' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Parce que je ne sais pas quoi écrire, et je refuse d’inventer.' },
        { qui: 'squirtle', texte: 'Écris « revenus ».' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'Je l’écrirai quand vous serez revenus. Pas avant.' },
        { qui: 'munchlax', texte: 'C’est bien. C’est la première chose bien que tu fais.' },
        { qui: 'klefki', nom: 'TROUSSELIN', texte: 'La deuxième. J’ai noté onze ans de chemins, et ils vous ont servi hier.' },
        { scene: 'Il accroche la punaise à son anneau, et il ne la lâche pas de toute la scène.' },
      ] },
      { donjon: { palier: 20, etages: 10,
        gardien: { espece: 'rayquaza', nom: 'RAYQUAZA', niveau: 6, gardes: 0 } } },
      { ou: 'place', dit: [
        { scene: 'Au sommet, Rayquaza gardait la quatrième arche. Il ne l’a pas défendue longtemps.' },
        { scene: 'Il s’est écarté. Derrière l’arche, un Motorizard à l’arrêt, immobile depuis toujours.' },
        { qui: 'cyclizar', nom: 'MOTORIZARD', texte: 'Tu as les deux plaques. Donc le tour peut finir.' },
        { qui: 'squirtle', texte: 'Tu attends depuis dix mille ans.' },
        { qui: 'cyclizar', nom: 'MOTORIZARD', texte: 'J’attends depuis un virage. Le temps, c’est vous qui l’avez compté.' },
        { qui: 'kubfu', texte: 'Il te manque un passager pour franchir l’arche.' },
        { qui: 'cyclizar', nom: 'MOTORIZARD', texte: 'Il me manque quelqu’un sur le dos. Ce n’est pas pareil, et c’est tout pareil.' },
        { qui: 'munchlax', texte: 'Qui monte ?' },
        { scene: 'Personne ne répond. Carapuce regarde la main qui le dirige depuis le premier matin.' },
      ] },
      { ou: 'place', dit: [
        { scene: 'Carapuce ne parle plus à Wushours ni à Goinfrex. Il parle en l’air, droit devant.' },
        { qui: 'squirtle', texte: 'C’est toi. Depuis le début c’est toi qui nous fais tourner.' },
        { qui: 'squirtle', texte: '« La chaleur du passager réchauffe la monture. » Tu nous réchauffes.' },
        { qui: 'squirtle', texte: 'Je ne t’ai jamais vu. Je ne t’ai jamais remercié. Monte.' },
        { scene: 'La silhouette de la fresque se tient sur le dos du Motorizard. Paume vers le haut.' },
        { qui: 'kubfu', texte: 'Il rend la plaque. Comme sur le mur. C’est la même main, dans le même geste.' },
        { qui: 'cyclizar', nom: 'MOTORIZARD', texte: 'Accroche-toi. Ça fait dix mille ans que je n’ai pas eu chaud.' },
        { scene: 'Ils franchissent l’arche. Le tour est fini. Le gris, partout, redevient de la pierre.' },
        { scene: 'Sur l’étagère du réfectoire, un Keunotor finit son pas et pose son pied.' },
      ] },
      { ou: 'place', dit: [
        { scene: 'Le bourg est entier. Les onze jours sont passés et personne ne les a comptés.' },
        { qui: 'kubfu', texte: 'Il n’est pas revenu.' },
        { qui: 'squirtle', texte: 'Non.' },
        { qui: 'kubfu', texte: 'Tu veux que je compte combien de temps ça fait ?' },
        { qui: 'squirtle', texte: 'Non. Pas celui-là.' },
        { qui: 'munchlax', texte: 'Viens t’asseoir. On a le temps. On a toujours eu le temps.' },
        { scene: 'Keunotor sert quatre assiettes. La quatrième est devant une chaise vide.' },
        { scene: 'La plaque numéro 14 est posée dessus, froide, l’éraflure vers la salle.' },
      ] },
      { ou: 'dortoir', heure: 'nuit', dit: [
        { scene: 'La nuit. Deux plaques froides, trois lits, et un quatrième monté cet après-midi.' },
        { qui: 'squirtle', texte: 'Il reviendra.' },
        { qui: 'kubfu', texte: 'Je ne peux pas te dire oui. Je ne sais pas compter ça.' },
        { qui: 'squirtle', texte: 'Alors ne compte pas. Pour une fois, ne compte pas.' },
        { qui: 'kubfu', texte: 'D’accord.' },
        { qui: 'munchlax', texte: 'Dormez.' },
        { scene: 'Au matin, la plaque numéro 14 est tiède. Personne ne l’a touchée.' },
        { scene: 'Il reste des donjons, et ils n’ont plus rien à voir avec l’histoire. Bonne descente.' },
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
/**
 * OU L'ON EN EST POUR CELUI QUI REGARDE (8 octobre 2026).
 *
 * Antoine : « comment continuer l'histoire ? Je suis bloque a "fini l'histoire" ». Il ne
 * l'etait pas : sa sauvegarde portait deja `chapitre 2, chapPas 0`. C'est l'ECRAN qui
 * disait le contraire, et a trois endroits a la fois — le pied de la cartouche (« histoire
 * terminee »), la fiche de quete (« la suite n'est pas encore ecrite ») et le comptoir de
 * la guilde, qui faisait disparaitre sa section.
 *
 * LA CAUSE EST UN DECALAGE ENTRE DEUX INSTANTS. `djHistoireSuite` fait entrer dans le
 * chapitre suivant, mais c'est une ECRITURE : elle n'a lieu que dans le battement, qui ne
 * tourne qu'au bourg. Entre le moment ou l'on boucle un chapitre et celui ou l'on remet un
 * pied sur la place, tout ce qui DECRIT l'histoire lisait donc un chapitre fini et en
 * concluait que le jeu etait fini — sur le rayon des cartouches, c'est-a-dire avant meme
 * d'avoir lance la partie.
 *
 * D'OU DEUX LECTURES DE LA MEME PROGRESSION, et c'est une distinction qui tient :
 *   — `djHistoireEtat` rend l'etat BRUT, celui qu'on ECRIT. `djHistoirePret`, `djHistoireJoue`,
 *     `djHistoireAvance` et `djHistoireSuite` s'en servent : elles avancent un curseur, et un
 *     curseur ne se devine pas ;
 *   — `djHistoireVu` rend l'etat VU, le basculement resolu en lecture. Tout ce qui raconte
 *     au joueur ou il en est passe par la — la fiche de quete, le comptoir de la guilde, le
 *     pied de la cartouche, et la descente que le chapitre attend.
 *
 * Elle n'ecrit rien : le chapitre suivant est deja la verite, le battement ne fait que la
 * poser sur le disque une fraction de seconde plus tard.
 */
function djHistoireVu(sv) {
  var h = djHistoireEtat(sv);
  if (!h || !h.fini || h.n >= djChapMax()) return h;
  return djHistoireEtat({ chapitre: h.n + 1, chapPas: 0 });
}

function djHistoireConsigne(sv) {
  var h = djHistoireVu(sv);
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
  var dedans = djHistoireDerniereScene(h.ch, Math.min(h.i, h.ch.pas.length));
  if (dedans) return dedans;
  /* ET IL TRAVERSE LA FRONTIERE DES CHAPITRES. Au premier pas d'un chapitre il n'y a rien
   * derriere soi — or c'est exactement l'instant ou l'on a le plus besoin qu'on nous
   * rappelle ce qui vient de se passer : on vient de boucler le precedent. On remonte donc
   * au chapitre d'avant, prendre sa derniere didascalie. */
  var avant = djChapitre(h.n - 1);
  return avant ? djHistoireDerniereScene(avant, avant.pas.length) : '';
}

/** LA DERNIERE DIDASCALIE AVANT LE PAS `jusqua`, dans ce chapitre-ci. */
function djHistoireDerniereScene(ch, jusqua) {
  for (var i = Math.min(jusqua, ch.pas.length) - 1; i >= 0; i--) {
    var dit = (ch.pas[i] || {}).dit || [];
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
 *
 * ET LE NOM ARRIVE SANS SON ARTICLE : « Foret de Jade », « Mont Selenite ». Une replique
 * qui ecrit « parti vers {donjon} » rend donc « parti vers Foret de Jade », et y coller un
 * « la » casserait au premier donjon masculin. La phrase doit se tourner SANS article —
 * « Direction {donjon} », « {donjon}, trois etages » — et c'est a l'ecriture de le faire,
 * pas a la substitution de le devenir.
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
function djHistoireTic(e, sv) { djHistoireSuite(sv); return djHistoireJoue(e, sv); }

/**
 * LA SUITE QUI VIENT D'ETRE ECRITE (8 octobre 2026).
 *
 * `djHistoireAvance` a deux branches, et la seconde est un cul-de-sac VOLONTAIRE : arrive
 * au dernier chapitre ecrit, le curseur passe DERRIERE son dernier pas et l'histoire
 * s'arrete en attendant la suite — plutot que de repartir au chapitre 1, ce qui se lirait
 * comme « tu as tout perdu ».
 *
 * MAIS LA SUITE ARRIVE UN JOUR, et ce jour-la la sauvegarde est coincee : elle a consomme
 * le `fin` du chapitre 1 a une epoque ou `djChapMax()` valait 1, donc elle porte
 * `chapitre: 1, chapPas: 7` et plus rien ne la fera avancer — les dix-neuf chapitres
 * suivants seraient invisibles pour la seule partie qui avait fini le premier. C'est
 * arrive pour de vrai le jour ou les chapitres 2 a 20 ont ete ecrits.
 *
 * Deux lignes, et elles valent pour toutes les suites a venir : si le chapitre courant est
 * fini et qu'il en existe un apres, on y entre. C'est le battement qui l'appelle — il
 * tourne au bourg dans les DEUX cartouches, et c'est deja le seul endroit qui ecrit la
 * progression.
 */
function djHistoireSuite(sv) {
  if (!sv) return false;
  var h = djHistoireEtat(sv);
  if (!h || !h.fini || h.n >= djChapMax()) return false;
  sv.chapitre = h.n + 1;
  sv.chapPas = 0;
  if (typeof djSauveEcrit === 'function') djSauveEcrit();
  return true;
}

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
  /* `djHistoireVu` ET NON `djHistoireEtat` : c'est le comptoir de la guilde qui affiche
   * cette descente, et il lit l'etat VU. Les deux doivent dire la meme chose, sinon le
   * bouton PARTIR s'affiche et ne fait rien — on a paye cette faute deux fois en octobre,
   * sur les comptoirs du bourg puis sur la guilde elle-meme. */
  var h = djHistoireVu(sv);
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
