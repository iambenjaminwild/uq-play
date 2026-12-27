/**
 * demo.ts — a self-contained fake Stage host for the 90-second demo.
 *
 * `?demo=1` (or the "watch the demo" link on the join screen) boots the real
 * StageController against a DemoClient instead of a relay connection. The
 * client speaks the same wire protocol the RelayClient would emit — join,
 * req/res, action — backed by a tiny in-page host: a fake song library, two
 * bot singers and a scripted three-song set. Everything the visitor taps
 * (queue, predict, react, mic-mode, role) round-trips through the same code
 * paths a real room uses — it's a demo by subtraction, not a mock UI.
 *
 * Wire surface used (see lib/relaySocket.ts):
 *   send({type:'req'})    → we answer {type:'res', id:<same>, payload:{to,data}}
 *   send({type:'action'}) → merged into state, rebroadcast as `state`/`send`
 *   send({type:'pitch'})  → dropped (no host needs it)
 *   send({type:'ping'})   → {type:'pong', payload:{t}}
 *   connect()             → onJoined + onStatus('joined'), then the script runs
 */
import { envelope, type Message } from '@uq-play/protocol';
import type { ClientFactory, RelayLike } from './relaySocket';
import type {
  PartyState,
  QueueItem,
  StagePlayer,
  StageResultEntry,
  StageState,
  Song,
} from './api';
import type { SongSummary } from './reqPaths';

type Handlers = Parameters<ClientFactory>[0];

const TICK_MS = 400;
const SING_SEC = 22;

interface DemoSong extends SongSummary {
  /** scored target for the scripted singer(s) */
  line: number;
  lines: string[];
}

const DEMO_SONGS: DemoSong[] = [
  { id: 'demo-01', title: 'Neon Skyline', artist: 'The Voltage Club', year: 2016, genre: 'Synthpop', language: 'en', bpm: 118, durationSec: 214, hasCover: false, hasAudio: true, hasVideo: true, line: 5000, lines: ['We painted the town in electric blue', 'Every streetlight humming just for you', 'Neon skyline, hold me tonight', 'The city never sleeps and neither do I'] },
  { id: 'demo-02', title: 'Midnight Rodeo', artist: 'Cassie Del Rey', year: 2011, genre: 'Country', language: 'en', bpm: 96, durationSec: 198, line: 4500, lines: ['Dust on my boots and stars in my eyes', 'Riding that midnight rodeo', 'Eight seconds darling, hold on tight', 'Under the neon moon we go'] },
  { id: 'demo-03', title: 'Golden Hour', artist: 'Solstice', year: 2019, genre: 'Indie', language: 'en', bpm: 104, durationSec: 187, line: 6200, lines: ['Stay with me through the golden hour', 'Light bends slow around your face', 'We were never in a hurry', 'Sunset keeps our secret place'], duet: true },
  { id: 'demo-04', title: 'Thunderhead', artist: 'Storm Lantern', year: 2008, genre: 'Rock', language: 'en', bpm: 142, durationSec: 233, line: 7200, lines: ['Clouds roll in like a marching band', 'Thunderhead over dry land', 'Strike me down or light my way', 'I was born on a stormy day'] },
  { id: 'demo-05', title: 'Fever Disco', artist: 'Mirrorball Saints', year: 1978, genre: 'Disco', language: 'en', bpm: 121, durationSec: 205, line: 5800, lines: ['Fever disco, burning bright', 'Satin shirts and strobe-lit nights', 'Spin me round that mirrored ball', 'We were dancing through it all'] },
  { id: 'demo-06', title: 'Paper Rockets', artist: 'June & The Jets', year: 2014, genre: 'Pop', language: 'en', bpm: 128, durationSec: 192, line: 4100, lines: ['Fold the sky into paper rockets', 'Launch our dreams from empty pockets', 'Higher than the ceiling fans', 'Land somewhere with better plans'] },
  { id: 'demo-07', title: 'Sirens of Sea', artist: 'Anchors Aweigh', year: 2003, genre: 'Folk Rock', language: 'en', bpm: 88, durationSec: 245, line: 5300, lines: ['The sirens of the sea are calling', 'Salt and thunder, night is falling', 'Tie the mast and hold the wheel', 'Nothing out here quite feels real'] },
  { id: 'demo-08', title: 'Violet Underground', artist: 'Hex Girlfriend', year: 2021, genre: 'Alt', language: 'en', bpm: 135, durationSec: 178, line: 6600, lines: ['Meet me in the violet underground', 'Where the bassline shakes the ground', 'Neon bruises on my knees', 'Dancing like a crime spree'] },
  { id: 'demo-09', title: 'Last Train Home', artist: 'The Wanderlings', year: 1998, genre: 'Britpop', language: 'en', bpm: 110, durationSec: 221, line: 4800, lines: ['Catch me on the last train home', 'City blur through glass and chrome', 'Every stop a memory', 'You were always next to me'] },
  { id: 'demo-10', title: 'Chrome Hearts', artist: 'Velvet Static', year: 2017, genre: 'Electropop', language: 'en', bpm: 124, durationSec: 203, line: 5900, lines: ['Chrome hearts in the dashboard glow', 'Midnight miles, nowhere to go', 'Silver lining in your smile', 'Stay with me a little while'] },
  { id: 'demo-11', title: 'Bonfire Saints', artist: 'Harbour Lights', year: 2012, genre: 'Indie Folk', language: 'en', bpm: 92, durationSec: 216, line: 4400, lines: ['We are the bonfire saints', 'Burning off our last restraints', 'Embers rising to the moon', 'Summer ended far too soon'], duet: true },
  { id: 'demo-12', title: 'Satellite Love', artist: 'Orbit Fox', year: 2020, genre: 'Synthwave', language: 'en', bpm: 100, durationSec: 226, line: 6100, lines: ['Satellite love, beaming down', 'Signal lost above this town', 'Tracing circles in the dark', 'Every orbit leaves a spark'] },
  { id: 'demo-13', title: 'Howlin\u2019 Moon', artist: 'Big Mama Vox', year: 1986, genre: 'Blues', language: 'en', bpm: 72, durationSec: 254, line: 3900, lines: ['Howlin\u2019 at the moon all night', 'Blues don\u2019t stop for morning light', 'Whiskey honey on my tongue', 'Sing it like the night is young'] },
  { id: 'demo-14', title: 'Tokyo Rain', artist: 'Prism Veil', year: 2018, genre: 'J-Pop', language: 'ja', bpm: 132, durationSec: 189, line: 6900, lines: ['Neon reflecting in Tokyo rain', 'Umbrellas bloom down every lane', 'Silent trains and window light', 'Falling through the velvet night'] },
  { id: 'demo-15', title: 'Crown of Static', artist: 'Ivory Throne', year: 2009, genre: 'Metal', language: 'en', bpm: 155, durationSec: 241, line: 7400, lines: ['Wear the crown of static', 'Feedback echoes dramatic', 'Amplify the noise inside', 'Ride the gain, let it ride'] },
  { id: 'demo-16', title: 'Slow Parade', artist: 'Marietta Grey', year: 1995, genre: 'Soul', language: 'en', bpm: 68, durationSec: 232, line: 4600, lines: ['Join the slow parade', 'Every colour starts to fade', 'But your voice stays gold', 'Growing sweeter growing old'] },
  { id: 'demo-17', title: 'Fiesta Neon', artist: 'Los Cactus', year: 2015, genre: 'Latin Pop', language: 'es', bpm: 126, durationSec: 196, line: 5700, lines: ['Fiesta neon, baila conmigo', 'Las estrellas son testigo', 'La noche empieza ya', 'Nunca va a terminar'] },
  { id: 'demo-18', title: 'Ghost Frequency', artist: 'Dial Tone', year: 2022, genre: 'Alt Rock', language: 'en', bpm: 138, durationSec: 208, line: 6300, lines: ['Tuning into ghost frequency', 'Static whispers back at me', 'You transmit, I receive', 'Radio make believe'] },
  { id: 'demo-19', title: 'Amarillo Sky', artist: 'Dust Bowl Poets', year: 2001, genre: 'Americana', language: 'en', bpm: 84, durationSec: 237, line: 4200, lines: ['Underneath the Amarillo sky', 'Windmill spinning lullabies', 'Miles of nowhere, tank is low', 'Your hand in mine is all I know'] },
  { id: 'demo-20', title: 'Laserlight', artist: 'Nova Reign', year: 2023, genre: 'Hyperpop', language: 'en', bpm: 160, durationSec: 172, line: 7800, lines: ['Laserlight cuts through the smoke', 'Heartbeat syncs to every stroke', 'Glitch the world and let it glow', 'Faster than you\u2019ll ever know'] },
  { id: 'demo-21', title: 'Velvet Rope', artist: 'Sasha Blue', year: 1999, genre: 'R&B', language: 'en', bpm: 94, durationSec: 228, line: 5100, lines: ['Behind the velvet rope', 'Everybody losing hope', 'But you glide on through', 'Like the night was made for you'], duet: true },
  { id: 'demo-22', title: 'Campfire Chorus', artist: 'The Pine Box Scouts', year: 2013, genre: 'Folk', language: 'en', bpm: 102, durationSec: 201, line: 3800, lines: ['Sing the campfire chorus', 'Everybody join in for us', 'Sparks fly up to meet the stars', 'This simple life is ours'] },
  { id: 'demo-23', title: 'Digital Rain', artist: 'Codec Kid', year: 2019, genre: 'Electronic', language: 'en', bpm: 140, durationSec: 215, line: 6700, lines: ['Digital rain on the window screen', 'Pixels washing colour clean', 'All your data, all your dreams', 'Flowing down in silver streams'] },
  { id: 'demo-24', title: 'Midnight Sun', artist: 'Aurora Veil', year: 2016, genre: 'Dream Pop', language: 'en', bpm: 90, durationSec: 243, line: 4900, lines: ['Underneath the midnight sun', 'The day and night are one', 'Sleep can wait, the sky is gold', 'Summer never lets us go'] },
];

const BOTS: StagePlayer[] = [
  { id: 'demo-bot-1', name: 'DJ Nova', color: '#7900e8', avatar: '🦊', role: 'player', vip: true, ready: true, micMode: 'tv-1', joinedAt: 0, lastSeen: 0 },
  { id: 'demo-bot-2', name: 'Rex', color: '#ec4899', avatar: '🐯', role: 'player', vip: false, ready: true, micMode: 'tv-2', joinedAt: 0, lastSeen: 0 },
];

const PLAYER_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#ef4444', '#a855f7', '#14b8a6'];
/** The demo persona is fixed — it must never pick up the device owner's
 *  stored name/avatar/photo, this is a scripted showcase, not a real seat. */
const DEMO_NAME = 'Tony';
const DEMO_AVATAR = '🤖';

function baseState(): StageState {
  return {
    code: 'DEMO',
    active: true,
    playStyle: 'party',
    phase: 'lobby',
    introSeen: true,
    mode: 'karaoke',
    difficulty: 'medium',
    settings: {
      modeOptions: {
        trivia: { rounds: 6, secondsPerQuestion: 20, formats: ['audio', 'truefalse', 'cover'], closeMissClip: false, backwardsAudio: false },
        passTheMic: { intervalSec: 30, order: 'random' },
        medley: { songs: 4, sliceSec: 45, filter: 'all' },
        finishLyric: { everyNth: 3, vocals: 'faint', songs: 3 },
        blindBars: { difficulty: 'standard' },
        hitlist: { teamMode: 'teams', chartSongs: 8 },
        battle: { voteSecs: 20, optionsPerVote: 2, bracketSize: 4 },
        singing: { difficulty: 'medium', autoRotate: true, noFail: true },
      },
      narratorEnabled: false,
      showIntroTutorial: false,
      lobbyHowToEnabled: true,
      modeVotingEnabled: false,
      micMonitorEnabled: false,
      micMonitorVolume: 0.5,
      songPreviewEnabled: false,
      partyAwardsEnabled: true,
      audienceTwistsEnabled: true,
      surprisesEnabled: true,
      missionsEnabled: false,
      crowdGamesEnabled: true,
      maxPlayers: 8,
    },
    modeVote: null,
    players: [],
    carousel: { songId: null, query: '', filter: 'all', genre: '', decade: '', controlledBy: null, updatedAt: 0 },
    playingSongId: null,
    activeSingers: [],
    countdownEndsAt: null,
    startedAt: null,
    paused: false,
    results: null,
    roundNumber: 0,
    battleVote: null,
    tournament: null,
    activeMiniGame: null,
    trivia: null,
    awards: null,
    medley: null,
    finishLyric: null,
    sessionSongCount: 0,
    effectiveMaxPlayers: 8,
    missions: null,
    predictions: null,
    surpriseVotes: {},
    surprisesLeft: 0,
    uqLive: null,
  };
}

function asSong(s: DemoSong): Song {
  return s as unknown as Song;
}

export class DemoClient implements RelayLike {
  readonly playerId = 'demo-you';
  private handlers: Handlers;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private interval: ReturnType<typeof setInterval> | null = null;
  private state: StageState;
  private queue: QueueItem[] = [];
  private songIdx = 0;
  private closed = false;
  private you: StagePlayer;

  constructor(handlers: Handlers, name: string, avatar?: string) {
    this.handlers = handlers;
    void name; void avatar; // demo always plays as the fixed Tony persona
    this.you = {
      id: this.playerId,
      name: DEMO_NAME,
      color: PLAYER_COLORS[0],
      avatar: DEMO_AVATAR,
      avatarUrl: null,
      role: 'player',
      vip: false,
      ready: true,
      micMode: 'phone',
      joinedAt: Date.now(),
      lastSeen: Date.now(),
    };
    this.state = baseState();
    this.state.players = [this.you, ...BOTS.map(b => ({ ...b }))];
  }

  connect(): void {
    this.after(80, () => {
      this.handlers.onJoined?.({
        playerId: this.playerId,
        playerToken: 'demo',
        hostOnline: true,
        room: { code: 'DEMO', hostName: 'UQ Demo', maxPlayers: 8 },
      } as never);
      this.handlers.onStatus?.('joined');
      this.pushState();
      this.pushParty();
      this.runScript();
    });
  }

  close(): void {
    this.closed = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    if (this.interval) clearInterval(this.interval);
  }

  leave(): void {
    this.close();
  }

  send(msg: Message): void {
    if (this.closed) return;
    switch (msg.type) {
      case 'req':
        this.routeReq(msg.payload.path, msg.payload.data)
          .then(data => this.handlers.onMessage?.(envelope('res', { to: this.playerId, data }, { id: msg.id })))
          .catch(() => this.handlers.onMessage?.(envelope('res', { to: this.playerId, data: { ok: false, error: 'demo' } }, { id: msg.id })));
        break;
      case 'action':
        this.onAction(String(msg.payload.name ?? ''), msg.payload.data);
        break;
      case 'ping':
        this.handlers.onMessage?.(envelope('pong', { t: (msg.payload as { t?: number })?.t ?? Date.now() } as never));
        break;
      default:
        break; // pitch etc — nothing to do
    }
  }

  // ---------- timers / broadcasts ----------

  private after(ms: number, fn: () => void): void {
    const t = setTimeout(() => { this.timers.delete(t); if (!this.closed) fn(); }, ms);
    this.timers.add(t);
  }

  private pushState(): void {
    this.handlers.onMessage?.(envelope('state', { state: this.snapshot() }));
  }

  private pushParty(): void {
    this.handlers.onMessage?.(envelope('action', {
      name: 'party',
      data: this.partyState(),
    }));
  }

  private pushLive(payload: unknown): void {
    this.handlers.onMessage?.(envelope('action', { name: 'stage:live', data: payload }));
  }

  private snapshot(): StageState {
    return { ...this.state, players: this.state.players.map(p => ({ ...p })) };
  }

  private partyState(): PartyState {
    return {
      queue: this.queue,
      votes: {},
      nowPlaying: this.state.playingSongId,
      nowPlayingAt: this.state.startedAt,
      voters: {},
    } as PartyState;
  }

  // ---------- request router (mirrors server/relay/relayRequests.ts surface) ----------

  private async routeReq(path: string, raw: unknown): Promise<unknown> {
    const data = (raw ?? {}) as Record<string, unknown>;
    if (path === 'stage/cmd') {
      try {
        const body = this.routeCmd(String(data.method ?? 'GET'), String(data.path ?? ''), data.body);
        // stage/cmd responses are {ok,status,body} — the ported req() unwraps `body`
        return { ok: true, status: 200, body };
      } catch (e) {
        return { ok: false, status: 500, error: (e as Error).message };
      }
    }
    switch (path) {
      case 'songs/browse': {
        let list = DEMO_SONGS;
        const f = (data.filters ?? {}) as Record<string, unknown>;
        if (f.filter === 'duets') list = list.filter(s => s.duet);
        if (typeof f.genre === 'string' && f.genre) list = list.filter(s => s.genre?.toLowerCase() === String(f.genre).toLowerCase());
        const offset = Number(data.offset) || 0;
        const limit = Math.max(1, Math.min(50, Number(data.limit) || 50));
        return { ok: true, total: list.length, offset, songs: list.slice(offset, offset + limit) };
      }
      case 'songs/search': {
        const q = String(data.q ?? '').toLowerCase().trim();
        const hits = !q ? DEMO_SONGS : DEMO_SONGS.filter(s =>
          q.split(/\s+/).every(w => `${s.title} ${s.artist} ${s.genre} ${s.year}`.toLowerCase().includes(w)));
        const offset = Number(data.offset) || 0;
        const limit = Math.max(1, Math.min(50, Number(data.limit) || 25));
        return { ok: true, total: hits.length, offset, songs: hits.slice(offset, offset + limit) };
      }
      case 'cover':
        return { ok: false, error: 'no cover' };
      case 'queue/list':
        return { ok: true, queue: this.queue };
      case 'queue/add':
      case 'queue/remove':
        return this.routeCmd(path === 'queue/add' ? 'POST' : 'DELETE', `/api/party/queue${path === 'queue/remove' ? `/${String(data.queueId ?? data.songId ?? '')}` : ''}`, data);
      case 'party':
        return { ok: true, party: this.partyState() };
      case 'stage/state':
        return { ok: true, state: this.snapshot() };
      case 'profile/get':
        return { ok: true, player: { name: this.you.name, avatar: this.you.avatar } };
      case 'profile/update':
        return { ok: true };
      case 'stage:mic-sync':
      case 'stage:test-mic':
        return { ok: true };
      default:
        return { ok: false, error: `demo: unmapped ${path}` };
    }
  }

  private routeCmd(method: string, path: string, body: unknown): unknown {
    const b = (body ?? {}) as Record<string, unknown>;
    const playerMatch = /^\/api\/stage\/players\/([^/]+)(\/role)?$/.exec(path);

    if (method === 'GET' && path === '/api/stage') return this.snapshot();
    if (method === 'GET' && path === '/api/party') return this.partyState();
    if (method === 'GET' && path === '/api/me') return { ok: true, host: false };
    if (method === 'POST' && path === '/api/stage/join') return this.demoJoin(b);
    if (method === 'POST' && path === '/api/stage/leave') {
      this.state.players = this.state.players.filter(p => p.id !== String(b.playerId));
      this.pushState();
      return this.snapshot();
    }
    if (playerMatch && method === 'PATCH') {
      const p = this.state.players.find(x => x.id === playerMatch[1]);
      if (p) {
        if (b.ready !== undefined) p.ready = !!b.ready;
        if (typeof b.micMode === 'string') p.micMode = b.micMode as StagePlayer['micMode'];
        if (typeof b.color === 'string') p.color = b.color;
        if (p.id === this.you.id) {
          p.name = DEMO_NAME;
          p.avatar = DEMO_AVATAR;
          p.avatarUrl = null;
        } else {
          if (typeof b.name === 'string' && b.name.trim()) p.name = b.name.trim().slice(0, 40);
          if (typeof b.avatar === 'string') p.avatar = b.avatar.slice(0, 8);
          if (b.avatarUrl !== undefined) p.avatarUrl = b.avatarUrl as string | null;
        }
        p.lastSeen = Date.now();
      }
      this.pushState();
      return this.snapshot();
    }
    if (playerMatch && method === 'POST' && playerMatch[2]) {
      const p = this.state.players.find(x => x.id === playerMatch[1]);
      if (!p) return { ok: false, error: 'Player not found.' };
      const role = String(b.role) as StagePlayer['role'];
      if (role === 'player') {
        const active = this.state.players.filter(x => x.role !== 'audience').length;
        const maxP = this.state.effectiveMaxPlayers ?? 8;
        if (p.role === 'audience' && active >= maxP) return { ok: false, error: `Room is full (${maxP}/${maxP} players).` };
        p.role = 'player';
        if (p.micMode === 'none') p.micMode = 'phone';
        p.ready = false;
      } else {
        p.role = 'audience';
        p.micMode = 'none';
        p.ready = true;
        p.vip = false;
      }
      this.pushState();
      return this.snapshot();
    }
    if (method === 'POST' && path === '/api/party/queue') {
      const song = DEMO_SONGS.find(s => s.id === String(b.songId));
      if (!song) return { ok: false, error: 'song not found' };
      this.queue.push({
        songId: song.id,
        addedBy: String(b.name ?? this.you.name).slice(0, 40),
        addedAt: Date.now(),
        votes: 0,
        song: asSong(song),
      });
      this.pushParty();
      return { ok: true };
    }
    if (method === 'DELETE' && /^\/api\/party\/queue\//.test(path)) {
      const id = decodeURIComponent(path.split('/').pop() ?? '');
      this.queue = this.queue.filter(q => q.songId !== id);
      this.pushParty();
      return { ok: true };
    }
    if (method === 'POST' && path === '/api/party/vote') return { ok: true };
    if (method === 'DELETE' && /^\/api\/party\/vote\//.test(path)) return { ok: true };
    if (method === 'GET' && path === '/api/party/queue') return { ok: true, queue: this.queue };
    // catch-all for settings/social endpoints the phone may poke in demo
    return { ok: true };
  }

  private demoJoin(b: Record<string, unknown>) {
    const pid = String(b.playerId ?? '') || this.playerId;
    let p = this.state.players.find(x => x.id === pid);
    if (!p) {
      const isYou = pid === this.you.id;
      p = {
        id: pid,
        name: isYou ? DEMO_NAME : String(b.name ?? 'Guest').slice(0, 40) || 'Guest',
        color: String(b.color ?? PLAYER_COLORS[this.state.players.length % PLAYER_COLORS.length]),
        avatar: isYou ? DEMO_AVATAR : typeof b.avatar === 'string' ? b.avatar.slice(0, 8) : '🎤',
        avatarUrl: isYou ? null : (b.avatarUrl as string | null) ?? null,
        role: 'player',
        vip: false,
        ready: true,
        micMode: (b.micMode as StagePlayer['micMode']) ?? 'phone',
        joinedAt: Date.now(),
        lastSeen: Date.now(),
      };
      this.state.players.push(p);
      if (p.id === this.you.id) Object.assign(this.you, p);
    }
    this.pushState();
    return { ok: true, player: { ...p }, seatKey: 'demo', overflowReason: null, state: this.snapshot() };
  }

  // ---------- inbound actions ----------

  private onAction(name: string, data: unknown): void {
    const d = (data ?? {}) as Record<string, unknown>;
    if (name === 'stage:predict' && this.state.predictions) {
      const pr = this.state.predictions;
      pr.picks = pr.picks.filter(p => p.voterId !== String(d.playerId));
      pr.picks.push({ voterId: String(d.playerId ?? this.playerId), name: String(d.name ?? this.you.name), pick: String(d.pick ?? '') });
      this.pushState();
    } else if (name === 'stage:react') {
      // echo back like the host fanout — the phone animates it locally
      this.handlers.onMessage?.(envelope('send', { to: '*', action: { name, data } }));
    } else if (name === 'stage:surprise-vote') {
      this.state.surpriseVotes = { ...(this.state.surpriseVotes ?? {}), [String(d.playerId ?? this.playerId)]: String(d.kind ?? 'golden-rush') as never };
      this.pushState();
    }
    // stage:control / carousel / mic-request / mission / twist — no-op in demo
  }

  // ---------- the scripted set ----------

  private runScript(): void {
    const songs: { s: DemoSong; singers: string[] }[] = [
      { s: DEMO_SONGS[0], singers: ['demo-bot-1'] },
      { s: DEMO_SONGS[2], singers: ['demo-bot-1', 'demo-bot-2'] }, // duet
      { s: DEMO_SONGS[3], singers: ['demo-bot-2'] },
    ];

    // bots pre-queue the set so the party strip is alive from the start
    this.after(1800, () => {
      for (const { s } of songs) {
        this.queue.push({
          songId: s.id,
          addedBy: s === songs[0].s ? 'DJ Nova' : s === songs[1].s ? 'DJ Nova' : 'Rex',
          addedAt: Date.now(),
          votes: 0,
          song: asSong(s),
        });
      }
      this.pushParty();
    });

    // the visitor's own queued pick headlines the finale if they added one
    const t0 = 4200;
    let cursor = t0;
    for (let i = 0; i < songs.length; i++) {
      const round = songs[i];
      const isLast = i === songs.length - 1;
      this.after(cursor, () => this.startCountdown(round, isLast));
      cursor += 4000; // countdown
      this.after(cursor, () => this.startSinging(round));
      cursor += SING_SEC * 1000;
      this.after(cursor, () => this.finishSong(round, i));
      cursor += 6500; // results
    }
    this.after(cursor, () => this.endSet(songs));
  }

  private startCountdown(round: { s: DemoSong; singers: string[] }, pickFromQueue: boolean): void {
    this.state.roundNumber += 1;
    // finale: if the visitor queued a song, they headline it
    if (pickFromQueue) {
      const mine = this.queue.find(q => this.state.players.some(p => p.id === this.playerId && p.name === q.addedBy));
      if (mine) {
        const s = DEMO_SONGS.find(x => x.id === mine.songId) ?? round.s;
        round.s = s;
        round.singers = [this.playerId];
        this.queue = this.queue.filter(q => q !== mine);
      }
    }
    this.queue = this.queue.filter(q => q.songId !== round.s.id);
    this.state.phase = 'countdown';
    this.state.playingSongId = round.s.id;
    this.state.results = null;
    this.state.countdownEndsAt = Date.now() + 3800;
    this.state.activeSingers = round.singers.map((pid, i) => {
      const p = this.state.players.find(x => x.id === pid)!;
      return { playerId: pid, name: p.name, color: p.color, avatar: p.avatar, avatarUrl: p.avatarUrl, avatarFrame: p.avatarFrame, part: (i + 1) as 1 | 2, micMode: p.micMode };
    });
    this.state.predictions = round.singers.length === 1
      ? { kind: 'overunder', line: round.s.line, locksAt: Date.now() + 12000, picks: [] }
      : { kind: 'winner', line: 0, locksAt: Date.now() + 12000, picks: [] };
    this.state.surpriseVotes = {};
    this.pushState();
    this.pushParty();
  }

  private startSinging(round: { s: DemoSong; singers: string[] }): void {
    this.state.phase = 'singing';
    this.state.startedAt = Date.now();
    this.state.countdownEndsAt = null;
    this.pushState();
    // reset the lyric/score card so the previous song's feed doesn't bleed in
    this.pushLive({ lyric: '', posS: 0, scores: [] });

    const targets = round.singers.map((pid, i) => ({
      pid,
      name: this.state.players.find(p => p.id === pid)?.name ?? 'Singer',
      color: this.state.players.find(p => p.id === pid)?.color ?? '#fff',
      total: Math.round(round.s.line * (i === 0 ? 1.15 : 0.9) + (pid === this.playerId ? 600 : 0)),
      acc: 68 + Math.round(Math.random() * 22),
    }));

    let pos = 0;
    let streak = 0;
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
    const iv = setInterval(() => {
      // self-owning: a superseded or stale interval kills itself — never push
      // live packets for a song that isn't current
      if (this.closed || this.interval !== iv) { clearInterval(iv); return; }
      pos += TICK_MS / 1000;
      if (pos >= SING_SEC || this.state.phase !== 'singing') {
        clearInterval(iv);
        if (this.interval === iv) this.interval = null;
        return;
      }
      const frac = pos / SING_SEC;
      const lineIdx = Math.min(round.s.lines.length - 1, Math.floor(frac * round.s.lines.length));
      const inLine = frac * round.s.lines.length - lineIdx;
      const scores = targets.map(t => {
        if (Math.random() < 0.3) streak += 1;
        return {
          playerId: t.pid,
          name: t.name,
          color: t.color,
          total: Math.round(t.total * Math.min(1, frac * 1.02)),
          accuracy: Math.max(40, Math.min(99, Math.round(t.acc + Math.sin(frac * 9) * 6))),
          streak: Math.min(12, streak),
          hitting: Math.random() < 0.55,
          vol: 0.4 + Math.random() * 0.5,
        };
      });
      this.pushLive({
        lyric: round.s.lines[lineIdx],
        posS: pos,
        lyricStart: (lineIdx / round.s.lines.length) * SING_SEC,
        lyricEnd: ((lineIdx + 1) / round.s.lines.length) * SING_SEC,
        lyricWords: null,
        scores,
        _inLine: inLine,
      });
    }, TICK_MS);
    this.interval = iv;
  }

  private finishSong(round: { s: DemoSong; singers: string[] }, roundIdx: number): void {
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
    const entries: StageResultEntry[] = round.singers.map((pid, i) => {
      const p = this.state.players.find(x => x.id === pid)!;
      const total = Math.round(round.s.line * (i === 0 ? 1.15 : 0.9) + (pid === this.playerId ? 600 : 0));
      const accuracy = 62 + Math.round(Math.random() * 30);
      return {
        playerId: pid,
        name: p.name,
        color: p.color,
        avatar: p.avatar,
        avatarUrl: p.avatarUrl,
        avatarFrame: p.avatarFrame,
        part: (i + 1) as 1 | 2,
        noteScore: total - 400,
        goldenScore: 200,
        lineBonus: 200,
        total,
        accuracy,
        maxStreak: 8 + roundIdx * 2,
        rating: total > 8000 ? 'Legendary' : total > 6000 ? 'Amazing' : total > 4000 ? 'Great' : 'Good',
      };
    });
    const top = Math.max(0, ...entries.map(e => e.total));
    const pr = this.state.predictions;
    let prediction = null;
    if (pr) {
      const winner = entries.slice().sort((a, b) => b.total - a.total)[0];
      const outcome = pr.kind === 'winner' ? winner?.playerId ?? '' : top > pr.line ? 'over' : 'under';
      prediction = {
        kind: pr.kind,
        line: pr.line,
        outcome,
        outcomeLabel: pr.kind === 'winner' ? (winner?.name ?? '') : outcome === 'over' ? `Over ${pr.line.toLocaleString()}` : `Under ${pr.line.toLocaleString()}`,
        winners: pr.picks.filter(p => p.pick === outcome).map(p => ({ voterId: p.voterId, name: p.name })),
        total: pr.picks.length,
      };
    }
    this.state.phase = 'results';
    this.state.predictions = null;
    this.state.results = {
      songId: round.s.id,
      title: round.s.title,
      artist: round.s.artist,
      difficulty: 'medium',
      mode: 'karaoke',
      finishedAt: Date.now(),
      entries,
      prediction,
    };
    this.state.sessionSongCount = (this.state.sessionSongCount ?? 0) + 1;
    this.pushState();
    this.pushParty();
  }

  private endSet(songs: { s: DemoSong; singers: string[] }[]): void {
    const board = this.state.players
      .filter(p => p.role === 'player')
      .map(p => ({ p, score: 5000 + Math.round(Math.random() * 4000) }))
      .sort((a, b) => b.score - a.score);
    const top = board[0];
    this.state.phase = 'awards';
    this.state.awards = {
      totalSongs: songs.length,
      index: 0,
      finished: true,
      awards: [
        {
          id: 'party-mvp',
          icon: '🏆',
          title: 'Demo MVP',
          subtitle: `${songs.length} songs · full set complete`,
          winnerName: top?.p.name ?? 'DJ Nova',
          winnerColor: top?.p.color ?? '#7900e8',
          winnerAvatar: top?.p.avatar,
          statLabel: `${top?.score.toLocaleString() ?? '—'} pts`,
        },
        {
          id: 'crowd-favourite',
          icon: '🎉',
          title: 'Thanks for watching!',
          subtitle: 'This was the UQ Stage demo — every tap was real. Grab a room code to play for keeps.',
          winnerName: 'You',
          winnerColor: this.you.color,
          winnerAvatar: this.you.avatar,
          statLabel: 'play.benjaminwild.co.uk',
        },
      ],
    };
    this.pushState();
  }
}

/** ClientFactory for `new RelaySocket('DEMO', name, avatar, makeDemoClient)`. */
export function makeDemoClient(name: string, avatar?: string): ClientFactory {
  return handlers => new DemoClient(handlers, name, avatar);
}
