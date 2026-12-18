/**
 * useRoomPreview — live room lookup for the join screen.
 *
 * As soon as the code field holds a complete valid code, fetches
 * GET /api/rooms/:code and reports the room state. In-flight requests are
 * aborted when the code changes so stale responses can't land.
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
}

export type RoomPreview =
  | { kind: 'idle' }                                   // code incomplete
  | { kind: 'loading' }
  | { kind: 'missing' }                                // 404 — no such room
  | { kind: 'error' }                                  // network / 5xx
  | { kind: 'full'; room: RoomInfo }
  | { kind: 'found'; room: RoomInfo };

export function useRoomPreview(code: string): RoomPreview {
  const [state, setState] = useState<RoomPreview>({ kind: 'idle' });

  useEffect(() => {
    if (!CODE_RE.test(code)) {
      setState({ kind: 'idle' });
      return;
    }
    const ac = new AbortController();
    setState({ kind: 'loading' });
    fetch(`/api/rooms/${encodeURIComponent(code)}`, { signal: ac.signal })
      .then(async res => {
        if (res.status === 404) { setState({ kind: 'missing' }); return; }
        if (!res.ok) { setState({ kind: 'error' }); return; }
        const room = (await res.json()) as RoomInfo;
        setState(room.phones >= room.maxPhones ? { kind: 'full', room } : { kind: 'found', room });
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setState({ kind: 'error' });
      });
    return () => ac.abort();
  }, [code]);

  return state;
}
