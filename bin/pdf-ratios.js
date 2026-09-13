#!/usr/bin/env node
/**
 * Les proportions des pages d'un PDF, une par ligne de sortie JSON.
 *
 *   node bin/pdf-ratios.js <fichier.pdf>   ->   {"pages":12,"ratios":[1.414, …]}
 *
 * Pourquoi un process a part plutot qu'un `require` dans le serveur : pdf.js lit le
 * document ENTIER de facon synchrone par endroits, et un polycopie de 200 pages tient
 * la boucle d'evenements plusieurs secondes — pendant lesquelles le serveur ne repond
 * plus a personne, ni au flux SSE des agents, ni au hook d'autorisation. Il pose en
 * plus ses propres globales (`window`, `navigator`), qu'on ne veut pas dans le serveur.
 *
 * C'est la MEME bibliotheque que celle du navigateur (`public/vendor/pdf.js`) : les
 * proportions calculees ici sont donc exactement celles que la page aurait trouvees.
 */
const fs = require('fs');
const path = require('path');

const f = process.argv[2];
if (!f) { process.stdout.write(JSON.stringify({ error: 'usage : pdf-ratios.js <fichier.pdf>' })); process.exit(2); }

// pdf.js est ecrit pour un navigateur : il veut un `window` et un `navigator`. Rien de
// plus — on ne rend RIEN ici, on ne fait que lire la taille des pages.
globalThis.window = globalThis;
if (!globalThis.navigator) globalThis.navigator = { userAgent: 'node' };

(async () => {
  const lib = require(path.join(__dirname, '..', 'public', 'vendor', 'pdf.js'));
  const L = lib && lib.getDocument ? lib : globalThis.pdfjsLib;
  if (!L || !L.getDocument) throw new Error('pdf.js introuvable');
  L.GlobalWorkerOptions.workerSrc = path.join(__dirname, '..', 'public', 'vendor', 'pdf.worker.js');
  const doc = await L.getDocument({
    data: new Uint8Array(fs.readFileSync(f)),
    isEvalSupported: false,
    // un polycopie protege par mot de passe s'arreterait ici : on prefere le dire
    password: '',
  }).promise;
  const ratios = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const v = (await doc.getPage(i)).getViewport({ scale: 1 });
    ratios.push(Math.round((v.height / v.width) * 1000) / 1000);
  }
  process.stdout.write(JSON.stringify({ pages: doc.numPages, ratios }));
})().catch((e) => {
  process.stdout.write(JSON.stringify({ error: String((e && e.message) || e) }));
  process.exit(1);
});
