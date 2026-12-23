import { useEffect, useRef, useState } from 'react';
import { CODE_LENGTH, CODE_RE } from '@uq-play/protocol';
import { Icon } from '../components/Icon';
import { applyTileInput, cleanCode } from '../lib/codeTiles';
import { cleanName, NAME_KEY, NAME_MAX, nameOk } from '../lib/nameRules';
import { useRoomPreview, type RoomInfo } from '../lib/useRoomPreview';
import { inAppBrowser } from '../lib/helpData';
import { useT } from '../i18n';

interface Props {
  prefill?: string;
  onJoin: (room: RoomInfo, name: string, pin?: string) => void;
  onDemo?: (name?: string) => void;
}

/** Room code tiles + name on one screen — the old interstitial step is gone. */
export default function JoinScreen({ prefill, onJoin, onDemo }: Props) {
  const t = useT();
  const [tiles, setTiles] = useState<string[]>(() => {
    const chars = cleanCode(prefill ?? '');
    return Array.from({ length: CODE_LENGTH }, (_, i) => chars[i] ?? '');
  });
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [pin, setPin] = useState('');
  const [joining, setJoining] = useState(false);
  const [shake, setShake] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const code = tiles.join('');
  const preview = useRoomPreview(code);
  const validName = cleanName(name);

  // deep link /<CODE>: tiles come prefilled — jump straight to the name field
  useEffect(() => {
    if (prefill && CODE_RE.test(prefill)) nameRef.current?.focus();
    else refs.current[0]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // warm the lazy stage chunk as soon as a real room resolves — by the time
  // the guest types a name + taps Join, the bundle is usually already cached
  useEffect(() => {
    if (preview.kind !== 'found') return;
    void import('../stage/StageController');
  }, [preview.kind]);

  // shake the tiles whenever a lookup comes back "no such room"
  const invalid = preview.kind === 'missing';
  useEffect(() => {
    if (!invalid) return;
    setShake(true);
    const t = setTimeout(() => setShake(false), 480);
    return () => clearTimeout(t);
  }, [invalid, code]);

  const setTile = (i: number, ch: string) => {
    setTiles(prev => prev.map((t, j) => (j === i ? ch : t)));
  };

  const onInput = (i: number, v: string) => {
    const r = applyTileInput(tiles, i, v);
    setTiles(r.tiles);
    if (r.focusIndex === null) nameRef.current?.focus();
    else refs.current[r.focusIndex]?.focus();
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

  const needsPin = preview.kind === 'found' && !!preview.room.requiresPin;
  const canJoin = preview.kind === 'found' && preview.room.hostOnline && !preview.room.locked && nameOk(name) && (!needsPin || pin.trim().length > 0);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canJoin || preview.kind !== 'found') return;
    setJoining(true);
    localStorage.setItem(NAME_KEY, validName);
    onJoin(preview.room, validName, needsPin ? pin.trim() : undefined);
  };

  return (
    <form className="card" onSubmit={submit}>
      <div className="wordmark card-brand" aria-label="UQ STAGE">
        <span className="wq">UQ</span>
        <span className="ws">STAGE</span>
      </div>
      <p className="eyebrow">{t('join.eyebrow')}</p>
      <h2 className="center" style={{ marginTop: 10 }}>{t('join.title')}</h2>
      <p className="submsg">{t('join.sub', { n: CODE_LENGTH })}</p>

      {inAppBrowser() && (
        <div className="notice warn" role="alert" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span>{t('join.inapp', { app: inAppBrowser()! })}</span>
          <button
            type="button"
            className="btn small secondary"
            onClick={() => void navigator.clipboard?.writeText(location.href)}
          >
            <Icon name="clipboard" size={14} /> {t('join.copylink')}
          </button>
        </div>
      )}

      <div className={`code-tiles${shake ? ' shake' : ''}`} role="group" aria-label="Room code">
        {tiles.map((tile, i) => (
          <input
            key={i}
            ref={el => { refs.current[i] = el; }}
            className={tile ? 'filled' : ''}
            value={tile}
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
            aria-label={t('join.letter', { i: i + 1 })}
            aria-invalid={invalid || undefined}
          />
        ))}
      </div>

      {/* live room status — the anti-phishing "who am I joining" check */}
      <div className="room-preview" aria-live="polite">
        {preview.kind === 'loading' && (
          <span className="preview-line muted">{t('join.checking')}</span>
        )}
        {preview.kind === 'missing' && (
          <span className="preview-line err">
            <Icon name="exclamation-triangle-fill" size={15} /> {t('join.missing')}
            <a className="help-link" href="/help#room-code">{t('help.link')}</a>
          </span>
        )}
        {preview.kind === 'error' && (
          <span className="preview-line err">
            <Icon name="exclamation-triangle-fill" size={15} /> {t('join.error')}
          </span>
        )}
        {preview.kind === 'full' && (
          <span className="preview-line warn">
            <Icon name="people-fill" size={15} /> {t('join.full', { name: preview.room.hostName })}
            <a className="help-link" href="/help#full-locked">{t('help.link')}</a>
          </span>
        )}
        {preview.kind === 'found' && preview.room.locked && (
          <span className="preview-line warn">
            <Icon name="lock-fill" size={15} /> {t('join.locked', { name: preview.room.hostName })}
            <a className="help-link" href="/help#full-locked">{t('help.link')}</a>
          </span>
        )}
        {preview.kind === 'found' && !preview.room.locked && (
          <span className={`preview-line ${preview.room.hostOnline ? 'ok' : 'warn'}`}>
            <Icon name={preview.room.hostOnline ? 'check-circle-fill' : 'moon-fill'} size={15} />
            {preview.room.hostOnline
              ? <b>{t('join.found', { name: preview.room.hostName })}</b>
              : t('join.offline', { name: preview.room.hostName })}
          </span>
        )}
      </div>

      <label className="eyebrow field-label" htmlFor="join-name">{t('join.name')}</label>
      <input
        id="join-name"
        ref={nameRef}
        className="field"
        value={name}
        maxLength={24}
        placeholder={t('join.namePh')}
        autoComplete="nickname"
        autoCapitalize="words"
        onChange={e => setName(e.target.value)}
      />
      {name.length > 0 && !nameOk(name) && (
        <p className="mic-error">{t('join.nameErr', { max: NAME_MAX })}</p>
      )}

      {needsPin && (
        <>
          <label className="eyebrow field-label" htmlFor="join-pin">{t('join.pin')}</label>
          <input
            id="join-pin"
            className="field"
            value={pin}
            maxLength={32}
            placeholder={t('join.pinPh')}
            autoComplete="off"
            inputMode="numeric"
            onChange={e => setPin(e.target.value)}
          />
        </>
      )}

      <button className="btn" type="submit" disabled={!canJoin || joining} style={{ marginTop: 18 }}>
        <Icon name="mic-fill" size={17} /> {joining ? t('join.joining') : t('join.btn')}
      </button>

      {onDemo && (
        <button
          className="demo-link"
          type="button"
          onClick={() => onDemo(validName || 'Guest')}
        >
          <Icon name="rocket-takeoff-fill" size={15} /> {t('join.demo')}
        </button>
      )}
    </form>
  );
}
