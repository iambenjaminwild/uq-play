import { useState } from 'react';
import type { RoomInfo } from '../App';

const AVATARS = ['🎤', '🎸', '🥁', '🎹', '🦄', '🔥', '🌟', '😎', '🐸', '🍕', '🚀', '🎧'];

interface Props {
  room: RoomInfo;
  onJoin: (room: RoomInfo, name: string, avatar?: string) => void;
  onBack: () => void;
}

/** "Joining <host>'s Stage" — confirms the room before connecting (anti-phishing) */
export default function InterstitialScreen({ room, onJoin, onBack }: Props) {
  const [name, setName] = useState(() => localStorage.getItem('uqplay-name') ?? '');
  const [avatar, setAvatar] = useState<string | undefined>(() => localStorage.getItem('uqplay-avatar') ?? undefined);
  const initials = room.hostName.slice(0, 2).toUpperCase();

  const go = () => {
    const n = name.trim();
    if (!n) return;
    localStorage.setItem('uqplay-name', n);
    if (avatar) localStorage.setItem('uqplay-avatar', avatar);
    onJoin(room, n, avatar);
  };

  return (
    <div className="card" style={{ textAlign: 'center' }}>
      <div className="host-face">{initials}</div>
      <h2>Joining {room.hostName}&rsquo;s Stage</h2>
      <p className="submsg" style={{ margin: '10px 0 18px' }}>
        <span className={`online-dot ${room.hostOnline ? '' : 'off'}`}>
          {room.hostOnline ? 'Host is online' : 'Host is offline — you can still join and wait'}
        </span>
        <br />
        <span className="faint">{room.phones}/{room.maxPhones} players connected · code {room.code}</span>
      </p>

      <input
        className="field"
        placeholder="Your name"
        value={name}
        maxLength={20}
        onChange={e => setName(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && go()}
        aria-label="Your name"
      />

      <p className="faint" style={{ margin: '14px 0 8px' }}>Pick an avatar (optional)</p>
      <div className="avatar-row">
        {AVATARS.map(a => (
          <button
            key={a}
            type="button"
            className={`avatar-pick ${avatar === a ? 'sel' : ''}`}
            onClick={() => setAvatar(a === avatar ? undefined : a)}
            aria-label={`Avatar ${a}`}
          >
            {a}
          </button>
        ))}
      </div>

      <div className="row" style={{ marginTop: 20 }}>
        <button className="btn ghost" type="button" onClick={onBack}>Back</button>
        <button className="btn" type="button" onClick={go} disabled={!name.trim()}>
          Join {room.hostName}&rsquo;s Stage
        </button>
      </div>
    </div>
  );
}
