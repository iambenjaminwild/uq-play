import { useEffect, useState } from 'react';
import { getConsent, setConsent } from '../lib/consent';
import { useT } from '../i18n';

/**
 * Consent banner + settings. The app has no cookies or trackers — it uses
 * browser local storage, so the banner is honest about what's stored:
 * essential keys keep your seat/theme, optional is the avatar image cache.
 */
export default function CookieConsent() {
  const t = useT();
  const [visible, setVisible] = useState(() => getConsent() === null);
  const [settings, setSettings] = useState(false);

  // "Cookies" link in the footer reopens the settings modal
  useEffect(() => {
    const open = () => setSettings(true);
    window.addEventListener('uq-open-cookie-settings', open);
    return () => window.removeEventListener('uq-open-cookie-settings', open);
  }, []);

  const choose = (c: 'all' | 'essential') => {
    setConsent(c);
    setVisible(false);
    setSettings(false);
  };

  if (!visible && !settings) return null;

  return (
    <>
      {visible && (
        <div className="cookie-banner" role="dialog" aria-label={t('cookie.settings')}>
          <p>
            <strong>{t('cookie.lead')}</strong> {t('cookie.body')}
          </p>
          <div className="cookie-actions">
            <button type="button" className="btn ghost" onClick={() => setSettings(true)}>
              {t('cookie.settings')}
            </button>
            <button type="button" className="btn ghost" onClick={() => choose('essential')}>
              {t('cookie.essential')}
            </button>
            <button type="button" className="btn" onClick={() => choose('all')}>
              {t('cookie.accept')}
            </button>
          </div>
        </div>
      )}

      {settings && (
        <div className="cookie-modal-backdrop" onClick={() => setSettings(false)}>
          <div className="cookie-modal" role="dialog" aria-modal="true" aria-label={t('cookie.settings')}
               onClick={e => e.stopPropagation()}>
            <h3>{t('cookie.settings')}</h3>
            <div className="cookie-row">
              <div>
                <strong>{t('cookie.essential.h')}</strong>
                <p>{t('cookie.essential.p')}</p>
              </div>
              <span className="cookie-state on">{t('cookie.alwaysOn')}</span>
            </div>
            <div className="cookie-row">
              <div>
                <strong>{t('cookie.optional.h')}</strong>
                <p>{t('cookie.optional.p')}</p>
              </div>
              <span className={`cookie-state ${getConsent() === 'all' ? 'on' : ''}`}>
                {getConsent() === 'all' ? t('cookie.on') : t('cookie.off')}
              </span>
            </div>
            <div className="cookie-actions">
              <button type="button" className="btn ghost" onClick={() => choose('essential')}>
                {t('cookie.essential')}
              </button>
              <button type="button" className="btn" onClick={() => choose('all')}>
                {t('cookie.accept')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function openCookieSettings(): void {
  window.dispatchEvent(new Event('uq-open-cookie-settings'));
}
