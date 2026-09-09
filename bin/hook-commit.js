#!/usr/bin/env node
/**
 * Hook `Stop` : a la fin de chaque tour, si un fichier a change, on commite et on
 * pousse.
 *
 * La regle vient d'Antoine (9 septembre 2026) : **tout tour qui touche au moins un
 * fichier doit laisser un commit**, pour qu'on puisse revenir a n'importe quel etat.
 * Une regle ecrite dans `CLAUDE.md` depend de la bonne volonte de l'agent ; celle-ci
 * n'en depend pas — le harnais l'execute, qu'on y pense ou non.
 *
 * Deux garde-fous, parce qu'un commit automatique est une chose qu'on ne veut PAS
 * partout :
 *
 * - il ne fait rien si le depot ne porte pas `pd.autocommit=true` (`git config
 *   pd.autocommit true` dans ~/pd-cloud, et nulle part ailleurs). Un agent qui
 *   travaille dans un autre projet n'est jamais commite dans son dos ;
 * - il ne fait rien si un autre agent tient l'index (`.git/index.lock`) : deux tours
 *   qui finissent ensemble n'ont pas a se battre, le prochain ramassera tout.
 *
 * Il ne bloque JAMAIS la fin du tour : quoi qu'il arrive, on sort en 0 sans rien dire.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => { try { fin(raw); } catch { /* jamais bloquant */ } process.exit(0); });
// stdin ferme sans rien : on travaille quand meme, avec le dossier courant
process.stdin.on('error', () => { try { fin(''); } catch {} process.exit(0); });

function fin(texte) {
  let input = {};
  try { input = JSON.parse(texte) || {}; } catch {}
  const cwd = input.cwd || process.cwd();
  // stderr ignore : un remote absent ou un reseau coupe font parler git, et ce
  // bavardage remonterait dans la conversation de l'agent sans rien lui apprendre
  const git = (...a) => execFileSync('git', ['-C', cwd, ...a],
    { encoding: 'utf8', timeout: 20000, stdio: ['pipe', 'pipe', 'ignore'] }).trim();

  let racine;
  try { racine = git('rev-parse', '--show-toplevel'); } catch { return; }
  try { if (git('config', '--get', 'pd.autocommit') !== 'true') return; } catch { return; }
  if (fs.existsSync(path.join(racine, '.git', 'index.lock'))) return;

  let etat = '';
  try { etat = git('status', '--porcelain'); } catch { return; }
  if (!etat) return;                          // rien n'a change : ce tour n'a rien a dire

  const fichiers = etat.split('\n').filter(Boolean).map((l) => l.slice(3));
  const msg = message(input, fichiers);
  try {
    git('add', '-A');
    execFileSync('git', ['-C', cwd, 'commit', '-q', '-F', '-'],
      { input: msg, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'ignore'] });
  } catch { return; }                          // rien a commiter, ou un conflit : on laisse

  // le remote est nomme dans le depot lui-meme : rien de code en dur ici
  let remote = 'headmaster';
  try { remote = git('config', '--get', 'pd.autopush') || 'headmaster'; } catch {}
  try {
    const branche = git('rev-parse', '--abbrev-ref', 'HEAD');
    git('push', '-q', remote, branche);
  } catch { /* pas de reseau, pas de remote : le commit est fait, il partira au suivant */ }
}

/**
 * Le sujet du commit, tire de la DERNIERE consigne du tour : c'est elle qui dit
 * pourquoi ces fichiers ont bouge. Le transcript est un JSONL ; on prend la derniere
 * entree d'utilisateur qui ressemble a une phrase — les resultats d'outils et les
 * rappels du systeme n'en sont pas.
 */
function message(input, fichiers) {
  let sujet = '';
  try {
    const lignes = fs.readFileSync(input.transcript_path, 'utf8').split('\n');
    for (let i = lignes.length - 1; i >= 0 && !sujet; i--) {
      if (!lignes[i]) continue;
      const e = JSON.parse(lignes[i]);
      if (e.type !== 'user' || !e.message) continue;
      const c = e.message.content;
      const t = typeof c === 'string' ? c : (Array.isArray(c) ? (c.find((x) => x.type === 'text') || {}).text : '');
      if (!t || t.startsWith('<')) continue;   // rappel systeme ou resultat d'outil
      sujet = String(t).split('\n')[0].trim().slice(0, 64);
    }
  } catch {}
  const tete = sujet ? `Travaux : ${sujet}` : `Travaux en cours (${fichiers.length} fichier${fichiers.length > 1 ? 's' : ''})`;
  return `${tete}\n\nCommit automatique de fin de tour (hook Stop) : ${fichiers.length} fichier(s).\n`
    + fichiers.slice(0, 12).map((f) => `  ${f}`).join('\n')
    + (fichiers.length > 12 ? `\n  … et ${fichiers.length - 12} autres` : '')
    + '\n\nCo-Authored-By: Claude Opus 5 <noreply@anthropic.com>\n';
}
