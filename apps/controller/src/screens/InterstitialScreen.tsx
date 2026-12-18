import { useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import type { RoomInfo } from '../App';

const AVATARS: { id: IconName; label: string }[] = [
  { id: 'mic-fill', label: 'Mic' },
  { id: 'music-note-beamed', label: 'Music' },
  { id: 'boombox-fill', label: 'Boombox' },
  { id: 'star-fill', label: 'Star' },
  { id: 'fire', label: 'Fire' },
  { id: 'heart-fill', label: 'Heart' },
  { id: 'lightning-charge-fill', label: 'Lightning' },
  { id: 'trophy-fill', label: 'Trophy' },
  { id: 'emoji-sunglasses-fill', label: 'Cool' },
  { id: 'rocket-takeoff-fill', label: 'Rocket' },
];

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
      <p className="eyebrow">You&rsquo;re joining</p>
      <div className="host-face" aria-hidden>{initials}</div>
      <div className="host-name">{room.hostName}&rsquo;s Stage</div>
      <p className="submsg" style={{ margin: '12px 0 20px' }}>
        <span className={`online-dot ${room.hostOnline ? '' : 'off'}`}>
          {room.hostOnline ? 'Host is online' : 'Host is offline — join and wait anyway'}
        </span>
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

      <p className="faint" style={{ margin: '16px 0 8px', textTransform: 'uppercase', letterSpacing: '0.18em', fontWeight: 700 }}>
        Pick an avatar
      </p>
      <div className="avatar-row">
        {AVATARS.map(a => (
          <button
            key={a.id}
            type="button"
            className={`avatar-pick ${avatar === a.id ? 'sel' : ''}`}
            onClick={() => setAvatar(a.id === avatar ? undefined : a.id)}
            aria-label={`Avatar: ${a.label}`}
            aria-pressed={avatar === a.id}
          >
            <Icon name={a.id} size={24} />
          </button>
        ))}
      </div>

      <button className="btn" type="button" onClick={go} disabled={!name.trim()} style={{ marginTop: 22 }}>
        Join
      </button>
      <button className="link-btn" type="button" onClick={onBack}>
        Not you? Go back
      </button>
    </div>
  );
}
