import { useEffect, useRef, useState } from 'react';
import { CODE_ALPHABET, CODE_LENGTH, CODE_RE } from '@uq-play/protocol';
import { Icon } from '../components/Icon';
import { useRoomPreview, type RoomInfo } from '../lib/useRoomPreview';

interface Props {
  prefill?: string;
  onJoin: (room: RoomInfo, name: string) => void;
}

const NAME_KEY = 'uqname';
const NAME_MAX = 16;

const clean = (v: string) =>
  v.toUpperCase().split('').filter(ch => CODE_ALPHABET.includes(ch)).slice(0, CODE_LENGTH);

/** collapse inner whitespace + trim — a name is 1–16 printable chars */
const cleanName = (v: string) => v.replace(/\s+/g, ' ').trim();

/** Room code tiles + name on one screen — the old interstitial step is gone. */
export default function JoinScreen({ prefill, onJoin }: Props) {
  const [tiles, setTiles] = useState<string[]>(() => {
    const chars = clean(prefill ?? '');
    return Array.from({ length: CODE_LENGTH }, (_, i) => chars[i] ?? '');
  });
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [joining, setJoining] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const code = tiles.join('');
  const preview = useRoomPreview(code);
  const validName = cleanName(name);
  const nameOk = validName.length >= 1 && validName.length <= NAME_MAX;

  // deep link /<CODE>: tiles come prefilled — jump straight to the name field
  useEffect(() => {
    if (prefill && CODE_RE.test(prefill)) nameRef.current?.focus();
    else refs.current[0]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setTile = (i: number, ch: string) => {
    setTiles(prev => prev.map((t, j) => (j === i ? ch : t)));
  };

  const onInput = (i: number, v: string) => {
    const chars = clean(v);
    if (chars.length === 0) { setTile(i, ''); return; }
    // typing or pasting — fill forward from this tile
    setTiles(prev => {
      const next = [...prev];
      for (let k = 0; k < chars.length && i + k < CODE_LENGTH; k++) next[i + k] = chars[k]!;
      return next;
    });
    if (i + chars.length >= CODE_LENGTH) nameRef.current?.focus();
    else refs.current[i + chars.length]?.focus();
  };

  const onKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !tiles[i] && i > 0) {
      refs.current[i - 1]?.focus();
      setTile(i - 1, '');
    }
    if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    if (e.key === 'ArrowRight' && i < CODE_LENGTH - 1) refs.current[i + 1]?.focus();
    if (e.key === 'Enter') nameRef.current?.focus();
  };

  const onPaste = (i: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    onInput(i, e.clipboardData.getData('text'));
  };

  const canJoin = preview.kind === 'found' && preview.room.hostOnline && nameOk;

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canJoin || preview.kind !== 'found') return;
    setJoining(true);
    localStorage.setItem(NAME_KEY, validName);
    onJoin(preview.room, validName);
  };

  return (
    <form className="card" onSubmit={submit}>
      <p className="eyebrow">Join the stage</p>
      <h2 className="center" style={{ marginTop: 10 }}>Grab the mic</h2>
      <p className="submsg">Enter the {CODE_LENGTH}-letter room code shown on the TV</p>

      <div className="code-tiles" role="group" aria-label="Room code">
        {tiles.map((t, i) => (
          <input
            key={i}
            ref={el => { refs.current[i] = el; }}
            className={t ? 'filled' : ''}
            value={t}
            onChange={e => onInput(i, e.target.value)}
            onKeyDown={e => onKey(i, e)}
            onPaste={e => onPaste(i, e)}
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={CODE_LENGTH}
            placeholder="·"
            aria-label={`Letter ${i + 1}`}
          />
        ))}
      </div>

      {/* live room status — the anti-phishing "who am I joining" check */}
      <div className="room-preview" aria-live="polite">
        {preview.kind === 'loading' && (
          <span className="preview-line muted">Checking room…</span>
        )}
        {preview.kind === 'missing' && (
          <span className="preview-line err">
            <Icon name="exclamation-triangle-fill" size={15} /> No room with that code — check the TV and try again.
          </span>
        )}
        {preview.kind === 'error' && (
          <span className="preview-line err">
            <Icon name="exclamation-triangle-fill" size={15} /> Couldn’t reach the relay — check your connection.
          </span>
        )}
        {preview.kind === 'full' && (
          <span className="preview-line warn">
            <Icon name="people-fill" size={15} /> {preview.room.hostName}’s Stage is full — ask them to free a seat.
          </span>
        )}
        {preview.kind === 'found' && (
          <span className={`preview-line ${preview.room.hostOnline ? 'ok' : 'warn'}`}>
            <Icon name={preview.room.hostOnline ? 'check-circle-fill' : 'moon-fill'} size={15} />
            {preview.room.hostOnline
              ? <b>{`Joining ${preview.room.hostName}’s Stage`}</b>
              : `${preview.room.hostName}’s Stage is offline — they’ll be right back`}
          </span>
        )}
      </div>

      <label className="eyebrow field-label" htmlFor="join-name">Your name</label>
      <input
        id="join-name"
        ref={nameRef}
        className="field"
        value={name}
        maxLength={24}
        placeholder="e.g. Ben"
        autoComplete="nickname"
        autoCapitalize="words"
        onChange={e => setName(e.target.value)}
      />
      {name.length > 0 && !nameOk && (
        <p className="mic-error">Names are 1–{NAME_MAX} characters.</p>
      )}

      <button className="btn" type="submit" disabled={!canJoin || joining} style={{ marginTop: 18 }}>
        <Icon name="mic-fill" size={17} /> {joining ? 'Joining…' : 'Join stage'}
      </button>
    </form>
  );
}
