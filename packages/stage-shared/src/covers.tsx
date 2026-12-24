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

/**
 * RowCover — song-list thumbnail. mediaUrl() returns '' on a cache miss and
 * primes the relay fetch, so a plain <img> shows nothing until some *other*
 * state change re-renders the row (the "covers only appear once I tap the
 * song" bug). Unlike useCover this listener only re-renders when THIS row's
 * cover lands — important when hundreds of rows are mounted and covers fill
 * in one at a time.
 */
export function RowCover({ songId, hasCover, className, size = 44 }: {
  songId: string;
  hasCover: boolean;
  className?: string;
  size?: number;
}) {
  const [src, setSrc] = useState(() => (hasCover ? mediaUrl(songId, 'cover') : ''));
  useEffect(() => {
    if (!hasCover || src) return;
    return onCoverCacheChange(() => {
      const hit = mediaUrl(songId, 'cover');
      if (hit) setSrc(hit);
    });
  }, [songId, hasCover, src]);
  if (!src) {
    return <span className={`${className} ph`}><i className="bi bi-music-note" /></span>;
  }
  return <img src={src} alt="" className={className} width={size} height={size} decoding="async" />;
}
