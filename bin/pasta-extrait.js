#!/usr/bin/env node
/* pasta-extrait.js — sortir le texte italien de la cartouche Emerald Pasta.
 *
 * Le texte d'un jeu Gen 3 n'est ni de l'ASCII ni de l'UTF-8 : c'est la table de
 * caracteres maison de Game Freak, une chaine finissant par 0xFF. Ce script balaie la
 * ROM, decode tout ce qui est decodable, et separe les PHRASES (ce qu'on va lire et
 * traduire) des CHAINES COURTES (noms d'objets, de lieux, entrees de menu — Antoine n'en
 * veut pas, mais on les garde a part : c'est a elles qu'on reconnaitra qu'une boite
 * affiche un nom d'objet et non une phrase, et il ne faut pas lancer la voix dessus).
 *
 * Il ecrit DANS LE DOSSIER DE LA CARTOUCHE, hors du depot (la ROM pese 16 Mo) :
 *   ~/.claude/phone_director/emerald-pasta/textes/
 *
 * Aucune traduction ici — c'est une autre passe. Voir docs/emerald-pasta.md.
 */
const fs = require('fs'), path = require('path'), os = require('os');

const DOS = process.env.PASTA_DIR
  || path.join(os.homedir(), '.claude', 'phone_director', 'emerald-pasta');
const ROM = process.argv[2] || path.join(DOS, 'rom', 'Pokemon - Versione Smeraldo (Italy).gba');
const SORTIE = path.join(DOS, 'textes');

/* --- la table de caracteres ------------------------------------------------
 * Table internationale de la Gen 3 : les majuscules sont un bloc continu a partir de
 * 0xBB, les minuscules a partir de 0xD5, les chiffres a partir de 0xA1. Les lettres
 * accentuees vivent dans les TRES BAS octets — c'est ce qui rend l'italien lisible
 * (0x1B = é, d'ou « POKéMON » ; 0x1A = è, d'ou « c'è »).
 * Les octets qui ne sont pas ici cassent la chaine : c'est le filtre qui separe du texte
 * de 16 Mo de code ARM. */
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

/* 0xFC = une commande de mise en forme (couleur, pause, taille...) suivie de N octets
 * d'arguments. Les sauter est obligatoire : sans ca une commande au milieu d'une phrase
 * la coupe en deux, et on perd la moitie du dialogue. */
const CTRL_ARGS = {
  0x01: 1, 0x02: 1, 0x03: 1, 0x04: 3, 0x05: 1, 0x06: 1, 0x07: 0, 0x08: 1, 0x09: 0,
  0x0A: 0, 0x0B: 2, 0x0C: 1, 0x0D: 1, 0x0E: 1, 0x0F: 0, 0x10: 2, 0x11: 1, 0x12: 1,
  0x13: 1, 0x14: 1, 0x15: 0, 0x16: 0, 0x17: 0, 0x18: 0,
};

const rom = fs.readFileSync(ROM);

/** Lire UNE chaine a partir de `i`. Rend `null` des qu'un octet n'est pas du texte —
 *  c'est le cas general sur 16 Mo de code. */
function lis(i) {
  let s = '', j = i, vars = 0, lignes = 1;
  const stop = Math.min(rom.length, i + 2048);   // un dialogue tient dans 2 ko ; au-dela
  while (j < stop) {                             // c'est du code ARM qu'on decode par hasard
    const b = rom[j];
    if (b === 0xFF) return { fin: j, s, vars, lignes };
    if (b === 0xFE) { s += '\n'; lignes++; j++; continue; }
    if (b === 0xFB) { s += '\n\n'; lignes++; j++; continue; }   // nouvelle boite
    if (b === 0xFA) { s += '\n'; lignes++; j++; continue; }     // la ligne remonte
    if (b === 0xFD) {                                            // un trou a remplir
      const v = rom[j + 1];
      if (!(v in VAR)) return null;
      s += VAR[v]; vars++; j += 2; continue;
    }
    if (b === 0xFC) {                                            // mise en forme
      const c = rom[j + 1];
      if (!(c in CTRL_ARGS)) return null;
      j += 2 + CTRL_ARGS[c]; continue;
    }
    if (b in CM) { s += CM[b]; j++; continue; }
    return null;
  }
  return null;
}

/* --- les pointeurs SONT l'index ----------------------------------------------
 * Premiere version : balayer les 16 Mo octet par octet. Elle marchait (le brouillon
 * Python en sortait 8 183 phrases) mais mettait plus de deux minutes — a chaque octet du
 * code ARM elle decode une chaine qui n'en est pas une, et le code ARM est plein d'octets
 * qui tombent dans la table.
 *
 * Le jeu, lui, ne connait ses phrases que par POINTEUR : un `0x08xxxxxx` pose dans une
 * table ou dans un script. On releve donc tous les pointeurs plausibles et on ne decode
 * QUE la ou ils pointent. Trois fois gagnant : c'est instantane, le cadrage est
 * exactement celui du jeu (pas une lettre de trop en tete), et c'est le MEME nombre que
 * la memoire nous rendra en jouant — le pointeur du text printer. L'appariement a
 * l'execution se fera donc sur un entier, pas sur du texte.
 *
 * Les pointeurs sont lus a TOUS les offsets, pas de quatre en quatre : les tables sont
 * alignees, mais les scripts d'evenement portent leurs pointeurs la ou ils tombent. Un
 * faux positif ne coute rien, le decodage le rejette. */
const ptrs = new Map();                      // offset -> combien de pointeurs le visent
for (let i = 0; i + 4 <= rom.length; i++) {
  if (rom[i + 3] !== 0x08) continue;         // l'octet haut d'abord : 255 fois sur 256 on
  const v = rom.readUInt32LE(i);             // s'arrete ici sans rien lire
  const o = v - 0x08000000;
  if (o >= 0 && o < rom.length) ptrs.set(o, (ptrs.get(o) || 0) + 1);
}

const vues = new Map();                      // texte -> entree (une phrase repetee garde
let brutes = 0;                              // toutes ses adresses)
for (const [o, n] of ptrs) {
  const r = lis(o);
  if (!r) continue;
  const net = r.s.replace(/\s+/g, ' ').trim();
  if (net.length < 2) continue;
  const lettres = (net.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  if (lettres / net.length < 0.55 || lettres < 2) continue;
  brutes++;
  const e = vues.get(r.s);
  if (e) { e.off.push(o); e.ptr += n; }
  else { vues.set(r.s, { off: [o], ptr: n, vars: r.vars, lignes: r.lignes }); }
}

/* --- ecarter les faux cadrages ---------------------------------------------
 * Un pointeur lu a un offset quelconque tombe parfois AU MILIEU d'une phrase : on en
 * sort « ivali… Ma nessuno mi da retta… » la ou le jeu affiche « …rivali… ». Deux marques
 * les trahissent, et aucune des deux ne se devine en lisant le texte :
 *   - l'octet qui PRECEDE le debut. Un vrai debut suit un 0xFF (fin de la chaine d'avant),
 *     un 0x00 de bourrage, ou un octet de code ; s'il suit une LETTRE ou un saut de ligne,
 *     le texte continuait avant et on l'a coupe ;
 *   - le texte est le SUFFIXE STRICT d'un autre : la phrase entiere est deja la, visee par
 *     le bon pointeur. On garde la plus longue.
 * Verifie sur cette ROM : 1 902 coupees en plein mot, 141 commencant sur de la bouillie
 * (« ÌÌÎÎÌÌ »), 2 419 suffixes d'une autre. Sans ce tri, un mot sur cinq de la
 * bibliotheque serait un bout de mot. */
const EST_LETTRE = (b) => (b >= 0xBB && b <= 0xEE) || (b >= 0x01 && b <= 0x29);
for (const [brut, e] of [...vues]) {
  const p = rom[e.off[0] - 1];
  if (EST_LETTRE(p) || p === 0xFE) vues.delete(brut);
}
const parFin = new Map();
for (const brut of vues.keys()) {
  const cle = brut.slice(-16);
  if (!parFin.has(cle)) parFin.set(cle, []);
  parFin.get(cle).push(brut);
}
for (const brut of [...vues.keys()]) {
  const cands = parFin.get(brut.slice(-16)) || [];
  if (cands.some((t) => t.length > brut.length && t.endsWith(brut))) vues.delete(brut);
}

/* --- la langue -------------------------------------------------------------
 * La ROM italienne traine des chaines ANGLAISES — des restes de la version americaine
 * dans des zones que le jeu n'affiche pas. Les lire a voix haute en italien serait
 * absurde : on les marque au lieu de les jeter (elles disent ou le traducteur s'est
 * arrete, et une cartouche ne se re-extrait pas tous les jours). */
const EN = /\b(the|you|your|and|that|have|what|this|with|they|from|about|would|there|just|like|don’t|it’s|i’m)\b/gi;
const IT = /\b(il|la|le|lo|gli|un|una|che|non|per|con|sono|questo|questa|ho|hai|mi|ti|si|di|da|del|della|ma|anche|molto|piu|puo)\b/gi;
const langue = (t) => ((t.match(EN) || []).length > (t.match(IT) || []).length ? 'en' : 'it');

/* --- tri : phrases / chaines courtes --------------------------------------- */
const phrases = [], courtes = [];
let id = 0;
for (const [brut, e] of vues) {
  const net = brut.replace(/\s+/g, ' ').trim();
  const ligne = {
    id: ++id,
    off: e.off[0],
    adr: '0x' + (0x08000000 + e.off[0]).toString(16),
    ptr: e.ptr,                // combien de pointeurs visent cette chaine
    rep: e.off.length,         // combien d'adresses distinctes portent ce texte
    vars: e.vars,
    lang: langue(net),
    it: brut,
  };
  /* Une PHRASE a un verbe conjugue, donc des espaces et de la longueur. Le seuil est a
   * 20 caracteres ET deux mots : « CENTRO POKéMON » fait 14 caracteres et n'est pas une
   * phrase, « Ho vinto! » en fait 10 et en est une — d'ou le second critere, la
   * ponctuation finale. */
  const mots = net.split(' ').filter(Boolean).length;
  const estPhrase = (net.length >= 20 && mots >= 3) || (mots >= 2 && /[.!?…]$/.test(net));
  (estPhrase ? phrases : courtes).push(ligne);
}
phrases.sort((a, b) => a.off - b.off);
courtes.sort((a, b) => a.off - b.off);

/* --- les mots -------------------------------------------------------------- */
/* Sans traduction : juste l'inventaire de ce qu'il y a a apprendre, du plus frequent au
 * plus rare, avec une phrase ou le voir. L'apostrophe COUPE (« c'è » = « c » + « è »,
 * « dell'acqua » = « dell » + « acqua ») : ce sont deux mots en italien, et c'est comme
 * ca qu'Antoine les tapera a l'ecran. */
const mots = new Map();
for (const p of phrases) {
  if (p.lang !== 'it') continue;
  /* Les trous du jeu ne sont pas des mots a apprendre : sans ce retrait, « var » arrivait
   * 2 463e mot de la langue italienne. Et l'APOSTROPHE RESTE COLLEE a ce qui la precede
   * (« c’è » donne « c’ » et « è », « dell’acqua » donne « dell’ » et « acqua ») : une
   * elision est un mot, et c'est ainsi qu'Antoine la tapera a l'ecran. */
  const propre = p.it.replace(/\{[A-Z0-9_]+\}/g, ' ').toLowerCase();
  for (const m of propre.match(/[a-zà-ÿ]+['’]?/g) || []) {
    const e = mots.get(m);
    if (e) { e.n++; } else { mots.set(m, { mot: m, n: 1, ex: p.id }); }
  }
}
const liste = [...mots.values()].sort((a, b) => b.n - a.n || a.mot.localeCompare(b.mot));

/* --- ecriture -------------------------------------------------------------- */
fs.mkdirSync(SORTIE, { recursive: true });
const jsonl = (f, t) => fs.writeFileSync(path.join(SORTIE, f), t.map((o) => JSON.stringify(o)).join('\n') + '\n');
jsonl('dialogues.jsonl', phrases);
jsonl('courtes.jsonl', courtes);
jsonl('mots.jsonl', liste);

const car = phrases.reduce((s, p) => s + p.it.length, 0);
const resume = {
  rom: path.basename(ROM), taille: rom.length,
  chaines_brutes: brutes, chaines_distinctes: vues.size,
  phrases: phrases.length, caracteres_phrases: car,
  phrases_italiennes: phrases.filter((p) => p.lang === 'it').length,
  phrases_anglaises_residuelles: phrases.filter((p) => p.lang === 'en').length,
  courtes: courtes.length, mots_distincts: liste.length,
  phrases_visees_par_un_pointeur: phrases.filter((p) => p.ptr).length,
  phrases_avec_variable: phrases.filter((p) => p.vars).length,
  le: new Date().toISOString().slice(0, 10),
};
fs.writeFileSync(path.join(SORTIE, 'resume.json'), JSON.stringify(resume, null, 2) + '\n');
console.log(resume);
