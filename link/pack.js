// A complete backup as compressed bytes (the online backup) or as text parts small enough for the PC link's 1 MB frames.
export const PART = 700_000, MAX_PARTS = 40;

const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function pack(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return globalThis.CompressionStream ? through(bytes, new CompressionStream('gzip')) : bytes; // iOS before 16.4: as it is
}
export async function unpack(bytes) {
  const json = bytes[0] === 0x1f && bytes[1] === 0x8b ? await through(bytes, new DecompressionStream('gzip')) : bytes;
  return JSON.parse(new TextDecoder().decode(json));
}

export async function toParts(value) {
  const bytes = await pack(value);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const text = btoa(bin), n = Math.ceil(text.length / PART);
  if (n > MAX_PARTS) throw new Error('too big');
  return Array.from({ length: n }, (_, i) => ({ i, n, part: text.slice(i * PART, (i + 1) * PART) }));
}

/** Collects the parts in order; resolves to the value with the last one, to null before it. A part out of place throws. */
export function partsReader() {
  let got = [];
  return async ({ i, n, part }) => {
    if (i === 0) got = [];
    if (i !== got.length || !(n >= 1 && n <= MAX_PARTS && i < n) || typeof part !== 'string' || part.length > PART) { got = []; throw new Error('bad part'); }
    got.push(part);
    if (got.length < n) return null;
    const text = got.join('');
    got = [];
    return unpack(Uint8Array.from(atob(text), c => c.charCodeAt(0)));
  };
}
