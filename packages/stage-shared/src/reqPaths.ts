/**
 * reqPaths — the typed request table the hosted controller shares with the
 * UQ host adapter (server/relay/relayRequests.ts in iambenjaminwild/uq).
 *
 * Versioned + additive: paths are only ever added, response fields only
 * grow. Anything the controller needs that is NOT in this table must be
 * hidden — RelaySocket fires 'relay:unsupported' for unmapped emits.
 *
 * Docs: docs/REQ-PATHS.md
 */
import type { RelaySocket } from './relaySocket';

/** Public song record — field-whitelisted on the host, no paths/lyrics.
 *  v2 adds the fields the Stage phone selectors need (optional — older
 *  hosts simply omit them). */
export interface SongSummary {
  id: string;
  title: string;
  artist: string;
  year?: number;
  genre?: string;
  language?: string;
  edition?: string;
  duet?: boolean;
  duetSinger1?: string;
  duetSinger2?: string;
  difficulty?: string;
  bpm?: number;
  gap?: number;
  durationSec?: number;
  hasVideo?: boolean;
  hasCover?: boolean;
  videoSpec?: string;
  /** v2 */
  hasAudio?: boolean;
  hasBackground?: boolean;
  modified?: number;
  health?: string[];
  album?: string;
  languages?: string[];
  langs?: string[];
  decades?: string[];
  genres?: string[];
  tags?: string[];
}

export interface SongPage {
  ok: boolean;
  total: number;
  offset: number;
  songs: SongSummary[];
}

export interface BrowseFilters {
  filter?: 'duets';
  genre?: string;
  decade?: string; // e.g. '1990' or '1990s'
}

export interface StageQueueEntry {
  queueId: string;
  song: SongSummary;
  by: string;
  [k: string]: unknown;
}

export interface StageProfile {
  name: string;
  avatar?: string;
  avatarFrame?: string;
  stats?: Record<string, unknown>;
  [k: string]: unknown;
}

/** request → response contract per path (mirrors the host adapter). */
export interface ReqMap {
  'songs/search': {
    req: { q: string; limit?: number; offset?: number };
    res: SongPage;
  };
  'songs/browse': {
    req: { filters?: BrowseFilters; limit?: number; offset?: number };
    res: SongPage;
  };
  cover: {
    req: { songId: string; size?: number; kind?: 'cover' | 'background' };
    res: { ok: boolean; dataUrl?: string | null; error?: string };
  };
  'queue/list': {
    req: Record<string, never>;
    res: { ok: boolean; queue: StageQueueEntry[] };
  };
  'queue/add': {
    req: { songId: string; name?: string };
    res: { ok: boolean; error?: string };
  };
  'queue/remove': {
    req: { queueId: string };
    res: { ok: boolean };
  };
  'profile/get': {
    req: Record<string, never>;
    res: { ok: boolean; player: StageProfile | null };
  };
  'profile/update': {
    req: { avatar?: string; frame?: string };
    res: { ok: boolean; player?: StageProfile; error?: string };
  };
  'stage:mic-sync': {
    req: { mode?: string; latencyMs?: number };
    res: { ok: boolean };
  };
  'stage:test-mic': {
    req: Record<string, unknown>;
    res: { ok: boolean };
  };
  /* ---- v2 (host adapter ≥ uq v0.4.28) ---- */
  /** fresh full stage snapshot — requested after reconnect/rejoin */
  'stage/state': {
    req: Record<string, never>;
    res: { ok: boolean; state?: unknown };
  };
  /** party queue + now-playing summary for the phone's queue strip */
  party: {
    req: Record<string, never>;
    res: { ok: boolean; party?: unknown };
  };
  /**
   * Generic pass-through for the ported controller's REST calls.
   * The host whitelists /api/stage/* + /api/party* paths and returns the
   * REST response body verbatim — anything else is rejected.
   */
  'stage/cmd': {
    /** `pin` is forwarded to the host as x-uq-pin so PIN-gated routes work over the relay */
    req: { method: string; path: string; body?: unknown; pin?: string };
    res: { ok: boolean; status?: number; error?: string; body?: unknown };
  };
}

export type ReqPath = keyof ReqMap;

/** Typed ask() — the only way the ported controller should request data. */
export function ask<P extends ReqPath>(
  socket: RelaySocket,
  path: P,
  data: ReqMap[P]['req'],
): Promise<ReqMap[P]['res']> {
  return socket.request<ReqMap[P]['res']>(path, data);
}
