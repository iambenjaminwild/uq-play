/**
 * Bundle size budget — keeps the phone-join page lean on party cellular.
 * Reads apps/controller/dist/assets after `npm run build`; fails when a
 * chunk exceeds its budget. Budgets are gzip bytes (what the wire pays).
 *
 *   entry JS  (index-*.js)           — the join page; keep it small
 *   stage JS  (StageController-*.js) — lazy; prefetched on preview-found
 *   demo JS   (demo-*.js)            — lazy; only on the demo tap
 *   CSS       (index-/StageController-*.css)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const dir = join(fileURLToPath(import.meta.url), '../../apps/controller/dist/assets');

const BUDGETS = [
  { match: /^index-.*\.js$/, label: 'entry JS', kb: 110 },
  { match: /^StageController-.*\.js$/, label: 'stage JS (lazy)', kb: 58 },
  { match: /^StageScreens-.*\.js$/, label: 'stage screens JS (lazy)', kb: 25 },
  { match: /^demo-.*\.js$/, label: 'demo JS (lazy)', kb: 10 },
  { match: /^index-.*\.css$/, label: 'entry CSS', kb: 22 },
  { match: /^StageController-.*\.css$/, label: 'stage CSS (lazy)', kb: 24 },
];

let fail = false;
const seen = new Set();
for (const file of readdirSync(dir)) {
  const b = BUDGETS.find(x => x.match.test(file));
  if (!b) continue;
  seen.add(b.label);
  const gz = gzipSync(readFileSync(join(dir, file))).length / 1024;
  const ok = gz <= b.kb;
  if (!ok) fail = true;
  console.log(`${ok ? ' ✓' : ' ✗'} ${b.label.padEnd(22)} ${gz.toFixed(1)} KB gz (budget ${b.kb} KB) — ${file}`);
}
for (const b of BUDGETS) if (!seen.has(b.label)) {
  fail = true;
  console.log(` ✗ ${b.label} — no matching asset in dist/ (chunk renamed or not built)`);
}
if (fail) { console.error('\nsize budget exceeded — shrink the chunk or raise the budget deliberately'); process.exit(1); }
