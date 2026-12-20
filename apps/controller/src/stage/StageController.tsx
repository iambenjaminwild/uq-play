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
import { useEffect, useRef, useState } from 'react';
import '@uq-stage/shared/stage.css';
import { Icon } from '../components/Icon';
import { ask } from '@uq-stage/shared';
import type { RelaySocket } from '@uq-stage/shared';
import type { RoomInfo } from '../lib/useRoomPreview';
import { setStageSocket, type Song } from '@uq-stage/shared';
import { StagePhone } from '@uq-stage/shared';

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
const PAGE_WAVES = 4;

type LibraryState =
  | { kind: 'loading'; got: number; total?: number }
  | { kind: 'ready'; songs: Song[] }
  | { kind: 'error' };

function fatalMessage(status: string, detail?: string): string | null {
  if (status !== 'error' && status !== 'closed') return null;
  const d = (detail ?? '').toLowerCase();
  if (d.includes('full')) return 'That room is full — ask the host to free a seat.';
  if (d.includes('closed') || d.includes('expired')) return 'This room has closed.';
  if (d.includes('removed') || d.includes('kicked')) return 'You were removed from this room.';
  if (status === 'error') return detail ? `Connection problem — ${detail}` : 'Connection problem.';
  return null;
}

export default function StageController({ room, name, socket, onLeave, theme, themePref, onToggleTheme, onThemePref }: Props) {
  const [lib, setLib] = useState<LibraryState>({ kind: 'loading', got: 0 });
  const [connected, setConnected] = useState(socket.connected);
  const [hostOnline, setHostOnline] = useState(socket.hostOnline);
  const [statusDetail, setStatusDetail] = useState(socket.statusDetail);
  const [fatal, setFatal] = useState<string | null>(() => fatalMessage(socket.status, socket.statusDetail));
  const [discAt, setDiscAt] = useState<number | null>(socket.connected ? null : Date.now());
  const [now, setNow] = useState(Date.now());
  const songsRef = useRef<Song[]>([]);

  // inject the socket into the ported code's getSocket()/api transport
  useEffect(() => {
    setStageSocket(socket);
    return () => setStageSocket(null);
  }, [socket]);

  // seat + voter identity for the ported code's localStorage lookups
  useEffect(() => {
    const stamp = () => {
      if (socket.id) localStorage.setItem('uq-stage-pid', socket.id);
    };
    stamp();
    socket.on('connect', stamp);
    return () => { socket.off('connect', stamp); };
  }, [socket]);

  useEffect(() => {
    localStorage.setItem('uq-stage-name', name);
    localStorage.setItem('usdx-voter-name', name);
  }, [name]);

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
    const onState = (st: { active?: boolean }) => {
      if (st && st.active === false) setFatal('The host closed the stage.');
    };
    socket.on('connect', onConn);
    socket.on('disconnect', onDisc);
    socket.on('status', onStatus);
    socket.on('relay:host-status', onHost);
    socket.on('relay:error', onErr);
    socket.on('stage:state', onState);
    return () => {
      socket.off('connect', onConn);
      socket.off('disconnect', onDisc);
      socket.off('status', onStatus);
      socket.off('relay:host-status', onHost);
      socket.off('relay:error', onErr);
      socket.off('stage:state', onState);
    };
  }, [socket]);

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

  // page the whole slim library in — first page learns the total, then the
  // rest fan out a few at a time (sequential paging was the slowest part of
  // joining a big library over the relay; host caps at 50/page)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const first = await ask(socket, 'songs/browse', { limit: PAGE, offset: 0 });
        if (!alive) return;
        if (!first.ok) throw new Error('browse failed');
        const total = first.total;
        const acc: Song[] = [...(first.songs as unknown as Song[])];
        songsRef.current = acc;
        setLib({ kind: 'loading', got: acc.length, total });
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
          setLib({ kind: 'loading', got: acc.length, total });
        }
        if (alive) setLib({ kind: 'ready', songs: acc });
      } catch {
        if (alive) setLib({ kind: 'error' });
      }
    })();
    return () => { alive = false; };
  }, [socket]);

  if (fatal) {
    return (
      <div className="card stage-overlay-card">
        <p className="eyebrow">UQ Stage</p>
        <h2 className="center" style={{ marginTop: 10 }}>{fatal}</h2>
        <button className="btn" type="button" onClick={onLeave} style={{ marginTop: 18 }}>
          <Icon name="box-arrow-right" size={17} /> Back to join{fatalLeaveIn > 0 ? ` (${fatalLeaveIn})` : ''}
        </button>
      </div>
    );
  }

  if (lib.kind === 'error') {
    return (
      <div className="card stage-overlay-card">
        <p className="eyebrow">UQ Stage</p>
        <h2 className="center" style={{ marginTop: 10 }}>Couldn’t load the song list</h2>
        <p className="submsg">The stage is reachable but the library request failed.</p>
        <button className="btn" type="button" onClick={onLeave} style={{ marginTop: 18 }}>
          <Icon name="box-arrow-right" size={17} /> Back to join
        </button>
      </div>
    );
  }

  if (lib.kind === 'loading') {
    return (
      <div className="card stage-overlay-card">
        <p className="eyebrow">{room.hostName}’s Stage</p>
        <h2 className="center" style={{ marginTop: 10 }}>Getting set…</h2>
        <p className="submsg">
          Loading the song library{lib.total ? ` — ${lib.got}/${lib.total}` : lib.got ? ` — ${lib.got}` : ''}
        </p>
      </div>
    );
  }

  return (
    <div className="stage-phone">
      {!connected && (
        <div className="stage-banner warn" role="status">
          <Icon name="exclamation-triangle-fill" size={15} /> Reconnecting{statusDetail ? ` — ${statusDetail}` : '…'}
        </div>
      )}
      {discMs > 6_000 && (
        <div className="stage-reconnect-overlay" role="alert">
          <div className="card stage-overlay-card">
            <p className="eyebrow">{room.hostName}&rsquo;s Stage</p>
            <span className="stage-reconnect-spin"><Icon name="arrow-repeat" size={30} /></span>
            <h2 className="center" style={{ marginTop: 10 }}>Reconnecting…</h2>
            <p className="submsg">{statusDetail ?? 'Still trying to reach the stage — keep this screen open.'}</p>
            <button className="btn secondary" type="button" onClick={onLeave} style={{ marginTop: 14 }}>
              <Icon name="box-arrow-right" size={16} /> Leave room
            </button>
          </div>
        </div>
      )}
      {connected && !hostOnline && (
        <div className="stage-banner" role="status">
          <Icon name="moon-fill" size={15} /> {room.hostName}’s Stage is offline — waiting for the host…
        </div>
      )}
      <StagePhone songs={lib.songs} onClose={onLeave} theme={theme} themePref={themePref} onToggleTheme={onToggleTheme} onThemePref={onThemePref} />
    </div>
  );
}
