/**
 * fake-host — emulates a UQ host server for end-to-end relay testing.
 *
 * Usage:
 *   npm run fake-host                    (against local wrangler dev on :8787)
 *   BASE=https://your.workers.dev npx tsx scripts/fake-host.ts
 *
 * Emulates enough Stage surface to drive the ported phone controller:
 * - seats: stage/cmd POST /api/stage/join adds a StagePlayer and re-broadcasts
 *   state; /api/stage/leave removes it
 * - reqs: songs/browse + songs/search (fake 24-song library), cover (null),
 *   queue/list|add|remove, profile/get|update, stage:mic-sync/test-mic
 * - stage/cmd other routes return a canned {ok:true, body:{…}} echo
 * - pitch frames get counted and echoed into the state broadcast
 */
import WebSocket from 'ws';
import { envelope, parseMessage } from '@uq-play/protocol';

const BASE = (process.env.BASE ?? 'http://localhost:8787').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const HOST_NAME = process.env.HOST_NAME ?? 'Fake Host';
const HEARTBEAT_MS = 20_000;

const PLAYER_COLORS = ['#ec4899', '#38bdf8', '#a855f7', '#22c55e', '#f59e0b', '#ef4444'];
const AVATARS = ['🎤', '🎸', '🌟', '🔥', '👑', '🦄'];

const RAW_SONGS = [
  { id: 's01', title: 'Wonderwall', artist: 'Oasis', year: 1995, genre: 'Rock', durationSec: 258, hasCover: true },
  { id: 's02', title: 'Bohemian Rhapsody', artist: 'Queen', year: 1975, genre: 'Rock', durationSec: 354, hasCover: true },
  { id: 's03', title: 'Dancing Queen', artist: 'ABBA', year: 1976, genre: 'Pop', durationSec: 230, hasCover: true },
  { id: 's04', title: 'Mr. Brightside', artist: 'The Killers', year: 2003, genre: 'Indie', durationSec: 222, hasCover: true },
  { id: 's05', title: 'Shallow', artist: 'Lady Gaga & Bradley Cooper', year: 2018, genre: 'Pop', duet: true, duetSinger1: 'Ally', duetSinger2: 'Jackson', durationSec: 215, hasCover: true },
  { id: 's06', title: 'Sweet Caroline', artist: 'Neil Diamond', year: 1969, genre: 'Pop', durationSec: 201, hasCover: true },
  { id: 's07', title: 'Livin’ on a Prayer', artist: 'Bon Jovi', year: 1986, genre: 'Rock', durationSec: 250, hasCover: true },
  { id: 's08', title: 'I Will Survive', artist: 'Gloria Gaynor', year: 1978, genre: 'Disco', durationSec: 198, hasCover: true },
  { id: 's09', title: 'Don’t Stop Believin’', artist: 'Journey', year: 1981, genre: 'Rock', durationSec: 251, hasCover: true },
  { id: 's10', title: 'Total Eclipse of the Heart', artist: 'Bonnie Tyler', year: 1983, genre: 'Pop', durationSec: 269, hasCover: true },
  { id: 's11', title: 'Angels', artist: 'Robbie Williams', year: 1997, genre: 'Pop', durationSec: 265, hasCover: true },
  { id: 's12', title: 'Valerie', artist: 'Amy Winehouse', year: 2007, genre: 'Soul', durationSec: 233, hasCover: true },
  { id: 's13', title: 'Summer of ’69', artist: 'Bryan Adams', year: 1985, genre: 'Rock', durationSec: 215, hasCover: true },
  { id: 's14', title: 'Islands in the Stream', artist: 'Kenny Rogers & Dolly Parton', year: 1983, genre: 'Country', duet: true, duetSinger1: 'Kenny', duetSinger2: 'Dolly', durationSec: 253, hasCover: true },
  { id: 's15', title: 'Teenage Dirtbag', artist: 'Wheatus', year: 2000, genre: 'Indie', durationSec: 244, hasCover: true },
  { id: 's16', title: 'I Wanna Dance with Somebody', artist: 'Whitney Houston', year: 1987, genre: 'Pop', durationSec: 290, hasCover: true },
  { id: 's17', title: 'Africa', artist: 'Toto', year: 1982, genre: 'Rock', durationSec: 295, hasCover: true },
  { id: 's18', title: 'Rolling in the Deep', artist: 'Adele', year: 2010, genre: 'Pop', durationSec: 228, hasCover: true },
  { id: 's19', title: 'Take On Me', artist: 'a-ha', year: 1985, genre: 'Pop', durationSec: 225, hasCover: true },
  { id: 's20', title: 'Zombie', artist: 'The Cranberries', year: 1994, genre: 'Rock', durationSec: 306, hasCover: true },
  { id: 's21', title: 'My Way', artist: 'Frank Sinatra', year: 1969, genre: 'Jazz', durationSec: 276, hasCover: true },
  { id: 's22', title: 'Let It Go', artist: 'Idina Menzel', year: 2013, genre: 'Disney', durationSec: 223, hasCover: true },
  { id: 's23', title: 'Uptown Funk', artist: 'Mark Ronson ft. Bruno Mars', year: 2014, genre: 'Funk', durationSec: 270, hasCover: true },
  { id: 's24', title: 'Everywhere', artist: 'Fleetwood Mac', year: 1987, genre: 'Rock', durationSec: 220, hasCover: true },
];

const SONGS = RAW_SONGS.map(s => ({ ...s, hasAudio: true, tags: [] as string[] }));

let pitchCount = 0;
let singing: { songId: string; playerId: string } | null = null;
let phase = 'lobby';
let mode = 'classic';
const players = new Map<string, { id: string; name: string; color: string; avatar: string; role: string; micMode: string; ready: boolean; vip: boolean; joinedAt: number; lastSeen: number }>();
const queue: { queueId: string; songId: string; by: string }[] = [];

function state() {
  return {
    code: 'FAKE', active: true, playStyle: 'party',
    phase: singing ? 'singing' : phase, introSeen: true,
    playingSongId: singing?.songId ?? null,
    activeSingers: singing
      ? (() => { const p = players.get(singing!.playerId); return p ? [{ playerId: p.id, name: p.name, color: p.color, avatar: p.avatar, avatarUrl: p.avatarUrl, avatarFrame: p.avatarFrame, part: 1, micMode: p.micMode }] : []; })()
      : [],
    mode, difficulty: 'medium',
    settings: {
      maxPlayers: 8, votesPerPlayer: 2, enableMissions: true, enableTwists: true,
      surprisesEnabled: true, surpriseKinds: {}, tonyVoice: false,
      modeOptions: {
        trivia: { rounds: 8, secondsPerQuestion: 22, formats: ['audio', 'truefalse', 'cover'], closeMissClip: true, backwardsAudio: false },
        passTheMic: { intervalSec: 16, order: 'fixed' },
        medley: { songs: 4, sliceSec: 40, filter: 'all' },
        finishLyric: { everyNth: 4, vocals: 'mute', songs: 3 },
        blindBars: { difficulty: 'standard' },
        battle: { voteSecs: 15, optionsPerVote: 2, bracketSize: 8 },
        singing: { difficulty: 'medium', autoRotate: false, noFail: true },
      },
    },
    modeVote: null,
    players: [...players.values()],
    carousel: { index: 0, items: [] },
    countdownEndsAt: null, startedAt: singing ? Date.now() : null,
    paused: false, results: null, roundNumber: 0, battleVote: null, tournament: null,
    activeMiniGame: null, trivia: null, awards: null, medley: null, finishLyric: null,
    uqLive: null, songRecord: null, sessionSongCount: 0,
    effectiveMaxPlayers: 8, missions: null, predictions: null,
    surpriseVotes: {}, surprisesLeft: 0,
    pitchFramesSeen: pitchCount,
  };
}

function searchSongs(q: string) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return SONGS.filter(s => terms.every(t => `${s.title} ${s.artist}`.toLowerCase().includes(t)));
}

function handleCmd(method: string, path: string, body: any, playerId: string) {
  if (method === 'GET' && path === '/api/stage') return state();
  if (method === 'POST' && path === '/api/stage/phase') {
    const ok = ['menu', 'lobby', 'intro', 'mode-select', 'minigame-pick', 'trivia', 'select', 'battle-vote', 'bracket', 'countdown', 'singing', 'results', 'awards', 'uqlive'].includes(body?.phase);
    if (ok) { phase = body.phase; if (body.phase !== 'singing') singing = null; }
    return state();
  }
  if (method === 'POST' && path === '/api/stage/mode') {
    if (typeof body?.mode === 'string') { mode = body.mode; phase = 'select'; }
    return state();
  }
  if (method === 'GET' && path === '/api/party') return {
    queue: queue.map(q => ({ ...q, song: SONGS.find(s => s.id === q.songId) ?? null })).filter(q => q.song),
    votes: {}, nowPlaying: null, nowPlayingAt: null, voters: {},
    pendingRequests: [], swapRequests: [], battle: null, duetRequests: [],
    pendingCount: 0, signatures: {}, trivia: null, triviaScores: [],
    crowd: { avg: 0, count: 0, series: [] },
  };
  if (method === 'POST' && path === '/api/stage/join') {
    const existing = players.get(String(body?.playerId ?? playerId));
    if (existing) {
      return { ok: true, player: existing, seatKey: `sk-${existing.id}`, overflowReason: null, state: state() };
    }
    const active = [...players.values()].filter(p => p.role === 'player').length;
    const overflow = active >= 8 ? 'full' : null;
    const used = new Set([...players.values()].map(p => p.color));
    const p = {
      id: String(body?.playerId ?? playerId),
      name: String(body?.name ?? 'Guest').slice(0, 40) || 'Guest',
      color: body?.color ?? PLAYER_COLORS.find(c => !used.has(c)) ?? PLAYER_COLORS[0],
      avatar: body?.avatar ?? AVATARS[players.size % AVATARS.length],
      avatarUrl: body?.avatarUrl ?? null, avatarFrame: 'none',
      role: overflow ? 'audience' : 'player',
      vip: active === 0, ready: !!overflow,
      micMode: overflow ? 'none' : (body?.micMode ?? 'phone'),
      uqPlayerId: body?.uqPlayerId ?? null,
      joinedAt: Date.now(), lastSeen: Date.now(),
    };
    players.set(p.id, p);
    return { ok: true, player: p, seatKey: `sk-${p.id}`, overflowReason: overflow, state: state() };
  }
  if (method === 'POST' && path === '/api/stage/leave') {
    players.delete(String(body?.playerId ?? playerId));
    return state();
  }
  if (method === 'PATCH' && path.startsWith('/api/stage/players/')) {
    const p = players.get(decodeURIComponent(path.split('/').pop() ?? ''));
    if (p) Object.assign(p, { color: body?.color ?? p.color, avatar: body?.avatar ?? p.avatar, avatarUrl: body?.avatarUrl ?? p.avatarUrl, ready: body?.ready ?? p.ready, micMode: body?.micMode ?? p.micMode });
    return state();
  }
  if (method === 'POST' && path.endsWith('/role')) {
    const p = players.get(decodeURIComponent(path.split('/')[4] ?? ''));
    if (p && (body?.role === 'player' || body?.role === 'audience')) p.role = body.role;
    return state();
  }
  if (method === 'POST' && path === '/api/party/queue') {
    queue.push({ queueId: String(body?.songId), songId: String(body?.songId), by: String(body?.name ?? 'guest'), addedBy: String(body?.name ?? 'guest'), addedAt: Date.now() });
    return { ok: true };
  }
  if (method === 'POST' && path === '/api/queue/add') {
    queue.push({ queueId: String(body?.songId), songId: String(body?.songId), by: String(body?.name ?? 'guest') });
    return { ok: true };
  }
  if (method === 'DELETE' && path.startsWith('/api/party/queue/')) {
    const songId = decodeURIComponent(path.split('/').pop() ?? '');
    const i = queue.findIndex(q => q.songId === songId || q.queueId === songId);
    if (i >= 0) queue.splice(i, 1);
    return { ok: true };
  }
  if (method === 'POST' && path === '/api/queue/remove') {
    const i = queue.findIndex(q => q.songId === body?.songId);
    if (i >= 0) queue.splice(i, 1);
    return { ok: true };
  }
  if (method === 'POST' && path === '/api/stage/start') {
    const songId = String(body?.songId ?? '');
    const singers = Array.isArray(body?.singers) ? body.singers : [];
    const first = singers[0];
    const p = first ? players.get(String(first.playerId)) : undefined;
    if (songId && p) {
      singing = { songId, playerId: p.id };
      const i = queue.findIndex(q => q.songId === songId);
      if (i >= 0) queue.splice(i, 1);
    }
    return state();
  }
  return { ok: true, body: { ok: true, echo: { method, path } } };
}

let roomCode = '';
let hostToken = '';
/** next reconnect delay — `test:drop` overrides it to simulate an outage */
let dropWaitMs = 2_000;

async function register(): Promise<void> {
  console.log(`[fake-host] registering room at ${BASE} …`);
  const res = await fetch(`${BASE}/api/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hostName: HOST_NAME, appVersion: 'fake-0.1' }),
  });
  if (!res.ok) {
    console.error(`[fake-host] register failed: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const body = (await res.json()) as { code: string; hostToken: string };
  roomCode = body.code;
  hostToken = body.hostToken;
  console.log(`[fake-host] ROOM CODE: ${roomCode}`);
  if (process.env.ROOM_CODE_FILE) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(process.env.ROOM_CODE_FILE, roomCode);
  }
  console.log(`[fake-host] join page: ${BASE}/${roomCode}`);
}

function connect(): void {
  const ws = new WebSocket(`${WS_BASE}/ws/host?code=${roomCode}`);
  let hb: NodeJS.Timeout | undefined;
  let stateTimer: NodeJS.Timeout | undefined;
  const broadcast = () => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(envelope('state', { state: state() })));
  };

  ws.on('open', () => {
    ws.send(JSON.stringify(envelope('hello', { role: 'host', token: hostToken, appVersion: 'fake-0.1' })));
    hb = setInterval(() => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(envelope('ping', { t: Date.now() }))); }, HEARTBEAT_MS);
    stateTimer = setInterval(broadcast, 4_000);
  });

  ws.on('message', raw => {
    const parsed = parseMessage(raw.toString());
    if (!parsed.ok) return;
    const msg = parsed.msg;
    const res = (data: unknown) => {
      if (msg.playerId) ws.send(JSON.stringify(envelope('res', { to: msg.playerId, data }, { id: msg.id })));
    };
    switch (msg.type) {
      case 'player-joined':
        console.log(`[fake-host] + seat ${msg.payload.name} (${msg.payload.playerId})`);
        break;
      case 'left': {
        const p = players.get(msg.payload.playerId);
        if (p) { players.delete(p.id); broadcast(); }
        console.log(`[fake-host] - ${msg.payload.name ?? msg.payload.playerId} (${msg.payload.reason ?? '?'})`);
        break;
      }
      case 'action': {
        const aName = String(msg.payload.name ?? '');
        const aData = msg.payload.data as { playerId?: string; name?: string; ms?: number } | undefined;
        // test triggers — drive relay behaviours the UI can't reach
        if (aName === 'test:kick') {
          const target = aData?.playerId
            ?? [...players.values()].find(p => p.name === aData?.name)?.id
            ?? String(msg.playerId ?? '');
          console.log(`[fake-host] test:kick → ${target}`);
          if (target) ws.send(JSON.stringify(envelope('kick', { playerId: target })));
          break;
        }
        if (aName === 'test:drop') {
          dropWaitMs = Math.min(60_000, Math.max(500, Number(aData?.ms ?? 5_000)));
          console.log(`[fake-host] test:drop — offline for ${dropWaitMs}ms`);
          try { ws.close(4000, 'test drop'); } catch { /* ignore */ }
          break;
        }
        if (aName === 'test:lock' || aName === 'test:unlock') {
          const locked = aName === 'test:lock' ? aData?.locked !== false : false;
          console.log(`[fake-host] ${aName} → locked=${locked}`);
          ws.send(JSON.stringify(envelope('settings', { locked })));
          break;
        }
        if (aName === 'test:pin') {
          const pin = (aData?.pin ?? aData?.name ?? null) as string | null; // 'off' clears
          console.log(`[fake-host] test:pin → ${pin ?? 'clear'}`);
          ws.send(JSON.stringify(envelope('settings', { pin: pin === 'off' ? null : pin })));
          break;
        }
        console.log(`[fake-host] action ${msg.payload.name} from ${msg.playerId}`);
        break;
      }
      case 'req': {
        const { path, data } = msg.payload as { path: string; data?: any };
        console.log(`[fake-host] req ${path} from ${msg.playerId}`);
        if (path === 'songs/browse' || path === 'songs/search') {
          const all = path === 'songs/search' && data?.q ? searchSongs(String(data.q)) : SONGS;
          const offset = Number(data?.offset ?? 0);
          const limit = Math.min(50, Number(data?.limit ?? 25));
          return res({ ok: true, total: all.length, offset, songs: all.slice(offset, offset + limit) });
        }
        if (path === 'cover') return res({ ok: true, dataUrl: null });
        if (path === 'queue/list') return res({ ok: true, queue });
        if (path === 'queue/add') {
          queue.push({ queueId: String(data?.songId), songId: String(data?.songId), by: String(data?.name ?? 'guest') });
          // emulate the host starting the queued song: the adding player sings
          const p = players.get(String(msg.playerId));
          if (p) {
            singing = { songId: String(data?.songId), playerId: p.id };
            broadcast();
          }
          return res({ ok: true });
        }
        if (path === 'queue/remove') { const i = queue.findIndex(q => q.songId === data?.queueId); if (i >= 0) queue.splice(i, 1); return res({ ok: true }); }
        if (path === 'profile/get') { const p = players.get(String(msg.playerId)); return res({ ok: true, player: p ? { name: p.name, avatar: p.avatar } : null }); }
        if (path === 'profile/update') return res({ ok: true });
        if (path === 'stage:mic-sync' || path === 'stage:test-mic') return res({ ok: true });
        if (path === 'stage/cmd') {
          const out = handleCmd(String(data?.method ?? 'GET'), String(data?.path ?? ''), data?.body, String(msg.playerId));
          broadcast(); // join/leave/role changed the roster
          return res({ ok: true, status: 200, body: out });
        }
        return res({ ok: false, error: 'unknown-path' });
      }
      case 'pitch':
        pitchCount += msg.payload.frames.length;
        if (pitchCount - msg.payload.frames.length === 0) {
          console.log(`[fake-host] first pitch frames from ${msg.playerId}`);
        }
        break;
      case 'pong':
        break;
      default:
        console.log(`[fake-host] ${msg.type}`, JSON.stringify(msg.payload));
    }
  });

  ws.on('close', (code_, reason) => {
    clearInterval(hb); clearInterval(stateTimer);
    if (code_ === 4404 || code_ === 4408) {
      // room is gone — a real host would register a fresh one
      console.log(`[fake-host] room expired (${code_}) — re-registering`);
      void register().then(connect);
      return;
    }
    // same room, same credentials — like the UQ host adapter re-opening its
    // socket after a network blip; the relay keeps the room through grace
    const wait = dropWaitMs;
    dropWaitMs = 2_000;
    console.log(`[fake-host] socket closed ${code_} ${reason} — reconnecting in ${wait}ms`);
    setTimeout(connect, wait);
  });
  ws.on('error', err => console.error('[fake-host] ws error', err.message));
}

async function main(): Promise<void> {
  await register();
  connect();
}

void main();
