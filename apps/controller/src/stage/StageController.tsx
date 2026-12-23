/**
 * StageController — owns the RelaySocket + song library, renders the
 * ported UQ Stage phone UI.
 *
 * - injects the socket into the ported code's transport (setStageSocket)
 * - pages the full (slim) library through songs/browse for the injected
 *   `songs` prop — the phone filters locally exactly like the LAN app
 * - overlays: "Reconnecting…" while the socket drops,
 *   "<host>'s Stage is offline" while the host socket is away, and
 *   clear full-screen messages on fatal close codes (room closed /
 *   room full / removed). The seat + screen are preserved otherwise.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import '@uq-stage/shared/stage.css';
import { encodeQR } from '@paulmillr/qr';
import { Icon } from '../components/Icon';
import { roomUrl } from '../config';
import { ask } from '@uq-stage/shared';
import type { RelaySocket } from '@uq-stage/shared';
import type { RoomInfo } from '../lib/useRoomPreview';
import { setStageIdentityIsolation, setStageSocket, type Song, type SongSummary } from '@uq-stage/shared';
import { StagePhone } from '@uq-stage/shared';
import { libraryRev, loadLibraryCache, saveLibraryCache } from './libraryCache';
import { useT, t as tr } from '../i18n';

interface Props {
  room: RoomInfo;
  name: string;
  socket: RelaySocket;
  onLeave: () => void;
  theme: 'light' | 'dark';
  themePref: 'auto' | 'light' | 'dark';
  onToggleTheme: () => void;
  onThemePref: (p: 'auto' | 'light' | 'dark') => void;
}

const PAGE = 50;
const DEMO_CODE = 'DEMO';
const PAGE_WAVES = 4;
const MAX_AUTO_RETRIES = 2;

/** `songs` grows as pages land — the phone renders with whatever it has. */
type LibraryState =
  | { kind: 'loading'; songs: Song[]; total?: number }
  | { kind: 'ready'; songs: Song[] }
  | { kind: 'error'; songs: Song[] };

/** Fatal session ends keyed on relay codes, not message text. */
/** relay codes that have their own dictionary entries */
const FATAL_CODES = new Set(['kicked', 'room-full', 'room-closed', 'room-expired', 'room-locked', 'bad-pin']);

function fatalMessage(status: string, detail?: string): string | null {
  // relay:error fires (code, text) — the code is status's first arg for fatals
  if (FATAL_CODES.has(status)) return tr(`fatal.${status}` as Parameters<typeof tr>[0]);
  if (detail && FATAL_CODES.has(detail)) return tr(`fatal.${detail}` as Parameters<typeof tr>[0]);
  if (status !== 'error' && status !== 'closed') return null;
  if (status === 'error') return detail ? tr('fatal.conn', { detail }) : tr('fatal.connBare');
  return null;
}

export default function StageController({ room, name, socket, onLeave, theme, themePref, onToggleTheme, onThemePref }: Props) {
  const t = useT();
  const [lib, setLib] = useState<LibraryState>({ kind: 'loading', songs: [] });
  const [libRetry, setLibRetry] = useState(0);
  const [connected, setConnected] = useState(socket.connected);
  const [hostOnline, setHostOnline] = useState(socket.hostOnline);
  const [statusDetail, setStatusDetail] = useState(socket.statusDetail);
  // a lazy mount can miss an admission error that already fired (e.g. the
  // relay's bad-pin lands before this screen's listeners attach) — replay it
  const fatalSnapshot = () => fatalMessage(socket.status, socket.statusDetail)
    ?? (socket.lastError ? fatalMessage(socket.lastError.code, socket.lastError.message) ?? tr('fatal.conn', { detail: socket.lastError.message }) : null);
  const [fatal, setFatal] = useState<string | null>(fatalSnapshot);
  const [discAt, setDiscAt] = useState<number | null>(socket.connected ? null : Date.now());
  const [now, setNow] = useState(Date.now());
  const [rtt, setRtt] = useState<number | null>(null);
  const [amSinging, setAmSinging] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const songsRef = useRef<Song[]>([]);

  // inject the socket into the ported code's getSocket()/api transport
  useEffect(() => {
    setStageSocket(socket);
    return () => setStageSocket(null);
  }, [socket]);

  // e2e hook: let tests reach the transport (force socket drops etc.) —
  // the flag comes from an init-script global or ?e2e=1 (the join flow
  // rewrites the URL, so the query alone isn't reliable post-mount)
  useEffect(() => {
    const w = window as unknown as { __UQ_E2E?: boolean; __uqSocket?: unknown };
    if (!(w.__UQ_E2E || new URLSearchParams(window.location.search).has('e2e'))) return;
    w.__uqSocket = socket;
    return () => { delete w.__uqSocket; };
  }, [socket]);

  // seat + voter identity for the ported code's localStorage lookups
  // (skipped in demo — the fake host's pid must not clobber the real seat)
  const isDemo = room.code === DEMO_CODE;
  useEffect(() => {
    const stamp = () => {
      if (!isDemo && socket.id) localStorage.setItem('uq-stage-pid', socket.id);
    };
    stamp();
    socket.on('connect', stamp);
    return () => { socket.off('connect', stamp); };
  }, [socket, isDemo]);

  useEffect(() => {
    if (isDemo) return;
    localStorage.setItem('uq-stage-name', name);
    localStorage.setItem('usdx-voter-name', name);
  }, [name, isDemo]);

  // relay status → banners + fatal screens
  useEffect(() => {
    const onConn = () => { setConnected(true); setDiscAt(null); setFatal(null); };
    const onDisc = () => { setConnected(false); setDiscAt(prev => prev ?? Date.now()); };
    const onStatus = (_s: string, d?: string) => setStatusDetail(d);
    const onHost = (online: boolean) => setHostOnline(online);
    const onErr = (s: string, d?: string) => {
      const f = fatalMessage(s, d);
      if (f) setFatal(f); // don't let a transient error (host-offline) clear a real fatal screen
    };
    // host closed the stage on the TV — active:false is the only close
    // signal; the socket itself may stay up briefly for the reconnect grace
    const onState = (st: { active?: boolean; phase?: string; activeSingers?: { playerId?: string }[] }) => {
      if (st && st.active === false) setFatal(tr('fatal.closed'));
      const pid = socket.id;
      setAmSinging(!!pid && (st?.phase === 'singing' || st?.phase === 'countdown')
        && !!st?.activeSingers?.some(s => s.playerId === pid));
    };
    socket.on('connect', onConn);
    socket.on('disconnect', onDisc);
    socket.on('status', onStatus);
    socket.on('relay:host-status', onHost);
    socket.on('relay:error', onErr);
    socket.on('stage:state', onState);
    // replay anything that landed between first render and listener attach
    // (lazy mount: the socket may have joined/host-dropped already)
    const replay = fatalSnapshot();
    if (replay) setFatal(replay);
    setConnected(socket.connected);
    setHostOnline(socket.hostOnline);
    setStatusDetail(socket.statusDetail);
    if (!socket.connected) setDiscAt(prev => prev ?? Date.now());
    return () => {
      socket.off('connect', onConn);
      socket.off('disconnect', onDisc);
      socket.off('status', onStatus);
      socket.off('relay:host-status', onHost);
      socket.off('relay:error', onErr);
      socket.off('stage:state', onState);
    };
  }, [socket]);

  // round-trip time for the signal chip — relay:pong fires with ms
  useEffect(() => {
    const onPong = (ms: number) => setRtt(ms);
    socket.on('relay:pong', onPong);
    return () => { socket.off('relay:pong', onPong); };
  }, [socket]);

  // pull-to-refresh / stray back-nav would cut a live mic — guard it
  useEffect(() => {
    if (!amSinging) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [amSinging]);

  // ticking clock while disconnected — drives the escalate-to-overlay timer
  useEffect(() => {
    if (connected) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [connected]);
  const discMs = connected || discAt === null ? 0 : now - discAt;

  // Fatal close (room expired / removed / host gone for good) → bounce back
  // to the room-code entry after a short countdown so a closed stage never
  // strands the phone on a dead screen.
  const [fatalLeaveIn, setFatalLeaveIn] = useState(-1);
  useEffect(() => {
    if (!fatal) { setFatalLeaveIn(-1); return; }
    setFatalLeaveIn(6);
    const t = setInterval(() => setFatalLeaveIn(v => Math.max(0, v - 1)), 1000);
    return () => clearInterval(t);
  }, [fatal]);
  useEffect(() => {
    if (fatal && fatalLeaveIn === 0) onLeave();
  }, [fatal, fatalLeaveIn, onLeave]);

  // Slim library load: paint whatever the IndexedDB cache holds instantly,
  // render the phone as soon as the first page lands, then keep paging in
  // the background (4 pages per wave). Two browse calls (first + last page)
  // validate a cached copy by revision and skip the whole download. Failed
  // loads auto-retry with backoff and keep any partial list on screen.
  useEffect(() => {
    let alive = true;
    let autoTries = 0;

    const run = async (): Promise<void> => {
      const first = await ask(socket, 'songs/browse', { limit: PAGE, offset: 0 });
      if (!alive || !first.ok) throw new Error('browse failed');
      const total = first.total;
      const firstSongs = first.songs as unknown as Song[];

      // cache hit: same revision → the stored list is complete, done
      const cached = await loadLibraryCache(room.code);
      if (!alive) return;
      if (cached?.songs.length && cached.songs.length === total && total > 0) {
        const lastOff = Math.floor((total - 1) / PAGE) * PAGE;
        const last = lastOff === 0 ? first : await ask(socket, 'songs/browse', { limit: PAGE, offset: lastOff });
        if (!alive || !last.ok) throw new Error('browse failed');
        if (libraryRev(total, last.songs as unknown as SongSummary[]) === cached.rev) {
          setLib({ kind: 'ready', songs: cached.songs as unknown as Song[] });
          return;
        }
      }

      const acc: Song[] = [...firstSongs];
      songsRef.current = acc;
      setLib({ kind: 'loading', songs: acc, total });
      const offsets: number[] = [];
      for (let o = acc.length; o < total; o += PAGE) offsets.push(o);
      for (let i = 0; i < offsets.length; i += PAGE_WAVES) {
        const pages = await Promise.all(
          offsets.slice(i, i + PAGE_WAVES).map(o => ask(socket, 'songs/browse', { limit: PAGE, offset: o })),
        );
        if (!alive) return;
        for (const res of pages) {
          if (!res.ok) throw new Error('browse failed');
          acc.push(...(res.songs as unknown as Song[]));
        }
        songsRef.current = acc;
        setLib({ kind: 'loading', songs: [...acc], total });
      }
      void saveLibraryCache(room.code, libraryRev(total, acc.slice(-(total % PAGE || PAGE)) as unknown as SongSummary[]), acc as unknown as SongSummary[]);
      setLib({ kind: 'ready', songs: acc });
    };

    (async () => {
      // instant paint from cache while the network validates it
      const cached = await loadLibraryCache(room.code);
      if (alive && cached?.songs.length) {
        setLib({ kind: 'loading', songs: cached.songs as unknown as Song[] });
      }
      for (;;) {
        try { await run(); return; } catch {
          if (!alive) return;
          if (autoTries++ >= MAX_AUTO_RETRIES) break;
          await new Promise(r => setTimeout(r, 500 * 2 ** autoTries));
        }
      }
      if (alive) setLib(s => ({ kind: 'error', songs: s.songs }));
    })();
    return () => { alive = false; };
  }, [socket, room.code, libRetry]);

  if (fatal) {
    return (
      <div className="card stage-overlay-card">
        <p className="eyebrow">UQ Stage</p>
        <h2 className="center" style={{ marginTop: 10 }}>{fatal}</h2>
        <button className="btn" type="button" onClick={onLeave} style={{ marginTop: 18 }}>
          <Icon name="box-arrow-right" size={17} /> {t('stage.backToJoin')}{fatalLeaveIn > 0 ? ` (${fatalLeaveIn})` : ''}
        </button>
      </div>
    );
  }

  // night-recap card → short link: the worker stores the PNG in KV under a
  // content hash and returns a /c/<id> page whose OG tags unfurl the image.
  const shareCardLink = async (blob: Blob): Promise<string | null> => {
    try {
      const r = await fetch('/api/cards', { method: 'POST', headers: { 'content-type': 'image/png' }, body: blob });
      if (!r.ok) return null;
      const { url } = await r.json() as { url?: string };
      return url ?? null;
    } catch { return null; }
  };

  const retryLib = () => {
    setLib(s => ({ kind: 'loading', songs: s.songs, total: s.songs.length }));
    setLibRetry(t => t + 1);
  };

  if (lib.kind === 'error' && lib.songs.length === 0) {
    return (
      <div className="card stage-overlay-card">
        <p className="eyebrow">UQ Stage</p>
        <h2 className="center" style={{ marginTop: 10 }}>{t('stage.libErr.h')}</h2>
        <p className="submsg">{t('stage.libErr.p')}</p>
        <button className="btn" type="button" onClick={retryLib} style={{ marginTop: 18 }}>
          <Icon name="arrow-repeat" size={17} /> {t('stage.retry')}
        </button>
        <button className="btn secondary" type="button" onClick={onLeave} style={{ marginTop: 10 }}>
          <Icon name="box-arrow-right" size={17} /> {t('stage.backToJoin')}
        </button>
      </div>
    );
  }

  if (lib.kind === 'loading' && lib.songs.length === 0) {
    return (
      <div className="card stage-overlay-card">
        <p className="eyebrow">{room.hostName}’s Stage</p>
        <h2 className="center" style={{ marginTop: 10 }}>{t('stage.gettingSet')}</h2>
        <p className="submsg">{t('stage.loadingLib')}</p>
      </div>
    );
  }

  return (
    <div className="stage-phone">
      {lib.kind === 'loading' && (
        <div className="stage-banner" role="status">
          <Icon name="arrow-repeat" size={15} /> {lib.total ? t('stage.loadingSongs.n', { done: lib.songs.length, total: lib.total }) : t('stage.loadingSongs')}
        </div>
      )}
      {lib.kind === 'error' && (
        <div className="stage-banner warn" role="alert">
          <Icon name="exclamation-triangle-fill" size={15} /> {t('stage.libIncomplete')}
          <button className="btn secondary" type="button" onClick={retryLib} style={{ marginLeft: 8, padding: '2px 10px' }}>
            Retry
          </button>
        </div>
      )}
      {!connected && (
        <div className="stage-banner warn" role="status">
          <Icon name="exclamation-triangle-fill" size={15} /> {t('stage.reconnecting').replace('…', '')}{statusDetail ? ` — ${statusDetail}` : '…'}
          {statusDetail && <small className="err-code">{t('help.error.code')} {statusDetail}</small>}
          <a className="help-link" href="/help#offline">{t('help.link')}</a>
        </div>
      )}
      {discMs > 6_000 && (
        <div className="stage-reconnect-overlay" role="alert">
          <div className="card stage-overlay-card">
            <p className="eyebrow">{room.hostName}&rsquo;s Stage</p>
            <span className="stage-reconnect-spin"><Icon name="arrow-repeat" size={30} /></span>
            <h2 className="center" style={{ marginTop: 10 }}>{t('stage.reconnecting')}</h2>
            <p className="submsg">{statusDetail ?? t('stage.reconnectHint')}</p>
            {statusDetail && <p className="err-code"><small>{t('help.error.code')} {statusDetail}</small></p>}
            <p><a className="help-link" href="/help#offline">{t('help.link')}</a></p>
            <button className="btn secondary" type="button" onClick={onLeave} style={{ marginTop: 14 }}>
              <Icon name="box-arrow-right" size={16} /> {t('stage.leave')}
            </button>
          </div>
        </div>
      )}
      {connected && !hostOnline && (
        <div className="stage-banner" role="status">
          <Icon name="moon-fill" size={15} /> {t('stage.offline', { name: room.hostName })}
          <a className="help-link" href="/help#offline">{t('help.link')}</a>
        </div>
      )}
      <StagePhone
        songs={lib.songs}
        onClose={onLeave}
        theme={theme}
        themePref={themePref}
        onToggleTheme={onToggleTheme}
        onThemePref={onThemePref}
        onShareLink={shareCardLink}
        headerActions={
          <button
            type="button"
            className="icon-btn"
            onClick={() => setInviteOpen(true)}
            aria-label={t('stage.invite.aria')}
            title={t('stage.invite.aria')}
          >
            <i className="bi bi-share-fill" />
          </button>
        }
      />

      <SignalChip rtt={rtt} connected={connected} />
      {inviteOpen && <InviteSheet room={room} onClose={() => setInviteOpen(false)} />}
    </div>
  );
}

/** Tiny RTT gauge — three bars drop as latency climbs (good <80, ok <200). */
function SignalChip({ rtt, connected }: { rtt: number | null; connected: boolean }) {
  const t = useT();
  const bars = !connected || rtt == null ? 0 : rtt < 80 ? 3 : rtt < 200 ? 2 : 1;
  return (
    <span
      className={`sig-chip bars-${bars}`}
      role="status"
      aria-label={rtt == null ? t('stage.rtt.measuring') : t('stage.rtt.ms', { ms: rtt })}
      title={rtt == null ? t('stage.rtt.measuringShort') : t('stage.rtt.ms', { ms: rtt })}
    >
      <span /><span /><span />
    </span>
  );
}

/** QR + native share sheet — bring friends in without walking to the TV.
 *  Swipe down (or tap the backdrop) to dismiss. */
function InviteSheet({ room, onClose }: { room: RoomInfo; onClose: () => void }) {
  const t = useT();
  const url = roomUrl(room.code);
  const qr = useMemo(() => encodeQR(url, 'svg'), [url]);
  const [copied, setCopied] = useState(false);
  const [dragY, setDragY] = useState(0);
  const dragStart = useRef<number | null>(null);
  const share = () =>
    void navigator.share?.({ title: `${room.hostName}’s Stage`, text: t('stage.invite.shareTitle', { name: room.hostName }), url })
      .catch(() => {});
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { /* clipboard denied */ }
  };
  const onTouchStart = (e: React.TouchEvent) => { dragStart.current = e.touches[0].clientY; };
  const onTouchMove = (e: React.TouchEvent) => {
    if (dragStart.current == null) return;
    setDragY(Math.max(0, e.touches[0].clientY - dragStart.current));
  };
  const onTouchEnd = () => {
    if (dragY > 90) { onClose(); return; }
    setDragY(0);
    dragStart.current = null;
  };
  return (
    <div className="invite-backdrop" role="presentation" onClick={onClose}>
      <div
        className="invite-sheet card"
        role="dialog"
        aria-label={t('stage.invite.h')}
        onClick={e => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{
          transform: dragY ? `translateY(${dragY}px)` : undefined,
          opacity: dragY ? Math.max(0.4, 1 - dragY / 300) : undefined,
          transition: dragStart.current == null ? 'transform .18s ease-out, opacity .18s ease-out' : 'none',
        }}
      >
        <div className="invite-grabber" />
        <p className="eyebrow">{t('stage.invite.h')}</p>
        <h2 className="center" style={{ marginTop: 8 }}>{t('stage.invite.sub')}</h2>
        <div className="invite-qr" dangerouslySetInnerHTML={{ __html: qr }} />
        <p className="invite-code">{room.code}</p>
        {typeof navigator.share === 'function' && (
          <button type="button" className="btn" onClick={share}>
            <Icon name="box-arrow-right" size={16} /> {t('stage.invite.share')}
          </button>
        )}
        <button type="button" className="btn secondary" onClick={copy}>
          <Icon name="clipboard" size={16} /> {copied ? t('stage.invite.copied') : t('stage.invite.copy')}
        </button>
        <button type="button" className="foot-link" onClick={onClose}>{t('stage.invite.close')}</button>
      </div>
    </div>
  );
}
