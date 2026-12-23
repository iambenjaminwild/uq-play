import { useState } from 'react';
import { Icon } from '../components/Icon';
import { useT } from '../i18n';
import { WHATS_NEW } from '../generated/whatsnew';
import type { InfoPageId } from '../components/SiteHeader';

type Props = {
  page: InfoPageId;
  /** copies the diagnostics bundle — wired on the Help page only */
  onCopyDiagnostics?: () => void;
  /** POST /api/feedback — resolves false when fallbacks should be used */
  onSendReport?: (description: string) => Promise<boolean>;
  /** diagnostics as text — for mailto / share fallbacks */
  getDiagnosticsText?: () => string;
};

/** Static about/help content — opened from the header menu as a scrollable
 *  overlay so the join form underneath keeps its state. The back button
 *  lives in the site header (same one the static pages show). */
export default function InfoPage({ page, onCopyDiagnostics, onSendReport, getDiagnosticsText }: Props) {
  const t = useT();
  const [reportText, setReportText] = useState('');
  const [reportState, setReportState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  const sendReport = async () => {
    if (!onSendReport || reportText.trim().length < 10) return;
    setReportState('sending');
    setReportState((await onSendReport(reportText.trim())) ? 'sent' : 'failed');
  };

  const shareReport = () => {
    const text = `${reportText.trim()}\n\n${getDiagnosticsText?.() ?? ''}`;
    if (navigator.share) void navigator.share({ text }).catch(() => {});
    else void navigator.clipboard?.writeText(text);
  };

  const mailtoHref = () =>
    `mailto:bugs@benjaminwild.co.uk?subject=${encodeURIComponent('UQ Play report')}` +
    `&body=${encodeURIComponent(`${reportText.trim()}\n\n${getDiagnosticsText?.() ?? ''}`)}`;
  return (
    <div
      className="info-page"
      role="dialog"
      aria-modal="true"
      aria-label={page === 'about' ? t('page.about.h') : page === 'help' ? t('page.help.h') : t('page.whatsnew.h')}
    >
      <div className="info-page-inner">

        {page === 'whatsnew' ? (
          <>
            <h2>{t('page.whatsnew.h')}</h2>
            {WHATS_NEW.map(rel => (
              <div key={rel.version}>
                <h3>{rel.version}</h3>
                <ul className="whatsnew-list">
                  {rel.commits.map((c, i) => <li key={i}>{c.replace(/ \(#\d+\)$/, '')}</li>)}
                </ul>
              </div>
            ))}
            <p className="faint" style={{ marginTop: 18 }}>
              v{__APP_VERSION__} · {__APP_COMMIT__}
            </p>
          </>
        ) : page === 'about' ? (
          <>
            <h2>{t('page.about.h')}</h2>
            <p className="submsg" style={{ textAlign: 'left' }}>{t('page.about.p1')}</p>
            <h3>{t('page.about.h2a')}</h3>
            <p>{t('page.about.p2')}</p>
            <h3>{t('page.about.h2b')}</h3>
            <p>{t('page.about.p3')}</p>
            <p className="faint" style={{ marginTop: 18 }}>
              v{__APP_VERSION__} · {__APP_COMMIT__} · <a className="foot-link" href="/privacy.html">{t('menu.privacy')}</a>
            </p>
          </>
        ) : (
          <>
            <h2>{t('page.help.h')}</h2>
            <h3>{t('page.help.h1')}</h3>
            <p>{t('page.help.p1')}</p>
            <h3>{t('page.help.h2')}</h3>
            <p>{t('page.help.p2')}</p>
            <h3>{t('page.help.h3')}</h3>
            <p>{t('page.help.p3')}</p>
            <h3>{t('page.help.h4')}</h3>
            <p>{t('page.help.p4')}</p>

            {onSendReport && (
              <div className="report-form">
                <p className="muted small">{t('report.hint')}</p>
                <textarea
                  className="report-text"
                  rows={4}
                  maxLength={2000}
                  placeholder={t('report.placeholder')}
                  value={reportText}
                  onChange={e => { setReportText(e.target.value); if (reportState !== 'idle') setReportState('idle'); }}
                />
                {reportState === 'sent' ? (
                  <p className="notice">{t('report.sent')}</p>
                ) : (
                  <button
                    type="button"
                    className="btn secondary"
                    disabled={reportText.trim().length < 10 || reportState === 'sending'}
                    onClick={() => void sendReport()}
                  >
                    <Icon name="send" size={15} /> {reportState === 'sending' ? t('report.sending') : t('report.send')}
                  </button>
                )}
                {reportState === 'failed' && (
                  <p className="notice error">{t('report.failed')}</p>
                )}
                <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                  <a className="btn secondary" href={mailtoHref()}>
                    <Icon name="envelope" size={15} /> {t('report.mailto')}
                  </a>
                  <button type="button" className="btn secondary" onClick={shareReport}>
                    <Icon name="share" size={15} /> {t('report.share')}
                  </button>
                </p>
              </div>
            )}

            <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
              {onCopyDiagnostics && (
                <button type="button" className="btn secondary" onClick={onCopyDiagnostics}>
                  <Icon name="clipboard" size={15} /> {t('page.help.diag')}
                </button>
              )}
              <a className="btn secondary" href="https://github.com/iambenjaminwild/uq-play/issues">
                <Icon name="bug" size={15} /> {t('page.help.report')}
              </a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
