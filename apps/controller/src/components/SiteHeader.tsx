import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { useT } from '../i18n';
import { forgetMe } from '../lib/forgetMe';

export type InfoPageId = 'about' | 'help' | 'whatsnew' | 'host';

type Props = {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenPage: (p: InfoPageId) => void;
  /** shows the same back button the static pages get — pinned left while a
   *  sub-page (info overlay) is open */
  onBack?: () => void;
  /** dot on the menu icon while a newer deployed build hasn't been seen
   *  (clears when the user opens What's New) */
  updateDot?: boolean;
};

/** Top bar for the pre-stage screens — same vertical rhythm as the stage's
 *  `.stage-tv-header` so join and stage share one header height. Closed: just
 *  the theme icon and the hamburger. Open: a full-screen menu carrying the
 *  brand and the site links. */
export default function SiteHeader({ theme, onToggleTheme, onOpenPage, onBack, updateDot }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const firstItem = useRef<HTMLAnchorElement | HTMLButtonElement | null>(null);

  const close = () => {
    if (closing) return;
    setClosing(true);
    setTimeout(() => { setOpen(false); setClosing(false); }, 170);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    firstItem.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const page = (p: InfoPageId) => { setOpen(false); onOpenPage(p); };

  const themeBtn = (
    <button
      type="button"
      className="site-hdr-btn"
      aria-label={theme === 'light' ? t('menu.theme.dark') : t('menu.theme.light')}
      aria-pressed={theme === 'dark'}
      onClick={onToggleTheme}
    >
      <Icon name={theme === 'light' ? 'moon-stars-fill' : 'sun-fill'} size={20} />
    </button>
  );

  return (
    <>
      <header className={`site-header${onBack ? ' has-back' : ''}`}>
        {onBack && (
          <button
            type="button"
            className="site-hdr-btn site-back-btn"
            aria-label={t('page.back')}
            onClick={onBack}
          >
            <Icon name="arrow-left" size={20} />
          </button>
        )}
        <div className="site-hdr-actions">
          {themeBtn}
          <button
            type="button"
            className="site-hdr-btn"
            aria-label={t('menu.open')}
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Icon name="list" size={22} />
            {updateDot && <span className="site-menu-dot" aria-hidden="true" />}
          </button>
        </div>
      </header>

      {open && (
        <nav className={`site-menu-full${closing ? ' closing' : ''}`} aria-label="Site menu">
          <div className="site-menu-top">
            <div className="site-hdr-actions">
              {themeBtn}
              <button
                type="button"
                className="site-hdr-btn"
                aria-label={t('menu.close')}
                onClick={close}
              >
                <Icon name="x-lg" size={20} />
              </button>
            </div>
          </div>
          <div className="site-menu-body">
            <div className="site-brand-row">
              <div className="site-brand" aria-label="UQ STAGE">
                <span className="wq">UQ</span>
                <span className="ws">STAGE</span>
              </div>
              <span className="site-alpha">ALPHA</span>
            </div>
            <button
              type="button"
              ref={el => { firstItem.current = el; }}
              className="site-menu-item"
              onClick={() => page('about')}
            >
              <Icon name="info-circle" size={20} /> {t('menu.about')}
            </button>
            <button type="button" className="site-menu-item" onClick={() => page('help')}>
              <Icon name="question-circle" size={20} /> {t('menu.help')}
            </button>
            <button type="button" className="site-menu-item" onClick={() => page('whatsnew')}>
              <Icon name="star-fill" size={20} /> {t('menu.whatsnew')}
            </button>
            <a className="site-menu-item" href="/privacy.html">
              <Icon name="shield-lock" size={20} /> {t('menu.privacy')}
            </a>
            <a className="site-menu-item" href="/licensing.html">
              <Icon name="file-text" size={20} /> {t('menu.licensing')}
            </a>
            <div className="site-menu-sep"><span>{t('menu.host')}</span></div>
            <button type="button" className="site-menu-item" onClick={() => page('host')}>
              <Icon name="rocket-takeoff-fill" size={20} /> {t('menu.host.how')}
            </button>
            <a className="site-menu-item" href="https://ultraqueue.benjaminwild.co.uk/" target="_blank" rel="noopener">
              <Icon name="boombox-fill" size={20} /> {t('menu.uq')}
            </a>
            <a className="site-menu-item" href="https://ultraqueue.benjaminwild.co.uk/download.html" target="_blank" rel="noopener">
              <Icon name="download" size={20} /> {t('menu.download')}
            </a>
            <div className="site-menu-sep"><span>{t('menu.privacy')}</span></div>
            <button
              type="button"
              className="site-menu-item"
              onClick={() => {
                if (!window.confirm(t('forget.confirm'))) return;
                void forgetMe().then(() => location.reload());
              }}
            >
              <Icon name="x-lg" size={20} /> {t('menu.forget')}
            </button>
            <div className="site-menu-foot">v{__APP_VERSION__} · {__APP_COMMIT__}</div>
          </div>
        </nav>
      )}
    </>
  );
}
