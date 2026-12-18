import { useCallback, useEffect, useRef, useState } from 'react';
import { CODE_PATH_RE } from '@uq-play/protocol';
import { Icon } from './components/Icon';
import { RelayClient, type RelayStatus } from './lib/relay';
import { MicTester } from './lib/micTest';
import type { RoomInfo } from './lib/useRoomPreview';
import JoinScreen from './screens/JoinScreen';
import ShellScreen from './screens/ShellScreen';

export type { RoomInfo };

type Phase =
  | { kind: 'join'; prefill?: string }
  | { kind: 'shell'; room: RoomInfo; name: string; avatar?: string };

/** /<CODE> deep link — the matcher is derived from CODE_ALPHABET + CODE_LENGTH
 *  in the protocol package, so a code-length change can't skew the two. */
function codeFromPath(): string | null {
  return CODE_PATH_RE.exec(location.pathname)?.[1] ?? null;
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
            onJoin={join}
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
