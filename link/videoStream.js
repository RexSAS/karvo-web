// A racer video from the phone, in memory only (the PC never saves it): pieces of CHUNK bytes asked with the
// videoChunk command, a few at a time and paced under the relay's 20 frames a second.
export const CHUNK = 512 * 1024; // the phone's VIDEO_CHUNK
const IN_FLIGHT = 3, MIN_GAP_MS = 100;

const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/**
 * chunk(offset, length) → {size, data (base64)}. Resolves to the whole file as a Blob; onProgress(received, size).
 * signal.aborted stops asking (the player was closed).
 */
export async function loadVideo(chunk, { onProgress = () => {}, signal = {}, wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const first = await chunk(0, CHUNK);
  const size = first.size, parts = [fromB64(first.data)];
  let received = parts[0].length;
  onProgress(received, size);
  const offsets = [];
  for (let o = CHUNK; o < size; o += CHUNK) offsets.push(o);
  let next = 0;
  async function worker() {
    while (next < offsets.length && !signal.aborted) {
      const i = ++next; // parts[i] is the piece at offsets[i - 1]
      const r = await chunk(offsets[i - 1], CHUNK);
      parts[i] = fromB64(r.data);
      received += parts[i].length;
      onProgress(received, size);
      await wait(MIN_GAP_MS * IN_FLIGHT);
    }
  }
  await Promise.all(Array.from({ length: IN_FLIGHT }, (_, k) => wait(k * MIN_GAP_MS).then(worker)));
  if (signal.aborted) throw new Error('closed');
  if (received !== size) throw new Error('The video changed on the phone · try again');
  return new Blob(parts, { type: 'video/mp4' });
}
