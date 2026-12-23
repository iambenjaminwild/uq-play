/**
 * English dictionary — the canonical key set. Every user-visible string in
 * the controller lives here; other locales are partial overrides that fall
 * back to English per key.
 *
 * Add a locale: create `xx.ts` exporting `Partial<Dict>`, register it in
 * `LOCALES` in ./index.ts, done — no other code changes.
 */
export const en = {
  /* ---------- join screen ---------- */
  'join.eyebrow': 'Join the stage',
  'join.title': 'Grab the mic',
  'join.sub': 'Enter the {n}-letter room code shown on the TV',
  'join.checking': 'Checking room…',
  'join.missing': 'No room with that code — check the TV and try again.',
  'join.error': 'Couldn’t reach the relay — check your connection.',
  'join.full': '{name}’s Stage is full — ask them to free a seat.',
  'join.locked': '{name}’s Stage is locked to new guests.',
  'join.found': 'Joining {name}’s Stage',
  'join.offline': '{name}’s Stage is offline — they’ll be right back',
  'join.name': 'Your name',
  'join.namePh': 'e.g. Ben',
  'join.nameErr': 'Names are 1–{max} characters.',
  'join.pin': 'Room PIN',
  'join.pinPh': 'Ask the host',
  'join.btn': 'Join stage',
  'join.joining': 'Joining…',
  'join.demo': 'No code? Watch the 90-second demo',
  'join.letter': 'Letter {i}',

  /* ---------- header menu ---------- */
  'menu.open': 'Menu',
  'menu.close': 'Close menu',
  'menu.theme.light': 'Switch to light theme',
  'menu.theme.dark': 'Switch to dark theme',
  'menu.about': 'About UQ Stage',
  'menu.help': 'Help & joining',
  'menu.whatsnew': "What's new",
  'menu.privacy': 'Privacy',
  'menu.licensing': 'Licensing',
  'menu.host': 'Host your own party',
  'menu.uq': 'UltraQueue',
  'menu.download': 'Download UQ',
  'menu.forget': 'Forget me',
  'menu.host.how': 'How to host',
  'forget.confirm': 'Forget this device? Your saved name, seat, avatar and quest progress will be erased, and the host will be asked to delete your career stats.',

  /* ---------- host page ---------- */
  'page.host.h': 'Host your own party',
  'page.host.p1': 'UQ Stage runs on your computer — this site is just the phone controller. Three steps to your own night:',
  'page.host.req': 'What you need',
  'page.host.check': 'Before guests arrive',

  /* ---------- help page ---------- */
  'help.tab.players': 'I\'m a guest',
  'help.tab.hosts': 'I\'m the host',
  'help.search': 'Search a symptom — mic, code, offline…',
  'help.copylink': 'Copy link to open in a browser',
  'help.anchor': 'Link to this answer',
  'help.error.code': 'Error',
  'help.link': 'Help ↗',
  'join.inapp': "{app}'s in-app browser often blocks the mic — open this page in Safari or Chrome.",
  'join.copylink': 'Copy link',

  /* ---------- info pages ---------- */
  'page.back': 'Back',
  'page.about.h': 'About UQ Stage',
  'page.about.p1': 'UQ Stage turns your phone into a karaoke microphone — join a host’s room, pick a song, sing, and get scored. No app to install; it all runs in the browser.',
  'page.about.h2a': 'Your voice stays on your phone',
  'page.about.p2': 'The microphone is only read on this device. Your voice never leaves it — only pitch notes cross the network so the host can score you. Nothing is recorded or uploaded.',
  'page.about.h2b': 'Tips',
  'page.about.p3': 'Headphones help the mic hear you without the TV’s own music bleeding in. Grant the mic permission when the browser asks, and keep this screen open while you sing.',
  'page.help.h': 'Help & joining',
  'page.help.h1': 'Can’t join a room?',
  'page.help.p1': 'Check the four-letter code exactly as shown on the host’s screen — letters only, no spaces. The host must be online (the preview under the code shows whether they are). If the room is locked or asks for a PIN, get the four digits from the host.',
  'page.help.h2': 'Microphone',
  'page.help.p2': 'Your voice never leaves this phone — only pitch notes cross the network. Allow the mic permission when prompted; headphones help the mic hear you clearly.',
  'page.help.h3': 'Connection problems?',
  'page.help.p3': 'If you see "Reconnecting", keep the screen open — it retries on its own and your seat is saved. A dropped host comes back online within a few minutes without ending the party.',
  'page.help.h4': 'Something broken?',
  'page.help.p4': 'Copy diagnostics grabs the version, room and connection state into your clipboard — paste it into a bug report so we can see what the app saw.',
  'page.help.diag': 'Copy diagnostics',
  'page.help.report': 'Report a bug',

  /* ---------- report form ---------- */
  'report.hint': 'Describe what happened — the report sends version, room code, connection state and browser. Your name and voice are not included.',
  'report.placeholder': 'What went wrong? (10 characters minimum)',
  'report.send': 'Send report',
  'report.sending': 'Sending…',
  'report.sent': 'Report sent — thank you!',
  'report.failed': 'Could not send — try email or share instead.',
  'report.mailto': 'Email instead',
  'report.share': 'Share report',

  /* ---------- update banner ---------- */
  'update.banner': 'New version available. Reload after your song.',
  'update.reload': 'Reload',
  'page.whatsnew.h': "What's new",

  /* ---------- cookie banner ---------- */
  'cookie.lead': 'Cookies & storage.',
  'cookie.body': 'UQ Stage stores a few things in your browser — your seat, name and theme — so you stay connected. No trackers, no ads.',
  'cookie.settings': 'Cookie settings',
  'cookie.essential': 'Essential only',
  'cookie.accept': 'Accept all',
  'cookie.essential.h': 'Essential',
  'cookie.essential.p': 'Room seat, your name, theme. Required to keep you connected — always on.',
  'cookie.optional.h': 'Optional',
  'cookie.optional.p': 'Keeps your custom avatar image on this device between visits.',
  'cookie.alwaysOn': 'Always on',
  'cookie.on': 'On',
  'cookie.off': 'Off',

  /* ---------- footer ---------- */
  'foot.tag': 'UQ STAGE — your phone is the mic',
  'foot.cookies': 'Cookies',
  'foot.privacy': 'Privacy',
  'foot.licensing': 'Licensing',

  /* ---------- stage chrome (fatal + overlays + invites) ---------- */
  'fatal.kicked': 'You were removed from this room.',
  'fatal.room-full': 'That room is full — ask the host to free a seat.',
  'fatal.room-closed': 'This room has closed.',
  'fatal.room-expired': 'This room has closed.',
  'fatal.room-locked': 'The host locked this room to new guests.',
  'fatal.bad-pin': 'Wrong room PIN — go back and check it with the host.',
  'fatal.closed': 'The host closed the stage.',
  'fatal.conn': 'Connection problem — {detail}',
  'fatal.connBare': 'Connection problem.',
  'stage.backToJoin': 'Back to join',
  'stage.retry': 'Retry',
  'stage.gettingSet': 'Getting set…',
  'stage.loadingLib': 'Loading the song library…',
  'stage.libErr.h': 'Couldn’t load the song list',
  'stage.libErr.p': 'The stage is reachable but the library request failed.',
  'stage.loadingSongs': 'Loading songs…',
  'stage.loadingSongs.n': 'Loading songs — {done}/{total}',
  'stage.libIncomplete': 'Song list incomplete',
  'stage.reconnecting': 'Reconnecting…',
  'stage.reconnectHint': 'Still trying to reach the stage — keep this screen open.',
  'stage.leave': 'Leave room',
  'stage.offline': '{name}’s Stage is offline — waiting for the host…',
  'stage.invite.aria': 'Invite friends to this room',
  'stage.invite.h': 'Invite friends',
  'stage.invite.sub': 'Scan or share the code',
  'stage.invite.share': 'Share link…',
  'stage.invite.shareTitle': 'Join {name}’s Stage',
  'stage.invite.copy': 'Copy link',
  'stage.invite.copied': 'Copied!',
  'stage.invite.close': 'Close',
  'stage.rtt.measuring': 'Measuring connection…',
  'stage.rtt.measuringShort': 'Measuring…',
  'stage.rtt.ms': '{ms} ms to the stage',
};

export type Key = keyof typeof en;
/** Locales other than English may ship a subset — missing keys fall back. */
export type Dict = Partial<Record<Key, string>>;
