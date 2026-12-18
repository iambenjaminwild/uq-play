/**
 * Host + player token signing — HMAC-SHA256 over WebCrypto.
 * The secret lives in the Wrangler secret HOST_TOKEN_SECRET, never in the repo.
 *
 * Host token:  uqh_<exp>.<nonce>.<sig>        over `host.<code>.<roomId>.<exp>.<nonce>`
 * Player token: uqp_<playerId>.<sig>          over `player.<code>.<roomId>.<playerId>`
 *
 * roomId is a per-registration nonce: a code that expires and is later
 * re-registered gets a new roomId, so old tokens die with the room
 * instance and can't be replayed against a recycled code.
 */

const enc = new TextEncoder();
const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let k = keyCache.get(secret);
  if (!k) {
    k = crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    keyCache.set(secret, k);
  }
  return k;
}

function b64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sign(secret: string, payload: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(payload));
  return b64url(sig).slice(0, 43); // full sha256 b64url, trimmed padding
}

/** Constant-ish compare (JS strings — best effort in a Worker). */
function eq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function nonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return b64url(bytes.buffer);
}

/* ---------- host tokens ---------- */

export async function signHostToken(secret: string, code: string, roomId: string, exp: number): Promise<string> {
  const n = nonce();
  const sig = await sign(secret, `host.${code}.${roomId}.${exp}.${n}`);
  return `uqh_${exp}.${n}.${sig}`;
}

export async function verifyHostToken(secret: string, code: string, roomId: string, token: string, now = Date.now()): Promise<boolean> {
  if (!secret || !token.startsWith('uqh_')) return false;
  const parts = token.slice(4).split('.');
  if (parts.length !== 3) return false;
  const [expS, n, sig] = parts;
  const exp = Number(expS);
  if (!exp || !n || !sig || Number.isNaN(exp)) return false;
  if (exp < now) return false;
  const expected = await sign(secret, `host.${code}.${roomId}.${exp}.${n}`);
  return eq(expected, sig);
}

/* ---------- player tokens ---------- */

export async function signPlayerToken(secret: string, code: string, roomId: string, playerId: string): Promise<string> {
  const sig = await sign(secret, `player.${code}.${roomId}.${playerId}`);
  return `uqp_${playerId}.${sig}`;
}

export async function verifyPlayerToken(secret: string, code: string, roomId: string, playerId: string, token: string): Promise<boolean> {
  if (!secret || !token.startsWith('uqp_')) return false;
  const parts = token.slice(4).split('.');
  if (parts.length !== 2) return false;
  const [pid, sig] = parts;
  if (pid !== playerId || !sig) return false;
  const expected = await sign(secret, `player.${code}.${roomId}.${playerId}`);
  return eq(expected, sig);
}
