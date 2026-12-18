import { describe, expect, it } from 'vitest';
import { signHostToken, verifyHostToken, signPlayerToken, verifyPlayerToken } from '../src/auth';

const SECRET = 'test-secret';
const ROOM = 'room-inst-1';

describe('host tokens', () => {
  it('sign + verify round-trips', async () => {
    const exp = Date.now() + 60_000;
    const token = await signHostToken(SECRET, 'ABCD', ROOM, exp);
    expect(await verifyHostToken(SECRET, 'ABCD', ROOM, token)).toBe(true);
  });
  it('rejects a token for a different room code', async () => {
    const token = await signHostToken(SECRET, 'ABCD', ROOM, Date.now() + 60_000);
    expect(await verifyHostToken(SECRET, 'FGHJ', ROOM, token)).toBe(false);
  });
  it('rejects a token for a recycled room instance', async () => {
    // code expires, gets re-registered with a new roomId — old tokens must die
    const token = await signHostToken(SECRET, 'ABCD', ROOM, Date.now() + 60_000);
    expect(await verifyHostToken(SECRET, 'ABCD', 'room-inst-2', token)).toBe(false);
  });
  it('rejects an expired token', async () => {
    const token = await signHostToken(SECRET, 'ABCD', ROOM, Date.now() - 1000);
    expect(await verifyHostToken(SECRET, 'ABCD', ROOM, token)).toBe(false);
  });
  it('rejects a token signed with another secret', async () => {
    const token = await signHostToken('other-secret', 'ABCD', ROOM, Date.now() + 60_000);
    expect(await verifyHostToken(SECRET, 'ABCD', ROOM, token)).toBe(false);
  });
  it('rejects garbage', async () => {
    expect(await verifyHostToken(SECRET, 'ABCD', ROOM, 'not-a-token')).toBe(false);
    expect(await verifyHostToken(SECRET, 'ABCD', ROOM, '')).toBe(false);
  });
});

describe('player tokens', () => {
  it('sign + verify round-trips', async () => {
    const token = await signPlayerToken(SECRET, 'ABCD', ROOM, 'p_abc12345');
    expect(await verifyPlayerToken(SECRET, 'ABCD', ROOM, 'p_abc12345', token)).toBe(true);
  });
  it('rejects cross-room-code reuse', async () => {
    const token = await signPlayerToken(SECRET, 'ABCD', ROOM, 'p_abc12345');
    expect(await verifyPlayerToken(SECRET, 'ZZZZ', ROOM, 'p_abc12345', token)).toBe(false);
  });
  it('rejects a recycled room instance', async () => {
    const token = await signPlayerToken(SECRET, 'ABCD', ROOM, 'p_abc12345');
    expect(await verifyPlayerToken(SECRET, 'ABCD', 'room-inst-2', 'p_abc12345', token)).toBe(false);
  });
  it('rejects a token for a different player', async () => {
    const token = await signPlayerToken(SECRET, 'ABCD', ROOM, 'p_abc12345');
    expect(await verifyPlayerToken(SECRET, 'ABCD', ROOM, 'p_zzz99999', token)).toBe(false);
  });
});
