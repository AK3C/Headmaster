#!/usr/bin/env node
/* LES STATISTIQUES ET LES REPERTOIRES DE DONJON MYSTERE.
 *
 * On avait deja pris leurs PUISSANCES d'attaque (`bin/moves-pmd.js`) — Charge vaut 6 et
 * non 40 — et garde les STATISTIQUES de Showdown. C'etait la moitie de la conversion, et
 * c'est ce qui rendait le casting injouable : au palier 25, Pikachu mettait DIX-SEPT
 * coups a abattre un Ronflex qui en mettait DEUX. Leurs chiffres a eux, releves sur la
 * meme source : Pikachu PV 20 / Atq 3 / Def 3, Ronflex PV 30 / Atq 5 / Def 3. Une vie et
 * demie, et la MEME defense.
 *
 * Trois choses sortent d'ici, et ce sont exactement les trois que le jeu demandait :
 *   — les STATS de niveau 1, telles que la ROM les donne ;
 *   — le REPERTOIRE par niveau (quelle attaque a quel niveau), qui n'a rien a voir avec
 *     celui des jeux principaux : Pikachu apprend Eclair au 26, pas au 36 ;
 *   — ce que vaut l'espece a l'experience (`base exp`), qu'on garde pour plus tard.
 *
 * LA SOURCE EST LE WIKITEXTE, PAS LA PAGE. Les fiches vivent dans l'espace `Draft:` et
 * leur source est un gabarit a parametres nommes (`| hp = 20`) : on lit la donnee telle
 * que quelqu'un l'a saisie, au lieu de la deviner dans du HTML qui change de forme a
 * chaque refonte du wiki. L'API les rend par CINQUANTE, donc une dizaine de requetes
 * pour les cinq cents especes au lieu de cinq cents.
 *
 *   node bin/stats-pmd.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');

const API = 'https://mysterydungeonwiki.com/api.php';
const ESPACE = 3006;                    // l'espace de noms « Draft »
const PREFIXE = 'Explorers of Sky:';
const SORTIE = path.join(__dirname, '..', 'lib', 'stats-pmd.json');
const PAQUET = 50;                      // ce que l'API rend d'un coup a un anonyme

const idDe = (nom) => String(nom || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function lis(url) {
  return new Promise((ok, non) => {
    https.get(url, { headers: { 'user-agent': 'Mozilla/5.0 (pd-cloud stats-pmd)' } }, (r) => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
        r.resume(); return lis(r.headers.location).then(ok, non);
      }
      if (r.statusCode !== 200) { r.resume(); return non(new Error('HTTP ' + r.statusCode)); }
      let t = '';
      r.setEncoding('utf8');
      r.on('data', (d) => { t += d; });
      r.on('end', () => ok(t));
    }).on('error', non);
  });
}
const json = (url) => lis(url).then((t) => JSON.parse(t));
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

/** Toutes les fiches de l'espace brouillon, par pages de cinq cents. */
async function titres() {
  const l = [];
  let suite = '';
  for (let tour = 0; tour < 20; tour++) {
    const u = `${API}?action=query&list=allpages&apnamespace=${ESPACE}`
      + `&apprefix=${encodeURIComponent(PREFIXE)}&aplimit=500&format=json`
      + (suite ? `&apcontinue=${encodeURIComponent(suite)}` : '');
    const d = await json(u);
    ((d.query && d.query.allpages) || []).forEach((p) => l.push(p.title));
    suite = (d.continue && d.continue.apcontinue) || '';
    if (!suite) break;
    await dors(200);
  }
  return l;
}

/** Le contenu brut de cinquante fiches d'un coup. */
async function contenus(lot) {
  const u = `${API}?action=query&prop=revisions&rvprop=content&rvslots=main&format=json`
    + `&titles=${encodeURIComponent(lot.join('|'))}`;
  const d = await json(u);
  const out = {};
  const pages = (d.query && d.query.pages) || {};
  Object.values(pages).forEach((p) => {
    const rev = (p.revisions && p.revisions[0]) || null;
    const txt = rev && ((rev.slots && rev.slots.main && rev.slots.main['*']) || rev['*']);
    if (txt) out[p.title] = txt;
  });
  return out;
}

/** Un parametre du gabarit : `| hp = 20` → 20. */
function champ(txt, nom) {
  const re = new RegExp('\\|\\s*' + nom.replace(/ /g, '\\s*') + '\\s*=\\s*([^\\n|}]*)', 'i');
  const m = re.exec(txt);
  return m ? m[1].trim() : '';
}
const nombre = (v) => {
  const n = parseInt(String(v).replace(/[^0-9-]/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
};

/**
 * LE REPERTOIRE PAR NIVEAU. Le gabarit numerote ses paires (`move_7`, `level_7`), et la
 * numerotation n'est PAS l'ordre des niveaux : on trie. Une attaque sans niveau est une
 * attaque de depart (niveau 1) — c'est ainsi que le wiki ecrit les deux premieres.
 */
function learnset(txt) {
  const i = txt.indexOf('Learned by level-up');
  if (i < 0) return [];
  const fin = txt.indexOf('===', i + 20);
  const bloc = txt.slice(i, fin > i ? fin : i + 4000);
  const l = [];
  const re = /\|\s*move_(\d+)\s*=\s*([^\n|}]+)/gi;
  let m;
  while ((m = re.exec(bloc))) {
    const nom = m[2].trim();
    if (!nom) continue;
    const niv = nombre(champ(bloc, 'level_' + m[1])) || 1;
    l.push({ i: idDe(nom), m: nom, n: Math.max(1, niv) });
  }
  l.sort((a, b) => a.n - b.n);
  return l;
}

(async () => {
  const noms = await titres();
  console.log(noms.length + ' fiches dans l\'espace brouillon');
  const table = {};
  let lus = 0;
  for (let i = 0; i < noms.length; i += PAQUET) {
    const lot = noms.slice(i, i + PAQUET);
    let pages = {};
    try { pages = await contenus(lot); } catch (e) { console.log('  lot rate : ' + e.message); }
    Object.entries(pages).forEach(([titre, txt]) => {
      if (!/\{\{\s*Explorers of Sky Pok..?mon Infobox/i.test(txt)) return;   // pas une espece
      const nom = champ(txt, 'name') || titre.split(':').pop();
      const id = idDe(nom);
      if (!id) return;
      const f = {
        nom,
        hp: nombre(champ(txt, 'hp')),
        atk: nombre(champ(txt, 'attack')),
        def: nombre(champ(txt, 'defense')),
        spa: nombre(champ(txt, 'sp attack')),
        spd: nombre(champ(txt, 'sp defense')),
        exp: nombre(champ(txt, 'base exp')),
      };
      if (!f.hp || !f.atk) return;            // une fiche sans chiffres n'apprend rien
      const ap = learnset(txt);
      if (ap.length) f.ap = ap;
      table[id] = f;
      lus++;
    });
    process.stdout.write(`\r  ${lus} especes lues…`);
    await dors(250);                          // on ne bouscule pas un wiki de benevoles
  }
  console.log('');
  const sortie = {
    source: 'https://mysterydungeonwiki.com/ (espace Draft:Explorers of Sky)',
    jeu: 'Pokemon Donjon Mystere : Explorateurs du Ciel',
    note: 'statistiques au NIVEAU 1 et repertoire par niveau, tels que la ROM les donne',
    table,
  };
  fs.writeFileSync(SORTIE, JSON.stringify(sortie, null, 1));
  console.log(Object.keys(table).length + ' especes ecrites dans ' + SORTIE);
})();
