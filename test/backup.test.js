import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderState, recordBackup, recordSync } from '../ui/m/backup.js';

const DAY = 864e5, t0 = Date.parse('2026-11-01T10:00:00Z'), at = d => new Date(t0 + d * DAY);
const meta = { startedAt: at(0).toISOString() }, on = (m, d, o) => reminderState(m, { now: at(d), ...o });

test('a banner after a week without a copy outside the iPhone, never without data', () => {
  assert.equal(on(meta, 6).banner, false);
  assert.deepEqual(on(meta, 8), { banner: true, days: 8, never: true });
  assert.equal(on(meta, 30, { hasData: false }).banner, false);
});

test('a file or a PC sync resets it, and nothing changed since means nothing to say', () => {
  assert.equal(on(recordBackup(meta, at(5)), 11).banner, false);
  assert.equal(on(recordSync(meta, at(5)), 13).banner, true);
  assert.equal(on(recordBackup(meta, at(5)), 40, { changedAt: at(4).toISOString() }).banner, false);
  assert.equal(on(recordBackup(meta, at(5)), 40, { changedAt: at(6).toISOString() }).banner, true);
});

test('a clock that was ahead neither silences it nor gives negative days', () => {
  assert.deepEqual(on(recordBackup(meta, at(30)), 20), { banner: true, days: 20, never: true });
  assert.equal(on(meta, -3).days, 0);
});
