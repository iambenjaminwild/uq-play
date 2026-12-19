import { useEffect, useState } from 'react';
import { getConsent, setConsent } from '../lib/consent';

/**
 * Consent banner + settings. The app has no cookies or trackers — it uses
 * browser local storage, so the banner is honest about what's stored:
 * essential keys keep your seat/theme, optional is the avatar image cache.
 */
export default function CookieConsent() {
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
        <div className="cookie-banner" role="dialog" aria-label="Cookie settings">
          <p>
            <strong>Cookies &amp; storage.</strong> UQ Stage stores a few things in
            your browser — your seat, name and theme — so you stay connected. No
            trackers, no ads.
          </p>
          <div className="cookie-actions">
            <button type="button" className="btn ghost" onClick={() => setSettings(true)}>
              Cookie settings
            </button>
            <button type="button" className="btn ghost" onClick={() => choose('essential')}>
              Essential only
            </button>
            <button type="button" className="btn" onClick={() => choose('all')}>
              Accept all
            </button>
          </div>
        </div>
      )}

      {settings && (
        <div className="cookie-modal-backdrop" onClick={() => setSettings(false)}>
          <div className="cookie-modal" role="dialog" aria-modal="true" aria-label="Cookie settings"
               onClick={e => e.stopPropagation()}>
            <h3>Cookie settings</h3>
            <div className="cookie-row">
              <div>
                <strong>Essential</strong>
                <p>Room seat, your name, theme. Required to keep you connected — always on.</p>
              </div>
              <span className="cookie-state on">Always on</span>
            </div>
            <div className="cookie-row">
              <div>
                <strong>Optional</strong>
                <p>Keeps your custom avatar image on this device between visits.</p>
              </div>
              <span className={`cookie-state ${getConsent() === 'all' ? 'on' : ''}`}>
                {getConsent() === 'all' ? 'On' : 'Off'}
              </span>
            </div>
            <div className="cookie-actions">
              <button type="button" className="btn ghost" onClick={() => choose('essential')}>
                Essential only
              </button>
              <button type="button" className="btn" onClick={() => choose('all')}>
                Accept all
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
