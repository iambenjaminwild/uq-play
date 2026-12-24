/** Help content as data — one entry per symptom, rendered as a searchable
 *  list on the Help page. `id` is the anchor: /help#mic, /help#room-code …
 *  so hosts, the TV and support replies can deep-link a topic. */

export interface HelpStep {
  text: string;
  /** optional per-OS note shown under the step */
  os?: { label: string; text: string }[];
}

export interface HelpTopic {
  /** anchor id — stable, linked as /help#id */
  id: string;
  /** the symptom the guest would type into search */
  q: string;
  /** keywords that match the search box but aren't shown */
  tags?: string[];
  /** why it happens, one line */
  cause?: string;
  steps: HelpStep[];
  /** in-app-browser topics get the "open in Safari/Chrome" treatment */
  inApp?: boolean;
}

export const PLAYER_TOPICS: HelpTopic[] = [
  {
    id: 'inapp-browser',
    q: 'Mic won\'t start from a link in WhatsApp, Instagram or Facebook',
    tags: ['whatsapp', 'instagram', 'facebook', 'messenger', 'in-app', 'browser', 'microphone'],
    cause: 'In-app browsers often block the microphone.',
    inApp: true,
    steps: [
      { text: 'Open this page in Safari or Chrome instead — tap the copy-link button and paste it into your browser.' },
      { text: 'On iPhone: tap the share icon, then "Open in Safari" or "Copy" and paste into a normal browser tab.' },
      { text: 'On Android: tap the ⋮ menu in the in-app browser, then "Open in browser".' },
    ],
  },
  {
    id: 'mic',
    q: 'Mic permission denied',
    tags: ['microphone', 'permission', 'blocked', 'denied', 'allow'],
    cause: 'The permission was blocked earlier — the browser remembers.',
    steps: [
      {
        text: 'Re-enable the mic for this site, then reload the page.',
        os: [
          { label: 'iPhone (Safari)', text: 'Settings → Safari → Microphone → allow. Or tap aA in the address bar → Website Settings → Microphone → Allow.' },
          { label: 'Android (Chrome)', text: 'Tap the lock icon left of the URL → Permissions → Microphone → Allow.' },
          { label: 'Desktop', text: 'Click the lock/tune icon in the address bar → Microphone → Allow → reload.' },
        ],
      },
      { text: 'If nothing helps, reload the page — the prompt only re-appears on a fresh load.' },
    ],
  },
  {
    id: 'low-score',
    q: 'Score feels low or late',
    tags: ['score', 'latency', 'lag', 'bluetooth', 'headphones', 'delay', 'accuracy'],
    cause: 'Bluetooth headphones add latency, or TV sound bleeds into the mic.',
    steps: [
      { text: 'Use wired headphones, or none — Bluetooth adds 100–300 ms of delay.' },
      { text: 'Run the latency tap test in mic settings and let the phone compensate.' },
      { text: 'Move away from the TV speakers so the mic hears you, not the room.' },
    ],
  },
  {
    id: 'room-code',
    q: '"No room with that code"',
    tags: ['code', 'room', '404', 'not found', 'expired', 'wrong'],
    cause: 'Typo, expired room, or easily-confused characters.',
    steps: [
      { text: 'Re-type the four letters exactly — the alphabet has no 0, O, 1, I or L.' },
      { text: 'Ask the host to re-share the QR code — the room may have expired.' },
      { text: 'Check the preview under the code box: it shows whether the host is online.' },
    ],
  },
  {
    id: 'offline',
    q: '"Stage is offline"',
    tags: ['offline', 'host', 'reconnecting', 'dropped'],
    cause: 'The host\'s connection dropped — the room waits about 5 minutes.',
    steps: [
      { text: 'Keep the screen open — the room waits ~5 minutes and your seat is saved.' },
      { text: 'If it stays offline, ask the host whether their stage app is still running.' },
    ],
  },
  {
    id: 'full-locked',
    q: 'Room full or locked',
    tags: ['full', 'locked', 'seats', 'capacity', 'pin'],
    cause: 'The seat cap is reached, or the host locked new joins.',
    steps: [
      { text: 'Ask the host — they see the seat list and can free a spot or unlock the room.' },
      { text: 'If it asks for a PIN, get the four digits from the host.' },
    ],
  },
  {
    id: 'seat-lost',
    q: 'Seat lost after refresh',
    tags: ['seat', 'refresh', 'private', 'incognito', 'storage', 'lost'],
    cause: 'Private mode or blocked storage can\'t keep your seat.',
    steps: [
      { text: 'Use a normal (non-private) tab — private windows wipe storage on close.' },
      { text: 'Allow site data/cookies for this page, then reload.' },
      { text: 'Rejoin with the same name — the host can seat you again.' },
    ],
  },
  {
    id: 'wifi-cell',
    q: 'Join works on cellular but not Wi-Fi',
    tags: ['wifi', 'cellular', 'network', 'filter', 'websocket', 'school', 'office'],
    cause: 'Some networks filter WebSockets.',
    steps: [
      { text: 'Switch to cellular and try again — if it works, the Wi-Fi is blocking the connection.' },
      { text: 'Tell the host — they can also share a LAN QR if you\'re on the same Wi-Fi as them.' },
    ],
  },
  {
    id: 'reconnecting',
    q: 'Stuck on "Reconnecting…"',
    tags: ['reconnecting', 'connecting', 'loading', 'stuck', 'spinner', 'frozen', 'refresh'],
    cause: 'Your phone lost its connection to the host — a network blip, or the host app restarted.',
    steps: [
      { text: 'Give it a few seconds — brief drops reconnect on their own and your seat is saved.' },
      { text: 'If it keeps spinning, reload the page — you rejoin straight into your seat.' },
      { text: 'Check the preview under the room-code box: "offline" means the host app itself is down, and the room waits ~5 minutes.' },
      { text: 'Still stuck after 5 minutes? The room has closed — ask the host for the code again.' },
    ],
  },
  {
    id: 'mic-drops',
    q: 'Mic cuts out mid-song',
    tags: ['mic', 'microphone', 'disconnect', 'cuts', 'drops', 'sleep', 'lock', 'screen', 'background', 'battery'],
    cause: 'Phones suspend the mic when the tab is backgrounded or the screen locks — battery savers throttle it too.',
    steps: [
      { text: 'Keep this page open and the screen awake while you sing — locking the phone mutes the mic.' },
      { text: 'Turn off Low Power Mode (iPhone) or Battery Saver (Android) for the party.' },
      { text: 'If it already cut out, come back to the tab — the mic resumes as soon as the page is visible again.' },
    ],
  },
  {
    id: 'name-rejected',
    q: 'My name was rejected or won\'t save',
    tags: ['name', 'rejected', 'taken', 'invalid', 'duplicate', 'save'],
    cause: 'Names are capped at 16 printable characters, and duplicate names in the same room get flagged.',
    steps: [
      { text: 'Keep it to 1–16 visible characters — emoji and symbols count double on some keyboards.' },
      { text: 'If the name is taken, another player in the room claimed it — add a number or an emoji.' },
    ],
  },
];

export const HOST_TOPICS: HelpTopic[] = [
  {
    id: 'host-relay',
    q: 'How phones connect — the outbound WebSocket',
    tags: ['host', 'relay', 'websocket', 'network', 'firewall'],
    cause: 'Your uq host dials OUT to the relay — nothing connects in.',
    steps: [
      { text: 'The host app keeps one outbound WebSocket to the relay — school and office networks sometimes block it.' },
      { text: 'If the relay shows offline on a filtered network, share the LAN QR from the stage page — phones on the same Wi-Fi join directly.' },
    ],
  },
  {
    id: 'host-code',
    q: 'Room code, lock and PIN — what they do',
    tags: ['host', 'code', 'lock', 'pin', 'room'],
    steps: [
      { text: 'The 4-letter code is what guests type or scan — it expires with the room.' },
      { text: 'Lock stops new guests from joining; the PIN adds a 4-digit check on top of the code.' },
      { text: 'The 5-minute grace: if your host app restarts or the relay blips, the room stays and everyone keeps their seats.' },
    ],
  },
  {
    id: 'host-lan',
    q: 'When to use the LAN QR',
    tags: ['host', 'lan', 'qr', 'offline', 'local'],
    steps: [
      { text: 'Use it when the relay is unreachable or the party is on the same Wi-Fi — phones scan it and connect straight to the host.' },
      { text: 'Guests on cellular still need the relay — LAN only covers same-network phones.' },
    ],
  },
  {
    id: 'host-restart',
    q: 'Guests stuck on "Reconnecting" after the app restarted',
    tags: ['host', 'restart', 'reconnecting', 'reboot', 'nas', 'server', 'proxy', 'tunnel'],
    cause: 'The room survives ~5 minutes of host downtime — past that it expires and everyone needs the code again.',
    steps: [
      { text: 'A quick restart is fine — the room stays alive ~5 minutes and guests keep their seats automatically.' },
      { text: 'If the app runs behind a tunnel or reverse proxy, make sure that also came back after a reboot — the app can be healthy locally while guests still see reconnecting.' },
      { text: 'If the room expired, re-open the stage page and share the new code/QR.' },
    ],
  },
  {
    id: 'host-songs',
    q: 'Songs missing or the library looks empty',
    tags: ['host', 'songs', 'library', 'empty', 'scan', 'rescan', 'missing', 'usdx', 'ultrastar'],
    cause: 'The host only lists songs it has indexed from its configured song folder.',
    steps: [
      { text: 'Point the app\'s song folder at your files — each song needs its .txt plus a matching audio file (mp3/ogg).' },
      { text: 'Hit "Rescan song folder" in the app after adding new songs, then reload the stage page.' },
      { text: 'Entries with a broken or missing .txt are skipped — check the scan output for skipped folders.' },
    ],
  },
  {
    id: 'host-tv-lag',
    q: 'TV lyrics stutter or the stage page lags',
    tags: ['host', 'tv', 'lag', 'stutter', 'fps', 'slow', 'performance', 'jitter'],
    cause: 'The stage page renders lyrics and effects live in a browser on the host machine.',
    steps: [
      { text: 'Run the stage page in Chrome or Edge with hardware acceleration enabled.' },
      { text: 'Close heavy tabs and apps on the host — the page shares the machine.' },
      { text: 'Still laggy? Restart the app and re-open the stage page.' },
    ],
  },
];

export interface HostStep { title: string; text: string }
export const HOST_STEPS: HostStep[] = [
  { title: 'Download', text: 'Grab the UQ app from the download page and install it on the computer connected to the TV.' },
  { title: 'Pair', text: 'Open the stage page — it shows a 4-letter code and a QR. That pairs this site to your stage.' },
  { title: 'Share the code', text: 'Guests open play.benjaminwild.co.uk, type the code (or scan the QR) and pick a seat. Their phone becomes the mic.' },
];

export const HOST_REQUIREMENTS: string[] = [
  'A computer on the same TV/network running UQ (Windows, macOS or Linux)',
  'Outbound WebSocket access to play.benjaminwild.co.uk (some school/office networks block it — use the LAN QR then)',
  'A modern browser for the stage page (Chrome/Edge/Safari)',
];

export const HOST_CHECKLIST: string[] = [
  'Stage page shows the 4-letter room code',
  'Host status in the app says "online"',
  'Guests type the code or scan the QR',
  'Phones on the same Wi-Fi can use the LAN QR instead',
];

/** In-app browsers that block mic — UA sniffing for the join banner. */
export function inAppBrowser(): 'Instagram' | 'Facebook' | 'WhatsApp' | 'Messenger' | null {
  const ua = navigator.userAgent;
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  if (/WhatsApp/i.test(ua)) return 'WhatsApp';
  if (/Messenger/i.test(ua)) return 'Messenger';
  return null;
}
