import { Icon } from '../components/Icon';
import { useT } from '../i18n';
import { WHATS_NEW } from '../generated/whatsnew';
import type { InfoPageId } from '../components/SiteHeader';

type Props = {
  page: InfoPageId;
  onBack: () => void;
  /** copies the diagnostics bundle — wired on the Help page only */
  onCopyDiagnostics?: () => void;
};

/** Static about/help content — opened from the header menu as a scrollable
 *  overlay so the join form underneath keeps its state. */
export default function InfoPage({ page, onBack, onCopyDiagnostics }: Props) {
  const t = useT();
  return (
    <div
      className="info-page"
      role="dialog"
      aria-modal="true"
      aria-label={page === 'about' ? t('page.about.h') : page === 'help' ? t('page.help.h') : t('page.whatsnew.h')}
    >
      <div className="info-page-inner">
        <button type="button" className="btn secondary info-back" onClick={onBack}>
          <Icon name="arrow-left" size={15} /> {t('page.back')}
        </button>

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
