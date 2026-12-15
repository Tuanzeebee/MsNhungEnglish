// PreToolUse (Edit|Write|MultiEdit): refuse to touch secrets and the approved legacy HTML.
import { readInput, norm, block } from './lib.mjs';

const input = await readInput();
const file = norm(input.tool_input?.file_path ?? input.tool_input?.notebook_path);
if (!file) process.exit(0);

const parts = file.split('/');
const base = parts.at(-1);

if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) {
  block(`${base} holds real secrets. Edit .env.example instead and let the user copy values.`);
}
if (base.endsWith('.pem') || base.endsWith('.key')) block(`${base} looks like a private key.`);
if (parts.includes('secrets')) block('files under secrets/ are off-limits.');
if (parts.includes('legacy-html')) {
  block(
    'legacy-html/ is the approved design reference and must not be modified. Port it into apps/web instead.',
  );
}
process.exit(0);
