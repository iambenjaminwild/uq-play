/**
 * Slim song-library cache (IndexedDB).
 *
 * Keyed by room code and validated by a cheap revision —
 * `<total>:<hash(last page ids)>` — so a rejoin can skip re-downloading the
 * whole library through the relay: two `songs/browse` requests (first + last
 * page) prove the cache is current.
 */
import type { SongSummary } from '@uq-stage/shared';

const DB_NAME = 'uqplay';
const STORE = 'lib';
const KEY = (code: string) => `lib-${code.toUpperCase()}`;

export interface LibraryCacheEntry {
  rev: string;
  songs: SongSummary[];
  savedAt: number;
}

/** djb2 over the song ids of a page — order-sensitive, stable across sessions */
function hashIds(songs: SongSummary[]): string {
  let h = 5381;
  for (const s of songs) {
    const id = s.id ?? `${s.title}|${s.artist}`;
    for (let i = 0; i < id.length; i++) h = ((h << 5) + h + id.charCodeAt(i)) | 0;
  }
  return (h >>> 0).toString(36);
}

/** Revision for a whole library: count + hash of its last page. */
export function libraryRev(total: number, lastPage: SongSummary[]): string {
  return `${total}:${hashIds(lastPage)}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadLibraryCache(code: string): Promise<LibraryCacheEntry | null> {
  try {
    const db = await openDb();
    const rec = await new Promise<LibraryCacheEntry | undefined>((resolve, reject) => {
      const q = db.transaction(STORE).objectStore(STORE).get(KEY(code));
      q.onsuccess = () => resolve(q.result as LibraryCacheEntry | undefined);
      q.onerror = () => reject(q.error);
    });
    db.close();
    return rec ?? null;
  } catch {
    return null;
  }
}

export async function saveLibraryCache(code: string, rev: string, songs: SongSummary[]): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ rev, songs, savedAt: Date.now() } satisfies LibraryCacheEntry, KEY(code));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch { /* cache is best-effort */ }
}
