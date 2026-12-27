import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareAsk } from '../domain/share.js';

test('asks to share once: with the 10th lesson, or the next one for who already had more (as Android ShareAskTest)', () => {
  assert.equal(shareAsk(9, 1, false), null);
  assert.equal(shareAsk(10, 1, false), 'ten');
  assert.equal(shareAsk(12, 3, false), 'ten'); // a day saved together passes it
  assert.equal(shareAsk(11, 1, false), 'many');
  assert.equal(shareAsk(10, 1, true), null);
  assert.equal(shareAsk(10, 0, false), null);
});
