// The online backup's client (spec 2026-12-18, server: relay/src/index.js). A random data key encrypts the copies; a "slot"
// on the server holds that key and the backup's id, locked with a secret from the passkey or from the spare code.
import { aesKey, b64url, fromB64url, hkdf, open, randomBytes, seal } from './crypto.js';
import { pack, unpack } from './pack.js';
import { readBackup } from '../domain/backup.js';

const COPY = 3, SLOT = 4; // what a sealed piece is, next to the link's own directions 1 and 2
const info = s => `karvo-backup v1 ${s}`;

/** reason: 'offline' | 'gone' (no such backup) | 'moved' (another phone saves now) | 'busy' | 'big' | 'server' | 'unreadable' */
export class OnlineError extends Error { constructor(reason) { super(reason); this.reason = reason; } }
const REASON = { 404: 'gone', 409: 'moved', 413: 'big', 429: 'busy' };

async function call(url, options = {}) {
  let r;
  try { r = await fetch(url, { ...options, signal: AbortSignal.timeout?.(30000) }); } catch { throw new OnlineError('offline'); }
  if (!r.ok) throw new OnlineError(REASON[r.status] ?? 'server');
  return r;
}

/** { id, key, phone }: the backup's id, its data key, and this phone's own id. Stays on the phone. */
export const newRecord = () => ({ id: b64url(randomBytes(16)), key: b64url(randomBytes(32)), phone: b64url(randomBytes(16)) });

export function onlineBackup({ id, key, phone }, base) {
  const salt = fromB64url(id), secret = fromB64url(key), url = `${base}/backup/${id}`;
  const keys = Promise.all([hkdf(secret, salt, info('copies')).then(aesKey), hkdf(secret, salt, info('token')).then(b64url)]);
  const ask = async (path, options = {}) => call(url + path, { ...options, headers: { Authorization: `Bearer ${(await keys)[1]}` } });
  return {
    async save(backup, day, create = false) {
      const body = await seal((await keys)[0], salt, COPY, await pack(backup));
      await ask(`?phone=${phone}&day=${day}${create ? '&create=1' : ''}`, { method: 'PUT', body });
    },
    /** Newest first: 'latest' and, if there is one, 'previous'. */
    async copies() { return (await (await ask('')).json()).copies.map(c => c.which); },
    async load(which) {
      const bytes = new Uint8Array(await (await ask(`/copy/${which}`)).arrayBuffer());
      let backup;
      try { backup = await unpack(await open((await keys)[0], salt, COPY, bytes)); } catch { throw new OnlineError('unreadable'); }
      return readBackup(backup);
    },
    claim: () => ask(`/phone?phone=${phone}`, { method: 'POST' }),
    /** kind: 'passkey' or 'code'; [way] = { address, secret }, both bytes. */
    async addWay(kind, way) {
      const plain = new Uint8Array(48); plain.set(salt); plain.set(secret, 16);
      const body = await seal(await slotKey(way), way.address, SLOT, plain);
      await ask(`/slot/${kind}/${b64url(way.address)}`, { method: 'PUT', body });
    },
    remove: () => ask('', { method: 'DELETE' }),
  };
}

const slotKey = async ({ address, secret }) => aesKey(await hkdf(secret, address, info('slot')));

/** The way in → { id, key, phone } for this phone. */
export async function openWay(way, base) {
  const bytes = new Uint8Array(await (await call(`${base}/backup-slot/${b64url(way.address)}`)).arrayBuffer());
  let plain;
  try { plain = await open(await slotKey(way), way.address, SLOT, bytes); } catch { throw new OnlineError('unreadable'); }
  return { ...newRecord(), id: b64url(plain.slice(0, 16)), key: b64url(plain.slice(16)) };
}

// The spare code: 100 random bits as 5 groups of 4, without I, L, O and U (Crockford base32).
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => Array.from(randomBytes(20), b => ABC[b & 31]).join('').match(/.{4}/g).join('-');

/** The way in a typed code gives, or null when it can't be one. */
export async function codeWay(text) {
  const code = text.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (code.length !== 20 || [...code].some(c => !ABC.includes(c))) return null;
  const raw = new TextEncoder().encode(code), salt = new TextEncoder().encode('karvo spare code');
  return { address: (await hkdf(raw, salt, info('code address'))).slice(0, 16), secret: await hkdf(raw, salt, info('code secret')) };
}
