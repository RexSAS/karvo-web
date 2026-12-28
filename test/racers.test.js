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

test('iPhone Athletes: status, saving, attendance, sections, defaults, PC copy', async () => {
  const { sessionStatus, savedSession, racerAttendance, bySection, disciplineLabel, emptyRacers, racersForPc, nextId } = await import('../domain/racers.js');
  assert.equal(sessionStatus({ date: '2026-12-18', confirmed: false }, '2026-12-17'), 'planned');
  assert.equal(sessionStatus({ date: '2026-12-17', confirmed: false }, '2026-12-17'), 'confirm');
  assert.equal(sessionStatus({ date: '2026-12-10', confirmed: true }, '2026-12-17'), 'held');
  assert.deepEqual(savedSession({ date: '2026-12-20', present: [1] }, '2026-12-17', [1]).present, []);
  const s = savedSession({ date: '2026-12-17', place: ' Bormio ', present: [1, 1, 9] }, '2026-12-17', [1, 2]);
  assert.deepEqual([s.confirmed, s.place, s.present], [true, 'Bormio', [1]]);
  const a = racerAttendance(1, held(racers));
  assert.deepEqual([a.attended, a.missed, a.pct], [2, 1, 67]);
  assert.deepEqual(bySection([{ name: 'b', section: 'U14' }, { name: 'a' }, { name: 'c', section: 'Masters' }]).map(([k, rs]) => [k, rs.map(r => r.name)]),
    [['', ['a']], ['Masters', ['c']], ['U14', ['b']]]);
  assert.equal(disciplineLabel('Gigante', 'en'), 'Giant slalom');
  assert.equal(disciplineLabel('My drill', 'it'), 'My drill');
  assert.equal(emptyRacers('it').disciplines[3], 'Gigante');
  assert.equal(racersForPc({ ...emptyRacers('en'), on: false }), undefined);
  assert.deepEqual(Object.keys(racersForPc(emptyRacers('en'))), ['squad', 'disciplines', 'sessions', 'videos']);
  assert.equal(nextId([{ id: 3 }, { id: 7 }]), 8);
});

test('sections: a typed name keeps the spelling in use; renaming moves everyone, onto another section joins them', async () => {
  const { sectionNamed, renameSection } = await import('../domain/racers.js');
  const squad = [{ id: 1, section: 'U14' }, { id: 2, section: ' U14 ' }, { id: 3, section: 'Masters' }, { id: 4 }];
  const after = to => renameSection(squad, 'U14', to).map(r => r.section);
  assert.equal(sectionNamed(squad, ' masters '), 'Masters');
  assert.equal(sectionNamed(squad, 'Under 16 '), 'Under 16');
  assert.deepEqual(after('Under 14'), ['Under 14', 'Under 14', 'Masters', undefined]);
  assert.deepEqual(after('u14'), ['u14', 'u14', 'Masters', undefined]);
  assert.deepEqual(after('masters'), ['Masters', 'Masters', 'Masters', undefined]);
});

test('no NUL in the iPhone pages: HTML turns it into another character, so an option with one is never recognised (#18)', async () => {
  const { readFileSync } = await import('node:fs');
  assert.doesNotMatch(readFileSync(new URL('../ui/m/athletes.js', import.meta.url), 'utf8'), /\\u0000|\0/);
});
