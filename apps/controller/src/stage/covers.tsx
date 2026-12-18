/**
 * CoverImg — song art over the relay.
 *
 * `mediaUrl(id,'cover')` on the LAN app was a plain URL. Here covers are
 * ~160px data URLs fetched on demand through the `cover` req path and
 * cached in stage/api.ts. This component renders the cached value and
 * primes the fetch; nothing renders until the data URL lands.
 */
import { useEffect, useState } from 'react';
import { mediaUrl, onCoverCacheChange, primeCover } from './api';

export function useCover(songId: string | undefined | null, kind: 'cover' | 'background' = 'cover'): string {
  const [, bump] = useState(0);
  useEffect(() => onCoverCacheChange(() => bump(n => n + 1)), []);
  useEffect(() => { if (songId) primeCover(songId, kind); }, [songId, kind]);
  return songId ? mediaUrl(songId, kind) : '';
}

export function CoverImg({ songId, kind = 'cover', className, alt = '' }: {
  songId: string | undefined | null;
  kind?: 'cover' | 'background';
  className?: string;
  alt?: string;
}) {
  const src = useCover(songId, kind);
  if (!src) return null;
  return <img src={src} alt={alt} className={className} />;
}
