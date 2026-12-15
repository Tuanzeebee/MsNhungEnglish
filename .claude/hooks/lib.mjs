// Shared helpers for hook scripts. Hooks receive one JSON object on stdin.
export async function readInput() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

// Normalise a path for matching: forward slashes, lower case (Windows paths are case-insensitive).
export const norm = (p) =>
  String(p ?? '')
    .replace(/\\/g, '/')
    .toLowerCase();

export function block(reason) {
  process.stderr.write(`[hook] Blocked: ${reason}\n`);
  process.exit(2);
}
