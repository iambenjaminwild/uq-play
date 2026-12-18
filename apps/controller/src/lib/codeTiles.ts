import { CODE_ALPHABET, CODE_LENGTH } from '@uq-play/protocol';

export function cleanCode(v: string): string[] {
  return v.toUpperCase().split('').filter(ch => CODE_ALPHABET.includes(ch)).slice(0, CODE_LENGTH);
}

/**
 * Apply raw input from tile `index`. Returns the new tile array and which tile
 * (or name field → null) should receive focus.
 *
 * Filled-tile edge case: when a tile already shows a char and the input value
 * starts with it, the freshly typed chars come AFTER the old value — without
 * stripping, a correction on the LAST tile silently swallowed the letter
 * (i + k < CODE_LENGTH dropped the extra char).
 */
export function applyTileInput(
  tiles: string[],
  index: number,
  rawValue: string,
): { tiles: string[]; focusIndex: number | null } {
  const prevChar = tiles[index] ?? '';
  let raw = rawValue;
  if (prevChar && raw.length > 1 && raw.startsWith(prevChar)) raw = raw.slice(prevChar.length);

  const chars = cleanCode(raw);
  if (!chars.length) {
    const next = [...tiles];
    next[index] = '';
    return { tiles: next, focusIndex: index };
  }
  const next = [...tiles];
  for (let k = 0; k < chars.length && index + k < CODE_LENGTH; k++) next[index + k] = chars[k]!;
  const focusIndex = index + chars.length >= CODE_LENGTH ? null : index + chars.length;
  return { tiles: next, focusIndex };
}
