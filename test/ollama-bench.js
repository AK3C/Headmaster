// Banc d'essai des moteurs locaux — la seule facon de verifier `class OllamaAgent`.
//
// `pd test` ne touche NI au moteur local NI a sa boucle d'outils : il faudrait un
// vrai agent et une vraie tache. Ce banc rejoue cette boucle hors du serveur, avec
// le meme prompt de role et les memes cinq outils, dans le projet de son choix —
// skills compris, lus depuis `projects.json` comme le fait le serveur.
//
//   node test/ollama-bench.js <modele> <cwd> "<consigne>"
//   node test/ollama-bench.js pd-thinker ~/Desktop/Projects/moto "quels sont les paniers ?"
//
// Il ECRIT si la consigne le demande (`write_file`, `run_command`) : le lancer sur un
// dossier jetable quand on teste l'ecriture de code, sur un vrai projet quand on teste
// la lecture. Ce qu'il affiche : chaque appel d'outil, la premiere ligne de ce qu'il a
// rendu, puis le nombre de tours, de caracteres de reflexion et les secondes — c'est
// avec ces trois chiffres qu'on compare deux reglages.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const HOST = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
const SKILLS_DIR = path.join(process.env.HOME, '.claude/skills');
const BUDGET = 12000;                                    // = OLLAMA_SKILL_BUDGET
const CTX = Number(process.env.PD_OLLAMA_CTX) || 8192;   // = OLLAMA_CTX
const MODEL = process.argv[2] || 'pd-thinker';
const CWD = path.resolve((process.argv[3] || '.').replace(/^~/, process.env.HOME));
const Q = process.argv[4] || 'liste les fichiers du projet';

const skills = (() => {
  try {
    const p = path.join(process.env.HOME, '.claude/phone_director/projects.json');
    const j = JSON.parse(fs.readFileSync(p, 'utf8')).projects || [];
    return (j.find((x) => x.cwd === CWD) || {}).skills || [];
  } catch { return []; }
})();
const skillDirs = skills.map((n) => path.join(SKILLS_DIR, n));

const TOOLS = [
  { type: 'function', function: { name: 'list_files', description: 'Liste les fichiers d\'un repertoire du projet.',
    parameters: { type: 'object', properties: { path: { type: 'string' } } } } },
  { type: 'function', function: { name: 'read_file', description: 'Lit un fichier du projet.',
    parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } },
  { type: 'function', function: { name: 'write_file', description: 'Ecrit (remplace) un fichier.',
    parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content'] } } },
  { type: 'function', function: { name: 'search', description: 'Cherche un motif dans le projet.',
    parameters: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string' } },
      required: ['pattern'] } } },
  { type: 'function', function: { name: 'run_command', description: 'Execute une commande shell dans le projet.',
    parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] } } },
];

/** Copie de `ollamaToolCalls` : un appel d'outil ecrit en TEXTE compte quand meme. */
function looseCalls(content) {
  const known = new Set(TOOLS.map((t) => t.function.name));
  const calls = [];
  const take = (raw) => { let j; try { j = JSON.parse(raw); } catch { return false; }
    if (!j || !known.has(j.name)) return false;
    calls.push({ function: { name: j.name, arguments: j.arguments || j.parameters || {} } }); return true; };
  let rest = String(content || '').replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/<tool_call>([\s\S]*?)<\/tool_call>/g, (m, j) => (take(j.trim()) ? '' : m));
  const whole = rest.trim();
  if (whole.startsWith('{') && whole.endsWith('}') && take(whole)) return { calls, text: '' };
  if (whole.includes('\n')) {
    const keep = whole.split('\n').filter((l) => { const t = l.trim();
      return !(t.startsWith('{') && t.endsWith('}') && take(t)); });
    if (calls.length) return { calls, text: keep.join('\n').trim() };
  }
  return { calls, text: rest.trim() };
}

function sig(c) {
  const fn = c.function || {};
  let a = fn.arguments || {};
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = { raw: a }; } }
  return `${fn.name}(${Object.keys(a).sort().map((k) => `${k}=${String(a[k]).slice(0, 70)}`).join(',')})`;
}

/** = `resolvePath` : rattrape le chemin d'une fiche de skill, relatif comme absolu. */
function resolve(p) {
  const raw = String(p || '.').replace(/^~/, process.env.HOME);
  const here = path.isAbsolute(raw) ? raw : path.join(CWD, raw);
  if (fs.existsSync(here)) return here;
  const rel = path.isAbsolute(raw) ? path.basename(raw) : raw;
  for (const d of skillDirs) {
    for (const cand of [path.join(d, rel), path.join(d, 'references', path.basename(raw))])
      if (fs.existsSync(cand)) return cand;
  }
  return here;
}

const fiches = () => {
  const l = [];
  for (const d of skillDirs) {
    try { for (const x of fs.readdirSync(path.join(d, 'references'))) l.push(path.join(d, 'references', x)); } catch {}
  }
  return l;
};

function exec(name, args) {
  try {
    if (name === 'list_files') {
      const dir = resolve(args.path || '.');
      const items = fs.readdirSync(dir, { withFileTypes: true })
        .filter((d) => !d.name.startsWith('.')).slice(0, 200)
        .map((d) => (d.isDirectory() ? d.name + '/' : d.name));
      if (!items.length) {
        return skillDirs.length
          ? `(dossier vide)\nLa reponse n'est donc pas la. Les skills de ce projet sont dans :\n`
            + skillDirs.map((d) => `- ${d}`).join('\n')
            + `\nListe-les ou cherche dedans avant de conclure a une absence.`
          : '(dossier vide)';
      }
      return items.join('\n');
    }
    if (name === 'read_file') {
      const f = resolve(args.path);
      if (!fs.existsSync(f)) {
        const l = fiches();
        return `erreur : ${f} n'existe pas.` + (l.length ? `\nFichiers que tu peux lire :\n${l.join('\n')}` : '');
      }
      const body = fs.readFileSync(f, 'utf8').slice(0, 20000);
      return f === args.path ? body : `(lu depuis ${f}, pas ${args.path})\n${body}`;
    }
    if (name === 'write_file') {
      const f = resolve(args.path);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, String(args.content == null ? '' : args.content));
      return `ecrit : ${f}`;
    }
    if (name === 'run_command') {
      const r = spawnSync('/bin/bash', ['-lc', String(args.command || '')],
        { cwd: CWD, encoding: 'utf8', timeout: 60000 });
      return `code ${r.status}\n${((r.stdout || '') + (r.stderr || '')) || '(aucune sortie)'}`.slice(0, 8000);
    }
    if (name === 'search') {
      let pat = String(args.pattern || '');
      let dir = resolve(args.path || '.');
      if (fs.existsSync(pat)) { dir = pat; pat = ''; }   // arguments intervertis
      const r = spawnSync('grep', ['-rn', '--exclude-dir=.git', '--exclude-dir=node_modules',
        '-m', '40', pat, dir], { encoding: 'utf8', timeout: 20000 });
      return (r.stdout || r.stderr || '(aucun resultat)').slice(0, 8000);
    }
  } catch (e) { return `erreur : ${e.message}`; }
  return 'outil inconnu';
}

// `http.request` et non `fetch` : fetch coupe a 300 s sans en-tetes (undici), et un
// tour de reflexion met plus que ca avant son premier jeton. Meme raison que dans
// `chatOnce` cote serveur.
function chatOnce(sys, chat, withTools, extra) {
  const payload = JSON.stringify({ model: MODEL, stream: true, options: { num_ctx: CTX },
    ...(withTools ? { tools: TOOLS } : {}),
    messages: [{ role: 'system', content: sys }, ...chat, ...(extra || [])] });
  const u = new URL(`${HOST}/api/chat`);
  const out = { content: '', thinking: '', tool_calls: [] };
  return new Promise((ok, ko) => {
    const req = require('http').request({ hostname: u.hostname, port: u.port, path: u.pathname,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
    }, (res) => {
      if (res.statusCode !== 200) { let e = ''; res.on('data', (c) => { e += c; });
        res.on('end', () => ko(new Error(`${res.statusCode} ${e.slice(0, 300)}`))); return; }
      res.setEncoding('utf8');
      let buf = '';
      res.on('data', (chunk) => {
        buf += chunk;
        let nl;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (!line) continue;
          let j; try { j = JSON.parse(line); } catch { continue; }
          const m = j.message || {};
          if (m.content) out.content += m.content;
          if (m.thinking) out.thinking += m.thinking;
          if (m.tool_calls) out.tool_calls.push(...m.tool_calls);
        }
      });
      res.on('end', () => ok(out));
      res.on('error', ko);
    });
    req.setTimeout(0);
    req.on('error', ko);
    req.end(payload);
  });
}

/** = `ollamaSkillPrompt` : ce qui tient passe, le reste est annonce avec son chemin. */
function skillPrompt() {
  const out = [];
  let left = BUDGET;
  for (const name of skills) {
    const dir = path.join(SKILLS_DIR, name);
    const file = path.join(dir, 'SKILL.md');
    let body;
    try { body = fs.readFileSync(file, 'utf8'); } catch { continue; }
    body = body.replace(/^---\n[\s\S]*?\n---\n/, '').trim()
      .replace(/(^|[^\w/.-])references\/([\w.-]+\.md)/g, (_m, pre, f) => pre + path.join(dir, 'references', f));
    let refs = [];
    try {
      refs = fs.readdirSync(path.join(dir, 'references')).filter((f) => f.endsWith('.md'))
        .map((f) => path.join(dir, 'references', f));
    } catch {}
    const ou = `\n\nCe skill vit dans ${dir} : les chemins qu'il cite en relatif partent de LA.`
      + (refs.length ? `\nFiches, a lire avec read_file :\n${refs.map((r) => '- ' + r).join('\n')}` : '');
    if (body.length <= left) { left -= body.length; out.push(`# Contexte impose — skill "${name}"\n\n${body}${ou}`); }
    else {
      out.push(`# Contexte impose — skill "${name}" (DEBUT seulement)\n\n${body.slice(0, left).trim()}\n\n`
        + `[coupe ici] La suite est dans ${file} : lis-le avec read_file.${ou}`);
      left = 0;
    }
  }
  return out.join('\n\n');
}

// Le `role` de `ollamaSystemPrompt`, a reporter ici quand il change cote serveur.
const ROLE = [
  '# Ton role', '',
  'Tu es un agent de developpement local, sans acces internet. Tu reponds en francais.',
  `Dossier de travail : ${CWD}. Les chemins relatifs partent de la.`,
  skills.length ? `Skills charges (tu les AS) : ${skills.map((n) => `${n} → ${path.join(SKILLS_DIR, n)}`).join(', ')}.`
    : 'Aucun skill charge pour ce projet.',
  'Tu disposes d\'outils (list_files, read_file, write_file, search, run_command) :',
  'appelle-les au lieu de deviner le contenu d\'un fichier ou le resultat d\'une commande.',
  'Tu n\'ecris jamais toi-meme une sortie d\'outil : elle t\'est rendue, ou elle n\'existe pas.',
  'Un nom, un chemin, un nombre que tu n\'as pas lu dans une sortie ne se donne pas.',
  'COMPTER : ne donne jamais un total seul. Enumere d\'abord les elements un par un,',
  'puis compte ta propre liste.',
  'Reponds a la DERNIERE consigne, pas a une precedente de la conversation.',
  'Ta matiere n\'est pas toute dans le dossier de travail : le dossier d\'un skill charge',
  'en fait partie. Un projet vide ne veut pas dire « ca n\'existe pas ».',
  'CHEMIN : ne donne jamais un chemin sans l\'avoir vu exister ("ls" ou read_file).',
  'Un chemin lu dans une fiche se recopie ENTIER, sans raccourci.',
  'Si deux fichiers se disputent le meme role (x/ et x_old/), prends le COURANT et dis',
  'lequel tu ecartes.',
  'CODE : write_file remplace le fichier ENTIER — relis-le d\'abord et recopie ce que tu',
  'gardes. Apres du Python, lance "python3 -m py_compile <f>" ; du JavaScript,',
  '"node --check <f>". Puis EXECUTE ce que tu viens d\'ecrire et montre la sortie.',
  'Ne raconte pas ce que tu vas faire : fais-le, puis donne le resultat.',
  'Tes reponses sont lues sur un telephone : quelques lignes, pas de preambule.',
].join('\n');

(async () => {
  const sys = [skillPrompt(), ROLE].filter(Boolean).join('\n\n');
  const chat = [{ role: 'user', content: Q }];
  const done = new Map();
  let reply = '', looped = false, steps = 0, execs = 0, think = 0;
  const t0 = Date.now();
  console.log(`### ${MODEL} · ctx ${CTX} · ${CWD}`);
  console.log(`### skills : ${skills.join(', ') || '(aucun)'}`);
  console.log(`### Q : ${Q}\n`);

  for (let step = 0; step < 12; step++) {
    steps++;
    const msg = await chatOnce(sys, chat, true);
    if (msg.thinking) think += msg.thinking.length;
    const loose = looseCalls(msg.content || '');
    const calls = (msg.tool_calls || []).concat(loose.calls);
    chat.push({ role: 'assistant', content: loose.calls.length ? loose.text : (msg.content || ''), tool_calls: calls });
    if (loose.text) reply = loose.text;
    if (!calls.length) break;
    for (const c of calls) {
      const s = sig(c);
      // meme regle que le serveur : on ne rejoue pas une LECTURE deja faite, mais une
      // commande et une ecriture changent le monde — leur resultat n'est pas le meme.
      const skip = done.has(s) && !/^(run_command|write_file)\b/.test(s);
      console.log(`  → ${s}${skip ? '   [DEJA FAIT]' : ''}`);
      if (skip) { looped = true;
        chat.push({ role: 'tool', content: 'Tu as DEJA fait cet appel a ce tour. Reponds maintenant.' });
        continue; }
      execs++; done.set(s, true);
      let a = c.function.arguments; if (typeof a === 'string') a = JSON.parse(a);
      const out = exec(c.function.name, a);
      console.log(`     ↳ ${out.split('\n')[0].slice(0, 90)}`);
      chat.push({ role: 'tool', content: out.slice(0, 8000) });
    }
    if (looped && done.size) break;
  }
  if (!reply) {
    const last = await chatOnce(sys, chat, false,
      [{ role: 'user', content: 'Assez d\'outils. Reponds maintenant, en quelques lignes.' }]);
    reply = looseCalls(last.content || '').text || (last.content || '').trim();
  }
  console.log(`\n### ${steps} tours · ${execs} outils · ${think} car. de reflexion · `
    + `${((Date.now() - t0) / 1000).toFixed(0)}s`);
  console.log(`### reponse :\n${reply || '(RIEN)'}`);
})();
