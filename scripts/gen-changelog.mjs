/** Writes apps/controller/src/generated/whatsnew.ts from the committed
 *  CHANGELOG.md — the durable release-notes source. CI deploys run in
 *  shallow clones without tags, so git-based generation fell back to a
 *  bare 'dev' section; the committed file works everywhere and shows the
 *  full release history. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const changelog = path.join(root, 'CHANGELOG.md');
const out = path.join(root, 'apps/controller/src/generated/whatsnew.ts');

const releases = [];
if (fs.existsSync(changelog)) {
  let cur = null;
  for (const line of fs.readFileSync(changelog, 'utf8').split('\n')) {
    const head = line.match(/^##\s+(.+?)(?:\s+—\s+.+)?$/);
    if (head) {
      if (cur?.commits.length) releases.push(cur);
      cur = { version: head[1].trim(), commits: [] };
    } else if (cur && /^[-*•]\s+/.test(line.trim())) {
      cur.commits.push(line.trim().replace(/^[-*•]\s+/, ''));
    }
  }
  if (cur?.commits.length) releases.push(cur);
}
if (!releases.length) releases.push({ version: 'dev', commits: ['Initial build'] });

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out,
  `/** Generated at build time by scripts/gen-changelog.mjs — do not edit. */\n` +
  `export const WHATS_NEW: { version: string; commits: string[] }[] = ${JSON.stringify(releases, null, 2)};\n`);
console.log(`whatsnew.ts → ${releases.length} release(s), latest ${releases[0].version}`);
