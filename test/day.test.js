import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripDays, lastWith, suggestNames, followDay, saveDay } from '../domain/day.js';
import { createLocalSource } from '../source/local.js';

const L = (id, student, date = '2026-12-20', more = {}) => ({ id, date, durationMinutes: 60, student, notes: null, paidOn: null, rateId: null, ...more });
const names = ls => [...ls].sort((a, b) => b.id - a.id).map(l => l.student);

test('the strip: the last seven days, or an older or later day in the middle', () => {
  assert.deepEqual([stripDays('2026-12-20', '2026-12-22')[0], stripDays('2026-12-20', '2026-12-22')[6]], ['2026-12-16', '2026-12-22']);
  assert.deepEqual([stripDays('2026-12-15', '2026-12-22')[3], stripDays('2026-12-24', '2026-12-22')[3]], ['2026-12-15', '2026-12-24']);
});
test('last lesson and suggestions, whatever the case', () => {
  const ls = [L(1, 'ROSSI ANNA', '2026-12-01'), L(2, 'Rossi Anna', '2026-12-10', { durationMinutes: 90 }), L(3, 'ROSSI MARIO', '2026-12-05'), L(4, 'Bianchi')];
  assert.equal(lastWith(ls, ' rossi anna ').id, 2);
  assert.equal(lastWith(ls, ' '), null);
  assert.deepEqual(suggestNames(ls, 'ros'), ['Rossi Anna', 'Rossi Mario']);
  assert.deepEqual(suggestNames(ls, 'Bianchi'), []);
});
test('saving a day keeps the order, changes nothing else, and leaves other days alone', () => {
  const paid = L(5, 'Paid', '2026-12-20', { paidOn: '2026-12-21', notes: 'n', rateId: 2 }), other = L(9, 'Other', '2026-12-01');
  const { lessons, ids } = saveDay([L(3, 'Old'), paid, other], [L(0, 'New1'), { id: 3 }, L(undefined, 'New2'), { id: 5 }, { id: 77 }]);
  const day = lessons.filter(l => l.date === '2026-12-20');
  assert.deepEqual(names(day), ['New1', 'Old', 'New2', 'Paid']);
  assert.deepEqual(ids.map(id => lessons.find(l => l.id === id).student), ['New1', 'New2']);
  assert.deepEqual({ ...day.find(l => l.student === 'Paid'), id: 5 }, paid);
  assert.deepEqual(lessons.find(l => l.id === 9), other);
  assert.equal(new Set(lessons.map(l => l.id)).size, 5);
});
test('several days saved at once: each lesson keeps its date and each day its order', () => {
  const { lessons, ids } = saveDay([L(1, 'Old'), L(2, 'Sat', '2026-12-19')], [L(0, 'New'), { id: 1 }, { id: 2 }, L(0, 'NewSat', '2026-12-19')]);
  const on = d => names(lessons.filter(l => l.date === d));
  assert.deepEqual([on('2026-12-20'), on('2026-12-19')], [['New', 'Old'], ['Sat', 'NewSat']]);
  assert.deepEqual(ids.map(id => lessons.find(l => l.id === id).student), ['New', 'NewSat']);
});
test('rows follow changes made elsewhere; unsaved ones stay', () => {
  const items = [{ key: 1, saved: L(5, 'A') }, { key: 2, draft: {} }, { key: 3, saved: L(3, 'B') }];
  const now = followDay(items, [L(4, 'C'), L(3, 'B2')], saved => ({ key: 9, saved }));
  assert.deepEqual(now.map(it => it.saved?.student ?? '+'), ['+', 'C', 'B2']);
  assert.deepEqual(followDay([], [L(1, 'A'), L(2, 'B')], saved => ({ saved })).map(it => it.saved.student), ['B', 'A']);
});
test('the iPhone source saves a day in one go and returns the new ids', async () => {
  const keys = {}, store = { async loadKey(k) { return keys[k] ?? null; }, async saveKey(k, v) { keys[k] = v; }, async removeKey(k) { delete keys[k]; } };
  const src = await createLocalSource(store);
  const ids = await src.saveDay([L(0, 'A'), L(0, 'B')]);
  assert.equal(ids.length, 2);
  assert.deepEqual(names(keys.phone.lessons), ['A', 'B']);
});
