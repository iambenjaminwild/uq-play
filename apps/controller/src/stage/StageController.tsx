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
import './stage.css';
import { Icon } from '../components/Icon';
import { ask } from '../lib/reqPaths';
import type { RelaySocket } from '../lib/relaySocket';
import type { RoomInfo } from '../lib/useRoomPreview';
import { setStageSocket, type Song } from './api';
import { StagePhone } from './StagePhone';

interface Props {
  room: RoomInfo;
  name: string;
  socket: RelaySocket;
  onLeave: () => void;
}

const PAGE = 50;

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

export default function StageController({ room, name, socket, onLeave }: Props) {
  const [lib, setLib] = useState<LibraryState>({ kind: 'loading', got: 0 });
  const [connected, setConnected] = useState(socket.connected);
  const [hostOnline, setHostOnline] = useState(socket.hostOnline);
  const [fatal, setFatal] = useState<string | null>(() => fatalMessage(socket.status, socket.statusDetail));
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
    const onConn = () => { setConnected(true); setFatal(null); };
    const onDisc = () => setConnected(false);
    const onHost = (online: boolean) => setHostOnline(online);
    const onErr = (s: string, d?: string) => setFatal(fatalMessage(s, d));
    socket.on('connect', onConn);
    socket.on('disconnect', onDisc);
    socket.on('relay:host-status', onHost);
    socket.on('relay:error', onErr);
    return () => {
      socket.off('connect', onConn);
      socket.off('disconnect', onDisc);
      socket.off('relay:host-status', onHost);
      socket.off('relay:error', onErr);
    };
  }, [socket]);

  // page the whole slim library in (songs/browse caps at 50/page)
  useEffect(() => {
    let alive = true;
    (async () => {
      const acc: Song[] = [];
      let offset = 0;
      let total = Infinity;
      try {
        while (offset < total) {
          const res = await ask(socket, 'songs/browse', { limit: PAGE, offset });
          if (!alive) return;
          if (!res.ok) throw new Error('browse failed');
          acc.push(...(res.songs as unknown as Song[]));
          total = res.total;
          offset += res.songs.length || PAGE;
          if (res.songs.length === 0) break;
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
          <Icon name="box-arrow-right" size={17} /> Back to join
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
          <Icon name="exclamation-triangle-fill" size={15} /> Reconnecting…
        </div>
      )}
      {connected && !hostOnline && (
        <div className="stage-banner" role="status">
          <Icon name="moon-fill" size={15} /> {room.hostName}’s Stage is offline — waiting for the host…
        </div>
      )}
      <StagePhone songs={lib.songs} onClose={onLeave} />
    </div>
  );
}
