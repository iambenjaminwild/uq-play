/** "Forget me" — clears the phone's saved identity (seat, name, quest key,
 *  voter ids, avatar) and, when a last-seen room is remembered, opens a
 *  short-lived socket to ask the host to delete the career data stored
 *  under that name. Best-effort: a dead/absent host just means the local
 *  wipe still happened. */
import { RelaySocket } from '@uq-stage/shared/relaySocket';

const WIPE_PREFIXES = ['uq-stage-', 'uqplay-', 'usdx-voter-', 'usdx-player-id'];
const WIPE_EXACT = ['uq-phone-gain', 'uq-phone-gate', 'uq-phone-lat', 'uq-phone-mode', 'uq-host-pin'];
export const LAST_ROOM_KEY = 'uqplay-last-room';

export function rememberLastRoom(code: string, name: string): void {
  try { localStorage.setItem(LAST_ROOM_KEY, JSON.stringify({ code, name })); } catch { /* quota */ }
}

export function lastRoom(): { code: string; name: string } | null {
  try {
    const j = JSON.parse(localStorage.getItem(LAST_ROOM_KEY) ?? 'null');
    return j && typeof j.code === 'string' && typeof j.name === 'string' ? j : null;
  } catch { return null; }
}

/** Wipes every stored identity/seat key — name, avatar, quest progress,
 *  seat credentials. Theme + cookie consent are kept (they're preferences,
 *  not identity). */
export function forgetLocalData(): void {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && (WIPE_PREFIXES.some(p => k.startsWith(p)) || WIPE_EXACT.includes(k))) keys.push(k);
  }
  for (const k of keys) localStorage.removeItem(k);
}

/** Ask the last room's host to delete career data for `name`. Returns
 *  true when the host acknowledged; false on any failure (caller should
 *  still report the local wipe as done). */
export function forgetRemote(code: string, name: string, timeoutMs = 8000): Promise<boolean> {
  return new Promise(resolve => {
    const sock = new RelaySocket(code, name.slice(0, 24) || 'Guest');
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      try { sock.leave(); } catch { /* already closed */ }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    sock.on('status', s => {
      if (s === 'joined') {
        sock.request<{ ok?: boolean }>('/api/stage/forget', { name })
          .then(r => finish(!!r?.ok))
          .catch(() => finish(false));
      } else if (s === 'closed' || s === 'error') {
        finish(false);
      }
    });
    sock.on('relay:error', () => finish(false));
    try {
      sock.connect();
    } catch {
      clearTimeout(timer);
      finish(false);
    }
    void timer;
  });
}

/** Full forget flow: remote career delete (best-effort) then local wipe. */
export async function forgetMe(): Promise<{ remote: boolean }> {
  const room = lastRoom();
  let remote = false;
  if (room) remote = await forgetRemote(room.code, room.name);
  forgetLocalData();
  return { remote };
}
