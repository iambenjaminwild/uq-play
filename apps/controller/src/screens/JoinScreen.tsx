import { useEffect, useRef, useState } from 'react';
import { CODE_ALPHABET, CODE_LENGTH, CODE_RE } from '@uq-play/protocol';

interface Props {
  prefill?: string;
  error?: string;
  onSubmit: (code: string) => void;
}

/** 5-char code input — auto-uppercase, big touch targets, filters to the safe alphabet */
export default function JoinScreen({ prefill, error, onSubmit }: Props) {
  const [code, setCode] = useState(prefill ?? '');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!prefill) inputRef.current?.focus();
  }, [prefill]);

  useEffect(() => {
    if (prefill && CODE_RE.test(prefill)) {
      // deep link — submit straight away
      setBusy(true);
      onSubmit(prefill);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clean = (v: string) =>
    v.toUpperCase().split('').filter(ch => CODE_ALPHABET.includes(ch)).slice(0, CODE_LENGTH).join('');

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (code.length !== CODE_LENGTH) return;
    setBusy(true);
    onSubmit(code);
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2 style={{ textAlign: 'center' }}>Join the Stage</h2>
      <p className="submsg">Enter the 5-letter room code shown on the TV</p>

      <div className="code-input">
        <input
          ref={inputRef}
          className="code-single"
          style={{ letterSpacing: '0.6em', paddingLeft: 'calc(10px + 0.6em)' }}
          value={code}
          onChange={e => setCode(clean(e.target.value))}
          onKeyDown={e => e.key === 'Enter' && submit()}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={CODE_LENGTH}
          placeholder="•••••"
          aria-label="Room code"
        />
      </div>

      {error && <p style={{ color: 'var(--err)', textAlign: 'center', fontWeight: 600, fontSize: 14 }}>{error}</p>}

      <button className="btn" type="submit" disabled={code.length !== CODE_LENGTH || busy}>
        {busy ? 'Checking…' : 'Find Room'}
      </button>
    </form>
  );
}
