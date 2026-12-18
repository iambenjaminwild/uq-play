import { describe, expect, it } from 'vitest';
import { CODE_LENGTH } from '@uq-play/protocol';
import { applyTileInput, cleanCode } from '../src/lib/codeTiles';

const empty = () => Array.from({ length: CODE_LENGTH }, () => '');

describe('applyTileInput', () => {
  it('types a letter into an empty tile and focuses the next', () => {
    const r = applyTileInput(empty(), 0, 'a');
    expect(r.tiles).toEqual(['A', '', '', '']);
    expect(r.focusIndex).toBe(1);
  });

  it('moves to the name field (null) after the last letter', () => {
    const r = applyTileInput(['A', 'B', 'C', ''], 3, 'D');
    expect(r.tiles).toEqual(['A', 'B', 'C', 'D']);
    expect(r.focusIndex).toBeNull();
  });

  it('pastes a full code across tiles', () => {
    const r = applyTileInput(empty(), 0, '2x8q');
    expect(r.tiles).toEqual(['2', 'X', '8', 'Q']);
    expect(r.focusIndex).toBeNull();
  });

  it('replaces the char when typing into a filled LAST tile (the reported bug)', () => {
    const r = applyTileInput(['A', 'B', 'C', 'P'], 3, 'PK');
    expect(r.tiles).toEqual(['A', 'B', 'C', 'K']);
    expect(r.focusIndex).toBeNull();
  });

  it('fills forward when typing into a filled middle tile', () => {
    const r = applyTileInput(['A', 'B', '', ''], 0, 'AX');
    expect(r.tiles).toEqual(['X', 'B', '', '']);
    expect(r.focusIndex).toBe(1);
  });

  it('clears the tile when input becomes invalid/empty', () => {
    const r = applyTileInput(['A', 'B', 'C', ''], 2, '');
    expect(r.tiles).toEqual(['A', 'B', '', '']);
    expect(r.focusIndex).toBe(2);
  });

  it('rejects chars outside the alphabet (I, L, O, 0, 1)', () => {
    expect(cleanCode('ILO01')).toEqual([]);
    const r = applyTileInput(empty(), 0, 'I');
    expect(r.tiles).toEqual(['', '', '', '']);
  });
});
