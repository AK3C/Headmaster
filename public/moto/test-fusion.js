/* Le classement par portions, eprouve hors navigateur.
 *
 * On fabrique des routes dont on connait la reponse : une departementale plate sur six
 * kilometres et sinueuse sur deux, la meme route posee en ville, et une suite de virages
 * serres espaces contre la meme suite resserree. */
const Fusion = require('./fusion.js');
const Sin = require('./sinuosite.js');

let ko = 0;
const ok = (nom, vrai, vu) => {
  console.log((vrai ? 'OK  ' : 'ECHEC ') + nom + '  → ' + vu);
  if (!vrai) ko++;
};

const M = 111320;                       // m par degre de longitude a l'equateur
const LAT = 48.0, K = Math.cos(LAT * Math.PI / 180);
const pt = (x, y) => ({ lon: 2.0 + x / (M * K), lat: LAT + y / 110540 });

/** Ligne droite de `len` m le long de x, a l'ordonnee y. */
function droite(x0, len, y, pas) {
  const out = [];
  for (let x = x0; x <= x0 + len; x += (pas || 50)) out.push(pt(x, y));
  return out;
}

/** Serpentin : demi-cercles alternes de rayon R, `n` virages, separes par `ecart` m de
 *  ligne droite. Sans un bout de droit entre eux, la courbure ne se redresse jamais et
 *  le moteur de mesure ne voit qu'UN seul virage — ce qui est d'ailleurs correct. */
function serpentin(x0, y0, R, n, ecart) {
  const out = [];
  let x = x0, y = y0, sens = 1;
  for (let k = 0; k < n; k++) {
    for (let a = 0; a <= 180; a += 10) {
      const t = (a * Math.PI) / 180;
      out.push(pt(x + sens * R * (1 - Math.cos(t)), y + R * Math.sin(t)));
    }
    y += 0;                                     // le demi-cercle ramene sur l'axe des y
    x += sens * 2 * R;
    sens = -sens;
    for (let d = 25; d <= ecart; d += 25) out.push(pt(x, y + d));
    y += ecart;
  }
  return out;
}

const way = (geom, tags) => ({ geometry: geom, tags: tags });

/* --- 1. la fenetre doit se poser sur la partie sinueuse, pas sur la route entiere --- */
{
  const plat = droite(0, 6000, 0);  // 6 km plats, puis les lacets
  const beau = serpentin(6000, 0, 45, 10, 120);
  const g = plat.concat(beau);
  const c = Fusion.candidats([way(g, { highway: 'tertiary', ref: 'D1' })]);
  ok('portion isolee sur une route longue : au moins un candidat', c.length > 0, c.length);
  if (c.length) {
    const p = c[0];
    ok('la portion est bien plus courte que la route',
       p.len < p.lenRoute * 0.6, p.len + ' m sur ' + p.lenRoute + ' m');
    const xDeb = (p.debut[0] - 2.0) * M * K;
    ok('la portion commence dans la partie sinueuse', xDeb > 4500, Math.round(xDeb) + ' m');
  }
}

/* --- 2. a geometrie egale, la ville perd contre la campagne --- */
{
  const g = serpentin(0, 0, 45, 10, 120);
  const campagne = Fusion.candidats([way(g, { highway: 'tertiary', ref: 'D2' })],
                                    { urbanite: () => 0 })[0];
  const ville = Fusion.candidats([way(g, { highway: 'tertiary', ref: 'D2' })],
                                 { urbanite: () => 0.5 })[0];
  ok('meme route, la campagne note plus haut que la ville',
     campagne.note > ville.note * 1.9, campagne.note + ' contre ' + ville.note);
  const plein = Fusion.candidats([way(g, { highway: 'tertiary', ref: 'D2' })],
                                 { urbanite: () => 0.8 });
  ok('en pleine ville, la portion est ecartee', plein.length === 0, plein.length + ' candidat(s)');
}

/* --- 3. l'enchainement compte : memes virages, plus serres dans le temps --- */
{
  const serre = serpentin(0, 0, 45, 8, 120);
  const espace = serpentin(0, 0, 45, 8, 400);
  const a = Fusion.candidats([way(serre, { highway: 'tertiary', ref: 'D3' })], { urbanite: () => 0 })[0];
  const b = Fusion.candidats([way(espace, { highway: 'tertiary', ref: 'D4' })], { urbanite: () => 0 })[0];
  ok('les virages qui s\'enchainent notent plus haut que les memes espaces',
     a.note > b.note, a.note + ' (rythme ' + a.rythme + ') contre ' + b.note + ' (rythme ' + b.rythme + ')');
}

/* --- 4. la classe de route departage a geometrie egale --- */
{
  const g = serpentin(0, 0, 45, 10, 120);
  const com = Fusion.candidats([way(g, { highway: 'unclassified' })], { urbanite: () => 0 })[0];
  const nat = Fusion.candidats([way(g, { highway: 'primary', ref: 'N7' })], { urbanite: () => 0 })[0];
  ok('la communale passe devant la nationale', com.note > nat.note * 2,
     com.note + ' contre ' + nat.note);
}

/* --- 5. une route molle reste ecartee --- */
{
  const mou = serpentin(0, 0, 400, 6, 200);     // rayon 400 m : ca ne se parcourt pas, ca se subit
  const c = Fusion.candidats([way(mou, { highway: 'tertiary', ref: 'D5' })], { urbanite: () => 0 });
  ok('les virages a grand rayon sont ecartes', c.length === 0, c.length + ' candidat(s)');
}

console.log(ko ? '\n' + ko + ' ECHEC(S)' : '\nTout passe.');
process.exit(ko ? 1 : 0);
