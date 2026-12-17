// The three ranges behind the PC site, as Android's AlpineBackdrop.kt: the same ridges at the same pixel size (x in phone
// widths, heights in px), so a wide screen shows more mountains instead of stretched ones. Past the first phone width the
// ranges go on with new summits (seeded: the same every time), and they grow toward the right, the nearest the most.
const PHONE = 400; // px a phone width covers
const GROW = { far: .6, mid: .9, near: 1.2 }; // how much taller each range is at the right edge of a wide screen
const CURVE = 5; // the rise: steeper = natural size longer, then climbing fast near the right edge

// shortcut: mulberry32 stands in for Kotlin's Random(seed), so past the first width the summits differ from the phone's.
function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Android's panorama(): the first width's points, then summits and valleys alternating until `until` widths. */
export function panorama(first, until, seed, valleys, peaks, gap) {
  const r = random(seed), pick = ([a, b]) => a + r() * (b - a), points = [...first];
  let peak = points.at(-1)[1] < points.at(-2)[1];
  while (points.at(-1)[0] < until) {
    points.push([points.at(-1)[0] + pick(gap), pick(peak ? peaks : valleys)]);
    peak = !peak;
  }
  return points;
}

const FAR = [[0, 195], [.078, 220], [.144, 202], [.244, 252], [.311, 224], [.389, 268], [.489, 214], [.567, 240], [.656, 208], [.75, 260], [.833, 224], [.917, 246], [1, 220]];
const MID = [[0, 148], [.1, 182], [.194, 152], [.306, 198], [.417, 146], [.517, 176], [.628, 130], [.728, 170], [.861, 126], [1, 168]];
const NEAR = [[0, 90], [.122, 118], [.267, 80], [.417, 130], [.572, 74], [.728, 108], [.867, 68], [1, 96]];

/**
 * The great peak on the right of a wide screen: one summit standing over the far range, straight faces with a shoulder on
 * each side, a snow cap with a jagged edge, and the alpenglow on its sunlit left face. Shapes as [x, height] polygons.
 */
export function greatPeak(x, top, foot) {
  const D = top - foot, L = top * .95, R = top * .7; // the feet: wider on the left, the long slope toward the light
  const body = [[x - L, foot], [x - .56 * L, foot + .4 * D], [x - .34 * L, foot + .62 * D], [x - .12 * L, top - .1 * D], [x, top],
    [x + .13 * R, top - .19 * D], [x + .25 * R, top - .22 * D], [x + .5 * R, top - .56 * D], [x + R, foot]];
  const snow = [[[x, top], [x - .12 * L, top - .1 * D], [x - .2 * L, top - .2 * D], [x - .13 * L, top - .17 * D], [x - .07 * L, top - .25 * D],
    [x - .01 * L, top - .18 * D], [x + .06 * R, top - .27 * D], [x + .13 * R, top - .19 * D]]];
  const glow = [[x, top], [x - .12 * L, top - .1 * D], [x - .26 * L, top - .3 * D], [x - .1 * L, top - .2 * D]];
  return { body, snow, glow };
}

/**
 * The little peak of the mid-left: unlike the great one, three sisters, three tips side by side with the middle one
 * highest, each with a touch of snow. Shapes as [x, height] polygons.
 */
export function littlePeak(x, top, foot) {
  const D = top - foot, W = top * .9, at = (dx, drop) => [x + dx, top - drop * D];
  const body = [[x - W, foot], at(-.62 * W, .45), at(-.42 * W, .16), at(-.25 * W, .32), at(0, 0), at(.22 * W, .3), at(.4 * W, .1), at(.62 * W, .45), [x + W, foot]];
  const snow = [[-.42, .16], [0, 0], [.4, .1]].map(([t, d]) => [at(t * W, d), at((t - .07) * W, d + .09), at((t - .01) * W, d + .07), at((t + .06) * W, d + .1)]);
  const glow = [at(0, 0), at(-.12 * W, .16), at(-.2 * W, .27), at(-.07 * W, .14)];
  return { body, snow, glow };
}

/**
 * How the ranges spread past the phone's width, [valleys, summits, gaps]: wider in spacing and height than the phone's
 * own, so the new summits read as a range and not a saw (close pairs, wide valleys, a tall summit now and then).
 */
const SPREAD = { far: [[190, 228], [230, 292], [.04, .24]], mid: [[112, 152], [158, 218], [.07, .3]], near: [[56, 88], [94, 145], [.1, .36]] };

/** Blur of the glass cards, px: the cards show the ranges behind them through this (see paintRidges). */
export const GLASS_BLUR = 24;
const PAD = GLASS_BLUR * 3; // room around the blurred copy, so its edges blur into more mountain, not into nothing

/**
 * The backdrop's SVG for a window `w` px wide. With `blur`, the same scene blurred and a little more saturated, PAD px
 * larger on every side (the near range carried on below the bottom edge): the glass cards' own background.
 * `style` changes the look (mockups): the little peak's shape, a range's spread, how far a far summit must stand over its
 * neighbours for alpenglow (px), and from what height far summits get a dusting of snow (px, 0: none).
 */
export function ridgesSvg(w, blur = 0, { little = littlePeak, spread = {}, glintRise = 38, dusting = 262 } = {}) {
  const widths = w / PHONE + .1;
  // Growth fades in from a phone-sized window (none) to a laptop (full), so narrow windows keep the phone's ranges.
  const wide = Math.min(1, Math.max(0, (w - 700) / 700));
  const sp = name => spread[name] ?? SPREAD[name];
  const ranges = [
    ['far', panorama(FAR, widths, 11, ...sp('far')), '#5D62AC', '#2C3478'],
    ['mid', panorama(MID, widths, 23, ...sp('mid')), '#2B3579', '#161E52'],
    ['near', panorama(NEAR, widths, 37, ...sp('near')), '#151D4C', '#0A1030'],
  ].map(([name, raw, top, bottom]) => {
    // Exponential: natural size across most of the screen, then growing quickly toward the right. A grown mountain is
    // wider as well as taller (nearer, not stretched): each step to the next point is scaled like the heights.
    const grow = px => 1 + GROW[name] * wide * Math.expm1(CURVE * Math.min(1, px / w)) / Math.expm1(CURVE);
    const pts = [[0, raw[0][1] * grow(0)]], at = [1];
    for (let i = 1; i < raw.length; i++) {
      const x = pts[i - 1][0] + (raw[i][0] - raw[i - 1][0]) * PHONE * grow(pts[i - 1][0]);
      at.push(grow(x));
      pts.push([x, raw[i][1] * at[i]]);
    }
    // Alpenglow (far range): the sunlit left side of the summits standing glintRise px over both neighbours, grown with them.
    const summit = (h, i) => h > raw[i - 1][1] && h > raw[i + 1][1];
    const glints = name !== 'far' ? [] : raw.slice(1, -1).flatMap(([, h], k) => {
      const i = k + 1, [x, y] = pts[i], g = at[i];
      return h > raw[i - 1][1] + glintRise && h > raw[i + 1][1] + glintRise ? [[[x, y], [x - .061 * PHONE * g, y - 30 * g], [x - .011 * PHONE * g, y - 21 * g]]] : [];
    });
    // Snow dusting (far range): a small cap on the summits from `dusting` px up, along both faces a fifth of the way down.
    const caps = name !== 'far' || !dusting ? [] : raw.slice(1, -1).flatMap(([, h], k) => {
      const i = k + 1, S = pts[i], P = pts[i - 1], N = pts[i + 1], on = (Q, t) => [S[0] + (Q[0] - S[0]) * t, S[1] + (Q[1] - S[1]) * t];
      if (!summit(h, i) || h < dusting) return [];
      const a = on(P, .22), b = on(N, .2);
      return [[S, a, [S[0] - (S[0] - a[0]) * .2, Math.min(a[1], b[1]) - 4 * at[i]], b]];
    });
    return { name, top, bottom, pts, glints, caps };
  });
  // The great peak: from a laptop up, a seventh over the far range's highest summit on screen, standing near the right edge.
  const farTop = Math.max(...ranges[0].pts.filter(p => p[0] <= w).map(p => p[1]));
  const foot = Math.min(...ranges[1].pts.filter(p => p[0] <= w).map(p => p[1]));
  // A little one in the mid-left too (its own shape): a fifth over the far summits around it.
  const near = x => Math.max(...ranges[0].pts.filter(p => Math.abs(p[0] - x) < 160).map(p => p[1]));
  const peaks = wide ? [little(w * .3, near(w * .3) * (1 + .2 * wide), foot), greatPeak(w * .86, farTop * (1 + .14 * wide), foot)] : [];
  const H = Math.ceil(Math.max(...ranges.flatMap(r => r.pts.filter(p => p[0] <= w + PHONE).map(p => p[1])), ...peaks.flatMap(k => k.body.map(p => p[1]))));
  const xy = ([x, h]) => `${x.toFixed(1)},${(H - h).toFixed(1)}`;
  const scene = ranges.map(r => `<path d="M0,${H}L${r.pts.map(xy).join(' ')}L${r.pts.at(-1)[0].toFixed(1)},${H}Z" fill="url(#rg-${r.name})"/>${r.caps.map(c => `<path d="M${c.map(xy).join('L')}Z" fill="#E6ECFF" opacity=".7"/>`).join('')}${r.glints.map(g => `<path d="M${g.map(xy).join('L')}Z" fill="#F6B58E" opacity=".62"/>`).join('')}${r.name !== 'far' ? '' : peaks.map(k =>
      `<path d="M${k.body.map(xy).join('L')}Z" fill="url(#rg-far)"/>${k.snow.map(c => `<path d="M${c.map(xy).join('L')}Z" fill="#E6ECFF" opacity=".8"/>`).join('')}<path d="M${k.glow.map(xy).join('L')}Z" fill="#F6B58E" opacity=".55"/>`).join('')}`).join('');
  const defs = ranges.map(r =>
    `<linearGradient id="rg-${r.name}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${H - Math.max(...r.pts.map(p => p[1]))}" y2="${H}"><stop stop-color="${r.top}"/><stop offset="1" stop-color="${r.bottom}"/></linearGradient>`).join('');
  if (!blur) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}"><defs>${defs}</defs>${scene}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-PAD} ${-PAD} ${w + 2 * PAD} ${H + 2 * PAD}" width="${w + 2 * PAD}" height="${H + 2 * PAD}"><defs>${defs}
    <filter id="glass" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${blur}"/><feColorMatrix type="saturate" values="1.2"/></filter></defs>
    <g filter="url(#glass)"><rect x="${-PAD}" y="${H}" width="${w + 2 * PAD}" height="${PAD}" fill="#0A1030"/>${scene}</g></svg>`;
}

/**
 * Draws the ranges into `el`, and their blurred copy into --ridges-glass for the glass cards (styles.css), and redraws
 * both when the window's width changes. The cards paint the blurred copy themselves, pinned to the window, instead of
 * backdrop-filter: Chrome on some graphics cards kept showing the sharp mountains through the glass after a view switch.
 */
export function paintRidges(el) {
  let w = 0, url = null;
  const draw = async () => {
    if (innerWidth === w) return;
    el.innerHTML = ridgesSvg(w = innerWidth);
    // The blurred copy rendered once to a picture: an SVG blur as a background is redone on every repaint (shown rough first).
    const img = new Image(), at = w;
    img.src = `data:image/svg+xml,${encodeURIComponent(ridgesSvg(w, GLASS_BLUR))}`;
    try { await img.decode(); } catch { return; }
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    c.getContext('2d').drawImage(img, 0, 0);
    c.toBlob(blob => {
      if (!blob || at !== w) return; // resized meanwhile: the newer one wins
      if (url) URL.revokeObjectURL(url);
      document.documentElement.style.setProperty('--ridges-glass', `url(${url = URL.createObjectURL(blob)})`);
    });
  };
  draw();
  addEventListener('resize', draw);
}
