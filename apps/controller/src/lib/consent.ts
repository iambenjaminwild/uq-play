const KEY = 'uq-play-consent';

export type Consent = 'all' | 'essential';

export function getConsent(): Consent | null {
  const v = localStorage.getItem(KEY);
  return v === 'all' || v === 'essential' ? v : null;
}

export function setConsent(c: Consent): void {
  localStorage.setItem(KEY, c);
  // revoking optional consent must also drop what optional storage kept
  if (c === 'essential') {
    try { localStorage.removeItem('uq-stage-avatar-url'); } catch { /* quota */ }
  }
  window.dispatchEvent(new CustomEvent('uq-consent', { detail: c }));
}

/** Optional (non-essential) storage — e.g. the avatar image cache — is only
 *  written once the user picked "accept all". */
export function optionalStorageAllowed(): boolean {
  return getConsent() === 'all';
}

export function saveOptional(key: string, value: string): void {
  if (!optionalStorageAllowed()) return;
  try { localStorage.setItem(key, value); } catch { /* quota */ }
}
