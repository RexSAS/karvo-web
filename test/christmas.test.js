import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isChristmas, kevinIdle } from '../domain/dates.js';

test('Kevin wears his Christmas hat from 8 December to 6 January', () => {
  const days = ['2026-12-07', '2026-12-08', '2026-12-31', '2027-01-01', '2027-01-06', '2027-01-07', '2027-07-10'];
  assert.deepEqual(days.map(isChristmas), [false, true, true, true, true, false, false]);
  assert.equal(kevinIdle('2026-12-25'), 'img/kevin-xmas.svg');
  assert.equal(kevinIdle('2027-02-01'), 'img/kevin-idle.svg');
});
