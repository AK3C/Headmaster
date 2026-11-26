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

  /* Dichotomie sur la liste triee : le balayage interroge cette fonction une fois par
   * mot de 32 bits du heap — des centaines de milliers de fois. */
  function connue(adrs, v) {
    let a = 0, b = adrs.length - 1;
    while (a <= b) {
      const m = (a + b) >> 1;
      if (adrs[m] === v) return true;
      if (adrs[m] < v) a = m + 1; else b = m - 1;
    }
    return false;
  }

  /* Les offsets (en octets, alignes sur 4) ou le heap porte l'adresse d'une phrase
   * connue. `max` borne la recolte : au premier balayage il y en a des milliers, et les
   * garder tous ne sert a rien — ils seront elimines par le mouvement. */
  function balaye(heap, adrs, max) {
    const trouves = [];
    const fin = heap.length - 4;
    for (let i = 0; i <= fin; i += 4) {
      const v = (heap[i] | (heap[i + 1] << 8) | (heap[i + 2] << 16) | (heap[i + 3] << 24)) >>> 0;
      if (!estPointeur(v) || !connue(adrs, v)) continue;
      trouves.push({ off: i, val: v, bouge: 0 });
      if (max && trouves.length >= max) break;
    }
    return trouves;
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
      if (!estPointeur(v) || !connue(adrs, v)) continue;
      gardes.push({ off: c.off, val: v, bouge: c.bouge + (v !== c.val ? 1 : 0) });
    }
    return gardes;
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
    SEUIL, etatEcran, estPointeur, connue, balaye, affine, meilleur, litMot, decoupe,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = racine.PastaEcran;
}(typeof globalThis !== 'undefined' ? globalThis : this));
