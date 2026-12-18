import { useEffect, useRef, useState } from 'react';
import { CODE_ALPHABET, CODE_LENGTH, CODE_RE } from '@uq-play/protocol';

interface Props {
  prefill?: string;
  error?: string;
  onSubmit: (code: string) => void;
}

const clean = (v: string) =>
  v.toUpperCase().split('').filter(ch => CODE_ALPHABET.includes(ch)).slice(0, CODE_LENGTH);

/** Room code entry — five big square tiles, one char each. */
export default function JoinScreen({ prefill, error, onSubmit }: Props) {
  const [tiles, setTiles] = useState<string[]>(() => {
    const chars = clean(prefill ?? '');
    return Array.from({ length: CODE_LENGTH }, (_, i) => chars[i] ?? '');
  });
  const [busy, setBusy] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const code = tiles.join('');

  useEffect(() => {
    if (!prefill) refs.current[0]?.focus();
    else if (CODE_RE.test(prefill)) {
      setBusy(true);
      onSubmit(prefill);
    }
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
    const focusTo = Math.min(i + chars.length, CODE_LENGTH - 1);
    if (chars.length === 1 && i < CODE_LENGTH - 1) refs.current[i + 1]?.focus();
    else refs.current[focusTo]?.focus();
  };

  const onKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !tiles[i] && i > 0) {
      refs.current[i - 1]?.focus();
      setTile(i - 1, '');
    }
    if (e.key === 'Enter' && code.length === CODE_LENGTH) submit();
    if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    if (e.key === 'ArrowRight' && i < CODE_LENGTH - 1) refs.current[i + 1]?.focus();
  };

  const onPaste = (i: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    onInput(i, e.clipboardData.getData('text'));
  };

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (code.length !== CODE_LENGTH) return;
    setBusy(true);
    onSubmit(code);
  };

  return (
    <form className="card" onSubmit={submit}>
      <p className="eyebrow">Join the stage</p>
      <h2 className="center" style={{ marginTop: 10 }}>Grab the mic</h2>
      <p className="submsg">Enter the 5-letter room code shown on the TV</p>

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

      {error && <p className="mic-error center" style={{ marginTop: 10 }}>{error}</p>}

      <button className="btn" type="submit" disabled={code.length !== CODE_LENGTH || busy}>
        {busy ? 'Checking…' : 'Find room'}
      </button>
    </form>
  );
}
