/**
 * LIRE UNE PARTIE — l'equipe et le temps de jeu, dans un etat sauvegarde.
 *
 * POURQUOI PAS DANS LE `.sav` : celui d'Antoine est **entierement vierge** (que des
 * `0xFF`), parce qu'il n'a jamais sauvegarde DANS le jeu — c'est aussi pourquoi son menu
 * n'offre pas « CONTINUA ». Les trois emplacements de la cartouche sont des etats du
 * coeur, pas des sauvegardes du jeu : tout ce qu'on veut afficher est donc dans la
 * memoire emulee que l'etat contient, et il faut aller l'y chercher.
 *
 * CE QUI REND LA CHOSE SURE : un Pokemon de la Gen 3 porte sa propre SOMME DE CONTROLE.
 * On balaie l'etat, on dechiffre chaque candidat, et on ne retient que ceux dont la somme
 * tombe juste — un faux positif est alors de l'ordre du un sur soixante-cinq mille, et le
 * niveau et l'espece achevent de trancher. Pas de signature inventee, pas d'offset devine.
 */
'use strict';
const fs = require('fs');
const { CM } = require('./pasta-charmap.js');

/* L'ordre des quatre sous-structures depend de la personnalite du Pokemon : c'est le
 * chiffrement le plus simple qui soit, et il suffit a rendre un balayage naif aveugle. */
const ORDRES = ['GAEM', 'GAME', 'GEAM', 'GEMA', 'GMAE', 'GMEA', 'AGEM', 'AGME',
  'AEGM', 'AEMG', 'AMGE', 'AMEG', 'EGAM', 'EGMA', 'EAGM', 'EAMG', 'EMGA', 'EMAG',
  'MGAE', 'MGEA', 'MAGE', 'MAEG', 'MEGA', 'MEAG'];

/* La table des noms d'especes, trouvee dans la ROM par son contenu (« BULBASAUR », puis
 * « IVYSAUR » onze octets plus loin) et non par un offset recopie d'une documentation
 * americaine : la cartouche italienne ne les met pas au meme endroit. */
function tableNoms(rom) {
  const code = {};
  for (const k in CM) if (CM[k].length === 1 && code[CM[k]] === undefined) code[CM[k]] = +k;
  const cible = [...'BULBASAUR'].map((c) => code[c]);
  for (let i = 0; i + 40 < rom.length; i++) {
    let k = 0;
    while (k < cible.length && rom[i + k] === cible[k]) k++;
    if (k < cible.length) continue;
    const base = i - 11;                       // l'espece 1 est a base + 11
    if (base < 0) continue;
    const deux = nomA(rom, base + 22);
    if (deux === 'VENUSAUR') return base;
  }
  return -1;
}

function nomA(rom, off) {
  let t = '';
  for (let j = 0; j < 11; j++) {
    const b = rom[off + j];
    if (b === 0xff || b === undefined) break;
    t += CM[b] === undefined ? '?' : CM[b];
  }
  return t;
}

/* UN POKEMON, S'IL Y EN A UN A CET ENDROIT. Rend `null` des que quelque chose ne colle
 * pas — c'est la fonction qui fait tout le travail de certitude. */
function litPokemon(buf, o, noms) {
  if (o + 100 > buf.length) return null;
  const pers = buf.readUInt32LE(o);
  const otId = buf.readUInt32LE(o + 4);
  if (!pers || !otId) return null;
  const somme = buf.readUInt16LE(o + 0x1c);
  if (!somme) return null;
  const niveau = buf[o + 0x54];
  if (niveau < 1 || niveau > 100) return null;

  const cle = (otId ^ pers) >>> 0;
  const clair = Buffer.alloc(48);
  for (let i = 0; i < 48; i += 4) {
    clair.writeUInt32LE((buf.readUInt32LE(o + 0x20 + i) ^ cle) >>> 0, i);
  }
  let s = 0;
  for (let i = 0; i < 48; i += 2) s = (s + clair.readUInt16LE(i)) & 0xffff;
  if (s !== somme) return null;                 // la somme tranche : ce n'en est pas un

  const ordre = ORDRES[pers % 24];
  const g = ordre.indexOf('G') * 12;            // la sous-structure « croissance »
  const espece = clair.readUInt16LE(g);
  if (espece < 1 || espece > 411) return null;

  let surnom = '';
  for (let j = 0; j < 10; j++) {
    const b = buf[o + 8 + j];
    if (b === 0xff) break;
    surnom += CM[b] === undefined ? '' : CM[b];
  }
  return { espece, niveau, surnom, otId, nom: noms ? noms(espece) : String(espece) };
}

/* L'EQUIPE : six Pokemon de cent octets, a la suite. On ne cherche donc pas six Pokemon
 * isoles mais une SUITE — c'est ce qui distingue l'equipe des Pokemon ranges dans les
 * boites, et ce qui evite de rendre un inventaire entier. */
function equipe(buf, rom) {
  const base = rom ? tableNoms(rom) : -1;
  const noms = base >= 0 ? (s) => nomA(rom, base + s * 11) : null;
  let meilleure = [];
  for (let o = 0; o + 100 <= buf.length; o += 4) {
    const p = litPokemon(buf, o, noms);
    if (!p) continue;
    const suite = [p];
    for (let k = 1; k < 6; k++) {
      const q = litPokemon(buf, o + k * 100, noms);
      if (!q) break;
      suite.push(q);
    }
    if (suite.length > meilleure.length) meilleure = suite;
    o += (suite.length * 100) - 4;              // on ne rebalaie pas ce qu'on vient de lire
    if (meilleure.length === 6) break;
  }
  return meilleure;
}

/* LE TEMPS DE JEU. Il vit dans le second bloc de sauvegarde, qu'on trouve par son ancre la
 * plus sure : le NUMERO DE DRESSEUR, qui est aussi celui des Pokemon de l'equipe. Le bloc
 * commence huit octets de nom plus deux avant lui ; les heures, minutes et secondes
 * suivent, et leurs bornes confirment qu'on est au bon endroit. */
function tempsDeJeu(buf, otId) {
  if (!otId) return null;
  for (let o = 0x0a; o + 0x14 < buf.length; o += 4) {
    if (buf.readUInt32LE(o) !== otId) continue;
    const base = o - 0x0a;
    const h = buf.readUInt16LE(base + 0x0e);
    const m = buf[base + 0x10];
    const s = buf[base + 0x11];
    if (h > 999 || m > 59 || s > 59) continue;
    if (!h && !m && !s) continue;
    let nom = '';
    for (let j = 0; j < 7; j++) {
      const b = buf[base + j];
      if (b === 0xff) break;
      nom += CM[b] === undefined ? '' : CM[b];
    }
    return { h, m, s, dresseur: nom };
  }
  return null;
}

/* Ce qu'on affiche d'un emplacement : l'equipe, le temps de jeu, le dresseur. */
function resume(fichier, romFichier) {
  let buf = null;
  let rom = null;
  try { buf = fs.readFileSync(fichier); } catch { return null; }
  try { rom = romFichier ? fs.readFileSync(romFichier) : null; } catch {}
  const eq = equipe(buf, rom);
  const t = eq.length ? tempsDeJeu(buf, eq[0].otId) : null;
  return {
    equipe: eq.map((p) => ({ nom: p.nom, niveau: p.niveau, surnom: p.surnom })),
    temps: t ? { h: t.h, m: t.m } : null,
    dresseur: t ? t.dresseur : null,
  };
}

module.exports = { equipe, tempsDeJeu, litPokemon, tableNoms, resume };
