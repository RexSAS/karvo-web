import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usageOf, loadUsage, setUsage, syncUsage, usageOn } from '../ui/m/usage.js';

const lesson = { student: 'Ann', notes: 'secret' };
const stateWith = (kept, n = 1) => ({ snapshot: { lessons: Array(n).fill(lesson), racers: { on: true } }, meta: { lang: 'it' }, links: { pairings: [{}] },
  store: { loadKey: async () => kept, saveKey: async (_, v) => { kept = v; } }, kept: () => kept });

test('only settings and a rough number of lessons are sent', () => {
  assert.deepEqual(usageOf('x', { version: 'web-1', ...stateWith(null), online: true, pcs: 1 }), { id: 'x', version: 'web-1', lang: 'it', theme: 'glass', lessons: '1–10', athletes: 'on', online: 'on', pc: 'on' });
  assert.deepEqual([0, 10, 11, 50, 51].map(n => usageOf('x', stateWith(null, n)).lessons), ['0', '1–10', '11–50', '11–50', '50+']);
});

test('nothing before Accept; then once a week with the same number; off deletes it, also after being offline', async t => {
  const calls = []; let ok = true;
  t.mock.method(globalThis, 'fetch', async (url, o) => { calls.push([o.method, o.body ? JSON.parse(o.body).id : url.split('/').pop()]); return { ok }; });
  const s = stateWith(null), sync = () => syncUsage(s, 'web-1', false);
  await loadUsage(s); await sync();
  assert.deepEqual([calls.length, usageOn()], [0, false]);

  await setUsage(s, true); ok = false; await sync(); ok = true; await sync(); await sync();
  const id = s.kept().id;
  assert.deepEqual(calls.splice(0), [['POST', id], ['POST', id]]); // refused once, then sent once
  await s.store.saveKey('usage', { ...s.kept(), sent: Date.now() - 8 * 864e5 }); await loadUsage(s); await sync();
  assert.deepEqual(calls.splice(0), [['POST', id]]);

  await setUsage(s, false); ok = false; await sync(); await loadUsage(s); ok = true; await sync(); await sync();
  assert.deepEqual(calls.splice(0), [['DELETE', id], ['DELETE', id]]);
  assert.deepEqual([usageOn(), s.kept().id], [false, undefined]);

  await setUsage(s, true); await sync();
  assert.equal(calls[0][0], 'POST'); assert.notEqual(calls[0][1], id);
});

test('turned off while sending: the deletion comes after, and it stays off', async t => {
  const calls = []; let answer;
  t.mock.method(globalThis, 'fetch', (_, o) => { calls.push(o.method); return o.method === 'POST' ? new Promise(r => { answer = () => r({ ok: true }); }) : Promise.resolve({ ok: true }); });
  const s = stateWith(null);
  await loadUsage(s); await setUsage(s, true);
  const sending = syncUsage(s, 'web-1', false);
  while (!answer) await new Promise(r => setTimeout(r, 1));
  await setUsage(s, false);
  const deleting = syncUsage(s, 'web-1', false);
  assert.deepEqual(calls, ['POST']);
  answer(); await sending; await deleting;
  assert.deepEqual([calls, usageOn()], [['POST', 'DELETE'], false]);
});
