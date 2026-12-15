// Runs every hook with sample stdin JSON and checks the exit code. Usage: node .claude/hooks/test/run.mjs
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const hooksDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectDir = path.resolve(hooksDir, '..', '..');
const env = { ...process.env, CLAUDE_PROJECT_DIR: projectDir };

const runHook = (hook, payload) =>
  spawnSync(process.execPath, [path.join(hooksDir, hook)], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env,
    timeout: 20000,
  });

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
  if (!ok) failed++;
};
const expectExit = (hook, name, payload, code) => {
  const r = runHook(hook, payload);
  check(`${hook}: ${name} -> exit ${code}`, r.status === code, `got ${r.status} ${r.stderr}`);
};

// ---- guard-files ----
const edit = (file_path) => ({ tool_name: 'Edit', tool_input: { file_path } });
expectExit('guard-files.mjs', 'blocks .env', edit('/repo/.env'), 2);
expectExit('guard-files.mjs', 'blocks nested .env', edit('/repo/apps/api/.env'), 2);
expectExit('guard-files.mjs', 'blocks .env.local', edit('/repo/apps/web/.env.local'), 2);
expectExit('guard-files.mjs', 'allows .env.example', edit('/repo/.env.example'), 0);
expectExit('guard-files.mjs', 'blocks *.pem', edit('/repo/certs/server.pem'), 2);
expectExit('guard-files.mjs', 'blocks *.key', edit('/repo/tls.key'), 2);
expectExit('guard-files.mjs', 'blocks secrets/', edit('/repo/secrets/token.txt'), 2);
expectExit(
  'guard-files.mjs',
  'blocks legacy-html (posix)',
  edit('/repo/legacy-html/index.html'),
  2,
);
expectExit(
  'guard-files.mjs',
  'blocks legacy-html (windows path)',
  edit('D:\\Repo\\Legacy-HTML\\assets\\js\\data.js'),
  2,
);
expectExit(
  'guard-files.mjs',
  'allows normal source file',
  edit('D:\\repo\\apps\\web\\app\\page.tsx'),
  0,
);
expectExit('guard-files.mjs', 'allows file named keys.ts', edit('/repo/apps/web/lib/keys.ts'), 0);
expectExit('guard-files.mjs', 'empty input', {}, 0);

// ---- guard-bash ----
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
for (const c of [
  'rm -rf /',
  'rm -rf ~',
  'rm -fr $HOME',
  'cd x && rm -r -f /*',
  'sudo rm -rf /',
  'rm --recursive --force ~/',
  'rm -rf C:\\',
  'rm -rf "$HOME"',
]) {
  expectExit('guard-bash.mjs', `blocks "${c}"`, bash(c), 2);
}
for (const c of [
  'git push',
  'git push origin main',
  'git -C apps push',
  'git commit -m x --force',
  'git push --force-with-lease',
  'docker system prune -a',
  'docker system prune --all -f',
  'psql -c "drop database msnhung"',
  'goose postgres "$DATABASE_URL" reset',
  'go run ./cmd/api migrate reset',
]) {
  expectExit('guard-bash.mjs', `blocks "${c}"`, bash(c), 2);
}
for (const c of [
  'rm -rf node_modules',
  'rm -rf ./apps/web/.next',
  'git status',
  'git commit -m "chore: push notes"',
  'docker system prune',
  'make test',
  'go test ./...',
  'pnpm install',
]) {
  expectExit('guard-bash.mjs', `allows "${c}"`, bash(c), 0);
}

// ---- format ----
const tmp = mkdtempSync(path.join(projectDir, '.hooks-test-'));
try {
  const json = path.join(tmp, 'sample.json');
  writeFileSync(json, '{"a":1,"b":[1,2,3]}');
  expectExit('format.mjs', 'formats json', edit(json), 0);
  check(
    'format.mjs: json is prettier-formatted',
    readFileSync(json, 'utf8') === '{ "a": 1, "b": [1, 2, 3] }\n',
    JSON.stringify(readFileSync(json, 'utf8')),
  );

  const go = path.join(tmp, 'main.go');
  writeFileSync(go, 'package main\nfunc main(){\nprintln("hi")\n}\n');
  expectExit('format.mjs', 'formats go', edit(go), 0);
  check(
    'format.mjs: go file is gofmt-formatted',
    readFileSync(go, 'utf8').includes('func main() {\n\tprintln("hi")\n}'),
    readFileSync(go, 'utf8'),
  );

  const broken = path.join(tmp, 'broken.ts');
  writeFileSync(broken, 'const = ;');
  expectExit('format.mjs', 'syntax error only warns', edit(broken), 0);
  expectExit('format.mjs', 'missing file only warns', edit(path.join(tmp, 'nope.ts')), 0);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// ---- session-context ----
const ctx = runHook('session-context.mjs', { hook_event_name: 'SessionStart' });
check('session-context.mjs: exit 0', ctx.status === 0, ctx.stderr);
check(
  'session-context.mjs: prints branch and phase',
  /Git branch/.test(ctx.stdout) && /phase/i.test(ctx.stdout),
  ctx.stdout,
);

console.log(failed ? `\n${failed} check(s) failed` : '\nAll hook checks passed');
process.exit(failed ? 1 : 0);
