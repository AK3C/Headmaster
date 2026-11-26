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

  racine.PastaEcran = { SEUIL, etatEcran };
  if (typeof module !== 'undefined' && module.exports) module.exports = racine.PastaEcran;
}(typeof globalThis !== 'undefined' ? globalThis : this));
