import { test } from 'node:test';
import assert from 'node:assert/strict';
import { panorama, ridgesSvg, greatPeak, littlePeak, GLASS_BLUR } from '../ui/ridges.js';

test('a range keeps the phone\'s first width and goes on, alternating, past the window', () => {
  const first = [[0, 90], [.5, 130], [1, 96]], p = panorama(first, 4, 37, [64, 86], [100, 135], [.12, .17]);
  assert.deepEqual(p.slice(0, 3), first);
  assert.ok(p.at(-1)[0] >= 4);
  p.slice(3).forEach(([, h], i) => assert.ok(i % 2 ? h <= 86 : h >= 100)); // after a valley (96 < 130): a summit
  assert.deepEqual(panorama(first, 4, 37, [64, 86], [100, 135], [.12, .17]), p); // seeded: the same every time
});

test('the backdrop is drawn at the window\'s pixel width, taller on a wide screen, with alpenglow', () => {
  const height = svg => Number(svg.match(/height="(\d+)"/)[1]);
  assert.match(ridgesSvg(1440), /viewBox="0 0 1440 \d+" width="1440"/);
  assert.ok(height(ridgesSvg(500)) <= 270); // a phone-sized window: the phone's ranges, not grown
  assert.ok(height(ridgesSvg(2560)) > 270);
  assert.match(ridgesSvg(1440), /fill="#F6B58E"/);
});

test('a wide screen gets the snowy peaks (a little one mid-left, the great one on the right); a phone-sized one does not', () => {
  const peaks = svg => svg.match(/fill="#E6ECFF" opacity=".8"/g)?.length ?? 0; // the peaks' caps, not the far range's dusting
  assert.equal(peaks(ridgesSvg(1440)), 4); // the great peak's cap, the little one's three
  assert.equal(peaks(ridgesSvg(600)), 0);
  for (const { body, snow } of [greatPeak(1000, 400, 150), littlePeak(500, 300, 150)]) {
    const top = Math.max(...body.map(p => p[1]));
    assert.ok(top === 400 || top === 300); // the summit is its highest point
    snow.flat().forEach(([, h]) => assert.ok(h <= top && h > 150));
  }
});

test('the glass copy: the same scene blurred, padded on every side so it lines up with the sharp one', () => {
  const sharp = ridgesSvg(1440), glass = ridgesSvg(1440, GLASS_BLUR), H = Number(sharp.match(/height="(\d+)"/)[1]), pad = 3 * GLASS_BLUR;
  assert.match(glass, new RegExp(`viewBox="${-pad} ${-pad} ${1440 + 2 * pad} ${H + 2 * pad}"`));
  assert.match(glass, new RegExp(`feGaussianBlur stdDeviation="${GLASS_BLUR}"`));
  assert.doesNotMatch(sharp, /filter/);
});

test('the far range\'s tall summits get a dusting of snow; none without dusting', () => {
  assert.match(ridgesSvg(1440), /fill="#E6ECFF" opacity=".7"/);
  assert.doesNotMatch(ridgesSvg(1440, 0, { dusting: 0 }), /opacity=".7"/);
});
