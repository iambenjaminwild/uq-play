/**
 * Optional-storage consent hook — app-owned.
 *
 * The synced StagePhone calls `saveOptional()` before writing avatar data
 * URLs to localStorage; the host app injects its consent implementation via
 * `setOptionalConsentSaver()` at boot (default: no-op = don't save).
 */
let saver: (key: string, value: string) => void = () => {};
export const setOptionalConsentSaver = (fn: (key: string, value: string) => void) => { saver = fn; };
export const saveOptional = (key: string, value: string) => saver(key, value);
