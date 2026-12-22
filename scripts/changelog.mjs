/** Regenerates CHANGELOG.md from git history — one section per v* tag with
 *  the tag's commits (same noise filter as the What's new page). Run by the
 *  release workflow on every tag push; safe to run by hand. */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'CHANGELOG.md');

const git = (args) => {
  try { return execSync(`git ${args}`, { cwd: root }).toString().trim(); }
  catch { return ''; }
};

const keep = (s) =>
  !/^(merge\b|bump|wip\b|fixup|squash|v\d+\.\d+|build\(deps)/i.test(s) && s.length > 8;

const tags = git(`tag --list 'v*' --sort=-creatordate`).split('\n').filter(Boolean);
let md = `# Changelog\n\nGenerated from commit history by \`scripts/changelog.mjs\` (release workflow).\n\n`;

if (!tags.length) {
  const commits = git(`log --format=%s --no-merges`).split('\n').filter(keep);
  md += `## Unreleased\n\n` + commits.map((c) => `- ${c}`).join('\n') + '\n';
} else {
  for (let i = 0; i < tags.length; i++) {
    // newest tag covers commits since the tag before it; an "unreleased"
    // section above it catches commits merged after the latest tag
    if (i === 0) {
      const since = git(`log ${tags[0]}..HEAD --format=%s --no-merges`).split('\n').filter(keep);
      if (since.length) md += `## Unreleased\n\n` + since.map((c) => `- ${c}`).join('\n') + '\n\n';
    }
    const range = tags[i + 1] ? `${tags[i + 1]}..${tags[i]}` : tags[i];
    const commits = git(`log ${range} --format=%s --no-merges`)
      .split('\n').filter(keep).slice(0, 50);
    const date = git(`log -1 ${tags[i]} --format=%cs`) || '';
    if (commits.length) md += `## ${tags[i]}${date ? ` — ${date}` : ''}\n\n` + commits.map((c) => `- ${c}`).join('\n') + '\n\n';
  }
}

fs.writeFileSync(out, md.trimEnd() + '\n');
console.log(`CHANGELOG.md → ${tags.length || 1} section(s)`);
