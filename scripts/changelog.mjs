/** Regenerates CHANGELOG.md — one section per v* tag, newest first.
 *  Notes are resolved per tag in order:
 *    1. GitHub release body (rich notes attached to the release)
 *    2. annotated tag body bullet list
 *    3. filtered commit subjects in the tag range
 *  Run by the release workflow on every tag push; safe to run by hand.
 *  Needs `gh` auth for the release-body tier (skipped without it). */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'CHANGELOG.md');
const REPO = 'iambenjaminwild/uq-play';
const MAX_PER_VERSION = 30;

const git = (args) => {
  try { return execSync(`git ${args}`, { cwd: root }).toString().trim(); }
  catch { return ''; }
};
const gh = (args) => {
  try { return execSync(`gh ${args}`, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
  catch { return ''; }
};

// drop noise: version bumps, merge PRs, dependabot, generated-changelog commits
const keep = (s) =>
  !/^(merge\b|bump|wip\b|fixup|squash|v\d+\.\d+|build\(deps)|chore: bump version|changelog for v/i.test(s) && s.length > 8;

/** Bullet lines from a notes body (tag message or release body). */
const bullets = (body) =>
  body.split('\n')
    .map(l => l.trim())
    .filter(l => /^[-*•]\s+/.test(l))
    .map(l => l.replace(/^[-*•]\s+/, '').trim())
    .filter(keep)
    .slice(0, MAX_PER_VERSION);

const releaseNotes = (tag) =>
  bullets(gh(`release view ${tag} --repo ${REPO} --json body -q .body`));
const tagNotes = (tag) =>
  bullets(git(`for-each-ref refs/tags/${tag} --format='%(contents)'`));
const subjectNotes = (tag, prev) => {
  const range = prev ? `${prev}..${tag}` : `${tag}~20..${tag}`;
  return git(`log ${range} --format=%s --no-merges`)
    .split('\n').filter(keep).slice(0, MAX_PER_VERSION);
};

const tags = git(`tag --list 'v*' --sort=-version:refname`).split('\n').filter(Boolean);
let md = `# Changelog\n\nGenerated from release notes + commit history by \`scripts/changelog.mjs\` (release workflow).\n\n`;

if (!tags.length) {
  const commits = git(`log --format=%s --no-merges`).split('\n').filter(keep);
  md += `## Unreleased\n\n` + commits.map((c) => `- ${c}`).join('\n') + '\n';
} else {
  for (let i = 0; i < tags.length; i++) {
    if (i === 0) {
      const since = git(`log ${tags[0]}..HEAD --format=%s --no-merges`).split('\n').filter(keep);
      if (since.length) md += `## Unreleased\n\n` + since.map((c) => `- ${c}`).join('\n') + '\n\n';
    }
    const commits = releaseNotes(tags[i]).length ? releaseNotes(tags[i])
      : tagNotes(tags[i]).length ? tagNotes(tags[i])
      : subjectNotes(tags[i], tags[i + 1]);
    const date = git(`log -1 ${tags[i]} --format=%cs`) || '';
    if (commits.length) md += `## ${tags[i]}${date ? ` — ${date}` : ''}\n\n` + commits.map((c) => `- ${c}`).join('\n') + '\n\n';
  }
}

fs.writeFileSync(out, md.trimEnd() + '\n');
console.log(`CHANGELOG.md → ${tags.length || 1} section(s)`);
