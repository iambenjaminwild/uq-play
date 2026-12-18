import { useCallback, useEffect, useRef, useState } from 'react';
import { CODE_RE } from '@uq-play/protocol';
import { Icon } from './components/Icon';
import { RelayClient, type RelayStatus } from './lib/relay';
import { MicTester } from './lib/micTest';
import JoinScreen from './screens/JoinScreen';
import InterstitialScreen from './screens/InterstitialScreen';
import ShellScreen from './screens/ShellScreen';

export interface RoomInfo {
  code: string;
  hostName: string;
  hostOnline: boolean;
  phones: number;
  maxPhones: number;
}

type Phase =
  | { kind: 'join'; prefill?: string; err?: string }
  | { kind: 'interstitial'; room: RoomInfo }
  | { kind: 'shell'; room: RoomInfo; name: string; avatar?: string };

function codeFromPath(): string | null {
  const m = /^\/([A-Za-z0-9]{4})\/?$/.exec(location.pathname);
  const c = m?.[1]?.toUpperCase();
  return c && CODE_RE.test(c) ? c : null;
}

function Wordmark() {
  return (
    <div className="wordmark" aria-label="UQ STAGE">
      <span className="wq">UQ</span>
      <span className="ws">STAGE</span>
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(
    () => (localStorage.getItem('uqtheme') as 'light' | 'dark' | null) ?? 'light',
  );
  const [phase, setPhase] = useState<Phase>(() => {
    const c = codeFromPath();
    return { kind: 'join', prefill: c ?? undefined };
  });
  const [status, setStatus] = useState<RelayStatus>('idle');
  const [statusDetail, setStatusDetail] = useState<string>();
  const [hostOnline, setHostOnline] = useState<boolean>(false);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const clientRef = useRef<RelayClient | null>(null);
  const micRef = useRef<MicTester | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('uqtheme', theme);
  }, [theme]);

  // deep link /<CODE> → auto-lookup the room and show the interstitial
  useEffect(() => {
    const c = codeFromPath();
    if (!c) return;
    void lookupRoom(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lookupRoom = useCallback(async (code: string) => {
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`).catch(() => null);
    if (!res) {
      setPhase({ kind: 'join', prefill: code, err: 'Could not reach the relay. Check your connection.' });
      return;
    }
    if (res.status === 404) {
      setPhase({ kind: 'join', prefill: code, err: 'No room with that code — check it and try again.' });
      return;
    }
    if (!res.ok) {
      setPhase({ kind: 'join', prefill: code, err: 'Something went wrong. Try again in a moment.' });
      return;
    }
    const room = (await res.json()) as RoomInfo;
    setPhase({ kind: 'interstitial', room });
  }, []);

  const join = useCallback((room: RoomInfo, name: string, avatar?: string) => {
    const client = new RelayClient(room.code, name, avatar, {
      onStatus: (s, d) => { setStatus(s); setStatusDetail(d); },
      onJoined: j => { setPlayerId(j.playerId); setHostOnline(j.hostOnline ?? false); },
      onHostOnline: setHostOnline,
      onMessage: () => {},
    });
    clientRef.current = client;
    client.connect();
    setPhase({ kind: 'shell', room, name, avatar });
  }, []);

  const leave = useCallback(() => {
    clientRef.current?.close();
    clientRef.current = null;
    micRef.current?.stop();
    micRef.current = null;
    setStatus('idle');
    setPlayerId(null);
    history.replaceState(null, '', '/');
    setPhase({ kind: 'join' });
  }, []);

  return (
    <>
      <button
        className="theme-toggle"
        type="button"
        aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
        aria-pressed={theme === 'dark'}
        onClick={() => setTheme(t => (t === 'light' ? 'dark' : 'light'))}
      >
        <Icon name={theme === 'light' ? 'moon-stars-fill' : 'sun-fill'} size={22} />
      </button>

      <div className="shell">
        <Wordmark />

        {phase.kind === 'join' && (
          <JoinScreen
            prefill={phase.prefill}
            error={phase.err}
            onSubmit={lookupRoom}
          />
        )}
        {phase.kind === 'interstitial' && (
          <InterstitialScreen
            room={phase.room}
            onJoin={join}
            onBack={() => { history.replaceState(null, '', '/'); setPhase({ kind: 'join' }); }}
          />
        )}
        {phase.kind === 'shell' && (
          <ShellScreen
            room={phase.room}
            name={phase.name}
            status={status}
            statusDetail={statusDetail}
            hostOnline={hostOnline}
            playerId={playerId}
            client={clientRef.current}
            micRef={micRef}
            onLeave={leave}
          />
        )}
      </div>
      <div className="foot">UQ STAGE — your phone is the mic</div>
    </>
  );
}
