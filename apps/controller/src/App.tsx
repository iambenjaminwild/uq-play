import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { CODE_PATH_RE } from '@uq-play/protocol';
import CookieConsent, { openCookieSettings } from './components/CookieConsent';
// direct subpath — importing RelaySocket from the package index would pull
// StagePhone into the entry chunk and defeat the lazy split below
import { RelaySocket } from '@uq-stage/shared/relaySocket';
import type { RoomInfo } from './lib/useRoomPreview';
import JoinScreen from './screens/JoinScreen';
import InfoPage from './screens/InfoPage';
import SiteHeader, { type InfoPageId } from './components/SiteHeader';
import { useT } from './i18n';

// the stage bundle is ~350 KB of source (StagePhone + stage.css) — on
// cellular at a party the join page shouldn't pay for it. Lazy-loaded;
// JoinScreen prefetches the chunk as soon as a room preview comes back
// "found", so it's usually warm by the time the guest taps Join.
const StageController = lazy(() => import('./stage/StageController'));
// the demo only matters to someone who taps "watch the demo" — dynamic import
const loadDemoClient = () => import('@uq-stage/shared/demo');

export type { RoomInfo };

type Phase =
  | { kind: 'join'; prefill?: string }
  | { kind: 'stage'; room: RoomInfo; name: string };

/** /<CODE> deep link — the matcher is derived from CODE_ALPHABET + CODE_LENGTH
 *  in the protocol package, so a code-length change can't skew the two. */
function codeFromPath(): string | null {
  return CODE_PATH_RE.exec(location.pathname)?.[1] ?? null;
}

function Wordmark() {
  return (
    <div className="wordmark" aria-label="UQ STAGE">
      <span className="wq">UQ</span>
      <span className="ws">STAGE</span>
    </div>
  );
}

export default function App() {
  const t = useT();
  const [themePref, setThemePrefState] = useState<'auto' | 'light' | 'dark'>(() => {
    const saved = localStorage.getItem('uqtheme');
    return saved === 'light' || saved === 'dark' ? saved : 'auto';
  });
  const [osDark, setOsDark] = useState(() =>
    matchMedia('(prefers-color-scheme: dark)').matches);
  const theme = themePref === 'auto' ? (osDark ? 'dark' : 'light') : themePref;
  const [phase, setPhase] = useState<Phase>(() => {
    const c = codeFromPath();
    return { kind: 'join', prefill: c ?? undefined };
  });
  const socketRef = useRef<RelaySocket | null>(null);
  const [infoPage, setInfoPage] = useState<InfoPageId | null>(null);

  // menu pages are hash-routable (#/about, #/help) so the static pages
  // (privacy/licensing) can deep-link into them
  useEffect(() => {
    const onHash = () => {
      const h = location.hash;
      setInfoPage(h === '#/about' ? 'about' : h === '#/help' ? 'help' : null);
    };
    onHash();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const closeInfoPage = useCallback(() => {
    if (location.hash === '#/about' || location.hash === '#/help') {
      history.replaceState(null, '', location.pathname + location.search);
    }
    setInfoPage(null);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setOsDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setThemePref = useCallback((p: 'auto' | 'light' | 'dark') => {
    if (p === 'auto') localStorage.removeItem('uqtheme');
    else localStorage.setItem('uqtheme', p);
    setThemePrefState(p);
  }, []);

  const toggleTheme = useCallback(() =>
    setThemePref(theme === 'light' ? 'dark' : 'light'), [theme, setThemePref]);

  const join = useCallback((room: RoomInfo, name: string, pin?: string) => {
    // a stray previous socket would fight the new one for the same seat —
    // the relay closes the loser, whose close then triggers an endless retry
    socketRef.current?.disconnect();
    const socket = new RelaySocket(room.code, name, undefined, undefined, pin);
    socketRef.current = socket;
    socket.connect();
    setInfoPage(null);
    setPhase({ kind: 'stage', room, name });
    // seed the code the synced phone displays — stage.code in the snapshot is
    // the host's LAN code, which is meaningless to a remote guest; the relay
    // code they typed is the room they're actually in
    history.replaceState(null, '', `/${room.code}#?code=${room.code}`);
  }, []);

  // ?demo=1 / /demo — scripted three-song set against a fake host, no relay
  const startDemo = useCallback((name?: string) => {
    const who = (name || localStorage.getItem('uq-stage-name') || 'Guest').slice(0, 24);
    socketRef.current?.disconnect();
    void loadDemoClient().then(({ makeDemoClient }) => {
      const socket = new RelaySocket('DEMO', who, undefined, makeDemoClient(who));
      socketRef.current = socket;
      socket.connect();
      setPhase({
        kind: 'stage',
        room: { code: 'DEMO', hostName: 'UQ Demo', hostOnline: true, phones: 1, maxPhones: 8 },
        name: who,
      });
    });
  }, []);
  const demoRequested = useRef(
    new URLSearchParams(location.search).get('demo') === '1' || location.pathname === '/demo',
  );
  useEffect(() => { if (demoRequested.current) startDemo(); }, [startDemo]);

  /** Paste-ready bundle for bug reports — version, session + socket state. */
  const copyDiagnostics = useCallback(() => {
    const s = socketRef.current;
    const text = `## UQ Stage controller diagnostics\n\`\`\`json\n${JSON.stringify({
      version: __APP_VERSION__, commit: __APP_COMMIT__, theme,
      phase: phase.kind,
      room: phase.kind === 'stage' ? phase.room.code : null,
      host: phase.kind === 'stage' ? phase.room.hostName : null,
      socket: s ? { connected: s.connected, status: s.status, detail: s.statusDetail } : null,
      url: location.href, ua: navigator.userAgent,
      at: new Date().toISOString(),
    }, null, 2)}\n\`\`\``;
    void navigator.clipboard?.writeText(text);
  }, [phase, theme]);

  const leave = useCallback(() => {
    // deliberate leave — frees the seat server-side + drops stored credentials
    socketRef.current?.leave();
    socketRef.current = null;
    history.replaceState(null, '', '/');
    setPhase({ kind: 'join' });
  }, []);

  return (
    <>
      {phase.kind !== 'stage' && (
        <SiteHeader
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenPage={setInfoPage}
        />
      )}

      <div className="shell">
        {phase.kind === 'join' && <Wordmark />}
        {phase.kind === 'join' && (
          <JoinScreen
            prefill={phase.prefill}
            onJoin={join}
            onDemo={startDemo}
          />
        )}
        {phase.kind === 'stage' && socketRef.current && (
          <Suspense fallback={
            <div className="card stage-overlay-card">
              <p className="eyebrow">{phase.kind === 'stage' ? `${phase.room.hostName}’s Stage` : 'UQ Stage'}</p>
              <h2 className="center" style={{ marginTop: 10 }}>Getting set…</h2>
            </div>
          }>
            <StageController
              room={phase.room}
              name={phase.name}
              socket={socketRef.current}
              onLeave={leave}
              theme={theme}
              themePref={themePref}
              onToggleTheme={toggleTheme}
              onThemePref={setThemePref}
            />
          </Suspense>
        )}
      </div>
      {infoPage && <InfoPage page={infoPage} onBack={closeInfoPage} />}
      <div className="foot">
        {t('foot.tag')}
        <span className="foot-ver">v{__APP_VERSION__} · {__APP_COMMIT__}</span>
        <button type="button" className="foot-link" onClick={copyDiagnostics}>{t('foot.diagnostics')}</button>
        <button type="button" className="foot-link" onClick={openCookieSettings}>{t('foot.cookies')}</button>
        <a className="foot-link" href="/privacy.html">{t('foot.privacy')}</a>
        <a className="foot-link" href="/licensing.html">{t('foot.licensing')}</a>
      </div>

      <CookieConsent />
    </>
  );
}
