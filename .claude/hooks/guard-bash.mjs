// PreToolUse (Bash): refuse destructive commands.
import { readInput, block } from './lib.mjs';

const input = await readInput();
const cmd = String(input.tool_input?.command ?? '');
if (!cmd.trim()) process.exit(0);

// Split into simple commands so `cd x && rm -rf /` is caught.
const segments = cmd
  .split(/&&|\|\||[;&|\n]/)
  .map((s) => s.trim())
  .filter(Boolean);

const DANGEROUS_RM_TARGETS =
  /^(?:\/|\/\*|~|~\/|~\/\*|\$home|\$home\/|\$home\/\*|"\$home"|\$\{home\}|[a-z]:[\\/]?\*?|[a-z]:[\\/]users[\\/][^\\/]+[\\/]?)$/i;

for (const seg of segments) {
  const tokens = seg.replace(/^sudo\s+/, '').split(/\s+/);
  if (tokens[0] === 'rm') {
    const flags = tokens.filter((t) => t.startsWith('-')).join(' ');
    const recursive = /(^|\s)-[a-z]*r|--recursive/i.test(flags);
    const force = /(^|\s)-[a-z]*f|--force/i.test(flags);
    const targets = tokens
      .slice(1)
      .filter((t) => !t.startsWith('-'))
      .map((t) => t.replace(/^['"]|['"]$/g, ''));
    if (recursive && force && targets.some((t) => DANGEROUS_RM_TARGETS.test(t))) {
      block(`"${seg}" would wipe the filesystem root or home directory.`);
    }
  }
}

const rules = [
  [/\bgit\s+(?:-\S+\s+(?:\S+\s+)?)*push\b/, 'git push is not allowed: the user pushes manually.'],
  [/(^|\s)--force(?:-with-lease)?(?=\s|=|$)/, '--force flags are not allowed.'],
  [
    /\bdocker\s+system\s+prune\b[^;&|\n]*\s(?:-a|--all|-[a-z]*a[a-z]*)\b/i,
    'docker system prune -a deletes every image and volume on the machine.',
  ],
  [/\bdrop\s+database\b/i, 'DROP DATABASE is not allowed.'],
  [/\bgoose\b[^;&|\n]*\breset\b/, 'goose reset rolls back every migration.'],
  [
    /\bmigrate\s+reset\b/,
    'migrate reset rolls back every migration. Ask the user to run `make reset-db` themselves.',
  ],
];
for (const [re, reason] of rules) if (re.test(cmd)) block(reason);
process.exit(0);
