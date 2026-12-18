import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonsToCsv, parseLessonsCsv } from '../domain/csv.js';
import { racersToCsv, parseRacersCsv, mergeRacers } from '../domain/racersCsv.js';
import { emptyRacers } from '../domain/racers.js';

const racers = { ...emptyRacers('en'), disciplines: ['Slalom', 'Giant slalom'],
  squad: [{ id: 1, name: 'Sara', birthYear: 2011, notes: 'Club, "A"', section: 'U14' }, { id: 2, name: 'al', birthYear: null, notes: '', section: '' }],
  sessions: [{ id: 5, date: '2026-12-10', place: 'Bormio', discipline: 'Slalom', notes: '', confirmed: true, present: [1, 2] },
    { id: 6, date: '2026-12-20', place: '', discipline: '', notes: 'later', confirmed: false, present: [] }],
  races: [{ id: 1, date: '2026-12-12', name: 'Trofeo', place: 'Pampeago', discipline: 'GS', circuit: 'Pinocchio', notes: '',
    results: [{ category: 'U14 F', position: 3, bib: 12, name: 'Sara', year: 2011, club: 'SC', time: '1:02.34', points: 60, status: 0, note: '' }] }] };

test('Athletes tables: written after the lessons as Android does, read back, lessons still import', () => {
  const csv = lessonsToCsv([{ id: 1, date: '2026-12-01', student: 'Ann', durationMinutes: 60, notes: null, paidOn: null }]) + racersToCsv(racers);
  assert.match(csv, /\r\n\r\nracer,birth_year,notes,section\r\nal,,,\r\nSara,2011,"Club, ""A""",U14\r\n/);
  assert.match(csv, /2026-12-10,Bormio,Slalom,,yes,al; Sara\r\n/);
  assert.equal(parseLessonsCsv(csv).length, 1);
  const back = parseRacersCsv(csv);
  assert.deepEqual(back.squad.map(x => x.name), ['al', 'Sara']);
  assert.deepEqual(back.sessions[0].present, ['al', 'Sara']);
  assert.equal(back.races[0].results[0].points, 60);
  assert.equal(parseRacersCsv(lessonsToCsv([])), null);
  assert.throws(() => parseRacersCsv(lessonsToCsv([]) + '\r\nwhat\r\nx\r\n'), /Unknown table/);
});

test('Athletes import adds only what is missing; unknown names in attendance join the squad', () => {
  const incoming = parseRacersCsv(lessonsToCsv([]) + racersToCsv({ ...racers, sessions: [...racers.sessions, { id: 7, date: '2026-12-11', place: 'X', discipline: '', notes: '', confirmed: true, present: [] }] })
    .replace('2026-12-11,X,,,yes,', '2026-12-11,X,,,yes,Newbie'));
  const { racers: merged, added } = mergeRacers(racers, incoming);
  assert.deepEqual(merged.squad.map(x => x.name), ['Sara', 'al', 'Newbie']);
  assert.equal(merged.sessions.length, 3);
  assert.deepEqual(merged.sessions.at(-1).present, [3]);
  assert.equal(merged.races.length, 1);
  assert.equal(added, 2);
});
