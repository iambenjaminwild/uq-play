/** Writes worker/src/version.ts from the controller's package.json + git SHA
 *  so /api/health reports what's actually deployed. */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'apps/controller/package.json'), 'utf8'));
const commit = (() => {
  try { return execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim(); }
  catch { return 'dev'; }
})();

fs.writeFileSync(path.join(root, 'worker/src/version.ts'),
  `/** Regenerated at deploy time by scripts/gen-version.mjs — 'dev' in trees. */\n` +
  `export const APP_VERSION = '${pkg.version}';\n` +
  `export const APP_COMMIT = '${commit}';\n`);
console.log(`version.ts → ${pkg.version} · ${commit}`);
