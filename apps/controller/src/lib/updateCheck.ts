/** Deployed-version watcher — polls /api/health so an open tab learns a new
 *  build is live without a service worker. Checked on socket reconnects and
 *  on a slow interval; the app only ever prompts a manual reload, never
 *  reloads on its own (an in-flight song must not be dropped).
 *
 *  The "unseen release" dot piggybacks the same check: while the running
 *  build is older than the deployed one, show a dot on the menu icon until
 *  What's New is opened (stored per-version so it doesn't reappear). */

const POLL_MS = 5 * 60 * 1000;
const SEEN_KEY = 'uq-whatsnew-seen';

export interface DeployedVersion {
  version: string;
  commit: string;
}

let deployed: DeployedVersion | null = null;
let timer: number | null = null;
const listeners = new Set<(d: DeployedVersion) => void>();

export function deployedVersion(): DeployedVersion | null {
  return deployed;
}

/** true while a newer build is live and hasn't been acknowledged by
 *  opening What's New — drives the menu dot + the reload banner. */
export function updateAvailable(): boolean {
  if (!deployed) return false;
  if (deployed.version === __APP_VERSION__ && deployed.commit === __APP_COMMIT__) return false;
  return localStorage.getItem(SEEN_KEY) !== `${deployed.version}@${deployed.commit}`;
}

export function markUpdateSeen(): void {
  if (deployed) localStorage.setItem(SEEN_KEY, `${deployed.version}@${deployed.commit}`);
}

export function onDeployedVersion(fn: (d: DeployedVersion) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

async function check(): Promise<void> {
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json() as { version?: string; commit?: string };
    if (!j.version || !j.commit) return;
    const next = { version: j.version, commit: j.commit };
    if (deployed?.version === next.version && deployed?.commit === next.commit) return;
    deployed = next;
    for (const fn of listeners) fn(next);
  } catch {
    // offline / worker blip — next poll catches up
  }
}

/** Call when the socket reconnects too — a reconnect is the likeliest
 *  moment a stale tab meets a newer relay. */
export function checkNow(): void {
  void check();
}

export function startUpdateWatch(): () => void {
  if (timer === null) {
    void check();
    timer = window.setInterval(() => void check(), POLL_MS);
  }
  return () => {
    if (timer !== null) { clearInterval(timer); timer = null; }
  };
}
