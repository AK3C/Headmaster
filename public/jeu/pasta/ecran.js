/**
 * EMERALD PASTA — LES REGLES D'ECRAN, A PART DE LA PAGE.
 *
 * Tout ce qui se decide sans toucher au DOM vit ici : le banc (`test/pasta.js`) charge ce
 * fichier comme un module et verifie les regles sans navigateur, exactement comme
 * `public/jeu/echecs/regles.js`. La page, elle, le charge par un `<script src>`.
 *
 * Ce n'est pas une precaution de style : un etat de largeur qui se trompe ne se voit que
 * sur l'iPad d'Antoine, a la main, en tirant la poignee de la fenetre — soit le plus
 * cher des moyens de constater un `>=` ecrit `>`.
 */
(function (racine) {
  'use strict';

  /* EN DESSOUS, LA MOITIE GAUCHE NE SERT PLUS A RIEN. La fenetre de l'arcade fait un
   * neuvieme de l'ecran par defaut : coupee en deux, il reste ~220 px au jeu, soit un
   * ecran GBA minuscule. 760 px est la largeur en dessous de laquelle on prefere le jeu
   * seul — un iPad en portrait (768) garde donc les deux moities, de justesse et
   * volontairement. */
  const SEUIL = 760;

  /**
   * Les trois etats, et un seul bouton pour passer du troisieme au premier :
   *   'deux' — assez large : jeu a droite, apprentissage a gauche ;
   *   'jeu'  — etroit : le jeu seul, plus le bouton « Apprentissage plein ecran » ;
   *   'app'  — bouton enfonce : l'apprentissage seul, le jeu CONTINUE de tourner derriere.
   *
   * Le troisieme etat ne depend pas de la largeur : enfonce, il tient meme sur un grand
   * ecran — c'est une revision de vocabulaire, le jeu peut attendre debout.
   */
  function etatEcran(largeur, plein) {
    if (plein) return 'app';
    return largeur >= SEUIL ? 'deux' : 'jeu';
  }

  /* =======================================================================
   *  TROUVER LA PHRASE DANS LA MEMOIRE DU JEU
   *
   * En Gen 3, une boite de dialogue est ecrite par un *text printer* dont un champ
   * pointe sur le caractere en cours — un pointeur qui avance pendant que les lettres
   * tombent. On n'a pas les symboles de la version italienne : on trouve donc l'adresse
   * du champ PAR BALAYAGE, en cherchant dans le heap du coeur des entiers de 32 bits qui
   * soient des adresses de phrases CONNUES (le corpus est indexe par adresse GBA, d'ou
   * `/api/pasta/adresses.bin`).
   *
   * LE PIEGE QUI DECIDE DE TOUT L'ALGORITHME : le heap du coeur contient aussi LA ROM
   * ENTIERE, donc toutes les tables de pointeurs du jeu. Un balayage naif rend des
   * milliers de candidats, tous parfaitement valides et tous inutiles. Ce qui distingue
   * le bon, c'est qu'il **CHANGE** : une table de la ROM ne bouge jamais, le champ du
   * text printer change a chaque boite. On garde donc les candidats d'une pression a
   * l'autre et on ne retient que ceux qui ont bouge au moins une fois.
   * ======================================================================= */

  /* Un pointeur du GBA : `0x08…` la ROM, `0x02…` l'EWRAM (une phrase avec substitution
   * est recopiee en RAM, `gStringVar4`), `0x03…` l'IWRAM. Tout le reste est une donnee
   * qui ressemble a un nombre. */
  function estPointeur(v) {
    const haut = v >>> 24;
    return haut === 0x08 || haut === 0x09 || haut === 0x02 || haut === 0x03;
  }

  /* DANS QUELLE PHRASE TOMBE CET ENTIER. `paires` est un `Uint32Array` de couples
   * (adresse, longueur) trie par adresse : on cherche le dernier debut situe en dessous
   * et on verifie qu'on est bien dedans. Rend l'indice du couple, ou -1.
   *
   * CHERCHER « DANS » ET NON « EGAL A » EST LA CORRECTION DU 26 NOVEMBRE 2026. Le champ
   * du text printer pointe sur le caractere EN COURS : pendant que les lettres tombent il
   * vaut « debut + 37 ». Ne reconnaitre que les debuts eliminait donc le seul candidat
   * qu'on cherchait, a chaque relecture — c'est ce qui a fait echouer l'essai sur le
   * discours du professeur Birch, ou le balayage ne convergeait jamais. */
  function dansPhrase(paires, v) {
    let a = 0, b = (paires.length >> 1) - 1, trouve = -1;
    while (a <= b) {
      const m = (a + b) >> 1;
      if (paires[m * 2] <= v) { trouve = m; a = m + 1; } else b = m - 1;
    }
    if (trouve < 0) return -1;
    return (v - paires[trouve * 2]) < paires[trouve * 2 + 1] ? trouve : -1;
  }

  /* Gardee pour ce qui ne veut qu'un debut exact (l'ancien sens). */
  function connue(paires, v) {
    const i = dansPhrase(paires, v);
    return i >= 0 && paires[i * 2] === v;
  }

  /* Les offsets (en octets, alignes sur 4) ou le heap porte une adresse TOMBANT DANS une
   * phrase connue. `max` borne la recolte.
   *
   * Il y en a beaucoup — le heap contient la ROM entiere, donc ses tables de pointeurs —
   * et c'est attendu : ce n'est pas ce balayage qui tranche, c'est le mouvement. */
  function balaye(heap, adrs, max) {
    const trouves = [];
    const fin = heap.length - 4;
    for (let i = 0; i <= fin; i += 4) {
      const v = (heap[i] | (heap[i + 1] << 8) | (heap[i + 2] << 16) | (heap[i + 3] << 24)) >>> 0;
      if (!estPointeur(v) || dansPhrase(adrs, v) < 0) continue;
      trouves.push({ off: i, val: v, bouge: 0 });
      if (max && trouves.length >= max) break;
    }
    return trouves;
  }

  /* CE QUI SIGNE UN TEXT PRINTER, ET RIEN D'AUTRE : entre deux images, son pointeur a
   * AVANCE DE QUELQUES OCTETS, dans la MEME phrase. Un compteur quelconque fait des bonds
   * n'importe ou ; une table de la ROM ne bouge pas du tout ; le pointeur de la boite
   * suivante change de phrase. D'ou les trois conditions.
   *
   * C'est cette regle qui permet de converger SUR UNE SEULE PRESSION : il suffit de
   * relire le heap 150 ms plus tard pendant que le texte s'ecrit — au lieu de demander a
   * Antoine d'aller ouvrir une deuxieme boite de dialogue. */
  function avance(a, b, paires, saut) {
    if (b <= a) return false;
    if (b - a > (saut || 80)) return false;
    const ia = dansPhrase(paires, a);
    return ia >= 0 && ia === dansPhrase(paires, b);
  }

  /* Le tri d'un balayage : on garde ceux qui ont avance dans leur phrase. */
  function avances(cands, heap, paires, saut) {
    const gardes = [];
    for (const c of cands) {
      const v = litMot(heap, c.off);
      if (!avance(c.val, v, paires, saut)) continue;
      gardes.push({ off: c.off, val: v, bouge: c.bouge + 1 });
    }
    return gardes;
  }

  function litMot(heap, off) {
    return (heap[off] | (heap[off + 1] << 8) | (heap[off + 2] << 16) | (heap[off + 3] << 24)) >>> 0;
  }

  /* Relire les candidats : on jette ceux qui ne pointent plus une phrase connue, et on
   * COMPTE les changements. C'est ce compteur qui separe le champ du text printer d'une
   * table de la ROM — laquelle ne bougera jamais. */
  function affine(cands, heap, adrs) {
    const gardes = [];
    for (const c of cands) {
      const v = litMot(heap, c.off);
      if (!estPointeur(v) || dansPhrase(adrs, v) < 0) continue;
      gardes.push({ off: c.off, val: v, bouge: c.bouge + (v !== c.val ? 1 : 0) });
    }
    return gardes;
  }

  /* =======================================================================
   *  LE MEME BALAYAGE, EN TABLEAUX TYPES — c'est celui que la page utilise.
   *
   * POURQUOI : le heap du coeur fait des dizaines de MEGA-OCTETS (il contient la ROM
   * entiere), donc des millions de mots de 32 bits a lire, et le premier balayage rend
   * facilement des centaines de milliers de candidats. Un objet par candidat, c'est
   * autant d'allocations sur un iPad — et le ramasse-miettes au milieu d'un balayage se
   * voit a l'ecran. Deux `Uint32Array` ne coutent rien et se parcourent a la meme
   * vitesse.
   *
   * L'ordre des deux tests compte : `estPointeur` est trois instructions, `dansPhrase`
   * est une dichotomie. Un mot sur deux cent cinquante seulement passe le premier.
   * ======================================================================= */
  function balayeT(heap, paires, max) {
    const plafond = max || 4000000;
    let offs = new Uint32Array(1 << 14);
    let vals = new Uint32Array(1 << 14);
    let n = 0;
    const fin = heap.length - 4;
    for (let i = 0; i <= fin; i += 4) {
      const v = (heap[i] | (heap[i + 1] << 8) | (heap[i + 2] << 16) | (heap[i + 3] << 24)) >>> 0;
      const haut = v >>> 24;
      if (haut !== 0x08 && haut !== 0x09 && haut !== 0x02 && haut !== 0x03) continue;
      if (dansPhrase(paires, v) < 0) continue;
      if (n === offs.length) {
        if (n >= plafond) break;
        const o2 = new Uint32Array(offs.length * 2); o2.set(offs); offs = o2;
        const v2 = new Uint32Array(vals.length * 2); v2.set(vals); vals = v2;
      }
      offs[n] = i; vals[n] = v; n++;
    }
    return { offs: offs.subarray(0, n), vals: vals.subarray(0, n), n };
  }

  /* Ne garder que ceux qui ont AVANCE dans leur phrase depuis la lecture precedente.
   * C'est l'etape qui fait tomber des centaines de milliers de candidats a quelques
   * unites, en 150 ms et sans rien demander a personne. */
  function avancesT(ens, heap, paires, saut) {
    const offs = new Uint32Array(ens.n);
    const vals = new Uint32Array(ens.n);
    let n = 0;
    for (let k = 0; k < ens.n; k++) {
      const off = ens.offs[k];
      const v = litMot(heap, off);
      if (!avance(ens.vals[k], v, paires, saut)) continue;
      offs[n] = off; vals[n] = v; n++;
    }
    return { offs: offs.subarray(0, n), vals: vals.subarray(0, n), n };
  }

  /* =======================================================================
   *  ECARTER LA COPIE DE LA ROM — le filtre qui manquait
   *
   * LE JOURNAL DU 27 NOVEMBRE 2026 a tranche une question qu'on se posait de travers.
   * L'emulateur tournait (le compteur d'images avancait de 94 en 400 ms), la memoire
   * etait la bonne, et pourtant **1 ou 2 candidats sur 29 800** seulement changeaient de
   * valeur. La conclusion ne se discute pas : les 29 798 autres sont dans la **copie de la
   * ROM** chargee dans le heap — ses tables de pointeurs, constantes par nature.
   *
   * Et le mouvement n'etait pas le bon critere : quand une boite a FINI de s'ecrire (ce
   * qui est son etat pendant presque tout le temps ou on la lit), le champ du text printer
   * ne bouge plus — il reste pose sur la fin de la phrase, donc **dans** la phrase, donc
   * parfaitement resolvable. Exiger qu'il bouge, c'etait exiger de taper dans les deux
   * secondes ou les lettres tombent.
   *
   * CE QUI DISTINGUE LA ROM, c'est qu'elle est DENSE et CONTIGUE : 16 Mo d'un bloc, avec
   * des milliers de pointeurs dedans. La RAM emulee, elle, en contient une poignee. On
   * compte donc les candidats par tranche de 1 Mo : les tranches surpeuplees sont la ROM,
   * ce qui reste ailleurs est ce qu'on cherche.
   * ======================================================================= */
  const TRANCHE = 1 << 20;          // 1 Mo

  /* Les tranches a ecarter : celles qui portent au moins `seuil` candidats. */
  function tranchesDenses(ens, seuil) {
    const compte = new Map();
    for (let k = 0; k < ens.n; k++) {
      const t = (ens.offs[k] / TRANCHE) | 0;
      compte.set(t, (compte.get(t) || 0) + 1);
    }
    const denses = new Set();
    for (const [t, n] of compte) if (n >= (seuil || 200)) denses.add(t);
    return denses;
  }

  /* Ce qui n'est PAS dans une tranche dense : la poignee de pointeurs qui vit en RAM. */
  function horsDenses(ens, denses) {
    const offs = new Uint32Array(ens.n);
    const vals = new Uint32Array(ens.n);
    let n = 0;
    for (let k = 0; k < ens.n; k++) {
      if (denses.has((ens.offs[k] / TRANCHE) | 0)) continue;
      offs[n] = ens.offs[k]; vals[n] = ens.vals[k]; n++;
    }
    return { offs: offs.subarray(0, n), vals: vals.subarray(0, n), n };
  }

  /* =======================================================================
   *  SUIVRE LES CANDIDATS DANS LE TEMPS — ce qui separe vraiment le bon
   *
   * LE JOURNAL DU 27 NOVEMBRE 2026, encore lui : apres avoir ecarte la ROM il restait
   * **920** candidats, la page a pris le premier (offset 424284), il pointait « I miei
   * splendidi POKéMON sono cresciuti! » — et il n'a plus jamais change, quel que soit le
   * dialogue a l'ecran. Deux defauts en un : le choix etait arbitraire, et l'offset une
   * fois retenu n'etait plus jamais remis en question.
   *
   * CE QUI DISTINGUE LE CHAMP DU TEXT PRINTER DE 919 AUTRES MOTS : lui change **quand la
   * boite change**, et sa nouvelle valeur est encore l'adresse d'une phrase connue. Un
   * mot de donnees qui change tombe n'importe ou ; un mot constant ne change pas. Il faut
   * donc du TEMPS, pas une image : on relit les candidats a intervalle regulier et on
   * compte, pour chacun, le nombre de fois ou il a saute d'une phrase a une autre.
   * ======================================================================= */
  function suivreInit(ens) {
    return {
      offs: Uint32Array.from(ens.offs.subarray(0, ens.n)),
      vals: Uint32Array.from(ens.vals.subarray(0, ens.n)),
      chg: new Uint16Array(ens.n),      // les sauts qui ATTERRISSENT dans une phrase
      tot: new Uint16Array(ens.n),      // tous les changements, texte ou pas
      vu: new Uint8Array(ens.n),        // a-t-il deja vise une phrase connue ?
      n: ens.n,
    };
  }

  /* Relire et compter. On ne compte QUE les changements qui restent dans le corpus : un
   * mot qui part vers n'importe quoi n'est pas un pointeur de texte, et il sort du suivi
   * (`chg` remis a zero) — sinon le bruit finit par gagner le classement. */
  function suivreMaj(suivi, heap, paires) {
    let bouges = 0;
    for (let k = 0; k < suivi.n; k++) {
      const v = litMot(heap, suivi.offs[k]);
      if (v === suivi.vals[k]) continue;
      suivi.vals[k] = v;
      if (suivi.tot && suivi.tot[k] < 65535) suivi.tot[k]++;
      /* ON COMPTE A PART CE QUI CHANGE ET CE QUI CHANGE **VERS DU TEXTE**. Un mot qui
       * s'agite sans jamais viser une phrase est du bruit (un compteur, un registre) ; le
       * champ du text printer, lui, atterrit dans le corpus. Distinguer les deux est ce
       * qui permet de dire « il est ici mais je le note mal » plutot que « il n'est pas
       * la » — on a passe trois essais a confondre les deux (27 novembre 2026). */
      if (dansPhrase(paires, v) < 0) { suivi.chg[k] = 0; continue; }
      if (suivi.vu) suivi.vu[k] = 1;
      if (suivi.chg[k] < 65535) suivi.chg[k]++;
      bouges++;
    }
    return bouges;
  }

  /* Combien de candidats visent, EN CE MOMENT, une phrase connue. */
  function dansCorpus(suivi, paires) {
    const ix = [];
    for (let k = 0; k < suivi.n; k++) if (dansPhrase(paires, suivi.vals[k]) >= 0) ix.push(k);
    return ix;
  }

  /* Les candidats du plus changeant au moins changeant. A egalite, le plus petit offset :
   * il faut un ordre stable, sinon deux pressions de suite ne rendent pas la meme chose. */
  function classement(suivi) {
    const ordre = [];
    for (let k = 0; k < suivi.n; k++) ordre.push(k);
    ordre.sort((a, b) => (suivi.chg[b] - suivi.chg[a]) || (suivi.offs[a] - suivi.offs[b]));
    return ordre;
  }

  /* =======================================================================
   *  TROUVER LA MEMOIRE VIVE AVANT DE LA FOUILLER
   *
   * LA SONDE DU 27 NOVEMBRE 2026 a renverse la recherche. Sur 32 768 echantillons pris
   * tous les 4 ko dans les 128 Mo du coeur, **22 changeaient** en 400 ms — et ils
   * tenaient presque tous dans **une seule tranche, vers 38 Mo**. Tout le reste est mort :
   * la copie de la ROM, les tables, et des dizaines de Mo jamais alloues. Or nos 937
   * candidats vivaient tous vers 0,4 Mo. On fouillait un cimetiere.
   *
   * D'ou l'ordre des operations, desormais : on trouve d'abord OU ca bouge, et on ne
   * balaye QUE la. Ca coute deux lectures espacees de 300 ms, et ca remplace un balayage
   * de 128 Mo par un balayage de quelques Mo.
   * ======================================================================= */
  function echantillonne(heap, pas) {
    const n = (heap.length / pas) | 0;
    const v = new Uint32Array(n);
    for (let i = 0; i < n; i++) v[i] = litMot(heap, i * pas);
    return v;
  }

  /* Les tranches de 1 Mo ou quelque chose a change entre les deux echantillons, plus
   * leurs voisines : la RAM emulee ne tient pas forcement dans une tranche ronde, et
   * rater le bord serait rater le champ qu'on cherche. */
  function tranchesVives(avant, heap, pas) {
    const vives = new Set();
    const n = Math.min(avant.length, (heap.length / pas) | 0);
    for (let i = 0; i < n; i++) {
      if (litMot(heap, i * pas) === avant[i]) continue;
      const t = ((i * pas) / TRANCHE) | 0;
      vives.add(t);
      if (t > 0) vives.add(t - 1);
      vives.add(t + 1);
    }
    return vives;
  }

  /* Le balayage, limite aux tranches vives — et SANS exiger que la valeur tombe deja dans
   * une phrase connue. C'est la deuxieme lecon de la sonde : au moment ou l'on regarde, le
   * champ peut tres bien pointer sur une chaine que notre corpus ne connait pas (un nom du
   * joueur, un menu systeme). Ce qui le trahira, c'est qu'il VISERA une phrase connue plus
   * tard. On garde donc tout ce qui ressemble a un pointeur de ROM. */
  function balayeVives(heap, vives, max) {
    const plafond = max || 2000000;
    let offs = new Uint32Array(1 << 12);
    let vals = new Uint32Array(1 << 12);
    let n = 0;
    for (const t of [...vives].sort((a, b) => a - b)) {
      const debut = t * TRANCHE;
      const fin = Math.min(heap.length - 4, debut + TRANCHE - 4);
      if (debut >= heap.length) continue;
      for (let i = debut; i <= fin; i += 4) {
        const v = litMot(heap, i);
        const haut = v >>> 24;
        if (haut !== 0x08 && haut !== 0x09) continue;   // un pointeur vers la cartouche
        if (n === offs.length) {
          if (n >= plafond) return { offs: offs.subarray(0, n), vals: vals.subarray(0, n), n };
          const o2 = new Uint32Array(offs.length * 2); o2.set(offs); offs = o2;
          const v2 = new Uint32Array(vals.length * 2); v2.set(vals); vals = v2;
        }
        offs[n] = i; vals[n] = v; n++;
      }
    }
    return { offs: offs.subarray(0, n), vals: vals.subarray(0, n), n };
  }

  /* =======================================================================
   *  TOUS LES POINTEURS DE CARTOUCHE, ROM EXCLUE
   *
   * TROISIEME RENVERSEMENT, ET LE DERNIER (27 novembre 2026). Chercher « ou ca bouge »
   * puis fouiller la ne suffit pas : un echantillon tous les 4 ko ne voit qu'un millieme
   * de la memoire, et une tranche peut etre bien vivante sans qu'aucun des mots tires au
   * sort n'ait change. Le journal l'a montre : 8 833 candidats dans les tranches dites
   * vives, 344 visant du texte — tous des tables FIGEES (chg=0, tot=0), et le champ du
   * jeu nulle part.
   *
   * On arrete de deviner l'endroit. On prend **tout** ce qui ressemble a un pointeur vers
   * la cartouche dans les 128 Mo (`0x08…`), on jette les tranches ou il y en a des
   * milliers — c'est la copie de la ROM et ses tables —, et on suit le reste. Quelques
   * centaines de milliers de mots relus toutes les 400 ms : c'est quelques millisecondes,
   * et ca ne depend plus d'aucune hypothese sur la carte memoire du coeur.
   * ======================================================================= */
  function balayePointeurs(heap, max, hauts) {
    const plafond = max || 1500000;
    const quoi = hauts || [0x08, 0x09];
    let offs = new Uint32Array(1 << 16);
    let vals = new Uint32Array(1 << 16);
    let n = 0;
    const fin = heap.length - 4;
    for (let i = 0; i <= fin; i += 4) {
      const haut = heap[i + 3];
      if (quoi.indexOf(haut) < 0) continue;
      const v = (heap[i] | (heap[i + 1] << 8) | (heap[i + 2] << 16) | (haut << 24)) >>> 0;
      if (n === offs.length) {
        if (n >= plafond) break;
        const o2 = new Uint32Array(offs.length * 2); o2.set(offs); offs = o2;
        const v2 = new Uint32Array(vals.length * 2); v2.set(vals); vals = v2;
      }
      offs[n] = i; vals[n] = v; n++;
    }
    return { offs: offs.subarray(0, n), vals: vals.subarray(0, n), n };
  }

  /* Le meilleur candidat : celui qui a le plus bouge. `null` tant que rien n'a bouge —
   * et c'est une reponse, pas un echec : il faut une deuxieme boite de dialogue pour
   * trancher, et seul Antoine peut la faire apparaitre. */
  function meilleur(cands) {
    let b = null;
    for (const c of cands) if (c.bouge > 0 && (!b || c.bouge > b.bouge)) b = c;
    return b;
  }

  /* =======================================================================
   *  LE TEXT PRINTER, PAR SA PAIRE
   *
   * MESURE DU 27 NOVEMBRE 2026, pendant que l'ecran affichait « Ciao! Scusa se ti ho
   * fatto attendere. » : la memoire portait quatre mots visant cette phrase, en DEUX
   * PAIRES identiques (a 22,25 Mo et a 39,64 Mo). Dans chaque paire, un mot pointe le
   * DEBUT de la phrase, et 160 octets plus loin un second pointe **dans** la phrase, au
   * caractere en cours.
   *
   * C'est la signature du text printer, et elle est tres specifique : une table de la
   * cartouche pointe toujours un debut. Ce qui m'a fait tourner en rond, ce n'est pas ce
   * critere — c'est que je dressais la liste des candidats **une seule fois**, avant
   * qu'aucune boite ne soit affichee. Le bon n'y entrait jamais. On rebalaie donc a
   * chaque pression : 250 ms, et aucune hypothese a garder d'un instant a l'autre.
   * ======================================================================= */
  /* LA PAIRE, DANS SA FORME DEFINITIVE (27 novembre 2026, mesuree a l'ecran) : un mot qui
   * porte le DEBUT EXACT d'une phrase connue, et 160 octets plus loin un mot qui porte une
   * adresse un peu plus loin — le caractere en cours. Il depasse la fin de la phrase quand
   * la boite est finie d'ecrire, d'ou la tolerance de 2 000 octets.
   *
   * Il y en a des milliers (les tables de scripts de la cartouche ont la meme forme), et
   * c'est voulu : on ne cherche pas a les distinguer par leur forme mais par le TEMPS.
   * Seul celui du jeu change quand le dialogue avance. */
  /* CE QUE LA MESURE A DIT, ET POURQUOI CETTE FONCTION N'EST PLUS APPELEE : les paires
   * existent (quatre mots, deux paires, pendant que « Ciao! Scusa se ti ho fatto
   * attendere. » etait a l'ecran, a 22,25 Mo et 39,64 Mo) — mais suivies a travers quatre
   * pressions, avec le dialogue qui avance, elles ne changent JAMAIS. Ce sont des tables
   * de scripts de la cartouche, pas le champ du jeu. Gardee parce que la mesure a coute
   * cher et que la forme est juste ; a ne pas rebrancher sans nouvelle mesure. */
  function pairesImprimeur(heap, adrs, ecart) {
    const e = ecart || 160;
    const out = [];
    const fin = heap.length - e - 4;
    for (let i = 0; i <= fin; i += 4) {
      const a = litMot(heap, i);
      const haut = a >>> 24;
      if (haut !== 0x08 && haut !== 0x09) continue;
      const k = dansPhrase(adrs, a);
      if (k < 0 || adrs[k * 2] !== a) continue;        // il faut un DEBUT exact
      const b = litMot(heap, i + e);
      if (b < a || b > a + 2000) continue;
      out.push({ off: i, debut: a, dans: b - a });
    }
    return out;
  }

  function imprimeurs(heap, paires, ecartMax) {
    const max = ecartMax || 256;
    const out = [];
    const fin = heap.length - 4;
    for (let i = 0; i <= fin; i += 4) {
      const v = litMot(heap, i);
      const haut = v >>> 24;
      if (haut !== 0x08 && haut !== 0x09) continue;
      const k = dansPhrase(paires, v);
      if (k < 0) continue;
      const dans = v - paires[k * 2];
      /* HUIT OCTETS AU MOINS : au debut exact, c'est une table ; dans la phrase, c'est
       * quelqu'un qui est en train de l'ecrire. */
      if (dans < 8) continue;
      let ecart = -1;
      for (let j = Math.max(0, i - max); j < i; j += 4) {
        if (litMot(heap, j) === paires[k * 2]) { ecart = i - j; break; }
      }
      if (ecart < 0) continue;
      out.push({ off: i, val: v, dans, ecart });
    }
    return out;
  }

  /* =======================================================================
   *  LIRE LE TEXTE DANS LA MEMOIRE, SANS AUCUN POINTEUR
   *
   * QUATRIEME APPROCHE, ET LA BONNE RAISON D'Y VENIR (27 novembre 2026) : apres
   * 259 681 pointeurs de ROM balayes (596 visant du texte, **aucun** n'ayant jamais
   * bouge) et 237 094 pointeurs de RAM (65 agites, tous des adresses de PILE —
   * `0x03006xxx`), le constat s'impose : on ne trouvera pas le champ du text printer par
   * la memoire, en tout cas pas comme ca.
   *
   * Alors on arrete de chercher l'adresse du texte et on cherche LE TEXTE. Le jeu encode
   * ses chaines avec sa propre table (majuscules a partir de `0xBB`, minuscules a partir
   * de `0xD5`, accents dans les tres bas octets) et les termine par `0xFF`. Un bloc d'au
   * moins quinze octets lisibles dans une zone qui n'est PAS la copie de la ROM, c'est du
   * texte vivant : `gStringVar4`, le tampon de la boite, ce que le jeu est en train
   * d'afficher. On le decode, et le serveur dit de quelle phrase il s'agit.
   *
   * Avantage qu'aucune approche par pointeur n'aura jamais : ca marche aussi pour les
   * phrases A SUBSTITUTION, ou la RAM porte « ANTOINE » la ou le corpus porte
   * « {JOUEUR} » — le serveur compare les lettres, pas les adresses.
   * ======================================================================= */

  /* Un octet qui peut appartenir a du texte du jeu. Les lettres, les chiffres, la
   * ponctuation, l'espace (`0x00`) et les accents des bas octets ; `0xFE` est le saut de
   * ligne, `0xFF` la fin. Tout le reste casse le bloc — c'est ce filtre qui separe du
   * texte de 128 Mo de code et de donnees. */
  function octetTexte(b) {
    return (b >= 0xbb && b <= 0xee) || (b >= 0xa1 && b <= 0xba)
      || (b >= 0x01 && b <= 0x2b) || b === 0x00 || b === 0xfe
      || (b >= 0xef && b <= 0xf9) || (b >= 0x51 && b <= 0x5d);
  }

  /* Les blocs de texte d'une zone : au moins `min` octets lisibles d'affilee. On exige
   * une vraie LETTRE dedans, sans quoi une plage d'espaces (`0x00`, soit des octets nuls)
   * passerait pour du texte — et la memoire en est pleine. */
  function blocsTexte(heap, debut, fin, min) {
    const blocs = [];
    let i = Math.max(0, debut);
    const stop = Math.min(heap.length, fin);
    while (i < stop) {
      if (!octetTexte(heap[i])) { i++; continue; }
      let j = i, lettres = 0;
      while (j < stop && octetTexte(heap[j])) {
        const b = heap[j];
        if ((b >= 0xbb && b <= 0xee) || (b >= 0x01 && b <= 0x2b)) lettres++;
        j++;
      }
      if (j - i >= (min || 15) && lettres >= 8) blocs.push({ off: i, len: j - i });
      i = j + 1;
    }
    return blocs;
  }

  /* DU TEXTE, OU DES OCTETS QUI SE DECODENT ? Le meme crible que le serveur : douze
   * lettres au moins, et **quatre sur cinq en ASCII**. L'italien du jeu n'accentue qu'en
   * minuscules ; la donnee graphique, elle, se decode en suites de capitales accentuees —
   * « Ì É Ò Ë Ì È Ì Ì Î É ». Compter les lettres sans regarder LESQUELLES laissait passer
   * exactement ca, et comme ces blocs-la changent a chaque image, la veille les prenait
   * pour le texte a l'ecran (27 novembre 2026). */
  function texteCredible(t) {
    const txt = String(t || '');
    const lettres = (txt.match(/\p{L}/gu) || []).length;
    if (lettres < 12) return false;
    const ascii = (txt.match(/[A-Za-z]/g) || []).length;
    if (ascii / lettres < 0.8) return false;
    /* TROIS MOTS AU MOINS. Une suite de lettres sans espace n'est pas une phrase, et la
     * memoire d'un jeu en est pleine (des tables d'octets qui se decodent). */
    if ((txt.match(/[\p{L}']{2,}/gu) || []).length < 3) return false;
    /* AUCUNE LETTRE NE DOIT DOMINER. « iiiiiiiiiiiiZhi… » passait tous les criteres
     * precedents — douze lettres, presque toutes de l'ASCII — et le banc l'a attrape des
     * sa premiere execution (27 novembre 2026). Dans une vraie phrase, la lettre la plus
     * frequente pese moins d'un tiers. */
    const freq = Object.create(null);
    let max = 0;
    for (const c of txt.toLowerCase().replace(/[^a-z]/g, '')) {
      freq[c] = (freq[c] || 0) + 1;
      if (freq[c] > max) max = freq[c];
    }
    if (ascii && max / ascii > 0.35) return false;
    /* ET DES VOYELLES, comme toute langue ecrite : entre un quart et deux tiers. */
    /* ET SURTOUT : DES MOTS EN MINUSCULES. C'est le signe le plus simple de la prose, et
     * celui qui manquait — « TxA … RwAAzQBw DAQ lDw » a douze lettres, 92 % d'ASCII, trois
     * « mots », aucune lettre dominante et un quart de voyelles : il passait tout. Mais il
     * n'a pas un seul mot ecrit comme on ecrit. */
    if ((txt.match(/[\p{L}][\p{Ll}]{2,}/gu) || []).length < 2) return false;
    const voy = (txt.toLowerCase().match(/[aeiou\u00e0\u00e8\u00e9\u00ec\u00f2\u00f9]/g) || []).length;
    return voy / lettres >= 0.25 && voy / lettres <= 0.65;
  }

  /* Decoder un bloc avec la table du jeu. `0xFD` introduit une variable (le nom du
   * joueur, un POKéMON) : elle est remplie a l'execution, donc dans la RAM on lit deja sa
   * valeur — mais dans la ROM on lit le code, d'ou le remplacement. */
  function decodeTexte(heap, off, len, cm, vars) {
    let out = '';
    for (let i = 0; i < len; i++) {
      const b = heap[off + i];
      if (b === 0xff) break;
      if (b === 0xfe) { out += '\n'; continue; }
      if (b === 0xfd) { out += (vars && vars[heap[off + ++i]]) || '{?}'; continue; }
      const c = cm[b];
      if (c === undefined) return out;
      out += c;
    }
    return out;
  }

  /* =======================================================================
   *  LES MOTS D'UNE PHRASE
   *
   * Taper un mot ouvre sa fiche. Deux choses qui ne se devinent pas : les variables du
   * jeu (`{JOUEUR}`, `[PK]`) ne sont PAS des mots — elles s'affichent en clair mais ne
   * s'apprennent pas —, et la ponctuation collee doit rester a l'ecran tout en etant
   * exclue du mot qu'on cherche (« POKéMON, » se tape comme « pokémon »).
   * ======================================================================= */
  function decoupe(texte) {
    const bouts = [];
    const re = /\{[^}]*\}|\[[A-Z_]+\]|[\p{L}\p{M}'’-]+|[^\p{L}\p{M}{}\[\]]+/gu;
    for (const m of String(texte || '').match(re) || []) {
      const variable = /^\{|^\[/.test(m);
      const mot = !variable && /\p{L}/u.test(m);
      bouts.push({ t: m, mot, cle: mot ? m.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '') : null });
    }
    return bouts;
  }

  racine.PastaEcran = {
    SEUIL, etatEcran, estPointeur, connue, dansPhrase, balaye, affine, avance, avances,
    balayeT, avancesT, tranchesDenses, horsDenses, TRANCHE,
    suivreInit, suivreMaj, dansCorpus, classement, meilleur, litMot, decoupe,
    echantillonne, tranchesVives, balayeVives, balayePointeurs,
    octetTexte, blocsTexte, decodeTexte, texteCredible, imprimeurs, pairesImprimeur,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = racine.PastaEcran;
}(typeof globalThis !== 'undefined' ? globalThis : this));
