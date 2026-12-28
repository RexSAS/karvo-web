import { test } from 'node:test';
import assert from 'node:assert/strict';

const kept = new Map(), MARK = '\n\n_Reply from the reporter in Karvo._';
globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) };
const { checkAnswers, hasNewAnswer, sentReports } = await import('../ui/report.js');

test('only an answer from Karvo not shown yet is new', async () => {
  const c = (author, body) => ({ author, body, date: '2026-12-28' });
  let comments = [c('RexSAS', 'More details' + MARK), c('someone', 'me too')], reads = 0;
  globalThis.fetch = async () => { reads++; return { ok: true, json: async () => ({ open: true, comments }) }; };
  await checkAnswers();
  assert.equal(reads, 0); // nothing sent, nothing asked
  kept.set('karvo.reports', JSON.stringify([{ n: 17, t: 'Hours' }]));
  await checkAnswers();
  assert.equal(hasNewAnswer(), false);
  comments = [...comments, c('RexSAS', 'Fixed!')];
  await checkAnswers();
  assert.equal(reads, 1); // not again so soon
  kept.set('karvo.reportsChecked', '0');
  await checkAnswers();
  assert.equal(hasNewAnswer(), true);
  assert.deepEqual(sentReports(), [{ n: 17, t: 'Hours', answers: 1 }]);
  assert.equal(hasNewAnswer([{ n: 17, answers: 1, seen: 1 }]), false);
});
