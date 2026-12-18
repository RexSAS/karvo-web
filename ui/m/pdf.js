// Results PDFs on the iPhone (Android: PDFBox). pdf.js is big, so it comes only when a PDF is first opened; the service
// worker then keeps it until the next release.
const DIR = new URL('../../vendor/pdfjs/', import.meta.url);

async function open(blob) {
  const lib = await import(new URL('pdf.min.mjs', DIR));
  lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', DIR).href;
  return { lib, doc: await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise };
}

/** Every glyph with where it's drawn, in points from the page's top left, for domain/races.js parseRaceResults. */
export async function readGlyphs(blob) {
  const { lib, doc } = await open(blob), out = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { fnArray, argsArray } = await page.getOperatorList();
      pageGlyphs(lib, fnArray, argsArray, page, n, out);
    }
  } finally { doc.loadingTask.destroy(); }
  return out;
}

const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

/** Walks a page's drawing operators keeping the text state, as a PDF viewer does (PDF 32000-1, 9.4). */
function pageGlyphs({ OPS }, fns, args, page, n, out) {
  let s = { ctm: page.getViewport({ scale: 1 }).transform, size: 1, char: 0, word: 0, h: 1, lead: 0, rise: 0, unit: .001 };
  let tm = [1, 0, 0, 1, 0, 0], line = tm;
  const stack = [], move = (x, y) => { tm = line = mul(line, [1, 0, 0, 1, x, y]); };
  fns.forEach((fn, i) => {
    const a = args[i];
    switch (fn) {
      case OPS.save: stack.push({ ...s }); break;
      case OPS.restore: s = stack.pop() ?? s; break;
      case OPS.transform: s.ctm = mul(s.ctm, a); break;
      case OPS.paintFormXObjectBegin: stack.push({ ...s }); if (a[0]) s.ctm = mul(s.ctm, a[0]); break;
      case OPS.paintFormXObjectEnd: s = stack.pop() ?? s; break;
      case OPS.beginText: tm = line = [1, 0, 0, 1, 0, 0]; break;
      case OPS.setCharSpacing: s.char = a[0]; break;
      case OPS.setWordSpacing: s.word = a[0]; break;
      case OPS.setHScale: s.h = a[0] / 100; break;
      case OPS.setLeading: s.lead = -a[0]; break;
      case OPS.setTextRise: s.rise = a[0]; break;
      case OPS.setFont: s.size = a[1]; s.unit = page.commonObjs.has(a[0]) ? page.commonObjs.get(a[0]).fontMatrix?.[0] ?? .001 : .001; break;
      case OPS.moveText: move(a[0], a[1]); break;
      case OPS.setLeadingMoveText: s.lead = a[1]; move(a[0], a[1]); break;
      case OPS.setTextMatrix: tm = line = [...(a.length === 6 ? a : a[0])]; break;
      case OPS.nextLine: move(0, s.lead); break;
      case OPS.showText: for (const g of a[0]) {
        if (typeof g === 'number') { tm = mul(tm, [1, 0, 0, 1, -g / 1000 * s.size * s.h, 0]); continue; }
        if (!g) continue;
        const m = mul(s.ctm, tm), w = g.width * s.unit * s.size * s.h;
        out.push({ page: n, x: m[2] * s.rise + m[4], y: m[3] * s.rise + m[5], width: w * Math.hypot(m[0], m[1]), text: g.unicode ?? '' });
        tm = mul(tm, [1, 0, 0, 1, w + (s.char + (g.isSpace ? s.word : 0)) * s.h, 0]);
      } break;
    }
  });
}

/** Draws every page into [el], as wide as it is. */
export async function showPdf(blob, el) {
  const { doc } = await open(blob);
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), w = page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale: Math.min(2 * 800 / w, 4) }); // sharp enough to zoom into
      const canvas = Object.assign(document.createElement('canvas'), { width: viewport.width, height: viewport.height });
      el.append(canvas);
      await page.render({ canvas, viewport }).promise;
    }
  } finally { doc.loadingTask.destroy(); }
}
