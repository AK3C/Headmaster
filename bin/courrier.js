#!/usr/bin/env node
/**
 * LE COURRIER DU BOURG — fabrique `lib/courrier.json`.
 *
 * Bequipan ne tient plus les missions (le tableau de la guilde les porte) : il distribue
 * le COURRIER, et une lettre qui raconte n'importe quoi ne vaut rien. Les anecdotes de ce
 * fichier sont donc de VRAIES fiches : categorie, taille, poids, cycles d'eclosion, taux
 * de capture, l'entree officielle d'un jeu NOMME, l'etymologie du nom, et la difference
 * entre le male et la femelle.
 *
 * OU ELLES SONT PRISES, ET POURQUOI PAS BULBAPEDIA, QUI ETAIT DEMANDE : Bulbapedia est
 * derriere un mur anti-robot (Cloudflare — « Just a moment… », 403 sur l'API comme sur
 * les pages ; verifie le 2 octobre 2026 depuis ce VPS ET par le recuperateur d'Anthropic,
 * ce n'est pas une question d'adresse IP). On prend donc son equivalent francais,
 * **Poképédia** (`pokepedia.fr`, meme moteur MediaWiki, meme niveau de detail, et les
 * textes officiels DEJA en francais — Bulbapedia les aurait donnes en anglais), plus
 * `pokeapi.co` pour les nombres exacts.
 *
 * LES SECTIONS SONT LUES EN HTML, PAS EN WIKITEXTE, et c'est un choix : en wikitexte, le
 * jeu est un code (`{{Jeu|Ec}}`) qu'il faudrait traduire a la main pour les quarante
 * versions — et une table de codes ecrite a cote d'un wiki se desynchronise. Le wiki sait
 * deja les deplier : on demande la section rendue et l'on y lit « Pokémon Écarlate ».
 *
 *   node bin/courrier.js            fabrique lib/courrier.json
 *   node bin/courrier.js pikachu    montre ce qu'une espece donnerait, sans ecrire
 *
 * Les textes sont ceux de Nintendo et des redacteurs de Poképédia : on n'en reecrit pas
 * un mot, on choisit seulement lesquels garder (les trois entrees les plus differentes).
 * Une anecdote retouchee serait une anecdote fausse, et c'est tout ce qu'on ne veut pas.
 */
const fs = require('fs');
const path = require('path');

const API = 'https://pokeapi.co/api/v2';
const WIKI = 'https://www.pokepedia.fr/api.php';
const SORTIE = path.join(__dirname, '..', 'lib', 'courrier.json');

/* QUI RECOIT UNE LETTRE A SON SUJET. Les douze jouables et toute leur lignee — on lit
 * volontiers une anecdote sur celui qu'on a dans l'equipe —, les habitants du bourg, et
 * une vingtaine de tetes qu'on croise en bas. Pas les mille especes : une lettre sur un
 * Pokemon dont on n'a jamais entendu parler n'est pas une anecdote, c'est une fiche. */
const ESPECES = [
  'pichu', 'pikachu', 'raichu',
  'charmander', 'charmeleon', 'charizard',
  'squirtle', 'wartortle', 'blastoise',
  'totodile', 'croconaw', 'feraligatr',
  'treecko', 'grovyle', 'sceptile',
  'chimchar', 'monferno', 'infernape',
  'oshawott', 'dewott', 'samurott',
  'froakie', 'frogadier', 'greninja',
  'rowlet', 'dartrix', 'decidueye',
  'kubfu', 'urshifu',
  'sprigatito', 'floragato', 'meowscarada',
  'munchlax', 'snorlax',
  'kecleon', 'kangaskhan', 'pelipper', 'wigglytuff', 'igglybuff', 'jigglypuff',
  'bidoof', 'sunflora', 'loudred', 'corphish', 'diglett', 'chatot',
  'eevee', 'gengar', 'lucario', 'magikarp', 'gyarados', 'onix', 'machop', 'geodude',
  'zubat', 'caterpie', 'abra', 'psyduck', 'meowth', 'lapras', 'dragonite', 'absol',
  'gardevoir', 'zorua', 'mudkip', 'cyndaquil', 'piplup', 'mew', 'celebi', 'ditto',
];

/* L'ESPECE DONT `/pokemon/<id>` N'EXISTE PAS. Wushours a quatre formes et aucune ne
 * s'appelle comme lui : les nombres se prennent sur la forme par defaut. */
const FORME = { urshifu: 'urshifu-single-strike' };

async function json(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'pd-cloud-donjon/1.0' } });
  if (!r.ok) throw new Error(url.replace(/^https?:\/\/[^/]+/, '') + ' → ' + r.status);
  return r.json();
}

const fr = (l, cle) => ((l || []).filter((x) => x.language.name === 'fr')[0] || {})[cle] || '';

/** DU HTML DE WIKI A UNE PHRASE. Les balises partent, les entites se deplient, les
 *  appels de note (`[1]`) et les crochets d'edition avec elles — une lettre ne porte pas
 *  les coutures du wiki dont elle sort. */
function texte(h) {
  return String(h || '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<sup[^>]*class="reference"[\s\S]*?<\/sup>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n))
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, '’')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\[modifier[^\]]*\]/g, '')
    .replace(/\[\d+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function section(page, index) {
  const u = WIKI + '?action=parse&format=json&formatversion=2&redirects=1&prop=text'
    + '&page=' + encodeURIComponent(page) + '&section=' + index;
  return (await json(u)).parse.text;
}

/* LES TROIS ENTREES LES PLUS DIFFERENTES. Quarante versions repetent souvent la meme
 * phrase mot pour mot ; on dedoublonne, puis on garde les trois qui se ressemblent le
 * moins — mesure brute : la part de mots en commun. Trois anecdotes qui disent la meme
 * chose, c'est une anecdote et deux doublons. */
function troisDistinctes(liste) {
  const vus = new Set(), uniq = [];
  liste.forEach((e) => {
    const cle = e[1].toLowerCase().slice(0, 50);
    if (vus.has(cle) || e[1].length < 40) return;
    vus.add(cle); uniq.push(e);
  });
  const mots = (t) => new Set(t.toLowerCase().match(/[a-zà-ÿ]{4,}/g) || []);
  const pris = [];
  /* LA SERIE PRINCIPALE D'ABORD. En triant sur la seule longueur, Pikachu rendait trois
   * entrees tirees de GO, de New Pokemon Snap et de Pokopia — vraies, mais personne ne
   * reconnait la source, et une anecdote dont on ne reconnait pas la source se lit comme
   * une invention. On relegue donc les jeux annexes, sans les jeter : il y a des especes
   * qui n'ont rien d'autre. */
  const ANNEXE = /GO|Masters|Snap|Sleep|Pokopia|Rumble|Café|Unite|Shuffle|Duel|Picross|Ranger|Conquête|Colosseum|XD|Stadium|Trozei|Channel|Dash|Box|Donjon/i;
  uniq.sort((a, b) => (ANNEXE.test(a[0]) ? 1 : 0) - (ANNEXE.test(b[0]) ? 1 : 0)
    || b[1].length - a[1].length);
  uniq.forEach((e) => {
    if (pris.length >= 3) return;
    const m = mots(e[1]);
    const proche = pris.some((p) => {
      const q = mots(p[1]);
      let n = 0;
      m.forEach((w) => { if (q.has(w)) n++; });
      return n / Math.max(1, Math.min(m.size, q.size)) > 0.55;
    });
    if (!proche) pris.push(e);
  });
  return pris;
}

async function fiche(id) {
  const esp = await json(API + '/pokemon-species/' + id);
  const pok = await json(API + '/pokemon/' + (FORME[id] || id));
  const nom = fr(esp.names, 'name') || id;

  const secs = (await json(WIKI + '?action=parse&format=json&formatversion=2&redirects=1'
    + '&prop=sections&page=' + encodeURIComponent(nom))).parse.sections || [];
  const ou = (motif) => {
    const s = secs.filter((x) => motif.test(x.line))[0];
    return s ? s.index : 0;
  };
  const out = {
    m: nom, n: esp.id, g: fr(esp.genera, 'genus'),
    t: pok.height / 10,                 // decimetres → metres
    p: pok.weight / 10,                 // hectogrammes → kilos
    c: esp.capture_rate, o: esp.hatch_counter,
    d: [],
  };

  /* LES ENTREES DE POKEDEX : une liste de definitions, le JEU en terme et le texte en
   * dessous. C'est la seule forme stable de ces pages depuis vingt ans de wiki. */
  const iDex = ou(/Descriptions du/);
  if (iDex) {
    const h = await section(nom, iDex);
    const paires = [];
    const re = /<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g;
    let m;
    while ((m = re.exec(h))) {
      const jeu = texte(m[1]), t = texte(m[2]);
      /* LE WIKI NOTE AUSSI LES ABSENCES — « En l'absence de Pokedex national, ce Pokemon
       * n'a pas de description dans ces jeux. » C'est une ligne juste et c'est une
       * anecdote vide : recue par la poste, elle se lit comme une lettre blanche. */
      if (jeu && t && !/n.a pas de description|absence de Pokédex|aucune description/i.test(t)) {
        paires.push([jeu, t]);
      }
    }
    out.d = troisDistinctes(paires);
  }

  /* L'ETYMOLOGIE DU NOM FRANCAIS. « Poussacha pourrait venir de pousse et de herbe a
   * chat » : c'est le genre de precision qu'on ne trouve que sur un wiki, et qui fait une
   * lettre a soi seule. On ne garde que la ligne francaise — les trois autres langues
   * seraient une lecon de vocabulaire, pas une anecdote. */
  const iEty = ou(/tymolog/);
  if (iEty) {
    const h = await section(nom, iEty);
    const li = h.split(/<li>/).map((x) => texte(x.split('</li>')[0]));
    /* LA LIGNE FRANCAISE N'EST PAS TOUJOURS SEULE : quand un nom est le meme dans
     * plusieurs langues, le wiki les groupe (« Français, anglais, allemand, japonais : »).
     * Un ancrage sur « Français : » laissait donc Pikachu sans etymologie — et c'est le
     * premier nom qu'on aurait verifie. */
    const f = li.filter((x) => /^[^:]{0,80}[Ff]ran[cç]ais[^:]{0,80}:/.test(x))[0];
    if (f) out.e = f.replace(/^[^:]*:\s*/, '');
  }

  /* LA DIFFERENCE MALE / FEMELLE. L'encoche en coeur au bout de la queue d'une Pikachu
   * femelle est exactement ce qu'on veut recevoir par la poste : vrai, verifiable, et
   * invisible tant que personne ne vous l'a dit. */
  const iSex = ou(/le\/femelle/);
  if (iSex) {
    const t = texte(await section(nom, iSex)).replace(/^Différences mâle\/femelle\s*/, '');
    /* ET IL NOTE AUSSI LES NON-DIFFERENCES (« Il n'y a aucune difference entre les
     * individus males et femelles de cette espece ») : vrai, et sans interet a recevoir
     * par la poste. Les deux tournures sont rejetees. */
    if (t && !/^Aucune|aucune différence/i.test(t)) out.s = t.split(/(?<=\.)\s/).slice(0, 2).join(' ');
  }
  return out;
}

(async function () {
  const seul = process.argv[2];
  const liste = seul ? [seul] : ESPECES;
  const out = {};
  for (let i = 0; i < liste.length; i++) {
    const id = liste[i];
    try {
      out[id] = await fiche(id);
      process.stderr.write('\r' + (i + 1) + '/' + liste.length + ' ' + id + '          ');
    } catch (e) {
      process.stderr.write('\n' + id + ' : ' + e.message + '\n');
    }
  }
  process.stderr.write('\n');
  if (seul) { console.log(JSON.stringify(out, null, 2)); return; }
  const vides = Object.keys(out).filter((k) => !out[k].d.length);
  if (vides.length) process.stderr.write('SANS ANECDOTE : ' + vides.join(' ') + '\n');
  fs.writeFileSync(SORTIE, JSON.stringify(out) + '\n');
  /* ON COMPTE DES LETTRES POSSIBLES, pas des caracteres : `.length` sur une chaine
   * rendait « 5624 etymologies » pour soixante-dix especes. */
  const n = (c) => Object.keys(out).reduce((s, k) => s
    + (!out[k][c] ? 0 : (Array.isArray(out[k][c]) ? out[k][c].length : 1)), 0);
  process.stderr.write(Object.keys(out).length + ' especes · ' + n('d') + ' entrees de Pokedex · '
    + n('e') + ' etymologies · ' + n('s') + ' differences male/femelle · '
    + Math.round(fs.statSync(SORTIE).size / 1024) + ' ko → lib/courrier.json\n');
}());
