#!/usr/bin/env node
// phone_director — le hook d'autorisation ne doit se declencher que sur de VRAIES
// commandes. Une occurrence dans une donnee (chaine entre guillemets, corps de heredoc,
// commentaire) n'en est pas une : elle faisait refuser des commandes qui ne poussaient
// rien, et l'agent recevait « refuse depuis le telephone » pour un script d'essai.
'use strict';

const { hitOf, DEFAULT_RULES } = require('../bin/hook-ask.js');

let n = 0;
let ko = 0;
const R = DEFAULT_RULES;
const chk = (titre, cmd, attendu) => {
  const hit = hitOf(cmd, R);
  const eu = hit ? hit.label : null;
  const ok = eu === attendu;
  n++; if (!ok) ko++;
  console.log(`${n}. ${titre} : ${JSON.stringify(eu)}`, ok ? 'OK' : `KO (attendu ${JSON.stringify(attendu)})`);
};

// --- ce qui doit TOUJOURS demander l'accord ---
chk('un vrai envoi', 'git push origin main', 'git push');
chk('en fin de commande composee', 'npm test && git push', 'git push');
chk('precede de sudo', 'sudo rm -rf /tmp/x', 'rm -rf');
chk('dans une sous-commande', '(cd /tmp && git push)', 'git push');
chk('apres un saut de ligne', 'cd /tmp\ngit push --force', 'git push');
chk('une variable en argument', 'rm -rf "$DIR"', 'rm -rf');
chk('un tube', 'echo x | xargs rm -rf', 'rm -rf');

// --- ce qui n'est qu'une donnee : le hook doit se taire ---
chk('une chaine entre apostrophes', "node -e \"const a={attend:'git push'}\"", null);
chk('une chaine entre guillemets', 'echo "git push"', null);
chk('un commentaire', '# git push plus tard\nls', null);
chk('un corps de heredoc', "cat > /tmp/x.md <<'EOF'\ngit push origin main\nEOF", null);
chk('un heredoc non quote', 'cat > /tmp/x.md <<EOF\nrm -rf /\nEOF', null);
chk('un texte dans un echo', 'echo "penser a rm -rf le cache"', null);

// --- et la commande qui SUIT un heredoc compte toujours ---
chk('apres la fin du heredoc', "cat > /tmp/x <<'EOF'\ndu texte\nEOF\ngit push", 'git push');

// --- un workspace autorise : l'exemption porte sur le DOSSIER ---
// C'est ce qui permet a ~/pd-cloud de pousser sans demander, alors que la meme commande
// depuis un autre projet passe au controle. Par dossier et non par forme de commande :
// une exemption ecrite en regex sautait des qu'une option se glissait dans la ligne.
const LIBRE = [{ re: '\\bgit\\s+push\\b', label: 'git push', sauf: ['/home/ubuntu/pd-cloud'] },
  { re: '\\brm\\s+-[a-z]*r[a-z]*f', label: 'rm -rf' }];
const chkCwd = (titre, cmd, cwd, attendu) => {
  const hit = hitOf(cmd, LIBRE, cwd);
  const eu = hit ? hit.label : null;
  const ok = eu === attendu;
  n++; if (!ok) ko++;
  console.log(`${n}. ${titre} : ${JSON.stringify(eu)}`, ok ? 'OK' : `KO (attendu ${JSON.stringify(attendu)})`);
};
chkCwd('depuis le dossier autorise', 'git push', '/home/ubuntu/pd-cloud', null);
chkCwd('depuis un sous-dossier', 'git push -q headmaster main', '/home/ubuntu/pd-cloud/test', null);
chkCwd('depuis ailleurs', 'git push origin main', '/home/ubuntu/projects/moto', 'git push');
chkCwd('un dossier qui COMMENCE pareil n est pas dedans', 'git push', '/home/ubuntu/pd-cloudX', 'git push');
chkCwd('sans dossier connu', 'git push', '', 'git push');
chkCwd('l exemption ne vaut que pour SA regle', 'rm -rf /tmp/x', '/home/ubuntu/pd-cloud', 'rm -rf');

// --- `rm -rf` : ce qui reste dans le projet ne demande plus rien ---
// Effacer node_modules chez soi est un geste ordinaire ; ce qui merite une question,
// c'est ce qui SORT du projet. Dans le doute (variable, joker, sudo), on demande.
const WS = '/home/ubuntu/projets/moto';
const chkRm = (titre, cmd, attendu) => {
  const hit = hitOf(cmd, R, WS);
  const eu = hit ? hit.label : null;
  const ok = eu === attendu;
  n++; if (!ok) ko++;
  console.log(`${n}. ${titre} : ${JSON.stringify(eu)}`, ok ? 'OK' : `KO (attendu ${JSON.stringify(attendu)})`);
};
chkRm('un dossier du projet', 'rm -rf node_modules', null);
chkRm('deux dossiers du projet', 'rm -rf build/ dist/', null);
chkRm('apres un cd qui reste dedans', 'cd src && rm -rf cache', null);
chkRm('le projet LUI-MEME se confirme', 'rm -rf .', 'rm -rf');
chkRm('un chemin qui sort', 'rm -rf ../autre', 'rm -rf');
chkRm('un chemin absolu ailleurs', 'rm -rf /tmp/x', 'rm -rf');
chkRm('apres un cd qui sort', 'cd /tmp && rm -rf node_modules', 'rm -rf');
chkRm('une variable, on ne peut pas savoir', 'rm -rf "$DIR"', 'rm -rf');
chkRm('un joker non plus', 'rm -rf *', 'rm -rf');
chkRm('en root, meme chez soi', 'sudo rm -rf node_modules', 'rm -rf');
chkRm('un seul segment qui sort suffit', 'rm -rf build && rm -rf /etc', 'rm -rf');

console.log(ko ? `\n${ko} controle(s) en echec` : `\n${n} controles OK`);
process.exit(ko ? 1 : 0);
