/* Éprouve le moteur sur des formes dont on connait la reponse, puis sur la vraie
 * Route des 17 Tournants. A lancer avec : node test-sinuosite.js */
const S = require('./sinuosite.js');
let ko = 0;
const ok = (c, m, v) => { console.log((c ? 'OK  ' : 'KO  ') + m + (v !== undefined ? '  → ' + v : '')); if (!c) ko++; };

// 1. ligne droite : aucune courbure
const droite = [];
for (let i = 0; i <= 200; i++) droite.push([2.0 + i * 0.0002, 48.7]);
let r = S.sinuosite(droite);
ok(r.turns.length === 0, 'ligne droite : 0 virage', r.turns.length);
ok(r.score < 0.1, 'ligne droite : score nul', r.score.toFixed(2));

// 2. cercle de 50 m : le rayon mesure doit retomber sur 50 m
const cercle = [];
for (let a = 0; a <= 360; a += 3) {
  const t = a * Math.PI / 180;
  cercle.push([2.0 + (50 * Math.cos(t)) / (111320 * Math.cos(48.7 * Math.PI / 180)),
               48.7 + (50 * Math.sin(t)) / 110540]);
}
const R = S.circumRadius(cercle[10], cercle[11], cercle[12]);
ok(Math.abs(R - 50) < 3, 'cercle R=50 m : rayon mesure', R.toFixed(1) + ' m');

// 3. reechantillonnage : pas constant
const P = S.resample(droite, 15);
let ecarts = [];
for (let i = 1; i < P.length - 1; i++) ecarts.push(S.dist(P[i - 1], P[i]));
const maxEcart = Math.max(...ecarts.map((x) => Math.abs(x - 15)));
ok(maxEcart < 0.5, 'reechantillonnage a pas constant', 'ecart max ' + maxEcart.toFixed(2) + ' m');
ok(Math.abs(S.lineLength(P) - S.lineLength(droite)) < 20, 'longueur conservee',
   Math.round(S.lineLength(P)) + ' m');

// 4. la vraie D91, geometrie OSM (fichier produit par la maquette)
try {
  const geo = require('/home/ubuntu/projects/moto/app-moto/maquette/d91.json');
  r = S.sinuosite(geo);
  console.log('\nRoute des 17 Tournants (D91) :');
  console.log('  longueur   ' + (r.len / 1000).toFixed(2) + ' km');
  console.log('  virages    ' + r.turns.length);
  console.log('  epingles   ' + r.hairpins.length);
  console.log('  sinuosite  ' + r.score.toFixed(1) + ' / 10');
  console.log('  rayon min  ' + Math.round(Math.min(...r.turns.map((t) => t.rmin))) + ' m');
  /* Attention au piege : la voie OSM qui porte le nom « Route des 17 Tournants » ne
   * couvre que 1,17 km, pas les ~3 km du parcours complet — on ne peut donc pas
   * attendre 17 virages ici. Ce qu'on verifie, c'est la DENSITE (≈ 7 virages/km) et le
   * fait que la portion ressort comme tres sinueuse. */
  ok(r.turns.length >= 6, 'au moins 6 virages sur les 1,17 km releves', r.turns.length);
  ok(r.turns.length / (r.len / 1000) > 5, 'densite superieure a 5 virages/km',
     (r.turns.length / (r.len / 1000)).toFixed(1) + ' /km');
  ok(r.hairpins.length >= 3, 'plusieurs epingles detectees', r.hairpins.length);
  ok(r.score > 7, 'score eleve sur une route reputee', r.score.toFixed(1));
} catch (e) { console.log('\n(pas de d91.json : ' + e.message + ')'); }

console.log(ko ? '\n' + ko + ' echec(s)' : '\nTout passe.');
process.exit(ko ? 1 : 0);
