import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, createPhoneLink, Refused } from '../link/phoneSide.js';
import { createSource, emptySnapshot } from '../source/core.js';

const text = k => k;
const anna = { id: 1, date: '2026-01-05', durationMinutes: 60, student: 'Anna', notes: null, paidOn: null };
const data = (lessons = [anna]) => ({ ...emptySnapshot(), lessons, rates: [{ id: 1, title: 'Standard', cents: 3000, color: 0, isDefault: true }], rateCents: 3000, timeZoneId: 'Europe/Rome' });
const lesson = (o = {}) => ({ id: 0, date: '2026-01-06', durationMinutes: 90, student: 'Bo', notes: null, paidOn: null, ...o });
const refused = (d, op, args) => { try { applyCommand(d, op, args, text); } catch (e) { assert.ok(e instanceof Refused); return e.message; } assert.fail('not refused'); };

test('add, update, delete', () => {
  let d = applyCommand(data(), 'addLesson', { lesson: lesson() }, text).data;
  const bo = d.lessons.find(l => l.student === 'Bo');
  assert.equal(bo.id, 2);
  d = applyCommand(d, 'updateLesson', { lesson: { ...bo, durationMinutes: 120 } }, text).data;
  assert.equal(d.lessons.find(l => l.id === 2).durationMinutes, 120);
  d = applyCommand(d, 'deleteLesson', { id: 2 }, text).data;
  assert.equal(d.lessons.length, 1);
});

test('invalid lessons are refused with the Android messages in Android order', () => {
  assert.equal(refused(data(), 'addLesson', { lesson: lesson({ durationMinutes: 0, student: ' ' }) }), 'DurationZero · StudentBlank');
  assert.equal(refused(data(), 'addLesson', { lesson: lesson({ durationMinutes: 1441 }) }), 'DurationTooLong');
  assert.equal(refused(data(), 'addLesson', { lesson: lesson({ durationMinutes: 5.5 }) }), 'invalidData');
  assert.equal(refused(data(), 'addLesson', { lesson: lesson({ date: '2026-13-01' }) }), 'invalidData');
  assert.equal(refused(data(), 'addLesson', {}), 'invalidData');
});

test('missing lessons, months, rate, season start', () => {
  assert.equal(refused(data(), 'updateLesson', { lesson: lesson({ id: 99 }) }), 'lessonGone');
  assert.equal(refused(data(), 'deleteLesson', { id: 99 }), 'lessonGone');
  let d = applyCommand(data(), 'markPaid', { month: '2026-01', paidOn: '2026-02-01' }, text).data;
  assert.equal(d.lessons[0].paidOn, '2026-02-01');
  d = applyCommand(d, 'markUnpaid', { month: '2026-01' }, text).data;
  assert.equal(d.lessons[0].paidOn, null);
  assert.equal(applyCommand(d, 'setRate', { rateCents: null }, text).data.rateCents, null);
  assert.equal(refused(d, 'setRate', { rateCents: 0 }), 'invalidRate');
  assert.equal(applyCommand(d, 'setSeasonStart', { month: 12 }, text).data.seasonStartMonth, 12);
  assert.equal(refused(d, 'setSeasonStart', { month: 13 }), 'invalidMonth');
  assert.equal(refused(d, 'format', {}), 'unknownCommand');
});

test('rates: add, edit, make default, delete; an update without rateId keeps the lesson\'s rate', () => {
  let d = applyCommand(data(), 'saveRate', { rate: { title: ' Private ', cents: 4500, color: 7 } }, text).data;
  assert.deepEqual(d.rates.map(r => [r.id, r.title, r.isDefault]), [[1, 'Standard', true], [2, 'Private', false]]);
  assert.equal(refused(d, 'saveRate', { rate: { title: 'X', cents: 0, color: 1 } }), 'invalidRate');
  assert.equal(refused(d, 'saveRate', { rate: { title: ' ', cents: 100, color: 1 } }), 'invalidData');
  d = applyCommand(d, 'updateLesson', { lesson: { ...anna, rateId: 2 } }, text).data;
  const { rateId, ...old } = anna; // a PC from before rates
  d = applyCommand(d, 'updateLesson', { lesson: { ...old, durationMinutes: 30 } }, text).data;
  assert.equal(d.lessons[0].rateId, 2);
  assert.equal(refused(d, 'deleteRate', { id: 1 }), 'invalidData'); // the default, not the last
  d = applyCommand(d, 'setDefaultRate', { id: 2 }, text).data;
  d = applyCommand(d, 'deleteRate', { id: 1 }, text).data;
  assert.deepEqual(d.rates.map(r => r.id), [2]);
  assert.equal(d.rateCents, 4500);
});

test('import counts duplicates like Android, restore only into an empty phone', () => {
  const args = { lessons: [lesson({ date: '2026-01-05', durationMinutes: 60, student: ' anna' }), lesson()] };
  const r1 = applyCommand(data(), 'importLessons', args, text);
  assert.deepEqual(r1.result, { added: 1, skipped: 1 });
  assert.deepEqual(applyCommand(r1.data, 'importLessons', args, text).result, { added: 0, skipped: 2 });
  assert.equal(refused(data(), 'restoreAll', { lessons: [lesson()] }), 'phoneNotEmpty');
  assert.equal(applyCommand(data([]), 'restoreAll', { lessons: [lesson()] }, text).data.lessons.length, 1);
});

function fakeConnection() {
  const h = { state: [], message: [], peer: [] }, sent = [];
  return { sent, state: 'offline', started: 0, stopped: 0,
    on(ev, fn) { h[ev].push(fn); return () => {}; },
    async start() { this.started++; }, async stop() { this.stopped++; },
    async send(t, f) { if (this.state !== 'connected') throw new Error('Phone disconnected'); sent.push({ t, ...f }); },
    emit(ev, v) { if (ev === 'state') this.state = v; h[ev].forEach(fn => fn(v)); } };
}
const tick = () => new Promise(r => setTimeout(r, 5));
const fakeStore = (fail = false) => ({ async load() { return null; }, async save() { if (fail) throw new Error('quota'); }, async remove() {} });

test('a command whose save fails is refused and changes nothing', async () => {
  const source = createSource({ status: 'phone', canEdit: true, initial: data(), store: fakeStore(true), strict: true });
  const c = fakeConnection();
  createPhoneLink({ pairing: { roomId: 'r', secret: 's', pcName: 'PC' }, source, text, connect: () => c });
  c.emit('state', 'connected'); c.emit('peer', { name: 'PC' }); await tick();
  c.emit('message', { t: 'command', id: 1, op: 'addLesson', args: { lesson: lesson() } }); await tick();
  const ack = c.sent.find(m => m.t === 'ack');
  assert.equal(ack.ok, false);
  let now; source.subscribe(s => { now = s; })();
  assert.equal(now.lessons.length, 1);
});

test('commands apply in order, acks in order, and every linked PC gets the snapshot', async () => {
  const source = createSource({ status: 'phone', canEdit: true, initial: data(), store: fakeStore(), strict: true });
  const a = fakeConnection(), b = fakeConnection();
  let syncs = 0;
  createPhoneLink({ pairing: { roomId: 'a', secret: 's', pcName: 'A' }, source, text, connect: () => a, onPcSync: () => syncs++ });
  createPhoneLink({ pairing: { roomId: 'b', secret: 's', pcName: 'B' }, source, text, connect: () => b });
  for (const c of [a, b]) { c.emit('state', 'connected'); c.emit('peer', { name: 'X' }); }
  await tick();
  assert.equal(syncs, 0); // connected is not yet a copy
  a.emit('message', { t: 'backupStored' });
  assert.equal(syncs, 1);
  a.emit('message', { t: 'command', id: 1, op: 'addLesson', args: { lesson: lesson() } });
  a.emit('message', { t: 'command', id: 2, op: 'markPaid', args: { month: '2026-01', paidOn: '2026-02-01' } });
  await tick(); await tick();
  assert.deepEqual(a.sent.filter(m => m.t === 'ack').map(m => [m.id, m.ok]), [[1, true], [2, true]]);
  const last = b.sent.filter(m => m.t === 'snapshot').at(-1);
  assert.equal(last.lessons.length, 2);
  assert.ok(last.lessons.every(l => l.paidOn === '2026-02-01'));
  assert.equal(last.timeZoneId, 'Europe/Rome');
});

test('unpaired from the PC reports the pairing gone', async () => {
  const source = createSource({ status: 'phone', canEdit: true, initial: data(), store: fakeStore(), strict: true });
  const c = fakeConnection(); let gone = 0;
  const link = createPhoneLink({ pairing: { roomId: 'r', secret: 's', pcName: 'PC' }, source, text, connect: () => c });
  link.on('gone', () => gone++);
  c.emit('state', 'connected'); c.emit('message', { t: 'unpaired' }); c.emit('state', 'unlinked'); await tick();
  assert.equal(gone, 1);
});

test('the first snapshot goes out even though the connection announces the PC before it reports connected', async () => {
  const source = createSource({ status: 'phone', canEdit: true, initial: data(), store: fakeStore(), strict: true });
  const c = fakeConnection(); let syncs = 0;
  createPhoneLink({ pairing: { roomId: 'r', secret: 's', pcName: 'PC' }, source, text, connect: () => c, onPcSync: () => syncs++ });
  c.emit('peer', { name: 'PC' });       // link/connection.js emits 'peer' first…
  c.emit('state', 'connected'); await tick(); // …then 'connected'
  assert.equal(c.sent.filter(m => m.t === 'snapshot').length, 1);
  assert.equal(syncs, 0);
});

const slowStore = () => ({ async load() { return null; }, async save() { await new Promise(r => setTimeout(r, 20)); }, async remove() {} });

test('two PCs and the iPhone changing data at the same moment lose nothing', async () => {
  const source = createSource({ status: 'phone', canEdit: true, initial: data(), store: slowStore(), strict: true });
  const a = fakeConnection(), b = fakeConnection();
  createPhoneLink({ pairing: { roomId: 'a', secret: 's', pcName: 'A' }, source, text, connect: () => a });
  createPhoneLink({ pairing: { roomId: 'b', secret: 's', pcName: 'B' }, source, text, connect: () => b });
  for (const c of [a, b]) c.emit('state', 'connected');
  a.emit('message', { t: 'command', id: 1, op: 'addLesson', args: { lesson: lesson({ student: 'FromA' }) } });
  b.emit('message', { t: 'command', id: 1, op: 'addLesson', args: { lesson: lesson({ student: 'FromB' }) } });
  const ui = source.addLesson(lesson({ student: 'OnPhone' }));
  await ui; await new Promise(r => setTimeout(r, 150));
  let now; source.subscribe(s => { now = s; })();
  assert.deepEqual(now.lessons.map(l => l.student).sort(), ['Anna', 'FromA', 'FromB', 'OnPhone']);
  assert.equal(new Set(now.lessons.map(l => l.id)).size, 4);
});

test('restore checks the latest data, not a stale copy', async () => {
  const source = createSource({ status: 'phone', canEdit: true, initial: data([]), store: slowStore(), strict: true });
  const a = fakeConnection();
  createPhoneLink({ pairing: { roomId: 'a', secret: 's', pcName: 'A' }, source, text, connect: () => a });
  a.emit('state', 'connected');
  const ui = source.addLesson(lesson({ student: 'Typed now' }));
  a.emit('message', { t: 'command', id: 9, op: 'restoreAll', args: { lessons: [lesson()] } });
  await ui; await new Promise(r => setTimeout(r, 120));
  assert.equal(a.sent.find(m => m.t === 'ack' && m.id === 9).ok, false);
  let now; source.subscribe(s => { now = s; })();
  assert.deepEqual(now.lessons.map(l => l.student), ['Typed now']);
});

test('the PC gets the Athletes while they are on, and the videos streamed by piece', async () => {
  const racers = { on: true, squad: [{ id: 1, name: 'Sara', birthYear: 2011, notes: '', section: '' }], disciplines: [], videos: [{ id: 3, racerId: 1, trainingId: 1, takenAt: 5, type: 'video/mp4' }],
    sessions: [{ id: 1, date: '2026-12-10', place: 'X', discipline: '', notes: 'private', confirmed: true, present: [1] }] };
  const source = createSource({ status: 'phone', canEdit: true, initial: { ...data(), racers }, store: fakeStore(), strict: true });
  const c = fakeConnection();
  createPhoneLink({ pairing: { roomId: 'r', secret: 's', pcName: 'PC' }, source, text, connect: () => c,
    videoChunk: async (id, offset, length) => id === 3 ? { size: 10, data: btoa('x'.repeat(Math.min(length, 10 - offset))) } : null });
  c.emit('state', 'connected'); await tick();
  const snap = c.sent.findLast(m => m.t === 'snapshot');
  assert.deepEqual(snap.racers.videos, [{ id: 3, racerId: 1, trainingId: 1, takenAt: 5 }]);
  assert.equal(snap.racers.sessions[0].notes, undefined);
  c.emit('message', { t: 'command', id: 7, op: 'videoChunk', args: { id: 3, offset: 0, length: 4 } });
  c.emit('message', { t: 'command', id: 8, op: 'videoChunk', args: { id: 9, offset: 0, length: 4 } });
  c.emit('message', { t: 'command', id: 9, op: 'videoChunk', args: { id: 3, offset: 0, length: 1 << 30 } });
  await tick();
  const acks = Object.fromEntries(c.sent.filter(m => m.t === 'ack').map(a => [a.id, a]));
  assert.deepEqual(acks[7].result, { size: 10, data: btoa('xxxx') });
  assert.equal(acks[8].error, 'athVideoGone');
  assert.equal(acks[9].error, 'invalidData');
  await source.apply(d => ({ ...d, racers: { ...d.racers, on: false } })); await tick();
  assert.equal(c.sent.findLast(m => m.t === 'snapshot').racers, undefined);
});

test('a day holds at most 24 hours', () => {
  const on = (o = {}) => ({ lesson: lesson({ date: '2026-01-05', ...o }) });
  assert.equal(refused(data(), 'addLesson', on({ durationMinutes: 1381 })), 'DayTooLong');
  const d = applyCommand(data(), 'addLesson', on({ durationMinutes: 1380 }), text).data;
  assert.equal(refused(d, 'updateLesson', on({ id: 1, durationMinutes: 61 })), 'DayTooLong');
  assert.equal(applyCommand(d, 'updateLesson', on({ id: 1, durationMinutes: 60, student: 'Anna B' }), text).data.lessons.length, 2);
});
