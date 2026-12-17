import { test } from 'node:test';
import assert from 'node:assert/strict';
import { held, disciplineCounts, racerCounts, averageAttendance, monthlyCounts, monthlyDisciplines } from '../domain/racers.js';

const S = (id, date, discipline, present, confirmed = true) => ({ id, date, place: '', discipline, confirmed, present });
const squad = [{ id: 1, name: 'bea' }, { id: 2, name: 'Al' }, { id: 3, name: 'Cy' }];
const racers = { squad, disciplines: [], sessions: [S(1, '2026-12-01', 'SL', [1, 2]), S(2, '2026-12-03', 'GS', [1]), S(3, '2026-12-02', 'SL', [2, 3]), S(4, '2026-12-20', 'SL', [], false)] };

test('sessions per month and discipline', () => {
  const m = monthlyDisciplines([S(5, '2027-01-05', 'GS', [1]), ...held(racers)]);
  assert.deepEqual([...m].map(([ym, per]) => [ym, Object.fromEntries(per)]), [['2027-01', { GS: 1 }], ['2026-12', { GS: 1, SL: 2 }]]);
});

test('held: confirmed only, newest first', () => {
  assert.deepEqual(held(racers).map(s => s.id), [2, 3, 1]);
});

test('disciplines most first; racers most first then by name, absent ones at 0', () => {
  const h = held(racers);
  assert.deepEqual(disciplineCounts(h), [['SL', 2], ['GS', 1]]);
  assert.deepEqual(racerCounts(squad, h).map(([r, n]) => [r.name, n]), [['Al', 2], ['bea', 2], ['Cy', 1]]);
});

test('average attendance', () => {
  assert.equal(averageAttendance(held(racers)), '1.7');
  assert.equal(averageAttendance([]), '');
});

test('monthly counts: each racer per month, oldest month first, with the sessions held', () => {
  const months = monthlyCounts([S(5, '2027-01-05', '', [1]), ...held(racers)]);
  assert.deepEqual(months.map(([ym, n, per]) => [ym, n, Object.fromEntries(per)]),
    [['2026-12', 3, { 1: 2, 2: 2, 3: 1 }], ['2027-01', 1, { 1: 1 }]]);
  // With the season's start month (November): every month from the first session to the season's end, the empty ones at 0.
  const all = monthlyCounts([S(5, '2027-01-05', '', [1]), S(6, '2027-03-02', '', [2]), ...held(racers)], 11);
  assert.deepEqual(all.map(([ym, n]) => [ym, n]).slice(0, 4), [['2026-12', 3], ['2027-01', 1], ['2027-02', 0], ['2027-03', 1]]);
  assert.equal(all.length, 11);
  assert.equal(all.at(-1)[0], '2027-10');
});
