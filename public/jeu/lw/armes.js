'use strict';
/* ================================================ LIGHT WARS — LES TROIS ARMES ===
 *
 * Ce fichier ne contient QUE ce qui se voit et s'entend. Les chiffres qui comptent —
 * degats, chargeur, cadence, recharge — vivent dans le salon (`bin/lightwars.js`) : un
 * telephone qui annoncerait « sniper, dix coups par seconde » ne serait pas cru. Ici on
 * dessine et on fait du bruit.
 *
 * LE DESSIN EST DE PROFIL, pointe vers le haut-gauche, ancre en bas a droite — la vue
 * des jeux de tir a la premiere personne. Deux versions precedentes ont echoue : de
 * profil POSEE a plat (on dirait un objet sur une etagere) et vue de derriere en
 * perspective centrale (lisible, mais on ne reconnait aucune arme). Une silhouette
 * d'arme se reconnait a sa LIGNE — glissiere, garde-main, chargeur courbe, lunette —, et
 * c'est de profil qu'on la voit.
 */

/* LES MEMES CHIFFRES QUE LE SALON, et le banc le verifie (`armes du salon et de la
 * page`). Ils sont ici parce que le mode SOLO n'a pas de salon pour arbitrer — mais
 * c'est le salon qui fait foi des qu'on joue a plusieurs, et deux tables qui divergent
 * donneraient un jeu ou la meme arme ne fait pas la meme chose selon le mode. */
const ARMES_VUE = {
  pistolet: {
    stats: { chargeur: 12, cadence: 1000, recharge: 1600, degats: 10 },
    nom: 'PISTOLET',
    court: 'un coup par seconde',
    detail: '10 dégâts · 12 balles',
    large: 'min(52vw,230px)',
    svg: `<svg viewBox="0 0 300 210" aria-hidden="true">
      <defs>
        <linearGradient id="mA" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#6b7684"/><stop offset=".45" stop-color="#39424e"/>
          <stop offset="1" stop-color="#1a2029"/></linearGradient>
        <linearGradient id="mB" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#2d343d"/><stop offset="1" stop-color="#141920"/></linearGradient>
      </defs>
      <g id="armeCorps">
        <rect x="26" y="58" width="186" height="40" rx="7" fill="url(#mA)"/>
        <rect x="34" y="66" width="150" height="5" rx="2" fill="#0d1117" opacity=".7"/>
        <rect x="12" y="70" width="20" height="16" rx="3" fill="#0b0f14"/>
        <rect x="44" y="50" width="9" height="9" rx="2" fill="#2a323b"/>
        <rect x="186" y="48" width="12" height="11" rx="2" fill="#2a323b"/>
        <path d="M128 96 L212 96 L214 124 L150 124 Z" fill="url(#mB)"/>
        <path d="M150 118 L214 118 L204 200 L156 200 Z" fill="url(#mA)"/>
        <path d="M158 126 L204 126 L196 192 L164 192 Z" fill="#11161d" opacity=".55"/>
        <path d="M136 122 Q134 150 160 152 L164 140 Q146 139 148 122 Z" fill="#232a33"/>
        <circle id="armeTemoin" cx="196" cy="110" r="7" fill="#36c08a"/>
      </g>
      <g id="armeFeu" opacity="0">
        <ellipse cx="14" cy="78" rx="30" ry="18" fill="#ffd27a" opacity=".92"/>
        <path d="M14 78 L-44 56 L-28 78 L-44 100 Z" fill="#ff9a4a"/>
      </g></svg>`,
    son: () => {
      souffle(0.055, 3200, 0.17);
      glisse(820, 150, 0.1, 'square', 0.14);
      setTimeout(() => souffle(0.09, 900, 0.05), 28);
    },
  },

  mitraillette: {
    stats: { chargeur: 30, cadence: 500, recharge: 2600, degats: 4 },
    nom: 'MITRAILLETTE',
    court: 'deux coups par seconde',
    detail: '4 dégâts · 30 balles',
    large: 'min(72vw,330px)',
    svg: `<svg viewBox="0 0 420 220" aria-hidden="true">
      <defs>
        <linearGradient id="mC" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#5f6a78"/><stop offset=".45" stop-color="#333b46"/>
          <stop offset="1" stop-color="#171c24"/></linearGradient>
        <linearGradient id="mBois" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#7a5230"/><stop offset="1" stop-color="#3d2817"/></linearGradient>
      </defs>
      <g id="armeCorps">
        <rect x="14" y="74" width="150" height="14" rx="5" fill="#1d232c"/>
        <rect x="8" y="68" width="22" height="26" rx="5" fill="#0d1117"/>
        <rect x="118" y="62" width="96" height="34" rx="9" fill="url(#mBois)"/>
        <rect x="150" y="48" width="10" height="16" rx="3" fill="#2a323b"/>
        <rect x="196" y="58" width="128" height="42" rx="7" fill="url(#mC)"/>
        <rect x="206" y="46" width="12" height="13" rx="3" fill="#2a323b"/>
        <path d="M232 100 Q226 150 252 182 L286 170 Q262 142 268 100 Z" fill="url(#mC)"/>
        <path d="M296 100 L330 100 L318 166 L286 166 Z" fill="#20262f"/>
        <path d="M318 66 L412 78 L408 112 L316 104 Z" fill="url(#mBois)"/>
        <circle id="armeTemoin" cx="282" cy="78" r="8" fill="#36c08a"/>
      </g>
      <g id="armeFeu" opacity="0">
        <ellipse cx="12" cy="81" rx="34" ry="20" fill="#ffd27a" opacity=".92"/>
        <path d="M12 81 L-52 56 L-34 81 L-52 106 Z" fill="#ff9a4a"/>
      </g></svg>`,
    son: () => {
      souffle(0.045, 2200, 0.16);
      glisse(460, 80, 0.085, 'sawtooth', 0.15);
    },
  },

  sniper: {
    stats: { chargeur: 5, cadence: 6000, recharge: 3200, degats: 30 },
    nom: 'SNIPER',
    court: 'un coup toutes les six secondes',
    detail: '30 dégâts · tue net',
    large: 'min(80vw,370px)',
    svg: `<svg viewBox="0 0 460 230" aria-hidden="true">
      <defs>
        <linearGradient id="mD" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#5a6472"/><stop offset=".45" stop-color="#2f3741"/>
          <stop offset="1" stop-color="#141a21"/></linearGradient>
      </defs>
      <g id="armeCorps">
        <rect x="6" y="96" width="196" height="13" rx="5" fill="#1b212a"/>
        <rect x="2" y="90" width="18" height="25" rx="5" fill="#0c1016"/>
        <rect x="178" y="82" width="150" height="40" rx="8" fill="url(#mD)"/>
        <rect x="196" y="40" width="130" height="26" rx="13" fill="#1d232c"/>
        <rect x="190" y="44" width="12" height="18" rx="4" fill="#0e131a"/>
        <rect x="320" y="44" width="12" height="18" rx="4" fill="#0e131a"/>
        <rect x="212" y="64" width="12" height="20" fill="#262d36"/>
        <rect x="298" y="64" width="12" height="20" fill="#262d36"/>
        <path d="M236 122 L268 122 L264 158 L240 158 Z" fill="#20262f"/>
        <path d="M292 122 L326 122 L312 192 L282 192 Z" fill="url(#mD)"/>
        <path d="M326 86 L452 96 L450 140 L322 126 Z" fill="url(#mD)"/>
        <path d="M352 126 L420 132 L414 168 L356 160 Z" fill="#11161d" opacity=".6"/>
        <circle id="armeTemoin" cx="276" cy="100" r="8" fill="#36c08a"/>
      </g>
      <g id="armeFeu" opacity="0">
        <ellipse cx="8" cy="103" rx="42" ry="24" fill="#fff0c4" opacity=".95"/>
        <path d="M8 103 L-66 70 L-44 103 L-66 136 Z" fill="#ffb15a"/>
      </g></svg>`,
    son: () => {
      souffle(0.3, 1400, 0.22);
      glisse(300, 45, 0.3, 'sawtooth', 0.2);
      setTimeout(() => souffle(0.45, 420, 0.07), 90);     /* la queue, dans la piece */
      setTimeout(() => souffle(0.3, 260, 0.04), 230);
    },
  },
};

const ARME_DEFAUT = 'pistolet';
const statsArme = (nom) => (ARMES_VUE[nom] || ARMES_VUE[ARME_DEFAUT]).stats;
const vueArme = (nom) => ARMES_VUE[nom] || ARMES_VUE[ARME_DEFAUT];

/* On ne repose le dessin QUE si l'arme change : remplacer le SVG a chaque image
   rallumerait l'animation de recul a chaque fois. */
let ARME_POSEE = '';
function poseArme(nom) {
  if (nom === ARME_POSEE) return;
  ARME_POSEE = nom;
  const v = vueArme(nom);
  const hote = $('#arme');
  hote.innerHTML = v.svg;
  hote.style.width = v.large;
  const t = $('#armeNom');
  if (t) t.textContent = v.nom;
}

function sonArme(nom) { vueArme(nom).son(); }

/* Les trois cartes du choix d'arme, posees sur l'ecran de mort. */
function dessineChoixArmes(courante, ou) {
  const hote = $(ou || '#choixArmes');
  if (!hote) return;
  hote.innerHTML = Object.keys(ARMES_VUE).map((k) => {
    const v = ARMES_VUE[k];
    return `<button class="carteArme${k === courante ? ' sel' : ''}" data-arme="${k}">
      <b>${v.nom}</b><i>${v.court}</i><u>${v.detail}</u></button>`;
  }).join('');
}
