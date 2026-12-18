// The phone, live, behind the same source interface as demo and backup (spec "PC behaviour").
// Commands go to the phone; the screen only changes when the phone sends a new snapshot.
import { parseLessonsCsv } from '../domain/csv.js';
import { normalizeEvents } from '../domain/events.js';
import { normalizeRates, ratesOf, payOf } from '../domain/rates.js';
import { backupFromPc, hasAthletes, isFresh, readBackup } from '../domain/backup.js';
import { partsReader, toParts } from '../link/pack.js';

const OLD_PHONE = 'Update Karvo on your phone to use several rates';

export function createLinkedSource(connection, store, { initial = null, full = null, timeoutMs = 15000, peerName = '' } = {}) {
  let snapshot = initial && normalizeRates(normalizeEvents(initial)), nextId = 1, oldPhone = false;
  const subs = new Set(), pending = new Map(), readPart = partsReader();
  // full: the phone's complete backup (races, athletes' notes, settings), kept with the copy; only the iPhone sends one.
  let takesFull = false, saving = Promise.resolve();
  const save = () => {
    const copy = snapshot;
    return saving = saving.then(async () => { try { const r = await store?.save(copy); src.storageError = false; return !!store && r !== false; } catch { src.storageError = true; return false; } });
  };
  const src = { status: 'linked', canEdit: true, peerName, storageError: false, get takesFull() { return takesFull; } };

  const failAll = () => { for (const [, p] of pending) p.reject(new Error('Phone disconnected')); pending.clear(); };
  connection.on('state', s => { if (s !== 'connected') failAll(); });
  connection.on('peer', p => { src.peerName = p.name; });
  connection.on('message', async msg => {
    if (msg.t === 'snapshot') {
      const { lessons, rateCents, seasonStartMonth, timeZoneId, events = [] } = msg; // a 3.1 phone sends no events
      // A phone from before 3.8 sends one rateCents and no rates: ratesOf makes it one default rate.
      oldPhone = !Array.isArray(msg.rates);
      // racers: only while Racers is on in the phone's Settings (read-only here); a phone without it sends none.
      snapshot = { lessons, rates: ratesOf(msg), rateCents, seasonStartMonth, timeZoneId, events, racers: msg.racers ?? null, syncedAt: new Date().toISOString() };
      takesFull = typeof msg.backup === 'boolean';
      if (!msg.backup) full = null;
      if (full) snapshot.full = full;
      subs.forEach(fn => fn(snapshot));
      await save();
    } else if (msg.t === 'backup') {
      try {
        const whole = await readPart(msg);
        if (!whole) return;
        full = readBackup(whole);
      } catch { return; } // a damaged one is never kept, and the phone isn't told it was
      snapshot = { ...snapshot, full };
      if (await save()) connection.send('backupStored').catch(() => {});
    } else if (msg.t === 'ack') {
      const p = pending.get(msg.id);
      if (!p) return; // late ack after a timeout or reconnect: already settled
      pending.delete(msg.id);
      msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error || 'The phone refused the change'));
    }
  });

  function command(op, args) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // The phone may still have applied it: say so, or a retry could add the lesson twice.
        if (pending.delete(id)) reject(new Error('No answer from the phone · check before trying again'));
      }, timeoutMs);
      pending.set(id, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
      connection.send('command', { id, op, args }).catch(() => {
        const p = pending.get(id);
        if (p) { pending.delete(id); p.reject(new Error('Phone disconnected')); }
      });
    });
  }

  return Object.assign(src, {
    subscribe(fn) { subs.add(fn); if (snapshot) fn(snapshot); return () => subs.delete(fn); },
    addLesson: lesson => command('addLesson', { lesson }),
    updateLesson: lesson => command('updateLesson', { lesson }),
    deleteLesson: id => command('deleteLesson', { id }),
    markPaid: (month, paidOn) => command('markPaid', { month, paidOn }),
    markUnpaid: month => command('markUnpaid', { month }),
    // A phone from before 3.8 has one rate: its amount can still be changed (setRate), nothing else.
    saveRate: rate => !oldPhone ? command('saveRate', { rate })
      : snapshot?.rates.length && rate.id === snapshot.rates[0].id || !snapshot?.rates.length ? command('setRate', { rateCents: rate.cents })
      : Promise.reject(new Error(OLD_PHONE)),
    setDefaultRate: id => oldPhone ? Promise.reject(new Error(OLD_PHONE)) : command('setDefaultRate', { id }),
    deleteRate: id => !oldPhone ? command('deleteRate', { id }) : command('setRate', { rateCents: null }),
    setSeasonStart: month => command('setSeasonStart', { month }),
    addEvent: event => command('addEvent', { event }),
    updateEvent: event => command('updateEvent', { event }),
    deleteEvent: id => command('deleteEvent', { id }),
    importCsv: async text => command('importLessons', { lessons: parseLessonsCsv(text, payOf(snapshot ?? {}).idOfTitle) }),
    // A piece of a racer video (link/videoStream.js): read-only, streamed, never saved on the PC.
    videoChunk: (id, offset, length) => command('videoChunk', { id, offset, length }),
    /** The PC's whole copy to an empty phone: complete for an iPhone, lessons and events for Android. */
    async restore(copy) {
      if (!takesFull) return this.restoreAll(copy.lessons, copy.events ?? []);
      for (const part of await toParts(backupFromPc(copy))) await command('restorePart', part);
    },
    restoreAll: (lessons, events = []) => command('restoreAll', { lessons, events: events.map(({ date, text }) => ({ date, text })) }),
  });
}

/** Whether the PC has something to give back to a phone with nothing on it. An Android phone takes lessons only. */
export const needsRestore = (phone, backup, takesFull = true) =>
  isFresh(phone) && !!(backup?.lessons?.length || (takesFull && hasAthletes(backup?.full?.data ?? backup)));

/**
 * The PC backup while linked. A phone that arrives with nothing must not wipe a backup that could restore it,
 * so empty snapshots are held back (save gives false) until the phone has had something (after that, an empty phone is a real deletion).
 * allowEmpty() is for an explicit "yes, drop the PC copy".
 */
export function guardedStore(inner, backup) {
  let allow = isFresh(backup) && !hasAthletes(backup?.full?.data);
  return {
    inner,
    allowEmpty() { allow = true; },
    save(snapshot) {
      if (!isFresh(snapshot)) allow = true;
      return allow ? inner.save(snapshot) : Promise.resolve(false);
    },
  };
}
