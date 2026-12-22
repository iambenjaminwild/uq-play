import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export type InfoPageId = 'about' | 'help';

type Props = {
  theme: 'light' | 'dark';
  themePref: 'auto' | 'light' | 'dark';
  onThemePref: (p: 'auto' | 'light' | 'dark') => void;
  onOpenPage: (p: InfoPageId) => void;
};

const THEME_OPTS = [
  { id: 'auto', label: 'Auto' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
] as const;

/** Top bar for the pre-stage screens — brand + hamburger nav. Padding/blur
 *  deliberately mirror `.stage-tv-header` so the join screen and the stage
 *  share the same chrome height. */
export default function SiteHeader({ theme, themePref, onThemePref, onOpenPage }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const page = (p: InfoPageId) => { setOpen(false); onOpenPage(p); };

  return (
    <header className="site-header" ref={wrapRef}>
      <a className="site-brand" href="/" aria-label="UQ STAGE home">
        <span className="wq">UQ</span>
        <span className="ws">STAGE</span>
      </a>
      <button
        type="button"
        className="site-menu-btn"
        aria-label="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        <Icon name={open ? 'x-lg' : 'list'} size={20} />
      </button>

      {open && (
        <nav className="site-menu" role="menu" aria-label="Site menu">
          <button type="button" className="site-menu-item" role="menuitem" onClick={() => page('about')}>
            <Icon name="info-circle" size={16} /> About UQ Stage
          </button>
          <button type="button" className="site-menu-item" role="menuitem" onClick={() => page('help')}>
            <Icon name="question-circle" size={16} /> Help &amp; joining
          </button>
          <a className="site-menu-item" role="menuitem" href="/privacy.html" onClick={() => setOpen(false)}>
            <Icon name="shield-lock" size={16} /> Privacy
          </a>
          <a className="site-menu-item" role="menuitem" href="/licensing.html" onClick={() => setOpen(false)}>
            <Icon name="file-text" size={16} /> Licensing
          </a>
          <div className="site-menu-theme" role="group" aria-label="Theme">
            <Icon name={theme === 'dark' ? 'moon-stars-fill' : 'sun-fill'} size={15} />
            {THEME_OPTS.map(o => (
              <button
                key={o.id}
                type="button"
                className={`site-menu-theme-opt${themePref === o.id ? ' on' : ''}`}
                aria-pressed={themePref === o.id}
                onClick={() => onThemePref(o.id)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
