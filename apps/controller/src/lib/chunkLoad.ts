/** Stale-chunk recovery — after a deploy the hashed asset URLs move, so a
 *  tab kept open across a release can no longer resolve dynamic imports
 *  (the stage bundle, the demo client). Symptoms were a blank screen
 *  (lazy() throwing in render) or a dead button (the .then never running).
 *  On the first failure force one reload so the fresh index.html resolves
 *  the new chunks. The guard is keyed by build so every deploy gets one
 *  retry but a genuinely broken deploy can't loop. */

const reloadKey = `uq-chunk-reload:${__APP_VERSION__}@${__APP_COMMIT__}`;

const tryReload = (): boolean => {
  try {
    if (sessionStorage.getItem(reloadKey)) return false;
    sessionStorage.setItem(reloadKey, '1');
    location.reload();
    return true;
  } catch {
    return false; // storage blocked — let the error propagate
  }
};

export function retryImport<T>(factory: () => Promise<T>): Promise<T> {
  return factory().catch((e: unknown) => {
    if (tryReload()) return new Promise<T>(() => {}); // hangs until reload lands
    throw e;
  });
}

/** Vite fires this on window whenever a modulepreload/dynamic import 404s —
 *  covers chunks outside retryImport's reach (nested imports, manualChunks). */
export function watchChunkFailures(): void {
  window.addEventListener('vite:preloadError', () => { tryReload(); });
}
