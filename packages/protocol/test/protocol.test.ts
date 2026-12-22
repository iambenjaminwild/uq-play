import { describe, expect, it } from 'vitest';
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  CODE_RE,
  MAX_MESSAGE_BYTES,
  PITCH_MAX_FRAMES_PER_MSG,
  envelope,
  errorEnvelope,
  makeCode,
  parseMessage,
  PROTOCOL_VERSION,
} from '../src/index';

describe('makeCode', () => {
  it('makes 5-char codes from the unambiguous alphabet', () => {
    for (let i = 0; i < 500; i++) {
      const c = makeCode();
      expect(c).toHaveLength(CODE_LENGTH);
      expect(c).toMatch(CODE_RE);
      for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
    }
  });
  it('never emits ambiguous chars (0/O/1/I/L)', () => {
    const c = makeCode();
    expect(c).not.toMatch(/[01OIL]/);
  });
  it('is deterministic with a seeded rng', () => {
    let s = 42;
    const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const a = makeCode(rng);
    s = 42;
    expect(makeCode(rng)).toBe(a);
  });
});

describe('envelope + parseMessage', () => {
  it('round-trips an action message', () => {
    const msg = envelope('action', { name: 'queue-add', data: { songId: 'x' } });
    const res = parseMessage(JSON.stringify(msg));
    expect(res.ok).toBe(true);
    if (res.ok && res.msg.type === 'action') {
      expect(res.msg.payload.name).toBe('queue-add');
      expect(res.msg.v).toBe(PROTOCOL_VERSION);
    }
  });

  it('rejects bad JSON', () => {
    const res = parseMessage('not json{');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('bad-envelope');
  });

  it('rejects a wrong protocol version', () => {
    const res = parseMessage(JSON.stringify({ v: 99, type: 'ping', id: 'x', ts: 1, payload: { t: 1 } }));
    expect(res.ok).toBe(false);
  });

  it('rejects unknown types', () => {
    const res = parseMessage(JSON.stringify({ v: 1, type: 'hack', id: 'x', ts: 1 }));
    expect(res.ok).toBe(false);
  });

  it('rejects oversized messages', () => {
    const res = parseMessage('x'.repeat(MAX_MESSAGE_BYTES + 1));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('too-large');
  });

  it('rejects malformed payloads (missing required field)', () => {
    const res = parseMessage(JSON.stringify({
      v: 1, type: 'join', id: 'x', ts: 1,
      payload: { avatar: '🎤' }, // name missing
    }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('bad-request');
  });

  it('accepts a valid pitch batch and rejects over-batch', () => {
    const frames = Array.from({ length: PITCH_MAX_FRAMES_PER_MSG }, (_, i) => ({ t: i * 16, midi: 60, conf: 0.9 }));
    const ok = parseMessage(JSON.stringify(envelope('pitch', { t: Date.now(), frames })));
    expect(ok.ok).toBe(true);

    const tooMany = parseMessage(JSON.stringify(envelope('pitch', {
      t: Date.now(),
      frames: [...frames, { t: 999, midi: 61, conf: 0.5 }],
    })));
    expect(tooMany.ok).toBe(false);
  });

  it('allows pitch frames with hz instead of midi', () => {
    const res = parseMessage(JSON.stringify(envelope('pitch', {
      t: Date.now(),
      frames: [{ t: 0, hz: 440.2, conf: 0.8 }],
    })));
    expect(res.ok).toBe(true);
  });
});

describe('errorEnvelope', () => {
  it('produces a valid error message', () => {
    const e = errorEnvelope('room-full', 'full');
    const res = parseMessage(JSON.stringify(e));
    expect(res.ok).toBe(true);
    if (res.ok && res.msg.type === 'error') expect(res.msg.payload.code).toBe('room-full');
  });

  it('kicked is a valid error code (pairs with close 4001)', () => {
    const e = errorEnvelope('kicked', 'removed by host');
    const res = parseMessage(JSON.stringify(e));
    expect(res.ok).toBe(true);
    if (res.ok && res.msg.type === 'error') expect(res.msg.payload.code).toBe('kicked');
  });
});

describe('admission policy messages', () => {
  it('round-trips host settings {locked, pin?}', () => {
    const res = parseMessage(JSON.stringify(envelope('settings', { locked: true, pin: '1234' })));
    expect(res.ok).toBe(true);
    if (res.ok && res.msg.type === 'settings') {
      expect(res.msg.payload.locked).toBe(true);
      expect(res.msg.payload.pin).toBe('1234');
    }
  });

  it('rejects a settings message with neither field', () => {
    const res = parseMessage(JSON.stringify(envelope('settings', {})));
    expect(res.ok).toBe(false);
  });

  it('rejects a non-numeric pin', () => {
    const res = parseMessage(JSON.stringify(envelope('settings', { pin: 'abcd' })));
    expect(res.ok).toBe(false);
  });

  it('round-trips a phone join carrying a pin', () => {
    const res = parseMessage(JSON.stringify(envelope('join', { name: 'Ben', pin: '4321' })));
    expect(res.ok).toBe(true);
    if (res.ok && res.msg.type === 'join') expect(res.msg.payload.pin).toBe('4321');
  });

  it('room-locked and bad-pin are valid error codes', () => {
    for (const code of ['room-locked', 'bad-pin'] as const) {
      const e = errorEnvelope(code, 'x');
      const res = parseMessage(JSON.stringify(e));
      expect(res.ok).toBe(true);
    }
  });
});
