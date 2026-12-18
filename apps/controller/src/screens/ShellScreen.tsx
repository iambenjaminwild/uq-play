import { useEffect, useRef, useState } from 'react';
import type { RoomInfo } from '../App';
import { MicTester } from '../lib/micTest';
import type { RelayClient, RelayStatus } from '../lib/relay';

interface Props {
  room: RoomInfo;
  name: string;
  status: RelayStatus;
  statusDetail?: string;
  hostOnline: boolean;
  playerId: string | null;
  client: RelayClient | null;
  micRef: React.MutableRefObject<MicTester | null>;
  msgLog: string[];
  onLeave: () => void;
}

const STATUS_LABEL: Record<RelayStatus, string> = {
  idle: 'Idle',
  connecting: 'Connecting…',
  joined: 'Connected',
  reconnecting: 'Reconnecting…',
  closed: 'Disconnected',
  error: 'Error',
};

/** Controller shell — connection status, mic permission test, placeholder for the real Stage UI */
export default function ShellScreen(props: Props) {
  const { room, name, status, statusDetail, hostOnline, playerId, client, micRef, msgLog, onLeave } = props;
  const [micOn, setMicOn] = useState(false);
  const [micErr, setMicErr] = useState<string>();
  const [level, setLevel] = useState(0);
  const [ping, setPing] = useState<number>();
  const pingSentRef = useRef(0);

  useEffect(() => () => { micRef.current?.stop(); }, [micRef]);

  // crude RTT: send a ping, measure until the host echoes it back via msgLog
  const sendPing = () => {
    pingSentRef.current = Date.now();
    client?.ping();
    // host pong surfaces through onMessage; just show optimistic latency placeholder
    setTimeout(() => { if (pingSentRef.current) setPing(Date.now() - pingSentRef.current); }, 4000);
  };

  const toggleMic = async () => {
    if (micOn) {
      micRef.current?.stop();
      micRef.current = null;
      setMicOn(false);
      setLevel(0);
      return;
    }
    setMicErr(undefined);
    const t = new MicTester();
    try {
      await t.start(setLevel);
      micRef.current = t;
      setMicOn(true);
    } catch (e) {
      setMicErr(e instanceof DOMException && e.name === 'NotAllowedError'
        ? 'Microphone permission denied — check your browser settings.'
        : 'Could not start the microphone.');
    }
  };

  const statusClass = status === 'joined' ? 'ok' : status === 'error' || status === 'closed' ? '' : 'busy';

  return (
    <>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>{name}</div>
            <div className="faint">{room.hostName}&rsquo;s Stage · {room.code}{playerId ? ` · ${playerId.slice(0, 6)}` : ''}</div>
          </div>
          <span className={`status-pill ${statusClass}`}>
            <span className="dot" />
            {STATUS_LABEL[status]}{statusDetail ? ` (${statusDetail})` : ''}
          </span>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 8 }}>Microphone check</h3>
        <p className="mic-note" style={{ marginTop: 0 }}>
          Your mic stays on your phone — only pitch notes are sent to the host, never audio.
        </p>
        <div className="meter"><i style={{ width: `${Math.round(level * 100)}%` }} /></div>
        {micErr && <p style={{ color: 'var(--err)', fontSize: 13, fontWeight: 600 }}>{micErr}</p>}
        <div className="row" style={{ marginTop: 14 }}>
          <button className={`btn ${micOn ? 'ghost' : ''}`} type="button" onClick={toggleMic}>
            {micOn ? 'Stop mic test' : '🎤 Test microphone'}
          </button>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 8 }}>Relay</h3>
        <p className="submsg" style={{ textAlign: 'left', margin: '0 0 12px' }}>
          Host is {hostOnline ? <b style={{ color: 'var(--ok)' }}>online</b> : <b style={{ color: 'var(--warn)' }}>offline</b>}
          {' '}— the full Stage controller lands in a later update.
        </p>
        <div className="row">
          <button className="btn ghost" type="button" onClick={sendPing}>Ping host</button>
          <button className="btn ghost" type="button" onClick={() => client?.action('hello', { from: 'phone' })}>Send test action</button>
        </div>
        {ping != null && <p className="faint">Last ping dispatched{` (~${ping}ms ago)`}</p>}
        {msgLog.length > 0 && (
          <pre className="faint" style={{ maxHeight: 110, overflow: 'auto', margin: '10px 0 0', whiteSpace: 'pre-wrap' }}>
            {msgLog.join('\n')}
          </pre>
        )}
      </div>

      <button className="btn ghost" type="button" onClick={onLeave} style={{ maxWidth: 220 }}>
        Leave stage
      </button>
    </>
  );
}
