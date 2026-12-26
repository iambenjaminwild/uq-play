/** Writes apps/controller/src/generated/whatsnew.ts — commit subjects grouped
 *  by release tag — so the menu's "What's new" page can show real release
 *  notes. Regenerated at build time; falls back to recent history when the
 *  checkout has no tags (shallow CI clones). */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'apps/controller/src/generated/whatsnew.ts');

const git = (args) => {
  try { return execSync(`git ${args}`, { cwd: root }).toString().trim(); }
  catch { return ''; }
};

// drop noise: version bumps, merge PRs, dependabot, one-word chore messages
const keep = (s) =>
  !/^(merge\b|bump|wip\b|fixup|squash|v\d+\.\d+|build\(deps)/i.test(s) && s.length > 8;

const MAX_VERSIONS = 3;
const MAX_PER_VERSION = 15;

/** Release notes for a tag: prefer the annotated tag body's bullet list —
 *  real release notes written at tag time (`git tag -a v… -m … -m "- item"`).
 *  Falls back to filtered commit subjects for lightweight tags. */
const tagNotes = (tag) => {
  const body = git(`for-each-ref refs/tags/${tag} --format='%(contents)'`);
  const lines = body.split('\n')
    .map(l => l.trim())
    .filter(l => /^[-*•]\s+/.test(l))
    .map(l => l.replace(/^[-*•]\s+/, '').trim())
    .filter(keep);
  return lines.slice(0, MAX_PER_VERSION);
};

let releases = [];
const tags = git(`tag --list 'v*' --sort=-creatordate`).split('\n').filter(Boolean);
for (let i = 0; i < Math.min(tags.length, MAX_VERSIONS); i++) {
  // first section = the build you're running: last-but-one tag..HEAD so
  // commits merged after the latest tag still show up
  const range = i === 0
    ? (tags[1] ? `${tags[1]}..HEAD` : 'HEAD~20..HEAD')
    : (tags[i + 1] ? `${tags[i + 1]}..${tags[i]}` : `${tags[i]}~20..${tags[i]}`);
  const commits = tagNotes(tags[i]).length ? tagNotes(tags[i])
    : git(`log ${range} --format=%s --no-merges`)
      .split('\n').filter(keep).slice(0, MAX_PER_VERSION);
  if (commits.length) releases.push({ version: tags[i], commits });
}
if (!releases.length) {
  const commits = git(`log -15 --format=%s --no-merges`).split('\n').filter(keep);
  releases = commits.length ? [{ version: 'dev', commits }] : [{ version: 'dev', commits: ['Initial build'] }];
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out,
  `/** Generated at build time by scripts/gen-changelog.mjs — do not edit. */\n` +
  `export const WHATS_NEW: { version: string; commits: string[] }[] = ${JSON.stringify(releases, null, 2)};\n`);
console.log(`whatsnew.ts → ${releases.length} release(s), latest ${releases[0].version}`);
