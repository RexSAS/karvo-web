import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadVideo, CHUNK } from '../link/videoStream.js';

const file = Uint8Array.from({ length: CHUNK * 3 + 1234 }, (_, i) => i % 251);
const b64 = bytes => Buffer.from(bytes).toString('base64');
const phone = (data = file) => async (offset, length) => ({ size: data.length, data: b64(data.subarray(offset, offset + length)) });
const wait = () => Promise.resolve();

test('pieces arrive out of order and come back as the exact file', async () => {
  let progress = 0;
  const slow = phone();
  const chunk = async (o, l) => { await new Promise(r => setTimeout(r, o === CHUNK ? 5 : 0)); return slow(o, l); };
  const blob = await loadVideo(chunk, { onProgress: r => { progress = r; }, wait });
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), file);
  assert.equal(progress, file.length);
});

test('a small video is one piece; closing stops asking', async () => {
  const small = file.subarray(0, 100);
  assert.equal((await loadVideo(phone(small), { wait })).size, 100);
  const signal = { aborted: false };
  let asked = 0;
  const p = loadVideo(async (o, l) => { asked++; signal.aborted = true; return phone()(o, l); }, { signal, wait });
  await assert.rejects(p, /closed/);
  assert.ok(asked <= 4);
});

test('a refusal from the phone rejects', async () => {
  await assert.rejects(loadVideo(async () => { throw new Error('That video is no longer on the phone'); }, { wait }), /no longer/);
});
