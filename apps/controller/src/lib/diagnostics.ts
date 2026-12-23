/** Rolling connection-event log for bug reports — the last N status changes,
 *  close codes and errors. A point-in-time snapshot misses what happened a
 *  minute ago; the ring buffer keeps it. Events are recorded by App.tsx
 *  wiring (socket 'status' events) and fetched for the report/copy bundle. */

export interface DiagEvent {
  ts: number;
  status: string;
  detail?: string;
}

const RING_MAX = 50;
const ring: DiagEvent[] = [];

export function recordDiagEvent(status: string, detail?: string): void {
  ring.push({ ts: Date.now(), status, ...(detail ? { detail } : {}) });
  if (ring.length > RING_MAX) ring.splice(0, ring.length - RING_MAX);
}

export function diagEvents(): DiagEvent[] {
  return ring.slice();
}

/** What the report/copy bundle includes. Deliberately excludes the player
 *  name and any mic/voice data — the report says so plainly in the UI. */
export function diagnosticsBundle(extra: {
  phase: string;
  room?: string | null;
  host?: string | null;
  socket?: { connected: boolean; status: string; detail?: string } | null;
  theme?: string;
}): Record<string, unknown> {
  return {
    version: __APP_VERSION__,
    commit: __APP_COMMIT__,
    theme: extra.theme,
    phase: extra.phase,
    room: extra.room ?? null,
    host: extra.host ?? null,
    socket: extra.socket ?? null,
    url: location.href,
    ua: navigator.userAgent,
    events: diagEvents(),
    at: new Date().toISOString(),
  };
}
