import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRaceResults, nameKey, squadKeys, racerKey, timeAndPoints, circuitStandings, yearStandings, yearRanks, racerRaces, circuitPlaces, allResults, sentenceCase } from '../domain/races.js';

// The same cases as Android RaceResultsPdfTest and RacerProfileTest (made-up names).
/** Glyphs of one line: columns 20pt apart, words a space apart, letters 0.5–1.2pt apart (as these PDFs draw them). */
function line(y, ...columns) {
  const out = []; let x = 20;
  columns.forEach(col => {
    [...col].forEach((c, i) => { if (c === ' ') { x += 4; return; } out.push({ page: 1, x, y, width: 4, text: c }); x += 4 + (i % 2 ? 1.2 : .5); });
    out.push({ page: 1, x: x + 1, y, width: 2.7, text: '\uFFFD' }); // the separator glyph some PDFs draw between columns
    x += 20;
  });
  return out;
}
const pdf = [line(60, 'GRAND PRIX TEST'), line(75, 'SLALOM SPECIALE'), line(90, 'Codex:', 'X'), line(100, "LOCALITA'", 'Pila', 'AOSTA'), line(120, 'POS', 'NUM', 'CONCORRENTE'),
  line(140, 'BABY - FEMMINILE'),
  line(150, '1', '3', '752000', 'ROSSI Anna', '2016', 'VE', '00283', 'SC PILA', '45.91', '100'),
  line(160, '2', '5', '752001', 'VERDI Bea', '2016', 'VE', '00283', 'SC PILA', '48.02', '80'),
  line(170, '6', '752002', 'NERI Cleo', '2017', 'VE', '00101', 'SC AOSTA', '48.02', '80'),
  line(180, 'NON ARRIVATI...', '1'), line(190, '7', '752003', 'BIANCHI Dora', '2016', 'VE', '00101', 'SC AOSTA'),
  line(200, 'SQUALIFICATI...', '1'), line(210, '8', '752004', 'GIALLI Eva', '2017', 'VE', '00101', 'SC AOSTA', 'PORTA N.22'),
  line(230, '01-02-2026', '/', 'Aosta')].flat();

test('a results PDF: the header and every racer, with ties and non-finishers', () => {
  const race = parseRaceResults(pdf), r = race.results;
  assert.deepEqual([race.title, race.discipline, race.place, race.date], ['GRAND PRIX TEST', 'SLALOM SPECIALE', 'Pila', '2026-02-01']);
  assert.deepEqual(r.map(x => x.name), ['ROSSI Anna', 'VERDI Bea', 'NERI Cleo', 'BIANCHI Dora', 'GIALLI Eva']);
  assert.deepEqual(r.map(x => x.position), [1, 2, 2, null, null]); // NERI ties VERDI: no placing printed
  assert.deepEqual(r.map(x => x.bib), [3, 5, 6, 7, 8]);
  assert.deepEqual(r.map(x => x.status), [0, 0, 0, 2, 3]);
  assert.deepEqual([r[0].time, r[0].points, r[0].club, r[0].year, r[0].category, r[4].note], ['45.91', 100, 'SC PILA', 2016, 'BABY - FEMMINILE', 'PORTA N.22']);
  assert.equal(parseRaceResults(line(60, 'Just a letter', 'nothing else')), null);
  assert.equal(parseRaceResults([]), null);
});

test('times, names and headings', () => {
  assert.deepEqual(timeAndPoints(['47.', '18', '40']), ['47.18', 40]);
  assert.deepEqual(timeAndPoints(["1'03.34", '8']), ["1'03.34", 8]);
  assert.deepEqual(timeAndPoints(['1', '0334', '8']), ["1'03.34", 8]);
  assert.deepEqual(timeAndPoints([]), ['', null]);
  assert.ok(squadKeys('Nora Dal Pra').has(nameKey('DAL PRA Nora')));
  assert.ok(squadKeys('Teo Piè').has(nameKey("PIE' Teo")));
  assert.ok(!squadKeys('Anna Rossetti').has(nameKey('ROSSI Anna')));
  assert.equal(sentenceCase('SUPER BABY - FEMMINILE'), 'Super baby - Femminile');
});

const r = (name, year, position, points, category = 'Baby F') => ({ category, name, year, club: 'SC', points, position });

test('standings add up per category; one year is ranked again with cup points', () => {
  const all = allResults([
    { id: 2, date: '2026-02-01', results: [r('VERDI Bea', 2016, 1, 100, 'Baby - Femminile'), r('Anna Rossi', 2016, null, null, 'BABY - FEMMINILE'), r('NERI Ugo', 2016, 1, 100, 'BABY - MASCHILE')] },
    { id: 1, date: '2026-01-01', results: [r('ROSSI Anna', 2016, 1, 100, 'BABY - FEMMINILE'), r('VERDI Bea', 2016, 2, 80, 'BABY - FEMMINILE')] }]);
  const s = circuitStandings(all);
  assert.equal(s.length, 2);
  assert.deepEqual(s[0].rows.map(x => [x.name, x.points, x.races, x.best]), [['VERDI Bea', 180, 2, 1], ['Anna Rossi', 100, 2, 1]]);
  assert.deepEqual(yearRanks([3, 5, 5, 9, null]), [1, 2, 2, 4, null]);
  const y = [[1, 'A', 2018, 1], [1, 'B', 2019, 2], [1, 'C', 2019, 4], [2, 'C', 2019, 1], [2, 'B', 2019, null]].map(([raceId, n, yr, p]) => ({ ...r(n, yr, p, 0), raceId }));
  assert.deepEqual(yearStandings(y, 'Baby F', 2019).map(x => [x.name, x.points]), [['C', 180], ['B', 100]]);
});

test("a racer's races and place in each circuit, overall and among their year", () => {
  const races = [{ id: 1, date: '2026-01-01', circuit: 'Cup', results: [r('Bea Rossi', 2017, 1, 100), r('Anna Verdi', 2018, 2, 80), r('Cleo Neri', 2018, 3, 60)] },
    { id: 2, date: '2026-02-01', circuit: 'Cup', results: [r('Anna Verdi', 2018, 1, 100), r('Cleo Neri', 2018, 2, 80), r('Bea Rossi', 2017, 3, 60)] },
    { id: 3, date: '2026-03-01', circuit: 'Other', results: [r('Bea Rossi', 2017, 1, 100)] }];
  assert.deepEqual(racerRaces(allResults(races), racerKey('Anna Verdi', 2018)).map(x => [x.raceId, x.position, x.yearRank, x.yearPoints]), [[1, 2, 1, 100], [2, 1, 1, 100]]);
  assert.deepEqual(circuitPlaces(races, racerKey('Cleo Neri', 2018)), [{ circuit: 'Cup', category: 'Baby F', rank: 3, of: 3, points: 140, yearRank: 2, yearPoints: 160 }]);
});
