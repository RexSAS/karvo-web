import { test } from 'node:test';
import assert from 'node:assert/strict';
import { otherMinutes, validateLesson } from '../domain/validate.js';

test('blank student and zero duration', () => assert.deepEqual(validateLesson(' ', 0, 0), ['DurationZero', 'StudentBlank']));
test('over 24 hours', () => assert.deepEqual(validateLesson('A', 24, 1), ['DurationTooLong']));
test('a day holds at most 24 hours', () => {
  assert.deepEqual(validateLesson('A', 2, 1, 22 * 60), ['DayTooLong']);
  assert.deepEqual(validateLesson('A', 2, 0, 22 * 60), []);
});
test('the minutes of the other lessons of the day', () => {
  const day = [{ id: 1, date: '2026-01-05', durationMinutes: 1440 }, { id: 2, date: '2026-01-05', durationMinutes: 60 }, { id: 3, date: '2026-01-06', durationMinutes: 30 }];
  assert.equal(otherMinutes(day, '2026-01-05', 10), 1500);
  assert.equal(otherMinutes(day, '2026-01-05', 60, day[1]), 0); // no longer than it was
  assert.equal(otherMinutes(day, '2026-01-05', 61, day[1]), 1440);
  assert.equal(otherMinutes(day, '2026-01-05', 30, day[2]), 1500); // moved there
});
test('minutes over 59', () => assert.deepEqual(validateLesson('A', 0, 60), ['MinutesOver59']));
test('exactly 24 hours is valid', () => assert.deepEqual(validateLesson('A', 24, 0), []));

import { parseDurationField } from '../domain/validate.js';
test('duration fields accept whole numbers only', () => {
  assert.equal(parseDurationField('2'), 2);
  assert.equal(parseDurationField(''), 0);
  for (const s of ['0.01', '7.5', '-30', 'abc']) assert.ok(Number.isNaN(parseDurationField(s)), s);
});
