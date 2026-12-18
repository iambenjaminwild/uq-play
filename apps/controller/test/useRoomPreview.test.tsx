/**
 * useRoomPreview — code completion → GET /api/rooms/:code, stale
 * lookups aborted. Runs under jsdom with a stubbed fetch.
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CODE_ALPHABET, CODE_LENGTH } from '@uq-play/protocol';
import { useRoomPreview, type RoomPreview } from '../src/lib/useRoomPreview';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const GOOD = CODE_ALPHABET.slice(0, CODE_LENGTH);

function render(code: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  let current: RoomPreview = { kind: 'idle' };
  function Probe() {
    current = useRoomPreview(code);
    return null;
  }
  act(() => { root.render(<Probe />); });
  return {
    get: () => current,
    unmount: () => act(() => root.unmount()),
  };
}

const room = { code: GOOD, hostName: 'Ben', hostOnline: true, phones: 2, maxPhones: 32 };

describe('useRoomPreview', () => {
  afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; });

  it('stays idle until the code is complete', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const h = render(GOOD.slice(0, CODE_LENGTH - 1));
    expect(h.get().kind).toBe('idle');
    expect(fetchSpy).not.toHaveBeenCalled();
    h.unmount();
  });

  it('reports found/full/missing/error by response', async () => {
    // found
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(room), { status: 200 })));
    let h = render(GOOD);
    await act(async () => {});
    expect(h.get()).toEqual({ kind: 'found', room });
    h.unmount();

    // full
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ...room, phones: 32 }), { status: 200 })));
    h = render(GOOD);
    await act(async () => {});
    expect(h.get().kind).toBe('full');
    h.unmount();

    // missing
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    h = render(GOOD);
    await act(async () => {});
    expect(h.get().kind).toBe('missing');
    h.unmount();

    // error (500 / network)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    h = render(GOOD);
    await act(async () => {});
    expect(h.get().kind).toBe('error');
    h.unmount();
  });

  it('aborts the in-flight request when the code changes', async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
      signals.push(init!.signal!);
      return new Promise<Response>(() => {});          // never resolves
    }));
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    let code = GOOD;
    function Probe() {
      useRoomPreview(code);
      return null;
    }
    await act(async () => { root.render(<Probe />); });
    expect(signals).toHaveLength(1);
    code = CODE_ALPHABET.slice(1, CODE_LENGTH + 1);
    await act(async () => { root.render(<Probe />); });
    expect(signals).toHaveLength(2);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    await act(async () => root.unmount());
  });
});
