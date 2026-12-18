import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPhoneLink } from '../link/phoneSide.js';
import { createLinkedSource, guardedStore, needsRestore } from '../source/linked.js';
import { createSource, emptySnapshot } from '../source/core.js';
import { toParts, partsReader, PART } from '../link/pack.js';
import { backupFromPc } from '../domain/backup.js';

const lesson = { id: 1, date: '2026-12-01', student: 'Ann', durationMinutes: 60, notes: null, paidOn: null, rateId: null };
const racers = { on: true, squad: [{ id: 1, name: 'Sara', birthYear: 2011, notes: 'left knee', section: '' }], disciplines: ['Slalom'], sessions: [], videos: [],
  races: [{ id: 7, date: '2026-12-12', name: 'Cup', place: '', discipline: 'Slalom', circuit: '', notes: '', pdf: false, results: [] }] };
const until = async fn => { for (let i = 0; i < 300 && !fn(); i++) await wait(10); };
const wait = ms => new Promise(r => setTimeout(r, ms));

/** The two ends of a link, joined without a relay; JSON as on the wire. */
function wire() {
  const end = () => { const h = { state: [], message: [], peer: [] }; return { h, state: 'offline', on(ev, fn) { h[ev].push(fn); }, async start() {}, async stop() {}, emit(ev, v) { if (ev === 'state') this.state = v; h[ev].forEach(fn => fn(v)); } }; };
  const pc = end(), phone = end();
  pc.send = async (t, f) => { setTimeout(() => phone.emit('message', JSON.parse(JSON.stringify({ t, ...f })))); };
  phone.send = async (t, f) => { setTimeout(() => pc.emit('message', JSON.parse(JSON.stringify({ t, ...f })))); };
  return { pc, phone, up() { pc.emit('state', 'connected'); phone.emit('state', 'connected'); } };
}
const memory = (saved = null) => ({ saved, async save(s) { this.saved = structuredClone(s); } });
const phoneWith = data => createSource({ status: 'phone', canEdit: true, initial: { ...emptySnapshot(), ...data }, store: { async save() {}, async remove() {} }, strict: true });
function link(phoneSource, store, backup, opts = {}) {
  const w = wire(), seen = { synced: 0 };
  const pc = createLinkedSource(w.pc, guardedStore(store, backup), { full: backup.full });
  createPhoneLink({ pairing: { roomId: 'r', secret: 's' }, source: phoneSource, text: k => k, connect: () => w.phone, backupDelay: 5, onPcSync: () => seen.synced++,
    restore: b => phoneSource.apply(s => ({ ...s, ...b.data })), ...opts });
  w.up();
  return { pc, seen };
}
const now = src => { let s; src.subscribe(x => { s = x; })(); return s; };

test('the PC keeps the iPhone’s complete backup, says so, and gives everything back to an empty one', async () => {
  const store = memory();
  const { seen } = link(phoneWith({ lessons: [lesson], racers }), store, emptySnapshot());
  await until(() => seen.synced);
  assert.equal(seen.synced, 1);
  assert.deepEqual(store.saved.full.data.racers, racers);

  const copy = store.saved, fresh = phoneWith({}), held = memory();
  const second = link(fresh, held, copy);
  await wait(40);
  assert.equal(held.saved, null); // the empty phone replaced nothing
  assert.equal(second.seen.synced, 0);
  assert.ok(needsRestore(now(second.pc), copy, second.pc.takesFull));
  await second.pc.restore(copy);
  assert.deepEqual(now(fresh).racers, racers);
  assert.deepEqual(now(fresh).lessons, [lesson]);
  await assert.rejects(second.pc.restore(copy), /phoneNotEmpty/);
});

test('a PC that can’t save doesn’t say it did; an Android phone still gets lessons and events only', async () => {
  const { seen } = link(phoneWith({ lessons: [lesson] }), { async save() { throw new Error('quota'); } }, emptySnapshot());
  await wait(40);
  assert.equal(seen.synced, 0);
  const w = wire(), sent = [], pc = createLinkedSource({ ...w.pc, send: async (t, f) => { sent.push(f); } }, null, { timeoutMs: 5 });
  w.pc.h.message.forEach(fn => fn({ t: 'snapshot', lessons: [], rates: [], rateCents: null, seasonStartMonth: 12 }));
  await pc.restore({ lessons: [lesson], events: [], full: { data: { racers } } }).catch(() => {});
  assert.deepEqual(sent.map(f => f.op), ['restoreAll']);
  assert.equal(needsRestore({ lessons: [] }, { lessons: [], racers }, false), false);
});

test('the PC’s own lessons win over the older complete backup', () => {
  const full = { createdAt: '2026-12-01T00:00:00Z', settings: { lang: 'it' }, data: { lessons: [lesson], racers } };
  const b = backupFromPc({ lessons: [lesson, { ...lesson, id: 2 }], rates: [], events: [], racers: null, full });
  assert.equal(b.data.lessons.length, 2);
  assert.equal(b.data.racers, racers);
  assert.deepEqual(b.settings, { lang: 'it' });
});

test('a big backup travels in parts; a missing part is refused', async () => {
  const big = { x: Array.from({ length: 60000 }, () => Math.random()) }, parts = await toParts(big);
  assert.ok(parts.length > 1 && parts.every(p => p.part.length <= PART));
  const read = partsReader();
  let out; for (const p of parts) out = await read(p);
  assert.deepEqual(out, big);
  await read(parts[0]);
  await assert.rejects(read({ ...parts[0], i: 2, n: 3 }));
});
