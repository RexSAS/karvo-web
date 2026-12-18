// The iPhone's own lessons (the master copy), editable, saved under the 'phone' key. A failed save is an error, not a
// silent in-memory change: on the iPhone there is no other copy. Earlier states are kept under 'copies' (domain/backup.js).
import { createSource, emptySnapshot } from './core.js';
import { addCopy } from '../domain/backup.js';

export async function createLocalSource(store) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { changedAt = null, ...saved } = (await store.loadKey('phone')) ?? {};
  // What's saved now becomes a copy. Without room for it the change itself still goes through.
  const keepCopy = async reason => {
    try {
      const copies = await store.loadKey('copies');
      const { changedAt: _, ...now } = (await store.loadKey('phone')) ?? {};
      const next = addCopy(copies, now, await store.loadKey('meta'), reason);
      if (next !== copies) await store.saveKey('copies', next);
      return true;
    } catch { return false; }
  };
  const src = createSource({ status: 'phone', canEdit: true, initial: { ...emptySnapshot(), ...saved, timeZoneId: zone }, strict: true,
    store: { save: async s => {
      await keepCopy('day');
      const at = new Date().toISOString();
      await store.saveKey('phone', { ...s, timeZoneId: zone, changedAt: at });
      src.changedAt = at;
    }, remove: () => store.removeKey('phone') } });
  return Object.assign(src, { changedAt, keepCopy, copies: async () => (await store.loadKey('copies'))?.list ?? [] });
}
