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
 * `importScripts` lit les deux fichiers A COTE de celui-ci : les memes regles que la
 * page, pas une copie. Un moteur qui jouerait avec d'autres regles que l'arbitre est la
 * panne la plus longue a trouver qui soit.
 */
importScripts('regles.js', 'ia.js');

onmessage = function (ev) {
  var d = ev.data || {};
  var e = ecLitFen(d.fen);
  var r = d.quoi === 'analyse' ? ecIaAnalyse(e, d.ms) : ecIaCoup(e, d.ms, d.alea, d.prof);
  postMessage({
    id: d.id, quoi: d.quoi, i: d.i, fen: d.fen,
    coup: r.coup, score: r.score, prof: r.prof, noeuds: r.noeuds,
  });
};
