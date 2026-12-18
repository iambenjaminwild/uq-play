/**
 * Join-screen rules: name validation + the code-alphabet/length regexes
 * (CODE_RE, CODE_PATH_RE) that must never hard-code the code length.
 */
import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, CODE_LENGTH, CODE_PATH_RE, CODE_RE } from '@uq-play/protocol';
import { cleanName, NAME_MAX, nameOk } from '../src/lib/nameRules';

describe('name rules', () => {
  it('trims + collapses whitespace', () => {
    expect(cleanName('  Ben   Wild ')).toBe('Ben Wild');
    expect(cleanName('a\tb\nc')).toBe('a b c');
  });
  it('accepts 1–16 chars', () => {
    expect(nameOk('B')).toBe(true);
    expect(nameOk('x'.repeat(16))).toBe(true);
    expect(nameOk('x'.repeat(17))).toBe(false);
  });
  it('rejects empty / whitespace-only', () => {
    expect(nameOk('')).toBe(false);
    expect(nameOk('   ')).toBe(false);
  });
  it('NAME_MAX matches the 16-char contract', () => {
    expect(NAME_MAX).toBe(16);
  });
});

describe('code regexes', () => {
  it('CODE_RE matches exactly CODE_LENGTH alphabet chars', () => {
    const good = CODE_ALPHABET.slice(0, CODE_LENGTH);
    expect(CODE_RE.test(good)).toBe(true);
    expect(CODE_RE.test(good.slice(0, -1))).toBe(false);           // too short
    expect(CODE_RE.test(good + CODE_ALPHABET[0])).toBe(false);     // too long
  });
  it('rejects characters outside the alphabet', () => {
    const bad = '0'.repeat(CODE_LENGTH);   // 0 is excluded (ambiguous)
    expect(CODE_RE.test(bad)).toBe(CODE_ALPHABET.includes('0'));
  });
  it('CODE_PATH_RE matches /<CODE> deep links and nothing else', () => {
    const good = `/${CODE_ALPHABET.slice(0, CODE_LENGTH)}`;
    expect(CODE_PATH_RE.test(good)).toBe(true);
    expect(CODE_PATH_RE.test('/')).toBe(false);
    expect(CODE_PATH_RE.test(`${good}x`)).toBe(false);
    expect(CODE_PATH_RE.test('/admin')).toBe(false);
  });
});
