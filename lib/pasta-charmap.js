/**
 * LA TABLE DE CARACTERES DE LA GEN 3 — partagee par l'extraction et par le serveur.
 *
 * Elle vivait dans `bin/pasta-extrait.js`, qui l'utilise pour sortir le corpus de la ROM.
 * La cartouche en a besoin elle aussi : depuis le 27 novembre 2026, elle ne cherche plus
 * un POINTEUR vers la phrase affichee mais **le texte lui-meme dans la memoire vive** —
 * et pour le lire, il faut decoder les octets du jeu. Deux copies auraient diverge le
 * jour ou l'on corrigerait un caractere.
 */
'use strict';

const CM = {};
for (let i = 0; i < 26; i++) { CM[0xBB + i] = String.fromCharCode(65 + i); CM[0xD5 + i] = String.fromCharCode(97 + i); }
for (let i = 0; i < 10; i++) CM[0xA1 + i] = String(i);
Object.assign(CM, {
  0x00: ' ',
  0x01: 'À', 0x02: 'Á', 0x03: 'Â', 0x04: 'Ç', 0x05: 'È', 0x06: 'É', 0x07: 'Ê', 0x08: 'Ë',
  0x09: 'Ì', 0x0B: 'Î', 0x0C: 'Ï', 0x0D: 'Ò', 0x0E: 'Ó', 0x0F: 'Ô', 0x10: 'Œ',
  0x11: 'Ù', 0x12: 'Ú', 0x13: 'Û', 0x14: 'Ñ', 0x15: 'ß', 0x16: 'à', 0x17: 'á',
  0x19: 'ç', 0x1A: 'è', 0x1B: 'é', 0x1C: 'ê', 0x1D: 'ë', 0x1E: 'ì',
  0x20: 'î', 0x21: 'ï', 0x22: 'ò', 0x23: 'ó', 0x24: 'ô', 0x25: 'œ', 0x26: 'ù', 0x27: 'ú',
  0x28: 'û', 0x29: 'ñ', 0x2A: 'º', 0x2B: 'ª', 0x2D: '&', 0x2E: '+',
  0x34: 'Lv', 0x35: '=', 0x36: ';',
  0x51: '¿', 0x52: '¡', 0x53: 'PK', 0x54: 'MN', 0x55: 'PO', 0x56: 'Ké', 0x57: 'BL',
  0x58: 'OC', 0x59: 'K', 0x5A: 'Í', 0x5B: '%', 0x5C: '(', 0x5D: ')',
  0x68: 'â', 0x6F: 'í', 0x79: '↑', 0x7A: '↓', 0x7B: '←', 0x7C: '→',
  0x85: '<', 0x86: '>',
  0xAB: '!', 0xAC: '?', 0xAD: '.', 0xAE: '-', 0xAF: '·', 0xB0: '…',
  0xB1: '“', 0xB2: '”', 0xB3: '‘', 0xB4: '’', 0xB5: '♂', 0xB6: '♀', 0xB7: '¥',
  0xB8: ',', 0xB9: '×', 0xBA: '/',
  0xEF: '▶', 0xF0: ':', 0xF1: 'Ä', 0xF2: 'Ö', 0xF3: 'Ü', 0xF4: 'ä', 0xF5: 'ö', 0xF6: 'ü',
  0xF7: '⬆', 0xF8: '⬇', 0xF9: '⬅',
});

/* Les trous que le jeu remplit a l'execution. Antoine les veut EN CLAIR : on ne va pas
 * lire sur l'image ce que le jeu a mis dedans, c'est son propre nom. */
const VAR = {
  0x01: '{JOUEUR}', 0x02: '{VAR1}', 0x03: '{VAR2}', 0x04: '{VAR3}', 0x05: '{KUN}',
  0x06: '{RIVAL}', 0x07: '{VERSION}', 0x08: '{AQUA}', 0x09: '{MAGMA}', 0x0A: '{ARCHIE}',
  0x0B: '{MAXIE}', 0x0C: '{KYOGRE}', 0x0D: '{GROUDON}', 0x0E: '{VAR_E}', 0x0F: '{VAR_F}',
};

module.exports = { CM, VAR };
