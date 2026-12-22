/**
 * Every t()/tr() call site must name a key that exists in the English
 * dictionary — a typo'd key would otherwise ship as a raw "some.key" string.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { en } from '../src/i18n/en';
import { t } from '../src/i18n';

const SRC = join(__dirname, '..', 'src');

function* walk(dir: string): Generator<string> {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.tsx?$/.test(f)) yield p;
  }
}

const used = new Map<string, string[]>();
for (const file of walk(SRC)) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/\b(?:t|tr)\(\s*'([a-z0-9._-]+)'/g)) {
    const arr = used.get(m[1]) ?? [];
    arr.push(file.replace(SRC, ''));
    used.set(m[1], arr);
  }
}

describe('i18n key coverage', () => {
  it('every t() call uses a dictionary key', () => {
    const missing = [...used.keys()].filter(k => !(k in en));
    expect(missing, missing.map(k => `${k} (in ${used.get(k)!.join(', ')})`).join('\n')).toEqual([]);
  });

  it('falls back for an unknown key', () => {
    expect(t('nope.nope' as never)).toBe('nope.nope');
  });

  it('interpolates {vars}', () => {
    expect(t('join.found', { name: 'Ben' })).toBe('Joining Ben’s Stage');
  });
});
