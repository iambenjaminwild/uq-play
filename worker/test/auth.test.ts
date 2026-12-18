import { describe, expect, it } from 'vitest';
import { signHostToken, verifyHostToken, signPlayerToken, verifyPlayerToken } from '../src/auth';

const SECRET = 'test-secret';

describe('host tokens', () => {
  it('sign + verify round-trips', async () => {
    const exp = Date.now() + 60_000;
    const token = await signHostToken(SECRET, 'ABCDE', exp);
    expect(await verifyHostToken(SECRET, 'ABCDE', token)).toBe(true);
  });
  it('rejects a token for a different room', async () => {
    const token = await signHostToken(SECRET, 'ABCDE', Date.now() + 60_000);
    expect(await verifyHostToken(SECRET, 'FGHJK', token)).toBe(false);
  });
  it('rejects an expired token', async () => {
    const token = await signHostToken(SECRET, 'ABCDE', Date.now() - 1000);
    expect(await verifyHostToken(SECRET, 'ABCDE', token)).toBe(false);
  });
  it('rejects a token signed with another secret', async () => {
    const token = await signHostToken('other-secret', 'ABCDE', Date.now() + 60_000);
    expect(await verifyHostToken(SECRET, 'ABCDE', token)).toBe(false);
  });
  it('rejects garbage', async () => {
    expect(await verifyHostToken(SECRET, 'ABCDE', 'not-a-token')).toBe(false);
    expect(await verifyHostToken(SECRET, 'ABCDE', '')).toBe(false);
  });
});

describe('player tokens', () => {
  it('sign + verify round-trips', async () => {
    const token = await signPlayerToken(SECRET, 'ABCDE', 'p_abc12345');
    expect(await verifyPlayerToken(SECRET, 'ABCDE', 'p_abc12345', token)).toBe(true);
  });
  it('rejects cross-room reuse', async () => {
    const token = await signPlayerToken(SECRET, 'ABCDE', 'p_abc12345');
    expect(await verifyPlayerToken(SECRET, 'ZZZZZ', 'p_abc12345', token)).toBe(false);
  });
  it('rejects a token for a different player', async () => {
    const token = await signPlayerToken(SECRET, 'ABCDE', 'p_abc12345');
    expect(await verifyPlayerToken(SECRET, 'ABCDE', 'p_zzz99999', token)).toBe(false);
  });
});
