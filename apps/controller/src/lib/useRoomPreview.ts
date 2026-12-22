/**
 * useRoomPreview — live room lookup for the join screen.
 *
 * As soon as the code field holds a complete valid code, fetches
 * GET /api/rooms/:code and reports the room state. In-flight requests are
 * aborted when the code changes so stale responses can't land.
 *
 * Polls every few seconds while the room exists — the host may still be
 * connecting or back inside its 5-minute grace, and the host can lock or
 * fill the room at any moment; a single snapshot leaves JOIN wrong.
 * Deliberately does NOT poll a 404 ('missing') code: repeated 404s feed the
 * bad-code probe counter and would get a legit user IP-banned.
 */
import { useEffect, useState } from 'react';
import { CODE_RE } from '@uq-play/protocol';

/** Shape returned by GET /api/rooms/:code (worker → Room DO /internal/info). */
export interface RoomInfo {
  code: string;
  hostName: string;
  hostOnline: boolean;
  phones: number;
  maxPhones: number;
  /** host locked the room to new guests */
  locked?: boolean;
  /** host requires a PIN at join */
  requiresPin?: boolean;
}

export type RoomPreview =
  | { kind: 'idle' }                                   // code incomplete
  | { kind: 'loading' }
  | { kind: 'missing' }                                // 404 — no such room
  | { kind: 'error' }                                  // network / 5xx
  | { kind: 'full'; room: RoomInfo }
  | { kind: 'found'; room: RoomInfo };

const POLL_MS = 2_500;

export function useRoomPreview(code: string): RoomPreview {
  const [state, setState] = useState<RoomPreview>({ kind: 'idle' });

  useEffect(() => {
    if (!CODE_RE.test(code)) {
      setState({ kind: 'idle' });
      return;
    }
    const ac = new AbortController();
    let cancelled = false;
    let timer = 0;

    const tick = async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, { signal: ac.signal });
        if (res.status === 404) { setState({ kind: 'missing' }); return; }
        if (!res.ok) { setState({ kind: 'error' }); timer = window.setTimeout(tick, POLL_MS); return; }
        const room = (await res.json()) as RoomInfo;
        const next: RoomPreview = room.phones >= room.maxPhones ? { kind: 'full', room } : { kind: 'found', room };
        setState(next);
        if (next.kind === 'found' || next.kind === 'full') {
          timer = window.setTimeout(tick, POLL_MS);
        }
      } catch (e: unknown) {
        if (cancelled || (e instanceof DOMException && e.name === 'AbortError')) return;
        setState({ kind: 'error' });
        timer = window.setTimeout(tick, POLL_MS);
      }
    };

    setState({ kind: 'loading' });
    void tick();
    return () => { cancelled = true; ac.abort(); window.clearTimeout(timer); };
  }, [code]);

  return state;
}
