'use strict';
/* L'OUVRIER — l'IA dans un fil a part.
 *
 * POURQUOI UN WORKER, ET PAS UN APPEL DIRECT : une recherche d'une seconde dans le fil
 * de la page gele TOUT — le dessin, le doigt, la bascule du plateau. L'ecran parait
 * casse pendant que l'ordinateur reflechit, et sur un telephone le navigateur finit par
 * proposer de fermer l'onglet. Ici, la page continue de vivre ; elle recoit le coup
 * quand il est pret.
 *
 * POURQUOI PAS DE SERVEUR : 64 cases, quelques centaines de milliers de positions — le
 * telephone sait faire. Passer par le reseau ajouterait un aller-retour, une panne
 * possible et une dependance a `pd.service` pour un jeu qui doit marcher dans un cadre
 * ferme.
 *
 * `importScripts` lit les fichiers A COTE de celui-ci : les memes regles que la page,
 * pas une copie. Un moteur qui jouerait avec d'autres regles que l'arbitre est la panne
 * la plus longue a trouver qui soit.
 *
 * TROIS TRAVAUX, ET LE TROISIEME EST LE PLUS DEMANDE (3 decembre 2026) :
 *   `coup`     — joue : trouve le coup de l'IA ;
 *   `analyse`  — evalue une position (l'ancien debrief) ;
 *   `racine`   — NOTE : le score de CHAQUE coup de la position, d'ou se tirent la perte
 *                du coup joue, l'ecart avec le deuxieme, et les solutions de rechange.
 *                C'est lui qui tourne en fond pendant toute la partie, un coup apres
 *                l'autre, pour que les pastilles soient prêtes avant qu'on les regarde.
 *
 * `racine` RENVOIE AUSSI LE SACRIFICE, et ce n'est pas un detail d'implementation : il
 * demande de jouer le coup puis de chercher la meilleure riposte — une recherche de
 * plus. La faire ici evite de la refaire dans la page, ou elle gelerait l'ecran a
 * l'instant precis ou le joueur vient de poser sa piece.
 */
importScripts('regles.js', 'ia.js', 'notes.js');

onmessage = function (ev) {
  var d = ev.data || {};
  var e = ecLitFen(d.fen);
  var out = { id: d.id, quoi: d.quoi, i: d.i, fen: d.fen };

  if (d.quoi === 'racine') {
    var r = ecIaRacine(e, d.ms, d.prof);
    /* LES COUPS PARTENT EN TEXTE DE CASE A CASE, pas en objets. Un coup porte des champs
     * que `structuredClone` sait copier, mais la page a besoin de le RECONNAITRE parmi
     * les siens : une clef texte se compare, deux objets non. */
    out.coups = r.coups.map(function (c) {
      return { uci: ecNoteUci(c.coup), score: c.score, notation: ecNotation(e, c.coup) };
    });
    out.prof = r.prof;
    out.noeuds = r.noeuds;
    /* LE SACRIFICE DU COUP JOUE, quand la page en a nomme un (`d.uci`). On ne le calcule
     * QUE pour celui-la : le faire pour les trente coups legaux couterait trente
     * recherches pour une seule reponse utile. */
    if (d.uci) {
      var coups = ecCoups(e);
      for (var k = 0; k < coups.length; k++) {
        if (ecNoteUci(coups[k]) !== d.uci) continue;
        out.sacrifie = ecIaSacrifie(e, coups[k], 120).donne;
        break;
      }
    }
    postMessage(out);
    return;
  }

  /* L'INDICE : le MEILLEUR coup, a pleine force, quel que soit le niveau de
   * l'adversaire. Demander un indice a un adversaire regle sur 200 Elo rendrait le
   * coup qu'un debutant jouerait — ce n'est pas un indice, c'est une mauvaise idee
   * empruntee a quelqu'un d'autre. L'indice vient du moteur, pas de l'adversaire. */
  if (d.quoi === 'indice') {
    var ri = ecIaCoup(e, d.ms || 1200, false, d.prof || 5);
    out.uci = ri.coup ? ecNoteUci(ri.coup) : null;
    out.notation = ri.coup ? ecNotation(e, ri.coup) : null;
    out.score = ri.score;
    out.prof = ri.prof;
    postMessage(out);
    return;
  }

  /* LE COUP DE L'ADVERSAIRE SUIT SON NIVEAU quand la page en donne un : `ecIaCoupElo`
   * choisit la profondeur ET la probabilite de se tromper. Sans `elo`, on retombe sur
   * l'ancien appel — c'est ce qui sert au mode 1 v 1 et aux scripts. */
  var r2;
  if (d.quoi === 'analyse') r2 = ecIaAnalyse(e, d.ms);
  else if (typeof d.elo === 'number') r2 = ecIaCoupElo(e, d.elo);
  else r2 = ecIaCoup(e, d.ms, d.alea, d.prof);
  out.coup = r2.coup; out.score = r2.score; out.prof = r2.prof; out.noeuds = r2.noeuds;
  /* LE COUP VOYAGE AUSSI EN TEXTE, ET C'EST CELUI-LA QUE LA PAGE LIT. L'objet survit a
   * `postMessage` mais il n'est plus le MEME que celui de `ecCoups` cote page : on ne
   * peut pas le comparer par identite, et le rejouer tel quel serait croire l'ouvrier
   * sur parole. La page retrouve donc le coup dans ses propres coups legaux, par sa
   * clef texte. Sans `uci`, elle jetait silencieusement chaque reponse de l'IA — qui
   * reflechissait et ne jouait jamais. */
  out.uci = r2.coup ? ecNoteUci(r2.coup) : null;
  postMessage(out);
};
