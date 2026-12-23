import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { useT } from '../i18n';
import { WHATS_NEW } from '../generated/whatsnew';
import { HOST_CHECKLIST, HOST_REQUIREMENTS, HOST_STEPS, HOST_TOPICS, PLAYER_TOPICS, type HelpTopic } from '../lib/helpData';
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

function Topic({ topic, open }: { topic: HelpTopic; open?: boolean }) {
  const t = useT();
  return (
    <details className="help-topic" id={`help-${topic.id}`} open={open}>
      <summary>{topic.q}</summary>
      <div className="help-topic-body">
        {topic.cause && <p className="muted small">{topic.cause}</p>}
        <ol>
          {topic.steps.map((s, i) => (
            <li key={i}>
              {s.text}
              {s.os && (
                <ul className="help-os">
                  {s.os.map(o => <li key={o.label}><strong>{o.label}:</strong> {o.text}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ol>
        {topic.inApp && (
          <button
            type="button"
            className="btn secondary small"
            onClick={() => void navigator.clipboard?.writeText(location.origin + '/')}
          >
            <Icon name="clipboard" size={15} /> {t('help.copylink')}
          </button>
        )}
        <a className="help-anchor" href={`/help#${topic.id}`} aria-label={t('help.anchor')}>#</a>
      </div>
    </details>
  );
}

function TopicList({ topics, query }: { topics: HelpTopic[]; query: string }) {
  const needle = query.trim().toLowerCase();
  const hits = useMemo(() => topics.filter(tp =>
    !needle || tp.q.toLowerCase().includes(needle) || (tp.tags ?? []).some(x => x.includes(needle)),
  ), [topics, needle]);
  const anchor = location.hash.replace(/^#\/?/, '');
  return (
    <div className="help-topics">
      {hits.length === 0 && <p className="muted small">—</p>}
      {hits.map(tp => <Topic key={tp.id} topic={tp} open={tp.id === anchor} />)}
    </div>
  );
}

function ReportForm({ onSendReport, getDiagnosticsText }: {
  onSendReport: (description: string) => Promise<boolean>;
  getDiagnosticsText?: () => string;
}) {
  const t = useT();
  const [reportText, setReportText] = useState('');
  const [reportState, setReportState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  const sendReport = async () => {
    if (reportText.trim().length < 10) return;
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
      <div className="help-actions">
        {reportState === 'sent' ? (
          <p className="notice">{t('report.sent')}</p>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={reportText.trim().length < 10 || reportState === 'sending'}
            onClick={() => void sendReport()}
          >
            <Icon name="send" size={15} /> {reportState === 'sending' ? t('report.sending') : t('report.send')}
          </button>
        )}
        <a className="btn secondary" href={mailtoHref()}>
          <Icon name="envelope" size={15} /> {t('report.mailto')}
        </a>
        <button type="button" className="btn secondary" onClick={shareReport}>
          <Icon name="share" size={15} /> {t('report.share')}
        </button>
      </div>
      {reportState === 'failed' && (
        <p className="notice error">{t('report.failed')}</p>
      )}
    </div>
  );
}

const PAGE_TITLES: Record<InfoPageId, string> = {
  about: 'page.about.h',
  help: 'page.help.h',
  whatsnew: 'page.whatsnew.h',
  host: 'page.host.h',
};

/** Static about/help/host content — opened from the header menu as a scrollable
 *  overlay so the join form underneath keeps its state. The back button
 *  lives in the site header (same one the static pages show). Real URLs:
 *  /help, /host — with topic anchors (/help#mic). */
export default function InfoPage({ page, onCopyDiagnostics, onSendReport, getDiagnosticsText }: Props) {
  const t = useT();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'players' | 'hosts'>('players');

  // /help#topic deep-link: open the matching topic and scroll to it
  useEffect(() => {
    if (page !== 'help') return;
    const id = `help-${location.hash.replace(/^#\/?/, '')}`;
    const el = document.getElementById(id);
    if (el) setTimeout(() => el.scrollIntoView({ block: 'start' }), 50);
  }, [page]);

  return (
    <div
      className="info-page"
      role="dialog"
      aria-modal="true"
      aria-label={t(PAGE_TITLES[page] as Parameters<typeof t>[0])}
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
        ) : page === 'host' ? (
          <>
            <h2>{t('page.host.h')}</h2>
            <p>{t('page.host.p1')}</p>
            <ol className="host-steps">
              {HOST_STEPS.map((s, i) => (
                <li key={i}><strong>{s.title}</strong> — {s.text}</li>
              ))}
            </ol>
            <h3>{t('page.host.req')}</h3>
            <ul>{HOST_REQUIREMENTS.map((r, i) => <li key={i}>{r}</li>)}</ul>
            <h3>{t('page.host.check')}</h3>
            <ul>{HOST_CHECKLIST.map((r, i) => <li key={i}>{r}</li>)}</ul>
            <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
              <a className="btn secondary" href="https://ultraqueue.benjaminwild.co.uk/download.html" target="_blank" rel="noopener">
                <Icon name="download" size={15} /> {t('menu.download')}
              </a>
              <a className="btn secondary" href="https://ultraqueue.benjaminwild.co.uk/" target="_blank" rel="noopener">
                <Icon name="boombox-fill" size={15} /> {t('menu.uq')}
              </a>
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
            <div className="help-tabs" role="tablist">
              <button
                type="button" role="tab" aria-selected={tab === 'players'}
                className={tab === 'players' ? 'active' : ''}
                onClick={() => setTab('players')}
              >{t('help.tab.players')}</button>
              <button
                type="button" role="tab" aria-selected={tab === 'hosts'}
                className={tab === 'hosts' ? 'active' : ''}
                onClick={() => setTab('hosts')}
              >{t('help.tab.hosts')}</button>
            </div>

            <div className="help-search-wrap">
              <Icon name="search" size={15} />
              <input
                className="field help-search"
                type="search"
                placeholder={t('help.search')}
                value={q}
                onChange={e => setQ(e.target.value)}
                aria-label={t('help.search')}
              />
            </div>

            {tab === 'players'
              ? <TopicList topics={PLAYER_TOPICS} query={q} />
              : <TopicList topics={HOST_TOPICS} query={q} />}

            <h3>{t('page.help.h4')}</h3>
            <p>{t('page.help.p4')}</p>

            {onSendReport && <ReportForm onSendReport={onSendReport} getDiagnosticsText={getDiagnosticsText} />}

            <div className="help-actions">
              {onCopyDiagnostics && (
                <button type="button" className="btn secondary" onClick={onCopyDiagnostics}>
                  <Icon name="clipboard" size={15} /> {t('page.help.diag')}
                </button>
              )}
              <a className="btn secondary" href="https://github.com/iambenjaminwild/uq-play/issues">
                <Icon name="bug" size={15} /> {t('page.help.report')}
              </a>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
