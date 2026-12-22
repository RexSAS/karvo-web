import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAnnouncements, compareVersions } from '../domain/announcements.js';

const file = JSON.stringify([
  { id: 'a', title: { en: 'Hi', it: 'Ciao' }, text: { en: 'Hello', it: 'Salve' }, button: { en: 'Open', url: 'https://karvo.rxsas.it/' }, kevin: 'athletes' },
  { id: 'old', text: { en: 'Gone' }, until: '2026-12-16' },
  { id: 'upd', text: { en: 'Update' }, below: '4.0.2' },
  { id: 'bad', text: { it: 'solo italiano' } },
  { id: 'http', text: { en: 'x' }, button: { en: 'Go', url: 'http://evil' }, kevin: 'dragon', big: true },
  { text: { en: 'no id' } },
]);

test('announcements: language, until, below, https buttons, Kevin', () => {
  const it = parseAnnouncements(file, 'it', '4.0.2', '2026-12-17');
  assert.deepEqual(it.map(a => a.id), ['a', 'bad', 'http']);
  assert.equal(it[0].title, 'Ciao'); assert.equal(it[0].button, 'Open'); assert.equal(it[0].kevin, 'athletes');
  const en = parseAnnouncements(file, 'en', '4.0', '2026-12-16');
  assert.deepEqual(en.map(a => a.id), ['a', 'old', 'upd', 'http']);
  assert.equal(en.at(-1).url, null); assert.equal(en.at(-1).kevin, 'idle'); assert.equal(en.at(-1).big, true);
  assert.deepEqual(parseAnnouncements('{oops', 'en', '4.0', '2026-12-17'), []);
  assert.ok(compareVersions('4.10', '4.9') > 0 && compareVersions('4.0', '4.0.0') === 0);
});

test('a Kevin this version doesn’t know is a drawing to download (same cases as Android)', () => {
  const kevin = name => { const [a] = parseAnnouncements(JSON.stringify([{ id: 'k', text: { en: 'x' }, kevin: name }]), 'en', '4.2', '2026-12-17'); return [a.kevin, a.drawing]; };
  assert.deepEqual(kevin('easter-2027'), ['idle', 'easter-2027']);
  assert.deepEqual(kevin('Sleepy'), ['sleepy', null]);
  assert.deepEqual(kevin('../secrets'), ['idle', null]);
  assert.deepEqual(kevin(''), ['idle', null]);
});

test('several pages, places in Karvo, and only for newer versions (same cases as Android)', () => {
  const tour = JSON.stringify([{ id: 'tour', from: '4.1', button: { en: 'Try it', it: 'Provala', open: 'new-lesson' },
    pages: [{ title: { en: 'One' }, text: { en: 'First' } }, { text: { en: 'Second', it: 'Seconda' }, kevin: 'sleepy' }] },
  { id: 'unknown', text: { en: 'x' }, button: { en: 'Go', open: 'moon' } },
  { id: 'gap', text: { en: 'x' }, pages: [{ title: { en: 'No text' } }] },
  { id: 'empty', pages: [] }]);
  const all = parseAnnouncements(tour, 'it', '4.1', '2026-12-17'), [a, unknown] = all;
  assert.equal(all.length, 2);
  assert.deepEqual(a.pages, [{ title: 'One', text: 'First', kevin: 'idle', drawing: null }, { title: null, text: 'Seconda', kevin: 'sleepy', drawing: null }]);
  assert.deepEqual([a.title, a.text, a.button, a.open, a.big], ['One', 'First', 'Provala', 'new-lesson', true]);
  assert.equal(unknown.button, null);
  assert.deepEqual(parseAnnouncements(tour, 'en', '4.0.2', '2026-12-17').map(x => x.id), ['unknown']);
});
