import { Icon } from '../components/Icon';
import type { InfoPageId } from '../components/SiteHeader';

type Props = {
  page: InfoPageId;
  onBack: () => void;
};

/** Static about/help content — opened from the header menu as a scrollable
 *  overlay so the join form underneath keeps its state. */
export default function InfoPage({ page, onBack }: Props) {
  return (
    <div className="info-page" role="dialog" aria-modal="true" aria-label={page === 'about' ? 'About UQ Stage' : 'Help and joining'}>
      <div className="info-page-inner">
        <button type="button" className="btn secondary info-back" onClick={onBack}>
          <Icon name="arrow-left" size={15} /> Back
        </button>

        {page === 'about' ? (
          <>
            <h2>About UQ Stage</h2>
            <p className="submsg" style={{ textAlign: 'left' }}>
              UQ Stage turns your phone into a karaoke microphone — join a host's
              room, pick a song, sing, and get scored. No app to install; it all
              runs in the browser.
            </p>
            <h3>Your voice stays on your phone</h3>
            <p>
              The microphone is only read on this device. Your voice never leaves
              it — only pitch notes cross the network so the host can score you.
              Nothing is recorded or uploaded.
            </p>
            <h3>Tips</h3>
            <p>
              Headphones help the mic hear you without the TV's own music
              bleeding in. Grant the mic permission when the browser asks, and
              keep this screen open while you sing.
            </p>
            <p className="faint" style={{ marginTop: 18 }}>
              v{__APP_VERSION__} · {__APP_COMMIT__} · <a className="foot-link" href="/privacy.html">Privacy</a>
            </p>
          </>
        ) : (
          <>
            <h2>Help &amp; joining</h2>
            <h3>Can't join a room?</h3>
            <p>
              Check the four-letter code exactly as shown on the host's screen —
              letters only, no spaces. The host must be online (the preview under
              the code shows whether they are). If the room is locked or asks for
              a PIN, get the four digits from the host.
            </p>
            <h3>Microphone</h3>
            <p>
              Your voice never leaves this phone — only pitch notes cross the
              network. Allow the mic permission when prompted; headphones help
              the mic hear you clearly.
            </p>
            <h3>Connection problems?</h3>
            <p>
              If you see "Reconnecting", keep the screen open — it retries on its
              own and your seat is saved. A dropped host comes back online within
              a few minutes without ending the party.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
