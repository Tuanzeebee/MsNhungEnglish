// SessionStart: print repo state as context for Claude. Never fails the session.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const run = (cmd, args, timeout = 4000) => {
  const r = spawnSync(cmd, args, { cwd: projectDir, encoding: 'utf8', timeout });
  return r.status === 0 ? r.stdout.trim() : null;
};

const lines = ['## Repo state (from .claude/hooks/session-context.mjs)'];
const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
const changed = run('git', ['status', '--porcelain']);
lines.push(`- Git branch: ${branch ?? 'unknown (no commits yet?)'}`);
lines.push(`- Uncommitted files: ${changed ? changed.split('\n').length : 0}`);

if (run('docker', ['info', '--format', '{{.ServerVersion}}'], 3000)) {
  const ps = run('docker', ['compose', 'ps', '--format', '{{.Service}}: {{.State}}'], 5000);
  lines.push(`- docker compose: ${ps ? ps.split('\n').join(', ') : 'no services running'}`);
} else {
  lines.push('- Docker: not running');
}

try {
  const progress = readFileSync(path.join(projectDir, 'docs/progress.md'), 'utf8');
  const next = progress.split('\n').find((l) => /^\s*- \[ \] Phase/.test(l));
  lines.push(
    `- Current phase: ${next ? next.replace(/^\s*- \[ \]\s*/, '') : 'all phases done'} (docs/progress.md)`,
  );
} catch {
  lines.push('- docs/progress.md not found');
}
console.log(lines.join('\n'));
