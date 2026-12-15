// PostToolUse (Edit|Write|MultiEdit): format the edited file. Never blocks: failures are warnings.
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readInput } from './lib.mjs';

const input = await readInput();
const file = input.tool_input?.file_path;
if (!file) process.exit(0);

const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const ext = path.extname(file).toLowerCase();
const warn = (msg) => process.stderr.write(`[format] warning: ${msg}\n`);

try {
  if (ext === '.go') {
    const tool = spawnSync('goimports', ['-w', file], { encoding: 'utf8' });
    if (tool.error || tool.status !== 0) {
      const gofmt = spawnSync('gofmt', ['-w', file], { encoding: 'utf8' });
      if (gofmt.error) warn(`gofmt not found (${gofmt.error.message})`);
      else if (gofmt.status !== 0) warn(gofmt.stderr.trim());
    }
  } else if (['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css', '.md'].includes(ext)) {
    // Use the workspace's prettier through its Node API (spawning prettier.cmd is fragile on Windows).
    const require = createRequire(path.join(projectDir, 'package.json'));
    const mod = await import(pathToFileURL(require.resolve('prettier')).href);
    const prettier = mod.default ?? mod;
    const info = await prettier.getFileInfo(file, {
      ignorePath: path.join(projectDir, '.prettierignore'),
    });
    if (!info.ignored && info.inferredParser) {
      const source = await readFile(file, 'utf8');
      const options = (await prettier.resolveConfig(file)) ?? {};
      const output = await prettier.format(source, { ...options, filepath: file });
      if (output !== source) await writeFile(file, output);
    }
  }
} catch (err) {
  warn(`${path.basename(file)}: ${err.message.split('\n')[0]}`);
}
process.exit(0);
