import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { CODE_PATH_RE } from '@uq-play/protocol';
import CookieConsent, { openCookieSettings } from './components/CookieConsent';
// direct subpath — importing RelaySocket from the package index would pull
// StagePhone into the entry chunk and defeat the lazy split below
import { RelaySocket } from '@uq-stage/shared/relaySocket';
import { setStageIdentityIsolation } from '@uq-stage/shared/stageIdentity';
import type { RoomInfo } from './lib/useRoomPreview';
import JoinScreen from './screens/JoinScreen';
import InfoPage from './screens/InfoPage';
import SiteHeader, { type InfoPageId } from './components/SiteHeader';
import { useT } from './i18n';
import { diagnosticsBundle, recordDiagEvent } from './lib/diagnostics';
import { rememberLastRoom } from './lib/forgetMe';
import { checkNow, deployedVersion, markUpdateSeen, onDeployedVersion, startUpdateWatch, updateAvailable } from './lib/updateCheck';
import { retryImport } from './lib/chunkLoad';

// the stage bundle is ~350 KB of source (StagePhone + stage.css) — on
// cellular at a party the join page shouldn't pay for it. Lazy-loaded;
// JoinScreen prefetches the chunk as soon as a room preview comes back
// "found", so it's usually warm by the time the guest taps Join.
const StageController = lazy(() => retryImport(() => import('./stage/StageController')));
// the demo only matters to someone who taps "watch the demo" — dynamic import
const loadDemoClient = () => retryImport(() => import('@uq-stage/shared/demo'));

export type { RoomInfo };

type Phase =
  | { kind: 'join'; prefill?: string }
  | { kind: 'stage'; room: RoomInfo; name: string };

/** /<CODE> deep link — the matcher is derived from CODE_ALPHABET + CODE_LENGTH
 *  in the protocol package, so a code-length change can't skew the two. */
function codeFromPath(): string | null {
  return CODE_PATH_RE.exec(location.pathname)?.[1] ?? null;
}

/** Info pages get real URLs — /help, /host — so hosts, the TV and replies
 *  can link straight to them (SPA fallback serves index.html). */
const PAGE_PATHS: Record<string, InfoPageId> = {
  '/about': 'about', '/help': 'help', '/whatsnew': 'whatsnew', '/host': 'host',
};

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
  const [infoPage, setInfoPage] = useState<InfoPageId | null>(
    () => PAGE_PATHS[location.pathname] ?? null,
  );

  // menu pages are hash-routable (#/about, #/help) so the static pages
  // (privacy/licensing) can deep-link into them
  useEffect(() => {
    const onRoute = () => {
      const h = location.hash;
      setInfoPage(
        PAGE_PATHS[location.pathname]
          ?? (h === '#/about' ? 'about' : h === '#/help' ? 'help' : h === '#/whatsnew' ? 'whatsnew' : h === '#/host' ? 'host' : null),
      );
    };
    onRoute();
    window.addEventListener('hashchange', onRoute);
    window.addEventListener('popstate', onRoute);
    return () => {
      window.removeEventListener('hashchange', onRoute);
      window.removeEventListener('popstate', onRoute);
    };
  }, []);

  const closeInfoPage = useCallback(() => {
    if (PAGE_PATHS[location.pathname]) history.pushState(null, '', '/');
    if (location.hash.startsWith('#/')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
    setInfoPage(null);
  }, []);

  const openInfoPage = useCallback((p: InfoPageId) => {
    setInfoPage(p);
    history.pushState(null, '', `/${p}`);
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
    // ring-buffer every status change for diagnostics; a 'joined' after a
    // reconnect is also the right moment to re-check the deployed version
    socket.on('status', (s: string, detail?: string) => {
      recordDiagEvent(s, detail);
      if (s === 'joined') checkNow();
    });
    socket.connect();
    setInfoPage(null);
    setPhase({ kind: 'stage', room, name });
    // seed the code the synced phone displays — stage.code in the snapshot is
    // the host's LAN code, which is meaningless to a remote guest; the relay
    // code they typed is the room they're actually in
    history.replaceState(null, '', `/${room.code}#?code=${room.code}`);
    rememberLastRoom(room.code, name);
  }, []);

  // ?demo=1 / /demo — scripted three-song set against a fake host, no relay.
  // The phone is identity-isolated while the demo runs so it can neither
  // inherit the stored profile (name, selfie photo, seat) nor write back
  // over it; StageController releases the flag on unmount.
  const startDemo = useCallback(() => {
    const who = 'Tony';
    setStageIdentityIsolation(true);
    socketRef.current?.disconnect();
    void loadDemoClient().then(({ makeDemoClient }) => {
      const socket = new RelaySocket('DEMO', who, undefined, makeDemoClient(who));
      socketRef.current = socket;
      socket.on('status', (s: string, detail?: string) => recordDiagEvent(s, detail));
      socket.connect();
      setPhase({
        kind: 'stage',
        room: { code: 'DEMO', hostName: 'UQ Demo', hostOnline: true, phones: 1, maxPhones: 8 },
        name: who,
      });
    }).catch(e => {
      // still failed after the chunk-reload retry (bad deploy / offline) —
      // drop the isolation flag and tell the user instead of a dead click
      setStageIdentityIsolation(false);
      console.error('demo failed to start', e);
      recordDiagEvent('error', `demo start failed: ${String(e)}`);
    });
  }, []);
  const demoRequested = useRef(
    new URLSearchParams(location.search).get('demo') === '1' || location.pathname === '/demo',
  );
  useEffect(() => { if (demoRequested.current) startDemo(); }, [startDemo]);

  // deployed-version watch: poll /api/health periodically; also re-checked
  // from socket 'joined' handlers above. Re-render when a new build lands.
  const [updateTick, setUpdateTick] = useState(0);
  useEffect(() => {
    const stop = startUpdateWatch();
    const off = onDeployedVersion(() => setUpdateTick(t => t + 1));
    return () => { stop(); off(); };
  }, []);

  // opening What's New acknowledges the deployed version → clears the dot
  useEffect(() => {
    if (infoPage === 'whatsnew' && deployedVersion()) {
      markUpdateSeen();
      setUpdateTick(t => t + 1);
    }
  }, [infoPage]);

  const showUpdateBanner = updateTick >= 0 && updateAvailable();

  /** Paste-ready bundle for bug reports — version, session + socket state
   *  and the ring buffer of recent connection events. */
  const copyDiagnostics = useCallback(() => {
    const s = socketRef.current;
    const text = `## UQ Stage controller diagnostics\n\`\`\`json\n${JSON.stringify(diagnosticsBundle({
      theme,
      phase: phase.kind,
      room: phase.kind === 'stage' ? phase.room.code : null,
      host: phase.kind === 'stage' ? phase.room.hostName : null,
      socket: s ? { connected: s.connected, status: s.status, detail: s.statusDetail } : null,
    }), null, 2)}\n\`\`\``;
    void navigator.clipboard?.writeText(text);
  }, [phase, theme]);

  /** POST /api/feedback — returns true when the worker accepted the report,
   *  false when the caller should fall back to mailto/share. */
  const sendReport = useCallback(async (description: string): Promise<boolean> => {
    const s = socketRef.current;
    try {
      const r = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          description,
          diagnostics: diagnosticsBundle({
            theme,
            phase: phase.kind,
            room: phase.kind === 'stage' ? phase.room.code : null,
            host: phase.kind === 'stage' ? phase.room.hostName : null,
            socket: s ? { connected: s.connected, status: s.status, detail: s.statusDetail } : null,
          }),
        }),
      });
      return r.ok;
    } catch {
      return false;
    }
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
          onOpenPage={openInfoPage}
          onBack={infoPage ? closeInfoPage : undefined}
          updateDot={showUpdateBanner}
        />
      )}

      {showUpdateBanner && (
        <div className="update-banner" role="status">
          {t('update.banner')}
          <button type="button" className="btn small" onClick={() => location.reload()}>
            {t('update.reload')}
          </button>
        </div>
      )}

      <div className="shell">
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
      {infoPage && (
        <InfoPage
          page={infoPage}
          onCopyDiagnostics={copyDiagnostics}
          onSendReport={sendReport}
          getDiagnosticsText={() => {
            const s = socketRef.current;
            return JSON.stringify(diagnosticsBundle({
              theme,
              phase: phase.kind,
              room: phase.kind === 'stage' ? phase.room.code : null,
              host: phase.kind === 'stage' ? phase.room.hostName : null,
              socket: s ? { connected: s.connected, status: s.status, detail: s.statusDetail } : null,
            }), null, 2);
          }}
        />
      )}
      <div className="foot">
        {t('foot.tag')}
        {phase.kind !== 'stage' && <span className="foot-ver">v{__APP_VERSION__} · {__APP_COMMIT__}</span>}
        <button type="button" className="foot-link" onClick={openCookieSettings}>{t('foot.cookies')}</button>
        <a className="foot-link" href="/privacy.html">{t('foot.privacy')}</a>
        <a className="foot-link" href="/licensing.html">{t('foot.licensing')}</a>
      </div>

      <CookieConsent />
    </>
  );
}
