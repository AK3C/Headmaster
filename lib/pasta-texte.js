/**
 * EST-CE DE LA LANGUE, OU DES OCTETS QUI SE DECODENT ?
 *
 * La memoire d'un jeu et sa cartouche sont pleines de donnees qui passent par la table de
 * caracteres sans etre du texte. Elles ont coute une journee entiere de faux diagnostics
 * (27 novembre 2026) : « Ì É Ò Ë Ì È Ì Ì Î É » affiche a la place d'un dialogue,
 * « iiiiiiiiiiiiZhi… » retenu par la veille, et une entree « TxA … Ô … l » ajoutee au
 * corpus par le complement puis reconnue comme une phrase.
 *
 * Quatre criteres, et il en a fallu quatre :
 *   — douze lettres au moins ;
 *   — quatre sur cinq en ASCII (l'italien du jeu n'accentue qu'en minuscules, le charabia
 *     rend des suites de capitales accentuees) ;
 *   — trois MOTS au moins (une suite de lettres sans espace n'est pas une phrase) ;
 *   — aucune lettre ne domine (« iiiiiiii… »), et des voyelles, comme toute langue ecrite.
 *
 * `public/jeu/pasta/ecran.js` en porte une copie — un fichier charge par `<script>` ne
 * peut pas faire `require`. `test/pasta.js` verifie que les deux rendent la meme chose sur
 * une liste de cas : c'est ce qui les empeche de diverger.
 */
'use strict';

function credible(t) {
  const txt = String(t || '');
  const lettres = (txt.match(/\p{L}/gu) || []).length;
  if (lettres < 12) return false;
  const ascii = (txt.match(/[A-Za-z]/g) || []).length;
  if (ascii / lettres < 0.8) return false;
  if ((txt.match(/[\p{L}']{2,}/gu) || []).length < 3) return false;
  const freq = Object.create(null);
  let max = 0;
  for (const c of txt.toLowerCase().replace(/[^a-z]/g, '')) {
    freq[c] = (freq[c] || 0) + 1;
    if (freq[c] > max) max = freq[c];
  }
  if (ascii && max / ascii > 0.35) return false;
  /* ET SURTOUT : DES MOTS EN MINUSCULES. C'est le signe le plus simple de la prose, et
   * celui qui manquait — « TxA … RwAAzQBw DAQ lDw » a douze lettres, 92 % d'ASCII, trois
   * « mots », aucune lettre dominante et un quart de voyelles : il passait tout. Mais il
   * n'a pas un seul mot ecrit comme on ecrit. L'italien du jeu met des capitales aux noms
   * propres, jamais a une phrase entiere. */
  if ((txt.match(/[\p{L}][\p{Ll}]{2,}/gu) || []).length < 2) return false;
  const voy = (txt.toLowerCase().match(/[aeiouàèéìòù]/g) || []).length;
  return voy / lettres >= 0.25 && voy / lettres <= 0.65;
}

/* Comparer deux textes du jeu sans se faire piéger par la mise en page : les sauts de
 * ligne d'une boite ne sont pas ceux du corpus, les variables sont remplies a l'execution
 * (« {JOUEUR} » devient « ANTOINE »), et la casse ne dit rien. */
function nu(t) {
  return String(t || '').toLowerCase().replace(/\{[^}]*\}/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/* INDEXABLE — plus large que `credible`, pour ce qu'on range dans l'INDEX DE
 * RECONNAISSANCE. La difference tient en une phrase : `credible` doit trancher seul, sur
 * des octets lus en memoire, donc il exige trois mots et deux mots en minuscules ;
 * `indexable` n'a pas a trancher seul — il decrit ce que le corpus accepte de
 * reconnaitre, et la comparaison fait le reste.
 *
 * MESURE DU 27 NOVEMBRE 2026 : avec `credible` des deux cotes, « Tutti a bordo! »,
 * « Calma e concentrazione. » ou « sale di molto! » n'etaient jamais reconnues — trop
 * courtes, ou deux mots au lieu de trois. Elles sont pourtant de vrais dialogues. On
 * garde donc ici les trois criteres qui separent la LANGUE du charabia (ASCII, pas de
 * lettre qui domine, des voyelles) et on laisse tomber ceux qui ne faisaient que
 * mesurer la longueur. */
function indexable(t) {
  const txt = String(t || '');
  const lettres = (txt.match(/\p{L}/gu) || []).length;
  if (lettres < 6) return false;
  const ascii = (txt.match(/[A-Za-z]/g) || []).length;
  if (ascii / lettres < 0.8) return false;
  const freq = Object.create(null);
  let max = 0;
  for (const c of txt.toLowerCase().replace(/[^a-z]/g, '')) {
    freq[c] = (freq[c] || 0) + 1;
    if (freq[c] > max) max = freq[c];
  }
  if (ascii && max / ascii > 0.35) return false;
  if ((txt.match(/[\p{L}][\p{Ll}]{2,}/gu) || []).length < 1) return false;
  const voy = (txt.toLowerCase().match(/[aeiouàèéìòù]/g) || []).length;
  return voy / lettres >= 0.25 && voy / lettres <= 0.65;
}

module.exports = { credible, indexable, nu };
