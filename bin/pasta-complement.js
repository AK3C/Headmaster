#!/usr/bin/env node
/**
 * LE COMPLEMENT DU CORPUS — ce que les POINTEURS ne donnent pas.
 *
 * `pasta-extrait.js` indexe la ROM **par ses pointeurs** : c'est ce qui rend l'extraction
 * instantanee et qui cadre les phrases exactement comme le jeu. Mais une phrase que
 * personne ne vise par un pointeur litteral n'en sort jamais — et il y en a **5 338**,
 * soit plus de la moitie d'un corpus en plus.
 *
 * C'est Antoine qui l'a trouve, en jouant : « Il viaggio sul camion dei traslochi
 * dev'essere stato faticoso! » (la maman, tout debut du jeu) est dans la ROM a
 * `0x81e8166`, et AUCUN pointeur de la ROM ne la vise. La cartouche ne pouvait donc pas
 * la reconnaitre : ce n'etait pas elle qui echouait, c'etait le corpus qui etait troue.
 *
 *   node bin/pasta-complement.js          ajoute ce qui manque a dialogues.jsonl
 *   node bin/pasta-complement.js --essai  dit ce qu'il ajouterait, sans rien ecrire
 *
 * Les phrases ajoutees portent `src:"scan"` : on sait d'ou elles viennent, et une
 * extraction refaite par pointeurs ne les ecrase pas sans qu'on s'en apercoive.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { CM, VAR } = require('../lib/pasta-charmap.js');

const DOS = process.env.PASTA_DIR
  || path.join(os.homedir(), '.claude', 'phone_director', 'emerald-pasta');
const T = path.join(DOS, 'textes');
const ESSAI = process.argv.includes('--essai');

const rom = fs.readFileSync(
  process.env.PASTA_ROM
  || path.join(DOS, 'rom', fs.readdirSync(path.join(DOS, 'rom')).find((f) => /\.gba$/i.test(f))));

const lis = (f) => {
  try {
    return fs.readFileSync(path.join(T, f), 'utf8').split('\n').filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
};

const dialogues = lis('dialogues.jsonl');
const courtes = lis('courtes.jsonl');
const connues = new Set([...dialogues, ...courtes].map((x) => x.adr));
/* Les textes deja connus, pour ne pas ajouter un SUFFIXE d'une phrase qu'on a deja : le
 * jeu entre parfois dans une chaine en cours de route, et la fin d'une phrase connue
 * n'est pas une phrase neuve. */
const textes = new Set([...dialogues, ...courtes].map((x) => x.it));
const maxId = Math.max(0, ...[...dialogues, ...courtes].map((x) => +x.id || 0));

/* LES SAUTS DE BOITE FONT PARTIE DE LA CHAINE, et c'est le detail qui decide de tout :
 * « Il viaggio sul camion dei traslochi… » ne finit PAS par `0xFF` mais par `0xFB` —
 * nouvelle boite. Sans compter `0xFA` et `0xFB` comme du texte, la chaine s'arretait la,
 * ne finissait pas par un terminateur, et etait jetee. C'est la phrase qu'Antoine ne
 * pouvait pas traduire. */
const estTexte = (b) => CM[b] !== undefined || b === 0xfe || b === 0xfd
  || b === 0xfa || b === 0xfb;

/* LE MEME CRIBLE QUE LE SERVEUR (`pastaAffichable`) : douze lettres, et quatre sur cinq en
 * ASCII. L'italien du jeu n'accentue qu'en minuscules ; le decodage de donnees qui ne sont
 * pas du texte rend des suites de capitales accentuees. */
function lisible(t) {
  const lettres = (t.match(/\p{L}/gu) || []).length;
  if (lettres < 12) return false;
  const ascii = (t.match(/[A-Za-z]/g) || []).length;
  return ascii / lettres >= 0.8;
}

/* COUPER LA QUEUE DU SCRIPT QUI PRECEDE. Un balayage direct ne sait pas ou commence la
 * phrase : les derniers octets du bytecode qui la precede sont parfois decodables, et la
 * chaine sort avec « JëËÌÁÁ » colle devant. On retire ce debut-la **seulement s'il ne
 * contient pas d'espace** et qu'il porte une lettre hors ASCII — sans cette seconde
 * condition, « È un'azienda… » serait ampute de son premier mot. */
function nettoieDebut(t) {
  /* Cas le plus frequent : une poignee de lettres accentuees collees devant un nom en
   * capitales — « ÁZIO: Immagino… », « ìËÌÇÂVERA: … ». L'italien n'ecrit pas un accent
   * juste avant une lettre sans espace, c'est donc du bytecode. */
  t = t.replace(/^[^\x00-\x7F]{1,8}(?=[A-Za-z\n])/, '').replace(/^[\s\n]+/, '');
  /* Sinon : on cherche le premier vrai mot et on jette ce qui precede, **a condition que
   * ce debut porte au moins deux lettres hors ASCII**. C'est ce qui distingue une queue de
   * bytecode (« ìËÌÇâûì ÂMAMMA: … », huit caracteres accentues) d'une phrase qui commence
   * legitimement par un accent (« È un'azienda… », un seul). Compter les accents vaut
   * mieux que refuser les espaces : la queue du script en contient parfois. */
  const m = t.match(/[A-Z][A-Za-z]{2,}|[A-Za-z][a-z]{2,}/);
  if (!m || !m.index || m.index > 14) return t;
  const tete = t.slice(0, m.index);
  if ((tete.match(/[^\x00-\x7F]/g) || []).length < 2) return t;
  return t.slice(m.index);
}

function decode(debut, fin) {
  let out = '';
  let i = debut;
  while (i < fin) {
    const b = rom[i++];
    if (b === 0xfe) { out += '\n'; continue; }
    if (b === 0xfb) { out += '\n\n'; continue; }     // nouvelle boite
    if (b === 0xfa) { out += '\n'; continue; }        // la ligne remonte
    if (b === 0xfd) { out += VAR[rom[i++]] || '{?}'; continue; }
    out += CM[b];
  }
  return out;
}

const neuves = [];
let i = 0;
while (i < rom.length - 4) {
  if (!estTexte(rom[i])) { i++; continue; }
  let j = i;
  while (j < rom.length && estTexte(rom[j])) j++;
  /* UNE VRAIE CHAINE FINIT PAR `0xFF`. Sans cette condition, on ramasse des bouts de
   * donnees qui ressemblent a du texte sur quelques octets — c'est ce qui faisait durer
   * deux minutes la premiere version de l'extraction, pour du charabia. */
  if (rom[j] !== 0xff || j - i < 12) { i = j + 1; continue; }
  const adr = '0x' + (0x8000000 + i).toString(16);
  if (!connues.has(adr)) {
    const it = nettoieDebut(decode(i, j));
    if (lisible(it) && !textes.has(it)) {
      let suffixe = false;
      for (const t of textes) { if (t.length > it.length && t.endsWith(it)) { suffixe = true; break; } }
      if (!suffixe) neuves.push({ id: maxId + neuves.length + 1, off: i, adr, ptr: 0, rep: 1, vars: /\{/.test(it) ? 1 : 0, lang: 'it', it, src: 'scan' });
    }
  }
  i = j + 1;
}

console.log(`${neuves.length} phrases absentes du corpus` + (ESSAI ? ' (essai, rien n\'est ecrit)' : ''));
for (const n of neuves.slice(0, 5)) console.log('   ', n.adr, JSON.stringify(n.it.slice(0, 60)));
if (!ESSAI && neuves.length) {
  fs.appendFileSync(path.join(T, 'dialogues.jsonl'),
    neuves.map((n) => JSON.stringify(n)).join('\n') + '\n');
  console.log(`ajoutees a dialogues.jsonl — le corpus passe a ${dialogues.length + neuves.length} phrases`);
  console.log('elles ne sont PAS traduites : lancer `node bin/pasta-traduit.js`');
}
