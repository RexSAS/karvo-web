import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBackup, readBackup, contents, addCopy, hasData } from '../domain/backup.js';
import { createLocalSource } from '../source/local.js';

const data = { lessons: [{ id: 4, date: '2026-12-01', student: 'Ann', durationMinutes: 90, notes: 'x', paidOn: '2026-12-31', rateId: 2 }],
  rates: [{ id: 2, title: 'Private', cents: 4500, color: 3, isDefault: true }], rateCents: 4500, seasonStartMonth: 11, events: [{ id: 1, date: '2026-12-02', text: 'Exam' }],
  racers: { on: true, squad: [{ id: 1, name: 'Sara', birthYear: 2011, notes: 'n', section: 'U14' }], disciplines: ['Slalom'],
    sessions: [{ id: 5, date: '2026-12-10', place: 'Bormio', discipline: 'Slalom', notes: 'ice', confirmed: true, present: [1] }],
    videos: [{ id: 9, racerId: 1, trainingId: 5, takenAt: 1797539430146, type: 'video/mp4' }],
    races: [{ id: 7, date: '2026-12-12', name: 'Cup', place: 'Pila', discipline: 'Slalom', circuit: 'GP', notes: '', pdf: true,
      results: [{ category: 'U14', position: 1, bib: 3, name: 'SARA', year: 2011, club: 'SC', time: '45.91', points: 100, status: 0, note: '' }] }] } };
const meta = { lang: 'it', look: 'night', quickPicks: [60, 90], badgeMark: '2026:2', lastPcSyncAt: 'x', newsClosed: ['a'] };
const file = (change = () => {}) => { const b = JSON.parse(JSON.stringify(makeBackup(data, meta))); change(b); return JSON.stringify(b); };
const reason = input => { try { readBackup(input); } catch (e) { return e.reason; } };

test('a backup file brings everything back, with the settings worth keeping', () => {
  const b = readBackup(file());
  assert.deepEqual(b.data, data);
  assert.deepEqual(b.settings, { lang: 'it', look: 'night', quickPicks: [60, 90], badgeMark: '2026:2' });
  assert.deepEqual(contents(b), { lessons: 1, events: 1, athletes: 1, sessions: 1, races: 1 });
});

test('a wrong file is refused whole, with the reason', () => {
  assert.equal(reason('date,student,duration_minutes'), 'csv');
  for (const x of ['', '{', '[]', 'null', '{"karvo":"x"}']) assert.equal(reason(x), 'damaged', x);
  assert.equal(reason(file(b => { b.format = 2; })), 'newer');
  for (const f of [b => { delete b.data; }, b => { b.data.lessons[0].date = '2026-13-01'; }, b => { b.data.lessons[0].durationMinutes = -5; }, b => { b.data.lessons = 'x'; },
    b => { b.data.racers.squad[0].id = '1" onclick="x'; }, b => { b.data.racers.sessions[0].present = ['<b>']; }]) assert.equal(reason(file(f)), 'damaged', f);
  assert.equal(readBackup(file(b => { b.data.racers.races[0].results[0].year = '<img>'; })).data.racers.races[0].results[0].year, null);
});

test('the last 2 copies: one a day, before imports and restores, never empty, never twice the same', () => {
  const one = n => ({ ...data, rateCents: n }), d = (day, h = 9) => new Date(2026, 11, day, h);
  let c = addCopy(null, { lessons: [] }, {}, 'day', d(1));
  assert.deepEqual(c.list, []);
  c = addCopy(c, one(1), {}, 'day', d(2)); c = addCopy(c, one(2), {}, 'day', d(2, 10));
  assert.deepEqual(c.list.map(x => x.backup.data.rateCents), [1]); // once a day
  c = addCopy(c, one(1), {}, 'import', d(2, 11));
  assert.equal(c.list.length, 1); // the same data
  c = addCopy(c, one(3), {}, 'import', d(2, 12)); c = addCopy(c, one(4), {}, 'day', d(3));
  assert.deepEqual(c.list.map(x => [x.reason, x.backup.data.rateCents]), [['day', 4], ['import', 3]]);
  assert.ok(hasData(data) && !hasData(null));
});

test('the iPhone keeps what was saved before the day’s first change; no room for a copy never stops a change', async () => {
  const keys = { phone: { ...data, changedAt: '2026-12-01T00:00:00Z' } };
  const store = { loadKey: async k => structuredClone(keys[k] ?? null), saveKey: async (k, v) => { if (k === 'copies' && store.full) throw new Error('quota'); keys[k] = structuredClone(v); }, removeKey: async k => { delete keys[k]; } };
  const src = await createLocalSource(store);
  assert.equal(src.changedAt, '2026-12-01T00:00:00Z');
  await src.deleteLesson(4);
  const [copy] = await src.copies();
  assert.equal(copy.backup.data.lessons.length, 1);
  assert.equal(keys.phone.lessons.length, 0);
  assert.ok(src.changedAt > '2026-12-01');
  store.full = true;
  assert.equal(await src.keepCopy('restore'), false);
  await src.addLesson({ ...data.lessons[0] });
  assert.equal(keys.phone.lessons.length, 1);
});
