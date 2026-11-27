/**
 * LA SORTIE D'UN JEU — la touche `@`, depuis n'importe quelle cartouche.
 *
 * POURQUOI CE FICHIER EXISTE : quand un jeu tourne, c'est SON CADRE qui a le clavier.
 * L'app mere ne voit plus rien passer — ni `tab`, ni `echap` — et il n'y a donc aucun
 * moyen de revenir au lanceur sans lacher la manette et viser un bouton. La sortie doit
 * partir de la page du jeu, et remonter par `postMessage` : l'arcade referme ce qui est
 * ouvert et fait suivre, l'app range la console et reprend le clavier, ou `tab` rouvre la
 * roulette des apps.
 *
 * Il est charge par chaque page de jeu (`<script src="/jeu/sortie.js"></script>`) plutot
 * que recopie dans chacune : la touche a deja change une fois.
 *
 * `TAB`, ET PAS `@` (27 novembre 2026). `@` ne marchait nulle part : sur un clavier
 * francais il s'obtient par une combinaison, et les jeux lisent le code BRUT de la touche
 * — ce qui arrivait n'etait donc pas `@`. `tab` n'a pas ce defaut, et le geste se lit :
 * dans un jeu elle en sort, dans le lanceur elle ouvre la roulette des apps. On garde `@`
 * en second, il ne gene personne.
 *
 * `capture: true` compte : les jeux posent leurs propres ecouteurs de clavier et certains
 * arretent la propagation. On passe avant eux.
 */
(function () {
  'use strict';

  function sors() {
    try { if (typeof window.avantDeQuitter === 'function') window.avantDeQuitter(); } catch (err) {}
    try { window.parent.postMessage({ pd: 'quitterJeu' }, '*'); } catch (err) {}
  }

  /* ET A LA MANETTE : SELECT + START ENSEMBLE (les boutons « moins » et « plus »).
   *
   * Le lanceur Gaming lit deja cette combinaison — mais SEULEMENT pour les jeux qu'il a
   * ouverts lui-meme, et pendant une partie il laisse tout le reste au jeu (B lui
   * appartient). Une cartouche ouverte par l'arcade lui est donc inconnue : la manette
   * ne la fermait pas, et il n'y avait aucune sortie sans clavier (Antoine, 27 novembre
   * 2026 — « la, c'est bloque »).
   *
   * On lit donc la manette ICI, dans la page du jeu : deux boutons ensemble, personne ne
   * les presse par hasard, et aucun jeu ne s'en sert pour jouer. On ne fait que LIRE —
   * le jeu continue de recevoir tout ce qu'il attend. */
  var ARME = false;
  setInterval(function () {
    var pads;
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (err) { return; }
    var ensemble = false;
    for (var i = 0; i < pads.length; i++) {
      var p = pads[i];
      if (!p || !p.buttons) continue;
      var b = p.buttons;
      if (b[8] && b[9] && b[8].pressed && b[9].pressed) ensemble = true;
    }
    /* On attend le relachement avant de pouvoir ressortir : sinon une pression un peu
     * longue enchaine deux sorties, et on quitte l'univers derriere le jeu. */
    if (ensemble && !ARME) { ARME = true; sors(); }
    if (!ensemble) ARME = false;
  }, 180);

  addEventListener('keydown', function (e) {
    if ((e.key !== 'Tab' && e.key !== '@') || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    /* UNE CARTOUCHE PEUT AVOIR QUELQUE CHOSE A DEPOSER avant de partir (Emerald Pasta
     * pousse sa sauvegarde) : elle l'annonce en posant `window.avantDeQuitter`. */
    sors();
  }, { capture: true });
}());
