import { useEffect, useState } from 'react';
import type { RoomInfo } from '../App';
import { Icon } from '../components/Icon';
import { PUBLIC_HOST, roomUrl } from '../config';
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

function micHelp(): string {
  const ua = navigator.userAgent;
  if (/safari/i.test(ua) && !/chrom|android/i.test(ua)) {
    return 'Safari: tap the aA icon in the address bar → Website Settings → Microphone → Allow, then try again.';
  }
  if (/firefox/i.test(ua)) {
    return 'Firefox: tap the lock icon in the address bar → Permissions → Microphone → Allow, then try again.';
  }
  return 'Chrome: tap the lock/tune icon in the address bar → Permissions → Microphone → Allow, then try again.';
}

/** Controller shell — status, mic test, room link. The full Stage UI lands in a later update. */
export default function ShellScreen(props: Props) {
  const { room, name, status, statusDetail, hostOnline, micRef, onLeave } = props;
  const [micOn, setMicOn] = useState(false);
  const [micErr, setMicErr] = useState<string>();
  const [level, setLevel] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => () => { micRef.current?.stop(); }, [micRef]);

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
        ? micHelp()
        : 'Could not start the microphone — make sure nothing else is using it and try again.');
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(roomUrl(room.code));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard unavailable — link is on screen anyway */ }
  };

  const statusClass = status === 'joined' ? 'ok' : status === 'error' || status === 'closed' ? '' : 'busy';

  return (
    <>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 19 }}>{name}</div>
            <div className="muted" style={{ fontSize: 13 }}>{room.hostName}&rsquo;s Stage</div>
          </div>
          <span className={`status-pill ${statusClass}`}>
            <span className="dot" />
            {STATUS_LABEL[status]}{statusDetail ? ` (${statusDetail})` : ''}
          </span>
        </div>
        <div className="room-link" style={{ marginTop: 16 }}>
          <code>{PUBLIC_HOST}/{room.code}</code>
          <button className="btn small secondary" type="button" onClick={copyLink}>
            <Icon name={copied ? 'check-circle-fill' : 'clipboard'} size={15} />{' '}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <p className="submsg" style={{ marginTop: 14 }}>
          Host is {hostOnline ? <b style={{ color: 'var(--ok)' }}>online</b> : <b style={{ color: 'var(--warn)' }}>offline</b>}
          {hostOnline ? ' — the Stage controller appears here during songs.' : ' — hang tight, it will come alive when the host connects.'}
        </p>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 8 }}>Microphone check</h3>
        <p className="mic-note" style={{ marginTop: 0 }}>
          Your mic stays on your phone — only pitch notes are sent to the host, never audio.
          Say something to see the meter move.
        </p>
        <div className="meter" aria-label="Microphone level">
          <i style={{ width: `${Math.round(level * 100)}%` }} />
        </div>
        {micErr && (
          <p className="mic-error">
            <Icon name="exclamation-triangle-fill" size={15} /> {micErr}
          </p>
        )}
        <div className="row" style={{ marginTop: 14 }}>
          <button className={`btn ${micOn ? 'secondary' : ''}`} type="button" onClick={toggleMic}>
            <Icon name="mic-fill" size={17} /> {micOn ? 'Stop mic test' : 'Test microphone'}
          </button>
        </div>
      </div>

      <button className="btn secondary" type="button" onClick={onLeave} style={{ maxWidth: 220 }}>
        Leave stage
      </button>
    </>
  );
}
