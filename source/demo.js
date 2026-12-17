// Fake lessons for trying the app (?demo). In memory only; seeded so every load looks the same.
import { createSource, emptySnapshot } from './core.js';
import { RATE_COLORS } from '../domain/rates.js';
import { addDays, addMonths, monthOf, today, weekdayIndex } from '../domain/dates.js';

const NAMES = ['Marco', 'Giulia', 'Luca', 'Sofia', 'Matteo', 'Chiara', 'Andrea', 'Elena', 'Tommaso', 'Anna'];
const PEAK = { 12: .85, 1: .95, 2: .95, 3: .85, 4: .55, 11: .45, 7: .15, 8: .2 }; // ski season plus a little summer glacier work
const NOTES = ['First time on skis', 'Parallel turns', 'Red run', 'Off-piste intro', 'Moguls', 'Kids group', 'Race training'];

export function demoLessons(now = today()) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lessons = [], paidBefore = addMonths(monthOf(now), -2);
  for (let d = addDays(addMonths(monthOf(now), -24) + '-01', 0); d <= now; d = addDays(d, 1)) {
    const weekend = weekdayIndex(d) >= 5 ? 1.4 : 1, n = rnd() < (PEAK[Number(d.slice(5, 7))] ?? 0) * weekend ? 1 + Math.floor(rnd() * (weekend > 1 ? 4 : 3)) : 0;
    for (let i = 0; i < n; i++) lessons.push({
      id: lessons.length + 1, date: d, durationMinutes: [60, 90, 120, 120, 180][Math.floor(rnd() * 5)],
      student: NAMES[Math.floor(Math.pow(rnd(), 1.6) * NAMES.length)], notes: rnd() < .15 ? NOTES[Math.floor(rnd() * NOTES.length)] : null,
      paidOn: monthOf(d) < paidBefore ? addDays(addMonths(monthOf(d), 1) + '-01', 4) : null,
      rateId: lessons.length % 5 === 4 ? 2 : null, // some private lessons (not from rnd: the demo stays as it was)
    });
  }
  return lessons;
}

// The trainer view's example squad (as the phone would send it with Racers on): a session every few days, two planned ahead.
export function demoRacers(now = today()) {
  const names = ['Kevin', 'Sara', 'Leo', 'Nina', 'Pietro', 'Alice', 'Diego'], places = ['Tognola', 'Passo Rolle', 'Bormio'], ds = ['Slalom', 'Giant slalom', 'Super-G'];
  const squad = names.map((name, i) => ({ id: i + 1, name, birthYear: 2010 + (i % 4), notes: i === 0 ? 'Club Primiero' : '' }));
  const sessions = [];
  for (let i = 0; i < 24; i++) {
    const id = i + 1, ahead = i >= 22, date = addDays(now, ahead ? (i - 21) * 3 : -(21 - i) * 3);
    sessions.push({ id, date, place: places[i % 3], discipline: i % 7 === 6 ? '' : ds[i % 5 === 4 ? 2 : i % 2], confirmed: !ahead && i !== 21,
      present: ahead || i === 21 ? [] : squad.filter((r, j) => (i * 7 + j * 3) % 10 < 8 - (j % 3)).map(r => r.id) });
  }
  // A few clips of the first racers at the last sessions (the demo streams them only with ?clip=, see createDemoSource).
  const videos = sessions.filter(t => t.confirmed).slice(-6).flatMap((t, k) => [1, 2, 3].filter(r => t.present.includes(r))
    .map(racerId => ({ id: t.id * 10 + racerId, racerId, trainingId: t.id, takenAt: Date.parse(t.date + 'T10:00') + (k * 7 + racerId) * 60000 })));
  return { squad, disciplines: ds, sessions, videos };
}

// Testing the video player without a phone: ?demo&clip=<a clip on this site> streams that clip for every demo video.
function demoClip() {
  const clip = new URLSearchParams(globalThis.location?.search).get('clip');
  if (!clip || /:|\/\//.test(clip)) return undefined; // same site only
  let bytes;
  return async (id, offset, length) => {
    bytes ??= new Uint8Array(await (await fetch(clip)).arrayBuffer());
    let bin = '';
    bytes.subarray(offset, offset + length).forEach(b => { bin += String.fromCharCode(b); });
    return { size: bytes.length, data: btoa(bin) };
  };
}

export const createDemoSource = () => Object.assign(
  createSource({ status: 'demo', canEdit: true, initial: { ...emptySnapshot(), lessons: demoLessons(), racers: demoRacers(), rateCents: 3000, rates: [
    { id: 1, title: 'Standard', cents: 3000, color: RATE_COLORS[0], isDefault: true }, { id: 2, title: 'Private', cents: 4500, color: RATE_COLORS[1], isDefault: false }], events: [
    { id: 1, date: today(), text: 'Ski school meeting 17:00' }, { id: 2, date: addDays(today(), 2), text: 'Race training · Tognola' },
    { id: 3, date: addDays(today(), 2), text: 'Dinner with the instructors' }, { id: 4, date: addDays(today(), 9), text: 'Avalanche course' }] } }),
  { videoChunk: demoClip() });
